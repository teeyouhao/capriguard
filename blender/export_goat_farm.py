# Blender export pipeline for CapriGuard — enhanced realistic builds (Blender 5.1)
#
#   blender --background --python export_goat_farm.py -- --out <dir>
#
# Produces goat.glb, owner.glb, cloud.glb, barn.glb using subsurf-smoothed
# anatomically proportioned builds.

import bpy
import sys
import os
import argparse
from math import radians

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
parser = argparse.ArgumentParser()
parser.add_argument("--out", default=os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                                  "..", "client", "public", "models"))
parser.add_argument("--use-scene", action="store_true")
args = parser.parse_args(argv)
OUT = os.path.abspath(args.out)
os.makedirs(OUT, exist_ok=True)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def mat(name, color, rough=0.8, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def smooth(o, levels=2):
    mod = o.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels


def sph(name, r, loc, m, scale=(1, 1, 1), rot=(0, 0, 0), subsurf=2, seg=24):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=seg, ring_count=max(8, seg - 6))
    o = bpy.context.active_object
    o.name = name
    o.location = loc
    o.scale = scale
    o.rotation_euler = rot
    smooth(o, subsurf)
    o.data.materials.append(m)
    return o


def cyl(name, r, depth, loc, m, rot=(0, 0, 0), seg=16):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=seg)
    o = bpy.context.active_object
    o.name = name
    o.location = loc
    o.rotation_euler = rot
    o.data.materials.append(m)
    return o


def cone(name, r1, r2, depth, loc, m, rot=(0, 0, 0), seg=12):
    bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=depth, vertices=seg)
    o = bpy.context.active_object
    o.name = name
    o.location = loc
    o.rotation_euler = rot
    o.data.materials.append(m)
    return o


def cub(name, size, loc, m, scale=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=size)
    o = bpy.context.active_object
    o.name = name
    o.location = loc
    o.scale = scale
    o.rotation_euler = rot
    o.data.materials.append(m)
    return o


# ---------------------------------------------------------------- goat
def build_goat():
    clear_scene()
    fur = mat("Fur", (0.83, 0.77, 0.66), rough=0.95)
    fur_dark = mat("FurDark", (0.62, 0.55, 0.46), rough=0.95)
    skin = mat("MuzzleSkin", (0.72, 0.63, 0.55), rough=0.7)
    dark = mat("Dark", (0.2, 0.16, 0.13))
    horn = mat("Horn", (0.5, 0.45, 0.4), rough=0.45)

    # Torso: main barrel + chest + hindquarters + spine ridge + belly
    sph("Goat_Torso", 1, (0, 0, 0.72), fur, scale=(0.4, 0.82, 0.42), seg=28)
    sph("Goat_Chest", 0.36, (0, 0.52, 0.74), fur, seg=22)
    sph("Goat_Hind", 0.34, (0, -0.48, 0.72), fur, seg=22)
    # Spine ridge (visible topline)
    sph("Goat_Spine", 0.09, (0, 0.05, 1.13), fur_dark, scale=(0.7, 3.4, 0.5), seg=12)
    # Belly
    sph("Goat_Belly", 0.24, (0, 0.02, 0.44), fur_dark, scale=(1.15, 2.1, 0.55), seg=18)

    # Neck angled up
    cyl("Goat_Neck", 0.15, 0.62, (0, 0.7, 1.06), fur, rot=(radians(52), 0, 0), seg=16)

    # Head: skull + forehead + muzzle + jaw
    sph("Goat_Head", 0.21, (0, 1.0, 1.42), fur, scale=(0.9, 1.15, 0.95), seg=24)
    sph("Goat_Forehead", 0.15, (0, 0.88, 1.52), fur, scale=(1, 1, 0.8), seg=18)
    sph("Goat_Muzzle", 0.12, (0, 1.18, 1.33), skin, scale=(0.82, 1.25, 0.75), seg=18)
    sph("Goat_Jaw", 0.08, (0, 1.05, 1.24), fur_dark, scale=(0.9, 1.4, 0.7), seg=14)
    # Beard
    cone("Goat_Beard", 0.05, 0.015, 0.2, (0, 1.22, 1.16), fur_dark, rot=(radians(160), 0, 0), seg=8)

    # Drooping ears
    for sign in (1, -1):
        sph(f"Goat_Ear_{sign}", 0.1, (0.19 * sign, 0.86, 1.5), skin,
            scale=(0.45, 1.7, 0.35), rot=(0, radians(15), radians(-62 if sign == 1 else 62)), seg=14)

    # Swept-back curved horns (two segments each)
    for sign in (1, -1):
        cone(f"Goat_HornA_{sign}", 0.05, 0.035, 0.2, (0.08 * sign, 0.86, 1.66), horn,
             rot=(radians(-35), 0, radians(16 * sign)), seg=10)
        cone(f"Goat_HornB_{sign}", 0.035, 0.012, 0.18, (0.12 * sign, 0.72, 1.76), horn,
             rot=(radians(-55), 0, radians(24 * sign)), seg=10)

    # Eyes with sockets
    for sign in (1, -1):
        sph(f"Goat_EyeSocket_{sign}", 0.045, (0.12 * sign, 1.08, 1.5), fur_dark, scale=(1, 0.7, 0.7), seg=10)
        sph(f"Goat_Eye_{sign}", 0.026, (0.135 * sign, 1.12, 1.5), dark, seg=10)

    # Four legs: upper, knee, lower, hoof
    for ix, iy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
        x, y = 0.19 * ix, 0.44 * iy
        cyl(f"Goat_LegUpper_{ix}_{iy}", 0.062, 0.34, (x, y, 0.42), fur, seg=12)
        sph(f"Goat_Knee_{ix}_{iy}", 0.055, (x, y, 0.26), fur_dark, seg=10)
        cyl(f"Goat_LegLower_{ix}_{iy}", 0.048, 0.3, (x, y, 0.14), fur_dark, seg=12)
        cyl(f"Goat_Hoof_{ix}_{iy}", 0.062, 0.1, (x, y, 0.05), dark, seg=12)

    # Raised tail
    cone("Goat_Tail", 0.05, 0.02, 0.22, (0, -0.85, 0.92), fur, rot=(radians(-45), 0, 0), seg=8)

    export("goat")


