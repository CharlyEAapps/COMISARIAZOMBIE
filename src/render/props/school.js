import { C, PI, papers, mug } from './common.js';

// Piezas del colegio: pistas, piscina, juegos, porche, autobús y muebles de aula, comedor,
// residencia y pabellón. Mismas convenciones que outdoor.js, furniture.js y decor.js.

export const SCHOOL = {};
const add = (name, def) => { SCHOOL[name] = { blocking: true, ...def }; };
const deco = (name, def) => { SCHOOL[name] = { blocking: false, ...def }; };
const back = (fp) => -fp.ld / 2 + 0.03;
const TOYS = [0xd24a3e, 0xeab43c, 0x4f9a68, 0x2f7fc0, 0x8a6fb0, 0xe58a3a];
const NET = 0xe9ece8;

/** Red de cuerda entre dos alturas: hilos finos cada `s` metros en el plano local X-Y. */
function netXY(b, x, y, z, w, h, s = 0.24, color = NET) {
  const nx = Math.round(w / s), ny = Math.round(h / s), o = { ao: 0, bevel: 0, mat: 'tela' };
  for (let k = 0; k <= nx; k++) b.box(x - w / 2 + (k * w) / nx, y, z, 0.012, h, 0.012, color, o);
  for (let k = 0; k <= ny; k++) b.box(x, y + (k * h) / ny, z, w, 0.012, 0.012, color, o);
}

// ================================================================ PISTAS

add('porteria', {
  build(b, fp) {
    const w = fp.lw - 0.3, H = 1.95, z = fp.ld / 2 - 0.06, d = 0.75, P = { mat: 'pintura', ao: 0 };
    for (const s of [-1, 1]) {
      b.cyl(s * w / 2, 0, z, 0.05, 0.05, H, C.white, 10, P);
      for (let k = 1; k < 6; k += 2) b.cyl(s * w / 2, (k * H) / 6, z, 0.052, 0.052, H / 6, C.red, 10, P);
      b.box(s * w / 2, 0.02, z - d / 2, 0.04, 0.04, d, C.steelL);
      b.box(s * w / 2, H - 0.04, z - 0.2, 0.035, 0.035, 0.4, C.steelL);
    }
    b.cyl(0, H, z, 0.05, 0.05, w + 0.1, C.white, 10, { ...P, rz: PI / 2, oy: -(w + 0.1) / 2 });
    b.box(0, 0.02, z - d, w, 0.04, 0.04, C.steelL);
    netXY(b, 0, 0.04, z - d, w, H - 0.5, 0.26);
  },
});

add('canasta', {
  build(b) {
    b.box(0, 0, -0.1, 0.8, 0.16, 0.7, 0x2f5fa8, { mat: 'pintura' });
    b.box(0, 0.16, -0.1, 0.16, 2.5, 0.16, 0x2f5fa8, { mat: 'pintura' });
    b.box(0, 0.16, 0.0, 0.26, 1.3, 0.12, 0xeab43c, { mat: 'tela' });               // acolchado
    b.box(0, 2.45, 0.35, 0.1, 0.1, 0.95, 0x2f5fa8, { mat: 'pintura' });
    hoop(b, 2.2, 0.85);
  },
});
function hoop(b, y, z) {
  b.box(0, y, z, 1.5, 0.95, 0.05, C.white, { mat: 'pintura' });
  for (const s of [-1, 1]) b.box(s * 0.3, y + 0.14, z + 0.028, 0.04, 0.42, 0.006, C.red, { ao: 0 });
  for (const s of [0, 1]) b.box(0, y + 0.14 + s * 0.4, z + 0.028, 0.64, 0.04, 0.006, C.red, { ao: 0 });
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * PI * 2, x = Math.cos(a) * 0.23, q = z + 0.32 + Math.sin(a) * 0.23;
    b.box(x, y + 0.1, q, 0.125, 0.03, 0.03, 0xe5652a, { ry: -a + PI / 2, ao: 0, bevel: 0, mat: 'pintura' });
    b.box(x * 0.82, y - 0.28, z + 0.32 + Math.sin(a) * 0.19, 0.012, 0.38, 0.012, C.white, { ao: 0, bevel: 0, mat: 'tela' });
  }
}
deco('canasta_pared', { build(b, fp) { b.box(0, (fp.p.y ?? 1.9) + 0.3, 0.12, 0.2, 0.2, 0.24, C.iron); hoop(b, fp.p.y ?? 1.9, 0.26); } });

/** Red de tenis, pádel o vóley (p.alto = altura de la cinta; p.bajo = altura a la que empieza). */
add('red_pista', {
  build(b, fp) {
    const w = fp.lw - 0.3, top = fp.p.alto ?? 0.95, low = fp.p.bajo ?? 0.05;
    for (const s of [-1, 1]) {
      b.cyl(s * w / 2, 0, 0, 0.045, 0.05, top + 0.08, 0x2f6b48, 10, { mat: 'pintura' });
      b.sphere(s * w / 2, top + 0.05, 0, 0.11, 0.09, 0.11, 0x2f6b48, 8);
    }
    netXY(b, 0, low, 0, w, top - low, 0.2, 0x20262b);
    b.box(0, top - 0.05, 0, w, 0.09, 0.03, C.white, { mat: 'tela', ao: 0 });
    b.box(0, low, 0, 0.06, top - low, 0.02, C.white, { mat: 'tela', ao: 0 });
  },
});

