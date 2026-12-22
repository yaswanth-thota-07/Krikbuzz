import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createAiGate } from '../../src/ai/gate.js';
import { createModerator } from '../../src/ai/moderation.js';
import { createApp } from '../../src/app.js';
import { JsonCache } from '../../src/lib/jsonCache.js';
import { LiveMatch } from '../../src/live/liveMatch.js';
import { Chat } from '../../src/live/chat.js';
import { createMemoryChatStore } from '../helpers/memoryChatStore.js';
import { createMemoryStore } from '../helpers/memoryStore.js';
import { seededRng } from '../helpers/rng.js';

// What keeps the server standing when a huge crowd opens the app at the same moment.

const create = (store, options = {}) => new LiveMatch({ id: 'demo', name: 'Test', store, rng: seededRng(7), ...options });
const collect = async (balls) => {
  const list = [];
  for await (const ball of balls) list.push(ball);
  return list;
};
// Counts the store's reads of old balls.
function counting(store) {
  const reads = { since: 0, run: 0 };
  const { ballsSince, ballsOfRun } = store;
  store.ballsSince = (seq) => (reads.since++, ballsSince.call(store, seq));
  store.ballsOfRun = (runId) => (reads.run++, ballsOfRun.call(store, runId));
  return reads;
}

describe('recent balls in memory', () => {
  it('serves recent balls and the current match without asking the database', async () => {
    const store = createMemoryStore();
    const match = create(store, { keep: 50 });
    await match.load();
    for (let i = 0; i < 80; i++) await match.bowl();
    const reads = counting(store);

    expect((await collect(match.ballsSince(40))).map((b) => b.seq)).toEqual(store.balls.slice(40).map((b) => b.seq));
    expect(await collect(match.runBalls())).toEqual(store.balls.filter((b) => b.runId === match.match.runId));
    expect(reads).toEqual({ since: 0, run: 0 });

    // Older than what is kept: the database answers.
    expect((await collect(match.ballsSince(5))).map((b) => b.seq)[0]).toBe(6);
    expect(reads.since).toBe(1);
  });

  it('warms up from the database after a restart, commentary included', async () => {
    const store = createMemoryStore();
    const first = create(store);
    await first.load();
    for (let i = 0; i < 20; i++) await first.bowl();
    await first.saveCommentary(20, { text: 'Edged.', source: 'ai' });

    const second = create(store);
    await second.load();
    const reads = counting(store);
    const balls = await collect(second.ballsSince(10));
    expect(balls.map((b) => b.seq)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    expect(balls.at(-1).commentary).toEqual({ text: 'Edged.', source: 'ai' });
    expect(reads.since).toBe(0);
  });

  it('lets only a few slow database reads run at once', async () => {
    const store = createMemoryStore();
    const match = create(store, { keep: 0 });
    await match.load();
    for (let i = 0; i < 5; i++) await match.bowl();
    let active = 0;
    let most = 0;
    store.ballsSince = async function* slow() {
      active++;
      most = Math.max(most, active);
      await new Promise((resolve) => setTimeout(resolve, 20));
      active--;
      yield* [];
    };
    await Promise.all(Array.from({ length: 40 }, () => collect(match.ballsSince(0))));
    expect(most).toBe(8);
  });
});

describe('shared replies', () => {
  it('builds a reply once for everyone who asks at the same time', async () => {
    const cache = new JsonCache();
    const build = vi.fn(async () => ({ hello: 'fans' }));
    const replies = await Promise.all(Array.from({ length: 100 }, () => cache.get('k', build)));
    expect(build).toHaveBeenCalledTimes(1);
    expect(new Set(replies).size).toBe(1);
  });

  it('builds again after a failure', async () => {
    const cache = new JsonCache();
    await expect(cache.get('k', () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    await expect(cache.get('k', () => 1)).resolves.toMatchObject({ body: Buffer.from('1') });
  });

  it('sends the same scorecard and balls to a crowd, and the new ones after a ball', async () => {
    const store = createMemoryStore();
    const match = create(store);
    await match.load();
    for (let i = 0; i < 30; i++) await match.bowl();
    const app = createApp({ matches: new Map([['demo', match]]) });
    const scorecard = vi.spyOn(match, 'scorecard');

    const cards = await Promise.all(Array.from({ length: 20 }, () => request(app).get('/api/matches/demo')));
    expect(cards.every((r) => r.status === 200 && r.body.match.seq === 30)).toBe(true);
    expect(scorecard).toHaveBeenCalledTimes(1);

    const zipped = await request(app).get('/api/matches/demo/balls?since=10').set('Accept-Encoding', 'gzip');
    expect(zipped.headers['content-encoding']).toBe('gzip');
    expect(zipped.body.balls.map((b) => b.seq)).toEqual(store.balls.slice(10).map((b) => b.seq));

    await match.bowl();
    expect((await request(app).get('/api/matches/demo')).body.match.seq).toBe(31);
    expect((await request(app).get('/api/matches/demo/balls?since=10')).body.balls).toHaveLength(21);
    expect(scorecard).toHaveBeenCalledTimes(2);
  });
});

describe('chat in a crowd', () => {
  const allow = async () => true;
  const fan = (n) => ({ id: `fan${n}`, name: `Fan ${n}` });

  it('keeps the latest messages in memory, and adds those from other servers', async () => {
    const store = createMemoryChatStore();
    const chat = new Chat({ matchId: 'demo', store, moderator: allow });
    await chat.post(fan(1), 'hello');
    await chat.recent(); // the first fan to open the app loads them
    const recent = vi.spyOn(store, 'recent');
    await chat.post(fan(2), 'six!');
    chat.remember({ type: 'chat', matchId: 'demo', id: 'other', name: 'Fan 3', text: 'what a catch' });
    expect((await chat.recent()).map((m) => m.text)).toEqual(['hello', 'six!', 'what a catch']);
    expect(recent).not.toHaveBeenCalled();
  });

  it('caps the whole match at 20 messages a second', async () => {
    vi.useFakeTimers();
    const chat = new Chat({ matchId: 'demo', store: createMemoryChatStore(), moderator: allow });
    const results = await Promise.allSettled(Array.from({ length: 25 }, (_, i) => chat.post(fan(i), 'six!')));
    const busy = results.filter((r) => r.status === 'rejected');
    expect(busy).toHaveLength(5);
    expect(busy[0].reason).toMatchObject({ status: 429 });
    vi.advanceTimersByTime(1000);
    await expect(chat.post(fan(99), 'still here')).resolves.toMatchObject({ text: 'still here' });
    vi.useRealTimers();
  });
});

describe('the AI in a crowd', () => {
  it('lets a few requests wait on the AI and checks the rest with the word list', async () => {
    let release;
    const ai = { json: vi.fn(() => new Promise((resolve) => (release = resolve))) };
    const isAllowed = createModerator(createAiGate(ai, 2));
    const waiting = [isAllowed('one'), isAllowed('two')];
    await expect(isAllowed('three')).resolves.toBe(true); // at once, without the AI
    expect(ai.json).toHaveBeenCalledTimes(2);
    release({ data: { verdict: 'allow' } });
    expect(createAiGate(null, 2)).toBeNull();
    void waiting;
  });
});
