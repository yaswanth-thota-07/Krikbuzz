// Finds what was worth remembering in an innings. Every number in an innings summary
// comes from here. The AI only chooses between these facts and phrases them.
import { formatOvers } from './scorecard.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const sixes = (n) => `${n} ${n === 1 ? 'six' : 'sixes'}`;
const top = (rows, value) => rows.reduce((a, b) => (value(b) > value(a) ? b : a));

function topBatter({ batting, battingTeam }) {
  const b = top(batting.filter((x) => x.status !== 'yet to bat'), (x) => x.runs * 1000 - x.balls);
  const milestone = b.runs >= 100 ? ', a century' : b.runs >= 50 ? ', a half-century' : '';
  const hits = b.fours || b.sixes ? `, with ${plural(b.fours, 'four')} and ${sixes(b.sixes)}` : '';
  return {
    id: 'top_batter',
    team: battingTeam,
    players: [b.name],
    text: `${b.name} top-scored with ${plural(b.runs, 'run')} off ${plural(b.balls, 'ball')}${milestone}${hits}.`,
  };
}

function bestBowler({ bowling, bowlingTeam }) {
  const b = top(bowling, (x) => x.wickets * 1000 - x.runs);
  if (!b.wickets) return null;
  return {
    id: 'best_bowler',
    team: bowlingTeam,
    players: [b.name],
    text: `${b.name} took ${plural(b.wickets, 'wicket')} for ${plural(b.runs, 'run')} in ${b.overs} overs.`,
  };
}

// A different bowler from the one with the most wickets, so the two never repeat.
function tightBowler({ bowling, bowlingTeam }, taken) {
  const rows = bowling.filter((b) => b.balls >= 12 && b.name !== taken);
  if (!rows.length) return null;
  const b = top(rows, (x) => -x.economy);
  return {
    id: 'tight_bowling',
    team: bowlingTeam,
    players: [b.name],
    text: `${b.name} gave away only ${b.economy} runs an over, with ${plural(b.runs, 'run')} from ${b.overs} overs.`,
  };
}

function bestPartnership({ battingTeam }, balls) {
  const stands = [];
  let stand = null;
  for (const ball of balls) {
    stand ??= { runs: 0, balls: 0, players: [ball.batter, ball.nonStriker] };
    stand.runs += ball.runs;
    stand.balls += ball.legal ? 1 : 0;
    if (ball.wicket) {
      stands.push(stand);
      stand = null;
    }
  }
  if (stand) stands.push(stand);
  const best = top(stands, (s) => s.runs);
  if (best.runs < 20) return null;
  return {
    id: 'partnership',
    team: battingTeam,
    players: best.players,
    text: `${best.players.join(' and ')} put on ${best.runs} runs together from ${plural(best.balls, 'ball')}.`,
  };
}

function biggestOver({ overHistory, battingTeam }) {
  const o = top(overHistory, (x) => x.runs);
  return {
    id: 'biggest_over',
    team: battingTeam,
    players: [o.bowler],
    text: `Over ${o.over}, bowled by ${o.bowler}, was the most expensive, with ${plural(o.runs, 'run')}.`,
  };
}

// The most wickets that fell within 12 legal balls, if that was at least 3.
function collapse({ battingTeam }, balls) {
  const falls = [];
  let legal = 0;
  for (const ball of balls) {
    legal += ball.legal ? 1 : 0;
    if (ball.wicket) falls.push({ legal, score: ball.score });
  }
  let best = [];
  falls.forEach((fall, i) => {
    const group = falls.slice(i).filter((f) => f.legal - fall.legal < 12);
    if (group.length > best.length) best = group;
  });
  if (best.length < 3) return null;
  const span = best.at(-1).legal - best[0].legal + 1;
  const { runs, wickets } = best.at(-1).score;
  return {
    id: 'quick_wickets',
    team: battingTeam,
    players: [],
    text: `${best.length} wickets fell within ${span} balls, leaving ${battingTeam} at ${runs}/${wickets}.`,
  };
}

function boundaries({ batting, battingTeam }) {
  const count = (field) => batting.reduce((sum, b) => sum + b[field], 0);
  return {
    id: 'boundaries',
    team: battingTeam,
    players: [],
    text: `${battingTeam} hit ${plural(count('fours'), 'four')} and ${sixes(count('sixes'))}.`,
  };
}

// `card` is a scorecard and `balls` are the balls of that run. Returns the outcome of the
// innings and the facts for highlights, the most interesting first. There are always at
// least 3: the top batter, the biggest over and the boundaries.
export function inningsFacts(card, balls, number) {
  const innings = card.innings.find((i) => i.innings === number);
  const own = balls.filter((ball) => ball.innings === number);
  const { battingTeam, runs, wickets, target } = innings;

  const outcome = [`${battingTeam} made ${runs}/${wickets} in ${formatOvers(innings.balls)} overs.`];
  if (target === null) outcome.push(`${innings.bowlingTeam} need ${runs + 1} runs to win.`);
  else outcome.push(`They were chasing ${target}.`, `${card.result.text}.`);

  const bowler = bestBowler(innings);
  const facts = [
    topBatter(innings),
    bowler,
    bestPartnership(innings, own),
    collapse(innings, own),
    biggestOver(innings),
    boundaries(innings),
    tightBowler(innings, bowler?.players[0]),
  ];
  return {
    battingTeam,
    outcome: { text: outcome.join(' '), team: `${battingTeam}, ${innings.bowlingTeam}`, players: [] },
    facts: facts.filter(Boolean),
  };
}
