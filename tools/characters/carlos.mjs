import { B, J } from './shared.mjs';
import { cone, ell, box, ring, both, inflate, anatomy, hand, headSkin, eyes, facePaint, shirtCut, pantsCut, folds, boot, hex, mul, lerpC, smooth, armT, onArm, noise3 } from './body.mjs';

// Fuente de 3×5 para los rótulos (POLICÍA en la espalda y el pecho).
const FONT = { P: '111101111100100', O: '111101101101111', L: '100100100100111', I: '111010010010111', C: '111100100100111', A: '111101111101101', R: '110101110101101', S: '111100111001111' };
export function lettering(b, text, x, y, z, h, color, flip = 1) {
  const u = h / 5, W = text.length * 4 * u - u;
  [...text].forEach((ch, k) => {
    const g = FONT[ch]; if (!g) return;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
      if (g[r * 3 + c] !== '1' || (c && g[r * 3 + c - 1] === '1')) continue;
      let n = 1; while (c + n < 3 && g[r * 3 + c + n] === '1') n++;
      const px = -W / 2 + (k * 4 + c + n / 2) * u;
      b.box(x + px * flip, y + (4 - r) * u, z, n * u * 1.02, u * 1.04, 0.004, color, { ao: 0, bevel: 0, mat: 'mate' });
    }
  });
}

