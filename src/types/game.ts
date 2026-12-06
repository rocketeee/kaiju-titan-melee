/**
 * KAIJU: TITAN MELEE — Canonical Shared Data & Runtime Contracts
 *
 * Engine Scale Contract:
 *   1.0 world unit = 10.0 lore meters (+Y up, +Z forward in glTF 2.0)
 *   Hero Titans: 4.8u - 7.0u tall | Arenas: 32u - 38u radius
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type TitanId =
  | 'atomic_rex'
  | 'aureus_07'
  | 'carapax'
  | 'pyroclast'
  | 'aegis_mech'
  | 'scytheclaw'
  | 'abyssor'
  | 'tridrako_prime';

export type StageId =
  | 'caldera_isle'
  | 'osaka_citadel'
  | 'tokyo_harbor'
  | 'emerald_bay'
  | 'golden_strait'
  | 'thames_night'
  | 'xylar_mothership';

export type DamageType = 'blunt' | 'edged' | 'energy';

export type ElementTag =
  | 'none'
  | 'nuclear'
  | 'thermal'
  | 'cryo'
  | 'electric'
  | 'explosive'
  | 'sonic';

export type WeightClass =
  | 'light'
  | 'medium'
  | 'heavy'
  | 'super_heavy'
  | 'colossal';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type GameMode = 'campaign' | 'versus' | 'rampage';

export type MatchRank = 'S' | 'A' | 'B' | 'C';

export type LightingVariant =
  | 'day'
  | 'sunset'
  | 'night'
  | 'rain'
  | 'fog'
  | 'volcanic'
  | 'space';

/** Canonical 21 NLA clip names exported by tools/blender/common_rig.py */
export type AnimationClipName =
  | 'Idle'
  | 'Walk'
  | 'Run'
  | 'AttackLight1'
  | 'AttackLight2'
  | 'AttackHeavy'
  | 'TailSwipe'
  | 'Jump'
  | 'AirKick'
  | 'GrabStart'
  | 'GrabHold'
  | 'Throw'
  | 'Block'
  | 'HitReact'
  | 'Knockdown'
  | 'BeamCharge'
  | 'BeamFire'
  | 'RageUltimate'
  | 'Roar'
  | 'Victory'
  | 'Defeat';

export type MoveId =
  | 'light1'
  | 'light2'
  | 'light3'
  | 'combo_launcher'
  | 'heavy_neutral'
  | 'heavy_forward'
  | 'heavy_back'
  | 'dash_attack'
  | 'air_attack'
  | 'grab_throw'
  | 'grab_slam'
  | 'wakeup_sweep'
  | 'beam_tap'
  | 'beam_hold'
  | 'rage_ultimate';

export interface MoveSpec {
  id: MoveId;
  name: string;
  nameZh: string;
  inputNotation: string;
  animation: AnimationClipName;
  damageType: DamageType;
  element: ElementTag;
  damage: number;
  guardDamage: number;
  energyCost: number;
  rageGain: number;
  /** Frame timing at 60 FPS simulation step */
  startupFrames: number;
  activeFrames: number;
  recoveryFrames: number;
  hitstopMs: number;
  /** Effective strike reach in engine units (1u = 10m) */
  rangeUnits: number;
  arcDegrees: number;
  knockback: number;
  launchY: number;
  lungeVelocity?: number;
  causesKnockdown?: boolean;
  superArmor?: boolean;
  breaksGuard?: boolean;
  isProjectile?: boolean;
  isBeam?: boolean;
  multiHitCount?: number;
  cancelInto?: MoveId[];
}

export interface ResistanceProfile {
  blunt: number;
  edged: number;
  energy: number;
  nuclear?: number;
  thermal?: number;
  cryo?: number;
  electric?: number;
  explosive?: number;
}

export type BeamStyle =
  | 'atomic_helix'
  | 'solar_rings'
  | 'sonic_cone'
  | 'thermal_stream'
  | 'twin_optic'
  | 'visor_cutter'
  | 'decay_ray'
  | 'triple_gravity';

export interface BeamSpec {
  name: string;
  nameZh: string;
  colorHex: string;
  coreColorHex: string;
  outerColorHex: string;
  style: BeamStyle;
  tapName: string;
  tapNameZh: string;
  tapDamage: number;
  tapProjectileCount: number;
  tapCost: number;
  tapSpeedUnits: number;
  beamDps: number;
  beamDrainPerSec: number;
  beamRangeUnits: number;
  beamRadiusUnits: number;
  chargeMs: number;
  element: ElementTag;
  energyDrainEnemyPerSec?: number;
  chillPerSec?: number;
}

