import type { GameState, PlantState, Tile } from '../types';
import type { ActiveTile, Popup } from './replay';
import type { Season } from './seasons';
import { fieldArt, frameArtVersion, groundArtVersion } from './fieldArt';
import {
  SPRITE_META,
  droneAtlas,
  droneArtToken,
  plantArtToken,
  plantAtlas,
  plantStageColumn,
  plantVariantCount,
  shadowArtToken,
  shadowAtlas,
  shadowAtlasRow,
} from './spriteArt';
import {
  TAU,
  blade,
  chamferPath,
  clamp,
  diamond,
  gem,
  hash01,
  lerp,
  lowPolySphere,
  lowShadow,
  mixHex,
  poly,
  sparkle,
  tracePoly,
  tri,
  type Point,
} from './lowpoly';

export interface FieldGeometry {
  ox: number;
  oy: number;
  cell: number;
  field: number;
  size: number;
}

export interface DrawDrone {
  id: number;
  /** Logical tile the drone stands on / is heading toward. */
  x: number;
  y: number;
  /** Continuous tile-space position for drawing (may sit off-field). */
  fx?: number;
  fy?: number;
  alpha?: number;
  /** Whole-body squash while acting (1 = neutral). */
  squash?: number;
  /** Downward action dip in tile units. */
  dip?: number;
  /** Screen-space travel heading in radians (0 = right, +PI/2 = toward camera). */
  heading?: number;
  /** 0..1 altitude cue (hops, fly-ins, scanning). */
  lift?: number;
  /** Ground speed in tiles per simulated second. */
  speed?: number;
  /** Active API kind ('' while flying or idle). */
  action?: string;
  /** 0..1 progress through the active call. */
  actionProgress?: number;
  /** True while cruising between tiles or flying in/out. */
  moving?: boolean;
}

export interface SceneInput {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  now: number;
  state: GameState;
  patchTime: number[] | null;
  simTime: number;
  drones: DrawDrone[];
  activeTiles?: ActiveTile[];
  popups: Popup[];
  animatePopups: boolean;
  hover: { x: number; y: number } | null;
  /** Cosmetic season palette (defaults to summer, the original look). */
  season?: Season;
  /** Short drone speech-bubble line drawn above the lead drone. */
  bubble?: string | null;
  /** Map orientation in clockwise quarter turns (0..3). */
  rotation?: number;
  /** Orbiting 3D camera for the map slab (defaults to the standard view). */
  view?: MapView;
}

const pal = (dark: string, mid: string, light: string): [string, string, string] => [dark, mid, light];

/** Three-stop palettes [dark, mid, light] for every faceted object on the farm. */
const PAL = {
  grassA: pal('#4a4050', '#7b7d86', '#b8b2a4'),
  grassB: pal('#3f3b46', '#74767c', '#aba594'),
  bush: pal('#3f4c0c', '#8b9a1e', '#d3da58'),
  berry: pal('#6a2d8f', '#a761d0', '#e2c2ff'),
  tree: pal('#515406', '#98a322', '#d3d85a'),
  trunk: pal('#4a2a0f', '#8a5521', '#c18948'),
  carrot: pal('#c25a13', '#f58a21', '#ffc35c'),
  carrotLeaf: pal('#346313', '#6c9a1f', '#b4d350'),
  pumpkin: pal('#bb7a1c', '#f3bd49', '#ffdf8c'),
  sunflower: pal('#cf7d16', '#ffbe2e', '#ffe884'),
  sunflowerInner: pal('#b96b12', '#ee9c20', '#ffd158'),
  sunDisc: pal('#3a1f0c', '#6b3d17', '#a86f2a'),
  stem: pal('#3a651b', '#6b9a26', '#a7cd54'),
  cactus: pal('#3a5a14', '#7a9a28', '#c4d666'),
  hedge: pal('#38480f', '#6d8320', '#a6ba43'),
  gold: pal('#9a6218', '#eab23b', '#ffe68e'),
  chestWood: pal('#5c3414', '#a3672a', '#d59a4e'),
  plate: pal('#a66a1c', '#eab240', '#ffe58a'),
};

const SHADOW = 'rgba(46, 24, 6, 0.38)';

interface GroundPalette {
  soilSeam: string;
  soilBase0: string;
  soilBase1: string;
  soilGroove0: string;
  soilGroove1: string;
  soilRidge0: string;
  soilRidge1: string;
  soilRidgePoly0: string;
  soilRidgePoly1: string;
  soilGlint: string;
  soilBevelLight: string;
  soilBevelDark: string;
  grassSeam: string;
  grassBaseA0: string;
  grassBaseA1: string;
  grassSide0: string;
  grassSide1: string;
  grassBaseB0: string;
  grassBaseB1: string;
  grassLeft0: string;
  grassLeft1: string;
  grassPatchLight: string;
  grassPatchDark: string;
  bladeA: string;
  bladeB: string;
  bladeC: string;
  bladeD: string;
  flowerA: string;
  flowerB: string;
  flowerLight: string;
  flowerCenter: string;
  cloverA: string;
  cloverB: string;
  cloverCore: string;
  grassBevelLight: string;
  grassBevelDark: string;
}

/**
 * Seasonal ground colours, ported from the Electron edition's spring /
 * summer / autumn / winter palettes. Summer is the identity palette (the
 * original colours); the others recolour grassland and soil only — crop art,
 * yields and rules never change. Parity 0 = alternating tile, 1 = even tile.
 */
const SEASON_GROUND: Record<Season, GroundPalette> = {
  summer: {
    soilSeam: '#6b3410',
    soilBase0: '#9f521a',
    soilBase1: '#a85a1d',
    soilGroove0: '#6e320f',
    soilGroove1: '#773711',
    soilRidge0: '#b96925',
    soilRidge1: '#c4732a',
    soilRidgePoly0: '#c4732a',
    soilRidgePoly1: '#ba6924',
    soilGlint: 'rgba(240, 168, 82, 0.55)',
    soilBevelLight: 'rgba(255, 190, 104, 0.28)',
    soilBevelDark: 'rgba(58, 24, 4, 0.45)',
    grassSeam: '#396210',
    grassBaseA0: '#54951f',
    grassBaseA1: '#5a9d22',
    grassSide0: '#478117',
    grassSide1: '#4c8a1b',
    grassBaseB0: '#488318',
    grassBaseB1: '#4d8b1c',
    grassLeft0: '#5a9c24',
    grassLeft1: '#60a628',
    grassPatchLight: 'rgba(140, 190, 60, 0.24)',
    grassPatchDark: 'rgba(38, 84, 12, 0.26)',
    bladeA: '#83b531',
    bladeB: '#9bcb3e',
    bladeC: '#5f9120',
    bladeD: '#6da126',
    flowerA: '#8447c4',
    flowerB: '#9c5fdd',
    flowerLight: 'rgba(214, 178, 248, 0.75)',
    flowerCenter: '#ffd766',
    cloverA: '#b4da50',
    cloverB: '#8fc236',
    cloverCore: '#3d6f14',
    grassBevelLight: 'rgba(212, 238, 128, 0.3)',
    grassBevelDark: 'rgba(24, 56, 6, 0.42)',
  },
  spring: {
    soilSeam: '#74441f',
    soilBase0: '#ad672b',
    soilBase1: '#b56e2f',
    soilGroove0: '#7f4c24',
    soilGroove1: '#865228',
    soilRidge0: '#c98238',
    soilRidge1: '#d18a3d',
    soilRidgePoly0: '#d18a3d',
    soilRidgePoly1: '#cc853a',
    soilGlint: 'rgba(250, 198, 124, 0.55)',
    soilBevelLight: 'rgba(255, 204, 132, 0.32)',
    soilBevelDark: 'rgba(70, 32, 8, 0.42)',
    grassSeam: '#4a7a22',
    grassBaseA0: '#7dbf46',
    grassBaseA1: '#85c74e',
    grassSide0: '#69aa38',
    grassSide1: '#70b13d',
    grassBaseB0: '#73b440',
    grassBaseB1: '#7abd48',
    grassLeft0: '#93d45b',
    grassLeft1: '#9bdc62',
    grassPatchLight: 'rgba(202, 240, 138, 0.28)',
    grassPatchDark: 'rgba(54, 112, 26, 0.22)',
    bladeA: '#a7df62',
    bladeB: '#bfee79',
    bladeC: '#7ab744',
    bladeD: '#88c44e',
    flowerA: '#e27aa6',
    flowerB: '#f2a4c6',
    flowerLight: 'rgba(255, 224, 238, 0.82)',
    flowerCenter: '#ffe27a',
    cloverA: '#c8ec8a',
    cloverB: '#a4d160',
    cloverCore: '#4f8226',
    grassBevelLight: 'rgba(232, 250, 168, 0.36)',
    grassBevelDark: 'rgba(32, 70, 14, 0.4)',
  },
  autumn: {
    soilSeam: '#5d2f11',
    soilBase0: '#944b1d',
    soilBase1: '#9c5120',
    soilGroove0: '#633314',
    soilGroove1: '#6b3917',
    soilRidge0: '#a85c24',
    soilRidge1: '#b06227',
    soilRidgePoly0: '#b06227',
    soilRidgePoly1: '#ab5f26',
    soilGlint: 'rgba(236, 170, 88, 0.5)',
    soilBevelLight: 'rgba(255, 186, 108, 0.28)',
    soilBevelDark: 'rgba(48, 20, 4, 0.48)',
    grassSeam: '#565414',
    grassBaseA0: '#a48f33',
    grassBaseA1: '#ad9839',
    grassSide0: '#8a7728',
    grassSide1: '#927f2c',
    grassBaseB0: '#9a852f',
    grassBaseB1: '#a18c35',
    grassLeft0: '#c0aa4a',
    grassLeft1: '#c9b252',
    grassPatchLight: 'rgba(234, 210, 118, 0.26)',
    grassPatchDark: 'rgba(92, 72, 18, 0.3)',
    bladeA: '#c7ae4c',
    bladeB: '#e0c662',
    bladeC: '#9c8630',
    bladeD: '#aa9338',
    flowerA: '#c4662a',
    flowerB: '#e08d3a',
    flowerLight: 'rgba(255, 214, 152, 0.72)',
    flowerCenter: '#ffe08a',
    cloverA: '#d8c166',
    cloverB: '#bca44a',
    cloverCore: '#6d5a1e',
    grassBevelLight: 'rgba(246, 228, 154, 0.32)',
    grassBevelDark: 'rgba(62, 50, 12, 0.44)',
  },
  winter: {
    soilSeam: '#57473b',
    soilBase0: '#726052',
    soilBase1: '#796658',
    soilGroove0: '#4f4035',
    soilGroove1: '#56463a',
    soilRidge0: '#85725f',
    soilRidge1: '#8d7a66',
    soilRidgePoly0: '#8d7a66',
    soilRidgePoly1: '#897663',
    soilGlint: 'rgba(232, 240, 248, 0.42)',
    soilBevelLight: 'rgba(236, 244, 252, 0.32)',
    soilBevelDark: 'rgba(40, 30, 22, 0.45)',
    grassSeam: '#9db2c0',
    grassBaseA0: '#dbe8f0',
    grassBaseA1: '#e4eef4',
    grassSide0: '#c0d2df',
    grassSide1: '#c6d8e4',
    grassBaseB0: '#cfdfe9',
    grassBaseB1: '#d6e4ed',
    grassLeft0: '#eef5fa',
    grassLeft1: '#f4f9fc',
    grassPatchLight: 'rgba(255, 255, 255, 0.55)',
    grassPatchDark: 'rgba(120, 152, 174, 0.24)',
    bladeA: '#f5fbff',
    bladeB: '#ffffff',
    bladeC: '#bfd5e4',
    bladeD: '#cbdeea',
    flowerA: '#b84a4a',
    flowerB: '#d86a6a',
    flowerLight: 'rgba(255, 232, 232, 0.8)',
    flowerCenter: '#f2f6fa',
    cloverA: '#e8f3fa',
    cloverB: '#d7e7f2',
    cloverCore: '#93aec0',
    grassBevelLight: 'rgba(255, 255, 255, 0.7)',
    grassBevelDark: 'rgba(104, 130, 148, 0.36)',
  },
};

export function getGeometry(width: number, height: number, size: number): FieldGeometry {
  const minSide = Math.min(width, height);
  // Leave a soft margin all round plus a visible soil front wall below.
  const field = Math.max(10, minSide * (minSide >= 420 ? 0.84 : 0.88));
  const wall = clamp(field * 0.072, 7, 30);
  return {
    ox: (width - field) / 2,
    oy: Math.max(6, (height - field - wall) / 2 - field * 0.004),
    cell: field / size,
    field,
    size,
  };
}

export function tileFromPoint(
  mx: number,
  my: number,
  geo: FieldGeometry,
): { x: number; y: number } | null {
  if (mx < geo.ox || my < geo.oy || mx >= geo.ox + geo.field || my >= geo.oy + geo.field) {
    return null;
  }
  const tx = Math.floor((mx - geo.ox) / geo.cell);
  const row = Math.floor((my - geo.oy) / geo.cell);
  const ty = geo.size - 1 - row;
  if (tx < 0 || ty < 0 || tx >= geo.size || ty >= geo.size) return null;
  return { x: tx, y: ty };
}

function octagon(x: number, y: number, w: number, cut: number): Point[] {
  const c = Math.max(0.1, Math.min(cut, w * 0.35));
  return [
    [x + c, y],
    [x + w - c, y],
    [x + w, y + c],
    [x + w, y + w - c],
    [x + w - c, y + w],
    [x + c, y + w],
    [x, y + w - c],
    [x, y + c],
  ];
}

// ---------------------------------------------------------------------------
// Scene backdrop & field frame
// ---------------------------------------------------------------------------

function drawBackdrop(_ctx: CanvasRenderingContext2D, _w: number, _h: number, _now: number): void {
  // The island floats directly on the page's slate backdrop, so the canvas
  // stays transparent and only the farm itself is painted.
}

interface FramePalette {
  shadow: string;
  dropFill: string;
  top0: string;
  top1: string;
  top2: string;
  sideLeft: string;
  sideRight: string;
  wall0: string;
  wall1: string;
  wall2: string;
  wall3: string;
  studShadow: string;
  stud: string;
  studShade: string;
  lip: string;
  base: string;
  tray: string;
}

const SEASON_FRAME: Record<Season, FramePalette> = {
  spring: {
    shadow: 'rgba(18, 33, 43, 0.48)',
    dropFill: '#7f4a1e',
    top0: '#e8b065',
    top1: '#cf9045',
    top2: '#ac6c2f',
    sideLeft: '#c0823a',
    sideRight: '#87522a',
    wall0: '#dca05a',
    wall1: '#cc8a45',
    wall2: '#b57335',
    wall3: '#965c2a',
    studShadow: 'rgba(78, 42, 12, 0.52)',
    stud: '#e0aa63',
    studShade: 'rgba(122, 70, 24, 0.36)',
    lip: 'rgba(255, 232, 176, 0.6)',
    base: 'rgba(68, 34, 10, 0.44)',
    tray: '#94582a',
  },
  summer: {
    shadow: 'rgba(18, 33, 43, 0.52)',
    dropFill: '#7c4316',
    top0: '#e0a44c',
    top1: '#c78434',
    top2: '#a36122',
    sideLeft: '#b87428',
    sideRight: '#7f4a1c',
    wall0: '#d5903f',
    wall1: '#c47c30',
    wall2: '#ad6724',
    wall3: '#8f511b',
    studShadow: 'rgba(74, 37, 9, 0.55)',
    stud: '#d79a4d',
    studShade: 'rgba(116, 62, 18, 0.38)',
    lip: 'rgba(255, 222, 154, 0.6)',
    base: 'rgba(64, 30, 7, 0.45)',
    tray: '#8c4d17',
  },
  autumn: {
    shadow: 'rgba(16, 28, 36, 0.56)',
    dropFill: '#6f3b12',
    top0: '#cc9147',
    top1: '#b0722e',
    top2: '#8f541d',
    sideLeft: '#a56725',
    sideRight: '#6f3f16',
    wall0: '#c07f36',
    wall1: '#ae6d28',
    wall2: '#985a1e',
    wall3: '#7c4615',
    studShadow: 'rgba(66, 32, 8, 0.55)',
    stud: '#c48a43',
    studShade: 'rgba(102, 54, 16, 0.4)',
    lip: 'rgba(255, 218, 150, 0.58)',
    base: 'rgba(56, 26, 6, 0.46)',
    tray: '#7c4214',
  },
  winter: {
    shadow: 'rgba(20, 34, 46, 0.44)',
    dropFill: '#5a4c40',
    top0: '#9a8a78',
    top1: '#857564',
    top2: '#6d5d4e',
    sideLeft: '#7d6c59',
    sideRight: '#564838',
    wall0: '#93826f',
    wall1: '#847361',
    wall2: '#746452',
    wall3: '#5f5141',
    studShadow: 'rgba(44, 36, 28, 0.5)',
    stud: '#a79884',
    studShade: 'rgba(72, 60, 48, 0.4)',
    lip: 'rgba(240, 248, 255, 0.62)',
    base: 'rgba(36, 30, 24, 0.46)',
    tray: '#5f5142',
  },
};

/** Warm rim highlight + darker tone for the extruded edges (tinted by season). */
interface FrameOpts {
  /** Draw the extruded soil wall below the top rim (false for the 3D top face). */
  wall?: boolean;
  /** Draw coordinate tick labels around the rim. */
  ticks?: boolean;
  /** Draw the soft cast shadow beneath the slab. */
  shadow?: boolean;
}

