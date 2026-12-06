import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  CANONICAL_SOCKETS,
  type BuildingArchetype,
  type BuildingDamageState,
  type StageConfig,
  type TitanId,
} from '../types/game';

export interface TitanAssetInstance {
  id: TitanId;
  root: THREE.Object3D;
  animations: THREE.AnimationClip[];
  sockets: Map<string, THREE.Object3D>;
  kjUnits: Map<string, THREE.Object3D>;
  bones: Map<string, THREE.Object3D>;
  isFallback: boolean;
  triangleCount: number;
  clipCount: number;
}

export interface EnvAssetInstance {
  path: string;
  root: THREE.Object3D;
  isFallback: boolean;
  triangleCount: number;
}

export interface EnvFallbackHint {
  archetype?: BuildingArchetype | 'military' | 'pickup' | 'landmark';
  height?: number;
  radius?: number;
  colorHex?: string;
}

interface CachedGltfRecord {
  url: string;
  gltf: GLTF;
  triangleCount: number;
  clipCount: number;
  socketNames: string[];
}

const MILITARY_MODEL_PATHS = [
  'assets/models/env/mil_tank.glb',
  'assets/models/env/mil_heli.glb',
  'assets/models/env/mil_maser.glb',
] as const;

const PICKUP_MODEL_PATHS = [
  'assets/models/env/pickup_energy.glb',
  'assets/models/env/pickup_health.glb',
  'assets/models/env/pickup_rage.glb',
] as const;

const FALLBACK_RUBBLE_MODEL = 'assets/models/env/bldg_industrial_rubble.glb';

/**
 * Normalize asset paths so they resolve cleanly under both Vite dev (`base: './'`)
 * and Android Capacitor WebView (`https://localhost/`).
 */
export function normalizeAssetUrl(rawPath: string): string {
  const cleaned = rawPath.trim().replace(/\\/g, '/');
  if (cleaned.startsWith('http://') || cleaned.startsWith('https://') || cleaned.startsWith('data:')) {
    return cleaned;
  }
  if (cleaned.startsWith('./')) {
    return cleaned;
  }
  if (cleaned.startsWith('/')) {
    return `.${cleaned}`;
  }
  return `./${cleaned}`;
}

/**
 * Resolve building model URL for a given damage state.
 * Modular city buildings omit the suffix (`assets/models/env/bldg_skyscraper`),
 * while landmarks & throwable props provide a direct `.glb` path.
 */
export function resolveBuildingModelPath(
  modelBasePath: string,
  state: BuildingDamageState,
): string {
  const normalized = modelBasePath.trim().replace(/\\/g, '/');
  const effectiveState = state === 'collapsing' ? 'damaged' : state;

  if (normalized.endsWith('.glb')) {
    if (effectiveState === 'rubble') {
      return normalizeAssetUrl(FALLBACK_RUBBLE_MODEL);
    }
    return normalizeAssetUrl(normalized);
  }
  return normalizeAssetUrl(`${normalized}_${effectiveState}.glb`);
}

function countSceneTriangles(object: THREE.Object3D): number {
  let triangles = 0;
  object.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const geom = node.geometry as THREE.BufferGeometry | undefined;
    if (!geom) return;
    if (geom.index) {
      triangles += Math.floor(geom.index.count / 3);
    } else {
      const pos = geom.getAttribute('position');
      if (pos) {
        triangles += Math.floor(pos.count / 3);
      }
    }
  });
  return triangles;
}

function configureMaterialForEngine(mat: THREE.Material): void {
  mat.toneMapped = true;
  if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
    // Give metallic armors & glass crisp reflections when a PMREM envMap is active (without washing out gold/steel)
    const isMetal = mat.metalness >= 0.55 || mat.metalnessMap !== null;
    mat.envMapIntensity = isMetal ? 0.95 : 0.65;
    if (mat.emissiveMap && mat.emissiveIntensity <= 0) {
      mat.emissiveIntensity = 1.05;
    } else if (mat.emissiveIntensity > 1.45) {
      mat.emissiveIntensity = 1.45;
    }
    mat.needsUpdate = true;
  }
}

