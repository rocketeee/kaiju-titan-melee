import type {
  CampaignRunState,
  Difficulty,
  GameMode,
  LightingVariant,
  MatchRank,
  StageConfig,
  StageId,
  TitanConfig,
  TitanId,
} from '../types/game';
import type { CombatMatchConfig, MatchResultStats } from '../combat/CombatEngine';
import type { SaveManager } from '../combat/SaveManager';

export interface CampaignMission {
  stageIndex: number;
  campaignOrder: number;
  stage: StageConfig;
  playerTitan: TitanConfig;
  bossTitan: TitanConfig;
  bossDisplayName: string;
  bossHp: number;
  isFinalBoss: boolean;
  isFinalBossOmega: boolean;
  aiTier: number;
  difficulty: Difficulty;
  dispatchSpeaker: string;
  dispatchText: string;
  unlockRewardTitanId: TitanId | null;
}

export interface MatchScorecard {
  won: boolean;
  rank: MatchRank;
  score: number;
  baseMp: number;
  rankBonusMp: number;
  destructionBonusMp: number;
  archiveCoreBonusMp: number;
  totalMpEarned: number;
  newlyUnlockedTitans: TitanId[];
  newlyUnlockedStages: StageId[];
  archiveCoreNewlyFound: boolean;
  newRampageHighScore: boolean;
  campaignCleared: boolean;
  endingSummary?: string;
}

export interface CampaignDefeatResult {
  scorecard: MatchScorecard;
  continuesRemaining: number;
  unlimitedContinues: boolean;
  canContinue: boolean;
}

const DIFFICULTY_MP_MULT: Record<Difficulty, number> = {
  easy: 1.0,
  normal: 1.25,
  hard: 1.6,
};

export class CampaignController {
  private readonly stages: readonly StageConfig[];
  private readonly titans: readonly TitanConfig[];
  private readonly titanById: Map<TitanId, TitanConfig>;
  private readonly saveManager: SaveManager;

  constructor(stages: readonly StageConfig[], titans: readonly TitanConfig[], saveManager: SaveManager) {
    this.stages = [...stages].sort((a, b) => a.campaignOrder - b.campaignOrder);
    this.titans = [...titans];
    this.titanById = new Map<TitanId, TitanConfig>(this.titans.map((t) => [t.id, t]));
    this.saveManager = saveManager;
  }

  public getOrderedStages(): readonly StageConfig[] {
    return this.stages;
  }

  public getStageCount(): number {
    return this.stages.length;
  }

  public getActiveRun(): CampaignRunState | null {
    return this.saveManager.getCampaignRun();
  }

  public hasActiveRun(): boolean {
    const run = this.saveManager.getCampaignRun();
    return Boolean(run && run.active);
  }

  public startNewCampaign(playerTitanId: TitanId, difficulty: Difficulty): CampaignRunState {
    const run: CampaignRunState = {
      active: true,
      playerTitanId,
      difficulty,
      currentStageIndex: 0,
      continuesRemaining: difficulty === 'easy' ? 99 : 3,
      totalScore: 0,
    };
    this.saveManager.saveCampaignRun(run);
    return run;
  }

  public abandonCampaign(): void {
    this.saveManager.saveCampaignRun(null);
  }

  public getCurrentMission(): CampaignMission | null {
    const run = this.saveManager.getCampaignRun();
    if (!run || !run.active) return null;
    if (run.currentStageIndex < 0 || run.currentStageIndex >= this.stages.length) return null;
    return this.getMissionForStage(run.currentStageIndex, run.playerTitanId, run.difficulty);
  }

  public getAllMissions(playerTitanId: TitanId, difficulty: Difficulty): CampaignMission[] {
    return this.stages.map((_, idx) => this.getMissionForStage(idx, playerTitanId, difficulty));
  }

