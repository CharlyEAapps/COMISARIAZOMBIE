import { cone, ell, box, ring, both, inflate, anatomy, facePaint, shirtCut, pantsCut, folds, boot, hex, mul, lerpC, mix, smooth, clamp, armT, onArm, noise3, fbm3, grime, B, JOINTS } from './body.mjs';

// Zombis para verlos a un palmo (primera persona). Mismo esqueleto, proporciones y ropa que los de
// zombis.mjs: el juego cambia uno por otro cuando se acercan. Aquí sí hay párpados, dentadura,
// nudillos, uñas y costuras; el poro y el tejido los pone el material (Characters.js, «cerca»).
const W = [1, 1, 1], DENS = 1100;
/** Triángulos por capa: `n` por metro cuadrado. */
const per = (n) => n / DENS;
const EYE = [0.034, 1.6755, 0.0755];

/**
 * Cabeza con facciones. o: { w ancho, jaw, nose, brow, mouth abierta 0..1, droop [izq, der] párpado
 * caído 0..1, gaunt demacrado }
 */
export function headClose(o = {}) {
  const w = o.w ?? 1, jw = o.jaw ?? 1, ns = o.nose ?? 1, br = o.brow ?? 1, op = o.mouth ?? 0.8, ga = o.gaunt ?? 1, dr = o.droop ?? [0.15, 0.5];
  const jy = -op * 0.022, H = B.head, M = B.jaw;
  return [
    // Cuello: tendones y nuez.
    cone(H, [0, 1.435, -0.014], [0, 1.60, -0.002], 0.069, 0.047, { k: 0.03 }),
    both((s) => cone(H, [s * 0.013, 1.470, 0.044], [s * 0.046, 1.60, 0.004], 0.0095, 0.012, { k: 0.014 })),
    ell(H, [0, 1.535, 0.042], [0.011, 0.015, 0.012], { k: 0.012 }),
    // Cráneo, sienes hundidas y maxilar.
    ell(H, [0, 1.694, -0.014], [0.086 * w, 0.096, 0.103], { k: 0.03 }),
    cone(H, [0, 1.660, 0.030], [0, 1.632, 0.048], 0.061 * w, 0.044 * w, { sz: 0.94, k: 0.03 }),
    both((s) => ell(H, [s * 0.088 * w, 1.700, 0.044], [0.014, 0.022, 0.024], { k: 0.022, sub: 1 })),
    // Mandíbula: ramas, cuerpo y mentón partido.
    both((s) => cone(M, [s * 0.055 * jw, 1.630 + jy * 0.4, -0.004], [s * 0.043 * jw, 1.597 + jy, 0.026], 0.0115, 0.0110, { k: 0.016 })),
    both((s) => cone(M, [s * 0.043 * jw, 1.597 + jy, 0.026], [s * 0.011 * jw, 1.583 + jy, 0.076], 0.0110, 0.0120, { k: 0.016 })),
    ell(M, [0, 1.605 + jy, 0.030], [0.040 * jw, 0.018, 0.050], { k: 0.022 }),
    both((s) => ell(M, [s * 0.0085, 1.5835 + jy, 0.0835], [0.0105, 0.0115, 0.0085], { k: 0.007 })),
    // Pómulos marcados y mejillas chupadas.
    both((s) => cone(H, [s * 0.033 * w, 1.6475, 0.077], [s * 0.074 * w, 1.660, 0.024], 0.0125, 0.0095, { k: 0.016 })),
    both((s) => ell(H, [s * 0.061, 1.6215, 0.054], [0.0175, 0.0235, 0.0270 * ga], { k: 0.02, sub: 1 })),
    // Arco de las cejas y cuencas.
    both((s) => cone(H, [s * 0.010, 1.6965, 0.0895], [s * 0.040, 1.7045, 0.080], 0.0105 * br, 0.0095 * br, { k: 0.012 })),
    both((s) => cone(H, [s * 0.040, 1.7045, 0.080], [s * 0.061, 1.692, 0.058], 0.0095 * br, 0.0075, { k: 0.012 })),
    both((s) => ell(H, [s * 0.0345, 1.6765, 0.100], [0.0205, 0.0150, 0.0190], { k: 0.011, sub: 1 })),
    // Párpados: una funda sobre el globo con su hendidura, y la bolsa de debajo.
    both((s) => ell(H, [s * EYE[0], EYE[1], EYE[2]], [0.0170, 0.0163, 0.0160], { k: 0.005 })),
    both((s) => cone(H, [s * 0.0225, 1.6625, 0.0885], [s * 0.044, 1.6605, 0.0815], 0.0042, 0.0040, { k: 0.006 })),
    both((s, L) => { const d = dr[L === 'L' ? 0 : 1]; return ell(H, [s * 0.0342, 1.6748 - d * 0.0022, 0.0965], [0.0140, 0.0074 - d * 0.0030, 0.0150], { k: 0.0022, sub: 1, rot: [0, 0, s * -0.10] }); }),
    // Nariz: caballete, punta, aletas y orificios.
    cone(H, [0, 1.6895, 0.0885], [0.0012, 1.6585, 0.1075 + 0.004 * ns], 0.0068, 0.0082 * ns, { k: 0.009 }),
    ell(H, [0.0010, 1.6505, 0.1115 + 0.004 * ns], [0.0105 * ns, 0.0088, 0.0098], { k: 0.006 }),
    both((s) => ell(H, [s * 0.0125 * ns, 1.6472, 0.1005], [0.0066, 0.0068, 0.0092], { k: 0.0045 })),
    both((s) => ell(H, [s * 0.0066 * ns, 1.6412, 0.1065], [0.0036, 0.0048, 0.0062], { k: 0.0022, sub: 1 })),
    // Boca: labios secos y retraídos alrededor de un hueco de verdad.
    both((s) => cone(H, [0, 1.6352, 0.0975], [s * 0.0265, 1.6265 + jy * 0.35, 0.0795], 0.0052, 0.0038, { k: 0.005 })),
    both((s) => cone(M, [0, 1.6115 + jy, 0.0915], [s * 0.0265, 1.6215 + jy * 0.5, 0.0790], 0.0056, 0.0038, { k: 0.005 })),
    ell(H, [0, 1.6235 + jy * 0.5, 0.0850], [0.0268, 0.0042 + op * 0.0112, 0.0370], { k: 0.0030, sub: 1 }),
    // Orejas: pabellón, borde y concha.
    both((s) => ell(H, [s * 0.0885 * w, 1.666, -0.008], [0.0080, 0.0275, 0.0170], { rot: [0.12, s * 0.38, 0], k: 0.006 })),
    both((s) => ell(H, [s * 0.0965 * w, 1.668, -0.003], [0.0062, 0.0185, 0.0098], { rot: [0.12, s * 0.38, 0], k: 0.004, sub: 1 })),
    both((s) => ell(H, [s * 0.0895 * w, 1.6425, 0.001], [0.0062, 0.0082, 0.0068], { k: 0.005 })),
  ].flat();
}

