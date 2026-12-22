// Ruido y texturas procedurales base del apartado gráfico (todas teselables). Funciones puras
// sobre arrays: se usan al arrancar para generar las texturas de detalle, sin archivos externos.
import { rng } from '../props/Builder.js';

/** Ruido de valor teselable de periodo entero `per`: devuelve fn(x, y) → 0..1. */
export function valueNoise(seed, per) {
  const r = rng(seed);
  const t = new Float32Array(per * per);
  for (let i = 0; i < t.length; i++) t[i] = r();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per;
    const x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
    const a = t[y0 * per + x0], b = t[y0 * per + x1], c = t[y1 * per + x0], d = t[y1 * per + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

/** Ruido fractal teselable: `base` celdas por baldosa en la primera octava. fn(u, v) con u, v en 0..1. */
export function fbm(seed, base, octaves = 4, gain = 0.5) {
  const ns = [];
  let per = base;
  for (let o = 0; o < octaves; o++) { ns.push([valueNoise(seed + o * 101, per), per]); per *= 2; }
  return (u, v) => {
    let s = 0, a = 1, w = 0;
    for (let o = 0; o < octaves; o++) { s += ns[o][0](u * ns[o][1], v * ns[o][1]) * a; w += a; a *= gain; }
    return s / w;
  };
}

/** Voronoi teselable (n×n celdas): fn(u, v, out) rellena out = [d1, d2, id 0..1]. */
export function voronoi(seed, n) {
  const r = rng(seed);
  const px = new Float32Array(n * n), py = new Float32Array(n * n), id = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { px[i] = r(); py[i] = r(); id[i] = r(); }
  return (u, v, out) => {
    const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y);
    let d1 = 9, d2 = 9, k1 = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const cx = xi + a, cy = yi + b;
      const k = (((cy % n) + n) % n) * n + (((cx % n) + n) % n);
      const dx = cx + px[k] - x, dy = cy + py[k] - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < d1) { d2 = d1; d1 = d; k1 = k; } else if (d < d2) d2 = d;
    }
    out[0] = d1; out[1] = d2; out[2] = id[k1];
    return out;
  };
}

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