export type RageUltimateStyle =
  | 'nuclear_pulse'
  | 'quad_module_split'
  | 'spike_ricochet'
  | 'firestorm_dive'
  | 'cryo_barrage'
  | 'buzzsaw_cyclone'
  | 'horn_cleaver'
  | 'gravity_tempest';

export interface RageUltimateSpec {
  id: string;
  name: string;
  nameZh: string;
  description: string;
  style: RageUltimateStyle;
  damage: number;
  damageType: DamageType;
  element: ElementTag;
  radiusUnits: number;
  durationSec: number;
  colorHex: string;
  usesModularSplit?: boolean;
}

export interface TitanStatsDisplay {
  power: number;
  armor: number;
  speed: number;
  energy: number;
}

export type TitanAudioProfile =
  | 'saurian_roar'
  | 'metallic_warble'
  | 'feral_bellow'
  | 'volcanic_shriek'
  | 'cyber_synth'
  | 'blade_screech'
  | 'abyssal_roar'
  | 'tri_storm_cackle';

export interface TitanConfig {
  id: TitanId;
  displayName: string;
  displayNameZh: string;
  title: string;
  titleZh: string;
  faction: 'earth' | 'extraterrestrial' | 'gtdc' | 'xylar';
  lore: string;
  modelPath: string;
  accentColorHex: string;
  emissiveColorHex: string;
  unlockByDefault: boolean;
  unlockCostMp: number;
  unlockCampaignStage: number;
  weightClass: WeightClass;
  weightRank: 1 | 2 | 3 | 4 | 5;
  heightMeters: number;
  heightUnits: number;
  colliderRadiusUnits: number;
  maxHp: number;
  bossHp: number;
  walkSpeedUnits: number;
  dashSpeedUnits: number;
  jumpImpulseUnits: number;
  canFly: boolean;
  flightEnergyPerSec: number;
  energyRegenPerSec: number;
  hasSuperArmorOnHeavy: boolean;
  fortressGuardMitigation?: number;
  modularDetachNodes?: string[];
  audioProfile: TitanAudioProfile;
  statsDisplay: TitanStatsDisplay;
  resistances: ResistanceProfile;
  beam: BeamSpec;
  rageUltimate: RageUltimateSpec;
  moves: MoveSpec[];
}

export type FighterSlot = 'player' | 'cpu';

export type FighterActionState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'fly'
  | 'attack'
  | 'grab_start'
  | 'grab_hold'
  | 'grabbed'
  | 'carrying'
  | 'throw'
  | 'block'
  | 'parry'
  | 'dodge'
  | 'hitstun'
  | 'guard_break'
  | 'knockdown'
  | 'wakeup'
  | 'frozen'
  | 'beam_charge'
  | 'beam_fire'
  | 'beam_clash'
  | 'rage_ultimate'
  | 'roar'
  | 'victory'
  | 'defeat';

export interface FighterState {
  slot: FighterSlot;
  titanId: TitanId;
  position: Vec3;
  velocity: Vec3;
  facingYaw: number;
  grounded: boolean;
  flying: boolean;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  energyOverheatTimer: number;
  rage: number;
  rageActiveTimer: number;
  guardStamina: number;
  chillMeter: number;
  frozenTimer: number;
  action: FighterActionState;
  activeMoveId: MoveId | null;
  moveElapsedMs: number;
  moveHitConfirmed: boolean;
  comboStep: number;
  comboCount: number;
  comboTimer: number;
  hitstunTimer: number;
  invulnerableTimer: number;
  parryWindowTimer: number;
  dodgeCooldownTimer: number;
  beamChargeProgress: number;
  carryingBuildingId: string | null;
  grabTargetSlot: FighterSlot | null;
  /** 0 = unified rig; 0..1 = Aureus-07 4-module separation orbit phase */
  modularSplitPhase: number;
  hitFlashTimer: number;
  hitFlashType: DamageType | null;
  currentAnimation: AnimationClipName;
}

export interface InputState {
  /** Horizontal axis (-1 left .. +1 right) */
  moveX: number;
  /** Vertical axis (-1 down/back .. +1 up/forward) */
  moveY: number;
  sprint: boolean;
  lightPressed: boolean;
  heavyPressed: boolean;
  grabPressed: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
  blockPressed: boolean;
  blockHeld: boolean;
  beamPressed: boolean;
  beamHeld: boolean;
  rageUltPressed: boolean;
  pausePressed: boolean;
}

