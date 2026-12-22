import { BONE as B, JOINTS } from '../../src/render/gfx/RigData.js';
import { clamp, smooth, mix, noise3, fbm3 } from './sdf.mjs';

// Piezas reutilizables de anatomía y ropa. Todo en metros, en la postura de reposo.
export { B, JOINTS, clamp, smooth, mix, noise3, fbm3 };
export const cone = (bone, a, b, r1, r2, o = {}) => ({ t: 'cone', bone, a, b, r1, r2, ...o });
export const ell = (bone, c, r, o = {}) => ({ t: 'ell', bone, c, r, ...o });
export const box = (bone, c, h, o = {}) => ({ t: 'box', bone, c, h, ...o });
export const ring = (bone, c, R, r, o = {}) => ({ t: 'ring', bone, c, R, r, ...o });
export const hex = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
export const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const lerpC = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const J = (n) => JOINTS[B[n]];
/** Aplica fn(s, L) a los dos lados: s = +1 izquierda (+X), -1 derecha. */
export const both = (fn) => [fn(1, 'L'), fn(-1, 'R')].flat();
/** Infla primitivas (ropa ajustada a la anatomía). */
export const inflate = (prims, t, o = {}) => prims.filter((p) => !p.sub).map((p) => ({
  ...p, ...o, ...(p.t === 'cone' ? { r1: p.r1 + t, r2: (p.r2 ?? p.r1) + t } : p.t === 'ell' ? { r: p.r.map((v) => v + t) } : p.t === 'box' ? { h: p.h.map((v) => v + t) } : { r: p.r + t }),
}));

/** Torso y extremidades. o: { sh hombros, mu músculo, belly barriga, fem, leg grosor, arm grosor, waist } */
export function anatomy(o = {}) {
  const sh = o.sh ?? 1, mu = o.mu ?? 1, belly = o.belly ?? 0, fem = o.fem ?? 0, lg = o.leg ?? 1, ar = o.arm ?? 1, wa = o.waist ?? 1;
  const torso = [
    ell(B.hips, [0, 0.95, -0.005], [0.158 + fem * 0.014, 0.115, 0.115], { k: 0.06 }),
    both((s) => ell(s > 0 ? B.hips : B.hips, [s * 0.075, 0.925, -0.055], [0.085, 0.085, 0.075 + fem * 0.008], { k: 0.05 })),
    cone(B.spine, [0, 1.0, 0], [0, 1.13, 0], 0.132 * wa, 0.13 * wa, { sz: 0.78, k: 0.08 }),
    ell(B.chest, [0, 1.27, -0.004], [0.163 * (0.5 + 0.5 * sh), 0.17, 0.112], { k: 0.09 }),
    cone(B.chest, [-0.170 * sh, 1.402, -0.015], [0.170 * sh, 1.402, -0.015], 0.050, 0.050, { k: 0.06 }),
    both((s) => ell(B.chest, [s * 0.075, 1.325, 0.068], [0.082 * (0.6 + 0.4 * mu), 0.06, 0.045 * mu], { k: 0.05 })),
    both((s) => ell(B.chest, [s * 0.07, 1.31, -0.085], [0.08, 0.1, 0.04], { k: 0.06 })),
    cone(B.chest, [0, 1.40, -0.018], [0, 1.50, 0.0], 0.068 * (0.7 + 0.3 * mu), 0.058, { k: 0.07 }),
    both((s) => cone(B.chest, [s * 0.03, 1.49, -0.02], [s * 0.13 * sh, 1.435, -0.02], 0.03, 0.035 * mu, { k: 0.05 })),
  ].flat();
  if (fem) torso.push(...both((s) => ell(B.chest, [s * 0.072, 1.30, 0.085], [0.062, 0.062, 0.055], { k: 0.035 })));
  if (belly > 0) torso.push(ell(B.spine, [0, 1.07, 0.03 + belly * 0.045], [0.14 + belly * 0.07, 0.13 + belly * 0.05, 0.115 + belly * 0.075], { k: 0.07 }));
  const arms = both((s, L) => {
    const S = J('ua' + L), E = J('fa' + L), W = J('ha' + L), u = B['ua' + L], f = B['fa' + L];
    const mid = add(S, [E[0] - S[0], E[1] - S[1], E[2] - S[2]], 0.5);
    return [
      ell(u, add(S, [s * 0.010 * sh, -0.020, 0]), [0.048 * ar * mu, 0.058 * ar, 0.054 * ar * mu], { k: 0.04 }),
      cone(u, S, E, 0.045 * ar, 0.038 * ar, { k: 0.04 }),
      ell(u, add(mid, [0, 0, 0.016]), [0.047 * ar * mu, 0.085, 0.046 * ar * mu], { rot: [0, 0, s * 0.523], k: 0.035 }),
      cone(f, E, W, 0.041 * ar, 0.028 * ar, { k: 0.03 }),
      ell(f, add(E, [s * 0.028, -0.05, 0.004]), [0.045 * ar * mu, 0.078, 0.043 * ar], { rot: [0, 0, s * 0.523], k: 0.035 }),
    ];
  });
  const legs = both((s, L) => {
    const T = J('th' + L), K = J('sh' + L), A = J('ft' + L), t = B['th' + L], c = B['sh' + L];
    return [
      cone(t, [T[0] + s * 0.004, T[1] - 0.03, T[2]], K, 0.082 * lg, 0.053 * lg, { k: 0.05 }),
      ell(t, [T[0] + s * 0.012, 0.74, 0.02], [0.078 * lg, 0.15, 0.075 * lg], { k: 0.05 }),
      ell(t, [K[0], K[1] + 0.01, K[2] + 0.018], [0.05 * lg, 0.055, 0.048 * lg], { k: 0.03 }),
      cone(c, K, A, 0.053 * lg, 0.036 * lg, { k: 0.04 }),
      ell(c, [K[0], 0.375, -0.02], [0.052 * lg, 0.105, 0.056 * lg], { k: 0.04 }),
    ];
  });
  return { torso, arms, legs, all: [...torso, ...arms, ...legs] };
}

