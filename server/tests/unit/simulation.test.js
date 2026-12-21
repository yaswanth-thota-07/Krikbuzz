import { describe, expect, it } from 'vitest';
import { nextDelivery } from '../../src/engine/delivery.js';
import { applyBall, currentInnings, newMatch, scorecardOf } from '../../src/engine/scorecard.js';
import { seededRng } from '../helpers/rng.js';

const sum = (list, field) => list.reduce((total, item) => total + field(item), 0);

function playMatch(seed) {
  const rng = seededRng(seed);
  let match = newMatch(seed);
  const balls = [];
  while (!match.result) {
    const freeHit = currentInnings(match).freeHit;
    const ball = nextDelivery(match, rng);
    match = applyBall(match, ball);
    balls.push({ ...ball, freeHit });
  }
  return { match, balls };
}

describe('300 random matches', () => {
  const matches = Array.from({ length: 300 }, (_, i) => playMatch(i + 1));

  it('every scorecard agrees with a separate recount of its balls', () => {
    for (const { match, balls } of matches) {
      for (const innings of scorecardOf(match).innings) {
        const own = balls.filter((b) => b.innings === innings.innings);
        const legal = own.filter((b) => !['wide', 'noball'].includes(b.extraType));
        const wickets = own.filter((b) => b.wicket);
        expect(innings.runs).toBe(sum(own, (b) => b.runsBat + b.extras));
        expect(innings.balls).toBe(legal.length);
        expect(innings.wickets).toBe(wickets.length);

        // Batters plus extras equals the total. Bowlers' runs plus byes equals it too.
        const { extras } = innings;
        expect(sum(innings.batting, (b) => b.runs) + extras.total).toBe(innings.runs);
        expect(sum(innings.bowling, (b) => b.runs) + extras.byes + extras.legByes).toBe(innings.runs);
        expect(sum(innings.bowling, (b) => b.balls)).toBe(innings.balls);
        expect(sum(innings.bowling, (b) => b.wickets)).toBe(
          wickets.filter((b) => b.wicket.kind !== 'run out').length,
        );
        for (const b of innings.batting) {
          expect(b.runs).toBe(sum(own.filter((x) => x.batter === b.name), (x) => x.runsBat));
        }
      }
    }
  });

  it('every innings ends for a valid reason', () => {
    for (const { match } of matches) {
      const [first, second] = match.innings;
      expect(first.wickets === 10 || first.balls === 120).toBe(true);
      expect(second.wickets === 10 || second.balls === 120 || second.runs >= second.target).toBe(true);
      expect(second.target).toBe(first.runs + 1);
    }
  });

  it('no bowler exceeds 4 overs, and free hits only allow run-outs', () => {
    for (const { match, balls } of matches) {
      for (const innings of match.innings) {
        for (const b of innings.bowling) expect(b.balls).toBeLessThanOrEqual(24);
      }
      for (const b of balls) if (b.freeHit && b.wicket) expect(b.wicket.kind).toBe('run out');
    }
  });

  it('the winning ball never includes a wicket or needless running', () => {
    for (const { match, balls } of matches) {
      const last = balls.at(-1);
      const chase = match.innings[1];
      if (chase.runs < chase.target) continue;
      expect(last.wicket).toBeNull();
      const boundary = last.runsBat >= 4 || last.extras >= 4;
      if (!boundary && last.extraType !== 'wide' && last.extraType !== 'noball') {
        expect(chase.runs).toBe(chase.target);
      }
    }
  });

  it('the scores look like T20', () => {
    const average = sum(matches, ({ match }) => match.innings[0].runs) / matches.length;
    expect(average).toBeGreaterThan(130);
    expect(average).toBeLessThan(185);
  });
});
