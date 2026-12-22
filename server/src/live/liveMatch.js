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
import { createLimit } from '../lib/limit.js';

const RETRY_MS = 500;
// Reading old balls is the heaviest thing a fan can ask the database for.
const DATABASE_READS = 8;

async function* each(list) {
  for (const item of list) yield item;
}
// How much later than the other server this one bowls if it hears nothing. Long enough to
// stay out of its way, short enough to keep the gap between balls under 3 seconds.
const STANDBY_MS = 300;

// Runs one match forever: bowls a ball, stores it, then announces it with a
// "ball" event. Several servers can run the same match: whoever saves a ball first has
// bowled it, and the others follow. The current scorecard is kept in memory, so reading it is free.
export class LiveMatch extends EventEmitter {
  #store;
  #rng;
  #intervalMs;
  #queue = Promise.resolve();
  #timer = null;
  #running = false;
  #lastBallAt = null;
  // Kept in memory: the latest balls, for fans who reconnect or open the app, and the
  // balls of the current match, for questions and summaries.
  #keep;
  #recent = [];
  #runBalls = { runId: null, balls: [] };
  #reads = createLimit(DATABASE_READS);
  version = 0; // changes with every ball and every line of commentary

  // `keep` is how many of the latest balls stay in memory, about 12 minutes by default.
  constructor({ id, name, store, rng = Math.random, intervalMs = 2500, keep = 300 }) {
    super();
    Object.assign(this, { id, name, seq: 0, lastResult: null, match: newMatch(1) });
    this.#store = store;
    this.#rng = rng;
    this.#intervalMs = intervalMs;
    this.#keep = keep;
  }

  // Rebuilds the match from its stored balls, so a restart carries on mid-over.
  async load() {
    const { seq, runId } = await this.#store.loadProgress();
    this.seq = seq;
    this.#lastBallAt = null;
    this.#recent = [];
    if (this.#keep) for await (const ball of this.#store.ballsSince(Math.max(0, seq - this.#keep))) this.#recent.push(ball);
    this.match = await this.#rebuild(Math.max(runId, 1));
    this.lastResult = await this.#store.lastResult();
    // In case the server stopped between the last ball and saving the result.
    if (this.match.result) await this.#finishRun();
  }

  async #rebuild(runId) {
    let match = newMatch(runId);
    let last = null;
    const balls = [];
    try {
      for await (const ball of this.#store.ballsOfRun(runId)) {
        match = applyBall(match, ball);
        last = ball;
        balls.push(ball);
      }
      this.#lastBallAt = last && Number(last.at);
      const same = !last || hasScore(match, last);
      const lost = !last && this.seq > 0;
      if (same && !lost) {
        this.#runBalls = { runId, balls };
        return match;
      }
    } catch (err) {
      console.error(`Match ${this.id}: could not rebuild run ${runId}: ${err.message}`);
    }
    // Some of its balls have expired. Start a fresh match and keep counting seq up.
    console.warn(`Match ${this.id}: run ${runId} is incomplete, starting run ${runId + 1}`);
    this.#runBalls = { runId: runId + 1, balls: [] };
    return newMatch(runId + 1);
  }

