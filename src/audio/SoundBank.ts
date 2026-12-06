import type { DamageType, TitanId } from '../types/game';

/**
 * 100% Offline Procedural Tokusatsu SFX Synthesizer built purely on Web Audio API.
 * Pre-generates noise buffers and distortion waveshaper curves once per AudioContext
 * for crisp, zero-dependency, low-latency mobile playback.
 */
export class SoundBank {
  private readonly ctx: AudioContext;
  private readonly dest: AudioNode;

  private readonly whiteNoise: AudioBuffer;
  private readonly pinkNoise: AudioBuffer;
  private readonly brownNoise: AudioBuffer;

  private readonly softClipCurve: Float32Array<ArrayBuffer>;
  private readonly hardClipCurve: Float32Array<ArrayBuffer>;
  private readonly metallicFoldCurve: Float32Array<ArrayBuffer>;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.dest = destination;

    this.whiteNoise = this.buildWhiteNoiseBuffer(2.0);
    this.pinkNoise = this.buildPinkNoiseBuffer(2.0);
    this.brownNoise = this.buildBrownNoiseBuffer(2.2);

    this.softClipCurve = this.buildSoftClipCurve(2.4);
    this.hardClipCurve = this.buildHardClipCurve(7.5);
    this.metallicFoldCurve = this.buildMetallicFoldCurve();
  }

  // --------------------------------------------------------------------------
  // Pre-baked Procedural Buffers & Curves
  // --------------------------------------------------------------------------

  private buildWhiteNoiseBuffer(durationSec: number): AudioBuffer {
    const length = Math.floor(this.ctx.sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private buildPinkNoiseBuffer(durationSec: number): AudioBuffer {
    const length = Math.floor(this.ctx.sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink));
    }
    return buffer;
  }

  private buildBrownNoiseBuffer(durationSec: number): AudioBuffer {
    const length = Math.floor(this.ctx.sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.025 * white) / 1.025;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.4));
    }
    return buffer;
  }

  private buildSoftClipCurve(drive: number): Float32Array<ArrayBuffer> {
    const n = 512;
    const curve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * drive);
    }
    return curve;
  }

  private buildHardClipCurve(drive: number): Float32Array<ArrayBuffer> {
    const n = 512;
    const curve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.max(-0.92, Math.min(0.92, Math.tanh(x * drive) * 1.15));
    }
    return curve;
  }

  private buildMetallicFoldCurve(): Float32Array<ArrayBuffer> {
    const n = 512;
    const curve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.sin(x * Math.PI * 2.2) * 0.72 + Math.tanh(x * 3.0) * 0.28;
    }
    return curve;
  }

  private createNoiseSource(buffer: AudioBuffer, loop = false): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = loop;
    return src;
  }

  private createShaper(curve: Float32Array<ArrayBuffer>): WaveShaperNode {
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = curve;
    shaper.oversample = '2x';
    return shaper;
  }

  private jitter(base: number, pct = 0.06): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  // --------------------------------------------------------------------------
  // Signature Procedural Kaiju Roars (All 8 Playable & Boss Titans)
  // --------------------------------------------------------------------------

  public playRoar(titanId: TitanId): void {
    switch (titanId) {
      case 'atomic_rex':
        this.roarAtomicRex();
        break;
      case 'aureus_07':
        this.roarAureus07();
        break;
      case 'carapax':
        this.roarCarapax();
        break;
      case 'pyroclast':
        this.roarPyroclast();
        break;
      case 'aegis_mech':
        this.roarAegisMech();
        break;
      case 'scytheclaw':
        this.roarScytheclaw();
        break;
      case 'abyssor':
        this.roarAbyssor();
        break;
      case 'tridrako_prime':
        this.roarTridrakoPrime();
        break;
      default:
        this.roarAtomicRex();
        break;
    }
  }

  /** Atomic Rex: Bowed metallic-resin screech cascading into sub-harmonic tectonic bellow. */
  private roarAtomicRex(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.72, t);
    out.connect(this.dest);

    // Phase 1: Iconic resonant screech attack (0..0.48s)
    const screech = this.ctx.createOscillator();
    screech.type = 'sawtooth';
    screech.frequency.setValueAtTime(640, t);
    screech.frequency.exponentialRampToValueAtTime(1420, t + 0.14);
    screech.frequency.exponentialRampToValueAtTime(480, t + 0.48);

    const fmMod = this.ctx.createOscillator();
    fmMod.type = 'triangle';
    fmMod.frequency.setValueAtTime(42, t);
    fmMod.frequency.linearRampToValueAtTime(18, t + 0.5);
    const fmGain = this.ctx.createGain();
    fmGain.gain.setValueAtTime(280, t);
    fmGain.gain.exponentialRampToValueAtTime(40, t + 0.5);
    fmMod.connect(fmGain).connect(screech.frequency);

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1250, t);
    formant.frequency.exponentialRampToValueAtTime(620, t + 0.5);
    formant.Q.setValueAtTime(5.2, t);

    const shaper = this.createShaper(this.hardClipCurve);
    const screechGain = this.ctx.createGain();
    screechGain.gain.setValueAtTime(0.001, t);
    screechGain.gain.linearRampToValueAtTime(0.55, t + 0.05);
    screechGain.gain.exponentialRampToValueAtTime(0.001, t + 0.56);

    screech.connect(formant).connect(shaper).connect(screechGain).connect(out);
    screech.start(t);
    fmMod.start(t);
    screech.stop(t + 0.6);
    fmMod.stop(t + 0.6);

    // Phase 2: Colossal sub-harmonic saurian bellow (0.12..1.45s)
    const bodyOsc = this.ctx.createOscillator();
    bodyOsc.type = 'sawtooth';
    bodyOsc.frequency.setValueAtTime(142, t + 0.1);
    bodyOsc.frequency.exponentialRampToValueAtTime(92, t + 0.65);
    bodyOsc.frequency.exponentialRampToValueAtTime(52, t + 1.42);

    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(72, t + 0.1);
    subOsc.frequency.exponentialRampToValueAtTime(34, t + 1.42);

    // Throat growl flutter
    const growlLfo = this.ctx.createOscillator();
    growlLfo.frequency.setValueAtTime(22, t + 0.1);
    growlLfo.frequency.linearRampToValueAtTime(11, t + 1.35);
    const growlDepth = this.ctx.createGain();
    growlDepth.gain.setValueAtTime(16, t + 0.1);
    growlLfo.connect(growlDepth).connect(bodyOsc.frequency);

    const bodyLp = this.ctx.createBiquadFilter();
    bodyLp.type = 'lowpass';
    bodyLp.frequency.setValueAtTime(680, t + 0.1);
    bodyLp.frequency.exponentialRampToValueAtTime(210, t + 1.4);
    bodyLp.Q.setValueAtTime(3.2, t + 0.1);

    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, t + 0.08);
    bodyGain.gain.linearRampToValueAtTime(0.65, t + 0.24);
    bodyGain.gain.setValueAtTime(0.55, t + 0.85);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 1.48);

    const bodyShaper = this.createShaper(this.softClipCurve);
    bodyOsc.connect(bodyLp).connect(bodyShaper).connect(bodyGain).connect(out);
    subOsc.connect(bodyGain);

    bodyOsc.start(t + 0.08);
    subOsc.start(t + 0.08);
    growlLfo.start(t + 0.08);
    bodyOsc.stop(t + 1.52);
    subOsc.stop(t + 1.52);
    growlLfo.stop(t + 1.52);

    // Breath roar grit
    const rasp = this.createNoiseSource(this.pinkNoise);
    const raspBp = this.ctx.createBiquadFilter();
    raspBp.type = 'bandpass';
    raspBp.frequency.setValueAtTime(520, t + 0.12);
    raspBp.frequency.exponentialRampToValueAtTime(180, t + 1.35);
    raspBp.Q.setValueAtTime(2.0, t + 0.12);
    const raspGain = this.ctx.createGain();
    raspGain.gain.setValueAtTime(0.001, t + 0.1);
    raspGain.gain.linearRampToValueAtTime(0.45, t + 0.26);
    raspGain.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
    rasp.connect(raspBp).connect(raspGain).connect(out);
    rasp.start(t + 0.1);
    rasp.stop(t + 1.44);
  }

  /** Aureus-07 (King Joe): Iconic extraterrestrial resonant metallic synth-warble! */
  private roarAureus07(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.65, t);
    out.connect(this.dest);

    const carrierA = this.ctx.createOscillator();
    const carrierB = this.ctx.createOscillator();
    carrierA.type = 'triangle';
    carrierB.type = 'sine';
    carrierA.frequency.setValueAtTime(480, t);
    carrierB.frequency.setValueAtTime(722, t);

    // Classic rapid alien computer/robot alternating warble
    const warble = this.ctx.createOscillator();
    warble.type = 'sine';
    warble.frequency.setValueAtTime(17, t);
    warble.frequency.linearRampToValueAtTime(25, t + 0.45);
    warble.frequency.linearRampToValueAtTime(13, t + 1.15);

    const warbleDepthA = this.ctx.createGain();
    const warbleDepthB = this.ctx.createGain();
    warbleDepthA.gain.setValueAtTime(135, t);
    warbleDepthB.gain.setValueAtTime(210, t);
    warble.connect(warbleDepthA).connect(carrierA.frequency);
    warble.connect(warbleDepthB).connect(carrierB.frequency);

    // Metallic resonance bandpass + wavefold
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1080, t);
    bp.frequency.linearRampToValueAtTime(1520, t + 0.55);
    bp.frequency.linearRampToValueAtTime(860, t + 1.2);
    bp.Q.setValueAtTime(6.5, t);

    const fold = this.createShaper(this.metallicFoldCurve);
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.001, t);
    amp.gain.linearRampToValueAtTime(0.62, t + 0.06);
    amp.gain.setValueAtTime(0.56, t + 0.85);
    amp.gain.exponentialRampToValueAtTime(0.001, t + 1.28);

    carrierA.connect(fold);
    carrierB.connect(fold);
    fold.connect(bp).connect(amp).connect(out);

    // Heavy Pedan hydraulic bass hum underneath
    const sub = this.ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(102, t);
    sub.frequency.exponentialRampToValueAtTime(64, t + 1.2);
    const subLp = this.ctx.createBiquadFilter();
    subLp.type = 'lowpass';
    subLp.frequency.setValueAtTime(260, t);
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.001, t);
    subGain.gain.linearRampToValueAtTime(0.36, t + 0.1);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
    sub.connect(subLp).connect(subGain).connect(out);

    carrierA.start(t);
    carrierB.start(t);
    warble.start(t);
    sub.start(t);
    carrierA.stop(t + 1.32);
    carrierB.stop(t + 1.32);
    warble.stop(t + 1.32);
    sub.stop(t + 1.32);
  }

  /** Carapax: Guttural armored ankylosaur multi-bark bellow. */
  private roarCarapax(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.7, t);
    out.connect(this.dest);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(235, t);
    osc.frequency.exponentialRampToValueAtTime(155, t + 0.3);
    osc.frequency.exponentialRampToValueAtTime(210, t + 0.52);
    osc.frequency.exponentialRampToValueAtTime(76, t + 1.15);

    const flutter = this.ctx.createOscillator();
    flutter.type = 'square';
    flutter.frequency.setValueAtTime(29, t);
    const flGain = this.ctx.createGain();
    flGain.gain.setValueAtTime(34, t);
    flutter.connect(flGain).connect(osc.frequency);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, t);
    bp.frequency.exponentialRampToValueAtTime(240, t + 1.1);
    bp.Q.setValueAtTime(2.8, t);

    const shaper = this.createShaper(this.hardClipCurve);
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.001, t);
    amp.gain.linearRampToValueAtTime(0.72, t + 0.07);
    amp.gain.exponentialRampToValueAtTime(0.001, t + 1.2);

    osc.connect(shaper).connect(bp).connect(amp).connect(out);

    const noise = this.createNoiseSource(this.brownNoise);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.001, t);
    nGain.gain.linearRampToValueAtTime(0.55, t + 0.12);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
    noise.connect(nGain).connect(out);

    osc.start(t);
    flutter.start(t);
    noise.start(t);
    osc.stop(t + 1.24);
    flutter.stop(t + 1.24);
    noise.stop(t + 1.2);
  }

  /** Pyroclast: High-altitude screeching pterosaur cry + supersonic volcanic jet wash. */
  private roarPyroclast(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.62, t);
    out.connect(this.dest);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1450, t);
    osc.frequency.exponentialRampToValueAtTime(2650, t + 0.16);
    osc.frequency.exponentialRampToValueAtTime(1250, t + 0.52);
    osc.frequency.exponentialRampToValueAtTime(1950, t + 0.72);
    osc.frequency.exponentialRampToValueAtTime(840, t + 1.18);

    const vibrato = this.ctx.createOscillator();
    vibrato.frequency.setValueAtTime(46, t);
    const vibGain = this.ctx.createGain();
    vibGain.gain.setValueAtTime(190, t);
    vibrato.connect(vibGain).connect(osc.frequency);

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(2100, t);
    formant.frequency.exponentialRampToValueAtTime(1100, t + 1.15);
    formant.Q.setValueAtTime(4.8, t);

    const shaper = this.createShaper(this.softClipCurve);
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.001, t);
    amp.gain.linearRampToValueAtTime(0.6, t + 0.06);
    amp.gain.exponentialRampToValueAtTime(0.001, t + 1.24);

    osc.connect(shaper).connect(formant).connect(amp).connect(out);

    // Supersonic wind / magma jet roar tail
    const jet = this.createNoiseSource(this.pinkNoise);
    const jetBp = this.ctx.createBiquadFilter();
    jetBp.type = 'bandpass';
    jetBp.frequency.setValueAtTime(980, t);
    jetBp.frequency.exponentialRampToValueAtTime(320, t + 1.2);
    jetBp.Q.setValueAtTime(1.6, t);
    const jetGain = this.ctx.createGain();
    jetGain.gain.setValueAtTime(0.001, t);
    jetGain.gain.linearRampToValueAtTime(0.45, t + 0.15);
    jetGain.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
    jet.connect(jetBp).connect(jetGain).connect(out);

    osc.start(t);
    vibrato.start(t);
    jet.start(t);
    osc.stop(t + 1.28);
    vibrato.stop(t + 1.28);
    jet.stop(t + 1.28);
  }

  /** Aegis-Mech: Heavy GTDC servo-turbine spin-up + vocoded metallic chord roar. */
  private roarAegisMech(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.65, t);
    out.connect(this.dest);

    // Turbine whine
    const turbine = this.ctx.createOscillator();
    turbine.type = 'triangle';
    turbine.frequency.setValueAtTime(190, t);
    turbine.frequency.exponentialRampToValueAtTime(780, t + 0.35);
    turbine.frequency.exponentialRampToValueAtTime(340, t + 1.25);

    const freqs = [110, 165, 221];
    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(360, t);
    formant.frequency.exponentialRampToValueAtTime(1750, t + 0.35);
    formant.frequency.exponentialRampToValueAtTime(420, t + 1.25);
    formant.Q.setValueAtTime(4.2, t);

    const fold = this.createShaper(this.metallicFoldCurve);
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.001, t);
    amp.gain.linearRampToValueAtTime(0.58, t + 0.08);
    amp.gain.exponentialRampToValueAtTime(0.001, t + 1.3);

    turbine.connect(fold);
    for (const f of freqs) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.72, t + 1.25);
      o.connect(fold);
      o.start(t);
      o.stop(t + 1.32);
    }
    fold.connect(formant).connect(amp).connect(out);
    turbine.start(t);
    turbine.stop(t + 1.32);
  }

  /** Scytheclaw: Razor alien cyborg metallic blade-shriek. */
  private roarScytheclaw(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.62, t);
    out.connect(this.dest);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(2850, t + 0.22);
    osc.frequency.exponentialRampToValueAtTime(640, t + 1.05);

    const mod = this.ctx.createOscillator();
    mod.type = 'square';
    mod.frequency.setValueAtTime(38, t);
    const modGain = this.ctx.createGain();
    modGain.gain.setValueAtTime(360, t);
    mod.connect(modGain).connect(osc.frequency);

    const fold = this.createShaper(this.metallicFoldCurve);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, t);
    bp.Q.setValueAtTime(5.0, t);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.001, t);
    amp.gain.linearRampToValueAtTime(0.55, t + 0.05);
    amp.gain.exponentialRampToValueAtTime(0.001, t + 1.1);

    osc.connect(fold).connect(bp).connect(amp).connect(out);

    // Metallic unsheathing steel hiss
    const steel = this.createNoiseSource(this.whiteNoise);
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(3200, t);
    hp.frequency.exponentialRampToValueAtTime(6400, t + 0.45);
    hp.Q.setValueAtTime(7.0, t);
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.001, t);
    sGain.gain.linearRampToValueAtTime(0.32, t + 0.04);
    sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    steel.connect(hp).connect(sGain).connect(out);

    osc.start(t);
    mod.start(t);
    steel.start(t);
    osc.stop(t + 1.14);
    mod.stop(t + 1.14);
    steel.stop(t + 0.6);
  }

  /** Abyssor: Demonic subterranean abyssal bass roar + distorted shrill overtone. */
  private roarAbyssor(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.74, t);
    out.connect(this.dest);

    const low1 = this.ctx.createOscillator();
    const low2 = this.ctx.createOscillator();
    low1.type = 'sawtooth';
    low2.type = 'sawtooth';
    low1.frequency.setValueAtTime(88, t);
    low2.frequency.setValueAtTime(93.5, t);
    low1.frequency.exponentialRampToValueAtTime(38, t + 1.45);
    low2.frequency.exponentialRampToValueAtTime(41, t + 1.45);

    const shaper = this.createShaper(this.hardClipCurve);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 1.4);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.001, t);
    amp.gain.linearRampToValueAtTime(0.64, t + 0.12);
    amp.gain.exponentialRampToValueAtTime(0.001, t + 1.5);

    low1.connect(shaper);
    low2.connect(shaper);
    shaper.connect(lp).connect(amp).connect(out);

    // Eerie shrill demonic overtone
    const demon = this.ctx.createOscillator();
    demon.type = 'sawtooth';
    demon.frequency.setValueAtTime(1380, t + 0.08);
    demon.frequency.exponentialRampToValueAtTime(540, t + 1.1);
    const dBp = this.ctx.createBiquadFilter();
    dBp.type = 'bandpass';
    dBp.frequency.setValueAtTime(1020, t + 0.08);
    dBp.Q.setValueAtTime(6.0, t + 0.08);
    const dGain = this.ctx.createGain();
    dGain.gain.setValueAtTime(0.001, t + 0.08);
    dGain.gain.linearRampToValueAtTime(0.32, t + 0.2);
    dGain.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
    demon.connect(dBp).connect(dGain).connect(out);

    low1.start(t);
    low2.start(t);
    demon.start(t + 0.08);
    low1.stop(t + 1.55);
    low2.stop(t + 1.55);
    demon.stop(t + 1.2);
  }

  /** Tridrako Prime: Iconic Tri-Harmonic Alien Chime-Shriek + crackling gravity hum! */
  private roarTridrakoPrime(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.68, t);
    out.connect(this.dest);

    // Three interlocking alien dragon heads with shimmering bell-chime trills
    const heads = [
      { delay: 0.0, startHz: 1180, endHz: 740, trillHz: 28 },
      { delay: 0.11, startHz: 1520, endHz: 960, trillHz: 33 },
      { delay: 0.22, startHz: 1920, endHz: 1180, trillHz: 37 },
    ];

    for (const h of heads) {
      const st = t + h.delay;
      const car = this.ctx.createOscillator();
      car.type = 'triangle';
      car.frequency.setValueAtTime(h.startHz, st);
      car.frequency.exponentialRampToValueAtTime(h.startHz * 1.16, st + 0.18);
      car.frequency.exponentialRampToValueAtTime(h.endHz, st + 1.05);

      const trill = this.ctx.createOscillator();
      trill.type = 'sine';
      trill.frequency.setValueAtTime(h.trillHz, st);
      const trillDepth = this.ctx.createGain();
      trillDepth.gain.setValueAtTime(160, st);
      trill.connect(trillDepth).connect(car.frequency);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(h.startHz, st);
      bp.Q.setValueAtTime(5.5, st);

      const fold = this.createShaper(this.metallicFoldCurve);
      const amp = this.ctx.createGain();
      amp.gain.setValueAtTime(0.001, st);
      amp.gain.linearRampToValueAtTime(0.38, st + 0.06);
      amp.gain.exponentialRampToValueAtTime(0.001, st + 1.15);

      car.connect(fold).connect(bp).connect(amp).connect(out);
      car.start(st);
      trill.start(st);
      car.stop(st + 1.2);
      trill.stop(st + 1.2);
    }

    // Cosmic gravity bass drone
    const grav = this.ctx.createOscillator();
    grav.type = 'sine';
    grav.frequency.setValueAtTime(64, t);
    grav.frequency.exponentialRampToValueAtTime(42, t + 1.35);
    const gGain = this.ctx.createGain();
    gGain.gain.setValueAtTime(0.001, t);
    gGain.gain.linearRampToValueAtTime(0.45, t + 0.15);
    gGain.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
    grav.connect(gGain).connect(out);
    grav.start(t);
    grav.stop(t + 1.45);
  }

  // --------------------------------------------------------------------------
  // Combat, Destruction, Military & UI SFX Catalog
  // --------------------------------------------------------------------------

  public playHit(damageType: DamageType, heavy = false): void {
    const t = this.ctx.currentTime;
    const gainScale = heavy ? 0.92 : 0.65;

    // 1. Universal meaty sub-punch transient
    const punch = this.ctx.createOscillator();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(this.jitter(heavy ? 165 : 135, 0.08), t);
    punch.frequency.exponentialRampToValueAtTime(heavy ? 28 : 38, t + (heavy ? 0.24 : 0.14));

    const punchGain = this.ctx.createGain();
    punchGain.gain.setValueAtTime(0.75 * gainScale, t);
    punchGain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.28 : 0.16));

    const shaper = this.createShaper(this.softClipCurve);
    punch.connect(shaper).connect(punchGain).connect(this.dest);
    punch.start(t);
    punch.stop(t + 0.3);

    if (damageType === 'blunt') {
      // Heavy bone/armor crunch noise burst
      const noise = this.createNoiseSource(this.pinkNoise);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(heavy ? 1600 : 1100, t);
      bp.frequency.exponentialRampToValueAtTime(180, t + (heavy ? 0.26 : 0.15));
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.68 * gainScale, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.28 : 0.16));
      noise.connect(bp).connect(nGain).connect(this.dest);
      noise.start(t);
      noise.stop(t + 0.3);
    } else if (damageType === 'edged') {
      // Razor metallic slash + tearing crunch
      const slash = this.createNoiseSource(this.whiteNoise);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(this.jitter(4400, 0.1), t);
      bp.frequency.exponentialRampToValueAtTime(920, t + (heavy ? 0.22 : 0.13));
      bp.Q.setValueAtTime(3.0, t);
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.62 * gainScale, t);
      sGain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.24 : 0.15));
      slash.connect(bp).connect(sGain).connect(this.dest);
      slash.start(t);
      slash.stop(t + 0.26);

      const metallic = this.ctx.createOscillator();
      metallic.type = 'sawtooth';
      metallic.frequency.setValueAtTime(this.jitter(1480, 0.08), t);
      metallic.frequency.exponentialRampToValueAtTime(420, t + 0.14);
      const mGain = this.ctx.createGain();
      mGain.gain.setValueAtTime(0.28 * gainScale, t);
      mGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      metallic.connect(mGain).connect(this.dest);
      metallic.start(t);
      metallic.stop(t + 0.18);
    } else {
      // Energy plasma zap + crackling sizzle
      const zap = this.ctx.createOscillator();
      zap.type = 'sawtooth';
      zap.frequency.setValueAtTime(this.jitter(980, 0.09), t);
      zap.frequency.exponentialRampToValueAtTime(160, t + (heavy ? 0.28 : 0.18));
      const zBp = this.ctx.createBiquadFilter();
      zBp.type = 'bandpass';
      zBp.frequency.setValueAtTime(1200, t);
      zBp.Q.setValueAtTime(2.6, t);
      const zGain = this.ctx.createGain();
      zGain.gain.setValueAtTime(0.45 * gainScale, t);
      zGain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.3 : 0.2));
      zap.connect(zBp).connect(zGain).connect(this.dest);
      zap.start(t);
      zap.stop(t + 0.32);

      const sizzle = this.createNoiseSource(this.whiteNoise);
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2600, t);
      const szGain = this.ctx.createGain();
      szGain.gain.setValueAtTime(0.32 * gainScale, t);
      szGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      sizzle.connect(hp).connect(szGain).connect(this.dest);
      sizzle.start(t);
      sizzle.stop(t + 0.24);
    }
  }

  public playBlock(): void {
    const t = this.ctx.currentTime;
    const thud = this.ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(this.jitter(290, 0.06), t);
    thud.frequency.exponentialRampToValueAtTime(92, t + 0.12);

    const clang = this.ctx.createOscillator();
    clang.type = 'square';
    clang.frequency.setValueAtTime(this.jitter(760, 0.05), t);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, t);
    bp.Q.setValueAtTime(5.0, t);

    const g1 = this.ctx.createGain();
    g1.gain.setValueAtTime(0.48, t);
    g1.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.24, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

    thud.connect(g1).connect(this.dest);
    clang.connect(bp).connect(g2).connect(this.dest);
    thud.start(t);
    clang.start(t);
    thud.stop(t + 0.16);
    clang.stop(t + 0.14);
  }

  public playParry(): void {
    const t = this.ctx.currentTime;
    // Iconic fighting-game metallic steel-chime chord
    const partials = [1046.5, 1568.0, 2217.5];
    for (let i = 0; i < partials.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(partials[i], t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.32 / (i + 1), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45 - i * 0.06);
      osc.connect(g).connect(this.dest);
      osc.start(t);
      osc.stop(t + 0.5);
    }

    // Crisp transient shockwave snap
    const snap = this.ctx.createOscillator();
    snap.type = 'sine';
    snap.frequency.setValueAtTime(220, t);
    snap.frequency.exponentialRampToValueAtTime(48, t + 0.14);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.55, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    snap.connect(sg).connect(this.dest);
    snap.start(t);
    snap.stop(t + 0.18);
  }

  public playFootstep(): void {
    const t = this.ctx.currentTime;
    // 50,000-ton seismic kaiju stomp
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(this.jitter(68, 0.08), t);
    sub.frequency.exponentialRampToValueAtTime(24, t + 0.22);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.42, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    sub.connect(subGain).connect(this.dest);
    sub.start(t);
    sub.stop(t + 0.28);

    const crunch = this.createNoiseSource(this.brownNoise);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(this.jitter(280, 0.12), t);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.34, t);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    crunch.connect(lp).connect(cGain).connect(this.dest);
    crunch.start(t);
    crunch.stop(t + 0.22);
  }

  public playSwing(): void {
    const t = this.ctx.currentTime;
    const noise = this.createNoiseSource(this.pinkNoise);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(this.jitter(520, 0.1), t);
    bp.frequency.exponentialRampToValueAtTime(140, t + 0.19);
    bp.Q.setValueAtTime(1.8, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.38, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.21);

    noise.connect(bp).connect(g).connect(this.dest);
    noise.start(t);
    noise.stop(t + 0.24);
  }

  public playGrab(): void {
    const t = this.ctx.currentTime;
    const clench = this.ctx.createOscillator();
    clench.type = 'triangle';
    clench.frequency.setValueAtTime(195, t);
    clench.frequency.exponentialRampToValueAtTime(84, t + 0.15);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    clench.connect(g).connect(this.dest);
    clench.start(t);
    clench.stop(t + 0.2);

    const snap = this.createNoiseSource(this.pinkNoise);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(880, t);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.35, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    snap.connect(bp).connect(sg).connect(this.dest);
    snap.start(t);
    snap.stop(t + 0.13);
  }

  public playThrow(): void {
    const t = this.ctx.currentTime;
    const whoosh = this.createNoiseSource(this.pinkNoise);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(220, t);
    bp.frequency.exponentialRampToValueAtTime(760, t + 0.14);
    bp.frequency.exponentialRampToValueAtTime(180, t + 0.34);
    bp.Q.setValueAtTime(1.5, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.52, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

    whoosh.connect(bp).connect(g).connect(this.dest);
    whoosh.start(t);
    whoosh.stop(t + 0.4);
  }

  public playBuildingCollapse(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.8, t);
    out.connect(this.dest);

    // 1. Structural concrete crack transient
    const crack = this.createNoiseSource(this.whiteNoise);
    const crackBp = this.ctx.createBiquadFilter();
    crackBp.type = 'bandpass';
    crackBp.frequency.setValueAtTime(1450, t);
    crackBp.Q.setValueAtTime(1.4, t);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.55, t);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    crack.connect(crackBp).connect(cGain).connect(out);
    crack.start(t);
    crack.stop(t + 0.16);

    // 2. Cascading rubble avalanche
    const rubble = this.createNoiseSource(this.brownNoise);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(640, t + 0.04);
    lp.frequency.exponentialRampToValueAtTime(140, t + 1.35);
    const rGain = this.ctx.createGain();
    rGain.gain.setValueAtTime(0.001, t);
    rGain.gain.linearRampToValueAtTime(0.85, t + 0.1);
    rGain.gain.setValueAtTime(0.65, t + 0.55);
    rGain.gain.exponentialRampToValueAtTime(0.001, t + 1.45);
    rubble.connect(lp).connect(rGain).connect(out);
    rubble.start(t);
    rubble.stop(t + 1.5);

    // 3. Seismic collapse sub-boom
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(58, t);
    sub.frequency.exponentialRampToValueAtTime(20, t + 0.9);
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.68, t);
    sGain.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
    sub.connect(sGain).connect(out);
    sub.start(t);
    sub.stop(t + 1.05);
  }

  public playExplosion(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.82, t);
    out.connect(this.dest);

    // Pyrotechnic crack
    const det = this.createNoiseSource(this.whiteNoise);
    const detLp = this.ctx.createBiquadFilter();
    detLp.type = 'lowpass';
    detLp.frequency.setValueAtTime(3400, t);
    detLp.frequency.exponentialRampToValueAtTime(220, t + 0.72);
    const shaper = this.createShaper(this.softClipCurve);
    const dGain = this.ctx.createGain();
    dGain.gain.setValueAtTime(0.82, t);
    dGain.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
    det.connect(detLp).connect(shaper).connect(dGain).connect(out);
    det.start(t);
    det.stop(t + 0.9);

    // Deep chest-thumping fireball boom
    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(this.jitter(92, 0.08), t);
    boom.frequency.exponentialRampToValueAtTime(22, t + 0.55);
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.75, t);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    boom.connect(bGain).connect(out);
    boom.start(t);
    boom.stop(t + 0.7);
  }

  public playBeamStart(isMech = false): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.68, t);
    out.connect(this.dest);

    if (isMech) {
      // High-tech capacitor charge-lock + Pedanium / Cyber laser discharge
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(1680, t + 0.28);
      osc.frequency.exponentialRampToValueAtTime(720, t + 0.82);

      const mod = this.ctx.createOscillator();
      mod.type = 'square';
      mod.frequency.setValueAtTime(24, t);
      const mg = this.ctx.createGain();
      mg.gain.setValueAtTime(120, t);
      mod.connect(mg).connect(osc.frequency);

      const fold = this.createShaper(this.metallicFoldCurve);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1200, t);
      bp.Q.setValueAtTime(3.2, t);

      const amp = this.ctx.createGain();
      amp.gain.setValueAtTime(0.001, t);
      amp.gain.linearRampToValueAtTime(0.55, t + 0.08);
      amp.gain.exponentialRampToValueAtTime(0.001, t + 0.9);

      osc.connect(fold).connect(bp).connect(amp).connect(out);
      osc.start(t);
      mod.start(t);
      osc.stop(t + 0.95);
      mod.stop(t + 0.95);
    } else {
      // Organic nuclear dorsal charge sweep + roaring plasma ignition
      const charge = this.ctx.createOscillator();
      charge.type = 'sawtooth';
      charge.frequency.setValueAtTime(165, t);
      charge.frequency.exponentialRampToValueAtTime(1120, t + 0.32);
      charge.frequency.exponentialRampToValueAtTime(460, t + 0.95);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(600, t);
      bp.frequency.exponentialRampToValueAtTime(1900, t + 0.34);
      bp.frequency.exponentialRampToValueAtTime(840, t + 0.95);
      bp.Q.setValueAtTime(2.6, t);

      const amp = this.ctx.createGain();
      amp.gain.setValueAtTime(0.001, t);
      amp.gain.linearRampToValueAtTime(0.56, t + 0.14);
      amp.gain.exponentialRampToValueAtTime(0.001, t + 1.0);

      charge.connect(bp).connect(amp).connect(out);
      charge.start(t);
      charge.stop(t + 1.05);
    }

    // Roaring jet ignition plasma blast
    const jet = this.createNoiseSource(this.pinkNoise);
    const jetBp = this.ctx.createBiquadFilter();
    jetBp.type = 'bandpass';
    jetBp.frequency.setValueAtTime(1400, t + 0.18);
    jetBp.frequency.exponentialRampToValueAtTime(520, t + 0.95);
    jetBp.Q.setValueAtTime(1.2, t + 0.18);
    const jGain = this.ctx.createGain();
    jGain.gain.setValueAtTime(0.001, t + 0.14);
    jGain.gain.linearRampToValueAtTime(0.65, t + 0.24);
    jGain.gain.exponentialRampToValueAtTime(0.001, t + 1.02);
    jet.connect(jetBp).connect(jGain).connect(out);
    jet.start(t + 0.14);
    jet.stop(t + 1.06);
  }

  public playBeamClashWin(): void {
    this.playExplosion();
    const t = this.ctx.currentTime;

    // Dramatic heroic chord swell + shockwave boom
    const chord = [146.83, 220.0, 293.66, 440.0]; // D power chord
    for (const freq of chord) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(480, t);
      lp.frequency.exponentialRampToValueAtTime(2400, t + 0.22);
      lp.frequency.exponentialRampToValueAtTime(620, t + 1.1);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
      osc.connect(lp).connect(g).connect(this.dest);
      osc.start(t);
      osc.stop(t + 1.25);
    }
  }

  public playRageActivate(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.74, t);
    out.connect(this.dest);

    // Rising power-up siren surge
    const surge = this.ctx.createOscillator();
    surge.type = 'sawtooth';
    surge.frequency.setValueAtTime(95, t);
    surge.frequency.exponentialRampToValueAtTime(760, t + 0.52);

    const shaper = this.createShaper(this.softClipCurve);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(400, t);
    lp.frequency.exponentialRampToValueAtTime(2800, t + 0.5);

    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.001, t);
    sGain.gain.linearRampToValueAtTime(0.5, t + 0.1);
    sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
    surge.connect(shaper).connect(lp).connect(sGain).connect(out);
    surge.start(t);
    surge.stop(t + 0.9);

    // Fiery eruption & tokusatsu gong impact
    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(110, t + 0.14);
    boom.frequency.exponentialRampToValueAtTime(26, t + 0.88);
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.72, t + 0.14);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    boom.connect(bGain).connect(out);
    boom.start(t + 0.14);
    boom.stop(t + 1.0);

    const fire = this.createNoiseSource(this.pinkNoise);
    const fBp = this.ctx.createBiquadFilter();
    fBp.type = 'bandpass';
    fBp.frequency.setValueAtTime(720, t + 0.1);
    const fGain = this.ctx.createGain();
    fGain.gain.setValueAtTime(0.001, t + 0.1);
    fGain.gain.linearRampToValueAtTime(0.58, t + 0.22);
    fGain.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    fire.connect(fBp).connect(fGain).connect(out);
    fire.start(t + 0.1);
    fire.stop(t + 1.0);
  }

  /** Aureus-07 (King Joe) 4-Module Electromagnetic Separation Sequence! */
  public playKjSplit(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.68, t);
    out.connect(this.dest);

    // 4 staggered spacecraft detachment magnetic warbles
    const podFreqs = [520, 680, 860, 1080];
    for (let i = 0; i < podFreqs.length; i++) {
      const st = t + i * 0.075;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(podFreqs[i], st);
      osc.frequency.exponentialRampToValueAtTime(podFreqs[i] * 1.48, st + 0.24);

      const warble = this.ctx.createOscillator();
      warble.frequency.setValueAtTime(26 + i * 4, st);
      const wd = this.ctx.createGain();
      wd.gain.setValueAtTime(85, st);
      warble.connect(wd).connect(osc.frequency);

      const fold = this.createShaper(this.metallicFoldCurve);
      const amp = this.ctx.createGain();
      amp.gain.setValueAtTime(0.001, st);
      amp.gain.linearRampToValueAtTime(0.38, st + 0.03);
      amp.gain.exponentialRampToValueAtTime(0.001, st + 0.36);

      osc.connect(fold).connect(amp).connect(out);
      osc.start(st);
      warble.start(st);
      osc.stop(st + 0.4);
      warble.stop(st + 0.4);
    }

    // Anti-gravity hover thruster burst
    const thrust = this.createNoiseSource(this.pinkNoise);
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(480, t);
    hp.frequency.exponentialRampToValueAtTime(1600, t + 0.45);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.001, t);
    tg.gain.linearRampToValueAtTime(0.42, t + 0.12);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
    thrust.connect(hp).connect(tg).connect(out);
    thrust.start(t);
    thrust.stop(t + 0.76);
  }

  public playPickup(): void {
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 -> E5 -> G5 -> C6
    for (let i = 0; i < notes.length; i++) {
      const st = t + i * 0.055;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], st);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.28, st + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
      osc.connect(g).connect(this.dest);
      osc.start(st);
      osc.stop(st + 0.25);
    }
  }

  public playUiClick(): void {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1240, t);
    osc.frequency.exponentialRampToValueAtTime(680, t + 0.04);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.26, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    osc.connect(g).connect(this.dest);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  public playUiConfirm(): void {
    const t = this.ctx.currentTime;
    const notes = [587.33, 880.0]; // D5 -> A5 heroic arcade chime
    for (let i = 0; i < notes.length; i++) {
      const st = t + i * 0.065;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], st);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.32, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.2);
      osc.connect(g).connect(this.dest);
      osc.start(st);
      osc.stop(st + 0.22);
    }
  }

  public playKo(): void {
    const t = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.86, t);
    out.connect(this.dest);

    // Slow-motion dramatic pitch-drop detonation
    const drop = this.ctx.createOscillator();
    drop.type = 'sine';
    drop.frequency.setValueAtTime(190, t);
    drop.frequency.exponentialRampToValueAtTime(22, t + 1.15);
    const dGain = this.ctx.createGain();
    dGain.gain.setValueAtTime(0.85, t);
    dGain.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
    drop.connect(dGain).connect(out);
    drop.start(t);
    drop.stop(t + 1.35);

    // Seismic reverberant crash
    const crash = this.createNoiseSource(this.brownNoise);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1200, t);
    lp.frequency.exponentialRampToValueAtTime(120, t + 1.25);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.75, t);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
    crash.connect(lp).connect(cGain).connect(out);
    crash.start(t);
    crash.stop(t + 1.35);

    // Metallic tokusatsu gong ring
    const gongNotes = [293.66, 440.0, 622.25, 880.0];
    for (let i = 0; i < gongNotes.length; i++) {
      const gOsc = this.ctx.createOscillator();
      gOsc.type = i % 2 === 0 ? 'triangle' : 'sine';
      gOsc.frequency.setValueAtTime(gongNotes[i], t);
      const gg = this.ctx.createGain();
      gg.gain.setValueAtTime(0.24 / (i + 1), t);
      gg.gain.exponentialRampToValueAtTime(0.001, t + 1.45);
      gOsc.connect(gg).connect(out);
      gOsc.start(t);
      gOsc.stop(t + 1.5);
    }
  }

  public playMaserFire(): void {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(this.jitter(1480, 0.08), t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.16);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, t);
    bp.Q.setValueAtTime(4.0, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(bp).connect(g).connect(this.dest);
    osc.start(t);
    osc.stop(t + 0.2);
  }
}
