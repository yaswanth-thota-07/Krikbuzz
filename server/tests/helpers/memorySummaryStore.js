// The same methods as summaryStore, kept in memory. summaryStoreRules.js checks both.
export function createMemorySummaryStore() {
  let rows = [];
  return {
    async save(summary) {
      rows = rows.filter((r) => r.runId !== summary.runId || r.innings !== summary.innings);
      rows.push(structuredClone(summary));
    },
    recent: async (limit) =>
      structuredClone(rows.toSorted((a, b) => b.runId - a.runId || b.innings - a.innings).slice(0, limit)),
  };
}
