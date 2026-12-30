import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { GameState, ItemId, PlantState } from '../types';
import {
  DEFAULT_MAP_VIEW,
  drawScene,
  mapViewTileFromPoint,
  type DrawDrone,
  type MapView,
} from '../game/draw';
import { effectiveGrowth, type ActiveTile, type ReplayEngine } from '../game/replay';
import { PLANT_NAMES, isMatureAt, plantProgress } from '../game/format';
import type { Season } from '../game/seasons';

interface Props {
  engineRef: RefObject<ReplayEngine | null>;
  committedRef: RefObject<GameState | null>;
  /** Short speech-bubble line drawn above the lead drone (error quips). */
  bubble?: string | null;
  /** Cosmetic season palette; defaults to summer. */
  season?: Season;
  /** Clockwise quarter turns applied to the whole map (0..3). */
  rotation?: number;
  /** Orbiting 3D camera (base orientation before the quarter-turn offset). */
  view?: MapView;
  /** Fired once after a drag-orbit gesture so the panel can persist it. */
  onViewCommit?: (view: MapView) => void;
}

interface HoverPoint {
  x: number;
  y: number;
  px: number;
  py: number;
}

interface TipRow {
  label: string;
  value: string;
}

interface TipData {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  rows: TipRow[];
  progress: number | null;
  tone: string;
}

/** Side k of the largest all-ripe k×k pumpkin square containing (sx, sy). */
function pumpkinSquareSide(
  state: GameState,
  sx: number,
  sy: number,
  growthAt: (idx: number) => number,
): number {
  const size = state.size;
  const w = size + 1;
  const sum = new Int32Array(w * w); // 2D prefix sums of ripe pumpkins
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = state.tiles[idx]?.plant;
      const ripe = p && p.kind === 'pumpkin' && isMatureAt(p, growthAt(idx)) ? 1 : 0;
      sum[(y + 1) * w + x + 1] = ripe + sum[y * w + x + 1] + sum[(y + 1) * w + x] - sum[y * w + x];
    }
  }
  const at = (x: number, y: number) => sum[y * w + x];
  for (let k = size; k >= 1; k--) {
    const l0 = Math.max(0, sx - k + 1);
    const l1 = Math.min(sx, size - k);
    const b0 = Math.max(0, sy - k + 1);
    const b1 = Math.min(sy, size - k);
    for (let l = l0; l <= l1; l++) {
      for (let b = b0; b <= b1; b++) {
        if (at(l + k, b + k) + at(l, b) - at(l, b + k) - at(l + k, b) === k * k) return k;
      }
    }
  }
  return 1;
}

