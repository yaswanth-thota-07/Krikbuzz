import { Router } from 'express';
import { predictionSchema } from '../lib/schemas.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { validateBody } from '../middleware/validate.js';

// `predictions` is a Map of match id to Predictions.
export function createPredictionsRouter(predictions) {
  const router = Router();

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

  router.get('/:id/leaderboard', (req, res) => {
    res.json(req.predictions.leaderboard());
  });

  return router;
}
