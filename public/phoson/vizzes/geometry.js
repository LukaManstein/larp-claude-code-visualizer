// vizzes/geometry.js — Phoson: Geometry viz
// 3d wireframes made of neon tubes flow at you, interact, and are destroyed

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BaseViz } from './base.js';

// ─── Tube builder ─────────────────────────────────────────────────────────────

const TUBE_RADIUS   = 0.028;
const TUBE_SEGMENTS = 5;

const _vA  = new THREE.Vector3();
const _vB  = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _up  = new THREE.Vector3(0, 1, 0);
const _q   = new THREE.Quaternion();
const _dir = new THREE.Vector3();

function makeTube(ax, ay, az, bx, by, bz, mat) {
  _vA.set(ax, ay, az);
  _vB.set(bx, by, bz);
  const len = _vA.distanceTo(_vB);
  if (len < 0.001) return null;
  const geo  = new THREE.CylinderGeometry(TUBE_RADIUS, TUBE_RADIUS, len, TUBE_SEGMENTS, 1, true);
  const mesh = new THREE.Mesh(geo, mat);
  _mid.addVectors(_vA, _vB).multiplyScalar(0.5);
  mesh.position.copy(_mid);
  _dir.subVectors(_vB, _vA).normalize();
  _q.setFromUnitVectors(_up, _dir);
  mesh.quaternion.copy(_q);
  return mesh;
}

// ─── Edge definitions ─────────────────────────────────────────────────────────

function getEdges(type) {
  switch (type) {
    case 'tetra': {
      const a = 1.0;
      const v = [[ a, a, a],[-a,-a, a],[-a, a,-a],[ a,-a,-a]];
      return { verts: v, edges: [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]] };
    }
    case 'cube': {
      const h = 0.9;
      const v = [
        [-h,-h,-h],[ h,-h,-h],[ h, h,-h],[-h, h,-h],
        [-h,-h, h],[ h,-h, h],[ h, h, h],[-h, h, h],
      ];
      return { verts: v, edges: [
        [0,1],[1,2],[2,3],[3,0],
        [4,5],[5,6],[6,7],[7,4],
        [0,4],[1,5],[2,6],[3,7],
      ]};
    }
    case 'octa': {
      const r = 1.1;
      const v = [[0,r,0],[0,-r,0],[r,0,0],[-r,0,0],[0,0,r],[0,0,-r]];
      return { verts: v, edges: [
        [0,2],[0,3],[0,4],[0,5],
        [1,2],[1,3],[1,4],[1,5],
        [2,4],[4,3],[3,5],[5,2],
      ]};
    }
    case 'diamond': {
      const v = [[0,1.5,0],[0,-1.5,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]];
      return { verts: v, edges: [
        [0,2],[0,3],[0,4],[0,5],
        [1,2],[1,3],[1,4],[1,5],
        [2,4],[4,3],[3,5],[5,2],
      ]};
    }
    case 'icosa': {
      const t = (1 + Math.sqrt(5)) / 2;
      const n = Math.sqrt(1 + t * t);
      const v = [
        [-1, t, 0],[ 1, t, 0],[-1,-t, 0],[ 1,-t, 0],
        [ 0,-1, t],[ 0, 1, t],[ 0,-1,-t],[ 0, 1,-t],
        [ t, 0,-1],[ t, 0, 1],[-t, 0,-1],[-t, 0, 1],
      ].map(p => [p[0]/n, p[1]/n, p[2]/n]);
      return { verts: v, edges: [
        [0,1],[0,5],[0,7],[0,10],[0,11],
        [1,5],[1,7],[1,8],[1,9],
        [2,3],[2,4],[2,6],[2,10],[2,11],
        [3,4],[3,6],[3,8],[3,9],
        [4,5],[4,9],[4,11],
        [5,9],[5,11],
        [6,7],[6,8],[6,10],
        [7,8],[7,10],
        [8,9],[10,11],
      ]};
    }
    case 'ring': {
      const segs = 24;
      const verts = [], edges = [];
      for (let i = 0; i < segs; i++) {
        const a = (Math.PI * 2 / segs) * i;
        verts.push([Math.cos(a), Math.sin(a), 0]);
        verts.push([Math.cos(a) * 0.65, 0, Math.sin(a) * 0.65]);
      }
      for (let i = 0; i < segs; i++) {
        edges.push([i * 2,     ((i + 1) % segs) * 2]);
        edges.push([i * 2 + 1, ((i + 1) % segs) * 2 + 1]);
      }
      return { verts, edges };
    }
    default:
      return { verts: [], edges: [] };
  }
}

