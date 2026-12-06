"""
KAIJU: TITAN MELEE — Shared Blender 5.2.2 LTS Modeling, Baking, Rigging,
Animation & Visual QA Pipeline (`tools/blender/common_rig.py`).

Coordinate & Scale Contract:
  - 1.0 world unit = 10.0 lore meters (hero Titans: 4.8u - 7.0u tall)
  - Blender modeling space: +Z Up, -Y Forward, +X Character Left (_L), -X Right (_R)
  - glTF 2.0 exported space (export_yup=True): +Y Up, +Z Forward, +X Character Left
  - Ground plane at Z = 0.0 (lowest foot vertex rests at Z = 0.0 -> glTF Y = 0.0)

Blender 5.2.2 LTS Compatibility Notes:
  - Actions use Slotted Actions (layers -> strips -> channelbags -> fcurves).
  - NLA strips bind `strip.action_slot` explicitly so glTF exports all clips.
  - `Material.use_nodes` is always True (do not assign to avoid 6.0 deprecation).
  - Cycles Bake uses Emission-routing for BaseColor / Roughness / Metallic so
    high-metallic surfaces (King Joe gold, Mecha steel) bake cleanly instead of black.
  - Uses RTX 3080 CUDA GPU automatically for Cycles baking & 4-view QA renders.
"""

from __future__ import annotations

import json
import math
import os
import struct
import tempfile
from typing import Callable, Dict, Iterable, List, Optional, Sequence, Tuple

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

# =============================================================================
# 1. SCENE RESET, GPU SETUP & GENERAL MESH HELPERS
# =============================================================================

CANONICAL_ANIMATION_CLIPS: List[str] = [
    "Idle",
    "Walk",
    "Run",
    "AttackLight1",
    "AttackLight2",
    "AttackHeavy",
    "TailSwipe",
    "Jump",
    "AirKick",
    "GrabStart",
    "GrabHold",
    "Throw",
    "Block",
    "HitReact",
    "Knockdown",
    "BeamCharge",
    "BeamFire",
    "RageUltimate",
    "Roar",
    "Victory",
    "Defeat",
]


def reset_scene() -> None:
    """Completely reset the Blender scene and purge orphan datablocks."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.render.fps_base = 1.0
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")


def enable_cycles_gpu(
    scene: Optional[bpy.types.Scene] = None,
    samples: int = 24,
    use_denoising: bool = True,
) -> str:
    """Configure Cycles on NVIDIA CUDA (RTX 3080) with graceful CPU fallback."""
    scene = scene or bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = use_denoising

    device_used = "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for compute_type in ("CUDA", "OPTIX", "HIP", "ONEAPI"):
            try:
                prefs.compute_device_type = compute_type
                prefs.get_devices()
                gpu_devs = [d for d in prefs.devices if d.type == compute_type]
                if gpu_devs:
                    for d in prefs.devices:
                        d.use = d.type == compute_type
                    scene.cycles.device = "GPU"
                    device_used = f"{compute_type}:{gpu_devs[0].name}"
                    break
            except Exception:
                continue
        if device_used == "CPU":
            scene.cycles.device = "CPU"
    except Exception:
        scene.cycles.device = "CPU"

    return device_used


def ensure_object_mode() -> None:
    if bpy.context.active_object and bpy.context.active_object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")


def select_only(objs: Iterable[bpy.types.Object], active: Optional[bpy.types.Object] = None) -> None:
    ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")
    obj_list = [o for o in objs if o is not None]
    for o in obj_list:
        o.select_set(True)
    if active is not None:
        bpy.context.view_layer.objects.active = active
    elif obj_list:
        bpy.context.view_layer.objects.active = obj_list[0]


def set_smooth_shading(obj: bpy.types.Object, smooth: bool = True) -> None:
    """Blender 5.2 safe smooth/flat polygon shading."""
    if obj.type != "MESH" or not obj.data.polygons:
        return
    n = len(obj.data.polygons)
    obj.data.polygons.foreach_set("use_smooth", [smooth] * n)
    obj.data.update()


def apply_all_transforms(obj: bpy.types.Object) -> None:
    select_only([obj], active=obj)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def apply_all_modifiers(obj: bpy.types.Object) -> None:
    select_only([obj], active=obj)
    for mod in list(obj.modifiers):
        if mod.type == "ARMATURE":
            continue
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as exc:
            print(f"[common_rig] Warning: failed to apply modifier {mod.name} on {obj.name}: {exc}")


def join_objects(objs: Sequence[bpy.types.Object], name: str) -> bpy.types.Object:
    valid = [o for o in objs if o is not None and o.type == "MESH"]
    if not valid:
        raise ValueError(f"join_objects({name}): no mesh objects provided")
    if len(valid) == 1:
        valid[0].name = name
        return valid[0]
    select_only(valid, active=valid[0])
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    return joined


def ground_and_center_objects(
    objs: Sequence[bpy.types.Object],
    target_height: Optional[float] = None,
    center_xy: bool = False,
) -> Tuple[float, Vector, Vector]:
    """
    Shift objects so lowest world Z == 0.0 (and optionally scale uniformly to target_height).
    Returns (final_height, bbox_min, bbox_max).
    """
    ensure_object_mode()
    bpy.context.view_layer.update()

    def _bounds(olist):
        xs, ys, zs = [], [], []
        for o in olist:
            if o.type != "MESH":
                continue
            for corner in o.bound_box:
                wc = o.matrix_world @ Vector(corner)
                xs.append(wc.x)
                ys.append(wc.y)
                zs.append(wc.z)
        return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))

    bmin, bmax = _bounds(objs)
    cur_h = max(bmax.z - bmin.z, 1e-4)

    if target_height is not None and abs(cur_h - target_height) > 1e-3:
        s = target_height / cur_h
        for o in objs:
            o.scale = (o.scale.x * s, o.scale.y * s, o.scale.z * s)
            o.location = (o.location.x * s, o.location.y * s, o.location.z * s)
            apply_all_transforms(o)
        bpy.context.view_layer.update()
        bmin, bmax = _bounds(objs)

    dx = -0.5 * (bmin.x + bmax.x) if center_xy else 0.0
    dy = -0.5 * (bmin.y + bmax.y) if center_xy else 0.0
    dz = -bmin.z
    for o in objs:
        o.location.x += dx
        o.location.y += dy
        o.location.z += dz
        apply_all_transforms(o)

    bpy.context.view_layer.update()
    bmin, bmax = _bounds(objs)
    return (bmax.z - bmin.z), bmin, bmax


def get_mesh_tri_count(obj: bpy.types.Object) -> int:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    mesh = eval_obj.to_mesh()
    mesh.calc_loop_triangles()
    tris = len(mesh.loop_triangles)
    eval_obj.to_mesh_clear()
    return tris


def add_material_slot(obj: bpy.types.Object, mat: bpy.types.Material) -> int:
    if mat.name in obj.data.materials:
        return list(obj.data.materials).index(mat)
    obj.data.materials.append(mat)
    return len(obj.data.materials) - 1


def assign_material(obj: bpy.types.Object, mat: bpy.types.Material) -> None:
    obj.data.materials.clear()
    obj.data.materials.append(mat)


# =============================================================================
# 2. ORGANIC SCULPTING TOOLKIT (METABALLS + VOXEL REMESH + LOFTING + DISPLACE)
# =============================================================================


class MetaballSculptor:
    """
    Fluent organic muscle-mass builder using Blender Metaballs -> Mesh + Voxel Remesh.
    Eliminates primitive seams and builds continuous, sculptural kaiju anatomy.
    """

    def __init__(self, name: str, resolution: float = 0.08, threshold: float = 0.6):
        self.name = name
        self.mb_data = bpy.data.metaballs.new(name + "_MB")
        self.mb_data.resolution = resolution
        self.mb_data.render_resolution = resolution
        self.mb_data.threshold = threshold
        self.mb_obj = bpy.data.objects.new(name + "_MB", self.mb_data)
        bpy.context.collection.objects.link(self.mb_obj)

    def add_ball(
        self,
        co: Sequence[float],
        radius: float,
        stiffness: float = 2.0,
        negative: bool = False,
    ) -> bpy.types.MetaElement:
        el = self.mb_data.elements.new(type="BALL")
        el.co = tuple(co)
        el.radius = radius
        el.stiffness = stiffness
        el.use_negative = negative
        return el

    def add_ellipsoid(
        self,
        co: Sequence[float],
        size_xyz: Sequence[float],
        rot_euler: Sequence[float] = (0.0, 0.0, 0.0),
        stiffness: float = 2.0,
        negative: bool = False,
    ) -> bpy.types.MetaElement:
        el = self.mb_data.elements.new(type="ELLIPSOID")
        el.co = tuple(co)
        el.radius = 1.0
        el.size_x = size_xyz[0]
        el.size_y = size_xyz[1]
        el.size_z = size_xyz[2]
        el.rotation = Euler(rot_euler, "XYZ").to_quaternion()
        el.stiffness = stiffness
        el.use_negative = negative
        return el

    def add_capsule(
        self,
        p0: Sequence[float],
        p1: Sequence[float],
        radius: float,
        stiffness: float = 2.0,
        negative: bool = False,
    ) -> bpy.types.MetaElement:
        v0 = Vector(p0)
        v1 = Vector(p1)
        mid = 0.5 * (v0 + v1)
        diff = v1 - v0
        length = diff.length
        el = self.mb_data.elements.new(type="CAPSULE")
        el.co = mid
        el.radius = radius
        el.size_x = max(0.5 * length, 0.01)
        if length > 1e-5:
            q = Vector((1.0, 0.0, 0.0)).rotation_difference(diff.normalized())
            el.rotation = q
        el.stiffness = stiffness
        el.use_negative = negative
        return el

    def add_mirrored_ellipsoid(
        self,
        co: Sequence[float],
        size_xyz: Sequence[float],
        rot_euler: Sequence[float] = (0.0, 0.0, 0.0),
        stiffness: float = 2.0,
        negative: bool = False,
    ) -> None:
        self.add_ellipsoid(co, size_xyz, rot_euler, stiffness, negative)
        if abs(co[0]) > 1e-4:
            self.add_ellipsoid(
                (-co[0], co[1], co[2]),
                size_xyz,
                (rot_euler[0], -rot_euler[1], -rot_euler[2]),
                stiffness,
                negative,
            )

    def add_mirrored_capsule(
        self,
        p0: Sequence[float],
        p1: Sequence[float],
        radius: float,
        stiffness: float = 2.0,
        negative: bool = False,
    ) -> None:
        self.add_capsule(p0, p1, radius, stiffness, negative)
        self.add_capsule(
            (-p0[0], p0[1], p0[2]),
            (-p1[0], p1[1], p1[2]),
            radius,
            stiffness,
            negative,
        )

    def add_limb_chain(
        self,
        points_radii: Sequence[Tuple[Sequence[float], float]],
        samples_per_seg: int = 3,
        stiffness: float = 2.0,
        scale_xy: Tuple[float, float] = (1.0, 1.0),
        mirror_x: bool = False,
    ) -> None:
        """Interpolate overlapping tapered ellipsoids along a 3D spline chain."""
        pts = [(Vector(p), r) for p, r in points_radii]
        for i in range(len(pts) - 1):
            p0, r0 = pts[i]
            p1, r1 = pts[i + 1]
            tang = (p1 - p0)
            q = Vector((0.0, 0.0, 1.0)).rotation_difference(tang.normalized()) if tang.length > 1e-5 else Quaternion()
            steps = max(1, samples_per_seg)
            for s in range(steps + (1 if i == len(pts) - 2 else 0)):
                t = s / steps
                pos = p0.lerp(p1, t)
                rad = r0 * (1.0 - t) + r1 * t
                seg_len = max(tang.length / steps * 0.72, rad * 0.7)
                sz = (rad * scale_xy[0], rad * scale_xy[1], max(rad, seg_len))
                el = self.mb_data.elements.new(type="ELLIPSOID")
                el.co = pos
                el.radius = 1.0
                el.size_x, el.size_y, el.size_z = sz
                el.rotation = q
                el.stiffness = stiffness
                if mirror_x and abs(pos.x) > 1e-4:
                    el2 = self.mb_data.elements.new(type="ELLIPSOID")
                    el2.co = (-pos.x, pos.y, pos.z)
                    el2.radius = 1.0
                    el2.size_x, el2.size_y, el2.size_z = sz
                    eul = q.to_euler("XYZ")
                    el2.rotation = Euler((eul.x, -eul.y, -eul.z), "XYZ").to_quaternion()
                    el2.stiffness = stiffness

    def to_mesh(
        self,
        voxel_size: float = 0.05,
        smooth_iters: int = 6,
        smooth_factor: float = 0.5,
    ) -> bpy.types.Object:
        """Convert metaball volume into a clean voxel-remeshed, smoothed mesh."""
        bpy.context.view_layer.update()
        select_only([self.mb_obj], active=self.mb_obj)
        bpy.ops.object.convert(target="MESH")
        obj = bpy.context.active_object
        obj.name = self.name

        if voxel_size > 0.0:
            rem = obj.modifiers.new("VoxelRemesh", "REMESH")
            rem.mode = "VOXEL"
            rem.voxel_size = voxel_size
            rem.adaptivity = 0.0
            rem.use_smooth_shade = True

        if smooth_iters > 0:
            sm = obj.modifiers.new("SculptSmooth", "SMOOTH")
            sm.factor = smooth_factor
            sm.iterations = smooth_iters

        apply_all_modifiers(obj)
        set_smooth_shading(obj, True)
        return obj


def create_lofted_tube(
    name: str,
    sections: Sequence[Tuple[Sequence[float], float, float, Sequence[float]]],
    ring_verts: int = 16,
    cap_start: bool = True,
    cap_end: bool = True,
    profile_fn: Optional[Callable[[float, float, int], Tuple[float, float]]] = None,
    smooth: bool = True,
) -> bpy.types.Object:
    """
    Create an organic or armored lofted mesh along 3D cross-sections.
    Each section is (center_xyz, rx, ry, rot_euler_xyz).
    Optional `profile_fn(angle_rad, t_along, ring_idx)` returns (rx_mult, ry_mult).
    """
    bm = bmesh.new()
    rings: List[List[bmesh.types.BMVert]] = []
    n_sec = len(sections)

    for idx, (center, rx, ry, rot_euler) in enumerate(sections):
        t = idx / max(1, n_sec - 1)
        c = Vector(center)
        rot_m = Euler(rot_euler, "XYZ").to_matrix()
        ring = []
        for k in range(ring_verts):
            ang = 2.0 * math.pi * k / ring_verts
            mx, my = (1.0, 1.0)
            if profile_fn is not None:
                mx, my = profile_fn(ang, t, idx)
            local = Vector((math.cos(ang) * rx * mx, math.sin(ang) * ry * my, 0.0))
            world = c + (rot_m @ local)
            ring.append(bm.verts.new(world))
        rings.append(ring)

    bm.verts.ensure_lookup_table()
    for i in range(n_sec - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(ring_verts):
            kn = (k + 1) % ring_verts
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))

    if cap_start and rings:
        c0 = Vector(sections[0][0])
        vc = bm.verts.new(c0)
        for k in range(ring_verts):
            kn = (k + 1) % ring_verts
            bm.faces.new((rings[0][kn], rings[0][k], vc))

    if cap_end and rings:
        c1 = Vector(sections[-1][0])
        vc = bm.verts.new(c1)
        for k in range(ring_verts):
            kn = (k + 1) % ring_verts
            bm.faces.new((rings[-1][k], rings[-1][kn], vc))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth_shading(obj, smooth)
    return obj


def create_jagged_dorsal_plate(
    name: str,
    height: float = 0.72,
    length: float = 0.44,
    thickness: float = 0.14,
    lobes: int = 5,
    curve_back: float = 0.24,
    lean_x: float = 0.0,
) -> bpy.types.Object:
    """
    Build a sculptural, multi-lobe crystalline maple-leaf kaiju dorsal spine
    (thick root embedded in spine, faceted flanks, sharp serrated lobes).
    Oriented with root at Z=0, pointing upward along +Z, curved toward +Y (rear).
    """
    bm = bmesh.new()

    # Build silhouette points in the YZ plane (Y: front=- to back=+, Z: root=0 to tip=height)
    # Leading edge (front, -Y) rises with small notches; trailing edge (+Y) has deep jagged maple lobes
    profile_yz: List[Tuple[float, float]] = [
        (-length * 0.48, -height * 0.10),  # front root embedded inside back
        (-length * 0.42, height * 0.18),
        (-length * 0.28, height * 0.44),
        (-length * 0.34, height * 0.56),   # front lower spur
        (-length * 0.15, height * 0.72),
        (-length * 0.04 + curve_back * 0.65, height * 1.00),  # primary jagged peak
    ]

    # Trailing jagged lobes descending toward rear root
    n_trail = max(2, lobes - 2)
    for i in range(n_trail):
        frac = (i + 1) / (n_trail + 0.5)
        # Valley
        vy = length * (0.04 + frac * 0.38) + curve_back * (1.0 - frac * 0.6) * 0.5
        vz = height * (0.86 - frac * 0.58)
        profile_yz.append((vy, vz))
        # Jagged lobe tip jutting backward-upward
        ly = vy + length * (0.24 - frac * 0.06)
        lz = vz + height * (0.14 - frac * 0.03)
        profile_yz.append((ly, lz))

    profile_yz.append((length * 0.52, height * 0.12))
    profile_yz.append((length * 0.46, -height * 0.10))  # rear root

    # Create central ridge spine (x = lean_x * z/h) and thicker left/right bevel loops
    n = len(profile_yz)
    left_ridge: List[bmesh.types.BMVert] = []
    right_ridge: List[bmesh.types.BMVert] = []
    edge_verts: List[bmesh.types.BMVert] = []

    center_y = 0.06 * length + 0.2 * curve_back
    center_z = 0.30 * height
    center_l = bm.verts.new((thickness * 0.62 + lean_x * 0.3, center_y, center_z))
    center_r = bm.verts.new((-thickness * 0.62 + lean_x * 0.3, center_y, center_z))

    for y, z in profile_yz:
        zf = max(0.0, min(1.0, z / max(height, 1e-4)))
        x_off = lean_x * zf
        # Sharp crystal edge at tips, thicker at root
        edge_t = thickness * (0.26 * (1.0 - zf) + 0.03)
        mid_t = thickness * (0.58 * (1.0 - 0.65 * zf) + 0.12)

        ev = bm.verts.new((x_off, y, z))
        # Inset shoulder vertices halfway to center for crisp faceted crystal flanks
        iy = y * 0.66 + center_y * 0.34
        iz = z * 0.66 + center_z * 0.34
        lv = bm.verts.new((x_off + mid_t, iy, iz))
        rv = bm.verts.new((x_off - mid_t, iy, iz))
        edge_verts.append(ev)
        left_ridge.append(lv)
        right_ridge.append(rv)

    for i in range(n):
        j = (i + 1) % n
        # Outer faceted crystal bevels
        bm.faces.new((edge_verts[i], edge_verts[j], left_ridge[j], left_ridge[i]))
        bm.faces.new((edge_verts[j], edge_verts[i], right_ridge[i], right_ridge[j]))
        # Inner flank fans to spine boss
        bm.faces.new((left_ridge[i], left_ridge[j], center_l))
        bm.faces.new((right_ridge[j], right_ridge[i], center_r))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth_shading(obj, False)  # crisp faceted crystal normals!

    # Subtle micro-bevel for specular edge catch on crystal facets
    bev = obj.modifiers.new("CrystalBevel", "BEVEL")
    bev.width = max(thickness * 0.06, 0.004)
    bev.segments = 1
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(38.0)
    apply_all_modifiers(obj)
    return obj


def create_curved_fang(
    name: str,
    length: float = 0.14,
    base_radius: float = 0.028,
    curve_y: float = 0.025,
    point_down: bool = True,
) -> bpy.types.Object:
    """Sculpted curved conical fang (slightly backward-curved)."""
    sgn = -1.0 if point_down else 1.0
    secs = []
    for i in range(5):
        t = i / 4.0
        r = base_radius * ((1.0 - t) ** 1.15 + 0.03)
        y = curve_y * (t * t)
        z = sgn * length * t
        secs.append(((0.0, y, z), r, r * 1.15, (0.0, 0.0, 0.0)))
    return create_lofted_tube(name, secs, ring_verts=8, cap_start=True, cap_end=True, smooth=True)


def create_curved_claw(
    name: str,
    length: float = 0.30,
    base_radius: float = 0.065,
    droop: float = 0.12,
) -> bpy.types.Object:
    """Curved tapered reptilian claw extending forward along -Y and curving down -Z."""
    secs = []
    for i in range(6):
        t = i / 5.0
        r = base_radius * ((1.0 - t) ** 1.2 + 0.04)
        y = -length * t
        z = -droop * (t ** 1.8)
        pitch = math.atan2(-droop * 1.8 * (max(t, 0.05) ** 0.8), -length)
        secs.append(((0.0, y, z), r * 0.72, r * 1.15, (pitch + math.pi * 0.5, 0.0, 0.0)))
    return create_lofted_tube(name, secs, ring_verts=10, cap_start=True, cap_end=True, smooth=True)


def apply_organic_displacement(
    obj: bpy.types.Object,
    subsurf_levels: int = 2,
    voronoi_scale: float = 0.15,
    voronoi_strength: float = 0.030,
    fold_scale: float = 0.42,
    fold_strength: float = 0.036,
    grain_scale: float = 0.07,
    grain_strength: float = 0.012,
) -> None:
    """
    Create genuine sculpted high-poly surface detail (reptilian Voronoi scales,
    deep muscle folds, and rocky hide grain) ready for Cycles high-to-low baking.
    """
    if subsurf_levels > 0:
        sub = obj.modifiers.new("SculptSubsurf", "SUBSURF")
        sub.levels = subsurf_levels
        sub.render_levels = subsurf_levels

    # Layer 1: Deep anatomical skin folds / osteoderm creases
    if fold_strength > 0.0:
        tex_f = bpy.data.textures.new(obj.name + "_Folds", type="DISTORTED_NOISE")
        tex_f.noise_scale = fold_scale
        tex_f.distortion = 1.4
        mod_f = obj.modifiers.new("DispFolds", "DISPLACE")
        mod_f.texture = tex_f
        mod_f.texture_coords = "OBJECT"
        mod_f.strength = fold_strength
        mod_f.mid_level = 0.5

    # Layer 2: Craggy Voronoi reptilian armored scale plates
    if voronoi_strength > 0.0:
        tex_v = bpy.data.textures.new(obj.name + "_Scales", type="VORONOI")
        tex_v.noise_scale = voronoi_scale
        tex_v.distance_metric = "DISTANCE_SQUARED"
        tex_v.weight_1 = -1.0
        tex_v.weight_2 = 1.0
        mod_v = obj.modifiers.new("DispScales", "DISPLACE")
        mod_v.texture = tex_v
        mod_v.texture_coords = "OBJECT"
        mod_v.strength = voronoi_strength
        mod_v.mid_level = 0.35

    # Layer 3: High-frequency volcanic hide micro-grain
    if grain_strength > 0.0:
        tex_g = bpy.data.textures.new(obj.name + "_Grain", type="MUSGRAVE")
        tex_g.noise_scale = grain_scale
        mod_g = obj.modifiers.new("DispGrain", "DISPLACE")
        mod_g.texture = tex_g
        mod_g.texture_coords = "OBJECT"
        mod_g.strength = grain_strength
        mod_g.mid_level = 0.5

    apply_all_modifiers(obj)
    set_smooth_shading(obj, True)


def decimate_to_target(
    obj: bpy.types.Object,
    target_tris: int,
    protect_vgroup: Optional[str] = None,
    protect_factor: float = 0.35,
) -> int:
    """Reduce mesh cleanly to target triangle budget while keeping silhouette crisp."""
    cur_tris = get_mesh_tri_count(obj)
    if cur_tris <= target_tris:
        return cur_tris
    ratio = max(0.02, min(0.99, target_tris / float(cur_tris)))
    dec = obj.modifiers.new("MobileDecimate", "DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = ratio
    dec.use_collapse_triangulate = False
    if protect_vgroup and protect_vgroup in obj.vertex_groups:
        dec.vertex_group = protect_vgroup
        dec.vertex_group_factor = protect_factor
        dec.invert_vertex_group = True
    apply_all_modifiers(obj)
    set_smooth_shading(obj, True)
    return get_mesh_tri_count(obj)


# =============================================================================
# 3. HARD-SURFACE MECHA TOOLKIT (KING JOE / AEGIS-MECH / CYBORGS)
# =============================================================================


def create_lathed_armor(
    name: str,
    profile_rz: Sequence[Tuple[float, float]],
    segments: int = 32,
    scale_x: float = 1.0,
    scale_y: float = 1.0,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    cap_bottom: bool = True,
    cap_top: bool = True,
    flute_count: int = 0,
    flute_depth: float = 0.0,
) -> bpy.types.Object:
    """
    Revolve an arbitrary (radius, z) profile around Z with optional elliptical
    aspect ratio and vertical machined armor flutes/ribs.
    """
    bm = bmesh.new()
    rings: List[List[bmesh.types.BMVert]] = []
    for r, z in profile_rz:
        ring = []
        for k in range(segments):
            ang = 2.0 * math.pi * k / segments
            r_eff = r
            if flute_count > 0 and flute_depth != 0.0:
                r_eff = r + flute_depth * math.cos(ang * flute_count)
            x = math.cos(ang) * r_eff * scale_x
            y = math.sin(ang) * r_eff * scale_y
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segments):
            kn = (k + 1) % segments
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))

    if cap_bottom and rings and profile_rz[0][0] > 1e-4:
        vc = bm.verts.new((0.0, 0.0, profile_rz[0][1]))
        for k in range(segments):
            kn = (k + 1) % segments
            bm.faces.new((rings[0][kn], rings[0][k], vc))

    if cap_top and rings and profile_rz[-1][0] > 1e-4:
        vc = bm.verts.new((0.0, 0.0, profile_rz[-1][1]))
        for k in range(segments):
            kn = (k + 1) % segments
            bm.faces.new((rings[-1][k], rings[-1][kn], vc))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    apply_all_transforms(obj)
    set_smooth_shading(obj, True)
    return obj


def create_accordion_bellows(
    name: str,
    z0: float,
    z1: float,
    r_outer: float,
    r_inner: float,
    ribs: int = 5,
    segments: int = 28,
    scale_x: float = 1.0,
    scale_y: float = 1.0,
    loc: Sequence[float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    """Machined corrugated titanium accordion bellows for neck/waist/limb joints."""
    profile: List[Tuple[float, float]] = []
    dz = (z1 - z0) / float(ribs)
    for i in range(ribs):
        za = z0 + i * dz
        profile.append((r_inner, za + dz * 0.05))
        profile.append((r_outer, za + dz * 0.38))
        profile.append((r_outer, za + dz * 0.62))
        profile.append((r_inner, za + dz * 0.95))
    return create_lathed_armor(
        name,
        profile,
        segments=segments,
        scale_x=scale_x,
        scale_y=scale_y,
        loc=loc,
        cap_bottom=True,
        cap_top=True,
    )


def create_chamfered_box(
    name: str,
    size_xyz: Sequence[float],
    loc: Sequence[float] = (0.0, 0.0, 0.0),
    rot: Sequence[float] = (0.0, 0.0, 0.0),
    bevel_width: float = 0.025,
    segments: int = 2,
) -> bpy.types.Object:
    """Beveled machined armor block (never a sharp raw primitive cube)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size_xyz), verts=bm.verts)
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=bevel_width,
        segments=segments,
        affect="EDGES",
        clamp_overlap=True,
    )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = tuple(loc)
    obj.rotation_euler = tuple(rot)
    apply_all_transforms(obj)
    set_smooth_shading(obj, True)
    return obj


