// ui/debug.js — Debug overlay

export class DebugOverlay {
  constructor() {
    this.el = document.getElementById('debug-overlay');
    this._bpm = document.getElementById('dbg-bpm');
    this._amp = document.getElementById('dbg-amp');
    this._beat = document.getElementById('dbg-beat');
    this._viz = document.getElementById('dbg-viz');
    this._gain = document.getElementById('dbg-gain');
    this._bass = document.getElementById('dbg-bass');
    this._mid = document.getElementById('dbg-mid');
    this._high = document.getElementById('dbg-high');
    this._waveCanvas = document.getElementById('waveform-canvas');
    this._waveCtx = this._waveCanvas.getContext('2d');
    this._visible = false;
  }

  show() {
    this._visible = true;
    this.el.classList.add('visible');
  }

  hide() {
    this._visible = false;
    this.el.classList.remove('visible');
  }

  toggle(on) {
    on ? this.show() : this.hide();
  }

  update(audioData, vizName) {
    if (!this._visible) return;

    this._bpm.textContent = audioData.bpm || '--';
    this._amp.textContent = audioData.energy.toFixed(2);
    this._viz.textContent = vizName;
    if (this._gain) this._gain.textContent = 'rms ' + (audioData.rms || 0).toFixed(3);
    this._bass.style.width = (audioData.bass * 100).toFixed(1) + '%';
    this._mid.style.width  = (audioData.mid  * 100).toFixed(1) + '%';
    this._high.style.width = (audioData.high * 100).toFixed(1) + '%';

    if (audioData.triggers.kick) {
      this._beat.classList.add('on');
      clearTimeout(this._beatTimeout);
      this._beatTimeout = setTimeout(() => this._beat.classList.remove('on'), 80);
    }

    this._drawWaveform(audioData.waveform);
  }

  _drawWaveform(waveform) {
    if (!waveform) return;
    const ctx = this._waveCtx;
    const w = this._waveCanvas.width;
    const h = this._waveCanvas.height;

    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(0, 255, 255, 0.7)';
    ctx.lineWidth = 1.5;

    // waveform is Float32 -1..+1 (Hann-windowed). Map to canvas:
    // 0 → vertical center (h/2), +1 → top, -1 → bottom.
    const sliceWidth = w / waveform.length;
    let x = 0;
    for (let i = 0; i < waveform.length; i++) {
      const y = (h / 2) - (waveform[i] * h / 2);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      x += sliceWidth;
    }
    ctx.stroke();
  }
}
