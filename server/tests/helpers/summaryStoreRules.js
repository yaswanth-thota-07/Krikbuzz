import { expect, it } from 'vitest';

export function checkSummaryStore(create) {
  it('returns the newest first, and replaces a summary that is saved again', async () => {
    const store = create();
    const summary = { battingTeam: 'Hilltop Hawks', headline: 'x', highlights: ['a', 'b', 'c'], source: 'plain' };
    for (const [runId, innings] of [[1, 1], [2, 1], [1, 2]]) await store.save({ runId, innings, ...summary });
    await store.save({ runId: 1, innings: 2, ...summary, source: 'ai' });
    expect(await store.recent(2)).toEqual([
      { runId: 2, innings: 1, ...summary },
      { runId: 1, innings: 2, ...summary, source: 'ai' },
    ]);
    expect(await store.recent(10)).toHaveLength(3);
  });
}
