"""
KAIJU: TITAN MELEE — Abyssor (Destoroyah-inspired Demonic Crustacean Juggernaut) — V2 Studio Polish
Blender 5.2.2 LTS Headless Production Script (`tools/blender/build_abyssor.py`).

Generates:
  - public/assets/models/titans/abyssor.glb
  - tools/blender/qa/abyssor_qa.png

Target Specs:
  - Height: ~6.4u (64m lore scale), Wingspan: ~8.6u, Z=0.0 grounded, -Y forward, +Z up
  - Polycount: ~14,000 - 18,000 tris (mobile LOD0)
  - Single 1-draw-call baked PBR master material (1024x1024 BaseColor/Normal/ORM + 512x512 Emissive)
  - KAIJU_RIG_V1 skeleton WITH `include_wings=True` + all Socket_* empties + 21 canonical 30 FPS NLA clips
"""

from __future__ import annotations

import math
import os
import sys
from typing import Dict, List, Sequence, Tuple

import bmesh
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_rig as cr

OUT_GLB = os.path.join(PROJECT_ROOT, "public", "assets", "models", "titans", "abyssor.glb")
OUT_QA = os.path.join(SCRIPT_DIR, "qa", "abyssor_qa.png")


# =============================================================================
# BESPOKE DEMONIC CRUSTACEAN MATERIALS V2 (DEEP OBSIDIAN-BURGUNDY + RAZOR PLASMA)
# =============================================================================


