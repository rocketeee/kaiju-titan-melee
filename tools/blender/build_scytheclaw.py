"""
KAIJU: TITAN MELEE — SCYTHECLAW (`scytheclaw`) Procedural 3D Builder
Gigan-inspired Alien Cyborg Blade Assassin (5.4u tall, ~12k-15k tris).

Features:
- Powerful, hunched, athletic alien-raptor cyborg anatomy (robust Metaball+VoxelRemesh+
  Displace emerald-bronze scaled torso, thick thunder-thighs, muscular arms, plus a solid
  continuous lofted+displaced muscular tail with zero detached geometry).
- Iconic predatory cyborg head with deep-set glowing crimson wrap-around cyclops visor,
  angled dark-gold V-brow cowl, swept chrome forehead crest horn, glowing brow gem,
  curved twin chrome beak mandibles, hooked avian beak & articulated fanged jaw.
- Broad armored chest split cleanly by a recessed dark turbine bay housing a bold 18-tooth
  serrated chrome buzzsaw wheel with glowing molten-crimson turbine core.
- Three dramatic swept metallic dorsal fan-wings (beveled gilded spars + faceted dark
  bronze-emerald metallic sail membranes with glowing edge accents — zero washed-out flat color).
- Massive tapered armored cyber-gauntlets transitioning seamlessly into colossal curved
  razor-steel scythe-hook blades with hollow-ground bevels & crimson plasma cutting edges.
- Thick clawed digitigrade raptor legs with gilded knee blades & rear dewclaws, grounded
  strictly at Z=0.0, plus sinuous curved tail terminating in a twin-pronged chrome whip-blade.
- Cycles CUDA 1024px 4-map PBR bake, KAIJU_RIG_V1 + 21 canonical 30 FPS NLA clips, compact
  WebP `.glb` export & 4-view studio Cycles QA sheet.

Usage:
    D:\\Blender\\blender.exe --background --python tools/blender/build_scytheclaw.py
"""

from __future__ import annotations

import math
import os
import sys
from typing import Dict, List, Sequence, Set, Tuple

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_rig as cr

OUT_GLB = os.path.join(PROJECT_ROOT, "public", "assets", "models", "titans", "scytheclaw.glb")
OUT_QA = os.path.join(PROJECT_ROOT, "tools", "blender", "qa", "scytheclaw_qa.png")

TARGET_HEIGHT = 5.4


# =============================================================================
# SPECIALIZED CYBORG GEOMETRY BUILDERS (CLEAN TRIANGULATED MESHES)
# =============================================================================


def _finish_bm(
    bm: bmesh.types.BMesh,
    name: str,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    smooth: bool = False,
) -> bpy.types.Object:
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    cr.apply_all_transforms(obj)
    cr.set_smooth_shading(obj, smooth)
    return obj


def create_curved_scythe_blade(
    name: str,
    length: float = 1.62,
    root_width: float = 0.34,
    thickness: float = 0.16,
    hook_drop: float = 0.72,
    inward_curve: float = 0.30,
    side_sign: float = 1.0,
    glow_edge_only: bool = False,
) -> bpy.types.Object:
    """
    Colossal broad curved mantis/Gigan crescent scythe-hook blade extending forward (-Y),
    sweeping downward (-Z) and curving inward toward centerline with razor hollow-ground bevels.
    """
    bm = bmesh.new()
    steps = 14
    rings: List[List[bmesh.types.BMVert]] = []

    for i in range(steps + 1):
        t = i / float(steps)
        y = -length * (math.sin(t * math.pi * 0.54) * 0.90 + t * 0.16)
        z = 0.16 * math.sin(t * math.pi) - hook_drop * (t ** 2.1)
        x = -side_sign * inward_curve * (t ** 1.75)

        t2 = min(1.0, t + 0.02)
        y2 = -length * (math.sin(t2 * math.pi * 0.54) * 0.90 + t2 * 0.16)
        z2 = 0.16 * math.sin(t2 * math.pi) - hook_drop * (t2 ** 2.1)
        x2 = -side_sign * inward_curve * (t2 ** 1.75)
        tang = Vector((x2 - x, y2 - y, z2 - z))
        if tang.length < 1e-5:
            tang = Vector((0.0, -1.0, -0.7))
        tang.normalize()

        side_v = Vector((1.0, 0.0, 0.0))
        up_v = tang.cross(side_v).normalized()
        side_v = up_v.cross(tang).normalized()

        w_prof = root_width * (1.0 + 0.28 * math.sin(t * math.pi * 0.82)) * ((1.0 - t) ** 0.68 + 0.015)
        th = thickness * ((1.0 - t) ** 0.75 + 0.04)

        c = Vector((x, y, z))
        if glow_edge_only:
            edge_th = th * 0.30
            pts_local = [
                up_v * (-w_prof * 0.60) + side_v * (edge_th * 0.5),
                up_v * (-w_prof * 0.84) + side_v * (edge_th * 0.14),
                up_v * (-w_prof * 0.60) - side_v * (edge_th * 0.5),
                up_v * (-w_prof * 0.44),
            ]
        else:
            pts_local = [
                up_v * (w_prof * 0.50),
                up_v * (w_prof * 0.24) + side_v * (th * 0.56),
                up_v * (-w_prof * 0.22) + side_v * (th * 0.28),
                up_v * (-w_prof * 0.78),
                up_v * (-w_prof * 0.22) - side_v * (th * 0.28),
                up_v * (w_prof * 0.24) - side_v * (th * 0.56),
            ]

        rings.append([bm.verts.new(c + p) for p in pts_local])

    n_v = len(rings[0])
    for i in range(steps):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(n_v):
            kn = (k + 1) % n_v
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    return _finish_bm(bm, name, smooth=False)


