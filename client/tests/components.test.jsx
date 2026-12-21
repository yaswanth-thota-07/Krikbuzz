// @vitest-environment jsdom
import { scorecardOf } from '@engine/scorecard.js';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announcementFor } from '../src/components/Announcer.jsx';
import { Ask } from '../src/components/Ask.jsx';
import { spokenLabel } from '../src/components/BallMark.jsx';
import { Board } from '../src/components/Board.jsx';
import { Chat } from '../src/components/Chat.jsx';
import { Feed } from '../src/components/Feed.jsx';
import { Predict } from '../src/components/Predict.jsx';
import { Scorecard } from '../src/components/Scorecard.jsx';
import { TabList } from '../src/components/Tabs.jsx';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import { mockApi, playBalls } from './helpers.js';

const asha = { id: 'a', name: 'Asha', email: 'asha@example.com', role: 'fan' };
const logIn = () => localStorage.setItem('krikbuzz-session', JSON.stringify({ token: 't1', user: asha }));
const show = (element) => render(<AuthProvider>{element}</AuthProvider>);
const user = userEvent.setup();

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('Board', () => {
  it('reads the score out in words', () => {
    render(<Board card={scorecardOf(playBalls(['four', 'wicket', 'one']).match)} />);
    expect(screen.getByText('5 runs for 1 wicket')).toBeTruthy();
    expect(screen.getByText('on strike')).toBeTruthy();
  });
});

describe('spoken text', () => {
  it.each([['0', 'no run'], ['1', '1 run'], ['4', '4 runs'], ['W', 'wicket'], ['1W', '1 run and a wicket'], ['2wd', 'wide, 2'], ['1lb', 'leg bye, 1']])(
    'says "%s" as "%s"',
    (label, words) => expect(spokenLabel(label)).toBe(words),
  );

  it('announces wickets and ends of overs, not every ball', () => {
    const { balls } = playBalls(['one', 'four', 'wicket', 'dot', 'dot', 'dot']);
    const said = balls.map(announcementFor);
    expect(said.slice(0, 2)).toEqual(['', '']);
    expect(said[2]).toMatch(/^Wicket\. .+ is out\. Coastal Comets 5 for 1\.$/);
    expect(said[5]).toBe('End of over 1. Coastal Comets 5 for 1.');
  });
});

describe('Feed', () => {
  it('shows the commentary once it arrives', () => {
    const { balls } = playBalls(['four']);
    const { rerender } = render(<Feed balls={balls} lines={{}} runId={1} />);
    expect(screen.getByText(/ to /)).toBeTruthy();
    rerender(<Feed balls={balls} lines={{ 1: { text: 'What a drive!', source: 'ai' } }} runId={1} />);
    expect(screen.getByText(/What a drive!/)).toBeTruthy();
  });

  it('has a message before the first ball', () => {
    render(<Feed balls={[]} lines={{}} runId={1} />);
    expect(screen.getByText(/about to be bowled/)).toBeTruthy();
  });
});

