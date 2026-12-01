// Enemy commander: buys units, garrisons held points, masses at the front and attacks in waves.
import { G, HALF, rand, pick, dist } from './state.js';
import { FACTIONS, RULES } from './config.js';
import { callIn } from './game.js';

const DEFENSIVE = ['mg', 'atgun', 'mortar', 'rifle'];

export class Commander {
  constructor(team) { this.team = team; this.t = 3; this.waveT = 28; this.want = null; }

  update(dt) {
    this.t -= dt; this.waveT -= dt;
    if (this.t > 0) return;
    this.t = 2.5;
    this.buy(); this.assign();
  }

  mine() { return G.units.filter((u) => u.alive && u.team === this.team); }

  choose() {
    const mine = this.mine(), cnt = (r) => mine.filter((u) => u.def.role === r).length;
    const armor = G.vehicles.filter((v) => v.alive && v.team !== this.team && v.def.cls !== 'gun');
    const heavy = armor.some((v) => v.def.armor.f >= 100);
    const at = cnt('atgun') + cnt('td') + cnt('medium') + cnt('heavy') * 1.5 + cnt('atinf') * 0.6;
    const inf = cnt('rifle') + cnt('assault');
    const t = G.time;
    if (inf < 2) return 'rifle';
    if (at < armor.length * 0.9 + (t > 150 ? 1 : 0)) {
      const o = ['atgun', 'atinf', 'td', 'medium'];
      if (heavy) o.push('td', 'td'); if (t > 420) o.push('heavy');
      return pick(o);
    }
    const bag = inf >= 6 ? ['mg'] : ['rifle', 'rifle', 'assault', 'assault', 'mg'];
    if (cnt('mg') >= 2) bag.splice(bag.indexOf('mg'), 1);
    if (cnt('light') < 2) bag.push('light');
    if (cnt('mortar') < 2) bag.push('mortar');
    if (t > 80) bag.push('medium', 'medium');
    if (t > 200) bag.push('td', 'atgun');
    if (t > 400) bag.push('heavy', 'medium');
    return pick(bag);
  }

  buy() {
    const T = G.teams[this.team];
    if (!this.want) this.want = this.choose();
    const def = FACTIONS[T.faction].units[this.want];
    if (T.pop + def.pop > RULES.popCap) { this.want = null; return; }
    if (T.mp >= def.cost) { callIn(this.team, this.want); this.want = null; }
  }

  send(u, x, z, spread) {
    const dirZ = this.team === 1 ? 1 : -1, role = u.def.role;
    const back = role === 'mortar' ? 50 : role === 'atgun' ? 22 : role === 'td' ? 14 : role === 'mg' ? 8 : 0;
    const lim = HALF - 10;
    const tx = Math.max(-lim, Math.min(lim, x + rand(-spread, spread)));
    const tz = Math.max(-lim, Math.min(lim, z - dirZ * back + rand(-spread, spread) * 0.6));
    u.moveTo(tx, tz, dirZ > 0 ? 0 : Math.PI);
    u.job.x = x; u.job.z = z;
  }

  assign() {
    const team = this.team, dirZ = team === 1 ? 1 : -1, mine = this.mine();
    const owned = G.points.filter((p) => p.owner === team);
    const front = owned.slice().sort((a, b) => (b.z - a.z) * dirZ)[0];
    const stage = front ? { x: front.x, z: front.z + dirZ * 6 } : { x: 0, z: -dirZ * (HALF - 60) };
    if (!this.target || this.target.owner === team) {
      const open = G.points.filter((p) => p.owner !== team);
      let bs = 1e9; this.target = null;
      for (const p of open) { const sc = dist(stage.x, stage.z, p.x, p.z) - (p.owner < 0 ? 30 : 0) + rand(0, 60); if (sc < bs) { bs = sc; this.target = p; } }
    }
    const target = this.target;

    for (const p of owned) {
      if (mine.some((u) => u.job && u.job.mode === 'defend' && u.job.pt === p)) continue;
      const c = mine.find((u) => (!u.job || u.job.mode === 'stage') && DEFENSIVE.includes(u.def.role));
      if (c) { c.job = { mode: 'defend', pt: p }; this.send(c, p.x, p.z, 10); }
    }
    for (const u of mine) {
      if (!u.job) { u.job = { mode: 'stage' }; this.send(u, stage.x, stage.z, 20); }
      else if (u.job.mode === 'attack') {
        if (u.job.pt.owner === team) u.job = { mode: 'stage', x: u.job.pt.x, z: u.job.pt.z };
        else if (!u.moving && G.time > (u.haltUntil || 0) && dist(u.x, u.z, u.job.pt.x, u.job.pt.z) > 34) this.send(u, u.job.pt.x, u.job.pt.z, 12);
      } else if (u.job.mode === 'stage' && !u.moving && dist(u.job.x, u.job.z, stage.x, stage.z) > 60) this.send(u, stage.x, stage.z, 20);
    }
    if (this.waveT <= 0 && target) {
      const staged = mine.filter((u) => u.job.mode === 'stage');
      if (staged.length >= 4 || (staged.length >= 2 && G.time > 300)) {
        for (const u of staged) { u.job = { mode: 'attack', pt: target }; this.send(u, target.x, target.z, 14); }
        this.waveT = rand(40, 60); this.target = null;
      } else this.waveT = 6;
    }
  }
}
