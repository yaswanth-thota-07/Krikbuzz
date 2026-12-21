// Creates the admin, or promotes the account and resets its password if it exists.
// This is the only way to become an admin. Run with: npm run seed:admin
import { connectDb, disconnectDb } from '../config/db.js';
import { env } from '../config/env.js';
import { hashPassword } from '../lib/password.js';
import { signupSchema } from '../lib/schemas.js';
import { User } from '../models/User.js';

const parsed = signupSchema.safeParse({
  email: process.env.ADMIN_EMAIL,
  password: process.env.ADMIN_PASSWORD,
  name: process.env.ADMIN_NAME || 'Admin',
});

if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `ADMIN_${i.path[0].toUpperCase()}: ${i.message}`);
  console.error(`Check your .env file:\n${problems.join('\n')}`);
  process.exit(1);
}

const { email, name, password } = parsed.data;
await connectDb(env.MONGODB_URI);
await User.findOneAndUpdate(
  { email },
  { $set: { name, role: 'admin', passwordHash: await hashPassword(password) } },
  { upsert: true, runValidators: true },
);
console.log(`Admin ready: ${email}`);
await disconnectDb();
