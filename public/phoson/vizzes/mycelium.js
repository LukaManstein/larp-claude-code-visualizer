import * as THREE from 'three';
import { EffectComposer }  from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass }      from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BaseViz }         from './base.js';

const MAX_TRAILS     = 100;
const MAX_LAYERS     = 8;
const ANAST_DIST     = 0.026;
const CORE_THRESHOLD = 2;
const GLOBAL_DECAY   = 0.015;

const MYCELIUM_SHADER = {
  uniforms: {
    uTime:      { value: 0 },
    uKickTime:  { value: -10 },
    uFade:      { value: 1.0 },
    uAmp:       { value: 1.0 },
    uColorRoot: { value: new THREE.Color(0x12001a) },
    uColorMid:  { value: new THREE.Color(0x6600ff) },
    uColorHigh: { value: new THREE.Color(0x0066ff) },
    uColorTip:  { value: new THREE.Color(0x00ffff) }
  },
  vertexShader: `
    uniform float uTime;
    attribute float aTime;
    attribute float aDist;
    varying float vAge;
    varying float vDist;
    varying float vLife;
    void main() {
      vDist = aDist;
      vAge = uTime - aTime;
      vLife = clamp(1.0 - (vAge / 30.0), 0.0, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uKickTime;
    uniform float uFade;
    uniform float uAmp;
    uniform vec3 uColorRoot;
    uniform vec3 uColorMid;
    uniform vec3 uColorHigh;
    uniform vec3 uColorTip;
    varying float vLife;
    varying float vDist;
    void main() {
      vec3 baseCol;
      if (vLife > 0.8)      baseCol = mix(uColorHigh, uColorTip, (vLife - 0.8) / 0.2);
      else if (vLife > 0.4) baseCol = mix(uColorMid, uColorHigh, (vLife - 0.4) / 0.4);
      else                  baseCol = mix(uColorRoot, uColorMid, vLife / 0.4);

      float pulse = exp(-abs(vDist - (uTime - uKickTime) * 2.1) * (15.0 / (uAmp + 0.1)));
      float masterFade = vLife * uFade * clamp(uAmp, 0.1, 1.0);

      vec3 finalCol = baseCol * masterFade;
      finalCol += vec3(0.5, 0.8, 1.0) * pulse * uAmp * masterFade * 3.0;

      gl_FragColor = vec4(finalCol, masterFade);
    }
  `
};

class JunctionNode {
  constructor(scene, x, y) {
    this.x = x; this.y = y; this.weight = 1; this.health = 1.0;
    this.isCore = false; this.scene = scene;

    this.geo = new THREE.CircleGeometry(0.012, 16);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xff00ff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.position.set(x, y, 0.05);
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.aura = null;
  }

  reinforce() {
    this.weight++;
    this.health = Math.min(1.0, this.health + 0.3);
    if (this.weight >= 2) this.mesh.visible = true;
    if (this.weight >= CORE_THRESHOLD && !this.isCore) {
      this.isCore = true;
      this.mat.color.set(0xff0066);
      this._createAura();
    }
    this.mesh.scale.setScalar(1.0 + this.weight * 0.4);
  }

