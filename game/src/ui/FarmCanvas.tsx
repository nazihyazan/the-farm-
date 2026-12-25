import { useEffect, useRef } from "react";
import type { Frame } from "../farm/world";
import { RIPEN_TICKS } from "../farm/world";
import type { HatId } from "../farm/messages";

interface Props {
  width: number;
  height: number;
  frames: Frame[];
  frameIndex: number;
  /** Time the playback spends on one frame, used to tween movement. */
  frameMs: number;
  bubble?: string;
  hats: HatId[];
}

// Draws the farm on a canvas: tiles, crops, a drone that glides between
// frames, a flip when a crop is harvested, and a speech bubble for mistakes.
export function FarmCanvas({ width, height, frames, frameIndex, frameMs, bubble, hats }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const changedAt = useRef(performance.now());
  const latest = useRef({ width, height, frames, frameIndex, frameMs, bubble, hats });
  latest.current = { width, height, frames, frameIndex, frameMs, bubble, hats };

  // Restart the tween whenever the playback moves to another frame.
  useEffect(() => {
    changedAt.current = performance.now();
  }, [frameIndex]);

  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    let raf = 0;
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

    const draw = () => {
      const s = latest.current;
      const r = c.getBoundingClientRect();
      const now = performance.now();
      const t = Math.min(1, (now - changedAt.current) / Math.max(1, s.frameMs));
      renderFarm(ctx, r.width, r.height, s, t, now);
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

function hash(x: number, y: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function renderFarm(ctx: CanvasRenderingContext2D, w: number, h: number, s: Props, t: number, now: number) {
  const frame = s.frames[s.frameIndex];
  if (!frame) return;
  const prev = s.frames[Math.max(0, s.frameIndex - 1)] ?? frame;
  const cols = s.width;
  const rows = s.height;
  const pad = 26;
  const size = Math.min((w - pad * 2) / cols, (h - pad * 2) / rows);
  const ox = (w - size * cols) / 2;
  const oy = (h - size * rows) / 2;
  const gap = Math.max(2, size * 0.04);

  // Background: dark, like a night sky over the field.
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#19202b");
  bg.addColorStop(1, "#0d1118");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const tileX = (x: number) => ox + x * size + gap / 2;
  const tileY = (y: number) => oy + y * size + gap / 2;
  const inner = size - gap;

  // Tiles.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const isSoil = frame.ground[i] === "Soil";
      const px = tileX(x);
      const py = tileY(y);
      ctx.fillStyle = isSoil ? "#6b4526" : "#4f8f3f";
      ctx.fillRect(px, py, inner, inner);
      // Top bevel for a little depth.
      ctx.fillStyle = isSoil ? "rgba(255,220,170,0.08)" : "rgba(200,255,160,0.12)";
      ctx.fillRect(px, py, inner, inner * 0.12);
      if (isSoil) {
        ctx.strokeStyle = "rgba(40,20,8,0.45)";
        ctx.lineWidth = Math.max(1, size * 0.03);
        for (let k = 1; k <= 3; k++) {
          const fy = py + (inner * k) / 4;
          ctx.beginPath();
          ctx.moveTo(px + inner * 0.12, fy);
          ctx.lineTo(px + inner * 0.88, fy);
          ctx.stroke();
        }
      } else {
        // Grass tufts, placed by a deterministic hash so they never flicker.
        ctx.strokeStyle = "rgba(170,230,120,0.7)";
        ctx.lineWidth = Math.max(1, size * 0.03);
        for (let k = 0; k < 3; k++) {
          const tx = px + inner * (0.2 + 0.3 * k + 0.1 * hash(x + k, y));
          const ty = py + inner * (0.75 + 0.1 * hash(y, x + k));
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(tx - size * 0.03, ty - size * 0.12);
          ctx.moveTo(tx, ty);
          ctx.lineTo(tx + size * 0.03, ty - size * 0.1);
          ctx.stroke();
        }
      }
    }
  }

  // Crops. When a crop was just harvested, flip the previous frame's crop away.
  const harvesting = frame.action.startsWith("harvest") && frame.harvested > prev.harvested;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const isDroneTile = frame.x === x && frame.y === y;
      let crop = frame.crops[i];
      let flip = 1;
      if (harvesting && isDroneTile && prev.crops[i]) {
        crop = prev.crops[i];
        flip = Math.abs(Math.cos(t * Math.PI));
        if (t >= 1) crop = null;
      }
      if (!crop) continue;
      const ripenAt = RIPEN_TICKS[crop.kind];
      const growth = Math.min(1, (frame.tick - crop.plantedAt) / ripenAt);
      const ripe = growth >= 1;
      drawCrop(ctx, tileX(x) + inner / 2, tileY(y) + inner / 2, inner, crop.kind, growth, ripe, flip, now);
    }
  }

  // Drone position glides from the previous frame to this one.
  const jumped = Math.abs(frame.x - prev.x) > 1 || Math.abs(frame.y - prev.y) > 1;
  const k = jumped ? 1 : easeInOut(t);
  const dx = prev.x + (frame.x - prev.x) * k;
  const dy = prev.y + (frame.y - prev.y) * k;
  const dronePx = tileX(dx) + inner / 2;
  const dronePy = tileY(dy) + inner / 2 - inner * 0.18 + Math.sin(now / 240) * inner * 0.03;
  drawDrone(ctx, dronePx, dronePy, inner, now, s.hats);

  if (s.bubble) drawBubble(ctx, dronePx, dronePy - inner * 0.62, s.bubble, w);

  // Coordinates on each tile, small and quiet.
  ctx.font = `${Math.max(9, size * 0.14)}px system-ui, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      ctx.fillText(`${x},${y}`, tileX(x) + 3, tileY(y) + inner - 2);
    }
  }
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function drawCrop(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  inner: number,
  kind: "Grass" | "Carrot",
  growth: number,
  ripe: boolean,
  flip: number,
  now: number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, Math.max(0.05, flip));
  const scale = 0.35 + 0.65 * growth;
  const u = inner * 0.22 * scale;
  if (kind === "Carrot") {
    // Leafy top, then the orange root once it is ripe.
    ctx.fillStyle = "#4bb543";
    ctx.beginPath();
    ctx.ellipse(-u * 0.4, -u * 1.1, u * 0.35, u * 0.6, -0.5, 0, Math.PI * 2);
    ctx.ellipse(u * 0.4, -u * 1.1, u * 0.35, u * 0.6, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ripe ? "#ff8c2b" : "#b9d98a";
    ctx.beginPath();
    ctx.moveTo(-u * 0.5, -u * 0.4);
    ctx.lineTo(u * 0.5, -u * 0.4);
    ctx.lineTo(0, u * 1.2);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = "#7fd46a";
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.ellipse(k * u * 0.5, -u * 0.6, u * 0.22, u * 0.7 * (k === 0 ? 1 : 0.7), k * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (ripe) {
    // Pulsing ring: "ready to harvest".
    const pulse = 0.5 + 0.5 * Math.sin(now / 200);
    ctx.strokeStyle = `rgba(255,200,90,${0.35 + 0.4 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, inner * (0.42 + 0.04 * pulse), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDrone(ctx: CanvasRenderingContext2D, cx: number, cy: number, inner: number, now: number, hats: HatId[]) {
  const r = inner * 0.26;
  // Shadow on the ground.
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + inner * 0.2, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  // Rotor arms and spinning rotors.
  ctx.strokeStyle = "#2b3440";
  ctx.lineWidth = Math.max(2, inner * 0.04);
  for (const [ax, ay] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + ax * r, cy + ay * r * 0.6);
    ctx.stroke();
    const spin = Math.cos(now / 30 + ax * ay);
    ctx.fillStyle = "rgba(220,235,255,0.55)";
    ctx.beginPath();
    ctx.ellipse(cx + ax * r, cy + ay * r * 0.6, r * 0.5 * Math.abs(spin) + r * 0.08, r * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Body: a small hay-coloured pod, like the original drone.
  ctx.fillStyle = "#e0b04f";
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 0.5, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(90,60,10,0.6)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Hat: the best earned one.
  const hat = hats[hats.length - 1];
  if (hat) drawHat(ctx, cx, cy - r * 0.45, r, hat);
}

function drawHat(ctx: CanvasRenderingContext2D, cx: number, y: number, r: number, hat: HatId) {
  if (hat === "top") {
    ctx.fillStyle = "#15151a";
    ctx.fillRect(cx - r * 0.35, y - r * 0.9, r * 0.7, r * 0.8);
    ctx.fillRect(cx - r * 0.6, y - r * 0.12, r * 1.2, r * 0.16);
  } else if (hat === "chef") {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, y - r * 0.5, r * 0.35, 0, Math.PI * 2);
    ctx.arc(cx, y - r * 0.7, r * 0.4, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.3, y - r * 0.5, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - r * 0.45, y - r * 0.3, r * 0.9, r * 0.25);
  } else {
    ctx.fillStyle = "#e8c35a";
    ctx.beginPath();
    ctx.ellipse(cx, y, r * 0.8, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c79a2c";
    ctx.beginPath();
    ctx.ellipse(cx, y - r * 0.2, r * 0.4, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBubble(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, canvasW: number) {
  ctx.font = "600 13px system-ui, sans-serif";
  const maxW = Math.min(260, canvasW - 24);
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW - 16 && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  const w = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16);
  const h = lines.length * 17 + 10;
  const bx = Math.min(Math.max(12, x - w / 2), canvasW - w - 12);
  const by = Math.max(8, y - h - 10);
  ctx.fillStyle = "#f4f1e8";
  ctx.strokeStyle = "#e0b04f";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#1d232b";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  lines.forEach((l, i) => ctx.fillText(l, bx + 8, by + 6 + i * 17));
}
