// The same methods as alertStore, kept in memory. alertStoreRules.js checks both.
export function createMemoryAlertStore() {
  let devices = [];
  return {
    async save(device) {
      devices = [...devices.filter((d) => d.endpoint !== device.endpoint), structuredClone(device)];
    },
    async remove(endpoint, userId) {
      devices = devices.filter((d) => d.endpoint !== endpoint || d.userId !== userId);
    },
    countOthers: async (userId, endpoint) => devices.filter((d) => d.userId === userId && d.endpoint !== endpoint).length,
    async *batches(runId, size) {
      const wanted = devices.filter((d) => d.runId === runId).map(({ endpoint, keys }) => ({ endpoint, keys }));
      for (let i = 0; i < wanted.length; i += size) yield wanted.slice(i, i + size);
    },
    async removeAll(endpoints) {
      devices = devices.filter((d) => !endpoints.includes(d.endpoint));
    },
    async clearUpTo(runId) {
      devices = devices.filter((d) => d.runId > runId);
    },
  };
}
