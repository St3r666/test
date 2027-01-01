import sys
import os
import math
import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from common import (
    reset_scene,
    make_pbr_mat,
    add_mesh_object,
    create_empty,
    make_beveled_box_bm,
    weather_bmesh,
    paint_stone_with_moss,
    export_glb,
)


def build_guardian_ruin():
    reset_scene()
    mat_shell = make_pbr_mat("GuardianStoneShell", (1, 1, 1, 1), roughness=0.78, metallic=0.15, use_vertex_color=True)
    mat_bronze = make_pbr_mat("GuardianBronze", (0.42, 0.34, 0.22, 1.0), roughness=0.52, metallic=0.65)
    mat_eye = make_pbr_mat(
        "GuardianDimEye", (0.22, 0.78, 1.0, 1.0), roughness=0.18,
        emission_color=(0.18, 0.72, 1.0, 1.0), emission_strength=1.8
    )

    root = create_empty("GuardianRuinRoot", (0, 0, 0))

    # Tiered ancient pottery-like mechanical shell tilted into the meadow grass
    body_pivot = create_empty("GuardianBody", (0, 0, 0.85), parent=root)
    body_pivot.rotation_euler = (0.24, -0.18, 0.4)

    tiers = [
        (0.0, 1.95, 1.70, 0.75),
        (0.70, 1.68, 1.35, 0.72),
        (1.36, 1.32, 0.92, 0.65),
        (1.92, 0.88, 0.56, 0.52),
    ]
    for idx, (z, r1, r2, h) in enumerate(tiers):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16, radius1=r1, radius2=r2, depth=h)
        weather_bmesh(bm, amplitude=0.04, scale=1.1, seed=idx + 1)
        o = add_mesh_object(f"ShellTier_{idx}", bm, mat_shell, (0, 0, z), smooth=False, parent=body_pivot)
        paint_stone_with_moss(
            o,
            base_rgb=(0.36, 0.34, 0.31),
            dark_rgb=(0.18, 0.17, 0.16),
            moss_rgb=(0.22, 0.40, 0.16),
            moss_strength=0.9,
            seed=idx + 3,
        )

    # Domed rotating head turret & recessed laser eye
    bm_head = bmesh.new()
    bmesh.ops.create_uvsphere(bm_head, u_segments=16, v_segments=10, radius=0.82)
    bmesh.ops.scale(bm_head, vec=(1.0, 1.0, 0.72), verts=bm_head.verts)
    oh = add_mesh_object("GuardianHead", bm_head, mat_shell, (0, 0, 2.35), parent=body_pivot)
    paint_stone_with_moss(oh, base_rgb=(0.34, 0.33, 0.31), dark_rgb=(0.17, 0.17, 0.17), moss_strength=0.75, seed=10)

    bm_eye = bmesh.new()
    bmesh.ops.create_uvsphere(bm_eye, u_segments=12, v_segments=8, radius=0.26)
    add_mesh_object("GuardianEye", bm_eye, mat_eye, (0, -0.74, 2.32), parent=body_pivot)

    # 5 splayed articulated mechanical legs resting on the meadow
    for i in range(5):
        ang = 2.0 * math.pi * i / 5.0 + 0.2
        segs = 5 if i != 2 else 3  # One snapped shorter leg
        for s in range(segs):
            dist = 1.65 + s * 0.72
            z = max(0.18, 0.95 - s * 0.22 + 0.16 * math.sin(s * 1.1))
            bm_seg = bmesh.new()
            bmesh.ops.create_cone(bm_seg, cap_ends=True, cap_tris=False, segments=8, radius1=0.24 - s * 0.025, radius2=0.20 - s * 0.025, depth=0.68)
            add_mesh_object(
                f"Leg_{i}_{s}", bm_seg, mat_bronze,
                (math.cos(ang) * dist, math.sin(ang) * dist, z),
                (0, 1.35 + s * 0.08, ang),
                parent=root,
            )

    export_glb("guardian_ruin.glb")


