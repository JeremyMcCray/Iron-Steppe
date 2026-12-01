// HUD: resources, reinforcement cards, selection panel, minimap, log, menus.
import { G, WORLD, HALF, clamp } from './state.js';
import { FACTIONS, RULES } from './config.js';
import { callIn, canCallIn } from './game.js';

const $ = (id) => document.getElementById(id);
const MM = 190;
const CARD_ICON = { rifle: 'INF', assault: 'SMG', mg: 'MG', atinf: 'AT', mortar: 'MTR', atgun: 'GUN', light: 'LT', td: 'TD', medium: 'MED', heavy: 'HVY' };

export class UI {
  constructor() {
    this.t = 0; this.helpOpen = false; this.cards = [];
    this.mm = $('minimap'); this.mctx = this.mm.getContext('2d');
    this.mm.width = this.mm.height = MM;
    const mmDo = (e) => {
      const r = this.mm.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * WORLD - HALF, z = ((e.clientY - r.top) / r.height) * WORLD - HALF;
      if (e.buttons & 1) { G.input.cam.tx = x; G.input.cam.tz = z; }
      else if (e.buttons & 2 && e.type === 'mousedown' && !G.dc) {
        const sel = G.selection.filter((u) => u.alive);
        if (sel.length) { G.input.moveGroup(sel, x, z); G.audio.play('click'); }
      }
    };
    this.mm.addEventListener('mousedown', mmDo); this.mm.addEventListener('mousemove', mmDo);
    this.mm.addEventListener('contextmenu', (e) => e.preventDefault());
    $('helpbtn').onclick = () => this.toggleHelp();
    $('helpclose').onclick = () => this.toggleHelp();
    $('again').onclick = () => location.reload();
  }

  buildBase() {
    const w = G.world, c = document.createElement('canvas'); c.width = c.height = MM;
    const s0 = w.mapPx(-HALF), s1 = w.mapPx(HALF);
    c.getContext('2d').drawImage(w.texCanvas, s0, s0, s1 - s0, s1 - s0, 0, 0, MM, MM);
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(28,44,24,0.55)';
    for (const t of w.trees) x.fillRect(((t.x + HALF) / WORLD) * MM - 1, ((t.z + HALF) / WORLD) * MM - 1, 2.4, 2.4);
    x.fillStyle = '#2a2622';
    for (const b of w.buildings) x.fillRect(((b.x + HALF) / WORLD) * MM - 2, ((b.z + HALF) / WORLD) * MM - 2, 4, 4);
    this.base = c;
  }

  buildCards() {
    const fac = FACTIONS[G.teams[0].faction], root = $('cards');
    root.innerHTML = '';
    for (const role of fac.order) {
      const d = fac.units[role], el = document.createElement('button');
      el.className = 'card';
      el.innerHTML = `<span class="ci">${CARD_ICON[role]}</span><span class="cn">${d.name}</span><span class="cc">${d.cost}</span>`;
      el.title = `${d.name} — ${d.desc}  (${d.pop} command)`;
      el.onclick = () => {
        el.blur();
        const why = canCallIn(0, role);
        if (why) { this.log(why, 'bad'); G.audio.play('deny'); return; }
        callIn(0, role); G.audio.play('click'); this.log(`${d.name} en route`, 'info');
        el.blur();
      };
      root.appendChild(el); this.cards.push({ el, role });
    }
    const chips = $('points'); chips.innerHTML = '';
    for (const p of G.points) { const c = document.createElement('div'); c.className = 'chip'; c.innerHTML = `<i></i><b>${p.id}</b>`; c.title = p.name; c.onclick = () => { G.input.cam.tx = p.x; G.input.cam.tz = p.z; }; chips.appendChild(c); p.chip = c; }
    this.buildBase();
  }

  log(msg, cls = '') {
    const root = $('log'), el = document.createElement('div');
    el.className = 'entry ' + cls; el.textContent = msg; root.appendChild(el);
    while (root.children.length > 7) root.firstChild.remove();
    setTimeout(() => el.remove(), 9000);
  }
  toggleHelp() { this.helpOpen = !this.helpOpen; $('help').style.display = this.helpOpen ? 'flex' : 'none'; }
  setPaused(p) { $('pause').style.display = p ? 'block' : 'none'; }
  setDC(u) { $('dchud').style.display = u ? 'flex' : 'none'; document.body.classList.toggle('dc', !!u); }

