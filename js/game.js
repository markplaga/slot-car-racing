import * as T from 'three';
import { TRACKS, Track, LANES, laneOffset, mod } from './track.js';
import { Car, Driver, CLASSES, SPECS, parLap } from './physics.js';
import { buildCircuit, TOP } from './world.js';
import { ROOMS, buildRoom } from './rooms.js';
import { makeCar, preload, COLORS } from './cars.js';
import { View, Rig, CAMS, TIERS } from './view.js';
import { Audio } from './audio.js';
import { Local, Hand, Host, Pad, newCode, inClaude } from './input.js';
import { SHARE_URL } from './config.js';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], V = T.Vector3, isTouch = matchMedia('(pointer:coarse)').matches;
const store = { get(k, d) { try { return JSON.parse(localStorage['deslot.' + k]) ?? d; } catch { return d; } }, set(k, v) { try { localStorage['deslot.' + k] = JSON.stringify(v); } catch { } } };
const S = Object.assign({ mode: 'race', cls: 'rookie', track: 'hearth', room: 'eve', car: 'gt', lane: 1, rivals: 3, laps: 0, cam: 'follow', vol: .8, tier: 'auto', ctl: 'here', hand: 'squeeze' }, store.get('set', {}));
const save = () => store.set('set', S);
const RIV = ['Dot', 'Otis', 'Fern', 'Moss'], SEASON = [['hearth', 'eve'], ['eight', 'loft'], ['bowl', 'arcade'], ['serpent', 'shop'], ['grand', 'eve']], PTS = [10, 6, 4, 2];
const fmt = t => t == null || !isFinite(t) ? '–' : t >= 60 ? (t / 60 | 0) + ':' + (t % 60).toFixed(2).padStart(5, '0') : t.toFixed(2);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const say = (t, ms = 1800, big) => { const e = $('#msg'); e.textContent = t; e.className = big ? 'on big' : 'on'; clearTimeout(say.t); say.t = setTimeout(() => e.className = '', ms); };

const G = window.__game = { state: 'load', S, cars: [], pads: [] };
let view, rig, audio, local, hand, host, circuit, room, code, wake;

