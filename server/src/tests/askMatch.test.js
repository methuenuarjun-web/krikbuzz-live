import test from 'node:test';
import assert from 'node:assert/strict';
import { computeScorecard } from '../services/scorecard.js';
import {
  answerDeterministically,
  buildFactsSnapshot,
  verifyAnswerNumbers,
  REFUSAL_MESSAGE,
} from '../services/askMatch.js';

const mockMatch = {
  matchId: 'demo',
  oversPerInnings: 6,
  currentCycle: 1,
  toss: 'India Blue won the toss and elected to bat first.',
  teams: {
    teamA: { name: 'India Blue', shortName: 'IND' },
    teamB: { name: 'Mumbai Strikers', shortName: 'MUM' },
  },
};

const sampleBalls = [
  {
    seq: 1, innings: 1, over: 1, ballInOver: 1, displayBall: '0.1',
    batter: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Trent Boult',
    runsOffBat: 6, extrasType: 'none', extrasRuns: 0, totalRuns: 6, isLegal: true, isWicket: false,
  },
  {
    seq: 2, innings: 1, over: 1, ballInOver: 2, displayBall: '0.2',
    batter: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Trent Boult',
    runsOffBat: 4, extrasType: 'none', extrasRuns: 0, totalRuns: 4, isLegal: true, isWicket: false,
  },
  {
    seq: 3, innings: 1, over: 1, ballInOver: 3, displayBall: '0.3',
    batter: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Trent Boult',
    runsOffBat: 0, extrasType: 'none', extrasRuns: 0, totalRuns: 0,
    isLegal: true, isWicket: true, wicketType: 'bowled', dismissedBatter: 'Rohit Sharma',
  },
];

test('answerDeterministically returns exact stats from stored balls', () => {
  const card = computeScorecard(mockMatch, sampleBalls);

  const top = answerDeterministically('who is the top scorer?', card);
  assert.equal(top.grounded, true);
  assert.match(top.answer, /Rohit Sharma/);
  assert.match(top.answer, /10 runs/);
  assert.match(top.answer, /3 balls/);

  const bowler = answerDeterministically('who is the best bowler?', card);
  assert.equal(bowler.grounded, true);
  assert.match(bowler.answer, /Trent Boult/);
  assert.match(bowler.answer, /1\/10/);

  const rr = answerDeterministically('what is the current run rate?', card);
  assert.equal(rr.grounded, true);
  assert.match(rr.answer, /20\.00/);
});

test('answerDeterministically refuses questions outside match data', () => {
  const card = computeScorecard(mockMatch, sampleBalls);

  const weather = answerDeterministically('What is the weather forecast tomorrow?', card);
  assert.equal(weather.grounded, false);
  assert.equal(weather.answer, REFUSAL_MESSAGE);

  const salary = answerDeterministically('What is Virat Kohli salary?', card);
  assert.equal(salary.grounded, false);
  assert.equal(salary.answer, REFUSAL_MESSAGE);
});

test('verifyAnswerNumbers catches hallucinated stats not in match snapshot', () => {
  const card = computeScorecard(mockMatch, sampleBalls);
  const facts = buildFactsSnapshot(card);

  const grounded = verifyAnswerNumbers('Rohit Sharma has scored 10 runs off 3 balls.', facts);
  assert.equal(grounded.valid, true);

  const hallucinated = verifyAnswerNumbers('Rohit Sharma has scored 87 runs off 42 balls.', facts);
  assert.equal(hallucinated.valid, false);
  assert.deepEqual(hallucinated.unverified, ['87', '42']);
});
