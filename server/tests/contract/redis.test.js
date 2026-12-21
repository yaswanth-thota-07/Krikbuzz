// Two whole servers joined by a real Redis. Skipped unless TEST_REDIS_URL is set:
//   TEST_REDIS_URL=redis://localhost:6379 npm test
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { createMatchCentre } from '../../src/matchCentre.js';
import { RedisBus } from '../../src/realtime/bus.js';
import { clearDb, startDb, stopDb } from '../helpers/db.js';
import { createMemoryChatStore } from '../helpers/memoryChatStore.js';
import { createMemoryPredictionStore } from '../helpers/memoryPredictionStore.js';
import { createMemoryAlertStore } from '../helpers/memoryAlertStore.js';
import { createMemorySummaryStore } from '../helpers/memorySummaryStore.js';
import { createMemoryStore } from '../helpers/memoryStore.js';

const url = process.env.TEST_REDIS_URL;

describe.skipIf(!url)('two servers with Redis', () => {
  let centres;
  let fans;
  let asked;

  // A stand-in for Gemini that counts the balls it is asked about.
  const ai = {
    json: async ({ input }) => {
      const { balls, message } = JSON.parse(input);
      if (message) return { data: { verdict: 'allow' } };
      asked.push(...balls.map((ball) => ball.over));
      return { data: { lines: balls.map(({ id, wicket, bowler }) => ({ id, line: `${wicket ?? bowler}!` })) } };
    },
  };

  const address = (centre) => `127.0.0.1:${centre.server.address().port}`;
  const call = async (centre, path, body, token) => {
    const res = await fetch(`http://${address(centre)}/api${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  const watch = (centre) => {
    const ws = new WebSocket(`ws://${address(centre)}/ws?matchId=demo&since=0`);
    const fan = { ws, messages: [] };
    ws.on('message', (data) => fan.messages.push({ ...JSON.parse(data), receivedAt: Date.now() }));
    fan.of = (type) => fan.messages.filter((m) => m.type === type);
    fans.push(fan);
    return fan;
  };

  beforeAll(startDb);
  afterAll(stopDb);
  beforeEach(async () => {
    await clearDb();
    fans = [];
    asked = [];
    const channel = randomUUID(); // so that test runs do not hear each other
    const shared = {
      matchStore: createMemoryStore(),
      predictionStore: createMemoryPredictionStore(),
      chatStore: createMemoryChatStore(),
      summaryStore: createMemorySummaryStore(),
      alertStore: createMemoryAlertStore(),
    };
    centres = await Promise.all(
      [1, 2].map(() =>
        createMatchCentre({ id: 'demo', name: 'Test', ...shared, ai, commentaryBatch: 1, bus: new RedisBus({ url, channel }) }),
      ),
    );
    for (const centre of centres) await centre.start(0);
    await new Promise((resolve) => setTimeout(resolve, 300)); // let both join Redis
  });
  afterEach(async () => {
    fans.forEach((fan) => fan.ws.terminate());
    await Promise.all(centres.map((centre) => centre.stop()));
  });

  it('sends every ball to fans on both servers within a second', async () => {
    const both = centres.map(watch);
    await vi.waitFor(() => both.forEach((fan) => expect(fan.of('ball').length).toBeGreaterThanOrEqual(4)), 15_000);
    for (const fan of both) {
      const balls = fan.of('ball');
      expect(balls.map((b) => b.seq)).toEqual(balls.map((_, i) => i + 1));
      for (const b of balls.slice(1)) expect(b.receivedAt - new Date(b.at)).toBeLessThan(1000);
    }
  }, 20_000);

  it('sends a chat message to both, and shares the limit', async () => {
    const both = centres.map(watch);
    const { token } = (await call(centres[0], '/auth/signup', { email: 'a@example.com', password: 'long-enough', name: 'Asha' })).body;
    const statuses = [];
    for (let i = 0; i < 7; i++) {
      statuses.push((await call(centres[i % 2], '/matches/demo/chat', { text: `m${i}` }, token)).status);
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429, 429]);
    await vi.waitFor(() => both.forEach((fan) => expect(fan.of('chat').map((m) => m.text)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4'])));
  });

  it('asks the AI once per ball, and shows the line on both servers', async () => {
    const both = centres.map(watch);
    await vi.waitFor(() => both.forEach((fan) => expect(fan.of('commentary').length).toBeGreaterThanOrEqual(3)), 15_000);
    expect(new Set(asked).size).toBe(asked.length);
    const lines = both.map((fan) => fan.of('commentary').slice(0, 3).map((m) => [m.seq, m.text]));
    expect(lines[0]).toEqual(lines[1]);
  }, 20_000);

  it('gives out exactly the right number of places under pressure', async () => {
    const bus = new RedisBus({ url, channel: randomUUID() });
    bus.start();
    await new Promise((resolve) => setTimeout(resolve, 200));
    const key = randomUUID();
    const rule = { limit: 5, windowMs: 400 };
    const waits = await Promise.all(Array.from({ length: 50 }, () => bus.takePlace(key, rule)));
    expect(waits.filter((w) => w === 0)).toHaveLength(5);
    expect(Math.max(...waits)).toBeLessThanOrEqual(400);
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(await bus.takePlace(key, rule)).toBe(0);
    bus.stop();
  });
});
