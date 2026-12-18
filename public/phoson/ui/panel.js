// ui/panel.js — Slide-up control panel

export class Panel {
  constructor() {
    this.el = document.getElementById('control-panel');
    this.debugBtn = document.getElementById('debug-toggle');
    this._visible = false;
    this._timeout = null;
    this._onVizChange = null;
    this._onDebugToggle = null;

    // Viz buttons
    this.el.querySelectorAll('.viz-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.el.querySelectorAll('.viz-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this._onVizChange?.(btn.dataset.viz);
      });
    });

    this.debugBtn.addEventListener('click', () => {
      const active = this.debugBtn.classList.toggle('active');
      this._onDebugToggle?.(active);
    });

    // Panel handle click
    this.el.querySelector('.panel-handle').addEventListener('click', () => {
      if (this._visible) this.hide();
    });
  }

  onVizChange(fn) { this._onVizChange = fn; }
  onDebugToggle(fn) { this._onDebugToggle = fn; }

  show() {
    this._visible = true;
    this.el.classList.add('visible');
    clearTimeout(this._timeout);
    this._timeout = setTimeout(() => this.hide(), 4000);
  }

  hide() {
    this._visible = false;
    this.el.classList.remove('visible');
  }
}
