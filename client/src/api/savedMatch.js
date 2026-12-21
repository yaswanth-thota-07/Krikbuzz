import { scorecardOf } from '@engine/scorecard.js';

// Raise the number if the shape of the match changes, so that old copies are ignored.
const keyFor = (matchId) => `krikbuzz-match-1-${matchId}`;
const FIELDS = ['seq', 'match', 'balls', 'lines', 'lastResult', 'summaries', 'leaderboard'];

export function writeSaved(matchId, state) {
  try {
    const copy = Object.fromEntries(FIELDS.map((field) => [field, state[field]]));
    localStorage.setItem(keyFor(matchId), JSON.stringify({ ...copy, savedAt: Date.now() }));
  } catch {
    // Storage is full or blocked. The match still works, only not offline.
  }
}

// Returns null if there is no copy, or if it cannot be used.
export function readSaved(matchId) {
  try {
    const saved = JSON.parse(localStorage.getItem(keyFor(matchId)));
    scorecardOf(saved.match);
    return saved;
  } catch {
    return null;
  }
}
