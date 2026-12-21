import { LiveMatch } from '../../src/live/liveMatch.js';
import { createMemoryStore } from './memoryStore.js';
import { seededRng } from './rng.js';

// Stored balls from a match that has bowled `count` random balls.
export async function randomMatch(count, seed = 21) {
  const store = createMemoryStore();
  const match = new LiveMatch({ id: 'demo', name: 'Test', store, rng: seededRng(seed) });
  for (let i = 0; i < count; i++) await match.bowl();
  return { match, store, balls: store.balls };
}