# ---------------------------------------------------------------- owner
def build_owner():
    clear_scene()
    skin = mat("Skin", (0.87, 0.68, 0.52), rough=0.65)
    shirt = mat("Shirt", (0.33, 0.56, 0.93), rough=0.85)
    vest = mat("Vest", (0.35, 0.38, 0.46), rough=0.9)
    pants = mat("Pants", (0.26, 0.29, 0.37), rough=0.9)
    straw = mat("Straw", (0.86, 0.73, 0.45), rough=1.0)
    band = mat("HatBand", (0.5, 0.32, 0.2), rough=0.9)
    boot = mat("Boot", (0.3, 0.24, 0.18), rough=0.7)
    tablet = mat("Tablet", (0.12, 0.14, 0.18), rough=0.4, metal=0.3)
    screen = mat("Screen", (0.2, 0.45, 0.85), rough=0.3)
    dark = mat("Eye", (0.08, 0.06, 0.05))
    skin_shadow = mat("SkinShadow", (0.74, 0.55, 0.4), rough=0.7)
    hair = mat("Hair", (0.32, 0.22, 0.14), rough=0.9)

    # Torso + vest + belt
    sph("Owner_Torso", 0.29, (0, 0, 1.12), shirt, scale=(1, 1.15, 0.78), seg=24)
    sph("Owner_Chest", 0.24, (0, 0.02, 1.28), shirt, scale=(0.95, 0.9, 0.7), seg=20)
    sph("Owner_Vest", 0.3, (0, 0, 1.1), vest, scale=(1.05, 1.2, 0.72), seg=24)
    cyl("Owner_Belt", 0.24, 0.08, (0, 0, 0.84), boot, seg=18)
    sph("Owner_Hips", 0.22, (0, 0, 0.78), pants, scale=(1, 1, 0.8), seg=18)

    # Head + neck + ears + nose — refined face with a proper sculpted mouth
    cyl("Owner_Neck", 0.08, 0.1, (0, 0, 1.5), skin, seg=12)
    sph("Owner_Head", 0.19, (0, 0, 1.68), skin, scale=(0.92, 0.95, 1), seg=28)
    sph("Owner_Nose", 0.04, (0, 0.175, 1.66), skin, scale=(0.9, 1.0, 0.8), seg=12)
    for sign in (1, -1):
        sph(f"Owner_Ear_{sign}", 0.045, (0.18 * sign, 0, 1.68), skin, scale=(0.5, 0.8, 1), seg=10)
        sph(f"Owner_EyeSocket_{sign}", 0.045, (0.09 * sign, 0.14, 1.72), skin_shadow, scale=(1, 0.8, 0.9), seg=10)
        sph(f"Owner_Eye_{sign}", 0.024, (0.09 * sign, 0.165, 1.725), dark, seg=10)
        # Brows for expression
        sph(f"Owner_Brow_{sign}", 0.05, (0.085 * sign, 0.15, 1.78), hair,
            scale=(0.9, 0.25, 0.35), rot=(0, radians(-12), 0), seg=8)

    # Mouth: recessed dark line between lip volumes — reads cleanly at any angle
    sph("Owner_LipUpper", 0.055, (0, 0.168, 1.60), skin,
        scale=(1.6, 0.45, 0.4), seg=12)
    sph("Owner_LipLower", 0.05, (0, 0.16, 1.565), skin,
        scale=(1.4, 0.5, 0.45), seg=12)
    sph("Owner_Mouth", 0.045, (0, 0.168, 1.583), dark,
        scale=(1.5, 0.35, 0.35), seg=12)
    # Smile creases at the mouth corners
    for sign in (1, -1):
        sph(f"Owner_MouthCorner_{sign}", 0.018, (0.075 * sign, 0.155, 1.583), skin_shadow, seg=8)
    # Chin definition
    sph("Owner_Chin", 0.06, (0, 0.10, 1.55), skin, scale=(1.1, 0.9, 0.7), seg=10)
    # Hair fringe under the hat
    sph("Owner_HairFringe", 0.16, (0, -0.02, 1.80), hair, scale=(1, 1, 0.45), seg=14)

    # Straw hat: wide brim + crown + band
    cyl("Owner_HatBrim", 0.44, 0.035, (0, 0, 1.86), straw, seg=28)
    cyl("Owner_HatCrown", 0.19, 0.16, (0, 0, 1.94), straw, seg=22)
    cyl("Owner_HatBand", 0.195, 0.06, (0, 0, 1.89), band, seg=22)

    # Arms: shoulders, upper, forearms, hands
    for sign in (1, -1):
        sph(f"Owner_Shoulder_{sign}", 0.1, (0.3 * sign, 0, 1.3), shirt, seg=12)
        cyl(f"Owner_ArmUpper_{sign}", 0.07, 0.3, (0.36 * sign, 0, 1.12), shirt, rot=(radians(10), 0, 0), seg=12)
        cyl(f"Owner_ArmLower_{sign}", 0.06, 0.28, (0.4 * sign, -0.06, 0.86), skin, rot=(radians(14), 0, 0), seg=12)
        sph(f"Owner_Hand_{sign}", 0.07, (0.42 * sign, -0.12, 0.72), skin, seg=12)

    # Tablet in left hand with glowing screen
    cub("Owner_Tablet", 1, (-0.44, -0.22, 0.72), tablet, scale=(0.2, 0.03, 0.28), rot=(radians(24), 0, radians(-12)))
    cub("Owner_TabletScreen", 1, (-0.44, -0.235, 0.725), screen, scale=(0.17, 0.005, 0.25), rot=(radians(24), 0, radians(-12)))

    # Legs: thigh, knee, shin, boots
    for sign in (1, -1):
        cyl(f"Owner_LegThigh_{sign}", 0.105, 0.34, (0.13 * sign, 0, 0.62), pants, seg=14)
        sph(f"Owner_Knee_{sign}", 0.08, (0.13 * sign, 0, 0.44), pants, seg=12)
        cyl(f"Owner_LegShin_{sign}", 0.085, 0.32, (0.13 * sign, 0, 0.26), pants, seg=14)
        cyl(f"Owner_BootShaft_{sign}", 0.09, 0.12, (0.13 * sign, 0, 0.1), boot, seg=14)
        cub(f"Owner_BootFoot_{sign}", 1, (0.13 * sign, 0.06, 0.04), boot, scale=(0.14, 0.3, 0.08))

    export("owner")


