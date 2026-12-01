// Procedural low-poly models. Everything is built from primitives and merged
// into vertex-coloured geometries so each unit costs only a few draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FACTIONS } from './config.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
const HP = Math.PI / 2;

function triGeo(v) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
  g.computeVertexNormals();
  return g;
}
function wedgeGeo(w, h, d) { // full height at z=-d/2, zero at z=+d/2, base at y=0
  const x = w / 2, z = d / 2;
  const A = [-x, 0, -z], B = [x, 0, -z], C = [-x, h, -z], D = [x, h, -z], E = [-x, 0, z], F = [x, 0, z];
  return triGeo([].concat(A, C, D, A, D, B, A, B, F, A, F, E, C, E, F, C, F, D, A, E, C, B, D, F));
}
function gableGeo(w, h, d) { // ridge along x, base at y=0
  const x = w / 2, z = d / 2;
  const A = [-x, 0, -z], B = [x, 0, -z], C = [x, 0, z], D = [-x, 0, z], E = [-x, h, 0], F = [x, h, 0];
  return triGeo([].concat(A, E, F, A, F, B, D, C, F, D, F, E, A, D, E, B, F, C));
}

export class Builder {
  constructor() { this.parts = []; }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (geo.index) geo = geo.toNonIndexed();
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _m.compose(_p, _q, _s);
    geo.applyMatrix4(_m);
    const c = new THREE.Color(color), n = geo.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
    if (geo.attributes.uv) geo.deleteAttribute('uv');
    this.parts.push(geo);
    return this;
  }
  box(w, h, d, color, x, y, z, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  cyl(r1, r2, h, color, x, y, z, rx, ry, rz, seg = 10) { return this.add(new THREE.CylinderGeometry(r1, r2, h, seg), color, x, y, z, rx, ry, rz); }
  cylS(r1, r2, h, sx, sz, color, x, y, z, seg = 10) { const g = new THREE.CylinderGeometry(r1, r2, h, seg); g.scale(sx, 1, sz); return this.add(g, color, x, y, z); }
  sph(r, color, x, y, z, sx = 1, sy = 1, sz = 1) { const g = new THREE.SphereGeometry(r, 8, 6); g.scale(sx, sy, sz); return this.add(g, color, x, y, z); }
  cone(r, h, color, x, y, z, seg = 7) { return this.add(new THREE.ConeGeometry(r, h, seg), color, x, y, z); }
  ico(r, color, x, y, z, sy = 1) { const g = new THREE.IcosahedronGeometry(r, 0); g.scale(1, sy, 1); return this.add(g, color, x, y, z); }
  wedge(w, h, d, color, x, y, z, rx, ry, rz) { return this.add(wedgeGeo(w, h, d), color, x, y, z, rx, ry, rz); }
  gable(w, h, d, color, x, y, z, rx, ry, rz) { return this.add(gableGeo(w, h, d), color, x, y, z, rx, ry, rz); }
  build() { return mergeGeometries(this.parts); }
}

export const MAT = {
  unit: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.12, side: THREE.DoubleSide }),
  soldier: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
  wreck: new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x3a322c, roughness: 1, metalness: 0, side: THREE.DoubleSide }),
  prop: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }),
  ring: new THREE.MeshBasicMaterial({ color: 0x86ff6a, transparent: true, opacity: 0.85, depthTest: false }),
  ringDC: new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.95, depthTest: false }),
};

const STEEL = 0x2c2c2a, RUBBER = 0x1c1c1b;

function mesh(geo, mat = MAT.unit) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function barrel(def, b) {
  const g = def.gun;
  b.cyl(g.br, g.br * 1.2, g.bl, STEEL, 0, 0, g.bl / 2, HP, 0, 0, 8);
  b.cyl(g.br * 2.1, g.br * 2.6, 0.5, def.paint, 0, 0, 0.2, HP, 0, 0, 8);
  if (g.brake) b.cyl(g.br * 1.9, g.br * 1.9, 0.34, STEEL, 0, 0, g.bl - 0.2, HP, 0, 0, 8);
}

