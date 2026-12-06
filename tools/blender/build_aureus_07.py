"""
KAIJU: TITAN MELEE — Flagship Super-Robot Builder: AUREUS-07 "Solar Colossus" (天金巨神·奥瑞斯)
v2 Studio-Grade Precision Polish:
  - Exact vector-oriented Left Forearm Battle Gauntlet & Right Forearm Pedanium Alloy Cannon
    (zero misaligned rails or floating muzzle discs!)
  - Glass-smooth untouched hard-surface lathed armor topology (~15k tris without decimate artifacts!)
  - Richer warm brushed Pedan champagne-gold alloy + gleaming silver titanium + gunmetal joints
  - 100% rigid mechanical bone weights + 4 modular separation sub-roots (`KJ_Unit1`..`KJ_Unit4`)

Run headless:
  D:\\Blender\\blender.exe --background --factory-startup --python tools/blender/build_aureus_07.py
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

OUT_GLB = os.path.join(PROJECT_ROOT, "public", "assets", "models", "titans", "aureus_07.glb")
OUT_QA = os.path.join(PROJECT_ROOT, "tools", "blender", "qa", "aureus_07_qa.png")
BRAIN_QA = r"C:\Users\rocke\.gemini\antigravity\brain\a7bc9442-2527-4609-b0dc-ec992d6fbc5d\aureus_07_qa.png"


def _rot_from_z_to_dir(p0: Sequence[float], p1: Sequence[float]) -> Tuple[float, float, float]:
    """Exact Euler rotation orienting local +Z from p0 toward p1."""
    d = Vector(p1) - Vector(p0)
    if d.length < 1e-5:
        return (0.0, 0.0, 0.0)
    return tuple(Vector((0.0, 0.0, 1.0)).rotation_difference(d.normalized()).to_euler("XYZ"))


def _rot_from_neg_y_to_dir(p0: Sequence[float], p1: Sequence[float]) -> Tuple[float, float, float]:
    """Exact Euler rotation orienting local -Y (box forward) from p0 toward p1."""
    d = Vector(p1) - Vector(p0)
    if d.length < 1e-5:
        return (0.0, 0.0, 0.0)
    return tuple(Vector((0.0, -1.0, 0.0)).rotation_difference(d.normalized()).to_euler("XYZ"))


class MechaAssembler:
    def __init__(self, mats: Dict[str, bpy.types.Material]):
        self.mats = mats
        self.armor_parts: List[bpy.types.Object] = []
        self.optic_parts: List[bpy.types.Object] = []

    def add_armor(
        self,
        obj: bpy.types.Object,
        bone: str,
        mat_key: str,
        bevel: float = 0.0,
        apply_hs: bool = False,
    ) -> bpy.types.Object:
        if apply_hs:
            cr.apply_hardsurface_finish(obj, bevel_width=bevel, bevel_segments=2, angle_deg=34.0)
        cr.assign_material(obj, self.mats[mat_key])
        cr.assign_rigid_part_bone(obj, bone)
        self.armor_parts.append(obj)
        return obj

    def add_optic(self, obj: bpy.types.Object, bone: str, mat_key: str) -> bpy.types.Object:
        cr.set_smooth_shading(obj, True)
        cr.assign_material(obj, self.mats[mat_key])
        cr.assign_rigid_part_bone(obj, bone)
        self.optic_parts.append(obj)
        return obj


# =============================================================================
# UNIT 1: HEAD SAUCER, CRESTED HELMET, VISOR NODES, TWIN ANTENNAE & NECK BELLOWS
# =============================================================================


def build_unit1_head_saucer(asm: MechaAssembler) -> None:
    neck_bellows = cr.create_accordion_bellows(
        "U1_NeckBellows", z0=4.22, z1=4.68, r_outer=0.38, r_inner=0.30, ribs=4, segments=22, scale_x=1.06, scale_y=0.96
    )
    asm.add_armor(neck_bellows, "Neck_01", "gunmetal")

    collar = cr.create_lathed_armor(
        "U1_DockCollar",
        [(0.44, 4.18), (0.56, 4.22), (0.58, 4.30), (0.52, 4.34), (0.40, 4.34)],
        segments=24, scale_x=1.10, scale_y=0.96,
    )
    asm.add_armor(collar, "KJ_Unit1", "gold")

    collar_glow = cr.create_lathed_armor(
        "U1_DockGlow",
        [(0.555, 4.245), (0.585, 4.255), (0.585, 4.280), (0.555, 4.290)],
        segments=24, scale_x=1.10, scale_y=0.96, cap_bottom=False, cap_top=False,
    )
    asm.add_optic(collar_glow, "KJ_Unit1", "emit_cyan")

    # Iconic Domed Hemispherical Golden Helmet
    helmet_profile = [
        (0.32, 4.66), (0.46, 4.72), (0.54, 4.84), (0.56, 4.98),
        (0.55, 5.14), (0.58, 5.18), (0.53, 5.26), (0.45, 5.42),
        (0.32, 5.56), (0.16, 5.65), (0.02, 5.68),
    ]
    helmet = cr.create_lathed_armor(
        "U1_HelmetDome", helmet_profile, segments=24, scale_x=1.02, scale_y=1.08, flute_count=12, flute_depth=0.008
    )
    asm.add_armor(helmet, "Head", "gold")

    visor_bezel = cr.create_chamfered_box("U1_VisorBezel", (0.76, 0.34, 0.22), loc=(0.0, -0.45, 4.99), bevel_width=0.025, segments=2)
    asm.add_armor(visor_bezel, "Head", "gunmetal")

    visor_nodes = [
        (0.00,  -0.615, 4.99, 0.12, 0.05, 0.11, "emit_amber"),
        (0.16,  -0.595, 4.99, 0.09, 0.05, 0.095, "emit_ruby"),
        (-0.16, -0.595, 4.99, 0.09, 0.05, 0.095, "emit_ruby"),
        (0.29,  -0.555, 4.99, 0.08, 0.05, 0.085, "emit_cyan"),
        (-0.29, -0.555, 4.99, 0.08, 0.05, 0.085, "emit_cyan"),
    ]
    for vi, (vx, vy, vz, sx, sy, sz, em_key) in enumerate(visor_nodes):
        node = cr.create_chamfered_box(f"U1_VisorNode_{vi}", (sx, sy, sz), loc=(vx, vy, vz), bevel_width=0.015, segments=1)
        asm.add_optic(node, "Head", em_key)

    chin = cr.create_chamfered_box("U1_ChinGuard", (0.48, 0.28, 0.16), loc=(0.0, -0.44, 4.78), rot=(0.14, 0.0, 0.0), bevel_width=0.024)
    asm.add_armor(chin, "Head", "silver")

    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        ear = cr.create_lathed_armor(
            f"U1_EarPod_{sname}",
            [(0.18, 0.0), (0.19, 0.08), (0.14, 0.16), (0.09, 0.20)],
            segments=18, loc=(0.51 * sgn, -0.02, 5.02), rot=(0.0, sgn * math.pi * 0.5, 0.0),
        )
        asm.add_armor(ear, "Head", "silver")

    # Sweeping Forehead Brow Arch + Twin Vertical Crescent Antennae
    arch_secs = []
    for i in range(9):
        t = (i / 8.0) * 2.0 - 1.0
        ang = t * 1.15
        ax = math.sin(ang) * 0.54
        ay = -0.34 - math.cos(ang) * 0.28
        az = 5.14 + (1.0 - t * t) * 0.24
        thick = 0.065 * (1.0 - 0.25 * abs(t))
        arch_secs.append(((ax, ay, az), thick, thick * 1.45, (0.0, math.pi * 0.5, -ang)))
    brow_arch = cr.create_lofted_tube("U1_BrowArch", arch_secs, ring_verts=8, smooth=False)
    asm.add_armor(brow_arch, "Head", "gold", bevel=0.008, apply_hs=True)

    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        horn_secs = [
            ((0.36 * sgn, -0.20, 5.20), 0.075, 0.13, (0.0, -0.15 * sgn, 0.0)),
            ((0.44 * sgn, -0.18, 5.44), 0.062, 0.15, (0.0, -0.08 * sgn, 0.0)),
            ((0.47 * sgn, -0.14, 5.72), 0.048, 0.13, (0.0,  0.04 * sgn, 0.0)),
            ((0.43 * sgn, -0.10, 5.96), 0.032, 0.09, (0.0,  0.14 * sgn, 0.0)),
            ((0.36 * sgn, -0.07, 6.12), 0.014, 0.04, (0.0,  0.20 * sgn, 0.0)),
        ]
        horn = cr.create_lofted_tube(f"U1_CrownAntenna_{sname}", horn_secs, ring_verts=8, smooth=False)
        asm.add_armor(horn, "Head", "gold", bevel=0.006, apply_hs=True)

        tip_orb = cr.create_chamfered_box(f"U1_HornBeacon_{sname}", (0.045, 0.08, 0.14), loc=(0.40 * sgn, -0.22, 5.56), bevel_width=0.012)
        asm.add_optic(tip_orb, "Head", "emit_cyan")

    brow_emitter = cr.create_lathed_armor(
        "U1_ForeheadEmitter", [(0.09, 0.0), (0.11, 0.04), (0.075, 0.08)],
        segments=16, loc=(0.0, -0.57, 5.26), rot=(math.pi * 0.5, 0.0, 0.0),
    )
    asm.add_optic(brow_emitter, "Head", "emit_amber")

    crown_fin = cr.create_chamfered_box("U1_CrownFin", (0.08, 0.36, 0.22), loc=(0.0, 0.0, 5.72), bevel_width=0.018)
    asm.add_armor(crown_fin, "Head", "silver")


# =============================================================================
# UNIT 2: BARREL CHEST, SOLAR REACTOR MATRIX, PAULDRONS, PISTON ARMS & CANNON
# =============================================================================


def build_unit2_chest_and_arms(asm: MechaAssembler) -> None:
    chest_profile = [
        (0.68, 2.74), (0.84, 2.86), (0.96, 3.12), (1.06, 3.48),
        (1.08, 3.82), (1.00, 4.08), (0.82, 4.20), (0.56, 4.22),
    ]
    chest_hull = cr.create_lathed_armor(
        "U2_BarrelChest", chest_profile, segments=26, scale_x=1.08, scale_y=0.76, flute_count=16, flute_depth=0.018
    )
    asm.add_armor(chest_hull, "Chest", "gold")

    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        pec = cr.create_chamfered_box(
            f"U2_PecPlate_{sname}", (0.68, 0.32, 0.72),
            loc=(0.54 * sgn, -0.68, 3.68), rot=(0.10, -0.06 * sgn, -0.22 * sgn), bevel_width=0.038, segments=2,
        )
        asm.add_armor(pec, "Chest", "gold")

    for bi, (bz, br) in enumerate([(3.05, 0.99), (4.02, 1.03)]):
        band = cr.create_lathed_armor(
            f"U2_ChestBand_{bi}",
            [(br, bz - 0.045), (br + 0.04, bz - 0.025), (br + 0.04, bz + 0.025), (br, bz + 0.045)],
            segments=26, scale_x=1.08, scale_y=0.77, cap_bottom=False, cap_top=False,
        )
        asm.add_armor(band, "Chest", "silver")
        rivs = cr.create_rivet_ring(f"U2_ChestRivets_{bi}", (0.0, 0.0, bz), (br + 0.045) * 1.08, (br + 0.045) * 0.77, count=14, rivet_r=0.026)
        asm.add_armor(rivs, "Chest", "gunmetal")

    # Recessed Chest Solar Reactor + Twin Core Discs + 3x3 Multicolor Diode Matrix
    reactor_frame = cr.create_chamfered_box("U2_ReactorFrame", (0.98, 0.24, 0.62), loc=(0.0, -0.78, 3.58), bevel_width=0.032, segments=2)
    asm.add_armor(reactor_frame, "Chest", "gunmetal")

    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        bezel = cr.create_lathed_armor(
            f"U2_SolarBezel_{sname}", [(0.19, 0.0), (0.21, 0.05), (0.16, 0.09)],
            segments=18, loc=(0.32 * sgn, -0.84, 3.58), rot=(math.pi * 0.5, 0.0, 0.0),
        )
        asm.add_armor(bezel, "Chest", "silver")
        core = cr.create_lathed_armor(
            f"U2_SolarCore_{sname}", [(0.145, 0.0), (0.145, 0.06), (0.11, 0.09)],
            segments=18, loc=(0.32 * sgn, -0.86, 3.58), rot=(math.pi * 0.5, 0.0, 0.0),
        )
        asm.add_optic(core, "Chest", "emit_cyan")

    diode_palette = [
        "emit_amber", "emit_cyan", "emit_amber",
        "emit_ruby",  "emit_amber", "emit_ruby",
        "emit_cyan",  "emit_ruby", "emit_cyan",
    ]
    for r in range(3):
        for c in range(3):
            dx = (c - 1) * 0.115
            dz = 3.58 + (1 - r) * 0.13
            d_box = cr.create_chamfered_box(f"U2_Diode_{r}_{c}", (0.082, 0.07, 0.088), loc=(dx, -0.895, dz), bevel_width=0.015, segments=1)
            asm.add_optic(d_box, "Chest", diode_palette[r * 3 + c])

    ab_vent = cr.create_chamfered_box("U2_AbVent", (0.72, 0.24, 0.34), loc=(0.0, -0.70, 3.04), bevel_width=0.025)
    asm.add_armor(ab_vent, "Chest", "gunmetal")
    for gi in range(3):
        slat = cr.create_chamfered_box(f"U2_AbSlat_{gi}", (0.58, 0.08, 0.045), loc=(0.0, -0.81, 2.94 + gi * 0.095), bevel_width=0.008)
        asm.add_armor(slat, "Chest", "gold")

    # Twin Dorsal Spacecraft Thruster Backpack
    pack_core = cr.create_chamfered_box("U2_JetpackCore", (1.26, 0.56, 1.06), loc=(0.0, 0.78, 3.60), bevel_width=0.045, segments=2)
    asm.add_armor(pack_core, "Chest", "gold")
    pack_spine = cr.create_chamfered_box("U2_JetpackSpine", (0.36, 0.26, 0.92), loc=(0.0, 1.04, 3.64), bevel_width=0.03)
    asm.add_armor(pack_spine, "Chest", "gunmetal")

    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        fin = cr.create_chamfered_box(
            f"U2_BackFin_{sname}", (0.12, 0.42, 0.62), loc=(0.56 * sgn, 0.94, 4.18), rot=(-0.28, -0.18 * sgn, 0.0), bevel_width=0.02
        )
        asm.add_armor(fin, "Chest", "silver")
        bell = cr.create_lathed_armor(
            f"U2_ThrusterBell_{sname}", [(0.26, 0.0), (0.22, 0.16), (0.16, 0.36), (0.20, 0.44)],
            segments=18, loc=(0.42 * sgn, 0.98, 2.94), rot=(-0.24, 0.0, 0.0),
        )
        asm.add_armor(bell, "Chest", "gunmetal")
        nozzle_glow = cr.create_lathed_armor(
            f"U2_ThrusterGlow_{sname}", [(0.18, 0.02), (0.15, 0.12)],
            segments=14, loc=(0.42 * sgn, 0.98, 2.94), rot=(-0.24, 0.0, 0.0),
        )
        asm.add_optic(nozzle_glow, "Chest", "emit_cyan")

    # HEAVY PAULDRONS, BALL GIMBALS, PISTON ARMS, PERFECTLY ALIGNED GAUNTLET (L) & PEDANIUM CANNON (R)!
    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.34, location=(1.26 * sgn, -0.04, 3.84))
        gimbal = bpy.context.active_object
        gimbal.name = f"U2_ShoulderGimbal_{sname}"
        asm.add_armor(gimbal, f"Shoulder_{sname}", "gunmetal")

        pauldron = cr.create_lathed_armor(
            f"U2_Pauldron_{sname}",
            [(0.48, 0.0), (0.52, 0.12), (0.50, 0.34), (0.44, 0.56), (0.32, 0.68), (0.14, 0.72)],
            segments=22, scale_x=0.92, scale_y=1.08, loc=(1.46 * sgn, -0.04, 3.56), rot=(0.0, 0.22 * sgn, 0.0),
        )
        asm.add_armor(pauldron, f"Shoulder_{sname}", "gold")

        p_rib = cr.create_chamfered_box(
            f"U2_PauldronRib_{sname}", (0.12, 0.66, 0.42), loc=(1.86 * sgn, -0.04, 3.92), rot=(0.0, 0.24 * sgn, 0.0), bevel_width=0.02
        )
        asm.add_armor(p_rib, f"Shoulder_{sname}", "silver")
        p_light = cr.create_chamfered_box(f"U2_PauldronGlow_{sname}", (0.05, 0.36, 0.08), loc=(1.92 * sgn, -0.04, 3.96), bevel_width=0.01)
        asm.add_optic(p_light, f"Shoulder_{sname}", "emit_amber")

        # Upper Arm cleanly spanning from shoulder gimbal to elbow!
        sh_pt = Vector((1.50 * sgn, -0.04, 3.64))
        el_pt = Vector((1.58 * sgn, -0.14, 2.74))
        ua_len = (el_pt - sh_pt).length
        uarm = cr.create_lathed_armor(
            f"U2_UpperArm_{sname}",
            [(0.25, 0.0), (0.28, ua_len * 0.14), (0.26, ua_len * 0.55), (0.29, ua_len * 0.80), (0.24, ua_len)],
            segments=20, loc=sh_pt, rot=_rot_from_z_to_dir(sh_pt, el_pt), flute_count=10, flute_depth=0.010,
        )
        asm.add_armor(uarm, f"UpperArm_{sname}", "silver")

        piston_u = cr.create_piston_assembly(
            f"U2_ArmPiston_{sname}",
            (1.78 * sgn, 0.06, 3.55), (1.80 * sgn, -0.08, 2.80), outer_r=0.055, inner_r=0.032, segments=14
        )
        asm.add_armor(piston_u, f"UpperArm_{sname}", "gunmetal")

        # Ball + corrugated mechanical elbow joint centered strictly at el_pt
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.25, location=el_pt)
        elbow_ball = bpy.context.active_object
        elbow_ball.name = f"U2_ElbowBall_{sname}"
        asm.add_armor(elbow_ball, f"Forearm_{sname}", "gunmetal")

        if sname == "L":
            # LEFT FOREARM: Exact vector alignment from el_pt -> wrist_pt -> hand_pt!
            wr_pt = Vector((1.50, -0.96, 2.40))
            fa_dir = (wr_pt - el_pt).normalized()
            fa_len = (wr_pt - el_pt).length
            fa_rot_z = _rot_from_z_to_dir(el_pt, wr_pt)
            fa_rot_y = _rot_from_neg_y_to_dir(el_pt, wr_pt)

            forearm = cr.create_lathed_armor(
                "U2_Forearm_L",
                [(0.24, 0.0), (0.31, fa_len * 0.16), (0.34, fa_len * 0.50), (0.30, fa_len * 0.86), (0.25, fa_len)],
                segments=22, loc=el_pt, rot=fa_rot_z,
            )
            asm.add_armor(forearm, "Forearm_L", "gold")

            wrist_cuff = cr.create_lathed_armor(
                "U2_WristCuff_L", [(0.26, -0.04), (0.29, 0.02), (0.26, 0.10)],
                segments=20, loc=wr_pt - fa_dir * 0.06, rot=fa_rot_z,
            )
            asm.add_armor(wrist_cuff, "Forearm_L", "silver")

            # Heavy Articulated Battle Gauntlet Fist seamlessly anchored at wr_pt!
            palm_c = wr_pt + fa_dir * 0.18
            palm = cr.create_chamfered_box("U2_Palm_L", (0.34, 0.34, 0.30), loc=palm_c, rot=fa_rot_y, bevel_width=0.036)
            asm.add_armor(palm, "Hand_L", "gold")
            knuckle = cr.create_chamfered_box("U2_Knuckle_L", (0.36, 0.12, 0.24), loc=palm_c + fa_dir * 0.16, rot=fa_rot_y, bevel_width=0.022)
            asm.add_armor(knuckle, "Hand_L", "silver")
            for fi in range(3):
                f_loc = palm_c + fa_dir * 0.18 + Vector(((fi - 1) * 0.105, 0.0, -0.15))
                fg = cr.create_chamfered_box(f"U2_Finger_L_{fi}", (0.088, 0.18, 0.20), loc=f_loc, rot=(-0.45, 0.0, 0.0), bevel_width=0.016)
                asm.add_armor(fg, "Hand_L", "gunmetal")
            thumb = cr.create_chamfered_box("U2_Thumb_L", (0.14, 0.22, 0.12), loc=palm_c + Vector((-0.18, -0.04, -0.06)), rot=(0.0, 0.25, -0.45), bevel_width=0.018)
            asm.add_armor(thumb, "Hand_L", "gunmetal")
        else:
            # RIGHT FOREARM: EXACTLY ALIGNED PEDANIUM ALLOY CANNON (King Joe Custom Homage!)
            muz_pt = Vector((-1.52, -1.38, 2.38))
            cn_dir = (muz_pt - el_pt).normalized()
            cn_len = (muz_pt - el_pt).length
            cn_rot_z = _rot_from_z_to_dir(el_pt, muz_pt)
            cn_rot_y = _rot_from_neg_y_to_dir(el_pt, muz_pt)

            cannon_body = cr.create_lathed_armor(
                "U2_AlloyCannonBody_R",
                [
                    (0.25, 0.0),
                    (0.35, cn_len * 0.12),
                    (0.38, cn_len * 0.42),
                    (0.35, cn_len * 0.72),
                    (0.28, cn_len * 0.84),
                    (0.32, cn_len * 0.94),   # flared accelerator muzzle crown!
                    (0.24, cn_len * 1.00),
                ],
                segments=22, loc=el_pt, rot=cn_rot_z, flute_count=8, flute_depth=0.014,
            )
            asm.add_armor(cannon_body, "Forearm_R", "gold")

            # Twin heavy armored rail cowls hugging left & right sides of cannon along EXACT cn_dir!
            rail_mid = el_pt + cn_dir * (cn_len * 0.56)
            for rx_off, rtag in ((0.28, "In"), (-0.28, "Out")):
                rail = cr.create_chamfered_box(
                    f"U2_CannonRail_{rtag}", (0.12, cn_len * 0.76, 0.18),
                    loc=rail_mid + Vector((rx_off, 0.0, 0.0)), rot=cn_rot_y, bevel_width=0.018,
                )
                asm.add_armor(rail, "Forearm_R", "gunmetal")

            # Top cooling fin spine & 3 glowing cyan plasma accelerator rings wrapping the cannon barrel!
            top_fin = cr.create_chamfered_box(
                "U2_CannonTopFin", (0.10, cn_len * 0.68, 0.14),
                loc=el_pt + cn_dir * (cn_len * 0.48) + Vector((0.0, 0.0, 0.34)), rot=cn_rot_y, bevel_width=0.016,
            )
            asm.add_armor(top_fin, "Forearm_R", "silver")

            for ci, frac in enumerate((0.46, 0.64, 0.80)):
                ring_p = el_pt + cn_dir * (cn_len * frac)
                coil_ring = cr.create_lathed_armor(
                    f"U2_CannonCoil_{ci}",
                    [(0.35, -0.03), (0.39, -0.015), (0.39, 0.015), (0.35, 0.03)],
                    segments=20, loc=ring_p, rot=cn_rot_z, cap_bottom=False, cap_top=False,
                )
                asm.add_optic(coil_ring, "Forearm_R", "emit_cyan")

            # Glowing golden-amber plasma core seated EXACTLY inside the cannon muzzle!
            muzzle_core = cr.create_lathed_armor(
                "U2_CannonMuzzleCore",
                [(0.18, -0.08), (0.18, 0.02), (0.12, 0.06)],
                segments=18, loc=muz_pt, rot=cn_rot_z,
            )
            asm.add_optic(muzzle_core, "Hand_R", "emit_amber")


# =============================================================================
# UNIT 3: WAIST BELLOWS, PELVIS SKIRT & HEAVY ARMOURED PISTON THIGHS
# =============================================================================


def build_unit3_pelvis_and_thighs(asm: MechaAssembler) -> None:
    waist_bellows = cr.create_accordion_bellows(
        "U3_WaistBellows", z0=2.36, z1=2.78, r_outer=0.68, r_inner=0.56, ribs=4, segments=24, scale_x=1.08, scale_y=0.80
    )
    asm.add_armor(waist_bellows, "KJ_Unit3", "gunmetal")

    dock_ring = cr.create_lathed_armor(
        "U3_DockRingGlow", [(0.69, 2.71), (0.72, 2.725), (0.72, 2.755), (0.69, 2.77)],
        segments=24, scale_x=1.08, scale_y=0.80, cap_bottom=False, cap_top=False,
    )
    asm.add_optic(dock_ring, "KJ_Unit3", "emit_cyan")

    pelvis_hull = cr.create_lathed_armor(
        "U3_PelvisHull", [(0.66, 1.98), (0.86, 2.12), (0.88, 2.32), (0.74, 2.42)],
        segments=24, scale_x=1.14, scale_y=0.78,
    )
    asm.add_armor(pelvis_hull, "KJ_Unit3", "gold")

    codpiece = cr.create_chamfered_box("U3_Codpiece", (0.50, 0.42, 0.56), loc=(0.0, -0.54, 2.14), rot=(0.12, 0.0, 0.0), bevel_width=0.04)
    asm.add_armor(codpiece, "KJ_Unit3", "gold")
    cod_inset = cr.create_chamfered_box("U3_CodInset", (0.28, 0.14, 0.34), loc=(0.0, -0.73, 2.16), bevel_width=0.02)
    asm.add_armor(cod_inset, "KJ_Unit3", "silver")

    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        hip_pod = cr.create_chamfered_box(
            f"U3_HipPod_{sname}", (0.34, 0.72, 0.46), loc=(1.04 * sgn, 0.0, 2.18), rot=(0.0, 0.14 * sgn, 0.0), bevel_width=0.035
        )
        asm.add_armor(hip_pod, "KJ_Unit3", "gold")
        hip_glow = cr.create_chamfered_box(f"U3_HipPodGlow_{sname}", (0.14, 0.12, 0.24), loc=(1.08 * sgn, 0.36, 2.14), bevel_width=0.015)
        asm.add_optic(hip_glow, "KJ_Unit3", "emit_cyan")

        hip_joint = cr.create_lathed_armor(
            f"U3_HipJoint_{sname}", [(0.32, 0.0), (0.34, 0.22), (0.32, 0.34)],
            segments=18, loc=(0.78 * sgn, 0.0, 1.88),
        )
        asm.add_armor(hip_joint, f"Thigh_{sname}", "gunmetal")

        thigh = cr.create_lathed_armor(
            f"U3_Thigh_{sname}",
            [(0.34, 1.24), (0.40, 1.38), (0.44, 1.66), (0.43, 1.94), (0.36, 2.04)],
            segments=22, scale_x=0.96, scale_y=1.08, loc=(0.80 * sgn, 0.0, 0.0), flute_count=10, flute_depth=0.014,
        )
        asm.add_armor(thigh, f"Thigh_{sname}", "silver")

        t_cuff = cr.create_chamfered_box(f"U3_ThighArmor_{sname}", (0.28, 0.56, 0.54), loc=(1.14 * sgn, -0.02, 1.68), bevel_width=0.032)
        asm.add_armor(t_cuff, f"Thigh_{sname}", "gold")
        t_piston = cr.create_piston_assembly(
            f"U3_ThighPiston_{sname}", (0.98 * sgn, 0.34, 1.98), (0.98 * sgn, 0.32, 1.24), outer_r=0.065, inner_r=0.038, segments=14
        )
        asm.add_armor(t_piston, f"Thigh_{sname}", "gunmetal")

        knee_drum = cr.create_lathed_armor(
            f"U3_KneeDrum_{sname}", [(0.28, -0.34), (0.31, -0.26), (0.31, 0.26), (0.28, 0.34)],
            segments=18, loc=(0.80 * sgn, -0.02, 1.24), rot=(0.0, math.pi * 0.5, 0.0),
        )
        asm.add_armor(knee_drum, f"Thigh_{sname}", "gunmetal")


# =============================================================================
# UNIT 4: FLARED ARMORED GREAVES, KNEE SHIELDS & WEIGHTED THRUSTER BOOTS
# =============================================================================


def build_unit4_shins_and_boots(asm: MechaAssembler) -> None:
    for sgn, sname in ((1.0, "L"), (-1.0, "R")):
        u4_dock = cr.create_lathed_armor(
            f"U4_DockGlow_{sname}", [(0.37, 1.15), (0.40, 1.165), (0.40, 1.195), (0.37, 1.21)],
            segments=20, loc=(0.80 * sgn, 0.0, 0.0), cap_bottom=False, cap_top=False,
        )
        asm.add_optic(u4_dock, f"Shin_{sname}", "emit_cyan")

        greave = cr.create_lathed_armor(
            f"U4_Greave_{sname}",
            [(0.46, 0.24), (0.50, 0.36), (0.47, 0.62), (0.42, 0.90), (0.39, 1.14), (0.34, 1.20)],
            segments=22, scale_x=0.94, scale_y=1.12, loc=(0.80 * sgn, 0.02, 0.0), flute_count=10, flute_depth=0.012,
        )
        asm.add_armor(greave, f"Shin_{sname}", "gold")

        knee_shield = cr.create_chamfered_box(
            f"U4_KneeShield_{sname}", (0.46, 0.24, 0.42), loc=(0.80 * sgn, -0.38, 1.22), rot=(0.14, 0.0, 0.0), bevel_width=0.036
        )
        asm.add_armor(knee_shield, f"Shin_{sname}", "gold")
        shin_crest = cr.create_chamfered_box(
            f"U4_ShinCrest_{sname}", (0.18, 0.22, 0.68), loc=(0.80 * sgn, -0.44, 0.70), rot=(-0.08, 0.0, 0.0), bevel_width=0.024
        )
        asm.add_armor(shin_crest, f"Shin_{sname}", "silver")

        ankle_fin = cr.create_chamfered_box(
            f"U4_AnkleFin_{sname}", (0.18, 0.50, 0.36), loc=(1.20 * sgn, 0.04, 0.42), rot=(0.0, -0.15 * sgn, 0.0), bevel_width=0.024
        )
        asm.add_armor(ankle_fin, f"Shin_{sname}", "silver")
        ankle_rivs = cr.create_rivet_ring(f"U4_AnkleRivs_{sname}", (0.80 * sgn, 0.02, 0.34), 0.48, 0.56, count=10, rivet_r=0.022)
        asm.add_armor(ankle_rivs, f"Shin_{sname}", "gunmetal")

        sole = cr.create_chamfered_box(f"U4_FootSole_{sname}", (0.76, 1.18, 0.20), loc=(0.80 * sgn, -0.10, 0.10), bevel_width=0.032, segments=2)
        asm.add_armor(sole, f"Foot_{sname}", "gunmetal")
        toe_cap = cr.create_chamfered_box(
            f"U4_ToeArmor_{sname}", (0.68, 0.58, 0.24), loc=(0.80 * sgn, -0.42, 0.20), rot=(-0.18, 0.0, 0.0), bevel_width=0.038
        )
        asm.add_armor(toe_cap, f"Foot_{sname}", "gold")
        heel_thruster = cr.create_chamfered_box(
            f"U4_HeelThruster_{sname}", (0.52, 0.30, 0.24), loc=(0.80 * sgn, 0.44, 0.22), rot=(0.24, 0.0, 0.0), bevel_width=0.026
        )
        asm.add_armor(heel_thruster, f"Foot_{sname}", "silver")
        heel_glow = cr.create_chamfered_box(f"U4_HeelGlow_{sname}", (0.36, 0.08, 0.12), loc=(0.80 * sgn, 0.58, 0.20), bevel_width=0.012)
        asm.add_optic(heel_glow, f"Foot_{sname}", "emit_cyan")


# =============================================================================
# MASTER PIPELINE
# =============================================================================


def build_aureus_07() -> None:
    cr.reset_scene()
    print("=== Building Flagship Titan #2: AUREUS-07 (v2 Studio Precision Polish) ===")

    mats = {
        "gold": cr.make_brushed_metal_material(
            "Mat_AureusGold",
            base_color=(0.90, 0.68, 0.24),       # Richer warm brushed Pedan champagne-gold!
            dark_seam_color=(0.30, 0.20, 0.06),
            edge_color=(1.00, 0.90, 0.58),
            metallic=0.94,
            roughness_range=(0.16, 0.31),
            brush_scale=(2.5, 34.0, 2.5),
            bump_strength=0.12,
            ao_dist=0.30,
        ),
        "silver": cr.make_brushed_metal_material(
            "Mat_AureusSilver",
            base_color=(0.72, 0.76, 0.82),
            dark_seam_color=(0.22, 0.25, 0.30),
            edge_color=(0.95, 0.97, 1.00),
            metallic=0.92,
            roughness_range=(0.19, 0.34),
            brush_scale=(3.0, 28.0, 3.0),
            bump_strength=0.11,
            ao_dist=0.28,
        ),
        "gunmetal": cr.make_brushed_metal_material(
            "Mat_AureusGunmetal",
            base_color=(0.18, 0.21, 0.26),
            dark_seam_color=(0.05, 0.06, 0.08),
            edge_color=(0.44, 0.49, 0.57),
            metallic=0.86,
            roughness_range=(0.30, 0.46),
            brush_scale=(4.0, 24.0, 4.0),
            bump_strength=0.14,
            ao_dist=0.28,
        ),
        "emit_cyan":  cr.make_emissive_optic_material("Mat_OpticCyan",  (0.06, 0.88, 1.00), strength=4.2),
        "emit_amber": cr.make_emissive_optic_material("Mat_OpticAmber", (1.00, 0.64, 0.06), strength=4.5),
        "emit_ruby":  cr.make_emissive_optic_material("Mat_OpticRuby",  (1.00, 0.14, 0.16), strength=4.2),
    }

    asm = MechaAssembler(mats)
    build_unit1_head_saucer(asm)
    build_unit2_chest_and_arms(asm)
    build_unit3_pelvis_and_thighs(asm)
    build_unit4_shins_and_boots(asm)

    armor_mesh = cr.join_objects(asm.armor_parts, "Aureus07_Armor")
    optics_mesh = cr.join_objects(asm.optic_parts, "Aureus07_Optics")

    armor_tris = cr.get_mesh_tri_count(armor_mesh)
    optics_tris = cr.get_mesh_tri_count(optics_mesh)
    print(f"[build_aureus_07] Untouched clean hard-surface topology: Armor={armor_tris} tris, Optics={optics_tris} tris, Total={armor_tris + optics_tris} tris")

    # Ground strictly to Z = 0.0 & normalize exact 5.80u (58m) height
    final_h, bmin, bmax = cr.ground_and_center_objects([armor_mesh, optics_mesh], target_height=5.80, center_xy=False)
    print(f"[build_aureus_07] Grounded & scaled: H={final_h:.3f}u, Z=[{bmin.z:.3f}, {bmax.z:.3f}]")

    # Smart UV Unwrap & Bake 2 Studio PBR Atlases on RTX 3080 CUDA
    cr.smart_uv_unwrap(armor_mesh, angle_limit_deg=54.0, island_margin=0.008)
    cr.bake_pbr_to_single_material(
        armor_mesh,
        high_obj=None,
        name_prefix="Aureus07_Armor",
        tex_size=1024,
        emissive_size=256,
        samples=24,
        has_emissive=False,
    )

    cr.smart_uv_unwrap(optics_mesh, angle_limit_deg=54.0, island_margin=0.010)
    cr.bake_pbr_to_single_material(
        optics_mesh,
        high_obj=None,
        name_prefix="Aureus07_Optics",
        tex_size=512,
        emissive_size=512,
        samples=16,
        has_emissive=True,
        emissive_strength=3.2,
    )

    titan_mesh = cr.join_objects([armor_mesh, optics_mesh], "Aureus07_Mesh")
    print(f"[build_aureus_07] Final unified mesh: {cr.get_mesh_tri_count(titan_mesh)} tris (2 PBR materials)")

    # Fit KAIJU_RIG_V1 + KJ_Unit1..4 Armature
    s = final_h / 6.12
    lm = cr.default_biped_landmarks(height=final_h)
    lm.update({
        "hips":       (0.0,  0.00, 2.24 * s),
        "spine1":     (0.0,  0.00, 2.66 * s),
        "spine2":     (0.0,  0.00, 3.12 * s),
        "chest":      (0.0,  0.00, 3.68 * s),
        "neck1":      (0.0,  0.00, 4.26 * s),
        "neck2":      (0.0,  0.00, 4.56 * s),
        "head":       (0.0,  0.00, 4.98 * s),
        "snout_tip":  (0.0, -0.64 * s, 5.00 * s),
        "jaw_pivot":  (0.0, -0.25 * s, 4.78 * s),
        "jaw_tip":    (0.0, -0.58 * s, 4.76 * s),
        "shoulder_l": (1.26 * s, -0.04 * s, 3.84 * s),
        "upperarm_l": (1.50 * s, -0.04 * s, 3.64 * s),
        "forearm_l":  (1.58 * s, -0.14 * s, 2.74 * s),
        "hand_l":     (1.50 * s, -1.04 * s, 2.38 * s),
        "finger_l":   (1.50 * s, -1.26 * s, 2.28 * s),
        "thigh_l":    (0.80 * s,  0.00, 1.98 * s),
        "shin_l":     (0.80 * s,  0.00, 1.24 * s),
        "foot_l":     (0.80 * s,  0.00, 0.24 * s),
        "toe_l":      (0.80 * s, -0.56 * s, 0.10 * s),
        "beam_origin": (0.0, -0.62 * s, 5.24 * s),
        "grab_anchor": (0.0, -1.45 * s, 3.10 * s),
        "hit_center":  (0.0,  0.00, 3.20 * s),
        "dorsal_glow": (0.0,  0.96 * s, 3.40 * s),
    })

    arm_obj, sockets = cr.build_kaiju_armature("Aureus07", lm, include_tail=False, king_joe_units=True)
    cr.attach_armature_modifier(titan_mesh, arm_obj)

    clips = cr.generate_combat_animations(
        arm_obj,
        weight_scale=1.25,
        stride_scale=0.88,
        tail_amp=0.0,
        king_joe_split=True,
        stance_pitch=0.0,
    )
    print(f"[build_aureus_07] Generated {len(clips)} NLA clips (with KJ_Unit1..4 Separation Barrage!).")

    stats = cr.export_titan_glb(OUT_GLB, arm_obj, [titan_mesh], sockets, image_format="WEBP")
    cr.render_qa_sheet(
        OUT_GLB,
        OUT_QA,
        title="AUREUS-07 (SOLAR COLOSSUS)",
        panel_res=(720, 480),
        samples=24,
        extra_copy_path=BRAIN_QA,
    )
    print("=== AUREUS-07 v2 BUILD COMPLETE ===", stats)


if __name__ == "__main__":
    build_aureus_07()
