/**
 * Procedural Web Audio API sound engine (zero external audio files).
 * Safely unlocks on first user gesture and exposes a clean mute toggle.
 */
export type MusicMood = 'off' | 'lobby' | 'battle' | 'intense';

const STORAGE_MUSIC_VOL = 'ka_music_vol';
const STORAGE_SFX_VOL = 'ka_sfx_vol';

function readStoredVolume(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
  } catch {
    return fallback;
  }
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineHarmonicOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private musicVolume = readStoredVolume(STORAGE_MUSIC_VOL, 0.7);
  private sfxVolume = readStoredVolume(STORAGE_SFX_VOL, 0.85);
  private unlocked = false;
  private lastDriftSound = 0;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmPlaying = false;
  private bgmMood: MusicMood = 'off';
  private bgmGain: GainNode | null = null;
  private lobbyGain: GainNode | null = null;
  private battleGain: GainNode | null = null;
  private intenseGain: GainNode | null = null;
  private rainSrc: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;

  private get sfxOut(): AudioNode {
    return this.sfxGain ?? this.masterGain!;
  }

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      // Separate Music & SFX buses routed into masterGain for independent volume sliders
      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.musicVolume * 0.28;
      this.bgmGain.connect(this.masterGain);

      this.lobbyGain = this.ctx.createGain();
      this.lobbyGain.gain.value = 0;
      this.lobbyGain.connect(this.bgmGain);

      this.battleGain = this.ctx.createGain();
      this.battleGain.gain.value = 0;
      this.battleGain.connect(this.bgmGain);

      this.intenseGain = this.ctx.createGain();
      this.intenseGain.gain.value = 0;
      this.intenseGain.connect(this.bgmGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);

      // Reusable 0.5s white noise buffer for explosions, drift screech, rain, MG & whoosh
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.5);
      this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Filtered looping white-noise bed for soft ambient rain (gain starts at 0)
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 950;
      rainFilter.Q.value = 0.65;
      this.rainSrc = this.ctx.createBufferSource();
      this.rainSrc.buffer = this.noiseBuffer;
      this.rainSrc.loop = true;
      this.rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.sfxOut);
      this.rainSrc.start();

      // Multi-layer kart engine synth: primary firing sawtooth + detuned triangle harmonic + low exhaust sub rumble
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 220;
      this.engineFilter.Q.value = 2.4;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 54;

      this.engineHarmonicOsc = this.ctx.createOscillator();
      this.engineHarmonicOsc.type = 'triangle';
      this.engineHarmonicOsc.frequency.value = 109;
      const harmGain = this.ctx.createGain();
      harmGain.gain.value = 0.45;

      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'sine';
      this.engineSubOsc.frequency.value = 27;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.65;

      this.engineOsc.connect(this.engineFilter);
      this.engineHarmonicOsc.connect(harmGain);
      harmGain.connect(this.engineFilter);
      this.engineSubOsc.connect(subGain);
      subGain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.sfxOut);
      this.engineOsc.start();
      this.engineHarmonicOsc.start();
      this.engineSubOsc.start();

      this.unlocked = true;
    } catch {
      // Ignore environments where AudioContext is restricted
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public getMusicVolume(): number {
    return this.musicVolume;
  }

  public setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    try {
      window.localStorage.setItem(STORAGE_MUSIC_VOL, String(this.musicVolume));
    } catch {
      // Ignore storage errors
    }
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(this.musicVolume * 0.28, this.ctx.currentTime, 0.04);
    }
  }

  public getSfxVolume(): number {
    return this.sfxVolume;
  }

  public setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    try {
      window.localStorage.setItem(STORAGE_SFX_VOL, String(this.sfxVolume));
    } catch {
      // Ignore storage errors
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.04);
    }
  }

  /**
   * 3-mood procedural music engine (zero external files) with smooth crossfades:
   * - 'lobby': calm ambient chords (zero drums)
   * - 'battle': energetic racing groove
   * - 'intense': driving last-30s / low-health intensity layer
   */
  public setMusicMood(mood: MusicMood): void {
    if (this.bgmMood === mood && this.bgmPlaying === (mood !== 'off')) return;
    this.bgmMood = mood;
    if (this.ctx && this.lobbyGain && this.battleGain && this.intenseGain) {
      const now = this.ctx.currentTime;
      const tau = mood === 'off' ? 0.35 : 0.55;
      this.lobbyGain.gain.setTargetAtTime(mood === 'lobby' ? 1.0 : 0, now, tau);
      this.battleGain.gain.setTargetAtTime(mood === 'battle' ? 1.0 : 0, now, tau);
      this.intenseGain.gain.setTargetAtTime(mood === 'intense' ? 1.0 : 0, now, tau);
    }
    if (mood === 'off') {
      this.bgmPlaying = false;
      if (this.bgmTimer !== null) {
        window.clearTimeout(this.bgmTimer);
        this.bgmTimer = null;
      }
    } else if (!this.bgmPlaying) {
      this.bgmPlaying = true;
      this.scheduleBgmTick();
    }
  }

  public startMusic(): void {
    this.setMusicMood('battle');
  }

  public stopMusic(): void {
    this.setMusicMood('off');
  }

  public setMusicOverdrive(enabled: boolean): void {
    if (!this.bgmPlaying || this.bgmMood === 'lobby') return;
    this.setMusicMood(enabled ? 'intense' : 'battle');
  }

  public setRainAmbience(level: number): void {
    if (!this.ctx || !this.rainGain) return;
    const clamped = Math.max(0, Math.min(1, level));
    const target = this.muted ? 0 : clamped * 0.14;
    this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  public playThunder(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + 0.45);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxOut);
    src.start(now);
    src.stop(now + 0.5);
  }

  private scheduleBgmTick(): void {
    if (!this.bgmPlaying) return;
    if (this.bgmTimer !== null) window.clearTimeout(this.bgmTimer);

    const stepMs = this.bgmMood === 'intense' ? 124 : this.bgmMood === 'lobby' ? 240 : 148;
    this.playBgmStep(this.bgmStep++);
    this.bgmTimer = window.setTimeout(() => this.scheduleBgmTick(), stepMs);
  }

  private playBgmStep(step: number): void {
    if (!this.ctx || !this.lobbyGain || !this.battleGain || !this.intenseGain || this.muted || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const idx = step % 16;

    // 1. Calm Lobby Pad (soft gentle chords, no drums — plays whenever lobbyGain > 0.01)
    if (this.lobbyGain.gain.value > 0.01 || this.bgmMood === 'lobby') {
      if (idx % 4 === 0) {
        const padNotes = [261.63, 329.63, 293.66, 220.0];
        const root = padNotes[Math.floor(idx / 4) % padNotes.length];
        for (const mult of [1, 1.5]) {
          const pad = this.ctx.createOscillator();
          pad.type = 'sine';
          pad.frequency.setValueAtTime(root * mult, now);
          const pg = this.ctx.createGain();
          pg.gain.setValueAtTime(0.001, now);
          pg.gain.linearRampToValueAtTime(0.11, now + 0.18);
          pg.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
          pad.connect(pg);
          pg.connect(this.lobbyGain);
          pad.start(now);
          pad.stop(now + 0.95);
        }
      }
      const lobbyArp = [523.25, 0, 659.25, 0, 587.33, 0, 440.0, 0, 523.25, 0, 659.25, 0, 783.99, 0, 659.25, 0];
      const f = lobbyArp[idx];
      if (f > 0) {
        const chime = this.ctx.createOscillator();
        chime.type = 'triangle';
        chime.frequency.setValueAtTime(f, now);
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.055, now);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        chime.connect(cg);
        cg.connect(this.lobbyGain);
        chime.start(now);
        chime.stop(now + 0.38);
      }
    }

    // 2. Energetic Battle Loop
    if (this.battleGain.gain.value > 0.01 || this.bgmMood === 'battle') {
      this.triggerActionMusicStep(now, idx, this.battleGain, false);
    }

    // 3. High-Intensity Last-30s / Low-Health Loop (faster octave drive + crisp snare + bright lead)
    if (this.intenseGain.gain.value > 0.01 || this.bgmMood === 'intense') {
      this.triggerActionMusicStep(now, idx, this.intenseGain, true);
    }
  }

  private triggerActionMusicStep(now: number, idx: number, bus: GainNode, intense: boolean): void {
    if (!this.ctx) return;

    if (idx % 4 === 0) {
      const kick = this.ctx.createOscillator();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(intense ? 165 : 140, now);
      kick.frequency.exponentialRampToValueAtTime(42, now + 0.11);
      const kg = this.ctx.createGain();
      kg.gain.setValueAtTime(intense ? 0.52 : 0.42, now);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      kick.connect(kg);
      kg.connect(bus);
      kick.start(now);
      kick.stop(now + 0.13);
    }

    if (this.noiseBuffer && (intense || idx % 2 === 1)) {
      const hat = this.ctx.createBufferSource();
      hat.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = intense && idx % 4 === 2 ? 3200 : 6500;
      const hg = this.ctx.createGain();
      const vol = intense && idx % 4 === 2 ? 0.18 : idx % 4 === 2 ? 0.12 : 0.06;
      hg.gain.setValueAtTime(vol, now);
      hg.gain.exponentialRampToValueAtTime(0.001, now + (intense && idx % 4 === 2 ? 0.09 : 0.045));
      hat.connect(hp);
      hp.connect(hg);
      hg.connect(bus);
      hat.start(now);
      hat.stop(now + 0.1);
    }

    const bassNotes = [174.61, 0, 174.61, 0, 220, 0, 196, 0, 146.83, 0, 146.83, 0, 196, 0, 130.81, 0];
    const bassFreq = bassNotes[idx] * (intense ? 1.12 : 1);
    if (bassFreq > 0) {
      const bass = this.ctx.createOscillator();
      bass.type = intense ? 'sawtooth' : 'triangle';
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.value = intense ? 520 : 380;
      bass.frequency.setValueAtTime(bassFreq, now);
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(intense ? 0.24 : 0.28, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      bass.connect(bp);
      bp.connect(bg);
      bg.connect(bus);
      bass.start(now);
      bass.stop(now + 0.12);
    }

    const leadPattern = [523.25, 659.25, 783.99, 659.25, 698.46, 587.33, 523.25, 0, 587.33, 783.99, 880, 783.99, 698.46, 659.25, 587.33, 0];
    const leadFreq = leadPattern[idx] * (intense ? 1.12 : 1);
    if (leadFreq > 0) {
      const lead = this.ctx.createOscillator();
      lead.type = 'square';
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = intense ? 2950 : 1900;
      lead.frequency.setValueAtTime(leadFreq, now);
      const lg = this.ctx.createGain();
      lg.gain.setValueAtTime(intense ? 0.088 : 0.075, now);
      lg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      lead.connect(lp);
      lp.connect(lg);
      lg.connect(bus);
      lead.start(now);
      lead.stop(now + 0.12);
    }
  }

  public updateEngine(speedRatio: number, active: boolean, boosting = false): void {
    if (
      !this.ctx ||
      !this.engineOsc ||
      !this.engineHarmonicOsc ||
      !this.engineSubOsc ||
      !this.engineGain ||
      !this.engineFilter
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.45, speedRatio));
    // 3 simulated automatic gear-shift RPM sweeps across speedRatio so acceleration breathes naturally
    let rpmNorm: number;
    if (clamped < 0.36) {
      rpmNorm = clamped / 0.36;
    } else if (clamped < 0.72) {
      rpmNorm = 0.34 + ((clamped - 0.36) / 0.36) * 0.66;
    } else {
      rpmNorm = 0.42 + Math.min(1, (clamped - 0.72) / 0.62) * 0.58;
    }
    if (boosting) {
      rpmNorm = Math.min(1.22, rpmNorm + 0.22);
    }

    const baseFreq = 52 + rpmNorm * 96 + clamped * 24;
    const targetFilter = 190 + rpmNorm * 680 + (boosting ? 240 : 0);
    const targetGain =
      active && !this.muted
        ? 0.042 + Math.min(1, clamped) * 0.058 + (boosting ? 0.022 : 0)
        : 0;

    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.055);
    this.engineHarmonicOsc.frequency.setTargetAtTime(baseFreq * 1.99, now, 0.055);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(targetFilter, now, 0.06);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.075);
  }

  public playDriftScreech(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastDriftSound < 120) return;
    this.lastDriftSound = nowMs;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450 + Math.random() * 250, now);
    filter.Q.value = 5.5;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxOut);
    src.start(now);
    src.stop(now + 0.14);
  }

  public playBoostWhoosh(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(1800, now + 0.28);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxOut);
    src.start(now);
    src.stop(now + 0.38);

    // Subtle rising turbo whine
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.24);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.08, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(og);
    og.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playPickupChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      gain.connect(this.sfxOut);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  public playHealChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [587.33, 880.0, 1174.66];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.sfxOut);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playRocketLaunch(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.24);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.24, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(og);
    og.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.27);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 600;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.22, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(this.sfxOut);
    src.start(now);
    src.stop(now + 0.32);
  }

  public playMgShot(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(520 + Math.random() * 80, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.055);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playMineDrop(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.15);

    // Quick arming beep
    const beep = this.ctx.createOscillator();
    beep.type = 'square';
    beep.frequency.setValueAtTime(880, now + 0.14);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.08, now + 0.14);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    beep.connect(bg);
    bg.connect(this.sfxOut);
    beep.start(now + 0.14);
    beep.stop(now + 0.22);
  }

  public playExplosion(volumeScale = 1): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.1, Math.min(1, volumeScale));

    // Low boom
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.45 * vol, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(og);
    og.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.46);

    // Filtered noise roar
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.45);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.38 * vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(this.sfxOut);
    src.start(now);
    src.stop(now + 0.5);
  }

  public playHitMarker(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1350, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.045);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playKillFanfare(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = [587.33, 739.99, 880.0, 1174.66];
    chord.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.sfxOut);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playStreakFanfare(streak: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes =
      streak >= 4
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98]
        : streak === 3
          ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
          : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2600;
      const t = now + i * 0.07;
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxOut);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  public playShieldActivate(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.24);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(gain);
    gain.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.34);

    const harm = this.ctx.createOscillator();
    harm.type = 'triangle';
    harm.frequency.setValueAtTime(640, now + 0.04);
    harm.frequency.exponentialRampToValueAtTime(1320, now + 0.28);
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.1, now + 0.04);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    harm.connect(hg);
    hg.connect(this.sfxOut);
    harm.start(now + 0.04);
    harm.stop(now + 0.32);
  }

  public playShieldDeflect(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Metallic chime ping
    const freqs = [1480, 2217];
    freqs.forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 0.22);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(i === 0 ? 0.2 : 0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain);
      gain.connect(this.sfxOut);
      osc.start(now);
      osc.stop(now + 0.28);
    });
  }

  public playOverdriveAlert(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = [293.66, 440, 587.33, 880];
    chord.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(3200, now + 0.4);
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxOut);
      osc.start(t);
      osc.stop(t + 0.78);
    });
  }

  public playHomingLockBeep(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1420, now);
    osc.frequency.setValueAtTime(1780, now + 0.045);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playHomingLaunch(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.32);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.22, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(og);
    og.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.35);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.25);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(this.sfxOut);
    src.start(now);
    src.stop(now + 0.3);
  }

  public playEmpZap(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Deep electric bass drop
    const sub = this.ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(260, now);
    sub.frequency.exponentialRampToValueAtTime(44, now + 0.45);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.45);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.28, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(filter);
    filter.connect(sg);
    sg.connect(this.sfxOut);
    sub.start(now);
    sub.stop(now + 0.5);

    // High-voltage crackle sweep
    const zap = this.ctx.createOscillator();
    zap.type = 'square';
    zap.frequency.setValueAtTime(1900, now);
    zap.frequency.exponentialRampToValueAtTime(320, now + 0.28);
    const zg = this.ctx.createGain();
    zg.gain.setValueAtTime(0.12, now);
    zg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    zap.connect(zg);
    zg.connect(this.sfxOut);
    zap.start(now);
    zap.stop(now + 0.32);
  }

  public playDiscLaunch(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(1240, now + 0.14);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 3.2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playDiscBounce(volumeScale = 1): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.12, Math.min(1, volumeScale));
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1650 + Math.random() * 220, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.14);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playShotgunBlast(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Punchy low thump
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.38, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(og);
    og.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.22);

    // Wide crisp blast noise
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, now);
    filter.frequency.exponentialRampToValueAtTime(360, now + 0.22);
    filter.Q.value = 0.8;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.34, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(this.sfxOut);
    src.start(now);
    src.stop(now + 0.26);
  }

  public playMatchOverJingle(didWin: boolean): void {
    if (!this.ctx || !this.bgmGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = didWin
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
      : [440, 392, 349.23, 293.66];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.bgmGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.42, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  public playCollisionThud(strength = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.08, Math.min(0.32, strength * 0.25));
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playCountdownBeep(isGo = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = isGo ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 520, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isGo ? 0.24 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.26 : 0.12));
    osc.connect(gain);
    gain.connect(this.sfxOut);
    osc.start(now);
    osc.stop(now + (isGo ? 0.28 : 0.14));
  }

  public playFireRoar(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.32);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxOut);
    src.start(now);
    src.stop(now + 0.36);
  }

  public playWaterSplash(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(480, now + 0.25);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxOut);
    src.start(now);
    src.stop(now + 0.28);
  }

  public playIceShatter(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [1860, 2420, 3120].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + i * 0.025;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.45, t + 0.12);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(gain);
      gain.connect(this.sfxOut);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  public playThunderCrack(): void {
    this.playEmpZap();
  }

  /**
   * Metallic crunch + ringing clang for direct weapon/ram impacts.
   */
  public playMetalImpact(strength = 0.85): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.08, Math.min(0.32, strength * 0.24));

    const ping = this.ctx.createOscillator();
    ping.type = 'triangle';
    ping.frequency.setValueAtTime(980 + Math.random() * 240, now);
    ping.frequency.exponentialRampToValueAtTime(340, now + 0.14);
    const pg = this.ctx.createGain();
    pg.gain.setValueAtTime(vol * 0.72, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    ping.connect(pg);
    pg.connect(this.sfxOut);
    ping.start(now);
    ping.stop(now + 0.17);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.Q.value = 2.2;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxOut);
    src.start(now);
    src.stop(now + 0.11);
  }

  /**
   * Heavy splash wash + bubble drop sweep when a kart plunges into the pond.
   */
  public playWaterEntrySplash(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1950, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.36);
    filter.Q.value = 0.8;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxOut);
    src.start(now);
    src.stop(now + 0.42);

    const plunk = this.ctx.createOscillator();
    plunk.type = 'sine';
    plunk.frequency.setValueAtTime(280, now);
    plunk.frequency.exponentialRampToValueAtTime(110, now + 0.14);
    const pg = this.ctx.createGain();
    pg.gain.setValueAtTime(0.18, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    plunk.connect(pg);
    pg.connect(this.sfxOut);
    plunk.start(now);
    plunk.stop(now + 0.17);
  }

  public dispose(): void {
    this.stopMusic();
    try {
      this.engineOsc?.stop();
      this.engineHarmonicOsc?.stop();
      this.engineSubOsc?.stop();
      this.rainSrc?.stop();
      if (this.ctx) {
        void this.ctx.close();
      }
    } catch {
      // Ignore already closed
    }
    this.ctx = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.lobbyGain = null;
    this.battleGain = null;
    this.intenseGain = null;
    this.sfxGain = null;
    this.rainGain = null;
    this.rainSrc = null;
    this.engineOsc = null;
    this.engineHarmonicOsc = null;
    this.engineSubOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.unlocked = false;
  }
}
