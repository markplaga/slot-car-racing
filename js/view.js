// Renderer: HDR scene, screen-space contact shading, lens blur, bloom, film grade. Also the camera crew.
import * as T from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { setAniso } from './tex.js';
import { HALF } from './track.js';
const V = T.Vector3;
export const TIERS = { low: { dpr: 1, msaa: 2, ao: 0, dof: 0, bloom: .5, shadow: 1024 }, medium: { dpr: 1.35, msaa: 4, ao: 1, dof: 22, bloom: .5, shadow: 2048 }, high: { dpr: 2, msaa: 4, ao: 1, dof: 40, bloom: .5, shadow: 4096 } };
const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class View {
  constructor(cv) {
    const r = this.r = new T.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance', stencil: false }); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.toneMapping = T.NoToneMapping; r.info.autoReset = false; setAniso(Math.min(12, r.capabilities.getMaxAnisotropy()));
    this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(40, 1, .15, 260); this.focus = 10; this.ap = .6; this.exposure = 1; this.scale = 1; this.fsq = new T.Mesh(new T.PlaneGeometry(2, 2)); this.fsq.frustumCulled = false; this.oc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.fs = new T.Scene(); this.fs.add(this.fsq);
    this.ao = new T.ShaderMaterial({ vertexShader: VS, depthTest: false, uniforms: { d: { value: null }, ip: { value: new T.Matrix4() }, p: { value: new T.Matrix4() }, px: { value: new T.Vector2() } }, fragmentShader: `varying vec2 u;uniform sampler2D d;uniform mat4 ip,p;uniform vec2 px;
vec3 P(vec2 c){vec4 q=ip*vec4(vec3(c,texture2D(d,c).r)*2.-1.,1.);return q.xyz/q.w;}
void main(){vec3 o=P(u);if(o.z<-120.){gl_FragColor=vec4(1.);return;}vec3 a=P(u+vec2(px.x,0.))-o,b=o-P(u-vec2(px.x,0.)),c=P(u+vec2(0.,px.y))-o,e=o-P(u-vec2(0.,px.y));vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(e.z)?c:e));
float g=6.2831*fract(52.9829*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584)))),s=0.,R=clamp(-o.z*.05,.28,1.5);for(int i=0;i<12;i++){float f=(float(i)+.5)/12.,t=g+float(i)*2.39996,k=sqrt(f);vec3 h=vec3(cos(t)*k,sin(t)*k,sqrt(1.-f));vec3 T1=normalize(abs(n.y)<.9?cross(n,vec3(0,1,0)):cross(n,vec3(1,0,0)));vec3 w=T1*h.x+cross(n,T1)*h.y+n*h.z;vec3 q=o+n*.02+w*R*(.15+.85*fract(f*7.3+g));vec4 c4=p*vec4(q,1.);vec2 v=c4.xy/c4.w*.5+.5;float z=P(v).z;float df=z-q.z;s+=step(.012*R,df)*smoothstep(0.,1.,R/abs(o.z-z));}
gl_FragColor=vec4(vec3(1.-s/12.),1.);}` });
    this.dof = new T.ShaderMaterial({ vertexShader: VS, depthTest: false, defines: { N: 16 }, uniforms: { t: { value: null }, d: { value: null }, ao: { value: null }, ax: { value: new T.Vector2() }, nf: { value: new T.Vector2() }, f: { value: 10 }, a: { value: 1 }, asp: { value: 1 }, k: { value: 1 } }, fragmentShader: `varying vec2 u;uniform sampler2D t,d,ao;uniform vec2 nf,ax;uniform float f,a,asp,k;
float L(vec2 c){float z=texture2D(d,c).r*2.-1.;return 2.*nf.x*nf.y/(nf.y+nf.x-z*(nf.y-nf.x));}float C(float z){return clamp(a*(z-f)/z,-1.,1.)*.0125;}
vec3 S(vec2 c){return min(texture2D(t,c).rgb,vec3(24.));}
void main(){float z=L(u),c=abs(C(z));vec3 s=S(u);float w=1.;
#if N>0
float g=.9*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));float mx=max(c,.3*abs(a)*.0125);if(mx>.0011)for(int i=0;i<N;i++){float r=sqrt((float(i)+.5)/float(N)),q=float(i)*2.39996+g;vec2 o=vec2(cos(q),sin(q)*asp)*r*mx;float zs=L(u+o),cs=abs(C(zs));if(zs>z)cs=min(cs,c*1.4);float m=smoothstep(r*mx*.75,r*mx*1.05+1e-5,cs);s+=S(u+o)*m;w+=m;}
#endif
s/=w;if(k>0.){float A=0.;for(int i=0;i<16;i++)A+=texture2D(ao,u+(vec2(float(i%4),float(i/4))-1.5)*ax).r;A=mix(1.,A/16.,k);float l=dot(s,vec3(.3,.6,.1));s*=mix(A,1.,smoothstep(1.2,4.,l));}gl_FragColor=vec4(s,1.);}` });
    this.grade = new T.ShaderMaterial({ vertexShader: VS, depthTest: false, uniforms: { t: { value: null }, e: { value: 1 }, tm: { value: 0 }, v: { value: .32 }, warm: { value: 0 }, flash: { value: 0 } }, fragmentShader: `varying vec2 u;uniform sampler2D t;uniform float e,tm,v,flash;
vec3 aces(vec3 c){const mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);c=A*(c*e/.6);c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(B*c,0.,1.);}
void main(){vec2 q=u-.5;float r=dot(q,q);vec2 o=q*r*.006;vec3 c=vec3(texture2D(t,u+o).r,texture2D(t,u).g,texture2D(t,u-o).b);c*=1.-v*smoothstep(.12,.62,r)*1.4;c=aces(c);c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,.9);c=mix(c,c*c*(3.-2.*c),.16);c=pow(c,vec3(1./2.2));float g=fract(sin(dot(gl_FragCoord.xy+tm*61.,vec2(12.9898,78.233)))*43758.5453)-.5;c+=g*.022*(1.-.6*c);c=mix(c,vec3(1.,.96,.9),flash);gl_FragColor=vec4(c,1.);}` });
    this.setTier('medium');
  }
  setTier(n) { this.tier = n; const q = this.q = TIERS[n]; this.dof.defines.N = q.dof; this.dof.needsUpdate = true; this.scale = 1; if (this.room) this.shadowRes(); this.resize(); }
  shadowRes() { const k = this.room.key; if (!k) return; k.shadow.mapSize.set(this.q.shadow, this.q.shadow); if (k.shadow.map) { k.shadow.map.dispose(); k.shadow.map = null; } }
  resize() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return; const d = Math.min(devicePixelRatio || 1, this.q.dpr) * this.scale, W = Math.max(2, w * d | 0), H = Math.max(2, h * d | 0); this.r.setPixelRatio(1); this.r.setSize(W, H, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    for (const k of ['rt', 'rb', 'ra']) this[k]?.dispose(); this.rt?.depthTexture?.dispose(); const o = { type: T.HalfFloatType, depthBuffer: true, samples: this.q.msaa }; this.rt = new T.WebGLRenderTarget(W, H, o); this.rt.depthTexture = new T.DepthTexture(W, H, T.UnsignedIntType); this.rb = new T.WebGLRenderTarget(W, H, { type: T.HalfFloatType, depthBuffer: false }); this.ra = new T.WebGLRenderTarget(W >> 1, H >> 1, { depthBuffer: false });
    if (!this.bloom) this.bloom = new UnrealBloomPass(new T.Vector2(W / 2, H / 2), .2, .55, 1.7); this.bloom.setSize(W / 1.6 | 0, H / 1.6 | 0); this.W = W; this.H = H;
  }
  pass(m, to) { this.fsq.material = m; this.r.setRenderTarget(to); this.r.render(this.fs, this.oc); }
  // place the room, bake its own light into a reflection probe
  setRoom(room) {
    if (this.room) { this.scene.remove(this.room.g); this.room.g.traverse(m => { m.geometry?.dispose?.(); }); this.room.key?.shadow.map?.dispose(); } this.room = room; mergeStatic(room.g); this.scene.add(room.g); this.exposure = room.exposure; this.shadowRes(); this.probe();
  }
  probe(hide = []) {
    const room = this.room, s = this.scene; hide.forEach(o => o.visible = false); this.envRT?.dispose(); s.environment = null; const cr = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }), cc = new T.CubeCamera(.5, 200, cr); cc.position.set(0, 6.5, 2); s.add(cc); const pm = new T.PMREMGenerator(this.r); let e = null;
    for (let i = 0; i < 2; i++) { cc.update(this.r, s); const n = pm.fromCubemap(cr.texture); e?.dispose(); e = n; s.environment = e.texture; s.environmentIntensity = room.env * (i ? 1 : .8); } s.remove(cc); cr.dispose(); pm.dispose(); this.envRT = e; hide.forEach(o => o.visible = true);
  }
  render(t) {
    const r = this.r, q = this.q, c = this.cam; r.info.reset(); r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, c);
    if (q.ao) { const a = this.ao.uniforms; a.d.value = this.rt.depthTexture; a.ip.value.copy(c.projectionMatrixInverse); a.p.value.copy(c.projectionMatrix); a.px.value.set(1 / this.W, 1 / this.H); this.pass(this.ao, this.ra); }
    const d = this.dof.uniforms; d.t.value = this.rt.texture; d.d.value = this.rt.depthTexture; d.ao.value = this.ra.texture; d.ax.value.set(2 / this.W, 2 / this.H); d.nf.value.set(c.near, c.far); d.f.value = this.focus; d.a.value = this.ap; d.asp.value = c.aspect; d.k.value = q.ao ? .85 : 0; this.pass(this.dof, this.rb);
    this.bloom.render(r, null, this.rb, 0, false); const g = this.grade.uniforms; g.t.value = this.rb.texture; g.e.value = this.exposure; g.tm.value = t % 7; this.pass(this.grade, null);
  }
  // hold frame rate by easing resolution
  pace(ms) { this.av = (this.av || ms) * .95 + ms * .05; this.pt = (this.pt || 0) + 1; if (this.pt < 80) return; this.pt = 0; if (this.av > 24 && this.scale > .55) { this.scale *= .85; this.resize(); } else if (this.av < 17.2 && this.scale < 1 && (this.up = (this.up || 0) + 1) > 5) { this.up = 0; this.scale = Math.min(1, this.scale / .92); this.resize(); } }
}
function mergeStatic(g) {
  g.updateMatrixWorld(true); const B = new Map(); g.traverse(m => { if (!m.isMesh || m.isInstancedMesh || Array.isArray(m.material) || m.material.transparent || m.material.isShaderMaterial) return; const a = m.geometry.attributes; if (!a.position || a.position.array.constructor !== Float32Array || a.position.isInterleavedBufferAttribute) return; if (Object.keys(a).some(k => !['position', 'normal', 'uv'].includes(k))) return; const k = [m.material.uuid, m.castShadow, m.receiveShadow, !!m.geometry.index, Object.keys(a).sort().join()].join(); (B.get(k) || B.set(k, []).get(k)).push(m); });
  for (const L of B.values()) { if (L.length < 2) continue; const G = mergeGeometries(L.map(m => { const q = m.geometry.clone(); q.clearGroups?.(); q.applyMatrix4(m.matrixWorld); if (m.matrixWorld.determinant() < 0) { const i = q.index; if (i) for (let j = 0; j < i.count; j += 3) { const x = i.getX(j); i.setX(j, i.getX(j + 1)); i.setX(j + 1, x); } } return q; })); if (!G) continue; const m = new T.Mesh(G, L[0].material); m.castShadow = L[0].castShadow; m.receiveShadow = L[0].receiveShadow; L.forEach(x => x.parent.remove(x)); g.add(m); } g.traverse(m => { m.matrixAutoUpdate = false; m.updateMatrix(); });
}

