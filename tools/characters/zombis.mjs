import { B } from './shared.mjs';
import { JOINTS_DOG } from '../../src/render/gfx/RigData.js';
import { cone, ell, box, ring, both, inflate, anatomy, hand, headSkin, eyes, facePaint, shirtCut, pantsCut, band, folds, boot, hex, mul, lerpC, smooth, armT, onArm, noise3, fbm3, grime } from './body.mjs';

// Los zombis: la piel, la camisa y el pantalón van en blanco con máscara y el juego los tiñe por
// individuo. Nada de sangre: verdor, manchas, ropa rota y muy malas pintas.
const W = [1, 1, 1];
const eyeGlow = (r = 0.0135, z = 0.0755) => ({ name: 'ojos', voxel: 0.0045, density: 5, lo: 1, mask: 'eye', color: hex(0xffb050), prims: eyes(r, z), pbr: [0, 0.3], soft: 0.01 });
const skinPaint = (seed) => (p, c) => { const n = fbm3(p[0] * 13 + seed, p[1] * 13, p[2] * 13); return mul(lerpC(c, [0.62, 0.66, 0.52], smooth(0.55, 0.75, n) * 0.7), 0.88 + noise3(p[0] * 60, p[1] * 60, p[2] * 60) * 0.2); };
const zhead = (o, seed) => ({ name: 'cara', voxel: 0.0085, density: 2.8, lo: 2, mask: 'skin', color: W, pbr: [0, 0.62], soft: 0.012, prims: headSkin({ hollow: 1, brow: 1.25, mouth: 0.8, ...o }), paint: facePaint({ rot: 0.9, bags: 0.6, brow: [0.25, 0.22, 0.18], lips: [0.42, 0.34, 0.32], blush: 0, seed, ...(o.paint ?? {}) }) });
const zhands = (pose = 1, size = 1.08) => ({ name: 'manos', voxel: 0.0085, density: 1.7, mask: 'skin', color: W, pbr: [0, 0.62], soft: 0.01, prims: [...hand('L', pose, 0.001, size), ...hand('R', pose, 0.001, size)], paint: (p, c) => { const t = (Math.abs(p[0]) - 0.4575) * 0.5 - (p[1] - 0.948) * 0.866; return mul(c, 1 - 0.4 * smooth(0.09, 0.15, t)); } });
const zskin = (A, seed, which = 'all') => ({ name: 'piel', voxel: 0.0135, mask: 'skin', color: W, pbr: [0, 0.66], prims: A[which], paint: skinPaint(seed) });
const shirt = (A, o = {}) => ({ name: 'camisa', voxel: 0.0125, mask: o.mask ?? 'shirt', color: o.color ?? W, pbr: [0, o.rough ?? 0.86], prims: inflate([...A.torso, ...A.arms], o.t ?? 0.013), cut: shirtCut({ hem: 0.90, sleeve: 0.50, neck: 1.468, torn: 1, ...o }), disp: folds(o.fold ?? 1.3), paint: (p, c, n) => grime(p, o.paint ? o.paint(p, c, n) : c, o.dirt ?? 1, o.seed ?? 0) });
const pants = (A, o = {}) => ({ name: 'pantalon', voxel: 0.0125, mask: o.mask ?? 'pants', color: o.color ?? W, pbr: [0, 0.9], prims: [...inflate(A.torso.slice(0, 4), 0.016), ...inflate(A.legs, o.t ?? 0.016)], cut: pantsCut({ top: 1.0, ankle: 0.09, torn: 1, ...o }), disp: folds(o.fold ?? 1.5), paint: (p, c, n) => grime(p, o.paint ? o.paint(p, c, n) : c, o.dirt ?? 1, (o.seed ?? 0) + 5) });
const collar = (o = {}) => ({ name: 'cuello', voxel: 0.009, mask: 'shirt', color: W, pbr: [0, 0.86], prims: [ring(B.chest, [0, 1.474, -0.004], [0.070, 0.070], 0.010, { h: 0.019, rot: [0.25, 0, 0.08] })], ...o });
const shoes = (c, h = 0.11, g = -0.004, rough = 0.45) => ({ name: 'zapatos', voxel: 0.0115, color: hex(c), pbr: [0, rough], prims: boot(h, g), paint: (p, q) => (p[1] < 0.03 ? mul(q, 0.55) : grime(p, q, 0.5, 9)) });
const hair = (c, prims, cut, amp = 0.009, o = {}) => ({ name: 'pelo', voxel: 0.009, density: 1.5, color: hex(c), pbr: [0, 0.78], prims, cut, disp: (x, y, z) => (noise3(x * 90, y * 40, z * 90) - 0.5) * amp, paint: (p, q) => mul(q, 0.75 + noise3(p[0] * 110, p[1] * 40, p[2] * 110) * 0.55), ...o });
const scalp = (t = 0) => ell(B.head, [0, 1.70, -0.020], [0.093 + t, 0.098 + t, 0.106 + t], { k: 0.02 });
const faceCut = (line = 1.672, front = 0.055) => (x, y, z) => Math.max(line + Math.max(0, z) * 0.7 - y, z - front);
const teeth = (b, n = 5) => { for (let k = 0; k < n; k++) b.box((k - (n - 1) / 2) * 0.0085, 1.6235, 0.0865, 0.0065, 0.0075, 0.006, 0xd9cfae, { ao: 0, bevel: 0, mat: 'ceramica' }); };
const belt = (b, y = 0.985, r = 0.147, c = 0x2a1d14) => { b.cyl(0, y, 0, r, r, 0.03, c, 18, { ao: 0, mat: 'goma' }); b.box(0, y, r - 0.004, 0.04, 0.032, 0.012, 0xc9a64a, { mat: 'metal' }); };

/** Piezas comunes, para los personajes de otros escenarios (colegio.mjs). */
export const KIT = { W, eyeGlow, skinPaint, zhead, zhands, zskin, shirt, pants, collar, shoes, hair, scalp, faceCut, teeth, belt };

// ------------------------------------------------------------------ caminantes (5 vecinos)
export function oficinista() {
  const A = anatomy({ belly: 0.25 });
  return {
    id: 'oficinista',
    layers: [
      zhead({}, 3), eyeGlow(), zhands(), zskin(A, 3), shirt(A, { seed: 4, paint: (p, c) => (Math.abs(p[0]) < 0.007 && p[2] > 0 ? mul(c, 0.72) : c) }), collar(),
      { name: 'corbata', voxel: 0.008, density: 1.6, color: hex(0x9c3029), pbr: [0, 0.6], prims: [ell(B.chest, [0.004, 1.446, 0.085], [0.018, 0.02, 0.014]), cone(B.chest, [0.004, 1.43, 0.100], [0.035, 1.20, 0.138], 0.016, 0.026, { sz: 0.45, k: 0.01 }), cone(B.spine, [0.035, 1.20, 0.138], [0.052, 1.09, 0.152], 0.026, 0.012, { sz: 0.45, k: 0.01 })], paint: (p, c) => (((p[1] * 30 + p[0] * 20) % 1 + 1) % 1 < 0.35 ? hex(0xd9b45a) : c) },
      pants(A, { seed: 8 }), shoes(0x241a14, 0.11, -0.004, 0.35),
      hair(0x3a3128, [scalp(), cone(B.head, [0.03, 1.775, 0.05], [-0.05, 1.77, 0.06], 0.02, 0.012, { k: 0.02 })], faceCut()),
    ],
    hard({ b, on }) { on('head'); teeth(b); on('hips'); belt(b); on('chest'); b.box(-0.075, 1.27, 0.123, 0.052, 0.036, 0.006, 0xf4f4f0, { rz: 0.25, ao: 0 }); b.box(-0.075, 1.292, 0.127, 0.047, 0.01, 0.004, 0x2f5fa8, { rz: 0.25, ao: 0 }); },
  };
}

