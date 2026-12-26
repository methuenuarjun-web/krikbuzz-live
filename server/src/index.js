import http from 'node:http';
import { config } from './config.js';
import { connectDB, disconnectDB } from './db.js';
import { createApp } from './app.js';
import { pubsub } from './services/pubsub.js';
import { ensureSeedData } from './scripts/seed.js';
import { attachWebSocketHub } from './ws/hub.js';
import { simulator } from './services/simulator.js';

async function bootstrap() {
  await connectDB(config.mongodbUri);
  await pubsub.init();
  await ensureSeedData();

  const app = createApp();
  const server = http.createServer(app);
  const wsHub = attachWebSocketHub(server);

  server.listen(config.port, () => {
    console.log(`[Krikbuzz Live] ${config.instanceId} listening on http://localhost:${config.port}`);
    console.log(`[Krikbuzz Live] WebSocket endpoint ready at ws://localhost:${config.port}/ws?matchId=demo`);
  });

  if (config.simulatorEnabled) {
    simulator.start(config.demoMatchId);
  } else {
    console.log('[Simulator] Disabled on this instance (SIMULATOR_ENABLED=false)');
  }

  async function shutdown(signal) {
    console.log(`\n[Krikbuzz Live] Received ${signal}, shutting down cleanly...`);
    simulator.stop();
    await wsHub.close();
    await new Promise((resolve) => server.close(() => resolve()));
    await pubsub.close();
    await disconnectDB();
    process.exit(0);
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[Krikbuzz Live] Fatal startup error:', err);
  process.exit(1);
});