/** Fondo de cristal de la pista de pádel. */
add('cristal_padel', {
  build(b, fp) {
    const w = fp.lw - 0.1, H = 2.4, n = Math.round(fp.lw / 2);
    for (let k = 0; k <= n; k++) b.box(-w / 2 + (k * w) / n, 0, 0, 0.07, H, 0.07, 0x24405e, { mat: 'pintura' });
    b.box(0, H, 0, w + 0.07, 0.07, 0.07, 0x24405e, { mat: 'pintura' });
    b.box(0, 0, 0, w, 0.08, 0.07, 0x24405e, { mat: 'pintura' });
    b.box(0, 0.08, 0, w, H - 0.08, 0.02, 0xbfe3f2, { layer: 'glass', ao: 0 });
  },
});

/** Arco de circunferencia pintado (p.r radio, p.a0/p.a1 en grados, p.color). */
deco('arco_pista', {
  build(b, fp) {
    const { r = 2, a0 = 0, a1 = 360, color = 0xf3f1ea } = fp.p, n = Math.max(6, Math.round((r * (a1 - a0)) / 14));
    const st = ((a1 - a0) / n) * (PI / 180), L = 2 * r * Math.sin(st / 2) + 0.03;
    for (let k = 0; k < n; k++) {
      const a = a0 * (PI / 180) + (k + 0.5) * st;
      b.box(Math.cos(a) * r, 0.003, -Math.sin(a) * r, 0.1, 0.008, L, color, { ry: a, ao: 0, bevel: 0, mat: 'mate' });
    }
  },
});

// ================================================================ PISCINA

/** Borde, corcheras y escalerillas; el agua la pinta el suelo (pavimento «agua»). */
deco('vaso_piscina', {
  build(b, fp) {
    const w = fp.p.w, d = fp.p.d;
    for (const s of [-1, 1]) {
      b.box(s * (w / 2 + 0.14), 0, 0, 0.28, 0.07, d + 0.56, 0xf2efe6, { mat: 'ceramica' });
      b.box(0, 0, s * (d / 2 + 0.14), w, 0.07, 0.28, 0xf2efe6, { mat: 'ceramica' });
      b.box(s * (w / 2 - 0.01), 0, 0, 0.03, 0.05, d, 0x2a78b0, { ao: 0, mat: 'ceramica' });
      b.box(0, 0, s * (d / 2 - 0.01), w, 0.05, 0.03, 0x2a78b0, { ao: 0, mat: 'ceramica' });
    }
    for (let l = 1; l < 3; l++) {
      const x = -w / 2 + (l * w) / 3, n = Math.round(d / 0.32);
      for (let k = 0; k < n; k++) b.box(x, 0.005, -d / 2 + (k + 0.5) * (d / n), 0.1, 0.07, 0.24, k % 4 < 2 ? C.red : C.white, { ao: 0 });
    }
    for (const [x, z, a] of [[-w / 2, d / 2 - 1.2, PI / 2], [w / 2, -d / 2 + 1.2, -PI / 2]]) {
      b.push(x, 0, z, a);
      for (const s of [-1, 1]) {
        b.cyl(s * 0.24, 0.05, -0.22, 0.022, 0.022, 0.75, C.steelL, 8, { mat: 'cromo' });
        b.box(s * 0.24, 0.78, 0, 0.04, 0.04, 0.46, C.steelL, { mat: 'cromo' });
        b.cyl(s * 0.24, 0, 0.22, 0.022, 0.022, 0.8, C.steelL, 8, { mat: 'cromo' });
      }
      b.pop();
    }
    // Un flotador en forma de pato que nadie ha venido a buscar.
    b.sphere(w * 0.18, 0.0, d * 0.2, 0.7, 0.3, 0.6, 0xf2c230, 10); b.sphere(w * 0.18 + 0.28, 0.24, d * 0.2, 0.28, 0.28, 0.26, 0xf2c230, 10);
    b.box(w * 0.18 + 0.44, 0.33, d * 0.2, 0.14, 0.05, 0.1, 0xe5652a, { ao: 0 });
  },
});

add('tumbona', {
  build(b, fp) {
    const L = fp.ld - 0.2;
    for (const s of [-1, 1]) for (const z of [-L / 2 + 0.2, L / 2 - 0.2]) b.box(s * 0.28, 0, z, 0.04, 0.3, 0.04, C.white);
    b.box(0, 0.3, 0.25, 0.64, 0.05, L - 0.6, C.white, { mat: 'plastico' });
    b.box(0, 0.32, -L / 2 + 0.66, 0.64, 0.05, 0.75, C.white, { rx: 0.7, oz: -0.36, mat: 'plastico' });
    b.box(0.02, 0.35, 0.3, 0.52, 0.025, 1.0, TOYS[(fp.seed >>> 3) % 6], { mat: 'tela', ry: 0.04 });
  },
});