/** Arrugas esculpidas: frente, entrecejo, patas de gallo, surcos de la boca y cuello. */
const wrinkles = (seed, age = 1) => (x, y, z) => {
  if (z < 0.0) return 0;
  const a = Math.abs(x), w = noise3(x * 45 + seed, y * 45, z * 30) - 0.5;
  let d = w * 0.0022;
  const fore = smooth(1.712, 1.722, y) * smooth(1.768, 1.748, y) * smooth(0.055, 0.03, a);
  d -= 0.0014 * age * fore * smooth(0.35, 0.95, Math.sin((y + w * 0.006 + a * a * 1.6) * 640));
  d -= 0.0024 * age * smooth(0.0036, 0.0008, Math.abs(a - 0.0062 - (y - 1.700) * 0.12)) * smooth(1.690, 1.698, y) * smooth(1.722, 1.712, y);
  const fold = Math.abs(a - (0.0165 + (1.650 - y) * 0.52));
  d -= 0.0030 * age * smooth(0.0046, 0.0006, fold) * smooth(1.606, 1.620, y) * smooth(1.652, 1.644, y) * smooth(0.055, 0.075, z);
  const cx = a - 0.052, cy = y - 1.676;
  d -= 0.0011 * age * smooth(0, 0.006, cx) * smooth(0.024, 0.012, cx) * smooth(0.45, 1, Math.sin(Math.atan2(cy, cx) * 11));
  // Cuello: pocos pliegues, que se cortan y se tuercen; seguidos parecían un tubo.
  if (y < 1.57) d -= 0.0012 * smooth(0.45, 0.65, noise3(x * 22 + seed, y * 60, 3)) * smooth(0.5, 0.98, Math.sin((y + noise3(x * 26, y * 12, seed) * 0.022 + a * 0.12) * 330));
  return d;
};

