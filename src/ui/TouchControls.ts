import type {
  ContextualActionHint,
  InputState,
  MatchSnapshot,
  TitanConfig,
  UserSettings,
} from '../types/game';
import type { UiLang } from './titanArt';

type ActionButtonId = 'light' | 'heavy' | 'grab' | 'block' | 'jump' | 'beam' | 'rage';

interface ButtonBinding {
  id: ActionButtonId;
  el: HTMLButtonElement;
  mainEl: HTMLElement;
  subEl: HTMLElement;
  ringFillEl: SVGCircleElement | null;
  activePointers: Set<number>;
}

const RING_RADIUS = 46;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const STICK_DEADZONE = 0.12;
const STICK_SPRINT_THRESHOLD = 0.82;

export interface TouchControlsOptions {
  /** Called whenever touch visibility state changes so HUD toggle icon stays synced */
  onTouchVisibilityChange?: (visible: boolean) => void;
  /** Optional audio/UI click feedback hook when tapping combat buttons */
  onButtonPress?: (action: ActionButtonId) => void;
}

/**
 * Multi-touch pointerId-isolated virtual thumbstick + fighting button arc,
 * mirrored 1:1 by Desktop Keyboard & Standard Gamepad API.
 */
export class TouchControls {
  private readonly root: HTMLDivElement;
  private readonly stickZone: HTMLDivElement;
  private readonly stickBase: HTMLDivElement;
  private readonly stickKnob: HTMLDivElement;
  private readonly stickSprintTag: HTMLSpanElement;
  private readonly buttons = new Map<ActionButtonId, ButtonBinding>();
  private readonly options: TouchControlsOptions;

  // Visibility & user preferences
  private combatActive = false;
  private readonly isTouchDevice: boolean;
  private touchOverlayEnabled: boolean;
  private forceTouchVisible = false;
  private hapticsEnabled = true;
  private lang: UiLang = 'en';

  // Left virtual joystick state (pointerId isolated)
  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private stickVecX = 0;
  private stickVecY = 0;
  private stickSprint = false;
  private stickWasSprinting = false;

  // Keyboard state
  private readonly keysDown = new Set<string>();
  private lastDirTapCode = '';
  private lastDirTapTime = 0;
  private keyDoubleTapSprint = false;

  // Gamepad rising-edge memory
  private readonly prevGamepadButtons = new Map<number, boolean>();

  // Rising-edge one-frame input latches (cleared on each sample())
  private latchedLight = false;
  private latchedHeavy = false;
  private latchedGrab = false;
  private latchedJump = false;
  private latchedBlock = false;
  private latchedBeam = false;
  private latchedRageUlt = false;
  private latchedPause = false;

  // Cached DOM update state to avoid per-frame DOM thrash
  private lastContextAction: ContextualActionHint | null = null;
  private lastCanFly: boolean | null = null;
  private lastEnergyPct = -1;
  private lastOverheat = false;
  private lastBeamClash = false;
  private lastRagePct = -1;
  private lastRageReady = false;

  // Bound global listeners for clean teardown
  private readonly handleKeyDown: (e: KeyboardEvent) => void;
  private readonly handleKeyUp: (e: KeyboardEvent) => void;
  private readonly handleWindowBlur: () => void;
  private readonly handleVisibilityChange: () => void;
  private readonly handleResize: () => void;

  constructor(parent: HTMLElement, options: TouchControlsOptions = {}) {
    this.options = options;
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        navigator.maxTouchPoints > 0);
    this.touchOverlayEnabled = this.isTouchDevice;

    this.root = document.createElement('div');
    this.root.className = 'touch-controls is-touch-hidden';
    this.root.setAttribute('aria-label', 'Mobile Fighting Controls');

    // Left Floating Virtual Thumbstick Zone (left 42% of screen)
    this.stickZone = document.createElement('div');
    this.stickZone.className = 'touch-stick-zone';