function buildTracked(def) {
  const { L, W, H, paint, dark } = def;
  const hull = new Builder();
  const th = H * 0.6, tw = W * 0.2, tx = W / 2 - tw / 2, n = def.wheels || 6;
  for (const sx of [-1, 1]) {
    hull.box(tw, 0.12, L * 0.8, STEEL, sx * tx, 0.06, 0);
    hull.box(tw, 0.1, L * 0.86, STEEL, sx * tx, th - 0.05, 0);
    hull.cyl(th * 0.5, th * 0.5, tw, STEEL, sx * tx, th * 0.5, L * 0.43, 0, 0, HP, 10);
    hull.cyl(th * 0.5, th * 0.5, tw, STEEL, sx * tx, th * 0.5, -L * 0.43, 0, 0, HP, 10);
    const wr = Math.min(th * 0.4, (L * 0.8 / n) * 0.48);
    for (let i = 0; i < n; i++) {
      const z = -L * 0.36 + (L * 0.72) * (i / (n - 1));
      hull.cyl(wr, wr, tw * 0.92, dark, sx * (tx + 0.03), wr + 0.1, z, 0, 0, HP, 8);
    }
    hull.box(tw + 0.08, 0.05, L * 0.9, paint, sx * tx, th + 0.03, 0);
    if (def.skirts) hull.box(0.05, th * 0.55, L * 0.72, paint, sx * (W / 2 + 0.03), th * 0.76, -0.1);
  }
  hull.box(W - 2 * tw, th * 0.8, L * 0.88, dark, 0, 0.35 + th * 0.4, 0);
  const uh = H - th, uy = th + uh / 2, uw = W * 0.94;
  if (def.sloped) {
    const mid = L * 0.56, mz = -L * 0.06;
    hull.box(uw, uh, mid, paint, 0, uy, mz);
    hull.wedge(uw, uh, L * 0.25, paint, 0, th, mz + mid / 2 + L * 0.125);
    hull.wedge(uw, uh, L * 0.14, paint, 0, th, mz - mid / 2 - L * 0.07, 0, Math.PI, 0);
  } else {
    hull.box(uw, uh, L * 0.66, paint, 0, uy, -L * 0.04);
    hull.box(W * 0.62, uh * 0.62, L * 0.16, paint, 0, th + uh * 0.31, L * 0.37);
    hull.wedge(W * 0.62, uh * 0.62, L * 0.08, paint, 0, th, L * 0.49);
  }
  // engine deck, exhausts, stowage
  hull.box(uw * 0.7, 0.06, L * 0.2, dark, 0, H + 0.03, -L * 0.28);
  hull.cyl(0.11, 0.11, 0.6, 0x3a2f28, -W * 0.22, th + uh * 0.5, -L * 0.47, HP, 0, 0, 6);
  hull.cyl(0.11, 0.11, 0.6, 0x3a2f28, W * 0.22, th + uh * 0.5, -L * 0.47, HP, 0, 0, 6);
  hull.box(0.5, 0.25, 0.35, 0x4d4636, W * 0.3, H + 0.12, -L * 0.1);

  const root = new THREE.Group(), hullG = new THREE.Group(), turretG = new THREE.Group(), gunG = new THREE.Group();
  const tb = new Builder(), gb = new Builder();
  let hasTurret = false;
  if (def.turret) {
    hasTurret = true;
    const t = def.turret;
    if (t.shape === 'box') {
      tb.box(t.w, t.h, t.l * 0.8, paint, 0, t.h / 2, -t.l * 0.05);
      tb.box(t.w * 0.72, t.h * 0.9, t.l * 0.22, paint, 0, t.h * 0.47, t.l * 0.42);
      tb.box(t.w * 0.75, t.h * 0.6, 0.5, dark, 0, t.h * 0.45, -t.l * 0.62);
    } else {
      tb.cylS(t.w * 0.42, t.w * 0.5, t.h, 1, t.l / t.w, paint, 0, t.h / 2, 0, 10);
      tb.box(t.w * 0.55, t.h * 0.75, 0.35, paint, 0, t.h * 0.5, t.l * 0.46);
    }
    tb.cyl(0.3, 0.33, 0.24, dark, -t.w * 0.2, t.h + 0.1, -t.l * 0.18, 0, 0, 0, 8);
    tb.box(0.4, 0.04, 0.4, dark, t.w * 0.2, t.h + 0.02, -t.l * 0.1);
    turretG.position.set(0, H, t.z);
    gunG.position.set(0, t.h * 0.5, t.l * 0.5);
  } else {
    const c = def.casemate;
    hull.box(W * 0.88, c.h, c.l, paint, 0, H + c.h / 2, c.z);
    hull.wedge(W * 0.88, c.h, 0.5, paint, 0, H, c.z - c.l / 2 - 0.25, 0, Math.PI, 0);
    hull.cyl(0.28, 0.3, 0.2, dark, -W * 0.22, H + c.h + 0.1, c.z - c.l * 0.2, 0, 0, 0, 8);
    tb.box(0.75, 0.55, 0.45, paint, 0, 0, 0);
    turretG.position.set(0, H + c.h * 0.42, c.z + c.l / 2 + 0.1);
    gunG.position.set(0, 0, 0.15);
  }
  barrel(def, gb);
  hullG.add(mesh(hull.build()));
  turretG.add(mesh(tb.build()));
  gunG.add(mesh(gb.build()));
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, def.gun.bl + 0.2); gunG.add(muzzle);
  turretG.add(gunG); hullG.add(turretG); root.add(hullG);
  return { root, hullG, turretG, gunG, muzzle, hasTurret };
}

