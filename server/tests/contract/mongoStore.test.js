// The only live-match test that needs a real MongoDB: it checks the queries and indexes.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LiveMatch } from '../../src/live/liveMatch.js';
import { createMongoStore } from '../../src/live/mongoStore.js';
import { Ball } from '../../src/models/Ball.js';
import { clearDb, startDb, stopDb } from '../helpers/db.js';
import { seededRng } from '../helpers/rng.js';

const create = (seed = 5) =>
  new LiveMatch({ id: 'demo', name: 'Test', store: createMongoStore('demo', 'Test'), rng: seededRng(seed) });

const collect = async (balls) => {
  const list = [];
  for await (const ball of balls) list.push(ball);
  return list;
};

beforeAll(startDb);
beforeEach(clearDb);
afterAll(stopDb);

describe('MongoDB store', () => {
  it('returns the same balls that were announced, in order', async () => {
    const match = create();
    await match.load();
    const heard = [];
    match.on('ball', (ball) => heard.push(ball));
    for (let i = 0; i < 40; i++) await match.bowl();
    expect(await collect(match.ballsSince(0))).toEqual(heard);
    expect(await collect(match.ballsSince(35))).toEqual(heard.slice(35));
  });

  it('adds commentary to a stored ball', async () => {
    const match = create();
    await match.load();
    await match.bowl();
    await match.bowl();
    await match.saveCommentary(1, { text: 'Good ball.', source: 'ai' });
    const [first, second] = await collect(match.runBalls());
    expect(first.commentary).toEqual({ text: 'Good ball.', source: 'ai' });
    expect(second.commentary).toBeNull();
  });

  it('refuses a second ball with the same seq', async () => {
    const match = create();
    await match.load();
    const ball = await match.bowl();
    expect(await createMongoStore('demo', 'Test').saveBall(ball)).toBe(false);
    expect(await Ball.countDocuments()).toBe(1);
  });

  it('carries on after a restart, and saves finished matches', async () => {
    const before = create();
    await before.load();
    for (let i = 0; i < 260; i++) await before.bowl();
    await new Promise((resolve) => setTimeout(resolve, 200)); // let the bookkeeping finish
    const after = create();
    await after.load();
    expect(after.scorecard()).toEqual(before.scorecard());
    expect((await after.bowl()).seq).toBe(261);
  });

  it('deletes balls by expiry date, not by seq', async () => {
    const indexes = await Ball.collection.indexes();
    expect(indexes.find((i) => i.key.expiresAt)?.expireAfterSeconds).toBe(0);
    expect(indexes.find((i) => i.key.seq)?.unique).toBe(true);
  });
});
