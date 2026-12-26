#!/usr/bin/env python3
"""Bake 3D plant, shadow and drone sprites with Blender (Cycles, CPU).

Companion to ``render_field_textures.py``.  Every crop (five growth stages,
two variants) and special plant is modelled and lit in Blender from the same
elevated 3/4 camera (38 deg above the horizon, warm sun from the top-left,
cool sky fill) and baked into compact WebP atlases with alpha:

  plants/<kind>.webp   5 columns (growth stages) x 1-2 rows (seed variants)
  shadows.webp         5 columns x 24 rows of soft projected contact shadows
  drone.webp           8 columns (headings, 45 deg steps) x 4 rows (colourways)
  sprite_meta.json     anchors, atlas layout and rotor attachment points

The game stays a tiny Canvas 2D renderer: the atlases are plain images blitted
with drawImage, so no WebGL / three.js payload or runtime 3D engine ships.

Usage (Blender 4.x with Pillow + numpy in its Python):
  blender -b --python tools/blender/render_sprite_sheets.py -- \
      --out web/src/assets/field3d

Useful flags:
  --force              ignore cached cell PNGs in the temp folder
  --tmp DIR            cache directory for intermediate rendered cells
  --only k1,k2         render/compose only those plant kinds / 'drone'
  --shard I/N          render every Nth job (I in 0..N-1), implies --no-compose
  --no-compose         render cells only (used with --shard)
  --compose-only       skip rendering, compose atlases from cached cells
"""

import argparse
import json
import math
import os
import sys

import bpy
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import sprite_models as models  # noqa: E402

# ---------------------------------------------------------------------------
# Shared layout / camera constants (mirrored in web/src/game/spriteArt.ts)
# ---------------------------------------------------------------------------

PLANT_CELL = 288
PLANT_COLS = 5
PLANT_STAGES = [0.15, 0.35, 0.60, 0.82, 1.0]
PLANT_ELEV = 38.0
PLANT_ORTHO = 2.0
PLANT_TARGET = (0.0, 0.02, 0.79)
# Shadows are projected ground-plane silhouettes: wide and very flat because
# the camera looks down at 38 deg.  Each shadow cell covers this rectangle of
# plant-cell UV space (u right, v down) at SHADOW_PX pixels per plant cell.
SHADOW_COLS = PLANT_COLS
SHADOW_PX = 100.0
SHADOW_U0 = -0.10
SHADOW_V0 = 0.68
SHADOW_U1 = 1.40
SHADOW_V1 = 1.00
SHADOW_CELL_W = int(round((SHADOW_U1 - SHADOW_U0) * SHADOW_PX))
SHADOW_CELL_H = int(round((SHADOW_V1 - SHADOW_V0) * SHADOW_PX))
SHADOW_KX = 0.44
SHADOW_KY = 0.18

DRONE_CELL = 224
DRONE_COLS = 8
DRONE_ROWS = 4
DRONE_ELEV = 38.0
DRONE_ORTHO = 1.62
DRONE_TARGET = (0.0, 0.0, 0.50)

SAMPLES_PLANT = 22
SAMPLES_DRONE = 28

# Uniform world-space scale per kind so every plant reads at a similar size.
PLANT_SCALE = {
    'grass': 1.12, 'carrot': 2.05, 'pumpkin': 1.45, 'sunflower': 0.86, 'bush': 1.22,
    'tree': 1.02, 'cactus': 1.1, 'hedge': 1.05, 'treasure': 1.58, 'apple': 1.30,
    'dinosaur': 1.12, 'dead_pumpkin': 1.22,
}

# (kind, builder, variant_count)  Crops first, then static specials.
PLANT_DEFS = [
    ('grass', models.build_grass, 2),
    ('carrot', models.build_carrot, 2),
    ('pumpkin', models.build_pumpkin, 2),
    ('sunflower', models.build_sunflower, 2),
    ('bush', models.build_bush, 2),
    ('tree', models.build_tree, 2),
    ('cactus', models.build_cactus, 2),
    ('hedge', models.build_hedge, 1),
    ('treasure', models.build_treasure, 1),
    ('apple', models.build_apple, 1),
    ('dinosaur', models.build_dino, 1),
    ('dead_pumpkin', models.build_dead_pumpkin, 1),
]
KIND_NAMES = [k for k, _, _ in PLANT_DEFS]