def build_cooking_pot():
    reset_scene()
    mat_stone = make_pbr_mat("HearthStone", (1, 1, 1, 1), roughness=0.88, use_vertex_color=True)
    mat_wood = make_pbr_mat("Firewood", (0.28, 0.16, 0.09, 1.0), roughness=0.85)
    mat_iron = make_pbr_mat("CastIronPot", (0.14, 0.14, 0.16, 1.0), roughness=0.45, metallic=0.78)
    mat_embers = make_pbr_mat(
        "CampfireEmbers", (1.0, 0.48, 0.10, 1.0), roughness=0.3,
        emission_color=(1.0, 0.42, 0.08, 1.0), emission_strength=4.5
    )
    mat_stew = make_pbr_mat("SimmeringStew", (0.86, 0.46, 0.16, 1.0), roughness=0.25)

    root = create_empty("CookingPotRoot", (0, 0, 0))

    # Stone hearth ring
    for i in range(10):
        a = 2.0 * math.pi * i / 10.0
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.24)
        bmesh.ops.scale(bm, vec=(1.2, 0.9, 0.7), verts=bm.verts)
        o = add_mesh_object(f"HearthRock_{i}", bm, mat_stone, (math.cos(a) * 0.85, math.sin(a) * 0.85, 0.14), (0, 0, a), smooth=False, parent=root)
        paint_stone_with_moss(o, moss_strength=0.3, seed=i + 1)

    # Crossed logs & glowing embers
    for i in range(5):
        a = i * 1.25
        bm_l = bmesh.new()
        bmesh.ops.create_cone(bm_l, cap_ends=True, cap_tris=False, segments=7, radius1=0.08, radius2=0.07, depth=0.95)
        add_mesh_object(f"Log_{i}", bm_l, mat_wood, (math.cos(a) * 0.16, math.sin(a) * 0.16, 0.14), (1.35, 0, a), parent=root)

    bm_em = bmesh.new()
    bmesh.ops.create_icosphere(bm_em, subdivisions=2, radius=0.32)
    bmesh.ops.scale(bm_em, vec=(1.1, 1.1, 0.55), verts=bm_em.verts)
    add_mesh_object("EmberBed", bm_em, mat_embers, (0, 0, 0.16), parent=root)

    # Cast iron cooking pot & wooden tripod
    bm_pot = bmesh.new()
    bmesh.ops.create_uvsphere(bm_pot, u_segments=16, v_segments=10, radius=0.52)
    for v in bm_pot.verts:
        if v.co.z > 0.24:
            v.co.z = 0.24
    add_mesh_object("IronPot", bm_pot, mat_iron, (0, 0, 0.74), parent=root)

    bm_stew = bmesh.new()
    bmesh.ops.create_cone(bm_stew, cap_ends=True, cap_tris=False, segments=14, radius1=0.44, radius2=0.44, depth=0.04)
    add_mesh_object("StewSurface", bm_stew, mat_stew, (0, 0, 0.96), parent=root)

    for i in range(3):
        a = 2.0 * math.pi * i / 3.0
        bm_tr = bmesh.new()
        bmesh.ops.create_cone(bm_tr, cap_ends=True, cap_tris=False, segments=7, radius1=0.05, radius2=0.035, depth=2.1)
        add_mesh_object(f"Tripod_{i}", bm_tr, mat_wood, (math.cos(a) * 0.55, math.sin(a) * 0.55, 0.95), (0.35 * math.sin(a), -0.35 * math.cos(a), 0), parent=root)

    export_glb("cooking_pot.glb")


