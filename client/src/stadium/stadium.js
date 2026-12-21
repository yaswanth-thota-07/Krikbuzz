// Runs the 3D ground: takes balls, plays their scenes and draws them.
import { currentInnings } from '@engine/scorecard.js';
import { TEAMS } from '@engine/teams.js';
import * as THREE from 'three';
import { ballAt, CONTACT, direct, placeFielders, SPOTS } from './director.js';
import { Effects } from './effects.js';
import { BigScreen, buildGround, Crowd, glowTexture, Stumps } from './ground.js';
import { Player, PLAYER_SCALE } from './player.js';
import { Sound } from './sound.js';

const KITS = [
  { shirt: '#ffbe0b', trousers: '#1c2f8c', cap: '#14226b' },
  { shirt: '#d62839', trousers: '#5c1220', cap: '#8c1626' },
];
const EXCITEMENT = { six: 1.5, four: 1, out: 1.2, result: 1.5 };
const MAIN = { at: [3.2, 9, 33], look: [0.4, 9, -30], pivot: [0, -4] };
const WICKET = { at: [3.6, 6, 15], look: [-0.6, 13, -88], pivot: [0, -6] };
const CAPTION = 76; // pixels at the bottom that are covered by the line about the ball
const SHORT = 380; // a stadium lower than this has no such line
const SLOW_MS = 30; // a frame that takes longer than this is not smooth

function viewOf({ view, dir, from }) {
  if (view === 'main') return MAIN;
  if (view === 'wicket') return WICKET;
  return {
    at: [from.x, 5, from.z],
    look: [from.x + dir.x * 92, 15.5, from.z + dir.z * 92],
    pivot: [SPOTS.striker.x, SPOTS.striker.z],
  };
}

export class Stadium {
  #frame = 0;
  #running = false;
  #last = 0;
  #clock = 0;
  #scene = null; // the scene being played
  #sceneTime = 0;
  #next = null; // the match after this ball, shown once the ball is over
  #card = null;
  #yaw = 0;
  #excited = 0;
  #slowFrames = 0;
  #frames = 0;
  #quality = 2;
  #cleanUp = [];

  // `labels` is an empty element over the canvas. `onReveal(card, ball)` is called when
  // the result of a ball may be shown elsewhere on the page.
  constructor({ canvas, labels, audio, onReveal, onLost, calm }) {
    this.canvas = canvas;
    this.onReveal = onReveal;
    this.calm = calm; // the fan has asked for less motion
    this.sound = new Sound(audio);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.world = new THREE.Scene();
    this.world.background = new THREE.Color('#0b1338');
    this.world.fog = new THREE.Fog('#141f58', 120, 290);
    this.world.add(new THREE.HemisphereLight('#c4d0ff', '#3a6a3a', 2.1));
    const light = new THREE.DirectionalLight('#fff6e0', 2.8);
    light.position.set(-28, 55, 30);
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    Object.assign(light.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, far: 130 });
    light.shadow.bias = -0.0006;
    this.world.add(light);

    const glow = glowTexture();
    this.stage = new THREE.Group(); // turns with the camera
    this.world.add(this.stage);
    buildGround(this.world, glow);
    this.crowd = new Crowd(this.world);
    this.screen = new BigScreen(this.stage);
    this.stumps = { striker: new Stumps(this.world, -10.3), bowler: new Stumps(this.world, 10.3) };
    this.effects = new Effects(this.world, this.stage, glow);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff4e0' }));
    this.world.add(this.ball);
    this.camera = new THREE.PerspectiveCamera(54, 1, 0.5, 400);

    this.batters = [0, 1].map((i) => new Player('batter', KITS[0], i + 1));
    this.fielders = Array.from({ length: 11 }, (_, i) => new Player(i === 1 ? 'keeper' : 'fielder', KITS[1], i));
    for (const player of [...this.batters, ...this.fielders]) this.world.add(player.group);
    this.tags = ['striker', 'bowler', 'nonStriker', 'focus'].map((id) => {
      const element = document.createElement('span');
      element.className = `stadium-tag stadium-tag-${id}`;
      labels.append(element);
      return { id, element };
    });

