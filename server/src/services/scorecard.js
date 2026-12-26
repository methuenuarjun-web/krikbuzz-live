/**
 * Pure deterministic cricket scorecard & state computer.
 * Computes exact match stats strictly from the ordered array of ball records
 * for the active match cycle. Zero LLM guesswork!
 */

export function formatOvers(legalBalls) {
  const safe = Math.max(0, Number(legalBalls) || 0);
  const complete = Math.floor(safe / 6);
  const remainder = safe % 6;
  return `${complete}.${remainder}`;
}

export function calcRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return '0.00';
  return (runs / (legalBalls / 6)).toFixed(2);
}

export function calcStrikeRate(runs, balls) {
  if (!balls || balls <= 0) return '0.0';
  return ((runs / balls) * 100).toFixed(1);
}

export function buildBallLabel(ball) {
  if (ball.isWicket) {
    if (ball.totalRuns > 0 && ball.extrasType === 'wide') return `${ball.totalRuns}WD+W`;
    if (ball.totalRuns > 0 && ball.extrasType === 'noball') return `${ball.totalRuns}NB+W`;
    if (ball.runsOffBat > 0) return `${ball.runsOffBat}+W`;
    return 'W';
  }
  if (ball.extrasType === 'wide') return ball.extrasRuns > 1 ? `${ball.extrasRuns}WD` : 'WD';
  if (ball.extrasType === 'noball') return ball.totalRuns > 1 ? `${ball.totalRuns}NB` : 'NB';
  if (ball.extrasType === 'bye') return `${ball.extrasRuns}B`;
  if (ball.extrasType === 'legbye') return `${ball.extrasRuns}LB`;
  return String(ball.runsOffBat ?? ball.totalRuns ?? 0);
}

function createEmptyInnings(inningsNumber, battingTeam, bowlingTeam) {
  return {
    innings: inningsNumber,
    battingTeam,
    bowlingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: '0.00',
    extras: { total: 0, wides: 0, noballs: 0, byes: 0, legbyes: 0 },
    fours: 0,
    sixes: 0,
    dots: 0,
    completed: false,
    startedOvers: [],
    completedOvers: [],
    overRuns: {}, // { [overNum]: { over, runs, wickets, legalBalls, completed, balls: [] } }
    fallOfWickets: [],
    batters: {},
    bowlers: {},
    recentBalls: [],
    lastStriker: null,
    lastNonStriker: null,
    lastBowler: null,
  };
}

function ensureBatter(inn, name) {
  if (!name) return null;
  if (!inn.batters[name]) {
    inn.batters[name] = {
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      strikeRate: '0.0',
      out: false,
      dismissal: 'not out',
      battingOrder: Object.keys(inn.batters).length + 1,
    };
  }
  return inn.batters[name];
}

function ensureBowler(inn, name) {
  if (!name) return null;
  if (!inn.bowlers[name]) {
    inn.bowlers[name] = {
      name,
      legalBalls: 0,
      overs: '0.0',
      runs: 0,
      wickets: 0,
      dots: 0,
      wides: 0,
      noballs: 0,
      economy: '0.00',
    };
  }
  return inn.bowlers[name];
}

function finalizeInnings(inn) {
  inn.overs = formatOvers(inn.legalBalls);
  inn.runRate = calcRunRate(inn.runs, inn.legalBalls);

  const battersList = Object.values(inn.batters)
    .map((b) => ({
      ...b,
      strikeRate: calcStrikeRate(b.runs, b.balls),
    }))
    .sort((a, b) => a.battingOrder - b.battingOrder);

  const bowlersList = Object.values(inn.bowlers).map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: calcRunRate(bw.runs, bw.legalBalls),
  }));

  const overSummaries = Object.values(inn.overRuns).sort((a, b) => a.over - b.over);

  return {
    innings: inn.innings,
    battingTeam: inn.battingTeam,
    bowlingTeam: inn.bowlingTeam,
    runs: inn.runs,
    wickets: inn.wickets,
    legalBalls: inn.legalBalls,
    overs: inn.overs,
    runRate: inn.runRate,
    extras: inn.extras,
    fours: inn.fours,
    sixes: inn.sixes,
    dots: inn.dots,
    completed: inn.completed,
    startedOvers: Array.from(new Set(inn.startedOvers)).sort((a, b) => a - b),
    completedOvers: Array.from(new Set(inn.completedOvers)).sort((a, b) => a - b),
    overSummaries,
    fallOfWickets: inn.fallOfWickets,
    batters: battersList,
    bowlers: bowlersList,
    recentBalls: inn.recentBalls.slice(-12),
    lastStriker: inn.lastStriker,
    lastNonStriker: inn.lastNonStriker,
    lastBowler: inn.lastBowler,
  };
}

