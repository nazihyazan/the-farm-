// The drone: a quadcopter built from real parts. Carbon-fibre frame with
// tapered arms, glossy canopy, motors with bells, two-blade props with motion
// blur, a gimbal camera that stays level, landing gear and status lights.
// Motion itself is driven by choreo.ts; this file only owns the parts.
import * as THREE from "three";
import { clamp } from "./anim";
import { leafPoints, mergeInto } from "./geometry";
import { carbonTexture, propBlurTexture } from "./textures";

export type LedMode = "flying" | "working" | "hover" | "error";

interface Rotor {
  hub: THREE.Object3D;
  dir: 1 | -1;
  angle: number;
  blur: THREE.Mesh;
  blurMat: THREE.Material;
}

interface Led {
  mat: THREE.MeshStandardMaterial;
  colour: number;
  /** Lights that flash when the drone is in error or working. */
  role: "nav" | "rear";
}

export interface DroneRig {
  /** Placed and tilted by the director each frame. */
  root: THREE.Group;
  /** The camera gimbal, which tilts to keep the lens steady or look down at a crop. */
  gimbal: THREE.Group;
  rotors: Rotor[];
  leds: Led[];
  /** Where a hat sits, on top of the canopy. */
  hatAnchor: THREE.Group;
  owned: { dispose(): void }[];
}

/** A tapered arm, along -z from the centre. */
function armGeometry(length: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.035, 0);
  shape.lineTo(0.035, 0);
  shape.lineTo(0.022, length);
  shape.lineTo(-0.022, length);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.016, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 1 });
  geo.translate(0, 0, -0.008);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** A rounded plate for the central frame. */
function plateGeometry(w: number, d: number, r: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -d / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r);
  s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d);
  s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 4 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.03, 0);
  return geo;
}

/** Two blades of a prop, lying flat, as one geometry. */
function propGeometry(): THREE.BufferGeometry {
  const pts = leafPoints(0.112, 0.011, { tipPower: 0.6 }).map((p) => new THREE.Vector2(p.x, p.y));
  const blade = new THREE.ShapeGeometry(new THREE.Shape(pts), 1);
  blade.rotateX(-Math.PI / 2);
  const other = blade.clone().rotateY(Math.PI);
  const merged = mergeInto([{ geo: blade }, { geo: other }]);
  blade.dispose();
  other.dispose();
  return merged;
}

/** A motor bell: a short lathe with a flared base. */
function motorGeometry(): THREE.BufferGeometry {
  const profile: [number, number][] = [
    [0, 0.0],
    [0.034, 0.0],
    [0.042, 0.008],
    [0.045, 0.03],
    [0.041, 0.05],
    [0.03, 0.062],
    [0.0, 0.066],
  ];
  return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 28);
}

/** The white canopy: a dome, stretched a little along the nose. */
function canopyGeometry(): THREE.BufferGeometry {
  const profile: [number, number][] = [
    [0.0, 0.0],
    [0.1, 0.0],
    [0.128, 0.018],
    [0.148, 0.05],
    [0.152, 0.08],
    [0.138, 0.104],
    [0.1, 0.12],
    [0.05, 0.128],
    [0.0, 0.13],
  ];
  const geo = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 36);
  geo.scale(1.12, 1, 0.95);
  return geo;
}

/** Landing gear: two skids and four legs, as one geometry. */
function gearGeometry(): THREE.BufferGeometry {
  const parts: { geo: THREE.BufferGeometry }[] = [];
  for (const side of [-1, 1]) {
    const x = side * 0.115;
    const skid = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, -0.13, -0.15),
      new THREE.Vector3(x, -0.135, 0),
      new THREE.Vector3(x, -0.13, 0.15),
    ]);
    parts.push({ geo: new THREE.TubeGeometry(skid, 12, 0.0065, 6, false) });
    for (const z of [-0.09, 0.09]) {
      const leg = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, 0.02, z),
        new THREE.Vector3(x * 1.05, -0.06, z),
        new THREE.Vector3(x, -0.125, z),
      ]);
      parts.push({ geo: new THREE.TubeGeometry(leg, 8, 0.0055, 6, false) });
    }
  }
  const merged = mergeInto(parts);
  parts.forEach((p) => p.geo.dispose());
  return merged;
}

/** Builds the drone at its rest position. It owns its textures, so a season change never touches it. */
/**
 * The drone from the Blender model (models/build_models.py). The model already
 * has its frame, motors, canopy and lights; this only wires up the parts the
 * game animates: the props (Prop_0..3), the status lights, and the camera
 * gimbal. Shared model assets are never disposed here, because the model cache
 * owns them.
 */
