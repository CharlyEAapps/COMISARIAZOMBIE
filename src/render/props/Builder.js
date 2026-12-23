import * as THREE from 'three';
import { spriteUV, spriteAspect } from './Atlas.js';

// Constructor de geometría para props: acumula primitivas (cajas, cilindros, esferas, quads de
// sprite) ya transformadas a coordenadas de mundo y con color por vértice, en "capas" que luego
// se fusionan en una malla por capa:
//   solid  → MeshStandardMaterial con vertexColors (casi todo)
//   glow   → emisivo sin iluminación (lámparas, faros, luces de estado)
//   red / blue → luces de sirena (se pueden hacer parpadear por separado)
//   glass  → cristal translúcido
//   sign   → rótulos con textura de atlas (iluminados)
//   screen → pantallas con textura de atlas (emisivas)

export const COLOR_LAYERS = ['solid', 'glow', 'red', 'blue', 'glass'];
export const UV_LAYERS = ['sign', 'screen'];

const mk = (g) => ({ pos: g.attributes.position.array, nor: g.attributes.normal.array });
const BOX = mk(new THREE.BoxGeometry(1, 1, 1).toNonIndexed());
const cylTemplates = new Map();
const cylTemplate = (seg) => {
  if (!cylTemplates.has(seg)) cylTemplates.set(seg, mk(new THREE.CylinderGeometry(0.5, 0.5, 1, seg, 1).toNonIndexed()));
  return cylTemplates.get(seg);
};
const sphereTemplates = new Map();
const sphereTemplate = (seg) => {
  if (!sphereTemplates.has(seg)) sphereTemplates.set(seg, mk(new THREE.SphereGeometry(0.5, seg, Math.max(4, seg - 3)).toNonIndexed()));
  return sphereTemplates.get(seg);
};

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _T = new THREE.Matrix4();
const _R = new THREE.Matrix4();
const _E = new THREE.Euler();
const _rt = new THREE.Matrix4();
const _col = new THREE.Color();
const colorCache = new Map();
function rgb(c) {
  if (Array.isArray(c)) return c; // color lineal ya calculado
  let v = colorCache.get(c);
  if (!v) { _col.set(c); v = [_col.r, _col.g, _col.b]; colorCache.set(c, v); }
  return v;
}

/** Generador pseudoaleatorio determinista (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- materiales físicos por color
/** [metal, rugosidad] de cada clase de material (atributo aPbr; 0,0 = el del material de three). */
export const PBR = {
  metal: [0.85, 0.38], cromo: [1, 0.2], hierro: [0.7, 0.5], pintura: [0, 0.24], plastico: [0, 0.46],
  madera: [0, 0.58], tela: [0, 0.96], goma: [0, 0.78], papel: [0, 0.94], ceramica: [0, 0.16], mate: [0, 0.82], hoja: [0, 0.7],
};
const BY_COLOR = new Map([
  [0xb4bcc6, 'metal'], [0xd3d9df, 'metal'], [0x6c7580, 'metal'], [0x3e444c, 'hierro'], [0x484f58, 'hierro'], [0x5a6270, 'metal'], [0x24272c, 'goma'],
  [0xc79a64, 'madera'], [0xe0bd8c, 'madera'], [0x8a5e3a, 'madera'], [0x5e3d26, 'madera'], [0xfaf8f0, 'papel'], [0xe6e2d2, 'papel'],
  [0xc89c62, 'papel'], [0xa57c46, 'papel'], [0xdcb87e, 'papel'], [0xc9714a, 'mate'], [0xc4c4c0, 'mate'],
]);
/** Clase de material de un color: tabla de la paleta o, si no está, grises azulados = metal. */
export function pbrOf(color, fallback = 'plastico') {
  if (typeof color !== 'number') return fallback;
  const k = BY_COLOR.get(color);
  if (k) return k;
  const r = (color >> 16) & 255, g = (color >> 8) & 255, b = color & 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx - mn < 26 && b >= r && mx > 60 && mx < 225) return 'metal';
  if (r > g * 1.25 && g > b * 1.15 && mx < 210 && mx - mn > 40) return 'madera';
  return fallback;
}

