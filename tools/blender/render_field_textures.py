#!/usr/bin/env python3
"""Render the farm's 3D terrain art with Blender (Cycles, CPU).

The game itself stays on a tiny Canvas 2D renderer (no WebGL engine at
runtime). This offline tool models and lights real low-poly geometry in
Blender and bakes it into compact JPEG texture atlases:

  grass_<season>.jpg   1024x1024  2x2 atlas of four grass tile renders
  soil_<season>.jpg    1024x1024  2x2 atlas of four ploughed-soil renders
  rim_<season>.jpg      512x512   seamless-packed island rim/top texture
  wall_<season>.jpg    1536x96    front soil-wall cross-section

Usage (Blender 4.x):
  blender -b --python tools/blender/render_field_textures.py -- \
      --out web/src/assets/field3d

Requires Pillow in the Python Blender uses (or the script falls back to a
tiny pure-Blender save). All geometry, seeds and palettes live in this file
so the nine textures are fully reproducible.
"""

import argparse
import math
import os
import random
import struct
import sys
import zlib
from types import SimpleNamespace

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

try:
    from PIL import Image
except Exception:  # pragma: no cover - fallback handled by save helpers
    Image = None


# ---------------------------------------------------------------------------
# Colour helpers
# ---------------------------------------------------------------------------

