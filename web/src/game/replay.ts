import type { GameState, ItemId, RunEvent, RunMeta, RunOutput, TraceStep } from '../types';
import { clone, compactPopupText, eventTone } from './state';
import { sound, type SfxKind } from './sound';

/** Visual overhead while a helper drone flies in from off-field (sim seconds). */
export const DRONE_ENTER_SECONDS = 0.85;
/** Visual overhead while a helper drone leaves the field (sim seconds). */
export const DRONE_LEAVE_SECONDS = 0.75;
/** Where helper drones come from and return to, in tile units outside the field. */
const OFF_FIELD_X = 2.6;
const OFF_FIELD_Y = -2.9;

/** A drone's sampled pose at the current simulated time. */
export interface DronePose {
  id: number;
  /** Logical tile the drone stands on / is heading toward. */
  x: number;
  y: number;
  /** Continuous tile-space position used for drawing (may sit off-field). */
  fx: number;
  fy: number;
  alpha: number;
  /** Whole-body squash while acting (1 = neutral). */
  squash: number;
  /** Downward action dip in tile units. */
  dip: number;
  /** Screen-space travel heading in radians (0 = right, +PI/2 = toward camera). */
  heading: number;
  /** 0..1 visual altitude cue for hops, fly-ins and scanning. */
  lift: number;
  /** Ground speed in tiles per simulated second (0 while hovering). */
  speed: number;
  /** Active API kind ('' when moving or idle). */
  action: string;
  /** 0..1 progress through the active call. */
  actionProgress: number;
  /** True while cruising between tiles or flying in/out. */
  moving: boolean;
}

export interface ActiveTile {
  x: number;
  y: number;
  drone: number;
  kind: string;
}

export interface FrameSample {
  drones: DronePose[];
  activeTiles: ActiveTile[];
}

/** One API call currently executing (or held while paused). */
export interface ExecCall {
  drone: number;
  line: number;
  col: number;
  api: string;
  kind: string;
  t0: number;
  t1: number;
  progress: number;
  spawned?: number;
}

export interface ExecSnapshot {
  simTime: number;
  paused: boolean;
  calls: ExecCall[];
  primary: ExecCall | null;
  /** All drones with an active call, unique and sorted. */
  activeDrones: number[];
}

export type PopupTone = 'gain' | 'tech' | 'magic' | 'warn' | 'info';

export interface Popup {
  id: number;
  text: string;
  tone: PopupTone;
  tx: number;
  ty: number;
  start: number;
  life: number;
  slot: number;
}

export interface Particle {
  tx: number;
  ty: number;
  /** Velocity in tile units per real second. */
  vx: number;
  vy: number;
  /** Size in fraction of a tile. */
  size: number;
  color: string;
  start: number;
  life: number;
  rot: number;
  vrot: number;
}

export interface FeedItem {
  t: number;
  kind: string;
  text: string;
  res?: Partial<Record<ItemId, number>>;
  drone?: number;
  tone: PopupTone;
}

export interface ReplayCallbacks {
  onTick: () => void;
  onFinish: (finalState: GameState, meta: RunMeta) => void;
}

interface DroneTrack {
  id: number;
  isLead: boolean;
  spawnT: number;
  spawnX: number;
  spawnY: number;
  leaveT: number | null;
  leaveX: number;
  leaveY: number;
  steps: TraceStep[];
}

const MAX_FEED = 240;
const EPS = 1e-9;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lerpNum = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (t: number): number => t * t * (3 - 2 * t);
/** Default screen heading: nose toward the camera (down-screen). */
const IDLE_HEADING = Math.PI / 2;

function isMoveStep(step: TraceStep): boolean {
  return step.api === 'move_dir' && (step.from_x !== step.to_x || step.from_y !== step.to_y);
}

/** Index of the last step in `steps` whose `t0 <= s`, or -1. */
function lastStartedIndex(steps: TraceStep[], s: number): number {
  let lo = 0;
  let hi = steps.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (steps[mid].t0 <= s + EPS) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return idx;
}

