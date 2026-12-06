import type {
  AnimationClipName,
  BeamClashState,
  BeamStyle,
  BuildingDamageState,
  BuildingInstance,
  CombatPhase,
  ContextualActionHint,
  DamageType,
  Difficulty,
  ElementTag,
  FighterSlot,
  FighterState,
  GameMode,
  HudAlertBanner,
  InputState,
  LightingVariant,
  MatchSnapshot,
  MilitaryUnit,
  MilitaryUnitType,
  MoveId,
  MoveSpec,
  PickupItem,
  PickupType,
  RageUltimateStyle,
  StageConfig,
  TitanConfig,
  TitanId,
  Vec3,
} from '../types/game';
import { TitanAI } from '../ai/TitanAI';
import { DestructionSystem } from './DestructionSystem';
import { MilitarySystem } from './MilitarySystem';

export type CombatEvent =
  | {
      type: 'footstep';
      slot: FighterSlot;
      titanId: TitanId;
      position: Vec3;
      weightRank: number;
      heavy: boolean;
    }
  | {
      type: 'attack_swing';
      slot: FighterSlot;
      titanId: TitanId;
      moveId: MoveId;
      position: Vec3;
      heavy: boolean;
    }
  | {
      type: 'hit';
      attacker: FighterSlot;
      defender: FighterSlot;
      moveId: MoveId | 'building_throw' | 'building_crash' | 'hazard' | 'aurelia' | 'military';
      damage: number;
      damageType: DamageType;
      element: ElementTag;
      position: Vec3;
      heavy: boolean;
      comboCount: number;
      knockdown: boolean;
      guardBreak?: boolean;
      resistanceMultiplier: number;
    }
  | {
      type: 'parry';
      defender: FighterSlot;
      attacker: FighterSlot;
      position: Vec3;
    }
  | {
      type: 'block';
      defender: FighterSlot;
      attacker: FighterSlot;
      damage: number;
      position: Vec3;
      fortressGuard: boolean;
    }
  | {
      type: 'grab';
      slot: FighterSlot;
      target: 'enemy' | 'building';
      targetId?: string;
      position: Vec3;
    }
  | {
      type: 'throw';
      slot: FighterSlot;
      target: 'enemy' | 'building';
      targetId?: string;
      position: Vec3;
      velocity: Vec3;
    }
  | {
      type: 'building_damaged';
      buildingId: string;
      position: Vec3;
      hpRatio: number;
      state: BuildingDamageState;
      isLandmark: boolean;
    }
  | {
      type: 'building_collapsed';
      buildingId: string;
      position: Vec3;
      radius: number;
      isLandmark: boolean;
      explosive: boolean;
      bySlot: FighterSlot | null;
      scoreAwarded: number;
    }
  | {
      type: 'beam_start';
      slot: FighterSlot;
      titanId: TitanId;
      style: BeamStyle;
      colorHex: string;
      origin: Vec3;
      target: Vec3;
      isTapProjectile: boolean;
      isMech: boolean;
    }
  | {
      type: 'beam_tick';
      slot: FighterSlot;
      titanId: TitanId;
      style: BeamStyle;
      colorHex: string;
      origin: Vec3;
      target: Vec3;
      hitTarget: boolean;
    }
  | {
      type: 'beam_end';
      slot: FighterSlot;
      titanId: TitanId;
    }
  | {
      type: 'beam_clash_start';
      clashPoint: Vec3;
      playerColorHex: string;
      cpuColorHex: string;
    }
  | {
      type: 'beam_clash_win';
      winner: FighterSlot;
      loser: FighterSlot;
      explosionPoint: Vec3;
      damage: number;
      colorHex: string;
    }
  | {
      type: 'rage_activate';
      slot: FighterSlot;
      titanId: TitanId;
      position: Vec3;
      colorHex: string;
    }
  | {
      type: 'ultimate_trigger';
      slot: FighterSlot;
      titanId: TitanId;
      ultimateId: string;
      style: RageUltimateStyle;
      name: string;
      position: Vec3;
      targetPosition: Vec3;
      radius: number;
      colorHex: string;
      phase: 'start' | 'impact' | 'end';
    }
  | {
      type: 'kj_split_start';
      slot: FighterSlot;
      position: Vec3;
      targetPosition: Vec3;
      reason: 'ultimate' | 'wakeup';
      colorHex: string;
    }
  | {
      type: 'kj_split_end';
      slot: FighterSlot;
      position: Vec3;
      targetPosition: Vec3;
      slamDamage: number;
      colorHex: string;
    }
  | {
      type: 'military_fire';
      unitId: string;
      unitType: MilitaryUnitType;
      origin: Vec3;
      target: Vec3;
      targetSlot: FighterSlot;
      element: ElementTag;
    }
  | {
      type: 'military_destroyed';
      unitId: string;
      unitType: MilitaryUnitType;
      position: Vec3;
      bySlot: FighterSlot | null;
      scoreAwarded: number;
    }
  | {
      type: 'pickup_spawn';
      pickupId: string;
      pickupType: PickupType;
      position: Vec3;
    }
  | {
      type: 'pickup_collect';
      pickupId: string;
      pickupType: PickupType;
      slot: FighterSlot;
      position: Vec3;
    }
  | {
      type: 'ko';
      winner: FighterSlot;
      loser: FighterSlot;
      loserTitanId: TitanId;
      position: Vec3;
    }
  | {
      type: 'roar';
      slot: FighterSlot;
      titanId: TitanId;
      position: Vec3;
      reason: 'intro' | 'rage' | 'phase2' | 'victory';
    };

export type CombatEventType = CombatEvent['type'];

export interface CombatMatchConfig {
  mode: GameMode;
  playerTitan: TitanConfig;
  cpuTitan: TitanConfig;
  stage: StageConfig;
  difficulty: Difficulty;
  lightingVariant?: LightingVariant;
  aiTier?: number;
  matchDurationSec?: number;
  isCampaignBoss?: boolean;
  isFinalBossOmega?: boolean;
  skipIntro?: boolean;
}

export interface CombatStepOptions {
  cpuInputOverride?: InputState;
  cameraForward?: { x: number; z: number };
  fps?: number;
}

export interface CombatStepResult {
  snapshot: MatchSnapshot;
  events: CombatEvent[];
}

export interface CombatProjectile {
  id: string;
  owner: FighterSlot;
  titanId: TitanId;
  position: Vec3;
  velocity: Vec3;
  damage: number;
  guardDamage: number;
  damageType: DamageType;
  element: ElementTag;
  colorHex: string;
  radius: number;
  knockback: number;
  launchY: number;
  breaksGuard: boolean;
  energyDrain: number;
  lifetimeSec: number;
  alive: boolean;
}

export interface ActiveBeamState {
  slot: FighterSlot;
  titanId: TitanId;
  active: boolean;
  style: BeamStyle;
  colorHex: string;
  origin: Vec3;
  target: Vec3;
  quadOrigins?: Vec3[];
}

export interface ActiveHazardState {
  active: boolean;
  telegraphing: boolean;
  position: Vec3;
  radius: number;
  remainingSec: number;
  element: ElementTag;
}

export interface AureliaAllyState {
  owner: FighterSlot;
  position: Vec3;
  remainingSec: number;
  boltsRemaining: number;
  nextBoltCooldown: number;
}

export interface MatchResultStats {
  mode: GameMode;
  stageId: StageConfig['id'];
  won: boolean;
  playerTitanId: TitanId;
  cpuTitanId: TitanId;
  playerHpRatio: number;
  matchElapsedSec: number;
  matchTimeRemainingSec: number;
  damageDealt: number;
  damageTaken: number;
  maxCombo: number;
  buildingsDestroyed: number;
  buildingsTotal: number;
  destructionPct: number;
  militaryDestroyed: number;
  perfectParries: number;
  beamClashesWon: number;
  archiveCoreCollected: boolean;
  score: number;
}

interface FighterRuntime {
  config: TitanConfig;
  state: FighterState;
  moveMap: Map<MoveId, MoveSpec>;
  bufferedAction: 'light' | 'heavy' | 'grab' | 'jump' | 'dodge' | null;
  bufferTimer: number;
  hitsLandedThisMove: number;
  nextHitThresholdMs: number;
  stepSoundTimer: number;
  energySurgeTimer: number;
  guardRegenDelay: number;
  knockbackActive: boolean;
  lastAttacker: FighterSlot | null;
  grabHoldTimer: number;
  grabStartTimer: number;
  throwAnimTimer: number;
  wakeupTimer: number;
  dodgeTimer: number;
  dodgeDirX: number;
  dodgeDirZ: number;
  beamHoldIntent: boolean;
  beamHoldSec: number;
  beamTickAccum: number;
  beamYaw: number;
  beamActiveOrigin: Vec3;
  beamActiveTarget: Vec3;
  ultDurationSec: number;
  ultElapsedSec: number;
  ultHitsApplied: number;
  ultAnchorPos: Vec3;
  ultQuadOrigins: Vec3[];
  kjWakeupSplitActive: boolean;
  prevBeamHeld: boolean;
  prevBlockHeld: boolean;
  roarTimer: number;
}

const FIXED_DT = 1 / 60;
const GRAVITY = 28.0;
const INTRO_DURATION_SEC = 1.65;
const KO_SLOWMO_DURATION_SEC = 1.5;
const BEAM_CLASH_DURATION_SEC = 5.0;
const RAGE_OVERDRIVE_DURATION_SEC = 12.0;
const FLIGHT_MIN_Y = 2.0;
const FLIGHT_MAX_Y = 4.2;

function createEmptyInput(): InputState {
  return {
    moveX: 0,
    moveY: 0,
    sprint: false,
    lightPressed: false,
    heavyPressed: false,
    grabPressed: false,
    jumpPressed: false,
    jumpHeld: false,
    blockPressed: false,
    blockHeld: false,
    beamPressed: false,
    beamHeld: false,
    rageUltPressed: false,
    pausePressed: false,
  };
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, maxStep: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return normalizeAngle(current + Math.sign(diff) * maxStep);
}

function isMechanicalTitan(id: TitanId): boolean {
  return id === 'aureus_07' || id === 'aegis_mech' || id === 'scytheclaw';
}

function createInitialFighterState(
  slot: FighterSlot,
  config: TitanConfig,
  spawn: Vec3,
  facingYaw: number,
  maxHp: number,
): FighterState {
  return {
    slot,
    titanId: config.id,
    position: { x: spawn.x, y: spawn.y, z: spawn.z },
    velocity: { x: 0, y: 0, z: 0 },
    facingYaw,
    grounded: true,
    flying: false,
    hp: maxHp,
    maxHp,
    energy: 100,
    maxEnergy: 100,
    energyOverheatTimer: 0,
    rage: 0,
    rageActiveTimer: 0,
    guardStamina: 100,
    chillMeter: 0,
    frozenTimer: 0,
    action: 'roar',
    activeMoveId: null,
    moveElapsedMs: 0,
    moveHitConfirmed: false,
    comboStep: 0,
    comboCount: 0,
    comboTimer: 0,
    hitstunTimer: 0,
    invulnerableTimer: 0,
    parryWindowTimer: 0,
    dodgeCooldownTimer: 0,
    beamChargeProgress: 0,
    carryingBuildingId: null,
    grabTargetSlot: null,
    modularSplitPhase: 0,
    hitFlashTimer: 0,
    hitFlashType: null,
    currentAnimation: 'Roar',
  };
}

function createFighterRuntime(
  slot: FighterSlot,
  config: TitanConfig,
  spawn: Vec3,
  facingYaw: number,
  maxHp: number,
): FighterRuntime {
  const moveMap = new Map<MoveId, MoveSpec>();
  for (const m of config.moves) {
    moveMap.set(m.id, m);
  }
  return {
    config,
    state: createInitialFighterState(slot, config, spawn, facingYaw, maxHp),
    moveMap,
    bufferedAction: null,
    bufferTimer: 0,
    hitsLandedThisMove: 0,
    nextHitThresholdMs: 0,
    stepSoundTimer: 0.25,
    energySurgeTimer: 0,
    guardRegenDelay: 0,
    knockbackActive: false,
    lastAttacker: null,
    grabHoldTimer: 0,
    grabStartTimer: 0,
    throwAnimTimer: 0,
    wakeupTimer: 0,
    dodgeTimer: 0,
    dodgeDirX: 0,
    dodgeDirZ: 0,
    beamHoldIntent: false,
    beamHoldSec: 0,
    beamTickAccum: 0,
    beamYaw: facingYaw,
    beamActiveOrigin: { x: spawn.x, y: config.heightUnits * 0.72, z: spawn.z },
    beamActiveTarget: { x: spawn.x, y: config.heightUnits * 0.65, z: spawn.z + Math.cos(facingYaw) * 18 },
    ultDurationSec: 2.2,
    ultElapsedSec: 0,
    ultHitsApplied: 0,
    ultAnchorPos: { ...spawn },
    ultQuadOrigins: [],
    kjWakeupSplitActive: false,
    prevBeamHeld: false,
    prevBlockHeld: false,
    roarTimer: INTRO_DURATION_SEC,
  };
}

export class CombatEngine {
  private readonly destruction = new DestructionSystem();
  private readonly military = new MilitarySystem();
  private readonly ai = new TitanAI(3, 'normal');

  private mode: GameMode = 'versus';
  private stage: StageConfig | null = null;
  private difficulty: Difficulty = 'normal';
  private lightingVariant: LightingVariant = 'day';
  private phase: CombatPhase = 'intro';
  private paused = false;

  private matchDurationSec = 180;
  private matchTimeRemainingSec = 180;
  private matchElapsedSec = 0;
  private introTimer = INTRO_DURATION_SEC;
  private koSlowmoTimer = 0;
  private hitstopTimer = 0;
  private accumulator = 0;
  private fps = 60;

  private playerRt: FighterRuntime | null = null;
  private cpuRt: FighterRuntime | null = null;

  private beamClash: BeamClashState = {
    active: false,
    elapsedSec: 0,
    durationSec: BEAM_CLASH_DURATION_SEC,
    balance: 0,
    playerTaps: 0,
    cpuPowerRate: 5,
    clashPoint: { x: 0, y: 3, z: 0 },
    playerColorHex: '#38E4FF',
    cpuColorHex: '#FFD447',
  };

  private projectiles: CombatProjectile[] = [];
  private projectileSeq = 0;
  private aurelia: AureliaAllyState | null = null;
  private bannerAlert: HudAlertBanner | null = null;

  private hazardCooldown = 20;
  private hazardIndex = 0;
  private activeHazard: ActiveHazardState = {
    active: false,
    telegraphing: false,
    position: { x: 0, y: 0, z: 0 },
    radius: 4,
    remainingSec: 0,
    element: 'none',
  };

  private bossPhase2Triggered = false;
  private isCampaignBoss = false;
  private rampageComboMult = 1;
  private rampageComboDecay = 0;
  private rampageRespawnTimer = 0;

  // Match telemetry & scorecard counters
  private score = 0;
  private damageDealt = 0;
  private damageTaken = 0;
  private maxCombo = 0;
  private perfectParries = 0;
  private beamClashesWon = 0;
  private archiveCoreCollected = false;

  // Latched player edge inputs across sub-frame accumulator ticks
  private latchedInput: InputState = createEmptyInput();
  private pendingEvents: CombatEvent[] = [];

  public startMatch(config: CombatMatchConfig): MatchSnapshot {
    this.mode = config.mode;
    this.stage = config.stage;
    this.difficulty = config.difficulty;
    this.lightingVariant = config.lightingVariant ?? config.stage.defaultLighting;
    this.isCampaignBoss = Boolean(config.isCampaignBoss);

    const defaultDur = config.mode === 'rampage' ? 90 : 180;
    this.matchDurationSec = config.matchDurationSec ?? defaultDur;
    this.matchTimeRemainingSec = this.matchDurationSec > 0 ? this.matchDurationSec : 999;
    this.matchElapsedSec = 0;
    this.paused = false;
    this.hitstopTimer = 0;
    this.koSlowmoTimer = 0;
    this.accumulator = 0;
    this.projectiles = [];
    this.projectileSeq = 0;
    this.aurelia = null;
    this.bannerAlert = null;
    this.bossPhase2Triggered = false;
    this.rampageComboMult = 1;
    this.rampageComboDecay = 0;
    this.rampageRespawnTimer = 0;

    this.score = 0;
    this.damageDealt = 0;
    this.damageTaken = 0;
    this.maxCombo = 0;
    this.perfectParries = 0;
    this.beamClashesWon = 0;
    this.archiveCoreCollected = false;
    this.latchedInput = createEmptyInput();
    this.pendingEvents = [];

    const pSpawn = config.stage.playerSpawn;
    const cSpawn = config.stage.cpuSpawn;
    const pYaw = Math.atan2(cSpawn.x - pSpawn.x, cSpawn.z - pSpawn.z);
    const cYaw = Math.atan2(pSpawn.x - cSpawn.x, pSpawn.z - cSpawn.z);

    const pHp = config.playerTitan.maxHp;
    const cHp = config.isFinalBossOmega
      ? 1650
      : config.isCampaignBoss
        ? config.cpuTitan.bossHp
        : config.mode === 'rampage'
          ? Math.round(config.cpuTitan.maxHp * 0.78)
          : config.cpuTitan.maxHp;

    this.playerRt = createFighterRuntime('player', config.playerTitan, pSpawn, pYaw, pHp);
    this.cpuRt = createFighterRuntime('cpu', config.cpuTitan, cSpawn, cYaw, cHp);

    this.destruction.reset(config.stage, config.difficulty, config.mode);
    this.military.reset(config.stage, config.difficulty, config.mode);

    const aiTier = config.aiTier ?? config.stage.aiTier;
    this.ai.configure(aiTier, config.difficulty);

    this.beamClash = {
      active: false,
      elapsedSec: 0,
      durationSec: BEAM_CLASH_DURATION_SEC,
      balance: 0,
      playerTaps: 0,
      cpuPowerRate: this.ai.getClashPowerRate(),
      clashPoint: { x: 0, y: 3, z: 0 },
      playerColorHex: config.playerTitan.beam.colorHex,
      cpuColorHex: config.cpuTitan.beam.colorHex,
    };

    this.hazardCooldown = config.stage.hazard.intervalSec > 0 ? config.stage.hazard.intervalSec * 0.7 : 9999;
    this.hazardIndex = 0;
    this.activeHazard = {
      active: false,
      telegraphing: false,
      position: { x: 0, y: 0, z: 0 },
      radius: config.stage.hazard.radiusUnits,
      remainingSec: 0,
      element: config.stage.hazard.element,
    };

    if (config.skipIntro) {
      this.phase = 'fighting';
      this.introTimer = 0;
      this.playerRt.state.action = 'idle';
      this.playerRt.state.currentAnimation = 'Idle';
      this.playerRt.roarTimer = 0;
      this.cpuRt.state.action = 'idle';
      this.cpuRt.state.currentAnimation = 'Idle';
      this.cpuRt.roarTimer = 0;
    } else {
      this.phase = 'intro';
      this.introTimer = INTRO_DURATION_SEC;
      this.pendingEvents.push(
        {
          type: 'roar',
          slot: 'player',
          titanId: config.playerTitan.id,
          position: { ...pSpawn },
          reason: 'intro',
        },
        {
          type: 'roar',
          slot: 'cpu',
          titanId: config.cpuTitan.id,
          position: { ...cSpawn },
          reason: 'intro',
        },
      );
      this.setBanner(
        config.mode === 'rampage' ? 'DESTRUCTION RAMPAGE — DEMOLISH EVERYTHING!' : 'TITANS ENGAGE!',
        config.playerTitan.accentColorHex,
        2.0,
      );
    }

    return this.getSnapshot();
  }