  showEnd(win) {
    const T = G.teams[0], m = Math.floor(G.time / 60), s = Math.floor(G.time % 60);
    $('endtitle').textContent = win ? 'VICTORY' : 'DEFEAT';
    $('endtitle').className = win ? 'win' : 'lose';
    $('endtext').innerHTML = `${win ? 'The enemy line has collapsed.' : 'Your force is spent and the line is lost.'}<br><br>` +
      `Battle time ${m}:${String(s).padStart(2, '0')} &nbsp;·&nbsp; Enemy losses ${T.kills} &nbsp;·&nbsp; Your losses ${T.lost}`;
    $('end').style.display = 'flex';
    if (G.dc) G.input.exitDC();
  }

  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.2;
    const T = G.teams[0], E = G.teams[1];
    $('mp').textContent = Math.floor(T.mp);
    $('income').textContent = '+' + (T.income || 0).toFixed(1) + '/s';
    $('pop').textContent = `${Math.max(0, Math.round(T.pop))} / ${RULES.popCap}`;
    $('tk0').style.width = clamp(T.tickets / RULES.tickets * 100, 0, 100) + '%';
    $('tk1').style.width = clamp(E.tickets / RULES.tickets * 100, 0, 100) + '%';
    $('tn0').textContent = Math.max(0, Math.ceil(T.tickets)); $('tn1').textContent = Math.max(0, Math.ceil(E.tickets));
    for (const p of G.points) {
      p.chip.className = 'chip ' + (p.owner === 0 ? 'mine' : p.owner === 1 ? 'theirs' : '') + (p.contested ? ' contested' : '');
      const i = p.chip.firstChild; i.style.height = Math.abs(p.prog) * 100 + '%'; i.style.background = p.prog > 0 ? '#5fd04e' : '#e2503f';
    }
    for (const c of this.cards) c.el.classList.toggle('off', !!canCallIn(0, c.role));
    this.selPanel(); this.dcPanel(); this.minimap();
  }

  selPanel() {
    const sel = G.selection.filter((u) => u.alive), el = $('sel');
    if (!sel.length) { el.innerHTML = '<div class="hint">Drag to select · Right-click to move or attack · <b>F</b> direct control · <b>F1</b> help</div>'; return; }
    if (sel.length > 1) {
      const m = new Map(); for (const u of sel) m.set(u.def.short, (m.get(u.def.short) || 0) + 1);
      el.innerHTML = `<h3>${sel.length} units selected</h3><div class="multi">` + [...m].map(([k, n]) => `<span>${n}× ${k}</span>`).join('') + '</div><div class="keys"><b>X</b> stop · <b>H</b> hold fire · <b>Shift+1-9</b> make group</div>';
      return;
    }
    const u = sel[0];
    let h = `<h3>${u.name}${u.holdFire ? ' <em>HOLD FIRE</em>' : ''}</h3>`;
    if (u.isSquad) {
      const live = u.members.filter((m) => m.alive), w = new Map();
      for (const m of live) w.set(m.w.label, (w.get(m.w.label) || 0) + 1);
      const supp = live.reduce((a, m) => a + m.supp, 0) / live.length, cov = live.filter((m) => m.cover).length;
      h += `<div class="row"><span>Men</span><div class="bar"><i style="width:${u.count / u.total * 100}%"></i></div><span>${u.count}/${u.total}</span></div>`;
      h += `<div class="row"><span>Suppression</span><div class="bar warn"><i style="width:${supp}%"></i></div><span>${cov} in cover</span></div>`;
      h += '<div class="multi">' + [...w].map(([k, n]) => `<span>${n}× ${k}</span>`).join('') + `${u.grenades ? `<span>${u.grenades} grenades</span>` : ''}${u.atg ? `<span>${u.atg} AT grenades</span>` : ''}${u.faust ? `<span>${u.faust} Panzerfaust</span>` : ''}</div>`;
    } else {
      const d = u.def, A = d.armor;
      h += `<div class="row"><span>Hull</span><div class="bar"><i style="width:${clamp(u.hp / d.hp * 100, 0, 100)}%"></i></div><span>Crew ${Math.max(0, u.crew)}/${d.crew}</span></div>`;
      h += `<div class="multi"><span>Armour ${A.f}/${A.s}/${A.r} mm</span><span>${d.gun.cal} mm · pen ${d.gun.pen} mm</span><span>Reload ${d.gun.reload}s</span></div>`;
      const st = [];
      if (u.trackT > 0) st.push(`<span class="bad">TRACK ${Math.ceil(u.trackT)}s</span>`);
      if (u.engineDead) st.push('<span class="bad">ENGINE DEAD</span>');
      if (u.gunDisabled) st.push('<span class="bad">GUN OUT</span>');
      if (u.burnT > 0) st.push('<span class="bad">ON FIRE</span>');
      if (st.length) h += `<div class="multi">${st.join('')}</div>`;
    }
    h += '<div class="keys"><b>F</b> direct control · <b>X</b> stop · <b>H</b> hold fire · drag right mouse to set facing</div>';
    el.innerHTML = h;
  }

  dcPanel() {
    const u = G.dc; if (!u) return;
    if (u.isVehicle) {
      const g = u.def.gun, k = clamp(1 - u.reload / g.reload, 0, 1);
      $('dcname').textContent = u.name;
      $('dcreload').style.width = k * 100 + '%';
      $('dcreload').className = k >= 1 ? 'ready' : '';
      $('dcammo').innerHTML = `Shell <b class="${u.ammoSel === 'AP' ? 'on' : ''}">AP</b> <b class="${u.ammoSel === 'HE' ? 'on' : ''}">HE</b> <small>[R]</small>`;
      $('dckeys').textContent = 'WASD drive · Mouse aim · LMB fire gun' + (u.def.mg ? ' · RMB machine gun' : '') + ' · F release';
    } else {
      const s = G.input.dcSoldier; if (!s) return;
      const k = clamp(1 - s.cool / s.w.interval, 0, 1);
      $('dcname').textContent = `${u.name} — ${s.w.label}`;
      $('dcreload').style.width = k * 100 + '%'; $('dcreload').className = k >= 1 ? 'ready' : '';
      $('dcammo').innerHTML = `Grenades <b class="on">${u.grenades}</b>`;
      $('dckeys').textContent = 'WASD move · Mouse aim · LMB fire · RMB grenade · C crouch · F release';
    }
  }

  minimap() {
    const x = this.mctx, c = G.input.cam, P = (v) => ((v + HALF) / WORLD) * MM;
    if (this.base) x.drawImage(this.base, 0, 0);
    for (const p of G.points) {
      x.beginPath(); x.arc(P(p.x), P(p.z), 8, 0, 7);
      x.fillStyle = p.owner === 0 ? 'rgba(95,208,78,0.85)' : p.owner === 1 ? 'rgba(226,80,63,0.85)' : 'rgba(235,228,205,0.8)'; x.fill();
      x.lineWidth = p.contested ? 2.5 : 1; x.strokeStyle = p.contested ? '#ffd24a' : '#111'; x.stroke();
      x.fillStyle = '#111'; x.font = 'bold 10px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(p.id, P(p.x), P(p.z) + 0.5);
    }
    for (const u of G.units) {
      if (!u.alive) continue;
      if (u.team === 1 && !(u.isVehicle ? u.spotted : u.members.some((m) => m.alive && m.spotted))) continue;
      x.fillStyle = u.team === 0 ? (u.selected ? '#ffffff' : '#7dff6a') : '#ff5c4a';
      const s = u.isVehicle ? 5 : 3.4;
      if (u.isVehicle) { x.save(); x.translate(P(u.x), P(u.z)); x.rotate(Math.PI / 4); x.fillRect(-s / 2, -s / 2, s, s); x.restore(); }
      else x.fillRect(P(u.x) - s / 2, P(u.z) - s / 2, s, s);
    }
    // camera footprint
    const g = G.input, pts = [[0, 0], [innerWidth, 0], [innerWidth, innerHeight], [0, innerHeight]].map(([a, b]) => g.pickGround(a, b));
    if (pts.every(Boolean)) {
      x.strokeStyle = 'rgba(255,255,255,0.8)'; x.lineWidth = 1; x.beginPath();
      pts.forEach((p, i) => (i ? x.lineTo(P(p.x), P(p.z)) : x.moveTo(P(p.x), P(p.z)))); x.closePath(); x.stroke();
    } else { x.strokeStyle = '#fff'; x.strokeRect(P(c.tx) - 6, P(c.tz) - 6, 12, 12); }
  }
}
