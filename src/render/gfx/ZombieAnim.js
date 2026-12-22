import { B, gait, trot, smooth } from './Rig.js';

// Animación de los zombis: funciones puras que rellenan una Pose (gfx/Rig) a partir del estado.
// `s` = { v 0..1 (marcha), ph (fase), atk 0..1 (preparación), hit 0..1 (golpe recién dado),
//         seed 0..1, t (tiempo), stun 0..1, cast 0..1 (grito, cura…), spit 0..1, lean }
const { sin, cos, PI, max, min, floor, abs } = Math;
const mix = (a, b, t) => a + (b - a) * t;

/** Brazo: hombro (x adelante si < 0, z abre), codo y muñeca. */
function arm(P, left, x, z, elbow, wrist = -0.25, y = 0) {
  const u = left ? B.uaL : B.uaR, s = left ? 1 : -1;
  P.set(u, x, y * s, z * s); P.set(u + 1, elbow); P.set(u + 2, wrist);
}
/** Zarpazo: los brazos suben al cargar y bajan de golpe. */
function claw(P, s, reach = 1) {
  const a = smooth(0, 0.9, s.atk), h = s.hit;
  if (a <= 0 && h <= 0) return;
  for (const l of [true, false]) {
    const u = l ? B.uaL : B.uaR, o = u * 3, k = max(a, h);
    const up = -2.75 + (l ? 0.15 : 0), dn = -0.75, x = h > 0 ? mix(P.r[o], mix(dn, up, h * h), k) : mix(P.r[o], up, a);
    P.r[o] = x; P.r[(u + 1) * 3] = mix(P.r[(u + 1) * 3], h > 0 ? -0.25 : -0.9, k); P.r[(u + 2) * 3] = mix(P.r[(u + 2) * 3], h > 0 ? 0.3 : -0.5, k);
  }
  P.add(B.spine, (-0.28 * a + 0.38 * h) * reach); P.add(B.chest, (-0.22 * a + 0.34 * h) * reach); P.add(B.head, 0.2 * a - 0.4 * h);
  P.add(B.jaw, 0.3 * a);
}