function buildTip(state: GameState, idx: number, growthAt: (idx: number) => number, interpolation: boolean): TipData | null {
  const tile = state.tiles[idx];
  if (!tile) return null;
  const size = state.size;
  const x = idx % size;
  const y = Math.floor(idx / size);
  const rows: TipRow[] = [{ label: 'Ground', value: tile.ground === 'soil' ? 'Soil' : 'Grassland' }];
  rows.push({ label: 'Water', value: `${Math.round(Math.min(1, tile.water) * 100)}%` });
  const plant: PlantState | undefined | null = tile.plant;

  if (!plant) {
    return {
      x,
      y,
      title: 'Empty tile',
      subtitle:
        tile.ground === 'grassland'
          ? 'Wild grass sprouts after 0.5s bare.'
          : 'Sow a soil-loving crop here, or till it back to grassland.',
      rows,
      progress: null,
      tone: 'empty',
    };
  }

  const special = ['hedge', 'treasure', 'dead_pumpkin'].includes(plant.kind);
  const growth = special && plant.kind !== 'dead_pumpkin' ? plant.growth : growthAt(idx);
  const mature = special ? plant.kind === 'dead_pumpkin' : isMatureAt(plant, growth);
  const prog = special ? (plant.kind === 'dead_pumpkin' ? 1 : 0) : plantProgress(plant, growth);

  let subtitle = '';
  let progress: number | null = null;
  switch (plant.kind) {
    case 'hedge':
      subtitle = 'A maze wall. can_move() returns false.';
      break;
    case 'treasure': {
      const lvl = Math.max(1, state.unlocks.mazes ?? 1);
      const gold = size * 20 * Math.pow(2, lvl - 1);
      subtitle = `Harvest to claim ${Math.round(gold)} Gold and clear the maze.`;
      break;
    }
    case 'dead_pumpkin':
      subtitle = 'Rotten. till() removes it (and flips the ground).';
      rows.push({ label: 'Harvestable', value: 'No' });
      break;
    default: {
      subtitle = mature ? 'Ripe — ready to harvest.' : 'Growing…';
      progress = prog;
      rows.push({
        label: 'Growth',
        value: mature ? 'Mature' : `${(prog * 100).toFixed(0)}% · ${growth.toFixed(1)} / ${plant.needed.toFixed(1)}s`,
      });
      if (plant.kind === 'sunflower') {
        rows.push({ label: 'Petals', value: `${plant.variant} (7–15)` });
      } else if (plant.kind === 'cactus') {
        rows.push({ label: 'Size', value: `${plant.variant} / 10 → ${plant.variant * plant.variant}×${Math.max(1, state.unlocks.cactus ?? 1)} base` });
      } else if (plant.kind === 'pumpkin') {
        if (mature) {
          const side = pumpkinSquareSide(state, x, y, growthAt);
          const count = side * side;
          const lvl = Math.max(1, state.unlocks.pumpkins ?? 1);
          rows.push({
            label: 'Ripe square',
            value: `${side}×${side} (${count} pumpkin${count === 1 ? '' : 's'}) → ${count * Math.min(side, 6) * lvl} Pumpkin`,
          });
        }
      } else if (plant.kind === 'tree') {
        rows.push({ label: 'Yield', value: `${1 + (state.unlocks.trees ?? 0)} Wood` });
      } else if (plant.kind === 'bush') {
        rows.push({ label: 'Yield', value: `${Math.max(1, state.unlocks.trees ?? 0)} Wood` });
      } else if (plant.kind === 'grass') {
        rows.push({ label: 'Yield', value: `${1 + (state.unlocks.grass ?? 0)} Hay` });
      } else if (plant.kind === 'carrot') {
        rows.push({ label: 'Yield', value: `${1 + (state.unlocks.carrots ?? 0)} Carrot` });
      }
      if (plant.fertilized) {
        rows.push({ label: 'Fertilized', value: 'Harvest adds half as Weird Substance' });
      }
      const rotLvl = state.unlocks.rotation ?? 0;
      if (rotLvl > 0 && ['grass', 'bush', 'tree', 'carrot', 'pumpkin', 'sunflower', 'cactus'].includes(plant.kind)) {
        const prev = tile.last_crop ?? null;
        const bonusPct = rotLvl * 10;
        const value =
          prev == null
            ? `First recorded harvest — alternate crops for +${bonusPct}%`
            : prev === plant.kind
              ? `Repeats ${PLANT_NAMES[prev] ?? prev} — no bonus`
              : `Different from ${PLANT_NAMES[prev] ?? prev} → +${bonusPct}%`;
        rows.push({ label: 'Crop rotation', value });
      }
      if (interpolation && plant.rate > 0 && !mature) {
        rows.push({ label: 'Growth rate', value: `${plant.rate.toFixed(2)}× at this moisture` });
      }
      break;
    }
  }

  return {
    x,
    y,
    title: PLANT_NAMES[plant.kind] ?? plant.kind,
    subtitle,
    rows,
    progress,
    tone: plant.kind,
  };
}

/** Maps a client pointer position into the canvas's untransformed pixel space
 * so the CSS-tilted diorama can still map hover to the right tile. */
