import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { loginSchema, signupSchema } from '../lib/schemas.js';
import { signToken } from '../lib/token.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { validateBody } from '../middleware/validate.js';
import { User } from '../models/User.js';

const DUPLICATE_KEY = 11000;

// Slows down password guessing. Only failed logins count, and the key includes the
// email, so many fans behind one mobile network address do not block each other.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${req.body.email}`,
  handler: (_req, _res, next) => next(new HttpError(429, 'Too many failed logins. Try again later')),
});

const session = (user) => ({ token: signToken(user.id), user: user.toPublic() });

export const authRouter = Router();

authRouter.post('/signup', validateBody(signupSchema), async (req, res) => {
  const { email, name, password } = req.body;
  const passwordHash = await hashPassword(password);
  try {
    const user = await User.create({ email, name, passwordHash, role: 'fan' });
    res.status(201).json(session(user));
  } catch (err) {
    // The unique index decides, so two signups at the same moment cannot both succeed.
    if (err.code === DUPLICATE_KEY) throw new HttpError(409, 'This email is already registered');
    throw err;
  }
});

authRouter.post('/login', validateBody(loginSchema), loginLimiter, async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = await verifyPassword(password, user?.passwordHash);
  // One message for both cases, so it does not reveal which emails are registered.
  if (!ok) throw new HttpError(401, 'Wrong email or password');
  res.json(session(user));
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user.toPublic() });
});