/* ---------- building the scene ---------- */
async function setRoom(id) { const n = G.rn = (G.rn || 0) + 1; busy(1); await frame(); const r = await buildRoom(id); if (n !== G.rn) return; room = G.room = r; G.roomId = id; view.setRoom(r); audio.room(r.tone, r.verb); await setTrack(S.track, true); busy(0); }
async function setTrack(id, force) {
  if (!force && G.trackId === id) return; G.trackId = id; const def = TRACKS.find(t => t.id === id), ro = ROOMS.find(r => r.id === (G.roomId || S.room)); if (circuit) { view.scene.remove(circuit); circuit.traverse(m => { m.geometry?.dispose?.(); }); }
  circuit = buildCircuit(def, ro.style); view.scene.add(circuit); G.track = circuit.userData.track; G.lights = circuit.userData.gantry; rig.setTrack(G.track); await field();
}
const others = () => [0, 1, 2, 3].filter(l => l !== S.lane);
// line the cars up: the player, any paired phones, then rivals
async function field() {
  const n = G.fn = (G.fn || 0) + 1, solo = S.mode === 'time', C = CLASSES[S.cls], T0 = G.track, list = [{ lane: S.lane, kind: S.car, who: 'me', name: 'You' }], free = others(), extra = G.pads.slice(S.ctl === 'phone' ? 1 : 0);
  if (!solo) { extra.slice(0, 3).forEach((id, i) => list.push({ lane: free.shift(), kind: S.car, who: id, name: 'Player ' + (i + 2) })); const k = Math.min(free.length, S.rivals); for (let i = 0; i < k; i++) list.push({ lane: free.shift(), kind: S.car, who: 'ai', name: RIV[i] }); }
  const meshes = await Promise.all(list.map(c => makeCar(c.kind, c.lane))); if (n !== G.fn) return; G.cars.forEach(c => view.scene.remove(c.mesh));
  G.cars = list.map((c, i) => { const p = new Car(T0, c.lane, c.kind, C.magnet, C.volts); p.ground = (x, z) => room?.fall && (Math.abs(x) > room.fall.X || Math.abs(z) > room.fall.Z) ? room.fall.y : 0; const lim = room?.lim || [30, 24]; p.wall = f => { for (const [a, va, m] of [['x', 'vx', lim[0] - .5], ['z', 'vz', lim[1] - .5]]) if (Math.abs(f[a]) > m) { f[a] = Math.sign(f[a]) * m; f[va] *= -.3; } }; const o = { ...c, p, mesh: meshes[i], ai: c.who === 'ai' ? new Driver(p, Math.max(0, Math.min(1, C.skill + (i - 2) * .16)), c.lane + 5 + i) : null, laps: [], lapAt: 0, best: null, done: 0, offs: 0, pos: new V(), fwd: new V(0, 0, 1), tk: 0, lean: 0, dive: 0 }; view.scene.add(o.mesh); return o; });
  G.me = G.cars[0]; ghostOff(); pose(0); rig.menuAz = G.track.angle(-1) + .42; if (G.state === 'menu') rig.snap = 0;
}
/* ---------- placing a car mesh from its physics ---------- */
const X = new V(), U = new V(), F = new V(), N3 = new V(), M = new T.Matrix4(), q1 = new T.Quaternion(), O = {};
function poseCar(mesh, tr, u, d, b, out, lean = 0, dive = 0) {
  tr.pos(u, d, O); const sl = tr.at(tr.slope, u), cb = Math.cos(O.bank), sb = Math.sin(O.bank); F.set(Math.cos(O.a), sl, Math.sin(O.a)).normalize(); N3.set(O.nx * cb, -sb, O.nz * cb); U.crossVectors(N3, F).normalize(); if (U.y < 0) U.negate(); X.copy(F).multiplyScalar(Math.cos(b)).addScaledVector(N3, Math.sin(b)); N3.crossVectors(U, X); M.makeBasis(N3, U, X); mesh.quaternion.setFromRotationMatrix(M); mesh.position.set(O.x, O.y + TOP, O.z).addScaledVector(X, -.42); mesh.userData.body.rotation.set(dive, 0, lean); mesh.userData.body.position.y = 0; if (out) { out.pos.copy(mesh.position); out.fwd.copy(X); }
}
function pose(dt) {
  for (const c of G.cars) {
    const p = c.p, m = c.mesh, ud = m.userData;
    if (p.off && p.fly) { const f = p.fly; m.position.set(f.x, f.y + TOP * (f.rest ? .3 : 1) + .22 * Math.abs(Math.sin(f.roll)), f.z); q1.setFromAxisAngle(U.set(0, 1, 0), Math.PI / 2 - f.yaw); m.quaternion.copy(q1).multiply(new T.Quaternion().setFromAxisAngle(U.set(0, 0, 1), f.roll)); c.pos.copy(m.position); ud.sh.visible = ud.lamp.visible = false; }
    else { const la = Math.max(-1, Math.min(1, (p.v * p.v * 10 * G.track.at(G.track.k, p.u)) / 45)), dv = Math.max(-1, Math.min(1, (p.at || 0) / 22)); const k = Math.min(1, dt * 14); c.lean += (la * .07 - c.lean) * k; c.dive += (-dv * .028 - c.dive) * k; poseCar(m, G.track, p.u, p.d, p.b, c, c.lean, c.dive); const j = p.v * .0016; ud.body.position.y = Math.sin(p.u * 9 + c.lane) * j; ud.sh.visible = true; ud.lamp.visible = lampOn > 0; ud.lamp.material.opacity = .55 * lampOn; }
    for (const w of ud.wheels) { w.rotation.x += (w.userData.dir || 1) * p.wspin * dt * CLASSES[S.cls].clock; if (w.userData.front) w.userData.front.rotation.y = (w.userData.dir < 0 ? Math.PI : 0) - Math.max(-.6, Math.min(.6, p.b)); }
    if (ud.tail) ud.tail.emissiveIntensity = p.th < .05 && p.v > .3 ? 7 : .8;
  }
}
let lampOn = 0;
/* ---------- sparks ---------- */
const SP = 180; let spark; function mkSparks() { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(SP * 6), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(SP * 6), 3)); spark = new T.LineSegments(g, new T.LineBasicMaterial({ vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false })); spark.frustumCulled = false; spark.L = Array.from({ length: SP }, () => ({ l: 0 })); spark.i = 0; view.scene.add(spark); }
function emit(p, n, v, sp) { for (let i = 0; i < n; i++) { const s = spark.L[spark.i = (spark.i + 1) % SP]; s.x = p.x; s.y = p.y + .06; s.z = p.z; const a = Math.random() * 6.28, r = Math.random() * sp; s.vx = v.x * .4 + Math.cos(a) * r; s.vz = v.z * .4 + Math.sin(a) * r; s.vy = 2 + Math.random() * sp * .8; s.l = s.m = .12 + Math.random() * .3; } }
function sparks(dt) { const P = spark.geometry.attributes.position.array, C = spark.geometry.attributes.color.array; spark.L.forEach((s, i) => { const j = i * 6; if (s.l <= 0) { P[j + 1] = P[j + 4] = -99; return; } s.l -= dt; s.vy -= 40 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.y < TOP + .01 && s.vy < 0) s.vy *= -.35; P[j] = s.x; P[j + 1] = s.y; P[j + 2] = s.z; P[j + 3] = s.x - s.vx * .022; P[j + 4] = s.y - s.vy * .022; P[j + 5] = s.z - s.vz * .022; const e = Math.max(0, s.l / s.m); C[j] = 9 * e; C[j + 1] = 5 * e * e; C[j + 2] = 2 * e * e * e; C[j + 3] = C[j + 4] = C[j + 5] = 0; }); spark.geometry.attributes.position.needsUpdate = spark.geometry.attributes.color.needsUpdate = true; }

/* ---------- ghost for time attack ---------- */
const key = () => [S.track, S.cls, S.car, S.lane].join('.');
function ghostOff() { if (G.gm) { view.scene.remove(G.gm); G.gm = null; } G.ghost = null; }
async function ghostOn() { ghostOff(); const g = store.get('ghost.' + key()); if (!g) return; const m = await makeCar(S.car, S.lane); m.traverse(x => { if (x.isMesh) { x.castShadow = false; if (x !== m.userData.sh && x !== m.userData.lamp) { x.material = new T.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: .16, depthWrite: false, blending: T.AdditiveBlending }); } } }); m.userData.sh.visible = m.userData.lamp.visible = false; m.visible = false; if (S.mode !== 'time') return; view.scene.add(m); G.gm = m; G.ghost = g; }