/**
 * Drives a shift replay in real time. Events update the world state and
 * popups; the runtime trace drives drone motion, active tiles, execution
 * highlights and step-by-step execution in the same simulated clock.
 */
export class ReplayEngine {
  readonly startState: GameState;
  readonly finalState: GameState;
  readonly events: RunEvent[];
  readonly trace: TraceStep[];
  readonly meta: RunMeta;
  readonly startTime: number;
  readonly endTime: number;
  readonly duration: number;

  state: GameState;
  patchTime: number[];
  simTime: number;
  speed: number;
  paused = false;
  active = false;
  done = false;

  popups: Popup[] = [];
  particles: Particle[] = [];
  feed: FeedItem[] = [];
  lastEventText = '';
  lastEventKind = '';

  private tracks = new Map<number, DroneTrack>();
  private fallback = new Map<number, { x: number; y: number }>();
  private idx = 0;
  private raf = 0;
  private lastTs = 0;
  private lastNotify = 0;
  private popupSeq = 0;
  private callbacks: ReplayCallbacks;

  constructor(output: RunOutput, startState: GameState, speed: number, callbacks: ReplayCallbacks) {
    this.finalState = clone(output.state);
    this.events = output.events;
    this.trace = output.trace ?? [];
    this.meta = output.meta;
    this.startState = clone(startState);
    this.startTime = output.meta.time_start;

    // The shift bell normally lands exactly 60 simulated seconds later.
    // Guard against events or trace steps that sit beyond the recorded end.
    let end = output.meta.time_end;
    for (const ev of this.events) end = Math.max(end, ev.t);
    for (const st of this.trace) end = Math.max(end, st.t1, st.t0);
    this.endTime = end;
    this.duration = Math.max(0.001, this.endTime - this.startTime);
    this.simTime = this.startTime;
    this.speed = speed;
    this.callbacks = callbacks;

    this.state = clone(startState);
    this.patchTime = new Array(this.state.tiles.length).fill(this.startTime);
    this.buildTracks();
    this.feed.push({
      t: this.startTime,
      kind: 'shift',
      text: `Shift began on a ${this.state.size}×${this.state.size} field — the bell rings in 60 simulated seconds.`,
      tone: 'info',
    });
  }

  private ensureTrack(id: number): DroneTrack {
    let track = this.tracks.get(id);
    if (!track) {
      track = {
        id,
        isLead: id === 0,
        spawnT: this.startTime,
        spawnX: 0,
        spawnY: 0,
        leaveT: null,
        leaveX: 0,
        leaveY: 0,
        steps: [],
      };
      this.tracks.set(id, track);
    }
    return track;
  }

  private buildTracks(): void {
    this.fallback.set(0, { x: 0, y: 0 });
    this.ensureTrack(0);
    for (const step of this.trace) {
      if (step.kind === 'spawn' && step.spawned != null) {
        const child = this.ensureTrack(step.spawned);
        child.spawnT = step.t1;
        child.spawnX = step.to_x;
        child.spawnY = step.to_y;
      }
      const track = this.ensureTrack(step.drone);
      if (step.kind === 'leave') {
        track.leaveT = step.t1;
        track.leaveX = step.to_x;
        track.leaveY = step.to_y;
        continue;
      }
      track.steps.push(step);
    }
    for (const track of this.tracks.values()) {
      track.steps.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
    }
  }

  start(pausedAtStart = false): void {
    if (this.active) return;
    this.active = true;
    this.done = false;
    this.paused = pausedAtStart;
    this.lastTs = performance.now();
    this.lastNotify = 0;
    this.applyDue(true);
    this.notify(true);
    this.raf = requestAnimationFrame(this.loop);
  }

  private loop = (now: number): void => {
    if (!this.active) return;
    if (!this.paused) {
      const realDt = Math.min(0.12, Math.max(0, (now - this.lastTs) / 1000));
      this.simTime = Math.min(this.endTime, this.simTime + realDt * this.speed);
      this.applyDue(true);
      this.state.time = this.simTime;
      this.prunePopups(now);
      if (this.simTime >= this.endTime - EPS) {
        this.complete();
        return;
      }
    }
    this.lastTs = now;
    if (!this.paused && now - this.lastNotify >= 50) this.notify(false);
    this.raf = requestAnimationFrame(this.loop);
  };

