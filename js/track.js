// Track geometry. World unit = 10 cm. A circuit is a closed polygon whose corners are rounded with true arcs,
// so every lap is made of straights and constant-radius bends like real slot track.
export const LANES = 4, GAP = 0.92, HALF = 2.1, DU = 0.1;
export const laneOffset = i => (i - (LANES - 1) / 2) * GAP;

// v: [x, z, radius, {h: height at this corner, bank: degrees}]
export const TRACKS = [
  { id: 'hearth', name: 'Hearthside', blurb: 'Two fast ends and a rhythm section. The place to learn your braking points.', laps: 8,
    v: [[-15, -8, 5.2], [15, -8, 5.2], [15, 7.6, 3.6], [6.5, 7.6, 3.4], [2.2, 1.2, 3.4], [-3.4, 1.2, 3.4], [-7.2, 7.6, 3.4], [-15, 7.6, 3.6]] },
  { id: 'eight', name: 'Overpass Eight', blurb: 'A figure eight, so every lane is the same length. Lift over the bridge or you will fly it.', laps: 8,
    v: [[-16, -8.6, 4.6, { h: 0 }], [-6.5, -8.6, 4.4, { h: 0 }], [0, 0, 0, { h: 1.5 }], [6.5, 8.6, 4.4, { h: 0 }], [16, 8.6, 4.6, { h: 0 }], [16, -8.6, 4.6, { h: 0 }], [6.5, -8.6, 4.4, { h: 0 }], [0, 0, 0, { h: 0 }], [-6.5, 8.6, 4.4, { h: 0 }], [-16, 8.6, 4.6, { h: 0 }]] },
  { id: 'bowl', name: 'The Bowl', blurb: 'Thirty-degree banking. Stay flat out until the infield kink, then trust the brake.', laps: 12,
    v: [[-16.5, -8.8, 8.3, { bank: 30 }], [16.5, -8.8, 8.3, { bank: 30 }], [16.5, 8.8, 8.3, { bank: 30 }], [5.4, 8.8, 4, { bank: 0 }], [0, 4.6, 4.4, { bank: 0 }], [-5.4, 8.8, 4, { bank: 0 }], [-16.5, 8.8, 8.3, { bank: 30 }]] },
  { id: 'serpent', name: 'Serpentine', blurb: 'Hairpin after hairpin after hairpin. Lap time lives in the last ten centimetres of braking.', laps: 6,
    v: [[-17, -9.4, 3], [17, -9.4, 3.3], [17, -2.4, 3.3], [-2.6, -2.4, 3.05], [-2.6, 3.8, 3.05], [17, 3.8, 3.05], [17, 10, 3.05], [-17, 10, 3], [-10.2, 0.4, 4.2]] },
  { id: 'grand', name: 'Grand Prix', blurb: 'Bridge, banking, esses, hairpin. Everything you have learned, once per lap.', laps: 6,
    v: [[-17.4, -9.8, 4.2, { h: 0, bank: 12 }], [-5, -9.8, 7, { h: 0 }], [3, -7.2, 7, { h: 0 }], [17.4, -9.8, 3.1, { h: 0 }], [17.4, -2.6, 3.3, { h: 0 }], [9, -2.6, 3.6, { h: 0 }], [3.4, 2, 3.6, { h: 0 }], [-3.4, -2.6, 3.4, { h: 0 }], [-9, 3, 3.4, { h: 0 }], [-3, 11.6, 3.6, { h: 0 }], [17.4, 11.6, 3.6, { h: 0 }], [17.4, 2.6, 3.2, { h: 0 }], [9, 7, 5, { h: 0 }], [3.4, 7, 0, { h: .4 }], [-6.2, 7, 0, { h: 1.7 }], [-17.4, 7, 4.2, { h: 0, bank: 12 }]] },
];

