// Slot car dynamics in SI units, integrated at 600 Hz.
// The guide pin is constrained to the slot. The body is a rigid bar that swings about that pin; the rear tyres
// follow a friction-circle model, so power, braking and cornering all compete for the same grip.
import { laneOffset, mod } from './track.js';
const G = 9.81, DT = 1 / 600;

export const SPECS = {
  gt:    { name: 'Vanta GT', mass: .074, Lr: .092, Lc: .056, I0: .000075, mu: 1.12, peak: .14, drop: .80, mag: 1.12, gear: 2.9, rw: .0098, brake: .42, tip: 1.05 },
  comet: { name: 'Comet 57', mass: .084, Lr: .096, Lc: .062, I0: .000100, mu: 1.06, peak: .22, drop: .93, mag: .98, gear: 2.95, rw: .0100, brake: .38, tip: 1.1 },
};
// Motor: a 12 V can motor, about 21 000 rpm free and 0.021 N·m at stall
const V0 = 12, W0 = 21000 * 2 * Math.PI / 60, STALL = .021;

export class Car {
  constructor(track, lane, spec, magnet, volts = 12) { this.pow = volts / V0;
    this.track = track; this.lane = lane; this.d = laneOffset(lane); this.spec = SPECS[spec]; this.kind = spec; this.magnet = magnet;
    this.place(-1.0);
  }
  place(u) { this.u = u; this.v = 0; this.b = 0; this.w = 0; this.off = 0; this.slip = 0; this.th = 0; this.wheel = 0; this.wspin = 0; this.fly = null; this.crest = 0; this.over = 0; this.fgl = 0; }
  // steady cornering speed limit at centreline u (m/s)
  vmax(u, margin = 1) {
    const s = this.spec, T = this.track, k = Math.abs(T.at(T.k, u)); if (k < .004) return 99;
    const kl = 10 * k / (1 - T.at(T.k, u) * this.d), b = Math.abs(T.at(T.bank, u));
    const Fm = s.mag * this.magnet, m = s.mass; // grip share needed at the rear axle is Lc/Lr of the total
    let a = (s.mu * (m * G * Math.cos(b) * .62 + Fm * .62) * s.Lr / s.Lc) / m + G * Math.sin(b) * 1.0;
    if (b > .05) a += s.mu * a * Math.sin(b);
    return Math.sqrt(a * margin / kl);
  }
  step(dt) { // dt in seconds of car time
    let ev = null; this.acc = (this.acc || 0) + dt; let n = 0;
    while (this.acc >= DT && n++ < 40) { this.acc -= DT; if (this.off) { this.air(DT); } else { const e = this.sub(DT); if (e) ev = e; } }
    return ev;
  }
  sub(h) {
    const T = this.track, s = this.spec, m = s.mass;
    const kc = T.at(T.k, this.u), f = 1 - kc * this.d, k = 10 * kc / f;           // lane curvature, 1/m
    const bank = T.at(T.bank, this.u), sl = T.at(T.slope, this.u), kv = 10 * T.at(T.kv, this.u), sb = Math.sin(bank), cb = Math.cos(bank);
    const v = this.v, an = v * v * k;
    // load on the car: gravity, centripetal help from banking, crests unloading the car, plus magnets
    const lat = an * cb - G * sb * 1;                                                  // demand along the road surface, toward +n
    let gz = G * cb / Math.sqrt(1 + sl * sl) + an * sb + v * v * kv; this.crest = gz;
    const load = Math.max(0, m * gz), Fm = s.mag * this.magnet;
    const Nr = load * .62 + Fm * .62, Nf = load * .38 + Fm * .38;
    // motor
    const wm = this.wspin * s.gear; let tq;
    if (this.th > .02) tq = STALL * (this.th * this.pow - wm / W0); else tq = -STALL * s.brake * wm / W0;
    if (this.cut > 0) { this.cut -= h; tq = -STALL * wm / W0; }
    // rear tyre
    const cB = Math.cos(this.b), sB = Math.sin(this.b), om = v * k + this.w;           // yaw rate
    const vx = v * cB, vy = -v * sB - s.Lr * om;                                       // rear contact patch velocity in body frame
    const ws = this.wspin * s.rw, sx = (ws - vx) / Math.max(.35, Math.abs(vx)), sy = -vy / Math.max(.35, Math.abs(vx));
    const S = Math.hypot(sx, sy) + 1e-9, pk = s.peak, mu = S < pk ? s.mu * (1.5 * S / pk - .5 * (S / pk) ** 3) : s.mu * (s.drop + (1 - s.drop) * Math.exp(-(S - pk) * 3.2));
    let Fx = mu * Nr * sx / S, Fy = mu * Nr * sy / S;
    const Iw = 1.1e-6 + 9e-8 * s.gear * s.gear;                                        // wheel plus reflected armature inertia
    // Rolling contact: while the tyre can carry the motor's pull it simply rolls; beyond that it spins or locks.
    const ay = Math.abs(sy), my = ay < pk ? s.mu * (1.5 * ay / pk - .5 * (ay / pk) ** 3) : s.mu * (s.drop + (1 - s.drop) * Math.exp(-(ay - pk) * 3.2)), Fy0 = Math.sign(sy) * my * Nr, Fr = tq * s.gear / s.rw, cap = Math.sqrt(Math.max(0, (s.mu * Nr) ** 2 - Fy0 * Fy0));
    if (Math.abs(ws - vx) < .16 && Math.abs(Fr) <= cap && (vx > .01 || Fr > 0)) { Fx = Fr; Fy = Fy0; this.wspin = Math.max(0, vx) / s.rw; }
    else { const w0 = this.wspin; this.wspin += (tq * s.gear - Fx * s.rw) * h / Iw; if ((this.wspin * s.rw - vx) * (w0 * s.rw - vx) < 0) this.wspin = vx / s.rw; }
    if (this.wspin < 0) this.wspin = 0;
    // yaw about the guide pin
    const I = s.I0 + m * s.Lc * s.Lc, tau = m * s.Lc * (lat * cB - (this.at || 0) * sB) - s.Lr * Fy - 2.2e-4 * this.w;
    this.w += tau / I * h; this.b += this.w * h;
    // body slides stop hard against the slot edges only near 80 degrees
    // guide pin side load, then along-slot motion
    const Fg = m * lat - Fy * cB - Fx * sB; this.fg = Fg;
    const drag = .010 * (load + Fm) + .0035 * v * v + .055 * Math.abs(Fg) + .02;
    const Fa = Fx * cB - Fy * sB - m * G * sl / Math.sqrt(1 + sl * sl);
    let a = (Fa - (v > 0 ? drag : 0)) / m; this.at = a; let nv = v + a * h; if (nv < 0) nv = 0; this.v = nv;
    this.u += nv * h * 10 / f; this.wheel += this.wspin * h;
    this.Nr = Nr; this.slip = Math.min(1, Math.abs(lat) * s.Lc / s.Lr * m / (s.mu * Nr + 1e-6)); this.scrub = Math.min(1, Math.max(0, S - pk) * 1.5) * Math.min(1, v / 1.2);
    // ways to leave the slot
    const hold = (m * Math.max(0, gz) * .9 + Fm * 1.05) * s.tip * 1.35; this.over = Math.abs(Fg) > hold ? this.over + h : Math.max(0, this.over - h * 2);
    this.lift = gz * m + Fm * .55 < 0 ? (this.lift || 0) + h : 0;
    if (Math.abs(this.b) > 1.02) return this.deslot('spin');
    if (this.over > .035) return this.deslot('side');
    if (this.lift > .03) return this.deslot('jump');
    return null;
  }
  deslot(why) {
    const p = this.track.pos(this.u, this.d), a = p.a, sl = this.track.at(this.track.slope, this.u), v = this.v;
    this.offU = this.u; this.off = 1e-6; this.offT = 0; this.why = why;
    this.fly = { x: p.x, y: p.y + .05, z: p.z, vx: Math.cos(a) * v * 10, vz: Math.sin(a) * v * 10, vy: Math.max(0, sl * v * 10) + (why === 'side' ? 5 : 2.5) + v, yaw: a + this.b, roll: 0, pitch: 0,
      wy: (this.track.at(this.track.k, this.u) * v * 10 + this.w) * 1, wr: (why === 'side' ? 9 : 3) * -Math.sign(this.track.at(this.track.k, this.u) || 1), wp: 0, b: 0 };
    this.v = 0; this.w = 0; return why;
  }
  air(h) { // tumbling on the table: ballistic with bounce and sliding friction
    this.off += h; const f = this.fly; if (f.rest) return;
    f.vy -= 98.1 * h; f.x += f.vx * h; f.y += f.vy * h; f.z += f.vz * h; f.yaw += f.wy * h; f.roll += f.wr * h; f.pitch += f.wp * h;
    const g = this.ground ? this.ground(f.x, f.z) : 0;
    if (f.y < g) { if (f.vy < -6) { this.hit = Math.min(1, -f.vy / 25); } f.y = g; f.vy = Math.abs(f.vy) * .28; if (f.vy < 1.5) f.vy = 0; f.wr *= .45; const s = Math.hypot(f.vx, f.vz), dec = Math.min(s, 45 * h + (f.vy ? s * .12 : 0)); if (s > 0) { f.vx -= f.vx / s * dec; f.vz -= f.vz / s * dec; } f.wy *= 1 - 5 * h; const t = Math.round(f.roll / Math.PI) * Math.PI; f.roll += (t - f.roll) * Math.min(1, 14 * h); if (s < .2 && !f.vy) f.rest = 1; }
    if (this.wall) this.wall(f);
  }
  reslot() { const u = this.offU; this.place(u); }
}