export function buildBlenderDrone(model: THREE.Object3D): DroneRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hatAnchor = new THREE.Group();
  hatAnchor.position.set(0, 0.13, 0);
  body.add(hatAnchor);

  // The exported model has its propellers standing up like a wall. Rotating it a
  // quarter turn about X lays the rotor discs flat, so the drone flies level.
  const copy = model.clone(true);
  copy.rotation.x = Math.PI / 2;
  body.add(copy);
  copy.updateMatrixWorld(true);

  const gimbal = new THREE.Group();
  body.add(gimbal);
  const gimbalNode = copy.getObjectByName("Gimbal");
  if (gimbalNode) gimbal.position.setFromMatrixPosition(gimbalNode.matrixWorld);
  for (const name of ["Gimbal", "Lens", "StatusRing"]) {
    const part = copy.getObjectByName(name);
    if (part) gimbal.attach(part);
  }

  const rotors: Rotor[] = [];
  const leds: Led[] = [];
  const props: THREE.Object3D[] = [];
  copy.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
    if (o.name.startsWith("Prop_")) props.push(o);
  });
  props.sort((a, b) => a.name.localeCompare(b.name));
  // Each prop turns about the drone's vertical axis: an outer group keeps the
  // model's frame (a quarter turn so the local Y points up), and an inner group
  // spins. The blades stay where the model put them.
  props.forEach((prop, i) => {
    const outer = new THREE.Group();
    outer.position.copy(prop.position);
    outer.rotation.x = Math.PI / 2;
    const spin = new THREE.Group();
    prop.position.set(0, 0, 0);
    prop.parent?.add(outer);
    outer.add(spin);
    spin.add(prop);
    const hub = spin;
    // Each prop's disc is its blur: it is transparent so it can fade in at speed.
    const discs: THREE.Mesh[] = [];
    hub.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name.startsWith("Disc")) discs.push(o);
    });
    const blur = discs[0];
    if (!blur) return;
    const blurMat = blur.material as THREE.Material;
    blurMat.transparent = true;
    blurMat.opacity = 0;
    blurMat.depthWrite = false;
    rotors.push({ hub, dir: i % 2 === 0 ? 1 : -1, angle: i * 0.7, blur, blurMat });
  });

  // Scan the body, not the copy: the gimbal parts were moved under the gimbal above.
  body.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial)) return;
    if (o.name.startsWith("Led")) {
      const n = Number(o.name.slice(3));
      leds.push({ mat: o.material, colour: o.material.color.getHex(), role: n < 2 ? "nav" : "rear" });
    } else if (o.name === "StatusRing") {
      leds.push({ mat: o.material, colour: o.material.color.getHex(), role: "rear" });
    }
  });

  return { root, gimbal, rotors, leds, hatAnchor, owned: [] };
}