def build_bokoblin_watchtower():
    reset_scene()
    mat_wood = make_pbr_mat("CampTimber", (0.34, 0.22, 0.13, 1.0), roughness=0.86)
    mat_plank = make_pbr_mat("CampPlanks", (0.44, 0.30, 0.18, 1.0), roughness=0.84)
    mat_rope = make_pbr_mat("RopeBinding", (0.72, 0.62, 0.42, 1.0), roughness=0.92)
    mat_cloth = make_pbr_mat("RaiderBanner", (0.72, 0.18, 0.14, 1.0), roughness=0.85, double_sided=True)

    root = create_empty("WatchtowerRoot", (0, 0, 0))

    # 4 sturdy tilted timber corner posts
    for sx in (-1, 1):
        for sy in (-1, 1):
            bm_p = bmesh.new()
            bmesh.ops.create_cone(bm_p, cap_ends=True, cap_tris=False, segments=8, radius1=0.22, radius2=0.16, depth=6.2)
            add_mesh_object(
                f"Post_{sx}_{sy}", bm_p, mat_wood,
                (sx * 1.65, sy * 1.65, 3.0),
                (sy * 0.08, -sx * 0.08, 0),
                parent=root,
            )

    # Elevated wooden lookout deck at Z = 4.2m
    bm_deck = make_beveled_box_bm(3.8, 3.8, 0.28, bevel_width=0.03)
    add_mesh_object("LookoutDeck", bm_deck, mat_plank, (0, 0, 4.2), parent=root)

    # Railing logs around deck + rope lashings
    for side in (-1, 1):
        bm_rx = make_beveled_box_bm(3.8, 0.16, 0.16, bevel_width=0.02)
        add_mesh_object(f"RailX_{side}", bm_rx, mat_wood, (0, side * 1.8, 5.15), parent=root)
        bm_ry = make_beveled_box_bm(0.16, 3.8, 0.16, bevel_width=0.02)
        add_mesh_object(f"RailY_{side}", bm_ry, mat_wood, (side * 1.8, 0, 5.15), parent=root)

    # Ladder leaning up front (-Y)
    for side in (-1, 1):
        bm_lr = bmesh.new()
        bmesh.ops.create_cone(bm_lr, cap_ends=True, cap_tris=False, segments=6, radius1=0.06, radius2=0.05, depth=4.6)
        add_mesh_object(f"LadderRail_{side}", bm_lr, mat_wood, (side * 0.35, -2.15, 2.2), (0.16, 0, 0), parent=root)
    for r in range(8):
        bm_rg = bmesh.new()
        bmesh.ops.create_cone(bm_rg, cap_ends=True, cap_tris=False, segments=6, radius1=0.04, radius2=0.04, depth=0.78)
        add_mesh_object(f"Rung_{r}", bm_rg, mat_rope, (0, -2.45 + r * 0.09, 0.55 + r * 0.52), (0, math.pi / 2, 0), parent=root)

    # Crimson raider cloth banner hanging from deck
    bm_ban = make_beveled_box_bm(1.15, 0.05, 1.95, bevel_width=0.01)
    add_mesh_object("RaiderBanner", bm_ban, mat_cloth, (0, -1.92, 3.1), parent=root)

    export_glb("bokoblin_camp.glb")


def build_treasure_chest():
    reset_scene()
    mat_wood = make_pbr_mat("ChestDarkWood", (0.28, 0.16, 0.09, 1.0), roughness=0.68)
    mat_gold = make_pbr_mat("ChestGoldTrim", (0.90, 0.72, 0.24, 1.0), roughness=0.28, metallic=0.86)
    mat_glow = make_pbr_mat(
        "ChestLockGlow", (0.22, 0.88, 1.0, 1.0), roughness=0.2,
        emission_color=(0.22, 0.88, 1.0, 1.0), emission_strength=2.2
    )

    root = create_empty("TreasureChestRoot", (0, 0, 0))

    bm_base = make_beveled_box_bm(1.24, 0.82, 0.62, bevel_width=0.03)
    add_mesh_object("ChestBase", bm_base, mat_wood, (0, 0, 0.31), parent=root)

    # Gold corner bands
    for sx in (-0.54, 0.54):
        bm_b = make_beveled_box_bm(0.14, 0.86, 0.64, bevel_width=0.015)
        add_mesh_object(f"GoldBand_{sx}", bm_b, mat_gold, (sx, 0, 0.31), parent=root)

    # Pivoted curved lid (opens smoothly around +Y back hinge!)
    lid_pivot = create_empty("ChestLid", (0, 0.41, 0.62), parent=root)
    bm_lid = bmesh.new()
    bmesh.ops.create_cone(bm_lid, cap_ends=True, cap_tris=False, segments=12, radius1=0.41, radius2=0.41, depth=1.24)
    # Keep top half cylinder
    for v in bm_lid.verts:
        if v.co.x < 0:
            v.co.x = 0
    add_mesh_object("ChestLidMesh", bm_lid, mat_wood, (0, -0.41, 0.0), (0, math.pi / 2, 0), parent=lid_pivot)

    bm_lock = make_beveled_box_bm(0.22, 0.09, 0.24, bevel_width=0.02)
    add_mesh_object("ChestLock", bm_lock, mat_gold, (0, -0.83, -0.02), parent=lid_pivot)
    bm_gem = bmesh.new()
    bmesh.ops.create_icosphere(bm_gem, subdivisions=1, radius=0.06)
    add_mesh_object("LockGem", bm_gem, mat_glow, (0, -0.87, -0.02), parent=lid_pivot)

    export_glb("treasure_chest.glb")