// The three classes: supply voltage, magnet strength and how fast the table clock runs against yours
export const CLASSES = {
  rookie: { name: 'Rookie', volts: 7.5, magnet: 1.35, clock: .62, skill: 0, note: '7.5 volts, strong magnets, table clock at 62%' },
  club: { name: 'Club', volts: 9.5, magnet: .9, clock: .74, skill: .3, note: '9.5 volts, standard magnets, clock at 74%' },
  pro: { name: 'Pro', volts: 12, magnet: .5, clock: .9, skill: .7, note: '12 volts, almost no magnet, clock at 90%' },
};
// A clean reference lap for medals, driven headless by the rival driver
export function parLap(track, lane, kind, cls) {
  const C = CLASSES[cls], c = new Car(track, lane, kind, C.magnet, C.volts), a = new Driver(c, .55, 3); a.r = () => .5; let t = 0, last = 0, best = 99, n = 0;
  while (t < 60 && n < 7) { c.th = a.control(1 / 60); c.step(1 / 60); if (c.off > .5) c.reslot(); t += 1 / 60; if (c.u > track.len * (n + 1)) { if (n) best = Math.min(best, t - last); last = t; n++; } }
  return best / C.clock;
}

// Rival driver: brakes for the next bend like a person would, with a skill margin, reaction delay and small mistakes.
export class Driver {
  constructor(car, skill, seed = 1) {
    this.car = car; this.skill = skill; this.r = mulberry(seed * 7919 + 13); this.mood = 1; this.t = 0;
    const T = car.track, N = T.N, vm = new Float64Array(N); for (let i = 0; i < N; i++) vm[i] = Math.min(9, car.vmax(i * T.du, 1));
    const dec = 7.5 + 3.5 * car.magnet; for (let r = 0; r < 2; r++) for (let i = N - 1; i >= 0; i--) { const j = (i + 1) % N, ds = T.du / 10 * (1 - T.k[i] * car.d); vm[i] = Math.min(vm[i], Math.sqrt(vm[j] ** 2 + 2 * dec * ds)); }
    for (let i = 0; i < N; i++) if (T.kv[i] < -.002) { const lim = Math.sqrt((9.81 + car.spec.mag * car.magnet * .4 / car.spec.mass) / (-10 * T.kv[i])); vm[i] = Math.min(vm[i], lim); }
    this.vm = vm;
  }
  control(dt) {
    const c = this.car, T = c.track; if (c.off) return 0; this.t -= dt;
    if (this.t < 0) { this.t = .5 + this.r() * 1.4; const e = (this.r() + this.r() - 1); this.mood = 1 + e * .055 * (1.25 - this.skill); if (this.r() < .035 * (1.35 - this.skill)) this.err = .5; }
    if (this.err > 0) { this.err -= dt; return .95; }                                         // now and then, ambition wins
    const u = c.u + c.v * 10 * .03, i = Math.floor(mod(u, T.len) / T.du) % T.N, tgt = this.vm[i] * (.75 + .115 * this.skill) * this.mood;
    const sp = c.spec, eq = c.wspin * sp.gear / W0 / c.pow;                                  // throttle that neither pulls nor brakes
    if (Math.abs(c.b) > .3) return Math.min(1, eq);                                          // tail out: hold it steady until it comes back
    const room = Math.sqrt(Math.max(.02, 1 - (c.slip * 1.04) ** 2)) * sp.mu * (c.Nr || 1) * sp.rw / sp.gear / STALL / c.pow; // grip left for the motor to use
    const want = (tgt - c.v) * 1.7 + (tgt - c.v > -.12 ? .03 : -.06), g = .78; return Math.max(0, Math.min(1, eq + Math.max(-room * g, Math.min(room * g, want))));
  }
}
export function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