  public skipIntro(): void {
    if (this.phase !== 'intro' || !this.playerRt || !this.cpuRt) return;
    this.phase = 'fighting';
    this.introTimer = 0;
    this.playerRt.state.action = 'idle';
    this.playerRt.state.currentAnimation = 'Idle';
    this.playerRt.roarTimer = 0;
    this.cpuRt.state.action = 'idle';
    this.cpuRt.state.currentAnimation = 'Idle';
    this.cpuRt.roarTimer = 0;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public step(dt: number, playerInput: InputState, options?: CombatStepOptions): CombatStepResult {
    const events: CombatEvent[] = [];
    if (this.pendingEvents.length > 0) {
      events.push(...this.pendingEvents);
      this.pendingEvents = [];
    }

    if (!this.stage || !this.playerRt || !this.cpuRt) {
      return { snapshot: this.getSnapshot(), events };
    }

    if (options?.fps !== undefined) {
      this.fps = options.fps;
    }

    if (playerInput.pausePressed) {
      this.paused = !this.paused;
    }

    if (this.paused) {
      return { snapshot: this.getSnapshot(), events };
    }

    // Latch edge-triggered presses so sub-1/60s frames never miss a button tap
    this.latchPlayerInput(playerInput);

    const clampedDt = Math.max(0, Math.min(0.1, dt));
    this.accumulator += clampedDt;

    const camForward = this.normalizeCameraForward(options?.cameraForward);
    let substeps = 0;

    while (this.accumulator >= FIXED_DT - 1e-6 && substeps < 6) {
      this.accumulator = Math.max(0, this.accumulator - FIXED_DT);
      substeps++;

      const stepPlayerInput = this.consumeLatchedInput(playerInput);
      const stepCpuInput =
        options?.cpuInputOverride ??
        (this.phase === 'fighting' || this.phase === 'beam_clash'
          ? this.ai.update({
              dt: FIXED_DT,
              self: this.cpuRt.state,
              opponent: this.playerRt.state,
              selfConfig: this.cpuRt.config,
              opponentConfig: this.playerRt.config,
              buildings: this.destruction.getBuildings(),
              pickups: this.destruction.getPickups(),
              beamClash: this.beamClash,
              stage: this.stage,
              mode: this.mode,
            })
          : createEmptyInput());

      this.stepFixed(FIXED_DT, stepPlayerInput, stepCpuInput, camForward, events);
    }

    return {
      snapshot: this.getSnapshot(),
      events,
    };
  }

  public getSnapshot(): MatchSnapshot {
    const stage = this.stage;
    const player = this.playerRt?.state;
    const cpu = this.cpuRt?.state;

    if (!stage || !player || !cpu) {
      throw new Error('CombatEngine.getSnapshot() called before startMatch()');
    }

    return {
      mode: this.mode,
      stageId: stage.id,
      stageName: stage.displayName,
      difficulty: this.difficulty,
      lightingVariant: this.lightingVariant,
      matchTimeRemainingSec: Math.max(0, this.matchTimeRemainingSec),
      matchElapsedSec: this.matchElapsedSec,
      paused: this.paused,
      phase: this.phase,
      player: cloneFighterState(player),
      cpu: cloneFighterState(cpu),
      beamClash: { ...this.beamClash, clashPoint: { ...this.beamClash.clashPoint } },
      buildingsTotal: this.destruction.getTotalBuildings(),
      buildingsDestroyed: this.destruction.getDestroyedCount(),
      destructionPct: this.destruction.getDestructionPct(),
      score: Math.round(this.score),
      militaryActiveCount: this.military.getActiveCount(),
      nearbyContextAction: this.computeContextualActionHint(),
      bannerAlert: this.bannerAlert ? { ...this.bannerAlert } : null,
      activeCombos: {
        playerHits: player.comboCount,
        cpuHits: cpu.comboCount,
      },
      fps: this.fps,
    };
  }

  public getBuildings(): readonly BuildingInstance[] {
    return this.destruction.getBuildings();
  }

  public getMilitaryUnits(): readonly MilitaryUnit[] {
    return this.military.getUnits();
  }

  public getPickups(): readonly PickupItem[] {
    return this.destruction.getPickups();
  }

  public getActiveProjectiles(): readonly CombatProjectile[] {
    return this.projectiles;
  }

  public getActiveBeams(): ActiveBeamState[] {
    const beams: ActiveBeamState[] = [];
    for (const rt of [this.playerRt, this.cpuRt]) {
      if (!rt) continue;
      const isFiringBeam =
        rt.state.action === 'beam_fire' ||
        rt.state.action === 'beam_clash' ||
        (rt.state.action === 'rage_ultimate' &&
          rt.config.id === 'aureus_07' &&
          rt.state.modularSplitPhase > 0.5);
      if (isFiringBeam) {
        beams.push({
          slot: rt.state.slot,
          titanId: rt.config.id,
          active: true,
          style: rt.config.beam.style,
          colorHex: rt.config.beam.colorHex,
          origin: { ...rt.beamActiveOrigin },
          target: { ...rt.beamActiveTarget },
          quadOrigins:
            rt.config.id === 'aureus_07' && rt.ultQuadOrigins.length > 0
              ? rt.ultQuadOrigins.map((p) => ({ ...p }))
              : undefined,
        });
      }
    }
    return beams;
  }

  public getActiveHazard(): ActiveHazardState {
    return {
      ...this.activeHazard,
      position: { ...this.activeHazard.position },
    };
  }

  public getAureliaState(): AureliaAllyState | null {
    if (!this.aurelia) return null;
    return {
      ...this.aurelia,
      position: { ...this.aurelia.position },
    };
  }

  public getMatchStats(): MatchResultStats {
    const stage = this.stage;
    const p = this.playerRt?.state;
    const c = this.cpuRt?.state;
    const won = this.phase === 'victory';

    return {
      mode: this.mode,
      stageId: stage?.id ?? 'caldera_isle',
      won,
      playerTitanId: p?.titanId ?? 'atomic_rex',
      cpuTitanId: c?.titanId ?? 'carapax',
      playerHpRatio: p && p.maxHp > 0 ? Math.max(0, p.hp / p.maxHp) : 0,
      matchElapsedSec: this.matchElapsedSec,
      matchTimeRemainingSec: Math.max(0, this.matchTimeRemainingSec),
      damageDealt: Math.round(this.damageDealt),
      damageTaken: Math.round(this.damageTaken),
      maxCombo: this.maxCombo,
      buildingsDestroyed: this.destruction.getDestroyedCount(),
      buildingsTotal: this.destruction.getTotalBuildings(),
      destructionPct: this.destruction.getDestructionPct(),
      militaryDestroyed: this.military.getDestroyedCount(),
      perfectParries: this.perfectParries,
      beamClashesWon: this.beamClashesWon,
      archiveCoreCollected: this.archiveCoreCollected,
      score: Math.round(this.score),
    };
  }

  /** Helper for deterministic showcase poses or test harness triggers. */
  public triggerShowcaseAction(
    slot: FighterSlot,
    action: 'beam' | 'ultimate' | 'rage' | 'beam_clash',
  ): CombatEvent[] {
    const events: CombatEvent[] = [];
    if (!this.playerRt || !this.cpuRt) return events;
    const rt = slot === 'player' ? this.playerRt : this.cpuRt;
    const opp = slot === 'player' ? this.cpuRt : this.playerRt;

    if (this.phase === 'intro') this.skipIntro();
    this.hitstopTimer = 0;

    if (action === 'rage') {
      rt.state.rage = 100;
      this.activateRageOverdrive(rt, events);
    } else if (action === 'ultimate') {
      rt.state.rage = 100;
      rt.state.rageActiveTimer = RAGE_OVERDRIVE_DURATION_SEC;
      this.startRageUltimate(rt, opp, events);
    } else if (action === 'beam') {
      rt.state.energy = 100;
      rt.state.energyOverheatTimer = 0;
      rt.state.facingYaw = Math.atan2(opp.state.position.x - rt.state.position.x, opp.state.position.z - rt.state.position.z);
      rt.beamYaw = rt.state.facingYaw;
      this.enterBeamFire(rt, opp, events);
    } else if (action === 'beam_clash') {
      this.playerRt.state.energy = 100;
      this.cpuRt.state.energy = 100;
      this.playerRt.state.facingYaw = Math.atan2(
        this.cpuRt.state.position.x - this.playerRt.state.position.x,
        this.cpuRt.state.position.z - this.playerRt.state.position.z,
      );
      this.cpuRt.state.facingYaw = Math.atan2(
        this.playerRt.state.position.x - this.cpuRt.state.position.x,
        this.playerRt.state.position.z - this.cpuRt.state.position.z,
      );
      this.playerRt.beamYaw = this.playerRt.state.facingYaw;
      this.cpuRt.beamYaw = this.cpuRt.state.facingYaw;
      this.enterBeamFire(this.playerRt, this.cpuRt, events);
      this.enterBeamFire(this.cpuRt, this.playerRt, events);
      this.startBeamClash(events);
    }

    return events;
  }

  private latchPlayerInput(inp: InputState): void {
    this.latchedInput.moveX = inp.moveX;
    this.latchedInput.moveY = inp.moveY;
    this.latchedInput.sprint = inp.sprint;
    this.latchedInput.jumpHeld = inp.jumpHeld;
    this.latchedInput.blockHeld = inp.blockHeld;
    this.latchedInput.beamHeld = inp.beamHeld;

    if (inp.lightPressed) this.latchedInput.lightPressed = true;
    if (inp.heavyPressed) this.latchedInput.heavyPressed = true;
    if (inp.grabPressed) this.latchedInput.grabPressed = true;
    if (inp.jumpPressed) this.latchedInput.jumpPressed = true;
    if (inp.blockPressed) this.latchedInput.blockPressed = true;
    if (inp.beamPressed) this.latchedInput.beamPressed = true;
    if (inp.rageUltPressed) this.latchedInput.rageUltPressed = true;
  }

  private consumeLatchedInput(live: InputState): InputState {
    const out: InputState = {
      moveX: live.moveX,
      moveY: live.moveY,
      sprint: live.sprint,
      lightPressed: this.latchedInput.lightPressed,
      heavyPressed: this.latchedInput.heavyPressed,
      grabPressed: this.latchedInput.grabPressed,
      jumpPressed: this.latchedInput.jumpPressed,
      jumpHeld: live.jumpHeld,
      blockPressed: this.latchedInput.blockPressed,
      blockHeld: live.blockHeld,
      beamPressed: this.latchedInput.beamPressed,
      beamHeld: live.beamHeld,
      rageUltPressed: this.latchedInput.rageUltPressed,
      pausePressed: false,
    };

    this.latchedInput.lightPressed = false;
    this.latchedInput.heavyPressed = false;
    this.latchedInput.grabPressed = false;
    this.latchedInput.jumpPressed = false;
    this.latchedInput.blockPressed = false;
    this.latchedInput.beamPressed = false;
    this.latchedInput.rageUltPressed = false;

    return out;
  }

  private normalizeCameraForward(raw?: { x: number; z: number }): { x: number; z: number } {
    if (!raw) return { x: 0, z: -1 };
    const len = Math.hypot(raw.x, raw.z);
    if (len < 1e-4) return { x: 0, z: -1 };
    return { x: raw.x / len, z: raw.z / len };
  }

  private stepFixed(
    dt: number,
    playerInput: InputState,
    cpuInput: InputState,
    camForward: { x: number; z: number },
    events: CombatEvent[],
  ): void {
    const stage = this.stage!;
    const pRt = this.playerRt!;
    const cRt = this.cpuRt!;

    // Update HUD banner alert countdown
    if (this.bannerAlert) {
      this.bannerAlert.remainingSec -= dt;
      if (this.bannerAlert.remainingSec <= 0) {
        this.bannerAlert = null;
      }
    }

    // Victory / Defeat terminal idle phases
    if (this.phase === 'victory' || this.phase === 'defeat') {
      this.updateHitFlashOnly(pRt, dt);
      this.updateHitFlashOnly(cRt, dt);
      return;
    }

    // Intro Roar Phase
    if (this.phase === 'intro') {
      this.introTimer -= dt;
      if (this.introTimer <= 0) {
        this.phase = 'fighting';
        pRt.state.action = 'idle';
        pRt.state.currentAnimation = 'Idle';
        pRt.roarTimer = 0;
        cRt.state.action = 'idle';
        cRt.state.currentAnimation = 'Idle';
        cRt.roarTimer = 0;
      }
      return;
    }

    // KO Slow-Mo Finisher Phase (0.25x timescale)
    if (this.phase === 'ko_slowmo') {
      this.koSlowmoTimer -= dt;
      const slowDt = dt * 0.25;
      this.integrateFighterPhysics(pRt, cRt, slowDt, events);
      this.integrateFighterPhysics(cRt, pRt, slowDt, events);
      this.destruction.step(slowDt, this.buildDestructionColliders(), events);
      this.updateHitFlashOnly(pRt, dt);
      this.updateHitFlashOnly(cRt, dt);

      if (this.koSlowmoTimer <= 0) {
        const playerWon =
          this.mode === 'rampage'
            ? pRt.state.hp > 0
            : cRt.state.hp <= 0 ||
              (pRt.state.hp > 0 && pRt.state.hp / pRt.state.maxHp >= cRt.state.hp / cRt.state.maxHp);
        this.phase = playerWon ? 'victory' : 'defeat';
        const winner = playerWon ? pRt : cRt;
        const loser = playerWon ? cRt : pRt;
        winner.state.action = 'victory';
        winner.state.currentAnimation = 'Victory';
        if (loser.state.hp <= 0) {
          loser.state.action = 'defeat';
          loser.state.currentAnimation = 'Defeat';
        }
        events.push({
          type: 'roar',
          slot: winner.state.slot,
          titanId: winner.config.id,
          position: { ...winner.state.position },
          reason: 'victory',
        });
      }
      return;
    }

    // Hitstop freeze frames (preserve input buffering while freezing kinetic frames)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.bufferInputsDuringFreeze(pRt, playerInput);
      this.bufferInputsDuringFreeze(cRt, cpuInput);
      this.updateHitFlashOnly(pRt, dt);
      this.updateHitFlashOnly(cRt, dt);
      return;
    }

    // Beam Clash Tug-of-War Phase!
    if (this.phase === 'beam_clash') {
      this.stepBeamClash(dt, playerInput, cpuInput, events);
      this.updateHitFlashOnly(pRt, dt);
      this.updateHitFlashOnly(cRt, dt);
      return;
    }

    // Active Fighting Phase
    const ultActive = pRt.state.action === 'rage_ultimate' || cRt.state.action === 'rage_ultimate';
    this.matchElapsedSec += dt;
    if (this.matchDurationSec > 0 && !ultActive) {
      this.matchTimeRemainingSec = Math.max(0, this.matchTimeRemainingSec - dt);
    }

    // Rampage destruction combo decay & rival respawn
    if (this.mode === 'rampage') {
      if (this.rampageComboDecay > 0) {
        this.rampageComboDecay -= dt;
        if (this.rampageComboDecay <= 0) {
          this.rampageComboMult = 1;
        }
      }
      if (this.rampageRespawnTimer > 0) {
        this.rampageRespawnTimer -= dt;
        if (this.rampageRespawnTimer <= 0 && cRt.state.hp <= 0) {
          this.respawnRampageRival(cRt, pRt, events);
        }
      }
    }

    // Stage 7 Final Boss Phase 2 Rage Awakening at 45% HP!
    if (
      stage.id === 'xylar_mothership' &&
      this.isCampaignBoss &&
      !this.bossPhase2Triggered &&
      cRt.state.hp > 0 &&
      cRt.state.hp / cRt.state.maxHp <= 0.45
    ) {
      this.bossPhase2Triggered = true;
      cRt.state.rage = 100;
      this.activateRageOverdrive(cRt, events);
      this.hazardCooldown = Math.min(this.hazardCooldown, 2.0);
      events.push({
        type: 'roar',
        slot: 'cpu',
        titanId: cRt.config.id,
        position: { ...cRt.state.position },
        reason: 'phase2',
      });
      this.setBanner('SOVEREIGN AWAKENING — ORBITAL STRIKES ACTIVE!', '#FFE047', 3.0);
    }

    // Step both fighters
    const worldBasis = { x: 0, z: -1 };
    this.stepFighter(pRt, cRt, dt, playerInput, camForward, events);
    if (cRt.state.hp > 0) {
      this.stepFighter(cRt, pRt, dt, cpuInput, worldBasis, events);
    }

    // Check head-on Beam Clash trigger!
    if (pRt.state.action === 'beam_fire' && cRt.state.action === 'beam_fire') {
      if (this.areBeamsClashingHeadOn(pRt, cRt)) {
        this.startBeamClash(events);
        return;
      }
    }

    // Integrate fighter movement, gravity, building crash collisions, and arena bounds
    this.integrateFighterPhysics(pRt, cRt, dt, events);
    if (cRt.state.hp > 0) {
      this.integrateFighterPhysics(cRt, pRt, dt, events);
    }

    // Resolve Titan-vs-Titan separation so giants never clip into each other
    if (cRt.state.hp > 0 && pRt.state.grabTargetSlot === null && cRt.state.grabTargetSlot === null) {
      this.resolveFighterSeparation(pRt, cRt);
    }

    // Step projectiles (Tap Beams, Micro-Missiles, Alloy Cannons, Sonic Roars)
    this.stepProjectiles(dt, events);

    // Step Destructible Buildings & Thrown Ballistic Impacts
    const thrownImpacts = this.destruction.step(dt, this.buildDestructionColliders(), events);
    for (const impact of thrownImpacts) {
      const ownerRt = impact.owner === 'player' ? pRt : cRt;
      const enemyRt = impact.owner === 'player' ? cRt : pRt;

      if (impact.targetSlot === enemyRt.state.slot && enemyRt.state.hp > 0) {
        this.applyDamage(
          ownerRt,
          enemyRt,
          {
            moveId: 'building_throw',
            damage: impact.damage,
            guardDamage: 100,
            damageType: impact.explosive ? 'energy' : 'blunt',
            element: impact.explosive ? 'explosive' : 'none',
            knockback: 18.0,
            launchY: 5.5,
            causesKnockdown: true,
            breaksGuard: true,
            hitstopMs: 100,
            position: impact.position,
          },
          events,
        );
      } else if (impact.explosive) {
        // Explosive fuel silo splash damage if either Titan is close!
        for (const rt of [pRt, cRt]) {
          if (rt.state.hp <= 0) continue;
          const d = Math.hypot(rt.state.position.x - impact.position.x, rt.state.position.z - impact.position.z);
          if (d <= 6.2 + rt.config.colliderRadiusUnits) {
            this.applyDamage(
              ownerRt,
              rt,
              {
                moveId: 'building_throw',
                damage: 85,
                guardDamage: 50,
                damageType: 'energy',
                element: 'explosive',
                knockback: 14.0,
                launchY: 4.5,
                causesKnockdown: true,
                breaksGuard: false,
                hitstopMs: 85,
                position: impact.position,
              },
              events,
            );
          }
        }
      }

      // Thrown building also flattens military units at impact point!
      const milRes = this.military.damageUnitsInRadius(
        impact.position,
        impact.explosive ? 6.5 : 4.2,
        100,
        impact.owner,
        events,
      );
      if (milRes.score > 0 && impact.owner === 'player') {
        this.awardDestructionScore(milRes.score);
      }
    }

    // Check Pickup Collection
    for (const rt of [pRt, cRt]) {
      if (rt.state.hp <= 0) continue;
      const collected = this.destruction.checkPickupCollection(
        rt.state.slot,
        rt.state.position,
        rt.config.colliderRadiusUnits,
        events,
      );
      for (const item of collected) {
        this.applyPickupEffect(rt, item, events);
      }
    }

    // Step Military Units
    const cpuHpRatio = cRt.state.maxHp > 0 ? Math.max(0, cRt.state.hp / cRt.state.maxHp) : 0;
    const milStep = this.military.step(
      dt,
      cpuHpRatio,
      [
        {
          slot: 'player',
          position: pRt.state.position,
          radius: pRt.config.colliderRadiusUnits,
          height: pRt.config.heightUnits,
          grounded: pRt.state.grounded,
          sprinting: pRt.state.action === 'run',
          alive: pRt.state.hp > 0,
        },
        {
          slot: 'cpu',
          position: cRt.state.position,
          radius: cRt.config.colliderRadiusUnits,
          height: cRt.config.heightUnits,
          grounded: cRt.state.grounded,
          sprinting: cRt.state.action === 'run',
          alive: cRt.state.hp > 0,
        },
      ],
      events,
    );
    if (milStep.newlyDeployedAlert) {
      this.setBanner(milStep.newlyDeployedAlert, '#FFAE1A', 2.8);
    }
    for (const mHit of milStep.hits) {
      const targetRt = mHit.targetSlot === 'player' ? pRt : cRt;
      const attackerRt = mHit.targetSlot === 'player' ? cRt : pRt;
      if (targetRt.state.hp <= 0 || targetRt.state.invulnerableTimer > 0) continue;

      if (mHit.chillAmount > 0) {
        this.applyChill(targetRt, mHit.chillAmount);
      }
      this.applyDamage(
        attackerRt,
        targetRt,
        {
          moveId: 'military',
          damage: mHit.damage,
          guardDamage: 5,
          damageType: 'energy',
          element: mHit.element,
          knockback: mHit.microFlinch && targetRt.config.weightRank <= 2 ? 3.0 : 0,
          launchY: 0,
          causesKnockdown: false,
          breaksGuard: false,
          hitstopMs: 0,
          position: mHit.position,
          noHitstun: !(mHit.microFlinch && targetRt.config.weightRank <= 2),
          isMilitaryHarass: true,
        },
        events,
      );
    }

    // Step Stage Hazards (Magma Vents, Lightning Storms, Orbital Strikes)
    this.stepStageHazards(dt, events);

    // Step Aurelia Sky-Guardian Ally Summon
    this.stepAureliaAlly(dt, events);

    // Check KO or Match Timer Expiry
    this.checkMatchEnd(events);
  }

