import { once } from 'node:events';
import { createServer } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../../src/app.js';
import { LiveMatch } from '../../src/live/liveMatch.js';
import { Hub } from '../../src/realtime/hub.js';
import { createMemoryStore } from '../helpers/memoryStore.js';
import { seededRng } from '../helpers/rng.js';

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let store;
let demo;
let running;

// Starts a real server on a free port. `bowled` balls exist before the hub does, as
// after a restart, so they are only in the store and not in the hub's memory.
// `keep: 0` sends every replay to the store, for tests of what happens there.
async function start({ bowled = 0, keep, ...options } = {}) {
  store ??= createMemoryStore();
  demo = new LiveMatch({ id: 'demo', name: 'Test', store, rng: seededRng(11), keep });
  await demo.load();
  await bowl(bowled);
  const matches = new Map([['demo', demo]]);
  const server = createServer(createApp({ matches }));
  const hub = new Hub({ matches, ...options });
  hub.attach(server);
  server.listen(0);
  await once(server, 'listening');
  const instance = { server, hub, demo, url: `ws://127.0.0.1:${server.address().port}` };
  running.push(instance);
  return instance;
}

const bowl = async (count) => {
  for (let i = 0; i < count; i++) await demo.bowl();
};

function connect({ url }, query = 'matchId=demo', options) {
  const ws = new WebSocket(`${url}/ws?${query}`, options);
  const fan = { ws, messages: [], closed: once(ws, 'close') };
  fan.closed.catch(() => {});
  ws.on('error', () => {});
  ws.on('message', (data) => fan.messages.push({ ...JSON.parse(data), receivedAt: Date.now() }));
  fan.balls = () => fan.messages.filter((m) => m.type === 'ball');
  fan.seqs = () => fan.balls().map((b) => b.seq);
  fan.live = () => vi.waitFor(() => expect(fan.messages.some((m) => m.type === 'live')).toBe(true), 5000);
  return fan;
}

