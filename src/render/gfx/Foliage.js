import * as THREE from 'three';
import { rng } from '../props/Builder.js';
import { worldUniforms } from './WorldShading.js';
import { withCutaway } from '../Cutaway.js';
import { chunkKey } from './Chunks.js';

// Vegetación con viento: briznas de hierba (instanciadas por parcelas para recortar las que no
// se ven) y copas de árbol y arbustos hechas de racimos de hojas. El balanceo va en el vertex shader.

const SWAY = (k) => /* glsl */`
  #include <begin_vertex>
  { vec4 wp = modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
    float s = sin(uTimeW * 1.7 + wp.x * .55 + wp.z * .4) * .6 + sin(uTimeW * 3.1 + wp.z * 1.3 + position.x * 3.) * .4;
    float a = (1. + uWet * 1.6) * ${k};
    transformed.x += s * a * WEIGHT; transformed.z += s * a * .5 * WEIGHT; }`;

function foliageMaterial(k, weight, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  m.userData.fx = { key: `hoja${k}`, grime: 0, foot: 0, wet: 0.4 };
  // Las copas altas (pinos) se recortan cuando tapan al jugador, como los muros.
  const base = opts.cut ? withCutaway(m).onBeforeCompile : THREE.MeshStandardMaterial.prototype.onBeforeCompile;
  m.onBeforeCompile = function compile(sh) {
    base.call(this, sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTimeW; uniform float uWet;')
      .replace('#include <begin_vertex>', SWAY(k.toFixed(3)).replaceAll('WEIGHT', weight));
    // Hojas translúcidas: la cara de atrás no se queda negra.
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      normal = normalize(vNormal);`);
  };
  m.customProgramCacheKey = () => `follaje${k}${opts.cut ? 'c' : ''}`;
  return m;
}

/** Mata de hierba: `n` briznas curvas (2 triángulos cada una) con degradado de la base a la punta. */
function tuftGeometry(n, h, seed) {
  const r = rng(seed), pos = [], nor = [], col = [];
  for (let k = 0; k < n; k++) {
    const a = r() * 6.283, d = r() * 0.13, x = Math.cos(a) * d, z = Math.sin(a) * d, H = h * (0.55 + r() * 0.6), w = 0.013 + r() * 0.012;
    const la = r() * 6.283, lean = H * (0.25 + r() * 0.5), px = Math.cos(la + 1.57) * w, pz = Math.sin(la + 1.57) * w;
    const mx = x + Math.cos(la) * lean * 0.35, mz = z + Math.sin(la) * lean * 0.35, tx = x + Math.cos(la) * lean, tz = z + Math.sin(la) * lean;
    const A = [x - px, 0, z - pz], B = [x + px, 0, z + pz], M1 = [mx - px * 0.7, H * 0.6, mz - pz * 0.7], M2 = [mx + px * 0.7, H * 0.6, mz + pz * 0.7], T = [tx, H, tz];
    const v = 0.8 + r() * 0.45, g = (t) => [(0.05 + 0.16 * t) * v, (0.10 + 0.26 * t) * v, (0.025 + 0.05 * t) * v];
    for (const [p, t] of [[A, 0], [B, 0], [M2, 0.6], [A, 0], [M2, 0.6], [M1, 0.6], [M1, 0.6], [M2, 0.6], [T, 1]]) {
      pos.push(...p); nor.push(Math.cos(la) * 0.25, 0.95, Math.sin(la) * 0.25); col.push(...g(t));
    }
  }
  return make(pos, nor, col);
}
function make(pos, nor, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Copa: racimos de hojas en varias esferas; normales hacia fuera para un sombreado suave. */
function canopyGeometry(blobs, leaves, size, tint, seed, flat = 0.85) {
  const r = rng(seed), pos = [], nor = [], col = [];
  for (const [bx, by, bz, R] of blobs) {
    const n = Math.round(leaves * R * R);
    for (let k = 0; k < n; k++) {
      const u = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - u * u), rad = R * (0.72 + 0.32 * r());
      const nx = Math.cos(a) * s, ny = u, nz = Math.sin(a) * s;
      const c = [bx + nx * rad, by + ny * rad * flat, bz + nz * rad];
      const t1 = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).cross(new THREE.Vector3(nx, ny, nz)).normalize(), N = new THREE.Vector3(nx, ny, nz);
      const t2 = N.clone().cross(t1).addScaledVector(N, 0.5).normalize(), w = size * (0.7 + r() * 0.7);
      // Hoja rómbica doblada (2 triángulos).
      const P = [[-1, 0], [0, -0.45], [1, 0], [0, 0.45]].map(([p, q]) => [c[0] + (t1.x * p + t2.x * q) * w, c[1] + (t1.y * p + t2.y * q) * w, c[2] + (t1.z * p + t2.z * q) * w]);
      const depth = 0.45 + 0.55 * Math.max(0, Math.min(1, (c[1] - by) / R * 0.5 + 0.5)), v = depth * (0.75 + r() * 0.5), warm = r() < 0.08 ? 1.7 : 1;
      for (const q of [0, 1, 2, 0, 2, 3]) { pos.push(...P[q]); nor.push(nx, ny * 0.8 + 0.35, nz); col.push(tint[0] * v * warm, tint[1] * v, tint[2] * v); }
    }
  }
  return make(pos, nor, col);
}

export class Foliage {
  /** @param {{type:string,bounds:object}[]} instances props colocados (árboles y arbustos) */
  constructor(scene, grid, instances) {
    this.group = new THREE.Group();
    this.group.name = 'follaje';
    scene.add(this.group);
    this.trash = [];
    this.buildGrass(grid);
    this.buildTrees(grid, instances);
  }

  buildGrass(grid) {
    const geos = [tuftGeometry(9, 0.2, 3), tuftGeometry(7, 0.3, 8)], mat = foliageMaterial(0.05, 'position.y * 4.');
    this.trash.push(mat, ...geos);
    const r = rng(99), chunks = new Map();
    for (let j = 0; j < grid.h; j++) for (let i = 0; i < grid.w; i++) {
      if (grid.chars[grid.index(i, j)] !== ' ') continue;
      const key = `${(i / 12) | 0},${(j / 12) | 0}`;
      if (!chunks.has(key)) chunks.set(key, [[], []]);
      for (let n = 0; n < 11; n++) {
        const x = grid.originX + (i + r()) * grid.cellSize, z = grid.originZ + (j + r()) * grid.cellSize;
        // Calvas: manchas de tierra sin hierba.
        if (Math.sin(x * 0.7 + Math.sin(z * 0.5) * 2) * Math.sin(z * 0.8 + 1) < -0.55) continue;
        chunks.get(key)[r() < 0.8 ? 0 : 1].push([x, z, r() * 6.283, 0.7 + r() * 0.7, r()]);
      }
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (const lists of chunks.values()) lists.forEach((list, k) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geos[k], mat, list.length);
      list.forEach(([x, z, a, sc, t], n) => {
        m.compose(v.set(x, 0, z), q.setFromAxisAngle(up, a), s.setScalar(sc));
        mesh.setMatrixAt(n, m);
        mesh.setColorAt(n, c.setRGB(0.85 + t * 0.55, 0.9 + t * 0.2, 0.8));
      });
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      (this.grass ??= []).push(mesh);
    });
  }

  buildTrees(grid, instances) {
    const at = (t) => instances.filter((i) => i.type === t).map((i) => [(i.bounds.minX + i.bounds.maxX) / 2, (i.bounds.minZ + i.bounds.maxZ) / 2]);
    const kinds = [
      { list: at('arbol'), geo: canopyGeometry([[0, 1.9, 0, 0.72], [0.38, 1.72, 0.2, 0.5], [-0.36, 1.75, -0.18, 0.52], [0.05, 2.4, -0.05, 0.5], [-0.12, 1.62, 0.42, 0.42], [0.2, 1.7, -0.42, 0.42]], 620, 0.085, [0.075, 0.17, 0.035], 5), k: 0.045 },
      { list: at('pino'), geo: canopyGeometry([[0, 3.3, 0, 0.85], [0.8, 3.2, 0.1, 0.62], [-0.78, 3.22, -0.12, 0.6], [0.2, 3.18, 0.8, 0.62], [-0.22, 3.2, -0.78, 0.6], [0.55, 3.34, -0.55, 0.5], [-0.55, 3.32, 0.55, 0.5]], 400, 0.12, [0.05, 0.135, 0.04], 21, 0.55), k: 0.02, cut: true },
      { list: at('arbusto'), geo: canopyGeometry([[0, 0.3, 0, 0.34], [0.2, 0.24, 0.1, 0.24], [-0.2, 0.25, -0.05, 0.25]], 900, 0.06, [0.06, 0.15, 0.04], 9), k: 0.02 },
    ];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), r = rng(4);
    for (const { list, geo, k, cut } of kinds) {
      const mat = foliageMaterial(k, 'position.y', { cut });
      this.trash.push(geo, mat);
      if (!list.length) continue;
      const parts = new Map(); // por parcelas, para no dibujar las copas que no se ven
      for (const [x, z] of list) {
        const sc = 0.92 + r() * 0.3, key = chunkKey(x, z);
        m.compose(v.set(x, 0, z), q.setFromAxisAngle(up, r() * 6.28), s.set(sc, sc * (0.95 + r() * 0.15), sc));
        const t = r();
        if (!parts.has(key)) parts.set(key, []);
        parts.get(key).push([m.clone(), t]);
      }
      for (const part of parts.values()) {
        const mesh = new THREE.InstancedMesh(geo, mat, part.length);
        part.forEach(([mt, t], n) => { mesh.setMatrixAt(n, mt); mesh.setColorAt(n, c.setRGB(0.85 + t * 0.7, 0.9 + t * 0.15, 0.85)); });
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        this.group.add(mesh);
      }
    }
  }

  /** Densidad según la calidad: en 'baja' se dibuja la mitad de la hierba. */
  applyQuality(preset) {
    const f = [0.4, 0.8, 1][preset.detail ?? 1];
    for (const g of this.grass ?? []) g.count = Math.ceil(g.instanceMatrix.count * f);
  }

  dispose() {
    this.group.removeFromParent();
    for (const o of this.group.children) o.dispose?.();
    for (const t of this.trash) t.dispose();
  }
}
