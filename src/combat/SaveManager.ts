import {
  DEFAULT_SAVE_PROGRESS,
  DEFAULT_USER_SETTINGS,
  type CampaignRunState,
  type Difficulty,
  type MatchRank,
  type SaveProgress,
  type StageId,
  type TitanConfig,
  type TitanId,
  type UserSettings,
} from '../types/game';

const STORAGE_KEY = 'kaiju_titan_melee_save_v1';

const VALID_TITAN_IDS: ReadonlySet<string> = new Set<TitanId>([
  'atomic_rex',
  'aureus_07',
  'carapax',
  'pyroclast',
  'aegis_mech',
  'scytheclaw',
  'abyssor',
  'tridrako_prime',
]);

const VALID_STAGE_IDS: ReadonlySet<string> = new Set<StageId>([
  'caldera_isle',
  'osaka_citadel',
  'tokyo_harbor',
  'emerald_bay',
  'golden_strait',
  'thames_night',
  'xylar_mothership',
]);

const RANK_ORDER: Record<MatchRank, number> = {
  C: 1,
  B: 2,
  A: 3,
  S: 4,
};

function clamp01(v: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(1, v));
}

function clampRange(v: number, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function cloneDefaultProgress(): SaveProgress {
  return {
    version: DEFAULT_SAVE_PROGRESS.version,
    milestonePoints: DEFAULT_SAVE_PROGRESS.milestonePoints,
    unlockedTitans: [...DEFAULT_SAVE_PROGRESS.unlockedTitans],
    unlockedStages: [...DEFAULT_SAVE_PROGRESS.unlockedStages],
    archiveCoresFound: [...DEFAULT_SAVE_PROGRESS.archiveCoresFound],
    unlockAllPreview: DEFAULT_SAVE_PROGRESS.unlockAllPreview,
    campaign: null,
    stageBestRanks: {},
    stageBestScores: {},
    rampageHighScores: {},
    settings: { ...DEFAULT_USER_SETTINGS },
  };
}

function isValidDifficulty(val: unknown): val is Difficulty {
  return val === 'easy' || val === 'normal' || val === 'hard';
}

function isValidRank(val: unknown): val is MatchRank {
  return val === 'S' || val === 'A' || val === 'B' || val === 'C';
}

function sanitizeSettings(raw: unknown): UserSettings {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<UserSettings>;
  const graphicsQuality =
    src.graphicsQuality === 'low' || src.graphicsQuality === 'medium' || src.graphicsQuality === 'high'
      ? src.graphicsQuality
      : DEFAULT_USER_SETTINGS.graphicsQuality;
  const language = src.language === 'en' || src.language === 'zh' ? src.language : DEFAULT_USER_SETTINGS.language;

  return {
    masterVolume: clamp01(src.masterVolume ?? DEFAULT_USER_SETTINGS.masterVolume, DEFAULT_USER_SETTINGS.masterVolume),
    sfxVolume: clamp01(src.sfxVolume ?? DEFAULT_USER_SETTINGS.sfxVolume, DEFAULT_USER_SETTINGS.sfxVolume),
    musicVolume: clamp01(src.musicVolume ?? DEFAULT_USER_SETTINGS.musicVolume, DEFAULT_USER_SETTINGS.musicVolume),
    graphicsQuality,
    showFps: typeof src.showFps === 'boolean' ? src.showFps : DEFAULT_USER_SETTINGS.showFps,
    showDamageNumbers:
      typeof src.showDamageNumbers === 'boolean' ? src.showDamageNumbers : DEFAULT_USER_SETTINGS.showDamageNumbers,
    touchOpacity: clampRange(
      src.touchOpacity ?? DEFAULT_USER_SETTINGS.touchOpacity,
      0.25,
      1.0,
      DEFAULT_USER_SETTINGS.touchOpacity,
    ),
    touchScale: clampRange(
      src.touchScale ?? DEFAULT_USER_SETTINGS.touchScale,
      0.7,
      1.35,
      DEFAULT_USER_SETTINGS.touchScale,
    ),
    hapticsEnabled:
      typeof src.hapticsEnabled === 'boolean' ? src.hapticsEnabled : DEFAULT_USER_SETTINGS.hapticsEnabled,
    language,
  };
}

function sanitizeCampaignRun(raw: unknown): CampaignRunState | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Partial<CampaignRunState>;
  if (!src.active) return null;
  if (typeof src.playerTitanId !== 'string' || !VALID_TITAN_IDS.has(src.playerTitanId)) return null;

  return {
    active: true,
    playerTitanId: src.playerTitanId as TitanId,
    difficulty: isValidDifficulty(src.difficulty) ? src.difficulty : 'normal',
    currentStageIndex: Math.max(0, Math.min(6, Math.floor(Number(src.currentStageIndex) || 0))),
    continuesRemaining: Math.max(0, Math.floor(Number(src.continuesRemaining) || 0)),
    totalScore: Math.max(0, Math.floor(Number(src.totalScore) || 0)),
  };
}

