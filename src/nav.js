// Grid A* with string-pulling. Buildings are the only hard obstacles.
import { HALF, WORLD, clamp } from './state.js';

const CS = 3, N = WORLD / CS;

export class Nav {
  constructor() {
    this.N = N; this.cs = CS;
    this.blocked = new Uint8Array(N * N);
    this.g = new Float32Array(N * N);
    this.f = new Float32Array(N * N);
    this.parent = new Int32Array(N * N);
    this.open = new Uint32Array(N * N);
    this.closed = new Uint32Array(N * N);
    this.gen = 0;
  }
  ci(x) { return clamp(Math.floor((x + HALF) / CS), 0, N - 1); }
  cc(i) { return -HALF + (i + 0.5) * CS; }
  blockedW(x, z) { return this.blocked[this.ci(z) * N + this.ci(x)] === 1; }
  lineFree(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / 1.4));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (this.blockedW(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false;
    }
    return true;
  }
  nearestFree(ix, iz) {
    if (!this.blocked[iz * N + ix]) return [ix, iz];
    for (let r = 1; r < 16; r++) {
      let best = null, bd = 1e9;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = ix + dx, z = iz + dz;
        if (x < 0 || z < 0 || x >= N || z >= N || this.blocked[z * N + x]) continue;
        const d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = [x, z]; }
      }
      if (best) return best;
    }
    return [ix, iz];
  }
  findPath(sx, sz, tx, tz) {
    const lim = HALF - 4;
    tx = clamp(tx, -lim, lim); tz = clamp(tz, -lim, lim);
    let six = this.ci(sx), siz = this.ci(sz), tix = this.ci(tx), tiz = this.ci(tz);
    if (this.blocked[siz * N + six]) { [six, siz] = this.nearestFree(six, siz); }
    if (this.blocked[tiz * N + tix]) { [tix, tiz] = this.nearestFree(tix, tiz); tx = this.cc(tix); tz = this.cc(tiz); }
    const start = { x: sx, z: sz }, end = { x: tx, z: tz };
    if (this.lineFree(this.cc(six), this.cc(siz), tx, tz)) return [start, end];

    const gen = ++this.gen, { g, f, parent, open, closed, blocked } = this;
    const heap = [];
    const push = (i) => {
      heap.push(i); let c = heap.length - 1;
      while (c > 0) { const p = (c - 1) >> 1; if (f[heap[p]] <= f[heap[c]]) break; const t = heap[p]; heap[p] = heap[c]; heap[c] = t; c = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last; let p = 0;
        for (;;) {
          const l = p * 2 + 1, r = l + 1; let m = p;
          if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l;
          if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r;
          if (m === p) break;
          const t = heap[p]; heap[p] = heap[m]; heap[m] = t; p = m;
        }
      }
      return top;
    };
    const hfn = (x, z) => { const dx = Math.abs(x - tix), dz = Math.abs(z - tiz); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); };
    const si = siz * N + six, ti = tiz * N + tix;
    g[si] = 0; f[si] = hfn(six, siz); parent[si] = -1; open[si] = gen; push(si);
    let found = false;
    while (heap.length) {
      const cur = pop();
      if (closed[cur] === gen) continue;
      closed[cur] = gen;
      if (cur === ti) { found = true; break; }
      const cx = cur % N, cz = (cur / N) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const x = cx + dx, z = cz + dz;
        if (x < 0 || z < 0 || x >= N || z >= N) continue;
        const ni = z * N + x;
        if (blocked[ni] || closed[ni] === gen) continue;
        if (dx && dz && (blocked[cz * N + x] || blocked[z * N + cx])) continue;
        const ng = g[cur] + (dx && dz ? 1.4142 : 1);
        if (open[ni] !== gen || ng < g[ni]) {
          g[ni] = ng; f[ni] = ng + hfn(x, z); parent[ni] = cur; open[ni] = gen; push(ni);
        }
      }
    }
    if (!found) return [start, end];
    const cells = [];
    for (let c = ti; c !== -1; c = parent[c]) cells.push({ x: this.cc(c % N), z: this.cc((c / N) | 0) });
    cells.reverse();
    cells[cells.length - 1] = end;
    // string pulling
    const out = [start];
    let i = 0;
    while (i < cells.length - 1) {
      let j = cells.length - 1;
      while (j > i + 1 && !this.lineFree(cells[i].x, cells[i].z, cells[j].x, cells[j].z)) j--;
      out.push(cells[j]); i = j;
    }
    return out;
  }
}
