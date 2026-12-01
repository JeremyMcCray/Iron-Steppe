// Particles, tracers, lobbed projectiles, decals, flash lights and floating combat text.
import * as THREE from 'three';
import { G, rand } from './state.js';

const VERT = `
attribute float size; attribute vec4 pcolor; varying vec4 vColor; uniform float scale;
void main(){ vColor = pcolor; vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_PointSize = size * scale / max(0.1,-mv.z); gl_Position = projectionMatrix * mv; }`;
const FRAG = `
varying vec4 vColor;
void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
  gl_FragColor = vec4(vColor.rgb, vColor.a * smoothstep(0.5, 0.12, d)); }`;

class Particles {
  constructor(scene, n, additive) {
    this.n = n; this.next = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.s0 = new Float32Array(n); this.s1 = new Float32Array(n); this.a0 = new Float32Array(n);
    this.grav = new Float32Array(n); this.drag = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { scale: { value: 600 } },
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 4 : 3;
    scene.add(this.points); this.geo = g;
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 0) {
    const i = this.next; this.next = (i + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a;
    this.size[i] = s0; this.grav[i] = grav; this.drag[i] = drag;
  }
  update(dt) {
    const { pos, vel, life, max, col, size } = this;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) { size[i] = 0; col[i * 4 + 3] = 0; continue; }
      const t = 1 - life[i] / max[i], k = 1 - this.drag[i] * dt;
      vel[i * 3] *= k; vel[i * 3 + 2] *= k; vel[i * 3 + 1] = vel[i * 3 + 1] * k - this.grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      col[i * 4 + 3] = this.a0[i] * (1 - t) * Math.min(1, t * 12);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.pcolor.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
  }
}