/** Mano con dedos. pose: 0 = relajada, 1 = garra, 2 = puño de agarre. g = inflado (guantes). */
export function hand(L, pose = 0, g = 0, size = 1) {
  const s = L === 'L' ? 1 : -1, W = J('ha' + L), b = B['ha' + L], d = [s * 0.5, -0.866, 0], side = [s * 0.866, 0.5, 0];
  const at = (a, n, f) => [W[0] + (d[0] * a + side[0] * n) * size, W[1] + (d[1] * a + side[1] * n) * size, W[2] + f * size];
  const out = [
    cone(b, at(-0.02, 0, 0), at(0.02, 0, 0), 0.027 + g, 0.029 + g, { k: 0.02 }),
    // Palma: plana, mirando hacia el cuerpo (-side), con los dedos repartidos en Z.
    ...[-0.024, -0.008, 0.008, 0.024].map((z) => cone(b, at(0.025, 0, z * 0.8), at(0.078, 0.002, z), (0.0165 + g) * size, (0.0145 + g) * size, { k: 0.014 })),
  ];
  const curl = [0.55, 0.95, 1.5][pose], len = [0.036, 0.029, 0.022];
  [-0.026, -0.0085, 0.009, 0.026].forEach((z, i) => {
    let p = at(0.08, 0.002, z), a = 0.25 * curl + (i === 0 ? 0.1 : 0);
    const spread = pose === 1 ? (z / 0.026) * 0.35 : 0;
    len.forEach((l, k) => {
      const L2 = l * (i === 1 || i === 2 ? 1.08 : i === 0 ? 0.82 : 1) * size, c = Math.cos(a), n = Math.sin(a);
      const q = [p[0] + (d[0] * c - side[0] * n) * L2, p[1] + (d[1] * c - side[1] * n) * L2, p[2] + Math.sin(spread) * L2];
      out.push(cone(b, p, q, (0.0105 - k * 0.0012 + g) * size, (0.0098 - k * 0.0014 + g) * size, { k: 0.006 }));
      p = q; a += 0.55 * curl;
    });
  });
  const t0 = at(0.022, -0.004, 0.03), t1 = at(0.056, -0.022 - 0.012 * (pose === 2), 0.044 - 0.01 * (pose === 2)), t2 = at(0.082, -0.034 - 0.014 * (pose === 2), 0.038 - 0.02 * (pose === 2));
  out.push(cone(b, t0, t1, (0.0145 + g) * size, (0.012 + g) * size, { k: 0.014 }), cone(b, t1, t2, (0.0115 + g) * size, (0.0095 + g) * size, { k: 0.006 }));
  return out;
}