function drawFieldFrame(
  ctx: CanvasRenderingContext2D,
  geo: FieldGeometry,
  season: Season = 'summer',
  opts: FrameOpts = {},
): void {
  const P = SEASON_FRAME[season];
  const { ox, oy, field, size } = geo;
  const wall = clamp(field * 0.072, 7, 30);
  const rim = clamp(field * 0.016, 3.5, 8);
  const x0 = ox - rim;
  const y0 = oy - rim;
  const x1 = ox + field + rim;
  const y1 = oy + field + rim;
  const drawWall = opts.wall !== false;
  const drawTicks = opts.ticks !== false;
  const drawShadow = opts.shadow !== false && drawWall;

  // Soft cast shadow floating below the slab.
  if (drawShadow) {
  ctx.save();
  ctx.shadowColor = P.shadow;
  ctx.shadowBlur = Math.min(48, field * 0.08);
  ctx.shadowOffsetX = wall * 0.35;
  ctx.shadowOffsetY = wall * 1.05;
  ctx.fillStyle = P.dropFill;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0 + wall);
  ctx.restore();
  }

  // Top face rim: warm packed soil around the tiles.
  const topGrad = ctx.createLinearGradient(x0, y0, x1, y1);
  topGrad.addColorStop(0, P.top0);
  topGrad.addColorStop(0.55, P.top1);
  topGrad.addColorStop(1, P.top2);
  ctx.fillStyle = topGrad;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

  // Blender-baked rim texture (packed earth, pebbles, seasonal dress) tiled
  // around the rim band, with a warm top-left / cool bottom-right shade.
  const rimImg = fieldArt(season, 'rim');
  if (rimImg) {
    const tilePx = Math.max(44, field * 0.17);
    const sc = tilePx / rimImg.naturalWidth;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.rect(ox, oy, field, field);
    ctx.clip('evenodd');
    const pat = ctx.createPattern(rimImg, 'repeat');
    if (pat) {
      ctx.save();
      ctx.translate(x0, y0);
      ctx.scale(sc, sc);
      ctx.globalAlpha = 0.93;
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, (x1 - x0) / sc, (y1 - y0) / sc);
      ctx.restore();
    }
    const rimShade = ctx.createLinearGradient(x0, y0, x1, y1);
    rimShade.addColorStop(0, 'rgba(255, 238, 196, 0.2)');
    rimShade.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
    rimShade.addColorStop(1, 'rgba(34, 16, 4, 0.28)');
    ctx.fillStyle = rimShade;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.restore();
  }

  if (drawWall) {
  // Side faces: pale left bevel, deep right face.
  poly(
    ctx,
    [
      [x0, y1],
      [ox, oy + field],
      [ox, oy + field + wall],
      [x0, y1 + wall],
    ],
    P.sideLeft,
  );
  poly(
    ctx,
    [
      [x1, y1],
      [ox + field, oy + field],
      [ox + field, oy + field + wall],
      [x1, y1 + wall],
    ],
    P.sideRight,
  );

  // Front soil wall — the signature thick slab edge.
  const wallGrad = ctx.createLinearGradient(0, y1, 0, y1 + wall);
  wallGrad.addColorStop(0, P.wall0);
  wallGrad.addColorStop(0.28, P.wall1);
  wallGrad.addColorStop(0.8, P.wall2);
  wallGrad.addColorStop(1, P.wall3);
  ctx.fillStyle = wallGrad;
  ctx.beginPath();
  ctx.moveTo(x0, y1);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1, y1 + wall);
  ctx.lineTo(x0, y1 + wall);
  ctx.closePath();
  ctx.fill();

  // Blender-baked soil-wall cross-section (strata, stones, roots, snow/leaves)
  // drawn over the seasonal gradient, then embossed top highlight / base shade.
  const wallImg = fieldArt(season, 'wall');
  if (wallImg) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y1, x1 - x0, wall);
    ctx.clip();
    ctx.globalAlpha = 0.95;
    ctx.drawImage(wallImg, x0, y1, x1 - x0, wall);
    ctx.globalAlpha = 1;
    const wallShade = ctx.createLinearGradient(0, y1, 0, y1 + wall);
    wallShade.addColorStop(0, 'rgba(255, 234, 180, 0.28)');
    wallShade.addColorStop(0.2, 'rgba(255, 255, 255, 0)');
    wallShade.addColorStop(0.74, 'rgba(0, 0, 0, 0)');
    wallShade.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
    ctx.fillStyle = wallShade;
    ctx.fillRect(x0, y1, x1 - x0, wall);
    ctx.restore();
  }

  // Embossed trapezoid studs along the wall, one per tile column on small
  // fields and evenly spaced on huge ones.
  const studs = size <= 8 ? size : 8;
  const studW = (x1 - x0) / studs;
  const studH = wall * 0.44;
  const studY = y1 + wall * 0.34;
  for (let i = 0; i < studs; i++) {
    const cx = x0 + studW * (i + 0.5);
    const halfTop = studW * 0.36;
    const halfBot = studW * 0.24;
    // Drop shadow to the lower right of each stud.
    poly(
      ctx,
      [
        [cx - halfBot + studW * 0.045, studY + studH + wall * 0.09],
        [cx + halfBot + studW * 0.045, studY + studH + wall * 0.09],
        [cx + halfTop + studW * 0.045, studY + wall * 0.09],
        [cx - halfTop + studW * 0.045, studY + wall * 0.09],
      ],
      P.studShadow,
    );
    poly(
      ctx,
      [
        [cx - halfTop, studY],
        [cx + halfTop, studY],
        [cx + halfBot, studY + studH],
        [cx - halfBot, studY + studH],
      ],
      P.stud,
    );
    poly(
      ctx,
      [
        [cx + halfTop * 0.25, studY],
        [cx + halfTop, studY],
        [cx + halfBot, studY + studH],
        [cx + halfBot * 0.25, studY + studH],
      ],
      P.studShade,
    );
  }

  // Top lip highlight, wall base shadow and tile-bed outline.
  ctx.fillStyle = P.lip;
  ctx.fillRect(x0, y1 - 0.5, x1 - x0, Math.max(1.2, wall * 0.075));
  ctx.fillStyle = P.base;
  ctx.fillRect(x0, y1 + wall - Math.max(1.2, wall * 0.08), x1 - x0, Math.max(1.2, wall * 0.08));
  } else {
    // Flat top-face outline for the 3D slab.
    ctx.strokeStyle = P.lip;
    ctx.lineWidth = Math.max(1.4, rim * 0.28);
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
    ctx.strokeStyle = P.base;
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + 0.5, oy + 0.5, field - 1, field - 1);
  }

  // Dark recess just inside the rim so tiles sit in a shallow tray.
  ctx.fillStyle = P.tray;
  ctx.fillRect(ox, oy, field, field);

  // Coordinate ticks around the field for small and medium farms.
  const { cell } = geo;
  if (drawTicks && cell >= 30 && size <= 16 && size > 1) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 247, 222, 0.82)';
    ctx.font = `700 ${Math.min(11, Math.max(8, cell * 0.16))}px "JetBrains Mono Variable", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let x = 0; x < size; x++) {
      ctx.fillText(String(x), ox + (x + 0.5) * cell, y1 - rim * 0.45);
    }
    ctx.textAlign = 'right';
    for (let y = 0; y < size; y++) {
      if (y % (size > 8 ? 2 : 1) !== 0) continue;
      const py = oy + (size - 1 - y + 0.5) * cell;
      ctx.fillText(String(y), x0 + rim * 0.45, py);
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Faceted ground tiles
// ---------------------------------------------------------------------------

function drawGround(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  x: number,
  y: number,
  s: number,
  tile: Tile,
  now: number,
  season: Season = 'summer',
): void {
  const P = SEASON_GROUND[season];
  const gap = s >= 20 ? Math.max(1.2, Math.min(2.4, s * 0.022)) : 0.6;
  const x0 = px + gap / 2;
  const y0 = py + gap / 2;
  const w = s - gap;
  const isSoil = tile.ground === 'soil';
  const parity = (x + y) % 2 === 0;
  const water = clamp(tile.water, 0, 1);
  const ix = x0;
  const iy = y0;
  const iw = w;
  const cx = ix + iw / 2;
  const cy = iy + iw / 2;

  // Recessed seam around every tile.
  ctx.fillStyle = isSoil ? P.soilSeam : P.grassSeam;
  ctx.fillRect(x0, y0, w, w);

  // Clipped, faceted inner surface.
  ctx.save();
  ctx.beginPath();
  ctx.rect(ix, iy, iw, iw);
  ctx.clip();

  // Blender-baked 3D tile atlas (2x2 variants per season). Until it loads,
  // the original flat-faceted polygons below paint the tile.
  const atlas = fieldArt(season, isSoil ? 'soil' : 'grass');
  if (atlas) {
    // groundSprite() passes x = 2*variant, so this still visits all 4 tiles.
    const vi = (x + (x >> 1) + y * 2) & 3;
    const half = atlas.naturalWidth * 0.5;
    ctx.drawImage(
      atlas,
      (vi & 1) * half,
      (vi >> 1) * half,
      half,
      half,
      ix - 0.5,
      iy - 0.5,
      iw + 1,
      iw + 1,
    );
    // Faint per-tile light keeps the checkerboard readable under the art.
    ctx.fillStyle = parity ? 'rgba(255, 246, 214, 0.03)' : 'rgba(12, 26, 10, 0.03)';
    ctx.fillRect(ix, iy, iw, iw);
  } else if (isSoil) {
    // Warm ploughed soil with horizontal ridges (hue follows the season).
    ctx.fillStyle = parity ? P.soilBase1 : P.soilBase0;
    ctx.fillRect(ix, iy, iw, iw);
    const rows = s >= 150 ? 7 : s >= 80 ? 5 : s >= 36 ? 4 : s >= 22 ? 3 : 2;
    const rowH = iw / rows;
    for (let k = 0; k < rows; k++) {
      const ry = iy + k * rowH;
      const wob = (hash01(x * 5 + k, y * 7 + 2) - 0.5) * rowH * 0.1;
      // Dark furrow groove above each ridge.
      ctx.fillStyle = parity ? P.soilGroove1 : P.soilGroove0;
      ctx.fillRect(ix - 2, ry - rowH * 0.04 + wob * 0.3, iw + 4, rowH * 0.34);
      // Sunlit ridge.
      ctx.fillStyle = k % 2 === 0 ? P.soilRidge1 : P.soilRidge0;
      poly(
        ctx,
        [
          [ix - 2, ry + rowH * 0.3 + wob * 0.3],
          [ix + iw + 2, ry + rowH * 0.27 - wob * 0.3],
          [ix + iw + 2, ry + rowH * 0.78 - wob * 0.3],
          [ix - 2, ry + rowH * 0.82 + wob * 0.3],
        ],
        k % 2 === 0 ? P.soilRidgePoly1 : P.soilRidgePoly0,
      );
      // Small clod glints along the ridge.
      if (s >= 34) {
        const n = 2;
        for (let j = 0; j < n; j++) {
          const gx = ix + iw * (0.14 + hash01(x * 9 + k, y * 3 + j + 1) * 0.72);
          const gw = iw * (0.06 + hash01(k + j, x + y * 3) * 0.06);
          const gy = ry + rowH * 0.42;
          poly(
            ctx,
            [
              [gx - gw, gy + rowH * 0.1],
              [gx, gy],
              [gx + gw, gy + rowH * 0.07],
              [gx + gw * 0.3, gy + rowH * 0.2],
            ],
            P.soilGlint,
          );
        }
      }
    }
  } else {
    // Vivid low-poly grassland, tinted by the season.
    const baseA = parity ? P.grassBaseA1 : P.grassBaseA0;
    const baseB = parity ? P.grassBaseB1 : P.grassBaseB0;
    poly(ctx, [[ix, iy], [ix + iw, iy], [cx, cy]], baseA);
    poly(ctx, [[ix + iw, iy], [ix + iw, iy + iw], [cx, cy]], parity ? P.grassSide1 : P.grassSide0);
    poly(ctx, [[ix + iw, iy + iw], [ix, iy + iw], [cx, cy]], baseB);
    poly(ctx, [[ix, iy + iw], [ix, iy], [cx, cy]], parity ? P.grassLeft1 : P.grassLeft0);

    // Subtle faceted patches.
    if (s >= 26) {
      const p1 = hash01(x + 11, y + 4);
      const p2 = hash01(x + 3, y + 17);
      poly(
        ctx,
        [
          [ix + iw * (0.05 + p1 * 0.3), iy + iw * 0.08],
          [ix + iw * (0.42 + p2 * 0.2), iy + iw * 0.02],
          [ix + iw * (0.3 + p1 * 0.2), iy + iw * (0.34 + p2 * 0.18)],
        ],
        P.grassPatchLight,
      );
      poly(
        ctx,
        [
          [ix + iw * (0.62 + p1 * 0.18), iy + iw * (0.6 + p2 * 0.2)],
          [ix + iw * 0.98, iy + iw * (0.55 + p1 * 0.3)],
          [ix + iw * 0.9, iy + iw * 0.96],
        ],
        P.grassPatchDark,
      );
    }

    // Short folded grass blades.
    if (s >= 16) {
      const tufts = s >= 130 ? 14 : s >= 64 ? 9 : s >= 36 ? 6 : 3;
      for (let k = 0; k < tufts; k++) {
        const tx = ix + iw * (0.06 + hash01(x * 13 + k, y * 5 + 9) * 0.88);
        const ty = iy + iw * (0.08 + hash01(x * 3 + k * 7, y * 17 + 4) * 0.86);
        const h = iw * (0.035 + hash01(k + x, y + k) * 0.035);
        const wd = h * 0.62;
        const sway = Math.sin(now * 0.0014 + x * 1.3 + y * 1.7 + k) * h * 0.24;
        poly(ctx, [[tx - wd, ty], [tx + wd, ty], [tx + sway, ty - h]], k % 2 ? P.bladeA : P.bladeB);
        poly(ctx, [[tx, ty], [tx + wd, ty], [tx + sway, ty - h]], k % 3 === 0 ? P.bladeC : P.bladeD);
      }
    }

    // Seasonal wild flowers — the signature dots of a grassland tile.
    if (s >= 44) {
      const hasPlant = !!tile.plant;
      const flowers = s >= 140 ? (hasPlant ? 4 : 7) : s >= 80 ? (hasPlant ? 3 : 5) : hasPlant ? 1 : 3;
      for (let k = 0; k < flowers; k++) {
        const fx = ix + iw * (0.12 + hash01(x * 17 + k * 3, y * 7 + 1) * 0.76);
        const fy = iy + iw * (0.14 + hash01(x * 5 + k * 11, y * 13 + 6) * 0.72);
        const fr = iw * (s >= 130 ? 0.05 : 0.062) * (0.8 + hash01(k, x + y) * 0.4);
        const rot = hash01(k + 5, x * 3 + y) * TAU;
        for (let p = 0; p < 5; p++) {
          const a = rot + (p / 5) * TAU;
          const pxx = fx + Math.cos(a) * fr;
          const pyy = fy + Math.sin(a) * fr * 0.82;
          diamond(ctx, pxx, pyy, fr * 0.62, fr * 0.5, p % 2 ? P.flowerA : P.flowerB);
          diamond(ctx, pxx - fr * 0.12, pyy - fr * 0.12, fr * 0.26, fr * 0.22, P.flowerLight);
        }
        diamond(ctx, fx, fy, fr * 0.34, fr * 0.3, P.flowerCenter);
      }
    }

    // Tiny clover sprouts.
    if (s >= 56) {
      const sprouts = s >= 140 ? 4 : 3;
      for (let k = 0; k < sprouts; k++) {
        const sx = ix + iw * (0.14 + hash01(x * 23 + k, y * 3 + 8) * 0.72);
        const sy = iy + iw * (0.2 + hash01(x * 7 + k * 5, y * 19 + 2) * 0.62);
        const r = iw * 0.03 * (0.8 + hash01(k + 1, x * 2 + y) * 0.5);
        for (let p = 0; p < 4; p++) {
          const a = p * (Math.PI / 2) + 0.4;
          diamond(ctx, sx + Math.cos(a) * r * 0.8, sy + Math.sin(a) * r * 0.64, r * 0.6, r * 0.42, p % 2 ? P.cloverA : P.cloverB);
        }
        diamond(ctx, sx, sy, r * 0.28, r * 0.24, P.cloverCore);
      }
    }
  }

  // Water: translucent cool sheen + little puddle glints.
  if (water > 0.015) {
    ctx.fillStyle = `rgba(62, 142, 186, ${0.08 + 0.2 * water})`;
    ctx.fillRect(ix, iy, iw, iw);
    poly(ctx, [[ix, iy + iw * 0.55], [ix + iw * 0.45, iy + iw], [ix, iy + iw]], `rgba(26, 86, 128, ${0.1 + 0.22 * water})`);
    if (s >= 34) {
      const puddles = water > 0.55 ? 3 : 2;
      for (let k = 0; k < puddles; k++) {
        const qx = ix + iw * (0.2 + hash01(x + k * 3, y + 21) * 0.6);
        const qy = iy + iw * (0.2 + hash01(x + 11, y + k * 5) * 0.6);
        const qr = iw * (0.05 + hash01(k + 2, x + y) * 0.04);
        poly(
          ctx,
          [
            [qx, qy - qr * 0.5],
            [qx + qr, qy + qr * 0.08],
            [qx + qr * 0.25, qy + qr * 0.55],
            [qx - qr * 0.85, qy + qr * 0.14],
          ],
          `rgba(150, 218, 242, ${0.12 + water * 0.18})`,
        );
        poly(
          ctx,
          [
            [qx - qr * 0.46, qy - qr * 0.1],
            [qx + qr * 0.22, qy - qr * 0.18],
            [qx - qr * 0.08, qy + qr * 0.16],
          ],
          `rgba(240, 252, 255, ${0.1 + water * 0.2})`,
        );
      }
    }
  }
  ctx.restore();

  // Bevel: bright top/left edge, shaded bottom/right edge.
  ctx.strokeStyle = isSoil ? P.soilBevelLight : P.grassBevelLight;
  ctx.lineWidth = Math.max(0.7, Math.min(1.6, s * 0.018));
  ctx.beginPath();
  ctx.moveTo(x0 + 0.4, y0 + w - 0.4);
  ctx.lineTo(x0 + 0.4, y0 + 0.4);
  ctx.lineTo(x0 + w - 0.4, y0 + 0.4);
  ctx.stroke();
  ctx.strokeStyle = isSoil ? P.soilBevelDark : P.grassBevelDark;
  ctx.beginPath();
  ctx.moveTo(x0 + w - 0.4, y0 + 0.4);
  ctx.lineTo(x0 + w - 0.4, y0 + w - 0.4);
  ctx.lineTo(x0 + 0.4, y0 + w - 0.4);
  ctx.stroke();

  // Faceted water gauge along the top edge (4 diamonds).
  if (s >= 24) {
    const segW = Math.max(2.4, iw * 0.075);
    const segGap = segW * 0.42;
    const total = segW * 4 + segGap * 3;
    const startX = ix + (iw - total) / 2 + segW / 2;
    const my = iy + clamp(iw * 0.065, 4, 9);
    const ry = clamp(s * 0.018, 1.8, 3.2);
    const lit = Math.round(water * 4);
    if (lit > 0) {
      for (let k = 0; k < 4; k++) {
        const gx = startX + k * (segW + segGap);
        diamond(ctx, gx, my, segW / 2, ry, 'rgba(20, 30, 24, 0.42)');
        if (k < lit) {
          diamond(ctx, gx, my, segW / 2, ry, water > 0.6 ? 'rgba(142, 224, 248, 0.95)' : 'rgba(92, 184, 220, 0.9)');
          tri(ctx, [gx - segW * 0.28, my - ry * 0.2], [gx, my - ry * 0.62], [gx + segW * 0.22, my - ry * 0.1], 'rgba(234, 252, 255, 0.6)');
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Faceted plant art
// ---------------------------------------------------------------------------

interface PlantDraw {
  ctx: CanvasRenderingContext2D;
  s: number;
  plant: PlantState;
  prog: number;
  mature: boolean;
  seed: number;
  now: number;
  rich: boolean;
  detail: boolean;
  tiny: boolean;
}

function drawGrass(d: PlantDraw): void {
  const { ctx, s, prog, mature, seed, now, tiny, rich } = d;
  const g = 0.42 + 0.58 * (1 - Math.pow(1 - prog, 2));
  const count = tiny ? 5 : rich ? 26 : 15;
  const baseY = s * 0.42;
  if (!tiny) lowShadow(ctx, s * 0.035, baseY + s * 0.03, s * 0.3 * g, s * 0.078 * g, SHADOW);

  // Dense sheaf of tall golden straw stalks — wild grass turns into hay.
  const straw: [string, string][] = [
    ['#ffe7a3', '#c8922e'],
    ['#f5cf75', '#a86e1c'],
    ['#e8b34e', '#8f5a12'],
    ['#fbe09b', '#d2a03e'],
    ['#dba23f', '#7f4e10'],
  ];
  const young: [string, string][] = [
    ['#c6dc68', '#7c9a22'],
    ['#b3cf54', '#6d8a1c'],
    ['#d8e782', '#8aa62d'],
  ];
  const palette = prog < 0.52 ? young : straw;
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
    const jitter = hash01(i * 3 + 1, Math.floor(seed * 97) + 5) - 0.5;
    const bx = t * s * 0.3 + jitter * s * 0.12;
    const swaySeed = Math.sin(now * 0.0017 + i * 0.7 + seed * 12) * s * 0.022;
    const fan = (t * 0.1 + (hash01(i + 11, 3) - 0.5) * 0.2 + jitter * 0.42) * s;
    const h = s * (0.5 + 0.22 * (1 - Math.abs(t)) + (hash01(i + 21, 7) - 0.5) * 0.2) * (0.5 + 0.5 * g);
    const tipX = bx + fan + swaySeed;
    const tipY = baseY - h;
    const [light, dark] = palette[i % palette.length];
    if (tiny) {
      blade(ctx, bx, baseY, tipX, tipY, s * 0.032, light, dark, 0.36);
    } else {
      // Thin folded stalk.
      poly(
        ctx,
        [
          [bx - s * 0.016, baseY],
          [bx + s * 0.016, baseY],
          [tipX + s * 0.006, tipY],
          [tipX - s * 0.006, tipY],
        ],
        dark,
      );
      poly(
        ctx,
        [
          [bx - s * 0.013, baseY],
          [bx + s * 0.003, baseY],
          [tipX - s * 0.004, tipY],
        ],
        light,
      );
      // Plump golden ear at the tip once ripe.
      if (prog > 0.5 && (i % 2 === 0 || mature)) {
        const earL = s * (0.058 + 0.024 * hash01(i, 9)) * (0.45 + 0.55 * prog);
        gem(ctx, tipX, tipY + earL * 0.15, earL * 0.4, earL, '#ffe9a2', '#c78c27', s * 0.008 * (i % 2 ? 1 : -1));
        if (rich && i % 3 === 0) {
          gem(ctx, tipX + earL * 0.2, tipY + earL * 0.85, earL * 0.28, earL * 0.52, '#f7d277', '#ad741d');
        }
      }
    }
  }

  if (!tiny) {
    // Short base tuft + a couple of loose grains.
    const basePal = prog < 0.52 ? ['#7c9a22', '#4f6c12'] : ['#a06b1b', '#6b420c'];
    for (let k = 0; k < 3; k++) {
      const bx = (k - 1) * s * 0.13;
      blade(ctx, bx, baseY + s * 0.02, bx + (k - 1) * s * 0.1, baseY - s * 0.17 * g, s * 0.032, basePal[0], basePal[1], 0.4);
    }
    if (rich && mature) {
      diamond(ctx, s * 0.29, s * 0.24, s * 0.022, s * 0.032, '#ffe59a');
      diamond(ctx, -s * 0.26, s * 0.15, s * 0.018, s * 0.026, '#eec063');
    }
  }
}

function drawBush(d: PlantDraw): void {
  const { ctx, s, prog, mature, seed, now, tiny } = d;
  const g = 0.46 + 0.54 * (1 - Math.pow(1 - prog, 2));
  if (!tiny) lowShadow(ctx, 0, s * 0.34, s * 0.27 * g, s * 0.062 * g, SHADOW);

  ctx.save();
  ctx.translate(0, s * 0.32);
  ctx.scale(g, g);
  ctx.translate(0, -s * 0.32);
  ctx.translate(Math.sin(now * 0.0012 + seed * 9) * s * 0.006, 0);

  if (tiny) {
    poly(
      ctx,
      [[-s * 0.22, -s * 0.02], [-s * 0.14, -s * 0.22], [s * 0.02, -s * 0.36], [s * 0.17, -s * 0.2], [s * 0.22, 0], [0, s * 0.12]],
      '#8f9c22',
      '#4a530c',
      Math.max(0.6, s * 0.03),
    );
    poly(ctx, [[-s * 0.14, -s * 0.22], [s * 0.02, -s * 0.36], [0, -s * 0.12], [-s * 0.17, -s * 0.08]], '#c9d45a');
    diamond(ctx, s * 0.07, -s * 0.06, s * 0.05, s * 0.06, mature ? '#ffe180' : '#a660d6');
    return;
  }

  lowPolySphere(ctx, -s * 0.155, -s * 0.15, s * 0.185, s * 0.175, {
    rings: 4,
    segs: 6,
    rotY: seed * 4 + 0.4,
    palette: PAL.bush,
  });
  lowPolySphere(ctx, s * 0.155, -s * 0.13, s * 0.18, s * 0.17, {
    rings: 4,
    segs: 6,
    rotY: seed * 4 + 1.6,
    palette: PAL.bush,
  });
  lowPolySphere(ctx, 0, -s * 0.28, s * 0.215, s * 0.2, {
    rings: 4,
    segs: 7,
    rotY: seed * 4 + 2.8,
    palette: PAL.bush,
  });

  // Faceted berries.
  const berries: [number, number][] = [
    [-s * 0.12, -s * 0.08],
    [s * 0.1, -s * 0.16],
    [s * 0.17, -s * 0.02],
    [-s * 0.01, 0.0],
  ];
  for (const [bx, by] of berries) {
    gem(ctx, bx, by, s * 0.036, s * 0.042, '#e0bcff', '#7e3fb0', s * 0.012);
  }
  if (mature) gem(ctx, s * 0.02, -s * 0.36, s * 0.044, s * 0.05, '#fff0b0', '#f0b632', s * 0.016);
  ctx.restore();
}

function drawTree(d: PlantDraw): void {
  const { ctx, s, prog, mature, seed, now, tiny } = d;
  const g = 0.44 + 0.56 * (1 - Math.pow(1 - prog, 2));
  if (!tiny) lowShadow(ctx, 0, s * 0.36, s * 0.29 * g, s * 0.064 * g, SHADOW);

  ctx.save();
  ctx.translate(0, s * 0.35);
  ctx.scale(g, g);
  ctx.translate(0, -s * 0.35);

  if (tiny) {
    poly(ctx, [[-s * 0.05, s * 0.35], [-s * 0.03, -s * 0.04], [s * 0.03, -s * 0.04], [s * 0.05, s * 0.35]], '#8a5620');
    poly(ctx, [[-s * 0.26, -s * 0.08], [0, -s * 0.42], [s * 0.26, -s * 0.08], [0, s * 0.04]], '#98a322', '#4c5108', Math.max(0.6, s * 0.03));
    poly(ctx, [[-s * 0.26, -s * 0.08], [0, -s * 0.42], [0, -s * 0.08]], '#cbd65a');
    if (mature) diamond(ctx, s * 0.06, -s * 0.1, s * 0.05, s * 0.06, '#ffe17e');
    return;
  }

  // Faceted trunk: three flat faces.
  const tw = s * 0.078;
  const by = s * 0.35;
  const ty = -s * 0.06;
  poly(ctx, [[-tw, by], [-tw * 0.6, ty], [-tw * 0.12, ty], [-tw * 0.28, by]], '#5e3714');
  poly(ctx, [[-tw * 0.28, by], [-tw * 0.12, ty], [tw * 0.2, ty], [tw * 0.16, by]], '#a36a2c');
  poly(ctx, [[tw * 0.16, by], [tw * 0.2, ty], [tw * 0.6, ty], [tw, by]], '#45270d');

  const sway = Math.sin(now * 0.0011 + seed * 11) * s * 0.012;
  ctx.save();
  ctx.translate(sway, 0);

  lowPolySphere(ctx, -s * 0.16, -s * 0.08, s * 0.19, s * 0.175, {
    rings: 4,
    segs: 6,
    rotY: seed * 5 + 0.5,
    palette: PAL.tree,
  });
  lowPolySphere(ctx, s * 0.16, -s * 0.09, s * 0.19, s * 0.175, {
    rings: 4,
    segs: 6,
    rotY: seed * 5 + 1.9,
    palette: PAL.tree,
  });
  lowPolySphere(ctx, 0, -s * 0.16, s * 0.27, s * 0.225, {
    rings: 4,
    segs: 7,
    rotY: seed * 5 + 3.1,
    palette: PAL.tree,
  });
  lowPolySphere(ctx, 0, -s * 0.27, s * 0.215, s * 0.185, {
    rings: 4,
    segs: 7,
    rotY: seed * 5 + 4.4,
    palette: PAL.tree,
  });

  if (mature) {
    const fruits: [number, number][] = [
      [-s * 0.15, -s * 0.12],
      [s * 0.12, -s * 0.17],
      [s * 0.19, -s * 0.05],
      [-s * 0.01, -s * 0.29],
    ];
    for (const [fx, fy] of fruits) gem(ctx, fx, fy, s * 0.03, s * 0.036, '#ffe9a6', '#d7953a', s * 0.012);
  }
  ctx.restore();
  ctx.restore();
}

function drawCarrot(d: PlantDraw): void {
  const { ctx, s, prog, mature, seed, now, tiny, rich, detail: det } = d;
  const g = 0.44 + 0.56 * (1 - Math.pow(1 - prog, 2));
  if (!tiny) lowShadow(ctx, 0, s * 0.37, s * 0.2 * g, s * 0.05 * g, SHADOW);

  const sway = Math.sin(now * 0.0016 + seed * 10) * s * 0.02;
  const baseY = s * 0.2;

  // Angular fronds.
  const fronds: [number, number][] = [
    [-0.92, 0.25],
    [0.92, 0.25],
    [-0.42, 0.32],
    [0.42, 0.32],
    [0, 0.36],
  ];
  const list = tiny ? fronds.slice(0, 3) : fronds;
  for (let i = 0; i < list.length; i++) {
    const [ang, len] = list[i];
    const tilt = ang + Math.sin(now * 0.0014 + i + seed * 8) * 0.06;
    const l = s * len * g;
    const tipX = Math.sin(tilt) * l + sway * 0.6;
    const tipY = baseY - Math.cos(tilt) * l;
    // stem (thin folded blade)
    blade(ctx, 0, baseY, tipX, tipY, s * 0.022, '#6fb568', '#3e7f52', 0.5);
    if (!tiny) {
      // paired folded leaves along the frond
      for (let k = 0; k < 2; k++) {
        const t = 0.46 + k * 0.28;
        const lx = tipX * t;
        const ly = baseY + (tipY - baseY) * t;
        const side = k === 0 ? 1 : -1;
        const leafLen = s * (0.13 - k * 0.03) * (0.7 + 0.3 * g);
        const la = tilt + side * 1.02;
        blade(ctx, lx, ly, lx + Math.sin(la) * leafLen, ly - Math.cos(la) * leafLen, s * 0.03, '#a9e191', '#448d59', 0.5);
      }
    }
  }
  if (rich) blade(ctx, sway * 0.6, baseY - s * 0.25 * g, sway * 0.6 + s * 0.02, baseY - s * 0.39 * g, s * 0.035, '#b5e79c', '#4c9862', 0.5);

  // Faceted root poking out of the soil.
  const rootG = 0.58 + 0.42 * prog;
  const topY = s * 0.13;
  const botY = topY + s * 0.27 * rootG;
  const hw = s * 0.115 * rootG;
  poly(ctx, [[0, topY], [-hw, topY + s * 0.035], [0, botY]], '#ffc17d');
  poly(ctx, [[0, topY], [0, botY], [-hw * 0.34, topY + s * 0.03]], '#f09a52');
  poly(ctx, [[0, topY], [hw * 0.34, topY + s * 0.03], [0, botY]], '#e38542');
  poly(ctx, [[0, topY], [hw, topY + s * 0.04], [0, botY]], '#b55728');
  poly(ctx, [[0, topY], [-hw, topY + s * 0.035], [-hw * 0.5, topY + s * 0.055], [0, topY + s * 0.04]], '#ffd99c');
  if (!tiny) {
    poly(ctx, [[-hw * 0.35, topY + s * 0.07], [-hw * 0.12, topY + s * 0.11], [-hw * 0.28, topY + s * 0.125]], 'rgba(140, 60, 24, 0.45)');
    poly(ctx, [[hw * 0.42, topY + s * 0.09], [hw * 0.2, topY + s * 0.15], [hw * 0.12, topY + s * 0.11]], 'rgba(255, 226, 188, 0.4)');
  }
  if (det && mature) gem(ctx, s * 0.2, s * 0.24, s * 0.028, s * 0.04, '#ffe9a8', '#e0a144');
}

/** Ribbed golden pumpkin drawn around (cx, cy). */
function drawRibbedPumpkin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  ribs: number,
  palette: [string, string, string],
  rot: number,
  mega = false,
): void {
  const [dark, mid, light] = palette;
  const top = cy;
  const lightAngle = -2.35; // sunlight from the top-left
  const innerR = mega ? 0.05 : 0.08;

  // Outer silhouette (hides hairline gaps between ribs).
  ctx.beginPath();
  ctx.ellipse(cx, top, rx, ry, 0, 0, TAU);
  ctx.fillStyle = mixHex(dark, mid, 0.28);
  ctx.fill();

  const rim = mixHex(dark, '#7c4a10', 0.45);
  const crease = mixHex(dark, '#8a5210', 0.35);

  for (let i = 0; i < ribs; i++) {
    const a0 = rot + (i / ribs) * TAU;
    const a1 = rot + ((i + 1) / ribs) * TAU;
    const am = (a0 + a1) / 2;
    const lit = clamp(0.5 + 0.5 * Math.cos(am - lightAngle), 0, 1);
    const aMid0 = (a0 + am) / 2;
    const aMid1 = (am + a1) / 2;

    const at = (a: number, f: number): Point => [
      cx + Math.cos(a) * rx * f,
      top + Math.sin(a) * ry * f,
    ];
    const p0 = at(a0, 0.95);
    const p1 = at(aMid0, 1.02);
    const p2 = at(am, 1.045);
    const p3 = at(aMid1, 1.02);
    const p4 = at(a1, 0.95);
    const i0 = at(a0, innerR);
    const i1 = at(a1, innerR);
    const mIn = at(am, 0.3 + 0.24 * (mega ? 0.25 : 1));

    // Whole lobe, slightly darker toward the rim.
    const baseCol = mixHex(mixHex(dark, mid, 0.42 + 0.42 * lit), mid, 0.3 * lit);
    poly(ctx, [i0, p0, p1, p2, p3, p4, i1], baseCol);

    // Plump inner body, inset from the rim so a darker edge frames each lobe.
    const q = (a: number, f: number, inset: number): Point => [
      cx + Math.cos(a) * rx * f * inset,
      top + Math.sin(a) * ry * f * inset,
    ];
    const ribCol = mixHex(baseCol, light, 0.2 + 0.52 * lit);
    poly(
      ctx,
      [i0, q(a0, 0.95, 0.88), q(aMid0, 1.02, 0.9), q(am, 1.045, 0.9), q(aMid1, 1.02, 0.9), q(a1, 0.95, 0.88), i1],
      ribCol,
    );
    // Sunlit half of the lobe.
    const hiCol = mixHex(ribCol, light, 0.18 + 0.4 * lit);
    poly(ctx, [i0, q(a0, 0.95, 0.74), q(aMid0, 1.02, 0.8), q(am, 1.045, 0.82), mIn], hiCol);

    if (mega) {
      // Secondary ring of ribs for the giant pumpkins.
      const r1 = at(a0, 0.42);
      const r2 = at(aMid0, 0.52);
      const r3 = at(am, 0.56);
      const r4 = at(aMid1, 0.52);
      const r5 = at(a1, 0.42);
      poly(ctx, [r1, r2, r3, r4, r5], mixHex(ribCol, light, 0.1 + 0.3 * lit));
      ctx.strokeStyle = 'rgba(150, 86, 14, 0.3)';
      ctx.lineWidth = Math.max(0.8, rx * 0.008);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mIn[0], mIn[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.stroke();
    }

    // Deep crease between ribs.
    ctx.strokeStyle = crease;
    ctx.lineWidth = Math.max(0.75, rx * (mega ? 0.012 : 0.02));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(i0[0], i0[1]);
    ctx.lineTo(p0[0], p0[1]);
    ctx.stroke();
  }

  // Warm rim contour around the whole pumpkin.
  ctx.strokeStyle = rim;
  ctx.lineWidth = Math.max(0.9, rx * (mega ? 0.014 : 0.03));
  ctx.beginPath();
  ctx.ellipse(cx, top, rx * 0.985, ry * 0.985, 0, 0, TAU);
  ctx.stroke();

  // Soft rim shading on the shadow side.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, top, rx * 1.01, ry * 1.01, 0, 0, TAU);
  ctx.clip();
  const shade = ctx.createLinearGradient(cx - rx, top - ry, cx + rx, top + ry);
  shade.addColorStop(0, 'rgba(255, 246, 200, 0.2)');
  shade.addColorStop(0.5, 'rgba(255, 220, 120, 0)');
  shade.addColorStop(1, 'rgba(120, 62, 8, 0.3)');
  ctx.fillStyle = shade;
  ctx.fillRect(cx - rx * 1.1, top - ry * 1.1, rx * 2.2, ry * 2.2);
  ctx.restore();

  // Small dimpled crown + olive stem.
  const crownR = rx * (mega ? 0.07 : 0.13);
  ctx.beginPath();
  ctx.ellipse(cx, top + ry * 0.01, crownR, crownR * (ry / rx), 0, 0, TAU);
  ctx.fillStyle = mixHex(dark, mid, 0.4);
  ctx.fill();
  ctx.strokeStyle = crease;
  ctx.lineWidth = Math.max(0.7, rx * 0.012);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, top + ry * 0.01, crownR * 0.5, crownR * 0.5 * (ry / rx), 0, 0, TAU);
  ctx.fillStyle = mixHex(dark, '#6a3a0b', 0.4);
  ctx.fill();
  const stemW = rx * (mega ? 0.08 : 0.11);
  const stemH = ry * (mega ? 0.26 : 0.32);
  poly(
    ctx,
    [
      [cx - stemW, top + ry * 0.01],
      [cx + stemW * 0.6, top],
      [cx + stemW * 0.55 + stemH * 0.45, top - stemH * 0.9],
      [cx - stemW * 0.35 + stemH * 0.45, top - stemH * 0.82],
    ],
    '#7f8d2b',
  );
  poly(
    ctx,
    [
      [cx + stemW * 0.15, top - ry * 0.005],
      [cx + stemW * 0.6, top],
      [cx + stemW * 0.55 + stemH * 0.45, top - stemH * 0.9],
      [cx + stemW * 0.2 + stemH * 0.45, top - stemH * 0.84],
    ],
    '#4d5a14',
  );
}

function drawPumpkin(d: PlantDraw): void {
  const { ctx, s, prog, mature, seed, now, tiny } = d;
  const g = 0.46 + 0.54 * (1 - Math.pow(1 - prog, 2));
  const breathe = 1 + Math.sin(now * 0.0018 + seed * 8) * 0.012 * (mature ? 1 : 0.3);
  if (!tiny) lowShadow(ctx, s * 0.02, s * 0.36, s * 0.31 * g, s * 0.072 * g, SHADOW);

  ctx.save();
  ctx.translate(0, s * 0.36);
  ctx.scale(g * breathe, g * breathe);
  ctx.translate(0, -s * 0.36);
  const ripe = prog >= 0.6;
  const colors = ripe ? PAL.pumpkin : pal('#9a8a1a', '#d4bf2c', '#f5e569');
  drawRibbedPumpkin(ctx, 0, s * 0.07, s * 0.37, s * 0.32, tiny ? 9 : 12, colors, seed * 2.1, false);
  ctx.restore();
}

function drawDeadPumpkin(d: PlantDraw): void {
  const { ctx, s, tiny, detail: det } = d;
  if (tiny) {
    poly(ctx, [[-s * 0.28, s * 0.24], [-s * 0.16, s * 0.06], [s * 0.05, s * 0.1], [s * 0.28, s * 0.24], [0, s * 0.3]], '#6b6250', '#3a3428', Math.max(0.5, s * 0.03));
    poly(ctx, [[-s * 0.16, s * 0.06], [s * 0.05, s * 0.1], [s * 0.02, s * 0.24], [-s * 0.26, s * 0.24]], '#80765f');
    return;
  }
  lowShadow(ctx, 0, s * 0.34, s * 0.28, s * 0.066, SHADOW);

  // Wilted angular stem.
  poly(ctx, [[-s * 0.02, s * 0.06], [s * 0.03, s * 0.04], [s * 0.1, -s * 0.08], [s * 0.07, -s * 0.09]], '#575a3c');
  poly(ctx, [[s * 0.03, s * 0.04], [s * 0.1, -s * 0.08], [s * 0.12, -s * 0.05], [s * 0.055, s * 0.045]], '#3b3d29');

  // Collapsed faceted husk.
  poly(ctx, [[-s * 0.3, s * 0.3], [-s * 0.25, s * 0.14], [-s * 0.09, s * 0.11], [-s * 0.03, s * 0.3]], '#5c5444', '#2a251c', Math.max(0.8, s * 0.018));
  poly(ctx, [[-s * 0.09, s * 0.11], [-s * 0.02, s * 0.04], [s * 0.13, s * 0.07], [s * 0.16, s * 0.2], [-s * 0.03, s * 0.3]], '#7a7059', '#2a251c', Math.max(0.8, s * 0.018));
  poly(ctx, [[s * 0.13, s * 0.07], [s * 0.25, s * 0.13], [s * 0.3, s * 0.3], [s * 0.16, s * 0.2]], '#574f40');
  poly(ctx, [[-s * 0.25, s * 0.14], [-s * 0.09, s * 0.11], [-s * 0.14, s * 0.2]], '#6e6552');
  poly(ctx, [[-s * 0.02, s * 0.04], [s * 0.13, s * 0.07], [s * 0.05, s * 0.12]], '#8c8067');
  // Cracks.
  ctx.strokeStyle = 'rgba(28, 24, 17, 0.75)';
  ctx.lineWidth = Math.max(1, s * 0.016);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-s * 0.12, s * 0.2);
  ctx.lineTo(-s * 0.06, s * 0.25);
  ctx.lineTo(-s * 0.1, s * 0.3);
  ctx.moveTo(s * 0.1, s * 0.15);
  ctx.lineTo(s * 0.06, s * 0.21);
  ctx.lineTo(s * 0.13, s * 0.26);
  ctx.stroke();
  if (det) {
    gem(ctx, -s * 0.17, s * 0.21, s * 0.03, s * 0.038, '#9ba56c', '#5a6340');
    gem(ctx, s * 0.21, s * 0.23, s * 0.024, s * 0.03, '#9ba56c', '#5a6340');
  }
}

function drawSunflower(d: PlantDraw): void {
  const { ctx, s, plant, prog, mature, seed, now, tiny, rich } = d;
  const g = 0.44 + 0.56 * (1 - Math.pow(1 - prog, 2));
  if (!tiny) lowShadow(ctx, 0, s * 0.37, s * 0.21 * g, s * 0.052 * g, SHADOW);

  ctx.save();
  ctx.translate(0, s * 0.36);
  ctx.scale(g, g);
  ctx.translate(0, -s * 0.36);

  const baseY = s * 0.36;
  const sway = Math.sin(now * 0.0014 + seed * 7) * s * 0.028;
  const headY = -s * 0.235;

  if (tiny) {
    poly(ctx, [[-s * 0.035, baseY], [-s * 0.025, headY], [s * 0.03, headY], [s * 0.035, baseY]], '#4f9557');
    const petals = 8;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * TAU + 0.2;
      const bx = Math.cos(a) * s * 0.1;
      const by = headY + Math.sin(a) * s * 0.1;
      const tx = Math.cos(a) * s * 0.24;
      const ty = headY + Math.sin(a) * s * 0.24;
      const nx = -Math.sin(a) * s * 0.065;
      const ny = Math.cos(a) * s * 0.065;
      poly(ctx, [[bx + nx, by + ny], [tx, ty], [bx - nx, by - ny]], i % 2 ? '#f6bd44' : '#ffd76a');
    }
    poly(ctx, [[0, headY - s * 0.1], [s * 0.09, headY], [0, headY + s * 0.1], [-s * 0.09, headY]], '#4d2e1a');
    return;
  }

  // Two-tone faceted stem.
  const stemW = s * 0.034;
  poly(ctx, [[-stemW, baseY], [sway - stemW * 0.6, headY + s * 0.05], [sway, headY + s * 0.05], [0, baseY]], '#5aa25f');
  poly(ctx, [[0, baseY], [sway, headY + s * 0.05], [sway + stemW * 0.6, headY + s * 0.05], [stemW, baseY]], '#39774b');

  // Two folded leaves.
  const leafSway = sway * 0.4;
  blade(ctx, -s * 0.01 + leafSway, s * 0.08, -s * 0.3 + leafSway, s * 0.01, s * 0.072, '#8fd283', '#3f8453', 0.46);
  blade(ctx, s * 0.01 + leafSway, -s * 0.05, s * 0.3 + leafSway, -s * 0.13, s * 0.068, '#7cc578', '#377a4c', 0.46);

  const hx = sway;
  const hy = headY;
  const petals = Math.round(clamp(plant.variant || 10, 7, 15));
  const half = Math.min(0.2, (Math.PI / petals) * 0.86);

  // Mature bloom gets a faceted halo of faint light.
  if (rich && mature) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.2;
      const r0 = s * 0.2;
      const r1 = s * 0.31;
      tri(
        ctx,
        [hx + Math.cos(a - 0.2) * r0, hy + Math.sin(a - 0.2) * r0],
        [hx + Math.cos(a) * r1, hy + Math.sin(a) * r1],
        [hx + Math.cos(a + 0.2) * r0, hy + Math.sin(a + 0.2) * r0],
        'rgba(255, 218, 128, 0.075)',
      );
    }
  }

  const drawRing = (count: number, r0: number, r1: number, offset: number, lightC: string, darkC: string, fold: number) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + offset - Math.PI / 2;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const px = -dy;
      const py = dx;
      const rMonth = r0 + (r1 - r0) * 0.56;
      const pw = r1 * Math.sin(half) * fold;
      const bx = hx + dx * r0;
      const by = hy + dy * r0;
      const tx = hx + dx * r1;
      const ty = hy + dy * r1;
      const lx = hx + dx * rMonth + px * pw;
      const ly = hy + dy * rMonth + py * pw;
      const rx = hx + dx * rMonth - px * pw;
      const ry = hy + dy * rMonth - py * pw;
      poly(ctx, [[bx, by], [lx, ly], [tx, ty]], i % 2 ? lightC : mixHex(lightC, '#ffffff', 0.18));
      poly(ctx, [[bx, by], [tx, ty], [rx, ry]], darkC);
      if (rich) {
        tri(ctx, [bx, by], [lx, ly], [hx + dx * (r0 + (r1 - r0) * 0.5), hy + dy * (r0 + (r1 - r0) * 0.5)], 'rgba(255, 246, 210, 0.16)');
      }
    }
  };

  drawRing(petals, s * 0.1, s * 0.215, 0, '#ffe27d', '#e9a331', 0.95);
  drawRing(petals, s * 0.085, s * 0.165, Math.PI / petals, '#ffd464', '#cb8824', 0.8);

  // Faceted seed disc.
  lowPolySphere(ctx, hx, hy, s * 0.105, s * 0.098, {
    rings: 2,
    segs: plant.variant ? 8 : 7,
    rotY: seed * 3 + 0.4,
    palette: PAL.sunDisc,
    edge: 'rgba(24, 12, 6, 0.55)',
  });

  ctx.restore();
}

function drawCactusLimb(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  hw: number,
  h: number,
  palette: [string, string, string],
  edgeWidth: number,
): void {
  const cap = hw * 0.55;
  const topY = baseY - h;
  const rim = topY + cap * 2;
  const edge = 'rgba(10, 44, 35, 0.55)';
  const [dark, mid, light] = palette;

  // Front faces (left shadow, centre lit, right deep shadow).
  poly(ctx, [[x - hw, topY + cap], [x - hw, baseY], [x - hw * 0.35, baseY], [x - hw * 0.35, rim]], dark);
  poly(ctx, [[x - hw * 0.35, rim], [x - hw * 0.35, baseY], [x + hw * 0.2, baseY], [x + hw * 0.2, rim]], mid);
  poly(ctx, [[x + hw * 0.2, rim], [x + hw * 0.2, baseY], [x + hw, baseY], [x + hw, topY + cap]], dark);
  poly(ctx, [[x - hw * 0.35, rim], [x - hw * 0.35, baseY], [x - hw * 0.02, baseY], [x - hw * 0.02, rim]], light, undefined, 0);

  // Top cap hexagon with a lit ridge.
  poly(
    ctx,
    [
      [x - hw * 0.35, topY],
      [x + hw * 0.2, topY],
      [x + hw, topY + cap],
      [x + hw * 0.2, rim],
      [x - hw * 0.35, rim],
      [x - hw, topY + cap],
    ],
    light,
    edge,
    edgeWidth,
  );
  poly(ctx, [[x - hw * 0.35, topY], [x + hw * 0.2, topY], [x - hw * 0.05, topY + cap]], mid);
  poly(ctx, [[x + hw * 0.2, topY], [x + hw, topY + cap], [x - hw * 0.05, topY + cap]], mixHex(mid, light, 0.55));
  poly(ctx, [[x - hw * 0.35, topY], [x - hw, topY + cap], [x - hw * 0.05, topY + cap]], mixHex(mid, dark, 0.35));
}

function drawCactus(d: PlantDraw): void {
  const { ctx, s, plant, prog, mature, seed, tiny, detail: det, now } = d;
  const size = Math.round(clamp(plant.variant || 1, 1, 10));
  const g = 0.45 + 0.55 * (1 - Math.pow(1 - prog, 2));
  const sf = 0.42 + 0.58 * ((size - 1) / 9);
  const baseY = s * 0.355;
  if (!tiny) lowShadow(ctx, 0, baseY, s * 0.25 * sf, s * 0.058, SHADOW);

  if (tiny) {
    const h = s * (0.36 + 0.32 * sf) * g;
    const hw = s * (0.1 + 0.04 * sf);
    poly(ctx, [[-hw, baseY], [-hw, baseY - h], [0, baseY - h - hw * 0.6], [hw, baseY - h], [hw, baseY]], '#3a9878', '#144636', Math.max(0.5, s * 0.03));
    poly(ctx, [[-hw, baseY], [-hw, baseY - h], [0, baseY - h - hw * 0.6], [0, baseY]], '#74cfa9');
    poly(ctx, [[0, baseY], [0, baseY - h - hw * 0.6], [hw, baseY - h], [hw, baseY]], '#287563');
    if (mature) diamond(ctx, 0, baseY - h - hw * 0.4, hw * 0.55, hw * 0.55, '#ffc1b8');
    return;
  }

  ctx.save();
  ctx.translate(0, baseY);
  ctx.scale(g, g);
  ctx.translate(0, -baseY);
  // Gentle faceted sway: rotate around the base.
  ctx.translate(0, baseY);
  ctx.rotate(Math.sin(now * 0.0009 + seed * 8) * 0.012);
  ctx.translate(0, -baseY);

  const bodyH = s * (0.34 + 0.35 * sf);
  const hw = s * (0.085 + 0.04 * sf) * (0.74 + 0.26 * g);
  const edgeW = Math.max(0.8, Math.min(1.6, s * 0.014));

  // Arms behind the trunk.
  if (size >= 4) {
    const aw = hw * 0.58;
    const ax = -hw - aw - s * 0.018;
    const abase = baseY - bodyH * 0.36;
    const ah = bodyH * 0.42;
    // connector elbow
    poly(ctx, [[-hw * 0.7, abase], [-hw * 0.7, abase - aw * 0.9], [ax, abase - aw * 0.9], [ax, abase]], '#1c5848');
    poly(ctx, [[-hw * 0.7, abase - aw * 0.9], [ax, abase - aw * 0.9], [ax - aw * 0.3, abase - aw * 1.7], [-hw * 0.7, abase - aw * 1.7]], '#3f9b80');
    drawCactusLimb(ctx, ax, abase, aw, ah, PAL.cactus, edgeW);
  }
  if (size >= 7) {
    const aw = hw * 0.56;
    const ax = hw + aw + s * 0.018;
    const abase = baseY - bodyH * 0.28;
    const ah = bodyH * 0.36;
    poly(ctx, [[hw * 0.7, abase], [hw * 0.7, abase - aw * 0.9], [ax, abase - aw * 0.9], [ax, abase]], '#1c5848');
    poly(ctx, [[hw * 0.7, abase - aw * 0.9], [ax, abase - aw * 0.9], [ax - aw * 0.3, abase - aw * 1.7], [hw * 0.7, abase - aw * 1.7]], '#3f9b80');
    drawCactusLimb(ctx, ax, abase, aw, ah, PAL.cactus, edgeW);
  }
  if (size >= 10) {
    const aw = hw * 0.46;
    const ax = -hw - aw - s * 0.04;
    const abase = baseY - bodyH * 0.66;
    const ah = bodyH * 0.3;
    poly(ctx, [[-hw * 0.6, abase], [-hw * 0.6, abase - aw * 0.9], [ax, abase - aw * 0.9], [ax, abase]], '#215e4d');
    drawCactusLimb(ctx, ax, abase, aw, ah, PAL.cactus, edgeW);
  }

  // Main column.
  drawCactusLimb(ctx, 0, baseY, hw, bodyH, PAL.cactus, edgeW);

  // Rib highlights and little cream spines.
  const topY = baseY - bodyH;
  const rim = topY + hw * 0.55 * 2;
  ctx.strokeStyle = 'rgba(12, 58, 46, 0.35)';
  ctx.lineWidth = Math.max(0.8, hw * 0.14);
  ctx.beginPath();
  ctx.moveTo(-hw * 0.35, rim + hw * 0.3);
  ctx.lineTo(-hw * 0.35, baseY - hw * 0.25);
  ctx.moveTo(hw * 0.2, rim + hw * 0.3);
  ctx.lineTo(hw * 0.2, baseY - hw * 0.25);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(196, 240, 218, 0.36)';
  ctx.lineWidth = Math.max(0.7, hw * 0.1);
  ctx.beginPath();
  ctx.moveTo(-hw * 0.08, rim + hw * 0.4);
  ctx.lineTo(-hw * 0.08, baseY - hw * 0.35);
  ctx.stroke();
  const spines = s >= 70 ? 6 : 4;
  for (let i = 0; i < spines; i++) {
    const sy = rim + (baseY - rim) * ((i + 0.7) / (spines + 0.4));
    const side = i % 2 ? 1 : -1;
    const sx = side < 0 ? -hw : hw;
    poly(ctx, [[sx, sy], [sx + side * s * 0.022, sy - s * 0.012], [sx, sy - s * 0.004]], 'rgba(246, 236, 198, 0.72)');
  }

  if (mature) {
    // Five-petal faceted blossom.
    const bx = 0;
    const by = topY + hw * 0.1;
    const pr = Math.max(s * 0.045, hw * 0.62);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - Math.PI / 2 + 0.2;
      const px = bx + Math.cos(a) * pr;
      const py = by + Math.sin(a) * pr * 0.8;
      poly(
        ctx,
        [
          [bx + Math.cos(a - 0.55) * pr * 0.3, by + Math.sin(a - 0.55) * pr * 0.24],
          [px, py],
          [bx + Math.cos(a + 0.55) * pr * 0.3, by + Math.sin(a + 0.55) * pr * 0.24],
        ],
        i % 2 ? '#ffb3b6' : '#ffd0c4',
        'rgba(150, 62, 76, 0.35)',
        Math.max(0.5, s * 0.008),
      );
    }
    gem(ctx, bx, by, pr * 0.3, pr * 0.26, '#ffe391', '#d99a3c');
  }

  // Size badge keeps the board readable at high density.
  if (det) {
    const fs = clamp(s * 0.11, 8, 12.5);
    const chip = fs * 1.7;
    const cx = s * 0.5 - chip * 0.5 - s * 0.04;
    const cy = s * 0.5 - chip * 0.5 - s * 0.04;
    ctx.save();
    // Undo the sway transform so the badge stays upright inside the tile.
    ctx.setTransform(ctx.getTransform().a, 0, 0, ctx.getTransform().d, ctx.getTransform().e, ctx.getTransform().f);
    chamferPath(ctx, cx - chip / 2, cy - chip / 2, chip, chip, chip * 0.24);
    ctx.fillStyle = 'rgba(6, 18, 13, 0.8)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(190, 232, 210, 0.26)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = '#e9f0e2';
    ctx.font = `700 ${fs}px "JetBrains Mono Variable", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(size), cx, cy + 0.5);
    ctx.restore();
  }
  ctx.restore();
}