def make_chitin_material(
    name: str,
    dark_col: Tuple[float, float, float] = (0.022, 0.005, 0.010),
    mid_col: Tuple[float, float, float] = (0.125, 0.016, 0.028),
    ridge_col: Tuple[float, float, float] = (0.34, 0.052, 0.072),
    metallic: float = 0.20,
    rough_range: Tuple[float, float] = (0.26, 0.52),
    scale_freq: float = 14.0,
    plasma_fissures: float = 0.0,
    fissure_scale: float = 3.6,
    fissure_width: float = 0.016,
) -> bpy.types.Material:
    """
    Deep, sinister, semi-glossy obsidian-burgundy crustacean chitin armor with
    Voronoi carapace micro-relief, dark AO joint grime, crimson specular edges,
    and optional razor-thin subtle crimson-magenta plasma cracks.
    """
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = cr._get_bsdf(mat)
    bsdf.inputs["Metallic"].default_value = metallic

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = scale_freq
    nt.links.new(texcoord.outputs["Object"], vor.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 5.0
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Roughness"].default_value = 0.60
    nt.links.new(texcoord.outputs["Object"], noise.inputs["Vector"])

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 14
    ao.inputs["Distance"].default_value = 0.48

    mix_b = nt.nodes.new("ShaderNodeMix")
    mix_b.data_type = "RGBA"
    mix_b.inputs["A"].default_value = (*dark_col, 1.0)
    mix_b.inputs["B"].default_value = (*mid_col, 1.0)
    nt.links.new(noise.outputs["Fac"], mix_b.inputs["Factor"])

    ramp_pt = nt.nodes.new("ShaderNodeValToRGB")
    ramp_pt.color_ramp.elements[0].position = 0.48
    ramp_pt.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_pt.color_ramp.elements[1].position = 0.565
    ramp_pt.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs["Pointiness"], ramp_pt.inputs["Fac"])

    mix_r = nt.nodes.new("ShaderNodeMix")
    mix_r.data_type = "RGBA"
    mix_r.inputs["B"].default_value = (*ridge_col, 1.0)
    nt.links.new(ramp_pt.outputs["Color"], mix_r.inputs["Factor"])
    nt.links.new(mix_b.outputs["Result"], mix_r.inputs["A"])

    mul_ao = nt.nodes.new("ShaderNodeMix")
    mul_ao.data_type = "RGBA"
    mul_ao.blend_type = "MULTIPLY"
    mul_ao.inputs["Factor"].default_value = 0.62
    nt.links.new(mix_r.outputs["Result"], mul_ao.inputs["A"])
    nt.links.new(ao.outputs["Color"], mul_ao.inputs["B"])
    nt.links.new(mul_ao.outputs["Result"], bsdf.inputs["Base Color"])

    map_r = nt.nodes.new("ShaderNodeMapRange")
    map_r.inputs["To Min"].default_value = rough_range[0]
    map_r.inputs["To Max"].default_value = rough_range[1]
    nt.links.new(noise.outputs["Fac"], map_r.inputs["Value"])
    nt.links.new(map_r.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.56
    bump.inputs["Distance"].default_value = 0.032
    nt.links.new(vor.outputs["Distance"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    if plasma_fissures > 0.0:
        mix_vec = nt.nodes.new("ShaderNodeMix")
        mix_vec.data_type = "VECTOR"
        mix_vec.inputs["Factor"].default_value = 0.22
        nt.links.new(texcoord.outputs["Object"], mix_vec.inputs["A"])
        nt.links.new(noise.outputs["Color"], mix_vec.inputs["B"])

        vor_p = nt.nodes.new("ShaderNodeTexVoronoi")
        vor_p.feature = "DISTANCE_TO_EDGE"
        vor_p.inputs["Scale"].default_value = fissure_scale
        nt.links.new(mix_vec.outputs["Result"], vor_p.inputs["Vector"])

        ramp_p = nt.nodes.new("ShaderNodeValToRGB")
        ramp_p.color_ramp.elements[0].position = 0.0
        ramp_p.color_ramp.elements[0].color = (plasma_fissures, plasma_fissures, plasma_fissures, 1.0)
        ramp_p.color_ramp.elements[1].position = fissure_width
        ramp_p.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
        nt.links.new(vor_p.outputs["Distance"], ramp_p.inputs["Fac"])

        ramp_m = nt.nodes.new("ShaderNodeValToRGB")
        ramp_m.color_ramp.elements[0].position = 0.45
        ramp_m.color_ramp.elements[0].color = (0.08, 0.08, 0.08, 1.0)
        ramp_m.color_ramp.elements[1].position = 0.72
        ramp_m.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(noise.outputs["Fac"], ramp_m.inputs["Fac"])

        mul_em = nt.nodes.new("ShaderNodeMath")
        mul_em.operation = "MULTIPLY"
        nt.links.new(ramp_p.outputs["Color"], mul_em.inputs[0])
        nt.links.new(ramp_m.outputs["Color"], mul_em.inputs[1])

        bsdf.inputs["Emission Color"].default_value = (1.0, 0.04, 0.28, 1.0)
        nt.links.new(mul_em.outputs["Value"], bsdf.inputs["Emission Strength"])

    return mat


def make_demon_wing_membrane_material(name: str) -> bpy.types.Material:
    """
    Menacing deep blood-burgundy & obsidian demon bat-wing membrane with
    RAZOR-THIN glowing crimson-magenta plasma veins (92% dark crimson leather!).
    """
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = cr._get_bsdf(mat)
    bsdf.inputs["Metallic"].default_value = 0.08

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.15, 2.3, 1.6)
    nt.links.new(texcoord.outputs["Object"], mapping.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.0
    noise.inputs["Detail"].default_value = 7.0
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

    noise_cluster = nt.nodes.new("ShaderNodeTexNoise")
    noise_cluster.inputs["Scale"].default_value = 1.5
    noise_cluster.inputs["Detail"].default_value = 4.0
    nt.links.new(texcoord.outputs["Object"], noise_cluster.inputs["Vector"])

    mix_v = nt.nodes.new("ShaderNodeMix")
    mix_v.data_type = "VECTOR"
    mix_v.inputs["Factor"].default_value = 0.26
    nt.links.new(mapping.outputs["Vector"], mix_v.inputs["A"])
    nt.links.new(noise.outputs["Color"], mix_v.inputs["B"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 2.9
    nt.links.new(mix_v.outputs["Result"], vor.inputs["Vector"])

    # Razor-thin glowing crimson-magenta vein cracks!
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.85, 0.85, 0.85, 1.0)
    ramp.color_ramp.elements[1].position = 0.018
    ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(vor.outputs["Distance"], ramp.inputs["Fac"])

    ramp_c = nt.nodes.new("ShaderNodeValToRGB")
    ramp_c.color_ramp.elements[0].position = 0.38
    ramp_c.color_ramp.elements[0].color = (0.14, 0.14, 0.14, 1.0)
    ramp_c.color_ramp.elements[1].position = 0.68
    ramp_c.color_ramp.elements[1].color = (0.85, 0.85, 0.85, 1.0)
    nt.links.new(noise_cluster.outputs["Fac"], ramp_c.inputs["Fac"])

    mul_v = nt.nodes.new("ShaderNodeMath")
    mul_v.operation = "MULTIPLY"
    nt.links.new(ramp.outputs["Color"], mul_v.inputs[0])
    nt.links.new(ramp_c.outputs["Color"], mul_v.inputs[1])

    mix_leather = nt.nodes.new("ShaderNodeMix")
    mix_leather.data_type = "RGBA"
    mix_leather.inputs["A"].default_value = (0.026, 0.005, 0.011, 1.0)
    mix_leather.inputs["B"].default_value = (0.165, 0.018, 0.032, 1.0)
    nt.links.new(noise.outputs["Fac"], mix_leather.inputs["Factor"])

    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    mix_col.inputs["B"].default_value = (0.95, 0.06, 0.30, 1.0)
    nt.links.new(mul_v.outputs["Value"], mix_col.inputs["Factor"])
    nt.links.new(mix_leather.outputs["Result"], mix_col.inputs["A"])
    nt.links.new(mix_col.outputs["Result"], bsdf.inputs["Base Color"])

    bsdf.inputs["Emission Color"].default_value = (1.0, 0.05, 0.30, 1.0)
    nt.links.new(mul_v.outputs["Value"], bsdf.inputs["Emission Strength"])

    bsdf.inputs["Roughness"].default_value = 0.44
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.68
    bump.inputs["Distance"].default_value = 0.032
    nt.links.new(vor.outputs["Distance"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_laser_horn_material(name: str) -> bpy.types.Material:
    """Blazing golden-crimson crystalline forehead Laser Horn (Destoroyah centerpiece!)."""
    return cr.make_dorsal_crystal_material(
        name,
        base_color=(0.45, 0.08, 0.03),
        tip_color=(1.0, 0.78, 0.20),
        emit_color=(1.0, 0.46, 0.04),
        emit_strength=3.8,
        roughness=0.20,
    )


def make_dark_bone_material(name: str) -> bpy.types.Material:
    """Obsidian-stained aged bone/ivory for claws, fangs, and mandibles."""
    return cr.make_keratin_material(
        name,
        tip_color=(0.76, 0.64, 0.52),
        root_color=(0.08, 0.022, 0.028),
        roughness=0.34,
    )


# =============================================================================
# CUSTOM SCULPTURAL HELPERS FOR ABYSSOR V2
# =============================================================================


def create_curved_horn(
    name: str,
    base_pos: Sequence[float],
    direction: Sequence[float],
    length: float,
    rx: float,
    ry: float,
    curve_dir: Sequence[float],
    curve_amt: float = 0.26,
    rings: int = 6,
    ring_verts: int = 8,
    blade_flat: bool = False,
) -> bpy.types.Object:
    p0 = Vector(base_pos)
    d = Vector(direction).normalized()
    c = Vector(curve_dir)
    c = c - d * c.dot(d)
    if c.length < 1e-4:
        c = Vector((0.0, 0.0, 1.0))
    c.normalize()

    secs = []
    for i in range(rings):
        t = i / float(rings - 1)
        scale = (1.0 - t) ** 1.12 + 0.025
        pos = p0 + d * (length * t) + c * (length * curve_amt * (t ** 1.75))
        tang = (d + c * (curve_amt * 1.75 * max(t, 0.05) ** 0.75)).normalized()
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(tang)
        secs.append((pos, rx * scale, ry * scale, q.to_euler("XYZ")))

    def _prof(ang: float, t: float, idx: int) -> Tuple[float, float]:
        if blade_flat:
            return (0.62 + 0.38 * abs(math.cos(ang)), 1.28)
        return (1.0 + 0.08 * math.cos(ang * 4.0), 1.0)

    return cr.create_lofted_tube(name, secs, ring_verts=ring_verts, cap_start=True, cap_end=True, profile_fn=_prof, smooth=True)


def create_tapered_crab_plate(
    name: str,
    center: Sequence[float],
    width: float,
    depth: float,
    height: float,
    curve_back: float = 0.28,
    chevron_dip: float = 0.14,
    rot_euler: Sequence[float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    """
    Organic tapered, diamond/chevron crustacean carapace shell plate (for sleek
    segmented lobster shoulder pauldrons, V-taper waist bands, and shin greaves —
    ZERO flat rectangular skirt or barrel-hoop silhouettes!).
    """
    bm = bmesh.new()
    nu = 9
    nv = 4
    outer_g: List[List[bmesh.types.BMVert]] = []
    inner_g: List[List[bmesh.types.BMVert]] = []

    for iv in range(nv):
        v = iv / float(nv - 1)  # 0 = bottom tip, 1 = top edge
        # Organic almond/chevron height taper toward left & right ends!
        row_o, row_i = [], []
        for iu in range(nu):
            u = (iu / float(nu - 1)) * 2.0 - 1.0  # -1..1
            au = abs(u)
            edge_taper = max(0.18, 1.0 - 0.78 * (au ** 1.7))
            x = u * width * 0.5
            # Swept arch curving smoothly around the body
            y = -depth * 0.5 * (1.0 - 0.65 * (au ** 1.8)) + curve_back * (au ** 1.7)
            # Bold center ridge keel + downward chevron point at center!
            keel_y = -0.09 * ((1.0 - au) ** 2.0)
            z = ((v - 0.5) * height * edge_taper) - chevron_dip * (1.0 - au) * (1.0 - v * 0.4)
            thick = 0.11 * edge_taper + 0.03
            row_o.append(bm.verts.new((x, y + keel_y, z)))
            row_i.append(bm.verts.new((x * 0.90, y + thick, z * 0.92)))
        outer_g.append(row_o)
        inner_g.append(row_i)

    for iv in range(nv - 1):
        for iu in range(nu - 1):
            bm.faces.new((outer_g[iv][iu], outer_g[iv][iu + 1], outer_g[iv + 1][iu + 1], outer_g[iv + 1][iu]))
            bm.faces.new((inner_g[iv][iu], inner_g[iv + 1][iu], inner_g[iv + 1][iu + 1], inner_g[iv][iu + 1]))
    for iv in range(nv - 1):
        bm.faces.new((outer_g[iv][0], outer_g[iv + 1][0], inner_g[iv + 1][0], inner_g[iv][0]))
        bm.faces.new((outer_g[iv][nu - 1], inner_g[iv][nu - 1], inner_g[iv + 1][nu - 1], outer_g[iv + 1][nu - 1]))
    for iu in range(nu - 1):
        bm.faces.new((outer_g[0][iu], inner_g[0][iu], inner_g[0][iu + 1], outer_g[0][iu + 1]))
        bm.faces.new((outer_g[nv - 1][iu], outer_g[nv - 1][iu + 1], inner_g[nv - 1][iu + 1], inner_g[nv - 1][iu]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = tuple(center)
    obj.rotation_euler = tuple(rot_euler)
    cr.apply_all_transforms(obj)
    cr.set_smooth_shading(obj, True)
    return obj


def assign_wing_chain_weights(
    obj: bpy.types.Object,
    side: str,
    x_root: float,
    x_apex: float,
    x_mid: float,
    x_tip: float,
) -> None:
    b0 = "Chest"
    b1 = f"Wing_{side}_01"
    b2 = f"Wing_{side}_02"
    b3 = f"Wing_{side}_03"
    b4 = f"WingTip_{side}"

    obj.vertex_groups.clear()
    vgs = {bn: obj.vertex_groups.new(name=bn) for bn in (b0, b1, b2, b3, b4)}

    for v in obj.data.vertices:
        ax = abs(v.co.x)
        weights: Dict[str, float] = {}
        if ax <= x_root + 0.22:
            t = max(0.0, min(1.0, (ax - (x_root - 0.15)) / 0.37))
            weights[b0] = 1.0 - t * 0.78
            weights[b1] = t * 0.78
        elif ax <= x_apex:
            t = (ax - x_root) / max(x_apex - x_root, 1e-4)
            weights[b1] = 1.0 - 0.35 * (t ** 2)
            weights[b2] = 0.35 * (t ** 2)
        elif ax <= x_mid:
            t = (ax - x_apex) / max(x_mid - x_apex, 1e-4)
            weights[b1] = max(0.0, 0.35 * (1.0 - t))
            weights[b2] = 0.65 + 0.18 * (1.0 - t) - 0.35 * (t ** 2)
            weights[b3] = 0.35 * (t ** 2)
        elif ax <= x_tip:
            t = (ax - x_mid) / max(x_tip - x_mid, 1e-4)
            weights[b2] = max(0.0, 0.25 * (1.0 - t))
            weights[b3] = 0.75 * (1.0 - 0.55 * t)
            weights[b4] = 0.55 * t
        else:
            weights[b3] = 0.25
            weights[b4] = 0.75

        tot = sum(weights.values()) or 1.0
        for bn, w in weights.items():
            if w / tot > 0.01:
                vgs[bn].add([v.index], w / tot, "REPLACE")


def create_demonic_bat_wing(
    side: str,
    mat_chitin: bpy.types.Material,
    mat_membrane: bpy.types.Material,
    mat_bone: bpy.types.Material,
    mat_plasma: bpy.types.Material,
) -> List[bpy.types.Object]:
    """Towering ragged dark crimson-obsidian demonic bat-wing with fine plasma veins."""
    sx = 1.0 if side == "L" else -1.0
    wparts: List[bpy.types.Object] = []

    p_sh = Vector((0.88 * sx, 0.44, 4.46))
    p_el = Vector((1.72 * sx, 0.76, 5.48))
    p_ap = Vector((2.54 * sx, 0.60, 6.32))  # soaring horned demon wing apex!
    p_m1 = Vector((3.52 * sx, 0.88, 5.76))
    p_m2 = Vector((4.18 * sx, 1.24, 4.78))
    p_tp = Vector((4.52 * sx, 1.62, 3.55))

    x_root, x_apex, x_mid, x_tip = 0.88, 2.54, 3.52, 4.28

    def _eval_lead(u: float) -> Vector:
        pts = [p_sh, p_el, p_ap, p_m1, p_m2, p_tp]
        sf = u * (len(pts) - 1)
        i = min(len(pts) - 2, int(sf))
        return pts[i].lerp(pts[i + 1], sf - i)

    def _eval_trail(u: float) -> Vector:
        p_flank = Vector((0.78 * sx, 0.68, 2.48))
        p_t1 = Vector((1.68 * sx, 1.06, 2.16))
        p_t2 = Vector((2.68 * sx, 1.32, 2.24))
        p_t3 = Vector((3.64 * sx, 1.50, 2.70))
        pts = [p_flank, p_t1, p_t2, p_t3, p_tp]
        sf = u * (len(pts) - 1)
        i = min(len(pts) - 2, int(sf))
        base = pts[i].lerp(pts[i + 1], sf - i)
        scallop = abs(math.sin(u * math.pi * 4.0))
        ragged = 0.08 * math.sin(u * math.pi * 19.0) ** 2
        lead = _eval_lead(u)
        return base.lerp(lead, (0.58 * (scallop ** 1.08) + ragged) * (1.0 - 0.35 * u) * 0.56)

    nu = 27
    nv = 9
    bm = bmesh.new()
    top_g: List[List[bmesh.types.BMVert]] = []
    bot_g: List[List[bmesh.types.BMVert]] = []

    for iu in range(nu):
        u = iu / float(nu - 1)
        pl = _eval_lead(u)
        pt = _eval_trail(u)
        rt, rb = [], []
        for iv in range(nv):
            v = iv / float(nv - 1)
            pos = pl.lerp(pt, v)
            billow = 0.22 * math.sin(v * math.pi) * (1.0 - 0.35 * u)
            pos.y += -billow * 0.72
            pos.z += billow * 0.45
            thick = 0.044 * (1.0 - 0.65 * v) * (1.0 - 0.4 * u) + 0.013
            off = Vector((0.0, -thick * 0.8, thick * 0.6))
            rt.append(bm.verts.new(pos + off))
            rb.append(bm.verts.new(pos - off))
        top_g.append(rt)
        bot_g.append(rb)

    for iu in range(nu - 1):
        for iv in range(nv - 1):
            bm.faces.new((top_g[iu][iv], top_g[iu + 1][iv], top_g[iu + 1][iv + 1], top_g[iu][iv + 1]))
            bm.faces.new((bot_g[iu][iv], bot_g[iu][iv + 1], bot_g[iu + 1][iv + 1], bot_g[iu + 1][iv]))
    for iu in range(nu - 1):
        bm.faces.new((top_g[iu][0], bot_g[iu][0], bot_g[iu + 1][0], top_g[iu + 1][0]))
        bm.faces.new((top_g[iu][nv - 1], top_g[iu + 1][nv - 1], bot_g[iu + 1][nv - 1], bot_g[iu][nv - 1]))
    for iv in range(nv - 1):
        bm.faces.new((top_g[0][iv], top_g[0][iv + 1], bot_g[0][iv + 1], bot_g[0][iv]))
        bm.faces.new((top_g[nu - 1][iv], bot_g[nu - 1][iv], bot_g[nu - 1][iv + 1], top_g[nu - 1][iv + 1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mm = bpy.data.meshes.new(f"Abyssor_WingMembrane_{side}")
    bm.to_mesh(mm)
    bm.free()
    mem_obj = bpy.data.objects.new(f"Abyssor_WingMembrane_{side}", mm)
    bpy.context.collection.objects.link(mem_obj)
    cr.set_smooth_shading(mem_obj, True)
    cr.assign_material(mem_obj, mat_membrane)
    assign_wing_chain_weights(mem_obj, side, x_root, x_apex, x_mid, x_tip)
    wparts.append(mem_obj)

    lead_pts = [
        (p_sh, 0.30),
        (p_el, 0.25),
        (p_ap, 0.26),
        (p_m1, 0.17),
        (p_m2, 0.12),
        (p_tp, 0.045),
    ]
    l_secs = []
    for i, (pt, rad) in enumerate(lead_pts):
        nxt = lead_pts[min(i + 1, len(lead_pts) - 1)][0]
        prv = lead_pts[max(i - 1, 0)][0]
        tang = (nxt - prv).normalized()
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(tang)
        l_secs.append((pt, rad, rad * 1.14, q.to_euler("XYZ")))
    arm_obj = cr.create_lofted_tube(f"Abyssor_WingArm_{side}", l_secs, ring_verts=9, smooth=True)
    cr.assign_material(arm_obj, mat_chitin)
    assign_wing_chain_weights(arm_obj, side, x_root, x_apex, x_mid, x_tip)
    wparts.append(arm_obj)

    for idx, uf in enumerate((0.25, 0.50, 0.75)):
        p_st = p_ap.lerp(_eval_lead(uf), 0.30 if idx != 0 else 0.0)
        p_en = _eval_trail(uf) + Vector((0.08 * sx, 0.05, -0.22))
        p_md = p_st.lerp(p_en, 0.5) + Vector((0.0, -0.14, 0.08))
        pts_r = [(p_st, 0.086 - idx * 0.01), (p_md, 0.056 - idx * 0.006), (p_en, 0.018)]
        r_secs = []
        for k, (pt, r) in enumerate(pts_r):
            tng = (pts_r[min(k + 1, 2)][0] - pts_r[max(k - 1, 0)][0]).normalized()
            q = Vector((0.0, 0.0, 1.0)).rotation_difference(tng)
            r_secs.append((pt, r, r, q.to_euler("XYZ")))
        rib = cr.create_lofted_tube(f"Abyssor_WingRib_{side}_{idx}", r_secs, ring_verts=7, smooth=True)
        cr.assign_material(rib, mat_chitin)
        assign_wing_chain_weights(rib, side, x_root, x_apex, x_mid, x_tip)
        wparts.append(rib)

        # Razor-sharp glowing plasma vein along each wing rib
        v_secs = []
        for k, (pt, r) in enumerate([(p_st + Vector((0, -0.055, 0)), 0.020), (p_md + Vector((0, -0.045, 0)), 0.016), (p_en + Vector((0, -0.02, 0.14)), 0.008)]):
            tng = (pts_r[min(k + 1, 2)][0] - pts_r[max(k - 1, 0)][0]).normalized()
            q = Vector((0.0, 0.0, 1.0)).rotation_difference(tng)
            v_secs.append((pt, r, r, q.to_euler("XYZ")))
        vein = cr.create_lofted_tube(f"Abyssor_WingPlasmaVein_{side}_{idx}", v_secs, ring_verts=6, smooth=True)
        cr.assign_material(vein, mat_plasma)
        assign_wing_chain_weights(vein, side, x_root, x_apex, x_mid, x_tip)
        wparts.append(vein)

    # Colossal Demon Wing-Apex Horn Spurs
    for hi, (off, dvec, ln) in enumerate([
        (Vector((0.0, -0.04, 0.08)), (0.28 * sx, -0.42, 0.86), 0.80),
        (Vector((0.16 * sx, -0.02, 0.04)), (0.58 * sx, -0.35, 0.74), 0.58),
    ]):
        wh = create_curved_horn(
            f"Abyssor_WingApexHorn_{side}_{hi}",
            p_ap + off,
            dvec,
            length=ln,
            rx=0.10 - hi * 0.02,
            ry=0.12 - hi * 0.02,
            curve_dir=(0.15 * sx, -0.78, 0.60),
            curve_amt=0.30,
            rings=5,
            ring_verts=7,
        )
        cr.assign_material(wh, mat_bone)
        cr.assign_rigid_part_bone(wh, f"Wing_{side}_02")
        wparts.append(wh)

    return wparts


# =============================================================================
# MAIN BUILD PIPELINE FOR ABYSSOR V2
# =============================================================================


def build_abyssor() -> None:
    cr.reset_scene()
    print("[abyssor] Building Abyssor V2 (Demonic Crustacean Juggernaut)...")

    # -------------------------------------------------------------------------
    # 1. DEEP OBSIDIAN-BURGUNDY CHITIN + CONTROLLED PLASMA GLOW MATERIALS
    # -------------------------------------------------------------------------
    mat_chitin = make_chitin_material(
        "Abyssor_Chitin",
        dark_col=(0.020, 0.004, 0.009),
        mid_col=(0.115, 0.015, 0.026),
        ridge_col=(0.30, 0.048, 0.068),
        metallic=0.18,
        rough_range=(0.28, 0.54),
        scale_freq=15.0,
        plasma_fissures=0.0,
    )
    mat_armor_obsidian = make_chitin_material(
        "Abyssor_ObsidianCarapace",
        dark_col=(0.014, 0.004, 0.008),
        mid_col=(0.075, 0.011, 0.020),
        ridge_col=(0.24, 0.036, 0.056),
        metallic=0.28,
        rough_range=(0.20, 0.44),
        scale_freq=11.0,
        plasma_fissures=0.55,
        fissure_scale=3.8,
        fissure_width=0.013,  # razor-fine dark obsidian plasma hairline cracks!
    )
    mat_membrane = make_demon_wing_membrane_material("Abyssor_WingMembrane")
    mat_laser_horn = make_laser_horn_material("Abyssor_LaserHorn")
    mat_bone = make_dark_bone_material("Abyssor_BoneSpike")
    mat_core = cr.make_emissive_optic_material("Abyssor_ChestCore", color=(1.0, 0.06, 0.42), strength=4.2)
    mat_eye = cr.make_eye_material("Abyssor_DemonEye", iris_color=(1.0, 0.58, 0.04), emit_strength=4.4)

    # -------------------------------------------------------------------------
    # 2. COLOSSAL BROAD-SHOULDERED DEMON JUGGERNAUT BODY (METABALLS)
    # -------------------------------------------------------------------------
    mb = cr.MetaballSculptor("Abyssor_Body", resolution=0.092, threshold=0.62)

    # Heroic V-taper demonic juggernaut torso (massive broad chest tapering to armored waist!)
    mb.add_ellipsoid((0.0,  0.24, 2.48), (1.10, 0.90, 0.80), rot_euler=(-0.10, 0.0, 0.0))   # pelvis
    mb.add_ellipsoid((0.0,  0.08, 3.28), (0.98, 0.84, 0.84), rot_euler=(-0.12, 0.0, 0.0))   # sculpted V-taper abdomen
    mb.add_ellipsoid((0.0, -0.14, 4.26), (1.54, 1.10, 1.06), rot_euler=(-0.10, 0.0, 0.0))   # colossal broad juggernaut chest!
    mb.add_mirrored_ellipsoid((1.24, -0.14, 4.62), (0.72, 0.70, 0.62), rot_euler=(0.0, -0.22, 0.0))  # colossal demon shoulders
    mb.add_ellipsoid((0.0,  0.28, 4.68), (1.24, 0.76, 0.72), rot_euler=(0.15, 0.0, 0.0))    # towering demon trapezius ridge

    # Carve deep recessed sternum cavity for the glowing magenta plasma reactor core!
    mb.add_ellipsoid((0.0, -1.14, 4.20), (0.44, 0.30, 0.46), negative=True)

    # Thick armored bull-neck & demonic crustacean head
    mb.add_limb_chain([
        ((0.0, -0.24, 4.90), 0.70),
        ((0.0, -0.44, 5.30), 0.56),
        ((0.0, -0.64, 5.62), 0.50),
    ], samples_per_seg=3, scale_xy=(1.14, 0.98))

    mb.add_ellipsoid((0.0, -0.80, 5.74), (0.52, 0.54, 0.46), rot_euler=(0.08, 0.0, 0.0))
    mb.add_ellipsoid((0.0, -1.24, 5.66), (0.39, 0.44, 0.27), rot_euler=(0.14, 0.0, 0.0))
    mb.add_mirrored_ellipsoid((0.36, -1.04, 5.92), (0.22, 0.32, 0.14), rot_euler=(0.14, -0.28, 0.22))  # fierce overhanging brow
    mb.add_mirrored_ellipsoid((0.48, -0.84, 5.56), (0.24, 0.30, 0.24))
    mb.add_mirrored_ellipsoid((0.34, -1.10, 5.75), (0.14, 0.15, 0.11), negative=True)
    mb.add_ellipsoid((0.0, -1.24, 5.34), (0.34, 0.42, 0.20), negative=True)

    # Beefed-up armored juggernaut arms, muscular forearms & heavy fists!
    mb.add_limb_chain([
        ((1.44, -0.18, 4.48), 0.58),
        ((1.82, -0.46, 3.68), 0.50),
        ((1.74, -1.02, 3.04), 0.45),
        ((1.52, -1.46, 2.74), 0.36),
    ], samples_per_seg=3, scale_xy=(1.08, 1.04), mirror_x=True)
    mb.add_mirrored_ellipsoid((1.48, -1.62, 2.66), (0.38, 0.40, 0.26), rot_euler=(0.2, 0.0, -0.15))

    # Colossal pillar thunder-thighs, muscular shins & massive grounded demon feet!
    mb.add_mirrored_ellipsoid((1.02, 0.24, 2.34), (0.72, 0.80, 0.84), rot_euler=(0.16, 0.0, 0.05))
    mb.add_limb_chain([
        ((1.06,  0.18, 2.12), 0.64),
        ((1.08, -0.12, 1.24), 0.52),
        ((1.06,  0.12, 0.42), 0.44),
    ], samples_per_seg=3, scale_xy=(1.08, 1.14), mirror_x=True)
    mb.add_mirrored_ellipsoid((1.06,  0.00, 0.24), (0.50, 0.68, 0.26))
    mb.add_mirrored_ellipsoid((0.76, -0.56, 0.19), (0.19, 0.36, 0.18))
    mb.add_mirrored_ellipsoid((1.06, -0.64, 0.19), (0.20, 0.40, 0.18))
    mb.add_mirrored_ellipsoid((1.36, -0.54, 0.19), (0.19, 0.36, 0.18))

    # Heavy segmented scorpion-lobster muscular tail
    mb.add_limb_chain([
        ((0.0, 0.92, 2.26), 0.82),
        ((0.0, 1.76, 1.84), 0.64),
        ((0.0, 2.66, 1.44), 0.50),
        ((0.0, 3.58, 1.10), 0.39),
        ((0.0, 4.52, 0.86), 0.30),
        ((0.0, 5.42, 0.76), 0.24),
    ], samples_per_seg=3, scale_xy=(1.14, 0.96))

    body_obj = mb.to_mesh(voxel_size=0.064, smooth_iters=6, smooth_factor=0.5)
    cr.apply_organic_displacement(
        body_obj,
        subsurf_levels=1,
        voronoi_scale=0.22,
        voronoi_strength=0.026,
        fold_scale=0.48,
        fold_strength=0.032,
        grain_scale=0.10,
        grain_strength=0.008,
    )
    cr.decimate_to_target(body_obj, target_tris=5600)
    cr.assign_material(body_obj, mat_chitin)

    min_z_body = min(v.co.z for v in body_obj.data.vertices)
    for v in body_obj.data.vertices:
        if v.co.z < min_z_body + 0.05:
            v.co.z = min_z_body
    body_obj.data.update()

    # Separate articulated Lower Jaw weighted cleanly to `Jaw`
    mb_j = cr.MetaballSculptor("Abyssor_LowerJaw", resolution=0.058, threshold=0.6)
    mb_j.add_ellipsoid((0.0, -0.96, 5.34), (0.37, 0.35, 0.18), rot_euler=(0.12, 0.0, 0.0))
    mb_j.add_ellipsoid((0.0, -1.28, 5.26), (0.29, 0.34, 0.15), rot_euler=(0.18, 0.0, 0.0))
    mb_j.add_ellipsoid((0.0, -1.18, 5.42), (0.22, 0.30, 0.12), negative=True)
    jaw_obj = mb_j.to_mesh(voxel_size=0.048, smooth_iters=5, smooth_factor=0.5)
    cr.decimate_to_target(jaw_obj, target_tris=460)
    cr.assign_material(jaw_obj, mat_chitin)
    cr.assign_rigid_part_bone(jaw_obj, "Jaw")

    parts: List[bpy.types.Object] = [body_obj, jaw_obj]

    # -------------------------------------------------------------------------
    # 3. COLOSSAL WINGED HORNED HEAD CREST (NO HAT!), GOLDEN LASER HORN & MANDIBLES
    # -------------------------------------------------------------------------
    # ICONIC GLOWING GOLDEN-CRIMSON FOREHEAD LASER HORN!
    laser_horn = create_curved_horn(
        "Abyssor_ForeheadLaserHorn",
        base_pos=(0.0, -1.12, 5.90),
        direction=(0.0, -0.66, 0.75),
        length=1.46,
        rx=0.115,
        ry=0.23,
        curve_dir=(0.0, 0.55, 0.84),
        curve_amt=0.26,
        rings=7,
        ring_verts=8,
        blade_flat=True,
    )
    cr.assign_material(laser_horn, mat_laser_horn)
    cr.assign_rigid_part_bone(laser_horn, "Head")
    parts.append(laser_horn)

    # Sculpted V-swept Armored Demon-Samurai Brow Crest Plates (sweeping seamlessly back into the crown horns!)
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        # Sweeping sculpted cranial brow-crest blade flaring back from temples!
        brow_crest = create_curved_horn(
            f"Abyssor_BrowCrestBlade_{side}",
            base_pos=(0.14 * sx, -1.04, 5.96),
            direction=(0.56 * sx, 0.62, 0.55),
            length=1.08,
            rx=0.12,
            ry=0.26,
            curve_dir=(0.25 * sx, 0.35, 0.90),
            curve_amt=0.22,
            rings=6,
            ring_verts=7,
            blade_flat=True,
        )
        cr.assign_material(brow_crest, mat_armor_obsidian)
        cr.assign_rigid_part_bone(brow_crest, "Head")
        parts.append(brow_crest)

        # Colossal 3-pair Multi-Pronged Demon Crustacean Crown Horns!
        crest_specs = [
            (0.26, -0.78, 6.06, (0.40, 0.48, 0.78), 1.44, 0.135, 0.18, (0.25, -0.45, 0.85)),
            (0.46, -0.76, 5.86, (0.78, 0.46, 0.42), 1.24, 0.125, 0.16, (0.35, -0.55, 0.75)),
            (0.48, -0.78, 5.56, (0.88, 0.44, 0.06), 0.90, 0.100, 0.12, (0.40, -0.60, 0.65)),
        ]
        for hi, (cx, cy, cz, dxyz, ln, rx, ry, cdir) in enumerate(crest_specs):
            ch = create_curved_horn(
                f"Abyssor_HeadCrestHorn_{side}_{hi}",
                (cx * sx, cy, cz),
                (dxyz[0] * sx, dxyz[1], dxyz[2]),
                length=ln,
                rx=rx,
                ry=ry,
                curve_dir=(cdir[0] * sx, cdir[1], cdir[2]),
                curve_amt=0.28,
                rings=6,
                ring_verts=7,
            )
            cr.assign_material(ch, mat_armor_obsidian if hi == 0 else mat_bone)
            cr.assign_rigid_part_bone(ch, "Head")
            parts.append(ch)

        # Articulated Jagged Crustacean Mandibles flanking the mouth!
        mand_up = create_curved_horn(
            f"Abyssor_MandibleUpper_{side}",
            (0.36 * sx, -1.04, 5.48),
            (0.35 * sx, -0.92, -0.18),
            length=0.60,
            rx=0.088,
            ry=0.072,
            curve_dir=(-0.92 * sx, -0.35, -0.15),
            curve_amt=0.45,
            rings=5,
            ring_verts=7,
        )
        cr.assign_material(mand_up, mat_bone)
        cr.assign_rigid_part_bone(mand_up, "Head")
        parts.append(mand_up)

        mand_lo = create_curved_horn(
            f"Abyssor_MandibleLower_{side}",
            (0.30 * sx, -1.08, 5.26),
            (0.42 * sx, -0.88, 0.22),
            length=0.48,
            rx=0.074,
            ry=0.062,
            curve_dir=(-0.90 * sx, -0.30, 0.30),
            curve_amt=0.42,
            rings=5,
            ring_verts=7,
        )
        cr.assign_material(mand_lo, mat_bone)
        cr.assign_rigid_part_bone(mand_lo, "Jaw")
        parts.append(mand_lo)

        # Deeply recessed fierce glowing demon slit eyes!
        bm_e = bmesh.new()
        bmesh.ops.create_uvsphere(bm_e, u_segments=10, v_segments=8, radius=0.072)
        me = bpy.data.meshes.new(f"Abyssor_Eye_{side}")
        bm_e.to_mesh(me)
        bm_e.free()
        eye = bpy.data.objects.new(f"Abyssor_Eye_{side}", me)
        bpy.context.collection.objects.link(eye)
        eye.location = (0.31 * sx, -1.14, 5.75)
        eye.scale = (0.65, 1.15, 0.62)
        eye.rotation_euler = (0.0, 0.25 * sx, -0.22 * sx)
        cr.apply_all_transforms(eye)
        cr.set_smooth_shading(eye, True)
        cr.assign_material(eye, mat_eye)
        cr.assign_rigid_part_bone(eye, "Head")
        parts.append(eye)

    # Sharp predatory dental fangs
    for i in range(6):
        t = i / 5.0
        yf = -1.46 + t * 0.40
        xf = 0.08 + 0.19 * (t ** 0.78)
        boost = 1.38 if i in (1, 2) else 0.92
        for sx in (1.0, -1.0):
            uf = cr.create_curved_fang(f"Abyssor_UFang_{i}_{sx}", length=0.145 * boost, base_radius=0.030 * boost, point_down=True)
            uf.location = (xf * sx, yf, 5.47 + 0.04 * t)
            cr.apply_all_transforms(uf)
            cr.assign_material(uf, mat_bone)
            cr.assign_rigid_part_bone(uf, "Head")
            parts.append(uf)
            if i < 5:
                lf = cr.create_curved_fang(f"Abyssor_LFang_{i}_{sx}", length=0.125 * boost, base_radius=0.026 * boost, point_down=False)
                lf.location = ((xf - 0.02) * sx, yf + 0.03, 5.31 + 0.04 * t)
                cr.apply_all_transforms(lf)
                cr.assign_material(lf, mat_bone)
                cr.assign_rigid_part_bone(lf, "Jaw")
                parts.append(lf)

    # -------------------------------------------------------------------------
    # 4. GLOWING MAGENTA-CRIMSON CHEST CORE + SLEEK TAPERED CRUSTACEAN ARMOR
    # -------------------------------------------------------------------------
    bm_c = bmesh.new()
    bmesh.ops.create_icosphere(bm_c, subdivisions=2, radius=0.40)
    mc = bpy.data.meshes.new("Abyssor_ChestCore")
    bm_c.to_mesh(mc)
    bm_c.free()
    core_obj = bpy.data.objects.new("Abyssor_ChestCore", mc)
    bpy.context.collection.objects.link(core_obj)
    core_obj.location = (0.0, -1.06, 4.20)
    core_obj.scale = (0.86, 0.52, 1.08)
    cr.apply_all_transforms(core_obj)
    cr.set_smooth_shading(core_obj, False)
    cr.assign_material(core_obj, mat_core)
    cr.assign_rigid_part_bone(core_obj, "Chest")
    parts.append(core_obj)

    # Armored obsidian chitin chest rib frame cradling the glowing sternum core
    for sx in (1.0, -1.0):
        for ri, (rz, ry, rlen) in enumerate([(4.58, -1.00, 0.78), (4.20, -1.08, 0.84), (3.82, -0.98, 0.70)]):
            rib_c = create_curved_horn(
                f"Abyssor_ChestRib_{sx}_{ri}",
                (0.28 * sx, ry, rz),
                (0.86 * sx, 0.42, 0.24 - ri * 0.16),
                length=rlen,
                rx=0.12,
                ry=0.15,
                curve_dir=(0.15 * sx, 0.94, 0.25),
                curve_amt=0.32,
                rings=5,
                ring_verts=7,
            )
            cr.assign_material(rib_c, mat_armor_obsidian)
            cr.assign_rigid_part_bone(rib_c, "Chest")
            parts.append(rib_c)

        # Glowing magenta-crimson plasma gill vents flanking the chest ribs!
        for gi, gz in enumerate((4.38, 4.02)):
            bm_g = bmesh.new()
            bmesh.ops.create_icosphere(bm_g, subdivisions=1, radius=0.115)
            mg = bpy.data.meshes.new(f"Abyssor_PlasmaGill_{sx}_{gi}")
            bm_g.to_mesh(mg)
            bm_g.free()
            gill = bpy.data.objects.new(f"Abyssor_PlasmaGill_{sx}_{gi}", mg)
            bpy.context.collection.objects.link(gill)
            gill.location = (0.72 * sx, -0.94, gz)
            gill.scale = (1.55, 0.45, 0.38)
            gill.rotation_euler = (0.0, -0.18 * sx, 0.45 * sx)
            cr.apply_all_transforms(gill)
            cr.assign_material(gill, mat_core)
            cr.assign_rigid_part_bone(gill, "Chest")
            parts.append(gill)

    # SLEEK V-TAPERED CHEVRON CRUSTACEAN ABDOMEN & NECK PLATES (hugging waist tightly!)
    for idx, (ay, az, w, d, h, bn) in enumerate([
        (-0.84, 3.48, 1.72, 0.34, 0.36, "Spine_02"),
        (-0.74, 3.12, 1.54, 0.32, 0.34, "Spine_01"),
        (-0.64, 2.76, 1.44, 0.30, 0.34, "Hips"),
        (-0.78, 4.86, 1.24, 0.28, 0.34, "Neck_01"),
    ]):
        ab = create_tapered_crab_plate(
            f"Abyssor_TorsoChevron_{idx}",
            center=(0.0, ay, az),
            width=w,
            depth=d,
            height=h,
            curve_back=0.52,
            chevron_dip=0.16,
        )
        cr.assign_material(ab, mat_armor_obsidian)
        cr.assign_rigid_part_bone(ab, bn)
        parts.append(ab)

    # SLEEK SEGMENTED CRAB-LIKE SHOULDER PAULDRONS (tapered teardrop shields hugging shoulders!)
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        for tier, (dx, dy, dz, pw, ph, roll) in enumerate([
            (1.26, -0.12, 4.94, 1.38, 0.46, -34.0),
            (1.52, -0.16, 4.58, 1.28, 0.42, -52.0),
            (1.72, -0.24, 4.20, 1.06, 0.36, -64.0),
        ]):
            pauldron = create_tapered_crab_plate(
                f"Abyssor_ShoulderPlate_{side}_{tier}",
                center=(dx * sx, dy, dz),
                width=pw,
                depth=0.36,
                height=ph,
                curve_back=0.46,
                chevron_dip=0.14,
                rot_euler=(0.0, math.radians(roll * sx), math.radians(-88.0 * sx)),
            )
            cr.assign_material(pauldron, mat_armor_obsidian)
            cr.assign_rigid_part_bone(pauldron, f"Shoulder_{side}" if tier < 2 else f"UpperArm_{side}")
            parts.append(pauldron)

        # Towering jagged Demon Shoulder Horn-Spikes
        for spi, (ppos, pdir, plen) in enumerate([
            ((1.44 * sx, -0.10, 5.04), (0.60 * sx, 0.18, 0.78), 1.02),
            ((1.74 * sx, -0.18, 4.62), (0.86 * sx, 0.16, 0.48), 0.82),
            ((1.88 * sx, -0.26, 4.22), (0.94 * sx, 0.12, 0.30), 0.60),
        ]):
            sh_sp = create_curved_horn(
                f"Abyssor_ShoulderSpike_{side}_{spi}",
                ppos,
                pdir,
                length=plen,
                rx=0.11 - spi * 0.015,
                ry=0.13 - spi * 0.015,
                curve_dir=(0.20 * sx, 0.35, 0.92),
                curve_amt=0.25,
                rings=5,
                ring_verts=7,
            )
            cr.assign_material(sh_sp, mat_bone)
            cr.assign_rigid_part_bone(sh_sp, f"Shoulder_{side}" if spi < 2 else f"UpperArm_{side}")
            parts.append(sh_sp)

        # Armored Forearm Gauntlet Bracer + Jagged Elbow Blade + Spikes!
        fa_bracer = create_tapered_crab_plate(
            f"Abyssor_ForearmBracer_{side}",
            center=(1.78 * sx, -0.96, 3.12),
            width=0.92,
            depth=0.28,
            height=0.58,
            curve_back=0.34,
            chevron_dip=0.12,
            rot_euler=(math.radians(36.0), 0.0, math.radians(-78.0 * sx)),
        )
        cr.assign_material(fa_bracer, mat_armor_obsidian)
        cr.assign_rigid_part_bone(fa_bracer, f"Forearm_{side}")
        parts.append(fa_bracer)

        fa_blade = create_curved_horn(
            f"Abyssor_ElbowBlade_{side}",
            (1.90 * sx, -0.44, 3.68),
            (0.62 * sx, 0.72, 0.32),
            length=0.80,
            rx=0.090,
            ry=0.155,
            curve_dir=(0.15 * sx, 0.78, 0.60),
            curve_amt=0.24,
            rings=5,
            ring_verts=7,
            blade_flat=True,
        )
        cr.assign_material(fa_blade, mat_armor_obsidian)
        cr.assign_rigid_part_bone(fa_blade, f"Forearm_{side}")
        parts.append(fa_blade)

        for fi, (fp, fd, fl) in enumerate([
            ((1.88 * sx, -0.82, 3.24), (0.86 * sx, 0.35, 0.36), 0.50),
            ((1.78 * sx, -1.14, 2.98), (0.88 * sx, 0.28, 0.38), 0.44),
            ((1.66 * sx, -1.40, 2.80), (0.88 * sx, 0.16, 0.42), 0.36),
        ]):
            fsp = create_curved_horn(
                f"Abyssor_ForearmSpike_{side}_{fi}",
                fp,
                fd,
                length=fl,
                rx=0.075,
                ry=0.088,
                curve_dir=(0.15 * sx, 0.7, 0.7),
                curve_amt=0.22,
                rings=4,
                ring_verts=6,
            )
            cr.assign_material(fsp, mat_bone)
            cr.assign_rigid_part_bone(fsp, f"Forearm_{side}")
            parts.append(fsp)

        # 4 massive deeply-embedded demonic crustacean hand claws
        for ci, (dx, dy, dz, yaw) in enumerate([
            (-0.16, -0.06, -0.02, -0.34),
            (-0.05, -0.10, -0.02, -0.10),
            ( 0.06, -0.09, -0.02,  0.14),
            ( 0.17, -0.05, -0.01,  0.38),
        ]):
            hc = cr.create_curved_claw(f"Abyssor_HandClaw_{side}_{ci}", length=0.46, base_radius=0.078, droop=0.18)
            hc.location = ((1.48 + dx) * sx, -1.62 + dy, 2.66 + dz)
            hc.rotation_euler = (math.radians(24), 0.0, yaw * sx)
            cr.apply_all_transforms(hc)
            cr.assign_material(hc, mat_bone)
            cr.assign_rigid_part_bone(hc, f"Hand_{side}")
            parts.append(hc)

        # SLEEK TAPERED THIGH & SHIN CHITIN GREAVES (hugging muscular legs — ZERO culotte shorts!)
        thigh_greave = create_tapered_crab_plate(
            f"Abyssor_ThighGreave_{side}",
            center=(1.10 * sx, -0.38, 1.92),
            width=1.08,
            depth=0.28,
            height=0.92,
            curve_back=0.38,
            chevron_dip=0.18,
            rot_euler=(math.radians(14.0), 0.0, math.radians(-22.0 * sx)),
        )
        cr.assign_material(thigh_greave, mat_armor_obsidian)
        cr.assign_rigid_part_bone(thigh_greave, f"Thigh_{side}")
        parts.append(thigh_greave)

        shin_greave = create_tapered_crab_plate(
            f"Abyssor_ShinGreave_{side}",
            center=(1.08 * sx, -0.34, 0.90),
            width=0.76,
            depth=0.24,
            height=0.76,
            curve_back=0.30,
            chevron_dip=0.14,
            rot_euler=(math.radians(-14.0), 0.0, math.radians(-12.0 * sx)),
        )
        cr.assign_material(shin_greave, mat_armor_obsidian)
        cr.assign_rigid_part_bone(shin_greave, f"Shin_{side}")
        parts.append(shin_greave)

        knee_horn = create_curved_horn(
            f"Abyssor_KneeHorn_{side}",
            (1.08 * sx, -0.46, 1.34),
            (0.18 * sx, -0.84, 0.50),
            length=0.56,
            rx=0.092,
            ry=0.11,
            curve_dir=(0.0, -0.25, 0.96),
            curve_amt=0.25,
            rings=5,
            ring_verts=7,
        )
        cr.assign_material(knee_horn, mat_bone)
        cr.assign_rigid_part_bone(knee_horn, f"Thigh_{side}")
        parts.append(knee_horn)

        # 3 heavy grounded foot claws DEEPLY EMBEDDED into beefy toes
        for fi, (fx, fy, yaw) in enumerate([
            (0.76, -0.60, -0.22),
            (1.06, -0.68,  0.00),
            (1.36, -0.58,  0.22),
        ]):
            fc = cr.create_curved_claw(f"Abyssor_FootClaw_{side}_{fi}", length=0.46, base_radius=0.094, droop=0.08)
            fc.location = (fx * sx, fy, min_z_body + 0.13)
            fc.rotation_euler = (math.radians(-3), 0.0, yaw * sx)
            cr.apply_all_transforms(fc)
            cr.assign_material(fc, mat_bone)
            cr.assign_rigid_part_bone(fc, f"Toe_{side}")
            parts.append(fc)

    # -------------------------------------------------------------------------
    # 5. RAGGED DEMONIC BAT-WINGS (LEFT & RIGHT — ~8.6u WINGSPAN!)
    # -------------------------------------------------------------------------
    for side in ("L", "R"):
        parts.extend(create_demonic_bat_wing(side, mat_chitin, mat_membrane, mat_bone, mat_core))

    # -------------------------------------------------------------------------
    # 6. EMBEDDED SEGMENTED TAIL PLATES & ARTICULATED PINCER TAIL CLAW!
    # -------------------------------------------------------------------------
    tail_segs = [
        (1.42, 2.02, 0.68, "Tail_01"),
        (2.18, 1.66, 0.54, "Tail_02"),
        (2.96, 1.32, 0.43, "Tail_03"),
        (3.76, 1.04, 0.34, "Tail_04"),
        (4.58, 0.86, 0.27, "Tail_05"),
    ]
    for idx, (ty, tz, tr, tbone) in enumerate(tail_segs):
        tplate = create_tapered_crab_plate(
            f"Abyssor_TailPlate_{idx}",
            center=(0.0, ty, tz + tr * 0.55),
            width=tr * 2.15,
            depth=0.28,
            height=0.58,
            curve_back=tr * 0.62,
            chevron_dip=0.14,
            rot_euler=(math.radians(-74.0), 0.0, 0.0),
        )
        cr.assign_material(tplate, mat_armor_obsidian)
        cr.assign_rigid_part_bone(tplate, tbone)
        parts.append(tplate)

        dfin = create_curved_horn(
            f"Abyssor_TailFin_{idx}",
            (0.0, ty, tz + tr * 0.42),
            (0.0, 0.58, 0.81),
            length=0.62 - idx * 0.055,
            rx=0.072,
            ry=0.13,
            curve_dir=(0.0, 0.92, 0.38),
            curve_amt=0.25,
            rings=4,
            ring_verts=6,
            blade_flat=True,
        )
        cr.assign_material(dfin, mat_bone)
        cr.assign_rigid_part_bone(dfin, tbone)
        parts.append(dfin)

    # ARTICULATED TWIN-BLADE CRUSTACEAN PINCER TAIL (Destoroyah signature grabber tail!)
    mb_phub = cr.MetaballSculptor("Abyssor_PincerHub", resolution=0.055, threshold=0.6)
    mb_phub.add_ellipsoid((0.0, 5.44, 0.78), (0.44, 0.48, 0.32))
    phub = mb_phub.to_mesh(voxel_size=0.048, smooth_iters=4, smooth_factor=0.5)
    cr.decimate_to_target(phub, target_tris=320)
    cr.assign_material(phub, mat_armor_obsidian)
    cr.assign_rigid_part_bone(phub, "Tail_06")
    parts.append(phub)

    for sx, side in ((1.0, "L"), (-1.0, "R")):
        pincer_jaw = create_curved_horn(
            f"Abyssor_TailPincer_{side}",
            base_pos=(0.24 * sx, 5.46, 0.78),
            direction=(0.68 * sx, 0.72, 0.12),
            length=1.24,
            rx=0.13,
            ry=0.17,
            curve_dir=(-0.92 * sx, 0.36, 0.10),
            curve_amt=0.58,
            rings=7,
            ring_verts=8,
            blade_flat=True,
        )
        cr.assign_material(pincer_jaw, mat_armor_obsidian)
        cr.assign_rigid_part_bone(pincer_jaw, "Tail_06")
        parts.append(pincer_jaw)

        for ti in range(3):
            tp = Vector(((0.48 - ti * 0.06) * sx, 5.74 + ti * 0.22, 0.80))
            ptooth = create_curved_horn(
                f"Abyssor_PincerTooth_{side}_{ti}",
                tp,
                (-0.85 * sx, 0.50, 0.0),
                length=0.24,
                rx=0.045,
                ry=0.052,
                curve_dir=(0.0, 1.0, 0.0),
                curve_amt=0.10,
                rings=3,
                ring_verts=6,
            )
            cr.assign_material(ptooth, mat_bone)
            cr.assign_rigid_part_bone(ptooth, "Tail_06")
            parts.append(ptooth)

    # -------------------------------------------------------------------------
    # 7. JOIN, SCALE TO 6.4u (64m) WITH FEET AT Z=0.0, UV & CYCLES PBR BAKE
    # -------------------------------------------------------------------------
    abyssor_mesh = cr.join_objects(parts, "Abyssor_Mesh")
    bpy.context.view_layer.update()
    raw_zs = [(abyssor_mesh.matrix_world @ Vector(c)).z for c in abyssor_mesh.bound_box]
    raw_z_min, raw_z_max = min(raw_zs), max(raw_zs)
    raw_h = max(raw_z_max - raw_z_min, 1e-4)

    final_h, bmin, bmax = cr.ground_and_center_objects([abyssor_mesh], target_height=6.4, center_xy=False)
    scale_applied = final_h / raw_h
    print(f"[abyssor] Joined mesh tris={cr.get_mesh_tri_count(abyssor_mesh)}, H={final_h:.3f}u (scale={scale_applied:.3f}), "
          f"wingspan={bmax.x - bmin.x:.2f}u, bbox_z=({bmin.z:.3f}..{bmax.z:.2f})")

    cur_tris = cr.get_mesh_tri_count(abyssor_mesh)
    if cur_tris > 17600:
        cr.decimate_to_target(abyssor_mesh, target_tris=16400)
        print(f"[abyssor] Decimated to {cr.get_mesh_tri_count(abyssor_mesh)} tris")

    _, bmin, bmax = cr.ground_and_center_objects([abyssor_mesh], target_height=None, center_xy=False)

    cr.smart_uv_unwrap(abyssor_mesh, angle_limit_deg=58.0, island_margin=0.007)
    cr.bake_pbr_to_single_material(
        abyssor_mesh,
        high_obj=None,
        name_prefix="Abyssor",
        tex_size=1024,
        emissive_size=512,
        samples=18,
        has_emissive=True,
        emissive_strength=3.6,
        margin=10,
    )

    # -------------------------------------------------------------------------
    # 8. KAIJU_RIG_V1 ARMATURE (WITH WINGS!), SKINNING & 21 NLA CLIPS
    # -------------------------------------------------------------------------
    def xform_pt(p: Tuple[float, float, float]) -> Tuple[float, float, float]:
        return (p[0] * scale_applied, p[1] * scale_applied, max(0.0, (p[2] - raw_z_min) * scale_applied))

    raw_landmarks = {
        "root": (0.0, 0.0, raw_z_min),
        "hips": (0.0, 0.24, 2.48),
        "spine1": (0.0, 0.10, 3.12),
        "spine2": (0.0, -0.02, 3.68),
        "chest": (0.0, -0.14, 4.30),
        "neck1": (0.0, -0.26, 4.90),
        "neck2": (0.0, -0.46, 5.34),
        "head": (0.0, -0.78, 5.72),
        "snout_tip": (0.0, -1.62, 5.56),
        "jaw_pivot": (0.0, -0.96, 5.34),
        "jaw_tip": (0.0, -1.48, 5.26),
        "shoulder_l": (1.02, -0.14, 4.56),
        "upperarm_l": (1.44, -0.18, 4.48),
        "forearm_l": (1.82, -0.46, 3.68),
        "hand_l": (1.52, -1.46, 2.74),
        "finger_l": (1.48, -1.80, 2.60),
        "thigh_l": (1.04, 0.22, 2.26),
        "shin_l": (1.08, -0.12, 1.24),
        "foot_l": (1.06, 0.08, 0.24),
        "toe_l": (1.06, -0.64, 0.08),
        "wing_l1": (0.88, 0.44, 4.46),
        "wing_l2": (2.54, 0.60, 6.32),
        "wing_l3": (3.52, 0.88, 5.76),
        "wing_tip_l": (4.50, 1.60, 3.58),
        "tail1": (0.0, 0.92, 2.26),
        "tail2": (0.0, 1.76, 1.84),
        "tail3": (0.0, 2.66, 1.44),
        "tail4": (0.0, 3.58, 1.10),
        "tail5": (0.0, 4.52, 0.86),
        "tail6": (0.0, 5.42, 0.76),
        "tail_tip": (0.0, 6.50, 0.82),
        "beam_origin": (0.0, -1.56, 5.44),
        "grab_anchor": (0.0, -1.84, 3.55),
        "hit_center": (0.0, -0.10, 3.85),
        "dorsal_glow": (0.0, -1.08, 4.20),
    }
    landmarks = {k: xform_pt(v) for k, v in raw_landmarks.items()}
    landmarks["root"] = (0.0, 0.0, 0.0)

    arm_obj, sockets = cr.build_kaiju_armature(
        "Abyssor",
        landmarks,
        include_tail=True,
        include_wings=True,
    )

    preweighted = {
        "Head", "Jaw", "Neck_01", "Chest", "Spine_01", "Spine_02", "Hips",
        "Shoulder_L", "Shoulder_R", "UpperArm_L", "UpperArm_R",
        "Forearm_L", "Forearm_R", "Hand_L", "Hand_R",
        "Thigh_L", "Thigh_R", "Shin_L", "Shin_R", "Toe_L", "Toe_R",
        "Tail_01", "Tail_02", "Tail_03", "Tail_04", "Tail_05", "Tail_06",
        "Wing_L_01", "Wing_L_02", "Wing_L_03", "WingTip_L",
        "Wing_R_01", "Wing_R_02", "Wing_R_03", "WingTip_R",
    }
    cr.bind_organic_mesh(abyssor_mesh, arm_obj, max_influences=4, preweighted_groups=preweighted)

    clips = cr.generate_combat_animations(
        arm_obj,
        weight_scale=1.18,
        stride_scale=0.95,
        tail_amp=1.12,
        has_wings=True,
        stance_pitch=2.0,
    )
    print(f"[abyssor] Generated {len(clips)} combat NLA clips.")

    # -------------------------------------------------------------------------
    # 9. EXPORT GLB (WEBP EMBEDDED!) & RENDER 4-VIEW CYCLES QA SHEET
    # -------------------------------------------------------------------------
    cr.export_titan_glb(OUT_GLB, arm_obj, [abyssor_mesh], sockets=sockets, image_format="WEBP")
    cr.render_qa_sheet(
        OUT_GLB,
        OUT_QA,
        title="ABYSSOR (DEMONIC CRUSTACEAN JUGGERNAUT)",
        panel_res=(720, 480),
        samples=20,
    )


if __name__ == "__main__":
    build_abyssor()
