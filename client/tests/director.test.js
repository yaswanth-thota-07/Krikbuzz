import { nextDelivery, OUTCOMES } from '@engine/delivery.js';
import { applyBall, currentInnings, newMatch } from '@engine/scorecard.js';
import { TEAMS } from '@engine/teams.js';
import { describe, expect, it } from 'vitest';
import { ballAt, CONTACT, direct, placeFielders, ROPE, SCENE_SECONDS, STUMPS } from '../src/stadium/director.js';

function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// Real balls from whole matches, with extra of the rare kinds.
function scenes(count) {
  const rng = seeded(11);
  const list = [];
  let match = newMatch(1);
  for (let seq = 1; list.length < count; seq++) {
    if (match.result) match = newMatch(match.runId + 1);
    const ball = { seq, ...nextDelivery(match, rng, seq % 3 ? undefined : OUTCOMES[seq % OUTCOMES.length]) };
    match = applyBall(match, ball);
    ball.result = match.result;
    const innings = match.innings[ball.innings - 1];
    const field = placeFielders(TEAMS[innings.bowlingTeam].players, ball.bowler);
    list.push({ ball, field, scene: direct(ball, field) });
  }
  return list;
}
const all = scenes(6000);
const only = (test) => all.filter(({ ball }) => test(ball));
const far = ({ x, z }) => Math.hypot(x, z);
const end = (scene) => ballAt(scene, SCENE_SECONDS);

describe('fielders', () => {
  it('puts all eleven on the field once, inside the rope', () => {
    for (const { field, ball } of all.slice(0, 500)) {
      expect(new Set(field.map((f) => f.name)).size).toBe(11);
      expect(field[0].name).toBe(ball.bowler);
      for (const f of field) expect(far(f)).toBeLessThan(ROPE);
    }
  });
});

describe('every scene', () => {
  it('fits between two balls, in order, with real numbers', () => {
    for (const { scene, ball } of all) {
      const label = JSON.stringify(ball);
      expect(scene.revealAt, label).toBeGreaterThan(CONTACT);
      expect(scene.revealAt, label).toBeLessThan(SCENE_SECONDS - 0.4);
      for (const [role, keys] of scene.actors) {
        keys.forEach((key, i) => {
          expect([key.x, key.z, key.ry, key.t].every(Number.isFinite), `${role} ${label}`).toBe(true);
          expect(key.t, `${role} ${label}`).toBeGreaterThanOrEqual(keys[i - 1]?.t ?? 0);
        });
      }
      scene.ball.forEach((part, i) => {
        if (i) expect(part.t0, label).toBeCloseTo(scene.ball[i - 1].t1);
        expect(part.t1).toBeGreaterThan(part.t0);
      });
      for (let t = 0.5; t < SCENE_SECONDS; t += 0.05) expect(ballAt(scene, t).y, label).toBeGreaterThanOrEqual(0);
    }
  });

  it('never gives the result away before it happens', () => {
    for (const { scene } of all) {
      if (scene.screen) expect(scene.screen.t).toBeGreaterThanOrEqual(scene.revealAt);
      for (const effect of scene.effects) expect(effect.t).toBeGreaterThan(CONTACT);
    }
  });
});

describe('the scene matches the ball', () => {
  it('six: over the rope in the right direction, with fireworks', () => {
    const list = only((b) => b.runsBat === 6);
    expect(list.length).toBeGreaterThan(100);
    for (const { scene, ball } of list) {
      expect(far(end(scene))).toBeGreaterThan(ROPE + 5);
      expect(end(scene).y).toBeGreaterThan(5);
      expect(scene.screen.kind).toBe(ball.result ? 'result' : 'six');
      expect(scene.effects.map((e) => e.name)).toContain('fireworks');
      if (ball.detail.zone === 'long-on') expect(end(scene).x > 0 && end(scene).z > 0).toBe(true);
      if (ball.detail.zone === 'long-off') expect(end(scene).x < 0 && end(scene).z > 0).toBe(true);
    }
  });

  it('four: along the ground to the rope', () => {
    for (const { scene } of only((b) => b.runsBat === 4)) {
      expect(far(end(scene))).toBeGreaterThan(ROPE);
      expect(end(scene).y).toBeLessThan(1);
    }
  });

  it('one, two and three: stopped inside the rope, and the batters end in the right places', () => {
    for (const { scene, ball } of only((b) => b.runsBat > 0 && b.runsBat < 4 && !b.wicket)) {
      expect(far(end(scene))).toBeLessThan(ROPE);
      const striker = scene.actors.get('striker').at(-1);
      expect(striker.z > 0).toBe(ball.runsBat % 2 === 1);
    }
  });

  it('caught: the ball ends with the fielder who took it', () => {
    const list = only((b) => b.wicket?.kind === 'caught');
    expect(list.length).toBeGreaterThan(100);
    for (const { scene, ball, field } of list) {
      const fielder = field.find((f) => f.name === ball.wicket.fielder);
      const key = scene.actors.get(fielder.role).find((k) => k.pose === 'catch');
      expect(Math.hypot(end(scene).x - key.x, end(scene).z - key.z)).toBeLessThan(0.1);
      expect(scene.breaks).toBeNull();
    }
  });

  it('bowled, stumped and run out break the stumps; caught and lbw do not', () => {
    for (const { scene, ball } of only((b) => b.wicket)) {
      const breaks = ['bowled', 'stumped', 'run out'].includes(ball.wicket.kind);
      expect(Boolean(scene.breaks), ball.wicket.kind).toBe(breaks);
      if (breaks) {
        const at = ballAt(scene, scene.breaks.t);
        expect(Math.abs(at.z - STUMPS[scene.breaks.end])).toBeLessThan(0.1);
      }
      if (!ball.result) expect(scene.screen).toMatchObject({ kind: 'out', detail: ball.wicket.playerOut });
      const role = ball.wicket.playerOut === ball.batter ? 'striker' : 'nonStriker';
      expect(scene.actors.get(role).at(-1).pose).toBe('sad');
    }
  });

  it('run out: the batter who is out was running to the broken stumps', () => {
    for (const { scene, ball } of only((b) => b.wicket?.kind === 'run out')) {
      const role = ball.wicket.playerOut === ball.batter ? 'striker' : 'nonStriker';
      const running = scene.actors.get(role).filter((k) => k.run).at(-1);
      expect(Math.sign(running.z)).toBe(Math.sign(STUMPS[scene.breaks.end]));
    }
  });

  it('works for a ball stored before shot details existed', () => {
    const { field } = all[0];
    for (const runsBat of [0, 1, 4, 6]) {
      const scene = direct({ seq: 1, batter: 'A', bowler: field[0].name, runsBat, extras: 0, extraType: null, wicket: null }, field);
      expect(Number.isFinite(end(scene).x)).toBe(true);
    }
  });
});
