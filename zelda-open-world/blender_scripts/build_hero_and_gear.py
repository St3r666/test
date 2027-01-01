import sys
import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(__file__))
from common import (
    reset_scene,
    make_pbr_mat,
    add_mesh_object,
    create_empty,
    assign_vertex_colors,
    export_glb,
)


def make_tapered_limb(r_top, r_bot, length, segs=14, rings=6):
    bm = bmesh.new()
    ring_verts = []
    for i in range(rings + 1):
        t = i / rings
        z = -t * length
        # subtle organic muscle bulge
        bulge = 1.0 + 0.12 * math.sin(t * math.pi)
        r = (r_top * (1.0 - t) + r_bot * t) * bulge
        row = []
        for s in range(segs):
            a = 2.0 * math.pi * s / segs
            row.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
        ring_verts.append(row)
    for i in range(rings):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((ring_verts[i][s], ring_verts[i][ns], ring_verts[i + 1][ns], ring_verts[i + 1][s]))
    bm.faces.new(ring_verts[0][::-1])
    bm.faces.new(ring_verts[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def make_torso_bm():
    bm = bmesh.new()
    # Sculpted Heroic Champion's Tunic torso from pelvis (0) to shoulders (0.56)
    profile = [
        (0.00, 0.17, 0.125),  # tunic skirt flare bottom
        (0.10, 0.15, 0.112),  # hip / belt line
        (0.22, 0.135, 0.102), # waist
        (0.36, 0.165, 0.118), # ribcage
        (0.49, 0.195, 0.122), # broad shoulders
        (0.56, 0.11, 0.088),  # collar
    ]
    segs = 20
    rings = []
    for z, rx, ry in profile:
        row = []
        for s in range(segs):
            a = 2.0 * math.pi * s / segs
            # slight chest sculpt facing -Y
            front_boost = 1.08 if math.sin(a) < 0 and 0.3 < z < 0.5 else 1.0
            row.append(bm.verts.new((math.cos(a) * rx, math.sin(a) * ry * front_boost, z)))
        rings.append(row)
    for i in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def build_hero():
    reset_scene()
    mat_tunic = make_pbr_mat("ChampionTunic", (0.11, 0.53, 0.72, 1.0), roughness=0.72)
    mat_tunic_trim = make_pbr_mat("TunicGoldTrim", (0.86, 0.76, 0.44, 1.0), roughness=0.45, metallic=0.25)
    mat_undershirt = make_pbr_mat("CreamUndershirt", (0.86, 0.82, 0.71, 1.0), roughness=0.8)
    mat_leather = make_pbr_mat("AdventurerLeather", (0.31, 0.19, 0.11, 1.0), roughness=0.62)
    mat_boots = make_pbr_mat("DarkLeatherBoots", (0.22, 0.14, 0.08, 1.0), roughness=0.58)
    mat_pants = make_pbr_mat("HylianTrousers", (0.72, 0.65, 0.52, 1.0), roughness=0.78)
    mat_skin = make_pbr_mat("HeroSkin", (0.93, 0.76, 0.63, 1.0), roughness=0.55)
    mat_hair = make_pbr_mat("HeroBlondHair", (0.83, 0.66, 0.28, 1.0), roughness=0.58)
    mat_eye = make_pbr_mat("HeroBlueEye", (0.16, 0.48, 0.78, 1.0), roughness=0.2)
    mat_gold = make_pbr_mat("BuckleGold", (0.92, 0.74, 0.26, 1.0), roughness=0.28, metallic=0.85)
    mat_cape = make_pbr_mat("TravelerScarf", (0.16, 0.36, 0.24, 1.0), roughness=0.8, double_sided=True)
    mat_slate = make_pbr_mat("SheikahSlate", (0.18, 0.20, 0.24, 1.0), roughness=0.35, metallic=0.4)
    mat_slate_glow = make_pbr_mat(
        "SheikahSlateGlow", (0.15, 0.90, 1.0, 1.0), roughness=0.2,
        emission_color=(0.15, 0.90, 1.0, 1.0), emission_strength=3.0
    )

    root = create_empty("HeroRoot", (0, 0, 0))
    pelvis = create_empty("Pelvis", (0, 0, 0.92), parent=root)

    # Torso & Champion's Tunic
    torso_pivot = create_empty("Torso", (0, 0, 0.0), parent=pelvis)
    bm_torso = make_torso_bm()
    add_mesh_object("TunicMesh", bm_torso, mat_tunic, (0, 0, -0.05), parent=torso_pivot)

    # Flowing tunic hem skirt
    bm_hem = bmesh.new()
    bmesh.ops.create_cone(bm_hem, cap_ends=False, cap_tris=False, segments=20, radius1=0.22, radius2=0.165, depth=0.24)
    add_mesh_object("TunicHem", bm_hem, mat_tunic, (0, 0, -0.14), parent=torso_pivot)

    # Tunic gold hem trim ring
    bm_trim = bmesh.new()
    bmesh.ops.create_cone(bm_trim, cap_ends=False, cap_tris=False, segments=20, radius1=0.224, radius2=0.214, depth=0.032)
    add_mesh_object("TunicTrim", bm_trim, mat_tunic_trim, (0, 0, -0.25), parent=torso_pivot)

    # Cream inner collar V-neck
    bm_col = bmesh.new()
    bmesh.ops.create_cone(bm_col, cap_ends=True, cap_tris=False, segments=16, radius1=0.118, radius2=0.095, depth=0.08)
    add_mesh_object("InnerCollar", bm_col, mat_undershirt, (0, 0, 0.50), parent=torso_pivot)

    # Leather belt & gold buckle
    bm_belt = bmesh.new()
    bmesh.ops.create_cone(bm_belt, cap_ends=True, cap_tris=False, segments=20, radius1=0.156, radius2=0.152, depth=0.06)
    add_mesh_object("Belt", bm_belt, mat_leather, (0, 0, 0.05), parent=torso_pivot)

    bm_buckle = bmesh.new()
    bmesh.ops.create_cube(bm_buckle, size=1.0)
    bmesh.ops.scale(bm_buckle, vec=(0.068, 0.03, 0.052), verts=bm_buckle.verts)
    add_mesh_object("BeltBuckle", bm_buckle, mat_gold, (0, -0.148, 0.05), parent=torso_pivot)

    # Sheikah Slate on right hip
    bm_slate = bmesh.new()
    bmesh.ops.create_cube(bm_slate, size=1.0)
    bmesh.ops.scale(bm_slate, vec=(0.035, 0.11, 0.15), verts=bm_slate.verts)
    add_mesh_object("SheikahSlate", bm_slate, mat_slate, (0.175, -0.02, -0.01), (0.0, 0.15, 0.0), parent=torso_pivot)
    bm_sglow = bmesh.new()
    bmesh.ops.create_uvsphere(bm_sglow, u_segments=10, v_segments=6, radius=0.022)
    add_mesh_object("SheikahSlateEye", bm_sglow, mat_slate_glow, (0.192, -0.02, -0.01), parent=torso_pivot)

    # Diagonal baldric leather chest strap
    bm_strap = bmesh.new()
    bmesh.ops.create_cube(bm_strap, size=1.0)
    bmesh.ops.scale(bm_strap, vec=(0.055, 0.255, 0.56), verts=bm_strap.verts)
    add_mesh_object("ChestStrap", bm_strap, mat_leather, (0.0, 0.0, 0.26), (0.0, 0.52, 0.0), parent=torso_pivot)

    # Flowing adventurer shoulder hood/scarf at back
    cape_pivot = create_empty("Cape", (0, 0.12, 0.46), parent=torso_pivot)
    bm_cape = bmesh.new()
    rows = 5
    cols = 6
    verts_grid = []
    for r in range(rows):
        t = r / (rows - 1)
        w = 0.17 + 0.12 * t
        z = -0.52 * t
        y = 0.03 + 0.11 * (t ** 1.4)
        row = []
        for c in range(cols):
            u = (c / (cols - 1)) * 2.0 - 1.0
            row.append(bm_cape.verts.new((u * w, y + 0.02 * (u * u), z)))
        verts_grid.append(row)
    for r in range(rows - 1):
        for c in range(cols - 1):
            bm_cape.faces.new((verts_grid[r][c], verts_grid[r][c + 1], verts_grid[r + 1][c + 1], verts_grid[r + 1][c]))
    bmesh.ops.recalc_face_normals(bm_cape, faces=bm_cape.faces)
    add_mesh_object("CapeMesh", bm_cape, mat_cape, (0, 0, 0), parent=cape_pivot)

    # Back quiver
    bm_quiver = bmesh.new()
    bmesh.ops.create_cone(bm_quiver, cap_ends=True, cap_tris=False, segments=12, radius1=0.045, radius2=0.058, depth=0.42)
    add_mesh_object("Quiver", bm_quiver, mat_leather, (-0.11, 0.155, 0.24), (0.08, -0.35, 0.0), parent=torso_pivot)

    # Back sword/shield mounts
    create_empty("BackSwordMount", (0.04, 0.16, 0.28), parent=torso_pivot)
    create_empty("BackShieldMount", (-0.02, 0.18, 0.26), parent=torso_pivot)
    create_empty("GliderMount", (0.0, 0.0, 0.78), parent=torso_pivot)

    # Head
    head_pivot = create_empty("Head", (0, 0, 0.56), parent=torso_pivot)
    bm_neck = make_tapered_limb(0.058, 0.062, 0.09, segs=12, rings=2)
    add_mesh_object("Neck", bm_neck, mat_skin, (0, 0, 0.06), parent=head_pivot)

    bm_head = bmesh.new()
    bmesh.ops.create_uvsphere(bm_head, u_segments=20, v_segments=14, radius=0.125)
    bmesh.ops.scale(bm_head, vec=(0.94, 1.0, 1.08), verts=bm_head.verts)
    add_mesh_object("HeadMesh", bm_head, mat_skin, (0, -0.005, 0.155), parent=head_pivot)

    # Eyes (facing -Y)
    for side in (-1, 1):
        bm_e = bmesh.new()
        bmesh.ops.create_uvsphere(bm_e, u_segments=10, v_segments=8, radius=0.017)
        bmesh.ops.scale(bm_e, vec=(1.0, 0.6, 1.15), verts=bm_e.verts)
        add_mesh_object(f"Eye_{side}", bm_e, mat_eye, (side * 0.044, -0.114, 0.155), parent=head_pivot)

    # Pointed Hylian ears
    for side in (-1, 1):
        bm_ear = bmesh.new()
        bmesh.ops.create_cone(bm_ear, cap_ends=True, cap_tris=False, segments=8, radius1=0.025, radius2=0.004, depth=0.09)
        add_mesh_object(
            f"HylianEar_{side}", bm_ear, mat_skin,
            (side * 0.125, 0.015, 0.155),
            (0.15, side * 1.18, side * 0.35),
            parent=head_pivot,
        )

    # Sculpted Hero Hair (crown + sweeping sideburns + bangs + ponytail)
    bm_hair_cap = bmesh.new()
    bmesh.ops.create_uvsphere(bm_hair_cap, u_segments=18, v_segments=12, radius=0.136)
    bmesh.ops.scale(bm_hair_cap, vec=(0.98, 1.05, 1.04), verts=bm_hair_cap.verts)
    add_mesh_object("HairCrown", bm_hair_cap, mat_hair, (0, 0.018, 0.175), parent=head_pivot)

    # Sweeping blond bangs & side locks
    locks = [
        (0.0, -0.10, 0.23, (0.75, 0.0, 0.0), 0.055, 0.13),
        (-0.065, -0.09, 0.21, (0.45, -0.35, 0.15), 0.046, 0.16),
        (0.065, -0.09, 0.21, (0.45, 0.35, -0.15), 0.046, 0.16),
        (-0.105, -0.04, 0.16, (0.15, -0.25, 0.1), 0.042, 0.17),
        (0.105, -0.04, 0.16, (0.15, 0.25, -0.1), 0.042, 0.17),
        (0.0, 0.135, 0.11, (-0.55, 0.0, 0.0), 0.052, 0.20),  # back ponytail
    ]
    for idx, (lx, ly, lz, rot, r, d) in enumerate(locks):
        bm_l = bmesh.new()
        bmesh.ops.create_cone(bm_l, cap_ends=True, cap_tris=False, segments=10, radius1=r, radius2=0.008, depth=d)
        add_mesh_object(f"HairLock_{idx}", bm_l, mat_hair, (lx, ly, lz), rot, parent=head_pivot)

    # Arms (Left & Right)
    for side, name in ((-1, "ArmL"), (1, "ArmR")):
        arm_pivot = create_empty(name, (side * 0.215, 0.0, 0.48), parent=torso_pivot)
        # Shoulder sleeve
        bm_sh = bmesh.new()
        bmesh.ops.create_uvsphere(bm_sh, u_segments=12, v_segments=10, radius=0.072)
        add_mesh_object(f"{name}_Shoulder", bm_sh, mat_tunic, (0, 0, -0.01), parent=arm_pivot)
        # Upper sleeve
        bm_ua = make_tapered_limb(0.058, 0.048, 0.26, segs=12, rings=4)
        add_mesh_object(f"{name}_Upper", bm_ua, mat_tunic, (0, 0, -0.02), parent=arm_pivot)
        # Forearm leather bracer
        bm_fa = make_tapered_limb(0.050, 0.040, 0.24, segs=12, rings=4)
        add_mesh_object(f"{name}_Bracer", bm_fa, mat_leather, (0, 0, -0.27), parent=arm_pivot)
        # Hand
        bm_hand = bmesh.new()
        bmesh.ops.create_uvsphere(bm_hand, u_segments=10, v_segments=8, radius=0.040)
        bmesh.ops.scale(bm_hand, vec=(0.85, 1.0, 1.15), verts=bm_hand.verts)
        add_mesh_object(f"{name}_Hand", bm_hand, mat_skin, (0, 0, -0.53), parent=arm_pivot)

        if side == 1:
            create_empty("HandRightMount", (0, -0.04, -0.53), parent=arm_pivot)
        else:
            create_empty("HandLeftMount", (0, -0.04, -0.50), parent=arm_pivot)

    # Legs (Left & Right)
    for side, name in ((-1, "LegL"), (1, "LegR")):
        leg_pivot = create_empty(name, (side * 0.105, 0.0, -0.04), parent=pelvis)
        # Thigh / Trousers
        bm_th = make_tapered_limb(0.082, 0.062, 0.44, segs=14, rings=5)
        add_mesh_object(f"{name}_Thigh", bm_th, mat_pants, (0, 0, 0), parent=leg_pivot)
        # Boot cuff
        bm_cuff = bmesh.new()
        bmesh.ops.create_cone(bm_cuff, cap_ends=True, cap_tris=False, segments=14, radius1=0.068, radius2=0.075, depth=0.07)
        add_mesh_object(f"{name}_BootCuff", bm_cuff, mat_leather, (0, 0, -0.44), parent=leg_pivot)
        # Boot shaft
        bm_boot = make_tapered_limb(0.064, 0.052, 0.36, segs=14, rings=4)
        add_mesh_object(f"{name}_Boot", bm_boot, mat_boots, (0, 0, -0.45), parent=leg_pivot)
        # Boot foot
        bm_foot = bmesh.new()
        bmesh.ops.create_cube(bm_foot, size=1.0)
        bmesh.ops.scale(bm_foot, vec=(0.098, 0.21, 0.08), verts=bm_foot.verts)
        bmesh.ops.bevel(bm_foot, geom=list(bm_foot.edges), offset=0.024, segments=2, affect='EDGES', clamp_overlap=True)
        add_mesh_object(f"{name}_Foot", bm_foot, mat_boots, (0, -0.045, -0.84), parent=leg_pivot)

    export_glb("hero.glb")


def build_master_sword():
    reset_scene()
    mat_blade = make_pbr_mat("MasterBladeSteel", (0.86, 0.90, 0.96, 1.0), roughness=0.16, metallic=0.92)
    mat_blade_glow = make_pbr_mat(
        "BladeRuneEdge", (0.28, 0.85, 1.0, 1.0), roughness=0.2,
        emission_color=(0.25, 0.85, 1.0, 1.0), emission_strength=1.4
    )
    mat_guard = make_pbr_mat("RoyalWingGuard", (0.16, 0.26, 0.62, 1.0), roughness=0.32, metallic=0.72)
    mat_gold = make_pbr_mat("HiltGold", (0.94, 0.76, 0.24, 1.0), roughness=0.25, metallic=0.90)
    mat_grip = make_pbr_mat("GreenGripWrap", (0.12, 0.34, 0.24, 1.0), roughness=0.72)

    root = create_empty("MasterSwordRoot", (0, 0, 0))
    # Origin at grip center, blade extending along +Z (which becomes +Y in glTF)
    bm_grip = bmesh.new()
    bmesh.ops.create_cone(bm_grip, cap_ends=True, cap_tris=False, segments=12, radius1=0.020, radius2=0.022, depth=0.24)
    add_mesh_object("Grip", bm_grip, mat_grip, (0, 0, 0.0), parent=root)

    # Pommel
    bm_pom = bmesh.new()
    bmesh.ops.create_uvsphere(bm_pom, u_segments=12, v_segments=8, radius=0.032)
    bmesh.ops.scale(bm_pom, vec=(1.1, 0.85, 1.3), verts=bm_pom.verts)
    add_mesh_object("Pommel", bm_pom, mat_guard, (0, 0, -0.14), parent=root)

    # Winged crossguard
    bm_gcenter = bmesh.new()
    bmesh.ops.create_cube(bm_gcenter, size=1.0)
    bmesh.ops.scale(bm_gcenter, vec=(0.14, 0.055, 0.075), verts=bm_gcenter.verts)
    bmesh.ops.bevel(bm_gcenter, geom=list(bm_gcenter.edges), offset=0.012, segments=2, affect='EDGES', clamp_overlap=True)
    add_mesh_object("GuardCenter", bm_gcenter, mat_guard, (0, 0, 0.14), parent=root)

    for side in (-1, 1):
        bm_wing = bmesh.new()
        bmesh.ops.create_cone(bm_wing, cap_ends=True, cap_tris=False, segments=6, radius1=0.036, radius2=0.010, depth=0.19)
        add_mesh_object(f"GuardWing_{side}", bm_wing, mat_guard, (side * 0.13, 0, 0.19), (0, side * 1.05, 0), parent=root)

    # Golden jewel crest
    bm_gem = bmesh.new()
    bmesh.ops.create_icosphere(bm_gem, subdivisions=1, radius=0.026)
    bmesh.ops.scale(bm_gem, vec=(1.0, 0.55, 1.3), verts=bm_gem.verts)
    add_mesh_object("GuardGem", bm_gem, mat_gold, (0, 0, 0.145), parent=root)

    # Faceted double-edged diamond cross-section blade
    bm_blade = bmesh.new()
    sections = [
        (0.17, 0.044, 0.016),
        (0.26, 0.052, 0.018),  # flared ricasso
        (0.32, 0.040, 0.015),
        (0.95, 0.032, 0.012),
        (1.16, 0.002, 0.002),  # sharp point
    ]
    rings = []
    for z, wx, wy in sections:
        rings.append([
            bm_blade.verts.new((-wx, 0, z)),
            bm_blade.verts.new((0, -wy, z)),
            bm_blade.verts.new((wx, 0, z)),
            bm_blade.verts.new((0, wy, z)),
        ])
    for i in range(len(rings) - 1):
        for s in range(4):
            ns = (s + 1) % 4
            bm_blade.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))
    bm_blade.faces.new(rings[0][::-1])
    bm_blade.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm_blade, faces=bm_blade.faces)
    add_mesh_object("Blade", bm_blade, mat_blade, (0, 0, 0), smooth=False, parent=root)

    # Glowing central fuller accent
    bm_rune = bmesh.new()
    bmesh.ops.create_cube(bm_rune, size=1.0)
    bmesh.ops.scale(bm_rune, vec=(0.010, 0.026, 0.56), verts=bm_rune.verts)
    add_mesh_object("BladeFullerGlow", bm_rune, mat_blade_glow, (0, 0, 0.60), parent=root)

    export_glb("master_sword.glb")


