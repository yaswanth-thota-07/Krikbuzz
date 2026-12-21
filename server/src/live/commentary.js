import { plainLine, writeLines } from '../ai/commentary.js';

const BALL_MS = 2500;
const MAX_WAITING = 12;
const PAUSE_AFTER_FAILURE_MS = 30_000;

// Writes a line for every ball, behind the live feed. It listens to balls that fans
// have already been sent, so nothing here can delay one.
export class Commentary {
  #match;
  #ai;
  #publish;
  #hasAudience;
  #batch;
  #maxWaitMs;
  #waiting = [];
  #timer = null;
  #writing = []; // the balls the AI is working on now
  #pausedUntil = 0;
  #work = Promise.resolve();

  // `publish(seq, commentary)` shows a line to fans. `batch` is how many balls share
  // one AI request.
  constructor({ match, ai, publish = () => {}, hasAudience = () => true, batch = 3 }) {
    this.#match = match;
    this.#ai = ai;
    this.#publish = publish;
    this.#hasAudience = hasAudience;
    this.#batch = batch;
    // Long enough for a full batch to arrive. After that, write with what there is.
    this.#maxWaitMs = batch * BALL_MS;
  }

  start() {
    this.#match.on('ball', (ball, { remote }) => {
      if (remote) return; // the server that bowled it writes the line, so the AI is asked once
      this.#waiting.push(ball);
      this.#next();
    });
  }

  // Gives every waiting ball a plain line. Used when the server stops.
  async stop() {
    this.#ai = null;
    this.#writePlain(this.#writing.splice(0));
    this.#next();
    await this.#work;
  }

  #next() {
    // No AI, nobody watching, or the AI is failing: do not spend requests.
    if (!this.#ai || !this.#hasAudience() || Date.now() < this.#pausedUntil) {
      this.#writePlain(this.#waiting.splice(0));
      return;
    }
    // If the AI is slower than the match, let the oldest balls go rather than lag behind.
    if (this.#waiting.length > MAX_WAITING) {
      this.#writePlain(this.#waiting.splice(0, this.#waiting.length - MAX_WAITING));
    }
    if (this.#writing.length || !this.#waiting.length) return;

    const age = Date.now() - this.#waiting[0].at;
    clearTimeout(this.#timer);
    if (this.#waiting.length >= this.#batch || age >= this.#maxWaitMs) {
      this.#write(this.#waiting.splice(0, this.#batch));
    } else {
      this.#timer = setTimeout(() => this.#next(), this.#maxWaitMs - age);
      this.#timer.unref?.();
    }
  }

  async #write(balls) {
    this.#writing = balls;
    let lines = new Map();
    try {
      lines = await writeLines(this.#ai, [...balls]);
    } catch (err) {
      console.error(`AI commentary failed, using plain lines for a while: ${err.message}`);
      this.#pausedUntil = Date.now() + PAUSE_AFTER_FAILURE_MS;
    }
    // Empty if the server is stopping and has already given these balls a plain line.
    for (const ball of this.#writing.splice(0)) {
      const text = lines.get(ball.seq);
      this.#save(ball.seq, text ? { text, source: 'ai' } : { text: plainLine(ball), source: 'plain' });
    }
    this.#next();
  }

  #writePlain(balls) {
    for (const ball of balls) this.#save(ball.seq, { text: plainLine(ball), source: 'plain' });
  }

  #save(seq, commentary) {
    this.#publish(seq, commentary);
    const saved = this.#match
      .saveCommentary(seq, commentary)
      .catch((err) => console.error(`Commentary for ball ${seq} not saved: ${err.message}`));
    this.#work = Promise.all([this.#work, saved]);
  }
}
