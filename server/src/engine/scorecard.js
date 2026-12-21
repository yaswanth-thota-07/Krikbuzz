// The rules of scoring. Pure functions: no clock, no randomness, no database.
// The same balls always give the same scorecard, so a restart can rebuild the match.
import { OVERS, TEAMS } from './teams.js';

export const BALLS_PER_OVER = 6;
export const ALL_OUT = 10;

// Runs an extra costs before anyone runs. A wide or no-ball is also not a legal ball.
const PENALTY = { wide: 1, noball: 1, bye: 0, legbye: 0 };
const EXTRA_TOTAL = { wide: 'wides', noball: 'noBalls', bye: 'byes', legbye: 'legByes' };

export const isLegal = (ball) => ball.extraType !== 'wide' && ball.extraType !== 'noball';

// 27 balls -> "4.3". For display only: never do maths on the result.
export const formatOvers = (balls) =>
  `${Math.floor(balls / BALLS_PER_OVER)}.${balls % BALLS_PER_OVER}`;

const perOver = (runs, balls) =>
  balls > 0 ? Math.round((runs * BALLS_PER_OVER * 100) / balls) / 100 : 0;

function openInnings(number, battingTeam, target = null) {
  const batter = (player, i) => ({
    name: player.name,
    status: i < 2 ? 'batting' : 'yet to bat',
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    howOut: null,
  });
  return {
    number,
    battingTeam,
    bowlingTeam: 1 - battingTeam,
    target,
    runs: 0,
    wickets: 0,
    balls: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    batting: TEAMS[battingTeam].players.map(batter),
    bowling: [],
    striker: 0,
    nonStriker: 1,
    freeHit: false,
    over: null,
    overHistory: [], // runs from each finished over, used to score predictions
    complete: false,
  };
}

// The team batting first alternates, so the run number alone decides it.
export function newMatch(runId) {
  return { runId, innings: [openInnings(1, runId % 2 === 1 ? 0 : 1)], result: null };
}

export const currentInnings = (match) => match.innings.at(-1);

// Opens innings 2 once innings 1 is over. Otherwise returns the match unchanged.
export function withOpenInnings(match) {
  const first = match.innings[0];
  if (!first.complete || match.innings.length === 2) return match;
  return { ...match, innings: [first, openInnings(2, first.bowlingTeam, first.runs + 1)] };
}

export const needsNewOver = (innings) => !innings.over || innings.over.complete;

const swapEnds = (innings) => {
  [innings.striker, innings.nonStriker] = [innings.nonStriker, innings.striker];
};

function describeOut({ kind, fielder }, bowler) {
  if (kind === 'bowled') return `b ${bowler}`;
  if (kind === 'lbw') return `lbw b ${bowler}`;
  if (kind === 'stumped') return `st ${fielder} b ${bowler}`;
  if (kind === 'run out') return `run out (${fielder})`;
  return fielder === bowler ? `c & b ${bowler}` : `c ${fielder} b ${bowler}`;
}

function dismiss(innings, wicket, bowler) {
  const out = innings.batting.findIndex((b) => b.name === wicket.playerOut);
  const end = innings.striker === out ? 'striker' : 'nonStriker';
  if (innings[end] !== out) throw new Error(`${wicket.playerOut} is not at the crease`);

  innings.wickets += 1;
  Object.assign(innings.batting[out], { status: 'out', howOut: describeOut(wicket, bowler) });

  if (innings.wickets === ALL_OUT) {
    innings[end] = null;
    return;
  }
  const next = innings.batting.findIndex((b) => b.status === 'yet to bat');
  innings.batting[next].status = 'batting';
  innings[end] = next;
}

function resultOf([first, second]) {
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (second.runs >= second.target) {
    const { name } = TEAMS[second.battingTeam];
    return { winner: name, text: `${name} won by ${plural(ALL_OUT - second.wickets, 'wicket')}` };
  }
  if (second.runs === first.runs) return { winner: null, text: 'Match tied' };
  const { name } = TEAMS[first.battingTeam];
  return { winner: name, text: `${name} won by ${plural(first.runs - second.runs, 'run')}` };
}

