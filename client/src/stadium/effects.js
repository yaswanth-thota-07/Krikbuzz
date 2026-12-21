// Fireworks, confetti and the trail behind the ball.
import * as THREE from 'three';

const TRAIL = 36;
const BURSTS = [
  { x: -36, y: 50, colour: '#ffbe0b', at: 0, size: 20 },
  { x: 33, y: 56, colour: '#ff6a5a', at: 0.18, size: 22 },
  { x: -4, y: 64, colour: '#8fb0ff', at: 0.34, size: 22 },
  { x: 40, y: 40, colour: '#7df0b0', at: 0.5, size: 16 },
];
const SPARKS = 110;
const PAPERS = 180;

export class Effects {
  // `stage` turns with the camera, so that fireworks are always in view.
  constructor(scene, stage, glow) {
    const points = (count, size) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      const material = new THREE.PointsMaterial({ map: glow, size, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const mesh = new THREE.Points(geometry, material);
      mesh.frustumCulled = false;
      mesh.visible = false;
      return mesh;
    };
    this.bursts = BURSTS.map((burst) => {
      const mesh = points(SPARKS, 2.6);
      mesh.material.color.set(burst.colour);
      mesh.position.set(burst.x, burst.y, -96);
      stage.add(mesh);
      const ways = Array.from({ length: SPARKS }, () => {
        const way = new THREE.Vector3().randomDirection();
        way.z *= 0.35;
        return way.multiplyScalar(0.55 + Math.random() * 0.45);
      });
      return { ...burst, mesh, ways };
    });

    this.trail = points(TRAIL, 1.5);
    this.trail.material.color.set('#ffcf4d');
    scene.add(this.trail);

    this.papers = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 0.46), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), PAPERS);
    this.papers.frustumCulled = false;
    this.papers.visible = false;
    const colours = ['#ffbe0b', '#ffffff', '#ff6a5a', '#8fb0ff'].map((c) => new THREE.Color(c));
    this.paths = Array.from({ length: PAPERS }, (_, i) => {
      this.papers.setColorAt(i, colours[i % colours.length]);
      return { x: (Math.random() - 0.5) * 34, z: -8 - Math.random() * 34, y: 20 + Math.random() * 16, speed: 7 + Math.random() * 7, spin: Math.random() * 9 };
    });
    stage.add(this.papers);
    this.place = new THREE.Object3D();
  }

  // Each argument is the seconds since that effect began, or null.
  update({ fireworks, confetti }, ballPath) {
    for (const { mesh, ways, at, size } of this.bursts) {
      const s = fireworks === null ? -1 : fireworks - at;
      mesh.visible = s > 0 && s < 1.3;
      if (!mesh.visible) continue;
      const spread = size * (1 - Math.exp(-s * 3.6));
      const { array } = mesh.geometry.attributes.position;
      ways.forEach((way, i) => {
        array[i * 3] = way.x * spread;
        array[i * 3 + 1] = way.y * spread - s * s * 5;
        array[i * 3 + 2] = way.z * spread;
      });
      mesh.geometry.attributes.position.needsUpdate = true;
      mesh.material.opacity = Math.min(1, (1.3 - s) * 1.6);
    }

    const falling = confetti ?? fireworks;
    this.papers.visible = falling !== null;
    if (this.papers.visible) {
      this.paths.forEach(({ x, y, z, speed, spin }, i) => {
        this.place.position.set(x + Math.sin(falling * 3 + spin) * 1.2, y - falling * speed, z);
        this.place.rotation.set(spin + falling * 5, spin * 2 + falling * 3, spin);
        this.place.updateMatrix();
        this.papers.setMatrixAt(i, this.place.matrix);
      });
      this.papers.instanceMatrix.needsUpdate = true;
    }

    this.trail.visible = ballPath !== null;
    if (ballPath) {
      const { array } = this.trail.geometry.attributes.position;
      for (let i = 0; i < TRAIL; i++) {
        const p = ballPath(i / TRAIL);
        array[i * 3] = p.x;
        array[i * 3 + 1] = p.y;
        array[i * 3 + 2] = p.z;
      }
      this.trail.geometry.attributes.position.needsUpdate = true;
    }
  }
}
