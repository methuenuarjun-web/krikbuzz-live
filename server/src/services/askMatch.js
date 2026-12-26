import { generateText, isLLMConfigured } from './llm.js';

export const REFUSAL_MESSAGE =
  "I can only answer questions strictly from this match's recorded ball-by-ball data. I don't have data to answer that question.";

// Topics clearly outside ball-by-ball match records
const OUT_OF_SCOPE_PATTERNS = [
  /\b(weather|rain\s+forecast|temperature|humidity|wind\s+speed|forecast)\b/i,
  /\b(attendance|crowd\s+size|ticket\s+price|capacity|stadium\s+built|who\s+owns)\b/i,
  /\b(salary|net\s+worth|contract|auction\s+price|wife|girlfriend|age|birthday|height|instagram|twitter)\b/i,
  /\b(injury|fitness\s+update|next\s+match|tomorrow|will\s+they\s+win|predict\s+who\s+wins|who\s+will\s+win|odds|betting)\b/i,
  /\b(world\s+cup\s+\d{4}|ipl\s+20\d{2}|last\s+year|history|career\s+runs|career\s+wickets|all-time|icc\s+ranking)\b/i,
  /\b(umpire\s+name|referee|commentator\s+salary|hawk[- ]?eye|ball\s+speed|km\/h|mph|ultra[- ]?edge|spin\s+rpm|pitch\s+moisture)\b/i,
  /\b(recipe|code|python|javascript|president|prime\s+minister|stock\s+price|bitcoin|joke|poem)\b/i,
];

/**
 * Build a compact, strictly factual JSON snapshot of the match for grounding both
 * the LLM prompt and the deterministic Q&A engine.
 */
export function buildFactsSnapshot(scorecard) {
  const allBatters = [];
  const allBowlers = [];
  const innSummaries = scorecard.innings.map((inn) => {
    for (const b of inn.batters) {
      allBatters.push({ innings: inn.innings, team: inn.battingTeam, ...b });
    }
    for (const bw of inn.bowlers) {
      allBowlers.push({ innings: inn.innings, team: inn.bowlingTeam, ...bw });
    }
    return {
      innings: inn.innings,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: inn.overs,
      legalBalls: inn.legalBalls,
      runRate: inn.runRate,
      fours: inn.fours,
      sixes: inn.sixes,
      dots: inn.dots,
      extras: inn.extras,
      completed: inn.completed,
      overTotals: inn.overSummaries.map((o) => ({
        over: o.over,
        runs: o.runs,
        wickets: o.wickets,
        completed: o.completed,
      })),
      fallOfWickets: inn.fallOfWickets,
      batters: inn.batters.map((b) => ({
        name: b.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
        out: b.out,
        dismissal: b.dismissal,
      })),
      bowlers: inn.bowlers.map((bw) => ({
        name: bw.name,
        overs: bw.overs,
        runs: bw.runs,
        wickets: bw.wickets,
        dots: bw.dots,
        economy: bw.economy,
      })),
    };
  });

  const activeInn = scorecard.innings[scorecard.currentInnings - 1] || scorecard.innings[0];

  return {
    matchId: scorecard.matchId,
    title: scorecard.title,
    currentInnings: scorecard.currentInnings,
    oversPerInnings: scorecard.oversPerInnings,
    matchCompleted: scorecard.matchCompleted,
    resultText: scorecard.resultText,
    toss: scorecard.toss,
    currentScore: scorecard.score,
    chase: scorecard.chase,
    lastBall: scorecard.lastBall,
    topScorerOverall: [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] || null,
    topWicketTakerOverall:
      [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] || null,
    mostSixes: [...allBatters].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)[0] || null,
    mostFours: [...allBatters].sort((a, b) => b.fours - a.fours || b.runs - a.runs)[0] || null,
    currentOver:
      activeInn?.overSummaries?.length > 0
        ? activeInn.overSummaries[activeInn.overSummaries.length - 1]
        : null,
    innings: innSummaries,
  };
}

/**
 * Extract all numeric tokens from an object into a Set of normalized strings
 * (e.g. "42", "7.5", "0", "1", "2", "10.50", plus rounded integer forms).
 */
