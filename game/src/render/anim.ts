// Motion helpers for the farm: easing curves, springs, keyframes and smooth
// noise. Pure math with no three.js or DOM, so it can run in the test suite.

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const saturate = (v: number) => clamp(v, 0, 1);
export const TAU = Math.PI * 2;

/** Shortest way round from angle a to angle b, blended by t. */
export function lerpAngle(a: number, b: number, t: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

/** Wraps an angle into the range -PI..PI. */
export function wrapPi(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** Smoothstep: 0 at a, 1 at b, with zero slope at both ends. */
export function smoothstep(a: number, b: number, x: number): number {
  const t = saturate((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Smootherstep: like smoothstep, but with zero acceleration at both ends too. */
export function smootherstep(x: number): number {
  const t = saturate(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Exponential approach: frame-rate independent smoothing toward a target. */
export function approach(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

/** Easing curves. Each maps 0..1 to 0..1 (some overshoot on purpose). */
export const ease = {
  linear: (t: number) => t,
  inSine: (t: number) => 1 - Math.cos((t * Math.PI) / 2),
  outSine: (t: number) => Math.sin((t * Math.PI) / 2),
  inOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  inQuad: (t: number) => t * t,
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t: number) => t * t * t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuart: (t: number) => 1 - Math.pow(1 - t, 4),
  inOutQuart: (t: number) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2),
  outExpo: (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inOutExpo: (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2;
  },
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  inBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return c3 * t * t * t - c1 * t * t;
  },
  inOutBack: (t: number) => {
    const c = 1.70158 * 1.525;
    return t < 0.5
      ? (Math.pow(2 * t, 2) * ((c + 1) * 2 * t - c)) / 2
      : (Math.pow(2 * t - 2, 2) * ((c + 1) * (t * 2 - 2) + c) + 2) / 2;
  },
  outElastic: (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  },
  outBounce: (t: number) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) {
      const u = t - 1.5 / d1;
      return n1 * u * u + 0.75;
    }
    if (t < 2.5 / d1) {
      const u = t - 2.25 / d1;
      return n1 * u * u + 0.9375;
    }
    const u = t - 2.625 / d1;
    return n1 * u * u + 0.984375;
  },
};

/** Overshoots a little past 1 and settles: a springy pop. */
export const easeOutBack = (t: number) => ease.outBack(saturate(t));

export type EaseFn = (t: number) => number;
export type Key = [time: number, value: number, easing?: EaseFn];

/**
 * Piecewise keyframes over time 0..1. Each segment eases from its own start key
 * using the easing stored on the key that begins it (linear when omitted).
 */
export function keyframes(t: number, keys: Key[]): number {
  if (keys.length === 0) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0, e] = keys[i];
    const [t1, v1] = keys[i + 1];
    if (t <= t1) {
      const k = t1 === t0 ? 1 : (t - t0) / (t1 - t0);
      return lerp(v0, v1, e ? e(saturate(k)) : saturate(k));
    }
  }
  return keys[keys.length - 1][1];
}

/**
 * A damped spring. It follows a moving target with a little overshoot
 * (zeta < 1), which gives motion a natural, slightly bouncy feel.
 * Integrated in small substeps, so it stays stable at any frame rate.
 */
export class Spring {
  x: number;
  v = 0;
  private readonly k: number;
  private readonly c: number;

  /** stiffness: how hard it pulls. zeta: 1 = no overshoot, 0.3 = very bouncy. */
  constructor(x = 0, stiffness = 90, zeta = 0.5) {
    this.x = x;
    this.k = stiffness;
    this.c = 2 * zeta * Math.sqrt(stiffness);
  }

  step(target: number, dt: number): number {
    const total = clamp(dt, 0, 0.1);
    const n = Math.max(1, Math.ceil(total * 120));
    const h = total / n;
    for (let i = 0; i < n; i++) {
      const acc = this.k * (target - this.x) - this.c * this.v;
      this.v += acc * h;
      this.x += this.v * h;
    }
    return this.x;
  }

  reset(x: number, v = 0) {
    this.x = x;
    this.v = v;
  }
}

/** Deterministic pseudo-random number in [0, 1) for an integer or float key. */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth 1D value noise in [-1, 1]. Same input gives the same output. */
export function valueNoise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash(i) * 2 - 1, hash(i + 1) * 2 - 1, u);
}

/** Layered noise (fractal): natural-looking wobble with detail at several scales. */
export function fbm(x: number, octaves = 3): number {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x * freq + o * 17.3);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

/** A 0..1 pulse that repeats every `period` seconds. */
export function pulse(time: number, period: number): number {
  return 0.5 + 0.5 * Math.sin((time / period) * TAU);
}

/** Seeded random number generator (mulberry32). Same seed, same sequence. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
