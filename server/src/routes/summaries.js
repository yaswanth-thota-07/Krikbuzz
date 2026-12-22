import { Router } from 'express';
import { JsonCache, sendCached } from '../lib/jsonCache.js';
import { HttpError } from '../middleware/errors.js';

// `summaries` is a Map of match id to Summaries.
export function createSummariesRouter(summaries) {
  const router = Router();
  const cache = new JsonCache(8);

  router.param('id', (req, _res, next, id) => {
    req.summaries = summaries.get(id);
    next(req.summaries ? undefined : new HttpError(404, `No match with id ${id}`));
  });

  router.get('/:id/summaries', async (req, res) => {
    const { version, summaries } = req.summaries.view();
    await sendCached(req, res, cache.get(`${req.params.id}:${version}`, () => ({ summaries })));
  });

  return router;
}
