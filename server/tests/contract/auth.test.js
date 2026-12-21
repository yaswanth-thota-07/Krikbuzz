import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { User } from '../../src/models/User.js';
import { clearDb, startDb, stopDb } from '../helpers/db.js';

// This file checks only who gets past the role check, so the match just counts balls.
const bowled = [];
const demo = { bowl: async () => (bowled.push(1), { seq: bowled.length }) };
const app = createApp({ matches: new Map([['demo', demo]]) });
const fan = { email: 'asha@example.com', password: 'cover-drive-4', name: 'Asha' };

const post = (path, body) => request(app).post(path).send(body);
const signup = (body = fan) => post('/api/auth/signup', body);
const login = (body) => post('/api/auth/login', body);
const simulate = (token) => {
  const req = request(app).post('/api/matches/demo/simulate');
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

beforeAll(startDb);
beforeEach(clearDb);
afterAll(stopDb);

describe('POST /api/auth/signup', () => {
  it('returns a token and the user, without the password hash', async () => {
    const res = await signup();
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTypeOf('string');
    expect(res.body.user).toEqual({
      id: expect.any(String),
      name: 'Asha',
      email: 'asha@example.com',
      role: 'fan',
    });
  });

  it('stores a hash, not the password', async () => {
    await signup();
    const user = await User.findOne({ email: fan.email }).select('+passwordHash');
    expect(user.passwordHash).toMatch(/^\$2b\$10\$/);
  });

  it('ignores a role sent by the client', async () => {
    const res = await signup({ ...fan, role: 'admin' });
    expect(res.body.user.role).toBe('fan');
  });

  it('returns 409 for the same email in different case', async () => {
    await signup();
    expect((await signup({ ...fan, email: 'ASHA@example.com' })).status).toBe(409);
  });

  it('lets only one of two simultaneous signups succeed', async () => {
    const results = await Promise.all([signup(), signup()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it.each([
    ['a bad email', { ...fan, email: 'nope' }],
    ['a short password', { ...fan, password: 'short' }],
    ['a password over 72 bytes', { ...fan, password: 'a'.repeat(73) }],
    ['a blank name', { ...fan, name: '  ' }],
    ['an abusive name', { ...fan, name: 'Ch*tiya' }],
    ['an empty body', {}],
  ])('returns 400 for %s', async (_label, body) => {
    expect((await signup(body)).status).toBe(400);
  });
});

describe('POST /api/auth/login', () => {
  it('returns a token and the user', async () => {
    await signup();
    const res = await login({ email: 'Asha@Example.com', password: fan.password });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTypeOf('string');
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    await signup();
    const wrong = await login({ email: fan.email, password: 'wrong-password' });
    const unknown = await login({ email: 'nobody@example.com', password: 'wrong-password' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('rejects a query object in place of a password or email', async () => {
    await signup();
    expect((await login({ email: fan.email, password: { $ne: '' } })).status).toBe(400);
    expect((await login({ email: { $ne: '' }, password: fan.password })).status).toBe(400);
  });

  it('returns 429 after 10 failed logins', async () => {
    const attempt = { email: 'target@example.com', password: 'wrong-password' };
    for (let i = 0; i < 10; i++) expect((await login(attempt)).status).toBe(401);
    expect((await login(attempt)).status).toBe(429);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the logged-in user', async () => {
    const { token } = (await signup()).body;
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(fan.email);
  });

  it('returns 401 once the account is gone', async () => {
    const { token } = (await signup()).body;
    await clearDb();
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });
});

describe('admin only: POST /api/matches/:id/simulate', () => {
  it('returns 401 without a token or with a bad one', async () => {
    expect((await simulate()).status).toBe(401);
    expect((await simulate('not-a-token')).status).toBe(401);
  });

  it('returns 403 for a fan', async () => {
    const { token } = (await signup()).body;
    expect((await simulate(token)).status).toBe(403);
    expect(bowled).toHaveLength(0);
  });

  it('follows the role in the database, not in the token', async () => {
    const { token } = (await signup()).body;
    await User.updateOne({ email: fan.email }, { role: 'admin' });
    expect((await simulate(token)).status).toBe(200);
    expect(bowled).toHaveLength(1);
  });
});
