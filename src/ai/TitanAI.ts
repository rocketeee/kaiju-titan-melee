import type {
  BeamClashState,
  BuildingInstance,
  Difficulty,
  FighterState,
  GameMode,
  InputState,
  PickupItem,
  StageConfig,
  TitanConfig,
} from '../types/game';

export interface TitanAIContext {
  dt: number;
  self: FighterState;
  opponent: FighterState;
  selfConfig: TitanConfig;
  opponentConfig: TitanConfig;
  buildings: readonly BuildingInstance[];
  pickups: readonly PickupItem[];
  beamClash: BeamClashState;
  stage: StageConfig;
  mode: GameMode;
}

interface TierProfile {
  aggression: number;
  reactionSec: number;
  comboFollowChance: number;
  heavyChance: number;
  blockChance: number;
  parryChance: number;
  dodgeChance: number;
  beamChance: number;
  beamClashTriggerChance: number;
  throwBuildingChance: number;
  pickupSeekPriority: number;
  rageUltDelaySec: number;
  clashTapRatePerSec: number;
}

function createNeutralInput(): InputState {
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

function buildTierProfile(tier: number, difficulty: Difficulty): TierProfile {
  const clampedTier = Math.max(1, Math.min(7, Math.round(tier)));
  const t = (clampedTier - 1) / 6; // 0..1

  const diffAgg = difficulty === 'easy' ? 0.72 : difficulty === 'hard' ? 1.2 : 1.0;
  const diffReact = difficulty === 'easy' ? 1.45 : difficulty === 'hard' ? 0.72 : 1.0;
  const diffParryBase = difficulty === 'easy' ? 0.05 : difficulty === 'hard' ? 0.3 : 0.15;
  const diffClash = difficulty === 'easy' ? 0.78 : difficulty === 'hard' ? 1.24 : 1.0;

  return {
    aggression: Math.min(0.96, (0.38 + t * 0.52) * diffAgg),
    reactionSec: Math.max(0.08, (0.42 - t * 0.28) * diffReact),
    comboFollowChance: Math.min(0.95, 0.35 + t * 0.58),
    heavyChance: Math.min(0.7, 0.22 + t * 0.36),
    blockChance: Math.min(0.82, (0.18 + t * 0.54) * diffAgg),
    parryChance: Math.min(0.45, diffParryBase * (0.5 + t * 0.85)),
    dodgeChance: Math.min(0.65, 0.12 + t * 0.42),
    beamChance: Math.min(0.75, 0.22 + t * 0.44),
    beamClashTriggerChance: Math.min(0.9, 0.25 + t * 0.6),
    throwBuildingChance: Math.min(0.72, 0.16 + t * 0.48),
    pickupSeekPriority: 0.45 + t * 0.5,
    rageUltDelaySec: Math.max(0.35, 1.8 - t * 1.25),
    clashTapRatePerSec: (3.2 + t * 4.4) * diffClash,
  };
}

type AITactic =
  | 'engage'
  | 'strafe'
  | 'retreat'
  | 'seek_pickup'
  | 'seek_building'
  | 'beam_duel'
  | 'flight_harass';

export class TitanAI {
  private tier: number;
  private difficulty: Difficulty;
  private profile: TierProfile;

  private tactic: AITactic = 'engage';
  private tacticTimer = 0.6;
  private decisionCooldown = 0.2;
  private strafeSign = 1;

  private beamHoldTimer = 0;
  private blockHoldTimer = 0;
  private flyHoldTimer = 0;
  private clashTapAccum = 0;
  private rageReadyElapsed = 0;
  private targetBuildingId: string | null = null;
  private targetPickupId: string | null = null;

  private comboQueue: Array<'light' | 'heavy' | 'grab'> = [];
  private comboDelayTimer = 0;
  private lastThreatActionId = '';

  constructor(aiTier = 3, difficulty: Difficulty = 'normal') {
    this.tier = Math.max(1, Math.min(7, Math.round(aiTier)));
    this.difficulty = difficulty;
    this.profile = buildTierProfile(this.tier, this.difficulty);
  }

  public configure(aiTier: number, difficulty: Difficulty): void {
    this.tier = Math.max(1, Math.min(7, Math.round(aiTier)));
    this.difficulty = difficulty;
    this.profile = buildTierProfile(this.tier, this.difficulty);
    this.reset();
  }

  public reset(): void {
    this.tactic = 'engage';
    this.tacticTimer = 0.4;
    this.decisionCooldown = 0.15;
    this.strafeSign = Math.random() < 0.5 ? 1 : -1;
    this.beamHoldTimer = 0;
    this.blockHoldTimer = 0;
    this.flyHoldTimer = 0;
    this.clashTapAccum = 0;
    this.rageReadyElapsed = 0;
    this.targetBuildingId = null;
    this.targetPickupId = null;
    this.comboQueue = [];
    this.comboDelayTimer = 0;
    this.lastThreatActionId = '';
  }

  public getTier(): number {
    return this.tier;
  }

  public getDifficulty(): Difficulty {
    return this.difficulty;
  }

  public getClashPowerRate(): number {
    return this.profile.clashTapRatePerSec;
  }

  public update(ctx: TitanAIContext): InputState {
    const input = createNeutralInput();
    const { dt, self, opponent, selfConfig, opponentConfig, buildings, pickups, beamClash } = ctx;

    // 1. Beam Clash rapid tapping
    if (beamClash.active || self.action === 'beam_clash') {
      input.beamHeld = true;
      this.clashTapAccum += this.profile.clashTapRatePerSec * dt;
      if (this.clashTapAccum >= 1) {
        this.clashTapAccum -= 1;
        input.beamPressed = true;
      }
      return input;
    }

    // 2. Frozen breakout mash
    if (self.action === 'frozen') {
      this.decisionCooldown -= dt;
      if (this.decisionCooldown <= 0) {
        input.lightPressed = true;
        this.decisionCooldown = Math.max(0.12, this.profile.reactionSec * 0.7);
      }
      return input;
    }

    // 3. Wakeup sweep from Knockdown
    if (self.action === 'knockdown') {
      const dist = Math.hypot(opponent.position.x - self.position.x, opponent.position.z - self.position.z);
      if (dist < 6.2 && Math.random() < this.profile.aggression * dt * 2.4) {
        input.lightPressed = true;
      }
      return input;
    }

    // 4. Holding grappled opponent -> execute slam or throw quickly
    if (self.action === 'grab_hold') {
      this.decisionCooldown -= dt;
      if (this.decisionCooldown <= 0) {
        if (Math.random() < 0.55) {
          input.heavyPressed = true;
        } else {
          input.grabPressed = true;
        }
        this.decisionCooldown = 0.25;
      }
      return input;
    }

    // 5. Carrying a building -> aim & hurl at opponent!
    if (self.carryingBuildingId !== null) {
      this.steerToward(input, self.position.x, self.position.z, opponent.position.x, opponent.position.z, false);
      this.decisionCooldown -= dt;
      if (this.decisionCooldown <= 0) {
        input.grabPressed = true;
        this.decisionCooldown = 0.35;
      }
      return input;
    }

    // 6. Currently firing/charging sustained beam -> steer gently toward target
    if (this.beamHoldTimer > 0 && (self.action === 'beam_charge' || self.action === 'beam_fire')) {
      this.beamHoldTimer -= dt;
      input.beamHeld = this.beamHoldTimer > 0 && self.energy > 10;
      const toOppX = opponent.position.x - self.position.x;
      const toOppZ = opponent.position.z - self.position.z;
      const desiredYaw = Math.atan2(toOppX, toOppZ);
      const diff = normalizeAngle(desiredYaw - self.facingYaw);
      input.moveX = Math.max(-1, Math.min(1, -diff * 2.2));
      return input;
    }

    // 7. Active hold-block timer
    if (this.blockHoldTimer > 0) {
      this.blockHoldTimer -= dt;
      input.blockHeld = true;
      return input;
    }

    const dx = opponent.position.x - self.position.x;
    const dz = opponent.position.z - self.position.z;
    const dist = Math.hypot(dx, dz);
    const meleeRange = selfConfig.colliderRadiusUnits + opponentConfig.colliderRadiusUnits + 2.15;

    // 8. Rage Ultimate trigger when Rage is ready!
    if (self.rage >= 100 || self.rageActiveTimer > 0) {
      this.rageReadyElapsed += dt;
      const ultRange = Math.max(7.5, selfConfig.rageUltimate.radiusUnits * 0.95);
      if (
        this.rageReadyElapsed >= this.profile.rageUltDelaySec &&
        dist <= ultRange &&
        self.grounded &&
        opponent.invulnerableTimer <= 0
      ) {
        input.rageUltPressed = true;
        this.rageReadyElapsed = 0;
        this.comboQueue = [];
        return input;
      }
    } else {
      this.rageReadyElapsed = 0;
    }

    // 9. Counter-beam to spark dramatic Beam Clashes!
    if (
      (opponent.action === 'beam_charge' || opponent.action === 'beam_fire') &&
      self.energy >= 28 &&
      self.energyOverheatTimer <= 0 &&
      dist >= 7.0 &&
      dist <= selfConfig.beam.beamRangeUnits * 0.92
    ) {
      const threatKey = `beam_${opponent.action}_${Math.floor(opponent.moveElapsedMs / 350)}`;
      if (threatKey !== this.lastThreatActionId) {
        this.lastThreatActionId = threatKey;
        if (Math.random() < this.profile.beamClashTriggerChance) {
          input.beamPressed = true;
          input.beamHeld = true;
          this.beamHoldTimer = 1.8;
          return input;
        } else if (self.dodgeCooldownTimer <= 0 && Math.random() < this.profile.dodgeChance) {
          input.blockPressed = true;
          input.moveX = this.strafeSign;
          return input;
        } else if (Math.random() < this.profile.blockChance) {
          input.blockPressed = true;
          input.blockHeld = true;
          this.blockHoldTimer = 0.65;
          return input;
        }
      }
    }

    // 10. Defensive reaction to opponent melee attacks
    if (opponent.action === 'attack' && dist <= meleeRange + 2.4 && self.grounded && self.action !== 'attack') {
      const threatKey = `atk_${opponent.activeMoveId ?? 'x'}_${Math.floor(opponent.moveElapsedMs / 180)}`;
      if (threatKey !== this.lastThreatActionId) {
        this.lastThreatActionId = threatKey;
        const roll = Math.random();
        if (roll < this.profile.parryChance) {
          // Crisp tap for Perfect Parry!
          input.blockPressed = true;
          input.blockHeld = false;
          return input;
        } else if (roll < this.profile.parryChance + this.profile.dodgeChance && self.dodgeCooldownTimer <= 0) {
          input.blockPressed = true;
          input.moveX = this.strafeSign;
          return input;
        } else if (roll < this.profile.parryChance + this.profile.dodgeChance + this.profile.blockChance) {
          input.blockPressed = true;
          input.blockHeld = true;
          this.blockHoldTimer = 0.45 + Math.random() * 0.35;
          return input;
        }
      }
    }

    // 11. Continue queued combo chain
    if (this.comboQueue.length > 0) {
      this.comboDelayTimer -= dt;
      if (this.comboDelayTimer <= 0) {
        const nextAction = this.comboQueue.shift();
        this.comboDelayTimer = 0.16;
        if (nextAction === 'light') input.lightPressed = true;
        else if (nextAction === 'heavy') input.heavyPressed = true;
        else if (nextAction === 'grab') input.grabPressed = true;
        this.steerToward(input, self.position.x, self.position.z, opponent.position.x, opponent.position.z, false);
        return input;
      }
    }

    // 12. Periodic high-level tactical re-evaluation
    this.tacticTimer -= dt;
    if (this.tacticTimer <= 0) {
      this.chooseTactic(ctx, dist, meleeRange);
    }

    // 13. Execute active tactic movement & actions
    this.decisionCooldown -= dt;

    if (this.tactic === 'seek_pickup') {
      const pickup = pickups.find((p) => p.id === this.targetPickupId && !p.collected);
      if (!pickup) {
        this.tactic = 'engage';
      } else {
        this.steerToward(input, self.position.x, self.position.z, pickup.position.x, pickup.position.z, true);
        return input;
      }
    }

    if (this.tactic === 'seek_building') {
      const bldg = buildings.find(
        (b) =>
          b.id === this.targetBuildingId &&
          b.state !== 'collapsing' &&
          b.state !== 'rubble' &&
          b.carriedBy === null &&
          !b.thrown?.active,
      );
      if (!bldg || dist < meleeRange * 0.9) {
        this.tactic = 'engage';
      } else {
        const dBldg = Math.hypot(bldg.x - self.position.x, bldg.z - self.position.z) - bldg.footprintRadiusUnits * 0.6;
        this.steerToward(input, self.position.x, self.position.z, bldg.x, bldg.z, dBldg > 5.0);
        if (dBldg <= 3.6 && this.decisionCooldown <= 0) {
          input.grabPressed = true;
          this.decisionCooldown = 0.35;
        }
        return input;
      }
    }

    if (this.tactic === 'flight_harass' && selfConfig.canFly && self.energy > 28) {
      this.flyHoldTimer = Math.max(0, this.flyHoldTimer - dt);
      if (self.grounded) {
        input.jumpPressed = true;
        input.jumpHeld = true;
        this.flyHoldTimer = 1.6;
      } else if (this.flyHoldTimer > 0) {
        input.jumpHeld = true;
        this.steerToward(input, self.position.x, self.position.z, opponent.position.x, opponent.position.z, false);
        if (dist <= 7.5 && this.decisionCooldown <= 0) {
          input.heavyPressed = true; // Aerial dive attack!
          this.flyHoldTimer = 0;
          this.decisionCooldown = 0.55;
        } else if (dist > 9.5 && dist < 24 && this.decisionCooldown <= 0 && self.energy >= selfConfig.beam.tapCost) {
          input.beamPressed = true;
          this.decisionCooldown = 0.75;
        }
      } else {
        this.tactic = 'engage';
      }
      return input;
    }

    if (this.tactic === 'beam_duel') {
      if (self.energy >= 24 && self.energyOverheatTimer <= 0 && dist >= 7.5 && dist <= selfConfig.beam.beamRangeUnits) {
        if (this.decisionCooldown <= 0) {
          if (Math.random() < 0.62) {
            input.beamPressed = true;
            input.beamHeld = true;
            this.beamHoldTimer = 1.1 + Math.random() * 1.1;
          } else {
            input.beamPressed = true;
          }
          this.decisionCooldown = 0.6 + this.profile.reactionSec;
          this.tactic = 'engage';
          return input;
        }
      } else {
        this.tactic = 'engage';
      }
    }

    if (this.tactic === 'strafe') {
      const distNorm = Math.max(0.01, dist);
      const nx = dx / distNorm;
      const nz = dz / distNorm;
      // Strafe tangentially around player
      const tx = -nz * this.strafeSign;
      const tz = nx * this.strafeSign;
      const approachBias = dist > meleeRange + 4 ? 0.45 : dist < meleeRange ? -0.35 : 0.1;
      const wx = tx * 0.85 + nx * approachBias;
      const wz = tz * 0.85 + nz * approachBias;
      this.worldDirToInput(input, wx, wz, false);
      if (this.decisionCooldown <= 0 && dist <= meleeRange + 1.5 && Math.random() < this.profile.aggression) {
        this.queueAttack(input, self, opponent, dist, meleeRange, false);
      }
      return input;
    }

    if (this.tactic === 'retreat') {
      this.steerToward(input, opponent.position.x, opponent.position.z, self.position.x, self.position.z, dist < 8);
      if (this.decisionCooldown <= 0 && dist > 8.5 && self.energy >= selfConfig.beam.tapCost) {
        input.beamPressed = true;
        this.decisionCooldown = 0.85;
      }
      return input;
    }

    // Default 'engage': close gap and brawl!
    const shouldSprint = dist > meleeRange + 4.5;
    this.steerToward(input, self.position.x, self.position.z, opponent.position.x, opponent.position.z, shouldSprint);

    if (this.decisionCooldown <= 0) {
      if (dist <= meleeRange + 1.2) {
        this.queueAttack(input, self, opponent, dist, meleeRange, shouldSprint);
      } else if (dist <= meleeRange + 4.5 && shouldSprint && Math.random() < this.profile.heavyChance * 0.65) {
        // Running Dash + H shoulder ram!
        input.heavyPressed = true;
        this.decisionCooldown = 0.65 + this.profile.reactionSec;
      } else if (
        dist > 10.5 &&
        dist < selfConfig.beam.beamRangeUnits * 0.9 &&
        self.energy >= 26 &&
        self.energyOverheatTimer <= 0 &&
        Math.random() < this.profile.beamChance * 0.45
      ) {
        if (Math.random() < 0.55) {
          input.beamPressed = true;
          input.beamHeld = true;
          this.beamHoldTimer = 1.0 + Math.random() * 0.9;
        } else {
          input.beamPressed = true;
        }
        this.decisionCooldown = 0.75 + this.profile.reactionSec;
      }
    }

    return input;
  }

  private chooseTactic(ctx: TitanAIContext, dist: number, meleeRange: number): void {
    const { self, opponent, selfConfig, buildings, pickups } = ctx;
    this.tacticTimer = 0.85 + Math.random() * 1.1;
    this.strafeSign = Math.random() < 0.5 ? 1 : -1;

    const hpRatio = self.maxHp > 0 ? self.hp / self.maxHp : 1;

    // Priority 1: Seek nearby Health Cell when low HP, or Rage Core when close
    const desiredPickup = this.findBestPickup(self, pickups, hpRatio);
    if (desiredPickup && Math.random() < this.profile.pickupSeekPriority) {
      this.targetPickupId = desiredPickup.id;
      this.tactic = 'seek_pickup';
      this.tacticTimer = 2.2;
      return;
    }

    // Priority 2: Grab & hurl a nearby throwable building/silo when at mid-range!
    if (dist >= 7.0 && dist <= 22.0 && Math.random() < this.profile.throwBuildingChance) {
      const bldg = this.findNearestLiftableBuilding(self, selfConfig.weightRank, buildings, 10.5);
      if (bldg) {
        this.targetBuildingId = bldg.id;
        this.tactic = 'seek_building';
        this.tacticTimer = 2.4;
        return;
      }
    }

    // Priority 3: Flying Titans periodically take to the skies!
    if (selfConfig.canFly && self.energy > 45 && dist > 6.5 && Math.random() < 0.35 + this.tier * 0.04) {
      this.tactic = 'flight_harass';
      this.tacticTimer = 2.0;
      return;
    }

    // Priority 4: Ranged beam duel for energy-heavy Titans (Aegis-Mech, Tridrako, Aureus, Atomic Rex)
    const energyBias = selfConfig.statsDisplay.energy >= 86 ? 1.25 : 0.85;
    if (
      dist >= 9.0 &&
      self.energy >= 30 &&
      self.energyOverheatTimer <= 0 &&
      Math.random() < this.profile.beamChance * energyBias
    ) {
      this.tactic = 'beam_duel';
      this.tacticTimer = 1.4;
      return;
    }

    // Priority 5: Strafe or retreat briefly if low HP / opponent in Rage
    if (opponent.rageActiveTimer > 0 && hpRatio < 0.45 && dist < meleeRange + 3 && Math.random() < 0.4) {
      this.tactic = 'retreat';
      this.tacticTimer = 0.9;
      return;
    }

    if (Math.random() < this.profile.aggression) {
      this.tactic = 'engage';
    } else {
      this.tactic = 'strafe';
    }
  }

  private queueAttack(
    input: InputState,
    self: FighterState,
    opponent: FighterState,
    dist: number,
    meleeRange: number,
    sprinting: boolean,
  ): void {
    // Beat blocking opponents with Grab!
    if (opponent.action === 'block' && dist <= meleeRange + 0.5 && Math.random() < 0.65) {
      input.grabPressed = true;
      this.decisionCooldown = 0.5 + this.profile.reactionSec;
      return;
    }

    // Occasional monster grapple
    if (dist <= meleeRange * 0.9 && Math.random() < 0.14 + this.tier * 0.015) {
      input.grabPressed = true;
      this.decisionCooldown = 0.55 + this.profile.reactionSec;
      return;
    }

    // Heavy or Combo string
    if (sprinting && Math.random() < 0.6) {
      input.heavyPressed = true;
      this.decisionCooldown = 0.55 + this.profile.reactionSec;
      return;
    }

    if (Math.random() < this.profile.heavyChance) {
      input.heavyPressed = true;
      this.decisionCooldown = 0.52 + this.profile.reactionSec;
      return;
    }

    // Start L combo chain!
    input.lightPressed = true;
    this.comboQueue = [];
    if (Math.random() < this.profile.comboFollowChance) {
      this.comboQueue.push('light');
      if (Math.random() < this.profile.comboFollowChance * 0.85) {
        this.comboQueue.push(Math.random() < 0.58 ? 'heavy' : 'light');
      }
    }
    this.comboDelayTimer = 0.19;
    this.decisionCooldown = 0.35 + this.profile.reactionSec + this.comboQueue.length * 0.16;

    // Keep unused self check clean
    if (self.energy < 0) {
      this.comboQueue = [];
    }
  }

  private findBestPickup(
    self: FighterState,
    pickups: readonly PickupItem[],
    hpRatio: number,
  ): PickupItem | null {
    let best: PickupItem | null = null;
    let bestScore = 0;

    for (const p of pickups) {
      if (p.collected || p.type === 'archive_core') continue;
      const dist = Math.hypot(p.position.x - self.position.x, p.position.z - self.position.z);
      if (dist > 18.0) continue;

      let value = 0;
      if (p.type === 'health_cell' && hpRatio < 0.65) value = (1 - hpRatio) * 140;
      else if (p.type === 'rage_core' && self.rage < 95) value = 90;
      else if (p.type === 'energy_surge' && self.energy < 60) value = 65;
      else if (p.type === 'aurelia_summon') value = 85;

      const score = value / (dist + 2.5);
      if (score > bestScore && score > 4.0) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  private findNearestLiftableBuilding(
    self: FighterState,
    weightRank: number,
    buildings: readonly BuildingInstance[],
    maxDist: number,
  ): BuildingInstance | null {
    let best: BuildingInstance | null = null;
    let bestDist = maxDist;

    for (const b of buildings) {
      if (b.state === 'collapsing' || b.state === 'rubble' || b.carriedBy !== null || b.thrown?.active) continue;
      const liftable =
        b.isThrowable || (!b.isLandmark && b.state === 'damaged' && b.heightUnits <= (weightRank >= 4 ? 8.2 : 6.0));
      if (!liftable) continue;

      const d = Math.hypot(b.x - self.position.x, b.z - self.position.z);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  private steerToward(
    input: InputState,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    sprint: boolean,
  ): void {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    this.worldDirToInput(input, dx, dz, sprint);
  }

  /**
   * Maps world XZ direction to standard CombatEngine default basis (forward = -Z, right = +X):
   *   worldX = moveX, worldZ = -moveY  =>  moveX = dirX, moveY = -dirZ
   */
  private worldDirToInput(input: InputState, dirX: number, dirZ: number, sprint: boolean): void {
    const len = Math.hypot(dirX, dirZ);
    if (len < 1e-3) {
      input.moveX = 0;
      input.moveY = 0;
      input.sprint = false;
      return;
    }
    input.moveX = dirX / len;
    input.moveY = -dirZ / len;
    input.sprint = sprint;
  }
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
