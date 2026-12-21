// The ground, the stands, the crowd and the big screen.
import * as THREE from 'three';
import { ROPE, STUMPS } from './director.js';

const FONT = "'Anek Latin Variable', system-ui, sans-serif";
const CROWD_COLOURS = ['#ffbe0b', '#ffbe0b', '#f6d365', '#c8202f', '#e2574c', '#ffffff', '#dfe6ff', '#3a56d8', '#8b5a3c', '#22357a'];
const ROWS = 11;
const TIERS = [{ radius: 66, y: 2.4 }, { radius: 87, y: 17.5 }];

// The same "random" ground every time.
function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function flat(mesh, y) {
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
}

function turfTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const g = canvas.getContext('2d');
  for (let i = 16; i > 0; i--) {
    g.fillStyle = i % 2 ? '#3f9a45' : '#358a3c';
    g.beginPath();
    g.arc(256, 256, i * 16, 0, Math.PI * 2);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(0.25, 'rgba(255,255,255,.55)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export function buildGround(scene, glow) {
  const lambert = (color, more) => new THREE.MeshLambertMaterial({ color, ...more });
  const add = (geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };

  const turf = flat(add(new THREE.CircleGeometry(66, 72), new THREE.MeshLambertMaterial({ map: turfTexture() })), 0);
  const pitch = flat(add(new THREE.PlaneGeometry(4.6, 25), lambert('#d8bd86')), 0.03);
  turf.receiveShadow = pitch.receiveShadow = true;
  for (const z of [-8.9, 8.9]) flat(add(new THREE.PlaneGeometry(4.4, 0.16), lambert('#fff')), 0.05).position.z = z;
  add(new THREE.TorusGeometry(ROPE, 0.35, 6, 120), lambert('#fff', { emissive: '#777' }), 0, 0.35).rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(62, 62, 2.2, 96, 1, true), lambert('#1c2f8c', { side: THREE.BackSide, emissive: '#16256e' }), 0, 1.1);
  add(new THREE.TorusGeometry(62, 0.16, 5, 120), new THREE.MeshBasicMaterial({ color: '#ffbe0b' }), 0, 2.3).rotation.x = Math.PI / 2;

  // Both tiers are one stepped shape, spun around the middle.
  const profile = [new THREE.Vector2(62.5, 0)];
  for (const { radius, y } of TIERS) {
    for (let row = 0; row < ROWS; row++) {
      profile.push(new THREE.Vector2(radius + row * 1.7, y + row * 1.25 - 1.25), new THREE.Vector2(radius + row * 1.7, y + row * 1.25));
    }
    profile.push(new THREE.Vector2(radius + ROWS * 1.7, y + (ROWS - 1) * 1.25));
  }
  add(new THREE.LatheGeometry(profile, 72), lambert('#141d52', { side: THREE.DoubleSide, flatShading: true }));
  flat(add(new THREE.RingGeometry(94, 116, 72), new THREE.MeshBasicMaterial({ color: '#3a4f9e', side: THREE.DoubleSide })), 38);

  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    const [x, z] = [Math.sin(angle) * 108, Math.cos(angle) * 108];
    add(new THREE.CylinderGeometry(0.8, 1.2, 70, 6), lambert('#aab4dd'), x, 35, z);
    const lamps = add(new THREE.BoxGeometry(16, 9, 1), new THREE.MeshBasicMaterial({ color: '#fff', fog: false }), x, 72, z);
    lamps.lookAt(0, 0, 0);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#aebfff', blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6, fog: false }));
    halo.position.set(x * 0.97, 71, z * 0.97);
    halo.scale.setScalar(48);
    scene.add(halo);
  }
}

