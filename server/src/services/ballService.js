import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { buildBallLabel, computeScorecard, formatOvers } from './scorecard.js';
import { scoreCompletedOver, getLeaderboard } from './predictionEngine.js';
import { generateBallCommentary, generateInningsSummary } from './aiCommentary.js';
import { pubsub } from './pubsub.js';

/**
 * Derive next delivery context (innings, over, ballInOver, striker, nonStriker, bowler)
 * purely from the current cycle's scorecard.
 */
export function getNextDeliveryContext(match, scorecard) {
  const innNum = scorecard.matchCompleted
    ? 1
    : scorecard.innings[0].completed
      ? 2
      : 1;

  const inn = scorecard.innings[innNum - 1];
  const battingTeamObj = innNum === 1 ? match.teams.teamA : match.teams.teamB;
  const bowlingTeamObj = innNum === 1 ? match.teams.teamB : match.teams.teamA;

  const legalInOver = inn.legalBalls % 6;
  const over = Math.floor(inn.legalBalls / 6) + 1;
  const ballInOver = legalInOver + 1;

  // Bowler rotates each over
  const bowlers = bowlingTeamObj.bowlers || ['Jasprit Bumrah', 'Arshdeep Singh'];
  const bowler = bowlers[(over - 1) % bowlers.length];

  // Determine current striker & non-striker by replaying crease positions
  const lineup = battingTeamObj.players || [
    'Rohit Sharma',
    'Virat Kohli',
    'Suryakumar Yadav',
    'Hardik Pandya',
    'Rishabh Pant',
    'Ravindra Jadeja',
    'Axar Patel',
    'Kuldeep Yadav',
  ];

  let striker = lineup[0];
  let nonStriker = lineup[1] || lineup[0];
  let nextIdx = 2;

  // If no balls yet in this innings, start with openers
  if (inn.recentBalls.length > 0 && inn.lastStriker && inn.lastNonStriker) {
    const last = inn.recentBalls[inn.recentBalls.length - 1];
    striker = inn.lastStriker;
    nonStriker = inn.lastNonStriker;

    // Handle wicket replacement
    if (last.isWicket) {
      const outNames = new Set(inn.fallOfWickets.map((f) => f.batter));
      const nextBatter = lineup.find((p) => !outNames.has(p) && p !== striker && p !== nonStriker);
      if (nextBatter) {
        striker = nextBatter;
      } else {
        striker = lineup[Math.min(nextIdx, lineup.length - 1)];
      }
    }

    // Rotate strike on odd total runs
    const runsForStrike = last.runsOffBat ?? last.totalRuns ?? 0;
    if (runsForStrike % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    // Rotate strike at end of completed over
    if (last.isLegal && inn.legalBalls > 0 && inn.legalBalls % 6 === 0) {
      [striker, nonStriker] = [nonStriker, striker];
    }
  }

  return {
    innings: innNum,
    over,
    ballInOver,
    battingTeam: battingTeamObj.name,
    bowlingTeam: bowlingTeamObj.name,
    striker,
    nonStriker,
    bowler,
  };
}

/**
 * Pick a realistic cricket delivery outcome using weighted probabilities.
 */
export function generateRandomDeliveryOutcome(over, oversPerInnings) {
  const isDeathOver = over >= oversPerInnings - 1;
  const roll = Math.random();

  // Weighted outcomes feel genuinely like T20 cricket
  let extrasType = 'none';
  let extrasRuns = 0;
  let runsOffBat = 0;
  let isWicket = false;
  let wicketType = 'none';

  if (roll < 0.04) {
    extrasType = 'wide';
    extrasRuns = Math.random() < 0.15 ? 2 : 1;
  } else if (roll < 0.06) {
    extrasType = 'noball';
    extrasRuns = 1;
    runsOffBat = Math.random() < 0.35 ? 4 : Math.random() < 0.5 ? 1 : 0;
  } else if (roll < 0.08) {
    extrasType = Math.random() < 0.5 ? 'bye' : 'legbye';
    extrasRuns = Math.random() < 0.8 ? 1 : 2;
  } else if (roll < (isDeathOver ? 0.15 : 0.13)) {
    isWicket = true;
    const types = ['caught', 'bowled', 'lbw', 'caught', 'stumped', 'run out'];
    wicketType = types[Math.floor(Math.random() * types.length)];
    runsOffBat = wicketType === 'run out' && Math.random() < 0.4 ? 1 : 0;
  } else if (roll < 0.34) {
    runsOffBat = 0;
  } else if (roll < 0.62) {
    runsOffBat = 1;
  } else if (roll < 0.74) {
    runsOffBat = 2;
  } else if (roll < 0.77) {
    runsOffBat = 3;
  } else if (roll < 0.90) {
    runsOffBat = 4;
  } else {
    runsOffBat = 6;
  }

  const isLegal = extrasType !== 'wide' && extrasType !== 'noball';
  const totalRuns = runsOffBat + extrasRuns;

  return {
    runsOffBat,
    extrasType,
    extrasRuns,
    totalRuns,
    isLegal,
    isWicket,
    wicketType,
  };
}

/**
 * Atomically persist the next delivery, update scorecard, broadcast to all WS clients IMMEDIATELY,
 * score predictions when an over completes, and fire non-blocking AI commentary & G2 innings summary!
 */
export async function recordNextBall(matchId, overrideOutcome = null) {
  const match = await Match.findOne({ matchId });
  if (!match) {
    throw new Error(`Match "${matchId}" not found`);
  }

  let cycle = match.currentCycle;
  let cycleBalls = await Ball.find({ matchId, cycle }).sort({ seq: 1 }).lean();
  let scorecard = computeScorecard(match, cycleBalls);
  let cycleReset = false;

  // If the previous cycle completed, start a fresh cycle while keeping `seq` monotonically increasing!
  if (scorecard.matchCompleted) {
    const updated = await Match.findOneAndUpdate(
      { matchId },
      { $inc: { currentCycle: 1 } },
      { new: true }
    );
    cycle = updated.currentCycle;
    cycleBalls = [];
    scorecard = computeScorecard(updated, []);
    cycleReset = true;
  }

  const ctx = getNextDeliveryContext(match, scorecard);
  const inn = scorecard.innings[ctx.innings - 1];
  const baseOutcome = overrideOutcome
    ? normalizeOverrideOutcome(overrideOutcome)
    : generateRandomDeliveryOutcome(ctx.over, match.oversPerInnings);

  const displayBall = baseOutcome.isLegal
    ? formatOvers(inn.legalBalls + 1)
    : formatOvers(inn.legalBalls);

  const newLegalBalls = inn.legalBalls + (baseOutcome.isLegal ? 1 : 0);
  const newRuns = inn.runs + baseOutcome.totalRuns;
  const newWickets = inn.wickets + (baseOutcome.isWicket ? 1 : 0);

  const overCompleted = baseOutcome.isLegal && newLegalBalls % 6 === 0;
  const inn1Runs = scorecard.innings[0].runs;
  const chasedDown = ctx.innings === 2 && newRuns > inn1Runs;
  const inningsCompleted =
    newWickets >= 10 || newLegalBalls >= match.oversPerInnings * 6 || chasedDown;
  const matchCompleted = inningsCompleted && ctx.innings === 2;

  // Atomic monotonic sequence number allocation across processes/instances!
  const seqDoc = await Match.findOneAndUpdate(
    { matchId },
    { $inc: { nextSeq: 1 } },
    { new: true }
  );
  const seq = seqDoc.nextSeq;

  const ballDocData = {
    matchId,
    seq,
    cycle,
    innings: ctx.innings,
    over: ctx.over,
    ballInOver: ctx.ballInOver,
    displayBall,
    battingTeam: ctx.battingTeam,
    bowlingTeam: ctx.bowlingTeam,
    batter: overrideOutcome?.batter || ctx.striker,
    nonStriker: overrideOutcome?.nonStriker || ctx.nonStriker,
    bowler: overrideOutcome?.bowler || ctx.bowler,
    runsOffBat: baseOutcome.runsOffBat,
    totalRuns: baseOutcome.totalRuns,
    extrasType: baseOutcome.extrasType,
    extrasRuns: baseOutcome.extrasRuns,
    isLegal: baseOutcome.isLegal,
    isWicket: baseOutcome.isWicket,
    wicketType: baseOutcome.isWicket ? baseOutcome.wicketType : 'none',
    dismissedBatter: baseOutcome.isWicket
      ? overrideOutcome?.dismissedBatter || overrideOutcome?.batter || ctx.striker
      : null,
    overCompleted,
    inningsCompleted,
    matchCompleted,
    cycleReset,
    commentary: '',
    commentarySource: 'pending',
    timestamp: new Date(),
  };
  ballDocData.label = buildBallLabel(ballDocData);

  const savedBall = await Ball.create(ballDocData);
  const ballJson = savedBall.toJSON();

  // Compute updated scorecard immediately
  const updatedBalls = [...cycleBalls, ballJson];
  const updatedScorecard = computeScorecard(
    { ...match.toObject(), currentCycle: cycle },
    updatedBalls
  );

  // 1. IMMEDIATE WS broadcast (never waits for AI commentary!)
  await pubsub.publish(matchId, {
    type: 'ball',
    matchId,
    seq: ballJson.seq,
    ball: ballJson,
    scorecard: updatedScorecard,
  });

  // 2. If over completed, score pending predictions and broadcast updated leaderboard
  let scoringResult = null;
  if (overCompleted || inningsCompleted) {
    const completedInn = updatedScorecard.innings[ctx.innings - 1];
    const overSummary = completedInn.overSummaries.find((o) => o.over === ctx.over);
    if (overSummary) {
      scoringResult = await scoreCompletedOver({
        matchId,
        cycle,
        innings: ctx.innings,
        over: ctx.over,
        actualRuns: overSummary.runs,
      });

      const leaderboard = await getLeaderboard(matchId);
      await pubsub.publish(matchId, {
        type: 'prediction_scored',
        matchId,
        cycle,
        innings: ctx.innings,
        over: ctx.over,
        actualRuns: scoringResult.actualRuns,
        actualBucket: scoringResult.actualBucket,
        scoredCount: scoringResult.scoredCount,
        leaderboard,
      });
    }
  }

  // 3. Fire-and-forget async AI commentary (NEVER blocks live feed!)
  void (async () => {
    try {
      const { commentary, source } = await generateBallCommentary(ballJson, updatedScorecard.score);
      await Ball.updateOne(
        { matchId, seq: ballJson.seq },
        { $set: { commentary, commentarySource: source } }
      );
      await pubsub.publish(matchId, {
        type: 'commentary',
        matchId,
        seq: ballJson.seq,
        commentary,
        source,
      });
    } catch (err) {
      console.error('[Commentary] async error:', err.message);
    }
  })();

  // 4. Fire-and-forget G2 AI innings summary with 3 highlights when innings ends!
  if (inningsCompleted) {
    const completedInnData = updatedScorecard.innings[ctx.innings - 1];
    void (async () => {
      try {
        const summary = await generateInningsSummary(completedInnData, cycle);
        await Match.updateOne(
          { matchId },
          {
            $push: {
              inningsSummaries: {
                $each: [summary],
                $slice: -6, // keep latest 6 summaries
              },
            },
          }
        );
        await pubsub.publish(matchId, {
          type: 'innings_summary',
          matchId,
          summary,
        });
      } catch (err) {
        console.error('[InningsSummary] async error:', err.message);
      }
    })();
  }

  return {
    ball: ballJson,
    scorecard: updatedScorecard,
    scoringResult,
  };
}

function normalizeOverrideOutcome(input) {
  const extrasType = ['none', 'wide', 'noball', 'bye', 'legbye'].includes(input.extrasType)
    ? input.extrasType
    : 'none';
  const runsOffBat = Math.max(0, Math.min(6, Number(input.runsOffBat ?? input.runs ?? 0) || 0));
  const defaultExtra = extrasType === 'wide' || extrasType === 'noball' ? 1 : extrasType === 'none' ? 0 : 1;
  const extrasRuns =
    input.extrasRuns !== undefined ? Math.max(0, Math.min(5, Number(input.extrasRuns) || 0)) : defaultExtra;
  const isLegal = extrasType !== 'wide' && extrasType !== 'noball';
  const isWicket = Boolean(input.isWicket);
  const wicketType = isWicket
    ? ['bowled', 'caught', 'lbw', 'run out', 'stumped'].includes(input.wicketType)
      ? input.wicketType
      : 'caught'
    : 'none';

  return {
    runsOffBat,
    extrasType,
    extrasRuns,
    totalRuns: runsOffBat + extrasRuns,
    isLegal,
    isWicket,
    wicketType,
  };
}

/**
 * Reset a match to a fresh cycle (keeping `nextSeq` strictly monotonic!).
 */
export async function resetMatchCycle(matchId) {
  const updated = await Match.findOneAndUpdate(
    { matchId },
    { $inc: { currentCycle: 1 }, $set: { status: 'live' } },
    { new: true }
  );
  if (!updated) throw new Error(`Match "${matchId}" not found`);

  const scorecard = computeScorecard(updated, []);
  await pubsub.publish(matchId, {
    type: 'scorecard',
    matchId,
    scorecard,
  });
  return scorecard;
}
