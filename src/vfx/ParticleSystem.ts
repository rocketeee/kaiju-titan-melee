import * as THREE from 'three';
import type { DamageType, Vec3 } from '../types/game';
import { parseColorHex } from './BeamRenderer';

// ============================================================================
// Procedural Point-Sprite Particle Shaders (Zero External Texture Dependencies)
// ============================================================================

const PARTICLE_VERT = /* glsl */ `
uniform float uPixelScale;

attribute float aSize;
attribute vec3 aColor;
attribute float aAlpha;
attribute float aRot;
attribute float aShape;

varying vec3 vColor;
varying float vAlpha;
varying float vRot;
varying float vShape;

void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vRot = aRot;
  vShape = aShape;

  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPos;

  // Hide inactive particles cleanly off-screen
  if (aAlpha <= 0.002 || aSize <= 0.001) {
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float dist = max(-mvPos.z, 0.5);
  gl_PointSize = clamp(aSize * uPixelScale / dist, 2.0, 240.0);
}
`;

const ADDITIVE_PARTICLE_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vRot;
varying float vShape;

void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float c = cos(vRot);
  float s = sin(vRot);
  vec2 p = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y);
  float r = length(p);
  if (r > 1.0) discard;

  float mask = 0.0;
  float hotCore = 0.0;

  if (vShape < 0.5) {
    // Shape 0: Soft glowing fireball / plasma orb
    mask = pow(1.0 - r, 2.1);
    hotCore = pow(max(0.0, 1.0 - r * 1.55), 3.0);
  } else if (vShape < 1.5) {
    // Shape 1: Crisp 4-point tokusatsu impact starburst
    float ax = abs(p.x);
    float ay = abs(p.y);
    float crossRay = exp(-ax * 8.5) * exp(-ay * 1.8) + exp(-ay * 8.5) * exp(-ax * 1.8);
    float diag = exp(-abs(p.x + p.y) * 9.5) * exp(-r * 2.4)
               + exp(-abs(p.x - p.y) * 9.5) * exp(-r * 2.4);
    float center = exp(-r * 4.5);
    mask = clamp(crossRay * 0.8 + diag * 0.45 + center * 0.9, 0.0, 1.0) * (1.0 - smoothstep(0.72, 1.0, r));
    hotCore = exp(-r * 5.2);
  } else if (vShape < 2.5) {
    // Shape 2: Directional fiery ember / spark needle
    vec2 ep = vec2(p.x * 2.8, p.y * 0.95);
    float er = length(ep);
    mask = pow(max(0.0, 1.0 - er), 1.8);
    hotCore = pow(max(0.0, 1.0 - er * 1.4), 2.8);
  } else {
    // Shape 3: Hollow luminous energy mote / shock-orb
    float ring = smoothstep(0.32, 0.65, r) * smoothstep(1.0, 0.68, r);
    float core = exp(-r * 3.8) * 0.65;
    mask = clamp(ring * 0.95 + core, 0.0, 1.0);
    hotCore = core;
  }

  vec3 col = vColor + vec3(1.0, 0.98, 0.94) * hotCore * 0.52;
  float alpha = clamp(mask * vAlpha, 0.0, 0.95);
  gl_FragColor = vec4(col, alpha);
}
`;

const SMOKE_PARTICLE_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vRot;
varying float vShape;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float c = cos(vRot);
  float s = sin(vRot);
  vec2 p = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y);
  float r = length(p);
  if (r > 1.0) discard;

  // Billowing procedural cloud puff erosion
  float n = vnoise(p * 2.8 + vec2(vShape * 3.7, vRot * 1.9)) * 0.65
          + vnoise(p * 5.6 - vec2(vRot * 2.3, vShape * 1.7)) * 0.35;
  float radial = 1.0 - smoothstep(0.18, 0.98, r + (n - 0.5) * 0.42);
  if (radial <= 0.01) discard;

  // Subtle top-lit / warm-underside shading across the puff for 3D depth
  float lightShade = clamp(0.76 + (-uv.y) * 0.24 + n * 0.16, 0.55, 1.12);
  vec3 col = vColor * lightShade;
  float alpha = clamp(radial * vAlpha, 0.0, 0.92);
  gl_FragColor = vec4(col, alpha);
}
`;

// ============================================================================
// Shockwave Ring, Edged Slash Arc, Maser Bolt & Rage Aura Shaders
// ============================================================================

const SHOCKWAVE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SHOCKWAVE_FRAG = /* glsl */ `
uniform float uProgress;
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform float uThickness;

varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  float angle = atan(p.y, p.x);
  float ripple = 0.025 * sin(angle * 16.0 + uProgress * 10.0)
               + 0.015 * cos(angle * 9.0 - uProgress * 14.0);

  float lead = 0.92 + ripple;
  float inner = max(0.05, lead - uThickness);

  float ring = smoothstep(inner, lead - uThickness * 0.22, r) * smoothstep(1.0, lead, r);
  float edgeHot = smoothstep(lead - uThickness * 0.35, lead - uThickness * 0.08, r)
                * smoothstep(1.0, lead, r);

  float fade = pow(1.0 - clamp(uProgress, 0.0, 1.0), 1.35);
  vec3 col = mix(uColor * 1.25, uCoreColor * 1.7, edgeHot);
  float alpha = clamp(ring * fade * 0.85, 0.0, 0.85);

  gl_FragColor = vec4(col, alpha);
}
`;

const SLASH_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SLASH_FRAG = /* glsl */ `
uniform float uProgress;
uniform vec3 uColor;
uniform vec3 uCoreColor;

varying vec2 vUv;

void main() {
  // vUv.x = arc progress 0..1, vUv.y = radial width 0..1
  float sweepHead = smoothstep(uProgress * 1.25 + 0.15, uProgress * 1.25 - 0.12, vUv.x);
  float sweepTail = smoothstep(uProgress * 1.15 - 0.55, uProgress * 1.15 - 0.1, vUv.x);
  float arcProfile = sin(vUv.x * 3.14159265);
  float widthMask = pow(clamp(1.0 - abs(vUv.y * 2.0 - 1.0), 0.0, 1.0), 1.5);

  float fade = 1.0 - smoothstep(0.45, 1.0, uProgress);
  float mask = arcProfile * widthMask * sweepHead * sweepTail * fade;
  if (mask <= 0.01) discard;

  float hot = pow(widthMask, 2.2) * arcProfile;
  vec3 col = mix(uColor * 1.4, uCoreColor * 1.9, hot);
  gl_FragColor = vec4(col, mask * 0.9);
}
`;

const RAGE_AURA_VERT = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDirW;

