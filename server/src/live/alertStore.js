// All database access for wicket alerts.
import { PushDevice } from '../models/PushDevice.js';

export function createAlertStore(matchId) {
  return {
    // A device is known by its endpoint, so turning alerts on twice keeps one entry.
    async save({ endpoint, keys, userId, runId }) {
      await PushDevice.updateOne({ endpoint }, { $set: { keys, userId, matchId, runId } }, { upsert: true });
    },

    async remove(endpoint, userId) {
      await PushDevice.deleteOne({ endpoint, userId });
    },

    // How many other devices this fan has.
    async countOthers(userId, endpoint) {
      return PushDevice.countDocuments({ matchId, userId, endpoint: { $ne: endpoint } });
    },

    // The devices of a run, a few at a time, so that a big list never fills the memory.
    async *batches(runId, size) {
      let batch = [];
      for await (const device of PushDevice.find({ matchId, runId }).select('-_id endpoint keys').lean().cursor()) {
        batch.push(device);
        if (batch.length === size) {
          yield batch;
          batch = [];
        }
      }
      if (batch.length) yield batch;
    },

    async removeAll(endpoints) {
      await PushDevice.deleteMany({ endpoint: { $in: endpoints } });
    },

    // Alerts last for one match.
    async clearUpTo(runId) {
      await PushDevice.deleteMany({ matchId, runId: { $lte: runId } });
    },
  };
}
