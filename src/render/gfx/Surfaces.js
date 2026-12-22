import * as THREE from 'three';
import { fbm, voronoi, clamp01, lerp, sstep } from './Noise.js';

// Materiales de superficie (suelos y muros) generados por código en una única texture array:
// RGB = color (sRGB), A = altura (de ella salen el relieve y parte de la rugosidad en el shader).
// m = metros que ocupa la baldosa · rough = rugosidad base · relief = profundidad del relieve (m).
const N = 512;

export const SURFACES = [
  { id: 'asfalto', m: 4, rough: 0.9, relief: 0.012 },
  { id: 'tierra', m: 4, rough: 0.96, relief: 0.03 },
  { id: 'damero', m: 2, rough: 0.34, relief: 0.004 },
  { id: 'hormigon', m: 4, rough: 0.8, relief: 0.007 },
  { id: 'hormigon_lineas', m: 4, rough: 0.55, relief: 0.004 },
  { id: 'moqueta', m: 1, rough: 0.98, relief: 0.006 },
  { id: 'linoleo', m: 2, rough: 0.4, relief: 0.002 },
  { id: 'madera', m: 2, rough: 0.42, relief: 0.005 },
  { id: 'chapa', m: 1, rough: 0.42, relief: 0.008, metal: 0.75 },
  { id: 'baldosa_blanca', m: 2, rough: 0.2, relief: 0.005 },
  { id: 'baldosa_azul', m: 1, rough: 0.2, relief: 0.004 },
  { id: 'terrazo', m: 2, rough: 0.26, relief: 0.001 },
  { id: 'acera', m: 2, rough: 0.82, relief: 0.012 },
  { id: 'ladrillo', m: 2, rough: 0.86, relief: 0.02 },
  { id: 'yeso', m: 4, rough: 0.82, relief: 0.006 },
];
export const SURFACE_INDEX = Object.fromEntries(SURFACES.map((s, k) => [s.id, k]));