function buildCar(def) {
  const { L, W, H, paint, dark } = def;
  const hull = new Builder();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    hull.cyl(0.46, 0.46, 0.3, RUBBER, sx * (W / 2 - 0.15), 0.46, sz * L * 0.3, 0, 0, HP, 10);
    hull.cyl(0.22, 0.22, 0.32, dark, sx * (W / 2 - 0.15), 0.46, sz * L * 0.3, 0, 0, HP, 6);
  }
  hull.box(W * 0.62, 0.5, L * 0.86, dark, 0, 0.68, 0);
  hull.box(W * 0.86, 0.55, L * 0.36, paint, 0, 1.1, -0.1);
  hull.wedge(W * 0.86, 0.55, L * 0.28, paint, 0, 0.83, -0.1 + L * 0.18 + L * 0.14);
  hull.wedge(W * 0.86, 0.55, L * 0.22, paint, 0, 0.83, -0.1 - L * 0.18 - L * 0.11, 0, Math.PI, 0);
  hull.box(W * 0.98, 0.05, L * 0.2, paint, 0, 0.95, L * 0.3);
  hull.box(W * 0.98, 0.05, L * 0.2, paint, 0, 0.95, -L * 0.3);
  const root = new THREE.Group(), hullG = new THREE.Group(), turretG = new THREE.Group(), gunG = new THREE.Group();
  const tb = new Builder(), gb = new Builder();
  tb.cyl(0.6, 0.78, 0.42, paint, 0, 0.21, 0, 0, 0, 0, 8);
  tb.cyl(0.5, 0.5, 0.03, dark, 0, 0.43, 0, 0, 0, 0, 8);
  barrel(def, gb);
  turretG.position.set(0, H, 0); gunG.position.set(0, 0.25, 0.45);
  hullG.add(mesh(hull.build())); turretG.add(mesh(tb.build())); gunG.add(mesh(gb.build()));
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, def.gun.bl + 0.1); gunG.add(muzzle);
  turretG.add(gunG); hullG.add(turretG); root.add(hullG);
  return { root, hullG, turretG, gunG, muzzle, hasTurret: true };
}

