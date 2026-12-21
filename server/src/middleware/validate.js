import { HttpError } from './errors.js';

// Replaces req.body with the checked and cleaned version, or responds 400.
export const validateBody = (schema) => (req, _res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const { path, message } = result.error.issues[0];
    return next(new HttpError(400, [path.join('.'), message].filter(Boolean).join(': ')));
  }
  req.body = result.data;
  next();
};