def srgb(hexc, a=1.0):
    return models.srgb(hexc, a)


def project_point(P, target, elev_deg, ortho, size):
    """World point -> normalized cell coords (x right, y down) for an ortho cam."""
    e = math.radians(elev_deg)
    up = (0.0, math.sin(e), math.cos(e))
    dx = P[0] - target[0]
    dy = P[1] - target[1]
    dz = P[2] - target[2]
    u = dx * 0.0 + dy * up[1] + dz * up[2]
    x = 0.5 + dx / ortho
    y = 0.5 - u / ortho
    return [round(x, 5), round(y, 5)]


PLANT_ANCHOR = project_point((0.0, 0.0, 0.0), PLANT_TARGET, PLANT_ELEV, PLANT_ORTHO, PLANT_CELL)


# ---------------------------------------------------------------------------
# Blender scene helpers
# ---------------------------------------------------------------------------

def reset_scene(res, transparent, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.045
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 4
    sc.cycles.diffuse_bounces = 2
    sc.cycles.glossy_bounces = 2
    sc.cycles.transmission_bounces = 1
    sc.cycles.transparent_max_bounces = 4
    sc.render.resolution_x = res
    sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    sc.render.image_settings.compression = 15
    sc.render.film_transparent = transparent
    sc.render.threads_mode = 'AUTO'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    w = bpy.data.worlds.new('W')
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.58, 0.69, 0.90, 1.0)
    bg.inputs['Strength'].default_value = 0.52
    sc.world = w
    return sc


def add_camera(target, elev_deg, ortho, dist=14.0):
    th = math.radians(elev_deg)
    d = bpy.data.cameras.new('Cam')
    d.type = 'ORTHO'
    d.ortho_scale = ortho
    d.clip_start = 0.1
    d.clip_end = 100.0
    o = bpy.data.objects.new('Cam', d)
    bpy.context.collection.objects.link(o)
    o.location = (target[0], target[1] - math.cos(th) * dist, target[2] + math.sin(th) * dist)
    o.rotation_euler = (math.radians(90.0) - th, 0.0, 0.0)
    bpy.context.scene.camera = o
    return o


def add_sun(direction=(0.50, -0.30, -0.81), energy=4.35, angle_deg=4.5,
            color=(1.0, 0.94, 0.83)):
    d = bpy.data.lights.new('Sun', 'SUN')
    d.energy = energy
    d.color = color
    d.angle = math.radians(angle_deg)
    o = bpy.data.objects.new('Sun', d)
    bpy.context.collection.objects.link(o)
    o.rotation_euler = models.Vector(direction).normalized().to_track_quat('-Z', 'Y').to_euler()
    return o


def add_fill_light(target):
    """Cool sky rim/fill from the right to lift the shadow side slightly."""
    d = bpy.data.lights.new('Fill', 'SUN')
    d.energy = 0.34
    d.color = (0.72, 0.84, 1.0)
    d.angle = math.radians(25.0)
    o = bpy.data.objects.new('Fill', d)
    bpy.context.collection.objects.link(o)
    o.rotation_euler = models.Vector((-0.75, -0.35, -0.55)).normalized().to_track_quat('-Z', 'Y').to_euler()
    return o


def render_png(path):
    sc = bpy.context.scene
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------------------
# Cell rendering
# ---------------------------------------------------------------------------

def render_plant_cell(kind, builder, variant, stage, path):
    p = PLANT_STAGES[stage]
    reset_scene(PLANT_CELL, True, SAMPLES_PLANT)
    add_camera(PLANT_TARGET, PLANT_ELEV, PLANT_ORTHO)
    add_sun()
    add_fill_light(PLANT_TARGET)
    mb = models.MeshBuilder()
    builder(mb, p, variant)
    obj = mb.build(f'plant_{kind}_{variant}_{stage}')
    sc = PLANT_SCALE.get(kind, 1.0)
    obj.scale = (sc, sc, sc)
    render_png(path)


