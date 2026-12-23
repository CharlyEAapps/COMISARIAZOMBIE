import { B, smooth, clamp } from './Rig.js';
import { WALK, RUN, walk, quad, quadStride, TAU } from './Gait.js';
import { fallCurve } from '../BlockyCharacter.js';

// Animación de los zombis: funciones puras que rellenan una Pose (gfx/Rig) a partir del estado.
// `s` = { c (ciclo de zancada), len (metros por ciclo), v (velocidad, espacio del modelo),
//         amp 0..1 (parado → andando), atk 0..1 (preparación), hit 1..0 (tras el golpe), side ±1
//         (mano que golpea), seed 0..1, t (tiempo), stun, cast, spit 0..1 }
const { sin, cos, PI, max, min, floor, abs } = Math;
const mix = (a, b, t) => a + (b - a) * t;
/** Vaivén irregular y suave (−1..1): suma de ondas que no se repiten a la vista. */
const wob = (t, k) => sin(t * 1.0 + k * 17) * 0.5 + sin(t * 1.73 + k * 31) * 0.3 + sin(t * 2.91 + k * 7) * 0.2;

/** Brazo: hombro (x adelante si < 0, z abre), codo y muñeca. */
function arm(P, left, x, z, elbow, wrist = -0.25, y = 0) {
  const u = left ? B.uaL : B.uaR, s = left ? 1 : -1;
  P.set(u, x, y * s, z * s); P.set(u + 1, elbow); P.set(u + 2, wrist);
}
/** Lleva un brazo (peso k) hacia una postura. */
function armTo(P, left, k, x, z, elbow, wrist, y = 0) {
  const u = left ? B.uaL : B.uaR, s = left ? 1 : -1, r = P.r, o = u * 3;
  r[o] = mix(r[o], x, k); r[o + 1] = mix(r[o + 1], y * s, k); r[o + 2] = mix(r[o + 2], z * s, k); r[o + 3] = mix(r[o + 3], elbow, k); r[o + 6] = mix(r[o + 6], wrist, k);
}
/**
 * Zarpazo con todo el cuerpo: carga el brazo atrás girando el tronco, se lanza con la cadera y el
 * brazo barre en diagonal mientras el otro agarra; luego se recupera.
 */
function claw(P, s, k = 1, both = 0) {
  if (s.atk <= 0 && s.hit <= 0) return;
  const u = s.hit > 0 ? 1 - s.hit : 0, w = s.hit > 0 ? 1 - smooth(0, 0.3, u) : smooth(0, 0.85, s.atk), f = s.hit > 0 ? smooth(0, 0.3, u) * (1 - smooth(0.4, 1, u)) : 0;
  const L = s.side > 0, sd = L ? -1 : 1; // L: brazo que apoya = izquierdo
  armTo(P, !L, w, -2.35, 0.55, -1.45, -0.6); armTo(P, !L, f, -0.85, -0.25, -0.3, 0.35, 0.5);
  if (both) { armTo(P, L, w, -2.35, 0.45, -1.3, -0.6); armTo(P, L, f, -0.8, -0.2, -0.3, 0.35, 0.4); } else { armTo(P, L, w, -1.35, 0.2, -0.7, -0.5); armTo(P, L, f, -0.5, 0.35, -1.2, -0.5); }
  const tw = sd * (1 - both * 0.8) * k;
  P.add(B.hips, 0, tw * (0.14 * w - 0.16 * f)); P.add(B.spine, -0.16 * w * k + 0.26 * f * k, tw * (0.24 * w - 0.32 * f)); P.add(B.chest, -0.14 * w * k + 0.24 * f * k, tw * (0.30 * w - 0.36 * f));
  P.add(B.head, 0.12 * w - 0.32 * f, -tw * (0.4 * w - 0.45 * f)); P.add(B.jaw, 0.2 * w + 0.45 * f);
  P.dz += -0.07 * w + 0.15 * f; P.lift -= 0.03 * w + 0.05 * f;
}