  _createAura() {
    const geo = new THREE.PlaneGeometry(1.0, 1.0);
    geo.setDrawRange(0, Infinity);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor:     { value: new THREE.Color(1.0, 0.0, 0.5) },
        uIntensity: { value: 3.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float glow = exp(-d * d * 1.8) * uIntensity;
          gl_FragColor = vec4(uColor * glow, 1.0);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.aura = new THREE.Mesh(geo, mat);
    this.aura.position.set(this.x, this.y, 0.02);
    this.aura.scale.setScalar(0.5);
    this.scene.add(this.aura);
    this._kickPulse = 0;
  }

  onKick() {
    if (this.isCore) this._kickPulse = 1.0;
  }

  update(dt, time) {
    const decay = this.isCore ? GLOBAL_DECAY * 0.3 : GLOBAL_DECAY;
    this.health -= decay * dt;
    this.mat.opacity = this.health;

    if (this.aura) {
      this._kickPulse *= Math.pow(0.001, dt / 0.35);
      const baseIntensity = this.health * (1.5 + Math.min(this.weight, 10) * 0.2);
      const kickBoost = this._kickPulse * 2.0;
      this.aura.material.uniforms.uIntensity.value = baseIntensity + kickBoost;
      const baseScale = 0.4 + Math.min(this.weight, 10) * 0.03;
      const breathe = Math.sin(time * 2.5) * 0.02;
      const kickScale = this._kickPulse * 0.25;
      this.aura.scale.setScalar(baseScale + breathe + kickScale);
      const k = this._kickPulse;
      this.aura.material.uniforms.uColor.value.setRGB(1.0, k * 0.2, 0.6 - k * 0.3);
    }
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
    if (this.aura) {
      this.scene.remove(this.aura);
      this.aura.geometry.dispose();
      this.aura.material.dispose();
      this.aura = null;
    }
  }
}

class Trail {
  constructor(scene, x, y, angle, id, layer) {
    this.id = id; this.layer = layer; this.ptCount = 0; this._totalDist = 0;
    this.amperage = 1.0; this.fadeVal = 1.0; this.culled = false; this.isPermanent = false;
    this._geo = new THREE.BufferGeometry();
    this._pos = new Float32Array(1500 * 6);
    this._times = new Float32Array(1500 * 2);
    this._dists = new Float32Array(1500 * 2);
    this._idx = new Uint32Array(1499 * 6);
    this._geo.setAttribute('position', new THREE.BufferAttribute(this._pos, 3).setUsage(THREE.DynamicDrawUsage));
    this._geo.setAttribute('aTime', new THREE.BufferAttribute(this._times, 1).setUsage(THREE.DynamicDrawUsage));
    this._geo.setAttribute('aDist', new THREE.BufferAttribute(this._dists, 1).setUsage(THREE.DynamicDrawUsage));
    this._geo.setIndex(new THREE.BufferAttribute(this._idx, 1));
    this._mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(MYCELIUM_SHADER.uniforms),
      vertexShader: MYCELIUM_SHADER.vertexShader, fragmentShader: MYCELIUM_SHADER.fragmentShader,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.mesh = new THREE.Mesh(this._geo, this._mat);
    scene.add(this.mesh);
  }

  addPoint(x, y, angle, time, width = 0.003) {
    if (this.ptCount >= 1500) return false;
    const i = this.ptCount;
    if (i > 0) {
      const px = this._pos[(i-1)*6], py = this._pos[(i-1)*6+1];
      this._totalDist += Math.sqrt((x-px)**2 + (y-py)**2);
    }
    const hw = width, ox = -Math.sin(angle)*hw, oy = Math.cos(angle)*hw;
    this._pos.set([x+ox, y+oy, 0, x-ox, y-oy, 0], i*6);
    this._times[i*2] = this._times[i*2+1] = time;
    this._dists[i*2] = this._dists[i*2+1] = this._totalDist;
    if (i > 0) {
      const a=(i-1)*2, b=(i-1)*2+1, c=i*2, d=i*2+1;
      this._idx.set([a, b, c, b, d, c], (i-1)*6);
    }
    this.ptCount++;
    this._geo.attributes.position.needsUpdate = true;
    this._geo.attributes.aTime.needsUpdate = true;
    this._geo.attributes.aDist.needsUpdate = true;
    this._geo.index.needsUpdate = true;
    this._geo.setDrawRange(0, (this.ptCount-1)*6);
    return true;
  }

  dispose(scene) {
    scene.remove(this.mesh);
    this._geo.dispose();
    this._mat.dispose();
  }
}

export class MyceliumViz extends BaseViz {
  constructor(canvas, threeRenderer, audioData, config) {
    super(canvas, threeRenderer, audioData, config);
    this._time = 0; this._tips = []; this._trails = []; this._nodes = [];
    this._maxLayer = 0; this._grid = new Map();
  }

  init() {
    // this.renderer is the shared WebGLRenderer — do not recreate or dispose it.
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(
      new THREE.Vector2(this.canvas.width, this.canvas.height), 2.0, 0.6, 0.0
    ));
    for (let i = 0; i < 6; i++) this._spawnTip(0, 0, (i/6)*Math.PI*2, 0);
  }

  _spawnTip(x, y, angle, layer) {
    if (this._trails.filter(t=>!t.culled).length >= MAX_TRAILS) return;
    const trail = new Trail(this.scene, x, y, angle, this._trails.length, layer);
    this._trails.push(trail);
    this._tips.push({ x, y, angle, trail, alive: true, stepAcc: 0 });
    this._maxLayer = Math.max(this._maxLayer, layer);
  }

