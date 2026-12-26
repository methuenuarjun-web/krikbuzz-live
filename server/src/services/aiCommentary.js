import { generateText, isLLMConfigured } from './llm.js';

/**
 * Deterministic grounded 1-line ball commentary (used as instant fallback or when LLM is unconfigured).
 * Strictly uses only fields present in the ball & score snapshot.
 */
export function buildDeterministicCommentary(ball, scoreSnapshot) {
  const scoreTag = scoreSnapshot
    ? ` (${scoreSnapshot.runs}/${scoreSnapshot.wickets}, ${scoreSnapshot.overs} ov)`
    : '';
  const { bowler, batter, displayBall, runsOffBat, totalRuns, extrasType, isWicket, wicketType } = ball;

  if (isWicket) {
    const how = wicketType && wicketType !== 'none' ? wicketType : 'out';
    if (how === 'run out') {
      return `${displayBall}: WICKET! ${ball.dismissedBatter || batter} is run out after sharp fielding!${scoreTag}`;
    }
    return `${displayBall}: WICKET! ${bowler} strikes — ${ball.dismissedBatter || batter} dismissed (${how})!${scoreTag}`;
  }

  if (extrasType === 'wide') {
    return `${displayBall}: Wide from ${bowler} — ${totalRuns} extra run${totalRuns === 1 ? '' : 's'} added to the total.${scoreTag}`;
  }
  if (extrasType === 'noball') {
    return `${displayBall}: No-ball by ${bowler}! ${totalRuns} run${totalRuns === 1 ? '' : 's'} conceded (${runsOffBat} off the bat).${scoreTag}`;
  }
  if (extrasType === 'bye') {
    return `${displayBall}: ${totalRuns} bye${totalRuns === 1 ? '' : 's'} taken past the keeper off ${bowler}.${scoreTag}`;
  }
  if (extrasType === 'legbye') {
    return `${displayBall}: ${totalRuns} leg-bye${totalRuns === 1 ? '' : 's'} off ${batter}'s pads from ${bowler}.${scoreTag}`;
  }

  if (runsOffBat === 6) {
    return `${displayBall}: SIX! ${batter} launches ${bowler} over the ropes!${scoreTag}`;
  }
  if (runsOffBat === 4) {
    return `${displayBall}: FOUR! ${batter} finds the fence off ${bowler}.${scoreTag}`;
  }
  if (runsOffBat === 0) {
    return `${displayBall}: Dot ball — ${bowler} keeps ${batter} quiet.${scoreTag}`;
  }
  if (runsOffBat === 1) {
    return `${displayBall}: ${batter} nudges ${bowler} for a single.${scoreTag}`;
  }
  return `${displayBall}: ${batter} collects ${runsOffBat} runs off ${bowler}.${scoreTag}`;
}

/**
 * Generates 1 line of grounded commentary for a single ball.
 * Never throws; never invents facts outside the provided ball JSON.
 */
export async function generateBallCommentary(ball, scoreSnapshot) {
  const fallback = buildDeterministicCommentary(ball, scoreSnapshot);
  if (!isLLMConfigured()) {
    return { commentary: fallback, source: 'deterministic' };
  }

  const factPayload = {
    delivery: ball.displayBall,
    innings: ball.innings,
    batter: ball.batter,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    totalRuns: ball.totalRuns,
    extrasType: ball.extrasType,
    extrasRuns: ball.extrasRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    teamScore: scoreSnapshot ? `${scoreSnapshot.runs}/${scoreSnapshot.wickets}` : undefined,
    overs: scoreSnapshot?.overs,
  };

  const text = await generateText({
    system:
      'You are a crisp T20 cricket commentator. Write EXACTLY ONE lively sentence (max 22 words) describing ONLY the ball data provided in JSON. Never invent shot angles, fielding positions, ball speeds, stadium details, or numbers not in the JSON.',
    prompt: `Ball data: ${JSON.stringify(factPayload)}`,
    maxTokens: 60,
    temperature: 0.4,
  });

  if (!text) {
    return { commentary: fallback, source: 'deterministic' };
  }

  const cleaned = text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
  if (!cleaned || cleaned.length > 220) {
    return { commentary: fallback, source: 'deterministic' };
  }

  return { commentary: cleaned, source: 'llm' };
}

