import * as THREE from 'three';
import { POSES, runPose } from './poses.js';

export const PLAYER_SCALE = 1.75; // larger than life, so that they can be seen on a phone
const UP = new THREE.Vector3(0, 1, 0);
const SKINS = ['#8b5a3c', '#a9714b', '#6f452c', '#b98058'];
const WHITE = '#f4f4f4';
const STRIDE = 5.2; // metres of ground per stride

const smooth = (u) => u * u * (3 - 2 * u);
const a = new THREE.Vector3();
const b = new THREE.Vector3();

// A rounded bar one metre long. Its ends are flattened, because they are stretched along
// with the bar when it is fitted between two joints.
function bar(roundness, sides) {
  const geometry = new THREE.CapsuleGeometry(0.5, 1, 3, sides);
  const { position } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (Math.abs(y) > 0.5) position.setY(i, Math.sign(y) * (0.5 + (Math.abs(y) - 0.5) * roundness));
  }
  return geometry;
}

// Shapes shared by every player.
const shapes = {
  limb: bar(0.3, 8),
  body: bar(0.45, 12),
  head: new THREE.SphereGeometry(0.18, 16, 12),
  cap: new THREE.SphereGeometry(0.212, 16, 8, 0, Math.PI * 2, 0, 1.45),
  peak: new THREE.CylinderGeometry(0.17, 0.17, 0.03, 14),
  shoe: new THREE.BoxGeometry(0.16, 0.11, 0.34),
  hand: new THREE.SphereGeometry(0.09, 8, 6),
  blade: new THREE.BoxGeometry(0.2, 1, 0.075),
  grip: new THREE.CylinderGeometry(0.035, 0.035, 1, 6),
  shadow: new THREE.CircleGeometry(0.62, 16),
};
const shadowMaterial = new THREE.MeshBasicMaterial({ color: '#06230c', transparent: true, opacity: 0.32, depthWrite: false });

// Stretches a mesh between two joints.
function span(mesh, from, to, width) {
  a.fromArray(from);
  b.fromArray(to);
  const length = a.distanceTo(b) || 0.001;
  mesh.position.copy(a).lerp(b, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, b.sub(a).normalize());
  mesh.scale.set(width, length, width);
}

