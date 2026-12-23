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
  return { J, off, al, bs, kind, limb: makeLimbs(J, bs, kind), footY: min(J[B.ftL][1], J[B.ftR][1]), upper: hypot(...[0, 1, 2].map((i) => J[B.faL][i] - J[B.uaL][i])), fore: hypot(...[0, 1, 2].map((i) => J[B.haL][i] - J[B.faL][i])) };
}

/**
 * Extremidades que apoyan: 0 y 1 = piernas (izq., der.); 2 y 3 = patas delanteras de los cuadrúpedos.
 * Cada una con sus largos, la inclinación de sus huesos en reposo y dónde queda la planta.
 */
function makeLimbs(J, bs, kind) {
  const dog = kind === 'dog', list = [];
  for (const [root, front] of dog ? [[B.thL, 0], [B.thR, 0], [B.uaL, 1], [B.uaR, 1]] : [[B.thL, 0], [B.thR, 0]]) {
    const a = J[root], b = J[root + 1], c = J[root + 2], k = bs[root + 2], az = (dog ? (front ? 0.035 : 0.072) : 0.10) * k;
    list.push({
      root, back: front, l1: hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), l2: hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]),
      t1: Math.atan2(a[2] - b[2], a[1] - b[1]), t2: Math.atan2(b[2] - c[2], b[1] - c[1]),
      ay: c[1] * k, az, nx: c[0], nz: c[2] + az, heel: dog ? 0.05 : 0.17 * k,
    });
  }
  return list;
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
    this.dx = this.dz = 0;                  // desplazamiento de la cadera sobre los pies (peso)
    this.air = 0;                           // altura de salto: cadera y pies a la vez
    this.hand = new Float32Array(8);        // manos plantadas (reptador): [activa, x, y, z] × 2
    this.ft = new Float32Array(32);         // plantas: [activa, dx, dy, dz, cabeceo, apertura, giro, –] × 4
  }
  /** Coloca la planta `i` respecto a su sitio de reposo; la pierna la resuelve la IK en `frames`. */
  foot(i, dx, dy, dz, pitch = 0, yaw = 0, turn = 0) { const f = this.ft, o = i * 8; f[o] = 1; f[o + 1] = dx; f[o + 2] = dy; f[o + 3] = dz; f[o + 4] = pitch; f[o + 5] = yaw; f[o + 6] = turn; }
  clear() { this.r.fill(0); this.fix.fill(0); this.ft.fill(0); this.hand.fill(0); this.dx = this.dz = this.air = 0; this.lift = 0; this.ground = 1; this.pitch = this.roll = 0; this.fall = 0; return this; }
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

