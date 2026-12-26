"""Builds the farm's 3D models with Blender and exports them as glTF (.glb).

Run with Blender's Python (the `bpy` module):
    python game/models/build_models.py
Output: game/public/models/*.glb, loaded by the game with three.js GLTFLoader.

Dimensions match the scene in FarmCanvas.tsx: one tile is about 1 unit wide,
the drone's arms are 1 unit long along the diagonals, and the top of a tree
crown is about 1.7 units above its tile.
"""

import math
import os
import random

import bpy

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "models")
RNG = random.Random(2026)


def new_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, roughness=0.6, metallic=0.0, emission=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    return m


def place(obj, mat, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), name=None):
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    obj.data.materials.append(mat)
    if name:
        obj.name = name
    return obj


def cube(mat, size=(1, 1, 1), **kw):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.active_object
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    return place(o, mat, **kw)


def cylinder(mat, radius, depth, verts=16, **kw):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth)
    return place(bpy.context.active_object, mat, **kw)


def sphere(mat, radius, segments=16, rings=10, **kw):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius)
    o = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    return place(o, mat, **kw)


def leaf_blob(mat, radius):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=radius)
    o = bpy.context.active_object
    o.data.polygons.foreach_set("use_smooth", [False] * len(o.data.polygons))
    return place(o, mat)


def join(objects, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    # Bake the transform into the vertices, so the mesh can be used on its own.
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def export(name):
    path = os.path.abspath(os.path.join(OUT, f"{name}.glb"))
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True)
    print("wrote", path, os.path.getsize(path), "bytes")


# ---------------------------------------------------------------- drone
def build_drone():
    new_scene()
    carbon = material("Carbon", (0.11, 0.13, 0.16), roughness=0.35, metallic=0.2)
    shell = material("Shell", (0.93, 0.945, 0.96), roughness=0.4)
    alu = material("Alu", (0.6, 0.64, 0.68), roughness=0.3, metallic=0.8)
    prop = material("Prop", (0.16, 0.18, 0.21), roughness=0.5)
    glass = material("Lens", (0.04, 0.1, 0.16), roughness=0.05, metallic=0.6)
    ring = material("StatusRing", (0.49, 0.86, 1.0), roughness=0.3, emission=(0.16, 0.5, 0.66), strength=2.0)
    parts = []
    parts.append(cube(carbon, size=(0.3, 0.035, 0.3), name="Plate"))
    parts.append(cube(carbon, size=(0.2, 0.07, 0.15), loc=(0, 0.05, 0), name="Battery"))
    dome = sphere(shell, 0.17, loc=(0, 0.075, 0), scale=(1, 0.42, 1), name="Shell")
    parts.append(dome)
    parts.append(sphere(carbon, 0.075, loc=(0, -0.1, 0.2), name="Gimbal"))
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.034, depth=0.03, rotation=(math.pi / 2, 0, 0), location=(0, -0.1, 0.275))
    parts.append(place(bpy.context.active_object, glass, name="Lens"))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.042, minor_radius=0.008, major_segments=22, minor_segments=8, location=(0, -0.1, 0.262))
    parts.append(place(bpy.context.active_object, ring, name="StatusRing"))
    for angle in (math.pi / 4, -math.pi / 4):
        parts.append(cube(carbon, size=(0.06, 0.03, 1.0), rot=(0, angle, 0), name="Arm"))
    # Motors, props and status lights. Front is +z, like the game's camera.
    nav = {(-1, 1): (0.18, 1.0, 0.42), (1, 1): (1.0, 0.23, 0.23), (-1, -1): (1, 1, 1), (1, -1): (1, 1, 1)}
    for i, (sx, sz) in enumerate([(-1, -1), (1, -1), (-1, 1), (1, 1)]):
        px, pz = sx * 0.354, sz * 0.354
        parts.append(cylinder(alu, 0.05, 0.07, loc=(px, 0.05, pz), name=f"Motor{i}"))
        bpy.ops.object.empty_add(type="PLAIN_AXES", location=(px, 0.11, pz))
        hub = bpy.context.active_object
        hub.name = f"Prop_{i}"
        blades = []
        for a in (0, math.pi / 2):
            b = cube(prop, size=(0.44, 0.008, 0.045), rot=(0, a, 0), loc=(px, 0.11, pz))
            blades.append(b)
        disc = bpy.ops.mesh.primitive_circle_add(radius=0.23, location=(px, 0.11, pz), rotation=(0, 0, 0))
        disc_obj = bpy.context.active_object
        disc_mat = material(f"Disc{i}", (0.87, 0.91, 0.95), roughness=0.9)
        place(disc_obj, disc_mat, name=f"Disc{i}")
        for o in blades + [disc_obj]:
            o.parent = hub
        parts.append(hub)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.022, location=(px, 0.09, pz))
        led = bpy.context.active_object
        led.name = f"Led{i}"
        col = nav[(sx, sz)]
        place(led, material(f"Led{i}", col, roughness=0.4, emission=col, strength=3.0))
        parts.append(led)
    for sz in (-0.2, 0.2):
        skid = cylinder(carbon, 0.012, 0.6, verts=8, rot=(0, 0, math.pi / 2), loc=(0, -0.14, sz), name="Skid")
        parts.append(skid)
        for sx in (-0.2, 0.2):
            parts.append(cylinder(carbon, 0.01, 0.1, verts=6, loc=(sx, -0.09, sz), name="Leg"))
    export("drone")