/** Cabeza. o: { w ancho, jaw, nose, brow, cheek (hundido>0), mouth abierta 0..1, y, ears } */
export function headSkin(o = {}) {
  const w = o.w ?? 1, jw = o.jaw ?? 1, ns = o.nose ?? 1, br = o.brow ?? 1, op = o.mouth ?? 0, hol = o.hollow ?? 0;
  const jy = -op * 0.022, H = B.head, M = B.jaw;
  return [
    cone(H, [0, 1.47, -0.008], [0, 1.60, 0.002], 0.056, 0.053, { k: 0.03 }),
    ell(H, [0, 1.692, -0.012], [0.086 * w, 0.096, 0.104], { k: 0.03 }),
    cone(H, [0, 1.662, 0.032], [0, 1.622, 0.05], 0.066 * w, 0.054 * w, { sz: 0.92, k: 0.035 }),
    ell(M, [0, 1.607 + jy, 0.022], [0.062 * jw, 0.034, 0.062], { k: 0.03 }),
    ell(M, [0, 1.586 + jy, 0.068], [0.027 * jw, 0.018, 0.018], { k: 0.022 }),
    both((s) => ell(H, [s * 0.048 * w, 1.652, 0.060], [0.024, 0.017, 0.021], { k: 0.024 })),
    both((s) => cone(H, [s * 0.014, 1.697, 0.088], [s * 0.054, 1.70, 0.072], 0.0115 * br, 0.010 * br, { k: 0.018 })),
    both((s) => ell(H, [s * 0.034, 1.676, 0.098], [0.021, 0.0135, 0.02], { k: 0.016, sub: 1 })),
    ...(hol ? both((s) => ell(H, [s * 0.062, 1.622, 0.066], [0.018, 0.024, 0.02 * hol], { k: 0.025, sub: 1 })) : []),
    cone(H, [0, 1.686, 0.088], [0, 1.652, 0.110 + 0.004 * ns], 0.0085, 0.0135 * ns, { k: 0.012 }),
    both((s) => ell(H, [s * 0.0125 * ns, 1.647, 0.103], [0.0085, 0.0075, 0.009], { k: 0.008 })),
    ell(H, [0, 1.6295, 0.0915], [0.026, 0.0068, 0.0115], { k: 0.008 }),
    ell(M, [0, 1.6155 + jy, 0.0885], [0.023, 0.0072, 0.0115], { k: 0.008 }),
    ell(H, [0, 1.6225 + jy * 0.5, 0.101], [0.026, 0.0028 + op * 0.013, 0.022], { k: 0.005, sub: 1 }),
    ...(o.ears === 0 ? [] : both((s) => [ell(H, [s * 0.089 * w, 1.664, -0.006], [0.0085, 0.028, 0.0175], { rot: [0.1, s * 0.35, 0], k: 0.008 }), ell(H, [s * 0.097 * w, 1.667, 0.0], [0.006, 0.016, 0.009], { k: 0.006, sub: 1 })])),
  ].flat();
}
export const eyes = (r = 0.0135, z = 0.0755) => both((s) => ell(B.head, [s * 0.034, 1.6755, z], [r, r, r]));

