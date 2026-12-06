"""
KAIJU: TITAN MELEE — TRIDRAKO PRIME (`tridrako_prime`) Procedural 3D Builder
King Ghidorah / Cyber-KG Final Boss — THE SHOWSTOPPER (7.0u tall, ~17k-20.5k tris).

Features:
- Colossal 7.0u golden-bronze three-headed cosmic storm dragon boss using KAIJU_RIG_V1
  with `include_wings=True`, `tri_headed=True`, `twin_tail=True` (53 bones, <= 60 cap).
- Three long serpentine armored necks with horned draconic heads:
  * Center Neck & Head: Xylar cybernetic titanium-chrome reinforcement collars & faceted
    armored cyber-dragon skull, swept chrome horns, blazing electric-cyan cyber optics,
    articulated steel jaw & glowing cyan plasma throat core.
  * Flanking Left & Right Necks & Heads: Organic metallic gold-bronze scaled serpentine
    dragon necks with dorsal mane crests, snarling horned draconic skulls with sweeping
    imperial twin crown horns + cheek frills, blazing electric-gold eyes & ivory fangs.
- Enormous ~10.8u twin tattered bat-dragon wings with muscular wing-arms, curved wing-thumb
  talons, 5 ribbed golden wing-finger bones per wing, deeply scalloped tattered bronze-gold
  membranes (double-sided solid thickness), and glowing electric lightning energy veins.
- Heavy muscular golden-scaled torso wrapped in an armored Xylar titanium chest harness
  housing a circular glowing electric-cyan alien plasma reactor core & capture emitters.
- Thick clawed dragon pillar legs resting flat at Z=0.0 + twin symmetrically splayed spiked
  golden mace tails (synced millimeter-exact to KAIJU_RIG_V1 `Tail_01..06` & `Tail_R_01..04`).
- Anatomical bone-chain weight isolation (zero cross-neck, cross-tail, or wing-to-torso bleed!),
  Cycles CUDA 1024px 4-map PBR bake, 21 canonical 30 FPS NLA clips, WebP `.glb` export, and
  4-view studio Cycles QA render.

Usage:
    D:\\Blender\\blender.exe --background --python tools/blender/build_tridrako_prime.py
"""

from __future__ import annotations

import math
import os
import sys
from typing import Dict, Iterable, List, Sequence, Set, Tuple

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_rig as cr

OUT_GLB = os.path.join(PROJECT_ROOT, "public", "assets", "models", "titans", "tridrako_prime.glb")
OUT_QA = os.path.join(PROJECT_ROOT, "tools", "blender", "qa", "tridrako_prime_qa.png")

TARGET_HEIGHT = 7.0


# =============================================================================
# CUSTOM GOLDEN DRAGON SCALE MATERIAL & GEOMETRY BUILDERS
# =============================================================================


def make_golden_dragon_scale_material(
    name: str = "Tridrako_GoldenScales",
    base_dark: Tuple[float, float, float] = (0.28, 0.16, 0.025),
    base_mid: Tuple[float, float, float] = (0.76, 0.52, 0.10),
    ridge_light: Tuple[float, float, float] = (1.00, 0.84, 0.34),
    metallic: float = 0.78,
    scale_freq: float = 18.0,
    bump_strength: float = 0.62,
) -> bpy.types.Material:
    """Metallic burnished gold-bronze reptilian dragon scales with Voronoi relief & AO crevices."""
    mat = cr.make_kaiju_hide_material(
        name,
        base_dark=base_dark,
        base_mid=base_mid,
        ridge_light=ridge_light,
        scale_freq=scale_freq,
        fold_freq=5.0,
        bump_strength=bump_strength,
        roughness_range=(0.24, 0.48),
        ao_dist=0.45,
    )
    bsdf = cr._get_bsdf(mat)
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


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


def create_curved_horn(
    name: str,
    pts_radii: Sequence[Tuple[Sequence[float], float]],
    ring_verts: int = 8,
    smooth: bool = False,
) -> bpy.types.Object:
    """Create a swept curved draconic horn or ridge blade along 3D spline points."""
    secs = []
    pts = [Vector(p) for p, _ in pts_radii]
    for i, (p, r) in enumerate(pts_radii):
        p_prev = pts[max(0, i - 1)]
        p_next = pts[min(len(pts) - 1, i + 1)]
        tang = (p_next - p_prev)
        if tang.length < 1e-5:
            tang = Vector((0.0, 0.0, 1.0))
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(tang.normalized())
        secs.append((p, r, r * 1.12, q.to_euler("XYZ")))
    return cr.create_lofted_tube(name, secs, ring_verts=ring_verts, smooth=smooth)


def create_spline_tube(
    name: str,
    pts_radii: Sequence[Tuple[Sequence[float], float, float]],
    ring_verts: int = 12,
    smooth: bool = True,
) -> bpy.types.Object:
    """Solid tapered elliptical tube along 3D control points `(pos, rx, ry)`."""
    secs = []
    pts = [Vector(p) for p, _, _ in pts_radii]
    for i, (p, rx, ry) in enumerate(pts_radii):
        p_prev = pts[max(0, i - 1)]
        p_next = pts[min(len(pts) - 1, i + 1)]
        tang = (p_next - p_prev)
        if tang.length < 1e-5:
            tang = Vector((0.0, 0.0, 1.0))
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(tang.normalized())
        secs.append((p, rx, ry, q.to_euler("XYZ")))
    return cr.create_lofted_tube(name, secs, ring_verts=ring_verts, smooth=smooth)


def create_tattered_wing_panel(
    name: str,
    rib_a: Sequence[Vector],
    rib_b: Sequence[Vector],
    thickness: float = 0.036,
    tatter_depth: float = 0.28,
) -> bpy.types.Object:
    """
    Create a double-sided sculpted tattered bat-dragon wing membrane between two
    4-point bone ribs (`rib_a`, `rib_b`), with jagged/scalloped tattered trailing edge
    and natural arched wind-camber!
    """
    bm = bmesh.new()
    # Grid: u across span between rib_a (u=0) and rib_b (u=1), v along rib length (v=0..1)
    nu = 4
    nv = 4

    def eval_rib(rib: Sequence[Vector], t: float) -> Vector:
        # Piecewise linear interpolation along rib control points
        f = t * (len(rib) - 1)
        idx = min(len(rib) - 2, int(f))
        frac = f - idx
        return rib[idx].lerp(rib[idx + 1], frac)

    top_grid: List[List[bmesh.types.BMVert]] = []
    bot_grid: List[List[bmesh.types.BMVert]] = []

    for iv in range(nv + 1):
        tv = iv / float(nv)
        pa = eval_rib(rib_a, tv)
        pb = eval_rib(rib_b, tv)
        row_t = []
        row_b = []
        for iu in range(nu + 1):
            tu = iu / float(nu)
            p = pa.lerp(pb, tu)
            # Natural aerodynamic camber bulge (slight rearward billow in middle of bay)
            camber = math.sin(tu * math.pi) * math.sin(tv * math.pi) * 0.14
            p = p + Vector((0.0, camber, 0.0))

            # Dramatic tattered scalloped trailing edge at v == 1 (between finger tips!)
            if iv == nv and 0 < iu < nu:
                # Deep scalloped notch + jagged tatter rip in middle of each wing bay
                scallop = math.sin(tu * math.pi) * tatter_depth
                rip = 0.14 if iu == nu // 2 else 0.0
                # Pull trailing edge back toward wing root along the rib direction
                dir_a = (rib_a[0] - rib_a[-1]).normalized()
                dir_b = (rib_b[0] - rib_b[-1]).normalized()
                pull_dir = dir_a.lerp(dir_b, tu).normalized()
                p = p + pull_dir * (scallop + rip)

            # Membrane normal roughly along +/-Y (front/back of spread wings)
            off = Vector((0.0, thickness * 0.5, 0.0))
            row_t.append(bm.verts.new(p + off))
            row_b.append(bm.verts.new(p - off))
        top_grid.append(row_t)
        bot_grid.append(row_b)

    # Front & Back membrane faces
    for iv in range(nv):
        for iu in range(nu):
            bm.faces.new((top_grid[iv][iu], top_grid[iv][iu + 1], top_grid[iv + 1][iu + 1], top_grid[iv + 1][iu]))
            bm.faces.new((bot_grid[iv][iu + 1], bot_grid[iv][iu], bot_grid[iv + 1][iu], bot_grid[iv + 1][iu + 1]))

    # Stitch outer perimeter edges so membrane is 100% watertight solid!
    for iu in range(nu):
        bm.faces.new((top_grid[0][iu], bot_grid[0][iu], bot_grid[0][iu + 1], top_grid[0][iu + 1]))
        bm.faces.new((top_grid[nv][iu + 1], bot_grid[nv][iu + 1], bot_grid[nv][iu], top_grid[nv][iu]))
    for iv in range(nv):
        bm.faces.new((top_grid[iv + 1][0], bot_grid[iv + 1][0], bot_grid[iv][0], top_grid[iv][0]))
        bm.faces.new((top_grid[iv][nu], bot_grid[iv][nu], bot_grid[iv + 1][nu], top_grid[iv + 1][nu]))

    return _finish_bm(bm, name, smooth=True)


