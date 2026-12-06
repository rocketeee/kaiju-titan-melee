import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type {
  BuildingInstance,
  FighterSlot,
  LightingVariant,
  MatchSnapshot,
  MilitaryUnit,
  PickupItem,
  StageConfig,
  StageLightingPreset,
  TitanConfig,
  Vec3,
} from '../types/game';
import { AssetLoader } from './AssetLoader';
import { ArenaCamera, type MatchCameraState } from './ArenaCamera';
import { StageBuilder } from './StageBuilder';
import { TitanRigController } from './TitanRigController';

export type SceneMode = 'title' | 'select' | 'match' | 'showcase';
export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface MatchWorldSync {
  buildings?: readonly BuildingInstance[];
  military?: readonly MilitaryUnit[];
  pickups?: readonly PickupItem[];
}

/**
 * Top-level 3D WebGL2 Engine facade for "KAIJU: TITAN MELEE".
 * Owns WebGLRenderer (ACESFilmic + PCFSoftShadowMap), selective UnrealBloomPass
 * EffectComposer, StageBuilder, ArenaCamera, studio Character Select turntable,
 * and TitanRigController lifecycles.
 */
export class SceneManager {
  private canvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;

  private readonly scene = new THREE.Scene();
  private readonly arenaCamera = new ArenaCamera(16 / 9);
  private readonly assetLoader = new AssetLoader();
  private readonly stageBuilder: StageBuilder;

  private readonly combatTitansGroup = new THREE.Group();
  private readonly titans = new Map<FighterSlot, TitanRigController>();

  // Dedicated 3D Studio Hangar Turntable for Character Select / Roster Gallery
  private readonly turntableGroup = new THREE.Group();
  private turntableRig: TitanRigController | null = null;
  private turntableRingMesh: THREE.Mesh | null = null;
  private turntableInnerRingMesh: THREE.Mesh | null = null;
  private turntableRimLight: THREE.DirectionalLight | null = null;
  private turntableLoadToken = 0;
  private turntableIntroTimer = 0;

  // Cached PMREM environment maps (Stage vs Studio Turntable)
  private stageEnvTexture: THREE.Texture | null = null;
  private studioEnvTexture: THREE.Texture | null = null;
  private stageFogBackup: THREE.Fog | THREE.FogExp2 | null = null;
  private stageBackgroundBackup: THREE.Color | THREE.Texture | null = null;

  private mode: SceneMode = 'title';
  private quality: GraphicsQuality = 'high';
  private bloomEnabled = true;

  private stageSteppedThisFrame = false;
  private turntableElapsedSec = 0;
  private fpsSmoothed = 60;
  private disposed = false;

  // Scratch map reused when syncing military aim targets
  private readonly tmpTargetPositions = new Map<FighterSlot, Vec3>();

  constructor() {
    this.stageBuilder = new StageBuilder(this.scene, this.assetLoader);
    this.combatTitansGroup.name = 'CombatTitans';
    this.scene.add(this.combatTitansGroup);

    this.turntableGroup.name = 'StudioTurntable';
    this.turntableGroup.visible = false;
    this.scene.add(this.turntableGroup);
  }