export function collectFactNumbers(obj, acc = new Set()) {
  if (obj === null || obj === undefined) return acc;
  if (typeof obj === 'number' && Number.isFinite(obj)) {
    acc.add(String(obj));
    acc.add(String(Math.trunc(obj)));
    return acc;
  }
  if (typeof obj === 'string') {
    const matches = obj.match(/\d+(?:\.\d+)?/g);
    if (matches) {
      for (const m of matches) {
        acc.add(m);
        const num = Number(m);
        if (Number.isFinite(num)) {
          acc.add(String(num));
          if (num === Math.floor(num)) acc.add(String(Math.floor(num)));
        }
      }
    }
    return acc;
  }
  if (Array.isArray(obj)) {
    for (const item of obj) collectFactNumbers(item, acc);
    return acc;
  }
  if (typeof obj === 'object') {
    for (const val of Object.values(obj)) collectFactNumbers(val, acc);
  }
  return acc;
}

/**
 * Post-generation anti-hallucination guardrail:
 * Checks every number written by the LLM against numbers present in the DB facts snapshot.
 * Returns { valid: boolean, unverified: string[] }.
 */
export function verifyAnswerNumbers(answerText, facts) {
  const allowed = collectFactNumbers(facts);
  // Common cricket constants explicitly referenced in text (e.g., "1st", "2nd", "6 balls")
  ['0', '1', '2', '3', '4', '6'].forEach((c) => allowed.add(c));

  const found = String(answerText || '').match(/\d+(?:\.\d+)?/g) || [];
  const unverified = [];

  for (const token of found) {
    const num = Number(token);
    const normalized = Number.isFinite(num) ? String(num) : token;
    if (!allowed.has(token) && !allowed.has(normalized)) {
      unverified.push(token);
    }
  }

  return { valid: unverified.length === 0, unverified };
}

export function isOutOfScopeQuestion(question) {
  return OUT_OF_SCOPE_PATTERNS.some((re) => re.test(String(question || '')));
}

/**
 * Deterministic grounded Q&A engine backed strictly by computed MongoDB scorecard facts.
 */
