// Spawning, reinforcements, fog of war, capture points, income and victory.
import { G, HALF, rand, clamp } from './state.js';
import { FACTIONS, RULES } from './config.js';
import { Squad } from './infantry.js';
import { Vehicle } from './vehicle.js';

export const TEAM_COLOR = [0x7dff6a, 0xff5c4a], NEUTRAL = 0xf2ead2;

export function spawnUnit(team, role, x, z, heading) {
  const def = FACTIONS[G.teams[team].faction].units[role];
  const u = def.kind === 'squad' ? new Squad(team, def, x, z, heading) : new Vehicle(team, def, x, z, heading);
  G.teams[team].pop += def.pop;
  return u;
}

export function canCallIn(team, role) {
  const T = G.teams[team], def = FACTIONS[T.faction].units[role];
  if (T.mp < def.cost) return 'Not enough manpower';
  if (T.pop + def.pop > RULES.popCap) return 'Command limit reached';
  return null;
}

export function callIn(team, role) {
  if (canCallIn(team, role)) return null;
  const T = G.teams[team], def = FACTIONS[T.faction].units[role];
  T.mp -= def.cost;
  const dir = team === 0 ? 1 : -1, heading = team === 0 ? Math.PI : 0;
  const u = spawnUnit(team, role, rand(-45, 45), dir * (HALF - 9), heading);
  const r = T.rally;
  u.moveTo(r.x + rand(-14, 14), r.z + rand(-8, 8), heading);
  return u;
}

// pop: command points freed, men: bodies lost, cost: ticket penalty
G.onCasualty = (team, pop, men, cost) => {
  const T = G.teams[team];
  T.pop -= pop; T.tickets -= cost; T.lost += men; G.teams[1 - team].kills += men;
};
G.onUnitLost = (u) => {
  const i = G.selection.indexOf(u);
  if (i >= 0) G.selection.splice(i, 1);
  if (G.dc === u) G.input.exitDC();
};

// Shared team vision: an enemy is drawn (and can be shot at) only while someone can see it.
export function updateVision() {
  const w = G.world;
  const all = [];
  for (const s of G.soldiers) if (s.alive) all.push(s);
  for (const v of G.vehicles) if (v.alive) all.push(v);
  for (const e of all) {
    const c = e.conceal();
    let seen = false;
    for (const s of all) {
      if (s.team === e.team) continue;
      const r = s.sight * c, dx = s.x - e.x, dz = s.z - e.z, d2 = dx * dx + dz * dz;
      if (d2 > r * r) continue;
      if (d2 < 196 || w.los(s.x, s.y + s.eyeH, s.z, e.x, e.y + e.eyeH * 0.8, e.z)) { seen = true; break; }
    }
    if (seen) { e.spotted = true; e.lastSeen = G.time; }
    else if (G.time - e.lastSeen > 2.5) e.spotted = false;
  }
}

export function applyFog() {
  for (const s of G.soldiers) if (s.team === 1 && s.alive) s.model.root.visible = s.spotted;
  for (const v of G.vehicles) if (v.team === 1 && v.alive) v.model.root.visible = v.spotted;
}

export function updateRules(dt) {
  const R = RULES.captureRadius, own = [0, 0];
  for (const p of G.points) {
    const n = [0, 0];
    for (const s of G.soldiers) if (s.alive && Math.abs(s.x - p.x) < R && Math.abs(s.z - p.z) < R && Math.hypot(s.x - p.x, s.z - p.z) < R) n[s.team]++;
    for (const v of G.vehicles) if (v.alive && v.crew > 0 && Math.hypot(v.x - p.x, v.z - p.z) < R) n[v.team] += 2;
    p.contested = n[0] > 0 && n[1] > 0;
    const dir = n[0] && !n[1] ? 1 : n[1] && !n[0] ? -1 : 0;
    if (dir) p.prog = clamp(p.prog + dir * (0.5 + 0.5 * Math.min(3, n[0] + n[1]) / 3) * dt / RULES.captureTime, -1, 1);
    const prev = p.owner;
    if (p.prog >= 1) p.owner = 0; else if (p.prog <= -1) p.owner = 1;
    else if ((p.owner === 0 && p.prog <= 0) || (p.owner === 1 && p.prog >= 0)) p.owner = -1;
    if (p.owner !== prev) {
      if (p.owner === 0) { G.ui.log(`${p.name} captured`, 'good'); G.audio.play('horn'); }
      else if (p.owner === 1) G.ui.log(`${p.name} lost to the enemy`, 'bad');
      else G.ui.log(`${p.name} is contested`, prev === 0 ? 'bad' : 'info');
    }
    if (p.owner >= 0) own[p.owner]++;
    const col = p.owner < 0 ? NEUTRAL : TEAM_COLOR[p.owner];
    p.flagMat.color.set(p.prog > 0.02 ? TEAM_COLOR[0] : p.prog < -0.02 ? TEAM_COLOR[1] : NEUTRAL);
    p.flag.position.y = 2.2 + Math.abs(p.prog) * 5.8;
    p.ringMat.color.set(col); p.ringMat.opacity = p.contested ? 0.9 : 0.5;
  }
  for (let t = 0; t < 2; t++) {
    const T = G.teams[t];
    T.owned = own[t];
    T.income = (RULES.baseIncome + RULES.pointIncome * own[t]) * T.mult;
    T.mp += T.income * dt;
  }
  const diff = own[0] - own[1];
  if (diff > 0) G.teams[1].tickets -= RULES.bleed * diff * (own[0] === 5 ? 2 : 1) * dt;
  if (diff < 0) G.teams[0].tickets -= RULES.bleed * -diff * (own[1] === 5 ? 2 : 1) * dt;
  if (!G.over && (G.teams[0].tickets <= 0 || G.teams[1].tickets <= 0)) {
    G.over = true;
    G.ui.showEnd(G.teams[1].tickets <= 0);
  }
}
