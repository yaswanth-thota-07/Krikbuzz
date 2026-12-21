import bcrypt from 'bcrypt';

const ROUNDS = 10;

// Compared against when no user matches, so that an unknown email takes as long
// as a wrong password and response time does not reveal who has an account.
const DUMMY_HASH = bcrypt.hashSync('no-such-user', ROUNDS);

export const hashPassword = (password) => bcrypt.hash(password, ROUNDS);

export async function verifyPassword(password, hash) {
  const matches = await bcrypt.compare(password, hash ?? DUMMY_HASH);
  return Boolean(hash) && matches;
}
