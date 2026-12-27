// Procedural textures, drawn on canvas at start-up. No image files are shipped,
// so the game stays small. Each function returns null when there is no DOM
// (for example in the Node test run).
import * as THREE from "three";
import { lerp } from "./anim";
import { leafPoints, type LeafOptions } from "./geometry";

const hash2 = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Tileable value noise in 0..1. `period` is the lattice size, so the texture repeats cleanly. */
function noise2(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0);
  const b = hash2(x1, y0);
  const c = hash2(x0, y1);
  const d = hash2(x1, y1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function makeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function fromCanvas(c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Two octaves of tileable noise, mapped from 0..1 to a dark-to-light range. */
function fillNoise(
  data: Uint8ClampedArray,
  size: number,
  period: number,
  seed: number,
  shade: (n: number, i: number) => [number, number, number],
) {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * period;
      const fy = (y / size) * period;
      const n =
        noise2(fx + seed, fy, period) * 0.6 + noise2(fx * 2.0, fy * 2.0 + seed, period * 2) * 0.3 + hash2(x, y + seed) * 0.1;
      const [r, g, b] = shade(n, x + y * size);
      const o = (y * size + x) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }
}

const hex = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

/** Grass top: mottled greens with a few darker patches and speckles. */
export function grassTexture(base: number, dark: number, seed: number): THREE.CanvasTexture | null {
  const size = 256;
  const c = makeCanvas(size, size);
  if (!c) return null;
  const g = c.getContext("2d")!;
  const img = g.createImageData(size, size);
  const [r0, g0, b0] = hex(base);
  const [r1, g1, b1] = hex(dark);
  fillNoise(img.data, size, 4, seed, (n, i) => {
    const speck = hash2(i % size, Math.floor(i / size) + seed) > 0.985 ? 0.5 : 0;
    const t = Math.min(1, Math.max(0, (n - 0.35) * 1.6 + speck));
    return [lerp(r1, r0, t), lerp(g1, g0, t), lerp(b1, b0, t)];
  });
  g.putImageData(img, 0, 0);
  return fromCanvas(c, true);
}

/** Tilled soil: crumbly brown with furrow streaks. */
export function soilTexture(base: number, dark: number, seed: number): THREE.CanvasTexture | null {
  const size = 256;
  const c = makeCanvas(size, size);
  if (!c) return null;
  const g = c.getContext("2d")!;
  const img = g.createImageData(size, size);
  const [r0, g0, b0] = hex(base);
  const [r1, g1, b1] = hex(dark);
  fillNoise(img.data, size, 8, seed, (n, i) => {
    const y = Math.floor(i / size);
    const furrow = Math.sin((y / size) * Math.PI * 16) * 0.5 + 0.5;
    const t = Math.min(1, Math.max(0, (n - 0.3) * 1.4 + furrow * 0.12));
    const crumb = hash2(i, seed) > 0.93 ? 0.15 : 0;
    return [lerp(r1, r0, Math.min(1, t + crumb)), lerp(g1, g0, Math.min(1, t + crumb)), lerp(b1, b0, Math.min(1, t + crumb))];
  });
  g.putImageData(img, 0, 0);
  return fromCanvas(c, true);
}

/** Bark: vertical grain with dark cracks. Used for trunks and stakes. */
export function barkTexture(base: number, seed: number): THREE.CanvasTexture | null {
  const w = 128;
  const h = 256;
  const c = makeCanvas(w, h);
  if (!c) return null;
  const g = c.getContext("2d")!;
  const img = g.createImageData(w, h);
  const [r0, g0, b0] = hex(base);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const grain = noise2(x / 6, y / 40, 16) * 0.7 + noise2(x / 2, y / 10, 32) * 0.3;
      const crack = noise2(x / 3 + seed, y / 60, 16) > 0.7 ? 0.6 : 1;
      // Ridges run up the trunk: a lighter top and a shaded side on each ridge.
      const ridge = Math.sin((x / w) * Math.PI * 14 + noise2(x / 9, y / 30, 8) * 2.5);
      const t = 0.55 + (grain - 0.5) * 0.9 + ridge * 0.07;
      const o = (y * w + x) * 4;
      img.data[o] = r0 * t * crack;
      img.data[o + 1] = g0 * t * crack;
      img.data[o + 2] = b0 * t * crack;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // Lenticels: short dark horizontal dashes scattered over the bark.
  let seed2 = 99 + seed * 31;
  const rnd = () => {
    seed2 = (seed2 * 1664525 + 1013904223) >>> 0;
    return seed2 / 4294967296;
  };
  g.fillStyle = "rgba(20,10,4,0.45)";
  for (let i = 0; i < 90; i++) {
    g.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 5, 1 + rnd() * 1.5);
  }
  return fromCanvas(c, true);
}

