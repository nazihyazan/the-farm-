// Choreography: turns the game's frames into the drone's motion. Movement is
// an eased path with a takeoff squat and a landing settle. The yaw, pitch and
// roll follow springs, so they overshoot a little and then settle, the way a
// real airframe does. Each action (move, plant, till, harvest, mow) has its own
// body language, and the camera gimbal keeps the lens level unless it is
// looking down at a crop.
import { clamp, ease, fbm, lerp, smootherstep, Spring, wrapPi } from "./anim";
import type { Frame } from "../farm/world";

export interface DronePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** Positive tilts the lens down toward the crop. */
  gimbal: number;
  /** Target propeller speed in radians per second. */
  rotorSpeed: number;
  mode: "flying" | "working" | "hover";
  /** Amount the drone is dropping toward the ground for a working action, 0..1. */
  work: number;
  /** Sideways sweep during a mowing pass or tilling, in world units. */
  sweep: number;
}

export interface DirectorInput {
  frames: Frame[];
  frameIndex: number;
  /** When the current frame started (ms, same clock as `now`). */
  changedAt: number;
  /** How long one step takes (ms). */
  frameMs: number;
  now: number;
  dt: number;
  /** Converts board coordinates to world coordinates. */
  toWorld: (x: number, y: number) => { x: number; z: number };
  cruiseHeight: number;
  /** Player's flight settings. When missing, only cruiseHeight is used. */
  flight?: FlightSettings;
}

/** How the player wants the drone to fly. Saved in settings and applied live. */
export interface FlightSettings {
  /** Cruise height above the tiles (world units). */
  height: number;
  /** How far the drone leans into a move and a turn: 0 is level, 2 is a strong lean. */
  tilt: number;
  /** Response: 0.5 is floaty and slow to react, 2 is snappy. */
  smooth: number;
  /** When on, the camera follows the drone instead of staying on the board. */
  follow: boolean;
}

export const DEFAULT_FLIGHT: FlightSettings = { height: 1.05, tilt: 1, smooth: 1, follow: false };

/** Keeps saved settings inside the ranges the sliders allow. */
export function clampFlight(f: Partial<FlightSettings>): FlightSettings {
  return {
    height: clamp(f.height ?? DEFAULT_FLIGHT.height, 0.7, 2),
    tilt: clamp(f.tilt ?? DEFAULT_FLIGHT.tilt, 0, 2),
    smooth: clamp(f.smooth ?? DEFAULT_FLIGHT.smooth, 0.5, 2),
    follow: !!(f.follow ?? DEFAULT_FLIGHT.follow),
  };
}

export class DroneDirector {
  private yawSpring = new Spring(0, 70, 0.32);
  private pitchSpring = new Spring(0, 90, 0.45);
  private rollSpring = new Spring(0, 90, 0.4);
  private gimbalSpring = new Spring(0.2, 60, 0.75);
  private heading = 0;
  private smoothness = 1;

  /** Rebuilds the springs when the response setting changes, keeping their position. */
  private applySmooth(s: number) {
    if (s === this.smoothness) return;
    this.smoothness = s;
    this.yawSpring = new Spring(this.yawSpring.x, 70 * s, 0.32);
    this.pitchSpring = new Spring(this.pitchSpring.x, 90 * s, 0.45);
    this.rollSpring = new Spring(this.rollSpring.x, 90 * s, 0.4);
  }

