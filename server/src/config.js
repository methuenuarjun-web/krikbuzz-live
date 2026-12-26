import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env if present, then server/.env
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const toInt = (val, fallback) => {
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) ? n : fallback;
};

const toBool = (val, fallback) => {
  if (val === undefined || val === '') return fallback;
  return val === 'true' || val === '1' || val === 'yes';
};

export const config = {
  port: toInt(process.env.PORT, 4000),
  instanceId: process.env.INSTANCE_ID || `api-${process.pid}`,
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || '*',

  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/krikbuzz_live',
  redisUrl: (process.env.REDIS_URL || '').trim(),

  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-in-production-krikbuzz-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'AdminChangeMe123!',
  adminName: process.env.ADMIN_NAME || 'Match Admin',

  simulatorEnabled: toBool(process.env.SIMULATOR_ENABLED, true),
  demoMatchId: process.env.DEMO_MATCH_ID || 'demo',
  ballIntervalMs: Math.max(500, toInt(process.env.BALL_INTERVAL_MS, 2500)),
  demoOversPerInnings: Math.max(1, Math.min(20, toInt(process.env.DEMO_OVERS_PER_INNINGS, 6))),
  loopPauseMs: Math.max(1000, toInt(process.env.LOOP_PAUSE_MS, 6000)),

  llm: {
    provider: (process.env.LLM_PROVIDER || '').trim().toLowerCase(),
    apiKey: (process.env.LLM_API_KEY || '').trim(),
    model: (process.env.LLM_MODEL || '').trim(),
    baseUrl: (process.env.LLM_BASE_URL || '').trim(),
    timeoutMs: toInt(process.env.LLM_TIMEOUT_MS, 6000),
  },
};
