// Synthesised sound only: engine hum, wind, ring chimes, landing thump.
export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.windGain = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
    // Two detuned oscillators + filtered noise make a puttering mail-plane.
    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth'; this.oscA.frequency.value = 72;
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square'; this.oscB.frequency.value = 36;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    this.oscA.connect(engineFilter); this.oscB.connect(engineFilter);
    engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.oscA.start(); this.oscB.start();
    const noise = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buf; noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 700; windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(this.windGain); this.windGain.connect(this.master);
    noise.start();
  }

  update(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const on = flying && !this.muted;
    this.engineGain.gain.setTargetAtTime(on ? 0.035 + throttle * 0.075 : 0, t, 0.12);
    this.oscA.frequency.setTargetAtTime(58 + throttle * 74, t, 0.1);
    this.oscB.frequency.setTargetAtTime(29 + throttle * 37, t, 0.1);
    this.windGain.gain.setTargetAtTime(on ? Math.min(0.09, speed / 1600) : 0, t, 0.2);
  }

  tone(freq, dur, type = 'sine', vol = 0.16, when = 0, slide = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  ring(combo) {
    const base = 660 * Math.pow(2, Math.min(combo, 8) / 12);
    this.tone(base, 0.35, 'sine', 0.18);
    this.tone(base * 1.5, 0.45, 'sine', 0.13, 0.07);
    this.tone(base * 2, 0.55, 'triangle', 0.1, 0.14);
  }

  miss() { this.tone(220, 0.3, 'triangle', 0.1, 0, -70); }
  stall() { this.tone(1180, 0.12, 'square', 0.045); }
  click() { this.tone(840, 0.06, 'triangle', 0.08); }
  thump() { this.tone(82, 0.4, 'sine', 0.3, 0, -38); this.tone(140, 0.18, 'triangle', 0.12); }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.15, i * 0.13));
    this.tone(1318, 0.9, 'sine', 0.13, 0.55);
  }
  crash() {
    this.tone(64, 0.8, 'sawtooth', 0.22, 0, -30);
    this.tone(180, 0.5, 'triangle', 0.14, 0.03, -120);
  }
}
