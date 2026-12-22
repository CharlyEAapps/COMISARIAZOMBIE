// Escultor de personajes: volúmenes implícitos (SDF) fundidos por capas → malla (surface nets) →
// simplificación por cuádricas → proyección a la superficie exacta, normales, oclusión ambiental y
// pesos de huesos. Se ejecuta en desarrollo (node tools/characters/bake.mjs); el juego solo carga
// el resultado (src/assets/chars.bin).

const { hypot, sqrt, min, max, abs, sin, cos, floor, exp, PI } = Math;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- ruido 3D
const H = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise3(x, y, z) {
  const xi = floor(x), yi = floor(y), zi = floor(z); let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const c = (a, b, d) => H(xi + a, yi + b, zi + d);
  return mix(mix(mix(c(0, 0, 0), c(1, 0, 0), fx), mix(c(0, 1, 0), c(1, 1, 0), fx), fy), mix(mix(c(0, 0, 1), c(1, 0, 1), fx), mix(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
}
export const fbm3 = (x, y, z) => noise3(x, y, z) * 0.6 + noise3(x * 2.1, y * 2.1, z * 2.1) * 0.27 + noise3(x * 4.3, y * 4.3, z * 4.3) * 0.13;

// ---------------------------------------------------------------- primitivas
function rotInv(r) {
  if (!r) return null;
  const [x, y, z] = r, cx = cos(x), sx = sin(x), cy = cos(y), sy = sin(y), cz = cos(z), sz = sin(z);
  // R = Ry·Rx·Rz ; se devuelve la traspuesta (inversa).
  const m = [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx];
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}
const PRIM = {
  /** Cono redondeado de a (radio r1) a b (radio r2); sq aplasta en Z local del mundo. */
  cone(p) {
    const [ax, ay, az] = p.a, [bx, by, bz] = p.b, ux = bx - ax, uy = by - ay, uz = bz - az, l2 = ux * ux + uy * uy + uz * uz, r1 = p.r1, r2 = p.r2 ?? p.r1, sz = p.sz ?? 1;
    return (x, y, z) => {
      const qx = x - ax, qy = y - ay, qz = (z - az), t = clamp((qx * ux + qy * uy + qz * uz) / l2, 0, 1);
      const dx = qx - ux * t, dy = qy - uy * t, dz = (qz - uz * t) / sz;
      return (sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * t)) * min(1, sz);
    };
  },
  ell(p) {
    const [cx, cy, cz] = p.c, [rx, ry, rz] = p.r, R = rotInv(p.rot);
    return (x, y, z) => {
      let a = x - cx, b = y - cy, c = z - cz;
      if (R) { const u = R[0] * a + R[1] * b + R[2] * c, v = R[3] * a + R[4] * b + R[5] * c; c = R[6] * a + R[7] * b + R[8] * c; a = u; b = v; }
      const k0 = hypot(a / rx, b / ry, c / rz), k1 = hypot(a / (rx * rx), b / (ry * ry), c / (rz * rz));
      return k1 < 1e-9 ? -min(rx, ry, rz) : k0 * (k0 - 1) / k1;
    };
  },
  box(p) {
    const [cx, cy, cz] = p.c, [hx, hy, hz] = p.h, r = p.r ?? 0.01, R = rotInv(p.rot);
    return (x, y, z) => {
      let a = x - cx, b = y - cy, c = z - cz;
      if (R) { const u = R[0] * a + R[1] * b + R[2] * c, v = R[3] * a + R[4] * b + R[5] * c; c = R[6] * a + R[7] * b + R[8] * c; a = u; b = v; }
      const qx = abs(a) - hx + r, qy = abs(b) - hy + r, qz = abs(c) - hz + r;
      return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r;
    };
  },
  /** Anillo elíptico (cinturones, cuellos, puños): radios rx/rz, sección r (alto h). */
  ring(p) {
    const [cx, cy, cz] = p.c, [rx, rz] = p.R, r = p.r, h = p.h ?? r, R = rotInv(p.rot);
    return (x, y, z) => {
      let a = x - cx, b = y - cy, c = z - cz;
      if (R) { const u = R[0] * a + R[1] * b + R[2] * c, v = R[3] * a + R[4] * b + R[5] * c; c = R[6] * a + R[7] * b + R[8] * c; a = u; b = v; }
      const k0 = hypot(a / rx, c / rz) || 1e-6, k1 = hypot(a / (rx * rx), c / (rz * rz)) || 1e-6, d = k0 * (k0 - 1) / k1;
      const qy = max(abs(b) - max(0, h - r), 0);
      return hypot(d, qy) - r;
    };
  },
};
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);

/**
 * Modelo: layers = [{ name, color, mask, pbr, prims: [...], cut?: fn(p)→sdf que recorta, disp?: fn(p)→m }]
 * prim: { t: 'cone'|'ell'|'box'|'ring', bone, k (fusión), sub (resta), color?, mask? }
 */
export function compile(layers) {
  const L = layers.map((l) => ({ ...l, fs: l.prims.map((p) => ({ f: PRIM[p.t](p), k: p.k ?? l.k ?? 0.03, sub: !!p.sub, p })) }));
  const evalLayer = (l, x, y, z) => {
    let d = 9;
    for (const s of l.fs) { const v = s.f(x, y, z); d = s.sub ? smax(d, -v, s.k) : d > 8 ? v : smin(d, v, s.k); }
    if (d < 0.12) { if (l.disp) d -= l.disp(x, y, z); if (l.cut) d = max(d, l.cut(x, y, z)); }
    return d;
  };
  const dist = (x, y, z) => { let d = 9; for (const l of L) { const v = evalLayer(l, x, y, z); if (v < d) d = v; } return d; };
  const which = (x, y, z) => { let d = 9, b = L[0]; for (const l of L) { const v = evalLayer(l, x, y, z); if (v < d) { d = v; b = l; } } return b; };
  /** Primitiva dominante de una capa (para color por pieza). */
  const prim = (l, x, y, z) => { let d = 9, b = null; for (const s of l.fs) { if (s.sub) continue; const v = s.f(x, y, z); if (v < d) { d = v; b = s.p; } } return b; };
  return { L, dist, which, prim, evalLayer };
}

// ---------------------------------------------------------------- mallado (surface nets)
export function surfaceNets(dist, lo, hi, s) {
  const nx = Math.ceil((hi[0] - lo[0]) / s) + 1, ny = Math.ceil((hi[1] - lo[1]) / s) + 1, nz = Math.ceil((hi[2] - lo[2]) / s) + 1;
  const g = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[at(i, j, k)] = dist(lo[0] + i * s, lo[1] + j * s, lo[2] + k * s);
  const vid = new Int32Array(nx * ny * nz).fill(-1), V = [], T = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], c = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0;
    for (let q = 0; q < 8; q++) { c[q] = g[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (c[q] < 0) m |= 1 << q; }
    if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E) {
      if ((c[a] < 0) === (c[b] < 0)) continue;
      const t = c[a] / (c[a] - c[b]);
      x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
    }
    vid[at(i, j, k)] = V.length;
    V.push([lo[0] + (i + x / n) * s, lo[1] + (j + y / n) * s, lo[2] + (k + z / n) * s]);
  }
  const quad = (a, b, d, e, flip) => { if (a < 0 || b < 0 || d < 0 || e < 0) return; if (flip) T.push([a, d, b], [a, e, d]); else T.push([a, b, d], [a, d, e]); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = g[at(i, j, k)] < 0;
    if (v !== g[at(i + 1, j, k)] < 0) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !v);
    if (v !== g[at(i, j + 1, k)] < 0) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !v);
    if (v !== g[at(i, j, k + 1)] < 0) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !v);
  }
  return { V, T };
}