/** Jubilada: moño, rebeca de punto, falda, medias caídas y bolso. */
export function jubilada() {
  const A = anatomy({ sh: 0.86, mu: 0.85, fem: 1, belly: 0.35, arm: 0.88, leg: 0.86 });
  return {
    id: 'jubilada', head: 1.18,
    layers: [
      zhead({ w: 0.97, jaw: 0.9, nose: 1.15, mouth: 0.5, paint: { brow: [0.55, 0.52, 0.48], browW: 0.003 } }, 11), eyeGlow(), zhands(1, 1.0), zskin(A, 11),
      shirt(A, { seed: 14, hem: 0.86, sleeve: 0.49, t: 0.02, torn: 0.6, fold: 0.8, rough: 0.97, open: 0.05, paint: (p, c) => mul(c, 0.86 + 0.22 * Math.abs(Math.sin(p[1] * 210) * Math.sin((Math.abs(p[0]) + p[2]) * 160))) }),
      { ...shirt(A, { seed: 3, hem: 0.92, sleeve: 0.05, t: 0.008, torn: 0, mask: 'fixed', color: hex(0xe6dcc8) }), name: 'blusa' },
      { name: 'falda', voxel: 0.0125, mask: 'pants', color: W, pbr: [0, 0.92], prims: [ell(B.hips, [0, 0.93, 0], [0.18, 0.12, 0.145]), both((s, L) => cone(B['th' + L], [s * 0.06, 0.86, 0], [s * 0.08, 0.42, 0.01], 0.13, 0.152, { k: 0.14 }))].flat(), cut: (x, y, z) => Math.max(y - 1.0, 0.40 + (noise3(x * 25, 1, z * 25) - 0.5) * 0.06 - y), disp: (x, y, z) => Math.sin(Math.atan2(x, z) * 16) * 0.006 * smooth(0.95, 0.5, y), paint: (p, c) => grime(p, ((Math.floor(p[1] * 16) + Math.floor(Math.atan2(p[0], p[2]) * 3.2)) & 1) ? mul(c, 0.7) : c, 1, 6) },
      { name: 'medias', voxel: 0.0115, color: hex(0xb89a78), pbr: [0, 0.8], prims: inflate(A.legs, 0.005), cut: (x, y) => Math.max(y - (x > 0 ? 0.36 : 0.22), 0.05 - y), disp: (x, y) => Math.sin(y * 150) * 0.003 },
      shoes(0x4a2f3a, 0.10, -0.006),
      hair(0xc9c4bb, [scalp(0.004), ell(B.head, [0, 1.80, -0.055], [0.045, 0.042, 0.045], { k: 0.012 })], faceCut(1.665, 0.06), 0.007),
    ],
    hard({ b, on }) {
      on('head'); teeth(b, 4);
      for (const s of [-1, 1]) { b.cyl(s * 0.034, 1.676, 0.099, 0.02, 0.02, 0.004, 0x3a3f4a, 12, { rx: Math.PI / 2, ao: 0, mat: 'metal' }); b.box(s * 0.075, 1.68, 0.05, 0.004, 0.005, 0.1, 0x3a3f4a, { ry: s * 0.25, ao: 0, bevel: 0 }); }
      b.box(0, 1.678, 0.107, 0.022, 0.005, 0.004, 0x3a3f4a, { ao: 0, bevel: 0 });
      on('chest'); for (let k = 0; k < 13; k++) { const a = -1.15 + k * 0.19; b.sphere(Math.sin(a) * 0.082, 1.436 - Math.cos(a) * 0.035, Math.cos(a) * 0.078 + 0.012, 0.014, 0.014, 0.014, 0xf1ece0, 6, { ao: 0, mat: 'ceramica' }); }
      on('faL'); b.box(0.41, 0.86, 0.0, 0.05, 0.13, 0.17, 0x5a2a2a, { rz: 0.52, mat: 'goma' }); b.box(0.405, 0.99, 0, 0.02, 0.07, 0.1, 0x3d1c1c, { rz: 0.52, mat: 'goma' }); b.box(0.434, 0.94, 0.0, 0.01, 0.02, 0.04, 0xd4b04a, { rz: 0.52, mat: 'cromo', ao: 0 });
    },
  };
}

/** Quinqui en chándal: capucha, rayas laterales y deportivas. */
export function chandal() {
  const A = anatomy({ sh: 1.0 });
  return {
    id: 'chandal',
    layers: [
      zhead({ jaw: 0.95 }, 21), eyeGlow(), zhands(), zskin(A, 21),
      shirt(A, { seed: 24, t: 0.022, torn: 0.5, sleeve: 0.52, hem: 0.90, fold: 2, rough: 0.8, paint: (p, c) => { const t = armT(p[0], p[1]); return onArm(p[0], p[1]) && Math.abs(p[2] + 0.012) < 0.014 && t > 0 ? hex(0xf2f2ee) : Math.abs(p[0]) < 0.006 && p[2] > 0.05 ? hex(0xb9bcc0) : c; } }),
      { name: 'capucha', voxel: 0.010, mask: 'shirt', color: W, pbr: [0, 0.82], prims: [ell(B.head, [0, 1.688, -0.028], [0.114, 0.122, 0.126]), cone(B.head, [0, 1.52, -0.05], [0, 1.62, -0.06], 0.085, 0.09, { k: 0.05 }), ring(B.chest, [0, 1.462, -0.02], [0.095, 0.095], 0.022, { h: 0.03, k: 0.03 }), ell(B.head, [0, 1.655, 0.09], [0.068, 0.088, 0.09], { sub: 1, k: 0.02 })], disp: folds(1), paint: (p, c) => grime(p, c, 0.8, 23) },
      pants(A, { seed: 28, t: 0.022, torn: 0.6, fold: 2.2, paint: (p, c) => (Math.abs(p[2] - 0.005) < 0.014 && Math.abs(p[0]) > 0.1 ? hex(0xf2f2ee) : c) }), shoes(0xd8d8d4, 0.12, 0.004, 0.6),
    ],
    hard({ b, on }) { on('head'); teeth(b); on('chest'); b.cyl(0.03, 1.40, 0.098, 0.004, 0.004, 0.09, 0xf2f2ee, 6, { rx: 0.25, ao: 0, oy: -0.09 }); b.cyl(-0.03, 1.40, 0.098, 0.004, 0.004, 0.11, 0xf2f2ee, 6, { rx: 0.25, ao: 0, oy: -0.11 }); b.sphere(0, 1.40, 0.108, 0.03, 0.03, 0.012, 0xe5bd3c, 8, { mat: 'cromo', ao: 0 }); on('ftL'); b.box(0.13, 0.075, 0.115, 0.05, 0.012, 0.05, 0x8c3b3b, { rx: 0.3, ao: 0 }); on('ftR'); b.box(-0.13, 0.075, 0.115, 0.05, 0.012, 0.05, 0x8c3b3b, { rx: 0.3, ao: 0 }); },
  };
}

/** Obrero: chaleco reflectante, casco y peto. */
export function obrero() {
  const A = anatomy({ sh: 1.06, mu: 1.1, belly: 0.45, arm: 1.08 }), VI = hex(0xd7e02e), RE = hex(0xe8ecec);
  const vest = { name: 'chaleco', voxel: 0.0115, color: VI, pbr: [0, 0.7], prims: inflate(A.torso, 0.026), cut: shirtCut({ hem: 0.95, sleeve: -9, neck: 1.46, torn: 0.5, seed: 36, open: 0.035 }), disp: folds(0.8), paint: (p, c) => grime(p, c, 0.6, 33) };
  return {
    id: 'obrero',
    layers: [
      zhead({ jaw: 1.12, w: 1.03, nose: 1.2, paint: { beard: 0.8, beardC: [0.38, 0.36, 0.30] } }, 31), eyeGlow(), zhands(1, 1.15), zskin(A, 31), shirt(A, { seed: 34, sleeve: 0.30, torn: 0.8 }),
      vest, band(vest, RE, (x, y) => y - 1.12, 0.022, { pbr: [0, 0.25] }), band(vest, RE, (x, y) => y - 1.24, 0.022, { pbr: [0, 0.25] }), band(vest, RE, (x, y) => (y > 1.24 ? Math.abs(x) - 0.105 : 1), 0.018, { pbr: [0, 0.25] }),
      pants(A, { seed: 38, t: 0.02, fold: 2 }), shoes(0x6b4a2a, 0.17, 0.004, 0.8),
      { name: 'casco', voxel: 0.0085, density: 1.5, color: hex(0xf0b323), pbr: [0, 0.32], prims: [ell(B.head, [0, 1.722, -0.012], [0.113, 0.098, 0.128]), ell(B.head, [0, 1.715, 0.03], [0.118, 0.012, 0.145], { k: 0.012 }), cone(B.head, [0, 1.80, -0.12], [0, 1.80, 0.08], 0.018, 0.018, { k: 0.02 })], cut: (x, y) => 1.706 - y, paint: (p, c) => mul(c, 0.8 + noise3(p[0] * 50, p[1] * 50, p[2] * 50) * 0.3) },
    ],
    hard({ b, on }) { on('head'); teeth(b); on('hips'); b.cyl(0, 0.975, 0.005, 0.165, 0.165, 0.045, 0x6b4a2a, 18, { ao: 0, mat: 'goma' }); b.box(0.15, 0.90, 0.05, 0.03, 0.1, 0.08, 0x5a3d22, { mat: 'goma' }); b.cyl(0.158, 0.93, 0.05, 0.01, 0.012, 0.15, 0xb8452e, 8, { rx: 0.2 }); b.box(-0.155, 0.90, 0.04, 0.03, 0.09, 0.07, 0x5a3d22, { mat: 'goma' }); on('chest'); b.box(0.085, 1.30, 0.148, 0.05, 0.03, 0.008, 0xf4f4f0, { ao: 0 }); },
  };
}

/** Turista guiri: camisa hawaiana, gorro de paja, cámara, bermudas y calcetines con sandalias. */
export function turista() {
  const A = anatomy({ sh: 1.0, belly: 0.7, leg: 0.95 });
  return {
    id: 'turista',
    layers: [
      zhead({ nose: 1.25, jaw: 1.05 }, 41), eyeGlow(), zhands(), zskin(A, 41),
      shirt(A, { seed: 44, sleeve: 0.22, hem: 0.88, torn: 0.6, t: 0.02, fold: 1.6, open: 0.03, paint: (p, c) => { const n = noise3(p[0] * 26, p[1] * 26, p[2] * 26), m = noise3(p[0] * 26 + 9, p[1] * 26 + 9, p[2] * 26); return n > 0.66 ? hex(0xf4e04a) : m > 0.68 ? hex(0x3fa06a) : n < 0.27 ? hex(0xf4f0e6) : c; } }),
      pants(A, { seed: 48, ankle: 0.47, t: 0.022, fold: 1.2 }),
      { name: 'calcetines', voxel: 0.0105, color: hex(0xeeeae0), pbr: [0, 0.95], prims: [...inflate(A.legs, 0.007), ...boot(0.1, -0.008)], cut: (x, y) => y - 0.25, disp: (x, y) => (y > 0.12 ? Math.sin(y * 260) * 0.0014 : 0), paint: (p, c) => (Math.abs(p[1] - 0.225) < 0.007 || Math.abs(p[1] - 0.205) < 0.007 ? hex(0x2f5fa8) : grime(p, c, 0.9, 49)) },
      hair(0xb8893f, [scalp()], faceCut(1.655, 0.03)),
      { name: 'sombrero', voxel: 0.0085, density: 1.4, color: hex(0xd8b878), pbr: [0, 0.95], prims: [ell(B.head, [0, 1.745, -0.012], [0.102, 0.085, 0.115]), ell(B.head, [0, 1.742, -0.005], [0.185, 0.012, 0.195], { rot: [0.08, 0, 0.05], k: 0.02 })], cut: (x, y) => 1.725 - y, disp: (x, y, z) => Math.sin(Math.hypot(x, z) * 320) * 0.0012, paint: (p, c) => (p[1] > 1.752 && p[1] < 1.775 && Math.hypot(p[0], p[2]) < 0.13 ? hex(0x7a2f2a) : mul(c, 0.85 + 0.25 * Math.abs(Math.sin(Math.hypot(p[0], p[2]) * 300)))) },
    ],
    hard({ b, on }) {
      on('head'); teeth(b); on('chest');
      b.box(0.0, 1.13, 0.215, 0.11, 0.075, 0.05, 0x1a1c20, { mat: 'plastico' }); b.cyl(0.005, 1.165, 0.24, 0.028, 0.03, 0.045, 0x2b2e34, 14, { rx: Math.PI / 2, mat: 'plastico' }); b.cyl(0.005, 1.165, 0.286, 0.022, 0.022, 0.004, 0x5a7fb0, 14, { rx: Math.PI / 2, mat: 'ceramica', ao: 0 }); b.box(0.0, 1.205, 0.215, 0.04, 0.02, 0.03, 0x2b2e34, {});
      for (const s of [-1, 1]) b.box(s * 0.055, 1.19, 0.165, 0.012, 0.275, 0.006, 0x3b2a1c, { rx: -0.42, rz: -s * 0.12, ao: 0, bevel: 0, mat: 'goma' });
      for (const [s, f] of [[1, 'ftL'], [-1, 'ftR']]) { on(f); b.box(s * 0.125, 0, 0.035, 0.105, 0.022, 0.285, 0x5a3b22, { mat: 'goma' }); b.box(s * 0.13, 0.07, 0.10, 0.098, 0.02, 0.034, 0x5a3b22, { rx: 0.35, mat: 'goma' }); b.box(s * 0.12, 0.09, 0.02, 0.096, 0.02, 0.03, 0x5a3b22, { rx: 0.5, mat: 'goma' }); }
    },
  };
}

