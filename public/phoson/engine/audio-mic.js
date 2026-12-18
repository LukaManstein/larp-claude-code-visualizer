// engine/audio.js — Audio engine: mic input, analysis, beat detection
//
// Emits a mutable AudioFrame each update(). Vizzes read frame.{field} — never mutate.
//
// ── Frame shape ──────────────────────────────────────────────────────────────
//
//  Tier 1 — Opinionated / ready to use
//    frame.bands          Float32Array[16]  Log-spaced band energies, 0–1, gain-adjusted
//    frame.bass           number            Avg of bands[0..4]   (~20–250 Hz)
//    frame.mid            number            Avg of bands[5..11]  (~250 Hz–4 kHz)
//    frame.high           number            Avg of bands[12..15] (~4–20 kHz)
//    frame.energy         number            Perceived loudness 0–1 (normalized RMS)
//    frame.triggers.kick  bool              Kick onset this frame
//    frame.triggers.snare bool              Snare onset this frame
//    frame.triggers.onset bool              Any transient onset (kick || snare)
//    frame.bpm            number            Rolling BPM estimate (kick-driven)
//
//  Tier 2 — Analytical signals
//    frame.spectralCentroid  number  Frequency center-of-mass, normalized 0–1 (0=bass, 1=air)
//    frame.kickFlux          number  Raw kick-band spectral flux this frame, 0–1
//    frame.snareFlux         number  Raw snare-band spectral flux this frame, 0–1
//    frame.rms               number  Raw RMS before normalization
//
//  Tier 3 — Raw buffers (shared references, read-only)
//    frame.waveform  Float32Array  Time-domain signal, -1 to +1, Hann-windowed
//    frame.fft       Float32Array  Frequency-domain magnitude, 0–1, smoothed
//
// ── Important: frame is NOT frozen ───────────────────────────────────────────
//
// The frame object is reused every frame (zero allocation per frame).
// Typed arrays (Float32Array) cannot be Object.freeze()'d by spec anyway.
// The contract is: vizzes read, never write. If you need a mutable copy of a
// buffer, call .slice(). Don't assign to frame properties.
//
// ─────────────────────────────────────────────────────────────────────────────
//
// 16 log-spaced bands cover ~20 Hz–20 kHz in octave-ish steps:
//   [0]  20–   40 Hz  sub-bass
//   [1]  40–   80 Hz  bass
//   [2]  80–  120 Hz  upper-bass / kick body
//   [3] 120–  180 Hz  low-mid warmth
//   [4] 180–  250 Hz  (end of "bass" tier → frame.bass = bands[0..4])
//   [5] 250–  370 Hz  upper warmth / boxiness
//   [6] 370–  560 Hz  low-mid
//   [7] 560–  840 Hz  mid
//   [8] 840– 1250 Hz  upper-mid
//   [9]1250– 1900 Hz  presence
//  [10]1900– 2800 Hz  upper presence
//  [11]2800– 4000 Hz  (end of "mid" tier → frame.mid  = bands[5..11])
//  [12]4000– 6000 Hz  lower air / definition
//  [13]6000– 9000 Hz  air
//  [14]9000–14000 Hz  brilliance
//  [15]14000–20000 Hz upper air  (end of "high" tier → frame.high = bands[12..15])

const NUM_BANDS = 16;

// Log-spaced band edge frequencies in Hz — 17 edges → 16 bands
const BAND_EDGES_HZ = (function () {
  const lo = Math.log2(20);
  const hi = Math.log2(20000);
  const edges = new Float32Array(NUM_BANDS + 1);
  for (let i = 0; i <= NUM_BANDS; i++) {
    edges[i] = Math.pow(2, lo + (i / NUM_BANDS) * (hi - lo));
  }
  return edges;
})();

// Precompute a Hann window of a given length.
// w[n] = 0.5 * (1 - cos(2π·n / (N-1)))
function makeHannWindow(length) {
  const w = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (length - 1)));
  }
  return w;
}

// ─────────────────────────────────────────────────────────────────────────────