export class Track {
  constructor(def) {
    this.def = def; const v = def.v, n = v.length, segs = [], marks = [];
    let len = 0;
    const T = v.map((p, i) => { // tangent lengths
      const a = v[(i + n - 1) % n], b = v[(i + 1) % n];
      const d1 = norm(p[0] - a[0], p[1] - a[1]), d2 = norm(b[0] - p[0], b[1] - p[1]);
      const cr = d1[0] * d2[1] - d1[1] * d2[0], ang = Math.atan2(cr, d1[0] * d2[0] + d1[1] * d2[1]);
      return { ang, d1, d2, t: Math.abs(p[2] * Math.tan(ang / 2)) };
    });
    this.issues = [];
    for (let i = 0; i < n; i++) {
      const p = v[i], q = v[(i + 1) % n], A = T[i], B = T[(i + 1) % n];
      if (A.t > 1e-6) { const s0 = len; segs.push({ s: len, l: p[2] * Math.abs(A.ang), arc: 1, k: Math.sign(A.ang) / p[2], x: p[0] - A.d1[0] * A.t, z: p[1] - A.d1[1] * A.t, a: Math.atan2(A.d1[1], A.d1[0]) }); len += p[2] * Math.abs(A.ang); marks.push({ s: (s0 + len) / 2, o: p[3] || {}, s0, s1: len }); }
      else marks.push({ s: len, o: p[3] || {}, s0: len, s1: len });
      const e = Math.hypot(q[0] - p[0], q[1] - p[1]), l = e - A.t - B.t;
      if (l < -1e-6) this.issues.push(`edge ${i} short by ${(-l).toFixed(2)}`);
      if (l > 1e-6) { segs.push({ s: len, l, k: 0, x: p[0] + A.d2[0] * A.t, z: p[1] + A.d2[1] * A.t, a: Math.atan2(A.d2[1], A.d2[0]) }); len += l; }
    }
    // begin the lap on the longest straight, a little past its middle
    const st = segs.filter(s => !s.arc).sort((a, b) => b.l - a.l)[0], S0 = st.s + st.l * .55;
    const N = this.N = Math.round(len / DU); this.len = len; this.du = len / N;
    const F = () => new Float64Array(N); this.x = F(); this.y = F(); this.z = F(); this.a = F(); this.k = F(); this.bank = F(); this.slope = F(); this.kv = F();
    const raw = F();
    for (let i = 0; i < N; i++) {
      const s = (i * this.du + S0) % len; let g = segs[0]; for (const q of segs) if (q.s <= s + 1e-9) g = q;
      const d = s - g.s;
      if (!g.k) { this.x[i] = g.x + Math.cos(g.a) * d; this.z[i] = g.z + Math.sin(g.a) * d; this.a[i] = g.a; }
      else { const a = g.a + g.k * d; this.x[i] = g.x + (Math.sin(a) - Math.sin(g.a)) / g.k; this.z[i] = g.z - (Math.cos(a) - Math.cos(g.a)) / g.k; this.a[i] = a; }
      raw[i] = g.k;
      this.y[i] = keyed(marks.filter(m => m.o.h !== undefined).map(m => [m.s, m.o.h]), s, len);
      let bk = 0; for (const m of marks) if (m.o.bank) { let r = Math.min(Math.abs(wrap(s - m.s0, len)), Math.abs(wrap(s - m.s1, len))); const inside = wrap(s - m.s0, len) >= 0 && wrap(s - m.s1, len) <= 0; const w = inside ? 1 : 1 - smooth(r / 4.5); const kk = segs.find(q => q.arc && Math.abs(q.s - m.s0) < 1e-6).k; const c = w * m.o.bank * Math.sign(kk); if (Math.abs(c) > Math.abs(bk)) bk = c; }
      this.bank[i] = bk * Math.PI / 180;
    }
    for (let i = 0; i < N; i++) { let s = 0; for (let j = -3; j <= 3; j++) s += raw[(i + j + N) % N]; this.k[i] = s / 7; }
    const ys = this.y; for (let r = 0; r < 2; r++) { const c = ys.slice(); for (let i = 0; i < N; i++) { let s = 0; for (let j = -12; j <= 12; j++) s += c[(i + j + N) % N]; ys[i] = s / 25; } }
    for (let i = 0; i < N; i++) this.slope[i] = (ys[(i + 1) % N] - ys[(i + N - 1) % N]) / (2 * this.du);
    for (let i = 0; i < N; i++) this.kv[i] = (this.slope[(i + 1) % N] - this.slope[(i + N - 1) % N]) / (2 * this.du);
    // proximity check
    let worst = 99; for (let i = 0; i < N; i += 4) for (let j = i + 60; j < Math.min(N, i + N - 60); j += 4) { const d = Math.hypot(this.x[i] - this.x[j], this.z[i] - this.z[j]); if (Math.abs(ys[i] - ys[j]) < .95 && d < worst) worst = d; }
    this.clear = worst;
  }
  // interpolate a sampled array at centreline position u
  at(arr, u) { const f = mod(u, this.len) / this.du, i = Math.floor(f) % this.N, t = f - Math.floor(f); return arr[i] * (1 - t) + arr[(i + 1) % this.N] * t; }
  angle(u) { const f = mod(u, this.len) / this.du, i = Math.floor(f) % this.N, t = f - Math.floor(f); let b = this.a[(i + 1) % this.N] - this.a[i]; b = Math.atan2(Math.sin(b), Math.cos(b)); return this.a[i] + b * t; }
  // position on the road surface at centreline u, lateral offset d (positive toward the curvature-positive side)
  pos(u, d, out = {}) {
    const a = this.angle(u), nx = -Math.sin(a), nz = Math.cos(a), b = this.at(this.bank, u), c = Math.cos(b);
    out.x = this.at(this.x, u) + nx * d * c; out.z = this.at(this.z, u) + nz * d * c;
    out.y = this.at(this.y, u) + HALF * Math.sin(Math.abs(b)) - d * Math.sin(b);
    out.a = a; out.nx = nx; out.nz = nz; out.bank = b; return out;
  }
  laneLen(d) { let s = 0; for (let i = 0; i < this.N; i++) s += (1 - this.k[i] * d) * this.du; return s; }
  svg(w = 120, h = 74, pad = 9) {
    let a = 99, b = -99, c = 99, e = -99; for (let i = 0; i < this.N; i++) { a = Math.min(a, this.x[i]); b = Math.max(b, this.x[i]); c = Math.min(c, this.z[i]); e = Math.max(e, this.z[i]); }
    const s = Math.min((w - 2 * pad) / (b - a), (h - 2 * pad) / (e - c)), ox = (w - s * (b - a)) / 2, oz = (h - s * (e - c)) / 2;
    this.map = p => [ox + (p.x - a) * s, oz + (p.z - c) * s];
    let d = ''; for (let i = 0; i < this.N; i += 3) d += (i ? 'L' : 'M') + (ox + (this.x[i] - a) * s).toFixed(1) + ' ' + (oz + (this.z[i] - c) * s).toFixed(1);
    return d + 'Z';
  }
}
const norm = (x, y) => { const l = Math.hypot(x, y); return [x / l, y / l]; };
export const mod = (a, n) => ((a % n) + n) % n;
const wrap = (d, L) => { d = mod(d, L); return d > L / 2 ? d - L : d; };
export const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
function keyed(k, s, L) { if (!k.length) return 0; for (let i = 0; i < k.length; i++) { const a = k[i], b = k[(i + 1) % k.length], w = mod(b[0] - a[0], L) || L, d = mod(s - a[0], L); if (d <= w) return a[1] + (b[1] - a[1]) * smooth(d / w); } return 0; }
