import * as THREE from 'three';
import { worldUniforms } from './WorldShading.js';
import { STATION, roomAt, SHAPES, shapeDist } from '../../systems/Station.js';

// Rejilla de luz horneada: un plano cenital del mapa (4 texeles por metro) con la irradiancia
// de las lámparas de las salas, las farolas y los focos construidos, calculada con rayos contra
// los muros (la luz sale por las puertas y no atraviesa paredes). Los shaders la leen con dos
// texturas, así que hay tantas luces como haga falta sin coste por luz.
//   A.rgb = interior (con el color de cada sala) · A.a = farolas · B.rg = dirección · B.b = focos
// Se guarda la raíz cuadrada (más precisión en las zonas oscuras).
const RES = 4, OCC = 8, MAX = 4;

export class LightGrid {
  constructor(grid) {
    this.grid = grid;
    const cs = grid.cellSize;
    this.w = grid.w * RES; this.h = grid.h * RES;
    this.sx = grid.w * cs; this.sz = grid.h * cs;
    const n = this.w * this.h;
    this.inR = new Float32Array(n); this.inG = new Float32Array(n); this.inB = new Float32Array(n);
    this.lamp = new Float32Array(n); this.foco = new Float32Array(n);
    this.dx = new Float32Array(n); this.dz = new Float32Array(n);
    this.fdx = new Float32Array(n); this.fdz = new Float32Array(n);
    this.a = new Uint8Array(n * 4); this.b = new Uint8Array(n * 4);
    const tex = (d) => {
      const t = new THREE.DataTexture(d, this.w, this.h, THREE.RGBAFormat);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      return t;
    };
    this.texA = tex(this.a); this.texB = tex(this.b);
    this.indoor = STATION.indoorMask ? this.indoorMask() : null;
    this.buildOccluders();
    worldUniforms.uLgA.value = this.texA;
    worldUniforms.uLgB.value = this.texB;
    worldUniforms.uLgMap.value.set(grid.originX, grid.originZ, 1 / this.sx, 1 / this.sz);
  }