/** Genera la texture array. Devuelve { texture, rough, relief, metal, inv } (arrays por capa). */
export function makeSurfaceArray() {
  const n2 = N * N, data = new Uint8Array(n2 * 4 * SURFACES.length);
  // Ruidos base compartidos (se reutilizan con desplazamientos enteros: siguen siendo teselables).
  const A = new Float32Array(n2), B = new Float32Array(n2), E = new Float32Array(n2), I = new Float32Array(n2), G = new Float32Array(n2);
  {
    const a = fbm(5, 4, 5, 0.55), b = fbm(9, 64, 2, 0.6), v = voronoi(3, 9), o = [0, 0, 0], g = fbm(77, 2, 2);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = y * N + x, u = x / N, w = y / N;
      A[k] = clamp01((a(u, w) - 0.24) * 1.95); B[k] = b(u, w); G[k] = clamp01((g(u, w) - 0.2) * 1.7);
      v(u, w, o); E[k] = o[1] - o[0]; I[k] = o[2];
    }
  }
  const at = (T, x, y) => T[(y & (N - 1)) * N + (x & (N - 1))];
  let L = 0;
  const put = (x, y, r, g, b, h) => {
    const k = (L * n2 + y * N + x) * 4;
    data[k] = clamp01(r) * 255; data[k + 1] = clamp01(g) * 255; data[k + 2] = clamp01(b) * 255; data[k + 3] = clamp01(h) * 255;
  };
  /** Rejilla de baldosas de `t` px con junta `j` px: [distancia al borde 0..1, id x, id y]. */
  const tile = (x, y, t, j) => {
    const tx = x % t, ty = y % t, e = Math.min(tx, ty, t - 1 - tx, t - 1 - ty);
    return [clamp01((e - j * 0.5) / Math.max(1.2, j)), (x / t) | 0, (y / t) | 0];
  };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const gens = {
    asfalto(x, y) {
      const f = at(B, x, y), m = at(A, x, y), g = at(G, x, y), peb = at(B, x * 2 + 31, y * 2 + 7);
      const crack = 1 - sstep(0.0, 0.035, at(E, x + ((m - 0.5) * 26 | 0), y + ((f - 0.5) * 12 | 0)));
      const c = crack * sstep(0.55, 0.75, at(A, x + 200, y + 90));
      let v = 0.36 + (peb - 0.5) * 0.085 + (m - 0.5) * 0.05 + (peb > 0.74 ? 0.035 : 0);
      const patch = sstep(0.5, 0.53, g) * 0.035;
      v = v - patch - c * 0.14;
      put(x, y, v * 1.0, v * 1.005, v * 1.03, 0.55 + (peb - 0.5) * 0.45 - c * 0.5 - patch);
    },
    tierra(x, y) {
      const m = at(A, x, y), f = at(B, x * 2, y * 2), g = at(A, x + 77, y + 201);
      const gr = sstep(0.3, 0.6, g);
      put(x, y, lerp(0.30, 0.20, gr) + (f - 0.5) * 0.12, lerp(0.25, 0.27, gr) + (f - 0.5) * 0.13, lerp(0.17, 0.11, gr) + (f - 0.5) * 0.07, m * 0.6 + f * 0.4);
    },
    damero(x, y) {
      const [e, i, j] = tile(x, y, 128, 2), d = (i + j) & 1, m = at(A, x + i * 91, y + j * 57), v = 1 - sstep(0, 0.05, Math.abs(m - 0.5));
      const w = hash(i, j) * 0.05, s = at(A, x + 40, y + 190) * 0.06;
      const c = d ? [0.55, 0.52, 0.48] : [0.84, 0.815, 0.765];
      const q = (d ? -0.06 : -0.10) * v + w - s;
      const k = e < 1 ? lerp(0.45, 1, e) : 1;
      put(x, y, (c[0] + q) * k, (c[1] + q) * k, (c[2] + q) * k, e * 0.8 + 0.1);
    },
    hormigon(x, y) {
      const m = at(A, x, y), f = at(B, x, y), g = at(G, x + 90, y), [e] = tile(x, y, 256, 3);
      const crack = (1 - sstep(0, 0.03, at(E, x + ((m - 0.5) * 30 | 0), y))) * sstep(0.6, 0.75, at(A, x + 300, y));
      const v = 0.56 + (m - 0.5) * 0.17 + (f - 0.5) * 0.09 - g * 0.06 - crack * 0.2;
      const k = lerp(0.55, 1, e);
      put(x, y, v * k, v * 0.985 * k, v * 0.945 * k, e * 0.5 + 0.2 + f * 0.25 - crack * 0.3);
    },
    hormigon_lineas(x, y) {
      const m = at(A, x + 60, y + 11), f = at(B, x, y), sc = at(A, (x >> 2) + 17, y * 3);
      const v = 0.47 + (m - 0.5) * 0.12 + (f - 0.5) * 0.05 - (sc > 0.72 ? 0.06 : 0);
      put(x, y, v * 0.99, v, v * 0.98, 0.5 + (f - 0.5) * 0.4);
    },
    moqueta(x, y) {
      const f = at(B, x * 3, y * 3), w = Math.sin(x * 0.785) * Math.sin(y * 0.785 + Math.floor(x / 8) * 1.7), m = at(A, x, y);
      const v = 1 + (f - 0.5) * 0.45 + w * 0.13 + (m - 0.5) * 0.14;
      put(x, y, 0.33 * v, 0.41 * v, 0.53 * v, 0.4 + w * 0.3 + (f - 0.5) * 0.6);
    },
    linoleo(x, y) {
      const [e, i, j] = tile(x, y, 64, 1), d = (i + j) & 1, m = at(A, x, y), f = at(B, x, y);
      const c = d ? [0.66, 0.60, 0.46] : [0.83, 0.79, 0.66], q = (f - 0.5) * 0.08 - (m - 0.5) * 0.08, k = lerp(0.8, 1, e);
      put(x, y, (c[0] + q) * k, (c[1] + q) * k, (c[2] + q) * k, e * 0.5 + 0.3);
    },
    madera(x, y) {
      const pw = 42.6667, p = Math.floor(y / pw), off = Math.floor(hash(p, 3) * 512), lx = (x + off) % 512, b = Math.floor(lx / 256);
      const id = hash(p, b + 7), ty = y % pw, ex = lx % 256;
      const e = clamp01(Math.min(ty, pw - ty, ex, 256 - ex) / 1.8);
      const gx = (x >> 3) + p * 37 + b * 80, gr = at(A, gx, (y * 3 + p * 61) | 0), gr2 = at(B, x >> 2, y * 2 + p * 13);
      const v = 0.78 + id * 0.36 + (gr - 0.5) * 0.42 + (gr2 - 0.5) * 0.22, k = lerp(0.35, 1, e);
      put(x, y, 0.52 * v * k, 0.315 * v * k, 0.17 * v * k, e * 0.75 + (gr - 0.5) * 0.2);
    },
    chapa(x, y) {
      const c = 64, i = (x / c) | 0, j = (y / c) | 0, u = (x % c) / c - 0.5, v = (y % c) / c - 0.5;
      const s = (i + j) & 1 ? 1 : -1, a = (u + s * v) * 0.7071, b = (u - s * v) * 0.7071;
      const h = 1 - sstep(0.75, 1, Math.hypot(a / 0.36, b / 0.1)), m = at(A, x, y), f = at(B, x, y);
      const w = 0.48 + h * 0.16 + (m - 0.5) * 0.14 + (f - 0.5) * 0.06;
      put(x, y, w * 0.95, w * 0.99, w * 1.04, 0.2 + h * 0.7);
    },
    baldosa_blanca(x, y) {
      const [e, i, j] = tile(x, y, 102.4, 3.2), q = hash(i, j) * 0.05, m = at(A, x, y), g = at(A, x + 77, y + 33);
      const k = lerp(0.58 - g * 0.15, 1, e), v = 0.80 + q - (m > 0.72 ? (m - 0.72) * 0.35 : 0);
      put(x, y, v * k * 0.985, v * k, v * k * 0.985, e * 0.85);
    },
    baldosa_azul(x, y) {
      const [e, i, j] = tile(x, y, 64, 3), q = hash(i, j) * 0.13, k = lerp(0.62, 1, e);
      put(x, y, (0.42 + q) * k, (0.62 + q) * k, (0.72 + q * 0.7) * k, e * 0.85);
    },
    terrazo(x, y) {
      const id = at(I, x * 4, y * 4), e = at(E, x * 4, y * 4), id2 = at(I, x * 7 + 99, y * 7), e2 = at(E, x * 7 + 99, y * 7), m = at(A, x, y);
      let c = [0.80, 0.77, 0.715];
      const chip = (t) => (t < 0.2 ? [0.60, 0.54, 0.47] : t < 0.55 ? [0.87, 0.845, 0.79] : t < 0.8 ? [0.71, 0.685, 0.635] : [0.74, 0.65, 0.56]);
      if (id2 > 0.45 && e2 > 0.2) c = chip((id2 - 0.45) / 0.55);
      if (id > 0.7 && e > 0.2) c = chip((id - 0.7) / 0.3);
      const [t] = tile(x, y, 256, 2), k = lerp(0.72, 1, t) * (0.97 + (m - 0.5) * 0.08);
      put(x, y, c[0] * k, c[1] * k, c[2] * k, 0.4 + t * 0.4);
    },
    acera(x, y) {
      const [e, i, j] = tile(x, y, 128, 4), [e2] = tile(x + 16, y + 16, 32, 3), m = at(A, x, y), f = at(B, x, y);
      const v = 0.53 + hash(i, j) * 0.07 + (m - 0.5) * 0.14 + (f - 0.5) * 0.1, k = lerp(0.45, 1, e) * lerp(0.9, 1, e2);
      put(x, y, v * k, v * 0.97 * k, v * 0.915 * k, e * (0.55 + e2 * 0.3) + (f - 0.5) * 0.1);
    },
    ladrillo(x, y) {
      const bh = 25.6, row = Math.floor(y / bh), bw = 64, sx = (x + (row & 1) * 32) % N, i = Math.floor(sx / bw);
      const tx = sx % bw, ty = y % bh, e = clamp01((Math.min(tx, bw - tx, ty, bh - ty) - 1.4) / 2);
      const id = hash(i, row), f = at(B, x, y), m = at(A, x, y), v = 0.78 + id * 0.42 + (f - 0.5) * 0.4;
      const br = [0.47 * v, 0.245 * v, 0.175 * v], mo = 0.52 + (f - 0.5) * 0.2, s = 1 - m * 0.18;
      put(x, y, lerp(mo, br[0], e) * s, lerp(mo * 0.96, br[1], e) * s, lerp(mo * 0.88, br[2], e) * s, e * 0.75 + (f - 0.5) * 0.3 + 0.1);
    },
    yeso(x, y) {
      const m = at(A, x, y), f = at(B, x, y), g = at(G, x, y);
      const crack = (1 - sstep(0, 0.022, at(E, x + ((m - 0.5) * 40 | 0), y + ((f - 0.5) * 8 | 0)))) * sstep(0.66, 0.8, at(A, x + 250, y + 40));
      const v = 0.84 + (m - 0.5) * 0.06 + (f - 0.5) * 0.04 - g * 0.04 - crack * 0.22;
      put(x, y, v, v * 0.98, v * 0.94, 0.5 + (m - 0.5) * 0.7 + (f - 0.5) * 0.35 - crack * 0.5);
    },
  };
  for (L = 0; L < SURFACES.length; L++) {
    const g = gens[SURFACES[L].id];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) g(x, y);
  }
  const t = new THREE.DataArrayTexture(data, N, N, SURFACES.length);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const arr = (k, def = 0) => SURFACES.map((s) => s[k] ?? def);
