// How a ball was bowled and played. It changes no score: it gives the commentary
// something true to say, so that the AI has no reason to make up a "cover drive".
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

export const LENGTHS = ['yorker', 'full', 'good length', 'short'];

const DOTS = [
  ['yorker', 'dug out'],
  ['full', 'driven to the fielder'],
  ['good length', 'defended'],
  ['good length', 'left alone'],
  ['short', 'missed'],
];
const RUNNING = [
  ['yorker', 'dug out', 'mid-on'],
  ['full', 'driven', 'long-off'],
  ['full', 'driven', 'cover'],
  ['good length', 'pushed', 'mid-off'],
  ['good length', 'flicked', 'midwicket'],
  ['short', 'pulled', 'square leg'],
  ['short', 'cut', 'point'],
];
const FOURS = [
  ['full', 'driven', 'cover'],
  ['full', 'driven', 'long-on'],
  ['good length', 'flicked', 'fine leg'],
  ['good length', 'swept', 'square leg'],
  ['short', 'pulled', 'midwicket'],
  ['short', 'cut', 'point'],
];
const SIXES = [
  ['full', 'lofted', 'long-on'],
  ['full', 'lofted', 'long-off'],
  ['good length', 'swept', 'square leg'],
  ['short', 'pulled', 'midwicket'],
];

export function detailOf(ball, rng) {
  const make = (length, shot = null, zone = null) => ({ length, shot, zone });
  if (ball.extraType === 'wide') return make(null);
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') return make(pick(LENGTHS, rng));
  if (ball.wicket) {
    if (ball.wicket.kind === 'stumped') return make('good length');
    if (ball.wicket.kind !== 'caught') return make(pick(['yorker', 'full', 'good length'], rng));
    const [length, shot] = pick(SIXES, rng); // caught going for a big one
    return make(length, shot);
  }
  if (ball.runsBat === 0) return make(...pick(DOTS, rng));
  if (ball.runsBat < 4) return make(...pick(RUNNING, rng));
  return make(...pick(ball.runsBat === 4 ? FOURS : SIXES, rng));
}
