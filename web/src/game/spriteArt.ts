/**
 * Blender-baked 3D plant, shadow and drone sprites.
 *
 * Generated offline by `tools/blender/render_sprite_sheets.py` (Cycles CPU):
 *  - `plants/<kind>.webp`: 5 growth-stage columns x 1–2 seed-variant rows
 *  - `shadows.webp`: projected soft contact shadows in the same layout
 *  - `drone.webp`: 8 headings (45° steps) x 4 colourways, with `sprite_meta.json`
 *    carrying anchors and rotor attachment points.
 *
 * Runtime stays a pure Canvas 2D renderer: these are ordinary images blitted
 * into cached layers (no WebGL/three.js scene graph or heavy 3D engine).  Each
 * atlas loads asynchronously and bumps `spriteArtVersion()` so cached layers
 * repaint once the art is ready; until then the original vector art draws.
 */
import metaRaw from '../assets/field3d/sprite_meta.json';
import droneUrl from '../assets/field3d/drone.webp';
import shadowsUrl from '../assets/field3d/shadows.webp';
import grassUrl from '../assets/field3d/plants/grass.webp';
import carrotUrl from '../assets/field3d/plants/carrot.webp';
import pumpkinUrl from '../assets/field3d/plants/pumpkin.webp';
import sunflowerUrl from '../assets/field3d/plants/sunflower.webp';
import bushUrl from '../assets/field3d/plants/bush.webp';
import treeUrl from '../assets/field3d/plants/tree.webp';
import cactusUrl from '../assets/field3d/plants/cactus.webp';
import hedgeUrl from '../assets/field3d/plants/hedge.webp';
import treasureUrl from '../assets/field3d/plants/treasure.webp';
import appleUrl from '../assets/field3d/plants/apple.webp';
import dinosaurUrl from '../assets/field3d/plants/dinosaur.webp';
import deadPumpkinUrl from '../assets/field3d/plants/dead_pumpkin.webp';

export interface SpriteMeta {
  plant: {
    cell: number;
    cols: number;
    stages: number[];
    anchor: [number, number];
    kinds: Record<string, { variants: number }>;
  };
  shadow: {
    cellW: number;
    cellH: number;
    cols: number;
    u0: number;
    v0: number;
    width: number;
    height: number;
    kinds: string[];
  };
  drone: {
    colorways: string[];
    cell: number;
    cols: number;
    rows: number;
    center: [number, number][];
    rotors: [number, number][][];
    rotorRadius: number;
  };
}

export const SPRITE_META = metaRaw as unknown as SpriteMeta;

const PLANT_URLS: Record<string, string> = {
  grass: grassUrl,
  carrot: carrotUrl,
  pumpkin: pumpkinUrl,
  sunflower: sunflowerUrl,
  bush: bushUrl,
  tree: treeUrl,
  cactus: cactusUrl,
  hedge: hedgeUrl,
  treasure: treasureUrl,
  apple: appleUrl,
  dinosaur: dinosaurUrl,
  dead_pumpkin: deadPumpkinUrl,
};

const loaded = new Map<string, HTMLImageElement>();
const tokens = new Map<string, number>();
let artSerial = 0;
let booted = false;

function loadSprite(key: string, url: string): void {
  if (typeof Image === 'undefined') return;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    if (img.naturalWidth > 0) {
      loaded.set(key, img);
      tokens.set(key, ++artSerial);
    }
  };
  img.src = url;
}

/** Kick off loading every atlas once; safe to call repeatedly. */
export function preloadSpriteArt(): void {
  if (booted) return;
  booted = true;
  for (const [kind, url] of Object.entries(PLANT_URLS)) loadSprite(`plant:${kind}`, url);
  loadSprite('shadow', shadowsUrl);
  loadSprite('drone', droneUrl);
}

/** Global token bumped whenever any atlas finishes decoding. */
export function spriteArtVersion(): number {
  return artSerial;
}

/** Per-kind token so loading one crop atlas only invalidates that crop's cache. */
export function plantArtToken(kind: string): number {
  return tokens.get(`plant:${kind}`) ?? 0;
}

export function shadowArtToken(): number {
  return tokens.get('shadow') ?? 0;
}

export function droneArtToken(): number {
  return tokens.get('drone') ?? 0;
}

function ready(key: string): HTMLImageElement | null {
  const img = loaded.get(key);
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

export function plantAtlas(kind: string): HTMLImageElement | null {
  return ready(`plant:${kind}`);
}

export function shadowAtlas(): HTMLImageElement | null {
  return ready('shadow');
}

export function droneAtlas(): HTMLImageElement | null {
  return ready('drone');
}

export function plantVariantCount(kind: string): number {
  return SPRITE_META.plant.kinds[kind]?.variants ?? 1;
}

/** Shadow atlas row: two rows are reserved per kind (variant 0 and 1). */
export function shadowAtlasRow(kind: string, variant: number): number {
  const idx = SPRITE_META.shadow.kinds.indexOf(kind);
  if (idx < 0) return 0;
  return idx * 2 + Math.min(variant, 1);
}

/** Quantize a 0..1 growth progress into one of the five baked stage columns. */
export function plantStageColumn(prog: number): number {
  const stages = SPRITE_META.plant.stages;
  const p = Math.max(0, Math.min(1, prog));
  // Nearest baked stage; static kinds repeat the same cell so any column works.
  let best = 0;
  let bestD = 10;
  for (let i = 0; i < stages.length; i++) {
    const d = Math.abs(stages[i] - p);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

preloadSpriteArt();