  /**
   * Initialize WebGL2 renderer, ACESFilmic tone mapping, PCFSoftShadowMap,
   * selective UnrealBloomPass EffectComposer, and studio Character Select turntable.
   */
  public init(canvas: HTMLCanvasElement, quality: GraphicsQuality = 'high'): void {
    this.canvas = canvas;
    this.quality = quality;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality !== 'low',
      powerPreference: 'high-performance',
      alpha: false,
      preserveDrawingBuffer: true, // Ensures crisp canvas capture for showcase screenshots
    });

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;

    const width = Math.max(1, canvas.clientWidth || window.innerWidth || 1280);
    const height = Math.max(1, canvas.clientHeight || window.innerHeight || 720);

    this.applyQualityPixelRatio();
    renderer.setSize(width, height, false);
    this.arenaCamera.setAspect(width / height);

    // Post-processing pipeline: RenderPass -> Selective UnrealBloomPass -> OutputPass (ACES + sRGB)
    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(this.scene, this.arenaCamera.camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.28, // strength (calibrated to keep beams vibrant without whiteout)
      0.22, // radius (tight crisp halo)
      1.25, // luminance threshold (only true HDR peaks bloom)
    );
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);

    this.composer = composer;
    this.bloomPass = bloomPass;
    this.outputPass = outputPass;

    this.buildStudioTurntable();
    this.studioEnvTexture = this.buildStudioEnvironmentMap(renderer);
    this.setGraphicsQuality(quality);
  }

  private applyQualityPixelRatio(): void {
    if (!this.renderer) return;
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const maxDpr = this.quality === 'high' ? 2 : this.quality === 'medium' ? 1.5 : 1;
    const clamped = Math.min(rawDpr, maxDpr);
    this.renderer.setPixelRatio(clamped);
    this.composer?.setPixelRatio(clamped);
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    this.applyQualityPixelRatio();

    this.bloomEnabled = quality !== 'low';
    const shadowSize = quality === 'high' ? 2048 : quality === 'medium' ? 1024 : 512;
    this.stageBuilder.setShadowMapResolution(shadowSize);

    this.applyBloomForCurrentMode();

    this.resize();
  }

  private applyBloomForCurrentMode(): void {
    if (!this.bloomPass) return;
    if (this.mode === 'select') {
      this.bloomPass.strength = 0.14;
      this.bloomPass.radius = 0.18;
      this.bloomPass.threshold = 1.45;
      return;
    }
    const preset = this.stageBuilder.getCurrentLightingPreset();
    const clampedStrength = preset
      ? Math.min(0.32, preset.bloomStrength * 0.42)
      : 0.28;
    const clampedThreshold = preset
      ? Math.max(1.22, preset.bloomThreshold + 0.30)
      : 1.25;
    this.bloomPass.strength =
      this.quality === 'medium' ? clampedStrength * 0.78 : clampedStrength;
    this.bloomPass.radius = 0.22;
    this.bloomPass.threshold = clampedThreshold;
  }

  public resize(explicitWidth?: number, explicitHeight?: number): void {
    if (!this.renderer || !this.canvas) return;
    const width = Math.max(
      1,
      Math.floor(explicitWidth ?? (this.canvas.clientWidth || window.innerWidth || 1280)),
    );
    const height = Math.max(
      1,
      Math.floor(explicitHeight ?? (this.canvas.clientHeight || window.innerHeight || 720)),
    );

    this.applyQualityPixelRatio();
    this.renderer.setSize(width, height, false);
    this.arenaCamera.setAspect(width / height);

    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      const scale = this.quality === 'medium' ? 0.5 : 1.0;
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(width * scale)),
        Math.max(1, Math.floor(height * scale)),
      );
    }
  }

  /**
   * Load any of the 7 destructible stages from `stages.json`, including optional
   * alternate lighting variant (`boolean` or explicit `LightingVariant`).
   */
  public async loadStage(
    stageConfig: StageConfig,
    useAltLighting?: boolean | LightingVariant,
  ): Promise<StageLightingPreset> {
    const shadowSize = this.quality === 'high' ? 2048 : this.quality === 'medium' ? 1024 : 512;
    const preset = await this.stageBuilder.buildStage(stageConfig, useAltLighting, shadowSize);

    // Build matching PMREM environment map for gleaming metallic PBR armor & glass
    if (this.renderer) {
      this.stageEnvTexture?.dispose();
      this.stageEnvTexture = this.stageBuilder.buildEnvironmentMap(this.renderer, preset);
    }

    this.stageFogBackup = this.scene.fog;
    this.stageBackgroundBackup = this.scene.background;

    if (this.mode !== 'select') {
      this.scene.environment = this.stageEnvTexture;
    }

    this.applyBloomForCurrentMode();

    this.arenaCamera.resetMatchSmoothing();
    return preset;
  }

  /**
   * Instantiate and spawn P1 (`player`) and P2 (`cpu`) Titans cleanly on the stage.
   */
  public async spawnTitans(
    p1Config: TitanConfig,
    p2Config: TitanConfig,
  ): Promise<{ player: TitanRigController; cpu: TitanRigController }> {
    this.clearCombatTitans();

    const [p1Asset, p2Asset] = await Promise.all([
      this.assetLoader.instantiateTitan(p1Config.id, p1Config.modelPath),
      this.assetLoader.instantiateTitan(p2Config.id, p2Config.modelPath),
    ]);

    const playerRig = new TitanRigController(p1Config, p1Asset);
    const cpuRig = new TitanRigController(p2Config, p2Asset);

    const stage = this.stageBuilder.getCurrentStage();
    const p1Spawn = stage?.playerSpawn ?? { x: 0, y: 0, z: 10 };
    const p2Spawn = stage?.cpuSpawn ?? { x: 0, y: 0, z: -10 };

    const yawP1 = Math.atan2(p2Spawn.x - p1Spawn.x, p2Spawn.z - p1Spawn.z);
    const yawP2 = Math.atan2(p1Spawn.x - p2Spawn.x, p1Spawn.z - p2Spawn.z);

    playerRig.setTransform(p1Spawn, yawP1);
    cpuRig.setTransform(p2Spawn, yawP2);

    this.titans.set('player', playerRig);
    this.titans.set('cpu', cpuRig);
    this.combatTitansGroup.add(playerRig.root, cpuRig.root);
    this.arenaCamera.resetMatchSmoothing();

    return { player: playerRig, cpu: cpuRig };
  }

  public clearCombatTitans(): void {
    for (const rig of this.titans.values()) {
      this.combatTitansGroup.remove(rig.root);
      rig.dispose();
    }
    this.titans.clear();
  }

  /**
   * Switch active presentation mode (`title`, `select`, `match`, `showcase`).
   */
  public setMode(mode: SceneMode): void {
    this.mode = mode;

    if (mode === 'select') {
      this.stageBuilder.stageGroup.visible = false;
      this.combatTitansGroup.visible = false;
      this.turntableGroup.visible = true;
      this.scene.background = new THREE.Color(0x090e1a);
      this.scene.fog = new THREE.FogExp2(0x090e1a, 0.018);
      if (this.studioEnvTexture) {
        this.scene.environment = this.studioEnvTexture;
      }
      this.applyBloomForCurrentMode();

      const h = this.turntableRig?.config.heightUnits ?? 5.6;
      this.arenaCamera.setTurntableTarget(
        { x: 0, y: h * 0.48, z: 0 },
        Math.max(8.8, h * 1.85),
        h * 0.56,
        40,
      );
    } else {
      this.turntableGroup.visible = false;
      this.stageBuilder.stageGroup.visible = true;
      this.combatTitansGroup.visible = true;

      if (this.stageBackgroundBackup) {
        this.scene.background = this.stageBackgroundBackup;
      }
      this.scene.fog = this.stageFogBackup;
      if (this.stageEnvTexture) {
        this.scene.environment = this.stageEnvTexture;
      }

      this.applyBloomForCurrentMode();

      if (mode === 'title') {
        this.arenaCamera.setTitleOrbit({ x: 0, y: 3.1, z: -2 }, 19.5, 3.6, 0.14, 46);
      } else if (mode === 'match') {
        this.arenaCamera.resetMatchSmoothing();
      }
    }
  }

  public getMode(): SceneMode {
    return this.mode;
  }

  /**
   * Load and display a Titan on the live illuminated 3D Character Select turntable.
   */
  public async setTurntableTitan(config: TitanConfig): Promise<TitanRigController> {
    const token = ++this.turntableLoadToken;
    const asset = await this.assetLoader.instantiateTitan(config.id, config.modelPath);

    // Ignore stale async response if user clicked another Titan faster
    if (token !== this.turntableLoadToken || this.disposed) {
      const dummy = new TitanRigController(config, asset);
      dummy.dispose();
      return this.turntableRig ?? dummy;
    }

    if (this.turntableRig) {
      this.turntableGroup.remove(this.turntableRig.root);
      this.turntableRig.dispose();
      this.turntableRig = null;
    }

    const rig = new TitanRigController(config, asset);
    rig.setTransform({ x: 0, y: 0, z: 0 }, 0.25);
    rig.playClip('Roar', { fadeSec: 0, forceRestart: true });
    this.turntableIntroTimer = 1.65;
    this.turntableRig = rig;
    this.turntableGroup.add(rig.root);

    // Match studio turntable holographic rings & rim highlight to Titan's signature color
    const accent = new THREE.Color(config.accentColorHex);
    if (this.turntableRingMesh) {
      (this.turntableRingMesh.material as THREE.MeshBasicMaterial).color.copy(accent);
    }
    if (this.turntableInnerRingMesh) {
      (this.turntableInnerRingMesh.material as THREE.MeshBasicMaterial).color
        .copy(accent)
        .lerp(new THREE.Color(0xffffff), 0.35);
    }
    if (this.turntableRimLight) {
      this.turntableRimLight.color.copy(accent);
    }

    // Flattering 50mm portrait framing scaled to Titan height (Carapax 4.8u .. Tridrako 7.0u)
    const h = config.heightUnits;
    if (this.mode === 'select') {
      this.arenaCamera.setTurntableTarget(
        { x: 0, y: h * 0.49, z: 0 },
        Math.max(8.8, h * 1.85),
        h * 0.56,
        40,
        0.38,
      );
    }

    return rig;
  }

  public rotateTurntable(deltaRadians: number): void {
    this.arenaCamera.addTurntableYaw(deltaRadians);
  }

  /**
   * Synchronize both Titan rigs, arena camera, and optional destructible buildings /
   * military units / floating pickups from the simulation's `MatchSnapshot`.
   */
  public syncMatchState(
    snapshot: MatchSnapshot,
    dt: number,
    worldState?: MatchWorldSync,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const playerRig = this.titans.get('player');
    const cpuRig = this.titans.get('cpu');

    if (playerRig) {
      playerRig.syncFromFighterState(
        snapshot.player,
        safeDt,
        snapshot.cpu.position,
        snapshot.matchElapsedSec,
      );
    }
    if (cpuRig) {
      cpuRig.syncFromFighterState(
        snapshot.cpu,
        safeDt,
        snapshot.player.position,
        snapshot.matchElapsedSec,
      );
    }

    if (worldState?.buildings) {
      this.stageBuilder.syncBuildings(worldState.buildings, this.titans, safeDt);
    }
    if (worldState?.military) {
      this.tmpTargetPositions.set('player', snapshot.player.position);
      this.tmpTargetPositions.set('cpu', snapshot.cpu.position);
      this.stageBuilder.syncMilitaryUnits(worldState.military, safeDt, this.tmpTargetPositions);
    }
    if (worldState?.pickups) {
      this.stageBuilder.syncPickups(worldState.pickups);
    }

    this.stageBuilder.update(safeDt);
    this.stageSteppedThisFrame = true;

    // Update dynamic lock-on camera when in live match mode
    if (this.mode === 'match') {
      const rageUltimateSlot: FighterSlot | null =
        snapshot.player.action === 'rage_ultimate'
          ? 'player'
          : snapshot.cpu.action === 'rage_ultimate'
            ? 'cpu'
            : null;
      const grabActive =
        snapshot.player.action === 'grab_hold' ||
        snapshot.player.action === 'grab_start' ||
        snapshot.player.action === 'throw' ||
        snapshot.cpu.action === 'grab_hold' ||
        snapshot.cpu.action === 'grab_start';
      const modularSplitActive =
        snapshot.player.modularSplitPhase > 0.05 || snapshot.cpu.modularSplitPhase > 0.05;
      const winnerSlot: FighterSlot | null =
        snapshot.phase === 'victory'
          ? 'player'
          : snapshot.phase === 'defeat'
            ? 'cpu'
            : snapshot.cpu.hp <= 0
              ? 'player'
              : snapshot.player.hp <= 0
                ? 'cpu'
                : null;

      const camState: MatchCameraState = {
        phase: snapshot.phase,
        p1Action: snapshot.player.action,
        p2Action: snapshot.cpu.action,
        beamClashActive: snapshot.beamClash.active,
        beamClashPoint: snapshot.beamClash.clashPoint,
        rageUltimateSlot,
        modularSplitActive,
        grabActive,
        winnerSlot,
      };

      this.arenaCamera.updateMatchCamera(
        snapshot.player.position,
        snapshot.cpu.position,
        safeDt,
        camState,
      );
    }
  }

  public addCameraShake(amount: number): void {
    this.arenaCamera.addShake(amount);
  }

  public setFixedShowcaseShot(eye: Vec3, lookAt: Vec3, fov = 44, rollDeg = 0): void {
    this.arenaCamera.setFixedShot(eye, lookAt, fov, rollDeg);
  }

  public getTitanRig(slot: FighterSlot | 'turntable'): TitanRigController | null {
    if (slot === 'turntable') {
      return this.turntableRig;
    }
    return this.titans.get(slot) ?? null;
  }

  public getAssetLoader(): AssetLoader {
    return this.assetLoader;
  }

  public getStageBuilder(): StageBuilder {
    return this.stageBuilder;
  }

  public getArenaCamera(): ArenaCamera {
    return this.arenaCamera;
  }

  public getScene(): THREE.Scene {
    return this.scene;
  }

  public getCamera(): THREE.PerspectiveCamera {
    return this.arenaCamera.camera;
  }

  public getRenderer(): THREE.WebGLRenderer | null {
    return this.renderer;
  }

  public getFps(): number {
    return Math.round(this.fpsSmoothed);
  }

  /**
   * Render one frame (advancing mode-specific cameras/animations if not already stepped).
   */
  public render(dt: number): void {
    if (!this.renderer || this.disposed) return;

    const safeDt = Math.min(Math.max(dt, 0.0001), 0.1);
    const instantFps = 1 / safeDt;
    this.fpsSmoothed = this.fpsSmoothed * 0.9 + Math.min(instantFps, 144) * 0.1;

    if (this.mode === 'select') {
      this.turntableElapsedSec += safeDt;
      this.arenaCamera.updateTurntable(safeDt);

      if (this.turntableRig) {
        if (this.turntableIntroTimer > 0) {
          this.turntableIntroTimer -= safeDt;
          if (this.turntableIntroTimer <= 0) {
            this.turntableRig.playClip('Idle', { fadeSec: 0.25 });
          }
        }
        this.turntableRig.update(safeDt);
      }

      if (this.turntableRingMesh) {
        this.turntableRingMesh.rotation.z += safeDt * 0.35;
      }
      if (this.turntableInnerRingMesh) {
        const pulse = 0.96 + 0.04 * Math.sin(this.turntableElapsedSec * 3.0);
        this.turntableInnerRingMesh.scale.setScalar(pulse);
      }
    } else if (this.mode === 'title') {
      this.arenaCamera.updateTitleOrbit(safeDt);
      if (!this.stageSteppedThisFrame) {
        this.stageBuilder.update(safeDt);
        for (const rig of this.titans.values()) {
          rig.update(safeDt);
        }
      }
    } else if (!this.stageSteppedThisFrame && this.mode === 'showcase') {
      this.stageBuilder.update(safeDt);
    }

    this.stageSteppedThisFrame = false;

    if (this.bloomEnabled && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.arenaCamera.camera);
    }
  }

  private buildStudioTurntable(): void {
    // Sleek dark metallic turntable plinth receiving soft kaiju shadows
    const plinthGeo = new THREE.CylinderGeometry(4.4, 4.9, 0.45, 48);
    plinthGeo.translate(0, -0.225, 0);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x1a2030,
      roughness: 0.32,
      metalness: 0.82,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.receiveShadow = true;
    this.turntableGroup.add(plinth);

    // Outer holographic rotating glow ring
    const outerRingGeo = new THREE.RingGeometry(4.05, 4.32, 64);
    outerRingGeo.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x38e4ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.position.y = 0.025;
    this.turntableGroup.add(outerRing);
    this.turntableRingMesh = outerRing;

    // Inner seismic target reticle ring
    const innerRingGeo = new THREE.RingGeometry(2.55, 2.66, 48);
    innerRingGeo.rotateX(-Math.PI / 2);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0x9cf0ff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.position.y = 0.02;
    this.turntableGroup.add(innerRing);
    this.turntableInnerRingMesh = innerRing;

    // Expansive matte dark hangar floor
    const floorGeo = new THREE.CircleGeometry(36, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b101d,
      roughness: 0.72,
      metalness: 0.25,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.45;
    floor.receiveShadow = true;
    this.turntableGroup.add(floor);

    // Crisp 3-Point Studio Portrait Lighting (flattering metallic & reptilian sculpting!)
    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.15);
    keyLight.position.set(8.5, 13.5, 10.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    this.turntableGroup.add(keyLight);

    const fillLight = new THREE.HemisphereLight(0x6e9ed8, 0x1a1728, 0.85);
    this.turntableGroup.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x38e4ff, 1.45);
    rimLight.position.set(-9.0, 8.5, -10.0);
    this.turntableGroup.add(rimLight);
    this.turntableRimLight = rimLight;
  }

  private buildStudioEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.Texture {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0f1726);

    const cards: Array<{ pos: [number, number, number]; scale: [number, number]; color: number; mult: number }> = [
      { pos: [10, 9, 10], scale: [11, 11], color: 0xfff2db, mult: 1.65 },
      { pos: [-11, 7, -9], scale: [12, 9], color: 0x38e4ff, mult: 1.35 },
      { pos: [0, 14, 0], scale: [14, 14], color: 0x8eb8ff, mult: 1.05 },
      { pos: [10, 3, -10], scale: [11, 7], color: 0xffb84d, mult: 1.25 },
    ];

    const disposables: Array<{ dispose(): void }> = [];
    for (const c of cards) {
      const geo = new THREE.PlaneGeometry(c.scale[0], c.scale[1]);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(c.color).multiplyScalar(c.mult),
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(c.pos[0], c.pos[1], c.pos[2]);
      mesh.lookAt(0, 0, 0);
      envScene.add(mesh);
      disposables.push(geo, mat);
    }

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    for (const d of disposables) d.dispose();
    return rt.texture;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.clearCombatTitans();
    if (this.turntableRig) {
      this.turntableGroup.remove(this.turntableRig.root);
      this.turntableRig.dispose();
      this.turntableRig = null;
    }

    this.turntableGroup.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry?.dispose();
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) m?.dispose();
      }
    });
    this.scene.remove(this.turntableGroup);

    this.stageBuilder.dispose();
    this.assetLoader.clearCache();

    this.stageEnvTexture?.dispose();
    this.studioEnvTexture?.dispose();
    this.stageEnvTexture = null;
    this.studioEnvTexture = null;

    this.bloomPass?.dispose();
    this.outputPass?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();

    this.bloomPass = null;
    this.outputPass = null;
    this.composer = null;
    this.renderer = null;
    this.canvas = null;
  }
}
