// Soldiers and squads: movement, cover, stances, suppression, small-arms and grenades.
import { G, HALF, rand, clamp, wrap, turnToward, dist, lerp } from './state.js';
import { WEAPONS } from './config.js';
import { buildSoldierModel, makeIcon, MAT } from './models.js';
import { smallArms, fireShell, explode } from './combat.js';

const RUN = 4.3;

export class Soldier {
  constructor(squad, wKey, x, z) {
    this.isSoldier = true; this.squad = squad; this.team = squad.team;
    this.wKey = wKey; this.w = WEAPONS[wKey];
    this.x = x; this.z = z; this.y = G.world.heightAt(x, z); this.heading = squad.facing;
    this.hp = 100; this.alive = true; this.stance = 0; this.supp = 0; this.moving = false;
    this.path = null; this.pi = 0; this.cover = null; this.coverGoal = null; this.seekCover = false; this.reCover = rand(2, 5);
    this.cool = rand(0.5, 2); this.scan = rand(0, 0.8); this.gCool = rand(3, 7); this.target = null; this.setupT = 0;
    this.spotted = false; this.lastSeen = -99; this.firedAt = -99; this.sight = 95; this.inForest = false;
    this.manual = null; this.phase = rand(6); this.deadT = 0;
    this.py = 0; this.prx = 0; this.pz = 0; this.brx = 0;
    this.model = buildSoldierModel(squad.facKey, wKey);
    this.model.root.position.set(x, this.y, z);
    G.scene.add(this.model.root);
    G.soldiers.push(this);
  }
  get eyeH() { return this.stance === 2 ? 0.45 : this.stance === 1 ? 1.0 : 1.6; }
  conceal() {
    let c = 1;
    if (this.stance === 2) c *= 0.7;
    if (this.inForest) c *= 0.65;
    if (this.cover && !this.moving) c *= 0.85;
    if (this.moving) c *= 1.1;
    if (G.time - this.firedAt < 3) c *= 1.5;
    return clamp(c, 0.35, 1.4);
  }
  leaveCover() {
    if (this.cover) { this.cover.taken = null; this.cover = null; }
    if (this.coverGoal) { this.coverGoal.taken = null; this.coverGoal = null; }
  }
  setPath(p, seek) { this.leaveCover(); this.path = p; this.pi = 0; this.seekCover = seek; }
  onArrive() {
    if (this.coverGoal) { this.cover = this.coverGoal; this.coverGoal = null; return; }
    if (!this.seekCover) return;
    this.seekCover = false;
    const [fx, fz] = this.squad.threatDir();
    const s = G.world.findCover(this.x, this.z, 9, fx, fz);
    if (s) { s.taken = this; this.coverGoal = s; this.path = [{ x: s.x, z: s.z }]; this.pi = 0; }
  }
  die(attacker) {
    if (!this.alive) return;
    this.alive = false; this.hp = 0; this.manual = null; this.path = null; this.target = null;
    this.leaveCover(); this.deadT = 0; this.fall = Math.random() < 0.5 ? 1.5 : -1.5;
    this.model.ring.visible = false;
    G.fx.blood(this.x, this.y + 1, this.z);
    this.squad.onDeath(this);
    G.onCasualty(this.team, this.squad.def.pop / this.squad.total, 1, 0.7);
  }

