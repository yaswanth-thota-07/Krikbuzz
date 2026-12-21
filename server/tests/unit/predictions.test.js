import { describe, expect, it, vi } from 'vitest';
import {
  bucketOf,
  nextOver,
  overOutcome,
  pointsFor,
  runForPrediction,
} from '../../src/engine/predictions.js';
import { scorecardOf } from '../../src/engine/scorecard.js';
import { LiveMatch } from '../../src/live/liveMatch.js';
import { Predictions } from '../../src/live/predictions.js';
import { createMemoryPredictionStore } from '../helpers/memoryPredictionStore.js';
import { createMemoryStore } from '../helpers/memoryStore.js';
import { checkPredictionStore } from '../helpers/predictionStoreRules.js';
import { seededRng } from '../helpers/rng.js';

const asha = { id: 'a', name: 'Asha' };
const ravi = { id: 'r', name: 'Ravi' };

async function setup({ store = createMemoryStore(), predictionStore = createMemoryPredictionStore() } = {}) {
  const match = new LiveMatch({ id: 'demo', name: 'Test', store, rng: seededRng(4) });
  await match.load();
  const sent = [];
  const game = new Predictions({ match, store: predictionStore, broadcast: (m) => sent.push(m) });
  await game.start();
  const bowl = async (count, outcome) => {
    for (let i = 0; i < count; i++) await match.bowl(outcome);
    await game.idle();
  };
  return { match, game, bowl, sent, store, predictionStore };
}
const pick = (innings, over, bucket = '6-10') => ({ innings, over, bucket });
const locked = { status: 409, message: 'This over has already started' };

describe('buckets and points', () => {
  it.each([[0, '0-5'], [5, '0-5'], [6, '6-10'], [10, '6-10'], [11, '11+'], [36, '11+']])(
    '%i runs is %s',
    (runs, bucket) => expect(bucketOf(runs)).toBe(bucket),
  );

  it.each([
    ['0-5', 10, 3, 0],
    ['6-10', 3, 10, 3],
    ['11+', 0, 3, 10],
  ])('%s earns %i, %i and %i for 4, 8 and 15 runs', (bucket, ...points) => {
    expect([4, 8, 15].map((runs) => pointsFor(bucket, runs))).toEqual(points);
  });
});

describe('memory prediction store', () => checkPredictionStore(createMemoryPredictionStore));

describe('locking', () => {
  it('locks an over on its first ball, not before', async () => {
    const { game, bowl } = await setup();
    await bowl(6, 'dot'); // over 1 is done, over 2 has not started
    await game.predict(asha, pick(1, 2));
    await bowl(1, 'dot');
    await expect(game.predict(ravi, pick(1, 2))).rejects.toMatchObject(locked);
    await expect(game.predict(ravi, pick(1, 1))).rejects.toMatchObject(locked);
    await game.predict(ravi, pick(1, 3));
  });

  it('locks even when the first ball is a wide', async () => {
    const { game, bowl } = await setup();
    await bowl(6, 'dot');
    await bowl(1, 'wide');
    await expect(game.predict(asha, pick(1, 2))).rejects.toMatchObject(locked);
  });

  it('allows the first over of innings 2 until it starts, then locks innings 1', async () => {
    const { match, game, bowl } = await setup();
    await bowl(10, 'dot');
    await game.predict(asha, pick(2, 1));
    while (!match.match.innings[0].complete) await bowl(1, 'wicket');
    await expect(game.predict(ravi, pick(1, 20))).rejects.toMatchObject(locked);
    await game.predict(ravi, pick(2, 1));
    await bowl(1, 'dot');
    await expect(game.predict({ id: 'x', name: 'X' }, pick(2, 1))).rejects.toMatchObject(locked);
  });

  it('between matches, takes predictions for the match about to start', async () => {
    const { match, game, bowl } = await setup();
    while (!match.match.result) await bowl(1);
    expect(await game.predict(asha, pick(1, 1))).toMatchObject({ runId: 2 });
    await bowl(1);
    await expect(game.predict(ravi, pick(1, 1))).rejects.toMatchObject(locked);
  });

  it('the over it offers is always open, for a whole match', async () => {
    const { match, bowl } = await setup();
    let offered = 0;
    while (match.match.runId === 1) {
      const next = nextOver(match.match);
      if (next) {
        expect(runForPrediction(match.match, next)).toBe(next.runId);
        offered += 1;
      } else {
        expect(match.match.innings[1].over.number).toBe(20);
      }
      await bowl(1);
    }
    expect(offered).toBeGreaterThan(100);
  });

  it('refuses a second prediction for the same over', async () => {
    const { game } = await setup();
    await game.predict(asha, pick(1, 3, '0-5'));
    await expect(game.predict(asha, pick(1, 3, '11+'))).rejects.toMatchObject({
      status: 409,
      message: 'You have already predicted this over',
    });
  });
});

