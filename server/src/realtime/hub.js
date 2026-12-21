import { WebSocket, WebSocketServer } from 'ws';
import { sinceSchema } from '../lib/schemas.js';

const RECENT_BALLS = 300; // about 12 minutes
const REPLAY_BATCH = 200;
// How far back a returning fan may have a ball whose commentary they missed.
const COMMENTARY_LOOKBACK = 15;

// Close codes. The browser client reconnects after any of them.
const GOING_AWAY = 1001;
const REPLAY_FAILED = 1011;
const MISSED_BALLS = 1012;

// Sends every ball of a match to every fan connected at /ws?matchId=<id>&since=<seq>.
export class Hub {
  #matches;
  #rooms = new Map();
  #wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
  #heartbeat;
  #maxBufferedBytes;

  constructor({ matches, heartbeatMs = 25_000, maxBufferedBytes = 1024 * 1024 }) {
    this.#matches = matches;
    this.#maxBufferedBytes = maxBufferedBytes;
    for (const [id, match] of matches) {
      const room = { match, clients: new Set(), recent: [], lastSeq: null };
      this.#rooms.set(id, room);
      match.on('ball', (ball) => this.#onBall(room, ball));
    }
    this.#heartbeat = setInterval(() => this.#dropDeadClients(), heartbeatMs);
  }

  attach(server) {
    server.on('upgrade', (req, socket, head) => this.#onUpgrade(req, socket, head));
  }

  // Sends any other message, such as chat, to everyone in a match.
  broadcast(matchId, message) {
    const data = JSON.stringify(message);
    for (const client of this.#rooms.get(matchId)?.clients ?? []) this.#send(client, data);
  }

  hasFans(matchId) {
    return this.#rooms.get(matchId).clients.size > 0;
  }

  // Commentary is written after its ball was sent, so it goes out as its own message.
  // The ball kept in memory gets it too, for fans who replay that ball later.
  sendCommentary(matchId, seq, commentary) {
    const item = this.#rooms.get(matchId).recent.find((ball) => ball.seq === seq);
    if (item) {
      item.ball = { ...item.ball, commentary };
      item.data = JSON.stringify(item.ball);
    }
    this.broadcast(matchId, commentaryMessage(matchId, seq, commentary));
  }

  close() {
    clearInterval(this.#heartbeat);
    for (const { clients } of this.#rooms.values()) {
      for (const { ws } of clients) ws.close(GOING_AWAY, 'Server restarting');
    }
  }

  #onUpgrade(req, socket, head) {
    // Without this, a connection reset during the handshake would crash the server.
    socket.on('error', () => socket.destroy());

    const url = URL.parse(req.url, 'http://localhost');
    if (url?.pathname !== '/ws') return reject(socket, '404 Not Found');
    const room = this.#rooms.get(url.searchParams.get('matchId'));
    if (!room) return reject(socket, '404 Not Found');

    let since = null;
    if (url.searchParams.has('since')) {
      const parsed = sinceSchema.safeParse(url.searchParams.get('since'));
      if (!parsed.success) return reject(socket, '400 Bad Request');
      since = parsed.data;
    }
    this.#wss.handleUpgrade(req, socket, head, (ws) => this.#join(room, ws, since));
  }

  #join(room, ws, since) {
    const client = { ws, alive: true, lastSent: since ?? room.match.seq, held: null };
    if (since !== null) this.#sendMissedCommentary(room, client, since);
    ws.on('pong', () => (client.alive = true));
    ws.on('error', () => ws.terminate());
    ws.on('close', () => room.clients.delete(client));

    // Join before replaying, so no ball can slip between the replay and the live feed.
    room.clients.add(client);

    if (client.lastSent >= room.match.seq) return this.#goLive(room, client);

    // Most reconnects are short. Serve them from memory, so that thousands of fans
    // returning together do not all query the database.
    const { recent } = room;
    if (recent.length && recent[0].seq <= client.lastSent + 1) {
      for (const ball of recent) this.#sendBall(client, ball);
      return this.#goLive(room, client);
    }
    this.#replayFromStore(room, client).catch((err) => {
      console.error(`Replay failed: ${err.message}`);
      ws.close(REPLAY_FAILED, 'Replay failed');
    });
  }

