import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

// The .env file lives at the repo root, whatever folder the server starts from.
dotenv.config({
  path: fileURLToPath(new URL('../../../.env', import.meta.url)),
  quiet: true,
});

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must be a MongoDB connection string'),
  // How long every ball stays available for replay. Final scorecards are kept for good.
  BALL_RETENTION_HOURS: z.coerce.number().positive().default(24),
  // Only needed to run more than one server.
  REDIS_URL: z
    .string()
    .trim()
    .regex(/^(rediss?:\/\/.+)?$/, 'must start with redis:// or rediss://')
    .optional(),
  // Wicket notifications. Create the keys with: npm run keys:push
  VAPID_PUBLIC_KEY: z.string().trim().optional(),
  VAPID_PRIVATE_KEY: z.string().trim().optional(),
  VAPID_SUBJECT: z
    .string()
    .trim()
    .regex(/^((mailto:|https:\/\/).+)?$/, 'must start with mailto: or https://')
    .optional(),
  // Without a key, chat is checked by the word list only.
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_MODEL: z.string().trim().min(1).default('gemini-3.5-flash-lite'),
  // Used when GEMINI_MODEL is busy. Leave it empty to turn this off.
  GEMINI_FALLBACK_MODEL: z.string().trim().default('gemini-3.1-flash-lite'),
  // Balls per AI commentary request. 1 is the quickest, 3 uses a third of the requests.
  COMMENTARY_BATCH: z.coerce.number().int().min(1).max(6).default(3),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  // Print names and reasons only, never values, so secrets stay out of the logs.
  const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment variables:\n${problems.join('\n')}`);
}

export const env = parsed.data;
