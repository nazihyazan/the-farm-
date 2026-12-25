import { useEffect, useRef } from "react";
import type { Crop, Frame } from "../farm/world";
import { RIPEN_TICKS } from "../farm/world";
import type { HatId } from "../farm/messages";

interface Props {
  width: number;
  height: number;
  frames: Frame[];
  frameIndex: number;
  /** Time the playback spends on one frame; movement is tweened over it. */
  frameMs: number;
  bubble?: string;
  hats: HatId[];
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  kind: "dust" | "spark" | "seed" | "text";
  size: number;
  text?: string;
}

const HAT_EMOJI: Record<HatId, string> = { top: "🎩", chef: "👨‍🍳", straw: "👒" };
const SOIL_TOP = "#7a4f2c";
const SOIL_SIDE = "#4a2e18";
const GRASS_TOP = "#5aa64c";
const GRASS_SIDE = "#34642c";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const hash = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

// The farm is drawn as a 3D board: each tile has a top face and a thick side,
// and the whole canvas is tilted in CSS. The drone glides, hops and tilts.
export function FarmCanvas({ width, height, frames, frameIndex, frameMs, bubble, hats }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ width, height, frames, frameIndex, frameMs, bubble, hats });
  latest.current = { width, height, frames, frameIndex, frameMs, bubble, hats };
  const changedAt = useRef(performance.now());
  const particles = useRef<Particle[]>([]);
  const viewSize = useRef({ w: 0, h: 0 });

  // Each new step restarts the glide and throws effects (dust, sparks, +1).
  useEffect(() => {
    changedAt.current = performance.now();
    spawnEffects(latest.current, particles.current, viewSize.current);
  }, [frameIndex, frames]);

  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    let raf = 0;
    let last = performance.now();
    const resize = () => {
      const r = c.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.max(1, Math.round(r.width * dpr));
      c.height = Math.max(1, Math.round(r.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(c);

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const r = c.getBoundingClientRect();
      viewSize.current = { w: r.width, h: r.height };
      particles.current = particles.current.filter((p) => {
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        return p.life < p.max;
      });
      renderFarm(ctx, r.width, r.height, latest.current, now, changedAt.current, particles.current);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas className="farm-canvas" ref={canvas} />;
}

function layout(w: number, h: number, cols: number, rows: number) {
  const pad = Math.min(w, h) * 0.06;
  const size = Math.min((w - pad * 2) / cols, (h - pad * 2) / rows);
  return { size, ox: (w - size * cols) / 2, oy: (h - size * rows) / 2 };
}

function spawnEffects(
  s: { frames: Frame[]; frameIndex: number; width: number; height: number },
  out: Particle[],
  view: { w: number; h: number },
) {
  const frame = s.frames[s.frameIndex];
  if (!frame || s.frameIndex === 0 || view.w === 0) return;
  const prev = s.frames[s.frameIndex - 1];
  const { size, ox, oy } = layout(view.w, view.h, s.width, s.height);
  const at = (x: number, y: number) => ({ x: ox + (x + 0.5) * size, y: oy + (y + 0.5) * size });
  const rand = (n: number) => (Math.random() * 2 - 1) * n;

  const burst = (x: number, y: number, count: number, kind: Particle["kind"], speed: number, max: number, sz: number) => {
    const p = at(x, y);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand(0.4);
      out.push({ x: p.x, y: p.y, vx: Math.cos(a) * speed * (0.6 + Math.random() * 0.6), vy: Math.sin(a) * speed * (0.6 + Math.random() * 0.6) - speed * 0.25, life: 0, max: max * (0.8 + Math.random() * 0.4), kind, size: sz });
    }
  };

  if (frame.action.startsWith("move")) burst(prev.x, prev.y, 9, "dust", size * 0.9, 0.7, size * 0.05);
  else if (frame.action.startsWith("till")) burst(frame.x, frame.y, 12, "dust", size * 0.7, 0.6, size * 0.045);
  else if (frame.action.startsWith("plant")) burst(frame.x, frame.y, 10, "seed", size * 0.5, 0.9, size * 0.04);
  else if (frame.action.startsWith("harvest")) {
    burst(frame.x, frame.y, 16, "spark", size * 1.1, 0.8, size * 0.035);
    if (frame.harvested > prev.harvested) {
      const p = at(frame.x, frame.y);
      out.push({ x: p.x, y: p.y - size * 0.3, vx: 0, vy: -size * 0.9, life: 0, max: 1.1, kind: "text", size: size * 0.26, text: "+1" });
    }
  }
}

function renderFarm(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: { width: number; height: number; frames: Frame[]; frameIndex: number; frameMs: number; bubble?: string; hats: HatId[] },
  now: number,
  changedAt: number,
  particles: Particle[],
) {
  ctx.clearRect(0, 0, w, h);
  const frame = s.frames[s.frameIndex];
  if (!frame) return;
  const prev = s.frames[Math.max(0, s.frameIndex - 1)] ?? frame;
  const { size, ox, oy } = layout(w, h, s.width, s.height);
  const gap = size * 0.05;
  const inner = size - gap;
  const depth = size * 0.16;
  const tileX = (x: number) => ox + x * size + gap / 2;
  const tileY = (y: number) => oy + y * size + gap / 2;
  const t = clamp((now - changedAt) / Math.max(1, s.frameMs), 0, 1);
  const eased = easeInOutCubic(t);

  // Tiles: thick side first, then the lit top face.
  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const isSoil = frame.ground[y * s.width + x] === "Soil";
      const px = tileX(x);
      const py = tileY(y);
      ctx.fillStyle = isSoil ? SOIL_SIDE : GRASS_SIDE;
      roundRect(ctx, px, py, inner, inner, size * 0.1);
      ctx.fill();
      ctx.fillStyle = isSoil ? SOIL_TOP : GRASS_TOP;
      roundRect(ctx, px, py, inner, inner - depth, size * 0.1);
      ctx.fill();
      if (isSoil) {
        ctx.strokeStyle = "rgba(40,20,8,0.4)";
        ctx.lineWidth = Math.max(1, size * 0.03);
        for (let k = 1; k <= 3; k++) {
          const fy = py + ((inner - depth) * k) / 4;
          ctx.beginPath();
          ctx.moveTo(px + inner * 0.14, fy);
          ctx.lineTo(px + inner * 0.86, fy);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = "rgba(190,240,140,0.75)";
        ctx.lineWidth = Math.max(1, size * 0.03);
        for (let k = 0; k < 3; k++) {
          const tx = px + inner * (0.2 + 0.3 * k + 0.1 * hash(x + k, y));
          const ty = py + (inner - depth) * (0.78 + 0.08 * hash(y, x + k));
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(tx - size * 0.03, ty - size * 0.13);
          ctx.moveTo(tx, ty);
          ctx.lineTo(tx + size * 0.03, ty - size * 0.11);
          ctx.stroke();
        }
      }
    }
  }

  // Drone position: glides between tiles, but a wrap-around jump snaps.
  const moving = frame.action.startsWith("move") && s.frameIndex > 0;
  const jump = Math.abs(frame.x - prev.x) > 1 || Math.abs(frame.y - prev.y) > 1;
  const gx = moving && !jump ? prev.x + (frame.x - prev.x) * eased : frame.x;
  const gy = moving && !jump ? prev.y + (frame.y - prev.y) * eased : frame.y;
  const droneGround = { x: ox + (gx + 0.5) * size, y: oy + (gy + 0.5) * size };
  const hop = moving && !jump ? Math.sin(Math.PI * t) * size * 0.2 : 0;
  const hover = Math.sin(now / 420) * size * 0.02;
  const tilt = ((frame.x - prev.x) * 0.2 - (frame.y - prev.y) * 0.2) * (moving && !jump ? Math.sin(Math.PI * t) : 0);
  const droneR = size * 0.2;

  // Crops. A harvest flips the picked crop away during its tween.
  const harvesting = frame.action.startsWith("harvest") && s.frameIndex > 0;
  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const i = y * s.width + x;
      const cx = ox + (x + 0.5) * size;
      const cy = oy + (y + 0.5) * size - depth / 2;
      const isDroneTile = frame.x === x && frame.y === y;
      if (harvesting && isDroneTile && prev.crops[i] && !frame.crops[i]) {
        const flip = Math.max(0.05, Math.cos(t * Math.PI / 2));
        drawCrop(ctx, cx, cy, size * 0.8, prev.crops[i]!, prev.tick, flip);
      } else if (frame.crops[i]) {
        drawCrop(ctx, cx, cy, size * 0.8, frame.crops[i]!, frame.tick, 1);
        if (frame.crops[i]!.plantedAt + RIPEN_TICKS[frame.crops[i]!.kind] <= frame.tick) {
          const pulse = 0.5 + 0.5 * Math.sin(now / 180);
          ctx.strokeStyle = `rgba(255,200,90,${0.25 + 0.35 * pulse})`;
          ctx.lineWidth = Math.max(2, size * 0.03);
          ctx.beginPath();
          ctx.arc(cx, cy, size * (0.36 + 0.04 * pulse), 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }

  // Drone shadow shrinks as the drone rises.
  const shadowScale = 1 - clamp(hop / (size * 0.4), 0, 0.6);
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(droneGround.x, droneGround.y + depth * 0.2, droneR * 1.1 * shadowScale, droneR * 0.5 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  const dcx = droneGround.x;
  const dcy = droneGround.y - droneR * 0.7 - hop + hover;
  drawDrone(ctx, dcx, dcy, droneR, now, moving && !jump ? 0.07 : 0.02, tilt, s.hats);

  // Speech bubble for mistakes.
  if (s.bubble) drawBubble(ctx, w, h, dcx, dcy - droneR * 1.8, s.bubble);

  // Particles, drawn last so they sit on top of everything.
  for (const p of particles) drawParticle(ctx, p);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawCrop(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, crop: Crop, tick: number, flipY: number) {
  const kind = crop.kind;
  const growth = clamp((tick - crop.plantedAt) / RIPEN_TICKS[kind], 0, 1);
  const ripe = growth >= 1;
  const k = s * (0.4 + 0.6 * growth) * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, flipY);
  if (kind === "Carrot") {
    ctx.fillStyle = "#4bb543";
    ctx.beginPath();
    ctx.ellipse(-k * 0.25, -k * 1.0, k * 0.22, k * 0.45, -0.45, 0, Math.PI * 2);
    ctx.ellipse(k * 0.25, -k * 1.0, k * 0.22, k * 0.45, 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ripe ? "#ff8c2b" : "#b9d98a";
    ctx.beginPath();
    ctx.moveTo(-k * 0.38, -k * 0.35);
    ctx.lineTo(k * 0.38, -k * 0.35);
    ctx.lineTo(0, k * 0.95);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = "#7fd46a";
    for (const dx of [-0.38, 0, 0.38]) {
      ctx.beginPath();
      ctx.ellipse(dx * k, -k * 0.5, k * 0.22, k * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawDrone(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  now: number,
  spinSpeed: number,
  tilt: number,
  hats: HatId[],
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  // Arms and spinning rotors.
  const rot = now * spinSpeed;
  for (const [ax, ay] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const rx = ax * r * 0.95;
    const ry = ay * r * 0.55;
    ctx.strokeStyle = "#2b3440";
    ctx.lineWidth = Math.max(2, r * 0.12);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(rx, ry);
    ctx.stroke();
    const squash = Math.abs(Math.cos(rot + ax * ay * 0.8)) * 0.8 + 0.2;
    ctx.fillStyle = "rgba(225,240,255,0.42)";
    ctx.beginPath();
    ctx.ellipse(rx, ry, r * 0.6 * squash, r * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Body: a gold shell with a highlight and a camera eye.
  const grad = ctx.createLinearGradient(0, -r * 0.5, 0, r * 0.5);
  grad.addColorStop(0, "#ffd976");
  grad.addColorStop(1, "#b9832b");
  ctx.fillStyle = grad;
  roundRect(ctx, -r * 0.62, -r * 0.46, r * 1.24, r * 0.92, r * 0.3);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  roundRect(ctx, -r * 0.45, -r * 0.36, r * 0.9, r * 0.22, r * 0.12);
  ctx.fill();
  ctx.fillStyle = "#1d232b";
  ctx.beginPath();
  ctx.arc(0, r * 0.08, r * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7ddcff";
  ctx.beginPath();
  ctx.arc(r * 0.05, r * 0.03, r * 0.05, 0, Math.PI * 2);
  ctx.fill();
  // The best hat earned so far.
  const hat = (["straw", "chef", "top"] as HatId[]).find((h) => hats.includes(h));
  if (hat) {
    ctx.font = `${Math.round(r * 1.1)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(HAT_EMOJI[hat], 0, -r * 0.42);
  }
  ctx.restore();
}

function drawBubble(ctx: CanvasRenderingContext2D, w: number, h: number, x: number, y: number, text: string) {
  ctx.font = "600 14px system-ui, sans-serif";
  const maxW = Math.min(w * 0.6, 300);
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxW - 20 && line) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  const bw = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 22);
  const bh = lines.length * 19 + 14;
  const bx = clamp(x - bw / 2, 8, w - bw - 8);
  const by = clamp(y - bh - 10, 8, h - bh - 8);
  ctx.fillStyle = "rgba(244,241,232,0.97)";
  ctx.strokeStyle = "#e0b04f";
  ctx.lineWidth = 2;
  roundRect(ctx, bx, by, bw, bh, 10);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(clamp(x, bx + 12, bx + bw - 12) - 7, by + bh);
  ctx.lineTo(x, by + bh + 9);
  ctx.lineTo(clamp(x, bx + 12, bx + bw - 12) + 7, by + bh);
  ctx.fill();
  ctx.fillStyle = "#1d232b";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  lines.forEach((l, i) => ctx.fillText(l, bx + 11, by + 7 + i * 19));
}

function drawParticle(ctx: CanvasRenderingContext2D, p: Particle) {
  const a = 1 - p.life / p.max;
  if (p.kind === "dust") {
    ctx.fillStyle = `rgba(214,184,132,${0.55 * a})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1 + (1 - a) * 2.2), 0, Math.PI * 2);
    ctx.fill();
  } else if (p.kind === "spark") {
    ctx.fillStyle = `rgba(255,224,110,${a})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.6 + a), 0, Math.PI * 2);
    ctx.fill();
  } else if (p.kind === "seed") {
    ctx.fillStyle = `rgba(160,240,130,${a})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * a + 1, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.font = `800 ${Math.round(p.size)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = `rgba(255,220,100,${a})`;
    ctx.fillText(p.text ?? "", p.x, p.y);
  }
}
