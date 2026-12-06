"""
KAIJU: TITAN MELEE — Carapax (Anguirus-inspired Armored Spiked Beast) — V2 Studio Polish
Blender 5.2.2 LTS Headless Production Script (`tools/blender/build_carapax.py`).

Generates:
  - public/assets/models/titans/carapax.glb
  - tools/blender/qa/carapax_qa.png

Target Specs:
  - Height: ~4.8u (48m lore scale), Z=0.0 grounded, -Y forward, +Z up
  - Polycount: ~11,000 - 15,000 tris (mobile LOD0)
  - Single 1-draw-call baked PBR master material (1024x1024 BaseColor/Normal/ORM + 512x512 Emissive)
  - KAIJU_RIG_V1 skeleton + all Socket_* empties + 21 canonical 30 FPS NLA clips
"""

from __future__ import annotations

import math
import os
import sys
from typing import List, Sequence, Tuple

import bmesh
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_rig as cr

OUT_GLB = os.path.join(PROJECT_ROOT, "public", "assets", "models", "titans", "carapax.glb")
OUT_QA = os.path.join(SCRIPT_DIR, "qa", "carapax_qa.png")


# =============================================================================
# CUSTOM SCULPTURAL GEOMETRY HELPERS FOR CARAPAX V2
# =============================================================================


def create_curved_spike(
    name: str,
    base_pos: Sequence[float],
    direction: Sequence[float],
    length: float,
    base_radius: float,
    curve_dir: Sequence[float] = (0.0, 1.0, 0.0),
    curve_amount: float = 0.25,
    rings: int = 5,
    ring_verts: int = 8,
    fluted: bool = True,
) -> bpy.types.Object:
    """Sculpted curved osteoderm horn/spike with an armored root boss and bone fluting."""
    p0 = Vector(base_pos)
    d = Vector(direction).normalized()
    c = Vector(curve_dir)
    c = c - d * c.dot(d)
    if c.length < 1e-4:
        c = Vector((0.0, 1.0, 0.0)) if abs(d.y) < 0.9 else Vector((0.0, 0.0, 1.0))
        c = c - d * c.dot(d)
    c.normalize()

    sections = []
    for i in range(rings):
        t = i / float(rings - 1)
        if i == 0:
            r = base_radius * 1.32
        elif i == 1:
            r = base_radius * 0.94
        else:
            r = base_radius * ((1.0 - t) ** 1.18 + 0.024)
        pos = p0 + d * (length * t) + c * (length * curve_amount * (t ** 1.85))
        tang = (d + c * (curve_amount * 1.85 * max(t, 0.04) ** 0.85)).normalized()
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(tang)
        sections.append((pos, r, r * 0.90, q.to_euler("XYZ")))

    def _profile(ang: float, t: float, idx: int) -> Tuple[float, float]:
        if not fluted:
            return (1.0, 1.0)
        flute = 1.0 + 0.10 * (1.0 - 0.60 * t) * math.cos(ang * 4.0)
        return (flute, flute)

    return cr.create_lofted_tube(
        name,
        sections,
        ring_verts=ring_verts,
        cap_start=True,
        cap_end=True,
        profile_fn=_profile,
        smooth=True,
    )


def carapace_surface_point(u: float, v: float) -> Tuple[Vector, Vector]:
    """
    Evaluate Carapax's snug, terraced, organically sculpted dorsal armor dome.
    Hugs the muscular hunched barrel torso & pelvis tightly (ZERO hollow gap!).
    u in [0..1] (front neck collar -> rump/tail base), v in [-1..1] (right -> spine -> left).
    """
    y_center = -1.04 + u * 2.52
    arch = math.sin(u * math.pi)
    # Follows the massive hunched torso smoothly down into the thick pelvis & tail root!
    z_spine = 2.04 + 1.54 * (arch ** 0.72) + 1.10 * ((1.0 - u) ** 1.15)
    # Hugs the broad ribcage and haunches snugly
    half_w = 0.62 + 0.82 * (arch ** 0.65)
    flank_drop = 0.64 + 0.82 * (arch ** 0.68)

    av = abs(v)
    # Subtle terraced armored osteoderm steps sculpted right INTO the shell surface!
    num_bands = 7.0
    band_frac = (u * num_bands) % 1.0
    # Sawtooth overlapping plate step: rises gently, drops crisply at rear edge of each armor plate!
    step_ridge = 0.085 * (band_frac ** 0.7) * (0.35 + 0.65 * arch) * (1.0 - 0.25 * av)
    # Bold central spine ridge + 2 lateral osteoderm keel ridges
    keel = 0.13 * ((1.0 - av) ** 2.6)
    lat_keel = 0.075 * math.exp(-((av - 0.48) / 0.13) ** 2)
    # Thick flared armored rim edge at |v| ~ 1
    rim_lip = 0.10 * (av ** 4.0)

    x = v * (half_w + rim_lip)
    z = z_spine - flank_drop * (av ** 1.65) + keel + lat_keel + step_ridge
    # Dynamic backward sweep down the sides so shell follows ribcage slope
    y = y_center + 0.22 * (av ** 1.5) * (0.45 + 0.55 * (1.0 - u))

    nrm = Vector((v * 0.92, 0.20 + 0.30 * (u - 0.35), max(0.28, 1.0 - 0.64 * av))).normalized()
    return Vector((x, y, z)), nrm


