// Three ways to hold the trigger: this device (key, mouse, touch, gamepad), another device, or your hand on camera.
const clamp = v => Math.max(0, Math.min(1, v));
export class Local {
  constructor() { this.key = 0; this.half = 0; this.touch = 0; this.v = 0; const go = ['Space', 'ArrowUp', 'KeyW']; addEventListener('keydown', e => { if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if (go.includes(e.code)) { if (this.live) e.preventDefault(); this.key = 1; } if (e.code.startsWith('Shift')) this.half = 1; }); addEventListener('keyup', e => { if (go.includes(e.code)) this.key = 0; if (e.code.startsWith('Shift')) this.half = 0; }); addEventListener('blur', () => { this.key = this.half = this.touch = 0; }); }
  bind(el, get = () => el.getBoundingClientRect()) { let id = null; const mv = e => { if (e.pointerId !== id) return; const r = get(); this.touch = clamp((r.bottom - e.clientY - 14) / (r.height - 44)); if (this.touch < .04) this.touch = .04; e.preventDefault(); }; el.addEventListener('pointerdown', e => { id = e.pointerId; try { el.setPointerCapture(id); } catch { } mv(e); }); el.addEventListener('pointermove', mv); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, e => { if (e.pointerId === id) { id = null; this.touch = 0; } }); el.addEventListener('contextmenu', e => e.preventDefault()); }
  update(dt) { const k = this.key ? (this.half ? .5 : 1) : 0; const r = k > (this.k || 0) ? 11 : 26; this.k = (this.k || 0) + Math.max(-r * dt, Math.min(r * dt, k - (this.k || 0))); let g = 0; try { for (const p of navigator.getGamepads?.() || []) if (p) g = Math.max(g, p.buttons[7]?.value || 0, p.buttons[0]?.value || 0); } catch { } return this.v = Math.max(this.k, this.touch, g); }
}

/* ---- hand tracking: MediaPipe Hands, running on this device only ---- */
const FILES = { 'hand_landmark_lite.tflite': 'hand_landmark_lite.bin', 'hands_solution_packed_assets.data': 'packed_assets.bin', 'hands.binarypb': 'graph.bin' };
export class Hand {
  constructor() { this.v = 0; this.on = 0; this.seen = 0; this.mode = 'squeeze'; this.cal = { squeeze: [1.72, 1.12], pinch: [.85, .2], height: [.82, .32] }; try { Object.assign(this.cal, JSON.parse(localStorage.deslotHand || '{}')); } catch { } }
  async start(video, cv, say) {
    this.cv = cv; if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam'); say('Asking for the camera'); this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user', frameRate: { ideal: 30 } }, audio: false }); video.srcObject = this.stream; video.muted = true; video.playsInline = true; await video.play(); this.video = video; say('Loading the hand model, about 13 MB the first time');
    if (!window.Hands) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('hands/hands.js', document.baseURI).href; s.onload = ok; s.onerror = () => no(new Error('model')); document.head.append(s); });
    if (!this.h) { this.h = new window.Hands({ locateFile: f => new URL('hands/' + (FILES[f] || f), document.baseURI).href }); this.h.setOptions({ maxNumHands: 1, modelComplexity: 0, minDetectionConfidence: .6, minTrackingConfidence: .5, selfieMode: true }); this.h.onResults(r => this.res(r)); }
    await this.h.send({ image: video }); this.on = 1; say(''); this.loop();
  }
  async loop() { let last = -1; while (this.on) { if (this.video.currentTime !== last && this.video.readyState > 1 && !document.hidden) { last = this.video.currentTime; try { await this.h.send({ image: this.video }); } catch (e) { console.warn(e); await new Promise(r => setTimeout(r, 400)); } } await new Promise(r => setTimeout(r, 4)); } }
  stop() { this.on = 0; this.v = 0; this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; }
  raw(p) { const d = (a, b) => Math.hypot(p[a].x - p[b].x, (p[a].y - p[b].y) * .75, (p[a].z - p[b].z) * .5); if (this.mode === 'pinch') return d(4, 8) / d(0, 9); if (this.mode === 'height') return p[9].y; let s = 0; for (const [m, t] of [[5, 8], [9, 12], [13, 16], [17, 20]]) s += d(0, t) / d(0, m); return s / 4; }
  res(r) { const p = r.multiHandLandmarks?.[0], now = performance.now(); if (p) { const x = this.lastRaw = this.raw(p), [o, c] = this.cal[this.mode]; let v = clamp((x - o) / (c - o)); v = v < .06 ? 0 : v > .94 ? 1 : v; const dt = Math.min(.1, (now - (this.t || now)) / 1000), k = 1 - Math.exp(-dt * (Math.abs(v - this.v) > .25 ? 40 : 16)); this.v += (v - this.v) * k; this.seen = now; if (this.rec) this.rec.push(x); } this.t = now; this.draw(r, p); }
  value() { return performance.now() - this.seen < 260 ? this.v : 0; }                                   // no hand, no power
  async calibrate(say) { const g = async m => { say(m); await new Promise(r => setTimeout(r, 1300)); this.rec = []; await new Promise(r => setTimeout(r, 900)); const a = this.rec.sort((x, y) => x - y); this.rec = null; if (a.length < 5) throw new Error('nohand'); return a[a.length >> 1]; }; const w = { squeeze: ['Open your hand', 'Now squeeze a fist'], pinch: ['Spread finger and thumb', 'Now pinch'], height: ['Rest your hand low', 'Now raise it'] }[this.mode], o = await g(w[0]), c = await g(w[1]); if (Math.abs(o - c) < .08) throw new Error('same'); this.cal[this.mode] = [o + (c - o) * .12, c - (c - o) * .1]; try { localStorage.deslotHand = JSON.stringify(this.cal); } catch { } }
  draw(r, p) { const c = this.cv; if (!c) return; const g = c.getContext('2d'), w = c.width, h = c.height; g.drawImage(r.image, 0, 0, w, h); g.fillStyle = 'rgba(8,9,12,.35)'; g.fillRect(0, 0, w, h); if (p) { g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.lineJoin = 'round'; for (const f of [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]]) { g.beginPath(); f.forEach((i, j) => g[j ? 'lineTo' : 'moveTo'](p[i].x * w, p[i].y * h)); g.stroke(); } g.fillStyle = '#e5262e'; for (const i of [4, 8, 12, 16, 20]) { g.beginPath(); g.arc(p[i].x * w, p[i].y * h, 4, 0, 7); g.fill(); } } g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, h - 7, w, 7); g.fillStyle = '#e5262e'; g.fillRect(0, h - 7, w * this.value(), 7); }
}

