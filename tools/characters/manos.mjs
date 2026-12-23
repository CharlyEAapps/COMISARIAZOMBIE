import { cone, ell, box, ring, hex, mul, lerpC, noise3 } from './body.mjs';
import { HANDS, FOREARMS } from '../../src/render/gfx/HandsData.js';

// Manos de Carlos para la primera persona: guante táctico de medio dedo, yemas al aire y antebrazo
// remangado. Se esculpen cerradas sobre la empuñadura de cada arma (medidas de WeaponModels.js).
const GLOVE = hex(0x474d59), PAD = hex(0x6d7583), STRAP = hex(0x24272d), SKIN = hex(0xd9a47c), NAIL = hex(0xf0c9b0), NAVY = hex(0x2f4a86);
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const SIZE = [0.98, 1.05, 1.0, 0.88]; // grosor de índice, corazón, anular y meñique

/** Capas de una mano. fingers: 4 listas de puntos [nudillo, …, yema]; thumb: 4 puntos; metas: 4 puntos en la muñeca. */
function hand(name, { bone, at, wrist }, { fingers, thumb, metas, back, palm = [], ghosts }) {
  const T = (p) => p.map((v, i) => v + at[i]), W = T(wrist), R = 0.0102;
  const glove = [], skin = [], knuckles = [], nails = [];
  fingers.forEach((pts, i) => {
    const P = pts.map(T), r = R * SIZE[i], n = P.length - 1;
    knuckles.push([P[0], 0.0125]);
    glove.push(cone(bone, T(metas[i]), P[0], 0.0155, 0.0132, { k: 0.016 }), ell(bone, P[0], [0.0138, 0.0138, 0.0138], { k: 0.008 }));
    // Guante hasta la mitad de la segunda falange; el resto, piel.
    glove.push(cone(bone, P[0], P[1], r + 0.0032, r + 0.0022, { k: 0.007 }), cone(bone, P[1], lerp(P[1], P[2], 0.36), r + 0.0022, r + 0.0024, { k: 0.004 }));
    for (let k = 1; k < n; k++) skin.push(cone(bone, P[k], P[k + 1], r * (1.02 - 0.07 * (k - 1)), r * (0.97 - 0.09 * (k - 1)), { k: 0.0035 }));
    skin.push(ell(bone, P[n], [r * 0.9, r * 0.9, r * 0.9], { k: 0.004 }));
  });
  const H = thumb.map(T);
  glove.push(cone(bone, H[0], H[1], 0.0205, 0.0152, { k: 0.02 }), cone(bone, H[1], lerp(H[1], H[2], 0.55), 0.0146, 0.0135, { k: 0.008 }));
  skin.push(cone(bone, H[1], H[2], 0.0122, 0.0116, { k: 0.004 }), cone(bone, H[2], H[3], 0.0116, 0.0094, { k: 0.005 }));
  knuckles.push([H[1], 0.0115]);
  for (const [c, r] of palm) glove.push(ell(bone, T(c), r, { k: 0.02 }));
  // La mano acaba en una bola: gira dentro del puño del guante, que va con el antebrazo, y la muñeca
  // se dobla sin que se abra ni se cruce nada.
  const mid = T(metas.reduce((a, m) => a.map((v, i) => v + m[i] / 4), [0, 0, 0]));
  glove.push(cone(bone, mid, W, 0.026, 0.0282, { k: 0.024 }));
  // Dorso: refuerzo sobre los metacarpianos.
  const [bc, br] = back; const B0 = T(bc);
  const G = ghosts.map(([c, h, rx = 0]) => box(bone, T(c), h, { r: 0.004, rot: rx ? [rx, 0, 0] : null }));
  return [
    { name: `${name}-arma`, ghost: true, prims: G },
    { name: `${name}-guante`, voxel: 0.0031, density: 9, pbr: [0, 0.78], soft: 0.004, hide: 0.004, prims: glove,
      disp: (x, y, z) => { const d = dist([x, y, z], B0); return d < br ? 0.0016 * Math.min(1, (br - d) / 0.004) : 0; },
      paint: (p) => {
        let c = mul(GLOVE, 0.82 + noise3(p[0] * 700, p[1] * 700, p[2] * 700) * 0.4);
        if (dist(p, B0) < br - 0.001) c = mul(PAD, 0.86 + 0.14 * noise3(p[0] * 300, p[1] * 300, p[2] * 300));
        for (const [q, r] of knuckles) if (dist(p, q) < r * 1.22) c = mul(PAD, 0.92);
        return c;
      } },
    { name: `${name}-dedos`, voxel: 0.0027, density: 11, color: SKIN, pbr: [0, 0.5], soft: 0.004, hide: 0.003, prims: skin,
      paint: (p, c) => { const n = H[3], o = [n[0] + (n[0] >= at[0] ? 0.0085 : -0.0085), n[1] + 0.003, n[2] + 0.001]; void nails; return dist(p, o) < 0.0062 ? NAIL : mul(lerpC(c, hex(0xb97a5c), 0.35 * noise3(p[0] * 260, p[1] * 260, p[2] * 260)), 1); } },
  ];
}

