import type {
  Difficulty,
  GameMode,
  GameScreen,
  LightingVariant,
  MatchRank,
  SaveProgress,
  StageConfig,
  StageId,
  TitanConfig,
  TitanId,
  UserSettings,
} from '../types/game';
import {
  escapeHtml,
  extractResistanceChips,
  formatFaction,
  formatHazardLabel,
  formatLightingLabel,
  formatStageTitle,
  formatTitanTitle,
  formatWeightClass,
  renderTitanEmblemSvg,
  resolveCampaignBoss,
  type UiLang,
} from './titanArt';

export interface LaunchBattleRequest {
  mode: GameMode;
  stageId: StageId;
  playerTitanId: TitanId;
  cpuTitanId: TitanId;
  difficulty: Difficulty;
  lightingVariant: LightingVariant;
  campaignStageIndex?: number;
}

export interface VsSplashData {
  mode: GameMode;
  stage: StageConfig;
  playerTitan: TitanConfig;
  cpuTitan: TitanConfig;
  lightingVariant: LightingVariant;
  readyToSkip: boolean;
}

export interface MatchResultSummary {
  victory: boolean;
  mode: GameMode;
  stageId: StageId;
  playerTitanId: TitanId;
  cpuTitanId: TitanId;
  rank: MatchRank;
  score: number;
  damageDealt: number;
  remainingHpPct: number;
  destructionPct: number;
  maxCombo: number;
  elapsedSec: number;
  milestonePointsEarned: number;
  newlyUnlockedTitans: TitanId[];
  newlyUnlockedStages: StageId[];
  archiveCoreFound: boolean;
  campaignStageIndex?: number;
  campaignCompleted?: boolean;
  continuesRemaining?: number;
}

export interface MenuCallbacks {
  onNavigate: (screen: GameScreen) => void;
  onPreviewTitan: (titanId: TitanId) => void;
  onTurntableDrag: (deltaX: number) => void;
  onTurntableRoar: () => void;
  onLaunchBattle: (req: LaunchBattleRequest) => void;
  onOpenMoveList: (titanId: TitanId) => void;
  onUnlockTitanWithMp: (titanId: TitanId) => boolean;
  onToggleUnlockAllPreview: (enabled: boolean) => void;
  onUpdateSettings: (partial: Partial<UserSettings>) => void;
  onToggleDesktopTouch: () => void;
  isDesktopTouchEnabled: () => boolean;
  onResetSave: () => void;
  onResumeBattle: () => void;
  onRestartMatch: () => void;
  onQuitToTitle: () => void;
  onSkipVsSplash: () => void;
  onCampaignNextStage: () => void;
  onCampaignContinue: () => void;
}

export class MenuScreens {
  private readonly root: HTMLDivElement;
  private readonly portraitHint: HTMLDivElement;
  private readonly titans: readonly TitanConfig[];
  private readonly stages: readonly StageConfig[];
  private readonly titansById: Map<TitanId, TitanConfig>;
  private readonly stagesById: Map<StageId, StageConfig>;
  private readonly callbacks: MenuCallbacks;

  private currentScreen: GameScreen = 'title';
  private save: SaveProgress;

  // Selection state across menu flow
  private activeMode: GameMode = 'campaign';
  private selectedPlayerTitanId: TitanId = 'atomic_rex';
  private selectedCpuTitanId: TitanId = 'aureus_07';
  private selectedStageId: StageId = 'tokyo_harbor';
  private selectedCampaignStageIndex = 0;
  private selectedDifficulty: Difficulty = 'normal';
  private selectedLighting: LightingVariant = 'night';
  private dossierTab: 'fighter' | 'arena' = 'fighter';
  private returnScreenFromSettings: GameScreen = 'title';
  private confirmResetArmed = false;
  private suppressNextRender = false;

  // Transient data for splash & results
  private vsSplashData: VsSplashData | null = null;
  private lastResult: MatchResultSummary | null = null;

  constructor(
    parent: HTMLElement,
    titans: readonly TitanConfig[],
    stages: readonly StageConfig[],
    initialSave: SaveProgress,
    callbacks: MenuCallbacks
  ) {
    this.titans = titans;
    this.stages = stages;
    this.titansById = new Map(titans.map((t) => [t.id, t]));
    this.stagesById = new Map(stages.map((s) => [s.id, s]));
    this.save = initialSave;
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'menu-screens';
    parent.appendChild(this.root);

    this.portraitHint = document.createElement('div');
    this.portraitHint.className = 'portrait-hint';
    this.portraitHint.innerHTML = '<span>📱 ROTATE TO LANDSCAPE · 请横屏游玩</span><span style="opacity:0.7;">✕</span>';
    this.portraitHint.addEventListener('click', () => {
      this.portraitHint.style.display = 'none';
    });
    parent.appendChild(this.portraitHint);
  }

  private get lang(): UiLang {
    return this.save.settings.language;
  }

  public setSaveProgress(save: SaveProgress): void {
    this.save = save;
    if (this.suppressNextRender) {
      this.suppressNextRender = false;
      return;
    }
    if (this.currentScreen !== 'combat') {
      this.render();
    }
  }

  public getSelectedTitanId(): TitanId {
    return this.selectedPlayerTitanId;
  }

  public setSelectedTitanId(id: TitanId): void {
    if (this.titansById.has(id)) {
      this.selectedPlayerTitanId = id;
      if (this.selectedCpuTitanId === id) {
        this.selectedCpuTitanId = id === 'aureus_07' ? 'atomic_rex' : 'aureus_07';
      }
      if (this.currentScreen !== 'combat') this.render();
    }
  }

  public showScreen(screen: GameScreen): void {
    if (screen === 'settings' && this.currentScreen !== 'settings') {
      this.returnScreenFromSettings = this.currentScreen;
      this.confirmResetArmed = false;
    }
    if (screen === 'versus_setup') {
      this.activeMode = 'versus';
    } else if (screen === 'rampage_setup') {
      this.activeMode = 'rampage';
    } else if (screen === 'campaign_map') {
      this.activeMode = 'campaign';
      if (this.save.campaign?.active) {
        this.selectedCampaignStageIndex = Math.max(
          0,
          Math.min(this.stages.length - 1, this.save.campaign.currentStageIndex)
        );
      }
    }
    this.currentScreen = screen;
    this.render();
  }

  public showVsSplash(data: VsSplashData): void {
    this.vsSplashData = data;
    this.currentScreen = 'vs_splash';
    this.render();
  }

  public setVsSplashReady(): void {
    if (this.vsSplashData) {
      this.vsSplashData = { ...this.vsSplashData, readyToSkip: true };
      if (this.currentScreen === 'vs_splash') this.render();
    }
  }

  public showMatchResult(summary: MatchResultSummary): void {
    this.lastResult = summary;
    if (summary.victory && summary.campaignCompleted) {
      this.currentScreen = 'campaign_ending';
    } else {
      this.currentScreen = summary.victory ? 'victory' : 'defeat';
    }
    this.render();
  }

  private isTitanUnlocked(id: TitanId): boolean {
    if (this.save.unlockAllPreview) return true;
    return this.save.unlockedTitans.includes(id);
  }

  private isStageUnlocked(id: StageId): boolean {
    if (this.save.unlockAllPreview) return true;
    return this.save.unlockedStages.includes(id);
  }

