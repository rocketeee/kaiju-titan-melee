import * as THREE from 'three';
import type { BeamStyle, TitanId, Vec3 } from '../types/game';

/** High-level VFX beam visual presets matching all 8 playable Titans. */
export type VfxBeamStyle =
  | 'atomic'
  | 'solar'
  | 'magma'
  | 'cryo'
  | 'crimson'
  | 'magenta'
  | 'lightning';

export interface BeamStylePreset {
  styleId: number;
  coreHex: number;
  mainHex: number;
  outerHex: number;
  coreRadius: number;
  sheathRadius: number;
  helixRadius: number;
  wobbleAmp: number;
  scrollSpeed: number;
  helixSpeed: number;
  hasLightning: boolean;
  hasSolarRings: boolean;
}

const STYLE_PRESETS: Record<VfxBeamStyle, BeamStylePreset> = {
  atomic: {
    styleId: 0,
    coreHex: 0xd8fbff,
    mainHex: 0x38e4ff,
    outerHex: 0x0a7eff,
    coreRadius: 0.23,
    sheathRadius: 0.56,
    helixRadius: 0.68,
    wobbleAmp: 0.036,
    scrollSpeed: 5.2,
    helixSpeed: 8.5,
    hasLightning: false,
    hasSolarRings: false,
  },
  solar: {
    styleId: 1,
    coreHex: 0xfff4c2,
    mainHex: 0xffc832,
    outerHex: 0xff7a00,
    coreRadius: 0.21,
    sheathRadius: 0.52,
    helixRadius: 0.64,
    wobbleAmp: 0.018,
    scrollSpeed: 6.8,
    helixSpeed: 10.2,
    hasLightning: false,
    hasSolarRings: true,
  },
  magma: {
    styleId: 2,
    coreHex: 0xffebb0,
    mainHex: 0xff5a22,
    outerHex: 0xb81400,
    coreRadius: 0.25,
    sheathRadius: 0.6,
    helixRadius: 0.72,
    wobbleAmp: 0.055,
    scrollSpeed: 4.8,
    helixSpeed: 6.4,
    hasLightning: false,
    hasSolarRings: false,
  },
  cryo: {
    styleId: 3,
    coreHex: 0xe2f9ff,
    mainHex: 0x48d2ff,
    outerHex: 0x1460e8,
    coreRadius: 0.2,
    sheathRadius: 0.52,
    helixRadius: 0.64,
    wobbleAmp: 0.024,
    scrollSpeed: 6.2,
    helixSpeed: 9.0,
    hasLightning: false,
    hasSolarRings: true,
  },
  crimson: {
    styleId: 4,
    coreHex: 0xffd6df,
    mainHex: 0xff264c,
    outerHex: 0xa40024,
    coreRadius: 0.17,
    sheathRadius: 0.44,
    helixRadius: 0.54,
    wobbleAmp: 0.015,
    scrollSpeed: 8.4,
    helixSpeed: 12.5,
    hasLightning: false,
    hasSolarRings: false,
  },
  magenta: {
    styleId: 5,
    coreHex: 0xfad4ff,
    mainHex: 0xd932ff,
    outerHex: 0x7e00b8,
    coreRadius: 0.24,
    sheathRadius: 0.58,
    helixRadius: 0.72,
    wobbleAmp: 0.045,
    scrollSpeed: 5.5,
    helixSpeed: 7.8,
    hasLightning: false,
    hasSolarRings: false,
  },
  lightning: {
    styleId: 6,
    coreHex: 0xfff8d6,
    mainHex: 0xffd432,
    outerHex: 0xff9400,
    coreRadius: 0.18,
    sheathRadius: 0.5,
    helixRadius: 0.66,
    wobbleAmp: 0.085,
    scrollSpeed: 9.2,
    helixSpeed: 13.5,
    hasLightning: true,
    hasSolarRings: false,
  },
};

/** Maps either a canonical BeamStyle, TitanId, or VfxBeamStyle to a VfxBeamStyle. */
export function resolveBeamStyle(
  input?: VfxBeamStyle | BeamStyle | TitanId
): VfxBeamStyle {
  if (!input) return 'atomic';
  switch (input) {
    case 'atomic':
    case 'atomic_helix':
    case 'atomic_rex':
      return 'atomic';
    case 'solar':
    case 'solar_rings':
    case 'aureus_07':
      return 'solar';
    case 'magma':
    case 'thermal_stream':
    case 'sonic_cone':
    case 'pyroclast':
    case 'carapax':
      return 'magma';
    case 'cryo':
    case 'twin_optic':
    case 'aegis_mech':
      return 'cryo';
    case 'crimson':
    case 'visor_cutter':
    case 'scytheclaw':
      return 'crimson';
    case 'magenta':
    case 'decay_ray':
    case 'abyssor':
      return 'magenta';
    case 'lightning':
    case 'triple_gravity':
    case 'tridrako_prime':
      return 'lightning';
    default:
      return 'atomic';
  }
}

export function parseColorHex(colorHex: number | string, fallback: number): number {
  if (typeof colorHex === 'number') return colorHex;
  const cleaned = colorHex.trim().replace(/^#/, '');
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// ============================================================================
// Shared GLSL Shader Sources (WebGL2 / Three.js GLSL1-compatible)
// ============================================================================

const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = m * p * 2.04;
    a *= 0.5;
  }
  return v;
}
`;

// Layer 1: Incandescent Core Cylinder
const CORE_VERT = /* glsl */ `
uniform float uTime;
uniform float uLength;
uniform float uWobbleAmp;
uniform float uStyleId;

varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDirW;

