import * as THREE from 'three';
import { EDIFICIOS } from '../props/buildings.js';
import { SURFACES, SURFACE_INDEX, SURF_PARS, surfaceUniforms } from './Surfaces.js';
import { STATION, ROOMS_LIST, roomAt, ROOM_BY_ID, SHAPES, shapeDist } from '../../systems/Station.js';

// Suelo de todo el mapa en un solo draw call: un plano cuyo shader busca el material de cada
// punto en un mapa de ids (8 px por celda) y lo saca de la texture array con relieve. Una
// máscara suave aporta la hierba, la oclusión de contacto de muros y muebles y los charcos.
const RES = 8, MRES = 4;
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
/** Color medio (lineal) de las capas que se tiñen, para que `color` sea el color final que se ve. */
const MEDIA = { yeso: [0.67, 0.64, 0.585], hormigon: [0.27, 0.262, 0.24], moqueta: [0.09, 0.14, 0.24], acera: [0.215, 0.2, 0.18], hormigon_lineas: [0.185, 0.19, 0.185], baldosa_azul: [0.19, 0.39, 0.5], ladrillo: [0.19, 0.06, 0.035] };
const tintOf = (hex, layer) => lin(hex).map((v, k) => v / MEDIA[layer][k]);
// Suelos exteriores propios del escenario (pistas, césped artificial, agua…): una capa de siempre
// teñida. En el mapa de ids van detrás de las capas normales.
const PAVE = Object.entries(STATION.pavimentos ?? {});
const PAVE_INDEX = Object.fromEntries(PAVE.map(([id], k) => [id, SURFACES.length + k]));

