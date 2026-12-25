// Sound effects made with the Web Audio API, so the game ships no audio files.
// Sounds start only after the first click (browsers block audio before that).

const MUTE_KEY = "rustfarm-muted-v1";
let muted = typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";
let ctx: AudioContext | null = null;

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  localStorage.setItem(MUTE_KEY, value ? "1" : "0");
}

function audio(): AudioContext | null {
  if (muted) return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

interface ToneOpts {
  type?: OscillatorType;
  vol?: number;
  slideTo?: number;
  delay?: number;
}

function tone(freq: number, dur: number, opts: ToneOpts = {}): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + (opts.delay ?? 0);
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(freq, t);
  if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, t + dur);
  const vol = opts.vol ?? 0.1;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

// Short burst of filtered noise: wind for a step, soil for tilling.
function noise(dur: number, vol: number, freq: number, delay = 0): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay;
  const buffer = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = a.createBufferSource();
  src.buffer = buffer;
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  filter.Q.value = 0.9;
  const gain = a.createGain();
  gain.gain.setValueAtTime(vol, t);
  src.connect(filter).connect(gain).connect(a.destination);
  src.start(t);
}

export const sfx = {
  /** Every button press. */
  click: () => tone(880, 0.05, { type: "square", vol: 0.035, slideTo: 620 }),
  /** The drone takes one step. */
  step: () => noise(0.14, 0.06, 1400),
  /** Soil is turned over. */
  till: () => noise(0.2, 0.09, 420),
  /** A seed goes into the ground. */
  plant: () => tone(380, 0.14, { type: "sine", vol: 0.14, slideTo: 760 }),
  /** A crop is picked. */
  harvest: () => {
    tone(660, 0.12, { type: "triangle", vol: 0.13 });
    tone(990, 0.16, { type: "triangle", vol: 0.12, delay: 0.08 });
  },
  /** A program fails to compile or panics. */
  error: () => tone(170, 0.28, { type: "sawtooth", vol: 0.06, slideTo: 110 }),
  /** Lesson finished. */
  win: () => {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, { type: "triangle", vol: 0.12, delay: i * 0.1 }));
  },
};
