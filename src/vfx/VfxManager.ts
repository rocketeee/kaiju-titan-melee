import * as THREE from 'three';
import type { BeamStyle, DamageType, TitanId, Vec3 } from '../types/game';
import { BeamRenderer, parseColorHex, resolveBeamStyle, type VfxBeamStyle } from './BeamRenderer';
import { ParticleSystem } from './ParticleSystem';

interface ActiveBeamSparkTracker {
  active: boolean;
  target: THREE.Vector3;
  colorHex: number;
  accum: number;
}

/**
 * Unified Real-Time VFX Facade for KAIJU: TITAN MELEE.
 * Owns 4-layer volumetric beams (BeamRenderer) and zero-GC GPU particles/debris (ParticleSystem).
 */
export class VfxManager {
  public readonly beams: BeamRenderer;
  public readonly particles: ParticleSystem;

  private readonly activeBeamTrackers = new Map<string, ActiveBeamSparkTracker>();
  private quadActive = false;
  private quadTarget = new THREE.Vector3();
  private quadColorHex = 0xffd447;
  private quadSparkAccum = 0;

  private clashActive = false;
  private clashPos = new THREE.Vector3();
  private clashColorA = 0x38e4ff;
  private clashColorB = 0xffd447;
  private clashSparkAccum = 0;

  constructor(scene: THREE.Scene) {
    this.beams = new BeamRenderer(scene);
    this.particles = new ParticleSystem(scene);
  }

  /**
   * Advances all volumetric beams, clash orbs, pooled GPU particles, concrete rubble,
   * shockwave rings, slash arcs, maser bolts, and Rage auras.
   */
  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.beams.update(safeDt);
    this.particles.update(safeDt);

    // Emit crisp sizzling plasma sparks at active beam impact points (suppressed during Beam Clash)
    if (!this.clashActive) {
      this.activeBeamTrackers.forEach((tracker) => {
        if (!tracker.active) return;
        tracker.accum += safeDt;
        if (tracker.accum >= 0.13) {
          tracker.accum %= 0.13;
          this.particles.spawnShockwave(tracker.target, tracker.colorHex, 1.75, {
            tilted: true,
            life: 0.18,
            thickness: 0.22,
          });
        }
      });
    }

    // Emit crisp golden plasma sparks at Aureus-07 Quad-Module convergence point (no fireball stack whiteout)
    if (this.quadActive) {
      this.quadSparkAccum += safeDt;
      if (this.quadSparkAccum >= 0.18) {
        this.quadSparkAccum %= 0.18;
        this.particles.spawnShockwave(this.quadTarget, this.quadColorHex, 3.0, {
          tilted: true,
          life: 0.24,
          thickness: 0.2,
        });
        this.particles.spawnBlockSpark(this.quadTarget, false);
      }
    }