const g = (o) => ({ ...WALK, ...o });
const G = {
  shamble: g({ d: 0.66, h: 0.02, heel: 0.12, toe: 0.55, wide: 0.0, out: 0.16, bob: 0.008, sway: 0.05, twist: 0.1, tilt: 0.075, crouch: 0.03 }),
  run: { ...RUN, d: 0.36, h: 0.2, toe: 0.9, fold: 0.6, twist: 0.26, crouch: 0.06, sway: 0.02, out: 0.12 },
  brute: g({ d: 0.68, h: 0.045, heel: 0.2, toe: 0.45, wide: 0.05, out: 0.28, sway: 0.075, tilt: 0.07, twist: 0.16, crouch: 0.055, bob: 0.018, stand: 0.05 }),
  bloat: g({ d: 0.68, h: 0.04, heel: 0.1, toe: 0.35, wide: 0.055, out: 0.42, sway: 0.085, tilt: 0.12, twist: 0.2, crouch: 0.02, bob: 0.02, stand: 0.03 }),
  spit: g({ d: 0.64, h: 0.06, heel: 0.05, toe: 0.8, fold: 0.3, out: 0.12, sway: 0.035, crouch: 0.09, twist: 0.1 }),
  riot: g({ d: 0.66, h: 0.03, heel: 0.2, toe: 0.45, wide: 0.05, out: 0.3, sway: 0.04, twist: 0.05, crouch: 0.09, stand: 0.14 }),
  boss: g({ d: 0.63, h: 0.04, heel: 0.42, toe: 0.7, wide: 0.02, out: 0.24, sway: 0.05, twist: 0.13, crouch: 0.0 }),
  scream: g({ d: 0.66, h: 0.015, heel: 0.05, toe: 0.4, wide: -0.03, out: 0.05, sway: 0.04, tilt: 0.09, crouch: 0.02 }),
  medic: g({ d: 0.64, h: 0.025, heel: 0.2, toe: 0.6, sway: 0.04, tilt: 0.09, twist: 0.13, crouch: 0.02 }),
};
// Variantes de cojera del caminante (el parámetro `lame` cambia según el individuo).
const SHAMBLE = [G.shamble, { ...G.shamble, lame: 1 }, { ...G.shamble, lame: -1 }, { ...G.shamble, wide: 0.05, sway: 0.075, d: 0.7, out: 0.3 }];

/** Zancada (metros por ciclo, espacio del modelo) según el estilo y la velocidad. */
const LEN = { shamble: [0.55, 0.36], run: [0.85, 0.42], brute: [0.62, 0.45], bloat: [0.42, 0.34], spit: [0.5, 0.36], riot: [0.5, 0.42], boss: [0.75, 0.42], scream: [0.42, 0.34], medic: [0.55, 0.38], crawl: [0.72, 0.08] };
export function strideOf(style, v) { if (style === 'dog') return quadStride(v); const l = LEN[style] ?? LEN.shamble; return l[0] + l[1] * v; }

