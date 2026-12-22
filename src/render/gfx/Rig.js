import { BONE as B, PARENT, BONES } from './RigData.js';

// Esqueleto y cinemática. La pose se da en ángulos (radianes, orden X·Y·Z) relativos a la postura
// "brazos colgando"; `solve` calcula las matrices de skinning y las deja en la textura de huesos.
//   x < 0 lleva una extremidad hacia delante; codo x < 0; rodilla x > 0; tronco x > 0 se inclina.
const NB = BONES.length, { sin, cos, sqrt, max, min, abs, hypot, PI, exp } = Math;
const ARM = PI / 6; // los brazos se esculpen abiertos 30°
const ARMS = new Set([B.uaL, B.faL, B.haL, B.uaR, B.faR, B.haR]);
const LEFT = new Set([B.uaL, B.faL, B.haL]);

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Datos de reposo derivados de las articulaciones de un modelo. */
export function makeRig(joints, kind = 'human', { head = 1, hand = 1, foot = 1 } = {}) {
  const J = joints, off = new Float32Array(NB * 3), al = new Float32Array(NB); // al = giro Z de alineado
  for (let b = 0; b < NB; b++) {
    al[b] = kind === 'human' && ARMS.has(b) ? (LEFT.has(b) ? -ARM : ARM) : 0;
    const p = PARENT[b];
    if (p < 0) { off.set(J[b], b * 3); continue; }
    // Los hombros bajan un poco al colgar los brazos (se esculpen abiertos).
    const sh = kind === 'human' && (b === B.uaL || b === B.uaR) ? 1 : 0;
    const dx = J[b][0] - J[p][0] - sh * Math.sign(J[b][0]) * 0.008, dy = J[b][1] - J[p][1] - sh * 0.016, dz = J[b][2] - J[p][2], a = al[p], c = cos(a), s = sin(a);
    off[b * 3] = dx * c - dy * s; off[b * 3 + 1] = dx * s + dy * c; off[b * 3 + 2] = dz;
  }
  // Escala por hueso (cabeza, manos y pies algo mayores: se leen mejor desde la cámara).
  const bs = new Float32Array(NB).fill(1); bs[B.head] = bs[B.jaw] = head; bs[B.haL] = bs[B.haR] = hand; bs[B.ftL] = bs[B.ftR] = foot;
  return { J, off, al, bs, kind, footY: min(J[B.ftL][1], J[B.ftR][1]), upper: hypot(...[0, 1, 2].map((i) => J[B.faL][i] - J[B.uaL][i])), fore: hypot(...[0, 1, 2].map((i) => J[B.haL][i] - J[B.faL][i])) };
}

export class Pose {
  constructor() {
    this.r = new Float32Array(NB * 3);      // ángulos
    this.F = new Float32Array(NB * 12);     // marco de cada hueso: R (9, por filas) + t (3)
    this.fix = new Uint8Array(NB);          // huesos con la rotación puesta a mano (IK)
    this.x = this.y = this.z = 0; this.yaw = this.pitch = this.roll = 0; this.scale = 1;
    this.fallYaw = 0; this.fall = 0;        // caída: gira el cuerpo entero hacia fallYaw
    this.lift = 0;                          // altura extra de la cadera (saltos)
    this.ground = 1;                        // 1 = apoyar el pie más bajo en el suelo
  }
  clear() { this.r.fill(0); this.fix.fill(0); this.lift = 0; this.ground = 1; this.pitch = this.roll = 0; this.fall = 0; return this; }
  set(b, x, y = 0, z = 0) { const o = b * 3; this.r[o] = x; this.r[o + 1] = y; this.r[o + 2] = z; }
  add(b, x, y = 0, z = 0) { const o = b * 3; this.r[o] += x; this.r[o + 1] += y; this.r[o + 2] += z; }
}

const _R = new Float32Array(9), _E = new Float32Array(9), _T = new Float32Array(9);
function euler(o, x, y, z) {
  const cx = cos(x), sx = sin(x), cy = cos(y), sy = sin(y), cz = cos(z), sz = sin(z);
  // Rx·Ry·Rz
  o[0] = cy * cz; o[1] = -cy * sz; o[2] = sy;
  o[3] = cx * sz + sx * sy * cz; o[4] = cx * cz - sx * sy * sz; o[5] = -sx * cy;
  o[6] = sx * sz - cx * sy * cz; o[7] = sx * cz + cx * sy * sz; o[8] = cx * cy;
}
function mul(o, a, ao, b) {
  for (let i = 0; i < 3; i++) { const x = a[ao + i * 3], y = a[ao + i * 3 + 1], z = a[ao + i * 3 + 2]; o[i * 3] = x * b[0] + y * b[3] + z * b[6]; o[i * 3 + 1] = x * b[1] + y * b[4] + z * b[7]; o[i * 3 + 2] = x * b[2] + y * b[5] + z * b[8]; }
}