def build_enemy_raider():
    reset_scene()
    mat_skin = make_pbr_mat("RaiderCrimsonSkin", (0.74, 0.25, 0.20, 1.0), roughness=0.68)
    mat_belly = make_pbr_mat("RaiderBelly", (0.86, 0.48, 0.38, 1.0), roughness=0.72)
    mat_horn = make_pbr_mat("RaiderHorn", (0.20, 0.16, 0.15, 1.0), roughness=0.48)
    mat_cloth = make_pbr_mat("RaiderLoincloth", (0.28, 0.20, 0.14, 1.0), roughness=0.88)
    mat_eye = make_pbr_mat(
        "RaiderYellowEye", (1.0, 0.85, 0.22, 1.0), roughness=0.2,
        emission_color=(1.0, 0.78, 0.12, 1.0), emission_strength=1.5
    )
    mat_club = make_pbr_mat("SpikedClub", (0.36, 0.22, 0.12, 1.0), roughness=0.82)

    root = create_empty("EnemyRaiderRoot", (0, 0, 0))
    torso = create_empty("Torso", (0, 0, 0.75), parent=root)

    # Stocky hunch-backed goblin raider torso
    bm_t = bmesh.new()
    bmesh.ops.create_uvsphere(bm_t, u_segments=14, v_segments=10, radius=0.34)
    bmesh.ops.scale(bm_t, vec=(1.05, 0.92, 1.15), verts=bm_t.verts)
    add_mesh_object("RaiderTorso", bm_t, mat_skin, (0, 0, 0.12), parent=torso)

    bm_bel = bmesh.new()
    bmesh.ops.create_uvsphere(bm_bel, u_segments=12, v_segments=8, radius=0.26)
    add_mesh_object("RaiderBelly", bm_bel, mat_belly, (0, -0.14, 0.08), parent=torso)

    bm_lc = bmesh.new()
    bmesh.ops.create_cone(bm_lc, cap_ends=True, cap_tris=False, segments=12, radius1=0.32, radius2=0.28, depth=0.24)
    add_mesh_object("Loincloth", bm_lc, mat_cloth, (0, 0, -0.18), parent=torso)

    # Head with big flopped goblin ears, snout & curved black horn
    head = create_empty("Head", (0, -0.08, 0.46), parent=torso)
    bm_h = bmesh.new()
    bmesh.ops.create_uvsphere(bm_h, u_segments=14, v_segments=10, radius=0.24)
    bmesh.ops.scale(bm_h, vec=(1.1, 1.05, 0.95), verts=bm_h.verts)
    add_mesh_object("RaiderHead", bm_h, mat_skin, (0, 0, 0.10), parent=head)

    bm_snout = bmesh.new()
    bmesh.ops.create_uvsphere(bm_snout, u_segments=10, v_segments=8, radius=0.11)
    bmesh.ops.scale(bm_snout, vec=(1.2, 0.9, 0.78), verts=bm_snout.verts)
    add_mesh_object("Snout", bm_snout, mat_belly, (0, -0.22, 0.06), parent=head)

    for side in (-1, 1):
        bm_e = bmesh.new()
        bmesh.ops.create_uvsphere(bm_e, u_segments=8, v_segments=6, radius=0.045)
        add_mesh_object(f"Eye_{side}", bm_e, mat_eye, (side * 0.10, -0.20, 0.15), parent=head)

        bm_ear = bmesh.new()
        bmesh.ops.create_cone(bm_ear, cap_ends=True, cap_tris=False, segments=8, radius1=0.075, radius2=0.015, depth=0.32)
        add_mesh_object(f"Ear_{side}", bm_ear, mat_skin, (side * 0.28, 0.02, 0.12), (0.1, side * 1.35, 0), parent=head)

    # Curved battle horn on top of head
    bm_horn = bmesh.new()
    bmesh.ops.create_cone(bm_horn, cap_ends=True, cap_tris=False, segments=8, radius1=0.065, radius2=0.012, depth=0.34)
    add_mesh_object("BattleHorn", bm_horn, mat_horn, (0, -0.02, 0.36), (-0.42, 0, 0), parent=head)

    # Arms + wooden club in right hand
    for side, name in ((-1, "ArmL"), (1, "ArmR")):
        ap = create_empty(name, (side * 0.36, 0, 0.32), parent=torso)
        bm_a = bmesh.new()
        bmesh.ops.create_cone(bm_a, cap_ends=True, cap_tris=False, segments=10, radius1=0.095, radius2=0.075, depth=0.58)
        add_mesh_object(f"{name}_Mesh", bm_a, mat_skin, (0, 0, -0.28), parent=ap)
        if side == 1:
            bm_cl = bmesh.new()
            bmesh.ops.create_cone(bm_cl, cap_ends=True, cap_tris=False, segments=8, radius1=0.045, radius2=0.115, depth=0.92)
            add_mesh_object("RaiderClub", bm_cl, mat_club, (0, -0.34, -0.52), (1.35, 0, 0), parent=ap)

    # Stocky legs
    for side, name in ((-1, "LegL"), (1, "LegR")):
        lp = create_empty(name, (side * 0.16, 0, -0.20), parent=torso)
        bm_l = bmesh.new()
        bmesh.ops.create_cone(bm_l, cap_ends=True, cap_tris=False, segments=10, radius1=0.105, radius2=0.075, depth=0.56)
        add_mesh_object(f"{name}_Mesh", bm_l, mat_skin, (0, 0, -0.27), parent=lp)

    export_glb("enemy_raider.glb")


