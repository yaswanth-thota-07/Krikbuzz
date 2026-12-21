// Turns one ball of the match into a short scene: who moves where and when, how the ball
// flies, when to cut the camera and what the big screen says. No 3D code in here, so the
// story can be tested against the match data.
//
// The ground: the striker is at -z and the bowler comes from +z. For a right-handed
// batter the off side is -x and the leg side is +x. The rope is 58 from the middle.

export const SCENE_SECONDS = 2.35; // a new ball comes every 2.5 s
export const CONTACT = 0.8;
export const ROPE = 58;
export const STUMPS = { striker: -10.3, bowler: 10.3 };

export const SPOTS = {
  striker: { x: 0.9, z: -8.7, ry: -1.2 },
  nonStriker: { x: 4.4, z: 8.4, ry: Math.PI + 0.35 },
  bowler: { x: -2.8, z: 18.5, ry: Math.PI },
  keeper: { x: -1.6, z: -15.4, ry: 0.1 },
};

// Angles from the middle of the pitch, where 0 is straight past the bowler.
const ZONES = {
  'mid-on': 18, 'long-on': 20, midwicket: 56, 'square leg': 90, 'fine leg': 146,
  'mid-off': -18, 'long-off': -20, cover: -56, point: -90,
};
const RADIUS = {
  'mid-on': 27, 'mid-off': 27, midwicket: 25, cover: 25, 'square leg': 26, point: 25,
  'fine leg': 45, 'long-on': 50, 'long-off': 50,
};
const FIELD = Object.keys(ZONES);
const KEEPER = 1; // place in the team list, as in the simulator

const direction = (zone) => {
  const angle = ((ZONES[zone] ?? ZONES.cover) * Math.PI) / 180;
  return { x: Math.sin(angle), z: Math.cos(angle) };
};
const facing = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
const along = (zone, radius) => {
  const d = direction(zone);
  return { x: d.x * radius, z: d.z * radius };
};

// Where each fielder stands: { name, role, x, z, ry }. The bowler and keeper have their
// own spots, and the other nine always fill the same places.
export function placeFielders(players, bowler) {
  const names = players.map((p) => p.name);
  const others = names.filter((name, i) => i !== KEEPER && name !== bowler);
  return [
    { name: bowler, role: 'bowler', ...SPOTS.bowler },
    { name: names[KEEPER], role: 'keeper', ...SPOTS.keeper },
    ...others.map((name, i) => {
      const spot = along(FIELD[i], RADIUS[FIELD[i]]);
      return { name, role: FIELD[i], ...spot, ry: facing(spot, SPOTS.striker) };
    }),
  ];
}

