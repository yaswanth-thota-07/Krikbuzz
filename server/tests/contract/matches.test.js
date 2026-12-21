import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { scorecardOf } from '../../src/engine/scorecard.js';
import { LiveMatch } from '../../src/live/liveMatch.js';
import { User } from '../../src/models/User.js';
import { clearDb, startDb, stopDb } from '../helpers/db.js';
import { createMemoryStore } from '../helpers/memoryStore.js';
import { seededRng } from '../helpers/rng.js';

let app;
let demo;

beforeAll(startDb);
beforeEach(async () => {
  await clearDb();
  demo = new LiveMatch({ id: 'demo', name: 'Test', store: createMemoryStore(), rng: seededRng(3) });
  app = createApp({ matches: new Map([['demo', demo]]) });
  for (let i = 0; i < 30; i++) await demo.bowl();
});
afterAll(stopDb);

const get = (path) => request(app).get(path);

describe('GET /api/matches', () => {
  it('lists the demo match with its score', async () => {
    const res = await get('/api/matches');
    expect(res.status).toBe(200);
    expect(res.body.matches).toHaveLength(1);
    expect(res.body.matches[0]).toMatchObject({ id: 'demo', status: 'live', seq: 30 });
    expect(res.body.matches[0].score.overs).toMatch(/^\d+\.[0-5]$/);
  });
});

describe('GET /api/matches/:id', () => {
  it('returns the full scorecard', async () => {
    const { match } = (await get('/api/matches/demo')).body;
    expect(match.scorecard.innings[0].batting).toHaveLength(11);
    expect(match.scorecard.innings[0]).toMatchObject(match.score);
    expect(scorecardOf(match.state)).toEqual(match.scorecard);
  });

  it('returns 404 for an unknown match', async () => {
    expect((await get('/api/matches/nope')).status).toBe(404);
  });
});

describe('GET /api/matches/:id/balls', () => {
  it('returns every ball after since, in order', async () => {
    const res = await get('/api/matches/demo/balls?since=12');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.balls.map((b) => b.seq)).toEqual(Array.from({ length: 18 }, (_, i) => i + 13));
    expect(res.body.balls[0].type).toBe('ball');
  });

  it('returns all balls without since, and none past the end', async () => {
    expect((await get('/api/matches/demo/balls')).body.balls).toHaveLength(30);
    expect((await get('/api/matches/demo/balls?since=30')).body).toEqual({ balls: [] });
  });

  it.each(['abc', '-1', '1.5'])('returns 400 for since=%s', async (since) => {
    expect((await get(`/api/matches/demo/balls?since=${since}`)).status).toBe(400);
  });

  it('returns 404 for an unknown match', async () => {
    expect((await get('/api/matches/nope/balls')).status).toBe(404);
  });
});

describe('POST /api/matches/:id/simulate', () => {
  const simulate = async (body) => {
    const user = { email: 'admin@example.com', password: 'long-enough', name: 'Admin' };
    const { token } = (await request(app).post('/api/auth/signup').send(user)).body;
    await User.updateOne({ email: user.email }, { role: 'admin' });
    const req = request(app).post('/api/matches/demo/simulate').set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };

  it('bowls one ball by default', async () => {
    const res = await simulate();
    expect(res.status).toBe(200);
    expect(res.body.balls.map((b) => b.seq)).toEqual([31]);
  });

  it('can force an outcome', async () => {
    const { balls } = (await simulate({ balls: 3, outcome: 'six' })).body;
    expect(balls.map((b) => b.label)).toEqual(['6', '6', '6']);
  });

  it('returns 400 for a bad request', async () => {
    expect((await simulate({ balls: 1000 })).status).toBe(400);
  });
});
