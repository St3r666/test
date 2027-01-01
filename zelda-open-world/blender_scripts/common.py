import bpy
import bmesh
import math
import os
import random
from mathutils import Vector, Matrix, Euler, noise

OUTPUT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "public", "models")
)
os.makedirs(OUTPUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'


def make_pbr_mat(
    name,
    base_color=(0.7, 0.7, 0.7, 1.0),
    roughness=0.65,
    metallic=0.0,
    emission_color=None,
    emission_strength=0.0,
    use_vertex_color=False,
    double_sided=False,
):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (400, 0)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (0, 0)
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.35

    if use_vertex_color:
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.location = (-280, 120)
        vc.layer_name = "Col"
        nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])

    if emission_color is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = emission_color
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def add_mesh_object(name, bm, material=None, location=(0, 0, 0), rotation=(0, 0, 0), smooth=True, parent=None):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    if material is not None:
        if len(obj.data.materials) == 0:
            obj.data.materials.append(material)
        else:
            obj.data.materials[0] = material

    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True

    if parent is not None:
        obj.parent = parent
    return obj


def create_empty(name, location=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    if parent is not None:
        obj.parent = parent
    return obj


def assign_vertex_colors(obj, color_fn, layer_name="Col"):
    mesh = obj.data
    if not mesh.color_attributes:
        color_attr = mesh.color_attributes.new(name=layer_name, type='BYTE_COLOR', domain='CORNER')
    else:
        color_attr = mesh.color_attributes.get(layer_name) or mesh.color_attributes.new(
            name=layer_name, type='BYTE_COLOR', domain='CORNER'
        )
    mesh.color_attributes.active_color = color_attr

    verts = mesh.vertices
    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            v = verts[mesh.loops[loop_idx].vertex_index]
            c = color_fn(v.co, v.normal)
            color_attr.data[loop_idx].color = (
                max(0.0, min(1.0, c[0])),
                max(0.0, min(1.0, c[1])),
                max(0.0, min(1.0, c[2])),
                1.0,
            )


def weather_bmesh(bm, amplitude=0.04, scale=1.5, seed=0.0, z_bias=0.0):
    bm.normal_update()
    offset = Vector((seed * 13.7, seed * 7.3, seed * 19.1))
    for v in bm.verts:
        p = v.co * scale + offset
        n = noise.noise(p) + 0.5 * noise.noise(p * 2.13) + 0.25 * noise.noise(p * 4.37)
        v.co += v.normal * (n * amplitude)
        if z_bias != 0.0:
            v.co.z += abs(n) * z_bias
    bm.normal_update()


def make_beveled_box_bm(sx, sy, sz, bevel_width=0.04, segments=2, subdivisions=0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if bevel_width > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_width,
            segments=segments,
            affect='EDGES',
            clamp_overlap=True,
        )
    if subdivisions > 0:
        bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=subdivisions, use_grid_fill=True)
    bm.normal_update()
    return bm


def paint_stone_with_moss(
    obj,
    base_rgb=(0.56, 0.54, 0.49),
    dark_rgb=(0.34, 0.33, 0.30),
    moss_rgb=(0.24, 0.42, 0.19),
    moss_strength=0.65,
    noise_scale=0.55,
    seed=1.0,
):
    offset = Vector((seed * 5.3, seed * 11.1, seed * 3.7))

    def color_fn(co, no):
        n1 = 0.5 + 0.5 * noise.noise(co * noise_scale + offset)
        n2 = 0.5 + 0.5 * noise.noise(co * noise_scale * 2.8 + offset * 2.0)
        tone = 0.35 + 0.65 * (0.65 * n1 + 0.35 * n2)
        r = dark_rgb[0] + (base_rgb[0] - dark_rgb[0]) * tone
        g = dark_rgb[1] + (base_rgb[1] - dark_rgb[1]) * tone
        b = dark_rgb[2] + (base_rgb[2] - dark_rgb[2]) * tone

        # Moss accumulates on upward-facing crevices and low bases
        up = max(0.0, no.z)
        moss_mask = max(0.0, (up - 0.42) * 1.75) * (0.4 + 0.6 * n2) * moss_strength
        moss_mask = min(1.0, moss_mask)
        r = r * (1.0 - moss_mask) + moss_rgb[0] * moss_mask
        g = g * (1.0 - moss_mask) + moss_rgb[1] * moss_mask
        b = b * (1.0 - moss_mask) + moss_rgb[2] * moss_mask
        return (r, g, b)

    assign_vertex_colors(obj, color_fn)


def export_glb(filename):
    filepath = os.path.join(OUTPUT_DIR, filename)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
        export_normals=True,
        export_texcoords=True,
        export_attributes=True,
    )
    size_kb = os.path.getsize(filepath) / 1024.0
    print(f"[EXPORTED] {filename} ({size_kb:.1f} KB)")