function buildTubeShape(type, mat) {
  const { verts, edges } = getEdges(type);
  const group = new THREE.Group();
  edges.forEach(([i, j]) => {
    const [ax, ay, az] = verts[i];
    const [bx, by, bz] = verts[j];
    const tube = makeTube(ax, ay, az, bx, by, bz, mat);
    if (tube) group.add(tube);
  });
  return group;
}

function buildFaceGeo(type) {
  switch (type) {
    case 'tetra':   return new THREE.TetrahedronGeometry(1.0, 0);
    case 'cube':    return new THREE.BoxGeometry(1.8, 1.8, 1.8);
    case 'octa':    return new THREE.OctahedronGeometry(1.1, 0);
    case 'icosa':   return new THREE.IcosahedronGeometry(1.0, 0);
    case 'diamond': return new THREE.OctahedronGeometry(1.1, 0);
    default:        return null;
  }
}

// ─── Palette ──────────────────────────────────────────────────────────────────

const PALETTE = [
  0x00ffff, 0xff00ff, 0x00ff88,
  0xff4400, 0xffffff, 0x8844ff, 0xff0088,
];
const SNARE_PALETTE = [0xaaddff, 0xffffff, 0x44aaff];
const SHAPE_TYPES   = ['tetra', 'cube', 'octa', 'ring', 'icosa', 'diamond'];

// ─── Main class ───────────────────────────────────────────────────────────────

export class GeometryViz extends BaseViz {
  constructor(canvas, threeRenderer, audioData, config) {
    super(canvas, threeRenderer, audioData, config);
    this._shapes        = [];
    this._time          = 0;
    this._spawnCooldown = 0;
    this._beatTarget    = null;
    this._shards        = [];
    this._camRoll       = 0;
    this._smoothBass    = 0;
    this._smoothMid     = 0;
    this._smoothHigh    = 0;
    this._smoothAmp     = 0;
  }

  static defaultConfig() {
    return {
      maxShapes: 18,
      postFx: {
        bloomStrength:  2.2,
        bloomThreshold: 0.05,
        bloomRadius:    0.8,
      },
    };
  }

  init() {
    const w = this.canvas.width;
    const h = this.canvas.height;

    // this.renderer is the shared WebGLRenderer — do not recreate or dispose it.

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);

