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
    make_beveled_box_bm,
    weather_bmesh,
    paint_stone_with_moss,
    export_glb,
)


def make_gothic_arch_bm(span, height, thickness, depth, segs=12):
    bm = bmesh.new()
    # Pointed gothic arch rib
    half = span * 0.5
    pts_inner = []
    pts_outer = []
    for i in range(segs + 1):
        t = i / segs  # 0 left spring -> 0.5 apex -> 1 right spring
        if t <= 0.5:
            u = t * 2.0
            x = -half * (1.0 - u)
            z = height * math.sin(u * math.pi * 0.5) ** 0.85
        else:
            u = (t - 0.5) * 2.0
            x = half * u
            z = height * math.cos(u * math.pi * 0.5) ** 0.85
        nx = -x / max(0.01, math.hypot(x, z))
        nz = 1.0
        nlen = math.hypot(nx, nz)
        pts_inner.append((x, z))
        pts_outer.append((x - (nx / nlen) * thickness * 0.45, z + (nz / nlen) * thickness))

    rings = []
    for (ix, iz), (ox, oz) in zip(pts_inner, pts_outer):
        rings.append([
            bm.verts.new((ix, -depth * 0.5, iz)),
            bm.verts.new((ox, -depth * 0.5, oz)),
            bm.verts.new((ox, depth * 0.5, oz)),
            bm.verts.new((ix, depth * 0.5, iz)),
        ])
    for i in range(len(rings) - 1):
        for s in range(4):
            ns = (s + 1) % 4
            bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def build_temple_of_time():
    reset_scene()
    mat_stone = make_pbr_mat("RuinedLimestone", (1, 1, 1, 1), roughness=0.84, use_vertex_color=True)
    mat_statue = make_pbr_mat("GoddessMarble", (1, 1, 1, 1), roughness=0.68, use_vertex_color=True)
    mat_aura = make_pbr_mat(
        "GoddessGoldenAura", (1.0, 0.88, 0.52, 1.0), roughness=0.2,
        emission_color=(1.0, 0.85, 0.45, 1.0), emission_strength=2.2
    )
    mat_carpet = make_pbr_mat("WeatheredCarpet", (0.48, 0.14, 0.14, 1.0), roughness=0.92)

    root = create_empty("TempleOfTimeRoot", (0, 0, 0))

    # Stepped grand foundation podium (16m wide x 24m long)
    for idx, (w, l, h, z) in enumerate([
        (17.6, 25.6, 0.7, 0.35),
        (16.4, 24.4, 0.65, 1.02),
        (15.2, 23.0, 0.55, 1.62),
    ]):
        bm = make_beveled_box_bm(w, l, h, bevel_width=0.06, subdivisions=2)
        weather_bmesh(bm, amplitude=0.05, scale=0.45, seed=idx + 1.0)
        obj = add_mesh_object(f"PodiumStep_{idx}", bm, mat_stone, (0, 0, z), parent=root)
        paint_stone_with_moss(obj, moss_strength=0.75, seed=idx + 2.0)

    # Grand front stone stairs (facing -Y)
    for s in range(6):
        bm = make_beveled_box_bm(6.6 - s * 0.16, 0.85, 0.34, bevel_width=0.03)
        weather_bmesh(bm, amplitude=0.02, scale=0.8, seed=s + 10.0)
        obj = add_mesh_object(f"FrontStair_{s}", bm, mat_stone, (0, -13.5 + s * 0.55, 0.17 + s * 0.30), parent=root)
        paint_stone_with_moss(obj, moss_strength=0.55, seed=s + 11.0)

    # Faded royal carpet down the nave
    bm_carp = make_beveled_box_bm(3.2, 16.5, 0.06, bevel_width=0.01)
    add_mesh_object("NaveCarpet", bm_carp, mat_carpet, (0, 0.0, 1.92), parent=root)

    # Massive nave colonnade pillars (some full height, some dramatically ruined/snapped!)
    pillar_y = [-8.2, -4.1, 0.0, 4.1, 8.2]
    heights_l = [8.4, 8.4, 5.2, 8.4, 8.4]
    heights_r = [8.4, 3.8, 8.4, 6.1, 8.4]
    for side, heights in ((-1, heights_l), (1, heights_r)):
        for i, (py, ph) in enumerate(zip(pillar_y, heights)):
            px = side * 5.8
            # Plinth
            bm_p = make_beveled_box_bm(1.5, 1.5, 0.9, bevel_width=0.05)
            weather_bmesh(bm_p, amplitude=0.03, scale=0.9, seed=i * 3 + side)
            op = add_mesh_object(f"Plinth_{side}_{i}", bm_p, mat_stone, (px, py, 2.35), parent=root)
            paint_stone_with_moss(op, moss_strength=0.7, seed=i + 4.0)

            # Fluted cylindrical column shaft
            bm_c = bmesh.new()
            bmesh.ops.create_cone(bm_c, cap_ends=True, cap_tris=False, segments=14, radius1=0.58, radius2=0.52, depth=ph)
            bmesh.ops.subdivide_edges(bm_c, edges=list(bm_c.edges), cuts=2, use_grid_fill=True)
            weather_bmesh(bm_c, amplitude=0.045, scale=0.7, seed=i * 7 + side)
            oc = add_mesh_object(f"Column_{side}_{i}", bm_c, mat_stone, (px, py, 2.8 + ph * 0.5), parent=root)
            paint_stone_with_moss(oc, moss_strength=0.65, seed=i * 5.0)

            if ph > 8.0:
                bm_cap = make_beveled_box_bm(1.55, 1.55, 0.65, bevel_width=0.05)
                weather_bmesh(bm_cap, amplitude=0.03, scale=0.9, seed=i + 30)
                ocap = add_mesh_object(f"Capital_{side}_{i}", bm_cap, mat_stone, (px, py, 2.8 + ph + 0.3), parent=root)
                paint_stone_with_moss(ocap, moss_strength=0.85, seed=i + 31)

    # Soaring pointed Gothic roof arches spanning the intact bays
    for idx, ay in enumerate([-8.2, 8.2]):
        bm_arch = make_gothic_arch_bm(span=11.6, height=5.8, thickness=0.92, depth=1.15, segs=14)
        weather_bmesh(bm_arch, amplitude=0.05, scale=0.55, seed=idx + 40)
        oa = add_mesh_object(f"VaultArch_{idx}", bm_arch, mat_stone, (0, ay, 11.2), parent=root)
        paint_stone_with_moss(oa, moss_strength=0.9, seed=idx + 41)

    # Side broken cathedral walls with tall arched window openings
    for side in (-1, 1):
        for seg_idx, wy in enumerate([-6.15, 6.15]):
            bm_w = make_beveled_box_bm(0.95, 3.6, 5.2 if seg_idx == 0 else 6.8, bevel_width=0.04, subdivisions=2)
            weather_bmesh(bm_w, amplitude=0.06, scale=0.6, seed=side * 10 + seg_idx)
            ow = add_mesh_object(
                f"SideWall_{side}_{seg_idx}", bm_w, mat_stone,
                (side * 6.9, wy, 1.9 + (2.6 if seg_idx == 0 else 3.4)),
                parent=root,
            )
            paint_stone_with_moss(ow, moss_strength=0.8, seed=side * 11 + seg_idx)

    # Grand ruined apse backdrop wall behind the Goddess Statue (+Y end)
    bm_apse = make_beveled_box_bm(11.6, 1.25, 11.5, bevel_width=0.06, subdivisions=3)
    weather_bmesh(bm_apse, amplitude=0.07, scale=0.45, seed=70)
    oap = add_mesh_object("ApseWall", bm_apse, mat_stone, (0, 10.6, 7.6), parent=root)
    paint_stone_with_moss(oap, moss_strength=0.85, seed=71)

    # Iconic front portal gable framing the entrance (-Y end) with carved Gothic buttresses & spire finials!
    for side in (-1, 1):
        bm_tw = make_beveled_box_bm(2.8, 2.4, 13.8, bevel_width=0.07, subdivisions=3)
        weather_bmesh(bm_tw, amplitude=0.07, scale=0.45, seed=80 + side)
        otw = add_mesh_object(f"FacadeTower_{side}", bm_tw, mat_stone, (side * 5.2, -10.8, 8.6), parent=root)
        paint_stone_with_moss(otw, moss_strength=0.85, seed=81 + side)

        # Stepped outer Gothic buttress & cornice ledges on each tower
        for bz, bw, bd in [(3.6, 3.3, 2.9), (7.8, 3.1, 2.7), (12.2, 3.15, 2.75), (15.4, 3.25, 2.85)]:
            bm_c = make_beveled_box_bm(bw, bd, 0.55, bevel_width=0.04)
            weather_bmesh(bm_c, amplitude=0.03, scale=0.9, seed=82 + side + bz)
            oc = add_mesh_object(f"TowerCornice_{side}_{int(bz)}", bm_c, mat_stone, (side * 5.2, -10.8, bz), parent=root)
            paint_stone_with_moss(oc, moss_strength=0.9, seed=83 + side + bz)

        # Pointed Gothic spire finial crowning the left tower (right tower partially crumbled!)
        spire_h = 4.2 if side == -1 else 1.8
        bm_sp = bmesh.new()
        bmesh.ops.create_cone(bm_sp, cap_ends=True, cap_tris=False, segments=4, radius1=1.55, radius2=0.18 if side == -1 else 0.85, depth=spire_h)
        weather_bmesh(bm_sp, amplitude=0.05, scale=0.8, seed=88 + side)
        osp = add_mesh_object(f"TowerSpire_{side}", bm_sp, mat_stone, (side * 5.2, -10.8, 15.6 + spire_h * 0.5), (0, 0, math.pi / 4), smooth=False, parent=root)
        paint_stone_with_moss(osp, moss_strength=0.9, seed=89 + side)

    # Entrance arch lintel, broken pediment gable & Gothic rose-window ring above portal!
    bm_ent = make_gothic_arch_bm(span=7.6, height=4.4, thickness=1.1, depth=1.8, segs=14)
    weather_bmesh(bm_ent, amplitude=0.05, scale=0.5, seed=90)
    oent = add_mesh_object("EntranceArch", bm_ent, mat_stone, (0, -10.8, 8.2), parent=root)
    paint_stone_with_moss(oent, moss_strength=0.85, seed=91)

    bm_ped_l = make_beveled_box_bm(5.4, 1.55, 0.95, bevel_width=0.05)
    weather_bmesh(bm_ped_l, amplitude=0.04, scale=0.7, seed=92)
    opl = add_mesh_object("GableBeamL", bm_ped_l, mat_stone, (-2.3, -10.8, 14.2), (0, 0.58, 0), parent=root)
    paint_stone_with_moss(opl, moss_strength=0.9, seed=93)

    bm_ped_r = make_beveled_box_bm(3.6, 1.55, 0.95, bevel_width=0.05)
    weather_bmesh(bm_ped_r, amplitude=0.04, scale=0.7, seed=94)
    opr = add_mesh_object("GableBeamR", bm_ped_r, mat_stone, (2.6, -10.8, 13.7), (0, -0.58, 0), parent=root)
    paint_stone_with_moss(opr, moss_strength=0.9, seed=95)

    # Ornate stone Rose Window ring above the entrance arch
    bm_rose = bmesh.new()
    segs_r = 24
    rings_r = []
    for i in range(segs_r):
        a = 2.0 * math.pi * i / segs_r
        ca, sa = math.cos(a), math.sin(a)
        row = []
        for j in range(6):
            b = 2.0 * math.pi * j / 6
            rr = 1.65 + math.cos(b) * 0.22
            row.append(bm_rose.verts.new((ca * rr, math.sin(b) * 0.35, sa * rr)))
        rings_r.append(row)
    for i in range(segs_r):
        ni = (i + 1) % segs_r
        for j in range(6):
            nj = (j + 1) % 6
            bm_rose.faces.new((rings_r[i][j], rings_r[ni][j], rings_r[ni][nj], rings_r[i][nj]))
    bmesh.ops.recalc_face_normals(bm_rose, faces=bm_rose.faces)
    orose = add_mesh_object("RoseWindowRing", bm_rose, mat_stone, (0, -10.8, 12.1), parent=root)
    paint_stone_with_moss(orose, moss_strength=0.75, seed=97)

    # Fallen broken column rubble on the nave floor for poetic realism
    bm_rub = bmesh.new()
    bmesh.ops.create_cone(bm_rub, cap_ends=True, cap_tris=False, segments=12, radius1=0.54, radius2=0.50, depth=3.4)
    weather_bmesh(bm_rub, amplitude=0.05, scale=0.8, seed=95)
    orub = add_mesh_object("FallenColumn", bm_rub, mat_stone, (4.2, -2.5, 2.4), (0.15, 1.48, 0.55), parent=root)
    paint_stone_with_moss(orub, moss_strength=0.9, seed=96)

    # Sacred Goddess Statue on raised altar dais at +Y apse
    bm_dais = make_beveled_box_bm(5.2, 4.2, 0.8, bevel_width=0.05)
    odais = add_mesh_object("AltarDais", bm_dais, mat_stone, (0, 7.6, 2.3), parent=root)
    paint_stone_with_moss(odais, moss_strength=0.5, seed=100)

    # Goddess Statue body (graceful robed silhouette + praying hands + sculpted wings!)
    statue_base_z = 2.7
    bm_ped = bmesh.new()
    bmesh.ops.create_cone(bm_ped, cap_ends=True, cap_tris=False, segments=16, radius1=1.15, radius2=0.92, depth=0.9)
    oped = add_mesh_object("StatuePedestal", bm_ped, mat_statue, (0, 8.0, statue_base_z + 0.45), parent=root)
    paint_stone_with_moss(oped, base_rgb=(0.74, 0.72, 0.66), dark_rgb=(0.48, 0.46, 0.42), moss_strength=0.35, seed=101)

    bm_robe = bmesh.new()
    bmesh.ops.create_cone(bm_robe, cap_ends=True, cap_tris=False, segments=18, radius1=0.82, radius2=0.42, depth=3.1)
    weather_bmesh(bm_robe, amplitude=0.035, scale=1.2, seed=102)
    orobe = add_mesh_object("GoddessRobe", bm_robe, mat_statue, (0, 8.0, statue_base_z + 2.4), parent=root)
    paint_stone_with_moss(orobe, base_rgb=(0.78, 0.76, 0.70), dark_rgb=(0.52, 0.50, 0.46), moss_strength=0.25, seed=103)

    bm_shd = bmesh.new()
    bmesh.ops.create_uvsphere(bm_shd, u_segments=16, v_segments=12, radius=0.42)
    bmesh.ops.scale(bm_shd, vec=(0.9, 0.95, 1.15), verts=bm_shd.verts)
    oshd = add_mesh_object("GoddessHead", bm_shd, mat_statue, (0, 7.95, statue_base_z + 4.25), parent=root)
    paint_stone_with_moss(oshd, base_rgb=(0.80, 0.78, 0.72), dark_rgb=(0.55, 0.53, 0.48), moss_strength=0.2, seed=104)

    # Graceful stone wings curving behind the Goddess
    for side in (-1, 1):
        bm_wng = make_beveled_box_bm(1.65, 0.24, 2.8, bevel_width=0.08, subdivisions=2)
        for v in bm_wng.verts:
            v.co.z += abs(v.co.x) * 0.55
            v.co.y += (v.co.x * v.co.x) * 0.22
        owng = add_mesh_object(
            f"GoddessWing_{side}", bm_wng, mat_statue,
            (side * 1.15, 8.45, statue_base_z + 3.2),
            (0.0, side * 0.28, -side * 0.32),
            parent=root,
        )
        paint_stone_with_moss(owng, base_rgb=(0.78, 0.76, 0.70), dark_rgb=(0.50, 0.48, 0.44), moss_strength=0.35, seed=105 + side)

    # Subtle glowing prayer halo behind statue
    bm_halo = bmesh.new()
    segs = 28
    r_maj, r_min = 0.78, 0.045
    rings = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        row = []
        for j in range(8):
            b = 2.0 * math.pi * j / 8
            rr = r_maj + math.cos(b) * r_min
            row.append(bm_halo.verts.new((ca * rr, math.sin(b) * r_min, sa * rr)))
        rings.append(row)
    for i in range(segs):
        ni = (i + 1) % segs
        for j in range(8):
            nj = (j + 1) % 8
            bm_halo.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))
    bmesh.ops.recalc_face_normals(bm_halo, faces=bm_halo.faces)
    add_mesh_object("GoddessHalo", bm_halo, mat_aura, (0, 8.35, statue_base_z + 4.3), parent=root)

    export_glb("temple_of_time.glb")