def build_dragon_head_assembly(
    prefix: str,
    head_pos: Vector,
    snout_tip: Vector,
    jaw_pivot: Vector,
    jaw_tip: Vector,
    head_bone: str,
    jaw_bone: str,
    is_cyber: bool,
    yaw_flare: float,
    mats: Dict[str, bpy.types.Material],
) -> List[Tuple[bpy.types.Object, str]]:
    """
    Build a fierce, deeply sculpted horned dragon head (either Xylar Cyber-Reinforced
    Center Head OR Organic Golden Imperial Dragon Flanking Head).
    Returns list of `(mesh_obj, rigid_bone_name)`.
    """
    out: List[Tuple[bpy.types.Object, str]] = []
    # Orientation basis from head_pos toward snout_tip (approx -Y, with slight outward yaw flare)
    fwd = (snout_tip - head_pos).normalized()
    up = Vector((0.0, 0.0, 1.0))
    right = fwd.cross(up).normalized()  # note: when fwd=(0,-1,0), fwd x up = (-1,0,0) = -X (Right!)
    left = -right                       # +X = Character Left
    up = right.cross(fwd).normalized()

    def to_world(lx: float, ly_fwd: float, lz_up: float) -> Vector:
        # lx: +Left/-Right, ly_fwd: +toward snout/-toward back of skull, lz_up: +up
        return head_pos + left * lx + fwd * ly_fwd + up * lz_up

    def add_part(obj: bpy.types.Object, mat: bpy.types.Material, bn: str):
        cr.assign_material(obj, mat)
        out.append((obj, bn))

    # Material choices differentiate Center Cyber Head vs Flanking Organic Golden Dragons!
    m_skull = mats["cyber_titanium"] if is_cyber else mats["gold_scales"]
    m_trim = mats["xylar_dark"] if is_cyber else mats["gold_metal"]
    m_horn = mats["chrome"] if is_cyber else mats["ivory"]
    m_eye = mats["cyan_emit"] if is_cyber else mats["gold_emit"]
    m_throat = mats["cyan_emit"] if is_cyber else mats["gold_emit"]
    m_fang = mats["chrome"] if is_cyber else mats["ivory"]

    # 1. Sculpted Upper Cranium & Tapered Predatory Snout (smooth multi-section dragon skull)
    skull_len = (snout_tip - head_pos).length
    skull_pts = [
        (to_world(0.0, -0.22, 0.08), 0.34, 0.28),
        (to_world(0.0, 0.06, 0.14), 0.36, 0.30),
        (to_world(0.0, skull_len * 0.42, 0.10), 0.28, 0.22),
        (to_world(0.0, skull_len * 0.78, 0.06), 0.20, 0.15),
        (to_world(0.0, skull_len * 1.04, 0.03), 0.11, 0.10),
    ]
    add_part(create_spline_tube(f"{prefix}_UpperSkull", skull_pts, ring_verts=10, smooth=not is_cyber), m_skull, head_bone)

    # 2. Raised Nasal Bridge & Crown Crest Armor Plate
    crest_pts = [
        (to_world(0.0, -0.18, 0.34), 0.16, 0.10),
        (to_world(0.0, 0.20, 0.34), 0.18, 0.11),
        (to_world(0.0, skull_len * 0.65, 0.22), 0.12, 0.08),
        (to_world(0.0, skull_len * 0.96, 0.14), 0.06, 0.05),
    ]
    add_part(create_spline_tube(f"{prefix}_NasalCrest", crest_pts, ring_verts=6, smooth=False), m_trim, head_bone)

    # 3. Fierce Brow Ridges, Blazing Glowing Optics, Imperial Twin Horns & Cheek Frill Horns!
    for sx, sname in ((1.0, "L"), (-1.0, "R")):
        # Glowing Eye / Cyber Optic Slit
        eye_p = to_world(0.24 * sx, 0.26, 0.16)
        eye_pts = [
            (to_world(0.22 * sx, 0.16, 0.18), 0.065, 0.055),
            (to_world(0.24 * sx, 0.34, 0.15), 0.055, 0.045),
            (to_world(0.20 * sx, 0.46, 0.13), 0.025, 0.025),
        ]
        add_part(create_spline_tube(f"{prefix}_Eye_{sname}", eye_pts, ring_verts=8, smooth=True), m_eye, head_bone)

        # Angry overhanging dragon brow ridge
        brow_pts = [
            (to_world(0.20 * sx, 0.04, 0.28), 0.085),
            (to_world(0.28 * sx, 0.28, 0.25), 0.075),
            (to_world(0.20 * sx, 0.54, 0.19), 0.045),
        ]
        add_part(create_curved_horn(f"{prefix}_Brow_{sname}", brow_pts, ring_verts=6, smooth=False), m_trim, head_bone)

        # Sweeping Imperial Main Crown Horn (King Ghidorah's iconic curved twin dragon horns!)
        horn_main = [
            (to_world(0.22 * sx, -0.02, 0.26), 0.095),
            (to_world(0.38 * sx, -0.32, 0.48), 0.068),
            (to_world(0.50 * sx, -0.64, 0.68), 0.040),
            (to_world(0.56 * sx, -0.92, 0.80), 0.012),
        ]
        add_part(create_curved_horn(f"{prefix}_CrownHorn_{sname}", horn_main, ring_verts=7, smooth=False), m_horn, head_bone)

        # Secondary Lower Swept Cheek Horn / Cyber Frill Ear
        horn_cheek = [
            (to_world(0.30 * sx, -0.06, 0.06), 0.072),
            (to_world(0.52 * sx, -0.30, 0.12), 0.046),
            (to_world(0.68 * sx, -0.56, 0.16), 0.012),
        ]
        add_part(create_curved_horn(f"{prefix}_CheekHorn_{sname}", horn_cheek, ring_verts=6, smooth=False), m_horn, head_bone)

        # Upper Fangs (4 razor curved fangs per side!)
        for fi in range(4):
            f_dist = 0.34 + fi * 0.17
            f_x = (0.20 - fi * 0.028) * sx
            f_pos = to_world(f_x, f_dist, -0.02)
            fang = cr.create_curved_fang(f"{prefix}_UFang_{sname}_{fi}", length=0.14 if fi == 1 else 0.105, base_radius=0.028, curve_y=0.014, point_down=True)
            fang.location = f_pos
            fang.rotation_euler = (0.0, 0.0, yaw_flare)
            cr.apply_all_transforms(fang)
            add_part(fang, m_fang, head_bone)

    # Center forehead crest blade (especially prominent cyber-antenna crest on center head!)
    c_crest = [
        (to_world(0.0, 0.22, 0.30), 0.065),
        (to_world(0.0, -0.14, 0.54 if is_cyber else 0.44), 0.042),
        (to_world(0.0, -0.52, 0.72 if is_cyber else 0.56), 0.012),
    ]
    add_part(create_curved_horn(f"{prefix}_CenterCrest", c_crest, ring_verts=6, smooth=False), m_trim if is_cyber else m_horn, head_bone)

    # Glowing Gravity-Beam / Plasma Throat Core inside open mouth!
    throat_pts = [
        (to_world(0.0, 0.08, -0.04), 0.13, 0.10),
        (to_world(0.0, 0.44, -0.05), 0.09, 0.07),
    ]
    add_part(create_spline_tube(f"{prefix}_ThroatPlasma", throat_pts, ring_verts=8, smooth=True), m_throat, head_bone)

    # 4. ARTICULATED LOWER JAW (Cracked open roaring menacingly!)
    j_len = (jaw_tip - jaw_pivot).length
    j_fwd = (jaw_tip - jaw_pivot).normalized()
    j_up = right.cross(j_fwd).normalized()

    def jaw_w(lx: float, ly_f: float, lz_u: float) -> Vector:
        return jaw_pivot + left * lx + j_fwd * ly_f + j_up * lz_u

    jaw_pts = [
        (jaw_w(0.0, -0.06, -0.02), 0.27, 0.14),
        (jaw_w(0.0, j_len * 0.45, -0.04), 0.21, 0.11),
        (jaw_w(0.0, j_len * 0.85, -0.03), 0.15, 0.09),
        (jaw_w(0.0, j_len * 1.05, 0.00), 0.08, 0.06),
    ]
    add_part(create_spline_tube(f"{prefix}_LowerJaw", jaw_pts, ring_verts=8, smooth=not is_cyber), m_skull, jaw_bone)
    # Chin beard spike
    chin_pts = [
        (jaw_w(0.0, j_len * 0.72, -0.10), 0.055),
        (jaw_w(0.0, j_len * 0.48, -0.26), 0.015),
    ]
    add_part(create_curved_horn(f"{prefix}_ChinSpike", chin_pts, ring_verts=6, smooth=False), m_horn, jaw_bone)
    for sx, sname in ((1.0, "L"), (-1.0, "R")):
        for fi in range(3):
            f_pos = jaw_w((0.15 - fi * 0.025) * sx, 0.24 + fi * 0.16, 0.04)
            fang = cr.create_curved_fang(f"{prefix}_LFang_{sname}_{fi}", length=0.095, base_radius=0.022, curve_y=0.010, point_down=False)
            fang.location = f_pos
            fang.rotation_euler = (0.0, 0.0, yaw_flare)
            cr.apply_all_transforms(fang)
            add_part(fang, m_fang, jaw_bone)

    return out


