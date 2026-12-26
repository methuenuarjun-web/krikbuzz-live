import test from 'node:test';
import assert from 'node:assert/strict';
import { computeScorecard, formatOvers, calcRunRate } from '../services/scorecard.js';

const mockMatch = {
  matchId: 'demo',
  oversPerInnings: 2,
  currentCycle: 1,
  teams: {
    teamA: { name: 'India Blue', shortName: 'IND' },
    teamB: { name: 'Mumbai Strikers', shortName: 'MUM' },
  },
};

test('formatOvers and calcRunRate format legal balls accurately', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(1), '0.1');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(11), '1.5');
  assert.equal(calcRunRate(0, 0), '0.00');
  assert.equal(calcRunRate(12, 6), '12.00');
  assert.equal(calcRunRate(9, 3), '18.00');
});

test('computeScorecard handles legal balls, wides, noballs, byes, legbyes, and wickets', () => {
  const balls = [
    // Ball 1: 4 off bat (legal 1)
    {
      seq: 1, innings: 1, over: 1, ballInOver: 1, displayBall: '0.1',
      batter: 'Rohit', nonStriker: 'Virat', bowler: 'Boult',
      runsOffBat: 4, extrasType: 'none', extrasRuns: 0, totalRuns: 4, isLegal: true, isWicket: false,
    },
    // Wide: +1 run, NOT legal, NOT ball faced by batter
    {
      seq: 2, innings: 1, over: 1, ballInOver: 2, displayBall: '0.1',
      batter: 'Rohit', nonStriker: 'Virat', bowler: 'Boult',
      runsOffBat: 0, extrasType: 'wide', extrasRuns: 1, totalRuns: 1, isLegal: false, isWicket: false,
    },
    // No-ball with 2 off bat: +3 total, NOT legal, DOES count as ball faced
    {
      seq: 3, innings: 1, over: 1, ballInOver: 2, displayBall: '0.1',
      batter: 'Rohit', nonStriker: 'Virat', bowler: 'Boult',
      runsOffBat: 2, extrasType: 'noball', extrasRuns: 1, totalRuns: 3, isLegal: false, isWicket: false,
    },
    // Bye: +1 run, legal 2, NOT charged to bowler
    {
      seq: 4, innings: 1, over: 1, ballInOver: 2, displayBall: '0.2',
      batter: 'Rohit', nonStriker: 'Virat', bowler: 'Boult',
      runsOffBat: 0, extrasType: 'bye', extrasRuns: 1, totalRuns: 1, isLegal: true, isWicket: false,
    },
    // Wicket: run out (NOT credited to bowler), legal 3
    {
      seq: 5, innings: 1, over: 1, ballInOver: 3, displayBall: '0.3',
      batter: 'Virat', nonStriker: 'Rohit', bowler: 'Boult',
      runsOffBat: 0, extrasType: 'none', extrasRuns: 0, totalRuns: 0,
      isLegal: true, isWicket: true, wicketType: 'run out', dismissedBatter: 'Virat',
    },
    // Wicket: caught (credited to bowler), legal 4
    {
      seq: 6, innings: 1, over: 1, ballInOver: 4, displayBall: '0.4',
      batter: 'SKY', nonStriker: 'Rohit', bowler: 'Boult',
      runsOffBat: 0, extrasType: 'none', extrasRuns: 0, totalRuns: 0,
      isLegal: true, isWicket: true, wicketType: 'caught', dismissedBatter: 'SKY',
    },
  ];

  const card = computeScorecard(mockMatch, balls);
  assert.equal(card.score.runs, 9);
  assert.equal(card.score.wickets, 2);
  assert.equal(card.score.legalBalls, 4);
  assert.equal(card.score.overs, '0.4');
  assert.equal(card.score.runRate, '13.50');

  const inn1 = card.innings[0];
  assert.equal(inn1.extras.total, 3);
  assert.equal(inn1.extras.wides, 1);
  assert.equal(inn1.extras.noballs, 1);
  assert.equal(inn1.extras.byes, 1);

  const rohit = inn1.batters.find((b) => b.name === 'Rohit');
  assert.equal(rohit.runs, 6);
  // Faced: 4 (legal) + nb (counts) + bye (legal) = 3 balls; wide excluded!
  assert.equal(rohit.balls, 3);

  const boult = inn1.bowlers.find((bw) => bw.name === 'Boult');
  // Runs conceded: 4 + 1 (wd) + 3 (nb) + 0 (bye excluded) = 8
  assert.equal(boult.runs, 8);
  assert.equal(boult.overs, '0.4');
  // Only caught wicket credited; run out excluded
  assert.equal(boult.wickets, 1);
});

test('computeScorecard calculates chase target and required run rate correctly', () => {
  const inn1Balls = Array.from({ length: 12 }, (_, i) => ({
    seq: i + 1,
    innings: 1,
    over: Math.floor(i / 6) + 1,
    ballInOver: (i % 6) + 1,
    displayBall: formatOvers(i + 1),
    batter: 'Rohit',
    nonStriker: 'Virat',
    bowler: 'Boult',
    runsOffBat: 2,
    extrasType: 'none',
    extrasRuns: 0,
    totalRuns: 2,
    isLegal: true,
    isWicket: false,
  }));

  const inn2Balls = [
    {
      seq: 13, innings: 2, over: 1, ballInOver: 1, displayBall: '0.1',
      batter: 'Jaiswal', nonStriker: 'Ishan', bowler: 'Bumrah',
      runsOffBat: 6, extrasType: 'none', extrasRuns: 0, totalRuns: 6, isLegal: true, isWicket: false,
    },
  ];

  const card = computeScorecard(mockMatch, [...inn1Balls, ...inn2Balls]);
  assert.equal(card.currentInnings, 2);
  assert.equal(card.chase.target, 25);
  assert.equal(card.chase.runsNeeded, 19);
  assert.equal(card.chase.ballsRemaining, 11);
  assert.equal(card.chase.requiredRunRate, '10.36');
});
