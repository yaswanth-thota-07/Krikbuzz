// All database access for predictions.
import { BUCKETS, pointsFor } from '../engine/predictions.js';
import { Prediction } from '../models/Prediction.js';

const DUPLICATE_KEY = 11000;

export function createPredictionStore(matchId) {
  return {
    // Returns false if this fan already predicted this over.
    async add({ runId, innings, over, userId, name, bucket }) {
      try {
        await Prediction.create({ matchId, runId, innings, over, userId, name, bucket });
        return true;
      } catch (err) {
        if (err.code === DUPLICATE_KEY) return false;
        throw err;
      }
    },

    async ofUser(userId, runId) {
      return Prediction.find({ userId, matchId, runId })
        .sort({ innings: 1, over: 1 })
        .select('-_id innings over bucket status runs points')
        .lean();
    },

    // The overs that still have predictions waiting for a score.
    async pendingOvers() {
      const groups = await Prediction.aggregate([
        { $match: { matchId, status: 'pending' } },
        { $group: { _id: { runId: '$runId', innings: '$innings', over: '$over' } } },
      ]);
      return groups.map((group) => group._id);
    },

    // One update per bucket, however many fans predicted. Points are set, not added,
    // and only on pending predictions, so scoring twice changes nothing.
    async score({ runId, innings, over }, runs) {
      const filter = { matchId, status: 'pending', runId, innings, over };
      for (const bucket of BUCKETS) {
        const points = pointsFor(bucket, runs);
        await Prediction.updateMany({ ...filter, bucket }, { $set: { status: 'scored', runs, points } });
      }
    },

    async cancel({ runId, innings, over }) {
      const filter = { matchId, status: 'pending', runId, innings, over };
      await Prediction.updateMany(filter, { $set: { status: 'void' } });
    },

    async totals(runId, limit) {
      return Prediction.aggregate([
        { $match: { matchId, status: 'scored', runId } },
        {
          $group: {
            _id: '$userId',
            name: { $first: '$name' },
            points: { $sum: '$points' },
            correct: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
            predictions: { $sum: 1 },
          },
        },
        { $sort: { points: -1, correct: -1, name: 1, _id: 1 } },
        { $limit: limit },
        { $project: { _id: 0, userId: '$_id', name: 1, points: 1, correct: 1, predictions: 1 } },
      ]);
    },
  };
}