def create_piston_assembly(
    name: str,
    p0: Sequence[float],
    p1: Sequence[float],
    outer_r: float = 0.065,
    inner_r: float = 0.036,
    segments: int = 16,
) -> bpy.types.Object:
    """Machined hydraulic cylinder sleeve + inner chrome rod + end collars."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    diff = v1 - v0
    length = max(diff.length, 0.05)
    profile = [
        (outer_r * 1.15, 0.0),
        (outer_r * 1.15, length * 0.09),
        (outer_r, length * 0.11),
        (outer_r, length * 0.54),
        (outer_r * 1.18, length * 0.56),
        (outer_r * 1.18, length * 0.62),
        (inner_r, length * 0.63),
        (inner_r, length * 0.92),
        (outer_r * 0.92, length * 0.94),
        (outer_r * 0.92, length),
    ]
    q = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized())
    return create_lathed_armor(
        name,
        profile,
        segments=segments,
        loc=v0,
        rot=q.to_euler("XYZ"),
        cap_bottom=True,
        cap_top=True,
    )


def create_rivet_ring(
    name: str,
    center: Sequence[float],
    radius_x: float,
    radius_y: float,
    count: int = 12,
    rivet_r: float = 0.025,
    angle_start: float = 0.0,
    angle_end: float = 2.0 * math.pi,
) -> bpy.types.Object:
    """Place a ring of chamfered bolt/rivet domes around an elliptical armor collar."""
    bm = bmesh.new()
    cx, cy, cz = center
    span = angle_end - angle_start
    full = abs(span - 2.0 * math.pi) < 1e-3
    denom = count if full else max(1, count - 1)
    for i in range(count):
        ang = angle_start + span * (i / denom)
        x = cx + math.cos(ang) * radius_x
        y = cy + math.sin(ang) * radius_y
        mat = Matrix.Translation((x, y, cz))
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=rivet_r, matrix=mat)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth_shading(obj, True)
    return obj


def apply_hardsurface_finish(
    obj: bpy.types.Object,
    bevel_width: float = 0.012,
    bevel_segments: int = 2,
    angle_deg: float = 34.0,
) -> None:
    """Apply crisp angle-limited Bevel + Weighted Normal finish for studio-grade metal."""
    if bevel_width > 0.0:
        bev = obj.modifiers.new("HSBevel", "BEVEL")
        bev.width = bevel_width
        bev.segments = bevel_segments
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(angle_deg)
        bev.use_clamp_overlap = True
    wn = obj.modifiers.new("HSWeightedNormal", "WEIGHTED_NORMAL")
    wn.keep_sharp = True
    apply_all_modifiers(obj)
    set_smooth_shading(obj, True)


def boolean_cut(target_obj: bpy.types.Object, cutter_obj: bpy.types.Object, operation: str = "DIFFERENCE") -> None:
    """Boolean cutout for recessed visors, vents, and armor panel seams."""
    mod = target_obj.modifiers.new("HSBool", "BOOLEAN")
    mod.operation = operation
    mod.object = cutter_obj
    mod.solver = "EXACT"
    apply_all_modifiers(target_obj)
    bpy.data.objects.remove(cutter_obj, do_unlink=True)


# =============================================================================
# 4. PROCEDURAL PBR SOURCE MATERIALS & CYCLES CUDA TEXTURE BAKER
# =============================================================================


def _get_bsdf(mat: bpy.types.Material) -> bpy.types.ShaderNode:
    nt = mat.node_tree
    for n in nt.nodes:
        if n.type == "BSDF_PRINCIPLED":
            return n
    return nt.nodes.new("ShaderNodeBsdfPrincipled")


def make_kaiju_hide_material(
    name: str,
    base_dark: Tuple[float, float, float] = (0.045, 0.055, 0.068),
    base_mid: Tuple[float, float, float] = (0.11, 0.13, 0.155),
    ridge_light: Tuple[float, float, float] = (0.24, 0.27, 0.30),
    scale_freq: float = 20.0,
    fold_freq: float = 5.5,
    bump_strength: float = 0.55,
    roughness_range: Tuple[float, float] = (0.58, 0.86),
    ao_dist: float = 0.38,
) -> bpy.types.Material:
    """
    Rich procedural reptilian armored kaiju hide shader for Cycles baking:
    Voronoi osteoderm scales + Noise mottling + AO crevices + Pointiness ridge wear.
    """
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = _get_bsdf(mat)
    bsdf.inputs["Metallic"].default_value = 0.0

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")

    # Multi-scale Voronoi reptilian scales
    vor_f1 = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_f1.feature = "F1"
    vor_f1.inputs["Scale"].default_value = scale_freq
    nt.links.new(texcoord.outputs["Object"], vor_f1.inputs["Vector"])

    vor_edge = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_edge.feature = "DISTANCE_TO_EDGE"
    vor_edge.inputs["Scale"].default_value = scale_freq
    nt.links.new(texcoord.outputs["Object"], vor_edge.inputs["Vector"])

    # Macro skin mottling & micro hide roughness
    noise_macro = nt.nodes.new("ShaderNodeTexNoise")
    noise_macro.inputs["Scale"].default_value = fold_freq
    noise_macro.inputs["Detail"].default_value = 8.0
    noise_macro.inputs["Roughness"].default_value = 0.62
    nt.links.new(texcoord.outputs["Object"], noise_macro.inputs["Vector"])

    noise_micro = nt.nodes.new("ShaderNodeTexNoise")
    noise_micro.inputs["Scale"].default_value = scale_freq * 2.8
    noise_micro.inputs["Detail"].default_value = 6.0
    nt.links.new(texcoord.outputs["Object"], noise_micro.inputs["Vector"])

    # Ambient Occlusion cavity darkening
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = ao_dist

    # Color ramp for base mottling + scale edge depth
    mix_mottle = nt.nodes.new("ShaderNodeMix")
    mix_mottle.data_type = "RGBA"
    mix_mottle.inputs["A"].default_value = (*base_dark, 1.0)
    mix_mottle.inputs["B"].default_value = (*base_mid, 1.0)
    nt.links.new(noise_macro.outputs["Fac"], mix_mottle.inputs["Factor"])

    # Highlight weathered ridges using Pointiness + Voronoi scale crown
    ramp_pt = nt.nodes.new("ShaderNodeValToRGB")
    ramp_pt.color_ramp.elements[0].position = 0.48
    ramp_pt.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_pt.color_ramp.elements[1].position = 0.58
    ramp_pt.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs["Pointiness"], ramp_pt.inputs["Fac"])

    mix_ridge = nt.nodes.new("ShaderNodeMix")
    mix_ridge.data_type = "RGBA"
    mix_ridge.inputs["B"].default_value = (*ridge_light, 1.0)
    nt.links.new(ramp_pt.outputs["Color"], mix_ridge.inputs["Factor"])
    nt.links.new(mix_mottle.outputs["Result"], mix_ridge.inputs["A"])

    # Darken scale seams & AO cavities
    ramp_edge = nt.nodes.new("ShaderNodeValToRGB")
    ramp_edge.color_ramp.elements[0].position = 0.02
    ramp_edge.color_ramp.elements[0].color = (0.45, 0.45, 0.45, 1.0)
    ramp_edge.color_ramp.elements[1].position = 0.16
    ramp_edge.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(vor_edge.outputs["Distance"], ramp_edge.inputs["Fac"])

    mul_seam = nt.nodes.new("ShaderNodeMix")
    mul_seam.data_type = "RGBA"
    mul_seam.blend_type = "MULTIPLY"
    mul_seam.inputs["Factor"].default_value = 0.65
    nt.links.new(mix_ridge.outputs["Result"], mul_seam.inputs["A"])
    nt.links.new(ramp_edge.outputs["Color"], mul_seam.inputs["B"])

    mul_ao = nt.nodes.new("ShaderNodeMix")
    mul_ao.data_type = "RGBA"
    mul_ao.blend_type = "MULTIPLY"
    mul_ao.inputs["Factor"].default_value = 0.55
    nt.links.new(mul_seam.outputs["Result"], mul_ao.inputs["A"])
    nt.links.new(ao.outputs["Color"], mul_ao.inputs["B"])
    nt.links.new(mul_ao.outputs["Result"], bsdf.inputs["Base Color"])

    # Roughness variation (ridges slightly glossier, crevices matte)
    map_r = nt.nodes.new("ShaderNodeMapRange")
    map_r.inputs["To Min"].default_value = roughness_range[0]
    map_r.inputs["To Max"].default_value = roughness_range[1]
    nt.links.new(noise_macro.outputs["Fac"], map_r.inputs["Value"])
    nt.links.new(map_r.outputs["Result"], bsdf.inputs["Roughness"])

    # Layered scale + grain bump (gets baked straight into Tangent Normal map!)
    mix_bump = nt.nodes.new("ShaderNodeMix")
    mix_bump.data_type = "FLOAT"
    mix_bump.inputs["Factor"].default_value = 0.30
    nt.links.new(vor_edge.outputs["Distance"], mix_bump.inputs["A"])
    nt.links.new(noise_micro.outputs["Fac"], mix_bump.inputs["B"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.04
    nt.links.new(mix_bump.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_dorsal_crystal_material(
    name: str,
    base_color: Tuple[float, float, float] = (0.14, 0.20, 0.27),
    tip_color: Tuple[float, float, float] = (0.48, 0.74, 0.90),
    emit_color: Tuple[float, float, float] = (0.06, 0.78, 1.00),
    emit_strength: float = 2.6,
    roughness: float = 0.34,
) -> bpy.types.Material:
    """Crystalline kaiju dorsal plate shader with glowing atomic crystal veins."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = _get_bsdf(mat)
    bsdf.inputs["Metallic"].default_value = 0.08
    bsdf.inputs["Roughness"].default_value = roughness

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 9.0
    noise.inputs["Detail"].default_value = 6.0
    nt.links.new(texcoord.outputs["Object"], noise.inputs["Vector"])

    # Pointiness highlights sharp crystal spines & ridges
    ramp_pt = nt.nodes.new("ShaderNodeValToRGB")
    ramp_pt.color_ramp.elements[0].position = 0.49
    ramp_pt.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_pt.color_ramp.elements[1].position = 0.56
    ramp_pt.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs["Pointiness"], ramp_pt.inputs["Fac"])

    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    mix_col.inputs["A"].default_value = (*base_color, 1.0)
    mix_col.inputs["B"].default_value = (*tip_color, 1.0)
    nt.links.new(ramp_pt.outputs["Color"], mix_col.inputs["Factor"])
    nt.links.new(mix_col.outputs["Result"], bsdf.inputs["Base Color"])

    # Glowing veins along crystal edges + internal energy pulses (preserve dark crystal facet depth!)
    mix_em = nt.nodes.new("ShaderNodeMix")
    mix_em.data_type = "RGBA"
    mix_em.inputs["A"].default_value = (emit_color[0] * 0.08, emit_color[1] * 0.08, emit_color[2] * 0.08, 1.0)
    mix_em.inputs["B"].default_value = (*emit_color, 1.0)
    nt.links.new(ramp_pt.outputs["Color"], mix_em.inputs["Factor"])
    nt.links.new(mix_em.outputs["Result"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = emit_strength

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.25
    bump.inputs["Distance"].default_value = 0.02
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_keratin_material(
    name: str,
    tip_color: Tuple[float, float, float] = (0.72, 0.65, 0.50),
    root_color: Tuple[float, float, float] = (0.20, 0.16, 0.12),
    roughness: float = 0.42,
) -> bpy.types.Material:
    """Glossy aged ivory/keratin for claws, fangs, and horns."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = _get_bsdf(mat)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = roughness

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 12
    ao.inputs["Distance"].default_value = 0.22

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = (*root_color, 1.0)
    mix.inputs["B"].default_value = (*tip_color, 1.0)
    nt.links.new(ao.outputs["AO"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    return mat


def make_eye_material(
    name: str,
    iris_color: Tuple[float, float, float] = (1.0, 0.52, 0.04),
    emit_strength: float = 3.8,
) -> bpy.types.Material:
    """Luminous reptilian or mechanical glowing eye material."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = _get_bsdf(mat)
    bsdf.inputs["Base Color"].default_value = (*iris_color, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.10
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Emission Color"].default_value = (*iris_color, 1.0)
    bsdf.inputs["Emission Strength"].default_value = emit_strength
    return mat


def make_brushed_metal_material(
    name: str,
    base_color: Tuple[float, float, float] = (0.82, 0.64, 0.24),
    dark_seam_color: Tuple[float, float, float] = (0.28, 0.20, 0.08),
    edge_color: Tuple[float, float, float] = (0.96, 0.85, 0.52),
    metallic: float = 0.93,
    roughness_range: Tuple[float, float] = (0.18, 0.36),
    brush_scale: Tuple[float, float, float] = (3.0, 38.0, 3.0),
    bump_strength: float = 0.14,
    ao_dist: float = 0.28,
) -> bpy.types.Material:
    """
    Studio-grade brushed metallic super-robot alloy (King Joe Pedan Gold,
    titanium joints, gunmetal chassis) with anisotropic brush grain,
    AO seam oil darkening, and Pointiness edge wear.
    """
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = _get_bsdf(mat)
    bsdf.inputs["Metallic"].default_value = metallic

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = brush_scale
    nt.links.new(texcoord.outputs["Object"], mapping.inputs["Vector"])

    noise_brush = nt.nodes.new("ShaderNodeTexNoise")
    noise_brush.inputs["Scale"].default_value = 6.0
    noise_brush.inputs["Detail"].default_value = 8.0
    noise_brush.inputs["Roughness"].default_value = 0.55
    nt.links.new(mapping.outputs["Vector"], noise_brush.inputs["Vector"])

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = ao_dist

    # Pointiness bright metallic chamfer edge highlight
    ramp_pt = nt.nodes.new("ShaderNodeValToRGB")
    ramp_pt.color_ramp.elements[0].position = 0.505
    ramp_pt.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_pt.color_ramp.elements[1].position = 0.565
    ramp_pt.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs["Pointiness"], ramp_pt.inputs["Fac"])

    # AO darkening in panel grooves & mechanical joints
    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.inputs["A"].default_value = (*dark_seam_color, 1.0)
    mix_ao.inputs["B"].default_value = (*base_color, 1.0)
    nt.links.new(ao.outputs["AO"], mix_ao.inputs["Factor"])

    mix_edge = nt.nodes.new("ShaderNodeMix")
    mix_edge.data_type = "RGBA"
    mix_edge.inputs["B"].default_value = (*edge_color, 1.0)
    nt.links.new(ramp_pt.outputs["Color"], mix_edge.inputs["Factor"])
    nt.links.new(mix_ao.outputs["Result"], mix_edge.inputs["A"])
    nt.links.new(mix_edge.outputs["Result"], bsdf.inputs["Base Color"])

    # Brushed roughness micro-variation
    map_r = nt.nodes.new("ShaderNodeMapRange")
    map_r.inputs["To Min"].default_value = roughness_range[0]
    map_r.inputs["To Max"].default_value = roughness_range[1]
    nt.links.new(noise_brush.outputs["Fac"], map_r.inputs["Value"])
    nt.links.new(map_r.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.012
    nt.links.new(noise_brush.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_emissive_optic_material(
    name: str,
    color: Tuple[float, float, float] = (0.15, 0.90, 1.0),
    strength: float = 4.5,
) -> bpy.types.Material:
    """High-luminance emissive visor / reactor core / thruster nozzle."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = _get_bsdf(mat)
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.1
    bsdf.inputs["Roughness"].default_value = 0.12
    bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def smart_uv_unwrap(
    obj: bpy.types.Object,
    angle_limit_deg: float = 58.0,
    island_margin: float = 0.008,
) -> None:
    """Clean non-overlapping Smart UV Project unwrap ready for Cycles baking."""
    select_only([obj], active=obj)
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(angle_limit_deg),
        island_margin=island_margin,
        area_weight=0.5,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")


def _reroute_material_to_emit_channel(
    mat: bpy.types.Material,
    channel: str,
) -> Tuple[Optional[bpy.types.NodeSocket], Optional[bpy.types.Node]]:
    """
    Temporarily wire a Principled BSDF channel ('Base Color', 'Roughness', 'Metallic', 'Emissive')
    to a fresh Emission shader attached to Material Output so Cycles EMIT baking extracts
    exact values for BOTH metals and dielectrics!
    """
    nt = mat.node_tree
    bsdf = _get_bsdf(mat)
    out_node = None
    for n in nt.nodes:
        if n.type == "OUTPUT_MATERIAL" and n.is_active_output:
            out_node = n
            break
    if out_node is None:
        out_node = nt.nodes.new("ShaderNodeOutputMaterial")

    orig_surf_socket = None
    if out_node.inputs["Surface"].is_linked:
        orig_surf_socket = out_node.inputs["Surface"].links[0].from_socket

    em = nt.nodes.new("ShaderNodeEmission")
    em.name = "__TEMP_BAKE_EMIT__"
    em.inputs["Strength"].default_value = 1.0

    if channel == "Emissive":
        em_col_in = bsdf.inputs["Emission Color"]
        em_str_in = bsdf.inputs["Emission Strength"]
        if em_col_in.is_linked:
            nt.links.new(em_col_in.links[0].from_socket, em.inputs["Color"])
        else:
            em.inputs["Color"].default_value = tuple(em_col_in.default_value)
        if em_str_in.is_linked:
            nt.links.new(em_str_in.links[0].from_socket, em.inputs["Strength"])
        else:
            # Clamp to 1.0 in sRGB map so glTF emissiveTexture carries saturated color;
            # runtime & material emissiveStrength scales HDR bloom!
            strength_val = float(em_str_in.default_value)
            em.inputs["Strength"].default_value = min(1.0, strength_val / 2.2) if strength_val > 0.01 else 0.0
    else:
        src_in = bsdf.inputs[channel]
        if src_in.is_linked:
            nt.links.new(src_in.links[0].from_socket, em.inputs["Color"])
        else:
            val = src_in.default_value
            if isinstance(val, (float, int)):
                em.inputs["Color"].default_value = (float(val), float(val), float(val), 1.0)
            else:
                em.inputs["Color"].default_value = tuple(val)

    nt.links.new(em.outputs["Emission"], out_node.inputs["Surface"])
    return orig_surf_socket, em


def _restore_material_after_emit(
    mat: bpy.types.Material,
    orig_socket: Optional[bpy.types.NodeSocket],
    temp_node: Optional[bpy.types.Node],
) -> None:
    nt = mat.node_tree
    out_node = None
    for n in nt.nodes:
        if n.type == "OUTPUT_MATERIAL" and n.is_active_output:
            out_node = n
            break
    if out_node and orig_socket is not None:
        nt.links.new(orig_socket, out_node.inputs["Surface"])
    if temp_node is not None and temp_node.name in nt.nodes:
        nt.nodes.remove(temp_node)


def _set_active_bake_image_on_object(obj: bpy.types.Object, img: bpy.types.Image) -> List[Tuple[bpy.types.Material, bpy.types.Node]]:
    created = []
    if not obj.data.materials:
        mat = bpy.data.materials.new(obj.name + "_BakeDummy")
        obj.data.materials.append(mat)
    for mat in obj.data.materials:
        if mat is None:
            continue
        nt = mat.node_tree
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.name = "__TEMP_BAKE_TARGET__"
        tex.image = img
        for n in nt.nodes:
            n.select = False
        tex.select = True
        nt.nodes.active = tex
        created.append((mat, tex))
    return created


def _cleanup_bake_targets(created: List[Tuple[bpy.types.Material, bpy.types.Node]]) -> None:
    for mat, tex in created:
        if mat and tex.name in mat.node_tree.nodes:
            mat.node_tree.nodes.remove(tex)


def bake_pbr_to_single_material(
    low_obj: bpy.types.Object,
    high_obj: Optional[bpy.types.Object] = None,
    name_prefix: str = "Titan",
    tex_size: int = 1024,
    emissive_size: int = 512,
    cage_extrusion: float = 0.09,
    samples: int = 24,
    has_emissive: bool = True,
    emissive_strength: float = 2.4,
    margin: int = 12,
) -> bpy.types.Material:
    """
    Bake procedural Cycles materials (either Selected-to-Active high->low OR self-bake)
    on RTX 3080 CUDA into embedded PNG textures:
      - BaseColor (sRGB, 1024px)
      - Tangent Normal (Non-Color, 1024px)
      - Packed ORM (Non-Color, 1024px: R=AO, G=Roughness, B=Metallic)
      - Emissive (sRGB, 512px)
    Assigns a clean 1-draw-call glTF 2.0 Master Material directly to `low_obj`.
    """
    scene = bpy.context.scene
    dev = enable_cycles_gpu(scene, samples=samples, use_denoising=False)
    print(f"[common_rig] Baking PBR maps for {name_prefix} ({tex_size}px, {samples} spp) on {dev}...")

    selected_to_active = high_obj is not None and high_obj != low_obj
    src_obj = high_obj if selected_to_active else low_obj

    scene.render.bake.use_selected_to_active = selected_to_active
    scene.render.bake.cage_extrusion = cage_extrusion
    scene.render.bake.max_ray_distance = cage_extrusion * 2.5 if selected_to_active else 0.0
    scene.render.bake.margin = margin
    scene.render.bake.use_clear = True

    def _select_for_bake():
        if selected_to_active:
            select_only([high_obj, low_obj], active=low_obj)
        else:
            select_only([low_obj], active=low_obj)

    def _new_img(suffix: str, size: int, colorspace: str) -> bpy.types.Image:
        img = bpy.data.images.new(f"{name_prefix}_{suffix}", width=size, height=size, alpha=False)
        img.colorspace_settings.name = colorspace
        img.file_format = "PNG"
        return img

    src_mats = [m for m in src_obj.data.materials if m is not None]

    # 1) Tangent Normal Map (uses original BSDF + bump + high-poly geometry)
    norm_img = _new_img("Normal", tex_size, "Non-Color")
    targets = _set_active_bake_image_on_object(low_obj, norm_img)
    _select_for_bake()
    scene.cycles.samples = 4 if not selected_to_active else 8
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT")
    _cleanup_bake_targets(targets)

    # 2) Ambient Occlusion (true raytraced cavity AO)
    ao_img = _new_img("AO_tmp", tex_size, "Non-Color")
    targets = _set_active_bake_image_on_object(low_obj, ao_img)
    _select_for_bake()
    scene.cycles.samples = samples
    bpy.ops.object.bake(type="AO")
    _cleanup_bake_targets(targets)

    # Helper to bake a routed channel via EMIT (fast, exact for metals + dielectrics!)
    def _bake_routed(suffix: str, channel: str, size: int, colorspace: str) -> bpy.types.Image:
        img = _new_img(suffix, size, colorspace)
        saved = []
        for m in src_mats:
            saved.append((m, *_reroute_material_to_emit_channel(m, channel)))
        targs = _set_active_bake_image_on_object(low_obj, img)
        _select_for_bake()
        scene.cycles.samples = 8
        bpy.ops.object.bake(type="EMIT")
        _cleanup_bake_targets(targs)
        for m, orig_sock, tmp_n in saved:
            _restore_material_after_emit(m, orig_sock, tmp_n)
        return img

    # 3) BaseColor (sRGB)
    albedo_img = _bake_routed("BaseColor", "Base Color", tex_size, "sRGB")

    # 4) Roughness & Metallic -> pack with AO into single ORM texture via numpy
    rough_img = _bake_routed("Rough_tmp", "Roughness", tex_size, "Non-Color")
    metal_img = _bake_routed("Metal_tmp", "Metallic", tex_size, "Non-Color")

    n_px = tex_size * tex_size
    ao_buf = np.empty(n_px * 4, dtype=np.float32)
    r_buf = np.empty(n_px * 4, dtype=np.float32)
    m_buf = np.empty(n_px * 4, dtype=np.float32)
    ao_img.pixels.foreach_get(ao_buf)
    rough_img.pixels.foreach_get(r_buf)
    metal_img.pixels.foreach_get(m_buf)

    orm_arr = np.empty((n_px, 4), dtype=np.float32)
    orm_arr[:, 0] = np.clip(ao_buf[0::4], 0.0, 1.0)    # R = Occlusion
    orm_arr[:, 1] = np.clip(r_buf[0::4], 0.04, 1.0)    # G = Roughness
    orm_arr[:, 2] = np.clip(m_buf[0::4], 0.0, 1.0)     # B = Metallic
    orm_arr[:, 3] = 1.0

    orm_img = _new_img("ORM", tex_size, "Non-Color")
    orm_img.pixels.foreach_set(orm_arr.ravel())

    # Remove temporary unpacked images
    bpy.data.images.remove(ao_img)
    bpy.data.images.remove(rough_img)
    bpy.data.images.remove(metal_img)

    # 5) Emissive (sRGB)
    emit_img = None
    if has_emissive:
        emit_img = _bake_routed("Emissive", "Emissive", emissive_size, "sRGB")

    # Pack baked images into PNG files in memory so glTF embeds them crisply
    for img in (albedo_img, norm_img, orm_img, emit_img):
        if img is not None:
            img.pack()

    # Build clean 1-draw-call glTF 2.0 Master Material
    master = bpy.data.materials.new(f"{name_prefix}_PBR")
    nt = master.node_tree
    bsdf = _get_bsdf(master)

    # BaseColor
    t_col = nt.nodes.new("ShaderNodeTexImage")
    t_col.image = albedo_img
    t_col.location = (-600, 320)
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])

    # ORM (R=AO -> glTF Material Output Occlusion, G=Roughness, B=Metallic)
    t_orm = nt.nodes.new("ShaderNodeTexImage")
    t_orm.image = orm_img
    t_orm.location = (-600, 20)
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    sep.location = (-280, 20)
    nt.links.new(t_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    ng_name = "glTF Material Output"
    if ng_name in bpy.data.node_groups:
        ng = bpy.data.node_groups[ng_name]
    else:
        ng = bpy.data.node_groups.new(ng_name, "ShaderNodeTree")
        ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gltf_out = nt.nodes.new("ShaderNodeGroup")
    gltf_out.node_tree = ng
    gltf_out.location = (220, -240)
    nt.links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])

    # Normal Map
    t_nrm = nt.nodes.new("ShaderNodeTexImage")
    t_nrm.image = norm_img
    t_nrm.location = (-600, -280)
    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.location = (-280, -280)
    nrm_node.inputs["Strength"].default_value = 1.0
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    # Emissive
    if emit_img is not None:
        t_em = nt.nodes.new("ShaderNodeTexImage")
        t_em.image = emit_img
        t_em.location = (-600, -560)
        nt.links.new(t_em.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    assign_material(low_obj, master)
    return master


# =============================================================================
# 5. KAIJU_RIG_V1 ARMATURE, STANDARDIZED SOCKETS & SKINNING HELPERS
# =============================================================================


def default_biped_landmarks(height: float = 5.5) -> Dict[str, Tuple[float, float, float]]:
    """
    Canonical proportional landmarks for a bipedal kaiju/mech of `height` units
    (Blender space: +Z up, -Y forward, +X character left).
    """
    s = height / 5.5
    return {
        "root": (0.0, 0.0, 0.0),
        "hips": (0.0, 0.12 * s, 2.25 * s),
        "spine1": (0.0, 0.06 * s, 2.85 * s),
        "spine2": (0.0, -0.06 * s, 3.45 * s),
        "chest": (0.0, -0.18 * s, 4.05 * s),
        "neck1": (0.0, -0.30 * s, 4.48 * s),
        "neck2": (0.0, -0.44 * s, 4.86 * s),
        "head": (0.0, -0.58 * s, 5.14 * s),
        "snout_tip": (0.0, -1.28 * s, 5.12 * s),
        "jaw_pivot": (0.0, -0.68 * s, 4.94 * s),
        "jaw_tip": (0.0, -1.22 * s, 4.84 * s),
        # Arms (+X = Left, mirrored automatically to -X = Right)
        "shoulder_l": (0.68 * s, -0.18 * s, 4.08 * s),
        "upperarm_l": (1.10 * s, -0.22 * s, 3.88 * s),
        "forearm_l": (1.32 * s, -0.52 * s, 3.22 * s),
        "hand_l": (1.28 * s, -0.96 * s, 2.74 * s),
        "finger_l": (1.24 * s, -1.26 * s, 2.58 * s),
        # Legs (+X = Left)
        "thigh_l": (0.68 * s, 0.08 * s, 2.20 * s),
        "shin_l": (0.76 * s, -0.10 * s, 1.22 * s),
        "foot_l": (0.76 * s, 0.06 * s, 0.24 * s),
        "toe_l": (0.76 * s, -0.55 * s, 0.06 * s),
        # Tail (6 articulated sections sweeping rear +Y)
        "tail1": (0.0, 0.65 * s, 1.98 * s),
        "tail2": (0.0, 1.45 * s, 1.56 * s),
        "tail3": (0.0, 2.35 * s, 1.15 * s),
        "tail4": (0.0, 3.25 * s, 0.78 * s),
        "tail5": (0.0, 4.15 * s, 0.50 * s),
        "tail6": (0.0, 4.98 * s, 0.34 * s),
        "tail_tip": (0.0, 5.65 * s, 0.26 * s),
        # Optional Wing landmarks (+X = Left)
        "wing_l1": (0.72 * s, 0.22 * s, 4.05 * s),
        "wing_l2": (2.15 * s, 0.45 * s, 4.75 * s),
        "wing_l3": (3.85 * s, 0.60 * s, 4.55 * s),
        "wing_tip_l": (5.15 * s, 0.75 * s, 3.95 * s),
        # Sockets
        "beam_origin": (0.0, -1.24 * s, 4.98 * s),
        "grab_anchor": (0.0, -1.45 * s, 3.55 * s),
        "hit_center": (0.0, -0.10 * s, 3.20 * s),
        "dorsal_glow": (0.0, 0.55 * s, 3.40 * s),
    }


def _mirror_x(p: Sequence[float]) -> Tuple[float, float, float]:
    return (-float(p[0]), float(p[1]), float(p[2]))


def build_kaiju_armature(
    name: str,
    landmarks: Dict[str, Tuple[float, float, float]],
    include_tail: bool = True,
    include_wings: bool = False,
    tri_headed: bool = False,
    king_joe_units: bool = False,
    twin_tail: bool = False,
) -> Tuple[bpy.types.Object, Dict[str, bpy.types.Object]]:
    """
    Construct canonical `KAIJU_RIG_V1` armature plus standardized `Socket_*` empties.
    When `king_joe_units=True`, embeds `KJ_Unit1..4` carrier bones directly in the
    skeleton so gameplay & `RageUltimate` cleanly separate all 4 spacecraft modules!
    """
    lm = landmarks
    arm_data = bpy.data.armatures.new(name + "_ArmData")
    arm_obj = bpy.data.objects.new(name + "_Armature", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    select_only([arm_obj], active=arm_obj)
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones

    def add_bone(
        bname: str,
        head: Sequence[float],
        tail: Sequence[float],
        parent: Optional[str] = None,
        connect: bool = False,
    ) -> bpy.types.EditBone:
        b = eb.new(bname)
        h = Vector(head)
        t = Vector(tail)
        if (t - h).length < 0.04:
            t = h + Vector((0.0, 0.0, 0.25))
        b.head = h
        b.tail = t
        b.roll = 0.0
        if parent and parent in eb:
            b.parent = eb[parent]
            b.use_connect = connect
        return b

    # Core spine
    add_bone("Root", lm["root"], (0.0, 0.0, 0.55))
    add_bone("Hips", lm["hips"], lm["spine1"], parent="Root")

    if king_joe_units:
        # Modular carrier hierarchy for King Joe (Aureus-07):
        # KJ_Unit3 owns pelvis + thighs (parent Hips)
        # KJ_Unit2 owns chest + arms + backpack (parent Spine_02)
        # KJ_Unit1 owns head saucer + neck + collar (parent Spine_02 — independent of KJ_Unit2!)
        # KJ_Unit4 tracks lower leg/boot carrier center (parent Root; shins detach cleanly in ult)
        hips_v = Vector(lm["hips"])
        chest_v = Vector(lm["chest"])
        head_v = Vector(lm["head"])
        add_bone("KJ_Unit3", hips_v, hips_v + Vector((0.0, 0.0, 0.45)), parent="Hips")
        add_bone("Spine_01", lm["spine1"], lm["spine2"], parent="Hips")
        add_bone("Spine_02", lm["spine2"], lm["chest"], parent="Spine_01")
        add_bone("KJ_Unit2", chest_v, chest_v + Vector((0.0, 0.0, 0.48)), parent="Spine_02")
        add_bone("Chest", lm["chest"], lm["neck1"], parent="KJ_Unit2")
        add_bone("KJ_Unit1", lm["neck1"], head_v, parent="Spine_02")
        add_bone("Neck_01", lm["neck1"], lm["neck2"], parent="KJ_Unit1")
        add_bone("Neck_02", lm["neck2"], lm["head"], parent="Neck_01")
        add_bone("Head", lm["head"], lm["snout_tip"], parent="Neck_02")
        add_bone("Jaw", lm["jaw_pivot"], lm["jaw_tip"], parent="Head")
        add_bone("KJ_Unit4", (0.0, 0.0, 0.65), (0.0, 0.0, 1.25), parent="Root")
        arm_parent = "Chest"
        leg_parent = "KJ_Unit3"
    else:
        add_bone("Spine_01", lm["spine1"], lm["spine2"], parent="Hips")
        add_bone("Spine_02", lm["spine2"], lm["chest"], parent="Spine_01")
        add_bone("Chest", lm["chest"], lm["neck1"], parent="Spine_02")
        add_bone("Neck_01", lm["neck1"], lm["neck2"], parent="Chest")
        add_bone("Neck_02", lm["neck2"], lm["head"], parent="Neck_01")
        add_bone("Head", lm["head"], lm["snout_tip"], parent="Neck_02")
        add_bone("Jaw", lm["jaw_pivot"], lm["jaw_tip"], parent="Head")
        arm_parent = "Chest"
        leg_parent = "Hips"

    # Left & Right Arms
    for side, fn in (("L", lambda p: p), ("R", _mirror_x)):
        add_bone(f"Shoulder_{side}", fn(lm["shoulder_l"]), fn(lm["upperarm_l"]), parent=arm_parent)
        add_bone(f"UpperArm_{side}", fn(lm["upperarm_l"]), fn(lm["forearm_l"]), parent=f"Shoulder_{side}")
        add_bone(f"Forearm_{side}", fn(lm["forearm_l"]), fn(lm["hand_l"]), parent=f"UpperArm_{side}")
        add_bone(f"Hand_{side}", fn(lm["hand_l"]), fn(lm["finger_l"]), parent=f"Forearm_{side}")
        finger_end = Vector(fn(lm["finger_l"])) + Vector((0.0, -0.22, -0.10))
        add_bone(f"FingerCurl_{side}", fn(lm["finger_l"]), finger_end, parent=f"Hand_{side}")

    # Left & Right Legs (use_connect=False so King Joe Shin/Foot can detach cleanly in RageUltimate!)
    for side, fn in (("L", lambda p: p), ("R", _mirror_x)):
        add_bone(f"Thigh_{side}", fn(lm["thigh_l"]), fn(lm["shin_l"]), parent=leg_parent)
        add_bone(f"Shin_{side}", fn(lm["shin_l"]), fn(lm["foot_l"]), parent=f"Thigh_{side}", connect=False)
        add_bone(f"Foot_{side}", fn(lm["foot_l"]), fn(lm["toe_l"]), parent=f"Shin_{side}", connect=False)
        toe_end = Vector(fn(lm["toe_l"])) + Vector((0.0, -0.28, 0.0))
        add_bone(f"Toe_{side}", fn(lm["toe_l"]), toe_end, parent=f"Foot_{side}", connect=False)

    # Articulated Tail (6 sections)
    if include_tail:
        tail_pts = [lm["tail1"], lm["tail2"], lm["tail3"], lm["tail4"], lm["tail5"], lm["tail6"], lm["tail_tip"]]
        prev = "Hips"
        for i in range(6):
            bn = f"Tail_0{i+1}"
            add_bone(bn, tail_pts[i], tail_pts[i + 1], parent=prev)
            prev = bn

    # Twin Tail extension (for Tridrako Prime)
    if twin_tail and include_tail:
        prev = "Hips"
        for i in range(4):
            p0 = Vector(lm[f"tail{i+1}"]) + Vector((-0.45 - i * 0.12, 0.0, 0.0))
            p1 = Vector(lm[f"tail{i+2}"]) + Vector((-0.55 - i * 0.14, 0.0, 0.0))
            bn = f"Tail_R_0{i+1}"
            add_bone(bn, p0, p1, parent=prev)
            prev = bn

    # Wing extension (Pyroclast, Abyssor, Tridrako Prime)
    if include_wings:
        for side, fn in (("L", lambda p: p), ("R", _mirror_x)):
            add_bone(f"Wing_{side}_01", fn(lm["wing_l1"]), fn(lm["wing_l2"]), parent="Chest")
            add_bone(f"Wing_{side}_02", fn(lm["wing_l2"]), fn(lm["wing_l3"]), parent=f"Wing_{side}_01")
            add_bone(f"Wing_{side}_03", fn(lm["wing_l3"]), fn(lm["wing_tip_l"]), parent=f"Wing_{side}_02")
            tip_end = Vector(fn(lm["wing_tip_l"])) + Vector((0.45 if side == "L" else -0.45, 0.15, -0.25))
            add_bone(f"WingTip_{side}", fn(lm["wing_tip_l"]), tip_end, parent=f"Wing_{side}_03")

    # Tri-Headed extension (Tridrako Prime)
    if tri_headed:
        for side, sx in (("L", 1.0), ("R", -1.0)):
            n1 = Vector(lm["neck1"]) + Vector((0.62 * sx, 0.02, -0.08))
            n2 = Vector(lm["neck2"]) + Vector((1.05 * sx, -0.10, 0.04))
            hd = Vector(lm["head"]) + Vector((1.28 * sx, -0.15, 0.08))
            sn = Vector(lm["snout_tip"]) + Vector((1.36 * sx, -0.18, 0.06))
            jp = Vector(lm["jaw_pivot"]) + Vector((1.28 * sx, -0.15, 0.08))
            jt = Vector(lm["jaw_tip"]) + Vector((1.34 * sx, -0.16, 0.06))
            add_bone(f"Neck_{side}_01", n1, n2, parent="Chest")
            add_bone(f"Neck_{side}_02", n2, hd, parent=f"Neck_{side}_01")
            add_bone(f"Head_{side}", hd, sn, parent=f"Neck_{side}_02")
            add_bone(f"Jaw_{side}", jp, jt, parent=f"Head_{side}")

    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
    bpy.ops.object.mode_set(mode="OBJECT")

    # Create standardized gameplay Socket_* empty nodes parented cleanly to bones
    sockets: Dict[str, bpy.types.Object] = {}

    def add_socket(sname: str, parent_bone: str, world_pos: Sequence[float]) -> bpy.types.Object:
        emp = bpy.data.objects.new(sname, None)
        emp.empty_display_type = "PLAIN_AXES"
        emp.empty_display_size = 0.25
        bpy.context.collection.objects.link(emp)
        emp.parent = arm_obj
        emp.parent_type = "BONE"
        emp.parent_bone = parent_bone
        # In Blender, bone-parented objects are relative to the bone TAIL; set matrix_world cleanly!
        bpy.context.view_layer.update()
        emp.matrix_world = Matrix.Translation(Vector(world_pos))
        sockets[sname] = emp
        return emp

    foot_l_ground = (lm["foot_l"][0], lm["foot_l"][1], 0.0)
    foot_r_ground = (-lm["foot_l"][0], lm["foot_l"][1], 0.0)

    add_socket("Socket_BeamOrigin", "Head", lm["beam_origin"])
    add_socket("Socket_GrabAnchor", "Chest", lm["grab_anchor"])
    add_socket("Socket_HitCenter", "Spine_02", lm["hit_center"])
    # Include both Socket_FootL and Socket_Foot_L spellings for zero-mismatch runtime lookup
    add_socket("Socket_FootL", "Foot_L", foot_l_ground)
    add_socket("Socket_FootR", "Foot_R", foot_r_ground)
    add_socket("Socket_Foot_L", "Foot_L", foot_l_ground)
    add_socket("Socket_Foot_R", "Foot_R", foot_r_ground)
    add_socket("Socket_Hand_L", "Hand_L", lm["hand_l"])
    add_socket("Socket_Hand_R", "Hand_R", _mirror_x(lm["hand_l"]))
    add_socket("Socket_DorsalGlow", "Spine_02", lm["dorsal_glow"])

    if include_tail:
        add_socket("Socket_TailTip", "Tail_06", lm["tail_tip"])
    else:
        add_socket("Socket_TailTip", "Hips", (lm["hips"][0], lm["hips"][1] + 0.55, lm["hips"][2]))

    if king_joe_units:
        add_socket("Socket_KJ_Unit1", "KJ_Unit1", lm["head"])
        add_socket("Socket_KJ_Unit2", "KJ_Unit2", lm["chest"])
        add_socket("Socket_KJ_Unit3", "KJ_Unit3", lm["hips"])
        add_socket("Socket_KJ_Unit4", "KJ_Unit4", (0.0, 0.0, 0.65))

    return arm_obj, sockets


def assign_rigid_part_bone(obj: bpy.types.Object, bone_name: str) -> None:
    """Assign 100% rigid skin weight to a mechanical/accessory mesh part before joining."""
    obj.vertex_groups.clear()
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def attach_armature_modifier(mesh_obj: bpy.types.Object, arm_obj: bpy.types.Object) -> None:
    """Bind a pre-weighted mesh cleanly to its armature (used for rigid mechs or custom weights)."""
    mesh_obj.parent = arm_obj
    for m in list(mesh_obj.modifiers):
        if m.type == "ARMATURE":
            mesh_obj.modifiers.remove(m)
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    mod.use_vertex_groups = True


def _smooth_distance_weights(
    mesh_obj: bpy.types.Object,
    arm_obj: bpy.types.Object,
    skip_vertex_indices: Optional[set] = None,
    sharpness: float = 4.2,
    max_influences: int = 4,
    exclude_bones: Optional[set] = None,
) -> None:
    """
    Deterministic smooth segment-distance skinning fallback/helper.
    Guarantees every single vertex is smoothly skinned to nearby deform bones
    (never fails on disconnected islands like eyes, teeth, or dorsal spines!).
    """
    exclude = exclude_bones or {"Root"}
    bones_info: List[Tuple[str, Vector, Vector]] = []
    for b in arm_obj.data.bones:
        if b.name in exclude or b.name.startswith("KJ_Unit"):
            continue
        bones_info.append((b.name, b.head_local.copy(), b.tail_local.copy()))

    for bname, _, _ in bones_info:
        if bname not in mesh_obj.vertex_groups:
            mesh_obj.vertex_groups.new(name=bname)

    vgroups = {vg.name: vg for vg in mesh_obj.vertex_groups}
    skip = skip_vertex_indices or set()

    for v in mesh_obj.data.vertices:
        if v.index in skip:
            continue
        co = v.co
        # Compute distance to each bone segment
        scored = []
        for bname, h, t in bones_info:
            seg = t - h
            seg_len_sq = seg.length_squared
            if seg_len_sq < 1e-8:
                dist = (co - h).length
            else:
                proj = max(0.0, min(1.0, (co - h).dot(seg) / seg_len_sq))
                closest = h + seg * proj
                dist = (co - closest).length
            # Keep left/right limbs cleanly separated across X=0 midline
            if bname.endswith("_L") and co.x < -0.08:
                dist += 1.6
            elif bname.endswith("_R") and co.x > 0.08:
                dist += 1.6
            scored.append((dist, bname))
        scored.sort(key=lambda item: item[0])
        top = scored[:max_influences]
        min_d = top[0][0]
        raw_w = []
        for d, bname in top:
            # Exponential falloff from closest bone
            w = math.exp(-sharpness * (d - min_d) / max(min_d + 0.25, 0.25))
            if w > 0.02:
                raw_w.append((bname, w))
        total = sum(w for _, w in raw_w) or 1.0
        for bname, w in raw_w:
            vgroups[bname].add([v.index], w / total, "REPLACE")


def bind_organic_mesh(
    mesh_obj: bpy.types.Object,
    arm_obj: bpy.types.Object,
    max_influences: int = 4,
    preweighted_groups: Optional[set] = None,
) -> None:
    """
    Bind an organic kaiju mesh to `arm_obj` with Automatic Weights, preserve any
    pre-assigned rigid vertex groups (e.g. Jaw/Teeth/Claws/Dorsal plates), fix any
    unweighted vertices via smooth distance fallback, and enforce max 4 influences.
    """
    # Snapshot any explicitly pre-assigned rigid vertices (e.g., teeth pinned to Jaw/Head)
    preserved: Dict[int, List[Tuple[str, float]]] = {}
    if preweighted_groups:
        vg_names = {vg.index: vg.name for vg in mesh_obj.vertex_groups}
        for v in mesh_obj.data.vertices:
            matched = [(vg_names[g.group], g.weight) for g in v.groups if vg_names.get(g.group) in preweighted_groups and g.weight > 0.01]
            if matched:
                preserved[v.index] = matched

    # Attempt heat-diffusion automatic weights
    auto_ok = False
    try:
        select_only([mesh_obj, arm_obj], active=arm_obj)
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        auto_ok = True
    except Exception as exc:
        print(f"[common_rig] ARMATURE_AUTO warning ({exc}), using smooth distance skinning.")
        attach_armature_modifier(mesh_obj, arm_obj)

    # Check which vertices actually received valid weights
    weighted_verts = set()
    if auto_ok:
        for v in mesh_obj.data.vertices:
            if sum(g.weight for g in v.groups) > 0.01:
                weighted_verts.add(v.index)

    unweighted_count = len(mesh_obj.data.vertices) - len(weighted_verts)
    if unweighted_count > 0:
        print(f"[common_rig] Filling {unweighted_count} unweighted verts via smooth distance weights.")
        _smooth_distance_weights(
            mesh_obj,
            arm_obj,
            skip_vertex_indices=weighted_verts | set(preserved.keys()),
            max_influences=max_influences,
        )

    # Restore rigid pinned parts (jaw, fangs, eyes, claws) so they never deform rubbery
    if preserved:
        for vg in mesh_obj.vertex_groups:
            vg.remove(list(preserved.keys()))
        vmap = {vg.name: vg for vg in mesh_obj.vertex_groups}
        for vi, pairs in preserved.items():
            for bname, w in pairs:
                if bname not in vmap:
                    vmap[bname] = mesh_obj.vertex_groups.new(name=bname)
                vmap[bname].add([vi], w, "REPLACE")

    # Enforce strict mobile GPU limit: <= 4 bone weights per vertex + normalized
    select_only([mesh_obj], active=mesh_obj)
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    try:
        bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=max_influences)
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    except Exception:
        pass
    bpy.ops.object.mode_set(mode="OBJECT")


# =============================================================================
# 6. PROCEDURAL 30 FPS NLA COMBAT ANIMATION GENERATOR (BLENDER 5.2 SAFE)
# =============================================================================


def _finalize_action_to_nla(
    arm_obj: bpy.types.Object,
    clip_name: str,
    act: bpy.types.Action,
    frame_end: int,
) -> None:
    """Set smooth Bezier interpolation on Blender 5.2 slotted channels and push to NLA."""
    # Blender 5.2 slotted actions store fcurves inside layers -> strips -> channelbags
    if hasattr(act, "layers"):
        for layer in act.layers:
            for strip in layer.strips:
                if hasattr(strip, "channelbags"):
                    for cb in strip.channelbags:
                        for fc in cb.fcurves:
                            for kp in fc.keyframe_points:
                                kp.interpolation = "BEZIER"
                                kp.handle_left_type = "AUTO_CLAMPED"
                                kp.handle_right_type = "AUTO_CLAMPED"

    tr = arm_obj.animation_data.nla_tracks.new()
    tr.name = clip_name
    st = tr.strips.new(clip_name, 1, act)
    st.action_frame_start = 1
    st.action_frame_end = frame_end
    if hasattr(st, "action_slot") and arm_obj.animation_data.action_slot:
        st.action_slot = arm_obj.animation_data.action_slot
    tr.mute = True
    arm_obj.animation_data.action = None


def generate_combat_animations(
    arm_obj: bpy.types.Object,
    weight_scale: float = 1.0,
    stride_scale: float = 1.0,
    tail_amp: float = 1.0,
    king_joe_split: bool = False,
    has_wings: bool = False,
    tri_headed: bool = False,
    stance_pitch: float = 0.0,
) -> List[str]:
    """
    Generate 21 snappy, weighty, DAMM-authentic 30 FPS combat & locomotion clips
    as named NLA tracks on `arm_obj` (`KAIJU_RIG_V1`).
    """
    select_only([arm_obj], active=arm_obj)
    bpy.ops.object.mode_set(mode="POSE")
    arm_obj.animation_data_create()

    # Clear any existing NLA tracks
    for tr in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(tr)

    pbs = arm_obj.pose.bones
    for pb in pbs:
        pb.rotation_mode = "XYZ"

    has_tail = "Tail_01" in pbs
    tail_bones = [f"Tail_0{i}" for i in range(1, 7) if f"Tail_0{i}" in pbs]
    twin_tail_bones = [f"Tail_R_0{i}" for i in range(1, 5) if f"Tail_R_0{i}" in pbs]

    def reset_pose():
        for pb in pbs:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)

    def pose_rot(bname: str, rx: float = 0.0, ry: float = 0.0, rz: float = 0.0) -> None:
        if bname in pbs:
            pbs[bname].rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))

    def pose_loc(bname: str, x: float = 0.0, y: float = 0.0, z: float = 0.0) -> None:
        if bname in pbs:
            pbs[bname].location = (x, y, z)

    def key_all(frame: int, bone_names: Iterable[str], include_loc: Iterable[str] = ("Hips",)) -> None:
        loc_set = set(include_loc)
        for bn in bone_names:
            if bn not in pbs:
                continue
            pb = pbs[bn]
            pb.keyframe_insert("rotation_euler", frame=frame)
            if bn in loc_set:
                pb.keyframe_insert("location", frame=frame)

    core_bones = [
        "Hips", "Spine_01", "Spine_02", "Chest", "Neck_01", "Neck_02", "Head", "Jaw",
        "Shoulder_L", "UpperArm_L", "Forearm_L", "Hand_L",
        "Shoulder_R", "UpperArm_R", "Forearm_R", "Hand_R",
        "Thigh_L", "Shin_L", "Foot_L", "Thigh_R", "Shin_R", "Foot_R",
    ] + tail_bones + twin_tail_bones
    if has_wings:
        core_bones += ["Wing_L_01", "Wing_L_02", "Wing_L_03", "Wing_R_01", "Wing_R_02", "Wing_R_03"]
    if tri_headed:
        core_bones += ["Neck_L_01", "Neck_L_02", "Head_L", "Jaw_L", "Neck_R_01", "Neck_R_02", "Head_R", "Jaw_R"]
    if king_joe_split:
        core_bones += ["KJ_Unit1", "KJ_Unit2", "KJ_Unit3", "KJ_Unit4"]

    def apply_tail_wave(phase: float, yaw_deg: float = 16.0, pitch_deg: float = 4.0):
        for i, bn in enumerate(tail_bones):
            a = yaw_deg * tail_amp * (0.65 + 0.14 * i)
            pose_rot(bn, pitch_deg * math.cos(phase - i * 0.5), 0.0, a * math.sin(phase - i * 0.58))
        for i, bn in enumerate(twin_tail_bones):
            a = yaw_deg * tail_amp * (0.65 + 0.14 * i)
            pose_rot(bn, pitch_deg * math.sin(phase - i * 0.5), 0.0, -a * math.sin(phase - i * 0.58))

    def apply_wing_flap(phase: float, amp: float = 28.0, base_fold: float = 10.0):
        if not has_wings:
            return
        flap = base_fold + amp * math.sin(phase)
        lag = amp * 0.55 * math.sin(phase - 0.65)
        pose_rot("Wing_L_01", 0.0, flap, -8.0)
        pose_rot("Wing_L_02", 0.0, lag, 0.0)
        pose_rot("Wing_L_03", 0.0, lag * 0.6, 0.0)
        pose_rot("Wing_R_01", 0.0, -flap, 8.0)
        pose_rot("Wing_R_02", 0.0, -lag, 0.0)
        pose_rot("Wing_R_03", 0.0, -lag * 0.6, 0.0)

    def apply_tri_heads(phase: float, yaw: float = 14.0, jaw: float = 6.0):
        if not tri_headed:
            return
        pose_rot("Neck_L_01", 4.0 * math.sin(phase), 0.0, yaw * math.sin(phase + 0.8))
        pose_rot("Head_L", -4.0 * math.cos(phase), 0.0, yaw * 0.6 * math.cos(phase))
        pose_rot("Jaw_L", jaw * (0.5 + 0.5 * math.sin(phase + 0.4)), 0.0, 0.0)
        pose_rot("Neck_R_01", 4.0 * math.cos(phase), 0.0, -yaw * math.sin(phase + 1.9))
        pose_rot("Head_R", -4.0 * math.sin(phase), 0.0, -yaw * 0.6 * math.sin(phase))
        pose_rot("Jaw_R", jaw * (0.5 + 0.5 * math.cos(phase + 0.9)), 0.0, 0.0)

    def start_clip(name: str) -> bpy.types.Action:
        reset_pose()
        act = bpy.data.actions.new(name)
        arm_obj.animation_data.action = act
        return act

    created_clips: List[str] = []

    # 1. IDLE (60 frames, smooth breathing loop)
    act = start_clip("Idle")
    for f in (1, 16, 31, 46, 60):
        t = (f - 1) / 59.0
        ph = 2.0 * math.pi * t
        br = math.sin(ph)
        pose_loc("Hips", 0.0, 0.0, -0.05 * weight_scale * br)
        pose_rot("Spine_01", stance_pitch + 2.5 * br, 0.0, 2.0 * math.sin(ph * 0.5))
        pose_rot("Chest", -3.0 * br, 0.0, -2.0 * math.sin(ph * 0.5))
        pose_rot("Neck_01", -2.0 * br, 0.0, 4.5 * math.sin(ph))
        pose_rot("Head", 2.0 * br, 0.0, 5.5 * math.cos(ph))
        pose_rot("Jaw", 4.0 + 3.5 * (0.5 + 0.5 * br), 0.0, 0.0)
        pose_rot("UpperArm_L", -10.0 + 4.0 * br, 0.0, -8.0)
        pose_rot("Forearm_L", -26.0 - 4.0 * br, 0.0, 0.0)
        pose_rot("UpperArm_R", -10.0 + 4.0 * br, 0.0, 8.0)
        pose_rot("Forearm_R", -26.0 - 4.0 * br, 0.0, 0.0)
        pose_rot("Thigh_L", -4.0 * br, 0.0, 0.0)
        pose_rot("Shin_L", 7.0 * br, 0.0, 0.0)
        pose_rot("Thigh_R", -4.0 * br, 0.0, 0.0)
        pose_rot("Shin_R", 7.0 * br, 0.0, 0.0)
        apply_tail_wave(ph, 12.0, 3.0)
        apply_wing_flap(ph, 10.0, 6.0)
        apply_tri_heads(ph, 12.0, 7.0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "Idle", act, 60)
    created_clips.append("Idle")

    # 2. WALK (36 frames, heavy kaiju stomp cycle)
    act = start_clip("Walk")
    for idx, f in enumerate((1, 10, 19, 28, 36)):
        t = (f - 1) / 35.0
        ph = 2.0 * math.pi * t
        s = math.sin(ph)
        c = math.cos(ph)
        hip_bob = -0.14 * weight_scale * abs(c)
        pose_loc("Hips", 0.08 * s, 0.0, hip_bob)
        pose_rot("Hips", 3.0, 4.5 * s, -6.0 * s)
        pose_rot("Spine_01", stance_pitch + 5.0, -3.5 * s, 7.5 * s)
        pose_rot("Chest", 4.0, -2.0 * s, 8.0 * s)
        pose_rot("Head", -6.0, 0.0, -4.0 * s)
        # Left & Right leg stomp
        st = 28.0 * stride_scale
        pose_rot("Thigh_L", st * s, 0.0, 0.0)
        pose_rot("Shin_L", max(0.0, -34.0 * c) + 8.0, 0.0, 0.0)
        pose_rot("Foot_L", -12.0 * s, 0.0, 0.0)
        pose_rot("Thigh_R", -st * s, 0.0, 0.0)
        pose_rot("Shin_R", max(0.0, 34.0 * c) + 8.0, 0.0, 0.0)
        pose_rot("Foot_R", 12.0 * s, 0.0, 0.0)
        # Opposite arm swing
        pose_rot("UpperArm_L", -18.0 * s - 12.0, 0.0, -6.0)
        pose_rot("Forearm_L", -30.0 - 8.0 * s, 0.0, 0.0)
        pose_rot("UpperArm_R", 18.0 * s - 12.0, 0.0, 6.0)
        pose_rot("Forearm_R", -30.0 + 8.0 * s, 0.0, 0.0)
        apply_tail_wave(ph + 0.5, 18.0, 4.0)
        apply_wing_flap(ph, 14.0, 8.0)
        apply_tri_heads(ph, 10.0, 6.0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "Walk", act, 36)
    created_clips.append("Walk")

    # 3. RUN (24 frames, predatory charging sprint / thruster hover lean)
    act = start_clip("Run")
    for f in (1, 7, 13, 19, 24):
        t = (f - 1) / 23.0
        ph = 2.0 * math.pi * t
        s = math.sin(ph)
        c = math.cos(ph)
        pose_loc("Hips", 0.10 * s, -0.08, -0.18 * abs(c) + (0.14 if king_joe_split else 0.0))
        pose_rot("Hips", 14.0, 6.0 * s, -9.0 * s)
        pose_rot("Spine_01", stance_pitch + 14.0, -4.0 * s, 10.0 * s)
        pose_rot("Chest", 10.0, 0.0, 10.0 * s)
        pose_rot("Neck_01", -14.0, 0.0, 0.0)
        pose_rot("Head", -12.0, 0.0, -5.0 * s)
        pose_rot("Jaw", 16.0, 0.0, 0.0)
        st = 42.0 * stride_scale
        pose_rot("Thigh_L", st * s, 0.0, 0.0)
        pose_rot("Shin_L", max(0.0, -48.0 * c) + 12.0, 0.0, 0.0)
        pose_rot("Thigh_R", -st * s, 0.0, 0.0)
        pose_rot("Shin_R", max(0.0, 48.0 * c) + 12.0, 0.0, 0.0)
        pose_rot("UpperArm_L", -30.0 * s - 22.0, 0.0, -12.0)
        pose_rot("Forearm_L", -42.0, 0.0, 0.0)
        pose_rot("UpperArm_R", 30.0 * s - 22.0, 0.0, 12.0)
        pose_rot("Forearm_R", -42.0, 0.0, 0.0)
        apply_tail_wave(ph, 22.0, 5.0)
        apply_wing_flap(ph, 36.0, 10.0)
        apply_tri_heads(ph, 14.0, 12.0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "Run", act, 24)
    created_clips.append("Run")

    # 4. ATTACK LIGHT 1 (18 frames — fast right hook / claw swipe)
    act = start_clip("AttackLight1")
    keys_l1 = [
        (1,  (0, 0, 0),   (0, 0, 0),    (-10, 0, 10), (-25, 0, 0),   (-10, 0, -10), (-25, 0, 0), 4),
        (5,  (0, 0.1, -0.08), (4, 0, -28), (-25, 0, 42), (-45, 0, 0), (-15, 0, -15), (-30, 0, 0), 14),
        (9,  (0, -0.25, -0.05), (12, 0, 36), (-68, 0, -34), (-14, 0, 0), (15, 0, -25), (-40, 0, 0), 26),
        (13, (0, -0.18, -0.04), (8, 0, 26),  (-55, 0, -22), (-20, 0, 0), (8, 0, -18),  (-32, 0, 0), 14),
        (18, (0, 0, 0),   (0, 0, 0),    (-10, 0, 10), (-25, 0, 0),   (-10, 0, -10), (-25, 0, 0), 4),
    ]
    for f, hloc, chest_r, uar, far, ual, fal, jaw_a in keys_l1:
        pose_loc("Hips", *hloc)
        pose_rot("Spine_01", stance_pitch + chest_r[0] * 0.5, 0, chest_r[2] * 0.5)
        pose_rot("Chest", *chest_r)
        pose_rot("Head", -chest_r[0] * 0.4, 0, -chest_r[2] * 0.5)
        pose_rot("Jaw", jaw_a, 0, 0)
        pose_rot("UpperArm_R", *uar)
        pose_rot("Forearm_R", *far)
        pose_rot("UpperArm_L", *ual)
        pose_rot("Forearm_L", *fal)
        apply_tail_wave(f * 0.25, 14.0, 2.0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "AttackLight1", act, 18)
    created_clips.append("AttackLight1")

    # 5. ATTACK LIGHT 2 (20 frames — sweeping left cross slash)
    act = start_clip("AttackLight2")
    keys_l2 = [
        (1,  (0, 0, 0),      (0, 0, 0),     (-10, 0, -10), (-25, 0, 0), (-10, 0, 10), (-25, 0, 0), 4),
        (6,  (0, 0.12, -0.1), (6, 0, 32),   (-28, 0, -48), (-48, 0, 0), (10, 0, 20),  (-35, 0, 0), 18),
        (11, (0, -0.28, -0.06), (14, 0, -40), (-74, 0, 38), (-12, 0, 0), (18, 0, 28), (-42, 0, 0), 30),
        (15, (0, -0.16, -0.04), (8, 0, -24), (-56, 0, 22), (-22, 0, 0), (10, 0, 18),  (-34, 0, 0), 16),
        (20, (0, 0, 0),      (0, 0, 0),     (-10, 0, -10), (-25, 0, 0), (-10, 0, 10), (-25, 0, 0), 4),
    ]
    for f, hloc, chest_r, ual, fal, uar, far, jaw_a in keys_l2:
        pose_loc("Hips", *hloc)
        pose_rot("Spine_01", stance_pitch + chest_r[0] * 0.5, 0, chest_r[2] * 0.5)
        pose_rot("Chest", *chest_r)
        pose_rot("Head", -chest_r[0] * 0.4, 0, -chest_r[2] * 0.5)
        pose_rot("Jaw", jaw_a, 0, 0)
        pose_rot("UpperArm_L", *ual)
        pose_rot("Forearm_L", *fal)
        pose_rot("UpperArm_R", *uar)
        pose_rot("Forearm_R", *far)
        apply_tail_wave(f * 0.25 + 1.0, 16.0, 2.0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "AttackLight2", act, 20)
    created_clips.append("AttackLight2")

    # 6. ATTACK HEAVY (28 frames — windup overhead double slam / shoulder ram)
    act = start_clip("AttackHeavy")
    heavy_frames = [
        (1,  (0, 0, 0),        0,   -12, -25, 4),
        (8,  (0, 0.28, 0.10), -22, -118, -32, 34),
        (14, (0, -0.45, -0.28), 32, -48, -18, 42),
        (20, (0, -0.35, -0.24), 26, -42, -22, 22),
        (28, (0, 0, 0),        0,   -12, -25, 4),
    ]
    for f, hloc, sp_x, ua_x, fa_x, jaw_a in heavy_frames:
        pose_loc("Hips", *hloc)
        pose_rot("Spine_01", stance_pitch + sp_x * 0.5, 0, 0)
        pose_rot("Spine_02", sp_x * 0.4, 0, 0)
        pose_rot("Chest", sp_x * 0.6, 0, 0)
        pose_rot("Head", -sp_x * 0.35, 0, 0)
        pose_rot("Jaw", jaw_a, 0, 0)
        pose_rot("UpperArm_L", ua_x, 0, -14)
        pose_rot("Forearm_L", fa_x, 0, 0)
        pose_rot("UpperArm_R", ua_x, 0, 14)
        pose_rot("Forearm_R", fa_x, 0, 0)
        pose_rot("Thigh_L", -sp_x * 0.4, 0, 0)
        pose_rot("Shin_L", max(0.0, sp_x * 0.8), 0, 0)
        pose_rot("Thigh_R", -sp_x * 0.4, 0, 0)
        pose_rot("Shin_R", max(0.0, sp_x * 0.8), 0, 0)
        apply_tail_wave(f * 0.22, 20.0, 6.0)
        apply_wing_flap(f * 0.3, 32.0, 12.0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "AttackHeavy", act, 28)
    created_clips.append("AttackHeavy")

    # 7. TAIL SWIPE (30 frames — full 360° hip-driven spinning tail whip / King Joe spinning lariat)
    act = start_clip("TailSwipe")
    swipe_k = [
        (1,  0.0,   0.0,   0.0),
        (7, -38.0, -0.12, -25.0),
        (13, 125.0, -0.18, 48.0),
        (19, 270.0, -0.14, 34.0),
        (25, 345.0, -0.05, 10.0),
        (30, 360.0,  0.0,   0.0),
    ]
    for f, yaw, hz, tail_lag in swipe_k:
        pose_loc("Hips", 0.0, 0.0, hz)
        pose_rot("Hips", 8.0 if 7 <= f <= 22 else 0.0, 0.0, yaw)
        pose_rot("Spine_01", stance_pitch + 10.0, 0.0, -tail_lag * 0.25)
        pose_rot("Chest", 8.0, 0.0, -tail_lag * 0.35)
        pose_rot("UpperArm_L", -35.0, 0.0, -52.0 if 9 <= f <= 22 else -10.0)
        pose_rot("UpperArm_R", -35.0, 0.0, 52.0 if 9 <= f <= 22 else 10.0)
        pose_rot("Jaw", 28.0 if 10 <= f <= 20 else 4.0, 0.0, 0.0)
        for i, bn in enumerate(tail_bones):
            pose_rot(bn, -4.0, 0.0, tail_lag * (0.55 + 0.16 * i))
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "TailSwipe", act, 30)
    created_clips.append("TailSwipe")

    # 8. JUMP (26 frames — crouch, launch tuck, hang, heavy landing)
    act = start_clip("Jump")
    jump_k = [
        (1,  0.0,   0,   0,  -12, 0),
        (6, -0.45,  24,  48, -28, 12),
        (13, 0.72, -32,  58, -82, 24),
        (19, 0.35, -18,  34, -55, 14),
        (22,-0.38,  22,  44, -22, 8),
        (26, 0.0,   0,   0,  -12, 0),
    ]
    for f, hz, th_x, sh_x, ua_x, jaw_a in jump_k:
        pose_loc("Hips", 0.0, 0.0, hz)
        pose_rot("Spine_01", stance_pitch + (14.0 if hz < -0.1 else -6.0), 0, 0)
        pose_rot("Thigh_L", th_x, 0, 0); pose_rot("Shin_L", sh_x, 0, 0)
        pose_rot("Thigh_R", th_x, 0, 0); pose_rot("Shin_R", sh_x, 0, 0)
        pose_rot("UpperArm_L", ua_x, 0, -24); pose_rot("UpperArm_R", ua_x, 0, 24)
        pose_rot("Jaw", jaw_a, 0, 0)
        apply_wing_flap(f * 0.4, 42.0, 12.0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "Jump", act, 26)
    created_clips.append("Jump")

    # 9. AIR KICK (22 frames — iconic tokusatsu flying dropkick / seismic stomp)
    act = start_clip("AirKick")
    for f, hz, hx, legs_x, arms_x in [
        (1,  0.25,  0,  -15, -35),
        (6,  0.55, -24, -48, -75),
        (12, 0.42, -55, -72, -95),
        (17, 0.20, -32, -40, -60),
        (22, 0.0,   0,   0,  -12),
    ]:
        pose_loc("Hips", 0.0, -0.18 if f == 12 else 0.0, hz)
        pose_rot("Hips", hx, 0, 0)
        pose_rot("Thigh_L", legs_x, 0, 0); pose_rot("Shin_L", 12.0, 0, 0)
        pose_rot("Thigh_R", legs_x, 0, 0); pose_rot("Shin_R", 12.0, 0, 0)
        pose_rot("UpperArm_L", arms_x, 0, -32); pose_rot("UpperArm_R", arms_x, 0, 32)
        pose_rot("Jaw", 28.0 if 6 <= f <= 16 else 4.0, 0, 0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "AirKick", act, 22)
    created_clips.append("AirKick")

    # 10. GRAB START (16 frames — forward grapple lunge)
    act = start_clip("GrabStart")
    for f, hy, hz, ua_x, ua_z in [
        (1,   0.0,   0.0,  -12, 10),
        (5,   0.15, -0.16, -42, 34),
        (10, -0.35, -0.10, -86, -12),
        (16, -0.15, -0.05, -72, -8),
    ]:
        pose_loc("Hips", 0.0, hy, hz)
        pose_rot("Spine_01", stance_pitch + 14.0, 0, 0)
        pose_rot("UpperArm_L", ua_x, 0, -ua_z); pose_rot("Forearm_L", -28, 0, 0)
        pose_rot("UpperArm_R", ua_x, 0, ua_z); pose_rot("Forearm_R", -28, 0, 0)
        pose_rot("Jaw", 22.0 if f == 10 else 6.0, 0, 0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "GrabStart", act, 16)
    created_clips.append("GrabStart")

    # 11. GRAB HOLD (30 frames loop — straining overhead hoist of building/foe)
    act = start_clip("GrabHold")
    for f in (1, 10, 16, 24, 30):
        ph = 2.0 * math.pi * (f - 1) / 29.0
        strain = math.sin(ph)
        pose_loc("Hips", 0.0, 0.0, -0.18 - 0.04 * strain)
        pose_rot("Spine_01", stance_pitch - 6.0 + 2.5 * strain, 0, 0)
        pose_rot("Chest", -10.0 + 3.0 * strain, 0, 0)
        pose_rot("UpperArm_L", -124.0 + 5.0 * strain, 0, -16.0)
        pose_rot("Forearm_L", -24.0, 0, 0)
        pose_rot("UpperArm_R", -124.0 + 5.0 * strain, 0, 16.0)
        pose_rot("Forearm_R", -24.0, 0, 0)
        pose_rot("Thigh_L", -14.0, 0, 0); pose_rot("Shin_L", 26.0, 0, 0)
        pose_rot("Thigh_R", -14.0, 0, 0); pose_rot("Shin_R", 26.0, 0, 0)
        pose_rot("Jaw", 16.0 + 5.0 * strain, 0, 0)
        apply_tail_wave(ph, 10.0, 3.0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "GrabHold", act, 30)
    created_clips.append("GrabHold")

    # 12. THROW (24 frames — explosive forward heave release at f10)
    act = start_clip("Throw")
    for f, hy, hz, sp_x, ua_x, jaw_a in [
        (1,   0.10, -0.18, -14, -125, 16),
        (6,   0.26, -0.12, -26, -142, 32),
        (11, -0.42, -0.22,  32,  -46, 44),
        (17, -0.22, -0.10,  18,  -36, 18),
        (24,  0.0,   0.0,    0,  -12,  4),
    ]:
        pose_loc("Hips", 0.0, hy, hz)
        pose_rot("Spine_01", stance_pitch + sp_x * 0.5, 0, 0)
        pose_rot("Chest", sp_x * 0.65, 0, 0)
        pose_rot("UpperArm_L", ua_x, 0, -12); pose_rot("Forearm_L", -18, 0, 0)
        pose_rot("UpperArm_R", ua_x, 0, 12); pose_rot("Forearm_R", -18, 0, 0)
        pose_rot("Jaw", jaw_a, 0, 0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "Throw", act, 24)
    created_clips.append("Throw")

    # 13. BLOCK (20 frames loop — braced crossed forearms guard)
    act = start_clip("Block")
    for f in (1, 10, 20):
        br = math.sin(2.0 * math.pi * (f - 1) / 19.0)
        pose_loc("Hips", 0.0, 0.14, -0.26 - 0.03 * br)
        pose_rot("Spine_01", stance_pitch + 12.0, 0, 0)
        pose_rot("Chest", 10.0, 0, 0)
        pose_rot("Head", 16.0, 0, 0)
        pose_rot("UpperArm_L", -68.0, 0, 32.0)
        pose_rot("Forearm_L", -64.0, 0, 24.0)
        pose_rot("UpperArm_R", -68.0, 0, -32.0)
        pose_rot("Forearm_R", -64.0, 0, -24.0)
        pose_rot("Thigh_L", -18.0, 0, 0); pose_rot("Shin_L", 34.0, 0, 0)
        pose_rot("Thigh_R", -18.0, 0, 0); pose_rot("Shin_R", 34.0, 0, 0)
        apply_tail_wave(f * 0.2, 6.0, 2.0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "Block", act, 20)
    created_clips.append("Block")

    # 14. HIT REACT (14 frames — snappy recoil stagger)
    act = start_clip("HitReact")
    for f, hy, sp_x, hd_x, ua_z, jaw_a in [
        (1,  0.0,   0,   0,  10,  4),
        (4,  0.34, -26, -24, 48, 42),
        (9,  0.22, -16, -14, 32, 24),
        (14, 0.0,   0,   0,  10,  4),
    ]:
        pose_loc("Hips", 0.0, hy, -0.08 if f == 4 else 0.0)
        pose_rot("Spine_01", stance_pitch + sp_x * 0.5, 0, 0)
        pose_rot("Chest", sp_x * 0.6, 0, 8.0 if f == 4 else 0.0)
        pose_rot("Head", hd_x, 0, 0)
        pose_rot("Jaw", jaw_a, 0, 0)
        pose_rot("UpperArm_L", -20, 0, -ua_z)
        pose_rot("UpperArm_R", -20, 0, ua_z)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "HitReact", act, 14)
    created_clips.append("HitReact")

    # 15. KNOCKDOWN (42 frames — back slam + recovery; King Joe hover-split recovery!)
    act = start_clip("Knockdown")
    loc_bones_kd = ["Hips"] + (["KJ_Unit1", "KJ_Unit2", "KJ_Unit3", "Shin_L", "Shin_R"] if king_joe_split else [])
    kd_frames = [
        (1,  0.0,   0.0,   0.0,   0),
        (8,  0.55,  0.32, -48.0, 38),
        (15, 0.95, -1.65, -86.0, 26),
        (24, 0.95, -1.65, -86.0, 14),
        (33, 0.35, -0.55, -24.0, 12),
        (42, 0.0,   0.0,   0.0,   4),
    ]
    for f, hy, hz, rx, jaw_a in kd_frames:
        pose_loc("Hips", 0.0, hy, hz)
        pose_rot("Hips", rx, 0, 0)
        pose_rot("Chest", -14.0 if f in (8, 15) else 0.0, 0, 0)
        pose_rot("Jaw", jaw_a, 0, 0)
        pose_rot("UpperArm_L", -30.0, 0, -55.0 if 8 <= f <= 24 else -10.0)
        pose_rot("UpperArm_R", -30.0, 0, 55.0 if 8 <= f <= 24 else 10.0)
        # King Joe hover-split recovery pulse at f33!
        if king_joe_split:
            sep = 0.55 if f == 33 else 0.0
            pose_loc("KJ_Unit1", 0.0, 0.0, sep * 1.4)
            pose_loc("KJ_Unit2", 0.0, -sep * 0.4, sep * 0.7)
            pose_loc("KJ_Unit3", 0.0, sep * 0.4, 0.0)
            pose_loc("Shin_L", 0.0, 0.0, -sep * 0.5)
            pose_loc("Shin_R", 0.0, 0.0, -sep * 0.5)
        key_all(f, core_bones, include_loc=loc_bones_kd)
    _finalize_action_to_nla(arm_obj, "Knockdown", act, 42)
    created_clips.append("Knockdown")

    # 16. BEAM CHARGE (24 frames — braced stance, head drawn back, jaw opening)
    act = start_clip("BeamCharge")
    for f, hz, sp_x, nk_x, jaw_a, arm_z in [
        (1,   0.0,    0,   0,   6, 12),
        (10, -0.22, -12, -16,  24, 34),
        (18, -0.28, -20, -24,  44, 48),
        (24, -0.24, -14, -18,  52, 42),
    ]:
        pose_loc("Hips", 0.0, 0.14 if f > 1 else 0.0, hz)
        pose_rot("Spine_01", stance_pitch + sp_x * 0.5, 0, 0)
        pose_rot("Chest", sp_x * 0.7, 0, 0)
        pose_rot("Neck_01", nk_x * 0.6, 0, 0)
        pose_rot("Head", nk_x * 0.5, 0, 0)
        pose_rot("Jaw", jaw_a, 0, 0)
        pose_rot("UpperArm_L", -18, 0, -arm_z); pose_rot("Forearm_L", -38, 0, 0)
        pose_rot("UpperArm_R", -18, 0, arm_z); pose_rot("Forearm_R", -38, 0, 0)
        pose_rot("Thigh_L", -12, 0, 0); pose_rot("Shin_L", 22, 0, 0)
        pose_rot("Thigh_R", -12, 0, 0); pose_rot("Shin_R", 22, 0, 0)
        apply_tail_wave(f * 0.3, 8.0, 2.0)
        apply_tri_heads(f * 0.3, 18.0, jaw_a)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "BeamCharge", act, 24)
    created_clips.append("BeamCharge")

    # 17. BEAM FIRE (36 frames loop — forward thrust recoil + jaw locked wide open)
    act = start_clip("BeamFire")
    for f in (1, 7, 13, 19, 25, 31, 36):
        vib = math.sin(f * 1.4)
        pose_loc("Hips", 0.0, 0.12 + 0.03 * vib, -0.20)
        pose_rot("Spine_01", stance_pitch + 14.0 + 1.5 * vib, 0, 0)
        pose_rot("Chest", 10.0 + 2.0 * vib, 0, 0)
        pose_rot("Neck_01", -10.0, 0, 0)
        pose_rot("Head", -8.0 + 1.5 * vib, 0, 0)
        pose_rot("Jaw", 54.0 + 3.0 * vib, 0, 0)
        pose_rot("UpperArm_L", -26.0, 0, -44.0)
        pose_rot("Forearm_L", -35.0, 0, 0)
        pose_rot("UpperArm_R", -26.0, 0, 44.0)
        pose_rot("Forearm_R", -35.0, 0, 0)
        pose_rot("Thigh_L", -14.0, 0, 0); pose_rot("Shin_L", 26.0, 0, 0)
        pose_rot("Thigh_R", -14.0, 0, 0); pose_rot("Shin_R", 26.0, 0, 0)
        apply_tail_wave(f * 0.4, 10.0, 3.0)
        apply_tri_heads(f * 0.35, 22.0, 52.0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "BeamFire", act, 36)
    created_clips.append("BeamFire")

    # 18. RAGE ULTIMATE (60 frames — Nuclear Pulse OR King Joe 4-Module Separation Barrage!)
    act = start_clip("RageUltimate")
    if king_joe_split:
        # ICONIC KING JOE / AUREUS-07 QUAD-MODULE SEPARATION BARRAGE!
        # Phase 1 (f1-f16): Flash charge & detach all 4 spacecraft modules upward
        # Phase 2 (f16-f44): 4 pods orbit outward in combat formation firing converged beams
        # Phase 3 (f44-f60): Magnetic mid-air recombination & Orbital Meteor Stomp!
        sep_loc_bones = ["Hips", "KJ_Unit1", "KJ_Unit2", "KJ_Unit3", "KJ_Unit4", "Shin_L", "Shin_R"]
        ult_steps = [
            # (frame, hips_z, u1_loc, u1_rot, u2_loc, u2_rot, u3_loc, u3_rot, u4_loc, u4_rot)
            (1,  0.0,  (0, 0, 0),       (0, 0, 0),    (0, 0, 0),       (0, 0, 0),    (0, 0, 0),       (0, 0, 0),    (0, 0, 0),        (0, 0, 0)),
            (8, -0.25, (0, 0, 0.25),    (0, 0, 0),    (0, 0, 0.10),    (0, 0, 0),    (0, 0, -0.05),   (0, 0, 0),    (0, 0, 0),        (0, 0, 0)),
            (16, 0.65, (0.0, -1.6, 2.2), (18, 0, 0),   (2.1, -0.6, 1.3), (12, -22, -35), (-2.1, -0.6, 0.9), (12, 22, 35), (0.0, 1.6, 0.35), (-18, 0, 180)),
            (26, 0.90, (1.9, -1.1, 2.5), (20, -18,-55), (1.3, 1.5, 1.6),  (16, -24,-125), (-1.9, 0.9, 1.2),  (14, 18, 125), (-1.3,-1.4, 0.65), (16, 16, 45)),
            (36, 0.90, (1.5, 1.4, 2.4),  (18, -14,-135),(-1.6, 1.2, 1.6), (14, 20, 135),  (-1.4,-1.5, 1.2),  (16, 18, 42),  (1.5, -1.3, 0.65), (18,-18,-45)),
            (46, 1.35, (0.0, 0.0, 0.75), (0, 0, 0),    (0.0, 0.0, 0.38), (0, 0, 0),    (0.0, 0.0, 0.12), (0, 0, 0),    (0.0, 0.0, 0.0),  (0, 0, 0)),
            (52,-0.42, (0, 0, 0),       (0, 0, 0),    (0, 0, 0),       (0, 0, 0),    (0, 0, 0),       (0, 0, 0),    (0, 0, 0),        (0, 0, 0)),
            (60, 0.0,  (0, 0, 0),       (0, 0, 0),    (0, 0, 0),       (0, 0, 0),    (0, 0, 0),       (0, 0, 0),    (0, 0, 0),        (0, 0, 0)),
        ]
        for f, hz, u1l, u1r, u2l, u2r, u3l, u3r, u4l, u4r in ult_steps:
            pose_loc("Hips", 0.0, 0.0, hz)
            pose_loc("KJ_Unit1", *u1l); pose_rot("KJ_Unit1", *u1r)
            pose_loc("KJ_Unit2", *u2l); pose_rot("KJ_Unit2", *u2r)
            pose_loc("KJ_Unit3", *u3l); pose_rot("KJ_Unit3", *u3r)
            pose_loc("KJ_Unit4", *u4l); pose_rot("KJ_Unit4", *u4r)
            # Tuck arms cleanly into Solar Cruiser Unit 2 during orbital flight
            tuck = 1.0 if 16 <= f <= 36 else 0.0
            pose_rot("UpperArm_L", -15.0 * tuck, 0.0, -75.0 * tuck)
            pose_rot("UpperArm_R", -15.0 * tuck, 0.0, 75.0 * tuck)
            # Detach Shin_L/Shin_R into Unit 4 carrier flight formation (compensating for KJ_Unit3 offset)
            s_off = (u4l[0] - u3l[0], u4l[1] - u3l[1], u4l[2] - u3l[2])
            pose_loc("Shin_L", *s_off); pose_rot("Shin_L", *u4r)
            pose_loc("Shin_R", *s_off); pose_rot("Shin_R", *u4r)
            if f == 52:
                pose_rot("Spine_01", 18.0, 0, 0)
                pose_rot("Thigh_L", -20.0, 0, 0); pose_rot("Shin_L", 38.0, 0, 0)
                pose_rot("Thigh_R", -20.0, 0, 0); pose_rot("Shin_R", 38.0, 0, 0)
            key_all(f, core_bones, include_loc=sep_loc_bones)
    else:
        # Organic / Standard Kaiju Meltdown Shockwave / Cataclysmic Burst
        for f, hz, sp_x, ua_x, ua_z, jaw_a in [
            (1,   0.0,    0,  -12, 12,  6),
            (14, -0.36,  24,  -62, -26, 18),  # crouch coil inward
            (24,  0.18, -28,  -42,  68, 60),  # EXPLOSIVE NUCLEAR PULSE ERUPTION!
            (38,  0.14, -24,  -36,  62, 56),  # sustained blast roar
            (50, -0.10,  -8,  -20,  28, 22),
            (60,  0.0,    0,  -12,  12,  6),
        ]:
            pose_loc("Hips", 0.0, 0.0, hz)
            pose_rot("Spine_01", stance_pitch + sp_x * 0.5, 0, 0)
            pose_rot("Chest", sp_x * 0.75, 0, 0)
            pose_rot("Neck_01", sp_x * 0.65, 0, 0)
            pose_rot("Head", sp_x * 0.55, 0, 0)
            pose_rot("Jaw", jaw_a, 0, 0)
            pose_rot("UpperArm_L", ua_x, 0, -ua_z)
            pose_rot("Forearm_L", -24, 0, 0)
            pose_rot("UpperArm_R", ua_x, 0, ua_z)
            pose_rot("Forearm_R", -24, 0, 0)
            apply_tail_wave(f * 0.35, 24.0, 8.0)
            apply_wing_flap(f * 0.35, 48.0, 15.0)
            apply_tri_heads(f * 0.35, 28.0, jaw_a)
            key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "RageUltimate", act, 60)
    created_clips.append("RageUltimate")

    # 19. ROAR (48 frames — iconic intimidation skyward roar)
    act = start_clip("Roar")
    for f, hz, sp_x, hd_x, jaw_a, ua_z in [
        (1,   0.0,    0,   0,   6, 10),
        (10, -0.18,  14,  10,  16, 18),
        (20,  0.10, -24, -28,  58, 52),
        (34,  0.08, -20, -24,  52, 46),
        (48,  0.0,    0,   0,   6, 10),
    ]:
        pose_loc("Hips", 0.0, 0.0, hz)
        pose_rot("Spine_01", stance_pitch + sp_x * 0.5, 0, 0)
        pose_rot("Chest", sp_x * 0.65, 0, 0)
        pose_rot("Neck_01", hd_x * 0.55, 0, 0)
        pose_rot("Head", hd_x * 0.65, 0, 0)
        pose_rot("Jaw", jaw_a, 0, 0)
        pose_rot("UpperArm_L", -28, 0, -ua_z)
        pose_rot("UpperArm_R", -28, 0, ua_z)
        apply_tail_wave(f * 0.25, 16.0, 4.0)
        apply_wing_flap(f * 0.22, 34.0, 12.0)
        apply_tri_heads(f * 0.25, 22.0, jaw_a)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "Roar", act, 48)
    created_clips.append("Roar")

    # 20. VICTORY (60 frames — triumphant stomp, raised arms, skyward roar)
    act = start_clip("Victory")
    for f, hz, st_r, sp_x, ua_x, jaw_a in [
        (1,   0.0,    0,   0,  -12,  6),
        (12,  0.08,  38,   6,  -30, 14),  # right foot raise
        (18, -0.22,   0,  10,  -45, 22),  # seismic stomp!
        (30,  0.14,   0, -24, -118, 56),  # triumph roar arms skyward!
        (46,  0.10,   0, -20, -108, 48),
        (60,  0.0,    0,  -6,  -35, 12),
    ]:
        pose_loc("Hips", 0.0, 0.0, hz)
        pose_rot("Thigh_R", st_r, 0, 0); pose_rot("Shin_R", -st_r * 0.7, 0, 0)
        pose_rot("Spine_01", stance_pitch + sp_x * 0.5, 0, 0)
        pose_rot("Chest", sp_x * 0.7, 0, 0)
        pose_rot("Head", sp_x * 0.8, 0, 0)
        pose_rot("Jaw", jaw_a, 0, 0)
        pose_rot("UpperArm_L", ua_x, 0, -28)
        pose_rot("UpperArm_R", ua_x, 0, 28)
        apply_tail_wave(f * 0.22, 18.0, 5.0)
        apply_wing_flap(f * 0.22, 38.0, 15.0)
        apply_tri_heads(f * 0.22, 20.0, jaw_a)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "Victory", act, 60)
    created_clips.append("Victory")

    # 21. DEFEAT (54 frames — staggering knee drop & dramatic collapse)
    act = start_clip("Defeat")
    for f, hy, hz, rx, sp_x, jaw_a in [
        (1,   0.0,   0.0,   0.0,  0.0,  8),
        (12,  0.22, -0.35, -8.0, 18.0, 32),
        (24,  0.12, -0.95, 16.0, 34.0, 24),
        (38, -0.35, -1.72, 78.0, 22.0, 18),
        (54, -0.45, -1.82, 86.0, 16.0, 12),
    ]:
        pose_loc("Hips", 0.0, hy, hz)
        pose_rot("Hips", rx, 0, 12.0 if f >= 38 else 0.0)
        pose_rot("Spine_01", stance_pitch + sp_x * 0.5, 0, 0)
        pose_rot("Chest", sp_x * 0.6, 0, 0)
        pose_rot("Head", sp_x * 0.4, 0, 14.0 if f >= 38 else 0.0)
        pose_rot("Jaw", jaw_a, 0, 0)
        pose_rot("UpperArm_L", -15.0, 0, -45.0 if f >= 24 else -15.0)
        pose_rot("UpperArm_R", -15.0, 0, 45.0 if f >= 24 else 15.0)
        pose_rot("Thigh_L", -35.0 if f >= 24 else -10.0, 0, 0)
        pose_rot("Shin_L", 65.0 if f >= 24 else 18.0, 0, 0)
        pose_rot("Thigh_R", -28.0 if f >= 24 else -10.0, 0, 0)
        pose_rot("Shin_R", 55.0 if f >= 24 else 18.0, 0, 0)
        key_all(f, core_bones)
    _finalize_action_to_nla(arm_obj, "Defeat", act, 54)
    created_clips.append("Defeat")

    reset_pose()
    bpy.ops.object.mode_set(mode="OBJECT")
    return created_clips


# =============================================================================
# 7. CANONICAL GLTF 2.0 EXPORT & BINARY TELEMETRY INSPECTOR
# =============================================================================


def inspect_glb(glb_path: str) -> Dict[str, object]:
    """Read glTF 2.0 binary JSON chunk and return geometry/rig/anim/texture telemetry."""
    file_size = os.path.getsize(glb_path)
    with open(glb_path, "rb") as f:
        magic, version, length = struct.unpack("<4sII", f.read(12))
        if magic != b"glTF":
            raise ValueError(f"Not a valid GLB: {glb_path}")
        chunk_len, chunk_type = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(chunk_len).decode("utf-8"))

    accessors = gltf.get("accessors", [])
    total_tris = 0
    y_min, y_max = 1e9, -1e9
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if "indices" in prim:
                total_tris += accessors[prim["indices"]]["count"] // 3
            pos_idx = prim.get("attributes", {}).get("POSITION")
            if pos_idx is not None:
                acc = accessors[pos_idx]
                if "min" in acc and "max" in acc:
                    y_min = min(y_min, acc["min"][1])
                    y_max = max(y_max, acc["max"][1])

    nodes = gltf.get("nodes", [])
    node_names = [n.get("name", "") for n in nodes]
    sockets = sorted([n for n in node_names if n.startswith("Socket_") or n.startswith("KJ_Unit")])
    bones = sum(len(s.get("joints", [])) for s in gltf.get("skins", []))
    anims = [a.get("name", "") for a in gltf.get("animations", [])]

    return {
        "file_size_kb": round(file_size / 1024.0, 1),
        "file_size_mb": round(file_size / (1024.0 * 1024.0), 2),
        "tris": total_tris,
        "bones": bones,
        "animation_count": len(anims),
        "animations": anims,
        "sockets": sockets,
        "materials": len(gltf.get("materials", [])),
        "images": len(gltf.get("images", [])),
        "y_min": round(y_min, 3) if y_min < 1e8 else 0.0,
        "height": round(y_max - y_min, 3) if y_max > -1e8 else 0.0,
    }


def export_titan_glb(
    out_path: str,
    arm_obj: bpy.types.Object,
    mesh_objs: Sequence[bpy.types.Object],
    sockets: Optional[Dict[str, bpy.types.Object]] = None,
    image_format: str = "AUTO",
) -> Dict[str, object]:
    """Export rigged, PBR-textured, NLA-animated Titan to a self-contained `.glb`."""
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    ensure_object_mode()

    # Validate & triangulate all exported meshes cleanly so glTF exporter computes crisp tangents with zero warnings
    for mobj in mesh_objs:
        if mobj and mobj.type == "MESH":
            bm = bmesh.new()
            bm.from_mesh(mobj.data)
            bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
            bm.to_mesh(mobj.data)
            bm.free()
            mobj.data.validate(verbose=False, clean_customdata=False)
            mobj.data.update()

    # Select only the exportable hierarchy (armature + meshes + sockets)
    export_list = [arm_obj] + list(mesh_objs) + (list(sockets.values()) if sockets else [])
    select_only(export_list, active=arm_obj)

    # Ensure all NLA tracks are unmuted? Actually in Blender glTF NLA_TRACKS mode,
    # unmuting or keeping strips works, let's keep action=None and export_nla_strips=True.
    if arm_obj.animation_data:
        arm_obj.animation_data.action = None
        for tr in arm_obj.animation_data.nla_tracks:
            tr.mute = False

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials="EXPORT",
        export_image_format=image_format,
        export_image_quality=90,
        export_skins=True,
        export_all_influences=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_bake_animation=True,
        export_frame_step=1,
        export_optimize_animation_size=True,
        export_reset_pose_bones=True,
        export_lights=False,
        export_cameras=False,
    )

    stats = inspect_glb(out_path)
    print(f"[common_rig] Exported {out_path} -> {stats['tris']} tris, {stats['bones']} bones, "
          f"{stats['animation_count']} anims, {stats['images']} imgs, "
          f"{stats['file_size_mb']} MB, H={stats['height']}u (y_min={stats['y_min']})")
    return stats


# =============================================================================
# 8. STUDIO 4-VIEW QA RENDERER (ZERO EXTERNAL DEPS, BITMAP FONT + TELEMETRY)
# =============================================================================

_FONT_5X7: Dict[str, List[str]] = {
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    "C": ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
    "D": ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    "G": ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
    "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    "I": ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
    "J": ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
    "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    "Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    "W": ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
    "X": ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
    "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    "0": ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
    "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    "6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
    "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
    ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
    ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
    "|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
    "_": ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
    "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
    ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
    " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
}


def _stamp_text(
    canvas: np.ndarray,
    text: str,
    x0: int,
    y_top: int,
    scale: int = 2,
    color: Tuple[float, float, float] = (0.94, 0.96, 1.0),
) -> None:
    """Draw crisp bitmap text onto an RGBA float32 canvas (origin bottom-left like Blender)."""
    h, w, _ = canvas.shape
    cx = x0
    for ch in text.upper():
        glyph = _FONT_5X7.get(ch, _FONT_5X7[" "])
        for r_idx, row in enumerate(glyph):
            for c_idx, bit in enumerate(row):
                if bit == "1":
                    py0 = h - 1 - (y_top + r_idx * scale)
                    px0 = cx + c_idx * scale
                    for sy in range(scale):
                        for sx in range(scale):
                            py = py0 - sy
                            px = px0 + sx
                            if 0 <= py < h and 0 <= px < w:
                                canvas[py, px, 0:3] = color
                                canvas[py, px, 3] = 1.0
        cx += 6 * scale


def render_qa_sheet(
    glb_path: str,
    out_png_path: str,
    title: str = "TITAN QA",
    panel_res: Tuple[int, int] = (720, 480),
    samples: int = 24,
    extra_copy_path: Optional[str] = None,
) -> Dict[str, object]:
    """
    Re-import the actual exported `.glb` into a clean studio 3-point lighting scene,
    render 4 views (3/4 Hero, Front, Side, Back 3/4) on RTX 3080 Cycles CUDA,
    and stitch into a crisp labeled 2x2 QA contact sheet with telemetry bar!
    """
    stats = inspect_glb(glb_path)
    os.makedirs(os.path.dirname(os.path.abspath(out_png_path)), exist_ok=True)

    reset_scene()
    scene = bpy.context.scene
    dev = enable_cycles_gpu(scene, samples=samples, use_denoising=True)
    scene.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
    scene.view_settings.exposure = 0.15

    # Re-import actual exported GLB to test exact runtime appearance
    bpy.ops.import_scene.gltf(filepath=glb_path)
    bpy.context.view_layer.update()

    # Reset any pose/animation to frame 1 rest/idle neutral for clean inspection
    for obj in bpy.data.objects:
        if obj.type == "ARMATURE":
            if obj.animation_data:
                obj.animation_data.action = None
                for tr in obj.animation_data.nla_tracks:
                    tr.mute = True
            for pb in obj.pose.bones:
                pb.location = (0, 0, 0)
                pb.rotation_euler = (0, 0, 0)
                pb.rotation_quaternion = (1, 0, 0, 0)
                pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()

    # Compute exact imported mesh bounds (exclude glTF importer's hidden bone-shape Icosphere in glTF_not_exported!)
    mesh_objs = [
        o for o in bpy.context.scene.objects
        if o.type == "MESH"
        and not o.hide_render
        and not any("not_exported" in c.name.lower() for c in o.users_collection)
    ]
    xs, ys, zs = [], [], []
    for o in mesh_objs:
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            xs.append(wc.x); ys.append(wc.y); zs.append(wc.z)
    bmin = Vector((min(xs), min(ys), min(zs)))
    bmax = Vector((max(xs), max(ys), max(zs)))
    center = 0.5 * (bmin + bmax)
    span = bmax - bmin
    radius = max(span.x, span.y, span.z) * 0.58

    # Studio dark cyclorama floor placed STRICTLY at true game ground Z = 0.0!
    ground_z = 0.0
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=radius * 5.0, depth=0.1, location=(center.x, center.y, ground_z - 0.05))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("StudioFloor")
    fbsdf = _get_bsdf(fmat)
    fbsdf.inputs["Base Color"].default_value = (0.045, 0.052, 0.068, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.34
    fbsdf.inputs["Metallic"].default_value = 0.12
    assign_material(floor, fmat)

    # Subtle radial rim ring on studio pedestal at Z = 0.0 for true grounding verification
    bpy.ops.mesh.primitive_torus_add(major_radius=max(span.x, span.y) * 0.62, minor_radius=0.035, location=(center.x, center.y, ground_z + 0.02))
    ring = bpy.context.active_object
    rmat = make_emissive_optic_material("PedestalRing", (0.12, 0.55, 0.85), strength=1.2)
    assign_material(ring, rmat)

    # Dark studio world gradient
    world = scene.world
    wnt = world.node_tree
    bg = [n for n in wnt.nodes if n.type == "BACKGROUND"][0]
    bg.inputs["Color"].default_value = (0.028, 0.036, 0.052, 1.0)
    bg.inputs["Strength"].default_value = 0.75

    # Studio 3-point lighting (warm hero key, cool fill, strong rim light + overhead softbox)
    def add_area_light(lname, loc, target, energy, color, size):
        ldata = bpy.data.lights.new(lname, type="AREA")
        ldata.energy = energy
        ldata.color = color
        ldata.size = size
        lobj = bpy.data.objects.new(lname, ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = loc
        direction = Vector(target) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return lobj

    d = max(radius * 2.8, 7.0)
    add_area_light("KeyLight",  center + Vector((-d * 0.9, -d * 1.05, d * 0.85)), center, d * d * 24.0, (1.0, 0.94, 0.86), d * 0.65)
    add_area_light("FillLight", center + Vector((d * 1.15, -d * 0.75, d * 0.45)), center, d * d * 10.5, (0.70, 0.84, 1.0), d * 0.90)
    add_area_light("RimLight",  center + Vector((d * 0.55,  d * 1.25, d * 0.95)), center, d * d * 26.0, (0.55, 0.88, 1.0), d * 0.60)
    add_area_light("BackFill",  center + Vector((-d * 0.8,  d * 1.05, d * 0.40)), center, d * d * 9.0,  (1.0, 0.82, 0.68), d * 0.75)

    # Camera
    cam_data = bpy.data.cameras.new("QACam")
    cam_data.lens = 40.0
    cam_data.clip_start = 0.1
    cam_data.clip_end = 300.0
    cam_obj = bpy.data.objects.new("QACam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    pw, ph = panel_res
    scene.render.resolution_x = pw
    scene.render.resolution_y = ph
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    # Compute ideal framing distance with generous vertical & depth margin (zero head/tail clipping!)
    cam_dist = max(span.z * 2.15, span.x * 2.25, radius * 2.65)
    cam_target = Vector((center.x, center.y * 0.30, bmin.z + span.z * 0.51))

    # Note: imported glTF in Blender faces -Y forward, +Z up
    views = [
        ("3/4 HERO",  Vector((-0.68, -0.82, 0.20)).normalized() * (cam_dist * 1.02)),
        ("FRONT",     Vector(( 0.00, -1.00, 0.08)).normalized() * (cam_dist * 1.00)),
        ("SIDE",      Vector((-1.00,  0.00, 0.08)).normalized() * (cam_dist * 1.15)),
        ("BACK 3/4",  Vector(( 0.72,  0.80, 0.22)).normalized() * (cam_dist * 1.08)),
    ]

    panels: List[np.ndarray] = []
    tmp_dir = tempfile.mkdtemp(prefix="kaiju_qa_")
    try:
        for idx, (label, offset) in enumerate(views):
            cam_obj.location = cam_target + offset
            look = cam_target - cam_obj.location
            cam_obj.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
            tmp_png = os.path.join(tmp_dir, f"view_{idx}.png")
            scene.render.filepath = tmp_png
            bpy.ops.render.render(write_still=True)

            loaded = bpy.data.images.load(tmp_png)
            arr = np.empty(pw * ph * 4, dtype=np.float32)
            loaded.pixels.foreach_get(arr)
            panels.append(arr.reshape((ph, pw, 4)))
            bpy.data.images.remove(loaded)
    finally:
        for fn in os.listdir(tmp_dir):
            try:
                os.remove(os.path.join(tmp_dir, fn))
            except OSError:
                pass
        try:
            os.rmdir(tmp_dir)
        except OSError:
            pass

    # Assemble 2x2 contact sheet + 44px bottom telemetry banner
    footer_h = 44
    W = pw * 2
    H = ph * 2 + footer_h
    sheet = np.zeros((H, W, 4), dtype=np.float32)
    sheet[:, :, 0:3] = (0.04, 0.05, 0.07)
    sheet[:, :, 3] = 1.0

    # Blender image arrays have row 0 at bottom!
    sheet[footer_h + ph : footer_h + 2 * ph, 0:pw, :] = panels[0]      # Top-Left: 3/4 Hero
    sheet[footer_h + ph : footer_h + 2 * ph, pw:W, :] = panels[1]      # Top-Right: Front
    sheet[footer_h : footer_h + ph, 0:pw, :] = panels[2]               # Bottom-Left: Side
    sheet[footer_h : footer_h + ph, pw:W, :] = panels[3]               # Bottom-Right: Back 3/4

    # Divider lines
    sheet[footer_h + ph - 1 : footer_h + ph + 1, :, 0:3] = (0.20, 0.45, 0.65)
    sheet[footer_h:, pw - 1 : pw + 1, 0:3] = (0.20, 0.45, 0.65)
    sheet[footer_h - 2 : footer_h, :, 0:3] = (0.25, 0.68, 0.92)

    # Panel badges (top-left of each quadrant)
    badge_coords = [
        ("3/4 HERO", 14, 14),
        ("FRONT", pw + 14, 14),
        ("SIDE PROFILE", 14, ph + 14),
        ("BACK 3/4", pw + 14, ph + 14),
    ]
    for lbl, bx, by in badge_coords:
        # Dark translucent pill background
        y0 = H - by - 22
        y1 = H - by + 4
        x1 = bx + len(lbl) * 12 + 16
        sheet[max(0, y0):min(H, y1), bx - 6 : min(W, x1), 0:3] *= 0.30
        _stamp_text(sheet, lbl, bx, by, scale=2, color=(0.55, 0.90, 1.0))

    # Footer telemetry banner
    telemetry = (
        f"{title} | TRIS: {stats['tris']} | BONES: {stats['bones']} | "
        f"ANIMS: {stats['animation_count']} | SIZE: {stats['file_size_mb']}MB | "
        f"H: {stats['height']}U (YMIN:{stats['y_min']}) | SOCKETS: {len(stats['sockets'])}"
    )
    _stamp_text(sheet, telemetry, 18, H - footer_h + 15, scale=2, color=(0.94, 0.96, 1.0))

    # Save via Blender native image writer
    out_img = bpy.data.images.new("QA_Sheet_Final", width=W, height=H, alpha=False)
    out_img.pixels.foreach_set(sheet.ravel())
    out_img.filepath_raw = out_png_path
    out_img.file_format = "PNG"
    out_img.save()

    if extra_copy_path:
        os.makedirs(os.path.dirname(os.path.abspath(extra_copy_path)), exist_ok=True)
        out_img.filepath_raw = extra_copy_path
        out_img.save()

    bpy.data.images.remove(out_img)
    print(f"[common_rig] Rendered 4-view QA sheet ({dev}): {out_png_path}")
    return stats
