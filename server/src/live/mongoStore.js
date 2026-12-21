// All database access for a live match. LiveMatch only knows these methods,
// so tests can swap in an in-memory version.
import { env } from '../config/env.js';
import { Ball } from '../models/Ball.js';
import { Match } from '../models/Match.js';
import { MatchRun } from '../models/MatchRun.js';

const DUPLICATE_KEY = 11000;
const RETENTION_MS = env.BALL_RETENTION_HOURS * 60 * 60 * 1000;

export function createMongoStore(matchId, name) {
  const read = (filter) =>
    Ball.find({ matchId, ...filter }).sort({ seq: 1 }).select('-_id -expiresAt').lean();

  async function* stream(filter) {
    for await (const ball of read(filter).cursor()) yield { type: 'ball', ...ball };
  }

  return {
    async loadProgress() {
      const match = await Match.findOneAndUpdate(
        { _id: matchId },
        { $set: { name } },
        { upsert: true, returnDocument: 'after' },
      ).lean();
      const last = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
      return {
        seq: Math.max(match.lastSeq ?? 0, last?.seq ?? 0),
        runId: Math.max(match.lastRunId ?? 0, last?.runId ?? 0),
      };
    },

    // Returns false if this seq was already stored, which means someone else bowled it.
    async saveBall(ball) {
      try {
        await Ball.create({ ...ball, expiresAt: new Date(ball.at.getTime() + RETENTION_MS) });
        return true;
      } catch (err) {
        if (err.code === DUPLICATE_KEY) return false;
        throw err;
      }
    },

    async saveCommentary(seq, commentary) {
      await Ball.updateOne({ matchId, seq }, { $set: { commentary } });
    },

    async saveProgress({ seq, runId }) {
      await Match.updateOne({ _id: matchId }, { $max: { lastSeq: seq, lastRunId: runId } });
    },

    ballsSince: (seq) => stream({ seq: { $gt: seq } }),
    ballsOfRun: (runId) => stream({ runId }),

    async saveRun({ runId, result, innings }) {
      await MatchRun.updateOne({ matchId, runId }, { $set: { result, innings } }, { upsert: true });
    },

    async run(runId) {
      return MatchRun.findOne({ matchId, runId }).select('-_id runId result innings').lean();
    },

    async lastResult() {
      const run = await MatchRun.findOne({ matchId }).sort({ runId: -1 }).lean();
      return run ? { runId: run.runId, ...run.result } : null;
    },
  };
}