  start() {
    if (this.#running) return;
    this.#running = true;
    // Another server may be running this match already, so do not bowl over its last ball.
    this.#schedule(this.#untilStandby());
  }

  async stop() {
    this.#running = false;
    clearTimeout(this.#timer);
    await this.#queue;
  }

  async #tick() {
    const startedAt = Date.now();
    try {
      const { seq } = this;
      // A ball from another server can arrive just as this timer fires. Then it is not our turn.
      const ball = await this.#inTurn(() => (this.seq === seq ? this.#bowlNow() : null));
      // Subtract the time the save took, so balls stay evenly spaced.
      this.#schedule(ball ? this.#intervalMs - (Date.now() - startedAt) : this.#untilStandby());
    } catch (err) {
      console.error(`Match ${this.id}: ball failed, retrying: ${err.message}`);
      this.#schedule(RETRY_MS);
    }
  }

  #schedule(ms) {
    clearTimeout(this.#timer);
    if (this.#running) this.#timer = setTimeout(() => this.#tick(), Math.max(0, ms));
  }

  // When to step in for another server, counted from its last ball.
  #untilStandby() {
    if (this.#lastBallAt === null) return 0;
    const wait = this.#intervalMs + STANDBY_MS;
    // Two servers' clocks can differ, so keep the result within reason.
    return Math.min(wait, Math.max(100, this.#lastBallAt + wait - Date.now()));
  }

  // A ball that another server has bowled and saved.
  receive(ball) {
    return this.#inTurn(() => this.#follow(ball)).catch((err) => {
      console.error(`Match ${this.id}: could not follow ball ${ball.seq}: ${err.message}`);
    });
  }

  async #follow(message) {
    if (message.seq <= this.seq) return;
    const ball = { ...message, at: new Date(message.at) }; // a date is text in a message
    // Redis does not repeat messages. If one was lost, the balls are still in the database.
    if (ball.seq === this.seq + 1) this.#acceptRemote(ball);
    else await this.#catchUp();
    this.#schedule(this.#intervalMs + STANDBY_MS);
  }

  #acceptRemote(ball) {
    const before = ball.runId === this.match.runId ? this.match : newMatch(ball.runId);
    this.#accept(ball, applyBall(before, ball), { remote: true });
  }

  // Bowls one ball. Calls wait their turn, so the timer and an admin never collide.
  // Returns null if another server had already stored that ball.
  bowl(outcome) {
    return this.#inTurn(() => this.#bowlNow(outcome));
  }

  #inTurn(work) {
    const result = this.#queue.then(work);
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

  // Reads the balls that other servers have saved since our last one.
  async #catchUp() {
    try {
      for await (const ball of this.#store.ballsSince(this.seq)) {
        this.#acceptRemote(ball);
      }
    } catch (err) {
      console.error(`Match ${this.id}: could not follow, reloading: ${err.message}`);
      await this.load();
    }
  }

  // `remote` is true for a ball that another server bowled.
  #accept(ball, after, { remote = false } = {}) {
    this.match = after;
    this.seq = ball.seq;
    this.#lastBallAt = Number(ball.at);
    this.#recent.push(ball);
    if (this.#recent.length > this.#keep) this.#recent.shift();
    if (this.#runBalls.runId !== ball.runId) this.#runBalls = { runId: ball.runId, balls: [] };
    this.#runBalls.balls.push(ball);
    this.version += 1;
    this.emit('ball', ball, { remote });

    // Bookkeeping that must not hold up the next ball.
    if (!remote) {
      this.#store
        .saveProgress({ seq: ball.seq, runId: ball.runId })
        .catch((err) => console.error(`Match ${this.id}: progress not saved: ${err.message}`));
    }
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
    return this.ballsOfRun(this.match.runId);
  }

  ballsOfRun(runId) {
    if (runId === this.#runBalls.runId) return each([...this.#runBalls.balls]);
    return this.#reads.stream(() => this.#store.ballsOfRun(runId));
  }

  saveCommentary(seq, commentary) {
    this.rememberCommentary(seq, commentary);
    return this.#store.saveCommentary(seq, commentary);
  }

  // Commentary written here, or on another server and heard through Redis.
  rememberCommentary(seq, commentary) {
    for (const list of [this.#recent, this.#runBalls.balls]) {
      const i = list.findIndex((ball) => ball.seq === seq);
      if (i !== -1) list[i] = { ...list[i], commentary };
    }
    this.version += 1;
  }

  // True if the balls after `seq` can be read without the database.
  hasInMemory(seq) {
    return seq >= this.seq || (this.#recent.length > 0 && this.#recent[0].seq <= seq + 1);
  }

  ballsSince(seq) {
    if (this.hasInMemory(seq)) return each(this.#recent.filter((ball) => ball.seq > seq));
    return this.#reads.stream(() => this.#store.ballsSince(seq));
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