# =============================================================================
# CLEAN ANATOMICAL BONE-CHAIN WEIGHT ASSIGNMENT (ZERO CROSS-BLEED!)
# =============================================================================


def weight_mesh_to_bone_subset(
    mesh_obj: bpy.types.Object,
    arm_obj: bpy.types.Object,
    allowed_bones: Set[str],
    sharpness: float = 4.6,
    max_influences: int = 4,
) -> None:
    """
    Smoothly weight every vertex of `mesh_obj` STRICTLY to bones inside `allowed_bones`.
    Eliminates 100% of cross-neck, cross-tail, wing-to-torso, and unused-arm bleed!
    """
    mesh_obj.vertex_groups.clear()
    bones_info: List[Tuple[str, Vector, Vector]] = []
    for b in arm_obj.data.bones:
        if b.name in allowed_bones:
            bones_info.append((b.name, b.head_local.copy(), b.tail_local.copy()))
    if not bones_info:
        raise ValueError(f"No matching bones found for {mesh_obj.name}: {allowed_bones}")

    vgroups = {bn: mesh_obj.vertex_groups.new(name=bn) for bn, _, _ in bones_info}

    for v in mesh_obj.data.vertices:
        co = v.co
        scored = []
        for bname, h, t in bones_info:
            seg = t - h
            seg_len_sq = seg.length_squared
            if seg_len_sq < 1e-8:
                dist = (co - h).length
            else:
                proj = max(0.0, min(1.0, (co - h).dot(seg) / seg_len_sq))
                dist = (co - (h + seg * proj)).length
            # Keep left/right legs cleanly separated across X=0 midline
            if bname.endswith("_L") and co.x < -0.06:
                dist += 2.2
            elif bname.endswith("_R") and co.x > 0.06:
                dist += 2.2
            scored.append((dist, bname))
        scored.sort(key=lambda item: item[0])
        top = scored[:max_influences]
        min_d = top[0][0]
        raw_w = []
        for d, bname in top:
            w = math.exp(-sharpness * (d - min_d) / max(min_d + 0.28, 0.28))
            if w > 0.025:
                raw_w.append((bname, w))
        total = sum(w for _, w in raw_w) or 1.0
        for bname, w in raw_w:
            vgroups[bname].add([v.index], w / total, "REPLACE")


# =============================================================================
# BUILD TRIDRAKO PRIME (THE SHOWSTOPPER FINAL BOSS)
# =============================================================================


