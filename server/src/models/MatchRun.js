import mongoose from 'mongoose';

const { Mixed } = mongoose.Schema.Types;

// The final scorecard of one full match. Kept after its balls have expired.
const matchRunSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    runId: { type: Number, required: true },
    result: { type: Mixed, required: true },
    innings: { type: [Mixed], required: true },
  },
  { timestamps: true, versionKey: false },
);
matchRunSchema.index({ matchId: 1, runId: 1 }, { unique: true });

export const MatchRun = mongoose.model('MatchRun', matchRunSchema);
