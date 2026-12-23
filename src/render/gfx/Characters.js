import * as THREE from 'three';
import { BONES, JOINTS } from './RigData.js';
import { patchWorld, worldUniforms } from './WorldShading.js';

// Personajes con esqueleto: carga de src/assets/chars.bin (esculpidos por tools/characters) y
// dibujado instanciado por GPU. Cada instancia tiene una fila en una textura de huesos (18
// matrices 3×4), así que una horda entera cuesta un draw call por modelo distinto.
export const NB = BONES.length;

let DB = null;
/** Interpreta el binario: Map id → { rig, joints, hi, lo } con arrays listos para la GPU. */
export function parseCharacters(buffer) {
  const n = new DataView(buffer).getUint32(0, true), metas = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))), base = 4 + n;
  const out = new Map();
  for (const m of metas) {
    let o = base + m.off;
    const lod = ({ v, t }) => {
      const dv = new DataView(buffer, o, v * 24);
      const g = { pos: new Float32Array(v * 3), nor: new Int8Array(v * 4), col: new Uint8Array(v * 4), misc: new Uint8Array(v * 4), si: new Uint8Array(v * 4), sw: new Uint8Array(v * 4) };
      for (let k = 0; k < v; k++) {
        const p = k * 24;
        for (let a = 0; a < 3; a++) { g.pos[k * 3 + a] = dv.getInt16(p + a * 2, true) / 32767 * 2.56; g.nor[k * 4 + a] = dv.getInt8(p + 8 + a); g.col[k * 4 + a] = dv.getUint8(p + 12 + a); }
        const r = dv.getInt16(p + 6, true);
        g.misc[k * 4] = Math.abs(r) / 32767 * 255; g.misc[k * 4 + 1] = r < 0 ? 217 : 0; g.misc[k * 4 + 2] = dv.getUint8(p + 15); g.misc[k * 4 + 3] = dv.getUint8(p + 11);
        for (let a = 0; a < 4; a++) { g.si[k * 4 + a] = dv.getUint8(p + 16 + a); g.sw[k * 4 + a] = dv.getUint8(p + 20 + a); }
      }
      o += v * 24;
      g.idx = new Uint16Array(buffer.slice(o, o + t * 6));
      o += t * 6;
      return g;
    };
    out.set(m.id, { rig: m.rig, joints: m.joints, head: m.head, hand: m.hand, foot: m.foot, hi: lod(m.hi), lo: lod(m.lo) });
  }
  return out;
}
export async function loadCharacters(...urls) {
  const files = await Promise.all(urls.map(async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Personajes: ${r.status}`);
    return parseCharacters(await r.arrayBuffer());
  }));
  DB = new Map(files.flatMap((m) => [...m]));
}
export const setCharacters = (db) => { DB = db; };
/** Datos de un personaje; sin cargar (tests), un maniquí mínimo con los huesos de serie. */
export function character(id) {
  const c = DB?.get(id);
  if (c) return c;
  const g = { pos: new Float32Array(9), nor: new Int8Array(12), col: new Uint8Array(12), misc: new Uint8Array(12), si: new Uint8Array(12), sw: new Uint8Array(12).fill(255), idx: new Uint16Array([0, 1, 2]) };
  return { rig: 'human', joints: JOINTS, head: 1, hand: 1, foot: 1, hi: g, lo: g, dummy: true };
}

/** Textura de huesos para `rows` instancias. */
export class BoneTexture {
  constructor(rows) {
    this.data = new Float32Array(rows * NB * 12);
    this.tex = new THREE.DataTexture(this.data, NB * 3, rows, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
  }
  flush() { this.tex.needsUpdate = true; }
  dispose() { this.tex.dispose(); }
}

/** Uniforms comunes de los personajes (los mueve Lighting). */
export const charUniforms = {
  uEyes: { value: 0 },
  uFill: { value: new THREE.Vector3(0.05, 0.05, 0.05) }, // relleno: que nadie se pierda en lo oscuro (Carlos, el doble)
  uRim: { value: new THREE.Vector3(0.1, 0.12, 0.16) },
};

const SKIN_PARS = /* glsl */`
attribute vec4 aCol; attribute vec4 aMisc; attribute vec4 aSi; attribute vec4 aSw;
attribute float iSlot; attribute vec3 iSkin; attribute vec3 iShirt; attribute vec3 iPants; attribute vec4 iFx;
uniform highp sampler2D uBones;
mat4 cBone(float b) { int x = int(b + .5) * 3, y = int(iSlot + .5); return transpose(mat4(texelFetch(uBones, ivec2(x, y), 0), texelFetch(uBones, ivec2(x + 1, y), 0), texelFetch(uBones, ivec2(x + 2, y), 0), vec4(0., 0., 0., 1.))); }
mat4 cSkin() { mat4 m = cBone(aSi.x) * aSw.x; if (aSw.y > 0.) m += cBone(aSi.y) * aSw.y; if (aSw.z > 0.) m += cBone(aSi.z) * aSw.z; if (aSw.w > 0.) m += cBone(aSi.w) * aSw.w; return m; }
`;

/** Material de personaje. `u` = uniforms propios (uBones). */
export function characterMaterial(u) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  const uniforms = { ...charUniforms, ...u };
  m.onBeforeCompile = (sh) => {
    patchWorld(sh, {
      grime: 0, foot: 0.5, wet: 0.7, uniforms,
      pars: /* glsl */`
varying vec4 vC; varying vec4 vMi; varying vec4 vFx; varying vec3 vRest; varying vec3 vRN; uniform float uEyes; uniform vec3 uRim; uniform vec3 uFill;`,
      pre: /* glsl */`
      float cAo = vMi.w; float cMask = floor(vMi.z * 255. + .5); vec3 cGlow = vec3(0.);
      {
        vec3 an = abs(vRN); vec2 q = an.y > .65 ? vRest.xz : (an.x > an.z ? vRest.zy : vRest.xy);
        vec4 n1 = texture2D(uNoiseT, q * 1.1 + vFx.w), n2 = texture2D(uNoiseT, q * 6.3);
        // Deshacerse al desaparecer: la figura se consume con un borde incandescente.
        if (vFx.z > .001) { float e = n1.r * .6 + n2.g * .4 - vFx.z * 1.15 + .08; if (e < 0.) discard; cGlow += vec3(2.6, 1.1, .25) * smoothstep(.09, 0., e) * smoothstep(0., .1, vFx.z); }
        roughnessFactor = clamp(vMi.x + (n2.g - .5) * .2, .05, 1.); metalnessFactor = vMi.y;
        diffuseColor.rgb = vC.rgb * (.84 + .32 * n2.g) * mix(1., .72 + .45 * n1.r, step(.5, cMask) * .75);
        if (cMask > 3.5) { cGlow += vC.rgb * uEyes * 5. * (1. - vFx.z); diffuseColor.rgb *= .35; }
        // Impacto y fuego.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), vFx.x * .42); cGlow += vec3(1., .75, .55) * vFx.x * .16;
        if (vFx.y > .01) { float fl = smoothstep(.35, .8, texture2D(uNoiseT, q * 2.1 + vec2(0., -uTimeW * .9)).r + vFx.y * .25); cGlow += vec3(3.2, .95, .12) * fl * vFx.y; }
      }`,
      post: /* glsl */`
      reflectedLight.indirectDiffuse *= cAo; reflectedLight.indirectSpecular *= cAo; reflectedLight.directDiffuse *= .35 + .65 * cAo; reflectedLight.directSpecular *= cAo;
      { float fr = pow(1. - clamp(dot(geometryNormal, geometryViewDir), 0., 1.), 3.); reflectedLight.indirectDiffuse += uRim * fr * (.35 + .65 * cAo) * (.45 + diffuseColor.rgb);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uFill * (.4 + .6 * cAo) * (1. + step(1.5, vFx.w)); }
      totalEmissiveRadiance += cGlow;`,
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${SKIN_PARS}varying vec4 vC; varying vec4 vMi; varying vec4 vFx; varying vec3 vRest; varying vec3 vRN;`)
      .replace('#include <beginnormal_vertex>', 'mat4 skM = cSkin(); vec3 objectNormal = normalize(mat3(skM) * normal);')
      .replace('#include <begin_vertex>', /* glsl */`
        vec3 transformed = (skM * vec4(position, 1.)).xyz;
        vRest = position; vRN = normal; vMi = aMisc; vFx = iFx;
        { float k = floor(aMisc.z * 255. + .5); vec3 c = pow(aCol.rgb, vec3(2.2));
          vC = vec4(k < .5 ? c : k < 1.5 ? c * iSkin : k < 2.5 ? c * iShirt : k < 3.5 ? c * iPants : c, 1.); }`);
  };
  m.customProgramCacheKey = () => 'personaje';
  return m;
}
/** Material de profundidad para las sombras (mismo skinning). */
export function characterDepthMaterial(u) {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${SKIN_PARS}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = (cSkin() * vec4(position, 1.)).xyz;');
  };
  m.customProgramCacheKey = () => 'personaje-prof';
  return m;
}

