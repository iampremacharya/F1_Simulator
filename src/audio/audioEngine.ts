import { clamp } from '../core/math.ts';
import type { UserSettings, VehicleTelemetry } from '../core/types.ts';

/**
 * Procedural Web Audio synthesizer using a persistent node graph (zero per-frame allocations).
 * Synthesizes:
 * - Multi-harmonic Formula engine note mapped to RPM & throttle load
 * - Throttle-shaped exhaust texture and ERS-linked electric motor whine
 * - Gear-shift ignition cut / transient pop
 * - Tire scrub / skid bandpass noise tied to slip intensity
 * - Wind / aero ambient rush tied to speed
 * - Collision impact thump tied to Rapier impact impulse
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private exhaustGain: GainNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;
  private electricOscillator: OscillatorNode | null = null;
  private electricGain: GainNode | null = null;
  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private initialized = false;
  private lastImpactHandledTime = -10;
  private shiftDipTimer = 0;

  private masterVol = 0.72;
  private engineVol = 0.85;
  private sfxVol = 0.75;
  private muted = false;

  applySettings(settings: UserSettings): void {
    this.masterVol = settings.masterVolume;
    this.engineVol = settings.engineVolume;
    this.sfxVol = settings.sfxVolume;
    this.muted = settings.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVol,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.initialized) {
      try {
        const ctx = new AudioCtx();
        this.ctx = ctx;

        const master = ctx.createGain();
        master.gain.value = this.muted ? 0 : this.masterVol;
        // Soft limiter to prevent clipping
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 18;
        compressor.ratio.value = 8;
        master.connect(compressor);
        compressor.connect(ctx.destination);
        this.masterGain = master;

        // Shared white noise buffer for tire skid, wind, and impacts
        const bufLen = ctx.sampleRate * 2;
        const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufLen; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buffer;

        // Engine persistent oscillators (fundamental + upper harmonic + sub growl)
        const engineFilter = ctx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 900;
        engineFilter.Q.value = 2.4;

        const engineGain = ctx.createGain();
        engineGain.gain.value = 0.0;

        const osc1 = ctx.createOscillator();
        osc1.type = 'sawtooth';
        const osc2 = ctx.createOscillator();
        osc2.type = 'triangle';
        const osc3 = ctx.createOscillator();
        osc3.type = 'sawtooth';

        const g1 = ctx.createGain();
        g1.gain.value = 0.42;
        const g2 = ctx.createGain();
        g2.gain.value = 0.34;
        const g3 = ctx.createGain();
        g3.gain.value = 0.18;

        osc1.connect(g1).connect(engineFilter);
        osc2.connect(g2).connect(engineFilter);
        osc3.connect(g3).connect(engineFilter);
        engineFilter.connect(engineGain).connect(master);

        osc1.start();
        osc2.start();
        osc3.start();

        this.oscPrimary = osc1;
        this.oscHarmonic = osc2;
        this.oscSub = osc3;
        this.engineFilter = engineFilter;
        this.engineGain = engineGain;

        // Low-level filtered noise adds broadband exhaust texture under throttle.
        const exhaustSource = ctx.createBufferSource();
        exhaustSource.buffer = buffer;
        exhaustSource.loop = true;
        const exhaustFilter = ctx.createBiquadFilter();
        exhaustFilter.type = 'bandpass';
        exhaustFilter.frequency.value = 780;
        exhaustFilter.Q.value = 0.8;
        const exhaustGain = ctx.createGain();
        exhaustGain.gain.value = 0;
        exhaustSource.connect(exhaustFilter).connect(exhaustGain).connect(master);
        exhaustSource.start();
        this.exhaustFilter = exhaustFilter;
        this.exhaustGain = exhaustGain;

        // ERS-linked inverter/motor tone. This is an audio cue, not a motor model.
        const electricOscillator = ctx.createOscillator();
        electricOscillator.type = 'sine';
        electricOscillator.frequency.value = 900;
        const electricGain = ctx.createGain();
        electricGain.gain.value = 0;
        electricOscillator.connect(electricGain).connect(master);
        electricOscillator.start();
        this.electricOscillator = electricOscillator;
        this.electricGain = electricGain;

        // Tire scrub persistent loop
        const tireSource = ctx.createBufferSource();
        tireSource.buffer = buffer;
        tireSource.loop = true;
        const tireFilter = ctx.createBiquadFilter();
        tireFilter.type = 'bandpass';
        tireFilter.frequency.value = 1250;
        tireFilter.Q.value = 3.2;
        const tireGain = ctx.createGain();
        tireGain.gain.value = 0;
        tireSource.connect(tireFilter).connect(tireGain).connect(master);
        tireSource.start();
        this.tireFilter = tireFilter;
        this.tireGain = tireGain;

        // Wind / ambient circuit loop
        const windSource = ctx.createBufferSource();
        windSource.buffer = buffer;
        windSource.loop = true;
        const windFilter = ctx.createBiquadFilter();
        windFilter.type = 'lowpass';
        windFilter.frequency.value = 420;
        const windGain = ctx.createGain();
        windGain.gain.value = 0;
        windSource.connect(windFilter).connect(windGain).connect(master);
        windSource.start();
        this.windFilter = windFilter;
        this.windGain = windGain;

        this.initialized = true;
      } catch {
        // Ignore audio initialization failures gracefully
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  triggerShift(): void {
    this.shiftDipTimer = 0.065;
    this.playShiftTransient();
  }

  update(tel: VehicleTelemetry, dt: number, active: boolean, simTimeSec: number): void {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    if (!active) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.06);
      this.exhaustGain?.gain.setTargetAtTime(0, now, 0.06);
      this.electricGain?.gain.setTargetAtTime(0, now, 0.06);
      this.tireGain?.gain.setTargetAtTime(0, now, 0.06);
      this.windGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    if (this.shiftDipTimer > 0) {
      this.shiftDipTimer = Math.max(0, this.shiftDipTimer - dt);
    }

    // Engine frequency: modern V6 hybrid turbo pitch (fundamental firing freq ~ RPM / 20)
    const rpmNorm = clamp(tel.rpm / tel.maxRpm, 0, 1.05);
    const baseFreq = Math.max(58, (tel.rpm / 60) * 3.0);
    this.oscPrimary?.frequency.setTargetAtTime(baseFreq, now, 0.015);
    this.oscHarmonic?.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.015);
    this.oscSub?.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.015);

    const load = clamp(0.32 + tel.throttle * 0.68, 0.3, 1.0);
    const shiftCut = this.shiftDipTimer > 0 ? 0.25 : 1.0;
    const targetEngineGain = (0.10 + rpmNorm * 0.16) * load * shiftCut * this.engineVol;
    this.engineGain?.gain.setTargetAtTime(targetEngineGain, now, 0.02);
    this.engineFilter?.frequency.setTargetAtTime(
      420 + rpmNorm * 2400 * load + (tel.throttle > 0.7 ? 500 : 0),
      now,
      0.025
    );
    this.exhaustFilter?.frequency.setTargetAtTime(520 + rpmNorm * 1280 + tel.throttle * 360, now, 0.03);
    this.exhaustGain?.gain.setTargetAtTime(
      (0.008 + rpmNorm * 0.027) * clamp(tel.throttle, 0, 1) * shiftCut * this.engineVol,
      now,
      0.035
    );

    const electricalLoad = clamp((tel.hybridDeployW + tel.hybridRecoveryW) / 350000, 0, 1);
    this.electricOscillator?.frequency.setTargetAtTime(760 + rpmNorm * 820 + electricalLoad * 1180, now, 0.04);
    this.electricGain?.gain.setTargetAtTime(electricalLoad * 0.028 * this.sfxVol, now, 0.045);

    // Tire scrub / gravel crunch
    let maxSkid = 0;
    for (const w of tel.wheels) {
      if (w.skidIntensity > maxSkid) maxSkid = w.skidIntensity;
    }
    const gravelNoise = tel.surface === 'gravel' ? clamp(tel.speedKmh / 110, 0, 0.55) : 0;
    const curbNoise = tel.surface === 'curb' ? clamp(tel.speedKmh / 150, 0, 0.35) : 0;
    const skidLevel = clamp(Math.max(maxSkid, gravelNoise, curbNoise), 0, 1);

    this.tireGain?.gain.setTargetAtTime(skidLevel * 0.16 * this.sfxVol, now, 0.03);
    this.tireFilter?.frequency.setTargetAtTime(
      tel.surface === 'gravel' ? 580 : tel.surface === 'curb' ? 320 : 1180 + skidLevel * 480,
      now,
      0.03
    );

    // Wind / aero rush
    const speedFrac = clamp(tel.speedKmh / 320, 0, 1);
    this.windGain?.gain.setTargetAtTime((0.008 + speedFrac * speedFrac * 0.09) * this.sfxVol, now, 0.05);
    this.windFilter?.frequency.setTargetAtTime(280 + speedFrac * 1550, now, 0.05);

    // Collision thump on new high-energy impact
    if (
      tel.lastImpactTime > this.lastImpactHandledTime &&
      simTimeSec - tel.lastImpactTime < 0.12 &&
      tel.lastImpactSpeed > 1.8
    ) {
      this.lastImpactHandledTime = tel.lastImpactTime;
      this.playImpact(clamp(tel.lastImpactSpeed / 35, 0.15, 1.0));
    }
  }

  private playImpact(intensity: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160 + intensity * 380, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + 0.22);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(intensity * 0.42 * this.sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.28);
  }

  private playShiftTransient(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1250, now);
    filter.frequency.exponentialRampToValueAtTime(360, now + 0.055);
    filter.Q.value = 0.9;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.12 * this.sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.07);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