/** Piel de la cara: base de facePaint más encías oscuras, labios cuarteados, venas y manchas. */
const closePaint = (seed, o = {}) => {
  const base = facePaint({ rot: 0.85, bags: 0.2, lips: [0.50, 0.40, 0.40], brow: [0.22, 0.17, 0.13], browW: 0.0048, seed, ...o });
  const op = o.mouth ?? 0.8, my = 1.6235 - op * 0.011;
  return (p, c, n) => {
    let r = base(p, c);
    const a = Math.abs(p[0]), y = p[1], z = p[2];
    // Dentro de la boca, casi negro.
    const mouth = Math.hypot(a / 0.0285, (y - my) / (0.0056 + op * 0.0112));
    if (z < 0.092 && z > 0.02 && a < 0.03) r = lerpC(r, [0.10, 0.045, 0.045], smooth(1.12, 0.92, mouth));
    if (z > 0.085 && Math.abs(y - 1.6412) < 0.005 && a < 0.011 && n[1] < -0.1) r = mul(r, 0.35); // orificios
    // Bordes de los párpados enrojecidos.
    const e = Math.hypot(a - EYE[0], (y - EYE[1]) * 1.25);
    r = lerpC(r, [0.46, 0.26, 0.25], 0.75 * smooth(0.0155, 0.0125, e) * (z > 0.07 ? 1 : 0));
    // Venas finas en sienes y cuello.
    const v = Math.abs(fbm3(p[0] * 34 + seed, y * 26, z * 34) - 0.5);
    r = lerpC(r, [r[0] * 0.60, r[1] * 0.66, r[2] * 0.82], 0.55 * smooth(0.028, 0.006, v) * clamp(smooth(0.045, 0.07, a) + smooth(1.60, 1.56, y), 0, 1));
    return r;
  };
};

/** Dentadura: cada pieza por separado, amarillenta, torcida y con algún hueco. */
function teethPrims(op, seed, missing = []) {
  const jy = -op * 0.022, out = [];
  for (let k = 0; k < 8; k++) {
    const t = (k - 3.5) / 3.5, ang = t * 0.98, r = noise3(k * 3.7, seed, 1), q = noise3(k * 5.1, seed, 7);
    const x = Math.sin(ang) * 0.0238, z = 0.0640 + Math.cos(ang) * 0.0225, wd = 0.0031 - Math.abs(t) * 0.0004;
    if (!missing.includes(k)) out.push(box(B.head, [x, 1.6272 - r * 0.0016, z], [wd, 0.0058 + r * 0.0010, 0.0021], { r: 0.0013, rot: [0, ang, (q - 0.5) * 0.22], k: 0.0004 }));
    if (!missing.includes(k + 8)) out.push(box(B.jaw, [x * 0.93, 1.6190 + jy + q * 0.0016, z - 0.0032], [wd * 0.86, 0.0044 + q * 0.0009, 0.0020], { r: 0.0012, rot: [0, ang, (r - 0.5) * 0.26], k: 0.0004 }));
  }
  return out;
}
const toothPaint = (p, c) => { const n = noise3(p[0] * 330, p[1] * 160, p[2] * 330), gum = Math.max(smooth(1.6295, 1.6335, p[1]), 0); return mul(lerpC(c, [0.42, 0.30, 0.16], clamp(n * 0.75 + gum * 0.5, 0, 0.9)), 0.92); };