  private render(): void {
    if (this.currentScreen === 'combat') {
      this.root.innerHTML = '';
      this.root.classList.add('is-hidden');
      return;
    }
    this.root.classList.remove('is-hidden');

    switch (this.currentScreen) {
      case 'boot':
        this.renderBoot();
        break;
      case 'title':
        this.renderTitle();
        break;
      case 'campaign_map':
        this.renderCampaignMap();
        break;
      case 'character_select':
      case 'versus_setup':
      case 'rampage_setup':
      case 'roster_gallery':
        this.renderCharacterSelect();
        break;
      case 'vs_splash':
        this.renderVsSplash();
        break;
      case 'pause':
        this.renderPause();
        break;
      case 'victory':
      case 'defeat':
      case 'campaign_ending':
        this.renderResult();
        break;
      case 'settings':
        this.renderSettings();
        break;
    }
  }

  private renderBoot(): void {
    this.root.innerHTML = `
      <div class="screen boot-screen">
        <div class="title-logo-kicker">GTDC TACTICAL COMBAT ENGINE</div>
        <h1 class="title-logo" style="text-align:center;">KAIJU: TITAN MELEE</h1>
        <div class="title-logo-sub">怪兽大乱斗 · 泰坦纪元</div>
        <div class="boot-bar"><div class="boot-bar__fill"></div></div>
      </div>
    `;
  }

  private renderTitle(): void {
    const zh = this.lang === 'zh';
    const hasCampaign = Boolean(this.save.campaign?.active);
    const campStageNum = (this.save.campaign?.currentStageIndex ?? 0) + 1;
    const unlockedCount = this.save.unlockAllPreview ? this.titans.length : this.save.unlockedTitans.length;

    this.root.innerHTML = `
      <div class="screen title-screen">
        <div class="menu-topbar">
          <div class="menu-topbar__left">
            <span class="mecha-pill">GTDC-OS v2.6</span>
            <span class="mecha-pill">${unlockedCount}/${this.titans.length} ${zh ? '泰坦已解锁' : 'TITANS'}</span>
            <span class="mecha-pill">◆ ${this.save.archiveCoresFound.length}/7 ${zh ? '档案核心' : 'CORES'}</span>
          </div>
          <div class="menu-topbar__right">
            <span class="mecha-pill mecha-pill--gold">★ ${this.save.milestonePoints.toLocaleString()} MP</span>
            <button type="button" class="mecha-pill mecha-pill--btn${this.save.unlockAllPreview ? ' mecha-pill--active' : ''}" data-act="toggle-sandbox">
              ${this.save.unlockAllPreview ? (zh ? '沙盒全解锁: 开' : 'SANDBOX ALL: ON') : (zh ? '沙盒试玩全机体' : 'PREVIEW ALL TITANS')}
            </button>
            <button type="button" class="mecha-pill mecha-pill--btn" data-act="toggle-lang">
              ${zh ? 'EN / 中文' : '中文 / EN'}
            </button>
          </div>
        </div>

        <div class="title-main">
          <div class="title-left-col">
            <div>
              <div class="title-logo-kicker">${zh ? '单人3D怪兽格斗 · 都市破坏动作' : '3D DESTRUCTIBLE-CITY KAIJU BRAWLER'}</div>
              <h1 class="title-logo">KAIJU:<br/>TITAN MELEE</h1>
              <div class="title-logo-sub">${zh ? '怪兽大乱斗 · 泰坦纪元' : '怪兽大乱斗 · 泰坦纪元'}</div>
            </div>

            <div class="title-nav">
              <button type="button" class="mecha-btn mecha-btn--gold title-nav-btn" data-act="campaign">
                <span>${zh ? '战役剧情模式' : 'CAMPAIGN STORY'}</span>
                <span class="title-nav-btn__meta">
                  ${hasCampaign ? (zh ? `继续 第${campStageNum}关` : `STAGE ${campStageNum} / 7`) : (zh ? '7关赛拉星入侵战' : '7-STAGE INVASION')}
                </span>
              </button>

              <button type="button" class="mecha-btn title-nav-btn" data-act="versus">
                <span>${zh ? '快速对战 AI' : 'VERSUS AI'}</span>
                <span class="title-nav-btn__meta">${zh ? '自由机体 · 昼夜天气' : '1v1 ARENA · DAY/NIGHT'}</span>
              </button>

              <button type="button" class="mecha-btn title-nav-btn" data-act="rampage">
                <span>${zh ? '都市狂暴破坏' : 'DESTRUCTION RAMPAGE'}</span>
                <span class="title-nav-btn__meta">${zh ? '90秒城市拆迁冲分' : '90S CITY SCORE ATTACK'}</span>
              </button>

              <div class="title-nav-row">
                <button type="button" class="mecha-btn mecha-btn--ghost" data-act="gallery">
                  ${zh ? '3D图鉴与解锁' : 'ROSTER GALLERY'}
                </button>
                <button type="button" class="mecha-btn mecha-btn--ghost" data-act="movelist">
                  ${zh ? '招式与操作' : 'MOVE LIST'}
                </button>
              </div>

              <button type="button" class="mecha-btn mecha-btn--ghost title-nav-btn" data-act="settings">
                <span>${zh ? '系统设置' : 'SETTINGS'}</span>
                <span class="title-nav-btn__meta">${zh ? '画质 · 触控布局 · 音效' : 'GFX · TOUCH HUD · AUDIO'}</span>
              </button>
            </div>
          </div>
        </div>

        <div class="title-footer">
          <span>${zh ? '实时 3D 东京湾竞技场背景' : 'LIVE 3D ARENA BACKDROP · 8 PLAYABLE TITANS · 7 DESTRUCTIBLE CITIES'}</span>
          <span>${zh ? '支持多点触控 / 键盘 / 手柄' : 'MULTI-TOUCH · KEYBOARD · GAMEPAD'}</span>
        </div>
      </div>
    `;

    this.bindClick('campaign', () => this.callbacks.onNavigate('campaign_map'));
    this.bindClick('versus', () => {
      this.activeMode = 'versus';
      this.dossierTab = 'fighter';
      this.callbacks.onPreviewTitan(this.selectedPlayerTitanId);
      this.callbacks.onNavigate('versus_setup');
    });
    this.bindClick('rampage', () => {
      this.activeMode = 'rampage';
      this.dossierTab = 'fighter';
      this.callbacks.onPreviewTitan(this.selectedPlayerTitanId);
      this.callbacks.onNavigate('rampage_setup');
    });
    this.bindClick('gallery', () => {
      this.callbacks.onPreviewTitan(this.selectedPlayerTitanId);
      this.callbacks.onNavigate('roster_gallery');
    });
    this.bindClick('movelist', () => this.callbacks.onOpenMoveList(this.selectedPlayerTitanId));
    this.bindClick('settings', () => this.callbacks.onNavigate('settings'));
    this.bindClick('toggle-lang', () => {
      this.callbacks.onUpdateSettings({ language: this.lang === 'en' ? 'zh' : 'en' });
    });
    this.bindClick('toggle-sandbox', () => {
      this.callbacks.onToggleUnlockAllPreview(!this.save.unlockAllPreview);
    });
  }