const grad = (f, x, y, z, e = 0.0025) => {
  const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = hypot(a, b, c) || 1;
  return [a / l, b / l, c / l];
};
/** Lleva cada vértice a la superficie exacta. */
export function project(V, f, it = 3) {
  for (const v of V) for (let n = 0; n < it; n++) { const d = f(v[0], v[1], v[2]); if (abs(d) < 1e-4) break; const g = grad(f, v[0], v[1], v[2]); const s = clamp(d, -0.01, 0.01); v[0] -= g[0] * s; v[1] -= g[1] * s; v[2] -= g[2] * s; }
}

// ---------------------------------------------------------------- simplificación por cuádricas
export function decimate(V, T, target, weightAt = null) {
  const n = V.length, Q = new Float64Array(n * 10), alive = new Uint8Array(n).fill(1), ver = new Int32Array(n);
  const vt = V.map(() => new Set()), tri = T.map((t) => t.slice()), ta = new Uint8Array(T.length).fill(1);
  tri.forEach((t, k) => t.forEach((v) => vt[v].add(k)));
  const plane = (t) => { const [a, b, c] = t.map((i) => V[i]); const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; const m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = hypot(...m); return l < 1e-14 ? null : [m[0] / l, m[1] / l, m[2] / l, 0, l]; };
  tri.forEach((t) => { const p = plane(t); if (!p) return; const [a, b, c, , ar] = p, v0 = V[t[0]], d = -(a * v0[0] + b * v0[1] + c * v0[2]); for (const v of t) { const w = ar * (weightAt ? weightAt(V[v]) : 1), o = v * 10; [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d].forEach((q, i) => { Q[o + i] += q * w; }); } });
  // Bordes abiertos: planos perpendiculares con mucho peso, para que el contorno no se encoja.
  const ec = new Map();
  tri.forEach((t) => { for (let i = 0; i < 3; i++) { const a = t[i], b = t[(i + 1) % 3], k = a < b ? a * n + b : b * n + a; ec.set(k, (ec.get(k) ?? 0) + 1); } });
  tri.forEach((t) => { const pl = plane(t); if (!pl) return; for (let i = 0; i < 3; i++) {
    const a = t[i], b = t[(i + 1) % 3]; if (ec.get(a < b ? a * n + b : b * n + a) !== 1) continue;
    const A = V[a], C = V[b], e = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], m = [e[1] * pl[2] - e[2] * pl[1], e[2] * pl[0] - e[0] * pl[2], e[0] * pl[1] - e[1] * pl[0]], l = hypot(...m) || 1, x = m[0] / l, y = m[1] / l, z = m[2] / l, d = -(x * A[0] + y * A[1] + z * A[2]), w = l * l * 60;
    for (const v of [a, b]) { const o = v * 10; [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d].forEach((q, j) => { Q[o + j] += q * w; }); }
  } });
  const err = (o1, o2, x, y, z) => { const q = (i) => Q[o1 + i] + Q[o2 + i]; return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9); };
  const heap = [], push = (e) => { let i = heap.length; heap.push(e); while (i) { const p = (i - 1) >> 1; if (heap[p].c <= e.c) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const pop = () => { const r = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].c < heap[c].c) c++; if (heap[c].c >= e.c) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return r; };
  const edge = (a, b) => {
    const A = V[a], B = V[b], M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2]; let best = null, c = Infinity;
    for (const p of [M, A, B]) { const e = err(a * 10, b * 10, ...p); if (e < c) { c = e; best = p; } }
    const l = hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
    push({ a, b, p: best.slice(), c: max(c, 0) + l * l * 1e-7, va: ver[a], vb: ver[b] });
  };
  const nb = (v) => { const s = new Set(); for (const t of vt[v]) for (const q of tri[t]) if (q !== v) s.add(q); return s; };
  for (let v = 0; v < n; v++) for (const q of nb(v)) if (q > v) edge(v, q);
  let count = tri.length;
  while (count > target && heap.length) {
    const e = pop();
    if (!alive[e.a] || !alive[e.b] || ver[e.a] !== e.va || ver[e.b] !== e.vb) continue;
    // Topología: como mucho dos vecinos comunes.
    const na = nb(e.a), nbb = nb(e.b); let com = 0; for (const q of na) if (nbb.has(q)) com++;
    if (com > 2) continue;
    // Sin caras volteadas.
    let bad = false;
    for (const [v, o] of [[e.a, e.b], [e.b, e.a]]) for (const t of vt[v]) {
      if (tri[t].includes(o)) continue;
      const p0 = plane(tri[t]), old = V[v]; V[v] = e.p; const p1 = plane(tri[t]); V[v] = old;
      if (!p1 || (p0 && p0[0] * p1[0] + p0[1] * p1[1] + p0[2] * p1[2] < 0.25)) { bad = true; break; }
    }
    if (bad) continue;
    V[e.a] = e.p; for (let i = 0; i < 10; i++) Q[e.a * 10 + i] += Q[e.b * 10 + i];
    alive[e.b] = 0; ver[e.a]++;
    for (const t of vt[e.b]) { if (tri[t].includes(e.a)) { ta[t] = 0; count--; for (const q of tri[t]) if (q !== e.b) vt[q].delete(t); } else { tri[t] = tri[t].map((q) => (q === e.b ? e.a : q)); vt[e.a].add(t); } }
    vt[e.b].clear();
    for (const q of nb(e.a)) edge(e.a, q);
  }
  const map = new Int32Array(n).fill(-1), OV = [], OT = [];
  tri.forEach((t, k) => { if (!ta[k]) return; OT.push(t.map((v) => { if (map[v] < 0) { map[v] = OV.length; OV.push(V[v]); } return map[v]; })); });
  return { V: OV, T: OT };
}

/** Oclusión ambiental a partir del propio campo de distancias. */
export function ambient(f, p, n) {
  let o = 0;
  for (const [h, w] of [[0.02, 0.5], [0.05, 0.9], [0.11, 0.8], [0.2, 0.6]]) o += w * max(0, h - f(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h)) / h;
  return clamp(1 - o * 0.42, 0.18, 1);
}

/** Distancia a la caja que envuelve las primitivas de una región (para mallar por partes). */
export function bounds(layers, pad = 0.05) {
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  const add = (c, r) => { for (let a = 0; a < 3; a++) { lo[a] = min(lo[a], c[a] - r); hi[a] = max(hi[a], c[a] + r); } };
  for (const l of layers) for (const p of l.prims) {
    if (p.sub) continue;
    if (p.t === 'cone') { add(p.a, p.r1); add(p.b, p.r2 ?? p.r1); } else if (p.t === 'ell') add(p.c, max(...p.r)); else if (p.t === 'box') add(p.c, hypot(...p.h)); else add(p.c, max(...p.R) + p.r);
  }
  return [lo.map((v) => v - pad), hi.map((v) => v + pad)];
}

export { grad, PI };
