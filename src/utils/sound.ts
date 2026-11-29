class SoundEffects {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.8;

  // Background Music (BGM) state
  private bgmEnabled = true;
  private bgmVolume = 0.35;
  private bgmDucked = false;
  private bgmGain: GainNode | null = null;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmRunning = false;

  public configure(
    enabled: boolean,
    volumePercent: number,
    bgmEnabled?: boolean,
    bgmVolumePercent?: number,
  ) {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volumePercent / 100));
    if (typeof bgmEnabled === 'boolean') {
      this.bgmEnabled = bgmEnabled;
    }
    if (typeof bgmVolumePercent === 'number') {
      this.bgmVolume = Math.max(0, Math.min(1, bgmVolumePercent / 100));
    }

    this.syncBgmGain();

    if (!this.bgmEnabled || this.bgmVolume <= 0) {
      this.stopBgm();
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getSfxContext(): AudioContext | null {
    if (!this.enabled || this.volume <= 0) return null;
    return this.ensureContext();
  }

  private syncBgmGain() {
    if (!this.ctx || !this.bgmGain) return;
    const target =
      this.bgmEnabled && this.bgmVolume > 0
        ? this.bgmVolume * (this.bgmDucked ? 0.16 : 0.45)
        : 0;
    try {
      this.bgmGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
    } catch {
      this.bgmGain.gain.value = target;
    }
  }

  public duckBgm(ducked: boolean) {
    this.bgmDucked = ducked;
    this.syncBgmGain();
  }

  public unlockAndStartBgmIfEnabled() {
    if (this.bgmEnabled && this.bgmVolume > 0 && !this.bgmRunning) {
      this.startBgm();
    }
  }

  public startBgm() {
    if (!this.bgmEnabled || this.bgmVolume <= 0) return;
    if (this.bgmRunning) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.bgmGain) {
      this.bgmGain = ctx.createGain();
      this.bgmGain.connect(ctx.destination);
    }
    this.syncBgmGain();
    this.bgmRunning = true;

    // Lively 128 BPM 16-step upbeat classroom game-show loop (C major / A minor feel)
    const melodyHz = [
      523.25, 0, 659.25, 783.99,
      659.25, 783.99, 880.0, 0,
      783.99, 659.25, 587.33, 659.25,
      523.25, 0, 659.25, 523.25,
      587.33, 0, 698.46, 880.0,
      783.99, 698.46, 659.25, 0,
      587.33, 659.25, 783.99, 880.0,
      1046.5, 0, 783.99, 659.25,
    ];

    const bassHz = [
      130.81, 0, 196.0, 0,
      130.81, 0, 196.0, 0,
      146.83, 0, 220.0, 0,
      196.0, 0, 146.83, 0,
      174.61, 0, 220.0, 0,
      164.81, 0, 196.0, 0,
      146.83, 0, 196.0, 0,
      130.81, 0, 196.0, 0,
    ];

    const stepMs = 185; // ~162 eighth notes / upbeat pulse

    const tickStep = () => {
      if (!this.bgmRunning || !this.ctx || !this.bgmGain) return;
      if (!this.bgmEnabled || this.bgmVolume <= 0) {
        this.stopBgm();
        return;
      }

      if (this.ctx.state === 'suspended') {
        this.bgmTimer = window.setTimeout(tickStep, stepMs);
        return;
      }

      const now = this.ctx.currentTime;
      const idx = this.bgmStep % melodyHz.length;
      const mFreq = melodyHz[idx];
      const bFreq = bassHz[idx];

      // Bright marimba/pluck lead
      if (mFreq > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(mFreq, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.22, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        osc.connect(g);
        g.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + 0.18);
      }

      // Warm bouncy bassline
      if (bFreq > 0) {
        const bassOsc = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        bassOsc.type = 'sine';
        bassOsc.frequency.setValueAtTime(bFreq, now);
        bg.gain.setValueAtTime(0.001, now);
        bg.gain.linearRampToValueAtTime(0.28, now + 0.02);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        bassOsc.connect(bg);
        bg.connect(this.bgmGain);
        bassOsc.start(now);
        bassOsc.stop(now + 0.23);
      }

      // Subtle crisp shaker / hi-hat pulse on off-beats
      if (idx % 2 === 1) {
        const hatOsc = this.ctx.createOscillator();
        const hg = this.ctx.createGain();
        hatOsc.type = 'square';
        hatOsc.frequency.setValueAtTime(4200, now);
        hg.gain.setValueAtTime(0.025, now);
        hg.gain.exponentialRampToValueAtTime(0.0005, now + 0.03);
        hatOsc.connect(hg);
        hg.connect(this.bgmGain);
        hatOsc.start(now);
        hatOsc.stop(now + 0.035);
      }

      this.bgmStep++;
      this.bgmTimer = window.setTimeout(tickStep, stepMs);
    };

    tickStep();
  }

  public stopBgm() {
    this.bgmRunning = false;
    if (this.bgmTimer !== null) {
      window.clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  public playTick(pitchFactor = 1) {
    const ctx = this.getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(560 * pitchFactor, now);
    osc.frequency.exponentialRampToValueAtTime(190 * pitchFactor, now + 0.035);

    gain.gain.setValueAtTime(0.2 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playWheelStop() {
    const ctx = this.getSfxContext();
    if (!ctx) return;

    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const now = ctx.currentTime + i * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24 * this.volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.37);
    });
  }

  public playCorrect() {
    const ctx = this.getSfxContext();
    if (!ctx) return;

    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    chord.forEach((freq, i) => {
      const now = ctx.currentTime + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.26 * this.volume, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.5);
    });
  }

  public playEncourage() {
    const ctx = this.getSfxContext();
    if (!ctx) return;

    const notes = [392.0, 349.23];
    notes.forEach((freq, i) => {
      const now = ctx.currentTime + i * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18 * this.volume, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    });
  }

  public playTimerWarning() {
    const ctx = this.getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    gain.gain.setValueAtTime(0.14 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }
}

export const soundFx = new SoundEffects();
