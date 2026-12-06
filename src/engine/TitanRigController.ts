import * as THREE from 'three';
import type {
  AnimationClipName,
  DamageType,
  FighterState,
  TitanConfig,
  Vec3,
} from '../types/game';
import type { TitanAssetInstance } from './AssetLoader';

interface MaterialEmissiveRecord {
  material: THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
  baseColor: THREE.Color;
  hasEmissiveMap: boolean;
}

interface BoneRestPose {
  node: THREE.Object3D;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

export interface PlayClipOptions {
  fadeSec?: number;
  forceRestart?: boolean;
  timeScale?: number;
  loop?: boolean;
}

const LOOPING_CLIPS = new Set<AnimationClipName>([
  'Idle',
  'Walk',
  'Run',
  'GrabHold',
  'Block',
  'BeamFire',
]);

const LOCOMOTION_CLIPS = new Set<AnimationClipName>(['Idle', 'Walk', 'Run']);

const CLIP_ALIASES: Record<string, AnimationClipName> = {
  LightPunch1: 'AttackLight1',
  LightPunch2: 'AttackLight2',
  LightPunch3: 'AttackHeavy',
  HeavyTailSwipe: 'TailSwipe',
};

const DAMAGE_FLASH_COLORS: Record<DamageType, number> = {
  blunt: 0xffd699,
  edged: 0xff2846,
  energy: 0x38ecff,
};

/**
 * Runtime controller for a single 3D Titan instance:
 * - World transform & ground-normalized scale (`1.0u = 10m`)
 * - 21-clip AnimationMixer with responsive fighting-game crossfades
 * - Standardized gameplay Socket_* world position queries
 * - Dynamic HDR emissive overdrive (dorsal atomic charge & Rage aura) & damage-type hit flash
 * - Aureus-07 (King Joe) 4-module spacecraft separation orbital animation (`KJ_Unit1..4`)
 * - Grabbed building/prop attachment synced to `Socket_GrabAnchor`
 */
export class TitanRigController {
  public readonly config: TitanConfig;
  public readonly instance: TitanAssetInstance;
  public readonly root: THREE.Group;

  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<AnimationClipName, THREE.AnimationAction>();
  private currentClip: AnimationClipName | null = null;
  private currentAction: THREE.AnimationAction | null = null;

  private readonly materialRecords: MaterialEmissiveRecord[] = [];
  private readonly defaultAccentColor: THREE.Color;
  private readonly defaultEmissiveColor: THREE.Color;

  // Emissive boost & hit flash state
  private emissiveBoostTarget = 0;
  private emissiveBoostCurrent = 0;
  private emissiveOverrideColor: THREE.Color | null = null;

  private hitFlashTimer = 0;
  private hitFlashDuration = 0.12;
  private readonly hitFlashColor = new THREE.Color(0xffffff);
  private frozenVisual = false;

  // Aureus-07 (King Joe) 4-module procedural separation state
  private splitProgress = 0;
  private splitElapsedSec = 0;
  private readonly kjRestPoses = new Map<string, BoneRestPose>();
  private readonly splitTargetLocal = new THREE.Vector3(0, 2.8, 5.5);
  private hasSplitTarget = false;

  // Carried throwable building / prop synced to Socket_GrabAnchor
  private carriedObject: THREE.Object3D | null = null;
  private carriedOffsetY = 0.25;

  // Reusable scratch math objects (zero per-frame GC)
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpInvMatrix = new THREE.Matrix4();

