import * as THREE from 'three';
import type {
  CombatPhase,
  FighterActionState,
  FighterSlot,
  Vec3,
} from '../types/game';

export type CameraMode = 'match' | 'turntable' | 'title_orbit' | 'fixed';

export interface MatchCameraState {
  phase?: CombatPhase;
  p1Action?: FighterActionState;
  p2Action?: FighterActionState;
  beamClashActive?: boolean;
  beamClashPoint?: Vec3;
  rageUltimateSlot?: FighterSlot | null;
  modularSplitActive?: boolean;
  grabActive?: boolean;
  winnerSlot?: FighterSlot | null;
}

/**
 * Dynamic Kaiju Arena Camera inspired by *Godzilla: Destroy All Monsters Melee*:
 * - Heroic low-angle lock-on framing that makes 55m Titans tower against city skylines
 * - Smooth distance zoom, non-clipping ground guard, trauma screen shake
 * - Dramatic automatic framing for Beam Clashes, Grabs, Rage Ultimates, and KO Victory orbits
 * - Turntable mode (3D Character Select), Title Orbit mode (live Title backdrop),
 *   and Deterministic Fixed Shot mode (for pixel-exact `?showcase=` screenshots).
 */
export class ArenaCamera {
  public readonly camera: THREE.PerspectiveCamera;

  private mode: CameraMode = 'title_orbit';

  // Smoothed camera pose
  private readonly currentEye = new THREE.Vector3(0, 5.5, 18);
  private readonly currentLookAt = new THREE.Vector3(0, 3.0, 0);
  private readonly desiredEye = new THREE.Vector3(0, 5.5, 18);
  private readonly desiredLookAt = new THREE.Vector3(0, 3.0, 0);
  private currentFov = 48;
  private desiredFov = 48;
  private currentRollRad = 0;
  private desiredRollRad = 0;

  // Match lock-on orbit tracking (prevents 180-deg flip pops)
  private smoothedYaw = 0;
  private hasInitializedMatch = false;
  private victoryOrbitAngle = 0;

  // Trauma screen shake
  private trauma = 0;
  private shakeClock = 0;

  // Turntable configuration (Character Select)
  private readonly turntableTarget = new THREE.Vector3(0, 2.75, 0);
  private turntableRadius = 10.5;
  private turntableHeight = 3.1;
  private turntableAngle = 0.45;
  private turntableSpeed = 0.36;
  private turntableFov = 40;

  // Title Orbit configuration (Live 3D Title Backdrop)
  private readonly titleCenter = new THREE.Vector3(0, 3.2, 0);
  private titleRadius = 19.5;
  private titleHeight = 3.8;
  private titleAngle = 0.65;
  private titleSpeed = 0.14;
  private titleFov = 46;

  // Scratch vectors (zero per-frame GC)
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpForward = new THREE.Vector3();

