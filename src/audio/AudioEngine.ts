import type { DamageType, TitanId, UserSettings } from '../types/game';
import { SoundBank } from './SoundBank';

export type BgmTrack = 'menu' | 'battle' | 'boss';

interface TrackPattern {
  bpm: number;
  stepsPerBeat: number; // 2 = eighth notes, 4 = sixteenth notes
  stepCount: number;
  taiko: number[]; // velocity 0..1
  rim: number[]; // velocity 0..1
  bassMidi: number[]; // 0 = rest
  brassMidi: number[]; // 0 = rest
  brassHoldSteps: number[]; // duration in steps
  arpMidi?: number[]; // optional sci-fi boss/menu arpeggio
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// ============================================================================
// Original Procedural Tokusatsu Battle & Menu Compositions (Zero External Audio)
// ============================================================================

const TRACK_PATTERNS: Record<BgmTrack, TrackPattern> = {
  // Brooding Heroic Kaiju Menu Theme — D Minor, 108 BPM (32 eighth-note steps = 4 bars)
  menu: {
    bpm: 108,
    stepsPerBeat: 2,
    stepCount: 32,
    taiko: [
      0.9, 0, 0, 0.45, 0.7, 0, 0, 0,
      0.9, 0, 0, 0.45, 0.7, 0, 0.5, 0,
      0.95, 0, 0, 0.45, 0.75, 0, 0, 0,
      0.9, 0, 0.5, 0, 0.85, 0, 0.6, 0.4,
    ],
    rim: [
      0, 0, 0, 0, 0, 0, 0.35, 0,
      0, 0, 0, 0, 0, 0, 0.35, 0.25,
      0, 0, 0, 0, 0, 0, 0.4, 0,
      0, 0, 0, 0.3, 0, 0.35, 0, 0.4,
    ],
    // D2=38, F2=41, G2=43, Ab2=44, A2=45, Bb2=46, C3=48
    bassMidi: [
      38, 0, 38, 0, 38, 0, 41, 0,
      38, 0, 38, 0, 43, 0, 41, 0,
      46, 0, 46, 0, 45, 0, 43, 0,
      41, 0, 40, 0, 38, 0, 45, 0,
    ],
    // Heroic low-brass motif (D4=62, F4=65, G4=67, Ab4=68, A4=69, Bb4=70, C5=72)
    brassMidi: [
      62, 0, 0, 0, 65, 0, 67, 0,
      69, 0, 0, 0, 0, 0, 67, 0,
      70, 0, 0, 0, 69, 0, 65, 0,
      64, 0, 0, 0, 62, 0, 0, 0,
    ],
    brassHoldSteps: [
      3.5, 0, 0, 0, 1.8, 0, 1.8, 0,
      5.0, 0, 0, 0, 0, 0, 1.8, 0,
      3.5, 0, 0, 0, 1.8, 0, 1.8, 0,
      3.5, 0, 0, 0, 3.5, 0, 0, 0,
    ],
    arpMidi: [
      74, 0, 0, 0, 0, 0, 77, 0,
      74, 0, 0, 0, 0, 0, 81, 0,
      70, 0, 0, 0, 0, 0, 74, 0,
      76, 0, 0, 0, 0, 0, 81, 0,
    ],
  },

  // Epic Tokusatsu City-Battle March — D Minor / Phrygian, 142 BPM (32 eighth-note steps)
  battle: {
    bpm: 142,
    stepsPerBeat: 2,
    stepCount: 32,
    taiko: [
      1.0, 0, 0.55, 0.65, 0.9, 0, 0.6, 0,
      1.0, 0, 0.55, 0.65, 0.9, 0.5, 0.75, 0.55,
      1.0, 0, 0.55, 0.65, 0.9, 0, 0.6, 0,
      1.0, 0.5, 0.75, 0.6, 0.95, 0.6, 0.85, 0.7,
    ],
    rim: [
      0, 0, 0.6, 0, 0, 0, 0.7, 0.4,
      0, 0, 0.6, 0, 0.5, 0, 0.75, 0.5,
      0, 0, 0.6, 0, 0, 0, 0.7, 0.4,
      0, 0.45, 0.65, 0.45, 0, 0.6, 0.7, 0.8,
    ],
    // Driving tokusatsu bass march: D2(38), F2(41), G2(43), Ab2(44), A2(45), Bb2(46), C3(48)
    bassMidi: [
      38, 38, 41, 38, 43, 38, 44, 43,
      38, 38, 41, 38, 45, 43, 41, 40,
      46, 46, 48, 46, 45, 45, 43, 41,
      43, 43, 44, 43, 45, 45, 48, 45,
    ],
    // Bold kaiju brass march melody
    brassMidi: [
      62, 0, 62, 65, 67, 0, 68, 67,
      65, 0, 62, 0, 69, 0, 0, 0,
      70, 0, 72, 70, 69, 0, 67, 65,
      67, 0, 68, 67, 69, 0, 74, 0,
    ],
    brassHoldSteps: [
      1.6, 0, 0.9, 0.9, 1.7, 0, 0.9, 0.9,
      1.7, 0, 1.7, 0, 3.4, 0, 0, 0,
      1.6, 0, 0.9, 0.9, 1.7, 0, 0.9, 0.9,
      1.6, 0, 0.9, 0.9, 1.7, 0, 1.8, 0,
    ],
  },

  // Final Boss Xylar Cosmic Siege — C# Minor / Tritone, 158 BPM (32 eighth-note steps)
  boss: {
    bpm: 158,
    stepsPerBeat: 2,
    stepCount: 32,
    taiko: [
      1.0, 0.55, 0.8, 0.6, 1.0, 0.55, 0.85, 0.65,
      1.0, 0.55, 0.8, 0.6, 1.0, 0.7, 0.9, 0.8,
      1.0, 0.55, 0.8, 0.6, 1.0, 0.55, 0.85, 0.65,
      1.0, 0.7, 0.9, 0.75, 1.0, 0.8, 0.95, 0.9,
    ],
    rim: [
      0, 0.5, 0.7, 0.4, 0, 0.5, 0.75, 0.55,
      0, 0.5, 0.7, 0.4, 0.6, 0.5, 0.8, 0.65,
      0, 0.5, 0.7, 0.4, 0, 0.5, 0.75, 0.55,
      0.5, 0.65, 0.75, 0.6, 0.7, 0.75, 0.85, 0.9,
    ],
    // C#2=37, D2=38, E2=40, F#2=42, G2=43, G#2=44, A2=45, B2=47
    bassMidi: [
      37, 37, 38, 37, 43, 37, 42, 40,
      37, 37, 44, 43, 42, 40, 38, 37,
      45, 45, 47, 45, 44, 44, 43, 42,
      43, 42, 40, 38, 44, 44, 47, 44,
    ],
    // Apocalyptic alien brass fanfare (C#4=61, D4=62, E4=64, F#4=66, G4=67, G#4=68, A4=69, B4=71, C#5=73)
    brassMidi: [
      61, 0, 62, 61, 67, 0, 66, 0,
      68, 0, 67, 64, 61, 0, 0, 0,
      69, 0, 71, 69, 68, 0, 67, 66,
      67, 0, 68, 71, 73, 0, 0, 0,
    ],
    brassHoldSteps: [
      1.7, 0, 0.9, 0.9, 1.8, 0, 1.8, 0,
      1.7, 0, 0.9, 0.9, 3.2, 0, 0, 0,
      1.7, 0, 0.9, 0.9, 1.7, 0, 0.9, 0.9,
      1.7, 0, 0.9, 0.9, 3.6, 0, 0, 0,
    ],
    // Urgent cosmic synth ostinato
    arpMidi: [
      73, 76, 79, 80, 73, 76, 79, 80,
      73, 74, 79, 78, 73, 76, 80, 79,
      81, 80, 76, 73, 80, 79, 76, 73,
      79, 78, 76, 74, 80, 83, 85, 80,
    ],
  },
};

/**
 * 100% Offline Procedural Tokusatsu Audio Engine for KAIJU: TITAN MELEE.
 * Manages Web Audio unlock on mobile/WebView, dynamic range compression,
 * SFX routing through SoundBank, and a real-time lookahead Tokusatsu BGM sequencer.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private soundBank: SoundBank | null = null;
  private bgmNoiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private masterVolume = 0.85;
  private sfxVolume = 0.9;
  private bgmVolume = 0.68;

  // BGM Sequencer state
  private currentBgm: BgmTrack | null = null;
  private pendingBgm: BgmTrack | null = null;
  private bgmTimerId: number | null = null;
  private bgmStep = 0;
  private bgmNextStepTime = 0;

  // Lifecycle listeners
  private unlockAttached = false;
  private readonly onFirstGesture: () => void;
  private readonly onVisibilityChange: () => void;

  constructor(autoBindUnlock = true) {
    this.onFirstGesture = () => {
      this.unlock();
    };
    this.onVisibilityChange = () => {
      if (!this.ctx || typeof document === 'undefined') return;
      if (document.hidden) {
        this.ctx.suspend().catch(() => {});
      } else if (!this.muted) {
        this.ctx.resume().catch(() => {});
      }
    };

    if (autoBindUnlock && typeof window !== 'undefined') {
      this.bindUnlockListeners();
    }
  }

  private bindUnlockListeners(): void {
    if (this.unlockAttached || typeof window === 'undefined') return;
    this.unlockAttached = true;
    const opts: AddEventListenerOptions = { passive: true };
    window.addEventListener('pointerdown', this.onFirstGesture, opts);
    window.addEventListener('touchstart', this.onFirstGesture, opts);
    window.addEventListener('keydown', this.onFirstGesture, opts);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  private unbindUnlockListeners(): void {
    if (!this.unlockAttached || typeof window === 'undefined') return;
    this.unlockAttached = false;
    window.removeEventListener('pointerdown', this.onFirstGesture);
    window.removeEventListener('touchstart', this.onFirstGesture);
    window.removeEventListener('keydown', this.onFirstGesture);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return null;

    try {
      const ctx = new AudioCtxCtor();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.18, ctx.currentTime);

      const masterGain = ctx.createGain();
      const sfxGain = ctx.createGain();
      const bgmGain = ctx.createGain();

      sfxGain.connect(compressor);
      bgmGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.ctx = ctx;
      this.compressor = compressor;
      this.masterGain = masterGain;
      this.sfxGain = sfxGain;
      this.bgmGain = bgmGain;
      this.soundBank = new SoundBank(ctx, sfxGain);

      // Build lightweight short noise buffer for taiko stick slaps & rim clicks
      const len = Math.floor(ctx.sampleRate * 0.25);
      const nb = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = nb.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      this.bgmNoiseBuffer = nb;

      this.applyGainTargets(true);
      return ctx;
    } catch {
      return null;
    }
  }

  private applyGainTargets(immediate = false): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const masterTarget = this.muted ? 0 : this.masterVolume;

    if (immediate) {
      this.masterGain.gain.setValueAtTime(masterTarget, now);
      this.sfxGain.gain.setValueAtTime(this.sfxVolume, now);
      this.bgmGain.gain.setValueAtTime(this.bgmVolume * 0.55, now);
    } else {
      this.masterGain.gain.setTargetAtTime(masterTarget, now, 0.03);
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.03);
      this.bgmGain.gain.setTargetAtTime(this.bgmVolume * 0.55, now, 0.04);
    }
  }

  /**
   * Unlocks/resumes Web Audio safely on first touch, click, or keypress (required on iOS/Android WebView).
   */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (this.pendingBgm && !this.currentBgm) {
          const track = this.pendingBgm;
          this.pendingBgm = null;
          this.startBgm(track);
        }
      }).catch(() => {});
    } else if (this.pendingBgm && !this.currentBgm) {
      const track = this.pendingBgm;
      this.pendingBgm = null;
      this.startBgm(track);
    }

    // Remove gesture listeners once successfully running
    if (ctx.state === 'running' && this.unlockAttached && typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.onFirstGesture);
      window.removeEventListener('touchstart', this.onFirstGesture);
      window.removeEventListener('keydown', this.onFirstGesture);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGainTargets(false);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /**
   * Adjusts BGM, SFX, and optional Master volume in [0..1] smoothly.
   */
  public setVolumes(bgm: number, sfx: number, master?: number): void {
    this.bgmVolume = Math.max(0, Math.min(1, bgm));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    if (master !== undefined) {
      this.masterVolume = Math.max(0, Math.min(1, master));
    }
    this.applyGainTargets(false);
  }

  /**
   * Convenience sync directly from UserSettings.
   */
  public applySettings(
    settings: Pick<UserSettings, 'masterVolume' | 'sfxVolume' | 'musicVolume'>
  ): void {
    this.setVolumes(settings.musicVolume, settings.sfxVolume, settings.masterVolume);
  }

  // --------------------------------------------------------------------------
  // Procedural Tokusatsu Battle BGM Sequencer
  // --------------------------------------------------------------------------

  public startBgm(track: BgmTrack): void {
    if (this.currentBgm === track && this.bgmTimerId !== null) return;

    const ctx = this.ensureContext();
    if (!ctx) {
      this.pendingBgm = track;
      return;
    }

    if (ctx.state === 'suspended') {
      this.pendingBgm = track;
      ctx.resume().then(() => {
        if (this.pendingBgm === track) {
          this.pendingBgm = null;
          this.startBgm(track);
        }
      }).catch(() => {});
      return;
    }

    this.stopBgm();
    this.currentBgm = track;
    this.pendingBgm = null;
    this.bgmStep = 0;
    this.bgmNextStepTime = ctx.currentTime + 0.06;

    // Fade BGM gain gently in
    if (this.bgmGain) {
      const now = ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(0.001, now);
      this.bgmGain.gain.linearRampToValueAtTime(this.bgmVolume * 0.55, now + 0.35);
    }

    this.scheduleBgmLookahead();
    if (typeof window !== 'undefined') {
      this.bgmTimerId = window.setInterval(() => this.scheduleBgmLookahead(), 45);
    }
  }

  public stopBgm(): void {
    if (this.bgmTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmTimerId);
      this.bgmTimerId = null;
    }
    this.currentBgm = null;
    this.pendingBgm = null;
    if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }
  }

  private scheduleBgmLookahead(): void {
    if (!this.ctx || !this.bgmGain || !this.currentBgm) return;
    if (this.ctx.state !== 'running') return;

    const pattern = TRACK_PATTERNS[this.currentBgm];
    const stepDuration = 60 / pattern.bpm / pattern.stepsPerBeat;
    const lookaheadHorizon = this.ctx.currentTime + 0.16;

    // Guard against tab sleep causing catch-up burst
    if (this.bgmNextStepTime < this.ctx.currentTime - 0.25) {
      this.bgmNextStepTime = this.ctx.currentTime + 0.05;
    }

    while (this.bgmNextStepTime < lookaheadHorizon) {
      this.triggerBgmStep(pattern, this.bgmStep, this.bgmNextStepTime, stepDuration);
      this.bgmNextStepTime += stepDuration;
      this.bgmStep = (this.bgmStep + 1) % pattern.stepCount;
    }
  }

  private triggerBgmStep(
    pattern: TrackPattern,
    step: number,
    time: number,
    stepDur: number
  ): void {
    if (!this.ctx || !this.bgmGain) return;

    // 1. Deep Odaiko Taiko Drum
    const taikoVel = pattern.taiko[step];
    if (taikoVel > 0) {
      this.synthTaiko(time, taikoVel);
    }

    // 2. Crisp Rim / Military Snare Accent
    const rimVel = pattern.rim[step];
    if (rimVel > 0) {
      this.synthRimClack(time, rimVel);
    }

    // 3. Driving Tokusatsu Bass Ostinato
    const bassMidi = pattern.bassMidi[step];
    if (bassMidi > 0) {
      this.synthBass(time, midiToHz(bassMidi), stepDur * 0.85);
    }

    // 4. Heroic Detuned Brass Horn Lead
    const brassMidi = pattern.brassMidi[step];
    if (brassMidi > 0) {
      const hold = Math.max(0.8, pattern.brassHoldSteps[step] || 1.2);
      this.synthTokusatsuBrass(time, midiToHz(brassMidi), stepDur * hold);
    }

    // 5. Optional Alien Boss / Menu Radar Arpeggio
    if (pattern.arpMidi) {
      const arp = pattern.arpMidi[step];
      if (arp > 0) {
        this.synthArp(time, midiToHz(arp), stepDur * 0.72);
      }
    }
  }

  private synthTaiko(time: number, vel: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118 + vel * 20, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.19);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(0.52 * vel, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.28);

    osc.connect(g).connect(this.bgmGain);
    osc.start(time);
    osc.stop(time + 0.3);

    // Drumhead slap transient
    if (this.bgmNoiseBuffer) {
      const slap = this.ctx.createBufferSource();
      slap.buffer = this.bgmNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340, time);
      bp.Q.setValueAtTime(1.8, time);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.24 * vel, time);
      sg.gain.exponentialRampToValueAtTime(0.001, time + 0.065);
      slap.connect(bp).connect(sg).connect(this.bgmGain);
      slap.start(time);
      slap.stop(time + 0.08);
    }
  }

  private synthRimClack(time: number, vel: number): void {
    if (!this.ctx || !this.bgmGain || !this.bgmNoiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.bgmNoiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1650, time);
    hp.Q.setValueAtTime(2.4, time);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18 * vel, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.055);

    src.connect(hp).connect(g).connect(this.bgmGain);
    src.start(time);
    src.stop(time + 0.07);
  }

  private synthBass(time: number, freq: number, dur: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, time);
    lp.frequency.exponentialRampToValueAtTime(160, time + dur);
    lp.Q.setValueAtTime(2.5, time);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(0.28, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(lp).connect(g).connect(this.bgmGain);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  private synthTokusatsuBrass(time: number, freq: number, dur: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq * 0.9965, time);
    oscB.frequency.setValueAtTime(freq * 1.0035, time);

    // Classic brass horn swell filter envelope
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, time);
    lp.frequency.exponentialRampToValueAtTime(2200, time + Math.min(0.08, dur * 0.25));
    lp.frequency.exponentialRampToValueAtTime(760, time + dur);
    lp.Q.setValueAtTime(2.2, time);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(0.16, time + 0.035);
    g.gain.setValueAtTime(0.14, time + Math.max(0.05, dur * 0.72));
    g.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.04);

    oscA.connect(lp);
    oscB.connect(lp);
    lp.connect(g).connect(this.bgmGain);

    oscA.start(time);
    oscB.start(time);
    oscA.stop(time + dur + 0.06);
    oscB.stop(time + dur + 0.06);
  }

  private synthArp(time: number, freq: number, dur: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(0.11, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(g).connect(this.bgmGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  // --------------------------------------------------------------------------
  // SFX Facade (Safe no-ops when muted or before audio unlock)
  // --------------------------------------------------------------------------

  private readyBank(): SoundBank | null {
    if (this.muted) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.soundBank) return null;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
      return null;
    }
    return this.soundBank;
  }

  public playRoar(titanId: TitanId): void {
    this.readyBank()?.playRoar(titanId);
  }

  public playHit(damageType: DamageType, heavy = false): void {
    this.readyBank()?.playHit(damageType, heavy);
  }

  public playBlock(): void {
    this.readyBank()?.playBlock();
  }

  public playParry(): void {
    this.readyBank()?.playParry();
  }

  public playFootstep(): void {
    this.readyBank()?.playFootstep();
  }

  public playSwing(): void {
    this.readyBank()?.playSwing();
  }

  public playGrab(): void {
    this.readyBank()?.playGrab();
  }

  public playThrow(): void {
    this.readyBank()?.playThrow();
  }

  public playBuildingCollapse(): void {
    this.readyBank()?.playBuildingCollapse();
  }

  public playExplosion(): void {
    this.readyBank()?.playExplosion();
  }

  public playBeamStart(isMech = false): void {
    this.readyBank()?.playBeamStart(isMech);
  }

  public playBeamClashWin(): void {
    this.readyBank()?.playBeamClashWin();
  }

  public playRageActivate(): void {
    this.readyBank()?.playRageActivate();
  }

  public playKjSplit(): void {
    this.readyBank()?.playKjSplit();
  }

  public playPickup(): void {
    this.readyBank()?.playPickup();
  }

  public playUiClick(): void {
    this.readyBank()?.playUiClick();
  }

  public playUiConfirm(): void {
    this.readyBank()?.playUiConfirm();
  }

  public playKo(): void {
    this.readyBank()?.playKo();
  }

  public playMaserFire(): void {
    this.readyBank()?.playMaserFire();
  }

  public dispose(): void {
    this.stopBgm();
    this.unbindUnlockListeners();
    if (this.compressor) {
      this.compressor.disconnect();
      this.compressor = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.soundBank = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.bgmNoiseBuffer = null;
  }
}
