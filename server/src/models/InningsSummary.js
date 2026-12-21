import mongoose from 'mongoose';

const inningsSummarySchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    runId: { type: Number, required: true },
    innings: { type: Number, required: true },
    battingTeam: { type: String, required: true },
    headline: { type: String, required: true },
    highlights: { type: [String], required: true },
    source: { type: String, enum: ['ai', 'plain'], required: true },
  },
  { versionKey: false },
);
inningsSummarySchema.index({ matchId: 1, runId: 1, innings: 1 }, { unique: true });

export const InningsSummary = mongoose.model('InningsSummary', inningsSummarySchema);