def build_sheikah_shrine():
    reset_scene()
    mat_slate = make_pbr_mat("ShrineObsidianSlate", (1, 1, 1, 1), roughness=0.52, metallic=0.18, use_vertex_color=True)
    mat_gold = make_pbr_mat("ShrineBronzeTrim", (0.64, 0.50, 0.28, 1.0), roughness=0.42, metallic=0.72)
    mat_rune = make_pbr_mat(
        "ShrineRuneGlow", (1.0, 0.56, 0.16, 1.0), roughness=0.22,
        emission_color=(1.0, 0.52, 0.12, 1.0), emission_strength=3.6
    )
    mat_portal = make_pbr_mat(
        "ShrinePortalCore", (0.14, 0.08, 0.05, 1.0), roughness=0.15,
        emission_color=(0.95, 0.45, 0.10, 1.0), emission_strength=1.4
    )

    root = create_empty("SheikahShrineRoot", (0, 0, 0))

    # Stepped circular ancient terrace base
    for idx, (r1, r2, h, z) in enumerate([
        (5.4, 5.1, 0.45, 0.225),
        (4.5, 4.2, 0.40, 0.65),
    ]):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=r1, radius2=r2, depth=h)
        weather_bmesh(bm, amplitude=0.03, scale=0.8, seed=idx + 1)
        o = add_mesh_object(f"ShrineBase_{idx}", bm, mat_slate, (0, 0, z), parent=root)
        paint_stone_with_moss(o, base_rgb=(0.24, 0.24, 0.26), dark_rgb=(0.11, 0.12, 0.14), moss_rgb=(0.20, 0.34, 0.16), moss_strength=0.45, seed=idx + 2)

    # Iconic asymmetric jagged crystalline obsidian monolith body
    bm_body = bmesh.new()
    levels = [
        (0.85, 3.25, 1.0),
        (2.8, 2.85, 0.96),
        (5.6, 2.15, 0.92),
        (8.4, 1.25, 0.88),
        (10.6, 0.38, 0.82),
    ]
    segs = 8
    rings = []
    for li, (z, rad, squash) in enumerate(levels):
        row = []
        for s in range(segs):
            a = 2.0 * math.pi * s / segs + li * 0.08
            jag = 1.0 + 0.16 * math.sin(s * 3.0 + li * 1.1)
            row.append(bm_body.verts.new((math.cos(a) * rad * jag, math.sin(a) * rad * jag * squash, z)))
        rings.append(row)
    for i in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm_body.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))
    bm_body.faces.new(rings[0][::-1])
    bm_body.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm_body, faces=bm_body.faces)
    ob = add_mesh_object("ShrineMonolith", bm_body, mat_slate, (0, 0, 0), smooth=False, parent=root)
    paint_stone_with_moss(ob, base_rgb=(0.22, 0.23, 0.27), dark_rgb=(0.09, 0.10, 0.13), moss_strength=0.2, seed=10)

    # Sweeping curved stone buttress fins around the shrine
    for i in range(6):
        ang = 2.0 * math.pi * i / 6.0 + 0.35
        bm_fin = make_beveled_box_bm(0.55, 1.65, 6.2, bevel_width=0.05)
        for v in bm_fin.verts:
            t = (v.co.z + 3.1) / 6.2
            v.co.y *= (1.0 - 0.65 * t)
            v.co.y -= t * 0.9
        of = add_mesh_object(
            f"ShrineFin_{i}", bm_fin, mat_slate,
            (math.cos(ang) * 2.55, math.sin(ang) * 2.55, 3.85),
            (0, 0, ang - math.pi / 2),
            smooth=False,
            parent=root,
        )
        paint_stone_with_moss(of, base_rgb=(0.26, 0.26, 0.30), dark_rgb=(0.12, 0.12, 0.15), moss_strength=0.3, seed=20 + i)

    # Glowing Sheikah concentric rune filigree bands & vertical energy veins
    for band_idx, (z, r) in enumerate([(2.4, 2.98), (4.6, 2.48), (6.9, 1.78), (8.9, 1.05)]):
        bm_ring = bmesh.new()
        r_segs = 16
        tube_r = 0.085
        rrings = []
        for s in range(r_segs):
            a = 2.0 * math.pi * s / r_segs
            ca, sa = math.cos(a), math.sin(a)
            row = []
            for j in range(6):
                b = 2.0 * math.pi * j / 6
                rad = r + math.cos(b) * tube_r
                row.append(bm_ring.verts.new((ca * rad, sa * rad, z + math.sin(b) * tube_r)))
            rrings.append(row)
        for s in range(r_segs):
            ns = (s + 1) % r_segs
            for j in range(6):
                nj = (j + 1) % 6
                bm_ring.faces.new((rrings[s][j], rrings[ns][j], rrings[ns][nj], rrings[s][nj]))
        bmesh.ops.recalc_face_normals(bm_ring, faces=bm_ring.faces)
        add_mesh_object(f"RuneBand_{band_idx}", bm_ring, mat_rune, (0, 0, 0), parent=root)

    # Front arched shrine doorway portal (facing -Y)
    bm_door_frame = make_gothic_arch_bm(span=2.3, height=3.1, thickness=0.45, depth=1.1, segs=10)
    odf = add_mesh_object("PortalFrame", bm_door_frame, mat_slate, (0, -3.15, 0.85), parent=root)
    paint_stone_with_moss(odf, base_rgb=(0.24, 0.25, 0.29), dark_rgb=(0.11, 0.11, 0.14), moss_strength=0.15, seed=30)

    bm_door_core = make_beveled_box_bm(1.75, 0.35, 2.7, bevel_width=0.04)
    add_mesh_object("PortalCore", bm_door_core, mat_portal, (0, -3.05, 2.2), parent=root)

    # Front Sheikah activation terminal pedestal
    bm_term = bmesh.new()
    bmesh.ops.create_cone(bm_term, cap_ends=True, cap_tris=False, segments=8, radius1=0.45, radius2=0.32, depth=1.25)
    ot = add_mesh_object("TerminalPedestal", bm_term, mat_gold, (0, -4.65, 0.85), parent=root)
    bm_tgem = bmesh.new()
    bmesh.ops.create_icosphere(bm_tgem, subdivisions=1, radius=0.22)
    add_mesh_object("TerminalOrb", bm_tgem, mat_rune, (0, -4.65, 1.62), parent=root)

    # Floating crown energy halo at apex
    bm_apex = bmesh.new()
    bmesh.ops.create_icosphere(bm_apex, subdivisions=2, radius=0.46)
    add_mesh_object("ShrineApexCrystal", bm_apex, mat_rune, (0, 0, 11.4), parent=root)

    export_glb("sheikah_shrine.glb")


