import * as THREE from 'three';
import './styles/main.css';
import charactersRaw from './data/characters.json';
import stagesRaw from './data/stages.json';
import type {
  BuildingInstance,
  CombatPhase,
  Difficulty,
  FighterSlot,
  GameMode,
  GameScreen,
  LightingVariant,
  MatchSnapshot,
  MilitaryUnit,
  PickupType,
  StageConfig,
  StageId,
  TitanConfig,
  TitanId,
  UserSettings,
  Vec3,
} from './types/game';
import { SceneManager } from './engine';
import {
  CombatEngine,
  SaveManager,
  type CombatEvent,
  type CombatMatchConfig,
  type CombatProjectile,
} from './combat';
import { CampaignController } from './ai';
import { VfxManager } from './vfx';
import { AudioEngine } from './audio';
import {
  HudOverlay,
  MenuScreens,
  MoveListModal,
  TouchControls,
  type LaunchBattleRequest,
  type MatchResultSummary,
} from './ui';

export const TITANS: readonly TitanConfig[] = charactersRaw as TitanConfig[];
export const STAGES: readonly StageConfig[] = [...(stagesRaw as StageConfig[])].sort(
  (a, b) => a.campaignOrder - b.campaignOrder,
);

const TITANS_BY_ID = new Map<TitanId, TitanConfig>(TITANS.map((t) => [t.id, t]));
const STAGES_BY_ID = new Map<StageId, StageConfig>(STAGES.map((s) => [s.id, s]));

const PICKUP_COLORS: Record<PickupType, string> = {
  health_cell: '#2CE59B',
  energy_surge: '#38E4FF',
  rage_core: '#FF6B22',
  aurelia_summon: '#D15CFF',
  archive_core: '#FFD447',
};

interface DebugApi {
  getState: () => {
    screen: GameScreen;
    mode: GameMode;
    fps: number;
    loadedModels: { loadedModels: number; totalTriangles: number };
    errorCount: number;
    errors: string[];
    showcaseReady: boolean;
    playerTitan: TitanId | null;
    cpuTitan: TitanId | null;
    stageId: StageId | null;
  };
  navigate: (screen: GameScreen) => void;
  startQuickMatch: (
    playerTitanId: TitanId,
    cpuTitanId: TitanId,
    stageId: StageId,
    mode?: GameMode,
    lighting?: LightingVariant,
  ) => Promise<void>;
  triggerAction: (
    slot: FighterSlot,
    action: 'beam' | 'ultimate' | 'rage' | 'beam_clash',
  ) => void;
  toggleTouch: (forceVisible?: boolean) => boolean;
  unlockAll: (enabled: boolean) => void;
  openMoveList: (titanId?: TitanId) => void;
  loadShowcase: (shot: string) => Promise<void>;
}

declare global {
  interface Window {
    __SHOWCASE_READY__?: boolean;
    __GAME_DEBUG__?: DebugApi;
  }
}

/**
 * Lightweight 3D mesh pool for active energy projectiles & Aurelia Sky-Guardian ally.
 */
class ProjectileMeshPool {
  private readonly group = new THREE.Group();
  private readonly meshes = new Map<string, THREE.Mesh>();
  private readonly orbGeo = new THREE.SphereGeometry(0.45, 12, 10);
  private readonly aureliaGroup = new THREE.Group();
  private aureliaWingsL: THREE.Mesh;
  private aureliaWingsR: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    this.group.name = 'CombatProjectilesAndAllies';
    scene.add(this.group);

    // Radiant bioluminescent Aurelia Sky-Guardian silhouette
    const wingGeo = new THREE.ConeGeometry(1.1, 2.2, 4);
    wingGeo.rotateZ(Math.PI / 2);
    const wingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x72ffc8).multiplyScalar(2.0),
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const bodyGeo = new THREE.CapsuleGeometry(0.28, 0.9, 6, 8);
    bodyGeo.rotateX(Math.PI / 2);
    const bodyMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xd96bff).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.aureliaWingsL = new THREE.Mesh(wingGeo, wingMat);
    this.aureliaWingsL.position.set(-0.9, 0, 0);
    this.aureliaWingsR = new THREE.Mesh(wingGeo, wingMat);
    this.aureliaWingsR.position.set(0.9, 0, 0);
    this.aureliaWingsR.rotation.y = Math.PI;
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    this.aureliaGroup.add(body, this.aureliaWingsL, this.aureliaWingsR);
    this.aureliaGroup.visible = false;
    this.group.add(this.aureliaGroup);
  }

  public sync(
    projectiles: readonly CombatProjectile[],
    vfx: VfxManager,
    aureliaPos: Vec3 | null,
    elapsedSec: number,
  ): void {
    const aliveIds = new Set<string>();
    for (const proj of projectiles) {
      if (!proj.alive) continue;
      aliveIds.add(proj.id);
      let mesh = this.meshes.get(proj.id);
      if (!mesh) {
        const col = new THREE.Color(proj.colorHex).multiplyScalar(2.6);
        const mat = new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.96,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        mesh = new THREE.Mesh(this.orbGeo, mat);
        mesh.scale.setScalar(Math.max(0.55, proj.radius * 0.9));
        this.group.add(mesh);
        this.meshes.set(proj.id, mesh);
      }
      mesh.position.set(proj.position.x, proj.position.y, proj.position.z);
      if (Math.random() < 0.45) {
        vfx.spawnMissileTrail(proj.position);
      }
    }

    for (const [id, mesh] of this.meshes.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(mesh);
        (mesh.material as THREE.Material).dispose();
        this.meshes.delete(id);
      }
    }

    if (aureliaPos) {
      this.aureliaGroup.visible = true;
      this.aureliaGroup.position.set(aureliaPos.x, aureliaPos.y, aureliaPos.z);
      this.aureliaGroup.rotation.y = elapsedSec * 1.6;
      const flap = Math.sin(elapsedSec * 14) * 0.48;
      this.aureliaWingsL.rotation.z = Math.PI / 2 + flap;
      this.aureliaWingsR.rotation.z = Math.PI / 2 - flap;
    } else {
      this.aureliaGroup.visible = false;
    }
  }

  public clear(): void {
    for (const mesh of this.meshes.values()) {
      this.group.remove(mesh);
      (mesh.material as THREE.Material).dispose();
    }
    this.meshes.clear();
    this.aureliaGroup.visible = false;
  }

  public dispose(): void {
    this.clear();
    this.orbGeo.dispose();
    this.group.removeFromParent();
  }
}

class KaijuGameApp {
  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly uiRoot: HTMLDivElement;

  private readonly saveManager: SaveManager;
  private readonly campaignController: CampaignController;
  private readonly sceneManager: SceneManager;
  private readonly vfxManager: VfxManager;
  private readonly audioEngine: AudioEngine;
  private readonly combatEngine: CombatEngine;
  private readonly projectilesPool: ProjectileMeshPool;

  private readonly touchControls: TouchControls;
  private readonly hudOverlay: HudOverlay;
  private readonly moveListModal: MoveListModal;
  private readonly menuScreens: MenuScreens;

  private screen: GameScreen = 'boot';
  private activeLaunchReq: LaunchBattleRequest | null = null;
  private activeMatchConfig: CombatMatchConfig | null = null;
  private matchOutcomeHandled = false;
  private matchEndDelayTimer = 0;
  private splashAutoDeployTimer = 0;
  private splashAssetsReady = false;
  private matchLoadToken = 0;
  private titleBackdropLoaded = false;

  // Showcase mode state
  private showcaseModeActive = false;
  private showcaseTickFn: ((dt: number) => void) | null = null;

  // Tracking active beam IDs & runtime errors for clean teardown and debug reporting
  private readonly liveBeamIds = new Set<string>();
  private readonly runtimeErrors: string[] = [];
  private readonly scratchVec = new THREE.Vector3();
  private readonly scratchCamFwd = new THREE.Vector3();
  private lastTimestamp = 0;
  private rafId = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    this.root.innerHTML = '';

    this.canvas = document.createElement('canvas');
    this.canvas.id = 'game-canvas';
    this.root.appendChild(this.canvas);

    this.uiRoot = document.createElement('div');
    this.uiRoot.className = 'ui-root';
    this.root.appendChild(this.uiRoot);

    this.bindErrorTracking();

    // Core backend subsystems
    this.saveManager = new SaveManager();
    this.campaignController = new CampaignController(STAGES, TITANS, this.saveManager);
    this.sceneManager = new SceneManager();
    const initialSettings = this.saveManager.getSettings();
    this.sceneManager.init(this.canvas, initialSettings.graphicsQuality);