  _onJunction(x, y, trail) {
    let n = this._nodes.find(node => Math.hypot(node.x-x, node.y-y) < ANAST_DIST * 2);
    if (!n) {
      n = new JunctionNode(this.scene, x, y);
      this._nodes.push(n);
    }
    n.reinforce();
    if (n.isCore) trail.isPermanent = true;
  }

  update(frame, deltaTime) {
    const dt = deltaTime / 1000; this._time += dt;

    if (frame.triggers.kick) {
      this._nodes.forEach(n => {
        n.onKick();
        const boost = n.isCore ? 2.5 : 1.2;
        this._trails.forEach(t => {
          if (!t.culled && Math.hypot(t._pos[0]-n.x, t._pos[1]-n.y) < 0.25) {
            t._mat.uniforms.uKickTime.value = this._time;
            t.amperage = Math.max(t.amperage, n.health * boost);
          }
        });
      });
      const t = this._tips[Math.floor(Math.random()*this._tips.length)];
      if (t && t.alive) this._spawnTip(t.x, t.y, t.angle + (Math.random()-0.5), t.trail.layer + 1);
    }

    this._nodes = this._nodes.filter(n => {
      n.update(dt, this._time);
      if (n.health <= 0) { n.dispose(); return false; }
      return true;
    });

    this._trails.forEach(tr => {
      tr.amperage -= (tr.isPermanent ? GLOBAL_DECAY * 0.1 : GLOBAL_DECAY) * dt;
      tr._mat.uniforms.uTime.value = this._time;
      tr._mat.uniforms.uAmp.value = tr.amperage;
      if (!tr.isPermanent && (tr.layer < this._maxLayer - MAX_LAYERS || tr.amperage < 0.05)) tr.culled = true;
      if (tr.culled) {
        tr.fadeVal -= dt / 4.0;
        tr._mat.uniforms.uFade.value = Math.max(0, tr.fadeVal);
        if (tr.fadeVal <= 0) {
          tr.dispose(this.scene);
          this._trails = this._trails.filter(t => t !== tr);
        }
      }
    });

    this._tips.forEach(tip => {
      if (!tip.alive) return;
      const k = `${Math.round(tip.x/ANAST_DIST)},${Math.round(tip.y/ANAST_DIST)}`;
      const density = (this._grid.get(k) || []).length;
      const speed = 0.0035 * (1.0 - Math.min(density/8, 0.8));
      tip.angle += (Math.random() - 0.5) * 0.14;
      tip.x += Math.cos(tip.angle) * speed; tip.y += Math.sin(tip.angle) * speed;
      if (Math.abs(tip.x) > 0.98 || Math.abs(tip.y) > 0.98) {
        tip.angle += Math.PI * 0.5;
        tip.x = Math.max(-0.98, Math.min(0.98, tip.x)); tip.y = Math.max(-0.98, Math.min(0.98, tip.y));
      }
      tip.stepAcc += speed;
      if (tip.stepAcc >= 0.012) {
        if (!tip.trail.addPoint(tip.x, tip.y, tip.angle, this._time, 0.003 * (1.0 - density/8))) tip.alive = false;
        if (!this._grid.has(k)) this._grid.set(k, []);
        const cell = this._grid.get(k);
        if (cell.length > 0 && !cell.includes(tip.trail.id)) this._onJunction(tip.x, tip.y, tip.trail);
        cell.push(tip.trail.id); tip.stepAcc = 0;
      }
    });

    this.composer.render();
  }

  onResize(width, height) {
    if (!this.composer) return;
    this.composer.setSize(width, height);
  }

  destroy() {
    // Dispose all trail geometry and materials
    this._trails.forEach(tr => tr.dispose(this.scene));
    this._trails = [];
    this._tips = [];

    // Dispose all junction nodes
    this._nodes.forEach(n => n.dispose());
    this._nodes = [];

    this._grid.clear();

    // Dispose composer render targets
    if (this.composer) {
      this.composer.renderTarget1?.dispose();
      this.composer.renderTarget2?.dispose();
      this.composer.passes.forEach(pass => {
        pass.dispose?.();
        if (pass.renderTargetsHorizontal) pass.renderTargetsHorizontal.forEach(t => t.dispose());
        if (pass.renderTargetsVertical)   pass.renderTargetsVertical.forEach(t => t.dispose());
        if (pass.renderTargetBright)      pass.renderTargetBright.dispose();
        if (pass.fsQuad)                  pass.fsQuad.dispose();
      });
      this.composer = null;
    }

    // Do NOT dispose this.renderer — it is shared, engine owns it.
  }
}
