import type { MoveSpec, TitanConfig, TitanId } from '../types/game';
import {
  escapeHtml,
  extractResistanceChips,
  formatDamageType,
  formatFaction,
  formatTitanTitle,
  formatWeightClass,
  renderTitanEmblemSvg,
  type UiLang,
} from './titanArt';

type ModalTab = 'moves' | 'controls' | 'traits';

export interface MoveListModalOptions {
  onClose?: () => void;
}

export class MoveListModal {
  private readonly backdrop: HTMLDivElement;
  private readonly modalEl: HTMLDivElement;
  private readonly titans: readonly TitanConfig[];
  private readonly titansById: Map<TitanId, TitanConfig>;
  private readonly options: MoveListModalOptions;

  private activeTitanId: TitanId;
  private activeTab: ModalTab = 'moves';
  private lang: UiLang = 'en';
  private visible = false;

  private readonly handleKeyDown: (e: KeyboardEvent) => void;

  constructor(
    parent: HTMLElement,
    titans: readonly TitanConfig[],
    options: MoveListModalOptions = {}
  ) {
    this.titans = titans;
    this.titansById = new Map(titans.map((t) => [t.id, t]));
    this.activeTitanId = titans[0]?.id ?? 'atomic_rex';
    this.options = options;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'movelist-backdrop is-hidden';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');

    this.modalEl = document.createElement('div');
    this.modalEl.className = 'mecha-panel movelist-modal';
    this.backdrop.appendChild(this.modalEl);
    parent.appendChild(this.backdrop);

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) {
        this.close();
      }
    });

    this.handleKeyDown = (e: KeyboardEvent) => {
      if (this.visible && e.code === 'Escape') {
        e.stopPropagation();
        this.close();
      }
    };
    window.addEventListener('keydown', this.handleKeyDown, true);
  }

  public open(titanId?: TitanId, tab: ModalTab = 'moves'): void {
    if (titanId && this.titansById.has(titanId)) {
      this.activeTitanId = titanId;
    }
    this.activeTab = tab;
    this.visible = true;
    this.render();
    this.backdrop.classList.remove('is-hidden');
  }

  public close(): void {
    if (!this.visible) return;
    this.visible = false;
    this.backdrop.classList.add('is-hidden');
    this.options.onClose?.();
  }

  public isOpen(): boolean {
    return this.visible;
  }

  public setLanguage(lang: UiLang): void {
    this.lang = lang;
    if (this.visible) this.render();
  }

  private render(): void {
    const titan = this.titansById.get(this.activeTitanId) ?? this.titans[0];
    if (!titan) return;

    const title = formatTitanTitle(titan, this.lang);
    const zh = this.lang === 'zh';

    const pickerHtml = this.titans
      .map((t) => {
        const active = t.id === titan.id ? ' mecha-pill--active' : '';
        const label = zh ? t.displayNameZh : t.displayName;
        return `<button type="button" class="mecha-pill mecha-pill--btn${active}" data-ml-titan="${t.id}">${escapeHtml(label)}</button>`;
      })
      .join('');

    const tabBtn = (id: ModalTab, enLabel: string, zhLabel: string) => {
      const cls = this.activeTab === id ? ' mecha-pill--active' : '';
      return `<button type="button" class="mecha-pill mecha-pill--btn${cls}" data-ml-tab="${id}">${zh ? zhLabel : enLabel}</button>`;
    };

    let bodyHtml = '';
    if (this.activeTab === 'moves') {
      bodyHtml = this.renderMovesTab(titan);
    } else if (this.activeTab === 'controls') {
      bodyHtml = this.renderControlsTab();
    } else {
      bodyHtml = this.renderTraitsTab(titan);
    }

    this.modalEl.innerHTML = `
      <div class="movelist-header">
        <div class="movelist-titan-bar">
          ${renderTitanEmblemSvg(titan)}
          <div>
            <div style="font-family:var(--font-display);font-size:clamp(16px,2.8vh,24px);font-weight:900;letter-spacing:0.08em;">
              ${escapeHtml(title.primary)} <span style="color:var(--gold);font-size:0.7em;">· ${escapeHtml(title.sub)}</span>
            </div>
            <div style="font-size:clamp(10px,1.4vh,12px);color:var(--text-sub);">
              ${escapeHtml(formatWeightClass(titan.weightClass, this.lang))} · ${titan.heightMeters}m · HP ${titan.maxHp}
            </div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          ${tabBtn('moves', 'MOVESET', '招式表')}
          ${tabBtn('controls', 'CONTROLS', '操作指南')}
          ${tabBtn('traits', 'ARMOR & LORE', '抗性与档案')}
          <button type="button" class="mecha-btn mecha-btn--crimson" style="padding:5px 12px;" data-ml-close="1">✕</button>
        </div>
      </div>

      <div class="movelist-picker">${pickerHtml}</div>
      <div class="movelist-body">${bodyHtml}</div>
    `;

    this.modalEl.querySelector('[data-ml-close]')?.addEventListener('click', () => this.close());
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-ml-titan]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.mlTitan as TitanId;
        if (this.titansById.has(id)) {
          this.activeTitanId = id;
          this.render();
        }
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-ml-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.mlTab as ModalTab;
        this.render();
      });
    });
  }

  private renderMovesTab(titan: TitanConfig): string {
    const zh = this.lang === 'zh';
    const meleeIds = new Set([
      'light1',
      'light2',
      'light3',
      'combo_launcher',
      'heavy_neutral',
      'heavy_forward',
      'heavy_back',
      'dash_attack',
      'air_attack',
    ]);
    const grappleIds = new Set(['grab_throw', 'grab_slam', 'wakeup_sweep']);
    const specialIds = new Set(['beam_tap', 'beam_hold', 'rage_ultimate']);

    const melee = titan.moves.filter((m) => meleeIds.has(m.id));
    const grapple = titan.moves.filter((m) => grappleIds.has(m.id));
    const specials = titan.moves.filter((m) => specialIds.has(m.id));

    return `
      <div class="movelist-section-title">${zh ? '近战连段与方向重击' : 'MELEE COMBOS & DIRECTIONAL STRIKES'}</div>
      <div class="move-table">${melee.map((m) => this.renderMoveRow(m, false)).join('')}</div>

      <div class="movelist-section-title">${zh ? '抓投技与起身反击' : 'GRAPPLE, THROWS & WAKEUP'}</div>
      <div class="move-table">${grapple.map((m) => this.renderMoveRow(m, false)).join('')}</div>

      <div class="movelist-section-title">${zh ? '专属射线与怒气必杀技' : 'SIGNATURE BEAM & RAGE ULTIMATE'}</div>
      <div class="move-table">${specials.map((m) => this.renderMoveRow(m, true)).join('')}</div>

      <div class="special-callout special-callout--ult" style="margin-top:2px;">
        <div class="special-callout__tag">★ ${zh ? '怒气必杀技详情 · 100% RAGE' : 'RAGE ULTIMATE DETAILS · 100% RAGE'}</div>
        <div class="special-callout__name">
          ${escapeHtml(zh ? titan.rageUltimate.nameZh : titan.rageUltimate.name)}
          <span style="color:var(--gold);font-size:0.8em;margin-left:6px;">(${titan.rageUltimate.damage} DMG · ${Math.round(titan.rageUltimate.radiusUnits * 10)}m AoE)</span>
        </div>
        <div style="font-size:clamp(10px,1.4vh,12.5px);color:var(--text-sub);margin-top:4px;line-height:1.4;">
          ${escapeHtml(titan.rageUltimate.description)}
        </div>
      </div>
    `;
  }

  private renderMoveRow(move: MoveSpec, isSpecial: boolean): string {
    const zh = this.lang === 'zh';
    const primaryName = zh ? move.nameZh : move.name;
    const secondaryName = zh ? move.name : move.nameZh;

    const tags: string[] = [];
    if (move.superArmor) tags.push(zh ? '霸体' : 'ARMOR');
    if (move.breaksGuard) tags.push(zh ? '破防' : 'GUARD BRK');
    if (move.causesKnockdown) tags.push(zh ? '击倒' : 'KNOCKDOWN');
    if (move.multiHitCount && move.multiHitCount > 1) tags.push(`${move.multiHitCount}x HIT`);
    if (move.energyCost > 0) tags.push(`-${move.energyCost} EN`);

    return `
      <div class="move-row${isSpecial ? ' move-row--special' : ''}">
        <div class="move-row__left">
          <div class="move-row__name">${escapeHtml(primaryName)}</div>
          <div class="move-row__sub">${escapeHtml(secondaryName)}${tags.length ? ' · ' + tags.join(' / ') : ''}</div>
        </div>
        <div class="move-row__right">
          <span class="move-input-chip">${escapeHtml(move.inputNotation)}</span>
          <div class="move-meta-tags">
            <span class="dmg-badge--${move.damageType}">${escapeHtml(formatDamageType(move.damageType, this.lang))}</span>
            <span>·</span>
            <span style="color:#fff;">${move.damage} DMG</span>
          </div>
        </div>
      </div>
    `;
  }

  private renderControlsTab(): string {
    const zh = this.lang === 'zh';
    return `
      <div class="controls-ref-grid">
        <div class="controls-ref-card">
          <h4>${zh ? '移动端多点触控' : 'MOBILE MULTI-TOUCH'}</h4>
          <div><strong>${zh ? '左侧浮动摇杆' : 'Left Floating Stick'}:</strong> ${zh ? '移动与走位；推至外环 (>82%) 自动进入金光冲刺!' : 'Move & strafe; push past 82% outer gold ring to SPRINT!'}</div>
          <div><strong>L / H:</strong> ${zh ? '轻击连段 (L→L→L / L→L→H) 与方向重击' : 'Light combos (L→L→L / L→L→H) & Heavy tail/lunge strikes'}</div>
          <div><strong>GRAB / LIFT / THROW:</strong> ${zh ? '智能情景按钮 — 靠近建筑举起，抓到敌人抛投!' : 'Contextual button — LIFT buildings, THROW held debris, GRAB foes!'}</div>
          <div><strong>BLK:</strong> ${zh ? '按住防御；受击前瞬间点按触发完美弹反 (Perfect Parry)' : 'Hold to Guard; tap right before impact (180ms) for PERFECT PARRY!'}</div>
          <div><strong>JMP / BEAM / RAGE:</strong> ${zh ? '跳跃/飞行 · 点按弹幕/长按光线 · 满怒释放必杀' : 'Jump/Fly · Tap projectile / Hold signature Beam · 100% Rage Ultimate'}</div>
        </div>

        <div class="controls-ref-card">
          <h4>${zh ? '电脑键盘快捷键' : 'DESKTOP KEYBOARD'}</h4>
          <div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / <kbd>↑↓←→</kbd> ${zh ? '移动' : 'Move'}</div>
          <div><kbd>Shift</kbd> ${zh ? '冲刺 (或双击方向)' : 'Sprint / Dash (or double-tap)'}</div>
          <div><kbd>J</kbd> / <kbd>Z</kbd> ${zh ? '轻击 (L)' : 'Light Attack (L)'}</div>
          <div><kbd>K</kbd> / <kbd>X</kbd> ${zh ? '重击 / 甩尾 (H)' : 'Heavy / Tail (H)'}</div>
          <div><kbd>U</kbd> / <kbd>C</kbd> ${zh ? '抓取 / 举楼 / 投掷' : 'Grab / Lift / Throw'}</div>
          <div><kbd>L</kbd> / <kbd>V</kbd> ${zh ? '防御 / 完美弹反 / 闪避' : 'Block / Parry / Dodge'}</div>
          <div><kbd>Space</kbd> ${zh ? '跳跃 / 按住飞行' : 'Jump / Hold Fly'}</div>
          <div><kbd>I</kbd> / <kbd>B</kbd> ${zh ? '点按弹幕 / 按住能量光线' : 'Tap Special / Hold Beam'}</div>
          <div><kbd>O</kbd> / <kbd>R</kbd> ${zh ? '怒气必杀技' : 'Rage Ultimate (at 100%)'}</div>
          <div><kbd>Esc</kbd> / <kbd>P</kbd> ${zh ? '暂停菜单' : 'Pause'}</div>
        </div>

        <div class="controls-ref-card">
          <h4>${zh ? '手柄与核心机制' : 'GAMEPAD & MECHANICS'}</h4>
          <div><strong>Gamepad:</strong> L-Stick Move · LT/L3 Sprint · X Light · Y Heavy · B Grab · A Jump · LB Block · RT Beam · RB Rage Ult</div>
          <hr style="border:0;border-top:1px solid rgba(56,228,255,0.2);margin:6px 0;" />
          <div><strong>${zh ? '建筑撞击加成' : 'Structural Crash'}:</strong> ${zh ? '将敌人击飞撞碎大楼造成额外巨额撞击伤害!' : 'Launch or throw foes into buildings for +45 to +80 bonus crash damage!'}</div>
          <div><strong>${zh ? '光线对波 (Beam Clash)' : 'Beam Clash'}:</strong> ${zh ? '双方同时发射光线将进入3秒对波，狂按攻击或光线键压制对手!' : 'Intersecting Beams lock into a 3s tug-of-war — mash Attack or Beam!'}</div>
          <div><strong>${zh ? '怒气无视抗性' : 'Rage Overdrive'}:</strong> ${zh ? '满怒期间伤害 +25% 且完全无视敌方装甲抗性!' : 'At 100% Rage: +25% damage and bypasses all enemy damage resistances!'}</div>
        </div>
      </div>
    `;
  }

  private renderTraitsTab(titan: TitanConfig): string {
    const zh = this.lang === 'zh';
    const resChips = extractResistanceChips(titan, this.lang);

    const passives: string[] = [];
    if (titan.hasSuperArmorOnHeavy) {
      passives.push(
        zh
          ? '超合金霸体：释放重击、突进与光线时免疫轻击硬直。'
          : 'Hyper-Alloy Super Armor: Immune to Light hitstun during Heavy strikes & Beams.'
      );
    }
    if (titan.fortressGuardMitigation) {
      passives.push(
        zh
          ? `要塞防御姿态：防御减伤高达 ${Math.round(titan.fortressGuardMitigation * 100)}%。`
          : `Fortress Guard Stance: Mitigates up to ${Math.round(titan.fortressGuardMitigation * 100)}% incoming damage while blocking.`
      );
    }
    if (titan.modularDetachNodes && titan.modularDetachNodes.length > 0) {
      passives.push(
        zh
          ? '四机分离系统：支持倒地磁浮分离起身与四机环绕合体必杀技！'
          : 'Quad-Module Separation: Detaches into 4 autonomous flying modules during Emergency Recovery & Rage Ultimate!'
      );
    }
    if (titan.canFly) {
      passives.push(
        zh
          ? '持续制空飞行：长按跳跃键可在高空悬浮并释放空中射线与俯冲突袭。'
          : 'Sustained Flight: Hold Jump to soar above ground attacks and fire airborne beams.'
      );
    }
    if (passives.length === 0) {
      passives.push(
        zh
          ? '均衡霸主：高连击取消窗口与强力甩尾击飞，可轻松将对手轰进摩天大楼。'
          : 'Apex All-Rounder: Wide cancel windows and high skyscraper-launching knockback.'
      );
    }

    return `
      <div class="special-callout">
        <div class="special-callout__tag">${escapeHtml(formatFaction(titan.faction, this.lang))} · ${escapeHtml(zh ? titan.titleZh : titan.title)}</div>
        <div style="font-size:clamp(11px,1.5vh,13.5px);color:var(--text-main);line-height:1.5;margin-top:4px;">
          ${escapeHtml(titan.lore)}
        </div>
      </div>

      <div class="movelist-section-title">${zh ? '伤害抗性与弱点' : 'DAMAGE RESISTANCES & VULNERABILITIES'}</div>
      <div class="dossier-res-row">
        ${resChips
          .map(
            (c) =>
              `<span class="res-chip res-chip--${c.kind}">${escapeHtml(c.label)} ${c.deltaText} (${c.multiplier.toFixed(2)}x)</span>`
          )
          .join('')}
      </div>

      <div class="movelist-section-title">${zh ? '机体专属被动特性' : 'UNIQUE TITAN PASSIVES'}</div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        ${passives
          .map(
            (p) =>
              `<div class="move-row"><div class="move-row__name" style="font-weight:600;">⚡ ${escapeHtml(p)}</div></div>`
          )
          .join('')}
      </div>
    `;
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown, true);
    this.backdrop.remove();
  }
}