def build_sheikah_tower():
    reset_scene()
    mat_stone = make_pbr_mat("TowerObsidian", (1, 1, 1, 1), roughness=0.58, metallic=0.15, use_vertex_color=True)
    mat_bronze = make_pbr_mat("TowerBronze", (0.58, 0.45, 0.26, 1.0), roughness=0.44, metallic=0.68)
    mat_rune = make_pbr_mat(
        "TowerRuneGlow", (1.0, 0.54, 0.14, 1.0), roughness=0.2,
        emission_color=(1.0, 0.50, 0.12, 1.0), emission_strength=3.4
    )

    root = create_empty("SheikahTowerRoot", (0, 0, 0))

    # Broad flared octagonal ancient foundation
    bm_base = bmesh.new()
    bmesh.ops.create_cone(bm_base, cap_ends=True, cap_tris=False, segments=8, radius1=5.2, radius2=3.1, depth=3.4)
    ob = add_mesh_object("TowerBase", bm_base, mat_stone, (0, 0, 1.7), smooth=False, parent=root)
    paint_stone_with_moss(ob, base_rgb=(0.24, 0.24, 0.26), dark_rgb=(0.12, 0.12, 0.14), moss_strength=0.5, seed=1)

    # Core lattice spire shaft (28m tall!)
    bm_core = bmesh.new()
    bmesh.ops.create_cone(bm_core, cap_ends=True, cap_tris=False, segments=8, radius1=2.2, radius2=1.65, depth=24.0)
    oc = add_mesh_object("TowerCore", bm_core, mat_stone, (0, 0, 15.0), smooth=False, parent=root)
    paint_stone_with_moss(oc, base_rgb=(0.22, 0.23, 0.27), dark_rgb=(0.10, 0.10, 0.13), moss_strength=0.25, seed=2)

    # 8 external structural stone ribs climbing the tower + climbable resting platforms!
    for i in range(8):
        ang = 2.0 * math.pi * i / 8.0
        bm_rib = make_beveled_box_bm(0.45, 0.72, 25.0, bevel_width=0.04)
        orib = add_mesh_object(
            f"TowerRib_{i}", bm_rib, mat_stone,
            (math.cos(ang) * 2.25, math.sin(ang) * 2.25, 14.8),
            (0, 0, ang),
            smooth=False,
            parent=root,
        )
        paint_stone_with_moss(orib, base_rgb=(0.28, 0.28, 0.31), dark_rgb=(0.13, 0.13, 0.16), moss_strength=0.2, seed=10 + i)

    # Glowing vertical energy conduits & resting ledges along the climb
    for ledge_idx, lz in enumerate([8.5, 15.0, 21.5]):
        bm_l = bmesh.new()
        bmesh.ops.create_cone(bm_l, cap_ends=True, cap_tris=False, segments=8, radius1=3.25, radius2=3.0, depth=0.65)
        ol = add_mesh_object(f"ClimbLedge_{ledge_idx}", bm_l, mat_bronze, (0, 0, lz), smooth=False, parent=root)

        bm_g = bmesh.new()
        bmesh.ops.create_cone(bm_g, cap_ends=False, cap_tris=False, segments=8, radius1=2.65, radius2=2.65, depth=0.35)
        add_mesh_object(f"TowerGlowRing_{ledge_idx}", bm_g, mat_rune, (0, 0, lz + 0.55), parent=root)

    # Grand cantilevered top observation deck (Z = 27.0m)
    bm_deck = bmesh.new()
    bmesh.ops.create_cone(bm_deck, cap_ends=True, cap_tris=False, segments=12, radius1=3.2, radius2=5.4, depth=1.6)
    od = add_mesh_object("ObservationDeck", bm_deck, mat_stone, (0, 0, 27.0), smooth=False, parent=root)
    paint_stone_with_moss(od, base_rgb=(0.26, 0.27, 0.30), dark_rgb=(0.13, 0.13, 0.16), moss_strength=0.2, seed=30)

    # Sweeping crown arches overhanging the top deck (iconic Sheikah Tower silhouette!)
    for i in range(4):
        ang = i * math.pi * 0.5 + math.pi * 0.25
        bm_ca = make_beveled_box_bm(0.65, 1.8, 5.4, bevel_width=0.05)
        for v in bm_ca.verts:
            t = (v.co.z + 2.7) / 5.4
            v.co.y -= math.sin(t * math.pi * 0.65) * 1.4
        oca = add_mesh_object(
            f"CrownArch_{i}", bm_ca, mat_stone,
            (math.cos(ang) * 4.6, math.sin(ang) * 4.6, 30.2),
            (0, 0, ang - math.pi / 2),
            smooth=False,
            parent=root,
        )
        paint_stone_with_moss(oca, base_rgb=(0.26, 0.27, 0.30), dark_rgb=(0.12, 0.13, 0.16), moss_strength=0.15, seed=40 + i)

    # Glowing Sheikah Eye crown beacon at very top
    bm_eye = bmesh.new()
    bmesh.ops.create_uvsphere(bm_eye, u_segments=14, v_segments=10, radius=0.95)
    add_mesh_object("TowerBeaconOrb", bm_eye, mat_rune, (0, 0, 32.8), parent=root)

    # Top deck terminal pedestal
    bm_term = bmesh.new()
    bmesh.ops.create_cone(bm_term, cap_ends=True, cap_tris=False, segments=8, radius1=0.48, radius2=0.36, depth=1.3)
    add_mesh_object("TopTerminal", bm_term, mat_bronze, (0, -2.1, 28.45), parent=root)
    bm_torb = bmesh.new()
    bmesh.ops.create_icosphere(bm_torb, subdivisions=1, radius=0.25)
    add_mesh_object("TopTerminalGlow", bm_torb, mat_rune, (0, -2.1, 29.3), parent=root)

    export_glb("sheikah_tower.glb")


