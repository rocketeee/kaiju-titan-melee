import type {
  DamageType,
  FighterState,
  MatchSnapshot,
  StageConfig,
  TitanConfig,
  TitanId,
  UserSettings,
} from '../types/game';
import {
  escapeHtml,
  formatStageTitle,
  formatTitanTitle,
  renderTitanEmblemSvg,
  type UiLang,
} from './titanArt';

export interface HudCallbacks {
  onPauseClick: () => void;
  onMoveListClick: () => void;
  onToggleTouchClick: () => void;
}

interface FighterHudRefs {
  portraitEl: HTMLDivElement;
  portraitInnerEl: HTMLDivElement;
  tagEl: HTMLSpanElement;
  nameStrongEl: HTMLElement;
  nameSubEl: HTMLSpanElement;
  hpNumEl: HTMLSpanElement;
  hpTrailEl: HTMLDivElement;
  hpFillEl: HTMLDivElement;
  energyShellEl: HTMLDivElement;
  energyFillEl: HTMLDivElement;
  rageShellEl: HTMLDivElement;
  rageFillEl: HTMLDivElement;
  maxRageBadgeEl: HTMLDivElement;
  guardBarEl: HTMLDivElement;
  guardFillEl: HTMLDivElement;
  statusChipEl: HTMLSpanElement;
  // Trailing red health animation state
  trailPct: number;
  lastHpPct: number;
  trailHoldTimer: number;
  // Last bound titan id for portrait caching
  boundTitanId: TitanId | null;
}

export class HudOverlay {
  private readonly root: HTMLDivElement;
  private readonly damageLayer: HTMLDivElement;
  private readonly titansById: Map<TitanId, TitanConfig>;
  private readonly stagesById: Map<string, StageConfig>;
  private readonly callbacks: HudCallbacks;

  private readonly playerRefs: FighterHudRefs;
  private readonly cpuRefs: FighterHudRefs;

  private readonly timerValueEl: HTMLDivElement;
  private readonly stageNameEl: HTMLSpanElement;
  private readonly destrValEl: HTMLSpanElement;
  private readonly touchToggleBtn: HTMLButtonElement;

  private readonly scoreChipEl: HTMLDivElement;
  private readonly militaryChipEl: HTMLDivElement;
  private readonly fpsChipEl: HTMLDivElement;

  private readonly playerComboEl: HTMLDivElement;
  private readonly playerComboCountEl: HTMLSpanElement;
  private readonly playerComboTierEl: HTMLSpanElement;
  private readonly cpuComboEl: HTMLDivElement;
  private readonly cpuComboCountEl: HTMLSpanElement;
  private readonly cpuComboTierEl: HTMLSpanElement;

  private readonly beamClashEl: HTMLDivElement;
  private readonly beamClashP1El: HTMLDivElement;
  private readonly beamClashCpuEl: HTMLDivElement;
  private readonly beamClashOrbEl: HTMLDivElement;
  private readonly beamClashPromptEl: HTMLDivElement;

  private readonly alertBannerEl: HTMLDivElement;

  private lang: UiLang = 'en';
  private showFps = false;
  private showDamageNumbers = true;

  private lastPlayerCombo = 0;
  private lastCpuCombo = 0;
  private lastTimerText = '';
  private lastDestrPct = -1;
  private lastScore = -1;
  private lastMilCount = -1;
  private lastFps = -1;
  private lastBannerKey = '';

  // Imperative transient callout (e.g., PERFECT PARRY!, GUARD BREAK!)
  private localCalloutText = '';
  private localCalloutAccent = '#38E4FF';
  private localCalloutTimer = 0;