const attr = (a, n, norm = true) => new THREE.BufferAttribute(a, n, norm);
/**
 * Malla instanciada de un modelo. Atributos por instancia: iSlot (fila de huesos), tintes de
 * piel, camisa y pantalón (lineales) e iFx = (impacto, fuego, desvanecido, semilla).
 */
export class CharacterMesh {
  constructor(id, max, uniforms, material, depthMaterial) {
    const c = this.char = character(id);
    this.id = id; this.max = max; this.count = 0;
    const inst = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.slot = inst(1); this.skin = inst(3); this.shirt = inst(3); this.pants = inst(3); this.fx = inst(4);
    const geo = (g) => {
      const b = new THREE.InstancedBufferGeometry();
      b.setAttribute('position', attr(g.pos, 3, false)); b.setAttribute('normal', attr(g.nor, 4)); b.setAttribute('aCol', attr(g.col, 4)); b.setAttribute('aMisc', attr(g.misc, 4));
      b.setAttribute('aSi', attr(g.si, 4, false)); b.setAttribute('aSw', attr(g.sw, 4)); b.setIndex(attr(g.idx, 1, false));
      b.setAttribute('iSlot', this.slot); b.setAttribute('iSkin', this.skin); b.setAttribute('iShirt', this.shirt); b.setAttribute('iPants', this.pants); b.setAttribute('iFx', this.fx);
      b.instanceCount = 0;
      return b;
    };
    this.hi = geo(c.hi); this.lo = geo(c.lo);
    const mesh = this.mesh = new THREE.Mesh(this.hi, material);
    mesh.name = `personaje-${id}`;
    mesh.customDepthMaterial = depthMaterial;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.userData.character = this;
    void uniforms;
  }
  begin() { this.count = 0; }
  /** Añade una instancia: fila de huesos, colores (THREE.Color) y efectos. */
  add(slot, skin, shirt, pants, flash = 0, burn = 0, gone = 0, seed = 0) {
    const n = this.count;
    if (n >= this.max) return;
    this.count++;
    this.slot.array[n] = slot;
    const put = (a, c) => { a.array[n * 3] = c.r; a.array[n * 3 + 1] = c.g; a.array[n * 3 + 2] = c.b; };
    put(this.skin, skin); put(this.shirt, shirt); put(this.pants, pants);
    const f = this.fx.array; f[n * 4] = flash; f[n * 4 + 1] = burn; f[n * 4 + 2] = gone; f[n * 4 + 3] = seed;
  }
  end() {
    this.hi.instanceCount = this.lo.instanceCount = this.count; if (this.part) this.part.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (const a of [this.slot, this.skin, this.shirt, this.pants, this.fx]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.count * a.itemSize); a.needsUpdate = true; }
  }
  /**
   * Dibuja solo una parte del modelo (en primera persona, los brazos): `pick(lod)` da el índice.
   * Las sombras siguen usando el cuerpo entero. null = todo.
   */
  setPart(pick) {
    if (pick && !this.part) { const g = this.part = this.hi.clone(); for (const k in this.hi.attributes) g.attributes[k] = this.hi.attributes[k]; g.setIndex(attr(pick(this.char.hi), 1, false)); g.instanceCount = this.count; }
    this.mesh.geometry = this.base = pick ? this.part : this.hi;
  }
  /** Con muchos en pantalla se dibuja la malla ligera. */
  setLod(lo) { this.mesh.geometry = lo ? this.lo : this.hi; this.base = this.mesh.geometry; }
  dispose() { this.hi.dispose(); this.lo.dispose(); this.part?.dispose(); this.mesh.removeFromParent(); }
}

/**
 * Las sombras usan la malla ligera: se cambia la geometría justo mientras se dibuja el mapa de
 * sombras (three ya ha encolado la buena para el pase principal).
 */
export function installShadowLod(renderer, scene) {
  const sm = renderer.shadowMap, orig = sm.render;
  sm.render = function render(lights, sc, camera) {
    if (sc !== scene || !lights.length) return orig.call(this, lights, sc, camera);
    const l = installShadowLod.list;
    for (const c of l) if (c.count) c.mesh.geometry = c.lo;
    orig.call(this, lights, sc, camera);
    for (const c of l) if (c.count) c.mesh.geometry = c.base ?? c.hi;
    return undefined;
  };
}
installShadowLod.list = new Set();

export { worldUniforms };
