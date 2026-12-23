import { STATION, ROOMS_LIST, roomAt, roomSigns, SHAPES } from '../../systems/Station.js';
import { rng } from './Builder.js';
import { C } from './common.js';

// Fachadas de un escenario con varios edificios: ventanas por fuera y por dentro, aleros y cornisas.
// Cómo es cada edificio lo dice station.json → acabados (mismo orden que `buildings`); el color y la
// textura del muro los pone Ground.wallFx. La comisaría no tiene `acabados` y no pasa por aquí.

const hex = (s) => parseInt(s.slice(1), 16);
/** Muebles que llegan a media pared y taparían una ventana. */
const TALL = /armero|armario|estanter|taquilla|vending|servidor|cajas|consola|litera|trastos|archivador|cafetera|fuente|camillas/;

/** Lista de edificios con acabado: los rectangulares y las residencias achaflanadas. */
export const EDIFICIOS = (STATION.acabados ?? []).map((a, n) => ({ ...a, rect: STATION.buildings[n], index: n }));
for (const s of SHAPES) if (s.room.acabado) EDIFICIOS.push({ ...s.room.acabado, rect: [s.x0, s.y0, s.x1, s.y1], shape: s, index: EDIFICIOS.length });

/** Edificio al que pertenece la celda de muro (i, j), o null. */
export function edificioAt(i, j) {
  for (const e of EDIFICIOS) if (i >= e.rect[0] && i <= e.rect[2] && j >= e.rect[1] && j <= e.rect[3]) return e;
  return null;
}

/** Tramos rectos de un edificio achaflanado: { x, z (centro, celdas), len, ry }, con los huecos de las puertas. */
export function shapeSegments(s) {
  const X0 = s.x0 + 0.5, X1 = s.x1 + 0.5, Y0 = s.y0 + 0.5, Y1 = s.y1 + 0.5, c = s.c, out = [], J = 0.12;
  const doors = s.room.shape.doors;
  const side = (fixed, from, to, alongX) => {
    let a = from;
    const gaps = doors.filter(([x0, y0]) => (alongX ? Math.abs(y0 + 0.5 - fixed) : Math.abs(x0 + 0.5 - fixed)) < 0.1).map(([x0, y0, x1, y1]) => (alongX ? [x0, x1 + 1] : [y0, y1 + 1])).sort((p, q) => p[0] - q[0]);
    for (const [g0, g1] of [...gaps, [to, to]]) {
      if (g0 - a > 0.05) { const m = (a + g0) / 2; out.push({ x: alongX ? m : fixed, z: alongX ? fixed : m, len: g0 - a + (gaps.length ? 0 : J), ry: alongX ? 0 : Math.PI / 2 }); }
      a = g1;
    }
  };
  side(Y0, X0 + c, X1 - c, true); side(Y1, X0 + c, X1 - c, true); side(X0, Y0 + c, Y1 - c, false); side(X1, Y0 + c, Y1 - c, false);
  const len = c * Math.SQRT2 + J, h = c / 2;
  for (const [x, z, ry] of [[X0 + h, Y0 + h, Math.PI / 4], [X1 - h, Y0 + h, -Math.PI / 4], [X0 + h, Y1 - h, -Math.PI / 4], [X1 - h, Y1 - h, Math.PI / 4]]) out.push({ x, z, len, ry, diag: true });
  return out;
}

/** Lados de un edificio: normal hacia fuera (nx, nz) y tramos de muro que dan a la calle, en celdas. */
function sides(grid, e) {
  const [x0, y0, x1, y1] = e.rect, out = [];
  const isWall = (i, j) => grid.chars[grid.index(i, j)] === '#', open = (i, j) => grid.inBounds(i, j) && !roomAt(i, j) && !'#D'.includes(grid.chars[grid.index(i, j)]);
  for (const [name, n, cell, nx, nz] of [['S', x1 - x0 + 1, (k) => [x0 + k, y1], 0, 1], ['N', x1 - x0 + 1, (k) => [x0 + k, y0], 0, -1], ['W', y1 - y0 + 1, (k) => [x0, y0 + k], -1, 0], ['E', y1 - y0 + 1, (k) => [x1, y0 + k], 1, 0]]) {
    const o = name === 'S' || name === 'N' ? x0 : y0; let from = -1;
    for (let k = 0; k <= n; k++) {
      const [i, j] = cell(Math.min(k, n - 1)), ok = k < n && isWall(i, j) && open(i + nx, j + nz);
      if (ok && from < 0) from = k;
      if (!ok && from >= 0) { out.push({ name, nx, nz, a: o + from + (from === 0 ? 0.35 : 0), b: o + k - (k === n ? 0.35 : 0), // el muro no llega al borde de la celda
         fixed: name === 'S' ? y1 + 0.65 : name === 'N' ? y0 + 0.35 : name === 'W' ? x0 + 0.35 : x1 + 0.65 }); from = -1; }
    }
  }
  return out;
}
const RY = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };

