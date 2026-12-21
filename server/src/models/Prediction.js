import mongoose from 'mongoose';
import { BUCKETS } from '../engine/predictions.js';

const predictionSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    runId: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    userId: { type: String, required: true },
    // Copied here so that the leaderboard does not have to look up every user.
    name: { type: String, required: true },
    bucket: { type: String, enum: BUCKETS, required: true },
    status: { type: String, enum: ['pending', 'scored', 'void'], default: 'pending' },
    runs: { type: Number, default: null },
    points: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false },
);

// One prediction per fan per over. The database enforces it, so a double tap or two
// phones at the same moment cannot get past it.
predictionSchema.index({ userId: 1, matchId: 1, runId: 1, innings: 1, over: 1 }, { unique: true });
// Finds what is waiting to be scored, and the scored ones for the leaderboard.
predictionSchema.index({ matchId: 1, status: 1, runId: 1, innings: 1, over: 1 });

export const Prediction = mongoose.model('Prediction', predictionSchema);