// ------------------------------------------------------------------ corredores (2)
export function corredor() {
  const A = anatomy({ sh: 0.96, mu: 0.98, arm: 0.94, leg: 0.95, waist: 0.9 });
  return {
    id: 'corredor',
    layers: [
      zhead({ mouth: 1, w: 0.96 }, 51), eyeGlow(), zhands(1, 1.05), zskin(A, 51),
      shirt(A, { seed: 54, sleeve: -0.01, hem: 0.95, neck: 1.43, t: 0.010, torn: 0.6, rough: 0.6, paint: (p, c) => (Math.abs(p[0]) > 0.125 ? hex(0xf2f2ee) : c) }),
      pants(A, { seed: 58, ankle: 0.62, t: 0.017, torn: 0.4, paint: (p, c) => (Math.abs(p[0]) > 0.145 ? hex(0xf2f2ee) : c) }),
      { name: 'calcetines', voxel: 0.0105, color: hex(0xeeeae0), pbr: [0, 0.95], prims: inflate(A.legs, 0.006), cut: (x, y) => Math.max(y - (x > 0 ? 0.30 : 0.19), 0.05 - y), paint: (p, c) => (Math.abs(p[1] - 0.27) < 0.012 ? hex(0xc23b3b) : grime(p, c, 1, 53)) },
      shoes(0x3fd06a, 0.10, 0.0, 0.5), hair(0x5a3a22, [scalp(), cone(B.head, [0, 1.72, -0.10], [0, 1.60, -0.19], 0.028, 0.012, { k: 0.03 })], faceCut(1.68, 0.05)),
      { name: 'cinta', voxel: 0.008, color: hex(0xe03a3a), pbr: [0, 0.9], prims: [ring(B.head, [0, 1.722, -0.014], [0.0935, 0.110], 0.006, { h: 0.015 })] },
    ],
    hard({ b, on }) { on('head'); teeth(b, 6); on('chest'); b.box(0, 1.12, 0.128, 0.15, 0.115, 0.004, 0xf6f4ee, { rx: -0.05, ao: 0, mat: 'papel' }); b.box(-0.03, 1.145, 0.132, 0.016, 0.065, 0.003, 0x1a1a1a, { ao: 0, bevel: 0 }); for (const y of [1.145, 1.174, 1.203]) b.box(0.03, y, 0.132, 0.042, 0.011, 0.003, 0x1a1a1a, { ao: 0, bevel: 0 }); b.box(0.046, 1.145, 0.132, 0.012, 0.066, 0.003, 0x1a1a1a, { ao: 0, bevel: 0 }); on('faL'); b.cyl(0.432, 0.98, 0, 0.034, 0.034, 0.022, 0x14161a, 12, { rz: 0.52, mat: 'goma' }); },
  };
}
export function ciclista() {
  const A = anatomy({ sh: 0.96, leg: 1.02, waist: 0.9, arm: 0.94 }), mai = shirt(A, { seed: 64, sleeve: 0.17, hem: 0.95, t: 0.008, torn: 0.5, rough: 0.5, fold: 0.5 });
  return {
    id: 'ciclista',
    layers: [
      zhead({ mouth: 1, w: 0.96 }, 61), eyeGlow(), zhands(1, 1.05), zskin(A, 61),
      mai, band(mai, hex(0xf2f2ee), (x, y) => (onArm(x, y) ? 1 : y - 1.27), 0.03), band(mai, hex(0xe0a020), (x, y) => (onArm(x, y) ? 1 : y - 1.19), 0.025),
      pants(A, { seed: 68, ankle: 0.60, t: 0.009, torn: 0.2, fold: 0.4, mask: 'fixed', color: hex(0x16181c) }), shoes(0xf0f0ec, 0.1, -0.004, 0.3),
      { name: 'casco', voxel: 0.0085, density: 1.7, color: hex(0xd8343a), pbr: [0, 0.3], prims: [ell(B.head, [0, 1.722, -0.022], [0.108, 0.098, 0.142]), ...[-0.045, 0, 0.045].map((x) => box(B.head, [x, 1.82, -0.02], [0.009, 0.045, 0.12], { sub: 1, k: 0.012 }))], cut: (x, y, z) => 1.708 - z * 0.15 - y, paint: (p, c) => (Math.abs(Math.abs(p[0]) - 0.045) < 0.012 ? hex(0x1b1d22) : p[0] > 0.05 ? hex(0xf2f2ee) : c) },
    ],
    hard({ b, on }) { on('head'); teeth(b, 6); for (const s of [-1, 1]) b.box(s * 0.076, 1.60, 0.02, 0.005, 0.11, 0.012, 0x1b1d22, { rz: s * 0.1, ao: 0, bevel: 0 }); b.box(0, 1.678, 0.096, 0.13, 0.028, 0.012, 0x203a5a, { mat: 'ceramica', ao: 0 }); on('chest'); b.box(0, 1.06, -0.145, 0.21, 0.09, 0.03, 0xe0a020, { mat: 'tela' }); b.cyl(0.05, 1.10, -0.16, 0.022, 0.024, 0.13, 0xe8f0f4, 12, { mat: 'plastico' }); },
  };
}

// ------------------------------------------------------------------ tanque: portero de discoteca
export function tanque() {
  const A = anatomy({ sh: 1.42, mu: 1.75, arm: 1.62, leg: 1.38, belly: 0.55, waist: 1.35 }), BK = hex(0x22252b);
  const traps = both((s) => [ell(B.chest, [s * 0.11, 1.44, -0.035], [0.11, 0.075, 0.075], { k: 0.07 }), ell(B.chest, [s * 0.16, 1.24, -0.03], [0.09, 0.16, 0.10], { k: 0.08 })]);
  A.torso.push(...traps, ell(B.chest, [0, 1.28, -0.03], [0.24, 0.19, 0.17], { k: 0.09 }));
  return {
    id: 'tanque', head: 1.06, hand: 1.5, foot: 1.25, density: 1000,
    layers: [
      zhead({ jaw: 1.3, w: 1.08, brow: 1.7, nose: 1.3, mouth: 0.4, paint: { beard: 0.5, beardC: [0.35, 0.33, 0.28] } }, 71), eyeGlow(0.012), zhands(0, 1.05), zskin(A, 71),
      shirt(A, { seed: 74, sleeve: 0.13, hem: 0.90, t: 0.011, torn: 1.2, fold: 0.9, neck: 1.47 }), pants(A, { seed: 78, t: 0.014 }), shoes(0x17181b, 0.16, 0.018, 0.4),
    ],
    hard({ b, on }) {
      on('head'); teeth(b, 6); b.cyl(0.098, 1.655, 0.0, 0.011, 0.011, 0.012, 0x1a1c20, 8, { rz: 1.57, ao: 0 }); for (let k = 0; k < 6; k++) b.cyl(0.098 - k * 0.002, 1.635 - k * 0.022, -0.01 - k * 0.011, 0.0035, 0.0035, 0.024, 0xd8dce0, 6, { rx: 0.5, ao: 0 });
      on('chest'); for (let k = 0; k < 15; k++) { const a = -1.3 + k * 0.186; b.sphere(Math.sin(a) * 0.115, 1.41 - Math.cos(a) * 0.075, Math.cos(a) * 0.085 + 0.095, 0.024, 0.02, 0.02, 0xe5bd3c, 7, { ao: 0, mat: 'cromo' }); } b.box(0, 1.29, 0.195, 0.06, 0.055, 0.014, 0xe5bd3c, { mat: 'cromo', rx: -0.1 });
      on('hips'); b.cyl(0, 0.985, 0.01, 0.198, 0.198, 0.045, 0x17181b, 20, { ao: 0, mat: 'goma' }); b.box(0, 0.98, 0.20, 0.075, 0.05, 0.014, 0xb8bec6, { mat: 'metal' });
      for (const [s, f] of [[1, 'faL'], [-1, 'faR']]) { on(f); b.cyl(s * 0.425, 1.0, 0, 0.062, 0.066, 0.055, 0x17181b, 14, { rz: s * 0.52, mat: 'goma', ao: 0 }); }
      void BK;
    },
  };
}