def build_hylian_shield():
    reset_scene()
    mat_steel = make_pbr_mat("ShieldSteelRim", (0.76, 0.80, 0.85, 1.0), roughness=0.28, metallic=0.88)
    mat_blue = make_pbr_mat("ShieldCobalt", (0.11, 0.24, 0.58, 1.0), roughness=0.40, metallic=0.35)
    mat_gold = make_pbr_mat("ShieldGold", (0.94, 0.76, 0.24, 1.0), roughness=0.26, metallic=0.88)
    mat_crimson = make_pbr_mat("ShieldCrimson", (0.74, 0.14, 0.16, 1.0), roughness=0.38, metallic=0.2)

    root = create_empty("HylianShieldRoot", (0, 0, 0))

    # Kite shield shape extruded along Y
    pts = [
        (0.0, 0.36),
        (0.24, 0.30),
        (0.26, 0.08),
        (0.18, -0.18),
        (0.0, -0.38),
        (-0.18, -0.18),
        (-0.26, 0.08),
        (-0.24, 0.30),
    ]
    bm_rim = bmesh.new()
    front_v = [bm_rim.verts.new((x, -0.028 - 0.04 * (1.0 - min(1.0, x * x * 12)), z)) for x, z in pts]
    back_v = [bm_rim.verts.new((x, 0.028, z)) for x, z in pts]
    bm_rim.faces.new(front_v)
    bm_rim.faces.new(back_v[::-1])
    for i in range(len(pts)):
        ni = (i + 1) % len(pts)
        bm_rim.faces.new((front_v[i], back_v[i], back_v[ni], front_v[ni]))
    bmesh.ops.recalc_face_normals(bm_rim, faces=bm_rim.faces)
    add_mesh_object("ShieldRim", bm_rim, mat_steel, (0, 0, 0), smooth=False, parent=root)

    # Inner cobalt field
    bm_in = bmesh.new()
    f2 = [bm_in.verts.new((x * 0.84, -0.036 - 0.04 * (1.0 - min(1.0, x * x * 12)), z * 0.84)) for x, z in pts]
    b2 = [bm_in.verts.new((x * 0.84, 0.0, z * 0.84)) for x, z in pts]
    bm_in.faces.new(f2)
    bm_in.faces.new(b2[::-1])
    for i in range(len(pts)):
        ni = (i + 1) % len(pts)
        bm_in.faces.new((f2[i], b2[i], b2[ni], f2[ni]))
    bmesh.ops.recalc_face_normals(bm_in, faces=bm_in.faces)
    add_mesh_object("ShieldBody", bm_in, mat_blue, (0, 0, 0), smooth=False, parent=root)

    # Golden Triforce-inspired three triangles
    tri_pos = [(0.0, 0.165), (-0.052, 0.085), (0.052, 0.085)]
    for idx, (tx, tz) in enumerate(tri_pos):
        bm_t = bmesh.new()
        bmesh.ops.create_cone(bm_t, cap_ends=True, cap_tris=False, segments=3, radius1=0.044, radius2=0.044, depth=0.022)
        add_mesh_object(f"CrestTri_{idx}", bm_t, mat_gold, (tx, -0.072, tz), (math.pi / 2, 0, 0), smooth=False, parent=root)

    # Crimson avian emblem below
    bm_bird = bmesh.new()
    bmesh.ops.create_cube(bm_bird, size=1.0)
    bmesh.ops.scale(bm_bird, vec=(0.24, 0.024, 0.065), verts=bm_bird.verts)
    add_mesh_object("CrimsonWings", bm_bird, mat_crimson, (0, -0.068, -0.06), parent=root)

    bm_tail = bmesh.new()
    bmesh.ops.create_cone(bm_tail, cap_ends=True, cap_tris=False, segments=4, radius1=0.065, radius2=0.012, depth=0.14)
    add_mesh_object("CrimsonTail", bm_tail, mat_crimson, (0, -0.068, -0.16), (math.pi, 0, 0), parent=root)

    export_glb("hylian_shield.glb")