  /**
   * Texeles bajo techo (255) con varios edificios. Muros y puertas exteriores se parten por la
   * mitad: el lado de la calle cuenta como fuera.
   */
  indoorMask() {
    const g = this.grid, out = new Uint8Array(this.w * this.h);
    const kind = (i, j) => { // 0 fuera, 1 dentro, 2 muro o puerta
      if (!g.inBounds(i, j)) return 0;
      const ch = g.chars[g.index(i, j)];
      if (ch === '#' || ch === 'D') return 2;
      return g.tiles[ch].floor === 'interior' && roomAt(i, j) ? 1 : 0;
    };
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const sd = SHAPES.length ? shapeDist((x + 0.5) / RES, (y + 0.5) / RES) : null;
      if (sd !== null) { out[y * this.w + x] = sd > 0 ? 255 : 0; continue; }
      const i = (x / RES) | 0, j = (y / RES) | 0, k = kind(i, j);
      let inside = k > 0;
      if (k === 2) {
        const a = i + (x % RES < RES / 2 ? -1 : 1), b = j + (y % RES < RES / 2 ? -1 : 1);
        inside = kind(a, j) > 0 && kind(i, b) > 0 && kind(a, b) > 0;
      }
      out[y * this.w + x] = inside ? 255 : 0;
    }
    return out;
  }

  /** Mapa de bits (OCC por metro) con los muros altos, a su grosor real. */
  buildOccluders() {
    const g = this.grid, w = this.ow = g.w * OCC, h = this.oh = g.h * OCC;
    const occ = this.occ = new Uint8Array(w * h);
    const S = OCC / g.cellSize;
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
      const k = g.index(i, j);
      if (g.chars[k] !== '#') continue;
      for (let b = g.boxStart[k], e = b + g.boxCount[k]; b < e; b++) {
        const o = b * 4;
        const x0 = Math.round((g.boxes[o] - g.originX) * S), z0 = Math.round((g.boxes[o + 1] - g.originZ) * S);
        const x1 = Math.round((g.boxes[o + 2] - g.originX) * S), z1 = Math.round((g.boxes[o + 3] - g.originZ) * S);
        for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) occ[z * w + x] = 1;
      }
    }
  }

  /** ¿Se ven los puntos a y b (metros desde el origen)? Marcha por el mapa de bits. */
  visible(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
    const n = Math.ceil(d * OCC * 0.9), w = this.ow, occ = this.occ;
    for (let s = 1; s < n; s++) {
      const t = s / n;
      if (occ[(((az + dz * t) * OCC) | 0) * w + (((ax + dx * t) * OCC) | 0)]) return false;
    }
    return true;
  }

  /**
   * Suma una luz. (x, z) en mundo, `r` alcance, `y` altura, `e` intensidad, color [r,g,b] o null
   * (canal de farolas o focos).
   */
  add(chan, x, z, { r, y = 2.3, e = 1, color = null }) {
    const g = this.grid, lx = x - g.originX, lz = z - g.originZ, W = this.w, H = this.h;
    const i0 = Math.max(0, Math.floor((lx - r) * RES)), i1 = Math.min(W - 1, Math.ceil((lx + r) * RES));
    const j0 = Math.max(0, Math.floor((lz - r) * RES)), j1 = Math.min(H - 1, Math.ceil((lz + r) * RES));
    const dX = chan === 'foco' ? this.fdx : this.dx, dZ = chan === 'foco' ? this.fdz : this.dz;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) / RES, pz = (j + 0.5) / RES;
      const ddx = lx - px, ddz = lz - pz, d2 = ddx * ddx + ddz * ddz;
      if (d2 > r * r) continue;
      if (!this.visible(px, pz, lx, lz)) continue;
      const win = 1 - (d2 / (r * r)) ** 2, D = d2 + y * y;
      const v = e * y * y / D * (0.35 + 0.65 * y / Math.sqrt(D)) * win * win;
      const k = j * W + i, l = Math.sqrt(D);
      if (chan === 'in') { this.inR[k] += v * color[0]; this.inG[k] += v * color[1]; this.inB[k] += v * color[2]; } else this[chan][k] += v;
      dX[k] += (ddx / l) * v; dZ[k] += (ddz / l) * v;
    }
  }

  /** Lámparas y farolas fijas. `interior`: [{x,z,r,e,color}], `lamps`: [{x,z}]. */
  bakeStatic(interior, lamps, cfg) {
    for (const a of [this.inR, this.inG, this.inB, this.lamp, this.dx, this.dz]) a.fill(0);
    for (const l of interior) this.add('in', l.x, l.z, l);
    for (const l of lamps) this.add('lamp', l.x, l.z, cfg.lamp);
    for (const a of [this.inR, this.inG, this.inB, this.lamp]) this.bleed(a);
    this.upload();
  }

  /** Focos construidos (se rehace solo al cambiar las construcciones). */
  bakeFocos(list, cfg) {
    this.foco.fill(0); this.fdx.fill(0); this.fdz.fill(0);
    for (const f of list) this.add('foco', f.cx, f.cz, cfg.foco);
    this.bleed(this.foco);
    this.upload();
  }

  /** Suaviza y extiende la luz a los texeles de dentro de los muros (evita ribetes oscuros). */
  bleed(a) {
    const W = this.w, H = this.h, t = this._tmp ??= new Float32Array(a.length);
    const step = OCC / RES;
    const solid = this._solid ??= (() => {
      const s = new Uint8Array(a.length);
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) s[j * W + i] = this.occ[((j + 0.5) * step | 0) * this.ow + ((i + 0.5) * step | 0)];
      return s;
    })();
    t.set(a);
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      const k = j * W + i;
      let s = solid[k] ? 0 : t[k] * 2, n = solid[k] ? 0 : 2;
      for (const o of [-1, 1, -W, W]) if (!solid[k + o]) { s += t[k + o]; n++; }
      if (n) a[k] = s / n;
    }
  }

  upload() {
    const { a, b } = this, n = this.w * this.h;
    const q = (v) => Math.min(255, Math.sqrt(Math.max(0, v) / MAX) * 255);
    for (let k = 0; k < n; k++) {
      const o = k * 4;
      a[o] = q(this.inR[k]); a[o + 1] = q(this.inG[k]); a[o + 2] = q(this.inB[k]); a[o + 3] = q(this.lamp[k]);
      const dx = this.dx[k] + this.fdx[k], dz = this.dz[k] + this.fdz[k];
      const s = (this.inR[k] + this.inG[k] + this.inB[k]) / 3 + this.lamp[k] + this.foco[k] + 1e-4;
      b[o] = 127.5 + 127 * Math.max(-1, Math.min(1, dx / s)); b[o + 1] = 127.5 + 127 * Math.max(-1, Math.min(1, dz / s));
      b[o + 2] = q(this.foco[k]); b[o + 3] = this.indoor ? this.indoor[k] : 255;
    }
    this.texA.needsUpdate = this.texB.needsUpdate = true;
  }

  dispose() { this.texA.dispose(); this.texB.dispose(); }
}