function prepareInstanceMeshes(
  root: THREE.Object3D,
  options: { cloneMaterials: boolean; disableFrustumCulling: boolean },
): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.castShadow = true;
    node.receiveShadow = true;
    if (options.disableFrustumCulling || node instanceof THREE.SkinnedMesh) {
      node.frustumCulled = false;
    }

    if (Array.isArray(node.material)) {
      node.material = node.material.map((m) => {
        const target = options.cloneMaterials ? m.clone() : m;
        configureMaterialForEngine(target);
        return target;
      });
    } else if (node.material) {
      const target = options.cloneMaterials ? node.material.clone() : node.material;
      configureMaterialForEngine(target);
      node.material = target;
    }
  });
}

function indexTitanHierarchy(root: THREE.Object3D): {
  sockets: Map<string, THREE.Object3D>;
  kjUnits: Map<string, THREE.Object3D>;
  bones: Map<string, THREE.Object3D>;
} {
  const sockets = new Map<string, THREE.Object3D>();
  const kjUnits = new Map<string, THREE.Object3D>();
  const bones = new Map<string, THREE.Object3D>();

  root.traverse((node) => {
    const name = node.name;
    if (!name) return;

    if (name.startsWith('Socket_')) {
      sockets.set(name, node);
    }

    if (name.startsWith('KJ_Unit')) {
      kjUnits.set(name, node);
    }

    if (
      node instanceof THREE.Bone ||
      name === 'Root' ||
      name === 'Hips' ||
      name.startsWith('Spine_') ||
      name === 'Chest' ||
      name.startsWith('Neck_') ||
      name.startsWith('Head') ||
      name.startsWith('Jaw') ||
      name.startsWith('UpperArm_') ||
      name.startsWith('Forearm_') ||
      name.startsWith('Hand_') ||
      name.startsWith('Thigh_') ||
      name.startsWith('Shin_') ||
      name.startsWith('Foot_') ||
      name.startsWith('Tail_') ||
      name.startsWith('Wing_') ||
      name.startsWith('KJ_Unit')
    ) {
      bones.set(name, node);
    }
  });

  // Alias both Socket_FootL / Socket_Foot_L spellings for zero-mismatch lookups
  if (!sockets.has('Socket_FootL') && sockets.has('Socket_Foot_L')) {
    sockets.set('Socket_FootL', sockets.get('Socket_Foot_L')!);
  }
  if (!sockets.has('Socket_Foot_L') && sockets.has('Socket_FootL')) {
    sockets.set('Socket_Foot_L', sockets.get('Socket_FootL')!);
  }
  if (!sockets.has('Socket_FootR') && sockets.has('Socket_Foot_R')) {
    sockets.set('Socket_FootR', sockets.get('Socket_Foot_R')!);
  }
  if (!sockets.has('Socket_Foot_R') && sockets.has('Socket_FootR')) {
    sockets.set('Socket_Foot_R', sockets.get('Socket_FootR')!);
  }

  // Fallback mapping if KJ_Unit bones use extended suffix names (e.g. KJ_Unit1_Head)
  for (const unitIdx of ['1', '2', '3', '4']) {
    const canonical = `KJ_Unit${unitIdx}`;
    if (!kjUnits.has(canonical)) {
      for (const [k, v] of kjUnits.entries()) {
        if (k.startsWith(canonical)) {
          kjUnits.set(canonical, v);
          break;
        }
      }
    }
  }

  return { sockets, kjUnits, bones };
}

