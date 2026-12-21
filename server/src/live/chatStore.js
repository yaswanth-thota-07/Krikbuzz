// All database access for chat.
import { ChatMessage } from '../models/ChatMessage.js';

export function createChatStore(matchId) {
  return {
    // Returns the id of the saved message.
    async add({ userId, name, text, at }) {
      const { id } = await ChatMessage.create({ matchId, userId, name, text, at });
      return id;
    },

    // The latest messages, oldest first.
    async recent(limit) {
      const rows = await ChatMessage.find({ matchId }).sort({ at: -1, _id: -1 }).limit(limit).lean();
      return rows
        .reverse()
        .map(({ _id, userId, name, text, at }) => ({ id: String(_id), userId, name, text, at }));
    },
  };
}
