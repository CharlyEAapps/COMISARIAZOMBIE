import { C, PI } from './common.js';

// Vehículos con carrocería moldeada: secciones a lo largo del coche unidas con normales suaves
// (capó, lunas y techo curvos), pasos de rueda, llantas, faros, juntas y detalles.
// Largo en X (el morro hacia +X), ancho en Z.
const GLASS = 0x111a24, SEAM = 0x20252c, TRIM = 0x1b1e22;

/**
 * Carrocería por secciones. S = [[x, bajo, cintura, techo, medioAncho, medioAnchoTecho, cabina 0/1/2]…]
 * cabina: 1 = ventanillas entre esta sección y la siguiente; 2 = luna (delantera o trasera).
 */
function shell(b, S, paint, { low = paint, top = paint } = {}) {
  const V = [], F = [], R = 13;
  for (const [x, y0, y1, y2, w, wt] of S) {
    const half = [[y0, w * 0.8], [y0 + 0.03, w * 0.96], [y0 + 0.16, w], [y1 - 0.07, w], [y1, w * 0.965], [y2 - 0.05, wt], [y2, wt * 0.82]];
    for (const [y, z] of half) V.push([x, y, z]);
    for (let k = half.length - 2; k >= 1; k--) V.push([x, half[k][0], -half[k][1]]);
    V.push([x, half[0][0], -half[0][1]]);
  }
  const mirror = (k) => k;
  for (let s = 0; s < S.length - 1; s++) {
    const cab = S[s][6];
    for (let k = 0; k < R; k++) {
      const a = s * R + mirror(k), a2 = s * R + ((k + 1) % R), c = a + R, c2 = a2 + R;
      const side = k <= 5 ? k : 11 - k; // 0..4 costado, 5 = del borde del techo al centro
      let col = side <= 1 ? low : paint, mat;
      if (side >= 5) col = top;
      if (cab === 1 && side === 4) { col = GLASS; mat = 'ceramica'; }
      if (cab === 2 && side >= 4) { col = GLASS; mat = 'ceramica'; }
      if (k === 12) { col = TRIM; mat = 'goma'; }
      F.push([a, c, c2, col, mat], [a, c2, a2, col, mat]);
    }
  }
  const cap = (s, flip) => {
    const o = s * R, c = V.length, y = (S[s][1] + S[s][3]) / 2;
    V.push([S[s][0], y, 0]);
    for (let k = 0; k < R; k++) { const a = o + k, d = o + ((k + 1) % R); F.push(flip ? [c, d, a, paint] : [c, a, d, paint]); }
  };
  cap(0, true); cap(S.length - 1, false);
  b.mesh(0, 0, 0, V, F, { crease: 50, mat: 'pintura' });
}

function wheel(b, x, z, r = 0.31, w = 0.2) {
  const s = Math.sign(z), o = { rx: PI / 2, ao: 0 };
  b.cyl(x, r, z - s * 0.05, r + 0.055, r + 0.055, w + 0.05, 0x0c0d0f, 18, { ...o, oy: -(w + 0.05) / 2, mat: 'tela' }); // paso de rueda
  b.cyl(x, r, z, r, r, w, 0x17181b, 18, { ...o, oy: -w / 2, mat: 'goma' });
  const f = z + s * (w / 2 + 0.002);
  b.cyl(x, r, f, r * 0.66, r * 0.7, 0.02, C.steelL, 16, { ...o, oy: -0.01, mat: 'metal' });
  b.cyl(x, r, f + s * 0.004, r * 0.52, r * 0.52, 0.02, 0x2c3036, 14, { ...o, oy: -0.01, mat: 'hierro' });
  for (let k = 0; k < 5; k++) {
    const a = k * PI * 0.4;
    b.box(x + Math.cos(a) * r * 0.32, r + Math.sin(a) * r * 0.32, f + s * 0.012, r * 0.62, 0.05, 0.02, C.steelL, { rz: a, oy: -0.025, ao: 0, bevel: 0, mat: 'metal' });
  }
  b.cyl(x, r, f + s * 0.012, r * 0.17, r * 0.17, 0.02, C.steel, 10, { ...o, oy: -0.01, mat: 'cromo' });
}

/** Sirenas: cúpulas roja (capa 'red') y azul (capa 'blue') sobre una base. */
function lightBar(b, x, y, len = 1.15) {
  const h = len / 2;
  b.box(x, y, 0, 0.3, 0.05, len, 0x1b1f25, { mat: 'plastico' });
  for (const [s, layer, col] of [[-1, 'red', 0xff3a3a], [1, 'blue', 0x3a6aff]]) {
    b.box(x, y + 0.05, s * (h / 2 + 0.03), 0.25, 0.1, h - 0.1, col, { layer, ao: 0.05 });
    b.light('sirena', x, y + 0.2, s * h / 2, col);
  }
  b.box(x, y + 0.05, 0, 0.26, 0.11, 0.1, C.steelL, { mat: 'metal' });
}

