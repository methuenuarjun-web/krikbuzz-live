import { Router } from 'express';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { computeScorecard } from '../services/scorecard.js';
import { recordNextBall, resetMatchCycle } from '../services/ballService.js';
import { simulator } from '../services/simulator.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// GET /api/matches
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const matches = await Match.find().sort({ createdAt: 1 }).lean();
    const enriched = await Promise.all(
      matches.map(async (m) => {
        const cycleBalls = await Ball.find({ matchId: m.matchId, cycle: m.currentCycle })
          .sort({ seq: 1 })
          .lean();
        const scorecard = computeScorecard(m, cycleBalls);
        return {
          id: m.matchId,
          matchId: m.matchId,
          title: m.title,
          series: m.series,
          venue: m.venue,
          format: m.format,
          status: m.status,
          oversPerInnings: m.oversPerInnings,
          currentCycle: m.currentCycle,
          lastSeq: scorecard.lastSeq || m.nextSeq || 0,
          score: scorecard.score,
          currentInnings: scorecard.currentInnings,
          matchCompleted: scorecard.matchCompleted,
          resultText: scorecard.resultText,
          teams: scorecard.teams,
          simulatorRunning: m.matchId === simulator.matchId ? simulator.isRunning() : false,
        };
      })
    );

    res.json({ matches: enriched });
  })
);

// GET /api/matches/:id
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) throw new HttpError(404, `Match "${req.params.id}" not found.`);

    const cycleBalls = await Ball.find({ matchId: match.matchId, cycle: match.currentCycle })
      .sort({ seq: 1 })
      .lean();
    const scorecard = computeScorecard(match, cycleBalls);

    res.json({
      match: {
        id: match.matchId,
        matchId: match.matchId,
        title: match.title,
        series: match.series,
        venue: match.venue,
        format: match.format,
        status: match.status,
        toss: match.toss,
        oversPerInnings: match.oversPerInnings,
        currentCycle: match.currentCycle,
        inningsSummaries: match.inningsSummaries || [],
        simulatorRunning: match.matchId === simulator.matchId ? simulator.isRunning() : false,
      },
      scorecard,
      recentBalls: cycleBalls.slice(-30),
    });
  })
);

// GET /api/matches/:id/balls?since=<seq>
router.get(
  '/:id/balls',
  asyncHandler(async (req, res) => {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) throw new HttpError(404, `Match "${req.params.id}" not found.`);

    const rawSince = req.query.since;
    let since = 0;
    if (rawSince !== undefined && rawSince !== '') {
      const parsed = Number.parseInt(String(rawSince), 10);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new HttpError(400, 'Query param "since" must be a non-negative integer.');
      }
      since = parsed;
    }

    const limitRaw = req.query.limit;
    const limit =
      limitRaw !== undefined ? Math.max(1, Math.min(500, Number.parseInt(String(limitRaw), 10) || 200)) : 500;

    const balls = await Ball.find({
      matchId: req.params.id,
      seq: { $gt: since },
    })
      .sort({ seq: 1 })
      .limit(limit)
      .lean();

    const cleanBalls = balls.map(({ _id, __v, ...rest }) => rest);

    res.json({
      matchId: req.params.id,
      since,
      lastSeq: cleanBalls.length > 0 ? cleanBalls[cleanBalls.length - 1].seq : since,
      balls: cleanBalls,
    });
  })
);

// POST /api/matches/:id/simulate — ADMIN ONLY
router.post(
  '/:id/simulate',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const matchId = req.params.id;
    const match = await Match.findOne({ matchId });
    if (!match) throw new HttpError(404, `Match "${matchId}" not found.`);

    const body = req.body || {};
    const action = body.action;

    if (action === 'start') {
      match.status = 'live';
      await match.save();
      simulator.start(matchId);
      return res.json({ status: 'running', matchId });
    }

    if (action === 'stop' || action === 'pause') {
      match.status = 'paused';
      await match.save();
      return res.json({ status: 'paused', matchId });
    }

    if (action === 'reset') {
      const scorecard = await resetMatchCycle(matchId);
      return res.json({ status: 'reset', matchId, scorecard });
    }

    const count = Math.max(1, Math.min(12, Number.parseInt(body.count, 10) || 1));
    const hasOverride =
      body.runs !== undefined ||
      body.runsOffBat !== undefined ||
      body.extrasType !== undefined ||
      body.isWicket !== undefined;

    const results = [];
    for (let i = 0; i < count; i++) {
      const r = await recordNextBall(matchId, hasOverride ? body : null);
      results.push(r);
    }

    const latest = results[results.length - 1];
    return res.status(201).json({
      ball: latest.ball,
      balls: results.map((r) => r.ball),
      scorecard: latest.scorecard,
      scoringResult: latest.scoringResult,
    });
  })
);

export default router;