# ---------------------------------------------------------------- cloud
def build_cloud():
    clear_scene()
    white = mat("Cloud", (1, 1, 1), rough=1.0)
    puffs = [(-0.6, 0, 0.0, 0.45), (0.0, 0.1, 0.1, 0.55), (0.6, 0, 0.0, 0.42),
             (-0.25, 0.05, 0.28, 0.4), (0.3, -0.05, 0.22, 0.38)]
    for i, (x, y, z, r) in enumerate(puffs):
        sph(f"Cloud_Puff_{i}", r, (x, y, z), white, seg=16)
    export("cloud")


# ---------------------------------------------------------------- barn
def build_barn():
    clear_scene()
    wood = mat("BarnWood", (0.58, 0.25, 0.18), rough=0.9)
    roof = mat("Roof", (0.29, 0.17, 0.12), rough=0.85)
    trim = mat("Trim", (0.85, 0.79, 0.66), rough=0.9)

    cub("Barn_Walls", 1, (0, 0, 1.6), wood, scale=(3.7, 2.7, 1.6))
    for sign in (1, -1):
        cub(f"Barn_Roof_{sign}", 1, (0, 1.9 * sign, 3.85), roof,
            scale=(4.0, 2.0, 0.09), rot=(radians(24 * sign), 0, 0))
    cub("Barn_Door", 1, (0, 0, 1.38), mat("Door", (0.36, 0.19, 0.14)), scale=(1.1, 1.1, 0.05))
    export("barn")


# ---------------------------------------------------------------- export
def export(name):
    bpy.ops.object.select_all(action="SELECT")
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB")
    print(f"[capriguard] exported {path}")


def main():
    if args.use_scene:
        mapping = {"Goat": "goat", "Owner": "owner", "Cloud": "cloud", "Barn": "barn"}
        for coll_name, file_name in mapping.items():
            coll = bpy.data.collections.get(coll_name)
            if not coll:
                print(f"[capriguard] no collection '{coll_name}', skipping {file_name}.glb")
                continue
            bpy.ops.object.select_all(action="DESELECT")
            for ob in coll.all_objects:
                ob.select_set(True)
            path = os.path.join(OUT, f"{file_name}.glb")
            bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB")
            print(f"[capriguard] exported {path}")
        return
    build_goat()
    build_owner()
    build_cloud()
    build_barn()


main()
