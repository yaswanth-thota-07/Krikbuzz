// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Ask } from '../src/components/Ask.jsx';
import { WicketAlerts } from '../src/components/WicketAlerts.jsx';
import { AuthProvider } from '../src/hooks/useAuth.jsx';
import { toSpeech } from '../src/hooks/useVoice.js';
import { mockApi } from './helpers.js';

const asha = { id: 'a', name: 'Asha' };
const user = userEvent.setup();
const show = (element) => render(<AuthProvider>{element}</AuthProvider>);

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('asking by voice', () => {
  let session;
  let spoken;
  beforeEach(() => {
    spoken = [];
    vi.stubGlobal('webkitSpeechRecognition', class {
      constructor() {
        session = this;
      }
      start() {}
      abort() {}
      stop() {
        this.onend();
      }
    });
    vi.stubGlobal('SpeechSynthesisUtterance', class {
      constructor(text) {
        this.text = text;
      }
    });
    vi.stubGlobal('speechSynthesis', { speak: (u) => spoken.push(u.text), cancel: vi.fn() });
  });
  const hear = (text) => act(() => session.onresult({ results: [[{ transcript: text }]] }));

  it('asks what it heard, and reads the answer out', async () => {
    const calls = mockApi({ 'POST /matches/demo/ask': { answer: 'Comets are 111/3 in 14.2 overs.' } });
    show(<Ask matchId="demo" />);
    await user.click(screen.getByRole('button', { name: 'Ask by voice' }));
    expect(session.lang).toBe('en-IN');
    expect(screen.getByRole('button', { name: 'Stop listening' }).getAttribute('aria-pressed')).toBe('true');
    hear('what is the');
    expect(screen.getByRole('textbox').value).toBe('what is the');
    hear('what is the score');
    act(() => session.onend());
    expect(await screen.findByText('Comets are 111/3 in 14.2 overs.')).toBeTruthy();
    expect(calls.at(-1).body).toEqual({ question: 'what is the score' });
    expect(spoken).toEqual(['Comets are 111 for 3 in 14.2 overs.']);
  });

  it('can listen in Hindi', async () => {
    mockApi({});
    show(<Ask matchId="demo" />);
    await user.click(screen.getByRole('button', { name: 'हिन्दी' }));
    await user.click(screen.getByRole('button', { name: 'Ask by voice' }));
    expect(session.lang).toBe('hi-IN');
  });

  it('explains a blocked microphone, and asks nothing', async () => {
    const calls = mockApi({});
    show(<Ask matchId="demo" />);
    await user.click(screen.getByRole('button', { name: 'Ask by voice' }));
    act(() => {
      session.onerror({ error: 'not-allowed' });
      session.onend();
    });
    expect(screen.getByRole('alert').textContent).toMatch(/microphone is blocked/);
    expect(screen.getByRole('button', { name: 'Ask by voice' })).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('does not read out an answer to a typed question', async () => {
    mockApi({ 'POST /matches/demo/ask': { answer: 'Yes.' } });
    show(<Ask matchId="demo" />);
    await user.type(screen.getByRole('textbox'), 'score?{Enter}');
    await screen.findByText('Yes.');
    expect(spoken).toEqual([]);
  });

  it('hides the microphone where the browser has no speech recognition', () => {
    vi.stubGlobal('webkitSpeechRecognition', undefined);
    mockApi({});
    show(<Ask matchId="demo" />);
    expect(screen.queryByRole('button', { name: 'Ask by voice' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ask' })).toBeTruthy();
  });

  it('reads scores the way people say them', () => {
    expect(toSpeech('Hawks are 98/4. Need 12 from 6.')).toBe('Hawks are 98 for 4. Need 12 from 6.');
  });
});

describe('wicket alerts', () => {
  const json = { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p', auth: 'a' } };
  const subscription = { endpoint: json.endpoint, toJSON: () => json };
  let pushManager;
  const logIn = () => localStorage.setItem('krikbuzz-session', JSON.stringify({ token: 't1', user: asha }));
  const routes = {
    'GET /auth/me': { user: asha },
    'GET /matches/demo/alerts': { publicKey: 'AQID' },
    'POST /matches/demo/alerts': [201, { runId: 4 }],
    'DELETE /matches/demo/alerts': {},
  };
  const setUp = (permission = 'granted') => {
    pushManager = { subscribe: vi.fn(async () => subscription), getSubscription: vi.fn(async () => subscription) };
    const registration = { pushManager };
    vi.stubGlobal('PushManager', class {});
    vi.stubGlobal('Notification', { permission: 'default', requestPermission: vi.fn(async () => (Notification.permission = permission)) });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve(registration), getRegistration: async () => registration },
    });
  };
  afterEach(() => delete navigator.serviceWorker);
  const view = (runId = 4) => <WicketAlerts matchId="demo" match={{ runId }} />;

  it('turns on for this match, off again, and off by itself in the next match', async () => {
    logIn();
    setUp();
    const calls = mockApi(routes);
    const { rerender } = show(view());
    const toggle = await screen.findByRole('switch');
    await user.click(toggle);
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
    expect(calls.find((c) => c.key.startsWith('POST')).body).toEqual(json);
    expect([...pushManager.subscribe.mock.calls[0][0].applicationServerKey]).toEqual([1, 2, 3]);

    rerender(<AuthProvider>{view(5)}</AuthProvider>);
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
    rerender(<AuthProvider>{view(4)}</AuthProvider>);
    await user.click(screen.getByRole('switch'));
    await waitFor(() => expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false'));
    expect(calls.at(-1)).toMatchObject({ key: 'DELETE /matches/demo/alerts', body: { endpoint: json.endpoint } });
  });

  it('remembers the choice after a reload', async () => {
    logIn();
    localStorage.setItem('krikbuzz-alerts', JSON.stringify({ userId: 'a', runId: 4 }));
    setUp();
    mockApi(routes);
    show(view());
    expect((await screen.findByRole('switch')).getAttribute('aria-checked')).toBe('true');
  });

  it('explains blocked notifications', async () => {
    logIn();
    setUp('denied');
    mockApi(routes);
    show(view());
    await user.click(await screen.findByRole('switch'));
    expect(await screen.findByText(/are blocked/)).toBeTruthy();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it('asks a visitor to log in first', async () => {
    setUp();
    mockApi(routes);
    show(view());
    await user.click(await screen.findByRole('switch'));
    expect(screen.getByRole('dialog', { name: 'Log in' })).toBeTruthy();
  });

  it('replaces a subscription made with an old key', async () => {
    logIn();
    setUp();
    const old = { unsubscribe: vi.fn() };
    pushManager.getSubscription.mockResolvedValue(old);
    pushManager.subscribe.mockRejectedValueOnce(new Error('different key'));
    mockApi(routes);
    show(view());
    await user.click(await screen.findByRole('switch'));
    await waitFor(() => expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true'));
    expect(old.unsubscribe).toHaveBeenCalled();
  });

  it('stays hidden when the server or browser cannot do it', async () => {
    setUp();
    mockApi({ ...routes, 'GET /matches/demo/alerts': { publicKey: null } });
    show(view());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