function drawHedge(d: PlantDraw): void {
  const { ctx, s, seed, tiny, now } = d;
  if (tiny) {
    diamond(ctx, 0, -s * 0.08, s * 0.4, s * 0.34, '#7a8a22', '#3c4708', Math.max(0.5, s * 0.03));
    poly(ctx, [[0, s * 0.08], [s * 0.4, -s * 0.08], [s * 0.4, s * 0.22], [0, s * 0.38]], '#4c5810');
    poly(ctx, [[0, s * 0.08], [0, s * 0.38], [-s * 0.4, s * 0.22], [-s * 0.4, -s * 0.08]], '#343f08');
    return;
  }
  const inset = Math.min(2.4, s * 0.025);
  const T: Point = [0, -s * 0.39 + inset];
  const R: Point = [s * 0.39 - inset, -s * 0.1];
  const B: Point = [0, s * 0.16];
  const L: Point = [-s * 0.39 + inset, -s * 0.1];
  const drop = s * 0.24;
  const edge = 'rgba(34, 34, 8, 0.6)';
  const lw = Math.max(0.7, s * 0.016);
  const learn = Math.sin(now * 0.001 + seed * 7) * s * 0.006;

  // Contact shadow.
  lowShadow(ctx, s * 0.02, B[1] + drop + s * 0.01, s * 0.34, s * 0.07, 'rgba(46, 24, 6, 0.36)');

  // Left face.
  poly(ctx, [L, B, [B[0], B[1] + drop], [L[0], L[1] + drop]], '#667a1c', edge, lw);
  poly(ctx, [L, B, [B[0], B[1] + drop * 0.45]], '#82962a');
  poly(ctx, [B, [B[0], B[1] + drop], [L[0], L[1] + drop]], '#4a5a12');
  // Right face.
  poly(ctx, [B, R, [R[0], R[1] + drop], [B[0], B[1] + drop]], '#37450c', edge, lw);
  poly(ctx, [B, R, [B[0], B[1] + drop * 0.5]], '#52651a');
  // Top face split into two tones + leafy facets.
  poly(ctx, [T, R, B, L], '#8a9c2e', edge, lw);
  poly(ctx, [T, R, B], '#a8b840');
  poly(ctx, [T, B, L], '#6f8324');
  poly(ctx, [[-s * 0.08 + learn, -s * 0.15], [s * 0.06 + learn, -s * 0.19], [s * 0.12 + learn, -s * 0.09], [s * 0.0 + learn, -s * 0.06]], '#c3d058');
  poly(ctx, [[-s * 0.19 + learn, -s * 0.05], [-s * 0.08 + learn, -s * 0.11], [-s * 0.03 + learn, -s * 0.02], [-s * 0.14 + learn, s * 0.04]], '#9cae38');
  poly(ctx, [[s * 0.05 + learn, s * 0.02], [s * 0.17 + learn, -s * 0.02], [s * 0.21 + learn, s * 0.05], [s * 0.09 + learn, s * 0.1]], '#627520');
  // Leafy facets on the left face.
  poly(ctx, [[L[0] + s * 0.04, L[1] + s * 0.07], [B[0] - s * 0.07, B[1] + s * 0.03], [B[0] - s * 0.1, B[1] + s * 0.12], [L[0] + s * 0.03, L[1] + s * 0.16]], '#8fa230');
  poly(ctx, [[L[0] + s * 0.05, L[1] + s * 0.19], [B[0] - s * 0.12, B[1] + s * 0.16], [B[0] - s * 0.16, B[1] + drop * 0.9], [L[0] + s * 0.06, L[1] + drop * 0.86]], '#4b5b14');
}

function drawTreasure(d: PlantDraw): void {
  const { ctx, s, now, tiny, detail: det } = d;
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.003);
  if (tiny) {
    gem(ctx, 0, 0, s * 0.32, s * 0.32, '#ffe391', '#b97a2a');
    return;
  }

  const glow = ctx.createRadialGradient(0, s * 0.04, s * 0.02, 0, s * 0.04, s * 0.5);
  glow.addColorStop(0, `rgba(255, 207, 110, ${0.22 + pulse * 0.1})`);
  glow.addColorStop(1, 'rgba(255, 200, 100, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, s * 0.04, s * 0.5, 0, TAU);
  ctx.fill();
  lowShadow(ctx, 0, s * 0.37, s * 0.33, s * 0.075, SHADOW);

  const up = (p: Point, h: number): Point => [p[0], p[1] - h];
  const B: Point = [0, s * 0.36];
  const R: Point = [s * 0.3, s * 0.21];
  const L: Point = [-s * 0.3, s * 0.21];
  const K: Point = [0, s * 0.06];
  const h1 = s * 0.19;
  const h2 = s * 0.075;
  const B1 = up(B, h1);
  const R1 = up(R, h1);
  const L1 = up(L, h1);
  const K1 = up(K, h1);
  const B2 = up(B1, h2);
  const R2 = up(R1, h2);
  const L2 = up(L1, h2);
  const K2 = up(K1, h2);
  const edge = 'rgba(42, 22, 10, 0.6)';
  const lw = Math.max(0.7, s * 0.013);
  const U: Point = [R[0] - B[0], R[1] - B[1]];
  const V: Point = [L[0] - B[0], L[1] - B[1]];

  // Base box.
  poly(ctx, [L, B, B1, L1], '#9b5a2e', edge, lw);
  poly(ctx, [B, R, R1, B1], '#6f3e1e', edge, lw);
  poly(ctx, [L, B, B1], 'rgba(255, 196, 128, 0.10)');
  poly(ctx, [B, R, B1], 'rgba(28, 11, 4, 0.18)');

  // Lid slab.
  poly(ctx, [L1, B1, B2, L2], '#b16c38', edge, lw);
  poly(ctx, [B1, R1, R2, B2], '#834b26', edge, lw);
  poly(ctx, [L2, K2, R2, B2], '#d08a48', edge, lw);
  poly(ctx, [L2, K2, B2], '#e6a660');
  poly(ctx, [K2, R2, B2], '#ba7740');

  // Gold bands wrapping faces and continuing across the lid.
  const at = (a: Point, b: Point, t: number): Point => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  const sideBand = (a: Point, b: Point, t0: number, t1: number, fill: string, topFill: string, shift: Point) => {
    const p0 = at(a, b, t0);
    const p1 = at(a, b, t1);
    // base face strip
    poly(ctx, [up(p0, 0), up(p1, 0), up(p1, h1), up(p0, h1)], fill);
    // lid face strip
    poly(ctx, [up(p0, h1), up(p1, h1), up(p1, h1 + h2), up(p0, h1 + h2)], fill);
    // lid top strip
    const q0 = up(p0, h1 + h2);
    const q1 = up(p1, h1 + h2);
    poly(ctx, [q0, q1, [q1[0] + shift[0], q1[1] + shift[1]], [q0[0] + shift[0], q0[1] + shift[1]]], topFill);
  };
  sideBand(L, B, 0.13, 0.25, '#efbc5b', '#ffdc8c', U);
  sideBand(L, B, 0.155, 0.19, '#ffe8a6', '#fff3c8', U);
  sideBand(B, R, 0.12, 0.24, '#d7a043', '#f1c369', V);
  sideBand(B, R, 0.145, 0.18, '#f5cb74', '#ffe39a', V);

  // Front rim trim on the lid.
  const trim = (a: Point, b: Point, fill: string) => {
    const p = at(a, b, 0.0);
    poly(ctx, [up(p, 0), up(at(a, b, 1), 0), up(at(a, b, 1), s * 0.022), up(p, s * 0.022)], fill);
  };
  trim(L1, B1, '#f3c76d');
  trim(B1, R1, '#d09a44');

  // Faceted lock plate.
  gem(ctx, 0, B1[1] - h2 * 0.25, s * 0.056, s * 0.07, '#fff0ae', '#b97c25');
  poly(ctx, [[0, B1[1] - h2 * 0.25 - s * 0.022], [-s * 0.014, B1[1] - h2 * 0.25 + s * 0.026], [s * 0.014, B1[1] - h2 * 0.25 + s * 0.026]], '#59390f');

  if (det) {
    const sparks: [number, number, number][] = [
      [-0.29, -0.22, 0.0],
      [0.28, -0.14, 1.7],
      [0.2, 0.27, 3.1],
      [-0.24, 0.18, 4.4],
    ];
    for (const [sx, sy, phase] of sparks) {
      const tw = 0.45 + 0.55 * Math.sin(now * 0.004 + phase);
      sparkle(ctx, sx * s, sy * s, s * (0.03 + 0.028 * tw), `rgba(255, 233, 170, ${0.35 + tw * 0.55})`, phase);
    }
  }
}

function drawMatureSparkle(ctx: CanvasRenderingContext2D, s: number, seed: number, now: number): void {
  const tw = 0.5 + 0.5 * Math.sin(now * 0.0036 + seed * 11);
  sparkle(ctx, s * 0.29, -s * 0.31, s * (0.038 + 0.024 * tw), `rgba(255, 228, 166, ${0.5 + tw * 0.45})`, 0.2);
}

function drawPlant(ctx: CanvasRenderingContext2D, d: PlantDraw): void {
  const { plant, tiny } = d;
  const harvestable = !['hedge', 'treasure', 'dead_pumpkin'].includes(plant.kind);
  if (d.mature && harvestable && !tiny) {
    drawMatureSparkle(ctx, d.s, d.seed, d.now);
  }
  switch (plant.kind) {
    case 'grass':
      drawGrass(d);
      break;
    case 'bush':
      drawBush(d);
      break;
    case 'tree':
      drawTree(d);
      break;
    case 'carrot':
      drawCarrot(d);
      break;
    case 'pumpkin':
      drawPumpkin(d);
      break;
    case 'dead_pumpkin':
      drawDeadPumpkin(d);
      break;
    case 'sunflower':
      drawSunflower(d);
      break;
    case 'cactus':
      drawCactus(d);
      break;
    case 'hedge':
      drawHedge(d);
      break;
    case 'treasure':
      drawTreasure(d);
      break;
    default:
      drawGrass(d);
  }
}

function tileEffectiveProgress(plant: PlantState, tileIndex: number, input: SceneInput): {
  prog: number;
  mature: boolean;
} {
  if (plant.kind === 'dead_pumpkin') return { prog: 1, mature: true };
  if (plant.kind === 'hedge' || plant.kind === 'treasure') {
    return { prog: 1, mature: true };
  }
  let growth = plant.growth;
  if (input.patchTime && input.patchTime[tileIndex] != null && plant.rate > 0) {
    const dt = Math.max(0, input.simTime - input.patchTime[tileIndex]);
    growth = Math.min(plant.needed, growth + plant.rate * dt);
  }
  const mature = growth + 1e-9 >= plant.needed;
  const prog = plant.needed > 0 ? clamp(growth / plant.needed, 0, 1) : 0;
  return { prog, mature };
}

// ---------------------------------------------------------------------------
// Blender-baked plant sprites (Canvas 2D blits, with vector fallback)
// ---------------------------------------------------------------------------

const PLANT_DEST_SCALE = 1.08;
/** Tile fraction (from top) where the baked crop's ground anchor sits. */
const PLANT_BASE_Y = 0.58;
// Plant-cell UV rectangle covered by cached plant canvases: the 1x1 crop cell
// plus the projected ground shadow on the right and the sparkle margin above.
const PLANT_UV_U0 = -0.1;
const PLANT_UV_U1 = 1.4;
const PLANT_UV_V0 = -0.12;
const PLANT_UV_V1 = 1.03;
const NON_HARVEST = new Set(['hedge', 'treasure', 'dead_pumpkin']);
const LIVE_FX = new Set(['treasure', 'dead_pumpkin']);

interface PlantArtLayout {
  ds: number;
  ax: number;
  ay: number;
  left: number;
  top: number;
  x0: number;
  y0: number;
  cw: number;
  ch: number;
  plantLX: number;
  plantLY: number;
  sparkLX: number;
  sparkLY: number;
}