    this.camera = new THREE.PerspectiveCamera(65, w / h, 0.1, 300);
    this.camera.position.z = 7;

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    const cfg = this.config.postFx;
    this._bloom = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      cfg.bloomStrength,
      cfg.bloomRadius,
      cfg.bloomThreshold
    );
    this.composer.addPass(this._bloom);

    const primer = { bpm: 120, bass: 0.3, mid: 0.2, amplitude: 0.2, beat: false, snare: false };
    for (let i = 0; i < 6; i++) {
      const s = this._spawnShape(primer, false);
      s.group.position.z = -80 + i * 12;
    }
  }

  // ── Spawn ──────────────────────────────────────────────────────────────────

  _spawnShape(audioData, isSnare = false) {
    const centroid = audioData.spectralCentroid;
    const max = this.config.maxShapes || 18;
    if (this._shapes.length >= max) {
      const zoneWeight = z => {
        if (z < -40) return 0.2;
        if (z < -10) return 0.6;
        return 0.2;
      };

      const totalWeight = this._shapes.reduce((sum, s) => sum + zoneWeight(s.group.position.z), 0);
      let pick = Math.random() * totalWeight;
      let cullIdx = 0;
      for (let i = 0; i < this._shapes.length; i++) {
        pick -= zoneWeight(this._shapes[i].group.position.z);
        if (pick <= 0) { cullIdx = i; break; }
      }
      this._disintegrateShape(this._shapes[cullIdx]);
      this._shapes.splice(cullIdx, 1);
    }

    const type  = SHAPE_TYPES[Math.floor(Math.random() * SHAPE_TYPES.length)];
    const color = isSnare
      ? SNARE_PALETTE[Math.floor(Math.random() * SNARE_PALETTE.length)]
      : centroid > 0.5
        ? PALETTE[Math.floor(Math.random() * 3)]
        : PALETTE[3 + Math.floor(Math.random() * 4)];
    const group = new THREE.Group();

    const tubeMat = new THREE.MeshBasicMaterial({
      color,
      blending:    THREE.AdditiveBlending,
      depthWrite:  false,
      transparent: true,
      opacity:     1.0,
    });
    group.add(buildTubeShape(type, tubeMat));

    const faceGeo = buildFaceGeo(type);
    let fillMat   = null;
    if (faceGeo) {
      fillMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity:     0.018,
        side:        THREE.DoubleSide,
        blending:    THREE.AdditiveBlending,
        depthWrite:  false,
      });
      group.add(new THREE.Mesh(faceGeo, fillMat));
    }

    const spawnAngle  = Math.random() * Math.PI * 2;
    const spawnRadius = 1.8 + Math.sqrt(Math.random()) * 4.0;
    const spawnZ      = -75 - Math.random() * 25;

    group.position.set(
      Math.cos(spawnAngle) * spawnRadius,
      Math.sin(spawnAngle) * spawnRadius * 0.6,
      spawnZ
    );

    const scale = 0.7 + Math.random() * 1.4;
    group.scale.setScalar(scale);

    const rotSpeed = {
      x: (Math.random() - 0.5) * 1.6,
      y: (Math.random() - 0.5) * 1.2,
      z: (Math.random() - 0.5) * 0.8,
    };

    const baseSpeed = 0.08 + Math.random() * 0.20;

    const drift = {
      x: (Math.random() - 0.5) * 0.008,
      y: (Math.random() - 0.5) * 0.005,
    };

    const shape = {
      group, tubeMat, fillMat,
      baseScale: scale,
      baseSpeed,
      drift,
      rotSpeed,
      spawnZ,
      age:        0,
      beatFlash:  0,
      waveOffset: Math.floor(Math.random() * 200),
      wavePhaseX: Math.random() * Math.PI * 2,
      wavePhaseY: Math.random() * Math.PI * 2,
    };

    this._shapes.push(shape);
    this.scene.add(group);
    return shape;
  }

  _removeShape(s) {
    this.scene.remove(s.group);
    // Dispose all tube geometries
    const tubeGroup = s.group.children.find(c => c.isGroup);
    if (tubeGroup) {
      tubeGroup.children.forEach(mesh => mesh.geometry.dispose());
    }
    // Dispose face geometry (child Mesh directly on group)
    s.group.children.filter(c => c.isMesh).forEach(mesh => mesh.geometry.dispose());
    s.tubeMat.dispose();
    if (s.fillMat) s.fillMat.dispose();
  }

  _disintegrateShape(s) {
    const tubeGroup = s.group.children.find(c => c.isGroup);
    if (!tubeGroup) { this._removeShape(s); return; }

    s.group.updateMatrixWorld(true);

    tubeGroup.children.forEach(tubeMesh => {
      const mat = s.tubeMat.clone();
      mat.opacity = s.tubeMat.opacity;

      const shard = new THREE.Mesh(tubeMesh.geometry, mat);

      const worldPos  = new THREE.Vector3();
      const worldQuat = new THREE.Quaternion();
      const worldScale = new THREE.Vector3();
      tubeMesh.getWorldPosition(worldPos);
      tubeMesh.getWorldQuaternion(worldQuat);
      tubeMesh.getWorldScale(worldScale);

      shard.position.copy(worldPos);
      shard.quaternion.copy(worldQuat);
      shard.scale.copy(worldScale);

      const vel = worldPos.clone().sub(s.group.position).normalize();
      vel.x += (Math.random() - 0.5) * 1.5;
      vel.y += (Math.random() - 0.5) * 1.5;
      vel.z += 0.5 + Math.random() * 2.0;
      vel.multiplyScalar(0.06 + Math.random() * 0.10);

      const spin = {
        x: (Math.random() - 0.5) * 6,
        y: (Math.random() - 0.5) * 6,
        z: (Math.random() - 0.5) * 4,
      };

      this._shards.push({ mesh: shard, mat, vel, spin, life: 1.0 });
      this.scene.add(shard);
    });

    this.scene.remove(s.group);
    if (s.fillMat) s.fillMat.dispose();
    s.tubeMat.dispose();
  }

  // ── Update ─────────────────────────────────────────────────────────────────

  update(audioData, deltaTime) {
    const dt = Math.min(deltaTime / 1000, 0.05);
    this._time          += dt;
    this._spawnCooldown -= deltaTime;

    const aSmooth = 0.3;
    const rSmooth = 0.08;
    const lerp = (cur, target) =>
      cur + (target > cur ? aSmooth : rSmooth) * (target - cur);

    this._smoothBass = lerp(this._smoothBass, audioData.bass);
    this._smoothMid  = lerp(this._smoothMid,  audioData.mid);
    this._smoothHigh = lerp(this._smoothHigh, audioData.high);
    this._smoothAmp  = lerp(this._smoothAmp,  audioData.energy);

    const bass = this._smoothBass;
    const mid  = this._smoothMid;
    const high = this._smoothHigh;
    const amp  = this._smoothAmp;

    const bpmFactor = audioData.bpm > 0 ? audioData.bpm / 120 : 1.0;

    const BASE_ROLL_SPEED = 0.08;
    const bassRollBoost   = bass * 0.04;
    this._camRoll += (BASE_ROLL_SPEED + bassRollBoost) * dt;
    this.camera.rotation.z = this._camRoll;

    if (audioData.triggers.kick) {
      const count = bass > 0.6 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const s = this._spawnShape(audioData, false);
        if (i === 0) this._beatTarget = s;
      }
      this._spawnCooldown = 80;
    } else if (audioData.triggers.snare && this._spawnCooldown <= 0) {
      this._spawnShape(audioData, true);
      this._spawnCooldown = 250;
    } else if (this._spawnCooldown <= 0 && this._shapes.length < 8) {
      this._spawnShape(audioData, false);
      this._spawnCooldown = 600 + Math.random() * 600;
    }

    if (this._beatTarget && this._shapes.includes(this._beatTarget)) {
      this._beatTarget.beatFlash = 1.0;
      this._beatTarget = null;
    }

    for (let i = this._shapes.length - 1; i >= 0; i--) {
      const s = this._shapes[i];
      s.age += dt;

      const speedMult = bpmFactor * (1.0 + amp * 0.8 + bass * 0.4);
      s.group.position.z += s.baseSpeed * speedMult * 60 * dt;

      let waveX = 0, waveY = 0;
      if (audioData.waveform && audioData.waveform.length > 0) {
        const len  = audioData.waveform.length;
        const idxX = s.waveOffset % len;
        const idxY = (s.waveOffset + 64) % len;
        waveX = audioData.waveform[idxX];
        waveY = audioData.waveform[idxY];
      }
      const waveMag = amp * 0.012;
      s.group.position.x += (s.drift.x * 60 + waveX * waveMag * 60) * dt;
      s.group.position.y += (s.drift.y * 60 + waveY * waveMag * 60) * dt;

      s.group.rotation.x += s.rotSpeed.x * dt * (1.0 + mid  * 0.6);
      s.group.rotation.y += s.rotSpeed.y * dt * (1.0 + bass * 0.5);
      s.group.rotation.z += s.rotSpeed.z * dt * (1.0 + high * 0.3);

      s.beatFlash *= 0.82;
      const flash = s.beatFlash;

      const bassPulse = 1.0 + bass * 0.25;
      const beatSurge = 1.0 + flash * 0.7;
      s.group.scale.setScalar(s.baseScale * bassPulse * beatSurge);

      const travelFraction = (s.group.position.z - s.spawnZ) / (-s.spawnZ);
      const fadeIn  = Math.min(travelFraction * 3.0, 1.0);
      const fadeOut = Math.max(1.0 - Math.pow(Math.max(s.group.position.z - 4.0, 0) / 8.0, 1.5), 0);
      const alpha   = Math.max(0, fadeIn * fadeOut);

      s.tubeMat.opacity = Math.min(1.0, alpha * (0.7 + high * 0.3 + flash * 1.0));
      if (s.fillMat) s.fillMat.opacity = alpha * (0.015 + flash * 0.05);

      if (s.group.position.z > 12) {
        this._removeShape(s);
        this._shapes.splice(i, 1);
        if (this._beatTarget === s) this._beatTarget = null;
      }
    }

    for (let i = this._shards.length - 1; i >= 0; i--) {
      const sh = this._shards[i];
      sh.life -= dt * 1.8;

      sh.mesh.position.x += sh.vel.x * 60 * dt;
      sh.mesh.position.y += sh.vel.y * 60 * dt;
      sh.mesh.position.z += sh.vel.z * 60 * dt;

      sh.mesh.rotation.x += sh.spin.x * dt;
      sh.mesh.rotation.y += sh.spin.y * dt;
      sh.mesh.rotation.z += sh.spin.z * dt;

      sh.mat.opacity = Math.max(0, sh.life * sh.life);

      if (sh.life <= 0) {
        this.scene.remove(sh.mesh);
        sh.mesh.geometry.dispose(); // add this
        sh.mat.dispose();
        this._shards.splice(i, 1);
      }
    }

    const beatBoost   = audioData.triggers.kick  ? 1.8 : 0;
    const snareBoost  = audioData.triggers.snare ? 0.9 : 0;
    const targetBloom = 1.2 + high * 1.2 + bass * 0.6 + beatBoost + snareBoost;
    const lerpRate    = targetBloom > this._bloom.strength ? 0.5 : 0.10;
    this._bloom.strength += (targetBloom - this._bloom.strength) * lerpRate;

    this.composer.render();
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  onResize(width, height) {
    if (!this.composer) return;
    this.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  destroy() {
    this._shapes.forEach(s => this._removeShape(s));
    this._shapes = [];
    this._shards.forEach(sh => { this.scene.remove(sh.mesh); sh.mesh.geometry.dispose(); sh.mat.dispose(); });
    this._shards = [];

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
