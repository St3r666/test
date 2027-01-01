import sys
import os
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, noise

sys.path.insert(0, os.path.dirname(__file__))
from common import (
    reset_scene,
    make_pbr_mat,
    add_mesh_object,
    create_empty,
    assign_vertex_colors,
    weather_bmesh,
    paint_stone_with_moss,
    export_glb,
)


def make_curved_branch(points, radii, segs=9):
    bm = bmesh.new()
    rings = []
    for idx, (pt, rad) in enumerate(zip(points, radii)):
        p = Vector(pt)
        if idx < len(points) - 1:
            tang = (Vector(points[idx + 1]) - p).normalized()
        else:
            tang = (p - Vector(points[idx - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(tang.z) < 0.92 else Vector((1, 0, 0))
        right = tang.cross(up).normalized()
        fwd = right.cross(tang).normalized()
        row = []
        for s in range(segs):
            a = 2.0 * math.pi * s / segs
            # Subtle organic bark fluting
            flute = 1.0 + 0.08 * math.sin(a * 4.0 + idx * 0.9)
            offset = (right * math.cos(a) + fwd * math.sin(a)) * (rad * flute)
            row.append(bm.verts.new(p + offset))
        rings.append(row)
    for i in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def paint_bark(obj, seed=1.0, pale=False):
    off = Vector((seed * 4.2, seed * 8.1, seed * 2.3))

    def cfn(co, no):
        n = 0.5 + 0.5 * noise.noise(Vector((co.x * 3.0, co.y * 3.0, co.z * 0.8)) + off)
        n2 = 0.5 + 0.5 * noise.noise(Vector((co.x * 9.0, co.y * 9.0, co.z * 2.2)) + off)
        t = 0.65 * n + 0.35 * n2
        if pale:
            # Silvery-warm cherry blossom bark
            r = 0.24 + 0.16 * t
            g = 0.19 + 0.13 * t
            b = 0.16 + 0.11 * t
        else:
            # Deep rich weathered oak bark
            r = 0.16 + 0.17 * t
            g = 0.11 + 0.12 * t
            b = 0.07 + 0.07 * t
        if co.z < 1.3:
            m = max(0.0, (1.3 - co.z) / 1.3) * max(0.0, no.z + 0.3) * 0.65
            r = r * (1 - m) + 0.15 * m
            g = g * (1 - m) + 0.31 * m
            b = b * (1 - m) + 0.10 * m
        return (r, g, b)

    assign_vertex_colors(obj, cfn)


def add_leaf_frond_cluster(bm, center, radius, rng, frond_count=16):
    """Build organic overlapping botanical leaf-frond cards instead of smooth cartoon spheres!"""
    for _ in range(frond_count):
        # Random direction biased outward from cluster center
        theta = rng.uniform(0, math.pi * 2)
        phi = rng.uniform(-0.45, 1.05)
        dist = radius * rng.uniform(0.28, 1.0)
        d = Vector((
            math.cos(theta) * math.cos(phi),
            math.sin(theta) * math.cos(phi),
            math.sin(phi) * 0.72,
        ))
        c = center + d * dist

        # Build a curved 5-vertex pointed leaf-spray diamond card
        w = radius * rng.uniform(0.32, 0.56)
        l = radius * rng.uniform(0.42, 0.72)

        rot = Matrix.Rotation(rng.uniform(0, math.pi * 2), 3, 'Z') @ \
              Matrix.Rotation(rng.uniform(-0.75, 0.75), 3, 'X') @ \
              Matrix.Rotation(rng.uniform(-0.65, 0.65), 3, 'Y')

        # Slight upward cup curve for painterly sunlit highlights
        pts_local = [
            Vector((0.0, -l * 0.55, -0.05 * w)),
            Vector((-w * 0.55, -l * 0.08, 0.06 * w)),
            Vector((-w * 0.35, l * 0.38, 0.04 * w)),
            Vector((0.0, l * 0.62, -0.06 * w)),
            Vector((w * 0.35, l * 0.38, 0.04 * w)),
            Vector((w * 0.55, -l * 0.08, 0.06 * w)),
        ]
        verts = [bm.verts.new(c + rot @ p) for p in pts_local]
        bm.faces.new((verts[0], verts[1], verts[5]))
        bm.faces.new((verts[1], verts[2], verts[4], verts[5]))
        bm.faces.new((verts[2], verts[3], verts[4]))


def paint_canopy_mesh(obj, sun_rgb, mid_rgb, shadow_rgb, crown_center, crown_radius, seed=1.0):
    off = Vector((seed * 5.1, seed * 2.9, seed * 7.3))

    def cfn(co, no):
        # Spherical outward lighting gradient (BotW painterly canopy shading!)
        rel = co - crown_center
        dist_n = min(1.2, rel.length / max(0.5, crown_radius))
        up = max(0.0, min(1.0, (rel.z / max(0.5, crown_radius) + 0.55) / 1.45))
        n = 0.5 + 0.5 * noise.noise(co * 1.15 + off)
        n_fine = 0.5 + 0.5 * noise.noise(co * 3.1 + off * 2.0)

        # Sunlit top & outer rim, warm-deep lush interior shadows
        t = max(0.0, min(1.0, 0.48 * up + 0.28 * dist_n + 0.16 * n + 0.12 * n_fine - 0.14))
        if t < 0.5:
            u = t * 2.0
            return (
                shadow_rgb[0] + (mid_rgb[0] - shadow_rgb[0]) * u,
                shadow_rgb[1] + (mid_rgb[1] - shadow_rgb[1]) * u,
                shadow_rgb[2] + (mid_rgb[2] - shadow_rgb[2]) * u,
            )
        u = (t - 0.5) * 2.0
        return (
            mid_rgb[0] + (sun_rgb[0] - mid_rgb[0]) * u,
            mid_rgb[1] + (sun_rgb[1] - mid_rgb[1]) * u,
            mid_rgb[2] + (sun_rgb[2] - mid_rgb[2]) * u,
        )

    assign_vertex_colors(obj, cfn)


def build_oak_tree(filename="tree_oak.glb", blossom=False):
    reset_scene()
    mat_bark = make_pbr_mat("OakBark", (1, 1, 1, 1), roughness=0.90, use_vertex_color=True)
    mat_leaf = make_pbr_mat("OakFoliage", (1, 1, 1, 1), roughness=0.68, use_vertex_color=True, double_sided=True)

    root = create_empty("OakTreeRoot", (0, 0, 0))
    rng = random.Random(42 if not blossom else 99)

    # Majestic gnarled main trunk curving naturally
    trunk_pts = [
        (0.0, 0.0, -0.35),
        (0.10, -0.06, 1.0),
        (-0.12, 0.10, 2.3),
        (0.08, 0.14, 3.6),
        (0.16, 0.05, 4.7),
    ]
    trunk_rad = [0.68, 0.45, 0.36, 0.30, 0.20]
    bm_tr = make_curved_branch(trunk_pts, trunk_rad, segs=10)
    weather_bmesh(bm_tr, amplitude=0.035, scale=1.5, seed=1.0)
    ot = add_mesh_object("Trunk", bm_tr, mat_bark, (0, 0, 0), parent=root)
    paint_bark(ot, seed=1.0, pale=blossom)

    # 5 flared organic buttress roots gripping the hillside
    for i in range(5):
        a = 2.0 * math.pi * i / 5.0 + rng.uniform(-0.2, 0.2)
        rpts = [
            (math.cos(a) * 0.25, math.sin(a) * 0.25, 0.90),
            (math.cos(a) * 0.80, math.sin(a) * 0.80, 0.26),
            (math.cos(a) * 1.45, math.sin(a) * 1.45, -0.25),
        ]
        bm_r = make_curved_branch(rpts, [0.25, 0.17, 0.07], segs=7)
        or_obj = add_mesh_object(f"Root_{i}", bm_r, mat_bark, (0, 0, 0), parent=root)
        paint_bark(or_obj, seed=2.0 + i, pale=blossom)

    # 6 spreading primary + secondary boughs creating an authentic wide-crowned woodland tree!
    leaf_clusters = []
    for i in range(6):
        a = 2.0 * math.pi * i / 6.0 + rng.uniform(-0.24, 0.24)
        reach = rng.uniform(2.5, 3.6) if not blossom else rng.uniform(2.9, 4.1)
        h_end = rng.uniform(5.0, 6.6)
        start_z = rng.uniform(2.9, 3.9)
        mid_pt = (
            math.cos(a) * reach * 0.52,
            math.sin(a) * reach * 0.52,
            start_z + (h_end - start_z) * 0.58,
        )
        end_pt = (math.cos(a) * reach, math.sin(a) * reach, h_end)
        bpts = [(0.06, 0.06, start_z), mid_pt, end_pt]
        bm_b = make_curved_branch(bpts, [0.22, 0.13, 0.06], segs=7)
        ob = add_mesh_object(f"Bough_{i}", bm_b, mat_bark, (0, 0, 0), parent=root)
        paint_bark(ob, seed=10.0 + i, pale=blossom)

        leaf_clusters.append((Vector(end_pt), rng.uniform(1.55, 2.05)))
        leaf_clusters.append((Vector(mid_pt) + Vector((0, 0, 0.8)), rng.uniform(1.25, 1.65)))

        # Forked secondary twig
        a2 = a + rng.choice([-0.55, 0.55])
        sub_end = Vector(mid_pt) + Vector((math.cos(a2) * 1.45, math.sin(a2) * 1.45, rng.uniform(0.7, 1.3)))
        bm_sb = make_curved_branch([mid_pt, tuple(sub_end)], [0.11, 0.04], segs=6)
        osb = add_mesh_object(f"Twig_{i}", bm_sb, mat_bark, (0, 0, 0), parent=root)
        paint_bark(osb, seed=25.0 + i, pale=blossom)
        leaf_clusters.append((sub_end, rng.uniform(1.25, 1.65)))

    # Crown apex clusters
    leaf_clusters.append((Vector((0.0, 0.0, 6.9)), 2.15))
    leaf_clusters.append((Vector((0.6, -0.5, 6.3)), 1.70))
    leaf_clusters.append((Vector((-0.7, 0.6, 6.4)), 1.70))

    # Build dense, crisp multi-layered leaf-frond canopy mesh (organic airy silhouette!)
    bm_leaves = bmesh.new()
    for c_pos, c_rad in leaf_clusters:
        add_leaf_frond_cluster(bm_leaves, c_pos, c_rad, rng, frond_count=20)
    bmesh.ops.recalc_face_normals(bm_leaves, faces=bm_leaves.faces)

    o_canopy = add_mesh_object("LeafCanopy", bm_leaves, mat_leaf, (0, 0, 0), smooth=False, parent=root)
    if blossom:
        # Luminous sakura pink-white petals!
        sun_rgb = (1.00, 0.90, 0.94)
        mid_rgb = (0.95, 0.64, 0.77)
        shadow_rgb = (0.64, 0.31, 0.47)
    else:
        # Warm BotW sunlit emerald -> chartreuse highlights & deep woodland greens!
        sun_rgb = (0.54, 0.74, 0.20)
        mid_rgb = (0.21, 0.48, 0.15)
        shadow_rgb = (0.07, 0.22, 0.10)

    paint_canopy_mesh(o_canopy, sun_rgb, mid_rgb, shadow_rgb, Vector((0, 0, 5.4)), 3.8, seed=7.0 if not blossom else 33.0)
    export_glb(filename)


def build_pine_tree():
    reset_scene()
    mat_bark = make_pbr_mat("PineBark", (1, 1, 1, 1), roughness=0.92, use_vertex_color=True)
    mat_needles = make_pbr_mat("PineNeedles", (1, 1, 1, 1), roughness=0.76, use_vertex_color=True, double_sided=True)

    root = create_empty("PineTreeRoot", (0, 0, 0))
    rng = random.Random(77)

    bm_tr = make_curved_branch(
        [(0, 0, -0.35), (0.05, -0.04, 3.2), (-0.06, 0.05, 6.8), (0.0, 0.0, 10.8)],
        [0.40, 0.27, 0.15, 0.04],
        segs=9,
    )
    ot = add_mesh_object("PineTrunk", bm_tr, mat_bark, (0, 0, 0), parent=root)
    paint_bark(ot, seed=5.0)

    # Tiered radial drooping conifer boughs built from layered needle-frond sprays!
    bm_n = bmesh.new()
    tiers = [
        (2.6, 2.75, 9),
        (3.8, 2.50, 9),
        (5.0, 2.15, 8),
        (6.2, 1.78, 8),
        (7.3, 1.42, 7),
        (8.4, 1.05, 6),
        (9.4, 0.68, 5),
        (10.3, 0.34, 4),
    ]
    for t_idx, (tz, reach, count) in enumerate(tiers):
        for b in range(count):
            a = (2.0 * math.pi * b / count) + t_idx * 0.42 + rng.uniform(-0.18, 0.18)
            droop = -0.55 * (reach / 2.75) + rng.uniform(-0.15, 0.12)
            dx, dy = math.cos(a), math.sin(a)
            rx, ry = -dy, dx

            # 3 overlapping diamond frond needles along each bough
            for seg in range(2):
                s0 = seg * 0.42
                s1 = s0 + 0.68
                p_base = Vector((dx * reach * s0, dy * reach * s0, tz + droop * s0))
                p_tip = Vector((dx * reach * s1, dy * reach * s1, tz + droop * s1 - 0.18))
                w = reach * (0.34 - seg * 0.08)
                p_l = p_base.lerp(p_tip, 0.45) + Vector((rx * w, ry * w, 0.16))
                p_r = p_base.lerp(p_tip, 0.45) + Vector((-rx * w, -ry * w, 0.16))
                v0 = bm_n.verts.new(p_base)
                v1 = bm_n.verts.new(p_l)
                v2 = bm_n.verts.new(p_tip)
                v3 = bm_n.verts.new(p_r)
                bm_n.faces.new((v0, v1, v2, v3))

    bmesh.ops.recalc_face_normals(bm_n, faces=bm_n.faces)
    on = add_mesh_object("PineFronds", bm_n, mat_needles, (0, 0, 0), smooth=False, parent=root)
    paint_canopy_mesh(
        on,
        sun_rgb=(0.27, 0.52, 0.24),
        mid_rgb=(0.12, 0.34, 0.19),
        shadow_rgb=(0.05, 0.16, 0.11),
        crown_center=Vector((0, 0, 6.2)),
        crown_radius=4.5,
        seed=15.0,
    )
    export_glb("tree_pine.glb")


def build_boulder_mossy():
    reset_scene()
    mat_rock = make_pbr_mat("MossyBoulder", (1, 1, 1, 1), roughness=0.88, use_vertex_color=True)
    root = create_empty("BoulderRoot", (0, 0, 0))

    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.7)
    bmesh.ops.scale(bm, vec=(1.28, 1.0, 0.78), verts=bm.verts)
    for v in bm.verts:
        p = v.co * 0.72
        n = noise.noise(p) + 0.48 * noise.noise(p * 2.4) + 0.2 * noise.noise(p * 4.8)
        v.co += v.normal * (n * 0.45)
        if v.co.z < -0.55:
            v.co.z = -0.55 + (v.co.z + 0.55) * 0.3
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = add_mesh_object("BoulderMesh", bm, mat_rock, (0, 0, 0.55), smooth=False, parent=root)
    paint_stone_with_moss(
        obj,
        base_rgb=(0.50, 0.48, 0.43),
        dark_rgb=(0.22, 0.23, 0.22),
        moss_rgb=(0.20, 0.44, 0.15),
        moss_strength=0.95,
        noise_scale=0.85,
        seed=7.0,
    )
    export_glb("boulder_mossy.glb")


def build_bush_and_flowers():
    reset_scene()
    mat_leaf = make_pbr_mat("BushLeaves", (1, 1, 1, 1), roughness=0.72, use_vertex_color=True, double_sided=True)
    mat_flower = make_pbr_mat(
        "SilentPrincessBloom", (0.62, 0.92, 1.0, 1.0), roughness=0.32,
        emission_color=(0.35, 0.80, 1.0, 1.0), emission_strength=1.35
    )
    mat_gold_center = make_pbr_mat("FlowerStamen", (1.0, 0.85, 0.28, 1.0), roughness=0.4)

    root = create_empty("BushClusterRoot", (0, 0, 0))
    rng = random.Random(15)
    bm_bush = bmesh.new()
    add_leaf_frond_cluster(bm_bush, Vector((0, 0, 0.42)), 0.92, rng, frond_count=34)
    bmesh.ops.recalc_face_normals(bm_bush, faces=bm_bush.faces)
    ob = add_mesh_object("BushFoliage", bm_bush, mat_leaf, (0, 0, 0), smooth=False, parent=root)
    paint_canopy_mesh(
        ob,
        sun_rgb=(0.48, 0.72, 0.20),
        mid_rgb=(0.18, 0.46, 0.15),
        shadow_rgb=(0.07, 0.21, 0.10),
        crown_center=Vector((0, 0, 0.35)),
        crown_radius=0.85,
        seed=19.0,
    )

    for j in range(5):
        a = j * 1.28 + 0.3
        fx, fy, fz = math.cos(a) * 0.62, math.sin(a) * 0.62, 0.58 + (j % 2) * 0.18
        bm_f = bmesh.new()
        bmesh.ops.create_cone(bm_f, cap_ends=True, cap_tris=False, segments=5, radius1=0.04, radius2=0.14, depth=0.12)
        add_mesh_object(f"SilentPrincess_{j}", bm_f, mat_flower, (fx, fy, fz), (0.2, 0.15, a), parent=root)
        bm_c = bmesh.new()
        bmesh.ops.create_uvsphere(bm_c, u_segments=6, v_segments=4, radius=0.04)
        add_mesh_object(f"FlowerCore_{j}", bm_c, mat_gold_center, (fx, fy, fz + 0.03), parent=root)

    export_glb("bush_flowers.glb")


if __name__ == "__main__":
    build_oak_tree("tree_oak.glb", blossom=False)
    build_oak_tree("tree_blossom.glb", blossom=True)
    build_pine_tree()
    build_boulder_mossy()
    build_bush_and_flowers()