/** Carlos: agente del Distrito 13. Cuarenta y pocos, barba de tres días y quince noches sin relevo. */
export function carlos() {
  const A = anatomy({ sh: 1.04, mu: 1.08, belly: 0.1, arm: 1.06, leg: 1.0 });
  const NAVY = hex(0x2f4a86), NAVY2 = hex(0x22335c), SKIN = hex(0xd9a47c), VEST = hex(0x14181f);
  const vestBody = [
    ell(B.chest, [0, 1.255, 0.0], [0.196, 0.175, 0.145], { k: 0.05 }),
    box(B.chest, [0, 1.25, 0.055], [0.145, 0.15, 0.085], { r: 0.05, k: 0.05 }),
    box(B.chest, [0, 1.27, -0.06], [0.15, 0.155, 0.085], { r: 0.055, k: 0.05 }),
    cone(B.spine, [0, 1.09, 0], [0, 1.16, 0], 0.158, 0.165, { sz: 0.8, k: 0.06 }),
    both((s) => cone(B.chest, [s * 0.088, 1.40, 0.075], [s * 0.095, 1.455, -0.02], 0.034, 0.036, { k: 0.03 })),
    both((s) => cone(B.chest, [s * 0.095, 1.455, -0.02], [s * 0.088, 1.39, -0.105], 0.036, 0.034, { k: 0.03 })),
  ].flat();
  const hairCut = (x, y, z) => Math.max(1.652 + Math.max(0, z) * 0.55 - y + (Math.abs(x) > 0.07 && z > -0.02 && z < 0.03 ? -0.03 : 0), z - 0.03 - Math.max(0, y - 1.70) * 0.5);
  return {
    id: 'carlos', density: 3400, head: 1.2, hand: 1.14, foot: 1.1,
    layers: [
      { name: 'cara', voxel: 0.0062, density: 3.2, lo: 2, hide: 0.006, color: SKIN, pbr: [0, 0.56], soft: 0.012,
        prims: headSkin({ jaw: 1.06, brow: 1.1, nose: 1.06 }), paint: facePaint({ beard: 0.5, beardC: hex(0x8a6c58), brow: hex(0x33241a), browW: 0.0066, bags: 0.4, lips: hex(0xb06a5c) }) },
      { name: 'ojos', voxel: 0.004, density: 14, lo: 1, prims: eyes(0.0132, 0.0735), pbr: [0, 0.12], soft: 0.01,
        paint: (p) => { const d = Math.hypot(Math.abs(p[0]) - 0.034, p[1] - 1.6748); return p[2] < 0.078 ? hex(0xfaf6f0) : d < 0.0045 ? hex(0x0a0807) : d < 0.0082 ? hex(0x54381f) : hex(0xfaf6f0); } },
      { name: 'pelo', voxel: 0.0065, density: 1.6, color: hex(0x2c1f17), pbr: [0, 0.7], prims: [ell(B.head, [0, 1.692, -0.014], [0.0925, 0.102, 0.1105], { k: 0.02 }), cone(B.head, [0, 1.60, -0.045], [0, 1.66, -0.06], 0.052, 0.07, { k: 0.03 })], cut: hairCut,
        disp: (x, y, z) => (noise3(x * 120, y * 60, z * 120) - 0.5) * 0.004, paint: (p, c) => lerpC(c, hex(0x6f6358), smooth(0.06, 0.09, Math.abs(p[0])) * 0.55 * noise3(p[0] * 200, p[1] * 90, p[2] * 200)) },
      { name: 'brazos', voxel: 0.010, color: SKIN, pbr: [0, 0.58], prims: A.arms, cut: (x, y) => 0.27 - armT(x, y),
        paint: (p, c) => mul(lerpC(c, hex(0x8a6248), 0.28 * noise3(p[0] * 160, p[1] * 160, p[2] * 160)), 1) },
      { name: 'camisa', voxel: 0.011, color: NAVY, pbr: [0, 0.88], prims: inflate([...A.torso, ...A.arms], 0.0135), cut: shirtCut({ hem: 0.985, sleeve: 0.335, neck: 1.475 }), disp: folds(1.25),
        paint: (p, c) => { const t = onArm(p[0], p[1]) ? armT(p[0], p[1]) : 0; return t > 0.292 ? mul(c, 1.35) : mul(c, 0.92 + noise3(p[0] * 40, p[1] * 40, p[2] * 40) * 0.2); } },
      { name: 'cuello', voxel: 0.008, color: mul(NAVY, 1.15), pbr: [0, 0.88], prims: [ring(B.chest, [0, 1.482, -0.006], [0.074, 0.074], 0.011, { h: 0.024, rot: [0.22, 0, 0] })] },
      { name: 'pantalon', voxel: 0.011, color: NAVY2, pbr: [0, 0.9], prims: [...inflate([A.torso[0], A.torso[1], A.torso[2]], 0.016), ...inflate(A.legs, 0.017)], cut: pantsCut({ top: 1.03, ankle: 0.17 }), disp: folds(1.7),
        paint: (p, c) => mul(c, 0.88 + noise3(p[0] * 40, p[1] * 40, p[2] * 40) * 0.28) },
      { name: 'chaleco', voxel: 0.0095, density: 1.1, color: VEST, pbr: [0, 0.8], prims: vestBody, k: 0.04, cut: (x, y, z) => Math.max(1.055 - y, Math.abs(x) - 0.205),
        disp: (x, y) => (Math.abs(((y * 38) % 1 + 1) % 1 - 0.5) < 0.16 && y < 1.30 ? 0.0028 : 0), paint: (p, c) => mul(c, 0.85 + noise3(p[0] * 60, p[1] * 60, p[2] * 60) * 0.35) },
      { name: 'botas', voxel: 0.0095, density: 1.1, color: hex(0x15161a), pbr: [0, 0.42], prims: boot(0.215), paint: (p, c) => (p[1] < 0.032 ? hex(0x0b0b0c) : c) },
      { name: 'guantes', voxel: 0.0062, density: 2.0, color: hex(0x191b20), pbr: [0, 0.7], soft: 0.01, prims: [...hand('L', 2, 0.0022, 1.1), ...hand('R', 2, 0.0022, 1.1)],
        paint: (p, c) => { const L = Math.abs(p[0]) - 0.4575, t = L * 0.5 - (p[1] - 0.948) * 0.866; return t > 0.112 ? SKIN : c; } },
      { name: 'gorra', voxel: 0.0068, density: 1.8, color: hex(0x1a2848), pbr: [0, 0.82], k: 0.012,
        prims: [ell(B.head, [0, 1.722, -0.010], [0.1015, 0.088, 0.1185]), ell(B.head, [0, 1.735, 0.115], [0.079, 0.011, 0.088], { rot: [0.26, 0, 0], k: 0.012 })],
        cut: (x, y, z) => (z > 0.085 ? 1.70 - y : 1.716 - y), disp: (x, y, z) => (y > 1.725 && Math.abs(((Math.atan2(x, z + 0.01) / 1.0472 + 9) % 1) - 0.5) > 0.47 ? -0.0016 : 0),
        paint: (p, c) => (p[1] < 1.728 && p[2] < 0.09 ? hex(0x10182c) : p[2] > 0.1 && p[1] < 1.733 ? hex(0x121a30) : c) },
    ],
    hard({ b, on, hi }) {
      const YE = 0xe9c13a, WH = 0xe8edf2, K = 0x0f1114, G = 0x2b3038;
      // Gorra: escudo dorado, botón y banda de damero azul y blanco.
      on('head');
      b.box(0, 1.748, 0.1045, 0.036, 0.04, 0.006, YE, { rx: -0.32, mat: 'metal', ao: 0 }); b.box(0, 1.756, 0.1095, 0.016, 0.018, 0.005, 0x24509c, { rx: -0.32, ao: 0 });
      b.sphere(0, 1.806, -0.01, 0.018, 0.01, 0.018, 0x10182c, 8);
      if (hi) for (let k = 0; k < 20; k++) { const a = 0.95 + (k / 19) * (Math.PI * 2 - 1.9); for (const r of [0, 1]) b.box(Math.sin(a) * 0.1, 1.7175 + r * 0.0085, -0.01 + Math.cos(a) * 0.1165, 0.0165, 0.0088, 0.004, (k + r) & 1 ? 0xf2f4f6 : 0x2b57b0, { ry: a, ao: 0, bevel: 0 }); }
      // Chaleco: rótulos reflectantes, bolsillos, hombreras y tiras.
      on('chest');
      b.box(0, 1.175, -0.158, 0.262, 0.215, 0.034, 0x171b22, { mat: 'tela', bevel: 0.014 });
      if (hi) lettering(b, 'POLICIA', 0, 1.315, -0.1772, 0.050, WH, -1);
      b.box(0, 1.262, -0.1765, 0.25, 0.024, 0.004, WH, { ao: 0, mat: 'plastico', bevel: 0 }); b.box(0, 1.232, -0.1765, 0.25, 0.012, 0.004, YE, { ao: 0, bevel: 0 });
      b.cyl(0, 1.405, -0.13, 0.008, 0.008, 0.05, K, 8, { rx: -0.5, mat: 'goma' });
      if (hi) b.box(-0.05, 1.342, 0.142, 0.118, 0.042, 0.008, 0x1d222b, { mat: 'tela' }), lettering(b, 'POLICIA', -0.05, 1.351, 0.1475, 0.024, WH);
      for (const s of [-1, 1]) { b.box(s * 0.095, 1.489, -0.02, 0.055, 0.008, 0.09, WH, { rz: -s * 0.12, ao: 0, mat: 'plastico' }); }
      for (const [x, w] of [[-0.092, 0.058], [-0.024, 0.058], [0.044, 0.058]]) { b.box(x, 1.125, 0.142, w, 0.108, 0.036, 0x1d222b, { mat: 'tela' }); b.box(x, 1.205, 0.146, w + 0.003, 0.034, 0.04, 0x262c37, { mat: 'tela' }); if (hi) b.box(x, 1.222, 0.166, 0.018, 0.018, 0.006, K, { mat: 'plastico' }); }
      // Placa, bolígrafo y grabadora.
      b.cyl(0.088, 1.31, 0.146, 0.02, 0.022, 0.007, YE, 8, { rx: Math.PI / 2, mat: 'cromo', ao: 0 }); b.box(0.088, 1.303, 0.152, 0.015, 0.015, 0.004, 0x24509c, { ao: 0 });
      // Radio en el hombro izquierdo con antena y cable; linterna en el derecho.
      b.box(0.118, 1.36, 0.118, 0.042, 0.072, 0.03, K, { rz: 0.12, mat: 'plastico' }); b.cyl(0.128, 1.43, 0.115, 0.0035, 0.005, 0.085, K, 6, { ao: 0, mat: 'goma' }); b.box(0.118, 1.388, 0.134, 0.028, 0.02, 0.004, 0x39424f, { ao: 0 });
      b.cyl(-0.118, 1.33, 0.118, 0.014, 0.012, 0.085, G, 10, { mat: 'metal' }); b.cyl(-0.118, 1.415, 0.118, 0.018, 0.015, 0.02, G, 10, { mat: 'metal' });
      // Galones en las mangas.
      for (const s of [-1, 1]) { on(s > 0 ? 'uaL' : 'uaR'); b.box(s * 0.268, 1.315, -0.012, 0.006, 0.04, 0.034, 0x24509c, { rz: s * 0.5, ao: 0 }); b.box(s * 0.272, 1.325, -0.012, 0.006, 0.014, 0.022, YE, { rz: s * 0.5, ao: 0 }); }
      // Reloj.
      on('faL'); b.cyl(0.436, 0.972, 0.0, 0.034, 0.034, 0.02, K, 12, { rz: 0.52, mat: 'goma' }); b.box(0.462, 0.985, 0.0, 0.01, 0.022, 0.026, 0x8fd0ff, { rz: 0.52, ao: 0, mat: 'ceramica' });
      // Cinturón: hebilla, esposas, cargadores, porta-porra, walkie y funda con cartuchera al muslo.
      on('hips');
      b.cyl(0, 1.0, 0, 0.158, 0.158, 0.044, 0x111317, 22, { ao: 0, mat: 'goma', oz: 0 });
      b.box(0, 1.0, 0.152, 0.05, 0.044, 0.014, 0xb8bec6, { mat: 'metal' });
      for (const x of [0.075, 0.118]) b.box(x, 0.965, 0.135 - (x - 0.07) * 0.8, 0.034, 0.085, 0.028, 0x1a1d23, { ry: 0.5, mat: 'goma' });
      b.box(-0.085, 0.972, 0.13, 0.05, 0.062, 0.03, 0x1a1d23, { ry: -0.5, mat: 'goma' });
      b.cyl(0.0, 0.975, -0.155, 0.024, 0.024, 0.014, 0xb8bec6, 10, { rx: Math.PI / 2, mat: 'cromo' }); b.cyl(0.05, 0.975, -0.15, 0.024, 0.024, 0.014, 0xb8bec6, 10, { rx: Math.PI / 2, mat: 'cromo' });
      b.box(0.14, 0.95, -0.06, 0.03, 0.09, 0.05, 0x1a1d23, { ry: 1.2, mat: 'goma' });
      on('thR');
      b.box(-0.196, 0.725, 0.0, 0.026, 0.17, 0.062, 0x15171c, { rz: -0.05, mat: 'goma' }); b.box(-0.2, 0.86, 0.004, 0.03, 0.075, 0.034, 0x202329, { rx: 0.2, mat: 'plastico' });
      b.cyl(-0.108, 0.77, 0.008, 0.106, 0.106, 0.026, 0x15171c, 18, { ao: 0, mat: 'goma' });
      // Rodilleras.
      for (const s of [-1, 1]) { on(s > 0 ? 'shL' : 'shR'); b.sphere(s * 0.113, 0.425, 0.066, 0.1, 0.135, 0.06, 0x1b1e24, 10, { mat: 'plastico' }); b.box(s * 0.113, 0.47, 0.094, 0.052, 0.05, 0.012, 0x2d323b, { mat: 'plastico' }); b.cyl(s * 0.112, 0.468, 0.008, 0.08, 0.08, 0.018, 0x111317, 14, { ao: 0, mat: 'goma' }); }
      void J; void box;
    },
  };
}