// ------------------------------------------------------------------ explosivo: hinchado a punto
export function explosivo() {
  const A = anatomy({ sh: 1.1, belly: 2.4, arm: 1.2, leg: 1.15, waist: 1.5, fem: 0.6 });
  const pust = [[0.12, 1.12, 0.27, 0.052], [-0.10, 1.02, 0.28, 0.06], [-0.17, 1.18, 0.20, 0.045], [0.02, 1.22, 0.235, 0.038], [0.22, 1.02, 0.16, 0.05], [-0.25, 1.06, 0.08, 0.046], [0.10, 1.30, 0.13, 0.034], [0.16, 1.22, -0.12, 0.05], [-0.12, 1.12, -0.17, 0.055], [0.03, 1.33, -0.14, 0.04], [0.2, 0.96, -0.1, 0.05], [-0.06, 1.42, 0.05, 0.03]];
  return {
    id: 'explosivo', head: 1.12, foot: 1.15, glowBone: 'spine',
    layers: [
      zhead({ w: 1.12, jaw: 1.35, hollow: 0, mouth: 0.6, nose: 1.1 }, 81), eyeGlow(0.012), zhands(0, 1.12), zskin(A, 81),
      { name: 'pustulas', voxel: 0.0095, density: 1.4, color: hex(0xc9d24e), pbr: [0, 0.22], prims: pust.map(([x, y, z, r]) => ell(y > 1.17 ? B.chest : B.spine, [x, y, z], [r, r, r * 0.8], { k: 0.01 })), paint: (p, c) => { let m = 0; for (const [x, y, z, r] of pust) { const d = Math.hypot(p[0] - x, p[1] - y, p[2] - z) / r, out = (p[0] * x + p[2] * z) / (Math.hypot(x, z) * Math.hypot(p[0], p[2]) + 1e-5); if (d < 1.15) m = Math.max(m, smooth(0.985, 0.999, out)); } return lerpC(c, hex(0xf0902a), m); } },
      shirt(A, { seed: 84, sleeve: 0.18, hem: 1.17, t: 0.010, torn: 1.5, open: 0.05 }), pants(A, { seed: 88, top: 0.93 }), shoes(0x3a2f24, 0.1, 0.006, 0.7),
      hair(0x2e2a22, [scalp()], (x, y, z) => Math.max(1.70 - y, z - 0.02, 0.06 - Math.hypot(x, y - 1.79, z + 0.02)), 0.012),
    ],
    hard({ b, on }) { on('head'); teeth(b, 4); on('spine'); for (const [x, y, z, r] of pust.slice(0, 6)) b.sphere(x * 1.07, y - r * 0.3, z * 1.07 + r * 0.18, r * 0.75, r * 0.6, r * 0.75, 0xffa632, 8, { layer: 'glow', ao: 0 }); },
  };
}

// ------------------------------------------------------------------ escupidor
export function escupidor() {
  const A = anatomy({ sh: 0.92, mu: 0.8, arm: 0.86, leg: 0.88, waist: 0.82 });
  const sac = [ell(B.jaw, [0, 1.535, 0.062], [0.066, 0.058, 0.062], { k: 0.03 }), ell(B.chest, [0, 1.455, 0.078], [0.075, 0.055, 0.052], { k: 0.04 })];
  return {
    id: 'escupidor', glowBone: 'jaw',
    layers: [
      zhead({ mouth: 2.6, jaw: 1.12, w: 0.95, nose: 0.6 }, 91), eyeGlow(0.013), zhands(1, 1.15), zskin(A, 91),
      { name: 'buche', voxel: 0.0085, density: 1.7, color: hex(0x9fd046), pbr: [0, 0.18], prims: sac, disp: (x, y, z) => (noise3(x * 55, y * 55, z * 55) - 0.4) * 0.006, paint: (p, c) => lerpC(mul(c, 0.8), hex(0xd8ff6a), smooth(0.5, 0.7, noise3(p[0] * 45, p[1] * 45, p[2] * 45))) },
      shirt(A, { seed: 94, sleeve: 0.50, hem: 0.88, torn: 1.3, open: 0.045 }), pants(A, { seed: 98 }), shoes(0x2b2119, 0.1, -0.006, 0.6),
      hair(0x4a4636, [scalp(-0.002), ...both((s) => cone(B.head, [s * 0.07, 1.68, -0.05], [s * 0.085, 1.54, -0.05], 0.028, 0.01, { k: 0.02 }))], faceCut(1.70, 0.03), 0.014),
    ],
    hard({ b, on }) { on('jaw'); for (const [x, y, z, r] of [[0.025, 1.515, 0.10, 0.03], [-0.03, 1.535, 0.098, 0.026], [0.0, 1.50, 0.088, 0.022]]) b.sphere(x, y, z, r, r, r, 0xb8ff3c, 7, { layer: 'glow', ao: 0 }); b.cyl(0.012, 1.60, 0.10, 0.003, 0.006, 0.05, 0xb8ff3c, 6, { layer: 'glow', oy: -0.05, ao: 0 }); },
  };
}

// ------------------------------------------------------------------ antidisturbios
const riot = (id, o) => () => {
  const A = anatomy({ sh: 1.14, mu: 1.2, arm: 1.14, leg: 1.1, waist: 1.12 }), NA = hex(o.col), K = hex(0x14171c);
  const plate = (bone, c, r, ex = {}) => ell(bone, c, r, { k: 0.015, ...ex });
  return {
    id, head: 1.08, hand: 1.15, foot: 1.15, density: 1300,
    layers: [
      zhead({ jaw: 1.1 }, 101), eyeGlow(0.013), { ...zhands(2, 1.1), mask: 'fixed', color: K },
      shirt(A, { seed: 104, t: 0.016, torn: 0.25, mask: 'fixed', color: NA, sleeve: 0.53, fold: 1.6 }), pants(A, { seed: 108, t: 0.018, torn: 0.25, mask: 'fixed', color: mul(NA, 0.8), fold: 1.8 }), shoes(0x101215, 0.24, 0.01, 0.35),
      { name: 'peto', voxel: 0.0105, density: 1.2, color: K, pbr: [0, 0.38], k: 0.02, prims: [box(B.chest, [0, 1.27, 0.03], [0.175, 0.15, 0.125], { r: 0.07 }), box(B.chest, [0, 1.27, -0.05], [0.17, 0.15, 0.10], { r: 0.06 }), box(B.spine, [0, 1.07, 0.0], [0.15, 0.07, 0.135], { r: 0.05, k: 0.01 }), ...both((s) => [plate(B.chest, [s * 0.075, 1.31, 0.115], [0.075, 0.075, 0.05])])], disp: (x, y) => (Math.abs(((y * 26) % 1 + 1) % 1 - 0.5) > 0.44 ? -0.004 : 0), paint: (p, c) => mul(c, 0.8 + noise3(p[0] * 40, p[1] * 40, p[2] * 40) * 0.45) },
      { name: 'placas', voxel: 0.0105, density: 1.2, color: hex(0x1c2027), pbr: [0, 0.34], k: 0.012, prims: both((s, L) => [plate(B['ua' + L], [s * 0.215, 1.405, -0.01], [0.082, 0.085, 0.088], { rot: [0, 0, s * 0.4] }), plate(B['ua' + L], [s * 0.262, 1.30, -0.012], [0.058, 0.055, 0.064], { rot: [0, 0, s * 0.5] }), plate(B['fa' + L], [s * 0.345, 1.135, -0.03], [0.054, 0.05, 0.05]), cone(B['fa' + L], [s * 0.37, 1.10, -0.01], [s * 0.435, 0.985, -0.005], 0.05, 0.042), plate(B['sh' + L], [s * 0.112, 0.50, 0.055], [0.062, 0.07, 0.05]), cone(B['sh' + L], [s * 0.112, 0.43, 0.045], [s * 0.116, 0.24, 0.035], 0.055, 0.045), plate(B['th' + L], [s * 0.125, 0.72, 0.055], [0.075, 0.115, 0.06])]) },
      { name: 'casco', voxel: 0.0085, density: 1.7, color: hex(o.helm), pbr: [0, 0.22], prims: [ell(B.head, [0, 1.70, -0.015], [0.128, 0.128, 0.142]), box(B.head, [0, 1.62, -0.05], [0.112, 0.07, 0.09], { r: 0.05, k: 0.03 }), box(B.head, [0, 1.665, 0.13], [0.093, 0.082, 0.09], { r: 0.03, sub: 1, k: 0.012 })], cut: (x, y) => 1.555 - y, paint: (p, c) => (Math.abs(p[1] - 1.735) < 0.012 && p[2] < 0.1 ? hex(0xd8dce0) : mul(c, 0.85 + noise3(p[0] * 45, p[1] * 45, p[2] * 45) * 0.3)) },
    ],
    hard({ b, on, hi }) {
      on('head'); teeth(b);
      // Visera levantada a medias, con reflejo.
      b.push(0, 1.735, 0.03); for (let k = 0; k < 7; k++) { const a = (k - 3) * 0.24; b.box(Math.sin(a) * 0.128, 0.008, Math.cos(a) * 0.122, 0.033, 0.074, 0.005, 0x9fc4e0, { ry: a, rx: -0.42, ao: 0, bevel: 0, mat: 'cromo' }); } b.pop();
      for (const s of [-1, 1]) b.cyl(s * 0.126, 1.72, 0.03, 0.02, 0.02, 0.012, 0x0d0f12, 10, { rz: 1.57, ao: 0 });
      on('chest'); b.box(0, 1.33, 0.166, 0.15, 0.04, 0.006, 0xe8edf2, { ao: 0, mat: 'plastico' }); b.box(0, 1.335, 0.170, 0.12, 0.012, 0.004, 0x14171c, { ao: 0, bevel: 0 }); b.box(0, 1.27, -0.153, 0.24, 0.05, 0.006, 0xe8edf2, { ao: 0 }); b.box(-0.1, 1.42, 0.10, 0.035, 0.07, 0.03, 0x0d0f12, { mat: 'plastico' });
      on('hips'); b.cyl(0, 0.985, 0, 0.176, 0.176, 0.05, 0x0f1114, 20, { ao: 0, mat: 'goma' }); for (const x of [-0.12, -0.06, 0.06, 0.12]) b.box(x, 0.95, 0.16 - Math.abs(x) * 0.35, 0.045, 0.08, 0.035, 0x181b20, { ry: x * 2.5, mat: 'goma' });
      // Porra en la derecha.
      on('haR'); b.cyl(-0.478, 0.872, -0.05, 0.016, 0.017, 0.66, 0x101216, 10, { rx: Math.PI / 2, oy: -0.12, mat: 'goma' }); b.cyl(-0.478, 0.872, -0.05, 0.022, 0.022, 0.03, 0x2b2f35, 10, { rx: Math.PI / 2, mat: 'goma' });
      // Escudo en el antebrazo izquierdo (en reposo cuelga; la pose lo pone al frente).
      if (hi || o.shieldLo !== false) {
        on('faL'); b.push(0.445, 1.06, 0.0, 0); b.mat.multiply(rotZ(0.5236)); b.mat.multiply(rotY(Math.PI / 2));
        const N = 6, sw = 0.60, sh = 1.12;
        for (let k = 0; k < N; k++) { const u = (k + 0.5) / N - 0.5, z = 0.055 - u * u * 0.34; b.box(u * sw, -sh * 0.55, z, sw / N + 0.004, sh, 0.012, k === 0 || k === N - 1 ? 0x2a3440 : 0x5f7c94, { ry: u * 1.05, ao: 0.08, bevel: 0, mat: 'ceramica' }); }
        b.box(0, -sh * 0.55, 0.05, sw * 0.98, 0.03, 0.03, 0x14171c, {}); b.box(0, sh * 0.44, 0.05, sw * 0.98, 0.03, 0.03, 0x14171c, {});
        b.box(0, 0.12, 0.062, 0.40, 0.085, 0.006, 0xf0f3f6, { ao: 0, bevel: 0 }); b.box(0, 0.14, 0.066, 0.33, 0.018, 0.004, 0x1f3260, { ao: 0, bevel: 0 }); b.box(0, 0.165, 0.066, 0.26, 0.014, 0.004, 0x1f3260, { ao: 0, bevel: 0 });
        b.box(0, -0.30, 0.066, 0.10, 0.10, 0.006, 0xe8c23a, { rz: 0.785, ao: 0, bevel: 0, mat: 'metal' });
        for (const s of [-1, 1]) b.box(s * 0.09, -0.08, 0.02, 0.02, 0.16, 0.05, 0x14171c, { mat: 'metal' });
        b.pop();
      }
    },
  };
};
import * as THREE from 'three';
const rotZ = (a) => new THREE.Matrix4().makeRotationZ(a), rotY = (a) => new THREE.Matrix4().makeRotationY(a);
export const antidisturbios = riot('antidisturbios', { col: 0x1d2738, helm: 0x182236 });
export const agente_antidisturbios = riot('agente_antidisturbios', { col: 0x2a3444, helm: 0x2f3d52 });