  constructor(
    parent: HTMLElement,
    titans: readonly TitanConfig[],
    stages: readonly StageConfig[],
    callbacks: HudCallbacks
  ) {
    this.titansById = new Map(titans.map((t) => [t.id, t]));
    this.stagesById = new Map(stages.map((s) => [s.id, s]));
    this.callbacks = callbacks;

    this.damageLayer = document.createElement('div');
    this.damageLayer.className = 'hud-damage-layer is-hidden';
    parent.appendChild(this.damageLayer);

    this.root = document.createElement('div');
    this.root.className = 'hud-overlay is-hidden';
    this.root.innerHTML = `
      <div class="hud-top-bar">
        ${this.buildFighterHtml('player')}
        <div class="hud-center">
          <div class="hud-timer-box">
            <div class="hud-timer-value" data-hud="timer">03:00</div>
          </div>
          <div class="hud-stage-meta">
            <span data-hud="stage-name">TOKYO HARBORFRONT</span>
            <span>·</span>
            <span class="hud-destr-val" data-hud="destr">0%</span>
          </div>
          <div class="hud-quick-actions">
            <button type="button" class="hud-icon-btn" data-hud-btn="pause" title="Pause (Esc)">||</button>
            <button type="button" class="hud-icon-btn" data-hud-btn="movelist" title="Move List">?</button>
            <button type="button" class="hud-icon-btn" data-hud-btn="touch" title="Toggle Touch Controls">PAD</button>
          </div>
        </div>
        ${this.buildFighterHtml('cpu')}
      </div>

      <div class="hud-telemetry-strip">
        <div class="hud-telemetry-chip hud-telemetry-chip--score is-hidden" data-hud="score">SCORE 0</div>
        <div class="hud-telemetry-chip hud-telemetry-chip--mil is-hidden" data-hud="military">GTDC: 0</div>
        <div class="hud-telemetry-chip is-hidden" data-hud="fps">60 FPS</div>
      </div>

      <div class="hud-combo hud-combo--player" data-hud="combo-player">
        <span class="hud-combo__count">0</span>
        <span class="hud-combo__label">HIT COMBO!</span>
        <span class="hud-combo__tier is-hidden">BRUTAL!</span>
      </div>

      <div class="hud-combo hud-combo--cpu" data-hud="combo-cpu">
        <span class="hud-combo__count">0</span>
        <span class="hud-combo__label">HIT COMBO!</span>
        <span class="hud-combo__tier is-hidden">BRUTAL!</span>
      </div>

      <div class="hud-beam-clash is-hidden" data-hud="beam-clash">
        <div class="hud-beam-clash__title">⚡ BEAM CLASH! · 光线对波 ⚡</div>
        <div class="hud-beam-clash__track">
          <div class="hud-beam-clash__p1"></div>
          <div class="hud-beam-clash__cpu"></div>
          <div class="hud-beam-clash__orb"></div>
        </div>
        <div class="hud-beam-clash__prompt">MASH ATTACK / BEAM! · 狂按攻击/光线!</div>
      </div>

      <div class="hud-alert-banner is-hidden" data-hud="alert-banner"></div>
    `;

    parent.appendChild(this.root);

    this.playerRefs = this.queryFighterRefs('player');
    this.cpuRefs = this.queryFighterRefs('cpu');

    this.timerValueEl = this.root.querySelector('[data-hud="timer"]') as HTMLDivElement;
    this.stageNameEl = this.root.querySelector('[data-hud="stage-name"]') as HTMLSpanElement;
    this.destrValEl = this.root.querySelector('[data-hud="destr"]') as HTMLSpanElement;
    this.touchToggleBtn = this.root.querySelector('[data-hud-btn="touch"]') as HTMLButtonElement;

    this.scoreChipEl = this.root.querySelector('[data-hud="score"]') as HTMLDivElement;
    this.militaryChipEl = this.root.querySelector('[data-hud="military"]') as HTMLDivElement;
    this.fpsChipEl = this.root.querySelector('[data-hud="fps"]') as HTMLDivElement;

    this.playerComboEl = this.root.querySelector('[data-hud="combo-player"]') as HTMLDivElement;
    this.playerComboCountEl = this.playerComboEl.querySelector('.hud-combo__count') as HTMLSpanElement;
    this.playerComboTierEl = this.playerComboEl.querySelector('.hud-combo__tier') as HTMLSpanElement;

    this.cpuComboEl = this.root.querySelector('[data-hud="combo-cpu"]') as HTMLDivElement;
    this.cpuComboCountEl = this.cpuComboEl.querySelector('.hud-combo__count') as HTMLSpanElement;
    this.cpuComboTierEl = this.cpuComboEl.querySelector('.hud-combo__tier') as HTMLSpanElement;

    this.beamClashEl = this.root.querySelector('[data-hud="beam-clash"]') as HTMLDivElement;
    this.beamClashP1El = this.beamClashEl.querySelector('.hud-beam-clash__p1') as HTMLDivElement;
    this.beamClashCpuEl = this.beamClashEl.querySelector('.hud-beam-clash__cpu') as HTMLDivElement;
    this.beamClashOrbEl = this.beamClashEl.querySelector('.hud-beam-clash__orb') as HTMLDivElement;
    this.beamClashPromptEl = this.beamClashEl.querySelector('.hud-beam-clash__prompt') as HTMLDivElement;

    this.alertBannerEl = this.root.querySelector('[data-hud="alert-banner"]') as HTMLDivElement;

    (this.root.querySelector('[data-hud-btn="pause"]') as HTMLButtonElement).addEventListener(
      'click',
      () => this.callbacks.onPauseClick()
    );
    (this.root.querySelector('[data-hud-btn="movelist"]') as HTMLButtonElement).addEventListener(
      'click',
      () => this.callbacks.onMoveListClick()
    );
    this.touchToggleBtn.addEventListener('click', () => this.callbacks.onToggleTouchClick());
  }

