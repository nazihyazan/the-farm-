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
  apple: pal('#9c2f1c', '#e9572f', '#ffab62'),
  dino: pal('#5a6412', '#a3b12c', '#dde074'),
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
  const field = Math.max(10, minSide * (minSide >= 420 ? 0.8 : 0.84));
  const wall = clamp(field * 0.072, 7, 30);
  return {
    ox: (width - field) / 2,
    oy: Math.max(6, (height - field - wall) / 2 - field * 0.008),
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
function drawFieldFrame(ctx: CanvasRenderingContext2D, geo: FieldGeometry, season: Season = 'summer'): void {
  const P = SEASON_FRAME[season];
  const { ox, oy, field, size } = geo;
  const wall = clamp(field * 0.072, 7, 30);
  const rim = clamp(field * 0.016, 3.5, 8);
  const x0 = ox - rim;
  const y0 = oy - rim;
  const x1 = ox + field + rim;
  const y1 = oy + field + rim;

  // Soft cast shadow floating below the slab.
  ctx.save();
  ctx.shadowColor = P.shadow;
  ctx.shadowBlur = Math.min(48, field * 0.08);
  ctx.shadowOffsetX = wall * 0.35;
  ctx.shadowOffsetY = wall * 1.05;
  ctx.fillStyle = P.dropFill;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0 + wall);
  ctx.restore();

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

  // Dark recess just inside the rim so tiles sit in a shallow tray.
  ctx.fillStyle = P.tray;
  ctx.fillRect(ox, oy, field, field);

  // Coordinate ticks around the field for small and medium farms.
  const { cell } = geo;
  if (cell >= 30 && size <= 16 && size > 1) {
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
    // Two tiny diamond flies.
    const t = performance.now() * 0.001;
    for (let k = 0; k < 2; k++) {
      const fx = s * (k === 0 ? 0.2 : -0.22) + Math.cos(t * (3 + k) + k * 2) * s * 0.045;
      const fy = s * (k === 0 ? -0.06 : 0.02) + Math.sin(t * (3.6 + k) + k) * s * 0.035;
      diamond(ctx, fx, fy, Math.max(1.1, s * 0.02), Math.max(0.8, s * 0.013), 'rgba(24, 21, 15, 0.72)');
    }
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

  if (mature && rich) {
    // Tiny visiting low-poly bee.
    const t = now * 0.001;
    const bx = s * 0.27 + Math.sin(t * 2.1 + seed * 5) * s * 0.025;
    const by = hy - s * 0.12 + Math.cos(t * 2.8) * s * 0.02;
    gem(ctx, bx, by, s * 0.026, s * 0.02, '#ffe07a', '#b97c28', s * 0.012);
  }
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

function drawApple(d: PlantDraw): void {
  const { ctx, s, seed, now, tiny, detail: det } = d;
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
  if (!tiny) {
    const glow = ctx.createRadialGradient(0, s * 0.03, s * 0.02, 0, s * 0.03, s * 0.4);
    glow.addColorStop(0, `rgba(255, 127, 104, ${0.16 + pulse * 0.08})`);
    glow.addColorStop(1, 'rgba(255, 127, 104, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, s * 0.03, s * 0.4, 0, TAU);
    ctx.fill();
    lowShadow(ctx, 0, s * 0.33, s * 0.2, s * 0.05, SHADOW);
  }
  ctx.save();
  if (!tiny) ctx.translate(0, s * 0.015 + Math.sin(now * 0.003 + seed * 4) * s * 0.01);

  // Stem and folded leaf sit behind the fruit.
  if (!tiny) {
    poly(ctx, [[-s * 0.022, -s * 0.18], [s * 0.012, -s * 0.19], [s * 0.055, -s * 0.34], [s * 0.028, -s * 0.35]], '#6b4a2b');
    blade(ctx, s * 0.035, -s * 0.22, s * 0.19, -s * 0.31, s * 0.055, '#a3df88', '#3e8855', 0.48);
  }

  if (tiny) {
    const b = s * 0.3;
    poly(ctx, [[0, -b], [b * 0.9, -b * 0.15], [b * 0.55, b * 0.7], [0, b * 0.86], [-b * 0.55, b * 0.7], [-b * 0.9, -b * 0.15]], '#e3504a', '#7c1f2b', Math.max(0.5, s * 0.03));
    poly(ctx, [[0, -b], [-b * 0.9, -b * 0.15], [0, 0]], '#ff9a84');
    poly(ctx, [[0, 0], [0, b * 0.86], [-b * 0.55, b * 0.7], [-b * 0.9, -b * 0.15]], '#c43c3f');
  } else {
    lowPolySphere(ctx, 0, 0, s * 0.245, s * 0.235, {
      rings: 4,
      segs: 7,
      rotY: seed * 5 + 0.7,
      palette: PAL.apple,
      edge: 'rgba(72, 16, 22, 0.42)',
    });
    poly(ctx, [[-s * 0.15, -s * 0.07], [-s * 0.07, -s * 0.15], [-s * 0.06, -s * 0.08]], 'rgba(255, 236, 220, 0.52)');
  }
  ctx.restore();

  if (det) {
    const tw = 0.4 + 0.6 * Math.abs(Math.sin(now * 0.004 + seed * 3));
    sparkle(ctx, s * 0.22, -s * 0.26, s * (0.035 + 0.02 * tw), `rgba(255, 232, 194, ${0.45 + 0.4 * tw})`, 0.2);
  }
}

function drawDino(d: PlantDraw): void {
  const { ctx, s, seed, tiny, detail: det, now } = d;
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.0028 + seed * 5);
  if (!tiny) lowShadow(ctx, 0, s * 0.31, s * 0.33, s * 0.07, 'rgba(4, 14, 10, 0.3)');

  if (tiny) {
    const pts: Point[] = [
      [-s * 0.34, 0],
      [-s * 0.18, -s * 0.26],
      [s * 0.1, -s * 0.3],
      [s * 0.36, -s * 0.04],
      [s * 0.24, s * 0.24],
      [-s * 0.16, s * 0.26],
    ];
    poly(ctx, pts, '#3aa080', '#14463a', Math.max(0.5, s * 0.03));
    poly(ctx, [[-s * 0.18, -s * 0.26], [s * 0.1, -s * 0.3], [s * 0.06, 0], [-s * 0.22, -s * 0.02]], '#7bd6b3');
    poly(ctx, [[-s * 0.2, -s * 0.28], [-s * 0.08, -s * 0.48], [s * 0.02, -s * 0.3]], '#f0c066');
    poly(ctx, [[s * 0.08, -s * 0.42], [s * 0.22, -s * 0.3], [s * 0.12, -s * 0.26]], '#eab552');
    return;
  }

  const bob = Math.sin(now * 0.0016 + seed * 6) * s * 0.008;
  ctx.save();
  ctx.translate(0, s * 0.02 + bob);

  lowPolySphere(ctx, 0, 0, s * 0.335, s * 0.3, {
    rings: 5,
    segs: 8,
    rotY: seed * 6 + 0.25,
    palette: PAL.dino,
    edge: 'rgba(9, 46, 38, 0.48)',
  });

  // Amber dorsal plates.
  const plate = (cx: number, cy: number, w: number, h: number, rot: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    poly(ctx, [[-w, 0], [0, -h], [w, 0]], '#f0bf63', 'rgba(107, 68, 20, 0.55)', Math.max(0.6, s * 0.012));
    poly(ctx, [[-w, 0], [0, -h], [0, 0]], '#ffe199');
    ctx.restore();
  };
  plate(-s * 0.21, -s * 0.2, s * 0.085, s * 0.13, -0.34);
  plate(-s * 0.02, -s * 0.265, s * 0.1, s * 0.15, 0.02);
  plate(s * 0.17, -s * 0.225, s * 0.085, s * 0.125, 0.36);

  // Amber spots.
  gem(ctx, s * 0.14, 0, s * 0.05, s * 0.038, '#ffd88a', '#d99a40', s * 0.012);
  gem(ctx, -s * 0.13, s * 0.07, s * 0.042, s * 0.034, '#f7c674', '#c68836', s * 0.008);
  gem(ctx, s * 0.03, s * 0.13, s * 0.036, s * 0.028, '#f2bd6c', '#bd7f31', s * 0.006);

  if (det) {
    poly(ctx, [[-s * 0.17, -s * 0.09], [-s * 0.07, -s * 0.16], [-s * 0.1, -s * 0.05]], `rgba(216, 255, 235, ${0.16 + pulse * 0.14})`);
  }
  ctx.restore();
}

function drawMatureSparkle(ctx: CanvasRenderingContext2D, s: number, seed: number, now: number): void {
  const tw = 0.5 + 0.5 * Math.sin(now * 0.0036 + seed * 11);
  sparkle(ctx, s * 0.29, -s * 0.31, s * (0.038 + 0.024 * tw), `rgba(255, 228, 166, ${0.5 + tw * 0.45})`, 0.2);
}

function drawPlant(ctx: CanvasRenderingContext2D, d: PlantDraw): void {
  const { plant, tiny } = d;
  const harvestable = !['hedge', 'treasure', 'apple', 'dinosaur', 'dead_pumpkin'].includes(plant.kind);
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
    case 'apple':
      drawApple(d);
      break;
    case 'dinosaur':
      drawDino(d);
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
  if (plant.kind === 'hedge' || plant.kind === 'treasure' || plant.kind === 'apple' || plant.kind === 'dinosaur') {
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
const NON_HARVEST = new Set(['hedge', 'treasure', 'apple', 'dinosaur', 'dead_pumpkin']);
const LIVE_FX = new Set(['treasure', 'apple', 'dead_pumpkin']);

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

function drawAppleGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cell: number,
  now: number,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
  const glow = ctx.createRadialGradient(x, y, cell * 0.02, x, y, cell * 0.4);
  glow.addColorStop(0, `rgba(255, 127, 104, ${0.16 + pulse * 0.08})`);
  glow.addColorStop(1, 'rgba(255, 127, 104, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, cell * 0.4, 0, TAU);
  ctx.fill();
}

/** Animated glints/flies drawn on top of the baked treasure, apple and husk. */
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
  if (kind === 'apple') {
    const tw = 0.5 + 0.5 * Math.sin(now * 0.003 + 1.7);
    sparkle(
      ctx,
      px + cell * 0.72,
      py + cell * 0.24,
      cell * (0.035 + 0.02 * tw),
      `rgba(255, 232, 194, ${0.45 + 0.4 * tw})`,
      0.2,
    );
  } else if (kind === 'treasure') {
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
    if (o.kind === 'apple' && !o.tiny) drawAppleGlow(ctx, px + cell * 0.5, py + cell * 0.4, cell, o.now);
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
    if (o.kind === 'apple' && !o.tiny) drawAppleGlow(ctx, px + cell * 0.5, py + cell * 0.4, cell, o.now);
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
  return clamp(cell * 0.74, 20, 320);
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
  drawDroneVector(ctx, geo, drone, now);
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

export function drawScene(input: SceneInput): void {
  const { ctx, width, height, now, state } = input;
  ctx.clearRect(0, 0, width, height);
  const size = state.size;
  const season = input.season ?? 'summer';
  const geo = getGeometry(width, height, size);
  const dpr = ctx.getTransform().a || 1;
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
    // Treasure and apples stay live for their pulse/sparkle; every other crop
    // can be painted once into a sprite and blitted.
    if (useSprites && tile.plant.kind !== 'treasure' && tile.plant.kind !== 'apple') {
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
}