function buildGun(def) {
  const { paint, dark } = def;
  const hull = new Builder();
  for (const sx of [-1, 1]) {
    hull.cyl(0.52, 0.52, 0.18, RUBBER, sx * 0.88, 0.52, 0, 0, 0, HP, 10);
    hull.cyl(0.25, 0.25, 0.2, dark, sx * 0.88, 0.52, 0, 0, 0, HP, 6);
    hull.box(0.13, 0.13, 2.7, dark, sx * 0.5, 0.28, -1.45, 0.1, sx * -0.2, 0);
    hull.box(0.3, 0.3, 0.08, dark, sx * 0.78, 0.12, -2.75);
  }
  hull.box(1.6, 0.14, 0.2, dark, 0, 0.52, 0);
  hull.box(1.75, 0.95, 0.06, paint, 0, 1.08, 0.32, -0.28, 0, 0);
  hull.box(0.5, 0.6, 0.06, paint, -0.6, 0.55, 0.36);
  hull.box(0.5, 0.6, 0.06, paint, 0.6, 0.55, 0.36);
  const root = new THREE.Group(), hullG = new THREE.Group(), turretG = new THREE.Group(), gunG = new THREE.Group();
  const tb = new Builder(), gb = new Builder();
  tb.box(0.3, 0.32, 1.0, dark, 0, 0, -0.4);
  tb.box(0.4, 0.2, 0.6, paint, 0, -0.2, 0);
  barrel(def, gb);
  turretG.position.set(0, 0.98, 0.15); gunG.position.set(0, 0, 0.1);
  hullG.add(mesh(hull.build())); turretG.add(mesh(tb.build())); gunG.add(mesh(gb.build()));
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, def.gun.bl + 0.2); gunG.add(muzzle);
  turretG.add(gunG); hullG.add(turretG); root.add(hullG);
  return { root, hullG, turretG, gunG, muzzle, hasTurret: false };
}

export function buildVehicleModel(def) {
  if (def.cls === 'gun') return buildGun(def);
  if (def.cls === 'car') return buildCar(def);
  return buildTracked(def);
}

// ---------- soldiers ----------
const soldierCache = new Map();
const SKIN = 0xc79a73, WOOD = 0x4a3421, GUNMETAL = 0x242426, BOOT = 0x1d1a16;
export const HIP = 0.86;

function soldierGeos(facKey, wKey) {
  const key = facKey + wKey;
  if (soldierCache.has(key)) return soldierCache.get(key);
  const f = FACTIONS[facKey];
  const b = new Builder();
  b.box(0.44, 0.58, 0.26, f.uniform, 0, 0.29, 0);
  b.box(0.46, 0.07, 0.28, BOOT, 0, 0.04, 0);
  b.sph(0.115, SKIN, 0, 0.71, 0.01);
  b.sph(0.13, f.helmet, 0, 0.76, 0, 1.15, 0.75, 1.2);
  b.box(0.11, 0.11, 0.42, f.uniform, 0.25, 0.42, 0.17, 0.5, -0.35, 0);
  b.box(0.11, 0.11, 0.42, f.uniform, -0.25, 0.42, 0.17, 0.5, 0.35, 0);
  b.box(0.3, 0.3, 0.14, f.pack, 0, 0.36, -0.2);
  switch (wKey) {
    case 'rifle': b.box(0.045, 0.07, 1.05, WOOD, -0.06, 0.36, 0.34); b.box(0.03, 0.03, 0.3, GUNMETAL, -0.06, 0.38, 0.95); break;
    case 'smg': b.box(0.05, 0.08, 0.62, GUNMETAL, -0.06, 0.36, 0.34); b.box(0.04, 0.2, 0.05, GUNMETAL, -0.06, 0.24, 0.4); break;
    case 'lmg': b.box(0.06, 0.09, 1.15, GUNMETAL, -0.06, 0.36, 0.38); b.box(0.2, 0.03, 0.2, GUNMETAL, -0.06, 0.42, 0.45); break;
    case 'hmg': b.box(0.1, 0.13, 1.2, GUNMETAL, 0, 0.3, 0.6); b.box(0.04, 0.4, 0.04, GUNMETAL, 0.18, 0.1, 0.7, 0, 0, 0.5); b.box(0.04, 0.4, 0.04, GUNMETAL, -0.18, 0.1, 0.7, 0, 0, -0.5); b.box(0.24, 0.2, 0.1, f.helmet, 0, 0.38, 0.75); break;
    case 'atrifle': b.box(0.05, 0.07, 1.9, GUNMETAL, -0.06, 0.36, 0.7); b.box(0.04, 0.25, 0.04, GUNMETAL, -0.06, 0.22, 1.2); break;
    case 'schreck': b.cyl(0.06, 0.06, 1.5, 0x4f5146, -0.22, 0.6, 0.1, HP, 0, 0, 6); b.box(0.3, 0.26, 0.03, 0x4f5146, -0.22, 0.62, 0.45); break;
    case 'mortar': b.cyl(0.06, 0.06, 1.0, GUNMETAL, 0, 0.35, 0.65, 0.6, 0, 0, 6); b.box(0.35, 0.05, 0.35, GUNMETAL, 0, -0.05, 0.4); break;
  }
  const body = b.build();
  const lb = new Builder();
  lb.box(0.16, 0.62, 0.18, new THREE.Color(f.uniform).multiplyScalar(0.82).getHex(), 0, -0.31, 0);
  lb.box(0.17, 0.24, 0.21, BOOT, 0, -0.74, 0.015);
  const leg = lb.build();
  const out = { body, leg };
  soldierCache.set(key, out);
  return out;
}

