import * as THREE from 'three';
import { B } from './shared.mjs';
import { KIT } from './zombis.mjs';
import { cone, ell, box, ring, both, inflate, anatomy, shirtCut, folds, hex, mul, lerpC, smooth, armT, onArm, noise3, grime, band } from './body.mjs';

// El claustro del colegio El Último Recreo: todos adultos y todos muy muertos. Mismo oficio que
// zombis.mjs (piel, camisa y pantalón con máscara se tiñen por individuo; nada de sangre).
const { eyeGlow, zhead, zhands, zskin, shirt, pants, collar, shoes, hair, scalp, faceCut, teeth, belt } = KIT;
const PI = Math.PI, rotZ = (a) => new THREE.Matrix4().makeRotationZ(a), rotY = (a) => new THREE.Matrix4().makeRotationY(a);
/** Prenda larga (bata, gabardina, delantal con mangas): torso, brazos y faldón hasta `low`. */
const coat = (A, o, low = 0.62, w = 0.125) => ({ ...shirt(A, { mask: 'fixed', sleeve: 0.52, hem: low, fold: 1, ...o }), prims: inflate([...A.torso, ...A.arms, ...both((s, L) => [cone(B['th' + L], [s * 0.085, 0.92, 0], [s * 0.115, low, 0], w - 0.01, w, { k: 0.12 })])], o.t ?? 0.022) });
const skirt = (color, low = 0.44) => ({ name: 'falda', voxel: 0.0125, color, pbr: [0, 0.9], prims: [ell(B.hips, [0, 0.93, 0], [0.18, 0.12, 0.145]), ...both((s, L) => [cone(B['th' + L], [s * 0.06, 0.86, 0], [s * 0.075, low, 0.01], 0.128, 0.128, { k: 0.14 })])], cut: (x, y, z) => Math.max(y - 1.0, low + (noise3(x * 25, 1, z * 25) - 0.5) * 0.04 - y), disp: folds(0.7), paint: (p, c) => grime(p, c, 0.6, 17) });
const moustache = (c, w = 0.062) => hair(c, both((s) => [cone(B.head, [s * 0.012, 1.634, 0.105], [s * w, 1.618, 0.078], 0.014, 0.007, { k: 0.01 })]), null, 0.006, { density: 3, name: 'bigote' });
const glasses = (b, c = 0x22252b, r = 0.022) => { for (const s of [-1, 1]) { b.cyl(s * 0.034, 1.676, 0.099, r, r, 0.004, c, 12, { rx: PI / 2, ao: 0, mat: 'plastico' }); b.cyl(s * 0.034, 1.676, 0.1015, r * 0.8, r * 0.8, 0.004, 0x9fc4d8, 12, { rx: PI / 2, ao: 0, mat: 'cromo' }); b.box(s * 0.075, 1.68, 0.05, 0.004, 0.006, 0.1, c, { ry: s * 0.25, ao: 0, bevel: 0 }); } b.box(0, 1.678, 0.107, 0.022, 0.006, 0.004, c, { ao: 0, bevel: 0 }); };
/** Palo en la mano derecha, hacia delante: de z = -back a z = front. */
const stick = (b, front, back, r, c, mat = 'madera') => b.cyl(-0.478, 0.872, -0.05, r, r, front + back, c, 10, { rx: PI / 2, oy: -back, mat });

