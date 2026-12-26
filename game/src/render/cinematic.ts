// The camera's own motion, layered on top of the user's orbit controls: an
// intro fly-in when a board appears, a slow handheld sway so the view never
// looks locked off, and a short shake ("trauma") when something big happens,
// such as a harvest. The offset is removed before the controls update and
// added back after, so orbiting still works.
import * as THREE from "three";
import { clamp, ease, fbm } from "./anim";

const INTRO_SECONDS = 1.8;

export class CameraRig {
  private trauma = 0;
  private intro = INTRO_SECONDS;
  private readonly applied = new THREE.Vector3();
  private time = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  /** Adds stress that shakes the view and fades over about half a second. */
  kick(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Starts the fly-in, from high and far to the normal view. */
  startIntro() {
    this.intro = 0;
  }

  /** Call before the orbit controls update: takes the last offset off the camera. */
  before() {
    this.camera.position.sub(this.applied);
    this.applied.set(0, 0, 0);
  }

  /** Call after the orbit controls update: applies this frame's offset. */
  after(dt: number, now: number) {
    this.time += dt;
    this.intro = Math.min(INTRO_SECONDS, this.intro + dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.8);

    const t = now / 1000;
    // Fly-in: starts well above and back, and eases down to the view.
    const k = 1 - ease.outExpo(clamp(this.intro / INTRO_SECONDS, 0, 1));
    const intro = new THREE.Vector3(0, 3.2, 4.5).multiplyScalar(k);

    // Handheld sway: very small and slow, never the same twice.
    const sway = new THREE.Vector3(fbm(t * 0.27, 2) * 0.05, fbm(t * 0.31 + 4, 2) * 0.035, fbm(t * 0.23 + 9, 2) * 0.05);

    // Shake: strength grows with the square of trauma, so small hits stay small.
    const amp = 0.14 * this.trauma * this.trauma;
    const shake = new THREE.Vector3(
      (fbm(t * 23, 2)) * amp,
      (fbm(t * 27 + 5, 2)) * amp * 0.6,
      (fbm(t * 19 + 11, 2)) * amp,
    );

    this.applied.copy(intro).add(sway).add(shake);
    this.camera.position.add(this.applied);
  }
}