  public getMissionForStage(
    stageIndex: number,
    playerTitanId: TitanId,
    difficulty: Difficulty,
  ): CampaignMission {
    const clampedIdx = Math.max(0, Math.min(this.stages.length - 1, stageIndex));
    const stage = this.stages[clampedIdx];
    const playerTitan = this.getTitanOrFallback(playerTitanId);

    const isFinalBoss = clampedIdx === this.stages.length - 1;
    let resolvedBossId: TitanId = stage.defaultBossId;
    let isFinalBossOmega = false;

    if (isFinalBoss && playerTitanId === 'tridrako_prime') {
      // Classic DAMM Final Boss mirror-swap: Aegis-Mech Omega!
      resolvedBossId = stage.fallbackBossId;
      isFinalBossOmega = true;
    } else if (!isFinalBoss && playerTitanId === 'tridrako_prime' && stage.defaultBossId === 'aegis_mech') {
      // Prevent fighting Aegis-Mech twice when Aegis-Mech Omega is Stage 7 Final Boss
      resolvedBossId = stage.fallbackBossId;
    } else if (playerTitanId === stage.defaultBossId) {
      resolvedBossId = stage.fallbackBossId;
    }

    const bossTitan = this.getTitanOrFallback(resolvedBossId);
    const bossDisplayName = isFinalBossOmega ? 'AEGIS-MECH OMEGA' : bossTitan.displayName;
    const bossHp = isFinalBossOmega ? 1650 : bossTitan.bossHp;

    let dispatchSpeaker = stage.storyDispatchSpeaker;
    let dispatchText = stage.storyDispatchText;

    if (isFinalBossOmega) {
      dispatchSpeaker = 'Commander Valyra';
      dispatchText =
        'You dare turn against the Xylar throne, Tridrako?! Behold my ultimate trump card—AEGIS-MECH OMEGA, armed with Absolute Cryo-Plasma!';
    } else if (playerTitanId === 'aureus_07' && stage.id === 'tokyo_harbor') {
      dispatchSpeaker = 'GTDC Dispatch';
      dispatchText =
        'Aureus-07 override confirmed! Atomic Rex has surfaced in Tokyo Harbor under Xylar interference—intercept and break the resonance!';
    } else if (playerTitanId === stage.defaultBossId) {
      dispatchText = `Xylar neural override detected in ${stage.displayName}! ${bossDisplayName} is inbound to intercept your advance!`;
    }

    const unlockRewardTitanId =
      this.titans.find((t) => t.unlockCampaignStage === stage.campaignOrder && !t.unlockByDefault)?.id ?? null;

    return {
      stageIndex: clampedIdx,
      campaignOrder: stage.campaignOrder,
      stage,
      playerTitan,
      bossTitan,
      bossDisplayName,
      bossHp,
      isFinalBoss,
      isFinalBossOmega,
      aiTier: stage.aiTier,
      difficulty,
      dispatchSpeaker,
      dispatchText,
      unlockRewardTitanId,
    };
  }

  public createMatchConfig(mission: CampaignMission, lightingVariant?: LightingVariant): CombatMatchConfig {
    return {
      mode: 'campaign',
      playerTitan: mission.playerTitan,
      cpuTitan: mission.bossTitan,
      stage: mission.stage,
      difficulty: mission.difficulty,
      lightingVariant: lightingVariant ?? mission.stage.defaultLighting,
      aiTier: mission.aiTier,
      matchDurationSec: 180,
      isCampaignBoss: true,
      isFinalBossOmega: mission.isFinalBossOmega,
    };
  }

  public calculateRank(stats: MatchResultStats): MatchRank {
    if (!stats.won) return 'C';

    if (stats.mode === 'rampage') {
      if (stats.score >= 6500 || stats.destructionPct >= 85) return 'S';
      if (stats.score >= 4200 || stats.destructionPct >= 65) return 'A';
      if (stats.score >= 2200 || stats.destructionPct >= 40) return 'B';
      return 'C';
    }

    let rating = 0;
    rating += Math.round(stats.playerHpRatio * 45); // up to 45 pts
    rating += Math.min(25, Math.round(stats.destructionPct * 0.25)); // up to 25 pts
    rating += Math.min(18, stats.maxCombo * 2.5); // up to 18 pts
    rating += stats.perfectParries * 6 + stats.beamClashesWon * 10;
    if (stats.matchElapsedSec < 75) rating += 12;
    else if (stats.matchElapsedSec < 120) rating += 6;

    if (rating >= 72) return 'S';
    if (rating >= 52) return 'A';
    if (rating >= 34) return 'B';
    return 'C';
  }

  public evaluateNonCampaignMatch(
    stats: MatchResultStats,
    difficulty: Difficulty,
  ): MatchScorecard {
    const rank = this.calculateRank(stats);
    const mult = DIFFICULTY_MP_MULT[difficulty];

    const baseMp = stats.won ? Math.round(300 * mult) : 100;
    const rankBonusMp = stats.won ? (rank === 'S' ? 200 : rank === 'A' ? 100 : rank === 'B' ? 50 : 0) : 0;
    const destructionBonusMp = Math.min(150, Math.round((stats.destructionPct / 100) * 150));
    const totalMpEarned = baseMp + rankBonusMp + destructionBonusMp;

    this.saveManager.addMilestonePoints(totalMpEarned);

    let newRampageHighScore = false;
    if (stats.mode === 'rampage') {
      newRampageHighScore = this.saveManager.recordRampageScore(stats.stageId, stats.score);
    }

    return {
      won: stats.won,
      rank,
      score: stats.score,
      baseMp,
      rankBonusMp,
      destructionBonusMp,
      archiveCoreBonusMp: 0,
      totalMpEarned,
      newlyUnlockedTitans: [],
      newlyUnlockedStages: [],
      archiveCoreNewlyFound: false,
      newRampageHighScore,
      campaignCleared: false,
    };
  }