/** Conserje: guardapolvo azul, gorra de paño, manojo de llaves y fregona. */
export function conserje() {
  const A = anatomy({ sh: 1.08, mu: 1.12, belly: 0.75, arm: 1.12, leg: 1.06, waist: 1.1 });
  return {
    id: 'conserje', head: 1.14, hand: 1.2, foot: 1.12, density: 1250,
    layers: [
      zhead({ jaw: 1.15, w: 1.04, nose: 1.45, brow: 1.5, mouth: 0.6, paint: { beard: 0.7, beardC: [0.5, 0.48, 0.44] } }, 201), eyeGlow(0.013), zhands(1, 1.15),
      coat(A, { seed: 204, torn: 0.4, color: hex(0x35598c), open: 0.03 }, 0.60),
      pants(A, { seed: 208, t: 0.014, torn: 0.5, mask: 'fixed', color: hex(0x3b3a38) }), shoes(0x1b1a19, 0.13, 0.004, 0.5), moustache(0x9a958a, 0.07),
      hair(0x9a958a, [cone(B.head, [0, 1.60, -0.05], [0, 1.66, -0.06], 0.05, 0.075, { k: 0.03 })], null, 0.007),
      { name: 'gorra', voxel: 0.0078, density: 1.8, color: hex(0x5a5348), pbr: [0, 0.97], k: 0.014, prims: [ell(B.head, [0, 1.758, -0.005], [0.118, 0.045, 0.142], { rot: [0.10, 0, 0] }), ell(B.head, [0, 1.732, 0.112], [0.075, 0.010, 0.05], { rot: [0.3, 0, 0] })], cut: (x, y) => 1.71 - y, paint: (p, c) => mul(c, 0.78 + 0.3 * ((Math.floor(p[0] * 70) + Math.floor(p[2] * 70)) & 1)) },
    ],
    hard({ b, on }) {
      on('head'); teeth(b, 4);
      on('chest'); b.box(0.085, 1.29, 0.152, 0.075, 0.085, 0.006, 0x2c4a76, { ry: 0.25, ao: 0 }); for (const [k, c] of [[0, 0xc0392b], [1, 0x2b2b30], [2, 0xe5bd3c]]) b.cyl(0.066 + k * 0.017, 1.315, 0.158 - k * 0.004, 0.005, 0.005, 0.045, c, 6, { ao: 0, mat: 'plastico' });
      b.box(-0.085, 1.31, 0.150, 0.07, 0.03, 0.006, 0xf2efe4, { ry: -0.25, ao: 0 });
      // El manojo con TODAS las llaves.
      on('hips'); for (let k = 0; k < 12; k++) { const a = (k / 12) * PI * 2; b.box(0.215 + Math.cos(a) * 0.012, 0.90 + Math.sin(a) * 0.052, 0.05 + Math.cos(a) * 0.052, 0.012, 0.028, 0.012, 0xc9ced6, { rx: -a, ao: 0, bevel: 0, mat: 'cromo' }); }
      for (let k = 0; k < 9; k++) { const a = (k - 4) * 0.22; b.box(0.22 + (k % 3) * 0.006, 0.80, 0.05 + Math.sin(a) * 0.09, 0.006, 0.10, 0.022, [0xe5bd3c, 0xc9ced6, 0xb87333][k % 3], { rx: a, ao: 0, bevel: 0, mat: 'metal' }); }
      // Fregona: el palo y los flecos, que barren por delante.
      on('haR'); stick(b, 0.82, 0.46, 0.014, 0xb98a55); b.cyl(-0.478, 0.872, 0.73, 0.038, 0.05, 0.08, 0xc0392b, 12, { rx: PI / 2, mat: 'plastico' });
      for (let k = 0; k < 16; k++) { const a = k * 2.4, r = 0.012 + (k % 4) * 0.014; b.box(-0.478 + Math.cos(a) * r, 0.872 + Math.sin(a) * r - 0.045, 0.85, 0.022, 0.022, 0.20, k % 3 ? 0xd9d4c4 : 0xb8b09a, { rx: 0.45 + Math.sin(a) * 0.25, ry: Math.cos(a) * 0.35, ao: 0.1, bevel: 0, mat: 'tela' }); }
    },
  };
}