function createDevFallbackTitan(id: TitanId): TitanAssetInstance {
  const group = new THREE.Group();
  group.name = `FallbackTitan_${id}`;

  const palette: Record<TitanId, { body: number; accent: number; metalness: number; height: number }> = {
    atomic_rex: { body: 0x2a313b, accent: 0x38e4ff, metalness: 0.12, height: 5.5 },
    aureus_07: { body: 0xd4af4e, accent: 0xffd447, metalness: 0.92, height: 5.8 },
    carapax: { body: 0x6b563c, accent: 0xff9f38, metalness: 0.15, height: 4.8 },
    pyroclast: { body: 0x822c24, accent: 0xff5a20, metalness: 0.12, height: 5.2 },
    aegis_mech: { body: 0x8d97a6, accent: 0x38d8ff, metalness: 0.88, height: 5.9 },
    scytheclaw: { body: 0x254b3f, accent: 0xff2b4a, metalness: 0.55, height: 5.7 },
    abyssor: { body: 0x4b1b2b, accent: 0xff3df0, metalness: 0.25, height: 6.4 },
    tridrako_prime: { body: 0xc99c34, accent: 0xffe44d, metalness: 0.82, height: 7.0 },
  };

  const cfg = palette[id];
  const s = cfg.height / 5.5;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: cfg.body,
    roughness: cfg.metalness > 0.5 ? 0.28 : 0.72,
    metalness: cfg.metalness,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: cfg.accent,
    emissive: new THREE.Color(cfg.accent),
    emissiveIntensity: 2.2,
    roughness: 0.22,
    metalness: 0.15,
  });

  const kjUnits = new Map<string, THREE.Object3D>();
  const sockets = new Map<string, THREE.Object3D>();
  const bones = new Map<string, THREE.Object3D>();

  const legsPivot = new THREE.Group();
  legsPivot.name = id === 'aureus_07' ? 'KJ_Unit4' : 'Legs';
  legsPivot.position.set(0, 0.95 * s, 0);
  const legGeom = new THREE.CapsuleGeometry(0.42 * s, 1.15 * s, 6, 12);
  const legL = new THREE.Mesh(legGeom, bodyMat);
  legL.position.set(0.68 * s, 0, 0);
  const legR = new THREE.Mesh(legGeom, bodyMat);
  legR.position.set(-0.68 * s, 0, 0);
  legsPivot.add(legL, legR);
  group.add(legsPivot);

  const hipsPivot = new THREE.Group();
  hipsPivot.name = id === 'aureus_07' ? 'KJ_Unit3' : 'Hips';
  hipsPivot.position.set(0, 2.2 * s, 0);
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.85 * s, 0.72 * s, 0.85 * s, 14), bodyMat);
  hipsPivot.add(pelvis);
  group.add(hipsPivot);

  const chestPivot = new THREE.Group();
  chestPivot.name = id === 'aureus_07' ? 'KJ_Unit2' : 'Chest';
  chestPivot.position.set(0, 3.55 * s, 0);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.95 * s, 1.15 * s, 8, 16), bodyMat);
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.75 * s, 0.45 * s, 0.25 * s), glowMat);
  core.position.set(0, 0.1 * s, 0.88 * s);
  const armGeom = new THREE.CapsuleGeometry(0.32 * s, 1.35 * s, 6, 10);
  const armL = new THREE.Mesh(armGeom, bodyMat);
  armL.position.set(1.25 * s, -0.15 * s, 0.25 * s);
  armL.rotation.x = 0.35;
  const armR = new THREE.Mesh(armGeom, bodyMat);
  armR.position.set(-1.25 * s, -0.15 * s, 0.25 * s);
  armR.rotation.x = 0.35;
  chestPivot.add(torso, core, armL, armR);
  group.add(chestPivot);

  const headPivot = new THREE.Group();
  headPivot.name = id === 'aureus_07' ? 'KJ_Unit1' : 'Head';
  headPivot.position.set(0, 4.9 * s, 0.28 * s);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.58 * s, 14, 12), bodyMat);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.68 * s, 0.2 * s, 0.24 * s), glowMat);
  visor.position.set(0, 0.05 * s, 0.48 * s);
  headPivot.add(head, visor);
  group.add(headPivot);

  if (id === 'aureus_07') {
    kjUnits.set('KJ_Unit1', headPivot);
    kjUnits.set('KJ_Unit2', chestPivot);
    kjUnits.set('KJ_Unit3', hipsPivot);
    kjUnits.set('KJ_Unit4', legsPivot);
  }

  const addSocket = (name: string, parent: THREE.Object3D, localPos: [number, number, number]) => {
    const empty = new THREE.Object3D();
    empty.name = name;
    empty.position.set(localPos[0], localPos[1], localPos[2]);
    parent.add(empty);
    sockets.set(name, empty);
  };

  addSocket('Socket_BeamOrigin', headPivot, [0, 0.05 * s, 0.65 * s]);
  addSocket('Socket_GrabAnchor', chestPivot, [0, 0.1 * s, 1.35 * s]);
  addSocket('Socket_HitCenter', chestPivot, [0, -0.2 * s, 0]);
  addSocket('Socket_FootL', legsPivot, [0.68 * s, -0.95 * s, 0]);
  addSocket('Socket_FootR', legsPivot, [-0.68 * s, -0.95 * s, 0]);
  addSocket('Socket_TailTip', hipsPivot, [0, -0.6 * s, -2.5 * s]);
  addSocket('Socket_DorsalGlow', chestPivot, [0, 0.2 * s, -0.95 * s]);

  prepareInstanceMeshes(group, { cloneMaterials: false, disableFrustumCulling: true });

  return {
    id,
    root: group,
    animations: [],
    sockets,
    kjUnits,
    bones,
    isFallback: true,
    triangleCount: countSceneTriangles(group),
    clipCount: 0,
  };
}