  constructor(config: TitanConfig, instance: TitanAssetInstance) {
    this.config = config;
    this.instance = instance;
    this.root = new THREE.Group();
    this.root.name = `TitanController_${config.id}`;
    this.root.add(instance.root);

    this.defaultAccentColor = new THREE.Color(config.accentColorHex);
    this.defaultEmissiveColor = new THREE.Color(config.emissiveColorHex);

    // Real Blender .glb Titans are strictly pre-grounded to Y=0 at exact target heightUnits.
    // Only auto-normalize if a mesh is genuinely unscaled (e.g., dev fallback or external test asset).
    if (instance.isFallback) {
      this.root.updateMatrixWorld(true);
      const bbox = new THREE.Box3().setFromObject(instance.root);
      if (!bbox.isEmpty()) {
        const measuredHeight = bbox.max.y - bbox.min.y;
        if (measuredHeight > 0.2 && Math.abs(measuredHeight - config.heightUnits) / config.heightUnits > 0.15) {
          const s = config.heightUnits / measuredHeight;
          instance.root.scale.multiplyScalar(s);
          instance.root.position.y -= bbox.min.y * s;
        } else if (Math.abs(bbox.min.y) > 0.04) {
          instance.root.position.y -= bbox.min.y;
        }
      }
    }

    // Collect materials for dynamic emissive overdrive & damage-type hit flash
    instance.root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhysicalMaterial) {
          const hasEmissive = m.emissiveMap !== null || m.emissive.getHex() !== 0x000000;
          // Clamp baked glTF emissiveStrength so idle optics/crystals stay vivid without blooming white
          const clampedBaseEmissive = hasEmissive
            ? Math.min(m.emissiveIntensity, 1.15)
            : Math.min(m.emissiveIntensity, 0.25);
          m.emissiveIntensity = clampedBaseEmissive;
          this.materialRecords.push({
            material: m,
            baseEmissive: m.emissive.clone(),
            baseEmissiveIntensity: clampedBaseEmissive,
            baseColor: m.color.clone(),
            hasEmissiveMap: hasEmissive,
          });
        }
      }
    });

    // Capture rest poses for King Joe separation carrier bones
    const kjBoneNames = [
      'Hips',
      'KJ_Unit1',
      'KJ_Unit2',
      'KJ_Unit3',
      'KJ_Unit4',
      'Shin_L',
      'Shin_R',
      'UpperArm_L',
      'UpperArm_R',
    ];
    for (const bName of kjBoneNames) {
      const node = instance.kjUnits.get(bName) ?? instance.bones.get(bName);
      if (node) {
        this.kjRestPoses.set(bName, {
          node,
          position: node.position.clone(),
          quaternion: node.quaternion.clone(),
        });
      }
    }

    // Bind AnimationMixer and register all 21 clips
    this.mixer = new THREE.AnimationMixer(instance.root);
    for (const clip of instance.animations) {
      const mappedName = (CLIP_ALIASES[clip.name] ?? clip.name) as AnimationClipName;
      const action = this.mixer.clipAction(clip);
      const isLoop = LOOPING_CLIPS.has(mappedName);
      action.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, isLoop ? Infinity : 1);
      action.clampWhenFinished = !isLoop;
      this.actions.set(mappedName, action);
    }

    // Start in Idle pose immediately
    this.playClip('Idle', { fadeSec: 0 });
  }

  public setTransform(position: Vec3, facingYaw: number, scale?: number): void {
    this.root.position.set(position.x, position.y, position.z);
    this.root.rotation.set(0, facingYaw, 0);
    if (scale !== undefined) {
      this.root.scale.setScalar(scale);
    }
  }

  public getPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.root.position);
  }

  public getFacingYaw(): number {
    return this.root.rotation.y;
  }

  public getAvailableClips(): AnimationClipName[] {
    return Array.from(this.actions.keys());
  }

  public getCurrentClip(): AnimationClipName | null {
    return this.currentClip;
  }

  /**
   * Crossfade smoothly into one of the 21 canonical animation clips.
   */
  public playClip(clipName: AnimationClipName, options: PlayClipOptions = {}): void {
    const nextAction = this.actions.get(clipName) ?? this.actions.get('Idle');
    if (!nextAction) {
      this.currentClip = clipName;
      return;
    }

    const isSameClip = this.currentClip === clipName && this.currentAction === nextAction;
    if (isSameClip && !options.forceRestart) {
      if (options.timeScale !== undefined) {
        nextAction.timeScale = options.timeScale;
      }
      return;
    }

    const isLoop = options.loop ?? LOOPING_CLIPS.has(clipName);
    nextAction.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, isLoop ? Infinity : 1);
    nextAction.clampWhenFinished = !isLoop;
    nextAction.timeScale = options.timeScale ?? 1.0;

    // Responsive 0.055s combat snap-fade vs smooth 0.14s locomotion blend
    const defaultFade =
      this.currentClip && LOCOMOTION_CLIPS.has(this.currentClip) && LOCOMOTION_CLIPS.has(clipName)
        ? 0.14
        : 0.06;
    const fadeSec = options.fadeSec ?? defaultFade;

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1.0);
    nextAction.play();

    if (this.currentAction && this.currentAction !== nextAction && fadeSec > 0) {
      this.currentAction.crossFadeTo(nextAction, fadeSec, false);
    } else if (this.currentAction && this.currentAction !== nextAction) {
      this.currentAction.stop();
    }

    this.currentAction = nextAction;
    this.currentClip = clipName;
  }

  /**
   * Deterministically seek a clip to an exact normalized phase (0..1) or timestamp in seconds.
   * Essential for reproducible `?showcase=<shot>` poses!
   */
  public seekClip(clipName: AnimationClipName, timeSecOrNormalized: number, normalized = true): void {
    const action = this.actions.get(clipName) ?? this.actions.get('Idle');
    if (!action) return;

    if (this.currentAction && this.currentAction !== action) {
      this.currentAction.stop();
    }
    const duration = Math.max(action.getClip().duration, 0.001);
    const targetTime = normalized
      ? THREE.MathUtils.clamp(timeSecOrNormalized, 0, 0.999) * duration
      : THREE.MathUtils.clamp(timeSecOrNormalized, 0, duration);

    action.reset();
    action.enabled = true;
    action.setEffectiveWeight(1.0);
    action.play();
    action.time = targetTime;
    this.currentAction = action;
    this.currentClip = clipName;

    this.mixer.update(0);
    this.applyProceduralKjSplit();
    this.root.updateMatrixWorld(true);
  }

  /**
   * Drive dorsal crystal / optic reactor emissive overdrive (e.g. atomic charge & Rage aura).
   * `intensity`: 0 = normal idle glow, 1..4 = high-energy HDR bloom boost.
   */
  public setEmissiveBoost(intensity: number, hexColor?: string | number): void {
    this.emissiveBoostTarget = Math.max(0, intensity);
    if (hexColor !== undefined) {
      this.emissiveOverrideColor = new THREE.Color(hexColor);
    } else {
      this.emissiveOverrideColor = null;
    }
  }

  /**
   * Trigger a crisp damage-type impact flash:
   * - `blunt` = warm white-orange
   * - `edged` = vivid crimson
   * - `energy` = electric cyan
   */
  public triggerHitFlash(damageType: DamageType, durationSec = 0.13): void {
    this.hitFlashColor.setHex(DAMAGE_FLASH_COLORS[damageType]);
    this.hitFlashDuration = Math.max(0.05, durationSec);
    this.hitFlashTimer = this.hitFlashDuration;
  }

  public setFrozenVisual(frozen: boolean): void {
    this.frozenVisual = frozen;
  }

  /**
   * Drive Aureus-07 (King Joe) 4-module spacecraft separation animation.
   * `t` in [0..1]: 0 = combined humanoid robot, 1 = full diamond hovering attack formation!
   * Optional `targetWorldPos` shifts the orbital formation smoothly toward the opponent.
   */
  public setSplitProgress(t: number, elapsedSec: number, targetWorldPos?: Vec3): void {
    this.splitProgress = THREE.MathUtils.clamp(t, 0, 1);
    this.splitElapsedSec = elapsedSec;

    if (targetWorldPos && this.splitProgress > 0.001) {
      this.root.updateMatrixWorld(true);
      this.tmpInvMatrix.copy(this.root.matrixWorld).invert();
      this.splitTargetLocal
        .set(targetWorldPos.x, targetWorldPos.y + 2.6, targetWorldPos.z)
        .applyMatrix4(this.tmpInvMatrix);
      // Keep formation within sensible dramatic orbit leash
      const horizLen = Math.hypot(this.splitTargetLocal.x, this.splitTargetLocal.z);
      if (horizLen > 7.5) {
        const s = 7.5 / horizLen;
        this.splitTargetLocal.x *= s;
        this.splitTargetLocal.z *= s;
      }
      this.hasSplitTarget = true;
    } else if (this.splitProgress <= 0.001) {
      this.hasSplitTarget = false;
    }
  }

  /**
   * Attach a carried throwable building/prop to follow `Socket_GrabAnchor`.
   */
  public attachCarriedObject(obj: THREE.Object3D | null, offsetY = 0.25): void {
    this.carriedObject = obj;
    this.carriedOffsetY = offsetY;
    if (obj) {
      this.syncCarriedObjectTransform();
    }
  }

  public detachCarriedObject(): THREE.Object3D | null {
    const prev = this.carriedObject;
    this.carriedObject = null;
    return prev;
  }

  public getCarriedObject(): THREE.Object3D | null {
    return this.carriedObject;
  }

  /**
   * Query any canonical gameplay socket world position with height-scaled local fallbacks.
   */
  public getSocketWorldPosition(socketName: string, targetVec3 = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);

    const socket =
      this.instance.sockets.get(socketName) ??
      this.instance.kjUnits.get(socketName) ??
      this.instance.bones.get(socketName);

    if (socket) {
      socket.getWorldPosition(targetVec3);
      return targetVec3;
    }

    // Proportional glTF (+Y up, +Z forward) fallbacks scaled to Titan height
    const h = this.config.heightUnits;
    switch (socketName) {
      case 'Socket_BeamOrigin':
        targetVec3.set(0, h * 0.88, h * 0.24);
        break;
      case 'Socket_GrabAnchor':
        targetVec3.set(0, h * 0.64, h * 0.28);
        break;
      case 'Socket_HitCenter':
        targetVec3.set(0, h * 0.56, 0);
        break;
      case 'Socket_FootL':
      case 'Socket_Foot_L':
        targetVec3.set(h * 0.14, 0.05, 0);
        break;
      case 'Socket_FootR':
      case 'Socket_Foot_R':
        targetVec3.set(-h * 0.14, 0.05, 0);
        break;
      case 'Socket_TailTip':
        targetVec3.set(0, h * 0.14, -h * 0.88);
        break;
      case 'Socket_DorsalGlow':
        targetVec3.set(0, h * 0.64, -h * 0.14);
        break;
      default:
        targetVec3.set(0, h * 0.55, 0);
        break;
    }
    return this.root.localToWorld(targetVec3);
  }

  /**
   * Return the 4 world-space emitter positions of Aureus-07's orbiting spacecraft pods
   * (for `VfxManager.setQuadBarrageBeams`).
   */
  public getKjUnitWorldPositions(out?: THREE.Vector3[]): THREE.Vector3[] {
    const result = out && out.length >= 4
      ? out
      : [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.root.updateMatrixWorld(true);

    const names = ['Socket_KJ_Unit1', 'Socket_KJ_Unit2', 'Socket_KJ_Unit3', 'Socket_KJ_Unit4'];
    const fallbackBones = ['KJ_Unit1', 'KJ_Unit2', 'KJ_Unit3', 'KJ_Unit4'];
    for (let i = 0; i < 4; i++) {
      const node =
        this.instance.sockets.get(names[i]) ??
        this.instance.kjUnits.get(fallbackBones[i]) ??
        this.instance.bones.get(fallbackBones[i]);
      if (node) {
        node.getWorldPosition(result[i]);
      } else {
        const angle = this.splitElapsedSec * 2.2 + (i * Math.PI) / 2;
        result[i].set(Math.cos(angle) * 2.6, 3.0 + i * 0.6, Math.sin(angle) * 2.6);
        this.root.localToWorld(result[i]);
      }
    }
    return result;
  }

  /**
   * Return 3 beam origins for Tridrako Prime (center, left, right heads) or 1 origin for standard Titans.
   */
  public getBeamOriginWorldPositions(): THREE.Vector3[] {
    const primary = this.getSocketWorldPosition('Socket_BeamOrigin', new THREE.Vector3());
    const headL = this.instance.bones.get('Head_L');
    const headR = this.instance.bones.get('Head_R');
    if (headL && headR) {
      const leftPos = new THREE.Vector3();
      const rightPos = new THREE.Vector3();
      headL.getWorldPosition(leftPos);
      headR.getWorldPosition(rightPos);
      return [primary, leftPos, rightPos];
    }
    return [primary];
  }

  public getForwardDirection(targetVec3 = new THREE.Vector3()): THREE.Vector3 {
    targetVec3.set(0, 0, 1).applyQuaternion(this.root.quaternion).normalize();
    return targetVec3;
  }

  /**
   * One-call runtime sync from a `FighterState` combat snapshot.
   */
  public syncFromFighterState(
    state: FighterState,
    dt: number,
    opponentPos?: Vec3,
    elapsedSec = 0,
  ): void {
    this.setTransform(state.position, state.facingYaw);

    // Determine target animation clip & whether to force restart on fresh attack / hit
    const clip = state.currentAnimation;
    const isFreshHit = state.hitFlashTimer > 0 && this.hitFlashTimer <= 0 && state.hitFlashType !== null;
    if (isFreshHit && state.hitFlashType) {
      this.triggerHitFlash(state.hitFlashType, Math.max(0.11, state.hitFlashTimer));
    }

    this.playClip(clip);

    // Emissive overdrive for beams, Rage mode, and ultimates
    let boost = 0;
    if (state.action === 'rage_ultimate') {
      boost = 3.2;
    } else if (state.action === 'beam_fire' || state.action === 'beam_clash') {
      boost = 2.8;
    } else if (state.action === 'beam_charge') {
      boost = 0.6 + state.beamChargeProgress * 2.4;
    } else if (state.rageActiveTimer > 0) {
      boost = 1.6 + 0.45 * Math.sin(elapsedSec * 9.0);
    } else if (state.rage >= 100) {
      boost = 0.7 + 0.35 * Math.sin(elapsedSec * 5.0);
    }
    this.setEmissiveBoost(boost);

    this.setFrozenVisual(state.frozenTimer > 0 || state.action === 'frozen');

    // Aureus-07 4-module spacecraft separation
    if (this.config.id === 'aureus_07' || this.instance.kjUnits.size > 0) {
      this.setSplitProgress(state.modularSplitPhase, elapsedSec, opponentPos);
    }

    this.update(dt);
  }

  /**
   * Advance AnimationMixer, procedural King Joe separation, emissive overdrive,
   * hit flash decay, and carried prop attachment.
   */
  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);

    // Pause mixer while frozen in ice
    if (!this.frozenVisual) {
      this.mixer.update(safeDt);
    }

    // Apply procedural Aureus-07 4-module diamond orbit after mixer evaluation
    this.applyProceduralKjSplit();

    // Smooth emissive ramp & hit flash decay
    const rampRate = 1 - Math.exp(-10 * safeDt);
    this.emissiveBoostCurrent = THREE.MathUtils.lerp(
      this.emissiveBoostCurrent,
      this.emissiveBoostTarget,
      rampRate,
    );

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - safeDt);
    }

    this.updateMaterialEffects();

    // Subtle micro-shake jitter on heavy hitstun
    if (this.hitFlashTimer > 0) {
      const mag = (this.hitFlashTimer / this.hitFlashDuration) * 0.09;
      this.instance.root.position.x = (Math.sin(this.hitFlashTimer * 180) * mag);
    } else if (this.instance.root.position.x !== 0) {
      this.instance.root.position.x = 0;
    }

    this.root.updateMatrixWorld(true);
    this.syncCarriedObjectTransform();
  }

  private applyProceduralKjSplit(): void {
    if (this.splitProgress <= 0.001 || this.kjRestPoses.size === 0) {
      return;
    }

    // Smooth cubic ease for clean separation / magnetic snap-back
    const t = this.splitProgress;
    const ease = t * t * (3 - 2 * t);

    // Center of diamond formation in Titan-local space
    const centerX = this.hasSplitTarget ? this.splitTargetLocal.x * 0.55 * ease : 0;
    const centerZ = this.hasSplitTarget ? this.splitTargetLocal.z * 0.55 * ease : 1.2 * ease;
    const orbitRadius = 2.65 * ease;
    const omega = this.splitElapsedSec * 2.55;

    // 4 pods arranged in staggered diamond elevation hovering around the formation center
    const podOffsets: Array<{ key: string; phase: number; liftY: number; bankAmp: number }> = [
      { key: 'KJ_Unit1', phase: 0, liftY: 2.35, bankAmp: 0.32 },
      { key: 'KJ_Unit2', phase: Math.PI * 0.5, liftY: 1.55, bankAmp: 0.38 },
      { key: 'KJ_Unit3', phase: Math.PI, liftY: 1.05, bankAmp: 0.30 },
      { key: 'KJ_Unit4', phase: Math.PI * 1.5, liftY: 0.65, bankAmp: 0.28 },
    ];

    const computedOffsets = new Map<string, THREE.Vector3>();
    for (const pod of podOffsets) {
      const ang = omega + pod.phase;
      const ox = centerX + Math.cos(ang) * orbitRadius;
      const oz = centerZ + Math.sin(ang) * orbitRadius;
      const oy = (pod.liftY + Math.sin(omega * 2.0 + pod.phase) * 0.25) * ease;
      computedOffsets.set(pod.key, new THREE.Vector3(ox, oy, oz));

      const rest = this.kjRestPoses.get(pod.key);
      if (!rest) continue;

      rest.node.position.set(
        rest.position.x + ox,
        rest.position.y + oy,
        rest.position.z + oz,
      );

      // Bank aircraft module cleanly into its circular flight tangent
      this.tmpEuler.set(
        0.22 * ease,
        (-ang + Math.PI * 0.5) * ease,
        pod.bankAmp * Math.sin(ang) * ease,
      );
      this.tmpQuat.setFromEuler(this.tmpEuler);
      rest.node.quaternion.copy(rest.quaternion).multiply(this.tmpQuat);
    }

    // Tuck Unit 2 arms cleanly into cruiser wings during separation
    for (const armKey of ['UpperArm_L', 'UpperArm_R']) {
      const rest = this.kjRestPoses.get(armKey);
      if (!rest) continue;
      const sign = armKey.endsWith('_L') ? -1 : 1;
      this.tmpEuler.set(-0.22 * ease, 0, sign * 1.2 * ease);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      rest.node.quaternion.copy(rest.quaternion).multiply(this.tmpQuat);
    }

    // Keep Shin_L / Shin_R (boots of Unit 4) aligned with KJ_Unit4 offset relative to KJ_Unit3 parent
    const u3Off = computedOffsets.get('KJ_Unit3');
    const u4Off = computedOffsets.get('KJ_Unit4');
    if (u3Off && u4Off) {
      const relX = u4Off.x - u3Off.x;
      const relY = u4Off.y - u3Off.y;
      const relZ = u4Off.z - u3Off.z;
      for (const shinKey of ['Shin_L', 'Shin_R']) {
        const rest = this.kjRestPoses.get(shinKey);
        if (!rest) continue;
        rest.node.position.set(
          rest.position.x + relX,
          rest.position.y + relY,
          rest.position.z + relZ,
        );
      }
    }
  }

  private updateMaterialEffects(): void {
    const flashNorm = this.hitFlashTimer > 0 ? this.hitFlashTimer / this.hitFlashDuration : 0;
    const boost = this.emissiveBoostCurrent;
    const boostColor = this.emissiveOverrideColor ?? this.defaultEmissiveColor;

    for (const rec of this.materialRecords) {
      const mat = rec.material;

      if (this.frozenVisual) {
        mat.color.copy(rec.baseColor).lerp(this.tmpColor.setHex(0x88e8ff), 0.45);
      } else {
        mat.color.copy(rec.baseColor);
      }

      if (flashNorm > 0.001) {
        // Crisp hit flash overrides emissive momentarily (capped to prevent whiteout)
        mat.emissive.copy(rec.baseEmissive).lerp(this.hitFlashColor, flashNorm * 0.85);
        mat.emissiveIntensity = THREE.MathUtils.lerp(
          rec.baseEmissiveIntensity,
          rec.hasEmissiveMap ? 1.8 : 0.95,
          flashNorm,
        );
      } else if (this.frozenVisual) {
        mat.emissive.setHex(0x28b8ff);
        mat.emissiveIntensity = rec.hasEmissiveMap ? 1.35 : 0.32;
      } else if (boost > 0.01) {
        if (rec.hasEmissiveMap) {
          mat.emissive.copy(rec.baseEmissive);
          if (this.emissiveOverrideColor) {
            mat.emissive.lerp(boostColor, Math.min(0.65, boost * 0.25));
          } else if (mat.emissive.getHex() === 0x000000) {
            mat.emissive.copy(this.defaultAccentColor);
          }
          // Cap emissive maps strictly <= 1.8 so glowing dorsal fins/reactors stay saturated
          mat.emissiveIntensity = Math.min(1.8, rec.baseEmissiveIntensity + boost * 0.42);
        } else {
          // Subtle metallic/hide overdrive rim warmth capped strictly <= 0.35
          mat.emissive.copy(boostColor);
          mat.emissiveIntensity = Math.min(0.35, boost * 0.11);
        }
      } else {
        mat.emissive.copy(rec.baseEmissive);
        mat.emissiveIntensity = rec.baseEmissiveIntensity;
      }
    }
  }

  private syncCarriedObjectTransform(): void {
    if (!this.carriedObject) return;
    this.getSocketWorldPosition('Socket_GrabAnchor', this.tmpVecA);
    this.carriedObject.position.set(
      this.tmpVecA.x,
      this.tmpVecA.y + this.carriedOffsetY,
      this.tmpVecA.z,
    );
    this.carriedObject.rotation.set(0.18, this.root.rotation.y, 0.08);
    this.carriedObject.updateMatrixWorld(true);
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.instance.root);
    this.carriedObject = null;

    // Dispose per-instance cloned materials (textures remain cached by AssetLoader)
    for (const rec of this.materialRecords) {
      rec.material.dispose();
    }
    this.materialRecords.length = 0;
  }
}