// `kit` is { shirt, trousers, cap }. `kind` is "batter", "keeper" or "fielder".
export class Player {
  constructor(kind, kit, index) {
    this.kind = kind;
    this.group = new THREE.Group();
    this.group.scale.setScalar(PLAYER_SCALE);
    this.materials = {
      shirt: new THREE.MeshLambertMaterial(),
      trousers: new THREE.MeshLambertMaterial(),
      cap: new THREE.MeshLambertMaterial(),
      skin: new THREE.MeshLambertMaterial({ color: SKINS[index % SKINS.length] }),
      white: new THREE.MeshLambertMaterial({ color: WHITE }),
      wood: new THREE.MeshLambertMaterial({ color: '#e8c37a' }),
      dark: new THREE.MeshLambertMaterial({ color: '#2a2a2a' }),
    };
    const { shirt, trousers, cap, skin, white, wood, dark } = this.materials;
    const padded = kind !== 'fielder';
    const add = (shape, material) => {
      const mesh = new THREE.Mesh(shape, material);
      mesh.castShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    this.parts = {
      body: add(shapes.body, shirt),
      neck: add(shapes.limb, skin),
      head: add(shapes.head, skin),
      cap: add(shapes.cap, cap),
      peak: add(shapes.peak, cap),
      legs: [0, 1].map(() => ({ thigh: add(shapes.limb, trousers), shin: add(shapes.limb, padded ? white : trousers), shoe: add(shapes.shoe, white) })),
      arms: [0, 1].map(() => ({ upper: add(shapes.limb, shirt), lower: add(shapes.limb, skin), hand: add(shapes.hand, padded ? white : skin) })),
      ...(kind === 'batter' && { grip: add(shapes.grip, dark), blade: add(shapes.blade, wood) }),
    };
    if (padded) for (const arm of this.parts.arms) arm.hand.scale.setScalar(1.45);
    this.shadow = new THREE.Mesh(shapes.shadow, shadowMaterial);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.045;
    this.group.add(this.shadow);
    this.top = 2; // height of the head, for the name tag
    this.dress(kit);
    this.shape(POSES.ready);
  }

  dress({ shirt, trousers, cap }) {
    this.materials.shirt.color.set(shirt);
    this.materials.trousers.color.set(trousers);
    this.materials.cap.color.set(cap);
  }

  place({ x, z, ry }) {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = ry;
  }

  // Puts every part where the pose says.
  shape(p) {
    const { parts } = this;
    this.current = p;
    span(parts.body, [p.hip[0], p.hip[1] - 0.02, p.hip[2]], p.chest, 0.5);
    parts.body.scale.z = 0.4;
    span(parts.neck, p.chest, p.head, 0.16);
    parts.head.position.fromArray(p.head);
    parts.cap.position.set(p.head[0], p.head[1] + 0.03, p.head[2]);
    parts.peak.position.set(p.head[0], p.head[1] + 0.06, p.head[2] + 0.13);
    [p.legL, p.legR].forEach(([knee, foot], i) => {
      const side = i ? 0.12 : -0.12;
      const { thigh, shin, shoe } = parts.legs[i];
      span(thigh, [p.hip[0] + side, p.hip[1] - 0.02, p.hip[2]], knee, 0.25);
      span(shin, knee, foot, this.kind === 'fielder' ? 0.19 : 0.25);
      shoe.position.set(foot[0], foot[1] - 0.02, foot[2] + 0.07);
    });
    [p.armL, p.armR].forEach(([elbow, hand], i) => {
      const side = i ? 0.25 : -0.25;
      const { upper, lower, hand: glove } = parts.arms[i];
      span(upper, [p.chest[0] + side, p.chest[1] + 0.04, p.chest[2]], elbow, 0.19);
      span(lower, elbow, hand, 0.14);
      glove.position.fromArray(hand);
    });
    if (parts.blade && p.bat) {
      const [grip, toe] = p.bat;
      const middle = grip.map((v, i) => v + (toe[i] - v) * 0.3);
      span(parts.grip, grip, middle, 1);
      span(parts.blade, middle, toe, 1);
    }
    this.top = p.head[1];
    this.shadow.position.set(p.hip[0], 0.045, p.hip[2]);
  }

  // Shows the moment t of a list of keys from the director. `from` is how the player was
  // standing before the scene, so that one scene flows into the next.
  play(keys, t, from) {
    let i = keys.findIndex((key) => key.t > t);
    if (i === -1) i = keys.length;
    const before = keys[i - 1];
    const next = keys[i];
    if (!before) return;
    // A changed pose is reached at the time of its key, over the last quarter second.
    let u = 0;
    if (next) u = next.run ? (t - before.t) / (next.t - before.t) : Math.max(0, 1 - (next.t - t) / Math.min(0.25, next.t - before.t));
    const eased = next?.run ? u : smooth(u);
    const target = next ?? before;
    const x = before.x + (target.x - before.x) * eased;
    const z = before.z + (target.z - before.z) * eased;
    const running = next?.run && Math.hypot(next.x - before.x, next.z - before.z) > 1.5;
    this.place({ x, z, ry: running ? Math.atan2(next.x - before.x, next.z - before.z) : turn(before.ry, target.ry, eased) });

    let shape;
    if (running) {
      const distance = Math.hypot(x - before.x, z - before.z);
      shape = runPose(distance / STRIDE, this.kind === 'batter');
      const left = next.t - t;
      if (left < 0.12) shape = mix(shape, POSES[next.pose], 1 - left / 0.12);
    } else {
      shape = mix(POSES[before.pose], POSES[target.pose], eased);
    }
    if (from && t < 0.25) shape = mix(from, shape, smooth(t / 0.25));
    this.shape(shape);
  }
}

const turn = (from, to, u) => {
  const gap = ((((to - from + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
  return from + gap * u;
};
const mixPoint = (p, q, u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u];
const mixPair = (p, q, u) => [mixPoint(p[0], q[0], u), mixPoint(p[1], q[1], u)];

function mix(p, q, u) {
  if (u <= 0) return p;
  if (u >= 1) return q;
  const bat = p.bat && q.bat ? mixPair(p.bat, q.bat, u) : (q.bat ?? p.bat);
  return {
    hip: mixPoint(p.hip, q.hip, u), chest: mixPoint(p.chest, q.chest, u), head: mixPoint(p.head, q.head, u),
    legL: mixPair(p.legL, q.legL, u), legR: mixPair(p.legR, q.legR, u),
    armL: mixPair(p.armL, q.armL, u), armR: mixPair(p.armR, q.armR, u),
    bat,
  };
}
