/**
 * Low-poly drawing primitives.
 *
 * Everything here favours flat-shaded polygons over gradients and curves so
 * the farm reads as a tabletop of faceted, hand-carved low-poly objects.
 */

export const TAU = Math.PI * 2;

export type Point = [number, number];
export type Vec3 = [number, number, number];

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Stable per-tile pseudo-random in [0, 1). */
export function hash01(a: number, b: number): number {
  let h = Math.imul(a + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967295;
}

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------

const HEX_CACHE = new Map<string, Vec3>();

export function hexToRgb(hex: string): Vec3 {
  const key = hex;
  const hit = HEX_CACHE.get(key);
  if (hit) return hit;
  let rgb: Vec3;
  const s = hex.trim();
  if (s.startsWith('rgb')) {
    // Allow feeding the output of mixHex()/rgbCss() back into mixHex().
    const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
    rgb = m
      ? [clamp(parseFloat(m[1]) / 255, 0, 1), clamp(parseFloat(m[2]) / 255, 0, 1), clamp(parseFloat(m[3]) / 255, 0, 1)]
      : [0, 0, 0];
  } else {
    let h = s.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    rgb = Number.isFinite(n)
      ? [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
      : [0, 0, 0];
  }
  HEX_CACHE.set(key, rgb);
  return rgb;
}

export function rgbCss(c: Vec3, alpha = 1): string {
  const r = Math.round(clamp(c[0], 0, 1) * 255);
  const g = Math.round(clamp(c[1], 0, 1) * 255);
  const b = Math.round(clamp(c[2], 0, 1) * 255);
  return alpha >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

export function mixRgb(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/** Mix two css hex colours, returning a css rgb string. */
export function mixHex(a: string, b: string, t: number): string {
  return rgbCss(mixRgb(hexToRgb(a), hexToRgb(b), clamp(t, 0, 1)));
}

/** Lighten (t > 0, toward warm white) or darken (t < 0, toward ink). */
export function shade(hex: string, t: number): string {
  const c = hexToRgb(hex);
  const target: Vec3 = t >= 0 ? [1, 0.96, 0.88] : [0.02, 0.05, 0.04];
  return rgbCss(mixRgb(c, target, clamp(Math.abs(t), 0, 1)));
}

/** Three-stop palette ramp dark → mid → light, t in [0, 1]. */
export function rampCss(dark: Vec3, mid: Vec3, light: Vec3, t: number): string {
  const k = clamp(t, 0, 1);
  return rgbCss(k < 0.5 ? mixRgb(dark, mid, k * 2) : mixRgb(mid, light, (k - 0.5) * 2));
}

// ---------------------------------------------------------------------------
// Flat polygons
// ---------------------------------------------------------------------------

export function tracePoly(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<ReadonlyArray<number>>): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<ReadonlyArray<number>>,
  fill: string | CanvasGradient,
  stroke?: string,
  lw = 1,
): void {
  tracePoly(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

export function tri(
  ctx: CanvasRenderingContext2D,
  a: ReadonlyArray<number>,
  b: ReadonlyArray<number>,
  c: ReadonlyArray<number>,
  fill: string,
  stroke?: string,
  lw = 1,
): void {
  poly(ctx, [a, b, c], fill, stroke, lw);
}

export function diamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
  stroke?: string,
  lw = 1,
  skew = 0,
): void {
  poly(
    ctx,
    [
      [cx + skew, cy - ry],
      [cx + rx, cy],
      [cx + skew, cy + ry],
      [cx - rx, cy],
    ],
    fill,
    stroke,
    lw,
  );
}

export function quad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  fill: string,
  stroke?: string,
  lw = 1,
): void {
  poly(ctx, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]], fill, stroke, lw);
}

/** Flat faceted drop shadow (flattened hexagon). */
export function lowShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill = 'rgba(3, 10, 7, 0.34)',
  sides = 6,
  rot = 0.35,
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * TAU;
    const px = cx + Math.cos(a) * rx;
    const py = cy + Math.sin(a) * ry;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/**
 * A folded, angular leaf/blade: two flat triangles sharing a ridge from base
 * to tip. Gives every crop its low-poly paper-fold look.
 */
export function blade(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  tx: number,
  ty: number,
  width: number,
  light: string,
  dark: string,
  belly = 0.42,
): void {
  const ux = tx - bx;
  const uy = ty - by;
  const len = Math.hypot(ux, uy) || 1;
  const nx = -uy / len;
  const ny = ux / len;
  const mx = bx + ux * belly;
  const my = by + uy * belly;
  poly(ctx, [[bx, by], [mx + nx * width, my + ny * width], [tx, ty]], light);
  poly(ctx, [[bx, by], [mx - nx * width, my - ny * width], [tx, ty]], dark);
}

/** A tiny faceted gem (diamond with a bright corner facet). */
export function gem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  light: string,
  dark: string,
  skew = 0,
): void {
  poly(
    ctx,
    [
      [cx + skew, cy - ry],
      [cx + rx, cy],
      [cx + skew, cy + ry],
      [cx - rx, cy],
    ],
    dark,
  );
  poly(
    ctx,
    [
      [cx + skew, cy - ry],
      [cx + rx, cy],
      [cx + skew - rx * 0.15, cy - ry * 0.1],
    ],
    light,
  );
  poly(
    ctx,
    [
      [cx + skew, cy - ry],
      [cx - rx, cy],
      [cx + skew - rx * 0.15, cy - ry * 0.1],
    ],
    mixHex(light, dark, 0.45),
  );
}