export const CAMS = [['follow', 'Follow'], ['side', 'Trackside'], ['chase', 'Chase'], ['club', 'Whole track']];
export class Rig {
  constructor(view) { this.v = view; this.mode = 'follow'; this.p = new V(0, 14, 22); this.l = new V(); this.az = 0; this.pol = .92; this.zoom = 1; this.shake = 0; this.menu = 'race'; this.t = 0; this.fov = 40; this.h = new V(0, 0, 1); this.snap = 1; }
  setTrack(t) { this.track = t; this.posts = []; const o = {}; for (let i = 0; i < 12; i++) { const u = (i + .4) * t.len / 12, k = t.at(t.k, u) || .01; t.pos(u, -Math.sign(k) * (HALF + 1.5), o); this.posts.push(new V(o.x, o.y + 1.1 + (i % 3) * .8, o.z)); } this.post = 0; this.snap = 1; }
  update(dt, car, live) { // car: {pos, fwd, speed}
    const v = this.v, c = v.cam, asp = c.aspect, tall = asp < 1; this.t += dt; const P = new V(), L = new V(); let fov = 40, k = 5, ap = .3, foc = null; const lim = v.room?.lim || [30, 24, 24];
    if (!live) { const a = this.t * .07, m = this.menu; if (m === 'track') { const s = Math.sin(a) * .5; this.club(P, L, tall, s, 1); fov = this.cf; ap = .1; k = 2.2; } else if (m === 'room') { P.set(Math.cos(a * .8 + 1.2) * 21, 8.5, 7 + Math.sin(a * .8 + 1.2) * 12); L.set(-P.x * .3, 4.5, -9); fov = tall ? 62 : 48; ap = .1; k = 1.8; foc = 24; } else { const b = Math.sin(a * 2.2) * .5 + (this.menuAz || 0), d = tall ? 6.4 : 4.6; P.copy(car.pos).add(new V(Math.cos(b) * d, 1.35 + .35 * Math.sin(a * 1.7), Math.sin(b) * d)); L.copy(car.pos); L.y += .25; if (tall) L.y -= .9; else L.y -= .3; fov = 34; ap = .55; k = 2.4; } }
    else if (this.mode === 'follow') { const d = (tall ? 14.5 : 11) * this.zoom, az = this.az; P.set(Math.sin(az) * Math.sin(this.pol), Math.cos(this.pol), Math.cos(az) * Math.sin(this.pol)).multiplyScalar(d).add(car.pos); L.copy(car.pos).addScaledVector(car.fwd, Math.min(1.6, car.speed * .35)); L.y += .2; k = 4.2; ap = .4; }
    else if (this.mode === 'chase') { this.h.lerp(car.fwd, 1 - Math.exp(-dt * 6)).normalize(); P.copy(car.pos).addScaledVector(this.h, -3.1 * this.zoom); P.y += 1.25 * this.zoom; L.copy(car.pos).addScaledVector(this.h, 2.6); L.y += .15; fov = tall ? 68 : 58; k = 13; ap = .3; }
    else if (this.mode === 'side') { let b = this.post, bd = this.posts[b].distanceTo(car.pos) * .72; this.posts.forEach((q, i) => { const d = q.distanceTo(car.pos); if (d < bd) { bd = d; b = i; } }); if (b !== this.post) { this.post = b; this.snap = 1; } P.copy(this.posts[this.post]); L.copy(car.pos).addScaledVector(car.fwd, .5); L.y += .15; const d = P.distanceTo(car.pos); fov = Math.max(9, Math.min(64, 2 * Math.atan((tall ? 3.1 : 1.9) / d) * 57.3)); k = 30; ap = .75; }
    else { this.club(P, L, tall, 0); fov = this.cf; ap = .08; k = 3; }
    P.x = Math.max(-lim[0], Math.min(lim[0], P.x)); P.z = Math.max(-lim[1], Math.min(lim[1], P.z)); P.y = Math.max(.35, Math.min(lim[2], P.y));
    const s = this.snap ? 1 : 1 - Math.exp(-dt * k); this.snap = 0; this.p.lerp(P, s); this.l.lerp(L, Math.min(1, s * 1.6)); this.fov += (fov - this.fov) * (this.mode === 'side' && live ? 1 - Math.exp(-dt * 9) : 1 - Math.exp(-dt * 3)); if (s === 1) this.fov = fov;
    c.position.copy(this.p); if (this.shake > .001) { this.shake *= Math.exp(-dt * 6); c.position.x += Math.sin(this.t * 91) * this.shake * .12; c.position.y += Math.sin(this.t * 77) * this.shake * .1; } c.lookAt(this.l); if (Math.abs(c.fov - this.fov) > .01) { c.fov = this.fov; c.updateProjectionMatrix(); }
    const f = foc || this.p.distanceTo(car.pos); v.focus += (f - v.focus) * (s === 1 ? 1 : 1 - Math.exp(-dt * 8)); v.ap += (ap - v.ap) * Math.min(1, dt * 4);
  }
  club(P, L, tall, s, menu) { const c = this.v.cam, h = Math.tan(20 / 57.3), lim = this.v.room?.lim || [30, 24, 24]; if (tall) { const y = Math.min(lim[2], 26); P.set(menu ? 13 : 7, y, s * 6); L.set(menu ? 9.5 : 1.5, 0, 0); this.cf = Math.min(100, 2 * 57.3 * Math.atan(12.4 / (y + 1) / c.aspect)); } else { const d = Math.max(23 / (h * c.aspect), 15.5 / h) * .92; P.set(s * 16, Math.min(lim[2], d * .74), Math.min(lim[1], d * .66)); L.set(0, 0, menu ? 4.5 : 1.5); this.cf = 40; } }
}