export type BuildingArchetype =
  | 'bldg_skyscraper'
  | 'bldg_office'
  | 'bldg_historic'
  | 'bldg_industrial'
  | 'prop_fuel_silo'
  | 'prop_boulder'
  | 'landmark';

export type BuildingDamageState = 'intact' | 'damaged' | 'collapsing' | 'rubble';

export type PickupType =
  | 'health_cell'
  | 'energy_surge'
  | 'rage_core'
  | 'aurelia_summon'
  | 'archive_core';

export interface BuildingPlacement {
  id: string;
  label?: string;
  archetype: BuildingArchetype;
  /** For modular buildings, omit _intact/_damaged/_rubble suffix; for landmarks/props, full .glb path */
  modelBasePath: string;
  x: number;
  z: number;
  rotationY: number;
  scale: number;
  footprintRadiusUnits: number;
  heightUnits: number;
  maxHp: number;
  isLandmark: boolean;
  isThrowable: boolean;
  isExplosive?: boolean;
  dropType?: PickupType;
  hasArchiveCore?: boolean;
}

export interface ThrownBuildingState {
  active: boolean;
  owner: FighterSlot;
  position: Vec3;
  velocity: Vec3;
  spin: Vec3;
  damage: number;
  explosive: boolean;
}

export interface BuildingInstance extends BuildingPlacement {
  hp: number;
  state: BuildingDamageState;
  collapseProgress: number;
  carriedBy: FighterSlot | null;
  thrown: ThrownBuildingState | null;
}

export type MilitaryUnitType =
  | 'm1t_tank'
  | 'valkyrie_heli'
  | 'ion_maser'
  | 'cryo_tank'
  | 'xylar_drone';

export interface MilitaryWaveConfig {
  maxActiveUnits: number;
  spawnStartBossHpRatio: number;
  respawnIntervalSec: number;
  unitTypes: MilitaryUnitType[];
}

export interface MilitaryUnit {
  id: string;
  type: MilitaryUnitType;
  modelPath: string;
  position: Vec3;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  targetSlot: FighterSlot;
  fireCooldown: number;
  altitudeUnits: number;
}

export interface PickupItem {
  id: string;
  type: PickupType;
  modelPath: string;
  position: Vec3;
  collected: boolean;
  lifetimeSec: number;
}

export interface BeamClashState {
  active: boolean;
  elapsedSec: number;
  durationSec: number;
  /** -1 = CPU dominance, 0 = dead center, +1 = Player dominance */
  balance: number;
  playerTaps: number;
  cpuPowerRate: number;
  clashPoint: Vec3;
  playerColorHex: string;
  cpuColorHex: string;
}

export interface StageHazardConfig {
  type: 'none' | 'magma_vent' | 'shallow_moat' | 'lightning_storm' | 'orbital_strike';
  positions: Array<{ x: number; z: number }>;
  intervalSec: number;
  telegraphSec: number;
  radiusUnits: number;
  damage: number;
  element: ElementTag;
}

export interface StageLightingPreset {
  variant: LightingVariant;
  skyTopHex: string;
  skyHorizonHex: string;
  skyBottomHex: string;
  sunColorHex: string;
  sunIntensity: number;
  sunDirection: Vec3;
  ambientSkyHex: string;
  ambientGroundHex: string;
  ambientIntensity: number;
  rimColorHex: string;
  fogColorHex: string;
  fogDensity: number;
  bloomStrength: number;
  bloomThreshold: number;
  weatherParticles: 'none' | 'ash' | 'rain' | 'fog_wisps' | 'sparks' | 'stars';
  waterEnabled: boolean;
  waterColorHex: string;
  groundColorHex: string;
  groundGridColorHex: string;
}

export interface StageConfig {
  id: StageId;
  campaignOrder: number;
  displayName: string;
  displayNameZh: string;
  regionLabel: string;
  mapPin: { xPct: number; yPct: number };
  unlockByDefault: boolean;
  defaultBossId: TitanId;
  fallbackBossId: TitanId;
  aiTier: number;
  storyDispatchSpeaker: string;
  storyDispatchText: string;
  arenaRadiusUnits: number;
  playerSpawn: Vec3;
  cpuSpawn: Vec3;
  defaultLighting: LightingVariant;
  supportedLightingVariants: LightingVariant[];
  lighting: StageLightingPreset;
  alternateLighting?: Partial<Record<LightingVariant, Partial<StageLightingPreset>>>;
  landmarkModelPath: string;
  hazard: StageHazardConfig;
  military: MilitaryWaveConfig;
  buildings: BuildingPlacement[];
}

