// Terrain, map layout, props, cover, line of sight.
import * as THREE from 'three';
import { G, WORLD, HALF, rand, clamp, segOBB, pointInOBB } from './state.js';
import { MAT, houseGeo, rubbleGeo, treeGeos, barrierGeos, flagModel } from './models.js';
import { RULES } from './config.js';

const SIZE = WORLD + 240;       // rendered terrain is larger than the playable area
const TEX = 2048;
const GC = 8, GN = WORLD / GC;  // spatial hash for trees / barriers / cover

const ROADS = [
  [[-20, -340], [-20, -240], [-10, -150], [15, -60], [0, 0], [-15, 70], [10, 150], [0, 240], [0, 340]],
  [[-340, 25], [-240, 20], [-140, 35], [-60, 10], [0, 0], [70, -15], [150, 5], [240, -10], [340, -12]],
  [[-130, 110], [-80, 90], [-15, 70]],
  [[130, -110], [80, -70], [15, -60]],
];

export const POINT_DEFS = [
  { id: 'A', name: 'Sawmill', x: -130, z: 110, owner: 0 },
  { id: 'B', name: 'Orchard Farm', x: 125, z: 125, owner: 0 },
  { id: 'C', name: 'Village', x: 0, z: 0, owner: -1 },
  { id: 'D', name: 'Hill 112', x: -120, z: -130, owner: 1 },
  { id: 'E', name: 'Kolkhoz', x: 130, z: -110, owner: 1 },
];

const WHITE = 0xcfc6ae, OCHRE = 0xb8a47a, TIMBER = 0x7a6248, BRICK = 0x8a4d3c, GREY = 0x77756e;
const THATCH = 0x8a7a4a, TILE = 0x8a4a38, SLATE = 0x4d4640;
const HOUSES = [
  [-22, -18, 10, 7, 3.4, 0.2, WHITE, THATCH], [26, -27, 11, 8, 3.6, -0.1, OCHRE, TILE], [30, 15, 9, 7, 3.3, 1.5, WHITE, THATCH],
  [-28, 21, 10, 8, 3.5, 1.4, TIMBER, SLATE], [-50, -9, 9, 7, 3.2, 0.1, WHITE, TILE], [52, -31, 10, 7, 3.4, 0, OCHRE, THATCH],
  [8, 39, 11, 8, 3.6, 0.1, WHITE, TILE], [-12, -49, 10, 7, 3.3, 0.15, TIMBER, THATCH], [46, 41, 9, 7, 3.2, 0.8, WHITE, SLATE],
  [-58, 34, 12, 8, 5.2, 0.05, BRICK, SLATE],
  [-138, 99, 15, 8, 4.2, 0.3, TIMBER, SLATE], [-119, 124, 8, 6, 3, -0.2, TIMBER, THATCH],
  [133, 117, 11, 8, 3.6, 0.1, WHITE, TILE], [111, 139, 14, 9, 4.6, 1.2, BRICK, SLATE],
  [-117, -127, 6, 5, 2.4, 0.4, GREY, SLATE],
  [121, -119, 16, 9, 4.6, 0.2, BRICK, SLATE], [145, -100, 12, 8, 4, 1.4, WHITE, TILE], [127, -91, 9, 7, 3.2, 0.1, OCHRE, THATCH],
];
const FORESTS = [
  [-175, 20, 52, 85], [-92, -62, 34, 40], [92, 72, 30, 34], [172, -32, 44, 62], [60, -165, 40, 52], [-42, 172, 40, 52],
  [192, 152, 34, 36], [-190, -172, 38, 46], [-200, 172, 36, 40], [200, -192, 32, 32], [-150, 150, 24, 22], [70, 190, 26, 24],
  [-60, -190, 28, 26], [185, 70, 22, 16],
];
const FIELDS = [
  [72, 110, 62, 46, 0.2, 'wheat'], [165, 95, 46, 60, -0.1, 'plow'], [-72, 60, 50, 44, 0.3, 'green'], [-80, -120, 40, 52, -0.2, 'wheat'],
  [70, -110, 48, 44, 0.15, 'plow'], [180, -120, 40, 56, 0.1, 'wheat'], [-170, -80, 44, 50, 0.05, 'green'], [20, 205, 70, 40, 0, 'plow'],
  [-10, -215, 80, 36, 0.05, 'wheat'],
];
const BARRIERS = [
  ['sand', -142, 94, -124, 92], ['sand', -146, 97, -146, 106], ['sand', 114, 108, 134, 106], ['sand', 140, 110, 140, 120],
  ['sand', -130, -112, -110, -114], ['sand', -134, -116, -136, -126], ['sand', 120, -92, 140, -90], ['sand', 116, -96, 114, -106],
  ['sand', -8, 66, 6, 68], ['sand', 4, -64, 20, -62],
  ['wall', -42, 30, -18, 32], ['wall', 16, -40, 40, -42], ['wall', 38, 22, 38, 46], ['wall', -36, -28, -36, -10], ['wall', 60, -20, 60, -40],
  ['wall', 108, -128, 108, -104], ['wall', 111, -131, 135, -133], ['wall', -66, 22, -66, 44],
  ['fence', 100, 150, 100, 126], ['fence', 103, 153, 127, 153], ['fence', 142, 128, 150, 108], ['fence', -20, 50, 0, 52], ['fence', 20, 28, 22, 50],
  ['fence', -60, -20, -42, -22], ['fence', -110, 130, -126, 134], ['fence', 40, 100, 100, 88], ['fence', -100, 40, -96, 80],
];
const HAY = [[66, 100], [84, 118], [58, 124], [92, 96], [-84, -108], [-70, -132], [176, -104], [190, -132], [118, 150], [-64, 66], [150, 132], [-160, -70]];

