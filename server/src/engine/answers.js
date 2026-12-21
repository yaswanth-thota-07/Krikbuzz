// Calculates answers about a match from its scorecard and balls. Every number an
// "Ask the match" answer contains comes from here.
import { OVERS, TEAMS } from './teams.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const score = (i) => `${i.runs}/${i.wickets} in ${i.overs} overs`;

const batted = (card) => card.innings.flatMap((i) => i.batting.filter((b) => b.status !== 'yet to bat'));
const bowled = (card) => card.innings.flatMap((i) => i.bowling);

// The rows that share the highest value.
function best(rows, value) {
  const top = Math.max(...rows.map(value));
  return { top, rows: rows.filter((row) => value(row) === top) };
}

// The innings a question means: by number, by batting team, or the current one.
function inningsFor(card, { innings, team }) {
  if (innings) return card.innings.find((i) => i.innings === innings) ?? null;
  if (team) return card.innings.find((i) => i.battingTeam === team) ?? null;
  return card.innings.at(-1);
}

const notStarted = ({ team, innings }) =>
  team ? `${team} have not batted yet in this match.` : `Innings ${innings} has not started yet.`;

// Wraps answers that are about one innings.
const forInnings = (answer) => (ctx, query) => {
  const innings = inningsFor(ctx.card, query);
  return innings ? answer(innings, ctx, query) : notStarted(query);
};

const mostHit = (field, word) => ({ card }) => {
  const { top, rows } = best(batted(card), (b) => b[field]);
  if (!top) return `Nobody has hit a ${word} yet in this match.`;
  return `${list(rows.map((b) => b.name))} ${rows.length > 1 ? 'have' : 'has'} hit the most ${word === 'six' ? 'sixes' : 'fours'}: ${top}${rows.length > 1 ? ' each' : ''}.`;
};
const totalHit = (field, word) => ({ card }, { team, innings }) => {
  const chosen = team || innings ? [inningsFor(card, { team, innings })] : card.innings;
  if (!chosen[0]) return notStarted({ team, innings });
  const count = chosen.flatMap((i) => i.batting).reduce((sum, b) => sum + b[field], 0);
  const where = chosen.length === 1 && (team || innings) ? `by ${chosen[0].battingTeam}` : 'in this match';
  return `There ${count === 1 ? 'has' : 'have'} been ${count} ${count === 1 ? word : { six: 'sixes', four: 'fours' }[word]} ${where}.`;
};

function battingLine(b) {
  if (b.status === 'yet to bat') return `${b.name} has not batted yet.`;
  const hits = `${plural(b.fours, 'four')}, ${b.sixes} ${b.sixes === 1 ? 'six' : 'sixes'}`;
  const end = b.status === 'out' ? `out: ${b.howOut}` : 'not out';
  return `${b.name} has ${plural(b.runs, 'run')} off ${plural(b.balls, 'ball')} (${hits}), strike rate ${b.strikeRate}, ${end}.`;
}
const bowlingLine = (b) =>
  `${b.name} has ${plural(b.wickets, 'wicket')} for ${plural(b.runs, 'run')} in ${b.overs} overs, economy ${b.economy}.`;

function ballLine(ball) {
  const what = ball.wicket
    ? `a wicket, ${ball.wicket.playerOut} ${ball.wicket.kind}`
    : `${plural(ball.runs, 'run')}${ball.extraType ? ` (${ball.extraType === 'noball' ? 'no-ball' : ball.extraType === 'legbye' ? 'leg bye' : ball.extraType})` : ''}`;
  return `${ball.over - 1}.${ball.ball}, ${ball.bowler} to ${ball.batter}: ${what}`;
}

