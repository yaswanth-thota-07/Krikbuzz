// The same methods as chatStore, kept in memory. chatStoreRules.js checks both.
export function createMemoryChatStore() {
  const rows = [];
  return {
    rows,
    async add(message) {
      const id = String(rows.length + 1);
      rows.push({ id, ...message });
      return id;
    },
    recent: async (limit) => rows.slice(-limit).map((row) => ({ ...row })),
  };
}