/**
 * Compute full match scorecard from match metadata and cycle balls (sorted ascending by seq).
 */
export function computeScorecard(match, balls = []) {
  const oversPerInnings = match?.oversPerInnings || 6;
  const maxLegalBalls = oversPerInnings * 6;
  const teamAName = match?.teams?.teamA?.name || 'India XI';
  const teamBName = match?.teams?.teamB?.name || 'Mumbai Challengers';
  const teamAShort = match?.teams?.teamA?.shortName || 'IND';
  const teamBShort = match?.teams?.teamB?.shortName || 'MUM';

  const inn1 = createEmptyInnings(1, teamAName, teamBName);
  const inn2 = createEmptyInnings(2, teamBName, teamAName);
  const inningsMap = { 1: inn1, 2: inn2 };

  const sortedBalls = [...balls].sort((a, b) => a.seq - b.seq);
  let lastBall = null;
  let lastSeq = 0;

  for (const ball of sortedBalls) {
    lastBall = ball;
    if (ball.seq > lastSeq) lastSeq = ball.seq;

    const inn = inningsMap[ball.innings];
    if (!inn) continue;

    if (ball.battingTeam) inn.battingTeam = ball.battingTeam;
    if (ball.bowlingTeam) inn.bowlingTeam = ball.bowlingTeam;

    const totalRuns = Number(ball.totalRuns) || 0;
    const runsOffBat = Number(ball.runsOffBat) || 0;
    const extrasRuns = Number(ball.extrasRuns) || 0;
    const isLegal = ball.isLegal !== undefined
      ? Boolean(ball.isLegal)
      : ball.extrasType !== 'wide' && ball.extrasType !== 'noball';

    inn.runs += totalRuns;
    if (isLegal) {
      inn.legalBalls += 1;
    }

    // Extras breakdown
    if (ball.extrasType && ball.extrasType !== 'none') {
      inn.extras.total += extrasRuns;
      if (ball.extrasType === 'wide') inn.extras.wides += extrasRuns;
      else if (ball.extrasType === 'noball') inn.extras.noballs += extrasRuns;
      else if (ball.extrasType === 'bye') inn.extras.byes += extrasRuns;
      else if (ball.extrasType === 'legbye') inn.extras.legbyes += extrasRuns;
    }

    if (runsOffBat === 4) inn.fours += 1;
    if (runsOffBat === 6) inn.sixes += 1;
    if (isLegal && totalRuns === 0) inn.dots += 1;

    // Over tracking (1-indexed over)
    const overNum = Number(ball.over) || 1;
    if (!inn.startedOvers.includes(overNum)) {
      inn.startedOvers.push(overNum);
    }
    if (!inn.overRuns[overNum]) {
      inn.overRuns[overNum] = {
        over: overNum,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        completed: false,
        balls: [],
      };
    }
    const overObj = inn.overRuns[overNum];
    overObj.runs += totalRuns;
    if (isLegal) overObj.legalBalls += 1;
    if (ball.isWicket) overObj.wickets += 1;
    const label = ball.label || buildBallLabel(ball);
    overObj.balls.push({
      seq: ball.seq,
      displayBall: ball.displayBall,
      label,
      totalRuns,
      isWicket: Boolean(ball.isWicket),
      isLegal,
      extrasType: ball.extrasType || 'none',
    });

    if (overObj.legalBalls >= 6 || ball.overCompleted) {
      overObj.completed = true;
      if (!inn.completedOvers.includes(overNum)) {
        inn.completedOvers.push(overNum);
      }
    }

    // Batter stats
    const batter = ensureBatter(inn, ball.batter);
    ensureBatter(inn, ball.nonStriker);
    if (batter) {
      batter.runs += runsOffBat;
      // Wide does NOT count as a ball faced; noball and legal balls DO count
      if (ball.extrasType !== 'wide') {
        batter.balls += 1;
      }
      if (runsOffBat === 4) batter.fours += 1;
      if (runsOffBat === 6) batter.sixes += 1;
    }

    // Bowler stats
    const bowler = ensureBowler(inn, ball.bowler);
    if (bowler) {
      if (isLegal) bowler.legalBalls += 1;
      // Byes and leg-byes are NOT charged to the bowler
      if (ball.extrasType !== 'bye' && ball.extrasType !== 'legbye') {
        bowler.runs += totalRuns;
      }
      if (ball.extrasType === 'wide') bowler.wides += 1;
      if (ball.extrasType === 'noball') bowler.noballs += 1;
      if (isLegal && totalRuns === 0) bowler.dots += 1;
    }

    // Wicket handling
    if (ball.isWicket) {
      inn.wickets += 1;
      const outName = ball.dismissedBatter || ball.batter;
      const outBatter = ensureBatter(inn, outName);
      if (outBatter) {
        outBatter.out = true;
        outBatter.dismissal = `${ball.wicketType || 'out'} b ${ball.bowler}`;
      }
      if (bowler && ball.wicketType !== 'run out') {
        bowler.wickets += 1;
      }
      inn.fallOfWickets.push({
        wicketNumber: inn.wickets,
        score: inn.runs,
        over: formatOvers(inn.legalBalls),
        batter: outName,
        bowler: ball.bowler,
        type: ball.wicketType || 'out',
      });
    }

    // Mark innings completion
    if (
      ball.inningsCompleted ||
      inn.wickets >= 10 ||
      inn.legalBalls >= maxLegalBalls ||
      (ball.innings === 2 && inn2.runs > inn1.runs)
    ) {
      inn.completed = true;
    }

    inn.lastStriker = ball.batter;
    inn.lastNonStriker = ball.nonStriker;
    inn.lastBowler = ball.bowler;

    inn.recentBalls.push({
      seq: ball.seq,
      innings: ball.innings,
      over: overNum,
      displayBall: ball.displayBall,
      label,
      totalRuns,
      runsOffBat,
      extrasType: ball.extrasType || 'none',
      isLegal,
      isWicket: Boolean(ball.isWicket),
      batter: ball.batter,
      bowler: ball.bowler,
    });
  }

  const finalInn1 = finalizeInnings(inn1);
  const finalInn2 = finalizeInnings(inn2);

  // Determine current innings & match result
  let currentInnings = 1;
  if (inn2.legalBalls > 0 || inn2.startedOvers.length > 0 || inn1.completed) {
    currentInnings = 2;
  }

  const target = inn1.completed ? inn1.runs + 1 : null;
  const matchCompleted = Boolean(inn1.completed && inn2.completed);

  let chase = null;
  if (target !== null) {
    const runsNeeded = Math.max(0, target - inn2.runs);
    const ballsRemaining = Math.max(0, maxLegalBalls - inn2.legalBalls);
    const requiredRunRate = ballsRemaining > 0 ? calcRunRate(runsNeeded, ballsRemaining) : '0.00';
    chase = {
      target,
      runsNeeded,
      ballsRemaining,
      requiredRunRate,
    };
  }

  let resultText = null;
  if (matchCompleted) {
    if (inn2.runs > inn1.runs) {
      const wicketsLeft = Math.max(1, 10 - inn2.wickets);
      resultText = `${finalInn2.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (inn1.runs > inn2.runs) {
      const margin = inn1.runs - inn2.runs;
      resultText = `${finalInn1.battingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
    } else {
      resultText = 'Match Tied!';
    }
  }

  const activeInn = currentInnings === 1 ? finalInn1 : finalInn2;

  // Determine the next open over for predictions
  let nextOpenPredictionOver = null;
  if (!matchCompleted) {
    if (!finalInn1.completed) {
      const maxStarted = finalInn1.startedOvers.length > 0 ? Math.max(...finalInn1.startedOvers) : 0;
      const candidate = maxStarted + 1;
      if (candidate <= oversPerInnings) {
        nextOpenPredictionOver = { innings: 1, over: candidate };
      } else if (finalInn1.startedOvers.length === 0) {
        nextOpenPredictionOver = { innings: 1, over: 1 };
      }
    } else if (!finalInn2.completed) {
      const maxStarted = finalInn2.startedOvers.length > 0 ? Math.max(...finalInn2.startedOvers) : 0;
      const candidate = maxStarted + 1;
      if (candidate <= oversPerInnings) {
        nextOpenPredictionOver = { innings: 2, over: candidate };
      }
    }
  }

  // Active batters / bowler for headline strip
  const currentOverBalls =
    activeInn.overSummaries.length > 0
      ? activeInn.overSummaries[activeInn.overSummaries.length - 1].balls
      : [];

  return {
    matchId: match?.matchId || 'demo',
    title: match?.title || `${teamAName} vs ${teamBName}`,
    cycle: match?.currentCycle || 1,
    oversPerInnings,
    lastSeq,
    currentInnings,
    matchCompleted,
    resultText,
    toss: match?.toss || '',
    teams: {
      teamA: { name: teamAName, shortName: teamAShort, color: match?.teams?.teamA?.color || '#10B981' },
      teamB: { name: teamBName, shortName: teamBShort, color: match?.teams?.teamB?.color || '#3B82F6' },
    },
    score: {
      battingTeam: activeInn.battingTeam,
      bowlingTeam: activeInn.bowlingTeam,
      runs: activeInn.runs,
      wickets: activeInn.wickets,
      legalBalls: activeInn.legalBalls,
      overs: activeInn.overs,
      runRate: activeInn.runRate,
    },
    chase,
    nextOpenPredictionOver,
    currentOverBalls,
    lastBall: lastBall
      ? {
          seq: lastBall.seq,
          innings: lastBall.innings,
          over: lastBall.over,
          displayBall: lastBall.displayBall,
          label: lastBall.label || buildBallLabel(lastBall),
          batter: lastBall.batter,
          bowler: lastBall.bowler,
          totalRuns: lastBall.totalRuns,
          isWicket: Boolean(lastBall.isWicket),
          commentary: lastBall.commentary || '',
        }
      : null,
    innings: [finalInn1, finalInn2],
  };
}

/**
 * Check whether predictions for (innings, over) are locked.
 * Locked the moment the FIRST ball of that over is bowled (or once that innings completes).
 */
export function checkOverLock(scorecard, innings, over) {
  const maxOvers = scorecard.oversPerInnings || 6;
  if (innings !== 1 && innings !== 2) {
    return { locked: true, reason: 'Innings must be 1 or 2.' };
  }
  if (!Number.isInteger(over) || over < 1 || over > maxOvers) {
    return { locked: true, reason: `Over must be an integer between 1 and ${maxOvers}.` };
  }

  if (scorecard.matchCompleted) {
    return { locked: true, reason: 'Match is already completed.' };
  }

  const innData = scorecard.innings.find((i) => i.innings === innings);
  if (!innData) {
    return { locked: true, reason: 'Invalid innings.' };
  }

  if (innData.completed) {
    return { locked: true, reason: `Innings ${innings} is already completed.` };
  }

  if (scorecard.currentInnings > innings) {
    return { locked: true, reason: `Innings ${innings} has already ended.` };
  }

  if (innData.startedOvers.includes(over)) {
    return { locked: true, reason: `Over ${over} has already started — predictions are locked.` };
  }

  const maxStarted = innData.startedOvers.length > 0 ? Math.max(...innData.startedOvers) : 0;
  if (over <= maxStarted) {
    return { locked: true, reason: `Over ${over} has already started — predictions are locked.` };
  }

  return { locked: false, reason: null };
}
