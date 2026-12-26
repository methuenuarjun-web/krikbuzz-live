import { Router } from 'express';
import { isDBReady } from '../db.js';
import { pubsub } from '../services/pubsub.js';
import { config } from '../config.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    instance: config.instanceId,
    db: isDBReady() ? 'connected' : 'disconnected',
    pubsub: pubsub.mode,
    uptimeSec: Math.floor(process.uptime()),
  });
});

export default router;
