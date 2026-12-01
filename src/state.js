// Shared game state + small math helpers.
export const WORLD = 480;
export const HALF = WORLD / 2;

export const G = {
  time: 0,
  started: false,
  paused: true,
  over: false,
  soldiers: [],   // every living / recently dead soldier
  squads: [],
  vehicles: [],   // living vehicles and wrecks
  units: [],      // selectable things: squads + vehicles
  points: [],     // capture points
  teams: [],
  selection: [],
  dc: null,       // unit under direct control
  scene: null, camera: null, renderer: null,
  world: null, nav: null, fx: null, audio: null, ui: null, input: null,
};

export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrap = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const turnToward = (cur, target, maxStep) => {
  const d = wrap(target - cur);
  return Math.abs(d) <= maxStep ? target : wrap(cur + Math.sign(d) * maxStep);
};
export const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// Segment (ax,az)->(bx,bz) against an oriented box centred at (cx,cz), heading h
// (local +z = (sin h, cos h)), half extents hw (local x) / hl (local z).
// Returns entry parameter t in [0,1] or null.
export function segOBB(ax, az, bx, bz, cx, cz, h, hw, hl) {
  const c = Math.cos(h), s = Math.sin(h);
  let dx = ax - cx, dz = az - cz;
  const lax = dx * c - dz * s, laz = dx * s + dz * c;
  dx = bx - cx; dz = bz - cz;
  const lbx = dx * c - dz * s, lbz = dx * s + dz * c;
  let t0 = 0, t1 = 1;
  const ddx = lbx - lax, ddz = lbz - laz;
  if (Math.abs(ddx) < 1e-9) { if (lax < -hw || lax > hw) return null; }
  else {
    let ta = (-hw - lax) / ddx, tb = (hw - lax) / ddx;
    if (ta > tb) { const q = ta; ta = tb; tb = q; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
    if (t0 > t1) return null;
  }
  if (Math.abs(ddz) < 1e-9) { if (laz < -hl || laz > hl) return null; }
  else {
    let ta = (-hl - laz) / ddz, tb = (hl - laz) / ddz;
    if (ta > tb) { const q = ta; ta = tb; tb = q; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
    if (t0 > t1) return null;
  }
  return t0;
}

export function pointInOBB(px, pz, cx, cz, h, hw, hl) {
  const c = Math.cos(h), s = Math.sin(h);
  const dx = px - cx, dz = pz - cz;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return lx >= -hw && lx <= hw && lz >= -hl && lz <= hl;
}
