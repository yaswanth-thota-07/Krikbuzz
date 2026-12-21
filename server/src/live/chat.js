import { createRateLimiter } from '../lib/rateLimiter.js';
import { HttpError } from '../middleware/errors.js';

const RECENT_MESSAGES = 50;
const RULE = { limit: 5, windowMs: 10_000 };

// The chat of one match.
export class Chat {
  #matchId;
  #store;
  #isAllowed;
  #broadcast;
  #takeLocally = createRateLimiter(RULE);
  #sharedLimit;

  // `sharedLimit(key, rule)` counts across servers. Without it, this server counts alone.
  constructor({ matchId, store, moderator, broadcast = () => {}, sharedLimit = null }) {
    this.#matchId = matchId;
    this.#store = store;
    this.#isAllowed = moderator;
    this.#broadcast = broadcast;
    this.#sharedLimit = sharedLimit;
  }

  async #take(userId) {
    if (!this.#sharedLimit) return this.#takeLocally(userId);
    try {
      const wait = await this.#sharedLimit(`chat:${userId}`, RULE);
      // Count here as well, so that the limit still holds if Redis goes down next.
      if (wait === 0) this.#takeLocally(userId);
      return wait;
    } catch {
      return this.#takeLocally(userId);
    }
  }

  async post(user, text) {
    // The limit comes first and blocked messages count too, so nobody can use abuse to
    // run up the AI bill.
    const wait = await this.#take(user.id);
    if (wait > 0) {
      const seconds = Math.ceil(wait / 1000);
      throw new HttpError(429, `Too many messages. Try again in ${seconds} s`, { 'Retry-After': seconds });
    }
    // Nobody sees a message until it has been checked and saved.
    if (!(await this.#isAllowed(text))) {
      throw new HttpError(422, 'Message blocked. Please keep the chat friendly');
    }
    const message = { userId: user.id, name: user.name, text, at: new Date() };
    const id = await this.#store.add(message);
    const sent = this.#toMessage({ id, ...message });
    this.#broadcast(sent);
    return sent;
  }

  async recent() {
    return (await this.#store.recent(RECENT_MESSAGES)).map((message) => this.#toMessage(message));
  }

  #toMessage(message) {
    return { type: 'chat', matchId: this.#matchId, ...message };
  }
}