/* ---------- race control ---------- */
const laps = () => S.laps || TRACKS.find(t => t.id === S.track).laps;
async function start() {
  audio.start(); audio.tune([[523, 0, .08], [784, .08, .12]]); if (S.season && S.mode === 'season') { const [t, r] = SEASON[S.season.i]; S.track = t; if (S.room !== r || G.roomId !== r) { S.room = r; await setRoom(r); } else await setTrack(t); }
  await field(); G.par = parLap(G.track, S.lane, S.car, S.cls); if (S.mode === 'time') await ghostOn(); G.lapsN = S.mode === 'time' ? Infinity : laps(); show('race'); G.state = 'grid'; G.t = 0; G.clock = 0; G.lit = 0; G.go = 2.2 + 5 * .75 + .35 + Math.random() * 1.3; G.order = []; rig.mode = S.cam; rig.snap = 1; rig.az = 0; G.rec = []; hud(1); try { wake = await navigator.wakeLock?.request('screen'); } catch { } say(S.mode === 'time' ? 'Time attack' : G.lapsN + ' laps', 1500, 1);
}
function leave() { G.state = 'menu'; audio.quiet?.(); G.lights?.forEach(l => l.emissiveIntensity = 0); show('menu'); field(); wake?.release?.().catch(() => { }); rig.snap = 0; sync(); }
function throttle(c) { if (c.who === 'ai') return c.ai.control(1 / 60); if (c.who === 'me') { const l = local.v; if (S.ctl === 'hand' && hand.on) return Math.max(l, hand.value()); if (S.ctl === 'phone' && G.pads[0]) return Math.max(l, host.value(G.pads[0])); return l; } return host.value(c.who); }
function step(dt) {
  const C = CLASSES[S.cls], st = G.state; G.t += dt; if (st === 'grid') { const n = Math.max(0, Math.min(5, Math.floor((G.t - 2.2) / .75) + 1)); if (n !== G.lit) { G.lit = n; if (n) audio.beep(440, .18, .14); } G.lights.forEach((l, i) => l.emissiveIntensity = i < n ? 16 : 0); if (G.t > G.go) { G.state = 'race'; G.clock = 0; G.lights.forEach(l => l.emissiveIntensity = 0); audio.beep(880, .5, .17); say('Go', 900, 1); } }
  if (st === 'race' || st === 'done') G.clock += dt;
  for (const c of G.cars) {
    const p = c.p; let th = throttle(c); c.raw = th;
    if (st === 'grid') { if (th > .3 && c.who !== 'ai' && G.lit > 0 && !c.jump) { c.jump = 1; if (c.who === 'me') say('Jump start: power cut for one second', 2200); } p.th = 0; continue; }
    if (c.jump === 1) { c.jump = 2; c.hold = 1; } if (c.hold > 0) { c.hold -= dt; th = 0; } if (c.done) th = Math.min(th, 0) || (p.v > 1.6 ? 0 : .22); p.th = th;
    const u0 = p.u, ev = p.step(dt * C.clock);
    if (ev) { c.offs++; emit(c.pos, 26, F.copy(c.fwd).multiplyScalar(18), 14); audio.hit(c === G.me ? .9 : .4, 210); if (c === G.me) { rig.shake = 1; say({ spin: 'Tail out: deslotted', side: 'Too fast: thrown from the slot', jump: 'Airborne' }[ev], 1700); buzz(120); } c.offR = 0; }
    if (p.hit) { audio.hit(p.hit * (c === G.me ? .8 : .35), 130); p.hit = 0; }
    if (p.off) { c.offR += dt; if (c.offR > (S.cls === 'rookie' ? 1.7 : 2.3)) { p.reslot(); audio.tick(.3); if (c === G.me) rig.snap = rig.mode === 'side' ? 1 : 0; } }
    const kj = Math.floor(p.u / 3.6); if (kj !== c.kj) { c.kj = kj; if (c === G.me && !p.off) audio.tick(Math.min(.09, p.v * .014)); }
    if (p.scrub > .5 && p.v > 2 && Math.random() < dt * 7) emit(c.pos, 1, F.copy(c.fwd).multiplyScalar(p.v * 8), 5);
    const L = G.track.len; if (Math.floor(p.u / L) > Math.floor(u0 / L) && u0 > -2 && p.u > 1 * L * .5) lap(c);
  }
  // tails that swing wide knock the car alongside
  for (let i = 0; i < G.cars.length; i++) for (let j = i + 1; j < G.cars.length; j++) { const a = G.cars[i], b = G.cars[j]; if (a.p.off || b.p.off || Math.abs(a.lane - b.lane) !== 1 || a.pos.distanceToSquared(b.pos) > 2.6) continue; for (const s of [-.45, 0, .42]) for (const r of [-.45, 0, .42]) { const dx = b.pos.x + b.fwd.x * r - a.pos.x - a.fwd.x * s, dz = b.pos.z + b.fwd.z * r - a.pos.z - a.fwd.z * s, d = Math.hypot(dx, dz), pen = .6 - d; if (pen > 0 && d > 0) { const la = s - .42, lb = r - .42, k = 26 * pen / d; a.p.w += (a.fwd.x * dz - a.fwd.z * dx) * -la * k * -1 * -1 * dt * 60 * -.35; b.p.w += (b.fwd.x * dz - b.fwd.z * dx) * lb * k * dt * 60 * -.35; if ((G.bt || 0) < G.t) { G.bt = G.t + .15; audio.hit(.22, 320); emit(b.pos, 4, F.copy(b.fwd).multiplyScalar(10), 6); } } } }
  if (S.mode === 'time' && G.state === 'race') { const me = G.me, p = me.p, t = G.clock - me.lapAt; if (me.laps0 && !p.off) { const k = Math.floor(t * 30); while (G.rec.length <= k * 2) G.rec.push(Math.round(mod(p.u, G.track.len) * 100) / 100, Math.round(p.b * 100) / 100); } if (G.gm) { const g = G.ghost.d, k = t * 30, i = Math.floor(k) * 2; if (me.laps0 && i + 3 < g.length) { let u1 = g[i], u2 = g[i + 2]; if (u2 < u1 - 5) u2 += G.track.len; G.gm.visible = true; poseCar(G.gm, G.track, u1 + (u2 - u1) * (k % 1), laneOffset(S.lane), g[i + 1]); } else G.gm.visible = false; } }
}
function lap(c) {
  const t = G.clock - c.lapAt, flying = c.laps0; c.lapAt = G.clock; c.laps0 = 1; const me = c === G.me;
  c.laps.push(t); if (S.mode === 'time') { if (me && !flying) { G.rec = []; say('Lap started', 900); } else if (me) { const pb = store.get('best.' + key()); if (c.best == null || t < c.best) c.best = t; if (c.offs === c.offs0 && (pb == null || t < pb)) { store.set('best.' + key(), t); store.set('ghost.' + key(), { d: G.rec.slice() }); say(fmt(t) + (pb ? '  best by ' + (pb - t).toFixed(2) : '  first time set'), 2400, 1); audio.tune([[784, 0, .09], [988, .09, .09], [1319, .18, .22]]); ghostOn(); } else say(fmt(t) + (pb ? '  +' + (t - pb).toFixed(2) : ''), 1700, 1); G.rec = []; } c.offs0 = c.offs; return; }
  if (c.laps.length > 1 && (c.best == null || t < c.best)) c.best = t; const n = c.laps.length; if (me && !c.done) { const left = G.lapsN - n; if (left === 1) { say('Final lap', 1600, 1); audio.beep(990, .3, .13); } else if (left > 0) audio.beep(660, .06, .06); }
  if (n >= G.lapsN && !c.done) { c.done = G.clock; G.order.push(c); if (me) finish(); else if (c.who !== 'ai') say(c.name + ' finishes', 1500); }
}
const ranked = () => [...G.cars].sort((a, b) => (a.done && b.done) ? a.done - b.done : a.done ? -1 : b.done ? 1 : b.p.u - a.p.u);
function finish() {
  G.state = 'done'; const r = ranked(), pos = r.indexOf(G.me) + 1; audio.tune(pos === 1 ? [[523, 0, .12], [659, .12, .12], [784, .24, .12], [1047, .36, .5]] : [[523, 0, .12], [440, .14, .3]]); say(['First', 'Second', 'Third', 'Fourth'][pos - 1], 2600, 1); rig.mode = 'side'; rig.snap = 1;
  if (S.mode === 'season') { const s = S.season; r.forEach((c, i) => { const k = c.who === 'me' ? 'You' : c.name; s.pts[k] = (s.pts[k] || 0) + PTS[i]; }); s.i++; s.over = s.i >= SEASON.length; save(); }
  const b = store.get('race.' + S.track + '.' + S.cls); if (!b || pos < b) store.set('race.' + S.track + '.' + S.cls, pos); setTimeout(() => { if (G.state === 'done') results(); }, 2600);
}
function results() {
  $('#msg').className = '';
  const r = ranked(), lead = r[0].done || G.clock; $('#res h2').textContent = ['You won it', 'Second place', 'Third place', 'Fourth place'][r.indexOf(G.me)]; $('#resT').innerHTML = r.map((c, i) => `<tr class="${c === G.me ? 'me' : ''}"><td>${i + 1}</td><td><i style="background:${COLORS[c.lane].css}"></i>${esc(c.name)}</td><td>${c.done ? (i ? '+' + (c.done - lead).toFixed(2) : fmt(c.done)) : 'running'}</td><td>${fmt(c.best)}</td><td>${c.offs}</td></tr>`).join('');
  const s = S.season, on = S.mode === 'season'; $('#resS').hidden = !on; if (on) { const p = Object.entries(s.pts).sort((a, b) => b[1] - a[1]); $('#resS').innerHTML = `<h3>${s.over ? (p[0][0] === 'You' ? 'You are the champion' : esc(p[0][0]) + ' takes the title') : 'Season after round ' + s.i + ' of ' + SEASON.length}</h3>` + p.map(([n, v]) => `<div class="pt"><span>${esc(n)}</span><b style="width:${v / Math.max(1, p[0][1]) * 100}%"></b><em>${v}</em></div>`).join(''); } $('#again').textContent = on ? (s.over ? 'New season' : 'Next round') : 'Race again'; show('res'); $('#again').focus({ preventScroll: true });
}
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { } };

