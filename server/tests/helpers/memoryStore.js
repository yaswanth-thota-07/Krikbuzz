// The same methods as mongoStore, kept in memory. Balls are copied in and out, as
// a database would, so tests cannot pass by sharing objects.
export function createMemoryStore() {
  const balls = [];
  const runs = new Map();
  const progress = { seq: 0, runId: 0 };

  async function* stream(test) {
    for (const ball of balls.filter(test)) yield structuredClone(ball);
  }

  return {
    balls,
    runs,
    loadProgress: async () => ({ ...progress }),
    async saveBall(ball) {
      if (balls.some((b) => b.seq === ball.seq)) return false;
      balls.push(structuredClone(ball));
      return true;
    },
    async saveCommentary(seq, commentary) {
      balls.find((b) => b.seq === seq).commentary = { ...commentary };
    },
    async saveProgress({ seq, runId }) {
      progress.seq = Math.max(progress.seq, seq);
      progress.runId = Math.max(progress.runId, runId);
    },
    ballsSince: (seq) => stream((b) => b.seq > seq),
    ballsOfRun: (runId) => stream((b) => b.runId === runId),
    saveRun: async (run) => void runs.set(run.runId, structuredClone(run)),
    run: async (runId) => structuredClone(runs.get(runId) ?? null),
    async lastResult() {
      const run = [...runs.values()].at(-1);
      return run ? { runId: run.runId, ...run.result } : null;
    },
  };
}
