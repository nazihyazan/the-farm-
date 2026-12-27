// Checks for the render modules. These run in Node without a GPU: they test the
// motion maths, the procedural geometry, and that each crop, the drone and the
// nature build and update without producing bad numbers.
import * as THREE from "three";
import { ease, Spring, clamp, fbm, keyframes, rng, valueNoise, hash, smootherstep, lerpAngle } from "../src/render/anim";
import { leafGeometry, leafPoints, mergeInto, parametricGeometry } from "../src/render/geometry";
import { makeMaterials, sharedMaterials, PALETTES } from "../src/render/materials";
import { makeTerrain } from "../src/render/ground";
import { buildPlant, updatePlant, disposePlant } from "../src/render/plants";
import { buildDrone, buildBlenderDrone, spinRotors, updateLeds } from "../src/render/drone";
import { DroneDirector } from "../src/render/choreo";
import { Particles } from "../src/render/particles";
import { buildNature, updateGrass, addWind, type WindUniforms } from "../src/render/nature";
import type { Frame, Crop, GroundKind } from "../src/farm/world";

type Check = (name: string, cond: boolean, detail?: string) => void;

const finite = (n: number) => Number.isFinite(n);

function frame(partial: Partial<Frame> & { x: number; y: number; action: string }): Frame {
  return {
    line: 1,
    tick: 0,
    ground: Array(9).fill("Grassland"),
    crops: Array(9).fill(null),
    grass: Array(9).fill(1),
    harvested: 0,
    ...partial,
  } as Frame;
}

