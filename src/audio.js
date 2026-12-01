// All sound is synthesised with WebAudio: no audio files, nothing to license.
import { G, clamp } from './state.js';

export class GameAudio {
  constructor() { this.ctx = null; this.voices = 0; this.musicOn = true; this.sfxOn = true; }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = 0.32; this.music.connect(this.master);
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // wind bed
    const w = ctx.createBufferSource(); w.buffer = buf; w.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 320;
    const wg = ctx.createGain(); wg.gain.value = 0.05;
    w.connect(wf); wf.connect(wg); wg.connect(this.sfx); w.start();
    // engine bed (gain follows the nearest moving vehicle)
    const e = ctx.createOscillator(); e.type = 'sawtooth'; e.frequency.value = 46;
    const e2 = ctx.createOscillator(); e2.type = 'square'; e2.frequency.value = 31;
    const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 180;
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    e.connect(ef); e2.connect(ef); ef.connect(this.engGain); this.engGain.connect(this.sfx); e.start(); e2.start();
    this.engOsc = e;
    this.startMusic();
  }

  gainAt(x, z) {
    const c = G.input ? G.input.cam : null; if (!c) return 0.5;
    const d = Math.hypot(x - c.tx, z - c.tz) + c.dist * 0.35;
    return clamp(1 / (1 + (d / 70) * (d / 70)), 0, 1);
  }

  noiseHit(t, dur, freq, q, type, gain, freqEnd) {
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx); s.start(t, Math.random() * 1.5, dur + 0.05);
    this.voices++; s.onended = () => { this.voices--; };
  }
  tone(t, dur, f0, f1, type, gain, dest) {
    const ctx = this.ctx, o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest || this.sfx); o.start(t); o.stop(t + dur + 0.05);
  }

  // kind: rifle smg mg atr cannon rocket mortar explosion ricochet pen click
  play(kind, x, z, scale = 1, count = 1) {
    if (!this.ctx || !this.sfxOn) return;
    let v = (x === undefined ? 1 : this.gainAt(x, z)) * scale;
    if (v < 0.02 || this.voices > 36) return;
    const t = this.ctx.currentTime + 0.001;
    switch (kind) {
      case 'rifle': this.noiseHit(t, 0.22, 1500, 0.6, 'bandpass', 0.7 * v); this.tone(t, 0.09, 170, 60, 'sine', 0.5 * v); break;
      case 'smg': for (let i = 0; i < count; i++) this.noiseHit(t + i * 0.075, 0.07, 2100, 0.8, 'bandpass', 0.42 * v); break;
      case 'mg': for (let i = 0; i < count; i++) { this.noiseHit(t + i * 0.065, 0.09, 1300, 0.7, 'bandpass', 0.55 * v); } this.tone(t, 0.07 * count, 120, 90, 'square', 0.12 * v); break;
      case 'atr': this.noiseHit(t, 0.32, 900, 0.5, 'bandpass', 0.9 * v); this.tone(t, 0.16, 140, 45, 'sine', 0.7 * v); break;
      case 'cannon': this.noiseHit(t, 0.7, 1400, 0.3, 'lowpass', 1.2 * v, 180); this.tone(t, 0.5, 95, 28, 'sine', 1.1 * v); break;
      case 'rocket': this.noiseHit(t, 0.9, 500, 1.5, 'bandpass', 0.6 * v, 2600); break;
      case 'mortar': this.noiseHit(t, 0.18, 400, 1, 'lowpass', 0.8 * v); this.tone(t, 0.2, 180, 70, 'sine', 0.6 * v); break;
      case 'explosion': this.noiseHit(t, 1.3, 900, 0.3, 'lowpass', 1.3 * v, 70); this.tone(t, 0.8, 70, 22, 'sine', 1.2 * v); break;
      case 'ricochet': this.tone(t, 0.25, 2600, 700, 'sine', 0.25 * v); this.noiseHit(t, 0.08, 4000, 2, 'bandpass', 0.5 * v); break;
      case 'pen': this.noiseHit(t, 0.3, 2500, 0.8, 'bandpass', 0.8 * v, 300); this.tone(t, 0.3, 300, 50, 'sawtooth', 0.4 * v); break;
      case 'click': this.tone(t, 0.05, 880, 660, 'square', 0.08); break;
      case 'deny': this.tone(t, 0.14, 180, 120, 'square', 0.1); break;
      case 'horn': this.tone(t, 0.5, 220, 220, 'sawtooth', 0.12); this.tone(t + 0.18, 0.6, 330, 330, 'sawtooth', 0.12); break;
    }
  }

  engine(level) { // 0..1
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engGain.gain.setTargetAtTime(this.sfxOn ? level * 0.22 : 0, now, 0.25);
    this.engOsc.frequency.setTargetAtTime(42 + level * 26, now, 0.3);
  }

  // ----- generative score: slow minor-key strings, timpani and a distant snare -----
  startMusic() {
    const ctx = this.ctx;
    const rev = ctx.createDelay(); rev.delayTime.value = 0.33;
    const fb = ctx.createGain(); fb.gain.value = 0.42;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1300;
    rev.connect(fb); fb.connect(lp); lp.connect(rev); rev.connect(this.music);
    this.mbus = ctx.createGain(); this.mbus.connect(this.music); this.mbus.connect(rev);
    const N = (n) => 440 * Math.pow(2, (n - 69) / 12);
    const chords = [[38, 50, 57, 62, 65], [34, 46, 53, 58, 62], [41, 48, 53, 57, 60], [36, 48, 55, 60, 64], [38, 50, 57, 62, 65], [43, 50, 55, 58, 62], [45, 49, 52, 57, 64], [38, 45, 50, 57, 62]];
    const motif = [0, 2, 3, 2, 4, 3, 2, 1];
    let bar = 0, next = ctx.currentTime + 0.4;
    const BAR = 4.4;
    const pad = (t, n, dur, g) => {
      for (const det of [-5, 6]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = N(n); o.detune.value = det;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 620; f.Q.value = 0.4;
        const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + dur * 0.35); a.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(f); f.connect(a); a.connect(this.mbus); o.start(t); o.stop(t + dur + 0.1);
      }
    };
    const schedule = () => {
      if (!this.ctx) return;
      while (next < ctx.currentTime + 1.5) {
        if (this.musicOn) {
          const c = chords[bar % chords.length];
          c.forEach((n, i) => pad(next, n, BAR * 1.15, i === 0 ? 0.16 : 0.07));
          this.tone(next, 1.6, N(c[0]) * 1.0, N(c[0]) * 0.96, 'sine', 0.5, this.mbus);            // timpani
          if (bar % 8 >= 4) for (let k = 0; k < 8; k++) {                                           // far snare
            const t = next + k * (BAR / 8), s = ctx.createBufferSource(); s.buffer = this.noise;
            const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800;
            const g = ctx.createGain(); g.gain.setValueAtTime(k % 4 === 0 ? 0.09 : 0.045, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
            s.connect(f); f.connect(g); g.connect(this.mbus); s.start(t, Math.random(), 0.15);
          }
          if (bar % 2 === 1) {                                                                       // horn line
            const n = c[1 + (motif[(bar >> 1) % motif.length] % 4)] + 12;
            const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(N(n), next + BAR * 0.25);
            o.frequency.setValueAtTime(N(n - (bar % 3 ? 2 : 1)), next + BAR * 0.7);
            const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, next + BAR * 0.25); a.gain.linearRampToValueAtTime(0.11, next + BAR * 0.45); a.gain.linearRampToValueAtTime(0.0001, next + BAR * 1.05);
            o.connect(a); a.connect(this.mbus); o.start(next + BAR * 0.25); o.stop(next + BAR * 1.1);
          }
        }
        bar++; next += BAR;
      }
    };
    schedule(); setInterval(schedule, 500);
  }
  toggleMusic() { this.musicOn = !this.musicOn; if (this.ctx) this.music.gain.setTargetAtTime(this.musicOn ? 0.32 : 0, this.ctx.currentTime, 0.3); return this.musicOn; }
  toggleSfx() { this.sfxOn = !this.sfxOn; if (this.ctx) this.sfx.gain.setTargetAtTime(this.sfxOn ? 1 : 0, this.ctx.currentTime, 0.1); return this.sfxOn; }
}
