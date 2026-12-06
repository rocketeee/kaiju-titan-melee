"""
KAIJU: TITAN MELEE — AEGIS-MECH MK.II (`aegis_mech`) Procedural 3D Builder
Kiryu / Mechagodzilla-inspired Heavy Tactical Cyber-Kaiju (5.6u tall, ~13k-15.8k tris).

Features:
- Predatory hunched cyber-dinosaur stance with crisp two-tone brushed titanium-silver &
  deep tactical slate-navy military armor, dark gunmetal hydraulic frame, chrome pistons,
  amber-orange hazard tabs, and zero decimation artifacts (clean triangulated hard-surface).
- Fierce angular robotic dinosaur head with sloped nose armor, V-angled angry brow cowl,
  glowing amber-gold optic visor, twin swept cranial radar fins, and articulated snarling
  steel jaw with chrome fangs & glowing cryo-throat emitter.
- Dual twin-tube shoulder missile pods with visible crimson warheads + dorsal thruster
  jetpack & tall swept angular titanium dorsal radiator fins with cyan cooling glow.
- Broad sculpted V-chest housing a recessed 6-petal Cryo-Plasma Cannon iris hatch & blazing
  ice-blue plasma core.
- Combat-ready forward-angled arms mounting twin long-barrel forearm railguns with glowing
  cyan accelerator rails + 3-clawed mechanical hands.
- Heavy digitigrade-inspired hydraulic armored legs with dual exposed rear chrome pistons
  & wide 3-toed mechanical stomper feet grounded strictly at Z=0.0.
- Gracefully S-curved 6-segment interlocking armored tail with dorsal fins & tri-blade drill.
- Cycles CUDA 1024px 4-map PBR bake, KAIJU_RIG_V1 + 21 canonical 30 FPS NLA clips, compact
  WebP `.glb` export & 4-view studio Cycles QA sheet.

Usage:
    D:\\Blender\\blender.exe --background --python tools/blender/build_aegis_mech.py
"""

from __future__ import annotations

import math
import os
import sys
from typing import Dict, List, Sequence, Tuple

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_rig as cr

OUT_GLB = os.path.join(PROJECT_ROOT, "public", "assets", "models", "titans", "aegis_mech.glb")
OUT_QA = os.path.join(PROJECT_ROOT, "tools", "blender", "qa", "aegis_mech_qa.png")

TARGET_HEIGHT = 5.6


# =============================================================================
# CRISP HARD-SURFACE MECHA GEOMETRY HELPERS (ZERO N-GONS, CLEAN NORMALS)
# =============================================================================


def _finalize_bmesh_obj(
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


def create_tapered_armor_plate(
    name: str,
    width_bot: float,
    width_top: float,
    depth_bot: float,
    depth_top: float,
    height: float,
    y_shift_top: float = 0.0,
    x_shift_top: float = 0.0,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    bevel_width: float = 0.020,
    chamfer_ratio: float = 0.24,
) -> bpy.types.Object:
    """Crisp beveled octagonal military armor block with triangulated faces for exact tangents."""
    bm = bmesh.new()
    wb, wt = width_bot * 0.5, width_top * 0.5
    db, dt = depth_bot * 0.5, depth_top * 0.5
    hz = height * 0.5

    def make_oct(w: float, d: float, cx: float, cy: float, z: float):
        cw, cd = w * (1.0 - chamfer_ratio), d * (1.0 - chamfer_ratio)
        pts = [
            (cx - cw, cy - d, z),
            (cx + cw, cy - d, z),
            (cx + w, cy - cd, z),
            (cx + w, cy + cd, z),
            (cx + cw, cy + d, z),
            (cx - cw, cy + d, z),
            (cx - w, cy + cd, z),
            (cx - w, cy - cd, z),
        ]
        return [bm.verts.new(p) for p in pts]

    r_bot = make_oct(wb, db, 0.0, 0.0, -hz)
    r_top = make_oct(wt, dt, x_shift_top, y_shift_top, hz)

    n = len(r_bot)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((r_bot[i], r_bot[j], r_top[j], r_top[i]))
    bm.faces.new(list(reversed(r_bot)))
    bm.faces.new(r_top)

    if bevel_width > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_width,
            segments=1,
            affect="EDGES",
            clamp_overlap=True,
        )

    return _finalize_bmesh_obj(bm, name, loc=loc, rot=rot, smooth=False)