export function answerDeterministically(question, scorecard) {
  const q = String(question || '').trim().toLowerCase();
  if (!q) {
    return { answer: 'Please ask a question about this match.', grounded: false };
  }

  if (isOutOfScopeQuestion(q)) {
    return { answer: REFUSAL_MESSAGE, grounded: false };
  }

  const totalBalls = scorecard.innings.reduce((sum, i) => sum + i.legalBalls, 0);
  if (totalBalls === 0 && !scorecard.lastBall) {
    return {
      answer: 'No deliveries have been bowled yet in this match cycle. Ask again once the first ball is bowled!',
      grounded: true,
    };
  }

  const activeInn = scorecard.innings[scorecard.currentInnings - 1] || scorecard.innings[0];
  const allBatters = scorecard.innings.flatMap((i) =>
    i.batters.map((b) => ({ ...b, innings: i.innings, team: i.battingTeam }))
  );
  const allBowlers = scorecard.innings.flatMap((i) =>
    i.bowlers.map((bw) => ({ ...bw, innings: i.innings, team: i.bowlingTeam }))
  );

  // 1. Check specific player lookup by last name or full name
  const mentionedBatter = allBatters.find((b) => {
    const parts = b.name.toLowerCase().split(/\s+/);
    return q.includes(b.name.toLowerCase()) || parts.some((p) => p.length >= 4 && q.includes(p));
  });
  const mentionedBowler = allBowlers.find((bw) => {
    const parts = bw.name.toLowerCase().split(/\s+/);
    return q.includes(bw.name.toLowerCase()) || parts.some((p) => p.length >= 4 && q.includes(p));
  });

  if (
    mentionedBatter &&
    /\b(how many|score|scored|runs|stat|doing|playing|out|strike rate|sr|fours|sixes|balls|bat)\b/i.test(q)
  ) {
    return {
      answer: `${mentionedBatter.name} (${mentionedBatter.team}, Innings ${mentionedBatter.innings}): ${mentionedBatter.runs} runs off ${mentionedBatter.balls} balls (${mentionedBatter.fours} fours, ${mentionedBatter.sixes} sixes, SR ${mentionedBatter.strikeRate}) — ${mentionedBatter.dismissal}.`,
      grounded: true,
    };
  }

  if (
    mentionedBowler &&
    /\b(bowl|bowling|wicket|wickets|economy|econ|figures|over|overs|conceded)\b/i.test(q)
  ) {
    return {
      answer: `${mentionedBowler.name} (${mentionedBowler.team}, Innings ${mentionedBowler.innings}): ${mentionedBowler.wickets}/${mentionedBowler.runs} in ${mentionedBowler.overs} overs (Economy ${mentionedBowler.economy}, ${mentionedBowler.dots} dots).`,
      grounded: true,
    };
  }

  // 2. Top scorer / highest run scorer
  if (/\b(top\s*scor\w*|highest\s*scor\w*|most\s*runs|leading\s*run\w*|best\s*bat\w*|who\s+scored\s+the\s+most|who\s+is\s+batting\s+best)\b/i.test(q)) {
    const pool = q.includes('first') || q.includes('1st')
      ? scorecard.innings[0].batters
      : q.includes('second') || q.includes('2nd')
        ? scorecard.innings[1].batters
        : activeInn.batters.length > 0 && !q.includes('match') && !q.includes('overall')
          ? allBatters
          : allBatters;
    const sorted = [...pool].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
    const top = sorted[0];
    if (!top) return { answer: 'No batting data recorded yet.', grounded: true };
    const tied = sorted.filter((b) => b.runs === top.runs && b.name !== top.name);
    if (tied.length > 0 && top.runs > 0) {
      const names = [top, ...tied].map((b) => `${b.name} (${b.runs} off ${b.balls})`).join(', ');
      return { answer: `Tied at the top with ${top.runs} runs: ${names}.`, grounded: true };
    }
    return {
      answer: `Top scorer is ${top.name} with ${top.runs} runs off ${top.balls} balls (${top.fours} fours, ${top.sixes} sixes, SR ${top.strikeRate}).`,
      grounded: true,
    };
  }

  // 3. Best bowler / top wicket taker
  if (/\b(best\s*bowl\w*|top\s*wicket\w*|most\s*wicket\w*|leading\s*wicket\w*|who\s+took\s+the\s+most)\b/i.test(q)) {
    const sorted = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
    const top = sorted[0];
    if (!top) return { answer: 'No bowling data recorded yet.', grounded: true };
    return {
      answer: `Leading bowler is ${top.name} with ${top.wickets}/${top.runs} in ${top.overs} overs (Economy ${top.economy}).`,
      grounded: true,
    };
  }

  // 4. Most sixes / most fours / boundaries
  if (/\b(most\s*six\w*|sixes|maximums|how\s+many\s+six\w*)\b/i.test(q)) {
    if (/how many/i.test(q)) {
      const totalSixes = scorecard.innings.reduce((s, i) => s + i.sixes, 0);
      return {
        answer: `There have been ${totalSixes} six${totalSixes === 1 ? '' : 'es'} in the match (${activeInn.sixes} in the current innings).`,
        grounded: true,
      };
    }
    const top = [...allBatters].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)[0];
    if (!top || top.sixes === 0) return { answer: 'No sixes have been hit yet.', grounded: true };
    return { answer: `${top.name} leads with ${top.sixes} six${top.sixes === 1 ? '' : 'es'}.`, grounded: true };
  }

  if (/\b(most\s*four\w*|fours|boundaries|how\s+many\s+four\w*)\b/i.test(q)) {
    const totalFours = scorecard.innings.reduce((s, i) => s + i.fours, 0);
    const totalSixes = scorecard.innings.reduce((s, i) => s + i.sixes, 0);
    if (/boundaries/i.test(q)) {
      return {
        answer: `Total boundaries so far: ${totalFours} fours and ${totalSixes} sixes (${totalFours + totalSixes} total).`,
        grounded: true,
      };
    }
    const top = [...allBatters].sort((a, b) => b.fours - a.fours || b.runs - a.runs)[0];
    if (!top || top.fours === 0) return { answer: 'No fours have been hit yet.', grounded: true };
    return {
      answer: `${top.name} has hit the most fours (${top.fours}). Overall fours in the match: ${totalFours}.`,
      grounded: true,
    };
  }

  // 5. Target / chase / required run rate / need to win
  if (/\b(target|need|chase|chasing|required|rrr|runs\s+to\s+win)\b/i.test(q)) {
    if (!scorecard.chase) {
      return {
        answer: `No target is set yet — Innings 1 is still underway (${scorecard.score.battingTeam} ${scorecard.score.runs}/${scorecard.score.wickets} in ${scorecard.score.overs} overs).`,
        grounded: true,
      };
    }
    if (scorecard.matchCompleted) {
      return { answer: `Match complete! ${scorecard.resultText}. Target was ${scorecard.chase.target}.`, grounded: true };
    }
    return {
      answer: `Target is ${scorecard.chase.target}. ${scorecard.score.battingTeam} need ${scorecard.chase.runsNeeded} runs from ${scorecard.chase.ballsRemaining} balls (Required RR: ${scorecard.chase.requiredRunRate}).`,
      grounded: true,
    };
  }

  // 6. Run rate / current rate
  if (/\b(run\s*rate|crr|scoring\s+rate)\b/i.test(q)) {
    return {
      answer: `${scorecard.score.battingTeam}'s current run rate is ${scorecard.score.runRate} (${scorecard.score.runs}/${scorecard.score.wickets} in ${scorecard.score.overs} overs).`,
      grounded: true,
    };
  }

  // 7. Extras
  if (/\b(extra|extras|wide|wides|no\s*ball|noball|bye|legbye)\b/i.test(q)) {
    const ex = activeInn.extras;
    return {
      answer: `Innings ${activeInn.innings} extras: ${ex.total} total (${ex.wides} wides, ${ex.noballs} no-balls, ${ex.byes} byes, ${ex.legbyes} leg-byes).`,
      grounded: true,
    };
  }

  // 8. Fall of wickets / wickets
  if (/\b(fall\s+of\s+wickets?|who\s+got\s+out|wickets?\s+fallen|dismissals?|how\s+many\s+wickets?)\b/i.test(q)) {
    if (activeInn.fallOfWickets.length === 0) {
      return { answer: `No wickets have fallen in Innings ${activeInn.innings} yet (${activeInn.runs}/0).`, grounded: true };
    }
    const list = activeInn.fallOfWickets
      .map((f) => `${f.wicketNumber}-${f.score} (${f.batter}, ${f.over} ov)`)
      .join(', ');
    return {
      answer: `${activeInn.wickets} wicket${activeInn.wickets === 1 ? '' : 's'} fallen in Innings ${activeInn.innings}: ${list}.`,
      grounded: true,
    };
  }

  // 9. Highest / biggest over
  if (/\b(highest\s+over|biggest\s+over|most\s+expensive\s+over|best\s+over)\b/i.test(q)) {
    const allOvers = scorecard.innings.flatMap((i) =>
      i.overSummaries.map((o) => ({ ...o, innings: i.innings, team: i.battingTeam }))
    );
    const best = [...allOvers].sort((a, b) => b.runs - a.runs)[0];
    if (!best) return { answer: 'No overs have been recorded yet.', grounded: true };
    return {
      answer: `Highest-scoring over is Innings ${best.innings}, Over ${best.over} (${best.team}) with ${best.runs} runs and ${best.wickets} wicket${best.wickets === 1 ? '' : 's'}.`,
      grounded: true,
    };
  }

  // 10. Last over / current over
  if (/\b(last\s+over|this\s+over|current\s+over|recent\s+over)\b/i.test(q)) {
    const ov = activeInn.overSummaries[activeInn.overSummaries.length - 1];
    if (!ov) return { answer: 'No balls in the current over yet.', grounded: true };
    const seq = ov.balls.map((b) => b.label).join(' ');
    return {
      answer: `Over ${ov.over} (Innings ${activeInn.innings}): ${ov.runs} runs, ${ov.wickets} wicket${ov.wickets === 1 ? '' : 's'} [${seq}].`,
      grounded: true,
    };
  }

  // 11. Last ball
  if (/\b(last\s+ball|previous\s+ball|latest\s+ball|what\s+just\s+happened)\b/i.test(q)) {
    const lb = scorecard.lastBall;
    if (!lb) return { answer: 'No ball has been bowled yet.', grounded: true };
    return {
      answer: `Last ball (${lb.displayBall}): ${lb.bowler} to ${lb.batter} — ${lb.label} (${lb.totalRuns} run${lb.totalRuns === 1 ? '' : 's'}${lb.isWicket ? ', WICKET!' : ''}).`,
      grounded: true,
    };
  }

  // 12. Current crease / batting right now / bowling right now
  if (/\b(who\s+is\s+batting|at\s+the\s+crease|on\s+strike|who\s+is\s+bowling|current\s+bowler)\b/i.test(q)) {
    const lb = scorecard.lastBall;
    const striker = lb?.batter || activeInn.lastStriker;
    const bowler = lb?.bowler || activeInn.lastBowler;
    return {
      answer: `Currently in Innings ${activeInn.innings}: ${activeInn.battingTeam} are ${activeInn.runs}/${activeInn.wickets} (${activeInn.overs} ov). Last delivery faced by ${striker || 'N/A'}, bowled by ${bowler || 'N/A'}.`,
      grounded: true,
    };
  }

  // 13. Match result / status / current score / summary
  if (/\b(score|status|winning|who\s+won|result|match\s+summary|overs?|update|happening)\b/i.test(q)) {
    if (scorecard.matchCompleted) {
      return {
        answer: `Match complete: ${scorecard.resultText}. ${scorecard.innings[0].battingTeam} ${scorecard.innings[0].runs}/${scorecard.innings[0].wickets} (${scorecard.innings[0].overs} ov) vs ${scorecard.innings[1].battingTeam} ${scorecard.innings[1].runs}/${scorecard.innings[1].wickets} (${scorecard.innings[1].overs} ov).`,
        grounded: true,
      };
    }
    const chaseNote = scorecard.chase
      ? ` Target: ${scorecard.chase.target} (need ${scorecard.chase.runsNeeded} off ${scorecard.chase.ballsRemaining} balls, RRR ${scorecard.chase.requiredRunRate}).`
      : '';
    return {
      answer: `${scorecard.score.battingTeam} are ${scorecard.score.runs}/${scorecard.score.wickets} in ${scorecard.score.overs} overs (RR ${scorecard.score.runRate}) in Innings ${scorecard.currentInnings}.${chaseNote}`,
      grounded: true,
    };
  }

  // 14. Toss
  if (/\btoss\b/i.test(q)) {
    return {
      answer: scorecard.toss || 'Toss information is not recorded for this match.',
      grounded: Boolean(scorecard.toss),
    };
  }

  // Otherwise refuse honestly rather than inventing anything!
  return { answer: REFUSAL_MESSAGE, grounded: false };
}

