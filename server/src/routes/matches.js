import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Router } from 'express';
import { z } from 'zod';
import { OUTCOMES } from '../engine/delivery.js';
import { JsonCache, sendCached } from '../lib/jsonCache.js';
import { sinceSchema } from '../lib/schemas.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { validateBody } from '../middleware/validate.js';

const simulateSchema = z.object({
  balls: z.number().int().min(1).max(36).default(1),
  outcome: z.enum(OUTCOMES).optional(),
});

// Writes { "balls": [...] } piece by piece. A day of balls is about 15 MB, too much
// to hold in memory for several fans at once.
async function* ballsJson(balls) {
  let prefix = '{"balls":[';
  for await (const ball of balls) {
    yield prefix + JSON.stringify(ball);
    prefix = ',';
  }
  yield prefix === ',' ? ']}' : `${prefix}]}`;
}

// `matches` is a Map of match id to LiveMatch.
export function createMatchesRouter(matches) {
  const router = Router();
  const cache = new JsonCache();

  router.param('id', (req, _res, next, id) => {
    req.match = matches.get(id);
    next(req.match ? undefined : new HttpError(404, `No match with id ${id}`));
  });

  router.get('/', (_req, res) => {
    res.json({ matches: [...matches.values()].map((match) => match.summary()) });
  });

  router.get('/:id', async (req, res) => {
    const { match } = req;
    await sendCached(req, res, cache.get(`card:${match.id}:${match.version}`, () => ({ match: match.scorecard() })));
  });

  router.get('/:id/balls', async (req, res) => {
    const since = sinceSchema.safeParse(req.query.since ?? 0);
    if (!since.success) throw new HttpError(400, 'since must be a whole number, 0 or more');
    const { match } = req;
    // Fans who open the app within the same ball all ask for the same recent balls.
    if (match.hasInMemory(since.data)) {
      const key = `balls:${match.id}:${match.version}:${since.data}`;
      const balls = async () => {
        const list = [];
        for await (const ball of match.ballsSince(since.data)) list.push(ball);
        return { balls: list };
      };
      return sendCached(req, res, cache.get(key, balls));
    }
    res.type('json');
    try {
      await pipeline(Readable.from(ballsJson(req.match.ballsSince(since.data))), res);
    } catch (err) {
      // The fan closing the page part-way is normal.
      if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw err;
    }
  });

  // Bowls extra balls at once, for demos. The match never pauses.
  router.post('/:id/simulate', requireAuth, requireAdmin, validateBody(simulateSchema), async (req, res) => {
    const { balls: count, outcome } = req.body;
    const balls = [];
    for (let i = 0; i < count; i++) {
      const ball = await req.match.bowl(outcome);
      if (ball) balls.push(ball);
    }
    res.json({ balls });
  });

  return router;
}