/** Profesor de gimnasia: chándal de los ochenta, gorra, silbato y cronómetro. */
export function profe_gimnasia() {
  const A = anatomy({ sh: 1.08, mu: 1.1, belly: 0.85, arm: 1.08, leg: 1.0 });
  const top = shirt(A, { seed: 214, t: 0.02, torn: 0.35, sleeve: 0.52, hem: 0.88, fold: 1.8, rough: 0.55, paint: (p, c) => { const t = armT(p[0], p[1]); return onArm(p[0], p[1]) && Math.abs(Math.abs(p[2] + 0.012) - 0.016) < 0.008 && t > 0 ? hex(0xf6f4ec) : Math.abs(p[0]) < 0.006 && p[2] > 0.05 ? hex(0xb9bcc0) : c; } });
  return {
    id: 'profe_gimnasia', head: 1.16, hand: 1.15,
    layers: [
      zhead({ mouth: 2.6, jaw: 1.2, w: 1.02, nose: 1.1, brow: 1.4, paint: { beard: 0.5 } }, 211), eyeGlow(0.0145), zhands(1, 1.1), zskin(A, 211),
      top, band(top, hex(0xf6f4ec), (x, y) => (onArm(x, y) ? 1 : y - 1.30), 0.024), collar(),
      pants(A, { seed: 218, t: 0.021, torn: 0.4, fold: 2, paint: (p, c) => (Math.abs(p[0]) > 0.1 && Math.abs(Math.abs(p[2] - 0.005) - 0.014) < 0.007 ? hex(0xf6f4ec) : c) }), shoes(0xf0f0ea, 0.12, 0.004, 0.5), moustache(0x2e241a),
      hair(0x2e241a, [scalp(-0.001)], faceCut(1.69, 0.03)),
      { name: 'gorra', voxel: 0.0078, density: 1.7, color: hex(0xe03a3a), pbr: [0, 0.85], k: 0.012, prims: [ell(B.head, [0, 1.735, -0.014], [0.108, 0.082, 0.122]), ell(B.head, [0, 1.735, 0.125], [0.078, 0.010, 0.075], { rot: [0.22, 0, 0] })], cut: (x, y) => 1.722 - y, paint: (p, c) => (p[2] > 0.06 && p[1] > 1.755 && Math.abs(p[0]) < 0.045 ? hex(0xf6f4ec) : c) },
    ],
    hard({ b, on }) {
      on('head'); teeth(b, 6);
      on('chest'); for (const s of [-1, 1]) b.box(s * 0.045, 1.35, 0.125, 0.007, 0.20, 0.005, 0x1b1d22, { rz: s * 0.42, rx: -0.22, ao: 0, bevel: 0 });
      b.box(0, 1.245, 0.165, 0.055, 0.028, 0.026, 0xffc42e, { mat: 'plastico' }); b.cyl(-0.022, 1.245, 0.165, 0.021, 0.021, 0.028, 0xffc42e, 12, { rx: PI / 2, oy: -0.014, mat: 'plastico' });
      on('haL'); b.cyl(0.478, 0.835, 0.03, 0.036, 0.036, 0.018, 0x22252b, 14, { rx: PI / 2, mat: 'plastico' }); b.cyl(0.478, 0.835, 0.05, 0.029, 0.029, 0.004, 0xe8f0e0, 14, { rx: PI / 2, ao: 0 });
    },
  };
}

/** Cocinera: bata, delantal con historia, gorro y un cucharón que ha visto cosas. */
export function cocinera() {
  const A = anatomy({ sh: 1.02, mu: 1.05, fem: 1.1, belly: 1.0, arm: 1.12, leg: 1.05, waist: 1.15 });
  const apron = { name: 'delantal', voxel: 0.0115, density: 1.8, color: hex(0xf4f1e6), pbr: [0, 0.92], prims: inflate([...A.torso, ...both((s, L) => [cone(B['th' + L], [s * 0.07, 0.92, 0.01], [s * 0.09, 0.52, 0.02], 0.12, 0.128, { k: 0.14 })])], 0.032), cut: (x, y, z) => Math.max(0.52 - y, y - (Math.abs(x) < 0.105 ? 1.36 : 1.04), 0.015 - z + Math.max(0, Math.abs(x) - 0.13) * 0.5), disp: folds(0.8), paint: (p, c) => { const n = noise3(p[0] * 12, p[1] * 12, 3); return lerpC(c, hex(0xa8702e), smooth(0.58, 0.78, n) * 0.75); } };
  return {
    id: 'cocinera', head: 1.18, hand: 1.18, glowBone: 'haR', density: 1200,
    layers: [
      zhead({ mouth: 1.9, w: 1.04, jaw: 1.0, nose: 1.1, paint: { lips: [0.62, 0.2, 0.2], browW: 0.0035 } }, 221), eyeGlow(0.014), zhands(1, 1.1), zskin(A, 221),
      shirt(A, { seed: 224, t: 0.02, torn: 0.3, sleeve: 0.26, hem: 0.86, mask: 'fixed', color: hex(0xbfd8dc), fold: 1.3 }), skirt(hex(0xbfd8dc), 0.46), apron, shoes(0xf4f4f0, 0.09, 0.004, 0.5),
      hair(0x6a3a24, [scalp(0.002), ell(B.head, [0, 1.66, -0.12], [0.05, 0.05, 0.04], { k: 0.02 })], faceCut(1.668, 0.05)),
      { name: 'gorro', voxel: 0.0082, density: 1.7, color: hex(0xfaf8f0), pbr: [0, 0.95], k: 0.02, prims: [ring(B.head, [0, 1.752, -0.014], [0.094, 0.108], 0.012, { h: 0.03 }), ell(B.head, [0.012, 1.85, -0.02], [0.135, 0.062, 0.138], { rot: [-0.1, 0, 0.12] }), ell(B.head, [0, 1.79, -0.015], [0.095, 0.05, 0.105])], cut: (x, y) => 1.732 - y, disp: (x, y, z) => (y > 1.80 ? Math.sin(Math.atan2(x, z) * 11) * 0.006 : 0) },
    ],
    hard({ b, on }) {
      on('head'); teeth(b, 6); for (const s of [-1, 1]) b.sphere(s * 0.095, 1.62, 0, 0.018, 0.018, 0.018, 0xf1ece0, 7, { ao: 0, mat: 'ceramica' });
      on('haR'); stick(b, 0.40, 0.16, 0.010, 0xc8ced6, 'cromo'); b.sphere(-0.478, 0.79, 0.41, 0.15, 0.10, 0.15, 0xc8ced6, 12, { mat: 'cromo' }); b.sphere(-0.478, 0.865, 0.41, 0.125, 0.045, 0.125, 0xff9a2e, 10, { layer: 'glow', ao: 0 });
    },
  };
}