function parasol(b, y, r, c1, c2) {
  const V = [[0, 0.42, 0]], F = [], n = 16;
  for (let k = 0; k < n; k++) V.push([Math.cos((k / n) * PI * 2) * r, 0, Math.sin((k / n) * PI * 2) * r]);
  for (let k = 0; k < n; k++) F.push([0, 1 + ((k + 1) % n), 1 + k, (k >> 1) % 2 ? c1 : c2, 'tela']);
  b.mesh(0, y, 0, V, F, { crease: 10 });
  b.cyl(0, 0, 0, 0.03, 0.035, y + 0.45, C.steelL, 8);
}
add('sombrilla', { build(b, fp) { b.cyl(0, 0, 0, 0.26, 0.3, 0.12, C.concrete, 12); parasol(b, 1.75, 1.0, TOYS[(fp.seed >>> 2) % 6], C.white); } });
add('mesa_terraza', {
  build(b) {
    b.cyl(0, 0, 0, 0.24, 0.28, 0.06, C.iron, 12); b.cyl(0, 0.7, 0, 0.4, 0.4, 0.04, C.white, 16); parasol(b, 1.8, 0.95, 0xb0452f, 0xf0e6d0);
    mug(b, 0.18, 0.74, 0.12, C.white);
    for (const a of [0.6, 3.5]) { b.push(Math.sin(a) * 0.42, 0, Math.cos(a) * 0.42, a); b.box(0, 0.42, 0, 0.34, 0.04, 0.34, 0x3f7a5a); b.box(0, 0.46, 0.16, 0.34, 0.4, 0.03, 0x3f7a5a); for (const s of [-1, 1]) for (const t of [-1, 1]) b.box(s * 0.14, 0, t * 0.14, 0.03, 0.42, 0.03, C.iron, { ao: 0 }); b.pop(); }
  },
});
add('silla_socorrista', {
  build(b) {
    for (const s of [-1, 1]) for (const t of [-1, 1]) b.box(s * 0.34, 0, t * 0.32, 0.06, 1.55, 0.06, C.white, { rz: -s * 0.05, rx: t * 0.05 });
    for (let k = 0; k < 4; k++) b.box(0, 0.25 + k * 0.34, 0.35, 0.62, 0.04, 0.05, C.white);
    b.box(0, 1.5, 0, 0.66, 0.06, 0.6, C.red); b.box(0, 1.56, -0.27, 0.66, 0.6, 0.05, C.red);
    for (const s of [-1, 1]) b.box(s * 0.33, 1.72, 0.0, 0.05, 0.05, 0.5, C.white);
    b.box(0.42, 0.9, 0.1, 0.12, 0.5, 0.16, 0xe5652a, { rz: 0.15 });
  },
});

// ================================================================ PATIO

