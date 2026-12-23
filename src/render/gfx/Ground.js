import * as THREE from 'three';
import { SURFACES, SURFACE_INDEX, SURF_PARS, surfaceUniforms } from './Surfaces.js';
import { STATION, ROOMS_LIST, roomAt, ROOM_BY_ID } from '../../systems/Station.js';

// Suelo de todo el mapa en un solo draw call: un plano cuyo shader busca el material de cada
// punto en un mapa de ids (8 px por celda) y lo saca de la texture array con relieve. Una
// máscara suave aporta la hierba, la oclusión de contacto de muros y muebles y los charcos.
const RES = 8, MRES = 4;
// Suelos exteriores propios del escenario (pistas, césped artificial, agua…): una capa de siempre
// teñida. En el mapa de ids van detrás de las capas normales.
const PAVE = Object.entries(STATION.pavimentos ?? {});
const PAVE_INDEX = Object.fromEntries(PAVE.map(([id], k) => [id, SURFACES.length + k]));

/** Capa de material de un píxel: devuelve fn(x, y) en píxeles de la textura de ids. */
export function surfaceLookup(grid) {
  const tileAt = (i, j) => grid.tiles[grid.chars[grid.index(i, j)]];
  // Celda "costura": interior que no pertenece a ninguna sala (muros, puertas, esquinas).
  const isSeam = (i, j) => grid.inBounds(i, j) && tileAt(i, j).floor === 'interior' && !roomAt(i, j);
  // Muros y puertas son barras finas centradas en su celda: cada mitad de la celda lleva el
  // suelo del lado al que da (sala, pasillo o calle) para que no queden franjas sueltas.
  const seamSource = (i, j, west, north) => {
    const hi = west ? i - 1 : i + 1, vj = north ? j - 1 : j + 1;
    if (grid.inBounds(hi, j) && !isSeam(hi, j)) return [hi, j];
    if (grid.inBounds(i, vj) && !isSeam(i, vj)) return [i, vj];
    if (grid.inBounds(hi, vj) && !isSeam(hi, vj)) return [hi, vj];
    return [i, j];
  };
  // Farola en mitad de una pista o de una acera: su celda lleva el suelo de al lado, no asfalto.
  const lampSource = (i, j) => [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([a, b]) => [i + a, j + b]).find(([a, b]) => grid.inBounds(a, b) && PAVE_INDEX[tileAt(a, b).floor] !== undefined) ?? [i, j];
  const houses = STATION.buildings ? [...STATION.buildings, ...ROOMS_LIST.filter((r) => r.shape).map((r) => r.shape.outer)] : [STATION.building];
  return (x, y) => {
    let i = (x / RES) | 0, j = (y / RES) | 0;
    if (isSeam(i, j)) [i, j] = seamSource(i, j, (x % RES) < RES / 2, (y % RES) < RES / 2);
    if (PAVE.length && tileAt(i, j).light) [i, j] = lampSource(i, j);
    const t = tileAt(i, j);
    if (t.floor === 'interior') {
      const room = roomAt(i, j);
      return SURFACE_INDEX[room ? ROOM_BY_ID[room].floor : 'damero'];
    }
    if (PAVE_INDEX[t.floor] !== undefined) return PAVE_INDEX[t.floor];
    // Acera alrededor de cada edificio (1 celda y media).
    const cx = (x + 0.5) / RES, cy = (y + 0.5) / RES, W = 1.5;
    for (const [bx0, by0, bx1, by1] of houses) if (cx > bx0 - W && cx < bx1 + 1 + W && cy > by0 - W && cy < by1 + 1 + W) return SURFACE_INDEX.acera;
    return SURFACE_INDEX.asfalto;
  };
}

function idTexture(grid) {
  const w = grid.w * RES, h = grid.h * RES, d = new Uint8Array(w * h), at = surfaceLookup(grid);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = at(x, y);
  const t = new THREE.DataTexture(d, w, h, THREE.RedFormat);
  t.needsUpdate = true;
  return t;
}