/** Pinta una cara: cejas, labios, ojeras, barba. Devuelve fn(p, c) → color. */
export function facePaint({ brow = [0.16, 0.11, 0.08], browW = 0.0055, lips = [0.62, 0.34, 0.30], bags = 0.25, beard = 0, beardC = [0.3, 0.24, 0.2], blush = 0.06, rot = 0, seed = 0 } = {}) {
  return (p, c) => {
    const x = Math.abs(p[0]), y = p[1], z = p[2];
    let r = c;
    const v = fbm3(p[0] * 40 + seed, y * 40, z * 40);
    r = mul(r, 0.93 + v * 0.14);
    if (z > 0.03) {
      r = lerpC(r, [r[0] * 0.98, r[1] * 0.78, r[2] * 0.74], blush * 5 * smooth(0.03, 0.0, Math.hypot(x - 0.046, y - 1.648)));
      r = mul(r, 1 - bags * smooth(0.021, 0.008, Math.hypot((x - 0.034) * 0.8, y - 1.668)) * (1 - 0.0));
      if (beard) {
        const m = smooth(1.652, 1.632, y + (x > 0.05 ? -0.012 : 0)) * smooth(0.0, 0.03, z) * (1 - smooth(0.010, 0.005, Math.hypot(x * 0.42, y - 1.622)));
        r = lerpC(r, beardC, m * beard * (0.75 + 0.5 * noise3(p[0] * 300, y * 300, z * 300)));
      }
      const bl = Math.abs(y - (1.7015 + (x - 0.034) * (x < 0.034 ? 0.12 : -0.18)));
      if (x > 0.011 && x < 0.058 && z > 0.05) r = lerpC(r, brow, smooth(browW, browW * 0.45, bl));
      if (z > 0.082 && x < 0.028) r = lerpC(r, lips, smooth(0.0115, 0.007, Math.hypot(x * 0.36, (y - 1.6225) * 1.0)) * 0.85);
    }
    if (rot) {
      const n = fbm3(p[0] * 17 + seed, y * 17 + 4, z * 17);
      r = lerpC(r, [r[0] * 0.55, r[1] * 0.60, r[2] * 0.50], rot * smooth(0.55, 0.72, n));
      r = lerpC(r, [r[0] * 0.72, r[1] * 0.5, r[2] * 0.62], rot * 0.8 * smooth(0.045, 0.012, Math.hypot(x - 0.034, y - 1.672)) * (z > 0.03 ? 1 : 0));
    }
    return r;
  };
}

