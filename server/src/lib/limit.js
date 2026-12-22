// Lets at most `max` jobs run at once. The others wait their turn.
export function createLimit(max) {
  let active = 0;
  const waiting = [];
  const acquire = async () => {
    while (active >= max) await new Promise((resolve) => waiting.push(resolve));
    active += 1;
  };
  const release = () => {
    active -= 1;
    waiting.shift()?.();
  };
  return {
    // Holds a place while the stream is read, and gives it back when it ends or is left.
    async *stream(open) {
      await acquire();
      try {
        yield* open();
      } finally {
        release();
      }
    },
  };
}
