import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { shadowTex, canvas } from './tex.js';
export const COLORS = [{ n: 'Red', c: 0xc9131b, css: '#e5262e' }, { n: 'Blue', c: 0x0f45b8, css: '#3f86ff' }, { n: 'Yellow', c: 0xf0a800, css: '#ffc21f' }, { n: 'Green', c: 0x0c7a3a, css: '#2fc46b' }];
const gl = new GLTFLoader(), cache = {};
// The loader picks its image decoder at the moment parse() is called. Hiding createImageBitmap for that instant makes it use
// plain <img> decoding, which works on pages whose security policy forbids fetching blob: addresses.
export const model = n => cache[n] ||= (async () => { const r = await fetch(`models/${n}.glb`); if (!r.ok) throw new Error(n + ' ' + r.status); const b = await r.arrayBuffer(); return new Promise((ok, no) => { const k = self.createImageBitmap; try { self.createImageBitmap = undefined; gl.parse(b, 'models/', g => ok(g.scene), no); } finally { self.createImageBitmap = k; } }); })();
export const glassFix = (o, color = 0x0b1216, op = .55) => o.traverse(m => { if (m.isMesh) for (const x of [].concat(m.material)) if (x.transmission > 0) { x.transmission = 0; x.thickness = 0; x.transparent = true; x.opacity = op; x.roughness = Math.min(x.roughness, .08); x.metalness = 0; x.color.set(color); x.depthWrite = false; } });
let blob, beam;
export async function makeCar(kind, lane) {
  const g = new T.Group(), body = new T.Group(), wheels = [], C = COLORS[lane], paint = new T.Color(C.c); g.add(body); let tail = null;
  if (kind === 'gt') {
    const [b, w] = await Promise.all([model('GTBody'), model('GTWheel')]); const S = 1.36 / 4.36, B = b.clone(true); B.scale.setScalar(S); B.position.z = -.24 * S; body.add(B);
    const mats = {}; B.traverse(m => { if (!m.isMesh) return; m.castShadow = true; const n = m.material.name; m.material = mats[m.material.uuid] ||= m.material.clone(); const x = m.material; if (/^Paint 1/.test(n)) { x.color.copy(paint); x.map = null; x.metalness = .35; x.roughness = .32; x.clearcoat = 1; x.clearcoatRoughness = .04; } else if (/^Paint 2/.test(n)) { x.color.set(lane === 2 ? 0x141416 : 0xe9e9e6); x.map = null; x.metalness = .1; x.roughness = .35; x.clearcoat = 1; } else if (/Interior 3/.test(n)) x.color.copy(paint).multiplyScalar(.5); if (n === 'Brakelight') { x.emissive.set(0xff1005); tail = x; } if (n === 'Headlight') { x.emissive = new T.Color(0xfff2d8); x.emissiveIntensity = 2.5; } });
    glassFix(B, 0x0a0f12, .62);
    for (const [x, z] of [[-.985, 1.485], [.985, 1.485], [-.985, -1.315], [.985, -1.315]]) { const h = new T.Group(), r = new T.Group(), W = w.clone(true); W.position.set(-.985, -.385, 1.315); r.add(W); h.add(r); h.scale.setScalar(S); h.position.set(x * S, .385 * S, z * S - .24 * S); if (x < 0) h.rotation.y = Math.PI; r.userData.dir = x < 0 ? -1 : 1; W.traverse(m => m.castShadow = true); body.add(h); wheels.push(r); if (z > 0) h.userData.front = 1, r.userData.front = h; }
  } else {
    const b = (await model('ToyCar')).clone(true), S = 35.5; b.scale.multiplyScalar(S); b.position.multiplyScalar(S); b.position.y += -.02; body.add(b);
    b.traverse(m => { if (!m.isMesh) return; m.castShadow = true; m.material = m.material.clone(); if (m.material.map) m.material.onBeforeCompile = s => { s.uniforms.uP = { value: paint }; s.fragmentShader = 'uniform vec3 uP;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n float gx=smoothstep(.0,.06,diffuseColor.g-max(diffuseColor.r,diffuseColor.b)*1.15); diffuseColor.rgb=mix(diffuseColor.rgb,uP*(.5+4.2*diffuseColor.g),gx);'); }; m.material.customProgramCacheKey = () => 'toy' + lane; });
    glassFix(b, 0xbfd0d4, .28);
  }
  // guide flag, contact shadow, lamp glow
  const pin = new T.Mesh(new T.BoxGeometry(.03, .12, .16), new T.MeshStandardMaterial({ color: 0x111111 })); pin.position.set(0, .02, .42); body.add(pin);
  const sh = new T.Mesh(new T.PlaneGeometry(1.05, 1.75), new T.MeshBasicMaterial({ map: blob ||= shadowTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); sh.rotation.x = -Math.PI / 2; sh.position.y = .012; sh.renderOrder = 1; g.add(sh);
  beam ||= canvas(128, 256, (c, w, h) => { const im = c.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = y / h, s = (sx => Math.exp(-((((x / w - .5) - sx * (1 + d)) / (.06 + d * .2)) ** 2))); const v = (s(-.13) + s(.13)) * Math.pow(1 - d, 1.6) * Math.min(1, d * 14); const i = ((h - 1 - y) * w + x) * 4; im.data[i] = 255; im.data[i + 1] = 236; im.data[i + 2] = 200; im.data[i + 3] = Math.min(255, v * 200); } c.putImageData(im, 0, 0); });
  const lamp = new T.Mesh(new T.PlaneGeometry(1.7, 3.2), new T.MeshBasicMaterial({ map: beam, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })); lamp.rotation.x = -Math.PI / 2; lamp.rotation.z = Math.PI; lamp.position.set(0, .02, 2.2); lamp.renderOrder = 2; g.add(lamp);
  g.userData = { body, wheels, sh, lamp, tail, pinZ: .42 }; return g;
}
export const preload = () => Promise.all(['GTBody', 'GTWheel', 'ToyCar'].map(model));