  private stepFighter(
    rt: FighterRuntime,
    opp: FighterRuntime,
    dt: number,
    input: InputState,
    moveForwardBasis: { x: number; z: number },
    events: CombatEvent[],
  ): void {
    const st = rt.state;
    const cfg = rt.config;

    // 1. Decay timers
    if (st.hitFlashTimer > 0) st.hitFlashTimer = Math.max(0, st.hitFlashTimer - dt);
    if (st.invulnerableTimer > 0) st.invulnerableTimer = Math.max(0, st.invulnerableTimer - dt);
    if (st.parryWindowTimer > 0) st.parryWindowTimer = Math.max(0, st.parryWindowTimer - dt);
    if (st.dodgeCooldownTimer > 0) st.dodgeCooldownTimer = Math.max(0, st.dodgeCooldownTimer - dt);
    if (rt.bufferTimer > 0) {
      rt.bufferTimer -= dt;
      if (rt.bufferTimer <= 0) rt.bufferedAction = null;
    }
    if (st.comboTimer > 0) {
      st.comboTimer -= dt;
      if (st.comboTimer <= 0) {
        st.comboCount = 0;
      }
    }
    if (rt.energySurgeTimer > 0) rt.energySurgeTimer = Math.max(0, rt.energySurgeTimer - dt);

    // Rage Overdrive timer
    if (st.rageActiveTimer > 0) {
      st.rageActiveTimer = Math.max(0, st.rageActiveTimer - dt);
      if (st.rageActiveTimer <= 0 && st.action !== 'rage_ultimate') {
        st.rage = 0;
      }
    }

    // Chill meter passive decay
    if (st.chillMeter > 0 && st.frozenTimer <= 0) {
      st.chillMeter = Math.max(0, st.chillMeter - 12 * dt);
    }

    // Guard Stamina regeneration
    if (st.action !== 'block') {
      if (rt.guardRegenDelay > 0) {
        rt.guardRegenDelay -= dt;
      } else if (st.guardStamina < 100) {
        st.guardStamina = Math.min(100, st.guardStamina + 24 * dt);
      }
    }

    // Passive Energy Regen (with Stage 7 Shield Pylon modifier for boss, and Energy Surge 2x bonus)
    if (st.energyOverheatTimer > 0) {
      st.energyOverheatTimer = Math.max(0, st.energyOverheatTimer - dt);
    } else if (st.action !== 'beam_fire' && st.action !== 'beam_charge' && !st.flying) {
      let regen = cfg.energyRegenPerSec;
      if (rt.energySurgeTimer > 0) regen *= 2.0;
      if (this.stage?.id === 'xylar_mothership' && st.slot === 'cpu') {
        const remainingPylons = this.destruction.getRemainingShieldPylons();
        // Destroying each of the 4 Shield Pylons lowers boss energy regen by 10%
        const destroyedPylons = Math.max(0, 4 - remainingPylons);
        regen *= Math.max(0.6, 1 - destroyedPylons * 0.1);
      }
      st.energy = Math.min(st.maxEnergy, st.energy + regen * dt);
    }

    // Compute world-space stick direction
    const rightX = -moveForwardBasis.z;
    const rightZ = moveForwardBasis.x;
    let worldMoveX = input.moveX * rightX + input.moveY * moveForwardBasis.x;
    let worldMoveZ = input.moveX * rightZ + input.moveY * moveForwardBasis.z;
    const moveMag = Math.min(1, Math.hypot(worldMoveX, worldMoveZ));
    if (moveMag > 0.12) {
      const norm = Math.hypot(worldMoveX, worldMoveZ);
      worldMoveX /= norm;
      worldMoveZ /= norm;
    } else {
      worldMoveX = 0;
      worldMoveZ = 0;
    }

    // 2. State-specific updates for locked / special states

    // Frozen state (mash L/H to break out early!)
    if (st.action === 'frozen') {
      st.frozenTimer -= dt;
      if (input.lightPressed || input.heavyPressed) {
        st.frozenTimer -= 0.25;
      }
      st.velocity.x *= 0.85;
      st.velocity.z *= 0.85;
      if (st.frozenTimer <= 0) {
        st.frozenTimer = 0;
        st.chillMeter = 0;
        this.setIdleOrAir(rt);
      }
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Grabbed by opponent
    if (st.action === 'grabbed') {
      st.currentAnimation = 'HitReact';
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Hitstun / Guard Break
    if (st.action === 'hitstun' || st.action === 'guard_break') {
      st.hitstunTimer -= dt;
      st.velocity.x *= Math.pow(0.08, dt);
      st.velocity.z *= Math.pow(0.08, dt);
      if (st.hitstunTimer <= 0) {
        st.hitstunTimer = 0;
        rt.knockbackActive = false;
        this.setIdleOrAir(rt);
      }
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Knockdown & Wakeup Sweep
    if (st.action === 'knockdown') {
      rt.wakeupTimer -= dt;
      st.velocity.x *= Math.pow(0.05, dt);
      st.velocity.z *= Math.pow(0.05, dt);

      if (st.grounded && rt.wakeupTimer < 1.0 && (input.lightPressed || input.heavyPressed)) {
        // Armored Wakeup Sweep (Aureus-07 performs Emergency Hover-Split Recovery!)
        rt.knockbackActive = false;
        st.invulnerableTimer = 0.42;
        if (cfg.id === 'aureus_07') {
          rt.kjWakeupSplitActive = true;
          st.modularSplitPhase = 0.42;
          events.push({
            type: 'kj_split_start',
            slot: st.slot,
            position: { ...st.position },
            targetPosition: { ...opp.state.position },
            reason: 'wakeup',
            colorHex: cfg.accentColorHex,
          });
        }
        this.startMove(rt, opp, 'wakeup_sweep', events);
        rt.prevBeamHeld = input.beamHeld;
        rt.prevBlockHeld = input.blockHeld;
        return;
      }

      if (rt.wakeupTimer <= 0 && st.grounded) {
        rt.knockbackActive = false;
        st.invulnerableTimer = 0.55;
        this.setIdleOrAir(rt);
      }
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Rage Ultimate Execution
    if (st.action === 'rage_ultimate') {
      this.stepRageUltimate(rt, opp, dt, events);
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Dodge Roll / Sidestep
    if (st.action === 'dodge') {
      rt.dodgeTimer -= dt;
      const dodgeSpeed = cfg.dashSpeedUnits * 1.45;
      st.velocity.x = rt.dodgeDirX * dodgeSpeed;
      st.velocity.z = rt.dodgeDirZ * dodgeSpeed;
      if (rt.dodgeTimer <= 0) {
        st.velocity.x *= 0.3;
        st.velocity.z *= 0.3;
        this.setIdleOrAir(rt);
      }
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Grab Start animation
    if (st.action === 'grab_start') {
      rt.grabStartTimer -= dt;
      st.velocity.x *= 0.82;
      st.velocity.z *= 0.82;
      if (rt.grabStartTimer <= 0) {
        this.setIdleOrAir(rt);
      }
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Grab Hold (holding enemy Titan!)
    if (st.action === 'grab_hold') {
      rt.grabHoldTimer -= dt;
      st.velocity.x = 0;
      st.velocity.z = 0;
      const anchor = this.computeGrabAnchorPos(rt);
      opp.state.position.x = anchor.x;
      opp.state.position.y = Math.max(0.8, anchor.y - opp.config.heightUnits * 0.3);
      opp.state.position.z = anchor.z;
      opp.state.velocity.x = 0;
      opp.state.velocity.y = 0;
      opp.state.velocity.z = 0;

      if (input.heavyPressed) {
        this.executeEnemyGrabFinish(rt, opp, 'grab_slam', worldMoveX, worldMoveZ, events);
      } else if (input.grabPressed || input.lightPressed || rt.grabHoldTimer <= 0) {
        this.executeEnemyGrabFinish(rt, opp, 'grab_throw', worldMoveX, worldMoveZ, events);
      }
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Throw Recovery
    if (st.action === 'throw') {
      rt.throwAnimTimer -= dt;
      st.velocity.x *= 0.82;
      st.velocity.z *= 0.82;
      if (rt.throwAnimTimer <= 0) {
        this.setIdleOrAir(rt);
      }
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Beam Charge
    if (st.action === 'beam_charge') {
      st.velocity.x *= 0.78;
      st.velocity.z *= 0.78;
      this.faceOpponentSmooth(rt, opp, dt * 8.0);
      rt.beamYaw = st.facingYaw;

      const chargeSec = Math.max(0.2, cfg.beam.chargeMs / 1000);
      st.beamChargeProgress = Math.min(1, st.beamChargeProgress + dt / chargeSec);

      if (!input.beamHeld && st.beamChargeProgress < 0.75) {
        // Released early -> convert into quick tap projectile if enough energy!
        st.beamChargeProgress = 0;
        if (st.energy >= cfg.beam.tapCost) {
          this.fireTapProjectile(rt, opp, events);
        } else {
          this.setIdleOrAir(rt);
        }
      } else if (st.beamChargeProgress >= 1) {
        this.enterBeamFire(rt, opp, events);
      }
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Beam Fire (Sustained volumetric energy ray!)
    if (st.action === 'beam_fire') {
      st.velocity.x *= 0.75;
      st.velocity.z *= 0.75;
      // Steer beam gently with left stick (or track opponent slowly)
      if (Math.abs(input.moveX) > 0.15) {
        rt.beamYaw = normalizeAngle(rt.beamYaw - input.moveX * 0.95 * dt);
      } else {
        const toOppYaw = Math.atan2(opp.state.position.x - st.position.x, opp.state.position.z - st.position.z);
        rt.beamYaw = lerpAngle(rt.beamYaw, toOppYaw, 0.75 * dt);
      }
      st.facingYaw = rt.beamYaw;

      st.energy = Math.max(0, st.energy - cfg.beam.beamDrainPerSec * dt);
      this.updateActiveBeamRay(rt, opp, dt, events);

      const outOfEnergy = st.energy <= 0.5;
      if (outOfEnergy || !input.beamHeld) {
        if (outOfEnergy) {
          st.energy = 0;
          st.energyOverheatTimer = 1.5;
        }
        events.push({ type: 'beam_end', slot: st.slot, titanId: cfg.id });
        this.setIdleOrAir(rt);
      }
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Active Attack Frame Progression & Combo Cancels
    if (st.action === 'attack' && st.activeMoveId) {
      this.stepAttackMove(rt, opp, dt, input, worldMoveX, worldMoveZ, events);
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // 3. Neutral / Locomotion / Carrying / Blocking action triggers

    // Rage Ultimate activation (highest priority when ready!)
    if (input.rageUltPressed && (st.rage >= 100 || st.rageActiveTimer > 0)) {
      if (st.carryingBuildingId) {
        this.destruction.shatterCarried(st.carryingBuildingId, st.position, st.slot, events);
        st.carryingBuildingId = null;
      }
      this.startRageUltimate(rt, opp, events);
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Carrying a building/prop
    if (st.carryingBuildingId !== null) {
      const anchor = this.computeGrabAnchorPos(rt);
      this.destruction.updateCarriedPosition(st.carryingBuildingId, anchor);

      if (input.grabPressed || input.heavyPressed) {
        this.throwCarriedBuilding(rt, opp, events);
        rt.prevBeamHeld = input.beamHeld;
        rt.prevBlockHeld = input.blockHeld;
        return;
      }
      if (input.lightPressed) {
        // Swing held debris as a brutal club slam!
        this.swingCarriedBuildingAsClub(rt, opp, events);
        rt.prevBeamHeld = input.beamHeld;
        rt.prevBlockHeld = input.blockHeld;
        return;
      }

      // Move slightly slower while hoisting a building
      const carrySpeed = cfg.walkSpeedUnits * (cfg.weightRank >= 4 ? 0.88 : 0.74);
      st.velocity.x = worldMoveX * carrySpeed;
      st.velocity.z = worldMoveZ * carrySpeed;
      this.faceOpponentSmooth(rt, opp, dt * 7.0);
      st.action = 'carrying';
      st.currentAnimation = 'GrabHold';
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Block / Perfect Parry / Dodge Roll
    const blockRising = input.blockPressed || (input.blockHeld && !rt.prevBlockHeld);
    if (blockRising && st.grounded) {
      if (moveMag > 0.45 && st.dodgeCooldownTimer <= 0) {
        // Dodge Roll / Sidestep with i-frames!
        st.action = 'dodge';
        st.currentAnimation = 'Run';
        st.invulnerableTimer = 0.24;
        st.dodgeCooldownTimer = 1.1;
        rt.dodgeTimer = 0.36;
        rt.dodgeDirX = worldMoveX;
        rt.dodgeDirZ = worldMoveZ;
        rt.prevBeamHeld = input.beamHeld;
        rt.prevBlockHeld = input.blockHeld;
        return;
      }
      st.action = 'block';
      st.currentAnimation = 'Block';
      st.parryWindowTimer = 0.18; // 180ms Perfect Parry window!
      rt.guardRegenDelay = 1.4;
      st.velocity.x *= 0.25;
      st.velocity.z *= 0.25;
      this.faceOpponentSmooth(rt, opp, dt * 10);
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    if ((input.blockHeld || (st.action === 'block' && st.parryWindowTimer > 0)) && st.grounded && st.guardStamina > 2) {
      st.action = 'block';
      st.currentAnimation = 'Block';
      rt.guardRegenDelay = 1.4;
      st.velocity.x *= 0.3;
      st.velocity.z *= 0.3;
      this.faceOpponentSmooth(rt, opp, dt * 8);
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    } else if (st.action === 'block') {
      this.setIdleOrAir(rt);
    }

    // Contextual GRAB (Lift building OR Grapple opponent!)
    if (input.grabPressed && st.grounded) {
      this.tryContextualGrab(rt, opp, events);
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Energy Beam / Tap Special
    const beamRising = input.beamPressed || (input.beamHeld && !rt.prevBeamHeld);
    if (beamRising && st.energyOverheatTimer <= 0) {
      if (input.beamHeld) {
        rt.beamHoldIntent = true;
        rt.beamHoldSec = 0;
      } else if (st.energy >= cfg.beam.tapCost) {
        this.fireTapProjectile(rt, opp, events);
        rt.prevBeamHeld = input.beamHeld;
        rt.prevBlockHeld = input.blockHeld;
        return;
      }
    }

    if (rt.beamHoldIntent) {
      if (input.beamHeld) {
        rt.beamHoldSec += dt;
        if (rt.beamHoldSec >= 0.16) {
          rt.beamHoldIntent = false;
          if (st.energy >= 20 && st.energyOverheatTimer <= 0) {
            st.action = 'beam_charge';
            st.currentAnimation = 'BeamCharge';
            st.beamChargeProgress = 0;
            this.faceOpponentSmooth(rt, opp, 10);
            rt.beamYaw = st.facingYaw;
            rt.prevBeamHeld = input.beamHeld;
            rt.prevBlockHeld = input.blockHeld;
            return;
          } else if (st.energy >= cfg.beam.tapCost) {
            this.fireTapProjectile(rt, opp, events);
            rt.prevBeamHeld = input.beamHeld;
            rt.prevBlockHeld = input.blockHeld;
            return;
          }
        }
      } else {
        // Released quickly -> tap projectile!
        rt.beamHoldIntent = false;
        if (st.energy >= cfg.beam.tapCost && st.energyOverheatTimer <= 0) {
          this.fireTapProjectile(rt, opp, events);
          rt.prevBeamHeld = input.beamHeld;
          rt.prevBlockHeld = input.blockHeld;
          return;
        }
      }
    }

    // Melee Attacks (Light, Directional Heavy, Dash Heavy, Air Kick)
    if (input.lightPressed) {
      const moveId: MoveId = !st.grounded ? 'air_attack' : 'light1';
      this.startMove(rt, opp, moveId, events);
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    if (input.heavyPressed) {
      const moveId = this.selectHeavyMove(rt, opp, input.sprint, worldMoveX, worldMoveZ, moveMag);
      this.startMove(rt, opp, moveId, events);
      rt.prevBeamHeld = input.beamHeld;
      rt.prevBlockHeld = input.blockHeld;
      return;
    }

    // Jump & Sustained Flight
    if (input.jumpPressed && st.grounded) {
      st.grounded = false;
      st.velocity.y = cfg.jumpImpulseUnits;
      st.action = 'jump';
      st.currentAnimation = 'Jump';
    }

    if (cfg.canFly && !st.grounded && input.jumpHeld && st.energy > 4 && st.energyOverheatTimer <= 0) {
      st.flying = true;
      st.action = 'fly';
      st.currentAnimation = 'Jump';
      st.energy = Math.max(0, st.energy - cfg.flightEnergyPerSec * dt);
      if (st.energy <= 0.5) {
        st.flying = false;
        st.energyOverheatTimer = 1.2;
      } else {
        const targetAlt = Math.min(FLIGHT_MAX_Y, Math.max(FLIGHT_MIN_Y, st.position.y + 0.3));
        st.velocity.y = (targetAlt - st.position.y) * 5.0;
      }
    } else {
      st.flying = false;
    }

    // 4. Locomotion (Walk / Sprint / Strafe + Moat & Chill speed modifiers)
    let speedMult = 1.0;
    if (st.chillMeter >= 50) speedMult *= 0.72;
    if (this.isInShallowMoat(st.position)) speedMult *= 0.9;

    const isSprinting = input.sprint && moveMag > 0.35;
    const targetSpeed = (isSprinting ? cfg.dashSpeedUnits : cfg.walkSpeedUnits) * speedMult * moveMag;
    const accel = st.grounded ? 14.0 : 6.0;
    const targetVx = worldMoveX * targetSpeed;
    const targetVz = worldMoveZ * targetSpeed;

    st.velocity.x += (targetVx - st.velocity.x) * Math.min(1, accel * dt);
    st.velocity.z += (targetVz - st.velocity.z) * Math.min(1, accel * dt);

    // Facing: auto-face opponent unless sprinting away to grab buildings/pickups
    const toOppX = opp.state.position.x - st.position.x;
    const toOppZ = opp.state.position.z - st.position.z;
    const toOppDist = Math.max(0.01, Math.hypot(toOppX, toOppZ));
    const dotToOpp = worldMoveX * (toOppX / toOppDist) + worldMoveZ * (toOppZ / toOppDist);

    if (isSprinting && dotToOpp < 0.25 && moveMag > 0.35) {
      const moveYaw = Math.atan2(worldMoveX, worldMoveZ);
      st.facingYaw = lerpAngle(st.facingYaw, moveYaw, 10.0 * dt);
    } else {
      this.faceOpponentSmooth(rt, opp, dt * 9.0);
    }

    // Update locomotion action & rhythmic footstep cues
    if (st.grounded) {
      if (moveMag > 0.15) {
        st.action = isSprinting ? 'run' : 'walk';
        st.currentAnimation = isSprinting ? 'Run' : 'Walk';
        rt.stepSoundTimer -= dt;
        if (rt.stepSoundTimer <= 0) {
          rt.stepSoundTimer = isSprinting ? 0.28 : 0.46;
          events.push({
            type: 'footstep',
            slot: st.slot,
            titanId: cfg.id,
            position: { ...st.position },
            weightRank: cfg.weightRank,
            heavy: cfg.weightRank >= 4 || isSprinting,
          });
        }
      } else {
        st.action = 'idle';
        st.currentAnimation = 'Idle';
        rt.stepSoundTimer = 0.2;
      }
    } else if (!st.flying) {
      st.action = 'jump';
      st.currentAnimation = 'Jump';
    }

    rt.prevBeamHeld = input.beamHeld;
    rt.prevBlockHeld = input.blockHeld;
  }

  private selectHeavyMove(
    rt: FighterRuntime,
    opp: FighterRuntime,
    sprint: boolean,
    worldMoveX: number,
    worldMoveZ: number,
    moveMag: number,
  ): MoveId {
    if (!rt.state.grounded) return 'air_attack';
    if (sprint && moveMag > 0.4) return 'dash_attack';

    if (moveMag > 0.4) {
      const dx = opp.state.position.x - rt.state.position.x;
      const dz = opp.state.position.z - rt.state.position.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      const dot = (worldMoveX * dx + worldMoveZ * dz) / dist;
      if (dot > 0.45) return 'heavy_forward';
      if (dot < -0.45) return 'heavy_back';
    }
    return 'heavy_neutral';
  }

  private startMove(
    rt: FighterRuntime,
    opp: FighterRuntime,
    moveId: MoveId,
    events: CombatEvent[],
  ): void {
    const move = rt.moveMap.get(moveId);
    if (!move) return;

    const st = rt.state;
    if (move.energyCost > 0) {
      if (st.energy < move.energyCost) return;
      st.energy = Math.max(0, st.energy - move.energyCost);
    }

    st.action = 'attack';
    st.activeMoveId = move.id;
    st.moveElapsedMs = 0;
    st.moveHitConfirmed = false;
    st.currentAnimation = move.animation;
    rt.hitsLandedThisMove = 0;
    rt.nextHitThresholdMs = (move.startupFrames / 60) * 1000;
    rt.bufferedAction = null;

    if (move.id === 'light1') st.comboStep = 1;
    else if (move.id === 'light2') st.comboStep = 2;
    else if (move.id === 'light3' || move.id === 'combo_launcher') st.comboStep = 3;
    else st.comboStep = 0;

    // Face opponent cleanly on strike startup
    this.faceOpponentSmooth(rt, opp, 10.0);

    // Apply initial forward lunge velocity
    if (move.lungeVelocity && move.lungeVelocity > 0) {
      st.velocity.x = Math.sin(st.facingYaw) * move.lungeVelocity;
      st.velocity.z = Math.cos(st.facingYaw) * move.lungeVelocity;
    }

    // Air dive tracking toward opponent
    if (move.id === 'air_attack') {
      st.flying = false;
      const dx = opp.state.position.x - st.position.x;
      const dz = opp.state.position.z - st.position.z;
      const dist = Math.max(0.1, Math.hypot(dx, dz));
      st.velocity.x = (dx / dist) * Math.min(12, dist * 1.6);
      st.velocity.z = (dz / dist) * Math.min(12, dist * 1.6);
      st.velocity.y = Math.min(st.velocity.y, -7.5);
    }

    events.push({
      type: 'attack_swing',
      slot: st.slot,
      titanId: rt.config.id,
      moveId: move.id,
      position: { ...st.position },
      heavy: move.damage >= 55 || move.id === 'combo_launcher',
    });
  }

  private stepAttackMove(
    rt: FighterRuntime,
    opp: FighterRuntime,
    dt: number,
    input: InputState,
    worldMoveX: number,
    worldMoveZ: number,
    events: CombatEvent[],
  ): void {
    const st = rt.state;
    const move = st.activeMoveId ? rt.moveMap.get(st.activeMoveId) : undefined;
    if (!move) {
      this.setIdleOrAir(rt);
      return;
    }

    st.moveElapsedMs += dt * 1000;

    // Buffer follow-up combo inputs cleanly
    if (input.lightPressed) {
      rt.bufferedAction = 'light';
      rt.bufferTimer = 0.2;
    } else if (input.heavyPressed) {
      rt.bufferedAction = 'heavy';
      rt.bufferTimer = 0.2;
    } else if (input.grabPressed) {
      rt.bufferedAction = 'grab';
      rt.bufferTimer = 0.16;
    }

    const startupMs = (move.startupFrames / 60) * 1000;
    const activeMs = (move.activeFrames / 60) * 1000;
    const recoveryMs = (move.recoveryFrames / 60) * 1000;
    const totalMs = startupMs + activeMs + recoveryMs;

    // Aureus-07 Hover-Split Wakeup visual decay
    if (rt.kjWakeupSplitActive) {
      const progress = Math.min(1, st.moveElapsedMs / Math.max(1, totalMs));
      st.modularSplitPhase = progress < 0.6 ? 0.45 * (1 - progress * 0.4) : Math.max(0, 0.34 * (1 - (progress - 0.6) / 0.4));
    }

    // Damp horizontal velocity after startup lunge
    if (st.moveElapsedMs > startupMs + activeMs * 0.4) {
      st.velocity.x *= Math.pow(0.04, dt);
      st.velocity.z *= Math.pow(0.04, dt);
    }

    // Active Hit Detection Window (supports multiHitCount!)
    const totalHits = Math.max(1, move.multiHitCount ?? 1);
    const inActiveWindow = st.moveElapsedMs >= startupMs && st.moveElapsedMs <= startupMs + activeMs;

    if (inActiveWindow && rt.hitsLandedThisMove < totalHits && st.moveElapsedMs >= rt.nextHitThresholdMs) {
      const hitCenter: Vec3 = {
        x: st.position.x + Math.sin(st.facingYaw) * Math.min(2.4, move.rangeUnits * 0.45),
        y: st.position.y + rt.config.heightUnits * 0.45,
        z: st.position.z + Math.cos(st.facingYaw) * Math.min(2.4, move.rangeUnits * 0.45),
      };

      // Damage buildings & military inside strike arc on first active swing
      if (rt.hitsLandedThisMove === 0) {
        const bRes = this.destruction.damageBuildingsInRadius(
          hitCenter,
          move.rangeUnits * 0.72,
          move.damage * 0.75,
          st.slot,
          events,
        );
        if (bRes.collapsedCount > 0) {
          this.onBuildingDestroyedByFighter(rt, bRes.collapsedCount, bRes.score);
        }

        const mRes = this.military.damageUnitsInRadius(
          hitCenter,
          move.rangeUnits * 0.85,
          move.damage,
          st.slot,
          events,
          !st.grounded || move.id === 'air_attack' || move.arcDegrees >= 180,
        );
        if (mRes.destroyedCount > 0) {
          this.onMilitaryDestroyedByFighter(rt, mRes.score, mRes.xylarDronesDestroyed);
        }
      }

      // Check hit against enemy Titan
      if (opp.state.hp > 0 && this.isTargetInMeleeArc(rt, opp, move)) {
        const perHitDmg = Math.max(1, Math.round(move.damage / totalHits));
        const isLastHit = rt.hitsLandedThisMove + 1 >= totalHits;

        const landed = this.applyDamage(
          rt,
          opp,
          {
            moveId: move.id,
            damage: perHitDmg,
            guardDamage: Math.max(1, Math.round(move.guardDamage / totalHits)),
            damageType: move.damageType,
            element: move.element,
            knockback: isLastHit ? move.knockback : move.knockback * 0.2,
            launchY: isLastHit ? move.launchY : 0,
            causesKnockdown: isLastHit && Boolean(move.causesKnockdown),
            breaksGuard: isLastHit && Boolean(move.breaksGuard),
            hitstopMs: isLastHit ? move.hitstopMs : Math.min(35, move.hitstopMs),
            position: {
              x: (st.position.x + opp.state.position.x) * 0.5,
              y: opp.state.position.y + opp.config.heightUnits * 0.5,
              z: (st.position.z + opp.state.position.z) * 0.5,
            },
          },
          events,
        );

        if (landed) {
          st.moveHitConfirmed = true;
          this.addRage(rt, move.rageGain / totalHits, events);
        }
        rt.hitsLandedThisMove++;
        rt.nextHitThresholdMs = startupMs + (activeMs / totalHits) * rt.hitsLandedThisMove;
      } else if (rt.hitsLandedThisMove === 0 && st.moveElapsedMs >= startupMs + activeMs * 0.8) {
        rt.hitsLandedThisMove = totalHits; // Whiffed active frames
      }
    }

    // Cancel Window -> smooth combo chaining (`L -> L -> L`, `L -> L -> H`)!
    const inCancelWindow =
      st.moveElapsedMs >= startupMs + activeMs * 0.55 &&
      st.moveElapsedMs <= totalMs - 30 &&
      move.cancelInto &&
      move.cancelInto.length > 0;

    if (inCancelWindow && rt.bufferedAction && (st.moveHitConfirmed || st.moveElapsedMs >= startupMs + activeMs)) {
      let nextMove: MoveId | null = null;
      if (rt.bufferedAction === 'light') {
        if (move.cancelInto!.includes('light2')) nextMove = 'light2';
        else if (move.cancelInto!.includes('light3')) nextMove = 'light3';
      } else if (rt.bufferedAction === 'heavy') {
        if (move.cancelInto!.includes('combo_launcher')) nextMove = 'combo_launcher';
        else if (move.cancelInto!.includes('heavy_forward')) nextMove = 'heavy_forward';
        else if (move.cancelInto!.includes('heavy_neutral')) nextMove = 'heavy_neutral';
      }

      if (nextMove) {
        this.finishKjWakeupIfNeeded(rt, opp, events);
        this.startMove(rt, opp, nextMove, events);
        return;
      }
    }

    // End of move recovery
    if (st.moveElapsedMs >= totalMs) {
      this.finishKjWakeupIfNeeded(rt, opp, events);
      st.activeMoveId = null;
      st.moveElapsedMs = 0;
      this.setIdleOrAir(rt);

      // Consume buffered non-cancel action right on frame 1 of neutral
      if (rt.bufferedAction === 'light' && st.grounded) {
        this.startMove(rt, opp, 'light1', events);
      } else if (rt.bufferedAction === 'heavy' && st.grounded) {
        const hId = this.selectHeavyMove(rt, opp, input.sprint, worldMoveX, worldMoveZ, Math.hypot(worldMoveX, worldMoveZ));
        this.startMove(rt, opp, hId, events);
      }
    }
  }

  private finishKjWakeupIfNeeded(rt: FighterRuntime, opp: FighterRuntime, events: CombatEvent[]): void {
    if (!rt.kjWakeupSplitActive) return;
    rt.kjWakeupSplitActive = false;
    rt.state.modularSplitPhase = 0;
    events.push({
      type: 'kj_split_end',
      slot: rt.state.slot,
      position: { ...rt.state.position },
      targetPosition: { ...opp.state.position },
      slamDamage: 0,
      colorHex: rt.config.accentColorHex,
    });
  }

  private isTargetInMeleeArc(attacker: FighterRuntime, defender: FighterRuntime, move: MoveSpec): boolean {
    const aPos = attacker.state.position;
    const dPos = defender.state.position;
    const dx = dPos.x - aPos.x;
    const dz = dPos.z - aPos.z;
    const distXZ = Math.hypot(dx, dz);

    const effectiveReach = move.rangeUnits + defender.config.colliderRadiusUnits * 0.9;
    if (distXZ > effectiveReach) return false;

    const dy = Math.abs(dPos.y - aPos.y);
    const maxVertical = move.id === 'air_attack' ? 5.2 : 3.6;
    if (dy > maxVertical) return false;

    if (move.arcDegrees >= 350 || distXZ < 1.2) return true;

    const angleToTarget = Math.atan2(dx, dz);
    const angleDiffDeg = Math.abs(normalizeAngle(angleToTarget - attacker.state.facingYaw)) * (180 / Math.PI);
    return angleDiffDeg <= move.arcDegrees * 0.55;
  }

  private tryContextualGrab(rt: FighterRuntime, opp: FighterRuntime, events: CombatEvent[]): void {
    const st = rt.state;
    const oppDist = Math.hypot(opp.state.position.x - st.position.x, opp.state.position.z - st.position.z);
    const enemyGrabbable =
      opp.state.hp > 0 &&
      opp.state.invulnerableTimer <= 0 &&
      opp.state.action !== 'knockdown' &&
      opp.state.action !== 'rage_ultimate' &&
      opp.state.action !== 'grabbed' &&
      opp.state.position.y < 2.2;

    const clinchRange = rt.config.colliderRadiusUnits + opp.config.colliderRadiusUnits + 2.1;
    const outerGrabRange = clinchRange + 1.0;

    const nearBldg = this.destruction.findNearestLiftable(st.position, 4.6, rt.config.weightRank);

    // If enemy is right in tight clinch and closer than any building -> Grapple Enemy!
    const bldgDist = nearBldg ? Math.hypot(nearBldg.x - st.position.x, nearBldg.z - st.position.z) : Infinity;

    if (enemyGrabbable && oppDist <= clinchRange && oppDist <= bldgDist + 0.8) {
      this.initiateEnemyGrapple(rt, opp, events);
      return;
    }

    // Lift nearby throwable prop or damaged small building!
    if (nearBldg) {
      const anchor = this.computeGrabAnchorPos(rt);
      const carried = this.destruction.startCarry(nearBldg.id, st.slot, anchor);
      if (carried) {
        st.carryingBuildingId = carried.id;
        st.action = 'carrying';
        st.currentAnimation = 'GrabHold';
        events.push({
          type: 'grab',
          slot: st.slot,
          target: 'building',
          targetId: carried.id,
          position: { ...anchor },
        });
        return;
      }
    }

    // Fallback to outer enemy grapple range
    if (enemyGrabbable && oppDist <= outerGrabRange) {
      this.initiateEnemyGrapple(rt, opp, events);
      return;
    }

    // Whiffed grab lunge
    st.action = 'grab_start';
    st.currentAnimation = 'GrabStart';
    rt.grabStartTimer = 0.34;
    st.velocity.x = Math.sin(st.facingYaw) * 5.0;
    st.velocity.z = Math.cos(st.facingYaw) * 5.0;
  }

  private initiateEnemyGrapple(rt: FighterRuntime, opp: FighterRuntime, events: CombatEvent[]): void {
    const st = rt.state;
    // Drop any building the opponent was carrying
    if (opp.state.carryingBuildingId) {
      this.destruction.shatterCarried(opp.state.carryingBuildingId, opp.state.position, st.slot, events);
      opp.state.carryingBuildingId = null;
    }
    if (opp.state.action === 'beam_fire') {
      events.push({ type: 'beam_end', slot: opp.state.slot, titanId: opp.config.id });
    }

    this.faceOpponentSmooth(rt, opp, 10.0);
    st.action = 'grab_hold';
    st.currentAnimation = 'GrabHold';
    st.grabTargetSlot = opp.state.slot;
    rt.grabHoldTimer = 0.85;

    opp.state.action = 'grabbed';
    opp.state.currentAnimation = 'HitReact';
    opp.state.activeMoveId = null;
    opp.state.flying = false;

    events.push({
      type: 'grab',
      slot: st.slot,
      target: 'enemy',
      targetId: opp.config.id,
      position: { ...opp.state.position },
    });
  }

  private executeEnemyGrabFinish(
    rt: FighterRuntime,
    opp: FighterRuntime,
    moveId: 'grab_throw' | 'grab_slam',
    aimX: number,
    aimZ: number,
    events: CombatEvent[],
  ): void {
    const move = rt.moveMap.get(moveId);
    const st = rt.state;

    st.grabTargetSlot = null;
    st.action = 'throw';
    st.currentAnimation = 'Throw';
    rt.throwAnimTimer = 0.45;

    // Direction of throw: stick aim if held, else forward facing
    let dirX = Math.sin(st.facingYaw);
    let dirZ = Math.cos(st.facingYaw);
    const aimLen = Math.hypot(aimX, aimZ);
    if (aimLen > 0.35) {
      dirX = aimX / aimLen;
      dirZ = aimZ / aimLen;
      st.facingYaw = Math.atan2(dirX, dirZ);
    }

    // Weight-class throw distance scaling
    const weightPenalty = rt.config.weightRank + 1 < opp.config.weightRank && rt.config.weightRank < 4 ? 0.65 : 1.0;
    const kb = (move?.knockback ?? (moveId === 'grab_throw' ? 22 : 12)) * weightPenalty;
    const launchY = (move?.launchY ?? (moveId === 'grab_throw' ? 7.5 : 3.5)) * weightPenalty;
    const damage = Math.round((move?.damage ?? (moveId === 'grab_throw' ? 95 : 125)) * (weightPenalty < 1 ? 0.85 : 1));

    const throwVel: Vec3 = { x: dirX * kb, y: launchY, z: dirZ * kb };
    events.push({
      type: 'throw',
      slot: st.slot,
      target: 'enemy',
      targetId: opp.config.id,
      position: { ...opp.state.position },
      velocity: throwVel,
    });

    // Release opponent from 'grabbed' before applying damage/knockback
    opp.state.action = 'hitstun';
    this.applyDamage(
      rt,
      opp,
      {
        moveId,
        damage,
        guardDamage: 100,
        damageType: move?.damageType ?? 'blunt',
        element: move?.element ?? 'none',
        knockback: kb,
        launchY,
        causesKnockdown: true,
        breaksGuard: true,
        hitstopMs: move?.hitstopMs ?? 95,
        position: { ...opp.state.position },
        overrideDir: { x: dirX, z: dirZ },
      },
      events,
    );
    this.addRage(rt, move?.rageGain ?? 10, events);
  }

  private throwCarriedBuilding(rt: FighterRuntime, opp: FighterRuntime, events: CombatEvent[]): void {
    const st = rt.state;
    const bId = st.carryingBuildingId;
    if (!bId) return;

    this.faceOpponentSmooth(rt, opp, 10.0);
    const startPos = this.computeGrabAnchorPos(rt);
    const thrown = this.destruction.releaseCarryAsThrow(
      bId,
      st.slot,
      startPos,
      opp.state.position,
      rt.config.weightRank,
    );

    st.carryingBuildingId = null;
    st.action = 'throw';
    st.currentAnimation = 'Throw';
    rt.throwAnimTimer = 0.38;

    if (thrown && thrown.thrown) {
      events.push({
        type: 'throw',
        slot: st.slot,
        target: 'building',
        targetId: thrown.id,
        position: { ...startPos },
        velocity: { ...thrown.thrown.velocity },
      });
    }
  }

  private swingCarriedBuildingAsClub(rt: FighterRuntime, opp: FighterRuntime, events: CombatEvent[]): void {
    const st = rt.state;
    const bId = st.carryingBuildingId;
    if (!bId) return;

    this.faceOpponentSmooth(rt, opp, 10.0);
    const hitPos = this.computeGrabAnchorPos(rt);
    const explosive = this.destruction.shatterCarried(bId, hitPos, st.slot, events);
    st.carryingBuildingId = null;
    st.action = 'throw';
    st.currentAnimation = 'AttackHeavy';
    rt.throwAnimTimer = 0.42;

    const dist = Math.hypot(opp.state.position.x - st.position.x, opp.state.position.z - st.position.z);
    if (opp.state.hp > 0 && dist <= rt.config.colliderRadiusUnits + opp.config.colliderRadiusUnits + 3.8) {
      this.applyDamage(
        rt,
        opp,
        {
          moveId: 'building_throw',
          damage: explosive ? 135 : 105,
          guardDamage: 80,
          damageType: explosive ? 'energy' : 'blunt',
          element: explosive ? 'explosive' : 'none',
          knockback: 18.0,
          launchY: 5.5,
          causesKnockdown: true,
          breaksGuard: true,
          hitstopMs: 95,
          position: hitPos,
        },
        events,
      );
    }
  }

  private fireTapProjectile(rt: FighterRuntime, opp: FighterRuntime, events: CombatEvent[]): void {
    const st = rt.state;
    const beam = rt.config.beam;
    const move = rt.moveMap.get('beam_tap');

    st.energy = Math.max(0, st.energy - beam.tapCost);
    if (st.energy <= 0.5) {
      st.energyOverheatTimer = 1.2;
    }

    this.faceOpponentSmooth(rt, opp, 10.0);
    st.action = 'throw';
    st.currentAnimation = 'BeamFire';
    rt.throwAnimTimer = 0.34;

    const origin = this.computeBeamOriginPos(rt);
    const toX = opp.state.position.x - origin.x;
    const toY = opp.state.position.y + opp.config.heightUnits * 0.5 - origin.y;
    const toZ = opp.state.position.z - origin.z;
    const dist = Math.max(0.1, Math.hypot(toX, toY, toZ));
    const baseYaw = Math.atan2(toX, toZ);

    const count = Math.max(1, beam.tapProjectileCount);
    const spreadRad = count > 1 ? 0.14 : 0;

    for (let i = 0; i < count; i++) {
      const offsetAngle = count > 1 ? (i - (count - 1) / 2) * spreadRad : 0;
      const yaw = baseYaw + offsetAngle;
      const speed = beam.tapSpeedUnits;
      const pitchVel = (toY / dist) * speed;

      this.projectileSeq++;
      this.projectiles.push({
        id: `proj_${this.projectileSeq}`,
        owner: st.slot,
        titanId: rt.config.id,
        position: { ...origin },
        velocity: {
          x: Math.sin(yaw) * speed,
          y: pitchVel,
          z: Math.cos(yaw) * speed,
        },
        damage: beam.tapDamage,
        guardDamage: move?.guardDamage ?? 16,
        damageType: 'energy',
        element: beam.element,
        colorHex: beam.colorHex,
        radius: beam.style === 'sonic_cone' ? 2.4 : 1.05,
        knockback: move?.knockback ?? 8.5,
        launchY: move?.launchY ?? 2.2,
        breaksGuard: Boolean(move?.breaksGuard),
        energyDrain: rt.config.id === 'abyssor' ? 15 : 0,
        lifetimeSec: Math.min(1.6, (move?.rangeUnits ?? 28) / Math.max(1, speed)),
        alive: true,
      });
    }

    events.push({
      type: 'beam_start',
      slot: st.slot,
      titanId: rt.config.id,
      style: beam.style,
      colorHex: beam.colorHex,
      origin,
      target: {
        x: opp.state.position.x,
        y: opp.state.position.y + opp.config.heightUnits * 0.5,
        z: opp.state.position.z,
      },
      isTapProjectile: true,
      isMech: isMechanicalTitan(rt.config.id),
    });
  }

  private enterBeamFire(rt: FighterRuntime, opp: FighterRuntime, events: CombatEvent[]): void {
    const st = rt.state;
    const beam = rt.config.beam;
    st.action = 'beam_fire';
    st.currentAnimation = 'BeamFire';
    st.beamChargeProgress = 1;
    rt.beamTickAccum = 0.06;

    const origin = this.computeBeamOriginPos(rt);
    const dirX = Math.sin(rt.beamYaw);
    const dirZ = Math.cos(rt.beamYaw);
    const target: Vec3 = {
      x: origin.x + dirX * beam.beamRangeUnits,
      y: Math.max(1.2, opp.state.position.y + opp.config.heightUnits * 0.5),
      z: origin.z + dirZ * beam.beamRangeUnits,
    };
    rt.beamActiveOrigin = origin;
    rt.beamActiveTarget = target;

    events.push({
      type: 'beam_start',
      slot: st.slot,
      titanId: rt.config.id,
      style: beam.style,
      colorHex: beam.colorHex,
      origin,
      target,
      isTapProjectile: false,
      isMech: isMechanicalTitan(rt.config.id),
    });
  }

  private updateActiveBeamRay(
    rt: FighterRuntime,
    opp: FighterRuntime,
    dt: number,
    events: CombatEvent[],
  ): void {
    const st = rt.state;
    const beam = rt.config.beam;
    const origin = this.computeBeamOriginPos(rt);
    const dirX = Math.sin(rt.beamYaw);
    const dirZ = Math.cos(rt.beamYaw);

    let rayEndDist = beam.beamRangeUnits;
    let hitTarget = false;

    // Check ray intersection against opponent Titan
    if (opp.state.hp > 0) {
      const rx = opp.state.position.x - origin.x;
      const rz = opp.state.position.z - origin.z;
      const proj = rx * dirX + rz * dirZ;
      if (proj > 0 && proj <= beam.beamRangeUnits) {
        const closestX = origin.x + dirX * proj;
        const closestZ = origin.z + dirZ * proj;
        const perpDist = Math.hypot(opp.state.position.x - closestX, opp.state.position.z - closestZ);
        if (perpDist <= beam.beamRadiusUnits + opp.config.colliderRadiusUnits) {
          hitTarget = true;
          rayEndDist = proj;
        }
      }
    }

    const target: Vec3 = {
      x: origin.x + dirX * rayEndDist,
      y: hitTarget ? opp.state.position.y + opp.config.heightUnits * 0.5 : Math.max(1.0, origin.y - 0.6),
      z: origin.z + dirZ * rayEndDist,
    };
    rt.beamActiveOrigin = origin;
    rt.beamActiveTarget = target;

    rt.beamTickAccum -= dt;
    if (rt.beamTickAccum <= 0) {
      const tickInterval = 0.22;
      rt.beamTickAccum = tickInterval;

      // Carve through city buildings & military along beam ray!
      const bRes = this.destruction.damageBuildingsAlongRay(
        origin,
        { x: dirX, y: 0, z: dirZ },
        rayEndDist,
        beam.beamRadiusUnits,
        beam.beamDps * tickInterval * 1.15,
        st.slot,
        events,
      );
      if (bRes.collapsedCount > 0) {
        this.onBuildingDestroyedByFighter(rt, bRes.collapsedCount, bRes.score);
      }

      const mRes = this.military.damageUnitsAlongRay(
        origin,
        { x: dirX, y: 0, z: dirZ },
        rayEndDist,
        beam.beamRadiusUnits + 0.6,
        beam.beamDps * tickInterval * 1.5,
        st.slot,
        events,
      );
      if (mRes.destroyedCount > 0) {
        this.onMilitaryDestroyedByFighter(rt, mRes.score, mRes.xylarDronesDestroyed);
      }

      if (hitTarget) {
        const tickDmg = Math.max(4, Math.round(beam.beamDps * tickInterval));
        const landed = this.applyDamage(
          rt,
          opp,
          {
            moveId: 'beam_hold',
            damage: tickDmg,
            guardDamage: 12,
            damageType: 'energy',
            element: beam.element,
            knockback: 5.5,
            launchY: 0,
            causesKnockdown: false,
            breaksGuard: false,
            hitstopMs: 0,
            position: target,
            noHitstun: opp.state.action === 'beam_fire' || opp.state.action === 'beam_charge',
          },
          events,
        );
        if (landed) {
          this.addRage(rt, 3, events);
          if (beam.energyDrainEnemyPerSec) {
            opp.state.energy = Math.max(0, opp.state.energy - beam.energyDrainEnemyPerSec * tickInterval);
          }
          if (beam.chillPerSec) {
            this.applyChill(opp, beam.chillPerSec * tickInterval);
          }
        }
      }

      events.push({
        type: 'beam_tick',
        slot: st.slot,
        titanId: rt.config.id,
        style: beam.style,
        colorHex: beam.colorHex,
        origin,
        target,
        hitTarget,
      });
    }
  }

  private areBeamsClashingHeadOn(a: FighterRuntime, b: FighterRuntime): boolean {
    const dx = b.state.position.x - a.state.position.x;
    const dz = b.state.position.z - a.state.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 3.0 || dist > Math.min(a.config.beam.beamRangeUnits, b.config.beam.beamRangeUnits) + 3.0) {
      return false;
    }
    const nx = dx / dist;
    const nz = dz / dist;
    const aDot = Math.sin(a.beamYaw) * nx + Math.cos(a.beamYaw) * nz;
    const bDot = Math.sin(b.beamYaw) * -nx + Math.cos(b.beamYaw) * -nz;
    return aDot > 0.65 && bDot > 0.65;
  }

  private startBeamClash(events: CombatEvent[]): void {
    const pRt = this.playerRt!;
    const cRt = this.cpuRt!;

    this.phase = 'beam_clash';
    pRt.state.action = 'beam_clash';
    cRt.state.action = 'beam_clash';
    pRt.state.currentAnimation = 'BeamFire';
    cRt.state.currentAnimation = 'BeamFire';
    pRt.state.velocity.x = 0;
    pRt.state.velocity.z = 0;
    cRt.state.velocity.x = 0;
    cRt.state.velocity.z = 0;

    // Face directly at each other
    pRt.state.facingYaw = Math.atan2(cRt.state.position.x - pRt.state.position.x, cRt.state.position.z - pRt.state.position.z);
    cRt.state.facingYaw = Math.atan2(pRt.state.position.x - cRt.state.position.x, pRt.state.position.z - cRt.state.position.z);
    pRt.beamYaw = pRt.state.facingYaw;
    cRt.beamYaw = cRt.state.facingYaw;

    const pOrig = this.computeBeamOriginPos(pRt);
    const cOrig = this.computeBeamOriginPos(cRt);
    const mid: Vec3 = {
      x: (pOrig.x + cOrig.x) * 0.5,
      y: (pOrig.y + cOrig.y) * 0.5,
      z: (pOrig.z + cOrig.z) * 0.5,
    };

    pRt.beamActiveOrigin = pOrig;
    pRt.beamActiveTarget = mid;
    cRt.beamActiveOrigin = cOrig;
    cRt.beamActiveTarget = mid;

    this.beamClash = {
      active: true,
      elapsedSec: 0,
      durationSec: BEAM_CLASH_DURATION_SEC,
      balance: 0,
      playerTaps: 0,
      cpuPowerRate: this.ai.getClashPowerRate(),
      clashPoint: mid,
      playerColorHex: pRt.config.beam.colorHex,
      cpuColorHex: cRt.config.beam.colorHex,
    };

    this.setBanner('BEAM CLASH! MASH ATTACK / BEAM!', '#38E4FF', 2.4);
    events.push({
      type: 'beam_clash_start',
      clashPoint: { ...mid },
      playerColorHex: pRt.config.beam.colorHex,
      cpuColorHex: cRt.config.beam.colorHex,
    });
  }

  private stepBeamClash(
    dt: number,
    playerInput: InputState,
    cpuInput: InputState,
    events: CombatEvent[],
  ): void {
    const pRt = this.playerRt!;
    const cRt = this.cpuRt!;
    const clash = this.beamClash;

    clash.elapsedSec += dt;

    let delta = 0;
    // Player mash pushes balance toward +1
    if (playerInput.lightPressed || playerInput.heavyPressed || playerInput.beamPressed) {
      clash.playerTaps++;
      delta += 0.135;
    }

    // CPU pushes balance toward -1 (either via explicit AI taps or steady pressure)
    if (cpuInput.beamPressed || cpuInput.lightPressed) {
      delta -= 0.105;
    } else {
      delta -= clash.cpuPowerRate * 0.032 * dt;
    }

    clash.balance = Math.max(-1, Math.min(1, clash.balance + delta));

    const pOrig = this.computeBeamOriginPos(pRt);
    const cOrig = this.computeBeamOriginPos(cRt);
    const t = Math.max(0.08, Math.min(0.92, (clash.balance + 1) * 0.5));
    const clashPoint: Vec3 = {
      x: pOrig.x + (cOrig.x - pOrig.x) * t,
      y: pOrig.y + (cOrig.y - pOrig.y) * t,
      z: pOrig.z + (cOrig.z - pOrig.z) * t,
    };

    clash.clashPoint = clashPoint;
    pRt.beamActiveOrigin = pOrig;
    pRt.beamActiveTarget = clashPoint;
    cRt.beamActiveOrigin = cOrig;
    cRt.beamActiveTarget = clashPoint;

    // Drain energy gradually during clash
    pRt.state.energy = Math.max(5, pRt.state.energy - 10 * dt);
    cRt.state.energy = Math.max(5, cRt.state.energy - 10 * dt);

    if (Math.abs(clash.balance) >= 1.0 || clash.elapsedSec >= clash.durationSec) {
      const winnerSlot: FighterSlot = clash.balance >= 0 ? 'player' : 'cpu';
      const loserSlot: FighterSlot = winnerSlot === 'player' ? 'cpu' : 'player';
      const winnerRt = winnerSlot === 'player' ? pRt : cRt;
      const loserRt = loserSlot === 'player' ? pRt : cRt;

      clash.active = false;
      this.phase = 'fighting';
      if (winnerSlot === 'player') {
        this.beamClashesWon++;
        this.score += 650;
      }

      const explosionPos: Vec3 = {
        x: loserRt.state.position.x,
        y: loserRt.state.position.y + loserRt.config.heightUnits * 0.5,
        z: loserRt.state.position.z,
      };

      events.push(
        { type: 'beam_end', slot: 'player', titanId: pRt.config.id },
        { type: 'beam_end', slot: 'cpu', titanId: cRt.config.id },
        {
          type: 'beam_clash_win',
          winner: winnerSlot,
          loser: loserSlot,
          explosionPoint: explosionPos,
          damage: 190,
          colorHex: winnerRt.config.beam.colorHex,
        },
      );

      this.setIdleOrAir(winnerRt);
      loserRt.state.action = 'hitstun';
      loserRt.state.energy = 0;
      loserRt.state.energyOverheatTimer = 1.8;

      this.applyDamage(
        winnerRt,
        loserRt,
        {
          moveId: 'beam_hold',
          damage: 190,
          guardDamage: 100,
          damageType: 'energy',
          element: winnerRt.config.beam.element,
          knockback: 25.0,
          launchY: 8.5,
          causesKnockdown: true,
          breaksGuard: true,
          hitstopMs: 165,
          position: explosionPos,
        },
        events,
      );

      // Blast nearby structures & military around clash explosion
      const bRes = this.destruction.damageBuildingsInRadius(explosionPos, 9.0, 120, winnerSlot, events);
      if (bRes.collapsedCount > 0) this.onBuildingDestroyedByFighter(winnerRt, bRes.collapsedCount, bRes.score);
      const mRes = this.military.damageUnitsInRadius(explosionPos, 10.0, 100, winnerSlot, events);
      if (mRes.destroyedCount > 0) this.onMilitaryDestroyedByFighter(winnerRt, mRes.score, mRes.xylarDronesDestroyed);

      this.setBanner(
        winnerSlot === 'player' ? 'BEAM CLASH VICTORY!' : 'OVERPOWERED IN BEAM CLASH!',
        winnerRt.config.beam.colorHex,
        2.2,
      );
    }
  }

  private addRage(rt: FighterRuntime, amount: number, events: CombatEvent[]): void {
    if (amount <= 0) return;
    const st = rt.state;
    if (st.action === 'rage_ultimate') return;

    const wasBelowFull = st.rage < 100 && st.rageActiveTimer <= 0;
    st.rage = Math.min(100, st.rage + amount);
    if (wasBelowFull && st.rage >= 100) {
      this.activateRageOverdrive(rt, events);
    }
  }

  private activateRageOverdrive(rt: FighterRuntime, events: CombatEvent[]): void {
    const st = rt.state;
    st.rage = 100;
    st.rageActiveTimer = RAGE_OVERDRIVE_DURATION_SEC;

    events.push(
      {
        type: 'rage_activate',
        slot: st.slot,
        titanId: rt.config.id,
        position: { ...st.position },
        colorHex: rt.config.accentColorHex,
      },
      {
        type: 'roar',
        slot: st.slot,
        titanId: rt.config.id,
        position: { ...st.position },
        reason: 'rage',
      },
    );

    if (st.slot === 'player') {
      this.setBanner('MAX RAGE! ULTIMATE READY!', '#FFD447', 2.4);
    } else {
      this.setBanner(`${rt.config.displayName} RAGE OVERDRIVE!`, '#FF4D2E', 2.2);
    }
  }

  private startRageUltimate(rt: FighterRuntime, opp: FighterRuntime, events: CombatEvent[]): void {
    const st = rt.state;
    const ult = rt.config.rageUltimate;

    st.rage = 0;
    st.rageActiveTimer = 0;
    st.action = 'rage_ultimate';
    st.activeMoveId = 'rage_ultimate';
    st.currentAnimation = 'RageUltimate';
    st.moveElapsedMs = 0;
    st.velocity.x = 0;
    st.velocity.y = 0;
    st.velocity.z = 0;

    // Aureus-07 gets full 3.2s Quad-Module Separation Spectacle!
    rt.ultDurationSec = rt.config.id === 'aureus_07' ? 3.2 : Math.max(2.1, ult.durationSec);
    rt.ultElapsedSec = 0;
    rt.ultHitsApplied = 0;
    rt.ultAnchorPos = { ...opp.state.position };
    rt.ultQuadOrigins = [];
    st.invulnerableTimer = rt.ultDurationSec + 0.25;

    this.faceOpponentSmooth(rt, opp, 10.0);

    if (rt.config.id === 'aureus_07') {
      st.modularSplitPhase = 0.02;
      events.push({
        type: 'kj_split_start',
        slot: st.slot,
        position: { ...st.position },
        targetPosition: { ...opp.state.position },
        reason: 'ultimate',
        colorHex: ult.colorHex,
      });
    }

    events.push({
      type: 'ultimate_trigger',
      slot: st.slot,
      titanId: rt.config.id,
      ultimateId: ult.id,
      style: ult.style,
      name: ult.name,
      position: { ...st.position },
      targetPosition: { ...opp.state.position },
      radius: ult.radiusUnits,
      colorHex: ult.colorHex,
      phase: 'start',
    });

    this.setBanner(`${rt.config.displayName}: ${ult.name.toUpperCase()}!`, ult.colorHex, 2.5);
  }

  private stepRageUltimate(
    rt: FighterRuntime,
    opp: FighterRuntime,
    dt: number,
    events: CombatEvent[],
  ): void {
    const st = rt.state;
    const ult = rt.config.rageUltimate;
    rt.ultElapsedSec += dt;
    st.moveElapsedMs = rt.ultElapsedSec * 1000;
    const t = rt.ultElapsedSec;
    const dur = rt.ultDurationSec;

    switch (ult.style) {
      case 'quad_module_split': {
        // Aureus-07: 3.2s 4-Module Separation Orbit + Convergent Plasma Barrage + Orbital Meteor Slam!
        const targetPos = opp.state.position;
        if (t < 0.55) {
          st.modularSplitPhase = Math.min(1, t / 0.55);
        } else if (t < 2.5) {
          st.modularSplitPhase = 1;
          const orbitAngle = (t - 0.55) * 3.4;
          const orbitRadius = 7.2;
          const orbitHeight = 6.4;
          rt.ultQuadOrigins = [0, 1, 2, 3].map((idx) => {
            const a = orbitAngle + (idx * Math.PI) / 2;
            return {
              x: targetPos.x + Math.cos(a) * orbitRadius,
              y: orbitHeight + Math.sin(orbitAngle * 2 + idx) * 0.6,
              z: targetPos.z + Math.sin(a) * orbitRadius,
            };
          });
          rt.beamActiveOrigin = rt.ultQuadOrigins[0];
          rt.beamActiveTarget = {
            x: targetPos.x,
            y: targetPos.y + opp.config.heightUnits * 0.5,
            z: targetPos.z,
          };

          const waveTimes = [0.75, 1.2, 1.65, 2.1];
          while (rt.ultHitsApplied < waveTimes.length && t >= waveTimes[rt.ultHitsApplied]) {
            rt.ultHitsApplied++;
            this.applyUltimateHit(rt, opp, 35, 14.0, false, false, 45, events);
            events.push({
              type: 'beam_tick',
              slot: st.slot,
              titanId: rt.config.id,
              style: rt.config.beam.style,
              colorHex: ult.colorHex,
              origin: rt.ultQuadOrigins[rt.ultHitsApplied % 4],
              target: { ...rt.beamActiveTarget },
              hitTarget: true,
            });
          }
        } else {
          // Recombine above target and execute Orbital Meteor Slam!
          const recombT = Math.min(1, (t - 2.5) / 0.45);
          st.modularSplitPhase = Math.max(0, 1 - recombT);
          rt.ultQuadOrigins = [];
          const slamTargetX = targetPos.x + Math.sin(st.facingYaw) * -2.2;
          const slamTargetZ = targetPos.z + Math.cos(st.facingYaw) * -2.2;
          st.position.x += (slamTargetX - st.position.x) * Math.min(1, dt * 8);
          st.position.z += (slamTargetZ - st.position.z) * Math.min(1, dt * 8);
          st.position.y = Math.max(0, (1 - recombT) * 5.2);
          st.grounded = st.position.y <= 0.05;

          if (rt.ultHitsApplied < 5 && t >= 2.95) {
            rt.ultHitsApplied = 5;
            st.position.y = 0;
            st.grounded = true;
            st.modularSplitPhase = 0;
            this.applyUltimateHit(rt, opp, 130, ult.radiusUnits, true, true, 180, events);
            events.push({
              type: 'kj_split_end',
              slot: st.slot,
              position: { ...st.position },
              targetPosition: { ...opp.state.position },
              slamDamage: 130,
              colorHex: ult.colorHex,
            });
          }
        }
        break;
      }

      case 'nuclear_pulse': {
        // Atomic Rex: Spiral Thermonuclear Pulse + Mega Atomic Ray!
        if (rt.ultHitsApplied === 0 && t >= 0.65) {
          rt.ultHitsApplied = 1;
          this.applyUltimateHit(rt, opp, 140, ult.radiusUnits, false, true, 120, events);
        } else if (rt.ultHitsApplied === 1 && t >= 1.35) {
          rt.ultHitsApplied = 2;
          this.faceOpponentSmooth(rt, opp, 10);
          this.applyUltimateHit(rt, opp, 100, ult.radiusUnits + 4.0, true, true, 170, events);
        }
        break;
      }

      case 'spike_ricochet': {
        // Carapax: 3 High-speed homing ricochet slams!
        const slamTimes = [0.45, 1.05, 1.65];
        this.moveTowardsPoint(st, opp.state.position, 22.0, dt);
        while (rt.ultHitsApplied < slamTimes.length && t >= slamTimes[rt.ultHitsApplied]) {
          rt.ultHitsApplied++;
          const isFinal = rt.ultHitsApplied === slamTimes.length;
          this.applyUltimateHit(rt, opp, isFinal ? 85 : 75, ult.radiusUnits, isFinal, true, isFinal ? 165 : 75, events);
        }
        break;
      }

      case 'firestorm_dive': {
        // Pyroclast: Rockets skyward in flames then spirals down into Magma Cyclone!
        if (t < 0.9) {
          st.grounded = false;
          st.position.y = Math.min(9.5, (t / 0.9) * 9.5);
        } else if (t < 1.45) {
          const diveT = (t - 0.9) / 0.55;
          this.moveTowardsPoint(st, opp.state.position, 28.0, dt);
          st.position.y = Math.max(0, 9.5 * (1 - diveT));
        } else {
          st.position.y = 0;
          st.grounded = true;
          if (rt.ultHitsApplied === 0) {
            rt.ultHitsApplied = 1;
            this.applyUltimateHit(rt, opp, ult.damage, ult.radiusUnits, true, true, 170, events);
          }
        }
        break;
      }

      case 'cryo_barrage': {
        // Aegis-Mech Mk.II: Homing Rocket Storm + Absolute Cryo-Plasma Chest Beam (Freezes!)
        const waveTimes = [0.5, 0.78, 1.06, 1.34];
        this.faceOpponentSmooth(rt, opp, dt * 8);
        while (rt.ultHitsApplied < waveTimes.length && t >= waveTimes[rt.ultHitsApplied]) {
          rt.ultHitsApplied++;
          this.applyUltimateHit(rt, opp, 30, ult.radiusUnits + 4.5, false, false, 35, events);
        }
        if (rt.ultHitsApplied === 4 && t >= 1.7) {
          rt.ultHitsApplied = 5;
          this.applyUltimateHit(rt, opp, 135, ult.radiusUnits + 6.0, true, true, 175, events);
          if (opp.state.hp > 0) {
            opp.state.chillMeter = 100;
            opp.state.frozenTimer = 2.5;
            opp.state.action = 'frozen';
            opp.state.rageActiveTimer = 0;
          }
        }
        break;
      }

      case 'buzzsaw_cyclone': {
        // Scytheclaw: 4 Criss-crossing plasma slash dashes!
        const slashTimes = [0.45, 0.85, 1.25, 1.65];
        this.moveTowardsPoint(st, opp.state.position, 26.0, dt);
        while (rt.ultHitsApplied < slashTimes.length && t >= slashTimes[rt.ultHitsApplied]) {
          rt.ultHitsApplied++;
          const isFinal = rt.ultHitsApplied === slashTimes.length;
          this.applyUltimateHit(rt, opp, isFinal ? 70 : 60, ult.radiusUnits, isFinal, true, isFinal ? 170 : 60, events);
        }
        break;
      }

      case 'horn_cleaver': {
        // Abyssor: Leaps forward and cleaves downward with 45m Energy Greatsword!
        if (t > 0.45 && t < 1.15) {
          this.moveTowardsPoint(st, opp.state.position, 18.0, dt);
          st.position.y = Math.sin(((t - 0.45) / 0.7) * Math.PI) * 3.8;
          st.grounded = false;
        } else if (t >= 1.15) {
          st.position.y = 0;
          st.grounded = true;
          if (rt.ultHitsApplied === 0) {
            rt.ultHitsApplied = 1;
            this.applyUltimateHit(rt, opp, ult.damage, ult.radiusUnits, true, true, 180, events);
            opp.state.energy = Math.max(0, opp.state.energy - 40);
          }
        }
        break;
      }

      case 'gravity_tempest': {
        // Tridrako Prime: Ascends into roaring golden storm + 4 Lightning Pillars + Converging Blast!
        if (t < 2.15) {
          st.grounded = false;
          st.position.y = Math.min(6.2, st.position.y + 8.0 * dt);
        } else {
          st.position.y = Math.max(0, st.position.y - 14.0 * dt);
          st.grounded = st.position.y <= 0.05;
        }
        const boltTimes = [0.6, 0.95, 1.3, 1.65];
        while (rt.ultHitsApplied < boltTimes.length && t >= boltTimes[rt.ultHitsApplied]) {
          rt.ultHitsApplied++;
          this.applyUltimateHit(rt, opp, 35, ult.radiusUnits + 4.0, false, false, 40, events);
        }
        if (rt.ultHitsApplied === 4 && t >= 2.05) {
          rt.ultHitsApplied = 5;
          this.applyUltimateHit(rt, opp, 140, ult.radiusUnits + 4.0, true, true, 180, events);
        }
        break;
      }
    }

    if (t >= dur) {
      st.position.y = Math.max(0, st.position.y);
      if (st.position.y <= 0.1) {
        st.position.y = 0;
        st.grounded = true;
      }
      st.modularSplitPhase = 0;
      rt.ultQuadOrigins = [];
      st.activeMoveId = null;
      this.setIdleOrAir(rt);

      events.push({
        type: 'ultimate_trigger',
        slot: st.slot,
        titanId: rt.config.id,
        ultimateId: ult.id,
        style: ult.style,
        name: ult.name,
        position: { ...st.position },
        targetPosition: { ...opp.state.position },
        radius: ult.radiusUnits,
        colorHex: ult.colorHex,
        phase: 'end',
      });
    }
  }

  private applyUltimateHit(
    rt: FighterRuntime,
    opp: FighterRuntime,
    damage: number,
    radius: number,
    knockdown: boolean,
    destroyEnv: boolean,
    hitstopMs: number,
    events: CombatEvent[],
  ): void {
    const ult = rt.config.rageUltimate;
    const impactCenter = {
      x: opp.state.position.x,
      y: opp.state.position.y + opp.config.heightUnits * 0.45,
      z: opp.state.position.z,
    };

    events.push({
      type: 'ultimate_trigger',
      slot: rt.state.slot,
      titanId: rt.config.id,
      ultimateId: ult.id,
      style: ult.style,
      name: ult.name,
      position: { ...rt.state.position },
      targetPosition: impactCenter,
      radius,
      colorHex: ult.colorHex,
      phase: 'impact',
    });

    if (destroyEnv) {
      const bRes = this.destruction.damageBuildingsInRadius(
        rt.state.position,
        radius,
        damage * 1.4,
        rt.state.slot,
        events,
      );
      if (bRes.collapsedCount > 0) this.onBuildingDestroyedByFighter(rt, bRes.collapsedCount, bRes.score);
      const bRes2 = this.destruction.damageBuildingsInRadius(
        opp.state.position,
        radius * 0.75,
        damage * 1.2,
        rt.state.slot,
        events,
      );
      if (bRes2.collapsedCount > 0) this.onBuildingDestroyedByFighter(rt, bRes2.collapsedCount, bRes2.score);

      const mRes = this.military.damageUnitsInRadius(rt.state.position, radius + 3.0, 200, rt.state.slot, events);
      if (mRes.destroyedCount > 0) this.onMilitaryDestroyedByFighter(rt, mRes.score, mRes.xylarDronesDestroyed);
    }

    const dist = Math.hypot(opp.state.position.x - rt.state.position.x, opp.state.position.z - rt.state.position.z);
    if (opp.state.hp > 0 && dist <= radius + opp.config.colliderRadiusUnits + 4.0) {
      this.applyDamage(
        rt,
        opp,
        {
          moveId: 'rage_ultimate',
          damage,
          guardDamage: 100,
          damageType: ult.damageType,
          element: ult.element,
          knockback: knockdown ? 23.0 : 4.0,
          launchY: knockdown ? 8.5 : 1.0,
          causesKnockdown: knockdown,
          breaksGuard: true,
          hitstopMs,
          position: impactCenter,
          ignoreInvuln: false,
        },
        events,
      );
    }
  }

  private applyDamage(
    attacker: FighterRuntime,
    defender: FighterRuntime,
    opts: {
      moveId: MoveId | 'building_throw' | 'building_crash' | 'hazard' | 'aurelia' | 'military';
      damage: number;
      guardDamage: number;
      damageType: DamageType;
      element: ElementTag;
      knockback: number;
      launchY: number;
      causesKnockdown: boolean;
      breaksGuard: boolean;
      hitstopMs: number;
      position: Vec3;
      overrideDir?: { x: number; z: number };
      noHitstun?: boolean;
      ignoreInvuln?: boolean;
      isMilitaryHarass?: boolean;
    },
    events: CombatEvent[],
  ): boolean {
    const dst = defender.state;
    const ast = attacker.state;
    if (dst.hp <= 0) return false;
    if (!opts.ignoreInvuln && dst.invulnerableTimer > 0) return false;

    // 1. Check Perfect Parry!
    if (
      !opts.isMilitaryHarass &&
      !opts.breaksGuard &&
      dst.action === 'block' &&
      dst.parryWindowTimer > 0
    ) {
      dst.parryWindowTimer = 0;
      dst.action = 'parry';
      dst.energy = Math.min(dst.maxEnergy, dst.energy + 15);
      this.addRage(defender, 10, events);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.1);

      if (dst.slot === 'player') {
        this.perfectParries++;
        this.score += 300;
        this.setBanner('PERFECT PARRY!', '#38E4FF', 1.4);
      }

      // Stagger melee attacker!
      if (opts.moveId !== 'beam_tap' && opts.moveId !== 'beam_hold' && opts.moveId !== 'building_throw') {
        ast.action = 'hitstun';
        ast.activeMoveId = null;
        ast.hitstunTimer = 0.65;
        ast.currentAnimation = 'HitReact';
      }

      events.push({
        type: 'parry',
        defender: dst.slot,
        attacker: ast.slot,
        position: { ...opts.position },
      });
      return false;
    }

    // 2. Resistance & Rage Overdrive Damage Math
    let resMult = defender.config.resistances[opts.damageType] ?? 1.0;
    if (opts.element !== 'none') {
      const elemKey = opts.element as keyof typeof defender.config.resistances;
      const elemMult = defender.config.resistances[elemKey];
      if (typeof elemMult === 'number') {
        resMult *= elemMult;
      }
    }

    let rawDmg = opts.damage;
    if (!opts.isMilitaryHarass && ast.rageActiveTimer > 0) {
      // Rage Overdrive: ignores enemy resistances (floor 1.0x) + 25% damage bonus!
      resMult = Math.max(1.0, resMult);
      rawDmg *= 1.25;
    }

    // Difficulty damage scaling for CPU attacks
    if (ast.slot === 'cpu' && !opts.isMilitaryHarass) {
      rawDmg *= this.difficulty === 'easy' ? 0.75 : this.difficulty === 'hard' ? 1.2 : 1.0;
    }

    let finalDamage = Math.max(1, Math.round(rawDmg * resMult));

    // 3. Check Standard Block / Aureus-07 Fortress Guard
    if (dst.action === 'block' && !opts.breaksGuard) {
      const isFortress = typeof defender.config.fortressGuardMitigation === 'number';
      const mitigation = defender.config.fortressGuardMitigation ?? 0.75;
      const chipDamage = Math.max(1, Math.round(finalDamage * (1 - mitigation)));

      dst.hp = Math.max(0, dst.hp - chipDamage);
      dst.guardStamina = Math.max(0, dst.guardStamina - opts.guardDamage);
      defender.guardRegenDelay = 1.4;
      dst.hitFlashTimer = 0.1;
      dst.hitFlashType = opts.damageType;

      // Aureus-07 Fortress Armor recoil on melee attackers!
      if (isFortress && opts.moveId !== 'beam_tap' && opts.moveId !== 'beam_hold' && !opts.isMilitaryHarass) {
        const pushBackX = ast.position.x - dst.position.x;
        const pushBackZ = ast.position.z - dst.position.z;
        const d = Math.max(0.1, Math.hypot(pushBackX, pushBackZ));
        ast.velocity.x += (pushBackX / d) * 6.5;
        ast.velocity.z += (pushBackZ / d) * 6.5;
      }

      events.push({
        type: 'block',
        defender: dst.slot,
        attacker: ast.slot,
        damage: chipDamage,
        position: { ...opts.position },
        fortressGuard: isFortress,
      });

      // Guard Break if stamina depleted!
      if (dst.guardStamina <= 0) {
        dst.action = 'guard_break';
        dst.hitstunTimer = 1.3;
        dst.currentAnimation = 'HitReact';
        dst.guardStamina = 100;
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.1);
        this.setBanner('GUARD BREAK!', '#FF4D2E', 1.6);
        events.push({
          type: 'hit',
          attacker: ast.slot,
          defender: dst.slot,
          moveId: opts.moveId,
          damage: chipDamage,
          damageType: opts.damageType,
          element: opts.element,
          position: { ...opts.position },
          heavy: true,
          comboCount: ast.comboCount,
          knockdown: false,
          guardBreak: true,
          resistanceMultiplier: resMult,
        });
      }
      return false;
    }

    // 4. Clean Hit Confirmed!
    const wasBlocking = dst.action === 'block';
    const prevHp = dst.hp;
    dst.hp = Math.max(0, dst.hp - finalDamage);
    dst.hitFlashTimer = 0.18;
    dst.hitFlashType = opts.damageType;
    defender.lastAttacker = ast.slot;

    // Telemetry & combo tracking
    if (!opts.isMilitaryHarass && ast.slot !== dst.slot) {
      if (ast.slot === 'player') {
        this.damageDealt += finalDamage;
        this.score += finalDamage * (this.mode === 'rampage' ? this.rampageComboMult : 1);
      } else {
        this.damageTaken += finalDamage;
      }
      ast.comboCount++;
      ast.comboTimer = 2.4;
      if (ast.slot === 'player' && ast.comboCount > this.maxCombo) {
        this.maxCombo = ast.comboCount;
      }
    }

    // Defender gains Rage proportional to HP lost (+6 Rage per 10% HP lost)
    const hpLostRatio = dst.maxHp > 0 ? (prevHp - dst.hp) / dst.maxHp : 0;
    this.addRage(defender, hpLostRatio * 60, events);

    // Hitstop freeze frames
    if (opts.hitstopMs > 0) {
      this.hitstopTimer = Math.max(this.hitstopTimer, opts.hitstopMs / 1000);
    }

    // Check Super Armor (Aureus-07 / Super-Heavies on heavy moves, or Rage Overdrive vs Light hits)
    const currentDefMove = dst.activeMoveId ? defender.moveMap.get(dst.activeMoveId) : undefined;
    const hasSuperArmor =
      dst.action === 'rage_ultimate' ||
      (dst.action === 'attack' && Boolean(currentDefMove?.superArmor)) ||
      (dst.action === 'beam_fire' && defender.config.hasSuperArmorOnHeavy) ||
      (dst.rageActiveTimer > 0 && !opts.causesKnockdown && opts.damage < 50);

    const isHeavyHit = opts.damage >= 55 || opts.causesKnockdown || opts.breaksGuard;
    let appliedKnockdown = false;

    if (!opts.noHitstun && (!hasSuperArmor || opts.causesKnockdown || opts.breaksGuard)) {
      // Interrupt active beam or carried building
      if (dst.action === 'beam_fire') {
        events.push({ type: 'beam_end', slot: dst.slot, titanId: defender.config.id });
      }
      if (dst.carryingBuildingId && isHeavyHit) {
        this.destruction.shatterCarried(dst.carryingBuildingId, dst.position, ast.slot, events);
        dst.carryingBuildingId = null;
      }
      if (dst.grabTargetSlot !== null) {
        dst.grabTargetSlot = null;
        if (ast.action === 'grabbed') this.setIdleOrAir(attacker);
      }

      // Compute knockback impulse vector
      let kbDirX = opts.overrideDir?.x ?? dst.position.x - ast.position.x;
      let kbDirZ = opts.overrideDir?.z ?? dst.position.z - ast.position.z;
      const kbLen = Math.hypot(kbDirX, kbDirZ);
      if (kbLen > 1e-4) {
        kbDirX /= kbLen;
        kbDirZ /= kbLen;
      } else {
        kbDirX = Math.sin(ast.facingYaw);
        kbDirZ = Math.cos(ast.facingYaw);
      }

      // Slightly dampen knockback on Colossal / Super-Heavy Titans
      const massScale = defender.config.weightRank >= 5 ? 0.8 : defender.config.weightRank >= 4 ? 0.88 : 1.0;
      if (opts.knockback > 0) {
        dst.velocity.x = kbDirX * opts.knockback * massScale;
        dst.velocity.z = kbDirZ * opts.knockback * massScale;
        defender.knockbackActive = opts.knockback >= 9.0 || opts.causesKnockdown;
      }
      if (opts.launchY > 0) {
        dst.velocity.y = opts.launchY * massScale;
        dst.grounded = false;
        dst.flying = false;
      }

      if (opts.causesKnockdown) {
        dst.action = 'knockdown';
        dst.activeMoveId = null;
        dst.currentAnimation = 'Knockdown';
        defender.wakeupTimer = 1.35;
        appliedKnockdown = true;
      } else {
        dst.action = 'hitstun';
        dst.activeMoveId = null;
        dst.currentAnimation = 'HitReact';
        dst.hitstunTimer = Math.max(dst.hitstunTimer, isHeavyHit ? 0.42 : 0.24);
      }
    }

    events.push({
      type: 'hit',
      attacker: ast.slot,
      defender: dst.slot,
      moveId: opts.moveId,
      damage: finalDamage,
      damageType: opts.damageType,
      element: opts.element,
      position: { ...opts.position },
      heavy: isHeavyHit,
      comboCount: ast.comboCount,
      knockdown: appliedKnockdown,
      guardBreak: opts.breaksGuard && wasBlocking,
      resistanceMultiplier: resMult,
    });

    return true;
  }

  private applyChill(rt: FighterRuntime, amount: number): void {
    const st = rt.state;
    if (st.frozenTimer > 0 || st.action === 'rage_ultimate') return;
    st.chillMeter = Math.min(100, st.chillMeter + amount);
    if (st.chillMeter >= 100) {
      st.frozenTimer = 1.5;
      st.action = 'frozen';
      st.activeMoveId = null;
      st.currentAnimation = 'HitReact';
      st.rageActiveTimer = 0; // Classic DAMM freeze cancels active Rage!
      if (st.slot === 'player') {
        this.setBanner('FLASH FROZEN! MASH ATTACK TO BREAK OUT!', '#52D8FF', 1.8);
      }
    }
  }

  private integrateFighterPhysics(
    rt: FighterRuntime,
    opp: FighterRuntime,
    dt: number,
    events: CombatEvent[],
  ): void {
    const st = rt.state;
    const stage = this.stage!;
    if (st.action === 'grabbed') return;

    // Gravity (unless flying or in scripted ultimate air phase)
    if (!st.grounded && !st.flying && st.action !== 'rage_ultimate') {
      st.velocity.y -= GRAVITY * dt;
    }

    st.position.x += st.velocity.x * dt;
    st.position.y += st.velocity.y * dt;
    st.position.z += st.velocity.z * dt;

    // Ground landing
    if (st.position.y <= 0) {
      const wasAirborne = !st.grounded;
      st.position.y = 0;
      st.velocity.y = 0;
      st.grounded = true;
      st.flying = false;
      if (wasAirborne) {
        events.push({
          type: 'footstep',
          slot: st.slot,
          titanId: rt.config.id,
          position: { ...st.position },
          weightRank: rt.config.weightRank,
          heavy: true,
        });
      }
    }

    // Building collision & Structural Crash Bonus!
    if (st.action !== 'rage_ultimate') {
      const bCol = this.destruction.checkFighterBuildingCollision(
        st.position,
        rt.config.colliderRadiusUnits,
        st.velocity,
        rt.knockbackActive,
        rt.lastAttacker,
        events,
      );

      if (bCol.crashed && bCol.bonusDamage > 0 && bCol.crashPos) {
        const attackerRt = rt.lastAttacker === 'player' ? this.playerRt! : this.cpuRt!;
        this.applyDamage(
          attackerRt,
          rt,
          {
            moveId: 'building_crash',
            damage: bCol.bonusDamage,
            guardDamage: 0,
            damageType: bCol.explosive ? 'energy' : 'blunt',
            element: bCol.explosive ? 'explosive' : 'none',
            knockback: 4.0,
            launchY: 2.0,
            causesKnockdown: true,
            breaksGuard: true,
            hitstopMs: 100,
            position: bCol.crashPos,
          },
          events,
        );
        this.onBuildingDestroyedByFighter(attackerRt, 1, 200);
        if (attackerRt.state.slot === 'player') {
          this.setBanner(`STRUCTURAL CRASH! +${bCol.bonusDamage} BONUS!`, '#FF8B3D', 1.6);
        }
      } else {
        st.position.x += bCol.pushOutX;
        st.position.z += bCol.pushOutZ;
      }
    }

    // Arena circular boundary clamp
    const maxR = stage.arenaRadiusUnits - rt.config.colliderRadiusUnits;
    const rad = Math.hypot(st.position.x, st.position.z);
    if (rad > maxR) {
      st.position.x = (st.position.x / rad) * maxR;
      st.position.z = (st.position.z / rad) * maxR;
      // Reflect slight bounce on arena containment barrier if knocked back
      if (rt.knockbackActive) {
        st.velocity.x *= -0.35;
        st.velocity.z *= -0.35;
      }
    }

    // Keep unused opp clean if needed for future bounce logic
    void opp;
  }

  private resolveFighterSeparation(a: FighterRuntime, b: FighterRuntime): void {
    const dx = b.state.position.x - a.state.position.x;
    const dz = b.state.position.z - a.state.position.z;
    const dy = Math.abs(b.state.position.y - a.state.position.y);
    if (dy > 4.2) return;

    const minDist = a.config.colliderRadiusUnits + b.config.colliderRadiusUnits;
    const dist = Math.hypot(dx, dz);
    if (dist < minDist) {
      const nx = dist > 1e-4 ? dx / dist : 1;
      const nz = dist > 1e-4 ? dz / dist : 0;
      const push = (minDist - dist) * 0.5;
      a.state.position.x -= nx * push;
      a.state.position.z -= nz * push;
      b.state.position.x += nx * push;
      b.state.position.z += nz * push;
    }
  }

  private stepProjectiles(dt: number, events: CombatEvent[]): void {
    const pRt = this.playerRt!;
    const cRt = this.cpuRt!;
    const arenaRadius = this.stage!.arenaRadiusUnits;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.alive) {
        this.projectiles.splice(i, 1);
        continue;
      }

      p.lifetimeSec -= dt;
      p.position.x += p.velocity.x * dt;
      p.position.y += p.velocity.y * dt;
      p.position.z += p.velocity.z * dt;

      const ownerRt = p.owner === 'player' ? pRt : cRt;
      const targetRt = p.owner === 'player' ? cRt : pRt;

      // Hit opponent Titan
      if (targetRt.state.hp > 0) {
        const dXZ = Math.hypot(p.position.x - targetRt.state.position.x, p.position.z - targetRt.state.position.z);
        const withinY =
          p.position.y >= targetRt.state.position.y - 0.5 &&
          p.position.y <= targetRt.state.position.y + targetRt.config.heightUnits + 1.0;

        if (dXZ <= p.radius + targetRt.config.colliderRadiusUnits && withinY) {
          p.alive = false;
          const landed = this.applyDamage(
            ownerRt,
            targetRt,
            {
              moveId: 'beam_tap',
              damage: p.damage,
              guardDamage: p.guardDamage,
              damageType: p.damageType,
              element: p.element,
              knockback: p.knockback,
              launchY: p.launchY,
              causesKnockdown: false,
              breaksGuard: p.breaksGuard,
              hitstopMs: 42,
              position: { ...p.position },
            },
            events,
          );
          if (landed && p.energyDrain > 0) {
            targetRt.state.energy = Math.max(0, targetRt.state.energy - p.energyDrain);
          }
          if (landed) {
            this.addRage(ownerRt, 4, events);
          }
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      // Hit military units along path
      const mRes = this.military.damageUnitsInRadius(p.position, p.radius + 1.2, p.damage, p.owner, events);
      if (mRes.destroyedCount > 0) {
        this.onMilitaryDestroyedByFighter(ownerRt, mRes.score, mRes.xylarDronesDestroyed);
      }

      // Hit buildings along path
      const bRes = this.destruction.damageBuildingsInRadius(p.position, p.radius + 0.8, p.damage * 0.9, p.owner, events);
      if (bRes.collapsedCount > 0) {
        this.onBuildingDestroyedByFighter(ownerRt, bRes.collapsedCount, bRes.score);
        if (p.radius < 2.0) {
          p.alive = false;
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      // Expire if out of bounds or ground impact
      if (p.lifetimeSec <= 0 || p.position.y <= 0.1 || Math.hypot(p.position.x, p.position.z) > arenaRadius + 2) {
        p.alive = false;
        this.projectiles.splice(i, 1);
      }
    }
  }

  private applyPickupEffect(rt: FighterRuntime, item: PickupItem, events: CombatEvent[]): void {
    const st = rt.state;
    switch (item.type) {
      case 'health_cell': {
        const heal = Math.round(st.maxHp * 0.25);
        st.hp = Math.min(st.maxHp, st.hp + heal);
        if (st.slot === 'player') this.setBanner(`HEALTH CELL +${heal} HP!`, '#2CE59B', 1.7);
        break;
      }
      case 'energy_surge': {
        st.energy = st.maxEnergy;
        st.energyOverheatTimer = 0;
        rt.energySurgeTimer = 10.0;
        if (st.slot === 'player') this.setBanner('ENERGY SURGE — 2X REGEN!', '#FFD447', 1.7);
        break;
      }
      case 'rage_core': {
        this.addRage(rt, 55, events);
        if (st.slot === 'player' && st.rage < 100) this.setBanner('RAGE CORE +55% RAGE!', '#FF4D2E', 1.7);
        break;
      }
      case 'aurelia_summon': {
        this.aurelia = {
          owner: st.slot,
          position: { x: st.position.x, y: 7.5, z: st.position.z },
          remainingSec: 10.0,
          boltsRemaining: 6,
          nextBoltCooldown: 0.9,
        };
        if (st.slot === 'player') this.setBanner('AURELIA SKY-GUARDIAN SUMMONED!', '#D040FF', 2.2);
        break;
      }
      case 'archive_core': {
        if (st.slot === 'player') {
          this.archiveCoreCollected = true;
          this.score += 500;
          this.setBanner('HIDDEN ARCHIVE CORE RECOVERED!', '#FFD447', 2.6);
        }
        break;
      }
    }
  }

  private stepStageHazards(dt: number, events: CombatEvent[]): void {
    const hazard = this.stage!.hazard;
    if (hazard.type === 'none' || hazard.type === 'shallow_moat' || hazard.positions.length === 0) return;

    // Stage 7 orbital strikes only start once boss triggers Phase 2 (or after 35s in Versus)
    if (hazard.type === 'orbital_strike' && this.isCampaignBoss && !this.bossPhase2Triggered) {
      return;
    }

    if (this.activeHazard.telegraphing) {
      this.activeHazard.remainingSec -= dt;
      if (this.activeHazard.remainingSec <= 0) {
        // Detonate stage hazard!
        this.activeHazard.telegraphing = false;
        this.activeHazard.active = true;
        this.activeHazard.remainingSec = 0.7;

        const center = this.activeHazard.position;
        for (const rt of [this.playerRt!, this.cpuRt!]) {
          if (rt.state.hp <= 0) continue;
          const dist = Math.hypot(rt.state.position.x - center.x, rt.state.position.z - center.z);
          if (dist <= hazard.radiusUnits + rt.config.colliderRadiusUnits) {
            const other = rt.state.slot === 'player' ? this.cpuRt! : this.playerRt!;
            this.applyDamage(
              other,
              rt,
              {
                moveId: 'hazard',
                damage: hazard.damage,
                guardDamage: 40,
                damageType: 'energy',
                element: hazard.element,
                knockback: 12.0,
                launchY: 5.5,
                causesKnockdown: true,
                breaksGuard: false,
                hitstopMs: 65,
                position: { x: center.x, y: 1.5, z: center.z },
              },
              events,
            );
          }
        }

        this.destruction.damageBuildingsInRadius(center, hazard.radiusUnits, hazard.damage, null, events);
        this.military.damageUnitsInRadius(center, hazard.radiusUnits, 100, null, events);
      }
      return;
    }

    if (this.activeHazard.active) {
      this.activeHazard.remainingSec -= dt;
      if (this.activeHazard.remainingSec <= 0) {
        this.activeHazard.active = false;
      }
      return;
    }

    this.hazardCooldown -= dt;
    if (this.hazardCooldown <= 0) {
      const interval = this.bossPhase2Triggered ? Math.max(9, hazard.intervalSec * 0.65) : hazard.intervalSec;
      this.hazardCooldown = interval;
      const pos = hazard.positions[this.hazardIndex % hazard.positions.length];
      this.hazardIndex++;

      this.activeHazard = {
        active: false,
        telegraphing: true,
        position: { x: pos.x, y: 0, z: pos.z },
        radius: hazard.radiusUnits,
        remainingSec: Math.max(1.2, hazard.telegraphSec),
        element: hazard.element,
      };

      const label =
        hazard.type === 'magma_vent'
          ? 'WARNING: MAGMA VENT ERUPTING!'
          : hazard.type === 'lightning_storm'
            ? 'WARNING: LIGHTNING STRIKE INCOMING!'
            : 'WARNING: ORBITAL STRIKE LOCKED!';
      this.setBanner(label, '#FF5B2E', 1.8);
    }
  }

  private stepAureliaAlly(dt: number, events: CombatEvent[]): void {
    if (!this.aurelia) return;
    const a = this.aurelia;
    a.remainingSec -= dt;
    if (a.remainingSec <= 0 || a.boltsRemaining <= 0) {
      this.aurelia = null;
      return;
    }

    const ownerRt = a.owner === 'player' ? this.playerRt! : this.cpuRt!;
    const targetRt = a.owner === 'player' ? this.cpuRt! : this.playerRt!;

    // Circle gracefully above opponent
    const orbitAngle = this.matchElapsedSec * 1.9;
    a.position.x = targetRt.state.position.x + Math.cos(orbitAngle) * 8.5;
    a.position.y = 7.8 + Math.sin(orbitAngle * 2.0) * 0.6;
    a.position.z = targetRt.state.position.z + Math.sin(orbitAngle) * 8.5;

    a.nextBoltCooldown -= dt;
    if (a.nextBoltCooldown <= 0 && targetRt.state.hp > 0) {
      a.nextBoltCooldown = 1.45;
      a.boltsRemaining--;

      this.applyDamage(
        ownerRt,
        targetRt,
        {
          moveId: 'aurelia',
          damage: 25,
          guardDamage: 12,
          damageType: 'energy',
          element: 'electric',
          knockback: 4.5,
          launchY: 0,
          causesKnockdown: false,
          breaksGuard: false,
          hitstopMs: 25,
          position: {
            x: targetRt.state.position.x,
            y: targetRt.state.position.y + targetRt.config.heightUnits * 0.55,
            z: targetRt.state.position.z,
          },
        },
        events,
      );
      events.push({
        type: 'beam_tick',
        slot: a.owner,
        titanId: ownerRt.config.id,
        style: 'solar_rings',
        colorHex: '#D040FF',
        origin: { ...a.position },
        target: {
          x: targetRt.state.position.x,
          y: targetRt.state.position.y + targetRt.config.heightUnits * 0.5,
          z: targetRt.state.position.z,
        },
        hitTarget: true,
      });
    }
  }

  private checkMatchEnd(events: CombatEvent[]): void {
    const pRt = this.playerRt!;
    const cRt = this.cpuRt!;

    // Destruction Rampage Mode special rules:
    // - Player KO -> Defeat
    // - Rival KO -> Huge +2500 Bonus + Rival respawns after 4s while clock keeps running!
    // - Timer reaches 0 -> Victory Scorecard!
    if (this.mode === 'rampage') {
      if (pRt.state.hp <= 0) {
        this.triggerKo('cpu', 'player', events);
        return;
      }
      if (cRt.state.hp <= 0 && this.rampageRespawnTimer <= 0) {
        this.rampageRespawnTimer = 4.5;
        this.score += 2500;
        cRt.state.action = 'defeat';
        cRt.state.currentAnimation = 'Defeat';
        this.setBanner('RIVAL KO! +2,500 RAMPAGE BONUS!', '#FFD447', 2.6);
        events.push({
          type: 'ko',
          winner: 'player',
          loser: 'cpu',
          loserTitanId: cRt.config.id,
          position: { ...cRt.state.position },
        });
      }
      if (this.matchDurationSec > 0 && this.matchTimeRemainingSec <= 0) {
        this.phase = 'ko_slowmo';
        this.koSlowmoTimer = 1.0;
        this.setBanner('TIME UP — RAMPAGE COMPLETE!', '#38E4FF', 2.2);
      }
      return;
    }

    // Standard Campaign / Versus KO or Time Over
    if (cRt.state.hp <= 0) {
      this.score += 1000;
      this.triggerKo('player', 'cpu', events);
      return;
    }
    if (pRt.state.hp <= 0) {
      this.triggerKo('cpu', 'player', events);
      return;
    }
    if (this.matchDurationSec > 0 && this.matchTimeRemainingSec <= 0) {
      const pRatio = pRt.state.hp / pRt.state.maxHp;
      const cRatio = cRt.state.hp / cRt.state.maxHp;
      const winner: FighterSlot = pRatio >= cRatio ? 'player' : 'cpu';
      const loser: FighterSlot = winner === 'player' ? 'cpu' : 'player';
      this.setBanner('TIME OVER!', '#FFD447', 2.0);
      this.triggerKo(winner, loser, events);
    }
  }

  private triggerKo(winner: FighterSlot, loser: FighterSlot, events: CombatEvent[]): void {
    const loserRt = loser === 'player' ? this.playerRt! : this.cpuRt!;
    this.phase = 'ko_slowmo';
    this.koSlowmoTimer = KO_SLOWMO_DURATION_SEC;
    this.hitstopTimer = 0.18;

    if (loserRt.state.action === 'beam_fire') {
      events.push({ type: 'beam_end', slot: loser, titanId: loserRt.config.id });
    }
    loserRt.state.action = 'knockdown';
    loserRt.state.currentAnimation = 'Knockdown';

    events.push({
      type: 'ko',
      winner,
      loser,
      loserTitanId: loserRt.config.id,
      position: { ...loserRt.state.position },
    });
  }

  private respawnRampageRival(cRt: FighterRuntime, pRt: FighterRuntime, events: CombatEvent[]): void {
    const stage = this.stage!;
    const angle = Math.random() * Math.PI * 2;
    const dist = stage.arenaRadiusUnits * 0.65;
    cRt.state.position.x = Math.cos(angle) * dist;
    cRt.state.position.y = 0;
    cRt.state.position.z = Math.sin(angle) * dist;
    cRt.state.hp = cRt.state.maxHp;
    cRt.state.energy = 100;
    cRt.state.rage = 30;
    cRt.state.action = 'idle';
    cRt.state.currentAnimation = 'Idle';
    cRt.state.invulnerableTimer = 1.2;
    this.faceOpponentSmooth(cRt, pRt, 10.0);

    events.push({
      type: 'roar',
      slot: 'cpu',
      titanId: cRt.config.id,
      position: { ...cRt.state.position },
      reason: 'intro',
    });
    this.setBanner(`${cRt.config.displayName} AMBUSH!`, '#FF4D2E', 2.0);
  }

  private onBuildingDestroyedByFighter(rt: FighterRuntime, count: number, baseScore: number): void {
    if (count <= 0) return;
    this.addRage(rt, count * 5, this.pendingEvents);
    if (rt.state.slot === 'player') {
      this.awardDestructionScore(baseScore);
    }
  }

  private onMilitaryDestroyedByFighter(rt: FighterRuntime, baseScore: number, xylarDrones: number): void {
    if (xylarDrones > 0) {
      rt.state.energy = Math.min(rt.state.maxEnergy, rt.state.energy + xylarDrones * 18);
      this.addRage(rt, xylarDrones * 10, this.pendingEvents);
    }
    if (rt.state.slot === 'player') {
      this.awardDestructionScore(baseScore);
    }
  }

  private awardDestructionScore(baseScore: number): void {
    if (this.mode === 'rampage') {
      this.rampageComboMult = Math.min(5, this.rampageComboMult + 0.5);
      this.rampageComboDecay = 4.5;
      this.score += Math.round(baseScore * this.rampageComboMult);
    } else {
      this.score += baseScore;
    }
  }

  private computeContextualActionHint(): ContextualActionHint {
    const pRt = this.playerRt;
    const cRt = this.cpuRt;
    if (!pRt || !cRt || this.phase !== 'fighting') return 'none';
    if (pRt.state.carryingBuildingId !== null) return 'throw_held';

    const oppDist = Math.hypot(
      cRt.state.position.x - pRt.state.position.x,
      cRt.state.position.z - pRt.state.position.z,
    );
    const enemyGrabbable =
      cRt.state.hp > 0 &&
      cRt.state.invulnerableTimer <= 0 &&
      cRt.state.action !== 'knockdown' &&
      cRt.state.action !== 'rage_ultimate' &&
      cRt.state.position.y < 2.2;
    const clinchRange = pRt.config.colliderRadiusUnits + cRt.config.colliderRadiusUnits + 2.1;

    const nearBldg = this.destruction.findNearestLiftable(pRt.state.position, 4.6, pRt.config.weightRank);
    const bldgDist = nearBldg ? Math.hypot(nearBldg.x - pRt.state.position.x, nearBldg.z - pRt.state.position.z) : Infinity;

    if (enemyGrabbable && oppDist <= clinchRange && oppDist <= bldgDist + 0.8) {
      return 'grab_enemy';
    }
    if (nearBldg) return 'lift_building';
    if (enemyGrabbable && oppDist <= clinchRange + 1.0) return 'grab_enemy';
    return 'none';
  }

  private computeGrabAnchorPos(rt: FighterRuntime): Vec3 {
    const st = rt.state;
    const forward = rt.config.colliderRadiusUnits + 1.05;
    return {
      x: st.position.x + Math.sin(st.facingYaw) * forward,
      y: st.position.y + rt.config.heightUnits * 0.68,
      z: st.position.z + Math.cos(st.facingYaw) * forward,
    };
  }

  private computeBeamOriginPos(rt: FighterRuntime): Vec3 {
    const st = rt.state;
    const forward = rt.config.colliderRadiusUnits * 0.85;
    return {
      x: st.position.x + Math.sin(st.facingYaw) * forward,
      y: st.position.y + rt.config.heightUnits * 0.78,
      z: st.position.z + Math.cos(st.facingYaw) * forward,
    };
  }

  private faceOpponentSmooth(rt: FighterRuntime, opp: FighterRuntime, maxStep: number): void {
    const dx = opp.state.position.x - rt.state.position.x;
    const dz = opp.state.position.z - rt.state.position.z;
    if (dx * dx + dz * dz < 1e-4) return;
    const desired = Math.atan2(dx, dz);
    rt.state.facingYaw = lerpAngle(rt.state.facingYaw, desired, maxStep);
  }

  private moveTowardsPoint(st: FighterState, target: Vec3, speed: number, dt: number): void {
    const dx = target.x - st.position.x;
    const dz = target.z - st.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 2.2) {
      const step = Math.min(dist - 2.0, speed * dt);
      st.position.x += (dx / dist) * step;
      st.position.z += (dz / dist) * step;
      st.facingYaw = Math.atan2(dx, dz);
    }
  }

  private isInShallowMoat(pos: Vec3): boolean {
    const hazard = this.stage?.hazard;
    if (!hazard || hazard.type !== 'shallow_moat') return false;
    for (const p of hazard.positions) {
      if (Math.hypot(pos.x - p.x, pos.z - p.z) <= hazard.radiusUnits) return true;
    }
    return false;
  }

  private setIdleOrAir(rt: FighterRuntime): void {
    const st = rt.state;
    st.activeMoveId = null;
    st.moveElapsedMs = 0;
    st.beamChargeProgress = 0;
    if (st.grounded) {
      st.action = 'idle';
      st.currentAnimation = 'Idle';
    } else {
      st.action = 'jump';
      st.currentAnimation = 'Jump';
    }
  }

  private bufferInputsDuringFreeze(rt: FighterRuntime, input: InputState): void {
    if (input.lightPressed) {
      rt.bufferedAction = 'light';
      rt.bufferTimer = 0.2;
    } else if (input.heavyPressed) {
      rt.bufferedAction = 'heavy';
      rt.bufferTimer = 0.2;
    } else if (input.grabPressed) {
      rt.bufferedAction = 'grab';
      rt.bufferTimer = 0.16;
    }
  }

  private updateHitFlashOnly(rt: FighterRuntime, dt: number): void {
    if (rt.state.hitFlashTimer > 0) {
      rt.state.hitFlashTimer = Math.max(0, rt.state.hitFlashTimer - dt);
    }
  }

  private buildDestructionColliders() {
    const pRt = this.playerRt!;
    const cRt = this.cpuRt!;
    return [
      {
        slot: 'player' as const,
        position: pRt.state.position,
        radius: pRt.config.colliderRadiusUnits,
        height: pRt.config.heightUnits,
        alive: pRt.state.hp > 0,
      },
      {
        slot: 'cpu' as const,
        position: cRt.state.position,
        radius: cRt.config.colliderRadiusUnits,
        height: cRt.config.heightUnits,
        alive: cRt.state.hp > 0,
      },
    ];
  }

  private setBanner(text: string, accentHex: string, remainingSec: number): void {
    this.bannerAlert = { text, accentHex, remainingSec };
  }
}

function cloneFighterState(src: FighterState): FighterState {
  return {
    ...src,
    position: { ...src.position },
    velocity: { ...src.velocity },
  };
}

export type { AnimationClipName };
