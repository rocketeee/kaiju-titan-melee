import type {
  Difficulty,
  ElementTag,
  FighterSlot,
  GameMode,
  MilitaryUnit,
  MilitaryUnitType,
  MilitaryWaveConfig,
  StageConfig,
  Vec3,
} from '../types/game';
import type { CombatEvent } from './CombatEngine';

export interface MilitaryFighterTarget {
  slot: FighterSlot;
  position: Vec3;
  radius: number;
  height: number;
  grounded: boolean;
  sprinting: boolean;
  alive: boolean;
}

export interface MilitaryHitResult {
  unitId: string;
  unitType: MilitaryUnitType;
  targetSlot: FighterSlot;
  damage: number;
  element: ElementTag;
  chillAmount: number;
  microFlinch: boolean;
  position: Vec3;
}

interface UnitArchetypeSpec {
  modelPath: string;
  maxHp: number;
  speed: number;
  altitude: number;
  preferredRange: number;
  fireIntervalSec: number;
  damage: number;
  element: ElementTag;
  chillAmount: number;
  microFlinch: boolean;
  score: number;
}

const UNIT_SPECS: Record<MilitaryUnitType, UnitArchetypeSpec> = {
  m1t_tank: {
    modelPath: 'assets/models/env/mil_tank.glb',
    maxHp: 22,
    speed: 3.1,
    altitude: 0,
    preferredRange: 13.5,
    fireIntervalSec: 3.2,
    damage: 8,
    element: 'explosive',
    chillAmount: 0,
    microFlinch: false,
    score: 25,
  },
  valkyrie_heli: {
    modelPath: 'assets/models/env/mil_heli.glb',
    maxHp: 18,
    speed: 6.2,
    altitude: 3.6,
    preferredRange: 12.5,
    fireIntervalSec: 2.8,
    damage: 10,
    element: 'explosive',
    chillAmount: 0,
    microFlinch: false,
    score: 35,
  },
  ion_maser: {
    modelPath: 'assets/models/env/mil_maser.glb',
    maxHp: 24,
    speed: 2.8,
    altitude: 0,
    preferredRange: 15.0,
    fireIntervalSec: 3.6,
    damage: 14,
    element: 'electric',
    chillAmount: 0,
    microFlinch: true,
    score: 40,
  },
  cryo_tank: {
    modelPath: 'assets/models/env/mil_tank.glb',
    maxHp: 26,
    speed: 2.9,
    altitude: 0,
    preferredRange: 14.0,
    fireIntervalSec: 2.5,
    damage: 6,
    element: 'cryo',
    chillAmount: 32,
    microFlinch: false,
    score: 45,
  },
  xylar_drone: {
    modelPath: 'assets/models/env/mil_heli.glb',
    maxHp: 20,
    speed: 6.8,
    altitude: 3.2,
    preferredRange: 13.0,
    fireIntervalSec: 2.7,
    damage: 12,
    element: 'electric',
    chillAmount: 0,
    microFlinch: false,
    score: 45,
  },
};

export class MilitarySystem {
  private units: MilitaryUnit[] = [];
  private config: MilitaryWaveConfig | null = null;
  private arenaRadius = 35;
  private mode: GameMode = 'versus';
  private difficulty: Difficulty = 'normal';

  private deployed = false;
  private respawnTimer = 3.0;
  private unitSeq = 0;
  private destroyedCount = 0;
  private totalScore = 0;
  private orbitPhase = 0;

  public reset(stage: StageConfig, difficulty: Difficulty, mode: GameMode): void {
    this.config = stage.military;
    this.arenaRadius = stage.arenaRadiusUnits;
    this.mode = mode;
    this.difficulty = difficulty;
    this.units = [];
    this.deployed = mode === 'rampage';
    this.respawnTimer = mode === 'rampage' ? 1.5 : 4.0;
    this.unitSeq = 0;
    this.destroyedCount = 0;
    this.totalScore = 0;
    this.orbitPhase = 0;
  }

  public getUnits(): readonly MilitaryUnit[] {
    return this.units;
  }