export function buildDrone(): DroneRig {
  const owned: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x);
    return x;
  };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const carbonMap = track(carbonTexture() ?? new THREE.Texture());
  const carbonMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2a3038, map: carbonMap, roughness: 0.38, metalness: 0.25 }),
  );
  const shellMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0xf1f4f7, roughness: 0.28, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.12 }),
  );
  const aluMat = track(new THREE.MeshStandardMaterial({ color: 0xb9c1ca, roughness: 0.3, metalness: 0.85 }));
  const bellMat = track(new THREE.MeshStandardMaterial({ color: 0x1b1f25, roughness: 0.35, metalness: 0.6 }));
  const propMat = track(new THREE.MeshStandardMaterial({ color: 0x1f2328, roughness: 0.25, metalness: 0.1, side: THREE.DoubleSide }));
  const glassMat = track(new THREE.MeshPhysicalMaterial({ color: 0x0a1624, roughness: 0.04, metalness: 0.2, clearcoat: 1 }));
  const yellowMat = track(new THREE.MeshStandardMaterial({ color: 0xffc247, roughness: 0.5, emissive: 0x3a2400, emissiveIntensity: 0.4 }));
  const gearMat = track(new THREE.MeshStandardMaterial({ color: 0x20252c, roughness: 0.5 }));

  // Frame plate and battery.
  const plate = new THREE.Mesh(track(plateGeometry(0.27, 0.27, 0.05)), carbonMat);
  plate.castShadow = true;
  plate.receiveShadow = true;
  body.add(plate);
  const battery = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 0.05, 0.085)), yellowMat);
  battery.position.set(0, -0.012, 0);
  battery.castShadow = true;
  body.add(battery);

  // Arms: four tapered carbon bars, each reaching a motor.
  const arm = track(armGeometry(0.5));
  const motorGeo = track(motorGeometry());
  const propGeo = track(propGeometry());
  const hubGeo = track(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 12));
  const blurGeo = track(new THREE.CircleGeometry(0.118, 40));
  const blurTex = track(propBlurTexture() ?? new THREE.Texture());
  const rotors: Rotor[] = [];
  const leds: Led[] = [];
  const motorPos = (yaw: number) => new THREE.Vector3(-Math.sin(yaw) * 0.354, 0, -Math.cos(yaw) * 0.354);

  const ledColours = [0x2bff6a, 0xff3b3b, 0xffffff, 0xffffff];
  const yaws = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
  yaws.forEach((yaw, i) => {
    const a = new THREE.Mesh(arm, carbonMat);
    a.rotation.y = yaw;
    a.castShadow = true;
    a.receiveShadow = true;
    body.add(a);

    const mp = motorPos(yaw);
    const motor = new THREE.Mesh(motorGeo, bellMat);
    motor.position.set(mp.x, 0.0, mp.z);
    motor.castShadow = true;
    body.add(motor);
    const shaft = new THREE.Mesh(hubGeo, aluMat);
    shaft.position.set(mp.x, 0.07, mp.z);
    body.add(shaft);

    const hub = new THREE.Group();
    hub.position.set(mp.x, 0.09, mp.z);
    const blades = new THREE.Mesh(propGeo, propMat);
    blades.castShadow = true;
    hub.add(blades);
    const blurMat = track(new THREE.MeshBasicMaterial({ map: blurTex, transparent: true, opacity: 0, depthWrite: false, color: 0xdfe8f2 }));
    const blur = new THREE.Mesh(blurGeo, blurMat);
    blur.position.y = 0.004;
    blur.renderOrder = 2;
    hub.add(blur);
    body.add(hub);

    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    rotors.push({ hub, dir, angle: i * 0.7, blur, blurMat });

    // Navigation lights: front-left green, front-right red, rear white.
    const colour = ledColours[i];
    const ledMat = track(new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 1.2 }));
    const led = new THREE.Mesh(track(new THREE.SphereGeometry(0.016, 10, 8)), ledMat);
    led.position.set(mp.x, 0.085, mp.z);
    body.add(led);
    leds.push({ mat: ledMat, colour, role: i < 2 ? "nav" : "rear" });
  });

  // Canopy: the shell over the top of the frame, with a dark glass window at the nose.
  const canopy = new THREE.Mesh(track(canopyGeometry()), shellMat);
  canopy.position.y = 0.075;
  canopy.castShadow = true;
  body.add(canopy);
  const glassDome = new THREE.Mesh(track(new THREE.SphereGeometry(0.06, 16, 10, 0, Math.PI * 2, 0, Math.PI / 3)), glassMat);
  glassDome.scale.set(1.8, 0.45, 1.1);
  glassDome.position.set(0, 0.1, 0.07);
  body.add(glassDome);

  // Antenna with a blue tip.
  const antenna = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0035, 0.0035, 0.1, 6)), gearMat);
  antenna.position.set(-0.08, 0.17, -0.09);
  antenna.rotation.z = 0.12;
  body.add(antenna);
  const tip = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.008, 8, 6)),
    track(new THREE.MeshStandardMaterial({ color: 0x7ddcff, emissive: 0x2a7fa8, emissiveIntensity: 0.9 })),
  );
  tip.position.set(-0.088, 0.22, -0.095);
  body.add(tip);

  // Landing gear.
  const gear = new THREE.Mesh(track(gearGeometry()), gearMat);
  gear.castShadow = true;
  body.add(gear);

  // Camera gimbal: a small two-part pivot on the nose, with a lens and a status ring.
  const gimbal = new THREE.Group();
  gimbal.position.set(0, -0.06, 0.13);
  body.add(gimbal);
  const camBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.075, 0.07, 0.07)), carbonMat);
  camBody.castShadow = true;
  gimbal.add(camBody);
  const lens = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.034, 0.04, 22)), glassMat);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 0, 0.052);
  gimbal.add(lens);
  const ringMat = track(new THREE.MeshStandardMaterial({ color: 0x7ddcff, emissive: 0x2a7fa8, emissiveIntensity: 0.9 }));
  const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.036, 0.0075, 8, 26)), ringMat);
  ring.position.set(0, 0, 0.05);
  gimbal.add(ring);
  leds.push({ mat: ringMat, colour: 0x7ddcff, role: "rear" });

  // Where hats sit: on top of the canopy.
  const hatAnchor = new THREE.Group();
  hatAnchor.position.set(0, 0.13, 0);
  body.add(hatAnchor);

  return { root, gimbal, rotors, leds, hatAnchor, owned };
}

/** Spins the props. Above a set speed, the blur disc fades in to show motion. */
export function spinRotors(rig: DroneRig, speed: number, dt: number) {
  for (const rot of rig.rotors) {
    rot.angle += dt * speed * rot.dir;
    rot.hub.rotation.y = rot.angle;
    rot.blurMat.opacity = clamp((speed - 16) / 40, 0, 0.55);
  }
}

/** Sets the lights for what the drone is doing. */
export function updateLeds(rig: DroneRig, mode: LedMode, time: number) {
  for (const led of rig.leds) {
    let k: number;
    if (mode === "error") k = Math.sin(time * 14) > 0 ? 2.2 : 0.2;
    else if (mode === "working") k = 1.0 + 0.6 * Math.sin(time * 6 + (led.role === "nav" ? 0 : 2));
    else if (mode === "hover") k = 0.6 + 0.4 * Math.sin(time * 2.2 + (led.role === "nav" ? 0 : 1));
    else k = led.role === "nav" ? 1.2 : 0.9;
    led.mat.emissiveIntensity = k;
  }
}
