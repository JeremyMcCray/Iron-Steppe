// Shooting, shells, explosions and damage resolution.
import { G, rand, segOBB, dist } from './state.js';
import { FACTIONS } from './config.js';

export const tracerColor = (team) => FACTIONS[G.teams[team].faction].tracer;

// How much of a shot gets through to a soldier in cover (1 = no protection).
export function coverFactor(t, sx, sz) {
  let k = 1;
  const c = t.cover;
  if (c && !t.moving && !c.dead) {
    if (c.omni) k = c.k;
    else {
      const vx = c.ox - t.x, vz = c.oz - t.z, wx = sx - t.x, wz = sz - t.z;
      const l = (Math.hypot(vx, vz) || 1) * (Math.hypot(wx, wz) || 1);
      if ((vx * wx + vz * wz) / l > 0.35) k = c.k;
    }
  }
  if (t.inForest) k *= 0.85;
  return k;
}

export function damageSoldier(s, dmg, attacker) {
  if (!s.alive) return;
  s.hp -= dmg;
  s.squad.lastCombat = G.time;
  if (attacker) { s.squad.threatX = attacker.x; s.squad.threatZ = attacker.z; s.squad.threatT = G.time; }
  if (s.hp <= 0) s.die(attacker); else s.supp = Math.min(100, s.supp + 30);
}

export function suppress(squad, x, z, amount, radius) {
  for (const m of squad.members) {
    if (m.alive && Math.abs(m.x - x) < radius && Math.abs(m.z - z) < radius) m.supp = Math.min(100, m.supp + amount);
  }
  squad.lastCombat = G.time;
}

// Rifles and machine guns: per-round hit rolls, tracers are cosmetic.
export function smallArms(shooter, from, t, w, mod) {
  const d = dist(from.x, from.z, t.x, t.z);
  const color = tracerColor(shooter.team);
  for (let i = 0; i < w.burst; i++) {
    let p = w.acc * (1 - 0.6 * Math.min(1, d / w.range)) * mod, hit = false;
    if (t.isSoldier) {
      p *= t.stance === 2 ? 0.55 : t.stance === 1 ? 0.8 : 1;
      p *= coverFactor(t, shooter.x, shooter.z);
      if (t.moving) p *= 0.85;
      hit = t.alive && Math.random() < p;
      if (hit) damageSoldier(t, rand(w.dmg[0], w.dmg[1]), shooter);
    } else if (t.alive) {
      hit = Math.random() < p * 0.55;
      if (hit) t.crewHit(shooter);
    }
    const sc = hit ? 0.25 : 2.6;
    const to = { x: t.x + rand(-sc, sc), y: t.y + (hit ? 0.9 : rand(0, 1.4)), z: t.z + rand(-sc, sc) };
    if (!hit) { const k = rand(1.02, 1.25); to.x = from.x + (to.x - from.x) * k; to.z = from.z + (to.z - from.z) * k; }
    G.fx.tracer(from, to, { delay: i * 0.07, color, speed: 480 });
    if (!hit && i % 3 === 0) G.fx.dust(to.x, G.world.heightAt(to.x, to.z), to.z, 0.5);
  }
  if (t.isSoldier) suppress(t.squad, t.x, t.z, w.supp * (w.burst > 1 ? 1.5 : 1), 6);
  G.audio.play(w.snd, from.x, from.z, 1, w.burst);
}

// Shells, rockets and AT-rifle rounds: flight path is tested against vehicles,
// buildings and terrain; armour is resolved when the round arrives.
export function fireShell(o) {
  const { from, to } = o, w = G.world;
  const len = Math.hypot(to.x - from.x, to.z - from.z) || 1;
  let tHit = 1, hitV = null, hitB = null;
  for (const v of G.vehicles) {
    if (v === o.shooter || (v.alive && v.team === o.team)) continue;
    if (Math.abs(v.x - from.x) > len + 8 || Math.abs(v.z - from.z) > len + 8) continue;
    const t = segOBB(from.x, from.z, to.x, to.z, v.x, v.z, v.heading, v.def.W / 2 + 0.15, v.def.L / 2 + 0.15);
    if (t !== null && t < tHit) { tHit = t; hitV = v; }
  }
  for (const b of w.buildings) {
    if (!b.alive) continue;
    const t = segOBB(from.x, from.z, to.x, to.z, b.x, b.z, b.rot, b.w / 2, b.d / 2);
    if (t !== null && t < tHit) { tHit = t; hitB = b; hitV = null; }
  }
  const n = Math.ceil(len / 8);
  for (let i = 1; i < n - 1; i++) {
    const t = i / n; if (t >= tHit) break;
    if (w.heightAt(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t) > from.y + (to.y - from.y) * t + 0.25) { tHit = t; hitV = hitB = null; break; }
  }
  const end = { x: from.x + (to.x - from.x) * tHit, y: from.y + (to.y - from.y) * tHit, z: from.z + (to.z - from.z) * tHit };
  if (!hitV && !hitB) end.y = Math.max(end.y, w.heightAt(end.x, end.z));
  const dx = (to.x - from.x) / len, dz = (to.z - from.z) / len, range = len * tHit;
  G.fx.tracer(from, end, {
    speed: o.speed || 270, streak: o.rocket ? 3 : 9, w: o.cal >= 37 ? 0.2 : 0.1, color: o.rocket ? 0xffb060 : 0xfff0c0,
    cb: () => resolveImpact(o, end, hitV, hitB, dx, dz, range),
  });
}

