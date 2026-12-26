import test from 'node:test';
import assert from 'node:assert/strict';
import { getRunsBucket, scorePredictionBucket } from '../services/predictionEngine.js';
import { checkOverLock, computeScorecard } from '../services/scorecard.js';

const mockMatch = {
  matchId: 'demo',
  oversPerInnings: 6,
  currentCycle: 1,
  teams: {
    teamA: { name: 'India Blue', shortName: 'IND' },
    teamB: { name: 'Mumbai Strikers', shortName: 'MUM' },
  },
};

test('getRunsBucket maps runs to 0-5, 6-10, 11+', () => {
  assert.equal(getRunsBucket(0), '0-5');
  assert.equal(getRunsBucket(5), '0-5');
  assert.equal(getRunsBucket(6), '6-10');
  assert.equal(getRunsBucket(10), '6-10');
  assert.equal(getRunsBucket(11), '11+');
  assert.equal(getRunsBucket(24), '11+');
});

test('scorePredictionBucket awards 10 exact, 3 adjacent, 0 miss', () => {
  assert.deepEqual(scorePredictionBucket('0-5', 4), {
    actualBucket: '0-5',
    points: 10,
    outcome: 'exact',
  });
  assert.deepEqual(scorePredictionBucket('0-5', 8), {
    actualBucket: '6-10',
    points: 3,
    outcome: 'near',
  });
  assert.deepEqual(scorePredictionBucket('0-5', 14), {
    actualBucket: '11+',
    points: 0,
    outcome: 'miss',
  });
  assert.deepEqual(scorePredictionBucket('6-10', 3), {
    actualBucket: '0-5',
    points: 3,
    outcome: 'near',
  });
  assert.deepEqual(scorePredictionBucket('6-10', 15), {
    actualBucket: '11+',
    points: 3,
    outcome: 'near',
  });
  assert.deepEqual(scorePredictionBucket('11+', 2), {
    actualBucket: '0-5',
    points: 0,
    outcome: 'miss',
  });
});

test('checkOverLock locks an over once its first ball is bowled', () => {
  const emptyCard = computeScorecard(mockMatch, []);
  assert.equal(checkOverLock(emptyCard, 1, 1).locked, false);
  assert.equal(checkOverLock(emptyCard, 1, 2).locked, false);

  const startedCard = computeScorecard(mockMatch, [
    {
      seq: 1, innings: 1, over: 1, ballInOver: 1, displayBall: '0.1',
      batter: 'Rohit', nonStriker: 'Virat', bowler: 'Boult',
      runsOffBat: 1, extrasType: 'none', extrasRuns: 0, totalRuns: 1, isLegal: true, isWicket: false,
    },
  ]);

  assert.equal(checkOverLock(startedCard, 1, 1).locked, true);
  assert.equal(checkOverLock(startedCard, 1, 2).locked, false);
});
