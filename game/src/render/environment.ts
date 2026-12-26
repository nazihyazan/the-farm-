// The world around the farm: a sky dome that shades from the zenith to the
// horizon, a soft sun glow, drifting clouds, lights that match the season,
// and a studio environment map so metal and glossy parts reflect something
// real instead of looking flat.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { clamp, rng } from "./anim";
import type { Palette } from "./materials";
import { cloudTexture } from "./textures";

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSun;
varying vec3 vDir;
void main() {
  float h = clamp(vDir.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
  float sunAmt = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
  col += uSun * (pow(sunAmt, 18.0) * 0.45 + pow(sunAmt, 180.0) * 0.8);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export interface Environment {
  sky: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  clouds: THREE.Group;
  cloudMats: THREE.MeshBasicMaterial[];
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
  owned: { dispose(): void }[];
  /** Updates the sky, clouds, and sun to a season. */
  applyPalette(p: Palette): void;
  /** Drifts the clouds across the sky. */
  update(dt: number): void;
  dispose(): void;
}

/** The sun's direction in the sky, matching the shadow light in the scene. */
export const SUN_DIR = new THREE.Vector3(4, 9, 5).normalize();

export function buildEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer, p: Palette): Environment {
  const owned: { dispose(): void }[] = [];

  // Sky dome: a big inside-out sphere with a gradient and a sun glow.
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: {
      uTop: { value: new THREE.Color(p.skyTop) },
      uHorizon: { value: new THREE.Color(p.skyHorizon) },
      uSunDir: { value: SUN_DIR.clone() },
      uSun: { value: new THREE.Color(p.sun) },
    },
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), skyMat);
  sky.renderOrder = -1;
  scene.add(sky);
  owned.push(skyMat, sky.geometry);

  // Clouds: a few soft patches that drift slowly across the sky.
  const clouds = new THREE.Group();
  const cloudMats: THREE.MeshBasicMaterial[] = [];
  const r = rng(42);
  for (let i = 0; i < 7; i++) {
    const tex = cloudTexture(i + 1);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.8 * p.cloud, depthWrite: false, fog: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9 + r() * 7, 4 + r() * 2), mat);
    const a = (i / 7) * Math.PI * 2 + r() * 0.4;
    mesh.position.set(Math.cos(a) * (28 + r() * 10), 12 + r() * 4, Math.sin(a) * (28 + r() * 10));
    mesh.lookAt(0, 0, 0); // faces the middle of the sky, so the camera sees its front
    clouds.add(mesh);
    cloudMats.push(mat);
    owned.push(mat, mesh.geometry);
    if (tex) owned.push(tex);
  }
  scene.add(clouds);

  // Lights: a sky-coloured hemisphere, a warm sun with shadows, and a cool fill from the other side.
  const hemi = new THREE.HemisphereLight(p.hemiSky, p.hemiGround, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(p.sun, p.sunPower * 0.9);
  sun.position.copy(SUN_DIR).multiplyScalar(12);
  sun.castShadow = true;
  // 1024 keeps the shadows sharp enough at a fraction of the GPU cost of 2048.
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xcfe3ff, 0.45);
  fill.position.set(-6, 5, -4);
  scene.add(fill);

  // Studio reflections: lets the glossy shell, metal motors and wet-looking leaves catch light.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;
  owned.push(envTex);
  pmrem.dispose();

  return {
    sky,
    skyMat,
    clouds,
    cloudMats,
    hemi,
    sun,
    fill,
    owned,
    applyPalette(pal: Palette) {
      skyMat.uniforms.uTop.value.set(pal.skyTop);
      skyMat.uniforms.uHorizon.value.set(pal.skyHorizon);
      skyMat.uniforms.uSun.value.set(pal.sun);
      hemi.color.set(pal.hemiSky);
      hemi.groundColor.set(pal.hemiGround);
      sun.color.set(pal.sun);
      sun.intensity = pal.sunPower * 0.9;
      cloudMats.forEach((m) => (m.opacity = 0.8 * pal.cloud));
    },
    update(dt: number) {
      clouds.children.forEach((c, i) => {
        c.position.x += dt * (0.25 + i * 0.03);
        if (c.position.x > 40) c.position.x = -40;
      });
    },
    dispose() {
      owned.forEach((o) => o.dispose());
      scene.remove(sky, clouds, hemi, sun, fill);
      scene.environment = null;
    },
  };
}

/** Nudges the scene's exposure up or down a little, so bright seasons do not wash out. */
export function exposureFor(p: Palette): number {
  return clamp(0.95 + (p.sunPower - 1.7) * 0.12, 0.85, 1.15);
}