  private buildFighterHtml(slot: 'player' | 'cpu'): string {
    const tag = slot === 'player' ? 'P1' : 'BOSS';
    return `
      <div class="hud-fighter hud-fighter--${slot}" data-slot="${slot}">
        <div class="hud-portrait" data-f="portrait">
          <div class="hud-portrait__inner" data-f="portrait-inner"></div>
          <span class="hud-portrait__tag" data-f="tag">${tag}</span>
        </div>
        <div class="hud-bars">
          <div class="hud-name-row">
            <div class="hud-fighter-name">
              <strong data-f="name-strong">TITAN</strong>
              <span data-f="name-sub"></span>
            </div>
            <span class="hud-hp-num" data-f="hp-num">1000 / 1000</span>
          </div>
          <div class="hud-bar-shell hud-hp-shell">
            <div class="hud-hp-trail" data-f="hp-trail"></div>
            <div class="hud-hp-fill" data-f="hp-fill"></div>
          </div>
          <div class="hud-sub-meters">
            <div class="hud-energy-wrap">
              <div class="hud-bar-shell hud-energy-shell" data-f="energy-shell">
                <div class="hud-energy-fill" data-f="energy-fill"></div>
              </div>
            </div>
            <div class="hud-rage-wrap">
              <div class="hud-bar-shell hud-rage-shell" data-f="rage-shell">
                <div class="hud-rage-fill" data-f="rage-fill"></div>
              </div>
              <div class="hud-max-rage-badge is-hidden" data-f="max-rage">MAX RAGE!</div>
            </div>
          </div>
          <div class="hud-status-row">
            <div class="hud-guard-bar is-hidden" data-f="guard-bar">
              <div class="hud-guard-bar__fill" data-f="guard-fill"></div>
            </div>
            <span class="hud-status-chip is-hidden" data-f="status-chip"></span>
          </div>
        </div>
      </div>
    `;
  }

  private queryFighterRefs(slot: 'player' | 'cpu'): FighterHudRefs {
    const container = this.root.querySelector(`[data-slot="${slot}"]`) as HTMLElement;
    return {
      portraitEl: container.querySelector('[data-f="portrait"]') as HTMLDivElement,
      portraitInnerEl: container.querySelector('[data-f="portrait-inner"]') as HTMLDivElement,
      tagEl: container.querySelector('[data-f="tag"]') as HTMLSpanElement,
      nameStrongEl: container.querySelector('[data-f="name-strong"]') as HTMLElement,
      nameSubEl: container.querySelector('[data-f="name-sub"]') as HTMLSpanElement,
      hpNumEl: container.querySelector('[data-f="hp-num"]') as HTMLSpanElement,
      hpTrailEl: container.querySelector('[data-f="hp-trail"]') as HTMLDivElement,
      hpFillEl: container.querySelector('[data-f="hp-fill"]') as HTMLDivElement,
      energyShellEl: container.querySelector('[data-f="energy-shell"]') as HTMLDivElement,
      energyFillEl: container.querySelector('[data-f="energy-fill"]') as HTMLDivElement,
      rageShellEl: container.querySelector('[data-f="rage-shell"]') as HTMLDivElement,
      rageFillEl: container.querySelector('[data-f="rage-fill"]') as HTMLDivElement,
      maxRageBadgeEl: container.querySelector('[data-f="max-rage"]') as HTMLDivElement,
      guardBarEl: container.querySelector('[data-f="guard-bar"]') as HTMLDivElement,
      guardFillEl: container.querySelector('[data-f="guard-fill"]') as HTMLDivElement,
      statusChipEl: container.querySelector('[data-f="status-chip"]') as HTMLSpanElement,
      trailPct: 100,
      lastHpPct: 100,
      trailHoldTimer: 0,
      boundTitanId: null,
    };
  }

