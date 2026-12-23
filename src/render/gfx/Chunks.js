import * as THREE from 'three';

// Mallas que abarcan todo el mapa (valla, barrio): partidas por parcelas, la tarjeta gráfica solo
// recibe las que entran en la cámara o en la zona con sombra. La imagen es la misma.

/** Lado de cada parcela (m). Más pequeña recorta mejor, pero suma llamadas de dibujo. */
export const CHUNK = 26;

/** Clave de la parcela de un punto. */
export const chunkKey = (x, z, size = CHUNK) => `${Math.floor(x / size)},${Math.floor(z / size)}`;

/**
 * Reparte los triángulos de una geometría por parcelas, según su centro. Consume la original.
 * @param {THREE.BufferGeometry} geo @returns {THREE.BufferGeometry[]}
 */
export function splitGeometry(geo, size = CHUNK) {
  const src = geo.index ? geo.toNonIndexed() : geo;
  const p = src.attributes.position, tris = new Map();
  for (let v = 0; v < p.count; v += 3) {
    const k = chunkKey((p.getX(v) + p.getX(v + 1) + p.getX(v + 2)) / 3, (p.getZ(v) + p.getZ(v + 1) + p.getZ(v + 2)) / 3, size);
    let list = tris.get(k);
    if (!list) tris.set(k, list = []);
    list.push(v);
  }
  const out = [];
  for (const list of tris.values()) {
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(src.attributes)) {
      const n = a.itemSize * 3, arr = new a.array.constructor(list.length * n);
      list.forEach((v, t) => arr.set(a.array.subarray(v * a.itemSize, v * a.itemSize + n), t * n));
      g.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
    }
    g.computeBoundingSphere();
    out.push(g);
  }
  if (src !== geo) src.dispose();
  geo.dispose();
  return out;
}