  update(dt) {
    const m = this.model, w = this.w, sq = this.squad;
    if (!this.alive) {
      this.deadT += dt;
      this.prx = lerp(this.prx, this.fall, Math.min(1, dt * 7)); this.py = lerp(this.py, 0.14, Math.min(1, dt * 7));
      m.pose.rotation.x = this.prx; m.pose.position.y = this.py;
      if (this.deadT > 40) { G.scene.remove(m.root); return false; }
      return true;
    }
    this.supp = Math.max(0, this.supp - dt * 11);
    const pinned = this.supp > 78;
    let moving = false, speed = 0;
    if (this.manual) {
      const mv = this.manual;
      if (mv.mx || mv.mz) {
        speed = pinned ? 1.2 : RUN;
        const nx = this.x + mv.mx * speed * dt, nz = this.z + mv.mz * speed * dt;
        if (!G.world.insideBuilding(nx, nz, 0.4)) { this.x = clamp(nx, -HALF + 2, HALF - 2); this.z = clamp(nz, -HALF + 2, HALF - 2); }
        moving = true; this.leaveCover();
      }
      if (mv.aim) this.heading = turnToward(this.heading, Math.atan2(mv.aim.x - this.x, mv.aim.z - this.z), dt * 9);
    } else if (this.path) {
      const wp = this.path[this.pi], dx = wp.x - this.x, dz = wp.z - this.z, d = Math.hypot(dx, dz);
      if (d < 0.5) {
        if (++this.pi >= this.path.length) { this.path = null; this.onArrive(); }
      } else {
        speed = pinned ? 1.0 : this.supp > 45 ? 2.4 : (w.setup ? 3.5 : RUN);
        this.heading = turnToward(this.heading, Math.atan2(dx, dz), dt * 9);
        const st = Math.min(d, speed * dt);
        this.x += (dx / d) * st; this.z += (dz / d) * st; moving = true;
      }
    }
    this.moving = moving;
    this.setupT = moving ? 0 : this.setupT + dt;
    this.y = G.world.heightAt(this.x, this.z);

    // stance
    const hot = this.supp > 6 || this.target || G.time - sq.lastCombat < 6;
    if (moving) this.stance = pinned ? 2 : this.supp > 45 ? 1 : 0;
    else if (this.manual) this.stance = pinned ? 2 : this.manual.crouch ? 1 : 0;
    else if (w.setup && !pinned) this.stance = 1;
    else if (this.cover) this.stance = pinned ? 2 : 1;
    else this.stance = hot ? 2 : 0;

    // look for cover when caught in the open
    if (!moving && !this.manual && !this.cover && !this.coverGoal && !this.path) {
      this.reCover -= dt;
      if (this.reCover <= 0) { this.reCover = rand(4, 7); if (G.time - sq.threatT < 6 || G.time - sq.lastCombat < 4) { this.seekCover = true; this.onArrive(); } }
    }

    // combat
    this.cool -= dt;
    let t = this.target;
    if (t && (!t.alive || (!t.spotted && !this.manual))) t = this.target = null;
    if (this.manual) this.manualFire();
    else {
      this.scan -= dt;
      if (this.scan <= 0) { this.scan = rand(0.5, 0.9); this.inForest = G.world.inForest(this.x, this.z); this.acquire(); t = this.target; }
      if (t) {
        const want = Math.atan2(t.x - this.x, t.z - this.z);
        if (!moving) this.heading = turnToward(this.heading, want, dt * 7);
        if (this.cool <= 0 && this.canFire(t, want)) this.fire(t);
      }
      this.tryGrenades(dt);
    }

    // model
    m.root.position.set(this.x, this.y, this.z); m.root.rotation.y = this.heading;
    let py = 0, prx = 0, pz = 0, brx = 0, lL = 0, lR = 0;
    if (this.stance === 2) { prx = 1.45; py = 0.2; pz = -0.8; }
    else if (this.stance === 1) { py = moving ? -0.15 : -0.33; brx = 0.32; if (!moving) { lL = -1.25; lR = 0.95; } }
    if (moving) {
      this.phase += speed * dt * 2.4;
      const sw = Math.sin(this.phase) * (this.stance === 2 ? 0.25 : 0.75);
      lL = sw; lR = -sw; py += Math.abs(Math.cos(this.phase)) * 0.05;
    }
    const k = Math.min(1, dt * 9);
    this.py = lerp(this.py, py, k); this.prx = lerp(this.prx, prx, k); this.pz = lerp(this.pz, pz, k); this.brx = lerp(this.brx, brx, k);
    m.pose.position.set(0, this.py, this.pz); m.pose.rotation.x = this.prx; m.body.rotation.x = this.brx;
    m.legL.rotation.x = lerp(m.legL.rotation.x, lL, moving ? 1 : k); m.legR.rotation.x = lerp(m.legR.rotation.x, lR, moving ? 1 : k);
    return true;
  }