function clientToCanvas(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  side: number,
): { mx: number; my: number } {
  const cs = getComputedStyle(canvas);
  const tr = cs.transform;
  if (!tr || tr === 'none') {
    const rect = canvas.getBoundingClientRect();
    return { mx: clientX - rect.left, my: clientY - rect.top };
  }
  const nums = tr.match(/-?[0-9.]+(?:e[-+]?[0-9]+)?/gi)?.map(Number) ?? [];
  if (nums.length !== 16 && nums.length !== 6) {
    const rect = canvas.getBoundingClientRect();
    return { mx: clientX - rect.left, my: clientY - rect.top };
  }
  const parent = canvas.parentElement as HTMLElement | null;
  const pr = parent ? parent.getBoundingClientRect() : canvas.getBoundingClientRect();
  const layoutLeft = pr.left + canvas.offsetLeft - (parent ? parent.clientLeft : 0);
  const layoutTop = pr.top + canvas.offsetTop - (parent ? parent.clientTop : 0);
  const originParts = (cs.transformOrigin || '').split(' ').map((v) => parseFloat(v) || 0);
  const ox = originParts[0] || side / 2;
  const oy = originParts[1] || side / 2;
  const relX = clientX - (layoutLeft + ox);
  const relY = clientY - (layoutTop + oy);
  const mat = nums.length === 16 ? new DOMMatrix(nums) : new DOMMatrix(nums);
  const inv = mat.inverse();
  // CSS matrix3d stores values column-major; apply full 4x4 inverse with w divide.
  const X = inv.m11 * relX + inv.m21 * relY + inv.m41;
  const Y = inv.m12 * relX + inv.m22 * relY + inv.m42;
  const W = inv.m14 * relX + inv.m24 * relY + inv.m44 || 1;
  return { mx: X / W + ox, my: Y / W + oy };
}

