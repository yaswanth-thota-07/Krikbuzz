import { createRateLimiter } from '../lib/rateLimiter.js';
import { HttpError } from '../middleware/errors.js';

const RECENT_MESSAGES = 50;
const PER_FAN = { limit: 5, windowMs: 10_000 };
// Every message goes to every fan, so with a huge crowd the total has to be capped too.
const PER_MATCH = { limit: 20, windowMs: 1000 };

// The chat of one match. The latest messages are kept in memory, because every fan who
// opens the app asks for them.
export class Chat {
  #matchId;
  #store;
  #isAllowed;
  #broadcast;
  #sharedLimit;
  #local = { fan: createRateLimiter(PER_FAN), match: createRateLimiter(PER_MATCH) };
  #messages = null; // null until loaded
  #loading = null;
  version = 0; // changes whenever the latest messages do

  // `sharedLimit(key, rule)` counts across servers. Without it, this server counts alone.
  constructor({ matchId, store, moderator, broadcast = () => {}, sharedLimit = null }) {
    this.#matchId = matchId;
    this.#store = store;
    this.#isAllowed = moderator;
    this.#broadcast = broadcast;
    this.#sharedLimit = sharedLimit;
  }

  async #take(kind, key, rule) {
    const takeHere = () => this.#local[kind](key);
    if (!this.#sharedLimit) return takeHere();
    try {
      const wait = await this.#sharedLimit(`chat:${key}`, rule);
      // Count here as well, so that the limit still holds if Redis goes down next.
      if (wait === 0) takeHere();
      return wait;
    } catch {
      return takeHere();
    }
  }

  async post(user, text) {
    // The limits come first and blocked messages count too, so nobody can use abuse to
    // run up the AI bill.
    const wait = await this.#take('fan', user.id, PER_FAN);
    if (wait > 0) {
      const seconds = Math.ceil(wait / 1000);
      throw new HttpError(429, `Too many messages. Try again in ${seconds} s`, { 'Retry-After': seconds });
    }
    if ((await this.#take('match', 'all', PER_MATCH)) > 0) {
      throw new HttpError(429, 'The chat is very busy. Try again in a moment', { 'Retry-After': 1 });
    }
    // Nobody sees a message until it has been checked and saved.
    if (!(await this.#isAllowed(text))) {
      throw new HttpError(422, 'Message blocked. Please keep the chat friendly');
    }
    const message = { userId: user.id, name: user.name, text, at: new Date() };
    const id = await this.#store.add(message);
    const sent = this.#toMessage({ id, ...message });
    this.remember(sent);
    this.#broadcast(sent);
    return sent;
  }

  // A message posted here or on another server.
  remember(message) {
    if (!this.#messages || this.#messages.some((m) => m.id === message.id)) return;
    this.#messages = [...this.#messages, message].slice(-RECENT_MESSAGES);
    this.version += 1;
  }

  async recent() {
    return (await this.view()).messages;
  }

  // The latest messages with their version, read together so that they always match.
  async view() {
    if (!this.#messages) {
      this.#loading ??= this.#store.recent(RECENT_MESSAGES).then(
        (rows) => {
          this.#messages = rows.map((row) => this.#toMessage(row));
          this.version += 1;
        },
        (err) => {
          this.#loading = null; // try again next time
          throw err;
        },
      );
      await this.#loading;
    }
    return { version: this.version, messages: this.#messages };
  }

  #toMessage(message) {
    return { type: 'chat', matchId: this.#matchId, ...message };
  }
}