def render_drone_cell(colorway, heading, path):
    theta = math.tau * heading / DRONE_COLS
    reset_scene(DRONE_CELL, True, SAMPLES_DRONE)
    add_camera(DRONE_TARGET, DRONE_ELEV, DRONE_ORTHO)
    add_sun(energy=4.65, angle_deg=4.0)
    add_fill_light(DRONE_TARGET)
    mb = models.MeshBuilder()
    models.build_drone(mb, colorway)
    obj = mb.build(f'drone_{colorway}_{heading}')
    obj.rotation_euler = (0.0, 0.0, theta)
    render_png(path)


# ---------------------------------------------------------------------------
# Image post-processing / atlas composition
# ---------------------------------------------------------------------------

def bleed_edges(im, radius=1.6):
    """Push opaque colour into transparent texels so filtering never fringes dark."""
    arr = np.array(im.convert('RGBA')).astype(np.float32)
    a = arr[..., 3:4] / 255.0
    rgb = arr[..., :3] * a
    # Box-ish blur of premultiplied colour and alpha via PIL.
    mul = Image.fromarray(np.clip(np.concatenate([rgb, arr[..., 3:4]], axis=2), 0, 255).astype(np.uint8), 'RGBA')
    bl = np.array(mul.filter(ImageFilter.GaussianBlur(radius))).astype(np.float32)
    ba = bl[..., 3:4] / 255.0
    spread = np.where(ba > 1e-4, bl[..., :3] / np.maximum(ba, 1e-4), arr[..., :3])
    out = arr.copy()
    low = arr[..., 3:4] < 12
    out[..., :3] = np.where(low, spread, arr[..., :3])
    out[..., 3] = np.where(arr[..., 3] < 3, 0, arr[..., 3])
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA')


def make_shadow_cell(color_img):
    """Project the sprite silhouette onto the ground plane away from the sun.

    The output cell covers plant-cell UV rectangle [SHADOW_U0..SHADOW_U1] x
    [SHADOW_V0..SHADOW_V1].  Sun light travels toward +X (right) and toward
    the camera (-Y), so shadows land right and down-screen from the base.
    """
    sc = SHADOW_PX
    src_px = int(round(sc))
    src = color_img.convert('RGBA').resize((src_px, src_px), Image.LANCZOS)
    alpha = src.getchannel('A')
    W, H = SHADOW_CELL_W, SHADOW_CELL_H
    ax, ay = PLANT_ANCHOR[0] * sc, PLANT_ANCHOR[1] * sc
    kx, ky = SHADOW_KX, SHADOW_KY
    # Forward: X = xs + kx * (ay - ys) + (0 - SHADOW_U0) * sc
    #          Y = (PLANT_ANCHOR[1] + ky * (ay - ys) / sc - SHADOW_V0) * sc
    # Inverse affine dest (X, Y) -> src (xs, ys):
    #   ys = ay - (Y + SHADOW_V0*sc - PLANT_ANCHOR[1]*sc) / ky
    #   xs = X - SHADOW_U0*sc - kx * (ay - ys) / sc * sc?  (see below)
    # In UV units: V = (v' - anchorV) / ky, xs = X - (-u0)*sc - kx*V*sc
    anchor_v = PLANT_ANCHOR[1]
    a = 1.0
    b = -kx / ky
    c = SHADOW_U0 * sc - kx * (SHADOW_V0 - anchor_v) / ky * sc
    d = 0.0
    e = -1.0 / ky
    f = ay - (SHADOW_V0 - anchor_v) / ky * sc
    warped = alpha.transform((W, H), Image.AFFINE, (a, b, c, d, e, f), resample=Image.BILINEAR)
    warped = warped.filter(ImageFilter.GaussianBlur(1.55))
    arr = np.array(warped).astype(np.float32) * 0.46
    arr = np.where(arr < 4, 0, arr)
    out = np.zeros((H, W, 4), dtype=np.uint8)
    out[..., 0] = 24
    out[..., 1] = 22
    out[..., 2] = 12
    out[..., 3] = np.clip(arr, 0, 255).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def save_webp(im, path, quality=86):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, 'WEBP', quality=quality, method=5, alpha_quality=92)
    return os.path.getsize(path)