    // Emit opposing shockwave pulses around Beam Clash Singularity without whiteout flash stacking
    if (this.clashActive) {
      this.clashSparkAccum += safeDt;
      if (this.clashSparkAccum >= 0.2) {
        this.clashSparkAccum %= 0.2;
        const col = Math.random() > 0.5 ? this.clashColorA : this.clashColorB;
        this.particles.spawnShockwave(this.clashPos, col, 3.6, {
          tilted: true,
          life: 0.26,
          thickness: 0.18,
        });
      }
    }
  }

  /**
   * Activates, updates, or deactivates a 4-layer custom GLSL kaiju beam.
   */
  public setBeam(
    id: string,
    active: boolean,
    origin?: THREE.Vector3 | Vec3,
    target?: THREE.Vector3 | Vec3,
    colorHex?: number | string,
    style?: VfxBeamStyle | BeamStyle | TitanId
  ): void {
    const resolvedStyle = style ? resolveBeamStyle(style) : undefined;
    this.beams.setBeam(id, active, origin, target, colorHex, resolvedStyle);

    let tracker = this.activeBeamTrackers.get(id);
    if (!tracker) {
      if (!active) return;
      tracker = {
        active: false,
        target: new THREE.Vector3(),
        colorHex: 0x38e4ff,
        accum: 0,
      };
      this.activeBeamTrackers.set(id, tracker);
    }

    const wasActive = tracker.active;
    tracker.active = active;
    if (active) {
      if (target) tracker.target.set(target.x, target.y, target.z);
      if (colorHex !== undefined) tracker.colorHex = parseColorHex(colorHex, tracker.colorHex);
      if (!wasActive && target) {
        this.particles.spawnHitBurst(target, 'energy', false);
      }
    }
  }

  /**
   * Aureus-07 (King Joe) 4-Pod Convergent Multi-Beam Separation Barrage.
   */
  public setQuadBarrageBeams(
    active: boolean,
    origins: Array<THREE.Vector3 | Vec3>,
    target: THREE.Vector3 | Vec3,
    colorHex: number | string = 0xffd447
  ): void {
    const wasActive = this.quadActive;
    this.quadActive = active;
    this.quadColorHex = parseColorHex(colorHex, 0xffd447);
    this.quadTarget.set(target.x, target.y, target.z);

    this.beams.setQuadBarrageBeams(active, origins, target, this.quadColorHex);

    if (active && !wasActive) {
      this.particles.spawnShockwave(target, this.quadColorHex, 3.8, {
        tilted: true,
        life: 0.34,
        thickness: 0.22,
      });
      this.particles.spawnBlockSpark(target, false);
    }
  }

  /**
   * Blazing multi-ring colliding plasma orb between two opposing kaiju beams.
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
    this.clashColorA = parseColorHex(colorA, 0x38e4ff);
    this.clashColorB = parseColorHex(colorB, 0xffd447);
    if (pos) {
      this.clashPos.set(pos.x, pos.y, pos.z);
    }

    this.beams.setBeamClash(active, pos, this.clashColorA, this.clashColorB, balance);

    if (active && !wasActive && pos) {
      this.particles.spawnShockwave(pos, this.clashColorA, 4.6, { tilted: true, life: 0.34 });
    }
  }

  /**
   * Color-coded hit impact burst:
   * - blunt: white/gold impact starburst + shockwave ring
   * - edged: crimson slash arcs + spark shower
   * - energy: cyan/violet plasma burst
   */
  public spawnHitBurst(pos: THREE.Vector3 | Vec3, damageType: DamageType, heavy = false): void {
    this.particles.spawnHitBurst(pos, damageType, heavy);
  }

  /**
   * Skyscraper demolition rubble, billowing concrete dust, rising smoke pillar & fire embers.
   */
  public spawnBuildingCollapse(pos: THREE.Vector3 | Vec3, radius = 3.2): void {
    this.particles.spawnBuildingCollapse(pos, radius);
  }

  /**
   * Masonry fracture dust + concrete chips when a building becomes damaged.
   */
  public spawnBuildingDamage(pos: THREE.Vector3 | Vec3, radius = 2.2): void {
    this.particles.spawnBuildingDamage(pos, radius);
  }

  /**
   * Expanding HDR ground shockwave ring for heavy slams, knockdowns, and Ultimates.
   */
  public spawnShockwave(pos: THREE.Vector3 | Vec3, colorHex: number | string, maxRadius = 6.5): void {
    this.particles.spawnShockwave(pos, colorHex, maxRadius);
  }

  /**
   * Fiery explosion fireball + smoke plume + flying sparks + shockwave + light flash.
   */
  public spawnExplosion(
    pos: THREE.Vector3 | Vec3,
    scale = 1.0,
    colorHex: number | string = 0xff6b22
  ): void {
    this.particles.spawnExplosion(pos, scale, colorHex);
  }

  /**
   * Ankle-height stomp dust clouds & pebbles on kaiju footsteps.
   */
  public spawnFootstepDust(pos: THREE.Vector3 | Vec3): void {
    this.particles.spawnFootstepDust(pos);
  }

  /**
   * Dramatic Rage activation flame pillar & double shockwave eruption.
   */
  public spawnRageBurst(pos: THREE.Vector3 | Vec3, colorHex: number | string): void {
    this.particles.spawnRageBurst(pos, colorHex);
  }

  /**
   * Continuous flaming/plasma Rage Mode aura wrapping an enraged Titan.
   */
  public setRageAura(
    id: string,
    active: boolean,
    pos?: THREE.Vector3 | Vec3,
    colorHex: number | string = 0xff8822,
    radius = 2.0
  ): void {
    this.particles.setRageAura(id, active, pos, colorHex, radius);
  }

  /**
   * Crackling cyan lightning bolt fired by GTDC Ion Maser vehicles.
   */
  public spawnMaserBolt(
    origin: THREE.Vector3 | Vec3,
    target: THREE.Vector3 | Vec3,
    colorHex: number | string = 0x28f0ff
  ): void {
    this.particles.spawnMaserBolt(origin, target, colorHex);
  }

  /**
   * Rocket exhaust glow & smoke contrail for military missiles / Aegis-Mech micro-missiles.
   */
  public spawnMissileTrail(pos: THREE.Vector3 | Vec3): void {
    this.particles.spawnMissileTrail(pos);
  }

  /**
   * Deflection sparks on guard block or blinding cyan shockwave on Perfect Parry.
   */
  public spawnBlockSpark(pos: THREE.Vector3 | Vec3, isParry = false): void {
    this.particles.spawnBlockSpark(pos, isParry);
  }

  /**
   * Rising glowing aura burst on collecting a power-up orb.
   */
  public spawnPickupCollect(pos: THREE.Vector3 | Vec3, colorHex: number | string = 0x38ff9c): void {
    this.particles.spawnPickupCollect(pos, colorHex);
  }

  /**
   * Clears all live beams, clashes, particles, rubble, shockwaves, and auras.
   */
  public clearAll(): void {
    this.beams.clearAll();
    this.particles.clearAll();
    this.activeBeamTrackers.forEach((t) => {
      t.active = false;
      t.accum = 0;
    });
    this.quadActive = false;
    this.quadSparkAccum = 0;
    this.clashActive = false;
    this.clashSparkAccum = 0;
  }

  /**
   * Releases all GPU buffers, geometries, shaders, and scene nodes.
   */
  public dispose(): void {
    this.clearAll();
    this.beams.dispose();
    this.particles.dispose();
    this.activeBeamTrackers.clear();
  }
}
