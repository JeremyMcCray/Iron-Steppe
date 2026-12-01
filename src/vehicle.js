// Tanks, assault guns, armoured cars and towed guns: driving, turret, gunnery, armour.
import { G, HALF, rand, clamp, wrap, turnToward, dist, lerp } from './state.js';
import { WEAPONS } from './config.js';
import { buildVehicleModel, vehicleRing, makeIcon, crewFigure, MAT } from './models.js';
import { smallArms, fireShell } from './combat.js';

export class Vehicle {
  constructor(team, def, x, z, heading) {
    this.isVehicle = true; this.team = team; this.def = def; this.name = def.name;
    this.x = x; this.z = z; this.y = G.world.heightAt(x, z); this.heading = heading; this.v = 0;
    this.hp = def.hp; this.crew = def.crew; this.alive = true; this.selected = false;
    this.trackT = 0; this.engineDead = false; this.gunDisabled = false; this.burnT = 0; this.smokeT = 0;
    this.reload = 1.5; this.mgCool = 1; this.scan = rand(0.4); this.target = null; this.mgTarget = null;
    this.ammoType = 'AP'; this.ammoSel = 'AP'; this.recoil = 0; this.turretYaw = 0; this.idleT = 0; this.stillT = 9;
    this.path = null; this.pi = 0; this.faceDir = null; this.finalFacing = null; this.attackTarget = null; this.atkT = 0; this.manual = null;
    this.spotted = false; this.lastSeen = -99; this.firedAt = -99; this.sight = 108; this.eyeH = def.cls === 'gun' ? 1.3 : 2.3;
    this.radius = Math.max(def.L, def.W) * 0.48; this.inForest = false; this.pitch = 0; this.roll = 0;
    this.tracked = def.cls === 'tank' || def.cls === 'td';
    const m = (this.model = buildVehicleModel(def));
    this.hasTurret = m.hasTurret; this.gunZ = m.gunG.position.z;
    this.ring = vehicleRing(this.radius + 0.6); m.root.add(this.ring);
    this.crewFigs = [];
    if (def.cls === 'gun') {
      const fac = G.teams[team].faction;
      for (const [fx, fz, ry] of [[-0.75, -0.9, 0.2], [0.75, -1.0, -0.2], [0.2, -2.1, 0], [-0.9, -2.4, 0.4]]) {
        const f = crewFigure(fac); f.position.set(fx, 0.5, fz); f.rotation.set(0.25, ry, 0); m.hullG.add(f); this.crewFigs.push(f);
      }
    }
    m.root.position.set(x, this.y, z); m.root.rotation.y = heading;
    G.scene.add(m.root);
    this.icon = makeIcon(def.short, team === 0); G.scene.add(this.icon.sprite);
    G.vehicles.push(this); G.units.push(this);
  }
  conceal() {
    let c = this.def.cls === 'gun' ? 0.6 : 1.15;
    if (this.inForest) c *= 0.8;
    if (Math.abs(this.v) > 1) c *= 1.1;
    if (G.time - this.firedAt < 4) c *= 1.45;
    return c;
  }
  get immobile() { return this.trackT > 0 || this.engineDead; }
  get moving() { return !!this.path || Math.abs(this.v) > 0.5; }
  setSelected(v) { this.selected = v; this.ring.visible = v && this.alive; }
  setRingMat(dc) { this.ring.material = dc ? MAT.ringDC : MAT.ring; }

  moveTo(x, z, facing, keepTarget) {
    if (!keepTarget) this.attackTarget = null;
    this.path = G.nav.findPath(this.x, this.z, x, z); this.pi = 1;
    this.finalFacing = facing === undefined ? null : facing; this.faceDir = null;
  }
  face(a) { this.faceDir = a; }
  attack(t) { this.attackTarget = t; this.atkT = 0; }
  stop() { this.path = null; this.attackTarget = null; this.faceDir = null; }

