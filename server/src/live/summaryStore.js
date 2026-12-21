// All database access for innings summaries.
import { InningsSummary } from '../models/InningsSummary.js';

export function createSummaryStore(matchId) {
  return {
    async save({ runId, innings, battingTeam, headline, highlights, source }) {
      await InningsSummary.updateOne(
        { matchId, runId, innings },
        { $set: { battingTeam, headline, highlights, source } },
        { upsert: true },
      );
    },

    // The latest summaries, newest first.
    async recent(limit) {
      return InningsSummary.find({ matchId })
        .sort({ runId: -1, innings: -1 })
        .limit(limit)
        .select('-_id -matchId')
        .lean();
    },
  };
}
