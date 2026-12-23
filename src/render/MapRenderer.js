import * as THREE from 'three';
import { withCutaway } from './Cutaway.js';
import { buildGround, wallFx } from './gfx/Ground.js';
import { splitGeometry } from './gfx/Chunks.js';
import { SURFACE_INDEX } from './gfx/Surfaces.js';
import { worldUniforms } from './gfx/WorldShading.js';
import { PropBuilder } from './props/Builder.js';
import { STATION, SHAPES, shapeDist } from '../systems/Station.js';
import { EDIFICIOS, edificioAt, shapeSegments } from './props/buildings.js';

// Mapa a partir de la rejilla: el suelo (gfx/Ground.js, 1 draw call) y un InstancedMesh por tipo
// de obstáculo; los muros llevan yeso por dentro y ladrillo por fuera.

// Paleta "maqueta": tonos claros y suaves (referencia visual de Carlos).
export const FLOOR_COLORS = {
  hierba: [0x9cbb72, 0x9fbe75, 0x99b870],
  asfalto: [0x7e8187, 0x80838a, 0x7b7e84],
  interior: [0xe9e4d9, 0xb9b2a5], // damero de baldosas suave
};
/** Suelos válidos de las salas (station.json → rooms[].floor): id → capa de material. */
export const ROOM_FLOORS = Object.fromEntries(['damero', 'hormigon', 'hormigon_lineas', 'moqueta', 'linoleo', 'madera', 'chapa', 'baldosa_blanca', 'baldosa_azul', 'terrazo'].map((id) => [id, { layer: SURFACE_INDEX[id] }]));

const BLOCK_STYLE = {
  '#': { color: 0xeee5d3, cutaway: true, cap: 0x2b2b30 },
  '=': { color: 0xb8bec4 },
  '|': { color: 0x3a3d42, bars: true },
  'c': { color: 0x2c4f8c, cutaway: true },
  'k': { color: 0x3f7a5a, cutaway: true },
  'o': { color: 0xc49a6c },
  'L': { color: 0x3a3a3e, pole: true },
};

export class MapRenderer {
  /**
   * @param {{ skip?: Iterable<string> }} [opts] tiles que dibuja otro sistema (p. ej. PropRenderer);
   *   su colisión sigue existiendo, solo se omite la caja provisional.
   */
  constructor(scene, grid, opts = {}) {
    this.scene = scene;
    this.grid = grid;
    this.skip = new Set(opts.skip ?? []);
    this.group = new THREE.Group();
    this.group.name = 'mapa';
    scene.add(this.group);
    this.buildFloor();
    this.buildBlocks();
  }

  /** Suelo de todo el mapa (y más allá, para que no se vea el vacío): ver gfx/Ground.js. */
  buildFloor() {
    this.ground = buildGround(this.grid);
    this.group.add(this.ground);
  }