def build_paraglider():
    reset_scene()
    mat_wood = make_pbr_mat("GliderWood", (0.34, 0.21, 0.11, 1.0), roughness=0.68)
    mat_cloth = make_pbr_mat("GliderCloth", (0.90, 0.85, 0.72, 1.0), roughness=0.82, double_sided=True)
    mat_gold = make_pbr_mat("GliderCrest", (0.85, 0.66, 0.24, 1.0), roughness=0.45, metallic=0.35, double_sided=True)

    root = create_empty("ParagliderRoot", (0, 0, 0))

    # Wooden crossbar handle at Z=0
    bm_bar = bmesh.new()
    bmesh.ops.create_cone(bm_bar, cap_ends=True, cap_tris=False, segments=10, radius1=0.022, radius2=0.022, depth=0.82)
    add_mesh_object("HandleBar", bm_bar, mat_wood, (0, 0, 0), (0, math.pi / 2, 0), parent=root)

    # Vertical struts up to canopy
    for side in (-1, 1):
        bm_st = bmesh.new()
        bmesh.ops.create_cone(bm_st, cap_ends=True, cap_tris=False, segments=8, radius1=0.018, radius2=0.016, depth=0.42)
        add_mesh_object(f"Strut_{side}", bm_st, mat_wood, (side * 0.28, 0.0, 0.19), (0, side * 0.25, 0), parent=root)

    # Swept curved wooden wing spars
    for side in (-1, 1):
        bm_sp = bmesh.new()
        bmesh.ops.create_cone(bm_sp, cap_ends=True, cap_tris=False, segments=8, radius1=0.024, radius2=0.014, depth=1.35)
        add_mesh_object(f"WingSpar_{side}", bm_sp, mat_wood, (side * 0.62, 0.08, 0.36), (0.08, side * 1.44, -side * 0.22), parent=root)

    # Sculpted arched cloth sail canopy
    bm_sail = bmesh.new()
    u_steps = 12
    v_steps = 6
    grid = []
    for iv in range(v_steps):
        v = iv / (v_steps - 1)  # 0 front (-Y) to 1 back (+Y)
        row = []
        for iu in range(u_steps):
            u = (iu / (u_steps - 1)) * 2.0 - 1.0  # -1 left to +1 right
            x = u * 1.32
            sweep = abs(u) * 0.34
            chord = 0.88 - 0.32 * abs(u)
            y = -0.36 + sweep + v * chord
            arch = 0.38 + 0.18 * (1.0 - u * u) - 0.07 * ((v - 0.35) ** 2)
            row.append(bm_sail.verts.new((x, y, arch)))
        grid.append(row)
    for iv in range(v_steps - 1):
        for iu in range(u_steps - 1):
            bm_sail.faces.new((grid[iv][iu], grid[iv][iu + 1], grid[iv + 1][iu + 1], grid[iv + 1][iu]))
    bmesh.ops.recalc_face_normals(bm_sail, faces=bm_sail.faces)
    add_mesh_object("GliderCanopy", bm_sail, mat_cloth, (0, 0, 0), parent=root)

    # Golden bird emblem band across canopy
    bm_emb = bmesh.new()
    bmesh.ops.create_cube(bm_emb, size=1.0)
    bmesh.ops.scale(bm_emb, vec=(0.72, 0.16, 0.014), verts=bm_emb.verts)
    add_mesh_object("CanopyCrest", bm_emb, mat_gold, (0, 0.04, 0.56), parent=root)

    export_glb("paraglider.glb")


