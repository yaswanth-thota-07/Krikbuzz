import { Router } from 'express';
import { JsonCache, sendCached } from '../lib/jsonCache.js';
import { predictionSchema } from '../lib/schemas.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { validateBody } from '../middleware/validate.js';

// `predictions` is a Map of match id to Predictions.
export function createPredictionsRouter(predictions) {
  const router = Router();
  const cache = new JsonCache(8);

  router.param('id', (req, _res, next, id) => {
    req.predictions = predictions.get(id);
    next(req.predictions ? undefined : new HttpError(404, `No match with id ${id}`));
  });

  router.post('/:id/predictions', requireAuth, validateBody(predictionSchema), async (req, res) => {
    res.status(201).json({ prediction: await req.predictions.predict(req.user, req.body) });
  });

  // The fan's own predictions for this match, and the over they can predict next.
  router.get('/:id/predictions', requireAuth, async (req, res) => {
    res.json(await req.predictions.ofUser(req.user.id));
  });

  router.get('/:id/leaderboard', async (req, res) => {
    const board = req.predictions.leaderboard();
    const key = `${req.params.id}:${req.predictions.version}:${board.runId}:${board.final}`;
    await sendCached(req, res, cache.get(key, () => board));
  });

  return router;
}