/** Comisario Ferrándiz (jefe de la noche 15): gabardina, gorra de plato, medallas y bigotazo. */
export function comisario() {
  const A = anatomy({ sh: 1.2, mu: 1.25, belly: 1.0, arm: 1.2, leg: 1.12, waist: 1.25 }), CO = hex(0x1c2a4c), GO = 0xe5bd3c;
  const gab = { ...shirt(A, { seed: 114, t: 0.022, torn: 0.35, mask: 'fixed', color: CO, sleeve: 0.52, hem: 0.62, fold: 1 }), prims: inflate([...A.torso, ...A.arms, ...both((s, L) => [cone(B['th' + L], [s * 0.09, 0.92, 0], [s * 0.12, 0.62, 0.0], 0.115, 0.125, { k: 0.12 })])], 0.022) };
  return {
    id: 'comisario', head: 1.14, hand: 1.25, foot: 1.12, density: 1400,
    layers: [
      zhead({ jaw: 1.25, w: 1.05, nose: 1.35, brow: 1.7, mouth: 0.5 }, 111), eyeGlow(0.013), zhands(1, 1.18),
      gab, ...[0.40, 0.43, 0.46].map((q) => band(gab, hex(GO), (x, y) => (onArm(x, y) ? armT(x, y) - q : 1), 0.007, { pbr: [0.85, 0.3], t: 0.006 })),
       { name: 'camisa_b', voxel: 0.010, color: hex(0xe9e6dc), pbr: [0, 0.85], prims: [ell(B.chest, [0, 1.40, 0.075], [0.05, 0.08, 0.05])] },
      pants(A, { seed: 118, t: 0.014, torn: 0.6, mask: 'fixed', color: hex(0x141d36), paint: (p, c) => (Math.abs(p[0]) > 0.17 && Math.abs(p[2]) < 0.03 ? hex(0xa5262a) : c) }), shoes(0x0f0f11, 0.12, 0.006, 0.18),
      hair(0x8d877c, [cone(B.head, [-0.012, 1.634, 0.105], [-0.062, 1.618, 0.078], 0.014, 0.007, { k: 0.01 }), cone(B.head, [0.012, 1.634, 0.105], [0.062, 1.618, 0.078], 0.014, 0.007, { k: 0.01 }), cone(B.head, [0, 1.60, -0.05], [0, 1.66, -0.06], 0.05, 0.072, { k: 0.03 })], null, 0.006, { density: 3 }),
      { name: 'gorra', voxel: 0.0075, density: 2, color: hex(0x16213f), pbr: [0, 0.75], k: 0.014, prims: [ell(B.head, [0, 1.785, -0.012], [0.142, 0.036, 0.152], { rot: [-0.12, 0, 0] }), ell(B.head, [0, 1.735, -0.012], [0.104, 0.05, 0.12]), ell(B.head, [0, 1.722, 0.105], [0.083, 0.010, 0.072], { rot: [0.4, 0, 0] })], cut: (x, y, z) => (z > 0.09 ? 1.68 : 1.712) - y, paint: (p, c) => (p[2] > 0.108 && p[1] < 1.738 ? hex(0x0b0c0f) : p[1] < 1.742 ? hex(0x0e1428) : c) },
    ],
    hard({ b, on }) {
      on('head'); teeth(b, 6); b.box(0, 1.752, 0.125, 0.045, 0.045, 0.008, GO, { rx: -0.25, mat: 'cromo' }); b.box(0, 1.722, 0.121, 0.15, 0.008, 0.006, GO, { ao: 0, mat: 'cromo' });
      on('chest'); const cols = [0xa5262a, 0x2f5fa8, 0x3f8f4a, GO, 0xf0f0ec];
      for (let k = 0; k < 6; k++) { const x = 0.055 + (k % 3) * 0.032, y = 1.345 - Math.floor(k / 3) * 0.055; b.box(x, y, 0.148 - (x - 0.05) * 0.25, 0.024, 0.02, 0.006, cols[k % 5], { ao: 0, ry: 0.25 }); b.cyl(x, y - 0.012, 0.15 - (x - 0.05) * 0.25, 0.011, 0.011, 0.005, GO, 8, { rx: 1.57, ao: 0, mat: 'cromo' }); }
      for (const s of [-1, 1]) { b.box(s * 0.155, 1.485, -0.015, 0.11, 0.02, 0.085, GO, { rz: -s * 0.35, mat: 'metal' }); for (let k = 0; k < 6; k++) b.box(s * 0.212, 1.435, -0.05 + k * 0.015, 0.008, 0.04, 0.01, GO, { rz: -s * 0.2, ao: 0, bevel: 0, mat: 'metal' }); }
      for (let k = 0; k < 4; k++) for (const s of [-1, 1]) b.sphere(s * 0.055, 1.24 - k * 0.075, 0.178 + k * 0.014, 0.022, 0.022, 0.012, GO, 8, { ao: 0, mat: 'cromo' });
      on('hips'); b.cyl(0, 0.99, 0.02, 0.208, 0.208, 0.05, 0x101114, 22, { ao: 0, mat: 'goma' }); b.box(0, 0.985, 0.228, 0.07, 0.056, 0.014, GO, { mat: 'cromo' });
      on('haR'); b.cyl(-0.478, 0.872, -0.05, 0.012, 0.017, 0.72, 0x3a2416, 10, { rx: Math.PI / 2, oy: -0.06, mat: 'madera' }); b.sphere(-0.478, 0.85, -0.13, 0.05, 0.05, 0.05, GO, 10, { mat: 'cromo' });
    },
  };
}