  public completeCurrentStage(stats: MatchResultStats): MatchScorecard {
    const run = this.saveManager.getCampaignRun();
    const mission = this.getCurrentMission();

    if (!run || !mission) {
      return this.evaluateNonCampaignMatch(stats, 'normal');
    }

    const rank = this.calculateRank(stats);
    const mult = DIFFICULTY_MP_MULT[run.difficulty];
    const baseMp = Math.round(300 * mult);
    const rankBonusMp = rank === 'S' ? 200 : rank === 'A' ? 100 : rank === 'B' ? 50 : 0;
    const destructionBonusMp = Math.min(150, Math.round((stats.destructionPct / 100) * 150));

    let archiveCoreNewlyFound = false;
    let archiveCoreBonusMp = 0;
    if (stats.archiveCoreCollected) {
      archiveCoreNewlyFound = this.saveManager.recordArchiveCore(mission.stage.id);
      if (archiveCoreNewlyFound) {
        archiveCoreBonusMp = 250; // already added inside recordArchiveCore
      }
    }

    const nonArchiveMp = baseMp + rankBonusMp + destructionBonusMp;
    this.saveManager.addMilestonePoints(nonArchiveMp);
    this.saveManager.recordStageClear(mission.stage.id, rank, stats.score);

    const newlyUnlockedTitans: TitanId[] = [];
    const newlyUnlockedStages: StageId[] = [];

    // Unlock current stage & next stage for free-play
    if (this.saveManager.unlockStage(mission.stage.id)) {
      newlyUnlockedStages.push(mission.stage.id);
    }
    const nextStageIndex = run.currentStageIndex + 1;
    if (nextStageIndex < this.stages.length) {
      const nextStage = this.stages[nextStageIndex];
      if (this.saveManager.unlockStage(nextStage.id)) {
        newlyUnlockedStages.push(nextStage.id);
      }
    }

    // Unlock stage reward Titan (and defeated boss if unlockable)
    if (mission.unlockRewardTitanId && this.saveManager.unlockTitan(mission.unlockRewardTitanId)) {
      newlyUnlockedTitans.push(mission.unlockRewardTitanId);
    }
    if (!mission.bossTitan.unlockByDefault && this.saveManager.unlockTitan(mission.bossTitan.id)) {
      newlyUnlockedTitans.push(mission.bossTitan.id);
    }

    const campaignCleared = nextStageIndex >= this.stages.length;
    if (campaignCleared) {
      // Completing full 7-Stage Campaign guarantees all 8 Titans & all 7 Stages unlocked!
      for (const titan of this.titans) {
        if (this.saveManager.unlockTitan(titan.id)) {
          newlyUnlockedTitans.push(titan.id);
        }
      }
      for (const stage of this.stages) {
        if (this.saveManager.unlockStage(stage.id)) {
          newlyUnlockedStages.push(stage.id);
        }
      }
      this.saveManager.saveCampaignRun(null);
    } else {
      const updatedRun: CampaignRunState = {
        ...run,
        currentStageIndex: nextStageIndex,
        totalScore: run.totalScore + stats.score,
      };
      this.saveManager.saveCampaignRun(updatedRun);
    }

    return {
      won: true,
      rank,
      score: stats.score,
      baseMp,
      rankBonusMp,
      destructionBonusMp,
      archiveCoreBonusMp,
      totalMpEarned: nonArchiveMp + archiveCoreBonusMp,
      newlyUnlockedTitans,
      newlyUnlockedStages,
      archiveCoreNewlyFound,
      newRampageHighScore: false,
      campaignCleared,
      endingSummary: campaignCleared
        ? this.getCampaignEndingText(mission.playerTitan, mission.isFinalBossOmega)
        : undefined,
    };
  }

  public handleCampaignDefeat(stats: MatchResultStats): CampaignDefeatResult {
    const run = this.saveManager.getCampaignRun();
    const scorecard = this.evaluateNonCampaignMatch({ ...stats, won: false }, run?.difficulty ?? 'normal');

    if (!run || !run.active) {
      return {
        scorecard,
        continuesRemaining: 0,
        unlimitedContinues: false,
        canContinue: false,
      };
    }

    const unlimitedContinues = run.difficulty === 'easy';
    const canContinue = unlimitedContinues || run.continuesRemaining > 0;
    return {
      scorecard,
      continuesRemaining: run.continuesRemaining,
      unlimitedContinues,
      canContinue,
    };
  }

  public useContinue(): boolean {
    const run = this.saveManager.getCampaignRun();
    if (!run || !run.active) return false;
    if (run.difficulty === 'easy') return true;
    if (run.continuesRemaining <= 0) return false;

    this.saveManager.saveCampaignRun({
      ...run,
      continuesRemaining: run.continuesRemaining - 1,
    });
    return true;
  }

  public getCampaignEndingText(playerTitan: TitanConfig, defeatedOmega: boolean): string {
    if (playerTitan.id === 'aureus_07') {
      return 'With the Xylar Dreadnought reactor shattered, Aureus-07 separates into its four golden vessels and ascends silently into orbit—an enigmatic guardian watching over a liberated Earth.';
    }
    if (defeatedOmega) {
      return 'Aegis-Mech Omega falls in a storm of cryo-sparks! Claiming the orbital throne above the clouds, Tridrako Prime unleashes a triple-headed victory roar across the heavens!';
    }
    return `The Xylar Resonance Network collapses in orbit! Freed from alien control, ${playerTitan.displayName} roars triumphantly as the Dreadnought breaks apart above Earth's blue horizon.`;
  }

  private getTitanOrFallback(id: TitanId): TitanConfig {
    return this.titanById.get(id) ?? this.titans[0];
  }
}

export type { GameMode };