function sedan(b, { body, stripe, roof = body }) {
  shell(b, [
    [-1.93, 0.36, 0.66, 0.70, 0.70, 0.62, 0],
    [-1.86, 0.25, 0.76, 0.82, 0.79, 0.70, 0],
    [-1.52, 0.21, 0.82, 0.88, 0.835, 0.72, 0],
    [-1.12, 0.20, 0.84, 0.92, 0.845, 0.70, 2],
    [-0.62, 0.20, 0.85, 1.30, 0.85, 0.58, 1],
    [-0.12, 0.20, 0.85, 1.36, 0.85, 0.585, 1],
    [0.34, 0.20, 0.84, 1.33, 0.85, 0.575, 2],
    [0.98, 0.20, 0.81, 0.90, 0.845, 0.70, 0],
    [1.50, 0.21, 0.75, 0.82, 0.825, 0.70, 0],
    [1.82, 0.24, 0.66, 0.72, 0.77, 0.66, 0],
    [1.94, 0.34, 0.56, 0.60, 0.68, 0.58, 0],
  ], body, { top: roof });
  for (const x of [-1.2, 1.2]) for (const s of [-1, 1]) wheel(b, x, s * 0.76);
  for (const s of [-1, 1]) {
    // Montantes, molduras, juntas de las puertas, tiradores y retrovisores.
    b.box(-0.13, 0.86, s * 0.8, 0.05, 0.52, 0.03, TRIM, { rx: -s * 0.5, ao: 0, mat: 'plastico' });
    b.box(-0.1, 0.235, s * 0.845, 1.75, 0.06, 0.03, TRIM, { ao: 0, mat: 'plastico' });
    for (const x of [-0.86, -0.13, 0.66]) b.box(x, 0.3, s * 0.851, 0.012, 0.52, 0.006, SEAM, { ao: 0, mat: 'mate' });
    for (const x of [-0.62, 0.12]) b.box(x, 0.72, s * 0.858, 0.15, 0.028, 0.018, C.steelL, { ao: 0, mat: 'cromo' });
    b.box(0.62, 0.86, s * 0.9, 0.1, 0.1, 0.12, body, { mat: 'pintura' });
    if (stripe) b.box(-0.08, 0.5, s * 0.852, 2.35, 0.14, 0.008, stripe, { ao: 0 });
    // Faros, pilotos e intermitentes.
    b.box(1.83, 0.52, s * 0.56, 0.12, 0.11, 0.26, 0xfff4d6, { layer: 'glow', ao: 0, ry: -s * 0.28 });
    b.box(1.80, 0.50, s * 0.56, 0.13, 0.15, 0.31, 0x1b1e22, { ry: -s * 0.28, mat: 'plastico' });
    b.box(-1.88, 0.58, s * 0.6, 0.08, 0.12, 0.24, 0xff2a22, { layer: 'glow', ao: 0, ry: s * 0.2 });
    b.light('lampara', 2.15, 0.5, s * 0.58, 0xfff2c0);
  }
  b.box(1.9, 0.27, 0, 0.12, 0.17, 1.42, TRIM, { mat: 'plastico' });
  b.box(-1.88, 0.29, 0, 0.12, 0.17, 1.46, TRIM, { mat: 'plastico' });
  b.box(1.93, 0.46, 0, 0.03, 0.12, 0.62, 0x0d0f12, { ao: 0, mat: 'plastico' });
  for (let k = 0; k < 3; k++) b.box(1.945, 0.475 + k * 0.035, 0, 0.02, 0.012, 0.6, C.steelL, { ao: 0, mat: 'cromo' });
  for (const s of [-1, 1]) b.box(s > 0 ? 1.955 : -1.945, s > 0 ? 0.33 : 0.42, 0, 0.012, 0.09, 0.4, 0xf4f4f0, { ao: 0, mat: 'plastico' }); // matrículas
  for (const s of [-0.22, 0.3]) b.box(0.86, 0.945, s, 0.03, 0.015, 0.52, 0x0c0d0f, { ry: 0.25, rz: 0.5, ao: 0, mat: 'goma' }); // limpiaparabrisas
}

const sideDecal = (b, x, y, z, w, h) => {
  for (const s of [-1, 1]) { b.push(0, 0, s * z, s > 0 ? 0 : PI); b.sprite('policia_lado', s > 0 ? x : -x, y, 0, w, h); b.pop(); }
};