// ---------------------------------------------------------------- ropa: recortes y pliegues
/** Distancia a lo largo del brazo desde el hombro (0 en el hombro, 0,285 codo, 0,545 muñeca). */
export const armT = (x, y) => (Math.abs(x) - 0.185) * 0.5 - (y - 1.42) * 0.866;
export const onArm = (x, y) => Math.abs(x) > 0.19 + Math.max(0, 1.36 - y) * 0.25;
/** Borde roto: desplazamiento de un dobladillo. */
export const rag = (x, z, amt, seed = 0) => (noise3(x * 22 + seed, 3.1, z * 22) - 0.5) * amt * 2 + (noise3(x * 60 + seed, 9.7, z * 60) - 0.5) * amt * 0.7;
/** Recorte de camisa: por debajo de `hem`, pasada la manga `sleeve`, escote `neck`, y rotos. */
export function shirtCut({ hem = 0.94, sleeve = 0.52, neck = 1.465, torn = 0, seed = 0, open = 0 }) {
  return (x, y, z) => {
    let d = y - 9;
    const a = onArm(x, y);
    if (a) d = armT(x, y) - sleeve - (torn ? rag(z, y, torn * 0.05, seed) : 0);
    else d = Math.max(hem + (torn ? rag(x, z, torn * 0.05, seed) : 0) - y, y - neck - Math.max(0, -z) * 0.25);
    if (open) d = Math.max(d, z > 0 ? open * smooth(0.95, 1.45, y) * 0.5 + open * 0.5 - Math.abs(x) : -1);
    if (torn) d = Math.max(d, (noise3(x * 15 + seed, y * 6 + x * 5, z * 15 + 5) - (0.83 - torn * 0.09)) * 0.07);
    return d;
  };
}
/** Pliegues de tela: ondas que se concentran en codos, axilas, cintura, rodillas y tobillos. */
export const folds = (amp = 1) => (x, y, z) => {
  const w = noise3(x * 14, y * 20, z * 14) - 0.5;
  let d = w * 0.006;
  if (y > 0.9) {
    if (onArm(x, y)) { const t = armT(x, y); d += Math.sin(t * 125 + z * 40 + w * 5) * 0.0035 * (smooth(0.09, 0.0, Math.abs(t - 0.285)) + 0.5 * smooth(0.07, 0, Math.abs(t - 0.50)) + 0.25); }
    else d += Math.sin(y * 85 + x * 28 + w * 6) * 0.0032 * (smooth(0.12, 0, Math.abs(y - 1.05)) + 0.25);
  } else {
    d += Math.sin(y * 105 + x * 30 * Math.sign(z) + w * 6) * 0.0042 * (smooth(0.1, 0, Math.abs(y - 0.50)) + smooth(0.16, 0, Math.abs(y - 0.19)) * 1.2 + smooth(0.07, 0, Math.abs(y - 0.86)) * 0.6 + 0.15);
  }
  return d * amp;
};
/** Franja sobre una prenda: la misma forma, 2 mm por fuera, recortada a |f(p)| < w. */
export const band = (layer, color, f, w, o = {}) => ({ ...layer, name: `${layer.name}-franja`, mask: 'fixed', color, paint: null, density: 2.2, prims: inflate(layer.prims, o.t ?? 0.0055), cut: (x, y, z) => Math.max(layer.cut ? layer.cut(x, y, z) : -1, Math.abs(f(x, y, z)) - w), pbr: o.pbr ?? [0, 0.4] });
export function pantsCut({ top = 1.02, ankle = 0.1, torn = 0, seed = 0 }) {
  return (x, y, z) => {
    let d = Math.max(y - top, ankle + (torn ? rag(x + (x > 0 ? 0 : 5), z, torn * 0.07, seed) : 0) - y);
    if (torn) d = Math.max(d, (noise3(x * 14 + seed + 3, y * 5.5 + z * 5, z * 14) - (0.85 - torn * 0.09)) * 0.07);
    return d;
  };
}
/** Bota o zapato. */
export const boot = (h = 0.2, g = 0) => both((s, L) => {
  const A = J('ft' + L), f = B['ft' + L], c = B['sh' + L];
  return [
    cone(c, [A[0], h, -0.018], [A[0], 0.1, -0.02], 0.052 + g, 0.047 + g, { k: 0.03 }),
    cone(f, [A[0], 0.058, -0.045], [A[0] + s * 0.012, 0.05, 0.10], 0.043 + g, 0.045 + g, { k: 0.035 }),
    ell(f, [A[0] + s * 0.014, 0.046, 0.118], [0.05 + g, 0.042 + g, 0.055 + g], { k: 0.03 }),
    box(f, [A[0] + s * 0.007, 0.016, 0.035], [0.05 + g, 0.016, 0.135 + g], { r: 0.012, k: 0.012 }),
  ];
});
/** Suciedad general de la ropa de los zombis: bajos manchados y cercos. */
export const grime = (p, c, k = 1, seed = 0) => {
  const n = fbm3(p[0] * 9 + seed, p[1] * 9, p[2] * 9), h = smooth(0.75, 0.05, p[1]);
  return lerpC(c, [c[0] * 0.42 + 0.05, c[1] * 0.38 + 0.04, c[2] * 0.30 + 0.025], k * clamp(smooth(0.48, 0.72, n) * 0.75 + h * 0.4, 0, 0.9));
};