const MODOS = { liso: 1, cesped: 2, agua: 3, caucho: 4 };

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
    const sd = SHAPES.length ? shapeDist((x + 0.5) / RES, (y + 0.5) / RES) : null;
    if (sd !== null) return SURFACE_INDEX[sd > 0 ? ROOM_BY_ID[roomAt((x / RES) | 0, (y / RES) | 0) ?? SHAPES[0].room.id].floor : 'acera'];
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
    grass[y * w + x] = f === 'hierba' || ((ch === 'o' || ch === 'n' || (ch === 'L' && PAVE.length)) && !roomAt(i, j) && nearGrass(i, j)) ? 1 : 0;
    const sd = SHAPES.length ? shapeDist((x + 0.5) / MRES, (y + 0.5) / MRES) : null;
    if (sd !== null && ch !== 'o') { if (Math.abs(sd) < 0.23) occ[y * w + x] = 1; if (sd > -0.6) grass[y * w + x] = 0; continue; }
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
    uniforms.uPavT = { value: PAVE.map(([, p]) => new THREE.Vector4(...tintOf(p.color, p.layer), p.rough)) };
    uniforms.uPavM = { value: PAVE.map(([, p]) => MODOS[p.modo] ?? 0) };
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  mat.userData.fx = {
    key: 'suelo', grime: 0.55, foot: 0, wet: 0, uniforms,
    pars: `${SURF_PARS}
uniform sampler2D uIds; uniform sampler2D uMask; uniform vec4 uGrMap;
${PAVE.length ? `uniform int uPavL[${PAVE.length}]; uniform vec4 uPavT[${PAVE.length}]; uniform int uPavM[${PAVE.length}];` : ''}`,
    pre: /* glsl */`
      float gPud = 0.; float gAo = 1.;
      {
        vec2 q = (wPos.xz - uGrMap.xy) * uGrMap.zw;
        int id = int(texture2D(uIds, q).r * 255. + .5);
        ${PAVE.length ? `vec4 pav = vec4(1., 1., 1., -1.); int pm = 0; if (id >= ${SURFACES.length}) { pav = uPavT[id - ${SURFACES.length}]; pm = uPavM[id - ${SURFACES.length}]; id = uPavL[id - ${SURFACES.length}]; }
        vec2 sp = wPos.xz, wv = vec2(0.);
        if (pm == 3) { // agua: dos trenes de ondas que además refractan el fondo
          vec2 a = texture2D(uNoiseT, sp * .11 + uTimeW * vec2(.013, .021)).rg, c = texture2D(uNoiseT, sp * .17 - uTimeW * vec2(.019, .011)).ra;
          wv = (a + c - 1.); sp += wv * .22;
        }` : 'vec2 sp = wPos.xz;'}
        vec4 mk = texture2D(uMask, q);
        vec4 nz = texture2D(uNoiseT, wPos.xz * .31), nl = mix(texture2D(uNoiseT, wPos.xz * .021 + .4), texture2D(uNoiseT, wPos.zx * .0137 + .71), .5);
        vec2 g; vec4 s = surf(id, sp, g);
        float rough = uSurfRough[id] + (.5 - s.a) * .22;
        metalnessFactor = uSurfMetal[id];
        ${PAVE.length ? `if (pav.a > 0.) {
          vec3 base = s.rgb * pav.rgb; rough = pav.a + (.5 - s.a) * .1;
          vec3 plano = pav.rgb * vec3(${MEDIA.hormigon.join(', ')});
          if (pm == 1) { base = mix(plano, base, .42); g *= .25; }                        // resina de pista
          if (pm == 2) { base *= mix(.78, 1.2, step(.5, fract(wPos.x * .25))) * mix(.85, 1.15, nl.r) * mix(.8, 1.2, nz.a); g *= 1.6; } // segado a franjas
          if (pm == 3) {                                                                 // brillos del fondo (cáusticas)
            float c1 = texture2D(uNoiseT, wPos.xz * .29 + wv * .5 + uTimeW * .02).r, c2 = texture2D(uNoiseT, wPos.zx * .33 - wv * .5 - uTimeW * .017).r;
            float ca = pow(1. - min(1., abs(c1 - c2) * 5.), 3.); base = base * (.82 + ca * .75) + vec3(.0, .02, .03); g = wv * .10; rough = .07;
          }
          if (pm == 4) { vec4 mt = texture2D(uNoiseT, wPos.xz * 3.1); base = mix(plano, base, .3) * mix(.72, 1.3, smoothstep(.42, .6, mt.g)); g *= .2; } // caucho moteado
          s.rgb = base;
        }` : ''}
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
  if (EDIFICIOS.length) return facadeFx();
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

/**
 * Muros con acabado por edificio (station.json → acabados): capa y color, zócalo, franja y chapa
 * grecada. El edificio de cada pieza llega en el atributo de instancia `aFach`.
 */
function facadeFx() {
  const E = EDIFICIOS, n = E.length, v4 = (f) => ({ value: E.map((e) => new THREE.Vector4(...f(e))) });
  return {
    key: `fachadas${n}`, grime: 0.7, foot: 1,
    vert: { pars: 'attribute float aFach; varying float vFach;', pre: 'vFach = aFach;' },
    uniforms: {
      ...surfaceUniforms(),
      uFaL: { value: E.map((e) => SURFACE_INDEX[e.capa ?? 'yeso']) },
      uFaT: v4((e) => [...tintOf(e.color, e.capa ?? 'yeso'), e.rugosidad ?? 0.85]),
      uFaZ: v4((e) => (e.zocalo ? [...lin(e.zocalo), e.zocaloAlto ?? 0.8] : [0, 0, 0, 0])),
      uFaF: v4((e) => (e.franja ? [...lin(e.franja), e.franjaY ?? 2.2] : [0, 0, 0, 9])),
      uFaG: { value: E.map((e) => e.greca ?? 0) },
    },
    pars: `${SURF_PARS}
varying float vFach; uniform int uFaL[${n}]; uniform vec4 uFaT[${n}]; uniform vec4 uFaZ[${n}]; uniform vec4 uFaF[${n}]; uniform float uFaG[${n}];`,
    pre: /* glsl */`
      if (abs(wNor.y) < .5) {
        float ext = 1. - wIndoor(wPos.xz + wNor.xz * .35);
        int F = int(vFach + .5), L = ext > .5 ? uFaL[F] : ${SURFACE_INDEX.yeso};
        vec3 t = normalize(vec3(abs(wNor.z), 0., -wNor.x * sign(wNor.z + 1e-4))); // tangente: sirve también en diagonal
        vec2 p = vec2(dot(wPos, t), wPos.y); vec2 g; vec4 s = surf(L, p, g);
        vec4 nz = texture2D(uNoiseT, vec2(p.x * .35, p.y * .05));
        float drip = smoothstep(.55, .85, nz.r) * smoothstep(.9, 2.6, wPos.y);
        float rough = uSurfRough[L];
        if (ext > .5) {
          float lum = dot(s.rgb, vec3(.33)) / ${(MEDIA.yeso.reduce((a, b) => a + b) / 3).toFixed(3)};
          s.rgb *= uFaT[F].rgb; rough = uFaT[F].a;
          float per = uFaG[F];
          if (per > 0.) { // chapa grecada: valles estrechos entre nervios
            float q = fract(p.x / per), e = smoothstep(.0, .10, q) * (1. - smoothstep(.62, .74, q));
            g.x += (smoothstep(.0, .05, q) * (1. - smoothstep(.05, .10, q)) - smoothstep(.62, .68, q) * (1. - smoothstep(.68, .74, q))) * .9;
            s.rgb *= mix(.74, 1., e);
          }
          if (wPos.y < uFaZ[F].a) { s.rgb = uFaZ[F].rgb * mix(1., lum, .7); g *= .5; rough = .8; }
          else if (wPos.y > uFaF[F].a && wPos.y < uFaF[F].a + .16) s.rgb = uFaF[F].rgb * mix(1., lum, .6);
        }
        s.rgb *= 1. - ext * (.24 * smoothstep(.6, 0., wPos.y + nz.a * .5 - .25) + .16 * drip) - (1. - ext) * .05 * drip;
        diffuseColor.rgb = s.rgb * mix(vec3(1.), diffuseColor.rgb * 1.12, 1. - ext);
        roughnessFactor = rough + (.5 - s.a) * .2;
        wNor = normalize(wNor - t * g.x - vec3(0., 1., 0.) * g.y);
        normal = normalize((viewMatrix * vec4(wNor, 0.)).xyz);
      }`,
  };
}
