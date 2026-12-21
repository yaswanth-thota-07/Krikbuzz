import { z } from 'zod';
import { BUCKETS } from '../engine/predictions.js';
import { OVERS } from '../engine/teams.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('must be a valid email'));

const password = z
  .string()
  .min(8, 'must be at least 8 characters')
  // bcrypt ignores everything after 72 bytes, so reject it instead of ignoring it.
  .refine((p) => Buffer.byteLength(p) <= 72, 'must be at most 72 bytes');

// Zod drops unknown keys, so a "role" sent to signup never reaches the database.
export const signupSchema = z.object({
  email,
  password,
  name: z.string().trim().min(1, 'is required').max(50, 'must be at most 50 characters'),
});

// Login has no length rule: a wrong password should say so, not explain the rules.
export const loginSchema = z.object({ email, password: z.string().min(1, 'is required') });

export const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(OVERS),
  bucket: z.enum(BUCKETS),
});

// The last ball a client has seen. Used by both the replay endpoint and the WebSocket.
export const sinceSchema = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