export class AudioEngine {
  constructor({ fftSize = 2048 } = {}) {
    this.fftSize = fftSize;

    // Web Audio nodes — null until init()
    this.context           = null;
    this.analyser          = null;    // smoothed FFT — band energy + display
    this._waveformAnalyser = null;    // unsmoothed time-domain — RMS + waveform
    this._beatAnalyser     = null;    // unsmoothed FFT — flux detection (smaller fftSize)

    this.source = null;

    // Internal typed-array scratch buffers (Uint8 from Web Audio API)
    this._rawWaveform = null;   // getByteTimeDomainData output
    this._rawFft      = null;   // getByteFrequencyData output (smoothed)
    this._rawBeatFft  = null;   // getByteFrequencyData output (unsmoothed, smaller)
    this._prevBeatFft = null;   // previous frame's beat FFT for flux diff

    // Float32 buffers exposed in frames (pre-allocated, reused each frame)
    this._fftF32      = null;   // normalized 0–1 fft for frame.fft
    this._waveformF32 = null;   // Hann-windowed waveform for frame.waveform

    // Hann window coefficients — computed once after fftSize is known
    this._hannWindow = null;

    // ── Sensitivity controls (public, settable from UI) ──────────────────────
    this.masterGain    = 1.0;
    this.autoNormalize = true;
    // Per-tier gain multipliers applied to derived band averages only.
    // bands[] are gain-adjusted by effectiveGain directly; bass/mid/high
    // additionally multiply by their respective bandGain.
    this.bandGain = { bass: 1.0, mid: 1.0, high: 1.0 };

    // ── Auto-normalize state ──────────────────────────────────────────────────
    this._autoGain        = 1.0;
    this._rmsHistoryCount = 0;
    this._rmsHistory      = new Float32Array(180);
    this._rmsHistoryIdx   = 0;
    // Pre-allocated sort buffer — avoids Float32Array.from() allocation every frame
    this._rmsSortBuf      = new Float32Array(180);

    // ── Kick flux detection — 40–200 Hz ──────────────────────────────────────
    this._kickFluxHistory    = new Float32Array(43);
    this._kickFluxHistoryIdx = 0;
    this._lastBeatTime       = 0;
    this._beatCooldown       = 220; // ms

    // ── Snare flux detection — 1.5–5 kHz ─────────────────────────────────────
    this._snareFluxHistory    = new Float32Array(43);
    this._snareFluxHistoryIdx = 0;
    this._lastSnareTime       = 0;
    this._snareCooldown       = 150; // ms

    // ── BPM estimation (kick-driven) ─────────────────────────────────────────
    this._beatTimes   = [];
    this._bpmEstimate = 0;

    // ── Published frame — pre-allocated, mutated in place each frame ─────────
    // Reusing the same object eliminates ~16KB of GC allocation per frame.
    // Start as a valid zero-state so vizzes can read safely before first update().
    this.frame = {
      // Tier 1
      bands:    new Float32Array(NUM_BANDS),
      bass:     0,
      mid:      0,
      high:     0,
      energy:   0,
      triggers: { kick: false, snare: false, onset: false },
      bpm:      0,
      // Tier 2
      spectralCentroid: 0,
      kickFlux:  0,
      snareFlux: 0,
      rms:       0,
      // Tier 3 — set to live scratch buffer references after init()
      // These are always the same typed array objects; their contents change each frame.
      waveform: new Float32Array(1),
      fft:      new Float32Array(1),
    };
  }

  // ── Initialisation ──────────────────────────────────────────────────────────

