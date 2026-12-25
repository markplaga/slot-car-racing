// The circuit as an object: road, slots, braid, kerbs, rails, bridge legs, gantry and the little world around it.
import * as T from 'three';
import { Track, HALF, LANES, laneOffset, GAP, mod } from './track.js';
import { canvas, wrapTex, noise, bake, fbm } from './tex.js';
import { mulberry } from './physics.js';
export const TOP = .17;                          // thickness of the road above its base
const V = T.Vector3, M4 = new T.Matrix4(), Q = new T.Quaternion(), UP = new V(0, 1, 0);

let roadMat;
function roadMaterial() {
  if (roadMat) return roadMat; const W = 2048, Hh = 1024, W2 = HALF * 2, px = d => (d + HALF) / W2 * W, sc = W / W2;
  const col = canvas(W, Hh, g => {
    g.fillStyle = '#35363a'; g.fillRect(0, 0, W, Hh);
    const im = g.getImageData(0, 0, W, Hh), D = im.data; for (let i = 0; i < D.length; i += 4) { const n = (Math.random() - .5) * 15 + (noise((i / 4 % W) / 60, ((i / 4 / W) | 0) / 60, 64) - .5) * 14; D[i] += n; D[i + 1] += n; D[i + 2] += n; } g.putImageData(im, 0, 0);
    for (let l = 0; l < LANES; l++) { const c = px(laneOffset(l)); for (const s of [-1, 1]) { const g2 = g.createLinearGradient(c + s * .20 * sc - 40, 0, c + s * .20 * sc + 40, 0); g2.addColorStop(0, 'rgba(8,8,9,0)'); g2.addColorStop(.5, 'rgba(8,8,9,.5)'); g2.addColorStop(1, 'rgba(8,8,9,0)'); g.fillStyle = g2; g.fillRect(c + s * .2 * sc - 40, 0, 80, Hh); } }
    g.fillStyle = 'rgba(235,235,228,.92)'; for (const s of [-1, 1]) g.fillRect(px(s * (HALF - .12)) - 7, 0, 14, Hh);
    for (let l = 0; l < LANES; l++) { const c = px(laneOffset(l)); for (const s of [-1, 1]) { g.fillStyle = '#b9b2a8'; g.fillRect(c + s * .066 * sc - 10, 0, 20, Hh); g.fillStyle = 'rgba(60,45,30,.35)'; for (let y = 0; y < Hh; y += 6) g.fillRect(c + s * .066 * sc - 10, y, 20, 2); } g.fillStyle = '#4b4c50'; g.fillRect(c - 10, 0, 20, Hh); g.fillStyle = '#030303'; g.fillRect(c - 7.5, 0, 15, Hh); }
    g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(0, 0, W, 5); g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(0, 5, W, 4);
  });
  const mr = canvas(1024, 64, (g, w, h) => { const p = d => (d + HALF) / W2 * w, s = w / W2; g.fillStyle = 'rgb(255,140,0)'; g.fillRect(0, 0, w, h); for (let l = 0; l < LANES; l++) { const c = p(laneOffset(l)); g.fillStyle = 'rgb(255,95,0)'; g.fillRect(c - .3 * s, 0, .6 * s, h); for (const k of [-1, 1]) { g.fillStyle = 'rgb(255,82,235)'; g.fillRect(c + k * .066 * s - 5, 0, 10, h); } g.fillStyle = 'rgb(255,255,0)'; g.fillRect(c - 3.7, 0, 7.5, h); } }, false);
  return roadMat = new T.MeshStandardMaterial({ map: col, roughnessMap: mr, metalnessMap: mr, metalness: 1, roughness: 1, vertexColors: true, envMapIntensity: 1 });
}
const strip = (N, cols, f, closed = true) => { // generic ribbon: f(i, j) -> [x,y,z,u,v,shade?]
  const P = [], U = [], C = [], I = []; const n = closed ? N + 1 : N;
  for (let i = 0; i < n; i++) for (let j = 0; j < cols; j++) { const r = f(i, j); P.push(r[0], r[1], r[2]); U.push(r[3], r[4]); const c = r[5] ?? 1; Array.isArray(c) ? C.push(...c) : C.push(c, c, c); }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j, b = a + cols; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
};
export function buildCircuit(def, style) {
  const t = new Track(def), G = new T.Group(), L = t.len, st = 3, N = Math.floor(t.N / st), du = L / N, o = {}; G.userData.track = t;
  const at = (i, d, y) => { t.pos(i * du, d, o); return [o.x, o.y + y, o.z]; };
  const reps = Math.round(L / 3.6), cols = 9;
  const road = strip(N, cols, (i, j) => { const d = -HALF + j / (cols - 1) * 2 * HALF, p = at(i, d, TOP), k = Math.abs(t.at(t.k, i * du)), u = i * du; const wear = 1 - Math.min(.34, k * 1.1) * (Math.abs(d) < 1.8 ? 1 : 0) - .1 * noise(u * .8 + 5, j * .9, 512); return [...p, j / (cols - 1), i / N * reps, wear]; });
  // seam normal: average first and last rows is unnoticeable at this density
  const rm = new T.Mesh(road, roadMaterial()); rm.receiveShadow = true; rm.castShadow = true; G.add(rm);
  const sideMat = new T.MeshStandardMaterial({ color: 0x17181a, roughness: .55, side: T.DoubleSide });
  for (const s of [-1, 1]) { const g = strip(N, 3, (i, j) => { const p = at(i, s * (HALF + (j == 2 ? -.02 : 0)), j ? -.02 : TOP); if (j == 2) { p[0] -= 0; } if (j && p[1] < .02) p[1] = 0; if (j == 2) return [...at(i, -s * HALF * 0, -.02), 0, 0]; return [...p, 0, 0]; }); const m = new T.Mesh(g, sideMat); m.castShadow = true; m.receiveShadow = true; G.add(m); }
  // kerbs on both edges of every bend
  const kerbP = [], kerbC = [], kerbI = []; const red = new T.Color(style.kerb || 0xc4161c), wh = new T.Color(0xf1efe8);
  for (const s of [-1, 1]) for (let i = 0; i < N * 2; i++) { const u = i * du / 2, k = t.at(t.k, u); if (Math.abs(k) < .06) continue; const c = (Math.floor(u / .55) & 1) ? red : wh, b = kerbP.length / 3; for (const e of [0, 1]) for (const [d, y] of [[HALF - .30, TOP + .006], [HALF - .04, TOP + .05], [HALF + .02, TOP - .02]]) { t.pos(u + e * du / 2, s * d, o); kerbP.push(o.x, o.y + y, o.z); kerbC.push(c.r, c.g, c.b); } for (const j of [0, 1]) s > 0 ? kerbI.push(b + j, b + j + 1, b + 3 + j, b + 3 + j, b + j + 1, b + 4 + j) : kerbI.push(b + j, b + 3 + j, b + j + 1, b + 3 + j, b + 4 + j, b + j + 1); }
  const kg = new T.BufferGeometry(); kg.setAttribute('position', new T.Float32BufferAttribute(kerbP, 3)); kg.setAttribute('color', new T.Float32BufferAttribute(kerbC, 3)); kg.setIndex(kerbI); kg.computeVertexNormals();
  const km = new T.Mesh(kg, new T.MeshStandardMaterial({ vertexColors: true, roughness: .42 })); km.receiveShadow = true; G.add(km);
  // steel barrier outside the bends and both sides of raised road
  const railMat = new T.MeshStandardMaterial({ color: 0xc9ccd0, metalness: .95, roughness: .33, side: T.DoubleSide }), posts = [];
  for (const s of [-1, 1]) { let run = null; const flush = () => { if (run && run.length > 12) { const R = run; const prof = [[0, .16], [.035, .21], [0, .27], [.035, .33], [0, .38]]; const g = strip(R.length, prof.length, (i, j) => { t.pos(R[i], s * (HALF + .10 + prof[j][0]), o); return [o.x, o.y + TOP + prof[j][1], o.z, 0, 0]; }, false); const m = new T.Mesh(g, railMat); m.castShadow = true; G.add(m); for (let i = 0; i < R.length; i += 7) { t.pos(R[i], s * (HALF + .13), o); posts.push([o.x, o.y + TOP + .1, o.z]); } } run = null; };
    for (let i = 0; i <= N; i++) { const u = i * du, k = t.at(t.k, u + s * 0), y = t.at(t.y, u); const near = Math.max(Math.abs(t.at(t.k, u - 1.2)), Math.abs(k), Math.abs(t.at(t.k, u + 1.2))), sg = Math.sign(k || t.at(t.k, u + 1.2) || t.at(t.k, u - 1.2)); const on = (near > .06 && sg === -s) || y > .3; if (on && i < N) (run ||= []).push(u); else flush(); } }
  const pm = new T.InstancedMesh(new T.BoxGeometry(.05, .5, .05), new T.MeshStandardMaterial({ color: 0x55585c, metalness: .6, roughness: .5 }), posts.length); posts.forEach((p, i) => pm.setMatrixAt(i, M4.makeTranslation(...p))); pm.castShadow = true; G.add(pm);
  // legs under raised or banked road
  const legs = []; for (let u = 0; u < L; u += 2.1) for (const d of [-1.55, 1.55]) { t.pos(u, d, o); if (o.y < .16) continue; let bad = 0; for (let j = 0; j < t.N; j += 3) if (t.y[j] < o.y - .8 && Math.hypot(t.x[j] - o.x, t.z[j] - o.z) < HALF + .25) { bad = 1; break; } if (!bad) legs.push([o.x, o.y, o.z]); }
  const lm = new T.InstancedMesh(new T.CylinderGeometry(.09, .13, 1, 14), new T.MeshStandardMaterial({ color: style.leg || 0xb23a2a, roughness: .4 }), legs.length); legs.forEach((p, i) => lm.setMatrixAt(i, M4.compose(new V(p[0], p[1] / 2, p[2]), Q.identity(), new V(1, p[1], 1)))); lm.castShadow = lm.receiveShadow = true; if (legs.length) G.add(lm);
  // start line
  const sl = strip(8, 2, (i, j) => { t.pos(i * .06 - .1, (j ? 1 : -1) * (HALF - .25), o); return [o.x, o.y + TOP + .004, o.z, j * 18, i * .286]; }, false);
  const ck = canvas(64, 64, g => { g.fillStyle = '#f4f2ea'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#111'; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32); });
  const slm = new T.Mesh(sl, new T.MeshStandardMaterial({ map: ck, roughness: .5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); slm.receiveShadow = true; G.add(slm);
  // grid numbers painted behind the line
  for (let l = 0; l < LANES; l++) { t.pos(-1.75, laneOffset(l), o); const m = new T.Mesh(new T.PlaneGeometry(.5, .5), new T.MeshStandardMaterial({ map: canvas(128, 128, g => { g.fillStyle = '#efece2'; g.font = '800 116px "Saira Condensed", sans-serif'; g.textAlign = 'center'; g.fillText(l + 1, 64, 104); }), transparent: true, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2 })); m.position.set(o.x, o.y + TOP + .006, o.z); m.rotation.set(-Math.PI / 2, 0, -o.a - Math.PI / 2); m.receiveShadow = true; G.add(m); }
  G.userData.gantry = gantry(t, G, style); decorate(t, G, style); return G;
}
function gantry(t, G, style) {
  const o = t.pos(.5, 0, {}), g = new T.Group(); g.position.set(o.x, o.y, o.z); g.rotation.y = -o.a; G.add(g);
  const steel = new T.MeshStandardMaterial({ color: 0x202226, metalness: .5, roughness: .4 }), w = HALF + .42;
  const add = (geo, m, x, y, z) => { const q = new T.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = true; g.add(q); return q; };
  for (const s of [-1, 1]) { for (const e of [-.16, .16]) add(new T.CylinderGeometry(.04, .04, 2.1, 10), steel, e, 1.05, s * w); for (let y = .2; y < 2; y += .3) { const b = add(new T.CylinderGeometry(.018, .018, .42, 6), steel, 0, y, s * w); b.rotation.z = (Math.round(y / .3) & 1 ? 1 : -1) * .85; } add(new T.BoxGeometry(.6, .06, .5), steel, 0, .03, s * w); }
  const tex = canvas(1024, 160, (c, W, H) => { c.fillStyle = style.banner || '#c4161c'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.font = 'italic 800 128px "Saira Condensed", "Arial Narrow", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('DESLOT', W / 2, H / 2 + 8); for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) if ((i + j) & 1) { c.fillRect(i * 32, j * 40, 32, 40); c.fillRect(W - 256 + i * 32, j * 40, 32, 40); } });
  const face = new T.MeshStandardMaterial({ map: tex, roughness: .45 }); const box = add(new T.BoxGeometry(.34, .62, 2 * w + .1), [face, face, steel, steel, steel, steel], 0, 2.05, 0);
  const bulbs = []; const hood = new T.CylinderGeometry(.15, .15, .1, 20); for (let i = 0; i < 5; i++) { const z = (i - 2) * .5; const h = add(hood, steel, -.2, 1.55, z); h.rotation.z = Math.PI / 2; const m = new T.MeshStandardMaterial({ color: 0x2a0405, emissive: 0xff1408, emissiveIntensity: 0, roughness: .25 }); const b = add(new T.SphereGeometry(.105, 18, 12), m, -.25, 1.55, z); b.scale.x = .5; b.castShadow = false; bulbs.push(m); } add(new T.BoxGeometry(.08, .4, 2.6), steel, -.13, 1.55, 0);
  return bulbs;
}
function decorate(t, G, style) {
  const R = mulberry(41), pts = []; for (let i = 0; i < t.N; i += 4) pts.push([t.x[i], t.z[i]]);
  const taken = [], clear = (x, z, r) => { for (const p of pts) if (Math.hypot(p[0] - x, p[1] - z) < HALF + .32 + r) return false; for (const p of taken) if (Math.hypot(p[0] - x, p[1] - z) < p[2] + r) return false; return Math.abs(x) + r < style.bx && Math.abs(z) + r < style.bz; };
  const put = (o, x, z, a, r) => { o.position.set(x, 0, z); o.rotation.y = a; G.add(o); taken.push([x, z, r]); };
  const matt = (c, r = .7, x = {}) => new T.MeshStandardMaterial({ color: c, roughness: r, ...x });
  const place = (obj, len, dep, us) => { const r = Math.hypot(len, dep) / 2 * .82; for (const pass of [0, 1]) for (const u of us) for (const s of [1, -1]) { if (!pass && s * Math.cos(t.angle(u)) > -.2) continue; const o = t.pos(u, s * (HALF + .5 + dep / 2 + .25), {}); let ok = true; for (const e of [-1, 0, 1]) { const x = o.x + Math.cos(o.a) * e * len * .36, z = o.z + Math.sin(o.a) * e * len * .36; if (!clear(x, z, dep / 2)) ok = false; } if (ok) { put(obj, o.x, o.z, -o.a + (s > 0 ? Math.PI : 0), .1); for (const e of [-1, -.5, 0, .5, 1]) taken.push([o.x + Math.cos(o.a) * e * len * .4, o.z + Math.sin(o.a) * e * len * .4, dep / 2]); return true; } } return false; };
  const sweep = (a, b, st) => { const q = []; for (let u = a; u < b; u += st) q.push(u, -u); return q; };
  { // grandstand with a painted crowd
    const S = (len) => { const g = new T.Group(), steps = 5, white = matt(0xe9e6dc, .55), blue = matt(style.stand || 0x2456a8, .5); for (let i = 0; i < steps; i++) { const b = new T.Mesh(new T.BoxGeometry(len, .22 * (i + 1), .36), white); b.position.set(0, .11 * (i + 1), -.9 + i * .36 + .1); g.add(b); const c = new T.Mesh(new T.BoxGeometry(len - .1, .05, .16), blue); c.position.set(0, .22 * (i + 1) + .1, -.9 + i * .36 + .2); g.add(c); }
      for (let i = 0; i < 5; i++) { const x = (i / 4 - .5) * (len - .1), p = new T.Mesh(new T.CylinderGeometry(.018, .018, 1.7, 6), white); p.position.set(x, .85, 1.0); g.add(p); const f = new T.Mesh(new T.PlaneGeometry(.42, .24), new T.MeshStandardMaterial({ color: i & 1 ? 0xf1efe8 : style.kerb || 0xc4161c, side: 2, roughness: .8 })); f.position.set(x + .22, 1.56, 1.0); f.rotation.y = .2; g.add(f); } const back = new T.Mesh(new T.BoxGeometry(len, .34, .04), blue); back.position.set(0, 1.27, .94); g.add(back);
      const n = Math.floor(len / .23) * steps, body = new T.InstancedMesh(new T.CapsuleGeometry(.062, .12, 2, 6), matt(0xffffff, .6), n), head = new T.InstancedMesh(new T.SphereGeometry(.05, 8, 6), matt(0xffffff, .6), n); const cl = [0xd8232a, 0x2a62c9, 0xf2b90f, 0xefece2, 0x2c8c4a, 0x33343a, 0xe07a2c, 0x7fb4d8], sk = [0xe8bd98, 0xc68e63, 0x8a5a3a, 0xf0cdb0]; let k = 0; const c = new T.Color();
      for (let i = 0; i < steps; i++) for (let j = 0; j < Math.floor(len / .23); j++) { const x = -len / 2 + .16 + j * .23 + (R() - .5) * .05, y = .22 * (i + 1), z = -.9 + i * .36 + .12, sc = R() < .16 ? 0 : 1; body.setMatrixAt(k, M4.compose(new V(x, y + .18, z), Q.identity(), new V(sc, sc, sc))); body.setColorAt(k, c.set(cl[R() * 8 | 0])); head.setMatrixAt(k, M4.compose(new V(x, y + .36, z), Q.identity(), new V(sc, sc, sc))); head.setColorAt(k++, c.set(sk[R() * 4 | 0])); } g.add(body, head); g.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); return g; };
    place(S(6), 6, 2.1, sweep(1.5, t.len / 2, .7)) || place(S(3.6), 3.6, 2.1, sweep(1, t.len / 2, .5)); place(S(3.6), 3.6, 2.1, sweep(9, t.len / 2, .9));
  }
  { // pit building
    const g = new T.Group(), wall = matt(0xf0ece0, .6), glass = matt(0x1b2a33, .08, { metalness: .4 }), redm = matt(style.kerb || 0xc4161c, .5), dark = matt(0x26282b, .6); const b = (w, h, d, x, y, z, m) => { const q = new T.Mesh(new T.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; g.add(q); }; b(4.4, .9, 1.1, 0, .45, .1, wall); for (let i = 0; i < 5; i++) b(.68, .62, .06, -1.72 + i * .86, .33, -.46, dark); b(4.6, .08, 1.5, 0, .94, -.05, redm); b(3.2, .6, .85, -.4, 1.28, .15, glass); b(3.4, .07, 1.05, -.4, 1.61, .15, wall); for (let i = 0; i < 5; i++) b(.04, .6, .87, -2 + i * .8, 1.28, .15, wall); b(.05, 1.3, .05, 1.7, 1.6, .1, wall); const f = new T.Mesh(new T.PlaneGeometry(.7, .42), new T.MeshStandardMaterial({ color: style.kerb || 0xc4161c, side: 2, roughness: .8 })); f.position.set(2.06, 2.02, .1); g.add(f); place(g, 4.6, 1.5, sweep(1, t.len / 2, .8));
  }
  // tyre stacks where cars leave the road
  const ty = [], tyc = []; let li = -99; for (let i = 0; i < t.N; i++) { const a = Math.abs(t.k[i]), b = Math.abs(t.k[(i + t.N - 14) % t.N]); if (a > .2 && b < .05 && i - li > 30) { li = i; const u = i * t.du + 1.4, s = -Math.sign(t.k[i]); for (let j = 0; j < 9; j++) { const o = t.pos(u + j * .42, s * (HALF + .62), {}); if (o.y < .4 && clear(o.x, o.z, -.12)) for (let h = 0; h < 3; h++) { ty.push([o.x, .07 + h * .125, o.z]); tyc.push(j % 3 == 1 ? 0xd9d6cc : 0x18191a); } } } }
  if (ty.length) { const tm = new T.InstancedMesh(new T.TorusGeometry(.13, .062, 6, 14), matt(0xffffff, .8), ty.length); const c = new T.Color(); Q.setFromAxisAngle(new V(1, 0, 0), Math.PI / 2); ty.forEach((p, i) => { tm.setMatrixAt(i, M4.compose(new V(...p), Q, new V(1, 1, 1))); tm.setColorAt(i, c.set(tyc[i])); }); tm.castShadow = tm.receiveShadow = true; G.add(tm); ty.forEach((p, i) => i % 6 || taken.push([p[0], p[2], .2])); }
  // bottle-brush trees
  const trees = []; for (let i = 0; i < 900 && trees.length < style.trees; i++) { const cx = (R() * 2 - 1) * style.bx, cz = (R() * 2 - 1) * style.bz, r = .42 + R() * .3; if (clear(cx, cz, r)) { trees.push([cx, cz, r]); taken.push([cx, cz, r * .85]); } }
  if (trees.length) { const br = bristle(style), im = new T.InstancedMesh(br, new T.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), trees.length), base = new T.InstancedMesh(new T.CylinderGeometry(.2, .24, .1, 16), matt(0x7a4a28, .6), trees.length); trees.forEach((p, i) => { const h = p[2] * (1.9 + R()); Q.setFromAxisAngle(UP, R() * 6); im.setMatrixAt(i, M4.compose(new V(p[0], .12, p[1]), Q, new V(p[2], h, p[2]))); base.setMatrixAt(i, M4.compose(new V(p[0], .05, p[1]), Q, new V(1, 1, 1))); }); im.castShadow = im.receiveShadow = base.castShadow = true; G.add(im, base); }
}
let brg = {}; function bristle(style) { const key = style.snow ? 1 : 0; if (brg[key]) return brg[key]; const P = [], C = [], I = [], R = mulberry(5), n = 1500, c1 = new T.Color(style.tree || 0x1f4a2a), c2 = new T.Color(0xf4f7f7), c = new T.Color(), N = []; for (let i = 0; i < n; i++) { const h = Math.pow(R(), 1.25), a = R() * 6.283, ring = .75 + .25 * Math.sin(h * 38), r = (1 - h) * ring * (.8 + .2 * R()) + .02, dy = -.05 - R() * .04, x = Math.cos(a) * r, z = Math.sin(a) * r, w = .026 + .016 * (1 - h), b = P.length / 3; P.push(0, h + .03, 0, x - Math.sin(a) * w, h + dy, z + Math.cos(a) * w, x + Math.sin(a) * w, h + dy, z - Math.cos(a) * w); for (let k = 0; k < 3; k++) { N.push(Math.cos(a) * .8, .6, Math.sin(a) * .8); const s = k ? (.75 + R() * .5) : .25; c.copy(c1).multiplyScalar(s); if (key && k) c.lerp(c2, .55 + .4 * R()); C.push(c.r, c.g, c.b); } I.push(b, b + 1, b + 2, b, b + 2, b + 1); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); return brg[key] = g; }