// Thousands of fans in two draw calls. They jump in the graphics chip, not in our code.
export class Crowd {
  constructor(scene) {
    const next = random(7);
    const seats = [];
    for (const { radius, y } of TIERS) {
      for (let row = 0; row < ROWS; row++) {
        const r = radius + row * 1.7 + 0.8;
        const count = Math.floor((r * Math.PI * 2) / 1.35);
        for (let i = 0; i < count; i++) if (next() > 0.1) seats.push([(i / count) * Math.PI * 2, r, y + row * 1.25]);
      }
    }
    // Mixed up, so that showing only the first half thins the crowd evenly.
    for (let i = seats.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [seats[i], seats[j]] = [seats[j], seats[i]];
    }
    this.size = seats.length;
    this.uniforms = { uTime: { value: 0 }, uJump: { value: 0 } };

    // As few triangles as possible: there are more than 8,000 of each.
    const body = new THREE.CylinderGeometry(0.34, 0.5, 1.15, 5, 1, true);
    const head = new THREE.IcosahedronGeometry(0.36, 0);
    head.translate(0, 0.86, 0);
    const colours = CROWD_COLOURS.map((c) => new THREE.Color(c));
    const skins = ['#8b5a3c', '#a9714b', '#6f452c', '#c08a60'].map((c) => new THREE.Color(c));
    const place = new THREE.Object3D();
    this.meshes = [[body, colours], [head, skins]].map(([geometry, palette]) => {
      const mesh = new THREE.InstancedMesh(geometry, this.#material(), seats.length);
      seats.forEach(([angle, r, y], i) => {
        place.position.set(Math.sin(angle) * r, y + 0.7, Math.cos(angle) * r);
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
        mesh.setColorAt(i, palette[Math.floor(next() * palette.length)]);
      });
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    });
  }

  #material() {
    const material = new THREE.MeshLambertMaterial();
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uJump;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float seat = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
          transformed.y += abs(sin(uTime * (5.0 + seat * 3.0) + seat * 6.28)) * uJump * (0.4 + seat);`,
        );
    };
    return material;
  }

  thin(share) {
    for (const mesh of this.meshes) mesh.count = Math.floor(this.size * share);
  }

  update(time, excitement) {
    this.uniforms.uTime.value = time;
    this.uniforms.uJump.value = excitement;
  }
}

const SCREEN = {
  six: ['#ffbe0b', '#141a3c'],
  four: ['#0b6e46', '#ffffff'],
  out: ['#c8202f', '#ffffff'],
  extra: ['#ffffff', '#141a3c'],
  result: ['#ffbe0b', '#141a3c'],
};

export class BigScreen {
  constructor(parent) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 512;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(47, 25, 2), new THREE.MeshLambertMaterial({ color: '#0d1546' }));
    frame.position.set(0, 40, -90);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(44, 22), new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false, fog: false }));
    face.position.set(0, 40, -88.8);
    parent.add(frame, face);
  }

  #start(colour) {
    const g = this.canvas.getContext('2d');
    g.fillStyle = colour;
    g.fillRect(0, 0, 1024, 512);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    return g;
  }

  // Shrinks the text until it fits, because names and results differ in length.
  #write(g, text, y, size, weight, colour) {
    let px = size;
    do {
      g.font = `${weight} ${px}px ${FONT}`;
      px -= 6;
    } while (g.measureText(text).width > 960 && px > 30);
    g.fillStyle = colour;
    g.fillText(text, 512, y);
  }

  showScore({ team, runs, wickets, overs, note }) {
    const g = this.#start('#1c2f8c');
    this.#write(g, team, 74, 74, 700, '#fff');
    const text = `${runs}/${wickets}`;
    const start = 512 - ((text.length - 1) * 136) / 2;
    [...text].forEach((char, i) => {
      const x = start + i * 136;
      if (char !== '/') {
        g.fillStyle = '#fff';
        g.fillRect(x - 57, 132, 114, 196);
      }
      g.font = `800 186px ${FONT}`;
      g.fillStyle = char === '/' ? '#fff' : '#141a3c';
      g.fillText(char, x, 238);
    });
    this.#write(g, `${overs} overs. ${note}`, 430, 60, 700, '#ffbe0b');
    this.texture.needsUpdate = true;
  }

  showMoment({ kind, title, detail }) {
    const [back, ink] = SCREEN[kind];
    const g = this.#start(back);
    this.#write(g, title, 220, 320, 800, ink);
    this.#write(g, detail, 440, 72, 700, ink);
    this.texture.needsUpdate = true;
  }
}

export class Stumps {
  constructor(scene, z) {
    this.z = z;
    this.wood = new THREE.MeshLambertMaterial({ color: '#ffd76a', emissive: '#4a3200' });
    this.bails = new THREE.MeshLambertMaterial({ color: '#fff', emissive: '#444' });
    const stick = new THREE.CylinderGeometry(0.09, 0.09, 1.7, 6);
    const bail = new THREE.CylinderGeometry(0.06, 0.06, 0.36, 5);
    this.parts = [-1, 0, 1, -1, 1].map((side, i) => {
      const mesh = new THREE.Mesh(i < 3 ? stick : bail, i < 3 ? this.wood : this.bails);
      mesh.castShadow = true;
      scene.add(mesh);
      return { mesh, side, isBail: i >= 3 };
    });
    this.show(-1);
  }

  // `since` is the time since the stumps were hit, or below 0 if they are standing.
  show(since) {
    const s = Math.max(0, since);
    const away = this.z < 0 ? -1 : 1;
    const lit = since >= 0 && since < 0.9;
    this.wood.emissive.set(lit ? '#d6301f' : '#4a3200');
    this.bails.emissive.set(lit ? '#ff4030' : '#444444');
    for (const { mesh, side, isBail } of this.parts) {
      if (isBail) {
        const y = Math.max(0.1, 1.74 + s * 5 - s * s * 7);
        const still = y === 0.1 ? 0.95 : s;
        mesh.position.set(side * (0.17 + still * 2.2), y, this.z + away * still * 2.4);
        mesh.rotation.set(still * 9, 0, Math.PI / 2 + still * 11 * side);
      } else {
        const fall = Math.min(1, s * 3.2) * (side === 0 ? 1.45 : 1);
        mesh.position.set(side * (0.34 + fall * 0.3), 0.85 - fall * 0.28, this.z + away * fall * 0.7);
        mesh.rotation.set(away * fall, 0, -side * fall * 0.7);
      }
    }
  }
}