/** Madre (o padre) del AMPA: jersey a los hombros, gafas en la cabeza, bolso y carpeta de firmas. */
export function ampa() {
  const A = anatomy({ sh: 0.94, mu: 0.92, fem: 0.9, belly: 0.3, arm: 0.92, leg: 0.95, waist: 0.95 });
  return {
    id: 'ampa',
    layers: [
      zhead({ w: 0.97, jaw: 0.92, nose: 0.9, mouth: 1.8, paint: { lips: [0.7, 0.2, 0.24], browW: 0.0035 } }, 231), eyeGlow(), zhands(1, 1.02), zskin(A, 231),
      shirt(A, { seed: 234, t: 0.013, torn: 0.4, sleeve: 0.46, hem: 0.88, neck: 1.45, mask: 'fixed', color: hex(0xe9eef4) }),
      { name: 'jersey', voxel: 0.010, mask: 'shirt', color: [1, 1, 1], pbr: [0, 0.97], k: 0.02, prims: [ring(B.chest, [0, 1.435, -0.012], [0.125, 0.105], 0.03, { h: 0.02, k: 0.03 }), ...both((s) => [cone(B.chest, [s * 0.075, 1.42, 0.09], [s * 0.022, 1.29, 0.135], 0.03, 0.026), cone(B.chest, [s * 0.022, 1.29, 0.135], [s * 0.06, 1.15, 0.14], 0.026, 0.032)]), ell(B.chest, [0, 1.28, 0.142], [0.034, 0.03, 0.026])], disp: (x, y, z) => Math.sin((x + y + z) * 300) * 0.0018 },
      pants(A, { seed: 238, t: 0.012, torn: 0.3, fold: 1 }), shoes(0x3a2a24, 0.1, 0.0, 0.35),
      hair(0x8a5a2c, [scalp(0.004), ...both((s) => [cone(B.head, [s * 0.075, 1.70, -0.02], [s * 0.095, 1.53, -0.02], 0.04, 0.028, { k: 0.03 })]), cone(B.head, [0, 1.70, -0.08], [0, 1.52, -0.09], 0.06, 0.05, { k: 0.04 })], faceCut(1.672, 0.05), 0.007),
    ],
    hard({ b, on }) {
      on('head'); teeth(b, 6); for (const s of [-1, 1]) b.cyl(s * 0.036, 1.775, 0.075, 0.027, 0.027, 0.006, 0x1b1d22, 12, { rx: 0.9, ao: 0, mat: 'cromo' }); b.box(0, 1.782, 0.078, 0.02, 0.006, 0.006, 0x1b1d22, { ao: 0 });
      on('faR'); b.box(-0.41, 0.84, 0, 0.06, 0.17, 0.24, 0xa5672e, { rz: -0.52, mat: 'goma' }); b.box(-0.405, 1.0, 0, 0.02, 0.10, 0.13, 0x7a4a20, { rz: -0.52, mat: 'goma' });
      on('haL'); b.box(0.478, 0.79, 0.09, 0.018, 0.27, 0.20, 0xc0392b, { rx: 0.25, mat: 'plastico' }); b.box(0.490, 0.80, 0.09, 0.006, 0.24, 0.17, 0xfbfaf4, { rx: 0.25, ao: 0, mat: 'papel' }); b.box(0.494, 1.0, 0.14, 0.012, 0.03, 0.07, 0xc9ced6, { rx: 0.25, mat: 'cromo' });
    },
  };
}