def compose_plants(args, cells_dir, out_dir, only):
    plants_dir = os.path.join(out_dir, 'plants')
    os.makedirs(plants_dir, exist_ok=True)
    shadow_atlas = Image.new(
        'RGBA', (SHADOW_CELL_W * SHADOW_COLS, SHADOW_CELL_H * len(KIND_NAMES) * 2), (0, 0, 0, 0)
    )
    meta_plants = {}
    total_bytes = 0
    for k_idx, (kind, builder, variants) in enumerate(PLANT_DEFS):
        if only and kind not in only:
            # Still fill shadows for untouched kinds if their cells already exist.
            pass
        cells = [[os.path.join(cells_dir, f'p_{kind}_{v}_{s}.png') for s in range(PLANT_COLS)]
                 for v in range(variants)]
        have_all = all(os.path.exists(c) for row in cells for c in row)
        if not have_all:
            print(f'[compose] skip {kind}: missing cells')
            continue
        atlas = Image.new('RGBA', (PLANT_CELL * PLANT_COLS, PLANT_CELL * variants), (0, 0, 0, 0))
        for v in range(variants):
            for s in range(PLANT_COLS):
                im = Image.open(cells[v][s]).convert('RGBA')
                if im.size != (PLANT_CELL, PLANT_CELL):
                    im = im.resize((PLANT_CELL, PLANT_CELL), Image.LANCZOS)
                im = bleed_edges(im)
                atlas.paste(im, (s * PLANT_CELL, v * PLANT_CELL))
                sh_row = k_idx * 2 + v
                sh = make_shadow_cell(im)
                shadow_atlas.paste(sh, (s * SHADOW_CELL_W, sh_row * SHADOW_CELL_H))
        # Static kinds only have row 0; leave row 1 empty in the shadow atlas.
        mb = save_webp(atlas, os.path.join(plants_dir, f'{kind}.webp'))
        total_bytes += mb
        meta_plants[kind] = {'variants': variants}
        print(f'[compose] plants/{kind}.webp {atlas.size[0]}x{atlas.size[1]} {mb // 1024}KB')
    sh_bytes = save_webp(shadow_atlas, os.path.join(out_dir, 'shadows.webp'), quality=82)
    total_bytes += sh_bytes
    print(f'[compose] shadows.webp {shadow_atlas.size[0]}x{shadow_atlas.size[1]} {sh_bytes // 1024}KB')
    return meta_plants, total_bytes


def compose_drone(cells_dir, out_dir, meta):
    atlas = Image.new('RGBA', (DRONE_CELL * DRONE_COLS, DRONE_CELL * DRONE_ROWS), (0, 0, 0, 0))
    for cw in range(DRONE_ROWS):
        for h in range(DRONE_COLS):
            path = os.path.join(cells_dir, f'd_{cw}_{h}.png')
            if not os.path.exists(path):
                print(f'[compose] skip drone row {cw} col {h}: missing {path}')
                return None
            im = Image.open(path).convert('RGBA')
            if im.size != (DRONE_CELL, DRONE_CELL):
                im = im.resize((DRONE_CELL, DRONE_CELL), Image.LANCZOS)
            atlas.paste(bleed_edges(im), (h * DRONE_CELL, cw * DRONE_CELL))
    mb = save_webp(atlas, os.path.join(out_dir, 'drone.webp'))
    print(f'[compose] drone.webp {atlas.size[0]}x{atlas.size[1]} {mb // 1024}KB')
    # Project the rotor anchors + visual centre for each baked heading.
    centers = []
    rotors = []
    for h in range(DRONE_COLS):
        th = math.tau * h / DRONE_COLS
        ct, st = math.cos(th), math.sin(th)

        def rot(x, y, z):
            return (x * ct - y * st, x * st + y * ct, z)

        centers.append(project_point(rot(0.0, 0.0, 0.575), DRONE_TARGET, DRONE_ELEV, DRONE_ORTHO, DRONE_CELL))
        row = []
        for (rx, ry) in models.DRONE_ROTOR_CENTERS:
            row.append(project_point(rot(rx, ry, models.DRONE_ROTOR_PLANE_Z), DRONE_TARGET, DRONE_ELEV, DRONE_ORTHO, DRONE_CELL))
        rotors.append(row)
    meta['drone'].update({
        'cell': DRONE_CELL,
        'cols': DRONE_COLS,
        'rows': DRONE_ROWS,
        'center': centers,
        'rotors': rotors,
        'rotorRadius': round(models.DRONE_ROTOR_RADIUS / DRONE_ORTHO, 5),
    })
    return mb


