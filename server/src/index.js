import { createServer } from 'node:http';
import { createApp } from './app.js';
import { connectDb, disconnectDb } from './config/db.js';
import { env } from './config/env.js';
import { LiveMatch } from './live/liveMatch.js';
import { createMongoStore } from './live/mongoStore.js';

await connectDb(env.MONGODB_URI);

const name = 'Coastal Comets vs Hilltop Hawks';
const demo = new LiveMatch({ id: 'demo', name, store: createMongoStore('demo', name) });
await demo.load();
demo.start();

// A plain HTTP server, because the WebSocket hub will share this port in step 3.
const server = createServer(createApp({ matches: new Map([[demo.id, demo]]) }));
server.listen(env.PORT, () => console.log(`Server listening on port ${env.PORT}`));

function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(async () => {
    await demo.stop();
    await disconnectDb();
    process.exit(0);
  });
  // Do not hang forever if a connection refuses to close.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
