import { Router } from 'express';
import { z } from 'zod';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { Prediction, PREDICTION_BUCKETS } from '../models/Prediction.js';
import { computeScorecard, checkOverLock } from '../services/scorecard.js';
import { getLeaderboard } from '../services/predictionEngine.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { requireAuth, optionalAuth } from '../middleware/auth.js';

const router = Router();

const createPredictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(20),
  bucket: z.enum(PREDICTION_BUCKETS, {
    errorMap: () => ({ message: 'bucket must be one of "0-5", "6-10", or "11+"' }),
  }),
});

// POST /api/matches/:id/predictions
router.post(
  '/:id/predictions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const matchId = req.params.id;
    const { innings, over, bucket } = createPredictionSchema.parse(req.body);

    const match = await Match.findOne({ matchId }).lean();
    if (!match) throw new HttpError(404, `Match "${matchId}" not found.`);

    const cycleBalls = await Ball.find({ matchId, cycle: match.currentCycle })
      .sort({ seq: 1 })
      .lean();
    const scorecard = computeScorecard(match, cycleBalls);

    const lockCheck = checkOverLock(scorecard, innings, over);
    if (lockCheck.locked) {
      throw new HttpError(409, lockCheck.reason, { locked: true });
    }

    // Check duplicate before insert (unique index also guarantees atomic race protection)
    const existing = await Prediction.findOne({
      matchId,
      cycle: match.currentCycle,
      userId: req.user._id,
      innings,
      over,
    });
    if (existing) {
      throw new HttpError(409, `You have already predicted Over ${over} of Innings ${innings}.`, {
        duplicate: true,
      });
    }

    const prediction = await Prediction.create({
      matchId,
      cycle: match.currentCycle,
      userId: req.user._id,
      userName: req.user.name,
      innings,
      over,
      bucket,
      status: 'pending',
    });

    return res.status(201).json({
      prediction: prediction.toJSON(),
    });
  })
);

// GET /api/matches/:id/predictions (current authenticated fan's predictions)
router.get(
  '/:id/predictions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const matchId = req.params.id;
    const predictions = await Prediction.find({
      matchId,
      userId: req.user._id,
    })
      .sort({ createdAt: -1 })
      .limit(40);

    return res.json({
      predictions: predictions.map((p) => p.toJSON()),
    });
  })
);

// GET /api/matches/:id/leaderboard
router.get(
  '/:id/leaderboard',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const matchId = req.params.id;
    const match = await Match.findOne({ matchId }).lean();
    if (!match) throw new HttpError(404, `Match "${matchId}" not found.`);

    const leaderboard = await getLeaderboard(matchId, 50);
    const myRank = req.user
      ? leaderboard.find((row) => row.userId === String(req.user._id)) || null
      : null;

    return res.json({
      matchId,
      leaderboard,
      myRank,
    });
  })
);

export default router;