def create_extruded_profile_x(
    name: str,
    profile_yz: Sequence[Tuple[float, float]],
    thickness: float,
    taper_tip: float = 0.35,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    bevel_w: float = 0.010,
) -> bpy.types.Object:
    """Beveled angular metallic fin/cowl extruded along +/-X with sharp tapered apex."""
    bm = bmesh.new()
    ht = thickness * 0.5
    n = len(profile_yz)
    z_min = min(p[1] for p in profile_yz)
    z_max = max(p[1] for p in profile_yz)
    z_span = max(z_max - z_min, 1e-4)

    left_v = []
    right_v = []
    for y, z in profile_yz:
        frac = (z - z_min) / z_span
        t = ht * (1.0 - (1.0 - taper_tip) * frac)
        left_v.append(bm.verts.new((t, y, z)))
        right_v.append(bm.verts.new((-t, y, z)))

    bm.faces.new(left_v)
    bm.faces.new(list(reversed(right_v)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((left_v[i], right_v[i], right_v[j], left_v[j]))

    if bevel_w > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_w,
            segments=1,
            affect="EDGES",
            clamp_overlap=True,
        )

    return _finalize_bmesh_obj(bm, name, loc=loc, rot=rot, smooth=False)


def create_chamfered_plate(
    name: str,
    size_xyz: Sequence[float],
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    bevel_width: float = 0.014,
) -> bpy.types.Object:
    """Crisp flat-faceted chamfered armor trim plate (triangulated, zero pillow shading)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size_xyz), verts=bm.verts)
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=bevel_width,
        segments=1,
        affect="EDGES",
        clamp_overlap=True,
    )
    return _finalize_bmesh_obj(bm, name, loc=loc, rot=rot, smooth=False)


def create_hex_cylinder(
    name: str,
    p0: Sequence[float],
    p1: Sequence[float],
    r0: float,
    r1: float,
    segments: int = 10,
    smooth: bool = True,
) -> bpy.types.Object:
    v0, v1 = Vector(p0), Vector(p1)
    diff = v1 - v0
    length = max(diff.length, 0.03)
    profile = [
        (r0 * 0.90, 0.0),
        (r0, length * 0.08),
        (r1, length * 0.92),
        (r1 * 0.90, length),
    ]
    q = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized())
    obj = cr.create_lathed_armor(
        name,
        profile,
        segments=segments,
        loc=v0,
        rot=q.to_euler("XYZ"),
        cap_bottom=True,
        cap_top=True,
    )
    cr.set_smooth_shading(obj, smooth)
    return obj


def create_mech_claw(
    name: str,
    length: float = 0.28,
    width: float = 0.075,
    height: float = 0.085,
    droop: float = 0.08,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    secs = [
        ((0.0, 0.0, 0.0), width * 0.52, height * 0.55, (math.pi * 0.5, 0.0, 0.0)),
        ((0.0, -length * 0.36, -droop * 0.16), width * 0.44, height * 0.48, (math.pi * 0.54, 0.0, 0.0)),
        ((0.0, -length * 0.74, -droop * 0.56), width * 0.26, height * 0.30, (math.pi * 0.62, 0.0, 0.0)),
        ((0.0, -length, -droop), width * 0.05, height * 0.07, (math.pi * 0.70, 0.0, 0.0)),
    ]
    obj = cr.create_lofted_tube(name, secs, ring_verts=6, cap_start=True, cap_end=True, smooth=False)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    cr.apply_all_transforms(obj)
    return obj


class MechaAssembler:
    def __init__(self):
        self.parts: List[bpy.types.Object] = []

    def add(self, obj: bpy.types.Object, mat: bpy.types.Material, bone_name: str) -> bpy.types.Object:
        cr.assign_material(obj, mat)
        cr.assign_rigid_part_bone(obj, bone_name)
        self.parts.append(obj)
        return obj


# =============================================================================
# BUILD AEGIS-MECH MK.II
# =============================================================================


def build_aegis_mech() -> Dict[str, object]:
    cr.reset_scene()

    # 1) High-contrast two-tone military cyber-kaiju PBR materials
    mat_titanium = cr.make_brushed_metal_material(
        "Aegis_TitaniumSilver",
        base_color=(0.62, 0.68, 0.76),
        dark_seam_color=(0.14, 0.18, 0.24),
        edge_color=(0.90, 0.94, 0.99),
        metallic=0.92,
        roughness_range=(0.20, 0.34),
        brush_scale=(4.0, 34.0, 4.0),
        bump_strength=0.14,
        ao_dist=0.32,
    )
    # Deep tactical slate-navy military composite armor (lower metallic so dark blue reads BOLD!)
    mat_navy = cr.make_brushed_metal_material(
        "Aegis_SlateNavy",
        base_color=(0.06, 0.11, 0.22),
        dark_seam_color=(0.018, 0.032, 0.075),
        edge_color=(0.22, 0.34, 0.56),
        metallic=0.56,
        roughness_range=(0.30, 0.44),
        brush_scale=(5.0, 24.0, 5.0),
        bump_strength=0.14,
        ao_dist=0.30,
    )
    mat_gunmetal = cr.make_brushed_metal_material(
        "Aegis_GunmetalFrame",
        base_color=(0.11, 0.13, 0.16),
        dark_seam_color=(0.025, 0.032, 0.045),
        edge_color=(0.30, 0.34, 0.40),
        metallic=0.84,
        roughness_range=(0.38, 0.52),
        brush_scale=(8.0, 22.0, 8.0),
        bump_strength=0.16,
        ao_dist=0.26,
    )
    mat_chrome = cr.make_brushed_metal_material(
        "Aegis_ChromePiston",
        base_color=(0.82, 0.86, 0.92),
        dark_seam_color=(0.34, 0.38, 0.44),
        edge_color=(0.98, 0.99, 1.00),
        metallic=0.97,
        roughness_range=(0.10, 0.18),
        brush_scale=(2.0, 40.0, 2.0),
        bump_strength=0.05,
        ao_dist=0.20,
    )
    mat_hazard = cr.make_brushed_metal_material(
        "Aegis_HazardAccent",
        base_color=(0.92, 0.40, 0.03),
        dark_seam_color=(0.32, 0.12, 0.02),
        edge_color=(1.00, 0.72, 0.22),
        metallic=0.25,
        roughness_range=(0.30, 0.42),
        brush_scale=(6.0, 14.0, 6.0),
        bump_strength=0.08,
    )
    mat_warhead = cr.make_brushed_metal_material(
        "Aegis_MissileRed",
        base_color=(0.82, 0.10, 0.06),
        dark_seam_color=(0.28, 0.03, 0.02),
        edge_color=(1.00, 0.40, 0.28),
        metallic=0.35,
        roughness_range=(0.24, 0.36),
    )
    mat_amber_optic = cr.make_emissive_optic_material(
        "Aegis_AmberVisor",
        color=(1.0, 0.68, 0.05),
        strength=5.2,
    )
    mat_cryo_core = cr.make_emissive_optic_material(
        "Aegis_CryoPlasma",
        color=(0.12, 0.88, 1.0),
        strength=5.4,
    )

    asm = MechaAssembler()

    # Predatory Kiryu cyber-kaiju landmarks (forward athletic hunch + balanced S-curved tail)
    lm = cr.default_biped_landmarks(TARGET_HEIGHT)
    lm["hips"] = (0.0, 0.22, 2.24)
    lm["spine1"] = (0.0, 0.08, 2.86)
    lm["spine2"] = (0.0, -0.10, 3.46)
    lm["chest"] = (0.0, -0.28, 4.04)
    lm["neck1"] = (0.0, -0.44, 4.46)
    lm["neck2"] = (0.0, -0.62, 4.82)
    lm["head"] = (0.0, -0.82, 5.10)
    lm["snout_tip"] = (0.0, -1.72, 5.02)
    lm["jaw_pivot"] = (0.0, -0.94, 4.84)
    lm["jaw_tip"] = (0.0, -1.62, 4.68)
    lm["shoulder_l"] = (0.90, -0.24, 4.10)
    lm["upperarm_l"] = (1.32, -0.26, 3.84)
    lm["forearm_l"] = (1.42, -0.62, 3.12)
    lm["hand_l"] = (1.26, -1.24, 2.86)
    lm["finger_l"] = (1.20, -1.56, 2.74)
    lm["thigh_l"] = (0.72, 0.16, 2.18)
    lm["shin_l"] = (0.80, -0.24, 1.24)
    lm["foot_l"] = (0.80, 0.10, 0.24)
    lm["toe_l"] = (0.80, -0.58, 0.06)
    # Sleek, dynamic S-curved armored tail (keeps QA framing spotless & combat silhouette tight!)
    lm["tail1"] = (0.0, 0.78, 1.96)
    lm["tail2"] = (0.0, 1.50, 1.50)
    lm["tail3"] = (0.0, 2.22, 1.06)
    lm["tail4"] = (0.0, 2.94, 0.76)
    lm["tail5"] = (0.0, 3.64, 0.64)
    lm["tail6"] = (0.0, 4.26, 0.72)
    lm["tail_tip"] = (0.0, 4.78, 0.86)
    lm["beam_origin"] = (0.0, -1.66, 4.94)
    lm["grab_anchor"] = (0.0, -1.65, 3.50)
    lm["hit_center"] = (0.0, -0.18, 3.28)
    lm["dorsal_glow"] = (0.0, 0.56, 3.68)

    # -------------------------------------------------------------------------
    # A. PELVIS, FORWARD-HUNCHED WAIST BELLOWS & BROAD V-CHEST CHASSIS
    # -------------------------------------------------------------------------
    asm.add(
        create_tapered_armor_plate(
            "PelvisCore", 1.32, 1.50, 1.04, 1.14, 0.62,
            y_shift_top=-0.08, loc=(0.0, 0.20, 2.24), rot=(0.10, 0.0, 0.0), bevel_width=0.028,
        ),
        mat_navy,
        "Hips",
    )
    asm.add(
        create_tapered_armor_plate(
            "PelvisFrontGuard", 0.56, 0.72, 0.34, 0.28, 0.68,
            y_shift_top=-0.10, loc=(0.0, -0.34, 2.16), rot=(0.20, 0.0, 0.0), bevel_width=0.022,
        ),
        mat_titanium,
        "Hips",
    )
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        asm.add(
            create_tapered_armor_plate(
                f"HipSkirt_{side}", 0.22, 0.28, 0.82, 0.74, 0.56,
                loc=(0.84 * sx, 0.16, 2.24), rot=(0.08, -0.22 * sx, 0.0), bevel_width=0.018,
            ),
            mat_titanium,
            "Hips",
        )
        asm.add(
            create_chamfered_plate(
                f"HipHazardTab_{side}", (0.08, 0.26, 0.12),
                loc=(0.96 * sx, -0.06, 2.34), rot=(0.08, -0.22 * sx, 0.0), bevel_width=0.010,
            ),
            mat_hazard,
            "Hips",
        )

    # Corrugated dark gunmetal hydraulic waist bellows leaning forward into combat posture
    asm.add(
        cr.create_accordion_bellows(
            "WaistBellows", 2.50, 3.14, r_outer=0.58, r_inner=0.49,
            ribs=4, segments=16, scale_x=1.18, scale_y=0.92, loc=(0.0, 0.08, 0.0),
        ),
        mat_gunmetal,
        "Spine_01",
    )
    for idx, (ay, az, bn) in enumerate(((-0.40, 2.66, "Spine_01"), (-0.50, 2.92, "Spine_01"), (-0.60, 3.18, "Spine_02"))):
        w_rib = 1.06 + idx * 0.14
        asm.add(
            create_tapered_armor_plate(
                f"AbdomenPlate_{idx}", w_rib, w_rib + 0.08, 0.26, 0.22, 0.22,
                loc=(0.0, ay, az), rot=(-0.20, 0.0, 0.0), bevel_width=0.016,
            ),
            mat_titanium,
            bn,
        )
    # Flanking chrome hydraulic torso pistons
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        asm.add(
            cr.create_piston_assembly(
                f"TorsoPiston_{side}",
                (0.64 * sx, 0.02, 2.46), (0.76 * sx, -0.26, 3.36),
                outer_r=0.066, inner_r=0.036, segments=10,
            ),
            mat_chrome,
            "Spine_01",
        )

    # Broad Forward-Leaning Armored Ribcage & V-Chest (`Spine_02`, `Chest`)
    asm.add(
        create_tapered_armor_plate(
            "MidTorsoArmor", 1.38, 1.74, 1.12, 1.30, 0.72,
            y_shift_top=-0.16, loc=(0.0, -0.06, 3.46), rot=(0.14, 0.0, 0.0), bevel_width=0.030,
        ),
        mat_navy,
        "Spine_02",
    )
    asm.add(
        create_tapered_armor_plate(
            "ChestMainChassis", 1.74, 2.02, 1.24, 1.36, 0.86,
            y_shift_top=-0.16, loc=(0.0, -0.24, 4.00), rot=(0.12, 0.0, 0.0), bevel_width=0.034,
        ),
        mat_titanium,
        "Chest",
    )
    # Sculpted angular navy-trimmed pectoral plates flanking the cryo-plasma cannon hatch
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        asm.add(
            create_tapered_armor_plate(
                f"PectoralPlate_{side}", 0.56, 0.74, 0.34, 0.28, 0.76,
                x_shift_top=0.08 * sx, y_shift_top=-0.08,
                loc=(0.58 * sx, -0.82, 3.98),
                rot=(-0.10, 0.08 * sx, 0.26 * sx),
                bevel_width=0.022,
            ),
            mat_titanium,
            "Chest",
        )
        # Navy angular collarbone armor plates + recessed shoulder intake vents
        asm.add(
            create_tapered_armor_plate(
                f"CollarGuard_{side}", 0.44, 0.36, 0.62, 0.52, 0.32,
                loc=(0.58 * sx, -0.34, 4.50), rot=(0.16, -0.18 * sx, 0.14 * sx), bevel_width=0.018,
            ),
            mat_navy,
            "Chest",
        )
        asm.add(
            create_chamfered_plate(
                f"ChestVentGlow_{side}", (0.28, 0.06, 0.08),
                loc=(0.64 * sx, -0.96, 4.18), rot=(-0.10, 0.0, 0.26 * sx), bevel_width=0.008,
            ),
            mat_cryo_core,
            "Chest",
        )
        asm.add(
            create_chamfered_plate(
                f"ChestHazardStripe_{side}", (0.26, 0.06, 0.075),
                loc=(0.66 * sx, -0.96, 3.68), rot=(-0.08, 0.0, 0.26 * sx), bevel_width=0.008,
            ),
            mat_hazard,
            "Chest",
        )

    # -------------------------------------------------------------------------
    # B. SEGMENTED CHEST CRYO-PLASMA CANNON HATCH (ABSOLUTE ZERO IRIS)
    # -------------------------------------------------------------------------
    cryo_center = Vector((0.0, -0.96, 3.90))
    cryo_rot = (math.radians(86.0), 0.0, 0.0)
    iris_profile = [(0.44, -0.14), (0.46, 0.02), (0.40, 0.12), (0.31, 0.14), (0.28, 0.02), (0.26, -0.10)]
    asm.add(
        cr.create_lathed_armor(
            "CryoCannonHousing", iris_profile, segments=18,
            loc=cryo_center, rot=cryo_rot, cap_bottom=True, cap_top=False,
        ),
        mat_navy,
        "Chest",
    )
    core_profile = [(0.26, -0.04), (0.25, 0.04), (0.19, 0.12), (0.08, 0.15), (0.01, 0.16)]
    asm.add(
        cr.create_lathed_armor(
            "CryoPlasmaCore", core_profile, segments=16,
            loc=cryo_center, rot=cryo_rot, cap_bottom=True, cap_top=True,
        ),
        mat_cryo_core,
        "Chest",
    )
    rot_m = Euler(cryo_rot, "XYZ").to_matrix()
    for k in range(6):
        ang = k * (math.pi / 3.0) + 0.25
        world_p = cryo_center + (rot_m @ Vector((math.cos(ang) * 0.31, math.sin(ang) * 0.31, 0.09)))
        asm.add(
            create_chamfered_plate(
                f"CryoIrisPetal_{k}", (0.21, 0.11, 0.06),
                loc=world_p, rot=(cryo_rot[0], 0.0, ang + 0.35), bevel_width=0.010,
            ),
            mat_titanium,
            "Chest",
        )

    # -------------------------------------------------------------------------
    # C. DORSAL THRUSTER JETPACK + BOLD METALLIC DORSAL RADIATOR FINS
    # -------------------------------------------------------------------------
    asm.add(
        create_tapered_armor_plate(
            "DorsalJetpackHull", 1.14, 1.30, 0.62, 0.56, 1.08,
            y_shift_top=-0.10, loc=(0.0, 0.54, 3.84), rot=(0.22, 0.0, 0.0), bevel_width=0.026,
        ),
        mat_navy,
        "Chest",
    )
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        nozzle_loc = (0.40 * sx, 0.78, 3.38)
        nozzle_rot = (math.radians(-144.0), math.radians(-10.0 * sx), 0.0)
        asm.add(
            cr.create_lathed_armor(
                f"ThrusterNozzle_{side}", [(0.16, 0.0), (0.22, 0.14), (0.24, 0.36), (0.19, 0.40)],
                segments=12, loc=nozzle_loc, rot=nozzle_rot,
            ),
            mat_gunmetal,
            "Chest",
        )
        asm.add(
            cr.create_lathed_armor(
                f"ThrusterGlow_{side}", [(0.15, 0.24), (0.17, 0.39), (0.04, 0.40)],
                segments=10, loc=nozzle_loc, rot=nozzle_rot,
            ),
            mat_cryo_core,
            "Chest",
        )

    def make_mech_fin(name: str, length: float, height: float, thick: float, loc, rot):
        prof = [
            (-length * 0.50, -0.05),
            (-length * 0.34, height * 0.56),
            (-length * 0.02, height * 0.90),
            (length * 0.48, height * 1.00),
            (length * 0.58, height * 0.70),
            (length * 0.32, height * 0.28),
            (length * 0.42, -0.05),
        ]
        return create_extruded_profile_x(name, prof, thickness=thick, taper_tip=0.20, loc=loc, rot=rot, bevel_w=0.008)

    dorsal_spine_specs = [
        (-0.18, 4.92, 0.40, 0.26, "Neck_02"),
        (0.06, 4.54, 0.54, 0.34, "Neck_01"),
        (0.46, 4.24, 0.76, 0.44, "Chest"),
        (0.70, 3.74, 0.86, 0.48, "Chest"),
        (0.76, 3.20, 0.74, 0.44, "Spine_02"),
        (0.72, 2.72, 0.60, 0.38, "Spine_01"),
        (0.74, 2.28, 0.48, 0.34, "Hips"),
    ]
    for idx, (fy, fz, fh, fl, bn) in enumerate(dorsal_spine_specs):
        asm.add(
            make_mech_fin(
                f"DorsalFin_C_{idx}", fl, fh, 0.11,
                loc=(0.0, fy, fz), rot=(math.radians(-64.0), 0.0, 0.0),
            ),
            mat_titanium,
            bn,
        )
        asm.add(
            make_mech_fin(
                f"DorsalGlow_{idx}", fl * 0.56, fh * 0.78, 0.126,
                loc=(0.0, fy + 0.03, fz + 0.02), rot=(math.radians(-64.0), 0.0, 0.0),
            ),
            mat_cryo_core,
            bn,
        )
        if 1 <= idx <= 5:
            for sx, side in ((1.0, "L"), (-1.0, "R")):
                asm.add(
                    make_mech_fin(
                        f"DorsalFin_{side}_{idx}", fl * 0.74, fh * 0.66, 0.075,
                        loc=(0.24 * sx, fy - 0.02, fz - 0.02),
                        rot=(math.radians(-60.0), math.radians(-22.0 * sx), 0.0),
                    ),
                    mat_navy,
                    bn,
                )

    # -------------------------------------------------------------------------
    # D. ARMORED NECK & FIERCE KIRYU PREDATORY DRAGON HEAD + SNARLING STEEL JAW
    # -------------------------------------------------------------------------
    asm.add(
        create_hex_cylinder("NeckCore1", (0.0, -0.34, 4.30), (0.0, -0.58, 4.74), 0.35, 0.31, segments=12),
        mat_gunmetal,
        "Neck_01",
    )
    asm.add(
        create_hex_cylinder("NeckCore2", (0.0, -0.54, 4.70), (0.0, -0.78, 5.06), 0.31, 0.27, segments=12),
        mat_gunmetal,
        "Neck_02",
    )
    for i, (ny, nz, bn) in enumerate(((-0.42, 4.46, "Neck_01"), (-0.54, 4.70, "Neck_01"), (-0.68, 4.92, "Neck_02"))):
        asm.add(
            create_tapered_armor_plate(
                f"NeckArmorCollar_{i}", 0.80 - i * 0.06, 0.74 - i * 0.05, 0.64, 0.56, 0.21,
                loc=(0.0, ny, nz), rot=(0.48, 0.0, 0.0), bevel_width=0.015,
            ),
            mat_titanium if i != 1 else mat_navy,
            bn,
        )

    # PREDATORY ROBOTIC DINOSAUR HEAD (sculpted angular Kiryu skull profile!)
    # 1. Rear cranium cowl
    asm.add(
        create_tapered_armor_plate(
            "HeadCranium", 0.72, 0.60, 0.68, 0.58, 0.52,
            y_shift_top=-0.06, loc=(0.0, -0.92, 5.20), rot=(0.08, 0.0, 0.0), bevel_width=0.022,
        ),
        mat_titanium,
        "Head",
    )
    # 2. Sharp tapered sloped predator snout (narrowing aggressively toward front nose!)
    asm.add(
        create_tapered_armor_plate(
            "HeadUpperSnout", 0.58, 0.28, 0.34, 0.20, 0.84,
            y_shift_top=0.06, loc=(0.0, -1.40, 5.14), rot=(math.radians(-86.0), 0.0, 0.0), bevel_width=0.018,
        ),
        mat_titanium,
        "Head",
    )
    # 3. Bold slate-navy cranial crown ridge & sloped nose shield
    asm.add(
        create_tapered_armor_plate(
            "HeadNasalCrest", 0.34, 0.14, 0.16, 0.09, 0.82,
            loc=(0.0, -1.36, 5.34), rot=(math.radians(-80.0), 0.0, 0.0), bevel_width=0.012,
        ),
        mat_navy,
        "Head",
    )
    # Central forehead vertical radar crest fin
    crown_prof = [(-0.22, 0.0), (-0.12, 0.16), (0.28, 0.30), (0.36, 0.16), (0.16, 0.0)]
    asm.add(
        create_extruded_profile_x("HeadCenterCrest", crown_prof, thickness=0.09, taper_tip=0.24, loc=(0.0, -0.98, 5.42), bevel_w=0.008),
        mat_navy,
        "Head",
    )
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        # Fierce slanted glowing amber-gold optic visor (angry V-angle!)
        asm.add(
            create_chamfered_plate(
                f"OpticVisor_{side}", (0.14, 0.36, 0.11),
                loc=(0.25 * sx, -1.24, 5.19), rot=(0.14, -0.18 * sx, -0.28 * sx), bevel_width=0.008,
            ),
            mat_amber_optic,
            "Head",
        )
        # Heavy navy angry eyebrow hood overhanging eye visor
        asm.add(
            create_chamfered_plate(
                f"BrowHood_{side}", (0.17, 0.42, 0.085),
                loc=(0.27 * sx, -1.22, 5.28), rot=(0.16, -0.24 * sx, -0.26 * sx), bevel_width=0.008,
            ),
            mat_navy,
            "Head",
        )
        # Swept twin cranial radar ear fins
        ear_prof = [(0.0, 0.0), (-0.12, 0.18), (0.40, 0.48), (0.48, 0.32), (0.18, 0.0)]
        asm.add(
            create_extruded_profile_x(
                f"HeadRadarFin_{side}", ear_prof, thickness=0.07, taper_tip=0.22,
                loc=(0.31 * sx, -0.78, 5.32), rot=(0.0, math.radians(-20.0 * sx), math.radians(10.0 * sx)), bevel_w=0.006,
            ),
            mat_titanium,
            "Head",
        )
        # Angular navy cheek armor blade
        asm.add(
            create_tapered_armor_plate(
                f"CheekArmor_{side}", 0.10, 0.08, 0.46, 0.38, 0.24,
                loc=(0.36 * sx, -1.02, 5.04), rot=(0.0, 0.0, -0.18 * sx), bevel_width=0.008,
            ),
            mat_navy,
            "Head",
        )
        # Serrated chrome upper fangs (4 per side)
        for t_idx in range(4):
            fy = -1.24 - t_idx * 0.13
            fx = (0.21 - t_idx * 0.028) * sx
            tooth = cr.create_curved_fang(f"UpperFang_{side}_{t_idx}", length=0.10, base_radius=0.024, curve_y=0.012, point_down=True)
            tooth.location = (fx, fy, 5.00)
            cr.apply_all_transforms(tooth)
            asm.add(tooth, mat_chrome, "Head")

    # Glowing interior cryo-laser mouth cannon barrel
    asm.add(
        create_hex_cylinder("MouthEmitter", (0.0, -0.96, 4.98), (0.0, -1.36, 4.96), 0.10, 0.08, segments=10),
        mat_cryo_core,
        "Head",
    )

    # ARTICULATED SNARLING LOWER JAW (`Jaw` bone, slightly cracked open for menacing profile!)
    asm.add(
        create_tapered_armor_plate(
            "LowerJawChassis", 0.50, 0.24, 0.20, 0.15, 0.72,
            loc=(0.0, -1.32, 4.78), rot=(math.radians(-102.0), 0.0, 0.0), bevel_width=0.016,
        ),
        mat_titanium,
        "Jaw",
    )
    asm.add(
        create_chamfered_plate(
            "ChinGuard", (0.24, 0.18, 0.14),
            loc=(0.0, -1.64, 4.70), rot=(0.32, 0.0, 0.0), bevel_width=0.012,
        ),
        mat_navy,
        "Jaw",
    )
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        for t_idx in range(3):
            fy = -1.26 - t_idx * 0.12
            fx = (0.17 - t_idx * 0.025) * sx
            tooth = cr.create_curved_fang(f"LowerFang_{side}_{t_idx}", length=0.085, base_radius=0.020, curve_y=0.010, point_down=False)
            tooth.location = (fx, fy, 4.84 - t_idx * 0.025)
            cr.apply_all_transforms(tooth)
            asm.add(tooth, mat_chrome, "Jaw")

    # -------------------------------------------------------------------------
    # E. DUAL TWIN-TUBE SHOULDER MISSILE PODS & LAYERED PAULDRONS
    # -------------------------------------------------------------------------
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        asm.add(
            create_tapered_armor_plate(
                f"PauldronOuter_{side}", 0.56, 0.44, 0.88, 0.74, 0.56,
                loc=(1.14 * sx, -0.24, 4.10), rot=(0.08, -0.28 * sx, 0.0), bevel_width=0.024,
            ),
            mat_titanium,
            f"Shoulder_{side}",
        )
        asm.add(
            create_chamfered_plate(
                f"PauldronNavyCap_{side}", (0.44, 0.62, 0.14),
                loc=(1.16 * sx, -0.24, 4.38), rot=(0.08, -0.28 * sx, 0.0), bevel_width=0.012,
            ),
            mat_navy,
            f"Shoulder_{side}",
        )
        asm.add(
            create_chamfered_plate(
                f"PauldronTrim_{side}", (0.12, 0.52, 0.11),
                loc=(1.39 * sx, -0.24, 4.20), rot=(0.08, -0.28 * sx, 0.0), bevel_width=0.010,
            ),
            mat_hazard,
            f"Shoulder_{side}",
        )
        asm.add(
            cr.create_lathed_armor(
                f"ShoulderJoint_{side}",
                [(0.06, -0.22), (0.24, -0.12), (0.26, 0.0), (0.24, 0.12), (0.06, 0.22)],
                segments=12, loc=(1.20 * sx, -0.26, 3.86),
            ),
            mat_gunmetal,
            f"Shoulder_{side}",
        )

        # DUAL TWIN-TUBE SHOULDER MISSILE POD (Slate-navy body + red warheads + hazard stripes)
        pod_base = Vector((1.06 * sx, -0.16, 4.62))
        asm.add(
            create_chamfered_plate(
                f"MissilePylon_{side}", (0.20, 0.34, 0.34),
                loc=(0.94 * sx, -0.10, 4.38), rot=(0.0, 0.22 * sx, 0.0), bevel_width=0.012,
            ),
            mat_gunmetal,
            "Chest",
        )
        asm.add(
            create_tapered_armor_plate(
                f"MissilePodHull_{side}", 0.58, 0.54, 0.52, 0.48, 0.98,
                loc=pod_base, rot=(math.radians(-84.0), 0.0, math.radians(-4.0 * sx)), bevel_width=0.020,
            ),
            mat_navy,
            "Chest",
        )
        asm.add(
            create_chamfered_plate(
                f"MissilePodSidePlate_{side}", (0.07, 0.74, 0.34),
                loc=(1.36 * sx, -0.12, 4.62), rot=(0.0, 0.0, math.radians(-4.0 * sx)), bevel_width=0.010,
            ),
            mat_titanium,
            "Chest",
        )
        asm.add(
            create_chamfered_plate(
                f"MissilePodHazard_{side}", (0.08, 0.28, 0.10),
                loc=(1.37 * sx, -0.36, 4.74), bevel_width=0.008,
            ),
            mat_hazard,
            "Chest",
        )
        for r_i, dz_m in enumerate((-0.11, 0.11)):
            for c_i, dx_m in enumerate((-0.12, 0.12)):
                mx = pod_base.x + dx_m
                my = pod_base.y - 0.48
                mz = pod_base.z + dz_m
                asm.add(
                    create_hex_cylinder(
                        f"MissileTube_{side}_{r_i}_{c_i}",
                        (mx, my + 0.08, mz), (mx, my - 0.06, mz), 0.086, 0.086, segments=8,
                    ),
                    mat_gunmetal,
                    "Chest",
                )
                asm.add(
                    create_hex_cylinder(
                        f"MissileWarhead_{side}_{r_i}_{c_i}",
                        (mx, my - 0.02, mz), (mx, my - 0.13, mz), 0.064, 0.012, segments=8,
                    ),
                    mat_warhead,
                    "Chest",
                )

    # -------------------------------------------------------------------------
    # F. COMBAT-BENT ARMS, TWIN LONG-BARREL FOREARM RAILGUNS & 3-CLAWED HANDS
    # -------------------------------------------------------------------------
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        ua_top = Vector((1.32 * sx, -0.26, 3.84))
        ua_bot = Vector((1.42 * sx, -0.62, 3.12))
        ua_mid = 0.5 * (ua_top + ua_bot)
        ua_dir = (ua_bot - ua_top).normalized()
        ua_rot = Vector((0.0, 0.0, -1.0)).rotation_difference(ua_dir).to_euler("XYZ")
        asm.add(
            create_tapered_armor_plate(
                f"UpperArmArmor_{side}", 0.36, 0.44, 0.40, 0.46, 0.68,
                loc=ua_mid, rot=ua_rot, bevel_width=0.020,
            ),
            mat_titanium,
            f"UpperArm_{side}",
        )
        asm.add(
            cr.create_piston_assembly(
                f"ArmPiston_{side}",
                (1.18 * sx, -0.36, 3.76), (1.26 * sx, -0.64, 3.18),
                outer_r=0.048, inner_r=0.026, segments=8,
            ),
            mat_chrome,
            f"UpperArm_{side}",
        )
        asm.add(
            create_hex_cylinder(
                f"ElbowDrum_{side}",
                (1.24 * sx, -0.62, 3.12), (1.58 * sx, -0.62, 3.12), 0.18, 0.18, segments=10,
            ),
            mat_gunmetal,
            f"Forearm_{side}",
        )

        # Forward-angled tactical forearm gauntlet
        fa_top = Vector((1.42 * sx, -0.62, 3.12))
        fa_bot = Vector((1.26 * sx, -1.24, 2.86))
        fa_mid = 0.5 * (fa_top + fa_bot)
        fa_dir = (fa_bot - fa_top).normalized()
        fa_rot = Vector((0.0, 0.0, -1.0)).rotation_difference(fa_dir).to_euler("XYZ")
        asm.add(
            create_tapered_armor_plate(
                f"ForearmGauntlet_{side}", 0.34, 0.42, 0.38, 0.46, 0.66,
                loc=fa_mid, rot=fa_rot, bevel_width=0.020,
            ),
            mat_navy,
            f"Forearm_{side}",
        )
        asm.add(
            create_hex_cylinder(
                f"WristCuff_{side}",
                fa_bot - fa_dir * 0.06, fa_bot + fa_dir * 0.08, 0.20, 0.18, segments=10,
            ),
            mat_titanium,
            f"Forearm_{side}",
        )

        # TWIN LONG-BARREL FOREARM RAILGUNS (Kiryu Maser Arm Cannons!)
        rg_off = Vector((0.26 * sx, 0.02, 0.06))
        rg_base = fa_top + rg_off
        rg_tip = fa_bot + fa_dir * 0.66 + rg_off
        asm.add(
            create_tapered_armor_plate(
                f"RailgunReceiver_{side}", 0.20, 0.26, 0.30, 0.34, 0.74,
                loc=rg_base + fa_dir * 0.28, rot=fa_rot, bevel_width=0.014,
            ),
            mat_titanium,
            f"Forearm_{side}",
        )
        for b_idx, z_b in enumerate((-0.075, 0.075)):
            b_off = Vector((0.0, 0.0, z_b))
            asm.add(
                create_hex_cylinder(
                    f"RailgunBarrel_{side}_{b_idx}",
                    rg_base + fa_dir * 0.32 + b_off, rg_tip + b_off, 0.044, 0.032, segments=8,
                ),
                mat_chrome,
                f"Forearm_{side}",
            )
        # Glowing ice-blue electromagnetic accelerator channel running full barrel length
        asm.add(
            create_hex_cylinder(
                f"RailgunGlow_{side}",
                rg_base + fa_dir * 0.30, rg_tip - fa_dir * 0.04, 0.030, 0.024, segments=8,
            ),
            mat_cryo_core,
            f"Forearm_{side}",
        )

        # Articulated 3-clawed mechanical hand (`Hand_L/R`, `FingerCurl_L/R`)
        hand_p = Vector((1.26 * sx, -1.26, 2.84))
        asm.add(
            create_chamfered_plate(
                f"HandPalm_{side}", (0.28, 0.28, 0.20),
                loc=hand_p, rot=(0.25, 0.0, -0.22 * sx), bevel_width=0.016,
            ),
            mat_gunmetal,
            f"Hand_{side}",
        )
        for c_i, dx_c in enumerate((-0.10, 0.0, 0.10)):
            asm.add(
                create_mech_claw(
                    f"HandClaw_{side}_{c_i}",
                    length=0.30 if c_i == 1 else 0.26, width=0.068, height=0.076, droop=0.10,
                    loc=(hand_p.x + dx_c * sx, hand_p.y - 0.12, hand_p.z - 0.02),
                    rot=(0.24, 0.0, -0.18 * sx + dx_c * 0.5),
                ),
                mat_chrome,
                f"FingerCurl_{side}",
            )
        asm.add(
            create_mech_claw(
                f"HandThumb_{side}", length=0.22, width=0.066, height=0.070, droop=0.07,
                loc=(hand_p.x - 0.14 * sx, hand_p.y - 0.04, hand_p.z - 0.06),
                rot=(0.45, 0.0, 0.50 * sx),
            ),
            mat_chrome,
            f"Hand_{side}",
        )

    # -------------------------------------------------------------------------
    # G. ATHLETIC DIGITIGRADE-STYLE HYDRAULIC MECHA LEGS & 3-TOED STOMPER FEET
    # -------------------------------------------------------------------------
    for sx, side in ((1.0, "L"), (-1.0, "R")):
        hip_p = Vector((0.72 * sx, 0.16, 2.18))
        knee_p = Vector((0.80 * sx, -0.24, 1.24))
        ankle_p = Vector((0.80 * sx, 0.10, 0.26))

        asm.add(
            create_hex_cylinder(
                f"HipAxle_{side}", (0.42 * sx, 0.16, 2.18), (0.88 * sx, 0.16, 2.18), 0.24, 0.24, segments=10,
            ),
            mat_gunmetal,
            f"Thigh_{side}",
        )
        th_mid = 0.5 * (hip_p + knee_p)
        th_dir = (knee_p - hip_p).normalized()
        th_rot = Vector((0.0, 0.0, -1.0)).rotation_difference(th_dir).to_euler("XYZ")
        asm.add(
            create_tapered_armor_plate(
                f"ThighArmor_{side}", 0.58, 0.74, 0.70, 0.86, 1.04,
                loc=th_mid, rot=th_rot, bevel_width=0.028,
            ),
            mat_titanium,
            f"Thigh_{side}",
        )
        asm.add(
            create_tapered_armor_plate(
                f"ThighFairing_{side}", 0.16, 0.20, 0.54, 0.66, 0.76,
                loc=(th_mid.x + 0.34 * sx, th_mid.y + 0.04, th_mid.z + 0.04),
                rot=th_rot, bevel_width=0.016,
            ),
            mat_navy,
            f"Thigh_{side}",
        )
        asm.add(
            cr.create_piston_assembly(
                f"ThighRearPiston_{side}",
                (0.76 * sx, 0.50, 2.08), (0.80 * sx, 0.22, 1.28),
                outer_r=0.074, inner_r=0.042, segments=10,
            ),
            mat_chrome,
            f"Thigh_{side}",
        )

        # Prominent armored navy knee guard + hazard badge
        asm.add(
            create_hex_cylinder(
                f"KneeAxle_{side}", (0.50 * sx, -0.24, 1.24), (1.08 * sx, -0.24, 1.24), 0.22, 0.22, segments=10,
            ),
            mat_gunmetal,
            f"Shin_{side}",
        )
        asm.add(
            create_tapered_armor_plate(
                f"KneeGuard_{side}", 0.44, 0.36, 0.28, 0.24, 0.44,
                loc=(0.80 * sx, -0.56, 1.26), rot=(0.24, 0.0, 0.0), bevel_width=0.018,
            ),
            mat_navy,
            f"Shin_{side}",
        )
        asm.add(
            create_chamfered_plate(
                f"KneeHazard_{side}", (0.24, 0.08, 0.08),
                loc=(0.80 * sx, -0.68, 1.38), rot=(0.24, 0.0, 0.0), bevel_width=0.008,
            ),
            mat_hazard,
            f"Shin_{side}",
        )

        # Swept military shin greave + dual exposed rear chrome hydraulic pistons
        sh_mid = 0.5 * (knee_p + ankle_p)
        sh_dir = (ankle_p - knee_p).normalized()
        sh_rot = Vector((0.0, 0.0, -1.0)).rotation_difference(sh_dir).to_euler("XYZ")
        asm.add(
            create_tapered_armor_plate(
                f"ShinGreave_{side}", 0.60, 0.48, 0.66, 0.54, 1.00,
                loc=sh_mid, rot=sh_rot, bevel_width=0.024,
            ),
            mat_titanium,
            f"Shin_{side}",
        )
        for px_off in (-0.11, 0.11):
            asm.add(
                cr.create_piston_assembly(
                    f"CalfPiston_{side}_{'A' if px_off < 0 else 'B'}",
                    (0.80 * sx + px_off, 0.16, 1.22), (0.80 * sx + px_off, 0.38, 0.28),
                    outer_r=0.056, inner_r=0.032, segments=8,
                ),
                mat_chrome,
                f"Shin_{side}",
            )

        # Grounded Mechanical 3-Toed Raptor Foot (Bottom strictly at Z = 0.00!)
        asm.add(
            create_tapered_armor_plate(
                f"FootChassis_{side}", 0.64, 0.50, 0.72, 0.56, 0.28,
                loc=(0.80 * sx, 0.06, 0.14), bevel_width=0.018,
            ),
            mat_navy,
            f"Foot_{side}",
        )
        asm.add(
            create_tapered_armor_plate(
                f"HeelSpur_{side}", 0.32, 0.24, 0.42, 0.30, 0.20,
                loc=(0.80 * sx, 0.50, 0.10), bevel_width=0.014,
            ),
            mat_titanium,
            f"Foot_{side}",
        )
        for t_idx, (tx_off, ty_pos, t_yaw, t_len) in enumerate((
            (-0.22 * sx, -0.44, 0.22 * sx, 0.44),
            (0.0, -0.52, 0.0, 0.52),
            (0.22 * sx, -0.44, -0.22 * sx, 0.44),
        )):
            asm.add(
                create_tapered_armor_plate(
                    f"ToeArmor_{side}_{t_idx}", 0.19, 0.14, t_len, t_len * 0.78, 0.18,
                    loc=(0.80 * sx + tx_off, ty_pos, 0.09), rot=(0.0, 0.0, t_yaw), bevel_width=0.014,
                ),
                mat_titanium,
                f"Toe_{side}",
            )
            asm.add(
                create_mech_claw(
                    f"ToeClaw_{side}_{t_idx}", length=0.22, width=0.11, height=0.12, droop=0.05,
                    loc=(0.80 * sx + tx_off * 1.15, ty_pos - t_len * 0.44, 0.09), rot=(0.0, 0.0, t_yaw),
                ),
                mat_chrome,
                f"Toe_{side}",
            )

    # -------------------------------------------------------------------------
    # H. GRACEFUL S-CURVED 6-SEGMENT ARMORED TAIL + DORSAL FINS + TRI-DRILL TIP
    # -------------------------------------------------------------------------
    tail_pts = [Vector(lm[f"tail{i}"]) for i in range(1, 7)] + [Vector(lm["tail_tip"])]
    tail_radii = [0.46, 0.38, 0.32, 0.26, 0.21, 0.16, 0.08]
    for i in range(6):
        p0, p1 = tail_pts[i], tail_pts[i + 1]
        r0, r1 = tail_radii[i], tail_radii[i + 1]
        bn = f"Tail_0{i + 1}"
        mid = 0.5 * (p0 + p1)
        seg_v = p1 - p0
        seg_len = seg_v.length
        eul = Vector((0.0, 0.0, 1.0)).rotation_difference(seg_v.normalized()).to_euler("XYZ")

        asm.add(
            create_hex_cylinder(f"TailCore_{i}", p0, p1, r0 * 0.72, r1 * 0.72, segments=8),
            mat_gunmetal,
            bn,
        )
        for sub in (0, 1):
            t0 = 0.06 + sub * 0.48
            t1 = t0 + 0.40
            smid = p0.lerp(p1, 0.5 * (t0 + t1))
            ra = r0 * (1.0 - t0) + r1 * t0
            rb = r0 * (1.0 - t1) + r1 * t1
            sleeve_mat = mat_titanium if (i + sub) % 2 == 0 else mat_navy
            asm.add(
                create_tapered_armor_plate(
                    f"TailSleeve_{i}_{sub}",
                    ra * 1.85, rb * 1.85, ra * 2.05, rb * 2.05, seg_len * 0.42,
                    loc=smid, rot=eul, bevel_width=0.015 * (1.0 - i * 0.1),
                ),
                sleeve_mat,
                bn,
            )
        fin_h = 0.34 * (1.0 - i * 0.12)
        fin_l = 0.26 * (1.0 - i * 0.09)
        asm.add(
            make_mech_fin(
                f"TailDorsalFin_{i}", fin_l, fin_h, 0.065,
                loc=(0.0, mid.y, mid.z + r0 * 0.85), rot=(math.radians(-42.0), 0.0, 0.0),
            ),
            mat_titanium,
            bn,
        )

    # Cybernetic Tri-Blade Drill Stinger Tip (`Tail_06`)
    t_end = tail_pts[-1]
    t_dir = (tail_pts[-1] - tail_pts[-2]).normalized()
    t_q = Vector((0.0, 0.0, 1.0)).rotation_difference(t_dir).to_euler("XYZ")
    asm.add(
        create_hex_cylinder("TailDrillCone", t_end - t_dir * 0.08, t_end + t_dir * 0.46, 0.13, 0.015, segments=8),
        mat_chrome,
        "Tail_06",
    )
    for k in range(3):
        ang = k * (2.0 * math.pi / 3.0)
        asm.add(
            create_chamfered_plate(
                f"TailTipBlade_{k}", (0.04, 0.22, 0.32),
                loc=t_end + t_dir * 0.16 + Vector((math.cos(ang) * 0.09, 0.0, math.sin(ang) * 0.09)),
                rot=(t_q.x, t_q.y, ang), bevel_width=0.006,
            ),
            mat_navy,
            "Tail_06",
        )

    # -------------------------------------------------------------------------
    # I. JOIN, TRIANGULATE CLEANLY (ZERO DECIMATE!), GROUND, UV & CYCLES BAKE
    # -------------------------------------------------------------------------
    mech_obj = cr.join_objects(asm.parts, "AegisMech_Mesh")

    # Guarantee 100% pure triangles so MikkTSpace tangents export cleanly with zero warnings
    tri_mod = mech_obj.modifiers.new("CleanTri", "TRIANGULATE")
    tri_mod.quad_method = "BEAUTY"
    tri_mod.ngon_method = "BEAUTY"
    cr.apply_all_modifiers(mech_obj)

    bpy.context.view_layer.update()
    zs = [(mech_obj.matrix_world @ Vector(c)).z for c in mech_obj.bound_box]
    cur_zmin, cur_zmax = min(zs), max(zs)
    cur_h = cur_zmax - cur_zmin
    scale_f = TARGET_HEIGHT / max(cur_h, 1e-4)
    dz_shift = -cur_zmin * scale_f

    final_h, bmin, bmax = cr.ground_and_center_objects([mech_obj], target_height=TARGET_HEIGHT, center_xy=False)
    tris = cr.get_mesh_tri_count(mech_obj)
    print(f"[aegis_mech] Grounded mesh: H={final_h:.3f}u, Z=[{bmin.z:.4f}, {bmax.z:.4f}], exact tris={tris}")

    for k, v in list(lm.items()):
        if k == "root":
            lm[k] = (0.0, 0.0, 0.0)
        else:
            lm[k] = (v[0] * scale_f, v[1] * scale_f, max(0.0, v[2] * scale_f + dz_shift))

    # Only decimate if genuinely over budget (hard-surface stays razor sharp!)
    if tris > 16000:
        tris = cr.decimate_to_target(mech_obj, 15400)
        print(f"[aegis_mech] Decimated mesh to {tris} tris.")

    cr.smart_uv_unwrap(mech_obj, angle_limit_deg=55.0, island_margin=0.006)
    cr.bake_pbr_to_single_material(
        low_obj=mech_obj,
        high_obj=None,
        name_prefix="AegisMech",
        tex_size=1024,
        emissive_size=512,
        samples=18,
        has_emissive=True,
        emissive_strength=2.8,
        margin=10,
    )

    arm_obj, sockets = cr.build_kaiju_armature(
        "AegisMech",
        lm,
        include_tail=True,
        include_wings=False,
        tri_headed=False,
        king_joe_units=False,
    )
    cr.attach_armature_modifier(mech_obj, arm_obj)

    clips = cr.generate_combat_animations(
        arm_obj,
        weight_scale=1.08,
        stride_scale=0.92,
        tail_amp=0.88,
        king_joe_split=False,
        has_wings=False,
        tri_headed=False,
        stance_pitch=2.0,
    )
    print(f"[aegis_mech] Generated {len(clips)} canonical 30 FPS NLA clips.")

    stats = cr.export_titan_glb(OUT_GLB, arm_obj, [mech_obj], sockets=sockets, image_format="WEBP")
    cr.render_qa_sheet(
        OUT_GLB,
        OUT_QA,
        title="AEGIS-MECH MK.II",
        panel_res=(720, 480),
        samples=20,
    )
    return stats


if __name__ == "__main__":
    build_aegis_mech()