  // ---------- per-frame ----------
  update(dt) {
    const def = this.def, m = this.model, world = G.world;
    if (!this.alive) { this.updateWreck(dt); return; }
    if (this.trackT > 0) { this.trackT -= dt; if (this.trackT <= 0 && this.team === 0) G.ui.log(`${def.short}: track repaired`, 'info'); }
    if (this.burnT > 0) {
      this.burnT -= dt; G.fx.burn(this.x, this.y + def.H, this.z - 0.5, 0.8, dt);
      if (this.burnT <= 0) { this.destroy(true, null); return; }
    }

    // --- orders ---
    const at = this.attackTarget;
    if (at && !this.manual) {
      if (!at.alive) this.attackTarget = null;
      else {
        this.atkT -= dt;
        if (this.atkT <= 0) {
          this.atkT = 2;
          const d = dist(this.x, this.z, at.x, at.z), r = def.gun.range * 0.85;
          const clear = d <= r && world.los(this.x, this.y + this.eyeH, this.z, at.x, at.y + 1.2, at.z);
          if (clear) { this.path = null; if (!this.hasTurret) this.faceDir = Math.atan2(at.x - this.x, at.z - this.z); }
          else if (!this.immobile) { const k = Math.max(0.15, (d - r * 0.7) / d); this.moveTo(this.x + (at.x - this.x) * k, this.z + (at.z - this.z) * k, null, true); this.finalFacing = Math.atan2(at.x - this.x, at.z - this.z); }
        }
      }
    }

    // --- driving ---
    let throttle = 0, steer = 0, halted = false;
    if (this.manual) { throttle = this.manual.t; steer = this.manual.s; this.path = null; this.faceDir = null; }
    else if (this.path) {
      const wp = this.path[this.pi];
      if (!wp) { this.path = null; }
      else {
        const dx = wp.x - this.x, dz = wp.z - this.z, d = Math.hypot(dx, dz), last = this.pi === this.path.length - 1;
        if (d < (last ? 1.6 : 4.5)) {
          if (++this.pi >= this.path.length) { this.path = null; this.faceDir = this.finalFacing; this.finalFacing = null; }
        } else {
          let want = Math.atan2(dx, dz), rev = false;
          if (last && d < 26 && Math.abs(wrap(want - this.heading)) > 2.1 && this.tracked) { rev = true; want = wrap(want + Math.PI); }
          const diff = wrap(want - this.heading), a = Math.abs(diff);
          steer = clamp(diff * 2.5, -1, 1);
          throttle = a < 0.4 ? 1 : a < 1.0 ? 0.4 : this.tracked ? 0 : 0.25;
          if (last) throttle *= clamp(d / 9, 0.3, 1);
          if (rev) throttle = -throttle;
          // AI tanks halt to duel other armour
          if (this.team === 1 && this.target && this.target.isVehicle && this.tracked) { throttle = 0; steer = 0; halted = true; }
        }
      }
    } else if (this.faceDir !== null) {
      const diff = wrap(this.faceDir - this.heading);
      if (Math.abs(diff) < 0.03) this.faceDir = null; else steer = clamp(diff * 3, -1, 1);
    }
    if (this.immobile || this.crew < 1) { throttle = 0; steer = 0; }
    const maxV = throttle >= 0 ? def.speed : def.speed * 0.5;
    const tv = throttle * maxV, acc = def.speed * (Math.abs(tv) < Math.abs(this.v) ? 1.6 : 0.45);
    this.v += clamp(tv - this.v, -acc * dt, acc * dt);
    if (this.immobile) this.v *= Math.max(0, 1 - dt * 4);
    const turnK = this.tracked || def.cls === 'gun' ? (1 - 0.35 * Math.min(1, Math.abs(this.v) / def.speed)) : clamp(Math.abs(this.v) / 3, 0.25, 1);
    this.heading = wrap(this.heading + steer * def.turn * turnK * dt);
    const sn = Math.sin(this.heading), cs = Math.cos(this.heading);
    if (Math.abs(this.v) > 0.01) {
      const nx = this.x + sn * this.v * dt, nz = this.z + cs * this.v * dt;
      const fx = nx + sn * def.L * 0.4 * Math.sign(this.v), fz = nz + cs * def.L * 0.4 * Math.sign(this.v);
      if (world.insideBuilding(fx, fz, 0.8)) this.v = 0;
      else { this.x = clamp(nx, -HALF + 3, HALF - 3); this.z = clamp(nz, -HALF + 3, HALF - 3); }
    }
    // push apart from other vehicles and wrecks
    for (const o of G.vehicles) {
      if (o === this) continue;
      const dx = this.x - o.x, dz = this.z - o.z, rs = this.radius + o.radius, d2 = dx * dx + dz * dz;
      if (d2 < rs * rs && d2 > 0.0001) {
        const d = Math.sqrt(d2), k = (rs - d) / d * (o.alive && !o.immobile && o.def.cls !== 'gun' ? 0.5 : 1) * Math.min(1, dt * 6);
        this.x += dx * k; this.z += dz * k; this.v *= 1 - Math.min(1, dt * 2);
      }
    }
    const spd = Math.abs(this.v);
    this.stillT = spd > 0.3 ? 0 : this.stillT + dt;
    if (spd > 0.5) {
      if (def.cls !== 'gun' && world.crushAt(this.x + sn * def.L * 0.3 * Math.sign(this.v), this.z + cs * def.L * 0.3 * Math.sign(this.v), def.W * 0.5 + 0.2, this.v > 0 ? this.heading : this.heading + Math.PI)) this.v *= 0.8;
      if (def.cls !== 'gun' && Math.random() < dt * spd * 1.6) G.fx.dust(this.x - sn * def.L * 0.45, this.y, this.z - cs * def.L * 0.45, 1 + spd * 0.08);
    }
    // sit on the terrain
    this.y = world.heightAt(this.x, this.z);
    const hl = def.L * 0.4, hw = def.W * 0.4;
    const pitch = Math.atan2(world.heightAt(this.x + sn * hl, this.z + cs * hl) - world.heightAt(this.x - sn * hl, this.z - cs * hl), hl * 2);
    const roll = Math.atan2(world.heightAt(this.x + cs * hw, this.z - sn * hw) - world.heightAt(this.x - cs * hw, this.z + sn * hw), hw * 2);
    this.pitch = lerp(this.pitch, pitch, Math.min(1, dt * 5)); this.roll = lerp(this.roll, roll, Math.min(1, dt * 5));

    // --- gunnery ---
    this.scan -= dt;
    if (this.scan <= 0) { this.scan = 0.4; this.inForest = world.inForest(this.x, this.z); if (!this.manual) this.acquire(); }
    let t = this.target;
    if (t && (!t.alive || !t.spotted)) t = this.target = null;
    const aim = this.manual ? this.manual.aim : t;
    let aligned = false, aimD = 0;
    const trav = def.traverse || 0;
    if (aim) {
      this.idleT = 0;
      const want = Math.atan2(aim.x - this.x, aim.z - this.z), rel = wrap(want - this.heading);
      aimD = dist(this.x, this.z, aim.x, aim.z);
      if (this.hasTurret) {
        this.turretYaw = turnToward(this.turretYaw, rel, def.tTurn * dt);
        aligned = Math.abs(wrap(rel - this.turretYaw)) < 0.03;
      } else {
        if (Math.abs(rel) > trav * 0.8 && (!this.path || halted) && !this.immobile && (!this.manual || (!this.manual.t && !this.manual.s))) {
          this.heading = turnToward(this.heading, want, def.turn * dt * 0.9); this.stillT = Math.min(this.stillT, 1);
        }
        this.turretYaw = turnToward(this.turretYaw, clamp(rel, -trav, trav), 0.5 * dt);
        aligned = Math.abs(rel - this.turretYaw) < 0.03;
      }
    } else {
      this.idleT += dt;
      if (this.idleT > 3) this.turretYaw = turnToward(this.turretYaw, 0, (def.tTurn || 0.4) * 0.6 * dt);
    }
    this.reload -= dt;
    const canShoot = !this.gunDisabled && this.crew >= 1 && this.reload <= 0 && aligned && (def.cls !== 'gun' || this.stillT > 1.2);
    if (canShoot) {
      if (this.manual) { if (this.manual.fire) this.fireMain(aim, null); }
      else if (t && !this.holdFire && aimD <= def.gun.range + 5 && (!t.isSoldier || aimD > 14)) this.fireMain({ x: t.x, y: t.y + (t.isVehicle ? Math.min(1.3, t.def.H * 0.8) : 0.4), z: t.z }, t);
    }
    if (def.mg) {
      this.mgCool -= dt;
      if (this.mgCool <= 0 && this.crew >= 2) {
        let mt = this.mgTarget;
        if (this.manual) {
          mt = null;
          if (this.manual.mg && aim) { let bd = 4; for (const s of G.soldiers) if (s.alive && s.team !== this.team && s.spotted) { const d = dist(s.x, s.z, aim.x, aim.z); if (d < bd) { bd = d; mt = s; } } if (!mt) this.mgSpray(aim); }
        }
        if (mt && mt.alive && (mt.spotted || this.manual) && !this.holdFire) {
          const rel = wrap(Math.atan2(mt.x - this.x, mt.z - this.z) - this.heading);
          const coax = this.hasTurret && Math.abs(wrap(rel - this.turretYaw)) < 0.3, hullMg = this.tracked && Math.abs(rel) < 0.55;
          if (coax || hullMg) {
            const a = this.heading + (coax ? this.turretYaw : 0);
            const from = { x: this.x + Math.sin(a) * def.L * 0.35, y: this.y + def.H + (coax ? 0.4 : -0.3), z: this.z + Math.cos(a) * def.L * 0.35 };
            smallArms(this, from, mt, WEAPONS.vmg, spd > 1 ? 0.5 : 1);
            this.mgCool = rand(1.0, 1.5); this.firedAt = G.time;
          }
        }
      }
    }

    // --- model ---
    this.recoil = Math.max(0, this.recoil - dt * 3.5);
    m.root.position.set(this.x, this.y, this.z); m.root.rotation.y = this.heading;
    m.hullG.rotation.x = -this.pitch - this.recoil * 0.03 * Math.cos(this.turretYaw); m.hullG.rotation.z = this.roll;
    m.turretG.rotation.y = this.turretYaw;
    m.gunG.position.z = this.gunZ - this.recoil * 0.45;
    const visible = this.team === 0 || this.spotted;
    this.icon.sprite.visible = visible && G.showIcons;
    if (visible) { this.icon.sprite.position.set(this.x, this.y + def.H + 3, this.z); this.icon.draw(this.immobile ? '!' : '', this.hp / def.hp, this.selected); }
  }

