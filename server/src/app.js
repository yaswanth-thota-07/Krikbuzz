import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express from 'express';
import { errorHandler, notFound } from './middleware/errors.js';
import { createAlertsRouter } from './routes/alerts.js';
import { createAskRouter } from './routes/ask.js';
import { authRouter } from './routes/auth.js';
import { createChatRouter } from './routes/chat.js';
import { healthRouter } from './routes/health.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createSummariesRouter } from './routes/summaries.js';

const clientDist = fileURLToPath(new URL('../../client/dist', import.meta.url));

// Builds the app without opening a port, so tests can use it directly.
// Each option is a Map of match id to the object that runs that part of the match.
export function createApp({
  matches = new Map(),
  predictions = new Map(),
  chats = new Map(),
  asks = new Map(),
  summaries = new Map(),
  alerts = new Map(),
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  // The host puts one proxy in front of us. Trust it, so req.ip is the real visitor.
  app.set('trust proxy', 1);
  app.use(compression());
  app.use(express.json({ limit: '20kb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/matches', createMatchesRouter(matches));
  app.use('/api/matches', createPredictionsRouter(predictions));
  app.use('/api/matches', createChatRouter(chats));
  app.use('/api/matches', createAskRouter(asks));
  app.use('/api/matches', createSummariesRouter(summaries));
  app.use('/api/matches', createAlertsRouter(alerts));
  app.use('/api', notFound);

  // One server serves both the API and the built React app.
  if (existsSync(clientDist)) {
    app.use(
      express.static(clientDist, {
        setHeaders(res, file) {
          // Names in /assets change with their content, so they can be kept for good. The
          // page and the service worker must be checked every time, or updates would not arrive.
          const lasting = path.dirname(file).endsWith('assets');
          res.set('Cache-Control', lasting ? 'public, max-age=31536000, immutable' : 'no-cache');
        },
      }),
    );
    app.get('/{*path}', (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(path.join(clientDist, 'index.html'), { cacheControl: false });
    });
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
