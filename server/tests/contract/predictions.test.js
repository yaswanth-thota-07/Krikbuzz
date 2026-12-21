import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { LiveMatch } from '../../src/live/liveMatch.js';
import { Predictions } from '../../src/live/predictions.js';
import { clearDb, startDb, stopDb } from '../helpers/db.js';
import { createMemoryPredictionStore } from '../helpers/memoryPredictionStore.js';
import { createMemoryStore } from '../helpers/memoryStore.js';
import { seededRng } from '../helpers/rng.js';

let app;
let demo;
let game;
let token;

const signup = async (name) => {
  const body = { email: `${name}@example.com`, password: 'long-enough', name };
  return (await request(app).post('/api/auth/signup').send(body)).body.token;
};
const predict = (body, as = token) => {
  const req = request(app).post('/api/matches/demo/predictions').send(body);
  return as ? req.set('Authorization', `Bearer ${as}`) : req;
};
const bowl = async (count, outcome) => {
  for (let i = 0; i < count; i++) await demo.bowl(outcome);
  await game.idle();
};
const valid = { innings: 1, over: 3, bucket: '6-10' };

beforeAll(startDb);
beforeEach(async () => {
  await clearDb();
  demo = new LiveMatch({ id: 'demo', name: 'Test', store: createMemoryStore(), rng: seededRng(3) });
  game = new Predictions({ match: demo, store: createMemoryPredictionStore() });
  await game.start();
  app = createApp({ matches: new Map([['demo', demo]]), predictions: new Map([['demo', game]]) });
  await bowl(8, 'dot'); // over 2 is in progress
  token = await signup('Asha');
});
afterAll(stopDb);

describe('POST /api/matches/:id/predictions', () => {
  it('saves a prediction for the next over', async () => {
    const res = await predict(valid);
    expect(res.status).toBe(201);
    expect(res.body.prediction).toEqual({ ...valid, runId: 1, status: 'pending', runs: null, points: 0 });
  });

  it('returns 409 once the over has started', async () => {
    expect((await predict({ ...valid, over: 2 })).status).toBe(409);
  });

  it('returns 409 for a second prediction, even at the same moment', async () => {
    const results = await Promise.all([predict(valid), predict({ ...valid, bucket: '11+' })]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('returns 401 without a token', async () => {
    expect((await predict(valid, null)).status).toBe(401);
  });

  it.each([
    ['an unknown bucket', { ...valid, bucket: '5-9' }],
    ['over 0', { ...valid, over: 0 }],
    ['over 21', { ...valid, over: 21 }],
    ['innings 3', { ...valid, innings: 3 }],
    ['an empty body', {}],
  ])('returns 400 for %s', async (_label, body) => {
    expect((await predict(body)).status).toBe(400);
  });

  it('returns 404 for an unknown match', async () => {
    const res = await request(app).post('/api/matches/nope/predictions').send(valid);
    expect(res.status).toBe(404);
  });

  it('ignores points or a user sent by the client', async () => {
    await predict({ ...valid, points: 999, userId: 'someone-else', status: 'scored' });
    await bowl(10, 'dot');
    const { leaderboard } = (await request(app).get('/api/matches/demo/leaderboard')).body;
    expect(leaderboard).toMatchObject([{ name: 'Asha', points: 3 }]);
  });
});

describe('GET /api/matches/:id/predictions', () => {
  it("returns the fan's own predictions and the next over", async () => {
    await predict(valid);
    await predict({ ...valid, bucket: '0-5' }, await signup('Ravi'));
    const res = await request(app).get('/api/matches/demo/predictions').set('Authorization', `Bearer ${token}`);
    expect(res.body).toEqual({
      runId: 1,
      next: { runId: 1, innings: 1, over: 3 },
      predictions: [{ ...valid, status: 'pending', runs: null, points: 0 }],
    });
  });
});

describe('GET /api/matches/:id/leaderboard', () => {
  it('is empty before anyone has scored', async () => {
    const res = await request(app).get('/api/matches/demo/leaderboard');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ runId: 1, final: false, leaderboard: [] });
  });

  it('ranks fans after the over, without showing emails', async () => {
    await predict(valid);
    await predict({ ...valid, bucket: '0-5' }, await signup('Ravi'));
    await bowl(10, 'dot');
    const res = await request(app).get('/api/matches/demo/leaderboard');
    expect(res.body.leaderboard.map((r) => [r.rank, r.name, r.points])).toEqual([[1, 'Ravi', 10], [2, 'Asha', 3]]);
    expect(res.text).not.toContain('example.com');
  });
});