/**
 * Main Ask-the-Match entry point (M6b):
 * 1. Immediately refuses clearly out-of-scope questions.
 * 2. When LLM is configured, sends ONLY the structured facts snapshot with strict grounding prompt,
 *    then runs numeric verification guard (`verifyAnswerNumbers`) to catch ANY invented number.
 * 3. Falls back seamlessly to `answerDeterministically` if LLM is unconfigured, errors, or hallucinates.
 */
export async function askTheMatch(question, scorecard) {
  const cleaned = String(question || '').trim();
  if (!cleaned) {
    return { answer: 'Please ask a question about the live match.', grounded: false, source: 'rule' };
  }

  if (isOutOfScopeQuestion(cleaned)) {
    return { answer: REFUSAL_MESSAGE, grounded: false, source: 'guardrail' };
  }

  const totalBalls = scorecard.innings.reduce((sum, i) => sum + i.legalBalls, 0);
  if (totalBalls === 0 && !scorecard.lastBall) {
    return {
      answer: 'No balls have been bowled yet in this match cycle. Please ask once play begins.',
      grounded: true,
      source: 'deterministic',
    };
  }

  const fallback = answerDeterministically(cleaned, scorecard);

  if (!isLLMConfigured()) {
    return { ...fallback, source: 'deterministic' };
  }

  const facts = buildFactsSnapshot(scorecard);
  const llmAnswer = await generateText({
    system: [
      'You are Krikbuzz Live Match Assistant.',
      'Answer the user question STRICTLY and ONLY using the exact JSON match data provided.',
      'NEVER invent, estimate, or assume any number, player, or event not explicitly in the JSON.',
      `If the JSON cannot answer the question, respond with EXACTLY: "${REFUSAL_MESSAGE}"`,
      'Keep your answer concise (1-2 sentences).',
    ].join(' '),
    prompt: `MATCH DATA JSON:\n${JSON.stringify(facts)}\n\nQUESTION: ${cleaned}`,
    maxTokens: 120,
    temperature: 0,
  });

  if (!llmAnswer) {
    return { ...fallback, source: 'deterministic' };
  }

  if (llmAnswer.includes("I can only answer questions strictly")) {
    return { answer: REFUSAL_MESSAGE, grounded: false, source: 'llm' };
  }

  // Post-generation numeric guardrail: reject invented statistics!
  const check = verifyAnswerNumbers(llmAnswer, facts);
  if (!check.valid) {
    console.warn('[AskMatch] Guardrail blocked unverified LLM numbers:', check.unverified);
    return { ...fallback, source: 'guardrail-fallback' };
  }

  return { answer: llmAnswer, grounded: true, source: 'llm' };
}