/** Four-pointed sparkle star (8 vertices, alternating radii). */
export function sparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  rot = 0,
): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = rot + (i / 8) * TAU;
    const rr = i % 2 === 0 ? r : r * 0.3;
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Chamfered rectangle (octagon) used for UI-ish chips drawn on canvas. */
export function chamferPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut: number,
): void {
  const c = Math.max(0, Math.min(cut, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// Faceted ellipsoid mesh
// ---------------------------------------------------------------------------

export interface SphereOpts {
  rings?: number;
  segs?: number;
  rotY?: number;
  tiltX?: number;
  /** [dark, mid, light] hex palette. */
  palette: [string, string, string];
  edge?: string;
  edgeWidth?: number;
}

const LIGHT_DIR: Vec3 = (() => {
  const x = -0.46;
  const y = -0.66;
  const z = 0.6;
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
})();

interface MeshFace {
  pts: Point[];
  depth: number;
  tone: number;
}

/**
 * Draws a low-poly ellipsoid: a rings × segs latitude/longitude mesh with
 * flat-shaded facets sorted back-to-front. Used for berries, canopies,
 * pumpkins, apples, dinosaur bodies and the drone chassis.
 */
export function lowPolySphere(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  o: SphereOpts,
): void {
  const rings = Math.max(2, o.rings ?? 4);
  const segs = Math.max(3, o.segs ?? 7);
  const rotY = o.rotY ?? 0;
  const tilt = o.tiltX ?? 0;
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const cosX = Math.cos(tilt);
  const sinX = Math.sin(tilt);

  const vert = (r: number, s: number): Vec3 => {
    const phi = -Math.PI / 2 + (Math.PI * r) / rings;
    const theta = (TAU * s) / segs;
    const cp = Math.cos(phi);
    const x0 = cp * Math.cos(theta);
    const y0 = Math.sin(phi);
    const z0 = cp * Math.sin(theta);
    const x1 = x0 * cosY + z0 * sinY;
    const z1 = -x0 * sinY + z0 * cosY;
    const y2 = y0 * cosX - z1 * sinX;
    const z2 = y0 * sinX + z1 * cosX;
    return [x1, y2, z2];
  };

  const grid: Vec3[][] = [];
  for (let r = 0; r <= rings; r++) {
    const row: Vec3[] = [];
    for (let s = 0; s <= segs; s++) row.push(vert(r, s % segs));
    grid.push(row);
  }

  const faces: MeshFace[] = [];
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = grid[r][s];
      const b = grid[r][s + 1];
      const c = grid[r + 1][s + 1];
      const d = grid[r + 1][s];
      const nx = a[0] + b[0] + c[0] + d[0];
      const ny = a[1] + b[1] + c[1] + d[1];
      const nz = a[2] + b[2] + c[2] + d[2];
      const nl = Math.hypot(nx, ny, nz) || 1;
      const dot = (nx * LIGHT_DIR[0] + ny * LIGHT_DIR[1] + nz * LIGHT_DIR[2]) / nl;
      if (nz < 0) continue; // back face: always hidden on a convex shape
      const pts: Point[] = [
        [cx + a[0] * rx, cy + a[1] * ry],
        [cx + b[0] * rx, cy + b[1] * ry],
        [cx + c[0] * rx, cy + c[1] * ry],
        [cx + d[0] * rx, cy + d[1] * ry],
      ];
      faces.push({
        pts,
        depth: (a[2] + b[2] + c[2] + d[2]) * 0.25,
        tone: clamp(0.5 + 0.56 * dot, 0, 1),
      });
    }
  }
  faces.sort((p, q) => p.depth - q.depth);

  const dark = hexToRgb(o.palette[0]);
  const mid = hexToRgb(o.palette[1]);
  const light = hexToRgb(o.palette[2]);
  const edge = o.edge ?? 'rgba(5, 15, 11, 0.38)';
  const edgeWidth = o.edgeWidth ?? 0.65;

  ctx.lineJoin = 'round';
  for (const f of faces) {
    tracePoly(ctx, f.pts);
    ctx.fillStyle = rampCss(dark, mid, light, f.tone);
    ctx.fill();
    if (edgeWidth > 0) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = edgeWidth;
      ctx.stroke();
    }
  }
}
