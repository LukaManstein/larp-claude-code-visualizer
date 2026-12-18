// ---------- Pulsar из Phoson (github.com/makesitgood/phoson, MIT) как тусклый ASCII-фон ----------
// Рисуется в отдельном невидимом холсте; ASCII-слой (061) пересобирает его из символов.
const PZ = { c: el('canvas'), viz: null, au: null, busy: false, W: 480, H: 270 }; PZ.c.width = PZ.W; PZ.c.height = PZ.H;
async function pzInit() {
  if (PZ.busy) return; PZ.busy = true;
  try {
    const [{ AudioEngine }, { PulsarViz }] = await Promise.all([import(location.origin + '/phoson/engine/audio.js'), import(location.origin + '/phoson/vizzes/pulsar.js')]);
    PZ.au = new AudioEngine({ fftSize: 2048 }); await PZ.au.init();
    PZ.r = new THREE.WebGLRenderer({ canvas: PZ.c, antialias: false, preserveDrawingBuffer: true }); PZ.r.setPixelRatio(1); PZ.r.setSize(PZ.W, PZ.H, false);
    PZ.viz = new PulsarViz(PZ.c, PZ.r, null, {}); PZ.viz._canvas = PZ.c; PZ.viz.init(); PZ.viz.onResize?.(PZ.W, PZ.H);
  } catch (e) { console.error('Pulsar', e); PZ.fail = 1; }
}
function pzFrame(dt) { if (!PZ.viz) { if (!PZ.fail) pzInit(); return false; } PZ.au.update(); PZ.viz.update(PZ.au.frame, dt * 1000); return true; }
