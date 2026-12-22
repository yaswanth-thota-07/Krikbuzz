import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followMatch } from '../src/api/matchSocket.js';

class FakeSocket {
  static all = [];
  constructor(url) {
    this.url = url;
    this.closed = false;
    FakeSocket.all.push(this);
  }
  close() {
    this.closed = true;
  }
  receive(message) {
    this.onmessage({ data: JSON.stringify(message) });
  }
}

const ball = (seq) => ({ type: 'ball', seq });
const latest = () => FakeSocket.all.at(-1);
let messages;
let statuses;
let stop;

const follow = (options) => {
  stop = followMatch({
    matchId: 'demo',
    url: 'ws://test/ws',
    onMessage: (m) => messages.push(m),
    onStatus: (s) => statuses.push(s),
    ...options,
  });
};
const seqs = () => messages.filter((m) => m.type === 'ball').map((m) => m.seq);

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  messages = [];
  statuses = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('window', new EventTarget());
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('followMatch', () => {
  it('reconnects with the seq of the last ball it saw', () => {
    follow({ since: 10 });
    expect(latest().url).toBe('ws://test/ws?matchId=demo&since=10');
    latest().receive(ball(11));
    latest().receive({ type: 'live', seq: 11 });
    latest().receive(ball(12));
    latest().onclose();
    vi.advanceTimersByTime(500);
    expect(FakeSocket.all).toHaveLength(2);
    expect(latest().url).toBe('ws://test/ws?matchId=demo&since=12');
    expect(statuses).toEqual(['connecting', 'live', 'reconnecting']);
  });

  it('knows where to resume even if it drops before the first ball', () => {
    follow();
    expect(latest().url).toBe('ws://test/ws?matchId=demo');
    latest().receive({ type: 'live', seq: 40 });
    latest().onclose();
    vi.advanceTimersByTime(500);
    expect(latest().url).toContain('since=40');
  });

  it('passes on each ball only once', () => {
    follow({ since: 0 });
    [1, 2, 2, 1, 3].forEach((seq) => latest().receive(ball(seq)));
    expect(seqs()).toEqual([1, 2, 3]);
  });

  it('replaces a connection that has gone silent, and ignores the old one', () => {
    follow({ since: 0 });
    const old = latest();
    old.receive(ball(1));
    vi.advanceTimersByTime(10_500);
    expect(old.closed).toBe(true);
    expect(latest()).not.toBe(old);
    old.receive(ball(2));
    old.onclose();
    expect(seqs()).toEqual([1]);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('waits longer after each failure, up to 15 seconds', () => {
    follow();
    const waits = [];
    for (let i = 0; i < 9; i++) {
      const count = FakeSocket.all.length;
      latest().onclose();
      let waited = 0;
      while (FakeSocket.all.length === count) {
        vi.advanceTimersByTime(50);
        waited += 50;
      }
      waits.push(waited);
    }
    expect(waits[0]).toBeLessThanOrEqual(550);
    expect(waits[4]).toBeGreaterThanOrEqual(4000);
    expect(Math.max(...waits)).toBeLessThanOrEqual(15_050);
  });

  it('reconnects within 2 s when the network returns', () => {
    follow();
    for (let i = 0; i < 6; i++) {
      latest().onclose();
      vi.advanceTimersByTime(15_000);
    }
    latest().onclose();
    const count = FakeSocket.all.length;
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(2000);
    expect(FakeSocket.all).toHaveLength(count + 1);
    vi.advanceTimersByTime(7000);
    expect(FakeSocket.all).toHaveLength(count + 1);
  });

  it('spreads the first reconnect over 5 s when the server drops everyone at once', () => {
    const waits = [];
    for (const r of [0, 0.5, 0.999]) {
      vi.spyOn(Math, 'random').mockReturnValue(r);
      follow();
      const before = FakeSocket.all.length;
      latest().onclose({ code: 1001 });
      let waited = 0;
      while (FakeSocket.all.length === before && waited < 10_000) {
        vi.advanceTimersByTime(100);
        waited += 100;
      }
      waits.push(waited);
      stop();
      vi.restoreAllMocks();
    }
    expect(waits[0]).toBeLessThanOrEqual(100);
    expect(waits[1]).toBeGreaterThanOrEqual(2400);
    expect(waits[2]).toBeGreaterThanOrEqual(4900);
    expect(waits[2]).toBeLessThanOrEqual(5000);
  });

  it('does not reconnect after stop', () => {
    follow();
    stop();
    expect(latest().closed).toBe(true);
    latest().onclose();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
});
