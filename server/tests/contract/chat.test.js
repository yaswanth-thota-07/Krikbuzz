import { once } from 'node:events';
import { createServer } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { createModerator } from '../../src/ai/moderation.js';
import { createApp } from '../../src/app.js';
import { Chat } from '../../src/live/chat.js';
import { LiveMatch } from '../../src/live/liveMatch.js';
import { Hub } from '../../src/realtime/hub.js';
import { clearDb, startDb, stopDb } from '../helpers/db.js';
import { createMemoryChatStore } from '../helpers/memoryChatStore.js';
import { createMemoryStore } from '../helpers/memoryStore.js';

// Stands in for Gemini: blocks anything that contains "loser".
const ai = {
  json: async ({ input }) => ({ data: { verdict: input.includes('loser') ? 'block' : 'allow' } }),
};

let app;
let hub;
let token;

const signup = async (name) => {
  const body = { email: `${name}@example.com`, password: 'long-enough', name };
  return (await request(app).post('/api/auth/signup').send(body)).body.token;
};
const post = (text, as = token) => {
  const req = request(app).post('/api/matches/demo/chat').send({ text });
  return as ? req.set('Authorization', `Bearer ${as}`) : req;
};

beforeAll(startDb);
beforeEach(async () => {
  await clearDb();
  hub?.close();
  const matches = new Map([['demo', new LiveMatch({ id: 'demo', name: 'Test', store: createMemoryStore() })]]);
  hub = new Hub({ matches });
  const chat = new Chat({
    matchId: 'demo',
    store: createMemoryChatStore(),
    moderator: createModerator(ai),
    broadcast: (message) => hub.broadcast('demo', message),
  });
  app = createApp({ matches, chats: new Map([['demo', chat]]) });
  token = await signup('Asha');
});
afterAll(async () => {
  hub.close();
  await stopDb();
});

describe('POST /api/matches/:id/chat', () => {
  it('posts a message', async () => {
    const res = await post('What a shot!');
    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({ type: 'chat', name: 'Asha', text: 'What a shot!' });
    expect(res.text).not.toContain('example.com');
  });

  it.each(['you are a loser', 'fuck you', 'तू चूतिया है'])('returns 422 for abuse: "%s"', async (text) => {
    const res = await post(text);
    expect(res.status).toBe(422);
    expect(res.body.error).toBeTypeOf('string');
    expect((await request(app).get('/api/matches/demo/chat')).body.messages).toEqual([]);
  });

  it('returns 429 for the 6th message in 10 seconds, for that fan only', async () => {
    for (let i = 0; i < 5; i++) expect((await post(`message ${i}`)).status).toBe(201);
    const res = await post('one more');
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect((await post('hello', await signup('Ravi'))).status).toBe(201);
  });

  it('returns 400, 401 and 404 where due', async () => {
    expect((await post('  ')).status).toBe(400);
    expect((await post(undefined)).status).toBe(400);
    expect((await post('hello', null)).status).toBe(401);
    expect((await request(app).post('/api/matches/nope/chat').send({ text: 'hi' })).status).toBe(404);
  });

  it('uses the name of the account, not one sent by the client', async () => {
    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'hi', name: 'Umpire', userId: 'x' });
    expect(res.body.message.name).toBe('Asha');
  });
});

describe('GET /api/matches/:id/chat', () => {
  it('returns recent messages, oldest first, without logging in', async () => {
    await post('first');
    await post('second');
    const res = await request(app).get('/api/matches/demo/chat');
    expect(res.body.messages.map((m) => m.text)).toEqual(['first', 'second']);
  });
});

describe('realtime', () => {
  it('sends a message to every connected fan, and a blocked one to nobody', async () => {
    const server = createServer(app);
    hub.attach(server);
    server.listen(0);
    await once(server, 'listening');
    const fans = Array.from({ length: 3 }, () => {
      const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?matchId=demo`);
      const fan = { ws, chat: [], live: false };
      ws.on('message', (data) => {
        const message = JSON.parse(data);
        if (message.type === 'live') fan.live = true;
        if (message.type === 'chat') fan.chat.push(message);
      });
      return fan;
    });
    await vi.waitFor(() => expect(fans.every((fan) => fan.live)).toBe(true));
    await post('you loser');
    const { message } = (await post('Go Comets!')).body;
    await vi.waitFor(() => fans.forEach((fan) => expect(fan.chat).toEqual([message])));
    fans.forEach((fan) => fan.ws.terminate());
    await new Promise((resolve) => server.close(resolve));
  });
});