  public getActiveCount(): number {
    let count = 0;
    for (const u of this.units) {
      if (u.alive) count++;
    }
    return count;
  }

  public getDestroyedCount(): number {
    return this.destroyedCount;
  }

  public getTotalScore(): number {
    return this.totalScore;
  }

  public step(
    dt: number,
    cpuHpRatio: number,
    fighters: readonly MilitaryFighterTarget[],
    events: CombatEvent[],
  ): { hits: MilitaryHitResult[]; newlyDeployedAlert: string | null } {
    const hits: MilitaryHitResult[] = [];
    let newlyDeployedAlert: string | null = null;

    const effectiveConfig = this.getEffectiveWaveConfig();
    if (!effectiveConfig || effectiveConfig.maxActiveUnits <= 0 || effectiveConfig.unitTypes.length === 0) {
      return { hits, newlyDeployedAlert };
    }

    this.orbitPhase += dt;

    // Trigger wave deployment once boss drops below threshold (or immediately in Rampage)
    if (!this.deployed && cpuHpRatio <= effectiveConfig.spawnStartBossHpRatio) {
      this.deployed = true;
      this.respawnTimer = 0.25;
      const hasCryo = effectiveConfig.unitTypes.includes('cryo_tank');
      const hasXylar = effectiveConfig.unitTypes.includes('xylar_drone');
      newlyDeployedAlert = hasXylar
        ? 'XYLAR DEFENSE DRONES DEPLOYED!'
        : hasCryo
          ? 'GTDC CRYO-TANKS DEPLOYED!'
          : 'GTDC MILITARY FORCES ENGAGING!';
    }

    // Spawn units up to cap
    if (this.deployed) {
      this.respawnTimer -= dt;
      const aliveCount = this.getActiveCount();
      if (this.respawnTimer <= 0 && aliveCount < effectiveConfig.maxActiveUnits) {
        const spawnBatch = aliveCount === 0 ? Math.min(2, effectiveConfig.maxActiveUnits) : 1;
        for (let i = 0; i < spawnBatch; i++) {
          if (this.getActiveCount() >= effectiveConfig.maxActiveUnits) break;
          this.spawnUnit(effectiveConfig.unitTypes, fighters);
        }
        const respawnScale = this.mode === 'rampage' ? 0.5 : 1.0;
        this.respawnTimer = Math.max(4.0, effectiveConfig.respawnIntervalSec * respawnScale);
      }
    }

    // Update active units
    const dmgScale = this.difficulty === 'easy' ? 0.7 : this.difficulty === 'hard' ? 1.2 : 1.0;

    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      if (!u.alive) {
        this.units.splice(i, 1);
        continue;
      }

      const spec = UNIT_SPECS[u.type];

      // Check stomp crush by grounded Titans on ground units!
      let stomped = false;
      for (const f of fighters) {
        if (!f.alive) continue;
        const distXZ = Math.hypot(u.position.x - f.position.x, u.position.z - f.position.z);
        const stompRadius = f.radius + 1.35;
        const canStomp =
          spec.altitude <= 0.5
            ? f.grounded && distXZ <= stompRadius
            : distXZ <= stompRadius && Math.abs(f.position.y + f.height * 0.5 - u.position.y) <= 2.4;
        if (canStomp) {
          this.destroyUnit(u, f.slot, events);
          stomped = true;
          break;
        }
      }
      if (stomped) {
        this.units.splice(i, 1);
        continue;
      }

      // Select target fighter (in Rampage bias toward player, else nearest alive Titan)
      const target = this.pickTarget(u, fighters);
      if (!target) continue;
      u.targetSlot = target.slot;

      const dx = target.position.x - u.position.x;
      const dz = target.position.z - u.position.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      u.yaw = Math.atan2(dx, dz);

      // Advance toward preferred standoff distance (or strafe/orbit if airborne)
      if (dist > spec.preferredRange + 1.5) {
        u.position.x += (dx / dist) * spec.speed * dt;
        u.position.z += (dz / dist) * spec.speed * dt;
      } else if (dist < spec.preferredRange * 0.6) {
        // Back off cautiously
        u.position.x -= (dx / dist) * spec.speed * 0.65 * dt;
        u.position.z -= (dz / dist) * spec.speed * 0.65 * dt;
      } else if (spec.altitude > 0) {
        // Aerial circle strafe around target
        const dirSign = (i % 2 === 0 ? 1 : -1);
        const tangentX = (-dz / dist) * dirSign;
        const tangentZ = (dx / dist) * dirSign;
        u.position.x += tangentX * spec.speed * 0.72 * dt;
        u.position.z += tangentZ * spec.speed * 0.72 * dt;
      }

      if (spec.altitude > 0) {
        u.position.y = spec.altitude + Math.sin(this.orbitPhase * 2.2 + i * 1.3) * 0.35;
      } else {
        u.position.y = 0;
      }

      // Keep inside arena bounds
      const rad = Math.hypot(u.position.x, u.position.z);
      const maxR = this.arenaRadius - 1.5;
      if (rad > maxR) {
        u.position.x = (u.position.x / rad) * maxR;
        u.position.z = (u.position.z / rad) * maxR;
      }

      // Fire harass volley on cooldown when in range
      u.fireCooldown -= dt;
      if (u.fireCooldown <= 0 && dist <= spec.preferredRange + 7.5) {
        u.fireCooldown = spec.fireIntervalSec * (0.85 + Math.random() * 0.35);
        const origin: Vec3 = {
          x: u.position.x,
          y: u.position.y + (spec.altitude > 0 ? 0.2 : 0.75),
          z: u.position.z,
        };
        const hitPos: Vec3 = {
          x: target.position.x,
          y: target.position.y + target.height * 0.45,
          z: target.position.z,
        };
        events.push({
          type: 'military_fire',
          unitId: u.id,
          unitType: u.type,
          origin,
          target: hitPos,
          targetSlot: target.slot,
          element: spec.element,
        });

        // Fast-moving/sprinting or airborne targets dodge some tank shells
        const evadeChance = target.sprinting ? 0.35 : 0.12;
        if (Math.random() > evadeChance) {
          hits.push({
            unitId: u.id,
            unitType: u.type,
            targetSlot: target.slot,
            damage: Math.max(1, Math.round(spec.damage * dmgScale)),
            element: spec.element,
            chillAmount: spec.chillAmount,
            microFlinch: spec.microFlinch,
            position: hitPos,
          });
        }
      }
    }