// Each topic takes { card, balls, lastResult } and the query.
const TOPICS = {
  score: forInnings((i) => `${i.battingTeam} ${i.complete ? 'made' : 'are'} ${score(i)}.`),

  match_situation({ card }) {
    if (card.result) return `${card.result.text}.`;
    const i = card.innings.at(-1);
    if (i.target === null) return `${i.battingTeam} are batting first and are ${score(i)}. Nobody can be called ahead yet.`;
    if (i.complete) return `${i.battingTeam} finished on ${score(i)}.`;
    return `${i.battingTeam} are ${score(i)} and need ${plural(i.runsNeeded, 'run')} from ${plural(i.ballsLeft, 'ball')} with ${plural(10 - i.wickets, 'wicket')} left.`;
  },

  target({ card }) {
    const second = card.innings[1];
    if (second) return `The target is ${second.target}. ${second.battingTeam} need ${plural(second.runsNeeded, 'more run')}.`;
    const [first] = card.innings;
    if (first.complete) return `The target is ${first.runs + 1}.`;
    return 'There is no target yet, because the first innings is still going on.';
  },

  run_rate: forInnings((i) => `${i.battingTeam} are scoring at ${i.runRate} runs an over (${score(i)}).`),

  required_run_rate({ card }) {
    const second = card.innings[1];
    if (!second) return 'There is no required run rate yet, because the chase has not started.';
    if (second.complete) return `The chase is over. ${card.result.text}.`;
    return `${second.battingTeam} need ${second.requiredRunRate} runs an over: ${plural(second.runsNeeded, 'run')} from ${plural(second.ballsLeft, 'ball')}.`;
  },

  extras: forInnings(({ extras: e, battingTeam }) =>
    `${battingTeam} have received ${plural(e.total, 'extra')}: ${plural(e.wides, 'wide')}, ${plural(e.noBalls, 'no-ball')}, ${plural(e.byes, 'bye')} and ${plural(e.legByes, 'leg bye')}, counted in runs.`),

  top_scorer({ card }, query) {
    const chosen = query.team || query.innings ? inningsFor(card, query) : null;
    if ((query.team || query.innings) && !chosen) return notStarted(query);
    const { top, rows } = best(batted(chosen ? { innings: [chosen] } : card), (b) => b.runs);
    if (!top) return 'No batter has scored a run yet.';
    const where = chosen ? `for ${chosen.battingTeam}` : 'in this match';
    if (rows.length > 1) return `${list(rows.map((b) => b.name))} are level as top scorers ${where} with ${plural(top, 'run')} each.`;
    return `${rows[0].name} is the top scorer ${where} with ${plural(top, 'run')} off ${plural(rows[0].balls, 'ball')}.`;
  },

  top_wicket_taker({ card }) {
    const { top, rows } = best(bowled(card), (b) => b.wickets);
    if (!(top > 0)) return 'No bowler has taken a wicket yet.';
    if (rows.length > 1) return `${list(rows.map((b) => b.name))} have the most wickets, with ${top} each.`;
    return `${rows[0].name} has the most wickets: ${top} for ${plural(rows[0].runs, 'run')} in ${rows[0].overs} overs.`;
  },

  best_economy({ card }) {
    const rows = bowled(card).filter((b) => b.balls >= 6);
    if (!rows.length) return 'No bowler has finished an over yet.';
    const { rows: found } = best(rows, (b) => -b.economy);
    return `${list(found.map((b) => b.name))} ${found.length > 1 ? 'have' : 'has'} the best economy: ${found[0].economy} runs an over (at least 1 over bowled).`;
  },

  best_strike_rate({ card }) {
    const rows = batted(card).filter((b) => b.balls >= 10);
    if (!rows.length) return 'No batter has faced 10 balls yet.';
    const { rows: found } = best(rows, (b) => b.strikeRate);
    return `${list(found.map((b) => b.name))} ${found.length > 1 ? 'have' : 'has'} the best strike rate: ${found[0].strikeRate} (at least 10 balls faced).`;
  },

  most_sixes: mostHit('sixes', 'six'),
  most_fours: mostHit('fours', 'four'),
  total_sixes: totalHit('sixes', 'six'),
  total_fours: totalHit('fours', 'four'),

  player({ card }, { player }) {
    const team = TEAMS.find((t) => t.players.some((p) => p.name === player));
    if (!team) return null;
    const batting = card.innings.find((i) => i.battingTeam === team.name)?.batting.find((b) => b.name === player);
    const bowling = bowled(card).find((b) => b.name === player);
    return [batting ? battingLine(batting) : `${player} has not batted yet.`, bowling && bowlingLine(bowling)]
      .filter(Boolean)
      .join(' ');
  },

  at_the_crease({ card }) {
    const i = card.innings.at(-1);
    if (i.complete) return 'Nobody is batting right now, because the innings is over.';
    const row = (name) => i.batting.find((b) => b.name === name);
    const [on, off] = [row(i.striker), row(i.nonStriker)];
    return `${on.name} is on strike with ${plural(on.runs, 'run')} off ${plural(on.balls, 'ball')}. ${off.name} has ${plural(off.runs, 'run')} off ${plural(off.balls, 'ball')}.`;
  },

  current_bowler({ card }) {
    const i = card.innings.at(-1);
    if (!i.thisOver) return 'The first over has not started yet.';
    const row = i.bowling.find((b) => b.name === i.thisOver.bowler);
    return `${i.thisOver.complete ? 'The last over was bowled by' : 'The bowler is'} ${row.name}. ${bowlingLine(row)}`;
  },

  last_ball({ balls }) {
    return balls.length ? `Last ball: ${ballLine(balls.at(-1))}.` : 'No ball has been bowled yet in this match.';
  },

  last_wicket({ balls }) {
    const ball = balls.findLast((b) => b.wicket);
    if (!ball) return 'No wicket has fallen yet in this match.';
    return `Last wicket: ${ballLine(ball)}. ${ball.battingTeam} were ${ball.score.runs}/${ball.score.wickets}.`;
  },

  partnership({ card, balls }) {
    const i = card.innings.at(-1);
    if (i.complete) return 'There is no partnership right now, because the innings is over.';
    const own = balls.filter((b) => b.innings === i.innings);
    const since = own.slice(own.findLastIndex((b) => b.wicket) + 1);
    const runs = since.reduce((sum, b) => sum + b.runs, 0);
    return `${i.striker} and ${i.nonStriker} have added ${plural(runs, 'run')} from ${plural(since.filter((b) => b.legal).length, 'ball')}.`;
  },

  this_over: forInnings((i) => {
    if (!i.thisOver) return 'The first over has not started yet.';
    const { over, bowler, runs, balls, complete } = i.thisOver;
    return `Over ${over} by ${bowler}${complete ? '' : ' so far'}: ${balls.join(', ')}. That is ${plural(runs, 'run')}.`;
  }),

  over_runs: forInnings((i, _ctx, { over }) => {
    if (!over) return null;
    if (over > OVERS) return `A match has ${OVERS} overs an innings.`;
    const found = i.overHistory.find((o) => o.over === over);
    if (!found) return `Over ${over} of innings ${i.innings} is not finished yet.`;
    return `Over ${over} of innings ${i.innings}, by ${found.bowler}, went for ${plural(found.runs, 'run')}.`;
  }),

  most_expensive_over({ card }) {
    const overs = card.innings.flatMap((i) => i.overHistory.map((o) => ({ ...o, innings: i.innings })));
    if (!overs.length) return 'No over is finished yet.';
    const { top, rows } = best(overs, (o) => o.runs);
    const names = rows.map((o) => `over ${o.over} of innings ${o.innings} by ${o.bowler}`);
    return `The most runs in an over is ${top}: ${list(names)}.`;
  },

  previous_result({ lastResult, card }) {
    if (card.result) return `${card.result.text}.`;
    return lastResult ? `The previous match: ${lastResult.text}.` : 'No match has finished yet.';
  },

  teams: () => `${TEAMS[0].name} are playing ${TEAMS[1].name}, ${OVERS} overs a side.`,
};

export const TOPIC_NAMES = Object.keys(TOPICS);
export const PLAYER_NAMES = TEAMS.flatMap((team) => team.players.map((player) => player.name));
export const TEAM_NAMES = TEAMS.map((team) => team.name);

// Returns the answer, or null if the data cannot answer this query.
export function answer(query, context) {
  if (!Object.hasOwn(TOPICS, query.topic)) return null;
  return TOPICS[query.topic](context, query);
}
