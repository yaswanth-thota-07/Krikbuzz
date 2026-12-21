import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { askSchema } from '../lib/schemas.js';
import { verifyToken } from '../lib/token.js';
import { HttpError } from '../middleware/errors.js';
import { validateBody } from '../middleware/validate.js';

// Open to everyone, so that a visitor can try it before signing up. The limit is per
// account when there is one, because many phones can share one network address.
const askLimiter = () =>
  rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => verifyToken((req.get('authorization') ?? '').split(' ')[1]) ?? ipKeyGenerator(req.ip),
    handler: (_req, _res, next) => next(new HttpError(429, 'Too many questions. Try again in a minute')),
  });

// `asks` is a Map of match id to Ask.
export function createAskRouter(asks) {
  const router = Router();

  router.param('id', (req, _res, next, id) => {
    req.ask = asks.get(id);
    next(req.ask ? undefined : new HttpError(404, `No match with id ${id}`));
  });

  router.post('/:id/ask', validateBody(askSchema), askLimiter(), async (req, res) => {
    res.json(await req.ask.ask(req.body.question));
  });

  return router;
}
