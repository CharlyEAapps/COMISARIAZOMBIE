import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import tiles from '../src/data/tiles.json';
import { parseCharacters } from '../src/render/gfx/Characters.js';
import { RECIPES } from '../src/audio/Synth.js';
import { fillText, resolveParams } from '../src/systems/missionUtils.js';
import { mergeData, SCENARIO_DATA, localize } from '../src/core/Scenario.js';
import { migrate } from '../src/save/SaveStore.js';

// El escenario se elige al cargar los módulos: aquí se fuerza el colegio y se importan de nuevo.
let S, NavGrid, Station, D, WideFlowField, PF, Builder, Mis, Barrels, grid, dist, vi;
beforeAll(async () => {
  ({ vi } = await import('vitest'));
  globalThis.__ESCENARIO = 'colegio';
  vi.resetModules();
  S = await import('../src/core/Scenario.js');
  ({ NavGrid } = await import('../src/systems/NavGrid.js'));
  Station = await import('../src/systems/Station.js');
  D = await import('../src/systems/Despacho.js');
  ({ WideFlowField } = await import('../src/systems/FlowField.js'));
  PF = await import('../src/render/props/PropFactory.js');
  Builder = await import('../src/render/props/Builder.js');
  Mis = await import('../src/systems/MissionTypes.js');
  Barrels = await import('../src/systems/Barrels.js');
  delete globalThis.__ESCENARIO;
  grid = new NavGrid(S.SCENARIO_DATA.map.rows, tiles, 1);
  dist = grid.bfs(grid.playerStart.i, grid.playerStart.j);
});
const ch = (i, j) => grid.chars[grid.index(i, j)];
const reach = (i, j) => dist[grid.index(i, j)] >= 0;

describe('Escenarios', () => {
  it('mergeData mezcla objetos, sustituye listas y no toca el original', () => {
    const a = { x: 1, o: { l: [1, 2], k: 3 } };
    expect(mergeData(a, { o: { l: [9] } })).toEqual({ x: 1, o: { l: [9], k: 3 } });
    expect(a.o.l).toEqual([1, 2]);
  });
  it('el colegio comparte precios y equilibrado con la comisaría', async () => {
    const base = (await import('../src/data/despacho.json')).default.upgrades;
    for (const [id, u] of Object.entries(S.SCENARIO_DATA.despacho.upgrades)) expect(u.prices, id).toEqual(base[id].prices);
    expect(new Set(S.SCENARIOS.map((s) => s.runKey)).size).toBe(S.SCENARIOS.length);
  });
  it('la comisaría usa sus datos de siempre, sin mezclas', async () => {
    const files = ['zombies', 'waves', 'humor', 'story', 'familia', 'shop', 'interactions', 'meta', 'audio', 'textos', 'missions', 'despacho'];
    for (const f of files) expect(SCENARIO_DATA[f], f).toEqual((await import(`../src/data/${f}.json`)).default);
    expect(localize('la comisaría')).toBe('la comisaría');
  });
  it('los récords antiguos, sin escenario, cuentan como de la comisaría', () => {
    const r = migrate({ records: [{ points: 5 }, { points: 3, scenario: 'colegio' }] }).records;
    expect(r.map((x) => x.scenario)).toEqual(['comisaria', 'colegio']);
  });
  it('ningún texto del colegio habla del parking', () => {
    const t = JSON.stringify([S.SCENARIO_DATA.missions, S.SCENARIO_DATA.despacho.upgrades, Station.STATION]);
    expect(t).not.toMatch(/parking/i);
  });
});