  constructor(aspect = 16 / 9) {
    // Pipeline contract: near = 0.25, far = 450.0 for crisp 24-bit mobile WebGL2 depth
    this.camera = new THREE.PerspectiveCamera(48, aspect, 0.25, 450.0);
    this.camera.position.copy(this.currentEye);
    this.camera.lookAt(this.currentLookAt);
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public setAspect(aspect: number): void {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Add quadratic camera trauma shake (`amount` typically `0.15` for footsteps,
   * `0.35` for heavy hits, `0.65–1.0` for building collapses / beam blasts / Rage Ultimates).
   */
  public addShake(amount: number): void {
    this.trauma = THREE.MathUtils.clamp(this.trauma + Math.max(0, amount), 0, 1);
  }

  public clearShake(): void {
    this.trauma = 0;
  }

  /**
   * Reset match smoothing so the next `updateMatchCamera` snaps cleanly to the new arena spawns.
   */
  public resetMatchSmoothing(): void {
    this.hasInitializedMatch = false;
    this.victoryOrbitAngle = 0;
    this.trauma = 0;
  }

  /**
   * Configure live 3D Character Select / Roster Turntable orbit camera.
   */
  public setTurntableTarget(
    pos: Vec3,
    radius = 10.8,
    height = 3.1,
    fov = 40,
    startAngle = 0.42,
  ): void {
    this.mode = 'turntable';
    this.turntableTarget.set(pos.x, pos.y, pos.z);
    this.turntableRadius = Math.max(4.0, radius);
    this.turntableHeight = Math.max(1.2, height);
    this.turntableFov = fov;
    this.turntableAngle = startAngle;
    this.desiredRollRad = 0;
    this.currentRollRad = 0;
    this.trauma = 0;

    // Immediate snap so Character Select opens cleanly framed on frame 1
    this.computeTurntablePose();
    this.currentEye.copy(this.desiredEye);
    this.currentLookAt.copy(this.desiredLookAt);
    this.currentFov = this.turntableFov;
    this.applyCameraTransform();
  }

  /**
   * Allow touch/mouse drag to spin the Character Select turntable smoothly.
   */
  public addTurntableYaw(deltaRadians: number): void {
    this.turntableAngle += deltaRadians;
  }

  public updateTurntable(dt: number): void {
    if (this.mode !== 'turntable') return;
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.turntableAngle += this.turntableSpeed * safeDt;
    this.computeTurntablePose();
    this.dampTowardDesired(safeDt, 7.5);
    this.applyCameraTransform();
  }

  private computeTurntablePose(): void {
    const x = this.turntableTarget.x + Math.sin(this.turntableAngle) * this.turntableRadius;
    const z = this.turntableTarget.z + Math.cos(this.turntableAngle) * this.turntableRadius;
    this.desiredEye.set(x, this.turntableHeight, z);
    this.desiredLookAt.copy(this.turntableTarget);
    this.desiredFov = this.turntableFov;
    this.desiredRollRad = 0;
  }

  /**
   * Configure sweeping heroic Title Screen orbit around the live 3D city showdown backdrop.
   */
  public setTitleOrbit(
    center: Vec3 = { x: 0, y: 3.1, z: 0 },
    radius = 19.5,
    height = 3.6,
    speed = 0.14,
    fov = 46,
  ): void {
    this.mode = 'title_orbit';
    this.titleCenter.set(center.x, center.y, center.z);
    this.titleRadius = radius;
    this.titleHeight = height;
    this.titleSpeed = speed;
    this.titleFov = fov;
    this.desiredRollRad = 0;
    this.trauma = 0;

    this.computeTitleOrbitPose();
    this.currentEye.copy(this.desiredEye);
    this.currentLookAt.copy(this.desiredLookAt);
    this.currentFov = this.titleFov;
    this.applyCameraTransform();
  }

  public updateTitleOrbit(dt: number): void {
    if (this.mode !== 'title_orbit') return;
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.titleAngle += this.titleSpeed * safeDt;
    this.computeTitleOrbitPose();
    this.dampTowardDesired(safeDt, 4.0);
    this.applyCameraTransform();
  }

  private computeTitleOrbitPose(): void {
    const bob = Math.sin(this.titleAngle * 2.0) * 0.65;
    const x = this.titleCenter.x + Math.sin(this.titleAngle) * this.titleRadius;
    const z = this.titleCenter.z + Math.cos(this.titleAngle) * this.titleRadius;
    this.desiredEye.set(x, Math.max(1.5, this.titleHeight + bob), z);
    this.desiredLookAt.copy(this.titleCenter);
    this.desiredFov = this.titleFov;
    this.desiredRollRad = 0;
  }

  /**
   * Deterministic Showcase Shot Mode: snaps camera immediately to exact world
   * coordinates, lookAt target, FOV, and optional Dutch roll angle (degrees).
   */
  public setFixedShot(eye: Vec3, lookAt: Vec3, fov = 44, rollDeg = 0): void {
    this.mode = 'fixed';
    this.trauma = 0;
    this.currentEye.set(eye.x, eye.y, eye.z);
    this.desiredEye.copy(this.currentEye);
    this.currentLookAt.set(lookAt.x, lookAt.y, lookAt.z);
    this.desiredLookAt.copy(this.currentLookAt);
    this.currentFov = fov;
    this.desiredFov = fov;
    this.currentRollRad = THREE.MathUtils.degToRad(rollDeg);
    this.desiredRollRad = this.currentRollRad;
    this.applyCameraTransform();
  }

  /**
   * Authentic DAMM dynamic lock-on arena camera framing both Titans heroically.
   */
  public updateMatchCamera(
    p1Pos: Vec3,
    p2Pos: Vec3,
    dt: number,
    state: MatchCameraState = {},
  ): void {
    this.mode = 'match';
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.shakeClock += safeDt;

    // Direction from P1 to P2 in horizontal XZ plane
    const dx = p2Pos.x - p1Pos.x;
    const dz = p2Pos.z - p1Pos.z;
    const rawDist = Math.hypot(dx, dz);
    const dist = THREE.MathUtils.clamp(rawDist, 4.2, 46.0);

    // Smooth yaw angle between P1 -> P2 (shortest angular arc prevents flipping!)
    const targetYaw = rawDist > 0.25 ? Math.atan2(dx, dz) : this.smoothedYaw;
    if (!this.hasInitializedMatch) {
      this.smoothedYaw = targetYaw;
    } else {
      let diff = targetYaw - this.smoothedYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const yawLerp = 1 - Math.exp(-3.6 * safeDt);
      this.smoothedYaw += diff * yawLerp;
    }

    const fwdX = Math.sin(this.smoothedYaw);
    const fwdZ = Math.cos(this.smoothedYaw);
    // Right-hand side perpendicular vector
    const sideX = fwdZ;
    const sideZ = -fwdX;

    const avgY = 0.5 * (p1Pos.y + p2Pos.y);
    this.tmpMid.set(
      0.5 * (p1Pos.x + p2Pos.x),
      2.85 + avgY * 0.55,
      0.5 * (p1Pos.z + p2Pos.z),
    );

    const isVictoryOrbit =
      state.phase === 'victory' ||
      state.phase === 'defeat' ||
      state.phase === 'ko_slowmo';

    if (state.beamClashActive) {
      // Dramatic wide 3/4 side shot framing both beaming Titans & the center Clash Orb!
      const clashCenter = state.beamClashPoint ?? this.tmpMid;
      const sideDist = Math.max(15.5, dist * 0.92 + 5.0);
      this.desiredEye.set(
        clashCenter.x + sideX * sideDist - fwdX * 3.5,
        Math.max(2.6, 3.6 + dist * 0.08),
        clashCenter.z + sideZ * sideDist - fwdZ * 3.5,
      );
      this.desiredLookAt.set(clashCenter.x, 3.1 + avgY * 0.35, clashCenter.z);
      this.desiredFov = 46;
      this.desiredRollRad = THREE.MathUtils.degToRad(3.2);
      // Continuous dramatic beam clash rumble
      this.trauma = Math.max(this.trauma, 0.22);
    } else if (isVictoryOrbit) {
      // Majestic low-angle orbit around victorious Titan
      const focusPos = state.winnerSlot === 'cpu' ? p2Pos : p1Pos;
      this.victoryOrbitAngle += safeDt * 0.42;
      const orbitR = 11.8;
      this.desiredEye.set(
        focusPos.x + Math.sin(this.victoryOrbitAngle) * orbitR,
        2.9,
        focusPos.z + Math.cos(this.victoryOrbitAngle) * orbitR,
      );
      this.desiredLookAt.set(focusPos.x, 3.25 + focusPos.y * 0.4, focusPos.z);
      this.desiredFov = 42;
      this.desiredRollRad = 0;
    } else if (state.rageUltimateSlot) {
      // Heroic dramatic zoom & slight Dutch tilt on Rage Ultimate!
      const ultPos = state.rageUltimateSlot === 'player' ? p1Pos : p2Pos;
      const zoomDist = state.modularSplitActive ? 17.5 : 13.8;
      const angleBias = state.rageUltimateSlot === 'player' ? 1 : -1;
      this.desiredEye.set(
        ultPos.x - fwdX * zoomDist * 0.72 * angleBias + sideX * zoomDist * 0.68,
        state.modularSplitActive ? 4.4 : 2.9,
        ultPos.z - fwdZ * zoomDist * 0.72 * angleBias + sideZ * zoomDist * 0.68,
      );
      this.desiredLookAt.set(
        THREE.MathUtils.lerp(ultPos.x, this.tmpMid.x, 0.35),
        3.2 + ultPos.y * 0.45,
        THREE.MathUtils.lerp(ultPos.z, this.tmpMid.z, 0.35),
      );
      this.desiredFov = state.modularSplitActive ? 50 : 43;
      this.desiredRollRad = THREE.MathUtils.degToRad(3.4 * angleBias);
    } else {
      // Standard DAMM Dynamic Lock-On Kaiju Framing:
      // Low-angle diagonal over-the-shoulder / arena view that showcases 55m kaiju scale!
      const grabTighten = state.grabActive ? 0.82 : 1.0;
      const backDist = (9.6 + dist * 0.64) * grabTighten;
      const sideOffset = (5.4 + dist * 0.24) * grabTighten;
      const eyeHeight = THREE.MathUtils.clamp(2.9 + dist * 0.145 + avgY * 0.35, 2.5, 8.6);

      // Anchor slightly closer to P1 so player controls feel crisp & responsive
      const anchorX = THREE.MathUtils.lerp(p1Pos.x, p2Pos.x, 0.38);
      const anchorZ = THREE.MathUtils.lerp(p1Pos.z, p2Pos.z, 0.38);

      this.desiredEye.set(
        anchorX - fwdX * backDist + sideX * sideOffset,
        eyeHeight,
        anchorZ - fwdZ * backDist + sideZ * sideOffset,
      );

      this.desiredLookAt.set(
        THREE.MathUtils.lerp(p1Pos.x, p2Pos.x, 0.52),
        2.75 + avgY * 0.48,
        THREE.MathUtils.lerp(p1Pos.z, p2Pos.z, 0.52),
      );

      this.desiredFov = THREE.MathUtils.clamp(45.5 + dist * 0.16, 44, 53);
      this.desiredRollRad = 0;
    }

    // Non-clipping ground & sky-dome guard
    this.desiredEye.y = Math.max(1.25, this.desiredEye.y);
    const radialDist = Math.hypot(this.desiredEye.x, this.desiredEye.z);
    if (radialDist > 165) {
      const clampScale = 165 / radialDist;
      this.desiredEye.x *= clampScale;
      this.desiredEye.z *= clampScale;
    }

    if (!this.hasInitializedMatch) {
      this.currentEye.copy(this.desiredEye);
      this.currentLookAt.copy(this.desiredLookAt);
      this.currentFov = this.desiredFov;
      this.currentRollRad = this.desiredRollRad;
      this.hasInitializedMatch = true;
    } else {
      const dampSpeed = state.beamClashActive || state.rageUltimateSlot ? 6.2 : 5.4;
      this.dampTowardDesired(safeDt, dampSpeed);
    }

    // Decay trauma smoothly
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - safeDt * 2.15);
    }

    this.applyCameraTransform();
  }