/** Marcos de los huesos en espacio del personaje (sin la raíz). `from` permite rehacer solo una cadena. */
export function frames(rig, P, from = 0, to = NB) {
  const { F, r, fix } = P, { off } = rig;
  for (let b = from; b < to; b++) {
    const p = PARENT[b], o = b * 12, q = b * 3;
    if (p < 0) {
      F[o + 9] = off[q]; F[o + 10] = off[q + 1] + P.lift; F[o + 11] = off[q + 2];
      euler(_E, r[q], r[q + 1], r[q + 2]); for (let i = 0; i < 9; i++) F[o + i] = _E[i];
      continue;
    }
    const a = p * 12, x = off[q], y = off[q + 1], z = off[q + 2];
    F[o + 9] = F[a + 9] + F[a] * x + F[a + 1] * y + F[a + 2] * z;
    F[o + 10] = F[a + 10] + F[a + 3] * x + F[a + 4] * y + F[a + 5] * z;
    F[o + 11] = F[a + 11] + F[a + 6] * x + F[a + 7] * y + F[a + 8] * z;
    if (fix[b]) continue;
    euler(_E, r[q], r[q + 1], r[q + 2]); mul(_T, F, a, _E); for (let i = 0; i < 9; i++) F[o + i] = _T[i];
  }
}

/**
 * IK de brazo de dos huesos: lleva la muñeca a (tx,ty,tz) (espacio del personaje) con el codo
 * hacia (px,py,pz). Fija ua y fa; la mano queda alineada con el antebrazo salvo que se fije.
 */
export function ikArm(rig, P, left, tx, ty, tz, px, py, pz) {
  const F = P.F, u = left ? B.uaL : B.uaR, f = left ? B.faL : B.faR, h = left ? B.haL : B.haR, o = u * 12;
  const sx = F[o + 9], sy = F[o + 10], sz = F[o + 11], L1 = rig.upper, L2 = rig.fore;
  let dx = tx - sx, dy = ty - sy, dz = tz - sz, d = hypot(dx, dy, dz) || 1e-5;
  const D = clamp(d, abs(L1 - L2) + 0.01, L1 + L2 - 0.004); dx /= d; dy /= d; dz /= d;
  const a = (L1 * L1 + D * D - L2 * L2) / (2 * D), hh = sqrt(max(0, L1 * L1 - a * a));
  let k = px * dx + py * dy + pz * dz, nx = px - dx * k, ny = py - dy * k, nz = pz - dz * k; const nl = hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
  const ex = sx + dx * a + nx * hh, ey = sy + dy * a + ny * hh, ez = sz + dz * a + nz * hh;
  const wx = sx + dx * D, wy = sy + dy * D, wz = sz + dz * D;
  // Eje de la bisagra: normal al plano del brazo.
  let ax = dy * nz - dz * ny, ay = dz * nx - dx * nz, az = dx * ny - dy * nx;
  const bone = (b, x0, y0, z0, x1, y1, z1) => {
    const q = b * 12; let ux = x0 - x1, uy = y0 - y1, uz = z0 - z1; const l = hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l; // +Y local
    const cx = ay * uz - az * uy, cy = az * ux - ax * uz, cz = ax * uy - ay * ux; // Z = X × Y
    F[q] = ax; F[q + 1] = ux; F[q + 2] = cx; F[q + 3] = ay; F[q + 4] = uy; F[q + 5] = cy; F[q + 6] = az; F[q + 7] = uz; F[q + 8] = cz;
    F[q + 9] = x0; F[q + 10] = y0; F[q + 11] = z0; P.fix[b] = 1;
  };
  bone(u, sx, sy, sz, ex, ey, ez); bone(f, ex, ey, ez, wx, wy, wz); bone(h, wx, wy, wz, wx + (wx - ex), wy + (wy - ey), wz + (wz - ez));
}