  buildBlocks() {
    const { grid } = this;
    const byChar = new Map();
    for (let j = 0; j < grid.h; j++) {
      for (let i = 0; i < grid.w; i++) {
        const ch = grid.chars[grid.index(i, j)];
        if (!BLOCK_STYLE[ch] || this.skip.has(ch)) continue;
        if (!byChar.has(ch)) byChar.set(ch, []);
        byChar.get(ch).push([i, j]);
      }
    }

    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const pole = new THREE.CylinderGeometry(0.09, 0.12, 1, 8);
    pole.translate(0, 0.5, 0);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const tint = new THREE.Color(), turn = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

    for (const [ch, cells] of byChar) {
      const style = BLOCK_STYLE[ch];
      const t = grid.tiles[ch];
      const pieces = this.buildPieces(ch, cells, style);
      if (style.bars) { this.buildBars(pieces, t.height, style.color); continue; }
      if (ch === '=') { this.buildFence(pieces, t.height); continue; }
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
      if (ch === '#') mat.userData.fx = wallFx();
      if (style.cutaway) withCutaway(mat);
      let geo = style.pole ? pole : box;
      if (ch === '#' && EDIFICIOS.length) { // acabado de cada edificio
        geo = box.clone();
        geo.setAttribute('aFach', new THREE.InstancedBufferAttribute(new Float32Array(pieces.map((p) => (edificioAt(p.i, p.j)?.index ?? 0))), 1));
      }
      const mesh = new THREE.InstancedMesh(geo, mat, pieces.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      pieces.forEach((p, n) => {
        pos.set(p.x, 0, p.z);
        scl.set(p.sx, t.height, p.sz);
        m.compose(pos, p.ry ? turn.setFromAxisAngle(UP, p.ry) : q, scl);
        mesh.setMatrixAt(n, m);
        const v = 0.95 + (((p.i * 31 + p.j * 17) % 9) / 9) * 0.1;
        tint.setHex(style.color).multiplyScalar(v);
        mesh.setColorAt(n, tint);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.group.add(mesh);

      // Remate oscuro sobre los muros (estilo maqueta con muros cortados).
      if (style.cap) {
        const capMat = withCutaway(new THREE.MeshStandardMaterial({ color: EDIFICIOS.length ? 0xffffff : style.cap, roughness: 0.6 }));
        const caps = new THREE.InstancedMesh(box, capMat, pieces.length);
        pieces.forEach((p, n) => {
          pos.set(p.x, t.height, p.z);
          scl.set(p.sx + 0.04, 0.07, p.sz + 0.04);
          m.compose(pos, p.ry ? turn.setFromAxisAngle(UP, p.ry) : q, scl);
          caps.setMatrixAt(n, m);
          if (EDIFICIOS.length) caps.setColorAt(n, tint.set(edificioAt(p.i, p.j)?.remate ?? '#2b2b30'));
        });
        caps.castShadow = true;
        this.group.add(caps);
      }
    }

    this.buildShopMarkers();
  }

  /**
   * Convierte celdas en cajas. Los tiles finos (muros, vallas, rejas) usan exactamente
   * las cajas de colisión de NavGrid, así lo que se ve y lo que choca coincide siempre.
   */
  buildPieces(ch, cells, style) {
    const { grid } = this;
    const cs = grid.cellSize;
    const pieces = [];
    // Edificios achaflanados: tramos rectos y diagonales en vez de la escalera de celdas (que sí choca).
    if (ch === '#') for (const s of SHAPES) for (const g of shapeSegments(s)) pieces.push({ i: s.x0, j: s.y0, x: grid.originX + g.x * cs, z: grid.originZ + g.z * cs, sx: g.len, sz: 0.3, ry: g.ry });
    for (const [i, j] of cells) {
      if (ch === '#' && SHAPES.length && shapeDist(i + 0.5, j + 0.5) !== null) continue;
      const k = grid.index(i, j);
      if (grid.collisionInset[k] > 0) {
        for (let b = grid.boxStart[k], end = b + grid.boxCount[k]; b < end; b++) {
          const o = b * 4;
          const [x0, z0, x1, z1] = [grid.boxes[o], grid.boxes[o + 1], grid.boxes[o + 2], grid.boxes[o + 3]];
          pieces.push({ i, j, x: (x0 + x1) / 2, z: (z0 + z1) / 2, sx: x1 - x0, sz: z1 - z0 });
        }
      } else if (style.pole) {
        pieces.push({ i, j, x: grid.centerX(i), z: grid.centerZ(j), sx: 1, sz: 1 });
      } else {
        pieces.push({ i, j, x: grid.centerX(i), z: grid.centerZ(j), sx: cs * 0.96, sz: cs * 0.96 });
      }
    }
    return pieces;
  }

  /** Rejas de calabozo: barrotes verticales cada 16 cm más travesaños arriba y abajo. */
  buildBars(pieces, height, color) {
    const SPACING = 0.16, BAR = 0.045, RAIL = 0.07;
    const bars = [], rails = [];
    for (const p of pieces) {
      const alongX = p.sx >= p.sz;
      const len = alongX ? p.sx : p.sz;
      const n = Math.max(1, Math.round(len / SPACING));
      for (let k = 0; k < n; k++) {
        const o = -len / 2 + (k + 0.5) * (len / n);
        bars.push([alongX ? p.x + o : p.x, alongX ? p.z : p.z + o]);
      }
      for (const y of [0.08, height / 2, height - RAIL / 2]) rails.push({ p, y, alongX, len });
    }
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.6 });
    this.barMaterial = mat; // las rejas cambian de color con el nivel de los calabozos
    const barGeo = new THREE.BoxGeometry(BAR, height, BAR);
    barGeo.translate(0, height / 2, 0);
    const barMesh = new THREE.InstancedMesh(barGeo, mat, bars.length);
    const m = new THREE.Matrix4();
    bars.forEach(([x, z], k) => { m.makeTranslation(x, 0, z); barMesh.setMatrixAt(k, m); });
    const railMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, RAIL, 1), mat, rails.length);
    rails.forEach(({ p, y, alongX, len }, k) => {
      m.makeScale(alongX ? len : RAIL, 1, alongX ? RAIL : len);
      m.setPosition(p.x, y, p.z);
      railMesh.setMatrixAt(k, m);
    });
    for (const mesh of [barMesh, railMesh]) {
      mesh.castShadow = true;
      this.group.add(mesh);
    }
  }

  /** Valla del recinto: murete de hormigón, pilares y reja de lanzas (se ve a través). */
  buildFence(pieces, height) {
    const b = new PropBuilder({ bevel: true, round: false }), BASE = 0.42, V = STATION.valla, IRON = V ? parseInt(V.reja.slice(1), 16) : 0x2f363e, STONE = V ? parseInt(V.murete.slice(1), 16) : 0x8f8b82;
    pieces.forEach((p, n) => {
      const ax = p.sx >= p.sz, len = ax ? p.sx : p.sz;
      b.root(p.x, 0, p.z, ax ? 0 : Math.PI / 2);
      b.box(0, 0, 0, len + 0.01, BASE, 0.2, STONE, { mat: 'mate', bevel: 0.015 }); b.box(0, BASE, 0, len + 0.01, 0.05, 0.25, 0xa8a399, { mat: 'mate' });
      if (len > 0.6 && n % 3 === 0) { b.box(0, BASE, 0, 0.11, height - BASE + 0.04, 0.11, IRON, { mat: 'hierro' }); b.box(0, height + 0.02, 0, 0.15, 0.05, 0.15, IRON, { mat: 'hierro' }); }
      for (const y of [BASE + 0.14, height - 0.22]) b.box(0, y, 0, len + 0.01, 0.035, 0.045, IRON, { mat: 'hierro', bevel: 0 });
      const k = Math.max(1, Math.round(len / 0.2));
      for (let q = 0; q < k; q++) { const x = -len / 2 + (q + 0.5) * len / k; b.box(x, BASE + 0.05, 0, 0.024, height - BASE - 0.1, 0.024, IRON, { mat: 'hierro', bevel: 0, ao: 0 }); b.cyl(x, height - 0.05, 0, 0.001, 0.022, 0.09, IRON, 4, { mat: 'hierro', ao: 0 }); }
    });
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
    mat.userData.fx = { pbr: true };
    withCutaway(mat);
    for (const geo of splitGeometry(b.toGeometry('solid'))) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  /** Marcas de las tiendas: aros luminosos que laten en el suelo, delante de cada mostrador. */
  buildShopMarkers() {
    const { grid } = this;
    const shopColors = { armeria: 0xffb52e, enfermeria: 0xff4a3a, almacen: 0x3a8cff, despacho: 0xb06aff };
    const spots = Object.entries(grid.shops).flatMap(([name, list]) => list.map(({ i, j }) => [grid.centerX(i), grid.centerZ(j), new THREE.Color(shopColors[name])]));
    const geo = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2);
    geo.setAttribute('position', p.attributes.position); geo.setAttribute('uv', p.attributes.uv); geo.setIndex(p.index);
    geo.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap(([x, z]) => [x, z])), 2));
    geo.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap(([, , c]) => [c.r, c.g, c.b])), 3));
    geo.instanceCount = spots.length;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTimeW: worldUniforms.uTimeW }, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec2 iP; attribute vec3 iC; varying vec2 vU; varying vec3 vC; void main() { vU = uv * 2. - 1.; vC = iC; gl_Position = projectionMatrix * viewMatrix * vec4(position + vec3(iP.x, .035, iP.y), 1.); }',
      fragmentShader: `varying vec2 vU; varying vec3 vC; uniform float uTimeW; void main() { float r = length(vU), a = atan(vU.y, vU.x), t = uTimeW;
        float ring = smoothstep(.045, 0., abs(r - .74)), dash = smoothstep(.03, 0., abs(r - .90)) * step(.35, fract(a * 1.909 + t * .12)), w = fract(t * .45), wave = smoothstep(.10, 0., abs(r - w * .74)) * (1. - w), core = smoothstep(.75, 0., r) * .22;
        gl_FragColor = vec4(vC * (ring * 1.7 + dash * .9 + wave * .8 + core) * (.85 + .15 * sin(t * 3.)), 1.); }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false; m.renderOrder = 3; m.name = 'tiendas';
    this.group.add(m);
  }
}