  private renderCampaignMap(): void {
    const zh = this.lang === 'zh';
    const selectedStage = this.stages[this.selectedCampaignStageIndex] ?? this.stages[0];
    const bossId = resolveCampaignBoss(selectedStage, this.selectedPlayerTitanId);
    const bossTitan = this.titansById.get(bossId) ?? this.titans[0];
    const stageTitle = formatStageTitle(selectedStage, this.lang);
    const bossTitle = formatTitanTitle(bossTitan, this.lang);
    const bestRank = this.save.stageBestRanks[selectedStage.id];
    const coreFound = this.save.archiveCoresFound.includes(selectedStage.id);
    const hasResume = Boolean(this.save.campaign?.active);

    // Resolve visual map pin coordinates with clear separation between Osaka & Tokyo
    const getDisplayPin = (stage: StageConfig): { xPct: number; yPct: number } => {
      if (stage.id === 'osaka_citadel') return { xPct: 76, yPct: 50 };
      if (stage.id === 'tokyo_harbor') return { xPct: 87, yPct: 39 };
      if (stage.id === 'golden_strait') return { xPct: 16, yPct: 47 };
      return stage.mapPin;
    };

    // Build SVG assault polyline connecting all 7 stage pins
    const polylinePoints = this.stages
      .map((s) => {
        const p = getDisplayPin(s);
        return `${p.xPct * 10},${p.yPct * 5}`;
      })
      .join(' ');

    const pinsHtml = this.stages
      .map((stage, idx) => {
        const cleared = Boolean(this.save.stageBestRanks[stage.id]);
        const isSelected = idx === this.selectedCampaignStageIndex;
        const isFinal = stage.campaignOrder === 7;
        const pin = getDisplayPin(stage);
        const cls = [
          'map-pin',
          cleared ? 'is-cleared' : '',
          isSelected ? 'is-selected' : '',
          isFinal ? 'is-final' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const lbl = zh ? stage.displayNameZh : stage.displayName;
        return `
          <button type="button" class="${cls}" style="left:${pin.xPct}%;top:${pin.yPct}%;" data-stage-idx="${idx}">
            <span class="map-pin__dot">${cleared ? '✓' : stage.campaignOrder}</span>
            <span class="map-pin__label">${escapeHtml(lbl)}</span>
          </button>
        `;
      })
      .join('');

    const diffPills = (['easy', 'normal', 'hard'] as Difficulty[])
      .map((d) => {
        const active = this.selectedDifficulty === d ? ' mecha-pill--active' : '';
        const text =
          d === 'easy'
            ? zh
              ? '简单 (无限续关)'
              : 'EASY (∞ CONT)'
            : d === 'normal'
              ? zh
                ? '普通 (1.25x MP)'
                : 'NORMAL (1.25x)'
              : zh
                ? '困难 (1.6x MP)'
                : 'HARD (1.6x)';
        return `<button type="button" class="mecha-pill mecha-pill--btn${active}" data-diff="${d}">${text}</button>`;
      })
      .join('');

    this.root.innerHTML = `
      <div class="screen screen--backdrop">
        <div class="menu-topbar">
          <div class="menu-topbar__left">
            <button type="button" class="mecha-btn mecha-btn--ghost" style="padding:6px 14px;" data-act="back">◀ ${zh ? '返回' : 'BACK'}</button>
            <div class="screen-heading">
              <h2>${zh ? '赛拉星入侵 · 战役星图' : 'XYLAR INVASION · CAMPAIGN MAP'}</h2>
              <span>${zh ? '7大毁灭战区' : '7-STAGE GLOBAL GAUNTLET'}</span>
            </div>
          </div>
          <div class="menu-topbar__right">
            <span class="mecha-pill mecha-pill--gold">★ ${this.save.milestonePoints.toLocaleString()} MP</span>
          </div>
        </div>

        <div class="campaign-body">
          <div class="mecha-panel world-map-frame">
            <svg class="world-map-svg" viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="xylarArc" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#38E4FF"/>
                  <stop offset="55%" stop-color="#FFD447"/>
                  <stop offset="100%" stop-color="#FF3555"/>
                </linearGradient>
              </defs>
              <!-- Tactical Lat/Long Radar Grid -->
              <g stroke="rgba(56,228,255,0.12)" stroke-width="1">
                <line x1="0" y1="100" x2="1000" y2="100"/>
                <line x1="0" y1="200" x2="1000" y2="200"/>
                <line x1="0" y1="300" x2="1000" y2="300"/>
                <line x1="0" y1="400" x2="1000" y2="400"/>
                <line x1="200" y1="0" x2="200" y2="500"/>
                <line x1="400" y1="0" x2="400" y2="500"/>
                <line x1="600" y1="0" x2="600" y2="500"/>
                <line x1="800" y1="0" x2="800" y2="500"/>
              </g>
              <!-- Stylized Holographic Continents -->
              <g fill="rgba(26,64,108,0.42)" stroke="rgba(56,228,255,0.38)" stroke-width="1.4">
                <path d="M70,130 L175,115 L245,155 L220,230 L165,255 L110,210 Z"/>
                <path d="M210,285 L285,305 L270,420 L215,445 L185,355 Z"/>
                <path d="M430,115 L540,105 L570,170 L490,190 L440,165 Z"/>
                <path d="M445,210 L565,215 L580,355 L505,405 L445,310 Z"/>
                <path d="M580,120 L835,110 L890,195 L825,275 L665,260 L585,205 Z"/>
                <path d="M735,325 L865,335 L875,415 L765,420 Z"/>
              </g>
              <!-- Orbital Dreadnought Halo at top -->
              <ellipse cx="500" cy="55" rx="180" ry="26" fill="none" stroke="rgba(255,53,85,0.45)" stroke-dasharray="8 6" stroke-width="1.5"/>
              <!-- Xylar Assault Trajectory -->
              <polyline points="${polylinePoints}" fill="none" stroke="url(#xylarArc)" stroke-width="3" stroke-dasharray="10 6" opacity="0.88"/>
            </svg>
            ${pinsHtml}
          </div>

          <div class="mecha-panel mission-brief">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span class="dossier-badge" style="border-color:var(--gold);color:var(--gold);">STAGE 0${selectedStage.campaignOrder} / 07</span>
                <span class="dossier-badge">${escapeHtml(formatLightingLabel(selectedStage.defaultLighting, this.lang))}</span>
              </div>
              <h3 style="margin:6px 0 2px;font-family:var(--font-display);font-size:clamp(18px,3.2vh,28px);letter-spacing:0.08em;">
                ${escapeHtml(stageTitle.primary)}
              </h3>
              <div style="font-size:clamp(10px,1.4vh,13px);color:var(--text-sub);">
                ${escapeHtml(stageTitle.sub)} · ${escapeHtml(selectedStage.regionLabel)}
              </div>
            </div>

            <div class="mission-boss-box">
              ${renderTitanEmblemSvg(bossTitan)}
              <div style="min-width:0;">
                <div style="font-size:clamp(9px,1.25vh,11px);font-weight:800;letter-spacing:0.1em;color:#ff8ea0;">
                  ${zh ? '区域守关 BOSS' : 'STAGE BOSS INTERCEPT'}
                </div>
                <div style="font-family:var(--font-display);font-size:clamp(15px,2.5vh,22px);font-weight:900;color:#fff;">
                  ${escapeHtml(bossTitle.primary)}
                </div>
                <div style="font-size:clamp(10px,1.35vh,12px);color:var(--text-sub);">
                  ${escapeHtml(bossTitle.sub)} · BOSS HP ${bossTitan.bossHp}
                </div>
              </div>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              <span class="dossier-badge">${zh ? '地形机制' : 'HAZARD'}: ${escapeHtml(formatHazardLabel(selectedStage.hazard.type, this.lang))}</span>
              <span class="dossier-badge">${zh ? '最佳评级' : 'BEST RANK'}: ${bestRank ?? '—'}</span>
              <span class="dossier-badge" style="${coreFound ? 'border-color:var(--gold);color:var(--gold);' : ''}">
                ${zh ? '档案核心' : 'ARCHIVE CORE'}: ${coreFound ? '1/1 ★' : '0/1'}
              </span>
            </div>

            <div class="mission-dispatch">
              <strong>${escapeHtml(selectedStage.storyDispatchSpeaker.toUpperCase())}</strong>
              "${escapeHtml(selectedStage.storyDispatchText)}"
            </div>

            <div>
              <div class="setup-group__label">${zh ? '难度选择' : 'DIFFICULTY'}</div>
              <div class="setup-pill-wrap">${diffPills}</div>
            </div>

            <div class="dossier-cta-row">
              ${
                hasResume
                  ? `<button type="button" class="mecha-btn" data-act="resume-campaign">${zh ? `继续 第${(this.save.campaign?.currentStageIndex ?? 0) + 1}关` : `RESUME STG ${(this.save.campaign?.currentStageIndex ?? 0) + 1}`}</button>`
                  : ''
              }
              <button type="button" class="mecha-btn mecha-btn--gold" data-act="choose-fighter">
                ${zh ? '选择出战泰坦 ▶' : 'SELECT TITAN & LAUNCH ▶'}
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindClick('back', () => this.callbacks.onNavigate('title'));
    this.root.querySelectorAll<HTMLButtonElement>('[data-stage-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedCampaignStageIndex = Number(btn.dataset.stageIdx ?? 0);
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedDifficulty = btn.dataset.diff as Difficulty;
        this.render();
      });
    });
    this.bindClick('choose-fighter', () => {
      this.activeMode = 'campaign';
      this.dossierTab = 'fighter';
      this.callbacks.onPreviewTitan(this.selectedPlayerTitanId);
      this.callbacks.onNavigate('character_select');
    });
    this.bindClick('resume-campaign', () => {
      const run = this.save.campaign;
      if (!run) return;
      const stage = this.stages[run.currentStageIndex] ?? this.stages[0];
      const cpuId = resolveCampaignBoss(stage, run.playerTitanId);
      this.callbacks.onLaunchBattle({
        mode: 'campaign',
        stageId: stage.id,
        playerTitanId: run.playerTitanId,
        cpuTitanId: cpuId,
        difficulty: run.difficulty,
        lightingVariant: stage.defaultLighting,
        campaignStageIndex: run.currentStageIndex,
      });
    });
  }

  private renderCharacterSelect(): void {
    const zh = this.lang === 'zh';
    const titan = this.titansById.get(this.selectedPlayerTitanId) ?? this.titans[0];
    const isUnlocked = this.isTitanUnlocked(titan.id);
    const title = formatTitanTitle(titan, this.lang);
    const resChips = extractResistanceChips(titan, this.lang);

    const isVersus = this.currentScreen === 'versus_setup';
    const isRampage = this.currentScreen === 'rampage_setup';
    const isGallery = this.currentScreen === 'roster_gallery';
    const hasArenaTab = isVersus || isRampage;

    const selectedStage = this.stagesById.get(this.selectedStageId) ?? this.stages[0];
    if (!selectedStage.supportedLightingVariants.includes(this.selectedLighting)) {
      this.selectedLighting = selectedStage.defaultLighting;
    }

    const headingText = isVersus
      ? zh
        ? '快速对战 AI'
        : 'VERSUS AI SETUP'
      : isRampage
        ? zh
          ? '都市狂暴破坏'
          : 'DESTRUCTION RAMPAGE'
        : isGallery
          ? zh
            ? '3D泰坦图鉴与解锁'
            : 'TITAN ROSTER & GALLERY'
          : zh
            ? `战役出战选择 · 第${this.selectedCampaignStageIndex + 1}关`
            : `CAMPAIGN SELECT · STAGE 0${this.selectedCampaignStageIndex + 1}`;

    const dockHtml = this.titans
      .map((t) => {
        const unlocked = this.isTitanUnlocked(t.id);
        const owned = this.save.unlockedTitans.includes(t.id);
        const selected = t.id === titan.id;
        const cls = [
          'roster-card',
          selected ? 'is-selected' : '',
          !unlocked ? 'is-locked' : '',
        ]
          .filter(Boolean)
          .join(' ');
        let badgeHtml = '';
        if (!unlocked) {
          badgeHtml = `<span class="roster-card__badge roster-card__badge--lock">🔒</span>`;
        } else if (!owned && this.save.unlockAllPreview) {
          badgeHtml = `<span class="roster-card__badge">FREE</span>`;
        } else if (t.id === 'aureus_07') {
          badgeHtml = `<span class="roster-card__badge">★</span>`;
        }
        return `
          <button type="button" class="${cls}" style="border-bottom:3px solid ${t.accentColorHex};" data-pick-titan="${t.id}">
            ${badgeHtml}
            ${renderTitanEmblemSvg(t)}
            <span class="roster-card__name">${escapeHtml(zh ? t.displayNameZh : t.displayName)}</span>
          </button>
        `;
      })
      .join('');

    const statBar = (label: string, val: number) => `
      <div class="stat-row">
        <div class="stat-row__head"><span>${label}</span><strong>${val}</strong></div>
        <div class="stat-bar"><div class="stat-bar__fill" style="width:${Math.min(100, val)}%;"></div></div>
      </div>
    `;

    let dossierInnerHtml = '';
    if (hasArenaTab && this.dossierTab === 'arena') {
      const cpuButtons = this.titans
        .map((t) => {
          const active = t.id === this.selectedCpuTitanId ? ' mecha-pill--active' : '';
          return `<button type="button" class="mecha-pill mecha-pill--btn${active}" data-pick-cpu="${t.id}">${escapeHtml(zh ? t.displayNameZh : t.displayName)}</button>`;
        })
        .join('');

      const stageButtons = this.stages
        .map((s) => {
          const stageOk = this.isStageUnlocked(s.id);
          const active = s.id === selectedStage.id ? ' mecha-pill--active' : '';
          return `<button type="button" class="mecha-pill mecha-pill--btn${active}" ${!stageOk ? 'disabled' : ''} data-pick-stage="${s.id}">
            ${!stageOk ? '🔒 ' : ''}${escapeHtml(zh ? s.displayNameZh : s.displayName)}
          </button>`;
        })
        .join('');

      const lightingButtons = selectedStage.supportedLightingVariants
        .map((v) => {
          const active = v === this.selectedLighting ? ' mecha-pill--active' : '';
          return `<button type="button" class="mecha-pill mecha-pill--btn${active}" data-pick-light="${v}">${escapeHtml(formatLightingLabel(v, this.lang))}</button>`;
        })
        .join('');

      const diffButtons = (['easy', 'normal', 'hard'] as Difficulty[])
        .map((d) => {
          const active = d === this.selectedDifficulty ? ' mecha-pill--active' : '';
          return `<button type="button" class="mecha-pill mecha-pill--btn${active}" data-pick-diff="${d}">${d.toUpperCase()}</button>`;
        })
        .join('');

      dossierInnerHtml = `
        <div class="setup-grid">
          ${
            isVersus
              ? `<div><div class="setup-group__label">${zh ? '对手泰坦 (CPU)' : 'OPPONENT TITAN (CPU)'}</div><div class="setup-pill-wrap">${cpuButtons}</div></div>`
              : ''
          }
          <div>
            <div class="setup-group__label">${zh ? '战斗城市舞台' : 'DESTRUCTIBLE ARENA'}</div>
            <div class="setup-pill-wrap">${stageButtons}</div>
          </div>
          <div>
            <div class="setup-group__label">${zh ? '时间与气候光照' : 'TIME OF DAY / WEATHER'}</div>
            <div class="setup-pill-wrap">${lightingButtons}</div>
          </div>
          <div>
            <div class="setup-group__label">${zh ? 'AI 难度' : 'AI DIFFICULTY'}</div>
            <div class="setup-pill-wrap">${diffButtons}</div>
          </div>
        </div>
      `;
    } else {
      dossierInnerHtml = `
        <div class="dossier-header">
          <div class="dossier-title">
            <h3 style="color:${titan.accentColorHex};">${escapeHtml(title.primary)}</h3>
            <div class="dossier-title__sub">${escapeHtml(title.sub)} · ${escapeHtml(zh ? titan.titleZh : titan.title)}</div>
          </div>
          <div class="dossier-badges">
            <span class="dossier-badge">${escapeHtml(formatWeightClass(titan.weightClass, this.lang))}</span>
            <span class="dossier-badge">${titan.heightMeters}m · HP ${titan.maxHp}</span>
            ${titan.canFly ? `<span class="dossier-badge" style="border-color:var(--gold);color:var(--gold);">${zh ? '可飞行' : 'FLIGHT'}</span>` : ''}
            ${titan.hasSuperArmorOnHeavy ? `<span class="dossier-badge" style="border-color:var(--gold);color:var(--gold);">${zh ? '重击霸体' : 'SUPER ARMOR'}</span>` : ''}
          </div>
        </div>

        <div class="dossier-stats">
          ${statBar(zh ? '攻击 POWER' : 'POWER', titan.statsDisplay.power)}
          ${statBar(zh ? '装甲 ARMOR' : 'ARMOR', titan.statsDisplay.armor)}
          ${statBar(zh ? '速度 SPEED' : 'SPEED', titan.statsDisplay.speed)}
          ${statBar(zh ? '能量 ENERGY' : 'ENERGY', titan.statsDisplay.energy)}
        </div>

        <div class="dossier-res-row">
          ${resChips
            .map((c) => `<span class="res-chip res-chip--${c.kind}">${escapeHtml(c.label)} ${c.deltaText}</span>`)
            .join('')}
        </div>

        <div class="dossier-specials">
          <div class="special-callout">
            <div class="special-callout__tag">${zh ? '专属射线 BEAM' : 'SIGNATURE BEAM'}</div>
            <div class="special-callout__name">${escapeHtml(zh ? titan.beam.nameZh : titan.beam.name)}</div>
          </div>
          <div class="special-callout special-callout--ult">
            <div class="special-callout__tag">★ ${zh ? '怒气必杀 RAGE ULT' : 'RAGE ULTIMATE'}</div>
            <div class="special-callout__name">${escapeHtml(zh ? titan.rageUltimate.nameZh : titan.rageUltimate.name)}</div>
          </div>
        </div>
      `;
    }

    // Match summary strip when in Versus/Rampage
    const matchMetaChip = hasArenaTab
      ? `<div style="font-size:clamp(9.5px,1.35vh,12px);color:var(--cyan-bright);display:flex;justify-content:space-between;align-items:center;gap:6px;padding:4px 8px;border-radius:4px;background:rgba(10,24,48,0.72);border:1px solid rgba(56,228,255,0.28);">
          <span>${isVersus ? `VS ${escapeHtml((this.titansById.get(this.selectedCpuTitanId)?.displayName ?? 'CPU'))} · ` : ''}${escapeHtml(formatStageTitle(selectedStage, this.lang).primary)} (${escapeHtml(formatLightingLabel(this.selectedLighting, this.lang))})</span>
          <span style="color:var(--gold);font-weight:800;">${this.selectedDifficulty.toUpperCase()}</span>
        </div>`
      : '';

    const canBuyWithMp = this.save.milestonePoints >= titan.unlockCostMp;
    let primaryActionHtml = '';
    if (isGallery) {
      if (!isUnlocked) {
        primaryActionHtml = `<button type="button" class="mecha-btn mecha-btn--gold" ${!canBuyWithMp ? 'disabled' : ''} data-act="unlock-mp">
          ${zh ? `消耗 ${titan.unlockCostMp} MP 立即解锁` : `UNLOCK (${titan.unlockCostMp} MP)`}
        </button>`;
      } else {
        primaryActionHtml = `<button type="button" class="mecha-btn mecha-btn--gold" data-act="roar-btn">
          ${zh ? '触发专属咆哮动作' : 'TRIGGER ROAR & POSE'}
        </button>`;
      }
    } else if (!isUnlocked) {
      primaryActionHtml = `<button type="button" class="mecha-btn mecha-btn--gold" ${!canBuyWithMp ? 'disabled' : ''} data-act="unlock-mp">
        ${zh ? `解锁 (${titan.unlockCostMp} MP 或 通关第${titan.unlockCampaignStage}关)` : `UNLOCK (${titan.unlockCostMp} MP / STG ${titan.unlockCampaignStage})`}
      </button>`;
    } else {
      primaryActionHtml = `<button type="button" class="mecha-btn mecha-btn--gold" data-act="launch">
        ⚡ ${zh ? '立即出击开战!' : 'LAUNCH BATTLE!'}
      </button>`;
    }

    this.root.innerHTML = `
      <div class="screen charsel-screen">
        <div class="menu-topbar">
          <div class="menu-topbar__left">
            <button type="button" class="mecha-btn mecha-btn--ghost" style="padding:6px 14px;" data-act="back">◀ ${zh ? '返回' : 'BACK'}</button>
            <div class="screen-heading">
              <h2>${escapeHtml(headingText)}</h2>
            </div>
          </div>
          <div class="menu-topbar__right">
            <span class="mecha-pill mecha-pill--gold">★ ${this.save.milestonePoints.toLocaleString()} MP</span>
            <button type="button" class="mecha-pill mecha-pill--btn${this.save.unlockAllPreview ? ' mecha-pill--active' : ''}" data-act="toggle-sandbox">
              ${this.save.unlockAllPreview ? (zh ? '沙盒全解锁: 开' : 'UNLOCK ALL SANDBOX: ON') : (zh ? '开启沙盒试玩全机体' : 'UNLOCK ALL SANDBOX: OFF')}
            </button>
          </div>
        </div>

        <div class="charsel-body">
          <div class="turntable-stage-pad" data-turntable="1">
            <span class="mecha-pill" style="background:rgba(6,12,24,0.72);border-color:${titan.accentColorHex};">
              ${escapeHtml(formatFaction(titan.faction, this.lang))}
            </span>
            <div class="turntable-hint">
              ${zh ? '↔ 左右拖动旋转 3D 模型 · 点击触发咆哮' : '↔ DRAG TO ROTATE 3D TITAN · TAP TO ROAR'}
            </div>
          </div>

          <div class="mecha-panel dossier-card">
            ${
              hasArenaTab
                ? `<div class="dossier-tabs">
                    <button type="button" class="mecha-pill mecha-pill--btn${this.dossierTab === 'fighter' ? ' mecha-pill--active' : ''}" data-dtab="fighter">${zh ? '机体档案' : 'TITAN DOSSIER'}</button>
                    <button type="button" class="mecha-pill mecha-pill--btn${this.dossierTab === 'arena' ? ' mecha-pill--active' : ''}" data-dtab="arena">${zh ? '舞台 / 对手 / 天气' : 'ARENA / OPPONENT / WEATHER'}</button>
                  </div>`
                : ''
            }
            ${dossierInnerHtml}
            ${matchMetaChip}
            <div class="dossier-cta-row">
              <button type="button" class="mecha-btn mecha-btn--ghost" data-act="movelist">
                ${zh ? '招式表' : 'MOVE LIST'}
              </button>
              ${primaryActionHtml}
            </div>
          </div>
        </div>

        <div class="roster-dock">${dockHtml}</div>
      </div>
    `;

    // Bind turntable drag & tap-to-roar
    const pad = this.root.querySelector('[data-turntable]') as HTMLElement | null;
    if (pad) {
      let dragPointer: number | null = null;
      let lastX = 0;
      let totalMove = 0;
      pad.addEventListener('pointerdown', (e) => {
        dragPointer = e.pointerId;
        lastX = e.clientX;
        totalMove = 0;
        try {
          pad.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      });
      pad.addEventListener('pointermove', (e) => {
        if (e.pointerId !== dragPointer) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        totalMove += Math.abs(dx);
        this.callbacks.onTurntableDrag(dx);
      });
      const endDrag = (e: PointerEvent) => {
        if (e.pointerId !== dragPointer) return;
        dragPointer = null;
        if (totalMove < 8) {
          this.callbacks.onTurntableRoar();
        }
      };
      pad.addEventListener('pointerup', endDrag);
      pad.addEventListener('pointercancel', endDrag);
    }

    this.bindClick('back', () => {
      if (this.currentScreen === 'character_select') {
        this.callbacks.onNavigate('campaign_map');
      } else {
        this.callbacks.onNavigate('title');
      }
    });
    this.bindClick('toggle-sandbox', () => {
      this.callbacks.onToggleUnlockAllPreview(!this.save.unlockAllPreview);
    });
    this.bindClick('movelist', () => this.callbacks.onOpenMoveList(titan.id));
    this.bindClick('roar-btn', () => this.callbacks.onTurntableRoar());
    this.bindClick('unlock-mp', () => {
      if (this.callbacks.onUnlockTitanWithMp(titan.id)) {
        this.render();
      }
    });
    this.bindClick('launch', () => this.launchFromCurrentSelection());

    this.root.querySelectorAll<HTMLButtonElement>('[data-dtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.dossierTab = btn.dataset.dtab as 'fighter' | 'arena';
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-titan]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.pickTitan as TitanId;
        this.selectedPlayerTitanId = id;
        if (this.selectedCpuTitanId === id) {
          this.selectedCpuTitanId = id === 'aureus_07' ? 'atomic_rex' : 'aureus_07';
        }
        this.callbacks.onPreviewTitan(id);
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-cpu]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedCpuTitanId = btn.dataset.pickCpu as TitanId;
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.pickStage as StageId;
        this.selectedStageId = id;
        const stg = this.stagesById.get(id);
        if (stg) this.selectedLighting = stg.defaultLighting;
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-light]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedLighting = btn.dataset.pickLight as LightingVariant;
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedDifficulty = btn.dataset.pickDiff as Difficulty;
        this.render();
      });
    });
  }

  private launchFromCurrentSelection(): void {
    if (this.currentScreen === 'character_select') {
      const stage = this.stages[this.selectedCampaignStageIndex] ?? this.stages[0];
      const cpuId = resolveCampaignBoss(stage, this.selectedPlayerTitanId);
      this.callbacks.onLaunchBattle({
        mode: 'campaign',
        stageId: stage.id,
        playerTitanId: this.selectedPlayerTitanId,
        cpuTitanId: cpuId,
        difficulty: this.selectedDifficulty,
        lightingVariant: stage.defaultLighting,
        campaignStageIndex: this.selectedCampaignStageIndex,
      });
      return;
    }

    const stage = this.stagesById.get(this.selectedStageId) ?? this.stages[0];
    const mode: GameMode = this.currentScreen === 'rampage_setup' ? 'rampage' : 'versus';
    const cpuId =
      mode === 'rampage'
        ? resolveCampaignBoss(stage, this.selectedPlayerTitanId)
        : this.selectedCpuTitanId;

    this.callbacks.onLaunchBattle({
      mode,
      stageId: stage.id,
      playerTitanId: this.selectedPlayerTitanId,
      cpuTitanId: cpuId,
      difficulty: this.selectedDifficulty,
      lightingVariant: this.selectedLighting,
    });
  }

  private renderVsSplash(): void {
    const data = this.vsSplashData;
    if (!data) return;
    const zh = this.lang === 'zh';
    const pTitle = formatTitanTitle(data.playerTitan, this.lang);
    const cTitle = formatTitanTitle(data.cpuTitan, this.lang);
    const sTitle = formatStageTitle(data.stage, this.lang);

    this.root.innerHTML = `
      <div class="screen vs-splash" data-act="skip-splash">
        <div class="vs-split">
          <div class="mecha-panel vs-card" style="border-color:${data.playerTitan.accentColorHex};">
            <span class="dossier-badge">P1 · ${escapeHtml(formatWeightClass(data.playerTitan.weightClass, this.lang))}</span>
            ${renderTitanEmblemSvg(data.playerTitan)}
            <h3 style="color:${data.playerTitan.accentColorHex};">${escapeHtml(pTitle.primary)}</h3>
            <span style="color:var(--text-sub);font-size:clamp(11px,1.6vh,14px);">${escapeHtml(pTitle.sub)}</span>
          </div>

          <div class="vs-badge">VS</div>

          <div class="mecha-panel vs-card" style="border-color:${data.cpuTitan.accentColorHex};">
            <span class="dossier-badge" style="border-color:var(--crimson);color:#ff9eb0;">
              ${data.mode === 'campaign' ? 'STAGE BOSS' : data.mode === 'rampage' ? 'RIVAL AMBUSH' : 'CPU CHALLENGER'}
            </span>
            ${renderTitanEmblemSvg(data.cpuTitan)}
            <h3 style="color:${data.cpuTitan.accentColorHex};">${escapeHtml(cTitle.primary)}</h3>
            <span style="color:var(--text-sub);font-size:clamp(11px,1.6vh,14px);">${escapeHtml(cTitle.sub)}</span>
          </div>
        </div>

        <div class="mecha-panel vs-dispatch-box">
          <div style="font-family:var(--font-display);font-size:clamp(13px,2.1vh,19px);font-weight:900;color:var(--gold);letter-spacing:0.12em;">
            ${escapeHtml(sTitle.primary.toUpperCase())} · ${escapeHtml(sTitle.sub)} · ${escapeHtml(formatLightingLabel(data.lightingVariant, this.lang))}
          </div>
          <div style="margin-top:6px;font-size:clamp(11px,1.55vh,14px);color:var(--text-main);line-height:1.4;">
            <strong style="color:var(--cyan);">${escapeHtml(data.stage.storyDispatchSpeaker)}:</strong>
            "${escapeHtml(data.stage.storyDispatchText)}"
          </div>
          <div style="margin-top:8px;font-size:clamp(10px,1.35vh,12px);color:var(--gold-bright);letter-spacing:0.14em;">
            ${data.readyToSkip ? (zh ? '▶ 点击屏幕立即进入战场' : '▶ TAP ANYWHERE TO DEPLOY') : (zh ? '正在加载 3D 破坏城市竞技场...' : 'DEPLOYING 3D DESTRUCTIBLE ARENA...')}
          </div>
        </div>
      </div>
    `;

    this.bindClick('skip-splash', () => {
      if (this.vsSplashData?.readyToSkip) {
        this.callbacks.onSkipVsSplash();
      }
    });
  }

  private renderPause(): void {
    const zh = this.lang === 'zh';
    const touchOn = this.callbacks.isDesktopTouchEnabled();

    this.root.innerHTML = `
      <div class="screen screen--backdrop center-modal-wrap">
        <div class="mecha-panel pause-card">
          <h2>${zh ? '战斗暂停' : 'PAUSED'}</h2>
          <button type="button" class="mecha-btn mecha-btn--gold" data-act="resume">${zh ? '继续战斗' : 'RESUME BATTLE'}</button>
          <button type="button" class="mecha-btn" data-act="movelist">${zh ? '招式表与操作说明' : 'MOVE LIST & CONTROLS'}</button>
          <button type="button" class="mecha-btn" data-act="toggle-touch">
            ${zh ? `虚拟触控面板: ${touchOn ? '开' : '关'}` : `TOUCH CONTROLS: ${touchOn ? 'ON' : 'OFF'}`}
          </button>
          <button type="button" class="mecha-btn" data-act="settings">${zh ? '画质 / 音效 / 触控设置' : 'SETTINGS'}</button>
          <button type="button" class="mecha-btn mecha-btn--ghost" data-act="restart">${zh ? '重新开始本场战斗' : 'RESTART MATCH'}</button>
          <button type="button" class="mecha-btn mecha-btn--crimson" data-act="quit">${zh ? '返回主菜单' : 'QUIT TO TITLE'}</button>
        </div>
      </div>
    `;

    this.bindClick('resume', () => this.callbacks.onResumeBattle());
    this.bindClick('movelist', () => this.callbacks.onOpenMoveList(this.selectedPlayerTitanId));
    this.bindClick('toggle-touch', () => {
      this.callbacks.onToggleDesktopTouch();
      this.render();
    });
    this.bindClick('settings', () => this.callbacks.onNavigate('settings'));
    this.bindClick('restart', () => this.callbacks.onRestartMatch());
    this.bindClick('quit', () => this.callbacks.onQuitToTitle());
  }

  private renderResult(): void {
    const r = this.lastResult;
    if (!r) return;
    const zh = this.lang === 'zh';
    const isEnding = this.currentScreen === 'campaign_ending';
    const stage = this.stagesById.get(r.stageId);
    const stageLabel = stage ? formatStageTitle(stage, this.lang).primary : r.stageId;

    const heading = isEnding
      ? zh
        ? '地球解放 · 战役通关!'
        : 'EARTH LIBERATED · CAMPAIGN CLEAR!'
      : r.victory
        ? zh
          ? '胜利 · TARGET NEUTRALIZED!'
          : 'VICTORY!'
        : zh
          ? '战败 · TITAN DOWN'
          : 'DEFEAT';

    const unlockedHtml = r.newlyUnlockedTitans
      .map((id) => {
        const t = this.titansById.get(id);
        if (!t) return '';
        const tName = formatTitanTitle(t, this.lang);
        return `
          <div class="unlock-celebration">
            ${renderTitanEmblemSvg(t)}
            <div>
              <div style="font-size:11px;font-weight:900;color:var(--gold);letter-spacing:0.12em;">★ ${zh ? '全新泰坦解锁!' : 'NEW TITAN UNLOCKED!'}</div>
              <div style="font-family:var(--font-display);font-size:clamp(15px,2.5vh,22px);font-weight:900;color:#fff;">
                ${escapeHtml(tName.primary)} · ${escapeHtml(tName.sub)}
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const coreBanner = r.archiveCoreFound
      ? `<div class="unlock-celebration" style="border-color:var(--cyan);">
          <div style="font-size:24px;">◆</div>
          <div>
            <div style="font-size:11px;font-weight:900;color:var(--cyan);letter-spacing:0.12em;">${zh ? '隐藏档案核心已回收!' : 'HIDDEN ARCHIVE CORE RECOVERED!'}</div>
            <div style="font-size:13px;color:#fff;">+250 MP · ${escapeHtml(stageLabel)}</div>
          </div>
        </div>`
      : '';

    const timeFormatted = `${Math.floor(r.elapsedSec / 60)}:${String(Math.floor(r.elapsedSec % 60)).padStart(2, '0')}`;
    const hasNextCampaign =
      r.victory &&
      r.mode === 'campaign' &&
      !r.campaignCompleted &&
      typeof r.campaignStageIndex === 'number' &&
      r.campaignStageIndex < this.stages.length - 1;
    const canContinue =
      !r.victory &&
      r.mode === 'campaign' &&
      (r.continuesRemaining === undefined || r.continuesRemaining > 0);

    this.root.innerHTML = `
      <div class="screen screen--backdrop center-modal-wrap">
        <div class="mecha-panel result-card">
          <div class="result-header">
            <div>
              <div style="font-size:11px;font-weight:800;letter-spacing:0.14em;color:var(--cyan);">
                ${escapeHtml(stageLabel.toUpperCase())} · ${r.mode.toUpperCase()}
              </div>
              <h2 class="result-title ${r.victory ? 'result-title--victory' : 'result-title--defeat'}">${heading}</h2>
            </div>
            ${r.victory ? `<div class="result-rank-stamp">${r.rank}</div>` : ''}
          </div>

          <div class="result-stats-grid">
            <div class="result-stat">
              <span>${zh ? '总造成伤害' : 'DAMAGE DEALT'}</span>
              <strong>${Math.round(r.damageDealt).toLocaleString()}</strong>
            </div>
            <div class="result-stat">
              <span>${zh ? '城市破坏率' : 'CITY DESTRUCTION'}</span>
              <strong>${Math.round(r.destructionPct)}%</strong>
            </div>
            <div class="result-stat">
              <span>${zh ? '最高连击' : 'MAX COMBO'}</span>
              <strong>${r.maxCombo} HITS</strong>
            </div>
            <div class="result-stat">
              <span>${zh ? '战斗耗时' : 'TIME'}</span>
              <strong>${timeFormatted}</strong>
            </div>
            <div class="result-stat">
              <span>${zh ? '战斗积分' : 'SCORE'}</span>
              <strong>${r.score.toLocaleString()}</strong>
            </div>
            <div class="result-stat result-stat--mp">
              <span>${zh ? '里程碑点数' : 'MILESTONE PTS'}</span>
              <strong>+${r.milestonePointsEarned} MP</strong>
            </div>
          </div>

          ${unlockedHtml}
          ${coreBanner}

          <div class="result-actions">
            <button type="button" class="mecha-btn mecha-btn--ghost" data-act="title">${zh ? '返回主菜单' : 'TITLE'}</button>
            ${
              r.mode === 'campaign'
                ? `<button type="button" class="mecha-btn mecha-btn--ghost" data-act="map">${zh ? '战役星图' : 'WORLD MAP'}</button>`
                : `<button type="button" class="mecha-btn mecha-btn--ghost" data-act="change">${zh ? '更换泰坦' : 'CHANGE FIGHTER'}</button>`
            }
            <button type="button" class="mecha-btn" data-act="rematch">${zh ? '再来一局' : 'REMATCH'}</button>
            ${
              hasNextCampaign
                ? `<button type="button" class="mecha-btn mecha-btn--gold" data-act="next-stage">${zh ? '进入下一关 ▶' : 'NEXT STAGE ▶'}</button>`
                : ''
            }
            ${
              canContinue
                ? `<button type="button" class="mecha-btn mecha-btn--gold" data-act="continue">${zh ? `续关挑战${r.continuesRemaining && r.continuesRemaining < 99 ? ` (剩余 ${r.continuesRemaining})` : ''}` : `CONTINUE${r.continuesRemaining && r.continuesRemaining < 99 ? ` (${r.continuesRemaining} LEFT)` : ''}`}</button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    this.bindClick('title', () => this.callbacks.onQuitToTitle());
    this.bindClick('map', () => this.callbacks.onNavigate('campaign_map'));
    this.bindClick('change', () => {
      this.callbacks.onPreviewTitan(this.selectedPlayerTitanId);
      this.callbacks.onNavigate(r.mode === 'rampage' ? 'rampage_setup' : 'versus_setup');
    });
    this.bindClick('rematch', () => this.callbacks.onRestartMatch());
    this.bindClick('next-stage', () => this.callbacks.onCampaignNextStage());
    this.bindClick('continue', () => this.callbacks.onCampaignContinue());
  }

  private renderSettings(): void {
    const s = this.save.settings;
    const zh = this.lang === 'zh';
    const touchOn = this.callbacks.isDesktopTouchEnabled();

    const qualBtn = (q: UserSettings['graphicsQuality'], label: string) =>
      `<button type="button" class="mecha-pill mecha-pill--btn${s.graphicsQuality === q ? ' mecha-pill--active' : ''}" data-set-gfx="${q}">${label}</button>`;

    this.root.innerHTML = `
      <div class="screen screen--backdrop center-modal-wrap">
        <div class="mecha-panel settings-card">
          <div class="menu-topbar">
            <div class="screen-heading">
              <h2>${zh ? '系统设置' : 'SETTINGS'}</h2>
              <span>${zh ? '音频 · 画面 · 移动端触控' : 'AUDIO · GRAPHICS · MOBILE HUD'}</span>
            </div>
            <button type="button" class="mecha-btn mecha-btn--gold" style="padding:6px 16px;" data-act="close-settings">
              ${zh ? '完成' : 'DONE'}
            </button>
          </div>

          <div class="settings-grid">
            <div class="setting-item">
              <div class="setting-item__row"><span>${zh ? '主音量' : 'MASTER VOLUME'}</span><span>${Math.round(s.masterVolume * 100)}%</span></div>
              <input type="range" min="0" max="100" value="${Math.round(s.masterVolume * 100)}" data-range="masterVolume" />
            </div>

            <div class="setting-item">
              <div class="setting-item__row"><span>${zh ? '音效音量' : 'SFX VOLUME'}</span><span>${Math.round(s.sfxVolume * 100)}%</span></div>
              <input type="range" min="0" max="100" value="${Math.round(s.sfxVolume * 100)}" data-range="sfxVolume" />
            </div>

            <div class="setting-item">
              <div class="setting-item__row"><span>${zh ? '音乐音量' : 'MUSIC VOLUME'}</span><span>${Math.round(s.musicVolume * 100)}%</span></div>
              <input type="range" min="0" max="100" value="${Math.round(s.musicVolume * 100)}" data-range="musicVolume" />
            </div>

            <div class="setting-item">
              <div class="setting-item__row"><span>${zh ? '画质预设' : 'GRAPHICS QUALITY'}</span></div>
              <div style="display:flex;gap:6px;margin-top:2px;">
                ${qualBtn('low', zh ? '省电低' : 'LOW')}
                ${qualBtn('medium', zh ? '均衡中' : 'MEDIUM')}
                ${qualBtn('high', zh ? '极致高' : 'HIGH')}
              </div>
            </div>

            <div class="setting-item">
              <div class="setting-item__row"><span>${zh ? '触控按钮透明度' : 'TOUCH HUD OPACITY'}</span><span>${Math.round(s.touchOpacity * 100)}%</span></div>
              <input type="range" min="40" max="100" value="${Math.round(s.touchOpacity * 100)}" data-range="touchOpacity" />
            </div>

            <div class="setting-item">
              <div class="setting-item__row"><span>${zh ? '触控按钮缩放' : 'TOUCH HUD SCALE'}</span><span>${Math.round(s.touchScale * 100)}%</span></div>
              <input type="range" min="80" max="125" value="${Math.round(s.touchScale * 100)}" data-range="touchScale" />
            </div>

            <div class="setting-item">
              <div class="setting-item__row">
                <span>${zh ? '界面选项' : 'DISPLAY & HAPTICS'}</span>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:2px;">
                <button type="button" class="mecha-pill mecha-pill--btn${s.showDamageNumbers ? ' mecha-pill--active' : ''}" data-toggle="showDamageNumbers">${zh ? '伤害跳字' : 'DMG NUMBERS'}</button>
                <button type="button" class="mecha-pill mecha-pill--btn${s.showFps ? ' mecha-pill--active' : ''}" data-toggle="showFps">FPS</button>
                <button type="button" class="mecha-pill mecha-pill--btn${s.hapticsEnabled ? ' mecha-pill--active' : ''}" data-toggle="hapticsEnabled">${zh ? '震动反馈' : 'HAPTICS'}</button>
                <button type="button" class="mecha-pill mecha-pill--btn${touchOn ? ' mecha-pill--active' : ''}" data-act="toggle-desktop-touch">${zh ? '桌面显示触控' : 'SHOW TOUCH PAD'}</button>
              </div>
            </div>

            <div class="setting-item">
              <div class="setting-item__row"><span>${zh ? '语言与存档' : 'LANGUAGE & PROGRESS'}</span></div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:2px;">
                <button type="button" class="mecha-pill mecha-pill--btn${s.language === 'en' ? ' mecha-pill--active' : ''}" data-set-lang="en">ENGLISH</button>
                <button type="button" class="mecha-pill mecha-pill--btn${s.language === 'zh' ? ' mecha-pill--active' : ''}" data-set-lang="zh">简体中文</button>
                <button type="button" class="mecha-pill mecha-pill--btn${this.save.unlockAllPreview ? ' mecha-pill--active' : ''}" data-act="toggle-sandbox">${zh ? '沙盒全解锁' : 'SANDBOX ALL'}</button>
                <button type="button" class="mecha-pill mecha-pill--btn" style="border-color:var(--crimson);color:#ff9eb0;" data-act="reset-save">
                  ${this.confirmResetArmed ? (zh ? '再次点击确认重置!' : 'CONFIRM RESET!') : (zh ? '重置存档' : 'RESET SAVE')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindClick('close-settings', () => this.callbacks.onNavigate(this.returnScreenFromSettings));
    this.bindClick('toggle-desktop-touch', () => {
      this.callbacks.onToggleDesktopTouch();
      this.render();
    });
    this.bindClick('toggle-sandbox', () => {
      this.callbacks.onToggleUnlockAllPreview(!this.save.unlockAllPreview);
    });
    this.bindClick('reset-save', () => {
      if (!this.confirmResetArmed) {
        this.confirmResetArmed = true;
        this.render();
      } else {
        this.confirmResetArmed = false;
        this.callbacks.onResetSave();
      }
    });

    this.root.querySelectorAll<HTMLInputElement>('[data-range]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.range as keyof UserSettings;
        const val = Number(input.value) / 100;
        const valSpan = input.parentElement?.querySelector('.setting-item__row span:last-child');
        if (valSpan) {
          valSpan.textContent = `${input.value}%`;
        }
        this.suppressNextRender = true;
        this.callbacks.onUpdateSettings({ [key]: val } as Partial<UserSettings>);
        this.suppressNextRender = false;
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-set-gfx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUpdateSettings({
          graphicsQuality: btn.dataset.setGfx as UserSettings['graphicsQuality'],
        });
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.toggle as 'showFps' | 'showDamageNumbers' | 'hapticsEnabled';
        this.callbacks.onUpdateSettings({ [key]: !this.save.settings[key] });
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-set-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onUpdateSettings({ language: btn.dataset.setLang as UiLang });
      });
    });
  }

  private bindClick(action: string, handler: () => void): void {
    const el = this.root.querySelector(`[data-act="${action}"]`);
    if (el) {
      el.addEventListener('click', handler);
    }
  }

  public destroy(): void {
    this.root.remove();
    this.portraitHint.remove();
  }
}
