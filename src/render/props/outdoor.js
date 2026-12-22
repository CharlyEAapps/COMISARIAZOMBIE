import { C, PI } from './common.js';

// Props bloqueantes del exterior: contenedores, farolas, árboles, mástiles, caseta de
// vigilancia y generador. Los vehículos están en vehicles.js.

export const OUTDOOR = {};
const add = (name, def) => { OUTDOOR[name] = { blocking: true, ...def }; };

// ---------------------------------------------------------------- contenedor de basura
add('contenedor', {
  build(b, fp) {
    const w = fp.lw - 0.12, d = fp.ld - 0.14, rnd = fp.rnd;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.cyl(sx * (w / 2 - 0.15), 0.1, sz * (d / 2 - 0.1), 0.1, 0.1, 0.1, C.black, 8, { rx: PI / 2, oy: -0.05, ao: 0 });
    }
    b.box(0, 0.12, 0, w, 0.98, d, 0x3f7a5a);
    b.box(0, 0.12, 0, w + 0.03, 0.08, d + 0.03, 0x2c5a40, { ao: 0 });
    b.box(0, 0.55, 0, w + 0.02, 0.05, d + 0.02, 0x2c5a40, { ao: 0 });
    b.box(0, 1.0, 0, w + 0.04, 0.1, d + 0.04, 0x2c5a40, { ao: 0.05 });
    for (const s of [-1, 1]) {
      b.box(s * 0.7, 1.1, 0, 1.38, 0.07, d + 0.04, 0x4a8d68, { rz: s * 0.0, ao: 0.05 });
      b.box(s * 0.7, 1.17, d / 2 - 0.12, 1.0, 0.07, 0.05, 0x2c5a40, { ao: 0 });
    }
    for (let k = 0; k < 3; k++) b.box(-w / 2 + 0.4 + k * 0.5, 0.2, d / 2 + 0.01, 0.2, 0.28, 0.005, C.yellow, { ao: 0 });
    b.box(0.0, 0.62, d / 2 + 0.008, 0.9, 0.26, 0.005, C.paper, { ao: 0 });
    b.sphere(-0.5, 1.15, -0.1, 0.62, 0.4, 0.55, 0x1d2430, 8);
    b.sphere(0.7, 1.15, 0.2, 0.5, 0.34, 0.45, 0x3a4a6a, 8);
    b.box(-0.9, 1.18, 0.25, 0.28, 0.1, 0.22, C.kraft, { ry: rnd() });
  },
});

// ---------------------------------------------------------------- farola
add('farola', {
  build(b) {
    b.cyl(0, 0, 0, 0.13, 0.17, 0.38, C.iron, 10);
    b.cyl(0, 0.38, 0, 0.045, 0.065, 3.82, 0x484f58, 8);
    b.box(0.22, 4.12, 0, 0.5, 0.05, 0.07, 0x484f58);
    b.box(0.32, 4.1, 0, 0.34, 0.08, 0.2, 0x5a6270);
    b.box(0.32, 4.06, 0, 0.3, 0.025, 0.16, 0xffeab0, { layer: 'glow', ao: 0 });
    b.light('farola', 0.32, 4.05, 0, 0xffe3a0);
  },
});

// ---------------------------------------------------------------- árbol y mástil
add('arbol', {
  build(b, fp) {
    // Alcorque, tronco y ramas; la copa (hojas con viento) la pone gfx/Foliage.js.
    const rnd = fp.rnd, bark = 0x5a4432, barkD = 0x473526;
    b.box(0, 0, 0, 0.94, 0.05, 0.94, 0x6d6a64, { mat: 'mate' });
    b.box(0, 0.045, 0, 0.78, 0.02, 0.78, 0x33271c, { mat: 'tela', bevel: 0 });
    let x = 0, z = 0;
    for (let k = 0; k < 4; k++) {
      const r = 0.115 - k * 0.018, nx = x + (rnd() - 0.5) * 0.06, nz = z + (rnd() - 0.5) * 0.06;
      b.cyl(x, 0.05 + k * 0.38, z, r - 0.014, r, 0.4, k & 1 ? barkD : bark, 9, { mat: 'tela', ao: 0.05, rx: (nz - z) / 0.4, rz: -(nx - x) / 0.4 });
      x = nx; z = nz;
    }
    for (let k = 0; k < 4; k++) {
      const a = k * 1.57 + rnd();
      b.cyl(x, 1.25 + k * 0.08, z, 0.018, 0.045, 0.55, barkD, 6, { mat: 'tela', ry: a, rx: 0.75, ao: 0 });
    }
  },
});

