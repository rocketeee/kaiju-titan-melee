"""
KAIJU: TITAN MELEE — Commercial-Grade Environment, Landmark & Military 3D Asset Builder
Blender 5.2.2 LTS headless Python (`bpy`) procedural PBR pipeline.

Scale convention (synced with docs/ART_AND_3D_PIPELINE.md & docs/GAME_DESIGN.md):
  1.0 world unit = 10.0 meters
  Blender coordinates: +Z up, -Y forward -> glTF export (export_yup=True): +Y up, +Z forward
  Origin (0, 0, 0) rests cleanly on ground plane (Z = 0 in Blender -> Y = 0 in glTF).

Outputs:
  public/assets/models/env/*.glb   (27 optimized PBR .glb assets)
  tools/blender/qa/env_buildings_qa.png
  tools/blender/qa/env_landmarks_qa.png
  tools/blender/qa/env_military_qa.png

Usage:
  D:\\Blender\\blender.exe --background --python tools/blender/build_city_assets.py
"""

import os
import sys
import math
import time
import json
import argparse
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "assets", "models", "env")
QA_DIR = os.path.join(PROJECT_ROOT, "tools", "blender", "qa")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Procedural Noise & Texture Synthesis (Pure NumPy -> Packed Blender Images)
# ---------------------------------------------------------------------------
def tileable_noise_2d(size: int, freq: int, seed: int) -> np.ndarray:
    """Fast smooth tileable bilinear value noise in [0, 1]."""
    rng = np.random.default_rng(seed)
    grid = rng.random((freq, freq), dtype=np.float32)
    coords = np.linspace(0.0, freq, size, endpoint=False, dtype=np.float32)
    i0 = np.floor(coords).astype(np.int32) % freq
    i1 = (i0 + 1) % freq
    t = coords - np.floor(coords)
    # Quintic smoothstep
    u = t * t * t * (t * (t * 6.0 - 15.0) + 10.0)
    gx0 = i0[None, :]
    gx1 = i1[None, :]
    gy0 = i0[:, None]
    gy1 = i1[:, None]
    ux = u[None, :]
    uy = u[:, None]
    v00 = grid[gy0, gx0]
    v10 = grid[gy0, gx1]
    v01 = grid[gy1, gx0]
    v11 = grid[gy1, gx1]
    top = v00 * (1.0 - ux) + v10 * ux
    bot = v01 * (1.0 - ux) + v11 * ux
    return (top * (1.0 - uy) + bot * uy).astype(np.float32)