const ringGeoS = new THREE.RingGeometry(0.5, 0.64, 14).rotateX(-HP);

export function buildSoldierModel(facKey, wKey) {
  const g = soldierGeos(facKey, wKey);
  const root = new THREE.Group(), pose = new THREE.Group();
  const body = new THREE.Mesh(g.body, MAT.soldier); body.position.y = HIP; body.castShadow = true;
  const legL = new THREE.Mesh(g.leg, MAT.soldier); legL.position.set(0.11, HIP, 0); legL.castShadow = true;
  const legR = new THREE.Mesh(g.leg, MAT.soldier); legR.position.set(-0.11, HIP, 0); legR.castShadow = true;
  pose.add(body, legL, legR); root.add(pose);
  const ring = new THREE.Mesh(ringGeoS, MAT.ring); ring.position.y = 0.12; ring.visible = false; ring.renderOrder = 5;
  root.add(ring);
  return { root, pose, body, legL, legR, ring };
}

export function crewFigure(facKey) {
  const g = soldierGeos(facKey, 'none');
  const m = new THREE.Mesh(g.body, MAT.soldier); m.castShadow = true;
  return m;
}

export function vehicleRing(r) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.22, 28).rotateX(-HP), MAT.ring);
  m.position.y = 0.25; m.visible = false; m.renderOrder = 5;
  return m;
}

// ---------- unit icon sprites ----------
export function makeIcon(text, friendly) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: false, transparent: true });
  const sprite = new THREE.Sprite(mat); sprite.scale.set(0.06, 0.03, 1); sprite.renderOrder = 10;
  const api = {
    sprite, last: '',
    draw(sub, frac, sel) {
      const key = sub + '|' + frac.toFixed(2) + '|' + sel;
      if (key === api.last) return; api.last = key;
      ctx.clearRect(0, 0, 128, 64);
      ctx.fillStyle = friendly ? 'rgba(28,48,30,0.82)' : 'rgba(78,24,20,0.82)';
      ctx.strokeStyle = sel ? '#ffffff' : friendly ? '#9fe870' : '#ff806c';
      ctx.lineWidth = sel ? 5 : 3;
      ctx.beginPath(); ctx.roundRect(4, 6, 120, 52, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f2ead2'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 22px Arial, sans-serif';
      ctx.fillText(text, 64, 26);
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(14, 42, 100, 8);
      ctx.fillStyle = frac > 0.5 ? '#9fe870' : frac > 0.25 ? '#ffd24a' : '#ff6a55';
      ctx.fillRect(14, 42, 100 * Math.max(0, Math.min(1, frac)), 8);
      if (sub) { ctx.fillStyle = '#f2ead2'; ctx.font = 'bold 13px Arial'; ctx.textAlign = 'right'; ctx.fillText(sub, 120, 14); }
      tex.needsUpdate = true;
    },
  };
  return api;
}

// ---------- props ----------
export function houseGeo(w, d, h, wall, roof) {
  const b = new Builder();
  b.box(w, h + 2, d, wall, 0, h / 2 - 1, 0);
  b.gable(w + 0.8, Math.min(w, d) * 0.42, d + 0.8, roof, 0, h, 0);
  b.box(0.9, 1.9, 0.12, 0x3a2a1c, w * 0.15, 0.95, d / 2 + 0.03);
  const nw = Math.max(1, Math.floor(w / 3.2));
  for (let i = 0; i < nw; i++) {
    const x = -w / 2 + (i + 0.5) * (w / nw);
    if (Math.abs(x - w * 0.15) > 1) b.box(0.8, 0.9, 0.1, 0x1b2126, x, h * 0.58, d / 2 + 0.03);
    b.box(0.8, 0.9, 0.1, 0x1b2126, x, h * 0.58, -d / 2 - 0.03);
  }
  b.box(0.1, 0.9, 0.8, 0x1b2126, w / 2 + 0.03, h * 0.58, 0);
  b.box(0.1, 0.9, 0.8, 0x1b2126, -w / 2 - 0.03, h * 0.58, 0);
  b.box(0.6, 1.6, 0.6, 0x6b4a3a, -w * 0.25, h + 1.2, 0.6);
  return b.build();
}