  setSpeed(speed: number): void {
    this.speed = speed;
    this.notify(true);
  }

  togglePause(): void {
    if (!this.active || this.done) return;
    this.paused = !this.paused;
    this.lastTs = performance.now();
    this.notify(true);
  }

  /** Simulated time of the next API-call boundary after the current clock. */
  private nextBoundary(): number {
    let next = this.endTime;
    for (const st of this.trace) {
      if (st.line === 0 || st.kind === 'leave') continue;
      if (st.t1 > this.simTime + EPS) next = Math.min(next, st.t1);
    }
    return next;
  }

  /** Advances to the end of the next API call and pauses there. */
  stepOnce(): void {
    if (!this.active || this.done) return;
    this.paused = true;
    this.lastTs = performance.now();
    const next = Math.max(this.simTime, Math.min(this.endTime, this.nextBoundary()));
    this.simTime = next;
    this.applyDue(true);
    this.state.time = this.simTime;
    this.prunePopups(performance.now());
    if (this.simTime >= this.endTime - EPS) {
      this.complete();
      return;
    }
    this.notify(true);
  }

  /** Jumps straight to the bell, applying every remaining event to the log. */
  skip(): void {
    if (!this.active || this.done) return;
    this.simTime = this.endTime;
    this.applyDue(false);
    this.state.time = this.simTime;
    this.complete();
  }

  /** Stops playback without committing (used only when tearing down). */
  dispose(): void {
    this.active = false;
    this.done = true;
    cancelAnimationFrame(this.raf);
  }

  get progress(): number {
    return Math.max(0, Math.min(1, (this.simTime - this.startTime) / this.duration));
  }

  get shiftElapsed(): number {
    return Math.max(0, this.simTime - this.startTime);
  }

  get shiftDuration(): number {
    return this.duration;
  }