add('tobogan', {
  build(b, fp) {
    const L = fp.ld - 0.2, H = 1.35;
    for (const s of [-1, 1]) for (const z of [-L / 2 + 0.12, -L / 2 + 0.72]) b.cyl(s * 0.34, 0, z, 0.035, 0.035, z < -L / 2 + 0.3 ? H + 0.6 : H + 0.6, 0x2f7fc0, 8, { mat: 'pintura' });
    b.box(0, H, -L / 2 + 0.42, 0.74, 0.06, 0.66, 0xeab43c, { mat: 'pintura' });
    for (let k = 0; k < 4; k++) b.box(0, 0.24 + k * 0.28, -L / 2 + 0.08, 0.66, 0.04, 0.06, 0xeab43c, { mat: 'pintura' });
    const run = L - 0.85, len = Math.hypot(run, H - 0.12), a = Math.atan2(H - 0.12, run);
    b.box(0, H + 0.02, -L / 2 + 0.75, 0.56, 0.05, len, C.red, { rx: a, oz: len / 2, mat: 'pintura' });
    for (const s of [-1, 1]) b.box(s * 0.3, H + 0.02, -L / 2 + 0.75, 0.05, 0.2, len, 0xb03a2f, { rx: a, oz: len / 2, mat: 'pintura' });
    for (const s of [-1, 1]) b.box(s * 0.34, H + 0.52, -L / 2 + 0.42, 0.04, 0.04, 0.62, 0x2f7fc0, { mat: 'pintura' });
  },
});
add('columpio', {
  build(b, fp) {
    const w = fp.lw - 0.3, H = 2.0, o = { mat: 'pintura' };
    for (const s of [-1, 1]) for (const t of [-1, 1]) b.box(s * w / 2, 0, t * 0.4, 0.07, H + 0.06, 0.07, 0x4f9a68, { ...o, rx: -t * 0.19 });
    b.cyl(0, H, 0, 0.045, 0.045, w + 0.1, 0xeab43c, 10, { ...o, rz: PI / 2, oy: -(w + 0.1) / 2 });
    for (const s of [-1, 1]) {
      const sw = s * 0.12; // uno se ha quedado algo movido
      for (const t of [-1, 1]) b.box(s * w / 4 + t * 0.19, 0.5, sw, 0.018, H - 0.5, 0.018, C.steelD, { rx: sw * 0.6, ao: 0, bevel: 0 });
      b.box(s * w / 4, 0.46, sw, 0.46, 0.045, 0.2, C.black);
    }
  },
});
add('muelle', {
  build(b, fp) {
    const c = TOYS[(fp.seed >>> 4) % 6];
    b.cyl(0, 0, 0, 0.24, 0.24, 0.04, C.concrete, 12);
    for (let k = 0; k < 5; k++) b.cyl(0, 0.05 + k * 0.07, 0, 0.1, 0.1, 0.035, C.iron, 12);
    b.box(0, 0.4, 0, 0.16, 0.42, 0.8, c, { mat: 'pintura' }); b.box(0, 0.72, 0.36, 0.16, 0.36, 0.28, c, { mat: 'pintura' });
    b.box(0, 0.9, 0.52, 0.16, 0.16, 0.2, c, { mat: 'pintura' }); b.box(0, 0.8, -0.05, 0.26, 0.05, 0.3, C.black);
    b.box(0, 0.86, 0.22, 0.42, 0.04, 0.04, C.yellow); for (const s of [-1, 1]) b.sphere(s * 0.085, 0.96, 0.46, 0.05, 0.06, 0.06, C.white, 6);
  },
});
add('aparcabicis', {
  build(b, fp) {
    const w = fp.lw - 0.3, n = 5;
    b.box(0, 0.05, 0, w, 0.05, 0.05, C.steel);
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) b.cyl(-w / 2 + ((k + 0.5) * w) / n + s * 0.05, 0, 0, 0.016, 0.016, 0.62, C.steel, 6, { ao: 0 });
    for (const [x, c] of [[-w / 2 + 0.3, C.red], [w / 2 - 0.85, 0x2f7fc0]]) {
      for (const z of [-0.36, 0.36]) for (let k = 0; k < 14; k++) { const a = (k / 14) * PI * 2; b.box(x, 0.3 + Math.sin(a) * 0.27, z * 1.0 + Math.cos(a) * 0.27 * 0.9, 0.03, 0.035, 0.13, C.black, { rx: -a + PI / 2, ao: 0, bevel: 0 }); }
      b.box(x, 0.32, 0, 0.035, 0.035, 0.7, c, { mat: 'pintura' }); b.box(x, 0.32, -0.14, 0.035, 0.5, 0.035, c, { mat: 'pintura', rx: -0.2 }); b.box(x, 0.32, 0.36, 0.035, 0.6, 0.035, c, { mat: 'pintura', rx: -0.15 });
      b.box(x, 0.8, -0.22, 0.12, 0.05, 0.22, C.black); b.box(x, 0.9, 0.28, 0.42, 0.03, 0.03, C.black);
    }
  },
});
/** Jardinera de obra con flores. */
add('jardinera', {
  build(b, fp) {
    const w = fp.lw - 0.16, d = fp.ld - 0.3, rnd = fp.rnd;
    b.box(0, 0, 0, w, 0.42, d, 0xe6dfd0, { mat: 'mate' }); b.box(0, 0.4, 0, w - 0.14, 0.04, d - 0.14, 0x3a2a1c, { mat: 'tela', ao: 0 });
    for (let k = 0; k < w * 9; k++) {
      const x = (rnd() - 0.5) * (w - 0.3), z = (rnd() - 0.5) * (d - 0.3), h = 0.12 + rnd() * 0.14;
      b.box(x, 0.42, z, 0.1, h, 0.02, C.greenD, { ry: rnd() * 3, ao: 0.1, bevel: 0, mat: 'hoja' });
      b.sphere(x, 0.4 + h, z, 0.1, 0.09, 0.1, TOYS[(rnd() * 6) | 0], 6, { ao: 0, mat: 'hoja' });
    }
  },
});
add('pilar_porche', { build(b) { b.box(0, 0, 0, 0.42, 0.1, 0.42, 0xd8d2c4, { mat: 'mate' }); b.cyl(0, 0.1, 0, 0.13, 0.13, 2.6, C.white, 14, { mat: 'mate' }); b.box(0, 2.62, 0, 0.36, 0.08, 0.36, C.white, { mat: 'mate' }); } });
/** Cubierta del porche: vigas y lamas separadas, para que se vea lo que hay debajo. */
deco('pergola', {
  build(b, fp) {
    const { w, d } = fp.p, y = 2.7, n = Math.round(d / 0.62), o = { mat: 'mate' };
    for (const s of [-1, 1]) b.box(s * (w / 2 - 0.1), y, 0, 0.14, 0.2, d, 0xcfcbc0, o);
    for (let k = 0; k < n; k++) b.box(0, y + 0.2, -d / 2 + (k + 0.5) * (d / n), w + 0.3, 0.14, 0.07, 0xcfcbc0, o);
  },
});
/** Tronco de pino piñonero; la copa la pone gfx/Foliage.js. */
add('pino', {
  build(b, fp) {
    const rnd = fp.rnd, A = 0x6b4a38, B = 0x54392b; let x = 0, z = 0;
    b.cyl(0, 0, 0, 0.17, 0.26, 0.12, B, 10, { mat: 'tela' });
    const dx = (rnd() - 0.5) * 0.12, dz = (rnd() - 0.5) * 0.12;
    for (let k = 0; k < 6; k++) {
      const r = 0.15 - k * 0.012;
      b.cyl(x, 0.08 + k * 0.42, z, r - 0.012, r, 0.45, k & 1 ? A : B, 10, { mat: 'tela', rx: dz / 0.42, rz: -dx / 0.42, ao: 0.05 });
      x += dx * 0.9; z += dz * 0.9;
    }
    for (let k = 0; k < 5; k++) b.cyl(x, 2.35, z, 0.02, 0.05, 0.85, B, 6, { mat: 'tela', ry: k * 1.26 + rnd(), rx: 0.95, ao: 0 });
    for (let k = 0; k < 4; k++) b.sphere((rnd() - 0.5) * 1.6, 0, (rnd() - 0.5) * 1.6, 0.09, 0.1, 0.09, 0x5a3c28, 6, { ao: 0 }); // piñas
  },
});
/** Arco de la entrada principal, sobre los pilares de la verja. */
deco('arco_entrada', {
  build(b, fp) {
    const w = fp.p.w;
    for (const s of [-1, 1]) { b.box(s * w / 2, 0, 0, 0.55, 2.9, 0.55, 0xefe9dc, { mat: 'mate' }); b.box(s * w / 2, 0, 0, 0.62, 0.45, 0.62, 0xb8603f, { mat: 'mate' }); b.box(s * w / 2, 2.9, 0, 0.72, 0.12, 0.72, 0xb8603f, { mat: 'mate' }); b.sphere(s * w / 2, 3.02, 0, 0.34, 0.34, 0.34, 0xfff0cc, 12, { layer: 'glow', ao: 0 }); b.light('farola', s * w / 2, 3.1, 0.2, 0xffe3a0); }
    b.box(0, 2.62, 0, w, 0.16, 0.16, 0x3e444c, { mat: 'hierro' });
    b.box(0, 2.72, 0, 3.3, 1.02, 0.08, 0x1f3260, { mat: 'pintura' });
    b.sprite('comisaria', 0, 3.23, 0.046, 3.1, 0.93);
  },
});
/** Autobús escolar (8×2). */
add('autobus', {
  build(b) {
    const Y = 0xf2b01e, D = 0x20242a, G = 0x18222c, W = 2.0 - 0.25, L = 7.5, o = { mat: 'pintura' };
    b.box(0, 0.38, 0, L, 0.75, W, Y, { ...o, bevel: 0.08 }); b.box(0, 1.1, 0, L - 0.16, 0.95, W - 0.08, Y, { ...o, bevel: 0.1 });
    b.box(0, 2.0, 0, L - 0.4, 0.14, W - 0.3, C.white, { ...o, bevel: 0.05 });
    for (const x of [-2, 1.2]) b.box(x, 2.12, 0, 1.2, 0.16, 1.0, C.steelL);
    for (const s of [-1, 1]) {
      const z = s * (W / 2 - 0.035);
      for (let k = 0; k < 6; k++) b.box(-3.05 + k * 1.05, 1.22, z, 0.94, 0.62, 0.02, G, { mat: 'ceramica', ao: 0 });
      b.box(0, 0.92, s * (W / 2 + 0.002), L - 0.1, 0.08, 0.01, D, { ao: 0 }); b.box(0, 0.55, s * (W / 2 + 0.002), L - 0.1, 0.05, 0.01, D, { ao: 0 });
      b.sprite('bus_escolar', -0.6, 0.76, s * (W / 2 + 0.012), 2.6, 0.2, { ry: s < 0 ? PI : 0 });
      for (const x of [-2.3, 2.35]) { b.cyl(x, 0.38, s * (W / 2 - 0.12), 0.38, 0.38, 0.26, 0x17181b, 16, { rx: PI / 2, oy: -0.13, mat: 'goma' }); b.cyl(x, 0.38, s * (W / 2 + 0.012), 0.2, 0.2, 0.02, C.steelL, 12, { rx: PI / 2, oy: -0.01 }); }
    }
    for (const s of [-1, 1]) {
      b.box(s * (L / 2 - 0.05), 1.15, 0, 0.03, 0.78, W - 0.35, G, { mat: 'ceramica', ao: 0 }); b.box(s * (L / 2 - 0.02), 0.3, 0, 0.14, 0.2, W - 0.05, D);
      for (const t of [-1, 1]) b.box(s * (L / 2 + 0.005), 0.62, t * 0.62, 0.03, 0.16, 0.26, s > 0 ? 0xfff4d6 : 0xff2a22, { layer: 'glow', ao: 0 });
    }
    b.box(3.05, 0.45, W / 2 - 0.02, 0.8, 1.42, 0.05, G, { mat: 'ceramica' });       // puerta
    b.box(3.05, 0.45, W / 2 + 0.008, 0.04, 1.42, 0.02, Y, { ...o, ao: 0 });
  },
});

