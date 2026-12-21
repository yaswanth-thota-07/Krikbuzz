import { expect, it } from 'vitest';

const over = { runId: 1, innings: 1, over: 4 };
const by = (name, bucket, where = over) => ({ ...where, userId: `id-${name}`, name, bucket });

// The behaviour every prediction store must have.
export function checkPredictionStore(create) {
  it('accepts one prediction per fan per over', async () => {
    const store = create();
    expect(await store.add(by('Asha', '0-5'))).toBe(true);
    expect(await store.add(by('Asha', '11+'))).toBe(false);
    expect(await store.add(by('Ravi', '11+'))).toBe(true);
    expect(await store.add(by('Asha', '0-5', { ...over, over: 5 }))).toBe(true);
    expect(await store.add(by('Asha', '0-5', { ...over, innings: 2 }))).toBe(true);
    // The demo match loops, so the same over comes round again in the next run.
    expect(await store.add(by('Asha', '0-5', { ...over, runId: 2 }))).toBe(true);
  });

  it('lets only one of ten simultaneous predictions through', async () => {
    const store = create();
    const results = await Promise.all(Array.from({ length: 10 }, () => store.add(by('Asha', '6-10'))));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('scores each bucket, and scoring again changes nothing', async () => {
    const store = create();
    for (const [name, bucket] of [['Asha', '6-10'], ['Ravi', '11+'], ['Meera', '0-5']]) {
      await store.add(by(name, bucket));
    }
    expect(await store.pendingOvers()).toEqual([over]);
    await store.score(over, 8);
    await store.score(over, 20);
    expect(await store.pendingOvers()).toEqual([]);
    expect(await store.totals(1, 50)).toEqual([
      { userId: 'id-Asha', name: 'Asha', points: 10, correct: 1, predictions: 1 },
      { userId: 'id-Meera', name: 'Meera', points: 3, correct: 0, predictions: 1 },
      { userId: 'id-Ravi', name: 'Ravi', points: 3, correct: 0, predictions: 1 },
    ]);
    expect(await store.ofUser('id-Asha', 1)).toEqual([
      { innings: 1, over: 4, bucket: '6-10', status: 'scored', runs: 8, points: 10 },
    ]);
  });

  it('leaves cancelled predictions and other runs out of the totals', async () => {
    const store = create();
    const later = { ...over, over: 5 };
    await store.add(by('Asha', '0-5'));
    await store.add(by('Asha', '0-5', later));
    await store.add(by('Asha', '0-5', { ...over, runId: 2 }));
    await store.score(over, 2);
    await store.cancel(later);
    expect(await store.totals(1, 50)).toMatchObject([{ points: 10, predictions: 1 }]);
    expect((await store.ofUser('id-Asha', 1)).map((p) => p.status)).toEqual(['scored', 'void']);
  });

  it('limits the table, best first', async () => {
    const store = create();
    const [first, second] = [over, { ...over, over: 5 }];
    await store.add(by('Ravi', '0-5', first));
    await store.add(by('Asha', '0-5', first));
    await store.add(by('Asha', '0-5', second));
    await store.score(first, 1);
    await store.score(second, 1);
    expect((await store.totals(1, 1)).map((t) => [t.name, t.points])).toEqual([['Asha', 20]]);
  });
}