/** Mano nudosa con uñas. Devuelve { piel, uñas }. Mismos huesos y tamaño que la normal. */
export function handClose(L, pose = 1, size = 1.08) {
  const s = L === 'L' ? 1 : -1, Wr = JOINTS[B['ha' + L]], b = B['ha' + L], d = [s * 0.5, -0.866, 0], side = [s * 0.866, 0.5, 0];
  const at = (a, n, f) => [Wr[0] + (d[0] * a + side[0] * n) * size, Wr[1] + (d[1] * a + side[1] * n) * size, Wr[2] + f * size];
  const skin = [
    cone(b, at(-0.022, 0, 0), at(0.018, 0, 0), 0.0245, 0.0262, { k: 0.018 }),
    ell(b, at(-0.004, 0.018, 0.017), [0.0085, 0.0085, 0.0085], { k: 0.010 }), // hueso de la muñeca
    ...[-0.026, -0.0085, 0.009, 0.026].map((z) => cone(b, at(0.022, 0, z * 0.72), at(0.078, 0.001, z), 0.0142 * size, 0.0108 * size, { k: 0.011 })),
    // Tendones del dorso.
    ...[-0.026, -0.0085, 0.009, 0.026].map((z) => cone(b, at(0.024, 0.0125, z * 0.5), at(0.078, 0.0105, z), 0.0030 * size, 0.0034 * size, { k: 0.005 })),
    ell(b, at(0.040, -0.010, 0.026), [0.015 * size, 0.018 * size, 0.013 * size], { k: 0.012 }), // eminencia del pulgar
  ];
  const nails = [];
  const curl = [0.55, 0.95, 1.5][pose], len = [0.037, 0.028, 0.021];
  const nail = (p, q, up, r) => { // sobre la última falange, mirando al dorso
    const c = [mix(p[0], q[0], 0.74) + up[0] * r * 0.66, mix(p[1], q[1], 0.74) + up[1] * r * 0.66, mix(p[2], q[2], 0.74) + up[2] * r * 0.66];
    const e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...e) || 1;
    nails.push(cone(b, [c[0] - e[0] / l * 0.004, c[1] - e[1] / l * 0.004, c[2] - e[2] / l * 0.004], [c[0] + e[0] / l * 0.0105, c[1] + e[1] / l * 0.0105, c[2] + e[2] / l * 0.0105], r * 0.56, r * 0.34, { k: 0.001 }));
  };
  [-0.026, -0.0085, 0.009, 0.026].forEach((z, i) => {
    let p = at(0.08, 0.002, z), a = 0.25 * curl + (i === 0 ? 0.1 : 0);
    const spread = pose === 1 ? (z / 0.026) * 0.35 : 0;
    skin.push(ell(b, at(0.080, 0.005, z), [0.0098 * size, 0.0098 * size, 0.0094 * size], { k: 0.006 })); // nudillo
    len.forEach((l, k) => {
      const L2 = l * (i === 1 || i === 2 ? 1.08 : i === 0 ? 0.82 : 1) * size, c = Math.cos(a), n = Math.sin(a);
      const q = [p[0] + (d[0] * c - side[0] * n) * L2, p[1] + (d[1] * c - side[1] * n) * L2, p[2] + Math.sin(spread) * L2], r = 0.0088 - k * 0.0010;
      skin.push(cone(b, p, q, r * size, (r - 0.0012) * size, { k: 0.004 }));
      if (k < 2) skin.push(ell(b, q, [(r + 0.0004) * size, (r + 0.0004) * size, (r + 0.0004) * size], { k: 0.004 })); // articulación
      else nail(p, q, [side[0] * c + d[0] * n, side[1] * c + d[1] * n, 0], r * size);
      p = q; a += 0.55 * curl;
    });
  });
  const t0 = at(0.022, -0.004, 0.03), t1 = at(0.056, -0.022, 0.044), t2 = at(0.084, -0.034, 0.038);
  skin.push(cone(b, t0, t1, 0.0128 * size, 0.0098 * size, { k: 0.012 }), ell(b, t1, [0.0104 * size, 0.0104 * size, 0.0104 * size], { k: 0.005 }), cone(b, t1, t2, 0.0098 * size, 0.0078 * size, { k: 0.005 }));
  nail(t1, t2, [side[0] * 0.5, side[1] * 0.5, 0.80], 0.0086 * size);
  return { skin, nails };
}