    this.#listen(canvas, 'webglcontextlost', (event) => {
      event.preventDefault();
      this.setActive(false);
      onLost();
    });
    this.#dragging(canvas);
    const observer = new ResizeObserver(() => this.#resize());
    observer.observe(canvas.parentElement);
    this.#cleanUp.push(() => observer.disconnect());
    this.#resize();
  }

  // Shows a match without playing anything, when the stadium opens or comes back.
  show(card, ball) {
    this.#scene = null;
    this.#next = null;
    this.#settle(card);
    if (ball) this.#stand(ball);
    this.#look(MAIN);
    this.onReveal(card, ball);
  }

  // Plays one ball. A ball still being played is cut short, so that the stadium never
  // falls behind the match.
  play(ball, card) {
    this.#reveal();
    if (this.#next) this.#settle(this.#next.card);
    this.#next = { card, ball, revealed: false };
    this.#stand(ball);
    this.#scene = direct(ball, this.field);
    this.#sceneTime = 0;
    this.#look(MAIN);
    this.#pending = {
      cuts: this.#scene.cuts.slice(1),
      sounds: [...this.#scene.sounds],
      screen: this.#scene.screen,
    };
  }
  #pending = null;

  setMuted(muted) {
    this.sound.setMuted(muted);
  }

  // Stops all work while nobody can see the stadium.
  setActive(active) {
    this.sound.setPlaying(active);
    if (active === this.#running) return;
    this.#running = active;
    cancelAnimationFrame(this.#frame);
    if (active) {
      this.#last = performance.now();
      this.#frame = requestAnimationFrame(this.#tick);
    }
  }

  // Turns the view around the pitch.
  turn(radians) {
    this.#yaw += radians;
    this.#look();
  }

  dispose() {
    this.setActive(false);
    this.sound.close();
    this.#cleanUp.forEach((work) => work());
    this.world.traverse((object) => {
      object.geometry?.dispose();
      for (const material of [object.material].flat()) {
        material?.map?.dispose();
        material?.dispose();
      }
    });
    this.renderer.dispose();
    this.tags.forEach(({ element }) => element.remove());
  }

  // Puts everyone in place for a ball, and remembers who is who.
  #stand(ball) {
    const innings = this.#card.innings[ball.innings - 1] ?? currentInnings(this.#card);
    const [batting, bowling] = [innings.battingTeam, innings.bowlingTeam];
    // Keep each batter in the same body when they change ends.
    if (this.batters[0].name === ball.nonStriker || this.batters[1].name === ball.batter) this.batters.reverse();
    const [striker, nonStriker] = this.batters;
    striker.name = ball.batter;
    nonStriker.name = ball.nonStriker;
    this.field = placeFielders(TEAMS[bowling].players, ball.bowler);
    this.roles = new Map([['striker', striker], ['nonStriker', nonStriker]]);
    this.field.forEach((spot, i) => {
      const player = this.fielders[i];
      player.name = spot.name;
      player.home = spot;
      this.roles.set(spot.role, player);
    });
    for (const player of this.batters) player.dress(KITS[batting]);
    for (const player of this.fielders) player.dress(KITS[bowling]);
    for (const player of this.roles.values()) player.from = player.current;
    striker.home = SPOTS.striker;
    nonStriker.home = SPOTS.nonStriker;
    this.#pose(0);
  }

  #pose(t) {
    for (const [role, player] of this.roles) {
      const waiting = { striker: 'stance', nonStriker: 'wait', keeper: 'crouch' }[role] ?? 'ready';
      const keys = this.#scene?.actors.get(role) ?? [{ t: 0, pose: waiting, ...player.home }];
      player.play(keys, t, this.#scene ? player.from : null);
    }
  }

  #reveal() {
    if (!this.#next || this.#next.revealed) return;
    this.#next.revealed = true;
    this.#statsCard = this.#next.card;
    this.onReveal(this.#next.card, this.#next.ball);
  }
  #statsCard = null;

  // The match as it stands, on the big screen and the name tags.
  #settle(card) {
    this.#card = card;
    this.#statsCard = card;
    const innings = currentInnings(card);
    const { runs, wickets, balls, target } = innings;
    const overs = `${Math.floor(balls / 6)}.${balls % 6}`;
    const rate = balls ? ((runs * 6) / balls).toFixed(2) : '0.00';
    const note = target === null ? `Run rate ${rate}` : card.result ? card.result.text : `Target ${target}`;
    this.screen.showScore({ team: TEAMS[innings.battingTeam].name, runs, wickets, overs, note });
  }

  #tick = (now) => {
    if (!this.#running) return;
    this.#frame = requestAnimationFrame(this.#tick);
    const elapsed = now - this.#last;
    this.#last = now;
    this.#adapt(elapsed);
    const delta = Math.min(elapsed, 250) / 1000;
    this.#clock += delta;
    if (this.#scene) this.#advance(delta);
    this.#excited = Math.max(0.06, this.#excited - delta * 0.55);
    this.crowd.update(this.#clock, this.calm ? 0 : this.#excited);
    this.renderer.render(this.world, this.camera);
    this.#drawTags();
  };

  #advance(delta) {
    const scene = this.#scene;
    this.#sceneTime += delta;
    const t = this.#sceneTime;
    const { cuts, sounds, screen } = this.#pending;
    while (sounds.length && sounds[0].t <= t) this.sound.play(sounds.shift().name);
    if (cuts.length && cuts[0].t <= t) this.#look(viewOf(cuts.shift()));
    if (t >= scene.revealAt) this.#reveal();
    if (screen && t >= screen.t) {
      this.screen.showMoment(screen);
      this.#excited = Math.max(this.#excited, EXCITEMENT[screen.kind] ?? 0.1);
      this.#pending.screen = null;
    }

    this.#pose(Math.min(t, scene.duration));
    const ball = ballAt(scene, t);
    this.ball.visible = ball !== null;
    if (ball) this.ball.position.set(ball.x, ball.y, ball.z);
    for (const [end, stumps] of Object.entries(this.stumps)) {
      stumps.show(scene.breaks?.end === end ? t - scene.breaks.t : -1);
    }
    const since = (name) => {
      const effect = scene.effects.find((e) => e.name === name);
      return effect && t >= effect.t && !this.calm ? t - effect.t : null;
    };
    const shot = scene.ball.find((part) => part.t0 >= CONTACT);
    const big = scene.effects.some((e) => e.name === 'fireworks' || e.name === 'confetti');
    this.effects.update(
      { fireworks: since('fireworks'), confetti: since('confetti') },
      // It starts a little after the bat, because up close the glow would hide the batter.
      big && shot && t > shot.t0 + 0.12 ? (share) => ballAt(scene, Math.max(shot.t0 + 0.12, t - share * 0.4)) : null,
    );

    if (t < scene.duration) return;
    this.#settleAfter ??= t;
    // A result stays on the screen a little longer if the next ball is late.
    if (t - this.#settleAfter > 0.6) {
      this.#settleAfter = null;
      this.#settle(this.#next.card);
      this.#next = null;
      this.#scene = null;
      this.ball.visible = false;
      this.effects.update({ fireworks: null, confetti: null }, null);
    }
  }
  #settleAfter = null;

  #look(view = this.view) {
    this.view = view;
    const turned = ([x, y, z]) => {
      const [px, pz] = view.pivot;
      const [cos, sin] = [Math.cos(this.#yaw), Math.sin(this.#yaw)];
      return [px + (x - px) * cos + (z - pz) * sin, y, pz - (x - px) * sin + (z - pz) * cos];
    };
    const at = turned(view.at);
    const look = turned(view.look);
    this.camera.position.set(...at);
    this.camera.lookAt(...look);
    this.stage.rotation.y = Math.atan2(at[0] - look[0], at[2] - look[2]);
  }

  // Names over the players. If two would overlap, the more important one stays.
  #drawTags() {
    const batting = currentInnings(this.#statsCard ?? this.#card);
    const runsOf = (name) => {
      const row = batting.batting.find((b) => b.name === name);
      return row ? `${name} ${row.runs} (${row.balls})` : name;
    };
    // The fielder is named only when the ball is on its way, or it would give away a catch.
    const inPlay = this.#scene && this.#sceneTime > CONTACT + 0.35;
    const roleOf = { focus: inPlay ? this.field.find((f) => f.name === this.#scene.focus)?.role : null };
    const shown = [];
    for (const { id, element } of this.tags) {
      const role = id in roleOf ? roleOf[id] : id;
      const player = role && this.roles.get(role);
      let visible = Boolean(player);
      if (visible) {
        const text = id === 'striker' || id === 'nonStriker' ? runsOf(player.name) : player.name;
        if (element.textContent !== text) {
          element.textContent = text;
          element.width = 0;
        }
        element.width ||= element.offsetWidth;
        const point = player.group.position.clone();
        point.y = (player.top + 0.5) * PLAYER_SCALE;
        point.project(this.camera);
        const x = ((point.x + 1) / 2) * this.width;
        const y = ((1 - point.y) / 2) * this.height;
        const half = element.width / 2;
        const box = { left: Math.min(Math.max(x - half, 6), this.width - element.width - 6), top: y - 30 };
        visible =
          point.z < 1 && x > 0 && x < this.width && y > 60 && y < this.height - (this.height < SHORT ? 40 : 130) &&
          !shown.some((s) => box.left < s.left + s.width + 4 && box.left + element.width + 4 > s.left && Math.abs(box.top - s.top) < 27);
        if (visible) {
          shown.push({ ...box, width: element.width });
          element.style.transform = `translate(${Math.round(box.left)}px, ${Math.round(box.top)}px)`;
        }
      }
      element.style.visibility = visible ? 'visible' : 'hidden';
    }
  }

  // Slow phones get a simpler picture, in steps, until it runs smoothly.
  #adapt(elapsed) {
    if (elapsed > 1000) return; // the page was in the background
    this.#frames += 1;
    if (elapsed > SLOW_MS) this.#slowFrames += 1;
    if (this.#frames < 45) return;
    if (this.#slowFrames > 25 && this.#quality > 0) {
      this.#quality -= 1;
      this.renderer.shadowMap.enabled = false;
      this.world.traverse((object) => {
        if (object.isLight) object.castShadow = false;
        if (object.material) for (const material of [object.material].flat()) material.needsUpdate = true;
      });
      this.crowd.thin(this.#quality ? 0.8 : 0.5);
      this.#resize();
    }
    this.#frames = 0;
    this.#slowFrames = 0;
  }

  #resize() {
    const { clientWidth, clientHeight } = this.canvas.parentElement;
    if (!clientWidth || !clientHeight) return; // hidden behind another tab
    this.width = clientWidth;
    this.height = clientHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, [0.8, 1.25, 2][this.#quality]));
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    // Moves the picture up, so that the caption does not hide the players.
    this.camera.setViewOffset(clientWidth, clientHeight, 0, clientHeight < SHORT ? 0 : CAPTION / 2, clientWidth, clientHeight);
  }

  #listen(target, type, handler) {
    target.addEventListener(type, handler);
    this.#cleanUp.push(() => target.removeEventListener(type, handler));
  }

  #dragging(canvas) {
    let from = null;
    this.#listen(canvas, 'pointerdown', (event) => {
      from = event.clientX;
      canvas.setPointerCapture(event.pointerId);
    });
    this.#listen(canvas, 'pointermove', (event) => {
      if (from === null) return;
      this.turn((from - event.clientX) * -0.006);
      from = event.clientX;
    });
    for (const type of ['pointerup', 'pointercancel']) this.#listen(canvas, type, () => (from = null));
    this.#listen(canvas, 'keydown', (event) => {
      const step = { ArrowLeft: -0.2, ArrowRight: 0.2 }[event.key];
      if (!step) return;
      event.preventDefault();
      this.turn(step);
    });
  }
}