const STYLE = {
  /** Caminante: cojea o va dando tumbos, el tronco llega tarde y cada uno lleva los brazos a su manera. */
  shamble(P, s) {
    const kind = floor(s.seed * 3.999), O = SHAMBLE[kind], c = s.c, a = s.amp;
    walk(P, c, s.len, a, O);
    const st = cos(TAU * (c - 0.33 - 0.09)), fw = cos(TAU * (c - 0.1)), w1 = wob(s.t * 0.8, s.seed), w2 = wob(s.t * 0.6, s.seed + 0.4);
    // El tronco cuelga: se vence hacia el lado de apoyo con retraso y da cabezadas en cada paso.
    P.add(B.spine, 0.16 + s.seed * 0.1 + 0.05 * w1 + O.lame * 0, 0, st * 0.07 * a + w2 * 0.05); P.add(B.chest, 0.16 + 0.05 * cos(2 * TAU * (c - 0.12)) * a, 0.1 * w2, st * 0.06 * a);
    if (O.lame) { const dip = max(0, cos(TAU * (c - 0.33 + (O.lame > 0 ? 0 : 0.5)))); P.add(B.spine, 0.10 * dip * a, 0, -O.lame * 0.10 * dip * a); }
    P.set(B.head, -0.12 + 0.09 * cos(2 * TAU * (c - 0.22)) * a + w1 * 0.1, (s.seed - 0.5) * 0.4 + w2 * 0.25, (s.seed * 7 % 1 - 0.5) * 0.6 - st * 0.12 * a);
    P.set(B.jaw, 0.16 + 0.08 * w1 + 0.04 * cos(2 * TAU * c) * a);
    const k = floor(s.seed * 7.99) % 4, hang = (l) => { const q = l ? 1 : -1; arm(P, l, 0.02 + q * fw * 0.24 * a - 0.1 * w1, 0.1 + 0.04 * w2 + 0.05 * q * st * a, -0.22 - 0.12 * max(0, -q * fw) * a, -0.1); };
    const reach = (l) => { const q = l ? 1 : -1; arm(P, l, -1.18 + q * fw * 0.10 * a + 0.12 * wob(s.t, s.seed + q), 0.08 + 0.05 * w2, -0.42 + 0.12 * wob(s.t * 1.2, s.seed - q), 0.45 + 0.2 * w1, -0.1); };
    if (k === 0) { reach(true); reach(false); } else if (k === 1) { reach(true); hang(false); } else if (k === 2) { hang(true); reach(false); } else { hang(true); hang(false); }
    claw(P, s);
  },
  /** Corredor: esprint desbocado, tronco volcado y brazos que no terminan de coordinarse. */
  run(P, s) {
    const c = s.c, a = s.amp, fw = cos(TAU * (c - 0.04));
    walk(P, c, s.len, a, G.run);
    P.add(B.hips, 0.10 * a); P.add(B.spine, 0.16 * a + 0.08, 0, 0.04 * wob(s.t * 2, s.seed)); P.add(B.chest, 0.14 + 0.05 * cos(2 * TAU * (c - 0.1)) * a);
    P.set(B.head, -0.36 - 0.05 * cos(2 * TAU * (c - 0.15)) * a, 0.1 * wob(s.t * 2.3, s.seed), 0.08 * fw * a); P.set(B.jaw, 0.4 + 0.08 * cos(2 * TAU * c) * a);
    const loose = s.seed > 0.5;
    for (const l of [true, false]) { const q = (l ? 1 : -1) * fw * a; if (loose && l === (s.seed > 0.75)) arm(P, l, -1.0 + q * 0.35, 0.3, -0.75 + q * 0.2, 0.3); else arm(P, l, -0.15 + q * 0.95, 0.16 + 0.1 * max(0, q), -1.25 + 0.4 * max(0, q), -0.3); }
    if (a < 1) { armTo(P, true, 1 - a, -0.7, 0.25, -1.0, -0.4); armTo(P, false, 1 - a, -0.8, 0.25, -1.1, -0.4); }
    claw(P, s, 1.1);
  },
  /** Bruto: pesado, balancea los hombros y clava cada pisada. */
  brute(P, s) {
    const c = s.c, a = s.amp, fw = cos(TAU * (c - 0.07)), stomp = cos(2 * TAU * (c - 0.08));
    walk(P, c, s.len, a, G.brute);
    P.lift -= 0.018 * max(0, stomp) * a;
    P.add(B.spine, 0.2, 0.08 * fw * a, 0); P.add(B.chest, 0.16 + 0.045 * stomp * a, 0.10 * fw * a); P.set(B.head, -0.3 - 0.06 * stomp * a, -0.12 * fw * a + 0.12 * wob(s.t * 0.7, s.seed));
    for (const l of [true, false]) { const q = (l ? 1 : -1) * fw * a; arm(P, l, -0.18 + q * 0.36, 0.36 + 0.05 * stomp * a, -0.55 + 0.2 * q, -0.3, 0.1); }
    claw(P, s, 1.15, s.seed > 0.4 ? 1 : 0);
  },
  /** Hinchado: anda como un pato y la barriga tira de él. */
  bloat(P, s) {
    const c = s.c, a = s.amp, st = cos(TAU * (c - 0.42)), fw = cos(TAU * (c - 0.06));
    walk(P, c, s.len, a, G.bloat);
    P.add(B.spine, -0.14 + 0.04 * cos(2 * TAU * (c - 0.15)) * a, 0, st * 0.05 * a); P.set(B.head, 0.12, 0.1 * wob(s.t, s.seed), -st * 0.14 * a); P.set(B.jaw, 0.2 + 0.06 * wob(s.t * 2, s.seed));
    const q = s.atk > 0 ? sin(s.t * 46) * 0.12 * s.atk : 0;
    arm(P, true, -0.2 + fw * 0.22 * a + q, 0.6 + 0.06 * st * a + s.atk * 0.8, -0.5, 0.2); arm(P, false, -0.2 - fw * 0.22 * a - q, 0.6 - 0.06 * st * a + s.atk * 0.8, -0.5, 0.2);
    P.add(B.chest, -0.3 * s.atk, q); P.add(B.head, -0.5 * s.atk);
  },
  /** Escupidor: agazapado, a pasitos altos y con la cabeza inquieta. */
  spit(P, s) {
    const c = s.c, a = s.amp, fw = cos(TAU * (c - 0.05));
    walk(P, c, s.len, a, G.spit);
    P.add(B.hips, 0.12); P.add(B.spine, 0.28, 0, 0.05 * wob(s.t, s.seed)); P.add(B.chest, 0.28 + 0.04 * cos(2 * TAU * (c - 0.1)) * a); P.set(B.head, -0.5 + 0.08 * wob(s.t * 1.5, s.seed), 0.32 * wob(s.t * 1.2, s.seed + 0.3), 0.14 * wob(s.t * 0.9, s.seed)); P.set(B.jaw, 0.24 + 0.1 * wob(s.t * 2.6, s.seed));
    arm(P, true, -0.55 + fw * 0.2 * a, 0.22, -1.45, 0.5); arm(P, false, -0.55 - fw * 0.2 * a, 0.22, -1.45, 0.5);
    if (s.spit > 0) {
      // Toma aire echándose atrás y suelta el escupitajo de golpe con el cuerpo.
      const k = smooth(0, 0.7, s.spit) * (1 - smooth(0.88, 1, s.spit)), f = smooth(0.88, 1, s.spit);
      P.add(B.spine, -0.55 * k + 0.12 * f); P.add(B.chest, -0.42 * k + 0.15 * f); P.add(B.head, -0.3 * k + 0.1 * f); P.add(B.jaw, 0.15 * k + 0.7 * f); P.dz += -0.08 * k + 0.08 * f;
      armTo(P, true, max(k, f), 0.35, 0.55, -1.0, 0.3); armTo(P, false, max(k, f), 0.35, 0.55, -1.0, 0.3);
    }
    claw(P, s);
  },
  /** Antidisturbios: guardia baja, escudo al frente; la porra sube por detrás del hombro y cae. */
  riot(P, s) {
    const c = s.c, a = s.amp, u = s.hit > 0 ? 1 - s.hit : 0, w = s.hit > 0 ? 1 - smooth(0, 0.3, u) : smooth(0, 0.85, s.atk), f = s.hit > 0 ? smooth(0, 0.3, u) * (1 - smooth(0.45, 1, u)) : 0, bounce = cos(2 * TAU * (c - 0.1)) * a;
    walk(P, c, s.len, a, G.riot);
    P.add(B.spine, 0.12, -0.25); P.add(B.chest, 0.1 + 0.03 * bounce, -0.15); P.set(B.head, -0.14, 0.4 + 0.08 * wob(s.t, s.seed));
    arm(P, true, -0.95 + 0.04 * bounce + 0.12 * f, -0.1 + 0.25 * w, -0.75, 0, 0.25);
    arm(P, false, -0.6 + 0.12 * cos(TAU * c) * a, 0.25, -1.35, -0.1); armTo(P, false, w, -2.6, 0.45, -1.35, -0.45); armTo(P, false, f, -0.7, -0.15, -0.2, 0.3, 0.3);
    P.add(B.spine, -0.08 * w + 0.18 * f, -0.2 * w + 0.3 * f); P.add(B.chest, -0.12 * w + 0.22 * f, -0.3 * w + 0.4 * f); P.add(B.head, 0, 0.4 * w - 0.5 * f); P.dz += -0.06 * w + 0.13 * f;
  },
  /** Comisario: marcha de desfile, tieso y con la barbilla alta. */
  boss(P, s) {
    const c = s.c, a = s.amp, fw = cos(TAU * (c - 0.04));
    walk(P, c, s.len, a, G.boss);
    P.add(B.spine, 0.03, 0, 0.02 * wob(s.t, s.seed)); P.add(B.chest, -0.03); P.set(B.head, -0.08 + 0.03 * cos(2 * TAU * (c - 0.15)) * a, 0.22 * wob(s.t * 0.7, s.seed)); P.set(B.jaw, 0.1);
    arm(P, true, 0.05 + fw * 0.42 * a, 0.16, -0.3 - 0.2 * max(0, -fw) * a, -0.1); arm(P, false, -0.75 - fw * 0.16 * a, 0.2, -0.95, 0);
    s.side = 1; claw(P, s, 1.05);
    if (s.cast > 0) { const k = smooth(0, 0.5, s.cast); armTo(P, false, k, -2.9, 0.15, -0.15, 0.1); armTo(P, true, k, -0.5, 0.6, -1.7, -0.2); P.add(B.chest, -0.25 * k); P.add(B.head, -0.3 * k); P.set(B.jaw, 0.1 + 0.4 * k + sin(s.t * 30) * 0.06 * k); }
  },
  /** Vecina: arrastra las zapatillas, encogida y con tics; para gritar se arquea entera. */
  scream(P, s) {
    const c = s.c, a = s.amp, fw = cos(TAU * (c - 0.06)), tic = max(0, wob(s.t * 3.1, s.seed) - 0.55) * 1.6;
    walk(P, c, s.len, a, G.scream);
    P.add(B.spine, 0.18); P.add(B.chest, 0.14 + 0.04 * cos(2 * TAU * (c - 0.12)) * a); P.set(B.head, -0.14 + tic * 0.2, 0.3 * wob(s.t * 1.3, s.seed), 0.12 + tic * 0.5); P.set(B.jaw, 0.16 + tic * 0.4);
    arm(P, true, -0.6 + fw * 0.1 * a, 0.28, -1.8, 0.5); arm(P, false, -0.85 - fw * 0.12 * a + tic * 0.3, 0.18, -1.2 + 0.2 * wob(s.t * 1.7, s.seed), 0.5);
    claw(P, s);
    if (s.cast > 0) {
      const k = smooth(0, 0.35, s.cast), q = sin(s.t * 48) * 0.035 * k, r = P.r, to = (b, x, y, z) => { const o = b * 3; r[o] = mix(r[o], x, k); r[o + 1] = mix(r[o + 1], y, k); r[o + 2] = mix(r[o + 2], z, k); };
      to(B.spine, -0.28, 0, 0); to(B.chest, -0.3, q, 0); to(B.head, -0.45, q * 2, q); to(B.jaw, 0.85 + q, 0, 0); P.lift -= 0.05 * k; P.dz += 0.05 * k;
      armTo(P, true, k, 0.4, 0.75, -0.75, -0.5); armTo(P, false, k, 0.4, 0.75, -0.75, -0.5);
    }
  },
  medic(P, s) {
    const c = s.c, a = s.amp, fw = cos(TAU * (c - 0.07)), st = cos(TAU * (c - 0.4));
    walk(P, c, s.len, a, G.medic);
    P.add(B.spine, 0.12 + 0.04 * wob(s.t, s.seed), 0, st * 0.05 * a); P.add(B.chest, 0.1); P.set(B.head, 0.02 + 0.06 * cos(2 * TAU * (c - 0.2)) * a, 0.25 * wob(s.t * 1.1, s.seed), 0.2 - st * 0.1 * a); P.set(B.jaw, 0.12);
    arm(P, true, -1.05 + fw * 0.12 * a + 0.1 * wob(s.t, s.seed), 0.08, -0.5, 0.4); arm(P, false, 0.02 - fw * 0.32 * a, 0.12, -0.2 - 0.15 * max(0, fw) * a, 0);
    claw(P, s);
    if (s.cast > 0) { const k = smooth(0, 0.4, s.cast); armTo(P, true, k, -2.4, 0.35, -0.55, -0.3); armTo(P, false, k, -2.4, 0.35, -0.55, -0.3); P.add(B.head, -0.35 * k); P.add(B.chest, -0.15 * k); }
  },
  /** Se arrastra boca abajo: planta una mano, tira de todo el cuerpo hacia ella y alarga la otra. */
  crawl(P, s) {
    const c = s.c, a = s.amp, fw = cos(TAU * c), pull = cos(2 * TAU * (c - 0.12)), u = s.hit > 0 ? 1 - s.hit : 0, w = s.hit > 0 ? 1 - smooth(0, 0.3, u) : smooth(0, 0.85, s.atk), f = s.hit > 0 ? smooth(0, 0.3, u) * (1 - smooth(0.5, 1, u)) : 0;
    P.ground = 0; P.lift = -0.825 + 0.012 * pull * a; P.dz = 0.03 * pull * a - 0.05 * w + 0.1 * f;
    P.set(B.hips, 1.44, 0, 0.10 * fw * a); P.set(B.spine, -0.12 - 0.05 * pull * a, 0, -0.13 * fw * a); P.set(B.chest, -0.22 - 0.05 * pull * a - 0.3 * w, 0.10 * fw * a, -0.13 * fw * a);
    P.set(B.head, -0.95 + 0.08 * pull * a - 0.2 * w, 0.2 * wob(s.t * 1.2, s.seed), 0.15 * fw * a + 0.1 * wob(s.t, s.seed)); P.set(B.jaw, 0.25 + 0.06 * wob(s.t * 2, s.seed) + 0.5 * max(w, f));
    P.set(B.thL, 0.08 + 0.06 * fw * a, 0, 0.05 + 0.10 * fw * a); P.set(B.thR, 0.08 - 0.06 * fw * a, 0, -0.05 + 0.10 * fw * a);
    // Manos plantadas en el suelo: el apoyo retrocede lo que avanza el cuerpo.
    for (let i = 0; i < 2; i++) {
      const q = i ? -1 : 1, d = 0.6, A = s.len * d / 2, h = c + (i ? 0.5 : 0), k = h - floor(h), sw = k < d ? 0 : (k - d) / (1 - d), e = smooth(0, 1, sw), z = k < d ? A * (1 - 2 * k / d) : A * (2 * e - 1);
      const o = i * 4, H = P.hand, strike = i ? s.side > 0 : s.side < 0;
      H[o] = 1; H[o + 1] = q * (0.27 + 0.09 * sin(PI * sw) * a); H[o + 2] = 0.06 + 0.13 * sin(PI * sw) * a; H[o + 3] = 0.80 + z * a;
      if (strike && (w > 0 || f > 0)) { H[o + 1] += q * (0.05 * w - 0.17 * f); H[o + 2] += 0.42 * w + 0.12 * f; H[o + 3] += -0.12 * w + 0.22 * f; }
    }
  },
  dog(P, s) {
    const c = s.c, a = s.amp, g2 = smooth(2, 3, s.v), w = s.hit > 0 ? 0 : smooth(0, 0.85, s.atk), h = s.hit > 0 ? sin(PI * min(1, (1 - s.hit) * 1.15)) : 0;
    quad(P, c, s.v, a);
    const pant = sin(s.t * 11 + s.seed * 5);
    P.set(B.extra, -0.25 - 0.55 * g2 * a + 0.16 * cos(TAU * (c - 0.2)) * a, 0.22 * wob(s.t * 2, s.seed) + 0.18 * cos(TAU * c) * a * (1 - g2));
    // Acecha con la cabeza baja; al galope la estira hacia delante.
    P.add(B.head, 0.22 - 0.1 * g2 * a, 0.35 * wob(s.t * 0.9, s.seed) * (1 - a)); P.add(B.chest, 0.05 * (1 - a) + 0.008 * pant * (1 - a)); P.set(B.jaw, 0.2 + 0.08 * pant);
    if (w > 0) { P.lift -= 0.10 * w; P.dz -= 0.07 * w; P.add(B.hips, 0.05 * w); P.add(B.chest, 0.12 * w); P.add(B.head, -0.25 * w); P.set(B.jaw, 0.25 + 0.2 * w); }
    if (h > 0) { // salto a morder: despega de atrás, muerde arriba y cae
      P.air += 0.17 * h; P.add(B.hips, -0.36 * h); P.add(B.chest, 0.08 * h); P.add(B.head, -0.15 * h); P.set(B.jaw, 0.95 * sin(PI * min(1, h * 1.2)));
      for (let i = 0; i < 4; i++) { const o = i * 8, k = h; P.ft[o + 2] = mix(P.ft[o + 2], i > 1 ? 0.16 : 0.02, k); P.ft[o + 3] = mix(P.ft[o + 3], i > 1 ? 0.16 : -0.14, k); P.ft[o + 4] = mix(P.ft[o + 4], i > 1 ? 0.7 : 0.9, k); }
    }
  },
};

