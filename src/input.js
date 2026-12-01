// RTS camera, selection, orders and direct control.
import * as THREE from 'three';
import { G, HALF, clamp, lerp, dist } from './state.js';

const _v = new THREE.Vector3(), _ndc = new THREE.Vector2();

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.cam = { tx: -40, tz: 150, yaw: 0, pitch: 0.92, dist: 110 };
    this.keys = {}; this.mouse = { x: innerWidth / 2, y: innerHeight / 2, l: false, r: false, m: false };
    this.drag = null; this.rdrag = null; this.groups = {}; this.lastClick = 0; this.lastGroup = { n: -1, t: 0 };
    this.ray = new THREE.Raycaster();
    this.box = document.getElementById('selbox');
    this.gunmark = document.getElementById('gunmark');
    this.dcSoldier = null; this.followT = 0; this.lastFollow = { x: 0, z: 0 }; this.crouch = false;
    const ag = new THREE.ConeGeometry(1.2, 3.5, 4).rotateX(Math.PI / 2).translate(0, 0, 4);
    this.arrow = new THREE.Mesh(ag, new THREE.MeshBasicMaterial({ color: 0x86ff6a, transparent: true, opacity: 0.8, depthTest: false }));
    this.arrow.visible = false; this.arrow.renderOrder = 6; G.scene.add(this.arrow);

    canvas.addEventListener('mousedown', (e) => this.down(e));
    addEventListener('mousemove', (e) => this.move(e));
    addEventListener('mouseup', (e) => this.up(e));
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.cam.dist = clamp(this.cam.dist * (e.deltaY > 0 ? 1.12 : 0.89), 16, 240); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => this.key(e, true));
    addEventListener('keyup', (e) => this.key(e, false));
    addEventListener('blur', () => { this.keys = {}; this.mouse.l = this.mouse.r = this.mouse.m = false; });
  }

  get active() { return G.started && !G.over; }

  // ---------- helpers ----------
  pickGround(mx, my) {
    _ndc.set((mx / innerWidth) * 2 - 1, -(my / innerHeight) * 2 + 1);
    this.ray.setFromCamera(_ndc, G.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction, w = G.world;
    let prev = 0;
    for (let t = 2; t < 1200; t += t < 250 ? 2 : 8) {
      if (o.y + d.y * t < w.heightAt(o.x + d.x * t, o.z + d.z * t)) {
        let a = prev, b = t;
        for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (o.y + d.y * m < w.heightAt(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
        return { x: o.x + d.x * b, y: o.y + d.y * b, z: o.z + d.z * b };
      }
      prev = t;
    }
    return null;
  }
  screen(x, y, z) {
    _v.set(x, y, z).project(G.camera);
    return { x: (_v.x + 1) / 2 * innerWidth, y: (1 - _v.y) / 2 * innerHeight, ok: _v.z < 1 };
  }
  unitAt(mx, my, team) {
    let best = null, bd = 1e9;
    const ppm = innerHeight / (2 * Math.tan((G.camera.fov * Math.PI) / 360)) / this.cam.dist;
    const test = (u, x, y, z, r) => {
      const s = this.screen(x, y, z); if (!s.ok) return;
      const d = Math.hypot(s.x - mx, s.y - my);
      if (d < r && d < bd) { bd = d; best = u; }
    };
    for (const u of G.units) {
      if (!u.alive || u.team !== team) continue;
      if (u.isVehicle) { if (team === 0 || u.spotted) test(u, u.x, u.y + 1.2, u.z, Math.max(18, u.radius * ppm * 1.15)); }
      else for (const m of u.members) if (m.alive && (team === 0 || m.spotted)) test(u, m.x, m.y + 0.9, m.z, Math.max(14, 1.3 * ppm));
      if (u.icon.sprite.visible) { const p = u.icon.sprite.position; test(u, p.x, p.y, p.z, 26); }
    }
    return best;
  }
  select(list, add) {
    if (!add) { for (const u of G.selection) u.setSelected(false); G.selection.length = 0; }
    for (const u of list) if (u.alive && !G.selection.includes(u)) { G.selection.push(u); u.setSelected(true); }
  }

  // ---------- mouse ----------
  down(e) {
    if (!this.active) return;
    const b = e.button;
    if (b === 0) { this.mouse.l = true; if (!G.dc) this.drag = { x: e.clientX, y: e.clientY, on: false }; }
    else if (b === 2) { this.mouse.r = true; if (!G.dc) this.rdrag = { x: e.clientX, y: e.clientY, p: this.pickGround(e.clientX, e.clientY), on: false }; }
    else if (b === 1) { this.mouse.m = true; e.preventDefault(); }
  }
  move(e) {
    const dx = e.clientX - this.mouse.x, dy = e.clientY - this.mouse.y;
    this.mouse.x = e.clientX; this.mouse.y = e.clientY;
    if (this.mouse.m) { this.cam.yaw -= dx * 0.006; this.cam.pitch = clamp(this.cam.pitch + dy * 0.005, 0.3, 1.5); }
    const d = this.drag;
    if (d) {
      if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) d.on = true;
      if (d.on) {
        const s = this.box.style; s.display = 'block';
        s.left = Math.min(d.x, e.clientX) + 'px'; s.top = Math.min(d.y, e.clientY) + 'px';
        s.width = Math.abs(e.clientX - d.x) + 'px'; s.height = Math.abs(e.clientY - d.y) + 'px';
      }
    }
    const r = this.rdrag;
    if (r && r.p && G.selection.length) {
      if (!r.on && Math.hypot(e.clientX - r.x, e.clientY - r.y) > 14) r.on = true;
      if (r.on) {
        const q = this.pickGround(e.clientX, e.clientY);
        if (q) { r.facing = Math.atan2(q.x - r.p.x, q.z - r.p.z); this.arrow.visible = true; this.arrow.position.set(r.p.x, r.p.y + 0.6, r.p.z); this.arrow.rotation.y = r.facing; }
      }
    }
  }
  up(e) {
    const b = e.button;
    if (b === 1) this.mouse.m = false;
    if (b === 0) {
      this.mouse.l = false;
      const d = this.drag; this.drag = null; this.box.style.display = 'none';
      if (!d || !this.active || G.dc) return;
      const add = e.shiftKey;
      if (d.on) {
        const x0 = Math.min(d.x, e.clientX), x1 = Math.max(d.x, e.clientX), y0 = Math.min(d.y, e.clientY), y1 = Math.max(d.y, e.clientY);
        const inBox = (x, y, z) => { const s = this.screen(x, y, z); return s.ok && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1; };
        const list = G.units.filter((u) => u.alive && u.team === 0 && (u.isVehicle ? inBox(u.x, u.y + 1, u.z) : u.members.some((m) => m.alive && inBox(m.x, m.y + 0.9, m.z))));
        this.select(list, add);
      } else {
        const u = this.unitAt(e.clientX, e.clientY, 0), now = performance.now();
        if (u && now - this.lastClick < 320) {
          this.select(G.units.filter((o) => o.alive && o.team === 0 && o.def === u.def && this.screen(o.x, o.y, o.z).ok && this.onScreen(o)), add);
        } else this.select(u ? [u] : [], add);
        this.lastClick = now;
      }
    }
    if (b === 2) {
      this.mouse.r = false;
      const r = this.rdrag; this.rdrag = null; this.arrow.visible = false;
      if (!r || !this.active || G.dc) return;
      this.order(r.x, r.y, r.p, r.on ? r.facing : undefined, e.shiftKey);
    }
  }
  onScreen(o) { const s = this.screen(o.x, o.y, o.z); return s.x > 0 && s.y > 0 && s.x < innerWidth && s.y < innerHeight; }

  order(mx, my, p, facing) {
    const sel = G.selection.filter((u) => u.alive);
    if (!sel.length) return;
    const enemy = this.unitAt(mx, my, 1);
    if (enemy) {
      for (const u of sel) u.attack(enemy);
      G.fx.mark(enemy.x, enemy.y, enemy.z, 0xff5c4a); G.audio.play('click');
      return;
    }
    if (!p) return;
    this.moveGroup(sel, p.x, p.z, facing);
    G.fx.mark(p.x, p.y, p.z, 0x86ff6a); G.audio.play('click');
  }
  moveGroup(sel, x, z, facing) {
    let cx = 0, cz = 0; for (const u of sel) { cx += u.x; cz += u.z; } cx /= sel.length; cz /= sel.length;
    const dir = facing !== undefined ? facing : Math.atan2(x - cx, z - cz);
    const px = Math.cos(dir), pz = -Math.sin(dir);
    sel.forEach((u, i) => {
      const off = (i - (sel.length - 1) / 2) * (u.isVehicle ? 11 : 13);
      u.moveTo(x + px * off, z + pz * off, facing);
    });
  }

  // ---------- keyboard ----------
  key(e, down) {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    this.keys[k] = down;
    if (!down || !G.started) return;
    if (k === 'Tab' || k === ' ' || k.startsWith('Arrow') || k === 'F1') e.preventDefault();
    if (k === 'Escape') { if (G.ui.helpOpen) G.ui.toggleHelp(); else if (G.dc) this.exitDC(); else this.select([], false); return; }
    if (k === 'F1' || k === '?') { G.ui.toggleHelp(); return; }
    if (k === 'p' || k === ' ') { G.paused = !G.paused; G.ui.setPaused(G.paused); return; }
    if (k === 'g') { G.ui.log(G.toggleShadows() ? 'Shadows on' : 'Shadows off', 'info'); return; }
    if (k === 'm') { G.ui.log(G.audio.toggleMusic() ? 'Music on' : 'Music off', 'info'); return; }
    if (k === 'n') { G.ui.log(G.audio.toggleSfx() ? 'Sound on' : 'Sound off', 'info'); return; }
    if (k === 'i') { G.showIcons = !G.showIcons; return; }
    if (G.over) return;
    if (k === 'f') { if (G.dc) this.exitDC(); else this.enterDC(); return; }
    if (G.dc) {
      if (k === 'r' && G.dc.isVehicle) { G.dc.ammoSel = G.dc.ammoSel === 'AP' ? 'HE' : 'AP'; G.audio.play('click'); }
      if (k === 'c') this.crouch = !this.crouch;
      return;
    }
    if (k === 'x') for (const u of G.selection) u.stop();
    if (k === 'h') { const v = !(G.selection[0] && G.selection[0].holdFire); for (const u of G.selection) u.holdFire = v; if (G.selection.length) G.ui.log(v ? 'Holding fire' : 'Fire at will', 'info'); }
    if (k === 'Home') { this.cam.yaw = 0; this.cam.pitch = 0.92; this.cam.dist = 110; }
    if (/^Digit[0-9]$/.test(e.code)) {
      const n = e.code.slice(5);
      if (e.shiftKey || e.ctrlKey || e.altKey) { this.groups[n] = G.selection.slice(); G.ui.log(`Group ${n} assigned`, 'info'); e.preventDefault(); }
      else if (this.groups[n]) {
        const g = this.groups[n].filter((u) => u.alive);
        this.select(g, false);
        const now = performance.now();
        if (g.length && this.lastGroup.n === n && now - this.lastGroup.t < 350) { this.cam.tx = g[0].x; this.cam.tz = g[0].z; }
        this.lastGroup = { n, t: now };
      }
    }
  }

  // ---------- direct control ----------
  enterDC() {
    const u = G.selection.find((q) => q.alive && q.team === 0);
    if (!u) { G.ui.log('Select a unit first, then press F to take direct control', 'info'); return; }
    this.select([u], false);
    G.dc = u; u.setRingMat(true);
    if (u.isVehicle) u.manual = { t: 0, s: 0, aim: null, fire: false, mg: false };
    else { u.attackTarget = null; this.dcSoldier = null; this.lastFollow = { x: u.x, z: u.z }; }
    this.mouse.l = this.mouse.r = false; this.drag = null; this.rdrag = null; this.box.style.display = 'none';
    G.ui.setDC(u); this.canvas.style.cursor = 'crosshair';
  }
  exitDC() {
    const u = G.dc; if (!u) return;
    G.dc = null; u.setRingMat(false);
    if (u.isVehicle) u.manual = null;
    else { if (this.dcSoldier) this.dcSoldier.manual = null; this.dcSoldier = null; if (u.alive) u.moveTo(u.x, u.z, u.facing); }
    G.ui.setDC(null); this.gunmark.style.display = 'none'; this.canvas.style.cursor = 'default';
  }
  aimPoint() {
    const e = this.unitAt(this.mouse.x, this.mouse.y, 1);
    if (e && e.isVehicle) return { x: e.x, y: e.y + Math.min(1.3, e.def.H * 0.8), z: e.z };
    const p = this.pickGround(this.mouse.x, this.mouse.y);
    if (p) p.y += 0.4;
    return p;
  }
  updateDC(dt) {
    const u = G.dc, k = this.keys, c = this.cam;
    if (!u.alive) { this.exitDC(); return; }
    const aim = this.aimPoint();
    const fwd = (k.w ? 1 : 0) - (k.s ? 1 : 0), side = (k.d ? 1 : 0) - (k.a ? 1 : 0);
    let fx = u.x, fz = u.z;
    if (u.isVehicle) {
      const m = u.manual;
      m.t = fwd; m.s = -side; m.aim = aim || m.aim; m.fire = this.mouse.l; m.mg = this.mouse.r;
      // show where the gun is really pointing
      if (m.aim) {
        const a = u.heading + u.turretYaw, d = dist(u.x, u.z, m.aim.x, m.aim.z);
        const gx = u.x + Math.sin(a) * d, gz = u.z + Math.cos(a) * d, s = this.screen(gx, G.world.heightAt(gx, gz) + 0.5, gz);
        const st = this.gunmark.style; st.display = s.ok ? 'block' : 'none'; st.left = s.x + 'px'; st.top = s.y + 'px';
        this.gunmark.className = u.reload <= 0 && !u.gunDisabled ? 'ready' : '';
      }
    } else {
      const s = u.leader(); if (!s) { this.exitDC(); return; }
      if (this.dcSoldier !== s) { if (this.dcSoldier) this.dcSoldier.manual = null; this.dcSoldier = s; s.manual = { mx: 0, mz: 0, aim: null, fire: false, nade: false, crouch: false }; }
      const m = s.manual, sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
      let mx = -sy * fwd + cy * side, mz = -cy * fwd - sy * side; const l = Math.hypot(mx, mz);
      if (l > 0) { mx /= l; mz /= l; }
      m.mx = mx; m.mz = mz; m.aim = aim || m.aim; m.fire = this.mouse.l; m.nade = this.mouse.r; m.crouch = this.crouch;
      fx = s.x; fz = s.z;
      this.followT -= dt;
      if (this.followT <= 0 && dist(s.x, s.z, this.lastFollow.x, this.lastFollow.z) > 5) {
        this.followT = 1; this.lastFollow = { x: s.x, z: s.z };
        u.moveTo(s.x, s.z, s.heading, false, s);
      }
      this.gunmark.style.display = 'none';
    }
    c.tx = lerp(c.tx, fx, Math.min(1, dt * 5)); c.tz = lerp(c.tz, fz, Math.min(1, dt * 5));
  }

  // ---------- per frame ----------
  update(dt) {
    const c = this.cam, k = this.keys;
    if (this.active) {
      if (k.q) c.yaw += dt * 1.4;
      if (k.e) c.yaw -= dt * 1.4;
      if (G.dc && !G.paused) this.updateDC(dt);
      else if (!G.dc) {
        const f = ((k.w || k.ArrowUp) ? 1 : 0) - ((k.s || k.ArrowDown) ? 1 : 0), r = ((k.d || k.ArrowRight) ? 1 : 0) - ((k.a || k.ArrowLeft) ? 1 : 0);
        const sp = c.dist * 0.95 * dt * (k.Shift ? 2 : 1), sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
        c.tx += (-sy * f + cy * r) * sp; c.tz += (-cy * f - sy * r) * sp;
      }
    }
    c.tx = clamp(c.tx, -HALF, HALF); c.tz = clamp(c.tz, -HALF, HALF);
    const ty = G.world.heightAt(c.tx, c.tz), cp = Math.cos(c.pitch);
    const cam = G.camera;
    cam.position.set(c.tx + Math.sin(c.yaw) * cp * c.dist, ty + Math.sin(c.pitch) * c.dist, c.tz + Math.cos(c.yaw) * cp * c.dist);
    const minY = G.world.heightAt(cam.position.x, cam.position.z) + 3;
    if (cam.position.y < minY) cam.position.y = minY;
    cam.lookAt(c.tx, ty, c.tz);
    if (this.active && !G.dc) this.canvas.style.cursor = G.selection.length && this.unitAt(this.mouse.x, this.mouse.y, 1) ? 'crosshair' : 'default';
  }
}
