import { HttpError } from '../middleware/errors.js';

const BATCH = 100;
const DEVICES_PER_FAN = 5;

function wicketMessage(match, ball) {
  const { playerOut } = ball.wicket;
  const { howOut } = match.innings[ball.innings - 1].batting.find((b) => b.name === playerOut);
  const { runs, wickets, overs } = ball.score;
  return {
    title: `Wicket! ${playerOut} is out`,
    body: `${howOut}. ${ball.battingTeam} are ${runs}/${wickets} after ${overs} overs.`,
  };
}

// Push notifications for wickets, for one match at a time. The demo match never stops,
// so alerts without an end would arrive about once a minute, day and night.
export class Alerts {
  #match;
  #store;
  #send;
  #work = Promise.resolve();

  // `send` is null when push is not set up. `publicKey` goes to the browser.
  constructor({ match, store, send = null, publicKey = null }) {
    this.#match = match;
    this.#store = store;
    this.#send = send;
    this.publicKey = send ? publicKey : null;
  }

  start() {
    if (!this.#send) return;
    this.#match.on('ball', (ball, { remote }) => {
      // Only the server that bowled the ball sends, so nobody is told twice.
      if (remote) return;
      if (ball.wicket) this.#queue(() => this.#tell(ball.runId, wicketMessage(this.#match.match, ball)));
      if (ball.result) this.#queue(() => this.#finish(ball));
    });
  }

  idle() {
    return this.#work;
  }

  // Returns the run that the alerts are for.
  async turnOn(user, { endpoint, keys }) {
    if (!this.#send) throw new HttpError(503, 'Alerts are not available');
    if ((await this.#store.countOthers(user.id, endpoint)) >= DEVICES_PER_FAN) {
      throw new HttpError(409, 'Alerts are already on for 5 of your devices');
    }
    const { runId, result } = this.#match.match;
    const wanted = result ? runId + 1 : runId;
    await this.#store.save({ endpoint, keys, userId: user.id, runId: wanted });
    return { runId: wanted };
  }

  async turnOff(user, endpoint) {
    await this.#store.remove(endpoint, user.id);
  }

  // One after another, so that the result never overtakes the last wicket.
  #queue(job) {
    this.#work = this.#work.then(job).catch((err) => console.error(`Alerts not sent: ${err.message}`));
  }

  async #finish({ runId, result }) {
    await this.#tell(runId, { title: result.text, body: 'Alerts are off now. Turn them on again for the next match.' });
    await this.#store.clearUpTo(runId);
  }

  async #tell(runId, message) {
    const payload = { ...message, matchId: this.#match.id };
    const gone = [];
    let failed = 0;
    for await (const devices of this.#store.batches(runId, BATCH)) {
      const results = await Promise.allSettled(devices.map((device) => this.#send(device, payload)));
      results.forEach(({ status, value }, i) => {
        if (status === 'rejected') failed += 1;
        else if (value === false) gone.push(devices[i].endpoint);
      });
    }
    if (failed) console.error(`Alerts: ${failed} could not be sent`);
    if (gone.length) await this.#store.removeAll(gone);
  }
}