# ---------------------------------------------------------------- tree
def build_tree():
    new_scene()
    trunk_m = material("Trunk", (0.42, 0.29, 0.17), roughness=0.9)
    leaf_m = material("Leaves", (1.0, 1.0, 1.0), roughness=0.75)  # tinted per season in the game
    parts = [cylinder(trunk_m, 0.075, 0.8, verts=8, loc=(0, 0.4, 0), name="Trunk")]
    for _ in range(22):
        a = RNG.uniform(0, math.tau)
        r = math.sqrt(RNG.random()) * 0.55
        loc = (math.cos(a) * r, 1.35 + RNG.uniform(-0.05, 0.6) - r * 0.4, math.sin(a) * r)
        scale = (RNG.uniform(0.8, 1.3), RNG.uniform(0.7, 1.1), RNG.uniform(0.8, 1.3))
        leaf = leaf_blob(leaf_m, 0.2)
        leaf.location = loc
        leaf.scale = scale
        leaf.rotation_euler = (RNG.uniform(0, 3), RNG.uniform(0, 3), RNG.uniform(0, 3))
        leaf.name = "Leaves"
        parts.append(leaf)
    join(parts, "Tree")
    export("tree")


# ---------------------------------------------------------------- hedge bush
def build_bush():
    new_scene()
    base_m = material("Trunk", (0.2, 0.14, 0.09), roughness=0.9)
    leaf_m = material("Leaves", (1.0, 1.0, 1.0), roughness=0.75)
    parts = [cube(base_m, size=(0.86, 0.3, 0.86), loc=(0, 0.12, 0), name="Base")]
    for _ in range(16):
        a = RNG.uniform(0, math.tau)
        r = math.sqrt(RNG.random()) * 0.36
        leaf = leaf_blob(leaf_m, 0.13)
        leaf.location = (math.cos(a) * r, 0.38 + RNG.random() * 0.36, math.sin(a) * r)
        leaf.scale = (RNG.uniform(0.7, 1.3),) * 3
        leaf.rotation_euler = (RNG.uniform(0, 3), RNG.uniform(0, 3), RNG.uniform(0, 3))
        leaf.name = "Leaves"
        parts.append(leaf)
    join(parts, "Bush")
    export("bush")


# ---------------------------------------------------------------- grass tuft
def build_tuft():
    new_scene()
    grass_m = material("Grass", (1.0, 1.0, 1.0), roughness=0.9)
    blades = []
    for i in range(7):
        a = i / 7 * math.tau + RNG.uniform(-0.3, 0.3)
        spread = RNG.uniform(0.0, 0.035)
        bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=0.018, depth=0.26, location=(0, 0.13, 0))
        b = bpy.context.active_object
        b.location = (math.cos(a) * spread, 0.13, math.sin(a) * spread)
        b.rotation_euler = (RNG.uniform(-0.35, 0.35), 0, RNG.uniform(-0.35, 0.35))
        b.scale = (1, RNG.uniform(0.7, 1.25), 1)
        b.data.materials.append(grass_m)
        blades.append(b)
    join(blades, "Tuft")
    export("grass_tuft")


if __name__ == "__main__":
    build_drone()
    build_tree()
    build_bush()
    build_tuft()
