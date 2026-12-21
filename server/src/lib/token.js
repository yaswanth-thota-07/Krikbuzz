import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

// The token holds only the user id. The role is read from the database on each
// request, so changing someone's role takes effect at once.
export function signToken(userId) {
  return jwt.sign({}, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: String(userId),
    expiresIn: '7d',
  });
}

// Returns the user id, or null if the token is missing, invalid or expired.
export function verifyToken(token) {
  try {
    return jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }).sub ?? null;
  } catch {
    return null;
  }
}
