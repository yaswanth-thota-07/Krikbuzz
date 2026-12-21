import { Router } from 'express';
import { HttpError } from '../middleware/errors.js';

// `summaries` is a Map of match id to Summaries.
export function createSummariesRouter(summaries) {
  const router = Router();

  router.param('id', (req, _res, next, id) => {
    req.summaries = summaries.get(id);
    next(req.summaries ? undefined : new HttpError(404, `No match with id ${id}`));
  });

  router.get('/:id/summaries', async (req, res) => {
    res.json({ summaries: await req.summaries.recent() });
  });

  return router;
}
