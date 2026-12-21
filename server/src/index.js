import { createServer } from 'node:http';
import { createApp } from './app.js';
import { connectDb, disconnectDb } from './config/db.js';
import { env } from './config/env.js';

await connectDb(env.MONGODB_URI);

// A plain HTTP server, because the WebSocket hub will share this port in step 3.
const server = createServer(createApp());
server.listen(env.PORT, () => console.log(`Server listening on port ${env.PORT}`));

function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(async () => {
    await disconnectDb();
    process.exit(0);
  });
  // Do not hang forever if a connection refuses to close.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