const STYLE = {
  /** Caminante: arrastra una pierna, se tambalea y cada uno lleva los brazos a su manera. */
  shamble(P, s) {
    const ph = s.ph, lame = s.seed > 0.5 ? 1 : 0;
    gait(P, ph, s.v * 0.78, 0, 1, 0, 0.05);
    P.r[(lame ? B.shR : B.shL) * 3] *= 0.45; P.add(lame ? B.thR : B.thL, 0.08, lame ? -0.25 : 0.25);
    const sway = sin(ph + lame * PI) * 0.09 * s.v + sin(s.t * 0.9 + s.seed * 9) * 0.03;
    P.add(B.hips, 0, 0, sway); P.add(B.spine, 0.15 + s.seed * 0.1, 0, -sway * 1.5); P.add(B.chest, 0.14, sin(ph) * 0.1);
    P.set(B.head, -0.08 + sin(s.t * 1.7 + s.seed * 20) * 0.06, (s.seed - 0.5) * 0.4, (s.seed * 7 % 1 - 0.5) * 0.65 + sin(ph * 0.5) * 0.08);
    P.set(B.jaw, 0.14 + 0.1 * sin(s.t * 2.3 + s.seed * 30));
    const k = floor(s.seed * 4), sw = sin(ph) * 0.13;
    const fwd = (l) => arm(P, l, -1.28 + (l ? sw : -sw), 0.06, -0.32, -0.35);
    const low = (l) => arm(P, l, -0.35 + (l ? -sw : sw) * 1.6, 0.12, -0.38, -0.2);
    if (k === 0) { fwd(true); fwd(false); } else if (k === 1) { fwd(true); low(false); } else if (k === 2) { low(true); fwd(false); } else { arm(P, true, -0.8 + sw, 0.15, -1.1, -0.7); arm(P, false, -0.8 - sw, 0.15, -1.1, -0.7); }
    claw(P, s);
  },
  run(P, s) {
    const ph = s.ph * 0.86;
    gait(P, ph, s.v, 0.85, 1, 0, 0.04);
    P.add(B.spine, 0.26 * s.v + 0.08); P.add(B.chest, 0.16); P.set(B.head, -0.34, 0, sin(ph * 2) * 0.06); P.set(B.jaw, 0.4);
    const sw = sin(ph) * 0.85 * s.v;
    arm(P, true, -0.75 + sw, 0.12, -1.35, -0.4); arm(P, false, -0.75 - sw, 0.12, -1.35, -0.4);
    claw(P, s);
  },
  brute(P, s) {
    const ph = s.ph * 0.9;
    gait(P, ph, s.v * 0.85, 0, 1, 0, 0.12);
    P.add(B.thL, 0, 0.25, 0.1); P.add(B.thR, 0, -0.25, -0.1);
    P.add(B.hips, 0, 0, sin(ph) * 0.09 * s.v); P.add(B.spine, 0.24, sin(ph) * 0.14 * s.v, -sin(ph) * 0.05); P.add(B.chest, 0.16); P.set(B.head, -0.32);
    arm(P, true, -0.3 - sin(ph) * 0.4 * s.v, 0.38, -0.5, -0.3); arm(P, false, -0.3 + sin(ph) * 0.4 * s.v, 0.38, -0.5, -0.3);
    claw(P, s, 1.35);
  },
  bloat(P, s) {
    const ph = s.ph * 1.05;
    gait(P, ph, s.v * 0.62, 0, 1, 0, 0.03);
    P.add(B.thL, 0, 0.35, 0.12); P.add(B.thR, 0, -0.35, -0.12);
    P.add(B.hips, 0, sin(ph) * 0.12, sin(ph) * 0.11 * s.v); P.add(B.spine, -0.14, 0, -sin(ph) * 0.1 * s.v); P.set(B.head, 0.12, 0, sin(ph) * 0.1); P.set(B.jaw, 0.2);
    const q = s.atk > 0 ? sin(s.t * 46) * 0.12 * s.atk : 0;
    arm(P, true, -0.35 + q, 0.62 + s.atk * 0.8, -0.55); arm(P, false, -0.35 - q, 0.62 + s.atk * 0.8, -0.55);
    P.add(B.chest, -0.3 * s.atk, q); P.add(B.head, -0.5 * s.atk);
  },
  spit(P, s) {
    gait(P, s.ph, s.v * 0.8, 0, 1, 0, 0.1);
    P.add(B.spine, 0.34); P.add(B.chest, 0.3); P.set(B.head, -0.42, sin(s.t * 1.1 + s.seed * 9) * 0.25, 0.1); P.set(B.jaw, 0.22 + 0.12 * sin(s.t * 3));
    arm(P, true, -0.55 + sin(s.ph) * 0.15, 0.2, -1.5, -0.9); arm(P, false, -0.55 - sin(s.ph) * 0.15, 0.2, -1.5, -0.9);
    if (s.spit > 0) { const k = sin(min(1, s.spit) * PI * 0.5); P.add(B.spine, -0.65 * k); P.add(B.chest, -0.4 * k); P.add(B.head, -0.45 * k); P.add(B.jaw, 0.55 * k); arm(P, true, 0.3, 0.6, -0.9); arm(P, false, 0.3, 0.6, -0.9); }
    claw(P, s);
  },
  /** Escudo al frente con la izquierda; la porra sube al cargar. */
  riot(P, s) {
    gait(P, s.ph, s.v * 0.8, 0, 1, 0, 0.13);
    P.add(B.spine, 0.12, -0.25); P.add(B.chest, 0.1, -0.15); P.set(B.head, -0.12, 0.4);
    arm(P, true, -0.95, -0.1, -0.75, 0, 0.25);
    const a = s.atk, h = s.hit;
    arm(P, false, h > 0 ? mix(-0.6, -2.7, h * h) : mix(-0.65, -2.75, smooth(0, 0.9, a)), 0.22, h > 0 ? -0.3 : mix(-1.35, -0.95, a), -0.1);
    P.add(B.chest, -0.15 * a + 0.28 * h, 0.35 * a - 0.35 * h);
  },
  boss(P, s) {
    gait(P, s.ph * 0.9, s.v * 0.85, 0, 1, 0, 0.06);
    P.add(B.spine, 0.06, sin(s.ph) * 0.08); P.set(B.head, -0.1, sin(s.t * 0.7) * 0.2); P.set(B.jaw, 0.1);
    arm(P, true, -0.25 - sin(s.ph) * 0.35 * s.v, 0.25, -0.6); arm(P, false, -0.9 + sin(s.ph) * 0.15, 0.2, -0.85, 0);
    claw(P, s, 1.2);
    if (s.cast > 0) { const k = smooth(0, 0.5, s.cast); arm(P, false, mix(-0.9, -2.9, k), 0.15, -0.15, 0.1); arm(P, true, mix(-0.25, -0.5, k), 0.7, -1.7); P.add(B.chest, -0.25 * k); P.add(B.head, -0.3 * k); P.set(B.jaw, 0.45 * k + sin(s.t * 30) * 0.08); }
  },
  scream(P, s) {
    gait(P, s.ph, s.v * 0.66, 0, 1, 0, 0.03);
    P.add(B.spine, 0.1, 0, sin(s.ph) * 0.06); P.set(B.head, -0.05, sin(s.t * 2.2 + s.seed * 8) * 0.35, 0.12); P.set(B.jaw, 0.16);
    arm(P, true, -0.55, 0.32, -1.75, -0.4); arm(P, false, -0.95 + sin(s.t * 5) * 0.12, 0.2, -1.1 + sin(s.t * 9) * 0.2);
    claw(P, s);
    if (s.cast > 0) {
      const k = smooth(0, 0.35, s.cast), q = sin(s.t * 48) * 0.05 * k;
      P.set(B.spine, mix(0.1, -0.3, k)); P.set(B.chest, mix(0, -0.32, k), q); P.set(B.head, mix(0, -0.5, k), q * 2, q); P.set(B.jaw, 0.85 * k + q);
      arm(P, true, mix(-0.5, 0.35, k), 0.95 * k, -0.5, 0.4); arm(P, false, mix(-0.9, 0.35, k), 0.95 * k, -0.5, 0.4);
    }
  },
  medic(P, s) {
    gait(P, s.ph, s.v * 0.8, 0, 1, 0, 0.03);
    P.add(B.spine, 0.12, 0, sin(s.ph) * 0.05); P.set(B.head, 0.05, sin(s.t * 1.3) * 0.25, 0.2);
    arm(P, true, -1.2 + sin(s.ph) * 0.1, 0.05, -0.4); arm(P, false, -0.15 - sin(s.ph) * 0.3, 0.12, -0.2, 0);
    claw(P, s);
    if (s.cast > 0) { const k = smooth(0, 0.4, s.cast); arm(P, true, mix(-1.2, -2.5, k), 0.35, -0.5); arm(P, false, mix(-0.2, -2.5, k), 0.35, -0.5); P.add(B.head, -0.35 * k); }
  },
  /** Se arrastra boca abajo tirando de los brazos. */
  crawl(P, s) {
    const ph = s.ph * 0.95, a = sin(ph) * s.v, c = cos(ph) * s.v;
    P.ground = 0; P.lift = -0.77 + abs(c) * 0.02;
    P.set(B.hips, 1.42, a * 0.12, 0); P.set(B.spine, -0.16, a * 0.14, c * 0.08); P.set(B.chest, -0.24, a * 0.16, 0); P.set(B.head, -0.95 - s.atk * 0.3, sin(s.t * 1.5 + s.seed * 8) * 0.25, c * 0.15); P.set(B.jaw, 0.25 + s.atk * 0.4);
    arm(P, true, -2.35 - a * 0.75, 0.5, -0.75 + a * 0.55, 0.35); arm(P, false, -2.35 + a * 0.75, 0.5, -0.75 - a * 0.55, 0.35);
    P.set(B.thL, 0.1 + c * 0.1); P.set(B.thR, 0.1 - c * 0.1);
    if (s.atk > 0 || s.hit > 0) { const k = max(s.atk, s.hit); P.add(B.spine, -0.35 * k); arm(P, false, mix(-2.4, s.hit > 0 ? -1.9 : -3.1, k), 0.2, -0.3); }
  },
  dog(P, s) {
    const ph = s.ph * 0.92, run = s.run;
    trot(P, ph, s.v, run); P.ground = 1;
    P.set(B.extra, -0.5 - run * 0.5 + sin(s.t * 6) * 0.1, sin(s.t * 9 + s.seed * 5) * 0.5);
    P.set(B.head, 0.12 + sin(ph) * 0.06 * s.v, sin(s.t * 1.8 + s.seed * 9) * 0.2 * (1 - s.v)); P.set(B.jaw, 0.22 + 0.1 * sin(s.t * 8));
    P.lift = abs(sin(ph)) * 0.05 * run;
    if (s.atk > 0) { P.add(B.chest, 0.25 * s.atk); P.add(B.head, 0.1 * s.atk); P.add(B.hips, -0.12 * s.atk); P.set(B.jaw, 0.1); }
    if (s.hit > 0) { P.add(B.hips, -0.5 * s.hit); P.add(B.head, -0.35 * s.hit); P.set(B.jaw, 0.8 * s.hit); P.lift += 0.18 * s.hit; P.ground = 1 - s.hit; }
  },
};