    this.vfxManager = new VfxManager(this.sceneManager.getScene());
    this.projectilesPool = new ProjectileMeshPool(this.sceneManager.getScene());
    this.audioEngine = new AudioEngine(true);
    this.audioEngine.applySettings(initialSettings);
    this.combatEngine = new CombatEngine();

    // UI subsystems
    this.hudOverlay = new HudOverlay(this.uiRoot, TITANS, STAGES, {
      onPauseClick: () => this.pauseCombat(),
      onMoveListClick: () => {
        if (this.screen === 'combat') {
          this.pauseCombat();
        }
        const titanId =
          this.activeMatchConfig?.playerTitan.id ?? this.menuScreens.getSelectedTitanId();
        this.moveListModal.open(titanId, 'moves');
      },
      onToggleTouchClick: () => {
        this.audioEngine.playUiClick();
        const enabled = this.touchControls.toggleTouchOverlay();
        this.hudOverlay.setTouchButtonActive(enabled);
      },
    });

    this.touchControls = new TouchControls(this.uiRoot, {
      onTouchVisibilityChange: (visible) => {
        this.hudOverlay.setTouchButtonActive(visible);
      },
    });

    this.moveListModal = new MoveListModal(this.uiRoot, TITANS, {
      onClose: () => {
        this.audioEngine.playUiClick();
      },
    });

    this.menuScreens = new MenuScreens(
      this.uiRoot,
      TITANS,
      STAGES,
      this.saveManager.getProgress(),
      {
        onNavigate: (next) => this.navigateTo(next),
        onPreviewTitan: (titanId) => {
          this.audioEngine.playUiClick();
          void this.previewTurntableTitan(titanId, true);
        },
        onTurntableDrag: (deltaX) => {
          this.sceneManager.rotateTurntable(deltaX * 0.0085);
        },
        onTurntableRoar: () => {
          const rig = this.sceneManager.getTitanRig('turntable');
          if (rig) {
            rig.playClip('Roar', { fadeSec: 0.08, forceRestart: true });
            this.audioEngine.playRoar(rig.config.id);
          }
        },
        onLaunchBattle: (req) => {
          this.audioEngine.playUiConfirm();
          void this.launchBattle(req);
        },
        onOpenMoveList: (titanId) => {
          this.audioEngine.playUiClick();
          this.moveListModal.open(titanId, 'moves');
        },
        onUnlockTitanWithMp: (titanId) => {
          const titan = TITANS_BY_ID.get(titanId);
          if (!titan) return false;
          const ok = this.saveManager.purchaseTitanWithMp(titan);
          if (ok) {
            this.audioEngine.playUiConfirm();
            this.audioEngine.playRoar(titan.id);
            this.menuScreens.setSaveProgress(this.saveManager.getProgress());
          }
          return ok;
        },
        onToggleUnlockAllPreview: (enabled) => {
          this.audioEngine.playUiClick();
          const updated = this.saveManager.setUnlockAllPreview(enabled);
          this.menuScreens.setSaveProgress(updated);
        },
        onUpdateSettings: (partial) => {
          this.applyUserSettings(partial);
        },
        onToggleDesktopTouch: () => {
          this.audioEngine.playUiClick();
          this.touchControls.toggleTouchOverlay();
        },
        isDesktopTouchEnabled: () => this.touchControls.isTouchOverlayEnabled(),
        onResetSave: () => {
          this.audioEngine.playUiConfirm();
          const reset = this.saveManager.resetProgress();
          this.menuScreens.setSaveProgress(reset);
          this.applyAllSettings(reset.settings);
        },
        onResumeBattle: () => this.resumeCombat(),
        onRestartMatch: () => {
          if (this.activeLaunchReq) {
            this.audioEngine.playUiConfirm();
            void this.launchBattle(this.activeLaunchReq);
          }
        },
        onQuitToTitle: () => {
          this.audioEngine.playUiClick();
          this.exitMatchToTitle();
        },
        onSkipVsSplash: () => {
          if (this.screen === 'vs_splash' && this.splashAssetsReady) {
            this.enterCombatFromSplash();
          }
        },
        onCampaignNextStage: () => {
          const mission = this.campaignController.getCurrentMission();
          if (!mission) {
            this.navigateTo('campaign_map');
            return;
          }
          this.audioEngine.playUiConfirm();
          void this.launchBattle({
            mode: 'campaign',
            stageId: mission.stage.id,
            playerTitanId: mission.playerTitan.id,
            cpuTitanId: mission.bossTitan.id,
            difficulty: mission.difficulty,
            lightingVariant: mission.stage.defaultLighting,
            campaignStageIndex: mission.stageIndex,
          });
        },
        onCampaignContinue: () => {
          if (this.campaignController.useContinue() && this.activeLaunchReq) {
            this.menuScreens.setSaveProgress(this.saveManager.getProgress());
            this.audioEngine.playUiConfirm();
            void this.launchBattle(this.activeLaunchReq);
          }
        },
      },
    );

    this.applyAllSettings(initialSettings);

    window.addEventListener('resize', () => this.sceneManager.resize());
    window.addEventListener('orientationchange', () => {
      window.setTimeout(() => this.sceneManager.resize(), 120);
    });