function sanitizeProgress(raw: unknown): SaveProgress {
  const base = cloneDefaultProgress();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Partial<SaveProgress>;

  const unlockedTitansSet = new Set<TitanId>(DEFAULT_SAVE_PROGRESS.unlockedTitans);
  if (Array.isArray(src.unlockedTitans)) {
    for (const id of src.unlockedTitans) {
      if (typeof id === 'string' && VALID_TITAN_IDS.has(id)) {
        unlockedTitansSet.add(id as TitanId);
      }
    }
  }

  const unlockedStagesSet = new Set<StageId>(DEFAULT_SAVE_PROGRESS.unlockedStages);
  if (Array.isArray(src.unlockedStages)) {
    for (const id of src.unlockedStages) {
      if (typeof id === 'string' && VALID_STAGE_IDS.has(id)) {
        unlockedStagesSet.add(id as StageId);
      }
    }
  }

  const archiveCoresSet = new Set<StageId>();
  if (Array.isArray(src.archiveCoresFound)) {
    for (const id of src.archiveCoresFound) {
      if (typeof id === 'string' && VALID_STAGE_IDS.has(id)) {
        archiveCoresSet.add(id as StageId);
      }
    }
  }

  const stageBestRanks: Partial<Record<StageId, MatchRank>> = {};
  if (src.stageBestRanks && typeof src.stageBestRanks === 'object') {
    for (const [k, v] of Object.entries(src.stageBestRanks)) {
      if (VALID_STAGE_IDS.has(k) && isValidRank(v)) {
        stageBestRanks[k as StageId] = v;
      }
    }
  }

  const stageBestScores: Partial<Record<StageId, number>> = {};
  if (src.stageBestScores && typeof src.stageBestScores === 'object') {
    for (const [k, v] of Object.entries(src.stageBestScores)) {
      if (VALID_STAGE_IDS.has(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        stageBestScores[k as StageId] = Math.floor(v);
      }
    }
  }

  const rampageHighScores: Partial<Record<StageId, number>> = {};
  if (src.rampageHighScores && typeof src.rampageHighScores === 'object') {
    for (const [k, v] of Object.entries(src.rampageHighScores)) {
      if (VALID_STAGE_IDS.has(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        rampageHighScores[k as StageId] = Math.floor(v);
      }
    }
  }

  return {
    version: DEFAULT_SAVE_PROGRESS.version,
    milestonePoints:
      typeof src.milestonePoints === 'number' && Number.isFinite(src.milestonePoints)
        ? Math.max(0, Math.floor(src.milestonePoints))
        : 0,
    unlockedTitans: Array.from(unlockedTitansSet),
    unlockedStages: Array.from(unlockedStagesSet),
    archiveCoresFound: Array.from(archiveCoresSet),
    unlockAllPreview: typeof src.unlockAllPreview === 'boolean' ? src.unlockAllPreview : false,
    campaign: sanitizeCampaignRun(src.campaign),
    stageBestRanks,
    stageBestScores,
    rampageHighScores,
    settings: sanitizeSettings(src.settings),
  };
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getSafeStorage(): StorageLike | null {
  try {
    const storage = (globalThis as { localStorage?: StorageLike }).localStorage;
    if (!storage) return null;
    const probeKey = '__kaiju_probe__';
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return storage;
  } catch {
    return null;
  }
}

export class SaveManager {
  private readonly storageKey: string;
  private progress: SaveProgress;
  private memoryFallback: string | null = null;

  constructor(storageKey = STORAGE_KEY) {
    this.storageKey = storageKey;
    this.progress = this.load();
  }

  public load(): SaveProgress {
    let rawJson: string | null = null;
    const storage = getSafeStorage();
    if (storage) {
      try {
        rawJson = storage.getItem(this.storageKey);
      } catch {
        rawJson = this.memoryFallback;
      }
    } else {
      rawJson = this.memoryFallback;
    }

    if (!rawJson) {
      this.progress = cloneDefaultProgress();
      return this.getProgress();
    }

    try {
      const parsed: unknown = JSON.parse(rawJson);
      this.progress = sanitizeProgress(parsed);
    } catch {
      this.progress = cloneDefaultProgress();
    }
    return this.getProgress();
  }

  public save(nextProgress?: SaveProgress): void {
    if (nextProgress) {
      this.progress = sanitizeProgress(nextProgress);
    }
    const serialized = JSON.stringify(this.progress);
    this.memoryFallback = serialized;
    const storage = getSafeStorage();
    if (storage) {
      try {
        storage.setItem(this.storageKey, serialized);
      } catch {
        // Ignore quota / restricted WebView write errors gracefully
      }
    }
  }

  public getProgress(): SaveProgress {
    return {
      ...this.progress,
      unlockedTitans: [...this.progress.unlockedTitans],
      unlockedStages: [...this.progress.unlockedStages],
      archiveCoresFound: [...this.progress.archiveCoresFound],
      campaign: this.progress.campaign ? { ...this.progress.campaign } : null,
      stageBestRanks: { ...this.progress.stageBestRanks },
      stageBestScores: { ...this.progress.stageBestScores },
      rampageHighScores: { ...this.progress.rampageHighScores },
      settings: { ...this.progress.settings },
    };
  }

  public resetProgress(): SaveProgress {
    const keepSettings = { ...this.progress.settings };
    this.progress = cloneDefaultProgress();
    this.progress.settings = keepSettings;
    this.save();
    return this.getProgress();
  }

  public getSettings(): UserSettings {
    return { ...this.progress.settings };
  }

  public updateSettings(partial: Partial<UserSettings>): UserSettings {
    this.progress.settings = sanitizeSettings({
      ...this.progress.settings,
      ...partial,
    });
    this.save();
    return this.getSettings();
  }

  public isTitanPermanentlyUnlocked(titanId: TitanId): boolean {
    return this.progress.unlockedTitans.includes(titanId);
  }

  public isTitanUnlocked(titanId: TitanId): boolean {
    if (this.progress.unlockAllPreview) return true;
    return this.progress.unlockedTitans.includes(titanId);
  }

  public isStageUnlocked(stageId: StageId): boolean {
    if (this.progress.unlockAllPreview) return true;
    return this.progress.unlockedStages.includes(stageId);
  }

  public setUnlockAllPreview(enabled: boolean): SaveProgress {
    this.progress.unlockAllPreview = Boolean(enabled);
    this.save();
    return this.getProgress();
  }

  public unlockTitan(titanId: TitanId): boolean {
    if (!VALID_TITAN_IDS.has(titanId)) return false;
    if (this.progress.unlockedTitans.includes(titanId)) return false;
    this.progress.unlockedTitans.push(titanId);
    this.save();
    return true;
  }

  public purchaseTitanWithMp(titan: TitanConfig): boolean {
    if (this.isTitanPermanentlyUnlocked(titan.id)) return true;
    const cost = Math.max(0, Math.floor(titan.unlockCostMp));
    if (this.progress.milestonePoints < cost) return false;
    this.progress.milestonePoints -= cost;
    this.progress.unlockedTitans.push(titan.id);
    this.save();
    return true;
  }

  public unlockStage(stageId: StageId): boolean {
    if (!VALID_STAGE_IDS.has(stageId)) return false;
    if (this.progress.unlockedStages.includes(stageId)) return false;
    this.progress.unlockedStages.push(stageId);
    this.save();
    return true;
  }

  public addMilestonePoints(amount: number): number {
    const delta = Math.max(0, Math.floor(amount));
    this.progress.milestonePoints += delta;
    this.save();
    return this.progress.milestonePoints;
  }

  public recordArchiveCore(stageId: StageId): boolean {
    if (!VALID_STAGE_IDS.has(stageId)) return false;
    if (this.progress.archiveCoresFound.includes(stageId)) return false;
    this.progress.archiveCoresFound.push(stageId);
    this.progress.milestonePoints += 250;
    this.save();
    return true;
  }

  public recordStageClear(stageId: StageId, rank: MatchRank, score: number): SaveProgress {
    if (!VALID_STAGE_IDS.has(stageId)) return this.getProgress();
    const prevRank = this.progress.stageBestRanks[stageId];
    if (!prevRank || RANK_ORDER[rank] > RANK_ORDER[prevRank]) {
      this.progress.stageBestRanks[stageId] = rank;
    }
    const cleanScore = Math.max(0, Math.floor(score));
    const prevScore = this.progress.stageBestScores[stageId] ?? 0;
    if (cleanScore > prevScore) {
      this.progress.stageBestScores[stageId] = cleanScore;
    }
    if (!this.progress.unlockedStages.includes(stageId)) {
      this.progress.unlockedStages.push(stageId);
    }
    this.save();
    return this.getProgress();
  }

  public recordRampageScore(stageId: StageId, score: number): boolean {
    if (!VALID_STAGE_IDS.has(stageId)) return false;
    const cleanScore = Math.max(0, Math.floor(score));
    const prev = this.progress.rampageHighScores[stageId] ?? 0;
    if (cleanScore > prev) {
      this.progress.rampageHighScores[stageId] = cleanScore;
      this.save();
      return true;
    }
    return false;
  }

  public getBestRampageScore(stageId?: StageId): number {
    if (stageId) {
      return this.progress.rampageHighScores[stageId] ?? 0;
    }
    let best = 0;
    for (const val of Object.values(this.progress.rampageHighScores)) {
      if (typeof val === 'number' && val > best) best = val;
    }
    return best;
  }

  public getCampaignClearedCount(): number {
    return Object.keys(this.progress.stageBestRanks).length;
  }

  public saveCampaignRun(run: CampaignRunState | null): void {
    this.progress.campaign = run ? sanitizeCampaignRun(run) : null;
    this.save();
  }

  public getCampaignRun(): CampaignRunState | null {
    return this.progress.campaign ? { ...this.progress.campaign } : null;
  }
}