/** Profesor de toda la vida: americana de pana con coderas, chaleco de punto, gafas y un tocho. */
export function profesor() {
  const A = anatomy({ sh: 0.98, mu: 0.92, belly: 0.55, arm: 0.95, leg: 0.95 });
  return {
    id: 'profesor',
    layers: [
      zhead({ w: 0.98, jaw: 0.95, nose: 1.25, paint: { beard: 0.6, beardC: [0.55, 0.52, 0.48] } }, 241), eyeGlow(), zhands(), zskin(A, 241),
      { ...shirt(A, { seed: 243, t: 0.010, torn: 0.2, sleeve: 0.1, hem: 0.9 }), name: 'chaleco', paint: (p, c) => { const q = (Math.abs(p[0]) * 34 + p[1] * 34) % 1; return mul(c, q < 0.5 ? 0.75 : 1.05); } },
      { ...coat(A, { seed: 244, t: 0.020, torn: 0.5, color: hex(0x7a5a38), open: 0.075 }, 0.80, 0.118), paint: (p, c) => { const t = armT(p[0], p[1]); return onArm(p[0], p[1]) && p[2] < -0.012 && Math.abs(t - 0.27) < 0.05 ? hex(0x4a2f1c) : grime(p, mul(c, 0.86 + 0.2 * Math.abs(Math.sin((p[0] + p[2]) * 190))), 1, 24); } },
      collar(), pants(A, { seed: 248 }), shoes(0x3a2416, 0.11, 0, 0.5),
      hair(0xa8a296, [...both((s) => [ell(B.head, [s * 0.082, 1.68, -0.03], [0.03, 0.055, 0.07], { k: 0.02 })]), ell(B.head, [0, 1.68, -0.085], [0.085, 0.07, 0.05], { k: 0.02 }), cone(B.head, [0.05, 1.79, -0.02], [-0.06, 1.80, 0.02], 0.012, 0.008, { k: 0.015 })], (x, y, z) => z - 0.05, 0.018),
    ],
    hard({ b, on }) {
      on('head'); teeth(b); glasses(b, 0x3a2416);
      on('chest'); b.box(0.095, 1.31, 0.142, 0.06, 0.012, 0.006, 0x5a4028, { ry: 0.25, ao: 0 }); b.cyl(0.085, 1.30, 0.146, 0.005, 0.005, 0.05, 0xc0392b, 6, { ao: 0, mat: 'plastico' });
      on('haL'); b.box(0.478, 0.78, 0.03, 0.06, 0.24, 0.17, 0x2f6b48, { mat: 'tela' }); b.box(0.478, 0.785, 0.035, 0.045, 0.232, 0.172, 0xefe6cc, { mat: 'papel', ao: 0 });
      on('haR'); b.cyl(-0.478, 0.85, 0.05, 0.008, 0.008, 0.07, 0xffffff, 8, { rx: PI / 2, ao: 0, mat: 'mate' });
    },
  };
}