// ================================================================ AULAS

function chair(b, x, z, ry, c, s = 1) {
  b.push(x, 0, z, ry);
  b.box(0, 0.42 * s, 0, 0.38 * s, 0.035, 0.36 * s, c); b.box(0, 0.56 * s, -0.17 * s, 0.38 * s, 0.26 * s, 0.03, c);
  for (const sx of [-1, 1]) { for (const sz of [-1, 1]) b.box(sx * 0.16 * s, 0, sz * 0.15 * s, 0.025, 0.42 * s, 0.025, C.steelD, { ao: 0 }); b.box(sx * 0.16 * s, 0.42 * s, -0.17 * s, 0.025, 0.16 * s, 0.025, C.steelD, { ao: 0 }); }
  b.pop();
}
/** Pupitres individuales en fila (uno por celda), mirando a la pizarra (norte). */
add('pupitres', {
  build(b, fp) {
    const n = Math.round(fp.lw), rnd = fp.rnd;
    for (let k = 0; k < n; k++) {
      const x = -fp.lw / 2 + 0.5 + k + (rnd() - 0.5) * 0.05, ry = (rnd() - 0.5) * 0.12;
      b.push(x, 0, 0, ry);
      b.box(0, 0.68, -0.16, 0.74, 0.04, 0.5, 0xd8b47e, { mat: 'madera' }); b.box(0, 0.56, -0.16, 0.66, 0.03, 0.42, 0x4f9a68);
      for (const s of [-1, 1]) { b.box(s * 0.32, 0, -0.16, 0.035, 0.68, 0.035, 0x4f9a68); b.box(s * 0.32, 0, -0.16, 0.035, 0.03, 0.44, 0x4f9a68); }
      const t = (rnd() * 4) | 0;
      if (t < 2) { b.box(-0.1, 0.72, -0.14, 0.24, 0.02, 0.3, TOYS[(rnd() * 6) | 0], { ry: rnd() * 0.5, ao: 0 }); b.box(0.14, 0.72, -0.1, 0.012, 0.012, 0.16, C.yellow, { ry: rnd() * 3, ao: 0 }); } else if (t === 2) papers(b, 0, 0.72, -0.14, rnd, 2);
      if (rnd() < 0.5) b.box(0.4, 0.3, -0.1, 0.12, 0.36, 0.28, TOYS[(rnd() * 6) | 0], { mat: 'tela' }); // mochila olvidada
      b.pop();
      chair(b, x + (rnd() - 0.5) * 0.08, 0.27, PI + (rnd() - 0.5) * 0.5, 0x4f9a68);
    }
  },
});
add('mesa_profe', {
  build(b, fp) {
    const w = fp.lw - 0.3, rnd = fp.rnd;
    b.box(0, 0.72, 0.05, w, 0.05, 0.66, 0xb98a55, { mat: 'madera' }); b.box(0, 0.2, 0.34, w - 0.1, 0.5, 0.03, 0x9a7042, { mat: 'madera' });
    for (const s of [-1, 1]) b.box(s * (w / 2 - 0.05), 0, 0.05, 0.05, 0.72, 0.6, C.steelD);
    papers(b, -0.3, 0.77, 0.05, rnd, 6); mug(b, 0.1, 0.77, -0.05, C.red);
    for (let k = 0; k < 4; k++) b.box(0.5, 0.77 + k * 0.035, 0.05, 0.3, 0.033, 0.22, TOYS[k], { ry: rnd() * 0.3, ao: 0 });
    b.sphere(w / 2 - 0.18, 0.77, 0.15, 0.1, 0.1, 0.1, C.red, 8);                      // la manzana
    chair(b, 0, -0.3, 0, 0x5e3d26);
  },
});
/** Pizarra verde con marco y tizas (p.sprite = qué hay escrito). */
deco('pizarra', {
  build(b, fp) {
    const w = fp.p.w ?? 2.4, h = w * 0.42, y = fp.p.y ?? 1.45;
    b.box(0, y - h / 2 - 0.05, 0.02, w + 0.1, h + 0.1, 0.04, C.woodD, { mat: 'madera' });
    b.sprite(fp.p.sprite ?? 'pizarra_mates', 0, y, 0.043, w, h);
    b.box(0, y - h / 2 - 0.08, 0.08, w, 0.03, 0.1, C.woodD, { mat: 'madera' });
    for (let k = 0; k < 4; k++) b.box(-0.3 + k * 0.12, y - h / 2 - 0.05, 0.08, 0.07, 0.018, 0.018, [C.white, C.yellow, 0xe8a3a8, C.white][k], { ao: 0 });
    b.box(0.5, y - h / 2 - 0.05, 0.08, 0.16, 0.045, 0.06, C.wood);
  },
});
add('estanteria_juguetes', {
  build(b, fp) {
    const w = fp.lw - 0.1, z = back(fp) + 0.2, rnd = fp.rnd;
    b.box(0, 0, z - 0.18, w, 1.0, 0.03, C.white); b.box(0, 0, z, w, 0.05, 0.4, C.white); b.box(0, 0.47, z, w, 0.04, 0.4, C.white); b.box(0, 0.96, z, w, 0.05, 0.42, 0xd8b47e, { mat: 'madera' });
    const n = Math.round(w / 0.6);
    for (let k = 0; k <= n; k++) b.box(-w / 2 + (k * w) / n, 0, z, 0.04, 0.96, 0.4, C.white);
    for (let k = 0; k < n; k++) for (let r = 0; r < 2; r++) {
      const x = -w / 2 + ((k + 0.5) * w) / n, y = 0.05 + r * 0.46, c = TOYS[(rnd() * 6) | 0], t = (rnd() * 3) | 0;
      if (t === 0) b.box(x, y, z + 0.02, w / n - 0.12, 0.26, 0.34, c); else if (t === 1) b.sphere(x, y, z + 0.02, 0.3, 0.3, 0.3, c, 10); else for (let q = 0; q < 3; q++) b.box(x + (q % 2 ? 0.06 : -0.04), y + q * 0.11, z, 0.2, 0.11, 0.18, TOYS[(rnd() * 6) | 0]);
    }
    b.sphere(-w / 4, 1.0, z, 0.26, 0.24, 0.22, 0x9a6a42, 10, { mat: 'tela' }); b.sphere(-w / 4, 1.2, z + 0.02, 0.2, 0.19, 0.18, 0x9a6a42, 10, { mat: 'tela' }); for (const s of [-1, 1]) b.sphere(-w / 4 + s * 0.08, 1.34, z, 0.08, 0.08, 0.05, 0x9a6a42, 6, { mat: 'tela' }); // osito
  },
});
add('mesita_infantil', {
  build(b, fp) {
    const c = TOYS[(fp.seed >>> 5) % 6];
    b.cyl(0, 0.48, 0, 0.52, 0.52, 0.05, c, 20, { mat: 'pintura' }); for (const s of [-1, 1]) for (const t of [-1, 1]) b.cyl(s * 0.28, 0, t * 0.28, 0.03, 0.035, 0.48, C.white, 8);
    for (let k = 0; k < 4; k++) { const a = k * PI / 2 + 0.4; chair(b, Math.sin(a) * 0.7, Math.cos(a) * 0.7, a + PI, TOYS[(k + (fp.seed >>> 3)) % 6], 0.68); }
    for (let k = 0; k < 5; k++) b.box((fp.rnd() - 0.5) * 0.6, 0.53, (fp.rnd() - 0.5) * 0.6, 0.11, 0.11, 0.11, TOYS[k], { ry: fp.rnd() * 2 });
  },
});
/** Colchonetas de siesta en el suelo (guardería). */
deco('colchonetas_siesta', { build(b, fp) { for (let k = 0; k < (fp.p.n ?? 3); k++) { b.box(k * 0.8, 0, (fp.rnd() - 0.5) * 0.1, 0.62, 0.06, 1.2, TOYS[(k * 2 + 1) % 6], { mat: 'tela' }); b.box(k * 0.8, 0.06, -0.42, 0.4, 0.05, 0.24, C.white, { mat: 'tela' }); } } });

