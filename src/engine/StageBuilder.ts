import * as THREE from 'three';
import type {
  BuildingDamageState,
  BuildingInstance,
  BuildingPlacement,
  FighterSlot,
  LightingVariant,
  MilitaryUnit,
  MilitaryUnitType,
  PickupItem,
  PickupType,
  StageConfig,
  StageLightingPreset,
  Vec3,
} from '../types/game';
import {
  AssetLoader,
  normalizeAssetUrl,
  resolveBuildingModelPath,
} from './AssetLoader';
import type { TitanRigController } from './TitanRigController';

interface BuildingVisualRecord {
  placement: BuildingPlacement;
  group: THREE.Group;
  intactRoot: THREE.Object3D;
  damagedRoot: THREE.Object3D;
  rubbleRoot: THREE.Object3D;
  isSingleModel: boolean;
  state: BuildingDamageState;
  collapseProgress: number;
  tiltAngleX: number;
  tiltAngleZ: number;
  carriedBy: FighterSlot | null;
  thrownActive: boolean;
  basePosition: THREE.Vector3;
  baseRotationY: number;
  baseScale: number;
}

interface MilitaryVisualRecord {
  id: string;
  type: MilitaryUnitType;
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  mainRotor: THREE.Object3D | null;
  tailRotor: THREE.Object3D | null;
  turret: THREE.Object3D | null;
  loading: boolean;
}

interface PickupVisualRecord {
  id: string;
  type: PickupType;
  root: THREE.Group;
  modelWrap: THREE.Group;
  beaconRing: THREE.Mesh;
  loading: boolean;
}

interface WeatherSystem {
  type: StageLightingPreset['weatherParticles'];
  points: THREE.Points;
  positions: Float32Array;
  velocities: Float32Array;
  count: number;
  boundsRadius: number;
  heightSpan: number;
}

const MILITARY_MODEL_MAP: Record<MilitaryUnitType, string> = {
  m1t_tank: 'assets/models/env/mil_tank.glb',
  cryo_tank: 'assets/models/env/mil_tank.glb',
  valkyrie_heli: 'assets/models/env/mil_heli.glb',
  xylar_drone: 'assets/models/env/mil_heli.glb',
  ion_maser: 'assets/models/env/mil_maser.glb',
};

const PICKUP_MODEL_MAP: Record<PickupType, { path: string; color: number }> = {
  health_cell: { path: 'assets/models/env/pickup_health.glb', color: 0x3cff7a },
  energy_surge: { path: 'assets/models/env/pickup_energy.glb', color: 0x38e4ff },
  rage_core: { path: 'assets/models/env/pickup_rage.glb', color: 0xff9f28 },
  aurelia_summon: { path: 'assets/models/env/pickup_energy.glb', color: 0xffe066 },
  archive_core: { path: 'assets/models/env/pickup_rage.glb', color: 0xd040ff },
};

/**
 * Resolve final `StageLightingPreset` for primary lighting, boolean alt-toggle,
 * or explicit `LightingVariant` name.
 */
export function resolveStageLighting(
  stage: StageConfig,
  useAltLighting?: boolean | LightingVariant,
): StageLightingPreset {
  if (!useAltLighting) {
    return { ...stage.lighting };
  }

  let targetVariant: LightingVariant | undefined;
  if (typeof useAltLighting === 'string') {
    targetVariant = useAltLighting;
  } else if (stage.alternateLighting) {
    const keys = Object.keys(stage.alternateLighting) as LightingVariant[];
    targetVariant = keys[0];
  }

  if (targetVariant && stage.alternateLighting?.[targetVariant]) {
    return {
      ...stage.lighting,
      ...stage.alternateLighting[targetVariant],
    };
  }
  return { ...stage.lighting };
}

function createSkyDomeShader(
  preset: StageLightingPreset,
  isSpaceStage: boolean,
): THREE.ShaderMaterial {
  const sunDir = new THREE.Vector3(
    preset.sunDirection.x,
    preset.sunDirection.y,
    preset.sunDirection.z,
  ).normalize();

  const cloudIntensity =
    preset.variant === 'rain'
      ? 0.95
      : preset.variant === 'volcanic'
        ? 0.78
        : preset.variant === 'sunset'
          ? 0.65
          : preset.variant === 'fog'
            ? 0.55
            : preset.variant === 'day'
              ? 0.42
              : 0.25;

  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(preset.skyTopHex) },
      uHorizonColor: { value: new THREE.Color(preset.skyHorizonHex) },
      uBottomColor: { value: new THREE.Color(preset.skyBottomHex) },
      uSunColor: { value: new THREE.Color(preset.sunColorHex) },
      uRimColor: { value: new THREE.Color(preset.rimColorHex) },
      uSunDir: { value: sunDir },
      uTime: { value: 0 },
      uCloudIntensity: { value: cloudIntensity },
      uIsSpace: { value: isSpaceStage ? 1.0 : 0.0 },
      uIsNight: { value: preset.variant === 'night' ? 1.0 : 0.0 },
      uLightningFlash: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunColor;
      uniform vec3 uRimColor;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uCloudIntensity;
      uniform float uIsSpace;
      uniform float uIsNight;
      uniform float uLightningFlash;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise2D(p);
          p = p * 2.04 + vec2(13.1, 7.4);
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;

        // Smooth 3-stop atmospheric sky gradient
        vec3 sky = mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.58));
        sky = mix(sky, uBottomColor, smoothstep(0.02, -0.28, h));

        // Horizon atmospheric haze glow
        float horizonBand = exp(-abs(h) * 8.5);
        sky += uHorizonColor * horizonBand * 0.24;

        // Sun / Moon disk & Mie scattering halo
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunGlow = pow(sunDot, 10.0) * 0.42 + pow(sunDot, 140.0) * 1.45;
        sky += uSunColor * sunGlow * (1.0 - 0.55 * uIsSpace);

        // Animated atmospheric cloud / smoke layer
        if (h > -0.05 && uIsSpace < 0.5) {
          vec2 cloudUv = dir.xz / (max(h, 0.08) + 0.24) * 1.45;
          float n1 = fbm(cloudUv + vec2(uTime * 0.018, -uTime * 0.009));
          float n2 = fbm(cloudUv * 2.1 - vec2(uTime * 0.026, uTime * 0.012));
          float cloud = smoothstep(0.42, 0.82, n1 * 0.65 + n2 * 0.35);
          float fade = smoothstep(-0.02, 0.22, h) * (1.0 - smoothstep(0.75, 1.0, h) * 0.35);
          vec3 cloudCol = mix(uHorizonColor * 1.15, uSunColor * 1.2, pow(sunDot, 3.0) * 0.75);
          sky = mix(sky, cloudCol, cloud * uCloudIntensity * fade * 0.65);
        }

        // Night & Deep Space crisp pinpoint circular stars + Xylar nebula + curved Earth limb
        if (uIsNight > 0.5 || uIsSpace > 0.5) {
          float lat = asin(clamp(dir.y, -1.0, 1.0));
          float lon = atan(dir.z, dir.x);
          vec2 stUv = vec2(lon * 195.0, lat * 195.0);
          vec2 cell = floor(stUv);
          vec2 local = fract(stUv);
          float starRnd = hash21(cell);
          vec2 jitter = (vec2(hash21(cell + vec2(17.3, 5.1)), hash21(cell + vec2(3.7, 29.4))) - 0.5) * 0.52;
          float d = length(local - 0.5 - jitter);
          float pinpoint = smoothstep(0.16, 0.02, d);
          float starThreshold = uIsSpace > 0.5 ? 0.968 : 0.980;
          float starMask = step(starThreshold, starRnd) * pinpoint * smoothstep(0.04, 0.30, h);
          float twinkle = 0.65 + 0.35 * sin(uTime * 2.8 + starRnd * 62.0);
          vec3 starTint = mix(vec3(0.78, 0.88, 1.0), vec3(1.0, 0.95, 0.84), hash21(cell + vec2(9.2, 14.7)));
          sky += starTint * starMask * twinkle * (uIsSpace > 0.5 ? 1.15 : 0.72);
        }

        if (uIsSpace > 0.5) {
          vec2 nebUv = vec2(atan(dir.z, dir.x), dir.y * 2.4);
          float neb = fbm(nebUv * 2.5 + vec2(uTime * 0.01, 0.0));
          sky += mix(vec3(0.14, 0.05, 0.36), uRimColor * 0.65, neb) * smoothstep(0.35, 0.85, neb) * 0.6;

          // Illuminated blue Earth horizon arc visible beneath/behind mothership
          vec3 earthCenter = normalize(vec3(0.0, -0.32, -0.94));
          float earthDot = dot(dir, earthCenter);
          float earthDisc = smoothstep(0.76, 0.772, earthDot);
          float earthAtmo = smoothstep(0.735, 0.768, earthDot) * (1.0 - earthDisc * 0.7);
          vec3 earthCol = mix(vec3(0.05, 0.25, 0.62), vec3(0.75, 0.90, 1.0), fbm(dir.xy * 9.0 + vec2(uTime * 0.008, 0.0)) * 0.65);
          sky = mix(sky, earthCol, earthDisc * 0.92);
          sky += vec3(0.22, 0.74, 1.0) * earthAtmo * 1.4;
        }

        // Periodic storm sheet-lightning flash
        sky += vec3(0.55, 0.75, 1.0) * uLightningFlash * 0.55;

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}