/* ---------- on-screen ---------- */
function show(n) { document.body.dataset.s = n; local.live = n === 'race'; }
function busy(b) { $('#busy').hidden = !b; }
const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r)));
let hudT = 0; function hud(force) {
  const me = G.me; if (!me) return; const p = me.p, th = me.raw || 0; $('#pw').style.transform = `scaleY(${th})`; const g = p.off ? 0 : Math.min(1, Math.max(p.slip * .8, Math.abs(p.b) / 1.02)); $('#gr').style.transform = `scaleY(${g})`; $('#gr').style.background = g > .82 ? '#ff3a30' : g > .6 ? '#ffc21f' : '#fff'; const now = performance.now(); if (!force && now - hudT < 90) return; hudT = now;
  const r = ranked(), pos = r.indexOf(me) + 1; if (S.mode === 'time') { const pb = store.get('best.' + key()); $('#pos').innerHTML = me.laps0 ? fmt(G.clock - me.lapAt) : 'Out lap'; $('#lap').textContent = 'Best ' + fmt(pb) + '   Target ' + fmt(medal(pb)); } else { $('#pos').innerHTML = pos + `<small>/${G.cars.length}</small>`; $('#lap').textContent = 'Lap ' + Math.min(G.lapsN, me.laps.length + 1) + ' of ' + G.lapsN; }
  $('#board').innerHTML = S.mode === 'time' ? '' : r.map(c => `<li class="${c === me ? 'me' : ''}"><i style="background:${COLORS[c.lane].css}"></i>${esc(c.name)}<span>${c.p.off ? 'off' : c.laps.length ? fmt(c.laps[c.laps.length - 1]) : ''}</span></li>`).join(''); $('#spd').textContent = (p.v * 3.6 * 32).toFixed(0);
  const mp = $('#dots'); if (mp.dataset.k !== G.trackId + G.cars.length) { mp.dataset.k = G.trackId + G.cars.length; const d = G.track.svg(120, 74); $('#mapP').setAttribute('d', d); mp.innerHTML = G.cars.map(c => `<circle r="${c === me ? 4.4 : 3.2}" fill="${COLORS[c.lane].css}" stroke="#fff" stroke-width="${c === me ? 1.4 : 0}"/>`).join(''); } [...mp.children].forEach((e, i) => { const c = G.cars[i]; if (!c) return; const [x, y] = G.track.map(c.pos); e.setAttribute('cx', x); e.setAttribute('cy', y); });
}
const MED = [['Gold', .985], ['Silver', 1.05], ['Bronze', 1.17]], medal = pb => { for (const [n, k] of [...MED].reverse()) if (pb == null || pb > G.par * k) return G.par * k; return G.par * MED[0][1]; };
const medName = (pb, par) => pb == null ? '' : (MED.find(m => pb <= par * m[1]) || [''])[0];