const TR = 220, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1), _d = new THREE.Vector3(), _c = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.smoke = new Particles(scene, 3200, false);
    this.fire = new Particles(scene, 2200, true);
    // tracers
    this.trMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), TR);
    this.trMesh.frustumCulled = false; scene.add(this.trMesh);
    this.tr = [];
    for (let i = 0; i < TR; i++) { this.tr.push({ on: false }); this.trMesh.setMatrixAt(i, ZERO); this.trMesh.setColorAt(i, _c.set(0xffffff)); }
    this.trNext = 0;
    // lobbed shells / grenades
    this.arcs = [];
    const ag = new THREE.SphereGeometry(0.16, 6, 5), am = new THREE.MeshBasicMaterial({ color: 0x1a1a18 });
    for (let i = 0; i < 28; i++) { const m = new THREE.Mesh(ag, am); m.visible = false; scene.add(m); this.arcs.push({ on: false, mesh: m }); }
    // decals
    const dc = document.createElement('canvas'); dc.width = dc.height = 128; const x = dc.getContext('2d');
    const gr = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(18,14,10,0.95)'); gr.addColorStop(0.45, 'rgba(34,26,18,0.8)'); gr.addColorStop(0.8, 'rgba(70,56,38,0.35)'); gr.addColorStop(1, 'rgba(70,56,38,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    const dt = new THREE.CanvasTexture(dc); dt.colorSpace = THREE.SRGBColorSpace;
    this.decals = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: dt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), 120);
    this.decals.frustumCulled = false; this.decals.renderOrder = 1;
    for (let i = 0; i < 120; i++) this.decals.setMatrixAt(i, ZERO);
    scene.add(this.decals); this.decalNext = 0;
    // flash lights
    this.lights = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffb060, 0, 70, 2); scene.add(l); this.lights.push({ l, t: 0, dur: 1, peak: 0 }); }
    this.lightNext = 0;
    // floating text
    this.floatRoot = document.getElementById('floaters');
    this.floats = [];
    for (let i = 0; i < 14; i++) { const el = document.createElement('div'); el.className = 'floater'; this.floatRoot.appendChild(el); this.floats.push({ el, t: 0, pos: new THREE.Vector3() }); }
    this.floatNext = 0;
    // order marker
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.0, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x86ff6a, transparent: true, depthTest: false }));
    this.marker.visible = false; this.marker.renderOrder = 6; scene.add(this.marker); this.markerT = 0;
  }

  // ----- primitives -----
  tracer(from, to, o = {}) {
    const t = this.tr[this.trNext]; const i = this.trNext; this.trNext = (i + 1) % TR;
    if (t.on && t.cb && !t.arrived) t.cb();
    t.on = true; t.i = i; t.ax = from.x; t.ay = from.y; t.az = from.z; t.bx = to.x; t.by = to.y; t.bz = to.z;
    t.len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 0.01;
    t.d = 0; t.speed = o.speed || 420; t.streak = o.streak || 7; t.w = o.w || 0.07; t.delay = o.delay || 0; t.cb = o.cb || null; t.arrived = false;
    this.trMesh.setColorAt(i, _c.set(o.color || 0xffd77a));
    this.trMesh.instanceColor.needsUpdate = true;
  }
  arc(from, to, time, height, cb) {
    const a = this.arcs.find((q) => !q.on); if (!a) { cb && cb(); return; }
    a.on = true; a.t = 0; a.T = time; a.h = height; a.cb = cb;
    a.ax = from.x; a.ay = from.y; a.az = from.z; a.bx = to.x; a.by = to.y; a.bz = to.z; a.mesh.visible = true;
  }
  decal(x, y, z, r) {
    _m.compose(_p.set(x, y + 0.08, z), _q.identity(), _s.set(r, 1, r));
    this.decals.setMatrixAt(this.decalNext, _m); this.decalNext = (this.decalNext + 1) % 120;
    this.decals.instanceMatrix.needsUpdate = true;
  }
  flash(x, y, z, peak, dur) {
    const L = this.lights[this.lightNext]; this.lightNext = (this.lightNext + 1) % this.lights.length;
    L.l.position.set(x, y, z); L.t = dur; L.dur = dur; L.peak = peak;
  }
  text(x, y, z, str, cls = '') {
    const f = this.floats[this.floatNext]; this.floatNext = (this.floatNext + 1) % this.floats.length;
    f.pos.set(x, y, z); f.t = 1.8; f.el.textContent = str; f.el.className = 'floater ' + cls;
  }
  mark(x, y, z, color) {
    this.marker.position.set(x, y + 0.2, z); this.marker.material.color.set(color); this.marker.visible = true; this.markerT = 0.7;
  }

  // ----- composite effects -----
  muzzle(p, dx, dz, s) {
    for (let i = 0; i < (s > 1 ? 6 : 2); i++) this.fire.emit(p.x + dx * i * 0.25 * s, p.y, p.z + dz * i * 0.25 * s, dx * 3, rand(0.5), dz * 3, 0.07 + s * 0.03, 0.5 * s, 1.6 * s, 1, 0.75, 0.35, 0.9);
    if (s > 1) {
      for (let i = 0; i < 9; i++) this.smoke.emit(p.x, p.y, p.z, dx * rand(2, 9) + rand(-1.5, 1.5), rand(0.2, 1.6), dz * rand(2, 9) + rand(-1.5, 1.5), rand(1.2, 2.4), 1.2, 4.5, 0.72, 0.7, 0.66, 0.4, -0.3, 1.6);
      this.flash(p.x, p.y + 0.5, p.z, 900 * s, 0.09);
    }
  }
  dust(x, y, z, s = 1) {
    this.smoke.emit(x + rand(-0.6, 0.6), y + 0.3, z + rand(-0.6, 0.6), rand(-0.6, 0.6), rand(0.4, 1.2), rand(-0.6, 0.6), rand(1.4, 2.6), 1.2 * s, 3.8 * s, 0.6, 0.53, 0.4, 0.26, -0.2, 0.8);
  }
  dirt(x, y, z, s = 1) {
    for (let i = 0; i < 7 * s; i++) this.smoke.emit(x, y + 0.1, z, rand(-2, 2) * s, rand(2, 6) * s, rand(-2, 2) * s, rand(0.5, 1), 0.35, 0.9, 0.36, 0.29, 0.2, 0.9, 12, 0.5);
    this.smoke.emit(x, y + 0.3, z, 0, 1, 0, 1.1, 0.8 * s, 2.4 * s, 0.55, 0.48, 0.38, 0.4, 0, 1);
  }
  sparks(x, y, z, n = 10) {
    for (let i = 0; i < n; i++) this.fire.emit(x, y, z, rand(-7, 7), rand(1, 9), rand(-7, 7), rand(0.25, 0.6), 0.28, 0.08, 1, 0.8, 0.4, 1, 16, 0.5);
    this.flash(x, y + 0.5, z, 500, 0.08);
  }
  debris(x, y, z, hex) {
    _c.set(hex);
    for (let i = 0; i < 10; i++) this.smoke.emit(x + rand(-1, 1), y, z + rand(-1, 1), rand(-3, 3), rand(2, 6), rand(-3, 3), rand(0.6, 1.1), 0.5, 0.3, _c.r, _c.g, _c.b, 1, 14, 0.4);
    this.dust(x, y, z, 1.4);
  }
  blood(x, y, z) {
    for (let i = 0; i < 4; i++) this.smoke.emit(x, y, z, rand(-1.2, 1.2), rand(0.5, 2.2), rand(-1.2, 1.2), 0.4, 0.22, 0.35, 0.4, 0.04, 0.03, 0.8, 9, 0);
  }
  explosion(x, y, z, s = 1) {
    this.flash(x, y + 1.5, z, 2600 * s, 0.22);
    for (let i = 0; i < 7 * s; i++) this.fire.emit(x + rand(-0.6, 0.6) * s, y + rand(0.2, 1.2) * s, z + rand(-0.6, 0.6) * s, rand(-2, 2) * s, rand(1, 5) * s, rand(-2, 2) * s, rand(0.25, 0.5), 1.4 * s, 4.2 * s, 1, rand(0.5, 0.75), 0.2, 0.9, 0, 1.5);
    for (let i = 0; i < 12 * s; i++) this.fire.emit(x, y + 0.4, z, rand(-10, 10) * s, rand(4, 14) * s, rand(-10, 10) * s, rand(0.4, 0.9), 0.3, 0.1, 1, 0.75, 0.35, 1, 18, 0.6);
    for (let i = 0; i < 12 * s; i++) this.smoke.emit(x + rand(-1, 1) * s, y + rand(0.3, 1.5), z + rand(-1, 1) * s, rand(-2.5, 2.5) * s, rand(1.5, 5) * s, rand(-2.5, 2.5) * s, rand(2, 4.2), 2 * s, 7 * s, 0.2, 0.18, 0.16, 0.6, -0.4, 1.2);
    for (let i = 0; i < 16 * s; i++) this.smoke.emit(x, y + 0.2, z, rand(-6, 6) * s, rand(5, 13) * s, rand(-6, 6) * s, rand(0.8, 1.5), 0.4, 0.8, 0.33, 0.27, 0.19, 1, 16, 0.3);
    for (let i = 0; i < 6 * s; i++) this.smoke.emit(x, y + 0.3, z, rand(-5, 5) * s, rand(0.2, 1), rand(-5, 5) * s, rand(1.5, 2.6), 1.5 * s, 5 * s, 0.56, 0.5, 0.4, 0.34, 0, 1.6);
  }
  collapse(x, y, z, size) {
    for (let i = 0; i < 46; i++) this.smoke.emit(x + rand(-size, size) * 0.5, y + rand(0.5, 4), z + rand(-size, size) * 0.5, rand(-4, 4), rand(0.5, 3), rand(-4, 4), rand(2.5, 5), 3, 9, 0.62, 0.58, 0.52, 0.55, -0.1, 1);
  }
  burn(x, y, z, s, dt) {
    if (Math.random() < dt * 14) this.fire.emit(x + rand(-0.7, 0.7) * s, y, z + rand(-0.7, 0.7) * s, rand(-0.4, 0.4), rand(1.5, 3.5), rand(-0.4, 0.4), rand(0.35, 0.7), 1.5 * s, 0.4, 1, rand(0.45, 0.7), 0.15, 0.75, 0, 0.5);
    if (Math.random() < dt * 9) this.smoke.emit(x + rand(-0.5, 0.5), y + 1, z + rand(-0.5, 0.5), rand(0.5, 1.6), rand(2.5, 4.5), rand(-0.3, 0.3), rand(3.5, 6.5), 1.6 * s, 7.5 * s, 0.1, 0.1, 0.1, 0.55, -0.15, 0.25);
  }
  smolder(x, y, z, dt) {
    if (Math.random() < dt * 3) this.smoke.emit(x + rand(-0.5, 0.5), y, z + rand(-0.5, 0.5), rand(0.3, 1), rand(1.2, 2.4), rand(-0.2, 0.2), rand(3, 5), 1, 4.5, 0.25, 0.25, 0.25, 0.35, -0.1, 0.25);
  }

  update(dt, camera, h) {
    const scale = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.smoke.mat.uniforms.scale.value = scale; this.fire.mat.uniforms.scale.value = scale;
    this.smoke.update(dt); this.fire.update(dt);
    // tracers
    for (const t of this.tr) {
      if (!t.on) continue;
      if (t.delay > 0) { t.delay -= dt; continue; }
      t.d += t.speed * dt;
      if (t.d >= t.len && !t.arrived) { t.arrived = true; if (t.cb) t.cb(); }
      const head = Math.min(t.d, t.len), tail = Math.max(0, t.d - t.streak);
      if (tail >= t.len) { t.on = false; this.trMesh.setMatrixAt(t.i, ZERO); continue; }
      _d.set(t.bx - t.ax, t.by - t.ay, t.bz - t.az).divideScalar(t.len);
      const mid = (head + tail) / 2;
      _q.setFromUnitVectors(_z, _d);
      _m.compose(_p.set(t.ax + _d.x * mid, t.ay + _d.y * mid, t.az + _d.z * mid), _q, _s.set(t.w, t.w, Math.max(0.2, head - tail)));
      this.trMesh.setMatrixAt(t.i, _m);
    }
    this.trMesh.instanceMatrix.needsUpdate = true;
    // arcs
    for (const a of this.arcs) {
      if (!a.on) continue;
      a.t += dt; const s = Math.min(1, a.t / a.T);
      a.mesh.position.set(a.ax + (a.bx - a.ax) * s, a.ay + (a.by - a.ay) * s + a.h * 4 * s * (1 - s), a.az + (a.bz - a.az) * s);
      if (s >= 1) { a.on = false; a.mesh.visible = false; if (a.cb) a.cb(); }
    }
    for (const L of this.lights) { if (L.t > 0) { L.t -= dt; L.l.intensity = L.peak * Math.max(0, L.t / L.dur); } else L.l.intensity = 0; }
    if (this.markerT > 0) { this.markerT -= dt; const k = this.markerT / 0.7; this.marker.scale.setScalar(1 + (1 - k) * 2.2); this.marker.material.opacity = k; if (this.markerT <= 0) this.marker.visible = false; }
    // floating text
    const w = window.innerWidth, hh = window.innerHeight;
    for (const f of this.floats) {
      if (f.t <= 0) { if (f.el.style.display !== 'none') f.el.style.display = 'none'; continue; }
      f.t -= dt; f.pos.y += dt * 1.6;
      _p.copy(f.pos).project(camera);
      if (_p.z > 1) { f.el.style.display = 'none'; continue; }
      f.el.style.display = 'block'; f.el.style.opacity = Math.min(1, f.t * 1.5);
      f.el.style.transform = `translate(${((_p.x + 1) / 2) * w}px, ${((1 - _p.y) / 2) * hh}px) translate(-50%,-50%)`;
    }
  }
}