add('mastil', {
  ground: true,
  build(b) {
    b.cyl(0, 0, 0, 0.36, 0.42, 0.14, C.concrete, 12);
    b.cyl(0, 0.14, 0, 0.2, 0.26, 0.12, 0xa8a8a2, 12);
    b.cyl(0, 0.26, 0, 0.032, 0.048, 5.3, C.steelL, 8, { ao: 0.05 });
    b.sphere(0, 5.52, 0, 0.14, 0.14, 0.14, C.yellow, 8);
  },
  companions: (fp) => [{ type: 'bandera_mastil', lx: 0, lz: 0, rel: 0, p: { y: 4.3, sprite: fp.variant === 'pol' ? 'bandera_pol' : 'bandera_es' } }],
});

// ---------------------------------------------------------------- torre de vigilancia
/**
 * Torre del patio sur: patas de acero, escalera y plataforma con sacos terreros. La torreta de
 * la mejora "Torre de vigilancia" (despacho.json → torreta_tejado.roofY) se monta encima.
 */
add('torre_vigilancia', {
  ground: true,
  build(b, fp) {
    const w = fp.lw - 0.3, H = 3.1, h = w / 2 - 0.1;
    b.box(0, 0, 0, w, 0.12, w, C.concrete);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * h, 0.12, sz * h, 0.16, H - 0.12, 0.16, C.steelD);
    // Riostras en cruz en los cuatro lados.
    const diag = Math.hypot(2 * h, H * 0.45), ang = Math.atan2(H * 0.45, 2 * h);
    for (const y of [0.35 + H * 0.225, 0.35 + H * 0.675]) {
      for (const s of [-1, 1]) {
        for (const a of [ang, -ang]) {
          b.box(0, y, s * h, diag, 0.06, 0.06, C.iron, { rz: a, oy: -0.03, ao: 0 });
          b.box(s * h, y, 0, 0.06, 0.06, diag, C.iron, { rx: a, oy: -0.03, ao: 0 });
        }
      }
    }
    // Plataforma y barandilla con sacos terreros (el frente, +Z, mira al edificio).
    b.box(0, H, 0, w + 0.2, 0.2, w + 0.2, C.concrete);
    b.box(0, H - 0.04, 0, w + 0.22, 0.06, w + 0.22, C.yellow, { ao: 0 });
    for (const s of [-1, 1]) {
      b.box(0, H + 0.2, s * (w / 2 + 0.08), w + 0.2, 0.06, 0.06, C.steelL, { oy: 0.8, ao: 0 });
      b.box(s * (w / 2 + 0.08), H + 0.2, 0, 0.06, 0.06, w + 0.2, C.steelL, { oy: 0.8, ao: 0 });
      for (let k = 0; k < 4; k++) {
        const t = -w / 2 + 0.25 + k * ((w - 0.5) / 3);
        b.box(t, H + 0.2, -s * (w / 2 - 0.05), 0.42, 0.22, 0.28, 0xd9c7a0, { ao: 0.2 });
        if (s < 0) b.box(-s * (w / 2 - 0.05) * (k % 2 ? 1 : -1), H + 0.2, t, 0.28, 0.22, 0.42, 0xd9c7a0, { ao: 0.2 });
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * (w / 2 + 0.08), H + 0.2, sz * (w / 2 + 0.08), 0.08, 0.86, 0.08, C.steelL);
    // Escalera de mano en el frente.
    for (const sx of [-0.22, 0.22]) b.box(sx, 0.12, h + 0.2, 0.05, H, 0.05, C.steelL);
    for (let y = 0.4; y < H; y += 0.32) b.box(0, y, h + 0.2, 0.44, 0.035, 0.035, C.steelL, { ao: 0 });
    b.sprite('seguridad', 0, H + 0.1, w / 2 + 0.1, 0.95, 0.297);
  },
});