function plantArtLayout(px: number, py: number, cell: number): PlantArtLayout {
  const ds = cell * PLANT_DEST_SCALE;
  const ax = px + cell * 0.5;
  const ay = py + cell * PLANT_BASE_Y;
  const anchor = SPRITE_META.plant.anchor;
  const left = ax - anchor[0] * ds;
  const top = ay - anchor[1] * ds;
  const cw = (PLANT_UV_U1 - PLANT_UV_U0) * ds;
  const ch = (PLANT_UV_V1 - PLANT_UV_V0) * ds;
  const x0 = left + PLANT_UV_U0 * ds;
  const y0 = top + PLANT_UV_V0 * ds;
  return {
    ds,
    ax,
    ay,
    left,
    top,
    x0,
    y0,
    cw,
    ch,
    plantLX: -PLANT_UV_U0 * ds,
    plantLY: -PLANT_UV_V0 * ds,
    sparkLX: px + cell * 0.79 - x0,
    sparkLY: py + cell * 0.19 - y0,
  };
}

function drawSparkleAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cell: number,
  seed: number,
  now: number,
): void {
  const tw = 0.5 + 0.5 * Math.sin(now * 0.0036 + seed * 11);
  sparkle(ctx, x, y, cell * (0.038 + 0.024 * tw), `rgba(255, 228, 166, ${0.5 + tw * 0.45})`, 0.2);
}

/** Animated glints drawn on top of the baked treasure and husk. */
function drawSpecialFx(
  ctx: CanvasRenderingContext2D,
  kind: string,
  px: number,
  py: number,
  cell: number,
  now: number,
  detail: boolean,
): void {
  if (!detail) return;
  if (kind === 'treasure') {
    const sparks: [number, number, number][] = [
      [-0.29, -0.22, 0.0],
      [0.28, -0.14, 1.7],
      [0.2, 0.27, 3.1],
      [-0.24, 0.18, 4.4],
    ];
    for (const [sx, sy, phase] of sparks) {
      const tw = 0.45 + 0.55 * Math.sin(now * 0.004 + phase);
      sparkle(
        ctx,
        px + (0.5 + sx) * cell,
        py + (0.45 + sy) * cell,
        cell * (0.03 + 0.028 * tw),
        `rgba(255, 233, 170, ${0.35 + tw * 0.55})`,
        phase,
      );
    }
  } else if (kind === 'dead_pumpkin') {
    const t = now * 0.001;
    for (let k = 0; k < 2; k++) {
      const fx = px + cell * (0.5 + (k === 0 ? 0.2 : -0.22)) + Math.cos(t * (3 + k) + k * 2) * cell * 0.045;
      const fy = py + cell * (0.5 + (k === 0 ? -0.06 : 0.02)) + Math.sin(t * (3.6 + k) + k) * cell * 0.035;
      diamond(ctx, fx, fy, Math.max(1.1, cell * 0.02), Math.max(0.8, cell * 0.013), 'rgba(24, 21, 15, 0.72)');
    }
  }
}

/** Cached canvas holding shadow + (static) sparkle + baked crop cell. */
function plantArtSprite(o: {
  kind: string;
  variant: number;
  stage: number;
  cell: number;
  dpr: number;
  px: number;
  py: number;
  seed: number;
  mature: boolean;
  tiny: boolean;
}): { canvas: HTMLCanvasElement; x0: number; y0: number } {
  const layout = plantArtLayout(o.px, o.py, o.cell);
  const atlas = plantAtlas(o.kind)!;
  const shadowImg = shadowAtlas();
  const sh = SPRITE_META.shadow;
  const mc = SPRITE_META.plant.cell;
  const useShadow = !!shadowImg && o.cell >= 24;
  const sparkleOn = o.mature && !NON_HARVEST.has(o.kind) && !o.tiny;
  const key =
    `psa|${o.kind}|${o.variant}|${o.stage}|${useShadow ? 1 : 0}|${sparkleOn ? 1 : 0}` +
    `|pa${plantArtToken(o.kind)}|sh${shadowArtToken()}`;
  const canvas = cachedBox(key, layout.cw, layout.ch, o.dpr, (g) => {
    if (useShadow) {
      const row = shadowAtlasRow(o.kind, o.variant);
      g.drawImage(
        shadowImg!,
        o.stage * sh.cellW,
        row * sh.cellH,
        sh.cellW,
        sh.cellH,
        layout.plantLX + sh.u0 * layout.ds,
        layout.plantLY + sh.v0 * layout.ds,
        sh.width * layout.ds,
        sh.height * layout.ds,
      );
    }
    if (sparkleOn) drawSparkleAt(g, layout.sparkLX, layout.sparkLY, o.cell, o.seed, 0);
    g.drawImage(
      atlas,
      o.stage * mc,
      o.variant * mc,
      mc,
      mc,
      layout.plantLX,
      layout.plantLY,
      layout.ds,
      layout.ds,
    );
  });
  return { canvas, x0: layout.x0, y0: layout.y0 };
}

interface PlantArtDraw {
  ctx: CanvasRenderingContext2D;
  kind: string;
  atlas: HTMLImageElement;
  variant: number;
  stage: number;
  px: number;
  py: number;
  cell: number;
  seed: number;
  prog: number;
  mature: boolean;
  now: number;
  live: boolean;
  dpr: number;
  detail: boolean;
  tiny: boolean;
}

function drawPlantArt(o: PlantArtDraw): void {
  const { ctx, px, py, cell } = o;
  const layout = plantArtLayout(px, py, cell);
  const { ds, ax, ay, left, top } = layout;
  const sh = SPRITE_META.shadow;
  const shadowImg = shadowAtlas();
  const useShadow = !!shadowImg && cell >= 24;
  const harvestable = !NON_HARVEST.has(o.kind);
  const sparkleOn = o.mature && harvestable && !o.tiny;
  if (o.live) {
    // 1x1-4x4 fields: direct atlas blit with gentle wind sway and live fx.
    if (useShadow) {
      const row = shadowAtlasRow(o.kind, o.variant);
      ctx.drawImage(
        shadowImg!,
        o.stage * sh.cellW,
        row * sh.cellH,
        sh.cellW,
        sh.cellH,
        left + sh.u0 * ds,
        top + sh.v0 * ds,
        sh.width * ds,
        sh.height * ds,
      );
    }
    if (sparkleOn) drawSparkleAt(ctx, px + cell * 0.79, py + cell * 0.19, cell, o.seed, o.now);
    const sway =
      Math.sin(o.now * 0.0015 + o.seed * 11 + px * 0.013) * 0.019 +
      Math.sin(o.now * 0.0029 + o.seed * 5 + 1.3) * 0.007;
    // Freshly sprouted seedlings ease up into the first baked stage.
    const grow = o.stage === 0 ? 0.86 + 0.14 * clamp(o.prog / 0.14, 0, 1) : 1;
    const mc = SPRITE_META.plant.cell;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(sway);
    if (grow < 0.999) ctx.scale(grow, grow);
    ctx.translate(-ax, -ay);
    ctx.drawImage(o.atlas, o.stage * mc, o.variant * mc, mc, mc, left, top, ds, ds);
    ctx.restore();
  } else {
    const spr = plantArtSprite({
      kind: o.kind,
      variant: o.variant,
      stage: o.stage,
      cell,
      dpr: o.dpr,
      px,
      py,
      seed: o.seed,
      mature: o.mature,
      tiny: o.tiny,
    });
    blit(ctx, spr.canvas, spr.x0, spr.y0, o.dpr);
  }
  if (LIVE_FX.has(o.kind)) drawSpecialFx(ctx, o.kind, px, py, cell, o.now, o.detail);
}

// ---------------------------------------------------------------------------
// Drones
// ---------------------------------------------------------------------------

const DRONE_COLORS: [string, string, string][] = [
  ['#8a5518', '#d89b32', '#ffe08a'],
  ['#7d5e1c', '#cfa53e', '#f6e29c'],
  ['#8f4e14', '#dd9f42', '#ffe6a2'],
  ['#6f5a20', '#c4a548', '#f1e3a4'],
  ['#8a621a', '#e0b24e', '#ffeda8'],
  ['#84461a', '#d18b3a', '#f8d98c'],
  ['#6c641c', '#b8aa3c', '#ece096'],
  ['#8e5a24', '#dcab54', '#ffedb4'],
];

function strut(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w: number,
  fill: string,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l = Math.hypot(dx, dy) || 1;
  const nx = (-dy / l) * w;
  const ny = (dx / l) * w;
  poly(ctx, [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], fill);
}

