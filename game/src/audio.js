// Procedural match audio: no files, everything is synthesised with WebAudio.
// A filtered-noise crowd bed runs under play and swells on goals; the whistle,
// boot-on-ball thumps and the ping of the post are short shaped bursts.
export class MatchAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.crowdGain = null;
    this.excitement = 0; // 0 calm .. 1 roar, decays back to the bed level
  }

  // Browsers only let audio start from a gesture; call this on first input.
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    this.startCrowd();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  noiseBuffer(seconds = 2) {
    const rate = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, rate * seconds, rate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04; // brownish, crowd-like
      data[i] = last * 3.2;
    }
    return buf;
  }

  startCrowd() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(3);
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.45;
    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = 0.045;
    src.connect(filter).connect(this.crowdGain).connect(this.master);
    src.start();
  }

  // Called every frame: the crowd follows the excitement envelope.
  update(dt) {
    if (!this.ctx || !this.crowdGain) return;
    this.excitement = Math.max(0, this.excitement - dt * 0.22);
    const target = 0.045 + this.excitement * 0.30;
    const g = this.crowdGain.gain;
    g.value += (target - g.value) * Math.min(1, dt * 3.2);
  }

  roar(strength = 1) { this.excitement = Math.min(1.25, this.excitement + strength); }
  murmur() { this.excitement = Math.min(0.55, this.excitement + 0.22); }

  burst({ freq = 180, q = 1, gain = 0.25, decay = 0.12, type = 'lowpass' }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.4);
    const filter = this.ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t); src.stop(t + decay + 0.05);
  }

  tone({ freq = 440, gain = 0.12, decay = 0.3, type = 'sine', slide = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + decay);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + decay + 0.05);
  }

  kick(power = 0.5) {
    this.burst({ freq: 150 + power * 160, gain: 0.16 + power * 0.22, decay: 0.10 + power * 0.06 });
    this.tone({ freq: 74, gain: 0.10 + power * 0.10, decay: 0.12, slide: -28 });
  }

  bounce() { this.burst({ freq: 320, gain: 0.05, decay: 0.05 }); }
  tackle() { this.burst({ freq: 240, gain: 0.12, decay: 0.09 }); }
  post() {
    this.tone({ freq: 1244, gain: 0.14, decay: 0.55 });
    this.tone({ freq: 1866, gain: 0.06, decay: 0.38 });
  }

  whistle(blasts = 1) {
    if (!this.ctx) return;
    for (let i = 0; i < blasts; i++) {
      const t = this.ctx.currentTime + i * 0.34;
      const osc = this.ctx.createOscillator();
      osc.type = 'square'; osc.frequency.value = 2350;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 38;
      const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 260;
      lfo.connect(lfoGain).connect(osc.frequency);
      const g = this.ctx.createGain();
      const len = blasts > 1 && i === blasts - 1 ? 0.55 : 0.20;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.055, t + 0.02);
      g.gain.setValueAtTime(0.055, t + len - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      osc.connect(g).connect(this.master);
      osc.start(t); lfo.start(t);
      osc.stop(t + len + 0.05); lfo.stop(t + len + 0.05);
    }
  }

  goalHorn() {
    // A small brass-ish swell under the roar.
    for (const f of [196, 247, 294, 392]) {
      this.tone({ freq: f, gain: 0.05, decay: 1.5, type: 'triangle' });
    }
  }
}