// Plantilla de caja biselada: 24 vértices (3 por esquina, uno por cara) y 44 triángulos. Las
// normales de cada cara se interpolan por el bisel, así que el canto queda redondeado y brilla.
const BEVEL = (() => {
  const v = [], tri = [], at = (x, y, z, a) => ((x > 0 ? 4 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 1 : 0)) * 3 + a;
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) for (let a = 0; a < 3; a++) v.push([x, y, z, a]);
  const quad = (a, b, c, d) => tri.push([a, b, c], [a, c, d]);
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, r]) => { const c = [0, 0, 0]; c[a] = s; c[(a + 1) % 3] = p; c[(a + 2) % 3] = r; return at(...c, a); });
    quad(...q);
  }
  for (let e = 0; e < 3; e++) for (const p of [-1, 1]) for (const r of [-1, 1]) {
    const a = (e + 1) % 3, b = (e + 2) % 3, c = (s) => { const o = [0, 0, 0]; o[e] = s; o[a] = p; o[b] = r; return o; };
    quad(at(...c(-1), a), at(...c(1), a), at(...c(1), b), at(...c(-1), b));
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri.push([at(x, y, z, 0), at(x, y, z, 1), at(x, y, z, 2)]);
  // Orientación hacia fuera (sólido convexo centrado en el origen).
  const P = (k) => { const [x, y, z, a] = v[k], b = 0.8; return [a === 0 ? x : x * b, a === 1 ? y : y * b, a === 2 ? z : z * b]; };
  for (const t of tri) {
    const [A, B, C] = t.map(P), u = B.map((q, i) => q - A[i]), w = C.map((q, i) => q - A[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (n[0] * (A[0] + B[0] + C[0]) + n[1] * (A[1] + B[1] + C[1]) + n[2] * (A[2] + B[2] + C[2]) < 0) [t[1], t[2]] = [t[2], t[1]];
  }
  return { v, idx: tri.flat() };
})();

export class PropBuilder {
  /** @param {{ bevel?: boolean, fine?: boolean }} [opts] bevel: biselar las cajas y usar geometría indexada (mapa); fine: también las piezas de milímetros (armas de cerca). */
  constructor(opts = {}) {
    this.bevel = !!opts.bevel;
    this.round = opts.round ?? this.bevel; // más segmentos en cilindros y esferas
    this.fine = !!opts.fine;
    this.matClass = null; // clase de material por defecto del prop en curso (ver PBR)
    this.layers = {};
    for (const n of COLOR_LAYERS) this.layers[n] = { pos: [], nor: [], col: [], pbr: [], idx: this.bevel ? [] : null };
    for (const n of UV_LAYERS) this.layers[n] = { pos: [], nor: [], uv: [] };
    this._pb = PBR.plastico;
    this._noIdx = false;
    this.mat = new THREE.Matrix4();
    this.stack = [];
    this.lights = [];     // { type, x, y, z, color }
    this.interacts = [];  // { type, label, x, z }
    this.resetBounds();
  }

  resetBounds() {
    this.bounds = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  }

  /** Fija la transformación raíz (mundo) antes de construir un prop. */
  root(x, y, z, ry = 0) {
    this.stack.length = 0;
    this.mat.makeTranslation(x, y, z);
    if (ry) this.mat.multiply(_R.makeRotationY(ry));
  }
  push(x = 0, y = 0, z = 0, ry = 0) {
    this.stack.push(this.mat.clone());
    this.mat.multiply(_T.makeTranslation(x, y, z));
    if (ry) this.mat.multiply(_R.makeRotationY(ry));
  }
  pop() { this.mat = this.stack.pop(); }

  _rt(x, y, z, o) {
    _rt.copy(this.mat).multiply(_T.makeTranslation(x, y, z));
    if (o && (o.rx || o.ry || o.rz)) _rt.multiply(_R.makeRotationFromEuler(_E.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')));
    return _rt;
  }

  _vert(L, rt, px, py, pz, nx, ny, nz, c, m) {
    _v.set(px, py, pz).applyMatrix4(rt);
    L.pos.push(_v.x, _v.y, _v.z);
    _n.set(nx, ny, nz).transformDirection(rt);
    L.nor.push(_n.x, _n.y, _n.z);
    if (c) {
      L.col.push(c[0] * m, c[1] * m, c[2] * m);
      // Los modelos que escriben vértices a mano no ponen aPbr: se rellena con ceros.
      const n = L.pos.length / 3 - 1;
      while (L.pbr.length < n * 2) L.pbr.push(0);
      L.pbr.push(this._pb[0], this._pb[1]);
      if (L.idx && !this._noIdx) L.idx.push(n);
    }
    const b = this.bounds;
    if (_v.x < b.minX) b.minX = _v.x; if (_v.x > b.maxX) b.maxX = _v.x;
    if (_v.y < b.minY) b.minY = _v.y; if (_v.y > b.maxY) b.maxY = _v.y;
    if (_v.z < b.minZ) b.minZ = _v.z; if (_v.z > b.maxZ) b.maxZ = _v.z;
  }

  /** Fija [metal, rugosidad] de la primitiva que se va a añadir. */
  _mat(color, o) { this._pb = PBR[o.mat ?? BY_COLOR.get(color) ?? this.matClass ?? pbrOf(color)] ?? PBR.plastico; }

  /**
   * Caja. (x, y, z) = centro de la base; w/h/d = tamaño en X/Y/Z.
   * o: { layer, ao, rx, ry, rz (rotación sobre la base), ox, oy, oz (desplazamiento previo a rotar) }
   */
  box(x, y, z, w, h, d, color, o = {}) {
    const L = this.layers[o.layer || 'solid'];
    const rt = this._rt(x, y, z, o);
    const c = rgb(color);
    const ao = o.ao ?? 0.16;
    const ox = o.ox || 0, oy = (o.oy || 0) + h / 2, oz = o.oz || 0;
    this._mat(color, o);
    const mn = Math.min(w, h, d);
    if (L.idx && mn > (this.fine ? 0.007 : 0.045) && o.bevel !== 0 && (o.layer ?? 'solid') === 'solid') {
      const bv = Math.min(o.bevel ?? (this.fine ? Math.min(0.006, mn * 0.2) : Math.max(0.007, Math.min(0.035, mn * 0.1))), mn * 0.45), base = L.pos.length / 3;
      const hw = w / 2, hh = h / 2, hd = d / 2;
      this._noIdx = true;
      for (const [sx, sy, sz, a] of BEVEL.v) {
        const py = sy * (a === 1 ? hh : hh - bv);
        this._vert(L, rt, sx * (a === 0 ? hw : hw - bv) + ox, py + oy, sz * (a === 2 ? hd : hd - bv) + oz, a === 0 ? sx : 0, a === 1 ? sy : 0, a === 2 ? sz : 0, c, 1 - ao * (0.5 - py / h));
      }
      this._noIdx = false;
      for (const i of BEVEL.idx) L.idx.push(base + i);
      return;
    }
    const P = BOX.pos, N = BOX.nor;
    for (let k = 0; k < P.length; k += 3) {
      this._vert(L, rt, P[k] * w + ox, P[k + 1] * h + oy, P[k + 2] * d + oz, N[k], N[k + 1], N[k + 2], c, 1 - ao * (0.5 - P[k + 1]));
    }
  }

  /** Cilindro/cono (eje Y). (x, y, z) = centro de la base. */
  cyl(x, y, z, rTop, rBot, h, color, seg = 10, o = {}) {
    const L = this.layers[o.layer || 'solid'];
    const rt = this._rt(x, y, z, o);
    const c = rgb(color);
    const ao = o.ao ?? 0.12;
    this._mat(color, o);
    const t = cylTemplate(this.round && seg >= 8 ? Math.round(seg * 1.5) : seg);
    const slope = (rBot - rTop) / h;
    const ox = o.ox || 0, oy = (o.oy || 0) + h / 2, oz = o.oz || 0;
    const P = t.pos, N = t.nor;
    for (let k = 0; k < P.length; k += 3) {
      const r = (P[k + 1] > 0 ? rTop : rBot) * 2;
      let nx = N[k], ny = N[k + 1], nz = N[k + 2];
      if (Math.abs(ny) < 0.5) { ny = slope; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; }
      this._vert(L, rt, P[k] * r + ox, P[k + 1] * h + oy, P[k + 2] * r + oz, nx, ny, nz, c, 1 - ao * (0.5 - P[k + 1]));
    }
  }

  /** Esfera (o elipsoide). (x, y, z) = centro de la base; d = diámetro (dx, dy, dz). */
  sphere(x, y, z, dx, dy, dz, color, seg = 8, o = {}) {
    const L = this.layers[o.layer || 'solid'];
    const rt = this._rt(x, y, z, o);
    const c = rgb(color);
    const ao = o.ao ?? 0.18;
    this._mat(color, o);
    const t = sphereTemplate(this.round ? Math.max(12, seg + 4) : seg);
    const P = t.pos, N = t.nor;
    for (let k = 0; k < P.length; k += 3) {
      // Normal de elipsoide: la de la esfera dividida por la escala de cada eje, normalizada.
      let nx = N[k] / dx, ny = N[k + 1] / dy, nz = N[k + 2] / dz;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      this._vert(L, rt, P[k] * dx + (o.ox || 0), P[k + 1] * dy + dy / 2 + (o.oy || 0), P[k + 2] * dz + (o.oz || 0), nx, ny, nz, c, 1 - ao * (0.5 - P[k + 1]));
    }
  }

  /**
   * Malla libre con normales suaves (se parte la arista si el ángulo supera `crease` grados).
   * V = [[x, y, z]…] en espacio local; F = [[a, b, c, color, mat?]…] en sentido antihorario.
   */
  mesh(x, y, z, V, F, o = {}) {
    const L = this.layers[o.layer || 'solid'], rt = this._rt(x, y, z, o).clone(), cosC = Math.cos((o.crease ?? 42) * Math.PI / 180);
    const fn = F.map(([a, b, c]) => {
      const A = V[a], B = V[b], C = V[c], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
      return [n[0] / l, n[1] / l, n[2] / l, l];
    });
    const by = V.map(() => []);
    F.forEach((f, k) => { for (let q = 0; q < 3; q++) by[f[q]].push(k); });
    F.forEach((f, k) => {
      if (fn[k][3] < 1e-7) return;
      const c = rgb(f[3]);
      this._mat(f[3], { mat: f[4] ?? o.mat });
      for (let q = 0; q < 3; q++) {
        let nx = 0, ny = 0, nz = 0;
        for (const j of by[f[q]]) {
          if (fn[j][0] * fn[k][0] + fn[j][1] * fn[k][1] + fn[j][2] * fn[k][2] < cosC) continue;
          nx += fn[j][0] * fn[j][3]; ny += fn[j][1] * fn[j][3]; nz += fn[j][2] * fn[j][3];
        }
        const l = Math.hypot(nx, ny, nz) || 1, v = V[f[q]];
        this._vert(L, rt, v[0], v[1], v[2], nx / l, ny / l, nz / l, c, 1);
      }
    });
  }

  /**
   * Quad con un sprite del atlas, centrado en (cx, cy, cz) y mirando a +Z local.
   * o: { screen (capa emisiva), flipX, rx, ry, rz }
   */
  sprite(name, cx, cy, cz, w, h, o = {}) {
    const L = this.layers[o.screen ? 'screen' : 'sign'];
    const rt = this._rt(cx, cy, cz, o);
    const [u0, v0, u1, v1] = spriteUV(name);
    const a = o.flipX ? u1 : u0, bU = o.flipX ? u0 : u1;
    const hw = w / 2, hh = h / 2;
    const quad = [[-hw, -hh, a, v0], [hw, -hh, bU, v0], [hw, hh, bU, v1], [-hw, hh, a, v1]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const q = quad[i];
      this._vert(L, rt, q[0], q[1], 0, 0, 0, 1, null, 1);
      L.uv.push(q[2], q[3]);
    }
  }

  /** Igual que sprite() pero fijando el ancho y calculando el alto por la proporción del sprite. */
  spriteW(name, cx, cy, cz, w, o = {}) { this.sprite(name, cx, cy, cz, w, w / spriteAspect(name), o); return w / spriteAspect(name); }
  spriteH(name, cx, cy, cz, h, o = {}) { this.sprite(name, cx, cy, cz, h * spriteAspect(name), h, o); return h * spriteAspect(name); }

  /** Bandera ondulada: el sprite dividido en tiras con desplazamiento en Z. Arranca en (x, y, z) hacia +X. */
  flag(name, x, y, z, w, h, amp = 0.08, segs = 8, o = {}) {
    const L = this.layers.sign;
    const rt = this._rt(x, y, z, o);
    const [u0, v0, u1, v1] = spriteUV(name);
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs, t1 = (s + 1) / segs;
      const z0 = Math.sin(t0 * 6) * amp * t0, z1 = Math.sin(t1 * 6) * amp * t1;
      const xa = t0 * w, xb = t1 * w;
      const ua = u0 + (u1 - u0) * t0, ub = u0 + (u1 - u0) * t1;
      const quad = [[xa, 0, z0, ua, v0], [xb, 0, z1, ub, v0], [xb, h, z1, ub, v1], [xa, h, z0, ua, v1]];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const q = quad[i];
        this._vert(L, rt, q[0], q[1], q[2], 0, 0, 1, null, 1);
        L.uv.push(q[3], q[4]);
      }
    }
  }

  /** Registra una luz para el sistema de iluminación nocturna (posición en mundo). */
  light(type, x, y, z, color) {
    _v.set(x, y, z).applyMatrix4(this.mat);
    this.lights.push({ type, x: _v.x, y: _v.y, z: _v.z, color });
  }

  /** Registra un punto de interacción (posición del jugador en mundo, delante del objeto). */
  interact(type, label, x, z) {
    _v.set(x, 0, z).applyMatrix4(this.mat);
    this.interacts.push({ type, label, x: _v.x, z: _v.z });
  }

  /** Convierte una capa en BufferGeometry no indexada (o null si está vacía). */
  toGeometry(layerName) {
    const L = this.layers[layerName];
    if (!L.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(L.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(L.nor, 3));
    if (L.col) g.setAttribute('color', new THREE.Float32BufferAttribute(L.col, 3));
    if (layerName === 'solid') {
      while (L.pbr.length < (L.pos.length / 3) * 2) L.pbr.push(0);
      g.setAttribute('aPbr', new THREE.Float32BufferAttribute(L.pbr, 2));
    }
    if (L.idx) g.setIndex(L.idx.length < 65536 && L.pos.length / 3 < 65536 ? L.idx : new THREE.Uint32BufferAttribute(L.idx, 1));
    if (L.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(L.uv, 2));
    return g;
  }
}