  public setVisible(visible: boolean): void {
    this.root.classList.toggle('is-hidden', !visible);
    this.damageLayer.classList.toggle('is-hidden', !visible);
    if (!visible) {
      this.damageLayer.innerHTML = '';
      this.localCalloutTimer = 0;
    }
  }

  public setTouchButtonActive(active: boolean): void {
    this.touchToggleBtn.classList.toggle('is-active', active);
  }

  public applySettings(settings: UserSettings): void {
    this.lang = settings.language;
    this.showFps = settings.showFps;
    this.showDamageNumbers = settings.showDamageNumbers;
    this.fpsChipEl.classList.toggle('is-hidden', !this.showFps);
    // Force fighter titles to re-render with updated language
    this.playerRefs.boundTitanId = null;
    this.cpuRefs.boundTitanId = null;
  }

  /** Reset animated trails & combos when starting a fresh match */
  public resetMatchState(): void {
    for (const refs of [this.playerRefs, this.cpuRefs]) {
      refs.trailPct = 100;
      refs.lastHpPct = 100;
      refs.trailHoldTimer = 0;
      refs.hpTrailEl.style.width = '100%';
      refs.hpFillEl.style.width = '100%';
    }
    this.lastPlayerCombo = 0;
    this.lastCpuCombo = 0;
    this.playerComboEl.classList.remove('is-visible');
    this.cpuComboEl.classList.remove('is-visible');
    this.damageLayer.innerHTML = '';
    this.localCalloutTimer = 0;
    this.lastBannerKey = '';
  }

  /** Imperatively flash a dramatic fighting callout (e.g. PERFECT PARRY!, K.O.!) */
  public showCallout(text: string, accentHex = '#38E4FF', durationSec = 1.6): void {
    this.localCalloutText = text;
    this.localCalloutAccent = accentHex;
    this.localCalloutTimer = durationSec;
  }

  /** Spawn a crisp DAMM color-coded floating damage number at viewport coordinates */
  public spawnDamageNumber(
    screenX: number,
    screenY: number,
    amount: number,
    damageType: DamageType,
    label?: string
  ): void {
    if (!this.showDamageNumbers) return;
    if (this.damageLayer.childElementCount >= 16) {
      this.damageLayer.firstElementChild?.remove();
    }
    const pop = document.createElement('div');
    const isBig = amount >= 100;
    pop.className = `hud-dmg-pop hud-dmg-pop--${damageType}${isBig ? ' hud-dmg-pop--crit' : ''}`;
    pop.style.left = `${Math.round(screenX)}px`;
    pop.style.top = `${Math.round(screenY)}px`;
    pop.innerHTML = `${Math.round(amount)}${label ? `<small>${escapeHtml(label)}</small>` : ''}`;
    this.damageLayer.appendChild(pop);
    window.setTimeout(() => pop.remove(), 740);
  }