/** Jefe de estudios (y, en pequeño, los profesores de guardia): una pizarra por escudo y un compás de encerado. */
export function jefe_estudios() {
  const A = anatomy({ sh: 1.2, mu: 1.28, belly: 0.9, arm: 1.2, leg: 1.12, waist: 1.18 });
  return {
    id: 'jefe_estudios', head: 1.12, hand: 1.22, foot: 1.15, density: 1300,
    layers: [
      zhead({ jaw: 1.25, w: 1.05, nose: 1.2, brow: 1.7, mouth: 0.9, paint: { beard: 0.9, beardC: [0.3, 0.26, 0.22] } }, 251), eyeGlow(0.013), zhands(2, 1.15), zskin(A, 251),
      shirt(A, { seed: 254, t: 0.012, torn: 0.4, sleeve: 0.33, hem: 0.9, mask: 'fixed', color: hex(0xeae6da), fold: 1.6 }),
      { ...shirt(A, { seed: 255, t: 0.024, torn: 0.2, sleeve: -9, hem: 0.93, neck: 1.44, open: 0.03 }), name: 'chaleco', cut: shirtCut({ hem: 0.93, sleeve: -9, neck: 1.44, torn: 0.2, seed: 255, open: 0.03 }) },
      collar({ mask: 'fixed', color: hex(0xeae6da) }),
      { name: 'corbata', voxel: 0.008, density: 1.6, color: hex(0x7a2230), pbr: [0, 0.6], prims: [ell(B.chest, [0, 1.446, 0.092], [0.02, 0.022, 0.016]), cone(B.chest, [0, 1.43, 0.108], [0.015, 1.22, 0.165], 0.018, 0.028, { sz: 0.45, k: 0.01 })] },
      pants(A, { seed: 258, t: 0.018, torn: 0.4 }), shoes(0x1a1512, 0.12, 0.006, 0.25),
      hair(0x3a2c20, [scalp(-0.001)], faceCut(1.70, 0.035), 0.007),
    ],
    hard({ b, on, hi }) {
      on('head'); teeth(b, 6); glasses(b, 0x17191d, 0.024); on('hips'); belt(b, 0.985, 0.182, 0x1b1410);
      // Compás de encerado: dos brazos de madera y la tiza.
      on('haR'); b.push(-0.478, 0.872, -0.05, 0); for (const s of [-1, 1]) b.box(s * 0.035, 0, 0.27, 0.026, 0.026, 0.62, 0xd9a55a, { ry: s * 0.11, mat: 'madera' }); b.cyl(0, -0.022, -0.05, 0.03, 0.03, 0.05, 0xc9ced6, 12, { mat: 'cromo' }); b.cyl(0.07, 0, 0.58, 0.004, 0.012, 0.10, 0xc9ced6, 8, { rx: PI / 2, mat: 'cromo' }); b.cyl(-0.07, 0, 0.58, 0.012, 0.012, 0.08, 0xffffff, 8, { rx: PI / 2, ao: 0 }); b.pop();
      {
        on('faL'); b.push(0.445, 1.06, 0.0, 0); b.mat.multiply(rotZ(0.5236)); b.mat.multiply(rotY(PI / 2));
        const w = 0.72, h = 1.02, y = -h * 0.55, o = { ao: 0, bevel: 0 };
        b.box(0, y, 0.05, w, h, 0.02, 0x24503f, { ao: 0.05, bevel: 0, mat: 'mate' });
        for (const s of [-1, 1]) b.box(s * w / 2, y - 0.02, 0.052, 0.04, h + 0.05, 0.036, 0xb07a42, { mat: 'madera' }); for (const q of [y - 0.02, y + h - 0.01]) b.box(0, q, 0.052, w, 0.04, 0.036, 0xb07a42, { mat: 'madera' });
        b.box(0, y - 0.01, 0.085, w * 0.8, 0.018, 0.05, 0xb07a42, { mat: 'madera' });
        // «0» bien grande y tres renglones de tiza.
        for (let k = 0; k < 12; k++) { const a = (k / 12) * PI * 2; b.box(-0.15 + Math.cos(a) * 0.085, y + 0.66 + Math.sin(a) * 0.13, 0.063, 0.02, 0.058, 0.004, 0xf3f1ea, { rz: a, ...o }); }
        for (let k = 0; k < 3; k++) b.box(0.14, y + 0.74 - k * 0.09, 0.063, 0.22 - (k % 2) * 0.06, 0.014, 0.004, 0xf3f1ea, o);
        b.box(0, y + 0.28, 0.063, 0.5, 0.012, 0.004, 0xf4d77a, o); b.box(-0.04, y + 0.2, 0.063, 0.40, 0.012, 0.004, 0xe8a3a8, o);
        b.pop();
      }
    },
  };
}