/* ---- another device as the controller ---- */
// Inside Claude the two devices meet in the page's live room; anywhere else they connect directly with WebRTC.
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
export const inClaude = () => !!window.claude?.use;
const script = s => new Promise((ok, no) => { const e = document.createElement('script'); e.src = s; e.onload = ok; e.onerror = () => no(new Error('net')); document.head.append(e); });
const room = async () => { const r = await Promise.race([window.claude.use('room'), new Promise(k => setTimeout(() => k(null), 12000))]); if (!r) throw new Error('noroom'); return r; };
export const newCode = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; for (const x of crypto.getRandomValues(new Uint8Array(4))) s += a[x % a.length]; return s; };
export class Host { // pads: Map id -> {v, t, name}
  constructor(code) { this.code = code; this.pads = new Map(); this.onpads = () => { }; }
  value(id) { const q = this.pads.get(id); return q && performance.now() - (q.t || 0) < 1100 ? q.v : 0; }      // a silent controller means a released trigger
  async open() {
    if (inClaude()) { const r = this.r = await (await room()).join('deslot-' + this.code); r.presence({ role: 'host' }); r.onPeers(({ peers }) => { let ch = 0; const live = new Set(); for (const p of peers) if (p.presence?.role === 'pad' && !p.sameTab) { live.add(p.peer); let q = this.pads.get(p.peer); if (!q) { this.pads.set(p.peer, q = { v: 0 }); ch = 1; } if (q.n !== p.presence.n) { q.n = p.presence.n; q.t = performance.now(); } q.v = clamp(+p.presence.v || 0); q.go = +p.presence.go || 0; } for (const k of this.pads.keys()) if (!live.has(k)) { this.pads.delete(k); ch = 1; } if (ch) this.onpads(); }, () => { this.pads.clear(); this.onpads(); }); this.send = s => r.presence({ s }).catch(() => { }); }
    else { if (!window.Peer) await script(PEERJS); const P = this.p = new window.Peer('deslot-' + this.code); await new Promise((ok, no) => { P.on('open', ok); P.on('error', e => no(e)); setTimeout(() => no(new Error('net')), 12000); }); const cs = new Map(); P.on('connection', c => { c.on('open', () => { cs.set(c.peer, c); this.pads.set(c.peer, { v: 0 }); this.onpads(); }); c.on('data', d => { const q = this.pads.get(c.peer); if (q && d) { q.t = performance.now(); q.v = clamp(+d.v || 0); q.go = +d.go || 0; } }); const x = () => { cs.delete(c.peer); if (this.pads.delete(c.peer)) this.onpads(); }; c.on('close', x); c.on('error', x); }); P.on('disconnected', () => { try { P.reconnect(); } catch { } }); this.send = s => { for (const c of cs.values()) if (c.open) c.send({ s, you: c.peer }); }; }
  }
}
let nn = 0; const n0 = () => nn = (nn + 1) % 1000;
export class Pad {
  constructor(code) { this.code = code; this.v = 0; this.go = 0; this.onstate = () => { }; }
  async open() {
    if (inClaude()) { const r = this.r = await (await room()).join('deslot-' + this.code); r.presence({ role: 'pad', v: 0, go: 0 }); this.tx = () => r.presence({ v: Math.round(this.v * 100) / 100, go: this.go, n: n0() }).catch(() => { }); r.onPeers(({ peers }) => { const h = peers.find(p => p.presence?.role === 'host'), me = peers.find(p => p.sameTab); this.onstate(h ? h.presence.s || {} : null, me?.peer); }); }
    else { if (!window.Peer) await script(PEERJS); const P = new window.Peer(); await new Promise((ok, no) => { P.on('open', ok); P.on('error', no); setTimeout(() => no(new Error('net')), 12000); }); const c = P.connect('deslot-' + this.code, { reliable: false, serialization: 'json' }); await new Promise((ok, no) => { c.on('open', ok); P.on('error', no); setTimeout(() => no(new Error('nohost')), 12000); }); this.tx = () => c.open && c.send({ v: Math.round(this.v * 100) / 100, go: this.go, n: n0() }); c.on('data', d => d?.s && this.onstate(d.s, d.you)); c.on('close', () => this.onstate(null)); }
    let last = -1, n = 0; this.iv = setInterval(() => { if (this.v !== last || ++n % 12 === 0) { last = this.v; this.tx(); } }, 25);
  }
}
