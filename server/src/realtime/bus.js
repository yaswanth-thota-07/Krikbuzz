// Passes messages between servers through Redis, so that fans on one see what happens
// on the other. Redis is a shortcut, not a source of truth: everything that matters is
// in MongoDB, and one server works on its own if Redis is missing or down.
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { createClient } from 'redis';

const TIMEOUT_MS = 500;

// Counts and records in one step inside Redis, with Redis's own clock, so that two
// servers cannot both give away the last place.
const TAKE_PLACE = `
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local window = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) < tonumber(ARGV[1]) then
  redis.call('ZADD', KEYS[1], now, ARGV[3])
  redis.call('PEXPIRE', KEYS[1], window)
  return 0
end
return tonumber(redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')[2]) + window - now
`;

// `on(type, handler)` hears messages from other servers, never this server's own.
export class RedisBus extends EventEmitter {
  #id = randomUUID();
  #channel;
  #commands;
  #subscriber;
  #lastError = null;

  constructor({ url, channel }) {
    super();
    this.#channel = `krikbuzz:${channel}`;
    // Without the offline queue a command fails at once while Redis is down. Waiting
    // would hold up chat, and send old news later.
    const options = { url, disableOfflineQueue: true, socket: { reconnectStrategy: (n) => Math.min(100 * 2 ** n, 5000) } };
    this.#commands = createClient(options);
    // Redis does not let a connection that listens do anything else.
    this.#subscriber = createClient({ ...options, disableOfflineQueue: false });
    for (const client of [this.#commands, this.#subscriber]) {
      client.on('error', (err) => this.#report(err));
    }
    this.#commands.on('ready', () => {
      console.log('Redis connected');
      this.#lastError = null;
    });
  }

  // Does not wait for Redis: the client keeps trying by itself.
  start() {
    this.#commands.connect().catch((err) => this.#report(err));
    this.#subscriber
      .connect()
      .then(() => this.#subscriber.subscribe(this.#channel, (text) => this.#receive(text)))
      .catch((err) => this.#report(err));
  }

  stop() {
    for (const client of [this.#commands, this.#subscriber]) if (client.isOpen) client.destroy();
  }

  publish(type, data) {
    if (!this.#commands.isReady) return;
    this.#commands
      .publish(this.#channel, JSON.stringify({ from: this.#id, type, data }))
      .catch((err) => this.#report(err));
  }

  #receive(text) {
    const { from, type, data } = JSON.parse(text);
    if (from !== this.#id) this.emit(type, data);
  }

  // Takes one of `limit` places in the last `windowMs`, shared by all servers. Returns
  // 0, or the ms to wait. Throws if Redis cannot answer quickly.
  async takePlace(key, { limit, windowMs }) {
    const reply = this.#commands.eval(TAKE_PLACE, {
      keys: [`krikbuzz:limit:${key}`],
      arguments: [String(limit), String(windowMs), randomUUID()],
    });
    let timer;
    const late = new Promise((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Redis is too slow')), TIMEOUT_MS);
    });
    return Promise.race([reply, late]).finally(() => clearTimeout(timer));
  }

  // While Redis is down the client reports the same error again and again.
  #report(err) {
    const message = err.message || err.code || 'unknown error';
    if (message === this.#lastError) return;
    this.#lastError = message;
    console.error(`Redis problem, this server continues alone: ${message}`);
  }
}