/**
 * Deterministic G2 Innings Summary with 3 strictly grounded highlights.
 */
export function buildDeterministicInningsSummary(innData, cycle) {
  const topBatter = [...innData.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowler = [...innData.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const bestOver = [...innData.overSummaries].sort((a, b) => b.runs - a.runs)[0];

  const highlights = [];
  if (topBatter) {
    highlights.push(
      `Top scorer: ${topBatter.name} made ${topBatter.runs} (${topBatter.balls}b, ${topBatter.fours}×4, ${topBatter.sixes}×6, SR ${topBatter.strikeRate}).`
    );
  } else {
    highlights.push(`${innData.battingTeam} scored ${innData.runs}/${innData.wickets} in ${innData.overs} overs.`);
  }

  if (topBowler) {
    highlights.push(
      `Leading bowler: ${topBowler.name} finished with ${topBowler.wickets}/${topBowler.runs} in ${topBowler.overs} overs (Econ ${topBowler.economy}).`
    );
  } else {
    highlights.push(`Run rate across the innings was ${innData.runRate} with ${innData.extras.total} extras.`);
  }

  if (bestOver) {
    highlights.push(
      `Biggest over: Over ${bestOver.over} produced ${bestOver.runs} run${bestOver.runs === 1 ? '' : 's'} (${bestOver.wickets} wicket${bestOver.wickets === 1 ? '' : 's'}).`
    );
  } else {
    highlights.push(`Boundary count: ${innData.fours} fours and ${innData.sixes} sixes.`);
  }

  return {
    cycle,
    innings: innData.innings,
    battingTeam: innData.battingTeam,
    runs: innData.runs,
    wickets: innData.wickets,
    overs: innData.overs,
    summary: `${innData.battingTeam} posted ${innData.runs}/${innData.wickets} in ${innData.overs} overs (RR ${innData.runRate}).`,
    highlights: highlights.slice(0, 3),
    generatedBy: 'deterministic',
    createdAt: new Date(),
  };
}

/**
 * G2: Generate an AI innings summary with 3 grounded highlights when an innings concludes.
 */
export async function generateInningsSummary(innData, cycle) {
  const fallback = buildDeterministicInningsSummary(innData, cycle);
  if (!isLLMConfigured()) return fallback;

  const facts = {
    innings: innData.innings,
    battingTeam: innData.battingTeam,
    bowlingTeam: innData.bowlingTeam,
    runs: innData.runs,
    wickets: innData.wickets,
    overs: innData.overs,
    runRate: innData.runRate,
    fours: innData.fours,
    sixes: innData.sixes,
    extras: innData.extras.total,
    topBatters: [...innData.batters].sort((a, b) => b.runs - a.runs).slice(0, 3),
    topBowlers: [...innData.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs).slice(0, 3),
    overRuns: innData.overSummaries.map((o) => ({ over: o.over, runs: o.runs, wickets: o.wickets })),
  };

  const raw = await generateText({
    system:
      'Summarize a completed cricket innings strictly from the JSON facts. Return valid JSON ONLY with shape: {"summary": "1 concise sentence", "highlights": ["highlight 1", "highlight 2", "highlight 3"]}. Never invent any statistic or event not in the JSON.',
    prompt: JSON.stringify(facts),
    maxTokens: 200,
    temperature: 0.2,
    jsonMode: true,
  });

  if (!raw) return fallback;

  try {
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.summary === 'string' &&
      Array.isArray(parsed?.highlights) &&
      parsed.highlights.length === 3 &&
      parsed.highlights.every((h) => typeof h === 'string' && h.trim().length > 0)
    ) {
      return {
        cycle,
        innings: innData.innings,
        battingTeam: innData.battingTeam,
        runs: innData.runs,
        wickets: innData.wickets,
        overs: innData.overs,
        summary: parsed.summary.trim(),
        highlights: parsed.highlights.map((h) => h.trim()),
        generatedBy: 'llm',
        createdAt: new Date(),
      };
    }
  } catch {
    // Fall back safely
  }

  return fallback;
}