function createDevFallbackEnv(path: string, hint?: EnvFallbackHint): EnvAssetInstance {
  const group = new THREE.Group();
  group.name = `FallbackEnv_${path}`;

  const h = hint?.height ?? 4.5;
  const r = hint?.radius ?? 2.0;
  const color = hint?.colorHex ? new THREE.Color(hint.colorHex) : new THREE.Color(0x525d6c);

  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.18,
  });

  if (hint?.archetype === 'pickup') {
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55, 0),
      new THREE.MeshStandardMaterial({
        color: 0x38e4ff,
        emissive: new THREE.Color(0x38e4ff),
        emissiveIntensity: 3.0,
        roughness: 0.15,
        metalness: 0.2,
      }),
    );
    orb.position.y = 0.8;
    group.add(orb);
  } else if (hint?.archetype === 'military') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.35, 1.0), mat);
    hull.position.y = 0.18;
    group.add(hull);
  } else {
    const geom =
      hint?.archetype === 'prop_boulder'
        ? new THREE.DodecahedronGeometry(r * 0.85, 1)
        : hint?.archetype === 'prop_fuel_silo'
          ? new THREE.CylinderGeometry(r * 0.65, r * 0.65, h, 14)
          : new THREE.BoxGeometry(r * 1.45, h, r * 1.45);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.y = hint?.archetype === 'prop_boulder' ? r * 0.7 : h * 0.5;
    group.add(mesh);
  }

  prepareInstanceMeshes(group, { cloneMaterials: false, disableFrustumCulling: false });

  return {
    path,
    root: group,
    isFallback: true,
    triangleCount: countSceneTriangles(group),
  };
}

/**
 * Centralized glTF 2.0 (.glb) asset loader & cache for Titans, destructible city kits,
 * iconic stage landmarks, military units, and power-up pickups.
 */
export class AssetLoader {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, CachedGltfRecord>();
  private readonly pending = new Map<string, Promise<CachedGltfRecord | null>>();

  private async fetchGltf(rawPath: string): Promise<CachedGltfRecord | null> {
    const url = normalizeAssetUrl(rawPath);
    const existing = this.cache.get(url);
    if (existing) {
      return existing;
    }

    const inflight = this.pending.get(url);
    if (inflight) {
      return inflight;
    }

    const loadPromise = new Promise<CachedGltfRecord | null>((resolve) => {
      this.loader.load(
        url,
        (gltf) => {
          const triangleCount = countSceneTriangles(gltf.scene);
          const clipCount = gltf.animations.length;
          const socketNames: string[] = [];
          gltf.scene.traverse((node) => {
            if (node.name && node.name.startsWith('Socket_')) {
              socketNames.push(node.name);
            }
          });

          const record: CachedGltfRecord = {
            url,
            gltf,
            triangleCount,
            clipCount,
            socketNames,
          };
          this.cache.set(url, record);
          this.pending.delete(url);
          console.info(
            `[AssetLoader] Loaded ${url} (${triangleCount.toLocaleString()} tris, ${clipCount} clips${
              socketNames.length > 0 ? `, ${socketNames.length} sockets` : ''
            })`,
          );
          resolve(record);
        },
        undefined,
        (err) => {
          this.pending.delete(url);
          console.warn(`[AssetLoader] Failed to load ${url}; dev fallback will be used.`, err);
          resolve(null);
        },
      );
    });

    this.pending.set(url, loadPromise);
    return loadPromise;
  }

  public getTitanModelUrl(id: TitanId, modelPath?: string): string {
    return normalizeAssetUrl(modelPath ?? `assets/models/titans/${id}.glb`);
  }

  public async preloadTitan(id: TitanId, modelPath?: string): Promise<boolean> {
    const rec = await this.fetchGltf(this.getTitanModelUrl(id, modelPath));
    return rec !== null;
  }

  public async preloadTitans(ids: readonly TitanId[]): Promise<void> {
    await Promise.allSettled(ids.map((id) => this.preloadTitan(id)));
  }

