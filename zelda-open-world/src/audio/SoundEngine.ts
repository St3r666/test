export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private pianoTimer = 3.5;
  private enabled = false;

  // Sparse BotW-inspired D Lydian / F# minor pentatonic atmospheric piano frequencies
  private readonly pianoScale = [
    293.66, // D4
    329.63, // E4
    369.99, // F#4
    440.00, // A4
    493.88, // B4
    554.37, // C#5
    587.33, // D5
    659.25, // E5
    739.99, // F#5
    880.00, // A5
  ];

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.enabled = true;
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.36;
      this.masterGain.connect(this.ctx.destination);

      // Gentle ambient meadow wind loop (filtered pink-ish noise)
      const bufSize = this.ctx.sampleRate * 3;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2) * 0.45;
      }
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 340;
      this.windFilter.Q.value = 0.8;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.08;

      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();

      this.enabled = true;
    } catch {
      this.enabled = false;
    }
  }

  public update(dt: number, altitude: number, speed: number, gliding: boolean): void {
    if (!this.enabled || !this.ctx || !this.windGain || !this.windFilter) return;

    const targetWind = Math.min(0.42, 0.06 + Math.max(0, altitude - 10) * 0.004 + (gliding ? 0.22 : speed * 0.008));
    this.windGain.gain.setTargetAtTime(targetWind, this.ctx.currentTime, 0.25);
    this.windFilter.frequency.setTargetAtTime(gliding ? 680 : 320 + speed * 14, this.ctx.currentTime, 0.25);

    // Sparse, poetic solo piano phrases drifting organically across Hyrule
    this.pianoTimer -= dt;
    if (this.pianoTimer <= 0) {
      this.playBotWPianoPhrase();
      this.pianoTimer = 5.5 + Math.random() * 7.5;
    }
  }

  private playPianoNote(freq: number, delay: number, vol = 0.16, duration = 2.6): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime + delay;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2.0, now);

    const g1 = this.ctx.createGain();
    const g2 = this.ctx.createGain();
    g1.gain.setValueAtTime(0.0001, now);
    g1.gain.linearRampToValueAtTime(vol, now + 0.018);
    g1.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    g2.gain.setValueAtTime(0.0001, now);
    g2.gain.linearRampToValueAtTime(vol * 0.28, now + 0.015);
    g2.gain.exponentialRampToValueAtTime(0.0005, now + duration * 0.55);

    osc1.connect(g1).connect(this.masterGain);
    osc2.connect(g2).connect(this.masterGain);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.05);
    osc2.stop(now + duration + 0.05);
  }

  private playBotWPianoPhrase(): void {
    const count = 2 + Math.floor(Math.random() * 3);
    let idx = Math.floor(Math.random() * (this.pianoScale.length - 3)) + 1;
    for (let i = 0; i < count; i++) {
      const f = this.pianoScale[Math.max(0, Math.min(this.pianoScale.length - 1, idx))];
      this.playPianoNote(f, i * (0.42 + Math.random() * 0.26), 0.12 - i * 0.015, 2.8);
      idx += Math.random() > 0.45 ? 1 : -2;
    }
  }

  public playFootstep(surface: 'grass' | 'stone' | 'water'): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = surface === 'stone' ? 'triangle' : 'sine';
    const base = surface === 'stone' ? 190 : surface === 'water' ? 320 : 120;
    osc.frequency.setValueAtTime(base + Math.random() * 40, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.07);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playSwordSlash(comboIdx: number): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    const startF = 360 + comboIdx * 95;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.16);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900 + comboIdx * 200, now);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(filter).connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playBowShoot(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(560, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playHit(heavy = false): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(heavy ? 180 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);
    g.gain.setValueAtTime(heavy ? 0.28 : 0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playExplosion(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.55);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  public playGale(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    [330, 440, 587, 880].forEach((f, i) => this.playPianoNote(f, i * 0.06, 0.18, 0.9));
  }

  public playShrineActivate(): void {
    if (!this.enabled) return;
    // Iconic luminous Sheikah awakening harmonic arpeggio
    const notes = [293.66, 369.99, 440.0, 554.37, 587.33, 739.99, 880.0, 1174.66];
    notes.forEach((f, i) => this.playPianoNote(f, i * 0.11, 0.22, 2.2));
  }

  public playDiscoveryFanfare(): void {
    if (!this.enabled) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.playPianoNote(f, i * 0.095, 0.22, 1.5));
  }

  public playKorokChime(): void {
    if (!this.enabled) return;
    const notes = [784, 988, 1175, 1568];
    notes.forEach((f, i) => this.playPianoNote(f, i * 0.075, 0.18, 0.9));
  }

  public playCookingJingle(): void {
    if (!this.enabled) return;
    const notes = [440, 494, 587, 659, 587, 880];
    notes.forEach((f, i) => this.playPianoNote(f, i * 0.11, 0.20, 1.1));
  }
}