describe('scoring', () => {
  it('scores after the over, not during it, and announces the leaderboard', async () => {
    const { game, bowl, sent } = await setup();
    await bowl(6, 'dot');
    await game.predict(asha, pick(1, 2, '6-10'));
    await game.predict(ravi, pick(1, 2, '11+'));
    sent.length = 0;
    await bowl(4, 'two');
    await bowl(1, 'dot');
    expect(game.leaderboard().leaderboard).toEqual([]);
    await bowl(1, 'dot'); // 8 runs
    expect(sent).toEqual([
      {
        type: 'leaderboard',
        runId: 1,
        final: false,
        leaderboard: [
          { rank: 1, userId: 'a', name: 'Asha', points: 10, correct: 1, predictions: 1 },
          { rank: 2, userId: 'r', name: 'Ravi', points: 3, correct: 0, predictions: 1 },
        ],
      },
    ]);
    expect((await game.ofUser('a')).predictions).toMatchObject([{ over: 2, status: 'scored', runs: 8, points: 10 }]);
  });

  it('counts wides in the runs of the over', async () => {
    const { match, game, bowl } = await setup();
    await game.predict(asha, pick(1, 2, '0-5'));
    await bowl(6, 'dot');
    while (match.match.innings[0].runs < 6) await bowl(1, 'wide');
    await bowl(6, 'dot');
    const { runs } = match.match.innings[0].overHistory[1];
    expect(runs).toBeGreaterThanOrEqual(6);
    expect((await game.ofUser('a')).predictions[0]).toMatchObject({ runs, points: pointsFor('0-5', runs) });
  });

  it('scores an over cut short, and cancels overs that never start', async () => {
    const { match, game, bowl } = await setup();
    await game.predict(asha, pick(1, 2, '0-5'));
    await game.predict(asha, pick(1, 3, '0-5'));
    while (!match.match.innings[0].complete) await bowl(1, 'wicket'); // all out in over 2
    expect(match.match.innings[0].balls).toBe(10);
    expect((await game.ofUser('a')).predictions).toMatchObject([
      { over: 2, status: 'scored', points: 10 },
      { over: 3, status: 'void', points: 0 },
    ]);
  });

  it('scores predictions left waiting by a restart', async () => {
    const first = await setup();
    await first.bowl(6, 'dot');
    await first.game.predict(asha, pick(1, 2, '0-5'));
    // The over finishes, but this server stops before scoring it.
    const crashed = new LiveMatch({ id: 'demo', name: 'Test', store: first.store, rng: seededRng(1) });
    await crashed.load();
    for (let i = 0; i < 6; i++) await crashed.bowl('dot');
    const second = await setup({ store: first.store, predictionStore: first.predictionStore });
    expect(second.game.leaderboard().leaderboard).toMatchObject([{ name: 'Asha', points: 10 }]);
  });

  it('tries again after the next over if the database fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { game, bowl, predictionStore } = await setup();
    await game.predict(asha, pick(1, 1 + 1, '0-5'));
    await bowl(6, 'dot');
    const { score } = predictionStore;
    predictionStore.score = async () => {
      throw new Error('database down');
    };
    await bowl(6, 'dot');
    predictionStore.score = score;
    expect(game.leaderboard().leaderboard).toEqual([]);
    await bowl(6, 'dot');
    expect(game.leaderboard().leaderboard).toMatchObject([{ points: 10 }]);
    log.mockRestore();
  });

  it('settles every prediction correctly over three whole matches', async () => {
    const { match, game, bowl, store, predictionStore } = await setup();
    const rng = seededRng(12);
    const buckets = ['0-5', '6-10', '11+'];
    while (match.match.runId < 4) {
      const next = nextOver(match.match);
      const choice = next && { ...next, bucket: buckets[Math.floor(rng() * 3)] };
      if (choice) await game.predict(asha, choice).catch((err) => expect(err.status).toBe(409));
      await bowl(1);
    }
    const done = predictionStore.rows.filter((r) => r.runId < 4);
    expect(done.length).toBeGreaterThan(90);
    for (const p of done) {
      // Add the over up again from its stored balls.
      const balls = store.balls.filter((b) => b.runId === p.runId && b.innings === p.innings && b.over === p.over);
      const runs = balls.reduce((sum, b) => sum + b.runs, 0);
      if (balls.length) expect(p).toMatchObject({ status: 'scored', runs, points: pointsFor(p.bucket, runs) });
      else expect(p.status).toBe('void');
    }
  });
});

describe('leaderboard', () => {
  it('shares a rank between fans who are level', async () => {
    const { game, bowl } = await setup();
    const fans = [['Asha', '0-5'], ['Ravi', '0-5'], ['Meera', '6-10'], ['Zoya', '11+']];
    for (const [name, bucket] of fans) await game.predict({ id: name, name }, pick(1, 2, bucket));
    await bowl(12, 'dot');
    expect(game.leaderboard().leaderboard.map((r) => [r.rank, r.name, r.points])).toEqual([
      [1, 'Asha', 10], [1, 'Ravi', 10], [3, 'Meera', 3], [4, 'Zoya', 0],
    ]);
  });

  it('keeps the last final table until someone scores in the new match', async () => {
    const { match, game, bowl } = await setup();
    await game.predict(asha, pick(1, 2, '0-5'));
    await bowl(12, 'dot');
    while (!match.match.result) await bowl(1);
    await bowl(1, 'dot');
    await game.predict(ravi, pick(1, 2, '0-5'));
    await bowl(5, 'dot');
    expect(game.leaderboard()).toMatchObject({ runId: 1, final: true, leaderboard: [{ name: 'Asha' }] });
    await bowl(6, 'dot');
    expect(game.leaderboard()).toMatchObject({ runId: 2, final: false, leaderboard: [{ name: 'Ravi' }] });
  });
});

describe('overOutcome', () => {
  it('waits while the over is still being bowled', async () => {
    const { match, bowl } = await setup();
    await bowl(8, 'dot');
    const card = scorecardOf(match.match);
    expect(overOutcome(card, { innings: 1, over: 1 })).toEqual({ status: 'scored', runs: 0 });
    expect(overOutcome(card, { innings: 1, over: 2 })).toEqual({ status: 'pending' });
    expect(overOutcome(card, { innings: 2, over: 1 })).toEqual({ status: 'pending' });
  });
});