  public async preloadEnv(path: string): Promise<boolean> {
    const rec = await this.fetchGltf(path);
    return rec !== null;
  }

  /**
   * Preload every `.glb` referenced by a StageConfig (landmark, all modular building
   * damage variants, military fleet units, and power-up pickups) in parallel.
   */
  public async preloadStageAssets(stage: StageConfig): Promise<void> {
    const urls = new Set<string>();

    if (stage.landmarkModelPath) {
      urls.add(normalizeAssetUrl(stage.landmarkModelPath));
    }

    for (const bldg of stage.buildings) {
      urls.add(resolveBuildingModelPath(bldg.modelBasePath, 'intact'));
      urls.add(resolveBuildingModelPath(bldg.modelBasePath, 'damaged'));
      urls.add(resolveBuildingModelPath(bldg.modelBasePath, 'rubble'));
    }

    urls.add(normalizeAssetUrl(FALLBACK_RUBBLE_MODEL));
    for (const mil of MILITARY_MODEL_PATHS) {
      urls.add(normalizeAssetUrl(mil));
    }
    for (const pickup of PICKUP_MODEL_PATHS) {
      urls.add(normalizeAssetUrl(pickup));
    }

    await Promise.allSettled(Array.from(urls).map((url) => this.fetchGltf(url)));
  }

  /**
   * Clone a rigged Titan instance with isolated PBR material clones (preserving
   * shared GPU textures) so P1/P2 hit flashes and emissive boosts stay independent.
   */
  public async instantiateTitan(
    id: TitanId,
    modelPath?: string,
  ): Promise<TitanAssetInstance> {
    const url = this.getTitanModelUrl(id, modelPath);
    const record = await this.fetchGltf(url);
    if (!record) {
      return createDevFallbackTitan(id);
    }

    const clonedRoot = SkeletonUtils.clone(record.gltf.scene);
    clonedRoot.name = `Titan_${id}`;

    prepareInstanceMeshes(clonedRoot, {
      cloneMaterials: true,
      disableFrustumCulling: true,
    });

    const { sockets, kjUnits, bones } = indexTitanHierarchy(clonedRoot);

    // Log missing canonical sockets only for diagnostic visibility
    const missing = CANONICAL_SOCKETS.filter((s) => !sockets.has(s));
    if (missing.length > 0) {
      console.info(`[AssetLoader] ${id} using local fallbacks for sockets: ${missing.join(', ')}`);
    }

    return {
      id,
      root: clonedRoot,
      animations: record.gltf.animations,
      sockets,
      kjUnits,
      bones,
      isFallback: false,
      triangleCount: record.triangleCount,
      clipCount: record.clipCount,
    };
  }

  /**
   * Instantiate a cached static/rigid environment asset (building, landmark, prop,
   * military unit, or pickup).
   */
  public async instantiateEnv(
    path: string,
    options?: { cloneMaterials?: boolean; fallbackHint?: EnvFallbackHint },
  ): Promise<EnvAssetInstance> {
    const url = normalizeAssetUrl(path);
    const record = await this.fetchGltf(url);
    if (!record) {
      return createDevFallbackEnv(url, options?.fallbackHint);
    }

    const clonedRoot = record.gltf.scene.clone(true);
    prepareInstanceMeshes(clonedRoot, {
      cloneMaterials: options?.cloneMaterials ?? false,
      disableFrustumCulling: false,
    });

    return {
      path: url,
      root: clonedRoot,
      isFallback: false,
      triangleCount: record.triangleCount,
    };
  }

  public getCachedStats(): { loadedModels: number; totalTriangles: number } {
    let totalTriangles = 0;
    for (const rec of this.cache.values()) {
      totalTriangles += rec.triangleCount;
    }
    return {
      loadedModels: this.cache.size,
      totalTriangles,
    };
  }

  public clearCache(): void {
    for (const rec of this.cache.values()) {
      rec.gltf.scene.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        node.geometry?.dispose();
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) {
          if (!m) continue;
          const std = m as THREE.MeshStandardMaterial;
          std.map?.dispose();
          std.normalMap?.dispose();
          std.roughnessMap?.dispose();
          std.metalnessMap?.dispose();
          std.aoMap?.dispose();
          std.emissiveMap?.dispose();
          m.dispose();
        }
      });
    }
    this.cache.clear();
    this.pending.clear();
  }
}
