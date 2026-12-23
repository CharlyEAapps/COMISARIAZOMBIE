import { B, clamp, smooth } from './Rig.js';

// Marcha por apoyos: en vez de balancear las piernas con una onda, cada pie sigue un recorrido
// (contacto → apoyo → despegue → vuelo) y la IK de Rig.frames coloca la pierna. Durante el apoyo
// el pie retrocede justo lo que avanza el cuerpo, así que no patina.
//   c   = ciclo de zancada (1 = dos pasos); lo integra quien llama: c += distancia / len.
//   len = metros por ciclo en el espacio del modelo (distancia del mundo / escala).
//   amp = 0 parado … 1 andando (mezcla con la postura de reposo).
const { sin, cos, PI, max, min, abs } = Math, TAU = PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const frac = (v) => v - Math.floor(v);

let sz = 0, sy = 0, sp = 0;
/** Recorrido de un pie en la fase c: avance (sz), altura (sy) y cabeceo (sp). `d` = fracción de apoyo. */
function step(c, d, A, h, heel, toe, fold) {
  if (c < d) {
    const u = c / d;
    sz = A * (1 - 2 * u); sy = 0;
    const off = smooth(0.5, 1.08, u) / smooth(0.5, 1.08, 1);
    sp = -heel * (1 - smooth(0, 0.22, u)) + toe * off;
    return;
  }
  // Vuelo: Hermite que sale y llega con la velocidad del apoyo (sin tirones).
  const u = (c - d) / (1 - d), m = -min(2 * A * (1 - d) / d, 3.0 * A), u2 = u * u, u3 = u2 * u;
  sz = -A * (2 * u3 - 3 * u2 + 1) + m * (u3 - 2 * u2 + u) + A * (3 * u2 - 2 * u3) + m * (u3 - u2);
  const b = sin(PI * Math.pow(u, 0.78)); sy = h * b * b * (1.25 - 0.25 * b);
  sp = toe * (1 - smooth(0.05, 0.62, u)) + fold * sin(PI * min(1, u / 0.7)) - heel * smooth(0.6, 0.97, u);
}

/** Parámetros de marcha de una persona sana andando (los estilos cambian lo que necesiten). */
export const WALK = { d: 0.62, h: 0.035, heel: 0.34, toe: 0.75, fold: 0.12, wide: -0.02, out: 0.1, bob: 0.012, sway: 0.03, twist: 0.12, tilt: 0.05, crouch: 0.012, back: 0, stand: 0.07, lame: 0 };
export const RUN = { d: 0.33, h: 0.30, heel: 0.12, toe: 0.95, fold: 0.75, wide: -0.045, out: 0.05, bob: -0.035, sway: 0.012, twist: 0.2, tilt: 0.04, crouch: 0.045, back: 0.03, stand: 0.07, lame: 0 };
export function mixGait(out, a, b, t) { for (const k in a) out[k] = mix(a[k], b[k], t); return out; }

/**
 * Marcha bípeda. `f`, `r` = dirección local del avance (delante, izquierda); `nyL`, `nyR` = giro
 * de cada pie. Con `O.lame` (±1) esa pierna se arrastra: apoya poco, no pasa de la otra y mira hacia fuera.
 */
