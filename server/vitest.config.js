import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Fixed values, so tests never touch the real database in your .env file.
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/unused-by-tests',
      JWT_SECRET: 'test-only-secret-that-is-long-enough-for-hs256',
    },
    // The first run downloads a MongoDB binary, which can be slow.
    hookTimeout: 180_000,
  },
});