  async init() {
    // Disable Chromium's voice processing — it actively destroys music signal.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl:  false,
        latency:          0,
      },
      video: false,
    });

    this.context = new AudioContext();
    const bufSize = this.fftSize;

    // Smoothed analyser — stable band energy for bands[] and display
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = bufSize;
    this.analyser.smoothingTimeConstant = 0.75;

    // Raw waveform analyser — zero smoothing for RMS accuracy
    this._waveformAnalyser = this.context.createAnalyser();
    this._waveformAnalyser.fftSize = bufSize;
    this._waveformAnalyser.smoothingTimeConstant = 0.0;

    // Beat analyser — smaller fftSize since we only need coarse frequency
    // resolution to isolate kick (40–200 Hz) and snare (1.5–5 kHz) bands.
    // 512 bins gives ~43 Hz resolution at 44.1 kHz, plenty for flux detection.
    // Halves the FFT work vs matching the main analyser at 2048.
    this._beatAnalyser = this.context.createAnalyser();
    this._beatAnalyser.fftSize = 512;
    this._beatAnalyser.smoothingTimeConstant = 0.0;

    this.source = this.context.createMediaStreamSource(stream);
    this.source.connect(this.analyser);
    this.source.connect(this._waveformAnalyser);
    this.source.connect(this._beatAnalyser);

    const binCount     = this.analyser.frequencyBinCount;      // fftSize / 2 = 1024
    const beatBinCount = this._beatAnalyser.frequencyBinCount; // 512 / 2 = 256

    // Uint8 scratch — Web Audio writes here
    this._rawWaveform = new Uint8Array(binCount);
    this._rawFft      = new Uint8Array(binCount);
    this._rawBeatFft  = new Uint8Array(beatBinCount);
    this._prevBeatFft = new Uint8Array(beatBinCount);

    // Float32 output buffers — reused each frame
    this._fftF32      = new Float32Array(binCount);
    this._waveformF32 = new Float32Array(binCount);

    // Hann window matched to the waveform buffer length
    this._hannWindow = makeHannWindow(binCount);

    // Point frame's Tier 3 references at the live scratch buffers.
    // Vizzes will always read the current frame's data through these references.
    this.frame.waveform = this._waveformF32;
    this.frame.fft      = this._fftF32;

    return this;
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  _hzToBin(hz, analyser) {
    const nyquist = this.context.sampleRate / 2;
    return Math.round((hz / nyquist) * analyser.frequencyBinCount);
  }

  // Average FFT bins between two frequencies. Uses this._rawFft (smoothed).
  _bandAverageRaw(lowHz, highHz) {
    const lo = this._hzToBin(lowHz, this.analyser);
    const hi = Math.min(this._hzToBin(highHz, this.analyser), this.analyser.frequencyBinCount - 1);
    let sum = 0;
    for (let i = lo; i <= hi; i++) sum += this._rawFft[i];
    return sum / ((hi - lo + 1) * 255);
  }

  // Average a slice of the pre-computed Float32 bands[] array.
  static _sliceAverage(bands, from, to) {
    let sum = 0;
    for (let i = from; i <= to; i++) sum += bands[i];
    return sum / (to - from + 1);
  }

  // Compute RMS from the Hann-windowed float waveform.
  _rms() {
    const w = this._waveformF32;
    let sum = 0;
    for (let i = 0; i < w.length; i++) sum += w[i] * w[i];
    return Math.sqrt(sum / w.length);
  }

  // Spectral centroid from the smoothed FFT — frequency center of mass.
  // Returns a value normalized 0–1 (0 = DC / bass, 1 = Nyquist / air).
  _spectralCentroid() {
    const fft = this._rawFft;
    const len = fft.length;
    let weightedSum = 0;
    let totalWeight = 0;
    for (let i = 0; i < len; i++) {
      weightedSum += i * fft[i];
      totalWeight += fft[i];
    }
    if (totalWeight === 0) return 0;
    return weightedSum / (totalWeight * (len - 1));
  }

  // Compute spectral flux over a frequency band against an adaptive threshold.
  // Uses this._rawBeatFft (current) and this._prevBeatFft (previous frame).
  // Returns [fired, flux] — caller is responsible for history ring-buffer updates.
  // NOTE: uses _beatAnalyser for bin conversion — its frequencyBinCount differs
  // from the main analyser since it runs at fftSize 512.
  _computeFlux(loHz, hiHz, fluxHistory, stddevMult) {
    const lo  = this._hzToBin(loHz, this._beatAnalyser);
    const hi  = Math.min(this._hzToBin(hiHz, this._beatAnalyser), this._rawBeatFft.length - 1);
    const len = hi - lo + 1;

    let flux = 0;
    for (let i = lo; i <= hi; i++) {
      const diff = this._rawBeatFft[i] - this._prevBeatFft[i];
      if (diff > 0) flux += diff; // half-wave rectify — only rising energy counts
    }
    flux /= len * 255; // normalize 0–1

    // Adaptive threshold: mean + N·σ of recent flux history
    let mean = 0;
    for (let i = 0; i < fluxHistory.length; i++) mean += fluxHistory[i];
    mean /= fluxHistory.length;

    let variance = 0;
    for (let i = 0; i < fluxHistory.length; i++) {
      const d = fluxHistory[i] - mean;
      variance += d * d;
    }
    const stddev    = Math.sqrt(variance / fluxHistory.length);
    const threshold = mean + stddev * stddevMult;

    const fired = flux > threshold && flux > 0.005;
    return [fired, flux];
  }

  _updateBPM(now) {
    this._beatTimes.push(now);
    if (this._beatTimes.length > 16) this._beatTimes.shift();

    if (this._beatTimes.length >= 2) {
      let total = 0;
      for (let i = 1; i < this._beatTimes.length; i++) {
        total += this._beatTimes[i] - this._beatTimes[i - 1];
      }
      const avgInterval = total / (this._beatTimes.length - 1);
      const rawBPM = 60000 / avgInterval;
      this._bpmEstimate = this._bpmEstimate
        ? this._bpmEstimate * 0.75 + rawBPM * 0.25
        : rawBPM;
    }
  }

  _updateAutoGain(rawRms) {
    this._rmsHistory[this._rmsHistoryIdx] = rawRms;
    this._rmsHistoryIdx = (this._rmsHistoryIdx + 1) % this._rmsHistory.length;

    if (this._rmsHistoryCount < this._rmsHistory.length) {
      this._rmsHistoryCount++;
      return this._autoGain;
    }

    // Use pre-allocated sort buffer — avoids a new Float32Array allocation every frame
    this._rmsSortBuf.set(this._rmsHistory);
    this._rmsSortBuf.sort();
    const peak          = this._rmsSortBuf[Math.floor(this._rmsSortBuf.length * 0.95)] || 0.001;
    const targetGain    = 0.65 / peak;
    const clampedTarget = Math.min(Math.max(targetGain, 0.5), 12.0);
    this._autoGain     += (clampedTarget - this._autoGain) * 0.003;

    return this._autoGain;
  }

  // ── Main update loop ────────────────────────────────────────────────────────
  // Call once per render frame (e.g. inside requestAnimationFrame).

  update() {
    if (!this.analyser) return;
    const now = performance.now();

    // ── 1. Read raw audio data from Web Audio ──────────────────────────────
    this._prevBeatFft.set(this._rawBeatFft);
    this._beatAnalyser.getByteFrequencyData(this._rawBeatFft);
    this.analyser.getByteFrequencyData(this._rawFft);
    this._waveformAnalyser.getByteTimeDomainData(this._rawWaveform);

    // ── 2. Apply Hann window and convert waveform to float ─────────────────
    // Uint8 waveform is centered at 128. Subtract to get -128..+127,
    // divide by 128 for -1..+1, then multiply by Hann coefficient.
    const hann = this._hannWindow;
    const wf   = this._waveformF32;
    for (let i = 0; i < wf.length; i++) {
      wf[i] = ((this._rawWaveform[i] / 128.0) - 1.0) * hann[i];
    }

    // ── 3. Convert smoothed FFT to normalized Float32 ──────────────────────
    const fftF32 = this._fftF32;
    for (let i = 0; i < fftF32.length; i++) {
      fftF32[i] = this._rawFft[i] / 255;
    }

    // ── 4. Compute RMS and auto-gain ───────────────────────────────────────
    const rawRms        = this._rms() * 2.0;
    const autoG         = this.autoNormalize ? this._updateAutoGain(rawRms) : 1.0;
    const effectiveGain = autoG * this.masterGain;
    const clamp         = (v) => Math.min(v, 1.0);

    // ── 5. Compute log-spaced bands — write into pre-allocated frame.bands ──
    // No new Float32Array — populate the persistent bands buffer directly.
    const bands = this.frame.bands;
    for (let b = 0; b < NUM_BANDS; b++) {
      bands[b] = clamp(this._bandAverageRaw(BAND_EDGES_HZ[b], BAND_EDGES_HZ[b + 1]) * effectiveGain);
    }

    // ── 6. Derive bass / mid / high from band slices ───────────────────────
    const bass = clamp(AudioEngine._sliceAverage(bands, 0, 4)   * this.bandGain.bass);
    const mid  = clamp(AudioEngine._sliceAverage(bands, 5, 11)  * this.bandGain.mid);
    const high = clamp(AudioEngine._sliceAverage(bands, 12, 15) * this.bandGain.high);

    const energy = clamp(rawRms * effectiveGain);

    // ── 7. Spectral centroid ───────────────────────────────────────────────
    const spectralCentroid = this._spectralCentroid();

    // ── 8. Kick detection — 40–200 Hz, strict (2.5σ) ──────────────────────
    const [kickFired, kickFlux] = this._computeFlux(40, 200, this._kickFluxHistory, 2.5);
    this._kickFluxHistory[this._kickFluxHistoryIdx] = kickFlux;
    this._kickFluxHistoryIdx = (this._kickFluxHistoryIdx + 1) % this._kickFluxHistory.length;

    let kick = false;
    if (kickFired && now - this._lastBeatTime > this._beatCooldown) {
      kick = true;
      this._lastBeatTime = now;
      this._updateBPM(now);
    }

    // ── 9. Snare detection — 1.5–5 kHz, slightly looser (2.0σ) ───────────
    const [snareFired, snareFlux] = this._computeFlux(1500, 5000, this._snareFluxHistory, 2.0);
    this._snareFluxHistory[this._snareFluxHistoryIdx] = snareFlux;
    this._snareFluxHistoryIdx = (this._snareFluxHistoryIdx + 1) % this._snareFluxHistory.length;

    let snare = false;
    if (snareFired && now - this._lastSnareTime > this._snareCooldown) {
      snare = true;
      this._lastSnareTime = now;
    }

    // ── 10. Mutate frame in place — zero allocation ────────────────────────
    // bands already updated above (shared reference).
    // waveform and fft point directly to _waveformF32 / _fftF32 (set in init).
    const f = this.frame;
    f.bass             = bass;
    f.mid              = mid;
    f.high             = high;
    f.energy           = energy;
    f.triggers.kick    = kick;
    f.triggers.snare   = snare;
    f.triggers.onset   = kick || snare;
    f.bpm              = Math.round(this._bpmEstimate) || 0;
    f.spectralCentroid = spectralCentroid;
    f.kickFlux         = kickFlux;
    f.snareFlux        = snareFlux;
    f.rms              = rawRms;
  }
}