/** Original faceted straw-bale drone; only used until the atlas decodes. */
function drawDroneVector(
  ctx: CanvasRenderingContext2D,
  geo: FieldGeometry,
  drone: DrawDrone,
  now: number,
): void {
  const { ox, oy, cell, size } = geo;
  const tx = drone.fx ?? drone.x;
  const ty = drone.fy ?? drone.y;
  const alpha = clamp(drone.alpha ?? 1, 0, 1);
  if (alpha <= 0.01) return;
  const squash = clamp(drone.squash ?? 1, 0.7, 1.2);
  const dip = (drone.dip ?? 0) * cell;
  const tileX = ox + (tx + 0.5) * cell + cell * 0.12;
  const tileY = oy + (size - 1 - ty + 0.5) * cell - cell * 0.12;
  const r = clamp(cell * 0.235, 8.5, 32);
  const bob = Math.sin(now * 0.0042 + drone.id * 1.83) * clamp(cell * 0.02, 0.5, 2.2);
  const colors = DRONE_COLORS[drone.id % DRONE_COLORS.length];
  const cx = tileX;
  const cy = tileY + bob + dip;

  ctx.save();
  ctx.globalAlpha *= alpha;

  // Faceted shadow on the ground.
  lowShadow(ctx, tileX + r * 0.14, tileY + r * 0.95, r * 0.95, r * 0.36, 'rgba(46, 24, 6, 0.4)');

  ctx.translate(cx, cy);
  ctx.scale(1 / Math.sqrt(squash), squash);
  ctx.translate(-cx, -cy);

  // Three dark wooden rotor arms.
  const rotors: [number, number][] = [
    [cx - r * 1.18, cy - r * 0.1],
    [cx + r * 1.16, cy + r * 0.18],
    [cx + r * 0.08, cy - r * 1.14],
  ];
  for (const [rx, ry] of rotors) {
    strut(ctx, cx, cy, rx, ry, Math.max(1, r * 0.12), '#3c270e');
    strut(ctx, cx - r * 0.04, cy - r * 0.06, rx - r * 0.04, ry - r * 0.06, Math.max(0.5, r * 0.04), '#8a5c22');
  }

  // Spinning straw-coloured rotor blades.
  const spinBase = now * 0.012 + drone.id * 2.1;
  for (let i = 0; i < rotors.length; i++) {
    const [rx, ry] = rotors[i];
    const spin = spinBase * (1 + i * 0.07);
    diamond(ctx, rx, ry, Math.max(1.4, r * 0.18), Math.max(1.1, r * 0.14), '#3a260c');
    for (let k = 0; k < 2; k++) {
      const a = spin + k * (Math.PI / 2);
      const tipX = rx + Math.cos(a) * r * 0.62;
      const tipY = ry + Math.sin(a) * r * 0.28;
      poly(
        ctx,
        [
          [rx, ry],
          [tipX, tipY],
          [rx + Math.cos(a + 0.55) * r * 0.34, ry + Math.sin(a + 0.55) * r * 0.13],
        ],
        k === 0 ? 'rgba(255, 238, 190, 0.55)' : 'rgba(255, 238, 190, 0.34)',
      );
    }
  }

  // Hay-bale body: faceted golden dome with concentric straw rings.
  lowPolySphere(ctx, cx, cy, r, r * 0.92, {
    rings: 4,
    segs: 8,
    rotY: Math.PI / 8,
    palette: colors,
    edge: 'rgba(68, 40, 10, 0.7)',
    edgeWidth: Math.max(0.8, r * 0.075),
  });
  const ring = (cx2: number, cy2: number, rr: number, fill: string, stroke: string, lw: number) => {
    ctx.beginPath();
    ctx.ellipse(cx2, cy2, rr, rr * 0.9, 0, 0, TAU);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  };
  ring(cx, cy + r * 0.02, r * 0.66, '#edc979', 'rgba(112, 70, 18, 0.62)', Math.max(0.8, r * 0.07));
  ring(cx, cy + r * 0.03, r * 0.4, '#d19b3f', 'rgba(112, 70, 18, 0.5)', Math.max(0.7, r * 0.06));
  ring(cx, cy + r * 0.035, r * 0.17, '#8a5a1c', 'rgba(60, 34, 8, 0.6)', Math.max(0.6, r * 0.05));
  // Bright facet on the top-left of the bale.
  poly(
    ctx,
    [
      [cx - r * 0.5, cy - r * 0.34],
      [cx - r * 0.16, cy - r * 0.62],
      [cx - r * 0.04, cy - r * 0.3],
      [cx - r * 0.34, cy - r * 0.08],
    ],
    'rgba(255, 243, 196, 0.42)',
  );

  // Drone number (or a centre pip on tiny farms).
  if (r >= 9.5) {
    ctx.font = `800 ${Math.max(7.5, r * 0.6)}px "JetBrains Mono Variable", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#3a2208';
    ctx.fillText(String(drone.id), cx, cy + r * 0.06);
  } else {
    diamond(ctx, cx, cy, Math.max(1, r * 0.14), Math.max(1, r * 0.14), '#ffe6a6');
  }

  // Golden chaff drifting off the rotors.
  if (r >= 9) {
    for (let k = 0; k < 2; k++) {
      const t = now * 0.0012 + drone.id * 1.3 + k * 2.4;
      const fx = cx + Math.cos(t * 1.7 + k) * r * (1.5 + 0.3 * k);
      const fy = cy + Math.sin(t * 1.3 + k * 2) * r * 0.6 + r * 0.5;
      const a = 0.35 + 0.3 * Math.sin(t * 3);
      diamond(ctx, fx, fy, Math.max(1.2, r * 0.1), Math.max(1.8, r * 0.16), `rgba(255, 223, 142, ${a})`);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Cinematic drone rendering (baked quadcopter + live rotors & shadow)
// ---------------------------------------------------------------------------

function droneDestSize(cell: number): number {
  return clamp(cell * 0.72, 20, 300);
}

/** Snap an arbitrary screen heading to one of the 8 baked drone columns. */
function droneHeadingSnap(heading: number): { col: number; residual: number } {
  const step = Math.PI / 4;
  let col = Math.round((Math.PI / 2 - heading) / step) % 8;
  if (col < 0) col += 8;
  let residual = heading - (Math.PI / 2 - col * step);
  residual = Math.atan2(Math.sin(residual), Math.cos(residual));
  return { col, residual };
}

let droneShadowBlobCanvas: HTMLCanvasElement | undefined;
function droneShadowBlob(): HTMLCanvasElement {
  if (droneShadowBlobCanvas) return droneShadowBlobCanvas;
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d')!;
  g.translate(48, 48);
  g.scale(1, 0.46);
  const grad = g.createRadialGradient(0, 0, 4, 0, 0, 46);
  grad.addColorStop(0, 'rgba(18, 14, 7, 0.58)');
  grad.addColorStop(0.45, 'rgba(18, 14, 7, 0.38)');
  grad.addColorStop(0.8, 'rgba(18, 14, 7, 0.12)');
  grad.addColorStop(1, 'rgba(18, 14, 7, 0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, 46, 0, TAU);
  g.fill();
  droneShadowBlobCanvas = c;
  return c;
}

let rotorDiscCanvas: HTMLCanvasElement | undefined;
function rotorDiscSprite(): HTMLCanvasElement {
  if (rotorDiscCanvas) return rotorDiscCanvas;
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 60;
  const g = c.getContext('2d')!;
  g.translate(48, 30);
  g.save();
  g.scale(1, 0.625);
  const grad = g.createRadialGradient(0, 0, 3, 0, 0, 42);
  grad.addColorStop(0, 'rgba(26, 19, 11, 0.18)');
  grad.addColorStop(0.22, 'rgba(255, 248, 232, 0.30)');
  grad.addColorStop(0.66, 'rgba(255, 241, 214, 0.22)');
  grad.addColorStop(0.88, 'rgba(255, 243, 222, 0.34)');
  grad.addColorStop(1, 'rgba(255, 243, 222, 0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, 42, 0, TAU);
  g.fill();
  // Faint blade streaks frozen at different angles.
  g.strokeStyle = 'rgba(255, 246, 226, 0.42)';
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(0, 0, 27, 0.2, 1.35);
  g.stroke();
  g.strokeStyle = 'rgba(38, 27, 14, 0.28)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, 0, 24, 2.7, 3.75);
  g.stroke();
  g.strokeStyle = 'rgba(255, 246, 226, 0.28)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, 0, 33, 4.2, 5.3);
  g.stroke();
  g.restore();
  rotorDiscCanvas = c;
  return c;
}

/** Visual hub position of a drone in CSS px, including hover, lift and bob. */
function droneCenter(
  geo: FieldGeometry,
  drone: DrawDrone,
  now: number,
): { gx: number; gy: number; cx: number; cy: number; ds: number; lift: number } {
  const { ox, oy, cell, size } = geo;
  const tx = drone.fx ?? drone.x;
  const ty = drone.fy ?? drone.y;
  const ds = droneDestSize(cell);
  const gx = ox + (tx + 0.5) * cell;
  const gy = oy + (size - 1 - ty + 0.5) * cell;
  const lift = clamp(drone.lift ?? 0, 0, 1.5);
  const bob = Math.sin(now * 0.0042 + drone.id * 1.83) * clamp(ds * 0.016, 0.5, 3.2);
  const dip = (drone.dip ?? 0) * cell;
  const hover = ds * 0.13;
  return { gx, gy, cx: gx, cy: gy - hover - lift * ds * 0.4 + bob + dip, ds, lift };
}

function drawDroneSprite(
  ctx: CanvasRenderingContext2D,
  geo: FieldGeometry,
  drone: DrawDrone,
  now: number,
  atlas: HTMLImageElement,
): void {
  const meta = SPRITE_META.drone;
  const alpha = clamp(drone.alpha ?? 1, 0, 1);
  if (alpha <= 0.01) return;
  const { gx, gy, cx, cy, ds, lift } = droneCenter(geo, drone, now);
  const squash = clamp(drone.squash ?? 1, 0.7, 1.2);
  const heading = drone.heading ?? Math.PI / 2;
  const { col, residual } = droneHeadingSnap(heading);
  const row = ((drone.id % meta.rows) + meta.rows) % meta.rows;
  const moving = drone.moving ?? false;
  const speed = drone.speed ?? 0;
  const action = drone.action ?? '';
  const actionP = clamp(drone.actionProgress ?? 0, 0, 1);
  const cU = meta.center[col][0];
  const cV = meta.center[col][1];

  ctx.save();
  ctx.globalAlpha *= alpha;

  // Soft altitude-aware ground shadow offset away from the sun.
  const altK = 1 - 0.3 * Math.min(1.1, lift);
  const blob = droneShadowBlob();
  const shadowSize = ds * 1.02 * (1 - 0.16 * Math.min(1.1, lift));
  const shX = gx + ds * 0.09;
  const shY = gy + ds * 0.07;
  ctx.save();
  ctx.globalAlpha *= 0.62 * altK;
  ctx.drawImage(blob, shX - shadowSize / 2, shY - shadowSize / 2, shadowSize, shadowSize);
  ctx.restore();

  ctx.translate(cx, cy);

  // Cool scan beam + expanding ground ring while the gimbal is sensing.
  if (action === 'sense' && ds >= 24) {
    const groundLocalY = gy - cy;
    const sinP = Math.sin(Math.PI * actionP);
    const beamA = 0.08 + 0.08 * sinP;
    const grad = ctx.createLinearGradient(0, ds * 0.14, 0, groundLocalY);
    grad.addColorStop(0, `rgba(160, 228, 255, ${beamA + 0.08})`);
    grad.addColorStop(1, 'rgba(160, 228, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-ds * 0.025, ds * 0.11);
    ctx.lineTo(ds * 0.025, ds * 0.11);
    ctx.lineTo(ds * 0.36, groundLocalY + ds * 0.05);
    ctx.lineTo(-ds * 0.36, groundLocalY + ds * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.globalAlpha *= 0.8 * sinP;
    ctx.strokeStyle = 'rgba(182, 240, 255, 0.95)';
    ctx.lineWidth = Math.max(1, ds * 0.017);
    const ringR = ds * (0.13 + 0.27 * actionP);
    ctx.beginPath();
    ctx.ellipse(0, groundLocalY, ringR, ringR * 0.62, 0, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, groundLocalY, ringR * 0.62, ringR * 0.62 * 0.62, 0, 0, TAU);
    ctx.globalAlpha *= 0.55;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.rotate(residual);
  const moveF = clamp(speed / 4, 0, 1);
  const lean = moving ? 0.05 * moveF : 0;
  ctx.scale(1 / Math.sqrt(squash), squash * (1 - lean));

  // Baked quadcopter (8 headings x 4 colourways).
  ctx.drawImage(
    atlas,
    col * meta.cell,
    row * meta.cell,
    meta.cell,
    meta.cell,
    -cU * ds,
    -cV * ds,
    ds,
    ds,
  );

  // Motion-blurred spinning rotor discs + orbiting blade glints.
  if (ds >= 22) {
    const disc = rotorDiscSprite();
    const rotors = meta.rotors[col];
    const rr = meta.rotorRadius * ds;
    const dw = rr * 2.5;
    const dh = dw * (disc.height / disc.width);
    const baseA = clamp(0.55 + 0.18 * (moving ? 1 : 0.55), 0, 0.9);
    for (let k = 0; k < rotors.length; k++) {
      const rx = (rotors[k][0] - cU) * ds;
      const ry = (rotors[k][1] - cV) * ds;
      ctx.save();
      ctx.globalAlpha *= baseA * (0.92 + 0.08 * Math.sin(now * 0.02 + k * 1.7 + drone.id));
      ctx.drawImage(disc, rx - dw / 2, ry - dh / 2, dw, dh);
      ctx.restore();
      const spin = now * 0.036 + k * 1.9 + drone.id * 0.8;
      const gxp = rx + Math.cos(spin) * rr * 0.86;
      const gyp = ry + Math.sin(spin) * rr * 0.86 * 0.62;
      diamond(
        ctx,
        gxp,
        gyp,
        Math.max(0.9, rr * 0.1),
        Math.max(0.7, rr * 0.06),
        `rgba(255, 246, 224, ${0.34 + 0.22 * Math.sin(spin * 2.1)})`,
      );
    }
  }
  ctx.restore();

  // Registration badge (drone number) stays upright below the skids.
  const badgeR = Math.min(16, Math.max(7, ds * 0.075));
  if (ds >= 34) {
    const by = ds * 0.335;
    ctx.save();
    ctx.shadowColor = 'rgba(8, 6, 2, 0.45)';
    ctx.shadowBlur = Math.max(2, badgeR * 0.45);
    ctx.shadowOffsetY = Math.max(1, badgeR * 0.14);
    ctx.beginPath();
    ctx.arc(0, by, badgeR, 0, TAU);
    ctx.fillStyle = '#f6e6b8';
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, by, badgeR, 0, TAU);
    ctx.strokeStyle = '#2a1c0c';
    ctx.lineWidth = Math.max(1, badgeR * 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, by, badgeR * 0.76, 0, TAU);
    ctx.strokeStyle = 'rgba(178, 126, 42, 0.55)';
    ctx.lineWidth = Math.max(0.8, badgeR * 0.1);
    ctx.stroke();
    ctx.font = `800 ${Math.max(8, badgeR * 1.24)}px "JetBrains Mono Variable", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#3a2308';
    ctx.fillText(String(drone.id), 0, by + badgeR * 0.05);
  } else {
    diamond(ctx, 0, 0, Math.max(1.2, ds * 0.07), Math.max(1.2, ds * 0.07), '#ffe6a6');
  }

  // Golden chaff swirling under the rotors (stronger while working).
  if (ds >= 26) {
    const count = action === 'harvest' || action === 'till' ? 4 : 2;
    const fade = 1 - 0.55 * Math.min(1, lift);
    for (let k = 0; k < count; k++) {
      const t = now * 0.0012 + drone.id * 1.3 + k * 2.35;
      const fx = Math.cos(t * 1.7 + k) * ds * (0.36 + 0.05 * k);
      const fy = Math.sin(t * 1.3 + k * 2) * ds * 0.14 + ds * 0.24;
      const a = (0.28 + 0.24 * Math.sin(t * 3 + k)) * fade;
      if (a > 0.02) {
        diamond(
          ctx,
          fx,
          fy,
          Math.max(1.1, ds * 0.026),
          Math.max(1.6, ds * 0.042),
          `rgba(255, 223, 142, ${a})`,
        );
      }
    }
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// FPV racing quadcopter: carbon X-frame, four brushless motors with neon
// green pads, spinning tri-blade props, front action camera, twin antennas.
// ---------------------------------------------------------------------------

const QUAD_ACCENTS: [string, string, string][] = [
  ['#92ff2f', '#4ec915', '#dcff9e'],
  ['#7dff45', '#3ec21e', '#d6ffc0'],
  ['#a7ff3d', '#64d61d', '#e8ffbc'],
  ['#72fb69', '#33bf3c', '#ccffd4'],
];

function carbonArm(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w: number,
  fill: string,
  edge: string,
  highlight: string,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * w;
  const ny = (dx / len) * w;
  poly(
    ctx,
    [
      [x0 + nx, y0 + ny],
      [x1 + nx, y1 + ny],
      [x1 - nx, y1 - ny],
      [x0 - nx, y0 - ny],
    ],
    fill,
    edge,
    Math.max(0.7, w * 0.28),
  );
  // Thin carbon highlight along the upper-left edge of the arm.
  poly(
    ctx,
    [
      [x0 - nx * 0.55, y0 - ny * 0.55],
      [x1 - nx * 0.55, y1 - ny * 0.55],
      [x1 - nx * 0.2, y1 - ny * 0.2],
      [x0 - nx * 0.2, y0 - ny * 0.2],
    ],
    highlight,
  );
}

function drawQuadcopter(
  ctx: CanvasRenderingContext2D,
  geo: FieldGeometry,
  drone: DrawDrone,
  now: number,
): void {
  const alpha = clamp(drone.alpha ?? 1, 0, 1);
  if (alpha <= 0.01) return;
  const { gx, gy, cx, cy, ds, lift } = droneCenter(geo, drone, now);
  const squash = clamp(drone.squash ?? 1, 0.7, 1.2);
  const heading = drone.heading ?? Math.PI / 2;
  const action = drone.action ?? '';
  const actionP = clamp(drone.actionProgress ?? 0, 0, 1);
  const moving = drone.moving ?? false;
  const speed = drone.speed ?? 0;
  const accent = QUAD_ACCENTS[((drone.id % QUAD_ACCENTS.length) + QUAD_ACCENTS.length) % QUAD_ACCENTS.length];
  const R = ds * 0.32;
  const outline = 'rgba(4, 8, 10, 0.92)';
  const carbon = '#1b2226';
  const carbonLight = '#3d4b52';
  const carbonEdge = '#0a0f12';
  const metal = '#aeb9bd';

  ctx.save();
  ctx.globalAlpha *= alpha;

  // Soft altitude-aware ground shadow.
  const altK = 1 - 0.3 * Math.min(1.1, lift);
  const blob = droneShadowBlob();
  const shadowSize = ds * 0.96 * (1 - 0.16 * Math.min(1.1, lift));
  ctx.save();
  ctx.globalAlpha *= 0.6 * altK;
  ctx.drawImage(blob, gx - shadowSize / 2 + ds * 0.06, gy - shadowSize / 2 + ds * 0.08, shadowSize, shadowSize);
  ctx.restore();

  // Sense beam + expanding ground ring while the camera is scanning.
  if (action === 'sense' && ds >= 24) {
    const groundLocalY = gy - cy;
    const sinP = Math.sin(Math.PI * actionP);
    const beamA = 0.08 + 0.08 * sinP;
    const grad = ctx.createLinearGradient(0, ds * 0.14, 0, groundLocalY);
    grad.addColorStop(0, `rgba(152, 236, 255, ${beamA + 0.08})`);
    grad.addColorStop(1, 'rgba(152, 236, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-ds * 0.03, ds * 0.12);
    ctx.lineTo(ds * 0.03, ds * 0.12);
    ctx.lineTo(ds * 0.36, groundLocalY + ds * 0.05);
    ctx.lineTo(-ds * 0.36, groundLocalY + ds * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.globalAlpha *= 0.8 * sinP;
    ctx.strokeStyle = 'rgba(170, 240, 255, 0.95)';
    ctx.lineWidth = Math.max(1, ds * 0.017);
    const ringR = ds * (0.13 + 0.27 * actionP);
    ctx.beginPath();
    ctx.ellipse(0, groundLocalY, ringR, ringR * 0.62, 0, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, groundLocalY, ringR * 0.62, ringR * 0.62 * 0.62, 0, 0, TAU);
    ctx.globalAlpha *= 0.55;
    ctx.stroke();
    ctx.restore();
  }

  ctx.translate(cx, cy);
  ctx.rotate(heading - Math.PI / 2);
  const moveF = clamp(speed / 4, 0, 1);
  ctx.scale(1 / Math.sqrt(squash), squash * (moving ? 1 - 0.035 * moveF : 1));

  const motors: [number, number][] = [
    [-0.86 * R, -0.68 * R],
    [0.86 * R, -0.68 * R],
    [-0.82 * R, 0.66 * R],
    [0.82 * R, 0.66 * R],
  ];
  const propR = R * 0.64;

  // Downwash haze under the props when hovering hard.
  if (ds >= 22) {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const [mx, my] = motors[i];
      const grad = ctx.createRadialGradient(mx, my + R * 0.2, propR * 0.1, mx, my + R * 0.2, propR * 1.05);
      grad.addColorStop(0, 'rgba(214, 244, 228, 0.14)');
      grad.addColorStop(1, 'rgba(214, 244, 228, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(mx, my + R * 0.2, propR * 1.02, propR * 0.72, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // Bright neon landing / battery pads poking out under each motor.
  for (const [mx, my] of motors) {
    const px = mx;
    const py = my + R * 0.17;
    poly(
      ctx,
      [
        [px - R * 0.19, py - R * 0.06],
        [px + R * 0.19, py - R * 0.06],
        [px + R * 0.16, py + R * 0.16],
        [px - R * 0.16, py + R * 0.16],
      ],
      accent[1],
      outline,
      Math.max(0.8, R * 0.05),
    );
    poly(
      ctx,
      [
        [px - R * 0.17, py - R * 0.05],
        [px + R * 0.17, py - R * 0.05],
        [px + R * 0.15, py + R * 0.04],
        [px - R * 0.15, py + R * 0.04],
      ],
      accent[0],
    );
    poly(
      ctx,
      [
        [px - R * 0.14, py - R * 0.03],
        [px + R * 0.02, py - R * 0.03],
        [px - R * 0.04, py + R * 0.02],
        [px - R * 0.13, py + R * 0.02],
      ],
      accent[2],
    );
  }

  // Four carbon X-arms with neon ESC wires tucked alongside.
  for (let i = 0; i < motors.length; i++) {
    const [mx, my] = motors[i];
    const ax = mx * 0.26;
    const ay = my * 0.26;
    carbonArm(ctx, ax, ay, mx, my, R * 0.105, carbon, outline, carbonLight);
    ctx.save();
    ctx.globalAlpha *= 0.92;
    ctx.strokeStyle = accent[0];
    ctx.lineWidth = Math.max(0.9, R * 0.045);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax + R * 0.06, ay - R * 0.04);
    ctx.lineTo(mx * 0.86, my * 0.86 - R * 0.05);
    ctx.stroke();
    ctx.restore();
  }

  // Motor bell housings (lower cylinder + metallic cap + shaft).
  for (const [mx, my] of motors) {
    ctx.beginPath();
    ctx.arc(mx, my + R * 0.045, R * 0.215, 0, TAU);
    ctx.fillStyle = carbonEdge;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, my, R * 0.21, 0, TAU);
    ctx.fillStyle = '#151c20';
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(0.8, R * 0.055);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx, my, R * 0.155, 0, TAU);
    ctx.fillStyle = '#313c41';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, my, R * 0.155, Math.PI * 0.95, Math.PI * 1.65);
    ctx.strokeStyle = metal;
    ctx.lineWidth = Math.max(0.7, R * 0.055);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx, my, R * 0.06, 0, TAU);
    ctx.fillStyle = '#d8e2e2';
    ctx.fill();
  }

  // Spinning tri-blade propellers: motion-blurred discs + crisp dark blades.
  for (let i = 0; i < motors.length; i++) {
    const [mx, my] = motors[i];
    const dir = i % 2 === 0 ? 1 : -1;
    const spin = now * 0.052 * dir + i * 1.37 + drone.id * 0.9;
    ctx.save();
    ctx.translate(mx, my);

    const blur = ctx.createRadialGradient(0, 0, propR * 0.22, 0, 0, propR);
    blur.addColorStop(0, 'rgba(228, 246, 242, 0.04)');
    blur.addColorStop(0.55, 'rgba(214, 238, 236, 0.16)');
    blur.addColorStop(0.9, 'rgba(198, 226, 224, 0.05)');
    blur.addColorStop(1, 'rgba(198, 226, 224, 0)');
    ctx.fillStyle = blur;
    ctx.beginPath();
    ctx.arc(0, 0, propR, 0, TAU);
    ctx.fill();

    // Blurred sweep arcs.
    ctx.strokeStyle = 'rgba(226, 244, 242, 0.35)';
    ctx.lineWidth = Math.max(1, propR * 0.07);
    ctx.lineCap = 'round';
    for (let k = 0; k < 2; k++) {
      const a0 = spin + k * Math.PI + i * 0.6;
      ctx.beginPath();
      ctx.arc(0, 0, propR * 0.72, a0, a0 + 0.85);
      ctx.stroke();
    }

    for (let k = 0; k < 3; k++) {
      const a = spin + (k * TAU) / 3;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(propR * 0.05, -propR * 0.055);
      ctx.quadraticCurveTo(propR * 0.46, -propR * 0.16, propR * 0.95, -propR * 0.075);
      ctx.quadraticCurveTo(propR * 0.74, propR * 0.045, propR * 0.38, propR * 0.09);
      ctx.quadraticCurveTo(propR * 0.18, propR * 0.075, propR * 0.05, propR * 0.05);
      ctx.closePath();
      ctx.fillStyle = k === 0 ? '#2f393f' : '#1e262b';
      ctx.fill();
      ctx.strokeStyle = 'rgba(4, 8, 10, 0.85)';
      ctx.lineWidth = Math.max(0.7, propR * 0.035);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(propR * 0.16, -propR * 0.045);
      ctx.quadraticCurveTo(propR * 0.46, -propR * 0.115, propR * 0.82, -propR * 0.062);
      ctx.strokeStyle = 'rgba(160, 190, 194, 0.55)';
      ctx.lineWidth = Math.max(0.6, propR * 0.03);
      ctx.stroke();
      ctx.restore();
    }

    // Prop nut on top of the motor shaft.
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.085, 0, TAU);
    ctx.fillStyle = '#cdd8da';
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(0.7, R * 0.04);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.032, 0, TAU);
    ctx.fillStyle = '#4b585d';
    ctx.fill();
    ctx.restore();
  }

  // Twin rear antennas with chunky black Immortal-T style tips.
  const antennas: [number, number, number, number][] = [
    [-0.12 * R, -0.52 * R, -0.58 * R, -1.46 * R],
    [0.08 * R, -0.52 * R, 0.24 * R, -1.6 * R],
  ];
  for (const [ax, ay, tx, ty] of antennas) {
    const dx = tx - ax;
    const dy = ty - ay;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    // Carbon rod.
    poly(
      ctx,
      [
        [ax + nx * R * 0.035, ay + ny * R * 0.035],
        [tx + nx * R * 0.03, ty + ny * R * 0.03],
        [tx - nx * R * 0.03, ty - ny * R * 0.03],
        [ax - nx * R * 0.035, ay - ny * R * 0.035],
      ],
      '#141a1d',
      outline,
      Math.max(0.6, R * 0.025),
    );
    ctx.strokeStyle = 'rgba(120, 144, 152, 0.7)';
    ctx.lineWidth = Math.max(0.6, R * 0.025);
    ctx.beginPath();
    ctx.moveTo(ax - nx * R * 0.015, ay - ny * R * 0.015);
    ctx.lineTo(tx - nx * R * 0.015, ty - ny * R * 0.015);
    ctx.stroke();
    // Antenna tip block.
    const tipL = R * 0.2;
    const tipW = R * 0.095;
    poly(
      ctx,
      [
        [tx - ux * tipL + nx * tipW, ty - uy * tipL + ny * tipW],
        [tx + ux * R * 0.05 + nx * tipW, ty + uy * R * 0.05 + ny * tipW],
        [tx + ux * R * 0.05 - nx * tipW, ty + uy * R * 0.05 - ny * tipW],
        [tx - ux * tipL - nx * tipW, ty - uy * tipL - ny * tipW],
      ],
      '#262f33',
      outline,
      Math.max(0.8, R * 0.045),
    );
    poly(
      ctx,
      [
        [tx - ux * (tipL - R * 0.03) - nx * tipW * 0.45, ty - uy * (tipL - R * 0.03) - ny * tipW * 0.45],
        [tx - ux * R * 0.04 - nx * tipW * 0.45, ty - uy * R * 0.04 - ny * tipW * 0.45],
        [tx - ux * R * 0.04 - nx * tipW * 0.05, ty - uy * R * 0.04 - ny * tipW * 0.05],
        [tx - ux * (tipL - R * 0.03) - nx * tipW * 0.05, ty - uy * (tipL - R * 0.03) - ny * tipW * 0.05],
      ],
      'rgba(150, 172, 178, 0.55)',
    );
    // Green grommet where the antenna exits the frame.
    ctx.beginPath();
    ctx.arc(ax, ay, R * 0.075, 0, TAU);
    ctx.fillStyle = accent[0];
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(0.6, R * 0.03);
    ctx.stroke();
  }

  // Central carbon stack: ESC board glimpses, plates, battery and camera cage.
  // Bottom plate.
  const bottomPlate: Point[] = [
    [-0.3 * R, -0.7 * R],
    [0.3 * R, -0.7 * R],
    [0.46 * R, -0.44 * R],
    [0.46 * R, 0.36 * R],
    [0.34 * R, 0.56 * R],
    [-0.34 * R, 0.56 * R],
    [-0.46 * R, 0.36 * R],
    [-0.46 * R, -0.44 * R],
  ];
  poly(ctx, bottomPlate, '#141a1d', outline, Math.max(0.9, R * 0.06));
  // Side ESC boards glowing green.
  for (const side of [-1, 1] as const) {
    poly(
      ctx,
      [
        [side * 0.29 * R, -0.28 * R],
        [side * 0.42 * R, -0.26 * R],
        [side * 0.42 * R, 0.28 * R],
        [side * 0.29 * R, 0.28 * R],
      ],
      accent[1],
      outline,
      Math.max(0.6, R * 0.035),
    );
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.arc(side * 0.355 * R, (-0.18 + k * 0.12) * R, Math.max(0.9, R * 0.035), 0, TAU);
      ctx.fillStyle = accent[2];
      ctx.fill();
    }
  }
  // Main top plate (carbon weave hint).
  poly(
    ctx,
    [
      [-0.27 * R, -0.56 * R],
      [0.27 * R, -0.56 * R],
      [0.4 * R, -0.35 * R],
      [0.4 * R, 0.36 * R],
      [0.29 * R, 0.52 * R],
      [-0.29 * R, 0.52 * R],
      [-0.4 * R, 0.36 * R],
      [-0.4 * R, -0.35 * R],
    ],
    '#262e32',
    outline,
    Math.max(0.8, R * 0.05),
  );
  // Top-left edge bevel.
  poly(
    ctx,
    [
      [-0.27 * R, -0.56 * R],
      [0.27 * R, -0.56 * R],
      [0.35 * R, -0.43 * R],
      [-0.35 * R, -0.43 * R],
    ],
    carbonLight,
  );
  // Carbon weave crosshatch.
  ctx.save();
  ctx.strokeStyle = 'rgba(160, 190, 196, 0.16)';
  ctx.lineWidth = Math.max(0.5, R * 0.02);
  ctx.beginPath();
  for (let k = -3; k <= 3; k++) {
    ctx.moveTo(-0.36 * R, k * 0.13 * R);
    ctx.lineTo(0.36 * R, k * 0.13 * R + 0.08 * R);
    ctx.moveTo(k * 0.12 * R, -0.5 * R);
    ctx.lineTo(k * 0.12 * R + 0.1 * R, 0.48 * R);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(-0.36 * R, -0.52 * R, 0.72 * R, 1.0 * R);
  ctx.clip();
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // LiPo battery pack strapped to the rear deck.
  poly(
    ctx,
    [
      [-0.24 * R, -0.55 * R],
      [0.24 * R, -0.55 * R],
      [0.29 * R, -0.43 * R],
      [0.29 * R, -0.02 * R],
      [0.22 * R, 0.06 * R],
      [-0.22 * R, 0.06 * R],
      [-0.29 * R, -0.02 * R],
      [-0.29 * R, -0.43 * R],
    ],
    '#2d363a',
    outline,
    Math.max(0.8, R * 0.045),
  );
  poly(
    ctx,
    [
      [-0.22 * R, -0.52 * R],
      [0.22 * R, -0.52 * R],
      [0.26 * R, -0.42 * R],
      [-0.26 * R, -0.42 * R],
    ],
    '#55666c',
  );
  // Neon battery strap + buckle.
  poly(
    ctx,
    [
      [-0.075 * R, -0.55 * R],
      [0.075 * R, -0.55 * R],
      [0.075 * R, 0.06 * R],
      [-0.075 * R, 0.06 * R],
    ],
    accent[0],
    outline,
    Math.max(0.6, R * 0.03),
  );
  poly(
    ctx,
    [
      [-0.09 * R, -0.32 * R],
      [0.09 * R, -0.32 * R],
      [0.09 * R, -0.2 * R],
      [-0.09 * R, -0.2 * R],
    ],
    '#1a2023',
    outline,
    Math.max(0.5, R * 0.025),
  );
  ctx.beginPath();
  ctx.moveTo(0, -0.27 * R);
  ctx.lineTo(0.06 * R, -0.21 * R);
  ctx.lineTo(0, -0.15 * R);
  ctx.lineTo(-0.06 * R, -0.21 * R);
  ctx.closePath();
  ctx.fillStyle = accent[2];
  ctx.fill();

  // Tiny stack screws and green capacitor caps on the top plate.
  for (const [sx, sy] of [
    [-0.3, -0.38],
    [0.3, -0.38],
    [-0.32, 0.38],
    [0.32, 0.38],
  ] as const) {
    ctx.beginPath();
    ctx.arc(sx * R, sy * R, Math.max(0.9, R * 0.045), 0, TAU);
    ctx.fillStyle = metal;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(0.5, R * 0.02);
    ctx.stroke();
  }
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.arc(side * 0.26 * R, 0.14 * R, Math.max(1.1, R * 0.055), 0, TAU);
    ctx.fillStyle = accent[1];
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(0.5, R * 0.025);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(side * 0.26 * R, 0.14 * R, Math.max(0.6, R * 0.025), 0, TAU);
    ctx.fillStyle = accent[2];
    ctx.fill();
  }

  // Front camera cage cheeks + top brace.
  for (const side of [-1, 1] as const) {
    poly(
      ctx,
      [
        [side * 0.29 * R, 0.34 * R],
        [side * 0.38 * R, 0.4 * R],
        [side * 0.38 * R, 0.8 * R],
        [side * 0.27 * R, 0.88 * R],
        [side * 0.22 * R, 0.68 * R],
      ],
      '#1d2428',
      outline,
      Math.max(0.8, R * 0.045),
    );
    poly(
      ctx,
      [
        [side * 0.33 * R, 0.44 * R],
        [side * 0.37 * R, 0.47 * R],
        [side * 0.37 * R, 0.74 * R],
        [side * 0.32 * R, 0.79 * R],
      ],
      carbonLight,
    );
  }
  poly(
    ctx,
    [
      [-0.34 * R, 0.72 * R],
      [0.34 * R, 0.72 * R],
      [0.31 * R, 0.84 * R],
      [-0.31 * R, 0.84 * R],
    ],
    '#323d42',
    outline,
    Math.max(0.8, R * 0.045),
  );

  // Action camera housing + large glass lens.
  poly(
    ctx,
    [
      [-0.25 * R, 0.38 * R],
      [0.25 * R, 0.38 * R],
      [0.29 * R, 0.46 * R],
      [0.29 * R, 0.78 * R],
      [0.2 * R, 0.86 * R],
      [-0.2 * R, 0.86 * R],
      [-0.29 * R, 0.78 * R],
      [-0.29 * R, 0.46 * R],
    ],
    '#20292d',
    outline,
    Math.max(0.9, R * 0.055),
  );
  poly(
    ctx,
    [
      [-0.22 * R, 0.41 * R],
      [0.22 * R, 0.41 * R],
      [0.24 * R, 0.48 * R],
      [-0.24 * R, 0.48 * R],
    ],
    '#5d7077',
  );
  const lensX = 0;
  const lensY = 0.63 * R;
  const lensR = R * 0.185;
  ctx.beginPath();
  ctx.arc(lensX, lensY, lensR * 1.16, 0, TAU);
  ctx.fillStyle = '#0a0f12';
  ctx.fill();
  ctx.strokeStyle = '#6c7f86';
  ctx.lineWidth = Math.max(0.8, R * 0.045);
  ctx.stroke();
  const lensGrad = ctx.createRadialGradient(lensX - lensR * 0.3, lensY - lensR * 0.35, lensR * 0.08, lensX, lensY, lensR);
  lensGrad.addColorStop(0, '#8fe7ff');
  lensGrad.addColorStop(0.32, '#2f8fc4');
  lensGrad.addColorStop(0.7, '#173a5c');
  lensGrad.addColorStop(1, '#081420');
  ctx.beginPath();
  ctx.arc(lensX, lensY, lensR, 0, TAU);
  ctx.fillStyle = lensGrad;
  ctx.fill();
  // Purple/cyan glass reflections.
  ctx.beginPath();
  ctx.arc(lensX, lensY, lensR * 0.86, Math.PI * 1.05, Math.PI * 1.62);
  ctx.strokeStyle = 'rgba(186, 142, 255, 0.85)';
  ctx.lineWidth = Math.max(0.8, R * 0.04);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(lensX - lensR * 0.32, lensY - lensR * 0.34, lensR * 0.24, 0, TAU);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(lensX + lensR * 0.34, lensY + lensR * 0.3, lensR * 0.12, 0, TAU);
  ctx.fillStyle = 'rgba(160, 240, 255, 0.7)';
  ctx.fill();
  // Camera status LED.
  const ledPulse = 0.65 + 0.35 * Math.sin(now * 0.009 + drone.id * 1.4);
  ctx.beginPath();
  ctx.arc(0.21 * R, 0.46 * R, Math.max(1, R * 0.035), 0, TAU);
  ctx.fillStyle = `rgba(150, 255, 70, ${ledPulse})`;
  ctx.fill();

  // Front LED running lights on the cage cheeks.
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.arc(side * 0.35 * R, 0.81 * R, Math.max(1.1, R * 0.055), 0, TAU);
    ctx.fillStyle = accent[0];
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(0.6, R * 0.03);
    ctx.stroke();
  }

  // Rotor wash / chaff while harvesting or tilling.
  if (ds >= 24) {
    const count = action === 'harvest' || action === 'till' ? 5 : 2;
    const fade = 1 - 0.55 * Math.min(1, lift);
    for (let k = 0; k < count; k++) {
      const t = now * 0.0014 + drone.id * 1.3 + k * 2.35;
      const fx = Math.cos(t * 1.7 + k) * R * (1.15 + 0.12 * k);
      const fy = R * (0.92 + Math.sin(t * 1.3 + k * 2) * 0.28);
      const a = (0.28 + 0.24 * Math.sin(t * 3 + k)) * fade;
      if (a > 0.02) {
        diamond(ctx, fx, fy, Math.max(1.1, ds * 0.024), Math.max(1.4, ds * 0.036), `rgba(236, 255, 190, ${a * 0.85})`);
      }
    }
  }

  // Upright registration badge (drone number) below the craft.
  ctx.rotate(-(heading - Math.PI / 2));
  const badgeR = Math.min(13, Math.max(6.5, ds * 0.062));
  if (ds >= 34) {
    const by = ds * 0.385;
    ctx.save();
    ctx.shadowColor = 'rgba(4, 10, 8, 0.5)';
    ctx.shadowBlur = Math.max(2, badgeR * 0.45);
    ctx.shadowOffsetY = Math.max(1, badgeR * 0.16);
    ctx.beginPath();
    ctx.arc(0, by, badgeR, 0, TAU);
    ctx.fillStyle = '#111a19';
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, by, badgeR, 0, TAU);
    ctx.strokeStyle = accent[0];
    ctx.lineWidth = Math.max(1.1, badgeR * 0.22);
    ctx.stroke();
    ctx.font = `800 ${Math.max(7.5, badgeR * 1.2)}px "JetBrains Mono Variable", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent[2];
    ctx.fillText(String(drone.id), 0, by + badgeR * 0.05);
  } else {
    diamond(ctx, 0, 0, Math.max(1.2, ds * 0.07), Math.max(1.2, ds * 0.07), accent[0]);
  }

  ctx.restore();
}

function drawDrone(
  ctx: CanvasRenderingContext2D,
  geo: FieldGeometry,
  drone: DrawDrone,
  now: number,
): void {
  const atlas = droneAtlas();
  if (atlas) {
    drawDroneSprite(ctx, geo, drone, now, atlas);
    return;
  }
  drawQuadcopter(ctx, geo, drone, now);
}

// ---------------------------------------------------------------------------
// Active tile outline, popups & hover
// ---------------------------------------------------------------------------

/** Thin pale square framing the tile a drone is currently working on. */
function drawActiveTiles(
  ctx: CanvasRenderingContext2D,
  geo: FieldGeometry,
  tiles: ActiveTile[],
  now: number,
): void {
  const { ox, oy, cell, size } = geo;
  if (!tiles.length) return;
  ctx.save();
  for (const tile of tiles) {
    const px = ox + tile.x * cell;
    const py = oy + (size - 1 - tile.y) * cell;
    const inset = Math.max(1.5, cell * 0.065);
    const cut = Math.max(2, Math.min(7, cell * 0.09));
    const w = cell - inset * 2;
    if (w <= 2) continue;
    const pulse = 0.72 + 0.2 * Math.sin(now * 0.011 + tile.x * 1.7 + tile.y * 2.3);
    ctx.save();
    ctx.shadowColor = 'rgba(255, 244, 200, 0.55)';
    ctx.shadowBlur = Math.min(10, cell * 0.16);
    chamferPath(ctx, px + inset, py + inset, w, w, cut);
    ctx.strokeStyle = `rgba(255, 250, 232, ${pulse.toFixed(3)})`;
    ctx.lineWidth = Math.max(1.4, Math.min(2.6, cell * 0.028));
    ctx.stroke();
    ctx.restore();
    // Small corner ticks make the outline read at tiny cell sizes.
    const tick = Math.max(2.4, Math.min(5.5, cell * 0.07));
    ctx.strokeStyle = 'rgba(255, 246, 214, 0.95)';
    ctx.lineWidth = Math.max(1.6, Math.min(3, cell * 0.032));
    ctx.beginPath();
    ctx.moveTo(px + inset, py + inset + tick);
    ctx.lineTo(px + inset, py + inset);
    ctx.lineTo(px + inset + tick, py + inset);
    ctx.moveTo(px + cell - inset - tick, py + inset);
    ctx.lineTo(px + cell - inset, py + inset);
    ctx.lineTo(px + cell - inset, py + inset + tick);
    ctx.moveTo(px + inset, py + cell - inset - tick);
    ctx.lineTo(px + inset, py + cell - inset);
    ctx.lineTo(px + inset + tick, py + cell - inset);
    ctx.moveTo(px + cell - inset - tick, py + cell - inset);
    ctx.lineTo(px + cell - inset, py + cell - inset);
    ctx.lineTo(px + cell - inset, py + cell - inset - tick);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Popups & hover
// ---------------------------------------------------------------------------

const POPUP_TONES: Record<string, { bg: string; border: string; text: string }> = {
  gain: { bg: 'rgba(38, 29, 12, 0.96)', border: 'rgba(255, 208, 98, 0.85)', text: '#ffe6a2' },
  tech: { bg: 'rgba(38, 29, 12, 0.96)', border: 'rgba(244, 219, 140, 0.85)', text: '#ffdf92' },
  magic: { bg: 'rgba(34, 22, 48, 0.96)', border: 'rgba(200, 158, 244, 0.7)', text: '#e8ccff' },
  warn: { bg: 'rgba(46, 27, 11, 0.96)', border: 'rgba(255, 140, 64, 0.8)', text: '#ffc58f' },
  info: { bg: 'rgba(30, 30, 30, 0.96)', border: 'rgba(244, 219, 140, 0.5)', text: '#f3efe4' },
};

function drawPopups(ctx: CanvasRenderingContext2D, geo: FieldGeometry, popups: Popup[], now: number, w: number, h: number): void {
  const visible = popups.filter((p) => now - p.start < p.life).slice(-14);
  for (let idx = 0; idx < visible.length; idx++) {
    const p = visible[idx];
    const age = clamp((now - p.start) / p.life, 0, 1);
    const alpha = age < 0.1 ? age / 0.1 : age > 0.72 ? Math.max(0, 1 - (age - 0.72) / 0.28) : 1;
    if (alpha <= 0.01) continue;
    const tone = POPUP_TONES[p.tone] ?? POPUP_TONES.info;
    const fontSize = clamp(w * 0.031, 11.5, 14);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `700 ${fontSize}px "DejaVu Sans", "Space Grotesk Variable", system-ui, sans-serif`;
    const textW = ctx.measureText(p.text).width;
    const textH = fontSize * 1.5;
    const padX = 11;
    const boxW = textW + padX * 2;
    const boxH = textH + 5;
    const anchorX = geo.ox + (p.tx + 0.5) * geo.cell;
    const anchorY = geo.oy + (geo.size - 1 - p.ty + 0.5) * geo.cell - geo.cell * 0.2;
    const rise = 12 + (1 - Math.pow(1 - age, 2)) * 28;
    const bx = clamp(anchorX - boxW / 2, 8, Math.max(8, w - boxW - 8));
    const by = clamp(anchorY - rise - boxH - p.slot * (boxH + 5), 8, Math.max(8, h - boxH - 8));
    const scale = age < 0.12 ? 0.86 + (age / 0.12) * 0.14 : 1;
    ctx.translate(bx + boxW / 2, by + boxH / 2);
    ctx.scale(scale, scale);
    ctx.translate(-(bx + boxW / 2), -(by + boxH / 2));
    ctx.shadowColor = 'rgba(20, 12, 4, 0.5)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    chamferPath(ctx, bx, by, boxW, boxH, Math.min(8, boxH * 0.36));
    ctx.fillStyle = tone.bg;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = tone.border;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = tone.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, bx + boxW / 2, by + boxH / 2 + 0.5);
    ctx.restore();
  }
}

function drawHover(ctx: CanvasRenderingContext2D, geo: FieldGeometry, hover: { x: number; y: number }): void {
  const { ox, oy, cell, size } = geo;
  const px = ox + hover.x * cell;
  const py = oy + (size - 1 - hover.y) * cell;
  const inset = Math.max(1.2, cell * 0.035);
  const cut = Math.min(8, cell * 0.08);
  ctx.save();
  chamferPath(ctx, px + inset, py + inset, cell - inset * 2, cell - inset * 2, cut);
  ctx.fillStyle = 'rgba(255, 238, 176, 0.13)';
  ctx.fill();
  ctx.shadowColor = 'rgba(255, 220, 130, 0.55)';
  ctx.shadowBlur = Math.min(14, cell * 0.2);
  ctx.strokeStyle = 'rgba(255, 240, 190, 0.96)';
  ctx.lineWidth = Math.max(1.6, Math.min(3, cell * 0.035));
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  const pip = Math.max(1.6, Math.min(3.2, cell * 0.03));
  const c = inset + cut * 0.12;
  for (const [dx, dy] of [
    [c, c],
    [cell - c, c],
    [c, cell - c],
    [cell - c, cell - c],
  ]) {
    diamond(ctx, px + dx, py + dy, pip, pip, 'rgba(255, 233, 166, 0.98)');
  }
  ctx.restore();
}

interface PumpkinCluster {
  x0: number;
  y0: number;
  k: number;
  trigger: number;
}

/** One giant ribbed pumpkin spanning a square cluster of ripe pumpkins. */
function drawMegaPumpkin(
  ctx: CanvasRenderingContext2D,
  geo: FieldGeometry,
  c: PumpkinCluster,
  seed: number,
): void {
  const w = c.k * geo.cell;
  const px = geo.ox + c.x0 * geo.cell;
  const py = geo.oy + (geo.size - c.y0 - c.k) * geo.cell;
  const cx = px + w / 2;
  const cy = py + w * 0.5 + w * 0.012;
  const rx = w * 0.47;
  const ry = w * 0.445;
  lowShadow(ctx, cx + w * 0.02, cy + ry * 0.98, rx * 0.94, ry * 0.2, 'rgba(46, 24, 6, 0.42)');
  drawRibbedPumpkin(ctx, cx, cy, rx, ry, Math.max(18, c.k * 6), PAL.pumpkin, seed * 2.3 + 0.4, true);
}

// ---------------------------------------------------------------------------
// Sprite cache & static backdrop
// ---------------------------------------------------------------------------

const sprites = new Map<string, HTMLCanvasElement>();

/** Paints `s×s` CSS pixels once at the current DPR and memoises the canvas. */
function cachedBox(
  key: string,
  w: number,
  h: number,
  dpr: number,
  paint: (g: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const k = `${key}|${w}|${h}|${dpr}`;
  let c = sprites.get(k);
  if (!c) {
    if (sprites.size > 1500) sprites.clear(); // also drops stale sizes after a resize
    c = document.createElement('canvas');
    c.width = Math.ceil(w * dpr);
    c.height = Math.ceil(h * dpr);
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    paint(g);
    sprites.set(k, c);
  }
  return c;
}

function cached(
  key: string,
  s: number,
  dpr: number,
  paint: (g: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  return cachedBox(key, s, s, dpr, paint);
}

const blit = (
  ctx: CanvasRenderingContext2D,
  c: HTMLCanvasElement,
  x: number,
  y: number,
  dpr: number,
): void => {
  ctx.drawImage(c, x, y, c.width / dpr, c.height / dpr);
};

/** Cached ground tile: seasonal colours × terrain patterns × 5 moisture steps × 2 parity. */
function groundSprite(
  tile: Tile,
  x: number,
  y: number,
  s: number,
  dpr: number,
  season: Season,
): HTMLCanvasElement {
  const parity = (x + y) % 2;
  const v = (x * 7 + y * 3) % 4; // 4 tuft/pebble variations
  const water = Math.round(clamp(tile.water, 0, 1) * 4) / 4; // matches the 4-pip gauge
  return cached(
    `g|${season}|${tile.ground}|${parity}|${v}|${water}|${!!tile.plant}|ga${groundArtVersion()}`,
    s,
    dpr,
    (g) => drawGround(g, 0, 0, v * 2, parity, s, { ...tile, water }, 0, season),
  );
}

/** Cached crop sprite: 8 growth stages × 4 seed variants; `now` is frozen. */
function plantSprite(
  d: Omit<PlantDraw, 'ctx' | 'seed' | 'now'>,
  seed: number,
  dpr: number,
): HTMLCanvasElement {
  const prog = Math.round(d.prog * 8) / 8; // 8 growth stages
  const v = Math.floor(seed * 4);
  const key = `p|${d.plant.kind}|${d.plant.variant}|${prog}|${d.mature}|${v}`;
  return cached(key, d.s, dpr, (g) => {
    g.translate(d.s / 2, d.s / 2);
    drawPlant(g, { ...d, prog, ctx: g, seed: (v + 0.5) / 4, now: 0 });
  });
}

let bg: HTMLCanvasElement | undefined;
let bgKey = '';

/** Backdrop + chamfered field frame are static per size/DPR/season; drop the per-frame shadow blur. */
function drawStatic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  geo: FieldGeometry,
  dpr: number,
  season: Season = 'summer',
): void {
  const key = `${w}|${h}|${geo.size}|${dpr}|${season}|fa${frameArtVersion()}`;
  if (!bg || key !== bgKey) {
    bg = document.createElement('canvas');
    bg.width = Math.round(w * dpr);
    bg.height = Math.round(h * dpr);
    const g = bg.getContext('2d')!;
    g.scale(dpr, dpr);
    drawBackdrop(g, w, h, 0);
    drawFieldFrame(g, geo, season);
    bgKey = key;
  }
  ctx.drawImage(bg, 0, 0, w, h);
}

// ---------------------------------------------------------------------------
// Field atmosphere: inner ambient occlusion, sunlight wash & drifting clouds
// ---------------------------------------------------------------------------

let atmo: HTMLCanvasElement | undefined;
let atmoKey = '';

/**
 * Cached full-canvas light pass drawn over the tiles and crops: soft inner
 * shadow where the slab rim meets the recessed field, a warm sun wash from the
 * top-left and a cool falloff to the bottom-right. One drawImage per frame.
 */
function drawFieldAtmosphere(
  ctx: CanvasRenderingContext2D,
  geo: FieldGeometry,
  width: number,
  height: number,
  dpr: number,
  season: Season,
): void {
  const key = `${width}|${height}|${dpr}|${season}|${geo.ox.toFixed(2)}|${geo.oy.toFixed(2)}|${geo.field.toFixed(2)}`;
  if (!atmo || key !== atmoKey) {
    atmo = document.createElement('canvas');
    atmo.width = Math.round(width * dpr);
    atmo.height = Math.round(height * dpr);
    const g = atmo.getContext('2d')!;
    g.scale(dpr, dpr);
    const { ox, oy, field } = geo;
    g.save();
    g.beginPath();
    g.rect(ox, oy, field, field);
    g.clip();

    // Contact shadow cast inward by the raised rim (stronger top/left).
    const ao = field * 0.068;
    let gr = g.createLinearGradient(0, oy, 0, oy + ao);
    gr.addColorStop(0, 'rgba(22, 13, 5, 0.36)');
    gr.addColorStop(0.45, 'rgba(22, 13, 5, 0.13)');
    gr.addColorStop(1, 'rgba(22, 13, 5, 0)');
    g.fillStyle = gr;
    g.fillRect(ox, oy, field, ao);

    gr = g.createLinearGradient(ox, 0, ox + ao, 0);
    gr.addColorStop(0, 'rgba(22, 13, 5, 0.27)');
    gr.addColorStop(0.45, 'rgba(22, 13, 5, 0.1)');
    gr.addColorStop(1, 'rgba(22, 13, 5, 0)');
    g.fillStyle = gr;
    g.fillRect(ox, oy, ao, field);

    gr = g.createLinearGradient(ox + field, 0, ox + field - ao, 0);
    gr.addColorStop(0, 'rgba(16, 24, 32, 0.22)');
    gr.addColorStop(0.45, 'rgba(16, 24, 32, 0.08)');
    gr.addColorStop(1, 'rgba(16, 24, 32, 0)');
    g.fillStyle = gr;
    g.fillRect(ox + field - ao, oy, ao, field);

    gr = g.createLinearGradient(0, oy + field, 0, oy + field - ao);
    gr.addColorStop(0, 'rgba(16, 24, 32, 0.26)');
    gr.addColorStop(0.45, 'rgba(16, 24, 32, 0.09)');
    gr.addColorStop(1, 'rgba(16, 24, 32, 0)');
    g.fillStyle = gr;
    g.fillRect(ox, oy + field - ao, field, ao);

    // Golden sunlight from the top-left, cool shade bottom-right.
    gr = g.createLinearGradient(ox, oy, ox + field, oy + field);
    gr.addColorStop(0, 'rgba(255, 228, 152, 0.13)');
    gr.addColorStop(0.42, 'rgba(255, 228, 152, 0)');
    gr.addColorStop(0.62, 'rgba(12, 24, 38, 0)');
    gr.addColorStop(1, 'rgba(12, 24, 38, 0.12)');
    g.fillStyle = gr;
    g.fillRect(ox, oy, field, field);
    g.restore();
    atmoKey = key;
  }
  ctx.drawImage(atmo, 0, 0, width, height);
}

let cloudBlob: HTMLCanvasElement | undefined;

/** Soft radial cloud shadow, rendered once at low resolution. */
function cloudShadowSprite(): HTMLCanvasElement {
  if (!cloudBlob) {
    cloudBlob = document.createElement('canvas');
    cloudBlob.width = 256;
    cloudBlob.height = 160;
    const g = cloudBlob.getContext('2d')!;
    const grad = g.createRadialGradient(128, 80, 6, 128, 80, 124);
    grad.addColorStop(0, 'rgba(14, 24, 34, 0.52)');
    grad.addColorStop(0.52, 'rgba(14, 24, 34, 0.27)');
    grad.addColorStop(1, 'rgba(14, 24, 34, 0)');
    g.save();
    g.translate(128, 80);
    g.scale(1, 0.62);
    g.translate(-128, -80);
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 160);
    g.restore();
  }
  return cloudBlob;
}

/** Two slow cloud shadows drifting across the field (static with reduce motion). */
function drawCloudShadows(
  ctx: CanvasRenderingContext2D,
  geo: FieldGeometry,
  now: number,
): void {
  const { ox, oy, field } = geo;
  const reduced = typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';
  const t = reduced ? 0 : now;
  const blob = cloudShadowSprite();
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, field, field);
  ctx.clip();
  const shadows = [
    { phase: 0.06, y: 0.3, w: 0.58, h: 0.34, speed: 0.0000072, alpha: 0.3 },
    { phase: 0.52, y: 0.68, w: 0.64, h: 0.36, speed: 0.0000048, alpha: 0.24 },
  ];
  for (let i = 0; i < shadows.length; i++) {
    const sh = shadows[i];
    const u = ((sh.phase + t * sh.speed) % 1.36) - 0.18;
    const cx = ox + u * field;
    const cy = oy + (sh.y + 0.05 * Math.sin(t * 0.0000026 + i * 2.1 + sh.phase * 7)) * field;
    const w = field * sh.w;
    const h = field * sh.h;
    ctx.globalAlpha = sh.alpha;
    ctx.drawImage(blob, cx - w / 2, cy - h / 2, w, h);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Seasonal ambient particles & speech bubble
// ---------------------------------------------------------------------------

interface SeasonFx {
  count: number;
  colors: string[];
  fall: number;
  sway: number;
  size: number;
  leaf: boolean;
}

/** Cheap drifting particles for the non-summer seasons (summer stays clean). */
const SEASON_FX: Record<Exclude<Season, 'summer'>, SeasonFx> = {
  spring: {
    count: 14,
    colors: ['#ffd9e8', '#f7a8c8', '#ffffff', '#ffe9c9'],
    fall: 0.000022,
    sway: 0.06,
    size: 0.011,
    leaf: true,
  },
  autumn: {
    count: 15,
    colors: ['#e0973a', '#c86428', '#f0c15a', '#a84a20'],
    fall: 0.000036,
    sway: 0.085,
    size: 0.016,
    leaf: true,
  },
  winter: {
    count: 36,
    colors: ['#ffffff', '#e8f3fb', '#cfe3f1'],
    fall: 0.000027,
    sway: 0.04,
    size: 0.008,
    leaf: false,
  },
};

function drawSeasonFx(
  ctx: CanvasRenderingContext2D,
  geo: FieldGeometry,
  season: Season,
  now: number,
): void {
  if (season === 'summer') return;
  const fx = SEASON_FX[season];
  const { ox, oy, field } = geo;
  const reduced = typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';
  const t = reduced ? 0 : now;
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, field, field);
  ctx.clip();
  for (let i = 0; i < fx.count; i++) {
    const speed = 0.75 + hash01(i * 7 + 1, 13) * 0.7;
    const phase = hash01(i * 5 + 3, 29);
    const baseX = hash01(i * 11 + 2, 41);
    const yNorm = (phase + t * fx.fall * speed) % 1;
    const xNorm = (((baseX + Math.sin(t * 0.0007 * speed + i * 1.9) * fx.sway) % 1) + 1) % 1;
    const px = ox + xNorm * field;
    const py = oy + yNorm * field;
    const size = field * fx.size * (0.75 + hash01(i * 3 + 9, 7) * 0.6);
    const color = fx.colors[i % fx.colors.length];
    ctx.globalAlpha = season === 'winter' ? 0.86 : 0.8;
    if (fx.leaf) {
      const rot = t * 0.0012 * speed + i;
      const dx = Math.cos(rot) * size;
      const dy = Math.sin(rot) * size * 0.55;
      poly(ctx, [[px, py - size * 0.8], [px + dx, py], [px, py + size * 0.8], [px - dx, py]], color);
    } else {
      diamond(ctx, px, py, size, size * (0.72 + 0.18 * Math.sin(t * 0.002 + i)), color);
    }
  }
  ctx.restore();
}

function wrapBubbleText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const attempt = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(attempt).width > maxW) {
      lines.push(line);
      line = word;
    } else {
      line = attempt;
    }
  }
  if (line) lines.push(line);
  if (lines.length > 3) {
    lines.length = 3;
    let last = lines[2];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    lines[2] = `${last}…`;
  }
  return lines;
}

/**
 * Drone speech bubble — ported from the Electron edition's bubble attached to
 * the drone. Drawn as chamfered cream paper with a dark outline, a gold top
 * stripe and a tail pointing at the lead drone. Clamped inside the canvas.
 */
function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  geo: FieldGeometry,
  drones: DrawDrone[],
  text: string,
  width: number,
  height: number,
): void {
  const trimmed = text.trim();
  if (!trimmed) return;
  const lead = drones.find((d) => d.id === 0) ?? drones[0];
  const { ox, oy, cell, size } = geo;
  const tx = lead ? lead.fx ?? lead.x : (size - 1) / 2;
  const ty = lead ? lead.fy ?? lead.y : size / 2;
  const ds = droneDestSize(cell);
  const droneX = ox + (tx + 0.5) * cell;
  const droneY =
    oy + (size - 1 - ty + 0.5) * cell - ds * 0.13 - clamp(lead?.lift ?? 0, 0, 1.5) * ds * 0.4;
  const r = ds * 0.34;

  ctx.save();
  const fs = width < 380 ? 10.5 : 11.5;
  ctx.font = `700 ${fs}px "JetBrains Mono Variable", ui-monospace, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const maxW = Math.min(280, Math.max(120, width - 28));
  const lines = wrapBubbleText(ctx, trimmed, maxW - 22);
  const textW = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
  const lh = fs * 1.38;
  const padX = 11;
  const padY = 8;
  const bw = Math.min(maxW, textW + padX * 2);
  const bh = lines.length * lh + padY * 2;
  const bx = clamp(droneX - bw / 2, 6, Math.max(6, width - bw - 6));
  let by = droneY - r * 2.3 - bh;
  let above = true;
  if (by < 6) {
    above = false;
    by = droneY + r * 2.1;
  }
  by = clamp(by, 6, Math.max(6, height - bh - 6));
  const tailBaseY = above ? by + bh : by;
  const tailTipX = clamp(droneX, bx + 16, bx + bw - 16);
  const tailTipY = above ? Math.max(by + bh + 12, droneY - r * 1.2) : Math.min(by - 12, droneY + r * 1.2);

  // Tail first so the bubble body hides the shared edge cleanly.
  ctx.beginPath();
  ctx.moveTo(tailTipX - 7, tailBaseY);
  ctx.lineTo(tailTipX + 7, tailBaseY);
  ctx.lineTo(tailTipX, tailTipY);
  ctx.closePath();
  ctx.fillStyle = '#f7efdc';
  ctx.fill();
  ctx.strokeStyle = '#2b2b2b';
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Cream paper note with soft shadow.
  const cut = 6;
  ctx.save();
  ctx.shadowColor = 'rgba(10, 20, 28, 0.45)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  chamferPath(ctx, bx, by, bw, bh, cut);
  ctx.fillStyle = '#f7efdc';
  ctx.fill();
  ctx.restore();
  chamferPath(ctx, bx, by, bw, bh, cut);
  ctx.strokeStyle = '#2b2b2b';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Gold accent stripe along the top edge.
  ctx.save();
  chamferPath(ctx, bx, by, bw, bh, cut);
  ctx.clip();
  ctx.fillStyle = 'rgba(244, 201, 93, 0.62)';
  ctx.fillRect(bx, by, bw, 4);
  ctx.restore();

  ctx.fillStyle = '#242424';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], bx + padX, by + padY + lh * (i + 0.5) + 1);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

