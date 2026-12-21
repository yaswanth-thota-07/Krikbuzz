import { createServer } from 'node:http';
import { createGemini } from './ai/gemini.js';
import { createModerator } from './ai/moderation.js';
import { createApp } from './app.js';
import { connectDb, disconnectDb } from './config/db.js';
import { env } from './config/env.js';
import { Ask } from './live/ask.js';
import { Chat } from './live/chat.js';
import { createChatStore } from './live/chatStore.js';
import { Commentary } from './live/commentary.js';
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
const broadcast = (message) => hub.broadcast(demo.id, message);

const demoPredictions = new Predictions({
  match: demo,
  store: createPredictionStore(demo.id),
  broadcast,
});
await demoPredictions.start();

if (!env.GEMINI_API_KEY) console.warn('GEMINI_API_KEY is not set: AI features run in their simple form');
const ai = env.GEMINI_API_KEY
  ? createGemini({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL })
  : null;
const demoChat = new Chat({
  matchId: demo.id,
  store: createChatStore(demo.id),
  moderator: createModerator(ai),
  broadcast,
});

const demoCommentary = new Commentary({
  match: demo,
  ai,
  batch: env.COMMENTARY_BATCH,
  hasAudience: () => hub.hasFans(demo.id),
  publish: (seq, commentary) => hub.sendCommentary(demo.id, seq, commentary),
});
demoCommentary.start();

const app = createApp({
  matches,
  predictions: new Map([[demo.id, demoPredictions]]),
  chats: new Map([[demo.id, demoChat]]),
  asks: new Map([[demo.id, new Ask({ match: demo, ai })]]),
});
const server = createServer(app);
hub.attach(server);

server.listen(env.PORT, () => console.log(`Server listening on port ${env.PORT}`));
demo.start();

async function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  // Do not hang forever if a connection refuses to close.
  setTimeout(() => process.exit(1), 10_000).unref();
  await demo.stop();
  await Promise.all([demoPredictions.idle(), demoCommentary.stop()]);
  hub.close();
  server.close(async () => {
    await disconnectDb();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