  public update(snapshot: MatchSnapshot, dtSec: number): void {
    const clampedDt = Math.max(0.001, Math.min(0.1, dtSec));

    this.updateFighter(this.playerRefs, snapshot.player, clampedDt, 'P1');
    const cpuTag =
      snapshot.mode === 'campaign'
        ? 'BOSS'
        : snapshot.mode === 'rampage'
          ? 'RIVAL'
          : 'CPU';
    this.updateFighter(this.cpuRefs, snapshot.cpu, clampedDt, cpuTag);

    // Timer
    const timerText =
      snapshot.matchTimeRemainingSec > 999
        ? '∞'
        : this.formatTime(Math.max(0, snapshot.matchTimeRemainingSec));
    if (timerText !== this.lastTimerText) {
      this.lastTimerText = timerText;
      this.timerValueEl.textContent = timerText;
      this.timerValueEl.classList.toggle(
        'is-urgent',
        snapshot.matchTimeRemainingSec <= 15 && snapshot.matchTimeRemainingSec <= 999
      );
    }

    // Stage name & destruction %
    const stage = this.stagesById.get(snapshot.stageId);
    const stageTitle = stage
      ? formatStageTitle(stage, this.lang).primary.toUpperCase()
      : snapshot.stageName.toUpperCase();
    if (this.stageNameEl.textContent !== stageTitle) {
      this.stageNameEl.textContent = stageTitle;
    }

    const destrPct = Math.max(0, Math.min(100, Math.round(snapshot.destructionPct)));
    if (destrPct !== this.lastDestrPct) {
      this.lastDestrPct = destrPct;
      this.destrValEl.textContent = `${this.lang === 'zh' ? '破坏' : 'DESTR'} ${destrPct}%`;
    }

    // Telemetry chips
    const showScore = snapshot.mode === 'rampage' || snapshot.score > 0;
    this.scoreChipEl.classList.toggle('is-hidden', !showScore);
    if (showScore && snapshot.score !== this.lastScore) {
      this.lastScore = snapshot.score;
      this.scoreChipEl.textContent = `${this.lang === 'zh' ? '得分' : 'SCORE'} ${snapshot.score.toLocaleString()}`;
    }

    if (snapshot.militaryActiveCount !== this.lastMilCount) {
      this.lastMilCount = snapshot.militaryActiveCount;
      this.militaryChipEl.classList.toggle('is-hidden', snapshot.militaryActiveCount <= 0);
      if (snapshot.militaryActiveCount > 0) {
        const unitLabel =
          snapshot.stageId === 'xylar_mothership'
            ? this.lang === 'zh'
              ? '赛拉无人机'
              : 'XYLAR DRONES'
            : this.lang === 'zh'
              ? '防卫军部队'
              : 'GTDC UNITS';
        this.militaryChipEl.textContent = `⚠ ${unitLabel}: ${snapshot.militaryActiveCount}`;
      }
    }

    if (this.showFps) {
      const fpsInt = Math.round(snapshot.fps);
      if (fpsInt !== this.lastFps) {
        this.lastFps = fpsInt;
        this.fpsChipEl.textContent = `${fpsInt} FPS`;
      }
    }

    // Combo counters
    this.updateCombo(
      snapshot.activeCombos.playerHits,
      this.lastPlayerCombo,
      this.playerComboEl,
      this.playerComboCountEl,
      this.playerComboTierEl
    );
    this.lastPlayerCombo = snapshot.activeCombos.playerHits;

    this.updateCombo(
      snapshot.activeCombos.cpuHits,
      this.lastCpuCombo,
      this.cpuComboEl,
      this.cpuComboCountEl,
      this.cpuComboTierEl
    );
    this.lastCpuCombo = snapshot.activeCombos.cpuHits;

    // Beam Clash Tug-of-War overlay
    const clash = snapshot.beamClash;
    this.beamClashEl.classList.toggle('is-hidden', !clash.active);
    if (clash.active) {
      const p1Pct = Math.max(6, Math.min(94, 50 + clash.balance * 48));
      this.beamClashP1El.style.width = `${p1Pct.toFixed(1)}%`;
      this.beamClashCpuEl.style.width = `${(100 - p1Pct).toFixed(1)}%`;
      this.beamClashOrbEl.style.left = `${p1Pct.toFixed(1)}%`;
      this.beamClashP1El.style.background = `linear-gradient(90deg, ${clash.playerColorHex}, #ffffff)`;
      this.beamClashCpuEl.style.background = `linear-gradient(270deg, ${clash.cpuColorHex}, #ffffff)`;
      const timeLeft = Math.max(0, clash.durationSec - clash.elapsedSec);
      this.beamClashPromptEl.textContent =
        this.lang === 'zh'
          ? `狂按 攻击 / 光线! (${timeLeft.toFixed(1)}s)`
          : `MASH ATTACK / BEAM! (${timeLeft.toFixed(1)}s)`;
    }

    // Alert Banner (prefer live snapshot alert, fall back to imperative local callout)
    if (this.localCalloutTimer > 0) {
      this.localCalloutTimer = Math.max(0, this.localCalloutTimer - clampedDt);
    }
    const activeBanner =
      snapshot.bannerAlert && snapshot.bannerAlert.remainingSec > 0
        ? { text: snapshot.bannerAlert.text, accent: snapshot.bannerAlert.accentHex }
        : this.localCalloutTimer > 0
          ? { text: this.localCalloutText, accent: this.localCalloutAccent }
          : null;

    if (activeBanner) {
      const key = `${activeBanner.text}|${activeBanner.accent}`;
      if (key !== this.lastBannerKey) {
        this.lastBannerKey = key;
        this.alertBannerEl.textContent = activeBanner.text;
        this.alertBannerEl.style.borderColor = activeBanner.accent;
        this.alertBannerEl.style.boxShadow = `0 0 24px ${activeBanner.accent}55`;
        this.alertBannerEl.classList.remove('is-hidden');
      }
    } else if (this.lastBannerKey !== '') {
      this.lastBannerKey = '';
      this.alertBannerEl.classList.add('is-hidden');
    }
  }

