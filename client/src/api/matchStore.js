import { applyBall, newMatch } from '@engine/scorecard.js';
import { api } from './http.js';
import { followMatch } from './matchSocket.js';
import { readSaved, writeSaved } from './savedMatch.js';

const FEED_BALLS = 60;
const CHAT_MESSAGES = 200;
const RELOAD_MS = 3000;
const SAVE_MS = 5000;

export const EMPTY = {
  status: 'loading', // "loading", "ready" or "error"
  error: null,
  connection: 'connecting', // "connecting", "live", "reconnecting" or "offline"
  savedAt: null, // when the match on screen was saved, if it was opened offline
  seq: 0,
  match: null, // the engine's match state
  balls: [], // newest first
  lines: {}, // commentary by seq, for lines that arrive apart from their ball
  lastResult: null,
  leaderboard: null,
  summaries: [], // innings summaries, newest first
  chat: null, // null until it has loaded
  chatError: null,
  outOfStep: false, // a ball did not fit, so the match must be loaded again
};

// Adds one server message to the state. Pure, so that it is easy to test.
export function receive(state, message) {
  switch (message.type) {
    case 'ball': {
      if (message.seq <= state.seq) return state;
      try {
        if (message.seq !== state.seq + 1) throw new Error('missing ball');
        const before = message.runId === state.match.runId ? state.match : newMatch(message.runId);
        return {
          ...state,
          seq: message.seq,
          match: applyBall(before, message),
          balls: [message, ...state.balls].slice(0, FEED_BALLS),
          lastResult: message.result ? { runId: message.runId, ...message.result } : state.lastResult,
        };
      } catch {
        return { ...state, outOfStep: true };
      }
    }
    case 'commentary': {
      const oldest = state.seq - FEED_BALLS;
      const kept = Object.entries(state.lines).filter(([seq]) => Number(seq) > oldest);
      const { seq, text, source } = message;
      return { ...state, lines: { ...Object.fromEntries(kept), [seq]: { text, source } } };
    }
    case 'leaderboard':
      return { ...state, leaderboard: message };
    case 'summary':
      return { ...state, summaries: mergeSummaries(state.summaries, [message]) };
    case 'chat':
      return { ...state, chat: mergeChat(state.chat ?? [], [message]) };
    default:
      return state;
  }
}

const summaryKey = ({ runId, innings }) => `${runId}-${innings}`;

function mergeSummaries(current, incoming) {
  const byKey = new Map([...current, ...incoming].map((summary) => [summaryKey(summary), summary]));
  return [...byKey.values()].sort((a, b) => b.runId - a.runId || b.innings - a.innings).slice(0, 4);
}

export function mergeChat(current, incoming) {
  const byId = new Map([...current, ...incoming].map((message) => [message.id, message]));
  return [...byId.values()].sort((a, b) => a.at.localeCompare(b.at)).slice(-CHAT_MESSAGES);
}

// Loads a match, then keeps it up to date. Works with React's useSyncExternalStore.
export function createMatchStore(matchId) {
  let state = EMPTY;
  const listeners = new Set();
  let stopFollowing = () => {};
  let running = 0; // grows on every start and stop, so that old replies are ignored
  let inbox = [];
  let inboxTimer = null;
  let reloadTimer = null;
  let saveTimer = null;

  function set(next) {
    if (next === state) return;
    state = next;
    if (state.status === 'ready' && !state.savedAt) saveTimer ??= setTimeout(save, SAVE_MS);
    listeners.forEach((listener) => listener());
  }

  // Keeps a copy on the phone, so that the scorecard can be opened without a network.
  function save() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (state.status === 'ready' && !state.savedAt) writeSaved(matchId, state);
  }

  // A long replay brings hundreds of balls at once. Draw them together, not one by one.
  function onMessage(message) {
    inbox.push(message);
    inboxTimer ??= setTimeout(() => {
      inboxTimer = null;
      set(inbox.splice(0).reduce(receive, state));
      if (state.outOfStep) {
        stopFollowing();
        reloadTimer = setTimeout(start, RELOAD_MS);
      }
    }, 20);
  }

  async function loadChat(run) {
    try {
      const { messages } = await api(`/matches/${matchId}/chat`);
      if (run === running) set({ ...state, chat: mergeChat(state.chat ?? [], messages), chatError: null });
    } catch (err) {
      if (run === running) set({ ...state, chatError: err.message });
    }
  }

  // Extra to the match, so a failure is not worth an error on the screen.
  async function loadSummaries(run) {
    const loaded = await api(`/matches/${matchId}/summaries`).catch(() => null);
    if (loaded && run === running) {
      set({ ...state, summaries: mergeSummaries(state.summaries, loaded.summaries) });
    }
  }

  async function start() {
    halt();
    const run = running;
    if (state.status === 'error') set({ ...state, status: 'loading', error: null });
    try {
      const { match } = await api(`/matches/${matchId}`);
      const [{ balls }, leaderboard] = await Promise.all([
        api(`/matches/${matchId}/balls?since=${Math.max(0, match.seq - 36)}`),
        api(`/matches/${matchId}/leaderboard`),
      ]);
      if (run !== running) return;
      set({
        ...state,
        status: 'ready',
        seq: match.seq,
        match: match.state,
        balls: balls.filter((ball) => ball.seq <= match.seq).reverse(),
        lastResult: match.lastResult,
        leaderboard,
        savedAt: null,
        outOfStep: false,
      });
      stopFollowing = followMatch({
        matchId,
        since: match.seq,
        onMessage,
        onStatus: (connection) => {
          set({ ...state, connection });
          // The socket replays only balls, so fetch the rest after every connect.
          if (connection === 'live') {
            loadChat(run);
            loadSummaries(run);
          }
        },
      });
    } catch (err) {
      if (run !== running) return;
      // With a match already on screen, keep showing it and try again quietly.
      const saved = state.status === 'ready' ? null : readSaved(matchId);
      if (saved) set({ ...state, ...saved, status: 'ready', connection: 'offline' });
      if (state.savedAt) set({ ...state, chatError: err.message });
      if (state.status === 'ready') reloadTimer = setTimeout(start, RELOAD_MS);
      else set({ ...state, status: 'error', error: err.message });
    }
  }

  function halt() {
    running += 1;
    save();
    stopFollowing();
    stopFollowing = () => {};
    clearTimeout(inboxTimer);
    clearTimeout(reloadTimer);
    inboxTimer = null;
    inbox = [];
  }

  // Phones may close a hidden page without warning, so save when it is hidden.
  const onHide = () => document.visibilityState === 'hidden' && save();
  const onOnline = () => state.connection === 'offline' && start();

  return {
    // Starts, and keeps up with the page being hidden and the network returning.
    open() {
      document.addEventListener('visibilitychange', onHide);
      window.addEventListener('online', onOnline);
      start();
    },
    close() {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('online', onOnline);
      halt();
    },
    start,
    stop: halt,
    reloadChat: () => loadChat(running),
    addChat: (message) => set(receive(state, message)),
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