// ------------------------------------------------------------------ zombis nuevos
/** La vecina del quinto (gritona): bata, rulos y zapatillas. */
export function gritona() {
  const A = anatomy({ sh: 0.9, mu: 0.9, fem: 1.2, belly: 0.6, arm: 0.95, leg: 0.95 });
  const curl = []; for (const [n, y, r, z0] of [[5, 1.80, 0.055, -0.015], [8, 1.765, 0.092, -0.02], [8, 1.715, 0.108, -0.028]]) for (let k = 0; k < n; k++) { const a = (k / n) * 6.283 + y * 20; if (Math.cos(a) > 0.62 && y < 1.74) continue; curl.push([Math.sin(a) * r, y, z0 + Math.cos(a) * r, a]); }
  return {
    id: 'gritona', head: 1.2,
    layers: [
      zhead({ mouth: 3.1, w: 0.98, jaw: 0.98, nose: 1.0, paint: { lips: [0.75, 0.16, 0.2], browW: 0.0035 } }, 121), eyeGlow(0.0145), zhands(1, 1.05), zskin(A, 121),
      { ...shirt(A, { seed: 124, t: 0.024, torn: 0.4, sleeve: 0.44, hem: 0.44, fold: 1.4, open: 0.02, rough: 0.95, paint: (p, c) => { const n = noise3(p[0] * 30, p[1] * 30, p[2] * 30); return n > 0.7 ? hex(0xf2e8ee) : n < 0.24 ? hex(0xe0a020) : c; } }), prims: inflate([...A.torso, ...A.arms, ...both((s, L) => [cone(B['th' + L], [s * 0.06, 0.9, 0], [s * 0.085, 0.45, 0.01], 0.125, 0.15, { k: 0.14 })])], 0.02) },
      { name: 'cinturon', voxel: 0.010, color: hex(0xd8a0b8), pbr: [0, 0.95], prims: [ring(B.spine, [0, 1.07, 0.022], [0.178, 0.178], 0.012, { h: 0.024 }), ell(B.spine, [0.03, 1.07, 0.205], [0.03, 0.024, 0.02]), cone(B.spine, [0.035, 1.06, 0.205], [0.06, 0.90, 0.215], 0.012, 0.016, { k: 0.01 }), cone(B.spine, [0.025, 1.06, 0.205], [0.0, 0.93, 0.215], 0.012, 0.016, { k: 0.01 })] },
      { name: 'zapatillas', voxel: 0.0115, color: hex(0xe58ab0), pbr: [0, 0.98], prims: [...both((s, L) => [ell(B['ft' + L], [s * 0.128, 0.05, 0.09], [0.062, 0.05, 0.075]), box(B['ft' + L], [s * 0.124, 0.014, 0.03], [0.052, 0.014, 0.135], { r: 0.012, k: 0.02 }), ell(B['ft' + L], [s * 0.128, 0.095, 0.10], [0.03, 0.03, 0.03], { k: 0.01 })])], disp: (x, y, z) => (y > 0.03 ? (noise3(x * 120, y * 120, z * 120) - 0.5) * 0.012 : 0), paint: (p, c) => (p[1] > 0.085 ? hex(0xf6f2f4) : grime(p, c, 0.6, 3)) },
      hair(0x9a4a2a, [scalp(0.002)], faceCut(1.668, 0.05), 0.006),
    ],
    hard({ b, on }) { on('head'); for (const [x, y, z, a] of curl) b.cyl(x, y, z, 0.019, 0.019, 0.05, [0xf08ab4, 0x7ad0c8, 0xf4d35a][Math.floor(Math.abs(a) * 7) % 3], 9, { ry: a, rz: 1.57, oy: -0.025, ao: 0.1, mat: 'plastico' }); for (const s of [-1, 1]) b.sphere(s * 0.095, 1.615, 0.0, 0.02, 0.03, 0.02, 0xe5bd3c, 8, { mat: 'cromo', ao: 0 }); teeth(b, 6); },
  };
}

/** Bombero: casco, chaquetón ignífugo y botellas de aire (que revientan). */
export function bombero() {
  const A = anatomy({ sh: 1.14, mu: 1.15, arm: 1.16, leg: 1.14, belly: 0.4, waist: 1.15 }), CO = hex(0x3a3326), YE = hex(0xe4e23a), SI = hex(0xdfe4e6);
  const rb = (l, f) => [band(l, YE, f, 0.027), band(l, SI, f, 0.011, { t: 0.0085, pbr: [0, 0.2] })];
  const chaq = shirt(A, { seed: 134, t: 0.028, torn: 0.35, mask: 'fixed', color: CO, sleeve: 0.50, hem: 0.80, fold: 1.8, neck: 1.485 }), pant = pants(A, { seed: 138, t: 0.026, torn: 0.35, mask: 'fixed', color: mul(CO, 0.85), fold: 2 });
  return {
    id: 'bombero', head: 1.08, hand: 1.18, foot: 1.18, density: 1250,
    layers: [
      zhead({ jaw: 1.1, paint: { beard: 0.6, beardC: [0.35, 0.33, 0.28] } }, 131), eyeGlow(), { ...zhands(1, 1.15), mask: 'fixed', color: hex(0x2a2620) },
      chaq, ...rb(chaq, (x, y) => (onArm(x, y) ? 1 : y - 1.16)), ...rb(chaq, (x, y) => (onArm(x, y) ? 1 : y - 0.86)), ...rb(chaq, (x, y) => (onArm(x, y) ? armT(x, y) - 0.40 : 1)),
      collar({ mask: 'fixed', color: mul(CO, 1.1), prims: [ring(B.chest, [0, 1.488, -0.006], [0.085, 0.085], 0.014, { h: 0.036, rot: [0.2, 0, 0] })] }),
      pant, ...rb(pant, (x, y) => y - 0.33), shoes(0x17181a, 0.26, 0.012, 0.35),
      { name: 'casco', voxel: 0.0085, density: 1.8, color: hex(0xc8302a), pbr: [0, 0.2], prims: [ell(B.head, [0, 1.715, -0.012], [0.126, 0.118, 0.142]), ell(B.head, [0, 1.70, -0.035], [0.134, 0.016, 0.168], { rot: [-0.16, 0, 0], k: 0.02 }), cone(B.head, [0, 1.83, -0.12], [0, 1.835, 0.07], 0.013, 0.016, { k: 0.02 })], cut: (x, y, z) => 1.668 + (z > 0 ? 0.03 : -0.02) - y, paint: (p, c) => mul(c, 0.8 + noise3(p[0] * 45, p[1] * 45, p[2] * 45) * 0.35) },
    ],
    hard({ b, on }) {
      on('head'); teeth(b); b.box(0, 1.745, 0.128, 0.06, 0.062, 0.01, 0xe5bd3c, { rx: -0.35, mat: 'cromo' }); b.push(0, 1.70, 0.02); for (let k = 0; k < 7; k++) { const a = (k - 3) * 0.24; b.box(Math.sin(a) * 0.13, 0.03, Math.cos(a) * 0.126, 0.034, 0.05, 0.005, 0xe0b060, { ry: a, rx: -0.9, ao: 0, bevel: 0, mat: 'cromo' }); } b.pop();
      on('chest');
      for (const s of [-1, 1]) { b.cyl(s * 0.065, 1.09, -0.235, 0.058, 0.058, 0.33, 0xe8c62c, 16, { mat: 'pintura' }); b.sphere(s * 0.065, 1.375, -0.235, 0.116, 0.08, 0.116, 0xe8c62c, 14, { mat: 'pintura' }); b.cyl(s * 0.065, 1.44, -0.235, 0.012, 0.016, 0.035, 0xb8bec6, 8, { mat: 'cromo' }); b.box(s * 0.105, 1.14, 0.155, 0.032, 0.30, 0.012, 0x17181a, { rx: -0.08, ao: 0, mat: 'goma' }); }
      b.box(0, 1.10, -0.185, 0.22, 0.30, 0.03, 0x17181a, { mat: 'plastico' }); b.box(0, 1.25, -0.30, 0.25, 0.03, 0.012, 0x17181a, { mat: 'goma' }); b.cyl(0.10, 1.05, 0.17, 0.03, 0.03, 0.018, 0xf0f0ec, 12, { rx: 1.57, ao: 0, mat: 'plastico' });
      on('hips'); b.box(0.21, 0.86, 0.0, 0.03, 0.16, 0.03, 0x9a2c26, {}); b.box(0.215, 1.0, 0.03, 0.02, 0.06, 0.13, 0xb8bec6, { mat: 'metal' });
    },
  };
}

/** Sanitaria: pijama, cofia, estetoscopio y maletín. Cura a los suyos (con lista de espera). */
export function sanitaria() {
  const A = anatomy({ sh: 0.88, mu: 0.88, fem: 1, arm: 0.88, leg: 0.92, waist: 0.9 }), SC = hex(0x8fd2c8);
  return {
    id: 'sanitaria', head: 1.16, glowBone: 'chest',
    layers: [
      zhead({ w: 0.95, jaw: 0.88, nose: 0.85, mouth: 0.7, paint: { browW: 0.0035 } }, 141), eyeGlow(0.0145), { ...zhands(1, 1.0), mask: 'fixed', color: hex(0x9ec7e8), pbr: [0, 0.35] }, zskin(A, 141),
      shirt(A, { seed: 144, t: 0.018, torn: 0.6, mask: 'fixed', color: SC, sleeve: 0.20, hem: 0.84, neck: 1.45, fold: 1.5 }), pants(A, { seed: 148, t: 0.02, torn: 0.6, mask: 'fixed', color: mul(SC, 0.92), fold: 1.8 }), shoes(0xf4f4f0, 0.09, 0.0, 0.6),
      hair(0x2c1a14, [scalp(0.001), ell(B.head, [0, 1.70, -0.135], [0.042, 0.045, 0.04], { k: 0.02 }), cone(B.head, [0.07, 1.72, 0.045], [0.082, 1.61, 0.03], 0.014, 0.005, { k: 0.02 })], faceCut(1.675, 0.055), 0.006),
      { name: 'cofia', voxel: 0.0075, density: 2, color: hex(0xf6f6f2), pbr: [0, 0.9], prims: [ell(B.head, [0, 1.79, -0.005], [0.078, 0.042, 0.055], { rot: [-0.25, 0, 0] })], cut: (x, y) => 1.772 - y },
    ],
    hard({ b, on }) {
      on('head'); teeth(b, 4); b.box(0, 1.788, 0.05, 0.022, 0.034, 0.006, 0xe0322a, { rx: -0.35, ao: 0 }); b.box(0, 1.799, 0.0495, 0.034, 0.012, 0.007, 0xe0322a, { rx: -0.35, ao: 0 }); b.box(0, 1.578, 0.088, 0.085, 0.04, 0.02, 0xbfe0ee, { rx: 0.35, mat: 'tela' });
      on('chest'); for (let k = 0; k < 11; k++) { const a = -1.45 + k * 0.29; b.cyl(Math.sin(a) * 0.075, 1.425 - (Math.cos(a) + 1) * 0.045, Math.cos(a) * 0.055 + 0.07, 0.006, 0.006, 0.026, 0x1b1d22, 6, { rz: -a * 0.8, ao: 0, mat: 'goma' }); } b.cyl(0.0, 1.29, 0.145, 0.018, 0.018, 0.012, 0xc8ced6, 12, { rx: 1.57, mat: 'cromo', ao: 0 });
      b.box(-0.07, 1.30, 0.118, 0.045, 0.05, 0.006, 0xf4f4f0, { ao: 0 });
      on('haR'); b.box(-0.485, 0.62, 0.0, 0.09, 0.17, 0.25, 0xf2f2ee, { mat: 'plastico' }); b.box(-0.485, 0.80, 0.0, 0.03, 0.04, 0.1, 0x3a3f48, {}); for (const s of [-1, 1]) { b.box(-0.485 + s * 0.047, 0.665, 0, 0.004, 0.09, 0.03, 0xe0322a, { ao: 0, bevel: 0 }); b.box(-0.485 + s * 0.047, 0.695, 0, 0.0045, 0.03, 0.09, 0xe0322a, { ao: 0, bevel: 0 }); }
    },
  };
}

