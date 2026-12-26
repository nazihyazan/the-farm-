// Particles for dust, sparks, clippings, soil, petals, leaves, snow and motes.
// One shader draws them all as soft round sprites. Each kind has its own
// weight, drag, and fade, so a dust puff drifts and settles while a spark
// falls quickly and vanishes.
import * as THREE from "three";
import { clamp, lerp, rng } from "./anim";
import { softDotTexture } from "./textures";

export type ParticleKind = "dust" | "spark" | "clipping" | "soil" | "petal" | "leaf" | "snow" | "mote";

interface Style {
  gravity: number;
  drag: number;
  /** Slides and bounces on the ground instead of passing through it. */
  ground: boolean;
  /** Sway from side to side as it falls (leaves, petals, snow). */
  sway: number;
  alpha: number;
  growth: number;
}

const STYLE: Record<ParticleKind, Style> = {
  dust: { gravity: -0.05, drag: 1.8, ground: false, sway: 0, alpha: 0.5, growth: 2.2 },
  spark: { gravity: 3.2, drag: 0.5, ground: false, sway: 0, alpha: 1, growth: -0.6 },
  clipping: { gravity: 2.4, drag: 1.2, ground: true, sway: 0.4, alpha: 0.95, growth: 0 },
  soil: { gravity: 4.5, drag: 0.6, ground: true, sway: 0, alpha: 1, growth: -0.3 },
  petal: { gravity: 0.6, drag: 1.4, ground: false, sway: 1.2, alpha: 0.9, growth: 0 },
  leaf: { gravity: 0.9, drag: 1.2, ground: false, sway: 1.5, alpha: 0.95, growth: 0 },
  snow: { gravity: 0.35, drag: 1.0, ground: false, sway: 0.6, alpha: 0.95, growth: 0 },
  mote: { gravity: 0, drag: 0.8, ground: false, sway: 0.3, alpha: 0.5, growth: 0 },
};

const VERT = /* glsl */ `
attribute float aSize;
attribute vec4 aColor;
uniform float uScale;
varying vec4 vColor;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec4 vColor;
void main() {
  vec4 t = texture2D(uMap, gl_PointCoord);
  float a = vColor.a * t.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor.rgb, a);
}`;

export class Particles {
  readonly points: THREE.Points;
  private readonly capacity: number;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly size0: Float32Array;
  private readonly size1: Float32Array;
  private readonly alpha0: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly kind: Uint8Array;
  private readonly kinds: ParticleKind[] = ["dust", "spark", "clipping", "soil", "petal", "leaf", "snow", "mote"];
  private cursor = 0;
  private readonly material: THREE.ShaderMaterial;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly rand = rng(91);
  private readonly tex: THREE.CanvasTexture | null;
  private readonly rest: number;