    this.stickBase = document.createElement('div');
    this.stickBase.className = 'touch-stick-base';
    this.stickBase.innerHTML = `
      <span class="touch-stick-sprint-tag">SPRINT</span>
      <div class="touch-stick-arrows" aria-hidden="true">
        <span></span><span></span><span></span><span></span>
      </div>
      <div class="touch-stick-knob"></div>
    `;
    this.stickSprintTag = this.stickBase.querySelector('.touch-stick-sprint-tag') as HTMLSpanElement;
    this.stickKnob = this.stickBase.querySelector('.touch-stick-knob') as HTMLDivElement;

    this.stickZone.appendChild(this.stickBase);
    this.root.appendChild(this.stickZone);

    // Right Ergonomic Fighting Button Arc
    const cluster = document.createElement('div');
    cluster.className = 'touch-action-cluster';
    this.root.appendChild(cluster);

    this.createActionButton(cluster, 'light', 'L', 'LIGHT', 'J', 'touch-btn--light', false);
    this.createActionButton(cluster, 'heavy', 'H', 'HEAVY', 'K', 'touch-btn--heavy', false);
    this.createActionButton(cluster, 'grab', 'GRAB', 'THROW', 'U', 'touch-btn--grab', false);
    this.createActionButton(cluster, 'block', 'BLK', 'PARRY', 'L', 'touch-btn--block', false);
    this.createActionButton(cluster, 'jump', 'JMP', 'JUMP', 'SPC', 'touch-btn--jump', false);
    this.createActionButton(cluster, 'beam', 'BEAM', 'HOLD', 'I', 'touch-btn--beam', true);
    this.createActionButton(cluster, 'rage', 'RAGE', '0%', 'O', 'touch-btn--rage', true);

    parent.appendChild(this.root);

    this.bindStickEvents();
    this.positionStickResting();

    this.handleKeyDown = this.onKeyDown.bind(this);
    this.handleKeyUp = this.onKeyUp.bind(this);
    this.handleWindowBlur = () => this.reset();
    this.handleVisibilityChange = () => {
      if (document.hidden) this.reset();
    };
    this.handleResize = () => {
      if (this.stickPointerId === null) {
        this.positionStickResting();
      }
    };

    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('resize', this.handleResize);