const BOUNCE = { yorker: -8.4, full: -5.6, 'good length': -2.6, short: 1.8 };
const HEIGHT = { yorker: 0.45, full: 0.9, 'good length': 1.5, short: 2.4 };
const SHOT_POSE = {
  driven: 'drive', pushed: 'drive', lofted: 'loft', pulled: 'pull', cut: 'cut', swept: 'sweep', flicked: 'pull',
  defended: 'defend', 'dug out': 'defend', 'driven to the fielder': 'drive', 'left alone': 'leave', missed: 'miss',
};
const FOLLOW = { drive: 'driveEnd', loft: 'loftEnd', pull: 'pullEnd', cut: 'cutEnd', sweep: 'pullEnd' };

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// `field` comes from placeFielders. Returns the whole scene.
export function direct(ball, field) {
  const { length = 'good length', shot, zone } = ball.detail ?? {};
  const at = (role) => field.find((f) => f.role === role);
  const byName = (name) => field.find((f) => f.name === name) ?? at('cover');
  const height = HEIGHT[length] ?? 1.5;
  const { wicket } = ball;
  const wide = ball.extraType === 'wide';

  const actors = new Map(); // role -> keys
  const act = (role, ...keys) => actors.set(role, [...(actors.get(role) ?? []), ...keys]);
  const scene = {
    duration: SCENE_SECONDS,
    ball: [],
    actors,
    cuts: [{ t: 0, view: 'main' }],
    breaks: null, // { t, end } when stumps are hit
    revealAt: 1.05, // when the score may change without giving the ball away
    screen: null, // { t, kind, title, detail }
    effects: [],
    sounds: [{ t: CONTACT, name: 'bat' }],
    focus: null, // a fielder whose name is worth showing
  };
  const fly = (t0, t1, from, to, lift = 0) => scene.ball.push({ t0, t1, from, to, lift });

  // The bowler runs in and lets go.
  act(
    'bowler',
    { t: 0, pose: 'ready', ...SPOTS.bowler },
    { t: 0.42, pose: 'bowl', run: true, x: -1.7, z: 10.6, ry: Math.PI },
    { t: 0.62, pose: 'bowlEnd', x: -1.5, z: 8.6, ry: Math.PI },
  );
  act('keeper', { t: 0, pose: 'crouch', ...SPOTS.keeper });
  act('striker', { t: 0, pose: 'stance', ...SPOTS.striker }, { t: 0.62, pose: 'backlift', ...SPOTS.striker });
  act('nonStriker', { t: 0, pose: 'wait', ...SPOTS.nonStriker });

  const line = wide ? (ball.seq % 2 ? -2.6 : 3.2) : 0.1;
  const release = { x: -1.2, y: 4.2, z: 10.2 };
  const bounce = { x: line * 0.7 - 0.2, y: 0.15, z: BOUNCE[length] ?? BOUNCE['good length'] };
  const bat = { x: line, y: height, z: -8.6 };
  const share = (release.z - bounce.z) / (release.z - bat.z);
  const bounceAt = 0.46 + (CONTACT - 0.46) * share;
  fly(0.46, bounceAt, release, bounce, 0.3);
  fly(bounceAt, CONTACT, bounce, bat, 0.15);

  const toKeeper = (t = 0.98) => {
    const k = at('keeper');
    const hands = { x: k.x + (wide ? line * 0.5 : 0.6), y: 1.7, z: k.z + 0.8 };
    fly(CONTACT, t, scene.ball.at(-1).to, hands);
    act('keeper', { t, pose: 'take', x: hands.x, z: k.z, ry: 0 });
    return hands;
  };
  const play = (name, after = FOLLOW[name] ?? name) =>
    act('striker', { t: CONTACT, pose: name, ...SPOTS.striker }, { t: CONTACT + 0.25, pose: after, ...SPOTS.striker });
  const silentBat = () => scene.sounds.shift();

  // Batters change ends `count` times. Returns when they finish.
  const runBetween = (count, until = 2.15) => {
    const start = CONTACT + 0.2;
    const each = (until - start) / count;
    const ends = [
      { striker: { x: 1.5, z: 8.4 }, nonStriker: { x: 3.4, z: -8.4 } },
      { striker: { x: 1.5, z: -8.4 }, nonStriker: { x: 3.4, z: 8.4 } },
    ];
    for (let i = 0; i < count; i++) {
      for (const role of ['striker', 'nonStriker']) {
        const to = ends[i % 2][role];
        const heading = to.z > 0 ? 0 : Math.PI;
        act(role, { t: start + each * (i + 1), pose: 'wait', run: true, ...to, ry: heading });
      }
    }
    return until;
  };
  // A fielder goes to the ball and picks it up.
  const fieldBall = (role, spot, t) => {
    const f = at(role);
    act(role, { t: CONTACT, pose: 'crouch', x: f.x, z: f.z, ry: f.ry }, { t, pose: 'pick', run: true, ...spot, ry: facing(f, spot) || f.ry });
  };
  const cheerBatters = (t, camera) => {
    for (const role of ['striker', 'nonStriker']) {
      const last = actors.get(role).at(-1);
      const ry = facing(last, camera);
      act(role, { t, pose: 'joy', x: last.x, z: last.z, ry }, { t: t + 0.28, pose: 'joyJump', x: last.x, z: last.z, ry });
      act(role, { t: t + 0.56, pose: 'joy', x: last.x, z: last.z, ry }, { t: t + 0.84, pose: 'joyJump', x: last.x, z: last.z, ry });
    }
  };
  // Behind the batter, looking the way the ball goes.
  const chase = (d) => ({
    view: 'chase',
    dir: d,
    from: { x: SPOTS.striker.x - d.x * 15 + d.z * 1.4, z: SPOTS.striker.z - d.z * 15 - d.x * 1.4 },
  });
  // The keeper would block that view, so he is moved at the moment of the cut.
  const clearView = (d) => {
    const { x, z, ry } = at('keeper');
    const t = CONTACT + 0.1;
    act('keeper', { t: t - 0.01, pose: 'crouch', x, z, ry }, { t, pose: 'ready', x: d.x > 0 ? 7 : -8, z: -11, ry: 0.4 });
  };

  const boundary = (where, isSix, start) => {
    const d = direction(where);
    const cut = chase(d);
    if (isSix) {
      const land = { x: d.x * 74, y: 12, z: d.z * 74 };
      fly(CONTACT, 1.72, start, land, 24);
    } else {
      const first = { x: d.x * 26, y: 0.3, z: d.z * 26 };
      fly(CONTACT, 1.12, start, first, 1.6);
      fly(1.12, 1.6, first, { x: d.x * 61, y: 0.4, z: d.z * 61 }, 0.8);
    }
    scene.cuts.push({ t: CONTACT + 0.1, ...cut });
    clearView(d);
    scene.revealAt = isSix ? 1.5 : 1.45;
    if (at(where)) {
      const f = at(where);
      const wanted = along(where, isSix ? 54 : 52);
      act(where, { t: CONTACT, pose: 'ready', x: f.x, z: f.z, ry: f.ry }, { t: 1.6, pose: isSix ? 'reach' : 'dismay', run: true, ...wanted, ry: facing({ x: 0, z: 0 }, wanted) });
    }
    act('bowler', { t: 1.5, pose: 'dismay', x: -1.2, z: 6.6, ry: facing({ x: -1.2, z: 6.6 }, cut.from) });
    return cut;
  };

  const celebrate = (t, focus) => {
    const { dir } = scene.cuts.at(-1);
    // Where the bowler ends up: in the picture, but not in front of the batter.
    const party = dir
      ? { x: SPOTS.striker.x + dir.x * 11 - dir.z * 5, z: SPOTS.striker.z + dir.z * 11 + dir.x * 5 }
      : { x: -2.7, z: -2.6 };
    scene.effects.push({ t, name: 'fallen' });
    scene.sounds.push({ t, name: 'wicket' });
    for (const f of field) {
      const keys = actors.get(f.role);
      const last = keys?.at(-1) ?? { x: f.x, z: f.z };
      const start = Math.max(t, keys?.at(-1).t ?? 0);
      if (!keys) act(f.role, { t: start, pose: 'ready', x: f.x, z: f.z, ry: f.ry });
      // Everyone runs towards the middle, except a fielder who made the catch or throw.
      const hero = f.name === focus && f.role !== 'bowler';
      const to = f.role === 'bowler' ? party : hero ? last : { x: last.x * 0.8, z: last.z * 0.8 - 1 };
      const ry = hero || f.role === 'bowler' ? facing(to, dir ? scene.cuts.at(-1).from : { x: 0, z: 14 }) : facing(last, to);
      act(f.role, { t: start + 0.34, pose: 'leap', run: !hero, x: to.x, z: to.z, ry }, { t: start + 0.62, pose: 'joy', x: to.x, z: to.z, ry });
      act(f.role, { t: start + 0.9, pose: 'leap', x: to.x, z: to.z, ry });
    }
  };

  if (wicket) {
    const { kind, fielder, playerOut } = wicket;
    let fallAt = 0.92;
    let sadRole = playerOut === ball.nonStriker ? 'nonStriker' : 'striker';
    let hero = ball.bowler;
    if (kind === 'bowled') {
      play('miss');
      silentBat();
      fly(CONTACT, fallAt, bat, { x: 0, y: 1.1, z: STUMPS.striker });
      scene.breaks = { t: fallAt, end: 'striker' };
    } else if (kind === 'lbw') {
      play('miss');
      fly(CONTACT, 0.86, bat, { x: 0.6, y: 0.9, z: -8.9 });
      fly(0.86, 1.2, { x: 0.6, y: 0.9, z: -8.9 }, { x: -1.6, y: 0.15, z: -7.4 }, 0.5);
      fallAt = 1.05;
    } else if (kind === 'stumped') {
      act('striker', { t: CONTACT, pose: 'miss', x: 0.5, z: -6.2, ry: -1 });
      silentBat();
      const hands = toKeeper(0.95);
      fallAt = 1.15;
      act('keeper', { t: fallAt, pose: 'pick', x: 0.6, z: -11.6, ry: 0 });
      fly(0.95, fallAt, hands, { x: 0, y: 1.6, z: STUMPS.striker });
      scene.breaks = { t: fallAt, end: 'striker' };
      hero = fielder;
    } else if (kind === 'caught') {
      play(SHOT_POSE[shot] ?? 'loft');
      const f = byName(fielder);
      const near = f.role === 'keeper' || f.role === 'bowler';
      const spot = f.role === 'bowler' ? { x: -1.5, z: 8.2 } : { x: f.x, z: f.z };
      const far = Math.hypot(spot.x - bat.x, spot.z - bat.z);
      fallAt = near ? 1.05 : 1.55;
      fly(CONTACT, fallAt, bat, { ...spot, y: near ? 2.2 : 3.8 }, near ? 0.6 : 6 + far * 0.25);
      act(f.role, { t: fallAt, pose: 'catch', ...spot, ry: facing(spot, SPOTS.striker) });
      hero = fielder;
      if (!near) {
        const d = { x: spot.x / Math.hypot(spot.x, spot.z), z: spot.z / Math.hypot(spot.x, spot.z) };
        scene.cuts.push({ t: CONTACT + 0.1, ...chase(d) });
        clearView(d);
      }
    } else {
      // Run out: the ball goes to the fielder, who throws down the stumps.
      play('drive');
      const f = byName(fielder);
      const spot = f.role === 'bowler' ? { x: -1.5, z: 6.5 } : { x: f.x, z: f.z };
      const attempts = ball.runsBat + 1;
      fallAt = 1.7;
      runBetween(attempts, fallAt + 0.12);
      const strikerGoesFar = attempts % 2 === 1;
      const end = (sadRole === 'striker') === strikerGoesFar ? 'bowler' : 'striker';
      fly(CONTACT, 1.25, bat, { ...spot, y: 0.6 }, 0.8);
      act(f.role, { t: 1.25, pose: 'pick', ...spot, ry: facing(spot, { x: 0, z: STUMPS[end] }) }, { t: 1.42, pose: 'throw', ...spot, ry: facing(spot, { x: 0, z: STUMPS[end] }) });
      fly(1.25, 1.42, { ...spot, y: 0.6 }, { ...spot, y: 3 }); // in the fielder's hand
      fly(1.42, fallAt, { ...spot, y: 3 }, { x: 0, y: 1.2, z: STUMPS[end] }, 1);
      scene.breaks = { t: fallAt, end };
      hero = fielder;
    }
    scene.focus = hero === ball.bowler ? null : hero;
    if (scene.cuts.length === 1 && scene.breaks?.end !== 'bowler') scene.cuts.push({ t: fallAt + 0.12, view: 'wicket' });
    celebrate(fallAt, hero);
    const last = actors.get(sadRole).at(-1);
    act(sadRole, { t: Math.max(last.t, fallAt) + 0.3, pose: 'sad', x: last.x + 1, z: last.z + 0.8, ry: 0.15 });
    scene.revealAt = fallAt + 0.1;
    scene.screen = { t: fallAt + 0.1, kind: 'out', title: 'OUT!', detail: playerOut };
  } else if (ball.runsBat === 6 || ball.runsBat === 4) {
    const six = ball.runsBat === 6;
    play(SHOT_POSE[shot] ?? (six ? 'loft' : 'drive'));
    const cut = boundary(zone ?? 'long-on', six, bat);
    cheerBatters(1.45, cut.from);
    scene.screen = { t: scene.revealAt, kind: six ? 'six' : 'four', title: six ? 'SIX!' : 'FOUR!', detail: ball.batter };
    scene.effects.push({ t: scene.revealAt, name: six ? 'fireworks' : 'confetti' });
    scene.sounds.push({ t: six ? 1.3 : 1.35, name: six ? 'roar' : 'cheer' });
    if (six) scene.sounds.push({ t: 1.55, name: 'fireworks' });
  } else if (wide || (ball.extraType && ball.runsBat === 0)) {
    silentBat();
    const passes = ball.extraType === 'bye' || ball.extraType === 'legbye' || ball.extras > 1;
    const running = ball.extras - (wide || ball.extraType === 'noball' ? 1 : 0);
    play(wide ? 'leave' : 'miss');
    if (!passes || running === 0) toKeeper();
    else if (running >= 4) boundary('fine leg', false, bat);
    else {
      const f = at('fine leg');
      fly(CONTACT, 1.7, bat, { x: f.x * 0.8, y: 0.3, z: f.z * 0.8 }, 1);
      fieldBall('fine leg', { x: f.x * 0.8, z: f.z * 0.8 }, 1.7);
      runBetween(running);
    }
    const name = { wide: 'Wide', noball: 'No-ball', bye: 'Bye', legbye: 'Leg bye' }[ball.extraType];
    scene.screen = { t: scene.revealAt, kind: 'extra', title: name, detail: plural(ball.extras, 'run') };
  } else if (ball.runsBat === 0) {
    const pose = SHOT_POSE[shot] ?? 'defend';
    play(pose, pose === 'drive' ? 'driveEnd' : pose);
    if (pose === 'leave' || pose === 'miss') {
      silentBat();
      toKeeper();
    } else if (pose === 'drive') {
      const f = at('mid-off');
      fly(CONTACT, 1.3, bat, { x: f.x, y: 0.4, z: f.z }, 0.7);
      act('mid-off', { t: 1.3, pose: 'pick', x: f.x, z: f.z, ry: f.ry });
    } else {
      fly(CONTACT, 1.25, bat, { x: -1.4, y: 0.15, z: -4.6 }, 0.4);
    }
  } else {
    // One, two or three, run between the wickets.
    const where = at(zone) ? zone : 'cover';
    play(SHOT_POSE[shot] ?? 'drive');
    const spot = along(where, ball.runsBat === 1 ? RADIUS[where] : 50);
    const t = [0, 1.45, 1.6, 1.75][ball.runsBat];
    fly(CONTACT, t, bat, { x: spot.x, y: 0.4, z: spot.z }, 1.2);
    fieldBall(where, spot, t);
    runBetween(ball.runsBat);
  }
  if (ball.extraType === 'noball' && ball.runsBat) scene.noBall = true;
  if (ball.result) scene.screen = { t: scene.revealAt + 0.3, kind: 'result', title: 'Match over', detail: ball.result.text };
  scene.sounds.sort((a, b) => a.t - b.t);
  return scene;
}

// Where the ball is at time t, or null when nobody can see it.
export function ballAt(scene, t) {
  const part = scene.ball.find((p) => t >= p.t0 && t < p.t1) ?? (t >= scene.ball.at(-1).t1 ? scene.ball.at(-1) : null);
  if (!part) return null;
  const u = Math.min(1, (t - part.t0) / (part.t1 - part.t0));
  const mix = (a, b) => a + (b - a) * u;
  return {
    x: mix(part.from.x, part.to.x),
    y: mix(part.from.y, part.to.y) + 4 * part.lift * u * (1 - u),
    z: mix(part.from.z, part.to.z),
  };
}
