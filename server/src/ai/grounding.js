// Checks shared by everything the AI writes about a match: does the text use only
// numbers and players that are in its facts?
import { TEAMS } from '../engine/teams.js';

const NUMBER_WORDS = {
  two: 2, double: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100,
};
const PLAYER_NAMES = TEAMS.flatMap((team) => team.players).flatMap((p) => p.name.split(' '));

export function hasOnlyKnownNumbers(text, facts) {
  const known = new Set(facts.match(/\d+(\.\d+)?/g));
  if ((text.match(/\d+(\.\d+)?/g) ?? []).some((n) => !known.has(n))) return false;
  // In "1 six" the number is 1. The word names a shot.
  const lower = text.toLowerCase().replace(/\b\d+ (four|six)\b/g, '');
  return !Object.entries(NUMBER_WORDS).some(
    ([word, value]) => new RegExp(`\\b${word}\\b`).test(lower) && !known.has(String(value)),
  );
}

export function hasOnlyKnownPlayers(text, facts) {
  return !PLAYER_NAMES.some((name) => new RegExp(`\\b${name}\\b`).test(text) && !facts.includes(name));
}

export function isOneLine(text, maxLength) {
  return typeof text === 'string' && text.trim() !== '' && text.trim().length <= maxLength && !/[\r\n]/.test(text.trim());
}