void main() {
  vUv = uv;
  vec3 pos = position;
  float wave = sin(uv.y * 10.0 - uTime * 11.0 + pos.x * 4.0) * 0.075;
  pos.x *= 1.0 + wave + uv.y * 0.16;
  pos.z *= 1.0 + wave + uv.y * 0.16;

  vec4 worldPos = modelMatrix * vec4(pos, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDirW = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const RAGE_AURA_FRAG = /* glsl */ `
uniform float uTime;
uniform float uFade;
uniform vec3 uColor;
uniform vec3 uCoreColor;

varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewDirW;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  float ndv = clamp(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0);
  // Crisp Fresnel silhouette rim-aura only — keeps the Titan body completely unobstructed!
  float rim = pow(1.0 - ndv, 2.4);

  float flame1 = vnoise(vec2(vUv.x * 7.0, vUv.y * 4.5 - uTime * 3.8));
  float flame2 = vnoise(vec2(vUv.x * 13.0 + uTime * 1.1, vUv.y * 8.0 - uTime * 6.2));
  float flame = smoothstep(0.28, 0.9, flame1 * 0.6 + flame2 * 0.4);

  float heightFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
  float alpha = clamp(flame * rim * heightFade * 0.32 * uFade, 0.0, 0.32);
  vec3 col = mix(uColor * 1.0, uCoreColor * 1.45, pow(flame * rim, 1.4));
  gl_FragColor = vec4(col, alpha);
}
`;

const MASER_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MASER_FRAG = /* glsl */ `
uniform float uFade;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
  float core = pow(clamp(edge, 0.0, 1.0), 2.8);
  vec3 col = uColor * edge * 1.35 + vec3(0.95, 1.0, 1.0) * core * 1.9;
  gl_FragColor = vec4(col, edge * 0.9 * uFade);
}
`;

// ============================================================================
// Procedural Geometry Helpers
// ============================================================================

function createSlashArcGeometry(innerR: number, outerR: number, arcRad: number, segs = 22): THREE.BufferGeometry {
  const positions = new Float32Array((segs + 1) * 2 * 3);
  const uvs = new Float32Array((segs + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const angle = (t - 0.5) * arcRad;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    // Taper crescent width smoothly toward ends
    const taper = Math.sin(t * Math.PI);
    const r0 = THREE.MathUtils.lerp(outerR, innerR, taper);
    const r1 = outerR;

    const v0 = i * 2;
    const v1 = v0 + 1;

    positions[v0 * 3] = ca * r0;
    positions[v0 * 3 + 1] = sa * r0;
    positions[v0 * 3 + 2] = 0;

    positions[v1 * 3] = ca * r1;
    positions[v1 * 3 + 1] = sa * r1;
    positions[v1 * 3 + 2] = 0;

    uvs[v0 * 2] = t;
    uvs[v0 * 2 + 1] = 0;
    uvs[v1 * 2] = t;
    uvs[v1 * 2 + 1] = 1;

    if (i < segs) {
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

function createRubbleSlabGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(0.32, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Flatten & roughen into broken masonry concrete slabs
    const jitter = 0.82 + 0.36 * Math.abs(Math.sin(x * 19.3 + y * 11.7 + z * 23.1));
    pos.setXYZ(i, x * 1.25 * jitter, y * 0.68 * jitter, z * 1.05 * jitter);
  }
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// Typed-Array Particle Pool (Zero Runtime Object Allocation)
// ============================================================================

export interface ParticleSpawnOpts {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  sizeStart: number;
  sizeEnd: number;
  r: number;
  g: number;
  b: number;
  rEnd?: number;
  gEnd?: number;
  bEnd?: number;
  alphaStart: number;
  alphaEnd?: number;
  life: number;
  rot?: number;
  rotSpeed?: number;
  shape?: number;
}

class PointParticlePool {
  public readonly points: THREE.Points;
  public readonly material: THREE.ShaderMaterial;
  private readonly geometry: THREE.BufferGeometry;
  private readonly maxCount: number;
  private cursor = 0;

  // GPU attributes
  private readonly positions: Float32Array;
  private readonly sizes: Float32Array;
  private readonly colors: Float32Array;
  private readonly alphas: Float32Array;
  private readonly rots: Float32Array;
  private readonly shapes: Float32Array;

  // Simulation state (SoA for cache-friendly mobile CPU iteration)
  private readonly velX: Float32Array;
  private readonly velY: Float32Array;
  private readonly velZ: Float32Array;
  private readonly grav: Float32Array;
  private readonly drag: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly sizeStart: Float32Array;
  private readonly sizeEnd: Float32Array;
  private readonly colStartR: Float32Array;
  private readonly colStartG: Float32Array;
  private readonly colStartB: Float32Array;
  private readonly colEndR: Float32Array;
  private readonly colEndG: Float32Array;
  private readonly colEndB: Float32Array;
  private readonly alphaStart: Float32Array;
  private readonly alphaEnd: Float32Array;
  private readonly rotSpeed: Float32Array;
  private readonly active: Uint8Array;

  private activeCount = 0;

  constructor(maxCount: number, additive: boolean) {
    this.maxCount = maxCount;
    this.positions = new Float32Array(maxCount * 3);
    this.sizes = new Float32Array(maxCount);
    this.colors = new Float32Array(maxCount * 3);
    this.alphas = new Float32Array(maxCount);
    this.rots = new Float32Array(maxCount);
    this.shapes = new Float32Array(maxCount);

    this.velX = new Float32Array(maxCount);
    this.velY = new Float32Array(maxCount);
    this.velZ = new Float32Array(maxCount);
    this.grav = new Float32Array(maxCount);
    this.drag = new Float32Array(maxCount);
    this.age = new Float32Array(maxCount);
    this.life = new Float32Array(maxCount);
    this.sizeStart = new Float32Array(maxCount);
    this.sizeEnd = new Float32Array(maxCount);
    this.colStartR = new Float32Array(maxCount);
    this.colStartG = new Float32Array(maxCount);
    this.colStartB = new Float32Array(maxCount);
    this.colEndR = new Float32Array(maxCount);
    this.colEndG = new Float32Array(maxCount);
    this.colEndB = new Float32Array(maxCount);
    this.alphaStart = new Float32Array(maxCount);
    this.alphaEnd = new Float32Array(maxCount);
    this.rotSpeed = new Float32Array(maxCount);
    this.active = new Uint8Array(maxCount);

    this.geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.positions, 3);
    const sizeAttr = new THREE.BufferAttribute(this.sizes, 1);
    const colAttr = new THREE.BufferAttribute(this.colors, 3);
    const alphaAttr = new THREE.BufferAttribute(this.alphas, 1);
    const rotAttr = new THREE.BufferAttribute(this.rots, 1);
    const shapeAttr = new THREE.BufferAttribute(this.shapes, 1);

    posAttr.setUsage(THREE.DynamicDrawUsage);
    sizeAttr.setUsage(THREE.DynamicDrawUsage);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    alphaAttr.setUsage(THREE.DynamicDrawUsage);
    rotAttr.setUsage(THREE.DynamicDrawUsage);
    shapeAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', posAttr);
    this.geometry.setAttribute('aSize', sizeAttr);
    this.geometry.setAttribute('aColor', colAttr);
    this.geometry.setAttribute('aAlpha', alphaAttr);
    this.geometry.setAttribute('aRot', rotAttr);
    this.geometry.setAttribute('aShape', shapeAttr);

    this.material = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: additive ? ADDITIVE_PARTICLE_FRAG : SMOKE_PARTICLE_FRAG,
      uniforms: {
        uPixelScale: { value: 420 },
      },
      transparent: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
      toneMapped: !additive,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 12 : 9;
  }

  public spawn(opts: ParticleSpawnOpts): void {
    // Round-robin slot allocation (zero search overhead, recycles oldest seamlessly)
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxCount;

    if (this.active[i] === 0) {
      this.active[i] = 1;
      this.activeCount++;
    }

    const i3 = i * 3;
    this.positions[i3] = opts.x;
    this.positions[i3 + 1] = opts.y;
    this.positions[i3 + 2] = opts.z;

    this.velX[i] = opts.vx;
    this.velY[i] = opts.vy;
    this.velZ[i] = opts.vz;
    this.grav[i] = opts.gravity;
    this.drag[i] = opts.drag;
    this.age[i] = 0;
    this.life[i] = Math.max(0.04, opts.life);

    this.sizeStart[i] = opts.sizeStart;
    this.sizeEnd[i] = opts.sizeEnd;
    this.sizes[i] = opts.sizeStart;

    this.colStartR[i] = opts.r;
    this.colStartG[i] = opts.g;
    this.colStartB[i] = opts.b;
    this.colEndR[i] = opts.rEnd ?? opts.r;
    this.colEndG[i] = opts.gEnd ?? opts.g;
    this.colEndB[i] = opts.bEnd ?? opts.b;
    this.colors[i3] = opts.r;
    this.colors[i3 + 1] = opts.g;
    this.colors[i3 + 2] = opts.b;

    this.alphaStart[i] = opts.alphaStart;
    this.alphaEnd[i] = opts.alphaEnd ?? 0;
    this.alphas[i] = opts.alphaStart;

    this.rots[i] = opts.rot ?? Math.random() * Math.PI * 2;
    this.rotSpeed[i] = opts.rotSpeed ?? 0;
    this.shapes[i] = opts.shape ?? 0;
  }

  public update(dt: number, pixelScale: number): void {
    this.material.uniforms.uPixelScale.value = pixelScale;
    if (this.activeCount === 0) return;

    const max = this.maxCount;
    for (let i = 0; i < max; i++) {
      if (this.active[i] === 0) continue;

      const nextAge = this.age[i] + dt;
      const totalLife = this.life[i];
      if (nextAge >= totalLife) {
        this.active[i] = 0;
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        this.activeCount--;
        continue;
      }

      this.age[i] = nextAge;
      const t = nextAge / totalLife;
      const invT = 1 - t;

      const d = Math.max(0, 1 - this.drag[i] * dt);
      const vx = this.velX[i] * d;
      const vy = (this.velY[i] + this.grav[i] * dt) * d;
      const vz = this.velZ[i] * d;
      this.velX[i] = vx;
      this.velY[i] = vy;
      this.velZ[i] = vz;

      const i3 = i * 3;
      const py = this.positions[i3 + 1] + vy * dt;
      this.positions[i3] += vx * dt;
      // Soft ground collision keeps debris/sparks above street plane
      if (py < 0.08 && vy < 0) {
        this.positions[i3 + 1] = 0.08;
        this.velY[i] = -vy * 0.25;
        this.velX[i] *= 0.7;
        this.velZ[i] *= 0.7;
      } else {
        this.positions[i3 + 1] = py;
      }
      this.positions[i3 + 2] += vz * dt;

      this.sizes[i] = this.sizeStart[i] * invT + this.sizeEnd[i] * t;
      this.colors[i3] = this.colStartR[i] * invT + this.colEndR[i] * t;
      this.colors[i3 + 1] = this.colStartG[i] * invT + this.colEndG[i] * t;
      this.colors[i3 + 2] = this.colStartB[i] * invT + this.colEndB[i] * t;

      // Smooth fade-in over first 8% for smoke/billow polish, then linear-to-end
      const fadeIn = Math.min(1, t * 12.5);
      this.alphas[i] = (this.alphaStart[i] * invT + this.alphaEnd[i] * t) * fadeIn;
      this.rots[i] += this.rotSpeed[i] * dt;
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aRot as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aShape as THREE.BufferAttribute).needsUpdate = true;
  }

  public clear(): void {
    this.active.fill(0);
    this.alphas.fill(0);
    this.sizes.fill(0);
    this.activeCount = 0;
    this.cursor = 0;
    (this.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

// ============================================================================
// Pooled Ring / Slash / Flash / Maser / Rage Aura Records
// ============================================================================

interface ShockwaveSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  life: number;
  startRadius: number;
  maxRadius: number;
}

interface SlashSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  spinSpeed: number;
}

interface FlashLightSlot {
  light: THREE.PointLight;
  active: boolean;
  age: number;
  life: number;
  peakIntensity: number;
}

interface MaserBoltSlot {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  positions: Float32Array;
  mat: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  life: number;
}

interface RageAuraRig {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  fade: number;
  radius: number;
  colorHex: number;
  emberAccum: number;
  pos: THREE.Vector3;
}

// ============================================================================
// ParticleSystem Public Class
// ============================================================================

const MAX_ADDITIVE = 1000;
const MAX_SMOKE = 640;
const MAX_RUBBLE = 220;
const MAX_SHOCKWAVES = 28;
const MAX_SLASHES = 18;
const MAX_FLASH_LIGHTS = 4;
const MAX_MASER_BOLTS = 10;
const MASER_SEGS = 10;

export class ParticleSystem {
  private readonly scene: THREE.Scene;
  private readonly rootGroup: THREE.Group;

  private readonly additivePool: PointParticlePool;
  private readonly smokePool: PointParticlePool;

  // Instanced Concrete Rubble Chunks (Single Draw Call!)
  private readonly rubbleGeo: THREE.BufferGeometry;
  private readonly rubbleMat: THREE.MeshStandardMaterial;
  private readonly rubbleMesh: THREE.InstancedMesh;
  private readonly rubbleActive = new Uint8Array(MAX_RUBBLE);
  private readonly rubblePos = new Float32Array(MAX_RUBBLE * 3);
  private readonly rubbleVel = new Float32Array(MAX_RUBBLE * 3);
  private readonly rubbleRot = new Float32Array(MAX_RUBBLE * 3);
  private readonly rubbleRotVel = new Float32Array(MAX_RUBBLE * 3);
  private readonly rubbleScale = new Float32Array(MAX_RUBBLE);
  private readonly rubbleAge = new Float32Array(MAX_RUBBLE);
  private readonly rubbleLife = new Float32Array(MAX_RUBBLE);
  private rubbleCursor = 0;
  private rubbleActiveCount = 0;

  // Pooled Shockwave Rings & Slash Arcs
  private readonly shockPlaneGeo: THREE.PlaneGeometry;
  private readonly shockwaves: ShockwaveSlot[] = [];
  private shockCursor = 0;

  private readonly slashGeo: THREE.BufferGeometry;
  private readonly slashes: SlashSlot[] = [];
  private slashCursor = 0;

  // Pooled Dynamic Flash Lights
  private readonly flashLights: FlashLightSlot[] = [];
  private flashCursor = 0;

  // Pooled Military Maser Lightning Bolts
  private readonly maserBolts: MaserBoltSlot[] = [];
  private maserCursor = 0;

  // Sustained Rage Flaming Auras
  private readonly rageAuraGeo: THREE.CylinderGeometry;
  private readonly rageAuras = new Map<string, RageAuraRig>();

  // Scratch math objects (Zero GC!)
  private elapsed = 0;
  private readonly _pos = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _euler = new THREE.Euler();
  private readonly _scale = new THREE.Vector3();
  private readonly _mat4 = new THREE.Matrix4();
  private readonly _zeroMat4 = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly _white = new THREE.Color(0xffffff);
  private readonly _color = new THREE.Color();
  private readonly _coreColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'VfxParticleSystemRoot';
    this.scene.add(this.rootGroup);

    // 1. Dual GPU Point-Sprite Pools
    this.smokePool = new PointParticlePool(MAX_SMOKE, false);
    this.additivePool = new PointParticlePool(MAX_ADDITIVE, true);
    this.rootGroup.add(this.smokePool.points);
    this.rootGroup.add(this.additivePool.points);

    // 2. Instanced Rubble Chunks
    this.rubbleGeo = createRubbleSlabGeometry();
    this.rubbleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.06,
    });
    this.rubbleMesh = new THREE.InstancedMesh(this.rubbleGeo, this.rubbleMat, MAX_RUBBLE);
    this.rubbleMesh.frustumCulled = false;
    this.rubbleMesh.castShadow = false;
    this.rubbleMesh.receiveShadow = true;
    for (let i = 0; i < MAX_RUBBLE; i++) {
      this.rubbleMesh.setMatrixAt(i, this._zeroMat4);
      this.rubbleMesh.setColorAt(i, this._color.setHex(0x888c92));
    }
    this.rubbleMesh.instanceMatrix.needsUpdate = true;
    if (this.rubbleMesh.instanceColor) this.rubbleMesh.instanceColor.needsUpdate = true;
    this.rootGroup.add(this.rubbleMesh);

    // 3. Shockwave Ground Rings Pool
    this.shockPlaneGeo = new THREE.PlaneGeometry(2, 2);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCKWAVE_VERT,
        fragmentShader: SHOCKWAVE_FRAG,
        uniforms: {
          uProgress: { value: 0 },
          uColor: { value: new THREE.Color(0xffd447) },
          uCoreColor: { value: new THREE.Color(0xffffff) },
          uThickness: { value: 0.24 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.shockPlaneGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 10;
      this.rootGroup.add(mesh);
      this.shockwaves.push({
        mesh,
        mat,
        active: false,
        age: 0,
        life: 0.45,
        startRadius: 0.5,
        maxRadius: 6,
      });
    }

    // 4. Edged Slash Arc Pool
    this.slashGeo = createSlashArcGeometry(0.55, 1.35, Math.PI * 0.85, 20);
    for (let i = 0; i < MAX_SLASHES; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SLASH_VERT,
        fragmentShader: SLASH_FRAG,
        uniforms: {
          uProgress: { value: 0 },
          uColor: { value: new THREE.Color(0xff2a48) },
          uCoreColor: { value: new THREE.Color(0xfff0f5) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.slashGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 11;
      this.rootGroup.add(mesh);
      this.slashes.push({
        mesh,
        mat,
        active: false,
        age: 0,
        life: 0.22,
        startScale: 1.0,
        endScale: 2.1,
        spinSpeed: 4.5,
      });
    }

    // 5. Dynamic Explosion/Impact Flash Lights
    for (let i = 0; i < MAX_FLASH_LIGHTS; i++) {
      const light = new THREE.PointLight(0xffaa44, 0, 22, 2);
      light.visible = false;
      this.rootGroup.add(light);
      this.flashLights.push({
        light,
        active: false,
        age: 0,
        life: 0.3,
        peakIntensity: 16,
      });
    }

    // 6. Military Maser Cyan Lightning Bolt Pool
    for (let i = 0; i < MAX_MASER_BOLTS; i++) {
      const ringCount = MASER_SEGS + 1;
      const positions = new Float32Array(ringCount * 4 * 3);
      const uvs = new Float32Array(ringCount * 4 * 2);
      const indices: number[] = [];
      for (let s = 0; s <= MASER_SEGS; s++) {
        const t = s / MASER_SEGS;
        const b = s * 4;
        uvs[(b + 0) * 2] = 0;
        uvs[(b + 0) * 2 + 1] = t;
        uvs[(b + 1) * 2] = 1;
        uvs[(b + 1) * 2 + 1] = t;
        uvs[(b + 2) * 2] = 0;
        uvs[(b + 2) * 2 + 1] = t;
        uvs[(b + 3) * 2] = 1;
        uvs[(b + 3) * 2 + 1] = t;
        if (s < MASER_SEGS) {
          const n = (s + 1) * 4;
          indices.push(b + 0, n + 0, b + 1, b + 1, n + 0, n + 1);
          indices.push(b + 2, n + 2, b + 3, b + 3, n + 2, n + 3);
        }
      }
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);

      const mat = new THREE.ShaderMaterial({
        vertexShader: MASER_VERT,
        fragmentShader: MASER_FRAG,
        uniforms: {
          uFade: { value: 0 },
          uColor: { value: new THREE.Color(0x28f0ff) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.rootGroup.add(mesh);
      this.maserBolts.push({
        mesh,
        geo,
        positions,
        mat,
        active: false,
        age: 0,
        life: 0.25,
      });
    }

    // 7. Rage Aura Shared Cylinder Geometry
    this.rageAuraGeo = new THREE.CylinderGeometry(1.02, 0.86, 1.0, 20, 10, true);
    this.rageAuraGeo.translate(0, 0.5, 0);
  }

  // --------------------------------------------------------------------------
  // Low-level Pool Spawners
  // --------------------------------------------------------------------------

  private spawnFlashLight(pos: Vec3, colorHex: number, peakIntensity: number, life: number, distance = 22): void {
    const slot = this.flashLights[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % MAX_FLASH_LIGHTS;
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.peakIntensity = peakIntensity;
    slot.light.color.setHex(colorHex);
    slot.light.intensity = peakIntensity;
    slot.light.distance = distance;
    slot.light.position.set(pos.x, Math.max(0.6, pos.y), pos.z);
    slot.light.visible = true;
  }

  private spawnRubbleChunk(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    life: number,
    colorHex: number
  ): void {
    const i = this.rubbleCursor;
    this.rubbleCursor = (this.rubbleCursor + 1) % MAX_RUBBLE;

    if (this.rubbleActive[i] === 0) {
      this.rubbleActive[i] = 1;
      this.rubbleActiveCount++;
    }

    const i3 = i * 3;
    this.rubblePos[i3] = x;
    this.rubblePos[i3 + 1] = y;
    this.rubblePos[i3 + 2] = z;

    this.rubbleVel[i3] = vx;
    this.rubbleVel[i3 + 1] = vy;
    this.rubbleVel[i3 + 2] = vz;

    this.rubbleRot[i3] = Math.random() * Math.PI * 2;
    this.rubbleRot[i3 + 1] = Math.random() * Math.PI * 2;
    this.rubbleRot[i3 + 2] = Math.random() * Math.PI * 2;

    this.rubbleRotVel[i3] = (Math.random() - 0.5) * 11;
    this.rubbleRotVel[i3 + 1] = (Math.random() - 0.5) * 11;
    this.rubbleRotVel[i3 + 2] = (Math.random() - 0.5) * 11;

    this.rubbleScale[i] = scale;
    this.rubbleAge[i] = 0;
    this.rubbleLife[i] = life;

    this._color.setHex(colorHex);
    this.rubbleMesh.setColorAt(i, this._color);
    if (this.rubbleMesh.instanceColor) {
      this.rubbleMesh.instanceColor.needsUpdate = true;
    }
  }

  private spawnSlashArc(pos: Vec3, colorHex: number, scale: number, life = 0.22): void {
    const slot = this.slashes[this.slashCursor];
    this.slashCursor = (this.slashCursor + 1) % MAX_SLASHES;

    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.startScale = scale * 0.72;
    slot.endScale = scale * 1.48;
    slot.spinSpeed = (Math.random() > 0.5 ? 1 : -1) * (4.0 + Math.random() * 4.0);

    slot.mesh.position.set(pos.x, pos.y, pos.z);
    slot.mesh.rotation.set(
      (Math.random() - 0.5) * 1.6,
      Math.random() * Math.PI * 2,
      (Math.random() - 0.5) * 1.8
    );
    slot.mesh.scale.setScalar(slot.startScale);
    slot.mesh.visible = true;

    this._color.setHex(colorHex);
    this._coreColor.copy(this._color).lerp(this._white, 0.8);
    (slot.mat.uniforms.uColor.value as THREE.Color).copy(this._color);
    (slot.mat.uniforms.uCoreColor.value as THREE.Color).copy(this._coreColor);
    slot.mat.uniforms.uProgress.value = 0;
  }

  // --------------------------------------------------------------------------
  // High-Level Tokusatsu Combat & Destruction VFX Emitters
  // --------------------------------------------------------------------------

  /**
   * Expanding shockwave ring (flat on ground by default, or angled in 3D for aerial/impact rings).
   */
  public spawnShockwave(
    pos: Vec3,
    colorHex: number | string,
    maxRadius = 6.5,
    options?: { tilted?: boolean; life?: number; thickness?: number; startRadius?: number }
  ): void {
    const slot = this.shockwaves[this.shockCursor];
    this.shockCursor = (this.shockCursor + 1) % MAX_SHOCKWAVES;

    const hexNum = parseColorHex(colorHex, 0xffd447);
    slot.active = true;
    slot.age = 0;
    slot.life = options?.life ?? (0.36 + Math.min(0.42, maxRadius * 0.025));
    slot.startRadius = options?.startRadius ?? Math.max(0.45, maxRadius * 0.12);
    slot.maxRadius = maxRadius;

    slot.mesh.position.set(pos.x, options?.tilted ? pos.y : Math.max(0.14, pos.y), pos.z);
    if (options?.tilted) {
      slot.mesh.rotation.set(
        (Math.random() - 0.5) * 1.2,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 1.2
      );
    } else {
      slot.mesh.rotation.set(-Math.PI * 0.5, 0, Math.random() * Math.PI * 2);
    }
    slot.mesh.scale.setScalar(slot.startRadius);
    slot.mesh.visible = true;

    this._color.setHex(hexNum);
    this._coreColor.copy(this._color).lerp(this._white, 0.78);
    (slot.mat.uniforms.uColor.value as THREE.Color).copy(this._color);
    (slot.mat.uniforms.uCoreColor.value as THREE.Color).copy(this._coreColor);
    slot.mat.uniforms.uThickness.value = options?.thickness ?? 0.24;
    slot.mat.uniforms.uProgress.value = 0;
  }

  /**
   * Color-coded DAMM Hit Impact Bursts by DamageType:
   * - blunt: shockwave ring + crisp white/gold impact starburst + sparks
   * - edged: crimson slash arcs + sharp directional spark shower
   * - energy: cyan/violet volumetric plasma burst + electric energy ring
   */
  public spawnHitBurst(pos: Vec3, damageType: DamageType, heavy = false): void {
    const mult = heavy ? 1.55 : 1.0;

    if (damageType === 'blunt') {
      // Crisp tilted shockwave ring + ground ring if heavy
      this.spawnShockwave(pos, 0xffd455, 2.8 * mult, {
        tilted: true,
        life: heavy ? 0.34 : 0.24,
        thickness: 0.28,
      });
      if (heavy) {
        this.spawnShockwave({ x: pos.x, y: 0.16, z: pos.z }, 0xffb833, 5.0, { life: 0.42 });
        this.spawnFlashLight(pos, 0xffd888, 5.0, 0.22, 14);
      }

      // Central crisp white/gold 4-point impact star
      this.additivePool.spawn({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        drag: 0,
        sizeStart: 2.5 * mult,
        sizeEnd: 4.1 * mult,
        r: 1.75,
        g: 1.45,
        b: 0.85,
        rEnd: 1.35,
        gEnd: 0.72,
        bEnd: 0.18,
        alphaStart: 0.9,
        life: heavy ? 0.22 : 0.16,
        rotSpeed: 4.5,
        shape: 1,
      });

      // Radial golden impact sparks
      const sparkCount = heavy ? 24 : 14;
      for (let i = 0; i < sparkCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = (Math.random() - 0.35) * Math.PI * 0.8;
        const speed = (6 + Math.random() * 11) * mult;
        this.additivePool.spawn({
          x: pos.x + (Math.random() - 0.5) * 0.4,
          y: pos.y + (Math.random() - 0.5) * 0.4,
          z: pos.z + (Math.random() - 0.5) * 0.4,
          vx: Math.cos(theta) * Math.cos(phi) * speed,
          vy: Math.sin(phi) * speed + 2.5,
          vz: Math.sin(theta) * Math.cos(phi) * speed,
          gravity: -16,
          drag: 2.6,
          sizeStart: (0.58 + Math.random() * 0.55) * mult,
          sizeEnd: 0.08,
          r: 1.8,
          g: 1.2 + Math.random() * 0.45,
          b: 0.35,
          rEnd: 1.1,
          gEnd: 0.35,
          bEnd: 0.08,
          alphaStart: 0.92,
          life: 0.24 + Math.random() * 0.22,
          shape: i % 3 === 0 ? 1 : 2,
        });
      }
    } else if (damageType === 'edged') {
      // Criss-crossing crimson slash arcs
      this.spawnSlashArc(pos, 0xff2448, 1.75 * mult, heavy ? 0.28 : 0.2);
      if (heavy) {
        this.spawnSlashArc(pos, 0xff5a22, 2.2 * mult, 0.3);
        this.spawnFlashLight(pos, 0xff2848, 5.5, 0.24, 15);
      }

      // Razor crimson flash star
      this.additivePool.spawn({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        drag: 0,
        sizeStart: 2.3 * mult,
        sizeEnd: 3.8 * mult,
        r: 1.9,
        g: 0.42,
        b: 0.62,
        rEnd: 1.2,
        gEnd: 0.08,
        bEnd: 0.2,
        alphaStart: 0.92,
        life: 0.18,
        rotSpeed: -7.0,
        shape: 1,
      });

      // High-velocity crimson & warm-steel spark spray
      const sparkCount = heavy ? 28 : 16;
      for (let i = 0; i < sparkCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const speed = (8 + Math.random() * 14) * mult;
        const isCrimson = i % 2 === 0;
        this.additivePool.spawn({
          x: pos.x + (Math.random() - 0.5) * 0.5,
          y: pos.y + (Math.random() - 0.5) * 0.5,
          z: pos.z + (Math.random() - 0.5) * 0.5,
          vx: Math.cos(theta) * speed,
          vy: (Math.random() - 0.15) * speed * 0.8 + 3.0,
          vz: Math.sin(theta) * speed,
          gravity: -18,
          drag: 2.2,
          sizeStart: (0.62 + Math.random() * 0.58) * mult,
          sizeEnd: 0.06,
          r: isCrimson ? 1.85 : 1.75,
          g: isCrimson ? 0.22 : 1.05,
          b: isCrimson ? 0.45 : 0.48,
          rEnd: 1.0,
          gEnd: 0.08,
          bEnd: 0.16,
          alphaStart: 0.92,
          life: 0.22 + Math.random() * 0.24,
          shape: 2,
        });
      }
    } else {
      // Energy: Cyan/Violet plasma burst + expanding electric shock ring
      this.spawnShockwave(pos, 0x38e4ff, 2.8 * mult, {
        tilted: true,
        life: heavy ? 0.36 : 0.26,
        thickness: 0.24,
      });
      if (heavy) {
        this.spawnShockwave(pos, 0xc848ff, 3.8 * mult, {
          tilted: true,
          life: 0.4,
          thickness: 0.2,
        });
        this.spawnFlashLight(pos, 0x38e4ff, 5.5, 0.26, 16);
      }

      // Luminous plasma core flash
      this.additivePool.spawn({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        drag: 0,
        sizeStart: 2.5 * mult,
        sizeEnd: 4.4 * mult,
        r: 0.62,
        g: 1.55,
        b: 1.95,
        rEnd: 0.95,
        gEnd: 0.3,
        bEnd: 1.55,
        alphaStart: 0.88,
        life: 0.24,
        shape: 0,
      });

      const plasmaCount = heavy ? 24 : 14;
      for (let i = 0; i < plasmaCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = (Math.random() - 0.5) * Math.PI;
        const speed = (5 + Math.random() * 10) * mult;
        const isViolet = i % 3 === 0;
        this.additivePool.spawn({
          x: pos.x + (Math.random() - 0.5) * 0.5,
          y: pos.y + (Math.random() - 0.5) * 0.5,
          z: pos.z + (Math.random() - 0.5) * 0.5,
          vx: Math.cos(theta) * Math.cos(phi) * speed,
          vy: Math.sin(phi) * speed + 1.8,
          vz: Math.sin(theta) * Math.cos(phi) * speed,
          gravity: -3.5,
          drag: 3.0,
          sizeStart: (0.72 + Math.random() * 0.72) * mult,
          sizeEnd: 0.14,
          r: isViolet ? 1.45 : 0.35,
          g: isViolet ? 0.45 : 1.5,
          b: 1.95,
          rEnd: isViolet ? 0.75 : 0.12,
          gEnd: 0.28,
          bEnd: 1.15,
          alphaStart: 0.88,
          life: 0.3 + Math.random() * 0.28,
          shape: i % 2 === 0 ? 3 : 0,
        });
      }
    }
  }

  /**
   * Dramatic skyscraper demolition: flying concrete rubble chunks, billowing grey/orange dust clouds,
   * rising fire embers, glowing smoke pillars, and expanding seismic ground shockwave.
   */
  public spawnBuildingCollapse(pos: Vec3, radius = 3.2): void {
    const r = Math.max(1.8, radius);

    // Seismic dust shockwave along asphalt
    this.spawnShockwave({ x: pos.x, y: 0.15, z: pos.z }, 0xff9438, r * 2.8, {
      life: 0.62,
      thickness: 0.26,
    });
    this.spawnFlashLight({ x: pos.x, y: 1.5, z: pos.z }, 0xff7a28, 6.5, 0.35, 18);

    // 1. Tumbling 3D concrete masonry chunks (InstancedMesh)
    const rubblePalette = [0x8b8f96, 0x6b6f78, 0xa89f92, 0x4b4e54, 0x9b7e65];
    const chunkCount = Math.min(24, Math.round(14 + r * 2.5));
    for (let i = 0; i < chunkCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * r * 0.85;
      const spd = 4.5 + Math.random() * (6.0 + r * 1.0);
      this.spawnRubbleChunk(
        pos.x + Math.cos(angle) * dist,
        0.5 + Math.random() * (r * 1.15),
        pos.z + Math.sin(angle) * dist,
        Math.cos(angle) * spd,
        6.0 + Math.random() * 9.5,
        Math.sin(angle) * spd,
        0.45 + Math.random() * 0.68,
        1.7 + Math.random() * 1.2,
        rubblePalette[i % rubblePalette.length]
      );
    }

    // 2. Billowing darker concrete dust clouds (calibrated alpha so Titans remain clearly visible!)
    const dustCount = Math.min(34, Math.round(20 + r * 3));
    for (let i = 0; i < dustCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * r * 0.85;
      const outSpd = 2.0 + Math.random() * (3.2 + r * 0.5);
      const warmTint = i < 10; // inner fire-lit underside clouds
      this.smokePool.spawn({
        x: pos.x + Math.cos(angle) * dist,
        y: 0.3 + Math.random() * (r * 0.75),
        z: pos.z + Math.sin(angle) * dist,
        vx: Math.cos(angle) * outSpd,
        vy: 1.1 + Math.random() * 2.8,
        vz: Math.sin(angle) * outSpd,
        gravity: 0.3,
        drag: 1.55,
        sizeStart: (1.5 + Math.random() * 1.2) * (r * 0.36),
        sizeEnd: (3.6 + Math.random() * 2.2) * (r * 0.4),
        r: warmTint ? 0.58 : 0.36,
        g: warmTint ? 0.34 : 0.35,
        b: warmTint ? 0.22 : 0.35,
        rEnd: 0.2,
        gEnd: 0.2,
        bEnd: 0.22,
        alphaStart: 0.48,
        alphaEnd: 0.0,
        life: 1.15 + Math.random() * 0.95,
        rotSpeed: (Math.random() - 0.5) * 1.1,
        shape: i % 5,
      });
    }

    // 3. Rising dark smoke pillar column
    for (let i = 0; i < 10; i++) {
      const h = (i / 10) * r * 1.35;
      this.smokePool.spawn({
        x: pos.x + (Math.random() - 0.5) * r * 0.65,
        y: 0.4 + h,
        z: pos.z + (Math.random() - 0.5) * r * 0.65,
        vx: (Math.random() - 0.5) * 1.2,
        vy: 2.2 + Math.random() * 2.2,
        vz: (Math.random() - 0.5) * 1.2,
        gravity: 0.3,
        drag: 0.65,
        sizeStart: 1.5 + r * 0.28,
        sizeEnd: 4.0 + r * 0.52,
        r: 0.26,
        g: 0.2,
        b: 0.18,
        rEnd: 0.11,
        gEnd: 0.11,
        bEnd: 0.13,
        alphaStart: 0.46,
        life: 1.65 + Math.random() * 0.95,
        rotSpeed: (Math.random() - 0.5) * 0.7,
        shape: (i + 2) % 5,
      });
    }

    // 4. Fiery orange flash + rising hot embers
    for (let i = 0; i < 5; i++) {
      this.additivePool.spawn({
        x: pos.x + (Math.random() - 0.5) * r * 0.65,
        y: 0.7 + Math.random() * (r * 0.7),
        z: pos.z + (Math.random() - 0.5) * r * 0.65,
        vx: (Math.random() - 0.5) * 2.2,
        vy: 1.8 + Math.random() * 2.5,
        vz: (Math.random() - 0.5) * 2.2,
        gravity: 0.7,
        drag: 1.8,
        sizeStart: 1.8 + r * 0.38,
        sizeEnd: 3.8 + r * 0.5,
        r: 1.65,
        g: 0.78,
        b: 0.18,
        rEnd: 0.85,
        gEnd: 0.2,
        bEnd: 0.04,
        alphaStart: 0.72,
        life: 0.38 + Math.random() * 0.22,
        shape: 0,
      });
    }

    for (let i = 0; i < 24; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * r * 0.85;
      this.additivePool.spawn({
        x: pos.x + Math.cos(angle) * dist,
        y: 0.3 + Math.random() * (r * 0.8),
        z: pos.z + Math.sin(angle) * dist,
        vx: Math.cos(angle) * (1.2 + Math.random() * 3.5),
        vy: 3.8 + Math.random() * 7.0,
        vz: Math.sin(angle) * (1.2 + Math.random() * 3.5),
        gravity: -2.4,
        drag: 0.9,
        sizeStart: 0.4 + Math.random() * 0.45,
        sizeEnd: 0.08,
        r: 1.9,
        g: 0.92 + Math.random() * 0.5,
        b: 0.18,
        rEnd: 1.0,
        gEnd: 0.2,
        bEnd: 0.04,
        alphaStart: 0.92,
        life: 0.9 + Math.random() * 1.1,
        shape: 2,
      });
    }
  }

  /**
   * Smaller cracking masonry + glass-shatter dust puff when a building becomes damaged.
   */
  public spawnBuildingDamage(pos: Vec3, radius = 2.2): void {
    const r = Math.max(1.2, radius);
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawnRubbleChunk(
        pos.x + Math.cos(a) * r * 0.5,
        1.2 + Math.random() * r,
        pos.z + Math.sin(a) * r * 0.5,
        Math.cos(a) * (3 + Math.random() * 5),
        4 + Math.random() * 5,
        Math.sin(a) * (3 + Math.random() * 5),
        0.45 + Math.random() * 0.6,
        1.1 + Math.random() * 0.6,
        0x7e838b
      );
    }
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      this.smokePool.spawn({
        x: pos.x + Math.cos(a) * r * 0.45,
        y: 0.8 + Math.random() * r * 0.7,
        z: pos.z + Math.sin(a) * r * 0.45,
        vx: Math.cos(a) * (1.8 + Math.random() * 2.5),
        vy: 1.2 + Math.random() * 2.2,
        vz: Math.sin(a) * (1.8 + Math.random() * 2.5),
        gravity: 0.3,
        drag: 1.5,
        sizeStart: 1.3,
        sizeEnd: 3.0,
        r: 0.4,
        g: 0.39,
        b: 0.38,
        alphaStart: 0.44,
        life: 0.8 + Math.random() * 0.45,
        shape: i % 5,
      });
    }
  }

  /**
   * Fiery military / fuel-silo / beam-clash-win explosion with blinding core,
   * fireball billows, flying sparks, dark smoke plume, shockwave, and dynamic PointLight flash.
   */
  public spawnExplosion(pos: Vec3, scale = 1.0, colorHex: number | string = 0xff6b22): void {
    const s = Math.max(0.35, scale);
    const hexNum = parseColorHex(colorHex, 0xff6b22);
    this._color.setHex(hexNum);

    this.spawnShockwave(pos, hexNum, 4.6 * s, {
      tilted: pos.y > 1.8,
      life: 0.42 + s * 0.08,
      thickness: 0.25,
    });
    this.spawnFlashLight(pos, hexNum, 7.5 * Math.min(1.8, s), 0.32, 16 + s * 5);

    // Hot fireball core flash (calibrated to stay orange-gold instead of whiteout)
    this.additivePool.spawn({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      vx: 0,
      vy: 0.4,
      vz: 0,
      gravity: 0,
      drag: 0,
      sizeStart: 2.8 * s,
      sizeEnd: 5.2 * s,
      r: 1.95,
      g: 1.45,
      b: 0.72,
      rEnd: this._color.r * 1.15,
      gEnd: this._color.g * 0.65,
      bEnd: this._color.b * 0.25,
      alphaStart: 0.85,
      life: 0.26,
      shape: 0,
    });

    // Fiery flame clusters
    const fireCount = Math.min(26, Math.round(14 + s * 8));
    for (let i = 0; i < fireCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.35) * Math.PI * 0.85;
      const spd = (3.5 + Math.random() * 8.0) * s;
      this.additivePool.spawn({
        x: pos.x + (Math.random() - 0.5) * 0.8 * s,
        y: pos.y + (Math.random() - 0.5) * 0.6 * s,
        z: pos.z + (Math.random() - 0.5) * 0.8 * s,
        vx: Math.cos(theta) * Math.cos(phi) * spd,
        vy: Math.abs(Math.sin(phi)) * spd + 1.8 * s,
        vz: Math.sin(theta) * Math.cos(phi) * spd,
        gravity: 1.2,
        drag: 2.4,
        sizeStart: (1.4 + Math.random() * 1.2) * s,
        sizeEnd: (2.8 + Math.random() * 1.6) * s,
        r: Math.min(1.85, this._color.r * 1.7 + 0.2),
        g: Math.min(1.55, this._color.g * 1.45 + 0.14),
        b: Math.min(1.45, this._color.b * 1.25 + 0.06),
        rEnd: this._color.r * 0.85,
        gEnd: this._color.g * 0.25,
        bEnd: this._color.b * 0.1,
        alphaStart: 0.82,
        life: 0.36 + Math.random() * 0.32,
        shape: i % 4 === 0 ? 1 : 0,
      });
    }

    // Flying sparks
    const sparkCount = Math.min(30, Math.round(16 + s * 8));
    for (let i = 0; i < sparkCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const spd = (7.5 + Math.random() * 13) * s;
      this.additivePool.spawn({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: Math.cos(theta) * spd,
        vy: (3.0 + Math.random() * 11.0) * s,
        vz: Math.sin(theta) * spd,
        gravity: -18,
        drag: 1.8,
        sizeStart: (0.48 + Math.random() * 0.5) * s,
        sizeEnd: 0.08,
        r: 1.9,
        g: 1.25,
        b: 0.4,
        rEnd: 1.1,
        gEnd: 0.25,
        bEnd: 0.06,
        alphaStart: 0.94,
        life: 0.45 + Math.random() * 0.42,
        shape: 2,
      });
    }

    // Dark billowing explosion smoke plume
    const smokeCount = Math.min(18, Math.round(9 + s * 5));
    for (let i = 0; i < smokeCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const spd = (1.5 + Math.random() * 4.0) * s;
      this.smokePool.spawn({
        x: pos.x + Math.cos(theta) * 0.5 * s,
        y: pos.y + 0.3 * s,
        z: pos.z + Math.sin(theta) * 0.5 * s,
        vx: Math.cos(theta) * spd,
        vy: (2.0 + Math.random() * 3.8) * s,
        vz: Math.sin(theta) * spd,
        gravity: 0.45,
        drag: 1.45,
        sizeStart: (1.5 + Math.random() * 1.0) * s,
        sizeEnd: (3.8 + Math.random() * 1.8) * s,
        r: 0.22,
        g: 0.19,
        b: 0.18,
        rEnd: 0.1,
        gEnd: 0.1,
        bEnd: 0.12,
        alphaStart: 0.48,
        life: 0.9 + Math.random() * 0.75,
        rotSpeed: (Math.random() - 0.5) * 1.2,
        shape: i % 5,
      });
    }
  }

  /**
   * Low-altitude ankle-height concrete stomp dust plume on heavy Titan footsteps.
   */
  public spawnFootstepDust(pos: Vec3): void {
    const dustCount = 10;
    for (let i = 0; i < dustCount; i++) {
      const a = (i / dustCount) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.0 + Math.random() * 2.4;
      this.smokePool.spawn({
        x: pos.x + Math.cos(a) * 0.45,
        y: Math.max(0.18, pos.y + 0.18),
        z: pos.z + Math.sin(a) * 0.45,
        vx: Math.cos(a) * spd,
        vy: 0.6 + Math.random() * 1.2,
        vz: Math.sin(a) * spd,
        gravity: 0.2,
        drag: 2.2,
        sizeStart: 1.15,
        sizeEnd: 2.6,
        r: 0.44,
        g: 0.42,
        b: 0.39,
        rEnd: 0.26,
        gEnd: 0.25,
        bEnd: 0.25,
        alphaStart: 0.38,
        life: 0.55 + Math.random() * 0.35,
        rotSpeed: (Math.random() - 0.5) * 1.6,
        shape: i % 5,
      });
    }

    // Tiny street pebbles kicked up
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawnRubbleChunk(
        pos.x + Math.cos(a) * 0.4,
        0.2,
        pos.z + Math.sin(a) * 0.4,
        Math.cos(a) * (2.5 + Math.random() * 2.5),
        2.5 + Math.random() * 2.5,
        Math.sin(a) * (2.5 + Math.random() * 2.5),
        0.28 + Math.random() * 0.22,
        0.65,
        0x666a70
      );
    }
  }

  /**
   * Colossal Rage Activation / Ultimate eruption burst:
   * double concentric HDR shockwaves + vertical pillar of blazing flames + rising ember storm!
   */
  public spawnRageBurst(pos: Vec3, colorHex: number | string): void {
    const hexNum = parseColorHex(colorHex, 0xffaa22);
    this._color.setHex(hexNum);

    this.spawnShockwave({ x: pos.x, y: 0.18, z: pos.z }, hexNum, 9.5, {
      life: 0.62,
      thickness: 0.24,
    });
    this.spawnShockwave({ x: pos.x, y: 0.24, z: pos.z }, 0xffffff, 6.4, {
      life: 0.42,
      thickness: 0.18,
    });
    this.spawnFlashLight({ x: pos.x, y: pos.y + 2.5, z: pos.z }, hexNum, 8.0, 0.42, 22);

    // Rising vertical fire/energy cyclone column
    for (let i = 0; i < 38; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.6 + Math.random() * 2.4;
      const spd = 2.5 + Math.random() * 5.2;
      this.additivePool.spawn({
        x: pos.x + Math.cos(a) * rad,
        y: Math.max(0.2, pos.y) + Math.random() * 1.5,
        z: pos.z + Math.sin(a) * rad,
        vx: Math.cos(a) * spd,
        vy: 5.2 + Math.random() * 10.5,
        vz: Math.sin(a) * spd,
        gravity: 1.5,
        drag: 1.4,
        sizeStart: 1.1 + Math.random() * 1.25,
        sizeEnd: 0.3,
        r: Math.min(1.85, this._color.r * 1.65 + 0.15),
        g: Math.min(1.85, this._color.g * 1.65 + 0.15),
        b: Math.min(1.85, this._color.b * 1.65 + 0.15),
        rEnd: this._color.r * 0.85,
        gEnd: this._color.g * 0.85,
        bEnd: this._color.b * 0.85,
        alphaStart: 0.82,
        life: 0.55 + Math.random() * 0.5,
        shape: i % 3 === 0 ? 1 : i % 3 === 1 ? 0 : 2,
      });
    }
  }

  /**
   * Sustained flaming/plasma Rage aura cylinder + rising ember motes around an enraged Titan.
   */
  public setRageAura(
    id: string,
    active: boolean,
    pos?: Vec3,
    colorHex: number | string = 0xff8822,
    radius = 2.0
  ): void {
    let rig = this.rageAuras.get(id);
    if (!rig) {
      if (!active) return;
      const mat = new THREE.ShaderMaterial({
        vertexShader: RAGE_AURA_VERT,
        fragmentShader: RAGE_AURA_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uFade: { value: 0 },
          uColor: { value: new THREE.Color(0xff8822) },
          uCoreColor: { value: new THREE.Color(0xfff4cc) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.rageAuraGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 10;
      this.rootGroup.add(mesh);

      rig = {
        mesh,
        mat,
        active: false,
        fade: 0,
        radius,
        colorHex: parseColorHex(colorHex, 0xff8822),
        emberAccum: 0,
        pos: new THREE.Vector3(),
      };
      this.rageAuras.set(id, rig);
    }

    rig.active = active;
    if (active) {
      rig.radius = radius;
      rig.colorHex = parseColorHex(colorHex, rig.colorHex);
      if (pos) rig.pos.set(pos.x, pos.y, pos.z);
      this._color.setHex(rig.colorHex);
      this._coreColor.copy(this._color).lerp(this._white, 0.72);
      (rig.mat.uniforms.uColor.value as THREE.Color).copy(this._color);
      (rig.mat.uniforms.uCoreColor.value as THREE.Color).copy(this._coreColor);
      rig.mesh.position.set(rig.pos.x, rig.pos.y + 0.1, rig.pos.z);
      rig.mesh.scale.set(radius, radius * 2.9, radius);
      rig.mesh.visible = true;
    }
  }

  /**
   * Crisp military Ion Maser cyan lightning bolt between vehicle dish and target Titan.
   */
  public spawnMaserBolt(origin: Vec3, target: Vec3, colorHex: number | string = 0x28f0ff): void {
    const slot = this.maserBolts[this.maserCursor];
    this.maserCursor = (this.maserCursor + 1) % MAX_MASER_BOLTS;

    slot.active = true;
    slot.age = 0;
    slot.life = 0.24;
    slot.mesh.visible = true;

    const hexNum = parseColorHex(colorHex, 0x28f0ff);
    (slot.mat.uniforms.uColor.value as THREE.Color).setHex(hexNum);
    slot.mat.uniforms.uFade.value = 1.0;

    // Build jagged lightning vertices directly in world space
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const dz = target.z - origin.z;
    const len = Math.max(0.2, Math.hypot(dx, dy, dz));
    const nx = dx / len;
    const ny = dy / len;
    const nz = dz / len;

    // Orthonormal perpendicular vectors u, v
    let ux = -nz;
    let uy = 0;
    let uz = nx;
    const uLen = Math.hypot(ux, uy, uz);
    if (uLen < 0.001) {
      ux = 1;
      uz = 0;
    } else {
      ux /= uLen;
      uz /= uLen;
    }
    const vx = ny * uz - nz * uy;
    const vy = nz * ux - nx * uz;
    const vz = nx * uy - ny * ux;

    const pos = slot.positions;
    const w = 0.14;
    for (let s = 0; s <= MASER_SEGS; s++) {
      const t = s / MASER_SEGS;
      const env = Math.sin(t * Math.PI);
      const ju = (Math.random() - 0.5) * 0.9 * env;
      const jv = (Math.random() - 0.5) * 0.9 * env;

      const cx = origin.x + dx * t + ux * ju + vx * jv;
      const cy = origin.y + dy * t + uy * ju + vy * jv;
      const cz = origin.z + dz * t + uz * ju + vz * jv;

      const idx = s * 4 * 3;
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
    (slot.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Electric spark at maser hit point
    this.additivePool.spawn({
      x: target.x,
      y: target.y,
      z: target.z,
      vx: 0,
      vy: 0.4,
      vz: 0,
      gravity: 0,
      drag: 0,
      sizeStart: 1.35,
      sizeEnd: 2.2,
      r: 0.42,
      g: 1.55,
      b: 1.95,
      alphaStart: 0.9,
      life: 0.2,
      shape: 1,
    });
  }

  /**
   * Military missile smoke contrail + bright rocket exhaust glint.
   */
  public spawnMissileTrail(pos: Vec3): void {
    this.smokePool.spawn({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      vx: (Math.random() - 0.5) * 0.6,
      vy: 0.35 + Math.random() * 0.5,
      vz: (Math.random() - 0.5) * 0.6,
      gravity: 0.1,
      drag: 1.2,
      sizeStart: 0.55,
      sizeEnd: 2.1,
      r: 0.82,
      g: 0.8,
      b: 0.78,
      rEnd: 0.45,
      gEnd: 0.45,
      bEnd: 0.48,
      alphaStart: 0.55,
      life: 0.55,
      shape: Math.floor(Math.random() * 5),
    });
    this.additivePool.spawn({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 0,
      drag: 0,
      sizeStart: 0.65,
      sizeEnd: 0.14,
      r: 1.85,
      g: 1.15,
      b: 0.35,
      alphaStart: 0.85,
      life: 0.12,
      shape: 0,
    });
  }

  /**
   * Metallic block deflection spark or luminous Perfect Parry shockwave burst.
   */
  public spawnBlockSpark(pos: Vec3, isParry = false): void {
    const color = isParry ? 0x42f5ff : 0xffd466;
    this.spawnShockwave(pos, color, isParry ? 4.4 : 2.1, {
      tilted: true,
      life: isParry ? 0.34 : 0.2,
      thickness: isParry ? 0.24 : 0.3,
    });
    if (isParry) {
      this.spawnFlashLight(pos, 0x42f5ff, 6.0, 0.25, 14);
    }
    const count = isParry ? 18 : 10;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (isParry ? 9 : 6) + Math.random() * 6;
      this.additivePool.spawn({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: Math.cos(a) * spd,
        vy: (Math.random() - 0.2) * spd,
        vz: Math.sin(a) * spd,
        gravity: -12,
        drag: 2.6,
        sizeStart: isParry ? 0.8 : 0.48,
        sizeEnd: 0.06,
        r: isParry ? 0.55 : 1.75,
        g: isParry ? 1.65 : 1.35,
        b: isParry ? 1.95 : 0.55,
        alphaStart: 0.92,
        life: 0.26 + Math.random() * 0.16,
        shape: 1,
      });
    }
  }

  /**
   * Glowing celebratory rising spiral when collecting Health/Energy/Rage pickups.
   */
  public spawnPickupCollect(pos: Vec3, colorHex: number | string = 0x38ff9c): void {
    const hexNum = parseColorHex(colorHex, 0x38ff9c);
    this._color.setHex(hexNum);
    this.spawnShockwave({ x: pos.x, y: Math.max(0.2, pos.y), z: pos.z }, hexNum, 4.2, {
      life: 0.42,
    });
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      this.additivePool.spawn({
        x: pos.x + Math.cos(a) * 0.9,
        y: pos.y + 0.3,
        z: pos.z + Math.sin(a) * 0.9,
        vx: Math.cos(a) * 2.2,
        vy: 3.5 + Math.random() * 4.5,
        vz: Math.sin(a) * 2.2,
        gravity: 0.5,
        drag: 1.5,
        sizeStart: 0.78,
        sizeEnd: 0.14,
        r: this._color.r * 1.65 + 0.18,
        g: this._color.g * 1.65 + 0.18,
        b: this._color.b * 1.65 + 0.18,
        alphaStart: 0.88,
        life: 0.55 + Math.random() * 0.25,
        shape: 3,
      });
    }
  }

  // --------------------------------------------------------------------------
  // Frame Simulation Step (Zero Allocations)
  // --------------------------------------------------------------------------

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.elapsed += safeDt;

    // Perspective point-sprite scaling matches both mobile landscape & 1080p desktop
    let pixelScale = 420;
    if (typeof window !== 'undefined') {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const h = Math.max(320, window.innerHeight || 720);
      pixelScale = h * dpr * 0.52;
    }

    // 1. Update point particle pools
    this.smokePool.update(safeDt, pixelScale);
    this.additivePool.update(safeDt, pixelScale);

    // 2. Update instanced tumbling rubble chunks
    if (this.rubbleActiveCount > 0) {
      let dirty = false;
      for (let i = 0; i < MAX_RUBBLE; i++) {
        if (this.rubbleActive[i] === 0) continue;
        dirty = true;

        const nextAge = this.rubbleAge[i] + safeDt;
        const life = this.rubbleLife[i];
        if (nextAge >= life) {
          this.rubbleActive[i] = 0;
          this.rubbleActiveCount--;
          this.rubbleMesh.setMatrixAt(i, this._zeroMat4);
          continue;
        }
        this.rubbleAge[i] = nextAge;
        const i3 = i * 3;

        // Gravity & ground bounce
        this.rubbleVel[i3 + 1] -= 22.0 * safeDt;
        this.rubblePos[i3] += this.rubbleVel[i3] * safeDt;
        this.rubblePos[i3 + 1] += this.rubbleVel[i3 + 1] * safeDt;
        this.rubblePos[i3 + 2] += this.rubbleVel[i3 + 2] * safeDt;

        const floorY = this.rubbleScale[i] * 0.24;
        if (this.rubblePos[i3 + 1] < floorY) {
          this.rubblePos[i3 + 1] = floorY;
          this.rubbleVel[i3 + 1] = Math.abs(this.rubbleVel[i3 + 1]) * 0.3;
          this.rubbleVel[i3] *= 0.72;
          this.rubbleVel[i3 + 2] *= 0.72;
          this.rubbleRotVel[i3] *= 0.7;
          this.rubbleRotVel[i3 + 1] *= 0.7;
          this.rubbleRotVel[i3 + 2] *= 0.7;
        }

        this.rubbleRot[i3] += this.rubbleRotVel[i3] * safeDt;
        this.rubbleRot[i3 + 1] += this.rubbleRotVel[i3 + 1] * safeDt;
        this.rubbleRot[i3 + 2] += this.rubbleRotVel[i3 + 2] * safeDt;

        // Smooth shrink-out in last 25% of lifetime
        const t = nextAge / life;
        const shrink = t > 0.75 ? (1.0 - (t - 0.75) / 0.25) : 1.0;
        const sc = this.rubbleScale[i] * shrink;

        this._pos.set(this.rubblePos[i3], this.rubblePos[i3 + 1], this.rubblePos[i3 + 2]);
        this._euler.set(this.rubbleRot[i3], this.rubbleRot[i3 + 1], this.rubbleRot[i3 + 2]);
        this._quat.setFromEuler(this._euler);
        this._scale.setScalar(sc);
        this._mat4.compose(this._pos, this._quat, this._scale);
        this.rubbleMesh.setMatrixAt(i, this._mat4);
      }
      if (dirty) {
        this.rubbleMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // 3. Update shockwave rings
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const s = this.shockwaves[i];
      if (!s.active) continue;
      s.age += safeDt;
      if (s.age >= s.life) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const p = s.age / s.life;
      // Fast explosive ease-out expansion
      const eased = 1.0 - Math.pow(1.0 - p, 2.6);
      const radius = s.startRadius + (s.maxRadius - s.startRadius) * eased;
      s.mesh.scale.setScalar(radius);
      s.mat.uniforms.uProgress.value = p;
    }

    // 4. Update edged slash arcs
    for (let i = 0; i < MAX_SLASHES; i++) {
      const sl = this.slashes[i];
      if (!sl.active) continue;
      sl.age += safeDt;
      if (sl.age >= sl.life) {
        sl.active = false;
        sl.mesh.visible = false;
        continue;
      }
      const p = sl.age / sl.life;
      sl.mesh.scale.setScalar(THREE.MathUtils.lerp(sl.startScale, sl.endScale, p));
      sl.mesh.rotation.z += sl.spinSpeed * safeDt;
      sl.mat.uniforms.uProgress.value = p;
    }

    // 5. Update dynamic flash lights
    for (let i = 0; i < MAX_FLASH_LIGHTS; i++) {
      const fl = this.flashLights[i];
      if (!fl.active) continue;
      fl.age += safeDt;
      if (fl.age >= fl.life) {
        fl.active = false;
        fl.light.intensity = 0;
        fl.light.visible = false;
        continue;
      }
      const rem = 1.0 - fl.age / fl.life;
      fl.light.intensity = fl.peakIntensity * rem * rem;
    }

    // 6. Update military maser lightning bolts
    for (let i = 0; i < MAX_MASER_BOLTS; i++) {
      const mb = this.maserBolts[i];
      if (!mb.active) continue;
      mb.age += safeDt;
      if (mb.age >= mb.life) {
        mb.active = false;
        mb.mesh.visible = false;
        continue;
      }
      const rem = 1.0 - mb.age / mb.life;
      mb.mat.uniforms.uFade.value = rem * (0.75 + 0.25 * Math.sin(this.elapsed * 90.0));
    }

    // 7. Update sustained Rage Mode flaming auras
    this.rageAuras.forEach((rig) => {
      if (rig.active) {
        rig.fade = Math.min(1, rig.fade + safeDt * 5.0);
      } else {
        rig.fade = Math.max(0, rig.fade - safeDt * 4.0);
      }
      if (rig.fade <= 0.002) {
        rig.mesh.visible = false;
        return;
      }
      rig.mesh.visible = true;
      rig.mat.uniforms.uTime.value = this.elapsed;
      rig.mat.uniforms.uFade.value = rig.fade;
      rig.mesh.rotation.y += safeDt * 1.4;

      // Emit rising flame & ember sparks while active
      if (rig.active) {
        rig.emberAccum += safeDt;
        if (rig.emberAccum >= 0.055) {
          rig.emberAccum %= 0.055;
          this._color.setHex(rig.colorHex);
          const a = Math.random() * Math.PI * 2;
          const dist = rig.radius * (0.45 + Math.random() * 0.65);
          this.additivePool.spawn({
            x: rig.pos.x + Math.cos(a) * dist,
            y: rig.pos.y + 0.3 + Math.random() * 1.6,
            z: rig.pos.z + Math.sin(a) * dist,
            vx: Math.cos(a) * 0.9,
            vy: 3.4 + Math.random() * 4.2,
            vz: Math.sin(a) * 0.9,
            gravity: 0.6,
            drag: 1.0,
            sizeStart: 0.48 + Math.random() * 0.55,
            sizeEnd: 0.1,
            r: Math.min(1.75, this._color.r * 1.55 + 0.15),
            g: Math.min(1.75, this._color.g * 1.55 + 0.15),
            b: Math.min(1.75, this._color.b * 1.55 + 0.15),
            alphaStart: 0.75,
            life: 0.52 + Math.random() * 0.32,
            shape: Math.random() > 0.4 ? 2 : 0,
          });
        }
      }
    });
  }

  public clearAll(): void {
    this.additivePool.clear();
    this.smokePool.clear();

    this.rubbleActive.fill(0);
    this.rubbleActiveCount = 0;
    this.rubbleCursor = 0;
    for (let i = 0; i < MAX_RUBBLE; i++) {
      this.rubbleMesh.setMatrixAt(i, this._zeroMat4);
    }
    this.rubbleMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      this.shockwaves[i].active = false;
      this.shockwaves[i].mesh.visible = false;
    }
    for (let i = 0; i < MAX_SLASHES; i++) {
      this.slashes[i].active = false;
      this.slashes[i].mesh.visible = false;
    }
    for (let i = 0; i < MAX_FLASH_LIGHTS; i++) {
      this.flashLights[i].active = false;
      this.flashLights[i].light.intensity = 0;
      this.flashLights[i].light.visible = false;
    }
    for (let i = 0; i < MAX_MASER_BOLTS; i++) {
      this.maserBolts[i].active = false;
      this.maserBolts[i].mesh.visible = false;
    }
    this.rageAuras.forEach((rig) => {
      rig.active = false;
      rig.fade = 0;
      rig.mesh.visible = false;
    });
  }

  public dispose(): void {
    this.clearAll();
    this.additivePool.dispose();
    this.smokePool.dispose();
    this.rubbleGeo.dispose();
    this.rubbleMat.dispose();
    this.shockPlaneGeo.dispose();
    this.slashGeo.dispose();
    this.rageAuraGeo.dispose();

    for (let i = 0; i < MAX_SHOCKWAVES; i++) this.shockwaves[i].mat.dispose();
    for (let i = 0; i < MAX_SLASHES; i++) this.slashes[i].mat.dispose();
    for (let i = 0; i < MAX_MASER_BOLTS; i++) {
      this.maserBolts[i].geo.dispose();
      this.maserBolts[i].mat.dispose();
    }
    this.rageAuras.forEach((rig) => rig.mat.dispose());
    this.rageAuras.clear();

    this.scene.remove(this.rootGroup);
  }
}