  update(input: DirectorInput): DronePose {
    const { frames, frameIndex, changedAt, frameMs, now, dt, toWorld } = input;
    const flight = clampFlight(input.flight ?? { height: input.cruiseHeight });
    const cruiseHeight = flight.height;
    this.applySmooth(flight.smooth);
    const frame = frames[frameIndex];
    if (!frame) return this.idle(cruiseHeight, now, dt);
    const prev = frames[Math.max(0, frameIndex - 1)] ?? frame;

    const t = clamp((now - changedAt) / Math.max(1, frameMs), 0, 1);
    const action = frame.action;
    const moving = action.startsWith("move") && frameIndex > 0;
    const jump = Math.abs(frame.x - prev.x) > 1 || Math.abs(frame.y - prev.y) > 1;
    const glide = moving && !jump;
    const mowing = action.startsWith("mow") && frameIndex > 0;
    const tilling = action.startsWith("till") && frameIndex > 0;
    const harvesting = action.startsWith("harvest") && frameIndex > 0;
    const planting = action.startsWith("plant") && frameIndex > 0;
    const working = mowing || tilling || harvesting || planting;

    // Position on the board, eased along the path between the last tile and this one.
    const e = glide ? smootherstep(t) : 1;
    const bx = glide ? lerp(prev.x, frame.x, e) : frame.x;
    const by = glide ? lerp(prev.y, frame.y, e) : frame.y;
    // Flight stays level: a tiny dip at the middle of a move, not a climb per tile.
    const world = toWorld(bx, by);

    // Heading: turn toward the direction of travel. The spring overshoots a touch on the turn.
    if (glide && (frame.x !== prev.x || frame.y !== prev.y)) {
      this.heading = Math.atan2(frame.x - prev.x, frame.y - prev.y);
    }
    // Aim the spring the short way round, so a heading that wraps past ±PI does not spin the drone.
    const yaw = this.yawSpring.step(this.yawSpring.x + wrapPi(this.heading - this.yawSpring.x), dt);
    const yawRate = this.yawSpring.v;

    // Pitch: nose down while speeding up, nose up while braking.
    const pitchTarget = glide ? 0.06 : 0;
    const pitch = this.pitchSpring.step((pitchTarget + (working ? 0.04 : 0)) * flight.tilt, dt);

    // Roll: bank into a turn, and roll slightly during a mowing pass.
    const sweepAmt = mowing ? Math.sin(t * Math.PI * 4) * 0.12 : tilling ? Math.sin(t * Math.PI * 4) * 0.06 : 0;
    const rollTarget = (clamp(-yawRate * 0.02, -0.22, 0.22) + sweepAmt * 0.6) * flight.tilt;
    const roll = this.rollSpring.step(rollTarget, dt);

    // Work: how far the drone drops toward the crop, eased in and out.
    let work = 0;
    if (harvesting) work = Math.sin(Math.PI * t) * 0.3;
    else if (planting) work = Math.sin(Math.PI * t) * 0.22;
    else if (tilling) work = Math.sin(Math.PI * t) * 0.18;
    else if (mowing) work = Math.sin(Math.PI * t) * 0.42;
    const sweep = mowing ? Math.sin(t * Math.PI * 4) * 0.12 : tilling ? Math.sin(t * Math.PI * 4) * 0.08 : 0;

    // The camera looks down when working on a crop, and levels off when flying.
    let gimbalTarget = 0.2;
    if (harvesting || planting) gimbalTarget = 0.85 * Math.sin(Math.PI * clamp(t * 1.2, 0, 1)) + 0.2;
    else if (moving) gimbalTarget = 0.12;
    else if (mowing || tilling) gimbalTarget = 0.5;
    const gimbal = this.gimbalSpring.step(gimbalTarget, dt);

    // A little hover drift that never repeats exactly, so the drone never looks frozen.
    const drift = now / 1000;
    const hoverX = fbm(drift * 0.35, 2) * 0.02;
    const hoverY = fbm(drift * 0.55 + 3, 2) * 0.025;
    const hoverZ = fbm(drift * 0.3 + 7, 2) * 0.02;

    return {
      x: world.x + sweep + hoverX,
      y: cruiseHeight - work + hoverY,
      z: world.z + hoverZ,
      yaw,
      pitch: pitch + fbm(drift * 0.9 + 11, 2) * 0.012,
      roll: roll + fbm(drift * 0.8 + 5, 2) * 0.012,
      gimbal,
      rotorSpeed: glide ? 42 : mowing ? 28 : tilling ? 26 : working ? 22 : 14,
      mode: glide ? "flying" : working ? "working" : "hover",
      work,
      sweep,
    };
  }

  /** Hovering with no frame to show: keeps the drone in the air and drifting. */
  private idle(cruise: number, now: number, dt: number): DronePose {
    const drift = now / 1000;
    const yaw = this.yawSpring.step(this.yawSpring.x + wrapPi(this.heading - this.yawSpring.x), dt);
    return {
      x: fbm(drift * 0.35, 2) * 0.02,
      y: cruise + fbm(drift * 0.55 + 3, 2) * 0.025,
      z: fbm(drift * 0.3 + 7, 2) * 0.02,
      yaw,
      pitch: this.pitchSpring.step(0, dt),
      roll: this.rollSpring.step(0, dt),
      gimbal: this.gimbalSpring.step(0.2, dt),
      rotorSpeed: 14,
      mode: "hover",
      work: 0,
      sweep: 0,
    };
  }
}
