import { Prediction, PREDICTION_BUCKETS } from '../models/Prediction.js';

export { PREDICTION_BUCKETS };

/**
 * Map actual total runs in an over to its prediction bucket.
 *  0-5  -> index 0
 *  6-10 -> index 1
 *  11+  -> index 2
 */
export function getRunsBucket(runs) {
  const safe = Math.max(0, Number(runs) || 0);
  if (safe <= 5) return '0-5';
  if (safe <= 10) return '6-10';
  return '11+';
}

/**
 * Score a prediction against actual over runs:
 *  - Exact bucket match: 10 points
 *  - Adjacent bucket ("next one"): 3 points
 *  - Otherwise: 0 points
 */
export function scorePredictionBucket(predictedBucket, actualRuns) {
  const actualBucket = getRunsBucket(actualRuns);
  const predIdx = PREDICTION_BUCKETS.indexOf(predictedBucket);
  const actualIdx = PREDICTION_BUCKETS.indexOf(actualBucket);

  if (predIdx === -1 || actualIdx === -1) {
    return { actualBucket, points: 0, outcome: 'miss' };
  }

  const distance = Math.abs(predIdx - actualIdx);
  if (distance === 0) return { actualBucket, points: 10, outcome: 'exact' };
  if (distance === 1) return { actualBucket, points: 3, outcome: 'near' };
  return { actualBucket, points: 0, outcome: 'miss' };
}

/**
 * Score all pending predictions for a completed (matchId, cycle, innings, over).
 */
export async function scoreCompletedOver({ matchId, cycle, innings, over, actualRuns }) {
  const pending = await Prediction.find({
    matchId,
    cycle,
    innings,
    over,
    status: 'pending',
  });

  if (pending.length === 0) {
    return { scoredCount: 0, actualBucket: getRunsBucket(actualRuns), actualRuns };
  }

  const now = new Date();
  const actualBucket = getRunsBucket(actualRuns);
  const ops = pending.map((pred) => {
    const { points, outcome } = scorePredictionBucket(pred.bucket, actualRuns);
    return {
      updateOne: {
        filter: { _id: pred._id, status: 'pending' },
        update: {
          $set: {
            status: 'scored',
            actualRuns,
            actualBucket,
            points,
            outcome,
            scoredAt: now,
          },
        },
      },
    };
  });

  await Prediction.bulkWrite(ops);
  return { scoredCount: pending.length, actualBucket, actualRuns };
}

/**
 * Aggregate live leaderboard for a match (across all cycles so demo loops don't erase points).
 */
export async function getLeaderboard(matchId, limit = 50) {
  const rows = await Prediction.aggregate([
    { $match: { matchId } },
    {
      $group: {
        _id: '$userId',
        userName: { $last: '$userName' },
        points: { $sum: '$points' },
        predictionsCount: { $sum: 1 },
        scoredCount: {
          $sum: { $cond: [{ $eq: ['$status', 'scored'] }, 1, 0] },
        },
        exactHits: {
          $sum: { $cond: [{ $eq: ['$outcome', 'exact'] }, 1, 0] },
        },
        nearHits: {
          $sum: { $cond: [{ $eq: ['$outcome', 'near'] }, 1, 0] },
        },
      },
    },
    {
      $sort: {
        points: -1,
        exactHits: -1,
        nearHits: -1,
        scoredCount: -1,
        userName: 1,
      },
    },
    { $limit: Math.max(1, Math.min(100, limit)) },
  ]);

  return rows.map((row, idx) => ({
    rank: idx + 1,
    userId: String(row._id),
    name: row.userName,
    points: row.points,
    exactHits: row.exactHits,
    nearHits: row.nearHits,
    scoredCount: row.scoredCount,
    predictionsCount: row.predictionsCount,
  }));
}