def create_buzzsaw_wheel(
    name: str,
    outer_r: float = 0.64,
    inner_r: float = 0.42,
    thickness: float = 0.11,
    teeth: int = 18,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    """Vertical serrated chrome buzzsaw wheel protruding cleanly along the YZ torso centerline."""
    bm = bmesh.new()
    ht = thickness * 0.5
    ht_tip = thickness * 0.15

    left_outer, right_outer, left_inner, right_inner = [], [], [], []
    step = 2.0 * math.pi / float(teeth)
    for i in range(teeth):
        a0 = i * step
        a_tip = a0 + step * 0.22
        a_back = a0 + step * 0.72
        for ang, r_o, th_o in (
            (a0, inner_r + 0.04, ht * 0.80),
            (a_tip, outer_r, ht_tip),
            (a_back, inner_r + 0.10, ht * 0.74),
        ):
            y_o, z_o = math.cos(ang) * r_o, math.sin(ang) * r_o
            y_i, z_i = math.cos(ang) * (inner_r * 0.48), math.sin(ang) * (inner_r * 0.48)
            left_outer.append(bm.verts.new((th_o, y_o, z_o)))
            right_outer.append(bm.verts.new((-th_o, y_o, z_o)))
            left_inner.append(bm.verts.new((ht, y_i, z_i)))
            right_inner.append(bm.verts.new((-ht, y_i, z_i)))

    n = len(left_outer)
    c_l = bm.verts.new((ht * 1.15, 0.0, 0.0))
    c_r = bm.verts.new((-ht * 1.15, 0.0, 0.0))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((left_outer[i], right_outer[i], right_outer[j], left_outer[j]))
        bm.faces.new((left_inner[i], left_outer[i], left_outer[j], left_inner[j]))
        bm.faces.new((right_outer[i], right_inner[i], right_inner[j], right_outer[j]))
        bm.faces.new((c_l, left_inner[i], left_inner[j]))
        bm.faces.new((c_r, right_inner[j], right_inner[i]))

    return _finish_bm(bm, name, loc=loc, smooth=False)


def create_dorsal_fan_sail(
    name: str,
    span_len: float = 1.56,
    spread_deg: float = 50.0,
    spars: int = 4,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
) -> Tuple[bpy.types.Object, bpy.types.Object]:
    """
    Iconic metallic ribbed Gigan fan-like dorsal wing-sail:
    returns (metallic_gold_spars_obj, metallic_bronze_web_obj).
    """
    spar_objs: List[bpy.types.Object] = []
    bm_web = bmesh.new()

    tip_pts, mid_pts, root_pts = [], [], []
    half_rad = math.radians(spread_deg * 0.5)
    for i in range(spars):
        frac = i / max(1, spars - 1)
        ang = -half_rad + frac * 2.0 * half_rad
        s_len = span_len * (1.06 - 0.24 * abs(frac - 0.28))
        r_p = Vector((0.0, (frac - 0.5) * 0.24, 0.0))
        m_p = Vector((0.0, math.sin(ang) * s_len * 0.54 + r_p.y, math.cos(ang) * s_len * 0.54))
        t_p = Vector((0.0, math.sin(ang) * s_len + r_p.y + 0.16 * frac, math.cos(ang) * s_len))
        root_pts.append(r_p)
        mid_pts.append(m_p)
        tip_pts.append(t_p)

        secs = [
            (r_p, 0.052, 0.060, (ang, 0.0, 0.0)),
            (m_p, 0.038, 0.046, (ang + 0.08, 0.0, 0.0)),
            (t_p, 0.010, 0.015, (ang + 0.14, 0.0, 0.0)),
        ]
        spar_objs.append(cr.create_lofted_tube(f"{name}_Spar_{i}", secs, ring_verts=6, smooth=False))

    web_t = 0.024
    for i in range(spars - 1):
        r0, m0, t0 = root_pts[i], mid_pts[i], tip_pts[i]
        r1, m1, t1 = root_pts[i + 1], mid_pts[i + 1], tip_pts[i + 1]
        notch = 0.5 * (t0 + t1) * 0.80 + 0.5 * (r0 + r1) * 0.20
        pts_2d = [r0, m0, t0, notch, t1, m1, r1]
        lv = [bm_web.verts.new(p + Vector((web_t, 0.0, 0.0))) for p in pts_2d]
        rv = [bm_web.verts.new(p + Vector((-web_t, 0.0, 0.0))) for p in pts_2d]

        mc = 0.5 * (m0 + m1)
        mcl = bm_web.verts.new(mc + Vector((web_t * 1.2, 0.0, 0.0)))
        mcr = bm_web.verts.new(mc + Vector((-web_t * 1.2, 0.0, 0.0)))
        n = len(pts_2d)
        for k in range(n):
            kn = (k + 1) % n
            bm_web.faces.new((mcl, lv[k], lv[kn]))
            bm_web.faces.new((mcr, rv[kn], rv[k]))
            bm_web.faces.new((lv[k], rv[k], rv[kn], lv[kn]))

    web_obj = _finish_bm(bm_web, name + "_Web", loc=loc, rot=rot, smooth=False)
    spars_obj = cr.join_objects(spar_objs, name + "_Spars")
    spars_obj.location = tuple(loc)
    spars_obj.rotation_euler = tuple(rot)
    cr.apply_all_transforms(spars_obj)
    return spars_obj, web_obj


def create_curved_visor_band(
    name: str,
    radius_x: float = 0.36,
    radius_y: float = 0.44,
    height: float = 0.15,
    thick: float = 0.08,
    arc_deg: float = 156.0,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bm = bmesh.new()
    segs = 14
    half_a = math.radians(arc_deg * 0.5)
    hz = height * 0.5
    rings = []
    for i in range(segs + 1):
        frac = i / float(segs)
        ang = -half_a + frac * 2.0 * half_a
        h_scale = 1.0 - 0.30 * abs(frac * 2.0 - 1.0)
        z_slant = 0.06 * abs(frac * 2.0 - 1.0)
        sx, sy = math.sin(ang), -math.cos(ang)
        pts = (
            Vector((sx * radius_x, sy * radius_y, hz * h_scale + z_slant)),
            Vector((sx * radius_x, sy * radius_y, -hz * h_scale + z_slant)),
            Vector((sx * (radius_x - thick), sy * (radius_y - thick), -hz * h_scale + z_slant)),
            Vector((sx * (radius_x - thick), sy * (radius_y - thick), hz * h_scale + z_slant)),
        )
        rings.append([bm.verts.new(p) for p in pts])

    for i in range(segs):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return _finish_bm(bm, name, loc=loc, rot=rot, smooth=True)


def create_tapered_gauntlet(
    name: str,
    p0: Sequence[float],
    p1: Sequence[float],
    r0: float,
    r1: float,
    segments: int = 10,
) -> bpy.types.Object:
    """Sleek fluted metallic forearm cyber-gauntlet cuff seamlessly mounting a scythe blade."""
    v0, v1 = Vector(p0), Vector(p1)
    diff = v1 - v0
    length = max(diff.length, 0.05)
    prof = [
        (r0 * 0.85, 0.0),
        (r0 * 1.05, length * 0.14),
        (r0 * 0.96, length * 0.45),
        (r1 * 1.12, length * 0.78),
        (r1 * 1.04, length * 0.94),
        (r1 * 0.75, length),
    ]
    q = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized())
    return cr.create_lathed_armor(
        name, prof, segments=segments, loc=v0, rot=q.to_euler("XYZ"),
        flute_count=6, flute_depth=0.012,
    )


# =============================================================================
# BUILD SCYTHECLAW
# =============================================================================


def build_scytheclaw() -> Dict[str, object]:
    cr.reset_scene()

    # 1) Rich Alien Emerald-Bronze + Gold + Razor-Chrome PBR source materials
    mat_emerald_hide = cr.make_kaiju_hide_material(
        "Scythe_EmeraldScales",
        base_dark=(0.012, 0.072, 0.056),
        base_mid=(0.036, 0.19, 0.125),
        ridge_light=(0.24, 0.34, 0.12),   # metallic emerald-bronze scale edge highlights!
        scale_freq=20.0,
        fold_freq=5.5,
        bump_strength=0.68,
        roughness_range=(0.44, 0.70),
        ao_dist=0.38,
    )
    mat_gold_plate = cr.make_brushed_metal_material(
        "Scythe_AlienGold",
        base_color=(0.74, 0.52, 0.14),
        dark_seam_color=(0.16, 0.10, 0.02),
        edge_color=(0.98, 0.82, 0.38),
        metallic=0.90,
        roughness_range=(0.20, 0.36),
        brush_scale=(4.0, 28.0, 4.0),
        bump_strength=0.14,
        ao_dist=0.30,
    )
    # Deep burnished bronze-emerald metallic sail membrane (ZERO washed-out yellow!)
    mat_sail_membrane = cr.make_brushed_metal_material(
        "Scythe_MetallicSail",
        base_color=(0.42, 0.28, 0.07),
        dark_seam_color=(0.08, 0.14, 0.10),
        edge_color=(0.88, 0.62, 0.18),
        metallic=0.72,
        roughness_range=(0.26, 0.42),
        brush_scale=(3.0, 18.0, 3.0),
        bump_strength=0.18,
        ao_dist=0.28,
    )
    mat_chrome = cr.make_brushed_metal_material(
        "Scythe_RazorSteel",
        base_color=(0.80, 0.85, 0.92),
        dark_seam_color=(0.24, 0.28, 0.35),
        edge_color=(0.99, 0.99, 1.00),
        metallic=0.97,
        roughness_range=(0.09, 0.20),
        brush_scale=(3.0, 36.0, 3.0),
        bump_strength=0.07,
        ao_dist=0.22,
    )
    mat_cyber_dark = cr.make_brushed_metal_material(
        "Scythe_CyberFrame",
        base_color=(0.09, 0.11, 0.14),
        dark_seam_color=(0.02, 0.03, 0.04),
        edge_color=(0.28, 0.32, 0.38),
        metallic=0.86,
        roughness_range=(0.34, 0.48),
        bump_strength=0.14,
    )
    mat_crimson_visor = cr.make_emissive_optic_material(
        "Scythe_CrimsonVisor",
        color=(1.0, 0.05, 0.14),
        strength=5.4,
    )
    mat_saw_glow = cr.make_emissive_optic_material(
        "Scythe_BuzzsawCore",
        color=(1.0, 0.34, 0.04),
        strength=4.8,
    )
    mat_talon = cr.make_keratin_material(
        "Scythe_KeratinTalon",
        tip_color=(0.78, 0.72, 0.56),
        root_color=(0.16, 0.13, 0.10),
        roughness=0.38,
    )

    # Athletic predatory Gigan kaiju landmarks (5.4u tall, balanced S-curved whip-tail!)
    lm = cr.default_biped_landmarks(TARGET_HEIGHT)
    lm["hips"] = (0.0, 0.20, 2.22)
    lm["spine1"] = (0.0, 0.04, 2.84)
    lm["spine2"] = (0.0, -0.18, 3.44)
    lm["chest"] = (0.0, -0.36, 3.98)
    lm["neck1"] = (0.0, -0.50, 4.42)
    lm["neck2"] = (0.0, -0.68, 4.76)
    lm["head"] = (0.0, -0.88, 5.00)
    lm["snout_tip"] = (0.0, -1.62, 4.94)
    lm["jaw_pivot"] = (0.0, -0.98, 4.78)
    lm["jaw_tip"] = (0.0, -1.52, 4.66)
    lm["shoulder_l"] = (0.86, -0.32, 4.00)
    lm["upperarm_l"] = (1.26, -0.36, 3.70)
    lm["forearm_l"] = (1.38, -0.72, 3.04)
    lm["hand_l"] = (1.28, -1.24, 2.74)
    lm["finger_l"] = (1.10, -2.10, 2.26)
    lm["thigh_l"] = (0.64, 0.14, 2.16)
    lm["shin_l"] = (0.74, -0.22, 1.22)
    lm["foot_l"] = (0.74, 0.10, 0.24)
    lm["toe_l"] = (0.74, -0.56, 0.06)
    # Muscular, arched scorpion-whip tail (4.45u reach -> bold full-frame QA silhouette!)
    lm["tail1"] = (0.0, 0.78, 1.94)
    lm["tail2"] = (0.0, 1.48, 1.50)
    lm["tail3"] = (0.0, 2.18, 1.10)
    lm["tail4"] = (0.0, 2.88, 0.84)
    lm["tail5"] = (0.0, 3.52, 0.78)
    lm["tail6"] = (0.0, 4.06, 0.90)
    lm["tail_tip"] = (0.0, 4.52, 1.12)
    lm["beam_origin"] = (0.0, -1.46, 5.04)
    lm["grab_anchor"] = (0.0, -1.62, 3.45)
    lm["hit_center"] = (0.0, -0.20, 3.22)
    lm["dorsal_glow"] = (0.0, 0.56, 3.85)

    # -------------------------------------------------------------------------
    # A. POWERFUL ORGANIC EMERALD-SCALED ANATOMY (METABALLS + SOLID LOFTED TAIL)
    # -------------------------------------------------------------------------
    mb = cr.MetaballSculptor("Scytheclaw_OrganicBody", resolution=0.082, threshold=0.44)

    # Broad powerful Gigan-class hunched torso, thick hips & muscular ribcage!
    mb.add_ellipsoid((0.0, 0.18, 2.22), (0.86, 0.78, 0.62))         # Heavy muscular pelvis
    mb.add_ellipsoid((0.0, 0.04, 2.78), (0.76, 0.70, 0.62))         # Athletic tapered abdomen
    mb.add_ellipsoid((0.0, -0.18, 3.38), (0.96, 0.82, 0.74))        # Deep muscular ribcage
    mb.add_ellipsoid((0.0, -0.34, 3.94), (1.10, 0.82, 0.68))        # Broad hunched chest
    mb.add_ellipsoid((0.0, 0.14, 3.92), (0.78, 0.66, 0.62))         # Powerful dorsal trapezius hump
    mb.add_ellipsoid((0.0, 0.56, 2.06), (0.64, 0.66, 0.52))         # Muscular tail root fusion

    # Thick arched reptilian neck
    mb.add_limb_chain(
        [
            ((0.0, -0.36, 4.14), 0.54),
            ((0.0, -0.50, 4.46), 0.45),
            ((0.0, -0.68, 4.78), 0.40),
            ((0.0, -0.88, 5.00), 0.42),
        ],
        samples_per_seg=3,
        scale_xy=(0.98, 1.10),
    )
    mb.add_ellipsoid((0.0, -0.92, 5.04), (0.42, 0.52, 0.36))        # Muscular skull base

    # Powerful biomechanical shoulders & muscular arms flowing into scythe gauntlets
    mb.add_limb_chain(
        [
            ((0.86, -0.32, 3.96), 0.46),
            ((1.24, -0.36, 3.70), 0.36),
            ((1.38, -0.70, 3.08), 0.32),
            ((1.30, -1.10, 2.80), 0.28),
        ],
        samples_per_seg=3,
        mirror_x=True,
    )

    # Heavy digitigrade thunder-thighs & muscular raptor calves!
    mb.add_limb_chain(
        [
            ((0.62, 0.16, 2.18), 0.62),
            ((0.72, -0.02, 1.68), 0.52),
            ((0.74, -0.22, 1.22), 0.40),
            ((0.74, 0.04, 0.68), 0.34),
            ((0.74, 0.10, 0.26), 0.30),
        ],
        samples_per_seg=3,
        scale_xy=(0.94, 1.16),
        mirror_x=True,
    )
    mb.add_mirrored_ellipsoid((0.74, -0.08, 0.18), (0.34, 0.48, 0.18))

    organic_torso = mb.to_mesh(voxel_size=0.056, smooth_iters=6, smooth_factor=0.5)

    # Build a 100% SOLID, continuous, smoothly tapering muscular lofted reptilian tail
    # (never dissolves into floating pieces at the thin whip tip!)
    tail_pts = [
        Vector((0.0, 0.38, 2.12)),
        Vector(lm["tail1"]),
        Vector(lm["tail2"]),
        Vector(lm["tail3"]),
        Vector(lm["tail4"]),
        Vector(lm["tail5"]),
        Vector(lm["tail6"]),
        Vector(lm["tail_tip"]),
    ]
    tail_r = [0.54, 0.44, 0.35, 0.28, 0.22, 0.17, 0.13, 0.085]
    tail_secs = []
    for idx, p in enumerate(tail_pts):
        p_prev = tail_pts[max(0, idx - 1)]
        p_next = tail_pts[min(len(tail_pts) - 1, idx + 1)]
        tang = (p_next - p_prev).normalized()
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(tang)
        tail_secs.append((p, tail_r[idx] * 0.94, tail_r[idx] * 1.12, q.to_euler("XYZ")))
    organic_tail = cr.create_lofted_tube("Scytheclaw_TailHull", tail_secs, ring_verts=14, smooth=True)

    # Join organic body + solid tail, then apply sculptural reptilian scale/fold displacement!
    organic_obj = cr.join_objects([organic_torso, organic_tail], "Scytheclaw_OrganicHull")
    cr.apply_organic_displacement(
        organic_obj,
        subsurf_levels=1,
        voronoi_scale=0.14,
        voronoi_strength=0.024,
        fold_scale=0.38,
        fold_strength=0.026,
        grain_scale=0.06,
        grain_strength=0.008,
    )
    org_tris = cr.decimate_to_target(organic_obj, 6000)
    cr.assign_material(organic_obj, mat_emerald_hide)
    print(f"[scytheclaw] Solid organic sculpted hull decimated to {org_tris} tris.")

    # -------------------------------------------------------------------------
    # B. CYBERNETIC HARD-SURFACE ATTACHMENTS (RIGID WEIGHTED PER BONE)
    # -------------------------------------------------------------------------
    cyber_parts: List[bpy.types.Object] = []
    rigid_bones: Set[str] = set()

    def add_cyber(obj: bpy.types.Object, mat: bpy.types.Material, bone: str):
        cr.assign_material(obj, mat)
        cr.assign_rigid_part_bone(obj, bone)
        cyber_parts.append(obj)
        rigid_bones.add(bone)
        return obj

    # --- B1. ICONIC CYCLOPS VISOR HEAD, FOREHEAD CREST, TWIN BEAK MANDIBLES & JAW ---
    add_cyber(
        cr.create_lathed_armor(
            "HeadHelmet",
            [(0.08, -0.20), (0.38, -0.08), (0.42, 0.08), (0.34, 0.24), (0.18, 0.34), (0.05, 0.36)],
            segments=16, scale_x=0.96, scale_y=1.24, loc=(0.0, -0.92, 5.04),
        ),
        mat_emerald_hide,
        "Head",
    )
    # Iconic glowing crimson cyclops wrap-around visor!
    add_cyber(
        create_curved_visor_band(
            "CyclopsVisor", radius_x=0.39, radius_y=0.47, height=0.16, thick=0.09, arc_deg=158.0,
            loc=(0.0, -0.96, 5.08), rot=(0.08, 0.0, 0.0),
        ),
        mat_crimson_visor,
        "Head",
    )
    # Sinister angled gilded brow cowl overhanging cyclops visor
    add_cyber(
        create_curved_visor_band(
            "VisorBrowCowl", radius_x=0.42, radius_y=0.51, height=0.085, thick=0.11, arc_deg=168.0,
            loc=(0.0, -0.96, 5.19), rot=(0.14, 0.0, 0.0),
        ),
        mat_gold_plate,
        "Head",
    )
    # Tall swept-back metallic forehead crest horn
    crest_secs = [
        ((0.0, -1.18, 5.20), 0.09, 0.16, (-0.36, 0.0, 0.0)),
        ((0.0, -0.98, 5.46), 0.062, 0.12, (-0.52, 0.0, 0.0)),
        ((0.0, -0.66, 5.78), 0.036, 0.082, (-0.66, 0.0, 0.0)),
        ((0.0, -0.34, 6.02), 0.008, 0.022, (-0.75, 0.0, 0.0)),
    ]
    add_cyber(cr.create_lofted_tube("HeadCrestHorn", crest_secs, ring_verts=6, smooth=False), mat_chrome, "Head")
    add_cyber(
        cr.create_chamfered_box("ForeheadEmitter", (0.11, 0.11, 0.14), loc=(0.0, -1.30, 5.26), rot=(0.35, 0.0, 0.0), bevel_width=0.014),
        mat_saw_glow,
        "Head",
    )
    # Sharp hooked metallic upper avian beak
    beak_secs = [
        ((0.0, -1.16, 4.94), 0.22, 0.14, (math.pi * 0.5, 0.0, 0.0)),
        ((0.0, -1.42, 4.92), 0.14, 0.10, (math.pi * 0.56, 0.0, 0.0)),
        ((0.0, -1.66, 4.82), 0.02, 0.03, (math.pi * 0.68, 0.0, 0.0)),
    ]
    add_cyber(cr.create_lofted_tube("UpperBeak", beak_secs, ring_verts=6, smooth=False), mat_gold_plate, "Head")

    # Twin curved chrome beak mandibles flanking the snout + swept metallic ear blades
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        mand_secs = [
            ((0.30 * sx, -1.04, 4.88), 0.085, 0.085, (math.pi * 0.5, 0.0, -0.36 * sx)),
            ((0.42 * sx, -1.30, 4.84), 0.062, 0.068, (math.pi * 0.54, 0.0, 0.10 * sx)),
            ((0.32 * sx, -1.54, 4.78), 0.036, 0.042, (math.pi * 0.58, 0.0, 0.45 * sx)),
            ((0.18 * sx, -1.68, 4.70), 0.010, 0.012, (math.pi * 0.62, 0.0, 0.65 * sx)),
        ]
        add_cyber(cr.create_lofted_tube(f"BeakMandible_{side}", mand_secs, ring_verts=6, smooth=False), mat_chrome, "Head")
        ear_secs = [
            ((0.34 * sx, -0.88, 5.06), 0.06, 0.08, (-0.5, -0.32 * sx, 0.0)),
            ((0.48 * sx, -0.60, 5.22), 0.036, 0.056, (-0.6, -0.32 * sx, 0.0)),
            ((0.58 * sx, -0.32, 5.38), 0.010, 0.016, (-0.7, -0.32 * sx, 0.0)),
        ]
        add_cyber(cr.create_lofted_tube(f"HeadEarSpike_{side}", ear_secs, ring_verts=6, smooth=False), mat_gold_plate, "Head")

    # Articulated lower jaw (`Jaw` bone) with curved metallic chin beak & fangs
    lj_secs = [
        ((0.0, -0.98, 4.78), 0.21, 0.10, (math.pi * 0.5, 0.0, 0.0)),
        ((0.0, -1.26, 4.70), 0.15, 0.08, (math.pi * 0.5, 0.0, 0.0)),
        ((0.0, -1.52, 4.66), 0.03, 0.04, (math.pi * 0.42, 0.0, 0.0)),
    ]
    add_cyber(cr.create_lofted_tube("LowerJawBeak", lj_secs, ring_verts=6, smooth=False), mat_gold_plate, "Jaw")
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        for fi in range(3):
            f_obj = cr.create_curved_fang(f"JawFang_{side}_{fi}", length=0.085, base_radius=0.020, curve_y=0.010, point_down=False)
            f_obj.location = ((0.14 - fi * 0.028) * sx, -1.16 - fi * 0.10, 4.76)
            cr.apply_all_transforms(f_obj)
            add_cyber(f_obj, mat_talon, "Jaw")

    # Sculpted golden neck armor plates (front gorget bands, not awkward floating rings!)
    for ni, (ny, nz, bn) in enumerate(((-0.54, 4.38, "Neck_01"), (-0.68, 4.64, "Neck_01"), (-0.82, 4.86, "Neck_02"))):
        add_cyber(
            cr.create_chamfered_box(
                f"NeckGorget_{ni}", (0.58 - ni * 0.06, 0.36, 0.18),
                loc=(0.0, ny - 0.16, nz), rot=(0.48, 0.0, 0.0), bevel_width=0.020,
            ),
            mat_gold_plate,
            bn,
        )

    # --- B2. GLOWING ROTATING BUZZSAW BELLY/CHEST WHEEL & ARMORED RIB PLATES ---
    add_cyber(
        cr.create_chamfered_box("BuzzsawHousing", (0.34, 0.64, 1.44), loc=(0.0, -0.78, 3.24), rot=(-0.18, 0.0, 0.0), bevel_width=0.028),
        mat_cyber_dark,
        "Spine_02",
    )
    add_cyber(
        create_buzzsaw_wheel("TorsoBuzzsawWheel", outer_r=0.72, inner_r=0.45, thickness=0.12, teeth=18, loc=(0.0, -1.02, 3.22)),
        mat_chrome,
        "Spine_02",
    )
    add_cyber(
        cr.create_lathed_armor(
            "BuzzsawPlasmaHub",
            [(0.02, -0.10), (0.34, -0.09), (0.42, 0.0), (0.34, 0.09), (0.02, 0.10)],
            segments=16, loc=(0.0, -1.02, 3.22), rot=(0.0, math.pi * 0.5, 0.0),
        ),
        mat_saw_glow,
        "Spine_02",
    )
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        # Heavy curved pectoral golden armor shields framing upper buzzsaw
        add_cyber(
            cr.create_chamfered_box(
                f"ChestGoldPlate_{side}", (0.56, 0.34, 0.52),
                loc=(0.50 * sx, -0.88, 3.84), rot=(-0.20, 0.16 * sx, 0.34 * sx), bevel_width=0.032,
            ),
            mat_gold_plate,
            "Chest",
        )
        # 4 overlapping golden thoracic rib armor plates wrapping around muscular abdomen
        for ri, rz in enumerate((3.48, 3.20, 2.92, 2.64)):
            rx_pos = (0.42 - ri * 0.028) * sx
            ry_pos = -0.78 + ri * 0.065
            r_bone = "Spine_02" if ri < 2 else "Spine_01"
            add_cyber(
                cr.create_chamfered_box(
                    f"BellyGoldRib_{side}_{ri}", (0.44 - ri * 0.03, 0.26, 0.21),
                    loc=(rx_pos, ry_pos, rz), rot=(-0.14, 0.0, 0.44 * sx), bevel_width=0.022,
                ),
                mat_gold_plate,
                r_bone,
            )

    # --- B3. THREE DRAMATIC METALLIC FAN-LIKE DORSAL WING-SAILS ---
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        sp, wb = create_dorsal_fan_sail(
            f"DorsalFan_{side}", span_len=1.72, spread_deg=52.0, spars=4,
            loc=(0.38 * sx, 0.32, 3.92),
            rot=(math.radians(-46.0), math.radians(-38.0 * sx), math.radians(16.0 * sx)),
        )
        add_cyber(sp, mat_gold_plate, "Chest")
        add_cyber(wb, mat_sail_membrane, "Chest")

    sp_c, wb_c = create_dorsal_fan_sail(
        "DorsalFan_Center", span_len=1.42, spread_deg=44.0, spars=4,
        loc=(0.0, 0.48, 3.36),
        rot=(math.radians(-70.0), 0.0, 0.0),
    )
    add_cyber(sp_c, mat_gold_plate, "Spine_02")
    add_cyber(wb_c, mat_sail_membrane, "Spine_02")

    # --- B4. SPIKY SHOULDER PAULDRONS, TAPERED GAUNTLETS & COLOSSAL SCYTHE-HOOK ARMS ---
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        add_cyber(
            cr.create_lathed_armor(
                f"ShoulderPauldron_{side}",
                [(0.38, -0.22), (0.50, -0.02), (0.44, 0.20), (0.22, 0.32), (0.05, 0.34)],
                segments=14, scale_x=0.98, scale_y=1.22,
                loc=(1.08 * sx, -0.34, 3.94), rot=(0.0, -0.44 * sx, 0.0),
            ),
            mat_gold_plate,
            f"Shoulder_{side}",
        )
        # Twin swept chrome shoulder horn-blades
        sh_horn = [
            ((1.18 * sx, -0.30, 4.10), 0.095, 0.085, (0.0, -0.66 * sx, 0.0)),
            ((1.54 * sx, -0.20, 4.46), 0.050, 0.046, (0.0, -0.82 * sx, 0.0)),
            ((1.84 * sx, -0.08, 4.78), 0.010, 0.014, (0.0, -0.92 * sx, 0.0)),
        ]
        add_cyber(cr.create_lofted_tube(f"ShoulderSpike_{side}", sh_horn, ring_verts=6, smooth=False), mat_chrome, f"Shoulder_{side}")

        # Sleek conical armored cyber-forearm gauntlet flowing seamlessly into the giant scythe!
        fa_p0 = Vector((1.38 * sx, -0.70, 3.06))
        fa_p1 = Vector((1.28 * sx, -1.24, 2.74))
        add_cyber(
            create_tapered_gauntlet(f"ForearmGauntlet_{side}", fa_p0, fa_p1, r0=0.30, r1=0.25, segments=12),
            mat_gold_plate,
            f"Forearm_{side}",
        )
        add_cyber(
            cr.create_piston_assembly(
                f"ArmCyberPiston_{side}",
                (1.22 * sx, -0.60, 3.24), (1.22 * sx, -1.08, 2.86),
                outer_r=0.055, inner_r=0.030, segments=8,
            ),
            mat_chrome,
            f"Forearm_{side}",
        )
        # Backward-sweeping elbow razor fin
        eb_secs = [
            ((1.44 * sx, -0.58, 3.12), 0.075, 0.088, (0.9, 0.0, 0.0)),
            ((1.54 * sx, -0.26, 3.36), 0.038, 0.048, (1.0, 0.0, 0.0)),
            ((1.62 * sx, 0.02, 3.56), 0.008, 0.012, (1.1, 0.0, 0.0)),
        ]
        add_cyber(cr.create_lofted_tube(f"ElbowBlade_{side}", eb_secs, ring_verts=6, smooth=False), mat_chrome, f"Forearm_{side}")

        # COLOSSAL BROAD CURVED RAZOR-STEEL SCYTHE-HOOK BLADE! (`Hand_L/R`)
        scythe = create_curved_scythe_blade(
            f"ScytheHook_{side}",
            length=1.68, root_width=0.35, thickness=0.16, hook_drop=0.74, inward_curve=0.30,
            side_sign=sx, glow_edge_only=False,
        )
        scythe.location = (1.28 * sx, -1.20, 2.74)
        scythe.rotation_euler = (0.14, 0.0, -0.10 * sx)
        cr.apply_all_transforms(scythe)
        add_cyber(scythe, mat_chrome, f"Hand_{side}")

        scythe_glow = create_curved_scythe_blade(
            f"ScytheEdgeGlow_{side}",
            length=1.66, root_width=0.35, thickness=0.16, hook_drop=0.74, inward_curve=0.30,
            side_sign=sx, glow_edge_only=True,
        )
        scythe_glow.location = (1.28 * sx, -1.20, 2.74)
        scythe_glow.rotation_euler = (0.14, 0.0, -0.10 * sx)
        cr.apply_all_transforms(scythe_glow)
        add_cyber(scythe_glow, mat_crimson_visor, f"Hand_{side}")

        # Inner wrist counter-claw hook
        sub_spur = cr.create_curved_claw(f"WristSpur_{side}", length=0.44, base_radius=0.068, droop=0.20)
        sub_spur.location = (1.14 * sx, -1.22, 2.58)
        sub_spur.rotation_euler = (0.28, 0.0, 0.24 * sx)
        cr.apply_all_transforms(sub_spur)
        add_cyber(sub_spur, mat_gold_plate, f"Hand_{side}")

    # --- B5. ARMORED RAPTOR KNEE BLADES, SHIN GUARDS & RAZOR TALONS ---
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        add_cyber(
            cr.create_chamfered_box(
                f"KneeArmor_{side}", (0.36, 0.26, 0.38),
                loc=(0.74 * sx, -0.44, 1.24), rot=(0.24, 0.0, 0.0), bevel_width=0.026,
            ),
            mat_gold_plate,
            f"Shin_{side}",
        )
        k_spur = cr.create_curved_claw(f"KneeSpur_{side}", length=0.36, base_radius=0.065, droop=-0.10)
        k_spur.location = (0.74 * sx, -0.50, 1.34)
        cr.apply_all_transforms(k_spur)
        add_cyber(k_spur, mat_chrome, f"Shin_{side}")

        add_cyber(
            cr.create_chamfered_box(
                f"ShinGuard_{side}", (0.32, 0.24, 0.72),
                loc=(0.74 * sx, -0.18, 0.72), rot=(-0.22, 0.0, 0.0), bevel_width=0.022,
            ),
            mat_gold_plate,
            f"Shin_{side}",
        )
        add_cyber(
            cr.create_piston_assembly(
                f"AnklePiston_{side}",
                (0.74 * sx, 0.24, 1.12), (0.74 * sx, 0.34, 0.28),
                outer_r=0.054, inner_r=0.030, segments=8,
            ),
            mat_chrome,
            f"Shin_{side}",
        )

        # Wide 3-toed predatory avian-raptor talons + rear dewclaw resting cleanly on Z=0
        for ti, (tx_off, ty_pos, t_yaw, t_len) in enumerate((
            (-0.22 * sx, -0.34, 0.28 * sx, 0.48),
            (0.0, -0.42, 0.0, 0.56),
            (0.22 * sx, -0.34, -0.28 * sx, 0.48),
        )):
            add_cyber(
                cr.create_chamfered_box(
                    f"ToeArm_{side}_{ti}", (0.16, 0.32, 0.16),
                    loc=(0.74 * sx + tx_off, ty_pos + 0.08, 0.10), rot=(0.0, 0.0, t_yaw), bevel_width=0.016,
                ),
                mat_gold_plate,
                f"Toe_{side}",
            )
            talon = cr.create_curved_claw(f"FootTalon_{side}_{ti}", length=t_len, base_radius=0.078, droop=0.10)
            talon.location = (0.74 * sx + tx_off * 1.15, ty_pos - 0.02, 0.12)
            talon.rotation_euler = (0.0, 0.0, t_yaw)
            cr.apply_all_transforms(talon)
            add_cyber(talon, mat_chrome, f"Toe_{side}")

        rear_claw = cr.create_curved_claw(f"RearTalon_{side}", length=0.38, base_radius=0.068, droop=0.08)
        rear_claw.location = (0.74 * sx, 0.30, 0.12)
        rear_claw.rotation_euler = (0.0, 0.0, math.pi)
        cr.apply_all_transforms(rear_claw)
        add_cyber(rear_claw, mat_chrome, f"Foot_{side}")

    # --- B6. TAIL DORSAL BLADES & WHIP-BLADED SCORPION STINGER TIP ---
    t_nodes = [Vector(lm[f"tail{i}"]) for i in range(1, 7)] + [Vector(lm["tail_tip"])]
    for i in range(6):
        mid = 0.5 * (t_nodes[i] + t_nodes[i + 1])
        bn = f"Tail_0{i + 1}"
        sp_h = 0.34 * (1.0 - i * 0.10)
        blade_secs = [
            ((0.0, mid.y - 0.10, mid.z + 0.10), 0.055, 0.14, (-0.5, 0.0, 0.0)),
            ((0.0, mid.y + 0.08, mid.z + 0.10 + sp_h * 0.62), 0.032, 0.09, (-0.7, 0.0, 0.0)),
            ((0.0, mid.y + 0.26, mid.z + 0.10 + sp_h), 0.008, 0.018, (-0.85, 0.0, 0.0)),
        ]
        add_cyber(cr.create_lofted_tube(f"TailFinBlade_{i}", blade_secs, ring_verts=6, smooth=False), mat_gold_plate, bn)

    # Wicked Twin-Pronged Chrome Whip-Blade Tail Tip (`Tail_06`)
    t_tip = t_nodes[-1]
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        prong_secs = [
            ((0.06 * sx, t_tip.y - 0.14, t_tip.z - 0.02), 0.065, 0.075, (math.pi * 0.42, 0.0, 0.28 * sx)),
            ((0.24 * sx, t_tip.y + 0.18, t_tip.z + 0.14), 0.044, 0.056, (math.pi * 0.38, 0.0, -0.10 * sx)),
            ((0.08 * sx, t_tip.y + 0.52, t_tip.z + 0.36), 0.010, 0.015, (math.pi * 0.32, 0.0, -0.45 * sx)),
        ]
        add_cyber(cr.create_lofted_tube(f"TailWhipBlade_{side}", prong_secs, ring_verts=6, smooth=False), mat_chrome, "Tail_06")
    add_cyber(
        cr.create_chamfered_box("TailStingerCore", (0.12, 0.28, 0.12), loc=(0.0, t_tip.y, t_tip.z + 0.02), rot=(0.35, 0.0, 0.0), bevel_width=0.016),
        mat_crimson_visor,
        "Tail_06",
    )

    # -------------------------------------------------------------------------
    # C. JOIN ORGANIC + CYBER PARTS, TRIANGULATE, GROUND, UV & CYCLES BAKE
    # -------------------------------------------------------------------------
    scythe_obj = cr.join_objects([organic_obj] + cyber_parts, "Scytheclaw_Mesh")

    tri_mod = scythe_obj.modifiers.new("CleanTri", "TRIANGULATE")
    tri_mod.quad_method = "BEAUTY"
    tri_mod.ngon_method = "BEAUTY"
    cr.apply_all_modifiers(scythe_obj)

    bpy.context.view_layer.update()
    zs = [(scythe_obj.matrix_world @ Vector(c)).z for c in scythe_obj.bound_box]
    cur_zmin, cur_zmax = min(zs), max(zs)
    cur_h = cur_zmax - cur_zmin
    scale_f = TARGET_HEIGHT / max(cur_h, 1e-4)
    dz_shift = -cur_zmin * scale_f

    final_h, bmin, bmax = cr.ground_and_center_objects([scythe_obj], target_height=TARGET_HEIGHT, center_xy=False)
    tris = cr.get_mesh_tri_count(scythe_obj)
    print(f"[scytheclaw] Grounded mesh: H={final_h:.3f}u, Z=[{bmin.z:.4f}, {bmax.z:.4f}], raw tris={tris}")

    for k, v in list(lm.items()):
        if k == "root":
            lm[k] = (0.0, 0.0, 0.0)
        else:
            lm[k] = (v[0] * scale_f, v[1] * scale_f, max(0.0, v[2] * scale_f + dz_shift))

    if tris > 14800:
        tris = cr.decimate_to_target(scythe_obj, 14200)
        print(f"[scytheclaw] Decimated mesh to {tris} tris.")

    cr.smart_uv_unwrap(scythe_obj, angle_limit_deg=56.0, island_margin=0.006)
    cr.bake_pbr_to_single_material(
        low_obj=scythe_obj,
        high_obj=None,
        name_prefix="Scytheclaw",
        tex_size=1024,
        emissive_size=512,
        samples=18,
        has_emissive=True,
        emissive_strength=2.9,
        margin=10,
    )

    arm_obj, sockets = cr.build_kaiju_armature(
        "Scytheclaw",
        lm,
        include_tail=True,
        include_wings=False,
        tri_headed=False,
        king_joe_units=False,
    )
    cr.bind_organic_mesh(
        scythe_obj,
        arm_obj,
        max_influences=4,
        preweighted_groups=rigid_bones,
    )

    clips = cr.generate_combat_animations(
        arm_obj,
        weight_scale=0.92,
        stride_scale=1.18,
        tail_amp=1.12,
        king_joe_split=False,
        has_wings=False,
        tri_headed=False,
        stance_pitch=6.0,
    )
    print(f"[scytheclaw] Generated {len(clips)} canonical 30 FPS NLA clips.")

    stats = cr.export_titan_glb(OUT_GLB, arm_obj, [scythe_obj], sockets=sockets, image_format="WEBP")
    cr.render_qa_sheet(
        OUT_GLB,
        OUT_QA,
        title="SCYTHECLAW",
        panel_res=(720, 480),
        samples=20,
    )
    return stats


if __name__ == "__main__":
    build_scytheclaw()