/** Máscara suave: R hierba · G oclusión de contacto (0 = tapado) · B interior. */
function maskTexture(grid) {
  const w = grid.w * MRES, h = grid.h * MRES, n = w * h;
  // Los objetos exteriores (árboles, bancos) llevan el suelo de sus vecinos.
  const isG = (i, j) => grid.inBounds(i, j) && grid.chars[grid.index(i, j)] === ' ';
  const nearGrass = (i, j) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => isG(i + a, j + b));
  const grass = new Float32Array(n), occ = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (x / MRES) | 0, j = (y / MRES) | 0, k = grid.index(i, j), ch = grid.chars[k];
    const f = grid.tiles[ch].floor;
    grass[y * w + x] = f === 'hierba' || ((ch === 'o' || (ch === 'L' && PAVE.length)) && !roomAt(i, j) && nearGrass(i, j)) ? 1 : 0;
    if (ch === 'c' || ch === 'k') occ[y * w + x] = 1;
    else if (ch === 'o' || ch === '#' || ch === '=') {
      const wx = grid.originX + (x + 0.5) / MRES * grid.cellSize, wz = grid.originZ + (y + 0.5) / MRES * grid.cellSize;
      if (ch === 'o') { occ[y * w + x] = 0.75; continue; }
      for (let b = grid.boxStart[k], e = b + grid.boxCount[k]; b < e; b++) {
        const o = b * 4, p = 0.08;
        if (wx > grid.boxes[o] - p && wx < grid.boxes[o + 2] + p && wz > grid.boxes[o + 1] - p && wz < grid.boxes[o + 3] + p) occ[y * w + x] = ch === '#' ? 1 : 0.35;
      }
    }
  }
  const blur = (a, r, it) => {
    const t = new Float32Array(n);
    for (let q = 0; q < it; q++) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let d = -r; d <= r; d++) s += a[y * w + Math.max(0, Math.min(w - 1, x + d))]; t[y * w + x] = s / (2 * r + 1); }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let d = -r; d <= r; d++) s += t[Math.max(0, Math.min(h - 1, y + d)) * w + x]; a[y * w + x] = s / (2 * r + 1); }
    }
  };
  blur(grass, 1, 2); blur(occ, 1, 2);
  const d = new Uint8Array(n * 4);
  for (let k = 0; k < n; k++) { d[k * 4] = grass[k] * 255; d[k * 4 + 1] = 255 * (1 - Math.min(1, occ[k] * 0.95)); d[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function buildGround(grid) {
  const uniforms = {
    ...surfaceUniforms(),
    uIds: { value: idTexture(grid) }, uMask: { value: maskTexture(grid) },
    uGrMap: { value: new THREE.Vector4(grid.originX, grid.originZ, 1 / (grid.w * grid.cellSize), 1 / (grid.h * grid.cellSize)) },
  };
  if (PAVE.length) {
    uniforms.uPavL = { value: PAVE.map(([, p]) => SURFACE_INDEX[p.layer]) };
    uniforms.uPavT = { value: PAVE.map(([, p]) => new THREE.Vector4(...p.tint, p.rough)) };
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  mat.userData.fx = {
    key: 'suelo', grime: 0.55, foot: 0, wet: 0, uniforms,
    pars: `${SURF_PARS}
uniform sampler2D uIds; uniform sampler2D uMask; uniform vec4 uGrMap;
${PAVE.length ? `uniform int uPavL[${PAVE.length}]; uniform vec4 uPavT[${PAVE.length}];` : ''}`,
    pre: /* glsl */`
      float gPud = 0.; float gAo = 1.;
      {
        vec2 q = (wPos.xz - uGrMap.xy) * uGrMap.zw;
        int id = int(texture2D(uIds, q).r * 255. + .5);
        ${PAVE.length ? `vec4 pav = vec4(1., 1., 1., -1.); if (id >= ${SURFACES.length}) { pav = uPavT[id - ${SURFACES.length}]; id = uPavL[id - ${SURFACES.length}]; }` : ''}
        vec4 mk = texture2D(uMask, q);
        vec4 nz = texture2D(uNoiseT, wPos.xz * .31), nl = mix(texture2D(uNoiseT, wPos.xz * .021 + .4), texture2D(uNoiseT, wPos.zx * .0137 + .71), .5);
        vec2 g; vec4 s = surf(id, wPos.xz, g);
        float rough = uSurfRough[id] + (.5 - s.a) * .22;
        metalnessFactor = uSurfMetal[id];
        ${PAVE.length ? 'if (pav.a > 0.) { s.rgb *= pav.rgb; rough = pav.a + (.5 - s.a) * .1; }' : ''}
        float out0 = 1. - wIndoor(wPos.xz);
        // Hierba con borde irregular sobre el asfalto.
        float gr = smoothstep(.42, .62, mk.r + (nz.r - .5) * .55) * out0;
        if (gr > .001) {
          vec2 g2; vec4 s2 = surf(${SURFACE_INDEX.tierra}, wPos.xz, g2);
          s2.rgb *= mix(.8, 1.25, nl.r);
          s = mix(s, s2, gr); g = mix(g, g2, gr); rough = mix(rough, .97, gr);
        }
        // Asfalto: manchas de aceite, parches y rodadas a gran escala.
        if (id == ${SURFACE_INDEX.asfalto}) {
          float oil = smoothstep(.86, 1.02, nl.b * nl.r + nz.a * .35) * (1. - gr);
          s.rgb *= mix(vec3(1.), vec3(.45, .44, .46), oil * .7) * mix(.88, 1.10, nl.a);
          rough = mix(rough, .38, oil * .7);
        }
        // Charcos: más y más grandes cuando llueve.
        float pn = nl.a * .62 + texture2D(uNoiseT, wPos.xz * .093 + .13).r * .38;
        gPud = smoothstep(.60 - uWet * .16, .68 - uWet * .10, pn) * out0 * (1. - gr * .85) * (.10 + .90 * uWet) * float(id == ${SURFACE_INDEX.asfalto} || id == ${SURFACE_INDEX.acera});
        float damp = max(uWet * out0, smoothstep(.50, .66, pn) * out0 * .10);
        s.rgb *= 1. - .42 * damp;
        rough = mix(rough, .34, damp * .75);
        rough = mix(rough, .045, gPud);
        g *= 1. - gPud;
        if (uWet > .02 && gPud > .05) {
          // Ondas de las gotas en los charcos.
          vec2 rp = wPos.xz * 3.; vec2 c0 = floor(rp);
          for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) {
            vec2 c = c0 + vec2(a, b); vec3 h = fract(sin(vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)))) * 43758.5453);
            float t = fract(uTimeW * 1.3 + h.z); vec2 d = rp - c - h.xy; float l = length(d);
            float w = sin((l - t * .9) * 28.) * smoothstep(.22, 0., abs(l - t * .9)) * (1. - t);
            g += d / max(l, .01) * w * .28 * gPud * uWet;
          }
        }
        diffuseColor.rgb = s.rgb;
        roughnessFactor = clamp(rough, .04, 1.);
        wNor = normalize(vec3(-g.x, 1., -g.y));
        normal = normalize((viewMatrix * vec4(wNor, 0.)).xyz);
        gAo = mix(.38, 1., smoothstep(0., .95, mk.g));
      }`,
    post: 'reflectedLight.indirectDiffuse *= gAo; reflectedLight.indirectSpecular *= mix(gAo, 1., gPud); reflectedLight.directDiffuse *= mix(1., gAo, .6);',
  };
  const geo = new THREE.PlaneGeometry(260, 260);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(grid.originX + grid.w * grid.cellSize / 2, 0, grid.originZ + grid.h * grid.cellSize / 2);
  mesh.receiveShadow = true;
  mesh.name = 'suelo';
  mesh.userData.dispose = () => { geo.dispose(); mat.dispose(); uniforms.uIds.value.dispose(); uniforms.uMask.value.dispose(); };
  return mesh;
}

/** Muros: yeso pintado por dentro y ladrillo visto por fuera (según a qué lado mire la cara). */
export function wallFx() {
  return {
    key: 'muro', grime: 0.8, foot: 1, uniforms: surfaceUniforms(), pars: SURF_PARS,
    pre: /* glsl */`
      if (abs(wNor.y) < .5) {
        float ext = 1. - wIndoor(wPos.xz + wNor.xz * .35);
        int L = ext > .5 ? ${SURFACE_INDEX.ladrillo} : ${SURFACE_INDEX.yeso};
        bool ax = abs(wNor.x) > abs(wNor.z);
        vec2 p = ax ? wPos.zy : wPos.xy; vec2 g; vec4 s = surf(L, p, g);
        // Humedad que sube desde el suelo por fuera y churretes que bajan del remate.
        vec4 nz = texture2D(uNoiseT, vec2(p.x * .35, p.y * .05));
        float drip = smoothstep(.55, .85, nz.r) * smoothstep(.9, 2.6, wPos.y);
        s.rgb *= 1. - ext * (.30 * smoothstep(.7, 0., wPos.y + nz.a * .5 - .25) + .22 * drip) - (1. - ext) * .05 * drip;
        diffuseColor.rgb = s.rgb * mix(vec3(1.), diffuseColor.rgb * 1.12, 1. - ext);
        roughnessFactor = uSurfRough[L] + (.5 - s.a) * .2;
        vec3 t = ax ? vec3(0., 0., 1.) : vec3(1., 0., 0.);
        wNor = normalize(wNor - t * g.x - vec3(0., 1., 0.) * g.y);
        normal = normalize((viewMatrix * vec4(wNor, 0.)).xyz);
      }`,
  };
}
