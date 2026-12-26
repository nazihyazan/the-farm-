// Geometry helpers: leaf outlines, parametric surfaces, bending and merging.
// Everything here builds plain three.js geometry, so it also works in Node tests.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clamp } from "./anim";

export interface LeafOptions {
  /** Wider near the stalk, like a heart or a sunflower leaf. */
  heart?: boolean;
  /** How far the outline is pushed in and out, for a toothed edge (0..0.3). */
  serrate?: number;
  /** Stretches the tip: 1 is a normal pointed leaf, above 1 is long and thin. */
  tipPower?: number;
}

/**
 * Outline of a leaf (or grass blade) along +y, from the base at y=0 to the tip at y=length.
 * Returned as a closed loop of points, so the geometry and the leaf texture can share it.
 */
export function leafPoints(length: number, width: number, opts: LeafOptions = {}): THREE.Vector2[] {
  const steps = 14;
  const right: THREE.Vector2[] = [];
  const tipPower = opts.tipPower ?? 0.8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let w = Math.sin(Math.PI * Math.pow(t, tipPower)) * width;
    if (opts.heart) w *= 0.6 + 0.6 * Math.sin(Math.PI * Math.min(1, t * 2.4)) * (1 - t * 0.4);
    const toothed = opts.serrate ? 1 + opts.serrate * (i % 2 === 0 ? 1 : -1) : 1;
    right.push(new THREE.Vector2(w * toothed, t * length));
  }
  const left = right
    .slice()
    .reverse()
    .map((p) => new THREE.Vector2(-p.x, p.y));
  // Drop the duplicated tip and base so the loop closes cleanly.
  return [...right, ...left.slice(1, left.length - 1)];
}

/** Makes a flat leaf geometry with UVs mapped 0..1 over its outline, and an optional droop along its length. */
export function leafGeometry(length: number, width: number, opts: LeafOptions = {}, droop = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape(leafPoints(length, width, opts));
  const geo = new THREE.ShapeGeometry(shape, 1);
  normalizeUV(geo);
  if (droop !== 0) bendAlongY(geo, length, droop);
  return geo;
}

/** A lobed leaf that spreads out from its centre, like a pumpkin or squash leaf. */
export function radialLeafGeometry(radius: number, lobes: number, seed: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const n = 56;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const lobe = 0.55 + 0.45 * Math.abs(Math.cos((lobes * a) / 2 + seed));
    const r = radius * lobe * (1 + 0.04 * Math.sin(a * 7));
    pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  const geo = new THREE.ShapeGeometry(new THREE.Shape(pts), 1);
  normalizeUV(geo);
  return geo;
}

/** Maps the X/Y extent of a flat geometry onto UVs 0..1. */
export function normalizeUV(geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    minX = Math.min(minX, pos.getX(i));
    maxX = Math.max(maxX, pos.getX(i));
    minY = Math.min(minY, pos.getY(i));
    maxY = Math.max(maxY, pos.getY(i));
  }
  const sx = maxX - minX || 1;
  const sy = maxY - minY || 1;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - minX) / sx;
    uv[i * 2 + 1] = (pos.getY(i) - minY) / sy;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/** Pushes vertices back along Z by an amount that grows toward the far end (y = length). */
export function bendAlongY(geo: THREE.BufferGeometry, length: number, amount: number) {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const t = clamp(pos.getY(i) / length, 0, 1);
    pos.setZ(i, pos.getZ(i) + amount * t * t);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

/**
 * Builds a surface from a function of (u, v) in 0..1. The function writes the
 * point into `out`. Normals are computed from the grid.
 */
export function parametricGeometry(
  fn: (u: number, v: number, out: THREE.Vector3) => void,
  nu: number,
  nv: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  for (let iv = 0; iv <= nv; iv++) {
    for (let iu = 0; iu <= nu; iu++) {
      const u = iu / nu;
      const v = iv / nv;
      fn(u, v, p);
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }
  const row = nu + 1;
  for (let iv = 0; iv < nv; iv++) {
    for (let iu = 0; iu < nu; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Merges geometries into one, moving each by its own matrix first. Used for trees and bushes. */
export function mergeInto(parts: { geo: THREE.BufferGeometry; matrix?: THREE.Matrix4 }[]): THREE.BufferGeometry {
  const list = parts.map(({ geo, matrix }) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    for (const name of Object.keys(g.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
    }
    if (!g.getAttribute("uv")) {
      g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((g.getAttribute("position").count) * 2), 2));
    }
    return g;
  });
  const merged = mergeGeometries(list, false);
  list.forEach((g) => g.dispose());
  if (!merged) throw new Error("could not merge geometries");
  merged.computeBoundingSphere();
  return merged;
}

/** A matrix from a position, yaw/pitch/roll and a uniform scale. */
export function matrixOf(x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0, scale = 1): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, "YXZ"));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(scale, scale, scale));
}

/** Slightly lumpy sphere-like geometry for rocks and fruit. */
export function lumpy(radius: number, detail: number, bumps: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n = 1 + bumps * (Math.sin(v.x * 5.1 + seed) * Math.cos(v.y * 4.3 - seed) + Math.sin(v.z * 6.7 + v.x * 2.2)) * 0.5;
    pos.setXYZ(i, v.x * radius * n, v.y * radius * n, v.z * radius * n);
  }
  geo.computeVertexNormals();
  return geo;
}