def fbm_2d(size: int, base_freq: int = 4, octaves: int = 4, seed: int = 1, gain: float = 0.5) -> np.ndarray:
    """Multi-octave seamless tileable FBM in [0, 1]."""
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    freq = base_freq
    for o in range(octaves):
        acc += amp * tileable_noise_2d(size, min(freq, size // 2), seed + o * 97)
        norm += amp
        amp *= gain
        freq *= 2
    return np.clip(acc / max(norm, 1e-6), 0.0, 1.0)


def height_to_normal(height: np.ndarray, strength: float = 3.0) -> np.ndarray:
    """Convert [0,1] heightmap to tangent-space OpenGL normal RGB in [0,1]."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nz = np.ones_like(height, dtype=np.float32)
    nx = -dx
    ny = -dy
    length = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    out = np.empty((height.shape[0], height.shape[1], 3), dtype=np.float32)
    out[:, :, 0] = (nx / length) * 0.5 + 0.5
    out[:, :, 1] = (ny / length) * 0.5 + 0.5
    out[:, :, 2] = (nz / length) * 0.5 + 0.5
    return np.clip(out, 0.0, 1.0)


def _pack_image(name: str, rgb: np.ndarray, colorspace: str = "sRGB"):
    """Create and pack an RGB image into bpy.data.images from float32 (H, W, 3) array.
    IMPORTANT (Blender 5.2 LTS): Set colorspace_settings.name BEFORE foreach_set,
    then call img.update() before img.pack() so pixel data is never zeroed!
    """
    h, w, _ = rgb.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    img = bpy.data.images.new(name, width=w, height=h, alpha=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(rgba.ravel())
    img.update()
    img.pack()
    return img


def make_scalar_mat(
    name: str,
    color,
    metallic: float = 0.0,
    roughness: float = 0.5,
    emit_color=None,
    emit_strength: float = 0.0,
):
    """Lightweight glTF-ready Principled BSDF material without redundant image buffers."""
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
    bsdf.inputs["Metallic"].default_value = float(metallic)
    bsdf.inputs["Roughness"].default_value = float(roughness)
    if emit_color is not None and emit_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (emit_color[0], emit_color[1], emit_color[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = float(emit_strength)
    return mat


def make_textured_mat(
    name: str,
    base_rgb: np.ndarray,
    orm_rgb: np.ndarray = None,
    normal_rgb: np.ndarray = None,
    emit_rgb: np.ndarray = None,
    emit_strength: float = 1.8,
    roughness_fallback: float = 0.65,
    metallic_fallback: float = 0.0,
    normal_strength: float = 1.0,
):
    """Build glTF 2.0 compliant PBR material with packed numpy BaseColor/ORM/Normal/Emissive."""
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness_fallback
    bsdf.inputs["Metallic"].default_value = metallic_fallback

    # Base Color
    img_bc = _pack_image(f"{name}_bc", base_rgb, "sRGB")
    tex_bc = nt.nodes.new("ShaderNodeTexImage")
    tex_bc.image = img_bc
    nt.links.new(tex_bc.outputs["Color"], bsdf.inputs["Base Color"])

    # ORM (R=AO, G=Roughness, B=Metallic)
    if orm_rgb is not None:
        img_orm = _pack_image(f"{name}_orm", orm_rgb, "Non-Color")
        tex_orm = nt.nodes.new("ShaderNodeTexImage")
        tex_orm.image = img_orm
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    # Normal Map
    if normal_rgb is not None:
        img_nm = _pack_image(f"{name}_nm", normal_rgb, "Non-Color")
        tex_nm = nt.nodes.new("ShaderNodeTexImage")
        tex_nm.image = img_nm
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_nm.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    # Emissive
    if emit_rgb is not None and emit_strength > 0.0:
        img_em = _pack_image(f"{name}_em", emit_rgb, "sRGB")
        tex_em = nt.nodes.new("ShaderNodeTexImage")
        tex_em.image = img_em
        nt.links.new(tex_em.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = float(emit_strength)

    return mat


# ---------------------------------------------------------------------------
# Procedural Texture Generators (Architectural, Landmark, Military)
# ---------------------------------------------------------------------------
_TEX_CACHE = {}


def get_tex_pack(key: str):
    """Cache generated numpy texture arrays across scenes (fast & deterministic)."""
    if key in _TEX_CACHE:
        return _TEX_CACHE[key]
    pack = _generate_tex_pack(key)
    _TEX_CACHE[key] = pack
    return pack


def _generate_tex_pack(key: str):
    if key in ("skyscraper_intact", "skyscraper_damaged"):
        damaged = key == "skyscraper_damaged"
        sz = 512
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        cols, rows = 8, 10
        fx = (x * cols) % 1.0
        fy = (y * rows) % 1.0
        cx = np.floor(x * cols).astype(np.int32)
        cy = np.floor(y * rows).astype(np.int32)

        is_win = (fx > 0.11) & (fx < 0.89) & (fy > 0.18) & (fy < 0.88)
        is_spandrel = (fy <= 0.18) | (fy >= 0.88)
        rng = np.random.default_rng(101 if not damaged else 202)
        cell_rand = rng.random((rows, cols), dtype=np.float32)
        cell_warm = rng.random((rows, cols), dtype=np.float32)
        cell_broken = rng.random((rows, cols), dtype=np.float32)
        r_val = cell_rand[cy, cx]
        w_val = cell_warm[cy, cx]
        b_val = cell_broken[cy, cx]

        noise = fbm_2d(sz, 8, 3, 17)
        streak = fbm_2d(sz, 4, 3, 33)

        base = np.zeros((sz, sz, 3), dtype=np.float32)
        # Steel mullion / spandrel base
        base[:, :, 0] = 0.16 + 0.05 * noise
        base[:, :, 1] = 0.19 + 0.05 * noise
        base[:, :, 2] = 0.24 + 0.06 * noise
        # Spandrel band slightly darker architectural blue-grey
        base[is_spandrel] *= 0.82

        # Reflective tinted glass pane with interior blind gradient
        pane_grad = 0.65 + 0.35 * (1.0 - fy)
        glass_r = (0.10 + 0.06 * noise) * pane_grad
        glass_g = (0.18 + 0.08 * noise) * pane_grad
        glass_b = (0.28 + 0.10 * noise) * pane_grad
        base[:, :, 0] = np.where(is_win, glass_r, base[:, :, 0])
        base[:, :, 1] = np.where(is_win, glass_g, base[:, :, 1])
        base[:, :, 2] = np.where(is_win, glass_b, base[:, :, 2])

        # Lit windows
        lit_thresh = 0.56 if not damaged else 0.78
        is_lit = is_win & (r_val > lit_thresh)
        # Warm gold vs cool daylight cyan-white office lighting
        warm_col = np.array([1.0, 0.84, 0.54], dtype=np.float32)
        cool_col = np.array([0.72, 0.90, 1.0], dtype=np.float32)
        emit = np.zeros((sz, sz, 3), dtype=np.float32)
        for c in range(3):
            col_c = np.where(w_val > 0.45, warm_col[c], cool_col[c]) * (0.65 + 0.35 * (1.0 - fy))
            emit[:, :, c] = np.where(is_lit, col_c, 0.0)
            base[:, :, c] = np.where(is_lit, np.clip(base[:, :, c] * 0.4 + col_c * 0.75, 0, 1), base[:, :, c])

        if damaged:
            # Shattered dark blown-out panes + smoke scorch streaks + occasional fire glow
            shattered = is_win & (b_val < 0.42)
            base[shattered] = np.array([0.04, 0.04, 0.05], dtype=np.float32)
            emit[shattered] = 0.0
            fire_win = is_win & (b_val > 0.87)
            emit[:, :, 0] = np.where(fire_win, 1.0, emit[:, :, 0])
            emit[:, :, 1] = np.where(fire_win, 0.38, emit[:, :, 1])
            emit[:, :, 2] = np.where(fire_win, 0.08, emit[:, :, 2])
            scorch = np.clip((streak - 0.38) * 1.9, 0.0, 0.72)
            base *= (1.0 - scorch[:, :, None])

        # Heightmap -> Normal
        height = np.where(is_win, 0.15, np.where(is_spandrel, 0.72, 0.92)).astype(np.float32)
        if damaged:
            height = np.where(is_win & (b_val < 0.42), 0.0, height)
        height += noise * 0.06
        normal = height_to_normal(height, strength=3.5)

        # ORM: R=AO, G=Roughness, B=Metallic
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 0] = np.where(is_win, 0.85, 1.0)
        orm[:, :, 1] = np.where(is_win, 0.09, 0.36)
        orm[:, :, 2] = np.where(is_win, 0.18, 0.82)
        if damaged:
            shattered = is_win & (b_val < 0.42)
            orm[:, :, 1] = np.where(shattered, 0.92, np.clip(orm[:, :, 1] + 0.18 * streak, 0.08, 0.95))
            orm[:, :, 2] = np.where(shattered, 0.0, orm[:, :, 2])
        return {"base": base, "orm": orm, "normal": normal, "emit": emit, "emit_strength": 1.9}

    if key in ("office_intact", "office_damaged"):
        damaged = key == "office_damaged"
        sz = 512
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        cols, rows = 6, 7
        fx = (x * cols) % 1.0
        fy = (y * rows) % 1.0
        cx = np.floor(x * cols).astype(np.int32)
        cy = np.floor(y * rows).astype(np.int32)

        is_win = (fx > 0.14) & (fx < 0.86) & (fy > 0.24) & (fy < 0.78)
        seam = (fx < 0.03) | (fy < 0.04)
        noise = fbm_2d(sz, 8, 4, 41)
        rain = fbm_2d(sz, 16, 2, 55) * 0.35 + fbm_2d(sz, 4, 2, 61) * 0.65

        rng = np.random.default_rng(303 if not damaged else 404)
        cell_r = rng.random((rows, cols), dtype=np.float32)[cy, cx]
        cell_w = rng.random((rows, cols), dtype=np.float32)[cy, cx]
        cell_b = rng.random((rows, cols), dtype=np.float32)[cy, cx]

        # Precast warm-grey brutalist concrete
        conc = 0.44 + 0.12 * noise - 0.08 * rain
        base = np.stack([conc * 1.02, conc * 1.00, conc * 0.96], axis=-1)
        base[seam] *= 0.68
        # Dark recessed windows
        base[:, :, 0] = np.where(is_win, 0.11 + 0.04 * noise, base[:, :, 0])
        base[:, :, 1] = np.where(is_win, 0.14 + 0.04 * noise, base[:, :, 1])
        base[:, :, 2] = np.where(is_win, 0.19 + 0.05 * noise, base[:, :, 2])

        lit = is_win & (cell_r > (0.52 if not damaged else 0.78))
        emit = np.zeros((sz, sz, 3), dtype=np.float32)
        for c, (wc, cc) in enumerate([(1.0, 0.75), (0.80, 0.90), (0.48, 1.0)]):
            val = np.where(cell_w > 0.38, wc, cc) * (0.7 + 0.3 * (1.0 - fy))
            emit[:, :, c] = np.where(lit, val, 0.0)
            base[:, :, c] = np.where(lit, np.clip(base[:, :, c] * 0.35 + val * 0.7, 0, 1), base[:, :, c])

        height = np.where(is_win, 0.12, np.where(seam, 0.55, 0.85)).astype(np.float32) + noise * 0.10
        if damaged:
            cracks = np.abs(np.sin((x * 5.0 + y * 3.5 + noise * 1.8) * math.pi)) < 0.05
            base[cracks] *= 0.25
            height[cracks] = 0.05
            shat = is_win & (cell_b < 0.45)
            base[shat] = 0.05
            emit[shat] = 0.0
            scorch = np.clip((rain - 0.35) * 1.8, 0.0, 0.65)
            base *= (1.0 - scorch[:, :, None])
            fire = is_win & (cell_b > 0.88)
            emit[:, :, 0] = np.where(fire, 1.0, emit[:, :, 0])
            emit[:, :, 1] = np.where(fire, 0.36, emit[:, :, 1])
            emit[:, :, 2] = np.where(fire, 0.06, emit[:, :, 2])

        normal = height_to_normal(height, strength=3.8)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = np.where(is_win, 0.12, 0.84)
        orm[:, :, 2] = np.where(is_win, 0.14, 0.02)
        if damaged:
            orm[:, :, 1] = np.clip(orm[:, :, 1] + 0.12, 0.12, 0.96)
        return {"base": base, "orm": orm, "normal": normal, "emit": emit, "emit_strength": 1.7}

    if key in ("historic_intact", "historic_damaged"):
        damaged = key == "historic_damaged"
        sz = 512
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        noise = fbm_2d(sz, 8, 4, 71)
        # Running-bond brick & sandstone ashlar courses
        brick_rows = 24
        brick_cols = 10
        by = (y * brick_rows) % 1.0
        row_id = np.floor(y * brick_rows).astype(np.int32)
        bx = ((x * brick_cols) + 0.5 * (row_id % 2)) % 1.0
        mortar = (by < 0.10) | (bx < 0.06)

        # Arched heritage windows
        wcols, wrows = 4, 4
        fx = (x * wcols) % 1.0
        fy = (y * wrows) % 1.0
        cx = np.floor(x * wcols).astype(np.int32)
        cy = np.floor(y * wrows).astype(np.int32)
        dx_w = (fx - 0.5) / 0.26
        dy_w = (fy - 0.62) / 0.22
        in_rect = (np.abs(fx - 0.5) < 0.26) & (fy > 0.18) & (fy <= 0.62)
        in_arch = (fy > 0.62) & ((dx_w * dx_w + dy_w * dy_w) < 1.0)
        is_win = in_rect | in_arch
        # Mullion cross inside window
        is_mullion = is_win & ((np.abs(fx - 0.5) < 0.03) | (np.abs(fy - 0.45) < 0.03))
        is_glass = is_win & (~is_mullion)
        # Stone frame surround
        in_frame = ((np.abs(fx - 0.5) < 0.32) & (fy > 0.12) & (fy <= 0.64)) | (
            (fy > 0.64) & (((fx - 0.5) / 0.32) ** 2 + ((fy - 0.62) / 0.28) ** 2 < 1.0)
        )
        is_frame = in_frame & (~is_win)

        rng = np.random.default_rng(505 if not damaged else 606)
        cr = rng.random((wrows, wcols), dtype=np.float32)[cy, cx]
        cb = rng.random((wrows, wcols), dtype=np.float32)[cy, cx]

        # Warm heritage terracotta brick + limestone frame
        base = np.zeros((sz, sz, 3), dtype=np.float32)
        base[:, :, 0] = 0.52 + 0.11 * noise
        base[:, :, 1] = 0.34 + 0.08 * noise
        base[:, :, 2] = 0.25 + 0.06 * noise
        base[mortar] = np.array([0.46, 0.43, 0.38], dtype=np.float32)
        base[is_frame] = np.array([0.66, 0.60, 0.50], dtype=np.float32) * (0.9 + 0.15 * noise[is_frame, None])
        base[is_mullion] = np.array([0.24, 0.20, 0.18], dtype=np.float32)
        base[is_glass] = np.array([0.14, 0.12, 0.12], dtype=np.float32)

        lit = is_glass & (cr > (0.38 if not damaged else 0.72))
        emit = np.zeros((sz, sz, 3), dtype=np.float32)
        warm = np.array([1.0, 0.76, 0.36], dtype=np.float32)
        for c in range(3):
            emit[:, :, c] = np.where(lit, warm[c] * (0.75 + 0.25 * (1.0 - fy)), 0.0)
            base[:, :, c] = np.where(lit, warm[c] * 0.85, base[:, :, c])

        height = np.where(is_glass, 0.10, np.where(is_frame, 0.92, np.where(mortar, 0.45, 0.72))).astype(np.float32)
        height += noise * 0.08
        if damaged:
            scorch = np.clip((fbm_2d(sz, 4, 3, 79) - 0.35) * 1.9, 0.0, 0.72)
            base *= (1.0 - scorch[:, :, None])
            shat = is_glass & (cb < 0.50)
            base[shat] = 0.04
            emit[shat] = 0.0
            fire = is_glass & (cb > 0.84)
            emit[:, :, 0] = np.where(fire, 1.0, emit[:, :, 0])
            emit[:, :, 1] = np.where(fire, 0.35, emit[:, :, 1])
            emit[:, :, 2] = np.where(fire, 0.06, emit[:, :, 2])
            height[shat] = 0.0

        normal = height_to_normal(height, strength=3.6)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = np.where(is_glass, 0.15, 0.86)
        orm[:, :, 2] = np.where(is_glass, 0.10, 0.0)
        return {"base": base, "orm": orm, "normal": normal, "emit": emit, "emit_strength": 1.8}

    if key == "historic_slate":
        sz = 256
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        noise = fbm_2d(sz, 8, 3, 83)
        rows, cols = 14, 12
        ry = (y * rows) % 1.0
        rid = np.floor(y * rows).astype(np.int32)
        rx = ((x * cols) + 0.5 * (rid % 2)) % 1.0
        gap = (ry < 0.09) | (rx < 0.05)
        base = np.zeros((sz, sz, 3), dtype=np.float32)
        base[:, :, 0] = 0.18 + 0.06 * noise
        base[:, :, 1] = 0.25 + 0.07 * noise
        base[:, :, 2] = 0.28 + 0.07 * noise
        base[gap] *= 0.55
        height = np.where(gap, 0.2, 0.5 + 0.4 * (1.0 - ry)).astype(np.float32) + noise * 0.06
        normal = height_to_normal(height, strength=3.2)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = 0.62 + 0.15 * noise
        orm[:, :, 2] = 0.18
        return {"base": base, "orm": orm, "normal": normal, "emit": None, "emit_strength": 0.0}

    if key in ("industrial_steel", "industrial_damaged"):
        damaged = key == "industrial_damaged"
        sz = 512
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        noise = fbm_2d(sz, 8, 4, 91)
        rib = 0.5 + 0.5 * np.sin(x * 36.0 * 2.0 * math.pi)
        h_seam = ((y * 4.0) % 1.0) < 0.04
        # Hazard chevron stripe near bottom band
        is_hazard = (y > 0.06) & (y < 0.16)
        chev = (((x * 10.0 + y * 10.0) % 1.0) > 0.5)
        # Upper clerestory factory lights
        is_win = (y > 0.72) & (y < 0.86) & (((x * 6.0) % 1.0) > 0.12) & (((x * 6.0) % 1.0) < 0.88)

        base = np.zeros((sz, sz, 3), dtype=np.float32)
        base[:, :, 0] = 0.24 + 0.07 * rib + 0.06 * noise
        base[:, :, 1] = 0.26 + 0.07 * rib + 0.05 * noise
        base[:, :, 2] = 0.29 + 0.07 * rib + 0.04 * noise
        # Subtle rust patches
        rust = np.clip((noise - 0.58) * 3.0, 0.0, 1.0)
        base[:, :, 0] += rust * 0.22
        base[:, :, 1] += rust * 0.05
        base[h_seam] *= 0.60
        base[is_hazard & chev] = np.array([0.88, 0.64, 0.08], dtype=np.float32)
        base[is_hazard & (~chev)] = np.array([0.10, 0.10, 0.11], dtype=np.float32)

        emit = np.zeros((sz, sz, 3), dtype=np.float32)
        lit = is_win & (True if not damaged else (noise > 0.55))
        emit[:, :, 0] = np.where(lit, 1.0, 0.0)
        emit[:, :, 1] = np.where(lit, 0.72, 0.0)
        emit[:, :, 2] = np.where(lit, 0.30, 0.0)
        base[:, :, 0] = np.where(lit, 0.95, np.where(is_win, 0.08, base[:, :, 0]))
        base[:, :, 1] = np.where(lit, 0.72, np.where(is_win, 0.08, base[:, :, 1]))
        base[:, :, 2] = np.where(lit, 0.32, np.where(is_win, 0.10, base[:, :, 2]))

        if damaged:
            scorch = np.clip((fbm_2d(sz, 4, 3, 99) - 0.3) * 2.0, 0.0, 0.75)
            base *= (1.0 - scorch[:, :, None])

        height = (0.35 + 0.45 * rib + 0.10 * noise) * np.where(h_seam, 0.4, 1.0)
        height = np.where(is_win, 0.15, height)
        normal = height_to_normal(height.astype(np.float32), strength=3.4)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = np.where(is_win, 0.18, np.clip(0.42 + 0.35 * rust + (0.25 if damaged else 0.0), 0.25, 0.95))
        orm[:, :, 2] = np.where(is_hazard | is_win, 0.15, np.clip(0.75 - 0.55 * rust, 0.1, 0.85))
        return {"base": base, "orm": orm, "normal": normal, "emit": emit, "emit_strength": 1.8}

    if key == "rubble_ember":
        sz = 256
        n1 = fbm_2d(sz, 6, 4, 111)
        n2 = fbm_2d(sz, 16, 3, 123)
        crack = np.abs(n1 - 0.48) < 0.045
        hot = crack & (n2 > 0.48)
        base = np.zeros((sz, sz, 3), dtype=np.float32)
        v = 0.28 + 0.26 * n1 + 0.12 * n2
        base[:, :, 0] = v * 1.02
        base[:, :, 1] = v * 0.99
        base[:, :, 2] = v * 0.95
        base[crack] *= 0.35
        emit = np.zeros((sz, sz, 3), dtype=np.float32)
        emit[:, :, 0] = np.where(hot, 1.0, 0.0)
        emit[:, :, 1] = np.where(hot, 0.32, 0.0)
        emit[:, :, 2] = np.where(hot, 0.04, 0.0)
        height = np.clip(n1 * 0.7 + n2 * 0.3 - np.where(crack, 0.35, 0.0), 0.0, 1.0)
        normal = height_to_normal(height, strength=4.5)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = 0.86 + 0.10 * (1.0 - n2)
        orm[:, :, 2] = 0.04
        return {"base": base, "orm": orm, "normal": normal, "emit": emit, "emit_strength": 3.4}

    if key == "basalt_lava":
        sz = 384
        n1 = fbm_2d(sz, 5, 4, 131)
        n2 = fbm_2d(sz, 12, 3, 149)
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        # Vertical glowing volcanic fissures meandering up the basalt spire
        vein_wave = np.sin((x * 3.0 + n1 * 0.85) * 2.0 * math.pi)
        vein_mask = (np.abs(vein_wave) < 0.16) & ((1.0 - y * 0.65 + n2 * 0.45) > 0.42)
        vein_core = (np.abs(vein_wave) < 0.07) & vein_mask

        base = np.zeros((sz, sz, 3), dtype=np.float32)
        v = 0.16 + 0.14 * n1 + 0.07 * n2
        base[:, :, 0] = v * 0.98
        base[:, :, 1] = v * 1.00
        base[:, :, 2] = v * 1.12
        base[:, :, 0] = np.where(vein_mask, 0.95, base[:, :, 0])
        base[:, :, 1] = np.where(vein_mask, 0.32, base[:, :, 1])
        base[:, :, 2] = np.where(vein_mask, 0.04, base[:, :, 2])

        emit = np.zeros((sz, sz, 3), dtype=np.float32)
        emit[:, :, 0] = np.where(vein_mask, 1.0, 0.0)
        emit[:, :, 1] = np.where(vein_core, 0.72, np.where(vein_mask, 0.26, 0.0))
        emit[:, :, 2] = np.where(vein_core, 0.12, np.where(vein_mask, 0.02, 0.0))

        height = np.where(vein_mask, 0.15, 0.45 + 0.45 * n1 + 0.15 * n2).astype(np.float32)
        normal = height_to_normal(height, strength=4.5)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = np.where(vein_mask, 0.25, 0.38 + 0.28 * n2)
        orm[:, :, 2] = np.where(vein_mask, 0.0, 0.14)
        return {"base": base, "orm": orm, "normal": normal, "emit": emit, "emit_strength": 3.6}

    if key == "castle_ishigaki":
        sz = 256
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        noise = fbm_2d(sz, 8, 3, 157)
        rows, cols = 10, 8
        wy = (y * rows + 0.18 * np.sin(x * 12.0 + noise * 3.0)) % 1.0
        rid = np.floor(y * rows).astype(np.int32)
        wx = ((x * cols) + 0.45 * (rid % 2) + 0.12 * np.cos(y * 10.0)) % 1.0
        mortar = (wy < 0.09) | (wx < 0.07)
        block_var = tileable_noise_2d(sz, 8, 163)
        base = np.zeros((sz, sz, 3), dtype=np.float32)
        v = 0.38 + 0.16 * block_var + 0.08 * noise
        base[:, :, 0] = v * 0.98
        base[:, :, 1] = v * 1.00
        base[:, :, 2] = v * 0.95
        # Subtle moss in mortar seams
        base[mortar] = np.array([0.16, 0.19, 0.15], dtype=np.float32)
        height = np.where(mortar, 0.12, 0.68 + 0.22 * noise).astype(np.float32)
        normal = height_to_normal(height, strength=4.2)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = 0.86
        orm[:, :, 2] = 0.0
        return {"base": base, "orm": orm, "normal": normal, "emit": None, "emit_strength": 0.0}

    if key == "castle_plaster":
        sz = 256
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        noise = fbm_2d(sz, 8, 3, 173)
        # Crisp white Japanese castle plaster with dark cedar structural framing & golden-lit lattice windows
        beam_h = (y < 0.12) | (y > 0.88) | ((y > 0.44) & (y < 0.50))
        beam_v = ((x * 4.0) % 1.0) < 0.08
        fx = (x * 4.0) % 1.0
        is_win = (fx > 0.22) & (fx < 0.82) & (y > 0.52) & (y < 0.82)
        lattice = is_win & ((((fx * 8.0) % 1.0) < 0.14) | (((y * 12.0) % 1.0) < 0.14))
        glass = is_win & (~lattice)

        base = np.zeros((sz, sz, 3), dtype=np.float32)
        base[:, :, 0] = 0.86 + 0.06 * noise
        base[:, :, 1] = 0.84 + 0.06 * noise
        base[:, :, 2] = 0.78 + 0.05 * noise
        dark_wood = np.array([0.13, 0.11, 0.10], dtype=np.float32)
        base[beam_h | beam_v | lattice] = dark_wood
        base[glass] = np.array([0.98, 0.78, 0.40], dtype=np.float32)

        emit = np.zeros((sz, sz, 3), dtype=np.float32)
        emit[:, :, 0] = np.where(glass, 1.0, 0.0)
        emit[:, :, 1] = np.where(glass, 0.74, 0.0)
        emit[:, :, 2] = np.where(glass, 0.34, 0.0)

        height = np.where(glass, 0.20, np.where(beam_h | beam_v | lattice, 0.90, 0.65)).astype(np.float32)
        normal = height_to_normal(height, strength=3.0)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = np.where(glass, 0.25, 0.78)
        orm[:, :, 2] = 0.0
        return {"base": base, "orm": orm, "normal": normal, "emit": emit, "emit_strength": 1.6}

    if key == "gothic_limestone":
        sz = 256
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        noise = fbm_2d(sz, 8, 3, 191)
        # Vertical Gothic stone tracery ribs & warm glowing lancet windows
        fx = (x * 6.0) % 1.0
        fy = (y * 3.0) % 1.0
        rib = (fx < 0.14) | (fx > 0.86)
        band = (fy < 0.10) | (fy > 0.92)
        lancet = (fx > 0.26) & (fx < 0.74) & (fy > 0.18) & (fy < 0.82)
        mull = lancet & (np.abs(fx - 0.5) < 0.04)
        pane = lancet & (~mull)

        base = np.zeros((sz, sz, 3), dtype=np.float32)
        base[:, :, 0] = 0.66 + 0.10 * noise
        base[:, :, 1] = 0.56 + 0.09 * noise
        base[:, :, 2] = 0.40 + 0.07 * noise
        base[rib | band] *= 1.08
        base[mull] = np.array([0.36, 0.30, 0.22], dtype=np.float32)
        base[pane] = np.array([0.24, 0.20, 0.16], dtype=np.float32)

        # Warm glowing gothic panes
        emit = np.zeros((sz, sz, 3), dtype=np.float32)
        lit = pane & (tileable_noise_2d(sz, 6, 199) > 0.35)
        emit[:, :, 0] = np.where(lit, 1.0, 0.0)
        emit[:, :, 1] = np.where(lit, 0.74, 0.0)
        emit[:, :, 2] = np.where(lit, 0.30, 0.0)
        base[:, :, 0] = np.where(lit, 0.95, base[:, :, 0])
        base[:, :, 1] = np.where(lit, 0.76, base[:, :, 1])
        base[:, :, 2] = np.where(lit, 0.38, base[:, :, 2])

        height = np.where(pane, 0.15, np.where(rib | band, 0.92, 0.65)).astype(np.float32) + noise * 0.06
        normal = height_to_normal(height, strength=3.4)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = np.where(pane, 0.20, 0.82)
        orm[:, :, 2] = 0.0
        return {"base": base, "orm": orm, "normal": normal, "emit": emit, "emit_strength": 1.6}

    if key == "clock_face":
        sz = 512
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        dx = (x - 0.5) * 2.0
        dy = (y - 0.5) * 2.0
        r = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)  # -pi..pi

        # Background gold-stone surround outside dial
        base = np.zeros((sz, sz, 3), dtype=np.float32)
        base[:, :, 0] = 0.64
        base[:, :, 1] = 0.52
        base[:, :, 2] = 0.34
        emit = np.zeros((sz, sz, 3), dtype=np.float32)

        in_dial = r < 0.86
        outer_rim = (r >= 0.82) & (r <= 0.92)
        inner_ring = (r >= 0.60) & (r <= 0.64)
        center_ring = (r >= 0.18) & (r <= 0.22)
        hub = r < 0.065

        # Glowing warm backlit alabaster clock face
        glow = 1.0 - 0.18 * (r / 0.86) ** 2
        base[:, :, 0] = np.where(in_dial, 0.99 * glow, base[:, :, 0])
        base[:, :, 1] = np.where(in_dial, 0.88 * glow, base[:, :, 1])
        base[:, :, 2] = np.where(in_dial, 0.56 * glow, base[:, :, 2])
        emit[:, :, 0] = np.where(in_dial, 1.0 * glow, 0.0)
        emit[:, :, 1] = np.where(in_dial, 0.82 * glow, 0.0)
        emit[:, :, 2] = np.where(in_dial, 0.42 * glow, 0.0)

        # 12 bold radial hour bars & 60 minute ticks
        a12 = np.abs(np.sin(ang * 6.0))
        hour_mark = (r > 0.65) & (r < 0.80) & (a12 < 0.11)
        a60 = np.abs(np.sin(ang * 30.0))
        min_mark = (r > 0.77) & (r < 0.82) & (a60 < 0.18)
        # Gothic radial spokes in inner dial
        spoke = (r > 0.22) & (r < 0.60) & (np.abs(np.sin(ang * 6.0)) < 0.035)

        # Clock hands (set to iconic 11:55 -> hour at ~115 deg, minute at ~100 deg; wait: 12 o'clock is +Y -> pi/2)
        def hand_mask(target_ang, length, width):
            ca, sa = math.cos(target_ang), math.sin(target_ang)
            along = dx * ca + dy * sa
            perp = np.abs(-dx * sa + dy * ca)
            taper = width * (1.0 - 0.45 * np.clip(along / length, 0.0, 1.0))
            return (along > -0.08) & (along < length) & (perp < taper)

        # 10:10 iconic symmetric readable clock reading!
        hour_hand = hand_mask(math.radians(145), 0.48, 0.042)
        min_hand = hand_mask(math.radians(32), 0.74, 0.028)

        iron = outer_rim | inner_ring | center_ring | hub | hour_mark | min_mark | spoke | hour_hand | min_hand
        # Dark cast iron tracery & gold filigree
        base[iron] = np.array([0.11, 0.10, 0.09], dtype=np.float32)
        emit[iron] = 0.0
        # Gold trim on outer bevel ring
        gold_ring = (r >= 0.89) & (r <= 0.94)
        base[gold_ring] = np.array([0.85, 0.68, 0.26], dtype=np.float32)

        height = np.where(iron | gold_ring, 0.90, np.where(in_dial, 0.30, 0.65)).astype(np.float32)
        normal = height_to_normal(height, strength=3.0)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = np.where(gold_ring, 0.24, np.where(iron, 0.38, 0.22))
        orm[:, :, 2] = np.where(gold_ring | iron, 0.86, 0.05)
        return {"base": base, "orm": orm, "normal": normal, "emit": emit, "emit_strength": 2.4}

    if key == "xylar_obsidian":
        sz = 256
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        noise = fbm_2d(sz, 8, 3, 211)
        # Angular alien hexagonal/circuit energy conduits
        p1 = np.abs(((x * 4.0 + y * 2.0) % 1.0) - 0.5)
        p2 = np.abs(((x * 4.0 - y * 2.0) % 1.0) - 0.5)
        groove = (p1 < 0.045) | (p2 < 0.045) | (np.abs(((y * 4.0) % 1.0) - 0.5) < 0.035)
        cyan_node = (p1 < 0.03) & (p2 < 0.03)

        base = np.zeros((sz, sz, 3), dtype=np.float32)
        base[:, :, 0] = 0.11 + 0.04 * noise
        base[:, :, 1] = 0.10 + 0.04 * noise
        base[:, :, 2] = 0.16 + 0.06 * noise
        base[groove] = np.array([0.55, 0.18, 0.92], dtype=np.float32)
        base[cyan_node] = np.array([0.20, 0.95, 1.0], dtype=np.float32)

        emit = np.zeros((sz, sz, 3), dtype=np.float32)
        emit[:, :, 0] = np.where(cyan_node, 0.22, np.where(groove, 0.72, 0.0))
        emit[:, :, 1] = np.where(cyan_node, 0.95, np.where(groove, 0.16, 0.0))
        emit[:, :, 2] = np.where(cyan_node, 1.0, np.where(groove, 1.0, 0.0))

        height = np.where(groove, 0.15, 0.80 + 0.10 * noise).astype(np.float32)
        normal = height_to_normal(height, strength=3.6)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = np.where(groove, 0.18, 0.24 + 0.12 * noise)
        orm[:, :, 2] = np.where(groove, 0.10, 0.86)
        return {"base": base, "orm": orm, "normal": normal, "emit": emit, "emit_strength": 3.4}

    if key == "military_armor":
        sz = 256
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        noise = fbm_2d(sz, 8, 3, 223)
        camo = fbm_2d(sz, 4, 2, 229)
        seam = (((x * 4.0) % 1.0) < 0.03) | (((y * 4.0) % 1.0) < 0.03)
        # Rivet dots near seams
        rx = ((x * 16.0) % 1.0) - 0.5
        ry = ((y * 16.0) % 1.0) - 0.5
        rivet = (rx * rx + ry * ry < 0.06) & ((((x * 4.0) % 1.0) < 0.12) | (((y * 4.0) % 1.0) < 0.12))

        base = np.zeros((sz, sz, 3), dtype=np.float32)
        dark_patch = camo > 0.56
        base[:, :, 0] = np.where(dark_patch, 0.32, 0.42) + 0.06 * noise
        base[:, :, 1] = np.where(dark_patch, 0.38, 0.48) + 0.06 * noise
        base[:, :, 2] = np.where(dark_patch, 0.34, 0.40) + 0.06 * noise
        base[seam] *= 0.55
        base[rivet] *= 1.18

        height = np.where(seam, 0.2, np.where(rivet, 0.95, 0.68)).astype(np.float32) + noise * 0.06
        normal = height_to_normal(height, strength=3.0)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = 0.44 + 0.12 * noise
        orm[:, :, 2] = 0.38
        return {"base": base, "orm": orm, "normal": normal, "emit": None, "emit_strength": 0.0}

    if key == "fuel_silo":
        sz = 256
        y, x = np.mgrid[0:sz, 0:sz].astype(np.float32) / sz
        noise = fbm_2d(sz, 8, 3, 241)
        seam = (((y * 5.0) % 1.0) < 0.03) | (((x * 6.0) % 1.0) < 0.02)
        red_band = (y > 0.56) & (y < 0.72)
        haz_band = (y > 0.22) & (y < 0.34)
        chev = (((x * 12.0 + y * 12.0) % 1.0) > 0.5)

        base = np.zeros((sz, sz, 3), dtype=np.float32)
        base[:, :, 0] = 0.74 + 0.08 * noise
        base[:, :, 1] = 0.75 + 0.08 * noise
        base[:, :, 2] = 0.76 + 0.08 * noise
        base[red_band] = np.array([0.82, 0.14, 0.11], dtype=np.float32) * (0.9 + 0.15 * noise[red_band, None])
        base[haz_band & chev] = np.array([0.92, 0.68, 0.06], dtype=np.float32)
        base[haz_band & (~chev)] = np.array([0.11, 0.11, 0.12], dtype=np.float32)
        base[seam] *= 0.60

        height = np.where(seam, 0.25, 0.72 + 0.10 * noise).astype(np.float32)
        normal = height_to_normal(height, strength=2.6)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = 0.38 + 0.16 * noise
        orm[:, :, 2] = 0.52
        return {"base": base, "orm": orm, "normal": normal, "emit": None, "emit_strength": 0.0}

    if key == "boulder_rock":
        sz = 256
        n1 = fbm_2d(sz, 5, 4, 251)
        n2 = fbm_2d(sz, 14, 3, 263)
        crack = np.abs(n1 - 0.50) < 0.032
        base = np.zeros((sz, sz, 3), dtype=np.float32)
        v = 0.34 + 0.24 * n1 + 0.10 * n2
        base[:, :, 0] = v * 1.06
        base[:, :, 1] = v * 1.00
        base[:, :, 2] = v * 0.92
        base[crack] *= 0.38
        emit = np.zeros((sz, sz, 3), dtype=np.float32)
        hot = crack & (n2 > 0.58)
        emit[:, :, 0] = np.where(hot, 1.0, 0.0)
        emit[:, :, 1] = np.where(hot, 0.30, 0.0)
        emit[:, :, 2] = np.where(hot, 0.04, 0.0)
        height = np.clip(n1 * 0.65 + n2 * 0.35 - np.where(crack, 0.3, 0.0), 0.0, 1.0)
        normal = height_to_normal(height, strength=4.6)
        orm = np.ones((sz, sz, 3), dtype=np.float32)
        orm[:, :, 1] = 0.84
        orm[:, :, 2] = 0.04
        return {"base": base, "orm": orm, "normal": normal, "emit": emit, "emit_strength": 2.4}

    raise ValueError(f"Unknown texture pack: {key}")


def build_tex_mat(mat_name: str, pack_key: str, normal_strength: float = 1.0, emit_mult: float = 1.0):
    p = get_tex_pack(pack_key)
    return make_textured_mat(
        name=mat_name,
        base_rgb=p["base"],
        orm_rgb=p["orm"],
        normal_rgb=p["normal"],
        emit_rgb=p["emit"],
        emit_strength=p["emit_strength"] * emit_mult,
        normal_strength=normal_strength,
    )


# ---------------------------------------------------------------------------
# BMesh Architectural & Hard-Surface Modeling Primitives
# ---------------------------------------------------------------------------
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _apply_box_uv_to_faces(bm, faces, scale: float = 0.42, offset=(0.0, 0.0)):
    uv_layer = bm.loops.layers.uv.verify()
    ox, oy = offset
    for f in faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale + ox, co.y * scale + oy
            elif ax >= ay:
                u, v = co.y * scale + ox, co.z * scale + oy
            else:
                u, v = co.x * scale + ox, co.z * scale + oy
            loop[uv_layer].uv = (u, v)


def _apply_cyl_uv_to_faces(bm, faces, center_xy=(0.0, 0.0), u_repeats: float = 2.0, v_scale: float = 0.45):
    uv_layer = bm.loops.layers.uv.verify()
    cx, cy = center_xy
    for f in faces:
        if abs(f.normal.z) > 0.78:
            for loop in f.loops:
                co = loop.vert.co
                loop[uv_layer].uv = ((co.x - cx) * v_scale, (co.y - cy) * v_scale)
        else:
            # Handle wrap-around cleanly per face
            angs = []
            for loop in f.loops:
                co = loop.vert.co
                a = math.atan2(co.y - cy, co.x - cx) / (2.0 * math.pi)
                angs.append(a)
            if max(angs) - min(angs) > 0.5:
                angs = [a + 1.0 if a < 0.0 else a for a in angs]
            for loop, a in zip(f.loops, angs):
                loop[uv_layer].uv = (a * u_repeats, loop.vert.co.z * v_scale)


def add_box(
    bm,
    center,
    size,
    mat_idx: int = 0,
    rot=(0.0, 0.0, 0.0),
    bevel: float = 0.0,
    bevel_seg: int = 1,
    uv_scale: float = 0.42,
    smooth: bool = False,
):
    """Create a positioned, optionally rotated & beveled box in bm with crisp box UVs."""
    sx, sy, sz = size
    mat = (
        Matrix.Translation(Vector(center))
        @ Euler(rot, "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = res["verts"]
    faces = list({f for v in verts for f in v.link_faces})
    if bevel > 0.0:
        edges = list({e for f in faces for e in f.edges})
        bev = bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel,
            segments=bevel_seg,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
        faces = [f for f in (set(faces) | set(bev["faces"])) if f.is_valid]
    bm.normal_update()
    for f in faces:
        f.material_index = mat_idx
        f.smooth = smooth
    _apply_box_uv_to_faces(bm, faces, scale=uv_scale)
    return faces


def add_frustum_rect(
    bm,
    z0: float,
    z1: float,
    w0: float,
    d0: float,
    w1: float,
    d1: float,
    center_xy=(0.0, 0.0),
    mat_idx: int = 0,
    uv_scale: float = 0.42,
    cap_top: bool = True,
    cap_bot: bool = True,
    rot_z: float = 0.0,
):
    """Tapered rectangular prism from z0 to z1."""
    cx, cy = center_xy
    cz = math.cos(rot_z)
    sz = math.sin(rot_z)

    def pt(x, y, z):
        rx = x * cz - y * sz + cx
        ry = x * sz + y * cz + cy
        return bm.verts.new((rx, ry, z))

    hw0, hd0 = w0 * 0.5, d0 * 0.5
    hw1, hd1 = w1 * 0.5, d1 * 0.5
    b = [pt(-hw0, -hd0, z0), pt(hw0, -hd0, z0), pt(hw0, hd0, z0), pt(-hw0, hd0, z0)]
    t = [pt(-hw1, -hd1, z1), pt(hw1, -hd1, z1), pt(hw1, hd1, z1), pt(-hw1, hd1, z1)]
    faces = []
    for i in range(4):
        j = (i + 1) % 4
        faces.append(bm.faces.new((b[i], b[j], t[j], t[i])))
    if cap_top:
        faces.append(bm.faces.new((t[0], t[1], t[2], t[3])))
    if cap_bot:
        faces.append(bm.faces.new((b[3], b[2], b[1], b[0])))
    bm.normal_update()
    for f in faces:
        f.material_index = mat_idx
        f.smooth = False
    _apply_box_uv_to_faces(bm, faces, scale=uv_scale)
    return faces


def add_cylinder(
    bm,
    z0: float,
    z1: float,
    r0: float,
    r1: float,
    segs: int = 16,
    center_xy=(0.0, 0.0),
    mat_idx: int = 0,
    cap_top: bool = True,
    cap_bot: bool = True,
    rot_z: float = 0.0,
    smooth: bool = True,
    uv_repeats: float = 2.0,
    uv_v_scale: float = 0.45,
):
    """Tapered cylinder / regular prism along Z with clean cylindrical UVs."""
    cx, cy = center_xy
    bot_v = []
    top_v = []
    for i in range(segs):
        a = rot_z + 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        bot_v.append(bm.verts.new((cx + r0 * ca, cy + r0 * sa, z0)))
        top_v.append(bm.verts.new((cx + r1 * ca, cy + r1 * sa, z1)))
    faces = []
    side_faces = []
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((bot_v[i], bot_v[j], top_v[j], top_v[i]))
        f.smooth = smooth
        faces.append(f)
        side_faces.append(f)
    if cap_top and r1 > 1e-5:
        f = bm.faces.new(top_v)
        f.smooth = False
        faces.append(f)
    if cap_bot and r0 > 1e-5:
        f = bm.faces.new(list(reversed(bot_v)))
        f.smooth = False
        faces.append(f)
    bm.normal_update()
    for f in faces:
        f.material_index = mat_idx
    _apply_cyl_uv_to_faces(bm, faces, center_xy=center_xy, u_repeats=uv_repeats, v_scale=uv_v_scale)
    return faces


def add_lathe(
    bm,
    profile_rz,
    segs: int = 20,
    center_xy=(0.0, 0.0),
    mat_idx: int = 0,
    cap_top: bool = True,
    cap_bot: bool = True,
    rot_z: float = 0.0,
    smooth: bool = True,
    uv_repeats: float = 2.0,
    uv_v_scale: float = 0.45,
):
    """Revolve a list of (radius, z) profile rings around Z."""
    cx, cy = center_xy
    rings = []
    for r, z in profile_rz:
        ring = []
        for i in range(segs):
            a = rot_z + 2.0 * math.pi * i / segs
            ring.append(bm.verts.new((cx + r * math.cos(a), cy + r * math.sin(a), z)))
        rings.append(ring)
    faces = []
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(segs):
            j = (i + 1) % segs
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            f.smooth = smooth
            faces.append(f)
    if cap_bot and profile_rz[0][0] > 1e-5:
        f = bm.faces.new(list(reversed(rings[0])))
        f.smooth = False
        faces.append(f)
    if cap_top and profile_rz[-1][0] > 1e-5:
        f = bm.faces.new(rings[-1])
        f.smooth = False
        faces.append(f)
    bm.normal_update()
    for f in faces:
        f.material_index = mat_idx
    _apply_cyl_uv_to_faces(bm, faces, center_xy=center_xy, u_repeats=uv_repeats, v_scale=uv_v_scale)
    return faces


def add_beam(bm, p0, p1, radius: float = 0.04, segs: int = 6, mat_idx: int = 0, smooth: bool = False):
    """Connect 3D points p0 -> p1 with a structural strut/beam."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    diff = v1 - v0
    length = diff.length
    if length < 1e-5:
        return []
    z_axis = diff.normalized()
    ref = Vector((0, 0, 1)) if abs(z_axis.z) < 0.92 else Vector((1, 0, 0))
    x_axis = ref.cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()

    ring0, ring1 = [], []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        off = (x_axis * math.cos(a) + y_axis * math.sin(a)) * radius
        ring0.append(bm.verts.new(v0 + off))
        ring1.append(bm.verts.new(v1 + off))
    faces = []
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
        f.smooth = smooth
        faces.append(f)
    f0 = bm.faces.new(list(reversed(ring0)))
    f1 = bm.faces.new(ring1)
    f0.smooth = False
    f1.smooth = False
    faces.extend([f0, f1])
    bm.normal_update()
    for f in faces:
        f.material_index = mat_idx
    _apply_box_uv_to_faces(bm, faces, scale=0.6)
    return faces


def add_curved_tube(bm, pts, radii, segs: int = 8, mat_idx: int = 0, smooth: bool = True, closed: bool = False):
    """Sweep a multi-segment structural tube along a 3D polyline."""
    pts = [Vector(p) for p in pts]
    if isinstance(radii, (int, float)):
        radii = [float(radii)] * len(pts)
    n = len(pts)
    if n < 2:
        return []
    rings = []
    prev_x = None
    for idx, p in enumerate(pts):
        if closed:
            tangent = (pts[(idx + 1) % n] - pts[(idx - 1) % n]).normalized()
        elif idx == 0:
            tangent = (pts[1] - pts[0]).normalized()
        elif idx == n - 1:
            tangent = (pts[-1] - pts[-2]).normalized()
        else:
            tangent = (pts[idx + 1] - pts[idx - 1]).normalized()
        if prev_x is None:
            ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
            x_axis = ref.cross(tangent).normalized()
        else:
            x_axis = (prev_x - tangent * prev_x.dot(tangent))
            if x_axis.length < 1e-5:
                ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
                x_axis = ref.cross(tangent).normalized()
            else:
                x_axis.normalize()
        y_axis = tangent.cross(x_axis).normalized()
        prev_x = x_axis
        r = radii[idx]
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            ring.append(bm.verts.new(p + (x_axis * math.cos(a) + y_axis * math.sin(a)) * r))
        rings.append(ring)
    faces = []
    k_end = n if closed else n - 1
    for k in range(k_end):
        r0 = rings[k]
        r1 = rings[(k + 1) % n]
        for i in range(segs):
            j = (i + 1) % segs
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            f.smooth = smooth
            faces.append(f)
    if not closed:
        f0 = bm.faces.new(list(reversed(rings[0])))
        f1 = bm.faces.new(rings[-1])
        f0.smooth = False
        f1.smooth = False
        faces.extend([f0, f1])
    bm.normal_update()
    for f in faces:
        f.material_index = mat_idx
    _apply_box_uv_to_faces(bm, faces, scale=0.6)
    return faces


def add_ring_torus(bm, center, major_r, minor_r, maj_segs=28, min_segs=8, rot=(0, 0, 0), mat_idx=0, smooth=True):
    """Build an oriented ring/halo torus."""
    rmat = Euler(rot, "XYZ").to_matrix()
    cvec = Vector(center)
    pts = []
    for i in range(maj_segs):
        a = 2.0 * math.pi * i / maj_segs
        local = Vector((major_r * math.cos(a), major_r * math.sin(a), 0.0))
        pts.append(cvec + rmat @ local)
    return add_curved_tube(bm, pts, minor_r, segs=min_segs, mat_idx=mat_idx, smooth=smooth, closed=True)


def add_jagged_slab(bm, center, size, rot, mat_idx: int, rng, jitter: float = 0.22, uv_scale: float = 0.55):
    """Fractured angular concrete/stone debris slab."""
    sx, sy, sz = size
    mat = (
        Matrix.Translation(Vector(center))
        @ Euler(rot, "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = res["verts"]
    for v in verts:
        v.co.x += float(rng.uniform(-jitter, jitter)) * sx
        v.co.y += float(rng.uniform(-jitter, jitter)) * sy
        v.co.z += float(rng.uniform(-jitter * 0.5, jitter * 0.5)) * sz
    faces = list({f for v in verts for f in v.link_faces})
    bm.normal_update()
    for f in faces:
        f.material_index = mat_idx
        f.smooth = False
    _apply_box_uv_to_faces(bm, faces, scale=uv_scale)
    return faces


def add_rebar_cluster(bm, origin, direction, count: int, length: float, mat_idx: int, rng):
    """Bent protruding steel rebar rods emerging from fractured concrete."""
    orig = Vector(origin)
    dvec = Vector(direction).normalized()
    for _ in range(count):
        p0 = orig + Vector((rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18), rng.uniform(-0.08, 0.08)))
        l1 = length * rng.uniform(0.45, 0.70)
        l2 = length * rng.uniform(0.35, 0.65)
        bend1 = dvec + Vector((rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35), rng.uniform(-0.1, 0.3)))
        p1 = p0 + bend1.normalized() * l1
        bend2 = bend1 + Vector((rng.uniform(-0.55, 0.55), rng.uniform(-0.55, 0.55), rng.uniform(-0.45, 0.25)))
        p2 = p1 + bend2.normalized() * l2
        add_curved_tube(bm, [p0, p1, p2], 0.022, segs=4, mat_idx=mat_idx, smooth=False)


def add_rubble_mound_base(bm, rx: float, ry: float, height: float, mat_idx: int, rng, rings: int = 5, segs: int = 16):
    """Organic irregular collapsed concrete & ash debris mound base."""
    ring_verts = []
    for k in range(rings):
        t = k / (rings - 1)  # 0 at outer rim, 1 at crest
        r_scale = (1.0 - t * 0.88)
        z_base = height * math.sin(t * math.pi * 0.5)
        ring = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            jit_r = 1.0 + (0.0 if k == rings - 1 else float(rng.uniform(-0.14, 0.14)))
            jit_z = 0.0 if k == 0 else float(rng.uniform(-0.14, 0.16)) * height
            x = rx * r_scale * jit_r * math.cos(a)
            y = ry * r_scale * jit_r * math.sin(a)
            z = max(0.0, z_base + jit_z) if k > 0 else 0.0
            ring.append(bm.verts.new((x, y, z)))
        ring_verts.append(ring)
    peak = bm.verts.new((float(rng.uniform(-0.1, 0.1)), float(rng.uniform(-0.1, 0.1)), height * 1.06))
    faces = []
    for k in range(rings - 1):
        for i in range(segs):
            j = (i + 1) % segs
            f = bm.faces.new((ring_verts[k][i], ring_verts[k][j], ring_verts[k + 1][j], ring_verts[k + 1][i]))
            f.smooth = False
            faces.append(f)
    top_r = ring_verts[-1]
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((top_r[i], top_r[j], peak))
        f.smooth = False
        faces.append(f)
    # Bottom cap
    f_bot = bm.faces.new(list(reversed(ring_verts[0])))
    f_bot.smooth = False
    faces.append(f_bot)
    bm.normal_update()
    for f in faces:
        f.material_index = mat_idx
    _apply_box_uv_to_faces(bm, faces, scale=0.65)
    return faces


def add_pagoda_roof(
    bm,
    z_base: float,
    w_in: float,
    d_in: float,
    w_top: float,
    d_top: float,
    height: float,
    overhang: float = 0.45,
    eave_upturn: float = 0.18,
    mat_roof: int = 0,
    mat_ridge: int = 1,
    mat_gold: int = 2,
):
    """Authentic curved Japanese feudal castle (sori) hipped pagoda roof with upturned corner eaves."""
    steps = 5
    rings = []
    for k in range(steps):
        t = k / (steps - 1)  # 0 at outer eave tip -> 1 at upper collar
        w = (w_in + overhang * 2.0) * (1.0 - t) + w_top * t
        d = (d_in + overhang * 2.0) * (1.0 - t) + d_top * t
        # Concave sori curve: drops gently then curves up steeply toward collar
        z_curve = z_base + height * (t ** 1.55)
        hw, hd = w * 0.5, d * 0.5
        # 8 points around perimeter (corners + midpoints) so corners sweep upward authentically!
        pts_2d = [
            (-hw, -hd, True),
            (0.0, -hd, False),
            (hw, -hd, True),
            (hw, 0.0, False),
            (hw, hd, True),
            (0.0, hd, False),
            (-hw, hd, True),
            (-hw, 0.0, False),
        ]
        ring = []
        corner_lift = eave_upturn * ((1.0 - t) ** 1.8)
        for px, py, is_corner in pts_2d:
            flared = 1.0 + (0.07 * (1.0 - t) if is_corner else 0.0)
            pz = z_curve + (corner_lift if is_corner else 0.0)
            ring.append(bm.verts.new((px * flared, py * flared, pz)))
        rings.append(ring)

    faces = []
    for k in range(steps - 1):
        for i in range(8):
            j = (i + 1) % 8
            f = bm.faces.new((rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]))
            f.material_index = mat_roof
            f.smooth = False
            faces.append(f)

    # Under-eave soffit skirt closing the overhang cleanly
    under_ring = []
    hw_i, hd_i = w_in * 0.5, d_in * 0.5
    inner_2d = [
        (-hw_i, -hd_i), (0.0, -hd_i), (hw_i, -hd_i), (hw_i, 0.0),
        (hw_i, hd_i), (0.0, hd_i), (-hw_i, hd_i), (-hw_i, 0.0),
    ]
    for px, py in inner_2d:
        under_ring.append(bm.verts.new((px, py, z_base - 0.06)))
    for i in range(8):
        j = (i + 1) % 8
        f = bm.faces.new((under_ring[i], under_ring[j], rings[0][j], rings[0][i]))
        f.material_index = mat_ridge
        f.smooth = False
        faces.append(f)

    bm.normal_update()
    _apply_box_uv_to_faces(bm, faces, scale=0.85)

    # Diagonal swept hip ridges along all 4 corners + upturned gold tip accents
    for corner_idx in (0, 2, 4, 6):
        pts = [rings[k][corner_idx].co.copy() + Vector((0, 0, 0.035)) for k in range(steps)]
        add_curved_tube(bm, pts, 0.045, segs=5, mat_idx=mat_ridge, smooth=False)
        add_box(bm, pts[0] + Vector((0, 0, 0.04)), (0.09, 0.09, 0.09), mat_idx=mat_gold)


def finalize_mesh_obj(name: str, bm, materials, snap_ground: bool = True, parent=None, location=(0, 0, 0)):
    """Convert bmesh to Blender Object, triangulate for clean glTF tangents, assign materials, ground to Z=0."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if snap_ground and len(bm.verts) > 0:
        min_z = min(v.co.z for v in bm.verts)
        if abs(min_z) > 1e-5:
            for v in bm.verts:
                v.co.z -= min_z
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in materials:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(location)
    if parent is not None:
        obj.parent = parent
    return obj


# ---------------------------------------------------------------------------
# PART 1: MODULAR DESTRUCTIBLE CITY BUILDINGS (12 GLBs)
# ---------------------------------------------------------------------------
def build_bldg_skyscraper(state: str):
    """
    Modern tapered glass-and-steel corporate skyscraper (~8.6u intact, 5.4u damaged, 0.85u rubble).
    Scale: 1.0u = 10m -> 86m corporate tower.
    """
    clear_scene()
    m_glass = build_tex_mat("SkyscraperGlass", "skyscraper_intact" if state == "intact" else "skyscraper_damaged")
    m_steel = make_scalar_mat("SkyscraperSteel", (0.20, 0.23, 0.28), metallic=0.85, roughness=0.32)
    m_trim = make_scalar_mat("SkyscraperTrim", (0.58, 0.62, 0.68), metallic=0.65, roughness=0.36)
    m_conc = make_scalar_mat("SkyscraperConc", (0.42, 0.44, 0.47), metallic=0.05, roughness=0.82)
    m_beacon = make_scalar_mat("BeaconRed", (0.95, 0.12, 0.10), metallic=0.1, roughness=0.2, emit_color=(1.0, 0.10, 0.08), emit_strength=4.0)
    m_rebar = make_scalar_mat("RebarRust", (0.28, 0.17, 0.12), metallic=0.75, roughness=0.58)
    m_rubble = build_tex_mat("RubbleEmber", "rubble_ember", normal_strength=1.2)
    m_helipad = make_scalar_mat("HelipadYellow", (0.92, 0.72, 0.14), metallic=0.1, roughness=0.45, emit_color=(0.95, 0.72, 0.15), emit_strength=0.45)
    mats = [m_glass, m_steel, m_trim, m_conc, m_beacon, m_rebar, m_rubble, m_helipad]

    bm = bmesh.new()
    rng = np.random.default_rng(1001)

    if state == "intact":
        # 1) Recessed grand podium base + lobby canopy + structural entrance columns
        add_box(bm, (0, 0, 0.55), (2.48, 2.48, 1.10), mat_idx=0, uv_scale=0.55)
        add_box(bm, (0, 0, 0.08), (2.68, 2.68, 0.16), mat_idx=3)
        add_box(bm, (0, 0, 1.12), (2.62, 2.62, 0.12), mat_idx=1)
        # Perimeter lobby colonnade piers
        for sx in (-1.22, -0.42, 0.42, 1.22):
            for sy in (-1.22, 1.22):
                add_box(bm, (sx, sy, 0.55), (0.14, 0.14, 1.06), mat_idx=2)
        for sy in (-0.42, 0.42):
            for sx in (-1.22, 1.22):
                add_box(bm, (sx, sy, 0.55), (0.14, 0.14, 1.06), mat_idx=2)
        # Front overhanging glass/steel entrance canopy (-Y is front)
        add_box(bm, (0, -1.42, 0.58), (1.15, 0.42, 0.08), mat_idx=1)

        # 2) Main lower shaft (Z = 1.15 to 4.90) with beveled architectural profile + 3D mullions
        add_box(bm, (0, 0, 3.02), (2.26, 2.26, 3.74), mat_idx=0, bevel=0.12, bevel_seg=1, uv_scale=0.46)
        # Horizontal mechanical spandrel belt ledges
        for zb in (2.35, 3.65, 4.92):
            add_box(bm, (0, 0, zb), (2.36, 2.36, 0.12), mat_idx=1)
        # Projecting vertical steel fins along all 4 faces
        for off in (-0.82, -0.28, 0.28, 0.82):
            add_box(bm, (off, -1.14, 3.02), (0.07, 0.08, 3.72), mat_idx=1)
            add_box(bm, (off, 1.14, 3.02), (0.07, 0.08, 3.72), mat_idx=1)
            add_box(bm, (-1.14, off, 3.02), (0.08, 0.07, 3.72), mat_idx=1)
            add_box(bm, (1.14, off, 3.02), (0.08, 0.07, 3.72), mat_idx=1)

        # 3) Upper stepped setback shaft (Z = 4.95 to 7.15)
        add_box(bm, (0, 0, 6.05), (1.84, 1.84, 2.20), mat_idx=0, bevel=0.10, bevel_seg=1, uv_scale=0.48)
        for off in (-0.56, 0.0, 0.56):
            add_box(bm, (off, -0.93, 6.05), (0.06, 0.07, 2.18), mat_idx=2)
            add_box(bm, (off, 0.93, 6.05), (0.06, 0.07, 2.18), mat_idx=2)
            add_box(bm, (-0.93, off, 6.05), (0.07, 0.06, 2.18), mat_idx=2)
            add_box(bm, (0.93, off, 6.05), (0.07, 0.06, 2.18), mat_idx=2)
        # Parapet terrace rim at setback
        add_box(bm, (0, 0, 7.18), (1.94, 1.94, 0.14), mat_idx=1)

        # 4) Tapered executive crown penthouse + diagonal corner fins
        add_frustum_rect(bm, 7.22, 7.82, 1.48, 1.48, 1.24, 1.24, mat_idx=0, uv_scale=0.55)
        add_box(bm, (0, 0, 7.85), (1.34, 1.34, 0.10), mat_idx=2)
        # Crown roof helipad circle + H marking
        add_cylinder(bm, 7.90, 7.97, 0.52, 0.50, segs=16, mat_idx=3)
        add_ring_torus(bm, (0, 0, 7.975), 0.42, 0.025, maj_segs=20, min_segs=5, mat_idx=7, smooth=False)
        add_box(bm, (-0.14, 0, 7.98), (0.05, 0.32, 0.02), mat_idx=7)
        add_box(bm, (0.14, 0, 7.98), (0.05, 0.32, 0.02), mat_idx=7)
        add_box(bm, (0, 0, 7.98), (0.28, 0.05, 0.02), mat_idx=7)

        # 5) Twin communications spires + glowing aviation beacons
        add_cylinder(bm, 7.88, 8.95, 0.065, 0.018, segs=8, center_xy=(0.45, 0.45), mat_idx=2)
        add_cylinder(bm, 8.92, 9.04, 0.05, 0.02, segs=8, center_xy=(0.45, 0.45), mat_idx=4)
        add_cylinder(bm, 7.88, 8.60, 0.05, 0.015, segs=8, center_xy=(-0.45, 0.45), mat_idx=2)
        add_cylinder(bm, 8.57, 8.67, 0.04, 0.018, segs=8, center_xy=(-0.45, 0.45), mat_idx=4)

    elif state == "damaged":
        # Lower podium + intact lower shaft (Z = 0 to 3.4) with blast crater on upper-right side!
        add_box(bm, (0, 0, 0.55), (2.48, 2.48, 1.10), mat_idx=0, uv_scale=0.55)
        add_box(bm, (0, 0, 0.08), (2.68, 2.68, 0.16), mat_idx=3)
        add_box(bm, (0, 0, 1.12), (2.60, 2.60, 0.12), mat_idx=1)

        # Lower main shaft (Z = 1.15 to 3.35)
        add_box(bm, (0, 0, 2.25), (2.26, 2.26, 2.20), mat_idx=0, bevel=0.10, bevel_seg=1, uv_scale=0.46)
        add_box(bm, (0, 0, 2.32), (2.34, 2.34, 0.11), mat_idx=1)
        for off in (-0.80, -0.26, 0.26, 0.80):
            add_box(bm, (off, -1.14, 2.25), (0.07, 0.08, 2.18), mat_idx=1)
            add_box(bm, (off, 1.14, 2.25), (0.07, 0.08, 2.18), mat_idx=1)

        # Sheared asymmetric upper-left remaining core (tilted slightly from kaiju impact!)
        add_box(bm, (-0.34, 0.16, 4.35), (1.42, 1.72, 2.15), mat_idx=0, rot=(0.05, -0.07, 0.03), uv_scale=0.48)
        # Exposed stepped concrete floor decks & vertical steel I-beams on sheared right half
        for zf, tilt in [(3.55, 0.08), (4.18, 0.16), (4.82, 0.24)]:
            add_box(bm, (0.48, -0.18, zf), (1.08, 1.55, 0.11), mat_idx=3, rot=(tilt * 0.4, tilt, 0.05))
        for cx, cy, h in [(0.92, -0.82, 1.35), (0.92, 0.55, 1.75), (0.35, -0.82, 1.95)]:
            add_beam(bm, (cx, cy, 3.30), (cx + 0.12, cy - 0.08, 3.30 + h), radius=0.055, segs=4, mat_idx=1)

        # Jagged blast fracture rubble rim & protruding twisted rebar clusters
        for pos, sz_s, rot_s in [
            ((0.45, -0.55, 3.65), (0.55, 0.45, 0.40), (0.2, 0.3, 0.5)),
            ((-0.25, -0.70, 5.45), (0.75, 0.52, 0.38), (-0.15, 0.25, 0.2)),
            ((0.18, 0.45, 5.15), (0.65, 0.62, 0.34), (0.3, -0.2, 0.8)),
        ]:
            add_jagged_slab(bm, pos, sz_s, rot_s, mat_idx=6, rng=rng)
        add_rebar_cluster(bm, (0.75, -0.35, 3.65), (0.6, -0.3, 0.7), 6, 0.75, mat_idx=5, rng=rng)
        add_rebar_cluster(bm, (-0.15, -0.55, 5.45), (0.3, -0.5, 0.8), 7, 0.85, mat_idx=5, rng=rng)
        add_rebar_cluster(bm, (0.28, 0.42, 4.95), (0.4, 0.3, 0.8), 5, 0.70, mat_idx=5, rng=rng)

        # Snapped dangling roof antenna tilted off the sheared top
        add_beam(bm, (-0.52, 0.35, 5.40), (0.35, -0.25, 6.25), radius=0.042, segs=6, mat_idx=2)
        add_cylinder(bm, 6.18, 6.28, 0.045, 0.02, segs=8, center_xy=(0.35, -0.25), mat_idx=4)

        # Skirt of fallen debris slabs around base
        for _ in range(10):
            ang = rng.uniform(0, 2 * math.pi)
            rad = rng.uniform(1.15, 1.55)
            add_jagged_slab(
                bm,
                (rad * math.cos(ang), rad * math.sin(ang), rng.uniform(0.10, 0.25)),
                (rng.uniform(0.32, 0.58), rng.uniform(0.28, 0.50), rng.uniform(0.14, 0.26)),
                (rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(0, 3.14)),
                mat_idx=6,
                rng=rng,
            )

    else:  # rubble
        add_rubble_mound_base(bm, 1.48, 1.42, 0.68, mat_idx=6, rng=rng, rings=5, segs=18)
        # Broken curtain-wall glass facade slabs & concrete chunks jutting from the pile
        for i in range(18):
            ang = i * 0.72 + rng.uniform(-0.2, 0.2)
            rad = rng.uniform(0.15, 1.15)
            z = 0.14 + max(0.0, (1.0 - rad / 1.35) * 0.55)
            mat_i = 0 if i % 4 == 0 else (3 if i % 3 == 0 else 6)
            add_jagged_slab(
                bm,
                (rad * math.cos(ang), rad * math.sin(ang), z),
                (rng.uniform(0.38, 0.78), rng.uniform(0.30, 0.62), rng.uniform(0.10, 0.24)),
                (rng.uniform(-0.65, 0.65), rng.uniform(-0.65, 0.65), rng.uniform(0, 3.14)),
                mat_idx=mat_i,
                rng=rng,
            )
        # Bent steel I-beams & rebar bursting upward
        for bx, by, tx, ty, tz in [
            (-0.45, -0.25, -0.78, -0.58, 0.92),
            (0.38, 0.20, 0.75, 0.52, 0.85),
            (0.05, -0.45, -0.22, -0.82, 0.78),
        ]:
            add_beam(bm, (bx, by, 0.25), (tx, ty, tz), radius=0.048, segs=4, mat_idx=1)
        add_rebar_cluster(bm, (0.0, 0.0, 0.62), (0.2, -0.1, 1.0), 10, 0.65, mat_idx=5, rng=rng)
        # Toppled broken helipad ring half-buried
        add_ring_torus(bm, (0.35, -0.30, 0.52), 0.36, 0.025, maj_segs=16, min_segs=4, rot=(0.45, -0.35, 0.2), mat_idx=7, smooth=False)

    return finalize_mesh_obj(f"bldg_skyscraper_{state}", bm, mats)


def build_bldg_office(state: str):
    """
    Stepped brutalist/concrete mid-rise office (~4.9u intact, 3.4u damaged, 0.68u rubble).
    """
    clear_scene()
    m_conc = build_tex_mat("OfficeConcrete", "office_intact" if state == "intact" else "office_damaged")
    m_raw = make_scalar_mat("BrutalistRaw", (0.52, 0.53, 0.55), metallic=0.02, roughness=0.84)
    m_dark = make_scalar_mat("OfficeSteel", (0.20, 0.22, 0.26), metallic=0.78, roughness=0.40)
    m_hvac = make_scalar_mat("HVACMetal", (0.66, 0.68, 0.70), metallic=0.62, roughness=0.44)
    m_rebar = make_scalar_mat("RebarRust", (0.28, 0.17, 0.12), metallic=0.75, roughness=0.58)
    m_rubble = build_tex_mat("RubbleEmber", "rubble_ember", normal_strength=1.2)
    m_water = make_scalar_mat("WaterTankWood", (0.44, 0.34, 0.24), metallic=0.10, roughness=0.76)
    mats = [m_conc, m_raw, m_dark, m_hvac, m_rebar, m_rubble, m_water]

    bm = bmesh.new()
    rng = np.random.default_rng(2002)

    if state == "intact":
        # Ground plinth & recessed brutalist entrance colonnade
        add_box(bm, (0, 0, 0.42), (2.28, 1.92, 0.84), mat_idx=0, uv_scale=0.52)
        add_box(bm, (0, 0, 0.86), (2.42, 2.06, 0.12), mat_idx=1)
        for sx in (-1.08, -0.36, 0.36, 1.08):
            add_box(bm, (sx, -0.98, 0.42), (0.16, 0.16, 0.84), mat_idx=1)
            add_box(bm, (sx, 0.98, 0.42), (0.16, 0.16, 0.84), mat_idx=1)

        # Mid block (Z = 0.90 to 3.25) with protruding vertical concrete sun-fins & balconies
        add_box(bm, (0, 0, 2.08), (2.24, 1.88, 2.34), mat_idx=0, uv_scale=0.50)
        for sx in (-0.98, -0.49, 0.0, 0.49, 0.98):
            add_box(bm, (sx, -0.97, 2.08), (0.09, 0.12, 2.32), mat_idx=1)
            add_box(bm, (sx, 0.97, 2.08), (0.09, 0.12, 2.32), mat_idx=1)
        # Cantilevered concrete balconies with parapet rails on front/back
        for zb in (1.65, 2.48):
            add_box(bm, (-0.52, -1.08, zb), (0.88, 0.24, 0.08), mat_idx=1)
            add_box(bm, (-0.52, -1.18, zb + 0.12), (0.88, 0.05, 0.18), mat_idx=2)
            add_box(bm, (0.52, 1.08, zb), (0.88, 0.24, 0.08), mat_idx=1)
            add_box(bm, (0.52, 1.18, zb + 0.12), (0.88, 0.05, 0.18), mat_idx=2)

        # Stepped upper executive level (Z = 3.25 to 4.25)
        add_box(bm, (0, 0, 3.28), (2.36, 2.00, 0.12), mat_idx=1)
        add_box(bm, (-0.12, 0.04, 3.78), (1.76, 1.54, 0.96), mat_idx=0, uv_scale=0.52)
        add_box(bm, (-0.12, 0.04, 4.28), (1.88, 1.66, 0.11), mat_idx=1)

        # Detailed rooftop mechanical cluster: stairwell bulkhead, twin HVAC units, water tower!
        add_box(bm, (-0.58, 0.32, 4.55), (0.58, 0.56, 0.46), mat_idx=1)
        # Twin HVAC chillers with recessed dark fan housings
        for hx in (0.18, 0.54):
            add_box(bm, (hx, 0.36, 4.46), (0.28, 0.36, 0.24), mat_idx=3)
            add_cylinder(bm, 4.57, 4.61, 0.10, 0.10, segs=10, center_xy=(hx, 0.36), mat_idx=2)
        # Classic rooftop water tank on 4 steel legs
        wx, wy = 0.42, -0.34
        for lx, ly in [(-0.14, -0.14), (0.14, -0.14), (0.14, 0.14), (-0.14, 0.14)]:
            add_beam(bm, (wx + lx, wy + ly, 4.30), (wx + lx * 0.8, wy + ly * 0.8, 4.64), radius=0.024, segs=4, mat_idx=2)
        add_cylinder(bm, 4.62, 5.02, 0.22, 0.22, segs=12, center_xy=(wx, wy), mat_idx=6)
        add_cylinder(bm, 5.02, 5.14, 0.25, 0.02, segs=12, center_xy=(wx, wy), mat_idx=2)

    elif state == "damaged":
        # Intact base + damaged mid block missing upper-right quadrant!
        add_box(bm, (0, 0, 0.42), (2.28, 1.92, 0.84), mat_idx=0, uv_scale=0.52)
        add_box(bm, (0, 0, 0.86), (2.40, 2.04, 0.12), mat_idx=1)
        add_box(bm, (0, 0, 1.68), (2.22, 1.86, 1.56), mat_idx=0, uv_scale=0.50)
        for sx in (-0.98, -0.49, 0.0, 0.49):
            add_box(bm, (sx, -0.96, 1.68), (0.09, 0.11, 1.54), mat_idx=1)
        # Surviving left wing up to Z=3.45, tilted slightly
        add_box(bm, (-0.42, 0.06, 2.92), (1.32, 1.66, 1.18), mat_idx=0, rot=(0.04, -0.06, 0.02), uv_scale=0.52)
        # Collapsed hanging balcony slab & exposed concrete floor slab on right blast cutout
        add_box(bm, (0.58, -0.10, 2.52), (0.92, 1.44, 0.11), mat_idx=1, rot=(0.12, 0.26, -0.05))
        add_box(bm, (-0.48, -1.06, 1.62), (0.85, 0.24, 0.08), mat_idx=1, rot=(0.24, 0.12, 0.0))
        # Leaning crushed water tank on surviving roof
        add_box(bm, (-0.52, 0.28, 3.66), (0.52, 0.50, 0.36), mat_idx=1, rot=(0.06, -0.10, 0.0))
        add_jagged_slab(bm, (0.35, -0.35, 2.75), (0.58, 0.46, 0.34), (0.25, 0.35, 0.4), mat_idx=5, rng=rng)
        add_rebar_cluster(bm, (0.62, -0.18, 2.65), (0.5, -0.2, 0.8), 7, 0.72, mat_idx=4, rng=rng)
        add_rebar_cluster(bm, (0.18, 0.32, 3.45), (0.4, 0.2, 0.8), 5, 0.65, mat_idx=4, rng=rng)
        for _ in range(9):
            ang = rng.uniform(0, 2 * math.pi)
            rad = rng.uniform(1.05, 1.48)
            add_jagged_slab(
                bm,
                (rad * math.cos(ang), rad * math.sin(ang), rng.uniform(0.10, 0.22)),
                (rng.uniform(0.28, 0.54), rng.uniform(0.24, 0.48), rng.uniform(0.12, 0.24)),
                (rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(0, 3.14)),
                mat_idx=5,
                rng=rng,
            )

    else:  # rubble
        add_rubble_mound_base(bm, 1.32, 1.20, 0.58, mat_idx=5, rng=rng, rings=5, segs=16)
        for i in range(16):
            ang = i * 0.78 + rng.uniform(-0.2, 0.2)
            rad = rng.uniform(0.12, 1.05)
            z = 0.12 + max(0.0, (1.0 - rad / 1.25) * 0.48)
            mat_i = 1 if i % 3 == 0 else (3 if i == 4 else 5)
            add_jagged_slab(
                bm,
                (rad * math.cos(ang), rad * math.sin(ang), z),
                (rng.uniform(0.32, 0.68), rng.uniform(0.26, 0.52), rng.uniform(0.10, 0.22)),
                (rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6), rng.uniform(0, 3.14)),
                mat_idx=mat_i,
                rng=rng,
            )
        # Crushed HVAC box & protruding concrete ribs + rebar
        add_box(bm, (-0.32, 0.25, 0.52), (0.34, 0.38, 0.24), mat_idx=3, rot=(0.35, -0.45, 0.5))
        add_rebar_cluster(bm, (0.05, -0.08, 0.54), (0.1, -0.2, 1.0), 9, 0.60, mat_idx=4, rng=rng)

    return finalize_mesh_obj(f"bldg_office_{state}", bm, mats)


def build_bldg_historic(state: str):
    """
    Ornate pitched-roof urban/citadel heritage mid-rise (~4.1u intact, 3.1u damaged, 0.58u rubble).
    """
    clear_scene()
    m_brick = build_tex_mat("HistoricMasonry", "historic_intact" if state == "intact" else "historic_damaged")
    m_slate = build_tex_mat("HistoricSlate", "historic_slate")
    m_stone = make_scalar_mat("HistoricStone", (0.72, 0.66, 0.56), metallic=0.0, roughness=0.78)
    m_trim = make_scalar_mat("HistoricCopper", (0.28, 0.42, 0.38), metallic=0.45, roughness=0.46)
    m_warm = make_scalar_mat("HistoricGlow", (1.0, 0.78, 0.40), metallic=0.0, roughness=0.25, emit_color=(1.0, 0.75, 0.35), emit_strength=2.2)
    m_rubble = build_tex_mat("RubbleEmber", "rubble_ember", normal_strength=1.2)
    m_char = make_scalar_mat("CharredTimber", (0.12, 0.10, 0.09), metallic=0.0, roughness=0.92)
    mats = [m_brick, m_slate, m_stone, m_trim, m_warm, m_rubble, m_char]

    bm = bmesh.new()
    rng = np.random.default_rng(3003)

    if state == "intact":
        # Rusticated stone base floor
        add_box(bm, (0, 0, 0.46), (2.18, 1.76, 0.92), mat_idx=2, uv_scale=0.55)
        add_box(bm, (0, 0, 0.94), (2.30, 1.88, 0.10), mat_idx=2)
        # Decorative stone pilasters & front entrance pediment
        for sx in (-1.05, -0.38, 0.38, 1.05):
            add_box(bm, (sx, -0.89, 0.46), (0.14, 0.10, 0.88), mat_idx=2)
            add_box(bm, (sx, 0.89, 0.46), (0.14, 0.10, 0.88), mat_idx=2)
        # Glowing grand arched doorway
        add_box(bm, (0, -0.89, 0.38), (0.42, 0.06, 0.62), mat_idx=4)

        # Brick & arched-window heritage main stories (Z = 0.98 to 2.92)
        add_box(bm, (0, 0, 1.95), (2.12, 1.70, 1.94), mat_idx=0, uv_scale=0.56)
        # Corner stone quoins & horizontal stringcourse
        add_box(bm, (0, 0, 1.96), (2.20, 1.78, 0.09), mat_idx=2)
        for sx in (-1.06, 1.06):
            for sy in (-0.85, 0.85):
                add_box(bm, (sx, sy, 1.95), (0.12, 0.12, 1.94), mat_idx=2)

        # Ornate projecting stepped cornice crown
        add_box(bm, (0, 0, 2.95), (2.28, 1.86, 0.11), mat_idx=2)
        add_box(bm, (0, 0, 3.05), (2.40, 1.98, 0.10), mat_idx=2)

        # Steep pitched mansard-hipped slate roof (Z = 3.08 to 4.02)
        add_frustum_rect(bm, 3.08, 3.96, 2.34, 1.92, 1.15, 0.36, mat_idx=1, uv_scale=0.75)
        # Copper decorative roof ridge cresting
        add_box(bm, (0, 0, 4.02), (1.22, 0.12, 0.12), mat_idx=3)
        for rx in (-0.55, 0.55):
            add_cylinder(bm, 4.04, 4.28, 0.045, 0.01, segs=6, center_xy=(rx, 0.0), mat_idx=3)

        # 3 Front & 3 Back dormer windows jutting from pitched roof
        for dx in (-0.64, 0.0, 0.64):
            for sy, sign in [(-0.78, -1.0), (0.78, 1.0)]:
                add_box(bm, (dx, sy, 3.42), (0.34, 0.36, 0.38), mat_idx=2)
                add_box(bm, (dx, sy + sign * 0.17, 3.40), (0.20, 0.04, 0.24), mat_idx=4)
                add_frustum_rect(bm, 3.60, 3.76, 0.40, 0.42, 0.04, 0.40, center_xy=(dx, sy), mat_idx=1)

        # Twin heritage brick chimneys
        for cx in (-0.72, 0.72):
            add_box(bm, (cx, 0.48, 3.82), (0.26, 0.26, 0.62), mat_idx=0, uv_scale=0.8)
            add_box(bm, (cx, 0.48, 4.14), (0.32, 0.32, 0.07), mat_idx=2)

    elif state == "damaged":
        # Intact stone base + cracked masonry walls with blown-out right corner & caved-in roof
        add_box(bm, (0, 0, 0.46), (2.18, 1.76, 0.92), mat_idx=2, uv_scale=0.55)
        add_box(bm, (0, 0, 0.94), (2.28, 1.86, 0.10), mat_idx=2)
        add_box(bm, (-0.16, 0.0, 1.90), (1.76, 1.68, 1.84), mat_idx=0, uv_scale=0.56)
        add_box(bm, (0.74, 0.08, 1.46), (0.62, 1.50, 0.98), mat_idx=0, uv_scale=0.56)
        # Surviving left half of cornice & mansard roof
        add_box(bm, (-0.38, 0.0, 2.88), (1.42, 1.84, 0.12), mat_idx=2, rot=(0.03, -0.05, 0.0))
        add_frustum_rect(bm, 2.92, 3.65, 1.38, 1.80, 0.64, 0.36, center_xy=(-0.40, 0.0), mat_idx=1, uv_scale=0.75)
        # Exposed charred roof rafters over the blown-out right roof section!
        for ry in (-0.52, -0.18, 0.18, 0.52):
            add_beam(bm, (0.22, ry, 2.86), (0.92, ry * 0.7, 2.15), radius=0.042, segs=4, mat_idx=6)
        add_beam(bm, (-0.05, 0.0, 3.55), (0.88, -0.12, 2.88), radius=0.05, segs=4, mat_idx=6)
        # Crumbled stone debris on sheared right ledge & base
        for pos, sz_s in [((0.62, -0.35, 2.08), (0.48, 0.42, 0.32)), ((0.52, 0.42, 2.02), (0.52, 0.45, 0.28))]:
            add_jagged_slab(bm, pos, sz_s, (0.2, 0.3, 0.5), mat_idx=5, rng=rng)
        for _ in range(8):
            ang = rng.uniform(0, 2 * math.pi)
            rad = rng.uniform(0.95, 1.38)
            add_jagged_slab(
                bm,
                (rad * math.cos(ang), rad * math.sin(ang), rng.uniform(0.08, 0.20)),
                (rng.uniform(0.26, 0.48), rng.uniform(0.22, 0.42), rng.uniform(0.12, 0.22)),
                (rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(0, 3.14)),
                mat_idx=2 if rng.random() > 0.5 else 5,
                rng=rng,
            )

    else:  # rubble
        add_rubble_mound_base(bm, 1.24, 1.08, 0.52, mat_idx=5, rng=rng, rings=5, segs=16)
        for i in range(15):
            ang = i * 0.85 + rng.uniform(-0.2, 0.2)
            rad = rng.uniform(0.10, 0.98)
            z = 0.10 + max(0.0, (1.0 - rad / 1.15) * 0.42)
            mat_i = 2 if i % 3 == 0 else (1 if i % 4 == 0 else 5)
            add_jagged_slab(
                bm,
                (rad * math.cos(ang), rad * math.sin(ang), z),
                (rng.uniform(0.28, 0.58), rng.uniform(0.24, 0.46), rng.uniform(0.09, 0.20)),
                (rng.uniform(-0.55, 0.55), rng.uniform(-0.55, 0.55), rng.uniform(0, 3.14)),
                mat_idx=mat_i,
                rng=rng,
            )
        # Charred snapped roof timbers sticking out
        for p0, p1 in [((-0.3, -0.2, 0.25), (-0.7, -0.5, 0.72)), ((0.2, 0.1, 0.30), (0.65, 0.45, 0.68))]:
            add_beam(bm, p0, p1, radius=0.04, segs=4, mat_idx=6)

    return finalize_mesh_obj(f"bldg_historic_{state}", bm, mats)


def build_bldg_industrial(state: str):
    """
    Power plant / refinery with twin red-white smokestacks, hyperbolic cooling tower,
    turbine hall & hazard beacons (~5.7u intact, 4.2u damaged, 0.70u rubble).
    """
    clear_scene()
    m_steel = build_tex_mat("IndSteel", "industrial_steel" if state == "intact" else "industrial_damaged")
    m_conc = make_scalar_mat("CoolingConc", (0.56, 0.57, 0.56), metallic=0.0, roughness=0.86)
    m_red = make_scalar_mat("StackRed", (0.82, 0.15, 0.11), metallic=0.15, roughness=0.45)
    m_white = make_scalar_mat("StackWhite", (0.86, 0.86, 0.84), metallic=0.15, roughness=0.45)
    m_pipe = make_scalar_mat("IndPipe", (0.34, 0.38, 0.42), metallic=0.82, roughness=0.35)
    m_beacon = make_scalar_mat("HazardBeacon", (1.0, 0.18, 0.08), metallic=0.1, roughness=0.2, emit_color=(1.0, 0.20, 0.08), emit_strength=4.5)
    m_rubble = build_tex_mat("RubbleEmber", "rubble_ember", normal_strength=1.2)
    m_dark = make_scalar_mat("ThroatDark", (0.07, 0.07, 0.08), metallic=0.0, roughness=0.95)
    mats = [m_steel, m_conc, m_red, m_white, m_pipe, m_beacon, m_rubble, m_dark]

    bm = bmesh.new()
    rng = np.random.default_rng(4004)

    def add_smokestack(cx, cy, z0, z1, r0, r1, bands=5):
        for k in range(bands):
            t0 = k / bands
            t1 = (k + 1) / bands
            zb0 = z0 + (z1 - z0) * t0
            zb1 = z0 + (z1 - z0) * t1
            rb0 = r0 * (1 - t0) + r1 * t0
            rb1 = r0 * (1 - t1) + r1 * t1
            mat_i = 2 if (k % 2 == 0) else 3
            add_cylinder(bm, zb0, zb1, rb0, rb1, segs=14, center_xy=(cx, cy), mat_idx=mat_i, cap_top=(k == bands - 1), cap_bot=(k == 0))
            if k > 0:
                add_ring_torus(bm, (cx, cy, zb0), rb0 + 0.015, 0.018, maj_segs=14, min_segs=4, mat_idx=4, smooth=False)
        # Rim catwalk & red hazard beacon
        add_ring_torus(bm, (cx, cy, z1 - 0.12), r1 + 0.05, 0.025, maj_segs=14, min_segs=5, mat_idx=4, smooth=False)
        add_cylinder(bm, z1 - 0.02, z1 + 0.01, r1 * 0.72, r1 * 0.72, segs=12, center_xy=(cx, cy), mat_idx=7)
        add_cylinder(bm, z1, z1 + 0.16, 0.045, 0.025, segs=8, center_xy=(cx + r1 * 0.7, cy), mat_idx=5)

    def add_cooling_tower(cx, cy, h=3.45, broken=False):
        # True hyperbolic concrete profile (outer shell + dark recessed interior throat)
        profile = [
            (0.88, 0.0),
            (0.76, h * 0.25),
            (0.62, h * 0.55),
            (0.58, h * 0.78),
            (0.66, h),
        ]
        if not broken:
            add_lathe(bm, profile, segs=18, center_xy=(cx, cy), mat_idx=1, cap_top=False, cap_bot=True, smooth=True)
            # Thick top lip ring + dark hollow throat interior
            add_ring_torus(bm, (cx, cy, h), 0.64, 0.045, maj_segs=18, min_segs=6, mat_idx=1, smooth=True)
            add_cylinder(bm, h - 0.55, h - 0.02, 0.52, 0.58, segs=16, center_xy=(cx, cy), mat_idx=7, cap_top=True, cap_bot=False)
        else:
            # Sheared jagged cooling tower (lower 65% standing with irregular blown-out rim)
            prof_b = profile[:3] + [(0.61, h * 0.68)]
            add_lathe(bm, prof_b, segs=16, center_xy=(cx, cy), mat_idx=1, cap_top=False, cap_bot=True, smooth=True)
            add_cylinder(bm, h * 0.45, h * 0.66, 0.56, 0.54, segs=14, center_xy=(cx, cy), mat_idx=7)
            for k in range(6):
                a = k * 1.05
                add_jagged_slab(bm, (cx + 0.58 * math.cos(a), cy + 0.58 * math.sin(a), h * 0.68), (0.34, 0.16, 0.36), (0.2, -0.2, a), mat_idx=6, rng=rng)

    if state == "intact":
        # Concrete industrial slab foundation
        add_box(bm, (0, 0, 0.08), (2.96, 2.32, 0.16), mat_idx=1)
        # Main corrugated steel turbine hall (left/front)
        add_box(bm, (-0.42, -0.24, 1.18), (1.82, 1.54, 2.04), mat_idx=0, uv_scale=0.52)
        # Sawtooth clerestory roof vents & structural roof buttresses
        for sx in (-1.02, -0.42, 0.18):
            add_frustum_rect(bm, 2.20, 2.58, 0.54, 1.48, 0.12, 1.48, center_xy=(sx, -0.24), mat_idx=4)
        # Hyperbolic concrete cooling tower (right rear)
        add_cooling_tower(0.76, 0.24, h=3.60, broken=False)
        # Twin tall aviation-striped smokestacks (left rear)
        add_smokestack(-0.98, 0.68, 0.16, 5.65, 0.24, 0.14, bands=6)
        add_smokestack(-0.34, 0.68, 0.16, 5.15, 0.22, 0.13, bands=5)
        # Overhead metallic pipe rack & horizontal pressurized reactor drum
        add_curved_tube(bm, [(-0.2, -0.3, 2.35), (0.15, -0.3, 2.55), (0.55, 0.12, 2.55), (0.65, 0.18, 1.80)], 0.085, segs=8, mat_idx=4)
        add_curved_tube(bm, [(-0.7, 0.1, 2.28), (-0.7, 0.68, 2.28)], 0.075, segs=8, mat_idx=4)
        add_beam(bm, (0.28, -0.82, 0.65), (1.18, -0.82, 0.65), radius=0.22, segs=12, mat_idx=3, smooth=True)
        add_box(bm, (0.42, -0.82, 0.34), (0.12, 0.36, 0.42), mat_idx=1)
        add_box(bm, (1.04, -0.82, 0.34), (0.12, 0.36, 0.42), mat_idx=1)
        # Glowing hazard beacon on turbine hall corner
        add_cylinder(bm, 2.56, 2.74, 0.06, 0.04, segs=8, center_xy=(-1.22, -0.92), mat_idx=5)

    elif state == "damaged":
        add_box(bm, (0, 0, 0.08), (2.96, 2.32, 0.16), mat_idx=1)
        # Caved-in charred turbine hall
        add_box(bm, (-0.52, -0.22, 0.96), (1.56, 1.48, 1.62), mat_idx=0, uv_scale=0.52)
        add_jagged_slab(bm, (-0.10, -0.28, 1.85), (0.95, 0.85, 0.22), (0.28, -0.22, 0.15), mat_idx=6, rng=rng)
        # Damaged cooling tower
        add_cooling_tower(0.76, 0.24, h=3.55, broken=True)
        # One smokestack intact-ish (charred), second stack snapped in half and leaning!
        add_smokestack(-0.98, 0.68, 0.16, 4.15, 0.24, 0.16, bands=4)
        add_smokestack(-0.34, 0.68, 0.16, 2.25, 0.22, 0.18, bands=3)
        # Fallen upper smokestack chunk lying tilted on turbine roof
        add_beam(bm, (-0.28, 0.55, 2.22), (0.38, -0.45, 1.72), radius=0.16, segs=10, mat_idx=2, smooth=True)
        # Ruptured twisted overhead pipe
        add_curved_tube(bm, [(-0.2, -0.3, 1.95), (0.12, -0.5, 2.22), (0.28, -0.75, 1.65)], 0.08, segs=8, mat_idx=4)
        add_rebar_cluster(bm, (0.18, -0.25, 1.85), (0.4, -0.4, 0.8), 8, 0.72, mat_idx=4, rng=rng)
        for _ in range(9):
            ang = rng.uniform(0, 2 * math.pi)
            rad = rng.uniform(1.1, 1.6)
            add_jagged_slab(
                bm,
                (rad * math.cos(ang), rad * math.sin(ang), rng.uniform(0.10, 0.22)),
                (rng.uniform(0.32, 0.56), rng.uniform(0.24, 0.48), rng.uniform(0.12, 0.22)),
                (rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(0, 3.14)),
                mat_idx=6,
                rng=rng,
            )

    else:  # rubble
        add_rubble_mound_base(bm, 1.56, 1.28, 0.62, mat_idx=6, rng=rng, rings=5, segs=18)
        for i in range(16):
            ang = i * 0.8 + rng.uniform(-0.2, 0.2)
            rad = rng.uniform(0.12, 1.22)
            z = 0.12 + max(0.0, (1.0 - rad / 1.45) * 0.48)
            mat_i = 1 if i % 3 == 0 else (0 if i % 4 == 0 else 6)
            add_jagged_slab(
                bm,
                (rad * math.cos(ang), rad * math.sin(ang), z),
                (rng.uniform(0.34, 0.68), rng.uniform(0.26, 0.54), rng.uniform(0.10, 0.22)),
                (rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6), rng.uniform(0, 3.14)),
                mat_idx=mat_i,
                rng=rng,
            )
        # Fallen red-and-white smokestack drum lying across the wreckage!
        add_beam(bm, (-0.88, 0.35, 0.34), (0.45, -0.18, 0.62), radius=0.17, segs=10, mat_idx=2, smooth=True)
        add_beam(bm, (0.45, -0.18, 0.62), (0.95, -0.38, 0.72), radius=0.15, segs=10, mat_idx=3, smooth=True)
        # Twisted refinery pipes
        add_curved_tube(bm, [(-0.4, -0.5, 0.25), (0.0, -0.35, 0.82), (0.45, 0.15, 0.55)], 0.065, segs=6, mat_idx=4)

    return finalize_mesh_obj(f"bldg_industrial_{state}", bm, mats)


# ---------------------------------------------------------------------------
# PART 2: 7 DESTRUCTIBLE STAGE LANDMARKS (7 GLBs)
# ---------------------------------------------------------------------------
def build_landmark_caldera_spire():
    """
    Stage 1 (Caldera Isle): Volcanic obsidian hexagonal basalt column spire
    riven with glowing molten lava fissures & a pulsing Xylar resonance crystal! (~9.2u tall)
    """
    clear_scene()
    m_basalt = build_tex_mat("CalderaBasalt", "basalt_lava", normal_strength=1.3, emit_mult=1.25)
    m_obsidian = make_scalar_mat("ObsidianGloss", (0.09, 0.10, 0.13), metallic=0.22, roughness=0.28)
    m_lava = make_scalar_mat("MoltenLava", (1.0, 0.35, 0.04), metallic=0.0, roughness=0.2, emit_color=(1.0, 0.42, 0.06), emit_strength=5.5)
    m_crystal = make_scalar_mat("ResonanceCrystal", (0.72, 0.22, 1.0), metallic=0.15, roughness=0.14, emit_color=(0.78, 0.24, 1.0), emit_strength=4.5)
    mats = [m_basalt, m_obsidian, m_lava, m_crystal]

    bm = bmesh.new()
    rng = np.random.default_rng(5001)

    # Craggy volcanic base plinth with glowing magma ring fracture
    add_cylinder(bm, 0.0, 0.55, 2.05, 1.72, segs=9, mat_idx=0, smooth=False)
    add_ring_torus(bm, (0, 0, 0.42), 1.52, 0.12, maj_segs=18, min_segs=6, mat_idx=2, smooth=True)

    # Clustered stepped hexagonal basalt columns spiraling organically into a jagged twin-peak spire
    columns = [
        # (x, y, height, r_bot, r_top, mat_idx)
        (0.0, 0.0, 8.85, 0.62, 0.16, 0),
        (0.42, 0.28, 7.15, 0.48, 0.14, 1),
        (-0.48, 0.22, 6.40, 0.50, 0.18, 0),
        (0.18, -0.52, 5.75, 0.46, 0.16, 1),
        (-0.36, -0.46, 4.95, 0.45, 0.20, 0),
        (0.88, -0.15, 4.35, 0.44, 0.22, 0),
        (-0.92, -0.05, 3.85, 0.42, 0.24, 1),
        (0.05, 0.86, 4.65, 0.44, 0.20, 0),
        (-0.78, 0.65, 3.25, 0.38, 0.24, 1),
        (0.76, 0.72, 3.55, 0.40, 0.22, 0),
        (0.75, -0.82, 2.85, 0.38, 0.25, 1),
        (-0.82, -0.78, 2.55, 0.36, 0.26, 0),
        (1.32, 0.28, 2.15, 0.35, 0.24, 0),
        (-1.28, 0.35, 1.85, 0.34, 0.24, 1),
        (0.20, -1.26, 2.05, 0.36, 0.24, 0),
        (-0.15, 1.32, 2.35, 0.36, 0.22, 1),
    ]
    for cx, cy, h, rb, rt, mi in columns:
        # 2-tier natural fractured basalt column with angled chipped crown
        mid_z = h * 0.65
        rm = rb * 0.55 + rt * 0.45
        rot_z = float(rng.uniform(0, math.pi / 3.0))
        add_cylinder(bm, 0.0, mid_z, rb, rm, segs=6, center_xy=(cx, cy), mat_idx=mi, rot_z=rot_z, smooth=False, uv_repeats=1.5)
        add_cylinder(bm, mid_z, h, rm * 0.96, rt, segs=6, center_xy=(cx, cy), mat_idx=mi, rot_z=rot_z, smooth=False, uv_repeats=1.5)
        # Crown point shard
        add_cylinder(bm, h, h + rb * 0.85, rt, 0.02, segs=6, center_xy=(cx, cy), mat_idx=mi, rot_z=rot_z, smooth=False)

    # Glowing magma lava veins erupting vertically up the fissures between central columns
    for ang_deg, h_max in [(25, 6.2), (145, 5.4), (265, 5.9)]:
        a = math.radians(ang_deg)
        pts = []
        for k in range(8):
            t = k / 7.0
            rad = (1.35 * (1.0 - t) + 0.24 * t)
            wob = math.sin(t * 7.0) * 0.14
            pts.append((rad * math.cos(a + wob), rad * math.sin(a + wob), 0.35 + h_max * t))
        add_curved_tube(bm, pts, [0.11 * (1 - k / 10.0) for k in range(8)], segs=5, mat_idx=2, smooth=True)

    # Embedded glowing alien Xylar resonance crystal shard bursting out of upper flank (Stage 1 lore!)
    add_beam(bm, (-0.12, -0.10, 5.85), (-0.75, -0.85, 7.65), radius=0.16, segs=6, mat_idx=3, smooth=False)
    add_beam(bm, (0.10, 0.08, 6.35), (0.58, -0.62, 8.15), radius=0.13, segs=6, mat_idx=3, smooth=False)
    add_cylinder(bm, 8.65, 9.55, 0.14, 0.01, segs=6, center_xy=(0.0, 0.0), mat_idx=3, smooth=False)

    return finalize_mesh_obj("landmark_caldera_spire", bm, mats)


def build_landmark_osaka_citadel():
    """
    Stage 2 (Osaka Citadel): Multi-tiered traditional Japanese feudal castle keep (tenshukaku)
    with battered dry-stone ishigaki base, sweeping upturned eaves, gables & golden finials! (~7.8u tall)
    """
    clear_scene()
    m_stone = build_tex_mat("CastleIshigaki", "castle_ishigaki", normal_strength=1.2)
    m_plaster = build_tex_mat("CastlePlaster", "castle_plaster", normal_strength=1.0, emit_mult=1.2)
    m_roof = make_scalar_mat("CastleCopperRoof", (0.18, 0.34, 0.32), metallic=0.45, roughness=0.44)
    m_timber = make_scalar_mat("CastleTimber", (0.12, 0.10, 0.10), metallic=0.12, roughness=0.65)
    m_gold = make_scalar_mat("CastleGold", (0.94, 0.74, 0.22), metallic=0.92, roughness=0.22, emit_color=(0.95, 0.72, 0.20), emit_strength=0.35)
    m_lantern = make_scalar_mat("CastleLantern", (1.0, 0.76, 0.32), metallic=0.0, roughness=0.2, emit_color=(1.0, 0.72, 0.28), emit_strength=2.8)
    mats = [m_stone, m_plaster, m_roof, m_timber, m_gold, m_lantern]

    bm = bmesh.new()

    # 1) Massive battered stone fortress base plinth (ishigaki) with corner defensive buttresses
    add_frustum_rect(bm, 0.0, 1.85, 4.45, 4.45, 3.55, 3.55, mat_idx=0, uv_scale=0.52)
    # Stone parapet coping rim + outer wall perimeter
    add_box(bm, (0, 0, 1.92), (3.72, 3.72, 0.16), mat_idx=0, uv_scale=0.6)
    # Front arched stone staircase ramp approaching the keep (-Y front)
    add_frustum_rect(bm, 0.0, 1.80, 1.25, 0.90, 1.05, 0.35, center_xy=(0.0, -2.25), mat_idx=0, uv_scale=0.6)
    # Glowing stone lanterns flanking the front gate
    for lx in (-0.82, 0.82):
        add_box(bm, (lx, -2.55, 0.24), (0.18, 0.18, 0.48), mat_idx=0)
        add_box(bm, (lx, -2.55, 0.56), (0.16, 0.16, 0.18), mat_idx=5)
        add_frustum_rect(bm, 0.65, 0.78, 0.28, 0.28, 0.04, 0.04, center_xy=(lx, -2.55), mat_idx=2)

    # 2) 4 progressively stepped castle keep tiers with sweeping upturned pagoda eaves!
    tiers = [
        # (z_wall_bot, wall_h, w, d, roof_h, overhang, upturn, has_gold_band)
        (1.98, 1.02, 3.12, 3.12, 0.52, 0.52, 0.20, False),
        (3.26, 0.90, 2.48, 2.48, 0.48, 0.48, 0.20, False),
        (4.42, 0.82, 1.90, 1.90, 0.44, 0.44, 0.22, True),
        (5.48, 0.88, 1.38, 1.38, 0.54, 0.48, 0.24, True),
    ]
    for idx, (zb, wh, w, d, rh, ov, up, gold_band) in enumerate(tiers):
        add_box(bm, (0, 0, zb + wh * 0.5), (w, d, wh), mat_idx=1, uv_scale=0.58)
        if gold_band:
            # Iconic Osaka black-lacquer & gold filigree upper facade accent band!
            add_box(bm, (0, 0, zb + wh * 0.52), (w + 0.04, d + 0.04, wh * 0.34), mat_idx=3)
            add_box(bm, (0, 0, zb + wh * 0.72), (w + 0.07, d + 0.07, 0.07), mat_idx=4)
            add_box(bm, (0, 0, zb + wh * 0.32), (w + 0.07, d + 0.07, 0.07), mat_idx=4)
        # Top-tier recessed observation gallery balcony railing
        if idx == 3:
            add_box(bm, (0, 0, zb + 0.14), (w + 0.28, d + 0.28, 0.08), mat_idx=3)
            for s in (-1, 1):
                add_box(bm, (0, s * (d * 0.5 + 0.13), zb + 0.28), (w + 0.28, 0.04, 0.14), mat_idx=4)
                add_box(bm, (s * (w * 0.5 + 0.13), 0, zb + 0.28), (0.04, d + 0.28, 0.14), mat_idx=4)

        w_top = w * 0.62 if idx < 3 else 0.78
        d_top = d * 0.62 if idx < 3 else 0.22
        add_pagoda_roof(
            bm,
            z_base=zb + wh - 0.06,
            w_in=w,
            d_in=d,
            w_top=w_top,
            d_top=d_top,
            height=rh,
            overhang=ov,
            eave_upturn=up,
            mat_roof=2,
            mat_ridge=3,
            mat_gold=4,
        )

        # Ornate triangular front/back decorative gable (chidori-hafu) on tiers 0..2
        if idx < 3:
            gz = zb + wh + rh * 0.42
            gy = -(d * 0.5 + ov * 0.42)
            for sign in (-1.0, 1.0):
                add_frustum_rect(bm, gz - 0.18, gz + 0.22, w * 0.42, 0.22, 0.06, 0.22, center_xy=(0.0, sign * abs(gy)), mat_idx=2)
                add_box(bm, (0.0, sign * (abs(gy) + 0.12), gz - 0.04), (w * 0.26, 0.04, 0.16), mat_idx=4)

    # 3) Crown main roof ridge & iconic curved Golden Shachihoko finials at both ridge ends!
    z_crown = 5.48 + 0.88 - 0.06 + 0.54
    add_box(bm, (0, 0, z_crown + 0.08), (1.02, 0.18, 0.18), mat_idx=3)
    add_box(bm, (0, 0, z_crown + 0.18), (1.06, 0.12, 0.06), mat_idx=4)
    for sx in (-0.48, 0.48):
        sgn = 1.0 if sx > 0 else -1.0
        shachi_pts = [
            (sx, 0.0, z_crown + 0.14),
            (sx + sgn * 0.12, 0.0, z_crown + 0.36),
            (sx + sgn * 0.04, 0.0, z_crown + 0.62),
            (sx - sgn * 0.08, 0.0, z_crown + 0.72),
        ]
        add_curved_tube(bm, shachi_pts, [0.09, 0.075, 0.055, 0.03], segs=6, mat_idx=4, smooth=True)

    return finalize_mesh_obj("landmark_osaka_citadel", bm, mats)


def build_landmark_tokyo_tower():
    """
    Stage 3 (Tokyo Harborfront): Iconic red-and-white open-frame steel lattice communications tower
    with parabolic corner legs, X-truss bracing, dual illuminated observation decks & blinking spire! (~11.6u tall)
    """
    clear_scene()
    m_red = make_scalar_mat("TokyoIntlOrange", (0.90, 0.20, 0.10), metallic=0.32, roughness=0.36)
    m_white = make_scalar_mat("TokyoWhite", (0.92, 0.93, 0.94), metallic=0.25, roughness=0.34)
    m_conc = make_scalar_mat("TokyoBaseConc", (0.48, 0.50, 0.53), metallic=0.05, roughness=0.80)
    m_glass = make_scalar_mat("DeckGlass", (0.14, 0.22, 0.34), metallic=0.20, roughness=0.08, emit_color=(1.0, 0.84, 0.50), emit_strength=1.55)
    m_steel = make_scalar_mat("DeckSteel", (0.20, 0.22, 0.26), metallic=0.82, roughness=0.34)
    m_beacon = make_scalar_mat("SpireBeacon", (1.0, 0.10, 0.08), metallic=0.0, roughness=0.2, emit_color=(1.0, 0.12, 0.08), emit_strength=5.5)
    mats = [m_red, m_white, m_conc, m_glass, m_steel, m_beacon]

    bm = bmesh.new()

    # Parabolic radius curve matching classic Eiffel/Tokyo Tower silhouette (z from 0 to 8.6)
    def half_span(z):
        t = np.clip(z / 8.6, 0.0, 1.0)
        return float(1.48 * ((1.0 - t) ** 1.65) + 0.18)

    # 1) 4 Concrete foundation piers + base visitor pavilion arches
    s0 = half_span(0.0)
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_frustum_rect(bm, 0.0, 0.45, 0.62, 0.62, 0.46, 0.46, center_xy=(sx * s0, sy * s0), mat_idx=2)
    # Central base visitor building tucked beneath the tower arch
    add_box(bm, (0, 0, 0.42), (1.75, 1.75, 0.84), mat_idx=2)
    add_box(bm, (0, 0, 0.46), (1.78, 1.20, 0.42), mat_idx=3)
    add_box(bm, (0, 0, 0.46), (1.20, 1.78, 0.42), mat_idx=3)

    # 2) Open-frame parabolic steel lattice truss levels (alternating iconic Red / White bands!)
    z_levels = [0.35, 1.25, 2.15, 3.05, 3.95, 4.75, 5.55, 6.35, 7.15, 7.85, 8.55]
    band_mats = [0, 0, 1, 0, 1, 0, 1, 0, 1, 0]  # Red-white aviation striping

    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for k in range(len(z_levels) - 1):
        za, zb = z_levels[k], z_levels[k + 1]
        sa, sb = half_span(za), half_span(zb)
        mi = band_mats[k]
        leg_r = 0.095 - 0.0055 * k
        brace_r = 0.042 - 0.002 * k

        # 4 main sloping corner steel legs
        for sx, sy in corners:
            add_beam(bm, (sx * sa, sy * sa, za), (sx * sb, sy * sb, zb), radius=leg_r, segs=6, mat_idx=mi)

        # Horizontal perimeter tie girders + diagonal X-bracing on all 4 faces!
        for i in range(4):
            c0 = corners[i]
            c1 = corners[(i + 1) % 4]
            p00 = (c0[0] * sa, c0[1] * sa, za)
            p10 = (c1[0] * sa, c1[1] * sa, za)
            p01 = (c0[0] * sb, c0[1] * sb, zb)
            p11 = (c1[0] * sb, c1[1] * sb, zb)
            # Horizontal top tie
            add_beam(bm, p01, p11, radius=brace_r * 1.15, segs=4, mat_idx=mi)
            # Skip base arch lower opening on k==0 for iconic vaulted base arch silhouette!
            if k == 0:
                mid_z = za + (zb - za) * 0.65
                sm = half_span(mid_z)
                add_curved_tube(
                    bm,
                    [
                        (c0[0] * sa, c0[1] * sa, za + 0.25),
                        ((c0[0] * 0.55 + c1[0] * 0.45) * sm, (c0[1] * 0.55 + c1[1] * 0.45) * sm, mid_z + 0.15),
                        ((c0[0] * 0.45 + c1[0] * 0.55) * sm, (c0[1] * 0.45 + c1[1] * 0.55) * sm, mid_z + 0.15),
                        (c1[0] * sa, c1[1] * sa, za + 0.25),
                    ],
                    brace_r * 1.4,
                    segs=5,
                    mat_idx=mi,
                )
            else:
                add_beam(bm, p00, p11, radius=brace_r, segs=4, mat_idx=mi)
                add_beam(bm, p10, p01, radius=brace_r, segs=4, mat_idx=mi)

    # Central vertical elevator core shaft
    add_cylinder(bm, 0.80, 7.90, 0.17, 0.12, segs=8, mat_idx=4, smooth=False)

    # 3) Main Lower Observation Deck (two-story cantilevered steel & glowing glass deck @ Z=4.45)
    add_frustum_rect(bm, 4.18, 4.44, 1.30, 1.30, 1.72, 1.72, mat_idx=4)
    add_box(bm, (0, 0, 4.62), (1.76, 1.76, 0.36), mat_idx=3)
    add_box(bm, (0, 0, 4.84), (1.84, 1.84, 0.10), mat_idx=0)
    add_box(bm, (0, 0, 5.02), (1.56, 1.56, 0.28), mat_idx=3)
    add_box(bm, (0, 0, 5.19), (1.64, 1.64, 0.09), mat_idx=1)
    # Corner vertical observation ribs
    for sx in (-0.88, 0.0, 0.88):
        for sy in (-0.88, 0.88):
            add_box(bm, (sx, sy, 4.62), (0.08, 0.08, 0.38), mat_idx=4)

    # 4) Upper Special Observation Deck (@ Z=7.90)
    add_frustum_rect(bm, 7.62, 7.82, 0.62, 0.62, 0.88, 0.88, mat_idx=4)
    add_box(bm, (0, 0, 7.98), (0.90, 0.90, 0.30), mat_idx=3)
    add_box(bm, (0, 0, 8.16), (0.96, 0.96, 0.08), mat_idx=0)

    # 5) Tapering red-and-white broadcast spire mast (Z=8.50 to 11.55) + glowing apex beacon
    mast_segs = [(8.50, 9.25, 0.18, 0.14, 1), (9.25, 10.05, 0.14, 0.10, 0), (10.05, 10.85, 0.10, 0.06, 1), (10.85, 11.45, 0.06, 0.025, 0)]
    for z0, z1, r0, r1, mi in mast_segs:
        add_cylinder(bm, z0, z1, r0, r1, segs=8, mat_idx=mi, smooth=False)
    # Broadcast dish collars
    add_ring_torus(bm, (0, 0, 9.25), 0.24, 0.025, maj_segs=12, min_segs=4, mat_idx=4)
    add_ring_torus(bm, (0, 0, 10.10), 0.18, 0.02, maj_segs=12, min_segs=4, mat_idx=4)
    # Glowing aviation beacon orb at apex
    add_cylinder(bm, 11.42, 11.66, 0.08, 0.02, segs=10, mat_idx=5)

    return finalize_mesh_obj("landmark_tokyo_tower", bm, mats)


def build_landmark_emerald_needle():
    """
    Stage 4 (Emerald Bay / Seattle): Futuristic saucer-topped hourglass tripod observation needle! (~11.1u tall)
    """
    clear_scene()
    m_white = make_scalar_mat("NeedleWhite", (0.90, 0.92, 0.94), metallic=0.22, roughness=0.30)
    m_steel = make_scalar_mat("NeedleSteel", (0.28, 0.33, 0.39), metallic=0.82, roughness=0.32)
    m_glass = make_scalar_mat("NeedleGlass", (0.12, 0.26, 0.34), metallic=0.22, roughness=0.07, emit_color=(0.68, 0.92, 1.0), emit_strength=1.5)
    m_warm = make_scalar_mat("NeedleWarmGlow", (1.0, 0.85, 0.56), metallic=0.1, roughness=0.15, emit_color=(1.0, 0.82, 0.48), emit_strength=2.2)
    m_conc = make_scalar_mat("NeedleConc", (0.50, 0.52, 0.55), metallic=0.05, roughness=0.78)
    m_beacon = make_scalar_mat("NeedleBeacon", (0.22, 0.95, 1.0), metallic=0.1, roughness=0.15, emit_color=(0.25, 0.95, 1.0), emit_strength=5.2)
    mats = [m_white, m_steel, m_glass, m_warm, m_conc, m_beacon]

    bm = bmesh.new()

    # 1) Octagonal concrete & illuminated glass base pavilion
    add_cylinder(bm, 0.0, 0.45, 1.85, 1.72, segs=12, mat_idx=4, smooth=False)
    add_cylinder(bm, 0.45, 0.92, 1.50, 1.48, segs=12, mat_idx=2, smooth=False)
    add_cylinder(bm, 0.92, 1.04, 1.58, 1.52, segs=12, mat_idx=0, smooth=False)

    # 2) Central hexagonal steel elevator core + 3 exterior glowing elevator pods
    add_cylinder(bm, 0.95, 8.20, 0.36, 0.32, segs=6, mat_idx=1, smooth=False)
    for k in range(3):
        a = math.radians(k * 120.0 + 60.0)
        ex, ey = 0.38 * math.cos(a), 0.38 * math.sin(a)
        add_beam(bm, (ex, ey, 1.0), (ex, ey, 8.0), radius=0.035, segs=4, mat_idx=0)
        # Glowing elevator cab at staggered heights
        ez = 2.6 + k * 2.1
        add_box(bm, (ex * 1.15, ey * 1.15, ez), (0.18, 0.16, 0.34), mat_idx=3, rot=(0, 0, a))

    # 3) Iconic 3 paired hourglass-curved tripod legs! (Sweeping inward to waist at Z=5.8, flaring out to saucer!)
    def leg_radius(z):
        # Smooth hyperbolic hourglass profile
        if z <= 5.8:
            t = z / 5.8
            return 1.56 * ((1.0 - t) ** 1.75) + 0.56
        else:
            t = (z - 5.8) / 2.4
            return 0.56 + 0.72 * (t ** 1.8)

    z_samples = np.linspace(0.35, 8.20, 12)
    for leg_i in range(3):
        base_ang = math.radians(leg_i * 120.0)
        # Each tripod leg consists of TWO parallel sculpted white curved blades linked by steel cross-struts!
        pair_pts = [[], []]
        for side_idx, d_ang in enumerate((-0.11, 0.11)):
            pts = []
            radii = []
            for z in z_samples:
                r = leg_radius(float(z))
                a = base_ang + d_ang * (0.65 + 0.35 * abs(z - 5.8) / 5.8)
                pts.append((r * math.cos(a), r * math.sin(a), float(z)))
                radii.append(0.11 if z < 2.0 else 0.085)
            add_curved_tube(bm, pts, radii, segs=6, mat_idx=0, smooth=False)
            pair_pts[side_idx] = pts
        # Cross-rungs uniting the twin leg blades + radial ties to core
        for j in range(1, len(z_samples) - 1, 2):
            add_beam(bm, pair_pts[0][j], pair_pts[1][j], radius=0.04, segs=4, mat_idx=1)
            mid = (Vector(pair_pts[0][j]) + Vector(pair_pts[1][j])) * 0.5
            add_beam(bm, mid, (0, 0, float(z_samples[j])), radius=0.032, segs=4, mat_idx=1)

    # Waist structural collar ring at narrowest hourglass point
    add_ring_torus(bm, (0, 0, 5.80), 0.58, 0.055, maj_segs=18, min_segs=5, mat_idx=1, smooth=True)

    # 4) Iconic Double-Tiered Flying-Saucer Observation Halo (Z = 8.05 to 9.45, dia ~3.8u!)
    saucer_lower = [
        (0.82, 7.92),
        (1.48, 8.15),
        (1.92, 8.42),
        (1.88, 8.54),
    ]
    add_lathe(bm, saucer_lower, segs=24, mat_idx=0, smooth=True)
    # Slanted dark-glass panoramic observation deck band (glowing warm/cyan interior!)
    add_cylinder(bm, 8.52, 8.94, 1.84, 1.56, segs=24, mat_idx=2, smooth=False)
    # Illuminated equatorial accent halo ring
    add_ring_torus(bm, (0, 0, 8.52), 1.89, 0.045, maj_segs=24, min_segs=6, mat_idx=3, smooth=True)
    # Sweeping wide cantilevered saucer roof halo + upper sky-deck
    saucer_roof = [
        (1.56, 8.94),
        (1.98, 9.02),
        (1.94, 9.14),
        (1.32, 9.28),
        (0.75, 9.48),
    ]
    add_lathe(bm, saucer_roof, segs=24, mat_idx=0, smooth=True)
    # Upper dark mechanical dome cap
    add_cylinder(bm, 9.46, 9.72, 0.72, 0.42, segs=18, mat_idx=1, smooth=True)
    # Radial exterior architectural roof ribs on saucer rim
    for k in range(12):
        a = 2.0 * math.pi * k / 12.0
        add_beam(bm, (1.42 * math.cos(a), 1.42 * math.sin(a), 8.94), (1.94 * math.cos(a), 1.94 * math.sin(a), 9.04), radius=0.032, segs=4, mat_idx=1)

    # 5) Sleek needle spire mast (Z = 9.70 to 11.15) + cyan beacon tip
    add_cylinder(bm, 9.70, 10.98, 0.09, 0.022, segs=8, mat_idx=0, smooth=True)
    add_ring_torus(bm, (0, 0, 10.25), 0.18, 0.02, maj_segs=12, min_segs=4, mat_idx=1)
    add_cylinder(bm, 10.96, 11.18, 0.065, 0.015, segs=10, mat_idx=5)

    return finalize_mesh_obj("landmark_emerald_needle", bm, mats)


def build_landmark_golden_tower():
    """
    Stage 5 (Golden Strait / San Francisco): Monumental international-orange Art-Deco
    suspension bridge tower + elevated steel truss roadway + sweeping catenary cables & suspenders!
    (~10.4u tall, 9.2u cable/roadway span along X)
    """
    clear_scene()
    m_orange = make_scalar_mat("GoldenVermilion", (0.84, 0.21, 0.12), metallic=0.38, roughness=0.38)
    m_dark_o = make_scalar_mat("GoldenShadow", (0.58, 0.14, 0.08), metallic=0.45, roughness=0.44)
    m_conc = make_scalar_mat("MarinePierConc", (0.52, 0.53, 0.52), metallic=0.0, roughness=0.86)
    m_road = make_scalar_mat("BridgeAsphalt", (0.14, 0.15, 0.17), metallic=0.0, roughness=0.88)
    m_cable = make_scalar_mat("SteelCable", (0.74, 0.24, 0.15), metallic=0.65, roughness=0.36)
    m_lamp = make_scalar_mat("ArtDecoLamp", (1.0, 0.80, 0.36), metallic=0.1, roughness=0.2, emit_color=(1.0, 0.78, 0.32), emit_strength=3.6)
    m_beacon = make_scalar_mat("TowerBeacon", (1.0, 0.12, 0.08), metallic=0.0, roughness=0.2, emit_color=(1.0, 0.10, 0.08), emit_strength=5.2)
    mats = [m_orange, m_dark_o, m_conc, m_road, m_cable, m_lamp, m_beacon]

    bm = bmesh.new()

    # 1) Massive concrete marine pier base with cutwater prows (spanning Y = +-1.75)
    add_frustum_rect(bm, 0.0, 0.88, 1.85, 4.45, 1.52, 4.10, mat_idx=2)
    add_box(bm, (0, 0, 0.92), (1.62, 4.22, 0.12), mat_idx=2)

    # 2) Twin stepped Art-Deco fluted steel tower legs at Y = +-1.42 (rising to Z = 10.2)
    tier_specs = [
        # (z0, z1, x_w, y_w) — classic art-deco shrinking setbacks!
        (0.95, 3.35, 0.96, 0.74),
        (3.35, 5.55, 0.84, 0.64),
        (5.55, 7.65, 0.72, 0.56),
        (7.65, 9.55, 0.60, 0.48),
        (9.55, 10.18, 0.48, 0.42),
    ]
    for sy in (-1.42, 1.42):
        for z0, z1, xw, yw in tier_specs:
            zc = 0.5 * (z0 + z1)
            h = z1 - z0
            add_box(bm, (0, sy, zc), (xw, yw, h), mat_idx=0)
            # Art-deco fluted vertical pilaster ribs on +/-X and +/-Y faces
            add_box(bm, (0, sy, zc), (xw + 0.12, yw * 0.48, h * 0.96), mat_idx=1)
            add_box(bm, (0, sy, zc), (xw * 0.48, yw + 0.10, h * 0.96), mat_idx=0)
            # Stepped collar molding between tiers
            add_box(bm, (0, sy, z1), (xw + 0.14, yw + 0.14, 0.09), mat_idx=1)
        # Cable saddle crown & glowing red aviation beacon
        add_box(bm, (0, sy, 10.28), (0.62, 0.34, 0.22), mat_idx=1)
        add_cylinder(bm, 10.38, 10.62, 0.065, 0.025, segs=8, center_xy=(0, sy), mat_idx=6)

    # 3) 4 Art-Deco horizontal portal cross-struts above roadway + diagonal X-brace below roadway
    for zp, ph in [(4.95, 0.46), (6.75, 0.42), (8.40, 0.38), (9.78, 0.36)]:
        add_box(bm, (0, 0, zp), (0.52, 2.38, ph), mat_idx=0)
        add_box(bm, (0, 0, zp), (0.58, 2.20, ph * 0.42), mat_idx=1)
        # Art-deco vertical accent bars inside portal strut
        for py in (-0.72, -0.24, 0.24, 0.72):
            add_box(bm, (0, py, zp), (0.60, 0.08, ph * 0.85), mat_idx=0)
    # Lower portal X-bracing beneath roadway (Z = 1.05 to 2.75)
    add_beam(bm, (0, -1.25, 1.05), (0, 1.25, 2.72), radius=0.09, segs=4, mat_idx=1)
    add_beam(bm, (0, 1.25, 1.05), (0, -1.25, 2.72), radius=0.09, segs=4, mat_idx=1)
    add_box(bm, (0, 0, 2.82), (0.68, 2.65, 0.24), mat_idx=0)

    # 4) Elevated bridge roadway deck passing cleanly through the tower along X (-4.5 to +4.5)
    span_half = 4.55
    z_deck = 3.02
    add_box(bm, (0, 0, z_deck), (span_half * 2.0, 2.06, 0.16), mat_idx=3)
    # Side steel stiffening trusses & guardrails along the deck
    for sy in (-1.08, 1.08):
        add_box(bm, (0, sy, z_deck - 0.14), (span_half * 2.0, 0.10, 0.34), mat_idx=0)
        add_box(bm, (0, sy, z_deck + 0.16), (span_half * 2.0, 0.07, 0.12), mat_idx=1)
    # Glowing Art-Deco bridge streetlamps along roadway
    for lx in (-3.6, -1.8, 1.8, 3.6):
        for sy in (-0.98, 0.98):
            add_beam(bm, (lx, sy, z_deck + 0.18), (lx, sy, z_deck + 0.76), radius=0.025, segs=4, mat_idx=1)
            add_box(bm, (lx, sy, z_deck + 0.80), (0.09, 0.09, 0.12), mat_idx=5)

    # 5) Sweeping parabolic main suspension cables + vertical suspender cables!
    def cable_z(x):
        # Graceful parabolic sag from tower saddle (x=0, z=10.22) down toward deck end (x=4.55, z=3.68)
        t = abs(x) / span_half
        return 10.22 - 6.54 * (t ** 1.45)

    xs = np.linspace(-span_half, span_half, 19)
    for sy in (-1.42, 1.42):
        c_pts = [(float(x), sy, cable_z(float(x))) for x in xs]
        add_curved_tube(bm, c_pts, 0.095, segs=8, mat_idx=4, smooth=True)
        # Vertical suspender cables dropping from main cable to deck truss
        for x in (-4.0, -3.2, -2.4, -1.6, -0.85, 0.85, 1.6, 2.4, 3.2, 4.0):
            zc = cable_z(x)
            add_beam(bm, (x, sy, zc), (x, sy * 0.78, z_deck + 0.05), radius=0.022, segs=4, mat_idx=4)

    return finalize_mesh_obj("landmark_golden_tower", bm, mats)


def build_landmark_thames_clock():
    """
    Stage 6 (Thames Embankment / London): Neo-Gothic Clock Tower with 4 illuminated golden
    Gothic clock faces, ornate buttresses, Parliament hall base wing & gilded Gothic spire! (~10.2u tall)
    """
    clear_scene()
    m_stone = build_tex_mat("GothicLimestone", "gothic_limestone", normal_strength=1.1, emit_mult=1.15)
    m_clock = build_tex_mat("GothicClockFace", "clock_face", normal_strength=1.0, emit_mult=1.25)
    m_slate = build_tex_mat("GothicSlate", "historic_slate", normal_strength=1.0)
    m_trim = make_scalar_mat("GothicCarved", (0.76, 0.65, 0.47), metallic=0.0, roughness=0.76)
    m_gold = make_scalar_mat("GothicGold", (0.94, 0.74, 0.24), metallic=0.92, roughness=0.22, emit_color=(0.95, 0.76, 0.28), emit_strength=0.4)
    m_belfry = make_scalar_mat("BelfryGlow", (1.0, 0.80, 0.36), metallic=0.0, roughness=0.2, emit_color=(1.0, 0.78, 0.32), emit_strength=3.2)
    mats = [m_stone, m_clock, m_slate, m_trim, m_gold, m_belfry]

    bm = bmesh.new()

    # 1) Adjacent lower Neo-Gothic Parliament Hall base wing (gives classic London riverside grounding!)
    add_box(bm, (1.58, 0.0, 1.15), (2.25, 1.78, 2.30), mat_idx=0, uv_scale=0.52)
    add_box(bm, (1.58, 0.0, 2.34), (2.36, 1.88, 0.12), mat_idx=3)
    add_frustum_rect(bm, 2.40, 3.02, 2.26, 1.76, 1.80, 0.24, center_xy=(1.58, 0.0), mat_idx=2, uv_scale=0.8)
    for px in (0.72, 1.58, 2.44):
        for py in (-0.90, 0.90):
            add_box(bm, (px, py, 1.25), (0.14, 0.12, 2.48), mat_idx=3)
            add_cylinder(bm, 2.48, 2.95, 0.08, 0.01, segs=4, center_xy=(px, py), mat_idx=3)

    # 2) Main Gothic Clock Tower Shaft (X centered at -0.45, Z = 0 to 5.45)
    tx = -0.45
    add_box(bm, (tx, 0, 0.18), (2.18, 2.18, 0.36), mat_idx=3)
    add_box(bm, (tx, 0, 2.86), (1.88, 1.88, 5.10), mat_idx=0, uv_scale=0.48)
    # Pronounced vertical Gothic corner buttress piers & mid-face stone ribs
    for sx in (-0.96, 0.96):
        for sy in (-0.96, 0.96):
            add_box(bm, (tx + sx, sy, 2.86), (0.24, 0.24, 5.20), mat_idx=3)
    for off in (-0.36, 0.36):
        add_box(bm, (tx + off, -0.96, 2.86), (0.09, 0.08, 5.12), mat_idx=3)
        add_box(bm, (tx + off, 0.96, 2.86), (0.09, 0.08, 5.12), mat_idx=3)
        add_box(bm, (tx - 0.96, off, 2.86), (0.08, 0.09, 5.12), mat_idx=3)
        add_box(bm, (tx + 0.96, off, 2.86), (0.08, 0.09, 5.12), mat_idx=3)

    # Corbelled cantilevered stone ledge below Clock Chamber
    add_frustum_rect(bm, 5.38, 5.68, 1.94, 1.94, 2.26, 2.26, center_xy=(tx, 0.0), mat_idx=3)
    add_box(bm, (tx, 0, 5.72), (2.34, 2.34, 0.12), mat_idx=4)

    # 3) Clock Chamber (Z = 5.76 to 7.46) with 4 crisp planar-UV illuminated Golden Clock Faces!
    add_box(bm, (tx, 0, 6.61), (2.20, 2.20, 1.70), mat_idx=3)
    # Corner gothic pinnacles flanking the clock chamber
    for sx in (-1.10, 1.10):
        for sy in (-1.10, 1.10):
            add_box(bm, (tx + sx, sy, 6.66), (0.22, 0.22, 1.88), mat_idx=3)
            add_cylinder(bm, 7.60, 8.28, 0.12, 0.015, segs=4, center_xy=(tx + sx, sy), mat_idx=4)

    # Exact [0,1]x[0,1] planar quad for each of the 4 clock faces so the clock dial renders razor-sharp!
    uv_layer = bm.loops.layers.uv.verify()
    cf_half = 0.74
    cf_z0, cf_z1 = 6.61 - cf_half, 6.61 + cf_half
    cf_off = 1.125
    quad_defs = [
        # Front (-Y), Back (+Y), Left (-X), Right (+X)
        [(tx - cf_half, -cf_off, cf_z0), (tx + cf_half, -cf_off, cf_z0), (tx + cf_half, -cf_off, cf_z1), (tx - cf_half, -cf_off, cf_z1)],
        [(tx + cf_half, cf_off, cf_z0), (tx - cf_half, cf_off, cf_z0), (tx - cf_half, cf_off, cf_z1), (tx + cf_half, cf_off, cf_z1)],
        [(tx - cf_off, cf_half, cf_z0), (tx - cf_off, -cf_half, cf_z0), (tx - cf_off, -cf_half, cf_z1), (tx - cf_off, cf_half, cf_z1)],
        [(tx + cf_off, -cf_half, cf_z0), (tx + cf_off, cf_half, cf_z0), (tx + cf_off, cf_half, cf_z1), (tx + cf_off, -cf_half, cf_z1)],
    ]
    uv_quad = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for pts in quad_defs:
        vs = [bm.verts.new(p) for p in pts]
        f = bm.faces.new(vs)
        f.material_index = 1
        f.smooth = False
        for loop, uv in zip(f.loops, uv_quad):
            loop[uv_layer].uv = uv

    # Upper clock cornice + gilded cresting band
    add_box(bm, (tx, 0, 7.50), (2.36, 2.36, 0.14), mat_idx=3)
    add_box(bm, (tx, 0, 7.62), (2.28, 2.28, 0.08), mat_idx=4)

    # 4) Lower steeply pitched slate roof + glowing Ayrton Belfry Lantern + soaring Gothic spire!
    add_frustum_rect(bm, 7.64, 8.28, 2.12, 2.12, 1.18, 1.18, center_xy=(tx, 0.0), mat_idx=2, uv_scale=0.85)
    # Glowing belfry lantern chamber (Z = 8.28 to 8.84) with 8 Gothic stone pillars
    add_cylinder(bm, 8.28, 8.84, 0.56, 0.56, segs=8, center_xy=(tx, 0.0), mat_idx=5, smooth=False)
    for i in range(8):
        a = 2.0 * math.pi * i / 8.0
        px, py = tx + 0.62 * math.cos(a), 0.62 * math.sin(a)
        add_beam(bm, (px, py, 8.25), (px, py, 8.90), radius=0.05, segs=4, mat_idx=3)
    add_cylinder(bm, 8.84, 8.96, 0.72, 0.66, segs=8, center_xy=(tx, 0.0), mat_idx=4, smooth=False)
    # Steep octagonal Gothic slate spire rising to golden orb & finial (Z = 8.96 to 10.35)
    add_cylinder(bm, 8.96, 10.05, 0.62, 0.05, segs=8, center_xy=(tx, 0.0), mat_idx=2, smooth=False)
    add_cylinder(bm, 10.02, 10.18, 0.10, 0.10, segs=8, center_xy=(tx, 0.0), mat_idx=4, smooth=True)
    add_cylinder(bm, 10.18, 10.52, 0.04, 0.008, segs=6, center_xy=(tx, 0.0), mat_idx=4, smooth=False)

    return finalize_mesh_obj("landmark_thames_clock", bm, mats)


def build_landmark_xylar_pylon():
    """
    Stage 7 (Xylar Orbital Mothership): Extraterrestrial obsidian-and-violet hovering plasma
    obelisk / shield reactor pylon with angled containment claws, dual orbiting halo rings &
    blazing floating plasma crystal core! (~9.0u tall)
    """
    clear_scene()
    m_obs = build_tex_mat("XylarObsidian", "xylar_obsidian", normal_strength=1.2, emit_mult=1.2)
    m_metal = make_scalar_mat("XylarAlloy", (0.14, 0.13, 0.20), metallic=0.90, roughness=0.26)
    m_violet = make_scalar_mat("XylarViolet", (0.76, 0.18, 1.0), metallic=0.10, roughness=0.12, emit_color=(0.78, 0.20, 1.0), emit_strength=5.2)
    m_cyan = make_scalar_mat("XylarCyan", (0.15, 0.92, 1.0), metallic=0.10, roughness=0.12, emit_color=(0.18, 0.95, 1.0), emit_strength=5.5)
    mats = [m_obs, m_metal, m_violet, m_cyan]

    bm = bmesh.new()

    # 1) Heavy octagonal alien reactor anchor dais
    add_cylinder(bm, 0.0, 0.36, 1.92, 1.70, segs=8, mat_idx=1, smooth=False)
    add_cylinder(bm, 0.36, 0.72, 1.56, 1.24, segs=8, mat_idx=0, smooth=False)
    add_ring_torus(bm, (0, 0, 0.72), 1.08, 0.075, maj_segs=16, min_segs=6, mat_idx=2, smooth=True)
    # Central emitter plasma well & vertical levitation energy beam bridging the floating gap!
    add_cylinder(bm, 0.70, 0.86, 0.62, 0.45, segs=8, mat_idx=3, smooth=False)
    add_cylinder(bm, 0.82, 2.05, 0.18, 0.12, segs=10, mat_idx=3, smooth=True)

    # 2) 4 Sculpted curved metallic alien containment claws cradling the hovering obelisk
    for k in range(4):
        a = math.radians(k * 90.0 + 45.0)
        ca, sa = math.cos(a), math.sin(a)
        pts = [
            (1.55 * ca, 1.55 * sa, 0.35),
            (1.72 * ca, 1.72 * sa, 1.65),
            (1.38 * ca, 1.38 * sa, 3.35),
            (0.95 * ca, 0.95 * sa, 4.55),
        ]
        add_curved_tube(bm, pts, [0.22, 0.18, 0.13, 0.05], segs=6, mat_idx=1, smooth=False)
        # Violet glowing conduit strip hugging inner edge of each claw
        g_pts = [(p[0] * 0.86, p[1] * 0.86, p[2] + 0.10) for p in pts[:-1]]
        add_curved_tube(bm, g_pts, 0.045, segs=4, mat_idx=2, smooth=True)

    # 3) Floating segmented obsidian obelisk monolith (hovering cleanly from Z = 1.65 to 7.85!)
    # Lower inverted crystal pyramid point hovering above the dais
    add_cylinder(bm, 1.55, 2.35, 0.08, 0.78, segs=4, rot_z=math.pi / 4.0, mat_idx=0, smooth=False)
    # Main tapered faceted alien monolith body (split into 2 floating segments with a glowing core band!)
    add_cylinder(bm, 2.35, 5.10, 0.78, 0.64, segs=4, rot_z=math.pi / 4.0, mat_idx=0, smooth=False, uv_repeats=2.0)
    # Glowing cyan-violet plasma waist core separating lower & upper monolith segments
    add_cylinder(bm, 5.10, 5.55, 0.42, 0.42, segs=8, mat_idx=3, smooth=True)
    # 4 corner floating stabilizer fins around the glowing waist
    for k in range(4):
        a = math.radians(k * 90.0)
        add_box(bm, (0.76 * math.cos(a), 0.76 * math.sin(a), 5.32), (0.14, 0.24, 0.92), mat_idx=1, rot=(0, 0, a))
    # Upper obelisk crown split into 4 vertical tuning-fork prongs framing a suspended crystal!
    add_cylinder(bm, 5.55, 6.75, 0.62, 0.50, segs=4, rot_z=math.pi / 4.0, mat_idx=0, smooth=False)
    for k in range(4):
        a = math.radians(k * 90.0 + 45.0)
        add_curved_tube(
            bm,
            [(0.44 * math.cos(a), 0.44 * math.sin(a), 6.70), (0.58 * math.cos(a), 0.58 * math.sin(a), 7.85), (0.28 * math.cos(a), 0.28 * math.sin(a), 8.95)],
            [0.14, 0.11, 0.035],
            segs=5,
            mat_idx=1,
            smooth=False,
        )

    # 4) Blazing diamond plasma crystal suspended inside the open obelisk crown!
    add_cylinder(bm, 7.15, 7.95, 0.02, 0.30, segs=6, mat_idx=2, smooth=False)
    add_cylinder(bm, 7.95, 8.75, 0.30, 0.02, segs=6, mat_idx=3, smooth=False)

    # 5) Twin tilted orbital floating gyroscope containment halo rings around upper pylon!
    add_ring_torus(bm, (0, 0, 5.45), 1.38, 0.06, maj_segs=24, min_segs=6, rot=(0.42, 0.28, 0.0), mat_idx=1, smooth=True)
    add_ring_torus(bm, (0, 0, 5.45), 1.32, 0.025, maj_segs=24, min_segs=4, rot=(0.42, 0.28, 0.0), mat_idx=2, smooth=True)
    add_ring_torus(bm, (0, 0, 6.35), 1.12, 0.05, maj_segs=24, min_segs=6, rot=(-0.48, 0.35, 0.4), mat_idx=1, smooth=True)
    add_ring_torus(bm, (0, 0, 6.35), 1.06, 0.022, maj_segs=24, min_segs=4, rot=(-0.48, 0.35, 0.4), mat_idx=3, smooth=True)

    return finalize_mesh_obj("landmark_xylar_pylon", bm, mats)


# ---------------------------------------------------------------------------
# PART 3: GTDC MILITARY UNITS, PROPS & PICKUPS (8 GLBs)
# Note: Vehicles face -Y in Blender so export_yup=True maps them to +Z Forward in glTF!
# ---------------------------------------------------------------------------
def build_mil_tank():
    """
    GTDC M1-T Main Battle Tank (hull ~0.82u L x 0.44u W x 0.30u H, barrel reaches ~1.02u).
    Exports clean Tank_Chassis + child Tank_Turret for optional runtime turret aim!
    """
    clear_scene()
    m_armor = build_tex_mat("GTDC_Armor", "military_armor", normal_strength=1.0)
    m_dark = make_scalar_mat("TankDarkSteel", (0.14, 0.16, 0.18), metallic=0.80, roughness=0.42)
    m_tread = make_scalar_mat("TankTread", (0.09, 0.09, 0.10), metallic=0.35, roughness=0.74)
    m_accent = make_scalar_mat("GTDC_Stripe", (0.86, 0.64, 0.12), metallic=0.25, roughness=0.40)
    m_light = make_scalar_mat("Headlight", (1.0, 0.90, 0.56), metallic=0.0, roughness=0.15, emit_color=(1.0, 0.88, 0.50), emit_strength=4.0)
    m_optic = make_scalar_mat("OpticRed", (0.95, 0.18, 0.12), metallic=0.1, roughness=0.15, emit_color=(1.0, 0.20, 0.12), emit_strength=3.0)
    mats = [m_armor, m_dark, m_tread, m_accent, m_light, m_optic]

    # --- Chassis ---
    bm_c = bmesh.new()
    # Main sloped armored hull (facing -Y)
    add_box(bm_c, (0, 0.02, 0.135), (0.36, 0.72, 0.13), mat_idx=0, bevel=0.015, uv_scale=1.8)
    # Sloped front glacis wedge armor (-Y nose)
    add_box(bm_c, (0, -0.35, 0.115), (0.34, 0.14, 0.09), mat_idx=0, rot=(0.45, 0, 0), uv_scale=1.8)
    # Rear engine deck grille louvers (+Y rear)
    add_box(bm_c, (0, 0.25, 0.205), (0.28, 0.20, 0.02), mat_idx=1)
    # Twin side armored track pods + treads + 5 roadwheels per side!
    for sx in (-0.195, 0.195):
        # Armored ballistic side skirt
        add_box(bm_c, (sx, 0.0, 0.135), (0.075, 0.76, 0.095), mat_idx=0, bevel=0.008, uv_scale=1.8)
        # Yellow GTDC tactical stripe on skirt
        add_box(bm_c, (sx + (0.038 if sx > 0 else -0.038), -0.18, 0.14), (0.008, 0.16, 0.032), mat_idx=3)
        # Lower track loop housing
        add_box(bm_c, (sx, 0.0, 0.055), (0.068, 0.74, 0.095), mat_idx=2, bevel=0.018)
        # 5 Roadwheels + front/rear sprockets (cylinders along X)
        for wy in (-0.30, -0.15, 0.0, 0.15, 0.30):
            add_beam(bm_c, (sx - 0.04, wy, 0.052), (sx + 0.04, wy, 0.052), radius=0.042, segs=10, mat_idx=1, smooth=True)
    # Twin glowing headlights on front fenders
    for hx in (-0.14, 0.14):
        add_box(bm_c, (hx, -0.37, 0.165), (0.042, 0.03, 0.028), mat_idx=4)

    chassis = finalize_mesh_obj("Tank_Chassis", bm_c, mats, snap_ground=True)

    # --- Turret (Child of Chassis at turret ring pivot) ---
    bm_t = bmesh.new()
    # Low-profile angular composite turret with sloped wedge cheeks
    add_frustum_rect(bm_t, 0.0, 0.115, 0.30, 0.40, 0.24, 0.33, center_xy=(0, 0.02), mat_idx=0, uv_scale=2.0)
    # Front armored gun mantlet wedge
    add_box(bm_t, (0, -0.19, 0.055), (0.20, 0.09, 0.085), mat_idx=1, rot=(0.25, 0, 0))
    # Rear turret bustle rack
    add_box(bm_t, (0, 0.24, 0.065), (0.24, 0.09, 0.065), mat_idx=1)
    # Commander hatch cupola + glowing thermal sight optic
    add_cylinder(bm_t, 0.11, 0.155, 0.065, 0.06, segs=10, center_xy=(0.06, 0.04), mat_idx=1)
    add_box(bm_t, (-0.07, -0.09, 0.13), (0.045, 0.05, 0.038), mat_idx=5)
    # Whip radio antenna on rear turret
    add_beam(bm_t, (-0.10, 0.20, 0.11), (-0.12, 0.26, 0.34), radius=0.006, segs=4, mat_idx=1)
    # 120mm main smoothbore gun barrel pointing straight -Y (forward!) + bore evacuator + muzzle collar
    add_beam(bm_t, (0, -0.20, 0.062), (0, -0.66, 0.062), radius=0.022, segs=10, mat_idx=1, smooth=True)
    add_beam(bm_t, (0, -0.34, 0.062), (0, -0.46, 0.062), radius=0.032, segs=10, mat_idx=0, smooth=True)
    add_beam(bm_t, (0, -0.64, 0.062), (0, -0.68, 0.062), radius=0.028, segs=10, mat_idx=1, smooth=True)

    finalize_mesh_obj("Tank_Turret", bm_t, mats, snap_ground=False, parent=chassis, location=(0.0, -0.02, 0.195))
    return chassis


def build_mil_heli():
    """
    GTDC Valkyrie Twin-Turbine Attack Helicopter (~1.35u L x 1.12u rotor dia x 0.44u H).
    Exports clean Heli_Fuselage + child Heli_MainRotor + child Heli_TailRotor!
    """
    clear_scene()
    m_armor = build_tex_mat("HeliArmor", "military_armor", normal_strength=1.0)
    m_dark = make_scalar_mat("HeliDark", (0.14, 0.16, 0.19), metallic=0.82, roughness=0.38)
    m_glass = make_scalar_mat("CockpitGlass", (0.08, 0.20, 0.28), metallic=0.25, roughness=0.06, emit_color=(0.15, 0.72, 0.90), emit_strength=0.65)
    m_accent = make_scalar_mat("HeliAccent", (0.90, 0.62, 0.10), metallic=0.30, roughness=0.38)
    m_red = make_scalar_mat("MissileTip", (0.88, 0.16, 0.12), metallic=0.25, roughness=0.35)
    m_nav = make_scalar_mat("NavLight", (1.0, 0.20, 0.10), metallic=0.0, roughness=0.15, emit_color=(1.0, 0.25, 0.10), emit_strength=4.5)
    mats = [m_armor, m_dark, m_glass, m_accent, m_red, m_nav]

    # --- Fuselage (facing -Y) ---
    bm_f = bmesh.new()
    # Sleek faceted tandem fuselage core
    add_box(bm_f, (0, -0.02, 0.22), (0.22, 0.62, 0.18), mat_idx=0, bevel=0.025, uv_scale=1.6)
    # Tapered angular nose cone (-Y)
    add_box(bm_f, (0, -0.44, 0.18), (0.16, 0.26, 0.12), mat_idx=0, rot=(0.18, 0, 0), bevel=0.02, uv_scale=1.6)
    # Glossy faceted tandem cockpit canopy
    add_box(bm_f, (0, -0.26, 0.28), (0.165, 0.34, 0.115), mat_idx=2, rot=(0.20, 0, 0), bevel=0.022)
    # Chin FLIR sensor ball & 30mm rotary autocannon
    add_cylinder(bm_f, 0.08, 0.14, 0.042, 0.042, segs=10, center_xy=(0, -0.50), mat_idx=1)
    add_beam(bm_f, (0, -0.42, 0.11), (0, -0.62, 0.095), radius=0.014, segs=6, mat_idx=1)

    # Twin side turbine engine nacelles with intakes & exhaust shrouds
    for sx in (-0.145, 0.145):
        add_box(bm_f, (sx, 0.06, 0.28), (0.095, 0.36, 0.095), mat_idx=0, bevel=0.015, uv_scale=1.8)
        add_box(bm_f, (sx, -0.12, 0.28), (0.075, 0.04, 0.072), mat_idx=1)
        add_box(bm_f, (sx, 0.25, 0.28), (0.072, 0.05, 0.068), mat_idx=1)

    # Stub weapons wings + twin 4-tube rocket pods + underwing AGM missiles!
    for sx in (-1.0, 1.0):
        add_box(bm_f, (sx * 0.24, -0.02, 0.21), (0.28, 0.14, 0.032), mat_idx=0, rot=(0.0, sx * 0.12, 0.0), uv_scale=1.8)
        # Rocket pod
        add_beam(bm_f, (sx * 0.23, -0.10, 0.155), (sx * 0.23, 0.09, 0.155), radius=0.042, segs=10, mat_idx=1, smooth=True)
        add_beam(bm_f, (sx * 0.23, -0.11, 0.155), (sx * 0.23, -0.09, 0.155), radius=0.036, segs=8, mat_idx=4, smooth=True)
        # Outer AGM missile rack
        add_beam(bm_f, (sx * 0.35, -0.14, 0.165), (sx * 0.35, 0.07, 0.165), radius=0.018, segs=8, mat_idx=3, smooth=True)
        add_beam(bm_f, (sx * 0.35, -0.17, 0.165), (sx * 0.35, -0.14, 0.165), radius=0.012, segs=6, mat_idx=4, smooth=True)

    # Tapered tail boom (+Y rear) + swept vertical tail fin + horizontal stabilizer
    add_beam(bm_f, (0, 0.26, 0.23), (0, 0.78, 0.25), radius=0.052, segs=6, mat_idx=0)
    add_box(bm_f, (0, 0.74, 0.34), (0.032, 0.16, 0.22), mat_idx=0, rot=(-0.28, 0, 0), uv_scale=1.8)
    add_box(bm_f, (0, 0.76, 0.44), (0.038, 0.06, 0.032), mat_idx=5)
    add_box(bm_f, (0, 0.62, 0.25), (0.30, 0.08, 0.022), mat_idx=0)
    # GTDC yellow accent band on tail boom
    add_beam(bm_f, (0, 0.44, 0.238), (0, 0.52, 0.241), radius=0.056, segs=6, mat_idx=3)

    # Twin tubular landing skids & angled struts resting cleanly on Z = 0!
    for sx in (-0.15, 0.15):
        add_beam(bm_f, (sx, -0.34, 0.018), (sx, 0.22, 0.018), radius=0.016, segs=6, mat_idx=1)
        add_beam(bm_f, (sx, -0.34, 0.018), (sx, -0.39, 0.05), radius=0.014, segs=6, mat_idx=1)
        add_beam(bm_f, (sx, -0.16, 0.018), (sx * 0.62, -0.14, 0.14), radius=0.013, segs=5, mat_idx=1)
        add_beam(bm_f, (sx, 0.12, 0.018), (sx * 0.62, 0.10, 0.14), radius=0.013, segs=5, mat_idx=1)

    # Main rotor mast shaft
    add_cylinder(bm_f, 0.31, 0.41, 0.036, 0.028, segs=10, center_xy=(0, -0.02), mat_idx=1)

    fuselage = finalize_mesh_obj("Heli_Fuselage", bm_f, mats, snap_ground=True)

    # --- Main 4-Blade Rotor (Child of Fuselage) ---
    bm_mr = bmesh.new()
    add_cylinder(bm_mr, -0.02, 0.03, 0.058, 0.048, segs=10, mat_idx=1)
    for k in range(4):
        a = math.radians(k * 90.0 + 35.0)
        ca, sa = math.cos(a), math.sin(a)
        add_box(bm_mr, (0.31 * ca, 0.31 * sa, 0.008), (0.56, 0.042, 0.010), mat_idx=1, rot=(0, 0, a))
        # High-visibility yellow blade tips
        add_box(bm_mr, (0.56 * ca, 0.56 * sa, 0.008), (0.06, 0.043, 0.011), mat_idx=3, rot=(0, 0, a))
    finalize_mesh_obj("Heli_MainRotor", bm_mr, mats, snap_ground=False, parent=fuselage, location=(0.0, -0.02, 0.41))

    # --- Tail 4-Blade Rotor (Child of Fuselage) ---
    bm_tr = bmesh.new()
    add_beam(bm_tr, (-0.01, 0, 0), (0.04, 0, 0), radius=0.018, segs=8, mat_idx=1)
    for k in range(4):
        a = math.radians(k * 90.0)
        add_box(bm_tr, (0.032, 0.075 * math.cos(a), 0.075 * math.sin(a)), (0.008, 0.13, 0.022), mat_idx=1, rot=(a, 0, 0))
    finalize_mesh_obj("Heli_TailRotor", bm_tr, mats, snap_ground=False, parent=fuselage, location=(0.025, 0.77, 0.37))
    return fuselage


def build_mil_maser():
    """
    Iconic tokusatsu sci-fi GTDC Ion-Maser Cannon Tracked Vehicle (~1.02u L x 0.52u W x 0.72u H)
    featuring armored tracked carrier, glowing cyan high-voltage capacitor banks, hydraulic mount,
    and a sculpted parabolic glowing cyan Ion-Maser Dish!
    """
    clear_scene()
    m_armor = build_tex_mat("MaserArmor", "military_armor", normal_strength=1.0)
    m_white = make_scalar_mat("MaserWhite", (0.76, 0.80, 0.84), metallic=0.35, roughness=0.34)
    m_dark = make_scalar_mat("MaserDark", (0.14, 0.16, 0.20), metallic=0.84, roughness=0.36)
    m_tread = make_scalar_mat("MaserTread", (0.09, 0.09, 0.10), metallic=0.35, roughness=0.74)
    m_hazard = make_scalar_mat("MaserAmber", (0.92, 0.66, 0.10), metallic=0.2, roughness=0.38)
    m_cyan = make_scalar_mat("MaserPlasma", (0.15, 0.94, 1.0), metallic=0.10, roughness=0.10, emit_color=(0.16, 0.94, 1.0), emit_strength=5.8)
    m_copper = make_scalar_mat("MaserCopper", (0.86, 0.48, 0.22), metallic=0.90, roughness=0.25)
    m_cab = make_scalar_mat("CabVisor", (1.0, 0.78, 0.26), metallic=0.1, roughness=0.15, emit_color=(1.0, 0.76, 0.24), emit_strength=2.8)
    mats = [m_armor, m_white, m_dark, m_tread, m_hazard, m_cyan, m_copper, m_cab]

    # --- Heavy Tracked Carrier Chassis (facing -Y) ---
    bm_c = bmesh.new()
    # Heavy flat tractor deck & armored side sponsons
    add_box(bm_c, (0, 0.02, 0.16), (0.42, 0.92, 0.14), mat_idx=0, bevel=0.015, uv_scale=1.6)
    # Forward armored tokusatsu command cab (-Y front)
    add_box(bm_c, (0, -0.34, 0.26), (0.36, 0.26, 0.16), mat_idx=1, bevel=0.02)
    add_box(bm_c, (0, -0.47, 0.275), (0.28, 0.03, 0.06), mat_idx=7)
    add_box(bm_c, (0, -0.46, 0.165), (0.38, 0.04, 0.05), mat_idx=4)
    # Heavy dual tracks + roadwheels
    for sx in (-0.23, 0.23):
        add_box(bm_c, (sx, 0.02, 0.14), (0.08, 0.94, 0.10), mat_idx=0, bevel=0.01, uv_scale=1.6)
        add_box(bm_c, (sx, 0.02, 0.058), (0.075, 0.90, 0.105), mat_idx=3, bevel=0.02)
        for wy in (-0.36, -0.18, 0.0, 0.18, 0.36):
            add_beam(bm_c, (sx - 0.042, wy, 0.055), (sx + 0.042, wy, 0.055), radius=0.046, segs=10, mat_idx=2, smooth=True)
    # Rear twin high-voltage capacitor power coils with glowing cyan energy rings!
    for sx in (-0.13, 0.13):
        add_cylinder(bm_c, 0.22, 0.38, 0.085, 0.085, segs=12, center_xy=(sx, 0.34), mat_idx=2, smooth=True)
        for rz in (0.26, 0.31, 0.36):
            add_ring_torus(bm_c, (sx, 0.34, rz), 0.092, 0.014, maj_segs=14, min_segs=5, mat_idx=5, smooth=True)
    # Central armored turret swivel pedestal & twin elevation yoke arms
    add_cylinder(bm_c, 0.22, 0.33, 0.16, 0.14, segs=12, center_xy=(0.0, 0.04), mat_idx=2, smooth=True)
    for sx in (-0.15, 0.15):
        add_beam(bm_c, (sx, 0.04, 0.28), (sx, 0.06, 0.48), radius=0.032, segs=6, mat_idx=1)

    chassis = finalize_mesh_obj("Maser_Chassis", bm_c, mats, snap_ground=True)

    # --- Iconic Parabolic Ion-Maser Dish Turret (Child of Chassis, aiming forward -Y & slightly upward!) ---
    bm_d = bmesh.new()
    # Rear cylindrical generator housing behind dish
    add_beam(bm_d, (0, 0.0, 0.0), (0, 0.22, 0.0), radius=0.11, segs=12, mat_idx=2, smooth=True)
    add_beam(bm_d, (0, 0.14, 0.0), (0, 0.18, 0.0), radius=0.12, segs=12, mat_idx=4, smooth=True)

    # Build true double-sided concave parabolic dish facing -Y!
    segs = 20
    rings = 6
    max_r = 0.27
    depth = 0.14
    front_rings, back_rings = [], []
    for k in range(rings):
        t = k / (rings - 1)
        r = 0.035 + (max_r - 0.035) * t
        y_f = -(depth * (t * t))
        y_b = y_f + 0.028
        rf, rb = [], []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            rf.append(bm_d.verts.new((r * math.cos(a), y_f, r * math.sin(a))))
            rb.append(bm_d.verts.new((r * math.cos(a), y_b, r * math.sin(a))))
        front_rings.append(rf)
        back_rings.append(rb)
    for k in range(rings - 1):
        for i in range(segs):
            j = (i + 1) % segs
            # Front concave interior face (glowing cyan rings alternating with chrome-white dish ribs)
            ff = bm_d.faces.new((front_rings[k][i], front_rings[k + 1][i], front_rings[k + 1][j], front_rings[k][j]))
            ff.material_index = 5 if k in (0, 2, 4) else 1
            ff.smooth = True
            # Rear armored dish shell
            fb = bm_d.faces.new((back_rings[k][i], back_rings[k][j], back_rings[k + 1][j], back_rings[k + 1][i]))
            fb.material_index = 1 if k % 2 == 0 else 2
            fb.smooth = True
    # Dish outer rim collar
    for i in range(segs):
        j = (i + 1) % segs
        fr = bm_d.faces.new((front_rings[-1][i], back_rings[-1][i], back_rings[-1][j], front_rings[-1][j]))
        fr.material_index = 4
        fr.smooth = True
    bm_d.normal_update()
    _apply_box_uv_to_faces(bm_d, list(bm_d.faces), scale=2.0)

    # Central copper & glowing cyan plasma Maser emitter spire + 3 tripod collector prongs!
    add_beam(bm_d, (0, 0.0, 0.0), (0, -0.32, 0.0), radius=0.026, segs=8, mat_idx=6, smooth=True)
    add_beam(bm_d, (0, -0.27, 0.0), (0, -0.37, 0.0), radius=0.042, segs=10, mat_idx=5, smooth=True)
    for k in range(3):
        a = math.radians(k * 120.0 + 30.0)
        p_rim = (max_r * 0.88 * math.cos(a), -depth * 0.80, max_r * 0.88 * math.sin(a))
        add_beam(bm_d, p_rim, (0, -0.31, 0), radius=0.014, segs=5, mat_idx=2)

    dish_obj = finalize_mesh_obj("Maser_DishTurret", bm_d, mats, snap_ground=False, parent=chassis, location=(0.0, 0.05, 0.50))
    # Slight heroic upward elevation angle (~14 deg) aiming at towering 55m kaiju!
    dish_obj.rotation_euler = Euler((math.radians(14.0), 0.0, 0.0), "XYZ")
    return chassis


def build_prop_fuel_silo():
    """
    Throwable explosive industrial fuel silo (~1.65u dia x 2.35u H).
    Domed pressure vessel, crimson/hazard stripe skin, support legs, caged ladder & warning beacon!
    """
    clear_scene()
    m_silo = build_tex_mat("FuelSiloSkin", "fuel_silo", normal_strength=1.0)
    m_steel = make_scalar_mat("SiloSteel", (0.26, 0.29, 0.33), metallic=0.82, roughness=0.38)
    m_conc = make_scalar_mat("SiloConc", (0.48, 0.49, 0.50), metallic=0.0, roughness=0.84)
    m_red = make_scalar_mat("ValveRed", (0.86, 0.14, 0.10), metallic=0.35, roughness=0.35)
    m_warn = make_scalar_mat("SiloBeacon", (1.0, 0.32, 0.06), metallic=0.1, roughness=0.15, emit_color=(1.0, 0.34, 0.06), emit_strength=4.5)
    mats = [m_silo, m_steel, m_conc, m_red, m_warn]

    bm = bmesh.new()

    # Heavy octagonal concrete pad & 6 steel support legs
    add_cylinder(bm, 0.0, 0.18, 0.90, 0.86, segs=12, mat_idx=2, smooth=False)
    for k in range(6):
        a = 2.0 * math.pi * k / 6.0
        add_beam(bm, (0.72 * math.cos(a), 0.72 * math.sin(a), 0.14), (0.64 * math.cos(a), 0.64 * math.sin(a), 0.68), radius=0.065, segs=6, mat_idx=1)
    add_ring_torus(bm, (0, 0, 0.52), 0.72, 0.045, maj_segs=18, min_segs=6, mat_idx=1, smooth=True)

    # Pressurized vertical domed cylinder tank with seamless cylindrical UVs
    profile = [
        (0.28, 0.34),
        (0.56, 0.44),
        (0.72, 0.60),
        (0.72, 1.84),
        (0.56, 2.04),
        (0.28, 2.15),
        (0.02, 2.18),
    ]
    add_lathe(bm, profile, segs=20, mat_idx=0, cap_top=True, cap_bot=True, smooth=True, uv_repeats=2.0, uv_v_scale=0.58)
    # Bolted steel structural collar bands around tank
    for rz in (0.62, 1.24, 1.82):
        add_ring_torus(bm, (0, 0, rz), 0.735, 0.024, maj_segs=20, min_segs=5, mat_idx=1, smooth=True)

    # Top pressure manifold, red wheel valve, safety catwalk railing & glowing warning beacon!
    add_cylinder(bm, 2.12, 2.32, 0.16, 0.14, segs=10, mat_idx=1, smooth=True)
    add_ring_torus(bm, (0, 0, 2.34), 0.18, 0.026, maj_segs=14, min_segs=5, mat_idx=3, smooth=True)
    add_ring_torus(bm, (0, 0, 2.14), 0.52, 0.02, maj_segs=16, min_segs=4, mat_idx=1, smooth=False)
    for k in range(6):
        a = 2.0 * math.pi * k / 6.0
        add_beam(bm, (0.50 * math.cos(a), 0.50 * math.sin(a), 1.94), (0.52 * math.cos(a), 0.52 * math.sin(a), 2.16), radius=0.016, segs=4, mat_idx=1)
    add_cylinder(bm, 2.16, 2.36, 0.055, 0.035, segs=8, center_xy=(0.40, -0.25), mat_idx=4)

    # Exterior steel maintenance ladder on front-right side + side outlet pipe manifold
    lx, ly = 0.78, 0.0
    add_beam(bm, (lx, -0.11, 0.16), (lx, -0.11, 2.06), radius=0.018, segs=5, mat_idx=1)
    add_beam(bm, (lx, 0.11, 0.16), (lx, 0.11, 2.06), radius=0.018, segs=5, mat_idx=1)
    for rz in np.linspace(0.30, 1.96, 8):
        add_beam(bm, (lx, -0.11, float(rz)), (lx, 0.11, float(rz)), radius=0.012, segs=4, mat_idx=1)
    add_curved_tube(bm, [(-0.70, 0.0, 0.92), (-0.88, 0.0, 0.92), (-0.88, 0.0, 0.18)], 0.068, segs=8, mat_idx=3)

    return finalize_mesh_obj("prop_fuel_silo", bm, mats)


def build_prop_boulder():
    """
    Sculpted volcanic/concrete monolith boulder (~1.6u x 1.45u x 1.3u) with stratified
    fractured rock planes (NOT a raw sphere!).
    """
    clear_scene()
    m_rock = build_tex_mat("BoulderRock", "boulder_rock", normal_strength=1.4, emit_mult=1.1)
    mats = [m_rock]

    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.82)
    rng = np.random.default_rng(7007)

    # Sculpt authentic angular fractured rock facets via deterministic planar cuts + ridge noise
    # Generate 10 random fracture cleavage planes to carve natural flat-ish sheared basalt faces!
    planes = []
    for _ in range(12):
        n = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.8, 1.0))).normalized()
        d = float(rng.uniform(0.56, 0.78))
        planes.append((n, d))

    for v in bm.verts:
        p = v.co.copy()
        # Slightly asymmetric monolith elongation
        p.x *= 1.12
        p.y *= 0.96
        p.z *= 0.88
        # Multi-frequency deterministic ridge/crag displacement
        w1 = math.sin(p.x * 3.8 + 0.7) * math.cos(p.y * 3.4 - 0.5) * math.sin(p.z * 4.2 + 0.3)
        w2 = math.sin(p.x * 8.1 - p.z * 6.5) * math.cos(p.y * 7.4 + p.x * 3.0)
        p += p.normalized() * (0.14 * w1 + 0.05 * w2)
        # Push vertices inward against cleavage planes to form crisp geological facets!
        for n, d in planes:
            proj = p.dot(n)
            if proj > d:
                p -= n * (proj - d) * 0.78
        # Flatten underside slightly so boulder sits naturally grounded
        if p.z < -0.52:
            p.z = -0.52 + (p.z + 0.52) * 0.25
        v.co = p

    bm.normal_update()
    for f in bm.faces:
        f.material_index = 0
        f.smooth = False  # Crisp faceted volcanic rock planes catch dramatic specular highlights!
    _apply_box_uv_to_faces(bm, list(bm.faces), scale=0.72)
    return finalize_mesh_obj("prop_boulder", bm, mats)


def build_pickup_energy():
    """
    Energy Surge Power-Up Cell (~1.1u tall): glowing golden-amber diamond power crystal +
    twin tilted titanium gyroscope containment rings & faceted cap brackets!
    """
    clear_scene()
    m_core = make_scalar_mat("EnergyCore", (1.0, 0.82, 0.14), metallic=0.10, roughness=0.12, emit_color=(1.0, 0.78, 0.12), emit_strength=4.8)
    m_bolt = make_scalar_mat("EnergyInner", (1.0, 0.95, 0.65), metallic=0.0, roughness=0.10, emit_color=(1.0, 0.95, 0.55), emit_strength=6.0)
    m_metal = make_scalar_mat("PickupTitanium", (0.24, 0.28, 0.34), metallic=0.92, roughness=0.22)
    m_gold = make_scalar_mat("PickupGold", (0.94, 0.72, 0.20), metallic=0.94, roughness=0.20)
    mats = [m_core, m_bolt, m_metal, m_gold]

    bm = bmesh.new()
    zc = 0.62
    # Central tall faceted diamond power crystal
    add_cylinder(bm, zc - 0.38, zc, 0.015, 0.22, segs=6, mat_idx=0, smooth=False)
    add_cylinder(bm, zc, zc + 0.38, 0.22, 0.015, segs=6, mat_idx=0, smooth=False)
    # 3 orbiting glowing mini lightning-bolt crystal shards
    for k in range(3):
        a = 2.0 * math.pi * k / 3.0
        cx, cy = 0.27 * math.cos(a), 0.27 * math.sin(a)
        add_cylinder(bm, zc - 0.16, zc, 0.01, 0.065, segs=4, center_xy=(cx, cy), mat_idx=1, smooth=False)
        add_cylinder(bm, zc, zc + 0.16, 0.065, 0.01, segs=4, center_xy=(cx, cy), mat_idx=1, smooth=False)
    # Top & bottom golden containment endcaps
    add_cylinder(bm, zc + 0.36, zc + 0.45, 0.11, 0.04, segs=6, mat_idx=3, smooth=False)
    add_cylinder(bm, zc - 0.45, zc - 0.36, 0.04, 0.11, segs=6, mat_idx=3, smooth=False)
    # Twin intersecting tilted titanium gyroscope rings with glowing gold inner trim
    add_ring_torus(bm, (0, 0, zc), 0.42, 0.032, maj_segs=24, min_segs=6, rot=(0.55, 0.35, 0.0), mat_idx=2, smooth=True)
    add_ring_torus(bm, (0, 0, zc), 0.38, 0.014, maj_segs=24, min_segs=4, rot=(0.55, 0.35, 0.0), mat_idx=1, smooth=True)
    add_ring_torus(bm, (0, 0, zc), 0.46, 0.028, maj_segs=24, min_segs=6, rot=(-0.55, 0.40, 0.6), mat_idx=3, smooth=True)
    # Subtle hover base glow pad ring at Z = 0.04
    add_ring_torus(bm, (0, 0, 0.04), 0.28, 0.022, maj_segs=18, min_segs=5, mat_idx=0, smooth=True)

    return finalize_mesh_obj("pickup_energy", bm, mats, snap_ground=False)


def build_pickup_health():
    """
    Health Cell Power-Up (~1.1u tall): unmistakable glowing emerald 3D beveled medical cross
    inside an octagonal silver-white containment ring frame!
    """
    clear_scene()
    m_green = make_scalar_mat("HealthCore", (0.10, 0.96, 0.44), metallic=0.10, roughness=0.14, emit_color=(0.12, 1.0, 0.45), emit_strength=4.8)
    m_mint = make_scalar_mat("HealthBright", (0.62, 1.0, 0.78), metallic=0.0, roughness=0.10, emit_color=(0.55, 1.0, 0.72), emit_strength=5.8)
    m_white = make_scalar_mat("MedWhite", (0.88, 0.92, 0.94), metallic=0.72, roughness=0.22)
    m_dark = make_scalar_mat("MedDark", (0.18, 0.24, 0.26), metallic=0.85, roughness=0.30)
    mats = [m_green, m_mint, m_white, m_dark]

    bm = bmesh.new()
    zc = 0.62
    # Iconic 3D glowing beveled Emerald Cross (visible from ALL angles: X, Y, and Z arms!)
    add_box(bm, (0, 0, zc), (0.50, 0.16, 0.16), mat_idx=0, bevel=0.028)
    add_box(bm, (0, 0, zc), (0.16, 0.50, 0.16), mat_idx=0, bevel=0.028)
    add_box(bm, (0, 0, zc), (0.16, 0.16, 0.50), mat_idx=0, bevel=0.028)
    # Bright core cube highlight at intersection
    add_box(bm, (0, 0, zc), (0.20, 0.20, 0.20), mat_idx=1, bevel=0.03)

    # Outer octagonal metallic capsule frame (horizontal & vertical containment hoops)
    add_ring_torus(bm, (0, 0, zc), 0.43, 0.038, maj_segs=8, min_segs=6, rot=(0.0, 0.0, math.pi / 8.0), mat_idx=2, smooth=False)
    add_ring_torus(bm, (0, 0, zc), 0.43, 0.032, maj_segs=8, min_segs=6, rot=(math.pi / 2.0, 0.0, 0.0), mat_idx=3, smooth=False)
    add_ring_torus(bm, (0, 0, zc), 0.43, 0.032, maj_segs=8, min_segs=6, rot=(math.pi / 2.0, 0.0, math.pi / 2.0), mat_idx=3, smooth=False)
    # Glowing base hover ring
    add_ring_torus(bm, (0, 0, 0.04), 0.28, 0.022, maj_segs=18, min_segs=5, mat_idx=0, smooth=True)

    return finalize_mesh_obj("pickup_health", bm, mats, snap_ground=False)


def build_pickup_rage():
    """
    Rage Core Power-Up (~1.15u tall): DAMM-inspired volatile crimson-and-violet plasma star crystal
    surrounded by 3 aggressive sweeping obsidian-gold orbital vortex fins!
    """
    clear_scene()
    m_crimson = make_scalar_mat("RageCrimson", (0.95, 0.04, 0.14), metallic=0.10, roughness=0.14, emit_color=(1.0, 0.04, 0.14), emit_strength=3.0)
    m_violet = make_scalar_mat("RageViolet", (0.58, 0.12, 1.0), metallic=0.12, roughness=0.14, emit_color=(0.64, 0.14, 1.0), emit_strength=3.2)
    m_obs = make_scalar_mat("RageObsidian", (0.12, 0.11, 0.15), metallic=0.88, roughness=0.24)
    m_gold = make_scalar_mat("RageGold", (0.96, 0.68, 0.18), metallic=0.92, roughness=0.22)
    mats = [m_crimson, m_violet, m_obs, m_gold]

    bm = bmesh.new()
    zc = 0.64
    # Spiky multi-axis crimson plasma core star (octahedral + diagonal spike crystals!)
    add_cylinder(bm, zc - 0.36, zc, 0.015, 0.24, segs=6, mat_idx=0, smooth=False)
    add_cylinder(bm, zc, zc + 0.36, 0.24, 0.015, segs=6, mat_idx=0, smooth=False)
    for k in range(6):
        a = 2.0 * math.pi * k / 6.0
        tilt = 0.38 if k % 2 == 0 else -0.38
        p_tip = (0.36 * math.cos(a), 0.36 * math.sin(a), zc + tilt * 0.45)
        add_beam(bm, (0, 0, zc), p_tip, radius=0.075, segs=4, mat_idx=1 if k % 2 else 0)

    # 3 Sweeping curved obsidian-and-gold orbital vortex claws spiraling around the volatile core!
    for k in range(3):
        a0 = 2.0 * math.pi * k / 3.0
        pts = []
        rads = []
        for s in range(7):
            t = s / 6.0
            a = a0 + t * 1.45
            r = 0.42 + 0.08 * math.sin(t * math.pi)
            z = zc - 0.32 + 0.64 * t
            pts.append((r * math.cos(a), r * math.sin(a), z))
            rads.append(0.02 + 0.042 * math.sin(t * math.pi))
        add_curved_tube(bm, pts, rads, segs=5, mat_idx=2, smooth=False)
        # Golden accent ridge hugging each claw
        g_pts = [(p[0] * 0.90, p[1] * 0.90, p[2]) for p in pts[1:-1]]
        add_curved_tube(bm, g_pts, 0.018, segs=4, mat_idx=3, smooth=True)

    # Pulsing crimson base hover ring
    add_ring_torus(bm, (0, 0, 0.04), 0.30, 0.025, maj_segs=18, min_segs=5, mat_idx=0, smooth=True)

    return finalize_mesh_obj("pickup_rage", bm, mats, snap_ground=False)


# ---------------------------------------------------------------------------
# Export & Geometry Telemetry
# ---------------------------------------------------------------------------
def compute_scene_stats():
    """Return total triangle count, vertex count, material count, and world bbox (W, D, H)."""
    tris = 0
    verts = 0
    mats = set()
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    bpy.context.view_layer.update()
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        me = obj.data
        me.calc_loop_triangles()
        tris += len(me.loop_triangles)
        verts += len(me.vertices)
        for m in me.materials:
            if m:
                mats.add(m.name)
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)
    dims = (max_v.x - min_v.x, max_v.y - min_v.y, max_v.z - min_v.z) if verts > 0 else (0, 0, 0)
    return {
        "tris": tris,
        "verts": verts,
        "materials": len(mats),
        "dims": [round(d, 2) for d in dims],
        "min_z": round(min_v.z, 3) if verts > 0 else 0.0,
    }


def export_glb(filename: str):
    """Export current scene to public/assets/models/env/<filename> and return stats."""
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.object.select_all(action="SELECT")
    stats = compute_scene_stats()
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=False,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_lights=False,
        export_cameras=False,
    )
    size_bytes = os.path.getsize(out_path)
    stats["file"] = filename
    stats["path"] = out_path
    stats["size_kb"] = round(size_bytes / 1024.0, 1)
    return stats


# ---------------------------------------------------------------------------
# Crisp Studio QA Contact Sheet Renderer (Re-Imports ACTUAL .glb Files!)
# ---------------------------------------------------------------------------
_FONT_5X7 = {
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    "C": ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
    "D": ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    "G": ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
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
    "_": ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
    ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
    "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
    "|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
    "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
    ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
    "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
    "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
    " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
}


def draw_text(img: np.ndarray, x: int, y: int, text: str, color=(0.95, 0.96, 1.0), scale: int = 2):
    """Draw crisp pixel text top-down onto float32 RGB canvas (H, W, 3)."""
    H, W, _ = img.shape
    cx = x
    for ch in text.upper():
        glyph = _FONT_5X7.get(ch, _FONT_5X7[" "])
        for ry, row in enumerate(glyph):
            for rx, bit in enumerate(row):
                if bit == "1":
                    y0 = y + ry * scale
                    x0 = cx + rx * scale
                    if 0 <= y0 < H and 0 <= x0 < W:
                        img[y0 : min(y0 + scale, H), x0 : min(x0 + scale, W), :] = color
        cx += 6 * scale


def configure_studio_cycles(width: int, height: int, samples: int = 24):
    """Configure fast RTX 3080 Cycles CUDA studio renderer with OpenImageDenoise."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "CUDA"
        prefs.get_devices()
        gpu_found = False
        for d in prefs.devices:
            if d.type == "CUDA":
                d.use = True
                gpu_found = True
            else:
                d.use = False
        scene.cycles.device = "GPU" if gpu_found else "CPU"
    except Exception:
        scene.cycles.device = "CPU"

    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX" if "AgX" in [e.identifier for e in scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
    scene.view_settings.exposure = 0.25


def setup_studio_lights_and_floor(bbox_center: Vector, bbox_radius: float):
    """Add dark twilight studio backdrop, 3-point lighting, and subtle circular pedestal floor."""
    scene = bpy.context.scene
    # Dark blue-slate twilight world so BOTH architecture silhouettes and glowing windows/energy pop!
    world = bpy.data.worlds.new("QAWorld")
    scene.world = world
    wnt = world.node_tree
    bg = wnt.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.045, 0.062, 0.105, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    # Matte studio floor disc at Z = -0.004
    bm = bmesh.new()
    floor_r = max(bbox_radius * 4.5, 4.0)
    add_cylinder(bm, -0.04, -0.003, floor_r, floor_r, segs=32, mat_idx=0, smooth=False)
    # Subtle glowing scale ring around object footprint
    add_ring_torus(bm, (bbox_center.x, bbox_center.y, 0.002), max(bbox_radius * 0.92, 0.4), max(bbox_radius * 0.007, 0.006), maj_segs=32, min_segs=4, mat_idx=1)
    m_floor = make_scalar_mat("QAFloor", (0.065, 0.075, 0.105), metallic=0.10, roughness=0.72)
    m_ring = make_scalar_mat("QARing", (0.25, 0.55, 0.85), metallic=0.0, roughness=0.3, emit_color=(0.25, 0.55, 0.85), emit_strength=1.2)
    finalize_mesh_obj("QA_StudioFloor", bm, [m_floor, m_ring], snap_ground=False)

    # 3-Point Studio Lighting (Warm Key Sun, Cool Sky Fill, Crisp Back-Rim Area)
    def add_sun(name, rot_deg, energy, color):
        ldata = bpy.data.lights.new(name, type="SUN")
        ldata.energy = energy
        ldata.color = color
        ldata.angle = math.radians(4.0)
        lobj = bpy.data.objects.new(name, ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.rotation_euler = Euler([math.radians(a) for a in rot_deg], "XYZ")
        return lobj

    add_sun("KeySun", (52, 8, -32), 3.6, (1.0, 0.93, 0.84))
    add_sun("FillSun", (42, -12, 118), 1.35, (0.64, 0.78, 1.0))
    add_sun("RimSun", (35, 0, 195), 2.1, (0.72, 0.86, 1.0))


def compute_objects_bbox(objs):
    bpy.context.view_layer.update()
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    found = False
    for obj in objs:
        if obj.type != "MESH":
            continue
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)
            found = True
    if not found:
        return Vector((0, 0, 0)), Vector((1, 1, 1))
    return (min_v + max_v) * 0.5, (max_v - min_v)


def render_glb_tile(
    glb_path: str,
    tile_w: int = 560,
    tile_h: int = 440,
    azim_deg: float = -36.0,
    elev_deg: float = 22.0,
    samples: int = 24,
    tmp_png: str = None,
) -> np.ndarray:
    """Re-import an actual .glb file, auto-frame a heroic 3/4 camera, render via Cycles GPU -> RGB float32 array (top-down)."""
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=glb_path)
    imported = [o for o in bpy.data.objects if o.type == "MESH"]
    center, dims = compute_objects_bbox(imported)
    radius = max(dims.length * 0.52, 0.35)

    configure_studio_cycles(tile_w, tile_h, samples=samples)
    setup_studio_lights_and_floor(center, radius)

    # Auto-frame camera tightly around bounding sphere with breathing room
    cam_data = bpy.data.cameras.new("QACam")
    cam_data.lens = 48.0
    cam_data.clip_start = 0.05
    cam_data.clip_end = 500.0
    cam_obj = bpy.data.objects.new("QACam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj

    fov = cam_data.angle_y
    dist = (radius / math.sin(fov * 0.48)) * 1.12
    az = math.radians(azim_deg)
    el = math.radians(elev_deg)
    # Front of asset is -Y in Blender; place camera in -Y/+X/+Z quadrant!
    cam_offset = Vector((
        dist * math.cos(el) * math.sin(-az),
        -dist * math.cos(el) * math.cos(-az),
        dist * math.sin(el),
    ))
    target = Vector((center.x, center.y, center.z * 0.96))
    cam_obj.location = target + cam_offset
    direction = (target - cam_obj.location).normalized()
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    out_tmp = tmp_png or os.path.join(QA_DIR, "_tile_tmp.png")
    bpy.context.scene.render.filepath = out_tmp
    bpy.ops.render.render(write_still=True)

    img = bpy.data.images.load(out_tmp, check_existing=False)
    px = np.array(img.pixels[:], dtype=np.float32).reshape((tile_h, tile_w, 4))[:, :, :3]
    bpy.data.images.remove(img)
    # Flip vertically so row 0 is top of image
    return np.flipud(px).copy()


def render_landmark_scale_lineup_tile(landmark_files, tile_w: int = 560, tile_h: int = 440, samples: int = 24) -> np.ndarray:
    """Re-import all 7 landmarks side-by-side at TRUE relative scale (plus a 5.5u kaiju scale bar!) into one lineup tile."""
    clear_scene()
    x_cursor = 0.0
    all_objs = []
    # Sort neatly left-to-right
    for fname in landmark_files:
        path = os.path.join(OUT_DIR, fname)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        added = [o for o in bpy.data.objects if o not in before]
        roots = [o for o in added if o.parent is None]
        meshes = [o for o in added if o.type == "MESH"]
        c, d = compute_objects_bbox(meshes)
        shift_x = x_cursor + d.x * 0.5 - c.x
        for r in roots:
            r.location.x += shift_x
            r.location.y -= c.y
        x_cursor += d.x + 1.6
        all_objs.extend(meshes)

    # Add a glowing 5.5u (55m) Kaiju height reference monolith on the far left for instant scale check!
    bm_ref = bmesh.new()
    add_box(bm_ref, (-2.2, 0.0, 2.75), (0.55, 0.55, 5.50), mat_idx=0)
    m_ref = make_scalar_mat("Kaiju55mRef", (0.15, 0.90, 1.0), metallic=0.1, roughness=0.2, emit_color=(0.18, 0.92, 1.0), emit_strength=2.2)
    ref_obj = finalize_mesh_obj("Kaiju_55m_Ref", bm_ref, [m_ref], snap_ground=True)
    all_objs.append(ref_obj)

    center, dims = compute_objects_bbox(all_objs)
    radius = max(dims.length * 0.45, 2.0)

    configure_studio_cycles(tile_w, tile_h, samples=samples)
    setup_studio_lights_and_floor(center, radius)

    cam_data = bpy.data.cameras.new("LineupCam")
    cam_data.lens = 42.0
    cam_data.clip_end = 500.0
    cam_obj = bpy.data.objects.new("LineupCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj

    dist = max(dims.x * 1.44, dims.z * 2.5)
    target = Vector((center.x, center.y, center.z * 0.90))
    cam_obj.location = target + Vector((dist * 0.05, -dist * 0.98, dist * 0.25))
    cam_obj.rotation_euler = (target - cam_obj.location).normalized().to_track_quat("-Z", "Y").to_euler()

    out_tmp = os.path.join(QA_DIR, "_tile_tmp.png")
    bpy.context.scene.render.filepath = out_tmp
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(out_tmp, check_existing=False)
    px = np.array(img.pixels[:], dtype=np.float32).reshape((tile_h, tile_w, 4))[:, :, :3]
    bpy.data.images.remove(img)
    return np.flipud(px).copy()


def save_rgb_png(rgb_topdown: np.ndarray, out_path: str):
    """Save a top-down float32 RGB numpy array (H, W, 3) to PNG using Blender's image writer."""
    h, w, _ = rgb_topdown.shape
    flipped = np.flipud(np.clip(rgb_topdown, 0.0, 1.0))
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = flipped
    img = bpy.data.images.new("_qa_save", width=w, height=h, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = out_path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def compose_qa_sheet(title: str, tiles, rows: int, cols: int, out_path: str, tile_w: int = 560, tile_h: int = 440):
    """Stitch labeled rendered tiles into a dark studio QA contact sheet PNG."""
    header_h = 56
    label_h = 46
    pad = 12
    cell_w = tile_w
    cell_h = tile_h + label_h
    W = cols * cell_w + (cols + 1) * pad
    H = header_h + rows * cell_h + (rows + 1) * pad

    canvas = np.zeros((H, W, 3), dtype=np.float32)
    canvas[:, :, 0] = 0.055
    canvas[:, :, 1] = 0.068
    canvas[:, :, 2] = 0.098

    # Header bar
    canvas[:header_h, :, :] = np.array([0.09, 0.115, 0.17], dtype=np.float32)
    canvas[header_h - 2 : header_h, :, :] = np.array([0.22, 0.65, 0.95], dtype=np.float32)
    draw_text(canvas, 18, 18, title, color=(0.94, 0.97, 1.0), scale=3)

    for idx, item in enumerate(tiles):
        r = idx // cols
        c = idx % cols
        x0 = pad + c * (cell_w + pad)
        y0 = header_h + pad + r * (cell_h + pad)
        # Render image
        canvas[y0 : y0 + tile_h, x0 : x0 + tile_w, :] = item["rgb"]
        # Label bar beneath tile
        ly0 = y0 + tile_h
        canvas[ly0 : ly0 + label_h, x0 : x0 + tile_w, :] = np.array([0.095, 0.115, 0.16], dtype=np.float32)
        draw_text(canvas, x0 + 10, ly0 + 7, item["line1"], color=(0.98, 0.95, 0.78), scale=2)
        draw_text(canvas, x0 + 10, ly0 + 26, item["line2"], color=(0.68, 0.84, 0.98), scale=2)
        # Subtle border around cell
        border = np.array([0.20, 0.27, 0.38], dtype=np.float32)
        canvas[y0 : y0 + cell_h, x0 : x0 + 1, :] = border
        canvas[y0 : y0 + cell_h, x0 + cell_w - 1 : x0 + cell_w, :] = border
        canvas[y0 : y0 + 1, x0 : x0 + cell_w, :] = border
        canvas[y0 + cell_h - 1 : y0 + cell_h, x0 : x0 + cell_w, :] = border

    save_rgb_png(canvas, out_path)
    tmp_f = os.path.join(QA_DIR, "_tile_tmp.png")
    if os.path.exists(tmp_f):
        os.remove(tmp_f)


# ---------------------------------------------------------------------------
# Master Pipeline Entrypoint
# ---------------------------------------------------------------------------
def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", choices=["all", "buildings", "landmarks", "military"], default="all")
    parser.add_argument("--skip-qa", action="store_true")
    parser.add_argument("--samples", type=int, default=24)
    args = parser.parse_args(argv)

    t0 = time.time()
    all_stats = {}

    building_jobs = [
        ("bldg_skyscraper_intact.glb", lambda: build_bldg_skyscraper("intact")),
        ("bldg_skyscraper_damaged.glb", lambda: build_bldg_skyscraper("damaged")),
        ("bldg_skyscraper_rubble.glb", lambda: build_bldg_skyscraper("rubble")),
        ("bldg_office_intact.glb", lambda: build_bldg_office("intact")),
        ("bldg_office_damaged.glb", lambda: build_bldg_office("damaged")),
        ("bldg_office_rubble.glb", lambda: build_bldg_office("rubble")),
        ("bldg_historic_intact.glb", lambda: build_bldg_historic("intact")),
        ("bldg_historic_damaged.glb", lambda: build_bldg_historic("damaged")),
        ("bldg_historic_rubble.glb", lambda: build_bldg_historic("rubble")),
        ("bldg_industrial_intact.glb", lambda: build_bldg_industrial("intact")),
        ("bldg_industrial_damaged.glb", lambda: build_bldg_industrial("damaged")),
        ("bldg_industrial_rubble.glb", lambda: build_bldg_industrial("rubble")),
    ]

    landmark_jobs = [
        ("landmark_caldera_spire.glb", build_landmark_caldera_spire),
        ("landmark_osaka_citadel.glb", build_landmark_osaka_citadel),
        ("landmark_tokyo_tower.glb", build_landmark_tokyo_tower),
        ("landmark_emerald_needle.glb", build_landmark_emerald_needle),
        ("landmark_golden_tower.glb", build_landmark_golden_tower),
        ("landmark_thames_clock.glb", build_landmark_thames_clock),
        ("landmark_xylar_pylon.glb", build_landmark_xylar_pylon),
    ]

    military_jobs = [
        ("mil_tank.glb", build_mil_tank),
        ("mil_heli.glb", build_mil_heli),
        ("mil_maser.glb", build_mil_maser),
        ("prop_fuel_silo.glb", build_prop_fuel_silo),
        ("prop_boulder.glb", build_prop_boulder),
        ("pickup_energy.glb", build_pickup_energy),
        ("pickup_health.glb", build_pickup_health),
        ("pickup_rage.glb", build_pickup_rage),
    ]

    run_groups = []
    if args.only in ("all", "buildings"):
        run_groups.append(("buildings", building_jobs))
    if args.only in ("all", "landmarks"):
        run_groups.append(("landmarks", landmark_jobs))
    if args.only in ("all", "military"):
        run_groups.append(("military", military_jobs))

    print("\n=== KAIJU: TITAN MELEE — Building Environment, Landmark & Military GLBs ===")
    for gname, jobs in run_groups:
        print(f"\n-- Generating group: {gname} ({len(jobs)} assets) --")
        for fname, builder in jobs:
            builder()
            st = export_glb(fname)
            all_stats[fname] = st
            d = st["dims"]
            print(
                f"  [OK] {fname:32s} | {st['tris']:5d} tris | {st['size_kb']:6.1f} KB | "
                f"dims {d[0]:.2f}x{d[1]:.2f}x{d[2]:.2f}u | mats={st['materials']}"
            )

    total_kb = sum(s["size_kb"] for s in all_stats.values())
    print(f"\nExported {len(all_stats)} GLBs in {time.time() - t0:.1f}s | Total size: {total_kb / 1024.0:.2f} MB")

    if args.skip_qa:
        return

    print("\n=== Rendering Studio Cycles GPU QA Contact Sheets (Re-Imported GLBs) ===")

    def make_tile_meta(fname, az=-36.0, el=22.0):
        st = all_stats[fname]
        d = st["dims"]
        rgb = render_glb_tile(st["path"], tile_w=540, tile_h=400, azim_deg=az, elev_deg=el, samples=args.samples)
        return {
            "rgb": rgb,
            "line1": fname.replace(".glb", ""),
            "line2": f"TRIS:{st['tris']} | {st['size_kb']:.0f}KB | H:{d[2]:.1f}U",
        }

    if args.only in ("all", "buildings"):
        btiles = [make_tile_meta(fn, az=-36.0, el=24.0) for fn, _ in building_jobs]
        out_png = os.path.join(QA_DIR, "env_buildings_qa.png")
        compose_qa_sheet(
            "KAIJU TITAN MELEE - DESTRUCTIBLE CITY BUILDINGS (INTACT / DAMAGED / RUBBLE)",
            btiles,
            rows=4,
            cols=3,
            out_path=out_png,
            tile_w=540,
            tile_h=400,
        )
        print(f"  [QA] Saved {out_png}")

    if args.only in ("all", "landmarks"):
        ltiles = []
        for fn, _ in landmark_jobs:
            az = -28.0 if fn == "landmark_golden_tower.glb" else -36.0
            el = 18.0 if fn in ("landmark_tokyo_tower.glb", "landmark_emerald_needle.glb") else 22.0
            ltiles.append(make_tile_meta(fn, az=az, el=el))
        # 8th slot: True relative-scale side-by-side lineup of all 7 landmarks vs 55m Kaiju bar!
        lineup_rgb = render_landmark_scale_lineup_tile([fn for fn, _ in landmark_jobs], tile_w=540, tile_h=400, samples=args.samples)
        ltiles.append({
            "rgb": lineup_rgb,
            "line1": "ALL 7 LANDMARKS SCALE LINEUP",
            "line2": "CYAN BAR = 5.5U (55M KAIJU)",
        })
        out_png = os.path.join(QA_DIR, "env_landmarks_qa.png")
        compose_qa_sheet(
            "KAIJU TITAN MELEE - 7 DESTRUCTIBLE STAGE LANDMARKS + SCALE LINEUP",
            ltiles,
            rows=2,
            cols=4,
            out_path=out_png,
            tile_w=540,
            tile_h=400,
        )
        print(f"  [QA] Saved {out_png}")

    if args.only in ("all", "military"):
        mtiles = []
        for fn, _ in military_jobs:
            az = -40.0 if fn.startswith("mil_") else -34.0
            el = 25.0 if fn.startswith("mil_") else 22.0
            mtiles.append(make_tile_meta(fn, az=az, el=el))
        out_png = os.path.join(QA_DIR, "env_military_qa.png")
        compose_qa_sheet(
            "KAIJU TITAN MELEE - GTDC MILITARY UNITS / THROWABLES / PICKUPS",
            mtiles,
            rows=2,
            cols=4,
            out_path=out_png,
            tile_w=540,
            tile_h=400,
        )
        print(f"  [QA] Saved {out_png}")

    print(f"\nALL DONE in {time.time() - t0:.1f}s!")


if __name__ == "__main__":
    main()
