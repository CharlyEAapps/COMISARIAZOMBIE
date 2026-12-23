import * as THREE from 'three';
import { fbm, voronoi, clamp01 } from './Noise.js';
import { SCENARIO_DATA } from '../../core/Scenario.js';

// Sombreado de mundo: un parche común para TODOS los MeshStandardMaterial del juego que añade,
// sin coste de luces extra:
//   - la rejilla de luz horneada (LightGrid): lámparas, farolas y focos con sombra de los muros,
//   - suciedad y variación de rugosidad por posición (rompe el aspecto de plástico),
//   - oclusión al pie de los objetos verticales,
//   - superficies mojadas al aire libre cuando llueve.
// Los valores viven en `worldUniforms` (compartidos por referencia entre todos los programas).
//
// Opciones por material en `material.userData.fx`:
//   grime 0..1   suciedad procedural (0 en lo que se mueve: el dibujo resbalaría)
//   grid 0..1    cuánto le afecta la luz horneada
//   foot 0..1    oclusión cerca del suelo
//   wet 0..1     cuánto se moja con la lluvia
//   pbr          metal y rugosidad por vértice (atributo aPbr de PropBuilder; 0,0 = los del material)
//   pars, pre, post, uniforms, key: GLSL propio del material (suelo, muros, personajes)

const white = (r = 0, g = 0, b = 0, a = 0) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
};

export const worldUniforms = {
  uLgA: { value: white() },            // RGB = luz interior con su color · A = farolas
  uLgB: { value: white(128, 128) },    // RG = dirección dominante · B = focos construidos
  uLgMap: { value: new THREE.Vector4(0, 0, 1, 1) }, // origen (x, z) y 1/tamaño
  uLgIn: { value: new THREE.Vector3() },    // multiplicador del interior
  uLgLamp: { value: new THREE.Vector3() },  // color · intensidad de las farolas
  uLgFoco: { value: new THREE.Vector3() },  // color · intensidad de los focos
  uNoiseT: { value: white(128, 128, 128, 128) },
  uInRect: { value: new THREE.Vector4(1, 1, 0, 0) }, // edificio (x0, z0, x1, z1)
  uWet: { value: 0 },
  uTimeW: { value: 0 },
};

