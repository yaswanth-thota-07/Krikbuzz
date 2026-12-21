// Invents the next ball. It decides what happens; scorecard.js decides what it is worth.
import { detailOf } from './detail.js';
import { BALLS_PER_OVER, currentInnings, needsNewOver, withOpenInnings } from './scorecard.js';
import { OVERS, TEAMS } from './teams.js';

const MAX_BALLS_PER_BOWLER = (OVERS / 5) * BALLS_PER_OVER;

// Rough T20 odds: about 8 runs an over and 6 wickets an innings.
const WEIGHTS = {
  dot: 33,
  one: 36,
  two: 8,
  three: 0.5,
  four: 11,
  six: 5,
  wicket: 5,
  wide: 3.5,
  noball: 0.7,
  bye: 0.5,
  legbye: 1.3,
};

export const OUTCOMES = Object.keys(WEIGHTS);

const BAT_RUNS = { dot: 0, one: 1, two: 2, three: 3, four: 4, six: 6 };
const WICKET_KINDS = { caught: 60, bowled: 18, lbw: 10, 'run out': 8, stumped: 4 };

function pickWeighted(weights, rng) {
  const entries = Object.entries(weights);
  let roll = rng() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [name, weight] of entries) {
    roll -= weight;
    if (roll < 0) return name;
  }
  return entries.at(-1)[0];
}

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

function pickBowler(innings, rng) {
  const bowled = (name) => innings.bowling.find((b) => b.name === name)?.balls ?? 0;
  const available = TEAMS[innings.bowlingTeam].players
    .map((p) => ({ ...p, balls: bowled(p.name) }))
    .filter((p) => p.bowls && p.name !== innings.over?.bowler && p.balls < MAX_BALLS_PER_BOWLER);
  // Use whoever has bowled least, so the side never runs out of legal options.
  const fewest = Math.min(...available.map((p) => p.balls));
  return pick(available.filter((p) => p.balls === fewest), rng).name;
}

function makeWicket(innings, bowler, rng) {
  const fielders = TEAMS[innings.bowlingTeam].players.map((p) => p.name);
  const keeper = fielders[1];
  const striker = innings.batting[innings.striker].name;
  const nonStriker = innings.batting[innings.nonStriker].name;

  // On a free hit a batter can only be run out.
  const kind = innings.freeHit ? 'run out' : pickWeighted(WICKET_KINDS, rng);
  if (kind === 'run out') {
    return { kind, playerOut: pick([striker, nonStriker], rng), fielder: pick(fielders, rng) };
  }
  const fielder = { caught: pick(fielders, rng), stumped: keeper }[kind] ?? null;
  return { kind, playerOut: striker, fielder };
}

// `outcome` forces a result, for the admin endpoint and tests.
export function nextDelivery(match, rng = Math.random, outcome = pickWeighted(WEIGHTS, rng)) {
  const innings = currentInnings(withOpenInnings(match));
  const bowler = needsNewOver(innings) ? pickBowler(innings, rng) : innings.over.bowler;

  const ball = {
    innings: innings.number,
    over: Math.floor(innings.balls / BALLS_PER_OVER) + 1,
    ball: (innings.balls % BALLS_PER_OVER) + 1,
    batter: innings.batting[innings.striker].name,
    nonStriker: innings.batting[innings.nonStriker].name,
    bowler,
    runsBat: BAT_RUNS[outcome] ?? 0,
    extras: 0,
    extraType: null,
    wicket: null,
  };

  if (outcome === 'wicket') {
    ball.wicket = makeWicket(innings, bowler, rng);
    if (ball.wicket.kind === 'run out') ball.runsBat = pick([0, 1], rng);
  } else if (outcome === 'wide') {
    Object.assign(ball, { extraType: 'wide', extras: pick([1, 1, 1, 1, 2, 5], rng) });
  } else if (outcome === 'noball') {
    Object.assign(ball, { extraType: 'noball', extras: 1, runsBat: pick([0, 0, 1, 1, 4, 6], rng) });
  } else if (outcome === 'bye' || outcome === 'legbye') {
    Object.assign(ball, { extraType: outcome, extras: pick([1, 1, 1, 2, 4], rng) });
  }
  const final = stopAtTarget(ball, innings);
  return { ...final, detail: detailOf(final, rng) };
}

// The match ends the moment the target is reached, so nothing more is run after
// that and no wicket can fall. Boundaries still count in full.
function stopAtTarget(ball, innings) {
  if (innings.target === null) return ball;
  const needed = innings.target - innings.runs;
  if (ball.wicket) return ball.runsBat >= needed ? { ...ball, runsBat: 0 } : ball;
  if (needed === 1 && ball.extraType === 'noball') return { ...ball, runsBat: 0 };
  if (needed === 1 && ball.extraType === 'wide') return { ...ball, extras: 1 };
  if (ball.runsBat < 4) ball.runsBat = Math.min(ball.runsBat, needed);
  if (ball.extraType?.endsWith('bye') && ball.extras < 4) ball.extras = Math.min(ball.extras, needed);
  return ball;
}