/** La directora (jefa final): traje burdeos, moño inexpugnable, gafas con cadena y puntero. */
export function directora() {
  const A = anatomy({ sh: 1.06, mu: 1.02, fem: 1.15, belly: 0.55, arm: 1.05, leg: 1.04, waist: 1.02 }), BU = hex(0x7a1f38), GO = 0xe5bd3c;
  const jacket = shirt(A, { seed: 264, t: 0.022, torn: 0.25, mask: 'fixed', color: BU, sleeve: 0.52, hem: 0.84, fold: 0.9, open: 0.02, rough: 0.7 });
  return {
    id: 'directora', head: 1.18, hand: 1.18, foot: 1.05, density: 1400,
    layers: [
      zhead({ w: 0.99, jaw: 1.1, nose: 1.3, brow: 1.5, mouth: 1.2, paint: { lips: [0.72, 0.10, 0.14], browW: 0.004 } }, 261), eyeGlow(0.0145), zhands(1, 1.1), zskin(A, 261),
      jacket, band(jacket, hex(GO), (x, y) => (onArm(x, y) ? armT(x, y) - 0.47 : 1), 0.007, { pbr: [0.85, 0.3], t: 0.006 }),
      { name: 'blusa', voxel: 0.010, color: hex(0xf4efe4), pbr: [0, 0.75], prims: [ell(B.chest, [0, 1.40, 0.075], [0.052, 0.085, 0.05]), ell(B.chest, [0.0, 1.425, 0.118], [0.05, 0.022, 0.02], { k: 0.01 })] },
      skirt(mul(BU, 0.86), 0.40), { name: 'medias', voxel: 0.0115, color: hex(0x3a2c30), pbr: [0, 0.7], prims: inflate(A.legs, 0.004), cut: (x, y) => Math.max(y - 0.5, 0.06 - y) }, shoes(0x1a1012, 0.08, 0.004, 0.15),
      hair(0x4a4850, [scalp(0.005), ell(B.head, [0, 1.83, -0.055], [0.066, 0.062, 0.066], { k: 0.012 }), ell(B.head, [0, 1.895, -0.06], [0.036, 0.03, 0.036], { k: 0.012 })], faceCut(1.668, 0.058), 0.005, { paint: (p, c) => (p[0] > 0.02 && p[0] < 0.05 && p[1] > 1.72 ? hex(0xe6e2da) : mul(c, 0.8 + noise3(p[0] * 110, p[1] * 40, p[2] * 110) * 0.45)) }),
    ],
    hard({ b, on }) {
      on('head'); teeth(b, 6); glasses(b, 0xa5262a, 0.025); for (const s of [-1, 1]) for (let k = 0; k < 6; k++) b.sphere(s * (0.088 + Math.sin(k * 0.6) * 0.012), 1.665 - k * 0.022, 0.03 - k * 0.012, 0.007, 0.007, 0.007, GO, 5, { ao: 0, mat: 'cromo' });
      b.cyl(-0.09, 1.82, -0.05, 0.004, 0.004, 0.2, 0xe5a03c, 6, { rz: -1.35, ao: 0, mat: 'madera' }); // el lápiz del moño
      on('chest'); for (let k = 0; k < 13; k++) { const a = -1.15 + k * 0.19; b.sphere(Math.sin(a) * 0.086, 1.44 - Math.cos(a) * 0.04, Math.cos(a) * 0.09 + 0.02, 0.017, 0.017, 0.017, 0xf6f1e4, 7, { ao: 0, mat: 'ceramica' }); }
      b.cyl(0.10, 1.33, 0.148, 0.02, 0.02, 0.006, GO, 12, { rx: PI / 2, ry: 0.3, ao: 0, mat: 'cromo' }); for (let k = 0; k < 3; k++) b.sphere(0, 1.24 - k * 0.075, 0.165 + k * 0.006, 0.022, 0.022, 0.012, GO, 8, { ao: 0, mat: 'cromo' });
      on('haR'); stick(b, 0.86, 0.12, 0.010, 0x3a2416); b.sphere(-0.478, 0.86, 0.81, 0.026, 0.026, 0.026, 0xc0392b, 8, { mat: 'plastico' }); b.cyl(-0.478, 0.872, -0.16, 0.017, 0.017, 0.14, GO, 10, { rx: PI / 2, mat: 'cromo' });
    },
  };
}