    this.installDebugApi();
  }

  private bindErrorTracking(): void {
    window.addEventListener('error', (ev) => {
      this.runtimeErrors.push(ev.message || 'Unknown window error');
    });
    window.addEventListener('unhandledrejection', (ev) => {
      const msg =
        ev.reason instanceof Error ? ev.reason.message : String(ev.reason ?? 'Unhandled rejection');
      this.runtimeErrors.push(msg);
    });
  }

  public async start(): Promise<void> {
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame((t) => this.tick(t));

    const params = new URLSearchParams(window.location.search);
    const showcaseShot = params.get('showcase');
    if (showcaseShot) {
      await this.runShowcaseShot(showcaseShot);
      return;
    }

    this.screen = 'boot';
    this.menuScreens.showScreen('boot');

    // Load live 3D Title Arena diorama (Tokyo Harbor Night: Atomic Rex vs Aureus-07)
    await this.loadTitleArenaBackdrop();
    this.navigateTo('title');
  }

  private applyTitleCameraFraming(): void {
    this.sceneManager.setMode('title');
    this.sceneManager.getArenaCamera().setTitleOrbit({ x: -1.8, y: 3.1, z: -2.0 }, 14.2, 3.3, 0.08, 46);
  }

  private async loadTitleArenaBackdrop(): Promise<void> {
    const tokyo = STAGES_BY_ID.get('tokyo_harbor') ?? STAGES[0];
    const rex = TITANS_BY_ID.get('atomic_rex') ?? TITANS[0];
    const aureus = TITANS_BY_ID.get('aureus_07') ?? TITANS[1] ?? TITANS[0];

    this.vfxManager.clearAll();
    this.projectilesPool.clear();
    await this.sceneManager.loadStage(tokyo, 'night');
    const { player, cpu } = await this.sceneManager.spawnTitans(rex, aureus);
    // Position both Titans cleanly in the open central-right avenue (48% & 76% X, Tokyo Tower at 69% X)
    const rexPos: Vec3 = { x: -0.6, y: 0, z: 1.8 };
    const aureusPos: Vec3 = { x: 3.4, y: 0, z: -2.2 };
    player.setTransform(rexPos, Math.atan2(aureusPos.x - rexPos.x, aureusPos.z - rexPos.z));
    cpu.setTransform(aureusPos, Math.atan2(rexPos.x - aureusPos.x, rexPos.z - aureusPos.z));
    player.playClip('Idle', { fadeSec: 0 });
    cpu.playClip('Idle', { fadeSec: 0 });
    player.setEmissiveBoost(0.55);
    cpu.setEmissiveBoost(0.5);
    this.applyTitleCameraFraming();
    this.titleBackdropLoaded = true;
  }

  private navigateTo(next: GameScreen): void {
    this.audioEngine.playUiClick();
    this.showcaseModeActive = false;
    this.showcaseTickFn = null;
    this.screen = next;

    const isSelectLike =
      next === 'character_select' ||
      next === 'versus_setup' ||
      next === 'rampage_setup' ||
      next === 'roster_gallery';

    if (isSelectLike) {
      this.hudOverlay.setVisible(false);
      this.touchControls.setCombatActive(false);
      this.vfxManager.clearAll();
      this.sceneManager.setMode('select');
      void this.previewTurntableTitan(this.menuScreens.getSelectedTitanId(), false);
      this.audioEngine.startBgm('menu');
    } else if (next === 'title' || next === 'campaign_map') {
      this.hudOverlay.setVisible(false);
      this.touchControls.setCombatActive(false);
      if (!this.titleBackdropLoaded) {
        void this.loadTitleArenaBackdrop();
      } else {
        this.applyTitleCameraFraming();
      }
      this.audioEngine.startBgm('menu');
    } else if (next === 'settings') {
      if (this.combatEngine.isPaused()) {
        // Keep match frozen in background
      }
    }

    this.menuScreens.setSaveProgress(this.saveManager.getProgress());
    this.menuScreens.showScreen(next);
  }

  private async previewTurntableTitan(titanId: TitanId, playSfx: boolean): Promise<void> {
    const titan = TITANS_BY_ID.get(titanId) ?? TITANS[0];
    this.sceneManager.setMode('select');
    await this.sceneManager.setTurntableTitan(titan);
    if (playSfx) {
      this.audioEngine.playRoar(titan.id);
    }
  }

  private async launchBattle(req: LaunchBattleRequest): Promise<void> {
    const token = ++this.matchLoadToken;
    this.showcaseModeActive = false;
    this.showcaseTickFn = null;
    this.activeLaunchReq = { ...req };
    this.matchOutcomeHandled = false;
    this.matchEndDelayTimer = 0;
    this.splashAssetsReady = false;
    this.splashAutoDeployTimer = 1.35;

    const stage = STAGES_BY_ID.get(req.stageId) ?? STAGES[0];
    const playerTitan = TITANS_BY_ID.get(req.playerTitanId) ?? TITANS[0];
    let cpuTitan = TITANS_BY_ID.get(req.cpuTitanId) ?? TITANS[1] ?? TITANS[0];
    let matchConfig: CombatMatchConfig;

    if (req.mode === 'campaign') {
      const existingRun = this.campaignController.getActiveRun();
      const targetStageIdx = req.campaignStageIndex ?? existingRun?.currentStageIndex ?? 0;

      if (
        !existingRun ||
        existingRun.playerTitanId !== playerTitan.id ||
        existingRun.difficulty !== req.difficulty ||
        existingRun.currentStageIndex !== targetStageIdx
      ) {
        const fresh = this.campaignController.startNewCampaign(playerTitan.id, req.difficulty);
        if (targetStageIdx > 0) {
          this.saveManager.saveCampaignRun({
            ...fresh,
            currentStageIndex: targetStageIdx,
          });
        }
      }
      const mission =
        this.campaignController.getCurrentMission() ??
        this.campaignController.getMissionForStage(targetStageIdx, playerTitan.id, req.difficulty);
      cpuTitan = mission.bossTitan;
      matchConfig = this.campaignController.createMatchConfig(mission, req.lightingVariant);
    } else {
      matchConfig = {
        mode: req.mode,
        playerTitan,
        cpuTitan,
        stage,
        difficulty: req.difficulty,
        lightingVariant: req.lightingVariant,
        aiTier: req.difficulty === 'hard' ? 6 : req.difficulty === 'easy' ? 2 : 4,
        matchDurationSec: req.mode === 'rampage' ? 90 : 180,
      };
    }

    this.activeMatchConfig = matchConfig;
    this.screen = 'vs_splash';
    this.hudOverlay.setVisible(false);
    this.touchControls.setCombatActive(false);
    this.vfxManager.clearAll();
    this.projectilesPool.clear();
    this.liveBeamIds.clear();

    this.menuScreens.showVsSplash({
      mode: matchConfig.mode,
      stage: matchConfig.stage,
      playerTitan: matchConfig.playerTitan,
      cpuTitan: matchConfig.cpuTitan,
      lightingVariant: matchConfig.lightingVariant ?? matchConfig.stage.defaultLighting,
      readyToSkip: false,
    });

    // Load 3D arena & both Titan GLBs asynchronously behind the VS Splash banner
    await this.sceneManager.loadStage(
      matchConfig.stage,
      matchConfig.lightingVariant ?? matchConfig.stage.defaultLighting,
    );
    if (token !== this.matchLoadToken) return;

    await this.sceneManager.spawnTitans(matchConfig.playerTitan, matchConfig.cpuTitan);
    if (token !== this.matchLoadToken) return;

    const initialSnapshot = this.combatEngine.startMatch(matchConfig);
    this.sceneManager.setMode('match');
    this.sceneManager.syncMatchState(initialSnapshot, 1 / 60, {
      buildings: this.combatEngine.getBuildings(),
      military: this.combatEngine.getMilitaryUnits(),
      pickups: this.combatEngine.getPickups(),
    });

    this.titleBackdropLoaded = false;
    this.splashAssetsReady = true;
    this.menuScreens.setVsSplashReady();
  }

  private enterCombatFromSplash(): void {
    if (!this.activeMatchConfig) return;
    this.screen = 'combat';
    this.menuScreens.showScreen('combat');
    this.hudOverlay.resetMatchState();
    this.hudOverlay.setVisible(true);
    this.touchControls.reset();
    this.touchControls.setCombatActive(true);
    this.combatEngine.setPaused(false);

    const isBossTrack =
      this.activeMatchConfig.stage.campaignOrder >= 6 ||
      this.activeMatchConfig.cpuTitan.id === 'tridrako_prime' ||
      Boolean(this.activeMatchConfig.isFinalBossOmega);
    this.audioEngine.startBgm(isBossTrack ? 'boss' : 'battle');
    this.audioEngine.playRoar(this.activeMatchConfig.playerTitan.id);
  }

  private pauseCombat(): void {
    if (this.screen !== 'combat') return;
    this.combatEngine.setPaused(true);
    this.touchControls.setCombatActive(false);
    this.screen = 'pause';
    this.menuScreens.showScreen('pause');
    this.audioEngine.playUiClick();
  }

  private resumeCombat(): void {
    if (this.screen !== 'pause' && this.screen !== 'settings') return;
    this.moveListModal.close();
    this.combatEngine.setPaused(false);
    this.screen = 'combat';
    this.menuScreens.showScreen('combat');
    this.touchControls.reset();
    this.touchControls.setCombatActive(true);
    this.audioEngine.playUiClick();
  }

  private exitMatchToTitle(): void {
    this.moveListModal.close();
    this.combatEngine.setPaused(true);
    this.vfxManager.clearAll();
    this.projectilesPool.clear();
    this.liveBeamIds.clear();
    this.hudOverlay.setVisible(false);
    this.touchControls.setCombatActive(false);
    this.titleBackdropLoaded = false;
    this.navigateTo('title');
  }

  private applyUserSettings(partial: Partial<UserSettings>): void {
    const updated = this.saveManager.updateSettings(partial);
    this.applyAllSettings(updated);
    this.menuScreens.setSaveProgress(this.saveManager.getProgress());
  }

  private applyAllSettings(settings: UserSettings): void {
    this.audioEngine.applySettings(settings);
    this.sceneManager.setGraphicsQuality(settings.graphicsQuality);
    this.touchControls.applySettings(settings);
    this.hudOverlay.applySettings(settings);
    this.moveListModal.setLanguage(settings.language);
  }

  // ==========================================================================
  // Main 60 FPS Game Loop
  // ==========================================================================

  private tick(now: number): void {
    this.rafId = requestAnimationFrame((t) => this.tick(t));
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    if (this.showcaseModeActive) {
      this.showcaseTickFn?.(dt);
      this.vfxManager.update(dt);
      this.sceneManager.render(dt);
      return;
    }

    if (this.screen === 'vs_splash' && this.splashAssetsReady) {
      this.splashAutoDeployTimer -= dt;
      if (this.splashAutoDeployTimer <= 0) {
        this.enterCombatFromSplash();
      }
    }

    if (this.screen === 'combat' && this.activeMatchConfig) {
      const input = this.touchControls.sample();
      if (input.pausePressed) {
        if (this.moveListModal.isOpen()) {
          this.moveListModal.close();
        } else {
          this.pauseCombat();
        }
      } else {
        const camFwd = this.sceneManager.getArenaCamera().getForwardXZ(this.scratchCamFwd);
        const stepResult = this.combatEngine.step(dt, input, {
          cameraForward: { x: camFwd.x, z: camFwd.z },
          fps: this.sceneManager.getFps(),
        });

        const { snapshot, events } = stepResult;

        this.sceneManager.syncMatchState(snapshot, dt, {
          buildings: this.combatEngine.getBuildings(),
          military: this.combatEngine.getMilitaryUnits(),
          pickups: this.combatEngine.getPickups(),
        });

        this.handleCombatEvents(events, snapshot);
        this.syncContinuousCombatVfx(snapshot);

        this.hudOverlay.update(snapshot, dt);
        this.touchControls.updateContext(snapshot, this.activeMatchConfig.playerTitan);

        this.checkMatchCompletion(snapshot.phase, dt);
      }
    }

    this.vfxManager.update(dt);
    this.sceneManager.render(dt);
  }

  private checkMatchCompletion(phase: CombatPhase, dt: number): void {
    if (this.matchOutcomeHandled) return;
    if (phase !== 'victory' && phase !== 'defeat') return;

    this.matchEndDelayTimer += dt;
    if (this.matchEndDelayTimer < 2.2) return;

    this.matchOutcomeHandled = true;
    this.touchControls.setCombatActive(false);

    const stats = this.combatEngine.getMatchStats();
    const cfg = this.activeMatchConfig!;
    let summary: MatchResultSummary;

    if (cfg.mode === 'campaign') {
      const runBefore = this.campaignController.getActiveRun();
      const stageIdxBefore = runBefore?.currentStageIndex ?? 0;

      if (stats.won) {
        const sc = this.campaignController.completeCurrentStage(stats);
        summary = {
          victory: true,
          mode: 'campaign',
          stageId: stats.stageId,
          playerTitanId: stats.playerTitanId,
          cpuTitanId: stats.cpuTitanId,
          rank: sc.rank,
          score: sc.score,
          damageDealt: stats.damageDealt,
          remainingHpPct: Math.round(stats.playerHpRatio * 100),
          destructionPct: stats.destructionPct,
          maxCombo: stats.maxCombo,
          elapsedSec: stats.matchElapsedSec,
          milestonePointsEarned: sc.totalMpEarned,
          newlyUnlockedTitans: sc.newlyUnlockedTitans,
          newlyUnlockedStages: sc.newlyUnlockedStages,
          archiveCoreFound: sc.archiveCoreNewlyFound,
          campaignStageIndex: stageIdxBefore,
          campaignCompleted: sc.campaignCleared,
        };
      } else {
        const defeat = this.campaignController.handleCampaignDefeat(stats);
        summary = {
          victory: false,
          mode: 'campaign',
          stageId: stats.stageId,
          playerTitanId: stats.playerTitanId,
          cpuTitanId: stats.cpuTitanId,
          rank: defeat.scorecard.rank,
          score: defeat.scorecard.score,
          damageDealt: stats.damageDealt,
          remainingHpPct: 0,
          destructionPct: stats.destructionPct,
          maxCombo: stats.maxCombo,
          elapsedSec: stats.matchElapsedSec,
          milestonePointsEarned: defeat.scorecard.totalMpEarned,
          newlyUnlockedTitans: [],
          newlyUnlockedStages: [],
          archiveCoreFound: false,
          campaignStageIndex: stageIdxBefore,
          continuesRemaining: defeat.unlimitedContinues ? 99 : defeat.continuesRemaining,
        };
      }
    } else {
      const sc = this.campaignController.evaluateNonCampaignMatch(stats, cfg.difficulty);
      summary = {
        victory: stats.won,
        mode: cfg.mode,
        stageId: stats.stageId,
        playerTitanId: stats.playerTitanId,
        cpuTitanId: stats.cpuTitanId,
        rank: sc.rank,
        score: sc.score,
        damageDealt: stats.damageDealt,
        remainingHpPct: Math.round(stats.playerHpRatio * 100),
        destructionPct: stats.destructionPct,
        maxCombo: stats.maxCombo,
        elapsedSec: stats.matchElapsedSec,
        milestonePointsEarned: sc.totalMpEarned,
        newlyUnlockedTitans: [],
        newlyUnlockedStages: [],
        archiveCoreFound: false,
      };
    }

    this.menuScreens.setSaveProgress(this.saveManager.getProgress());
    this.screen = summary.campaignCompleted
      ? 'campaign_ending'
      : summary.victory
        ? 'victory'
        : 'defeat';
    this.menuScreens.showMatchResult(summary);
    this.audioEngine.startBgm('menu');
  }

  // ==========================================================================
  // CombatEvent -> VFX / Audio / SceneManager / HUD Routing (All 24 Event Types)
  // ==========================================================================

  private handleCombatEvents(events: readonly CombatEvent[], snapshot: MatchSnapshot): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'footstep':
          this.vfxManager.spawnFootstepDust(ev.position);
          this.audioEngine.playFootstep();
          if (ev.heavy || ev.weightRank >= 4) {
            this.sceneManager.addCameraShake(ev.heavy ? 0.14 : 0.06);
          }
          break;

        case 'attack_swing':
          this.audioEngine.playSwing();
          break;

        case 'hit': {
          this.vfxManager.spawnHitBurst(ev.position, ev.damageType, ev.heavy);
          this.audioEngine.playHit(ev.damageType, ev.heavy);
          const defRig = this.sceneManager.getTitanRig(ev.defender);
          defRig?.triggerHitFlash(ev.damageType, ev.heavy ? 0.16 : 0.11);

          const isCrash = ev.moveId === 'building_crash' || ev.moveId === 'building_throw';
          this.sceneManager.addCameraShake(
            ev.guardBreak ? 0.55 : isCrash ? 0.48 : ev.heavy ? 0.34 : 0.14,
          );

          const projected = this.projectToScreen(ev.position);
          if (projected) {
            let tag: string | undefined;
            if (ev.guardBreak) tag = 'GUARD BREAK!';
            else if (ev.moveId === 'building_crash') tag = 'CRASH BONUS!';
            else if (ev.moveId === 'building_throw') tag = 'BLDG IMPACT!';
            else if (ev.resistanceMultiplier <= 0.85) tag = 'RESIST';
            else if (ev.resistanceMultiplier >= 1.12) tag = 'WEAK!';
            this.hudOverlay.spawnDamageNumber(
              projected.x,
              projected.y,
              ev.damage,
              ev.damageType,
              tag,
            );
          }
          if (ev.guardBreak) {
            this.hudOverlay.showCallout('GUARD BREAK!', '#FF8C24', 1.4);
          }
          break;
        }

        case 'parry':
          this.vfxManager.spawnBlockSpark(ev.position, true);
          this.audioEngine.playParry();
          this.sceneManager.addCameraShake(0.32);
          this.hudOverlay.showCallout('⚡ PERFECT PARRY!', '#38E4FF', 1.3);
          break;

        case 'block':
          this.vfxManager.spawnBlockSpark(ev.position, false);
          this.audioEngine.playBlock();
          this.sceneManager.addCameraShake(ev.fortressGuard ? 0.16 : 0.08);
          break;

        case 'grab':
          this.audioEngine.playGrab();
          this.vfxManager.spawnShockwave(ev.position, '#2CE59B', 3.4);
          break;

        case 'throw':
          this.audioEngine.playThrow();
          this.sceneManager.addCameraShake(0.24);
          break;

        case 'building_damaged':
          this.vfxManager.spawnBuildingDamage(ev.position, ev.isLandmark ? 3.2 : 2.2);
          this.sceneManager.addCameraShake(0.18);
          break;

        case 'building_collapsed':
          this.vfxManager.spawnBuildingCollapse(ev.position, Math.max(2.6, ev.radius));
          this.audioEngine.playBuildingCollapse();
          if (ev.explosive) {
            this.vfxManager.spawnExplosion(ev.position, 1.55, '#FF6B22');
            this.audioEngine.playExplosion();
          }
          this.sceneManager.addCameraShake(ev.isLandmark ? 0.78 : ev.explosive ? 0.65 : 0.48);
          break;

        case 'beam_start':
          this.audioEngine.playBeamStart(ev.isMech);
          this.vfxManager.spawnShockwave(ev.origin, ev.colorHex, 2.8);
          this.sceneManager.addCameraShake(0.18);
          break;

        case 'beam_tick':
          if (ev.hitTarget) {
            this.vfxManager.spawnHitBurst(ev.target, 'energy', false);
          }
          break;

        case 'beam_end':
          this.deactivateSlotBeams(ev.slot);
          break;

        case 'beam_clash_start':
          this.audioEngine.playBeamStart(true);
          this.sceneManager.addCameraShake(0.5);
          this.hudOverlay.showCallout('⚡ BEAM CLASH! MASH ATTACK / BEAM!', '#FFD447', 2.0);
          break;

        case 'beam_clash_win':
          this.vfxManager.spawnExplosion(ev.explosionPoint, 2.3, ev.colorHex);
          this.vfxManager.spawnShockwave(ev.explosionPoint, ev.colorHex, 11.5);
          this.audioEngine.playBeamClashWin();
          this.sceneManager.addCameraShake(0.95);
          this.hudOverlay.showCallout(
            ev.winner === 'player' ? '★ BEAM CLASH VICTORY!' : 'BEAM CLASH OVERPOWERED!',
            ev.colorHex,
            1.8,
          );
          break;

        case 'rage_activate':
          this.vfxManager.spawnRageBurst(ev.position, ev.colorHex);
          this.audioEngine.playRageActivate();
          this.sceneManager.addCameraShake(0.45);
          this.hudOverlay.showCallout('🔥 RAGE OVERDRIVE!', ev.colorHex, 1.5);
          break;

        case 'ultimate_trigger':
          if (ev.phase === 'start') {
            this.audioEngine.playRageActivate();
            this.audioEngine.playRoar(ev.titanId);
            this.vfxManager.spawnRageBurst(ev.position, ev.colorHex);
            this.sceneManager.addCameraShake(0.6);
            this.hudOverlay.showCallout(`★ ${ev.name.toUpperCase()}!`, ev.colorHex, 2.1);
          } else if (ev.phase === 'impact') {
            this.vfxManager.spawnExplosion(ev.targetPosition, 2.3, ev.colorHex);
            this.vfxManager.spawnShockwave(ev.targetPosition, ev.colorHex, Math.max(7.5, ev.radius));
            this.audioEngine.playExplosion();
            this.sceneManager.addCameraShake(1.0);
          }
          break;

        case 'kj_split_start':
          this.audioEngine.playKjSplit();
          this.vfxManager.spawnShockwave(ev.position, ev.colorHex, 6.2);
          this.sceneManager.addCameraShake(0.4);
          break;

        case 'kj_split_end':
          this.vfxManager.spawnExplosion(ev.targetPosition, 2.35, ev.colorHex);
          this.vfxManager.spawnShockwave(ev.targetPosition, ev.colorHex, 11.5);
          this.audioEngine.playExplosion();
          this.sceneManager.addCameraShake(1.0);
          break;

        case 'military_fire': {
          const boltColor =
            ev.element === 'cryo'
              ? '#74F6FF'
              : ev.element === 'electric'
                ? '#28F0FF'
                : '#FFAA33';
          this.vfxManager.spawnMaserBolt(ev.origin, ev.target, boltColor);
          if (ev.unitType === 'ion_maser' || ev.unitType === 'cryo_tank') {
            this.audioEngine.playMaserFire();
          }
          break;
        }

        case 'military_destroyed':
          this.vfxManager.spawnExplosion(ev.position, 0.85, '#FF7A22');
          this.audioEngine.playExplosion();
          this.sceneManager.addCameraShake(0.18);
          break;

        case 'pickup_spawn':
          this.vfxManager.spawnShockwave(ev.position, PICKUP_COLORS[ev.pickupType], 2.8);
          break;

        case 'pickup_collect':
          this.vfxManager.spawnPickupCollect(ev.position, PICKUP_COLORS[ev.pickupType]);
          this.audioEngine.playPickup();
          break;

        case 'ko':
          this.vfxManager.spawnExplosion(ev.position, 2.1, '#FFD447');
          this.vfxManager.spawnShockwave(ev.position, '#FFFFFF', 10.5);
          this.audioEngine.playKo();
          this.sceneManager.addCameraShake(1.0);
          this.hudOverlay.showCallout(
            ev.winner === 'player' ? '★ K.O.! VICTORY!' : 'K.O.!',
            '#FFD447',
            2.2,
          );
          break;

        case 'roar':
          this.audioEngine.playRoar(ev.titanId);
          if (ev.reason === 'phase2') {
            this.vfxManager.spawnRageBurst(ev.position, '#FFE047');
            this.sceneManager.addCameraShake(0.68);
          }
          break;
      }
    }

    // Keep unused snapshot reference clean if needed for future hooks
    void snapshot;
  }

  private deactivateSlotBeams(slot: FighterSlot): void {
    for (let i = 0; i < 3; i++) {
      const id = `${slot}_beam_${i}`;
      if (this.liveBeamIds.has(id)) {
        this.vfxManager.setBeam(id, false);
        this.liveBeamIds.delete(id);
      }
    }
  }

  private syncContinuousCombatVfx(snapshot: MatchSnapshot): void {
    const beams = this.combatEngine.getActiveBeams();
    const activeNow = new Set<string>();
    let quadActive = false;

    for (const beam of beams) {
      const rig = this.sceneManager.getTitanRig(beam.slot);

      // Aureus-07 4-module Quad-Module Separation Barrage convergent golden beams
      if (beam.titanId === 'aureus_07' && beam.quadOrigins && beam.quadOrigins.length >= 4) {
        const podOrigins = rig ? rig.getKjUnitWorldPositions() : beam.quadOrigins;
        this.vfxManager.setQuadBarrageBeams(true, podOrigins, beam.target, beam.colorHex);
        quadActive = true;
        continue;
      }

      // Standard single beam OR Tridrako Prime triple-head lightning beams
      const origins = rig ? rig.getBeamOriginWorldPositions() : [beam.origin];
      const beamTarget = snapshot.beamClash.active ? snapshot.beamClash.clashPoint : beam.target;

      for (let i = 0; i < origins.length; i++) {
        const id = `${beam.slot}_beam_${i}`;
        activeNow.add(id);
        this.liveBeamIds.add(id);
        this.vfxManager.setBeam(id, true, origins[i], beamTarget, beam.colorHex, beam.style);
      }
    }

    for (const id of Array.from(this.liveBeamIds)) {
      if (!activeNow.has(id)) {
        this.vfxManager.setBeam(id, false);
        this.liveBeamIds.delete(id);
      }
    }

    if (!quadActive) {
      this.vfxManager.setQuadBarrageBeams(false, [], { x: 0, y: 0, z: 0 });
    }

    // Beam Clash colliding plasma singularity orb
    const clash = snapshot.beamClash;
    this.vfxManager.setBeamClash(
      clash.active,
      clash.clashPoint,
      clash.playerColorHex,
      clash.cpuColorHex,
      clash.balance,
    );

    // Rage Overdrive auras
    for (const slot of ['player', 'cpu'] as FighterSlot[]) {
      const f = slot === 'player' ? snapshot.player : snapshot.cpu;
      const cfg = TITANS_BY_ID.get(f.titanId);
      const raging = f.rageActiveTimer > 0 || f.action === 'rage_ultimate';
      this.vfxManager.setRageAura(
        slot,
        raging,
        { x: f.position.x, y: f.position.y + 0.3, z: f.position.z },
        cfg?.accentColorHex ?? '#FFD447',
        (cfg?.colliderRadiusUnits ?? 1.7) * 1.15,
      );
    }

    // Active projectiles & Aurelia Sky-Guardian ally
    const aurelia = this.combatEngine.getAureliaState();
    this.projectilesPool.sync(
      this.combatEngine.getActiveProjectiles(),
      this.vfxManager,
      aurelia ? aurelia.position : null,
      snapshot.matchElapsedSec,
    );

    // Stage Hazard visual telegraph pulse
    const hazard = this.combatEngine.getActiveHazard();
    const stageBuilder = this.sceneManager.getStageBuilder();
    if (hazard.telegraphing || hazard.active) {
      stageBuilder.setHazardTelegraph(0, hazard.active ? 1.0 : 0.75);
      if (hazard.active && Math.random() < 0.25) {
        this.vfxManager.spawnExplosion(
          hazard.position,
          0.9,
          hazard.element === 'electric' ? '#58E4FF' : '#FF661A',
        );
      }
    } else {
      stageBuilder.setHazardTelegraph(0, 0);
    }
  }

  private projectToScreen(worldPos: Vec3): { x: number; y: number } | null {
    const cam = this.sceneManager.getCamera();
    this.scratchVec.set(worldPos.x, worldPos.y + 1.4, worldPos.z).project(cam);
    if (this.scratchVec.z > 1) return null;
    const w = window.innerWidth;
    const h = window.innerHeight;
    return {
      x: (this.scratchVec.x * 0.5 + 0.5) * w,
      y: (-this.scratchVec.y * 0.5 + 0.5) * h,
    };
  }

  // ==========================================================================
  // Deterministic ?showcase=<shot> Mode (6 Commercial README Screenshots)
  // ==========================================================================

  private primeHudForShowcase(snap: MatchSnapshot, playerTitan: TitanConfig): void {
    this.hudOverlay.resetMatchState();
    this.hudOverlay.setVisible(true);
    // Ease delayed red damage trail down to a crisp recent-combo chunk right behind current HP
    for (let i = 0; i < 8; i++) {
      this.hudOverlay.update(snap, 0.08);
    }
    this.touchControls.setCombatActive(true);
    this.touchControls.setForceTouchVisible(true);
    this.touchControls.updateContext(snap, playerTitan);
  }

  private normalizeShowcaseShot(raw: string): string {
    const key = raw.trim().toLowerCase();
    const aliases: Record<string, string> = {
      '01_hero_title_clash': 'hero',
      '02_atomic_breath_beam': 'beam_clash',
      '03_aureus_solar_special': 'king_joe_ult',
      '04_building_throw_destruction': 'destruction',
      '05_character_select_turntable': 'character_select',
      '06_mobile_hud_combat': 'mobile_hud',
    };
    return aliases[key] ?? key;
  }

  private async runShowcaseShot(rawShot: string): Promise<void> {
    window.__SHOWCASE_READY__ = false;
    const shot = this.normalizeShowcaseShot(rawShot);
    this.showcaseModeActive = true;
    this.showcaseTickFn = null;
    this.vfxManager.clearAll();
    this.projectilesPool.clear();
    this.liveBeamIds.clear();
    this.hudOverlay.setVisible(false);
    this.touchControls.setCombatActive(false);
    this.touchControls.setForceTouchVisible(false);
    this.menuScreens.showScreen('combat');
    this.sceneManager.setGraphicsQuality('high');

    if (shot === 'character_select') {
      const aureus = TITANS_BY_ID.get('aureus_07') ?? TITANS[1];
      this.saveManager.setUnlockAllPreview(true);
      this.menuScreens.setSaveProgress(this.saveManager.getProgress());
      this.menuScreens.setSelectedTitanId(aureus.id);
      this.sceneManager.setMode('select');
      const rig = await this.sceneManager.setTurntableTitan(aureus);
      rig.seekClip('Roar', 0.42, true);
      rig.setEmissiveBoost(0.85);
      this.screen = 'versus_setup';
      this.menuScreens.showScreen('versus_setup');
      // Shift camera slightly so Aureus-07 sits heroically in left-center studio frame
      this.sceneManager.getArenaCamera().setTurntableTarget(
        { x: 1.4, y: 2.85, z: 0 },
        10.2,
        3.25,
        40,
        0.48,
      );
      this.showcaseTickFn = (dt) => {
        rig.update(dt * 0.25);
      };
    } else if (shot === 'hero') {
      // Shot 1: Tokyo Harbor Night — Atomic Rex cyan beam vs Aureus-07 golden beam w/ Tokyo Tower (clean cinematic, no HUD)
      const stage = STAGES_BY_ID.get('tokyo_harbor') ?? STAGES[2];
      const rex = TITANS_BY_ID.get('atomic_rex')!;
      const aureus = TITANS_BY_ID.get('aureus_07')!;
      await this.sceneManager.loadStage(stage, 'night');
      const { player, cpu } = await this.sceneManager.spawnTitans(rex, aureus);
      this.sceneManager.setMode('showcase');

      const p1Pos: Vec3 = { x: -7.2, y: 0, z: 3.4 };
      const p2Pos: Vec3 = { x: 7.2, y: 0, z: -2.4 };
      player.setTransform(p1Pos, Math.atan2(p2Pos.x - p1Pos.x, p2Pos.z - p1Pos.z));
      cpu.setTransform(p2Pos, Math.atan2(p1Pos.x - p2Pos.x, p1Pos.z - p2Pos.z));
      player.seekClip('BeamFire', 0.5, true);
      cpu.seekClip('BeamFire', 0.5, true);
      player.setEmissiveBoost(1.5, '#38E4FF');
      cpu.setEmissiveBoost(1.45, '#FFD447');

      const orig1 = player.getSocketWorldPosition('Socket_BeamOrigin');
      const orig2 = cpu.getSocketWorldPosition('Socket_BeamOrigin');
      const clashPt: Vec3 = {
        x: (orig1.x + orig2.x) * 0.5 + 0.4,
        y: (orig1.y + orig2.y) * 0.5 - 0.1,
        z: (orig1.z + orig2.z) * 0.5,
      };

      this.vfxManager.setBeam('hero_p1', true, orig1, clashPt, '#38E4FF', 'atomic_helix');
      this.vfxManager.setBeam('hero_p2', true, orig2, clashPt, '#FFD447', 'solar_rings');
      this.vfxManager.setBeamClash(true, clashPt, '#38E4FF', '#FFD447', 0.08);
      this.vfxManager.spawnExplosion({ x: -11.5, y: 1.5, z: -5.5 }, 1.25, '#FF7A22');
      this.vfxManager.spawnBuildingCollapse({ x: 12.2, y: 0.4, z: 4.0 }, 2.6);
      this.vfxManager.spawnShockwave(p1Pos, '#38E4FF', 5.2);
      this.vfxManager.spawnShockwave(p2Pos, '#FFD447', 5.2);

      // Dramatic heroic low-angle framing catching both Titans, beams, skyscrapers, and Tokyo Tower!
      this.sceneManager.setFixedShowcaseShot({ x: -0.6, y: 4.9, z: 19.6 }, { x: 0.0, y: 3.4, z: -3.5 }, 44);

      this.showcaseTickFn = (dt) => {
        this.sceneManager.getStageBuilder().update(dt);
      };
    } else if (shot === 'mobile_hud') {
      // Shot 2: Osaka Citadel Sunset — Live combat Atomic Rex vs Aureus-07 + full DAMM HUD + combo + mobile touch controls
      const stage = STAGES_BY_ID.get('osaka_citadel') ?? STAGES[1];
      const rex = TITANS_BY_ID.get('atomic_rex')!;
      const aureus = TITANS_BY_ID.get('aureus_07')!;
      await this.sceneManager.loadStage(stage, 'sunset');
      const { player, cpu } = await this.sceneManager.spawnTitans(rex, aureus);
      this.sceneManager.setMode('showcase');

      const snap = this.combatEngine.startMatch({
        mode: 'campaign',
        playerTitan: rex,
        cpuTitan: aureus,
        stage,
        difficulty: 'normal',
        lightingVariant: 'sunset',
        skipIntro: true,
      });

      const p1Pos: Vec3 = { x: -3.2, y: 0, z: 3.2 };
      const p2Pos: Vec3 = { x: 2.6, y: 0, z: -1.6 };
      player.setTransform(p1Pos, Math.atan2(p2Pos.x - p1Pos.x, p2Pos.z - p1Pos.z));
      cpu.setTransform(p2Pos, Math.atan2(p1Pos.x - p2Pos.x, p1Pos.z - p2Pos.z));
      player.seekClip('AttackHeavy', 0.48, true);
      cpu.seekClip('HitReact', 0.35, true);
      player.setEmissiveBoost(1.4, '#38E4FF');
      cpu.triggerHitFlash('blunt', 0.6);

      // Show collapsed building + battle damage around Osaka Citadel
      const stageBuilder = this.sceneManager.getStageBuilder();
      stageBuilder.setBuildingState('osaka_hist_3', 'rubble', 1);
      stageBuilder.setBuildingState('osaka_silo_1', 'rubble', 1);
      stageBuilder.setBuildingState('osaka_hist_1', 'damaged', 0);

      const impactPt: Vec3 = { x: 1.4, y: 3.1, z: -0.4 };
      this.vfxManager.spawnHitBurst(impactPt, 'blunt', true);
      this.vfxManager.spawnExplosion({ x: -7.8, y: 1.2, z: -3.6 }, 1.35, '#FF6B22');
      this.vfxManager.spawnBuildingCollapse({ x: -12.5, y: 0.4, z: 3.5 }, 2.8);
      this.vfxManager.spawnShockwave(p2Pos, '#38E4FF', 6.4);
      this.vfxManager.setRageAura('player', true, p1Pos, '#38E4FF', 2.0);

      this.sceneManager.setFixedShowcaseShot({ x: -4.2, y: 5.0, z: 15.6 }, { x: 0.2, y: 2.9, z: -1.5 }, 45);

      // Populate live DAMM HUD & forced mobile touch controls!
      snap.player.hp = 920;
      snap.player.energy = 86;
      snap.player.rage = 100;
      snap.player.rageActiveTimer = 9.5;
      snap.cpu.hp = 740;
      snap.cpu.energy = 62;
      snap.cpu.rage = 58;
      snap.cpu.hitFlashTimer = 0.2;
      snap.matchTimeRemainingSec = 142;
      snap.destructionPct = 38;
      snap.score = 4850;
      snap.militaryActiveCount = 3;
      snap.nearbyContextAction = 'lift_building';
      snap.activeCombos = { playerHits: 6, cpuHits: 0 };
      snap.bannerAlert = null;

      this.screen = 'combat';
      this.primeHudForShowcase(snap, rex);

      this.showcaseTickFn = (dt) => {
        this.sceneManager.getStageBuilder().update(dt);
      };
    } else if (shot === 'king_joe_ult') {
      // Shot 3: Thames Embankment Night — Aureus-07 Quad-Module Separation Barrage onto Carapax + Mobile HUD
      const stage = STAGES_BY_ID.get('thames_night') ?? STAGES[5];
      const aureus = TITANS_BY_ID.get('aureus_07')!;
      const carapax = TITANS_BY_ID.get('carapax')!;
      await this.sceneManager.loadStage(stage, 'night');
      const { player, cpu } = await this.sceneManager.spawnTitans(aureus, carapax);
      this.sceneManager.setMode('showcase');

      const snap = this.combatEngine.startMatch({
        mode: 'versus',
        playerTitan: aureus,
        cpuTitan: carapax,
        stage,
        difficulty: 'normal',
        lightingVariant: 'night',
        skipIntro: true,
      });

      const p1Pos: Vec3 = { x: -4.2, y: 0, z: 3.4 };
      const p2Pos: Vec3 = { x: 3.8, y: 0, z: -2.4 };
      player.setTransform(p1Pos, Math.atan2(p2Pos.x - p1Pos.x, p2Pos.z - p1Pos.z));
      cpu.setTransform(p2Pos, Math.atan2(p1Pos.x - p2Pos.x, p1Pos.z - p2Pos.z));
      player.seekClip('RageUltimate', 0.48, true);
      player.setSplitProgress(1.0, 1.35, p2Pos);
      player.setEmissiveBoost(1.55, '#FFD447');
      player.update(0.016);

      cpu.seekClip('HitReact', 0.5, true);
      cpu.triggerHitFlash('energy', 0.7);
      cpu.update(0.016);

      const podOrigins = player.getKjUnitWorldPositions();
      const targetCenter = cpu.getSocketWorldPosition('Socket_HitCenter');

      this.vfxManager.setQuadBarrageBeams(true, podOrigins, targetCenter, '#FFD447');
      this.vfxManager.spawnExplosion(targetCenter, 1.3, '#FFD447');
      this.vfxManager.spawnShockwave(p2Pos, '#38E4FF', 7.5);
      this.vfxManager.spawnShockwave(p2Pos, '#FFD447', 5.2);
      this.vfxManager.spawnBuildingCollapse({ x: -13.2, y: 0.4, z: -8.0 }, 2.5);

      this.sceneManager.setFixedShowcaseShot({ x: -2.2, y: 7.4, z: 20.5 }, { x: 1.2, y: 3.4, z: -1.8 }, 46);

      snap.player.hp = 1120;
      snap.player.energy = 74;
      snap.player.rage = 100;
      snap.player.rageActiveTimer = 11.2;
      snap.cpu.hp = 410;
      snap.cpu.energy = 48;
      snap.cpu.rage = 78;
      snap.cpu.hitFlashTimer = 0.25;
      snap.matchTimeRemainingSec = 116;
      snap.destructionPct = 54;
      snap.score = 7240;
      snap.nearbyContextAction = 'grab_enemy';
      snap.activeCombos = { playerHits: 9, cpuHits: 0 };
      snap.bannerAlert = {
        text: '★ QUAD-MODULE SEPARATION BARRAGE! ★',
        accentHex: '#FFD447',
        remainingSec: 5,
      };

      this.screen = 'combat';
      this.primeHudForShowcase(snap, aureus);

      this.showcaseTickFn = (dt) => {
        this.sceneManager.getStageBuilder().update(dt);
      };
    } else if (shot === 'beam_clash') {
      // Shot 4: Xylar Orbital Mothership — Atomic Rex vs Final Boss Tridrako Prime roaring Beam Clash + Clash Meter
      const stage = STAGES_BY_ID.get('xylar_mothership') ?? STAGES[6];
      const rex = TITANS_BY_ID.get('atomic_rex')!;
      const tridrako = TITANS_BY_ID.get('tridrako_prime')!;
      await this.sceneManager.loadStage(stage, 'space');
      const { player, cpu } = await this.sceneManager.spawnTitans(rex, tridrako);
      this.sceneManager.setMode('showcase');

      const snap = this.combatEngine.startMatch({
        mode: 'campaign',
        playerTitan: rex,
        cpuTitan: tridrako,
        stage,
        difficulty: 'hard',
        lightingVariant: 'space',
        isCampaignBoss: true,
        skipIntro: true,
      });

      const p1Pos: Vec3 = { x: -8.6, y: 0, z: 2.2 };
      const p2Pos: Vec3 = { x: 8.6, y: 0, z: -2.2 };
      player.setTransform(p1Pos, Math.atan2(p2Pos.x - p1Pos.x, p2Pos.z - p1Pos.z));
      cpu.setTransform(p2Pos, Math.atan2(p1Pos.x - p2Pos.x, p1Pos.z - p2Pos.z));
      player.seekClip('BeamFire', 0.5, true);
      cpu.seekClip('BeamFire', 0.5, true);
      player.setEmissiveBoost(1.55, '#38E4FF');
      cpu.setEmissiveBoost(1.5, '#FFE047');

      const rexOrigin = player.getSocketWorldPosition('Socket_BeamOrigin');
      const triOrigins = cpu.getBeamOriginWorldPositions();
      const clashPt: Vec3 = {
        x: 0.5,
        y: Math.max(3.6, (rexOrigin.y + triOrigins[0].y) * 0.5),
        z: 0,
      };

      this.vfxManager.setBeam('clash_rex', true, rexOrigin, clashPt, '#38E4FF', 'atomic_helix');
      for (let i = 0; i < triOrigins.length; i++) {
        this.vfxManager.setBeam(
          `clash_tri_${i}`,
          true,
          triOrigins[i],
          clashPt,
          '#FFE047',
          'triple_gravity',
        );
      }
      this.vfxManager.setBeamClash(true, clashPt, '#38E4FF', '#FFE047', 0.14);
      this.vfxManager.spawnShockwave(p1Pos, '#38E4FF', 5.8);
      this.vfxManager.spawnShockwave(p2Pos, '#FFE047', 7.2);

      // Dramatic perpendicular side-track angle framing both combatants + colliding beams + Earth curvature!
      this.sceneManager.setFixedShowcaseShot({ x: -0.4, y: 5.2, z: 21.8 }, { x: 0.4, y: 4.1, z: -1.5 }, 45);

      snap.player.hp = 815;
      snap.player.energy = 64;
      snap.player.rage = 88;
      snap.cpu.hp = 920;
      snap.cpu.maxHp = tridrako.bossHp;
      snap.cpu.energy = 58;
      snap.cpu.rage = 92;
      snap.matchTimeRemainingSec = 104;
      snap.destructionPct = 46;
      snap.beamClash = {
        active: true,
        elapsedSec: 2.1,
        durationSec: 5.0,
        balance: 0.16,
        playerTaps: 19,
        cpuPowerRate: 5.2,
        clashPoint: clashPt,
        playerColorHex: '#38E4FF',
        cpuColorHex: '#FFE047',
      };
      snap.bannerAlert = null;

      this.screen = 'combat';
      this.primeHudForShowcase(snap, rex);

      this.showcaseTickFn = (dt) => {
        this.sceneManager.getStageBuilder().update(dt);
      };
    } else if (shot === 'destruction') {
      // Shot 6: Golden Strait — Aegis-Mech Mk.II vs Abyssor amidst collapsing skyscrapers, rubble, GTDC helis & Ion-Maser beams!
      const stage = STAGES_BY_ID.get('golden_strait') ?? STAGES[4];
      const aegis = TITANS_BY_ID.get('aegis_mech')!;
      const abyssor = TITANS_BY_ID.get('abyssor')!;
      await this.sceneManager.loadStage(stage, 'sunset');
      const { player, cpu } = await this.sceneManager.spawnTitans(aegis, abyssor);
      this.sceneManager.setMode('showcase');

      const snap = this.combatEngine.startMatch({
        mode: 'rampage',
        playerTitan: aegis,
        cpuTitan: abyssor,
        stage,
        difficulty: 'normal',
        lightingVariant: 'sunset',
        skipIntro: true,
      });

      const p1Pos: Vec3 = { x: -4.8, y: 0, z: 4.0 };
      const p2Pos: Vec3 = { x: 5.4, y: 0, z: -2.2 };
      player.setTransform(p1Pos, Math.atan2(p2Pos.x - p1Pos.x, p2Pos.z - p1Pos.z));
      cpu.setTransform(p2Pos, Math.atan2(p1Pos.x - p2Pos.x, p1Pos.z - p2Pos.z));
      player.seekClip('BeamFire', 0.45, true);
      cpu.seekClip('AttackHeavy', 0.4, true);
      player.setEmissiveBoost(1.45, '#5CB8FF');
      cpu.setEmissiveBoost(1.4, '#E038FF');

      const stageBuilder = this.sceneManager.getStageBuilder();
      const bldgs: readonly BuildingInstance[] = this.combatEngine.getBuildings();
      if (bldgs.length >= 6) {
        stageBuilder.setBuildingState(bldgs[1].id, 'collapsing', 0.45);
        stageBuilder.setBuildingState(bldgs[2].id, 'rubble', 1.0);
        stageBuilder.setBuildingState(bldgs[3].id, 'damaged', 0);
        stageBuilder.setBuildingState(bldgs[4].id, 'collapsing', 0.35);
      }

      // Showcase live GTDC military squad (Valkyrie Helicopters + Ion-Maser + Tank) firing into the fray!
      const showcaseUnits: MilitaryUnit[] = [
        {
          id: 'sc_heli_1',
          type: 'valkyrie_heli',
          modelPath: 'assets/models/env/mil_heli.glb',
          position: { x: -9.5, y: 7.4, z: 6.8 },
          yaw: 0.7,
          hp: 40,
          maxHp: 40,
          alive: true,
          targetSlot: 'cpu',
          fireCooldown: 1,
          altitudeUnits: 7.4,
        },
        {
          id: 'sc_heli_2',
          type: 'valkyrie_heli',
          modelPath: 'assets/models/env/mil_heli.glb',
          position: { x: 10.2, y: 7.8, z: 5.2 },
          yaw: -0.9,
          hp: 40,
          maxHp: 40,
          alive: true,
          targetSlot: 'player',
          fireCooldown: 1,
          altitudeUnits: 7.8,
        },
        {
          id: 'sc_maser_1',
          type: 'ion_maser',
          modelPath: 'assets/models/env/mil_maser.glb',
          position: { x: -2.0, y: 0, z: 11.4 },
          yaw: 0.25,
          hp: 35,
          maxHp: 35,
          alive: true,
          targetSlot: 'cpu',
          fireCooldown: 1,
          altitudeUnits: 0,
        },
        {
          id: 'sc_tank_1',
          type: 'm1t_tank',
          modelPath: 'assets/models/env/mil_tank.glb',
          position: { x: 7.8, y: 0, z: 9.8 },
          yaw: -0.4,
          hp: 30,
          maxHp: 30,
          alive: true,
          targetSlot: 'cpu',
          fireCooldown: 1,
          altitudeUnits: 0,
        },
      ];
      const loader = this.sceneManager.getAssetLoader();
      await Promise.all([
        loader.preloadEnv('assets/models/env/mil_heli.glb'),
        loader.preloadEnv('assets/models/env/mil_maser.glb'),
        loader.preloadEnv('assets/models/env/mil_tank.glb'),
      ]);

      stageBuilder.syncMilitaryUnits(
        showcaseUnits,
        0.016,
        new Map<FighterSlot, Vec3>([
          ['player', p1Pos],
          ['cpu', p2Pos],
        ]),
      );
      // Allow preloaded military GLB microtasks to attach rotor/turret nodes cleanly
      await new Promise<void>((resolve) => window.setTimeout(resolve, 60));
      stageBuilder.syncMilitaryUnits(
        showcaseUnits,
        0.016,
        new Map<FighterSlot, Vec3>([
          ['player', p1Pos],
          ['cpu', p2Pos],
        ]),
      );

      const aegisOrigin = player.getSocketWorldPosition('Socket_BeamOrigin');
      const abyssorHit = cpu.getSocketWorldPosition('Socket_HitCenter');
      this.vfxManager.setBeam('destr_beam', true, aegisOrigin, abyssorHit, '#5CB8FF', 'twin_optic');
      this.vfxManager.spawnMaserBolt({ x: -2.0, y: 0.9, z: 11.4 }, abyssorHit, '#28F0FF');
      this.vfxManager.spawnMaserBolt({ x: -9.5, y: 7.2, z: 6.8 }, abyssorHit, '#FF9E33');
      // Place collapse plumes behind/beside Titans so Aegis-Mech & Abyssor stand crystal-clear
      this.vfxManager.spawnBuildingCollapse({ x: -14.2, y: 0.5, z: -8.5 }, 3.0);
      this.vfxManager.spawnBuildingCollapse({ x: 14.0, y: 0.5, z: -6.8 }, 2.9);
      this.vfxManager.spawnExplosion({ x: 12.2, y: 2.8, z: -8.0 }, 1.25, '#FF6B22');
      this.vfxManager.spawnExplosion({ x: -12.8, y: 3.2, z: -9.0 }, 1.2, '#FF7A22');
      this.vfxManager.spawnHitBurst(abyssorHit, 'energy', true);

      this.sceneManager.setFixedShowcaseShot({ x: -1.4, y: 6.0, z: 20.8 }, { x: 0.5, y: 3.1, z: -2.0 }, 46);

      snap.player.hp = 990;
      snap.player.energy = 78;
      snap.player.rage = 94;
      snap.cpu.hp = 820;
      snap.cpu.energy = 70;
      snap.cpu.rage = 82;
      snap.matchTimeRemainingSec = 52;
      snap.destructionPct = 71;
      snap.score = 9640;
      snap.militaryActiveCount = 4;
      snap.nearbyContextAction = 'throw_held';
      snap.activeCombos = { playerHits: 5, cpuHits: 0 };
      snap.bannerAlert = {
        text: '⚠ GTDC ION-MASER SQUAD ENGAGED! ⚠',
        accentHex: '#38E4FF',
        remainingSec: 5,
      };

      this.screen = 'combat';
      this.primeHudForShowcase(snap, aegis);

      this.showcaseTickFn = (dt) => {
        stageBuilder.syncMilitaryUnits(showcaseUnits, dt);
        stageBuilder.update(dt);
      };
    } else {
      // Unknown showcase param -> fallback to Title Arena
      await this.loadTitleArenaBackdrop();
      this.showcaseModeActive = false;
      this.navigateTo('title');
    }

    // Warm up particle plumes, concrete rubble trajectories, beam shaders & bloom across 22 sim frames
    for (let i = 0; i < 22; i++) {
      this.vfxManager.update(1 / 60);
      this.sceneManager.render(1 / 60);
    }

    // Wait 6 real browser animation frames before signaling Playwright / QA screenshot ready
    await new Promise<void>((resolve) => {
      let frames = 0;
      const step = () => {
        frames++;
        if (frames >= 6) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });

    window.__SHOWCASE_READY__ = true;
  }

  private installDebugApi(): void {
    window.__GAME_DEBUG__ = {
      getState: () => ({
        screen: this.screen,
        mode: this.activeMatchConfig?.mode ?? 'campaign',
        fps: this.sceneManager.getFps(),
        loadedModels: this.sceneManager.getAssetLoader().getCachedStats(),
        errorCount: this.runtimeErrors.length,
        errors: [...this.runtimeErrors],
        showcaseReady: Boolean(window.__SHOWCASE_READY__),
        playerTitan: this.activeMatchConfig?.playerTitan.id ?? this.menuScreens.getSelectedTitanId(),
        cpuTitan: this.activeMatchConfig?.cpuTitan.id ?? null,
        stageId: this.activeMatchConfig?.stage.id ?? null,
      }),
      navigate: (screen) => this.navigateTo(screen),
      startQuickMatch: async (
        playerTitanId,
        cpuTitanId,
        stageId,
        mode = 'versus',
        lighting,
      ) => {
        const stage = STAGES_BY_ID.get(stageId) ?? STAGES[0];
        await this.launchBattle({
          mode,
          stageId: stage.id,
          playerTitanId,
          cpuTitanId,
          difficulty: 'normal',
          lightingVariant: lighting ?? stage.defaultLighting,
        });
        this.enterCombatFromSplash();
      },
      triggerAction: (slot, action) => {
        const events = this.combatEngine.triggerShowcaseAction(slot, action);
        this.handleCombatEvents(events, this.combatEngine.getSnapshot());
      },
      toggleTouch: (forceVisible) => {
        if (typeof forceVisible === 'boolean') {
          this.touchControls.setTouchOverlayEnabled(forceVisible);
        } else {
          this.touchControls.toggleTouchOverlay();
        }
        return this.touchControls.isTouchOverlayEnabled();
      },
      unlockAll: (enabled) => {
        const updated = this.saveManager.setUnlockAllPreview(enabled);
        this.menuScreens.setSaveProgress(updated);
      },
      openMoveList: (titanId) => {
        this.moveListModal.open(titanId ?? this.menuScreens.getSelectedTitanId(), 'moves');
      },
      loadShowcase: (shot) => this.runShowcaseShot(shot),
    };
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.touchControls.destroy();
    this.hudOverlay.destroy();
    this.moveListModal.destroy();
    this.menuScreens.destroy();
    this.projectilesPool.dispose();
    this.vfxManager.dispose();
    this.audioEngine.dispose();
    this.sceneManager.dispose();
  }
}

function bootstrap(): void {
  const root = document.getElementById('app');
  if (!root) return;
  const app = new KaijuGameApp(root);
  void app.start();
}

bootstrap();