function createWaterShader(
  preset: StageLightingPreset,
  islandRadius: number,
): THREE.ShaderMaterial {
  const sunDir = new THREE.Vector3(
    preset.sunDirection.x,
    preset.sunDirection.y,
    preset.sunDirection.z,
  ).normalize();

  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uWaterColor: { value: new THREE.Color(preset.waterColorHex) },
      uSkyColor: { value: new THREE.Color(preset.skyHorizonHex) },
      uSunColor: { value: new THREE.Color(preset.sunColorHex) },
      uSunDir: { value: sunDir },
      uIslandRadius: { value: islandRadius },
      uFogColor: { value: new THREE.Color(preset.fogColorHex) },
      uFogDensity: { value: preset.fogDensity },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vFogDepth;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float w1 = sin(worldPos.x * 0.22 + uTime * 1.4) * 0.10;
        float w2 = cos(worldPos.z * 0.19 - uTime * 1.15) * 0.09;
        worldPos.y += w1 + w2;
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uWaterColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uIslandRadius;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying float vFogDepth;

      void main() {
        vec2 p = vWorldPos.xz;
        float rippleA = sin(p.x * 0.85 + p.y * 0.45 + uTime * 2.1);
        float rippleB = cos(p.x * 0.52 - p.y * 0.92 - uTime * 1.65);
        vec3 N = normalize(vec3((rippleA - rippleB) * 0.075, 1.0, (rippleA + rippleB) * 0.075));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
        vec3 col = mix(uWaterColor, uSkyColor * 0.92, clamp(fresnel * 0.88 + 0.12, 0.0, 1.0));

        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 96.0);
        col += uSunColor * spec * 1.25;

        // Animated shoreline foam ring around city seawall edge
        float dist = length(p);
        float shoreDist = abs(dist - uIslandRadius);
        float foamWave = sin(dist * 2.2 - uTime * 3.0 + rippleA * 1.8) * 0.5 + 0.5;
        float foam = (1.0 - smoothstep(0.0, 2.8, shoreDist)) * (0.45 + 0.55 * foamWave);
        col = mix(col, vec3(0.84, 0.92, 0.98), foam * 0.58);

        // Exponential squared fog matching scene.fog
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.94);
      }
    `,
  });
}

function createProceduralGroundTextures(
  stage: StageConfig,
  preset: StageLightingPreset,
): {
  albedoMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture | null;
} {
  const size = 1024;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  let emissiveCanvas: HTMLCanvasElement | null = null;
  let ectx: CanvasRenderingContext2D | null = null;

  const isVolcanic = stage.id === 'caldera_isle';
  const isAlien = stage.id === 'xylar_mothership';
  const isRain = preset.variant === 'rain';

  if (isVolcanic) {
    // Craggy dark basalt volcanic earth + glowing molten magma fissures
    ctx.fillStyle = preset.groundColorHex;
    ctx.fillRect(0, 0, size, size);

    rctx.fillStyle = '#cfcfcf';
    rctx.fillRect(0, 0, size, size);

    emissiveCanvas = document.createElement('canvas');
    emissiveCanvas.width = size;
    emissiveCanvas.height = size;
    ectx = emissiveCanvas.getContext('2d')!;
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, size, size);

    // Basalt grain mottling
    for (let i = 0; i < 420; i++) {
      const x = ((i * 197) % size);
      const y = ((i * 353) % size);
      const r = 14 + (i % 42);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(18,14,13,0.34)' : 'rgba(72,56,48,0.22)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing lava veins
    const cracks = [
      [[0, 180], [220, 240], [420, 190], [680, 310], [1024, 180]],
      [[190, 0], [260, 280], [190, 560], [340, 820], [190, 1024]],
      [[640, 0], [580, 320], [740, 620], [600, 880], [640, 1024]],
      [[0, 720], [290, 680], [560, 790], [820, 690], [1024, 720]],
    ];

    for (const path of cracks) {
      // Dark scorched rock trench
      ctx.strokeStyle = '#140b09';
      ctx.lineWidth = 22;
      ctx.lineCap = 'round';
      ctx.beginPath();
      path.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();

      // Molten orange-red emissive core
      ectx.strokeStyle = 'rgba(255, 78, 18, 0.55)';
      ectx.lineWidth = 14;
      ectx.lineCap = 'round';
      ectx.beginPath();
      path.forEach(([x, y], idx) => (idx === 0 ? ectx!.moveTo(x, y) : ectx!.lineTo(x, y)));
      ectx.stroke();

      ectx.strokeStyle = '#ffbb42';
      ectx.lineWidth = 4.5;
      ectx.stroke();

      rctx.strokeStyle = '#404040';
      rctx.lineWidth = 10;
      rctx.beginPath();
      path.forEach(([x, y], idx) => (idx === 0 ? rctx.moveTo(x, y) : rctx.lineTo(x, y)));
      rctx.stroke();
    }
  } else if (isAlien) {
    // Sleek metallic alien spacecraft deck + glowing cyan/violet circuit conduits
    ctx.fillStyle = preset.groundColorHex;
    ctx.fillRect(0, 0, size, size);

    rctx.fillStyle = '#5c5c5c';
    rctx.fillRect(0, 0, size, size);

    emissiveCanvas = document.createElement('canvas');
    emissiveCanvas.width = size;
    emissiveCanvas.height = size;
    ectx = emissiveCanvas.getContext('2d')!;
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, size, size);

    const step = 128;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        ctx.fillStyle = (x + y) % 256 === 0 ? '#23203b' : '#1b1a30';
        ctx.fillRect(x + 4, y + 4, step - 8, step - 8);
        ctx.strokeStyle = '#3d3962';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 4, y + 4, step - 8, step - 8);

        // Inner bevel panel
        ctx.strokeStyle = '#11101d';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 18, y + 18, step - 36, step - 36);
      }
    }

    // Glowing alien energy circuit lines
    ectx.strokeStyle = preset.groundGridColorHex;
    ectx.lineWidth = 4;
    for (let i = 0; i <= size; i += 256) {
      ectx.beginPath();
      ectx.moveTo(i, 0);
      ectx.lineTo(i, size);
      ectx.stroke();

      ectx.beginPath();
      ectx.moveTo(0, i);
      ectx.lineTo(size, i);
      ectx.stroke();
    }
    // Glowing reactor junctions
    for (let y = 0; y <= size; y += 256) {
      for (let x = 0; x <= size; x += 256) {
        ectx.fillStyle = '#d040ff';
        ectx.beginPath();
        ectx.arc(x, y, 14, 0, Math.PI * 2);
        ectx.fill();
        ectx.fillStyle = '#ffffff';
        ectx.beginPath();
        ectx.arc(x, y, 5, 0, Math.PI * 2);
        ectx.fill();
      }
    }
  } else {
    // Urban metropolitan asphalt street grid, sidewalks, lane markings & crosswalks!
    ctx.fillStyle = preset.groundColorHex;
    ctx.fillRect(0, 0, size, size);

    // Asphalt noise speckle
    for (let i = 0; i < 1800; i++) {
      const x = (i * 263) % size;
      const y = (i * 521) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.09)';
      ctx.fillRect(x, y, 3, 3);
    }

    rctx.fillStyle = isRain ? '#4a4a4a' : '#c6c6c6';
    rctx.fillRect(0, 0, size, size);

    // Rain puddles on storm stages
    if (isRain) {
      for (let i = 0; i < 42; i++) {
        const px = (i * 227) % size;
        const py = (i * 419) % size;
        const rx = 26 + (i % 46);
        const ry = 18 + (i % 34);
        rctx.fillStyle = '#181818';
        rctx.beginPath();
        rctx.ellipse(px, py, rx, ry, (i % 6) * 0.5, 0, Math.PI * 2);
        rctx.fill();
      }
    }

    // 2x2 City Blocks with Concrete Sidewalks + Avenue Crossings
    const roadW = 132;
    const half = size / 2;
    const blockInset = roadW / 2;

    // Draw 4 sidewalk concrete blocks
    const blockCoords = [
      [blockInset, blockInset, half - roadW, half - roadW],
      [half + blockInset, blockInset, half - roadW, half - roadW],
      [blockInset, half + blockInset, half - roadW, half - roadW],
      [half + blockInset, half + blockInset, half - roadW, half - roadW],
    ];

    for (const [bx, by, bw, bh] of blockCoords) {
      // Concrete curb outer bevel
      ctx.fillStyle = preset.groundGridColorHex;
      ctx.fillRect(bx, by, bw, bh);

      // Inner plaza pavement
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(bx + 12, by + 12, bw - 24, bh - 24);

      // Subtle pavement tile lines
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2;
      for (let gx = bx + 32; gx < bx + bw; gx += 44) {
        ctx.beginPath();
        ctx.moveTo(gx, by + 8);
        ctx.lineTo(gx, by + bh - 8);
        ctx.stroke();
      }
      for (let gy = by + 32; gy < by + bh; gy += 44) {
        ctx.beginPath();
        ctx.moveTo(bx + 8, gy);
        ctx.lineTo(bx + bw - 8, gy);
        ctx.stroke();
      }

      rctx.fillStyle = isRain ? '#787878' : '#d8d8d8';
      rctx.fillRect(bx, by, bw, bh);
    }

    // Double yellow center road lines along X=0, X=512, Y=0, Y=512
    const drawCenterLines = (coord: number, horizontal: boolean) => {
      ctx.strokeStyle = 'rgba(232, 184, 56, 0.72)';
      ctx.lineWidth = 4;
      for (const off of [-4, 4]) {
        ctx.beginPath();
        if (horizontal) {
          ctx.moveTo(blockInset + 22, coord + off);
          ctx.lineTo(half - blockInset - 22, coord + off);
          ctx.moveTo(half + blockInset + 22, coord + off);
          ctx.lineTo(size - blockInset - 22, coord + off);
        } else {
          ctx.moveTo(coord + off, blockInset + 22);
          ctx.lineTo(coord + off, half - blockInset - 22);
          ctx.moveTo(coord + off, half + blockInset + 22);
          ctx.lineTo(coord + off, size - blockInset - 22);
        }
        ctx.stroke();
      }

      // Dashed white lane dividers
      ctx.strokeStyle = 'rgba(230, 236, 245, 0.45)';
      ctx.setLineDash([18, 18]);
      ctx.lineWidth = 2.5;
      for (const off of [-34, 34]) {
        ctx.beginPath();
        if (horizontal) {
          ctx.moveTo(blockInset + 28, coord + off);
          ctx.lineTo(half - blockInset - 28, coord + off);
          ctx.moveTo(half + blockInset + 28, coord + off);
          ctx.lineTo(size - blockInset - 28, coord + off);
        } else {
          ctx.moveTo(coord + off, blockInset + 28);
          ctx.lineTo(coord + off, half - blockInset - 28);
          ctx.moveTo(coord + off, half + blockInset + 28);
          ctx.lineTo(coord + off, size - blockInset - 28);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    };

    drawCenterLines(0, true);
    drawCenterLines(half, true);
    drawCenterLines(0, false);
    drawCenterLines(half, false);

    // Zebra crosswalk stripes at central intersection
    ctx.fillStyle = 'rgba(232, 238, 244, 0.56)';
    for (let s = -46; s <= 46; s += 14) {
      ctx.fillRect(half - blockInset - 24, half + s - 4, 20, 7);
      ctx.fillRect(half + blockInset + 4, half + s - 4, 20, 7);
      ctx.fillRect(half + s - 4, half - blockInset - 24, 7, 20);
      ctx.fillRect(half + s - 4, half + blockInset + 4, 7, 20);
    }
  }

  const repeatCount = isAlien ? 7 : 5;

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(repeatCount, repeatCount);
  albedoMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatCount, repeatCount);
  roughnessMap.anisotropy = 4;

  let emissiveMap: THREE.CanvasTexture | null = null;
  if (emissiveCanvas) {
    emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.wrapS = THREE.RepeatWrapping;
    emissiveMap.wrapT = THREE.RepeatWrapping;
    emissiveMap.repeat.set(repeatCount, repeatCount);
  }

  return { albedoMap, roughnessMap, emissiveMap };
}

function createSoftParticleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds and updates any of the 7 destructible kaiju arenas:
 * sky dome shader, lighting/shadows, procedural terrain, stylized water,
 * distant city skyline, micro-scale streetlamps, 3-state destructible buildings & landmarks,
 * military interference fleet (with spinning helicopter rotors & aiming turrets),
 * floating glowing pickups, and weather particles.
 */
export class StageBuilder {
  private readonly scene: THREE.Scene;
  private readonly loader: AssetLoader;

  public readonly stageGroup = new THREE.Group();
  private readonly buildingsGroup = new THREE.Group();
  private readonly militaryGroup = new THREE.Group();
  private readonly pickupsGroup = new THREE.Group();
  private readonly lightsGroup = new THREE.Group();
  private readonly hazardsGroup = new THREE.Group();

  private currentStage: StageConfig | null = null;
  private currentPreset: StageLightingPreset | null = null;

  private skyMat: THREE.ShaderMaterial | null = null;
  private waterMat: THREE.ShaderMaterial | null = null;
  private groundMat: THREE.MeshStandardMaterial | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private searchlights: THREE.Mesh[] = [];
  private orbitalRing: THREE.Mesh | null = null;
  private hazardRings: THREE.Mesh[] = [];
  private weather: WeatherSystem | null = null;

  private readonly buildings = new Map<string, BuildingVisualRecord>();
  private readonly militaryUnits = new Map<string, MilitaryVisualRecord>();
  private readonly pickups = new Map<string, PickupVisualRecord>();

  private readonly disposableTextures: THREE.Texture[] = [];
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  private elapsedSec = 0;
  private lightningCooldown = 5.5;
  private lightningFlash = 0;

  constructor(scene: THREE.Scene, loader: AssetLoader) {
    this.scene = scene;
    this.loader = loader;

    this.stageGroup.name = 'StageRoot';
    this.buildingsGroup.name = 'StageBuildings';
    this.militaryGroup.name = 'StageMilitary';
    this.pickupsGroup.name = 'StagePickups';
    this.lightsGroup.name = 'StageLights';
    this.hazardsGroup.name = 'StageHazards';

    this.stageGroup.add(
      this.lightsGroup,
      this.buildingsGroup,
      this.militaryGroup,
      this.pickupsGroup,
      this.hazardsGroup,
    );
    this.scene.add(this.stageGroup);
  }

  public getCurrentStage(): StageConfig | null {
    return this.currentStage;
  }

  public getCurrentLightingPreset(): StageLightingPreset | null {
    return this.currentPreset;
  }

  public setShadowMapResolution(size: number): void {
    if (!this.sunLight) return;
    if (this.sunLight.shadow.mapSize.width !== size) {
      this.sunLight.shadow.mapSize.set(size, size);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      this.sunLight.shadow.needsUpdate = true;
    }
  }

  /**
   * Build a lightweight PMREM environment map matching the stage's sky/horizon/sun/rim
   * palette so metallic Titans (Aureus-07 Pedan gold, Aegis-Mech steel, Tridrako gold)
   * and glass curtain-wall skyscrapers gleam realistically.
   */
  public buildEnvironmentMap(
    renderer: THREE.WebGLRenderer,
    preset: StageLightingPreset,
  ): THREE.Texture {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(preset.skyHorizonHex);

    const skyGeo = new THREE.SphereGeometry(20, 16, 12);
    const skyShader = createSkyDomeShader(preset, preset.variant === 'space');
    const skyMesh = new THREE.Mesh(skyGeo, skyShader);
    envScene.add(skyMesh);

    // Bright studio-like sun & rim bounce cards for crisp metallic specular bands (non-blown-out)
    const sunCardGeo = new THREE.PlaneGeometry(14, 14);
    const sunCardMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(preset.sunColorHex).multiplyScalar(1.65),
      side: THREE.DoubleSide,
    });
    const sunCard = new THREE.Mesh(sunCardGeo, sunCardMat);
    sunCard.position
      .set(preset.sunDirection.x, preset.sunDirection.y, preset.sunDirection.z)
      .normalize()
      .multiplyScalar(14);
    sunCard.lookAt(0, 0, 0);
    envScene.add(sunCard);

    const rimCardGeo = new THREE.PlaneGeometry(16, 10);
    const rimCardMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(preset.rimColorHex).multiplyScalar(1.25),
      side: THREE.DoubleSide,
    });
    const rimCard = new THREE.Mesh(rimCardGeo, rimCardMat);
    rimCard.position
      .set(-preset.sunDirection.x, 0.35, -preset.sunDirection.z)
      .normalize()
      .multiplyScalar(14);
    rimCard.lookAt(0, 0, 0);
    envScene.add(rimCard);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    skyGeo.dispose();
    skyShader.dispose();
    sunCardGeo.dispose();
    sunCardMat.dispose();
    rimCardGeo.dispose();
    rimCardMat.dispose();

    return rt.texture;
  }

  /**
   * Clear any existing stage and asynchronously build the requested stage + lighting variant.
   */
  public async buildStage(
    stageConfig: StageConfig,
    useAltLighting?: boolean | LightingVariant,
    shadowSize = 2048,
  ): Promise<StageLightingPreset> {
    this.clearStage();

    const preset = resolveStageLighting(stageConfig, useAltLighting);
    this.currentStage = stageConfig;
    this.currentPreset = preset;
    this.elapsedSec = 0;

    // Preload all `.glb` assets in parallel so instantiation is instantaneous
    await this.loader.preloadStageAssets(stageConfig);

    // Scene background & exponential fog
    this.scene.background = new THREE.Color(preset.fogColorHex);
    this.scene.fog = new THREE.FogExp2(preset.fogColorHex, preset.fogDensity);

    // 1. Sky Dome + Night Searchlights / Xylar Orbital Ring
    this.buildSkyAndAtmosphere(stageConfig, preset);

    // 2. 3-Point + Hemisphere Stage Lighting with Crisp Shadow Frustum
    this.buildLighting(stageConfig, preset, shadowSize);

    // 3. Procedural Ground Terrain, Seawall Rim, Water Plane, Micro-Scale Streetlamps & Distant Skyline
    this.buildTerrainAndWater(stageConfig, preset);

    // 4. Destructible Buildings & Iconic Stage Landmark
    await this.buildBuildings(stageConfig);

    // 5. Hazard Zone Ground Telegraphs
    this.buildHazardRings(stageConfig);

    // 6. Ambient Stage Weather Particles
    this.buildWeather(stageConfig, preset);

    return preset;
  }

  private buildSkyAndAtmosphere(stage: StageConfig, preset: StageLightingPreset): void {
    const isSpace = stage.id === 'xylar_mothership' || preset.variant === 'space';
    const skyGeo = new THREE.SphereGeometry(235, 32, 20);
    this.skyMat = createSkyDomeShader(preset, isSpace);
    const skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    skyMesh.name = 'SkyDome';
    skyMesh.renderOrder = -10;
    this.stageGroup.add(skyMesh);
    this.disposableGeometries.push(skyGeo);
    this.disposableMaterials.push(this.skyMat);

    // Soft volumetric sweeping midnight searchlight beams on night city stages (London / Tokyo!)
    if (preset.variant === 'night' && !isSpace) {
      const coneGeo = new THREE.ConeGeometry(4.4, 58, 24, 1, true);
      coneGeo.translate(0, 29, 0);
      const coneColor = new THREE.Color(stage.id === 'thames_night' ? 0xffdf9a : 0x58c4ff);
      const coneMat = new THREE.ShaderMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        uniforms: {
          uColor: { value: coneColor },
          uOpacity: { value: 0.052 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormalView = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            float edgeSoft = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 2.2);
            float verticalFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
            float alpha = edgeSoft * verticalFade * uOpacity;
            gl_FragColor = vec4(uColor, alpha);
          }
        `,
      });
      this.disposableGeometries.push(coneGeo);
      this.disposableMaterials.push(coneMat);

      const r = stage.arenaRadiusUnits + 14;
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + 0.45;
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
        cone.rotation.z = 0.24 * (i % 2 === 0 ? 1 : -1);
        cone.userData = { baseAngle: ang, index: i };
        this.stageGroup.add(cone);
        this.searchlights.push(cone);
      }
    }

    // Xylar Orbital Mothership colossal tilted glowing space ring + perimeter force field
    if (isSpace) {
      const ringGeo = new THREE.TorusGeometry(92, 1.4, 12, 72);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xb642ff,
        transparent: true,
        opacity: 0.72,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(0, 28, -42);
      ring.rotation.set(Math.PI * 0.42, 0.18, 0);
      this.stageGroup.add(ring);
      this.orbitalRing = ring;

      // Perimeter glowing force-field barrier around circular flight deck
      const barrierGeo = new THREE.CylinderGeometry(
        stage.arenaRadiusUnits + 1.2,
        stage.arenaRadiusUnits + 1.2,
        4.2,
        48,
        1,
        true,
      );
      const barrierMat = new THREE.MeshBasicMaterial({
        color: 0x33d4ff,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const barrier = new THREE.Mesh(barrierGeo, barrierMat);
      barrier.position.y = 2.1;
      this.stageGroup.add(barrier);

      this.disposableGeometries.push(ringGeo, barrierGeo);
      this.disposableMaterials.push(ringMat, barrierMat);
    }
  }

  private buildLighting(
    stage: StageConfig,
    preset: StageLightingPreset,
    shadowSize: number,
  ): void {
    // Key Sun / Moon Light with crisp shadow frustum covering entire arena
    const sunDir = new THREE.Vector3(
      preset.sunDirection.x,
      Math.max(preset.sunDirection.y, 0.28),
      preset.sunDirection.z,
    ).normalize();

    const sun = new THREE.DirectionalLight(preset.sunColorHex, preset.sunIntensity);
    sun.position.copy(sunDir).multiplyScalar(68);
    sun.castShadow = true;
    const extent = stage.arenaRadiusUnits + 11;
    sun.shadow.camera.left = -extent;
    sun.shadow.camera.right = extent;
    sun.shadow.camera.top = extent;
    sun.shadow.camera.bottom = -extent;
    sun.shadow.camera.near = 6;
    sun.shadow.camera.far = 165;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.bias = -0.00055;
    sun.shadow.normalBias = 0.045;
    this.lightsGroup.add(sun);
    this.sunLight = sun;

    // Hemisphere Sky/Ground Fill
    const hemi = new THREE.HemisphereLight(
      preset.ambientSkyHex,
      preset.ambientGroundHex,
      preset.ambientIntensity,
    );
    this.lightsGroup.add(hemi);

    // Dramatic Kaiju Silhouette Rim / Backlight
    const rim = new THREE.DirectionalLight(preset.rimColorHex, 1.22);
    rim.position.set(-sunDir.x * 52, 24, -sunDir.z * 52);
    this.lightsGroup.add(rim);

    // Stage-specific accent bounce light (volcanic magma glow or alien plasma deck glow)
    if (stage.id === 'caldera_isle') {
      const magmaGlow = new THREE.PointLight(0xff4e1c, 3.2, 58, 1.4);
      magmaGlow.position.set(0, 3.5, -14);
      this.lightsGroup.add(magmaGlow);
    } else if (stage.id === 'xylar_mothership') {
      const alienGlow = new THREE.PointLight(0x28d8ff, 3.0, 68, 1.3);
      alienGlow.position.set(0, 6.0, 0);
      this.lightsGroup.add(alienGlow);
    }
  }

  private buildTerrainAndWater(stage: StageConfig, preset: StageLightingPreset): void {
    const { albedoMap, roughnessMap, emissiveMap } = createProceduralGroundTextures(stage, preset);
    this.disposableTextures.push(albedoMap, roughnessMap);
    if (emissiveMap) this.disposableTextures.push(emissiveMap);

    const isAlien = stage.id === 'xylar_mothership';
    const isVolcanic = stage.id === 'caldera_isle';
    const arenaR = stage.arenaRadiusUnits;
    const deckRadius = preset.waterEnabled || isAlien ? arenaR + 3.2 : 165;

    const groundGeo =
      preset.waterEnabled || isAlien
        ? new THREE.CylinderGeometry(deckRadius, deckRadius + 2.8, 2.2, 64)
        : new THREE.PlaneGeometry(320, 320);

    if (preset.waterEnabled || isAlien) {
      groundGeo.translate(0, -1.1, 0);
    } else {
      groundGeo.rotateX(-Math.PI / 2);
    }

    const groundMatParams: THREE.MeshStandardMaterialParameters = {
      map: albedoMap,
      roughnessMap,
      roughness: preset.variant === 'rain' ? 0.55 : isAlien ? 0.42 : 0.88,
      metalness: isAlien ? 0.72 : 0.06,
      emissive: emissiveMap ? new THREE.Color(0xffffff) : new THREE.Color(0x000000),
      emissiveIntensity: isVolcanic ? 1.45 : isAlien ? 1.25 : 0.0,
    };
    if (emissiveMap) {
      groundMatParams.emissiveMap = emissiveMap;
    }
    const groundMat = new THREE.MeshStandardMaterial(groundMatParams);
    this.groundMat = groundMat;

    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.name = 'ArenaGround';
    groundMesh.receiveShadow = true;
    this.stageGroup.add(groundMesh);
    this.disposableGeometries.push(groundGeo);
    this.disposableMaterials.push(groundMat);

    // Concrete seawall curb / metallic deck rim ring marking playable arena perimeter
    const rimGeo = new THREE.TorusGeometry(arenaR + 1.4, 0.55, 8, 64);
    rimGeo.rotateX(Math.PI / 2);
    const rimMat = new THREE.MeshStandardMaterial({
      color: isAlien ? 0x3b4466 : isVolcanic ? 0x2c201e : 0x5c636e,
      roughness: isAlien ? 0.35 : 0.82,
      metalness: isAlien ? 0.8 : 0.1,
      emissive: isAlien ? new THREE.Color(0x28d4ff) : new THREE.Color(0x000000),
      emissiveIntensity: isAlien ? 1.1 : 0.0,
    });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.y = 0.12;
    rimMesh.receiveShadow = true;
    this.stageGroup.add(rimMesh);
    this.disposableGeometries.push(rimGeo);
    this.disposableMaterials.push(rimMat);

    // Coastal / Harbor / River Animated Stylized Water Plane
    if (preset.waterEnabled) {
      const waterGeo = new THREE.PlaneGeometry(420, 420, 48, 48);
      waterGeo.rotateX(-Math.PI / 2);
      this.waterMat = createWaterShader(preset, deckRadius);
      const waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
      waterMesh.name = 'StylizedWater';
      waterMesh.position.y = -0.45;
      this.stageGroup.add(waterMesh);
      this.disposableGeometries.push(waterGeo);
      this.disposableMaterials.push(this.waterMat);
    }

    // Osaka Castle shallow moat ring around historic keep
    if (stage.hazard.type === 'shallow_moat' && stage.hazard.positions.length > 0) {
      const hp = stage.hazard.positions[0];
      const moatGeo = new THREE.RingGeometry(
        stage.hazard.radiusUnits * 0.45,
        stage.hazard.radiusUnits,
        36,
      );
      moatGeo.rotateX(-Math.PI / 2);
      const moatMat = new THREE.MeshStandardMaterial({
        color: preset.waterColorHex,
        roughness: 0.14,
        metalness: 0.35,
        transparent: true,
        opacity: 0.82,
      });
      const moat = new THREE.Mesh(moatGeo, moatMat);
      moat.position.set(hp.x, 0.03, hp.z);
      this.stageGroup.add(moat);
      this.disposableGeometries.push(moatGeo);
      this.disposableMaterials.push(moatMat);
    }

    // GPU-Instanced micro-scale streetlamps (gives instant 55m kaiju height cue!)
    if (!isVolcanic && !isAlien) {
      this.buildInstancedCityProps(stage, preset);
    }

    // Distant horizon silhouette skyline / volcanic sea stacks outside the harbor
    if (!isAlien) {
      this.buildDistantHorizonRing(stage, preset, isVolcanic);
    }
  }

  private buildInstancedCityProps(stage: StageConfig, preset: StageLightingPreset): void {
    const count = 28;
    const poleGeo = new THREE.CylinderGeometry(0.045, 0.06, 0.85, 6);
    poleGeo.translate(0, 0.425, 0);
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      roughness: 0.5,
      metalness: 0.7,
    });

    const bulbGeo = new THREE.SphereGeometry(0.11, 8, 6);
    const isNightOrRain = preset.variant === 'night' || preset.variant === 'rain' || preset.variant === 'sunset';
    const bulbColor = stage.id === 'thames_night' ? 0xffc864 : 0xffe4a8;
    const bulbMat = new THREE.MeshStandardMaterial({
      color: bulbColor,
      emissive: new THREE.Color(bulbColor),
      emissiveIntensity: isNightOrRain ? 1.55 : 0.45,
      roughness: 0.2,
    });

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, count);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, count);
    const dummy = new THREE.Object3D();

    const r = stage.arenaRadiusUnits - 1.2;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, 0.88, z);
      dummy.updateMatrix();
      bulbs.setMatrixAt(i, dummy.matrix);
    }

    poles.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    this.stageGroup.add(poles, bulbs);
    this.disposableGeometries.push(poleGeo, bulbGeo);
    this.disposableMaterials.push(poleMat, bulbMat);
  }

  private buildDistantHorizonRing(
    stage: StageConfig,
    preset: StageLightingPreset,
    isVolcanic: boolean,
  ): void {
    const count = 48;
    const geo = isVolcanic
      ? new THREE.ConeGeometry(1, 1, 6)
      : new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);

    const mat = new THREE.MeshStandardMaterial({
      color: isVolcanic ? 0x1c1414 : 0x182030,
      roughness: 0.85,
      metalness: 0.15,
      emissive:
        !isVolcanic && (preset.variant === 'night' || preset.variant === 'sunset' || preset.variant === 'rain')
          ? new THREE.Color(stage.id === 'thames_night' ? 0x3b2c14 : 0x152842)
          : new THREE.Color(0x000000),
      emissiveIntensity: 0.65,
    });

    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const baseR = stage.arenaRadiusUnits + 46;

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + ((i % 3) * 0.025);
      const dist = baseR + ((i * 19) % 34);
      const width = isVolcanic ? 9 + ((i * 7) % 14) : 4.5 + ((i * 5) % 8);
      const height = isVolcanic ? 12 + ((i * 13) % 24) : 9 + ((i * 17) % 28);
      dummy.position.set(Math.cos(ang) * dist, -0.6, Math.sin(ang) * dist);
      dummy.rotation.set(0, ang + (i % 5) * 0.4, 0);
      dummy.scale.set(width, height, width * (0.75 + (i % 3) * 0.15));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
    this.stageGroup.add(mesh);
    this.disposableGeometries.push(geo);
    this.disposableMaterials.push(mat);
  }

  private async buildBuildings(stage: StageConfig): Promise<void> {
    const tasks = stage.buildings.map(async (placement) => {
      const isSingleModel = placement.modelBasePath.trim().endsWith('.glb');
      const hint = {
        archetype: placement.archetype,
        height: placement.heightUnits,
        radius: placement.footprintRadiusUnits,
      };

      const intactUrl = resolveBuildingModelPath(placement.modelBasePath, 'intact');
      const damagedUrl = resolveBuildingModelPath(placement.modelBasePath, 'damaged');
      const rubbleUrl = resolveBuildingModelPath(placement.modelBasePath, 'rubble');

      const [intactInst, damagedInst, rubbleInst] = await Promise.all([
        this.loader.instantiateEnv(intactUrl, { cloneMaterials: false, fallbackHint: hint }),
        isSingleModel
          ? this.loader.instantiateEnv(intactUrl, { cloneMaterials: true, fallbackHint: hint })
          : this.loader.instantiateEnv(damagedUrl, { cloneMaterials: false, fallbackHint: hint }),
        this.loader.instantiateEnv(rubbleUrl, {
          cloneMaterials: false,
          fallbackHint: { ...hint, height: Math.max(0.8, placement.heightUnits * 0.16) },
        }),
      ]);

      // Apply charred scorch darkening + structural lean on single-model landmarks/props when damaged
      if (isSingleModel) {
        damagedInst.root.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const m of mats) {
            if (m instanceof THREE.MeshStandardMaterial) {
              m.color.multiplyScalar(0.55);
              m.roughness = Math.min(1, m.roughness + 0.2);
              if (m.emissiveIntensity > 0) {
                m.emissiveIntensity *= 0.45;
              }
            }
          }
        });
        damagedInst.root.rotation.set(0.09, 0, -0.07);
      }

      // Scale generic rubble neatly to single-model landmark/prop footprint
      if (isSingleModel) {
        const rubbleScale = Math.max(0.55, placement.footprintRadiusUnits / 2.6);
        rubbleInst.root.scale.set(rubbleScale, rubbleScale * 0.72, rubbleScale);
      }

      const group = new THREE.Group();
      group.name = `Building_${placement.id}`;
      group.position.set(placement.x, 0, placement.z);
      group.rotation.set(0, placement.rotationY, 0);
      group.scale.setScalar(placement.scale);

      intactInst.root.visible = true;
      damagedInst.root.visible = false;
      rubbleInst.root.visible = false;
      group.add(intactInst.root, damagedInst.root, rubbleInst.root);
      this.buildingsGroup.add(group);

      // Deterministic unique collapse tilt direction per building
      let hash = 0;
      for (let i = 0; i < placement.id.length; i++) {
        hash = (hash * 31 + placement.id.charCodeAt(i)) | 0;
      }
      const tiltDir = ((hash & 0xff) / 255) * Math.PI * 2;

      this.buildings.set(placement.id, {
        placement,
        group,
        intactRoot: intactInst.root,
        damagedRoot: damagedInst.root,
        rubbleRoot: rubbleInst.root,
        isSingleModel,
        state: 'intact',
        collapseProgress: 0,
        tiltAngleX: Math.cos(tiltDir) * 0.34,
        tiltAngleZ: Math.sin(tiltDir) * 0.34,
        carriedBy: null,
        thrownActive: false,
        basePosition: new THREE.Vector3(placement.x, 0, placement.z),
        baseRotationY: placement.rotationY,
        baseScale: placement.scale,
      });
    });

    await Promise.all(tasks);
  }

  private buildHazardRings(stage: StageConfig): void {
    if (stage.hazard.type === 'none' || stage.hazard.type === 'shallow_moat') return;

    const colorHex =
      stage.hazard.type === 'magma_vent'
        ? 0xff4818
        : stage.hazard.type === 'lightning_storm'
          ? 0x48dcff
          : 0xd040ff;

    for (const pos of stage.hazard.positions) {
      const geo = new THREE.RingGeometry(
        stage.hazard.radiusUnits * 0.78,
        stage.hazard.radiusUnits,
        36,
      );
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(pos.x, 0.08, pos.z);
      this.hazardsGroup.add(mesh);
      this.hazardRings.push(mesh);
      this.disposableGeometries.push(geo);
      this.disposableMaterials.push(mat);
    }
  }

  private buildWeather(stage: StageConfig, preset: StageLightingPreset): void {
    const type = preset.weatherParticles;
    if (type === 'none') return;

    const count =
      type === 'rain'
        ? 520
        : type === 'ash'
          ? 240
          : type === 'stars'
            ? 320
            : type === 'fog_wisps'
              ? 120
              : 180;

    const boundsRadius = stage.arenaRadiusUnits + 18;
    const heightSpan = type === 'stars' ? 58 : 34;

    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * boundsRadius;
      positions[i3] = Math.cos(a) * r;
      positions[i3 + 1] = Math.random() * heightSpan + 0.5;
      positions[i3 + 2] = Math.sin(a) * r;

      if (type === 'rain') {
        velocities[i3] = -2.2;
        velocities[i3 + 1] = -28.0 - Math.random() * 8.0;
        velocities[i3 + 2] = -1.4;
      } else if (type === 'ash') {
        velocities[i3] = (Math.random() - 0.5) * 2.2;
        velocities[i3 + 1] = 1.2 + Math.random() * 2.0;
        velocities[i3 + 2] = (Math.random() - 0.5) * 2.2;
      } else if (type === 'fog_wisps') {
        velocities[i3] = 1.1 + Math.random() * 0.9;
        velocities[i3 + 1] = 0.0;
        velocities[i3 + 2] = (Math.random() - 0.5) * 0.6;
      } else if (type === 'stars') {
        velocities[i3] = 0;
        velocities[i3 + 1] = 0.25 + Math.random() * 0.4;
        velocities[i3 + 2] = 0;
      } else {
        velocities[i3] = (Math.random() - 0.5) * 3.0;
        velocities[i3 + 1] = 2.0 + Math.random() * 3.0;
        velocities[i3 + 2] = (Math.random() - 0.5) * 3.0;
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const tex = createSoftParticleTexture();
    this.disposableTextures.push(tex);

    const colorHex =
      type === 'rain'
        ? 0xa8d4f5
        : type === 'ash'
          ? 0xff7b36
          : type === 'fog_wisps'
            ? 0xdce6ee
            : type === 'stars'
              ? 0xc4e8ff
              : 0x48e8ff;

    const mat = new THREE.PointsMaterial({
      color: colorHex,
      map: tex,
      size: type === 'fog_wisps' ? 5.2 : type === 'rain' ? 0.42 : type === 'ash' ? 0.52 : 0.48,
      transparent: true,
      opacity: type === 'fog_wisps' ? 0.14 : type === 'rain' ? 0.58 : 0.82,
      blending: type === 'fog_wisps' ? THREE.NormalBlending : THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    const points = new THREE.Points(geom, mat);
    points.name = `Weather_${type}`;
    this.stageGroup.add(points);

    this.disposableGeometries.push(geom);
    this.disposableMaterials.push(mat);

    this.weather = {
      type,
      points,
      positions,
      velocities,
      count,
      boundsRadius,
      heightSpan,
    };
  }

  /**
   * Switch a destructible building or stage landmark cleanly between
   * `'intact' | 'damaged' | 'collapsing' | 'rubble'` with tilt/sink collapse animation.
   */
  public setBuildingState(
    id: string,
    state: BuildingDamageState,
    collapseProgress?: number,
  ): void {
    const rec = this.buildings.get(id);
    if (!rec) return;

    rec.state = state;
    if (collapseProgress !== undefined) {
      rec.collapseProgress = THREE.MathUtils.clamp(collapseProgress, 0, 1);
    } else if (state === 'collapsing') {
      rec.collapseProgress = Math.max(rec.collapseProgress, 0.01);
    } else if (state === 'rubble') {
      rec.collapseProgress = 1;
    } else {
      rec.collapseProgress = 0;
    }

    const showIntact = state === 'intact';
    const showDamaged = state === 'damaged' || state === 'collapsing';
    const showRubble = state === 'rubble';

    rec.intactRoot.visible = showIntact;
    rec.damagedRoot.visible = showDamaged;
    rec.rubbleRoot.visible = showRubble;

    if (!rec.carriedBy && !rec.thrownActive) {
      if (state === 'collapsing') {
        const p = rec.collapseProgress;
        const sinkY = -p * Math.min(rec.placement.heightUnits * 0.72, 6.5);
        const shakeX = Math.sin(p * 42) * 0.18 * (1 - p);
        const shakeZ = Math.cos(p * 37) * 0.18 * (1 - p);
        rec.group.position.set(
          rec.basePosition.x + shakeX,
          sinkY,
          rec.basePosition.z + shakeZ,
        );
        rec.group.rotation.set(
          rec.tiltAngleX * p,
          rec.baseRotationY,
          rec.tiltAngleZ * p,
        );
      } else {
        rec.group.position.copy(rec.basePosition);
        rec.group.rotation.set(0, rec.baseRotationY, 0);
      }
      rec.group.visible = true;
    }
  }

  /**
   * Attach or detach a throwable building/prop to a Titan's `Socket_GrabAnchor`.
   */
  public attachThrowableToTitan(
    propId: string,
    rig: TitanRigController | null,
    slot: FighterSlot = 'player',
  ): void {
    const rec = this.buildings.get(propId);
    if (!rec) return;

    if (rig) {
      rec.carriedBy = slot;
      rec.thrownActive = false;
      rec.group.visible = true;
      // Show damaged or intact mesh (never flat rubble) while hoisted overhead
      if (rec.state === 'rubble') {
        rec.intactRoot.visible = false;
        rec.damagedRoot.visible = true;
        rec.rubbleRoot.visible = false;
      }
      rig.attachCarriedObject(rec.group, 0.15);
    } else {
      rec.carriedBy = null;
    }
  }

  /**
   * Directly update a thrown building/prop world position & spin orientation.
   */
  public updateThrowableTransform(
    propId: string,
    pos: Vec3,
    rotationEuler?: Vec3,
    visible = true,
  ): void {
    const rec = this.buildings.get(propId);
    if (!rec) return;

    rec.thrownActive = visible;
    rec.carriedBy = null;
    rec.group.visible = visible;
    rec.group.position.set(pos.x, pos.y, pos.z);
    if (rotationEuler) {
      rec.group.rotation.set(rotationEuler.x, rotationEuler.y, rotationEuler.z);
    }
  }

  public getBuildingWorldPosition(id: string, out = new THREE.Vector3()): THREE.Vector3 | null {
    const rec = this.buildings.get(id);
    if (!rec) return null;
    return out.copy(rec.group.position);
  }

  public getBuildingIds(): string[] {
    return Array.from(this.buildings.keys());
  }

  /**
   * Synchronize all stage buildings (damage states, collapses, carried overhead props,
   * and thrown ballistic trajectories) from `BuildingInstance[]`.
   */
  public syncBuildings(
    instances: readonly BuildingInstance[],
    rigs: Map<FighterSlot, TitanRigController>,
    dt: number,
  ): void {
    for (const b of instances) {
      const rec = this.buildings.get(b.id);
      if (!rec) continue;

      if (b.carriedBy) {
        const carrier = rigs.get(b.carriedBy);
        if (carrier && rec.carriedBy !== b.carriedBy) {
          // Detach from any previous carrier
          if (rec.carriedBy) {
            rigs.get(rec.carriedBy)?.detachCarriedObject();
          }
          rec.carriedBy = b.carriedBy;
          rec.thrownActive = false;
          carrier.attachCarriedObject(rec.group, 0.15);
        }
        rec.group.visible = true;
        continue;
      }

      if (rec.carriedBy) {
        rigs.get(rec.carriedBy)?.detachCarriedObject();
        rec.carriedBy = null;
      }

      if (b.thrown && b.thrown.active) {
        rec.thrownActive = true;
        rec.group.visible = true;
        rec.intactRoot.visible = b.state === 'intact';
        rec.damagedRoot.visible = b.state !== 'intact';
        rec.rubbleRoot.visible = false;
        rec.group.position.set(b.thrown.position.x, b.thrown.position.y, b.thrown.position.z);
        rec.group.rotation.x += b.thrown.spin.x * dt;
        rec.group.rotation.y += b.thrown.spin.y * dt;
        rec.group.rotation.z += b.thrown.spin.z * dt;
        continue;
      }

      if (rec.thrownActive) {
        rec.thrownActive = false;
      }

      this.setBuildingState(b.id, b.state, b.collapseProgress);
    }
  }

  /**
   * Synchronize live military units (`mil_tank.glb`, `mil_heli.glb`, `mil_maser.glb`),
   * spinning helicopter rotors and swiveling turrets toward their target Titans.
   */
  public syncMilitaryUnits(
    units: readonly MilitaryUnit[],
    dt: number,
    targetPositions?: Map<FighterSlot, Vec3>,
  ): void {
    const activeIds = new Set<string>();

    for (const unit of units) {
      if (!unit.alive) continue;
      activeIds.add(unit.id);

      let rec = this.militaryUnits.get(unit.id);
      if (!rec) {
        const root = new THREE.Group();
        root.name = `Military_${unit.id}`;
        this.militaryGroup.add(root);

        rec = {
          id: unit.id,
          type: unit.type,
          root,
          modelRoot: new THREE.Group(),
          mainRotor: null,
          tailRotor: null,
          turret: null,
          loading: true,
        };
        this.militaryUnits.set(unit.id, rec);

        const modelPath = unit.modelPath
          ? normalizeAssetUrl(unit.modelPath)
          : normalizeAssetUrl(MILITARY_MODEL_MAP[unit.type]);
        const capturedRec = rec;
        const unitType = unit.type;

        void this.loader
          .instantiateEnv(modelPath, {
            cloneMaterials: unitType === 'cryo_tank' || unitType === 'xylar_drone',
            fallbackHint: { archetype: 'military', height: 0.5, radius: 0.5 },
          })
          .then((inst) => {
            if (!this.militaryUnits.has(capturedRec.id)) return;
            capturedRec.modelRoot = inst.root;
            capturedRec.loading = false;

            // Optional variant tinting (Cryo Tank icy blue, Xylar Drone alien violet)
            if (unitType === 'cryo_tank' || unitType === 'xylar_drone') {
              const tint = unitType === 'cryo_tank' ? 0x62d8ff : 0xb848ff;
              inst.root.traverse((n) => {
                if (n instanceof THREE.Mesh) {
                  const mats = Array.isArray(n.material) ? n.material : [n.material];
                  for (const m of mats) {
                    if (m instanceof THREE.MeshStandardMaterial) {
                      m.color.lerp(new THREE.Color(tint), 0.35);
                    }
                  }
                }
              });
            }

            // Locate articulated rotor / turret child nodes exported by build_city_assets.py
            inst.root.traverse((n) => {
              if (n.name === 'Heli_MainRotor') capturedRec.mainRotor = n;
              else if (n.name === 'Heli_TailRotor') capturedRec.tailRotor = n;
              else if (n.name === 'Tank_Turret' || n.name === 'Maser_DishTurret') {
                capturedRec.turret = n;
              }
            });

            capturedRec.root.add(inst.root);
          });
      }

      const hoverBob =
        unit.type === 'valkyrie_heli' || unit.type === 'xylar_drone'
          ? Math.sin(this.elapsedSec * 4.2 + unit.position.x) * 0.14
          : 0;
      rec.root.position.set(
        unit.position.x,
        Math.max(unit.position.y, unit.altitudeUnits) + hoverBob,
        unit.position.z,
      );
      rec.root.rotation.set(0, unit.yaw, 0);

      // Spin helicopter rotors smoothly at 60 FPS
      if (rec.mainRotor) {
        rec.mainRotor.rotation.y += 28.0 * dt;
      }
      if (rec.tailRotor) {
        rec.tailRotor.rotation.x += 36.0 * dt;
      }

      // Aim tank turret / maser dish smoothly at targeted Titan
      if (rec.turret && targetPositions) {
        const target = targetPositions.get(unit.targetSlot);
        if (target) {
          const worldAngle = Math.atan2(target.x - unit.position.x, target.z - unit.position.z);
          const localAngle = worldAngle - unit.yaw;
          rec.turret.rotation.y = localAngle;
        }
      }
    }

    // Remove dead or despawned units
    for (const [id, rec] of this.militaryUnits.entries()) {
      if (!activeIds.has(id)) {
        this.militaryGroup.remove(rec.root);
        this.militaryUnits.delete(id);
      }
    }
  }

  /**
   * Synchronize floating glowing power-up pickups (`pickup_health`, `pickup_energy`, `pickup_rage`).
   */
  public syncPickups(items: readonly PickupItem[]): void {
    const activeIds = new Set<string>();

    for (const item of items) {
      if (item.collected) continue;
      activeIds.add(item.id);

      let rec = this.pickups.get(item.id);
      if (!rec) {
        const cfg = PICKUP_MODEL_MAP[item.type];
        const root = new THREE.Group();
        root.name = `Pickup_${item.id}`;
        const modelWrap = new THREE.Group();
        root.add(modelWrap);

        // Glowing ground beacon ring so players spot pickups across a dense city
        const ringGeo = new THREE.RingGeometry(0.65, 0.98, 24);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: cfg.color,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const beaconRing = new THREE.Mesh(ringGeo, ringMat);
        beaconRing.position.y = 0.08;
        root.add(beaconRing);
        this.disposableGeometries.push(ringGeo);
        this.disposableMaterials.push(ringMat);

        this.pickupsGroup.add(root);

        rec = {
          id: item.id,
          type: item.type,
          root,
          modelWrap,
          beaconRing,
          loading: true,
        };
        this.pickups.set(item.id, rec);

        const modelUrl = item.modelPath
          ? normalizeAssetUrl(item.modelPath)
          : normalizeAssetUrl(cfg.path);
        const capturedRec = rec;

        void this.loader
          .instantiateEnv(modelUrl, {
            cloneMaterials: false,
            fallbackHint: { archetype: 'pickup' },
          })
          .then((inst) => {
            if (!this.pickups.has(capturedRec.id)) return;
            capturedRec.loading = false;
            capturedRec.modelWrap.add(inst.root);
          });
      }

      rec.root.position.set(item.position.x, item.position.y, item.position.z);
      const phase = this.elapsedSec * 2.8 + item.position.x * 0.5;
      rec.modelWrap.position.y = 0.95 + Math.sin(phase) * 0.32;
      rec.modelWrap.rotation.y = this.elapsedSec * 1.9;
      const ringPulse = 0.88 + 0.18 * Math.sin(phase * 1.5);
      rec.beaconRing.scale.setScalar(ringPulse);
    }

    // Remove collected pickups
    for (const [id, rec] of this.pickups.entries()) {
      if (!activeIds.has(id)) {
        this.pickupsGroup.remove(rec.root);
        this.pickups.delete(id);
      }
    }
  }

  /**
   * Pulse a hazard zone telegraph ring (`0..1` intensity) before eruption / strike.
   */
  public setHazardTelegraph(index: number, intensity: number): void {
    const ring = this.hazardRings[index];
    if (!ring) return;
    const mat = ring.material as THREE.MeshBasicMaterial;
    const clamped = THREE.MathUtils.clamp(intensity, 0, 1);
    mat.opacity = 0.18 + clamped * 0.72;
    ring.scale.setScalar(1.0 + clamped * 0.12 * Math.sin(this.elapsedSec * 18));
  }

  /**
   * Advance sky clouds, water waves, volcanic lava pulse, midnight searchlights,
   * orbital ring, helicopter rotors, pickup hover, and weather particles.
   */
  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.elapsedSec += safeDt;

    if (this.skyMat) {
      this.skyMat.uniforms.uTime.value = this.elapsedSec;
      // Subtle atmospheric storm sheet-lightning on rain stages
      if (this.currentPreset?.variant === 'rain') {
        this.lightningCooldown -= safeDt;
        if (this.lightningCooldown <= 0) {
          this.lightningFlash = 1.0;
          this.lightningCooldown = 6.5 + Math.random() * 8.0;
        }
        if (this.lightningFlash > 0) {
          this.lightningFlash = Math.max(0, this.lightningFlash - safeDt * 4.5);
        }
        this.skyMat.uniforms.uLightningFlash.value = this.lightningFlash;
      }
    }

    if (this.waterMat) {
      this.waterMat.uniforms.uTime.value = this.elapsedSec;
    }

    // Subtle pulsing magma veins / alien deck circuits
    if (this.groundMat && this.groundMat.emissiveMap) {
      const base = this.currentStage?.id === 'caldera_isle' ? 1.35 : 1.15;
      this.groundMat.emissiveIntensity = base + 0.2 * Math.sin(this.elapsedSec * 2.2);
    }

    // Sweeping London / Tokyo midnight searchlights
    for (const cone of this.searchlights) {
      const idx = (cone.userData.index as number) ?? 0;
      const swing = Math.sin(this.elapsedSec * 0.55 + idx * 1.7) * 0.32;
      cone.rotation.z = swing;
      cone.rotation.x = Math.cos(this.elapsedSec * 0.42 + idx * 1.1) * 0.22;
    }

    if (this.orbitalRing) {
      this.orbitalRing.rotation.z += safeDt * 0.06;
    }

    // Idle ambient pulse on hazard rings
    for (let i = 0; i < this.hazardRings.length; i++) {
      const ring = this.hazardRings[i];
      ring.rotation.z += safeDt * 0.25;
    }

    // Advance GPU weather particles (zero allocations)
    if (this.weather) {
      const { positions, velocities, count, boundsRadius, heightSpan, type } = this.weather;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        positions[i3] += velocities[i3] * safeDt;
        positions[i3 + 1] += velocities[i3 + 1] * safeDt;
        positions[i3 + 2] += velocities[i3 + 2] * safeDt;

        if (type === 'rain' && positions[i3 + 1] < 0) {
          positions[i3 + 1] += heightSpan;
          positions[i3] = (Math.random() - 0.5) * boundsRadius * 2;
          positions[i3 + 2] = (Math.random() - 0.5) * boundsRadius * 2;
        } else if (positions[i3 + 1] > heightSpan) {
          positions[i3 + 1] = 0.4;
        } else if (Math.abs(positions[i3]) > boundsRadius) {
          positions[i3] = -Math.sign(positions[i3]) * boundsRadius * 0.95;
        } else if (Math.abs(positions[i3 + 2]) > boundsRadius) {
          positions[i3 + 2] = -Math.sign(positions[i3 + 2]) * boundsRadius * 0.95;
        }
      }
      const posAttr = this.weather.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      posAttr.needsUpdate = true;
    }

    // Advance helicopter rotors & pickups even when not receiving fresh snapshot ticks (e.g. Title / Showcase)
    for (const rec of this.militaryUnits.values()) {
      if (rec.mainRotor) rec.mainRotor.rotation.y += 28.0 * safeDt;
      if (rec.tailRotor) rec.tailRotor.rotation.x += 36.0 * safeDt;
    }
    for (const rec of this.pickups.values()) {
      const phase = this.elapsedSec * 2.8 + rec.root.position.x * 0.5;
      rec.modelWrap.position.y = 0.95 + Math.sin(phase) * 0.32;
      rec.modelWrap.rotation.y = this.elapsedSec * 1.9;
    }
  }

  public clearStage(): void {
    this.buildings.clear();
    this.militaryUnits.clear();
    this.pickups.clear();
    this.searchlights = [];
    this.hazardRings = [];
    this.orbitalRing = null;
    this.skyMat = null;
    this.waterMat = null;
    this.groundMat = null;
    this.sunLight = null;
    this.weather = null;

    // Remove dynamically added direct children of stageGroup except sub-groups
    for (const child of [...this.stageGroup.children]) {
      if (
        child !== this.lightsGroup &&
        child !== this.buildingsGroup &&
        child !== this.militaryGroup &&
        child !== this.pickupsGroup &&
        child !== this.hazardsGroup
      ) {
        this.stageGroup.remove(child);
      }
    }

    this.lightsGroup.clear();
    this.buildingsGroup.clear();
    this.militaryGroup.clear();
    this.pickupsGroup.clear();
    this.hazardsGroup.clear();

    for (const tex of this.disposableTextures) tex.dispose();
    for (const geo of this.disposableGeometries) geo.dispose();
    for (const mat of this.disposableMaterials) mat.dispose();
    this.disposableTextures.length = 0;
    this.disposableGeometries.length = 0;
    this.disposableMaterials.length = 0;

    this.currentStage = null;
    this.currentPreset = null;
  }

  public dispose(): void {
    this.clearStage();
    this.scene.remove(this.stageGroup);
  }
}
