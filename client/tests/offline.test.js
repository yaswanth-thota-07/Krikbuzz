// @vitest-environment jsdom
import { scorecardOf } from '@engine/scorecard.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMatchStore } from '../src/api/matchStore.js';
import { mockApi, playBalls } from './helpers.js';

const { balls, match } = playBalls(['one', 'four', 'dot']);
const routes = {
  'GET /matches/demo': { match: { seq: 3, state: match, lastResult: null } },
  'GET /matches/demo/balls': { balls },
  'GET /matches/demo/leaderboard': { leaderboard: [] },
  'GET /matches/demo/summaries': { summaries: [] },
  'GET /matches/demo/chat': { messages: [] },
};
let store;
let sockets;
const settle = () => vi.advanceTimersByTimeAsync(10);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sockets = [];
  vi.stubGlobal('WebSocket', class {
    constructor() {
      sockets.push(this);
    }
    close() {}
  });
});
afterEach(() => {
  store.close();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function watchThenLeave() {
  mockApi(routes);
  store = createMatchStore('demo');
  store.open();
  await settle();
  store.close();
}

describe('opening the scorecard offline', () => {
  it('shows the saved match, says when it was saved, and recovers by itself', async () => {
    await watchThenLeave();
    const leftAt = Date.now();
    await vi.advanceTimersByTimeAsync(60_000);

    mockApi({});
    store = createMatchStore('demo');
    store.open();
    await settle();
    const state = store.getState();
    expect(state).toMatchObject({ status: 'ready', connection: 'offline', savedAt: leftAt, seq: 3 });
    expect(scorecardOf(state.match)).toEqual(scorecardOf(match));
    expect(state.balls).toHaveLength(3);

    mockApi(routes);
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(store.getState()).toMatchObject({ savedAt: null, connection: 'connecting' });
  });

  it('keeps the time of the real score while it stays offline', async () => {
    await watchThenLeave();
    const leftAt = Date.now();
    mockApi({});
    store = createMatchStore('demo');
    store.open();
    await vi.advanceTimersByTimeAsync(30_000);
    store.close();
    store = createMatchStore('demo');
    store.open();
    await settle();
    expect(store.getState().savedAt).toBe(leftAt);
  });

  it('saves new balls while the match is open', async () => {
    mockApi(routes);
    store = createMatchStore('demo');
    store.open();
    await settle();
    const [next] = playBalls(['six'], { seq: 3, match }).balls;
    sockets[0].onmessage({ data: JSON.stringify(next) });
    await vi.advanceTimersByTimeAsync(5100);
    expect(JSON.parse(localStorage.getItem('krikbuzz-match-1-demo')).seq).toBe(4);
  });

  it.each([['nothing saved', null], ['a damaged copy', '{"match":{"innings":'], ['a copy of another shape', '{"match":{}}']])(
    'shows the error page with %s',
    async (_label, saved) => {
      if (saved) localStorage.setItem('krikbuzz-match-1-demo', saved);
      mockApi({});
      store = createMatchStore('demo');
      store.open();
      await settle();
      expect(store.getState().status).toBe('error');
    },
  );
});
