import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { Alerts } from '../../src/live/alerts.js';
import { clearDb, startDb, stopDb } from '../helpers/db.js';
import { createMemoryAlertStore } from '../helpers/memoryAlertStore.js';
import { randomMatch } from '../helpers/randomBalls.js';

const device = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(20) } };
let app;
let token;

const appWith = async (options) => {
  const { match } = await randomMatch(3);
  const alerts = new Alerts({ match, store: createMemoryAlertStore(), ...options });
  return createApp({ alerts: new Map([['demo', alerts]]) });
};
const change = (method, body, as = token) => {
  const req = request(app)[method]('/api/matches/demo/alerts').send(body);
  return as ? req.set('Authorization', `Bearer ${as}`) : req;
};

beforeAll(startDb);
beforeEach(async () => {
  await clearDb();
  app = await appWith({ send: async () => true, publicKey: 'public' });
  const fan = { email: 'a@example.com', password: 'long-enough', name: 'Asha' };
  token = (await request(app).post('/api/auth/signup').send(fan)).body.token;
});
afterAll(stopDb);

describe('/api/matches/:id/alerts', () => {
  it('gives the public key, or null if push is not set up', async () => {
    expect((await request(app).get('/api/matches/demo/alerts')).body).toEqual({ publicKey: 'public' });
    app = await appWith({ publicKey: 'public' });
    expect((await request(app).get('/api/matches/demo/alerts')).body).toEqual({ publicKey: null });
    expect((await change('post', device)).status).toBe(503);
  });

  it('turns alerts on and off', async () => {
    const res = await change('post', device);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ runId: 1 });
    expect((await change('delete', { endpoint: device.endpoint })).status).toBe(204);
  });

  it('returns 400, 401 and 404 where due', async () => {
    expect((await change('post', { ...device, endpoint: 'https://evil.example/x' })).status).toBe(400);
    expect((await change('post', device, null)).status).toBe(401);
    expect((await request(app).get('/api/matches/nope/alerts')).status).toBe(404);
  });
});
