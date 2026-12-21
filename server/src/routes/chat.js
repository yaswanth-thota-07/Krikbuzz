import { Router } from 'express';
import { chatSchema } from '../lib/schemas.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { validateBody } from '../middleware/validate.js';

// `chats` is a Map of match id to Chat.
export function createChatRouter(chats) {
  const router = Router();

  router.param('id', (req, _res, next, id) => {
    req.chat = chats.get(id);
    next(req.chat ? undefined : new HttpError(404, `No match with id ${id}`));
  });

  router.post('/:id/chat', requireAuth, validateBody(chatSchema), async (req, res) => {
    res.status(201).json({ message: await req.chat.post(req.user, req.body.text) });
  });

  router.get('/:id/chat', async (req, res) => {
    res.json({ messages: await req.chat.recent() });
  });

  return router;
}
