// Lets at most `max` requests wait on the AI at once. In a rush, the rest are told at once
// that it is busy and use the simple form, instead of queueing for seconds and using up
// the quota. Returns null if there is no AI.
export function createAiGate(ai, max) {
  if (!ai) return null;
  let active = 0;
  return {
    busy: () => active >= max,
    async json(request) {
      active += 1;
      try {
        return await ai.json(request);
      } finally {
        active -= 1;
      }
    },
  };
}
