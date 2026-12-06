import type {
  BuildingInstance,
  Difficulty,
  FighterSlot,
  GameMode,
  PickupItem,
  PickupType,
  StageConfig,
  Vec3,
} from '../types/game';
import type { CombatEvent } from './CombatEngine';

export interface ThrownBuildingImpact {
  buildingId: string;
  owner: FighterSlot;
  targetSlot: FighterSlot | null;
  damage: number;
  explosive: boolean;
  position: Vec3;
  velocity: Vec3;
}

export interface FighterBuildingCollisionResult {
  crashed: boolean;
  buildingId: string | null;
  bonusDamage: number;
  explosive: boolean;
  crashPos: Vec3 | null;
  pushOutX: number;
  pushOutZ: number;
}

export interface DestructionFighterCollider {
  slot: FighterSlot;
  position: Vec3;
  radius: number;
  height: number;
  alive: boolean;
}

const THROW_GRAVITY = 24.0;
const COLLAPSE_DURATION_SEC = 0.65;
const PICKUP_LIFETIME_SEC = 34.0;

function getPickupModelPath(type: PickupType): string {
  switch (type) {
    case 'health_cell':
      return 'assets/models/env/pickup_health.glb';
    case 'energy_surge':
      return 'assets/models/env/pickup_energy.glb';
    case 'rage_core':
    case 'aurelia_summon':
    case 'archive_core':
    default:
      return 'assets/models/env/pickup_rage.glb';
  }
}

function getBuildingBaseScore(b: BuildingInstance): number {
  if (b.isLandmark) return 500;
  switch (b.archetype) {
    case 'bldg_skyscraper':
      return 240;
    case 'bldg_office':
    case 'bldg_historic':
      return 160;
    case 'bldg_industrial':
      return 150;
    case 'prop_fuel_silo':
      return 140;
    case 'prop_boulder':
    default:
      return 100;
  }
}

export class DestructionSystem {
  private buildings: BuildingInstance[] = [];
  private pickups: PickupItem[] = [];
  private stage: StageConfig | null = null;
  private difficulty: Difficulty = 'normal';
  private mode: GameMode = 'versus';

  private destroyedCount = 0;
  private totalScore = 0;
  private aureliaDropsSpawned = 0;
  private pickupSeq = 0;
  private periodicDropTimer = 18.0;

  public reset(stage: StageConfig, difficulty: Difficulty, mode: GameMode): void {
    this.stage = stage;
    this.difficulty = difficulty;
    this.mode = mode;
    this.destroyedCount = 0;
    this.totalScore = 0;
    this.aureliaDropsSpawned = 0;
    this.pickupSeq = 0;
    this.pickups = [];
    this.periodicDropTimer = mode === 'rampage' ? 12.0 : difficulty === 'easy' ? 16.0 : 24.0;

    this.buildings = stage.buildings.map((placement) => ({
      ...placement,
      hp: placement.maxHp,
      state: 'intact',
      collapseProgress: 0,
      carriedBy: null,
      thrown: null,
    }));
  }

  public getBuildings(): readonly BuildingInstance[] {
    return this.buildings;
  }

  public getPickups(): readonly PickupItem[] {
    return this.pickups;
  }

  public getBuildingById(id: string): BuildingInstance | undefined {
    return this.buildings.find((b) => b.id === id);
  }

  public getTotalBuildings(): number {
    return this.buildings.length;
  }

  public getDestroyedCount(): number {
    return this.destroyedCount;
  }

  public getDestructionPct(): number {
    if (this.buildings.length === 0) return 0;
    return Math.min(100, Math.round((this.destroyedCount / this.buildings.length) * 100));
  }

  public getTotalScore(): number {
    return this.totalScore;
  }

  /** Used on Stage 7 (Xylar Mothership): intact Shield Pylons empower final boss energy regen. */
  public getRemainingShieldPylons(): number {
    let count = 0;
    for (const b of this.buildings) {
      if (b.id.startsWith('xylar_pylon_') && b.state !== 'collapsing' && b.state !== 'rubble') {
        count++;
      }
    }
    return count;
  }