/** Escribe las matrices de skinning de la pose en `out` (12 floats por hueso) a partir de `at`. */
export function solve(rig, P, out, at) {
  const { F } = P, { J, al, bs } = rig, hk = bs[B.head], jo = B.jaw * 12, ho = B.head * 12;
  if (hk !== 1) for (let i = 9; i < 12; i++) F[jo + i] = F[ho + i] + (F[jo + i] - F[ho + i]) * hk;
  // Apoyo: el pie más bajo toca el suelo.
  let dy = 0;
  if (P.ground > 0) dy = (rig.footY - min(F[B.ftL * 12 + 10], F[B.ftR * 12 + 10])) * P.ground;
  // Raíz: Ry(caída)·Rx(ángulo)·Ry(−caída) · Ry(yaw)·Rx(pitch)·Rz(roll), escala y posición.
  const R = _R; { const cy = cos(P.yaw), sy = sin(P.yaw), cx = cos(P.pitch), sx = sin(P.pitch), cz = cos(P.roll), sz = sin(P.roll);
    R[0] = cy * cz + sy * sx * sz; R[1] = -cy * sz + sy * sx * cz; R[2] = sy * cx; R[3] = cx * sz; R[4] = cx * cz; R[5] = -sx; R[6] = -sy * cz + cy * sx * sz; R[7] = sy * sz + cy * sx * cz; R[8] = cy * cx; }
  if (P.fall) {
    const c = cos(P.fallYaw), s = sin(P.fallYaw), cf = cos(P.fall), sf = sin(P.fall);
    _E[0] = c * c + s * s * cf; _E[1] = s * sf; _E[2] = s * c * (cf - 1); _E[3] = -s * sf; _E[4] = cf; _E[5] = -c * sf; _E[6] = s * c * (cf - 1); _E[7] = c * sf; _E[8] = s * s + c * c * cf;
    mul(_T, _E, 0, R); R.set(_T);
  }
  const S = P.scale;
  for (let b = 0; b < NB; b++) {
    const o = b * 12, w = at + b * 12, a = al[b];
    // R_mundo = R·F ; R_skin = R_mundo·A ; t = R·Ft − R_skin·J
    for (let i = 0; i < 3; i++) {
      const x = R[i * 3], y = R[i * 3 + 1], z = R[i * 3 + 2];
      let m0 = x * F[o] + y * F[o + 3] + z * F[o + 6], m1 = x * F[o + 1] + y * F[o + 4] + z * F[o + 7]; const m2 = x * F[o + 2] + y * F[o + 5] + z * F[o + 8];
      const t = x * F[o + 9] + y * (F[o + 10] + dy) + z * F[o + 11];
      if (a) { const c = cos(a), s = sin(a), u = m0 * c + m1 * s; m1 = -m0 * s + m1 * c; m0 = u; }
      const j = J[b], k = bs[b]; m0 *= k; m1 *= k;
      out[w + i * 4] = m0 * S; out[w + i * 4 + 1] = m1 * S; out[w + i * 4 + 2] = m2 * k * S;
      out[w + i * 4 + 3] = (t - (m0 * j[0] + m1 * j[1] + m2 * k * j[2])) * S + (i === 0 ? P.x : i === 1 ? P.y : P.z);
    }
  }
  P.dy = dy;
}

// ---------------------------------------------------------------- ciclos de marcha
/** Una pierna: fase a, zancada s, flexión k, dirección local (f delante, r lado). */
function leg(P, th, a, s, k, f, r, crouch = 0) {
  const sw = sin(a), up = max(0, cos(a)), kn = crouch * 2 + 0.06 + k * up * up + 0.12 * k * max(0, -sw);
  const tx = -s * sw * f - crouch - k * 0.35 * up;
  P.set(th, tx, 0, s * sw * r * 0.8);
  P.set(th + 1, kn);
  P.set(th + 2, -(tx + kn) * 0.75 + 0.35 * up * k * 0.4 + (sw < -0.6 ? 0.25 * s : 0));
}
/** Marcha bípeda normal. amt 0..1 intensidad; run 0..1 carrera. */
export function gait(P, ph, amt, run, f = 1, r = 0, crouch = 0) {
  const s = (0.46 + run * 0.42) * amt, k = (0.75 + run * 0.95) * amt;
  leg(P, B.thL, ph, s, k, f, r, crouch); leg(P, B.thR, ph + PI, s, k, f, r, crouch);
  const tw = sin(ph) * (0.10 + run * 0.12) * amt * f;
  P.add(B.hips, 0, -tw, cos(ph) * 0.035 * amt); P.add(B.spine, 0, tw * 0.8, -cos(ph) * 0.03 * amt); P.add(B.chest, 0, tw * 0.9, 0);
}

const dogLeg = (P, b, a, s, k) => { const sw = sin(a), up = max(0, cos(a)); P.set(b, -s * sw - k * 0.3 * up); P.set(b + 1, k * up * 0.9); P.set(b + 2, -k * up * 0.5 + s * sw * 0.4); };
/** Trote/galope de cuadrúpedo. */
export function trot(P, ph, amt, run) {
  const s = (0.5 + run * 0.45) * amt, k = (0.8 + run * 0.7) * amt, g = run * 1.1;
  dogLeg(P, B.uaL, ph, s, k); dogLeg(P, B.uaR, ph + PI - g, s, k); dogLeg(P, B.thL, ph + PI + g * 0.4, s, k); dogLeg(P, B.thR, ph + g * 1.4, s, k);
  P.add(B.hips, sin(ph) * 0.1 * run * amt); P.add(B.chest, -sin(ph) * 0.16 * run * amt);
}
export { B, exp };