  private notify(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastNotify < 50) return;
    this.lastNotify = now;
    this.callbacks.onTick();
  }

  private complete(): void {
    if (this.done) return;
    this.applyDue(false);
    this.simTime = this.endTime;
    this.active = false;
    this.paused = false;
    this.done = true;
    cancelAnimationFrame(this.raf);
    const final = clone(this.finalState);
    this.state = final;
    this.patchTime = new Array(final.tiles.length).fill(this.endTime);
    this.lastEventText = `Shift complete — ${this.meta.actions.toLocaleString('en-US')} actions in ${this.duration.toFixed(1)}s.`;
    this.lastEventKind = 'shift';
    this.notify(true);
    this.callbacks.onFinish(final, this.meta);
  }

  private applyDue(animate: boolean): void {
    while (this.idx < this.events.length && this.events[this.idx].t <= this.simTime + EPS) {
      const ev = this.events[this.idx++];
      this.applyEvent(ev, animate);
    }
  }

  private addFeed(ev: RunEvent, text: string, tone: PopupTone): void {
    this.feed.push({
      t: ev.t,
      kind: ev.kind,
      text,
      res: ev.res,
      drone: ev.kind === 'grow' ? undefined : ev.drone,
      tone,
    });
    if (this.feed.length > MAX_FEED) this.feed.splice(0, this.feed.length - MAX_FEED);
  }

  private applyEvent(ev: RunEvent, animate: boolean): void {
    const now = performance.now();
    const text = ev.text ?? '';

    if (ev.snapshot) {
      this.state = clone(ev.snapshot);
      this.patchTime = new Array(this.state.tiles.length).fill(ev.t);
      // A snapshot already contains post-action resources and unlocks.
    } else {
      if (ev.unlock) {
        this.state.unlocks[ev.unlock.tech] = ev.unlock.level;
      }
      if (ev.res) {
        for (const [key, delta] of Object.entries(ev.res)) {
          if (!delta) continue;
          const item = key as ItemId;
          const next = Math.max(0, (this.state.resources[item] ?? 0) + delta);
          this.state.resources[item] = next;
        }
      }
      if (ev.patches) {
        for (const patch of ev.patches) {
          this.state.tiles[patch.i] = patch.tile;
          if (patch.i < this.patchTime.length) this.patchTime[patch.i] = ev.t;
        }
      }
    }

    if (ev.new_drone) {
      this.fallback.set(ev.new_drone.id, { x: ev.new_drone.x, y: ev.new_drone.y });
    }

    // Fallback path for outputs recorded without a trace: follow events.
    if (this.trace.length === 0 && ev.kind !== 'grow') {
      const prev = this.fallback.get(ev.drone);
      if (prev) this.fallback.set(ev.drone, { x: ev.x, y: ev.y });
    }

    const hasText = text.length > 0 || (ev.res && Object.keys(ev.res).length > 0);
    if (!hasText) return;

    const tone = eventTone(ev) as PopupTone;
    const popupText = compactPopupText(ev);
    const fullText = text || popupText;
    this.lastEventText = fullText;
    this.lastEventKind = ev.kind;
    const feedText = fullText;
    this.addFeed(ev, feedText, tone);

    if (animate && popupText) {
      const sameTile = this.popups.filter(
        (p) => p.tx === ev.x && p.ty === ev.y && now - p.start < 650,
      ).length;
      this.popups.push({
        id: ++this.popupSeq,
        text: popupText,
        tone,
        tx: ev.x,
        ty: ev.y,
        start: now,
        life: ev.kind === 'unlock' || ev.kind === 'maze' ? 2100 : 1650,
        slot: Math.min(sameTile, 3),
      });
      if (this.popups.length > 26) this.popups.splice(0, this.popups.length - 26);
    }
  }

  private prunePopups(now: number): void {
    if (!this.popups.length) return;
    this.popups = this.popups.filter((p) => now - p.start < p.life);
  }

  // -------------------------------------------------------------------------
  // Drone sampling (simulated time → poses and active tiles)
  // -------------------------------------------------------------------------

  private sampleTrack(track: DroneTrack, s: number): {
    x: number;
    y: number;
    fx: number;
    fy: number;
    squash: number;
    dip: number;
    heading: number;
    lift: number;
    speed: number;
    action: string;
    actionProgress: number;
    moving: boolean;
    activeStep: TraceStep | null;
  } {
    const idle = {
      heading: IDLE_HEADING,
      lift: 0,
      speed: 0,
      action: '',
      actionProgress: 0,
      moving: false,
      activeStep: null as TraceStep | null,
    };
    if (!track.isLead && s < track.spawnT) {
      return { x: track.spawnX, y: track.spawnY, fx: track.spawnX, fy: track.spawnY, squash: 1, dip: 0, ...idle };
    }
    if (track.leaveT != null && s >= track.leaveT) {
      return { x: track.leaveX, y: track.leaveY, fx: track.leaveX, fy: track.leaveY, squash: 1, dip: 0, ...idle };
    }
    const steps = track.steps;
    if (!steps.length) {
      return { x: track.spawnX, y: track.spawnY, fx: track.spawnX, fy: track.spawnY, squash: 1, dip: 0, ...idle };
    }
    const idx = lastStartedIndex(steps, s);
    if (idx < 0) {
      return { x: track.spawnX, y: track.spawnY, fx: track.spawnX, fy: track.spawnY, squash: 1, dip: 0, ...idle };
    }
    const cur = steps[idx];
    const active = s < cur.t1 - EPS;
    if (!active) {
      return { x: cur.to_x, y: cur.to_y, fx: cur.to_x, fy: cur.to_y, squash: 1, dip: 0, ...idle };
    }
    const u = clamp01((s - cur.t0) / Math.max(EPS, cur.t1 - cur.t0));
    const dur = Math.max(EPS, cur.t1 - cur.t0);
    if (isMoveStep(cur)) {
      // Curved hop path: the continuous visual track bows sideways while still
      // landing exactly on the logical destination tile.
      const dx = cur.to_x - cur.from_x;
      const dy = cur.to_y - cur.from_y;
      const dist = Math.hypot(dx, dy) || 1;
      const bowAmp = Math.min(0.24, dist * 0.085);
      const bowSign = Math.sin(cur.from_x * 1.731 + cur.to_y * 2.417 + cur.to_x * 0.919) >= 0 ? 1 : -1;
      const trackAt = (t: number): [number, number] => {
        const e = smoothstep(t);
        const b = Math.sin(Math.PI * t) * bowAmp * bowSign;
        return [lerpNum(cur.from_x, cur.to_x, e) + (-dy / dist) * b, lerpNum(cur.from_y, cur.to_y, e) + (dx / dist) * b];
      };
      const [fx, fy] = trackAt(u);
      const [ax, ay] = trackAt(Math.max(0, u - 0.03));
      const [bx, by] = trackAt(Math.min(1, u + 0.03));
      const heading = Math.abs(bx - ax) + Math.abs(by - ay) > 1e-5 ? Math.atan2(-(by - ay), bx - ax) : Math.atan2(-dy, dx);
      const hop = Math.sin(Math.PI * u);
      return {
        x: cur.to_x,
        y: cur.to_y,
        fx,
        fy,
        squash: 1 + 0.03 * hop,
        dip: 0,
        heading,
        lift: hop,
        speed: dist / dur,
        action: '',
        actionProgress: u,
        moving: true,
        activeStep: cur,
      };
    }
    // Non-move calls: lunge slightly toward the worked tile, hover and gimbal down.
    const tdx = cur.to_x - cur.from_x;
    const tdy = cur.to_y - cur.from_y;
    const tdist = Math.hypot(tdx, tdy);
    const hasTarget = tdist > 0.05;
    const pulse = cur.kind === 'sense' ? 0 : Math.sin(Math.PI * u);
    const toward = hasTarget && cur.kind !== 'sense' ? Math.sin(Math.PI * u) * Math.min(0.30, tdist * 0.26) : 0;
    const fx = cur.from_x + (hasTarget ? (tdx / tdist) * toward : 0);
    const fy = cur.from_y + (hasTarget ? (tdy / tdist) * toward : 0);
    const heading = hasTarget ? Math.atan2(-tdy, tdx) : IDLE_HEADING;
    const lift = cur.kind === 'sense' ? 0.3 + 0.1 * Math.sin(Math.PI * u) : 0.16 * pulse;
    const speed = hasTarget
      ? (Math.min(0.30, tdist * 0.26) * Math.PI * Math.abs(Math.cos(Math.PI * u))) / dur
      : 0;
    return {
      x: cur.from_x,
      y: cur.from_y,
      fx,
      fy,
      squash: 1 - 0.07 * pulse,
      dip: 0.06 * pulse,
      heading,
      lift,
      speed,
      action: cur.kind,
      actionProgress: u,
      moving: false,
      activeStep: cur,
    };
  }

  /** Samples every visible drone and active tile at the current simulated time. */
  sampleFrame(): FrameSample {
    const s = this.simTime;
    const size = this.state.size;
    const offX = size + OFF_FIELD_X;
    const offY = OFF_FIELD_Y;
    const drones: DronePose[] = [];
    const activeTiles: ActiveTile[] = [];
    const seen = new Set<string>();

    if (this.trace.length === 0) {
      for (const [id, pos] of this.fallback.entries()) {
        drones.push({
          id,
          x: pos.x,
          y: pos.y,
          fx: pos.x,
          fy: pos.y,
          alpha: 1,
          squash: 1,
          dip: 0,
          heading: IDLE_HEADING,
          lift: 0,
          speed: 0,
          action: '',
          actionProgress: 0,
          moving: false,
        });
      }
      return { drones, activeTiles };
    }

    for (const track of this.tracks.values()) {
      if (!track.isLead) {
        if (s < track.spawnT) continue;
        if (track.leaveT != null && s >= track.leaveT + DRONE_LEAVE_SECONDS) continue;
      }
      const pose = this.sampleTrack(track, s);
      let { fx, fy } = pose;
      let heading = pose.heading;
      let lift = pose.lift;
      let speed = pose.speed;
      let moving = pose.moving;
      let action = pose.action;
      let alpha = 1;
      if (!track.isLead) {
        // Fly in from off-field right after spawn. Very short-lived helpers
        // zip in faster so the fly-in never fights the fly-out.
        const enterDur =
          track.leaveT != null
            ? Math.min(DRONE_ENTER_SECONDS, Math.max(0, track.leaveT - track.spawnT))
            : DRONE_ENTER_SECONDS;
        if (enterDur > EPS && s < track.spawnT + enterDur) {
          const u = clamp01((s - track.spawnT) / enterDur);
          const e = 1 - Math.pow(1 - u, 3);
          const dx = pose.fx - offX;
          const dy = pose.fy - offY;
          const dist = Math.hypot(dx, dy) || 1;
          const arc = Math.sin(Math.PI * u) * Math.min(0.6, dist * 0.06);
          fx = lerpNum(offX, pose.fx, e) + (-dy / dist) * arc;
          fy = lerpNum(offY, pose.fy, e) + (dx / dist) * arc;
          heading = Math.atan2(-(fy - offY), fx - offX);
          lift = Math.max(lift, Math.sin(Math.PI * u) * 0.85);
          speed = Math.max(speed, (dist * 2.6 * Math.max(0.15, 1 - u)) / enterDur);
          moving = true;
          action = '';
          alpha = clamp01(0.25 + u * 2.5);
        }
        // Fly out to off-field after finishing the task.
        if (track.leaveT != null && s >= track.leaveT) {
          const u = clamp01((s - track.leaveT) / DRONE_LEAVE_SECONDS);
          const e = u * u;
          const dx = offX - pose.fx;
          const dy = offY - pose.fy;
          const dist = Math.hypot(dx, dy) || 1;
          const arc = Math.sin(Math.PI * u) * Math.min(0.7, dist * 0.05);
          fx = lerpNum(pose.fx, offX, e) + (-dy / dist) * arc;
          fy = lerpNum(pose.fy, offY, e) + (dx / dist) * arc;
          heading = Math.atan2(-(fy - pose.fy), fx - pose.fx);
          lift = Math.max(lift, Math.sin(Math.PI * u) * 0.9);
          speed = Math.max(speed, (dist * 2.2 * Math.max(0.15, u)) / DRONE_LEAVE_SECONDS);
          moving = true;
          action = '';
          alpha = u > 0.85 ? clamp01((1 - u) / 0.15) : 1;
        }
      }
      drones.push({
        id: track.id,
        x: pose.x,
        y: pose.y,
        fx,
        fy,
        alpha,
        squash: pose.squash,
        dip: pose.dip,
        heading,
        lift,
        speed,
        action,
        actionProgress: pose.actionProgress,
        moving,
      });
      if (pose.activeStep) {
        const key = `${pose.activeStep.to_x},${pose.activeStep.to_y}`;
        if (!seen.has(key)) {
          seen.add(key);
          activeTiles.push({
            x: pose.activeStep.to_x,
            y: pose.activeStep.to_y,
            drone: track.id,
            kind: pose.activeStep.kind,
          });
        }
      }
    }
    return { drones, activeTiles };
  }

  /** Lead drone resting on its final tile once the replay is over. */
  restingDrones(): DronePose[] {
    const lead = this.tracks.get(0);
    if (!lead || !lead.steps.length) {
      const fb = this.fallback.get(0);
      return [{
        id: 0,
        x: fb?.x ?? 0,
        y: fb?.y ?? 0,
        fx: fb?.x ?? 0,
        fy: fb?.y ?? 0,
        alpha: 1,
        squash: 1,
        dip: 0,
        heading: IDLE_HEADING,
        lift: 0,
        speed: 0,
        action: '',
        actionProgress: 0,
        moving: false,
      }];
    }
    const last = lead.steps[lead.steps.length - 1];
    const pose = this.sampleTrack(lead, this.endTime);
    return [
      {
        id: 0,
        x: last.to_x,
        y: last.to_y,
        fx: pose.x,
        fy: pose.y,
        alpha: 1,
        squash: 1,
        dip: 0,
        heading: IDLE_HEADING,
        lift: 0,
        speed: 0,
        action: '',
        actionProgress: 0,
        moving: false,
      },
    ];
  }

  // -------------------------------------------------------------------------
  // Execution sampling (for editor highlight + caret)
  // -------------------------------------------------------------------------

  private activeStepAt(track: DroneTrack, s: number): TraceStep | null {
    const steps = track.steps;
    if (!steps.length) return null;
    const idx = lastStartedIndex(steps, s);
    if (idx < 0) return null;
    const cur = steps[idx];
    return s < cur.t1 - EPS ? cur : null;
  }

  private lastFinishedAt(track: DroneTrack, s: number): TraceStep | null {
    const steps = track.steps;
    if (!steps.length) return null;
    // A single drone's calls are sequential, so walk back from the last call
    // that had started by `s` until we reach one that has already finished.
    let i = lastStartedIndex(steps, s);
    while (i >= 0) {
      const st = steps[i];
      if (st.t1 <= s + EPS) return st;
      i--;
    }
    return null;
  }

  /** Active API calls at the current simulated time, for code highlighting. */
  execSnapshot(): ExecSnapshot {
    const s = this.simTime;
    const calls: ExecCall[] = [];
    for (const track of this.tracks.values()) {
      if (!track.isLead && (s < track.spawnT || (track.leaveT != null && s >= track.leaveT))) continue;
      const st = this.activeStepAt(track, s);
      if (!st || st.line === 0) continue;
      const u = clamp01((s - st.t0) / Math.max(EPS, st.t1 - st.t0));
      calls.push({
        drone: track.id,
        line: st.line,
        col: st.col,
        api: st.api,
        kind: st.kind,
        t0: st.t0,
        t1: st.t1,
        progress: u,
        spawned: st.spawned,
      });
    }

    let held: ExecCall | null = null;
    if (calls.length === 0) {
      let bestTrack: DroneTrack | null = null;
      let bestStep: TraceStep | null = null;
      for (const track of this.tracks.values()) {
        if (!track.isLead && (s < track.spawnT || (track.leaveT != null && s >= track.leaveT))) continue;
        const last = this.lastFinishedAt(track, s);
        if (!last || last.line === 0) continue;
        if (
          !bestStep ||
          last.t1 > bestStep.t1 ||
          (last.t1 === bestStep.t1 && last.drone < bestStep.drone)
        ) {
          bestStep = last;
          bestTrack = track;
        }
      }
      if (bestStep && bestTrack && (this.paused || s - bestStep.t1 <= 0.12)) {
        held = {
          drone: bestTrack.id,
          line: bestStep.line,
          col: bestStep.col,
          api: bestStep.api,
          kind: bestStep.kind,
          t0: bestStep.t0,
          t1: bestStep.t1,
          progress: 1,
          spawned: bestStep.spawned,
        };
      }
    }

    const list = calls.length ? calls : held ? [held] : [];
    const activeDrones = list.map((c) => c.drone);
    list.sort((a, b) => {
      // Lead drone first, then most recently started call, then lowest id.
      if (a.drone === 0 && b.drone !== 0) return -1;
      if (b.drone === 0 && a.drone !== 0) return 1;
      if (a.t0 !== b.t0) return b.t0 - a.t0;
      return a.drone - b.drone;
    });
    return {
      simTime: s,
      paused: this.paused,
      calls: list,
      primary: list[0] ?? null,
      activeDrones,
    };
  }
}

/** Computes effective growth of a tile during replay, accounting for its patch rate. */
export function effectiveGrowth(
  plant: NonNullable<GameState['tiles'][number]['plant']>,
  patchT: number,
  simTime: number,
): number {
  if (['dead_pumpkin', 'hedge', 'treasure', 'apple', 'dinosaur'].includes(plant.kind)) return 1;
  if (plant.rate > 0 && simTime > patchT) {
    return Math.min(plant.needed, plant.growth + plant.rate * (simTime - patchT));
  }
  return plant.growth;
}
