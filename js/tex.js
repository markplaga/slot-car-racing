// Texture helpers: tileable noise baked to colour / normal / roughness maps, plus drawn canvases.
import * as T from 'three';
let H = new Float32Array(65536); { let s = 7; for (let i = 0; i < 65536; i++) { s = (s * 16807) % 2147483647; H[i] = s / 2147483647; } }
export const noise = (x, y, p) => { const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const h = (a, b) => H[((((a % p) + p) % p) * 57 + (((b % p) + p) % p) * 131 * 57) & 65535]; const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
export const fbm = (x, y, p, o = 4) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x, y, p); x *= 2; y *= 2; p *= 2; a *= .5; } return s / (1 - a * 2 + 1e-9 + (a * 0)); };
let aniso = 8; export const setAniso = a => aniso = a;
export function wrapTex(t, rx = 1, ry = rx, srgb) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = aniso; if (srgb) t.colorSpace = T.SRGBColorSpace; return t; }
export function canvas(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); return wrapTex(t, 1, 1, srgb); }
// f(x,y in 0..1) -> [r,g,b, height, roughness] all 0..1 (colour in sRGB)
export function bake(n, f, bump = 2, rx = 1, ry = rx) {
  const C = new Uint8Array(n * n * 4), N = new Uint8Array(n * n * 4), R = new Uint8Array(n * n * 4), h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, o = f(x / n, y / n); C[i * 4] = o[0] * 255; C[i * 4 + 1] = o[1] * 255; C[i * 4 + 2] = o[2] * 255; C[i * 4 + 3] = 255; h[i] = o[3]; R[i * 4 + 1] = o[4] * 255; R[i * 4 + 3] = 255; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, dx = (h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n]) * bump, dy = (h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]) * bump, l = 1 / Math.hypot(dx, dy, 1); N[i * 4] = (-dx * l * .5 + .5) * 255; N[i * 4 + 1] = (-dy * l * .5 + .5) * 255; N[i * 4 + 2] = (l * .5 + .5) * 255; N[i * 4 + 3] = 255; }
  const mk = (d, s) => { const t = new T.DataTexture(d, n, n); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; wrapTex(t, rx, ry, s); t.needsUpdate = true; return t; };
  return { map: mk(C, true), normalMap: mk(N), roughnessMap: mk(R) };
}
const loader = new T.TextureLoader();
export const photo = (name, rx, ry, tint = 0xffffff, o = {}) => { const g = (n, s) => wrapTex(loader.load(`tex/${name}_${n}.jpg`), rx, ry, s); return new T.MeshStandardMaterial({ map: g('diffuse', true), bumpMap: g('bump'), bumpScale: o.bump ?? 1.2, roughnessMap: g('roughness'), roughness: o.rough ?? 1, color: tint, ...(o.x || {}) }); };
export const plaster = (tint, rx = 6, ry = 3) => new T.MeshStandardMaterial({ ...bake(256, (x, y) => { const a = fbm(x * 8, y * 8, 8, 5); const v = .93 + a * .06; return [v, v, v, a, .9]; }, 3, rx, ry), color: tint, roughness: 1 });
export const concrete = (tint, rx = 3) => new T.MeshStandardMaterial({ ...bake(512, (x, y) => { const a = fbm(x * 4, y * 4, 4, 6), b = fbm(x * 9 + 3, y * 9, 9, 3), s = noise(x * 128, y * 128, 128) > .93 ? -.08 : 0; const v = .55 + (a - .5) * .5 + (b > .62 ? -(b - .62) * .7 : 0) + s; return [v, v * .985, v * .96, a * .5 + s * 2, .55 + a * .35]; }, 1.2, rx), color: tint });
export const ply = (tint, rx = 1, ry = 1) => new T.MeshStandardMaterial({ ...bake(512, (x, y) => { const w = fbm(x * 2, y * 5, 1 << 3, 3) * 9; const g = Math.sin((y * 14 + w) * 3.1) * .5 + .5, f = noise(x * 8, y * 256, 256); const v = .80 + g * .07 - f * .07; return [v, v * .82, v * .6, f * .3 + g * .1, .55 + f * .2]; }, .9, rx, ry), color: tint });
export const carpet = (f, rx, ry = rx) => new T.MeshStandardMaterial({ ...bake(512, (x, y) => { const a = noise(x * 170, y * 170, 170), b = noise(x * 90 + 9, y * 90, 90); const c = f(x, y), k = .62 + a * .5; return [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k), a * .8 + b * .5, 1]; }, 2.6, rx, ry) });
export const shadowTex = () => canvas(128, 128, (g, w) => { const r = g.createRadialGradient(64, 64, 8, 64, 64, 64); r.addColorStop(0, 'rgba(0,0,0,.95)'); r.addColorStop(.45, 'rgba(0,0,0,.62)'); r.addColorStop(.75, 'rgba(0,0,0,.18)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
