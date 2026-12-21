import { createServer } from 'node:http';
import { createApp } from './app.js';
import { connectDb, disconnectDb } from './config/db.js';
import { env } from './config/env.js';
import { LiveMatch } from './live/liveMatch.js';
import { createMongoStore } from './live/mongoStore.js';
import { createPredictionStore } from './live/predictionStore.js';
import { Predictions } from './live/predictions.js';
import { Hub } from './realtime/hub.js';

await connectDb(env.MONGODB_URI);

const name = 'Coastal Comets vs Hilltop Hawks';
const demo = new LiveMatch({ id: 'demo', name, store: createMongoStore('demo', name) });
await demo.load();
const matches = new Map([[demo.id, demo]]);

// The API, the web client and the WebSocket hub share one port.
const hub = new Hub({ matches });
const demoPredictions = new Predictions({
  match: demo,
  store: createPredictionStore(demo.id),
  broadcast: (message) => hub.broadcast(demo.id, message),
});
await demoPredictions.start();

const predictions = new Map([[demo.id, demoPredictions]]);
const server = createServer(createApp({ matches, predictions }));
hub.attach(server);

server.listen(env.PORT, () => console.log(`Server listening on port ${env.PORT}`));
demo.start();

async function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  // Do not hang forever if a connection refuses to close.
  setTimeout(() => process.exit(1), 10_000).unref();
  await demo.stop();
  await demoPredictions.idle();
  hub.close();
  server.close(async () => {
    await disconnectDb();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