void main() {
  vUv = uv;
  vec3 pos = position;

  // Axial pinch at muzzle, slight flare toward impact
  float axial = clamp(uv.y, 0.0, 1.0);
  float flare = mix(0.65, 1.18, smoothstep(0.0, 0.12, axial));
  flare *= mix(1.0, 1.28, smoothstep(0.85, 1.0, axial));

  // Crackling vertex tremor along radial normals
  float worldY = axial * max(uLength, 1.0);
  float jitterFreq = (uStyleId > 5.5) ? 4.2 : 2.2;
  float wave1 = sin(worldY * jitterFreq - uTime * 34.0 + pos.x * 5.0);
  float wave2 = cos(worldY * (jitterFreq * 1.7) - uTime * 27.0 + pos.z * 5.0);
  float envelope = smoothstep(0.0, 0.08, axial) * smoothstep(1.0, 0.92, axial);
  float radialPulse = 1.0 + (wave1 * 0.6 + wave2 * 0.4) * uWobbleAmp * 3.2 * envelope;

  pos.x *= flare * radialPulse;
  pos.z *= flare * radialPulse;

  if (uStyleId > 5.5) {
    // Extra lateral zig-zag displacement for Tridrako gravity lightning core
    pos.x += sin(worldY * 2.8 - uTime * 42.0) * uWobbleAmp * 1.4 * envelope;
    pos.z += cos(worldY * 3.1 - uTime * 38.0) * uWobbleAmp * 1.4 * envelope;
  }

  vec4 worldPos = modelMatrix * vec4(pos, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDirW = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const CORE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uLength;
uniform float uFade;
uniform float uStyleId;
uniform float uScrollSpeed;
uniform vec3 uCoreColor;
uniform vec3 uMainColor;

varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDirW;

${GLSL_NOISE}

void main() {
  float worldY = vUv.y * max(uLength, 1.0);
  float ndv = clamp(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0);

  // High-speed axial plasma noise flicker
  float n1 = fbm(vec2(vUv.x * 4.0, worldY * 0.55 - uTime * (uScrollSpeed * 1.8)));
  float n2 = vnoise(vec2(vUv.x * 9.0 + uTime * 2.4, worldY * 1.3 - uTime * (uScrollSpeed * 2.6)));
  float flicker = 0.78 + 0.42 * (n1 * 0.65 + n2 * 0.35);

  // Style-specific rhythmic surges along core
  float pulse = 1.0;
  if (abs(uStyleId - 1.0) < 0.5) {
    // Solar Pedanium compression pulses
    pulse = 0.85 + 0.45 * pow(0.5 + 0.5 * sin(worldY * 2.4 - uTime * 20.0), 4.0);
  } else if (uStyleId > 5.5) {
    // Electric lightning surge strobe
    pulse = 0.8 + 0.55 * step(0.35, fract(sin(floor(uTime * 24.0) * 12.9898 + worldY * 0.4) * 43758.5453));
  }

  float coreMask = pow(ndv, 0.85);
  float tipFade = smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.96, vUv.y);
  vec3 col = mix(uMainColor * 1.15, uCoreColor * 1.65, pow(coreMask, 1.5)) * (0.85 + 0.22 * flicker) * (0.9 + 0.18 * (pulse - 1.0));
  float alpha = clamp(coreMask * 0.96 * tipFade * uFade, 0.0, 0.96);

  gl_FragColor = vec4(col, alpha);
}
`;

// Layer 2: Volumetric Outer Plasma Sheath
const SHEATH_VERT = /* glsl */ `
uniform float uTime;
uniform float uLength;
uniform float uWobbleAmp;

varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDirW;

void main() {
  vUv = uv;
  vec3 pos = position;
  float axial = clamp(uv.y, 0.0, 1.0);
  float worldY = axial * max(uLength, 1.0);

  // Taper outward from jaw/visor to roaring column, flaring near impact
  float profile = mix(0.55, 1.08, smoothstep(0.0, 0.16, axial));
  profile *= mix(1.0, 1.38, smoothstep(0.82, 1.0, axial));

  float breathe = 1.0 + sin(worldY * 1.4 - uTime * 16.0) * (0.06 + uWobbleAmp * 1.5);
  pos.x *= profile * breathe;
  pos.z *= profile * breathe;

  vec4 worldPos = modelMatrix * vec4(pos, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDirW = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SHEATH_FRAG = /* glsl */ `
uniform float uTime;
uniform float uLength;
uniform float uFade;
uniform float uStyleId;
uniform float uScrollSpeed;
uniform vec3 uCoreColor;
uniform vec3 uMainColor;
uniform vec3 uOuterColor;

varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDirW;

${GLSL_NOISE}

void main() {
  float worldY = vUv.y * max(uLength, 1.0);
  float ndv = clamp(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0);

  // Dual-layer UV scrolling FBM plasma noise (world-length invariant)
  float scroll1 = fbm(vec2(vUv.x * 4.0 + worldY * 0.08, worldY * 0.42 - uTime * uScrollSpeed));
  float scroll2 = fbm(vec2(vUv.x * 7.0 - uTime * 1.6, worldY * 0.85 - uTime * (uScrollSpeed * 1.45)));
  float plasma = smoothstep(0.18, 0.84, scroll1 * 0.62 + scroll2 * 0.38);

  // Style accents
  float accent = 0.0;
  if (abs(uStyleId - 1.0) < 0.5) {
    // King Joe Solar Destructor compression rings
    float ringWave = pow(0.5 + 0.5 * sin(worldY * 2.6 - uTime * 21.0), 7.0);
    accent = ringWave * 0.85;
  } else if (abs(uStyleId - 2.0) < 0.5) {
    // Molten Magma fiery tendrils
    float magma = smoothstep(0.35, 0.9, scroll2);
    accent = magma * 0.55;
  } else if (abs(uStyleId - 3.0) < 0.5) {
    // Cryo ice-crystal streaks
    float streaks = pow(vnoise(vec2(vUv.x * 16.0, worldY * 0.35 - uTime * 8.0)), 3.0);
    accent = streaks * 0.7;
  } else if (abs(uStyleId - 5.0) < 0.5) {
    // Micro-Oxygen cellular decay ripples
    float cell = sin(vUv.x * 24.0 + worldY * 1.8 - uTime * 12.0) * 0.5 + 0.5;
    accent = pow(cell, 4.0) * 0.55;
  } else if (uStyleId > 5.5) {
    // Electric lightning field crackle
    float crackle = pow(vnoise(vec2(vUv.x * 12.0 + uTime * 11.0, worldY * 1.9 - uTime * 22.0)), 3.5);
    accent = crackle * 1.1;
  }

  // Soft volumetric Fresnel edge falloff — eliminates hard cylinder edges!
  float fresnel = pow(ndv, 1.75);
  float tipFade = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.92, vUv.y);

  float energy = clamp(plasma * 0.85 + accent * 0.75, 0.0, 1.25);
  vec3 col = mix(uOuterColor * 0.85, uMainColor * 1.28, clamp(energy * fresnel * 1.2, 0.0, 1.0));
  col = mix(col, uCoreColor * 1.45, pow(clamp(energy * fresnel, 0.0, 1.0), 2.4));

  float alpha = clamp(energy * fresnel * tipFade * 0.52 * uFade, 0.0, 0.62);
  gl_FragColor = vec4(col, alpha);
}
`;

// Layer 3: Counter-Rotating Helical Energy Ribbon
const HELIX_VERT = /* glsl */ `
uniform float uTime;
uniform float uLength;
uniform float uTwistDir;

varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 pos = position;
  float axial = clamp(uv.y, 0.0, 1.0);
  float worldY = axial * max(uLength, 1.0);

  // Subtle breathing undulation along the spiral
  float pulse = 1.0 + 0.14 * sin(worldY * 1.6 - uTime * 14.0 * uTwistDir);
  float taper = mix(0.5, 1.12, smoothstep(0.0, 0.15, axial)) * mix(1.0, 1.25, smoothstep(0.85, 1.0, axial));
  pos.x *= pulse * taper;
  pos.z *= pulse * taper;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const HELIX_FRAG = /* glsl */ `
uniform float uTime;
uniform float uLength;
uniform float uFade;
uniform float uScrollSpeed;
uniform vec3 uCoreColor;
uniform vec3 uMainColor;

varying vec2 vUv;

${GLSL_NOISE}

void main() {
  float worldY = vUv.y * max(uLength, 1.0);
  // Soft ribbon cross-section falloff across u [0..1]
  float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
  float ribbonMask = pow(clamp(edge, 0.0, 1.0), 1.6);

  // Streaming energy packets shooting along the spiral
  float stream = fbm(vec2(vUv.x * 2.5, worldY * 0.55 - uTime * (uScrollSpeed * 1.7)));
  float surge = smoothstep(0.22, 0.82, stream);
  float tipFade = smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.92, vUv.y);

  vec3 col = mix(uMainColor * 1.15, uCoreColor * 1.55, pow(ribbonMask * surge, 1.5));
  float alpha = clamp(ribbonMask * (0.3 + 0.7 * surge) * tipFade * 0.62 * uFade, 0.0, 0.72);
  gl_FragColor = vec4(col, alpha);
}
`;

// Layer 4: Churning Impact / Muzzle Plasma Orb & Beam Clash Dual-Color Orb
const PLASMA_ORB_VERT = /* glsl */ `
uniform float uTime;
uniform float uNoiseAmp;

varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDirW;
varying vec3 vLocalPos;

void main() {
  vUv = uv;
  vLocalPos = position;
  vec3 pos = position;

  float disp = sin(pos.x * 7.0 + uTime * 15.0)
             * cos(pos.y * 7.0 - uTime * 13.0)
             * sin(pos.z * 7.0 + uTime * 17.0);
  pos += normal * disp * uNoiseAmp;

  vec4 worldPos = modelMatrix * vec4(pos, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDirW = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const PLASMA_ORB_FRAG = /* glsl */ `
uniform float uTime;
uniform float uFade;
uniform vec3 uCoreColor;
uniform vec3 uMainColor;
uniform vec3 uOuterColor;

varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDirW;
varying vec3 vLocalPos;

${GLSL_NOISE}

void main() {
  float ndv = clamp(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0);
  float n1 = fbm(vUv * 5.0 + vec2(uTime * 1.9, -uTime * 2.6));
  float n2 = fbm(vUv * 9.0 - vec2(uTime * 3.1, uTime * 1.7));
  float boil = smoothstep(0.18, 0.88, n1 * 0.6 + n2 * 0.4);

  // Hot center + vibrant Fresnel plasma corona (calibrated to stay saturated, zero whiteout)
  float rim = pow(1.0 - ndv, 1.8);
  float center = pow(ndv, 1.55);

  vec3 col = mix(uOuterColor * 0.95, uMainColor * 1.35, boil);
  col = mix(col, uCoreColor * 1.78, clamp(center * 0.78 + boil * 0.25, 0.0, 1.0));
  col += uMainColor * rim * 0.95;

  float alpha = clamp((0.42 + 0.5 * boil) * (0.32 + 0.62 * pow(ndv, 0.75)) * 0.72 * uFade, 0.0, 0.8);
  gl_FragColor = vec4(col, alpha);
}
`;

const CLASH_ORB_FRAG = /* glsl */ `
uniform float uTime;
uniform float uFade;
uniform float uBalance;
uniform vec3 uColorA;
uniform vec3 uColorB;

varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDirW;
varying vec3 vLocalPos;

${GLSL_NOISE}

void main() {
  float ndv = clamp(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0);
  float n1 = fbm(vUv * 6.0 + vec2(uTime * 3.2, -uTime * 2.4));
  float n2 = fbm(vUv * 11.0 - vec2(uTime * 4.5, uTime * 3.0));
  float swirl = n1 * 0.6 + n2 * 0.4;

  // Turbulent dual-faction plasma divide skewed by balance
  float split = smoothstep(-0.35, 0.35, vLocalPos.x + (swirl - 0.5) * 0.9 - uBalance * 0.35);
  vec3 factionCol = mix(uColorA, uColorB, split);

  vec3 coreWhite = vec3(1.0, 0.99, 0.96);
  vec3 col = mix(factionCol * 1.35, coreWhite * 1.85, pow(ndv, 1.8) * (0.62 + 0.38 * swirl));
  col += factionCol * pow(1.0 - ndv, 2.0) * 1.0;

  float alpha = clamp((0.48 + 0.45 * swirl) * 0.82 * uFade, 0.0, 0.86);
  gl_FragColor = vec4(col, alpha);
}
`;

// Impact / Muzzle Shock Ring Shader
const RING_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RING_FRAG = /* glsl */ `
uniform float uTime;
uniform float uFade;
uniform vec3 uCoreColor;
uniform vec3 uMainColor;

varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float angle = atan(p.y, p.x);

  float ring1 = smoothstep(0.45, 0.72, r) * smoothstep(1.0, 0.78, r);
  float rays = 0.6 + 0.4 * sin(angle * 12.0 + uTime * 14.0) * cos(angle * 7.0 - uTime * 9.0);
  float innerGlow = exp(-r * 3.2) * 0.7;

  float mask = clamp(ring1 * rays + innerGlow * 0.65, 0.0, 1.0);
  vec3 col = mix(uMainColor * 1.3, uCoreColor * 1.8, clamp(innerGlow + ring1 * 0.45, 0.0, 1.0));
  gl_FragColor = vec4(col, mask * 0.65 * uFade);
}
`;

// Pedanium / Cryo Traveling Compression Torus Shader (360-degree seamless ring)
const SOLAR_TORUS_VERT = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vViewDirW;
void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDirW = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SOLAR_TORUS_FRAG = /* glsl */ `
uniform float uFade;
uniform vec3 uCoreColor;
uniform vec3 uMainColor;
varying vec3 vNormalW;
varying vec3 vViewDirW;
void main() {
  float ndv = clamp(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0);
  vec3 col = mix(uMainColor * 1.35, uCoreColor * 1.85, pow(ndv, 1.4));
  gl_FragColor = vec4(col, (0.32 + 0.48 * ndv) * uFade);
}
`;

// Electric Lightning Bolt Ribbon Shader
const LIGHTNING_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const LIGHTNING_FRAG = /* glsl */ `
uniform float uFade;
uniform vec3 uCoreColor;
uniform vec3 uMainColor;

varying vec2 vUv;

void main() {
  float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
  float core = pow(clamp(edge, 0.0, 1.0), 3.2);
  float halo = pow(clamp(edge, 0.0, 1.0), 1.3);
  float tip = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
  vec3 col = uMainColor * halo * 1.35 + uCoreColor * core * 1.95;
  gl_FragColor = vec4(col, halo * tip * 0.88 * uFade);
}
`;

// ============================================================================
// Procedural Geometry Builders (Shared & Allocated Once)
// ============================================================================

/**
 * Builds a twisted helical ribbon strip along Y in [0, 1] with smooth UVs.
 * Two overlapping perpendicular cross-ribbons give full 3D visibility from every angle.
 */
function createHelixRibbonGeometry(
  turns: number,
  segments: number,
  radius: number,
  width: number,
  phaseOffset: number
): THREE.BufferGeometry {
  const vertsPerRow = 2;
  const vertCount = (segments + 1) * vertsPerRow;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = t * Math.PI * 2 * turns + phaseOffset;
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;

    // Binormal tilts ribbon outward slightly along radial & axial tangent
    const rx = Math.cos(angle);
    const rz = Math.sin(angle);
    const halfW = width * 0.5;

    const v0 = i * 2;
    const v1 = v0 + 1;

    positions[v0 * 3] = cx - rx * halfW * 0.55;
    positions[v0 * 3 + 1] = t - halfW * 0.06;
    positions[v0 * 3 + 2] = cz - rz * halfW * 0.55;

    positions[v1 * 3] = cx + rx * halfW * 0.55;
    positions[v1 * 3 + 1] = t + halfW * 0.06;
    positions[v1 * 3 + 2] = cz + rz * halfW * 0.55;

    uvs[v0 * 2] = 0;
    uvs[v0 * 2 + 1] = t;
    uvs[v1 * 2] = 1;
    uvs[v1 * 2 + 1] = t;

    if (i < segments) {
      const n0 = (i + 1) * 2;
      const n1 = n0 + 1;
      indices.push(v0, n0, v1, v1, n0, n1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Creates a pre-allocated dynamic lightning bolt ribbon geometry (crossed double-strip
 * so bolts read boldly from any camera angle without billboards).
 */
interface LightningBoltMesh {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  segments: number;
  seedOffset: number;
}

function createLightningBoltMesh(
  segments: number,
  material: THREE.ShaderMaterial,
  seedOffset: number
): LightningBoltMesh {
  // 2 crossed ribbon strips per bolt -> 4 vertices per segment ring
  const ringCount = segments + 1;
  const positions = new Float32Array(ringCount * 4 * 3);
  const uvs = new Float32Array(ringCount * 4 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const base = i * 4;
    // Strip A (verts 0,1), Strip B (verts 2,3)
    uvs[(base + 0) * 2] = 0;
    uvs[(base + 0) * 2 + 1] = t;
    uvs[(base + 1) * 2] = 1;
    uvs[(base + 1) * 2 + 1] = t;
    uvs[(base + 2) * 2] = 0;
    uvs[(base + 2) * 2 + 1] = t;
    uvs[(base + 3) * 2] = 1;
    uvs[(base + 3) * 2 + 1] = t;

    if (i < segments) {
      const next = (i + 1) * 4;
      indices.push(base + 0, next + 0, base + 1, base + 1, next + 0, next + 1);
      indices.push(base + 2, next + 2, base + 3, base + 3, next + 2, next + 3);
    }
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  return { mesh, geometry, positions, segments, seedOffset };
}

function pseudoRand(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Updates a bolt ribbon in local space from (0,0,0) to (0,length,0) with radial offset & jagged arcs.
 */
function updateBeamLightningBolt(
  bolt: LightningBoltMesh,
  length: number,
  orbitAngle: number,
  orbitRadius: number,
  jitterRadius: number,
  ribbonHalfWidth: number,
  stepSeed: number
): void {
  const pos = bolt.positions;
  const segs = bolt.segments;
  const baseCos = Math.cos(orbitAngle);
  const baseSin = Math.sin(orbitAngle);

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = t * length;
    const env = Math.sin(t * Math.PI); // pin cleanly at muzzle and impact

    // Helical base drift + sharp lightning jaggedness
    const spiralA = orbitAngle + t * 4.5;
    const r = orbitRadius * (0.25 + 0.75 * env);
    const seed = stepSeed * 37.0 + bolt.seedOffset * 13.0 + i * 5.7;
    const jx = (pseudoRand(seed) - 0.5) * 2.0 * jitterRadius * env;
    const jz = (pseudoRand(seed + 19.3) - 0.5) * 2.0 * jitterRadius * env;

    const cx = Math.cos(spiralA) * r + jx + baseCos * 0.12 * env;
    const cz = Math.sin(spiralA) * r + jz + baseSin * 0.12 * env;

    const w = ribbonHalfWidth * (0.65 + 0.5 * env);
    const idx = i * 4 * 3;

    // Cross strip A along X
    pos[idx + 0] = cx - w;
    pos[idx + 1] = y;
    pos[idx + 2] = cz;

    pos[idx + 3] = cx + w;
    pos[idx + 4] = y;
    pos[idx + 5] = cz;

    // Cross strip B along Z
    pos[idx + 6] = cx;
    pos[idx + 7] = y;
    pos[idx + 8] = cz - w;

    pos[idx + 9] = cx;
    pos[idx + 10] = y;
    pos[idx + 11] = cz + w;
  }

  (bolt.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
}

/**
 * Updates a radial jagged lightning bolt radiating outward from the Beam Clash orb.
 */
function updateRadialClashBolt(
  bolt: LightningBoltMesh,
  dirX: number,
  dirY: number,
  dirZ: number,
  length: number,
  jitter: number,
  halfWidth: number,
  stepSeed: number
): void {
  const pos = bolt.positions;
  const segs = bolt.segments;

  // Build deterministic orthonormal basis (u, v) perpendicular to dir
  let ux = -dirZ;
  let uy = 0;
  let uz = dirX;
  const uLen = Math.hypot(ux, uy, uz);
  if (uLen < 0.001) {
    ux = 1;
    uy = 0;
    uz = 0;
  } else {
    ux /= uLen;
    uz /= uLen;
  }
  // v = dir x u
  const vx = dirY * uz - dirZ * uy;
  const vy = dirZ * ux - dirX * uz;
  const vz = dirX * uy - dirY * ux;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const dist = t * length;
    const env = Math.sin(t * Math.PI * 0.85);
    const seed = stepSeed * 53.0 + bolt.seedOffset * 17.0 + i * 7.1;

    const ju = (pseudoRand(seed) - 0.5) * 2.0 * jitter * env;
    const jv = (pseudoRand(seed + 11.4) - 0.5) * 2.0 * jitter * env;

    const cx = dirX * dist + ux * ju + vx * jv;
    const cy = dirY * dist + uy * ju + vy * jv;
    const cz = dirZ * dist + uz * ju + vz * jv;

    const w = halfWidth * (1.0 - t * 0.65);
    const idx = i * 4 * 3;

    pos[idx + 0] = cx - ux * w;
    pos[idx + 1] = cy - uy * w;
    pos[idx + 2] = cz - uz * w;

    pos[idx + 3] = cx + ux * w;
    pos[idx + 4] = cy + uy * w;
    pos[idx + 5] = cz + uz * w;

    pos[idx + 6] = cx - vx * w;
    pos[idx + 7] = cy - vy * w;
    pos[idx + 8] = cz - vz * w;

    pos[idx + 9] = cx + vx * w;
    pos[idx + 10] = cy + vy * w;
    pos[idx + 11] = cz + vz * w;
  }

  (bolt.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
}

// ============================================================================
// Single 4-Layer Beam Instance
// ============================================================================

interface BeamInstance {
  id: string;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  sheathMesh: THREE.Mesh;
  helixAMesh: THREE.Mesh;
  helixBMesh: THREE.Mesh;
  solarRings: THREE.Mesh[];
  lightningBolts: LightningBoltMesh[];
  muzzleOrb: THREE.Mesh;
  muzzleRing: THREE.Mesh;
  impactGroup: THREE.Group;
  impactOrb: THREE.Mesh;
  impactRing: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  impactLight: THREE.PointLight;

  coreMat: THREE.ShaderMaterial;
  sheathMat: THREE.ShaderMaterial;
  helixMat: THREE.ShaderMaterial;
  muzzleOrbMat: THREE.ShaderMaterial;
  impactOrbMat: THREE.ShaderMaterial;
  ringMat: THREE.ShaderMaterial;
  solarTorusMat: THREE.ShaderMaterial;
  lightningMat: THREE.ShaderMaterial;

  active: boolean;
  fade: number;
  length: number;
  radiusScale: number;
  style: VfxBeamStyle;
  origin: THREE.Vector3;
  target: THREE.Vector3;
  enableLights: boolean;
}

// ============================================================================
// BeamRenderer Public Class
// ============================================================================

export class BeamRenderer {
  private readonly scene: THREE.Scene;
  private readonly rootGroup: THREE.Group;

  // Shared immutable geometries
  private readonly coreGeo: THREE.CylinderGeometry;
  private readonly sheathGeo: THREE.CylinderGeometry;
  private readonly helixGeoA: THREE.BufferGeometry;
  private readonly helixGeoB: THREE.BufferGeometry;
  private readonly sphereGeo: THREE.SphereGeometry;
  private readonly ringPlaneGeo: THREE.PlaneGeometry;
  private readonly solarRingGeo: THREE.TorusGeometry;

  // Dynamic beams mapped by caller ID
  private readonly beams = new Map<string, BeamInstance>();

  // Aureus-07 (King Joe) 4-Pod Convergent Barrage
  private readonly quadBeams: BeamInstance[] = [];
  private readonly quadConvergenceGroup: THREE.Group;
  private readonly quadOrbMat: THREE.ShaderMaterial;
  private readonly quadOrbMesh: THREE.Mesh;
  private readonly quadRingOuter: THREE.Mesh;
  private readonly quadRingInner: THREE.Mesh;
  private readonly quadRingMat: THREE.ShaderMaterial;
  private readonly quadLight: THREE.PointLight;
  private quadActive = false;
  private quadFade = 0;

  // Beam Clash Center Singularity
  private readonly clashGroup: THREE.Group;
  private readonly clashOrbMat: THREE.ShaderMaterial;
  private readonly clashOrbMesh: THREE.Mesh;
  private readonly clashRings: THREE.Mesh[] = [];
  private readonly clashRingMatA: THREE.ShaderMaterial;
  private readonly clashRingMatB: THREE.ShaderMaterial;
  private readonly clashBolts: LightningBoltMesh[] = [];
  private readonly clashBoltMatA: THREE.ShaderMaterial;
  private readonly clashBoltMatB: THREE.ShaderMaterial;
  private readonly clashLight: THREE.PointLight;
  private clashActive = false;
  private clashFade = 0;
  private clashBalance = 0;
  private readonly clashPos = new THREE.Vector3();

  // Timing & Zero-GC scratch math
  private elapsed = 0;
  private lightningStep = 0;
  private lightningAccum = 0;
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _xAxis = new THREE.Vector3(1, 0, 0);
  private readonly _dir = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _white = new THREE.Color(0xffffff);
  private readonly _colorMain = new THREE.Color();
  private readonly _colorCore = new THREE.Color();
  private readonly _colorOuter = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'VfxBeamRendererRoot';
    this.scene.add(this.rootGroup);

    // Build shared unit-length (+Y in [0..1]) beam geometries
    this.coreGeo = new THREE.CylinderGeometry(1, 1, 1, 16, 20, true);
    this.coreGeo.translate(0, 0.5, 0);

    this.sheathGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 18, true);
    this.sheathGeo.translate(0, 0.5, 0);

    this.helixGeoA = createHelixRibbonGeometry(3.5, 48, 1.0, 0.34, 0);
    this.helixGeoB = createHelixRibbonGeometry(-3.0, 44, 1.15, 0.28, Math.PI);

    this.sphereGeo = new THREE.SphereGeometry(1, 18, 14);
    this.ringPlaneGeo = new THREE.PlaneGeometry(2, 2);
    this.solarRingGeo = new THREE.TorusGeometry(0.68, 0.065, 8, 24);
    this.solarRingGeo.rotateX(Math.PI * 0.5);

    // Pre-allocate 4 sleek Pedanium sub-beams for Aureus-07 (King Joe)
    for (let i = 0; i < 4; i++) {
      // Only let sub-beams skip individual PointLights — the shared convergence light illuminates target!
      const sub = this.createBeamInstance(`__quad_${i}`, false);
      sub.radiusScale = 0.48;
      this.quadBeams.push(sub);
    }

    // Shared Aureus-07 4-Pod Convergence Vortex at target
    this.quadConvergenceGroup = new THREE.Group();
    this.quadConvergenceGroup.visible = false;
    this.rootGroup.add(this.quadConvergenceGroup);

    this.quadOrbMat = this.createPlasmaOrbMaterial(0xfff4c2, 0xffc832, 0xff7a00, 0.11);
    this.quadOrbMesh = new THREE.Mesh(this.sphereGeo, this.quadOrbMat);
    this.quadOrbMesh.scale.setScalar(1.05);
    this.quadConvergenceGroup.add(this.quadOrbMesh);

    this.quadRingMat = this.createRingMaterial(0xfff4c2, 0xffc832);
    this.quadRingOuter = new THREE.Mesh(this.ringPlaneGeo, this.quadRingMat);
    this.quadRingOuter.rotation.x = -Math.PI * 0.5;
    this.quadRingOuter.scale.setScalar(2.2);
    this.quadConvergenceGroup.add(this.quadRingOuter);

    this.quadRingInner = new THREE.Mesh(this.ringPlaneGeo, this.quadRingMat);
    this.quadRingInner.scale.setScalar(1.6);
    this.quadConvergenceGroup.add(this.quadRingInner);

    this.quadLight = new THREE.PointLight(0xffcf44, 0, 18, 2);
    this.quadConvergenceGroup.add(this.quadLight);

    // Pre-allocate Beam Clash Center Singularity
    this.clashGroup = new THREE.Group();
    this.clashGroup.visible = false;
    this.rootGroup.add(this.clashGroup);

    this.clashOrbMat = new THREE.ShaderMaterial({
      vertexShader: PLASMA_ORB_VERT,
      fragmentShader: CLASH_ORB_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uNoiseAmp: { value: 0.14 },
        uFade: { value: 0 },
        uBalance: { value: 0 },
        uColorA: { value: new THREE.Color(0x38e4ff) },
        uColorB: { value: new THREE.Color(0xffc832) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.clashOrbMesh = new THREE.Mesh(this.sphereGeo, this.clashOrbMat);
    this.clashOrbMesh.scale.setScalar(1.25);
    this.clashGroup.add(this.clashOrbMesh);

    this.clashRingMatA = this.createRingMaterial(0xe6fcff, 0x38e4ff);
    this.clashRingMatB = this.createRingMaterial(0xfff4cc, 0xffc832);

    for (let i = 0; i < 3; i++) {
      const mat = i % 2 === 0 ? this.clashRingMatA : this.clashRingMatB;
      const ring = new THREE.Mesh(this.ringPlaneGeo, mat);
      ring.scale.setScalar(1.95 + i * 0.48);
      ring.rotation.set(i * 0.9, i * 1.1, i * 0.6);
      this.clashRings.push(ring);
      this.clashGroup.add(ring);
    }

    this.clashBoltMatA = this.createLightningMaterial(0xe6fcff, 0x38e4ff);
    this.clashBoltMatB = this.createLightningMaterial(0xfff4cc, 0xffc832);
    for (let i = 0; i < 8; i++) {
      const bolt = createLightningBoltMesh(
        10,
        i % 2 === 0 ? this.clashBoltMatA : this.clashBoltMatB,
        i + 1
      );
      this.clashBolts.push(bolt);
      this.clashGroup.add(bolt.mesh);
    }

    this.clashLight = new THREE.PointLight(0xffffff, 0, 22, 2);
    this.clashGroup.add(this.clashLight);
  }

  private createPlasmaOrbMaterial(
    coreHex: number,
    mainHex: number,
    outerHex: number,
    noiseAmp: number
  ): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: PLASMA_ORB_VERT,
      fragmentShader: PLASMA_ORB_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uNoiseAmp: { value: noiseAmp },
        uFade: { value: 0 },
        uCoreColor: { value: new THREE.Color(coreHex) },
        uMainColor: { value: new THREE.Color(mainHex) },
        uOuterColor: { value: new THREE.Color(outerHex) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
  }

  private createRingMaterial(coreHex: number, mainHex: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: RING_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uFade: { value: 0 },
        uCoreColor: { value: new THREE.Color(coreHex) },
        uMainColor: { value: new THREE.Color(mainHex) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
  }

  private createLightningMaterial(coreHex: number, mainHex: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: LIGHTNING_VERT,
      fragmentShader: LIGHTNING_FRAG,
      uniforms: {
        uFade: { value: 0 },
        uCoreColor: { value: new THREE.Color(coreHex) },
        uMainColor: { value: new THREE.Color(mainHex) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
  }

  private createBeamInstance(id: string, enableLights: boolean): BeamInstance {
    const preset = STYLE_PRESETS.atomic;
    const group = new THREE.Group();
    group.name = `BeamRig_${id}`;
    group.visible = false;
    this.rootGroup.add(group);

    // Layer 1: Incandescent core cylinder
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: CORE_VERT,
      fragmentShader: CORE_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uLength: { value: 10 },
        uWobbleAmp: { value: preset.wobbleAmp },
        uFade: { value: 0 },
        uStyleId: { value: preset.styleId },
        uScrollSpeed: { value: preset.scrollSpeed },
        uCoreColor: { value: new THREE.Color(preset.coreHex) },
        uMainColor: { value: new THREE.Color(preset.mainHex) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const coreMesh = new THREE.Mesh(this.coreGeo, coreMat);
    coreMesh.frustumCulled = false;
    group.add(coreMesh);

    // Layer 2: Volumetric outer plasma sheath
    const sheathMat = new THREE.ShaderMaterial({
      vertexShader: SHEATH_VERT,
      fragmentShader: SHEATH_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uLength: { value: 10 },
        uWobbleAmp: { value: preset.wobbleAmp },
        uFade: { value: 0 },
        uStyleId: { value: preset.styleId },
        uScrollSpeed: { value: preset.scrollSpeed },
        uCoreColor: { value: new THREE.Color(preset.coreHex) },
        uMainColor: { value: new THREE.Color(preset.mainHex) },
        uOuterColor: { value: new THREE.Color(preset.outerHex) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
    });
    const sheathMesh = new THREE.Mesh(this.sheathGeo, sheathMat);
    sheathMesh.frustumCulled = false;
    group.add(sheathMesh);

    // Layer 3: Counter-rotating helical spiral ribbons
    const helixMat = new THREE.ShaderMaterial({
      vertexShader: HELIX_VERT,
      fragmentShader: HELIX_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uLength: { value: 10 },
        uTwistDir: { value: 1 },
        uFade: { value: 0 },
        uScrollSpeed: { value: preset.scrollSpeed },
        uCoreColor: { value: new THREE.Color(preset.coreHex) },
        uMainColor: { value: new THREE.Color(preset.mainHex) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const helixAMesh = new THREE.Mesh(this.helixGeoA, helixMat);
    helixAMesh.frustumCulled = false;
    group.add(helixAMesh);

    const helixBMesh = new THREE.Mesh(this.helixGeoB, helixMat);
    helixBMesh.frustumCulled = false;
    group.add(helixBMesh);

    // Layer 3b: Pedanium / Cryo traveling compression rings along shaft
    const ringMat = this.createRingMaterial(preset.coreHex, preset.mainHex);
    const solarTorusMat = new THREE.ShaderMaterial({
      vertexShader: SOLAR_TORUS_VERT,
      fragmentShader: SOLAR_TORUS_FRAG,
      uniforms: {
        uFade: { value: 0 },
        uCoreColor: { value: new THREE.Color(preset.coreHex) },
        uMainColor: { value: new THREE.Color(preset.mainHex) },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const solarRings: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const torus = new THREE.Mesh(this.solarRingGeo, solarTorusMat);
      torus.visible = false;
      torus.frustumCulled = false;
      solarRings.push(torus);
      group.add(torus);
    }

    // Layer 3c: 3 crackling gravity lightning arcs (Tridrako Prime!)
    const lightningMat = this.createLightningMaterial(preset.coreHex, preset.mainHex);
    const lightningBolts: LightningBoltMesh[] = [];
    for (let i = 0; i < 3; i++) {
      const bolt = createLightningBoltMesh(18, lightningMat, i * 11 + 3);
      bolt.mesh.visible = false;
      lightningBolts.push(bolt);
      group.add(bolt.mesh);
    }

    // Layer 4a: Muzzle charge flare + dynamic PointLight
    const muzzleOrbMat = this.createPlasmaOrbMaterial(
      preset.coreHex,
      preset.mainHex,
      preset.outerHex,
      0.1
    );
    const muzzleOrb = new THREE.Mesh(this.sphereGeo, muzzleOrbMat);
    muzzleOrb.scale.setScalar(0.5);
    group.add(muzzleOrb);

    const muzzleRing = new THREE.Mesh(this.ringPlaneGeo, ringMat);
    muzzleRing.rotation.x = -Math.PI * 0.5;
    muzzleRing.position.y = 0.12;
    muzzleRing.scale.setScalar(0.95);
    group.add(muzzleRing);

    const muzzleLight = new THREE.PointLight(preset.mainHex, 0, 12, 2);
    muzzleLight.position.set(0, 0.35, 0);
    if (enableLights) {
      group.add(muzzleLight);
    }

    // Layer 4b: Impact plasma sphere + shockwave collar + dynamic PointLight
    const impactGroup = new THREE.Group();
    group.add(impactGroup);

    const impactOrbMat = this.createPlasmaOrbMaterial(
      preset.coreHex,
      preset.mainHex,
      preset.outerHex,
      0.11
    );
    const impactOrb = new THREE.Mesh(this.sphereGeo, impactOrbMat);
    impactOrb.scale.setScalar(0.82);
    impactGroup.add(impactOrb);

    const impactRing = new THREE.Mesh(this.ringPlaneGeo, ringMat);
    impactRing.rotation.x = -Math.PI * 0.5;
    impactRing.scale.setScalar(1.6);
    impactGroup.add(impactRing);

    const impactLight = new THREE.PointLight(preset.mainHex, 0, 16, 2);
    if (enableLights) {
      impactGroup.add(impactLight);
    }

    return {
      id,
      group,
      coreMesh,
      sheathMesh,
      helixAMesh,
      helixBMesh,
      solarRings,
      lightningBolts,
      muzzleOrb,
      muzzleRing,
      impactGroup,
      impactOrb,
      impactRing,
      muzzleLight,
      impactLight,
      coreMat,
      sheathMat,
      helixMat,
      muzzleOrbMat,
      impactOrbMat,
      ringMat,
      solarTorusMat,
      lightningMat,
      active: false,
      fade: 0,
      length: 10,
      radiusScale: 1.0,
      style: 'atomic',
      origin: new THREE.Vector3(),
      target: new THREE.Vector3(0, 0, 10),
      enableLights,
    };
  }

  private applyBeamStyleAndColor(
    beam: BeamInstance,
    style: VfxBeamStyle,
    colorHex?: number | string
  ): void {
    const preset = STYLE_PRESETS[style];
    beam.style = style;

    const mainHex =
      colorHex !== undefined ? parseColorHex(colorHex, preset.mainHex) : preset.mainHex;

    this._colorMain.setHex(mainHex);
    // Derive brilliant incandescent core & deeper outer plasma halo from custom hex if provided
    if (colorHex !== undefined) {
      this._colorCore.copy(this._colorMain).lerp(this._white, 0.78);
      this._colorOuter.copy(this._colorMain).multiplyScalar(0.55);
    } else {
      this._colorCore.setHex(preset.coreHex);
      this._colorOuter.setHex(preset.outerHex);
    }

    beam.coreMat.uniforms.uStyleId.value = preset.styleId;
    beam.coreMat.uniforms.uWobbleAmp.value = preset.wobbleAmp;
    beam.coreMat.uniforms.uScrollSpeed.value = preset.scrollSpeed;
    (beam.coreMat.uniforms.uCoreColor.value as THREE.Color).copy(this._colorCore);
    (beam.coreMat.uniforms.uMainColor.value as THREE.Color).copy(this._colorMain);

    beam.sheathMat.uniforms.uStyleId.value = preset.styleId;
    beam.sheathMat.uniforms.uWobbleAmp.value = preset.wobbleAmp;
    beam.sheathMat.uniforms.uScrollSpeed.value = preset.scrollSpeed;
    (beam.sheathMat.uniforms.uCoreColor.value as THREE.Color).copy(this._colorCore);
    (beam.sheathMat.uniforms.uMainColor.value as THREE.Color).copy(this._colorMain);
    (beam.sheathMat.uniforms.uOuterColor.value as THREE.Color).copy(this._colorOuter);

    beam.helixMat.uniforms.uScrollSpeed.value = preset.scrollSpeed;
    (beam.helixMat.uniforms.uCoreColor.value as THREE.Color).copy(this._colorCore);
    (beam.helixMat.uniforms.uMainColor.value as THREE.Color).copy(this._colorMain);

    (beam.muzzleOrbMat.uniforms.uCoreColor.value as THREE.Color).copy(this._colorCore);
    (beam.muzzleOrbMat.uniforms.uMainColor.value as THREE.Color).copy(this._colorMain);
    (beam.muzzleOrbMat.uniforms.uOuterColor.value as THREE.Color).copy(this._colorOuter);

    (beam.impactOrbMat.uniforms.uCoreColor.value as THREE.Color).copy(this._colorCore);
    (beam.impactOrbMat.uniforms.uMainColor.value as THREE.Color).copy(this._colorMain);
    (beam.impactOrbMat.uniforms.uOuterColor.value as THREE.Color).copy(this._colorOuter);

    (beam.ringMat.uniforms.uCoreColor.value as THREE.Color).copy(this._colorCore);
    (beam.ringMat.uniforms.uMainColor.value as THREE.Color).copy(this._colorMain);

    (beam.solarTorusMat.uniforms.uCoreColor.value as THREE.Color).copy(this._colorCore);
    (beam.solarTorusMat.uniforms.uMainColor.value as THREE.Color).copy(this._colorMain);

    (beam.lightningMat.uniforms.uCoreColor.value as THREE.Color).copy(this._colorCore);
    (beam.lightningMat.uniforms.uMainColor.value as THREE.Color).copy(this._colorMain);

    beam.muzzleLight.color.copy(this._colorMain);
    beam.impactLight.color.copy(this._colorMain);
  }

  private orientBeam(beam: BeamInstance, origin: Vec3, target: Vec3): void {
    beam.origin.set(origin.x, origin.y, origin.z);
    beam.target.set(target.x, target.y, target.z);

    this._dir.subVectors(beam.target, beam.origin);
    const len = Math.max(0.25, this._dir.length());
    beam.length = len;
    this._dir.divideScalar(len);

    // Handle antiparallel edge case cleanly
    if (this._dir.y < -0.9999) {
      this._quat.setFromAxisAngle(this._xAxis, Math.PI);
    } else {
      this._quat.setFromUnitVectors(this._up, this._dir);
    }

    beam.group.position.copy(beam.origin);
    beam.group.quaternion.copy(this._quat);

    const preset = STYLE_PRESETS[beam.style];
    const rs = beam.radiusScale;

    beam.coreMesh.scale.set(preset.coreRadius * rs, len, preset.coreRadius * rs);
    beam.sheathMesh.scale.set(preset.sheathRadius * rs, len, preset.sheathRadius * rs);
    beam.helixAMesh.scale.set(preset.helixRadius * rs, len, preset.helixRadius * rs);
    beam.helixBMesh.scale.set(preset.helixRadius * 1.1 * rs, len, preset.helixRadius * 1.1 * rs);

    beam.coreMat.uniforms.uLength.value = len;
    beam.sheathMat.uniforms.uLength.value = len;
    beam.helixMat.uniforms.uLength.value = len;

    beam.impactGroup.position.set(0, len, 0);
  }

  /**
   * Activates, updates, or deactivates a named 4-layer volumetric kaiju beam.
   */
  public setBeam(
    id: string,
    active: boolean,
    origin?: THREE.Vector3 | Vec3,
    target?: THREE.Vector3 | Vec3,
    colorHex?: number | string,
    style?: VfxBeamStyle | BeamStyle | TitanId
  ): void {
    let beam = this.beams.get(id);
    if (!beam) {
      if (!active) return;
      beam = this.createBeamInstance(id, true);
      this.beams.set(id, beam);
    }

    const wasActive = beam.active;
    beam.active = active;

    if (active) {
      const resolved = resolveBeamStyle(style ?? beam.style);
      this.applyBeamStyleAndColor(beam, resolved, colorHex);
      if (origin && target) {
        this.orientBeam(beam, origin, target);
      }
      if (!wasActive && beam.fade < 0.7) {
        // Snap immediately to visible energy on ignition so single/3-frame showcases capture full punch
        beam.fade = 0.78;
      }
      beam.group.visible = true;
    }
  }

  /**
   * Aureus-07 (King Joe) Quad-Module Separation Barrage:
   * Fires up to 4 golden Pedanium beams from detached orbiting spacecraft modules onto one target.
   */
  public setQuadBarrageBeams(
    active: boolean,
    origins: Array<THREE.Vector3 | Vec3>,
    target: THREE.Vector3 | Vec3,
    colorHex: number | string = 0xffd447
  ): void {
    const wasActive = this.quadActive;
    this.quadActive = active;

    const hexNum = parseColorHex(colorHex, 0xffd447);

    if (active) {
      if (!wasActive && this.quadFade < 0.8) {
        this.quadFade = 0.82;
      }
      this.quadConvergenceGroup.visible = true;
      this.quadConvergenceGroup.position.set(target.x, target.y, target.z);

      this._colorMain.setHex(hexNum);
      this._colorCore.copy(this._colorMain).lerp(this._white, 0.8);
      this._colorOuter.copy(this._colorMain).multiplyScalar(0.55);

      (this.quadOrbMat.uniforms.uCoreColor.value as THREE.Color).copy(this._colorCore);
      (this.quadOrbMat.uniforms.uMainColor.value as THREE.Color).copy(this._colorMain);
      (this.quadOrbMat.uniforms.uOuterColor.value as THREE.Color).copy(this._colorOuter);
      (this.quadRingMat.uniforms.uCoreColor.value as THREE.Color).copy(this._colorCore);
      (this.quadRingMat.uniforms.uMainColor.value as THREE.Color).copy(this._colorMain);
      this.quadLight.color.copy(this._colorMain);

      for (let i = 0; i < this.quadBeams.length; i++) {
        const sub = this.quadBeams[i];
        const orig = origins[i];
        if (orig) {
          sub.active = true;
          sub.group.visible = true;
          sub.impactGroup.visible = false; // Shared super-convergence orb replaces individual orbs
          if (!wasActive && sub.fade < 0.8) sub.fade = 0.82;
          this.applyBeamStyleAndColor(sub, 'solar', hexNum);
          this.orientBeam(sub, orig, target);
        } else {
          sub.active = false;
        }
      }
    } else {
      for (let i = 0; i < this.quadBeams.length; i++) {
        this.quadBeams[i].active = false;
      }
    }
  }

  /**
   * Blazing multi-ring Beam Clash Singularity oscillating between two opposing beams.
   */
  public setBeamClash(
    active: boolean,
    pos?: THREE.Vector3 | Vec3,
    colorA: number | string = 0x38e4ff,
    colorB: number | string = 0xffd447,
    balance = 0
  ): void {
    const wasActive = this.clashActive;
    this.clashActive = active;
    this.clashBalance = THREE.MathUtils.clamp(balance, -1, 1);

    if (active) {
      if (!wasActive && this.clashFade < 0.8) {
        this.clashFade = 0.85;
      }
      this.clashGroup.visible = true;
      if (pos) {
        this.clashPos.set(pos.x, pos.y, pos.z);
        this.clashGroup.position.copy(this.clashPos);
      }

      const hexA = parseColorHex(colorA, 0x38e4ff);
      const hexB = parseColorHex(colorB, 0xffd447);

      const cA = this.clashOrbMat.uniforms.uColorA.value as THREE.Color;
      const cB = this.clashOrbMat.uniforms.uColorB.value as THREE.Color;
      cA.setHex(hexA);
      cB.setHex(hexB);
      this.clashOrbMat.uniforms.uBalance.value = this.clashBalance;

      (this.clashRingMatA.uniforms.uMainColor.value as THREE.Color).setHex(hexA);
      (this.clashRingMatB.uniforms.uMainColor.value as THREE.Color).setHex(hexB);
      (this.clashBoltMatA.uniforms.uMainColor.value as THREE.Color).setHex(hexA);
      (this.clashBoltMatB.uniforms.uMainColor.value as THREE.Color).setHex(hexB);

      this.clashLight.color.copy(cA).lerp(cB, 0.5 + this.clashBalance * 0.25);
    }
  }

  private updateBeamInstance(beam: BeamInstance, dt: number, lightningTicked: boolean): void {
    if (beam.active) {
      beam.fade = Math.min(1, beam.fade + dt * 11.0);
    } else {
      beam.fade = Math.max(0, beam.fade - dt * 6.5);
    }

    if (beam.fade <= 0.002) {
      beam.group.visible = false;
      beam.muzzleLight.intensity = 0;
      beam.impactLight.intensity = 0;
      return;
    }

    beam.group.visible = true;
    const preset = STYLE_PRESETS[beam.style];
    const t = this.elapsed;
    const f = beam.fade;

    // Update core & sheath shader uniforms
    beam.coreMat.uniforms.uTime.value = t;
    beam.coreMat.uniforms.uFade.value = f;
    beam.sheathMat.uniforms.uTime.value = t;
    beam.sheathMat.uniforms.uFade.value = f;
    beam.helixMat.uniforms.uTime.value = t;
    beam.helixMat.uniforms.uFade.value = f;
    beam.muzzleOrbMat.uniforms.uTime.value = t;
    beam.muzzleOrbMat.uniforms.uFade.value = f;
    beam.impactOrbMat.uniforms.uTime.value = t;
    beam.impactOrbMat.uniforms.uFade.value = f;
    beam.ringMat.uniforms.uTime.value = t;
    beam.ringMat.uniforms.uFade.value = f;
    beam.solarTorusMat.uniforms.uFade.value = f;
    beam.lightningMat.uniforms.uFade.value = f;

    // Counter-rotating helical ribbons
    beam.helixAMesh.rotation.y += dt * preset.helixSpeed;
    beam.helixBMesh.rotation.y -= dt * (preset.helixSpeed * 0.82);

    // Muzzle flare pulse (compact & crisp)
    const rs = beam.radiusScale;
    const muzzlePulse = (0.48 + 0.1 * Math.sin(t * 36.0)) * rs;
    beam.muzzleOrb.scale.setScalar(muzzlePulse);
    beam.muzzleRing.scale.setScalar((0.88 + 0.18 * Math.sin(t * 28.0)) * rs);
    beam.muzzleRing.rotation.z = t * 5.0;

    // Suppress individual impact orb when converging into an active Beam Clash Singularity
    const isQuadSub = beam.id.startsWith('__quad_');
    const suppressedByClash =
      !isQuadSub &&
      this.clashActive &&
      this.clashFade > 0.05 &&
      beam.target.distanceToSquared(this.clashPos) < 16.0;
    beam.impactGroup.visible = !isQuadSub && !suppressedByClash;

    // Impact fireball churn
    if (beam.impactGroup.visible) {
      const impPulse = (0.78 + 0.14 * Math.sin(t * 31.0 + 1.1)) * rs;
      beam.impactOrb.scale.setScalar(impPulse);
      beam.impactOrb.rotation.y = t * 4.5;
      beam.impactOrb.rotation.x = t * 2.8;
      beam.impactRing.scale.setScalar((1.35 + 0.42 * ((t * 3.2) % 1.0)) * rs);
      beam.impactRing.rotation.z = -t * 6.0;
    }

    // Traveling Pedanium / Cryo compression rings
    for (let i = 0; i < beam.solarRings.length; i++) {
      const ring = beam.solarRings[i];
      if (preset.hasSolarRings) {
        ring.visible = true;
        const phase = ((t * 2.8 + i / beam.solarRings.length) % 1.0);
        ring.position.y = phase * beam.length;
        const ringScale = (0.68 + 0.34 * Math.sin(phase * Math.PI)) * rs;
        ring.scale.setScalar(ringScale);
      } else {
        ring.visible = false;
      }
    }

    // Triple Electric Gold Gravity Lightning (Tridrako Prime)
    for (let i = 0; i < beam.lightningBolts.length; i++) {
      const bolt = beam.lightningBolts[i];
      bolt.mesh.visible = preset.hasLightning;
      if (preset.hasLightning && (lightningTicked || f < 0.99)) {
        const orbitAngle = (i / beam.lightningBolts.length) * Math.PI * 2 + t * 4.2;
        updateBeamLightningBolt(
          bolt,
          beam.length,
          orbitAngle,
          0.56 * rs,
          0.48 * rs,
          0.11 * rs,
          this.lightningStep + i * 3
        );
      }
    }

    // Moderate dynamic lights illuminating nearby Titans & city skyscrapers without whiteout
    if (beam.enableLights) {
      const flicker = 0.86 + 0.2 * Math.sin(t * 44.0) * Math.cos(t * 19.0);
      beam.muzzleLight.intensity = 3.0 * f * flicker;
      beam.impactLight.intensity = suppressedByClash ? 0 : 4.8 * f * flicker;
    }
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.elapsed += safeDt;

    // 22 Hz crisp lightning step rate (classic tokusatsu electric arc cadence)
    this.lightningAccum += safeDt;
    let lightningTicked = false;
    if (this.lightningAccum >= 0.045) {
      this.lightningAccum %= 0.045;
      this.lightningStep++;
      lightningTicked = true;
    }

    // Update standard beams
    this.beams.forEach((beam) => {
      this.updateBeamInstance(beam, safeDt, lightningTicked);
    });

    // Update Aureus-07 Quad-Module Barrage
    for (let i = 0; i < this.quadBeams.length; i++) {
      this.updateBeamInstance(this.quadBeams[i], safeDt, lightningTicked);
    }

    if (this.quadActive) {
      this.quadFade = Math.min(1, this.quadFade + safeDt * 10.0);
    } else {
      this.quadFade = Math.max(0, this.quadFade - safeDt * 6.0);
    }

    if (this.quadFade > 0.002) {
      this.quadConvergenceGroup.visible = true;
      this.quadOrbMat.uniforms.uTime.value = this.elapsed;
      this.quadOrbMat.uniforms.uFade.value = this.quadFade;
      this.quadRingMat.uniforms.uTime.value = this.elapsed;
      this.quadRingMat.uniforms.uFade.value = this.quadFade;

      const qPulse = 1.0 + 0.18 * Math.sin(this.elapsed * 28.0);
      this.quadOrbMesh.scale.setScalar(qPulse);
      this.quadOrbMesh.rotation.y = this.elapsed * 5.0;

      this.quadRingOuter.rotation.z = this.elapsed * 4.5;
      this.quadRingOuter.scale.setScalar(2.1 + 0.35 * Math.sin(this.elapsed * 14.0));

      this.quadRingInner.rotation.y = -this.elapsed * 6.2;
      this.quadRingInner.rotation.x = this.elapsed * 3.8;
      this.quadRingInner.scale.setScalar(1.55 + 0.25 * Math.cos(this.elapsed * 18.0));

      this.quadLight.intensity = 6.5 * this.quadFade * (0.86 + 0.2 * Math.sin(this.elapsed * 40.0));
    } else {
      this.quadConvergenceGroup.visible = false;
      this.quadLight.intensity = 0;
    }

    // Update Beam Clash Singularity
    if (this.clashActive) {
      this.clashFade = Math.min(1, this.clashFade + safeDt * 12.0);
    } else {
      this.clashFade = Math.max(0, this.clashFade - safeDt * 5.5);
    }

    if (this.clashFade > 0.002) {
      this.clashGroup.visible = true;
      const t = this.elapsed;
      const f = this.clashFade;

      this.clashOrbMat.uniforms.uTime.value = t;
      this.clashOrbMat.uniforms.uFade.value = f;
      this.clashRingMatA.uniforms.uTime.value = t;
      this.clashRingMatA.uniforms.uFade.value = f;
      this.clashRingMatB.uniforms.uTime.value = t;
      this.clashRingMatB.uniforms.uFade.value = f;
      this.clashBoltMatA.uniforms.uFade.value = f;
      this.clashBoltMatB.uniforms.uFade.value = f;

      const osc = 1.18 + 0.2 * Math.sin(t * 32.0) + Math.abs(this.clashBalance) * 0.2;
      this.clashOrbMesh.scale.setScalar(osc);
      this.clashOrbMesh.rotation.y = t * 5.2;
      this.clashOrbMesh.rotation.z = t * 3.4;

      for (let i = 0; i < this.clashRings.length; i++) {
        const ring = this.clashRings[i];
        const dir = i % 2 === 0 ? 1 : -1;
        ring.rotation.x += safeDt * (3.8 + i * 1.4) * dir;
        ring.rotation.y += safeDt * (4.6 - i * 0.8) * dir;
        ring.scale.setScalar((1.95 + i * 0.45) * (0.9 + 0.16 * Math.sin(t * 22.0 + i * 2.0)));
      }

      if (lightningTicked || f < 0.99) {
        for (let i = 0; i < this.clashBolts.length; i++) {
          const phi = Math.acos(1 - (2 * (i + 0.5)) / this.clashBolts.length);
          const theta = Math.PI * (1 + Math.sqrt(5)) * i + t * 2.6;
          const dx = Math.sin(phi) * Math.cos(theta);
          const dy = Math.cos(phi);
          const dz = Math.sin(phi) * Math.sin(theta);
          const boltLen = 2.2 + 1.5 * pseudoRand(this.lightningStep * 13 + i * 7);
          updateRadialClashBolt(
            this.clashBolts[i],
            dx,
            dy,
            dz,
            boltLen,
            0.55,
            0.1,
            this.lightningStep + i * 5
          );
        }
      }

      this.clashLight.intensity = 8.0 * f * (0.85 + 0.22 * Math.sin(t * 52.0));
    } else {
      this.clashGroup.visible = false;
      this.clashLight.intensity = 0;
    }
  }

  public clearAll(): void {
    this.beams.forEach((beam) => {
      beam.active = false;
      beam.fade = 0;
      beam.group.visible = false;
      beam.muzzleLight.intensity = 0;
      beam.impactLight.intensity = 0;
    });

    this.quadActive = false;
    this.quadFade = 0;
    this.quadConvergenceGroup.visible = false;
    this.quadLight.intensity = 0;
    for (let i = 0; i < this.quadBeams.length; i++) {
      this.quadBeams[i].active = false;
      this.quadBeams[i].fade = 0;
      this.quadBeams[i].group.visible = false;
    }

    this.clashActive = false;
    this.clashFade = 0;
    this.clashGroup.visible = false;
    this.clashLight.intensity = 0;
  }

  private disposeBeamInstance(beam: BeamInstance): void {
    beam.coreMat.dispose();
    beam.sheathMat.dispose();
    beam.helixMat.dispose();
    beam.muzzleOrbMat.dispose();
    beam.impactOrbMat.dispose();
    beam.ringMat.dispose();
    beam.solarTorusMat.dispose();
    beam.lightningMat.dispose();
    for (let i = 0; i < beam.lightningBolts.length; i++) {
      beam.lightningBolts[i].geometry.dispose();
    }
  }

  public dispose(): void {
    this.clearAll();
    this.beams.forEach((beam) => this.disposeBeamInstance(beam));
    this.beams.clear();

    for (let i = 0; i < this.quadBeams.length; i++) {
      this.disposeBeamInstance(this.quadBeams[i]);
    }

    this.quadOrbMat.dispose();
    this.quadRingMat.dispose();
    this.clashOrbMat.dispose();
    this.clashRingMatA.dispose();
    this.clashRingMatB.dispose();
    this.clashBoltMatA.dispose();
    this.clashBoltMatB.dispose();
    for (let i = 0; i < this.clashBolts.length; i++) {
      this.clashBolts[i].geometry.dispose();
    }

    this.coreGeo.dispose();
    this.sheathGeo.dispose();
    this.helixGeoA.dispose();
    this.helixGeoB.dispose();
    this.sphereGeo.dispose();
    this.ringPlaneGeo.dispose();
    this.solarRingGeo.dispose();

    this.scene.remove(this.rootGroup);
  }
}