  constructor(scene: THREE.Scene, capacity = 900) {
    this.capacity = capacity;
    this.rest = -100;
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 4);
    this.size = new Float32Array(capacity);
    this.size0 = new Float32Array(capacity);
    this.size1 = new Float32Array(capacity);
    this.alpha0 = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.life = new Float32Array(capacity).fill(0);
    this.kind = new Uint8Array(capacity);
    for (let i = 0; i < capacity; i++) this.pos[i * 3 + 1] = this.rest;

    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.colAttr = new THREE.BufferAttribute(this.col, 4);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1);
    geo.setAttribute("position", this.posAttr);
    geo.setAttribute("aColor", this.colAttr);
    geo.setAttribute("aSize", this.sizeAttr);
    this.tex = softDotTexture(0.2);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.tex },
        uScale: { value: 400 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  /** Pixels per world unit at one metre: the viewport height over the camera's field of view. */
  setScale(pixelsPerUnit: number) {
    this.material.uniforms.uScale.value = pixelsPerUnit;
  }

  emit(kind: ParticleKind, at: THREE.Vector3, count: number, speed: number, life: number, colour: number, size = 0.1) {
    const s = STYLE[kind];
    const c = new THREE.Color(colour);
    let spawned = 0;
    for (let n = 0; n < this.capacity && spawned < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      if (this.age[i] < this.life[i]) continue; // slot still busy; skip it for now
      const a = this.rand() * Math.PI * 2;
      const up = 0.3 + this.rand() * 0.9;
      const spd = speed * (0.45 + this.rand() * 0.7);
      this.pos[i * 3] = at.x + (this.rand() - 0.5) * 0.1;
      this.pos[i * 3 + 1] = at.y;
      this.pos[i * 3 + 2] = at.z + (this.rand() - 0.5) * 0.1;
      this.vel[i * 3] = Math.cos(a) * spd;
      this.vel[i * 3 + 1] = spd * up;
      this.vel[i * 3 + 2] = Math.sin(a) * spd;
      this.col[i * 4] = c.r;
      this.col[i * 4 + 1] = c.g;
      this.col[i * 4 + 2] = c.b;
      this.col[i * 4 + 3] = s.alpha;
      this.size0[i] = size * (0.7 + this.rand() * 0.6);
      this.size1[i] = this.size0[i] * (1 + s.growth);
      this.size[i] = this.size0[i];
      this.alpha0[i] = s.alpha;
      this.kind[i] = this.kinds.indexOf(kind);
      this.age[i] = 0;
      this.life[i] = life * (0.8 + this.rand() * 0.4);
      spawned++;
    }
  }

  /** Advances every live particle. `time` drives the sway, so it stays in step with the scene. */
  update(dt: number, time: number) {
    for (let i = 0; i < this.capacity; i++) {
      if (this.age[i] >= this.life[i]) {
        if (this.pos[i * 3 + 1] > this.rest + 1) {
          this.pos[i * 3 + 1] = this.rest;
          this.col[i * 4 + 3] = 0;
        }
        continue;
      }
      const kind = this.kinds[this.kind[i]];
      const s = STYLE[kind];
      this.age[i] += dt;
      const t = clamp(this.age[i] / this.life[i], 0, 1);
      this.vel[i * 3 + 1] -= s.gravity * dt;
      const damp = Math.exp(-s.drag * dt);
      this.vel[i * 3] *= damp;
      this.vel[i * 3 + 1] *= damp;
      this.vel[i * 3 + 2] *= damp;
      if (s.sway) {
        const phase = time * 2.1 + i * 1.7;
        this.pos[i * 3] += Math.sin(phase) * s.sway * dt * 0.6;
        this.pos[i * 3 + 2] += Math.cos(phase * 0.8) * s.sway * dt * 0.4;
      }
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (s.ground && this.pos[i * 3 + 1] < 0.03) {
        // A small bounce, then it slides to a stop.
        this.pos[i * 3 + 1] = 0.03;
        this.vel[i * 3 + 1] = -this.vel[i * 3 + 1] * 0.3;
        this.vel[i * 3] *= 0.6;
        this.vel[i * 3 + 2] *= 0.6;
      }
      this.size[i] = lerp(this.size0[i], this.size1[i], t);
      const fade = t < 0.15 ? t / 0.15 : Math.pow(1 - (t - 0.15) / 0.85, 1.2);
      this.col[i * 4 + 3] = this.alpha0[i] * clamp(fade, 0, 1);
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
  }

  /** Spawns a particle of a season's ambient kind somewhere in the box. Motes drift everywhere. */
  ambient(kind: ParticleKind, half: number, rate: number, dt: number, accumulator: { t: number }) {
    accumulator.t += dt * rate;
    while (accumulator.t >= 1) {
      accumulator.t -= 1;
      const x = (this.rand() - 0.5) * half * 2;
      const z = (this.rand() - 0.5) * half * 2;
      const top = kind === "snow" || kind === "leaf" || kind === "petal";
      const y = top ? 3.4 + this.rand() * 1.4 : 0.4 + this.rand() * 2.4;
      const colour = kind === "snow" ? 0xffffff : kind === "leaf" ? 0xd9822b : kind === "petal" ? 0xffb8d2 : kind === "mote" ? 0xfff2c0 : 0xffffff;
      this.emit(kind, new THREE.Vector3(x, y, z), 1, kind === "mote" ? 0.04 : 0.15, kind === "mote" ? 9 : 7, colour, kind === "snow" ? 0.07 : 0.09);
    }
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
    this.tex?.dispose();
  }
}

/** A small "+1" that floats up and fades. Returns the sprite and a function that moves it. */
export function createPlusSprite(scene: THREE.Scene) {
  const canvas = typeof document === "undefined" ? null : document.createElement("canvas");
  let tex: THREE.CanvasTexture | null = null;
  if (canvas) {
    canvas.width = 256;
    canvas.height = 128;
    const g = canvas.getContext("2d")!;
    g.font = "bold 96px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = 10;
    g.strokeStyle = "#3a2600";
    g.strokeText("+1", 128, 66);
    g.fillStyle = "#ffd76a";
    g.fillText("+1", 128, 66);
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.9, 0.45, 1);
  sprite.visible = false;
  scene.add(sprite);
  return {
    sprite,
    mat,
    tex,
    life: 99,
    show(at: THREE.Vector3) {
      sprite.position.copy(at);
      this.life = 0;
    },
    update(dt: number) {
      if (this.life < 1.1) {
        this.life += dt;
        sprite.position.y += dt * 0.6;
        mat.opacity = 1 - this.life / 1.1;
        sprite.visible = true;
      } else {
        sprite.visible = false;
      }
    },
    dispose() {
      mat.dispose();
      tex?.dispose();
    },
  };
}