const skinDirt = (seed) => (p, c) => { const n = fbm3(p[0] * 13 + seed, p[1] * 13, p[2] * 13), v = Math.abs(fbm3(p[0] * 26 + seed, p[1] * 15, p[2] * 26) - 0.5); return lerpC(mul(lerpC(c, [0.62, 0.66, 0.52], smooth(0.55, 0.75, n) * 0.7), 0.9 + noise3(p[0] * 90, p[1] * 90, p[2] * 90) * 0.18), [0.42, 0.46, 0.58], 0.5 * smooth(0.03, 0.008, v)); };
/** Pliegues de tela con más miga que los de lejos: arrugas grandes de siempre y otras finas encima. */
const cloth = (amp) => { const f = folds(amp); return (x, y, z) => f(x, y, z) + (Math.abs(noise3(x * 34, y * 26, z * 34) - 0.5) - 0.22) * -0.0042 * amp; };

/** Capas comunes de cabeza y manos. o: opciones de headClose + paint, seed, missing. */
export function closeHead(o, seed) {
  const op = o.mouth ?? 0.8;
  const focus = (v) => { const a = Math.abs(v[0]); return 1 + 22 * smooth(0.028, 0.010, Math.hypot(a - EYE[0], v[1] - EYE[1])) * (v[2] > 0.05 ? 1 : 0) + 12 * smooth(0.040, 0.018, Math.hypot(a, (v[1] - 1.615) * 1.1)) * (v[2] > 0.05 ? 1 : 0) + 8 * smooth(0.026, 0.012, Math.hypot(a, v[1] - 1.650)) * (v[2] > 0.08 ? 1 : 0); };
  return [
    { name: 'cara', voxel: 0.0029, density: per(44000), lo: 2, mask: 'skin', color: W, pbr: [0, 0.52], soft: 0.010, hide: 0.004, prims: headClose(o), disp: wrinkles(seed, o.age ?? 1), paint: closePaint(seed, { ...o.paint, mouth: op }), importance: focus },
    { name: 'ojos', voxel: 0.0026, density: per(120000), lo: 1, mask: 'eye', color: hex(0xffb050), prims: both((s) => ell(B.head, [s * EYE[0], EYE[1], EYE[2]], [0.0138, 0.0138, 0.0138])), pbr: [0, 0.12], soft: 0.01 },
    { name: 'dientes', voxel: 0.0011, density: per(230000), lo: 0.3, hide: 0.05, color: hex(0xcfc095), pbr: [0, 0.32], soft: 0.004, prims: teethPrims(op, seed, o.missing ?? []), paint: toothPaint },
    { name: 'lengua', voxel: 0.003, density: per(60000), lo: 0.3, color: hex(0x5a3536), pbr: [0, 0.35], prims: [ell(B.jaw, [0.002, 1.6120 - op * 0.022, 0.062], [0.0150, 0.0052, 0.0200], { rot: [0.12, 0, 0.1] })] },
  ];
}
export function closeHands(pose = 1, size = 1.08, seed = 0) {
  const l = handClose('L', pose, size), r = handClose('R', pose, size);
  return [
    { name: 'manos', voxel: 0.0034, density: per(32000), lo: 1, mask: 'skin', color: W, pbr: [0, 0.55], soft: 0.008, prims: [...l.skin, ...r.skin], disp: (x, y, z) => (noise3(x * 120, y * 120, z * 120) - 0.5) * 0.0012, paint: (p, c) => { const n = skinDirt(seed)(p, c), t = clamp((armT(p[0], p[1]) - 0.62) / 0.09, 0, 1); return lerpC(n, [0.34, 0.31, 0.27], t * 0.6); } },
    { name: 'uñas', voxel: 0.0016, density: per(90000), lo: 0.2, color: hex(0x8d7f5c), pbr: [0, 0.3], soft: 0.004, prims: [...l.nails, ...r.nails], paint: (p, c) => mul(c, 0.55 + noise3(p[0] * 400, p[1] * 400, p[2] * 400) * 0.7) },
  ];
}
/** Pelo a mechones: el casquete de siempre, surcado en vertical, y mechones sueltos. */
const hairClose = (color, prims, cut, o = {}) => ({
  name: 'pelo', voxel: 0.0040, density: per(12000), lo: 1, mask: 'hair', color: hex(color), pbr: [0, 0.62], prims, cut,
  disp: (x, y, z) => { const a = Math.atan2(x, z + 0.02) * 9 + noise3(x * 30, y * 30, z * 30) * 2.2; return (Math.abs(((a % 1) + 1) % 1 - 0.5) - 0.25) * 0.0075 + (noise3(x * 70, y * 22, z * 70) - 0.5) * 0.007; },
  paint: (p, q) => mul(q, 0.6 + noise3(p[0] * 190, p[1] * 40, p[2] * 190) * 0.8), ...o,
});
const hairLine = (line, front) => (x, y, z) => Math.max(line + Math.max(0, z) * 0.7 + (noise3(x * 95, 2, z * 95) - 0.5) * 0.008 - y, z - front + (noise3(x * 120, 8, 1) - 0.5) * 0.008);