def build_enemy_sentinel():
    reset_scene()
    mat_shell = make_pbr_mat("SentinelObsidian", (0.20, 0.22, 0.26, 1.0), roughness=0.38, metallic=0.62)
    mat_gold = make_pbr_mat("SentinelBronze", (0.68, 0.52, 0.26, 1.0), roughness=0.35, metallic=0.80)
    mat_eye = make_pbr_mat(
        "SentinelCrimsonEye", (1.0, 0.16, 0.28, 1.0), roughness=0.15,
        emission_color=(1.0, 0.14, 0.26, 1.0), emission_strength=4.5
    )

    root = create_empty("SentinelRoot", (0, 0, 0))
    body = create_empty("SentinelBody", (0, 0, 1.4), parent=root)

    bm_d = bmesh.new()
    bmesh.ops.create_uvsphere(bm_d, u_segments=16, v_segments=12, radius=0.72)
    bmesh.ops.scale(bm_d, vec=(1.0, 1.0, 0.85), verts=bm_d.verts)
    add_mesh_object("SentinelCore", bm_d, mat_shell, (0, 0, 0), parent=body)

    bm_ring = bmesh.new()
    bmesh.ops.create_cone(bm_ring, cap_ends=False, cap_tris=False, segments=12, radius1=1.08, radius2=0.92, depth=0.22)
    add_mesh_object("SentinelRing", bm_ring, mat_gold, (0, 0, -0.05), parent=body)

    bm_eye = bmesh.new()
    bmesh.ops.create_uvsphere(bm_eye, u_segments=12, v_segments=8, radius=0.26)
    add_mesh_object("SentinelEye", bm_eye, mat_eye, (0, -0.64, 0.0), parent=body)

    # 3 curved energy fins below
    for i in range(3):
        a = 2.0 * math.pi * i / 3.0
        bm_f = make_beveled_box_bm(0.16, 0.42, 0.95, bevel_width=0.03)
        add_mesh_object(f"SentinelFin_{i}", bm_f, mat_gold, (math.cos(a) * 0.72, math.sin(a) * 0.72, -0.65), (0.25 * math.sin(a), -0.25 * math.cos(a), a), parent=body)

    export_glb("enemy_sentinel.glb")


