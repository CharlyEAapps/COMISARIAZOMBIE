import * as THREE from 'three';
import { PropBuilder, rng } from '../props/Builder.js';
import { bakeBuilder } from '../PropRenderer.js';
import { splitGeometry } from './Chunks.js';
import { VEHICLES } from '../props/vehicles.js';

// El barrio alrededor del recinto: edificios con balcones, ventanas encendidas y comercios al
// norte, este y oeste, y calle con coches al sur (sin nada alto que tape la cámara).
const FACADES = [0xb98d6a, 0xc9b79a, 0x9c6b52, 0xa8a49a, 0xb5a07a, 0x8f7f74, 0xc4a68a, 0x7f8a8c];
const AWN = [0xa5322c, 0x2f6b48, 0x24509c, 0xb8862f];
const SIGNS = [['BAR MANOLO', '#f2c230', '#5a1f14'], ['FARMACIA', '#5aff9a', '#0d3a24'], ['LOTERÍA', '#ffd24a', '#7a1420'], ['ULTRAMARINOS', '#f4ead0', '#2c4a2a'], ['PELUQUERÍA LOLI', '#ff9ac8', '#3a1430'], ['GESTORÍA GIL', '#cfe0ff', '#1a2a4c'], ['CHURRERÍA', '#ffcf7a', '#6a3a14'], ['AUTOESCUELA', '#ffffff', '#a5262a'], ['VIDEOCLUB', '#8fd0ff', '#1c1c3a'], ['CERRADO POR ZOMBIS', '#ff7a5a', '#201414']];

function signTexture() {
  const W = 512, H = 64, cv = document.createElement('canvas'); cv.width = W; cv.height = H * SIGNS.length;
  const c = cv.getContext('2d');
  SIGNS.forEach(([t, fg, bg], k) => {
    c.fillStyle = bg; c.fillRect(0, k * H, W, H); c.strokeStyle = fg; c.lineWidth = 3; c.strokeRect(5, k * H + 5, W - 10, H - 10);
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; let s = 44; do { c.font = `900 ${s--}px "Arial Black", Impact, sans-serif`; } while (c.measureText(t).width > W - 40); c.fillText(t, W / 2, k * H + H / 2 + 2);
  });
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return tx;
}