describe('Mapa del colegio', () => {
  it('un inicio en conserjería, las 4 tiendas en su sala y todo alcanzable', () => {
    expect([grid.w, grid.h]).toEqual([96, 104]);
    expect(S.SCENARIO_DATA.map.rows.join('').split('P').length - 1).toBe(1);
    expect(Station.roomAt(grid.playerStart.i, grid.playerStart.j)).toBe('recepcion');
    for (const s of ['armeria', 'enfermeria', 'almacen', 'despacho']) {
      const [{ i, j }] = grid.shops[s];
      expect(Station.roomAt(i, j)).toBe(s);
      expect(reach(i, j), s).toBe(true);
    }
    const isolated = [];
    for (let j = 0; j < grid.h; j++) for (let i = 0; i < grid.w; i++) if (grid.isWalkable(i, j) && !reach(i, j)) isolated.push(`${i},${j}`);
    expect(isolated).toEqual([]);
  });

  it('las apariciones quedan a una distancia parecida a la de la comisaría', () => {
    for (const s of grid.spawns) {
      const d = dist[grid.index(s.i, s.j)];
      expect(d, `${s.i},${s.j}`).toBeGreaterThanOrEqual(45);
      expect(d, `${s.i},${s.j}`).toBeLessThanOrEqual(80);
    }
  });

  it('salas, puertas y muebles cuadran con station.json', () => {
    for (const r of Station.ROOMS_LIST) {
      if (!r.rect) { expect(r.sign, r.id).toBeTruthy(); continue; }
      const [x0, y0, x1, y1] = r.rect;
      if (!r.shape) {
        for (let i = x0 - 1; i <= x1 + 1; i++) for (const j of [y0 - 1, y1 + 1]) expect('#D', `${r.id} ${i},${j}`).toContain(ch(i, j));
        for (let j = y0 - 1; j <= y1 + 1; j++) for (const i of [x0 - 1, x1 + 1]) expect('#D', `${r.id} ${i},${j}`).toContain(ch(i, j));
      }
      for (const f of r.furniture ?? []) for (const [i, j] of PF.furnitureGroup(r, f).cells) expect(ch(i, j), `${r.id} ${f.type} ${i},${j}`).toBe('o');
      for (const t of r.tiles ?? []) expect(ch(x0 + t.x, y0 + t.y)).toBe(t.ch);
      expect(Station.roomSigns(r).length > 0 || !!r.noSign, `${r.id} sin cartel`).toBe(true);
    }
    const all = Station.ROOMS_LIST.flatMap((r) => r.upgrades ?? []);
    expect([...all].sort()).toEqual([...D.UPGRADE_IDS].sort());
  });

  it('los zombis grandes (2×2) llegan desde cada aparición a conserjería y a todas las salas', () => {
    const ff = new WideFlowField(grid);
    ff.compute(grid.playerStart.i, grid.playerStart.j);
    for (const s of grid.spawns) expect(ff.dist[grid.index(s.i, s.j)], `${s.i},${s.j}`).toBeLessThan(Infinity);
    const sp = grid.spawns[0];
    for (const [id, r] of Object.entries(Station.ROOM_RECTS)) {
      let best = null, bd = Infinity;
      const cx = (r.x0 + r.x1) / 2, cz = (r.y0 + r.y1) / 2;
      for (let j = r.y0; j <= r.y1; j++) for (let i = r.x0; i <= r.x1; i++) {
        const d = (i - cx) ** 2 + (j - cz) ** 2;
        if (grid.isWalkable(i, j) && d < bd) { bd = d; best = [i, j]; }
      }
      ff.compute(...best);
      expect(ff.dist[grid.index(sp.i, sp.j)], id).toBeLessThan(Infinity);
    }
  });

  it('se entra al refugio por 5 accesos y a la parcela de las aulas por 3 huecos de la valla', () => {
    expect(D.exteriorDoorGroups(grid).length).toBe(5);
    const gates = D.UPGRADES.portones.gates;
    expect(gates.length).toBe(3);
    const rows = S.SCENARIO_DATA.map.rows.map((r) => r.split(''));
    for (const [x0, y0, x1, y1] of gates) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { expect(grid.isWalkable(x, y)).toBe(true); rows[y][x] = '#'; }
    const g2 = new NavGrid(rows.map((r) => r.join('')), tiles, 1);
    const d2 = g2.bfs(g2.playerStart.i, g2.playerStart.j);
    for (const s of g2.spawns) expect(d2[g2.index(s.i, s.j)]).toBe(-1); // cerrados los 3, no entra nadie
  });

  it('todo lo que se coloca por coordenadas cae en sitio libre y alcanzable', () => {
    const U = D.UPGRADES, bad = [];
    const free = (x, z, what) => { if (!grid.isWalkable(Math.floor(x), Math.floor(z)) || !reach(Math.floor(x), Math.floor(z))) bad.push(`${what} ${x},${z} = '${ch(Math.floor(x), Math.floor(z))}'`); };
    for (const k of Barrels.barrelCells(grid, 2)) free(k % grid.w, (k / grid.w) | 0, 'barril');
    for (const cells of D.gateTowerCells(grid)) for (const k of cells) free(k % grid.w, (k / grid.w) | 0, 'torre');
    for (const [x, z] of U.focos.positions) free(x, z, 'foco');
    free(U.generador_emergencia.x, U.generador_emergencia.z, 'generador');
    free(U.dron.base.x, U.dron.base.z, 'dron');
    free(U.luigi.bed.x, U.luigi.bed.z + 0.4, 'cama');
    const M = S.SCENARIO_DATA.missions.missions, p = { x: 0, z: 0 };
    for (const id of ['pruebas', 'gato']) for (const s of M[id].sites) free(s[0], s[1], id);
    for (const s of M.patrulla.sites) for (const dx of [-2, -1, 0, 1, 1.9]) for (const dz of [-0.9, 0.9]) free(s.x + dx, s.z + dz, 'coche');
    for (const s of M.concejal.sites) { Mis.sitePos(grid, s, p); expect('ck', `${s.x},${s.z}`).toContain(ch(grid.cellX(p.x), grid.cellZ(p.z))); }
    const f = Mis.frontDoor(grid);
    expect(ch(grid.cellX(f.x), grid.cellZ(f.z))).toBe('D');
    expect(bad).toEqual([]);
  });

  it('todas las piezas existen y se construyen a nivel 0 y al máximo dentro de sus celdas', () => {
    const { instances, interacts } = PF.buildProps(grid, S.SCENARIO_DATA.props);
    expect(instances.filter((i) => i.type === 'generador').length).toBe(1);
    expect(instances.some((i) => i.type === 'mueble_generico')).toBe(false);
    for (const t of ['taquilla', 'archivador', 'cafetera', 'botiquin_pared', 'telefono', 'radio', 'cuadro_electrico', 'alarma', 'pizarra_casos', 'ordenador_camaras', 'generador', 'cama']) expect(interacts.some((a) => a.type === t), t).toBe(true);
    for (const a of interacts) expect(reach(grid.cellX(a.x), grid.cellZ(a.z)), a.id).toBe(true);
    for (const room of Station.ROOMS_LIST) for (const level of [0, Station.roomMaxLevel(room)]) {
      for (const it of PF.buildRoom(new Builder.PropBuilder(), grid, room, level, Station.GLOBAL_MAX)) {
        if (!it.blocking) continue;
        const { i0, j0, i1, j1 } = it.bbox, m = 0.05, b = it.bounds;
        expect(b.minX >= grid.originX + i0 - m && b.maxX <= grid.originX + i1 + 1 + m && b.minZ >= grid.originZ + j0 - m && b.maxZ <= grid.originZ + j1 + 1 + m, `${room.id} L${level} ${it.type}`).toBe(true);
      }
    }
  });
});