/** Carbon-fibre weave for the drone frame. */
export function carbonTexture(): THREE.CanvasTexture | null {
  const size = 128;
  const c = makeCanvas(size, size);
  if (!c) return null;
  const g = c.getContext("2d")!;
  const cell = size / 8;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const diag = (x + y) % 2 === 0;
      g.fillStyle = diag ? "#2a2f36" : "#1a1d22";
      g.fillRect(x * cell, y * cell, cell, cell);
      g.strokeStyle = diag ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.35)";
      g.lineWidth = 2;
      g.beginPath();
      if (diag) {
        g.moveTo(x * cell, y * cell + cell);
        g.lineTo(x * cell + cell, y * cell);
      } else {
        g.moveTo(x * cell, y * cell);
        g.lineTo(x * cell + cell, y * cell + cell);
      }
      g.stroke();
    }
  }
  return fromCanvas(c, true);
}

/** Leaf: the outline from `leafPoints` with a midrib and side veins. White, so the material colour tints it. */
export function leafTexture(opts: LeafOptions, length = 1, width = 0.4, veins = 6): THREE.CanvasTexture | null {
  const size = 256;
  const c = makeCanvas(size, size);
  if (!c) return null;
  const g = c.getContext("2d")!;
  const pts = leafPoints(length, width, opts);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  // Canvas y runs downward and the leaf's base is at y=0, so flip vertically.
  const map = (p: { x: number; y: number }): [number, number] => [
    ((p.x - minX) / (maxX - minX)) * size,
    size - ((p.y - minY) / (maxY - minY)) * size,
  ];
  g.beginPath();
  pts.forEach((p, i) => {
    const [x, y] = map(p);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.closePath();
  const grad = g.createLinearGradient(0, size, 0, 0);
  grad.addColorStop(0, "#d8d8d8");
  grad.addColorStop(0.6, "#ffffff");
  grad.addColorStop(1, "#f0f0f0");
  g.fillStyle = grad;
  g.fill();
  // Natural variation, clipped to the leaf: soft light and dark blotches, a darker edge, and fine speckle.
  g.save();
  g.clip();
  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 26; i++) {
    const bx2 = rand() * size;
    const by2 = rand() * size;
    const br = size * (0.04 + rand() * 0.1);
    const light = rand() > 0.5;
    const blot = g.createRadialGradient(bx2, by2, 0, bx2, by2, br);
    blot.addColorStop(0, light ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.18)");
    blot.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = blot;
    g.fillRect(bx2 - br, by2 - br, br * 2, br * 2);
  }
  g.strokeStyle = "rgba(0,0,0,0.22)";
  g.lineWidth = size * 0.06;
  g.stroke();
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rand() > 0.5 ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.08)";
    g.fillRect(rand() * size, rand() * size, 2, 2);
  }
  g.restore();
  // Midrib and veins, darker so they read through the tint.
  g.strokeStyle = "rgba(60,60,60,0.35)";
  g.lineWidth = 4;
  g.beginPath();
  const [bx, by] = map({ x: 0, y: 0 });
  const [tx, ty] = map({ x: 0, y: length });
  g.moveTo(bx, by);
  g.lineTo(tx, ty);
  g.stroke();
  g.lineWidth = 2;
  for (let i = 1; i <= veins; i++) {
    const t = i / (veins + 1);
    const ly = t * length;
    const half = Math.sin(Math.PI * Math.pow(t, 0.8)) * width * 0.8;
    const [ax, ay] = map({ x: 0, y: ly });
    const [lx, lyy] = map({ x: -half, y: ly + length * 0.12 });
    const [rx, ry] = map({ x: half, y: ly + length * 0.12 });
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(lx, lyy);
    g.moveTo(ax, ay);
    g.lineTo(rx, ry);
    g.stroke();
  }
  return fromCanvas(c, true);
}

/** Soft round dot with a falloff. Used for dust, sparks and the drone's rotor blur. */
export function softDotTexture(hard = 0): THREE.CanvasTexture | null {
  const size = 128;
  const c = makeCanvas(size, size);
  if (!c) return null;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(Math.max(0.05, 0.45 + hard * 0.4), "rgba(255,255,255,0.9)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return fromCanvas(c, true);
}

/** Rotor blur disc: a faint ring that fades toward the edge. */
export function propBlurTexture(): THREE.CanvasTexture | null {
  const size = 256;
  const c = makeCanvas(size, size);
  if (!c) return null;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,0.05)");
  grad.addColorStop(0.7, "rgba(255,255,255,0.22)");
  grad.addColorStop(0.95, "rgba(255,255,255,0.08)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return fromCanvas(c, true);
}

/** A soft cloud: several overlapping blobs, with transparent edges. */
export function cloudTexture(seed: number): THREE.CanvasTexture | null {
  const w = 512;
  const h = 256;
  const c = makeCanvas(w, h);
  if (!c) return null;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 9; i++) {
    const x = w * (0.2 + 0.6 * hash2(i, seed));
    const y = h * (0.45 + 0.2 * hash2(i + 9, seed));
    const r = h * (0.18 + 0.2 * hash2(i + 3, seed));
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.85)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  return fromCanvas(c, true);
}
