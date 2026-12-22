import { plainSummary, writeSummary } from '../ai/summary.js';
import { scorecardOf } from '../engine/scorecard.js';
import { inningsFacts } from '../engine/summary.js';

const RECENT = 4; // two matches

// Writes a summary with three highlights each time an innings ends.
export class Summaries {
  #match;
  #store;
  #ai;
  #hasAudience;
  #broadcast;
  #writing = new Map(); // key -> finish, for summaries the AI is still working on
  #work = Promise.resolve();
  #saved = []; // the latest summaries, kept in memory because every fan asks for them
  version = 0;

  constructor({ match, store, ai, hasAudience = () => true, broadcast = () => {} }) {
    this.#match = match;
    this.#store = store;
    this.#ai = ai;
    this.#hasAudience = hasAudience;
    this.#broadcast = broadcast;
  }

  async start() {
    this.#match.on('ball', (ball, { remote }) => {
      // Only the server that bowled the last ball writes the summary.
      if (ball.inningsComplete && !remote) {
        // Take the scorecard now: a new match may start before the AI has answered.
        this.#add(scorecardOf(this.#match.match), ball.innings);
      }
    });
    await this.#addMissing();
  }

  // Finishes with plain text whatever the AI has not answered yet.
  async stop() {
    this.#ai = null;
    for (const finish of [...this.#writing.values()]) finish(null);
    await this.#work;
  }

  async recent() {
    return this.view().summaries;
  }

  view() {
    return { version: this.version, summaries: this.#saved.map((summary) => this.#toMessage(summary)) };
  }

  // A summary written here or on another server.
  remember({ type, matchId, ...summary }) {
    const others = this.#saved.filter((s) => s.runId !== summary.runId || s.innings !== summary.innings);
    this.#saved = [...others, summary].sort((a, b) => b.runId - a.runId || b.innings - a.innings).slice(0, RECENT);
    this.version += 1;
  }

  // If the server stopped just as an innings ended, its summary is written now.
  async #addMissing() {
    const { runId } = this.#match.match;
    const saved = await this.#store.recent(RECENT);
    saved.forEach((summary) => this.remember(summary));
    const card = scorecardOf(this.#match.match);
    for (const { innings, complete } of card.innings) {
      if (complete && !saved.some((s) => s.runId === runId && s.innings === innings)) this.#add(card, innings);
    }
  }

  #add(card, innings) {
    const done = this.#write(card, innings).catch((err) =>
      console.error(`Summary of run ${card.runId}, innings ${innings} not saved: ${err.message}`),
    );
    this.#work = Promise.all([this.#work, done]);
  }

  async #write(card, innings) {
    const balls = [];
    for await (const ball of this.#match.ballsOfRun(card.runId)) balls.push(ball);
    const facts = inningsFacts(card, balls, innings);
    const text = (await this.#askAi(`${card.runId}-${innings}`, facts)) ?? plainSummary(facts);
    const summary = { runId: card.runId, innings, battingTeam: facts.battingTeam, ...text };
    await this.#store.save(summary);
    this.remember(summary);
    this.#broadcast(this.#toMessage(summary));
  }

  // Resolves to null if there is no AI answer to use.
  #askAi(key, facts) {
    if (!this.#ai || !this.#hasAudience()) return null;
    return new Promise((resolve) => {
      const finish = (text) => {
        this.#writing.delete(key);
        resolve(text);
      };
      this.#writing.set(key, finish);
      writeSummary(this.#ai, facts).then(finish, (err) => {
        console.error(`AI summary failed, using a plain one: ${err.message}`);
        finish(null);
      });
    });
  }

  #toMessage(summary) {
    return { type: 'summary', matchId: this.#match.id, ...summary };
  }
}
