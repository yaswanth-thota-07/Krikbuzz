const SWEEP_SIZE = 5000;

// Allows `limit` actions per key in any period of `windowMs`. It looks back from each
// action, so there is no fixed clock window whose edge would let a double burst through.
export function createRateLimiter({ limit, windowMs }) {
  const times = new Map();

  // Returns 0 if allowed, or how many ms to wait. The place is taken at once, before
  // anything slow happens, so parallel requests cannot all slip in.
  return function take(key) {
    const now = Date.now();
    if (times.size > SWEEP_SIZE) {
      for (const [k, list] of times) if (list.at(-1) <= now - windowMs) times.delete(k);
    }
    const recent = (times.get(key) ?? []).filter((time) => time > now - windowMs);
    const wait = recent.length < limit ? 0 : recent[0] + windowMs - now;
    if (wait === 0) recent.push(now);
    times.set(key, recent);
    return wait;
  };
}
