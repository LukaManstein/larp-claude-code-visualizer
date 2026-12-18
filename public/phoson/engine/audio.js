// Замена микрофона для Phoson: звук колонок приходит с сервера Neuro (WebSocket, сообщения 'au' и 'wv').
// Интерфейс тот же, что у оригинального engine/audio-mic.js: init(), update(), frame.
const NUM_BANDS = 16;
export class AudioEngine {
  constructor({ fftSize = 2048 } = {}) {
    this.fftSize = fftSize; this.masterGain = 4; this.autoNormalize = true; this.bandGain = { bass: 1, mid: 1, high: 1 };
    this.frame = { bands: new Float32Array(NUM_BANDS), bass: 0, mid: 0, high: 0, energy: 0, triggers: { kick: false, snare: false, onset: false }, bpm: 0, spectralCentroid: 0, kickFlux: 0, snareFlux: 0, rms: 0, waveform: new Float32Array(fftSize), fft: new Float32Array(fftSize / 2) };
    this.last = null; this.mx = { b: .05, lm: .02, mi: .01, hi: .005, r: .02, s: .01 }; this.prevB = 0; this.prevHi = 0; this.avgB = 0; this.lastKick = 0; this.lastSnare = 0; this.kicks = []; this.wave = null; this.t = 0;
  }
  async init() {
    const t = new URLSearchParams(location.search).get('t') || '';
    const go = () => { const ws = new WebSocket(`ws://${location.host}/ws?t=${encodeURIComponent(t)}`); ws.onmessage = m => { const o = JSON.parse(m.data); if (o.m === 'au' && o.r != null) this.last = o; if (o.m === 'wv') this.wave = o.d; }; ws.onclose = () => setTimeout(go, 1500); };
    go();
  }
  update() {
    const o = this.last, f = this.frame, now = performance.now(); f.triggers.kick = f.triggers.snare = f.triggers.onset = false; if (!o) return;
    const n = k => { this.mx[k] = Math.max(this.mx[k] * .9985, o[k], .002); return Math.min(1, o[k] / this.mx[k]); };
    const b = n('b'), lm = n('lm'), mi = n('mi'), hi = n('hi'), r = n('r'), g = this.masterGain;
    const sp = o.s || [], sm = Math.max(...sp, 1e-4); for (let i = 0; i < NUM_BANDS; i++) { const x = i / (NUM_BANDS - 1) * (sp.length - 1), a = Math.floor(x), w = x - a, v = ((sp[a] || 0) * (1 - w) + (sp[a + 1] || 0) * w) / sm; f.bands[i] = Math.min(1, v * g); }
    f.bass = Math.min(1, b * this.bandGain.bass * g); f.mid = Math.min(1, (lm + mi) / 2 * this.bandGain.mid * g); f.high = Math.min(1, hi * this.bandGain.high * g); f.energy = Math.min(1, r * g); f.rms = r;
    // удары: рост баса над средним — бочка, рост верхов — малый барабан
    const kf = Math.max(0, b - this.prevB), sf = Math.max(0, hi - this.prevHi); this.prevB = b; this.prevHi = hi; this.avgB = this.avgB * .93 + b * .07; f.kickFlux = kf; f.snareFlux = sf;
    if (b > this.avgB * 1.25 + .08 && kf > .12 && now - this.lastKick > 190) { f.triggers.kick = true; this.lastKick = now; this.kicks.push(now); this.kicks = this.kicks.filter(x => now - x < 8000); }
    if (sf > .25 && now - this.lastSnare > 150) { f.triggers.snare = true; this.lastSnare = now; } f.triggers.onset = f.triggers.kick || f.triggers.snare;
    if (this.kicks.length > 5) { const iv = []; for (let i = 1; i < this.kicks.length; i++) { let d = this.kicks[i] - this.kicks[i - 1]; while (d > 750) d /= 2; while (d < 330) d *= 2; iv.push(d); } iv.sort((x, y) => x - y); f.bpm = Math.round(60000 / iv[iv.length >> 1]); }
    let cs = 0, ct = 0; f.bands.forEach((v, i) => { cs += v * i; ct += v; }); f.spectralCentroid = ct ? cs / ct / (NUM_BANDS - 1) : 0;
    for (let i = 0; i < f.fft.length; i++) { const x = Math.min(NUM_BANDS - 1, Math.log2(1 + i) / Math.log2(f.fft.length) * NUM_BANDS); f.fft[i] = f.bands[Math.floor(x)] || 0; }
    // волна: настоящая, если сервер её присылает, иначе собранная из полос
    if (this.wave) { const s = atob(this.wave); for (let i = 0; i < f.waveform.length; i++) f.waveform[i] = (s.charCodeAt(Math.floor(i / f.waveform.length * s.length)) - 128) / 128; }
    else { this.t += 1 / 60; for (let i = 0; i < f.waveform.length; i++) { const u = this.t + i / 48000; let v = 0; for (let k = 0; k < NUM_BANDS; k++) v += f.bands[k] * Math.sin(6.2832 * 40 * Math.pow(400, k / NUM_BANDS) * u); f.waveform[i] = v / NUM_BANDS * f.energy * 2; } }
  }
}