describe('Aspecto del colegio (fase 2)', () => {
  it('cada edificio tiene su acabado y todo muro pertenece a uno', async () => {
    const st = S.SCENARIO_DATA.station, { edificioAt } = await import('../src/render/props/buildings.js');
    expect(st.acabados.length).toBe(st.buildings.length);
    let walls = 0;
    for (let j = 0; j < grid.h; j++) for (let i = 0; i < grid.w; i++) if (ch(i, j) === '#') { walls++; expect(edificioAt(i, j), `${i},${j}`).not.toBeNull(); }
    expect(walls).toBeGreaterThan(300);
  });
  it('las residencias en diagonal no se separan de sus colisiones y dejan libres las puertas', async () => {
    const { shapeSegments } = await import('../src/render/props/buildings.js');
    expect(Station.SHAPES.length).toBe(2);
    for (const s of Station.SHAPES) {
      expect(Station.shapeDist((s.x0 + s.x1 + 1) / 2, (s.y0 + s.y1 + 1) / 2)).toBeGreaterThan(2);
      for (const g of shapeSegments(s)) for (let t = -0.45; t <= 0.45; t += 0.05) { // cada punto del muro dibujado cae junto a un muro real
        const x = g.x + Math.cos(g.ry) * g.len * t, z = g.z - Math.sin(g.ry) * g.len * t;
        let near = false;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) near ||= ch(Math.floor(x + a * 0.5), Math.floor(z + b * 0.5)) === '#';
        expect(near, `${x},${z}`).toBe(true); expect(ch(Math.floor(x), Math.floor(z))).not.toBe('D');
      }
    }
  });
  it('las redes y porterías estorban el paso pero no las balas, y el agua no se pisa', () => {
    expect(tiles.n).toMatchObject({ walk: false, blocksShot: false });
    expect(tiles['~'].walk).toBe(false);
  });
  it('las piezas del exterior son del tipo pedido y se reparten en cuadros', () => {
    const P = S.SCENARIO_DATA.props, built = PF.buildProps(grid, P), all = built.instances;
    for (const t of ['porteria', 'canasta', 'red_pista', 'autobus', 'tobogan', 'columpio', 'pino', 'vaso_piscina', 'arco_entrada']) expect(all.some((i) => i.type === t), t).toBe(true);
    expect([...built.rooms.keys()].filter((k) => k.startsWith('zona-')).length).toBeGreaterThan(8);
    expect([...built.rooms.keys()].filter((k) => k.startsWith('edificio-')).length).toBe(10);
  });
});

