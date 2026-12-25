/**
 * Lightweight procedural Web Audio synthesizer for farm SFX.
 * Zero external assets — works completely offline in browser and desktop WebKit.
 */

export type SfxKind =
  | 'move'
  | 'harvest'
  | 'plant'
  | 'till'
  | 'water'
  | 'fertilize'
  | 'swap'
  | 'spawn'
  | 'unlock'
  | 'maze'
  | 'hat'
  | 'bell'
  | 'error'
  | 'step';

const MUTE_KEY = 'rewritten-sound-v1';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastPlayed = new Map<string, number>();

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '0';
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? '0' : '1');
    } catch {
      // Ignore storage errors.
    }
  }

  toggle(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) this.play('step');
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private throttled(key: string, minGapMs: number): boolean {
    const now = performance.now();
    const prev = this.lastPlayed.get(key) ?? 0;
    if (now - prev < minGapMs) return true;
    this.lastPlayed.set(key, now);
    return false;
  }

  private tone(
    ctx: AudioContext,
    freqStart: number,
    freqEnd: number,
    dur: number,
    gainPeak: number,
    type: OscillatorType = 'triangle',
    delay = 0,
  ): void {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.015, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  play(kind: SfxKind): void {
    if (this.muted) return;
    const gap = kind === 'move' ? 110 : kind === 'harvest' ? 55 : kind === 'plant' ? 55 : 40;
    if (this.throttled(kind, gap)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    switch (kind) {
      case 'move':
        this.tone(ctx, 210, 175, 0.045, 0.022, 'sine');
        break;
      case 'harvest':
        this.tone(ctx, 420, 680, 0.08, 0.055, 'triangle');
        this.tone(ctx, 630, 880, 0.07, 0.03, 'sine', 0.025);
        break;
      case 'plant':
        this.tone(ctx, 320, 490, 0.075, 0.045, 'sine');
        break;
      case 'till':
        this.tone(ctx, 165, 88, 0.09, 0.065, 'triangle');
        break;
      case 'water':
        this.tone(ctx, 560, 340, 0.07, 0.032, 'sine');
        this.tone(ctx, 740, 480, 0.065, 0.022, 'sine', 0.035);
        break;
      case 'fertilize':
        this.tone(ctx, 440, 740, 0.11, 0.04, 'triangle');
        this.tone(ctx, 660, 990, 0.09, 0.025, 'sine', 0.04);
        break;
      case 'swap':
        this.tone(ctx, 290, 430, 0.06, 0.038, 'triangle');
        this.tone(ctx, 430, 290, 0.06, 0.028, 'triangle', 0.04);
        break;
      case 'spawn':
        this.tone(ctx, 392, 523, 0.11, 0.05, 'triangle');
        this.tone(ctx, 523, 784, 0.16, 0.045, 'sine', 0.07);
        break;
      case 'unlock':
        this.tone(ctx, 523.25, 523.25, 0.16, 0.055, 'triangle', 0);
        this.tone(ctx, 659.25, 659.25, 0.18, 0.05, 'triangle', 0.07);
        this.tone(ctx, 783.99, 783.99, 0.28, 0.055, 'sine', 0.14);
        break;
      case 'maze':
        this.tone(ctx, 261.63, 392, 0.18, 0.05, 'triangle', 0);
        this.tone(ctx, 392, 587.33, 0.22, 0.045, 'sine', 0.09);
        break;
      case 'hat':
        this.tone(ctx, 330, 495, 0.1, 0.045, 'triangle');
        break;
      case 'bell':
        this.tone(ctx, 587.33, 587.33, 0.36, 0.055, 'sine', 0);
        this.tone(ctx, 880, 880, 0.42, 0.035, 'sine', 0.06);
        break;
      case 'error':
        this.tone(ctx, 190, 120, 0.14, 0.06, 'sawtooth');
        break;
      case 'step':
        this.tone(ctx, 480, 560, 0.04, 0.032, 'sine');
        break;
    }
  }
}

export const sound = new SoundEngine();
