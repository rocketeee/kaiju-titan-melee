"""
KAIJU: TITAN MELEE — Pyroclast (Rodan-inspired Volcanic Winged Pterosaur) — V2 Studio Polish
Blender 5.2.2 LTS Headless Production Script (`tools/blender/build_pyroclast.py`).

Generates:
  - public/assets/models/titans/pyroclast.glb
  - tools/blender/qa/pyroclast_qa.png

Target Specs:
  - Height: ~5.2u (52m lore scale), Wingspan: ~7.8u, Z=0.0 grounded, -Y forward, +Z up
  - Polycount: ~12,000 - 16,000 tris (mobile LOD0)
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

OUT_GLB = os.path.join(PROJECT_ROOT, "public", "assets", "models", "titans", "pyroclast.glb")
OUT_QA = os.path.join(SCRIPT_DIR, "qa", "pyroclast_qa.png")


# =============================================================================
# BESPOKE VOLCANIC PTEROSAUR MATERIALS V2 (RICH BURNT CRIMSON + BASALT + FINE MAGMA VEINS)
# =============================================================================


def make_volcanic_basalt_hide(
    name: str,
    dark_col: Tuple[float, float, float] = (0.032, 0.010, 0.009),
    mid_col: Tuple[float, float, float] = (0.165, 0.032, 0.018),
    ridge_col: Tuple[float, float, float] = (0.38, 0.095, 0.042),
    scale_freq: float = 18.0,
    magma_crack_strength: float = 0.0,
    crack_scale: float = 4.2,
    crack_width: float = 0.022,
) -> bpy.types.Material:
    """
    Deep scorched volcanic-basalt & burnt-crimson kaiju hide, with optional
    razor-thin molten-orange lava cracks localized organically in volcanic seams.
    """
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = cr._get_bsdf(mat)
    bsdf.inputs["Metallic"].default_value = 0.06

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")

    vor_scale = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_scale.feature = "DISTANCE_TO_EDGE"
    vor_scale.inputs["Scale"].default_value = scale_freq
    nt.links.new(texcoord.outputs["Object"], vor_scale.inputs["Vector"])

    noise_m = nt.nodes.new("ShaderNodeTexNoise")
    noise_m.inputs["Scale"].default_value = 5.2
    noise_m.inputs["Detail"].default_value = 8.0
    noise_m.inputs["Roughness"].default_value = 0.62
    nt.links.new(texcoord.outputs["Object"], noise_m.inputs["Vector"])

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 14
    ao.inputs["Distance"].default_value = 0.42

    mix_base = nt.nodes.new("ShaderNodeMix")
    mix_base.data_type = "RGBA"
    mix_base.inputs["A"].default_value = (*dark_col, 1.0)
    mix_base.inputs["B"].default_value = (*mid_col, 1.0)
    nt.links.new(noise_m.outputs["Fac"], mix_base.inputs["Factor"])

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
    nt.links.new(mix_base.outputs["Result"], mix_r.inputs["A"])

    mul_ao = nt.nodes.new("ShaderNodeMix")
    mul_ao.data_type = "RGBA"
    mul_ao.blend_type = "MULTIPLY"
    mul_ao.inputs["Factor"].default_value = 0.58
    nt.links.new(mix_r.outputs["Result"], mul_ao.inputs["A"])
    nt.links.new(ao.outputs["Color"], mul_ao.inputs["B"])
    nt.links.new(mul_ao.outputs["Result"], bsdf.inputs["Base Color"])

    map_r = nt.nodes.new("ShaderNodeMapRange")
    map_r.inputs["To Min"].default_value = 0.44
    map_r.inputs["To Max"].default_value = 0.80
    nt.links.new(noise_m.outputs["Fac"], map_r.inputs["Value"])
    nt.links.new(map_r.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.62
    bump.inputs["Distance"].default_value = 0.035
    nt.links.new(vor_scale.outputs["Distance"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    if magma_crack_strength > 0.0:
        mix_vec = nt.nodes.new("ShaderNodeMix")
        mix_vec.data_type = "VECTOR"
        mix_vec.inputs["Factor"].default_value = 0.22
        nt.links.new(texcoord.outputs["Object"], mix_vec.inputs["A"])
        nt.links.new(noise_m.outputs["Color"], mix_vec.inputs["B"])

        vor_lava = nt.nodes.new("ShaderNodeTexVoronoi")
        vor_lava.feature = "DISTANCE_TO_EDGE"
        vor_lava.inputs["Scale"].default_value = crack_scale
        nt.links.new(mix_vec.outputs["Result"], vor_lava.inputs["Vector"])

        ramp_lava = nt.nodes.new("ShaderNodeValToRGB")
        ramp_lava.color_ramp.elements[0].position = 0.0
        ramp_lava.color_ramp.elements[0].color = (magma_crack_strength, magma_crack_strength, magma_crack_strength, 1.0)
        ramp_lava.color_ramp.elements[1].position = crack_width
        ramp_lava.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
        nt.links.new(vor_lava.outputs["Distance"], ramp_lava.inputs["Fac"])

        # Mask fissures with macro noise so glow appears in authentic organic volcanic veins!
        ramp_mask = nt.nodes.new("ShaderNodeValToRGB")
        ramp_mask.color_ramp.elements[0].position = 0.42
        ramp_mask.color_ramp.elements[0].color = (0.15, 0.15, 0.15, 1.0)
        ramp_mask.color_ramp.elements[1].position = 0.68
        ramp_mask.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(noise_m.outputs["Fac"], ramp_mask.inputs["Fac"])

        mul_em = nt.nodes.new("ShaderNodeMath")
        mul_em.operation = "MULTIPLY"
        nt.links.new(ramp_lava.outputs["Color"], mul_em.inputs[0])
        nt.links.new(ramp_mask.outputs["Color"], mul_em.inputs[1])

        bsdf.inputs["Emission Color"].default_value = (1.0, 0.24, 0.015, 1.0)
        nt.links.new(mul_em.outputs["Value"], bsdf.inputs["Emission Strength"])

    return mat


def make_wing_membrane_material(name: str) -> bpy.types.Material:
    """
    Studio-grade volcanic leathery wing membrane:
    dark scorched basalt-crimson leather with RAZOR-THIN glowing molten-orange
    magma veins branching naturally in fiery veins (ZERO yellow giraffe grid!).
    """
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = cr._get_bsdf(mat)
    bsdf.inputs["Metallic"].default_value = 0.05

    texcoord = nt.nodes.new("ShaderNodeTexCoord")

    # Anisotropic stretch along wingspan for natural bat-wing tension veins
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.1, 2.5, 1.8)
    nt.links.new(texcoord.outputs["Object"], mapping.inputs["Vector"])

    noise_warp = nt.nodes.new("ShaderNodeTexNoise")
    noise_warp.inputs["Scale"].default_value = 2.6
    noise_warp.inputs["Detail"].default_value = 7.0
    noise_warp.inputs["Roughness"].default_value = 0.65
    nt.links.new(mapping.outputs["Vector"], noise_warp.inputs["Vector"])

    noise_mask = nt.nodes.new("ShaderNodeTexNoise")
    noise_mask.inputs["Scale"].default_value = 1.6
    noise_mask.inputs["Detail"].default_value = 4.0
    nt.links.new(texcoord.outputs["Object"], noise_mask.inputs["Vector"])

    mix_vec = nt.nodes.new("ShaderNodeMix")
    mix_vec.data_type = "VECTOR"
    mix_vec.inputs["Factor"].default_value = 0.26
    nt.links.new(mapping.outputs["Vector"], mix_vec.inputs["A"])
    nt.links.new(noise_warp.outputs["Color"], mix_vec.inputs["B"])

    # Fine organic branching molten vein network
    vor_vein = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_vein.feature = "DISTANCE_TO_EDGE"
    vor_vein.inputs["Scale"].default_value = 3.2
    nt.links.new(mix_vec.outputs["Result"], vor_vein.inputs["Vector"])

    vor_fine = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_fine.feature = "DISTANCE_TO_EDGE"
    vor_fine.inputs["Scale"].default_value = 12.0
    nt.links.new(mix_vec.outputs["Result"], vor_fine.inputs["Vector"])

    # RAZOR-THIN fiery crack mask (0.0..0.020 — crisp glowing veins, 92% dark crimson basalt leather!)
    ramp_vein = nt.nodes.new("ShaderNodeValToRGB")
    ramp_vein.color_ramp.elements[0].position = 0.0
    ramp_vein.color_ramp.elements[0].color = (1.0, 1.0, 1.0, 1.0)
    ramp_vein.color_ramp.elements[1].position = 0.022
    ramp_vein.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(vor_vein.outputs["Distance"], ramp_vein.inputs["Fac"])

    # Modulate glow intensity so fiery magma surges unevenly through the wings
    ramp_cluster = nt.nodes.new("ShaderNodeValToRGB")
    ramp_cluster.color_ramp.elements[0].position = 0.36
    ramp_cluster.color_ramp.elements[0].color = (0.18, 0.18, 0.18, 1.0)
    ramp_cluster.color_ramp.elements[1].position = 0.66
    ramp_cluster.color_ramp.elements[1].color = (0.85, 0.85, 0.85, 1.0)
    nt.links.new(noise_mask.outputs["Fac"], ramp_cluster.inputs["Fac"])

    mul_vein = nt.nodes.new("ShaderNodeMath")
    mul_vein.operation = "MULTIPLY"
    nt.links.new(ramp_vein.outputs["Color"], mul_vein.inputs[0])
    nt.links.new(ramp_cluster.outputs["Color"], mul_vein.inputs[1])

    # Deep burnt-crimson & charred volcanic-basalt leather albedo
    mix_leather = nt.nodes.new("ShaderNodeMix")
    mix_leather.data_type = "RGBA"
    mix_leather.inputs["A"].default_value = (0.036, 0.010, 0.009, 1.0)
    mix_leather.inputs["B"].default_value = (0.20, 0.036, 0.018, 1.0)
    nt.links.new(noise_warp.outputs["Fac"], mix_leather.inputs["Factor"])

    mix_albedo = nt.nodes.new("ShaderNodeMix")
    mix_albedo.data_type = "RGBA"
    mix_albedo.inputs["B"].default_value = (0.95, 0.25, 0.02, 1.0)
    nt.links.new(mul_vein.outputs["Value"], mix_albedo.inputs["Factor"])
    nt.links.new(mix_leather.outputs["Result"], mix_albedo.inputs["A"])
    nt.links.new(mix_albedo.outputs["Result"], bsdf.inputs["Base Color"])

    bsdf.inputs["Emission Color"].default_value = (1.0, 0.26, 0.015, 1.0)
    nt.links.new(mul_vein.outputs["Value"], bsdf.inputs["Emission Strength"])

    map_r = nt.nodes.new("ShaderNodeMapRange")
    map_r.inputs["To Min"].default_value = 0.42
    map_r.inputs["To Max"].default_value = 0.78
    nt.links.new(noise_warp.outputs["Fac"], map_r.inputs["Value"])
    nt.links.new(map_r.outputs["Result"], bsdf.inputs["Roughness"])

    mix_b = nt.nodes.new("ShaderNodeMix")
    mix_b.data_type = "FLOAT"
    mix_b.inputs["Factor"].default_value = 0.45
    nt.links.new(vor_vein.outputs["Distance"], mix_b.inputs["A"])
    nt.links.new(vor_fine.outputs["Distance"], mix_b.inputs["B"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.70
    bump.inputs["Distance"].default_value = 0.032
    nt.links.new(mix_b.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_beak_horn_material(name: str) -> bpy.types.Material:
    """Rich scorched obsidian-bronze keratin fading into burnished amber-bone edges."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = cr._get_bsdf(mat)
    bsdf.inputs["Metallic"].default_value = 0.14

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 8.0
    noise.inputs["Detail"].default_value = 6.0
    nt.links.new(texcoord.outputs["Object"], noise.inputs["Vector"])

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 12
    ao.inputs["Distance"].default_value = 0.34

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    ramp_pt = nt.nodes.new("ShaderNodeValToRGB")
    ramp_pt.color_ramp.elements[0].position = 0.48
    ramp_pt.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_pt.color_ramp.elements[1].position = 0.565
    ramp_pt.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs["Pointiness"], ramp_pt.inputs["Fac"])

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.inputs["A"].default_value = (0.055, 0.024, 0.018, 1.0)   # dark scorched basalt root
    mix_ao.inputs["B"].default_value = (0.34, 0.21, 0.11, 1.0)      # burnished volcanic bronze-horn
    nt.links.new(ao.outputs["AO"], mix_ao.inputs["Factor"])

    mix_edge = nt.nodes.new("ShaderNodeMix")
    mix_edge.data_type = "RGBA"
    mix_edge.inputs["B"].default_value = (0.68, 0.48, 0.24, 1.0)    # heated bronze-gold beak/horn ridge
    nt.links.new(ramp_pt.outputs["Color"], mix_edge.inputs["Factor"])
    nt.links.new(mix_ao.outputs["Result"], mix_edge.inputs["A"])
    nt.links.new(mix_edge.outputs["Result"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.34
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.25
    bump.inputs["Distance"].default_value = 0.02
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_lava_core_material(name: str) -> bpy.types.Material:
    return cr.make_emissive_optic_material(name, color=(1.0, 0.30, 0.015), strength=3.4)


# =============================================================================
# CUSTOM SCULPTURAL HELPERS FOR PYROCLAST V2
# =============================================================================


def create_swept_horn(
    name: str,
    base_pos: Sequence[float],
    direction: Sequence[float],
    length: float,
    rx: float,
    ry: float,
    curve_dir: Sequence[float],
    curve_amt: float = 0.24,
    rings: int = 6,
    ring_verts: int = 8,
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
        scale = (1.0 - t) ** 1.15 + 0.024
        pos = p0 + d * (length * t) + c * (length * curve_amt * (t ** 1.75))
        tang = (d + c * (curve_amt * 1.75 * max(t, 0.05) ** 0.75)).normalized()
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(tang)
        secs.append((pos, rx * scale, ry * scale, q.to_euler("XYZ")))
    return cr.create_lofted_tube(name, secs, ring_verts=ring_verts, cap_start=True, cap_end=True, smooth=True)


def create_hooked_beak(name: str, upper: bool = True) -> bpy.types.Object:
    """Fierce hooked volcanic raptor-pterosaur beak rooted deeply into skull cranium."""
    secs = []
    n = 9
    for i in range(n):
        t = i / float(n - 1)
        if upper:
            y = -0.78 - t * 1.16
            z = 4.62 - 0.07 * t - 0.28 * (t ** 2.5)
            rx = 0.31 * ((1.0 - t) ** 0.85) + 0.022
            rz = 0.23 * ((1.0 - t) ** 0.90) + 0.018
            pitch = math.radians(90.0 + 25.0 * (t ** 1.8))
        else:
            y = -0.76 - t * 0.98
            z = 4.35 - 0.04 * t - 0.06 * (t ** 2.0)
            rx = 0.25 * ((1.0 - t) ** 0.90) + 0.018
            rz = 0.14 * ((1.0 - t) ** 0.95) + 0.014
            pitch = math.radians(90.0 + 6.0 * t)
        secs.append(((0.0, y, z), rx, rz, (pitch, 0.0, 0.0)))

    def _beak_prof(ang: float, t: float, idx: int) -> Tuple[float, float]:
        s = math.sin(ang)
        if upper:
            ry_m = 1.28 if s > 0.35 else 0.70
            rx_m = 0.86 if abs(s) > 0.6 else 1.08
        else:
            ry_m = 0.70 if s > 0.3 else 1.16
            rx_m = 0.90 if abs(s) > 0.6 else 1.04
        return (rx_m, ry_m)

    return cr.create_lofted_tube(name, secs, ring_verts=10, cap_start=True, cap_end=True, profile_fn=_beak_prof, smooth=True)


def assign_wing_chain_weights(
    obj: bpy.types.Object,
    side: str,
    x_root: float,
    x_wrist: float,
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
        if ax <= x_root + 0.20:
            t = max(0.0, min(1.0, (ax - (x_root - 0.15)) / 0.35))
            weights[b0] = 1.0 - t * 0.75
            weights[b1] = t * 0.75
        elif ax <= x_wrist:
            t = (ax - x_root) / max(x_wrist - x_root, 1e-4)
            weights[b1] = 1.0 - 0.35 * (t ** 2)
            weights[b2] = 0.35 * (t ** 2)
        elif ax <= x_mid:
            t = (ax - x_wrist) / max(x_mid - x_wrist, 1e-4)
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


def create_pterosaur_wing(
    side: str,
    mat_arm: bpy.types.Material,
    mat_membrane: bpy.types.Material,
    mat_claw: bpy.types.Material,
    mat_lava: bpy.types.Material,
) -> List[bpy.types.Object]:
    """
    Build one heroic swept-back volcanic Rodan wing (~7.9u wingspan total):
      - Thick muscular volcanic basalt leading-edge wing arm
      - Deeply cambered, scalloped double-sided burnt-crimson leather wing membrane
      - 3 sculptural finger spars + glowing molten-orange magma veins tracing the ribs!
      - 3 curved volcanic talons at the high wrist knuckle + outer wingtip spur!
    """
    sx = 1.0 if side == "L" else -1.0
    wing_parts: List[bpy.types.Object] = []

    # Sweeping heroic hawk/Rodan wing geometry (sleek backward sweep fills QA frame boldly!)
    p_sh = Vector((0.68 * sx,  0.18, 3.74))
    p_el = Vector((1.42 * sx,  0.34, 4.30))
    p_wr = Vector((2.18 * sx,  0.08, 4.92))  # towering fierce wrist apex!
    p_m1 = Vector((3.04 * sx,  0.34, 4.68))
    p_m2 = Vector((3.68 * sx,  0.72, 4.08))
    p_tp = Vector((4.06 * sx,  1.16, 3.24))  # dramatic swept tip!

    x_root, x_wrist, x_mid, x_tip = 0.68, 2.18, 3.04, 3.78

    def _eval_lead(u: float) -> Vector:
        pts = [p_sh, p_el, p_wr, p_m1, p_m2, p_tp]
        seg_f = u * (len(pts) - 1)
        i = min(len(pts) - 2, int(seg_f))
        return pts[i].lerp(pts[i + 1], seg_f - i)

    def _eval_trail(u: float) -> Vector:
        p_flank = Vector((0.58 * sx, 0.36, 1.98))
        p_t1 = Vector((1.48 * sx, 0.72, 1.94))
        p_t2 = Vector((2.46 * sx, 1.04, 2.10))
        p_t3 = Vector((3.36 * sx, 1.24, 2.52))
        pts = [p_flank, p_t1, p_t2, p_t3, p_tp]
        seg_f = u * (len(pts) - 1)
        i = min(len(pts) - 2, int(seg_f))
        base = pts[i].lerp(pts[i + 1], seg_f - i)
        scallop_phase = abs(math.sin(u * math.pi * 4.0))
        scallop_in = 0.44 * (scallop_phase ** 1.15) * (1.0 - u * 0.50)
        lead = _eval_lead(u)
        return base.lerp(lead, scallop_in * 0.50)

    # 1) Double-sided cambered leathery volcanic membrane
    nu = 25
    nv = 9
    bm = bmesh.new()
    top_g: List[List[bmesh.types.BMVert]] = []
    bot_g: List[List[bmesh.types.BMVert]] = []

    for iu in range(nu):
        u = iu / float(nu - 1)
        pl = _eval_lead(u)
        pt = _eval_trail(u)
        row_t, row_b = [], []
        for iv in range(nv):
            v = iv / float(nv - 1)
            pos = pl.lerp(pt, v)
            camber_y = -0.18 * math.sin(v * math.pi) * (1.0 - 0.35 * u)
            camber_z = 0.14 * math.sin(v * math.pi) * (1.0 - 0.4 * u)
            rib_bump = 0.0
            for uf in (0.25, 0.50, 0.75):
                rib_bump += 0.048 * math.exp(-((u - uf) / 0.032) ** 2) * (0.2 + 0.8 * v)
            pos.y += camber_y
            pos.z += camber_z + rib_bump * 0.35

            thick = 0.040 * (1.0 - 0.65 * v) * (1.0 - 0.45 * u) + 0.013
            off = Vector((0.0, -thick * 0.75, thick * 0.65))
            row_t.append(bm.verts.new(pos + off))
            row_b.append(bm.verts.new(pos - off))
        top_g.append(row_t)
        bot_g.append(row_b)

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
    m_mem = bpy.data.meshes.new(f"Pyroclast_WingMembrane_{side}")
    bm.to_mesh(m_mem)
    bm.free()
    mem_obj = bpy.data.objects.new(f"Pyroclast_WingMembrane_{side}", m_mem)
    bpy.context.collection.objects.link(mem_obj)
    cr.set_smooth_shading(mem_obj, True)
    cr.assign_material(mem_obj, mat_membrane)
    assign_wing_chain_weights(mem_obj, side, x_root, x_wrist, x_mid, x_tip)
    wing_parts.append(mem_obj)

    # 2) Thick Muscular Armored Leading-Edge Wing Spar
    lead_pts = [
        (p_sh, 0.28),
        (p_el, 0.23),
        (p_wr, 0.25),
        (p_m1, 0.16),
        (p_m2, 0.10),
        (p_tp, 0.042),
    ]
    lead_secs = []
    for i, (pt, rad) in enumerate(lead_pts):
        nxt = lead_pts[min(i + 1, len(lead_pts) - 1)][0]
        prv = lead_pts[max(i - 1, 0)][0]
        tang = (nxt - prv).normalized()
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(tang)
        lead_secs.append((pt, rad, rad * 1.16, q.to_euler("XYZ")))
    arm_spar = cr.create_lofted_tube(f"Pyroclast_WingArm_{side}", lead_secs, ring_verts=10, smooth=True)
    cr.assign_material(arm_spar, mat_arm)
    assign_wing_chain_weights(arm_spar, side, x_root, x_wrist, x_mid, x_tip)
    wing_parts.append(arm_spar)

    # 3) 3 radiating sculptural wing-finger spars + glowing molten lava vein lines!
    for idx, uf in enumerate((0.25, 0.50, 0.75)):
        p_start = p_wr.lerp(_eval_lead(uf), 0.35 if idx != 0 else 0.0)
        p_end = _eval_trail(uf)
        p_mid = p_start.lerp(p_end, 0.5) + Vector((0.0, -0.14, 0.08))
        f_pts = [(p_start, 0.075 - idx * 0.008), (p_mid, 0.048 - idx * 0.006), (p_end, 0.018)]
        f_secs = []
        for k, (pt, r) in enumerate(f_pts):
            tng = (f_pts[min(k + 1, 2)][0] - f_pts[max(k - 1, 0)][0]).normalized()
            q = Vector((0.0, 0.0, 1.0)).rotation_difference(tng)
            f_secs.append((pt, r, r, q.to_euler("XYZ")))
        rib_obj = cr.create_lofted_tube(f"Pyroclast_WingRib_{side}_{idx}", f_secs, ring_verts=7, smooth=True)
        cr.assign_material(rib_obj, mat_arm)
        assign_wing_chain_weights(rib_obj, side, x_root, x_wrist, x_mid, x_tip)
        wing_parts.append(rib_obj)

        # Glowing lava vein inlaid cleanly along front & back edges of each wing rib!
        v_pts = [
            (p_start + Vector((0.0, -0.052, 0.01)), 0.024),
            (p_mid   + Vector((0.0, -0.042, 0.01)), 0.020),
            (p_end   + Vector((0.0, -0.018, 0.00)), 0.010),
        ]
        v_secs = []
        for k, (pt, r) in enumerate(v_pts):
            tng = (v_pts[min(k + 1, 2)][0] - v_pts[max(k - 1, 0)][0]).normalized()
            q = Vector((0.0, 0.0, 1.0)).rotation_difference(tng)
            v_secs.append((pt, r, r, q.to_euler("XYZ")))
        vein_obj = cr.create_lofted_tube(f"Pyroclast_WingLavaVein_{side}_{idx}", v_secs, ring_verts=6, smooth=True)
        cr.assign_material(vein_obj, mat_lava)
        assign_wing_chain_weights(vein_obj, side, x_root, x_wrist, x_mid, x_tip)
        wing_parts.append(vein_obj)

    # 4) Wicked hooked Wing-Wrist Claws (deeply rooted into wrist knuckle!) + wingtip spur
    wrist_claws = [
        (p_wr + Vector((-0.04 * sx, -0.04, 0.10)), (0.12 * sx, -0.78, 0.62), 0.58, 0.078),
        (p_wr + Vector(( 0.05 * sx, -0.06, 0.08)), (0.28 * sx, -0.82, 0.50), 0.66, 0.084),
        (p_wr + Vector(( 0.14 * sx, -0.02, 0.02)), (0.45 * sx, -0.76, 0.45), 0.50, 0.066),
    ]
    for ci, (pos, dvec, ln, rad) in enumerate(wrist_claws):
        wc = create_swept_horn(
            f"Pyroclast_WingClaw_{side}_{ci}",
            pos,
            dvec,
            length=ln,
            rx=rad,
            ry=rad * 1.15,
            curve_dir=(0.0, -0.35, -0.94),
            curve_amt=0.34,
            rings=5,
            ring_verts=7,
        )
        cr.assign_material(wc, mat_claw)
        cr.assign_rigid_part_bone(wc, f"Wing_{side}_02")
        wing_parts.append(wc)

    tip_spur = create_swept_horn(
        f"Pyroclast_WingTipSpur_{side}",
        p_tp - Vector((0.08 * sx, 0.04, -0.04)),
        (0.75 * sx, 0.55, -0.36),
        length=0.44,
        rx=0.052,
        ry=0.058,
        curve_dir=(0.2 * sx, 0.2, -0.95),
        curve_amt=0.25,
        rings=4,
        ring_verts=6,
    )
    cr.assign_material(tip_spur, mat_claw)
    cr.assign_rigid_part_bone(tip_spur, f"WingTip_{side}")
    wing_parts.append(tip_spur)

    return wing_parts


# =============================================================================
# MAIN BUILD PIPELINE FOR PYROCLAST V2
# =============================================================================


def build_pyroclast() -> None:
    cr.reset_scene()
    print("[pyroclast] Building Pyroclast V2 (Volcanic Winged Pterosaur)...")

    # -------------------------------------------------------------------------
    # 1. PROCEDURAL VOLCANIC MATERIALS V2
    # -------------------------------------------------------------------------
    mat_hide = make_volcanic_basalt_hide(
        "Pyroclast_Hide",
        dark_col=(0.034, 0.011, 0.009),
        mid_col=(0.175, 0.036, 0.020),
        ridge_col=(0.40, 0.105, 0.046),
        scale_freq=18.0,
        magma_crack_strength=0.0,
    )
    mat_chest_armor = make_volcanic_basalt_hide(
        "Pyroclast_ChestBasalt",
        dark_col=(0.026, 0.012, 0.011),
        mid_col=(0.115, 0.028, 0.018),
        ridge_col=(0.30, 0.085, 0.040),
        scale_freq=13.0,
        magma_crack_strength=0.72,
        crack_scale=4.2,
        crack_width=0.020,
    )
    mat_membrane = make_wing_membrane_material("Pyroclast_WingMembrane")
    mat_beak_horn = make_beak_horn_material("Pyroclast_BeakHorn")
    mat_lava = make_lava_core_material("Pyroclast_LavaVein")
    mat_eye = cr.make_eye_material("Pyroclast_EmberEye", iris_color=(1.0, 0.48, 0.02), emit_strength=4.2)

    # -------------------------------------------------------------------------
    # 2. POWERFUL KAIJU-SCALE PTEROSAUR ANATOMY (BEEFED-UP CHEST, NECK & RAPTOR LEGS!)
    # -------------------------------------------------------------------------
    mb = cr.MetaballSculptor("Pyroclast_Body", resolution=0.082, threshold=0.62)

    # Beefed-up kaiju pterosaur torso with massive flight-muscle barrel chest!
    mb.add_ellipsoid((0.0,  0.18, 2.02), (0.82, 0.72, 0.72), rot_euler=(-0.12, 0.0, 0.0))   # solid pelvis
    mb.add_ellipsoid((0.0,  0.04, 2.74), (0.88, 0.76, 0.80), rot_euler=(-0.16, 0.0, 0.0))   # muscular core/abdomen
    mb.add_ellipsoid((0.0, -0.18, 3.52), (1.14, 0.94, 0.96), rot_euler=(-0.14, 0.0, 0.0))   # colossal volcanic flight-muscle chest!
    mb.add_ellipsoid((0.0, -0.76, 3.48), (0.58, 0.42, 0.72), rot_euler=( 0.16, 0.0, 0.0))   # armored keeled breastbone prow
    mb.add_mirrored_ellipsoid((0.72, 0.16, 3.78), (0.52, 0.50, 0.44), rot_euler=(0.0, -0.22, 0.0))  # broad winged shoulders

    # Muscular arched volcanic pterosaur neck
    mb.add_limb_chain([
        ((0.0, -0.22, 3.96), 0.58),
        ((0.0, -0.32, 4.32), 0.44),
        ((0.0, -0.46, 4.62), 0.38),
    ], samples_per_seg=3, scale_xy=(0.98, 1.12))

    # Predatory volcanic pterosaur cranium + fierce brow ridges
    mb.add_ellipsoid((0.0, -0.58, 4.68), (0.40, 0.48, 0.35), rot_euler=(0.12, 0.0, 0.0))
    mb.add_mirrored_ellipsoid((0.30, -0.78, 4.82), (0.16, 0.28, 0.11), rot_euler=(0.10, -0.25, 0.20))
    mb.add_mirrored_ellipsoid((0.29, -0.82, 4.68), (0.13, 0.14, 0.10), negative=True)

    # Muscular clawed raptor forearms tucked menacingly along lower chest!
    mb.add_limb_chain([
        ((0.90, -0.34, 3.34), 0.34),
        ((1.10, -0.56, 2.82), 0.28),
        ((1.00, -0.96, 2.48), 0.24),
        ((0.86, -1.24, 2.30), 0.22),
    ], samples_per_seg=3, scale_xy=(1.02, 1.06), mirror_x=True)
    mb.add_mirrored_ellipsoid((0.84, -1.32, 2.26), (0.22, 0.24, 0.17))

    # BEEFY kaiju raptor thunder-thighs, muscular digitigrade shins & heavy grounded talons!
    mb.add_mirrored_ellipsoid((0.78, 0.14, 1.96), (0.52, 0.62, 0.70), rot_euler=(0.24, 0.0, 0.06))
    mb.add_limb_chain([
        ((0.80,  0.04, 1.80), 0.48),
        ((0.82, -0.24, 1.12), 0.36),
        ((0.78,  0.08, 0.40), 0.30),
    ], samples_per_seg=3, scale_xy=(1.02, 1.14), mirror_x=True)
    # Chunky grounded raptor ankle & beefy toes so talons embed DEEPLY with zero gap!
    mb.add_mirrored_ellipsoid((0.78, -0.02, 0.22), (0.36, 0.54, 0.21))
    mb.add_mirrored_ellipsoid((0.54, -0.40, 0.17), (0.15, 0.30, 0.15))
    mb.add_mirrored_ellipsoid((0.78, -0.48, 0.17), (0.16, 0.34, 0.15))
    mb.add_mirrored_ellipsoid((1.02, -0.38, 0.17), (0.15, 0.30, 0.15))
    mb.add_mirrored_ellipsoid((0.78,  0.38, 0.17), (0.15, 0.28, 0.15))  # beefy rear hallux toe

    # Muscular armored volcanic rudder tail (thick base tapering cleanly)
    mb.add_limb_chain([
        ((0.0, 0.66, 1.92), 0.56),
        ((0.0, 1.24, 1.66), 0.44),
        ((0.0, 1.82, 1.42), 0.33),
        ((0.0, 2.38, 1.22), 0.24),
        ((0.0, 2.88, 1.08), 0.17),
        ((0.0, 3.30, 1.00), 0.11),
    ], samples_per_seg=3, scale_xy=(1.08, 0.92))

    body_obj = mb.to_mesh(voxel_size=0.055, smooth_iters=6, smooth_factor=0.5)
    cr.apply_organic_displacement(
        body_obj,
        subsurf_levels=1,
        voronoi_scale=0.18,
        voronoi_strength=0.024,
        fold_scale=0.42,
        fold_strength=0.028,
        grain_scale=0.08,
        grain_strength=0.008,
    )
    cr.decimate_to_target(body_obj, target_tris=4800)
    cr.assign_material(body_obj, mat_hide)

    min_z_body = min(v.co.z for v in body_obj.data.vertices)
    for v in body_obj.data.vertices:
        if v.co.z < min_z_body + 0.045:
            v.co.z = min_z_body
    body_obj.data.update()

    parts: List[bpy.types.Object] = [body_obj]

    # -------------------------------------------------------------------------
    # 3. HOOKED SERRATED BEAK, SWEPT-BACK TWIN CRANIAL HORNS & EMBER EYES
    # -------------------------------------------------------------------------
    upper_beak = create_hooked_beak("Pyroclast_UpperBeak", upper=True)
    cr.assign_material(upper_beak, mat_beak_horn)
    cr.assign_rigid_part_bone(upper_beak, "Head")
    parts.append(upper_beak)

    lower_beak = create_hooked_beak("Pyroclast_LowerBeak", upper=False)
    cr.assign_material(lower_beak, mat_beak_horn)
    cr.assign_rigid_part_bone(lower_beak, "Jaw")
    parts.append(lower_beak)

    # Serrated jagged beak teeth along cutting rim
    for i in range(5):
        t = i / 4.0
        y_s = -1.04 - t * 0.62
        x_s = 0.19 * (1.0 - 0.58 * t)
        for sx in (1.0, -1.0):
            s_up = cr.create_curved_fang(f"Pyroclast_BeakSerrU_{i}_{sx}", length=0.088 - t * 0.02, base_radius=0.028, point_down=True)
            s_up.location = (x_s * sx, y_s, 4.49 - 0.08 * t)
            cr.apply_all_transforms(s_up)
            cr.assign_material(s_up, mat_beak_horn)
            cr.assign_rigid_part_bone(s_up, "Head")
            parts.append(s_up)

            s_lo = cr.create_curved_fang(f"Pyroclast_BeakSerrL_{i}_{sx}", length=0.075 - t * 0.015, base_radius=0.024, point_down=False)
            s_lo.location = ((x_s - 0.02) * sx, y_s + 0.04, 4.35 - 0.03 * t)
            cr.apply_all_transforms(s_lo)
            cr.assign_material(s_lo, mat_beak_horn)
            cr.assign_rigid_part_bone(s_lo, "Jaw")
            parts.append(s_lo)

    # Iconic swept-back twin cranial horns + central volcanic head crest
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        horn_main = create_swept_horn(
            f"Pyroclast_CranialHorn_{side}",
            base_pos=(0.22 * sx, -0.46, 4.82),
            direction=(0.24 * sx, 0.86, 0.45),
            length=1.28,
            rx=0.125,
            ry=0.155,
            curve_dir=(0.12 * sx, 0.45, 0.88),
            curve_amt=0.18,
            rings=7,
            ring_verts=8,
        )
        cr.assign_material(horn_main, mat_beak_horn)
        cr.assign_rigid_part_bone(horn_main, "Head")
        parts.append(horn_main)

        horn_sub = create_swept_horn(
            f"Pyroclast_CheekHorn_{side}",
            base_pos=(0.28 * sx, -0.48, 4.62),
            direction=(0.44 * sx, 0.86, 0.22),
            length=0.76,
            rx=0.078,
            ry=0.105,
            curve_dir=(0.20 * sx, 0.85, 0.45),
            curve_amt=0.16,
            rings=5,
            ring_verts=7,
        )
        cr.assign_material(horn_sub, mat_beak_horn)
        cr.assign_rigid_part_bone(horn_sub, "Head")
        parts.append(horn_sub)

        # Fierce slanted glowing ember eye recessed tightly under brow
        bm_e = bmesh.new()
        bmesh.ops.create_uvsphere(bm_e, u_segments=10, v_segments=8, radius=0.074)
        me = bpy.data.meshes.new(f"Pyroclast_Eye_{side}")
        bm_e.to_mesh(me)
        bm_e.free()
        eye = bpy.data.objects.new(f"Pyroclast_Eye_{side}", me)
        bpy.context.collection.objects.link(eye)
        eye.location = (0.30 * sx, -0.82, 4.70)
        eye.scale = (0.64, 1.15, 0.72)
        eye.rotation_euler = (0.0, 0.20 * sx, -0.18 * sx)
        cr.apply_all_transforms(eye)
        cr.set_smooth_shading(eye, True)
        cr.assign_material(eye, mat_eye)
        cr.assign_rigid_part_bone(eye, "Head")
        parts.append(eye)

    crown_mid = create_swept_horn(
        "Pyroclast_CentralCrest",
        base_pos=(0.0, -0.48, 4.90),
        direction=(0.0, 0.82, 0.57),
        length=0.96,
        rx=0.085,
        ry=0.16,
        curve_dir=(0.0, 0.35, 0.94),
        curve_amt=0.16,
        rings=6,
        ring_verts=7,
    )
    cr.assign_material(crown_mid, mat_chest_armor)
    cr.assign_rigid_part_bone(crown_mid, "Head")
    parts.append(crown_mid)

    # -------------------------------------------------------------------------
    # 4. SLEEK SPIKED VOLCANIC CHEST ARMOR + GLOWING STERNUM MAGMA CRACKS + EMBEDDED DORSAL FINS
    # -------------------------------------------------------------------------
    chest_plates = [
        (-0.98, 3.84, 0.96, 0.30, 0.26, -22.0, 0.36),
        (-1.08, 3.44, 1.24, 0.36, 0.30, -10.0, 0.44),
        (-0.98, 3.02, 1.08, 0.34, 0.28,  10.0, 0.38),
        (-0.78, 2.62, 0.90, 0.30, 0.26,  22.0, 0.30),
        (-0.56, 2.26, 0.72, 0.26, 0.24,  28.0, 0.22),
    ]
    for idx, (py, pz, pw, ph, pd, pitch, sp_ln) in enumerate(chest_plates):
        bm_p = bmesh.new()
        hw, hh = pw * 0.5, ph * 0.5
        v_top = [
            bm_p.verts.new((-hw, pd * 0.6, hh)),
            bm_p.verts.new((0.0, -pd * 0.68, hh * 0.85)),
            bm_p.verts.new(( hw, pd * 0.6, hh)),
            bm_p.verts.new(( hw * 0.82, pd * 1.15, hh * 0.7)),
            bm_p.verts.new((-hw * 0.82, pd * 1.15, hh * 0.7)),
        ]
        v_bot = [
            bm_p.verts.new((-hw * 0.86, pd * 0.5, -hh)),
            bm_p.verts.new((0.0, -pd * 0.82, -hh * 1.15)),
            bm_p.verts.new(( hw * 0.86, pd * 0.5, -hh)),
            bm_p.verts.new(( hw * 0.72, pd * 1.05, -hh * 0.8)),
            bm_p.verts.new((-hw * 0.72, pd * 1.05, -hh * 0.8)),
        ]
        bm_p.faces.new(v_top)
        bm_p.faces.new(list(reversed(v_bot)))
        for k in range(5):
            kn = (k + 1) % 5
            bm_p.faces.new((v_top[k], v_bot[k], v_bot[kn], v_top[kn]))
        bmesh.ops.recalc_face_normals(bm_p, faces=bm_p.faces)
        mp = bpy.data.meshes.new(f"Pyroclast_ChestPlate_{idx}")
        bm_p.to_mesh(mp)
        bm_p.free()
        plate = bpy.data.objects.new(f"Pyroclast_ChestPlate_{idx}", mp)
        bpy.context.collection.objects.link(plate)
        plate.location = (0.0, py, pz)
        plate.rotation_euler = (math.radians(pitch), 0.0, 0.0)
        cr.apply_all_transforms(plate)
        cr.set_smooth_shading(plate, True)
        cr.assign_material(plate, mat_chest_armor)
        parts.append(plate)

        for sx in (1.0, -1.0):
            csp = create_swept_horn(
                f"Pyroclast_ChestSpike_{idx}_{sx}",
                base_pos=(pw * 0.36 * sx, py + 0.02, pz),
                direction=(0.48 * sx, -0.82, -0.28),
                length=sp_ln,
                rx=0.062,
                ry=0.075,
                curve_dir=(0.18 * sx, -0.4, -0.9),
                curve_amt=0.22,
                rings=4,
                ring_verts=6,
            )
            cr.assign_material(csp, mat_beak_horn)
            parts.append(csp)

    # Crisp glowing lava magma veins inlaid cleanly between chest armor plates!
    for idx, (fy, fz, fw) in enumerate([(-1.02, 3.64, 0.68), (-1.06, 3.23, 0.78), (-0.90, 2.82, 0.60)]):
        secs = [
            ((-fw * 0.5, fy + 0.18, fz + 0.04), 0.026, 0.026, (0.0, math.radians(90), 0.0)),
            ((0.0,       fy - 0.06, fz - 0.04), 0.044, 0.044, (0.0, math.radians(90), 0.0)),
            (( fw * 0.5, fy + 0.18, fz + 0.04), 0.026, 0.026, (0.0, math.radians(90), 0.0)),
        ]
        crack = cr.create_lofted_tube(f"Pyroclast_ChestLava_{idx}", secs, ring_verts=6, smooth=True)
        cr.assign_material(crack, mat_lava)
        parts.append(crack)

    # DEEPLY EMBEDDED Volcanic Jagged Dorsal & Tail Ridge Fins (ZERO floating gap!)
    dorsal_coords = [
        ((0.0, -0.14, 4.30), 0.42, 0.28, -50.0, "Neck_02"),
        ((0.0,  0.04, 3.96), 0.48, 0.32, -48.0, "Neck_01"),
        ((0.0,  0.34, 3.54), 0.54, 0.34, -44.0, "Chest"),
        ((0.0,  0.48, 3.04), 0.50, 0.32, -40.0, "Spine_02"),
        ((0.0,  0.54, 2.52), 0.46, 0.30, -34.0, "Spine_01"),
        ((0.0,  0.86, 1.94), 0.42, 0.30, -24.0, "Tail_01"),
        ((0.0,  1.42, 1.66), 0.38, 0.28, -22.0, "Tail_02"),
        ((0.0,  1.96, 1.42), 0.34, 0.26, -20.0, "Tail_03"),
        ((0.0,  2.48, 1.22), 0.28, 0.24, -18.0, "Tail_04"),
        ((0.0,  2.96, 1.08), 0.24, 0.22, -16.0, "Tail_05"),
    ]
    for idx, (pos, h, ln, pitch, bn) in enumerate(dorsal_coords):
        fin = cr.create_jagged_dorsal_plate(
            f"Pyroclast_DorsalFin_{idx}",
            height=h,
            length=ln,
            thickness=0.105,
            lobes=4,
            curve_back=0.16,
        )
        fin.location = pos
        fin.rotation_euler = (math.radians(pitch), 0.0, 0.0)
        cr.apply_all_transforms(fin)
        cr.assign_material(fin, mat_chest_armor)
        cr.assign_rigid_part_bone(fin, bn)
        parts.append(fin)

    # -------------------------------------------------------------------------
    # 5. HEROIC VOLCANIC WINGS (LEFT & RIGHT — ~7.9u WINGSPAN!)
    # -------------------------------------------------------------------------
    for side in ("L", "R"):
        parts.extend(create_pterosaur_wing(side, mat_hide, mat_membrane, mat_beak_horn, mat_lava))

    # -------------------------------------------------------------------------
    # 6. DEEPLY EMBEDDED RAPTOR HAND CLAWS & GROUNDED TALONED FEET (ZERO FLOATING!)
    # -------------------------------------------------------------------------
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        # 3 sharp raptorial hand claws deeply embedded inside forearm fist
        for ci, (dx, dy, yaw) in enumerate([(-0.09, -0.04, -0.25), (0.0, -0.07, 0.0), (0.09, -0.04, 0.25)]):
            hc = cr.create_curved_claw(f"Pyroclast_HandClaw_{side}_{ci}", length=0.34, base_radius=0.052, droop=0.14)
            hc.location = ((0.84 + dx) * sx, -1.32 + dy, 2.26)
            hc.rotation_euler = (math.radians(22), 0.0, yaw * sx)
            cr.apply_all_transforms(hc)
            cr.assign_material(hc, mat_beak_horn)
            cr.assign_rigid_part_bone(hc, f"Hand_{side}")
            parts.append(hc)

        # Knee volcanic spur embedded in knee
        ksp = create_swept_horn(
            f"Pyroclast_KneeSpur_{side}",
            base_pos=(0.82 * sx, -0.36, 1.16),
            direction=(0.15 * sx, -0.88, 0.44),
            length=0.34,
            rx=0.062,
            ry=0.076,
            curve_dir=(0.0, 0.3, 0.95),
            curve_amt=0.22,
            rings=4,
            ring_verts=6,
        )
        cr.assign_material(ksp, mat_beak_horn)
        cr.assign_rigid_part_bone(ksp, f"Thigh_{side}")
        parts.append(ksp)

        # 3 wicked forward raptor talons DEEPLY EMBEDDED into beefy metaball toes! (zero gap!)
        for fi, (fx, fy, yaw, ln) in enumerate([
            (0.54, -0.40, -0.26, 0.42),
            (0.78, -0.48,  0.00, 0.48),
            (1.02, -0.38,  0.26, 0.42),
        ]):
            ft = cr.create_curved_claw(f"Pyroclast_FootTalon_{side}_{fi}", length=ln, base_radius=0.068, droop=0.08)
            ft.location = (fx * sx, fy, min_z_body + 0.115)
            ft.rotation_euler = (math.radians(-4), 0.0, yaw * sx)
            cr.apply_all_transforms(ft)
            cr.assign_material(ft, mat_beak_horn)
            cr.assign_rigid_part_bone(ft, f"Toe_{side}")
            parts.append(ft)

        # Rear hallux talon deeply embedded into rear toe
        rt = cr.create_curved_claw(f"Pyroclast_RearTalon_{side}", length=0.34, base_radius=0.060, droop=0.06)
        rt.location = (0.78 * sx, 0.36, min_z_body + 0.11)
        rt.rotation_euler = (math.radians(-4), 0.0, math.pi)
        cr.apply_all_transforms(rt)
        cr.assign_material(rt, mat_beak_horn)
        cr.assign_rigid_part_bone(rt, f"Foot_{side}")
        parts.append(rt)

    # -------------------------------------------------------------------------
    # 7. JOIN, SCALE TO 5.2u (52m) WITH FEET AT Z=0.0, UV & CYCLES PBR BAKE
    # -------------------------------------------------------------------------
    pyro_mesh = cr.join_objects(parts, "Pyroclast_Mesh")
    bpy.context.view_layer.update()
    raw_zs = [(pyro_mesh.matrix_world @ Vector(c)).z for c in pyro_mesh.bound_box]
    raw_z_min, raw_z_max = min(raw_zs), max(raw_zs)
    raw_h = max(raw_z_max - raw_z_min, 1e-4)

    final_h, bmin, bmax = cr.ground_and_center_objects([pyro_mesh], target_height=5.2, center_xy=False)
    scale_applied = final_h / raw_h
    print(f"[pyroclast] Joined mesh tris={cr.get_mesh_tri_count(pyro_mesh)}, H={final_h:.3f}u (scale={scale_applied:.3f}), "
          f"wingspan={bmax.x - bmin.x:.2f}u, bbox_z=({bmin.z:.3f}..{bmax.z:.2f})")

    cur_tris = cr.get_mesh_tri_count(pyro_mesh)
    if cur_tris > 15600:
        cr.decimate_to_target(pyro_mesh, target_tris=14600)
        print(f"[pyroclast] Decimated to {cr.get_mesh_tri_count(pyro_mesh)} tris")

    _, bmin, bmax = cr.ground_and_center_objects([pyro_mesh], target_height=None, center_xy=False)

    cr.smart_uv_unwrap(pyro_mesh, angle_limit_deg=58.0, island_margin=0.007)
    cr.bake_pbr_to_single_material(
        pyro_mesh,
        high_obj=None,
        name_prefix="Pyroclast",
        tex_size=1024,
        emissive_size=512,
        samples=18,
        has_emissive=True,
        emissive_strength=3.2,
        margin=10,
    )

    # -------------------------------------------------------------------------
    # 8. KAIJU_RIG_V1 ARMATURE (WITH WINGS!), SKINNING & 21 NLA CLIPS
    # -------------------------------------------------------------------------
    def xform_pt(p: Tuple[float, float, float]) -> Tuple[float, float, float]:
        return (p[0] * scale_applied, p[1] * scale_applied, max(0.0, (p[2] - raw_z_min) * scale_applied))

    raw_landmarks = {
        "root": (0.0, 0.0, raw_z_min),
        "hips": (0.0, 0.18, 2.02),
        "spine1": (0.0, 0.06, 2.66),
        "spine2": (0.0, -0.06, 3.12),
        "chest": (0.0, -0.18, 3.56),
        "neck1": (0.0, -0.26, 4.02),
        "neck2": (0.0, -0.40, 4.44),
        "head": (0.0, -0.58, 4.68),
        "snout_tip": (0.0, -1.94, 4.30),
        "jaw_pivot": (0.0, -0.76, 4.38),
        "jaw_tip": (0.0, -1.72, 4.26),
        "shoulder_l": (0.68, -0.28, 3.44),
        "upperarm_l": (0.90, -0.34, 3.34),
        "forearm_l": (1.10, -0.56, 2.82),
        "hand_l": (0.86, -1.24, 2.30),
        "finger_l": (0.84, -1.50, 2.20),
        "thigh_l": (0.78, 0.12, 1.94),
        "shin_l": (0.82, -0.24, 1.12),
        "foot_l": (0.78, 0.04, 0.22),
        "toe_l": (0.78, -0.48, 0.08),
        "wing_l1": (0.68, 0.18, 3.74),
        "wing_l2": (2.18, 0.08, 4.92),
        "wing_l3": (3.04, 0.34, 4.68),
        "wing_tip_l": (4.06, 1.16, 3.24),
        "tail1": (0.0, 0.66, 1.92),
        "tail2": (0.0, 1.24, 1.66),
        "tail3": (0.0, 1.82, 1.42),
        "tail4": (0.0, 2.38, 1.22),
        "tail5": (0.0, 2.88, 1.08),
        "tail6": (0.0, 3.30, 1.00),
        "tail_tip": (0.0, 3.60, 0.96),
        "beam_origin": (0.0, -1.86, 4.34),
        "grab_anchor": (0.0, -1.42, 2.95),
        "hit_center": (0.0, -0.10, 3.12),
        "dorsal_glow": (0.0, 0.44, 3.48),
    }
    landmarks = {k: xform_pt(v) for k, v in raw_landmarks.items()}
    landmarks["root"] = (0.0, 0.0, 0.0)

    arm_obj, sockets = cr.build_kaiju_armature(
        "Pyroclast",
        landmarks,
        include_tail=True,
        include_wings=True,
    )

    preweighted = {
        "Head", "Jaw", "Neck_01", "Neck_02", "Chest", "Spine_01", "Spine_02",
        "Hand_L", "Hand_R", "Thigh_L", "Thigh_R", "Foot_L", "Foot_R", "Toe_L", "Toe_R",
        "Tail_01", "Tail_02", "Tail_03", "Tail_04", "Tail_05",
        "Wing_L_01", "Wing_L_02", "Wing_L_03", "WingTip_L",
        "Wing_R_01", "Wing_R_02", "Wing_R_03", "WingTip_R",
    }
    cr.bind_organic_mesh(pyro_mesh, arm_obj, max_influences=4, preweighted_groups=preweighted)

    clips = cr.generate_combat_animations(
        arm_obj,
        weight_scale=0.90,
        stride_scale=1.18,
        tail_amp=0.95,
        has_wings=True,
        stance_pitch=2.0,
    )
    print(f"[pyroclast] Generated {len(clips)} combat NLA clips.")

    # -------------------------------------------------------------------------
    # 9. EXPORT GLB (WEBP EMBEDDED!) & RENDER 4-VIEW CYCLES QA SHEET
    # -------------------------------------------------------------------------
    cr.export_titan_glb(OUT_GLB, arm_obj, [pyro_mesh], sockets=sockets, image_format="WEBP")
    cr.render_qa_sheet(
        OUT_GLB,
        OUT_QA,
        title="PYROCLAST (VOLCANIC WINGED PTEROSAUR)",
        panel_res=(720, 480),
        samples=20,
    )


if __name__ == "__main__":
    build_pyroclast()
