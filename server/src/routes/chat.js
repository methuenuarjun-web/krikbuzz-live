import { Router } from 'express';
import { z } from 'zod';
import { Match } from '../models/Match.js';
import { ChatMessage } from '../models/ChatMessage.js';
import { checkChatRateLimit } from '../services/rateLimiter.js';
import { moderateChatMessage } from '../services/aiModeration.js';
import { pubsub } from '../services/pubsub.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty.').max(400, 'Message is too long (max 400 chars).'),
});

// GET /api/matches/:id/chat
router.get(
  '/:id/chat',
  asyncHandler(async (req, res) => {
    const matchId = req.params.id;
    const limit = Math.max(1, Math.min(100, Number.parseInt(String(req.query.limit || '50'), 10) || 50));

    const docs = await ChatMessage.find({ matchId })
      .sort({ createdAt: -1 })
      .limit(limit);

    res.json({
      matchId,
      messages: docs.reverse().map((m) => m.toJSON()),
    });
  })
);

// POST /api/matches/:id/chat
router.post(
  '/:id/chat',
  requireAuth,
  asyncHandler(async (req, res) => {
    const matchId = req.params.id;
    const match = await Match.findOne({ matchId }).lean();
    if (!match) throw new HttpError(404, `Match "${matchId}" not found.`);

    const { text } = chatSchema.parse(req.body);

    // 1. Rate limit: 5 messages per 10 seconds per user
    const rl = await checkChatRateLimit(String(req.user._id), 5, 10_000);
    if (!rl.allowed) {
      res.set('Retry-After', String(rl.retryAfterSec));
      return res.status(429).json({
        error: `Slow down! Rate limit is 5 messages per 10 seconds. Try again in ${rl.retryAfterSec}s.`,
        retryAfterSec: rl.retryAfterSec,
      });
    }

    // 2. AI + rule moderation — blocks abuse with HTTP 422
    const moderation = await moderateChatMessage(text);
    if (!moderation.allowed) {
      return res.status(422).json({
        error: moderation.reason || 'Message blocked by moderation.',
        flagged: true,
        source: moderation.source,
      });
    }

    // 3. Persist & broadcast in realtime
    const message = await ChatMessage.create({
      matchId,
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      text,
    });
    const messageJson = message.toJSON();

    await pubsub.publish(matchId, {
      type: 'chat',
      matchId,
      message: messageJson,
    });

    return res.status(201).json({
      message: messageJson,
      rateLimitRemaining: rl.remaining,
    });
  })
);

export default router;