def create_armored_carapace_shell(name: str) -> bpy.types.Object:
    """
    Watertight, organically terraced ankylosaur dorsal carapace with built-in
    overlapping armor bands and longitudinal osteoderm keels — zero floating bars!
    """
    bm = bmesh.new()
    nu = 29  # dense enough for crisp terraced armor steps along spine!
    nv = 17

    outer_grid: List[List[bmesh.types.BMVert]] = []
    inner_grid: List[List[bmesh.types.BMVert]] = []

    for iu in range(nu):
        u = iu / float(nu - 1)
        row_o, row_i = [], []
        for iv in range(nv):
            v = (iv / float(nv - 1)) * 2.0 - 1.0
            av = abs(v)
            p_out, nrm = carapace_surface_point(u, v)
            # Thick armored shell diving cleanly INTO the muscular back volume
            thick = 0.22 + 0.08 * (1.0 - av)
            p_in = p_out - nrm * thick
            row_o.append(bm.verts.new(p_out))
            row_i.append(bm.verts.new(p_in))
        outer_grid.append(row_o)
        inner_grid.append(row_i)

    for iu in range(nu - 1):
        for iv in range(nv - 1):
            bm.faces.new((outer_grid[iu][iv], outer_grid[iu + 1][iv], outer_grid[iu + 1][iv + 1], outer_grid[iu][iv + 1]))
            bm.faces.new((inner_grid[iu][iv], inner_grid[iu][iv + 1], inner_grid[iu + 1][iv + 1], inner_grid[iu + 1][iv]))

    for iu in range(nu - 1):
        bm.faces.new((outer_grid[iu][0], inner_grid[iu][0], inner_grid[iu + 1][0], outer_grid[iu + 1][0]))
        bm.faces.new((outer_grid[iu][nv - 1], outer_grid[iu + 1][nv - 1], inner_grid[iu + 1][nv - 1], inner_grid[iu][nv - 1]))
    for iv in range(nv - 1):
        bm.faces.new((outer_grid[0][iv], outer_grid[0][iv + 1], inner_grid[0][iv + 1], inner_grid[0][iv]))
        bm.faces.new((outer_grid[nu - 1][iv], inner_grid[nu - 1][iv], inner_grid[nu - 1][iv + 1], outer_grid[nu - 1][iv + 1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    cr.set_smooth_shading(obj, True)
    return obj


def create_flush_belly_armor(name: str) -> bpy.types.Object:
    """
    Continuous, contoured reptilian ventral belly-scute armor hugging Carapax's
    throat, chest, and lower abdomen cleanly (overlapping flat chevron plates, zero hotdog bars!).
    """
    bm = bmesh.new()
    nu = 19  # throat -> lower belly
    nv = 9

    outer_g: List[List[bmesh.types.BMVert]] = []
    inner_g: List[List[bmesh.types.BMVert]] = []

    for iu in range(nu):
        u = iu / float(nu - 1)  # 0 = upper chest/throat, 1 = lower pelvis
        # Curves right along the ventral surface of the sculpted barrel torso!
        y_c = -1.24 + u * 1.94
        z_c = 2.94 - 1.56 * (u ** 0.92) + 0.14 * math.sin(u * math.pi)
        half_w = 0.42 + 0.42 * math.sin(u * math.pi)
        # Subtle flat overlapping belly-scale step
        step = 0.036 * ((u * 8.0) % 1.0)

        row_o, row_i = [], []
        for iv in range(nv):
            v = (iv / float(nv - 1)) * 2.0 - 1.0
            av = abs(v)
            x = v * half_w
            # Curve snugly up around the sides of the belly
            wrap_y = 0.24 * (av ** 1.8)
            wrap_z = 0.22 * (av ** 1.7)
            chev_y = -0.06 * (1.0 - av)
            p_out = Vector((x, y_c + wrap_y + chev_y - step * 0.65, z_c + wrap_z - step * 0.75))
            # Push inner face cleanly inside torso
            nrm = Vector((v * 0.45, -0.65, -0.65)).normalized()
            p_in = p_out - nrm * 0.14
            row_o.append(bm.verts.new(p_out))
            row_i.append(bm.verts.new(p_in))
        outer_g.append(row_o)
        inner_g.append(row_i)

    for iu in range(nu - 1):
        for iv in range(nv - 1):
            bm.faces.new((outer_g[iu][iv], outer_g[iu][iv + 1], outer_g[iu + 1][iv + 1], outer_g[iu + 1][iv]))
            bm.faces.new((inner_g[iu][iv], inner_g[iu + 1][iv], inner_g[iu + 1][iv + 1], inner_g[iu][iv + 1]))
    for iu in range(nu - 1):
        bm.faces.new((outer_g[iu][0], outer_g[iu + 1][0], inner_g[iu + 1][0], inner_g[iu][0]))
        bm.faces.new((outer_g[iu][nv - 1], inner_g[iu][nv - 1], inner_g[iu + 1][nv - 1], outer_g[iu + 1][nv - 1]))
    for iv in range(nv - 1):
        bm.faces.new((outer_g[0][iv], inner_g[0][iv], inner_g[0][iv + 1], outer_g[0][iv + 1]))
        bm.faces.new((outer_g[nu - 1][iv], outer_g[nu - 1][iv + 1], inner_g[nu - 1][iv + 1], inner_g[nu - 1][iv]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    cr.set_smooth_shading(obj, True)
    return obj


def create_diamond_scute(
    name: str,
    pos: Sequence[float],
    width: float,
    length: float,
    height: float,
    pitch_deg: float = 0.0,
) -> bpy.types.Object:
    """Low-profile beveled diamond osteoderm scute seated flush into the tail ridge."""
    bm = bmesh.new()
    hw, hl = width * 0.5, length * 0.5
    b_verts = [
        bm.verts.new((0.0, -hl, -height * 0.4)),
        bm.verts.new(( hw,  0.0, -height * 0.5)),
        bm.verts.new((0.0,  hl, -height * 0.4)),
        bm.verts.new((-hw,  0.0, -height * 0.5)),
    ]
    t_verts = [
        bm.verts.new((0.0, -hl * 0.55, height * 0.55)),
        bm.verts.new(( hw * 0.55, 0.0, height * 0.45)),
        bm.verts.new((0.0,  hl * 0.65, height * 0.85)),
        bm.verts.new((-hw * 0.55, 0.0, height * 0.45)),
    ]
    bm.faces.new(t_verts)
    bm.faces.new(list(reversed(b_verts)))
    for k in range(4):
        kn = (k + 1) % 4
        bm.faces.new((b_verts[k], b_verts[kn], t_verts[kn], t_verts[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = tuple(pos)
    obj.rotation_euler = (math.radians(pitch_deg), 0.0, 0.0)
    cr.apply_all_transforms(obj)
    cr.set_smooth_shading(obj, True)
    return obj


def make_carapax_bone_material(name: str) -> bpy.types.Material:
    """Weathered aged bone-ivory material with lengthwise horn fluting & dark root AO."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = cr._get_bsdf(mat)
    bsdf.inputs["Metallic"].default_value = 0.0

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (4.0, 4.0, 14.0)
    nt.links.new(texcoord.outputs["Object"], mapping.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 7.0
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Roughness"].default_value = 0.60
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 14
    ao.inputs["Distance"].default_value = 0.38

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    ramp_pt = nt.nodes.new("ShaderNodeValToRGB")
    ramp_pt.color_ramp.elements[0].position = 0.48
    ramp_pt.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_pt.color_ramp.elements[1].position = 0.57
    ramp_pt.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs["Pointiness"], ramp_pt.inputs["Fac"])

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.inputs["A"].default_value = (0.14, 0.10, 0.068, 1.0)   # dark earthy horn root
    mix_ao.inputs["B"].default_value = (0.66, 0.57, 0.41, 1.0)    # aged bone ivory
    nt.links.new(ao.outputs["AO"], mix_ao.inputs["Factor"])

    mix_tip = nt.nodes.new("ShaderNodeMix")
    mix_tip.data_type = "RGBA"
    mix_tip.inputs["B"].default_value = (0.85, 0.78, 0.62, 1.0)   # weathered ivory tip
    nt.links.new(ramp_pt.outputs["Color"], mix_tip.inputs["Factor"])
    nt.links.new(mix_ao.outputs["Result"], mix_tip.inputs["A"])
    nt.links.new(mix_tip.outputs["Result"], bsdf.inputs["Base Color"])

    map_r = nt.nodes.new("ShaderNodeMapRange")
    map_r.inputs["To Min"].default_value = 0.34
    map_r.inputs["To Max"].default_value = 0.56
    nt.links.new(noise.outputs["Fac"], map_r.inputs["Value"])
    nt.links.new(map_r.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.34
    bump.inputs["Distance"].default_value = 0.025
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_mouth_material(name: str) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    bsdf = cr._get_bsdf(mat)
    bsdf.inputs["Base Color"].default_value = (0.16, 0.038, 0.036, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.28
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


# =============================================================================
# MAIN BUILD PIPELINE FOR CARAPAX V2
# =============================================================================


def build_carapax() -> None:
    cr.reset_scene()
    print("[carapax] Building Carapax V2 (Armored Spiked Beast)...")

    # -------------------------------------------------------------------------
    # 1. RICH HIGH-CONTRAST EARTHY SLATE-OCHRE + WEATHERED BONE MATERIALS
    # -------------------------------------------------------------------------
    mat_hide = cr.make_kaiju_hide_material(
        "Carapax_Hide",
        base_dark=(0.034, 0.032, 0.030),
        base_mid=(0.115, 0.096, 0.078),
        ridge_light=(0.265, 0.222, 0.172),
        scale_freq=18.0,
        fold_freq=5.2,
        bump_strength=0.66,
        roughness_range=(0.56, 0.86),
        ao_dist=0.45,
    )
    mat_carapace = cr.make_kaiju_hide_material(
        "Carapax_Carapace",
        base_dark=(0.044, 0.032, 0.022),
        base_mid=(0.175, 0.118, 0.068),
        ridge_light=(0.38, 0.275, 0.155),
        scale_freq=11.5,
        fold_freq=4.2,
        bump_strength=0.78,
        roughness_range=(0.42, 0.74),
        ao_dist=0.48,
    )
    mat_belly = cr.make_kaiju_hide_material(
        "Carapax_BellyScute",
        base_dark=(0.10, 0.078, 0.052),
        base_mid=(0.23, 0.178, 0.118),
        ridge_light=(0.40, 0.32, 0.22),
        scale_freq=14.0,
        fold_freq=6.0,
        bump_strength=0.50,
        roughness_range=(0.52, 0.80),
        ao_dist=0.38,
    )
    mat_bone = make_carapax_bone_material("Carapax_BoneIvory")
    mat_eye = cr.make_eye_material("Carapax_AmberEye", iris_color=(1.0, 0.46, 0.02), emit_strength=3.2)
    mat_mouth = make_mouth_material("Carapax_InnerMouth")

    # -------------------------------------------------------------------------
    # 2. MASSIVE SOLID HUNCHED ORGANIC ANATOMY (ZERO HOLLOW GAP, BEEFY LIMBS!)
    # -------------------------------------------------------------------------
    mb = cr.MetaballSculptor("Carapax_Body", resolution=0.085, threshold=0.62)

    # Massive solid hunched ankylosaur torso completely filling interior up to carapace!
    mb.add_ellipsoid((0.0,  0.76, 1.98), (1.18, 1.06, 0.94), rot_euler=(-0.18, 0.0, 0.0))   # colossal rear pelvis & rump!
    mb.add_ellipsoid((0.0,  0.22, 2.52), (1.30, 1.18, 1.06), rot_euler=(-0.28, 0.0, 0.0))   # massive mid-back & rib barrel!
    mb.add_ellipsoid((0.0, -0.44, 2.86), (1.26, 1.06, 0.98), rot_euler=(-0.26, 0.0, 0.0))   # broad deep barrel chest
    mb.add_ellipsoid((0.0, -0.02, 3.16), (1.12, 1.24, 0.84), rot_euler=(-0.14, 0.0, 0.0))   # hulking trapezius back muscle filling dome!
    mb.add_ellipsoid((0.0,  0.66, 2.66), (0.98, 0.96, 0.72), rot_euler=( 0.22, 0.0, 0.0))   # solid upper rump connecting to carapace rear!

    # Thick armored bull-neck extending boldly forward
    mb.add_limb_chain([
        ((0.0, -0.82, 3.04), 0.72),
        ((0.0, -1.24, 3.24), 0.58),
        ((0.0, -1.62, 3.38), 0.52),
    ], samples_per_seg=3, scale_xy=(1.10, 0.96))

    # Fierce wedge-shaped horned reptilian skull with heavy scowling brow overhang!
    mb.add_ellipsoid((0.0, -1.80, 3.50), (0.52, 0.50, 0.40), rot_euler=(0.08, 0.0, 0.0))    # armored cranium
    mb.add_ellipsoid((0.0, -2.24, 3.44), (0.37, 0.54, 0.26), rot_euler=(0.14, 0.0, 0.0))    # broad predatory snout
    mb.add_ellipsoid((0.0, -2.60, 3.34), (0.25, 0.28, 0.19), rot_euler=(0.18, 0.0, 0.0))    # snout tip boss
    # Heavy overhanging scowling brow ridges (shades the smaller recessed amber eyes!)
    mb.add_mirrored_ellipsoid((0.36, -1.98, 3.68), (0.24, 0.34, 0.14), rot_euler=(0.14, -0.32, 0.22))
    mb.add_mirrored_ellipsoid((0.46, -1.72, 3.40), (0.22, 0.30, 0.22), rot_euler=(0.0, 0.15, -0.25))
    mb.add_mirrored_ellipsoid((0.16, -2.56, 3.42), (0.10, 0.13, 0.09))  # nostrils
    # Carve deep recessed predator eye sockets & gaping mouth throat
    mb.add_mirrored_ellipsoid((0.35, -2.02, 3.54), (0.14, 0.15, 0.10), negative=True)
    mb.add_ellipsoid((0.0, -2.28, 3.12), (0.33, 0.50, 0.22), negative=True)

    # BEEFY gorilloid/ankylosaur shoulders, massive muscular forearms & thick clawed hands!
    mb.add_mirrored_ellipsoid((1.12, -0.68, 2.94), (0.58, 0.58, 0.56), rot_euler=(0.12, 0.25, 0.0))
    mb.add_limb_chain([
        ((1.16, -0.72, 2.86), 0.48),
        ((1.40, -0.96, 2.24), 0.42),
        ((1.34, -1.36, 1.82), 0.37),
        ((1.20, -1.68, 1.58), 0.32),
    ], samples_per_seg=3, scale_xy=(1.08, 1.02), mirror_x=True)
    # Chunky muscular palm + stubby clawed knuckles (claws embed DEEPLY inside!)
    mb.add_mirrored_ellipsoid((1.18, -1.80, 1.52), (0.36, 0.36, 0.24), rot_euler=(0.24, 0.0, -0.15))

    # COLOSSAL KAIJU THUNDER-THIGHS, BEEFY SHINS & BROAD GROUNDED DINOSAUR FEET!
    mb.add_mirrored_ellipsoid((0.98, 0.48, 1.94), (0.68, 0.80, 0.80), rot_euler=(0.22, 0.0, 0.06))  # huge haunch!
    mb.add_limb_chain([
        ((1.00, 0.38, 1.78), 0.62),
        ((1.02, -0.02, 1.08), 0.48),
        ((0.98, 0.16, 0.38), 0.42),
    ], samples_per_seg=3, scale_xy=(1.08, 1.15), mirror_x=True)
    # Massive solid dinosaur feet + chunky beefy toes resting solidly on Z=0.0!
    mb.add_mirrored_ellipsoid((0.98,  0.00, 0.24), (0.48, 0.68, 0.25))
    mb.add_mirrored_ellipsoid((0.72, -0.44, 0.19), (0.18, 0.34, 0.17))
    mb.add_mirrored_ellipsoid((0.98, -0.52, 0.19), (0.19, 0.38, 0.18))
    mb.add_mirrored_ellipsoid((1.24, -0.42, 0.19), (0.18, 0.34, 0.17))

    # THICK, HEAVY TAPERED ANKYLOSAUR MUSCULAR TAIL (continuous from massive rump!)
    tail_spine = [
        ((0.0, 1.08, 1.94), 0.84),
        ((0.0, 1.84, 1.62), 0.66),
        ((0.0, 2.62, 1.32), 0.50),
        ((0.0, 3.42, 1.04), 0.38),
        ((0.0, 4.18, 0.86), 0.29),
        ((0.0, 4.86, 0.76), 0.23),
    ]
    mb.add_limb_chain(tail_spine, samples_per_seg=3, scale_xy=(1.14, 0.94))

    body_obj = mb.to_mesh(voxel_size=0.058, smooth_iters=6, smooth_factor=0.5)
    cr.apply_organic_displacement(
        body_obj,
        subsurf_levels=1,
        voronoi_scale=0.19,
        voronoi_strength=0.026,
        fold_scale=0.45,
        fold_strength=0.032,
        grain_scale=0.09,
        grain_strength=0.008,
    )
    cr.decimate_to_target(body_obj, target_tris=5600)
    cr.assign_material(body_obj, mat_hide)

    min_z_body = min(v.co.z for v in body_obj.data.vertices)
    for v in body_obj.data.vertices:
        if v.co.z < min_z_body + 0.05:
            v.co.z = min_z_body
    body_obj.data.update()

    # -------------------------------------------------------------------------
    # 3. SEPARATE ARTICULATED LOWER JAW + INNER TONGUE
    # -------------------------------------------------------------------------
    mb_jaw = cr.MetaballSculptor("Carapax_LowerJaw", resolution=0.055, threshold=0.6)
    mb_jaw.add_ellipsoid((0.0, -1.92, 3.12), (0.35, 0.34, 0.16), rot_euler=(0.12, 0.0, 0.0))
    mb_jaw.add_ellipsoid((0.0, -2.28, 3.04), (0.27, 0.38, 0.14), rot_euler=(0.18, 0.0, 0.0))
    mb_jaw.add_ellipsoid((0.0, -2.52, 3.00), (0.19, 0.22, 0.11), rot_euler=(0.20, 0.0, 0.0))
    mb_jaw.add_ellipsoid((0.0, -2.24, 3.18), (0.22, 0.32, 0.10), negative=True)
    jaw_obj = mb_jaw.to_mesh(voxel_size=0.044, smooth_iters=5, smooth_factor=0.5)
    cr.decimate_to_target(jaw_obj, target_tris=480)
    cr.assign_material(jaw_obj, mat_hide)
    cr.assign_rigid_part_bone(jaw_obj, "Jaw")

    tongue_secs = [
        ((0.0, -1.92, 3.14), 0.20, 0.07, (math.radians(90), 0.0, 0.0)),
        ((0.0, -2.20, 3.10), 0.16, 0.06, (math.radians(90), 0.0, 0.0)),
        ((0.0, -2.42, 3.08), 0.08, 0.04, (math.radians(90), 0.0, 0.0)),
    ]
    tongue_obj = cr.create_lofted_tube("Carapax_Tongue", tongue_secs, ring_verts=8)
    cr.assign_material(tongue_obj, mat_mouth)
    cr.assign_rigid_part_bone(tongue_obj, "Jaw")

    parts: List[bpy.types.Object] = [body_obj, jaw_obj, tongue_obj]

    # -------------------------------------------------------------------------
    # 4. TERRACED DORSAL CARAPACE SHELL & FLUSH CONTOURED BELLY ARMOR
    # -------------------------------------------------------------------------
    carapace_shell = create_armored_carapace_shell("Carapax_Shell")
    cr.apply_organic_displacement(
        carapace_shell,
        subsurf_levels=1,
        voronoi_scale=0.22,
        voronoi_strength=0.024,
        fold_scale=0.40,
        fold_strength=0.016,
        grain_scale=0.0,
        grain_strength=0.0,
    )
    cr.decimate_to_target(carapace_shell, target_tris=2300)
    cr.assign_material(carapace_shell, mat_carapace)
    parts.append(carapace_shell)

    belly_armor = create_flush_belly_armor("Carapax_BellyArmor")
    cr.assign_material(belly_armor, mat_belly)
    parts.append(belly_armor)

    # -------------------------------------------------------------------------
    # 5. DENSE ROWS OF CURVED OSTEODERM CARAPACE SPIKES (36 SCULPTED SPIKES!)
    # -------------------------------------------------------------------------
    spike_idx = 0

    def add_bone_spike(
        pos: Sequence[float],
        direction: Sequence[float],
        length: float,
        radius: float,
        curve_dir: Sequence[float] = (0.0, 1.0, 0.15),
        curve_amt: float = 0.28,
        bone: str | None = None,
    ) -> None:
        nonlocal spike_idx
        sp = create_curved_spike(
            f"Carapax_Spike_{spike_idx}",
            base_pos=pos,
            direction=direction,
            length=length,
            base_radius=radius,
            curve_dir=curve_dir,
            curve_amount=curve_amt,
            rings=5,
            ring_verts=7,
            fluted=True,
        )
        cr.assign_material(sp, mat_bone)
        if bone:
            cr.assign_rigid_part_bone(sp, bone)
        parts.append(sp)
        spike_idx += 1

    # Row A: Central dorsal ridge spikes (8 giant sweeping osteoderm spikes deeply rooted!)
    for i in range(8):
        u = 0.08 + i * 0.120
        p, nrm = carapace_surface_point(u, 0.0)
        size_env = 0.72 + 0.48 * math.sin(u * math.pi)
        dir_v = Vector((0.0, 0.30 + 0.25 * u, 1.0)).normalized()
        add_bone_spike(
            p - nrm * 0.14,
            dir_v,
            length=0.86 * size_env,
            radius=0.145 * size_env,
            curve_dir=(0.0, 1.0, 0.05),
            curve_amt=0.32,
        )

    # Row B: Inner mid-carapace flank rows (7 paired curved spikes on L & R)
    for i in range(7):
        u = 0.12 + i * 0.126
        size_env = 0.68 + 0.44 * math.sin(u * math.pi)
        for sx in (1.0, -1.0):
            p, nrm = carapace_surface_point(u, 0.48 * sx)
            dir_v = (nrm + Vector((0.30 * sx, 0.26, 0.22))).normalized()
            add_bone_spike(
                p - nrm * 0.14,
                dir_v,
                length=0.74 * size_env,
                radius=0.125 * size_env,
                curve_dir=(0.20 * sx, 1.0, 0.0),
                curve_amt=0.28,
            )

    # Row C: Lower perimeter defensive flank spikes (6 paired outward-flaring spikes)
    for i in range(6):
        u = 0.16 + i * 0.132
        size_env = 0.64 + 0.40 * math.sin(u * math.pi)
        for sx in (1.0, -1.0):
            p, nrm = carapace_surface_point(u, 0.86 * sx)
            dir_v = Vector((0.90 * sx, 0.24 + 0.18 * u, 0.38)).normalized()
            add_bone_spike(
                p - nrm * 0.13,
                dir_v,
                length=0.66 * size_env,
                radius=0.112 * size_env,
                curve_dir=(0.15 * sx, 1.0, 0.12),
                curve_amt=0.25,
            )

    # Armored neck dorsal & lateral spikes (deeply rooted into bull-neck!)
    for i, (ny, nz, ln) in enumerate([(-1.08, 3.60, 0.44), (-1.34, 3.66, 0.38), (-1.56, 3.68, 0.32)]):
        add_bone_spike((0.0, ny, nz), (0.0, 0.38, 0.92), ln, 0.088, curve_dir=(0.0, 1.0, 0.0), curve_amt=0.30, bone="Neck_01" if i == 0 else "Neck_02")
    for sx in (1.0, -1.0):
        add_bone_spike((0.40 * sx, -1.18, 3.36), (0.80 * sx, 0.36, 0.48), 0.40, 0.078, bone="Neck_01")
        add_bone_spike((0.38 * sx, -1.46, 3.44), (0.78 * sx, 0.40, 0.48), 0.34, 0.070, bone="Neck_02")

    # -------------------------------------------------------------------------
    # 6. FIERCE HORNED SKULL (NASAL HORN, CROWN FRILL HORNS, RECESSED EYES, FANGS)
    # -------------------------------------------------------------------------
    # Iconic curved scimitar nasal horn rooted deeply into snout bridge!
    add_bone_spike(
        (0.0, -2.44, 3.48),
        direction=(0.0, -0.44, 0.90),
        length=0.64,
        radius=0.115,
        curve_dir=(0.0, 0.85, 0.52),
        curve_amt=0.30,
        bone="Head",
    )
    add_bone_spike(
        (0.0, -2.06, 3.64),
        direction=(0.0, -0.10, 0.99),
        length=0.28,
        radius=0.078,
        curve_dir=(0.0, 1.0, 0.0),
        curve_amt=0.22,
        bone="Head",
    )

    # Crown frill horns (iconic Anguirus swept-back cranial crown — 4 paired = 8 horns!)
    crown_specs = [
        (0.18, -1.70, 3.74, (0.20, 0.72, 0.66), 0.68, 0.098),
        (0.38, -1.66, 3.66, (0.48, 0.70, 0.53), 0.76, 0.108),
        (0.46, -1.64, 3.48, (0.72, 0.64, 0.28), 0.64, 0.094),
        (0.44, -1.70, 3.28, (0.80, 0.58, -0.14), 0.46, 0.080),
    ]
    for sx in (1.0, -1.0):
        for cx, cy, cz, dxyz, ln, rad in crown_specs:
            add_bone_spike(
                (cx * sx, cy, cz),
                direction=(dxyz[0] * sx, dxyz[1], dxyz[2]),
                length=ln,
                radius=rad,
                curve_dir=(0.15 * sx, 0.85, 0.45),
                curve_amt=0.22,
                bone="Head",
            )
        # Jawline cheek horns
        add_bone_spike((0.28 * sx, -1.88, 3.08), (0.76 * sx, 0.52, -0.38), 0.36, 0.070, bone="Jaw")
        add_bone_spike((0.22 * sx, -2.16, 3.00), (0.80 * sx, 0.42, -0.44), 0.25, 0.056, bone="Jaw")

    # FIERCE, SMALLER, DEEPLY RECESSED SLANTED AMBER EYES (tucked tightly under heavy brow!)
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        bm_e = bmesh.new()
        bmesh.ops.create_uvsphere(bm_e, u_segments=10, v_segments=8, radius=0.068)
        m_e = bpy.data.meshes.new(f"Carapax_Eye_{side}")
        bm_e.to_mesh(m_e)
        bm_e.free()
        eye = bpy.data.objects.new(f"Carapax_Eye_{side}", m_e)
        bpy.context.collection.objects.link(eye)
        eye.location = (0.33 * sx, -2.02, 3.53)
        eye.scale = (0.62, 1.12, 0.68)
        eye.rotation_euler = (0.0, 0.22 * sx, -0.18 * sx)
        cr.apply_all_transforms(eye)
        cr.set_smooth_shading(eye, True)
        cr.assign_material(eye, mat_eye)
        cr.assign_rigid_part_bone(eye, "Head")
        parts.append(eye)

    # Upper & Lower curved predatory fangs (deeply rooted in jaws)
    for i in range(7):
        t = i / 6.0
        y_f = -2.56 + t * 0.54
        x_f = 0.08 + 0.19 * (t ** 0.72)
        z_up = 3.28 + 0.04 * t
        z_lo = 3.08 + 0.05 * t
        canine_boost = 1.42 if i in (1, 2) else (0.95 - 0.15 * t)
        for sx in (1.0, -1.0):
            uf = cr.create_curved_fang(f"Carapax_UFang_{i}_{sx}", length=0.145 * canine_boost, base_radius=0.032 * canine_boost, point_down=True)
            uf.location = (x_f * sx, y_f, z_up)
            uf.rotation_euler = (0.08, -0.14 * sx, 0.0)
            cr.apply_all_transforms(uf)
            cr.assign_material(uf, mat_bone)
            cr.assign_rigid_part_bone(uf, "Head")
            parts.append(uf)

            if i < 6:
                lf = cr.create_curved_fang(f"Carapax_LFang_{i}_{sx}", length=0.125 * canine_boost, base_radius=0.028 * canine_boost, point_down=False)
                lf.location = ((x_f - 0.03) * sx, y_f + 0.03, z_lo)
                lf.rotation_euler = (-0.08, -0.10 * sx, 0.0)
                cr.apply_all_transforms(lf)
                cr.assign_material(lf, mat_bone)
                cr.assign_rigid_part_bone(lf, "Jaw")
                parts.append(lf)

    # -------------------------------------------------------------------------
    # 7. ELBOW SPURS, DEEPLY EMBEDDED HAND CLAWS & GROUNDED FOOT TALONS
    # -------------------------------------------------------------------------
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        # Heavy osteoderm elbow spur & forearm defense spikes (rooted inside beefy forearms!)
        add_bone_spike((1.44 * sx, -0.88, 2.28), (0.68 * sx, 0.65, 0.34), 0.48, 0.095, bone=f"Forearm_{side}")
        add_bone_spike((1.40 * sx, -1.24, 1.98), (0.82 * sx, 0.30, 0.48), 0.36, 0.078, bone=f"Forearm_{side}")
        add_bone_spike((1.30 * sx, -1.52, 1.76), (0.85 * sx, 0.18, 0.48), 0.30, 0.068, bone=f"Forearm_{side}")

        # 4 curved predatory hand claws DEEPLY EMBEDDED inside the muscular palm! (zero gap!)
        for ci, (dx, dy, dz, yaw) in enumerate([
            (-0.16, -0.06, -0.01, -0.35),
            (-0.05, -0.10, -0.01, -0.10),
            ( 0.06, -0.09, -0.01,  0.14),
            ( 0.17, -0.05,  0.00,  0.38),
        ]):
            cl = cr.create_curved_claw(f"Carapax_HandClaw_{side}_{ci}", length=0.38, base_radius=0.072, droop=0.14)
            cl.location = ((1.18 + dx) * sx, -1.80 + dy, 1.52 + dz)
            cl.rotation_euler = (math.radians(22), 0.0, yaw * sx)
            cr.apply_all_transforms(cl)
            cr.assign_material(cl, mat_bone)
            cr.assign_rigid_part_bone(cl, f"Hand_{side}")
            parts.append(cl)

        # Heavy knee osteoderm horn rooted inside thigh/knee!
        add_bone_spike((1.06 * sx, -0.30, 1.14), (0.38 * sx, -0.86, 0.34), 0.38, 0.088, bone=f"Thigh_{side}")

        # 3 heavy grounded foot claws DEEPLY EMBEDDED inside the chunky metaball toes! (zero gap!)
        for fi, (fx, fy, yaw) in enumerate([
            (0.70, -0.44, -0.22),
            (0.98, -0.52,  0.00),
            (1.26, -0.42,  0.22),
        ]):
            fc = cr.create_curved_claw(f"Carapax_FootClaw_{side}_{fi}", length=0.42, base_radius=0.092, droop=0.08)
            fc.location = (fx * sx, fy, min_z_body + 0.125)
            fc.rotation_euler = (math.radians(-4), 0.0, yaw * sx)
            cr.apply_all_transforms(fc)
            cr.assign_material(fc, mat_bone)
            cr.assign_rigid_part_bone(fc, f"Toe_{side}")
            parts.append(fc)

    # -------------------------------------------------------------------------
    # 8. SLEEK TAIL OSTEODERM SCUTES, TAIL SPIKES & COLOSSAL SPIKED BONE CLUB
    # -------------------------------------------------------------------------
    tail_pts_for_spikes = [
        (1.74, 1.66, 0.62, "Tail_01"),
        (2.36, 1.42, 0.50, "Tail_02"),
        (2.98, 1.20, 0.40, "Tail_03"),
        (3.58, 1.00, 0.33, "Tail_04"),
        (4.18, 0.86, 0.27, "Tail_05"),
    ]
    for idx, (ty, tz, tr, tbone) in enumerate(tail_pts_for_spikes):
        # Flush diamond armored scute seated right into top of thick muscular tail
        scute = create_diamond_scute(
            f"Carapax_TailScute_{idx}",
            pos=(0.0, ty, tz + tr * 0.68),
            width=tr * 1.55,
            length=0.52,
            height=0.18,
            pitch_deg=18.0,
        )
        cr.assign_material(scute, mat_carapace)
        cr.assign_rigid_part_bone(scute, tbone)
        parts.append(scute)

        # Paired curved dorsal-lateral tail spikes deeply rooted in tail muscle!
        for sx in (1.0, -1.0):
            add_bone_spike(
                (tr * 0.58 * sx, ty, tz + tr * 0.22),
                direction=(0.64 * sx, 0.42, 0.64),
                length=0.58 - idx * 0.045,
                radius=0.105 - idx * 0.008,
                curve_dir=(0.15 * sx, 1.0, 0.0),
                curve_amt=0.26,
                bone=tbone,
            )

    # Colossal Ankylosaur Spiked Bone-Club at Tail Tip (Tail_06)!
    mb_club = cr.MetaballSculptor("Carapax_TailClub", resolution=0.055, threshold=0.6)
    mb_club.add_ellipsoid((0.0, 5.04, 0.76), (0.56, 0.64, 0.42))
    mb_club.add_mirrored_ellipsoid((0.40, 5.00, 0.78), (0.34, 0.42, 0.30))
    mb_club.add_ellipsoid((0.0, 5.44, 0.76), (0.38, 0.36, 0.30))
    club_obj = mb_club.to_mesh(voxel_size=0.046, smooth_iters=4, smooth_factor=0.5)
    cr.decimate_to_target(club_obj, target_tris=460)
    cr.assign_material(club_obj, mat_carapace)
    cr.assign_rigid_part_bone(club_obj, "Tail_06")
    parts.append(club_obj)

    club_spike_dirs = [
        (( 0.46, 4.92, 0.80), ( 0.92,  0.12, 0.36), 0.58),
        ((-0.46, 4.92, 0.80), (-0.92,  0.12, 0.36), 0.58),
        (( 0.44, 5.26, 0.78), ( 0.84,  0.46, 0.28), 0.62),
        ((-0.44, 5.26, 0.78), (-0.84,  0.46, 0.28), 0.62),
        (( 0.20, 5.12, 1.02), ( 0.32,  0.30, 0.90), 0.52),
        ((-0.20, 5.12, 1.02), (-0.32,  0.30, 0.90), 0.52),
        (( 0.00, 5.52, 0.80), ( 0.00,  0.96, 0.28), 0.64),
    ]
    for pos, dvec, ln in club_spike_dirs:
        add_bone_spike(pos, dvec, ln, 0.105, curve_dir=(0.0, 0.7, 0.7), curve_amt=0.14, bone="Tail_06")

    # -------------------------------------------------------------------------
    # 9. JOIN, SCALE TO 4.8u (48m) GROUNDED AT Z=0.0, UV & CYCLES PBR BAKE
    # -------------------------------------------------------------------------
    carapax_mesh = cr.join_objects(parts, "Carapax_Mesh")
    bpy.context.view_layer.update()
    raw_zs = [(carapax_mesh.matrix_world @ Vector(c)).z for c in carapax_mesh.bound_box]
    raw_z_min, raw_z_max = min(raw_zs), max(raw_zs)
    raw_h = max(raw_z_max - raw_z_min, 1e-4)

    final_h, bmin, bmax = cr.ground_and_center_objects([carapax_mesh], target_height=4.8, center_xy=False)
    scale_applied = final_h / raw_h
    print(f"[carapax] Joined mesh tris={cr.get_mesh_tri_count(carapax_mesh)}, H={final_h:.3f}u (scale={scale_applied:.3f}), "
          f"bbox=({bmin.x:.2f}..{bmax.x:.2f}, {bmin.y:.2f}..{bmax.y:.2f}, {bmin.z:.3f}..{bmax.z:.2f})")

    cur_tris = cr.get_mesh_tri_count(carapax_mesh)
    if cur_tris > 14600:
        cr.decimate_to_target(carapax_mesh, target_tris=13800)
        print(f"[carapax] Decimated to {cr.get_mesh_tri_count(carapax_mesh)} tris")

    _, bmin, bmax = cr.ground_and_center_objects([carapax_mesh], target_height=None, center_xy=False)

    cr.smart_uv_unwrap(carapax_mesh, angle_limit_deg=58.0, island_margin=0.007)
    cr.bake_pbr_to_single_material(
        carapax_mesh,
        high_obj=None,
        name_prefix="Carapax",
        tex_size=1024,
        emissive_size=512,
        samples=18,
        has_emissive=True,
        emissive_strength=2.8,
        margin=10,
    )

    # -------------------------------------------------------------------------
    # 10. KAIJU_RIG_V1 ARMATURE, SKINNING & 21 CANONICAL 30 FPS NLA CLIPS
    # -------------------------------------------------------------------------
    def xform_pt(p: Tuple[float, float, float]) -> Tuple[float, float, float]:
        return (p[0] * scale_applied, p[1] * scale_applied, max(0.0, (p[2] - raw_z_min) * scale_applied))

    raw_landmarks = {
        "root": (0.0, 0.0, raw_z_min),
        "hips": (0.0, 0.62, 1.96),
        "spine1": (0.0, 0.14, 2.48),
        "spine2": (0.0, -0.32, 2.82),
        "chest": (0.0, -0.72, 3.04),
        "neck1": (0.0, -1.08, 3.20),
        "neck2": (0.0, -1.44, 3.34),
        "head": (0.0, -1.80, 3.48),
        "snout_tip": (0.0, -2.62, 3.34),
        "jaw_pivot": (0.0, -1.88, 3.12),
        "jaw_tip": (0.0, -2.54, 3.00),
        "shoulder_l": (0.80, -0.68, 2.96),
        "upperarm_l": (1.16, -0.72, 2.86),
        "forearm_l": (1.40, -0.96, 2.24),
        "hand_l": (1.20, -1.68, 1.58),
        "finger_l": (1.18, -1.98, 1.48),
        "thigh_l": (0.98, 0.44, 1.88),
        "shin_l": (1.02, -0.02, 1.08),
        "foot_l": (0.98, 0.14, 0.24),
        "toe_l": (0.98, -0.48, 0.08),
        "tail1": (0.0, 1.08, 1.94),
        "tail2": (0.0, 1.84, 1.62),
        "tail3": (0.0, 2.62, 1.32),
        "tail4": (0.0, 3.42, 1.04),
        "tail5": (0.0, 4.18, 0.86),
        "tail6": (0.0, 4.86, 0.76),
        "tail_tip": (0.0, 5.56, 0.76),
        "beam_origin": (0.0, -2.58, 3.20),
        "grab_anchor": (0.0, -2.05, 2.15),
        "hit_center": (0.0, -0.22, 2.58),
        "dorsal_glow": (0.0, 0.14, 3.92),
    }
    landmarks = {k: xform_pt(v) for k, v in raw_landmarks.items()}
    landmarks["root"] = (0.0, 0.0, 0.0)

    arm_obj, sockets = cr.build_kaiju_armature(
        "Carapax",
        landmarks,
        include_tail=True,
        include_wings=False,
    )

    preweighted = {
        "Head", "Jaw", "Neck_01", "Neck_02",
        "Hand_L", "Hand_R", "Forearm_L", "Forearm_R",
        "Thigh_L", "Thigh_R", "Toe_L", "Toe_R",
        "Tail_01", "Tail_02", "Tail_03", "Tail_04", "Tail_05", "Tail_06",
    }
    cr.bind_organic_mesh(carapax_mesh, arm_obj, max_influences=4, preweighted_groups=preweighted)

    clips = cr.generate_combat_animations(
        arm_obj,
        weight_scale=1.10,
        stride_scale=1.10,
        tail_amp=1.22,
        has_wings=False,
        stance_pitch=4.0,
    )
    print(f"[carapax] Generated {len(clips)} combat NLA clips.")

    # -------------------------------------------------------------------------
    # 11. EXPORT GLB (WEBP EMBEDDED!) & RENDER 4-VIEW CYCLES QA SHEET
    # -------------------------------------------------------------------------
    cr.export_titan_glb(OUT_GLB, arm_obj, [carapax_mesh], sockets=sockets, image_format="WEBP")
    cr.render_qa_sheet(
        OUT_GLB,
        OUT_QA,
        title="CARAPAX (ARMORED SPIKED BEAST)",
        panel_res=(720, 480),
        samples=20,
    )


if __name__ == "__main__":
    build_carapax()