  private dampTowardDesired(dt: number, speed: number): void {
    const alpha = 1 - Math.exp(-speed * dt);
    this.currentEye.lerp(this.desiredEye, alpha);
    this.currentLookAt.lerp(this.desiredLookAt, alpha);
    this.currentFov = THREE.MathUtils.lerp(this.currentFov, this.desiredFov, alpha);
    this.currentRollRad = THREE.MathUtils.lerp(this.currentRollRad, this.desiredRollRad, alpha);
  }

  private applyCameraTransform(): void {
    // Compute trauma positional & roll offsets
    const shake = this.mode === 'fixed' ? 0 : this.trauma * this.trauma;
    const t = this.shakeClock * 38.0;
    const shakeX = shake * 0.65 * (Math.sin(t * 1.13) + 0.5 * Math.cos(t * 2.37));
    const shakeY = shake * 0.52 * (Math.cos(t * 1.41) + 0.5 * Math.sin(t * 2.89));
    const shakeRoll = shake * 0.048 * Math.sin(t * 1.73);

    this.camera.position.set(
      this.currentEye.x + shakeX,
      Math.max(1.05, this.currentEye.y + shakeY),
      this.currentEye.z,
    );

    if (Math.abs(this.camera.fov - this.currentFov) > 0.01) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.up.copy(this.tmpUp);
    this.camera.lookAt(this.currentLookAt);

    const totalRoll = this.currentRollRad + shakeRoll;
    if (Math.abs(totalRoll) > 0.0002) {
      this.camera.rotateZ(totalRoll);
    }

    this.camera.updateMatrixWorld(true);
  }

  /**
   * Camera-relative horizontal forward vector (XZ unit vector) for 8-way arena controls.
   */
  public getForwardXZ(out = new THREE.Vector3()): THREE.Vector3 {
    this.camera.getWorldDirection(this.tmpForward);
    this.tmpForward.y = 0;
    if (this.tmpForward.lengthSq() < 1e-6) {
      return out.set(0, 0, -1);
    }
    return out.copy(this.tmpForward).normalize();
  }

  /**
   * Camera-relative horizontal right vector (XZ unit vector) for 8-way arena controls.
   */
  public getRightXZ(out = new THREE.Vector3()): THREE.Vector3 {
    this.getForwardXZ(this.tmpDir);
    this.tmpRight.crossVectors(this.tmpDir, this.tmpUp);
    if (this.tmpRight.lengthSq() < 1e-6) {
      return out.set(1, 0, 0);
    }
    return out.copy(this.tmpRight).normalize();
  }

  public getCurrentEye(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.currentEye);
  }

  public getCurrentLookAt(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.currentLookAt);
  }
}