def build_korok_and_apple():
    # Whimsical Korok Pinwheel on mossy stump
    reset_scene()
    mat_wood = make_pbr_mat("StumpWood", (0.34, 0.22, 0.13, 1.0), roughness=0.86)
    mat_blade = make_pbr_mat("PinwheelLeaf", (0.42, 0.78, 0.24, 1.0), roughness=0.55, double_sided=True)
    mat_glow = make_pbr_mat(
        "KorokSpark", (0.98, 0.92, 0.45, 1.0), roughness=0.2,
        emission_color=(1.0, 0.92, 0.42, 1.0), emission_strength=2.8
    )

    root = create_empty("KorokPinwheelRoot", (0, 0, 0))
    bm_st = bmesh.new()
    bmesh.ops.create_cone(bm_st, cap_ends=True, cap_tris=False, segments=10, radius1=0.38, radius2=0.30, depth=0.65)
    add_mesh_object("Stump", bm_st, mat_wood, (0, 0, 0.32), parent=root)

    bm_pole = bmesh.new()
    bmesh.ops.create_cone(bm_pole, cap_ends=True, cap_tris=False, segments=8, radius1=0.04, radius2=0.03, depth=1.35)
    add_mesh_object("PinwheelPole", bm_pole, mat_wood, (0, 0, 1.2), parent=root)

    spinner = create_empty("PinwheelSpinner", (0, -0.06, 1.82), parent=root)
    for i in range(4):
        a = i * math.pi * 0.5
        bm_bl = make_beveled_box_bm(0.16, 0.02, 0.42, bevel_width=0.005)
        add_mesh_object(f"Blade_{i}", bm_bl, mat_blade, (math.cos(a) * 0.22, 0, math.sin(a) * 0.22), (0, a + 0.3, 0.3), parent=spinner)
    bm_c = bmesh.new()
    bmesh.ops.create_uvsphere(bm_c, u_segments=8, v_segments=6, radius=0.07)
    add_mesh_object("PinwheelHub", bm_c, mat_glow, (0, -0.02, 0), parent=spinner)
    export_glb("korok_pinwheel.glb")

    # Crisp red Wild Apple
    reset_scene()
    mat_red = make_pbr_mat("WildAppleRed", (0.86, 0.14, 0.12, 1.0), roughness=0.32)
    mat_stem = make_pbr_mat("AppleStem", (0.30, 0.18, 0.09, 1.0), roughness=0.8)
    mat_leaf = make_pbr_mat("AppleLeaf", (0.28, 0.68, 0.22, 1.0), roughness=0.6)
    root = create_empty("AppleRoot", (0, 0, 0))
    bm_a = bmesh.new()
    bmesh.ops.create_uvsphere(bm_a, u_segments=12, v_segments=10, radius=0.22)
    bmesh.ops.scale(bm_a, vec=(1.0, 1.0, 0.92), verts=bm_a.verts)
    add_mesh_object("AppleBody", bm_a, mat_red, (0, 0, 0.22), parent=root)
    bm_s = bmesh.new()
    bmesh.ops.create_cone(bm_s, cap_ends=True, cap_tris=False, segments=6, radius1=0.018, radius2=0.012, depth=0.14)
    add_mesh_object("Stem", bm_s, mat_stem, (0, 0, 0.44), (0.15, 0.1, 0), parent=root)
    bm_lf = make_beveled_box_bm(0.14, 0.07, 0.015, bevel_width=0.005)
    add_mesh_object("Leaf", bm_lf, mat_leaf, (0.07, 0, 0.47), (0.2, -0.35, 0.2), parent=root)
    export_glb("apple_item.glb")


if __name__ == "__main__":
    build_guardian_ruin()
    build_cooking_pot()
    build_bokoblin_watchtower()
    build_treasure_chest()
    build_enemy_raider()
    build_enemy_sentinel()
    build_korok_and_apple()