def build_stone_bridge():
    reset_scene()
    mat_stone = make_pbr_mat("BridgeStone", (1, 1, 1, 1), roughness=0.85, use_vertex_color=True)
    mat_lantern = make_pbr_mat(
        "BridgeLanternFlame", (1.0, 0.78, 0.36, 1.0), roughness=0.2,
        emission_color=(1.0, 0.72, 0.25, 1.0), emission_strength=3.2
    )

    root = create_empty("StoneBridgeRoot", (0, 0, 0))

    # Arched stone deck spanning 18m along X, 4.8m wide along Y
    segs = 16
    span = 18.0
    width = 4.8
    bm_deck = bmesh.new()
    rings = []
    for i in range(segs + 1):
        t = (i / segs) * 2.0 - 1.0  # -1 to 1
        x = t * (span * 0.5)
        top_z = 2.6 * (1.0 - t * t) + 0.45
        bot_z = max(-1.2, top_z - (0.75 + 2.35 * (t * t)))
        rings.append([
            bm_deck.verts.new((x, -width * 0.5, top_z)),
            bm_deck.verts.new((x, width * 0.5, top_z)),
            bm_deck.verts.new((x, width * 0.5, bot_z)),
            bm_deck.verts.new((x, -width * 0.5, bot_z)),
        ])
    for i in range(segs):
        for s in range(4):
            ns = (s + 1) % 4
            bm_deck.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][ns], rings[i][ns]))
    bm_deck.faces.new(rings[0][::-1])
    bm_deck.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm_deck, faces=bm_deck.faces)
    weather_bmesh(bm_deck, amplitude=0.04, scale=0.5, seed=1)
    od = add_mesh_object("BridgeArchDeck", bm_deck, mat_stone, (0, 0, 0), smooth=False, parent=root)
    paint_stone_with_moss(od, moss_strength=0.75, seed=2)

    # Low weathered stone parapets & 4 corner lantern piers
    for side in (-1, 1):
        for p_idx in range(7):
            t = (p_idx / 6.0) * 2.0 - 1.0
            x = t * (span * 0.44)
            z = 2.6 * (1.0 - t * t) + 0.92
            if p_idx == 3 and side == 1:
                continue  # picturesque broken gap!
            bm_p = make_beveled_box_bm(2.2, 0.45, 0.95, bevel_width=0.04)
            weather_bmesh(bm_p, amplitude=0.03, scale=0.8, seed=p_idx * 5 + side)
            op = add_mesh_object(f"Parapet_{side}_{p_idx}", bm_p, mat_stone, (x, side * 2.18, z), (0, t * 0.25, 0), parent=root)
            paint_stone_with_moss(op, moss_strength=0.7, seed=p_idx + 10)

        for end in (-1, 1):
            px = end * (span * 0.48)
            bm_pier = make_beveled_box_bm(0.85, 0.85, 2.35, bevel_width=0.05)
            weather_bmesh(bm_pier, amplitude=0.025, scale=0.9, seed=end * 7 + side)
            opi = add_mesh_object(f"LanternPier_{side}_{end}", bm_pier, mat_stone, (px, side * 2.25, 1.55), parent=root)
            paint_stone_with_moss(opi, moss_strength=0.65, seed=end * 8 + side)

            bm_lg = bmesh.new()
            bmesh.ops.create_icosphere(bm_lg, subdivisions=1, radius=0.20)
            add_mesh_object(f"PierLantern_{side}_{end}", bm_lg, mat_lantern, (px, side * 2.25, 2.95), parent=root)

    export_glb("stone_bridge.glb")