def build_traveler_bow():
    reset_scene()
    mat_wood = make_pbr_mat("BowWood", (0.40, 0.25, 0.13, 1.0), roughness=0.60)
    mat_horn = make_pbr_mat("BowHornTip", (0.86, 0.81, 0.68, 1.0), roughness=0.40)
    mat_string = make_pbr_mat("BowString", (0.90, 0.88, 0.82, 1.0), roughness=0.80)

    root = create_empty("TravelerBowRoot", (0, 0, 0))
    bm_bow = bmesh.new()
    steps = 18
    rings = []
    segs = 8
    for i in range(steps + 1):
        t = (i / steps) * 2.0 - 1.0  # -1 to +1
        z = t * 0.62
        # Recurve profile
        y = -0.22 * (1.0 - t * t) + 0.06 * (t ** 4)
        r = 0.020 * (1.0 - 0.55 * abs(t))
        row = []
        for s in range(segs):
            a = 2.0 * math.pi * s / segs
            row.append(bm_bow.verts.new((math.cos(a) * r * 0.8, y + math.sin(a) * r, z)))
        rings.append(row)
    for i in range(steps):
        for s in range(segs):
            ns = (s + 1) % segs
            bm_bow.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))
    bm_bow.faces.new(rings[0][::-1])
    bm_bow.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm_bow, faces=bm_bow.faces)
    add_mesh_object("BowLimbs", bm_bow, mat_wood, (0, 0, 0), parent=root)

    # Bowstring
    bm_str = bmesh.new()
    bmesh.ops.create_cone(bm_str, cap_ends=True, cap_tris=False, segments=6, radius1=0.003, radius2=0.003, depth=1.24)
    add_mesh_object("BowString", bm_str, mat_string, (0, 0.06, 0), parent=root)

    for s in (-1, 1):
        bm_tip = bmesh.new()
        bmesh.ops.create_cone(bm_tip, cap_ends=True, cap_tris=False, segments=8, radius1=0.012, radius2=0.004, depth=0.08)
        add_mesh_object(f"HornTip_{s}", bm_tip, mat_horn, (0, 0.06, s * 0.63), (s * 0.3, 0, 0), parent=root)

    export_glb("traveler_bow.glb")


if __name__ == "__main__":
    build_hero()
    build_master_sword()
    build_hylian_shield()
    build_paraglider()
    build_traveler_bow()