  acquire() {
    const g = this.def.gun, world = G.world, forced = this.attackTarget;
    let best = null, bs = 1e9;
    const ex = this.x, ey = this.y + this.eyeH, ez = this.z;
    for (const v of G.vehicles) {
      if (!v.alive || v.team === this.team || !v.spotted) continue;
      const d = dist(ex, ez, v.x, v.z); if (d > g.range) continue;
      let sc = d - (v === forced ? 500 : 0) - (v.def.gun.pen > this.def.armor.f ? 40 : 0) + (v.def.cls === 'gun' ? -15 : 0);
      if (sc < bs && world.los(ex, ey, ez, v.x, v.y + 1.4, v.z)) { bs = sc; best = v; }
    }
    let inf = null, md = 1e9;
    for (const s of G.soldiers) {
      if (!s.alive || s.team === this.team || !s.spotted) continue;
      const d = dist(ex, ez, s.x, s.z); if (d > g.range) continue;
      const sc = d - (s.squad === forced ? 500 : 0) - (s.w.pen ? 25 : 0);
      if (sc < md && world.los(ex, ey, ez, s.x, s.y + 0.8, s.z)) { md = sc; inf = s; }
    }
    this.mgTarget = inf && dist(ex, ez, inf.x, inf.z) <= WEAPONS.vmg.range ? inf : null;
    if (!best || (forced && forced.isSquad && inf && inf.squad === forced)) best = inf || best;
    this.target = best;
    this.ammoType = best && best.isVehicle && best.def.cls !== 'gun' ? 'AP' : 'HE';
  }