// Returns a new match with one ball added. The input is not changed.
export function applyBall(match, ball) {
  const next = structuredClone(withOpenInnings(match));
  const innings = currentInnings(next);
  if (next.result || innings.number !== ball.innings) throw new Error('Ball is not for this innings');

  const striker = innings.batting[innings.striker];
  if (striker.name !== ball.batter) throw new Error(`Expected ${striker.name} on strike`);

  if (needsNewOver(innings)) {
    if (innings.over?.bowler === ball.bowler) throw new Error('Same bowler for two overs in a row');
    const number = Math.floor(innings.balls / BALLS_PER_OVER) + 1;
    innings.over = { number, bowler: ball.bowler, runs: 0, conceded: 0, labels: [], complete: false };
  }
  const { over } = innings;
  if (over.bowler !== ball.bowler) throw new Error('Bowler changed during an over');

  let bowler = innings.bowling.find((b) => b.name === ball.bowler);
  if (!bowler) {
    bowler = { name: ball.bowler, balls: 0, maidens: 0, runs: 0, wickets: 0 };
    innings.bowling.push(bowler);
  }

  const legal = isLegal(ball);
  const total = ball.runsBat + ball.extras;
  // Byes and leg byes are not the bowler's fault.
  const conceded = ball.extraType === 'bye' || ball.extraType === 'legbye' ? 0 : total;

  innings.runs += total;
  over.runs += total;
  over.conceded += conceded;
  bowler.runs += conceded;
  if (ball.extraType) innings.extras[EXTRA_TOTAL[ball.extraType]] += ball.extras;

  striker.runs += ball.runsBat;
  if (ball.extraType !== 'wide') striker.balls += 1; // a no-ball counts as a ball faced
  if (ball.runsBat === 4) striker.fours += 1;
  if (ball.runsBat === 6) striker.sixes += 1;

  if (legal) {
    innings.balls += 1;
    bowler.balls += 1;
  }

  // Batters change ends on odd runs, not counting the penalty for a wide or no-ball.
  let ran = ball.runsBat + ball.extras - (PENALTY[ball.extraType] ?? 0);
  // In a run-out they had crossed on the run they were attempting.
  if (ball.wicket?.kind === 'run out') ran += 1;
  if (ran % 2 === 1) swapEnds(innings);

  if (ball.wicket) {
    dismiss(innings, ball.wicket, ball.bowler);
    if (ball.wicket.kind !== 'run out') bowler.wickets += 1;
  }

  // A no-ball gives a free hit, and a wide does not use it up.
  innings.freeHit = ball.extraType === 'noball' || (innings.freeHit && ball.extraType === 'wide');
  over.labels.push(ballLabel(ball));

  if (legal && innings.balls % BALLS_PER_OVER === 0) {
    over.complete = true;
    if (over.conceded === 0) bowler.maidens += 1;
    swapEnds(innings);
  }

  const chased = innings.target !== null && innings.runs >= innings.target;
  innings.complete =
    chased || innings.wickets === ALL_OUT || innings.balls === OVERS * BALLS_PER_OVER;
  // An innings can end part-way through an over. That over still counts, with the runs it had.
  if (over.complete || innings.complete) {
    innings.overHistory.push({ over: over.number, runs: over.runs, bowler: over.bowler });
  }
  if (innings.complete && innings.number === 2) next.result = resultOf(next.innings);
  return next;
}

// Short text for the feed: "4", "W", "1wd", "2lb", "5nb".
export function ballLabel(ball) {
  if (ball.wicket) return ball.runsBat ? `${ball.runsBat}W` : 'W';
  const suffix = { wide: 'wd', noball: 'nb', bye: 'b', legbye: 'lb' }[ball.extraType] ?? '';
  return `${ball.runsBat + ball.extras}${suffix}`;
}

export function scoreOf(innings) {
  return {
    runs: innings.runs,
    wickets: innings.wickets,
    balls: innings.balls,
    overs: formatOvers(innings.balls),
    runRate: perOver(innings.runs, innings.balls),
  };
}

function inningsView(innings) {
  const ballsLeft = OVERS * BALLS_PER_OVER - innings.balls;
  const runsNeeded = innings.target === null ? null : Math.max(0, innings.target - innings.runs);
  const { wides, noBalls, byes, legByes } = innings.extras;
  return {
    innings: innings.number,
    battingTeam: TEAMS[innings.battingTeam].name,
    bowlingTeam: TEAMS[innings.bowlingTeam].name,
    ...scoreOf(innings),
    target: innings.target,
    runsNeeded,
    ballsLeft,
    requiredRunRate: runsNeeded === null ? null : perOver(runsNeeded, ballsLeft),
    striker: innings.batting[innings.striker]?.name ?? null,
    nonStriker: innings.batting[innings.nonStriker]?.name ?? null,
    freeHit: innings.freeHit,
    thisOver: innings.over && {
      over: innings.over.number,
      bowler: innings.over.bowler,
      runs: innings.over.runs,
      balls: innings.over.labels,
      complete: innings.over.complete,
    },
    extras: { ...innings.extras, total: wides + noBalls + byes + legByes },
    batting: innings.batting.map((b) => ({
      ...b,
      strikeRate: b.balls ? Math.round((b.runs * 10000) / b.balls) / 100 : 0,
    })),
    bowling: innings.bowling.map((b) => ({
      ...b,
      overs: formatOvers(b.balls),
      economy: perOver(b.runs, b.balls),
    })),
    overHistory: innings.overHistory,
    complete: innings.complete,
  };
}

// What the API returns: everything a scoreboard needs, already calculated.
export function scorecardOf(match) {
  return { runId: match.runId, innings: match.innings.map(inningsView), result: match.result };
}
