import { describe, expect, it } from 'vitest';
import {
  applyBall,
  currentInnings,
  formatOvers,
  newMatch,
  scorecardOf,
  scoreOf,
  withOpenInnings,
} from '../../src/engine/scorecard.js';

const BOWLERS = ['Lakshay Rana', 'Omkar Phadke'];

// Plays one ball with whoever is on strike. Bowlers alternate each over.
function play(match, facts = {}) {
  const innings = currentInnings(withOpenInnings(match));
  const bowlers = innings.battingTeam === 0 ? BOWLERS : ['Imran Lodhi', 'Joel Pinto'];
  return applyBall(match, {
    innings: innings.number,
    batter: innings.batting[innings.striker].name,
    bowler: bowlers[Math.floor(innings.balls / 6) % 2],
    runsBat: 0,
    extras: 0,
    extraType: null,
    wicket: null,
    ...facts,
  });
}
const playAll = (match, balls) => balls.reduce(play, match);
const repeat = (n, facts = {}) => Array(n).fill(facts);
const bowled = (match) => {
  const innings = currentInnings(withOpenInnings(match));
  const playerOut = innings.batting[innings.striker].name;
  return play(match, { wicket: { kind: 'bowled', playerOut, fielder: null } });
};
const batter = (match, name) => currentInnings(match).batting.find((b) => b.name === name);
const onStrike = (match) => {
  const innings = currentInnings(match);
  return innings.batting[innings.striker].name;
};

const [A, B, C] = ['Arjun Velan', 'Rehan Qadri', 'Dev Marwah'];

describe('overs and run rate', () => {
  it.each([[0, '0.0'], [5, '0.5'], [6, '1.0'], [27, '4.3'], [120, '20.0']])(
    'shows %i balls as %s',
    (balls, text) => expect(formatOvers(balls)).toBe(text),
  );

  it('uses balls, not the decimal overs, for the run rate', () => {
    // 30 runs in 27 balls is 6.67 an over. Dividing by 4.3 would wrongly give 6.98.
    const match = playAll(newMatch(1), [...repeat(15, { runsBat: 2 }), ...repeat(12)]);
    expect(scoreOf(currentInnings(match))).toEqual({
      runs: 30, wickets: 0, balls: 27, overs: '4.3', runRate: 6.67,
    });
  });

  it('has a run rate of 0 before the first legal ball', () => {
    const match = play(newMatch(1), { extraType: 'wide', extras: 1 });
    expect(scoreOf(currentInnings(match))).toMatchObject({ runs: 1, balls: 0, runRate: 0 });
  });
});

describe('extras', () => {
  it('wide: adds runs, but no legal ball and no ball faced', () => {
    const match = play(newMatch(1), { extraType: 'wide', extras: 1 });
    expect(currentInnings(match)).toMatchObject({ runs: 1, balls: 0, extras: { wides: 1 } });
    expect(batter(match, A)).toMatchObject({ runs: 0, balls: 0 });
    expect(currentInnings(match).bowling[0]).toMatchObject({ runs: 1, balls: 0 });
    expect(onStrike(match)).toBe(A);
  });

  it('wide with one run taken: the batters change ends', () => {
    expect(onStrike(play(newMatch(1), { extraType: 'wide', extras: 2 }))).toBe(B);
  });

  it('no-ball hit for four: batter gets 4, team gets 5, no legal ball, then a free hit', () => {
    const match = play(newMatch(1), { extraType: 'noball', extras: 1, runsBat: 4 });
    expect(currentInnings(match)).toMatchObject({ runs: 5, balls: 0, freeHit: true });
    expect(batter(match, A)).toMatchObject({ runs: 4, balls: 1, fours: 1 });
  });

  it('a wide keeps the free hit and a legal ball uses it up', () => {
    let match = play(newMatch(1), { extraType: 'noball', extras: 1 });
    match = play(match, { extraType: 'wide', extras: 1 });
    expect(currentInnings(match).freeHit).toBe(true);
    expect(currentInnings(play(match)).freeHit).toBe(false);
  });

  it('leg byes: legal ball, not charged to the batter or bowler', () => {
    const match = play(newMatch(1), { extraType: 'legbye', extras: 1 });
    expect(currentInnings(match)).toMatchObject({ runs: 1, balls: 1, extras: { legByes: 1 } });
    expect(batter(match, A)).toMatchObject({ runs: 0, balls: 1 });
    expect(currentInnings(match).bowling[0].runs).toBe(0);
    expect(onStrike(match)).toBe(B);
  });

  it('an over with a wide and a no-ball takes 8 deliveries', () => {
    let match = playAll(newMatch(1), [
      { extraType: 'wide', extras: 1 }, { extraType: 'noball', extras: 1 }, ...repeat(5),
    ]);
    expect(currentInnings(match).over.complete).toBe(false);
    match = play(match);
    expect(currentInnings(match).over).toMatchObject({ complete: true, runs: 2 });
    expect(currentInnings(match).over.labels).toHaveLength(8);
  });
});

