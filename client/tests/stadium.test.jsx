// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.jsx';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import { mockApi, playBalls } from './helpers.js';

// Stands in for the 3D engine, which needs a graphics chip.
const engine = vi.hoisted(() => ({ made: [], broken: false }));
vi.mock('../src/stadium/stadium.js', () => ({
  Stadium: class {
    constructor(options) {
      if (engine.broken) throw new Error('no WebGL');
      Object.assign(this, options, { show: vi.fn(), play: vi.fn(), setActive: vi.fn(), setMuted: vi.fn(), dispose: vi.fn() });
      engine.made.push(this);
    }
  },
}));

const user = userEvent.setup();
const start = playBalls(['one', 'dot']);
const [six] = playBalls(['six'], { seq: 2, match: start.match }).balls;
const scoreboard = () => screen.getByRole('region', { name: 'Scoreboard' }).textContent;
let socket;
let audio;

beforeEach(async () => {
  localStorage.clear();
  engine.made = [];
  engine.broken = false;
  audio = [];
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('AudioContext', class {
    constructor() {
      audio.push(this);
    }
    resume() {}
  });
  vi.stubGlobal('WebSocket', class {
    constructor() {
      socket = this;
    }
    close() {}
  });
  mockApi({
    'GET /matches/demo': { match: { seq: 2, state: start.match, lastResult: null } },
    'GET /matches/demo/balls': { balls: start.balls },
    'GET /matches/demo/leaderboard': { leaderboard: [] },
    'GET /matches/demo/summaries': { summaries: [] },
    'GET /matches/demo/chat': { messages: [] },
  });
  render(<AuthProvider><App /></AuthProvider>);
  await screen.findByRole('region', { name: 'Scoreboard' });
});
afterEach(() => vi.unstubAllGlobals());

const open = async () => {
  await user.click(screen.getByRole('button', { name: 'Watch in 3D' }));
  await screen.findByRole('region', { name: '3D stadium' });
  return engine.made.at(-1);
};
const send = async (ball) => {
  act(() => socket.onmessage({ data: JSON.stringify(ball) }));
  await act(() => new Promise((resolve) => setTimeout(resolve, 40)));
};

describe('watching in 3D', () => {
  it('stays closed, and silent, until the fan taps', async () => {
    await send(six);
    expect(engine.made).toHaveLength(0);
    expect(audio).toHaveLength(0);
    await open();
    expect(engine.made).toHaveLength(1);
    expect(audio).toHaveLength(1);
  });

  it('keeps the six off the scoreboard until it has been hit', async () => {
    const stadium = await open();
    expect(stadium.show).toHaveBeenCalledOnce();
    await send(six);
    expect(stadium.play).toHaveBeenCalledOnce();
    const [ball, card] = stadium.play.mock.calls[0];
    expect(ball.seq).toBe(3);
    expect(scoreboard()).toContain('1 runs for 0 wickets');
    act(() => stadium.onReveal(card, ball));
    expect(scoreboard()).toContain('7 runs for 0 wickets');
  });

  it('shows the true score at once on other tabs, and stops drawing', async () => {
    const stadium = await open();
    await user.click(screen.getByRole('tab', { name: 'Scorecard' }));
    expect(stadium.setActive).toHaveBeenLastCalledWith(false);
    await send(six);
    expect(stadium.play).not.toHaveBeenCalled();
    expect(scoreboard()).toContain('7 runs for 0 wickets');
    await user.click(screen.getByRole('tab', { name: 'Live' }));
    expect(stadium.setActive).toHaveBeenLastCalledWith(true);
    expect(stadium.show.mock.lastCall[1].seq).toBe(3);
  });

  it('starts with sound, and can be muted', async () => {
    const stadium = await open();
    await user.click(screen.getByRole('button', { name: 'Mute' }));
    expect(stadium.setMuted).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'Unmute' }));
    expect(stadium.setMuted).toHaveBeenLastCalledWith(false);
  });

  it('goes back to the 2D feed and cleans up', async () => {
    const stadium = await open();
    await user.click(screen.getByRole('button', { name: '2D view' }));
    expect(stadium.dispose).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Watch in 3D' })).toBeTruthy();
  });

  it('explains when the device cannot show 3D, and keeps the match usable', async () => {
    engine.broken = true;
    await user.click(screen.getByRole('button', { name: 'Watch in 3D' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/could not show the 3D view/));
    await user.click(screen.getByRole('button', { name: '2D view' }));
    expect(scoreboard()).toContain('1 runs for 0 wickets');
  });
});