/** Reptador: medio torso que se arrastra con los brazos (deja atrás una cinta de vendas). */
export function reptador() {
  const A = anatomy({ sh: 1.12, mu: 1.15, arm: 1.2, waist: 0.95 });
  return {
    id: 'reptador', hand: 1.35,
    layers: [
      zhead({ mouth: 1.8, jaw: 1.08 }, 151), eyeGlow(0.0145), zhands(1, 1.12), { ...zskin(A, 151, 'arms'), prims: [...A.arms, ...A.torso] },
      shirt(A, { seed: 154, t: 0.012, torn: 1.4, sleeve: 0.24, hem: 0.98 }),
      { name: 'vendas', voxel: 0.0115, color: hex(0xd9d0b8), pbr: [0, 0.96], prims: [ell(B.hips, [0, 0.93, 0], [0.15, 0.09, 0.115]), ...both((s, L) => [cone(B['th' + L], [s * 0.08, 0.88, 0], [s * 0.095, 0.70, 0], 0.088, 0.075, { k: 0.05 }), ell(B['th' + L], [s * 0.095, 0.69, 0], [0.078, 0.05, 0.075], { k: 0.03 })]), cone(B.hips, [0.05, 0.86, -0.09], [0.09, 0.62, -0.13], 0.018, 0.022, { sz: 0.4 }), cone(B.hips, [-0.06, 0.86, -0.09], [-0.10, 0.54, -0.12], 0.018, 0.02, { sz: 0.4 })], cut: (x, y) => y - 1.01, disp: (x, y, z) => Math.sin(y * 170 + x * 30 + z * 22) * 0.0035, paint: (p, c) => grime(p, mul(c, 0.8 + 0.3 * Math.abs(Math.sin(p[1] * 85 + p[0] * 15))), 1.1, 3) },
      hair(0x3f3a30, [scalp()], faceCut(1.69, 0.035), 0.014),
    ],
    hard({ b, on }) { on('head'); teeth(b, 6); on('hips'); belt(b, 1.0, 0.15); },
  };
}

// ------------------------------------------------------------------ cuadrúpedos
const J = JOINTS_DOG;
function quad(o) {
  const g = o.g ?? 1, L = (a, b, r1, r2, bone, k = 0.03) => cone(bone, J[a], J[b], r1 * g, r2 * g, { k });
  const body = [
    ell(B.hips, [0, 0.545, -0.22], [0.088 * g, 0.105 * g, 0.12], { k: 0.06 }), ell(B.spine, [0, 0.55, -0.04], [0.08 * g, 0.092 * g, 0.16], { k: 0.07 }), ell(B.chest, [0, 0.54, 0.15], [0.102 * g, 0.132 * g, 0.15], { k: 0.07 }),
    cone(B.chest, [0, 0.60, 0.24], [0, 0.69, 0.35], 0.075 * g, 0.06 * g, { k: 0.05 }),
    ...both((s, X) => [L(B['ua' + X], B['fa' + X], 0.052, 0.034, B['ua' + X], 0.05), L(B['fa' + X], B['ha' + X], 0.034, 0.024, B['fa' + X]), cone(B['ha' + X], [J[B['ha' + X]][0], 0.10, 0.205], [J[B['ha' + X]][0], 0.03, 0.225], 0.026, 0.028, { k: 0.02 }), ell(B['ha' + X], [J[B['ha' + X]][0], 0.025, 0.245], [0.032, 0.025, 0.045], { k: 0.02 }),
      ell(B['th' + X], [s * 0.085, 0.47, -0.26], [0.05 * g, 0.105, 0.085 * g], { k: 0.05 }), L(B['th' + X], B['sh' + X], 0.055, 0.036, B['th' + X], 0.04), L(B['sh' + X], B['ft' + X], 0.036, 0.022, B['sh' + X]), cone(B['ft' + X], J[B['ft' + X]], [s * 0.1, 0.03, -0.31], 0.022, 0.026, { k: 0.02 }), ell(B['ft' + X], [s * 0.1, 0.025, -0.285], [0.032, 0.025, 0.048], { k: 0.02 })]),
  ];
  return body;
}
const dogHead = (mz = 1, ear = 1, open = 0) => [
  ell(B.head, [0, 0.735, 0.39], [0.068, 0.066, 0.075], { k: 0.03 }), cone(B.head, [0, 0.722, 0.43], [0, 0.705, 0.43 + 0.115 * mz], 0.042, 0.026, { k: 0.03 }), ell(B.head, [0, 0.716, 0.45 + 0.115 * mz], [0.018, 0.014, 0.014], { k: 0.01 }),
  cone(B.jaw, [0, 0.69, 0.41], [0, 0.672 - open, 0.42 + 0.105 * mz], 0.028, 0.017, { k: 0.02 }), box(B.jaw, [0, 0.688 - open * 0.45, 0.48 * (0.85 + 0.15 * mz)], [0.03, 0.003 + open * 0.3, 0.06], { sub: 1, k: 0.006 }),
  ...both((s) => [ell(B.head, [s * 0.034, 0.752, 0.445], [0.016, 0.013, 0.014], { sub: 1, k: 0.01 }), cone(B.head, [s * 0.045, 0.78, 0.36], [s * (0.062 + 0.03 * ear), 0.80 + 0.065 * ear, 0.345], 0.026, 0.006, { sz: 0.5, k: 0.02 })]),
];
const dogEyes = (o = {}) => ({ name: 'ojos', voxel: 0.0045, density: 6, lo: 1, mask: 'eye', color: hex(0xffb050), pbr: [0, 0.15], soft: 0.01, prims: both((s) => ell(B.head, [s * 0.034, 0.752, 0.440], [0.0115, 0.0115, 0.0115])), ...o });