    this.syncOverlayVisibility();
  }

  private createActionButton(
    cluster: HTMLElement,
    id: ActionButtonId,
    mainText: string,
    subText: string,
    keyHint: string,
    variantClass: string,
    hasRing: boolean
  ): void {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `touch-btn ${variantClass}`;
    btn.dataset.action = id;
    btn.setAttribute('aria-label', `${mainText} ${subText}`);

    let ringHtml = '';
    if (hasRing) {
      ringHtml = `
        <svg class="touch-btn__ring" viewBox="0 0 100 100" aria-hidden="true">
          <circle class="touch-btn__ring-bg" cx="50" cy="50" r="${RING_RADIUS}"></circle>
          <circle class="touch-btn__ring-fill" cx="50" cy="50" r="${RING_RADIUS}"
            stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(1)}"
            stroke-dashoffset="${(id === 'rage' ? RING_CIRCUMFERENCE : 0).toFixed(1)}"></circle>
        </svg>
      `;
    }

    btn.innerHTML = `
      ${ringHtml}
      <span class="touch-btn__main">${mainText}</span>
      <span class="touch-btn__sub">${subText}</span>
      <span class="touch-btn__key">${keyHint}</span>
    `;

    const binding: ButtonBinding = {
      id,
      el: btn,
      mainEl: btn.querySelector('.touch-btn__main') as HTMLElement,
      subEl: btn.querySelector('.touch-btn__sub') as HTMLElement,
      ringFillEl: btn.querySelector('.touch-btn__ring-fill') as SVGCircleElement | null,
      activePointers: new Set<number>(),
    };

    btn.addEventListener('pointerdown', (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic events where capture is unavailable
      }
      const wasDown = binding.activePointers.size > 0;
      binding.activePointers.add(e.pointerId);
      btn.classList.add('is-pressed');
      if (!wasDown) {
        this.latchActionPress(id);
        this.triggerHaptic(id === 'rage' ? 28 : id === 'heavy' ? 18 : 14);
        this.options.onButtonPress?.(id);
      }
    });

    const releasePointer = (e: PointerEvent) => {
      if (!binding.activePointers.has(e.pointerId)) return;
      binding.activePointers.delete(e.pointerId);
      if (binding.activePointers.size === 0) {
        btn.classList.remove('is-pressed');
      }
    };

    btn.addEventListener('pointerup', releasePointer);
    btn.addEventListener('pointercancel', releasePointer);
    btn.addEventListener('lostpointercapture', releasePointer);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());

    this.buttons.set(id, binding);
    cluster.appendChild(btn);
  }

  private bindStickEvents(): void {
    this.stickZone.addEventListener('pointerdown', (e: PointerEvent) => {
      if (this.stickPointerId !== null) return;
      e.preventDefault();
      this.stickPointerId = e.pointerId;
      try {
        this.stickZone.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic events
      }

      const zoneRect = this.stickZone.getBoundingClientRect();
      const radius = this.getStickMaxRadius();
      const pad = radius + 14;
      const localX = Math.max(pad, Math.min(zoneRect.width - pad, e.clientX - zoneRect.left));
      const localY = Math.max(pad, Math.min(zoneRect.height - pad, e.clientY - zoneRect.top));

      this.stickOriginX = zoneRect.left + localX;
      this.stickOriginY = zoneRect.top + localY;

      this.stickBase.style.left = `${localX}px`;
      this.stickBase.style.top = `${localY}px`;
      this.stickBase.classList.add('is-active');
      this.updateStickFromPointer(e.clientX, e.clientY);
    });

    this.stickZone.addEventListener('pointermove', (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointerId) return;
      e.preventDefault();
      this.updateStickFromPointer(e.clientX, e.clientY);
    });

    const releaseStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointerId) return;
      this.releaseStickVisual();
    };

    this.stickZone.addEventListener('pointerup', releaseStick);
    this.stickZone.addEventListener('pointercancel', releaseStick);
    this.stickZone.addEventListener('lostpointercapture', releaseStick);
    this.stickZone.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private getStickMaxRadius(): number {
    const baseWidth = this.stickBase.offsetWidth;
    if (baseWidth > 20) {
      return baseWidth * 0.44;
    }
    return 52;
  }

  private positionStickResting(): void {
    const zoneRect = this.stickZone.getBoundingClientRect();
    if (zoneRect.width < 10 || zoneRect.height < 10) {
      this.stickBase.style.left = '96px';
      this.stickBase.style.bottom = '86px';
      this.stickBase.style.top = 'auto';
      return;
    }
    const radius = this.getStickMaxRadius();
    const restX = Math.max(radius + 22, Math.min(zoneRect.width * 0.42, 138));
    const restY = Math.max(radius + 18, zoneRect.height - radius - 26);
    this.stickBase.style.left = `${restX}px`;
    this.stickBase.style.top = `${restY}px`;
    this.stickBase.style.bottom = 'auto';
  }

  private updateStickFromPointer(clientX: number, clientY: number): void {
    const dx = clientX - this.stickOriginX;
    const dy = clientY - this.stickOriginY;
    const maxR = this.getStickMaxRadius();
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);

    const knobX = dist > 0.001 ? Math.cos(angle) * clampedDist : 0;
    const knobY = dist > 0.001 ? Math.sin(angle) * clampedDist : 0;
    this.stickKnob.style.transform = `translate3d(${knobX.toFixed(1)}px, ${knobY.toFixed(1)}px, 0)`;

    const normMag = Math.min(1, dist / maxR);
    if (normMag < STICK_DEADZONE) {
      this.stickVecX = 0;
      this.stickVecY = 0;
      this.stickSprint = false;
    } else {
      const scaled = (normMag - STICK_DEADZONE) / (1 - STICK_DEADZONE);
      this.stickVecX = Math.cos(angle) * scaled;
      // Screen Y is down (+); InputState.moveY is +1 forward/up, -1 back/down
      this.stickVecY = -Math.sin(angle) * scaled;
      this.stickSprint = normMag >= STICK_SPRINT_THRESHOLD;
    }

    if (this.stickSprint && !this.stickWasSprinting) {
      this.triggerHaptic(12);
    }
    this.stickWasSprinting = this.stickSprint;
    this.stickBase.classList.toggle('is-sprinting', this.stickSprint);
  }

  private releaseStickVisual(): void {
    this.stickPointerId = null;
    this.stickVecX = 0;
    this.stickVecY = 0;
    this.stickSprint = false;
    this.stickWasSprinting = false;
    this.stickBase.classList.remove('is-active', 'is-sprinting');
    this.stickKnob.style.transform = 'translate3d(0, 0, 0)';
    this.positionStickResting();
  }

  private latchActionPress(action: ActionButtonId): void {
    switch (action) {
      case 'light':
        this.latchedLight = true;
        break;
      case 'heavy':
        this.latchedHeavy = true;
        break;
      case 'grab':
        this.latchedGrab = true;
        break;
      case 'block':
        this.latchedBlock = true;
        break;
      case 'jump':
        this.latchedJump = true;
        break;
      case 'beam':
        this.latchedBeam = true;
        break;
      case 'rage':
        this.latchedRageUlt = true;
        break;
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }

    const code = e.code;
    const isRepeat = e.repeat || this.keysDown.has(code);
    this.keysDown.add(code);

    if (
      this.combatActive &&
      (code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight')
    ) {
      e.preventDefault();
    }

    if (isRepeat) return;

    // Double-tap direction for keyboard sprint convenience
    if (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      const now = performance.now();
      if (this.lastDirTapCode === code && now - this.lastDirTapTime < 260) {
        this.keyDoubleTapSprint = true;
      }
      this.lastDirTapCode = code;
      this.lastDirTapTime = now;
    }

    if (code === 'KeyJ' || code === 'KeyZ') {
      this.latchedLight = true;
      this.setKeyVisual('light', true);
    } else if (code === 'KeyK' || code === 'KeyX') {
      this.latchedHeavy = true;
      this.setKeyVisual('heavy', true);
    } else if (code === 'KeyU' || code === 'KeyC') {
      this.latchedGrab = true;
      this.setKeyVisual('grab', true);
    } else if (code === 'KeyL' || code === 'KeyV' || code === 'ControlLeft') {
      this.latchedBlock = true;
      this.setKeyVisual('block', true);
    } else if (code === 'Space') {
      this.latchedJump = true;
      this.setKeyVisual('jump', true);
    } else if (code === 'KeyI' || code === 'KeyB') {
      this.latchedBeam = true;
      this.setKeyVisual('beam', true);
    } else if (code === 'KeyO' || code === 'KeyR') {
      this.latchedRageUlt = true;
      this.setKeyVisual('rage', true);
    } else if (code === 'Escape' || code === 'KeyP') {
      this.latchedPause = true;
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    const code = e.code;
    this.keysDown.delete(code);

    if (
      !this.keysDown.has('KeyW') &&
      !this.keysDown.has('KeyA') &&
      !this.keysDown.has('KeyS') &&
      !this.keysDown.has('KeyD') &&
      !this.keysDown.has('ArrowUp') &&
      !this.keysDown.has('ArrowDown') &&
      !this.keysDown.has('ArrowLeft') &&
      !this.keysDown.has('ArrowRight')
    ) {
      this.keyDoubleTapSprint = false;
    }

    if (code === 'KeyJ' || code === 'KeyZ') this.setKeyVisual('light', false);
    else if (code === 'KeyK' || code === 'KeyX') this.setKeyVisual('heavy', false);
    else if (code === 'KeyU' || code === 'KeyC') this.setKeyVisual('grab', false);
    else if (code === 'KeyL' || code === 'KeyV' || code === 'ControlLeft')
      this.setKeyVisual('block', false);
    else if (code === 'Space') this.setKeyVisual('jump', false);
    else if (code === 'KeyI' || code === 'KeyB') this.setKeyVisual('beam', false);
    else if (code === 'KeyO' || code === 'KeyR') this.setKeyVisual('rage', false);
  }

  private setKeyVisual(action: ActionButtonId, pressed: boolean): void {
    const binding = this.buttons.get(action);
    if (!binding) return;
    if (pressed) {
      binding.el.classList.add('is-pressed');
    } else if (binding.activePointers.size === 0) {
      binding.el.classList.remove('is-pressed');
    }
  }

  private triggerHaptic(durationMs: number): void {
    if (!this.hapticsEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(durationMs);
      } catch {
        // Silently ignore browser permission blocks
      }
    }
  }

  private isTouchButtonHeld(action: ActionButtonId): boolean {
    const binding = this.buttons.get(action);
    return binding ? binding.activePointers.size > 0 : false;
  }

  private pollGamepad(): {
    moveX: number;
    moveY: number;
    sprint: boolean;
    jumpHeld: boolean;
    blockHeld: boolean;
    beamHeld: boolean;
  } {
    let moveX = 0;
    let moveY = 0;
    let sprint = false;
    let jumpHeld = false;
    let blockHeld = false;
    let beamHeld = false;

    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return { moveX, moveY, sprint, jumpHeld, blockHeld, beamHeld };
    }

    const pads = navigator.getGamepads();
    let pad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i]!.connected) {
        pad = pads[i];
        break;
      }
    }
    if (!pad) return { moveX, moveY, sprint, jumpHeld, blockHeld, beamHeld };

    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    const mag = Math.hypot(ax, ay);
    if (mag >= 0.16) {
      const scaled = Math.min(1, (mag - 0.16) / (1 - 0.16));
      moveX = (ax / mag) * scaled;
      moveY = -(ay / mag) * scaled;
      if (mag >= 0.88) sprint = true;
    }

    // D-Pad fallback
    if (pad.buttons[14]?.pressed) moveX = -1;
    if (pad.buttons[15]?.pressed) moveX = 1;
    if (pad.buttons[12]?.pressed) moveY = 1;
    if (pad.buttons[13]?.pressed) moveY = -1;

    const checkEdge = (idx: number, onPress: () => void): boolean => {
      const pressed = Boolean(pad!.buttons[idx]?.pressed);
      const prev = this.prevGamepadButtons.get(idx) ?? false;
      this.prevGamepadButtons.set(idx, pressed);
      if (pressed && !prev) onPress();
      return pressed;
    };

    checkEdge(2, () => {
      this.latchedLight = true;
    }); // X / Square
    checkEdge(3, () => {
      this.latchedHeavy = true;
    }); // Y / Triangle
    checkEdge(1, () => {
      this.latchedGrab = true;
    }); // B / Circle
    jumpHeld = checkEdge(0, () => {
      this.latchedJump = true;
    }); // A / Cross
    blockHeld = checkEdge(4, () => {
      this.latchedBlock = true;
    }); // LB / L1
    beamHeld = checkEdge(7, () => {
      this.latchedBeam = true;
    }); // RT / R2
    checkEdge(5, () => {
      this.latchedRageUlt = true;
    }); // RB / R1
    checkEdge(9, () => {
      this.latchedPause = true;
    }); // Start / Options

    if (pad.buttons[6]?.pressed || pad.buttons[10]?.pressed) {
      sprint = true;
    }

    return { moveX, moveY, sprint, jumpHeld, blockHeld, beamHeld };
  }

  /**
   * Sample merged touch + keyboard + gamepad InputState for one simulation tick.
   * Consumes one-frame rising-edge button latches while preserving held states.
   */
  public sample(): InputState {
    const gp = this.pollGamepad();

    // Keyboard axes
    let keyX = 0;
    let keyY = 0;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) keyX -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) keyX += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) keyY += 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) keyY -= 1;
    if (keyX !== 0 && keyY !== 0) {
      const inv = 1 / Math.SQRT2;
      keyX *= inv;
      keyY *= inv;
    }

    let moveX = this.stickVecX;
    let moveY = this.stickVecY;
    if (Math.hypot(keyX, keyY) > Math.hypot(moveX, moveY)) {
      moveX = keyX;
      moveY = keyY;
    }
    if (Math.hypot(gp.moveX, gp.moveY) > Math.hypot(moveX, moveY)) {
      moveX = gp.moveX;
      moveY = gp.moveY;
    }

    // Clamp unit vector
    const totalMag = Math.hypot(moveX, moveY);
    if (totalMag > 1) {
      moveX /= totalMag;
      moveY /= totalMag;
    }

    const keySprint =
      this.keysDown.has('ShiftLeft') ||
      this.keysDown.has('ShiftRight') ||
      this.keyDoubleTapSprint;
    const sprint =
      totalMag > 0.2 && (this.stickSprint || keySprint || gp.sprint);

    // Mirror keyboard movement visually onto resting thumbstick when touch overlay is shown on desktop
    if (this.stickPointerId === null && this.isTouchOverlayVisible()) {
      const maxR = this.getStickMaxRadius();
      const vx = moveX * maxR * (sprint ? 0.96 : 0.65);
      const vy = -moveY * maxR * (sprint ? 0.96 : 0.65);
      this.stickKnob.style.transform = `translate3d(${vx.toFixed(1)}px, ${vy.toFixed(1)}px, 0)`;
      this.stickBase.classList.toggle('is-active', totalMag > 0.05);
      this.stickBase.classList.toggle('is-sprinting', sprint);
    }

    const jumpHeld =
      this.isTouchButtonHeld('jump') || this.keysDown.has('Space') || gp.jumpHeld;
    const blockHeld =
      this.isTouchButtonHeld('block') ||
      this.keysDown.has('KeyL') ||
      this.keysDown.has('KeyV') ||
      this.keysDown.has('ControlLeft') ||
      gp.blockHeld;
    const beamHeld =
      this.isTouchButtonHeld('beam') ||
      this.keysDown.has('KeyI') ||
      this.keysDown.has('KeyB') ||
      gp.beamHeld;

    const state: InputState = {
      moveX,
      moveY,
      sprint,
      lightPressed: this.latchedLight,
      heavyPressed: this.latchedHeavy,
      grabPressed: this.latchedGrab,
      jumpPressed: this.latchedJump,
      jumpHeld,
      blockPressed: this.latchedBlock,
      blockHeld,
      beamPressed: this.latchedBeam,
      beamHeld,
      rageUltPressed: this.latchedRageUlt,
      pausePressed: this.latchedPause,
    };

    // Consume one-frame rising edges
    this.latchedLight = false;
    this.latchedHeavy = false;
    this.latchedGrab = false;
    this.latchedJump = false;
    this.latchedBlock = false;
    this.latchedBeam = false;
    this.latchedRageUlt = false;
    this.latchedPause = false;

    return state;
  }

  /**
   * Synchronize contextual button labels & circular energy/rage gauges from live combat state.
   */
  public updateContext(snapshot: MatchSnapshot, playerTitan?: TitanConfig): void {
    const ctx = snapshot.nearbyContextAction;
    if (ctx !== this.lastContextAction) {
      this.lastContextAction = ctx;
      const grabBtn = this.buttons.get('grab');
      if (grabBtn) {
        grabBtn.el.classList.remove('is-ctx-lift', 'is-ctx-throw', 'is-ctx-grab');
        if (ctx === 'lift_building') {
          grabBtn.mainEl.textContent = 'LIFT';
          grabBtn.subEl.textContent = this.lang === 'zh' ? '举起建筑' : 'BLDG';
          grabBtn.el.classList.add('is-ctx-lift');
        } else if (ctx === 'throw_held') {
          grabBtn.mainEl.textContent = 'THROW';
          grabBtn.subEl.textContent = this.lang === 'zh' ? '投掷!' : 'HURL!';
          grabBtn.el.classList.add('is-ctx-throw');
        } else if (ctx === 'grab_enemy') {
          grabBtn.mainEl.textContent = 'GRAB!';
          grabBtn.subEl.textContent = this.lang === 'zh' ? '近身抓投' : 'LOCK';
          grabBtn.el.classList.add('is-ctx-grab');
        } else {
          grabBtn.mainEl.textContent = 'GRAB';
          grabBtn.subEl.textContent = this.lang === 'zh' ? '抓取' : 'LIFT';
        }
      }
    }

    const canFly = Boolean(playerTitan?.canFly);
    if (canFly !== this.lastCanFly) {
      this.lastCanFly = canFly;
      const jmpBtn = this.buttons.get('jump');
      if (jmpBtn) {
        jmpBtn.subEl.textContent = canFly
          ? this.lang === 'zh'
            ? '飞行'
            : 'FLY'
          : this.lang === 'zh'
            ? '跳跃'
            : 'JUMP';
      }
    }

    // Beam energy circular readiness arc + clash/overheat states
    const p = snapshot.player;
    const energyRatio = p.maxEnergy > 0 ? Math.max(0, Math.min(1, p.energy / p.maxEnergy)) : 0;
    const energyPct = Math.round(energyRatio * 100);
    const overheat = p.energyOverheatTimer > 0;
    const clash = snapshot.beamClash.active;

    if (
      energyPct !== this.lastEnergyPct ||
      overheat !== this.lastOverheat ||
      clash !== this.lastBeamClash
    ) {
      this.lastEnergyPct = energyPct;
      this.lastOverheat = overheat;
      this.lastBeamClash = clash;
      const beamBtn = this.buttons.get('beam');
      if (beamBtn) {
        beamBtn.el.classList.toggle('is-overheat', overheat);
        beamBtn.el.classList.toggle('is-clash', clash);
        if (beamBtn.ringFillEl) {
          const offset = RING_CIRCUMFERENCE * (1 - energyRatio);
          beamBtn.ringFillEl.style.strokeDashoffset = offset.toFixed(1);
        }
        beamBtn.subEl.textContent = clash
          ? 'MASH!'
          : overheat
            ? 'HEAT'
            : `${energyPct}%`;
      }
    }

    // Rage Ultimate circular fill arc + molten gold 100% readiness pulse
    const ragePct = Math.max(0, Math.min(100, Math.round(p.rage)));
    const rageReady = p.rage >= 100 || p.rageActiveTimer > 0;
    if (ragePct !== this.lastRagePct || rageReady !== this.lastRageReady) {
      this.lastRagePct = ragePct;
      this.lastRageReady = rageReady;
      const rageBtn = this.buttons.get('rage');
      if (rageBtn) {
        rageBtn.el.classList.toggle('is-ready', rageReady);
        if (rageBtn.ringFillEl) {
          const ratio = rageReady ? 1 : ragePct / 100;
          const offset = RING_CIRCUMFERENCE * (1 - ratio);
          rageBtn.ringFillEl.style.strokeDashoffset = offset.toFixed(1);
        }
        rageBtn.mainEl.textContent = rageReady ? 'ULT!' : 'RAGE';
        rageBtn.subEl.textContent = rageReady
          ? this.lang === 'zh'
            ? '必杀!'
            : 'MAX!'
          : `${ragePct}%`;
      }
    }
  }

  public setCombatActive(active: boolean): void {
    this.combatActive = active;
    if (!active) {
      this.reset();
    }
    this.syncOverlayVisibility();
    if (active && this.stickPointerId === null) {
      requestAnimationFrame(() => this.positionStickResting());
    }
  }

  public setForceTouchVisible(force: boolean): void {
    this.forceTouchVisible = force;
    if (force) {
      this.touchOverlayEnabled = true;
    }
    this.syncOverlayVisibility();
  }

  public setTouchOverlayEnabled(enabled: boolean): void {
    this.touchOverlayEnabled = enabled;
    this.forceTouchVisible = enabled;
    this.syncOverlayVisibility();
  }

  public toggleTouchOverlay(): boolean {
    this.touchOverlayEnabled = !this.touchOverlayEnabled;
    this.forceTouchVisible = this.touchOverlayEnabled;
    this.syncOverlayVisibility();
    return this.isTouchOverlayVisible();
  }

  public isTouchOverlayVisible(): boolean {
    return this.combatActive && (this.touchOverlayEnabled || this.forceTouchVisible);
  }

  public isTouchOverlayEnabled(): boolean {
    return this.touchOverlayEnabled || this.forceTouchVisible;
  }

  private syncOverlayVisibility(): void {
    const show = this.isTouchOverlayVisible();
    this.root.classList.toggle('is-touch-hidden', !show);
    this.options.onTouchVisibilityChange?.(this.isTouchOverlayEnabled());
    if (show && this.stickPointerId === null) {
      this.positionStickResting();
    }
  }

  public applySettings(settings: UserSettings): void {
    this.hapticsEnabled = settings.hapticsEnabled;
    this.lang = settings.language;
    const opacity = Math.max(0.35, Math.min(1, settings.touchOpacity));
    const scale = Math.max(0.75, Math.min(1.3, settings.touchScale));
    document.documentElement.style.setProperty('--touch-opacity', opacity.toFixed(2));
    document.documentElement.style.setProperty('--touch-scale', scale.toFixed(2));
    this.stickSprintTag.textContent = this.lang === 'zh' ? '冲刺' : 'SPRINT';

    // Refresh static sublabels for language switch
    const lightBtn = this.buttons.get('light');
    if (lightBtn) lightBtn.subEl.textContent = this.lang === 'zh' ? '轻击' : 'LIGHT';
    const heavyBtn = this.buttons.get('heavy');
    if (heavyBtn) heavyBtn.subEl.textContent = this.lang === 'zh' ? '重击' : 'HEAVY';
    const blockBtn = this.buttons.get('block');
    if (blockBtn) blockBtn.subEl.textContent = this.lang === 'zh' ? '防御' : 'PARRY';

    // Force context refresh next tick
    this.lastContextAction = null;
    this.lastCanFly = null;
    this.lastRagePct = -1;
  }

  /** Clear all active pointers, keys, and one-shot latches (safe on pause/blur/screen switch) */
  public reset(): void {
    this.releaseStickVisual();
    this.keysDown.clear();
    this.keyDoubleTapSprint = false;
    this.prevGamepadButtons.clear();
    for (const binding of this.buttons.values()) {
      binding.activePointers.clear();
      binding.el.classList.remove('is-pressed');
    }
    this.latchedLight = false;
    this.latchedHeavy = false;
    this.latchedGrab = false;
    this.latchedJump = false;
    this.latchedBlock = false;
    this.latchedBeam = false;
    this.latchedRageUlt = false;
    this.latchedPause = false;
  }

  public destroy(): void {
    this.reset();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('resize', this.handleResize);
    this.root.remove();
  }
}