  fireMain(aim, tgt) {
    const def = this.def, g = def.gun, m = this.model;
    this.reload = g.reload * (this.crew < def.crew ? 1 + 0.25 * (def.crew - this.crew) : 1);
    this.firedAt = G.time; this.recoil = 1;
    const mp = m.muzzle.getWorldPosition(G.tmpV);
    const from = { x: mp.x, y: mp.y, z: mp.z };
    const d = dist(this.x, this.z, aim.x, aim.z);
    let err = d * 0.011;
    if (Math.abs(this.v) > 1) err *= 3.2;
    if (tgt && tgt.moving) err *= 1.5;
    if (this.manual) err *= 0.55;
    const type = this.manual ? this.ammoSel : this.ammoType;
    const to = { x: aim.x + rand(-err, err), y: aim.y, z: aim.z + rand(-err, err) };
    fireShell({ shooter: this, team: this.team, from, to, type, cal: g.cal, pen: type === 'AP' ? g.pen : g.cal * 0.28, dmg: g.cal * 2, he: type === 'HE' ? g.he : null, speed: 270 });
    const a = this.heading + this.turretYaw;
    G.fx.muzzle(from, Math.sin(a), Math.cos(a), g.cal >= 37 ? 1.2 + g.cal / 80 : 0.8);
    if (g.cal >= 37) for (let i = 0; i < 6; i++) G.fx.dust(this.x + rand(-3, 3), this.y, this.z + rand(-3, 3), 1.5);
    G.audio.play(g.cal >= 37 ? 'cannon' : 'atr', this.x, this.z, 0.7 + g.cal / 200);
  }
  mgSpray(aim) {
    const a = this.heading + this.turretYaw, def = this.def;
    const from = { x: this.x + Math.sin(a) * def.L * 0.35, y: this.y + def.H + 0.4, z: this.z + Math.cos(a) * def.L * 0.35 };
    for (let i = 0; i < 6; i++) G.fx.tracer(from, { x: aim.x + rand(-1.5, 1.5), y: aim.y + 0.2, z: aim.z + rand(-1.5, 1.5) }, { delay: i * 0.07, speed: 480 });
    G.audio.play('mg', this.x, this.z, 1, 6); this.mgCool = 1.1; this.firedAt = G.time;
    for (const s of G.soldiers) if (s.alive && s.team !== this.team && dist(s.x, s.z, aim.x, aim.z) < 6) s.supp = Math.min(100, s.supp + 25);
  }

