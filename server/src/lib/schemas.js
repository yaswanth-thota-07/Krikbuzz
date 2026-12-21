import { z } from 'zod';
import { hasBlockedWord } from '../ai/wordList.js';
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
  // The name is shown to every fan in chat and on the leaderboard.
  name: z
    .string()
    .trim()
    .min(1, 'is required')
    .max(50, 'must be at most 50 characters')
    .refine((name) => !hasBlockedWord(name), 'is not allowed'),
});

// Login has no length rule: a wrong password should say so, not explain the rules.
export const loginSchema = z.object({ email, password: z.string().min(1, 'is required') });

export const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(OVERS),
  bucket: z.enum(BUCKETS),
});

// Control characters, and marks that make text run backwards over other messages.
const UNSAFE_CHARACTERS = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu;

export const chatSchema = z.object({
  text: z
    .string()
    .max(300, 'must be at most 300 characters')
    .transform((text) => text.replace(UNSAFE_CHARACTERS, ' ').trim())
    .refine((text) => /[^\p{Cf}\s]/u.test(text), 'is required'),
});

export const askSchema = z.object({
  question: z.string().trim().min(1, 'is required').max(200, 'must be at most 200 characters'),
});

// The last ball a client has seen. Used by both the replay endpoint and the WebSocket.
export const sinceSchema = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