beforeEach(() => {
  store = undefined;
  running = [];
});
afterEach(async () => {
  for (const { server, hub } of running) {
    hub.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('live feed', () => {
  it('sends every ball to 50 fans within 1 second, in order', async () => {
    const server = await start({ bowled: 5 });
    const fans = Array.from({ length: 50 }, () => connect(server));
    await Promise.all(fans.map((fan) => fan.live()));
    await bowl(40);
    await vi.waitFor(() => fans.forEach((fan) => expect(fan.balls()).toHaveLength(40)));
    for (const fan of fans) {
      expect(fan.seqs()).toEqual(range(6, 45));
      const slowest = Math.max(...fan.balls().map((b) => b.receivedAt - new Date(b.at)));
      expect(slowest).toBeLessThan(1000);
    }
  });

  it('sends the same ball that the replay endpoint returns', async () => {
    const server = await start();
    const fan = connect(server);
    await fan.live();
    await bowl(3);
    await vi.waitFor(() => expect(fan.balls()).toHaveLength(3));
    const res = await fetch(`${server.url.replace('ws', 'http')}/api/matches/demo/balls?since=0`);
    const sent = fan.balls().map(({ receivedAt, ...ball }) => ball);
    expect((await res.json()).balls).toEqual(sent);
  });

  it('broadcasts other messages to everyone', async () => {
    const server = await start();
    const fan = connect(server);
    await fan.live();
    server.hub.broadcast('demo', { type: 'chat', text: 'Shot!' });
    await vi.waitFor(() => expect(fan.messages.at(-1)).toMatchObject({ type: 'chat', text: 'Shot!' }));
  });
});

describe('replay', () => {
  it('sends missed balls from the store, in order, then "live"', async () => {
    const server = await start({ bowled: 30 });
    const fan = connect(server, 'matchId=demo&since=12');
    await fan.live();
    expect(fan.seqs()).toEqual(range(13, 30));
    expect(fan.messages.at(-1)).toMatchObject({ type: 'live', seq: 30 });
  });

  it('loses and repeats nothing when balls are bowled during the replay', async () => {
    const server = await start({ bowled: 60 });
    const read = store.ballsSince;
    store.ballsSince = async function* slow(seq) {
      for await (const ball of read(seq)) {
        await pause(2);
        yield ball;
      }
    };
    const fans = [0, 25, 59].map((since) => ({ since, ...connect(server, `matchId=demo&since=${since}`) }));
    for (let i = 0; i < 40; i++) {
      await bowl(1);
      await pause(5);
    }
    await Promise.all(fans.map((fan) => fan.live()));
    await bowl(5);
    for (const fan of fans) {
      await vi.waitFor(() => expect(fan.seqs().at(-1)).toBe(105));
      expect(fan.seqs()).toEqual(range(fan.since + 1, 105));
    }
  });

  it('serves a short gap from memory, without the database', async () => {
    const server = await start();
    await bowl(20);
    const read = vi.spyOn(store, 'ballsSince');
    const fan = connect(server, 'matchId=demo&since=15');
    await fan.live();
    expect(fan.seqs()).toEqual(range(16, 20));
    expect(read).not.toHaveBeenCalled();
  });

  it('a dropped fan who returns has seen every ball exactly once', async () => {
    const server = await start();
    const first = connect(server, 'matchId=demo&since=0');
    await first.live();
    await bowl(10);
    await vi.waitFor(() => expect(first.balls()).toHaveLength(10));
    first.ws.terminate();
    await bowl(15);
    const second = connect(server, `matchId=demo&since=${first.seqs().at(-1)}`);
    await second.live();
    await bowl(5);
    await vi.waitFor(() => expect(second.seqs().at(-1)).toBe(30));
    expect([...first.seqs(), ...second.seqs()]).toEqual(range(1, 30));
  });

  it('works across a server restart', async () => {
    const before = await start();
    const first = connect(before, 'matchId=demo&since=0');
    await first.live();
    await bowl(8);
    await vi.waitFor(() => expect(first.balls()).toHaveLength(8));
    before.hub.close();
    const [code] = await first.closed;
    expect(code).toBe(1001);

    const after = await start({ bowled: 4 });
    const second = connect(after, 'matchId=demo&since=8');
    await second.live();
    expect(second.seqs()).toEqual(range(9, 12));
  });

  it('closes the connection if the replay fails, so that the fan tries again', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const server = await start({ bowled: 5, keep: 0 });
    store.ballsSince = async function* broken() {
      throw new Error('database down');
    };
    const [code] = await connect(server, 'matchId=demo&since=0').closed;
    expect(code).toBe(1011);
    log.mockRestore();
  });
});

describe('commentary', () => {
  const line = { text: 'Good ball.', source: 'ai' };
  const lines = (fan) => fan.messages.filter((m) => m.type === 'commentary').map((m) => m.seq);

  it('reaches connected fans as its own message', async () => {
    const server = await start();
    const fan = connect(server);
    await fan.live();
    await bowl(1);
    server.hub.sendCommentary('demo', 1, line);
    await vi.waitFor(() => expect(fan.messages.at(-1)).toMatchObject({ type: 'commentary', matchId: 'demo', seq: 1, ...line }));
  });

  it('comes with the ball for a fan who replays it, and by itself for one who has the ball', async () => {
    const server = await start();
    await bowl(6);
    for (const seq of [4, 5, 6]) server.hub.sendCommentary('demo', seq, line);
    const fan = connect(server, 'matchId=demo&since=5');
    await fan.live();
    expect(lines(fan)).toEqual([4, 5]);
    expect(fan.balls()).toMatchObject([{ seq: 6, commentary: line }]);
  });

  it('is kept if it arrives while a fan is still replaying', async () => {
    const server = await start({ bowled: 3, keep: 0 });
    const read = store.ballsSince;
    store.ballsSince = async function* slow(seq) {
      yield* read(seq);
      await pause(60);
    };
    const fan = connect(server, 'matchId=demo&since=0');
    await vi.waitFor(() => expect(fan.balls()).toHaveLength(3));
    await bowl(1);
    server.hub.sendCommentary('demo', 4, line);
    await fan.live();
    expect(lines(fan)).toEqual([4]);
    expect(fan.seqs()).toEqual([1, 2, 3, 4]);
  });
});

describe('protection', () => {
  it.each([
    ['an unknown match', '/ws?matchId=nope', 404],
    ['no match', '/ws', 404],
    ['a bad since', '/ws?matchId=demo&since=abc', 400],
    ['another path', '/other?matchId=demo', 404],
  ])('refuses %s', async (_label, path, status) => {
    const { url } = await start();
    const ws = new WebSocket(url + path);
    ws.on('error', () => {});
    const [, res] = await once(ws, 'unexpected-response');
    expect(res.statusCode).toBe(status);
  });

  it('drops a fan who stops answering pings, and keeps one who answers', async () => {
    const server = await start({ heartbeatMs: 60 });
    const healthy = connect(server);
    const [code] = await connect(server, 'matchId=demo', { autoPong: false }).closed;
    expect(code).toBe(1006);
    expect(healthy.ws.readyState).toBe(WebSocket.OPEN);
  });

  it('drops a fan who cannot keep up, without affecting others', async () => {
    const server = await start({ maxBufferedBytes: 100_000 });
    const [slow, healthy] = [connect(server), connect(server)];
    await Promise.all([slow.live(), healthy.live()]);
    slow.ws.pause();
    for (let i = 0; i < 40; i++) {
      server.hub.broadcast('demo', { type: 'test', text: 'x'.repeat(1_000_000) });
      await vi.waitFor(() => expect(healthy.messages).toHaveLength(i + 2), 5000);
    }
    slow.ws.resume();
    expect((await slow.closed)[0]).toBe(1006);
    expect(healthy.ws.readyState).toBe(WebSocket.OPEN);
  });

  it('survives a fan who sends too much', async () => {
    const server = await start();
    const [noisy, healthy] = [connect(server), connect(server)];
    await Promise.all([noisy.live(), healthy.live()]);
    noisy.ws.send('x'.repeat(5000));
    await noisy.closed;
    await bowl(1);
    await vi.waitFor(() => expect(healthy.balls()).toHaveLength(1));
  });

  it('makes fans reconnect if this server itself missed a ball', async () => {
    const server = await start();
    const fan = connect(server);
    await fan.live();
    await bowl(2);
    demo.emit('ball', { type: 'ball', seq: 9 });
    expect((await fan.closed)[0]).toBe(1012);
    expect(fan.seqs()).toEqual([1, 2]);
  });
});