function resolveImpact(o, p, hitV, hitB, dx, dz, range) {
  const fx = G.fx;
  if (hitV) {
    if (!hitV.alive) { fx.sparks(p.x, p.y, p.z, 6); if (o.he) explode(p.x, p.y, p.z, o.he.r * 0.6, o.he.dmg, o.team, o.shooter); return; }
    const drop = o.rocket || o.type === 'HE' ? 1 : 1 - 0.24 * Math.min(range, 220) / 220;
    hitV.takeHit({ pen: o.pen * drop, dmg: o.dmg, type: o.type, cal: o.cal, team: o.team, shooter: o.shooter }, dx, dz, p);
    if (o.he) explode(p.x, p.y, p.z, o.he.r * 0.6, o.he.dmg * 0.7, o.team, o.shooter, true);
  } else if (hitB) {
    if (o.he) { explode(p.x, p.y, p.z, o.he.r, o.he.dmg, o.team, o.shooter, true); G.world.damageBuilding(hitB, o.he.dmg); }
    else { fx.dirt(p.x, p.y, p.z, 1.2); G.world.damageBuilding(hitB, o.dmg * 0.2); G.audio.play('ricochet', p.x, p.z, 0.6); }
  } else if (o.he) explode(p.x, p.y, p.z, o.he.r, o.he.dmg, o.team, o.shooter, o.cal < 70);
  else {
    fx.dirt(p.x, p.y, p.z, 1);
    for (const s of G.soldiers) if (s.alive && s.team !== o.team && Math.abs(s.x - p.x) < 0.9 && Math.abs(s.z - p.z) < 0.9) damageSoldier(s, 200, o.shooter);
  }
}

export function explode(x, y, z, r, dmg, team, attacker, noCrater) {
  const fx = G.fx, s = Math.max(0.5, r / 7);
  fx.explosion(x, y, z, s);
  G.audio.play('explosion', x, z, Math.min(1.3, 0.5 + s * 0.6));
  if (!noCrater) G.world.addCrater(x, z, r * 0.32);
  else fx.decal(x, G.world.heightAt(x, z), z, r * 0.2);
  const hitSquads = new Set();
  for (const sol of G.soldiers) {
    if (!sol.alive || sol.team === team) continue;
    const d = Math.hypot(sol.x - x, sol.z - z);
    if (d > r * 2) continue;
    hitSquads.add(sol.squad);
    sol.supp = Math.min(100, sol.supp + 70 * (1 - d / (r * 2)));
    if (d < r) {
      let k = 1 - d / r;
      if (sol.stance === 2) k *= 0.6;
      if (sol.cover && !sol.moving) k *= 0.7;
      damageSoldier(sol, dmg * k * rand(0.7, 1.2), attacker);
    }
  }
  for (const q of hitSquads) q.lastCombat = G.time;
  for (const v of G.vehicles) {
    if (!v.alive || v.team === team || v.def.armor.s > 16) continue;
    const d = Math.hypot(v.x - x, v.z - z);
    if (d < r * 0.7) {
      if (v.def.cls === 'gun') { v.crew -= d < r * 0.35 ? 2 : 1; v.checkCrew(attacker); }
      else { v.hp -= dmg * 0.35 * (1 - d / r); if (v.hp <= 0) v.destroy(false, attacker); }
    }
  }
  G.world.crushAt(x, z, r * 0.3, rand(6.28));
}
