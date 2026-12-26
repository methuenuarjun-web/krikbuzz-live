import { Router } from 'express';
import { z } from 'zod';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { computeScorecard } from '../services/scorecard.js';
import { askTheMatch } from '../services/askMatch.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { optionalAuth } from '../middleware/auth.js';

const router = Router();

const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, 'Please enter a valid question.')
    .max(300, 'Question is too long (max 300 chars).'),
});

// POST /api/matches/:id/ask
router.post(
  '/:id/ask',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const matchId = req.params.id;
    const { question } = askSchema.parse(req.body);

    const match = await Match.findOne({ matchId }).lean();
    if (!match) throw new HttpError(404, `Match "${matchId}" not found.`);

    const cycleBalls = await Ball.find({ matchId, cycle: match.currentCycle })
      .sort({ seq: 1 })
      .lean();
    const scorecard = computeScorecard(match, cycleBalls);

    const result = await askTheMatch(question, scorecard);

    return res.json({
      question,
      answer: result.answer,
      grounded: result.grounded,
      source: result.source,
    });
  })
);

export default router;