  // ---------- damage ----------
  takeHit(shell, dx, dz, p) {
    const def = this.def, A = def.armor, fx = G.fx, mine = this.team === 0;
    if (def.cls === 'gun') { fx.sparks(p.x, p.y, p.z, 12); this.hp -= shell.dmg; this.crew -= 1; if (this.hp <= 0) this.destroy(false, shell.shooter); else this.checkCrew(shell.shooter); return; }
    const turretHit = this.hasTurret && A.tf && Math.random() < 0.38;
    const base = turretHit ? this.heading + this.turretYaw : this.heading;
    const rel = Math.abs(wrap(Math.atan2(-dx, -dz) - base));
    let armor, inc, side = false;
    if (shell.top) { armor = Math.min(A.r, 30); inc = 0; }
    else if (rel < 0.87) { armor = turretHit ? A.tf : A.f; inc = rel; }
    else if (rel > 2.27) { armor = turretHit ? A.tr : A.r; inc = Math.PI - rel; }
    else { armor = turretHit ? A.ts : A.s; inc = Math.abs(Math.PI / 2 - rel); side = true; }
    const eff = armor / Math.max(0.34, Math.cos(inc));
    const pen = shell.pen * rand(0.88, 1.1);
    this.lastHitFrom = shell.shooter;
    if (pen < eff) {
      fx.sparks(p.x, p.y, p.z, 14);
      G.audio.play('ricochet', p.x, p.z, 1);
      let msg = inc > 0.95 ? 'RICOCHET' : 'NO PENETRATION';
      if (!turretHit && shell.cal >= 37 && this.tracked && Math.random() < (side ? 0.3 : 0.12)) { this.trackT = 28; msg = 'TRACK HIT'; if (mine) G.ui.log(`${def.short}: track broken`, 'bad'); }
      fx.text(p.x, p.y + 2.5, p.z, msg, mine ? 'bad' : 'warn');
      return false;
    }
    G.audio.play('pen', p.x, p.z, 1);
    fx.sparks(p.x, p.y, p.z, 20);
    for (let i = 0; i < 6; i++) fx.dust(p.x, p.y + 1, p.z, 1.6);
    this.hp -= shell.dmg * rand(0.7, 1.3);
    const r = Math.random();
    let msg = 'PENETRATION';
    if (r < 0.13) { fx.text(p.x, p.y + 2.5, p.z, 'AMMO RACK', mine ? 'bad' : 'good'); this.destroy(true, shell.shooter); return true; }
    if (r < 0.38) { this.crew -= Math.random() < 0.4 ? 2 : 1; msg = 'CREW HIT'; }
    else if (r < 0.52 && !turretHit) { this.engineDead = true; msg = 'ENGINE DESTROYED'; if (Math.random() < 0.45) this.burnT = rand(4, 9); }
    else if (r < 0.64 && turretHit) { this.gunDisabled = true; msg = 'GUN KNOCKED OUT'; }
    else if (r < 0.74) { this.burnT = this.burnT || rand(5, 10); msg = 'FIRE'; }
    fx.text(p.x, p.y + 2.5, p.z, msg, mine ? 'bad' : 'good');
    if (this.hp <= 0) this.destroy(Math.random() < 0.45, shell.shooter);
    else this.checkCrew(shell.shooter);
    return true;
  }
  crewHit(shooter) {
    if (this.def.cls !== 'gun') return;
    const rel = Math.abs(wrap(Math.atan2(shooter.x - this.x, shooter.z - this.z) - this.heading));
    if (rel < 0.8 && Math.random() < 0.65) { G.fx.sparks(this.x, this.y + 1, this.z, 3); return; }
    this.crew--; this.checkCrew(shooter);
  }
  checkCrew(attacker) {
    while (this.crewFigs.length > Math.max(0, this.crew)) { const f = this.crewFigs.pop(); f.parent.remove(f); }
    if (this.crew <= (this.def.cls === 'gun' ? 0 : 1)) this.destroy(false, attacker, true);
  }
  destroy(blowUp, attacker, abandoned) {
    if (!this.alive) return;
    const def = this.def, m = this.model, fx = G.fx;
    this.alive = false; this.path = null; this.target = null; this.v = 0; this.manual = null;
    m.root.traverse((o) => { if (o.isMesh && o.material === MAT.unit) o.material = MAT.wreck; });
    for (const f of this.crewFigs) f.parent.remove(f);
    this.ring.visible = false; G.scene.remove(this.icon.sprite);
    m.root.visible = true;
    this.burnT = blowUp ? rand(30, 55) : abandoned ? 0 : rand(8, 20);
    this.smokeT = 120;
    if (blowUp) {
      fx.explosion(this.x, this.y + 1.2, this.z, 1.7); G.audio.play('explosion', this.x, this.z, 1.3);
      G.world.addCrater(this.x, this.z, 1.5);
      if (this.hasTurret && def.cls === 'tank') this.toss = { vy: rand(7, 11), vx: rand(-2, 2), vz: rand(-2, 2), rx: rand(-3, 3), rz: rand(-3, 3), y0: m.turretG.position.y, t: 0 };
    } else if (!abandoned) { fx.explosion(this.x, this.y + 1, this.z, 0.8); G.audio.play('explosion', this.x, this.z, 0.8); }
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + this.heading; G.world.addCover(this.x + Math.cos(a) * (this.radius + 0.6), this.z + Math.sin(a) * (this.radius + 0.6), this.x, this.z, 0.4, false); }
    G.ui.log(`${def.name} ${abandoned ? 'knocked out' : 'destroyed'}`, this.team === 0 ? 'bad' : 'good');
    G.onCasualty(this.team, def.pop, def.crew, def.pop * 1.2);
    G.onUnitLost(this);
  }
  updateWreck(dt) {
    const m = this.model, def = this.def;
    if (this.toss) {
      const t = this.toss, g = m.turretG; t.t += dt; t.vy -= 20 * dt;
      g.position.x += t.vx * dt; g.position.z += t.vz * dt; g.position.y += t.vy * dt;
      g.rotation.x += t.rx * dt; g.rotation.z += t.rz * dt;
      if (t.t > 0.3 && g.position.y <= t.y0 - 0.1) { g.position.y = t.y0 - 0.1; g.rotation.x = rand(-0.3, 0.3); g.rotation.z = rand(-0.3, 0.3); this.toss = null; G.fx.sparks(this.x, this.y + 2, this.z, 10); }
    }
    if (this.burnT > 0) { this.burnT -= dt; G.fx.burn(this.x, this.y + def.H * 0.8, this.z, def.cls === 'gun' ? 0.5 : 1.2, dt); }
    else if (this.smokeT > 0) { this.smokeT -= dt; G.fx.smolder(this.x, this.y + def.H, this.z, dt); }
  }
}