  public damageBuilding(
    id: string,
    damage: number,
    bySlot: FighterSlot | null,
    events: CombatEvent[],
  ): { collapsed: boolean; explosive: boolean; score: number } {
    const b = this.getBuildingById(id);
    if (!b || b.state === 'collapsing' || b.state === 'rubble' || b.carriedBy !== null) {
      return { collapsed: false, explosive: false, score: 0 };
    }
    if (damage <= 0) {
      return { collapsed: false, explosive: false, score: 0 };
    }

    b.hp = Math.max(0, b.hp - damage);
    const pos: Vec3 = { x: b.x, y: 0, z: b.z };

    if (b.hp <= 0) {
      return this.collapseBuilding(b, bySlot, events);
    }

    const hpRatio = b.maxHp > 0 ? b.hp / b.maxHp : 0;
    if (hpRatio <= 0.5 && b.state === 'intact') {
      b.state = 'damaged';
    }
    events.push({
      type: 'building_damaged',
      buildingId: b.id,
      position: pos,
      hpRatio,
      state: b.state,
      isLandmark: b.isLandmark,
    });
    return { collapsed: false, explosive: false, score: 0 };
  }

  public damageBuildingsInRadius(
    center: Vec3,
    radius: number,
    damage: number,
    bySlot: FighterSlot | null,
    events: CombatEvent[],
    excludeId?: string,
  ): { collapsedCount: number; score: number; explosiveTriggered: boolean } {
    let collapsedCount = 0;
    let score = 0;
    let explosiveTriggered = false;

    for (const b of this.buildings) {
      if (b.id === excludeId) continue;
      if (b.state === 'collapsing' || b.state === 'rubble' || b.carriedBy !== null) continue;
      const dx = b.x - center.x;
      const dz = b.z - center.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= radius + b.footprintRadiusUnits) {
        const falloff = Math.max(0.4, 1 - dist / Math.max(0.1, radius + b.footprintRadiusUnits));
        const res = this.damageBuilding(b.id, damage * falloff, bySlot, events);
        if (res.collapsed) {
          collapsedCount++;
          score += res.score;
          if (res.explosive) explosiveTriggered = true;
        }
      }
    }