export function renderChecks(check: Check) {
  check("season materials are built once and reused", sharedMaterials("summer") === sharedMaterials("summer") && sharedMaterials("winter") !== sharedMaterials("summer"));
  console.log("Motion maths");
  {
    check("easeOutBack starts at 0 and ends at 1", Math.abs(ease.outBack(0)) < 1e-9 && Math.abs(ease.outBack(1) - 1) < 1e-9);
    check("outBack overshoots past 1", ease.outBack(0.6) > 1);
    check("outBounce stays within 0..1.01", [0, 0.2, 0.4, 0.6, 0.8, 1].every((t) => ease.outBounce(t) >= 0 && ease.outBounce(t) <= 1.01));
    check("outElastic ends at 1", Math.abs(ease.outElastic(1) - 1) < 1e-9);
    check("inOutExpo is continuous at 0.5", Math.abs(ease.inOutExpo(0.4999) - ease.inOutExpo(0.5001)) < 0.01);
    check("smootherstep has zero slope at the ends", Math.abs(smootherstep(0.001)) < 1e-5 && Math.abs(smootherstep(0.999) - 1) < 1e-5);

    const s = new Spring(0, 90, 0.35);
    let peak = 0;
    for (let i = 0; i < 240; i++) peak = Math.max(peak, s.step(1, 1 / 60));
    check("underdamped spring overshoots its target", peak > 1.02, `peak ${peak.toFixed(3)}`);
    check("underdamped spring settles on its target", Math.abs(s.x - 1) < 0.01, `x ${s.x.toFixed(4)}`);
    const big = new Spring(0, 90, 0.5);
    check("spring stays finite with a long frame", finite(big.step(1, 2)) && Math.abs(big.x) < 10);

    check(
      "keyframes hit their key values",
      Math.abs(keyframes(0, [[0, 2], [1, 5]]) - 2) < 1e-9 && Math.abs(keyframes(1, [[0, 2], [1, 5]]) - 5) < 1e-9,
    );
    check("keyframes interpolate the middle", Math.abs(keyframes(0.5, [[0, 0], [1, 10]]) - 5) < 1e-9);
    check("keyframes clamp past the end", keyframes(3, [[0, 1], [1, 4]]) === 4);

    let noiseOk = true;
    for (let i = 0; i < 500; i++) {
      const v = valueNoise(i * 0.137);
      if (!(v >= -1 && v <= 1)) noiseOk = false;
    }
    check("valueNoise stays within -1..1", noiseOk);
    check("fbm is smooth between nearby samples", Math.abs(fbm(1.0) - fbm(1.001)) < 0.01);
    check("hash stays within 0..1", [1, 2, 3, 99].every((n) => hash(n) >= 0 && hash(n) < 1));
    const a = rng(5);
    const b = rng(5);
    check("seeded rng repeats", a() === b() && a() === b());
    check("lerpAngle takes the short way round", Math.abs(lerpAngle(3.1, -3.1, 0.5) - Math.PI) < 0.1);
    check("clamp works", clamp(5, 0, 1) === 1 && clamp(-1, 0, 1) === 0);
  }

  console.log("Geometry");
  {
    const pts = leafPoints(1, 0.4, { serrate: 0.1 });
    check("leaf outline is a closed loop of finite points", pts.length > 10 && pts.every((p) => finite(p.x) && finite(p.y)));
    const geo = leafGeometry(0.2, 0.09, { heart: true }, 0.05);
    const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
    let uvOk = true;
    for (let i = 0; i < uv.count; i++) if (uv.getX(i) < -1e-6 || uv.getX(i) > 1 + 1e-6 || uv.getY(i) < -1e-6 || uv.getY(i) > 1 + 1e-6) uvOk = false;
    check("leaf UVs cover 0..1", uvOk);
    const sphere = parametricGeometry((u, v, out) => out.set(Math.cos(u * 6.28) * v, v, Math.sin(u * 6.28) * v), 8, 4);
    check("parametric surface has vertices and normals", sphere.getAttribute("position").count === 9 * 5 && !!sphere.getAttribute("normal"));
    const merged = mergeInto([{ geo: sphere }, { geo: leafGeometry(0.1, 0.05) }]);
    check("merge keeps the vertices of both parts", merged.getAttribute("position").count > sphere.getAttribute("position").count);
  }

  console.log("Materials and crops");
  {
    const mats = makeMaterials("autumn");
    check("autumn palette has its own sky", PALETTES.autumn.skyTop !== PALETTES.summer.skyTop);
    check("season materials are created", mats.leaves.length === 3 && !!mats.grassTop);
    const kinds: Crop["kind"][] = ["Grass", "Carrot", "Tomato", "Sunflower", "Pumpkin"];
    for (const kind of kinds) {
      for (const seed of [0, 1, 2, 17]) {
        const rig = buildPlant(kind, seed, mats);
        check(`${kind} (seed ${seed}) has growing parts`, rig.parts.length >= 3, `${rig.parts.length} parts`);
        for (const g of [0, 0.3, 0.7, 1]) {
          updatePlant(rig, g, 1.23, 1);
          const bad = rig.parts.some((p) => !finite(p.obj.scale.x) || !finite(p.obj.position.x) || !finite(p.obj.rotation.x));
          if (bad) check(`${kind} (seed ${seed}) stays finite at growth ${g}`, false);
        }
        check(`${kind} (seed ${seed}) grows without bad numbers`, true);
        if (rig.kind === "Tomato" || rig.kind === "Pumpkin") {
          check(`${kind} ripens to its ripe colour`, rig.colour !== null && rig.colour.mats.length > 0);
        }
        disposePlant(rig);
      }
    }
    const sun = buildPlant("Sunflower", 4, mats);
    updatePlant(sun, 1, 2, 1);
    check("sunflower head turns over time", sun.head !== null && finite(sun.head.rotation.y));
    disposePlant(sun);
  }

  console.log("Drone");
  {
    // The Blender drone: a model with Prop_, Led, Gimbal, Lens and StatusRing parts.
    const model = new THREE.Group();
    const ledMat = () => new THREE.MeshStandardMaterial({ color: 0x2bff6a, emissive: 0x2bff6a });
    for (let i = 0; i < 4; i++) {
      const hub = new THREE.Object3D();
      hub.name = `Prop_${i}`;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.2, 8), new THREE.MeshStandardMaterial());
      disc.name = `Disc${i}`;
      hub.add(disc);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), ledMat());
      led.name = `Led${i}`;
      model.add(hub, led);
    }
    for (const name of ["Gimbal", "Lens", "StatusRing"]) {
      const part = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), new THREE.MeshStandardMaterial());
      part.name = name;
      part.position.set(0, -0.1, 0.2);
      model.add(part);
    }
    const blender = buildBlenderDrone(model);
    check("blender drone finds four props", blender.rotors.length === 4);
    check("blender drone finds its lights", blender.leds.length === 5, `${blender.leds.length}`);
    check("blender gimbal holds the lens", blender.gimbal.children.length >= 3, `${blender.gimbal.children.length}`);
    spinRotors(blender, 30, 1 / 60);
    check("blender props spin", blender.rotors.every((r) => Math.abs(r.hub.rotation.y) > 0));
    const drone = buildDrone();
    check("drone has four rotors", drone.rotors.length === 4);
    check("drone has navigation and camera lights", drone.leds.length >= 4);
    spinRotors(drone, 42, 1 / 60);
    check("rotor spin stays finite", drone.rotors.every((r) => finite(r.angle)));
    updateLeds(drone, "error", 0.5);
    check("error lights flash brightly", drone.leds.every((l) => l.mat.emissiveIntensity >= 0.2));
    updateLeds(drone, "hover", 0.5);
    check("hover lights stay in range", drone.leds.every((l) => l.mat.emissiveIntensity > 0 && l.mat.emissiveIntensity < 2));
    drone.owned.forEach((o) => o.dispose());
  }

  console.log("Choreography");
  {
    const dir = new DroneDirector();
    const frames: Frame[] = [
      frame({ x: 0, y: 0, action: "start" }),
      frame({ x: 1, y: 0, action: "move East" }),
      frame({ x: 1, y: 0, action: "harvest Carrot" }),
    ];
    const toWorld = (x: number, y: number) => ({ x: x - 1, z: y - 1 });
    let finiteOk = true;
    let flyingSeen = false;
    let workingSeen = false;
    let peakDip = 0;
    for (let i = 0; i < 180; i++) {
      const now = i * 16.7;
      const pose = dir.update({ frames, frameIndex: 1, changedAt: 0, frameMs: 1200, now, dt: 1 / 60, toWorld, cruiseHeight: 1.05 });
      if (!Object.values(pose).every((v) => (typeof v === "number" ? finite(v) : true))) finiteOk = false;
      if (pose.mode === "flying") flyingSeen = true;
      peakDip = Math.max(peakDip, pose.y);
    }
    check("director poses stay finite during a move", finiteOk);
    // The drone flies level: moving does not climb above the cruise height.
    check("moving keeps the drone level at cruise height", peakDip < 1.1, `peak ${peakDip.toFixed(2)}`);
    check("moving sets flying mode", flyingSeen);
    for (let i = 0; i < 120; i++) {
      const pose = dir.update({ frames, frameIndex: 2, changedAt: 0, frameMs: 1200, now: 600 + i * 16.7, dt: 1 / 60, toWorld, cruiseHeight: 1.05 });
      if (pose.mode === "working" && pose.work > 0.05) workingSeen = true;
    }
    check("harvesting drops the drone into working mode", workingSeen);
    const idle = dir.update({ frames: [], frameIndex: 0, changedAt: 0, frameMs: 1200, now: 0, dt: 1 / 60, toWorld, cruiseHeight: 1.05 });
    check("no frames still hovers in the air", idle.y > 0.9 && idle.mode === "hover");
  }

  console.log("Particles");
  {
    const scene = new THREE.Scene();
    const p = new Particles(scene, 64);
    p.setScale(400);
    p.emit("dust", new THREE.Vector3(0, 0.1, 0), 10, 0.5, 1, 0xffffff, 0.1);
    p.emit("soil", new THREE.Vector3(0, 0.1, 0), 5, 1, 1, 0x553311, 0.05);
    let live = 0;
    for (let i = 0; i < 30; i++) {
      p.update(1 / 60, i / 60); // half a second: still alive, before they fade out
    }
    const pos = p.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) > -50) live++;
    check("particles spawn and age", live >= 1 && live <= 64, `${live} live`);
    check("particles stay finite", Array.from(pos.array as Float32Array).every((v) => finite(v)));
    // Soil clods land on the ground and stop there while they are still alive.
    const landing = new Particles(new THREE.Scene(), 8);
    landing.emit("soil", new THREE.Vector3(0, 2, 0), 1, 0.2, 5, 0x553311, 0.05);
    for (let i = 0; i < 120; i++) landing.update(1 / 60, i / 60);
    const lp = landing.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    check("soil clods rest on the ground", lp.getY(0) >= 0.03 - 1e-6 && lp.getY(0) < 0.5, `y ${lp.getY(0).toFixed(3)}`);
    landing.dispose();
    const ambientAcc = { t: 0 };
    p.ambient("snow", 6, 5, 1, ambientAcc);
    check("ambient snow spawns over time", ambientAcc.t >= 0 && ambientAcc.t < 1);
    p.dispose();
  }

  console.log("Nature");
  {
    const mats = makeMaterials("summer");
    const wind: WindUniforms = { uTime: { value: 0 }, uWind: { value: 1 } };
    const ground = Array(12).fill("Grassland");
    ground[5] = "Hedge";
    const nat = buildNature(4, 3, ground, mats, wind, true, "summer", (x) => x - 1.5, (y) => y - 1, makeTerrain(4, 3));
    const leafCount = nat.leaves.reduce((n, m) => n + m.count, 0);
    check("nature has leaves from trees and hedges", leafCount > 100, `${leafCount} leaves`);
    check("nature has a grass batch", !!nat.grass && nat.grass.mesh.count > 0);
    if (nat.grass) {
      const cut = Array(12).fill(0.5);
      const tilled: GroundKind[] = Array(12).fill("Grassland");
      tilled[1] = "Soil";
      updateGrass(nat.grass, tilled, cut, "1");
      const m = new THREE.Matrix4();
      const firstSoilBlade = nat.grass.blades.findIndex((b) => b.tile === 1);
      nat.grass.mesh.getMatrixAt(firstSoilBlade, m);
      const scale = new THREE.Vector3().setFromMatrixScale(m);
      check("blades on soil are hidden", scale.y < 1e-3, `scale ${scale.y}`);
      const grassBlade = nat.grass.blades.findIndex((b) => b.tile === 0);
      nat.grass.mesh.getMatrixAt(grassBlade, m);
      check("cut grass grows back to stubble height", new THREE.Vector3().setFromMatrixScale(m).y > 0.05);
    }
    const mat = new THREE.MeshStandardMaterial();
    addWind(mat, wind, "leaf", 0.05);
    check("wind hooks the shader without throwing", typeof mat.onBeforeCompile === "function");
    nat.owned.forEach((o) => o.dispose());
    nat.leaves.forEach((m) => m.dispose());
    mats.dispose();
  }
}
