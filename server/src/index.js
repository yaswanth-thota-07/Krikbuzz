import { createGemini } from './ai/gemini.js';
import { connectDb, disconnectDb } from './config/db.js';
import { env } from './config/env.js';
import { createChatStore } from './live/chatStore.js';
import { createMongoStore } from './live/mongoStore.js';
import { createPredictionStore } from './live/predictionStore.js';
import { createSummaryStore } from './live/summaryStore.js';
import { createMatchCentre } from './matchCentre.js';
import { RedisBus } from './realtime/bus.js';

const id = 'demo';
const name = 'Coastal Comets vs Hilltop Hawks';

await connectDb(env.MONGODB_URI);
if (!env.GEMINI_API_KEY) console.warn('GEMINI_API_KEY is not set: AI features run in their simple form');

const centre = await createMatchCentre({
  id,
  name,
  matchStore: createMongoStore(id, name),
  predictionStore: createPredictionStore(id),
  chatStore: createChatStore(id),
  summaryStore: createSummaryStore(id),
  ai: env.GEMINI_API_KEY ? createGemini({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL }) : null,
  bus: env.REDIS_URL ? new RedisBus({ url: env.REDIS_URL, channel: id }) : null,
  commentaryBatch: env.COMMENTARY_BATCH,
});
await centre.start(env.PORT);
console.log(`Server listening on port ${env.PORT}`);

async function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  // Do not hang forever if a connection refuses to close.
  setTimeout(() => process.exit(1), 10_000).unref();
  await centre.stop();
  await disconnectDb();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