export type GameScreen =
  | 'boot'
  | 'title'
  | 'campaign_map'
  | 'versus_setup'
  | 'rampage_setup'
  | 'character_select'
  | 'roster_gallery'
  | 'vs_splash'
  | 'combat'
  | 'pause'
  | 'victory'
  | 'defeat'
  | 'campaign_ending'
  | 'settings';

export type CombatPhase =
  | 'intro'
  | 'fighting'
  | 'beam_clash'
  | 'ko_slowmo'
  | 'victory'
  | 'defeat';

export type ContextualActionHint =
  | 'none'
  | 'grab_enemy'
  | 'lift_building'
  | 'throw_held';

export interface HudAlertBanner {
  text: string;
  accentHex: string;
  remainingSec: number;
}

export interface MatchSnapshot {
  mode: GameMode;
  stageId: StageId;
  stageName: string;
  difficulty: Difficulty;
  lightingVariant: LightingVariant;
  matchTimeRemainingSec: number;
  matchElapsedSec: number;
  paused: boolean;
  phase: CombatPhase;
  player: FighterState;
  cpu: FighterState;
  beamClash: BeamClashState;
  buildingsTotal: number;
  buildingsDestroyed: number;
  destructionPct: number;
  score: number;
  militaryActiveCount: number;
  nearbyContextAction: ContextualActionHint;
  bannerAlert: HudAlertBanner | null;
  activeCombos: {
    playerHits: number;
    cpuHits: number;
  };
  fps: number;
}

export interface CampaignRunState {
  active: boolean;
  playerTitanId: TitanId;
  difficulty: Difficulty;
  currentStageIndex: number;
  continuesRemaining: number;
  totalScore: number;
}

export interface UserSettings {
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  graphicsQuality: 'low' | 'medium' | 'high';
  showFps: boolean;
  showDamageNumbers: boolean;
  touchOpacity: number;
  touchScale: number;
  hapticsEnabled: boolean;
  language: 'en' | 'zh';
}

export interface SaveProgress {
  version: number;
  milestonePoints: number;
  unlockedTitans: TitanId[];
  unlockedStages: StageId[];
  archiveCoresFound: StageId[];
  /** Optional Versus/Gallery preview toggle to try all 8 Titans immediately */
  unlockAllPreview: boolean;
  campaign: CampaignRunState | null;
  stageBestRanks: Partial<Record<StageId, MatchRank>>;
  stageBestScores: Partial<Record<StageId, number>>;
  rampageHighScores: Partial<Record<StageId, number>>;
  settings: UserSettings;
}

export type ShowcaseShotId =
  | '01_hero_title_clash'
  | '02_atomic_breath_beam'
  | '03_aureus_solar_special'
  | '04_building_throw_destruction'
  | '05_character_select_turntable'
  | '06_mobile_hud_combat';

export const ENGINE_UNITS_PER_METER = 0.1;

export const CANONICAL_SOCKETS = [
  'Socket_BeamOrigin',
  'Socket_GrabAnchor',
  'Socket_HitCenter',
  'Socket_FootL',
  'Socket_FootR',
  'Socket_TailTip',
  'Socket_DorsalGlow',
] as const;

export const DEFAULT_USER_SETTINGS: UserSettings = {
  masterVolume: 0.85,
  sfxVolume: 0.9,
  musicVolume: 0.7,
  graphicsQuality: 'high',
  showFps: false,
  showDamageNumbers: true,
  touchOpacity: 0.78,
  touchScale: 1.0,
  hapticsEnabled: true,
  language: 'en',
};

export const DEFAULT_SAVE_PROGRESS: SaveProgress = {
  version: 1,
  milestonePoints: 0,
  unlockedTitans: ['atomic_rex', 'aureus_07', 'carapax', 'pyroclast'],
  unlockedStages: ['caldera_isle', 'osaka_citadel', 'tokyo_harbor'],
  archiveCoresFound: [],
  unlockAllPreview: false,
  campaign: null,
  stageBestRanks: {},
  stageBestScores: {},
  rampageHighScores: {},
  settings: { ...DEFAULT_USER_SETTINGS },
};