let shared = null;
/** Uniforms de las superficies (compartidos por suelo y muros). */
export function surfaceUniforms() {
  shared ??= {
    uSurf: { value: makeSurfaceArray() },
    uSurfInv: { value: SURFACES.map((s) => 1 / s.m) },
    uSurfRough: { value: arr('rough') },
    uSurfRelief: { value: arr('relief') },
    uSurfMetal: { value: arr('metal') },
  };
  return shared;
}

export const SURF_PARS = /* glsl */`
uniform highp sampler2DArray uSurf;
uniform float uSurfInv[${SURFACES.length}]; uniform float uSurfRough[${SURFACES.length}]; uniform float uSurfRelief[${SURFACES.length}]; uniform float uSurfMetal[${SURFACES.length}];
/** Color y altura de la capa L; en \`g\`, el gradiente de altura en metros. */
vec4 surf(int L, vec2 p, out vec2 g) {
  float s = uSurfInv[L]; vec2 uv = p * s;
  vec4 c = texture(uSurf, vec3(uv, float(L)));
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float e = 1.5 / 512.;
  float hx = textureGrad(uSurf, vec3(uv + vec2(e, 0.), float(L)), dx, dy).a, hy = textureGrad(uSurf, vec3(uv + vec2(0., e), float(L)), dx, dy).a;
  g = vec2(hx - c.a, hy - c.a) * uSurfRelief[L] * s / e;
  return c;
}
`;
