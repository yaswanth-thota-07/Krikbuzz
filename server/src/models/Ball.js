import mongoose from 'mongoose';

const { Schema } = mongoose;
const part = (fields) => new Schema(fields, { _id: false });

const ballSchema = new Schema(
  {
    matchId: { type: String, required: true },
    seq: { type: Number, required: true },
    runId: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    ball: { type: Number, required: true },
    battingTeam: String,
    batter: { type: String, required: true },
    nonStriker: { type: String, required: true },
    bowler: { type: String, required: true },
    runsBat: { type: Number, required: true },
    extras: { type: Number, required: true },
    extraType: { type: String, enum: ['wide', 'noball', 'bye', 'legbye', null], default: null },
    runs: { type: Number, required: true },
    legal: { type: Boolean, required: true },
    label: String,
    detail: { type: part({ length: String, shot: String, zone: String }), default: null },
    wicket: { type: part({ kind: String, playerOut: String, fielder: String }), default: null },
    score: part({ runs: Number, wickets: Number, balls: Number, overs: String, runRate: Number }),
    // Added a few seconds later, once it is written.
    commentary: { type: part({ text: String, source: String }), default: null },
    overComplete: Boolean,
    inningsComplete: Boolean,
    result: { type: part({ winner: String, text: String }), default: null },
    at: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

// Two jobs: finds the balls after a seq quickly, and makes a duplicate seq impossible.
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
// MongoDB deletes each ball once its expiresAt has passed.
ballSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Ball = mongoose.model('Ball', ballSchema);
