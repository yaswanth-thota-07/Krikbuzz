// Puts together everything that runs one match. index.js gives it MongoDB, Gemini and
// Redis; tests give it in-memory parts and can run two of them side by side.
import { createServer } from 'node:http';
import { createAiGate } from './ai/gate.js';
import { createModerator } from './ai/moderation.js';
import { createApp } from './app.js';
import { Alerts } from './live/alerts.js';
import { Ask } from './live/ask.js';
import { Chat } from './live/chat.js';
import { Commentary } from './live/commentary.js';
import { LiveMatch } from './live/liveMatch.js';
import { Predictions } from './live/predictions.js';
import { Summaries } from './live/summaries.js';
import { Hub } from './realtime/hub.js';

const REPORT_FANS_MS = 5000;
// AI requests that chat and questions may have waiting at once. Fans beyond that get the
// simple form straight away.
const AI_AT_ONCE = 8;
// Connections the system may hold waiting while the server is busy. When a crowd arrives
// all at once, a short queue turns fans away.
const BACKLOG = 4096;

export async function createMatchCentre({
  id,
  name,
  matchStore,
  predictionStore,
  chatStore,
  summaryStore,
  alertStore,
  push = null, // { send, publicKey }, or null if notifications are not set up
  ai = null,
  bus = null, // null when there is only one server
  commentaryBatch = 3,
}) {
  const match = new LiveMatch({ id, name, store: matchStore });
  await match.load();

  const hub = new Hub({ matches: new Map([[id, match]]) });
  // For news that starts on this server: tell its own fans and the other servers.
  const broadcastEverywhere = (message) => {
    hub.broadcast(id, message);
    bus?.publish('broadcast', message);
  };

  // Every server scores and announces to its own fans. Scoring twice is harmless.
  const predictions = new Predictions({
    match,
    store: predictionStore,
    broadcast: (message) => hub.broadcast(id, message),
  });

  const chat = new Chat({
    matchId: id,
    store: chatStore,
    moderator: createModerator(createAiGate(ai, AI_AT_ONCE)),
    broadcast: broadcastEverywhere,
    sharedLimit: bus && ((key, rule) => bus.takePlace(key, rule)),
  });

  let othersSawFansAt = 0;
  // The fans may all be on the other server.
  const hasAudience = () => hub.hasFans(id) || Date.now() - othersSawFansAt < 3 * REPORT_FANS_MS;
  const commentary = new Commentary({
    match,
    ai,
    batch: commentaryBatch,
    hasAudience,
    publish: (seq, line) => {
      hub.sendCommentary(id, seq, line);
      bus?.publish('commentary', { seq, line });
    },
  });

  const summaries = new Summaries({ match, store: summaryStore, ai, hasAudience, broadcast: broadcastEverywhere });

  const alerts = new Alerts({ match, store: alertStore, ...push });

  if (bus) {
    match.on('ball', (ball, { remote }) => {
      if (!remote) bus.publish('ball', ball);
    });
    bus.on('ball', (ball) => match.receive(ball));
    bus.on('commentary', ({ seq, line }) => {
      match.rememberCommentary(seq, line);
      hub.sendCommentary(id, seq, line);
    });
    bus.on('broadcast', (message) => {
      if (message.type === 'chat') chat.remember(message);
      if (message.type === 'summary') summaries.remember(message);
      hub.broadcast(id, message);
    });
    bus.on('fans', () => (othersSawFansAt = Date.now()));
  }
  const reportFans = setInterval(() => {
    if (hub.hasFans(id)) bus?.publish('fans', {});
  }, REPORT_FANS_MS);

  const app = createApp({
    matches: new Map([[id, match]]),
    predictions: new Map([[id, predictions]]),
    chats: new Map([[id, chat]]),
    asks: new Map([[id, new Ask({ match, ai: createAiGate(ai, AI_AT_ONCE) })]]),
    summaries: new Map([[id, summaries]]),
    alerts: new Map([[id, alerts]]),
  });
  // The API, the web client and the WebSocket hub share one port.
  const server = createServer(app);
  hub.attach(server);

  return {
    match,
    server,

    async start(port) {
      await predictions.start();
      commentary.start();
      await summaries.start();
      alerts.start();
      bus?.start();
      await new Promise((resolve) => server.listen({ port, backlog: BACKLOG }, resolve));
      match.start();
    },

    async stop() {
      clearInterval(reportFans);
      await match.stop();
      await Promise.all([predictions.idle(), commentary.stop(), summaries.stop(), alerts.idle()]);
      hub.close();
      await new Promise((resolve) => server.close(resolve));
      bus?.stop();
    },
  };
}