/**
 * Puño alrededor de una empuñadura. F(u, v, w): u hacia el lado de las yemas (la palma está en −u),
 * v a lo largo de la empuñadura, del índice al meñique, y w hacia delante. hx, hw: medio ancho y fondo.
 */
function wrap(F, { hx, hw, v, r = 0.0105, reach = 1 }) {
  return v.map((y, i) => {
    const s = i === 3 ? 0.9 : 1;
    return [F(-(hx + r + 0.004), y, hw * 0.42), F(-(hx * 0.8 + r * 0.7), y + 0.001, hw + r * 0.75), F(hx * 0.5 * reach, y + 0.002, hw + r * 1.02 * s), F((hx + r * 0.95) * reach, y + 0.003, hw * 0.45)];
  });
}
/** Metacarpianos: del nudillo hacia la muñeca, sin llegar a juntarse. */
const metas = (fingers, wrist, k = 0.72, spread = 0.5) => { const m = fingers.reduce((a, f) => a.map((x, i) => x + f[0][i] / 4), [0, 0, 0]); return fingers.map((f) => f[0].map((x, i) => x + (wrist[i] + (x - m[i]) * spread - x) * k)); };

export function manos() {
  // Empuñadura de pistola (y de los fusiles): caja de 36 × 135 × 52 mm inclinada 0,2 rad.
  const c = Math.cos(0.2), s = Math.sin(0.2);
  const grip = (side) => (u, v, w) => [u * side, -0.06 - (v - 0.06) * c - w * s, -0.02 - (v - 0.06) * s + w * c];
  const GUN = [[[0, -0.06, -0.02], [0.019, 0.0675, 0.026], 0.2], [[0, 0.02, 0.06], [0.02, 0.034, 0.12]]];
  const L = [];

  { // Derecha en la pistola: índice en el gatillo, los otros tres cerrados y el pulgar hacia delante.
    const d = HANDS.pistola, F = grip(1), f = wrap(F, { hx: 0.0185, hw: 0.026, v: [0.016, 0.037, 0.058, 0.077] });
    f[0] = [F(-0.035, 0.014, 0.010), [-0.0335, -0.012, 0.030], [-0.0235, -0.0165, 0.055], [-0.006, -0.0185, 0.062]];
    L.push(...hand('pistola', d, { fingers: f, metas: metas(f, d.wrist), thumb: [[0.004, -0.030, -0.070], [0.0275, -0.012, -0.036], [0.0335, -0.003, -0.006], [0.0325, 0.001, 0.020]],
      palm: [[[-0.004, -0.052, -0.068], [0.026, 0.034, 0.026]], [[0.004, -0.018, -0.056], [0.017, 0.017, 0.016]]],
      back: [[-0.046, -0.046, -0.050], 0.024], ghosts: GUN }));
  }
  { // Derecha en un mango redondo a lo largo de Z (el índice, hacia la punta).
    const d = HANDS.mango, F = (u, v, w) => [u, -w, 0.036 - v], f = wrap(F, { hx: 0.023, hw: 0.023, v: [0, 0.021, 0.042, 0.061] });
    L.push(...hand('mango', d, { fingers: f, metas: metas(f, d.wrist), thumb: [[0.004, 0.052, -0.012], [0.026, 0.028, 0.022], [0.034, 0.002, 0.036], [0.021, -0.024, 0.037]],
      palm: [[[-0.004, 0.046, -0.022], [0.027, 0.022, 0.034]]], back: [[-0.046, 0.038, -0.010], 0.024], ghosts: [[[0, 0, 0.02], [0.022, 0.022, 0.1]]] }));
  }
  { // Izquierda de apoyo: envuelve los dedos de la derecha, pulgar pegado al armazón.
    const d = HANDS.apoyo, F = grip(-1), f = wrap(F, { hx: 0.0345, hw: 0.0455, v: [0.047, 0.067, 0.087, 0.105], reach: 0.92 });
    L.push(...hand('apoyo', d, { fingers: f, metas: metas(f, d.wrist), thumb: [[0.040, -0.062, -0.054], [0.049, -0.034, -0.022], [0.046, -0.021, 0.012], [0.036, -0.016, 0.040]],
      palm: [[[0.044, -0.080, -0.045], [0.018, 0.034, 0.034]]], back: [[0.066, -0.086, -0.018], 0.023], ghosts: GUN }));
  }
  { // Izquierda bajo el guardamanos: origen en el centro de su cara inferior (70 mm de ancho).
    const d = HANDS.guardamanos, f = [0.046, 0.024, 0.002, -0.018].map((z, i) => [[-0.006, -0.0165, z], [-0.034, -0.012, z + 0.003], [-0.0475, 0.012, z + 0.005], [-0.0455, i === 3 ? 0.03 : 0.036, z + 0.006]]);
    L.push(...hand('guardamanos', d, { fingers: f, metas: metas(f, d.wrist, 0.7, 0.45), thumb: [[0.030, -0.034, -0.046], [0.044, -0.013, -0.014], [0.0475, 0.008, 0.012], [0.0455, 0.022, 0.034]],
      palm: [[[0.014, -0.024, -0.018], [0.032, 0.014, 0.034]]], back: [[0.012, -0.042, -0.008], 0.024], ghosts: [[[0, 0.034, 0], [0.035, 0.034, 0.2]]] }));
  }
  { // Izquierda en una empuñadura delantera vertical (34 × 40 mm) o sujetando un cargador.
    const d = HANDS.vertical, F = (u, v, w) => [-u, 0.030 - v, w], f = wrap(F, { hx: 0.0175, hw: 0.02, v: [0, 0.021, 0.042, 0.061] });
    L.push(...hand('vertical', d, { fingers: f, metas: metas(f, d.wrist), thumb: [[0.004, 0.012, -0.050], [-0.024, 0.030, -0.022], [-0.031, 0.036, 0.004], [-0.027, 0.034, 0.028]],
      palm: [[[0.004, -0.010, -0.044], [0.024, 0.034, 0.022]]], back: [[0.042, -0.004, -0.032], 0.023], ghosts: [[[0, 0, 0], [0.017, 0.06, 0.02]]] }));
  }
  for (const [k, { bone, at }] of Object.entries(FOREARMS)) {
    const q = k === 'R' ? -1 : 1, T = (x, y, z) => [at[0] + x * q, at[1] + y, at[2] + z];
    L.push({ name: `antebrazo-${k}`, voxel: 0.006, density: 2.2, color: SKIN, pbr: [0, 0.55], soft: 0.01,
      prims: [cone(bone, T(0, 0, 0), T(0, 0, -0.10), 0.0265, 0.034, { k: 0.03 }), cone(bone, T(0, 0, -0.10), T(0, -0.002, -0.27), 0.034, 0.046, { k: 0.04 }),
        ell(bone, T(0.012, 0.004, -0.165), [0.036, 0.034, 0.075], { k: 0.04 }), ell(bone, T(-0.010, -0.010, -0.15), [0.032, 0.032, 0.07], { k: 0.04 })],
      paint: (p, c) => { const h = noise3(p[0] * 420, p[1] * 420, p[2] * 90); return mul(lerpC(c, hex(0x7a543c), (h > 0.62 && p[1] > at[1] - 0.01 ? 0.34 : 0.1) * h), 0.97 + 0.06 * noise3(p[0] * 40, p[1] * 40, p[2] * 40)); } });
    L.push({ name: `manga-${k}`, voxel: 0.0085, density: 1.2, color: NAVY, pbr: [0, 0.9], soft: 0.01,
      prims: [cone(bone, T(0, 0, -0.225), T(0, -0.01, -0.5), 0.058, 0.075, { k: 0.02 }), ring(bone, T(0, 0, -0.222), [0.05, 0.05], 0.012, { h: 0.02, rot: [Math.PI / 2, 0, 0], k: 0.01 })],
      cut: (x, y, z) => z - at[2] + 0.205, disp: (x, y, z) => (noise3(x * 45, y * 45, z * 70) - 0.5) * 0.008,
      paint: (p, col) => mul(col, (p[2] > -0.245 ? 1.3 : 0.95) * (0.9 + 0.2 * noise3(p[0] * 60, p[1] * 60, p[2] * 60))) });
    const gz = (z) => z - at[2], cloth = (p) => mul(GLOVE, 0.82 + noise3(p[0] * 700, p[1] * 700, p[2] * 700) * 0.4);
    L.push({ name: `puno-${k}`, voxel: 0.0031, density: 9, pbr: [0, 0.78], soft: 0.01, prims: [cone(bone, T(0, 0, 0.004), T(0, 0, -0.036), 0.0312, 0.0342, { k: 0.01 }), ring(bone, T(0, 0, -0.036), [0.0325, 0.0325], 0.0032, { rot: [Math.PI / 2, 0, 0], k: 0.004 })],
      cut: (x, y, z) => Math.max(gz(z) - 0.012, -0.0395 - gz(z)), paint: cloth },
    { name: `velcro-${k}`, voxel: 0.0031, density: 6, color: STRAP, pbr: [0, 0.6], soft: 0.01, prims: [cone(bone, T(0, 0, 0.0), T(0, 0, -0.022), 0.0332, 0.035, { k: 0.002 }), box(bone, T(0.012, 0.0335, -0.011), [0.011, 0.003, 0.0085], { r: 0.002, k: 0.003, color: PAD })],
      cut: (x, y, z) => Math.max(gz(z) - 0.0, -0.022 - gz(z)) });
    if (k === 'L') L.push( // reloj
      { name: 'correa', voxel: 0.0034, density: 4, color: hex(0x101216), pbr: [0, 0.55], soft: 0.01, prims: [ring(bone, T(0, 0, -0.062), [0.0352, 0.0345], 0.0034, { h: 0.011, rot: [Math.PI / 2, 0, 0], k: 0.002 })] },
      { name: 'reloj', voxel: 0.0026, density: 9, color: hex(0x20242b), pbr: [0.9, 0.35], soft: 0.01, prims: [box(bone, T(0, 0.0385, -0.062), [0.0165, 0.0062, 0.0185], { r: 0.004, k: 0.002 })],
        paint: (p, col) => (p[1] > 0.0438 && Math.abs(p[0] - at[0]) < 0.0115 && Math.abs(p[2] + 0.062) < 0.013 ? hex(0x9fd8b0) : col) });
  }
  return { id: 'manos', density: 4600, head: 1, hand: 1, foot: 1, layers: L };
}
