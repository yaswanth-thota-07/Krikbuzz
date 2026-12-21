import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    userId: { type: String, required: true },
    name: { type: String, required: true },
    text: { type: String, required: true },
    at: { type: Date, required: true },
  },
  { versionKey: false },
);
chatMessageSchema.index({ matchId: 1, at: -1 });

export const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);
