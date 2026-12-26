/**
 * Blender-baked 3D field art.
 *
 * The tile atlases, island rim and soil wall are rendered offline from real
 * low-poly 3D geometry in `tools/blender/render_field_textures.py` (Cycles CPU:
 * folded grass blades, clover, flowers, snow drifts, furrowed soil, clods,
 * stones and root strands). At runtime they are just plain images blitted by
 * the existing Canvas 2D renderer and cached in its sprite cache — there is no
 * WebGL/three.js scene graph, so the game stays light on RAM and keeps the
 * real-Rust compiler as its heaviest dependency.
 *
 * Every image loads asynchronously; until an atlas arrives the renderer falls
 * back to its original flat-polygon art, and cache keys bump when art arrives
 * so freshly loaded textures repaint immediately.
 */
import grassSpring from '../assets/field3d/grass_spring.jpg';
import grassSummer from '../assets/field3d/grass_summer.jpg';
import grassAutumn from '../assets/field3d/grass_autumn.jpg';
import grassWinter from '../assets/field3d/grass_winter.jpg';
import soilSpring from '../assets/field3d/soil_spring.jpg';
import soilSummer from '../assets/field3d/soil_summer.jpg';
import soilAutumn from '../assets/field3d/soil_autumn.jpg';
import soilWinter from '../assets/field3d/soil_winter.jpg';
import rimSpring from '../assets/field3d/rim_spring.jpg';
import rimSummer from '../assets/field3d/rim_summer.jpg';
import rimAutumn from '../assets/field3d/rim_autumn.jpg';
import rimWinter from '../assets/field3d/rim_winter.jpg';
import wallSpring from '../assets/field3d/wall_spring.jpg';
import wallSummer from '../assets/field3d/wall_summer.jpg';
import wallAutumn from '../assets/field3d/wall_autumn.jpg';
import wallWinter from '../assets/field3d/wall_winter.jpg';
import { SEASONS, type Season } from './seasons';

export type FieldArtKind = 'grass' | 'soil' | 'rim' | 'wall';

const URLS: Record<Season, Record<FieldArtKind, string>> = {
  spring: { grass: grassSpring, soil: soilSpring, rim: rimSpring, wall: wallSpring },
  summer: { grass: grassSummer, soil: soilSummer, rim: rimSummer, wall: wallSummer },
  autumn: { grass: grassAutumn, soil: soilAutumn, rim: rimAutumn, wall: wallAutumn },
  winter: { grass: grassWinter, soil: soilWinter, rim: rimWinter, wall: wallWinter },
};

const KINDS: readonly FieldArtKind[] = ['grass', 'soil', 'rim', 'wall'];

const loaded = new Map<string, HTMLImageElement>();
let groundVersion = 0;
let frameVersion = 0;
let booted = false;

const keyOf = (season: Season, kind: FieldArtKind) => `${season}:${kind}`;

/** Kick off loading all seasonal art once (safe to call repeatedly). */
export function preloadFieldArt(): void {
  if (booted || typeof Image === 'undefined') return;
  booted = true;
  for (const season of SEASONS) {
    for (const kind of KINDS) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        loaded.set(keyOf(season, kind), img);
        if (kind === 'grass' || kind === 'soil') groundVersion++;
        else frameVersion++;
      };
      img.src = URLS[season][kind];
    }
  }
}

/** Returns the decoded image for a season/kind, or null while it loads. */
export function fieldArt(season: Season, kind: FieldArtKind): HTMLImageElement | null {
  const img = loaded.get(keyOf(season, kind));
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

/** Cache token that changes whenever a ground atlas finishes loading. */
export function groundArtVersion(): number {
  return groundVersion;
}

/** Cache token that changes whenever the rim/wall art finishes loading. */
export function frameArtVersion(): number {
  return frameVersion;
}

preloadFieldArt();