export class World {
  constructor(scene, nav) {
    this.scene = scene; this.nav = nav;
    this.buildings = []; this.trees = []; this.barriers = []; this.craters = [];
    this.treeGrid = Array.from({ length: GN * GN }, () => []);
    this.barGrid = Array.from({ length: GN * GN }, () => []);
    this.coverGrid = Array.from({ length: GN * GN }, () => []);
    this.forest = new Uint8Array(nav.N * nav.N);
    this.points = [];
  }

  heightAt(x, z) {
    let h = 4.5 * Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.013 + 0.5) + 2.6 * Math.sin(x * 0.027 + z * 0.019 + 2.0) + 1.2 * Math.sin(z * 0.052 - x * 0.037);
    const f = clamp((Math.hypot(x, z) - 25) / 90, 0, 1);
    h *= 0.25 + 0.75 * f * f * (3 - 2 * f);
    const dx = x + 120, dz = z + 130;
    h += 7 * Math.exp(-(dx * dx + dz * dz) / 3528);
    return h;
  }

  gi(x, z) { return clamp(Math.floor((z + HALF) / GC), 0, GN - 1) * GN + clamp(Math.floor((x + HALF) / GC), 0, GN - 1); }

  roadDist(x, z) {
    let best = 1e9;
    for (const r of ROADS) for (let i = 0; i < r.length - 1; i++) {
      const ax = r[i][0], az = r[i][1], bx = r[i + 1][0], bz = r[i + 1][1];
      const vx = bx - ax, vz = bz - az;
      const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
      const d = Math.hypot(x - ax - vx * t, z - az - vz * t);
      if (d < best) best = d;
    }
    return best;
  }

  build() {
    this.buildTerrain();
    this.buildHouses();
    this.buildTrees();
    this.buildBarriers();
    this.buildPoints();
    this.rebuildNav();
  }

  // ---------- terrain ----------
  buildTerrain() {
    const c = document.createElement('canvas'); c.width = c.height = TEX;
    const ctx = c.getContext('2d');
    const P = (v) => (v + SIZE / 2) / SIZE * TEX, sc = TEX / SIZE;
    ctx.fillStyle = '#7b7f47'; ctx.fillRect(0, 0, TEX, TEX);
    for (let i = 0; i < 5200; i++) {
      ctx.fillStyle = `hsla(${rand(46, 96)},${rand(22, 46)}%,${rand(24, 44)}%,${rand(0.03, 0.1)})`;
      ctx.beginPath(); ctx.arc(rand(TEX), rand(TEX), rand(8, 70), 0, 7); ctx.fill();
    }
    for (const [x, z, w, d, rot, type] of FIELDS) {
      ctx.save(); ctx.translate(P(x), P(z)); ctx.rotate(-rot);
      const W = w * sc, D = d * sc;
      ctx.fillStyle = type === 'wheat' ? '#b39a4c' : type === 'plow' ? '#6b553a' : '#667a3a';
      ctx.fillRect(-W / 2, -D / 2, W, D);
      ctx.strokeStyle = type === 'wheat' ? 'rgba(150,125,55,0.7)' : type === 'plow' ? 'rgba(70,52,34,0.8)' : 'rgba(80,100,45,0.7)';
      ctx.lineWidth = 1.6;
      for (let s = -W / 2 + 2; s < W / 2; s += 4.5) { ctx.beginPath(); ctx.moveTo(s, -D / 2); ctx.lineTo(s + rand(-1, 1), D / 2); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(60,70,35,0.6)'; ctx.lineWidth = 3; ctx.strokeRect(-W / 2, -D / 2, W, D);
      ctx.restore();
    }
    for (const [x, z, r] of FORESTS) for (let i = 0; i < 26; i++) {
      const a = rand(7), q = Math.sqrt(Math.random()) * r;
      ctx.fillStyle = `rgba(${40 + rand(20) | 0},${58 + rand(20) | 0},${30 + rand(10) | 0},0.16)`;
      ctx.beginPath(); ctx.arc(P(x + Math.cos(a) * q), P(z + Math.sin(a) * q), rand(12, 40), 0, 7); ctx.fill();
    }
    const dirt = (x, z, r, a) => {
      const g = ctx.createRadialGradient(P(x), P(z), 0, P(x), P(z), r * sc);
      g.addColorStop(0, `rgba(122,102,70,${a})`); g.addColorStop(1, 'rgba(122,102,70,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(P(x), P(z), r * sc, 0, 7); ctx.fill();
    };
    for (const h of HOUSES) dirt(h[0], h[1], h[2] * 1.3, 0.75);
    for (const p of POINT_DEFS) dirt(p.x, p.z, 16, 0.5);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const stroke = (style, width) => {
      ctx.strokeStyle = style; ctx.lineWidth = width;
      for (const r of ROADS) { ctx.beginPath(); r.forEach((p, i) => (i ? ctx.lineTo(P(p[0]), P(p[1])) : ctx.moveTo(P(p[0]), P(p[1])))); ctx.stroke(); }
    };
    stroke('rgba(110,92,62,0.55)', 9 * sc); stroke('#8d7852', 6 * sc); stroke('#9c8760', 3.6 * sc);
    ctx.setLineDash([14, 9]); stroke('rgba(110,92,62,0.6)', 0.9 * sc); ctx.setLineDash([]);
    const img = ctx.getImageData(0, 0, TEX, TEX), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 22; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.8; }
    ctx.putImageData(img, 0, 0);
    this.texCanvas = c;

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, 180, 180); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, this.heightAt(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 }));
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.terrain = mesh;
    // far skirt so the horizon is never empty
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x74783f }));
    skirt.position.y = -9; this.scene.add(skirt);
  }
  mapPx(v) { return (v + SIZE / 2) / SIZE * TEX; }

  // ---------- buildings ----------
  buildHouses() {
    for (const [x, z, w, d, h, rot, wall, roof] of HOUSES) {
      const mesh = new THREE.Mesh(houseGeo(w, d, h, wall, roof), MAT.prop);
      mesh.position.set(x, this.heightAt(x, z), z); mesh.rotation.y = rot;
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh);
      const b = { x, z, w, d, h, rot, wall, hp: 260 + w * d * 3, alive: true, mesh, spots: [] };
      this.buildings.push(b);
      // cover along the walls
      const c = Math.cos(rot), s = Math.sin(rot);
      const put = (lx, lz, nx, nz) => {
        const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
        const ox = x + (lx - nx) * c + (lz - nz) * s, oz = z - (lx - nx) * s + (lz - nz) * c;
        b.spots.push(this.addCover(wx, wz, ox, oz, 0.3, false));
      };
      for (let lx = -w / 2 + 1; lx <= w / 2 - 1; lx += 2.5) { put(lx, d / 2 + 1, 0, 1); put(lx, -d / 2 - 1, 0, -1); }
      for (let lz = -d / 2 + 1; lz <= d / 2 - 1; lz += 2.5) { put(w / 2 + 1, lz, 1, 0); put(-w / 2 - 1, lz, -1, 0); }
    }
  }
  insideBuilding(x, z, m = 0) {
    for (const b of this.buildings) {
      if (!b.alive) continue;
      if (Math.abs(x - b.x) + Math.abs(z - b.z) > b.w + b.d + m * 2) continue;
      if (pointInOBB(x, z, b.x, b.z, b.rot, b.w / 2 + m, b.d / 2 + m)) return b;
    }
    return null;
  }
  rebuildNav() {
    const n = this.nav;
    for (let iz = 0; iz < n.N; iz++) for (let ix = 0; ix < n.N; ix++) {
      n.blocked[iz * n.N + ix] = this.insideBuilding(n.cc(ix), n.cc(iz), 2.3) ? 1 : 0;
    }
  }
  damageBuilding(b, dmg) {
    if (!b.alive) return;
    b.hp -= dmg;
    if (b.hp > 0) return;
    b.alive = false;
    b.mesh.geometry = rubbleGeo(b.w, b.d, b.wall);
    for (const s of b.spots) s.dead = true;
    for (let i = 0; i < 5; i++) this.addCover(b.x + rand(-b.w / 2, b.w / 2), b.z + rand(-b.d / 2, b.d / 2), 0, 0, 0.45, true);
    this.rebuildNav();
    G.fx.collapse(b.x, this.heightAt(b.x, b.z), b.z, Math.max(b.w, b.d));
    G.audio.play('explosion', b.x, b.z, 1.2);
  }

  // ---------- trees ----------
  buildTrees() {
    const list = [];
    const ok = (x, z) => this.roadDist(x, z) > 6 && !this.insideBuilding(x, z, 5) && POINT_DEFS.every((p) => Math.hypot(p.x - x, p.z - z) > 9);
    for (const [fx, fz, r, n] of FORESTS) for (let i = 0; i < n; i++) {
      const a = rand(7), q = Math.sqrt(Math.random()) * r, x = fx + Math.cos(a) * q, z = fz + Math.sin(a) * q;
      if (Math.abs(x) > HALF - 3 || Math.abs(z) > HALF - 3 || !ok(x, z)) continue;
      list.push({ x, z, type: Math.random() < (fz < 0 ? 0.7 : 0.35) ? 0 : 1, deco: false });
    }
    for (let i = 0; i < 90; i++) { // scattered singles
      const x = rand(-HALF + 5, HALF - 5), z = rand(-HALF + 5, HALF - 5);
      if (ok(x, z) && Math.abs(z) < HALF - 30) list.push({ x, z, type: 1, deco: false });
    }
    for (const [hx, hz] of [[125, 125], [140, 140], [112, 118]]) for (let i = 0; i < 5; i++) { // orchard rows
      const x = hx + 16 + i * 5, z = hz + 22 + (hx % 7);
      if (ok(x, z)) list.push({ x, z, type: 1, deco: false, small: true });
    }
    for (let i = 0; i < 520; i++) { // backdrop ring outside the playable area
      const a = rand(7), q = rand(HALF + 8, HALF + 110), x = Math.cos(a) * q * 1.15, z = Math.sin(a) * q * 1.15;
      if (Math.abs(x) < HALF + 4 && Math.abs(z) < HALF + 4) continue;
      if (Math.abs(x) > SIZE / 2 - 4 || Math.abs(z) > SIZE / 2 - 4 || this.roadDist(x, z) < 6) continue;
      list.push({ x, z, type: Math.random() < 0.5 ? 0 : 1, deco: true });
    }
    const geos = treeGeos();
    const counts = [list.filter((t) => t.type === 0).length, list.filter((t) => t.type === 1).length];
    this.treeMeshes = geos.map((g, i) => {
      const m = new THREE.InstancedMesh(g, MAT.prop, counts[i]);
      m.castShadow = true; m.receiveShadow = true; this.scene.add(m); return m;
    });
    const idx = [0, 0], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    const fcount = new Uint8Array(this.forest.length), n = this.nav;
    for (const t of list) {
      t.idx = idx[t.type]++; t.alive = true; t.rot = rand(7); t.scale = (t.small ? 0.6 : 1) * rand(0.8, 1.35);
      t.y = this.heightAt(t.x, t.z);
      e.set(0, t.rot, 0); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(t.scale, t.scale, t.scale));
      this.treeMeshes[t.type].setMatrixAt(t.idx, m4);
      const v = rand(0.78, 1.12); col.setRGB(v, v * rand(0.95, 1.05), v * 0.95);
      this.treeMeshes[t.type].setColorAt(t.idx, col);
      if (t.deco) continue;
      this.trees.push(t);
      this.treeGrid[this.gi(t.x, t.z)].push(t);
      t.spots = [];
      for (let k = 0; k < 4; k++) {
        const a = t.rot + k * Math.PI / 2;
        t.spots.push(this.addCover(t.x + Math.cos(a) * 0.95, t.z + Math.sin(a) * 0.95, t.x, t.z, 0.55, false));
      }
      const cx = n.ci(t.x), cz = n.ci(t.z);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, z = cz + dz;
        if (x >= 0 && z >= 0 && x < n.N && z < n.N && fcount[z * n.N + x] < 250) fcount[z * n.N + x]++;
      }
    }
    for (let i = 0; i < fcount.length; i++) this.forest[i] = fcount[i] >= 2 ? 1 : 0;
    for (const m of this.treeMeshes) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  inForest(x, z) { const n = this.nav; return this.forest[n.ci(z) * n.N + n.ci(x)] === 1; }
  fellTree(t, heading) {
    if (!t.alive) return;
    t.alive = false;
    for (const s of t.spots) s.dead = true;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(heading), 0, -Math.sin(heading)), 1.45);
    const m4 = new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y + 0.3, t.z), q, new THREE.Vector3(t.scale, t.scale, t.scale));
    const m = this.treeMeshes[t.type]; m.setMatrixAt(t.idx, m4); m.instanceMatrix.needsUpdate = true;
  }

  // ---------- barriers & hay ----------
  buildBarriers() {
    const geos = barrierGeos();
    const segs = [];
    for (const [type, x1, z1, x2, z2] of BARRIERS) {
      const len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(len / 3));
      const rot = Math.atan2(-(z2 - z1), x2 - x1);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        segs.push({ type, x: x1 + (x2 - x1) * t, z: z1 + (z2 - z1) * t, rot });
      }
    }
    for (const [x, z] of HAY) segs.push({ type: 'hay', x, z, rot: rand(7) });
    this.barMeshes = {};
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    for (const type of ['sand', 'wall', 'fence', 'hay']) {
      const mine = segs.filter((s) => s.type === type);
      const m = new THREE.InstancedMesh(geos[type], MAT.prop, mine.length);
      m.castShadow = true; m.receiveShadow = true; this.scene.add(m); this.barMeshes[type] = m;
      mine.forEach((b, i) => {
        b.idx = i; b.alive = true; b.y = this.heightAt(b.x, b.z); b.spots = [];
        e.set(0, b.rot, 0); q.setFromEuler(e);
        m4.compose(new THREE.Vector3(b.x, b.y, b.z), q, one); m.setMatrixAt(i, m4);
        this.barriers.push(b); this.barGrid[this.gi(b.x, b.z)].push(b);
        const c = Math.cos(b.rot), s = Math.sin(b.rot);
        if (type === 'hay') {
          for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; b.spots.push(this.addCover(b.x + Math.cos(a) * 2.1, b.z + Math.sin(a) * 2.1, b.x, b.z, 0.5, false)); }
        } else {
          const k = type === 'sand' ? 0.3 : type === 'wall' ? 0.35 : 0.72;
          for (const lx of [-0.75, 0.75]) for (const lz of [-0.95, 0.95]) {
            b.spots.push(this.addCover(b.x + lx * c + lz * s, b.z - lx * s + lz * c, b.x + lx * c, b.z - lx * s, k, false));
          }
        }
      });
      m.instanceMatrix.needsUpdate = true;
    }
  }
  // Vehicles flatten trees, fences and walls they drive through.
  crushAt(x, z, r, heading) {
    let hit = false;
    const cx = Math.floor((x + HALF) / GC), cz = Math.floor((z + HALF) / GC);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const gx = cx + dx, gz = cz + dz;
      if (gx < 0 || gz < 0 || gx >= GN || gz >= GN) continue;
      const i = gz * GN + gx;
      for (const t of this.treeGrid[i]) if (t.alive && Math.hypot(t.x - x, t.z - z) < r) { this.fellTree(t, heading); hit = true; }
      for (const b of this.barGrid[i]) if (b.alive && Math.hypot(b.x - x, b.z - z) < r + 0.9) {
        b.alive = false; for (const s of b.spots) s.dead = true;
        const m = this.barMeshes[b.type]; m.setMatrixAt(b.idx, new THREE.Matrix4().makeScale(0, 0, 0)); m.instanceMatrix.needsUpdate = true;
        G.fx.debris(b.x, b.y + 0.5, b.z, b.type === 'hay' ? 0xb89a4a : b.type === 'fence' ? 0x6b5438 : 0x8a8272);
        hit = true;
      }
    }
    return hit;
  }

  // ---------- cover ----------
  addCover(x, z, ox, oz, k, omni) {
    const s = { x, z, ox, oz, k, omni, taken: null, dead: false };
    if (Math.abs(x) < HALF && Math.abs(z) < HALF) this.coverGrid[this.gi(x, z)].push(s);
    return s;
  }
  findCover(x, z, r, fx, fz) {
    let best = null, bs = 1e9;
    const cx = Math.floor((x + HALF) / GC), cz = Math.floor((z + HALF) / GC), cr = Math.ceil(r / GC);
    for (let dz = -cr; dz <= cr; dz++) for (let dx = -cr; dx <= cr; dx++) {
      const gx = cx + dx, gz = cz + dz;
      if (gx < 0 || gz < 0 || gx >= GN || gz >= GN) continue;
      for (const s of this.coverGrid[gz * GN + gx]) {
        if (s.dead || (s.taken && s.taken.alive)) continue;
        const d = Math.hypot(s.x - x, s.z - z);
        if (d > r) continue;
        if (!s.omni) {
          const vx = s.ox - s.x, vz = s.oz - s.z, l = Math.hypot(vx, vz) || 1;
          if ((vx * fx + vz * fz) / l < 0.3) continue;
        }
        const sc = d + s.k * 6;
        if (sc < bs) { bs = sc; best = s; }
      }
    }
    return best;
  }
  addCrater(x, z, r) {
    G.fx.decal(x, this.heightAt(x, z), z, r);
    if (r < 2) return;
    const s = this.addCover(x, z, x, z, 0.55, true);
    this.craters.push(s);
    if (this.craters.length > 40) this.craters.shift().dead = true;
  }

  // ---------- line of sight ----------
  los(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
    if (d < 6) return true;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    for (const b of this.buildings) {
      if (!b.alive) continue;
      if (Math.abs(b.x - mx) > d / 2 + 12 || Math.abs(b.z - mz) > d / 2 + 12) continue;
      if (segOBB(ax, az, bx, bz, b.x, b.z, b.rot, b.w / 2, b.d / 2) !== null) return false;
    }
    const n = Math.ceil(d / 9);
    let wood = 0;
    for (let i = 1; i < n; i++) {
      const t = i / n, x = ax + dx * t, z = az + dz * t;
      if (this.heightAt(x, z) > ay + (by - ay) * t) return false;
      if (i > 2 && i < n - 2 && this.inForest(x, z) && ++wood > 3) return false;
    }
    return true;
  }

  // ---------- capture points ----------
  buildPoints() {
    const R = RULES.captureRadius;
    for (const def of POINT_DEFS) {
      const p = { ...def, prog: def.owner === 0 ? 1 : def.owner === 1 ? -1 : 0, y: this.heightAt(def.x, def.z) };
      const f = flagModel(); f.group.position.set(p.x + 2.5, this.heightAt(p.x + 2.5, p.z + 2.5), p.z + 2.5);
      this.scene.add(f.group); p.flag = f.flag; p.flagMat = f.mat;
      const seg = 72, v = [];
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
        const pt = (a, r) => { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; return [x, this.heightAt(x, z) + 0.18, z]; };
        const A = pt(a0, R - 0.5), B = pt(a0, R), C = pt(a1, R - 0.5), D = pt(a1, R);
        v.push(...A, ...C, ...B, ...B, ...C, ...D);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
      p.ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
      this.scene.add(new THREE.Mesh(g, p.ringMat));
      this.points.push(p);
    }
    G.points = this.points;
  }
}
