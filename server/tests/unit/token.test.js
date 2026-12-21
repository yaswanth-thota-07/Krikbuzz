import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../../src/config/env.js';
import { signToken, verifyToken } from '../../src/lib/token.js';

describe('tokens', () => {
  it('returns the user id from a valid token', () => {
    expect(verifyToken(signToken('abc123'))).toBe('abc123');
  });

  it('rejects a token signed with another secret', () => {
    expect(verifyToken(jwt.sign({}, 'x'.repeat(40), { subject: 'abc123' }))).toBeNull();
  });

  it('rejects an expired token', () => {
    const expired = jwt.sign({}, env.JWT_SECRET, { subject: 'abc123', expiresIn: -1 });
    expect(verifyToken(expired)).toBeNull();
  });

  it('rejects an unsigned token', () => {
    expect(verifyToken(jwt.sign({}, '', { subject: 'abc123', algorithm: 'none' }))).toBeNull();
  });

  it('rejects a missing token', () => {
    expect(verifyToken(undefined)).toBeNull();
  });
});
