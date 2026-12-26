// Small wildlife: birds circling high above the farm, and butterflies drifting
// over the flowers in spring and summer. Each creature has its own speed,
// height and wing rhythm, and the wing beats modulate with a little noise, so
// no two flap the same way.
import * as THREE from "three";
import { fbm, rng, TAU, valueNoise } from "./anim";

export interface Wildlife {
  group: THREE.Group;
  update(time: number, dt: number, season: "spring" | "summer" | "autumn" | "winter"): void;
  owned: { dispose(): void }[];
}

interface Bird {
  root: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  radius: number;
  height: number;
  speed: number;
  phase: number;
  flap: number;
}

interface Butterfly {
  root: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  seed: number;
  centre: THREE.Vector3;
  flap: number;
}

export function buildWildlife(seedKey: number): Wildlife {
  const owned: { dispose(): void }[] = [];
  const group = new THREE.Group();
  const r = rng(seedKey);

  // Birds: a V of two wings each. The wing is a thin triangle, flapped by rotating it.
  const birdMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.8, side: THREE.DoubleSide });
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.lineTo(0.28, 0.02);
  wingShape.lineTo(0.02, -0.04);
  wingShape.closePath();
  const wingGeo = new THREE.ShapeGeometry(wingShape);
  owned.push(wingGeo, birdMat);
  const birds: Bird[] = [];
  for (let i = 0; i < 5; i++) {
    const root = new THREE.Group();
    const wingL = new THREE.Mesh(wingGeo, birdMat);
    const wingR = new THREE.Mesh(wingGeo, birdMat);
    wingR.scale.x = -1;
    root.add(wingL, wingR);
    group.add(root);
    birds.push({
      root,
      wingL,
      wingR,
      radius: 14 + r() * 9,
      height: 8 + r() * 4,
      speed: 0.12 + r() * 0.1,
      phase: r() * TAU,
      flap: r() * TAU,
    });
  }

  // Butterflies: two small wings that open and close.
  const wingCol = [0xffd34a, 0xff8fb1, 0xb9a8ff, 0xffffff];
  const flyGeo = new THREE.CircleGeometry(0.07, 10);
  flyGeo.scale(1, 0.7, 1);
  owned.push(flyGeo);
  const flies: Butterfly[] = [];
  for (let i = 0; i < 5; i++) {
    const root = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: wingCol[i % wingCol.length], roughness: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
    owned.push(mat);
    const wingL = new THREE.Mesh(flyGeo, mat);
    const wingR = new THREE.Mesh(flyGeo, mat);
    wingL.position.x = -0.02;
    wingR.position.x = 0.02;
    root.add(wingL, wingR);
    group.add(root);
    flies.push({
      root,
      wingL,
      wingR,
      seed: r() * 100,
      centre: new THREE.Vector3((r() - 0.5) * 6, 0.7 + r() * 0.8, (r() - 0.5) * 6),
      flap: r() * TAU,
    });
  }

  return {
    group,
    owned,
    update(time: number, dt: number, season) {
      const winter = season === "winter";
      for (const b of birds) {
        const a = time * b.speed + b.phase;
        const x = Math.cos(a) * b.radius;
        const z = Math.sin(a) * b.radius;
        b.root.position.set(x, b.height + Math.sin(time * 0.4 + b.phase) * 0.6, z);
        // Face the way it flies: along the tangent of the circle.
        b.root.rotation.y = -a + Math.PI / 2;
        b.flap += dt * (5 + valueNoise(time * 0.7 + b.phase) * 1.2);
        const beat = Math.sin(b.flap) * 0.7;
        b.wingL.rotation.z = beat;
        b.wingR.rotation.z = -beat;
        b.root.visible = !winter || Math.sin(time * 0.05 + b.phase) > -0.2;
      }
      for (const f of flies) {
        const t = time * 0.25 + f.seed;
        const x = f.centre.x + fbm(t * 0.6, 2) * 2.2;
        const z = f.centre.z + fbm(t * 0.6 + 40, 2) * 2.2;
        const y = f.centre.y + Math.sin(t * 1.7) * 0.18 + fbm(t, 2) * 0.1;
        f.root.position.set(x, y, z);
        f.root.rotation.y = Math.atan2(Math.cos(t * 0.8), Math.sin(t * 0.8)) * 0.7;
        f.flap += dt * (14 + valueNoise(time + f.seed) * 3);
        const open = 0.35 + 0.65 * Math.abs(Math.sin(f.flap));
        f.wingL.scale.x = -open;
        f.wingR.scale.x = open;
        f.root.visible = !winter && season !== "autumn";
      }
    },
  };
}
