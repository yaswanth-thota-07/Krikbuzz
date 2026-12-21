import mongoose from 'mongoose';

const matchSchema = new mongoose.Schema({
  _id: String, // "demo"
  name: { type: String, required: true },
  // Progress is kept here too, so seq still never goes back if the server is down
  // for so long that the stored balls have expired.
  lastSeq: { type: Number, default: 0 },
  lastRunId: { type: Number, default: 0 },
});

export const Match = mongoose.model('Match', matchSchema);
