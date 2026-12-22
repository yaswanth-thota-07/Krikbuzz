import { nextOver, overOutcome, runForPrediction } from '../engine/predictions.js';
import { HttpError } from '../middleware/errors.js';

const LEADERBOARD_SIZE = 50;

// Takes predictions for one match, scores them after each over and keeps the leaderboard.
export class Predictions {
  #match;
  #store;
  #broadcast;
  #work = Promise.resolve();
  #board = { runId: 0, leaderboard: [] };
  version = 0; // changes whenever the leaderboard does

  constructor({ match, store, broadcast = () => {} }) {
    this.#match = match;
    this.#store = store;
    this.#broadcast = broadcast;
  }

  // Also scores anything left waiting if the server stopped at a bad moment.
  async start() {
    this.#match.on('ball', (ball) => {
      if (ball.overComplete || ball.inningsComplete) this.#settleSoon();
    });
    this.#settleSoon();
    await this.idle();
  }

  // Resolves when all scoring asked for so far is done.
  idle() {
    return this.#work;
  }

  async predict(user, { innings, over, bucket }) {
    // Checked against the match in memory with no waiting in between, so the lock
    // takes effect on the exact ball that starts the over.
    const runId = runForPrediction(this.#match.match, { innings, over });
    if (runId === null) throw new HttpError(409, 'This over has already started');

    const prediction = { runId, innings, over, bucket };
    if (!(await this.#store.add({ ...prediction, userId: user.id, name: user.name }))) {
      throw new HttpError(409, 'You have already predicted this over');
    }
    return { ...prediction, status: 'pending', runs: null, points: 0 };
  }

  async ofUser(userId) {
    const next = nextOver(this.#match.match);
    const runId = next?.runId ?? this.#match.match.runId;
    return { runId, next, predictions: await this.#store.ofUser(userId, runId) };
  }

  // Read from memory: every fan asks for this and it changes only once an over.
  leaderboard() {
    const { runId, result } = this.#match.match;
    const final = this.#board.runId < runId || Boolean(result);
    return { ...this.#board, final };
  }

  #settleSoon() {
    this.#work = this.#work
      .then(() => this.#settle())
      // Nothing is lost: whatever is still pending is tried again after the next over.
      .catch((err) => console.error(`Predictions not scored yet: ${err.message}`));
  }

  async #settle() {
    for (const over of await this.#store.pendingOvers()) {
      const card = await this.#match.cardOfRun(over.runId);
      if (card) {
        const { status, runs } = overOutcome(card, over);
        if (status === 'scored') await this.#store.score(over, runs);
        if (status === 'void') await this.#store.cancel(over);
      } else if (over.runId < this.#match.match.runId - 1) {
        // That match was abandoned, so its overs will never have a result. The run just
        // before this one is left alone, because its scorecard may still be saving.
        await this.#store.cancel(over);
      }
    }
    await this.#refreshBoard();
    this.#broadcast({ type: 'leaderboard', ...this.leaderboard() });
  }

  // A new match keeps showing the last one's final table until someone scores.
  async #refreshBoard() {
    const { runId } = this.#match.match;
    for (const id of [runId, runId - 1]) {
      const totals = await this.#store.totals(id, LEADERBOARD_SIZE);
      if (totals.length) {
        this.#board = { runId: id, leaderboard: withRanks(totals) };
        this.version += 1;
        return;
      }
    }
    this.#board = { runId, leaderboard: [] };
    this.version += 1;
  }
}

// Fans level on points and correct answers share a rank: 1, 2, 2, 4.
function withRanks(totals) {
  let rank = 0;
  return totals.map((row, i) => {
    const above = totals[i - 1];
    if (!above || above.points !== row.points || above.correct !== row.correct) rank = i + 1;
    return { rank, ...row };
  });
}
