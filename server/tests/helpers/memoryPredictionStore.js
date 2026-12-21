// The same methods as predictionStore, kept in memory. predictionStoreRules.js runs
// the same checks on both, so the two cannot drift apart.
import { pointsFor } from '../../src/engine/predictions.js';

export function createMemoryPredictionStore() {
  const rows = [];
  const same = (a, b) => a.runId === b.runId && a.innings === b.innings && a.over === b.over;
  const pending = (over) => rows.filter((r) => r.status === 'pending' && same(r, over));

  return {
    rows,
    async add(prediction) {
      if (rows.some((r) => r.userId === prediction.userId && same(r, prediction))) return false;
      rows.push({ ...prediction, status: 'pending', runs: null, points: 0 });
      return true;
    },
    ofUser: async (userId, runId) =>
      rows
        .filter((r) => r.userId === userId && r.runId === runId)
        .sort((a, b) => a.innings - b.innings || a.over - b.over)
        .map(({ innings, over, bucket, status, runs, points }) => ({ innings, over, bucket, status, runs, points })),
    async pendingOvers() {
      const overs = rows.filter((r) => r.status === 'pending');
      return overs
        .filter((r, i) => overs.findIndex((o) => same(o, r)) === i)
        .map(({ runId, innings, over }) => ({ runId, innings, over }));
    },
    async score(over, runs) {
      for (const r of pending(over)) Object.assign(r, { status: 'scored', runs, points: pointsFor(r.bucket, runs) });
    },
    async cancel(over) {
      for (const r of pending(over)) r.status = 'void';
    },
    async totals(runId, limit) {
      const byUser = new Map();
      for (const r of rows.filter((x) => x.status === 'scored' && x.runId === runId)) {
        const t = byUser.get(r.userId) ?? { userId: r.userId, name: r.name, points: 0, correct: 0, predictions: 0 };
        t.points += r.points;
        t.correct += r.points === 10 ? 1 : 0;
        t.predictions += 1;
        byUser.set(r.userId, t);
      }
      return [...byUser.values()]
        .sort((a, b) => b.points - a.points || b.correct - a.correct || a.name.localeCompare(b.name))
        .slice(0, limit);
    },
  };
}
