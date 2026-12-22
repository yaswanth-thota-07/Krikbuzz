const FIRST_RETRY_MS = 500;
const MAX_RETRY_MS = 15_000;
// The server closes every connection at once when it restarts (1001) or lost track of
// the match (1012). Coming back over a few seconds, instead of all in the same instant,
// keeps a big crowd from knocking it over again.
const EVERYONE_AT_ONCE = new Set([1001, 1012]);
const SPREAD_MS = 5000;
const NETWORK_BACK_MS = 2000;
// A ball comes every 2.5 s, so this much silence means that the connection is dead,
// even if the browser has not noticed. Common on phones that change networks.
const SILENCE_MS = 10_000;

const defaultUrl = () => `${window.location.origin.replace(/^http/, 'ws')}/ws`;

// Follows a match and reconnects by itself. After a drop it sends the seq of the last
// ball it saw, and the server replies with every missed ball first.
//   onMessage(message)  each ball once and in order, plus other message types
//   onStatus(status)    "connecting", "live" or "reconnecting"
// Returns a function that stops following.
export function followMatch({ matchId, since = null, onMessage, onStatus = () => {}, url = defaultUrl() }) {
  let lastSeq = since;
  let attempt = 0;
  let socket = null;
  let retryTimer = null;
  let silenceTimer = null;

  function connect() {
    clearTimeout(retryTimer);
    const query = new URLSearchParams({ matchId });
    if (lastSeq !== null) query.set('since', lastSeq);
    const ws = new WebSocket(`${url}?${query}`);
    socket = ws;
    watchForSilence(ws);

    // Each handler ignores a socket that has already been replaced.
    ws.onmessage = (event) => {
      if (socket !== ws) return;
      watchForSilence(ws);
      receive(JSON.parse(event.data));
    };
    ws.onclose = (event) => lost(ws, event?.code);
  }

  function receive(message) {
    if (message.type === 'ball') {
      if (lastSeq !== null && message.seq <= lastSeq) return;
      lastSeq = message.seq;
    } else if (message.type === 'live') {
      attempt = 0;
      lastSeq ??= message.seq;
      onStatus('live');
    }
    onMessage(message);
  }

  function watchForSilence(ws) {
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(() => lost(ws), SILENCE_MS);
  }

  function lost(ws, code) {
    if (socket !== ws) return;
    socket = null;
    clearTimeout(silenceTimer);
    ws.close();
    onStatus('reconnecting');
    // Wait longer each time, by a random amount, so that fans do not all return at once.
    const longest = Math.min(FIRST_RETRY_MS * 2 ** attempt, MAX_RETRY_MS);
    const wait = EVERYONE_AT_ONCE.has(code) && attempt === 0 ? Math.random() * SPREAD_MS : longest * (0.5 + Math.random() / 2);
    attempt += 1;
    retryTimer = setTimeout(connect, wait);
  }

  // Do not wait for the timer once the phone knows that it has signal again.
  // Phones on one stadium network come back together, so they wait up to 2 s.
  function onOnline() {
    if (socket) return;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      if (!socket) connect();
    }, Math.random() * NETWORK_BACK_MS);
  }

  window.addEventListener('online', onOnline);
  onStatus('connecting');
  connect();

  return function stop() {
    window.removeEventListener('online', onOnline);
    clearTimeout(retryTimer);
    clearTimeout(silenceTimer);
    const ws = socket;
    socket = null;
    ws?.close();
  };
}