/** Ventana de aluminio con vierteaguas; la persiana queda a una altura distinta en cada una. */
function windowOut(b, v, rnd) {
  const { w = 1.3, h = 1.0, y = 1.1 } = v, fr = hex(v.marco ?? '#f1f1ec');
  b.box(0, y - 0.05, 0.012, w + 0.12, h + 0.1, 0.05, fr, { ao: 0, mat: 'pintura' });
  b.box(0, y, 0.034, w, h, 0.012, 0x22323e, { mat: 'ceramica', ao: 0.25 });
  b.box(0, y, 0.045, 0.045, h, 0.02, fr, { ao: 0 }); if (h > 1.15) b.box(0, y + h * 0.68, 0.045, w, 0.04, 0.02, fr, { ao: 0 });
  b.box(0, y - 0.09, 0.09, w + 0.2, 0.05, 0.2, 0xd8d2c4, { mat: 'mate' });
  const p = rnd();
  if (p < 0.6) { const d = h * (0.15 + p); for (let k = 0; k < d / 0.09; k++) b.box(0, y + h - (k + 1) * 0.09, 0.048, w - 0.02, 0.078, 0.014, 0xcfc8b6, { ao: 0, bevel: 0 }); }
  if (v.vinilos) for (let k = 0; k < 3; k++) b.sphere(-w * 0.32 + k * w * 0.3, y + 0.1 + rnd() * 0.3, 0.04, 0.2, 0.2, 0.012, [0xd24a3e, 0xeab43c, 0x4f9a68, 0x2f7fc0][(rnd() * 4) | 0], 8, { ao: 0 });
  if (v.lamas) for (let k = 0; k < 6; k++) b.box(-w / 2 - 0.3 + (k * (w + 0.6)) / 5, y - 0.2, 0.16, 0.05, h + 0.4, 0.16, hex(v.lamas), { mat: 'pintura' });
}
/** La misma ventana vista desde dentro: cristal con cielo, alféizar y estor. */
function windowIn(b, w, rnd) {
  const h = 0.95, y = 1.12;
  b.box(0, y - 0.05, 0.01, w + 0.1, h + 0.1, 0.04, C.white, { ao: 0, mat: 'pintura' }); b.box(0, y, 0.026, w, h, 0.012, 0x86b4cc, { mat: 'ceramica', ao: 0.1 });
  b.box(0, y, 0.034, 0.045, h, 0.02, C.white, { ao: 0 }); b.box(0, y - 0.09, 0.08, w + 0.16, 0.045, 0.18, C.white);
  b.box(0, y + h - 0.02, 0.05, w + 0.06, 0.07, 0.07, 0xd8d2c4); const d = 0.12 + rnd() * 0.45; b.box(0, y + h - d, 0.045, w - 0.04, d, 0.012, 0xefe6cc, { mat: 'tela', ao: 0 });
}
/** Reparte huecos de `w` metros cada `step` en [a, b] evitando los intervalos ocupados. */
function spread(a, b, w, step, busy) {
  const out = [], n = Math.floor((b - a - 0.3) / step); if (n < 1) return out;
  for (let k = 0; k < n; k++) { const c = a + ((k + 0.5) * (b - a)) / n; if (!busy.some(([p, q]) => c + w / 2 + 0.12 > p && c - w / 2 - 0.12 < q)) out.push(c); }
  return out;
}
/** Alero de teja: tablero inclinado y tejas curvas; `L` metros centrados, hacia +Z. */
function tiles(b, L, rnd) {
  const n = Math.round(L / 0.24), R = [0xb5593a, 0xc2683f, 0xa34d33, 0xcb7a50];
  b.box(0, 2.62, -0.2, L, 0.05, 0.8, 0x8a5a3c, { rx: 0.42, oz: 0.35, mat: 'madera' });
  for (let k = 0; k < n; k++) b.cyl(-L / 2 + ((k + 0.5) * L) / n, 2.71, -0.18, 0.085, 0.1, 0.84, R[(rnd() * 4) | 0], 7, { rx: 0.42 + Math.PI / 2, mat: 'mate', ao: 0.1 });
}