  private updateFighter(
    refs: FighterHudRefs,
    state: FighterState,
    dtSec: number,
    slotTag: string
  ): void {
    // Bind portrait & name once per titan change
    if (refs.boundTitanId !== state.titanId) {
      refs.boundTitanId = state.titanId;
      const titan = this.titansById.get(state.titanId);
      if (titan) {
        const title = formatTitanTitle(titan, this.lang);
        refs.nameStrongEl.textContent = title.primary;
        refs.nameSubEl.textContent = title.sub;
        refs.portraitInnerEl.innerHTML = renderTitanEmblemSvg(titan);
      } else {
        refs.nameStrongEl.textContent = state.titanId.toUpperCase();
        refs.nameSubEl.textContent = '';
      }
    }
    if (refs.tagEl.textContent !== slotTag) {
      refs.tagEl.textContent = slotTag;
    }

    // Health bar + delayed red damage trail
    const hpPct = state.maxHp > 0 ? Math.max(0, Math.min(100, (state.hp / state.maxHp) * 100)) : 0;
    if (hpPct < refs.lastHpPct - 0.15) {
      refs.trailHoldTimer = 0.28;
    } else if (hpPct > refs.trailPct) {
      // Healed via Health Cell
      refs.trailPct = hpPct;
    }
    refs.lastHpPct = hpPct;

    if (refs.trailHoldTimer > 0) {
      refs.trailHoldTimer = Math.max(0, refs.trailHoldTimer - dtSec);
    } else if (refs.trailPct > hpPct) {
      refs.trailPct = Math.max(hpPct, refs.trailPct - Math.max(22, (refs.trailPct - hpPct) * 3.8) * dtSec);
    }

    refs.hpFillEl.style.width = `${hpPct.toFixed(2)}%`;
    refs.hpTrailEl.style.width = `${refs.trailPct.toFixed(2)}%`;
    refs.hpFillEl.classList.toggle('is-mid', hpPct <= 55 && hpPct > 25);
    refs.hpFillEl.classList.toggle('is-low', hpPct <= 25);
    refs.hpNumEl.textContent = `${Math.max(0, Math.ceil(state.hp))} / ${Math.ceil(state.maxHp)}`;

    // Energy bar
    const energyPct =
      state.maxEnergy > 0 ? Math.max(0, Math.min(100, (state.energy / state.maxEnergy) * 100)) : 0;
    refs.energyFillEl.style.width = `${energyPct.toFixed(1)}%`;
    refs.energyShellEl.classList.toggle('is-overheat', state.energyOverheatTimer > 0);

    // Rage gauge & MAX RAGE badge
    const ragePct = Math.max(0, Math.min(100, state.rage));
    const isMaxRage = ragePct >= 100 || state.rageActiveTimer > 0;
    refs.rageFillEl.style.width = `${(isMaxRage ? 100 : ragePct).toFixed(1)}%`;
    refs.rageShellEl.classList.toggle('is-max', isMaxRage);
    refs.maxRageBadgeEl.classList.toggle('is-hidden', !isMaxRage);
    if (isMaxRage) {
      refs.maxRageBadgeEl.textContent =
        state.rageActiveTimer > 0
          ? `RAGE ${Math.ceil(state.rageActiveTimer)}s`
          : this.lang === 'zh'
            ? '怒气全满!'
            : 'MAX RAGE!';
    }

    // Portrait status glow states
    refs.portraitEl.classList.toggle('is-rage', isMaxRage);
    refs.portraitEl.classList.toggle('is-hit', state.hitFlashTimer > 0);
    refs.portraitEl.classList.toggle('is-frozen', state.frozenTimer > 0 || state.chillMeter >= 60);

    // Guard Stamina micro-bar
    const showGuard = state.action === 'block' || state.guardStamina < 99;
    refs.guardBarEl.classList.toggle('is-hidden', !showGuard);
    if (showGuard) {
      refs.guardFillEl.style.width = `${Math.max(0, Math.min(100, state.guardStamina)).toFixed(0)}%`;
    }

    // Compact status badge (Frozen / Overheat / Carrying / Guard Break)
    let statusText = '';
    let statusClass = 'hud-status-chip';
    if (state.frozenTimer > 0) {
      statusText = this.lang === 'zh' ? '急冻! 狂按轻击挣脱' : 'FROZEN! MASH L';
      statusClass = 'hud-status-chip hud-status-chip--frost';
    } else if (state.action === 'guard_break') {
      statusText = this.lang === 'zh' ? '破防眩晕!' : 'GUARD BREAK!';
      statusClass = 'hud-status-chip hud-status-chip--warn';
    } else if (state.energyOverheatTimer > 0) {
      statusText = this.lang === 'zh' ? '能量过热' : 'OVERHEAT';
      statusClass = 'hud-status-chip hud-status-chip--warn';
    } else if (state.carryingBuildingId) {
      statusText = this.lang === 'zh' ? '举起建筑中' : 'CARRYING';
    } else if (state.flying) {
      statusText = this.lang === 'zh' ? '空中飞行' : 'FLIGHT';
    }

    if (statusText) {
      refs.statusChipEl.textContent = statusText;
      refs.statusChipEl.className = statusClass;
    } else {
      refs.statusChipEl.className = 'hud-status-chip is-hidden';
    }
  }