describe('Contenido propio del colegio (fase 3)', () => {
  const load = (f) => { const b = readFileSync(new URL(`../src/assets/${f}`, import.meta.url)); return parseCharacters(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
  const inPlay = () => {
    const { waves: W, zombies: Z, missions } = S.SCENARIO_DATA;
    const ids = new Set([...W.night.types.map((t) => t.type), W.day.type, W.boss.type, ...Object.values(W.boss.byNight).map((b) => b.type), missions.missions.antidisturbios.type]);
    for (const id of [...ids]) for (const t of Z[id].cast?.types ?? []) ids.add(t);
    return [...ids];
  };

  it('todo zombi que sale tiene modelo, voz, sonido y frases', () => {
    const { zombies: Z, audio, humor } = S.SCENARIO_DATA, own = load('chars-colegio.bin'), common = load('chars.bin');
    for (const id of inPlay()) {
      for (const m of Z[id].models) expect(own.has(m) || common.has(m), `${id}: ${m}`).toBe(true);
      expect(audio.zombieVoices[id], id).toBeTruthy();
      expect(humor.quips[id]?.length, id).toBeGreaterThan(0);
      const s = Z[id].cast?.sound;
      if (s) expect(RECIPES[s] && audio.sounds[s], s).toBeTruthy();
    }
    for (const m of own.keys()) expect(inPlay().some((id) => Z[id].models.includes(m)), `${m} no se usa`).toBe(true);
  });

  it('los personajes propios se mantienen ligeros para el móvil', () => {
    for (const [id, c] of load('chars-colegio.bin')) {
      expect(c.hi.idx.length / 3, id).toBeLessThan(8000);
      expect(c.lo.idx.length / 3, id).toBeLessThan(3200);
    }
  });

  it('los tipos nuevos heredan las reglas del común y los jefes siguen en las noches 5, 10 y 15', async () => {
    const Z = S.SCENARIO_DATA.zombies, W = S.SCENARIO_DATA.waves;
    expect(Z.cocinera.spit).toEqual(Z.escupidor.spit);
    expect(Z.jefe_estudios.boss && Z.jefe_estudios.shield && Z.directora.boss).toBeTruthy();
    expect(Z.directora.cast.kind).toBe('summon');
    expect([W.boss.every, W.boss.byNight['15'].type]).toEqual([5, 'directora']);
    const waves = (await import('../src/data/waves.json')).default;
    expect(W.night.types.map((t) => t.weight).sort()).toEqual(waves.night.types.map((t) => t.weight).sort());
  });

  it('ningún texto en uso nombra la comisaría ni a su gente', () => {
    const { despacho, shop, familia, interactions, meta, missions, humor, story, textos } = S.SCENARIO_DATA;
    const strip = (v) => (Array.isArray(v) ? v.map(strip) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== '_comment').map(([k, x]) => [k, strip(x)])) : v);
    const { quips, ...rest } = humor;
    const t = JSON.stringify(strip([despacho, shop, familia, interactions, meta, missions, rest, story, textos, inPlay().map((id) => quips[id])]));
    expect(t).not.toMatch(/comisar|mari luz|parking|distrito 13|ferr[aá]ndiz|bermúdez|peláez|bigotes/i);
    expect(S.localize('Esta comisaría no firmó ninguna.')).toBe('Este colegio no firmó ninguna.');
  });

  it('la historia tiene 15 días completos, con voces conocidas y líneas que caben en el móvil', () => {
    const { story, waves } = S.SCENARIO_DATA;
    expect(story.days.map((d) => d.day)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    for (const d of story.days) {
      expect(d.lines.length, `día ${d.day}`).toBeGreaterThanOrEqual(5);
      if (d.day % waves.boss.every === 0) expect(d.bossNick && d.boss.length, `día ${d.day}`).toBeTruthy();
    }
    for (const [who, text] of [...story.days.flatMap((d) => [...d.lines, ...(d.night ?? []), ...(d.boss ?? [])]), ...story.infinite.bulletins]) {
      expect(story.speakers[who], who).toBeTruthy();
      expect(text.length, text).toBeLessThanOrEqual(160);
    }
    for (const l of [...S.SCENARIO_DATA.humor.radio.night, ...S.SCENARIO_DATA.humor.radio.day]) expect(story.ambientSpeakers[/^📻 ([^:]+):/.exec(l)[1]], l).toBe('central');
    expect(story.ending.bonusText).toContain('{bonus}');
  });

  it('las misiones conservan tiempos y premios, y sus textos no dejan huecos', async () => {
    const base = (await import('../src/data/missions.json')).default.missions;
    for (const [id, m] of Object.entries(S.SCENARIO_DATA.missions.missions)) {
      expect([m.params, m.reward, m.fromNight], id).toEqual([base[id].params, base[id].reward, base[id].fromNight]);
      for (const n of [1, 8, 30]) expect(fillText(m.text, resolveParams(m.params, n)), id).not.toMatch(/\{\w+\}/);
      expect(m.name.length, id).toBeLessThanOrEqual(34);
    }
  });
});

describe('Dificultad y rendimiento del colegio (fase 4)', () => {
  it('los que atacan de lejos no se paran en las puertas; en la comisaría no cambia nada', () => {
    const lejos = (z) => Object.entries(z).filter(([k, v]) => k[0] !== '_' && (v?.spit || v?.cast?.keepRange));
    const enUso = new Set(S.SCENARIO_DATA.waves.night.types.map((t) => t.type));
    const propios = lejos(S.SCENARIO_DATA.zombies).filter(([k]) => enUso.has(k));
    expect(propios.length).toBeGreaterThanOrEqual(3);
    for (const [k, v] of propios) expect(v.standClear, k).toEqual({ side: expect.any(Number), ahead: expect.any(Number) });
    for (const [k, v] of lejos(SCENARIO_DATA.zombies)) expect(v.standClear, k).toBeUndefined();
  });
  it('trocear una malla por parcelas conserva todos los triángulos y sus atributos', async () => {
    const { splitGeometry, CHUNK } = await import('../src/render/gfx/Chunks.js');
    const b = new Builder.PropBuilder({ bevel: true });
    for (const x of [-40, 10, 40]) { b.root(x, 0, 5, 0); b.box(0, 0, 0, 1, 2, 1, 0x336699); }
    const sum = (g, name) => g.getAttribute(name).array.reduce((t, v) => t + v, 0);
    const count = (g) => g.index?.count ?? g.attributes.position.count;
    const geo = b.toGeometry('solid'), n = count(geo), names = Object.keys(geo.attributes);
    const flat = geo.index ? geo.toNonIndexed() : geo.clone();
    const parts = splitGeometry(geo);
    expect(parts.length).toBe(3);
    expect(parts.reduce((t, g) => t + count(g), 0)).toBe(n);
    for (const name of names) expect(parts.reduce((t, g) => t + sum(g, name), 0), name).toBeCloseTo(sum(flat, name), 1);
    for (const g of parts) expect(g.boundingSphere.radius).toBeLessThan(CHUNK);
  });
});