/** Construye los añadidos de fachada del edificio `e` en `b`. */
export function buildBuilding(b, grid, e) {
  const wx = (u) => grid.originX + u * grid.cellSize, wz = (v) => grid.originZ + v * grid.cellSize, rnd = rng(700 + e.index);
  const v = e.ventana, libre = e.libre ?? [];
  if (e.shape) {
    for (const s of shapeSegments(e.shape)) {
      const cx = (e.rect[0] + e.rect[2] + 1) / 2, cz = (e.rect[1] + e.rect[3] + 1) / 2;
      let ry = s.ry; if (Math.sin(ry) * (s.x - cx) + Math.cos(ry) * (s.z - cz) < 0) ry += Math.PI; // hacia fuera
      const at = (d, r) => b.root(wx(s.x + Math.sin(ry) * d), 0, wz(s.z + Math.cos(ry) * d), r);
      at(0.15, ry); b.box(0, 2.42, 0.12, s.len + 0.15, 0.2, 0.26, hex(e.cornisa ?? '#f1f1ec'), { mat: 'mate' });
      if (v && s.len > 2 && Math.cos(ry) > -0.2) for (const c of spread(-s.len / 2, s.len / 2, v.w, v.paso, [])) { at(0.15, ry); b.push(c, 0, 0); windowOut(b, v, rnd); b.pop(); }
      if (s.len > 2 && Math.cos(ry) < 0.8) for (const c of spread(-s.len / 2, s.len / 2, 1.2, 2.2, [])) { at(-0.15, ry + Math.PI); b.push(c, 0, 0); windowIn(b, 1.2, rnd); b.pop(); }
    }
    return;
  }
  const S = sides(grid, e);
  for (const s of S) {
    const ns = s.name === 'S' || s.name === 'N', L = s.b - s.a, m = (s.a + s.b) / 2;
    b.root(ns ? wx(m) : wx(s.fixed), 0, ns ? wz(s.fixed) : wz(m), RY[s.name]);
    if (e.alero === 'teja') tiles(b, L + 0.1, rnd);
    else if (e.cornisa) b.box(0, 2.44, 0.06, L + 0.24, 0.18, 0.16, hex(e.cornisa), { mat: 'mate' });
    // La cámara mira al norte: las fachadas norte no se ven nunca.
    if (!v || s.name === 'N') continue;
    const busy = libre.filter((q) => q[0] === s.name).map((q) => [q[1], q[2]]);
    for (const c of spread(s.a, s.b, v.w ?? 1.3, v.paso ?? 2.6, busy)) { b.root(ns ? wx(c) : wx(s.fixed), 0, ns ? wz(s.fixed) : wz(c), RY[s.name]); windowOut(b, v, rnd); }
  }
  // Ventanas interiores: solo donde la pared da a la calle y está libre.
  for (const r of ROOMS_LIST) {
    if (!r.rect || r.shape || e.sinInterior) continue;
    const [x0, y0, x1, y1] = r.rect; if (edificioAt(x0, y0) !== e) continue;
    for (const s of S) {
      const wall = s.name, ns = wall === 'N';
      if (wall === 'S' || (ns ? y0 - 1 !== e.rect[1] : wall === 'W' ? x0 - 1 !== e.rect[0] : x1 + 1 !== e.rect[2])) continue;
      const o = ns ? x0 : y0, a = Math.max(s.a, o), z = Math.min(s.b, ns ? x1 + 1 : y1 + 1); if (z - a < 1.5) continue;
      const busy = [];
      for (const d of r.decor ?? []) if (d.wall === wall && d.type !== 'fluorescente') busy.push([o + d.at - (d.w ?? 0.5) / 2, o + d.at + (d.w ?? 0.5) / 2]);
      if (ns) for (const q of roomSigns(r)) if (Math.abs(q.z - (y0 - 0.35)) < 0.3) busy.push([q.x - 0.78, q.x + 0.78]);
      for (const f of r.furniture ?? []) {
        if (!TALL.test([f.type, ...(f.byLevel ?? [])].join())) continue;
        const w = f.w ?? 1, h = f.h ?? 1; if (ns ? f.y === 0 : wall === 'W' ? f.x === 0 : x0 + f.x + w - 1 === x1) busy.push(ns ? [o + f.x, o + f.x + w] : [o + f.y, o + f.y + h]);
      }
      for (const c of spread(a, z, 1.15, 1.6, busy)) { b.root(ns ? wx(c) : wx(wall === 'W' ? x0 - 0.35 : x1 + 1.35), 0, ns ? wz(y0 - 0.35) : wz(c), ns ? 0 : wall === 'W' ? Math.PI / 2 : -Math.PI / 2); windowIn(b, 1.15, rnd); }
    }
  }
}
