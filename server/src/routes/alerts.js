import { Router } from 'express';
import { alertOffSchema, alertOnSchema } from '../lib/schemas.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { validateBody } from '../middleware/validate.js';

// `alerts` is a Map of match id to Alerts.
export function createAlertsRouter(alerts) {
  const router = Router();

  router.param('id', (req, _res, next, id) => {
    req.alerts = alerts.get(id);
    next(req.alerts ? undefined : new HttpError(404, `No match with id ${id}`));
  });

  // The browser needs this key to subscribe. It is null if push is not set up.
  router.get('/:id/alerts', (req, res) => {
    res.json({ publicKey: req.alerts.publicKey });
  });

  router.post('/:id/alerts', requireAuth, validateBody(alertOnSchema), async (req, res) => {
    res.status(201).json(await req.alerts.turnOn(req.user, req.body));
  });

  router.delete('/:id/alerts', requireAuth, validateBody(alertOffSchema), async (req, res) => {
    await req.alerts.turnOff(req.user, req.body.endpoint);
    res.status(204).end();
  });

  return router;
}