export function sanitizeDrones(drones: DrawDrone[], size: number): DrawDrone[] {
  return drones.filter(
    (d) =>
      Number.isFinite(d.x) &&
      Number.isFinite(d.y) &&
      d.x >= 0 &&
      d.y >= 0 &&
      d.x < size &&
      d.y < size,
  );
}

function drawScene2D(input: SceneInput): void {
  const { ctx, width, height, now, state } = input;
  ctx.clearRect(0, 0, width, height);
  const size = state.size;
  const season = input.season ?? 'summer';
  const geo = getGeometry(width, height, size);
  const dpr = ctx.getTransform().a || 1;
  const turn = ((Math.round(input.rotation ?? 0) % 4) + 4) % 4;
  ctx.save();
  if (turn !== 0) {
    ctx.translate(width / 2, height / 2);
    ctx.rotate((turn * Math.PI) / 2);
    ctx.translate(-width / 2, -height / 2);
  }
  drawStatic(ctx, width, height, geo, dpr, season);

  const { ox, oy, cell } = geo;
  // Keep live sway/twinkle on 1×1–4×4 fields; bigger fields blit cached
  // sprites so 8×8–32×32 farms stay cheap to paint.
  const useSprites = size > 4;

  // Ground pass, then plant pass so tall plants can overlap tile edges cleanly.
  for (let i = 0; i < state.tiles.length; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    const px = ox + x * cell;
    const py = oy + (size - 1 - y) * cell;
    const tile = state.tiles[i];
    if (useSprites) {
      blit(ctx, groundSprite(tile, x, y, cell, dpr, season), px, py, dpr);
    } else {
      drawGround(ctx, px, py, x, y, cell, tile, now, season);
    }
  }

  // Fuse neighbouring ripe pumpkins into giant square pumpkins, mirroring
  // the harvest cluster rule.
  const ripePumpkin = new Uint8Array(state.tiles.length);
  const maxClusterK = Math.min(size, 8);
  if (size > 1 && maxClusterK >= 2) {
    for (let i = 0; i < state.tiles.length; i++) {
      const plant = state.tiles[i].plant;
      if (plant?.kind !== 'pumpkin') continue;
      if (tileEffectiveProgress(plant, i, input).mature) ripePumpkin[i] = 1;
    }
  }
  const covered = new Uint8Array(state.tiles.length);
  const triggerAt = new Map<number, PumpkinCluster>();
  if (size > 1) {
    for (let k = Math.min(maxClusterK, Math.floor(Math.sqrt(state.tiles.length))); k >= 2; k--) {
      for (let y0 = 0; y0 + k <= size; y0++) {
        for (let x0 = 0; x0 + k <= size; x0++) {
          let ok = true;
          for (let dy = 0; dy < k && ok; dy++) {
            for (let dx = 0; dx < k; dx++) {
              const idx = (y0 + dy) * size + (x0 + dx);
              if (!ripePumpkin[idx] || covered[idx]) {
                ok = false;
                break;
              }
            }
          }
          if (!ok) continue;
          for (let dy = 0; dy < k; dy++) {
            for (let dx = 0; dx < k; dx++) covered[(y0 + dy) * size + (x0 + dx)] = 1;
          }
          const trigger = (y0 + k - 1) * size + (x0 + k - 1);
          triggerAt.set(trigger, { x0, y0, k, trigger });
        }
      }
    }
  }

  for (let i = 0; i < state.tiles.length; i++) {
    const tile = state.tiles[i];
    if (covered[i]) {
      const cluster = triggerAt.get(i);
      if (cluster) {
        const seed = hash01(cluster.x0 * 3 + 1, cluster.y0 * 5 + 2);
        drawMegaPumpkin(ctx, geo, cluster, seed);
      }
      continue;
    }
    if (!tile.plant) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    const px = ox + x * cell;
    const py = oy + (size - 1 - y) * cell;
    const p = tileEffectiveProgress(tile.plant, i, input);
    const seed = hash01(x * 3 + 1, y * 5 + 2);
    const rich = cell >= 86;
    const detail = cell >= 26;
    const tiny = cell < 21;
    // Blender-baked 3D crop sprite with its projected ground shadow.
    const atlas = plantAtlas(tile.plant.kind);
    if (atlas) {
      const vCount = plantVariantCount(tile.plant.kind);
      const variant = vCount > 1 ? Math.min(vCount - 1, Math.floor(seed * vCount)) : 0;
      drawPlantArt({
        ctx,
        kind: tile.plant.kind,
        atlas,
        variant,
        stage: plantStageColumn(p.prog),
        px,
        py,
        cell,
        seed,
        prog: p.prog,
        mature: p.mature,
        now,
        live: !useSprites,
        dpr,
        detail,
        tiny,
      });
      continue;
    }
    // Treasure stays live for its sparkle; every other crop
    // can be painted once into a sprite and blitted.
    if (useSprites && tile.plant.kind !== 'treasure') {
      blit(
        ctx,
        plantSprite(
          { s: cell, plant: tile.plant, prog: p.prog, mature: p.mature, rich, detail, tiny },
          seed,
          dpr,
        ),
        px,
        py,
        dpr,
      );
      continue;
    }
    ctx.save();
    // Clip each plant to its tile so overlapping bases stay tidy.
    ctx.beginPath();
    ctx.rect(px, py, cell + 0.5, cell + 0.5);
    ctx.clip();
    ctx.translate(px + cell / 2, py + cell / 2);
    drawPlant(ctx, {
      ctx,
      s: cell,
      plant: tile.plant,
      prog: p.prog,
      mature: p.mature,
      seed,
      now,
      rich,
      detail,
      tiny,
    });
    ctx.restore();
  }

  // Light pass over tiles + crops, then slow drifting cloud shadows.
  drawFieldAtmosphere(ctx, geo, width, height, dpr, season);
  drawCloudShadows(ctx, geo, now);

  if (input.activeTiles && input.activeTiles.length) {
    drawActiveTiles(ctx, geo, input.activeTiles, now);
  }

  // Seasonal weather drifts across the field above the crops.
  if (season !== 'summer') drawSeasonFx(ctx, geo, season, now);

  const drones = sanitizeDrones(input.drones, size);
  // Draw helper drones first and the lead drone last so it stays readable.
  const sorted = [...drones].sort((a, b) => (a.id === 0 ? 1 : 0) - (b.id === 0 ? 1 : 0));
  for (const drone of sorted) drawDrone(ctx, geo, drone, now);

  if (input.bubble) drawSpeechBubble(ctx, geo, drones, input.bubble, width, height);

  if (input.hover) drawHover(ctx, geo, input.hover);
  if (input.animatePopups && input.popups.length) {
    drawPopups(ctx, geo, input.popups, now, width, height);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// True 3D map view: perspective-projected ground slab with billboard crops,
// props and drones. Pure Canvas 2D — no WebGL or three.js.
// ---------------------------------------------------------------------------

export interface MapView {
  /** Rotation around the vertical axis, radians (clockwise from top). */
  yaw: number;
  /** Tilt away from straight top-down, radians (0..~1.15). */
  tilt: number;
  /** User zoom multiplier (0.65..1.45). */
  zoom: number;
}

export const DEFAULT_MAP_VIEW: MapView = { yaw: -0.17, tilt: 0.62, zoom: 1.02 };

const MAP3D_WORLD = 640;
const MAP3D_CAM_D = 3.05;
const MAP3D_STRIP_H = 6;

interface ProjectedPoint {
  x: number;
  y: number;
  /** Transformed depth: smaller is farther, larger is closer. */
  depth: number;
  /** Screen pixels per normalised board unit (board spans 2 units). */
  unit: number;
  /** Perspective factor. */
  persp: number;
}

interface MapProjector {
  worldGeo: FieldGeometry;
  worldSize: number;
  yaw: number;
  tilt: number;
  thickness: number;
  width: number;
  height: number;
  fit: number;
  tx: number;
  ty: number;
  bounds: { x0: number; y0: number; x1: number; y1: number };
  projectWorld: (wx: number, wy: number, zWorld?: number) => ProjectedPoint;
  projectTile: (tx: number, ty: number, continuous?: boolean) => ProjectedPoint;
  cellPx: (unit: number) => number;
}

function makeMapProjector(
  width: number,
  height: number,
  size: number,
  view: MapView,
): MapProjector {
  const worldSize = MAP3D_WORLD;
  const worldGeo = getGeometry(worldSize, worldSize, size);
  const yaw = view.yaw;
  const tilt = clamp(view.tilt, 0.04, 1.16);
  const zoom = clamp(view.zoom, 0.65, 1.45);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const thickness = clamp(worldGeo.field * 0.072, 7, 30);
  const tNorm = (thickness * 2) / worldSize;

  const raw = (X: number, Y: number, Z: number) => {
    const x1 = X * cy - Y * sy;
    const y1 = X * sy + Y * cy;
    const y2 = y1 * ct - Z * st;
    const z2 = y1 * st + Z * ct;
    const f = MAP3D_CAM_D / Math.max(0.2, MAP3D_CAM_D - z2);
    return { rx: x1 * f, ry: y2 * f, f, z2 };
  };

  // Fit the full slab (top face + extruded walls) inside the canvas.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [X, Y] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    for (const Z of [0, -tNorm]) {
      const r = raw(X, Y, Z);
      if (r.rx < minX) minX = r.rx;
      if (r.rx > maxX) maxX = r.rx;
      if (r.ry < minY) minY = r.ry;
      if (r.ry > maxY) maxY = r.ry;
    }
  }
  const padX = width * 0.045;
  const padTop = height * 0.1;
  const padBottom = height * 0.05;
  const availW = Math.max(40, width - padX * 2);
  const availH = Math.max(40, height - padTop - padBottom);
  const fit =
    Math.min(availW / Math.max(0.001, maxX - minX), availH / Math.max(0.001, maxY - minY)) *
    zoom;
  const tx = padX + availW / 2 - ((minX + maxX) / 2) * fit;
  const ty = padTop + availH / 2 - ((minY + maxY) / 2) * fit;

  const projectWorld = (wx: number, wy: number, zWorld = 0): ProjectedPoint => {
    const X = (wx / worldSize - 0.5) * 2;
    const Y = (wy / worldSize - 0.5) * 2;
    const Z = (zWorld * 2) / worldSize;
    const r = raw(X, Y, Z);
    return {
      x: tx + r.rx * fit,
      y: ty + r.ry * fit,
      depth: r.z2,
      unit: fit * r.f,
      persp: r.f,
    };
  };

  const projectTile = (tileX: number, tileY: number, _continuous = false): ProjectedPoint => {
    const wx = worldGeo.ox + (tileX + 0.5) * worldGeo.cell;
    const wy = worldGeo.oy + (size - 1 - tileY + 0.5) * worldGeo.cell;
    return projectWorld(wx, wy, 0);
  };

  const cellPx = (unit: number) => (worldGeo.cell * 2 * unit) / worldSize;

  return {
    worldGeo,
    worldSize,
    yaw,
    tilt,
    thickness,
    width,
    height,
    fit,
    tx,
    ty,
    bounds: {
      x0: tx + minX * fit,
      y0: ty + minY * fit,
      x1: tx + maxX * fit,
      y1: ty + maxY * fit,
    },
    projectWorld,
    projectTile,
    cellPx,
  };
}

/** Maps a canvas pointer position to a logical tile through the 3D camera. */
export function mapViewTileFromPoint(
  mx: number,
  my: number,
  width: number,
  height: number,
  size: number,
  view: MapView,
): { x: number; y: number } | null {
  const proj = makeMapProjector(width, height, size, view);
  const tilt = proj.tilt;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const rx = (mx - proj.tx) / proj.fit;
  const ry = (my - proj.ty) / proj.fit;
  const denom = ct * MAP3D_CAM_D + ry * st;
  if (Math.abs(denom) < 1e-6) return null;
  const y1 = (ry * MAP3D_CAM_D) / denom;
  const x1 = (rx * (MAP3D_CAM_D - y1 * st)) / MAP3D_CAM_D;
  const cy = Math.cos(view.yaw);
  const sy = Math.sin(view.yaw);
  const X = x1 * cy + y1 * sy;
  const Y = -x1 * sy + y1 * cy;
  const wx = (X / 2 + 0.5) * proj.worldSize;
  const wy = (Y / 2 + 0.5) * proj.worldSize;
  return tileFromPoint(wx, wy, proj.worldGeo);
}

function map3dGroundSignature(state: GameState): string {
  let sig = 0;
  for (const tile of state.tiles) {
    const water = Math.round(clamp(tile.water, 0, 1) * 4);
    const bit = (tile.ground === 'soil' ? 1 : 0) + water * 2;
    sig = (Math.imul(sig, 31) + bit) | 0;
  }
  return `${state.size}:${sig.toString(36)}`;
}

let world3dCanvas: HTMLCanvasElement | undefined;
let world3dKey = '';