export function walk(P, c, len, amp, O, f = 1, r = 0, nyL = 0, nyR = nyL) {
  P.ground = 0;
  for (let i = 0; i < 2; i++) {
    const s = i ? -1 : 1, lame = O.lame === s ? 1 : 0;
    const d = lame ? O.d * 0.86 : O.d, A = len * d * 0.5;
    step(frac(c + (i ? 0.5 : 0) + lame * -0.05), d, A, lame ? 0.012 : O.h, lame ? 0 : O.heel, lame ? 0.35 : O.toe, lame ? 0.55 : O.fold);
    const z = sz - O.back - lame * 0.09, rest = O.stand * s;
    // Al arrancar o parar el pie se recoloca levantándose un poco, no resbalando.
    const settle = 4 * amp * (1 - amp) * 0.05 * min(1, abs(z - rest) * 5);
    P.foot(i, z * r * amp + s * mix(0.035, O.wide, amp), sy * amp + settle, mix(rest, z * f, amp), sp * amp * (f < -0.2 ? 0.45 : max(0.35, f)), s * (O.out + lame * 0.45 + (1 - amp) * 0.12), i ? nyR : nyL);
  }
  const fw = cos(TAU * c), st = cos(TAU * (c - O.d / 2)); // pierna izquierda delante / peso en la izquierda
  P.dx += st * O.sway * amp + O.lame * 0.03 * st * amp;
  P.lift += amp * O.bob * cos(2 * TAU * (c - O.d / 2)) - O.crouch - (O.lame ? amp * 0.03 * max(0, st * O.lame) : 0);
  P.add(B.hips, 0, -O.twist * fw * amp * f, O.tilt * st * amp);
  P.add(B.spine, 0, O.twist * 0.9 * fw * amp * f, -O.tilt * 0.9 * st * amp);
  P.add(B.chest, 0, O.twist * 0.8 * fw * amp * f, -O.tilt * 0.4 * st * amp);
}

// ---------------------------------------------------------------- cuadrúpedos
/** 0 = paso, 1 = trote, 2 = galope, según la velocidad (espacio del modelo). */
export const quadGait = (v) => smooth(0.7, 1.5, v) + smooth(2.0, 3.0, v);
const lerp3 = (a, b, c, g) => (g < 1 ? mix(a, b, g) : mix(b, c, g - 1));
const quadDuty = (g) => lerp3(0.64, 0.46, 0.28, g);
/** Longitud de zancada de un cuadrúpedo a esa velocidad. */
export const quadStride = (v) => { const g = quadGait(v); return lerp3(0.27, 0.36, 0.45, g) / quadDuty(g); };
// Desfase del contacto de cada pata [trasera izq., trasera der., delantera izq., delantera der.].
const PH = [[0, 0, 0], [0.5, 0.5, 0.13], [0.25, 0.5, 0.52], [0.75, 1, 0.65]];

/** Paso, trote y galope con flexión de lomo. `v` = velocidad en el espacio del modelo. */
export function quad(P, c, v, amp) {
  const g = quadGait(v), len = quadStride(v), d = quadDuty(g), A = len * d * 0.5, tr = min(1, g), gal = max(0, g - 1);
  P.ground = 0;
  for (let i = 0; i < 4; i++) {
    const hind = i < 2, s = i % 2 ? -1 : 1;
    step(frac(c - lerp3(PH[i][0], PH[i][1], PH[i][2], g)), d, A, lerp3(0.05, 0.085, hind ? 0.12 : 0.15, g), hind ? 0.1 : 0.22, hind ? 0.75 : 0.85, hind ? 0.35 : 1.1);
    P.foot(i, -s * 0.022 * g * amp, sy * amp, (sz + (hind ? 0.045 * gal : 0.03 * gal)) * amp, sp * amp, 0, 0);
  }
  // Galope: el lomo se arquea al recoger las traseras y se estira al empujar.
  const flex = cos(TAU * (c - 0.93)) * gal * amp, rock = cos(TAU * (c - 0.68)) * gal * amp;
  P.lift += amp * (gal * 0.045 * cos(TAU * (c - 0.42)) + (tr - gal) * 0.016 * cos(2 * TAU * (c - d / 2 - 0.25)) - 0.02 * tr - 0.025 * gal);
  P.dz += gal * amp * 0.03 * cos(TAU * (c - 0.35));
  P.add(B.hips, -0.24 * flex + 0.07 * rock, 0, (1 - gal) * 0.05 * cos(TAU * (c - 0.25)) * amp);
  P.add(B.spine, 0.20 * flex, (1 - gal) * 0.07 * cos(TAU * c) * amp, -(1 - gal) * 0.04 * cos(TAU * (c - 0.25)) * amp);
  P.add(B.chest, 0.24 * flex, -(1 - gal) * 0.05 * cos(TAU * c) * amp);
  P.add(B.head, -0.22 * flex - 0.06 * rock + (1 - gal) * 0.045 * cos(2 * TAU * (c - 0.1)) * amp);
}
export { TAU, clamp };