export function rubbleGeo(w, d, wall) {
  const b = new Builder();
  const r = (a, c) => a + Math.random() * (c - a);
  for (let i = 0; i < 14; i++) {
    const s = r(0.8, 2.4);
    b.box(s, r(0.3, 1.1), r(0.8, 2.2), i % 3 ? wall : 0x4a4038, r(-w / 2, w / 2), r(0.1, 0.5), r(-d / 2, d / 2), r(-0.3, 0.3), r(0, 3), r(-0.3, 0.3));
  }
  b.box(0.4, r(1.5, 2.6), r(2, w * 0.6), wall, -w / 2 + 0.2, 1, r(-1, 1));
  b.box(r(2, w * 0.5), r(1.2, 2.2), 0.4, wall, r(-1, 1), 0.8, -d / 2 + 0.2);
  return b.build();
}

export function treeGeos() {
  const con = new Builder();
  con.cyl(0.14, 0.22, 1.8, 0x4b3a28, 0, 0.9, 0, 0, 0, 0, 5);
  con.cone(1.7, 3.0, 0x2f4a2a, 0, 3.0);
  con.cone(1.3, 2.6, 0x35522e, 0, 4.7);
  con.cone(0.85, 2.1, 0x3b5a32, 0, 6.2);
  const dec = new Builder();
  dec.cyl(0.16, 0.26, 2.6, 0x55432e, 0, 1.3, 0, 0, 0, 0, 5);
  dec.ico(2.1, 0x55702f, 0, 4.0, 0, 0.85);
  dec.ico(1.4, 0x637d38, 0.9, 5.0, 0.4, 0.9);
  dec.ico(1.3, 0x4c672b, -0.8, 4.6, -0.5, 0.9);
  return [con.build(), dec.build()];
}

export function barrierGeos() {
  const sand = new Builder();
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - (r === 2 ? 1 : 0); i++) {
    sand.box(0.72, 0.28, 0.42, r % 2 ? 0x9a8a62 : 0x8d7d58, -1.1 + i * 0.75 + (r % 2) * 0.36, 0.14 + r * 0.27, 0, 0, (i - r) * 0.07, 0);
  }
  const wall = new Builder();
  for (let i = 0; i < 6; i++) wall.box(0.52, 0.5 + (i % 3) * 0.06, 0.5, i % 2 ? 0x7d7a72 : 0x6c6962, -1.25 + i * 0.5, 0.45, 0);
  wall.box(3, 0.4, 0.45, 0x74716a, 0, 0.2, 0);
  const fence = new Builder();
  fence.box(0.12, 1.2, 0.12, 0x5a4630, -1.4, 0.6, 0);
  fence.box(0.12, 1.2, 0.12, 0x5a4630, 1.4, 0.6, 0);
  fence.box(3, 0.1, 0.05, 0x6b5438, 0, 0.95, 0);
  fence.box(3, 0.1, 0.05, 0x6b5438, 0, 0.55, 0);
  const hay = new Builder();
  hay.cylS(1.1, 1.7, 1.9, 1, 1, 0xb89a4a, 0, 0.95, 0, 9);
  hay.cone(1.15, 0.8, 0xc4a655, 0, 2.3, 0, 9);
  return { sand: sand.build(), wall: wall.build(), fence: fence.build(), hay: hay.build() };
}

export function flagModel() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 9, 6), new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 0.8 }));
  pole.position.y = 4.5; pole.castShadow = true; g.add(pole);
  const mat = new THREE.MeshBasicMaterial({ color: 0xcccccc, side: THREE.DoubleSide });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.7, 6, 1), mat);
  flag.position.set(1.45, 8, 0); g.add(flag);
  return { group: g, flag, mat };
}