  private updateCombo(
    hits: number,
    prevHits: number,
    container: HTMLDivElement,
    countEl: HTMLSpanElement,
    tierEl: HTMLSpanElement
  ): void {
    if (hits < 2) {
      container.classList.remove('is-visible');
      return;
    }
    container.classList.add('is-visible');
    if (hits !== prevHits) {
      countEl.textContent = String(hits);
      container.classList.remove('is-punch');
      // Reflow trick to replay punch animation cleanly on every new combo hit
      void container.offsetWidth;
      container.classList.add('is-punch');

      let tier = '';
      if (hits >= 12) tier = this.lang === 'zh' ? '灭世连击!' : 'CATACLYSMIC!';
      else if (hits >= 8) tier = this.lang === 'zh' ? '泰坦狂怒!' : 'TITANIC!';
      else if (hits >= 5) tier = this.lang === 'zh' ? '暴虐碾压!' : 'SAVAGE!';
      else if (hits >= 3) tier = this.lang === 'zh' ? '凶猛连打!' : 'BRUTAL!';

      tierEl.textContent = tier;
      tierEl.classList.toggle('is-hidden', !tier);
    }
  }

  private formatTime(sec: number): string {
    const whole = Math.ceil(sec);
    const mins = Math.floor(whole / 60);
    const rem = whole % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  public destroy(): void {
    this.root.remove();
    this.damageLayer.remove();
  }
}