/** Corte de la camisa con el escote redondo alrededor del cuello: en horizontal dejaba los hombros al aire. */
const shirtCloseCut = (o) => {
  const base = shirtCut({ hem: 0.90, sleeve: 0.50, torn: 1, ...o, neck: 1.52 });
  return (x, y, z) => Math.max(base(x, y, z), y > 1.42 ? 0.074 - Math.hypot(x, z + 0.004) : -1);
};
const shirtClose = (A, o) => ({
  name: 'camisa', voxel: 0.0068, density: per(5200), mask: 'shirt', color: W, pbr: [0, 0.88], prims: inflate([...A.torso, ...A.arms], o.t ?? 0.013),
  cut: shirtCloseCut(o), disp: cloth(o.fold ?? 1.3), paint: (p, c, n) => grime(p, o.paint ? o.paint(p, c, n) : c, 1, o.seed ?? 0),
});
const pantsClose = (A, o) => ({
  name: 'pantalon', voxel: 0.0088, density: per(3700), mask: 'pants', color: W, pbr: [0, 0.9], prims: [...inflate(A.torso.slice(0, 4), 0.016), ...inflate(A.legs, o.t ?? 0.016)],
  cut: pantsCut({ top: 1.0, ankle: 0.09, torn: 1, ...o }), disp: cloth(o.fold ?? 1.5), paint: (p, c, n) => grime(p, o.paint ? o.paint(p, c, n) : c, 1, (o.seed ?? 0) + 5),
});

