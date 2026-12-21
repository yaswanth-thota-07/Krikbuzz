import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';

export const matchesRouter = Router();

// The access rule is in place now. Step 2 adds the simulator behind it.
matchesRouter.post('/:id/simulate', requireAuth, requireAdmin, () => {
  throw new HttpError(501, 'The simulator is not built yet');
});