/** Perro zombi: galgo pelado con collar de pinchos y costillas marcadas. */
export function perro() {
  const ribs = [0.02, 0.07, 0.12, 0.17, 0.22];
  return {
    id: 'perro', rig: 'dog', head: 1.22, hand: 1.1, foot: 1.1,
    layers: [
      { name: 'cuerpo', voxel: 0.0095, density: 1.6, mask: 'skin', color: W, pbr: [0, 0.75], soft: 0.02, prims: [...quad({ g: 0.95 }), cone(B.extra, [0, 0.60, -0.33], [0, 0.50, -0.55], 0.020, 0.007, { k: 0.03 })], disp: (x, y, z) => { let d = (noise3(x * 70, y * 70, z * 70) - 0.5) * 0.006; if (y > 0.46 && y < 0.64 && z > -0.02 && z < 0.27) for (const r of ribs) d += 0.0065 * smooth(0.013, 0, Math.abs(z + (y - 0.55) * 0.25 - r)) * smooth(0.02, 0.06, Math.abs(x)); return d; }, paint: (p, c) => { const n = fbm3(p[0] * 10, p[1] * 10, p[2] * 10); return mul(lerpC(c, [0.55, 0.42, 0.36], smooth(0.50, 0.62, n) * 0.9), p[1] < 0.12 ? 0.6 : 0.95); } },
      { name: 'cabeza', voxel: 0.007, density: 3, lo: 2, mask: 'skin', color: W, pbr: [0, 0.6], soft: 0.012, prims: dogHead(1.1, 0.8, 0.010), paint: (p, c) => (p[2] > 0.565 ? hex(0x1c1816) : Math.abs(p[1] - 0.688) < 0.012 && p[2] > 0.45 ? mul(c, 0.4) : mul(c, 0.85 + noise3(p[0] * 60, p[1] * 60, p[2] * 60) * 0.25)) }, dogEyes(),
    ],
    hard({ b, on }) { on('chest'); b.cyl(0, 0.635, 0.30, 0.076, 0.082, 0.035, 0x7a2320, 16, { rx: 0.75, ao: 0, mat: 'goma' }); for (let k = 0; k < 9; k++) { const a = k * 0.698; b.push(0, 0.648, 0.312); b.cyl(Math.sin(a) * 0.08, Math.cos(a) * 0.06, -Math.cos(a) * 0.055, 0.001, 0.009, 0.03, 0xc8ced6, 6, { rz: -a, rx: 0.1, ao: 0, mat: 'cromo' }); b.pop(); } on('jaw'); for (const s of [-1, 1]) for (const z of [0.46, 0.49, 0.52]) b.cyl(s * 0.017, 0.668, z, 0.0005, 0.0045, 0.018, 0xe8dfc0, 5, { ao: 0, mat: 'ceramica' }); on('head'); for (const s of [-1, 1]) for (const z of [0.47, 0.505, 0.535]) b.cyl(s * 0.018, 0.70, z, 0.0045, 0.0005, 0.02, 0xe8dfc0, 5, { oy: -0.02, ao: 0, mat: 'ceramica' }); },
  };
}
/** Luigi: chihuahua marroncito, orejas enormes, ojazos y mucha dignidad. */
export function luigi() {
  const F = hex(0xb9763c), FL = hex(0xf0d9b4), D = hex(0x6d3f1e);
  return {
    id: 'luigi', rig: 'dog', head: 1.6, hand: 1.0, foot: 1.0, density: 2600,
    layers: [
      { name: 'cuerpo', voxel: 0.0095, density: 1.3, color: F, pbr: [0, 0.9], soft: 0.02, prims: [...quad({ g: 1.12 }), cone(B.extra, [0, 0.61, -0.33], [0, 0.78, -0.42], 0.024, 0.012, { k: 0.03 })], disp: (x, y, z) => (noise3(x * 85, y * 55, z * 85) - 0.5) * 0.007, paint: (p, c) => { const belly = smooth(0.50, 0.44, p[1]) * smooth(0.07, 0.02, Math.abs(p[0])), chest = smooth(0.18, 0.26, p[2]) * smooth(0.08, 0.03, Math.abs(p[0])) * smooth(0.66, 0.58, p[1]); let r = lerpC(c, FL, Math.max(belly, chest)); if (p[1] < 0.13) r = FL; return mul(lerpC(r, D, smooth(0.62, 0.68, p[1]) * 0.35 * (p[2] < 0.2 ? 1 : 0)), 0.88 + noise3(p[0] * 130, p[1] * 60, p[2] * 130) * 0.25); } },
      { name: 'cabeza', voxel: 0.0062, density: 3.2, lo: 2, color: F, pbr: [0, 0.88], soft: 0.012, prims: [...dogHead(0.42, 0, 0).slice(0, 3), ell(B.jaw, [0, 0.698, 0.445], [0.026, 0.015, 0.028], { k: 0.014 }), ell(B.head, [0, 0.745, 0.385], [0.074, 0.070, 0.074], { k: 0.03 }), ...both((s) => [ell(B.head, [s * 0.034, 0.752, 0.446], [0.018, 0.017, 0.014], { sub: 1, k: 0.008 }), cone(B.head, [s * 0.052, 0.785, 0.365], [s * 0.115, 0.885, 0.34], 0.036, 0.012, { sz: 0.42, k: 0.015 })])], paint: (p, c) => { const x = Math.abs(p[0]); if (p[2] > 0.488 && p[1] > 0.70) return hex(0x1a1412); if (p[1] > 0.80 && p[2] > 0.352 && x > 0.06) return hex(0xe0a08c); const m = smooth(0.445, 0.47, p[2]) + smooth(0.70, 0.68, p[1]) + (x < 0.008 && p[1] > 0.76 ? 0.8 : 0); return lerpC(mul(c, 0.9 + noise3(p[0] * 140, p[1] * 140, p[2] * 140) * 0.2), FL, Math.min(1, m)); } },
      dogEyes({ mask: 'fixed', color: hex(0x0d0907), pbr: [0, 0.05], prims: both((s) => ell(B.head, [s * 0.034, 0.752, 0.436], [0.0165, 0.0165, 0.0165])) }),
    ],
    hard({ b, on }) { on('chest'); b.cyl(0, 0.625, 0.285, 0.085, 0.09, 0.03, 0xc8302a, 16, { rx: 0.7, ao: 0, mat: 'goma' }); b.cyl(0, 0.565, 0.345, 0.022, 0.022, 0.008, 0xe5bd3c, 12, { rx: 1.3, mat: 'cromo', ao: 0 }); on('head'); for (const s of [-1, 1]) b.sphere(s * 0.040, 0.757, 0.4505, 0.007, 0.007, 0.004, 0xffffff, 6, { ao: 0, mat: 'ceramica' }); },
  };
}
export function gato() {
  const F = hex(0xd9923a), FL = hex(0xf6e6c8), D = hex(0x9a5a1c), stripes = (p, c) => { const s = Math.sin(p[2] * 62 + Math.abs(p[0]) * 20 + noise3(p[0] * 20, p[1] * 20, p[2] * 20) * 3); return p[1] > 0.5 && s > 0.35 ? D : c; };
  return {
    id: 'gato', rig: 'dog', head: 1.35, density: 2000,
    layers: [
      { name: 'cuerpo', voxel: 0.0095, density: 1.3, color: F, pbr: [0, 0.92], soft: 0.02, prims: [...quad({ g: 1.05 }), cone(B.extra, [0, 0.60, -0.33], [0, 0.66, -0.62], 0.024, 0.02, { k: 0.03 })], disp: (x, y, z) => (noise3(x * 85, y * 55, z * 85) - 0.5) * 0.007, paint: (p, c) => mul(p[1] < 0.12 || (p[1] < 0.47 && Math.abs(p[0]) < 0.05) ? FL : stripes(p, c), 0.9 + noise3(p[0] * 130, p[1] * 60, p[2] * 130) * 0.2) },
      { name: 'cabeza', voxel: 0.0065, density: 3, lo: 2, color: F, pbr: [0, 0.9], soft: 0.012, prims: [ell(B.head, [0, 0.738, 0.39], [0.074, 0.066, 0.07], { k: 0.03 }), ell(B.head, [0, 0.715, 0.445], [0.036, 0.024, 0.026], { k: 0.02 }), ell(B.jaw, [0, 0.695, 0.435], [0.024, 0.014, 0.022], { k: 0.012 }), ...both((s) => [ell(B.head, [s * 0.034, 0.752, 0.448], [0.017, 0.015, 0.012], { sub: 1, k: 0.008 }), cone(B.head, [s * 0.045, 0.785, 0.375], [s * 0.060, 0.835, 0.37], 0.028, 0.004, { sz: 0.5, k: 0.012 })])], paint: (p, c) => (p[2] > 0.466 && Math.abs(p[0]) < 0.008 && p[1] > 0.715 ? hex(0xd88a86) : p[2] > 0.44 && p[1] < 0.735 ? FL : stripes([p[0], p[1], p[0] * 0.5 + p[1]], c)) },
      dogEyes({ mask: 'fixed', color: hex(0x9fd23a), pbr: [0, 0.05], prims: both((s) => ell(B.head, [s * 0.034, 0.752, 0.438], [0.015, 0.015, 0.015])), paint: (p, c) => (Math.abs(Math.abs(p[0]) - 0.034) < 0.0035 && p[2] > 0.445 ? hex(0x0a0a08) : c) }),
    ],
    hard({ b, on }) { on('chest'); b.cyl(0, 0.63, 0.29, 0.08, 0.085, 0.022, 0x2f5fa8, 14, { rx: 0.7, ao: 0, mat: 'goma' }); },
  };
}

/** El concejal Peláez (misión): traje, banda, corbata y sudor frío. */
export function concejal() {
  const A = anatomy({ sh: 1.0, belly: 0.9 }), SU = hex(0x4c5668), SK = hex(0xe0ab86), tr = shirt(A, { seed: 1, t: 0.02, torn: 0, dirt: 0.3, mask: 'fixed', color: SU, sleeve: 0.50, hem: 0.84, open: 0.045, fold: 1 });
  const sash = { ...tr, name: 'banda', prims: inflate(A.torso, 0.026), cut: (x, y, z) => Math.max(1.04 - y, y - 1.47) }, dg = (o) => (x, y) => (x * 0.72 + (y - 1.25) * 0.69) * (o.f ?? 1) - o.c;
  return {
    id: 'concejal', head: 1.16, density: 1800,
    layers: [
      { name: 'cara', voxel: 0.007, density: 3, lo: 2, color: SK, pbr: [0, 0.4], soft: 0.012, prims: headSkin({ jaw: 1.2, w: 1.04, nose: 1.15, mouth: 0.9 }), paint: facePaint({ brow: hex(0xa8a29a), lips: hex(0xa8584e), blush: 0.12, bags: 0.3 }) },
      { name: 'ojos', voxel: 0.0045, density: 10, prims: eyes(0.0138, 0.0745), pbr: [0, 0.1], soft: 0.01, paint: (p) => { const d = Math.hypot(Math.abs(p[0]) - 0.034, p[1] - 1.6748); return p[2] < 0.078 ? hex(0xfaf6f0) : d < 0.0045 ? hex(0x0c0a09) : hex(0xfaf6f0); } },
      { ...zhands(1, 1.05), mask: 'fixed', color: SK },
      tr, band(sash, hex(0xc23a3a), dg({ c: 0 }), 0.036, { pbr: [0, 0.45] }), band(sash, hex(0xf2c230), dg({ c: 0 }), 0.014, { t: 0.008, pbr: [0, 0.45] }), { ...shirt(A, { seed: 1, t: 0.007, torn: 0, dirt: 0.1, mask: 'fixed', color: hex(0xf4f2ec), sleeve: 0.53, hem: 0.95 }), name: 'camisa_b' },
      { name: 'corbata', voxel: 0.008, density: 1.6, color: hex(0xc23a3a), pbr: [0, 0.5], prims: [ell(B.chest, [0, 1.446, 0.082], [0.017, 0.019, 0.014]), cone(B.chest, [0, 1.43, 0.098], [0.005, 1.10, 0.196], 0.015, 0.027, { sz: 0.4, k: 0.01 })] },
      pants(A, { seed: 1, torn: 0, dirt: 0.3, mask: 'fixed', color: mul(SU, 0.9), fold: 1.1 }), shoes(0x2a1a12, 0.1, -0.002, 0.2),
      hair(0xb8b6b0, [scalp(0.002), cone(B.head, [-0.05, 1.77, 0.05], [0.055, 1.775, 0.045], 0.024, 0.016, { k: 0.02 })], faceCut(1.675, 0.06), 0.004),
    ],
    hard({ b, on }) { on('hips'); belt(b, 0.99, 0.158, 0x17120e); },
  };
}