/** Rellena la pose según el estilo del tipo (zombies.json → "anim"). */
export function zombiePose(P, style, s) {
  P.clear();
  (STYLE[style] ?? STYLE.shamble)(P, s);
  if (s.stun > 0) {
    const q = sin(s.t * 60 + s.seed * 9), r = sin(s.t * 47 + s.seed * 4);
    P.add(B.spine, q * 0.06); P.add(B.head, r * 0.14, q * 0.12); P.add(B.uaL, r * 0.12); P.add(B.uaR, q * 0.12); P.add(B.chest, 0, r * 0.07); P.lift -= 0.04;
  }
}

/** Impacto: el tronco cede hacia donde empuja (f delante, r izquierda) y la cadera se desplaza sobre los pies. */
export function flinch(P, k, f, r, style) {
  if (k <= 0) return;
  if (style === 'dog') { P.add(B.chest, f * k * 0.2, r * k * 0.3); P.add(B.head, -f * k * 0.3, r * k * 0.4, r * k * 0.3); P.dx += r * k * 0.08; P.dz += f * k * 0.08; P.lift -= k * 0.05; return; }
  if (style === 'crawl') { P.add(B.head, -f * k * 0.3, r * k * 0.3, r * k * 0.3); P.add(B.chest, 0, 0, -r * k * 0.25); return; }
  P.dx += r * k * 0.09; P.dz += f * k * 0.10; P.lift -= k * 0.045;
  P.add(B.spine, f * k * 0.30, r * k * 0.35, -r * k * 0.22); P.add(B.chest, f * k * 0.34, r * k * 0.45, -r * k * 0.22);
  P.add(B.head, -f * k * 0.55, -r * k * 0.3, r * k * 0.35); P.add(B.uaL, -k * 0.35 * abs(f), 0, k * 0.45); P.add(B.uaR, -k * 0.35 * abs(f), 0, -k * 0.45);
}