def main():
    argv = sys.argv
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    else:
        argv = []
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='web/src/assets/field3d')
    ap.add_argument('--tmp', default='/tmp/opencode/sprite_bake')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--only', default='')
    ap.add_argument('--shard', default='')
    ap.add_argument('--no-compose', action='store_true')
    ap.add_argument('--compose-only', action='store_true')
    args = ap.parse_args(argv)

    out_dir = os.path.abspath(args.out)
    cells_dir = os.path.join(os.path.abspath(args.tmp), 'cells')
    os.makedirs(cells_dir, exist_ok=True)
    os.makedirs(out_dir, exist_ok=True)
    only = set(x.strip() for x in args.only.split(',') if x.strip())

    # Enumerate render jobs.
    jobs = []
    for kind, builder, variants in PLANT_DEFS:
        if only and kind not in only:
            continue
        for v in range(variants):
            for s in range(PLANT_COLS):
                jobs.append(('plant', kind, builder, v, s))
    if not only or 'drone' in only:
        for cw in range(DRONE_ROWS):
            for h in range(DRONE_COLS):
                jobs.append(('drone', cw, h))

    if args.shard:
        idx, total = (int(x) for x in args.shard.split('/'))
        jobs = [j for i, j in enumerate(jobs) if i % total == idx]

    if not args.compose_only:
        for n, job in enumerate(jobs):
            if job[0] == 'plant':
                _, kind, builder, v, s = job
                path = os.path.join(cells_dir, f'p_{kind}_{v}_{s}.png')
                if os.path.exists(path) and not args.force:
                    continue
                print(f'[render] plant {kind} v{v} stage{s} ({n + 1}/{len(jobs)})', flush=True)
                render_plant_cell(kind, builder, v, s, path)
            else:
                _, cw, h = job
                path = os.path.join(cells_dir, f'd_{cw}_{h}.png')
                if os.path.exists(path) and not args.force:
                    continue
                print(f'[render] drone cw{cw} heading{h} ({n + 1}/{len(jobs)})', flush=True)
                render_drone_cell(cw, h, path)

    if args.no_compose or args.shard:
        print('[done] cells rendered (composition skipped)')
        return

    meta = {
        'plant': {
            'cell': PLANT_CELL,
            'cols': PLANT_COLS,
            'stages': PLANT_STAGES,
            'anchor': PLANT_ANCHOR,
            'kinds': {},
        },
        'shadow': {
            'cellW': SHADOW_CELL_W,
            'cellH': SHADOW_CELL_H,
            'cols': SHADOW_COLS,
            'u0': SHADOW_U0,
            'v0': SHADOW_V0,
            'width': round(SHADOW_U1 - SHADOW_U0, 4),
            'height': round(SHADOW_V1 - SHADOW_V0, 4),
            'kinds': KIND_NAMES,
        },
        'drone': {
            'colorways': [c['name'] for c in models.DRONE_COLORWAYS],
        },
    }
    plants_meta, total = compose_plants(args, cells_dir, out_dir, only)
    # Preserve already-known kinds when composing only a subset.
    meta_path = os.path.join(out_dir, 'sprite_meta.json')
    if only and os.path.exists(meta_path):
        try:
            old = json.load(open(meta_path))
            merged = dict(old.get('plant', {}).get('kinds', {}))
            merged.update(plants_meta)
            plants_meta = merged
            drone_old = old.get('drone', {})
            meta['drone'] = {**drone_old, **meta['drone']}
        except Exception:
            pass
    meta['plant']['kinds'] = {k: {'variants': v['variants']} for k, v in plants_meta.items()}
    drone_bytes = compose_drone(cells_dir, out_dir, meta)
    if drone_bytes:
        total += drone_bytes
    with open(meta_path, 'w') as fh:
        json.dump(meta, fh, separators=(',', ':'))
    print(f'[done] wrote {meta_path} ({total // 1024}KB this pass)')


if __name__ == '__main__':
    main()