function getWorld3DCanvas(state: GameState, season: Season): HTMLCanvasElement {
  const key = `${map3dGroundSignature(state)}|${season}|${groundArtVersion()}|${frameArtVersion()}`;
  if (world3dCanvas && world3dKey === key) return world3dCanvas;
  const W = MAP3D_WORLD;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = W;
  const g = canvas.getContext('2d')!;
  const size = state.size;
  const geo = getGeometry(W, W, size);
  const P = SEASON_GROUND[season];

  // Farmyard apron: seasonal meadow surrounding the field slab.
  g.fillStyle = P.grassBaseA0;
  g.fillRect(0, 0, W, W);
  const grassImg = fieldArt(season, 'grass');
  if (grassImg) {
    const tilePx = clamp(geo.cell * 0.62, 54, 96);
    const scale = tilePx / (grassImg.naturalWidth * 0.5);
    g.save();
    const pat = g.createPattern(grassImg, 'repeat');
    if (pat) {
      g.translate(W * 0.5, W * 0.5);
      g.rotate(-0.035);
      g.scale(scale, scale);
      g.translate(-W * 0.5, -W * 0.5);
      g.fillStyle = pat;
      g.fillRect(-W, -W, W * 3, W * 3);
    }
    g.restore();
    const wash = g.createRadialGradient(W * 0.5, W * 0.48, W * 0.1, W * 0.5, W * 0.5, W * 0.7);
    wash.addColorStop(0, 'rgba(255, 244, 200, 0.08)');
    wash.addColorStop(0.68, 'rgba(0, 0, 0, 0)');
    wash.addColorStop(1, 'rgba(10, 20, 12, 0.28)');
    g.fillStyle = wash;
    g.fillRect(0, 0, W, W);
  } else {
    g.fillStyle = P.grassBaseA1;
    g.fillRect(0, 0, W, W);
  }

  // Scattered apron details: tufts, flowers, pebbles around the border.
  const rim = clamp(geo.field * 0.016, 3.5, 8);
  const outer = { x0: geo.ox - rim, y0: geo.oy - rim, x1: geo.ox + geo.field + rim, y1: geo.oy + geo.field + rim };
  const borderDetails = 46;
  for (let i = 0; i < borderDetails; i++) {
    const sidePick = i % 4;
    let wx = 0;
    let wy = 0;
    if (sidePick === 0) {
      wx = hash01(i * 7 + 1, 5) * W;
      wy = hash01(i * 3 + 2, 11) * Math.max(12, outer.y0 - 2);
    } else if (sidePick === 1) {
      wx = hash01(i * 5 + 4, 17) * W;
      wy = outer.y1 + 2 + hash01(i * 9 + 3, 23) * Math.max(12, W - outer.y1 - 4);
    } else if (sidePick === 2) {
      wx = hash01(i * 11 + 6, 29) * Math.max(12, outer.x0 - 2);
      wy = hash01(i * 13 + 7, 31) * W;
    } else {
      wx = outer.x1 + 2 + hash01(i * 15 + 8, 37) * Math.max(12, W - outer.x1 - 4);
      wy = hash01(i * 17 + 9, 41) * W;
    }
    const r = 2.5 + hash01(i * 19, 43) * 4.2;
    const kind = i % 5;
    if (kind === 0) {
      // Flower cluster
      const petalColors =
        season === 'spring'
          ? ['#ffd0e0', '#fff2b0', '#ffffff', '#ffb3d1']
          : season === 'autumn'
            ? ['#f4a640', '#e9c15a', '#d97a37', '#ffe6a0']
            : season === 'winter'
              ? ['#ffffff', '#dcecf7', '#c8deef']
              : ['#fff4c8', '#ffd166', '#f7a8c8', '#ffffff'];
      const petals = 5;
      const col = petalColors[i % petalColors.length];
      for (let k = 0; k < petals; k++) {
        const a = (k / petals) * TAU + i;
        const px = wx + Math.cos(a) * r * 1.1;
        const py = wy + Math.sin(a) * r * 0.72;
        diamond(g, px, py, r * 0.72, r * 0.54, col);
      }
      diamond(g, wx, wy, r * 0.46, r * 0.38, season === 'winter' ? '#f4f9fc' : '#f0b03a');
    } else if (kind === 1 || kind === 2) {
      // Grass tuft / clover
      const colA = P.bladeA;
      const colB = P.bladeB;
      for (let k = 0; k < 3; k++) {
        const dx = (k - 1) * r * 0.55;
        poly(
          g,
          [
            [wx + dx - r * 0.34, wy],
            [wx + dx + r * 0.34, wy],
            [wx + dx + (hash01(i + k, 3) - 0.5) * r * 0.7, wy - r * (1.2 + k * 0.3)],
          ],
          k % 2 ? colA : colB,
        );
      }
    } else if (kind === 3) {
      // Pebble
      poly(
        g,
        [
          [wx - r, wy + r * 0.35],
          [wx - r * 0.35, wy - r * 0.45],
          [wx + r * 0.55, wy - r * 0.3],
          [wx + r, wy + r * 0.4],
        ],
        season === 'winter' ? '#dbe6ee' : '#8b8f92',
      );
      poly(
        g,
        [
          [wx - r * 0.35, wy - r * 0.45],
          [wx + r * 0.55, wy - r * 0.3],
          [wx + r * 0.1, wy + r * 0.1],
        ],
        season === 'winter' ? '#f6fbff' : '#b8b6ac',
      );
    } else {
      // Seasonal leaf / snow tuft
      const col = season === 'winter' ? '#f6fbff' : season === 'autumn' ? '#d98a2f' : '#7eb33a';
      poly(
        g,
        [
          [wx, wy - r],
          [wx + r * 0.72, wy],
          [wx, wy + r * 0.55],
          [wx - r * 0.72, wy],
        ],
        col,
      );
    }
  }

  // Field frame top face (no baked front wall: the slab is extruded in 3D).
  drawFieldFrame(g, geo, season, { wall: false, ticks: false, shadow: false });

  // Ground tiles.
  for (let i = 0; i < state.tiles.length; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    const px = geo.ox + x * geo.cell;
    const py = geo.oy + (size - 1 - y) * geo.cell;
    const sprite = groundSprite(state.tiles[i], x, y, geo.cell, 1, season);
    g.drawImage(sprite, px, py, geo.cell, geo.cell);
  }

  drawFieldAtmosphere(g, geo, W, W, 1, season);

  world3dCanvas = canvas;
  world3dKey = key;
  return canvas;
}

let board3dCanvas: HTMLCanvasElement | undefined;
let board3dKey = '';

