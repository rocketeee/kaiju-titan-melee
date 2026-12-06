"""
KAIJU: TITAN MELEE — Flagship Hero Character Builder: ATOMIC REX (核能暴龙)
v2 Studio-Grade Anatomical Sculpt:
  - Unified Voxel-Remeshed musculature (Metaball torso/thighs/neck + BMesh lofted
    continuous tail, heavy 4-toed feet, combat-guard bent forearms/hands, ferocious
    angular crocodilian skull with overhanging brow ridges & deeply recessed eyes)
  - Embedded flush overlapping chest/belly/tail armored ventral scutes (zero gaps!)
  - 3 staggered rows of faceted maple-leaf sapphire-crystal dorsal plates with cyan veins
  - 26 curved fangs (upper on Head, lower on Jaw), 14 embedded hand/foot talons, neck gills
  - High-Poly (~180k tri Voronoi+Musgrave displaced sculpt) -> 15k-tri Mobile LOD0
    baked via Cycles RTX 3080 CUDA into crisp 1024px PBR + 512px Emissive atlases!

Run headless:
  D:\\Blender\\blender.exe --background --factory-startup --python tools/blender/build_atomic_rex.py
"""

from __future__ import annotations

import math
import os
import sys
from typing import List, Tuple

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_rig as cr

OUT_GLB = os.path.join(PROJECT_ROOT, "public", "assets", "models", "titans", "atomic_rex.glb")
OUT_QA = os.path.join(PROJECT_ROOT, "tools", "blender", "qa", "atomic_rex_qa.png")
BRAIN_QA = r"C:\Users\rocke\.gemini\antigravity\brain\a7bc9442-2527-4609-b0dc-ec992d6fbc5d\atomic_rex_qa.png"


# =============================================================================
# 1. UNIFIED ANATOMICAL BODY (METABALLS + LOFTED LIMBS/SKULL -> VOXEL REMESH)
# =============================================================================


def _orient_tube_along(points_radii: List[Tuple[Tuple[float, float, float], float, float]], name: str, ring_verts: int = 16) -> bpy.types.Object:
    """Build a continuous lofted anatomical tube aligned automatically along a 3D spline."""
    sections = []
    n = len(points_radii)
    for i, (pt, rx, ry) in enumerate(points_radii):
        p = Vector(pt)
        if i == 0:
            tang = Vector(points_radii[1][0]) - p
        elif i == n - 1:
            tang = p - Vector(points_radii[i - 1][0])
        else:
            tang = Vector(points_radii[i + 1][0]) - Vector(points_radii[i - 1][0])
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(tang.normalized()) if tang.length > 1e-5 else Euler((0, 0, 0)).to_quaternion()
        sections.append((pt, rx, ry, q.to_euler("XYZ")))
    return cr.create_lofted_tube(name, sections, ring_verts=ring_verts, cap_start=True, cap_end=True, smooth=True)