const ANK = new Float32Array(12);
/** Tobillos a partir de las plantas, y cuánto debe bajar la cadera para que las piernas lleguen. */
function plant(rig, P) {
  const { ft, F, r } = P, { limb, off } = rig;
  let sum = 0;
  euler(_E, r[0], r[1], r[2]);
  for (let i = 0; i < limb.length; i++) {
    const o = i * 8; if (!ft[o]) continue;
    const L = limb[i], ny = ft[o + 6], c = cos(ny), s = sin(ny), p = ft[o + 4], q = (L.root + 2) * 12;
    const yw = ny + ft[o + 5], cy = cos(yw), sy = sin(yw), cp = cos(p), sp = sin(p);
    F[q] = cy; F[q + 1] = sy * sp; F[q + 2] = sy * cp; F[q + 3] = 0; F[q + 4] = cp; F[q + 5] = -sp; F[q + 6] = -sy; F[q + 7] = cy * sp; F[q + 8] = cy * cp;
    // Planta en el suelo; con la punta levantada se apoya el talón.
    const bx = L.nx * c + L.nz * s + ft[o + 1], by = ft[o + 2] + P.air + (p < 0 ? -sp * L.heel : 0), bz = -L.nx * s + L.nz * c + ft[o + 3];
    const ax = ANK[i * 3] = bx + F[q + 1] * L.ay - F[q + 2] * L.az, ay = ANK[i * 3 + 1] = by + F[q + 4] * L.ay - F[q + 5] * L.az, az = ANK[i * 3 + 2] = bz + F[q + 7] * L.ay - F[q + 8] * L.az;
    if (i > 1) continue;
    const h = L.root * 3, x = off[h], y = off[h + 1], z = off[h + 2];
    const hx = off[0] + P.dx + _E[0] * x + _E[1] * y + _E[2] * z - ax, hy = off[1] + P.lift + P.air + _E[3] * x + _E[4] * y + _E[5] * z - ay, hz = off[2] + P.dz + _E[6] * x + _E[7] * y + _E[8] * z - az;
    const m = (L.l1 + L.l2) * 0.988, need = hy - sqrt(max(0.01, m * m - hx * hx - hz * hz));
    if (need > 0) sum += need * need * need * need;
  }
  if (sum > 0) P.lift -= sqrt(sqrt(sum));
}
/** IK de una pierna: rodilla hacia delante (patas delanteras: codo hacia atrás). */
function leg(P, L, i) {
  const F = P.F, u = L.root * 12, k = u + 12, e = u + 24, a = P.ft[i * 8 + 6] + P.ft[i * 8 + 5] * 0.7, back = L.back ? -1 : 1;
  const sx = F[u + 9], sy = F[u + 10], sz = F[u + 11];
  let dx = ANK[i * 3] - sx, dy = ANK[i * 3 + 1] - sy, dz = ANK[i * 3 + 2] - sz; const d = hypot(dx, dy, dz) || 1e-5, L1 = L.l1, L2 = L.l2;
  const D = clamp(d, abs(L1 - L2) + 0.02, (L1 + L2) * 0.998); dx /= d; dy /= d; dz /= d;
  const m = (L1 * L1 + D * D - L2 * L2) / (2 * D), hh = sqrt(max(0, L1 * L1 - m * m));
  let nx = sin(a) * back, ny = 0, nz = cos(a) * back; const q = nx * dx + nz * dz; nx -= dx * q; ny -= dy * q; nz -= dz * q; const n = hypot(nx, ny, nz) || 1; nx /= n; ny /= n; nz /= n;
  const kx = sx + dx * m + nx * hh, ky = sy + dy * m + ny * hh, kz = sz + dz * m + nz * hh, wx = sx + dx * D, wy = sy + dy * D, wz = sz + dz * D;
  const ax = (ny * dz - nz * dy) * back, ay = (nz * dx - nx * dz) * back, az = (nx * dy - ny * dx) * back;
  seg(F, u, sx, sy, sz, kx, ky, kz, ax, ay, az, L.t1); seg(F, k, kx, ky, kz, wx, wy, wz, ax, ay, az, L.t2);
  F[e + 9] = wx; F[e + 10] = wy; F[e + 11] = wz;
}
/** Marco de un hueso que va de (x0…) a (x1…) con bisagra (ax…), descontando su inclinación en reposo. */
function seg(F, q, x0, y0, z0, x1, y1, z1, ax, ay, az, tilt) {
  let ux = x0 - x1, uy = y0 - y1, uz = z0 - z1; const l = hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
  const cx = ay * uz - az * uy, cy = az * ux - ax * uz, cz = ax * uy - ay * ux, c = cos(tilt), s = sin(tilt);
  F[q] = ax; F[q + 3] = ay; F[q + 6] = az;
  F[q + 1] = c * ux - s * cx; F[q + 4] = c * uy - s * cy; F[q + 7] = c * uz - s * cz;
  F[q + 2] = s * ux + c * cx; F[q + 5] = s * uy + c * cy; F[q + 8] = s * uz + c * cz;
  F[q + 9] = x0; F[q + 10] = y0; F[q + 11] = z0;
}

/** Marcos de los huesos en espacio del personaje (sin la raíz). Las piernas con planta van por IK. */
export function frames(rig, P) {
  const { F, r, fix, ft } = P, { off, limb } = rig;
  if (ft[0]) plant(rig, P);
  for (let b = 0; b < NB; b++) {
    if (ft[0] && b >= B.thL && b <= B.ftR && b !== B.thL && b !== B.thR) continue; // lo pone la IK
    if (ft[16] && (b === B.faL || b === B.haL || b === B.faR || b === B.haR)) continue;
    const p = PARENT[b], o = b * 12, q = b * 3;
    if (p < 0) {
      F[o + 9] = off[q] + P.dx; F[o + 10] = off[q + 1] + P.lift + P.air; F[o + 11] = off[q + 2] + P.dz;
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
  if (ft[0]) for (let i = 0; i < limb.length; i++) if (ft[i * 8]) leg(P, limb[i], i);
  const H = P.hand;
  if (H[0]) { ikArm(rig, P, true, H[1], H[2], H[3], 1, 0.7, -0.4); ikArm(rig, P, false, H[5], H[6], H[7], -1, 0.7, -0.4); }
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

export { B, exp };