// ------------------------------------------------------------------ oficinista
function oficinista() {
  const A = anatomy({ belly: 0.25 }), S = B.chest;
  // Costuras y pespuntes de la camisa: tapeta, hombros, puño y sisa.
  const seams = (p, c) => {
    const [x, y, z] = p, a = Math.abs(x); let k = 1;
    if (z > 0 && y > 0.9) { k = Math.min(k, 1 - 0.45 * smooth(0.0022, 0.0006, Math.abs(x - 0.016)), 1 - 0.30 * smooth(0.0020, 0.0006, Math.abs(x + 0.014))); }
    if (!onArm(x, y) && y > 1.30) k = Math.min(k, 1 - 0.35 * smooth(0.004, 0.001, Math.abs(a - 0.168)));
    if (onArm(x, y)) k = Math.min(k, 1 - 0.4 * smooth(0.003, 0.001, Math.abs(armT(x, y) - 0.455)));
    // Cerco de sudor bajo el brazo y en el cuello.
    const sweat = Math.max(smooth(0.10, 0.03, Math.hypot(a - 0.17, y - 1.33)), smooth(0.06, 0.0, 1.47 - y) * 0.6);
    return lerpC(mul(c, k), [c[0] * 0.70, c[1] * 0.66, c[2] * 0.46], sweat * 0.75);
  };
  return {
    id: 'oficinista',
    layers: [
      ...closeHead({ seed: 3, mouth: 0.42, missing: [2, 13], paint: { beard: 0.35, beardC: [0.30, 0.29, 0.25] } }, 3),
      ...closeHands(1, 1.08, 3),
      { name: 'piel', voxel: 0.0095, density: per(3200), mask: 'skin', color: W, pbr: [0, 0.6], prims: A.all, cut: (x, y) => y - 1.474, paint: skinDirt(3) },
      shirtClose(A, { seed: 4, paint: seams }),
      // Cuello de camisa con sus dos picos, uno levantado.
      { name: 'cuello', voxel: 0.0032, density: per(26000), mask: 'shirt', color: W, pbr: [0, 0.86], prims: [
        ring(S, [0, 1.476, -0.004], [0.079, 0.077], 0.0042, { h: 0.021, rot: [0.25, 0, 0.08], k: 0.004 }),
        // Los picos: dos hojas que acaban en punta.
        cone(S, [0.034, 1.468, 0.074], [0.058, 1.412, 0.118], 0.0240, 0.0060, { sz: 0.20, k: 0.010 }),
        cone(S, [-0.036, 1.474, 0.073], [-0.066, 1.424, 0.114], 0.0240, 0.0060, { sz: 0.20, k: 0.010 }),
      ], disp: (x, y, z) => (noise3(x * 60, y * 60, z * 60) - 0.5) * 0.003, paint: (p, c) => grime(p, mul(c, 0.94), 0.8, 2) },
      { name: 'corbata', voxel: 0.0046, density: per(62000), color: hex(0x9c3029), pbr: [0, 0.5], prims: [ell(S, [0.004, 1.446, 0.087], [0.0155, 0.0175, 0.0125], { k: 0.004 }), cone(S, [0.004, 1.43, 0.103], [0.016, 1.33, 0.139], 0.012, 0.019, { sz: 0.34, k: 0.006 }), cone(S, [0.016, 1.33, 0.139], [0.035, 1.20, 0.150], 0.019, 0.026, { sz: 0.34, k: 0.008 }), cone(B.spine, [0.035, 1.20, 0.150], [0.052, 1.09, 0.162], 0.026, 0.008, { sz: 0.34, k: 0.01 })],
        disp: (x, y, z) => (noise3(x * 50, y * 24, z * 50) - 0.5) * 0.004, paint: (p, c) => grime(p, (((p[1] * 22 + p[0] * 15) % 1 + 1) % 1 < 0.35 ? hex(0xd9b45a) : c), 0.7, 6) },
      pantsClose(A, { seed: 8 }),
      { name: 'zapatos', voxel: 0.0085, density: per(4500), color: hex(0x241a14), pbr: [0, 0.35], prims: boot(0.11, -0.004), paint: (p, q) => (p[1] < 0.03 ? mul(q, 0.55) : grime(p, q, 0.5, 9)) },
      hairClose(0x3a3128, [
        ell(B.head, [0, 1.70, -0.020], [0.093, 0.098, 0.106], { k: 0.02 }),
        // El mechón que tapaba la calva, ahora por libre.
        ...[[0.045, 1.783, 0.030, -0.050, 1.784, 0.056], [0.040, 1.776, 0.052, -0.048, 1.768, 0.074], [0.020, 1.775, 0.068, -0.030, 1.735, 0.092], [0.055, 1.770, 0.030, 0.062, 1.722, 0.066]].map(([a, b, c, d, e, f]) => cone(B.head, [a, b, c], [d, e, f], 0.0085, 0.0028, { k: 0.007 })),
      ], hairLine(1.672, 0.100)),
    ],
    hard({ b, on }) {
      on('hips'); b.cyl(0, 0.985, 0, 0.147, 0.147, 0.03, 0x2a1d14, 28, { ao: 0, mat: 'goma' }); b.box(0, 0.985, 0.143, 0.04, 0.032, 0.012, 0xc9a64a, { mat: 'metal' }); b.box(0, 0.985, 0.150, 0.026, 0.018, 0.004, 0x2a1d14, { ao: 0 });
      on('chest');
      b.box(-0.075, 1.27, 0.141, 0.052, 0.036, 0.006, 0xf4f4f0, { rz: 0.25, ao: 0 }); b.box(-0.075, 1.292, 0.145, 0.047, 0.01, 0.004, 0x2f5fa8, { rz: 0.25, ao: 0 });
      // La foto de la acreditación y tres renglones de cargo.
      b.box(-0.090, 1.262, 0.145, 0.013, 0.017, 0.002, 0x8a7a68, { rz: 0.25, ao: 0, bevel: 0 });
      for (const [k, w] of [[0, 0.022], [1, 0.018], [2, 0.012]]) b.box(-0.068, 1.274 - k * 0.0065, 0.1448, w, 0.0022, 0.0015, 0x30343a, { rz: 0.25, ao: 0, bevel: 0 });
      for (const y of [1.17, 1.10]) b.cyl(-0.004, y, y > 1.25 ? 0.128 : 0.142, 0.0055, 0.0055, 0.003, 0xe6e2d4, 10, { rx: Math.PI / 2, ao: 0, mat: 'ceramica' });
    },
  };
}

export const CERCA = { oficinista };
