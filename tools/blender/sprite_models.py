"""Procedural Blender models for the farm's baked plant + drone sprites.

Imported by ``render_sprite_sheets.py`` (run inside Blender's Python).  Every
builder mutates a :class:`MeshBuilder` in world space with +Z up and the
camera looking from -Y toward +Y, so the same fixed top-left sun lights every
sprite.  Models are stylised-realistic: smooth organic lathes, curved blades,
brass/wood metalwork, natural palettes.
"""

import math
import random

import bpy
from mathutils import Euler, Matrix, Vector

TAU = math.pi * 2.0


def srgb(hexc, a=1.0):
    h = hexc.lstrip('#')
    v = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]

    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (lin(v[0]), lin(v[1]), lin(v[2]), a)


def make_material(name, hexc, rough=0.75, metallic=0.0, alpha=1.0, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = srgb(hexc)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metallic
    if 'Alpha' in b.inputs and alpha < 1.0:
        b.inputs['Alpha'].default_value = alpha
    if 'Coat Weight' in b.inputs and coat > 0:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.12
    return m


class MeshBuilder:
    """Accumulates vertices, faces, material slots and per-face smooth flags."""

    def __init__(self):
        self.verts = []
        self.faces = []
        self.fmats = []
        self.fsmooth = []
        self.mats = []
        self._mat_idx = {}

    def mat(self, hexc, rough=0.78, metallic=0.0, alpha=1.0, coat=0.0):
        key = (hexc, round(rough, 2), round(metallic, 2), round(alpha, 2), round(coat, 2))
        if key not in self._mat_idx:
            idx = len(self.mats)
            self._mat_idx[key] = idx
            self.mats.append(make_material(f'm{idx}', hexc, rough, metallic, alpha, coat))
        return self._mat_idx[key]

    def add(self, verts, faces, mat, smooth=True):
        base = len(self.verts)
        self.verts.extend(verts)
        for f in faces:
            self.faces.append(tuple(base + i for i in f))
            if callable(mat):
                cx = sum(verts[i][0] for i in f) / len(f)
                cy = sum(verts[i][1] for i in f) / len(f)
                cz = sum(verts[i][2] for i in f) / len(f)
                self.fmats.append(mat(cx, cy, cz))
            else:
                self.fmats.append(mat)
            self.fsmooth.append(smooth)

    def build(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.verts, [], self.faces)
        for m in self.mats:
            me.materials.append(m)
        for p, mi, sm in zip(me.polygons, self.fmats, self.fsmooth):
            p.material_index = mi
            p.use_smooth = sm
        me.update()
        o = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(o)
        return o


# ---------------------------------------------------------------------------
# Primitive builders
# ---------------------------------------------------------------------------

def add_ellipsoid(mb, center, radii, mat, segs=12, rings=7, noise=0.0, rng=None,
                  exp=1.0, rot_z=0.0, smooth=True, tilt_x=0.0):
    """UV ellipsoid / superellipsoid with optional lumpy displacement."""
    cx, cy, cz = center
    rx, ry, rz = radii
    rot = Euler((tilt_x, 0.0, rot_z), 'XYZ').to_matrix()
    verts = []

    def spow(v, e):
        return math.copysign(abs(v) ** e, v) if e != 1.0 else v

    for ir in range(rings + 1):
        phi = math.pi * ir / rings
        cz0 = math.cos(phi)
        sr = math.sin(phi)
        for ia in range(segs):
            th = TAU * ia / segs
            x = spow(sr, exp) * math.cos(th)
            y = spow(sr, exp) * math.sin(th)
            z = spow(cz0, exp)
            if noise and rng is not None and 0 < ir < rings:
                n = 1.0 + rng.uniform(-noise, noise)
                x *= n
                y *= n
                z *= n
            p = Vector((x * rx, y * ry, z * rz))
            p = rot @ p
            verts.append((cx + p.x, cy + p.y, cz + p.z))
    faces = []
    for ir in range(rings):
        for ia in range(segs):
            ia2 = (ia + 1) % segs
            a = ir * segs + ia
            b = ir * segs + ia2
            c = (ir + 1) * segs + ia2
            d = (ir + 1) * segs + ia
            if ir == 0:
                faces.append((a, c, d))
            elif ir == rings - 1:
                faces.append((a, b, d))
            else:
                faces.append((a, b, c, d))
    mb.add(verts, faces, mat, smooth)


def add_lathe(mb, profile, mat, segs=16, center=(0.0, 0.0, 0.0), radial=None,
              smooth=True, cap=True, wobble=0.0, rng=None):
    """Surface of revolution around Z. ``profile`` = [(radius, z), ...]."""
    cx, cy, cz = center
    rows = len(profile)
    verts = []
    for iz, (r, z) in enumerate(profile):
        for ia in range(segs):
            th = TAU * ia / segs
            rr = r
            zz = z
            if radial is not None:
                rr = r * radial(th, z, r)
            if wobble and rng is not None and 0 < iz < rows - 1:
                rr *= 1.0 + rng.uniform(-wobble, wobble)
                zz += rng.uniform(-wobble, wobble) * 0.06
            verts.append((cx + math.cos(th) * rr, cy + math.sin(th) * rr, cz + zz))
    faces = []
    for iz in range(rows - 1):
        for ia in range(segs):
            ia2 = (ia + 1) % segs
            a = iz * segs + ia
            b = iz * segs + ia2
            c = (iz + 1) * segs + ia2
            d = (iz + 1) * segs + ia
            if profile[iz][0] <= 1e-6:
                faces.append((a, c, d))
            elif profile[iz + 1][0] <= 1e-6:
                faces.append((a, b, d))
            else:
                faces.append((a, b, c, d))
    if cap:
        if profile[0][0] > 1e-6:
            cb = len(verts)
            verts.append((cx, cy, cz + profile[0][1]))
            for ia in range(segs):
                faces.append((cb, ia, (ia + 1) % segs))
        if profile[-1][0] > 1e-6:
            ct = len(verts)
            verts.append((cx, cy, cz + profile[-1][1]))
            o = (rows - 1) * segs
            for ia in range(segs):
                faces.append((ct, o + (ia + 1) % segs, o + ia))
    mb.add(verts, faces, mat, smooth)


def add_frame(p0, p1):
    """Orthonormal frame (u, v) perpendicular to axis p0 -> p1."""
    axis = Vector(p1) - Vector(p0)
    if axis.length < 1e-8:
        axis = Vector((0, 0, 1))
    w = axis.normalized()
    ref = Vector((0, 0, 1)) if abs(w.z) < 0.9 else Vector((1, 0, 0))
    u = w.cross(ref).normalized()
    v = w.cross(u).normalized()
    return u, v, w


def add_cylinder(mb, p0, p1, r0, r1, mat, segs=10, cap=True, smooth=True):
    p0 = Vector(p0)
    p1 = Vector(p1)
    u, v, _ = add_frame(p0, p1)
    verts = []
    for p, r in ((p0, r0), (p1, r1)):
        for ia in range(segs):
            th = TAU * ia / segs
            q = p + u * math.cos(th) * r + v * math.sin(th) * r
            verts.append(tuple(q))
    faces = []
    for ia in range(segs):
        ia2 = (ia + 1) % segs
        faces.append((ia, ia2, segs + ia2, segs + ia))
    if cap:
        cb = len(verts)
        verts.append(tuple(p0))
        ct = len(verts)
        verts.append(tuple(p1))
        for ia in range(segs):
            ia2 = (ia + 1) % segs
            faces.append((cb, ia2, ia))
            faces.append((ct, segs + ia, segs + ia2))
    mb.add(verts, faces, mat, smooth)


def add_tube(mb, points, radii, mat, segs=8, cap=True, smooth=True):
    """Swept circular tube along a polyline with per-point radii."""
    pts = [Vector(p) for p in points]
    n = len(pts)
    if n < 2:
        return
    if not isinstance(radii, (list, tuple)):
        radii = [radii] * n
    rings = []
    prev_u = None
    for i in range(n):
        if i == 0:
            tang = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            tang = (pts[-1] - pts[-2]).normalized()
        else:
            tang = (pts[i + 1] - pts[i - 1]).normalized()
        if prev_u is None:
            ref = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((1, 0, 0))
            u = tang.cross(ref).normalized()
        else:
            u = (prev_u - tang * prev_u.dot(tang))
            if u.length < 1e-6:
                ref = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((1, 0, 0))
                u = tang.cross(ref)
            u.normalize()
        v = tang.cross(u).normalized()
        prev_u = u
        r = radii[i]
        ring = []
        for ia in range(segs):
            th = TAU * ia / segs
            q = pts[i] + u * math.cos(th) * r + v * math.sin(th) * r
            ring.append(tuple(q))
        rings.append(ring)
    verts = [p for ring in rings for p in ring]
    faces = []
    for i in range(n - 1):
        a0 = i * segs
        b0 = (i + 1) * segs
        for ia in range(segs):
            ia2 = (ia + 1) % segs
            faces.append((a0 + ia, a0 + ia2, b0 + ia2, b0 + ia))
    if cap:
        cb = len(verts)
        verts.append(tuple(pts[0]))
        ct = len(verts)
        verts.append(tuple(pts[-1]))
        o = (n - 1) * segs
        for ia in range(segs):
            ia2 = (ia + 1) % segs
            faces.append((cb, ia2, ia))
            faces.append((ct, o + ia, o + ia2))
    mb.add(verts, faces, mat, smooth)


def add_box(mb, center, size, mat, rot=(0.0, 0.0, 0.0), smooth=False):
    cx, cy, cz = center
    sx, sy, sz = size[0] / 2.0, size[1] / 2.0, size[2] / 2.0
    R = Euler(rot, 'XYZ').to_matrix()
    local = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
             (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    verts = []
    for p in local:
        q = R @ Vector(p)
        verts.append((cx + q.x, cy + q.y, cz + q.z))
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    mb.add(verts, faces, mat, smooth)


def add_blade(mb, base, height, length, width, yaw, lean, bend, mat,
              segs=5, fold=0.32, smooth=True, side_curve=0.0, tip_mat=None):
    """Curved tapered leaf/blade with a raised centre ridge.

    ``yaw`` picks the outward ground direction, ``lean``/``bend`` bend it
    outward while lifting to ``height`` (world units).
    """
    tx, ty, tz = base
    dx, dy = math.sin(yaw), -math.cos(yaw)
    px, py = -dy, dx
    verts = []
    for i in range(segs + 1):
        t = i / segs
        radial = length * (lean * t + bend * t * t)
        z = height * (t - 0.16 * bend * t * t)
        curve = side_curve * math.sin(math.pi * t)
        w = width * (1.0 - t * 0.93) * (0.58 + 0.42 * math.sin(math.pi * min(1.0, t * 1.7 + 0.12)))
        cx = tx + dx * radial + px * curve
        cy = ty + dy * radial + py * curve
        ridge = w * fold
        verts.append((cx - px * w, cy - py * w, tz + z))
        verts.append((cx, cy, tz + z + ridge))
        verts.append((cx + px * w, cy + py * w, tz + z))
    faces = []
    fm = []
    for i in range(segs):
        a = i * 3
        b = a + 3
        faces.append((a, a + 1, b + 1, b))
        fm.append(mat)
        faces.append((a + 1, a + 2, b + 2, b + 1))
        fm.append(tip_mat if tip_mat is not None else mat)
    base = len(mb.verts)
    mb.verts.extend(verts)
    for f, mi in zip(faces, fm):
        mb.faces.append(tuple(base + i for i in f))
        mb.fmats.append(mi)
        mb.fsmooth.append(smooth)


def add_cone(mb, base, tip, radius, mat, segs=5):
    add_cylinder(mb, base, tip, radius, 0.001, mat, segs=segs, cap=True, smooth=True)


def add_icoball(mb, center, radius, mat, subdiv=1, scale=(1, 1, 1), rot_z=0.0, smooth=False):
    """Small faceted/rounded berry or stone from a subdivided octahedron."""
    cx, cy, cz = center
    base = [Vector((1, 0, 0)), Vector((-1, 0, 0)), Vector((0, 1, 0)),
            Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((0, 0, -1))]
    tris = [(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4),
            (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]
    for _ in range(subdiv):
        cache = {}
        new_tris = []

        def mid(a, b):
            key = (min(a, b), max(a, b))
            if key not in cache:
                p = (base[a] + base[b]).normalized()
                base.append(p)
                cache[key] = len(base) - 1
            return cache[key]

        for a, b, c in tris:
            ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
            new_tris.extend([(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)])
        tris = new_tris
    R = Euler((0, 0, rot_z), 'XYZ').to_matrix()
    verts = []
    for p in base:
        q = R @ p
        verts.append((cx + q.x * radius * scale[0], cy + q.y * radius * scale[1], cz + q.z * radius * scale[2]))
    mb.add(verts, tris, mat, smooth)


def pick(rng, seq):
    return seq[rng.randrange(len(seq))]


def add_ellipsoid_axes(mb, center, axes, radii, mat, segs=10, rings=6, smooth=True):
    """Ellipsoid oriented along three basis vectors ``axes=(U, V, N)``."""
    C = Vector(center)
    U, V, N = (Vector(a) for a in axes)
    rx, ry, rz = radii
    verts = []
    for ir in range(rings + 1):
        phi = math.pi * ir / rings
        cz = math.cos(phi)
        sr = math.sin(phi)
        for ia in range(segs):
            th = TAU * ia / segs
            p = C + U * (sr * math.cos(th) * rx) + V * (sr * math.sin(th) * ry) + N * (cz * rz)
            verts.append(tuple(p))
    faces = []
    for ir in range(rings):
        for ia in range(segs):
            ia2 = (ia + 1) % segs
            a = ir * segs + ia
            b = ir * segs + ia2
            c = (ir + 1) * segs + ia2
            d = (ir + 1) * segs + ia
            if ir == 0:
                faces.append((a, c, d))
            elif ir == rings - 1:
                faces.append((a, b, d))
            else:
                faces.append((a, b, c, d))
    mb.add(verts, faces, mat, smooth)


def _mix_rand(rng):
    return rng.random()


# ---------------------------------------------------------------------------
# Crop builders: grass, carrot, pumpkin, sunflower
# ---------------------------------------------------------------------------

def build_grass(mb, p, variant):
    rng = random.Random(110 + variant * 31)
    greens = [mb.mat(h, 0.68) for h in ('#3d6e17', '#55861f', '#71a02b', '#93ba3e')]
    golds = [mb.mat(h, 0.58) for h in ('#b77f27', '#d09832', '#e5b249', '#f2c96d', '#f9db8e')]
    ears = [mb.mat(h, 0.52) for h in ('#d7a039', '#ecc05a', '#f8d98b')]
    g = 0.36 + 0.64 * (p ** 0.85)
    total = 104
    n_leaf = int(round(10 + 68 * p))
    stalk_every = 7
    for i in range(total):
        ang = rng.uniform(0.0, TAU)
        rad = (rng.random() ** 0.72) * 0.40
        bx, by = math.cos(ang) * rad, math.sin(ang) * rad * 0.86
        outer = rad / 0.40
        h0 = rng.uniform(0.30, 0.62) * (1.0 + 0.22 * outer)
        ln = rng.uniform(0.16, 0.40) * (0.55 + 0.45 * p)
        wd = rng.uniform(0.032, 0.060) * (0.72 + 0.38 * g)
        yaw = ang + rng.uniform(-0.85, 0.85)
        lean = rng.uniform(0.30, 0.95)
        bend = rng.uniform(0.10, 0.72)
        r_color = rng.random()
        r_mat = rng.random()
        curve = rng.uniform(-0.12, 0.12)
        if i >= n_leaf:
            continue
        is_stalk = i % stalk_every == 0 and i < 26 * stalk_every
        if is_stalk:
            # Tall seed stalks carry bent grain ears late in growth.
            h_st = (0.80 + 0.36 * rng.random()) * (0.32 + 0.70 * p) * (1.0 + 0.10 * outer)
            yaw_st = ang + rng.uniform(-0.5, 0.5)
            ln_st = rng.uniform(0.18, 0.36)
            wd_st = 0.018 + 0.008 * p
            lean_st = rng.uniform(0.12, 0.5)
            bend_st = rng.uniform(0.14, 0.62)
            ellen_r = rng.random()
            droop = rng.uniform(0.7, 1.4)
            if (i // stalk_every) >= int(round(4 + 24 * p)):
                continue
            mi = golds[rng.randrange(len(golds))] if p > 0.42 else greens[rng.randrange(len(greens))]
            add_blade(mb, (bx, by, 0.0), h_st, ln_st, wd_st, yaw_st, lean_st, bend_st, mi,
                      segs=6, fold=0.42, side_curve=curve * 0.6)
            if p > 0.42:
                dx, dy = math.sin(yaw_st), -math.cos(yaw_st)
                tip = Vector((bx + dx * ln_st * (lean_st + bend_st), by + dy * ln_st * (lean_st + bend_st),
                              h_st * 0.92))
                ellen = (0.16 + 0.10 * p) * (0.72 + 0.28 * ellen_r)
                em = ears[rng.randrange(len(ears))]
                for k in range(5):
                    t = k / 4.0
                    c = tip + Vector((dx * ellen * 0.55 * t, dy * ellen * 0.55 * t,
                                      ellen * 0.18 * t - ellen * 0.52 * droop * t * t))
                    rr = (0.040 + 0.012 * p) * (1.0 - 0.42 * t)
                    add_ellipsoid(mb, tuple(c), (rr, rr * 1.6, rr), em, segs=6, rings=4,
                                  rot_z=yaw_st)
            continue
        ripe_prob = max(0.0, (p - 0.34) * 1.25) + (0.18 if outer > 0.55 else 0.0) * max(0.0, p - 0.2)
        ripe = r_color < ripe_prob
        pool = golds if ripe else greens
        if r_mat < 0.35:
            mi = pool[0 if ripe else 0]
        else:
            mi = pool[rng.randrange(len(pool))]
        h = h0 * (0.34 + 0.72 * p)
        add_blade(mb, (bx, by, 0.0), h, ln, wd, yaw, lean, bend, mi, segs=5,
                  fold=0.36, side_curve=curve)
    # Short fresh tuft around the crown keeps the base grounded.
    for k in range(7):
        a = TAU * k / 7 + variant * 0.4
        h = 0.18 + 0.26 * p
        add_blade(mb, (math.cos(a) * 0.06, math.sin(a) * 0.06, 0.0), h, 0.14 + 0.08 * p,
                  0.038, a, 0.55, 0.45, greens[(k + variant) % 2], segs=4, fold=0.34)


def build_carrot(mb, p, variant):
    rng = random.Random(220 + variant * 23)
    leaf_dark = mb.mat('#356719', 0.66)
    leaf_mid = mb.mat('#568b26', 0.62)
    leaf_lit = mb.mat('#88b83f', 0.58)
    leaf_hi = mb.mat('#b5d95e', 0.55)
    orange_d = mb.mat('#c95c12', 0.55)
    orange_m = mb.mat('#ee7f1f', 0.48)
    orange_l = mb.mat('#ffa844', 0.42)
    # Root shoulder emerging from the soil.
    root_g = 0.32 + 0.68 * p
    root_sc = 0.55 + 0.45 * root_g
    prof = [(0.10, 0.0), (0.12, 0.025), (0.145, 0.06), (0.135, 0.085), (0.15, 0.115),
            (0.125, 0.14), (0.085, 0.165), (0.03, 0.178)]
    prof = [(r * root_sc, z * (0.5 + 0.5 * root_g)) for r, z in prof]
    add_lathe(mb, prof, orange_m, segs=14, center=(0.0, 0.0, 0.0))
    add_lathe(mb, [(r * 0.72, z * 0.9 + 0.004) for r, z in prof[3:]],
              orange_l, segs=10, center=(0.0, 0.0, 0.0), cap=False)
    # A scrap of soil clings to the crown.
    soil = mb.mat('#4a3520', 0.92)
    for k in range(4):
        a = k * 1.7 + variant
        add_icoball(mb, (math.cos(a) * 0.13 * root_sc, math.sin(a) * 0.12 * root_sc, 0.025),
                    0.035 + 0.01 * k, soil, subdiv=1, scale=(1.2, 1.0, 0.55), rot_z=a)
    # Feathery fronds sampled once so every growth stage adds to the last.
    fronds = []
    yaws = [-1.05, 1.05, -0.52, 0.52, 0.0, -0.28, 0.28] if variant == 0 else \
           [-0.95, 0.92, -0.42, 0.46, 0.02, 0.68, -0.66]
    for i, yaw in enumerate(yaws):
        par = dict(
            yaw=yaw + rng.uniform(-0.14, 0.14),
            tilt_lean=rng.uniform(0.34, 0.62),
            length=rng.uniform(0.56, 0.86) * (1.0 if i < 5 else 0.72),
            curve=rng.uniform(-0.2, 0.2),
            leaf_n=4,
            pair_phase=rng.random(),
        )
        fronds.append(par)
    n_fr = int(round(1 + 6 * min(1.0, p * 1.06)))
    g = 0.30 + 0.70 * (p ** 0.8)
    stem_mats = [mb.mat('#4c7d2d', 0.62), mb.mat('#6b9a35', 0.58)]
    for fi, fr in enumerate(fronds):
        if fi >= n_fr:
            continue
        yaw = fr['yaw']
        dx, dy = math.sin(yaw), -math.cos(yaw)
        ln = fr['length'] * g
        hmax = ln * (0.72 + 0.26 * abs(math.cos(yaw)))
        side_sign = 1.0 if yaw >= 0 else -1.0
        side_axis = Vector((-dy, dx, 0.0))
        # central rachis
        pts = []
        for k in range(5):
            t = k / 4.0
            radial = ln * 0.52 * (fr['tilt_lean'] * t + 0.32 * t * t)
            z = hmax * (t - 0.18 * t * t)
            pts.append((dx * radial + side_axis.x * fr['curve'] * 0.1 * math.sin(math.pi * t),
                        dy * radial * 0.9 + side_axis.y * fr['curve'] * 0.1 * math.sin(math.pi * t),
                        z + 0.10))
        add_tube(mb, pts, [0.022 * g + 0.006, 0.017 * g + 0.005, 0.013 * g + 0.004,
                           0.010 * g + 0.003, 0.005], stem_mats[fi % 2], segs=5, cap=False)
        # leaflet pairs along the rachis
        pairs = int(round(1 + 3 * p)) if fi < 4 else int(round(2 + 2 * p))
        for k in range(pairs):
            t0 = 0.16 + 0.68 * (k / max(1, 4))
            idx = min(3, int(t0 * 4))
            tt = t0 * 4 - idx
            px = lerp3(pts[idx], pts[idx + 1], tt)
            for sgn in (-1.0, 1.0):
                ang_side = yaw + sgn * (1.05 - 0.25 * t0)
                llen = (0.19 + 0.09 * (1 - t0)) * g * (0.72 + 0.28 * fr['length'])
                lm = [leaf_dark, leaf_mid, leaf_mid, leaf_lit][(k + (0 if sgn < 0 else 1) + variant) % 4]
                hh = llen * (0.85 + 0.35 * (1 - abs(sgn)) * 0.1)
                add_blade(mb, (px[0], px[1], px[2]), hh, llen * 0.55, llen * 0.20, ang_side,
                          0.85, 0.25, lm, segs=4, fold=0.30, side_curve=0.15 * sgn)
        # tip leaf
        if p > 0.28:
            tip = pts[-1]
            add_blade(mb, (tip[0], tip[1], tip[2] - 0.02), hmax * 0.2, ln * 0.15, ln * 0.075,
                      yaw, 0.85, 0.35, leaf_hi if fi % 2 == 0 else leaf_lit, segs=4, fold=0.32)
    if p < 0.24:
        # Seed-leaf sprout.
        for k, a in enumerate((-0.7, 0.65)):
            add_blade(mb, (0.0, 0.0, 0.06), 0.20, 0.18, 0.07, a + variant * 0.4, 0.7, 0.35,
                      leaf_lit if k == 0 else leaf_mid, segs=4, fold=0.3)


def lerp3(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def _pumpkin_mats(mb, p, variant):
    if p < 0.48:
        cols = ('#748f22', '#93ad2e', '#b6c84a', '#d2dc70')
    elif p < 0.68:
        cols = ('#b07a20', '#d09a2c', '#e9bb4a', '#f6d475')
    else:
        cols = ('#b55c10', '#dc8018', '#f09e2c', '#fbb84c')
    return [mb.mat(c, 0.42 if p >= 0.6 else 0.55, coat=0.15 if p >= 0.6 else 0.0) for c in cols]


def build_pumpkin(mb, p, variant):
    rng = random.Random(330 + variant * 29)
    mats = _pumpkin_mats(mb, p, variant)
    leaf_mats = [mb.mat(h, 0.68) for h in ('#3e6f1a', '#588824', '#7ba330', '#9dbe48')]
    vine_mat = mb.mat('#6d7e2a', 0.75)
    g = 0.22 + 0.78 * (p ** 0.82)
    # Radial low leaves framing the fruit.
    total_leaves = 7
    for i in range(total_leaves):
        yaw = TAU * i / total_leaves + variant * 0.55 + rng.uniform(-0.25, 0.25)
        ln = rng.uniform(0.30, 0.46) * (0.45 + 0.55 * g)
        dist = rng.uniform(0.10, 0.20) + 0.12 * g
        bw = rng.uniform(0.10, 0.145) * (0.55 + 0.45 * g)
        lift = rng.uniform(0.16, 0.27) * (0.55 + 0.45 * g)
        lm = leaf_mats[(i + variant) % len(leaf_mats)]
        if i >= int(round(2 + 5 * p)):
            continue
        bx, by = math.cos(yaw + 1.1) * dist * 0.5, math.sin(yaw + 1.1) * dist * 0.5
        add_blade(mb, (bx, by, 0.035), lift, ln, bw, yaw, 0.85, 0.42, lm, segs=5, fold=0.24,
                  side_curve=rng.uniform(-0.18, 0.18))
        # faint pale vein ridge
    # Curly tendril.
    if p > 0.36:
        tx, ty = 0.22 * math.cos(variant * 2.0 + 0.6), 0.20 * math.sin(variant * 2.0 + 0.6)
        pts = [(tx, ty, 0.04), (tx + 0.08, ty - 0.03, 0.12), (tx + 0.15, ty - 0.01, 0.2),
               (tx + 0.12, ty + 0.05, 0.24), (tx + 0.07, ty + 0.02, 0.21)]
        add_tube(mb, pts, 0.012, vine_mat, segs=5)
    # Ribbed gourd body.
    ribs = 11 if variant == 0 else 12
    phase = 0.35 + variant * 0.4
    rs = 0.385 * g
    hs = 0.58 * g
    cx = 0.0 + (0.018 if variant else -0.012)
    cy = 0.0
    base_prof = [(0.03, 0.005), (0.34, 0.02), (0.68, 0.065), (0.89, 0.16), (0.995, 0.27),
                 (0.95, 0.375), (0.77, 0.45), (0.48, 0.495), (0.18, 0.515)]
    prof = [(r * rs, z * hs) for r, z in base_prof]

    def radial(th, z, r):
        return 1.0 + 0.062 * math.cos(ribs * th + phase) * (0.55 + 0.45 * math.sin(math.pi * min(1.0, z / max(hs, 1e-4) * 0.95 + 0.03)))

    def face_mat(fx, fy, fz):
        ang = math.atan2(fy - cy, fx - cx)
        hfrac = (fz - 0.0) / max(hs, 1e-4)
        ribv = math.cos(ribs * ang + phase)
        light_side = -0.42 * (fx - cx) / max(rs, 1e-4) + 0.55 * hfrac
        if ribv > 0.45:
            return mats[2] if light_side > 0.25 else mats[1]
        if ribv < -0.35:
            return mats[0] if light_side < 0.62 else mats[1]
        if light_side > 0.55:
            return mats[3]
        return mats[1]

    add_lathe(mb, prof, face_mat, segs=58, center=(cx, cy, 0.02), radial=radial, cap=True)
    # Squashed calyx & curling stem.
    stem_base = Vector((cx + 0.01, cy + 0.01, 0.02 + hs * 0.505))
    stem_c = mb.mat('#6e6a25' if p < 0.68 else '#7b6b2d', 0.78)
    pts = [tuple(stem_base), (stem_base.x + 0.01, stem_base.y, stem_base.z + 0.08 * g),
           (stem_base.x + 0.05 * g, stem_base.y + 0.01, stem_base.z + 0.15 * g),
           (stem_base.x + 0.12 * g, stem_base.y - 0.01, stem_base.z + 0.16 * g)]
    add_tube(mb, pts, [0.045 * g + 0.01, 0.038 * g + 0.008, 0.028 * g + 0.006, 0.016], stem_c, segs=7)
    cal = mb.mat('#6d7a2c', 0.72)
    for k in range(5):
        a = k * TAU / 5 + 0.3
        add_ellipsoid(mb, (stem_base.x + math.cos(a) * 0.05 * g, stem_base.y + math.sin(a) * 0.05 * g,
                           stem_base.z - 0.005), (0.045 * g + 0.008, 0.03 * g + 0.006, 0.018 * g + 0.004),
                      cal, segs=6, rings=3, rot_z=a)
    # Yellow blossom on the vine (young/mid stages only).
    if p < 0.78:
        fyaw = 1.2 + variant * 0.9
        bx = math.cos(fyaw) * 0.3 * g
        by = math.sin(fyaw) * 0.26 * g
        add_tube(mb, [(bx * 0.7, by * 0.7, 0.04), (bx, by, 0.20 * g), (bx * 1.05, by * 1.02, 0.25 * g)],
                 0.012, vine_mat, segs=5)
        bm = mb.mat('#f6c22f', 0.55)
        for k in range(5):
            a = k * TAU / 5
            add_ellipsoid(mb, (bx * 1.05 + math.cos(a) * 0.055, by * 1.02 + math.sin(a) * 0.055,
                               0.25 * g), (0.06, 0.035, 0.018), bm, segs=6, rings=3, rot_z=a)


def build_sunflower(mb, p, variant):
    rng = random.Random(440 + variant * 19)
    g = 0.30 + 0.70 * (p ** 0.82)
    stem_mat = mb.mat('#4e8426', 0.62)
    stem_dark = mb.mat('#356019', 0.68)
    leaf_mats = [mb.mat(h, 0.63) for h in ('#3c6e1a', '#548726', '#72a232', '#92ba48')]
    leaf_hi = mb.mat('#b1d262', 0.58)
    H = 1.16 * g + 0.06
    bend = 0.05 * (1 if variant == 0 else -1)
    stem_pts = []
    for k in range(6):
        t = k / 5.0
        stem_pts.append((bend * math.sin(math.pi * t * 0.9) + 0.02 * math.sin(t * 3.1 + variant),
                         0.015 * math.sin(t * 2.2 + variant * 1.4), H * t))
    radii = [0.045 * g + 0.02] + [0.038 * g + 0.014] * 3 + [0.030 * g + 0.012, 0.03 * g + 0.015]
    add_tube(mb, stem_pts, radii, stem_mat, segs=8, cap=True)
    add_tube(mb, [(p0[0] - 0.012, p0[1] + 0.004, p0[2]) for p0 in stem_pts],
             [r * 0.55 for r in radii], stem_dark, segs=5, cap=False)

    # Broad alternating leaves along the stem.
    n_leaves = 4
    for i in range(n_leaves):
        t = 0.18 + 0.15 * i
        side = -1.0 if i % 2 == 0 else 1.0
        yaw_base = side * (1.15 + 0.12 * i) + variant * 0.35
        yaw = yaw_base + rng.uniform(-0.18, 0.18)
        ln = (0.32 - 0.025 * i) * (0.42 + 0.58 * g)
        wd = ln * 0.34
        bz = H * t
        if i >= int(round(2 + 2 * p)):
            continue
        idx = min(4, int(t * 5))
        px = lerp3(stem_pts[idx], stem_pts[idx + 1], t * 5 - idx)
        add_blade(mb, (px[0], px[1], px[2]), ln * 0.5, ln * 0.9, wd, yaw, 0.82, 0.38,
                  leaf_mats[(i + variant) % len(leaf_mats)], segs=6, fold=0.27,
                  side_curve=rng.uniform(-0.2, 0.2))
        add_blade(mb, (px[0] - 0.012 * side, px[1] - 0.008, px[2] + 0.012), ln * 0.42, ln * 0.72,
                  wd * 0.55, yaw + 0.06, 0.85, 0.3, leaf_hi if i % 2 == 0 else leaf_mats[2],
                  segs=5, fold=0.3)
    # Small upper leaves.
    if p > 0.3:
        for i in range(2):
            side = 1.0 if i == 0 else -1.0
            yaw = side * (0.95 + variant * 0.2) + rng.uniform(-0.2, 0.2)
            px = stem_pts[4] if i == 0 else stem_pts[3]
            ln = 0.20 * g
            add_blade(mb, (px[0], px[1], px[2]), ln * 0.55, ln, ln * 0.34, yaw, 0.8, 0.35,
                      leaf_mats[2], segs=5, fold=0.26)

    # Flower head, facing the elevated camera.
    C = Vector((stem_pts[-1][0] + 0.03 * (1 if variant == 0 else -1), stem_pts[-1][1] - 0.04,
                stem_pts[-1][2] + 0.09 * g))
    N = Vector((-0.16 + 0.1 * variant, -0.82, 0.55)).normalized()
    U = Vector((1.0, 0.0, 0.0))
    V = N.cross(U).normalized()
    U = V.cross(N).normalized()
    open_amt = max(0.0, min(1.0, (p - 0.40) / 0.45))
    head_sc = (0.44 + 0.56 * g) * (0.92 + 0.08 * open_amt)
    # Green calyx behind the head.
    cal = mb.mat('#4f7d22', 0.68)
    add_ellipsoid_axes(mb, C - N * 0.045, (U, V, N), (0.20 * head_sc, 0.20 * head_sc, 0.075 * head_sc),
                       cal, segs=12, rings=6)
    sepals = 10
    for k in range(sepals):
        a = TAU * k / sepals + 0.2
        rad_dir = (U * math.cos(a) + V * math.sin(a)).normalized()
        tan_dir = N.cross(rad_dir).normalized()
        if open_amt < 0.15:
            # Closed bud: pointed green bracts wrapping the head.
            add_ellipsoid_axes(mb, C + rad_dir * 0.13 * head_sc - N * 0.015,
                               (rad_dir, tan_dir, N),
                               (0.16 * head_sc, 0.07 * head_sc, 0.055 * head_sc), cal, segs=7, rings=4)
        else:
            add_ellipsoid_axes(mb, C + rad_dir * 0.20 * head_sc - N * 0.055,
                               (rad_dir, tan_dir, N),
                               (0.15 * head_sc, 0.065 * head_sc, 0.028 * head_sc),
                               leaf_mats[k % 2], segs=7, rings=4)
    if open_amt > 0.05:
        # Outer + inner petal rings.
        golds_outer = [mb.mat(h, 0.50) for h in ('#dc8b10', '#eea219', '#f9b72c')]
        golds_inner = [mb.mat(h, 0.46) for h in ('#ffc433', '#ffd44c', '#ffe068')]
        rings = [(18, 0.36, 0.235, 0.070, golds_outer, 0.22, -0.035),
                 (16, 0.31, 0.185, 0.058, golds_inner, 0.0, 0.008)]
        for ring_i, (cnt, r_base, plen, pw, gms, phase, noff) in enumerate(rings):
            plen_eff = plen * (0.35 + 0.65 * open_amt) * head_sc
            r_at = (r_base * (0.55 + 0.45 * open_amt) + plen_eff * 0.60) * head_sc
            for k in range(cnt):
                a = TAU * k / cnt + phase + variant * 0.13
                rad_dir = (U * math.cos(a) + V * math.sin(a)).normalized()
                tan_dir = N.cross(rad_dir).normalized()
                gm = gms[(k + ring_i * 2 + variant) % len(gms)]
                ctr = C + rad_dir * r_at + N * (noff + 0.018 * math.sin(k * 2.1 + ring_i))
                add_ellipsoid_axes(mb, ctr, (rad_dir, tan_dir, N),
                                   (plen_eff * 0.58, pw * head_sc * 1.05, 0.020 * head_sc),
                                   gm, segs=8, rings=4)
        # Seed disc: dark cocoa centre with a golden pollen rim.
        browns = [mb.mat(h, 0.66) for h in ('#37200e', '#4f2d14', '#6d431d', '#8f6029')]

        def disc_mat(fx, fy, fz):
            d = Vector((fx - C.x, fy - C.y, fz - C.z))
            rr = math.sqrt(d.dot(U) ** 2 + d.dot(V) ** 2) / max(0.2 * head_sc, 1e-4)
            if rr > 0.86:
                return browns[3]
            return browns[0] if (rr < 0.45 or (int(fx * 90) + int(fy * 70)) % 3 == 0) else browns[1]

        add_ellipsoid_axes(mb, C + N * 0.045, (U, V, N),
                           (0.205 * head_sc, 0.205 * head_sc, 0.062 * head_sc),
                           disc_mat, segs=20, rings=7)
        add_ellipsoid_axes(mb, C + N * 0.075, (U, V, N),
                           (0.135 * head_sc, 0.135 * head_sc, 0.038 * head_sc),
                           browns[1], segs=14, rings=5)


# ---------------------------------------------------------------------------
# More crops: bush, tree, cactus
# ---------------------------------------------------------------------------

def build_bush(mb, p, variant):
    rng = random.Random(550 + variant * 27)
    greens = [mb.mat(h, 0.72) for h in ('#3a5710', '#4f7318', '#688f22', '#86aa32', '#a3bf4c')]
    g = 0.30 + 0.70 * (p ** 0.8)
    clumps = []
    for i in range(9):
        ang = TAU * i / 9 + rng.uniform(-0.35, 0.35) + variant * 0.3
        rad = 0.30 * (0.25 + 0.75 * rng.random()) * g
        clumps.append((math.cos(ang) * rad, math.sin(ang) * rad * 0.84,
                       (0.30 + 0.22 * rng.random()) * g,
                       (0.22 + 0.10 * rng.random()) * (0.55 + 0.45 * g),
                       (0.20 + 0.09 * rng.random()) * (0.55 + 0.45 * g),
                       (0.19 + 0.08 * rng.random()) * (0.55 + 0.45 * g),
                       rng.randrange(len(greens))))
    n = max(1, int(round(1 + 8 * (p ** 0.75))))
    order = list(range(len(clumps)))
    rng.shuffle(order)
    visible = set(order[:n])
    for i in sorted(visible):
        cx, cy, cz, rx, ry, rz, mi = clumps[i]
        add_ellipsoid(mb, (cx, cy, cz - 0.06), (rx, ry, rz), greens[mi], segs=11, rings=7,
                      noise=0.10, rng=random.Random(560 + i * 13 + variant * 37))
    # Base mound / stems grounding the shrub.
    if p > 0.2:
        for k in range(3):
            a = k * TAU / 3 + 0.4 + variant
            add_blade(mb, (math.cos(a) * 0.05, math.sin(a) * 0.05, 0.0), 0.20 * g + 0.08,
                      0.12 * g, 0.05, a, 0.6, 0.4, greens[k % 2], segs=4, fold=0.32)
    # Purple berry clusters.
    purple = [mb.mat(h, 0.28, coat=0.3) for h in ('#5e2a86', '#833fb4', '#a85fd2', '#d3a4f0')]
    n_berry = int(round(max(0, (p - 0.22)) * 5.5 + 0.2))
    for i in range(n_berry):
        ang = TAU * i / 5.0 + 0.7 + variant * 0.6
        rad = (0.22 + 0.07 * (i % 2)) * g
        bx = math.cos(ang) * rad
        by = math.sin(ang) * rad * 0.8 - 0.03
        bz = (0.30 + 0.09 * ((i * 3) % 3)) * g
        for k in range(3):
            off = TAU * k / 3 + i
            rr = 0.050 * (0.72 + 0.28 * g) * (0.85 + 0.25 * ((k + i) % 2))
            add_ellipsoid(mb, (bx + math.cos(off) * 0.05 * g, by + math.sin(off) * 0.04 * g - 0.02,
                               bz + math.sin(off * 1.4) * 0.04 * g), (rr, rr, rr), purple[(k + i) % 3],
                          segs=8, rings=5)
    if p >= 0.78:
        gold = [mb.mat(h, 0.3, coat=0.35) for h in ('#d79726', '#f0bb45', '#ffe28a')]
        for k in range(2):
            cx = (-0.10 if k == 0 else 0.14) * g
            cy = (-0.13 if k == 0 else -0.08) * g
            cz = (0.42 if k == 0 else 0.36) * g
            add_ellipsoid(mb, (cx, cy, cz), (0.06 * (0.6 + 0.4 * g),) * 3, gold[k], segs=8, rings=5)
            add_ellipsoid(mb, (cx - 0.015, cy - 0.02, cz + 0.02),
                          (0.028 * g, 0.028 * g, 0.028 * g), gold[2], segs=6, rings=4)


def build_tree(mb, p, variant):
    rng = random.Random(660 + variant * 21)
    g = 0.32 + 0.68 * (p ** 0.82)
    bark = [mb.mat(h, 0.86) for h in ('#3e2410', '#5b3719', '#7a4c23', '#966333')]
    greens = [mb.mat(h, 0.72) for h in ('#365410', '#4a6e17', '#5f8720', '#799f2c', '#95b840')]
    trunk_top = Vector((0.02 + 0.02 * variant, 0.01, 0.60 * g))
    # Roots flaring into the soil.
    for k in range(4):
        a = TAU * k / 4 + 0.5 + variant * 0.4
        add_tube(mb, [(math.cos(a) * 0.16 * g, math.sin(a) * 0.15 * g, 0.0),
                      (math.cos(a) * 0.09 * g, math.sin(a) * 0.085 * g, 0.05 * g),
                      (math.cos(a) * 0.04 * g, math.sin(a) * 0.035 * g, 0.12 * g)],
                 [0.065 * g + 0.012, 0.05 * g + 0.01, 0.03 * g + 0.008], bark[1], segs=6)
    add_tube(mb, [(0, 0, 0.0), (0.015 * g, 0.0, 0.22 * g), (0.03 * g, 0.0, 0.44 * g),
                  tuple(trunk_top)],
             [0.125 * g + 0.02, 0.10 * g + 0.016, 0.085 * g + 0.014, 0.06 * g + 0.012],
             bark[1], segs=10)
    # Lit bark strip on the trunk.
    add_tube(mb, [(-0.045 * g - 0.015, -0.05 * g - 0.015, 0.04), (-0.03 * g, -0.04 * g, 0.26 * g),
                  (-0.02 * g, -0.035 * g, 0.5 * g)],
             0.032 * g + 0.008, bark[3], segs=5)
    # Two main branches.
    branches = [
        [(0.01 + 0.01 * variant, 0.0, 0.44 * g), (-0.17 * g - 0.02, 0.0, 0.64 * g),
         (-0.27 * g - 0.03, 0.02, 0.88 * g)],
        [(0.04, 0.0, 0.50 * g), (0.20 * g + 0.02, 0.02, 0.70 * g),
         (0.29 * g + 0.03, 0.0, 0.95 * g)],
    ]
    for b in branches:
        add_tube(mb, b, [0.065 * g + 0.012, 0.045 * g + 0.008, 0.025 * g + 0.005], bark[2], segs=7)
    # Canopy clumps sampled once.
    clump_defs = [
        (0.0, 0.0, 1.12, 0.34, 0.30, 0.30, 3),
        (-0.30, 0.02, 0.96, 0.285, 0.26, 0.25, 2),
        (0.31, 0.0, 0.99, 0.295, 0.26, 0.245, 2),
        (-0.13, -0.10, 1.28, 0.27, 0.24, 0.22, 4),
        (0.16, 0.10, 1.30, 0.265, 0.245, 0.22, 3),
        (0.02, -0.13, 0.90, 0.25, 0.215, 0.215, 1),
        (-0.33, 0.12, 1.17, 0.19, 0.18, 0.175, 1),
        (0.34, -0.10, 1.15, 0.18, 0.17, 0.165, 1),
    ]
    n_clumps = max(1, int(round(1 + 7 * (p ** 0.8))))
    for i, (cx, cy, cz, rx, ry, rz, mi) in enumerate(clump_defs):
        if i >= n_clumps and i != 0:
            continue
        # small clumps grow in last, main lobes scale with g
        cs = g if i < 5 else (0.45 + 0.55 * g)
        ox = cx * (0.7 + 0.3 * g)
        oz = cz * g
        add_ellipsoid(mb, (ox + (0.03 * variant), cy, oz), (rx * cs, ry * cs, rz * cs),
                      greens[mi], segs=12, rings=7, noise=0.09,
                      rng=random.Random(670 + i + variant * 31))
        if i == 0:
            add_ellipsoid(mb, (ox - 0.08 * cs + 0.03 * variant, cy - 0.09 * cs, oz + 0.12 * cs),
                          (rx * 0.55 * cs, ry * 0.52 * cs, rz * 0.5 * cs), greens[4],
                          segs=10, rings=6, noise=0.05,
                          rng=random.Random(680 + variant * 7))
    # Golden fruit clusters when the tree is ripe.
    if p >= 0.78:
        fruit = [mb.mat(h, 0.32, coat=0.3) for h in ('#c7841d', '#e7ad38', '#ffdf85')]
        spots = [(-0.30, -0.20, 0.94), (0.23, -0.20, 1.04), (0.05, -0.24, 1.17),
                 (-0.13, -0.23, 0.83), (0.34, -0.12, 0.92)]
        for i, (fx, fy, fz) in enumerate(spots[:4 + variant]):
            sz = 0.070 * (0.65 + 0.35 * g)
            add_ellipsoid(mb, (fx * (0.7 + 0.3 * g) + 0.03 * variant, fy - 0.04, fz * g),
                          (sz, sz, sz * 1.08), fruit[i % 2], segs=9, rings=6, rot_z=i * 0.7)
            add_ellipsoid(mb, (fx * (0.7 + 0.3 * g) + 0.03 * variant - 0.018, fy - 0.075, fz * g + 0.025),
                          (sz * 0.42, sz * 0.35, sz * 0.42), fruit[2], segs=6, rings=4)


def build_cactus(mb, p, variant):
    rng = random.Random(770 + variant * 17)
    cols = [mb.mat(h, 0.62) for h in ('#2f5e1c', '#417627', '#598f33', '#77a846', '#98c262')]
    spine_m = mb.mat('#e6dba6', 0.7)
    g = 0.28 + 0.72 * (p ** 0.8)
    H = 1.02 * g
    R0 = 0.175 * g + 0.025
    ribs = 8
    phase = variant * 0.25

    def col_radial(th, z, r):
        return 1.0 + 0.085 * math.cos(ribs * th + phase)

    # Main ribbed column with rounded crown.
    prof = [(0.0, 0.0)]
    for k in range(1, 12):
        t = k / 12.0
        rr = R0 * (0.82 + 0.18 * math.sin(math.pi * min(1.0, t * 2.2)))
        prof.append((rr, H * t))
    prof.append((R0 * 0.72, H + 0.035 * g))
    prof.append((R0 * 0.38, H + 0.085 * g))
    prof.append((0.0, H + 0.105 * g))

    def face_mat(fx, fy, fz):
        th = math.atan2(fy, fx)
        c = math.cos(ribs * th + phase)
        hz = fz / max(H, 1e-4)
        if c > 0.35:
            return cols[3] if (fx < 0) else cols[2]
        if c < -0.45:
            return cols[0] if fx > 0 else cols[1]
        return cols[2] if hz > 0.5 else cols[1]

    add_lathe(mb, prof, face_mat, segs=40, center=(0.0, 0.0, 0.0), radial=col_radial, cap=False)
    # Side arms (upward elbows).
    arms = [(-1.0, 0.34, 0.20, 0.30)] if variant == 1 else [(1.0, 0.33, 0.19, 0.26)]
    if p > 0.52:
        arms.append((1.0, 0.40, 0.22, 0.34) if variant == 1 else (-1.0, 0.42, 0.20, 0.30))
    for sgn, hz, out, up in arms:
        az = H * hz
        if az > H * 0.6:
            continue
        r_arm = R0 * 0.62
        pts = [(sgn * R0 * 0.55, 0.0, az), (sgn * (R0 + out * 0.55 * g), 0.0, az + 0.015),
               (sgn * (R0 + out * g), 0.0, az + 0.085 * g),
               (sgn * (R0 + out * g), 0.0, az + (out + up * g) * 0.92)]
        radii = [r_arm * 1.05, r_arm, r_arm * 0.96, r_arm * 0.88]
        # Build arm with rng ribbed look: tube plus a ribbed cap.
        add_tube(mb, pts, radii, cols[2], segs=12)
        tip = pts[-1]
        add_ellipsoid(mb, (tip[0], tip[1], tip[2] + r_arm * 0.35),
                      (r_arm * 0.9, r_arm * 0.9, r_arm * 0.8), cols[2], segs=12, rings=6)
        add_ellipsoid(mb, (tip[0] + sgn * r_arm * 0.5, tip[1] - r_arm * 0.35, tip[2] + r_arm * 0.3),
                      (r_arm * 0.45, r_arm * 0.45, r_arm * 0.4), cols[3], segs=8, rings=4)
    # Areoles with pale spines along the rib crests.
    if p > 0.22:
        rows = 9
        for ir in range(ribs):
            th = (ir * TAU / ribs - phase) / ribs
            for k in range(rows):
                if ir * 7 + k * 3 + variant % 3 > int(20 + 46 * p):
                    continue
                t = (k + 0.5) / rows
                rr = R0 * (0.99 + 0.06 * math.cos(ribs * th + phase))
                x = math.cos(th) * rr * 1.03
                y = math.sin(th) * rr * 1.03
                z = H * (0.08 + 0.87 * t)
                add_cone(mb, (x, y, z), (x * 1.28, y * 1.28, z + 0.022), 0.012 * g + 0.004, spine_m, segs=4)
                if (ir + k) % 2 == 0:
                    add_ellipsoid(mb, (x, y, z), (0.018 * g + 0.006,) * 3, cols[4], segs=5, rings=3)
    # Small amber blossom on the crown once mature.
    if p >= 0.78:
        petals = [mb.mat(h, 0.45) for h in ('#e98a22', '#ffb43a', '#ffe07a')]
        cz = H + 0.105 * g
        for k in range(6):
            a = TAU * k / 6
            add_ellipsoid(mb, (math.cos(a) * 0.055, math.sin(a) * 0.055, cz + 0.02),
                          (0.06, 0.032, 0.026), petals[k % 2], segs=7, rings=4, rot_z=a)
        add_ellipsoid(mb, (0, 0, cz + 0.045), (0.04, 0.04, 0.032), petals[2], segs=7, rings=4)


# ---------------------------------------------------------------------------
# Special plants: hedge, treasure, apple, dino, dead pumpkin
# ---------------------------------------------------------------------------

def build_hedge(mb, p, variant):
    greens = [mb.mat(h, 0.80) for h in ('#2b400b', '#3a530f', '#4c6a14', '#61811b', '#7a9925', '#94b136')]
    rng = random.Random(880)

    def leaf_mat(fx, fy, fz, jitter=0.0):
        light = 0.47 - fx * 0.72 + (fz - 0.32) * 0.70 + jitter
        light -= max(0.0, 0.20 - fz) * 1.45
        return greens[max(0, min(5, int(round(light * 5.2))))]

    # Dark clipped core so gaps between leaf clumps read as deep foliage.
    core = greens[0]
    add_ellipsoid(mb, (0.0, 0.0, 0.34), (0.415, 0.265, 0.33), core, segs=22, rings=12,
                  noise=0.03, rng=random.Random(881), exp=0.50)

    # Bumpy foliage clumps tiled over the clipped box surface.
    blobs = []
    # top
    for ix in range(5):
        for iy in range(4):
            x = -0.35 + 0.70 * ix / 4 + rng.uniform(-0.025, 0.025)
            y = -0.22 + 0.44 * iy / 3 + rng.uniform(-0.02, 0.02)
            rr = rng.uniform(0.105, 0.145)
            blobs.append((x, y, 0.625 + rng.uniform(-0.025, 0.025), rr, rr * 0.9, rr * 0.78, rng.uniform(-0.08, 0.08)))
    # front (camera facing) and sides
    for ix in range(6):
        x = -0.36 + 0.72 * ix / 5 + rng.uniform(-0.02, 0.02)
        for iz in range(2):
            z = 0.255 + 0.23 * iz + rng.uniform(-0.02, 0.02)
            rr = rng.uniform(0.095, 0.13)
            blobs.append((x, -0.255 - rng.uniform(0.0, 0.025), z, rr, rr * 0.72, rr * 0.9, rng.uniform(-0.1, 0.1)))
    for sx in (-1, 1):
        for iy in range(4):
            y = -0.19 + 0.38 * iy / 3 + rng.uniform(-0.02, 0.02)
            for iz in range(2):
                z = 0.27 + 0.22 * iz + rng.uniform(-0.02, 0.02)
                rr = rng.uniform(0.095, 0.125)
                blobs.append((sx * (0.395 + rng.uniform(0.0, 0.02)), y, z, rr * 0.72, rr, rr * 0.9, rng.uniform(-0.1, 0.1)))
    # back
    for ix in range(3):
        x = -0.25 + 0.5 * ix / 2
        rr = rng.uniform(0.10, 0.13)
        blobs.append((x, 0.24, 0.42, rr, rr * 0.72, rr * 0.9, 0.0))
    for i, (bx, by, bz, rx, ry, rz, jit) in enumerate(blobs):
        mi = leaf_mat(bx, by, bz, jit)
        add_ellipsoid(mb, (bx, by, bz), (rx, ry, rz), mi, segs=9, rings=5, noise=0.13,
                      rng=random.Random(890 + i * 7 + variant))
    # Loose leaf blades break up the silhouette.
    for k in range(42):
        face = k % 3
        if face == 0:
            x = rng.uniform(-0.40, 0.40)
            y = rng.uniform(-0.24, 0.24)
            z = 0.66 + rng.uniform(-0.02, 0.03)
            yaw = rng.uniform(0, TAU)
        elif face == 1:
            x = rng.uniform(-0.40, 0.40)
            y = -0.29 + rng.uniform(-0.015, 0.015)
            z = rng.uniform(0.10, 0.62)
            yaw = math.pi + rng.uniform(-0.13, 0.13)
        else:
            sx = 1 if k % 2 else -1
            x = sx * (0.43 + rng.uniform(-0.015, 0.015))
            y = rng.uniform(-0.22, 0.22)
            z = rng.uniform(0.10, 0.62)
            yaw = sx * math.pi * 0.5 + rng.uniform(-0.13, 0.13)
        add_blade(mb, (x, y, z), rng.uniform(0.06, 0.11), rng.uniform(0.045, 0.085),
                  rng.uniform(0.03, 0.048), yaw + rng.uniform(-0.7, 0.7), rng.uniform(0.55, 1.0),
                  rng.uniform(0.2, 0.7), leaf_mat(x, y, z, rng.uniform(-0.15, 0.2)),
                  segs=3, fold=0.3)


def build_treasure(mb, p, variant):
    wood = [mb.mat(h, 0.62) for h in ('#4a2a10', '#6b3e1a', '#8a5526', '#a86d33', '#c48a4c')]
    wood_fn = wood + [mb.mat(h, 0.55) for h in ('#5d3616', '#96602c', '#b67b3d')]
    gold = [mb.mat(h, 0.30, 0.85) for h in ('#9a6c22', '#c9952f', '#eabd52', '#ffe08a')]
    gold_dark = mb.mat('#7c5518', 0.38, 0.8)
    dark = mb.mat('#2a1a0c', 0.8)
    iron = mb.mat('#4c3a20', 0.5, 0.5)
    rx, ry, body_h = 0.34, 0.20, 0.31
    z0 = 0.045
    # Dark inner body so plank seams read as shadow.
    add_box(mb, (0, 0, z0 + body_h / 2 - 0.005), (rx * 2 - 0.012, ry * 2 - 0.012, body_h - 0.012), dark)
    # Wooden plank walls (three rails, alternating tones).
    plank_h = body_h / 3.0
    for k in range(3):
        zc = z0 + plank_h * (k + 0.5)
        mf = wood_fn[1 + k]
        mb_ = wood_fn[(k + 1) % 3 + 1]
        add_box(mb, (0, -ry + 0.012, zc), (rx * 2 - 0.02, 0.036, plank_h - 0.012), mf)
        add_box(mb, (0, ry - 0.012, zc), (rx * 2 - 0.02, 0.036, plank_h - 0.012), mb_)
        add_box(mb, (-rx + 0.012, 0, zc), (0.036, ry * 2 - 0.03, plank_h - 0.012), wood_fn[2 + (k % 2)])
        add_box(mb, (rx - 0.012, 0, zc), (0.036, ry * 2 - 0.03, plank_h - 0.012), wood_fn[3 - (k % 2)])
    # Plinth.
    add_box(mb, (0, 0, z0 * 0.5), (rx * 2 + 0.03, ry * 2 + 0.03, z0), wood_fn[1])
    # Arched lid (half cylinder around X axis).
    lid_r = ry + 0.012
    lid_z = z0 + body_h
    arc_n = 16
    xs = [-rx, -rx * 0.5, 0.0, rx * 0.5, rx]
    # Wood planks follow the arc: 5 strips across the curve.
    strip_n = 5
    for s in range(strip_n):
        a0 = math.pi * s / strip_n
        a1 = math.pi * (s + 1) / strip_n
        wm = wood_fn[(s * 2 + 1) % len(wood_fn)]
        verts = []
        faces = []
        for xi, x in enumerate((xs[0], xs[-1])):
            for ia in range(arc_n + 1):
                a = a0 + (a1 - a0) * ia / arc_n
                verts.append((x, math.cos(a) * lid_r, lid_z + math.sin(a) * lid_r))
        for ia in range(arc_n):
            faces.append((ia, ia + 1, 1 * (arc_n + 1) + ia + 1, 1 * (arc_n + 1) + ia))
        mb.add(verts, faces, wm, smooth=True)
    # Solid end caps (triangular-ish fans) on the lid sides.
    for side, x in ((-1, -rx), (1, rx)):
        verts = [(x, 0, lid_z)]
        for ia in range(arc_n + 1):
            a = math.pi * ia / arc_n
            verts.append((x, math.cos(a) * lid_r, lid_z + math.sin(a) * lid_r))
        faces = [(0, ia + 1, ia + 2) for ia in range(arc_n)]
        if side > 0:
            faces = [(f[0], f[2], f[1]) for f in faces]
        mb.add(verts, faces, wood_fn[2], smooth=False)
    # Brass straps running over the lid and down both faces.
    for bx in (-0.185, 0.185):
        sw = 0.085
        verts = []
        faces = []
        for xi, x in enumerate((bx - sw / 2, bx + sw / 2)):
            for ia in range(arc_n + 1):
                a = math.pi * ia / arc_n
                rr = lid_r + 0.010
                verts.append((x, math.cos(a) * rr, lid_z + math.sin(a) * rr))
        for ia in range(arc_n):
            faces.append((ia, ia + 1, arc_n + 1 + ia + 1, arc_n + 1 + ia))
        mb.add(verts, faces, gold[2], smooth=True)
        for sy in (-1, 1):
            add_box(mb, (bx, sy * (ry + 0.012), z0 + body_h * 0.5),
                    (sw, 0.028, body_h * 0.94), gold[1 if sy < 0 else 0])
            # rivets
            for rz in (z0 + 0.06, z0 + body_h - 0.06):
                add_ellipsoid(mb, (bx, sy * (ry + 0.03), rz), (0.020, 0.012, 0.020), gold[3],
                              segs=8, rings=4)
    # Lid rim trims front/back.
    for sy in (-1, 1):
        add_box(mb, (0, sy * (ry + 0.008), lid_z + 0.008), (rx * 2 + 0.02, 0.032, 0.036), gold[1])
    # Corner caps.
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_box(mb, (sx * (rx - 0.028), sy * (ry + 0.012), z0 + 0.045),
                    (0.075, 0.034, 0.075), gold[0])
            add_box(mb, (sx * (rx - 0.028), sy * (ry + 0.012), z0 + body_h - 0.045),
                    (0.068, 0.032, 0.062), gold[1])
            add_ellipsoid(mb, (sx * (rx - 0.028), sy * (ry + 0.03), z0 + 0.045),
                          (0.022, 0.012, 0.022), gold[2], segs=8, rings=4)
    # Front lock plate + keyhole.
    add_box(mb, (0, -ry - 0.018, z0 + body_h * 0.64), (0.15, 0.032, 0.16), gold[1])
    add_box(mb, (0, -ry - 0.036, z0 + body_h * 0.64 + 0.032), (0.105, 0.014, 0.062), gold[2])
    add_box(mb, (0, -ry - 0.046, z0 + body_h * 0.64 - 0.012), (0.028, 0.012, 0.05), dark)
    diamond_v = [(0.0, -ry - 0.052, z0 + body_h * 0.64 + 0.045), (0.036, -ry - 0.052, z0 + body_h * 0.64 + 0.005),
                 (0.0, -ry - 0.052, z0 + body_h * 0.64 - 0.04), (-0.036, -ry - 0.052, z0 + body_h * 0.64 + 0.005)]
    mb.add(diamond_v, [(0, 1, 2), (0, 2, 3)], dark, smooth=False)
    # Side carry rings.
    for sx in (-1, 1):
        x = sx * (rx + 0.035)
        pts = []
        for k in range(9):
            a = math.pi * (0.1 + 0.8 * k / 8)
            pts.append((x, -math.cos(a) * 0.085, z0 + body_h * 0.62 - math.sin(a) * 0.075))
        add_tube(mb, pts, 0.016, gold[1], segs=6)
        add_ellipsoid(mb, (sx * (rx + 0.014), 0, z0 + body_h * 0.62 + 0.06), (0.028, 0.05, 0.035), gold[2], segs=8, rings=5)
    # A few gold coins peeking from the side of the lid seam.
    for k in range(4):
        add_ellipsoid(mb, (0.23 + 0.035 * (k % 2), -0.11 + 0.045 * k, lid_z + 0.008),
                      (0.045, 0.032, 0.014), gold[3 if k % 2 else 2], segs=10, rings=4, rot_z=0.4 * k)


def build_apple(mb, p, variant):
    reds = [mb.mat(h, 0.30, coat=0.35) for h in ('#691416', '#8d1c1c', '#ae2820', '#cb3a29', '#e35a3c')]
    rng = random.Random(990)

    def apple_mat(fx, fy, fz):
        t = fz / 0.62
        light = (-(fx) * 0.9 + fz * 0.55 - fy * 0.15)
        if light > 0.24 and t > 0.52:
            return reds[4]
        if light > 0.13:
            return reds[3]
        if light > -0.05:
            return reds[2]
        if light > -0.26:
            return reds[1]
        return reds[0]

    prof = [(0.004, 0.006), (0.085, 0.018), (0.18, 0.06), (0.255, 0.135), (0.305, 0.24),
            (0.32, 0.34), (0.30, 0.435), (0.225, 0.51), (0.14, 0.555), (0.075, 0.575),
            (0.036, 0.565), (0.0, 0.525)]

    def lobes(th, z, r):
        return 1.0 + 0.028 * math.cos(5.0 * th + 0.4) * math.sin(math.pi * min(1.0, max(0.0, z / 0.6)))

    add_lathe(mb, prof, apple_mat, segs=44, center=(0.0, 0.0, 0.035), radial=lobes, cap=True)
    # Tiny dimple shadow disc at the top.
    dim = mb.mat('#4e1414', 0.55)
    add_ellipsoid(mb, (0.0, 0.0, 0.607), (0.05, 0.05, 0.02), dim, segs=10, rings=4)
    # Stem curling up and back.
    stem = mb.mat('#5d4322', 0.78)
    add_tube(mb, [(0.0, 0.0, 0.60), (0.012, 0.012, 0.675), (0.045, 0.018, 0.735),
                  (0.092, 0.01, 0.762)], [0.020, 0.016, 0.013, 0.010], stem, segs=6)
    # Folded glossy leaf.
    leaf = [mb.mat(h, 0.5) for h in ('#3c6e1a', '#5c8f2a', '#8db53f')]
    add_blade(mb, (0.03, 0.012, 0.70), 0.21, 0.29, 0.095, -0.75, 0.9, 0.35, leaf[1], segs=6,
              fold=0.26, tip_mat=leaf[2], side_curve=0.08)
    add_blade(mb, (0.035, 0.004, 0.692), 0.185, 0.25, 0.06, -0.72, 0.9, 0.32, leaf[0], segs=5,
              fold=0.2, side_curve=0.07)
    # A couple of water droplets on the lit shoulder.
    dew = mb.mat('#e8f6ff', 0.08, alpha=1.0, coat=0.5)
    for dx, dy, dz, rr in ((-0.16, -0.20, 0.44, 0.018), (-0.07, -0.25, 0.36, 0.013)):
        add_ellipsoid(mb, (dx, dy, dz), (rr, rr * 0.7, rr * 1.25), dew, segs=7, rings=5)


def build_dino(mb, p, variant):
    teal = [mb.mat(h, 0.55) for h in ('#1f5646', '#2d7460', '#3f927a', '#5eb096', '#86cfb4')]
    belly = [mb.mat(h, 0.62) for h in ('#b9c77c', '#d6dd9a')]
    amber = [mb.mat(h, 0.42, coat=0.15) for h in ('#b97924', '#d99a3c', '#f4c35e', '#ffe091')]
    dark = mb.mat('#16301f', 0.4)
    white = mb.mat('#f4f1de', 0.4)
    # Plumage/topiary body built from overlapping rounded forms.
    add_ellipsoid(mb, (0.02, 0.0, 0.42), (0.31, 0.205, 0.225), teal[2], segs=16, rings=9,
                  noise=0.03, rng=random.Random(41))
    add_ellipsoid(mb, (0.0, -0.02, 0.34), (0.24, 0.175, 0.135), belly[0], segs=14, rings=8)
    add_ellipsoid(mb, (0.13, -0.01, 0.49), (0.21, 0.185, 0.16), teal[3], segs=14, rings=8,
                  noise=0.025, rng=random.Random(42))
    # Neck curving up to the head.
    add_tube(mb, [(-0.18, 0.0, 0.48), (-0.25, 0.0, 0.60), (-0.30, 0.0, 0.72), (-0.335, 0.0, 0.80)],
             [0.145, 0.13, 0.112, 0.105], teal[2], segs=12)
    add_ellipsoid(mb, (-0.36, -0.005, 0.825), (0.165, 0.125, 0.125), teal[3], segs=14, rings=8)
    add_ellipsoid(mb, (-0.50, -0.025, 0.785), (0.115, 0.10, 0.082), teal[4], segs=12, rings=7)
    # Snout tip / nostril.
    add_ellipsoid(mb, (-0.535, -0.03, 0.802), (0.06, 0.078, 0.062), teal[3], segs=10, rings=6)
    add_ellipsoid(mb, (-0.585, -0.075, 0.815), (0.014, 0.010, 0.010), dark, segs=6, rings=4)
    # Smiling mouth line: dark tube tucked under snout.
    add_tube(mb, [(-0.585, -0.075, 0.762), (-0.50, -0.108, 0.742), (-0.42, -0.118, 0.748)],
             0.013, dark, segs=5)
    # Eyes.
    for sx, sy, sc in ((-0.435, -0.112, 1.0), (-0.435, 0.092, 0.8)):
        add_ellipsoid(mb, (sx, sy, 0.852), (0.038 * sc, 0.028 * sc, 0.040 * sc), white, segs=10, rings=6)
        add_ellipsoid(mb, (sx - 0.012, sy - 0.018, 0.856), (0.021 * sc, 0.017 * sc, 0.024 * sc), dark, segs=8, rings=5)
        add_ellipsoid(mb, (sx - 0.021, sy - 0.030, 0.868), (0.007 * sc,) * 3, white, segs=5, rings=3)
    # Tail tapering away to the right.
    add_tube(mb, [(0.24, 0.02, 0.42), (0.40, 0.03, 0.40), (0.56, 0.045, 0.35), (0.68, 0.055, 0.33),
                  (0.76, 0.06, 0.355)], [0.155, 0.125, 0.09, 0.056, 0.022], teal[2], segs=10)
    add_tube(mb, [(0.30, 0.0, 0.34), (0.50, 0.02, 0.31), (0.67, 0.04, 0.30)],
             [0.105, 0.055, 0.02], belly[0], segs=8)
    # Four sturdy legs with rounded feet and pale toenails.
    legs = [(-0.17, -0.105), (-0.15, 0.105), (0.17, -0.105), (0.19, 0.105)]
    for i, (lx, ly) in enumerate(legs):
        topz = 0.32
        add_tube(mb, [(lx, ly * 0.8, topz), (lx - 0.015, ly, 0.18), (lx - 0.01, ly, 0.075)],
                 [0.10, 0.085, 0.08], teal[1 if i % 2 == 0 else 2], segs=10)
        add_ellipsoid(mb, (lx - 0.025, ly, 0.055), (0.105, 0.088, 0.062), teal[2], segs=10, rings=6)
        for t in range(3):
            tx = lx - 0.10 - 0.02 * t
            ty = ly + (t - 1) * 0.045
            add_ellipsoid(mb, (tx, ty, 0.036), (0.032, 0.024, 0.022), amber[3], segs=7, rings=4)
    # Amber dorsal plates stepping down the spine.
    plates = [(-0.335, 0.0, 0.93, 0.070, 0.085, 0.12), (-0.21, 0.0, 0.665, 0.085, 0.105, 0.16),
              (-0.05, 0.0, 0.64, 0.095, 0.115, 0.18), (0.115, 0.0, 0.63, 0.088, 0.105, 0.165),
              (0.27, 0.0, 0.585, 0.075, 0.09, 0.14), (0.415, 0.0, 0.525, 0.062, 0.075, 0.11),
              (0.545, 0.0, 0.455, 0.048, 0.058, 0.085), (0.655, 0.0, 0.415, 0.036, 0.042, 0.062)]
    for i, (px, py, pz, rw, rt, rh) in enumerate(plates):
        # U points along the body (X), V thickness (Y), N up (tilted slightly back).
        ang = -0.25 + 0.08 * i
        N = Vector((math.sin(ang), 0.0, math.cos(ang)))
        U = Vector((math.cos(ang), 0.0, -math.sin(ang)))
        V = Vector((0.0, 1.0, 0.0))
        add_ellipsoid_axes(mb, (px, py, pz), (U, V, N), (rw, rt, rh),
                           amber[2 if i % 2 else 1], segs=12, rings=6)
        add_ellipsoid_axes(mb, (px - 0.01, py - 0.012, pz + rh * 0.35),
                           (U, V, N), (rw * 0.62, rt * 0.72, rh * 0.55), amber[3], segs=9, rings=4)
    # Amber spots on the flank.
    for sx, sz, rr in ((-0.12, 0.47, 0.052), (0.08, 0.41, 0.045), (0.24, 0.45, 0.04),
                       (0.40, 0.40, 0.034), (-0.245, 0.62, 0.036)):
        add_ellipsoid(mb, (sx, -0.185 if abs(sx) < 0.3 else -0.14, sz), (rr, rr * 0.32, rr * 1.05),
                      amber[1], segs=9, rings=4)
    # Little topiary tufts behind the plates.
    for i, (px, py, pz, rw, rt, rh) in enumerate(plates[1:6]):
        for sgn in (-1, 1):
            add_blade(mb, (px + sgn * 0.05, py - 0.02, pz - rh * 0.35), 0.11, 0.06, 0.035,
                      sgn * 1.2 + 0.3, 0.7, 0.4, teal[3], segs=3, fold=0.3)


def build_dead_pumpkin(mb, p, variant):
    husk = [mb.mat(h, 0.84) for h in ('#3e2f25', '#574132', '#725642', '#907056', '#ad8b68')]
    inner = mb.mat('#241c15', 0.92)
    dry = mb.mat('#6b5a34', 0.82)
    mold = mb.mat('#7e8652', 0.85)
    ribs = 9
    phase = 0.4
    rng = random.Random(1200)

    def radial(th, z, r):
        return 1.0 + 0.105 * math.cos(ribs * th + phase)

    # Collapsed ribbed husk with an open jagged top.
    prof = [(0.02, 0.01), (0.22, 0.025), (0.36, 0.075), (0.43, 0.145), (0.40, 0.205),
            (0.30, 0.245), (0.17, 0.255), (0.10, 0.235)]
    outer_mat = husk[2]

    def shell_mat(fx, fy, fz):
        if fz > 0.21:
            return husk[4] if fx < 0 else husk[3]
        if fz > 0.12:
            return husk[3] if fx < 0.1 else husk[2]
        return husk[1]

    add_lathe(mb, prof, shell_mat, segs=42, center=(0.0, 0.0, 0.0), radial=radial, cap=False, wobble=0.03,
              rng=random.Random(1201))
    # Dark hollow interior.
    add_lathe(mb, [(0.10, 0.225), (0.29, 0.205), (0.34, 0.145), (0.25, 0.11), (0.0, 0.095)], inner,
              segs=26, center=(0.0, 0.0, 0.0), radial=lambda th, z, r: 1.0 + 0.04 * math.cos(ribs * th + phase))
    # Jagged broken rim shards.
    for k in range(9):
        a = TAU * k / 9 + 0.25
        rr = 0.20 + 0.05 * (k % 3)
        x = math.cos(a) * rr
        y = math.sin(a) * rr * 0.96
        h = 0.07 + 0.075 * ((k * 5) % 3) + 0.02 * variant
        add_blade(mb, (x, y, 0.19), h, 0.07, 0.055, a + 0.2, 0.45 + 0.25 * (k % 2), 0.15,
                  husk[3 if k % 2 else 4], segs=3, fold=0.15, tip_mat=husk[2])
    # Wilted curled stem.
    stem_pts = [(0.02, 0.01, 0.10), (0.05, 0.0, 0.22), (0.12, -0.02, 0.31), (0.16, -0.04, 0.38),
                (0.12, -0.05, 0.43), (0.07, -0.03, 0.40), (0.09, -0.02, 0.36)]
    add_tube(mb, stem_pts, [0.052, 0.040, 0.032, 0.025, 0.020, 0.015, 0.008], dry, segs=7)
    # Dried drooping leaves at the base.
    for k in range(4):
        a = k * 1.5 + 0.6
        add_blade(mb, (math.cos(a) * 0.26, math.sin(a) * 0.23, 0.04), 0.05, 0.20, 0.075, a,
                  0.85, 0.4, dry if k % 2 else husk[4], segs=4, fold=0.2, tip_mat=husk[3])
    # Mold patches and a fallen rind sliver.
    for sx, sy, sz, rr in ((-0.22, -0.18, 0.17, 0.075), (0.24, -0.13, 0.13, 0.06),
                           (0.10, -0.30, 0.11, 0.055)):
        add_ellipsoid(mb, (sx, sy, sz), (rr, rr * 0.45, rr * 0.8), mold, segs=9, rings=5)
    add_ellipsoid(mb, (0.40, -0.20, 0.035), (0.13, 0.07, 0.038), husk[3], segs=10, rings=5,
                  rot_z=-0.5, noise=0.08, rng=random.Random(1210))
    add_ellipsoid(mb, (0.43, -0.18, 0.042), (0.06, 0.028, 0.032), mold, segs=7, rings=4, rot_z=-0.5)
    # A few spilled pale seeds.
    seed = mb.mat('#d9c99a', 0.7)
    for k in range(7):
        a = k * 2.1 + 0.3
        rr = 0.28 + 0.13 * ((k * 3) % 4) / 3.0
        add_ellipsoid(mb, (math.cos(a) * rr, math.sin(a) * rr * 0.8 - 0.06, 0.016),
                      (0.028, 0.017, 0.012), seed, segs=6, rings=4, rot_z=a)


# ---------------------------------------------------------------------------
# Cinematic quadcopter drone (4 colourways, rotated in 45 deg steps)
# ---------------------------------------------------------------------------

DRONE_COLORWAYS = [
    dict(name='classic', shell='#d9a13a', shell_d='#94601d', hi='#ffd77e', wood='#5d3a18',
         wood2='#835426', metal='#c9993e', metal_d='#5f4a20', led='#fff0c2', tail='#ff5a3c'),
    dict(name='bronze', shell='#b87a31', shell_d='#754817', hi='#eab566', wood='#4a2e15',
         wood2='#6d4622', metal='#b98a36', metal_d='#4f3c1a', led='#fff2c8', tail='#ff6a44'),
    dict(name='brass', shell='#d4b35c', shell_d='#8b6b2d', hi='#f8e5a4', wood='#6a4821',
         wood2='#936a35', metal='#e0bd62', metal_d='#665227', led='#fff6d8', tail='#ff7a4a'),
    dict(name='walnut', shell='#c4893a', shell_d='#6d4a1e', hi='#efc682', wood='#3c2712',
         wood2='#5f3d1d', metal='#c49a44', metal_d='#514020', led='#fff0c4', tail='#ff5f40'),
]
DRONE_ROTOR_CENTERS = [(0.46, 0.46), (-0.46, 0.46), (-0.46, -0.46), (0.46, -0.46)]
DRONE_ROTOR_PLANE_Z = 0.70
DRONE_ROTOR_RADIUS = 0.145


def build_drone(mb, colorway=0):
    cw = DRONE_COLORWAYS[colorway % len(DRONE_COLORWAYS)]
    shell = mb.mat(cw['shell'], 0.34, metallic=0.55, coat=0.22)
    shell_d = mb.mat(cw['shell_d'], 0.42, metallic=0.5)
    hi = mb.mat(cw['hi'], 0.28, metallic=0.5, coat=0.25)
    wood = mb.mat(cw['wood'], 0.58)
    wood2 = mb.mat(cw['wood2'], 0.52)
    metal = mb.mat(cw['metal'], 0.30, metallic=0.85)
    metal_d = mb.mat(cw['metal_d'], 0.42, metallic=0.7)
    led = mb.mat(cw['led'], 0.2, coat=0.8)
    tail = mb.mat(cw['tail'], 0.25, coat=0.6)
    lens = mb.mat('#10242e', 0.06, metallic=0.2, coat=1.0)
    lens_hi = mb.mat('#7fb8c9', 0.05, coat=1.0)
    rubber = mb.mat('#231b13', 0.72)

    # Central pod: dark lower chassis, brass shell, inlaid wood canopy.
    add_ellipsoid(mb, (0.0, 0.0, 0.505), (0.205, 0.305, 0.105), shell_d, segs=20, rings=10)
    add_ellipsoid(mb, (0.0, 0.005, 0.575), (0.188, 0.29, 0.108), shell_d, segs=22, rings=11)

    def shell_mat(fx, fy, fz):
        if fz > 0.635 and fx < 0.085:
            return hi
        if fz > 0.60:
            return shell
        if fz > 0.54:
            return shell
        return shell_d

    add_ellipsoid(mb, (0.0, 0.008, 0.585), (0.184, 0.288, 0.106), shell_mat, segs=22, rings=11)
    # Inlaid timber canopy running nose to tail.
    add_ellipsoid(mb, (0.0, 0.01, 0.662), (0.082, 0.225, 0.030), wood, segs=16, rings=7)
    add_ellipsoid(mb, (-0.018, 0.005, 0.678), (0.038, 0.195, 0.024), wood2, segs=14, rings=6)
    add_ellipsoid(mb, (0.026, -0.05, 0.682), (0.016, 0.11, 0.018), wood2, segs=10, rings=5)
    # Brass trim ring around the canopy.
    for k in range(2):
        yy = -0.19 if k == 0 else 0.205
        add_ellipsoid(mb, (0.0, yy, 0.660), (0.088, 0.020, 0.030), metal, segs=14, rings=6)
    # Nose trim plate.
    add_ellipsoid(mb, (0.0, -0.272, 0.572), (0.105, 0.042, 0.055), metal_d, segs=14, rings=7)
    add_ellipsoid(mb, (0.0, -0.298, 0.572), (0.062, 0.022, 0.032), metal, segs=12, rings=6)

    # Gimbal arm + camera ball + lens barrel + glass.
    add_cylinder(mb, (0.0, -0.245, 0.50), (0.0, -0.30, 0.425), 0.034, 0.030, metal_d, segs=10)
    add_ellipsoid(mb, (0.0, -0.315, 0.405), (0.082, 0.082, 0.076), rubber, segs=16, rings=8)
    add_ellipsoid(mb, (0.0, -0.330, 0.402), (0.068, 0.062, 0.066), metal_d, segs=14, rings=7)
    cam_p0 = (0.0, -0.345, 0.398)
    cam_p1 = (0.0, -0.438, 0.382)
    add_cylinder(mb, cam_p0, cam_p1, 0.056, 0.068, metal, segs=18)
    add_cylinder(mb, cam_p1, (0.0, -0.452, 0.379), 0.070, 0.070, metal_d, segs=18)
    add_cylinder(mb, (0.0, -0.452, 0.379), (0.0, -0.460, 0.377), 0.059, 0.052, lens, segs=18)
    add_ellipsoid(mb, (0.0, -0.462, 0.377), (0.050, 0.017, 0.050), lens, segs=16, rings=8)
    add_ellipsoid(mb, (-0.017, -0.477, 0.393), (0.020, 0.008, 0.020), lens_hi, segs=10, rings=5)
    add_ellipsoid(mb, (0.018, -0.474, 0.362), (0.010, 0.006, 0.010), lens_hi, segs=8, rings=4)

    # Headlight pods on the nose shoulders.
    for sx in (-1, 1):
        add_ellipsoid(mb, (sx * 0.112, -0.245, 0.592), (0.042, 0.030, 0.032), metal_d, segs=12, rings=6)
        add_ellipsoid(mb, (sx * 0.112, -0.268, 0.592), (0.031, 0.016, 0.024), led, segs=12, rings=6)

    # Four swept wooden arms with brass collars.
    for i, (ax, ay) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        sx, sy = ax, ay
        p_start = (sx * 0.115, sy * 0.125, 0.555)
        p_mid = (sx * 0.275, sy * 0.285, 0.545)
        p_end = (sx * 0.445, sy * 0.445, 0.568)
        add_tube(mb, [p_start, p_mid, p_end], [0.048, 0.037, 0.026], wood, segs=10)
        # Sunlit grain strip riding the arm's top edge.
        add_tube(mb, [(sx * 0.15, sy * 0.16, 0.590), (sx * 0.29, sy * 0.30, 0.572),
                      (sx * 0.42, sy * 0.42, 0.586)], [0.015, 0.012, 0.008], wood2, segs=6)
        # Brass clamp near the body and at the elbow.
        add_cylinder(mb, (sx * 0.125, sy * 0.135, 0.553), (sx * 0.165, sy * 0.178, 0.552),
                     0.054, 0.050, metal, segs=10)
        add_cylinder(mb, (sx * 0.255, sy * 0.265, 0.546), (sx * 0.285, sy * 0.296, 0.546),
                     0.043, 0.040, metal_d, segs=10)
        # Motor mount, brass bell, vent ring, hub.
        mx, my = sx * 0.46, sy * 0.46
        add_cylinder(mb, (mx, my, 0.548), (mx, my, 0.598), 0.090, 0.082, metal_d, segs=18)
        add_cylinder(mb, (mx, my, 0.592), (mx, my, 0.676), 0.080, 0.072, metal, segs=20)
        add_cylinder(mb, (mx, my, 0.624), (mx, my, 0.638), 0.083, 0.082, metal_d, segs=20)
        add_cylinder(mb, (mx, my, 0.672), (mx, my, 0.702), 0.036, 0.030, rubber, segs=14)
        add_ellipsoid(mb, (mx, my, 0.708), (0.016, 0.016, 0.012), metal, segs=8, rings=4)
        # Navigation light under the rear motors.
        if sy > 0:
            add_ellipsoid(mb, (mx, my + 0.03, 0.548), (0.020, 0.020, 0.016), tail, segs=8, rings=4)
        else:
            add_ellipsoid(mb, (mx, my - 0.03, 0.548), (0.017, 0.017, 0.014), led, segs=8, rings=4)

    # Landing skids: two sprung rails with four brass struts.
    for sx in (-1, 1):
        x = sx * 0.175
        skid = [(x, -0.30, 0.135), (x, -0.225, 0.088), (x, -0.08, 0.078), (x, 0.11, 0.078),
                (x, 0.25, 0.09), (x, 0.33, 0.142)]
        add_tube(mb, skid, [0.019, 0.025, 0.026, 0.026, 0.025, 0.019], rubber, segs=9)
        add_tube(mb, [(x, -0.17, 0.083), (x, -0.16, 0.084)], 0.030, metal, segs=9)
        add_tube(mb, [(x, 0.18, 0.092), (x, 0.19, 0.093)], 0.030, metal, segs=9)
        for sy in (-1, 1):
            add_tube(mb, [(sx * 0.115, sy * 0.155, 0.475), (sx * 0.145, sy * 0.16, 0.30),
                          (x, sy * 0.175, 0.088)], [0.026, 0.021, 0.018], metal_d, segs=8)

    # GPS puck, antenna mast, rear vents.
    add_cylinder(mb, (0.0, 0.195, 0.655), (0.0, 0.195, 0.69), 0.050, 0.044, metal, segs=16)
    add_ellipsoid(mb, (0.0, 0.195, 0.698), (0.038, 0.038, 0.022), shell_d, segs=12, rings=5)
    add_tube(mb, [(0.115, 0.215, 0.625), (0.132, 0.242, 0.72), (0.142, 0.258, 0.80)],
             [0.010, 0.008, 0.006], metal_d, segs=6)
    add_ellipsoid(mb, (0.142, 0.258, 0.808), (0.020, 0.020, 0.020), led, segs=8, rings=5)
    for k in range(3):
        add_box(mb, (0.0, 0.235 + 0.030 * k, 0.565 - 0.012 * k), (0.105 - 0.02 * k, 0.015, 0.022), rubber)
    # Underside status LED.
    add_ellipsoid(mb, (0.0, 0.05, 0.418), (0.028, 0.05, 0.016), led, segs=10, rings=5)
