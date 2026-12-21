import { verifyToken } from '../lib/token.js';
import { User } from '../models/User.js';
import { HttpError } from './errors.js';

// Express 5 passes errors from async middleware to the error handler by itself.
export async function requireAuth(req, _res, next) {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  const userId = scheme.toLowerCase() === 'bearer' ? verifyToken(token) : null;
  const user = userId && (await User.findById(userId));
  if (!user) throw new HttpError(401, 'Please log in');

  req.user = user;
  next();
}

// Use after requireAuth.
export function requireAdmin(req, _res, next) {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Admins only');
  next();
}