// ================================================================ COMEDOR Y CAFETERÍA

/** Mesa corrida con dos bancos y bandejas. */
add('mesa_corrida', {
  build(b, fp) {
    const w = fp.lw - 0.3, rnd = fp.rnd;
    b.box(0, 0.7, 0, w, 0.05, 0.74, 0xe8e2d2, { mat: 'plastico' }); b.box(0, 0.69, 0, w + 0.02, 0.03, 0.76, 0x2f7fc0);
    for (const s of [-1, 1]) {
      b.box(s * (w / 2 - 0.35), 0, 0, 0.07, 0.7, 0.55, C.steelD);
      b.box(0, 0.42, s * 0.68, w, 0.05, 0.3, 0x2f7fc0, { mat: 'plastico' }); for (const t of [-1, 1]) b.box(t * (w / 2 - 0.3), 0, s * 0.68, 0.05, 0.42, 0.24, C.steelD);
    }
    for (let k = 0; k < Math.round(w); k++) {
      if (rnd() < 0.3) continue;
      const x = -w / 2 + 0.5 + k, z = rnd() < 0.5 ? -0.16 : 0.16;
      b.box(x, 0.75, z, 0.42, 0.02, 0.3, 0x9aa3ad, { ry: (rnd() - 0.5) * 0.4 }); b.cyl(x - 0.06, 0.77, z, 0.1, 0.07, 0.025, C.white, 12); b.cyl(x - 0.06, 0.785, z, 0.075, 0.075, 0.012, 0x8a9a3a, 10); b.cyl(x + 0.14, 0.77, z - 0.05, 0.03, 0.026, 0.09, C.sky, 8);
    }
  },
});
add('barra_comedor', {
  build(b, fp) {
    const w = fp.lw - 0.06, z = 0.02;
    b.box(0, 0, z, w, 0.86, 0.62, C.steelL, { mat: 'metal' }); b.box(0, 0.86, z, w + 0.02, 0.05, 0.7, C.steel, { mat: 'metal' }); for (let k = 0; k < 3; k++) b.box(0, 0.8, z + 0.42 + k * 0.05, w, 0.02, 0.02, C.steelL, { ao: 0 });
    const n = Math.round(w / 0.62), F = [0x8a9a3a, 0xb5522e, 0xe0c060, 0x7a4a2a, 0xd8d0b8, 0x9a3a2a];
    for (let k = 0; k < n; k++) { const x = -w / 2 + ((k + 0.5) * w) / n; b.box(x, 0.88, z, 0.5, 0.035, 0.42, C.iron, { mat: 'metal' }); b.box(x, 0.9, z, 0.44, 0.03, 0.36, F[k % 6], { ao: 0, mat: 'ceramica' }); }
    for (const s of [-1, 1]) b.box(s * (w / 2 - 0.05), 0.9, z, 0.04, 0.5, 0.04, C.steelL); b.box(0, 1.4, z, w, 0.04, 0.42, C.steelL); b.box(0, 1.1, z + 0.22, w - 0.1, 0.28, 0.015, 0xbfe3f2, { layer: 'glass', ao: 0 }); b.box(0, 1.385, z, w - 0.3, 0.02, 0.1, 0xffd9a0, { layer: 'glow', ao: 0 });
  },
});
add('barra_cafe', {
  build(b, fp) {
    const w = fp.lw - 0.08;
    b.box(0, 0, 0, w, 1.0, 0.56, 0x6b4630, { mat: 'madera' }); for (let k = 0; k < w * 3; k++) b.box(-w / 2 + 0.16 + k / 3, 0.08, 0.285, 0.24, 0.84, 0.02, 0x7d5338, { mat: 'madera', ao: 0.05 }); b.box(0, 1.0, 0.03, w + 0.04, 0.06, 0.7, 0x2b2b30, { mat: 'ceramica' });
    b.box(-w / 2 + 0.55, 1.06, -0.05, 0.62, 0.42, 0.42, C.steelL, { mat: 'cromo' }); b.box(-w / 2 + 0.55, 1.48, -0.05, 0.64, 0.05, 0.44, C.red);
    b.box(w / 2 - 0.7, 1.06, 0.02, 0.8, 0.34, 0.4, 0xbfe3f2, { layer: 'glass', ao: 0 }); for (let k = 0; k < 4; k++) b.sphere(w / 2 - 1.0 + k * 0.2, 1.07, 0.02, 0.17, 0.09, 0.12, 0xc98a3f, 8);
    for (let k = 0; k < 3; k++) mug(b, 0.1 + k * 0.12, 1.06, 0.18, C.white);
  },
});
add('mesa_cafe', { build(b) { b.cyl(0, 0, 0, 0.2, 0.24, 0.04, C.iron, 12); b.cyl(0, 0.04, 0, 0.03, 0.03, 0.96, C.steelD, 8); b.cyl(0, 1.0, 0, 0.32, 0.32, 0.04, 0x6b4630, 16, { mat: 'madera' }); mug(b, 0.08, 1.04, 0.05, C.white); for (const s of [-1, 1]) { b.cyl(s * 0.36, 0, 0.1, 0.13, 0.15, 0.03, C.iron, 10); b.cyl(s * 0.36, 0.03, 0.1, 0.025, 0.025, 0.65, C.steelD, 8); b.cyl(s * 0.36, 0.68, 0.1, 0.15, 0.15, 0.06, C.red, 12, { mat: 'tela' }); } } });

