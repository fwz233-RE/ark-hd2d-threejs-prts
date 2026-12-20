// Lightweight procedural Web Audio SFX engine (zero external audio files).
export class SiegeAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastPlayed = new Map();
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx && (globalThis.AudioContext || globalThis.webkitAudioContext)) {
      const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
      this.ctx = new Ctx();
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  _canPlay(key, minGapMs = 60) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    const now = performance.now();
    if (now - (this.lastPlayed.get(key) || 0) < minGapMs) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  _tone(freq, endFreq, dur, type = 'triangle', gainVal = 0.08) {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  _noise(dur, cutoff = 900, gainVal = 0.1) {
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(this.ctx.destination);
    src.start(t);
  }

  play(event, data = {}) {
    switch (event) {
      case 'build':
      case 'repair':
        if (this._canPlay('build', 80)) { this._tone(210, 360, 0.09, 'triangle', 0.1); this._noise(0.06, 600, 0.07); }
        break;
      case 'upgrade_keep':
        if (this._canPlay('up', 120)) { this._tone(330, 660, 0.22, 'sine', 0.11); }
        break;
      case 'recruit':
        if (this._canPlay('rec', 90)) this._tone(420, 620, 0.12, 'triangle', 0.08);
        break;
      case 'wave_start':
        if (this._canPlay('horn', 300)) { this._tone(145, 195, 0.55, 'sawtooth', 0.09); }
        break;
      case 'tower_fire':
        if (data.kind === 'artillery') {
          if (this._canPlay('art', 160)) { this._tone(110, 38, 0.24, 'sine', 0.14); this._noise(0.22, 420, 0.14); }
        } else if (this._canPlay('arrow', 110)) {
          this._tone(680, 260, 0.06, 'triangle', 0.045);
        }
        break;
      case 'ally_attack':
        if (this._canPlay('atk', 130)) {
          if (data.arts) this._tone(520, 780, 0.09, 'sine', 0.045);
          else if (data.ranged) this._tone(740, 320, 0.05, 'triangle', 0.04);
          else this._noise(0.05, 1600, 0.045);
        }
        break;
      case 'fire_arrow':
      case 'pitch_ignited':
        if (this._canPlay('fire', 180)) { this._noise(0.45, 1100, 0.15); this._tone(190, 95, 0.35, 'sawtooth', 0.07); }
        break;
      case 'magic':
        if (this._canPlay('magic', 200)) {
          if (data.magicId === 'cure') this._tone(440, 880, 0.38, 'sine', 0.1);
          else if (data.magicId === 'ice') this._tone(980, 340, 0.45, 'triangle', 0.11);
          else { this._noise(0.6, 850, 0.18); this._tone(130, 42, 0.5, 'sawtooth', 0.12); }
        }
        break;
      case 'hero_skill':
        if (this._canPlay('hero', 200)) { this._tone(580, 140, 0.28, 'sawtooth', 0.12); this._noise(0.2, 2200, 0.12); }
        break;
      case 'tent_destroyed':
        if (this._canPlay('gold', 150)) { this._tone(523, 1046, 0.25, 'sine', 0.12); }
        break;
      case 'victory':
        if (this._canPlay('vic', 400)) { this._tone(440, 659, 0.25, 'triangle', 0.11); setTimeout(() => this._tone(659, 880, 0.35, 'triangle', 0.11), 160); }
        break;
      case 'defeat':
        if (this._canPlay('def', 400)) { this._tone(240, 110, 0.55, 'sawtooth', 0.1); }
        break;
      default:
        break;
    }
  }
}