def build_tridrako_prime() -> Dict[str, object]:
    cr.reset_scene()

    # 1) Colossal Golden-Bronze Cosmic Dragon + Xylar Cybernetic PBR Material Palette
    mats: Dict[str, bpy.types.Material] = {
        "gold_scales": make_golden_dragon_scale_material(
            "Tridrako_GoldenScales",
            base_dark=(0.28, 0.16, 0.02),
            base_mid=(0.78, 0.54, 0.09),
            ridge_light=(1.00, 0.85, 0.34),
            metallic=0.78,
            scale_freq=18.0,
            bump_strength=0.62,
        ),
        "gold_metal": cr.make_brushed_metal_material(
            "Tridrako_ImperialGold",
            base_color=(0.86, 0.64, 0.16),
            dark_seam_color=(0.26, 0.16, 0.03),
            edge_color=(1.00, 0.90, 0.48),
            metallic=0.92,
            roughness_range=(0.18, 0.34),
            brush_scale=(4.0, 26.0, 4.0),
            bump_strength=0.14,
            ao_dist=0.35,
        ),
        "wing_membrane": cr.make_brushed_metal_material(
            "Tridrako_WingMembrane",
            base_color=(0.56, 0.36, 0.06),
            dark_seam_color=(0.16, 0.08, 0.015),
            edge_color=(0.94, 0.72, 0.22),
            metallic=0.52,
            roughness_range=(0.30, 0.50),
            brush_scale=(2.0, 14.0, 2.0),
            bump_strength=0.22,
            ao_dist=0.36,
        ),
        "cyber_titanium": cr.make_brushed_metal_material(
            "Tridrako_CyberTitanium",
            base_color=(0.66, 0.74, 0.84),
            dark_seam_color=(0.16, 0.20, 0.28),
            edge_color=(0.94, 0.97, 1.00),
            metallic=0.94,
            roughness_range=(0.15, 0.28),
            brush_scale=(4.0, 32.0, 4.0),
            bump_strength=0.12,
            ao_dist=0.30,
        ),
        "xylar_dark": cr.make_brushed_metal_material(
            "Tridrako_XylarObsidian",
            base_color=(0.08, 0.12, 0.20),
            dark_seam_color=(0.02, 0.03, 0.06),
            edge_color=(0.28, 0.40, 0.58),
            metallic=0.68,
            roughness_range=(0.26, 0.40),
            bump_strength=0.14,
            ao_dist=0.30,
        ),
        "chrome": cr.make_brushed_metal_material(
            "Tridrako_Chrome",
            base_color=(0.82, 0.87, 0.94),
            dark_seam_color=(0.30, 0.34, 0.42),
            edge_color=(0.99, 1.00, 1.00),
            metallic=0.97,
            roughness_range=(0.09, 0.18),
            bump_strength=0.05,
        ),
        "ivory": cr.make_keratin_material(
            "Tridrako_DragonIvory",
            tip_color=(0.90, 0.82, 0.62),
            root_color=(0.28, 0.20, 0.10),
            roughness=0.36,
        ),
        "cyan_emit": cr.make_emissive_optic_material(
            "Tridrako_CyanPlasma",
            color=(0.10, 0.90, 1.0),
            strength=5.6,
        ),
        "gold_emit": cr.make_emissive_optic_material(
            "Tridrako_ElectricGold",
            color=(1.0, 0.82, 0.08),
            strength=5.4,
        ),
    }

    # 2) Exact 7.0u Colossal Dragon Landmarks synced millimeter-exact with common_rig.py!
    lm = cr.default_biped_landmarks(TARGET_HEIGHT)
    lm["hips"] = (0.0, 0.32, 2.38)
    lm["spine1"] = (0.0, 0.14, 3.06)
    lm["spine2"] = (0.0, -0.10, 3.74)
    lm["chest"] = (0.0, -0.34, 4.32)

    # Center Serpentine Cyber-Neck & Cyber-Head (predatory cobra S-curve! common_rig derives L/R necks)
    lm["neck1"] = (0.0, -0.52, 4.52)
    lm["neck2"] = (0.0, -0.68, 5.56)
    lm["head"] = (0.0, -1.16, 6.46)
    lm["snout_tip"] = (0.0, -2.18, 6.38)
    lm["jaw_pivot"] = (0.0, -1.28, 6.20)
    lm["jaw_tip"] = (0.0, -2.04, 6.00)

    # Unused arm landmarks tucked neatly inside upper chest harness (zero mesh vertices weighted!)
    lm["shoulder_l"] = (0.45, -0.40, 4.20)
    lm["upperarm_l"] = (0.55, -0.48, 4.05)
    lm["forearm_l"] = (0.60, -0.58, 3.88)
    lm["hand_l"] = (0.62, -0.68, 3.76)
    lm["finger_l"] = (0.62, -0.78, 3.70)

    # Thick Clawed Dragon Legs
    lm["thigh_l"] = (0.86, 0.24, 2.34)
    lm["shin_l"] = (0.98, -0.18, 1.28)
    lm["foot_l"] = (0.98, 0.14, 0.28)
    lm["toe_l"] = (0.98, -0.62, 0.08)

    # Enormous Cathedral-Tall Tattered Bat-Dragon Wings (~11.4u majestic sweeping wingspan!)
    lm["wing_l1"] = (0.90, 0.14, 4.44)
    lm["wing_l2"] = (2.48, 0.56, 6.48)
    lm["wing_l3"] = (4.36, 0.94, 6.18)
    lm["wing_tip_l"] = (5.68, 1.24, 5.05)

    # Symmetrical Twin Spiked Mace Tails (exact formula matching common_rig.py `twin_tail=True`!)
    lm["tail1"] = (0.23, 0.96, 2.02)
    lm["tail2"] = (0.29, 1.72, 1.54)
    lm["tail3"] = (0.35, 2.48, 1.12)
    lm["tail4"] = (0.41, 3.24, 0.86)
    lm["tail5"] = (0.49, 3.96, 0.80)
    lm["tail6"] = (0.56, 4.58, 0.96)
    lm["tail_tip"] = (0.64, 5.08, 1.22)

    lm["beam_origin"] = (0.0, -1.84, 6.26)
    lm["grab_anchor"] = (0.0, -1.80, 4.10)
    lm["hit_center"] = (0.0, -0.18, 3.75)
    lm["dorsal_glow"] = (0.0, 0.55, 4.25)

    # Track region-weighted objects & rigidly-weighted objects before final scaling/join
    # smooth_regions: list of (obj, allowed_bones_set)
    # rigid_parts: list of (obj, bone_name)
    smooth_regions: List[Tuple[bpy.types.Object, Set[str]]] = []
    rigid_parts: List[Tuple[bpy.types.Object, str]] = []

    def add_smooth(obj: bpy.types.Object, mat: bpy.types.Material, bones: Set[str]):
        cr.assign_material(obj, mat)
        smooth_regions.append((obj, bones))
        return obj

    def add_rigid(obj: bpy.types.Object, mat: bpy.types.Material, bone: str):
        cr.assign_material(obj, mat)
        rigid_parts.append((obj, bone))
        return obj

    # -------------------------------------------------------------------------
    # A. HEAVY MUSCULAR GOLDEN TORSO + THICK CLAWED DRAGON LEGS (METABALLS + DISPLACE)
    # -------------------------------------------------------------------------
    mb = cr.MetaballSculptor("Tridrako_TorsoLegs", resolution=0.095, threshold=0.44)

    # Colossal broad dragon torso & deep muscular barrel chest
    mb.add_ellipsoid((0.0, 0.30, 2.38), (1.24, 1.08, 0.88))         # Massive dragon pelvis
    mb.add_ellipsoid((0.0, 0.12, 3.04), (1.16, 1.02, 0.86))         # Deep muscular belly
    mb.add_ellipsoid((0.0, -0.14, 3.74), (1.36, 1.12, 0.94))        # Towering dragon chest
    mb.add_ellipsoid((0.0, -0.34, 4.30), (1.44, 1.04, 0.82))        # Broad tri-neck shoulder shelf
    mb.add_ellipsoid((0.0, 0.24, 4.26), (1.08, 0.84, 0.78))         # Heavy dorsal wing-muscle hump
    # Triple neck base sockets fused smoothly into upper shoulders
    mb.add_ellipsoid((0.0, -0.44, 4.58), (0.48, 0.46, 0.44))
    mb.add_mirrored_ellipsoid((0.62, -0.42, 4.52), (0.46, 0.44, 0.42))
    # Twin tail root muscles
    mb.add_mirrored_ellipsoid((0.26, 0.86, 2.08), (0.50, 0.56, 0.44))

    # Thick heavy clawed dragon pillar legs (thunder-thighs + sturdy muscular shins + wide feet)
    mb.add_limb_chain(
        [
            ((0.84, 0.26, 2.34), 0.78),
            ((0.96, 0.04, 1.78), 0.66),
            ((0.98, -0.18, 1.28), 0.52),
            ((0.98, 0.06, 0.72), 0.44),
            ((0.98, 0.14, 0.28), 0.40),
        ],
        samples_per_seg=3,
        scale_xy=(0.98, 1.16),
        mirror_x=True,
    )
    mb.add_mirrored_ellipsoid((0.98, -0.10, 0.22), (0.46, 0.62, 0.24))

    torso_legs = mb.to_mesh(voxel_size=0.068, smooth_iters=6, smooth_factor=0.5)
    cr.apply_organic_displacement(
        torso_legs,
        subsurf_levels=1,
        voronoi_scale=0.16,
        voronoi_strength=0.032,
        fold_scale=0.45,
        fold_strength=0.034,
        grain_scale=0.07,
        grain_strength=0.010,
    )
    tl_tris = cr.decimate_to_target(torso_legs, 4800)
    print(f"[tridrako_prime] Muscular torso & legs decimated to {tl_tris} tris.")
    torso_leg_bones = {
        "Hips", "Spine_01", "Spine_02", "Chest",
        "Thigh_L", "Shin_L", "Foot_L", "Toe_L",
        "Thigh_R", "Shin_R", "Foot_R", "Toe_R",
    }
    add_smooth(torso_legs, mats["gold_scales"], torso_leg_bones)

    # Dragon Foot Talons & Armored Knee Spikes (resting strictly at Z=0.0!)
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        # Armored dragon knee horn spur
        k_horn = create_curved_horn(
            f"KneeSpur_{side}",
            [((0.98 * sx, -0.56, 1.32), 0.12), ((0.98 * sx, -0.84, 1.48), 0.025)],
            ring_verts=6,
        )
        add_rigid(k_horn, mats["gold_metal"], f"Shin_{side}")

        # 3 Massive Curved Dragon Foot Claws + Rear Spur resting flat on Z=0!
        for ti, (tx_off, ty_p, t_yaw, t_len) in enumerate((
            (-0.28 * sx, -0.44, 0.28 * sx, 0.56),
            (0.0, -0.52, 0.0, 0.64),
            (0.28 * sx, -0.44, -0.28 * sx, 0.56),
        )):
            claw = cr.create_curved_claw(f"DragonFootClaw_{side}_{ti}", length=t_len, base_radius=0.11, droop=0.11)
            claw.location = (0.98 * sx + tx_off, ty_p, 0.16)
            claw.rotation_euler = (0.0, 0.0, t_yaw)
            cr.apply_all_transforms(claw)
            add_rigid(claw, mats["ivory"], f"Toe_{side}")
        r_claw = cr.create_curved_claw(f"DragonHeelSpur_{side}", length=0.40, base_radius=0.085, droop=0.08)
        r_claw.location = (0.98 * sx, 0.44, 0.15)
        r_claw.rotation_euler = (0.0, 0.0, math.pi)
        cr.apply_all_transforms(r_claw)
        add_rigid(r_claw, mats["ivory"], f"Foot_{side}")

    # -------------------------------------------------------------------------
    # B. SLEEK ANGULAR XYLAR CYBERNETIC CHEST HARNESS & ALIEN PLASMA REACTOR CORE
    # -------------------------------------------------------------------------
    # Faceted angular dark-obsidian breastplate saddle (replaces round barrel ring!)
    add_rigid(
        cr.create_chamfered_box(
            "XylarSternumArmor", (1.68, 0.56, 1.18),
            loc=(0.0, -0.98, 3.92), rot=(-0.18, 0.0, 0.0), bevel_width=0.055,
        ),
        mats["xylar_dark"],
        "Chest",
    )
    # Angular dorsal cyber-spine reactor saddle on upper back between the wings
    add_rigid(
        cr.create_chamfered_box(
            "XylarDorsalSaddle", (1.36, 0.52, 1.12),
            loc=(0.0, 0.72, 4.06), rot=(0.24, 0.0, 0.0), bevel_width=0.048,
        ),
        mats["xylar_dark"],
        "Chest",
    )
    # Twin glowing cyan dorsal cyber-vents on the back saddle
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        add_rigid(
            cr.create_chamfered_box(
                f"DorsalCyberVent_{side}", (0.18, 0.14, 0.64),
                loc=(0.44 * sx, 0.94, 4.08), rot=(0.24, 0.0, -0.18 * sx), bevel_width=0.016,
            ),
            mats["cyan_emit"],
            "Chest",
        )
        # Sweeping angled titanium chest wing-plates framing the plasma reactor
        add_rigid(
            cr.create_chamfered_box(
                f"CyberChestPlate_{side}", (0.76, 0.34, 0.94),
                loc=(0.76 * sx, -1.16, 4.02), rot=(-0.22, 0.18 * sx, 0.42 * sx), bevel_width=0.030,
            ),
            mats["cyber_titanium"],
            "Chest",
        )
        # Sleek metallic side rib straps connecting front breastplate cleanly to back saddle
        add_rigid(
            cr.create_chamfered_box(
                f"HarnessSideStrap_{side}", (0.28, 1.38, 0.44),
                loc=(1.12 * sx, -0.16, 3.94), rot=(0.10, -0.16 * sx, 0.08 * sx), bevel_width=0.028,
            ),
            mats["cyber_titanium"],
            "Chest",
        )
        # Glowing cyan Xylar capture-beam emitter nodes on chest flanks
        emitter = cr.create_lathed_armor(
            f"CaptureEmitter_{side}", [(0.14, -0.06), (0.16, 0.06), (0.10, 0.14), (0.03, 0.16)],
            segments=12, loc=(0.82 * sx, -1.32, 3.88), rot=(math.radians(82.0), 0.0, 0.38 * sx),
        )
        add_rigid(emitter, mats["cyan_emit"], "Chest")
        # Swept shoulder titanium armor collars cradling the 3 neck roots
        add_rigid(
            cr.create_chamfered_box(
                f"HarnessCollar_{side}", (0.48, 0.86, 0.24),
                loc=(0.98 * sx, -0.22, 4.62), rot=(0.14, -0.32 * sx, 0.14 * sx), bevel_width=0.022,
            ),
            mats["cyber_titanium"],
            "Chest",
        )

    # Centerpiece Glowing Electric-Cyan Alien Plasma Reactor Chest Core!
    rc_pos = Vector((0.0, -1.34, 3.96))
    rc_rot = (math.radians(80.0), 0.0, 0.0)
    add_rigid(
        cr.create_lathed_armor(
            "ChestReactorRing",
            [(0.52, -0.14), (0.56, 0.02), (0.48, 0.14), (0.38, 0.16), (0.34, 0.0)],
            segments=18, loc=rc_pos, rot=rc_rot, cap_bottom=True, cap_top=False,
        ),
        mats["cyber_titanium"],
        "Chest",
    )
    add_rigid(
        cr.create_lathed_armor(
            "ChestReactorCore",
            [(0.34, -0.04), (0.32, 0.06), (0.24, 0.16), (0.10, 0.21), (0.01, 0.22)],
            segments=16, loc=rc_pos, rot=rc_rot,
        ),
        mats["cyan_emit"],
        "Chest",
    )
    rc_mat = Euler(rc_rot, "XYZ").to_matrix()
    for k in range(4):
        ang = k * (math.pi * 0.5) + math.pi * 0.25
        wp = rc_pos + (rc_mat @ Vector((math.cos(ang) * 0.34, math.sin(ang) * 0.34, 0.12)))
        add_rigid(
            cr.create_chamfered_box(f"ReactorClaw_{k}", (0.26, 0.10, 0.08), loc=wp, rot=(rc_rot[0], 0.0, ang), bevel_width=0.012),
            mats["xylar_dark"],
            "Chest",
        )

    # Golden chevron abdominal dragon scales below chest harness
    for ai, az in enumerate((3.12, 2.82, 2.52)):
        add_rigid(
            cr.create_chamfered_box(
                f"BellyScute_{ai}", (1.16 - ai * 0.12, 0.32, 0.24),
                loc=(0.0, -0.82 + ai * 0.10, az), rot=(-0.18, 0.0, 0.0), bevel_width=0.028,
            ),
            mats["gold_metal"],
            "Spine_01" if ai < 2 else "Hips",
        )

    # -------------------------------------------------------------------------
    # C. THREE LONG SERPENTINE ARMORED NECKS & HORNED DRACONIC HEADS!
    # -------------------------------------------------------------------------
    # 1. CENTER CYBER-REINFORCED NECK & CYBER DRAGON HEAD (`Neck_01`, `Neck_02`, `Head`, `Jaw`)
    c_n1, c_n2, c_hd = Vector(lm["neck1"]), Vector(lm["neck2"]), Vector(lm["head"])
    c_neck_pts = [
        (Vector((0.0, -0.34, 4.34)), 0.42, 0.44),
        (c_n1, 0.36, 0.38),
        (c_n1.lerp(c_n2, 0.5) + Vector((0.0, -0.10, 0.0)), 0.31, 0.34),
        (c_n2, 0.28, 0.31),
        (c_n2.lerp(c_hd, 0.5) + Vector((0.0, 0.06, 0.0)), 0.26, 0.29),
        (c_hd + Vector((0.0, 0.10, -0.04)), 0.26, 0.28),
    ]
    c_neck_tube = create_spline_tube("CenterCyberNeck_Core", c_neck_pts, ring_verts=12, smooth=True)
    add_smooth(c_neck_tube, mats["xylar_dark"], {"Chest", "Neck_01", "Neck_02", "Head"})

    # Interlocking sleek Xylar titanium-chrome armored neck collars + glowing cyan conduit rings!
    for idx in range(6):
        t = (idx + 0.5) / 6.0
        # Interpolate cleanly along center neck spline
        if t < 0.5:
            p = c_n1.lerp(c_n2, t * 2.0)
            tang = (c_n2 - c_n1).normalized()
            bn = "Neck_01"
        else:
            p = c_n2.lerp(c_hd, (t - 0.5) * 2.0)
            tang = (c_hd - c_n2).normalized()
            bn = "Neck_02"
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(tang)
        r_col = 0.38 - t * 0.09
        add_rigid(
            cr.create_lathed_armor(
                f"CyberNeckCollar_{idx}",
                [(r_col * 0.92, -0.10), (r_col * 1.08, 0.0), (r_col * 0.94, 0.10)],
                segments=12, scale_x=0.96, scale_y=1.08, loc=p, rot=q.to_euler("XYZ"),
            ),
            mats["cyber_titanium"],
            bn,
        )
        # Glowing electric-cyan cybernetic conduit ring between armor collars
        if idx % 2 == 1:
            add_rigid(
                cr.create_lathed_armor(
                    f"CyberNeckGlow_{idx}",
                    [(r_col * 0.95, -0.025), (r_col * 1.04, 0.0), (r_col * 0.95, 0.025)],
                    segments=12, loc=p + tang * 0.12, rot=q.to_euler("XYZ"),
                ),
                mats["cyan_emit"],
                bn,
            )
        # Sleek metallic dorsal neck fin on center cyber-neck
        fin_p = p + Vector((0.0, r_col * 0.95, 0.0))
        fin = create_curved_horn(
            f"CyberNeckFin_{idx}",
            [(fin_p, 0.055), (fin_p + Vector((0.0, 0.24, 0.10)), 0.012)],
            ring_verts=6,
        )
        add_rigid(fin, mats["chrome"], bn)

    # Center Cyber-Dragon Head & Jaw
    for obj_p, bn in build_dragon_head_assembly(
        "CenterCyberHead",
        Vector(lm["head"]), Vector(lm["snout_tip"]), Vector(lm["jaw_pivot"]), Vector(lm["jaw_tip"]),
        "Head", "Jaw", is_cyber=True, yaw_flare=0.0, mats=mats,
    ):
        rigid_parts.append((obj_p, bn))

    # 2. FLANKING LEFT & RIGHT ORGANIC GOLDEN DRAGON NECKS & HEADS!
    # Exact bone coordinates computed by common_rig.py `tri_headed=True`!
    for side, sx in (("L", 1.0), ("R", -1.0)):
        n1 = Vector(lm["neck1"]) + Vector((0.62 * sx, 0.02, -0.08))
        n2 = Vector(lm["neck2"]) + Vector((1.05 * sx, -0.10, 0.04))
        hd = Vector(lm["head"]) + Vector((1.28 * sx, -0.15, 0.08))
        sn = Vector(lm["snout_tip"]) + Vector((1.36 * sx, -0.18, 0.06))
        jp = Vector(lm["jaw_pivot"]) + Vector((1.28 * sx, -0.15, 0.08))
        jt = Vector(lm["jaw_tip"]) + Vector((1.34 * sx, -0.16, 0.06))

        neck_base = Vector((0.52 * sx, -0.34, 4.30))
        # Serpentine sinuous dragon neck S-curve hugging n1 -> n2 -> hd!
        flank_pts = [
            (neck_base, 0.42, 0.44),
            (n1, 0.36, 0.38),
            (n1.lerp(n2, 0.5) + Vector((0.10 * sx, -0.12, 0.0)), 0.31, 0.34),
            (n2, 0.28, 0.31),
            (n2.lerp(hd, 0.5) + Vector((0.06 * sx, 0.06, 0.0)), 0.25, 0.28),
            (hd + Vector((0.0, 0.12, -0.04)), 0.25, 0.27),
        ]
        neck_mesh = create_spline_tube(f"DragonNeck_{side}", flank_pts, ring_verts=12, smooth=True)
        cr.apply_organic_displacement(
            neck_mesh, subsurf_levels=1, voronoi_scale=0.14, voronoi_strength=0.020,
            fold_scale=0.35, fold_strength=0.018, grain_scale=0.06, grain_strength=0.006,
        )
        cr.decimate_to_target(neck_mesh, 950)
        add_smooth(neck_mesh, mats["gold_scales"], {"Chest", f"Neck_{side}_01", f"Neck_{side}_02", f"Head_{side}"})

        # Sculpted imperial golden mane dorsal spines running up each serpentine dragon neck!
        for si in range(6):
            t = (si + 0.5) / 6.0
            if t < 0.5:
                p = n1.lerp(n2, t * 2.0)
                bn = f"Neck_{side}_01"
            else:
                p = n2.lerp(hd, (t - 0.5) * 2.0)
                bn = f"Neck_{side}_02"
            sp_h = 0.28 + 0.08 * math.sin(t * math.pi)
            mane_sp = create_curved_horn(
                f"NeckMane_{side}_{si}",
                [(p + Vector((0.04 * sx, 0.24, 0.0)), 0.055), (p + Vector((0.10 * sx, 0.24 + sp_h, 0.12)), 0.012)],
                ring_verts=6,
            )
            add_rigid(mane_sp, mats["gold_metal"], bn)

        # Flanking Organic Imperial Golden Dragon Head & Roaring Jaw!
        for obj_p, bn in build_dragon_head_assembly(
            f"DragonHead_{side}",
            hd, sn, jp, jt,
            f"Head_{side}", f"Jaw_{side}",
            is_cyber=False,
            yaw_flare=math.radians(8.0 * sx),
            mats=mats,
        ):
            rigid_parts.append((obj_p, bn))

    # -------------------------------------------------------------------------
    # D. ENORMOUS TWIN TATTERED BAT-DRAGON WINGS WITH RIBBED GOLDEN WING-BONES!
    # -------------------------------------------------------------------------
    for side, sx in (("L", 1.0), ("R", -1.0)):
        wing_bones = {"Chest", f"Wing_{side}_01", f"Wing_{side}_02", f"Wing_{side}_03", f"WingTip_{side}"}
        w1 = Vector((lm["wing_l1"][0] * sx, lm["wing_l1"][1], lm["wing_l1"][2]))
        w2 = Vector((lm["wing_l2"][0] * sx, lm["wing_l2"][1], lm["wing_l2"][2]))
        w3 = Vector((lm["wing_l3"][0] * sx, lm["wing_l3"][1], lm["wing_l3"][2]))
        w4 = Vector((lm["wing_tip_l"][0] * sx, lm["wing_tip_l"][1], lm["wing_tip_l"][2]))

        # 1. Heavy muscular armored leading-edge wing arm (`w1 -> w2 -> w3 -> w4`)
        arm_pts = [
            (w1 + Vector((-0.24 * sx, -0.05, -0.05)), 0.26, 0.24),
            (w1.lerp(w2, 0.5) + Vector((0.0, -0.08, 0.12)), 0.21, 0.19),
            (w2, 0.20, 0.18),
            (w3, 0.15, 0.14),
            (w4, 0.08, 0.08),
            (w4 + Vector((0.46 * sx, 0.14, -0.26)), 0.025, 0.025),
        ]
        add_smooth(create_spline_tube(f"WingArm_{side}", arm_pts, ring_verts=10, smooth=True), mats["gold_metal"], wing_bones)

        # Curved Dragon Wing-Thumb Apex Talons jutting dramatically atop `w2`!
        thumb1 = create_curved_horn(
            f"WingThumb_{side}",
            [(w2, 0.11), (w2 + Vector((0.18 * sx, -0.28, 0.42)), 0.065), (w2 + Vector((0.10 * sx, -0.50, 0.62)), 0.015)],
            ring_verts=6,
        )
        add_rigid(thumb1, mats["ivory"], f"Wing_{side}_02")
        thumb2 = create_curved_horn(
            f"WingSpur_{side}",
            [(w3, 0.085), (w3 + Vector((0.28 * sx, -0.18, 0.34)), 0.015)],
            ring_verts=6,
        )
        add_rigid(thumb2, mats["ivory"], f"Wing_{side}_03")

        # 2. Five Long Sweeping Ribbed Golden Wing-Finger Bones fanning like Ghidorah's cathedral wings!
        ribs: List[List[Vector]] = [
            # Rib 0: Anchored cleanly down dragon's flank
            [
                w1 + Vector((-0.14 * sx, 0.04, -0.10)),
                Vector((0.94 * sx, 0.30, 3.55)),
                Vector((0.88 * sx, 0.40, 2.65)),
                Vector((0.82 * sx, 0.48, 1.98)),
            ],
            # Rib 1: Sweeping tall cathedral fan finger from towering w2
            [
                w2,
                Vector((2.24 * sx, 0.68, 4.92)),
                Vector((2.04 * sx, 0.80, 3.35)),
                Vector((1.88 * sx, 0.90, 1.95)),
            ],
            # Rib 2: Mid-inner long arched golden finger
            [
                w2.lerp(w3, 0.38),
                Vector((3.24 * sx, 0.86, 4.78)),
                Vector((3.08 * sx, 1.00, 3.22)),
                Vector((2.92 * sx, 1.12, 1.82)),
            ],
            # Rib 3: Primary broad middle wing finger from w3
            [
                w3,
                Vector((4.24 * sx, 1.06, 4.62)),
                Vector((4.10 * sx, 1.22, 3.16)),
                Vector((3.92 * sx, 1.34, 1.88)),
            ],
            # Rib 4: Outer wing finger sweeping wide & high
            [
                w3.lerp(w4, 0.55),
                Vector((5.12 * sx, 1.22, 4.34)),
                Vector((5.02 * sx, 1.36, 3.12)),
                Vector((4.86 * sx, 1.48, 2.18)),
            ],
            # Rib 5: Outermost razor wing-tip blade finger sweeping dramatically outward
            [
                w4,
                w4 + Vector((0.52 * sx, 0.16, -0.18)),
                Vector((6.02 * sx, 1.42, 3.66)),
                Vector((5.72 * sx, 1.56, 2.62)),
            ],
        ]

        for ri in range(1, len(ribs)):
            rb = ribs[ri]
            rib_pts = [(rb[0], 0.095, 0.095), (rb[1], 0.066, 0.066), (rb[2], 0.044, 0.044), (rb[3], 0.015, 0.015)]
            add_smooth(create_spline_tube(f"WingRib_{side}_{ri}", rib_pts, ring_verts=6, smooth=False), mats["gold_metal"], wing_bones)
            # Blazing electric storm-gold & cyan veins tracing along wing ribs!
            if ri in (1, 3, 5):
                vein_mat = mats["cyan_emit"] if ri == 1 else mats["gold_emit"]
                vein_pts = [
                    (rb[0] + Vector((0.0, -0.06, 0.0)), 0.028, 0.028),
                    (rb[1] + Vector((0.0, -0.06, 0.0)), 0.022, 0.022),
                    (rb[2] + Vector((0.0, -0.05, 0.0)), 0.015, 0.015),
                ]
                add_smooth(create_spline_tube(f"WingVein_{side}_{ri}", vein_pts, ring_verts=5, smooth=True), vein_mat, wing_bones)

        for bi in range(len(ribs) - 1):
            panel = create_tattered_wing_panel(
                f"WingMembrane_{side}_{bi}",
                ribs[bi],
                ribs[bi + 1],
                thickness=0.042,
                tatter_depth=0.44 if bi >= 1 else 0.26,
            )
            add_smooth(panel, mats["wing_membrane"], wing_bones)

    # -------------------------------------------------------------------------
    # E. TWIN SPIKED MACE TAILS (SYMMETRICALLY SPLAYED `Tail_01..06` & `Tail_R_01..04`)
    # -------------------------------------------------------------------------
    left_tail_pts = [
        Vector((0.20, 0.56, 2.22)),
        Vector(lm["tail1"]),
        Vector(lm["tail2"]),
        Vector(lm["tail3"]),
        Vector(lm["tail4"]),
        Vector(lm["tail5"]),
        Vector(lm["tail6"]),
        Vector(lm["tail_tip"]),
    ]
    right_tail_pts = [Vector((-p.x, p.y, p.z)) for p in left_tail_pts]
    t_radii = [0.46, 0.39, 0.32, 0.26, 0.21, 0.17, 0.14, 0.11]

    for side, t_pts, allowed_tb, tip_bone in (
        ("L", left_tail_pts, {"Hips", "Tail_01", "Tail_02", "Tail_03", "Tail_04", "Tail_05", "Tail_06"}, "Tail_06"),
        ("R", right_tail_pts, {"Hips", "Tail_R_01", "Tail_R_02", "Tail_R_03", "Tail_R_04"}, "Tail_R_04"),
    ):
        sx = 1.0 if side == "L" else -1.0
        tube_spec = [(p, r * 0.96, r * 1.10) for p, r in zip(t_pts, t_radii)]
        tail_mesh = create_spline_tube(f"DragonTail_{side}", tube_spec, ring_verts=12, smooth=True)
        cr.apply_organic_displacement(
            tail_mesh, subsurf_levels=1, voronoi_scale=0.14, voronoi_strength=0.018,
            fold_scale=0.35, fold_strength=0.015, grain_scale=0.06, grain_strength=0.005,
        )
        cr.decimate_to_target(tail_mesh, 850)
        add_smooth(tail_mesh, mats["gold_scales"], allowed_tb)

        # Jagged dorsal tail spines along each twin tail
        for si in range(1, 7):
            p = t_pts[si]
            sp_h = 0.28 * (1.0 - si * 0.08)
            bn_sp = (f"Tail_0{si}" if side == "L" else f"Tail_R_0{min(4, max(1, si - 1))}")
            sp = create_curved_horn(
                f"TailSpine_{side}_{si}",
                [(p + Vector((0.0, 0.0, t_radii[si] * 0.82)), 0.055), (p + Vector((0.04 * sx, 0.16, t_radii[si] * 0.82 + sp_h)), 0.012)],
                ring_verts=6,
            )
            add_rigid(sp, mats["gold_metal"], bn_sp)

        # VICIOUS SPIKED GOLDEN MACE CLUB + GLOWING ELECTRIC STORM RING ON EACH TAIL TIP!
        tip_p = t_pts[-1]
        tip_dir = (t_pts[-1] - t_pts[-2]).normalized()
        tip_q = Vector((0.0, 0.0, 1.0)).rotation_difference(tip_dir)
        tip_rot_m = tip_q.to_matrix()

        # Armored flanged golden mace head
        mace = cr.create_lathed_armor(
            f"TailMaceHead_{side}",
            [(0.11, 0.0), (0.24, 0.14), (0.28, 0.34), (0.22, 0.56), (0.04, 0.72)],
            segments=10, loc=tip_p, rot=tip_q.to_euler("XYZ"),
            flute_count=5, flute_depth=0.025,
        )
        add_rigid(mace, mats["gold_metal"], tip_bone)

        # Glowing electric-gold plasma ring around mace waist
        mace_glow = cr.create_lathed_armor(
            f"TailMaceGlow_{side}",
            [(0.24, 0.28), (0.29, 0.34), (0.24, 0.40)],
            segments=12, loc=tip_p, rot=tip_q.to_euler("XYZ"),
        )
        add_rigid(mace_glow, mats["gold_emit"], tip_bone)

        # 8 vicious outward-radiating curved spikes on each mace club!
        for k in range(8):
            ang = k * (2.0 * math.pi / 8.0)
            z_ring = 0.24 if k % 2 == 0 else 0.44
            rad_dir = tip_rot_m @ Vector((math.cos(ang), math.sin(ang), 0.22)).normalized()
            s_base = tip_p + (tip_rot_m @ Vector((math.cos(ang) * 0.20, math.sin(ang) * 0.20, z_ring)))
            s_tip = s_base + rad_dir * 0.32
            add_rigid(
                create_curved_horn(f"MaceSpike_{side}_{k}", [(s_base, 0.052), (s_tip, 0.010)], ring_verts=5),
                mats["ivory"],
                tip_bone,
            )

    # -------------------------------------------------------------------------
    # F. UNIFORM GROUNDING TO Z=0 & H=7.0u, BUILD ARMATURE, ISOLATED WEIGHTING, JOIN & BAKE
    # -------------------------------------------------------------------------
    all_part_objs = [o for o, _ in smooth_regions] + [o for o, _ in rigid_parts]

    bpy.context.view_layer.update()
    zs = []
    for o in all_part_objs:
        for c in o.bound_box:
            zs.append((o.matrix_world @ Vector(c)).z)
    cur_zmin, cur_zmax = min(zs), max(zs)
    cur_h = max(cur_zmax - cur_zmin, 1e-4)
    scale_f = TARGET_HEIGHT / cur_h
    dz_shift = -cur_zmin * scale_f

    # Scale and ground every individual sub-part identically BEFORE creating the armature!
    for o in all_part_objs:
        o.scale = (o.scale.x * scale_f, o.scale.y * scale_f, o.scale.z * scale_f)
        o.location = (o.location.x * scale_f, o.location.y * scale_f, o.location.z * scale_f + dz_shift)
        cr.apply_all_transforms(o)

    for k, v in list(lm.items()):
        if k == "root":
            lm[k] = (0.0, 0.0, 0.0)
        else:
            lm[k] = (v[0] * scale_f, v[1] * scale_f, max(0.0, v[2] * scale_f + dz_shift))

    # Build KAIJU_RIG_V1 with ALL Boss Extensions: Wings + Tri-Headed + Twin Tails!
    arm_obj, sockets = cr.build_kaiju_armature(
        "TridrakoPrime",
        lm,
        include_tail=True,
        include_wings=True,
        tri_headed=True,
        king_joe_units=False,
        twin_tail=True,
    )

    # Apply STRICT ANATOMICAL BONE-CHAIN WEIGHTS per sub-part before joining!
    for obj_s, allowed_b in smooth_regions:
        weight_mesh_to_bone_subset(obj_s, arm_obj, allowed_b, sharpness=4.6, max_influences=4)
    for obj_r, bone_n in rigid_parts:
        cr.assign_rigid_part_bone(obj_r, bone_n)

    # Join all cleanly pre-weighted parts into a single 1-draw-call Showstopper Boss Mesh!
    boss_obj = cr.join_objects(all_part_objs, "TridrakoPrime_Mesh")

    # Triangulate cleanly for 100% MikkTSpace tangents
    tri_mod = boss_obj.modifiers.new("CleanTri", "TRIANGULATE")
    tri_mod.quad_method = "BEAUTY"
    tri_mod.ngon_method = "BEAUTY"
    cr.apply_all_modifiers(boss_obj)

    tris = cr.get_mesh_tri_count(boss_obj)
    print(f"[tridrako_prime] Raw unified boss mesh tris={tris}")
    if tris > 20800:
        tris = cr.decimate_to_target(boss_obj, 19800)
        print(f"[tridrako_prime] Decimated boss mesh to {tris} tris.")

    # Verify exact height & Z=0 grounding
    bpy.context.view_layer.update()
    final_zs = [(boss_obj.matrix_world @ Vector(c)).z for c in boss_obj.bound_box]
    print(f"[tridrako_prime] Final bounds Z=[{min(final_zs):.4f}, {max(final_zs):.4f}], H={max(final_zs)-min(final_zs):.3f}u, tris={tris}")

    # Clean Smart UV Project + Cycles CUDA 1024px 4-map PBR Bake
    cr.smart_uv_unwrap(boss_obj, angle_limit_deg=56.0, island_margin=0.005)
    cr.bake_pbr_to_single_material(
        low_obj=boss_obj,
        high_obj=None,
        name_prefix="TridrakoPrime",
        tex_size=1024,
        emissive_size=512,
        samples=18,
        has_emissive=True,
        emissive_strength=3.0,
        margin=8,
    )

    # Attach live armature modifier (preserves 100% of our isolated anatomical bone-chain weights!)
    cr.attach_armature_modifier(boss_obj, arm_obj)

    # Normalize & limit to max 4 influences for mobile WebGL2/GLES3 hardware GPU skinning
    cr.select_only([boss_obj], active=boss_obj)
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    try:
        bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    except Exception:
        pass
    bpy.ops.object.mode_set(mode="OBJECT")

    # Generate all 21 canonical 30 FPS combat animations (with tri-head weaving, wing flaps & twin tails!)
    clips = cr.generate_combat_animations(
        arm_obj,
        weight_scale=1.22,
        stride_scale=0.96,
        tail_amp=1.08,
        king_joe_split=False,
        has_wings=True,
        tri_headed=True,
        stance_pitch=3.0,
    )
    print(f"[tridrako_prime] Generated {len(clips)} canonical 30 FPS NLA clips.")

    stats = cr.export_titan_glb(OUT_GLB, arm_obj, [boss_obj], sockets=sockets, image_format="WEBP")
    cr.render_qa_sheet(
        OUT_GLB,
        OUT_QA,
        title="TRIDRAKO PRIME",
        panel_res=(720, 480),
        samples=20,
    )
    return stats


if __name__ == "__main__":
    build_tridrako_prime()