function getBoard3DCanvas(
  width: number,
  height: number,
  dpr: number,
  state: GameState,
  season: Season,
  view: MapView,
  proj: MapProjector,
): HTMLCanvasElement {
  const world = getWorld3DCanvas(state, season);
  const key =
    `${world3dKey}|${width}|${height}|${dpr}|${view.yaw.toFixed(4)}|${view.tilt.toFixed(4)}|` +
    `${view.zoom.toFixed(4)}|${proj.fit.toFixed(3)}|${proj.tx.toFixed(2)}|${proj.ty.toFixed(2)}`;
  if (board3dCanvas && board3dKey === key) return board3dCanvas;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  const g = canvas.getContext('2d')!;
  g.scale(dpr, dpr);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';

  const P = SEASON_FRAME[season];
  const W = MAP3D_WORLD;
  const size = state.size;

  // Soft ground shadow under the floating diorama slab.
  const b = proj.bounds;
  const cx = (b.x0 + b.x1) / 2;
  const cy = b.y1 - height * 0.018;
  const rx = (b.x1 - b.x0) * 0.52;
  g.save();
  g.translate(cx, cy);
  g.scale(1, 0.2);
  const shadowGrad = g.createRadialGradient(0, 0, rx * 0.18, 0, 0, rx);
  shadowGrad.addColorStop(0, 'rgba(5, 14, 20, 0.5)');
  shadowGrad.addColorStop(0.55, 'rgba(5, 14, 20, 0.28)');
  shadowGrad.addColorStop(1, 'rgba(5, 14, 20, 0)');
  g.fillStyle = shadowGrad;
  g.beginPath();
  g.arc(0, 0, rx, 0, TAU);
  g.fill();
  g.restore();

  // Extruded soil walls around all four board edges.
  const wallImg = fieldArt(season, 'wall');
  const corners: [number, number][] = [
    [0, 0],
    [W, 0],
    [W, W],
    [0, W],
  ];
  const edges = [0, 1, 2, 3].map((i) => {
    const a = corners[i];
    const c = corners[(i + 1) % 4];
    const topA = proj.projectWorld(a[0], a[1], 0);
    const topB = proj.projectWorld(c[0], c[1], 0);
    const botA = proj.projectWorld(a[0], a[1], -proj.thickness);
    const botB = proj.projectWorld(c[0], c[1], -proj.thickness);
    return {
      i,
      topA,
      topB,
      botA,
      botB,
      depth: (topA.depth + topB.depth) / 2,
    };
  });
  edges.sort((a, c) => a.depth - c.depth);

  for (const edge of edges) {
    const { topA, topB, botA, botB } = edge;
    // Skip fully degenerate edges.
    if (Math.abs(topA.x - topB.x) + Math.abs(topA.y - topB.y) < 0.2) continue;
    g.save();
    g.beginPath();
    g.moveTo(topA.x, topA.y);
    g.lineTo(topB.x, topB.y);
    g.lineTo(botB.x, botB.y);
    g.lineTo(botA.x, botA.y);
    g.closePath();
    g.clip();
    if (wallImg) {
      const iw = wallImg.naturalWidth;
      const ih = wallImg.naturalHeight;
      const ex = topB.x - topA.x;
      const ey = topB.y - topA.y;
      const dx = botA.x - topA.x;
      const dy = botA.y - topA.y;
      // Tile the baked cross-section along long edges.
      const edgeLen = Math.hypot(ex, ey);
      const repeats = Math.max(1, edgeLen / Math.max(26, (b.y1 - b.y0) * 0.16));
      for (let r = 0; r < Math.ceil(repeats); r++) {
        const t0 = r / repeats;
        const t1 = (r + 1) / repeats;
        const p0x = topA.x + ex * t0;
        const p0y = topA.y + ey * t0;
        const p1x = topA.x + ex * t1;
        const p1y = topA.y + ey * t1;
        const a = (p1x - p0x) / iw;
        const bb = (p1y - p0y) / iw;
        const c = dx / ih;
        const d = dy / ih;
        g.save();
        g.transform(a, bb, c, d, p0x, p0y);
        g.drawImage(wallImg, 0, 0, iw, ih);
        g.restore();
      }
    } else {
      const mx = (topA.x + topB.x) / 2;
      const my = (topA.y + topB.y) / 2;
      const grad = g.createLinearGradient(mx, my, mx + (botA.x - topA.x), my + (botA.y - topA.y));
      grad.addColorStop(0, P.wall0);
      grad.addColorStop(0.45, P.wall1);
      grad.addColorStop(1, P.wall3);
      g.fillStyle = grad;
      g.fillRect(-width, -height, width * 3, height * 3);
    }
    // Directional shading: cool/dark on the far side, warm lip near the top.
    const topMid = { x: (topA.x + topB.x) / 2, y: (topA.y + topB.y) / 2 };
    const botMid = { x: (botA.x + botB.x) / 2, y: (botA.y + botB.y) / 2 };
    const shade = g.createLinearGradient(topMid.x, topMid.y, botMid.x, botMid.y);
    const facingLight = edge.i === 0 || edge.i === 3;
    shade.addColorStop(0, facingLight ? 'rgba(255, 236, 190, 0.26)' : 'rgba(30, 14, 4, 0.12)');
    shade.addColorStop(0.22, 'rgba(255, 255, 255, 0)');
    shade.addColorStop(0.75, 'rgba(0, 0, 0, 0.06)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
    g.fillStyle = shade;
    g.fillRect(-width, -height, width * 3, height * 3);
    g.restore();

    // Crisp rim highlight along the top edge of each wall face.
    g.save();
    g.strokeStyle = 'rgba(255, 224, 158, 0.46)';
    g.lineWidth = Math.max(1, height * 0.0016);
    g.beginPath();
    g.moveTo(topA.x, topA.y);
    g.lineTo(topB.x, topB.y);
    g.stroke();
    g.restore();
  }

  // Perspective-projected top face via thin affine strips (true homography).
  const strip = MAP3D_STRIP_H;
  for (let sy = 0; sy < W; sy += strip) {
    const srcH = Math.min(strip + 1, W - sy);
    const p00 = proj.projectWorld(0, sy, 0);
    const p10 = proj.projectWorld(W, sy, 0);
    const p01 = proj.projectWorld(0, sy + strip, 0);
    const a = (p10.x - p00.x) / W;
    const b = (p10.y - p00.y) / W;
    const c = (p01.x - p00.x) / strip;
    const d = (p01.y - p00.y) / strip;
    g.save();
    g.transform(a, b, c, d, p00.x, p00.y);
    g.drawImage(world, 0, sy, W, srcH, 0, 0, W, srcH);
    g.restore();
  }

  board3dCanvas = canvas;
  board3dKey = key;
  return canvas;
}

// --- Decorative farmyard props (billboards around the field apron) ---------

type PropKind =
  | 'haybale'
  | 'crate'
  | 'barrel'
  | 'scarecrow'
  | 'well'
  | 'cart'
  | 'trough'
  | 'beehive'
  | 'signpost'
  | 'flowers'
  | 'mushrooms'
  | 'rocks'
  | 'pumpkins'
  | 'fence'
  | 'sack'
  | 'pebbles';

interface PropPlacement {
  kind: PropKind;
  /** Board fractions (0..1): base anchor point on the apron. */
  u: number;
  v: number;
  scale: number;
  flip?: boolean;
}

const PROPS3D: PropPlacement[] = [
  { kind: 'haybale', u: 0.032, v: 0.21, scale: 0.56 },
  { kind: 'signpost', u: 0.10, v: 0.046, scale: 0.44, flip: true },
  { kind: 'flowers', u: 0.26, v: 0.042, scale: 0.3 },
  { kind: 'fence', u: 0.43, v: 0.038, scale: 0.42 },
  { kind: 'flowers', u: 0.61, v: 0.04, scale: 0.28 },
  { kind: 'scarecrow', u: 0.86, v: 0.105, scale: 0.6 },
  { kind: 'crate', u: 0.962, v: 0.21, scale: 0.42 },
  { kind: 'barrel', u: 0.964, v: 0.34, scale: 0.38 },
  { kind: 'well', u: 0.958, v: 0.53, scale: 0.52 },
  { kind: 'mushrooms', u: 0.968, v: 0.68, scale: 0.27 },
  { kind: 'trough', u: 0.956, v: 0.79, scale: 0.46 },
  { kind: 'cart', u: 0.82, v: 0.968, scale: 0.56 },
  { kind: 'pumpkins', u: 0.635, v: 0.975, scale: 0.36 },
  { kind: 'pebbles', u: 0.52, v: 0.976, scale: 0.3 },
  { kind: 'fence', u: 0.39, v: 0.972, scale: 0.36 },
  { kind: 'rocks', u: 0.24, v: 0.965, scale: 0.28 },
  { kind: 'beehive', u: 0.16, v: 0.968, scale: 0.46 },
  { kind: 'rocks', u: 0.038, v: 0.91, scale: 0.24 },
  { kind: 'sack', u: 0.048, v: 0.8, scale: 0.4, flip: true },
  { kind: 'flowers', u: 0.032, v: 0.63, scale: 0.3 },
  { kind: 'mushrooms', u: 0.06, v: 0.37, scale: 0.25 },
  { kind: 'pebbles', u: 0.036, v: 0.47, scale: 0.24 },
  { kind: 'flowers', u: 0.73, v: 0.036, scale: 0.27 },
];

function drawProp3D(
  ctx: CanvasRenderingContext2D,
  kind: PropKind,
  s: number,
  now: number,
  season: Season,
  flip = false,
): void {
  const outline = 'rgba(40, 24, 8, 0.88)';
  const wood = ['#6d431f', '#b37a38', '#e2b264'] as const;
  const straw = ['#9a641a', '#e0ad3e', '#ffe08a'] as const;
  const snow = season === 'winter';
  ctx.save();
  if (flip) ctx.scale(-1, 1);
  // Ground contact shadow.
  lowShadow(ctx, 0, s * 0.03, s * 0.42, s * 0.13, 'rgba(14, 9, 4, 0.38)', 8, 0.2);

  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    fill: string,
    stroke: string | undefined = outline,
  ) => {
    chamferPath(ctx, x, y, w, h, Math.min(w, h) * 0.12);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1, s * 0.035);
      ctx.stroke();
    }
  };

  switch (kind) {
    case 'haybale': {
      // Two stacked golden bales with twine and loose straw.
      box(-s * 0.42, -s * 0.42, s * 0.8, s * 0.38, straw[1]);
      ctx.fillStyle = 'rgba(255, 233, 160, 0.45)';
      ctx.fillRect(-s * 0.38, -s * 0.39, s * 0.72, s * 0.08);
      for (const tx of [-s * 0.24, 0, s * 0.24]) {
        ctx.strokeStyle = 'rgba(112, 66, 18, 0.7)';
        ctx.lineWidth = Math.max(1, s * 0.03);
        ctx.beginPath();
        ctx.moveTo(tx, -s * 0.41);
        ctx.lineTo(tx, -s * 0.05);
        ctx.stroke();
      }
      box(-s * 0.28, -s * 0.78, s * 0.68, s * 0.37, straw[2]);
      ctx.fillStyle = 'rgba(255, 246, 200, 0.4)';
      ctx.fillRect(-s * 0.24, -s * 0.75, s * 0.6, s * 0.07);
      for (const tx of [-s * 0.1, s * 0.1, s * 0.3]) {
        ctx.strokeStyle = 'rgba(112, 66, 18, 0.65)';
        ctx.lineWidth = Math.max(1, s * 0.028);
        ctx.beginPath();
        ctx.moveTo(tx, -s * 0.77);
        ctx.lineTo(tx, -s * 0.42);
        ctx.stroke();
      }
      // Loose straw wisps.
      ctx.strokeStyle = straw[0];
      ctx.lineWidth = Math.max(1, s * 0.022);
      for (let i = 0; i < 5; i++) {
        const x = -s * 0.36 + i * s * 0.17;
        ctx.beginPath();
        ctx.moveTo(x, -s * 0.04);
        ctx.lineTo(x + (i % 2 ? -1 : 1) * s * 0.06, s * 0.03);
        ctx.stroke();
      }
      if (snow) {
        ctx.fillStyle = 'rgba(246, 252, 255, 0.9)';
        chamferPath(ctx, -s * 0.28, -s * 0.82, s * 0.68, s * 0.09, s * 0.03);
        ctx.fill();
      }
      break;
    }
    case 'crate': {
      poly(
        ctx,
        [
          [-s * 0.34, -s * 0.62],
          [s * 0.34, -s * 0.62],
          [s * 0.42, -s * 0.74],
          [-s * 0.26, -s * 0.74],
        ],
        wood[2],
        outline,
        Math.max(1, s * 0.03),
      );
      box(-s * 0.34, -s * 0.62, s * 0.68, s * 0.6, wood[1]);
      ctx.strokeStyle = 'rgba(94, 54, 20, 0.7)';
      ctx.lineWidth = Math.max(1, s * 0.03);
      for (const y of [-s * 0.5, -s * 0.22]) {
        ctx.beginPath();
        ctx.moveTo(-s * 0.32, y);
        ctx.lineTo(s * 0.32, y);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-s * 0.3, -s * 0.58);
      ctx.lineTo(s * 0.3, -s * 0.06);
      ctx.moveTo(s * 0.3, -s * 0.58);
      ctx.lineTo(-s * 0.3, -s * 0.06);
      ctx.stroke();
      box(-s * 0.12, -s * 0.34, s * 0.24, s * 0.18, '#e8c170', 'rgba(80,46,16,0.65)');
      if (snow) {
        ctx.fillStyle = 'rgba(246, 252, 255, 0.88)';
        poly(
          ctx,
          [
            [-s * 0.26, -s * 0.74],
            [s * 0.42, -s * 0.74],
            [s * 0.34, -s * 0.63],
            [-s * 0.32, -s * 0.63],
          ],
          'rgba(246, 252, 255, 0.85)',
        );
      }
      break;
    }
    case 'barrel': {
      ctx.beginPath();
      ctx.moveTo(-s * 0.24, -s * 0.66);
      ctx.quadraticCurveTo(-s * 0.34, -s * 0.34, -s * 0.22, -s * 0.02);
      ctx.lineTo(s * 0.22, -s * 0.02);
      ctx.quadraticCurveTo(s * 0.34, -s * 0.34, s * 0.24, -s * 0.66);
      ctx.closePath();
      const bg = ctx.createLinearGradient(-s * 0.3, 0, s * 0.3, 0);
      bg.addColorStop(0, wood[0]);
      bg.addColorStop(0.45, wood[1]);
      bg.addColorStop(1, '#7e4c20');
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1, s * 0.034);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(62, 34, 12, 0.55)';
      ctx.lineWidth = Math.max(0.8, s * 0.02);
      for (const x of [-s * 0.1, s * 0.03, s * 0.15]) {
        ctx.beginPath();
        ctx.moveTo(x, -s * 0.64);
        ctx.lineTo(x * 1.05, -s * 0.04);
        ctx.stroke();
      }
      for (const y of [-s * 0.52, -s * 0.18]) {
        ctx.strokeStyle = '#4d3a1e';
        ctx.lineWidth = Math.max(2, s * 0.06);
        ctx.beginPath();
        ctx.moveTo(-s * 0.28, y);
        ctx.quadraticCurveTo(0, y + s * 0.05, s * 0.28, y);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(238, 196, 92, 0.7)';
        ctx.lineWidth = Math.max(0.8, s * 0.018);
        ctx.beginPath();
        ctx.moveTo(-s * 0.26, y - s * 0.02);
        ctx.quadraticCurveTo(0, y + s * 0.03, s * 0.26, y - s * 0.02);
        ctx.stroke();
      }
      ctx.fillStyle = '#8a5a28';
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.66, s * 0.24, s * 0.08, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.stroke();
      if (snow) {
        ctx.fillStyle = 'rgba(246, 252, 255, 0.9)';
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.68, s * 0.2, s * 0.055, 0, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'scarecrow': {
      // Pole, crossbar, straw-stuffed coat, hat.
      ctx.strokeStyle = '#6f4a22';
      ctx.lineWidth = Math.max(2, s * 0.07);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -s * 1.35);
      ctx.stroke();
      ctx.strokeStyle = '#8d612e';
      ctx.lineWidth = Math.max(2, s * 0.06);
      ctx.beginPath();
      ctx.moveTo(-s * 0.46, -s * 1.0);
      ctx.lineTo(s * 0.46, -s * 1.0);
      ctx.stroke();
      // Straw hands.
      for (const side of [-1, 1]) {
        ctx.strokeStyle = straw[1];
        ctx.lineWidth = Math.max(1, s * 0.035);
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(side * s * 0.45, -s * 1.0);
          ctx.lineTo(side * (s * 0.56 + Math.abs(k) * s * 0.04), -s * (1.0 + k * 0.11));
          ctx.stroke();
        }
      }
      // Shirt body.
      poly(
        ctx,
        [
          [-s * 0.34, -s * 1.12],
          [s * 0.34, -s * 1.12],
          [s * 0.28, -s * 0.56],
          [-s * 0.28, -s * 0.56],
        ],
        '#b8823a',
        outline,
        Math.max(1, s * 0.035),
      );
      ctx.fillStyle = 'rgba(240, 200, 110, 0.35)';
      ctx.fillRect(-s * 0.1, -s * 1.1, s * 0.2, s * 0.5);
      // Patches.
      box(s * 0.08, -s * 0.92, s * 0.16, s * 0.16, '#7f9b4a', 'rgba(46, 60, 18, 0.6)');
      // Straw skirt.
      ctx.strokeStyle = straw[0];
      ctx.lineWidth = Math.max(1, s * 0.03);
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(k * s * 0.1, -s * 0.57);
        ctx.lineTo(k * s * 0.13, -s * 0.46);
        ctx.stroke();
      }
      // Burlap head.
      ctx.fillStyle = '#d9b077';
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1, s * 0.035);
      ctx.beginPath();
      ctx.arc(0, -s * 1.26, s * 0.21, 0, TAU);
      ctx.fill();
      ctx.stroke();
      // Face stitches.
      ctx.fillStyle = '#3b2510';
      ctx.beginPath();
      ctx.arc(-s * 0.07, -s * 1.29, s * 0.025, 0, TAU);
      ctx.arc(s * 0.07, -s * 1.29, s * 0.025, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#5e3c1c';
      ctx.lineWidth = Math.max(1, s * 0.022);
      ctx.beginPath();
      ctx.arc(0, -s * 1.24, s * 0.08, 0.2, Math.PI - 0.2);
      ctx.stroke();
      // Hat.
      poly(
        ctx,
        [
          [-s * 0.34, -s * 1.44],
          [s * 0.34, -s * 1.44],
          [s * 0.24, -s * 1.52],
          [-s * 0.24, -s * 1.52],
        ],
        '#6f4a22',
        outline,
        Math.max(1, s * 0.03),
      );
      box(-s * 0.19, -s * 1.78, s * 0.38, s * 0.28, '#8a5d2b');
      ctx.fillStyle = '#d7a84a';
      ctx.fillRect(-s * 0.19, -s * 1.55, s * 0.38, s * 0.055);
      if (snow) {
        ctx.fillStyle = 'rgba(246, 252, 255, 0.88)';
        ctx.beginPath();
        ctx.ellipse(0, -s * 1.78, s * 0.18, s * 0.06, 0, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'well': {
      // Stone ring base.
      ctx.fillStyle = '#8d908f';
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1, s * 0.035);
      ctx.beginPath();
      ctx.moveTo(-s * 0.36, -s * 0.36);
      ctx.lineTo(-s * 0.3, 0);
      ctx.lineTo(s * 0.3, 0);
      ctx.lineTo(s * 0.36, -s * 0.36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Stone blocks.
      ctx.strokeStyle = 'rgba(60, 62, 64, 0.45)';
      ctx.lineWidth = Math.max(0.8, s * 0.02);
      for (let r = 0; r < 2; r++) {
        const y = -s * 0.12 - r * s * 0.14;
        ctx.beginPath();
        ctx.moveTo(-s * 0.33 + r * s * 0.02, y);
        ctx.lineTo(s * 0.33 - r * s * 0.02, y);
        ctx.stroke();
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(k * s * 0.17 + (r ? s * 0.08 : 0), y);
          ctx.lineTo(k * s * 0.17 + (r ? s * 0.08 : 0), y + s * 0.14);
          ctx.stroke();
        }
      }
      // Well opening.
      ctx.fillStyle = '#1f3947';
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.36, s * 0.34, s * 0.105, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#a6aaa6';
      ctx.lineWidth = Math.max(1.4, s * 0.05);
      ctx.stroke();
      ctx.fillStyle = 'rgba(130, 214, 244, 0.32)';
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.36, s * 0.25, s * 0.065, 0, 0, TAU);
      ctx.fill();
      // Posts + roof.
      for (const x of [-s * 0.3, s * 0.3]) {
        ctx.fillStyle = wood[1];
        ctx.strokeStyle = outline;
        ctx.lineWidth = Math.max(1, s * 0.028);
        ctx.fillRect(x - s * 0.045, -s * 1.02, s * 0.09, s * 0.68);
        ctx.strokeRect(x - s * 0.045, -s * 1.02, s * 0.09, s * 0.68);
      }
      // Beam + winch.
      ctx.fillStyle = wood[0];
      ctx.fillRect(-s * 0.34, -s * 0.92, s * 0.68, s * 0.09);
      // Roof.
      poly(
        ctx,
        [
          [-s * 0.46, -s * 1.02],
          [0, -s * 1.38],
          [s * 0.46, -s * 1.02],
          [s * 0.34, -s * 0.94],
          [-s * 0.34, -s * 0.94],
        ],
        '#a85c2a',
        outline,
        Math.max(1, s * 0.035),
      );
      poly(
        ctx,
        [
          [0, -s * 1.38],
          [s * 0.46, -s * 1.02],
          [s * 0.34, -s * 0.94],
          [0, -s * 1.28],
        ],
        '#7d3f19',
      );
      if (snow) {
        poly(
          ctx,
          [
            [-s * 0.4, -s * 1.04],
            [0, -s * 1.38],
            [s * 0.4, -s * 1.04],
            [s * 0.24, -s * 1.0],
            [0, -s * 1.24],
            [-s * 0.24, -s * 1.0],
          ],
          'rgba(246, 252, 255, 0.9)',
        );
      }
      // Rope + bucket.
      ctx.strokeStyle = '#c9a566';
      ctx.lineWidth = Math.max(0.8, s * 0.018);
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.88);
      ctx.lineTo(0, -s * 0.64);
      ctx.stroke();
      box(-s * 0.09, -s * 0.66, s * 0.18, s * 0.16, '#8b5a29');
      ctx.strokeStyle = '#5a3515';
      ctx.lineWidth = Math.max(0.8, s * 0.02);
      ctx.beginPath();
      ctx.moveTo(-s * 0.09, -s * 0.62);
      ctx.lineTo(s * 0.09, -s * 0.62);
      ctx.stroke();
      break;
    }
    case 'cart': {
      // Wheelbarrow-style wooden cart full of pumpkins.
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1, s * 0.034);
      // Bed.
      poly(
        ctx,
        [
          [-s * 0.44, -s * 0.56],
          [s * 0.4, -s * 0.56],
          [s * 0.3, -s * 0.26],
          [-s * 0.34, -s * 0.26],
        ],
        wood[1],
        outline,
        Math.max(1, s * 0.035),
      );
      ctx.strokeStyle = 'rgba(86, 50, 18, 0.6)';
      ctx.lineWidth = Math.max(0.8, s * 0.02);
      for (const x of [-s * 0.24, -s * 0.04, s * 0.16]) {
        ctx.beginPath();
        ctx.moveTo(x, -s * 0.54);
        ctx.lineTo(x + s * 0.06, -s * 0.28);
        ctx.stroke();
      }
      // Pumpkins in the cart.
      for (const [px, py, pr] of [
        [-s * 0.2, -s * 0.62, s * 0.16],
        [s * 0.08, -s * 0.64, s * 0.17],
        [s * 0.27, -s * 0.58, s * 0.13],
      ] as const) {
        const grad = ctx.createRadialGradient(px - pr * 0.3, py - pr * 0.35, pr * 0.15, px, py, pr);
        grad.addColorStop(0, '#ffd27a');
        grad.addColorStop(0.6, '#f08f21');
        grad.addColorStop(1, '#b85a12');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * 0.8, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(102, 46, 8, 0.7)';
        ctx.lineWidth = Math.max(0.8, s * 0.018);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px, py - pr * 0.92);
        ctx.lineTo(px + pr * 0.22, py - pr * 0.78);
        ctx.stroke();
      }
      // Wheel.
      ctx.fillStyle = wood[0];
      ctx.strokeStyle = '#3f2a12';
      ctx.lineWidth = Math.max(1, s * 0.04);
      ctx.beginPath();
      ctx.arc(-s * 0.08, -s * 0.16, s * 0.23, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-s * 0.08, -s * 0.16, s * 0.09, 0, TAU);
      ctx.fillStyle = wood[2];
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(230, 182, 92, 0.65)';
      ctx.lineWidth = Math.max(0.7, s * 0.017);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        ctx.beginPath();
        ctx.moveTo(-s * 0.08, -s * 0.16);
        ctx.lineTo(-s * 0.08 + Math.cos(a) * s * 0.21, -s * 0.16 + Math.sin(a) * s * 0.21);
        ctx.stroke();
      }
      // Handle.
      ctx.strokeStyle = wood[1];
      ctx.lineWidth = Math.max(2, s * 0.055);
      ctx.beginPath();
      ctx.moveTo(s * 0.34, -s * 0.42);
      ctx.lineTo(s * 0.58, -s * 0.68);
      ctx.stroke();
      if (snow) {
        ctx.fillStyle = 'rgba(246, 252, 255, 0.86)';
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.58, s * 0.35, s * 0.055, 0, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'trough': {
      // Wooden water trough.
      poly(
        ctx,
        [
          [-s * 0.42, -s * 0.36],
          [s * 0.42, -s * 0.36],
          [s * 0.34, -s * 0.06],
          [-s * 0.34, -s * 0.06],
        ],
        wood[1],
        outline,
        Math.max(1, s * 0.035),
      );
      poly(
        ctx,
        [
          [-s * 0.42, -s * 0.36],
          [s * 0.42, -s * 0.36],
          [s * 0.38, -s * 0.44],
          [-s * 0.38, -s * 0.44],
        ],
        wood[2],
        outline,
        Math.max(1, s * 0.03),
      );
      ctx.fillStyle = '#3d8ab2';
      ctx.beginPath();
      ctx.moveTo(-s * 0.3, -s * 0.37);
      ctx.lineTo(s * 0.3, -s * 0.37);
      ctx.lineTo(s * 0.25, -s * 0.27);
      ctx.lineTo(-s * 0.25, -s * 0.27);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(214, 244, 255, 0.75)';
      ctx.lineWidth = Math.max(0.8, s * 0.018);
      ctx.beginPath();
      ctx.moveTo(-s * 0.16, -s * 0.34);
      ctx.lineTo(s * 0.06, -s * 0.33);
      ctx.stroke();
      for (const x of [-s * 0.3, s * 0.3]) {
        ctx.fillStyle = wood[0];
        ctx.fillRect(x - s * 0.045, -s * 0.08, s * 0.09, s * 0.1);
      }
      if (season === 'winter') {
        ctx.fillStyle = 'rgba(240, 250, 255, 0.85)';
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.37, s * 0.3, s * 0.05, 0, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'beehive': {
      // Stacked straw skep on a little wooden stand.
      ctx.fillStyle = wood[0];
      ctx.fillRect(-s * 0.3, -s * 0.12, s * 0.6, s * 0.12);
      for (let i = 0; i < 4; i++) {
        const y = -s * (0.16 + i * 0.18);
        const w = s * (0.42 - i * 0.075);
        const h = s * 0.19;
        ctx.fillStyle = i % 2 ? '#e6b74c' : '#d6a136';
        ctx.strokeStyle = outline;
        ctx.lineWidth = Math.max(1, s * 0.03);
        ctx.beginPath();
        ctx.ellipse(0, y - h * 0.45, w, h * 0.62, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 238, 178, 0.45)';
        ctx.lineWidth = Math.max(0.7, s * 0.018);
        ctx.beginPath();
        ctx.ellipse(-w * 0.18, y - h * 0.58, w * 0.48, h * 0.22, 0, Math.PI * 0.9, Math.PI * 1.7);
        ctx.stroke();
      }
      // Entrance hole + bees.
      ctx.fillStyle = '#4b2c10';
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.34, s * 0.075, s * 0.09, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#3a2a10';
      for (const [bx, by] of [
        [-s * 0.3, -s * 0.62],
        [s * 0.34, -s * 0.5],
        [s * 0.25, -s * 0.82],
      ] as const) {
        const wob = Math.sin(now * 0.006 + bx) * s * 0.025;
        ctx.beginPath();
        ctx.ellipse(bx + wob, by + Math.cos(now * 0.005 + by) * s * 0.02, s * 0.025, s * 0.017, 0, 0, TAU);
        ctx.fill();
      }
      if (snow) {
        ctx.fillStyle = 'rgba(246, 252, 255, 0.88)';
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.84, s * 0.16, s * 0.055, 0, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'signpost': {
      ctx.fillStyle = wood[1];
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1, s * 0.032);
      ctx.fillRect(-s * 0.06, -s * 1.05, s * 0.12, s * 1.05);
      ctx.strokeRect(-s * 0.06, -s * 1.05, s * 0.12, s * 1.05);
      // Arrow board.
      poly(
        ctx,
        [
          [-s * 0.44, -s * 0.98],
          [s * 0.24, -s * 0.98],
          [s * 0.42, -s * 0.82],
          [s * 0.24, -s * 0.66],
          [-s * 0.44, -s * 0.66],
        ],
        wood[2],
        outline,
        Math.max(1, s * 0.035),
      );
      ctx.fillStyle = '#4a2d12';
      ctx.font = `800 ${Math.max(6, s * 0.2)}px "JetBrains Mono Variable", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FARM', -s * 0.03, -s * 0.82);
      // Second tiny board.
      poly(
        ctx,
        [
          [-s * 0.2, -s * 0.6],
          [s * 0.34, -s * 0.6],
          [s * 0.34, -s * 0.42],
          [s * 0.18, -s * 0.3],
          [-s * 0.2, -s * 0.3],
        ],
        '#c89a55',
        outline,
        Math.max(1, s * 0.028),
      );
      ctx.fillStyle = '#5a3917';
      ctx.font = `700 ${Math.max(5, s * 0.12)}px "JetBrains Mono Variable", ui-monospace, monospace`;
      ctx.fillText('TRAIL', s * 0.07, -s * 0.45);
      break;
    }
    case 'flowers': {
      const palette =
        season === 'spring'
          ? ['#ff9fc4', '#ffd166', '#ffffff', '#c7a6ff']
          : season === 'autumn'
            ? ['#ffb347', '#e97a2d', '#ffd98a', '#d95f45']
            : season === 'winter'
              ? ['#ffffff', '#cfe8f7', '#e7f3fb']
              : ['#ffd166', '#ff8f6b', '#f7a8d8', '#fff2b8'];
      for (let i = 0; i < 5; i++) {
        const bx = (i - 2) * s * 0.16 + (hash01(i, 7) - 0.5) * s * 0.08;
        const h = s * (0.3 + hash01(i, 11) * 0.35);
        const sway = Math.sin(now * 0.002 + i * 1.4) * s * 0.025;
        ctx.strokeStyle = '#4f7d24';
        ctx.lineWidth = Math.max(1, s * 0.045);
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.quadraticCurveTo(bx + sway * 0.4, -h * 0.55, bx + sway, -h);
        ctx.stroke();
        // Leaves.
        poly(
          ctx,
          [
            [bx, -h * 0.25],
            [bx + s * 0.1, -h * 0.4],
            [bx + s * 0.02, -h * 0.44],
          ],
          '#6a9c2c',
        );
        // Blossom.
        const col = palette[i % palette.length];
        const cr = s * (0.095 - (i % 2) * 0.012);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * TAU + i * 0.7;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.ellipse(bx + sway + Math.cos(a) * cr, -h + Math.sin(a) * cr * 0.85, cr * 0.72, cr * 0.55, a, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = season === 'winter' ? '#e8f4fb' : '#e8a52e';
        ctx.beginPath();
        ctx.arc(bx + sway, -h, cr * 0.45, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'mushrooms': {
      for (const [mx, my, mr] of [
        [-s * 0.16, -s * 0.3, s * 0.22],
        [s * 0.13, -s * 0.2, s * 0.17],
        [s * 0.02, -s * 0.46, s * 0.14],
      ] as const) {
        ctx.fillStyle = '#f4e5c5';
        ctx.strokeStyle = outline;
        ctx.lineWidth = Math.max(1, s * 0.03);
        chamferPath(ctx, mx - mr * 0.28, my, mr * 0.56, s * 0.18, mr * 0.12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#d94c36';
        ctx.beginPath();
        ctx.ellipse(mx, my - mr * 0.05, mr, mr * 0.62, 0, Math.PI, TAU);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff4de';
        for (const [dx, dy] of [
          [-mr * 0.35, -mr * 0.28],
          [mr * 0.18, -mr * 0.4],
          [mr * 0.42, -mr * 0.16],
        ] as const) {
          ctx.beginPath();
          ctx.arc(mx + dx, my - mr * 0.05 + dy, mr * 0.12, 0, TAU);
          ctx.fill();
        }
      }
      // Grass tuft.
      ctx.strokeStyle = '#5e8a2a';
      ctx.lineWidth = Math.max(1, s * 0.03);
      for (const k of [-1, 0, 1]) {
        ctx.beginPath();
        ctx.moveTo(-s * 0.36 + k * s * 0.04, 0);
        ctx.lineTo(-s * 0.4 + k * s * 0.06, -s * 0.18);
        ctx.stroke();
      }
      break;
    }
    case 'rocks': {
      const rock = (
        x: number,
        y: number,
        w: number,
        h: number,
        light: string,
        dark: string,
      ) => {
        poly(
          ctx,
          [
            [x - w * 0.5, y],
            [x - w * 0.34, y - h * 0.7],
            [x + w * 0.05, y - h],
            [x + w * 0.42, y - h * 0.62],
            [x + w * 0.5, y],
          ],
          dark,
          outline,
          Math.max(1, s * 0.03),
        );
        poly(
          ctx,
          [
            [x - w * 0.34, y - h * 0.7],
            [x + w * 0.05, y - h],
            [x + w * 0.42, y - h * 0.62],
            [x + w * 0.08, y - h * 0.52],
          ],
          light,
        );
        if (season === 'winter') {
          poly(
            ctx,
            [
              [x - w * 0.28, y - h * 0.74],
              [x + w * 0.05, y - h],
              [x + w * 0.32, y - h * 0.72],
              [x + w * 0.03, y - h * 0.76],
            ],
            'rgba(246, 252, 255, 0.88)',
          );
        }
      };
      rock(-s * 0.18, 0, s * 0.5, s * 0.42, '#b9b6aa', '#7e807c');
      rock(s * 0.22, 0, s * 0.38, s * 0.3, '#a7a9a4', '#6f7472');
      rock(s * 0.02, s * 0.02, s * 0.24, s * 0.18, '#cbc6b6', '#8f8e85');
      // Moss tufts.
      ctx.fillStyle = '#6e9a32';
      ctx.beginPath();
      ctx.ellipse(-s * 0.34, -s * 0.04, s * 0.1, s * 0.045, 0, 0, TAU);
      ctx.fill();
      break;
    }
    case 'pumpkins': {
      for (const [px, py, pr, rot] of [
        [-s * 0.2, -s * 0.12, s * 0.24, 0],
        [s * 0.16, -s * 0.1, s * 0.2, 0.12],
        [s * 0.02, -s * 0.38, s * 0.18, -0.1],
      ] as const) {
        const grad = ctx.createRadialGradient(px - pr * 0.3, py - pr * 0.35, pr * 0.12, px, py, pr);
        grad.addColorStop(0, '#ffd57e');
        grad.addColorStop(0.55, '#f29a25');
        grad.addColorStop(1, '#b95911');
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rot);
        ctx.fillStyle = grad;
        ctx.strokeStyle = 'rgba(96, 44, 8, 0.82)';
        ctx.lineWidth = Math.max(1, s * 0.028);
        ctx.beginPath();
        ctx.ellipse(0, 0, pr, pr * 0.8, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(130, 60, 10, 0.4)';
        ctx.lineWidth = Math.max(0.7, s * 0.016);
        for (const k of [-0.5, 0, 0.5]) {
          ctx.beginPath();
          ctx.ellipse(k * pr * 0.7, 0, pr * 0.32, pr * 0.78, 0, 0, TAU);
          ctx.stroke();
        }
        ctx.strokeStyle = '#5d7a2d';
        ctx.lineWidth = Math.max(1.2, s * 0.04);
        ctx.beginPath();
        ctx.moveTo(0, -pr * 0.78);
        ctx.quadraticCurveTo(pr * 0.14, -pr * 0.95, pr * 0.24, -pr * 0.9);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case 'fence': {
      for (const x of [-s * 0.38, 0, s * 0.38]) {
        box(x - s * 0.06, -s * 0.66, s * 0.12, s * 0.66, wood[1]);
        poly(
          ctx,
          [
            [x - s * 0.06, -s * 0.66],
            [x + s * 0.06, -s * 0.66],
            [x, -s * 0.76],
          ],
          wood[2],
          outline,
          Math.max(1, s * 0.025),
        );
      }
      for (const y of [-s * 0.46, -s * 0.22]) {
        box(-s * 0.5, y, s * 1.0, s * 0.1, wood[2]);
      }
      if (snow) {
        for (const x of [-s * 0.38, 0, s * 0.38]) {
          poly(
            ctx,
            [
              [x - s * 0.07, -s * 0.66],
              [x + s * 0.07, -s * 0.66],
              [x, -s * 0.78],
            ],
            'rgba(246, 252, 255, 0.88)',
          );
        }
      }
      break;
    }
    case 'sack': {
      // Grain sack tied with rope.
      const grad = ctx.createLinearGradient(-s * 0.25, 0, s * 0.28, 0);
      grad.addColorStop(0, '#8f6b3d');
      grad.addColorStop(0.5, '#d4ad74');
      grad.addColorStop(1, '#9d7742');
      ctx.fillStyle = grad;
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1, s * 0.032);
      ctx.beginPath();
      ctx.moveTo(-s * 0.24, 0);
      ctx.quadraticCurveTo(-s * 0.36, -s * 0.36, -s * 0.18, -s * 0.56);
      ctx.lineTo(-s * 0.08, -s * 0.68);
      ctx.lineTo(s * 0.08, -s * 0.68);
      ctx.lineTo(s * 0.18, -s * 0.56);
      ctx.quadraticCurveTo(s * 0.36, -s * 0.36, s * 0.24, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Folded top.
      poly(
        ctx,
        [
          [-s * 0.12, -s * 0.68],
          [s * 0.12, -s * 0.68],
          [s * 0.18, -s * 0.82],
          [-s * 0.05, -s * 0.78],
        ],
        '#c49a60',
        outline,
        Math.max(1, s * 0.028),
      );
      // Rope.
      ctx.strokeStyle = '#7d5321';
      ctx.lineWidth = Math.max(2, s * 0.055);
      ctx.beginPath();
      ctx.moveTo(-s * 0.14, -s * 0.57);
      ctx.lineTo(s * 0.14, -s * 0.57);
      ctx.stroke();
      // Grain patch + wheat mark.
      ctx.fillStyle = 'rgba(244, 212, 148, 0.35)';
      ctx.beginPath();
      ctx.ellipse(-s * 0.06, -s * 0.28, s * 0.13, s * 0.17, -0.2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#7b5526';
      ctx.lineWidth = Math.max(1, s * 0.026);
      ctx.beginPath();
      ctx.moveTo(-s * 0.06, -s * 0.16);
      ctx.lineTo(-s * 0.06, -s * 0.42);
      ctx.stroke();
      for (const k of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-s * 0.06, -s * 0.32);
        ctx.lineTo(-s * 0.06 + k * s * 0.09, -s * 0.4);
        ctx.stroke();
      }
      break;
    }
    case 'pebbles': {
      for (const [px, py, pr, col] of [
        [-s * 0.2, -s * 0.02, s * 0.11, '#a3a59f'],
        [s * 0.1, -s * 0.01, s * 0.08, '#8e928f'],
        [s * 0.28, -s * 0.02, s * 0.055, '#bdb8a8'],
      ] as const) {
        ctx.fillStyle = col;
        ctx.strokeStyle = 'rgba(46, 42, 34, 0.6)';
        ctx.lineWidth = Math.max(0.8, s * 0.022);
        ctx.beginPath();
        ctx.ellipse(px, py - pr * 0.25, pr, pr * 0.62, -0.15, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 250, 232, 0.3)';
        ctx.beginPath();
        ctx.ellipse(px - pr * 0.25, py - pr * 0.48, pr * 0.38, pr * 0.2, -0.2, 0, TAU);
        ctx.fill();
      }
      // Tiny flowers between stones.
      ctx.fillStyle = season === 'winter' ? '#ffffff' : '#ffe39a';
      for (const px of [-s * 0.06, s * 0.2]) {
        ctx.beginPath();
        ctx.arc(px, -s * 0.12, s * 0.035, 0, TAU);
        ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}

function drawTileQuad3D(
  ctx: CanvasRenderingContext2D,
  proj: MapProjector,
  tileX: number,
  tileY: number,
  mode: 'hover' | 'active',
  now: number,
): void {
  const { worldGeo, worldSize } = proj;
  const size = worldGeo.size;
  const wx0 = worldGeo.ox + tileX * worldGeo.cell;
  const wy0 = worldGeo.oy + (size - 1 - tileY) * worldGeo.cell;
  const wx1 = wx0 + worldGeo.cell;
  const wy1 = wy0 + worldGeo.cell;
  const inset = 0.055;
  const cx = (wx0 + wx1) / 2;
  const cy = (wy0 + wy1) / 2;
  const hw = ((wx1 - wx0) / 2) * (1 - inset);
  const hh = ((wy1 - wy0) / 2) * (1 - inset);
  const pts = [
    proj.projectWorld(cx - hw, cy - hh, 0),
    proj.projectWorld(cx + hw, cy - hh, 0),
    proj.projectWorld(cx + hw, cy + hh, 0),
    proj.projectWorld(cx - hw, cy + hh, 0),
  ];
  const center = proj.projectWorld(cx, cy, 0);
  const cellPx = proj.cellPx(center.unit) * (1 - inset);
  const pulse = 0.72 + 0.2 * Math.sin(now * 0.011 + tileX * 1.7 + tileY * 2.3);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (mode === 'hover') {
    ctx.fillStyle = 'rgba(255, 238, 176, 0.13)';
    ctx.fill();
    ctx.shadowColor = 'rgba(255, 220, 130, 0.55)';
    ctx.shadowBlur = Math.min(14, cellPx * 0.2);
    ctx.strokeStyle = 'rgba(255, 240, 190, 0.96)';
    ctx.lineWidth = Math.max(1.6, Math.min(3, cellPx * 0.035));
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    const pip = Math.max(1.6, Math.min(3.4, cellPx * 0.04));
    for (const p of pts) diamond(ctx, p.x, p.y, pip, pip, 'rgba(255, 233, 166, 0.98)');
  } else {
    ctx.shadowColor = 'rgba(255, 244, 200, 0.55)';
    ctx.shadowBlur = Math.min(10, cellPx * 0.16);
    ctx.strokeStyle = `rgba(255, 250, 232, ${pulse.toFixed(3)})`;
    ctx.lineWidth = Math.max(1.4, Math.min(2.8, cellPx * 0.028));
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    // Corner ticks.
    const tick = Math.max(2, Math.min(5.5, cellPx * 0.07));
    for (const p of pts) {
      const dirX = Math.sign(center.x - p.x) || 1;
      const dirY = Math.sign(center.y - p.y) || 1;
      ctx.beginPath();
      ctx.moveTo(p.x + dirX * tick, p.y);
      ctx.lineTo(p.x, p.y);
      ctx.lineTo(p.x, p.y + dirY * tick);
      ctx.strokeStyle = 'rgba(255, 246, 214, 0.95)';
      ctx.lineWidth = Math.max(1.2, Math.min(2.6, cellPx * 0.032));
      ctx.stroke();
    }
  }
  ctx.restore();
  void worldSize;
}

function drawPopups3D(
  input: SceneInput,
  proj: MapProjector,
  now: number,
): void {
  const { ctx, width: w, height: h } = input;
  const visible = input.popups.filter((p) => now - p.start < p.life).slice(-14);
  if (!visible.length) return;
  for (let idx = 0; idx < visible.length; idx++) {
    const p = visible[idx];
    const age = clamp((now - p.start) / p.life, 0, 1);
    const alpha = age < 0.1 ? age / 0.1 : age > 0.72 ? Math.max(0, 1 - (age - 0.72) / 0.28) : 1;
    if (alpha <= 0.01) continue;
    const tone = POPUP_TONES[p.tone] ?? POPUP_TONES.info;
    const fontSize = clamp(w * 0.03, 11.5, 14);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `700 ${fontSize}px "DejaVu Sans", "Space Grotesk Variable", system-ui, sans-serif`;
    const textW = ctx.measureText(p.text).width;
    const textH = fontSize * 1.5;
    const padX = 11;
    const boxW = textW + padX * 2;
    const boxH = textH + 5;
    const anchor = proj.projectTile(p.tx, p.ty);
    const anchorX = anchor.x;
    const anchorY = anchor.y - proj.cellPx(anchor.unit) * 0.2;
    const rise = 12 + (1 - Math.pow(1 - age, 2)) * 28;
    const bx = clamp(anchorX - boxW / 2, 8, Math.max(8, w - boxW - 8));
    const by = clamp(anchorY - rise - boxH - p.slot * (boxH + 5), 8, Math.max(8, h - boxH - 8));
    const scale = age < 0.12 ? 0.86 + (age / 0.12) * 0.14 : 1;
    ctx.translate(bx + boxW / 2, by + boxH / 2);
    ctx.scale(scale, scale);
    ctx.translate(-(bx + boxW / 2), -(by + boxH / 2));
    ctx.shadowColor = 'rgba(20, 12, 4, 0.5)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    chamferPath(ctx, bx, by, boxW, boxH, Math.min(8, boxH * 0.36));
    ctx.fillStyle = tone.bg;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = tone.border;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = tone.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, bx + boxW / 2, by + boxH / 2 + 0.5);
    ctx.restore();
  }
}

function fakeGeoForTile(
  proj: MapProjector,
  tileX: number,
  tileY: number,
  size: number,
): { geo: FieldGeometry; cellScreen: number; screenX: number; screenY: number } {
  const point = proj.projectTile(tileX, tileY);
  const cellScreen = Math.max(12, proj.cellPx(point.unit));
  const geo: FieldGeometry = {
    ox: point.x - (tileX + 0.5) * cellScreen,
    oy: point.y - (size - 1 - tileY + 0.5) * cellScreen,
    cell: cellScreen,
    field: cellScreen * size,
    size,
  };
  return { geo, cellScreen, screenX: point.x, screenY: point.y };
}

function drawScene3D(input: SceneInput, view: MapView): void {
  const { ctx, width, height, now, state } = input;
  const size = state.size;
  const season = input.season ?? 'summer';
  const dpr = ctx.getTransform().a || 1;
  const proj = makeMapProjector(width, height, size, view);

  // 1. Cached perspective board (shadow, extruded walls, projected top face).
  const board = getBoard3DCanvas(width, height, dpr, state, season, view, proj);
  ctx.drawImage(board, 0, 0, width, height);

  // 2. Billboards: crops + decorative farmyard props, sorted far → near.
  interface Billboard {
    depth: number;
    draw: () => void;
  }
  const billboards: Billboard[] = [];
  const atlasCache = new Map<string, HTMLImageElement | null>();
  const getAtlas = (kind: string) => {
    if (!atlasCache.has(kind)) atlasCache.set(kind, plantAtlas(kind));
    return atlasCache.get(kind) ?? null;
  };

  for (let i = 0; i < state.tiles.length; i++) {
    const plant = state.tiles[i]?.plant;
    if (!plant) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    const point = proj.projectTile(x, y);
    const cellScreen = Math.max(10, proj.cellPx(point.unit));
    const p = tileEffectiveProgress(plant, i, input);
    const seed = hash01(x * 3 + 1, y * 5 + 2);
    const atlas = getAtlas(plant.kind);
    const vCount = plantVariantCount(plant.kind);
    const variant = vCount > 1 ? Math.min(vCount - 1, Math.floor(seed * vCount)) : 0;
    const stage = plantStageColumn(p.prog);
    const px = point.x - cellScreen * 0.5;
    const py = point.y - cellScreen * PLANT_BASE_Y;
    billboards.push({
      depth: point.depth,
      draw: () => {
        if (atlas) {
          drawPlantArt({
            ctx,
            kind: plant.kind,
            atlas,
            variant,
            stage,
            px,
            py,
            cell: cellScreen,
            seed,
            prog: p.prog,
            mature: p.mature,
            now,
            live: true,
            dpr,
            detail: cellScreen >= 26,
            tiny: cellScreen < 21,
          });
        } else {
          ctx.save();
          ctx.beginPath();
          ctx.rect(px, py, cellScreen, cellScreen);
          ctx.clip();
          ctx.translate(px + cellScreen / 2, py + cellScreen / 2);
          drawPlant(ctx, {
            ctx,
            s: cellScreen,
            plant,
            prog: p.prog,
            mature: p.mature,
            seed,
            now,
            rich: cellScreen >= 86,
            detail: cellScreen >= 26,
            tiny: cellScreen < 21,
          });
          ctx.restore();
        }
      },
    });
  }

  const W = MAP3D_WORLD;
  for (const prop of PROPS3D) {
    const point = proj.projectWorld(prop.u * W, prop.v * W, 0);
    const boardScreen = proj.cellPx(point.unit) * size;
    const s = boardScreen * 0.112 * prop.scale * (size <= 2 ? 0.8 : 1);
    billboards.push({
      depth: point.depth,
      draw: () => {
        ctx.save();
        ctx.translate(point.x, point.y);
        drawProp3D(ctx, prop.kind, s, now, season, prop.flip);
        ctx.restore();
      },
    });
  }

  billboards.sort((a, b) => a.depth - b.depth);
  for (const item of billboards) item.draw();

  // 3. Active tiles + hover outline projected onto the ground plane.
  if (input.activeTiles && input.activeTiles.length) {
    for (const tile of input.activeTiles) {
      drawTileQuad3D(ctx, proj, tile.x, tile.y, 'active', now);
    }
  }
  if (input.hover) {
    drawTileQuad3D(ctx, proj, input.hover.x, input.hover.y, 'hover', now);
  }

  // 4. Drones as upright billboards.
  const drones3d = sanitizeDrones(input.drones, size);
  const sorted = [...drones3d].sort((a, b) => (a.id === 0 ? 1 : 0) - (b.id === 0 ? 1 : 0));
  for (const drone of sorted) {
    const tx = drone.fx ?? drone.x;
    const ty = drone.fy ?? drone.y;
    const point = proj.projectTile(tx, ty, true);
    const cellScreen = Math.max(16, proj.cellPx(point.unit));
    const fakeGeo: FieldGeometry = {
      ox: point.x - (tx + 0.5) * cellScreen,
      oy: point.y - (size - 1 - ty + 0.5) * cellScreen,
      cell: cellScreen,
      field: cellScreen * size,
      size,
    };
    // Convert the heading from map space into screen space after yaw.
    const heading = (drone.heading ?? Math.PI / 2) + proj.yaw;
    drawDrone(ctx, fakeGeo, { ...drone, heading }, now);
  }

  // 5. Speech bubble attached to the lead drone.
  if (input.bubble) {
    const lead = drones3d.find((d) => d.id === 0) ?? drones3d[0];
    const lx = lead ? lead.fx ?? lead.x : (size - 1) / 2;
    const ly = lead ? lead.fy ?? lead.y : size / 2;
    const fake = fakeGeoForTile(proj, lx, ly, size);
    drawSpeechBubble(ctx, fake.geo, lead ? drones3d : [lead ?? { id: 0, x: lx, y: ly }], input.bubble, width, height);
  }

  // 6. Floating reward / event popups.
  if (input.animatePopups && input.popups.length) {
    drawPopups3D(input, proj, now);
  }
}


export function drawScene(input: SceneInput): void {
  input.ctx.clearRect(0, 0, input.width, input.height);
  drawScene3D(input, input.view ?? DEFAULT_MAP_VIEW);
}