describe('strike', () => {
  it.each([[0, A], [1, B], [2, A], [3, B], [4, A], [6, A]])(
    'after %i runs, %s is on strike',
    (runsBat, name) => expect(onStrike(play(newMatch(1), { runsBat }))).toBe(name),
  );

  it('changes at the end of an over', () => {
    expect(onStrike(playAll(newMatch(1), repeat(6)))).toBe(B);
  });

  it('a single off the last ball keeps the same batter on strike', () => {
    expect(onStrike(playAll(newMatch(1), [...repeat(5), { runsBat: 1 }]))).toBe(A);
  });
});

describe('wickets', () => {
  it('bowled: the bowler gets it and the new batter is on strike', () => {
    const match = bowled(newMatch(1));
    expect(currentInnings(match)).toMatchObject({ wickets: 1, balls: 1 });
    expect(batter(match, A)).toMatchObject({ status: 'out', howOut: 'b Lakshay Rana' });
    expect(currentInnings(match).bowling[0].wickets).toBe(1);
    expect(onStrike(match)).toBe(C);
  });

  it('run out: not credited to the bowler, and completed runs count', () => {
    const wicket = { kind: 'run out', playerOut: B, fielder: 'Ishaan Deol' };
    const match = play(newMatch(1), { runsBat: 1, wicket });
    expect(currentInnings(match)).toMatchObject({ runs: 1, wickets: 1 });
    expect(currentInnings(match).bowling[0]).toMatchObject({ runs: 1, wickets: 0 });
    expect(batter(match, A).runs).toBe(1);
    // One run done and crossed on the second: Arjun is back at the striker's end.
    expect(onStrike(match)).toBe(A);
  });

  it('caught and bowled reads "c & b"', () => {
    const wicket = { kind: 'caught', playerOut: A, fielder: 'Lakshay Rana' };
    expect(batter(play(newMatch(1), { wicket }), A).howOut).toBe('c & b Lakshay Rana');
  });

  it('ends the innings at 10 wickets, and opens the next with a target', () => {
    let match = play(newMatch(1), { runsBat: 4 });
    for (let i = 0; i < 10; i++) match = bowled(match);
    expect(currentInnings(match)).toMatchObject({ wickets: 10, balls: 11, complete: true });
    expect(currentInnings(withOpenInnings(match))).toMatchObject({ number: 2, runs: 0, target: 5 });
  });
});

describe('maidens', () => {
  it('counts an over with only leg byes, but not one with a wide', () => {
    const legByes = playAll(newMatch(1), [...repeat(5), { extraType: 'legbye', extras: 1 }]);
    expect(currentInnings(legByes).bowling[0].maidens).toBe(1);
    const wide = playAll(newMatch(1), [{ extraType: 'wide', extras: 1 }, ...repeat(6)]);
    expect(currentInnings(wide).bowling[0].maidens).toBe(0);
  });
});

describe('results', () => {
  const firstInnings = (runs) => playAll(newMatch(1), [...repeat(runs, { runsBat: 1 }), ...repeat(120 - runs)]);

  it('ends the innings after 120 legal balls', () => {
    expect(currentInnings(firstInnings(10))).toMatchObject({ balls: 120, complete: true });
  });

  it('chase completed: won by wickets, and stops at once', () => {
    let match = bowled(firstInnings(10));
    match = playAll(match, [{ runsBat: 6 }, { runsBat: 6 }]);
    expect(match.result).toEqual({ winner: 'Hilltop Hawks', text: 'Hilltop Hawks won by 9 wickets' });
    expect(() => play(match)).toThrow();
  });

  it('chase can be won by a wide', () => {
    const match = playAll(firstInnings(4), [{ runsBat: 4 }, { extraType: 'wide', extras: 1 }]);
    expect(match.result.text).toBe('Hilltop Hawks won by 10 wickets');
  });

  it('chase falls short: won by runs', () => {
    const match = playAll(firstInnings(3), [{ runsBat: 2 }, ...repeat(119)]);
    expect(match.result.text).toBe('Coastal Comets won by 1 run');
  });

  it('level scores: tied', () => {
    const match = playAll(firstInnings(2), [{ runsBat: 2 }, ...repeat(119)]);
    expect(match.result).toEqual({ winner: null, text: 'Match tied' });
  });

  it('shows what the chasing team needs', () => {
    const view = scorecardOf(play(firstInnings(59), { runsBat: 4 })).innings[1];
    expect(view).toMatchObject({ target: 60, runsNeeded: 56, ballsLeft: 119, requiredRunRate: 2.82 });
  });
});

describe('safety', () => {
  it('does not change the match it is given', () => {
    const before = newMatch(1);
    const copy = structuredClone(before);
    play(before, { runsBat: 4 });
    expect(before).toEqual(copy);
  });

  it('rejects a ball that does not fit the match', () => {
    expect(() => play(newMatch(1), { batter: C })).toThrow(/on strike/);
    expect(() => play(newMatch(1), { innings: 2 })).toThrow();
  });
});
