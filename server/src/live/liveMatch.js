import { EventEmitter } from 'node:events';
import { nextDelivery } from '../engine/delivery.js';
import {
  applyBall,
  ballLabel,
  isLegal,
  newMatch,
  scorecardOf,
  scoreOf,
} from '../engine/scorecard.js';
import { TEAMS } from '../engine/teams.js';

const RETRY_MS = 500;

// Runs one match forever: bowls a ball, stores it, then announces it with a
// "ball" event. The current scorecard is kept in memory, so reading it is free.
export class LiveMatch extends EventEmitter {
  #store;
  #rng;
  #intervalMs;
  #queue = Promise.resolve();
  #timer = null;
  #running = false;

  constructor({ id, name, store, rng = Math.random, intervalMs = 2500 }) {
    super();
    Object.assign(this, { id, name, seq: 0, lastResult: null, match: newMatch(1) });
    this.#store = store;
    this.#rng = rng;
    this.#intervalMs = intervalMs;
  }

  // Rebuilds the match from its stored balls, so a restart carries on mid-over.
  async load() {
    const { seq, runId } = await this.#store.loadProgress();
    this.seq = seq;
    this.match = await this.#rebuild(Math.max(runId, 1));
    this.lastResult = await this.#store.lastResult();
    // In case the server stopped between the last ball and saving the result.
    if (this.match.result) await this.#finishRun();
  }

  async #rebuild(runId) {
    let match = newMatch(runId);
    let last = null;
    try {
      for await (const ball of this.#store.ballsOfRun(runId)) {
        match = applyBall(match, ball);
        last = ball;
      }
      const same = !last || hasScore(match, last);
      const lost = !last && this.seq > 0;
      if (same && !lost) return match;
    } catch (err) {
      console.error(`Match ${this.id}: could not rebuild run ${runId}: ${err.message}`);
    }
    // Some of its balls have expired. Start a fresh match and keep counting seq up.
    console.warn(`Match ${this.id}: run ${runId} is incomplete, starting run ${runId + 1}`);
    return newMatch(runId + 1);
  }

  start() {
    if (this.#running) return;
    this.#running = true;
    this.#tick();
  }

  async stop() {
    this.#running = false;
    clearTimeout(this.#timer);
    await this.#queue;
  }

  async #tick() {
    const startedAt = Date.now();
    let interval = this.#intervalMs;
    try {
      await this.bowl();
    } catch (err) {
      console.error(`Match ${this.id}: ball failed, retrying: ${err.message}`);
      interval = RETRY_MS;
    }
    if (!this.#running) return;
    // Subtract the time the save took, so balls stay evenly spaced.
    this.#timer = setTimeout(() => this.#tick(), Math.max(0, interval - (Date.now() - startedAt)));
  }

  // Bowls one ball. Calls wait their turn, so the timer and an admin never collide.
  // Returns null if another server had already stored that ball.
  bowl(outcome) {
    const result = this.#queue.then(() => this.#bowlNow(outcome));
    this.#queue = result.catch(() => {});
    return result;
  }

  async #bowlNow(outcome) {
    const before = this.match.result ? newMatch(this.match.runId + 1) : this.match;
    const facts = nextDelivery(before, this.#rng, outcome);
    const after = applyBall(before, facts);
    const ball = this.#describe(facts, after);

    // Save first, announce second: a fan never sees a ball that replay cannot return.
    if (!(await this.#store.saveBall(ball))) {
      await this.#catchUp();
      return null;
    }
    this.#accept(ball, after);
    return ball;
  }

  // Another server is running this match, as happens briefly during a deploy.
  // Follow its balls instead of bowling our own.
  async #catchUp() {
    try {
      for await (const ball of this.#store.ballsSince(this.seq)) {
        const before = ball.runId === this.match.runId ? this.match : newMatch(ball.runId);
        this.#accept(ball, applyBall(before, ball));
      }
    } catch (err) {
      console.error(`Match ${this.id}: could not follow, reloading: ${err.message}`);
      await this.load();
    }
  }

  #accept(ball, after) {
    this.match = after;
    this.seq = ball.seq;
    this.emit('ball', ball);

    // Bookkeeping that must not hold up the next ball.
    this.#store
      .saveProgress({ seq: ball.seq, runId: ball.runId })
      .catch((err) => console.error(`Match ${this.id}: progress not saved: ${err.message}`));
    if (after.result) {
      this.#finishRun().catch((err) =>
        console.error(`Match ${this.id}: result not saved: ${err.message}`),
      );
    }
  }

  async #finishRun() {
    this.lastResult = { runId: this.match.runId, ...this.match.result };
    await this.#store.saveRun(scorecardOf(this.match));
  }

  #describe(facts, after) {
    const innings = after.innings[facts.innings - 1];
    return {
      type: 'ball',
      matchId: this.id,
      seq: this.seq + 1,
      runId: after.runId,
      ...facts,
      battingTeam: TEAMS[innings.battingTeam].name,
      runs: facts.runsBat + facts.extras,
      legal: isLegal(facts),
      label: ballLabel(facts),
      score: scoreOf(innings),
      commentary: null,
      overComplete: innings.over.complete,
      inningsComplete: innings.complete,
      result: after.result,
      at: new Date(),
    };
  }

  // The scorecard of the current run or an earlier one. Null if it was never saved.
  async cardOfRun(runId) {
    return runId === this.match.runId ? scorecardOf(this.match) : this.#store.run(runId);
  }

  // Every ball of the current run.
  runBalls() {
    return this.#store.ballsOfRun(this.match.runId);
  }

  saveCommentary(seq, commentary) {
    return this.#store.saveCommentary(seq, commentary);
  }

  ballsSince(seq) {
    return this.#store.ballsSince(seq);
  }

  summary() {
    const innings = this.match.innings.at(-1);
    return {
      id: this.id,
      name: this.name,
      status: 'live',
      seq: this.seq,
      runId: this.match.runId,
      teams: TEAMS.map(({ name, short }) => ({ name, short })),
      innings: innings.number,
      battingTeam: TEAMS[innings.battingTeam].name,
      score: scoreOf(innings),
      lastResult: this.lastResult,
    };
  }

  scorecard() {
    // `state` lets the web client add each new ball itself with the same scoring code.
    return { ...this.summary(), scorecard: scorecardOf(this.match), state: this.match };
  }
}

// Does the rebuilt match agree with the score stored on its latest ball?
function hasScore(match, ball) {
  const innings = match.innings[ball.innings - 1];
  return ['runs', 'wickets', 'balls'].every((field) => innings[field] === ball.score[field]);
}