describe('Scorecard', () => {
  it('follows the current innings, and can go back to the first', async () => {
    const outcomes = ['six', ...Array(10).fill('wicket'), 'one'];
    render(<Scorecard card={scorecardOf(playBalls(outcomes).match)} />);
    expect(screen.getByRole('heading', { name: /Hilltop Hawks 1\/0/ })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Coastal Comets' }));
    expect(screen.getByRole('heading', { name: /Coastal Comets 6\/10/ })).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Coastal Comets batting' })).toBeTruthy();
  });
});

describe('InningsSummary', () => {
  const outcomes = ['six', ...Array(10).fill('wicket')];
  const summary = { runId: 1, innings: 1, battingTeam: 'Coastal Comets', headline: 'Comets fall for 6.', highlights: ['One', 'Two', 'Three'], source: 'ai' };

  it('appears in the feed and the scorecard of its own innings', () => {
    const { balls, match } = playBalls(outcomes);
    const { unmount } = render(<Feed balls={balls.toReversed()} lines={{}} summaries={[summary]} runId={1} />);
    expect(within(screen.getByRole('region', { name: 'Coastal Comets innings summary' })).getAllByRole('listitem')).toHaveLength(3);
    unmount();
    render(<Scorecard card={scorecardOf(match)} summaries={[{ ...summary, runId: 9 }, summary]} />);
    expect(screen.getByText('Comets fall for 6.')).toBeTruthy();
  });

  it('says so when AI wrote it', () => {
    const { balls } = playBalls(outcomes);
    const { rerender } = render(<Feed balls={balls} lines={{}} summaries={[summary]} runId={1} />);
    expect(screen.getByText(/Written by AI/)).toBeTruthy();
    rerender(<Feed balls={balls} lines={{}} summaries={[{ ...summary, source: 'plain' }]} runId={1} />);
    expect(screen.queryByText(/Written by AI/)).toBeNull();
  });
});

describe('Predict', () => {
  const { match } = playBalls(['one', 'dot']);
  const view = (current, board) => (
    <Predict matchId="demo" match={current} card={scorecardOf(current)} leaderboard={board} isLive />
  );
  const prediction = { runId: 1, innings: 1, over: 2, bucket: '6-10', status: 'pending', runs: null, points: 0 };

  it('asks a visitor to log in', async () => {
    mockApi({});
    show(view(match));
    await user.click(screen.getByRole('button', { name: '6 to 10 runs' }));
    expect(screen.getByRole('dialog', { name: 'Log in' })).toBeTruthy();
  });

  it('saves a prediction, then shows its points as soon as the over ends', async () => {
    logIn();
    const calls = mockApi({
      'GET /auth/me': { user: asha },
      'GET /matches/demo/predictions': { runId: 1, predictions: [] },
      'POST /matches/demo/predictions': [201, { prediction }],
    });
    const { rerender } = show(view(match));
    await user.click(screen.getByRole('button', { name: '6 to 10 runs' }));
    await screen.findByText(/Your prediction is in/);
    const sent = calls.find((c) => c.key.startsWith('POST'));
    expect(sent.body).toEqual({ innings: 1, over: 2, bucket: '6-10' });
    expect(sent.headers.Authorization).toBe('Bearer t1');
    expect(screen.getByRole('button', { name: '11 or more runs' }).disabled).toBe(true);

    const later = playBalls(['dot', 'dot', 'dot', 'dot', 'two', 'two', 'two', 'two', 'dot', 'dot'], { match, seq: 2 }).match;
    rerender(<AuthProvider>{view(later)}</AuthProvider>);
    expect(await screen.findByText('8 runs, 10 points')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Your predictions: 10 points' })).toBeTruthy();
  });

  it('explains a late prediction', async () => {
    logIn();
    mockApi({
      'GET /auth/me': { user: asha },
      'GET /matches/demo/predictions': { runId: 1, predictions: [] },
      'POST /matches/demo/predictions': [409, { error: 'This over has already started' }],
    });
    show(view(match));
    await user.click(screen.getByRole('button', { name: '0 to 5 runs' }));
    expect((await screen.findByRole('alert')).textContent).toBe('This over has already started');
  });

  it('marks the fan in the leaderboard', () => {
    logIn();
    mockApi({ 'GET /auth/me': { user: asha }, 'GET /matches/demo/predictions': { runId: 1, predictions: [] } });
    show(view(match, { final: false, leaderboard: [{ rank: 1, userId: 'a', name: 'Asha', points: 13 }] }));
    expect(screen.getByText(/Asha.*\(you\)/)).toBeTruthy();
  });
});

describe('Chat', () => {
  const props = { matchId: 'demo', messages: [], loadError: null, visible: true, onRetry: vi.fn(), onSent: vi.fn() };

  it('keeps the text and explains when a message is blocked', async () => {
    logIn();
    mockApi({ 'GET /auth/me': { user: asha }, 'POST /matches/demo/chat': [422, { error: 'Message blocked' }] });
    show(<Chat {...props} />);
    const input = screen.getByRole('textbox', { name: 'Message' });
    await user.type(input, 'rude words{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe('Message blocked');
    expect(input.value).toBe('rude words');
  });

  it('clears the box after sending', async () => {
    logIn();
    const message = { id: '1', userId: 'a', name: 'Asha', text: 'Shot!', at: '2026-12-21T10:00:00Z' };
    mockApi({ 'GET /auth/me': { user: asha }, 'POST /matches/demo/chat': [201, { message }] });
    show(<Chat {...props} />);
    const input = screen.getByRole('textbox', { name: 'Message' });
    await user.type(input, 'Shot!{Enter}');
    await waitFor(() => expect(input.value).toBe(''));
    expect(props.onSent).toHaveBeenCalledWith(message);
  });

  it('has loading, empty and error states', async () => {
    mockApi({});
    const { rerender } = show(<Chat {...props} messages={null} />);
    expect(screen.getByText('Loading the chat…')).toBeTruthy();
    rerender(<AuthProvider><Chat {...props} /></AuthProvider>);
    expect(screen.getByText(/No messages yet/)).toBeTruthy();
    rerender(<AuthProvider><Chat {...props} messages={null} loadError="x" /></AuthProvider>);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(props.onRetry).toHaveBeenCalled();
  });

  it('shows text from fans as text, never as HTML', () => {
    mockApi({});
    const text = '<img src=x onerror=alert(1)>';
    show(<Chat {...props} messages={[{ id: '1', userId: 'x', name: 'X', text, at: '2026-12-21T10:00:00Z' }]} />);
    expect(screen.getByText(text)).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('Ask', () => {
  it('shows an answer, and an error for one that failed', async () => {
    let fail = false;
    mockApi({ 'POST /matches/demo/ask': () => (fail ? [429, { error: 'Too many questions' }] : { answer: 'Arjun Velan, 40 runs.' }) });
    show(<Ask matchId="demo" />);
    await user.click(screen.getByRole('button', { name: 'Who is the top scorer?' }));
    expect(await within(screen.getByRole('log')).findByText('Arjun Velan, 40 runs.')).toBeTruthy();
    fail = true;
    await user.type(screen.getByRole('textbox', { name: 'Question' }), 'And now?{Enter}');
    expect(await screen.findByText('Too many questions')).toBeTruthy();
  });
});

describe('logging in', () => {
  const open = async () => {
    show(<Chat matchId="demo" messages={[]} visible onSent={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Log in to chat' }));
  };

  it('logs in and remembers it', async () => {
    mockApi({ 'POST /auth/login': { token: 't2', user: asha }, 'GET /auth/me': { user: asha } });
    await open();
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-enough{Enter}');
    expect(await screen.findByRole('textbox', { name: 'Message' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('krikbuzz-session')).token).toBe('t2');
  });

  it('explains a wrong password', async () => {
    mockApi({ 'POST /auth/login': [401, { error: 'Wrong email or password' }] });
    await open();
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'nope{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong email or password');
  });

  it('asks again when a saved login has expired', async () => {
    logIn();
    mockApi({ 'GET /auth/me': [401, { error: 'Please log in' }] });
    show(<Chat matchId="demo" messages={[]} visible onSent={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Log in to chat' })).toBeTruthy();
    expect(localStorage.getItem('krikbuzz-session')).toBeNull();
  });
});

describe('tabs', () => {
  it('moves with the arrow keys and wraps around', async () => {
    const tabs = ['One', 'Two', 'Three'].map((label) => ({ id: label.toLowerCase(), label }));
    const onChange = vi.fn();
    render(<TabList tabs={tabs} active="one" onChange={onChange} />);
    await user.tab();
    expect(document.activeElement.textContent).toBe('One');
    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith('three');
    await user.keyboard('{End}{Home}');
    expect(onChange.mock.calls.map(([id]) => id)).toEqual(['three', 'three', 'one']);
  });
});