export class City {
  constructor(scene, grid, props) {
    this.group = new THREE.Group(); this.group.name = 'barrio'; scene.add(this.group);
    const b = new PropBuilder({ bevel: true, round: false }), r = rng(2024), signs = [], w2 = grid.w * grid.cellSize / 2, h2 = grid.h * grid.cellSize / 2;
    let sign = 0;
    /** Un edificio con la fachada hacia +Z local. */
    const house = (x, z, ry, w, floors, shop) => {
      b.root(x, 0, z, ry); b.matClass = 'mate';
      const col = FACADES[(r() * FACADES.length) | 0], dep = 7, fh = 2.9, gh = 3.3, H = gh + (floors - 1) * fh;
      b.box(0, 0, -dep / 2, w, H, dep, col); b.box(0, 0, 0.03, w + 0.04, 0.6, 0.08, 0x6d675e); b.box(0, H, -dep / 2, w + 0.3, 0.18, dep + 0.3, 0x8a8378); b.box(0, H + 0.18, 0.02, w + 0.16, 0.55, 0.16, col); b.box(0, H + 0.1, -dep / 2, w - 0.4, 0.12, dep - 0.4, 0x5c4a42);
      // Azotea: chimeneas, antenas y aires acondicionados.
      for (let k = 0; k < 3; k++) { const ax = (r() - 0.5) * (w - 1.6), az = -1.2 - r() * (dep - 2.6); if (r() < 0.5) b.box(ax, H + 0.2, az, 0.7, 0.55, 0.45, 0xb4bcc6); else { b.box(ax, H + 0.2, az, 0.5, 1.0, 0.5, 0x9c6b52); b.box(ax, H + 1.2, az, 0.6, 0.08, 0.6, 0x5c4a42); } }
      const n = Math.max(2, Math.round(w / 2.1)), step = w / n;
      for (let f = 1; f < floors; f++) for (let k = 0; k < n; k++) {
        const wx = -w / 2 + (k + 0.5) * step, wy = gh + (f - 1) * fh + 0.55, lit = r() < 0.34;
        b.box(wx, wy - 0.06, 0.03, 1.16, 1.72, 0.05, 0xe6ddcb); b.box(wx, wy, 0.045, 1.0, 1.58, 0.04, lit ? 0xffcf86 : 0x141c26, lit ? { layer: 'glow', ao: 0.25 } : { mat: 'ceramica' });
        b.box(wx, wy, 0.07, 0.05, 1.58, 0.03, 0xe6ddcb, { ao: 0 }); b.box(wx, wy + 0.8, 0.07, 1.0, 0.05, 0.03, 0xe6ddcb, { ao: 0 });
        if (r() < 0.45) b.box(wx, wy + 1.58 - (0.3 + r() * 0.9), 0.075, 1.0, 0.3 + r() * 0.9, 0.02, 0x6f7d5c, { ao: 0, bevel: 0 });
        if ((k + f) % 2 === 0) { b.box(wx, wy - 0.14, 0.38, 1.45, 0.1, 0.72, 0x8a8378); b.box(wx, wy + 0.82, 0.72, 1.45, 0.05, 0.05, 0x24272c, { mat: 'hierro' }); for (let q = 0; q < 8; q++) b.box(wx - 0.68 + q * 0.194, wy - 0.04, 0.72, 0.025, 0.86, 0.025, 0x24272c, { mat: 'hierro', ao: 0, bevel: 0 }); if (r() < 0.6) { b.box(wx + 0.4, wy - 0.04, 0.5, 0.3, 0.2, 0.2, 0xc9714a); b.sphere(wx + 0.4, wy + 0.1, 0.5, 0.42, 0.34, 0.32, [0x4f9a68, 0xd24a6a, 0xe58a3a][(r() * 3) | 0], 8, { mat: 'hoja' }); } if (r() < 0.35) for (let q = 0; q < 4; q++) b.box(wx - 0.5 + q * 0.26, wy + 0.2, 0.78, 0.2, 0.5 + r() * 0.2, 0.02, [0xf3f1ea, 0x2f5fa8, 0xd24a3e, 0xeab43c][(r() * 4) | 0], { mat: 'tela', ao: 0, bevel: 0 }); }
      }
      if (shop) {
        const lit = r() < 0.6, a = AWN[(r() * AWN.length) | 0];
        b.box(0, 0.5, 0.06, w - 1.4, 1.95, 0.06, lit ? 0xffdca0 : 0x18202a, lit ? { layer: 'glow', ao: 0.3 } : { mat: 'ceramica' }); for (let k = 0; k <= 4; k++) b.box(-(w - 1.4) / 2 + k * (w - 1.4) / 4, 0.45, 0.1, 0.08, 2.0, 0.06, 0x3e444c, { ao: 0 });
        b.box(0, 2.42, 0.6, w - 1.1, 0.05, 1.1, a, { rx: 0.28, mat: 'tela' }); for (let k = 0; k < 6; k++) b.box(-(w - 1.1) / 2 + (k + 0.5) * (w - 1.1) / 6, 2.425, 0.6, (w - 1.1) / 12, 0.052, 1.11, 0xf3f1ea, { rx: 0.28, mat: 'tela', ao: 0, bevel: 0 });
        const m = b.mat.clone(); signs.push({ m, w: Math.min(w - 1.2, 4.6), k: sign++ % SIGNS.length });
      } else { b.box(-w / 4, 0, 0.05, 1.2, 2.3, 0.08, 0x5e3d26); b.box(-w / 4, 2.45, 0.05, 1.5, 0.16, 0.2, 0x8a8378); b.box(w / 4, 0.9, 0.05, 1.3, 1.3, 0.06, 0x141c26, { mat: 'ceramica' }); for (let q = 0; q < 6; q++) b.box(w / 4 - 0.55 + q * 0.22, 0.85, 0.12, 0.03, 1.4, 0.03, 0x24272c, { ao: 0, bevel: 0 }); }
    };
    const row = (from, to, place) => { let p = from, k = 0; while (p < to - 4) { const w = Math.min(to - p, 6.5 + r() * 4.5); place(p + w / 2, w - 0.05, k++); p += w; } };
    const D = 5.2;
    row(-w2 - 8, w2 + 8, (x, w, k) => house(x, -h2 - D, 0, w, 3 + ((r() * 3) | 0), k % 3 !== 1));
    row(-h2 - 4, h2 - 6, (z, w, k) => house(-w2 - D, z, Math.PI / 2, w, 2 + ((r() * 2) | 0), k % 2 === 0));
    row(-h2 - 4, h2 - 6, (z, w, k) => house(w2 + D, z, -Math.PI / 2, w, 2 + ((r() * 2) | 0), k % 2 === 1));
    // Aceras y calzada alrededor, y coches aparcados al sur y al norte.
    b.matClass = 'mate';
    for (const [x, z, w, d] of [[0, -h2 - D / 2 - 0.1, w2 * 2 + 12, 3], [-w2 - D / 2 - 0.1, 0, 3, h2 * 2 + 4], [w2 + D / 2 + 0.1, 0, 3, h2 * 2 + 4], [0, h2 + 8.4, w2 * 2 + 30, 3]]) { b.root(x, 0, z, 0); b.box(0, 0, 0, w, 0.13, d, 0x9d978b); b.box(0, 0, 0, w + 0.3, 0.115, d + 0.3, 0x7d786e); }
    for (let k = 0; k < 14; k++) { b.root(-w2 - 4 + k * 7, 0.012, h2 + 3.3, 0); b.box(0, 0, 0, 3, 0.006, 0.16, 0xe8e6de, { ao: 0, bevel: 0 }); }
    for (const [x, z, t, v, ry] of [[-24, h2 + 5.6, 'civil', '7a2f2a', 0], [-9, h2 + 5.6, 'civil', '3f5a6a', Math.PI], [13, h2 + 5.6, 'civil', 'b8862f', 0], [29, h2 + 5.6, 'furgoneta', '', Math.PI], [-w2 - 1.4, -14, 'civil', '5b6470', Math.PI / 2], [w2 + 1.5, 9, 'civil', '2f6f73', Math.PI / 2]]) {
      b.root(x, 0, z, ry); b.matClass = 'pintura'; VEHICLES[t].build(b, { variant: v, seed: 1, rot: 0, ld: 2 }); b.matClass = null;
    }
    b.lights.length = 0;
    const baked = bakeBuilder(b, props.materials, new THREE.Group(), false);
    this.geometries = [];
    for (const m of Object.values(baked.meshes)) for (const g of splitGeometry(m.geometry)) {
      const part = new THREE.Mesh(g, m.material);
      part.name = m.name; part.receiveShadow = m.receiveShadow;
      this.group.add(part); this.geometries.push(g);
    }
    // Rótulos luminosos de los comercios.
    const pos = [], uv = [], idx = [], v = new THREE.Vector3(), N = SIGNS.length;
    for (const s of signs) { const h = s.w / 8, o = pos.length / 3; for (const [a, c, U, V] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) { v.set(a * s.w / 2, 2.98 + c * h / 2, 0.16).applyMatrix4(s.m); pos.push(v.x, v.y, v.z); uv.push(U, 1 - (s.k + 1 - V) / N); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    this.signTex = signTexture(); this.signMat = new THREE.MeshBasicMaterial({ map: this.signTex, side: THREE.DoubleSide });
    this.signs = new THREE.Mesh(g, this.signMat); this.signs.frustumCulled = false; this.group.add(this.signs);
  }

  update(night, time) { const f = Math.sin(time * 23) * Math.sin(time * 7.3) > 0.72 ? 0.55 : 1; this.signMat.color.setScalar(0.75 + night * 1.5 * f); }

  dispose() { this.group.removeFromParent(); for (const g of this.geometries) g.dispose(); this.signs.geometry.dispose(); this.signMat.dispose(); this.signTex.dispose(); }
}