export function FarmCanvas({
  engineRef,
  committedRef,
  bubble = null,
  season = 'summer',
  rotation = 0,
  view,
  onViewCommit,
}: Props) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverRef = useRef<{ x: number; y: number } | null>(null);
  const viewRef = useRef<MapView>(view ?? DEFAULT_MAP_VIEW);
  const rotationRef = useRef(rotation);
  rotationRef.current = rotation;
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startView: MapView;
    moved: boolean;
  } | null>(null);
  const [side, setSide] = useState(480);
  const [hover, setHover] = useState<HoverPoint | null>(null);
  const [tip, setTip] = useState<TipData | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (view) viewRef.current = view;
  }, [view]);

  const effectiveView = (base: MapView): MapView => ({
    yaw: base.yaw + (rotationRef.current * Math.PI) / 2,
    tilt: base.tilt,
    zoom: base.zoom,
  });

  // Fit a square canvas inside the flexible stage.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const next = Math.floor(Math.max(160, Math.min(rect.width, rect.height)));
      setSide((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Continuous render loop. Simulation state is read straight from refs so
  // React never has to reconcile 1024 tiles at 60fps.
  useEffect(() => {
    let raf = 0;
    const render = (now: number) => {
      const canvas = canvasRef.current;
      const committed = committedRef.current;
      const engine = engineRef.current;
      const active = !!(engine && engine.active);
      const state = active ? engine!.state : committed;
      if (canvas && state) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const px = Math.round(side * dpr);
        if (canvas.width !== px || canvas.height !== px) {
          canvas.width = px;
          canvas.height = px;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          let hoverTile = hoverRef.current;
          if (hoverTile && (hoverTile.x >= state.size || hoverTile.y >= state.size)) {
            hoverRef.current = null;
            hoverTile = null;
          }
          let drones: DrawDrone[];
          let activeTiles: ActiveTile[] = [];
          if (active && engine) {
            const frame = engine.sampleFrame();
            drones = frame.drones;
            activeTiles = frame.activeTiles;
          } else if (engine && engine.done) {
            drones = engine.restingDrones();
          } else {
            drones = [{ id: 0, x: 0, y: 0 }];
          }
          drawScene({
            ctx,
            width: side,
            height: side,
            now,
            state,
            patchTime: active && engine ? engine.patchTime : null,
            simTime: active && engine ? engine.simTime : state.time,
            drones,
            activeTiles,
            popups: active && engine ? engine.popups : [],
            animatePopups: active,
            hover: hoverTile,
            season,
            bubble,
            rotation,
            view: effectiveView(viewRef.current),
          });
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side, engineRef, committedRef, bubble, season, rotation]);

  // Refresh the hover card while time moves underneath the pointer.
  useEffect(() => {
    if (!hover) {
      setTip(null);
      return;
    }
    const refresh = () => {
      const engine = engineRef.current;
      const active = !!(engine && engine.active);
      const state = active ? engine!.state : committedRef.current;
      if (!state) return;
      const size = state.size;
      if (hover.x >= size || hover.y >= size) {
        setTip(null);
        return;
      }
      const idx = hover.y * size + hover.x;
      const patchTime = active && engine ? engine.patchTime : null;
      const simTime = active && engine ? engine.simTime : state.time;
      const growthAt = (i: number) => {
        const p = state.tiles[i]?.plant;
        if (!p) return 0;
        if (patchTime && patchTime[i] != null) {
          return effectiveGrowth(p, patchTime[i], simTime);
        }
        return p.growth;
      };
      setTip(buildTip(state, idx, growthAt, active));
    };
    refresh();
    const timer = window.setInterval(refresh, 140);
    return () => window.clearInterval(timer);
  }, [hover, engineRef, committedRef]);

  const updateHoverFromPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = engineRef.current;
    const active = !!(engine && engine.active);
    const state = active ? engine!.state : committedRef.current;
    if (!state) return;
    const { mx, my } = clientToCanvas(canvas, clientX, clientY, side);
    const tile = mapViewTileFromPoint(mx, my, side, side, state.size, effectiveView(viewRef.current));
    if (tile) {
      const rect = canvas.parentElement ? canvas.parentElement.getBoundingClientRect() : canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      hoverRef.current = tile;
      setHover((prev) => {
        if (prev && prev.x === tile.x && prev.y === tile.y && Math.abs(prev.px - sx) < 0.5 && Math.abs(prev.py - sy) < 0.5) {
          return prev;
        }
        return { x: tile.x, y: tile.y, px: sx, py: sy };
      });
    } else if (hoverRef.current) {
      hoverRef.current = null;
      setHover(null);
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startView: { ...viewRef.current },
      moved: false,
    };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture is best-effort (older browsers/touch).
    }
    updateHoverFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) > 4) {
        drag.moved = true;
        setDragging(true);
        hoverRef.current = null;
        setHover(null);
        setTip(null);
      }
      if (drag.moved) {
        viewRef.current = {
          yaw: drag.startView.yaw - dx * 0.0072,
          tilt: Math.max(0.08, Math.min(1.14, drag.startView.tilt - dy * 0.0052)),
          zoom: drag.startView.zoom,
        };
        return;
      }
    }
    updateHoverFromPointer(e.clientX, e.clientY);
  };

  const finishDrag = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(drag.pointerId);
    } catch {
      // Ignore if capture was never taken.
    }
    if (drag.moved) {
      setDragging(false);
      onViewCommit?.({ ...viewRef.current });
    } else {
      updateHoverFromPointer(e.clientX, e.clientY);
    }
  };

  const handlePointerLeave = () => {
    if (dragRef.current) return;
    hoverRef.current = null;
    setHover(null);
  };

  const tipStyle = useMemo(() => {
    if (!hover) return undefined;
    const cardW = 252;
    const cardH = 190;
    let left = hover.px + 18;
    let top = hover.py + 18;
    if (left + cardW > side - 4) left = Math.max(4, hover.px - cardW - 14);
    if (top + cardH > side - 4) top = Math.max(4, hover.py - cardH - 10);
    return { left, top, width: cardW };
  }, [hover, side]);

  const turnDegrees = (((Math.round(rotation) % 4) + 4) % 4) * 90;

  return (
    <div ref={stageRef} className="farm-stage">
      <div className="canvas-shell" style={{ width: side, height: side }}>
        <canvas
          ref={canvasRef}
          className={`farm-canvas ${dragging ? 'is-orbiting' : ''}`}
          style={{ width: side, height: side, touchAction: 'none' }}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onPointerDown={handlePointerDown}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          aria-label="Rotatable 3D view of the farm field"
          role="img"
          data-season={season}
          data-rotation={turnDegrees}
          data-quip={bubble ?? ''}
        />
        {hover && tip && tipStyle && (
          <div className="tile-tooltip" style={tipStyle}>
            <div className="tile-tooltip-head">
              <span className={`tile-tone tile-tone-${tip.tone}`} />
              <strong>{tip.title}</strong>
              <span className="tile-coords">
                ({tip.x}, {tip.y})
              </span>
            </div>
            <p className="tile-tooltip-sub">{tip.subtitle}</p>
            {tip.progress != null && (
              <div className="tile-progress" aria-hidden="true">
                <span style={{ width: `${Math.round(tip.progress * 100)}%` }} />
              </div>
            )}
            <dl className="tile-rows">
              {tip.rows.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}</dt>
                  <dd>{r.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}

export type { ItemId };