    return { collapsedCount, score, explosiveTriggered };
  }

  public damageBuildingsAlongRay(
    origin: Vec3,
    dir: Vec3,
    maxDist: number,
    beamRadius: number,
    damage: number,
    bySlot: FighterSlot | null,
    events: CombatEvent[],
  ): { collapsedCount: number; score: number } {
    const lenXZ = Math.hypot(dir.x, dir.z);
    if (lenXZ < 1e-4) return { collapsedCount: 0, score: 0 };
    const nx = dir.x / lenXZ;
    const nz = dir.z / lenXZ;

    let collapsedCount = 0;
    let score = 0;

    for (const b of this.buildings) {
      if (b.state === 'collapsing' || b.state === 'rubble' || b.carriedBy !== null) continue;
      const rx = b.x - origin.x;
      const rz = b.z - origin.z;
      const proj = rx * nx + rz * nz;
      if (proj < -b.footprintRadiusUnits || proj > maxDist + b.footprintRadiusUnits) continue;

      const clampedProj = Math.max(0, Math.min(maxDist, proj));
      const closestX = origin.x + nx * clampedProj;
      const closestZ = origin.z + nz * clampedProj;
      const perpDist = Math.hypot(b.x - closestX, b.z - closestZ);

      if (perpDist <= beamRadius + b.footprintRadiusUnits * 0.9) {
        const res = this.damageBuilding(b.id, damage, bySlot, events);
        if (res.collapsed) {
          collapsedCount++;
          score += res.score;
        }
      }
    }

    return { collapsedCount, score };
  }

  public findNearestLiftable(position: Vec3, maxRange: number, lifterWeightRank: number): BuildingInstance | null {
    let best: BuildingInstance | null = null;
    let bestDist = Infinity;

    for (const b of this.buildings) {
      if (b.state === 'collapsing' || b.state === 'rubble') continue;
      if (b.carriedBy !== null || b.thrown?.active) continue;

      const canLiftByWeight =
        b.isThrowable || (!b.isLandmark && b.state === 'damaged' && b.heightUnits <= (lifterWeightRank >= 4 ? 8.2 : 6.0));
      if (!canLiftByWeight) continue;

      const dist = Math.hypot(b.x - position.x, b.z - position.z) - b.footprintRadiusUnits * 0.6;
      if (dist <= maxRange && dist < bestDist) {
        bestDist = dist;
        best = b;
      }
    }
    return best;
  }

  public startCarry(buildingId: string, slot: FighterSlot, anchorPos: Vec3): BuildingInstance | null {
    const b = this.getBuildingById(buildingId);
    if (!b || b.state === 'collapsing' || b.state === 'rubble' || b.carriedBy !== null || b.thrown?.active) {
      return null;
    }
    b.carriedBy = slot;
    b.x = anchorPos.x;
    b.z = anchorPos.z;
    return b;
  }

  public updateCarriedPosition(buildingId: string, anchorPos: Vec3): void {
    const b = this.getBuildingById(buildingId);
    if (!b || b.carriedBy === null) return;
    b.x = anchorPos.x;
    b.z = anchorPos.z;
  }

  public releaseCarryAsThrow(
    buildingId: string,
    owner: FighterSlot,
    startPos: Vec3,
    targetPos: Vec3,
    ownerWeightRank: number,
  ): BuildingInstance | null {
    const b = this.getBuildingById(buildingId);
    if (!b || b.carriedBy !== owner) return null;

    b.carriedBy = null;
    const dx = targetPos.x - startPos.x;
    const dz = targetPos.z - startPos.z;
    const distXZ = Math.max(1.5, Math.hypot(dx, dz));

    const speed = 22.0 + ownerWeightRank * 1.4;
    const flightTime = Math.max(0.28, Math.min(1.35, distXZ / speed));
    const vx = dx / flightTime;
    const vz = dz / flightTime;
    const targetY = Math.max(1.6, targetPos.y + 1.8);
    const vy = (targetY - startPos.y + 0.5 * THROW_GRAVITY * flightTime * flightTime) / flightTime;

    const baseDamage = b.isExplosive ? 150 : b.archetype === 'bldg_office' || b.archetype === 'bldg_historic' ? 135 : 115;
    const damage = Math.round(baseDamage + (ownerWeightRank >= 4 ? 15 : 0));

    b.thrown = {
      active: true,
      owner,
      position: { ...startPos },
      velocity: { x: vx, y: Math.min(18.0, Math.max(3.5, vy)), z: vz },
      spin: { x: 4.2, y: 6.5, z: 2.8 },
      damage,
      explosive: Boolean(b.isExplosive),
    };
    b.x = startPos.x;
    b.z = startPos.z;
    return b;
  }

  public shatterCarried(buildingId: string, pos: Vec3, bySlot: FighterSlot | null, events: CombatEvent[]): boolean {
    const b = this.getBuildingById(buildingId);
    if (!b) return false;
    b.carriedBy = null;
    b.x = pos.x;
    b.z = pos.z;
    const res = this.collapseBuilding(b, bySlot, events);
    return res.explosive;
  }

  public checkFighterBuildingCollision(
    fighterPos: Vec3,
    fighterRadius: number,
    fighterVel: Vec3,
    isKnockedBack: boolean,
    attackerSlot: FighterSlot | null,
    events: CombatEvent[],
  ): FighterBuildingCollisionResult {
    let pushOutX = 0;
    let pushOutZ = 0;
    let crashed = false;
    let crashedId: string | null = null;
    let bonusDamage = 0;
    let explosive = false;
    let crashPos: Vec3 | null = null;

    const horizSpeed = Math.hypot(fighterVel.x, fighterVel.z);

    for (const b of this.buildings) {
      if (b.state === 'collapsing' || b.state === 'rubble') continue;
      if (b.carriedBy !== null || b.thrown?.active) continue;
      if (fighterPos.y >= b.heightUnits + 0.5) continue;

      const dx = fighterPos.x - b.x;
      const dz = fighterPos.z - b.z;
      const dist = Math.hypot(dx, dz);
      const minSep = fighterRadius + b.footprintRadiusUnits * 0.85;

      if (dist >= minSep) continue;

      // Launched/knocked-back Titan crashes straight through structures for bonus damage!
      if (isKnockedBack && horizSpeed >= 5.5) {
        const res = this.collapseBuilding(b, attackerSlot, events);
        if (res.collapsed) {
          crashed = true;
          crashedId = b.id;
          const tierBonus = Math.round(Math.min(35, b.maxHp * 0.3));
          bonusDamage += 45 + tierBonus + (res.explosive ? 25 : 0);
          if (res.explosive) explosive = true;
          crashPos = { x: b.x, y: Math.min(2.2, b.heightUnits * 0.4), z: b.z };
          continue;
        }
      }

      // Smooth circle push-out during normal movement
      const overlap = minSep - dist;
      const nx = dist > 1e-4 ? dx / dist : 1;
      const nz = dist > 1e-4 ? dz / dist : 0;
      pushOutX += nx * overlap;
      pushOutZ += nz * overlap;
    }

    return {
      crashed,
      buildingId: crashedId,
      bonusDamage,
      explosive,
      crashPos,
      pushOutX,
      pushOutZ,
    };
  }

  public step(
    dt: number,
    fighters: readonly DestructionFighterCollider[],
    events: CombatEvent[],
  ): ThrownBuildingImpact[] {
    const impacts: ThrownBuildingImpact[] = [];
    const arenaRadius = this.stage?.arenaRadiusUnits ?? 35;

    for (const b of this.buildings) {
      // Advance collapse animation state -> rubble
      if (b.state === 'collapsing') {
        b.collapseProgress = Math.min(1, b.collapseProgress + dt / COLLAPSE_DURATION_SEC);
        if (b.collapseProgress >= 1) {
          b.state = 'rubble';
        }
      }

      // Advance thrown ballistic buildings
      if (b.thrown && b.thrown.active) {
        const t = b.thrown;
        t.velocity.y -= THROW_GRAVITY * dt;
        t.position.x += t.velocity.x * dt;
        t.position.y += t.velocity.y * dt;
        t.position.z += t.velocity.z * dt;
        b.x = t.position.x;
        b.z = t.position.z;
        b.rotationY += t.spin.y * dt;

        let hitFighter: FighterSlot | null = null;
        for (const f of fighters) {
          if (!f.alive || f.slot === t.owner) continue;
          const distXZ = Math.hypot(t.position.x - f.position.x, t.position.z - f.position.z);
          const hitRadius = f.radius + b.footprintRadiusUnits * 0.72;
          const withinY = t.position.y >= f.position.y - 0.5 && t.position.y <= f.position.y + f.height + 1.2;
          if (distXZ <= hitRadius && withinY) {
            hitFighter = f.slot;
            break;
          }
        }

        let hitOtherBuilding = false;
        if (!hitFighter) {
          for (const other of this.buildings) {
            if (other.id === b.id) continue;
            if (other.state === 'collapsing' || other.state === 'rubble' || other.carriedBy !== null) continue;
            const dXZ = Math.hypot(t.position.x - other.x, t.position.z - other.z);
            if (dXZ <= other.footprintRadiusUnits * 0.85 + b.footprintRadiusUnits * 0.65 && t.position.y <= other.heightUnits) {
              hitOtherBuilding = true;
              this.damageBuilding(other.id, t.damage * 0.9, t.owner, events);
              break;
            }
          }
        }

        const outOfArena = Math.hypot(t.position.x, t.position.z) >= arenaRadius - 0.5;
        const hitGround = t.position.y <= 0.55;

        if (hitFighter || hitOtherBuilding || hitGround || outOfArena) {
          const impactPos: Vec3 = {
            x: t.position.x,
            y: Math.max(0.5, t.position.y),
            z: t.position.z,
          };
          const impactVel: Vec3 = { ...t.velocity };
          const owner = t.owner;
          const dmg = t.damage;
          const explosive = t.explosive;

          t.active = false;
          this.collapseBuilding(b, owner, events);

          impacts.push({
            buildingId: b.id,
            owner,
            targetSlot: hitFighter,
            damage: dmg,
            explosive,
            position: impactPos,
            velocity: impactVel,
          });
        }
      }
    }

    // Update pickup lifetimes
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.collected) {
        this.pickups.splice(i, 1);
        continue;
      }
      if (p.type !== 'archive_core') {
        p.lifetimeSec -= dt;
        if (p.lifetimeSec <= 0) {
          this.pickups.splice(i, 1);
        }
      }
    }

    // Periodic supply drops keep arena scrambles exciting
    this.periodicDropTimer -= dt;
    if (this.periodicDropTimer <= 0) {
      const interval = this.mode === 'rampage' ? 14.0 : this.difficulty === 'easy' ? 18.0 : 25.0;
      this.periodicDropTimer = interval;
      if (this.pickups.length < 4 && this.stage) {
        const angle = ((this.pickupSeq * 2.39996) + Math.random() * 0.8) % (Math.PI * 2);
        const radius = this.stage.arenaRadiusUnits * (0.28 + Math.random() * 0.34);
        const roll = Math.random();
        const type: PickupType =
          roll < 0.4 ? 'health_cell' : roll < 0.72 ? 'energy_surge' : 'rage_core';
        this.spawnPickup(
          type,
          { x: Math.cos(angle) * radius, y: 1.0, z: Math.sin(angle) * radius },
          events,
        );
      }
    }

    return impacts;
  }

  public checkPickupCollection(
    slot: FighterSlot,
    position: Vec3,
    radius: number,
    events: CombatEvent[],
  ): PickupItem[] {
    const collected: PickupItem[] = [];
    for (const p of this.pickups) {
      if (p.collected) continue;
      // Only player collects archive_core
      if (p.type === 'archive_core' && slot !== 'player') continue;
      const dist = Math.hypot(p.position.x - position.x, p.position.z - position.z);
      if (dist <= radius + 1.55) {
        p.collected = true;
        collected.push({ ...p, position: { ...p.position } });
        events.push({
          type: 'pickup_collect',
          pickupId: p.id,
          pickupType: p.type,
          slot,
          position: { ...p.position },
        });
      }
    }
    return collected;
  }

  public spawnPickup(type: PickupType, position: Vec3, events: CombatEvent[]): PickupItem {
    this.pickupSeq++;
    const item: PickupItem = {
      id: `pickup_${this.pickupSeq}_${type}`,
      type,
      modelPath: getPickupModelPath(type),
      position: { x: position.x, y: Math.max(0.9, position.y), z: position.z },
      collected: false,
      lifetimeSec: PICKUP_LIFETIME_SEC,
    };
    this.pickups.push(item);
    events.push({
      type: 'pickup_spawn',
      pickupId: item.id,
      pickupType: item.type,
      position: { ...item.position },
    });
    return item;
  }

  private collapseBuilding(
    b: BuildingInstance,
    bySlot: FighterSlot | null,
    events: CombatEvent[],
  ): { collapsed: boolean; explosive: boolean; score: number } {
    if (b.state === 'collapsing' || b.state === 'rubble') {
      return { collapsed: false, explosive: false, score: 0 };
    }

    b.hp = 0;
    b.state = 'collapsing';
    b.collapseProgress = 0;
    b.carriedBy = null;
    if (b.thrown) b.thrown.active = false;

    this.destroyedCount++;
    const scoreAwarded = getBuildingBaseScore(b);
    this.totalScore += scoreAwarded;

    const pos: Vec3 = { x: b.x, y: 0, z: b.z };
    const explosive = Boolean(b.isExplosive);

    events.push({
      type: 'building_collapsed',
      buildingId: b.id,
      position: pos,
      radius: b.footprintRadiusUnits,
      isLandmark: b.isLandmark,
      explosive,
      bySlot,
      scoreAwarded,
    });

    // Explosive props chain-damage neighboring buildings
    if (explosive) {
      this.damageBuildingsInRadius(pos, 5.8, 60, bySlot, events, b.id);
    }

    // Hidden Archive Core drop on Normal/Hard Campaign Landmarks
    if (b.hasArchiveCore && this.mode === 'campaign' && this.difficulty !== 'easy') {
      this.spawnPickup('archive_core', { x: b.x + 1.8, y: 1.1, z: b.z }, events);
    }

    // Standard Power-up Drop
    let dropType: PickupType | null = null;
    if (b.dropType) {
      if (b.dropType === 'aurelia_summon') {
        if (this.aureliaDropsSpawned < 2) {
          this.aureliaDropsSpawned++;
          dropType = 'aurelia_summon';
        } else {
          dropType = 'rage_core';
        }
      } else {
        dropType = b.dropType;
      }
    } else {
      const chance =
        b.isLandmark ? 1.0 : this.mode === 'rampage' ? 0.34 : this.difficulty === 'easy' ? 0.30 : 0.20;
      if (Math.random() < chance) {
        const roll = Math.random();
        dropType = roll < 0.42 ? 'health_cell' : roll < 0.75 ? 'energy_surge' : 'rage_core';
      }
    }

    if (dropType) {
      this.spawnPickup(dropType, { x: b.x, y: 1.0, z: b.z }, events);
    }

    return { collapsed: true, explosive, score: scoreAwarded };
  }
}