/** Textura de ruido de uso general: R manchas, G grano fino, B arañazos/celdas, A nubes suaves. */
export function makeNoiseTexture(size = 256) {
  const a = fbm(11, 4, 5, 0.55), b = fbm(23, 32, 3, 0.6), c = fbm(31, 3, 3, 0.45), vo = voronoi(47, 12);
  const data = new Uint8Array(size * size * 4), o = [0, 0, 0];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, k = (y * size + x) * 4;
    vo(u, v, o);
    data[k] = clamp01((a(u, v) - 0.25) * 2) * 255;
    data[k + 1] = b(u, v) * 255;
    data[k + 2] = clamp01((o[1] - o[0]) * 2.2) * 255;
    data[k + 3] = clamp01((c(u, v) - 0.2) * 1.7) * 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// Con varios edificios, «bajo techo» se lee del alfa de la rejilla de luz (LightGrid.indoorMask);
// con uno solo basta su rectángulo.
const INDOOR = SCENARIO_DATA.station.indoorMask
  ? 'float wIndoor(vec2 p) { return smoothstep(.4, .6, texture2D(uLgB, (p - uLgMap.xy) * uLgMap.zw).a); }'
  : `float wIndoor(vec2 p) {
  vec2 a = smoothstep(uInRect.xy - .05, uInRect.xy + .05, p) * (1. - smoothstep(uInRect.zw - .05, uInRect.zw + .05, p));
  return a.x * a.y;
}`;

export const WORLD_PARS = /* glsl */`
uniform sampler2D uLgA; uniform sampler2D uLgB; uniform vec4 uLgMap;
uniform vec3 uLgIn; uniform vec3 uLgLamp; uniform vec3 uLgFoco;
uniform sampler2D uNoiseT; uniform vec4 uInRect; uniform float uWet; uniform float uTimeW;
/** 1 dentro del edificio, 0 fuera (borde de 10 cm). */
${INDOOR}
/** Luz horneada en el punto p con normal n: irradiancia (rgb) y dirección dominante. */
vec3 wGrid(vec3 p, vec3 n, out vec3 dir) {
  vec2 uv = (p.xz + n.xz * .22 - uLgMap.xy) * uLgMap.zw;
  vec4 a = texture2D(uLgA, uv), b = texture2D(uLgB, uv);
  a *= a; float f = b.b * b.b;
  float hi = 1. - smoothstep(2.3, 3.4, p.y);
  float ho = 1. - .75 * smoothstep(3.6, 5.5, p.y);
  dir = normalize(vec3(b.r * 2. - 1., .85, b.g * 2. - 1.));
  return (a.rgb * uLgIn * hi + uLgLamp * a.a * ho + uLgFoco * f * ho) * 4.;
}
`;

/** Añade el sombreado de mundo a un shader de MeshStandardMaterial ya ensamblado por three. */
export function patchWorld(shader, fx = {}) {
  const grime = fx.grime ?? 1, grid = fx.grid ?? 1, foot = fx.foot ?? 1, wet = fx.wet ?? 1;
  Object.assign(shader.uniforms, worldUniforms, fx.uniforms);
  const f = (v) => Number(v).toFixed(3);
  if (fx.pbr) {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aPbr; varying vec2 vPbr;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = aPbr;');
  }
  if (fx.vert) {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${fx.vert.pars}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${fx.vert.pre}`);
  }
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${WORLD_PARS}${fx.pbr ? 'varying vec2 vPbr;' : ''}${fx.pars ?? ''}`)
    .replace('#include <lights_physical_fragment>', /* glsl */`
      vec3 wPos = cameraPosition - vViewPosition * mat3(viewMatrix);
      vec3 wNor = normalize(normal * mat3(viewMatrix));
      ${fx.pbr ? 'if (vPbr.y > .01) { metalnessFactor = vPbr.x; roughnessFactor = vPbr.y; }' : ''}
      ${fx.pre ?? ''}
      ${grime > 0 ? `{
        vec3 an = abs(wNor);
        vec2 guv = an.y > .6 ? wPos.xz : (an.x > an.z ? wPos.zy : wPos.xy);
        vec4 g1 = texture2D(uNoiseT, guv * .23), g2 = texture2D(uNoiseT, guv * 1.7 + .37);
        float g = mix(1., .80 + .30 * g1.r + (g2.g - .5) * .16, ${f(grime)});
        diffuseColor.rgb *= g;
        roughnessFactor = clamp(roughnessFactor + ((g1.r - .5) * .22 + (g2.g - .5) * .18) * ${f(grime)}, .04, 1.);
      }` : ''}
      ${wet > 0 ? `{
        float w = uWet * ${f(wet)} * (1. - wIndoor(wPos.xz)) * (.35 + .65 * smoothstep(-.2, .8, wNor.y));
        diffuseColor.rgb *= 1. - .38 * w * (1. - metalnessFactor);
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, .22), w);
      }` : ''}
      float wFoot = 1. - ${f(foot * 0.42)} * (1. - smoothstep(0., .55, wPos.y)) * (1. - abs(wNor.y));
      #include <lights_physical_fragment>`)
    .replace('#include <lights_fragment_end>', /* glsl */`
      #include <lights_fragment_end>
      ${grid > 0 ? `{
        vec3 gd; vec3 gl = wGrid(wPos, wNor, gd) * ${f(grid)};
        reflectedLight.indirectDiffuse += gl * .42 * BRDF_Lambert(material.diffuseColor);
        IncidentLight gLight; gLight.color = gl * .85; gLight.visible = true;
        gLight.direction = normalize((viewMatrix * vec4(gd, 0.)).xyz);
        RE_Direct(gLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }` : ''}
      reflectedLight.indirectDiffuse *= wFoot;
      reflectedLight.indirectSpecular *= wFoot;
      reflectedLight.directDiffuse *= mix(1., wFoot, .5);
      ${fx.post ?? ''}`);
}

const keyOf = (fx = {}) => `w${fx.grime ?? 1}_${fx.grid ?? 1}_${fx.foot ?? 1}_${fx.wet ?? 1}_${fx.pbr ? 1 : 0}_${fx.key ?? ''}`;
/** Clave de programa del parche (para combinarla con la de otros parches). */
export const worldKey = (material) => keyOf(material.userData.fx);

let installed = false;
/**
 * Aplica el sombreado de mundo por defecto a todos los MeshStandardMaterial. Los que tienen su
 * propio onBeforeCompile (recorte, alfa por instancia…) llaman a patchWorld por su cuenta.
 */
export function installWorldShading() {
  if (installed) return;
  installed = true;
  worldUniforms.uNoiseT.value = makeNoiseTexture();
  THREE.MeshStandardMaterial.prototype.onBeforeCompile = function onBeforeCompile(shader) { patchWorld(shader, this.userData.fx); };
  THREE.MeshStandardMaterial.prototype.customProgramCacheKey = function customProgramCacheKey() { return worldKey(this); };
}