// ================================================================ RESIDENCIA Y PABELLÓN

/** Litera (2×1): dos camas, escalerilla y colchas de colores. */
add('litera', {
  build(b, fp) {
    const L = fp.lw - 0.12, W = 0.84, c = 0x2f5fa8, q = [TOYS[(fp.seed >>> 2) % 6], TOYS[(fp.seed >>> 6) % 6]];
    for (const s of [-1, 1]) for (const t of [-1, 1]) b.box(s * (L / 2 - 0.04), 0, t * (W / 2 - 0.04), 0.07, 1.55, 0.07, c, { mat: 'pintura' });
    [0.3, 1.1].forEach((y, k) => {
      b.box(0, y, 0, L, 0.08, W, c, { mat: 'pintura' }); b.box(0, y + 0.08, 0, L - 0.12, 0.13, W - 0.1, C.white, { mat: 'tela' }); b.box(0.22, y + 0.12, 0, L - 0.6, 0.11, W - 0.06, q[k], { mat: 'tela' }); b.box(-L / 2 + 0.3, y + 0.2, 0, 0.36, 0.09, 0.5, C.white, { mat: 'tela' });
    });
    for (const s of [-1, 1]) b.box(L / 2 - 0.45 + s * 0.16, 0, W / 2 + 0.01, 0.035, 1.45, 0.035, C.steelL); for (let k = 0; k < 4; k++) b.box(L / 2 - 0.45, 0.25 + k * 0.32, W / 2 + 0.01, 0.32, 0.03, 0.035, C.steelL, { ao: 0 });
  },
});
add('mesa_estudio', { build(b, fp) { const w = fp.lw - 0.14; b.box(0, 0.7, -0.12, w, 0.04, 0.6, 0xd8b47e, { mat: 'madera' }); for (const s of [-1, 1]) b.box(s * (w / 2 - 0.04), 0, -0.12, 0.05, 0.7, 0.56, C.white); b.box(w / 2 - 0.3, 0.74, -0.25, 0.26, 0.2, 0.03, C.black); for (let k = 0; k < 6; k++) b.box(-w / 2 + 0.12 + k * 0.055, 0.74, -0.28, 0.045, 0.2 + (k % 3) * 0.03, 0.16, TOYS[k], { ao: 0 }); papers(b, 0, 0.74, -0.05, fp.rnd, 3); chair(b, 0, 0.28, PI, 0x2f5fa8); } });
add('colchonetas', { build(b, fp) { const w = fp.lw - 0.16; for (let k = 0; k < 5; k++) b.box((fp.rnd() - 0.5) * 0.08, k * 0.16, (fp.rnd() - 0.5) * 0.06, w, 0.15, fp.ld - 0.16, k % 2 ? 0x2f5fa8 : C.red, { mat: 'tela' }); } });
add('plinto', {
  build(b, fp) {
    const w = fp.lw - 0.5;
    for (let k = 0; k < 4; k++) b.box(0, k * 0.23, 0, w - k * 0.08, 0.22, 0.66 - k * 0.07, k % 2 ? C.woodL : C.wood, { mat: 'madera' });
    b.box(0, 0.92, 0, w - 0.3, 0.13, 0.42, 0x8a5e3a, { mat: 'tela' });
    b.sphere(w / 2 + 0.05, 0, 0.3, 0.26, 0.26, 0.26, 0xd9732e, 12, { mat: 'mate' });
  },
});
add('carro_balones', {
  build(b, fp) {
    for (const s of [-1, 1]) for (const t of [-1, 1]) b.box(s * 0.36, 0.06, t * 0.3, 0.03, 0.85, 0.03, C.steelD);
    for (const y of [0.12, 0.5, 0.88]) for (const s of [-1, 1]) { b.box(0, y, s * 0.3, 0.74, 0.025, 0.025, C.steelD, { ao: 0 }); b.box(s * 0.36, y, 0, 0.025, 0.025, 0.62, C.steelD, { ao: 0 }); }
    const c = [0xd9732e, C.white, 0xd9732e, 0xeab43c, C.white, 0x2f7fc0];
    for (let k = 0; k < 12; k++) b.sphere(-0.24 + (k % 3) * 0.24, 0.14 + (k >= 6 ? 0.38 : 0), k % 6 < 3 ? -0.13 : 0.13, 0.24, 0.24, 0.24, c[(k + fp.seed) % 6 | 0], 12, { mat: 'mate' });
  },
});
/** Espalderas de madera (p.w ancho). */
deco('espalderas', { build(b, fp) { const w = fp.p.w ?? 1.6, n = Math.round(w / 0.8); for (let k = 0; k <= n; k++) b.box(-w / 2 + (k * w) / n, 0.05, 0.08, 0.05, 2.2, 0.12, C.wood, { mat: 'madera' }); for (let k = 0; k < 13; k++) b.box(0, 0.2 + k * 0.16, 0.13, w, 0.035, 0.035, C.woodL, { mat: 'madera', ao: 0 }); } });
/** Mural o cartel grande sin marco, pintado en el muro. */
deco('mural', { build(b, fp) { b.sprite(fp.p.sprite, 0, fp.p.y ?? 1.25, 0.012, fp.p.w, fp.p.h); } });