  acquire() {
    const w = this.w, forced = this.squad.attackTarget, cands = [];
    this.target = null;
    if (w.indirect) {
      let best = null, bs = 1e9;
      for (const v of G.vehicles) {
        if (!v.alive || v.team === this.team || !v.spotted || v.def.cls !== 'gun') continue;
        const d = dist(this.x, this.z, v.x, v.z); if (d < w.min || d > w.range) continue;
        if (d * 0.5 < bs) { bs = d * 0.5; best = v; }
      }
      for (const s of G.soldiers) {
        if (!s.alive || s.team === this.team || !s.spotted) continue;
        const d = dist(this.x, this.z, s.x, s.z); if (d < w.min || d > w.range) continue;
        const sc = d + (s.moving ? 80 : 0) - (s.squad === forced ? 200 : 0);
        if (sc < bs) { bs = sc; best = s; }
      }
      this.target = best; return;
    }
    for (const v of G.vehicles) {
      if (!v.alive || v.team === this.team || !v.spotted) continue;
      const d = dist(this.x, this.z, v.x, v.z); if (d > w.range) continue;
      if (w.pen) cands.push([v, d * 0.5 - (v === forced ? 200 : 0)]);
      else if (v.def.cls === 'gun') cands.push([v, d * 1.1 - (v === forced ? 200 : 0)]);
    }
    if (!w.vehOnly) for (const s of G.soldiers) {
      if (!s.alive || s.team === this.team || !s.spotted) continue;
      const d = dist(this.x, this.z, s.x, s.z); if (d > w.range) continue;
      cands.push([s, d - (s.squad === forced ? 200 : 0)]);
    }
    cands.sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < Math.min(3, cands.length); i++) {
      const t = cands[i][0];
      if (G.world.los(this.x, this.y + this.eyeH, this.z, t.x, t.y + t.eyeH * 0.8, t.z)) { this.target = t; break; }
    }
  }

  canFire(t, want) {
    const w = this.w, d = dist(this.x, this.z, t.x, t.z);
    if (d > w.range + 4 || (w.min && d < w.min)) return false;
    if (this.moving && w.moveAcc === 0) return false;
    if (w.setup && this.setupT < w.setup) return false;
    if (this.supp > 85 && Math.random() < 0.7) { this.cool = 0.6; return false; }
    if (!this.moving && Math.abs(wrap(want - this.heading)) > 0.4) return false;
    if (this.squad.holdFire) return false;
    return true;
  }
  muzzlePos() {
    const sn = Math.sin(this.heading), cs = Math.cos(this.heading);
    return { x: this.x + sn * 0.7, y: this.y + (this.stance === 2 ? 0.35 : this.stance === 1 ? 0.95 : 1.4), z: this.z + cs * 0.7, sn, cs };
  }
  fire(t) {
    const w = this.w, sq = this.squad, from = this.muzzlePos(), d = dist(this.x, this.z, t.x, t.z);
    this.cool = w.interval * rand(0.85, 1.25); this.firedAt = G.time; sq.lastCombat = G.time;
    const mod = (this.moving ? w.moveAcc : 1) * (this.supp > 45 ? 0.55 : 1) * (this.manual ? 1.7 : 1) * (this.stance > 0 && !this.moving ? 1.15 : 1);
    const team = this.team, me = this;
    if (w.indirect) {
      const e = 4 + d * 0.035, to = { x: t.x + rand(-e, e), z: t.z + rand(-e, e) }; to.y = G.world.heightAt(to.x, to.z);
      from.y += 0.6; G.fx.muzzle(from, 0, 0, 0.8); G.audio.play('mortar', this.x, this.z);
      G.fx.arc(from, to, 2.2 + d / 110, 26 + d * 0.12, () => explode(to.x, to.y, to.z, w.he.r, w.he.dmg, team, me));
      return;
    }
    if (t.isVehicle && w.pen) {
      const e = (d * 0.02) / Math.max(0.5, mod);
      const to = { x: t.x + rand(-e, e), y: t.y + 1.1, z: t.z + rand(-e, e) };
      fireShell({ shooter: this, team, from, to, type: w.rocket ? 'HEAT' : 'AP', pen: w.pen, dmg: w.shellDmg, cal: w.cal, he: w.he, rocket: w.rocket, speed: w.rocket ? 95 : 430 });
      G.fx.muzzle(from, from.sn, from.cs, w.rocket ? 1.4 : 0.7); G.audio.play(w.snd, this.x, this.z);
      if (w.rocket) for (let i = 0; i < 6; i++) G.fx.dust(this.x - from.sn * (1 + i * 0.6), this.y + 1, this.z - from.cs * (1 + i * 0.6), 1.3);
      return;
    }
    smallArms(this, from, t, w, mod);
    G.fx.muzzle(from, from.sn, from.cs, 0.5);
  }
  manualFire() {
    const mv = this.manual, w = this.w;
    if (!mv.aim) return;
    if (mv.nade && this.gCool <= 0 && this.squad.grenades > 0) {
      const d = dist(this.x, this.z, mv.aim.x, mv.aim.z);
      if (d < 32) { this.squad.grenades--; this.gCool = 2.5; this.throwGrenade(mv.aim.x, mv.aim.z); }
    }
    this.gCool -= G.dt;
    if (!mv.fire || this.cool > 0 || (w.setup && this.setupT < w.setup * 0.5)) return;
    // nearest enemy to the cursor
    let best = null, bd = w.pen ? 5 : 3.2;
    for (const v of G.vehicles) if (v.alive && v.team !== this.team && v.spotted && (w.pen || v.def.cls === 'gun')) { const d = dist(v.x, v.z, mv.aim.x, mv.aim.z); if (d < bd + 1) { bd = d; best = v; } }
    if (!best && !w.vehOnly) for (const s of G.soldiers) if (s.alive && s.team !== this.team && s.spotted) { const d = dist(s.x, s.z, mv.aim.x, mv.aim.z); if (d < bd) { bd = d; best = s; } }
    const range = dist(this.x, this.z, mv.aim.x, mv.aim.z);
    if (w.indirect) { if (range >= w.min && range <= w.range) this.fire({ x: mv.aim.x, z: mv.aim.z, y: mv.aim.y, isSoldier: true, alive: true }); return; }
    if (best && range <= w.range + 5) { this.fire(best); return; }
    if (w.vehOnly || w.rocket) return;
    // suppressive fire at the ground
    const from = this.muzzlePos();
    this.cool = w.interval; this.firedAt = G.time;
    for (let i = 0; i < w.burst; i++) G.fx.tracer(from, { x: mv.aim.x + rand(-1, 1), y: mv.aim.y + 0.3, z: mv.aim.z + rand(-1, 1) }, { delay: i * 0.07, speed: 480 });
    G.fx.muzzle(from, from.sn, from.cs, 0.5); G.audio.play(w.snd, this.x, this.z, 1, w.burst);
    for (const s of G.soldiers) if (s.alive && s.team !== this.team && dist(s.x, s.z, mv.aim.x, mv.aim.z) < 5) s.supp = Math.min(100, s.supp + w.supp * 2);
  }
  throwGrenade(tx, tz) {
    const from = this.muzzlePos(), team = this.team, me = this;
    const to = { x: tx + rand(-1.2, 1.2), z: tz + rand(-1.2, 1.2) }; to.y = G.world.heightAt(to.x, to.z);
    G.fx.arc(from, to, 1.15, 4, () => explode(to.x, to.y, to.z, 5.5, 135, team, me, true));
  }
  tryGrenades(dt) {
    this.gCool -= dt;
    if (this.gCool > 0 || this.supp > 80) return;
    this.gCool = rand(1.5, 3);
    const sq = this.squad, team = this.team, me = this;
    if (sq.atg > 0 || sq.faust > 0) {
      for (const v of G.vehicles) {
        if (!v.alive || v.team === team || !v.spotted || v.def.cls === 'gun') continue;
        const d = dist(this.x, this.z, v.x, v.z);
        if (sq.faust > 0 && d < 44 && d > 7 && !this.moving && !this.w.setup && G.world.los(this.x, this.y + 1.2, this.z, v.x, v.y + 1.5, v.z)) {
          sq.faust--; this.gCool = 7; this.firedAt = G.time;
          const from = this.muzzlePos(), e = d * 0.035;
          fireShell({ shooter: this, team, from, to: { x: v.x + rand(-e, e), y: v.y + 1.1, z: v.z + rand(-e, e) }, type: 'HEAT', pen: 200, dmg: 170, cal: 100, he: { r: 3, dmg: 90 }, rocket: true, speed: 60 });
          G.fx.muzzle(from, from.sn, from.cs, 1.4); G.audio.play('rocket', this.x, this.z);
          return;
        }
        if (sq.atg > 0 && d < 15) {
          sq.atg--; this.gCool = 5;
          const from = this.muzzlePos(), to = { x: v.x, y: v.y + 1, z: v.z }, dx = (v.x - this.x) / d, dz = (v.z - this.z) / d;
          G.fx.arc(from, to, 0.9, 3, () => {
            if (v.alive && dist(v.x, v.z, to.x, to.z) < 3.5) v.takeHit({ pen: 85, dmg: 120, type: 'HEAT', cal: 75, team, shooter: me, top: true }, dx, dz, to);
            explode(to.x, to.y, to.z, 3, 60, team, me, true);
          });
          return;
        }
      }
    }
    const t = this.target;
    if (sq.grenades > 0 && t && t.isSoldier) {
      const d = dist(this.x, this.z, t.x, t.z);
      if (d > 8 && d < 25) { sq.grenades--; this.gCool = 6; this.throwGrenade(t.x, t.z); }
    }
  }
}