def build_unified_organic_body() -> bpy.types.Object:
    """
    Combine Metaball core musculature with precision-lofted continuous tail,
    brawny bent fighting arms + 4-fingered palms, heavy 4-toed dinosaur feet,
    and an angular predatory crocodilian upper skull — then Voxel Remesh into
    ONE seamless watertight anatomical sculpt with ZERO floating islands!
    """
    # --- A. Core Heavy Muscle Masses via Metaballs ---
    mb = cr.MetaballSculptor("AtomicRex_CoreMB", resolution=0.085, threshold=0.55)

    # Massive Heisei-style pyramid torso: huge pelvis/haunches -> thick barrel chest -> hunched neck
    torso_chain = [
        ((0.0,  0.24, 1.98), 0.92),  # massive pelvis base
        ((0.0,  0.14, 2.48), 0.96),  # broad lower abdomen
        ((0.0,  0.00, 3.00), 0.94),  # thick waist / lower ribs
        ((0.0, -0.14, 3.55), 0.96),  # broad muscular ribcage
        ((0.0, -0.26, 4.02), 0.86),  # heroic upper chest & shoulder yoke
        ((0.0, -0.34, 4.42), 0.66),  # massive thick trapezius neck base
        ((0.0, -0.46, 4.78), 0.54),  # thick muscular mid-neck (predatory lean!)
    ]
    mb.add_limb_chain(torso_chain, samples_per_seg=3, stiffness=2.0, scale_xy=(1.08, 0.98))

    # Broad hunched pectorals & traps (embedded cleanly into torso — zero floating bumps!)
    mb.add_mirrored_ellipsoid((0.46, -0.44, 3.82), (0.50, 0.44, 0.48), (0.14, 0.0, -0.18), stiffness=2.0)
    mb.add_mirrored_ellipsoid((0.36,  0.10, 4.10), (0.48, 0.48, 0.50), (-0.25, 0.12, 0.08), stiffness=1.9)
    mb.add_mirrored_ellipsoid((0.32, -0.26, 4.52), (0.32, 0.36, 0.44), (0.24, 0.08, 0.0), stiffness=2.0)
    mb.add_ellipsoid((0.0, -0.38, 2.84), (0.68, 0.50, 0.74), (0.08, 0.0, 0.0), stiffness=1.9)

    # MASSIVE HEISEI THUNDER-THIGHS & PILLAR CALVES (Unmistakable apex kaiju silhouette!)
    mb.add_mirrored_ellipsoid((0.72, 0.12, 2.15), (0.68, 0.82, 0.74), (0.16, 0.08, -0.08), stiffness=1.9)
    leg_chain = [
        ((0.76,  0.10, 2.10), 0.66),  # colossal upper thigh
        ((0.82, -0.08, 1.54), 0.54),  # thick quad
        ((0.82, -0.14, 1.16), 0.44),  # armored knee
        ((0.82,  0.06, 0.72), 0.43),  # muscular calf
        ((0.82,  0.02, 0.34), 0.38),  # thick ankle
    ]
    mb.add_limb_chain(leg_chain, samples_per_seg=3, stiffness=2.0, scale_xy=(0.96, 1.12), mirror_x=True)
    mb.add_mirrored_ellipsoid((0.86, -0.24, 1.62), (0.38, 0.44, 0.48), (-0.16, 0.0, 0.0), stiffness=2.0)
    mb.add_mirrored_ellipsoid((0.84,  0.22, 0.86), (0.34, 0.40, 0.42), (0.12, 0.0, 0.0), stiffness=2.0)

    # BRAWNY BENT PREDATORY FIGHTING ARMS (Thick deltoids, muscular biceps, bent forward guard!)
    mb.add_mirrored_ellipsoid((0.86, -0.22, 3.92), (0.44, 0.44, 0.42), (0.0, 0.14, 0.0), stiffness=2.0)
    arm_chain = [
        ((0.92, -0.24, 3.88), 0.38),  # heavy deltoid shoulder
        ((1.14, -0.30, 3.52), 0.34),  # thick bicep
        ((1.22, -0.38, 3.16), 0.31),  # bent elbow (tucked in combat stance!)
        ((1.16, -0.72, 3.08), 0.28),  # brawny forearm swept forward!
        ((1.08, -1.04, 3.02), 0.24),  # thick wrist / palm base
    ]
    mb.add_limb_chain(arm_chain, samples_per_seg=3, stiffness=2.1, scale_xy=(0.96, 1.04), mirror_x=True)

    # Convert core metaball mass to mesh (WITHOUT final voxel remesh yet — we fuse lofted limbs & skull first!)
    core_obj = mb.to_mesh(voxel_size=0.0, smooth_iters=0)
    fuse_parts: List[bpy.types.Object] = [core_obj]

    # --- B. SCULPTED CROCODILIAN / THEROPOD UPPER SKULL & OVERHANGING BROW RIDGES ---
    # Built with precise BMesh lofting so snout, angular brow shelves, cheeks, and eye sockets are RAZOR-SHARP!
    skull_secs = [
        ((0.0, -0.46, 4.94), 0.46, 0.40),  # back cranium fused into neck
        ((0.0, -0.66, 5.02), 0.50, 0.38),  # broad fierce masseter jaw cheeks!
        ((0.0, -0.88, 5.04), 0.42, 0.32),  # orbital brow zone
        ((0.0, -1.12, 5.02), 0.32, 0.23),  # heavy tapered crocodilian upper snout
        ((0.0, -1.34, 4.99), 0.25, 0.18),  # flared nostril muzzle
        ((0.0, -1.48, 4.97), 0.18, 0.13),  # squared predatory snout tip
    ]
    # Use a crocodilian angular cross-section (flatter fierce skull roof, wider upper jaw lips)
    def _skull_profile(ang: float, t: float, idx: int) -> Tuple[float, float]:
        # Flatten bottom (upper palate) slightly, flare brow cheeks
        sy = math.sin(ang)
        cx = math.cos(ang)
        mx = 1.0 + 0.14 * max(0.0, -sy)  # wider jawline
        my = 0.84 if sy < 0 else (1.06 - 0.12 * abs(cx))  # flat roof + clean palate
        return mx, my

    skull_loft_secs = [(pt, rx, ry, (math.pi * 0.5, 0.0, 0.0)) for pt, rx, ry in skull_secs]
    skull_obj = cr.create_lofted_tube("Skull_Upper", skull_loft_secs, ring_verts=18, profile_fn=_skull_profile, smooth=True)
    fuse_parts.append(skull_obj)

    # Prominent Angry Overhanging Brow Ridges (shields deeply recessed eyes underneath!)
    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        brow = _orient_tube_along(
            [
                ((0.18 * sgn, -0.58, 5.36), 0.14, 0.11),
                ((0.30 * sgn, -0.82, 5.30), 0.15, 0.10),  # overhangs directly ABOVE eye at z=5.12!
                ((0.24 * sgn, -1.06, 5.20), 0.11, 0.08),
                ((0.14 * sgn, -1.34, 5.13), 0.08, 0.06),  # nostril ridge
            ],
            f"BrowRidge_{sname}",
            ring_verts=12,
        )
        fuse_parts.append(brow)

        # Muscular temporal cheek flange behind eye
        cheek = cr.create_chamfered_box(
            f"CheekFlange_{sname}", (0.24, 0.34, 0.26), loc=(0.38 * sgn, -0.68, 4.98), rot=(0.0, 0.0, 0.26 * sgn), bevel_width=0.06
        )
        fuse_parts.append(cheek)

    # --- C. CONTINUOUS POWERFUL MUSCULAR TAIL (100% Solid, Zero Broken Tip Dots!) ---
    tail_pts = [
        ((0.0, 0.22, 1.98), 0.72, 0.76),  # deep inside pelvis
        ((0.0, 0.85, 1.72), 0.62, 0.68),
        ((0.0, 1.55, 1.38), 0.50, 0.56),
        ((0.0, 2.30, 1.04), 0.40, 0.45),
        ((0.0, 3.08, 0.74), 0.31, 0.35),
        ((0.0, 3.88, 0.50), 0.23, 0.26),
        ((0.0, 4.66, 0.36), 0.16, 0.18),
        ((0.0, 5.34, 0.36), 0.11, 0.12),
        ((0.0, 5.88, 0.48), 0.065, 0.07),  # crisp muscular whip curl upward!
    ]
    tail_obj = _orient_tube_along(tail_pts, "Tail_Muscular", ring_verts=18)
    fuse_parts.append(tail_obj)

    # --- D. HEAVY PLANTED 4-TOED DINOSAURIAN FEET (100% Solid Fused Toes!) ---
    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        # Broad foot pad sitting down to Z=0.02
        fpad = cr.create_chamfered_box(
            f"FootPad_{sname}", (0.64, 0.84, 0.32), loc=(0.82 * sgn, -0.06, 0.18), bevel_width=0.10, segments=2
        )
        fuse_parts.append(fpad)
        # Rear heel spur
        heel = _orient_tube_along(
            [((0.82 * sgn, 0.12, 0.18), 0.22, 0.16), ((0.82 * sgn, 0.48, 0.13), 0.14, 0.11)],
            f"FootHeel_{sname}",
            ring_verts=12,
        )
        fuse_parts.append(heel)
        # 3 Heavy Forward Splayed Toes (claws will embed straight into toe tips!)
        toes = [
            ((0.64 * sgn, -0.18, 0.17), (0.54 * sgn, -0.62, 0.13), 0.135, 0.105),  # inner
            ((0.82 * sgn, -0.22, 0.17), (0.82 * sgn, -0.74, 0.13), 0.150, 0.115),  # middle
            ((1.00 * sgn, -0.16, 0.17), (1.10 * sgn, -0.60, 0.13), 0.132, 0.102),  # outer
        ]
        for ti, (tp0, tp1, r0, r1) in enumerate(toes):
            toe = _orient_tube_along([(tp0, r0, r0 * 0.9), (tp1, r1, r1 * 0.85)], f"Toe_{sname}_{ti}", ring_verts=12)
            fuse_parts.append(toe)

    # --- E. BRAWNY CLAWED HANDS WITH 4 ARTICULATED FINGERS (Zero Floating Claws!) ---
    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        palm = cr.create_chamfered_box(
            f"Palm_{sname}", (0.34, 0.38, 0.28), loc=(1.06 * sgn, -1.08, 3.00), rot=(0.24, 0.0, 0.14 * sgn), bevel_width=0.09, segments=2
        )
        fuse_parts.append(palm)
        fingers = [
            ((0.92 * sgn, -1.08, 2.98), (0.82 * sgn, -1.28, 2.90), 0.082, 0.056),  # thumb
            ((0.98 * sgn, -1.16, 2.98), (0.94 * sgn, -1.42, 2.86), 0.078, 0.054),  # index
            ((1.09 * sgn, -1.18, 2.97), (1.08 * sgn, -1.46, 2.84), 0.082, 0.056),  # middle
            ((1.20 * sgn, -1.13, 2.98), (1.23 * sgn, -1.38, 2.87), 0.074, 0.050),  # outer
        ]
        for fi, (fp0, fp1, r0, r1) in enumerate(fingers):
            fg = _orient_tube_along([(fp0, r0, r0), (fp1, r1, r1)], f"Finger_{sname}_{fi}", ring_verts=10)
            fuse_parts.append(fg)

    # --- F. JOIN & VOXEL REMESH EVERYTHING INTO ONE SEAMLESS MUSCULAR HULL! ---
    unified = cr.join_objects(fuse_parts, "AtomicRex_Body")

    # Carve recessed eye sockets & nostrils via Boolean BEFORE smooth voxel remesh!
    cutters = []
    for sgn in (1.0, -1.0):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.115, location=(0.33 * sgn, -0.84, 5.11))
        ec = bpy.context.active_object
        ec.scale = (0.9, 1.15, 0.85)
        cr.apply_all_transforms(ec)
        cutters.append(ec)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.045, location=(0.12 * sgn, -1.44, 5.06))
        cutters.append(bpy.context.active_object)
    # Mouth palate hollow underside of upper snout
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.22, location=(0.0, -1.08, 4.86))
    mc = bpy.context.active_object
    mc.scale = (0.95, 1.85, 0.55)
    cr.apply_all_transforms(mc)
    cutters.append(mc)

    # Voxel Remesh first to make unified strictly manifold, then carve sockets, then clean polish remesh!
    rem = unified.modifiers.new("VoxelFuse", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.044
    rem.use_smooth_shade = True
    cr.apply_all_modifiers(unified)

    cut_all = cr.join_objects(cutters, "SkullCutters")
    cr.boolean_cut(unified, cut_all, operation="DIFFERENCE")

    rem2 = unified.modifiers.new("VoxelClean", "REMESH")
    rem2.mode = "VOXEL"
    rem2.voxel_size = 0.042
    rem2.use_smooth_shade = True
    sm = unified.modifiers.new("AnatSmooth", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = 4
    cr.apply_all_modifiers(unified)
    cr.set_smooth_shading(unified, True)
    return unified


def build_articulated_lower_jaw() -> bpy.types.Object:
    """Sculpted lower jaw mandible seated flush under upper snout (`Jaw` bone)."""
    parts = []
    # Left & Right jawbones sweeping forward to thick armored chin
    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        ramus = _orient_tube_along(
            [
                ((0.30 * sgn, -0.62, 4.88), 0.14, 0.14),
                ((0.24 * sgn, -0.94, 4.80), 0.13, 0.12),
                ((0.15 * sgn, -1.24, 4.78), 0.11, 0.10),
                ((0.02 * sgn, -1.40, 4.78), 0.095, 0.09),
            ],
            f"JawRamus_{sname}",
            ring_verts=12,
        )
        parts.append(ramus)
    chin_floor = cr.create_chamfered_box("JawFloor", (0.38, 0.62, 0.14), loc=(0.0, -1.04, 4.73), rot=(0.06, 0.0, 0.0), bevel_width=0.05)
    parts.append(chin_floor)

    jaw = cr.join_objects(parts, "AtomicRex_Jaw")
    rem = jaw.modifiers.new("JawRemesh", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.032
    rem.use_smooth_shade = True
    sm = jaw.modifiers.new("JawSmooth", "SMOOTH")
    sm.factor = 0.45
    sm.iterations = 3
    cr.apply_all_modifiers(jaw)
    cr.set_smooth_shading(jaw, True)
    return jaw


def build_flush_belly_scutes(body_obj: bpy.types.Object) -> bpy.types.Object:
    """
    Ray-cast against the actual sculpted torso front surface so overlapping
    armored throat/chest/belly chevron scutes embed FLUSH into the body with
    ZERO air gap from any camera angle!
    """
    parts: List[bpy.types.Object] = []
    inv_mat = body_obj.matrix_world.inverted()

    # Sample chest/belly vertical profile along X=0 from throat (z=4.55) down to pelvis (z=2.05)
    scute_z_specs = [
        (4.46, 0.42, 0.14, -0.25),
        (4.24, 0.56, 0.15, -0.18),
        (3.98, 0.72, 0.17, -0.12),
        (3.70, 0.84, 0.18, -0.05),
        (3.40, 0.90, 0.19,  0.02),
        (3.10, 0.92, 0.19,  0.08),
        (2.80, 0.88, 0.19,  0.14),
        (2.50, 0.80, 0.18,  0.22),
        (2.22, 0.66, 0.17,  0.30),
    ]

    for i, (sz, width_x, height_z, pitch) in enumerate(scute_z_specs):
        # Raycast from front (-Y = -4.0) straight toward +Y to hit exact torso chest skin!
        hit, loc, _nrm, _fidx = body_obj.ray_cast(inv_mat @ Vector((0.0, -4.0, sz)), Vector((0.0, 1.0, 0.0)))
        surf_y = loc.y if hit else -0.68
        # Protrude cleanly only 0.032u forward of skin and seat backing 0.18u deep inside torso!
        front_y = surf_y - 0.032
        depth_y = 0.22

        # Build sleek curved chevron armor plate centered at local origin, then translate cleanly
        # (NEVER rotate around world origin 0,0,0!)
        secs = [
            ((-width_x * 0.50, depth_y * 0.92, height_z * 0.08), depth_y * 0.34, height_z * 0.38, (0.0, math.pi * 0.5, 0.48)),
            ((-width_x * 0.26, depth_y * 0.32, height_z * 0.03), depth_y * 0.48, height_z * 0.52, (0.0, math.pi * 0.5, 0.22)),
            (( 0.00,           depth_y * 0.18, 0.0),             depth_y * 0.54, height_z * 0.58, (0.0, math.pi * 0.5, 0.0)),
            (( width_x * 0.26, depth_y * 0.32, height_z * 0.03), depth_y * 0.48, height_z * 0.52, (0.0, math.pi * 0.5, -0.22)),
            (( width_x * 0.50, depth_y * 0.92, height_z * 0.08), depth_y * 0.34, height_z * 0.38, (0.0, math.pi * 0.5, -0.48)),
        ]
        sc = cr.create_lofted_tube(f"BellyScute_{i}", secs, ring_verts=8, cap_start=True, cap_end=True, smooth=True)
        sc.rotation_euler = (pitch * 0.5, 0.0, 0.0)
        sc.location = (0.0, front_y, sz)
        cr.apply_all_transforms(sc)
        parts.append(sc)

    return cr.join_objects(parts, "AtomicRex_BellyScutes")


# =============================================================================
# 2. ICONIC 3-ROW DORSAL PLATES (RAY-SEATED ON SPINE!), FANGS, CLAWS & EYES
# =============================================================================


def _make_clean_dorsal_plate(
    name: str,
    height: float,
    length: float,
    thickness: float,
    lobes: int = 5,
    curve_back: float = 0.22,
    lean_x: float = 0.0,
) -> bpy.types.Object:
    """
    Lean, razor-sharp faceted maple-leaf crystalline dorsal spine (~110 tris each,
    so 39 plates across all 3 rows stay right around ~3,200 tris total!).
    """
    bm = bmesh.new()
    profile_yz: List[Tuple[float, float]] = [
        (-length * 0.48, -height * 0.18),  # deep root embedded cleanly inside back!
        (-length * 0.40, height * 0.20),
        (-length * 0.26, height * 0.46),
        (-length * 0.34, height * 0.58),   # front sharp spur
        (-length * 0.14, height * 0.74),
        (-length * 0.02 + curve_back * 0.70, height * 1.00),  # razor primary peak
    ]
    n_trail = max(2, lobes - 2)
    for i in range(n_trail):
        frac = (i + 1) / (n_trail + 0.5)
        vy = length * (0.04 + frac * 0.38) + curve_back * (1.0 - frac * 0.6) * 0.45
        vz = height * (0.84 - frac * 0.56)
        profile_yz.append((vy, vz))
        profile_yz.append((vy + length * (0.24 - frac * 0.06), vz + height * (0.14 - frac * 0.03)))
    profile_yz.append((length * 0.52, height * 0.10))
    profile_yz.append((length * 0.46, -height * 0.18))

    center_y = 0.06 * length + 0.18 * curve_back
    center_z = 0.26 * height
    center_l = bm.verts.new((thickness * 0.60 + lean_x * 0.25, center_y, center_z))
    center_r = bm.verts.new((-thickness * 0.60 + lean_x * 0.25, center_y, center_z))

    edge_verts, left_r, right_r = [], [], []
    for y, z in profile_yz:
        zf = max(0.0, min(1.0, z / max(height, 1e-4)))
        x_off = lean_x * zf
        mid_t = thickness * (0.56 * (1.0 - 0.66 * zf) + 0.11)
        ev = bm.verts.new((x_off, y, z))
        iy = y * 0.68 + center_y * 0.32
        iz = z * 0.68 + center_z * 0.32
        left_r.append(bm.verts.new((x_off + mid_t, iy, iz)))
        right_r.append(bm.verts.new((x_off - mid_t, iy, iz)))
        edge_verts.append(ev)

    n = len(profile_yz)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((edge_verts[i], edge_verts[j], left_r[j], left_r[i]))
        bm.faces.new((edge_verts[j], edge_verts[i], right_r[i], right_r[j]))
        bm.faces.new((left_r[i], left_r[j], center_l))
        bm.faces.new((right_r[j], right_r[i], center_r))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    cr.set_smooth_shading(obj, False)  # razor-crisp crystal facets!
    return obj


def build_three_row_dorsal_plates(body_obj: bpy.types.Object) -> bpy.types.Object:
    """
    Build 3 staggered rows of iconic maple-leaf sapphire-crystal dorsal plates
    ray-seated cleanly into the exact back & tail spine surface!
    """
    inv_mat = body_obj.matrix_world.inverted()

    # (y_guess, z_guess, pitch_rad, scale, lobes, is_tail)
    spine_stations = [
        (-0.22, 4.86, -0.92, 0.32, 3, False),
        (-0.04, 4.54, -1.04, 0.48, 4, False),
        ( 0.18, 4.18, -1.12, 0.72, 4, False),
        ( 0.40, 3.78, -1.18, 0.98, 5, False),
        ( 0.56, 3.34, -1.20, 1.18, 5, False),
        ( 0.66, 2.88, -1.16, 1.24, 5, False),  # towering mid-back king plate!
        ( 0.72, 2.42, -1.05, 1.08, 5, False),
        ( 0.84, 1.98, -0.82, 0.90, 5, False),
        # Sweeping tail dorsal ridge
        ( 1.32, 1.72, -0.52, 0.76, 4, True),
        ( 1.90, 1.44, -0.44, 0.64, 4, True),
        ( 2.52, 1.14, -0.38, 0.52, 4, True),
        ( 3.18, 0.86, -0.34, 0.42, 3, True),
        ( 3.84, 0.64, -0.28, 0.33, 3, True),
        ( 4.50, 0.48, -0.20, 0.24, 3, True),
        ( 5.14, 0.42, -0.10, 0.17, 3, True),
    ]

    def _seat_on_spine(x_pos: float, y_g: float, z_g: float, is_tail: bool) -> Tuple[float, float]:
        if not is_tail:
            # Raycast from rear (+Y=4.0) forward (-Y) at given (x, z)
            hit, loc, _, _ = body_obj.ray_cast(inv_mat @ Vector((x_pos, 4.0, z_g)), Vector((0.0, -1.0, 0.0)))
            return (loc.y - 0.05, z_g) if hit else (y_g, z_g)
        else:
            # Raycast from above (+Z=4.0) downward (-Z) at given (x, y)
            hit, loc, _, _ = body_obj.ray_cast(inv_mat @ Vector((x_pos, y_g, 4.0)), Vector((0.0, 0.0, -1.0)))
            return (y_g, loc.z - 0.05) if hit else (y_g, z_g)

    plates: List[bpy.types.Object] = []

    # Row 1: Center Hero Row
    for i, (yg, zg, pitch, sc, lobes, is_tail) in enumerate(spine_stations):
        sy, sz = _seat_on_spine(0.0, yg, zg, is_tail)
        p = _make_clean_dorsal_plate(
            f"Dorsal_C_{i}", height=0.88 * sc, length=0.52 * sc, thickness=0.16 * sc, lobes=lobes, curve_back=0.22 * sc
        )
        p.location = (0.0, sy, sz)
        p.rotation_euler = (pitch, 0.0, 0.0)
        cr.apply_all_transforms(p)
        plates.append(p)

    # Rows 2 & 3: Staggered Flanking Rows
    for i in range(1, len(spine_stations) - 2):
        yg0, zg0, p0, sc0, lb0, t0 = spine_stations[i]
        yg1, zg1, p1, sc1, _, t1 = spine_stations[i + 1]
        yg = 0.5 * (yg0 + yg1)
        zg = 0.5 * (zg0 + zg1)
        pitch = 0.5 * (p0 + p1)
        sc = 0.5 * (sc0 + sc1) * 0.66
        is_tail = t0 or t1
        x_lat = 0.34 if not is_tail else max(0.09, 0.28 - (i - 7) * 0.036)

        for sgn, sname in ((1.0, "L"), (-1.0, "R")):
            sy, sz = _seat_on_spine(x_lat * sgn, yg, zg, is_tail)
            fp = _make_clean_dorsal_plate(
                f"Dorsal_{sname}_{i}",
                height=0.76 * sc,
                length=0.44 * sc,
                thickness=0.12 * sc,
                lobes=max(3, lb0 - 1),
                curve_back=0.18 * sc,
                lean_x=0.06 * sgn * sc,
            )
            fp.location = (x_lat * sgn, sy, sz)
            fp.rotation_euler = (pitch, -0.44 * sgn, 0.14 * sgn)
            cr.apply_all_transforms(fp)
            plates.append(fp)

    return cr.join_objects(plates, "AtomicRex_DorsalPlates")


def build_fangs_and_embedded_claws() -> Tuple[bpy.types.Object, bpy.types.Object, bpy.types.Object]:
    """Build 26 curved fangs seated in jaw lips + 14 talons embedded DIRECTLY inside fused toes & fingers."""
    upper_teeth: List[bpy.types.Object] = []
    lower_teeth: List[bpy.types.Object] = []

    for idx in range(7):
        t = idx / 6.0
        ang = t * 1.45
        ux = 0.048 + 0.18 * math.sin(ang)
        uy = -1.43 + 0.56 * (t ** 1.12)
        uz = 4.92 - 0.02 * t
        flen = 0.125 if idx in (1, 2) else (0.096 - 0.028 * t)
        frad = 0.024 if idx in (1, 2) else (0.019 - 0.004 * t)
        for sgn in (1.0, -1.0):
            f = cr.create_curved_fang(f"UFang_{idx}_{int(sgn)}", flen, frad, curve_y=0.020, point_down=True)
            f.location = (ux * sgn, uy, uz)
            f.rotation_euler = (0.06, -0.05 * sgn, 0.0)
            cr.apply_all_transforms(f)
            upper_teeth.append(f)

        if idx < 6:
            lx = 0.038 + 0.15 * math.sin(ang)
            ly = -1.36 + 0.48 * (t ** 1.12)
            lz = 4.80 - 0.01 * t
            llen = 0.105 if idx == 1 else (0.080 - 0.020 * t)
            lrad = 0.020 if idx == 1 else (0.016 - 0.003 * t)
            for sgn in (1.0, -1.0):
                lf = cr.create_curved_fang(f"LFang_{idx}_{int(sgn)}", llen, lrad, curve_y=0.016, point_down=False)
                lf.location = (lx * sgn, ly, lz)
                lf.rotation_euler = (-0.06, -0.04 * sgn, 0.0)
                cr.apply_all_transforms(lf)
                lower_teeth.append(lf)

    upper_obj = cr.join_objects(upper_teeth, "AtomicRex_UpperFangs")
    lower_obj = cr.join_objects(lower_teeth, "AtomicRex_LowerFangs")

    # Claws — roots embedded 0.08u DEEP inside the fused toe & finger tips (ZERO floating gap!)
    claws: List[bpy.types.Object] = []
    foot_claw_specs = [
        (0.55, -0.56, 0.13, 0.28, 0.072, -0.22),
        (0.82, -0.68, 0.13, 0.32, 0.080,  0.00),
        (1.09, -0.54, 0.13, 0.27, 0.070,  0.22),
    ]
    for ci, (cx, cy, cz, clen, crad, cyaw) in enumerate(foot_claw_specs):
        for sgn, sname in ((1.0, "L"), (-1.0, "R")):
            cl = cr.create_curved_claw(f"FootClaw_{sname}_{ci}", length=clen, base_radius=crad, droop=0.09)
            cl.location = (cx * sgn, cy, cz)
            cl.rotation_euler = (0.04, 0.0, cyaw * sgn)
            cr.apply_all_transforms(cl)
            cr.assign_rigid_part_bone(cl, f"Toe_{sname}")
            claws.append(cl)

    # Hand talons embedded cleanly inside the 4 fused combat-guard fingertips!
    hand_claw_specs = [
        (0.84, -1.24, 2.91, 0.20, 0.045, -0.45, 0.42),
        (0.95, -1.36, 2.87, 0.24, 0.048, -0.14, 0.50),
        (1.08, -1.40, 2.85, 0.26, 0.050,  0.02, 0.54),
        (1.22, -1.33, 2.88, 0.22, 0.044,  0.22, 0.48),
    ]
    for ci, (cx, cy, cz, clen, crad, cyaw, cpitch) in enumerate(hand_claw_specs):
        for sgn, sname in ((1.0, "L"), (-1.0, "R")):
            cl = cr.create_curved_claw(f"HandClaw_{sname}_{ci}", length=clen, base_radius=crad, droop=0.09)
            cl.location = (cx * sgn, cy, cz)
            cl.rotation_euler = (cpitch, 0.0, cyaw * sgn)
            cr.apply_all_transforms(cl)
            cr.assign_rigid_part_bone(cl, f"Hand_{sname}")
            claws.append(cl)

    claws_obj = cr.join_objects(claws, "AtomicRex_Claws")
    return upper_obj, lower_obj, claws_obj


def build_eyes_tongue_and_gills() -> Tuple[bpy.types.Object, bpy.types.Object, bpy.types.Object]:
    """Deeply recessed fierce glowing amber eyes UNDER overhanging brows + tongue + atomic neck gills."""
    eyes: List[bpy.types.Object] = []
    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        # Nested deep inside the carved eye socket UNDER the z=5.30 overhanging brow ridge!
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.068, location=(0.285 * sgn, -0.86, 5.12))
        e = bpy.context.active_object
        e.name = f"Eye_{sname}"
        e.scale = (0.72, 1.05, 0.82)
        cr.apply_all_transforms(e)
        cr.set_smooth_shading(e, True)
        cr.assign_rigid_part_bone(e, "Head")
        eyes.append(e)
    eyes_obj = cr.join_objects(eyes, "AtomicRex_Eyes")

    tongue_secs = [
        ((0.0, -0.78, 4.83), 0.14, 0.075, (math.pi * 0.5, 0.0, 0.0)),
        ((0.0, -1.02, 4.81), 0.12, 0.055, (math.pi * 0.5, 0.0, 0.0)),
        ((0.0, -1.24, 4.80), 0.07, 0.032, (math.pi * 0.5, 0.0, 0.0)),
    ]
    tongue_obj = cr.create_lofted_tube("AtomicRex_Tongue", tongue_secs, ring_verts=8, smooth=True)
    cr.assign_rigid_part_bone(tongue_obj, "Jaw")

    gills: List[bpy.types.Object] = []
    for gi in range(3):
        gz = 4.34 + gi * 0.16
        gy = -0.44 - gi * 0.06
        gx = 0.48 - gi * 0.04
        for sgn in (1.0, -1.0):
            g = cr.create_chamfered_box(
                f"NeckGill_{gi}_{int(sgn)}",
                (0.08, 0.22, 0.042),
                loc=(gx * sgn, gy, gz),
                rot=(0.35, -0.22 * sgn, 0.16 * sgn),
                bevel_width=0.010,
                segments=1,
            )
            cr.assign_rigid_part_bone(g, "Neck_01")
            gills.append(g)
    gills_obj = cr.join_objects(gills, "AtomicRex_NeckGills")
    return eyes_obj, tongue_obj, gills_obj


# =============================================================================
# 3. MASTER PIPELINE
# =============================================================================


def build_atomic_rex() -> None:
    cr.reset_scene()
    print("=== Building Flagship Titan #1: ATOMIC REX (v2 Sculpted Edition) ===")

    # 1. Deep Obsidian-Charcoal Reptilian & Luminous Sapphire Crystal Procedural Shaders
    mat_hide = cr.make_kaiju_hide_material(
        "Mat_AtomicHide",
        base_dark=(0.018, 0.024, 0.032),    # deep volcanic obsidian-charcoal
        base_mid=(0.058, 0.072, 0.088),     # armored charcoal-slate scales
        ridge_light=(0.17, 0.20, 0.24),     # dusty weathered osteoderm highlights
        scale_freq=20.0,
        fold_freq=5.5,
        bump_strength=0.68,
        roughness_range=(0.54, 0.84),
        ao_dist=0.42,
    )
    mat_belly = cr.make_kaiju_hide_material(
        "Mat_AtomicBelly",
        base_dark=(0.036, 0.044, 0.052),
        base_mid=(0.095, 0.108, 0.122),     # cohesive dark weathered armored ventral scutes
        ridge_light=(0.20, 0.22, 0.24),
        scale_freq=14.0,
        fold_freq=4.5,
        bump_strength=0.52,
        roughness_range=(0.50, 0.78),
        ao_dist=0.36,
    )
    mat_dorsal = cr.make_dorsal_crystal_material(
        "Mat_AtomicDorsal",
        base_color=(0.06, 0.11, 0.18),      # dark smoky sapphire crystal base
        tip_color=(0.36, 0.76, 0.96),       # sharp icy-cyan crystal edges
        emit_color=(0.04, 0.72, 1.00),      # electric sapphire-cyan veins
        emit_strength=2.2,
        roughness=0.26,
    )
    mat_keratin = cr.make_keratin_material(
        "Mat_AtomicKeratin",
        tip_color=(0.76, 0.68, 0.52),
        root_color=(0.16, 0.13, 0.10),
        roughness=0.38,
    )
    mat_eye = cr.make_eye_material("Mat_AtomicEye", iris_color=(1.0, 0.50, 0.03), emit_strength=3.8)
    mat_mouth = cr.make_emissive_optic_material("Mat_AtomicThroat", color=(0.35, 0.06, 0.10), strength=0.35)
    mat_gill = cr.make_emissive_optic_material("Mat_AtomicGill", color=(0.04, 0.78, 1.0), strength=2.4)

    # 2. Build Unified Anatomical Body + Articulated Lower Jaw + Flush Ray-Seated Belly Scutes
    body_base = build_unified_organic_body()
    jaw_base = build_articulated_lower_jaw()
    scutes = build_flush_belly_scutes(body_base)

    # 3. Ray-seat 3-Row Dorsal Plates directly against the actual body mesh BEFORE decimate/join!
    dorsal_obj = build_three_row_dorsal_plates(body_base)
    upper_fangs, lower_fangs, claws_obj = build_fangs_and_embedded_claws()
    eyes_obj, tongue_obj, gills_obj = build_eyes_tongue_and_gills()

    # Assign materials & rigid Jaw bone group
    cr.assign_material(body_base, mat_hide)
    cr.assign_material(jaw_base, mat_hide)
    cr.assign_material(scutes, mat_belly)
    cr.assign_rigid_part_bone(jaw_base, "Jaw")

    hide_base = cr.join_objects([body_base, jaw_base, scutes], "AtomicRex_HideBase")

    # Duplicate into High-Poly (~180k tris) and displace multi-frequency reptilian Voronoi scales + skin folds!
    hide_high = hide_base.copy()
    hide_high.data = hide_base.data.copy()
    hide_high.name = "AtomicRex_HideHigh"
    bpy.context.collection.objects.link(hide_high)
    cr.apply_organic_displacement(
        hide_high,
        subsurf_levels=1,
        voronoi_scale=0.14,
        voronoi_strength=0.025,
        fold_scale=0.42,
        fold_strength=0.030,
        grain_scale=0.065,
        grain_strength=0.009,
    )
    print(f"[build_atomic_rex] High-poly sculpted hide: {cr.get_mesh_tri_count(hide_high)} tris")

    # Decimate Low-Poly game hide cleanly to ~10,000 tris!
    hide_low = hide_base
    hide_low.name = "AtomicRex_HideLow"
    hide_tris = cr.decimate_to_target(hide_low, target_tris=10000, protect_vgroup="Jaw", protect_factor=0.22)
    print(f"[build_atomic_rex] Low-poly game hide: {hide_tris} tris")

    # Assemble Secondary Features (Dorsal Plates + Fangs + Claws + Eyes + Tongue + Gills)
    cr.assign_material(dorsal_obj, mat_dorsal)
    cr.assign_material(upper_fangs, mat_keratin)
    cr.assign_material(lower_fangs, mat_keratin)
    cr.assign_material(claws_obj, mat_keratin)
    cr.assign_material(eyes_obj, mat_eye)
    cr.assign_material(tongue_obj, mat_mouth)
    cr.assign_material(gills_obj, mat_gill)
    cr.assign_rigid_part_bone(upper_fangs, "Head")
    cr.assign_rigid_part_bone(lower_fangs, "Jaw")

    features_obj = cr.join_objects(
        [dorsal_obj, upper_fangs, lower_fangs, claws_obj, eyes_obj, tongue_obj, gills_obj],
        "AtomicRex_Features",
    )
    feat_tris = cr.get_mesh_tri_count(features_obj)
    print(f"[build_atomic_rex] Secondary features: {feat_tris} tris")

    # 4. Normalize exact scale (5.55u = 55.5m) & ground LOW-POLY feet strictly to Z = 0.000
    # Compute scale/offset from [hide_low, features_obj] only, then apply identically to hide_high!
    bpy.context.view_layer.update()
    zs_low = [ (o.matrix_world @ Vector(c)).z for o in (hide_low, features_obj) for c in o.bound_box ]
    cur_min_z, cur_max_z = min(zs_low), max(zs_low)
    scale_f = 5.55 / max(cur_max_z - cur_min_z, 1e-4)
    for o in (hide_low, features_obj, hide_high):
        o.scale = (scale_f, scale_f, scale_f)
        o.location = (0.0, 0.0, -cur_min_z * scale_f)
        cr.apply_all_transforms(o)
    final_h = 5.55
    print(f"[build_atomic_rex] Grounded & scaled: H={final_h:.3f}u, Z_min=0.000")

    # 5. Smart UV Unwrap & Bake 2 Crisp Cycles CUDA PBR Atlases
    cr.smart_uv_unwrap(hide_low, angle_limit_deg=58.0, island_margin=0.008)
    cr.bake_pbr_to_single_material(
        hide_low,
        high_obj=hide_high,
        name_prefix="AtomicRex_Hide",
        tex_size=1024,
        emissive_size=256,
        cage_extrusion=0.075,
        samples=24,
        has_emissive=False,
    )
    bpy.data.objects.remove(hide_high, do_unlink=True)

    cr.smart_uv_unwrap(features_obj, angle_limit_deg=56.0, island_margin=0.010)
    cr.bake_pbr_to_single_material(
        features_obj,
        high_obj=None,
        name_prefix="AtomicRex_Features",
        tex_size=512,
        emissive_size=512,
        samples=20,
        has_emissive=True,
        emissive_strength=2.4,
    )

    # 6. Join into 1 Skinned Character Mesh (2 PBR materials!)
    titan_mesh = cr.join_objects([hide_low, features_obj], "AtomicRex_Mesh")
    print(f"[build_atomic_rex] Final combined game mesh: {cr.get_mesh_tri_count(titan_mesh)} tris")

    # 7. Fit KAIJU_RIG_V1 Armature to exact sculpted landmarks
    s = final_h / 5.48
    lm = cr.default_biped_landmarks(height=final_h)
    lm.update({
        "hips":       (0.0,  0.20 * s, 2.04 * s),
        "spine1":     (0.0,  0.08 * s, 2.68 * s),
        "spine2":     (0.0, -0.08 * s, 3.32 * s),
        "chest":      (0.0, -0.22 * s, 3.92 * s),
        "neck1":      (0.0, -0.34 * s, 4.38 * s),
        "neck2":      (0.0, -0.46 * s, 4.74 * s),
        "head":       (0.0, -0.64 * s, 5.02 * s),
        "snout_tip":  (0.0, -1.48 * s, 4.97 * s),
        "jaw_pivot":  (0.0, -0.64 * s, 4.86 * s),
        "jaw_tip":    (0.0, -1.38 * s, 4.78 * s),
        "shoulder_l": (0.76 * s, -0.22 * s, 3.92 * s),
        "upperarm_l": (1.04 * s, -0.26 * s, 3.68 * s),
        "forearm_l":  (1.20 * s, -0.38 * s, 3.16 * s),
        "hand_l":     (1.06 * s, -1.08 * s, 3.00 * s),
        "finger_l":   (1.08 * s, -1.42 * s, 2.86 * s),
        "thigh_l":    (0.76 * s,  0.10 * s, 2.08 * s),
        "shin_l":     (0.82 * s, -0.10 * s, 1.16 * s),
        "foot_l":     (0.82 * s,  0.00,     0.22 * s),
        "toe_l":      (0.82 * s, -0.66 * s, 0.12 * s),
        "tail1":      (0.0, 0.56 * s, 1.88 * s),
        "tail2":      (0.0, 1.38 * s, 1.48 * s),
        "tail3":      (0.0, 2.24 * s, 1.08 * s),
        "tail4":      (0.0, 3.12 * s, 0.72 * s),
        "tail5":      (0.0, 4.04 * s, 0.46 * s),
        "tail6":      (0.0, 4.96 * s, 0.36 * s),
        "tail_tip":   (0.0, 5.84 * s, 0.48 * s),
        "beam_origin": (0.0, -1.36 * s, 4.88 * s),
        "grab_anchor": (0.0, -1.52 * s, 3.35 * s),
        "hit_center":  (0.0, -0.10 * s, 3.10 * s),
        "dorsal_glow": (0.0,  0.88 * s, 3.12 * s),
    })

    arm_obj, sockets = cr.build_kaiju_armature("AtomicRex", lm, include_tail=True)
    cr.bind_organic_mesh(
        titan_mesh,
        arm_obj,
        max_influences=4,
        preweighted_groups={"Jaw", "Head", "Hand_L", "Hand_R", "Toe_L", "Toe_R", "Neck_01"},
    )

    # 8. Generate 21 Weighty Combat Animations
    clips = cr.generate_combat_animations(
        arm_obj,
        weight_scale=1.12,
        stride_scale=1.0,
        tail_amp=1.15,
        king_joe_split=False,
        stance_pitch=2.0,
    )
    print(f"[build_atomic_rex] Generated {len(clips)} NLA clips.")

    # 9. Export self-contained .glb + 4-View Studio QA Sheet
    stats = cr.export_titan_glb(OUT_GLB, arm_obj, [titan_mesh], sockets, image_format="WEBP")
    cr.render_qa_sheet(
        OUT_GLB,
        OUT_QA,
        title="ATOMIC REX (NUCLEAR TITAN)",
        panel_res=(720, 480),
        samples=24,
        extra_copy_path=BRAIN_QA,
    )
    print("=== ATOMIC REX v2 BUILD COMPLETE ===", stats)


if __name__ == "__main__":
    build_atomic_rex()
