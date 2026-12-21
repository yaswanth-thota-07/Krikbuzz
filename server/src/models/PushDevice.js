import mongoose from 'mongoose';

// A browser that wants wicket alerts for one run of a match.
const pushDeviceSchema = new mongoose.Schema(
  {
    endpoint: { type: String, required: true, unique: true },
    keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
    matchId: { type: String, required: true },
    runId: { type: Number, required: true },
    userId: { type: String, required: true },
  },
  { versionKey: false },
);
pushDeviceSchema.index({ matchId: 1, runId: 1 });

export const PushDevice = mongoose.model('PushDevice', pushDeviceSchema);
