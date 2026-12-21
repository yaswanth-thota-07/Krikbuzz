import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chat } from '../../src/live/chat.js';
import { LiveMatch } from '../../src/live/liveMatch.js';
import { createMemoryNetwork } from '../helpers/memoryBus.js';
import { createMemoryChatStore } from '../helpers/memoryChatStore.js';
import { createMemoryStore } from '../helpers/memoryStore.js';
import { seededRng } from '../helpers/rng.js';

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

let store;
let network;

function server(seed) {
  const match = new LiveMatch({ id: 'demo', name: 'Test', store, rng: seededRng(seed) });
  const bus = network.connect();
  match.on('ball', (ball, { remote }) => !remote && bus.publish('ball', ball));
  bus.on('ball', (ball) => match.receive(ball));
  const heard = [];
  match.on('ball', (ball, { remote }) => heard.push({ seq: ball.seq, remote, delay: Date.now() - Number(ball.at) }));
  return { match, heard, bus };
}
const gaps = () => store.balls.slice(1).map((ball, i) => ball.at - store.balls[i].at);

beforeEach(() => {
  vi.useFakeTimers();
  store = createMemoryStore();
  network = createMemoryNetwork();
});
afterEach(() => vi.useRealTimers());

describe('two servers, one match', () => {
  it('bowls once every 2.5 seconds between them, and both hear every ball at once', async () => {
    const [a, b] = [server(1), server(2)];
    a.match.start();
    await vi.advanceTimersByTimeAsync(700);
    b.match.start();
    await vi.advanceTimersByTimeAsync(60_000);
    const total = store.balls.length;
    expect(new Set(gaps().slice(1))).toEqual(new Set([2500]));
    for (const { heard } of [a, b]) {
      expect(heard.map((h) => h.seq)).toEqual(range(1, total));
      expect(Math.max(...heard.map((h) => h.delay))).toBeLessThan(50);
    }
    expect(a.match.scorecard()).toEqual(b.match.scorecard());
  });

  it('takes over within 3 seconds when the other server dies', async () => {
    const [a, b] = [server(1), server(2)];
    a.match.start();
    await vi.advanceTimersByTimeAsync(100);
    b.match.start();
    await vi.advanceTimersByTimeAsync(20_000);
    a.match.stop();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(Math.max(...gaps())).toBeLessThan(3000);
    expect(b.heard.at(-1).remote).toBe(false);
    expect(b.heard.map((h) => h.seq)).toEqual(range(1, store.balls.length));
  });

  it('finds lost messages in the database', async () => {
    const [a, b] = [server(1), server(2)];
    await a.match.bowl();
    network.down = true;
    for (let i = 0; i < 3; i++) await a.match.bowl();
    network.down = false;
    await a.match.bowl();
    await vi.advanceTimersByTimeAsync(1);
    expect(b.heard.map((h) => h.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  it('keeps going without Redis: no ball is lost or doubled, only later', async () => {
    network.down = true;
    const [a, b] = [server(1), server(2)];
    a.match.start();
    await vi.advanceTimersByTimeAsync(1100);
    b.match.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(Math.max(...gaps())).toBeLessThan(3000);
    expect(Math.min(...gaps())).toBeGreaterThan(2000);
    for (const { heard } of [a, b]) {
      expect(heard.map((h) => h.seq)).toEqual(range(1, heard.length));
      expect(heard.length).toBeGreaterThanOrEqual(store.balls.length - 1);
      // The first ball was bowled before the second server started.
      expect(Math.max(...heard.slice(1).map((h) => h.delay))).toBeLessThan(1000);
    }
  });

  it('ignores a message it has already seen', async () => {
    const [a, b] = [server(1), server(2)];
    const ball = await a.match.bowl();
    await b.match.receive(ball);
    expect(b.heard).toHaveLength(1);
  });

  it('knows the result of a match that the other server finished', async () => {
    const [a, b] = [server(1), server(2)];
    while (!a.match.match.result) await a.match.bowl();
    await vi.advanceTimersByTimeAsync(1);
    expect(b.match.lastResult).toEqual(a.match.lastResult);
  });
});

describe('chat limit across servers', () => {
  const fan = { id: 'a', name: 'Asha' };
  const create = (sharedLimit) =>
    new Chat({ matchId: 'demo', store: createMemoryChatStore(), moderator: async () => true, sharedLimit });

  it('uses the shared answer', async () => {
    const chat = create(async () => 4000);
    await expect(chat.post(fan, 'hi')).rejects.toMatchObject({ status: 429, message: expect.stringContaining('4 s') });
  });

  it('counts on its own when Redis fails, including messages from before', async () => {
    let working = true;
    const chat = create(async () => {
      if (!working) throw new Error('down');
      return 0;
    });
    for (let i = 0; i < 3; i++) await chat.post(fan, 'hi');
    working = false;
    for (let i = 0; i < 2; i++) await chat.post(fan, 'hi');
    await expect(chat.post(fan, 'hi')).rejects.toMatchObject({ status: 429 });
  });
});
