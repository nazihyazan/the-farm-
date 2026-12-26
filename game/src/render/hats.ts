// Hats the drone earns from play. Each is built from lathe profiles and
// textured with a weave, so they read as real hats rather than stacked cylinders.
import * as THREE from "three";
import type { HatId } from "../farm/messages";
import { clamp, rng, TAU } from "./anim";

/** A straw weave texture for the straw hat. Null without a DOM. */
function strawTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e6c066";
  g.fillRect(0, 0, 128, 128);
  const r = rng(12);
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = r() > 0.5 ? "rgba(255,240,190,0.9)" : "rgba(150,100,30,0.55)";
    g.lineWidth = 3 + r() * 2;
    g.beginPath();
    const x = r() * 128;
    const y = r() * 128;
    if (i % 2) {
      g.moveTo(x, y);
      g.lineTo(x + 18, y + 6);
    } else {
      g.moveTo(x, y);
      g.lineTo(x + 6, y + 18);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/** A top hat: a rounded crown on a wide brim, with a ribbon band. */
function topHat(owned: { dispose(): void }[]): THREE.Group {
  const g = new THREE.Group();
  const black = new THREE.MeshPhysicalMaterial({ color: 0x15151a, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  const ribbon = new THREE.MeshStandardMaterial({ color: 0xb23a48, roughness: 0.6 });
  owned.push(black, ribbon);
  const crownGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.14, 0.0),
      new THREE.Vector2(0.142, 0.2),
      new THREE.Vector2(0.14, 0.27),
      new THREE.Vector2(0.12, 0.3),
      new THREE.Vector2(0.0, 0.31),
    ],
    32,
  );
  const brimGeo = new THREE.LatheGeometry(
    [new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.14, 0.0), new THREE.Vector2(0.24, 0.012), new THREE.Vector2(0.26, 0.03), new THREE.Vector2(0.0, 0.03)],
    40,
  );
  const bandGeo = new THREE.CylinderGeometry(0.1435, 0.1435, 0.05, 32, 1, true);
  owned.push(crownGeo, brimGeo, bandGeo);
  const crown = new THREE.Mesh(crownGeo, black);
  crown.position.y = 0.02;
  crown.castShadow = true;
  const brim = new THREE.Mesh(brimGeo, black);
  brim.castShadow = true;
  const band = new THREE.Mesh(bandGeo, ribbon);
  band.position.y = 0.06;
  g.add(crown, brim, band);
  return g;
}

/** A chef's hat: a ring of soft pleated puffs on a band. */
function chefHat(owned: { dispose(): void }[]): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
  owned.push(white);
  const puffGeo = new THREE.SphereGeometry(0.11, 18, 14);
  owned.push(puffGeo);
  const ring: [number, number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    ring.push([Math.cos(a) * 0.1, 0.16, Math.sin(a) * 0.1]);
  }
  ring.push([0, 0.22, 0]);
  for (const [x, y, z] of ring) {
    const puff = new THREE.Mesh(puffGeo, white);
    puff.position.set(x, y, z);
    puff.scale.set(1, 1.1, 1);
    puff.castShadow = true;
    g.add(puff);
  }
  const bandGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.07, 32, 1, false);
  owned.push(bandGeo);
  const band = new THREE.Mesh(bandGeo, white);
  band.position.y = 0.02;
  band.castShadow = true;
  g.add(band);
  return g;
}

/** A straw hat: a domed crown and a wide brim, with the weave showing. */
function strawHat(owned: { dispose(): void }[]): THREE.Group {
  const g = new THREE.Group();
  const tex = strawTexture();
  const straw = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, roughness: 0.9 });
  owned.push(straw);
  if (tex) owned.push(tex);
  const crownGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.12, 0.0),
      new THREE.Vector2(0.14, 0.04),
      new THREE.Vector2(0.15, 0.1),
      new THREE.Vector2(0.14, 0.13),
      new THREE.Vector2(0.0, 0.14),
    ],
    32,
  );
  // The brim droops a little at the edge, so it does not look like a flat disc.
  const brimGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.15, -0.002),
      new THREE.Vector2(0.3, -0.01),
      new THREE.Vector2(0.36, -0.02),
      new THREE.Vector2(0.36, -0.012),
      new THREE.Vector2(0.3, -0.002),
      new THREE.Vector2(0.15, 0.02),
      new THREE.Vector2(0.0, 0.02),
    ],
    48,
  );
  owned.push(crownGeo, brimGeo);
  const crown = new THREE.Mesh(crownGeo, straw);
  crown.position.y = 0.0;
  crown.castShadow = true;
  const brim = new THREE.Mesh(brimGeo, straw);
  brim.castShadow = true;
  brim.receiveShadow = true;
  g.add(crown, brim);
  return g;
}

/** Builds the hat for an earned id. Returns an empty group for "no hat". */
export function buildHat(id: HatId | "", owned: { dispose(): void }[]): THREE.Group {
  if (id === "top") return topHat(owned);
  if (id === "chef") return chefHat(owned);
  if (id === "straw") return strawHat(owned);
  return new THREE.Group();
}

/** Which hat to wear: the best one earned, in a fixed order. */
export function bestHat(hats: HatId[]): HatId | "" {
  const order: HatId[] = ["straw", "chef", "top"];
  const found = order.find((h) => hats.includes(h));
  return found ?? "";
}

/** A gentle tilt for the hat, so it sits a little differently on each earned hat. */
export function hatTilt(id: HatId | ""): number {
  return clamp(id === "top" ? 0.08 : id === "chef" ? -0.04 : 0.02, -0.1, 0.1);
}