    return { hits, newlyDeployedAlert };
  }

  public damageUnitsInRadius(
    center: Vec3,
    radius: number,
    damage: number,
    bySlot: FighterSlot | null,
    events: CombatEvent[],
    includeAir = true,
  ): { destroyedCount: number; score: number; xylarDronesDestroyed: number } {
    let destroyed = 0;
    let score = 0;
    let xylarDronesDestroyed = 0;

    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      if (!u.alive) continue;
      if (!includeAir && u.altitudeUnits > 1.5) continue;
      const distXZ = Math.hypot(u.position.x - center.x, u.position.z - center.z);
      if (distXZ <= radius + 1.1) {
        u.hp -= damage;
        if (u.hp <= 0) {
          const pts = this.destroyUnit(u, bySlot, events);
          destroyed++;
          score += pts;
          if (u.type === 'xylar_drone') xylarDronesDestroyed++;
          this.units.splice(i, 1);
        }
      }
    }

    return { destroyedCount: destroyed, score, xylarDronesDestroyed };
  }

  public damageUnitsAlongRay(
    origin: Vec3,
    dir: Vec3,
    maxDist: number,
    beamRadius: number,
    damage: number,
    bySlot: FighterSlot | null,
    events: CombatEvent[],
  ): { destroyedCount: number; score: number; xylarDronesDestroyed: number } {
    const lenXZ = Math.hypot(dir.x, dir.z);
    if (lenXZ < 1e-4) return { destroyedCount: 0, score: 0, xylarDronesDestroyed: 0 };
    const nx = dir.x / lenXZ;
    const nz = dir.z / lenXZ;

    let destroyed = 0;
    let score = 0;
    let xylarDronesDestroyed = 0;

    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      if (!u.alive) continue;
      const rx = u.position.x - origin.x;
      const rz = u.position.z - origin.z;
      const proj = rx * nx + rz * nz;
      if (proj < -1.0 || proj > maxDist + 1.0) continue;

      const clampedProj = Math.max(0, Math.min(maxDist, proj));
      const closestX = origin.x + nx * clampedProj;
      const closestZ = origin.z + nz * clampedProj;
      const perpDist = Math.hypot(u.position.x - closestX, u.position.z - closestZ);

      if (perpDist <= beamRadius + 1.5) {
        u.hp -= damage;
        if (u.hp <= 0) {
          const pts = this.destroyUnit(u, bySlot, events);
          destroyed++;
          score += pts;
          if (u.type === 'xylar_drone') xylarDronesDestroyed++;
          this.units.splice(i, 1);
        }
      }
    }

    return { destroyedCount: destroyed, score, xylarDronesDestroyed };
  }

  private getEffectiveWaveConfig(): MilitaryWaveConfig | null {
    if (!this.config) return null;
    if (this.mode === 'rampage') {
      const unitTypes: MilitaryUnitType[] =
        this.config.unitTypes.length > 0
          ? this.config.unitTypes
          : ['m1t_tank', 'valkyrie_heli', 'ion_maser'];
      return {
        maxActiveUnits: Math.max(4, Math.min(6, this.config.maxActiveUnits + 2)),
        spawnStartBossHpRatio: 1.0,
        respawnIntervalSec: 8,
        unitTypes,
      };
    }
    return this.config;
  }

  private spawnUnit(unitTypes: readonly MilitaryUnitType[], fighters: readonly MilitaryFighterTarget[]): void {
    const type = unitTypes[this.unitSeq % unitTypes.length];
    const spec = UNIT_SPECS[type];
    this.unitSeq++;

    const angle = (this.unitSeq * 2.13 + Math.random() * 0.9) % (Math.PI * 2);
    const spawnDist = this.arenaRadius - 2.2;
    const x = Math.cos(angle) * spawnDist;
    const z = Math.sin(angle) * spawnDist;

    const firstAlive = fighters.find((f) => f.alive);
    const targetSlot: FighterSlot = firstAlive ? firstAlive.slot : 'player';

    this.units.push({
      id: `mil_${this.unitSeq}_${type}`,
      type,
      modelPath: spec.modelPath,
      position: { x, y: spec.altitude, z },
      yaw: Math.atan2(-x, -z),
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      alive: true,
      targetSlot,
      fireCooldown: 1.5 + Math.random() * 1.6,
      altitudeUnits: spec.altitude,
    });
  }

  private pickTarget(
    u: MilitaryUnit,
    fighters: readonly MilitaryFighterTarget[],
  ): MilitaryFighterTarget | null {
    const alive = fighters.filter((f) => f.alive);
    if (alive.length === 0) return null;
    if (this.mode === 'rampage') {
      const player = alive.find((f) => f.slot === 'player');
      if (player) return player;
    }

    let closest = alive[0];
    let bestDist = Infinity;
    for (const f of alive) {
      const d = Math.hypot(f.position.x - u.position.x, f.position.z - u.position.z);
      if (d < bestDist) {
        bestDist = d;
        closest = f;
      }
    }
    return closest;
  }

  private destroyUnit(u: MilitaryUnit, bySlot: FighterSlot | null, events: CombatEvent[]): number {
    if (!u.alive) return 0;
    u.alive = false;
    u.hp = 0;
    const spec = UNIT_SPECS[u.type];
    this.destroyedCount++;
    this.totalScore += spec.score;

    events.push({
      type: 'military_destroyed',
      unitId: u.id,
      unitType: u.type,
      position: { ...u.position },
      bySlot,
      scoreAwarded: spec.score,
    });
    return spec.score;
  }
}