def srgb(hex_color, alpha=1.0):
    """sRGB hex -> linear RGBA tuple for Blender shader inputs."""
    h = hex_color.lstrip('#')
    vals = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]

    def to_linear(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (to_linear(vals[0]), to_linear(vals[1]), to_linear(vals[2]), alpha)


def mix_hex(a, b, t):
    ha = a.lstrip('#')
    hb = b.lstrip('#')
    out = []
    for i in (0, 2, 4):
        ca = int(ha[i:i + 2], 16)
        cb = int(hb[i:i + 2], 16)
        out.append(round(ca + (cb - ca) * t))
    return '#%02x%02x%02x' % tuple(out)


# ---------------------------------------------------------------------------
# Season palettes (sRGB). Summer preserves the original game's gold/green look.
# ---------------------------------------------------------------------------

SEASONS = {
    'summer': {
        'grass_ground': ['#2c6214', '#3f7f19', '#559b21', '#6db02e'],
        'grass_blades': ['#3f7a16', '#58941d', '#74ad29', '#91c43c'],
        'clover': ['#6ba733', '#84bb42', '#528d26'],
        'flowers': [
            ['#7c49d8', '#a477f2', '#d7bfff'],
            ['#7c49d8', '#9a68e8', '#c9a8ff'],
            ['#f2f4ff', '#ffffff', '#eef3ff'],
            ['#f2e48a', '#fff0a8', '#fff7cc'],
        ],
        'flower_center': '#ffd45c',
        'stones': ['#8d826f', '#726955', '#b1a58e'],
        'soil': ['#8a4414', '#a5561b', '#bd6823', '#d17c31', '#e29545'],
        'soil_clods': ['#7b3c10', '#9f5118', '#c3722a', '#62300c'],
        'soil_stones': ['#9c8a72', '#7b6c58', '#c0a887'],
        'snow': None,
        'leaves': None,
        'sprout': None,
        'wall': ['#7b4418', '#9a5820', '#b56d2c', '#cf8539', '#df9a4b'],
        'wall_stones': ['#a89274', '#85725a', '#c4ad8c'],
        'rim_ground': ['#8b4e1b', '#a66026', '#bd7432', '#d18941'],
        'rim_stones': ['#b99c71', '#9b8059', '#d1b58c', '#7b6445'],
        'sun': (1.0, 0.93, 0.80),
        'sun_energy': 3.8,
    },
    'spring': {
        'grass_ground': ['#356f1a', '#4f9225', '#6bb033', '#8ac74a'],
        'grass_blades': ['#4a8b21', '#67a72e', '#89c246', '#a8d763'],
        'clover': ['#7ebf47', '#9ad35f', '#5da434'],
        'flowers': [
            ['#ff8fba', '#ffb6d1', '#ffe0ed'],
            ['#ff8fba', '#f7a3c4', '#ffd2e3'],
            ['#f8f6ff', '#ffffff', '#f3efff'],
            ['#ffe17a', '#ffed9d', '#fff6c8'],
        ],
        'flower_center': '#ffd24e',
        'stones': ['#9b8e79', '#7d715d', '#bcae94'],
        'soil': ['#914a16', '#ad5b1c', '#c76c25', '#dc8032', '#ea9440'],
        'soil_clods': ['#83400f', '#a85518', '#cd772c', '#6a320b'],
        'soil_stones': ['#a39177', '#84735d', '#c9ae87'],
        'snow': None,
        'leaves': None,
        'sprout': ['#5f9e26', '#86bf3d', '#b0dc5d'],
        'wall': ['#8c501d', '#ad672a', '#c67e39', '#dc9647', '#e9aa5b'],
        'wall_stones': ['#b49d7d', '#917c62', '#d0b794'],
        'rim_ground': ['#92531f', '#ae682c', '#c87d39', '#dc9649'],
        'rim_stones': ['#c2a67c', '#a48a64', '#d9bf97', '#846b4b'],
        'sun': (1.0, 0.95, 0.84),
        'sun_energy': 4.0,
    },
    'autumn': {
        'grass_ground': ['#665418', '#8a7422', '#ad9230', '#c9ad44'],
        'grass_blades': ['#8a7222', '#a98c2b', '#c7a93c', '#e0c259'],
        'clover': ['#9c8732', '#b59d43', '#7e6b27'],
        'flowers': [
            ['#d98a2e', '#eaa947', '#f6c76f'],
            ['#c76328', '#dd7f38', '#efa45a'],
        ],
        'flower_center': '#7d4316',
        'stones': ['#93836a', '#766854', '#b09c80'],
        'soil': ['#6f3713', '#8a4517', '#a2521d', '#b96124', '#cf752f'],
        'soil_clods': ['#5f2e0d', '#7d3d12', '#9c4d1b', '#4d240a'],
        'soil_stones': ['#948069', '#746451', '#b59a7a'],
        'snow': None,
        'leaves': ['#c2531d', '#dc6b25', '#e88c30', '#a83c16', '#eab13e', '#b9441a'],
        'sprout': None,
        'wall': ['#673413', '#834418', '#9e531f', '#b66427', '#c87835'],
        'wall_stones': ['#988267', '#786652', '#b39a7b'],
        'rim_ground': ['#75401a', '#8f4e1f', '#a95e28', '#be7034'],
        'rim_stones': ['#a88c68', '#8b7253', '#c0a37d', '#6e5940'],
        'sun': (1.0, 0.90, 0.74),
        'sun_energy': 3.6,
    },
    'winter': {
        'grass_ground': ['#c3d4e4', '#dbe8f3', '#eef5fc', '#ffffff'],
        'grass_blades': ['#9b8b6f', '#b6a586', '#d2c3a4', '#8a7a61'],
        'clover': [],
        'flowers': [],
        'flower_center': '#ffffff',
        'stones': ['#6d747d', '#565d67', '#8b929b'],
        'soil': ['#5a5148', '#6e6459', '#82776a', '#978b7c', '#aca08f'],
        'soil_clods': ['#4e463e', '#655b50', '#7b6f62', '#3f3832'],
        'soil_stones': ['#8b8e94', '#6d7178', '#a7abb2'],
        'snow': ['#f4faff', '#e4eff9', '#ffffff', '#d8e7f4'],
        'leaves': None,
        'sprout': None,
        'wall': ['#504a43', '#655d54', '#7a7065', '#908476', '#a4998b'],
        'wall_stones': ['#8a8d93', '#6b6f76', '#a7abb1'],
        'rim_ground': ['#6b645b', '#837a6f', '#9a9083', '#b1a698'],
        'rim_stones': ['#a9adb4', '#868b93', '#c5c9cf', '#636870'],
        'sun': (0.97, 0.97, 1.0),
        'sun_energy': 3.4,
    },
}

SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter']
SAMPLES = 48


# ---------------------------------------------------------------------------
# Scene helpers
# ---------------------------------------------------------------------------

def reset_scene(res_x, res_y, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.04
    scene.cycles.use_denoising = False
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.compression = 15
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0
    world = bpy.data.worlds.new('FarmFill')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.32, 0.44, 0.62, 1.0)
    bg.inputs['Strength'].default_value = 0.42
    scene.world = world
    return scene


def add_ortho_camera(location, rotation, ortho_scale, res_x, res_y):
    data = bpy.data.cameras.new('FarmCam')
    data.type = 'ORTHO'
    data.ortho_scale = ortho_scale
    data.clip_start = 0.1
    data.clip_end = 100.0
    obj = bpy.data.objects.new('FarmCam', data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    bpy.context.scene.camera = obj
    return obj


def add_sun(direction, energy=3.8, angle_deg=4.0, color=(1.0, 0.93, 0.8)):
    data = bpy.data.lights.new('FarmSun', 'SUN')
    data.energy = energy
    data.color = color
    data.angle = math.radians(angle_deg)
    obj = bpy.data.objects.new('FarmSun', data)
    bpy.context.collection.objects.link(obj)
    obj.rotation_euler = Vector(direction).normalized().to_track_quat('-Z', 'Y').to_euler()
    return obj


def link_mesh(name, verts, faces, materials, face_mats=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for mat in materials:
        mesh.materials.append(mat)
    if face_mats:
        for poly, mi in zip(mesh.polygons, face_mats):
            poly.material_index = mi
    for poly in mesh.polygons:
        poly.use_smooth = False
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


class Accum:
    """Merge many low-poly instances into one flat-shaded mesh per material set."""

    def __init__(self):
        self.verts = []
        self.faces = []
        self.mats = []

    def add(self, template, matrix, mat_index):
        tv, tf = template
        base = len(self.verts)
        for co in tv:
            p = matrix @ Vector(co)
            self.verts.append((p.x, p.y, p.z))
        for face in tf:
            self.faces.append(tuple(base + i for i in face))
            self.mats.append(mat_index)

    def build(self, name, materials):
        if not self.verts:
            return None
        return link_mesh(name, self.verts, self.faces, materials, self.mats)


def make_matte(name, hex_color, roughness=0.88):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = srgb(hex_color)
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def make_mottled(name, colors, scale=1.5, detail=4.0, bump=0.32, roughness=0.94):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = roughness
    coord = nt.nodes.new('ShaderNodeTexCoord')
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (scale, scale, scale)
    nt.links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1.0
    noise.inputs['Detail'].default_value = detail
    noise.inputs['Roughness'].default_value = 0.58
    nt.links.new(mapping.outputs['Vector'], noise.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    els = ramp.color_ramp.elements
    n = len(colors)
    if n == 1:
        els[0].position = 0.0
        els[0].color = srgb(colors[0])
        els[1].position = 1.0
        els[1].color = srgb(colors[0])
    else:
        positions = [0.34 + (0.66 * i / (n - 1)) for i in range(n)]
        positions[-1] = 0.82
        els[0].position = positions[0]
        els[0].color = srgb(colors[0])
        els[1].position = positions[-1]
        els[1].color = srgb(colors[-1])
        for i in range(1, n - 1):
            el = els.new(positions[i])
            el.color = srgb(colors[i])
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    if bump > 0:
        noise2 = nt.nodes.new('ShaderNodeTexNoise')
        noise2.inputs['Scale'].default_value = 9.0
        noise2.inputs['Detail'].default_value = 3.0
        noise2.inputs['Roughness'].default_value = 0.6
        nt.links.new(mapping.outputs['Vector'], noise2.inputs['Vector'])
        bump_node = nt.nodes.new('ShaderNodeBump')
        bump_node.inputs['Strength'].default_value = bump
        bump_node.inputs['Distance'].default_value = 0.06
        nt.links.new(noise2.outputs['Fac'], bump_node.inputs['Height'])
        nt.links.new(bump_node.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def save_png(render_path, final_path, resized=None, mirror=None, quality=90):
    """Convert Blender's PNG into an optimized JPEG (via Pillow when present)."""
    if Image is not None:
        im = Image.open(render_path).convert('RGB')
        if resized:
            im = im.resize(resized, Image.LANCZOS)
        if mirror:
            w, h = im.size
            half = (w // 2, h // 2)
            small = im.resize(half, Image.LANCZOS)
            out = Image.new('RGB', (w, h))
            out.paste(small, (0, 0))
            out.paste(small.transpose(Image.FLIP_LEFT_RIGHT), (half[0], 0))
            out.paste(small.transpose(Image.FLIP_TOP_BOTTOM), (0, half[1]))
            out.paste(
                small.transpose(Image.FLIP_LEFT_RIGHT).transpose(Image.FLIP_TOP_BOTTOM),
                (half[0], half[1]),
            )
            im = out
        im.save(final_path, 'JPEG', quality=quality, optimize=True, progressive=True)
        return
    # Fallback: Blender's own JPEG save (no atlas/mirror support).
    if resized is None and not mirror:
        im = bpy.data.images.load(render_path)
        im.filepath_raw = final_path
        im.file_format = 'JPEG'
        im.save()
    else:
        raise RuntimeError('Pillow is required for atlas/mirror output')


def render_to(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------------------
# Mesh templates
# ---------------------------------------------------------------------------

def blade_template(length, height, width, fold=0.035):
    """Folded tapered leaf leaning along +X, with a raised center ridge."""
    v = [
        (0.0, -width, 0.0),                       # 0 base left
        (0.0, 0.0, fold * 0.35),                  # 1 base ridge
        (0.0, width, 0.0),                        # 2 base right
        (length * 0.52, -width * 0.84, height * 0.56),   # 3 mid left
        (length * 0.52, 0.0, height * 0.56 + fold),      # 4 mid ridge
        (length * 0.52, width * 0.84, height * 0.56),    # 5 mid right
        (length, 0.0, height),                    # 6 tip
    ]
    f = [
        (1, 0, 3, 4),
        (1, 4, 5, 2),
        (4, 3, 6),
        (4, 6, 5),
    ]
    return (v, f)


def disc_template(sides=6, dome=0.08):
    v = [(0.0, 0.0, dome)]
    for i in range(sides):
        a = (i / sides) * math.tau
        v.append((math.cos(a), math.sin(a), 0.0))
    f = []
    for i in range(sides):
        f.append((0, i + 1, (i + 1) % sides + 1))
    return (v, f)


def ico_template():
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    verts = [tuple(v.co) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return (verts, faces)


BLADE_TALL = blade_template(0.42, 0.46, 0.058, 0.045)
BLADE_MID = blade_template(0.46, 0.30, 0.066, 0.042)
BLADE_LOW = blade_template(0.38, 0.15, 0.078, 0.035)
BLADE_STALK = blade_template(0.26, 0.44, 0.020, 0.012)
DISC = disc_template(6, 0.085)
DISC_FINE = disc_template(5, 0.07)
ICO = ico_template()


def transform(loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    m = Matrix.Translation(loc) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    m = m @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    return m


def grid_object(name, x0, x1, y0, y1, nx, ny, height_fn, material):
    verts = []
    for j in range(ny + 1):
        y = y0 + (y1 - y0) * (j / ny)
        for i in range(nx + 1):
            x = x0 + (x1 - x0) * (i / nx)
            verts.append((x, y, height_fn(x, y)))
    faces = []
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            b = a + 1
            c = a + nx + 1
            d = c + 1
            faces.append((a, b, d, c))
    return link_mesh(name, verts, faces, [material])


# ---------------------------------------------------------------------------
# Grass tiles
# ---------------------------------------------------------------------------

def grass_height(seed):
    ph1 = seed * 1.37
    ph2 = seed * 2.11

    def fn(x, y):
        return (
            0.030 * math.sin(x * 1.55 + ph1) * math.cos(y * 1.25 + ph2)
            + 0.022 * math.sin((x + y * 0.7) * 2.3 + ph1 * 0.6)
            + 0.012 * math.cos(y * 3.1 - x * 0.8 + ph2)
        )

    return fn


def build_grass(season_name, variant, render_path):
    pal = SEASONS[season_name]
    seed = 1000 + variant * 131 + SEASON_ORDER.index(season_name) * 37
    rng = random.Random(seed)
    reset_scene(512, 512, SAMPLES)
    add_ortho_camera((0, 0, 8), (0, 0, 0), 4.0, 512, 512)
    add_sun((0.48, -0.5, -0.82), energy=pal['sun_energy'], angle_deg=4.0, color=pal['sun'])

    gh = grass_height(seed)
    ground_mat = make_mottled(
        'GrassGround',
        pal['grass_ground'],
        scale=1.15,
        detail=5.0,
        bump=0.38,
        roughness=0.95,
    )
    grid_object('GrassGround', -2.0, 2.0, -2.0, 2.0, 30, 30, gh, ground_mat)

    blades = Accum()
    blade_mats = [make_matte(f'Blade{i}', c, 0.82) for i, c in enumerate(pal['grass_blades'])]
    winter = season_name == 'winter'
    tuft_count = 26 if winter else 52
    for _ in range(tuft_count):
        cx = rng.uniform(-1.84, 1.84)
        cy = rng.uniform(-1.84, 1.84)
        if winter:
            # Sparse dry stalks poking through the snow.
            n = rng.choice([1, 1, 2])
            for k in range(n):
                ox = cx + rng.uniform(-0.12, 0.12)
                oy = cy + rng.uniform(-0.12, 0.12)
                sc = rng.uniform(0.55, 0.95)
                m = transform(
                    (ox, oy, gh(ox, oy) - 0.005),
                    (rng.uniform(-0.28, 0.28), rng.uniform(-0.25, 0.25), rng.uniform(0, math.tau)),
                    (sc, sc, sc),
                )
                blades.add(BLADE_STALK, m, rng.randrange(len(blade_mats)))
            continue
        n = rng.choice([2, 3, 3, 4, 4])
        for k in range(n):
            ox = cx + rng.uniform(-0.085, 0.085)
            oy = cy + rng.uniform(-0.085, 0.085)
            tpl = rng.choice([BLADE_TALL, BLADE_MID, BLADE_MID, BLADE_LOW])
            sc = rng.uniform(0.55, 0.98)
            m = transform(
                (ox, oy, gh(ox, oy) - 0.004),
                (rng.uniform(-0.32, 0.32), rng.uniform(-0.5, 0.22), rng.uniform(0, math.tau)),
                (sc, sc, sc),
            )
            blades.add(tpl, m, rng.randrange(len(blade_mats)))
    blades.build('GrassBlades', blade_mats)

    # Clover patches (skipped in winter).
    if pal['clover']:
        clover = Accum()
        clover_mats = [make_matte(f'Clover{i}', c, 0.86) for i, c in enumerate(pal['clover'])]
        clusters = 7 if season_name in ('spring', 'summer') else 4
        for _ in range(clusters):
            cx = rng.uniform(-1.65, 1.65)
            cy = rng.uniform(-1.65, 1.65)
            for _k in range(rng.randint(3, 5)):
                px = cx + rng.uniform(-0.36, 0.36)
                py = cy + rng.uniform(-0.36, 0.36)
                base_rot = rng.uniform(0, math.tau)
                size = rng.uniform(0.085, 0.13)
                for i in range(3):
                    a = base_rot + i * math.tau / 3
                    lx = px + math.cos(a) * size * 0.72
                    ly = py + math.sin(a) * size * 0.72
                    m = transform(
                        (lx, ly, gh(lx, ly) + 0.012),
                        (rng.uniform(-0.1, 0.1), rng.uniform(-0.14, -0.03), a + math.pi / 2),
                        (size, size * 0.88, size * 0.95),
                    )
                    clover.add(DISC_FINE, m, rng.randrange(len(clover_mats)))
        clover.build('Clover', clover_mats)

    # Flowers.
    if pal['flowers']:
        flowers = Accum()
        flower_mats = []
        for pi, group in enumerate(pal['flowers']):
            for ci, col in enumerate(group):
                flower_mats.append(make_matte(f'Petal{pi}_{ci}', col, 0.78))
        center_mat = make_matte('FlowerCenter', pal['flower_center'], 0.75)
        flower_mats.append(center_mat)
        center_index = len(flower_mats) - 1
        count = 7 if season_name in ('spring', 'summer') else 3
        for _ in range(count):
            px = rng.uniform(-1.62, 1.62)
            py = rng.uniform(-1.62, 1.62)
            group_i = rng.randrange(len(pal['flowers']))
            group_size = 3
            group_base = group_i * group_size
            size = rng.uniform(0.10, 0.145)
            base_rot = rng.uniform(0, math.tau)
            z = gh(px, py) + 0.02
            for i in range(5):
                a = base_rot + i * math.tau / 5
                fx = px + math.cos(a) * size * 0.64
                fy = py + math.sin(a) * size * 0.64
                petal_mat = group_base + (0 if i % 2 == 0 else 1)
                m = transform(
                    (fx, fy, z + (0.012 if i % 2 == 0 else 0.0)),
                    (0.1, rng.uniform(-0.2, -0.05), a + math.pi / 2),
                    (size * 0.64, size * 0.44, size * 0.58),
                )
                flowers.add(DISC_FINE, m, petal_mat)
            m = transform((px, py, z + 0.03), (0, 0, base_rot), (size * 0.29, size * 0.29, size * 0.45))
            flowers.add(DISC_FINE, m, center_index)
        flowers.build('Flowers', flower_mats)

    # Pebbles.
    rocks = Accum()
    rock_mats = [make_matte(f'Rock{i}', c, 0.9) for i, c in enumerate(pal['stones'])]
    for _ in range(rng.randint(4, 6)):
        px = rng.uniform(-1.7, 1.7)
        py = rng.uniform(-1.7, 1.7)
        sc = rng.uniform(0.07, 0.13)
        m = transform(
            (px, py, gh(px, py) + sc * 0.25),
            (rng.uniform(0, 3), rng.uniform(0, 3), rng.uniform(0, 3)),
            (sc * rng.uniform(0.8, 1.25), sc * rng.uniform(0.75, 1.15), sc * rng.uniform(0.45, 0.72)),
        )
        rocks.add(ICO, m, rng.randrange(len(rock_mats)))
    rocks.build('Pebbles', rock_mats)

    # Autumn fallen leaves.
    if pal['leaves']:
        leaves = Accum()
        leaf_mats = [make_matte(f'Leaf{i}', c, 0.82) for i, c in enumerate(pal['leaves'])]
        for _ in range(rng.randint(16, 22)):
            px = rng.uniform(-1.82, 1.82)
            py = rng.uniform(-1.82, 1.82)
            size = rng.uniform(0.09, 0.15)
            m = transform(
                (px, py, gh(px, py) + 0.014),
                (rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), rng.uniform(0, math.tau)),
                (size, size * 0.58, size * 0.55),
            )
            leaves.add(DISC, m, rng.randrange(len(leaf_mats)))
        leaves.build('FallenLeaves', leaf_mats)

    # Winter snow drifts.
    if pal['snow']:
        snow = Accum()
        snow_mats = [make_matte(f'Snow{i}', c, 0.92) for i, c in enumerate(pal['snow'])]
        for _ in range(9):
            px = rng.uniform(-1.75, 1.75)
            py = rng.uniform(-1.75, 1.75)
            sx = rng.uniform(0.26, 0.5)
            sy = rng.uniform(0.2, 0.38)
            m = transform(
                (px, py, gh(px, py) + 0.01),
                (0, 0, rng.uniform(0, math.tau)),
                (sx, sy, rng.uniform(0.05, 0.085)),
            )
            snow.add(DISC, m, rng.randrange(len(snow_mats)))
        snow.build('SnowDrifts', snow_mats)

    render_to(render_path)


# ---------------------------------------------------------------------------
# Soil tiles
# ---------------------------------------------------------------------------

RIDGE_ROWS = [0.0, 0.24, 0.5, 0.76, 1.0]
RIDGE_PROFILE = [0.0, 0.72, 1.0, 0.72, 0.0]


def ridge_height_at(y, ridges=5, amplitude=0.15):
    t = ((y + 2.0) / 4.0) * ridges
    k = math.floor(t)
    frac = t - k
    for i in range(4):
        a, b = RIDGE_ROWS[i], RIDGE_ROWS[i + 1]
        if frac <= b or i == 3:
            u = max(0.0, min(1.0, (frac - a) / (b - a)))
            return amplitude * (RIDGE_PROFILE[i] + (RIDGE_PROFILE[i + 1] - RIDGE_PROFILE[i]) * u)
    return 0.0


def build_soil(season_name, variant, render_path):
    pal = SEASONS[season_name]
    seed = 2000 + variant * 149 + SEASON_ORDER.index(season_name) * 41
    rng = random.Random(seed)
    reset_scene(512, 512, SAMPLES)
    add_ortho_camera((0, 0, 8), (0, 0, 0), 4.0, 512, 512)
    add_sun((0.48, -0.5, -0.82), energy=pal['sun_energy'], angle_deg=4.0, color=pal['sun'])

    ridges = 5
    amplitude = 0.17
    cols = 17
    rows = []
    phases = [rng.uniform(0, math.tau) for _ in range(ridges * 4 + 1)]
    for k in range(ridges):
        for r in range(4):
            frac = RIDGE_ROWS[r]
            row = []
            for ci in range(cols):
                x = -2.0 + 4.0 * ci / (cols - 1)
                base_y = -2.0 + (k + frac) * 4.0 / ridges
                meander = 0.035 * math.sin(x * 1.45 + phases[k * 4 + r]) if not (k == 0 and r == 0) else 0.0
                y = max(-2.0, min(2.0, base_y + meander))
                z = amplitude * RIDGE_PROFILE[r] * (0.9 + 0.18 * math.sin(x * 0.9 + phases[k * 4 + r] * 1.7))
                z += (rng.random() - 0.5) * 0.016
                row.append((x, y, z))
            rows.append(row)
    # Closed boundary row at +2.
    last_row = []
    for ci in range(cols):
        x = -2.0 + 4.0 * ci / (cols - 1)
        last_row.append((x, 2.0, (rng.random() - 0.5) * 0.012))
    rows.append(last_row)

    soil_cols = pal['soil']
    soil_mats = [make_matte(f'Soil{i}', c, 0.93) for i, c in enumerate(soil_cols)]
    verts = [p for row in rows for p in row]
    faces = []
    face_mats = []
    for ri in range(len(rows) - 1):
        r_in_ridge = ri % 4
        for ci in range(cols - 1):
            a = ri * cols + ci
            b = a + 1
            c = a + cols
            d = c + 1
            faces.append((a, b, d, c))
            if r_in_ridge == 0:
                mi = 1 if rng.random() < 0.55 else 0
            elif r_in_ridge == 1:
                mi = 3 if rng.random() < 0.45 else 2
            elif r_in_ridge == 2:
                mi = 4 if rng.random() < 0.45 else 3
            else:
                mi = 1 if rng.random() < 0.6 else 0
            face_mats.append(min(mi, len(soil_mats) - 1))
    link_mesh('SoilSurface', verts, faces, soil_mats, face_mats)

    # Clods and embedded stones.
    clod = Accum()
    clod_mats = [make_matte(f'Clod{i}', c, 0.9) for i, c in enumerate(pal['soil_clods'])]
    stone_mats = [make_matte(f'SoilStone{i}', c, 0.88) for i, c in enumerate(pal['soil_stones'])]
    for _ in range(30):
        px = rng.uniform(-1.88, 1.88)
        py = rng.uniform(-1.88, 1.88)
        z = ridge_height_at(py, ridges, amplitude) * rng.uniform(0.82, 1.02)
        sc = rng.uniform(0.045, 0.105)
        if rng.random() < 0.22:
            mats = stone_mats
            m = transform(
                (px, py, z + sc * 0.16),
                (rng.uniform(0, 3), rng.uniform(0, 3), rng.uniform(0, 3)),
                (sc * 1.05, sc * 0.9, sc * 0.55),
            )
        else:
            mats = clod_mats
            m = transform(
                (px, py, z + sc * 0.2),
                (rng.uniform(0, 3), rng.uniform(0, 3), rng.uniform(0, 3)),
                (sc * rng.uniform(0.9, 1.35), sc * rng.uniform(0.75, 1.1), sc * rng.uniform(0.5, 0.8)),
            )
        if mats is clod_mats:
            clod.add(ICO, m, rng.randrange(len(clod_mats)))
        else:
            clod.add(ICO, m, len(clod_mats) + rng.randrange(len(stone_mats)))
    clod.build('SoilClods', clod_mats + stone_mats)

    # Seasonal dressing on the soil tile.
    if pal['leaves']:
        leaves = Accum()
        leaf_mats = [make_matte(f'SoilLeaf{i}', c, 0.82) for i, c in enumerate(pal['leaves'])]
        for _ in range(rng.randint(14, 20)):
            px = rng.uniform(-1.82, 1.82)
            py = rng.uniform(-1.82, 1.82)
            z = ridge_height_at(py, ridges, amplitude) + 0.02
            size = rng.uniform(0.085, 0.13)
            m = transform(
                (px, py, z),
                (rng.uniform(-0.15, 0.15), rng.uniform(-0.22, -0.04), rng.uniform(0, math.tau)),
                (size, size * 0.58, size * 0.5),
            )
            leaves.add(DISC, m, rng.randrange(len(leaf_mats)))
        leaves.build('SoilLeaves', leaf_mats)

    if pal['sprout']:
        sprouts = Accum()
        sprout_mats = [make_matte(f'Sprout{i}', c, 0.82) for i, c in enumerate(pal['sprout'])]
        for _ in range(rng.randint(10, 16)):
            px = rng.uniform(-1.8, 1.8)
            py = rng.uniform(-1.8, 1.8)
            z = ridge_height_at(py, ridges, amplitude) - 0.005
            sc = rng.uniform(0.32, 0.52)
            for k in range(2):
                m = transform(
                    (px + rng.uniform(-0.03, 0.03), py + rng.uniform(-0.03, 0.03), z),
                    (rng.uniform(-0.15, 0.15), rng.uniform(-0.3, 0.1), rng.uniform(0, math.tau)),
                    (sc, sc, sc),
                )
                sprouts.add(BLADE_MID if k == 0 else BLADE_LOW, m, rng.randrange(len(sprout_mats)))
        sprouts.build('SoilSprouts', sprout_mats)

    if pal['snow']:
        snow = Accum()
        snow_mats = [make_matte(f'SoilSnow{i}', c, 0.93) for i, c in enumerate(pal['snow'])]
        # Snow drifts gathered in the furrow grooves.
        for k in range(ridges + 1):
            groove_y = -2.0 + k * 4.0 / ridges
            if k == ridges:
                groove_y = 1.94
            if k == 0:
                groove_y = -1.94
            for _ in range(rng.randint(2, 3)):
                px = rng.uniform(-1.7, 1.7)
                py = max(-1.9, min(1.9, groove_y + rng.uniform(-0.055, 0.055)))
                m = transform(
                    (px, py, 0.013),
                    (0, 0, rng.uniform(-0.18, 0.18)),
                    (rng.uniform(0.24, 0.46), rng.uniform(0.075, 0.12), rng.uniform(0.045, 0.07)),
                )
                snow.add(DISC, m, rng.randrange(len(snow_mats)))
        # A few snow caps on the ridge shoulders.
        for _ in range(7):
            px = rng.uniform(-1.75, 1.75)
            py = rng.uniform(-1.8, 1.8)
            z = ridge_height_at(py, ridges, amplitude) * 0.94
            m = transform(
                (px, py, z),
                (0, 0, rng.uniform(0, math.tau)),
                (rng.uniform(0.14, 0.26), rng.uniform(0.09, 0.15), rng.uniform(0.03, 0.05)),
            )
            snow.add(DISC, m, rng.randrange(len(snow_mats)))
        snow.build('SoilSnow', snow_mats)

    render_to(render_path)


# ---------------------------------------------------------------------------
# Rim (top of the island slab)
# ---------------------------------------------------------------------------

def build_rim(season_name, variant, render_path):
    pal = SEASONS[season_name]
    seed = 3000 + variant * 97 + SEASON_ORDER.index(season_name) * 31
    rng = random.Random(seed)
    reset_scene(512, 512, SAMPLES)
    add_ortho_camera((0, 0, 8), (0, 0, 0), 4.0, 512, 512)
    add_sun((0.48, -0.5, -0.82), energy=pal['sun_energy'], angle_deg=4.0, color=pal['sun'])
    gh = grass_height(seed + 5)
    ground_mat = make_mottled(
        'RimGround',
        pal['rim_ground'],
        scale=1.5,
        detail=5.0,
        bump=0.42,
        roughness=0.95,
    )
    grid_object('RimGround', -2.0, 2.0, -2.0, 2.0, 28, 28, lambda x, y: gh(x, y) * 1.25, ground_mat)

    rocks = Accum()
    stone_cols = pal['rim_stones']
    rock_mats = [make_matte(f'RimStone{i}', c, 0.88) for i, c in enumerate(stone_cols)]
    ground_mats = [make_matte(f'RimClod{i}', c, 0.93) for i, c in enumerate(pal['rim_ground'])]
    for idx in range(44):
        px = rng.uniform(-1.88, 1.88)
        py = rng.uniform(-1.88, 1.88)
        if idx % 3 == 0:
            # Larger warm packed-earth clod.
            sc = rng.uniform(0.14, 0.24)
            m = transform(
                (px, py, gh(px, py) * 1.25 + sc * 0.18),
                (rng.uniform(0, 3), rng.uniform(0, 3), rng.uniform(0, 3)),
                (sc * rng.uniform(0.9, 1.2), sc * rng.uniform(0.8, 1.0), sc * rng.uniform(0.38, 0.52)),
            )
            rocks.add(ICO, m, len(rock_mats) + rng.randrange(len(ground_mats)))
        else:
            sc = rng.uniform(0.09, 0.2)
            m = transform(
                (px, py, gh(px, py) * 1.25 + sc * 0.2),
                (rng.uniform(0, 3), rng.uniform(0, 3), rng.uniform(0, 3)),
                (sc * rng.uniform(0.85, 1.2), sc * rng.uniform(0.72, 1.05), sc * rng.uniform(0.45, 0.7)),
            )
            rocks.add(ICO, m, rng.randrange(len(rock_mats)))
    rocks.build('RimStones', rock_mats + ground_mats)

    if pal['leaves']:
        leaves = Accum()
        leaf_mats = [make_matte(f'RimLeaf{i}', c, 0.82) for i, c in enumerate(pal['leaves'])]
        for _ in range(12):
            px = rng.uniform(-1.82, 1.82)
            py = rng.uniform(-1.82, 1.82)
            size = rng.uniform(0.09, 0.14)
            m = transform(
                (px, py, gh(px, py) * 1.25 + 0.02),
                (rng.uniform(-0.08, 0.08), rng.uniform(-0.1, 0.02), rng.uniform(0, math.tau)),
                (size, size * 0.6, size * 0.5),
            )
            leaves.add(DISC, m, rng.randrange(len(leaf_mats)))
        leaves.build('RimLeaves', leaf_mats)

    if pal['snow']:
        snow = Accum()
        snow_mats = [make_matte(f'RimSnow{i}', c, 0.93) for i, c in enumerate(pal['snow'])]
        for _ in range(14):
            px = rng.uniform(-1.8, 1.8)
            py = rng.uniform(-1.8, 1.8)
            m = transform(
                (px, py, gh(px, py) * 1.25 + 0.02),
                (0, 0, rng.uniform(0, math.tau)),
                (rng.uniform(0.2, 0.42), rng.uniform(0.14, 0.3), rng.uniform(0.04, 0.07)),
            )
            snow.add(DISC, m, rng.randrange(len(snow_mats)))
        snow.build('RimSnow', snow_mats)

    render_to(render_path)


# ---------------------------------------------------------------------------
# Wall (front face of the floating island slab)
# ---------------------------------------------------------------------------

def wall_height_noise(seed):
    ph = seed * 0.7

    def fn(x, z):
        return 0.045 * math.sin(x * 1.7 + z * 5.0 + ph) + 0.03 * math.cos(x * 3.9 - z * 7.0 + ph * 1.3)

    return fn


def build_wall(season_name, variant, render_path, res_x=1536, res_y=96):
    pal = SEASONS[season_name]
    seed = 4000 + variant * 83 + SEASON_ORDER.index(season_name) * 29
    rng = random.Random(seed)
    reset_scene(res_x, res_y, SAMPLES + 8)
    # Camera looks along +Y at the XZ cross-section plane (x in [-8, 8]).
    add_ortho_camera((0, -8, 0), (math.radians(90), 0, 0), 16.0, res_x, res_y)
    add_sun((0.46, 0.62, -0.82), energy=pal['sun_energy'], angle_deg=5.0, color=pal['sun'])

    wall_cols = pal['wall']
    mats = [make_mottled(f'WallStrata{i}', [mix_hex(c, '#0c0704', 0.18), c, mix_hex(c, '#fff0c8', 0.12)], scale=1.1, detail=4.0, bump=0.25, roughness=0.95) for i, c in enumerate(wall_cols)]
    # Backing plane so no gaps show fill light.
    backing_mat = make_matte('WallBacking', mix_hex(wall_cols[0], '#090604', 0.35), 0.96)
    link_mesh('WallBacking', [(-9, 0.35, -0.7), (9, 0.35, -0.7), (9, 0.35, 0.7), (-9, 0.35, 0.7)], [(0, 1, 2, 3)], [backing_mat])

    nx, nz = 96, 4
    depth_fn = wall_height_noise(seed)
    verts = []
    for jz in range(nz + 1):
        z = -0.5 + (jz / nz) * 1.0
        for ix in range(nx + 1):
            x = -8.0 + (ix / nx) * 16.0
            # Compress strata layers toward the bottom for a packed-earth look.
            y = depth_fn(x, z) - 0.02 * (1.0 - (z + 0.5)) + (rng.random() - 0.5) * 0.025
            verts.append((x, y, z))
    faces = []
    face_mats = []
    for jz in range(nz):
        for ix in range(nx):
            a = jz * (nx + 1) + ix
            b = a + 1
            c = a + nx + 1
            d = c + 1
            faces.append((a, b, d, c))
            # Top layer lighter; bottom layer darker; random strata clumps between.
            if jz == 0:
                mi = rng.choice([3, 4, 4])
            elif jz == 1:
                mi = rng.choice([2, 2, 3, 4])
            elif jz == 2:
                mi = rng.choice([1, 1, 2, 3])
            else:
                mi = rng.choice([0, 0, 1])
            face_mats.append(min(mi, len(mats) - 1))
    link_mesh('WallFace', verts, faces, mats, face_mats)

    # Embedded stones + roots.
    props = Accum()
    stone_mats = [make_matte(f'WallStone{i}', c, 0.88) for i, c in enumerate(pal['wall_stones'])]
    root_cols = ['#3d2412', '#4b2d17', '#5a381e']
    root_mats = [make_matte(f'WallRoot{i}', c, 0.9) for i, c in enumerate(root_cols)]
    for _ in range(rng.randint(16, 20)):
        px = rng.uniform(-7.8, 7.8)
        pz = rng.uniform(-0.42, 0.4)
        sx = rng.uniform(0.12, 0.32)
        sy = rng.uniform(0.05, 0.12)
        sz = rng.uniform(0.09, 0.19)
        m = transform(
            (px, -0.08, pz),
            (rng.uniform(0, 3), rng.uniform(0, 3), rng.uniform(0, 3)),
            (sx, sy, sz),
        )
        props.add(ICO, m, rng.randrange(len(stone_mats)))
    # Curvy root strands hugging the wall face, drawn as flat ribbons.
    for _ in range(rng.randint(4, 6)):
        x0 = rng.uniform(-7.2, 7.2)
        z0 = rng.uniform(0.26, 0.43)
        span = rng.uniform(0.5, 1.2)
        drop = rng.uniform(0.35, 0.62)
        width = rng.uniform(0.012, 0.022)
        wiggle = rng.uniform(4.0, 8.0)
        phase = rng.uniform(0, math.tau)
        curve = []
        for k in range(18):
            t = k / 17
            px = x0 + t * span
            pz = z0 - t * drop + 0.06 * math.sin(t * wiggle + phase) * t
            if pz < -0.43:
                break
            curve.append((px, pz))
        root_mat = len(stone_mats) + rng.randrange(len(root_mats))
        for k in range(len(curve) - 1):
            ax, az = curve[k]
            bx, bz = curve[k + 1]
            dx, dz = bx - ax, bz - az
            seg_len = math.hypot(dx, dz) or 1e-4
            taper = 1.0 - 0.55 * k / max(1, len(curve) - 1)
            nx, nz = -dz / seg_len * width * taper, dx / seg_len * width * taper
            y = -0.075
            base = len(props.verts)
            props.verts.extend([
                (ax - nx, y, az - nz),
                (ax + nx, y, az + nz),
                (bx + nx, y, bz + nz),
                (bx - nx, y, bz - nz),
            ])
            props.faces.append((base, base + 1, base + 2, base + 3))
            props.mats.append(root_mat)
    props.build('WallStonesAndRoots', stone_mats + root_mats)

    if pal['snow']:
        snow = Accum()
        snow_mats = [make_matte(f'WallSnow{i}', c, 0.93) for i, c in enumerate(pal['snow'])]
        for _ in range(16):
            px = rng.uniform(-7.8, 7.8)
            pz = rng.choice([rng.uniform(-0.12, 0.08), rng.uniform(0.3, 0.45)])
            m = transform(
                (px, -0.12, pz),
                (0, 0, rng.uniform(-0.2, 0.2)),
                (rng.uniform(0.3, 0.8), 0.035, rng.uniform(0.03, 0.07)),
            )
            snow.add(DISC, m, rng.randrange(len(snow_mats)))
        # Snow-dusted top lip.
        for _ in range(30):
            px = rng.uniform(-7.9, 7.9)
            m = transform(
                (px, -0.13, 0.455),
                (0, 0, rng.uniform(0, 0.6)),
                (rng.uniform(0.14, 0.38), 0.04, rng.uniform(0.03, 0.06)),
            )
            snow.add(DISC, m, rng.randrange(len(snow_mats)))
        snow.build('WallSnow', snow_mats)

    if pal['leaves']:
        leaves = Accum()
        leaf_mats = [make_matte(f'WallLeaf{i}', c, 0.84) for i, c in enumerate(pal['leaves'])]
        for _ in range(14):
            px = rng.uniform(-7.8, 7.8)
            pz = rng.uniform(-0.38, 0.4)
            size = rng.uniform(0.1, 0.16)
            m = transform(
                (px, -0.135, pz),
                (0, 1.25, rng.uniform(0, math.tau)),
                (size, size * 0.55, size * 0.5),
            )
            leaves.add(DISC, m, rng.randrange(len(leaf_mats)))
        leaves.build('WallLeaves', leaf_mats)

    render_to(render_path)


# ---------------------------------------------------------------------------
# Atlas composition + main
# ---------------------------------------------------------------------------

def compose_atlas(tile_paths, out_path, size=1024, quality=90):
    if Image is None:
        raise RuntimeError('Pillow is required to compose atlases')
    atlas = Image.new('RGB', (size, size))
    half = size // 2
    for i, path in enumerate(tile_paths):
        im = Image.open(path).convert('RGB').resize((half, half), Image.LANCZOS)
        atlas.paste(im, ((i % 2) * half, (i // 2) * half))
    atlas.save(out_path, 'JPEG', quality=quality, optimize=True, progressive=True)


def main():
    argv = sys.argv
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    else:
        argv = []
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', default='web/src/assets/field3d')
    parser.add_argument('--tmp', default='/tmp/opencode/field_art/renders')
    parser.add_argument('--seasons', default=','.join(SEASON_ORDER))
    parser.add_argument('--kinds', default='grass,soil,rim,wall')
    parser.add_argument('--variants', type=int, default=4)
    parser.add_argument('--samples', type=int, default=48)
    parser.add_argument('--quality', type=int, default=90)
    args = parser.parse_args(argv)
    global SAMPLES
    SAMPLES = args.samples

    out_dir = os.path.abspath(args.out)
    tmp_dir = os.path.abspath(args.tmp)
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(tmp_dir, exist_ok=True)
    seasons = [s.strip() for s in args.seasons.split(',') if s.strip()]
    kinds = [k.strip() for k in args.kinds.split(',') if k.strip()]

    for season in seasons:
        for kind in kinds:
            if kind in ('grass', 'soil'):
                tiles = []
                for variant in range(args.variants):
                    path = os.path.join(tmp_dir, f'{kind}_{season}_{variant}.png')
                    if kind == 'grass':
                        build_grass(season, variant, path)
                    else:
                        build_soil(season, variant, path)
                    tiles.append(path)
                compose_atlas(tiles, os.path.join(out_dir, f'{kind}_{season}.jpg'), quality=args.quality)
                print(f'wrote {kind}_{season}.jpg')
            elif kind == 'rim':
                path = os.path.join(tmp_dir, f'rim_{season}.png')
                build_rim(season, 0, path)
                save_png(path, os.path.join(out_dir, f'rim_{season}.jpg'), mirror=True, quality=args.quality)
                print(f'wrote rim_{season}.jpg')
            elif kind == 'wall':
                path = os.path.join(tmp_dir, f'wall_{season}.png')
                build_wall(season, 0, path)
                save_png(path, os.path.join(out_dir, f'wall_{season}.jpg'), quality=args.quality)
                print(f'wrote wall_{season}.jpg')


if __name__ == '__main__':
    main()