/** Rellena la pose según el estilo del tipo (zombies.json → "anim"). */
export function zombiePose(P, style, s) {
  P.clear();
  (STYLE[style] ?? STYLE.shamble)(P, s);
  if (s.stun > 0) {
    const q = sin(s.t * 60 + s.seed * 9), r = sin(s.t * 47 + s.seed * 4);
    P.add(B.spine, q * 0.09); P.add(B.head, r * 0.2, q * 0.2); P.add(B.uaL, r * 0.18); P.add(B.uaR, q * 0.18); P.add(B.chest, 0, r * 0.1);
  }
}

/** Cuerpo sin vida: las articulaciones se aflojan según cae (k 0..1). */
export function limp(P, k, seed, style) {
  if (style === 'dog') { P.set(B.jaw, 0.4 * k); for (const [b, x] of [[B.uaL, -0.5], [B.uaR, 0.3], [B.thL, 0.5], [B.thR, -0.3]]) P.add(b, x * k * (0.6 + seed)); P.ground = 1 - k; return; }
  const m = (b, x, y, z) => { const o = b * 3, r = P.r; r[o] = mix(r[o], x, k); r[o + 1] = mix(r[o + 1], y, k); r[o + 2] = mix(r[o + 2], z, k); };
  if (style === 'crawl') { m(B.spine, 0.08, 0, 0); m(B.chest, 0.05, 0, 0); m(B.head, -0.15, 0.6, 0.3); m(B.uaL, -2.6, 0, 0.8); m(B.uaR, -1.2, 0, -0.9); return; }
  const q = seed * 2 - 1;
  m(B.uaL, -0.5 + q * 0.8, 0, 0.9 + seed * 0.4); m(B.uaR, -0.3 - q * 0.7, 0, -0.9 - (1 - seed) * 0.4); m(B.faL, -0.5 - seed * 0.6, 0, 0); m(B.faR, -0.9 + seed * 0.6, 0, 0);
  m(B.thL, -0.15 - seed * 0.45, 0.3, 0.16); m(B.thR, -0.4 + seed * 0.4, -0.3, -0.16); m(B.shL, 0.2 + seed * 0.8, 0, 0); m(B.shR, 0.9 - seed * 0.7, 0, 0);
  m(B.spine, 0.03, q * 0.15, q * 0.1); m(B.chest, -0.05, q * 0.15, 0); m(B.head, 0.1, q * 0.8, q * 0.3); m(B.jaw, 0.35, 0, 0);
  P.ground *= 1 - k;
}