const seg = (id, opts, cur) => `<div class="seg" role="group" data-k="${id}">${opts.map(([v, l]) => `<button data-v="${v}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('')}</div>`;
const tcache = {}; const tk = d => tcache[d.id] ||= new Track(d);
function sync() {
  save(); const t = TRACKS.find(x => x.id === S.track), r = ROOMS.find(x => x.id === S.room), C = CLASSES[S.cls], tab = G.tab || 'race'; $$('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === tab)); rig && (rig.menu = tab === 'track' ? 'track' : tab === 'room' ? 'room' : 'race');
  $('#sum').textContent = S.mode === 'season' ? `Season, round ${Math.min((S.season?.i || 0) + 1, 5)} of 5` : `${t.name}, ${r.name}`; $('#go').textContent = { race: 'Race', time: 'Set a time', season: S.season && !S.season.over && S.season.i ? 'Next round' : 'Start season' }[S.mode]; const P = $('#panel');
  if (tab === 'race') P.innerHTML = `<div class="rows"><label>Event</label>${seg('mode', [['race', 'Race'], ['time', 'Time attack'], ['season', 'Season']], S.mode)}<label>Class</label>${seg('cls', Object.entries(CLASSES).map(([k, c]) => [k, c.name]), S.cls)}${S.mode === 'race' ? `<label>Rivals</label>${seg('rivals', [[1, 1], [2, 2], [3, 3]], S.rivals)}<label>Laps</label>${seg('laps', [[0, 'Usual ' + t.laps], [5, 5], [15, 15], [30, 30]], S.laps)}` : ''}</div><p>${esc(S.mode === 'time' ? 'Alone on the track with the ghost of your best lap. ' : S.mode === 'season' ? 'Five tracks, four rooms, points for every finish. ' : '')}${C.note}.</p>`;
  if (tab === 'track') P.innerHTML = `<div class="cards">${TRACKS.map(d => { const k = tk(d), b = store.get('best.' + [d.id, S.cls, S.car, S.lane].join('.')), w = store.get('race.' + d.id + '.' + S.cls); return `<button class="card" data-k="track" data-v="${d.id}" aria-pressed="${d.id === S.track}"><svg viewBox="0 0 120 74"><path d="${k.svg()}"/></svg><b>${d.name}</b><span>${(k.len / 10).toFixed(1)} m${b ? ', best ' + fmt(b) : ''}${w ? ', finished P' + w : ''}</span></button>`; }).join('')}</div><p>${esc(t.blurb)}</p>`;
  if (tab === 'room') P.innerHTML = `<div class="cards">${ROOMS.map(d => `<button class="card rm ${d.id}" data-k="room" data-v="${d.id}" aria-pressed="${d.id === S.room}"><b>${d.name}</b><span>${esc(d.blurb)}</span></button>`).join('')}</div>`;
  if (tab === 'car') P.innerHTML = `<div class="rows"><label>Car</label>${seg('car', Object.entries(SPECS).map(([k, c]) => [k, c.name]), S.car)}<label>Lane</label><div class="seg" data-k="lane">${COLORS.map((c, i) => `<button data-v="${i}" aria-pressed="${i === S.lane}"><i style="background:${c.css}"></i>${c.n}</button>`).join('')}</div></div><p>${S.car === 'gt' ? 'Low, light and strongly held down. Huge grip that lets go all at once.' : 'Heavy steel-era racer. The tail slides early and gives you time to catch it.'}</p>`;
  if (tab === 'ctl') ctlPanel(P); const el = P.querySelector('.cards [aria-pressed=true]'); if (el && G.tabNew) { G.tabNew = 0; el.scrollIntoView({ inline: 'center', block: 'nearest' }); }
}
const link = () => (SHARE_URL || location.href.split('#')[0]) + '#pad-' + code;
function ctlPanel(P) {
  const base = `<div class="rows"><label>Trigger</label>${seg('ctl', [['here', 'This device'], ['phone', 'Another device'], ['hand', 'Hand camera']], S.ctl)}</div>`;
  if (S.ctl === 'here') P.innerHTML = base + `<p>${isTouch ? 'Hold the red trigger and slide your thumb up for more power. Let go and the motor brakes.' : 'Hold Space, W or the up arrow. Add Shift for half power, or drag the on-screen trigger for full control. A gamepad trigger works too.'}</p>`;
  if (S.ctl === 'phone') { P.innerHTML = base + `<div class="pair"><div id="qr"></div><div><p id="pst"></p><p class="code">${code || ''}</p><p>${inClaude() ? 'Open this same page on the second device, signed in to Claude, press “Use as controller” and enter the code. Or scan.' : 'Scan with the second device, or open this page there and press “Use as controller”.'} The first one drives your car. Up to three more people can join and take over rival lanes.</p><button id="cp" class="lite">Copy link</button></div></div>`; pairing(); }
  if (S.ctl === 'hand') P.innerHTML = base + `<div class="rows"><label>Gesture</label>${seg('hand', [['squeeze', 'Squeeze a fist'], ['pinch', 'Pinch'], ['height', 'Raise hand']], S.hand)}</div><div class="acts"><button id="hs" class="lite">${hand.on ? 'Turn camera off' : 'Turn camera on'}</button>${hand.on ? '<button id="hc" class="lite">Calibrate</button>' : ''}</div><p id="hst">${hand.on ? 'Tracking. The bar under your picture shows the throttle. Drop your hand out of view and the power cuts.' : 'Your camera picture stays on this device. Nothing is recorded or sent.'}</p>`;
  $('#cp') && ($('#cp').onclick = async e => { try { await navigator.clipboard.writeText(link()); e.target.textContent = 'Copied'; } catch { e.target.textContent = link(); } }); $('#hs') && ($('#hs').onclick = handToggle); $('#hc') && ($('#hc').onclick = async () => { const o = t => { const e = $('#hst'); if (e) e.textContent = t; }; try { await hand.calibrate(t => { o(t); audio.beep(700, .08, .08); }); o('Calibrated to your hand.'); } catch (e) { o(e.message === 'same' ? 'Those two poses looked the same. Try again with a bigger difference.' : 'I could not see your hand. Move it into the picture and try again.'); } });
}
async function pairing() {
  const st = t => { const e = $('#pst'); if (e) e.textContent = t; }; code ||= newCode(); $('.code') && ($('.code').textContent = code); try { const q = window.qrcode(0, 'M'); q.addData(link()); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) { console.warn(e); }
  const cnt = () => st(G.pads.length ? (G.pads.length === 1 ? 'Connected. It drives your car.' : G.pads.length + ' controllers connected.') : 'Waiting for a controller'); if (host?.ok) return cnt(); if (host) return; st('Opening a channel'); host = new Host(code);
  host.onpads = () => { const was = G.pads.length; G.pads = [...host.pads.keys()].slice(0, 4); if (G.pads.length > was) { audio.beep(880, .1, .1); if (G.state === 'race') say('Controller connected', 1400); } else if (G.state === 'race' && G.pads.length < was) say('Controller lost. Use this device or reconnect', 2600); cnt(); if (G.state === 'menu') field(); };
  try { await host.open(); host.ok = 1; cnt(); clearInterval(G.hi); G.hi = setInterval(tell, 140); } catch (e) { console.warn('pairing', e); host = null; st(inClaude() ? 'Pairing is not available in this view. Open the game from its own page while signed in to Claude.' : 'Could not reach the pairing service. Check the connection and try again.'); }
}
function tell() { if (!host?.ok || !G.pads.length) return; const r = ranked(); const o = {}; G.pads.forEach((id, i) => { const c = i === 0 && S.ctl === 'phone' ? G.me : G.cars.find(c => c.who === id); if (c) o[id] = { l: c.lane, p: r.indexOf(c) + 1, n: c.laps.length, off: c.p.off ? 1 : 0, g: +Math.min(1, Math.max(c.p.slip * .8, Math.abs(c.p.b))).toFixed(1), t: c.laps.length ? +c.laps[c.laps.length - 1].toFixed(2) : 0, d: c.done ? 1 : 0 }; }); host.send({ st: G.state, N: isFinite(G.lapsN) ? G.lapsN : 0, k: G.cars.length, lit: G.lit || 0, c: o }); let go = 0; for (const id of G.pads) { const q = host.pads.get(id); if (q && q.go !== (q.g0 ?? q.go)) go = 1; if (q) q.g0 = q.go; } if (go && G.state === 'menu') start(); else if (go && document.body.dataset.s === 'res') $('#again').click(); }
async function handToggle() { const st = t => { const e = $('#hst'); if (e) e.textContent = t; }; if (hand.on) { hand.stop(); $('#camv').hidden = true; sync(); return; } $('#camv').hidden = false; hand.mode = S.hand; try { await hand.start($('#cam'), $('#camc'), st); sync(); } catch (e) { console.warn('hand', e); hand.stop(); $('#camv').hidden = true; sync(); st(e.name === 'NotAllowedError' ? (inClaude() ? 'The camera is not available here. In a desktop browser, allow it and try again. The Claude phone app does not pass the camera to pages, so use the GitHub version there.' : 'The camera was refused. Allow it for this site in the browser settings, then try again.') : e.name === 'NotFoundError' || e.message === 'nocam' ? 'No camera found on this device.' : 'The hand model could not start on this device.'); } }

/* ---------- this page as a controller ---------- */
async function padPage(c) {
  document.body.dataset.s = 'pad'; busy(0); const st = t => $('#ps').textContent = t; const L = new Local(); L.live = 1; const tz = $('#ptz'); L.bind(tz); const P = new Pad(c); st('Connecting to the track'); let off = 0, lit = -1; P.onstate = (s, id) => { if (!s) { st('The track has gone. Keep this page open'); return; } const m = s.c?.[id]; if (!m) { st(s.st === 'menu' ? 'Connected. Start when you are ready' : 'Connected. You are in the next race'); $('#pgo').hidden = s.st !== 'menu' && s.st !== 'done'; return; } document.body.style.setProperty('--lane', COLORS[m.l & 3].css); $('#pp').textContent = s.st === 'menu' ? COLORS[m.l & 3].n + ' lane' : m.p + ' of ' + s.k; st(s.st === 'menu' ? 'Connected' : s.st === 'grid' ? (s.lit ? 'Lights ' + s.lit : 'Get ready') : m.d ? 'Finished' : m.off ? 'Deslotted' : 'Lap ' + Math.min(s.N || 999, m.n + 1) + (s.N ? ' of ' + s.N : '') + (m.t ? ', last ' + fmt(m.t) : '')); $('#pgo').hidden = !(s.st === 'menu' || s.st === 'done'); if (m.off && !off) buzz([90, 40, 140]); off = m.off; if (s.st === 'grid' && s.lit !== lit) { lit = s.lit; buzz(25); } };
  $('#pgo').onclick = () => { P.go++; P.tx?.(); }; const loop = () => { P.v = L.update(1 / 60); $('#ptf').style.transform = `scaleY(${P.v})`; requestAnimationFrame(loop); }; loop(); try { await P.open(); st('Connected'); try { await navigator.wakeLock?.request('screen'); } catch { } } catch (e) { console.warn(e); st(inClaude() ? 'Could not join. Open the game on the other device first, signed in to Claude, and check the code.' : 'Could not find that track. Check the code and that the game is open on the other device.'); $('#prt').hidden = false; $('#prt').onclick = () => { $('#prt').hidden = true; padPage(c); }; }
}

/* ---------- boot ---------- */
async function boot() {
  const m = location.hash.match(/^#pad-([a-z0-9]{4})$/i); if (m) return padPage(m[1].toLowerCase());
  audio = new Audio(); audio.vol = S.vol; local = new Local(); hand = new Hand(); hand.mode = S.hand; local.bind($('#trig')); addEventListener('hashchange', () => /^#pad-/.test(location.hash) && location.reload());
  try { view = G.view = new View($('#gl')); } catch (e) { $('#busy').textContent = 'This browser could not start 3D graphics. Try Chrome, Edge or Safari with hardware acceleration on.'; console.error(e); return; }
  view.setTier(S.tier === 'auto' ? (isTouch || innerWidth < 900 ? 'medium' : 'medium') : S.tier); rig = G.rig = new Rig(view); mkSparks(); addEventListener('resize', () => view.resize()); show('menu'); busy(1); await Promise.all([preload(), document.fonts?.load('800 40px "Saira Condensed"').catch(() => { })]); G.state = 'menu'; if (S.season && S.season.over) S.season = null; await setRoom(S.room); sync(); $('#vol').value = S.vol; if (!S.seen) { S.seen = 1; save(); }
  let last = performance.now(), acc = 0; const H = 1 / 120; const tick = now => {
    requestAnimationFrame(tick); let dt = (now - last) / 1000; last = now; if (dt > .25) dt = .25; if (G.pause || !room || !G.me) { if (G.pause) return; return; } local.update(dt); const run = G.state === 'grid' || G.state === 'race' || G.state === 'done'; if (run) { acc += dt; while (acc >= H) { acc -= H; step(H); } } G.advance(dt, run); view.pace(dt * 1000);
  }; requestAnimationFrame(tick);
}
G.advance = (dt, run) => { G.now = (G.now || 0) + dt; const dk = ROOMS.find(r => r.id === G.roomId)?.dark || 0; lampOn = dk; pose(dt); sparks(dt); room.tick.forEach(f => f(G.now)); const me = G.me; rig.update(dt, { pos: me.pos, fwd: me.fwd, speed: me.p.v }, run); if (audio.c) { const right = new V().setFromMatrixColumn(view.cam.matrixWorld, 0); G.cars.forEach((c, i) => { const d = c.pos.distanceTo(view.cam.position), p = c.p; X.copy(c.pos).sub(view.cam.position).normalize(); audio.car(i, run ? p.wspin * p.spec.gear * 9.55 * CLASSES[S.cls].clock : 0, .3 + p.th * .7, p.off ? 0 : p.scrub || 0, p.v, (c === me ? 1.15 : .5) * Math.min(1, 12 / (d + 3)), X.dot(right)); }); } if (run) hud(); view.render(G.now); };

/* ---------- wiring ---------- */
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; G.tab = b.dataset.t; G.tabNew = 1; audio.start(); audio.beep(520, .03, .03); sync(); };
$('#panel').addEventListener('click', async e => {
  const b = e.target.closest('[data-v]'); if (!b) return; const k = b.dataset.k || b.closest('[data-k]').dataset.k; let v = b.dataset.v; if (['rivals', 'laps', 'lane'].includes(k)) v = +v; if (S[k] === v) return; S[k] = v; audio.start(); audio.beep(640, .035, .035); if (k === 'mode' && v === 'season') { if (!S.season || S.season.over) S.season = { i: 0, pts: {}, over: false }; }
  const x = $('#panel .cards')?.scrollLeft; sync(); if (x != null && $('#panel .cards')) $('#panel .cards').scrollLeft = x; if (k === 'hand') hand.mode = v; if (k === 'ctl' && v !== 'hand' && hand.on) { hand.stop(); $('#camv').hidden = true; } if (k === 'room') await setRoom(v); else if (k === 'track') await setTrack(v); else if (['car', 'lane', 'rivals', 'mode', 'cls', 'ctl'].includes(k)) await field();
});
$('#go').onclick = () => { if (G.state !== 'menu' || !$('#busy').hidden) return; if (S.mode === 'season' && (!S.season || S.season.over)) S.season = { i: 0, pts: {}, over: false }; start(); };
$('#again').onclick = () => { if (S.mode === 'season' && S.season.over) S.season = { i: 0, pts: {}, over: false }; start(); }; $('#home').onclick = leave;
$('#camb').onclick = () => { const i = CAMS.findIndex(c => c[0] === rig.mode); const n = CAMS[(i + 1) % CAMS.length]; rig.mode = S.cam = n[0]; rig.snap = n[0] === 'side' ? 1 : 0; rig.h.copy(G.me.fwd); say(n[1], 900); save(); };
const pause = on => { if (!['grid', 'race', 'done'].includes(G.state)) return; G.pause = on; $('#pau').hidden = !on; if (on) { audio.quiet(); $('#res2').focus({ preventScroll: true }); } }; $('#pb').onclick = () => pause(true); $('#res2').onclick = () => pause(false); $('#rs').onclick = () => { pause(false); start(); }; $('#qt').onclick = () => { pause(false); leave(); };
$('#set').onclick = () => { $('#opt').hidden = !$('#opt').hidden; $('#tier').value = S.tier; }; $('#optx').onclick = () => $('#opt').hidden = true; $('#vol').oninput = e => { S.vol = +e.target.value; audio.start(); audio.volume = S.vol; save(); }; $('#tier').onchange = e => { S.tier = e.target.value; view.setTier(S.tier === 'auto' ? 'medium' : S.tier); save(); };
const fsb = $('#fs'); fsb.hidden = !document.documentElement.requestFullscreen; for (const b of [fsb, $('#fs2')]) { b.hidden = fsb.hidden; b.onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => say('Full screen is not available here')); }
$('#asp').onclick = () => { $('#join').hidden = false; $('#jc').focus(); }; $('#jx').onclick = () => $('#join').hidden = true; $('#jf').onsubmit = e => { e.preventDefault(); const v = $('#jc').value.trim().toLowerCase(); if (/^[a-z0-9]{4}$/.test(v)) { G.pause = true; hand?.stop(); audio?.quiet?.(); $('#join').hidden = true; padPage(v); } else $('#jm').textContent = 'The code is four letters and numbers.'; };
addEventListener('keydown', e => { if (/INPUT/.test(e.target.tagName)) return; if (G.state === 'menu' || !local?.live) return; if (e.code === 'KeyC') $('#camb').click(); if (e.code === 'Escape' || e.code === 'KeyP') pause(!G.pause); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
{ const c = $('#gl'); const ps = new Map(); let pd = 0; c.addEventListener('pointerdown', e => { ps.set(e.pointerId, [e.clientX, e.clientY]); }); addEventListener('pointermove', e => { const q = ps.get(e.pointerId); if (!q || !rig) return; if (ps.size === 1) { const dx = e.clientX - q[0], dy = e.clientY - q[1]; if (G.state === 'menu') rig.menuAz = (rig.menuAz || 0) + dx * .008; else { rig.az -= dx * .007; rig.pol = Math.max(.35, Math.min(1.4, rig.pol - dy * .005)); } } q[0] = e.clientX; q[1] = e.clientY; if (ps.size === 2) { const [a, b] = [...ps.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd) rig.zoom = Math.max(.45, Math.min(2, rig.zoom * pd / d)); pd = d; } }); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { ps.delete(e.pointerId); pd = 0; }); c.addEventListener('wheel', e => { rig.zoom = Math.max(.45, Math.min(2, rig.zoom * Math.exp(e.deltaY * .001))); e.preventDefault(); }, { passive: false }); }
G.api = { setRoom, setTrack, field, start, step, sync, leave, ranked, local: () => local, S, results };
boot().catch(e => { console.error(e); $('#busy').hidden = false; $('#busy').textContent = 'Something failed while loading. Reload to try again.'; });
