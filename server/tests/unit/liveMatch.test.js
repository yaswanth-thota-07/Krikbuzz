import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveMatch } from '../../src/live/liveMatch.js';
import { createMemoryStore } from '../helpers/memoryStore.js';
import { seededRng } from '../helpers/rng.js';

const create = (store, options = {}) =>
  new LiveMatch({ id: 'demo', name: 'Test', store, rng: seededRng(7), ...options });

const bowlMany = async (match, count) => {
  for (let i = 0; i < count; i++) await match.bowl();
};
const seqs = (balls) => balls.map((b) => b.seq);
const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1);

afterEach(() => vi.useRealTimers());

describe('LiveMatch', () => {
  it('stores every ball with the next seq, then announces it', async () => {
    const store = createMemoryStore();
    const match = create(store);
    const heard = [];
    match.on('ball', (ball) => {
      expect(store.balls.at(-1).seq).toBe(ball.seq); // already stored when announced
      heard.push(ball);
    });
    await bowlMany(match, 50);
    expect(seqs(store.balls)).toEqual(upTo(50));
    expect(heard).toEqual(store.balls);
  });

  it('gives the stored ball the same score as the scoreboard', async () => {
    const match = create(createMemoryStore());
    for (let i = 0; i < 400; i++) {
      const ball = await match.bowl();
      const innings = match.scorecard().scorecard.innings[ball.innings - 1];
      expect(innings).toMatchObject(ball.score);
    }
  });

  it('loops into a new run without resetting seq', async () => {
    const store = createMemoryStore();
    const match = create(store);
    await bowlMany(match, 800);
    expect(seqs(store.balls)).toEqual(upTo(800));
    const runIds = [...new Set(store.balls.map((b) => b.runId))];
    expect(runIds.length).toBeGreaterThan(2);
    expect(runIds).toEqual(upTo(runIds.length));
    expect([...store.runs.keys()]).toEqual(upTo(match.lastResult.runId));
    expect(match.lastResult.text).toMatch(/won by|tied/);
  });

  it('carries on from any ball after a restart', async () => {
    for (const count of [1, 5, 6, 63, 130, 300]) {
      const store = createMemoryStore();
      const before = create(store);
      await bowlMany(before, count);
      const after = create(store);
      await after.load();
      expect(after.scorecard()).toEqual(before.scorecard());
      expect((await after.bowl()).seq).toBe(count + 1);
    }
  });

  it('starts a new run, with a higher seq, if stored balls have expired', async () => {
    const quiet = [vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')];
    quiet.forEach((spy) => spy.mockImplementation(() => {}));
    for (const expired of [10, 40]) {
      const store = createMemoryStore();
      await bowlMany(create(store), 40);
      store.balls.splice(0, expired);
      const after = create(store);
      await after.load();
      expect(await after.bowl()).toMatchObject({ seq: 41, runId: 2, innings: 1, over: 1, ball: 1 });
    }
    quiet.forEach((spy) => spy.mockRestore());
  });

  it('keeps one shared match when two servers run it', async () => {
    const store = createMemoryStore();
    const servers = [create(store), create(store, { rng: seededRng(99) })];
    const heard = servers.map((server) => {
      const list = [];
      server.on('ball', (ball) => list.push(ball));
      return list;
    });
    for (let i = 0; i < 600; i++) await servers[i % 2].bowl();
    await servers[1].bowl();
    expect(seqs(store.balls)).toEqual(upTo(store.balls.length));
    // Both servers told their own fans about every ball, in order.
    const common = Math.min(heard[0].length, heard[1].length);
    expect(common).toBeGreaterThan(250);
    expect(heard[0].slice(0, common)).toEqual(heard[1].slice(0, common));
    expect(seqs(heard[0])).toEqual(upTo(heard[0].length));
  });

  it('keeps balls in order when the admin and the timer bowl together', async () => {
    const store = createMemoryStore();
    const match = create(store);
    await Promise.all(Array.from({ length: 30 }, () => match.bowl()));
    expect(seqs(store.balls)).toEqual(upTo(30));
  });

  it('bowls every 2.5 seconds even when saving is slow', async () => {
    vi.useFakeTimers();
    const store = createMemoryStore();
    const save = store.saveBall;
    store.saveBall = async (ball) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      return save(ball);
    };
    const match = create(store);
    match.start();
    await vi.advanceTimersByTimeAsync(25_000);
    expect(store.balls).toHaveLength(10);
    const gaps = store.balls.slice(1).map((b, i) => b.at - store.balls[i].at);
    expect(Math.max(...gaps)).toBe(2500);
  });

  it('survives a database error without skipping a seq', async () => {
    vi.useFakeTimers();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = createMemoryStore();
    const save = store.saveBall;
    let calls = 0;
    store.saveBall = async (ball) => {
      if (++calls === 3) throw new Error('database down');
      return save(ball);
    };
    const match = create(store);
    match.start();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seqs(store.balls)).toEqual(upTo(4));
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