def build_ruin_arch_and_lantern():
    # Modular Ruin Archway
    reset_scene()
    mat_stone = make_pbr_mat("RuinArchStone", (1, 1, 1, 1), roughness=0.86, use_vertex_color=True)
    root = create_empty("RuinArchRoot", (0, 0, 0))
    for side in (-1, 1):
        bm_col = make_beveled_box_bm(1.05, 1.05, 4.4, bevel_width=0.05, subdivisions=2)
        weather_bmesh(bm_col, amplitude=0.05, scale=0.7, seed=side + 3)
        oc = add_mesh_object(f"ArchPillar_{side}", bm_col, mat_stone, (side * 2.6, 0, 2.2), parent=root)
        paint_stone_with_moss(oc, moss_strength=0.8, seed=side + 4)

    bm_arch = make_gothic_arch_bm(span=5.2, height=2.6, thickness=0.72, depth=1.0, segs=12)
    weather_bmesh(bm_arch, amplitude=0.05, scale=0.6, seed=9)
    oa = add_mesh_object("ArchSpan", bm_arch, mat_stone, (0, 0, 4.2), parent=root)
    paint_stone_with_moss(oa, moss_strength=0.85, seed=10)
    export_glb("ruin_arch.glb")

    # Roadside Hylian Stone Lantern
    reset_scene()
    mat_stone = make_pbr_mat("LanternStone", (1, 1, 1, 1), roughness=0.82, use_vertex_color=True)
    mat_flame = make_pbr_mat(
        "LanternGlow", (1.0, 0.78, 0.34, 1.0), roughness=0.2,
        emission_color=(1.0, 0.72, 0.22, 1.0), emission_strength=3.6
    )
    root = create_empty("StoneLanternRoot", (0, 0, 0))
    bm_p = bmesh.new()
    bmesh.ops.create_cone(bm_p, cap_ends=True, cap_tris=False, segments=6, radius1=0.42, radius2=0.22, depth=2.1)
    weather_bmesh(bm_p, amplitude=0.02, scale=1.2, seed=1)
    op = add_mesh_object("LanternPost", bm_p, mat_stone, (0, 0, 1.05), smooth=False, parent=root)
    paint_stone_with_moss(op, moss_strength=0.75, seed=2)

    bm_roof = bmesh.new()
    bmesh.ops.create_cone(bm_roof, cap_ends=True, cap_tris=False, segments=6, radius1=0.58, radius2=0.08, depth=0.45)
    or_obj = add_mesh_object("LanternCap", bm_roof, mat_stone, (0, 0, 2.75), smooth=False, parent=root)
    paint_stone_with_moss(or_obj, moss_strength=0.85, seed=3)

    bm_gl = bmesh.new()
    bmesh.ops.create_icosphere(bm_gl, subdivisions=1, radius=0.20)
    add_mesh_object("LanternCore", bm_gl, mat_flame, (0, 0, 2.32), parent=root)
    export_glb("stone_lantern.glb")


if __name__ == "__main__":
    build_temple_of_time()
    build_sheikah_shrine()
    build_sheikah_tower()
    build_stone_bridge()
    build_ruin_arch_and_lantern()
