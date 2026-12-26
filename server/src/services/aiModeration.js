import { generateText, isLLMConfigured } from './llm.js';

// Normalized abuse/slur/threat/spam patterns for deterministic fast guard.
// Intentionally avoids blocking harmless cricket banter ("kill the chase", "destroy that ball", "what a monster six").
const SEVERE_PATTERNS = [
  /\b(f+u+c+k+|f\*ck|fck|fuk|shit+|bullshit|bitch+|asshole|bastard|dickhead|motherf\w+|slut|whore|cunt|prick|wanker)\b/i,
  /\b(nigger|nigga|faggot|retard(?:ed)?|chutiya|madarchod|behenchod|bhosdike|harami|gaandu|kutta|kamina)\b/i,
  /\b(idiot|moron|stupid\s+(?:fan|player|umpire|team|loser)|dumbass|loser\s+go\s+die|you\s+(?:are|r)\s+(?:trash|garbage|pathetic))\b/i,
  /\b(kill\s+yourself|kys|go\s+die|i\s+will\s+kill\s+you|death\s+threat|shoot\s+you|bomb\s+the\s+stadium)\b/i,
  /\b(free\s+crypto|send\s+bitcoin|whatsapp\s+me\s+for\s+tips|guaranteed\s+fix(?:ing)?|betting\s+link|click\s+here\s+http)\b/i,
];

const LEET_MAP = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
};

function normalizeText(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[013457@$]/g, (ch) => LEET_MAP[ch] || ch)
    .replace(/([a-z])\1{2,}/g, '$1$1') // collapse elongated letters like fuuuuck
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic check usable synchronously in tests and as fast first-pass guard.
 */
export function deterministicModerate(text) {
  const raw = String(text || '').trim();
  if (!raw) {
    return { allowed: false, reason: 'Message cannot be empty.', source: 'rule' };
  }

  // Excessive shouting / spam repetition check
  if (/(.)\1{10,}/.test(raw)) {
    return { allowed: false, reason: 'Message flagged as repetitive spam.', source: 'rule' };
  }

  const normalized = normalizeText(raw);
  const stripped = normalized.replace(/[^a-z0-9\s]/g, '');

  for (const regex of SEVERE_PATTERNS) {
    if (regex.test(raw) || regex.test(normalized) || regex.test(stripped)) {
      return {
        allowed: false,
        reason: 'Message violates fan chat guidelines (abusive, hateful, threatening, or spam content).',
        source: 'rule',
      };
    }
  }

  return { allowed: true, reason: null, source: 'rule' };
}

/**
 * Hybrid AI moderation: deterministic rule guard first, then LLM safety classifier if configured.
 */
export async function moderateChatMessage(text) {
  const ruleResult = deterministicModerate(text);
  if (!ruleResult.allowed) {
    return ruleResult;
  }

  if (!isLLMConfigured()) {
    return ruleResult;
  }

  const raw = await generateText({
    system:
      'You are a cricket fan chat moderator. Classify whether the message contains abuse, slurs, harassment, threats, hate speech, sexual content, or spam/scams. Allow normal passionate sports banter (e.g. "what a smash!", "terrible shot", "we are crushing them"). Respond with JSON ONLY: {"allowed": true/false, "reason": "short reason or null"}',
    prompt: `Message: ${JSON.stringify(String(text).slice(0, 400))}`,
    maxTokens: 60,
    temperature: 0,
    jsonMode: true,
  });

  if (!raw) {
    return ruleResult;
  }

  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.allowed === 'boolean') {
      return {
        allowed: parsed.allowed,
        reason: parsed.allowed
          ? null
          : parsed.reason || 'Message flagged by AI moderation for abusive or inappropriate content.',
        source: 'llm',
      };
    }
  } catch {
    // Keep rule result on unparseable LLM response
  }

  return ruleResult;
}
