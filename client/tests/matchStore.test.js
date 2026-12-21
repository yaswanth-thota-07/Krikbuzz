import { scorecardOf } from '@engine/scorecard.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMatchStore, EMPTY, mergeChat, receive } from '../src/api/matchStore.js';
import { mockApi, playBalls } from './helpers.js';

const start = playBalls(['one', 'four', 'dot']);
const ready = { ...EMPTY, status: 'ready', seq: 3, match: start.match, balls: start.balls.toReversed() };
const after = (outcomes) => playBalls(outcomes, { seq: 3, match: start.match });

describe('receiving messages', () => {
  it('keeps the scorecard exactly as the server has it', () => {
    const outcomes = Array.from({ length: 200 }, (_, i) => ['one', 'wide', 'four', 'dot', 'wicket', 'legbye', 'noball'][i % 7]);
    const { balls, match } = after(outcomes.slice(0, 40));
    const state = balls.reduce(receive, ready);
    expect(state.outOfStep).toBe(false);
    expect(scorecardOf(state.match)).toEqual(scorecardOf(match));
    expect(state.balls[0].seq).toBe(43);
  });

  it('ignores a ball it already has', () => {
    expect(receive(ready, start.balls[2])).toBe(ready);
  });

  it('starts a new scorecard when the match loops', () => {
    const [ball] = playBalls(['six'], { runId: 2, seq: 3 }).balls;
    const state = receive(ready, ball);
    expect(state.match.runId).toBe(2);
    expect(scorecardOf(state.match).innings[0].runs).toBe(6);
  });

  it('asks for a reload if a ball is missing, instead of showing a wrong score', () => {
    const state = receive(ready, after(['six', 'one']).balls[1]);
    expect(state.outOfStep).toBe(true);
    expect(state.match).toBe(ready.match);
  });

  it('keeps commentary that arrives before its ball', () => {
    const state = receive(ready, { type: 'commentary', seq: 4, text: 'Shot!', source: 'ai' });
    expect(receive(state, after(['four']).balls[0]).lines[4].text).toBe('Shot!');
  });

  it('keeps one summary for each innings, newest first', () => {
    const summary = (runId, innings, headline) => ({ type: 'summary', runId, innings, headline });
    const state = [summary(1, 1, 'a'), summary(1, 2, 'b'), summary(1, 1, 'c')].reduce(receive, ready);
    expect(state.summaries.map((s) => s.headline)).toEqual(['b', 'c']);
  });

  it('ignores message types it does not know', () => {
    expect(receive(ready, { type: 'something new' })).toBe(ready);
  });

  it('shows each chat message once, in order', () => {
    const [a, b, c] = [1, 2, 3].map((n) => ({ id: String(n), text: `m${n}`, at: `2026-12-21T10:00:0${n}Z` }));
    expect(mergeChat([b, c], [a, b]).map((m) => m.id)).toEqual(['1', '2', '3']);
  });
});

describe('match store', () => {
  let sockets;
  const match = { seq: 3, state: start.match, lastResult: null };
  const routes = {
    'GET /matches/demo': { match },
    'GET /matches/demo/balls': { balls: start.balls },
    'GET /matches/demo/leaderboard': { leaderboard: [] },
    'GET /matches/demo/summaries': { summaries: [{ runId: 1, innings: 1, headline: 'x' }] },
    'GET /matches/demo/chat': { messages: [{ id: '1', text: 'hi', at: '2026-12-21T10:00:00Z' }] },
  };

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { origin: 'http://test' } }));
    vi.stubGlobal('WebSocket', class {
      constructor(url) {
        this.url = url;
        sockets.push(this);
      }
      close() {}
      send(message) {
        this.onmessage({ data: JSON.stringify(message) });
      }
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('loads the match, then follows it from the same ball', async () => {
    mockApi(routes);
    const store = createMatchStore('demo');
    await store.start();
    expect(store.getState()).toMatchObject({ status: 'ready', seq: 3 });
    expect(sockets[0].url).toContain('since=3');
    sockets[0].send({ type: 'live', seq: 3 });
    after(['six', 'one']).balls.forEach((ball) => sockets[0].send(ball));
    await vi.advanceTimersByTimeAsync(50);
    expect(store.getState()).toMatchObject({ seq: 5, connection: 'live', chat: [{ text: 'hi' }], summaries: [{ headline: 'x' }] });
    store.stop();
  });

  it('shows an error if the first load fails, and recovers on retry', async () => {
    mockApi({});
    const store = createMatchStore('demo');
    await store.start();
    expect(store.getState()).toMatchObject({ status: 'error', error: expect.stringContaining("Can't reach the server") });
    mockApi(routes);
    await store.start();
    expect(store.getState().status).toBe('ready');
    store.stop();
  });

  it('loads the match again if a ball does not fit', async () => {
    const calls = mockApi(routes);
    const store = createMatchStore('demo');
    await store.start();
    sockets[0].send(after(['one', 'one']).balls[1]);
    await vi.advanceTimersByTimeAsync(3100);
    expect(calls.filter((c) => c.key === 'GET /matches/demo')).toHaveLength(2);
    expect(store.getState()).toMatchObject({ status: 'ready', outOfStep: false });
    store.stop();
  });

  it('ignores a reply that arrives after it was stopped', async () => {
    mockApi(routes);
    const store = createMatchStore('demo');
    const loading = store.start();
    store.stop();
    await loading;
    expect(store.getState().status).toBe('loading');
    expect(sockets).toHaveLength(0);
  });
});