  // A fan can drop out between a ball and its commentary. The replay would not bring
  // that line, because they already have the ball.
  #sendMissedCommentary({ match, recent }, client, since) {
    for (const { seq, ball } of recent) {
      if (seq <= since && seq > since - COMMENTARY_LOOKBACK && ball.commentary) {
        this.#send(client, JSON.stringify(commentaryMessage(match.id, seq, ball.commentary)));
      }
    }
  }

  async #replayFromStore(room, client) {
    client.held = []; // live balls wait here until the missed ones are sent
    let sent = 0;
    for await (const ball of room.match.ballsSince(client.lastSent)) {
      if (client.ws.readyState !== WebSocket.OPEN) return;
      this.#sendBall(client, { seq: ball.seq, data: JSON.stringify(ball) }, { replay: true });
      // Go at the speed of the fan's network instead of piling a day of balls into memory.
      if (++sent % REPLAY_BATCH === 0) await flushed(client.ws);
    }
    // No await from here on, so no new ball can arrive while the held ones are sent.
    const { held } = client;
    client.held = null;
    for (const ball of held) this.#sendBall(client, ball);
    this.#goLive(room, client);
  }

  // Tells the fan that the missed balls are done and the rest is live.
  #goLive(room, client) {
    this.#send(client, JSON.stringify({ type: 'live', matchId: room.match.id, seq: room.match.seq }));
  }

  #onBall(room, ball) {
    const missed = room.lastSeq !== null && ball.seq !== room.lastSeq + 1;
    room.lastSeq = ball.seq;
    if (missed) {
      // This server lost track of some balls. Reconnecting makes each fan replay them.
      room.recent = [];
      for (const { ws } of room.clients) ws.close(MISSED_BALLS, 'Please reconnect');
      return;
    }

    // Turn the ball into text once, not once per fan.
    const packed = { seq: ball.seq, ball, data: JSON.stringify(ball) };
    room.recent.push(packed);
    if (room.recent.length > RECENT_BALLS) room.recent.shift();
    for (const client of room.clients) {
      if (client.held) client.held.push(packed);
      else this.#sendBall(client, packed);
    }
  }

  // The only place balls are sent. Skipping what was already sent is what stops duplicates.
  #sendBall(client, { seq, data }, options) {
    if (seq <= client.lastSent) return;
    client.lastSent = seq;
    this.#send(client, data, options);
  }

  #send({ ws }, data, { replay = false } = {}) {
    if (ws.readyState !== WebSocket.OPEN) return;
    // A fan this far behind would use up our memory. They reconnect and replay instead.
    if (!replay && ws.bufferedAmount > this.#maxBufferedBytes) return ws.terminate();
    ws.send(data, () => {}); // errors arrive through the "error" and "close" events
  }

  // A phone that loses signal does not say goodbye, so ask each one if it is there.
  #dropDeadClients() {
    for (const { clients } of this.#rooms.values()) {
      for (const client of clients) {
        if (!client.alive) {
          client.ws.terminate();
          continue;
        }
        client.alive = false;
        client.ws.ping(() => {});
      }
    }
  }
}

const commentaryMessage = (matchId, seq, commentary) => ({ type: 'commentary', matchId, seq, ...commentary });

function reject(socket, status) {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

// Resolves once everything sent so far has left for the network, or the fan has gone.
function flushed(ws) {
  return new Promise((resolve) => {
    ws.once('close', resolve);
    ws.ping('', false, () => {
      ws.off('close', resolve);
      resolve();
    });
  });
}