export const VEHICLES = {
  patrulla: {
    blocking: true,
    build(b, fp) {
      const blue = fp.variant === 'azul';
      sedan(b, { body: blue ? 0x24509c : 0xf1f2f2, stripe: blue ? 0xf1f2f2 : 0x24509c, roof: blue ? 0xf1f2f2 : 0xf1f2f2 });
      sideDecal(b, -0.1, 0.4, 0.862, 1.25, 0.244);
      lightBar(b, -0.12, 1.355);
      for (const [s, layer, col] of [[-1, 'red', 0xff3a3a], [1, 'blue', 0x3a6aff]]) b.box(1.955, 0.58, s * 0.24, 0.02, 0.04, 0.12, col, { layer, ao: 0 });
      b.cyl(-0.55, 1.3, 0.2, 0.008, 0.012, 0.5, 0x15171a, 6, { rz: 0.3, mat: 'goma' });
      b.interact('coche_sirena', 'Sirena del coche', 0.3, (fp.rot === 0 ? 1 : -1) * (fp.ld / 2 + 0.5));
    },
  },
  civil: {
    blocking: true,
    build(b, fp) {
      const v = String(fp.variant ?? '');
      sedan(b, { body: /^#?[0-9a-f]{6}$/i.test(v) ? parseInt(v.replace('#', ''), 16) : [0x9c2f2a, 0x2f6f73, 0x5b6470, 0xb8862f][fp.seed % 4] });
    },
  },
  furgoneta: {
    blocking: true,
    build(b) {
      const W = 0xf1f2f2, BL = 0x24509c;
      shell(b, [
        [-1.95, 0.34, 0.92, 1.70, 0.80, 0.70, 0],
        [-1.88, 0.24, 0.96, 1.86, 0.85, 0.76, 0],
        [-0.55, 0.22, 0.97, 1.90, 0.855, 0.78, 0],
        [0.35, 0.22, 0.97, 1.88, 0.855, 0.77, 1],
        [0.95, 0.22, 0.97, 1.76, 0.855, 0.72, 2],
        [1.50, 0.22, 0.94, 1.03, 0.845, 0.74, 0],
        [1.82, 0.25, 0.82, 0.88, 0.80, 0.70, 0],
        [1.94, 0.34, 0.64, 0.68, 0.70, 0.60, 0],
      ], W);
      for (const x of [-1.18, 1.22]) for (const s of [-1, 1]) wheel(b, x, s * 0.76, 0.33, 0.22);
      for (const s of [-1, 1]) {
        b.box(-0.1, 0.52, s * 0.858, 3.2, 0.2, 0.008, BL, { ao: 0 });
        for (const x of [-0.6, 0.32, 1.02]) b.box(x, 0.32, s * 0.858, 0.012, x > 0 ? 0.62 : 1.3, 0.006, SEAM, { ao: 0, mat: 'mate' });
        b.box(0.44, 0.84, s * 0.866, 0.16, 0.03, 0.02, C.steelL, { ao: 0, mat: 'cromo' });
        b.box(1.05, 1.02, s * 0.92, 0.1, 0.2, 0.12, TRIM, { mat: 'plastico' });
        b.box(1.83, 0.56, s * 0.58, 0.12, 0.14, 0.24, 0xfff4d6, { layer: 'glow', ao: 0, ry: -s * 0.25 });
        b.box(-1.93, 0.62, s * 0.74, 0.05, 0.3, 0.08, 0xff2a22, { layer: 'glow', ao: 0 });
        b.box(-1.95, 1.12, s * 0.36, 0.02, 0.48, 0.52, GLASS, { ao: 0, mat: 'ceramica' });
      }
      for (let k = 0; k < 7; k++) b.box(-1.965, 1.12, -0.6 + k * 0.2, 0.015, 0.48, 0.02, C.steelD, { ao: 0, mat: 'metal' });
      b.box(1.9, 0.28, 0, 0.12, 0.18, 1.44, TRIM, { mat: 'plastico' });
      b.box(-1.92, 0.27, 0, 0.1, 0.18, 1.5, TRIM, { mat: 'plastico' });
      sideDecal(b, -0.95, 1.3, 0.838, 1.5, 0.293);
      lightBar(b, 0.62, 1.86, 1.15);
      b.box(-0.9, 1.88, 0, 0.6, 0.12, 0.7, C.steel, { mat: 'metal' });
      for (let k = 0; k < 4; k++) b.box(-1.08 + k * 0.12, 2.0, 0, 0.04, 0.012, 0.56, SEAM, { ao: 0 });
    },
  },
};