// ---------------------------------------------------------------- caseta de vigilancia
add('caseta', {
  ground: true,
  build(b, fp) {
    const w = fp.lw - 0.1;
    b.box(0, 0, 0, w, 0.1, w, C.concrete);
    b.box(0, 0.1, 0, w - 0.06, 0.85, w - 0.06, C.cream);
    b.box(0, 0.1, w / 2 - 0.025, w - 0.04, 0.1, 0.03, C.blue, { ao: 0 });
    b.box(0, 0.95, 0, w - 0.06, 0.95, w - 0.06, 0xbfe3f2, { layer: 'glass', ao: 0 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * (w / 2 - 0.05), 0.95, sz * (w / 2 - 0.05), 0.1, 0.95, 0.1, C.steelL);
    for (const s of [-1, 1]) b.box(0, 0.95 + 0.45, s * (w / 2 - 0.05), w - 0.1, 0.05, 0.05, C.steelL, { ao: 0 });
    b.box(0, 1.9, 0, w + 0.06, 0.12, w + 0.06, C.navy, { ao: 0.05 });
    b.box(0.35, 2.02, -0.3, 0.5, 0.2, 0.4, C.steelL);
    b.cyl(-0.5, 2.02, 0.4, 0.05, 0.05, 0.3, C.steelD, 6);
    b.sprite('seguridad', 0, 0.58, w / 2 - 0.005, 0.95, 0.297);
    // interior: mesa, silla y monitor
    b.box(0, 0.1, -0.5, 1.3, 0.7, 0.5, C.wood);
    b.box(0, 0.8, -0.5, 1.4, 0.05, 0.56, C.woodL);
    b.box(0.3, 0.85, -0.55, 0.4, 0.26, 0.04, C.black, { ao: 0 });
    b.sprite('pantalla_cam', 0.3, 1.0, -0.527, 0.36, 0.225, { screen: true });
    b.light('pantalla', 0.3, 1.0, -0.2, 0x7affb0);
    b.cyl(-0.3, 0.1, 0.0, 0.2, 0.2, 0.4, C.blue, 8);
    b.box(-0.3, 0.5, -0.12, 0.38, 0.4, 0.06, C.blue);
    b.box(-0.55, 0.85, -0.5, 0.18, 0.12, 0.18, C.yellowL, { ao: 0.1 });
  },
});

// ---------------------------------------------------------------- generador
add('generador', {
  ground: true,
  build(b, fp) {
    const L = fp.lw - 0.16, D = fp.ld - 0.14, rnd = fp.rnd;
    b.box(0, 0.0, 0, L, 0.1, D, C.iron);
    for (const sx of [-1, 1]) b.cyl(sx * (L / 2 - 0.1), 0.1, D / 2 - 0.02, 0.1, 0.1, 0.06, C.black, 8, { rx: PI / 2, oy: -0.03, ao: 0 });
    b.box(-0.12, 0.1, 0, L - 0.4, 0.68, D - 0.04, 0xe2a52f);
    b.box(-0.12, 0.78, 0, L - 0.36, 0.05, D, 0xb98322);
    b.box(-0.12, 0.3, D / 2 - 0.012, L - 0.6, 0.3, 0.016, 0x3a3f46, { ao: 0 });       // rejilla
    for (let k = 0; k < 5; k++) b.box(-0.12, 0.34 + k * 0.05, D / 2 + 0.003, L - 0.7, 0.012, 0.012, C.iron, { ao: 0 });
    // depósito de combustible
    b.cyl(-0.3, 0.9, 0, 0.17, 0.17, 0.95, C.red, 12, { rz: PI / 2, oy: -0.475, ao: 0.1 });
    b.cyl(-0.3, 1.06, 0.0, 0.04, 0.04, 0.05, C.black, 8);
    // panel de control
    b.box(0.62, 0.1, 0, 0.34, 0.8, D - 0.06, 0x2a2f36);
    b.box(0.62, 0.55, D / 2 - 0.01, 0.28, 0.2, 0.01, C.black, { ao: 0 });
    b.box(0.55, 0.62, D / 2 + 0.002, 0.08, 0.05, 0.01, C.green, { layer: 'glow', ao: 0 });
    b.box(0.7, 0.62, D / 2 + 0.002, 0.08, 0.05, 0.01, C.red, { layer: 'glow', ao: 0 });
    b.box(0.62, 0.42, D / 2 + 0.002, 0.2, 0.06, 0.01, C.yellow, { ao: 0 });
    b.cyl(0.62, 0.3, D / 2, 0.04, 0.04, 0.03, C.steelL, 8, { rx: PI / 2, ao: 0 });
    // escape y asas
    b.cyl(0.62, 0.9, -0.15, 0.045, 0.045, 0.3, C.steelD, 8);
    b.cyl(0.62, 1.2, -0.15, 0.06, 0.06, 0.03, C.iron, 8);
    for (const sx of [-1, 1]) {
      b.box(sx * (L / 2 - 0.02), 0.1, 0, 0.04, 0.9, 0.04, C.steelD, { ao: 0 });
    }
    b.box(0, 0.98, D / 2 - 0.02, L - 0.04, 0.04, 0.04, C.steelD, { ao: 0 });
    b.box(0, 0.98, -D / 2 + 0.02, L - 0.04, 0.04, 0.04, C.steelD, { ao: 0 });
    // cable enrollado
    b.cyl(-0.65, 0.1, D / 2 - 0.08, 0.12, 0.12, 0.08, C.black, 10, { rx: PI / 2, ao: 0 });
    b.light('lampara', 0.62, 0.7, D / 2 + 0.05, 0x59f08a);
    b.interact('generador', 'Generador', 0.55, fp.ld / 2 + 0.5);
  },
});
