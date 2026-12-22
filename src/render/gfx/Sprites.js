import * as THREE from 'three';
import { fbm, clamp01, sstep } from './Noise.js';
import { WORLD_PARS, worldUniforms } from './WorldShading.js';

// Partículas de cartel (siempre miran a la cámara), en dos mallas instanciadas:
//   humo  → mezcla normal, iluminado por el ambiente y la luz horneada,
//   brillo → aditivo y HDR (fuego, fogonazos, halos): alimenta el bloom.
export const TILE = { HUMO: 0, FUEGO: 1, ESTRELLA: 2, HALO: 3 };

function atlas(S = 128) {
  const d = new Uint8Array(S * 4 * S * 4), n1 = fbm(61, 4, 4, 0.55), n2 = fbm(67, 5, 4, 0.6);
  for (let t = 0; t < 4; t++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, dx = u * 2 - 1, dy = v * 2 - 1, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    let al = 0, l = 1;
    if (t === 0) { const n = n1(u, v), m = n1((u + 0.37) % 1, (v + 0.11) % 1); al = sstep(1.0, 0.25, r + (n - 0.5) * 1.1); l = 0.62 + 0.5 * m + dy * 0.18; } else if (t === 1) { const n = n2(u, v); al = sstep(0.95, 0.15, r + (n - 0.5) * 1.3); l = clamp01(al * 1.3 - 0.15 + (n - 0.5) * 0.6); } else if (t === 2) {
      const k = Math.pow(Math.abs(Math.cos(a * 2.5 + 0.3)), 14) * 0.85 + Math.pow(Math.abs(Math.cos(a * 3.5 + 1)), 22) * 0.5; al = clamp01(sstep(0.38, 0, r) + k * sstep(0.95, 0.05, r)); l = 1;
    } else { al = Math.pow(clamp01(1 - r), 2.2); }
    const o = (y * S * 4 + t * S + x) * 4; d[o] = d[o + 1] = d[o + 2] = clamp01(l) * 255; d[o + 3] = clamp01(al) * 255;
  }
  const tx = new THREE.DataTexture(d, S * 4, S, THREE.RGBAFormat);
  tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.needsUpdate = true;
  return tx;
}

const VERT = /* glsl */`
attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; // xyz+tamaño · rgb+alfa · baldosa, giro, alargado, -
varying vec2 vUv; varying vec4 vCol; varying vec3 vW;
void main() {
  float c = cos(iC.y), s = sin(iC.y); vec2 q = position.xy * vec2(1., iC.z); q = mat2(c, s, -s, c) * q * iA.w;
  vec4 mv = viewMatrix * vec4(iA.xyz, 1.); vW = iA.xyz; mv.xy += q; mv.z += iA.w * .35;
  gl_Position = projectionMatrix * mv; vUv = vec2((uv.x * .97 + .015 + iC.x) * .25, uv.y * .97 + .015); vCol = iB;
}`;

export class Sprites {
  constructor(scene, max = 420) {
    this.scene = scene;
    this.tex = atlas();
    this.amb = { value: new THREE.Vector3(0.6, 0.62, 0.68) };
    const layer = (glow) => {
      const geo = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1);
      geo.setAttribute('position', p.attributes.position); geo.setAttribute('uv', p.attributes.uv); geo.setIndex(p.index);
      const at = ['iA', 'iB', 'iC'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); return a; });
      geo.instanceCount = 0;
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...worldUniforms, t: { value: this.tex }, uAmb: this.amb }, vertexShader: VERT, transparent: true, depthWrite: false, toneMapped: false,
        blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
        fragmentShader: glow
          ? 'varying vec2 vUv; varying vec4 vCol; uniform sampler2D t; void main() { vec4 c = texture2D(t, vUv); gl_FragColor = vec4(vCol.rgb * mix(c.r, 1., .35) * c.a * vCol.a, 1.); }'
          : `varying vec2 vUv; varying vec4 vCol; varying vec3 vW; uniform sampler2D t; uniform vec3 uAmb; ${WORLD_PARS}
             void main() { vec4 c = texture2D(t, vUv); vec3 gd; vec3 l = uAmb + wGrid(vec3(vW.x, .8, vW.z), vec3(0., 1., 0.), gd) * .28; gl_FragColor = vec4(vCol.rgb * c.rgb * l, c.a * vCol.a); if (gl_FragColor.a < .004) discard; }`,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false; mesh.renderOrder = glow ? 6 : 5;
      scene.add(mesh);
      return { mesh, geo, mat, at, n: 0 };
    };
    this.max = max;
    this.smoke = layer(false); this.glow = layer(true);
  }
  begin() { this.smoke.n = this.glow.n = 0; }
  put(L, x, y, z, size, r, g, b, a, tile, rot = 0, long = 1) {
    if (L.n >= this.max) return;
    const o = L.n++ * 4, [A, B, C] = L.at;
    A.array[o] = x; A.array[o + 1] = y; A.array[o + 2] = z; A.array[o + 3] = size;
    B.array[o] = r; B.array[o + 1] = g; B.array[o + 2] = b; B.array[o + 3] = a;
    C.array[o] = tile; C.array[o + 1] = rot; C.array[o + 2] = long;
  }
  end() {
    for (const L of [this.smoke, this.glow]) {
      L.geo.instanceCount = L.n; L.mesh.visible = L.n > 0;
      if (L.n) for (const a of L.at) { a.clearUpdateRanges(); a.addUpdateRange(0, L.n * 4); a.needsUpdate = true; }
    }
  }
  dispose() { for (const L of [this.smoke, this.glow]) { L.mesh.removeFromParent(); L.geo.dispose(); L.mat.dispose(); } this.tex.dispose(); }
}