/**
 * Caída sin vida, t 0..1: primero ceden las rodillas, luego el cuerpo se vence hacia `fallYaw` y al
 * tocar el suelo queda desmadejado (cada uno a su manera, según `seed`).
 */
export function collapse(P, t, seed, style, yaw, fallYaw, scale) {
  const m = (b, x, y, z, k) => { const o = b * 3, r = P.r; r[o] = mix(r[o], x, k); r[o + 1] = mix(r[o + 1], y, k); r[o + 2] = mix(r[o + 2], z, k); };
  const F = P.ft, foot = (i, dx, dy, dz, p, y, k) => { const o = i * 8; F[o] = 1; F[o + 1] = mix(F[o + 1], dx, k); F[o + 2] = mix(F[o + 2], dy, k); F[o + 3] = mix(F[o + 3], dz, k); F[o + 4] = mix(F[o + 4], p, k); F[o + 5] = mix(F[o + 5], y, k); };
  const buckle = smooth(0, 0.4, t), q = fallCurve(clamp((t - 0.14) / 0.86, 0, 1)), qi = q * q;
  P.ground = 0;
  if (style === 'crawl') { m(B.spine, 0.08, 0, 0, t); m(B.chest, 0.05, 0, 0, t); m(B.head, -0.15, 0.6, 0.3, smooth(0.1, 0.7, t)); P.hand[2] = mix(P.hand[2], 0.04, buckle); P.hand[6] = mix(P.hand[6], 0.04, buckle); P.y = -0.03 * q; return; }
  if (style === 'dog') {
    const side = seed > 0.5 ? 1 : -1;
    P.lift -= 0.16 * buckle * (1 - q); P.air = 0;
    P.fallYaw = yaw + side * PI / 2; P.fall = q * 1.5; P.y = q * 0.10 * scale; // de lado, con las patas estiradas
    foot(0, 0, 0.05, -0.14 - seed * 0.08, 0.6, 0, q); foot(1, 0, 0.09, 0.02, 0.6, 0, q); foot(2, 0, 0.06, 0.16, 0.5, 0, q); foot(3, 0, 0.12, 0.04 + seed * 0.08, 0.7, 0, q);
    m(B.head, 0.25, side * 0.25, 0, q); m(B.jaw, 0.45, 0, 0, q); m(B.hips, 0, 0, 0, q); m(B.spine, 0.05, 0, 0, q); m(B.chest, 0.08, 0, 0, q); m(B.extra, -0.3, 0.2 * side, 0, q);
    return;
  }
  const back = -cos(fallYaw - yaw), sq = seed * 2 - 1, up = max(0, back); // 1 = de espaldas, −1 = de bruces
  P.lift -= 0.30 * buckle * (1 - qi); P.dz += (back > 0 ? -0.10 : 0.10) * buckle * (1 - q);
  P.add(B.spine, (back > 0 ? 0.18 : 0.40) * buckle * (1 - q)); P.add(B.head, (back > 0 ? 0.35 : 0.45) * buckle * (1 - q));
  // Los brazos se quedan atrás durante la caída y rebotan al llegar.
  const lag = sin(PI * q) * 0.7;
  P.fallYaw = fallYaw; P.fall = q * PI / 2; P.y = q * 0.125 * scale;
  foot(0, 0.05 + seed * 0.12, up * seed * 0.34 + 0.01, 0.02, 0.5 - up * seed * 0.5, 0.35, q); foot(1, -0.05 - (1 - seed) * 0.12, up * (1 - seed) * 0.34 + 0.01, 0.02, 0.5 - up * (1 - seed) * 0.5, 0.35, q);
  m(B.uaL, (back > 0 ? 0 : -0.5) + sq * 0.7 - lag, 0, 0.8 + seed * 0.5, q); m(B.uaR, (back > 0 ? 0 : -0.4) - sq * 0.7 - lag, 0, -0.8 - (1 - seed) * 0.5, q); m(B.faL, -0.4 - seed * 0.7, 0, 0, q); m(B.faR, -1.0 + seed * 0.7, 0, 0, q); m(B.haL, -0.1, 0, 0, q); m(B.haR, -0.1, 0, 0, q);
  m(B.hips, 0, sq * 0.10, 0, q); m(B.spine, 0.02, sq * 0.14, sq * 0.12, q); m(B.chest, -0.04, sq * 0.14, 0, q); m(B.head, 0.05, sq * 0.9, sq * 0.25, q); m(B.jaw, 0.35, 0, 0, q);
}