export class Squad {
  constructor(team, def, x, z, facing) {
    this.isSquad = true; this.team = team; this.def = def; this.name = def.name;
    this.facKey = G.teams[team].faction;
    this.x = x; this.z = z; this.y = G.world.heightAt(x, z); this.facing = facing;
    this.alive = true; this.selected = false; this.members = [];
    this.grenades = def.grenades * 2; this.atg = def.atg * 2; this.faust = def.faust || 0;
    this.lastCombat = -99; this.threatT = -99; this.threatX = 0; this.threatZ = 0;
    this.attackTarget = null; this.atkT = 0; this.followT = 0; this.dest = null;
    def.members.forEach((wk, i) => { const o = this.slot(i, facing); this.members.push(new Soldier(this, wk, x + o.x, z + o.z)); });
    this.count = this.total = this.members.length;
    this.maxRange = Math.max(...this.members.map((m) => m.w.range));
    this.icon = makeIcon(def.short, team === 0);
    G.scene.add(this.icon.sprite);
    G.squads.push(this); G.units.push(this);
  }
  slot(i, facing) {
    const col = i % 4, row = (i / 4) | 0;
    const ox = (col - 1.5) * 3.0 + rand(-0.5, 0.5), oz = -row * 3.2 + rand(-0.5, 0.5);
    const c = Math.cos(facing), s = Math.sin(facing);
    return { x: ox * c + oz * s, z: -ox * s + oz * c };
  }
  leader() { return this.members.find((m) => m.alive); }
  threatDir() {
    if (G.time - this.threatT < 20) {
      const dx = this.threatX - this.x, dz = this.threatZ - this.z, l = Math.hypot(dx, dz) || 1;
      return [dx / l, dz / l];
    }
    return [Math.sin(this.facing), Math.cos(this.facing)];
  }
  moveTo(x, z, facing, keepTarget, except) {
    if (!keepTarget) this.attackTarget = null;
    const p = G.nav.findPath(this.x, this.z, x, z);
    const last = p[p.length - 1], prev = p[p.length - 2];
    if (facing === undefined || facing === null) {
      facing = Math.hypot(last.x - prev.x, last.z - prev.z) > 3 ? Math.atan2(last.x - prev.x, last.z - prev.z) : this.facing;
    }
    this.facing = facing; this.dest = { x: last.x, z: last.z };
    this.threatT = -99;
    let i = 0;
    for (const m of this.members) {
      if (!m.alive) continue;
      const o = this.slot(i++, facing);
      if (m === except) continue;
      let fx = last.x + o.x, fz = last.z + o.z;
      if (G.nav.blockedW(fx, fz)) { fx = last.x; fz = last.z; }
      const mp = [];
      for (let k = 1; k < p.length - 1; k++) mp.push({ x: p[k].x + o.x * 0.4, z: p[k].z + o.z * 0.4 });
      mp.push({ x: fx, z: fz });
      m.setPath(mp, true);
    }
  }
  attack(t) { this.attackTarget = t; this.atkT = 0; }
  stop() { this.attackTarget = null; for (const m of this.members) if (m.alive && m.path) { m.path = null; m.seekCover = true; m.onArrive(); } }
  get moving() { return this.members.some((m) => m.alive && m.path); }
  setSelected(v) { this.selected = v; for (const m of this.members) if (m.alive) m.model.ring.visible = v; }
  setRingMat(dc) { for (const m of this.members) m.model.ring.material = dc ? MAT.ringDC : MAT.ring; }
  onDeath() {
    this.count--;
    if (this.count <= 0) this.destroy();
  }
  destroy() {
    if (!this.alive) return;
    this.alive = false;
    G.scene.remove(this.icon.sprite);
    G.ui.log(`${this.name} wiped out`, this.team === 0 ? 'bad' : 'good');
    G.onUnitLost(this);
  }
  update(dt) {
    if (!this.alive) return;
    let n = 0, sx = 0, sz = 0, seen = false;
    for (const m of this.members) if (m.alive) { n++; sx += m.x; sz += m.z; if (m.spotted) seen = true; }
    if (!n) return;
    this.x = sx / n; this.z = sz / n; this.y = G.world.heightAt(this.x, this.z);
    const t = this.attackTarget;
    if (t) {
      if (!t.alive) this.attackTarget = null;
      else {
        this.atkT -= dt;
        if (this.atkT <= 0) {
          this.atkT = 2.5;
          const d = dist(this.x, this.z, t.x, t.z), r = this.maxRange * 0.75;
          if (d > r || !G.world.los(this.x, this.y + 1.5, this.z, t.x, t.y + 1.2, t.z)) {
            const k = Math.max(0, (d - r * 0.6) / d);
            this.moveTo(this.x + (t.x - this.x) * k, this.z + (t.z - this.z) * k, Math.atan2(t.x - this.x, t.z - this.z), true);
          }
        }
      }
    }
    // AI squads advance by bounds: when fired on in the open they go to ground, shoot back, then push on
    if (this.team === 1 && G.time - this.lastCombat < 1.5 && G.time > (this.haltUntil || 0) + 6 && this.moving && this.members.some((m) => m.alive && m.target)) {
      this.stop(); this.haltUntil = G.time + rand(7, 12);
    }
    const visible = this.team === 0 || seen;
    this.icon.sprite.visible = visible && G.showIcons;
    if (visible) {
      this.icon.sprite.position.set(this.x, this.y + 3.4, this.z);
      this.icon.draw(String(n), n / this.total, this.selected);
    }
  }
}
