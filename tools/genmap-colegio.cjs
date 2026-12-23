// Generador del mapa del colegio: node tools/genmap-colegio.cjs → src/data/colegio/map.json
// Las salas con rectángulo (muros, puertas, muebles y baldosas) salen de src/data/colegio/station.json,
// como en la comisaría; aquí se dibuja lo demás: calles, vallas, pistas, piscina, árboles y coches.
// Boceto de partida y nombres de cada edificio: docs/colegio/. 1 celda = 1 m; el norte es la fila 0.
const fs = require('fs');
const path = require('path');
const station = require('../src/data/colegio/station.json');

const W = 96, H = 104;
const g = Array.from({ length: H }, () => Array(W).fill('_'));
const rect = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = c; };
const box = (x0, y0, x1, y1, c) => { rect(x0, y0, x1, y0, c); rect(x0, y1, x1, y1, c); rect(x0, y0, x0, y1, c); rect(x1, y0, x1, y1, c); };
/** Mobiliario suelto: solo sobre suelo libre, para no tapar nada por descuido. */
const put = (x0, y0, x1, y1, c) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!' _12345678'.includes(g[y][x])) throw new Error(`'${c}' en (${x},${y}) cae sobre '${g[y][x]}'`);
  rect(x0, y0, x1, y1, c);
};

// ---------------------------------------------------------------- calles y parcelas
rect(6, 6, 89, 97, ' ');
rect(0, 45, 95, 50, '_');                 // calle entre las dos parcelas
// Parcela norte: deporte, piscina y residencias
rect(9, 9, 36, 24, '1');                  // campo de fútbol
rect(38, 9, 45, 24, '2');                 // pista de tierra
rect(47, 9, 64, 24, '3');                 // tenis
rect(66, 9, 73, 24, '4');                 // pádel
rect(10, 26, 25, 33, '5');                // fútbol sala y baloncesto
rect(43, 26, 50, 31, '1');                // minipista
rect(43, 32, 50, 34, '7');                // terraza de la cafetería
rect(52, 26, 61, 39, '7'); rect(54, 28, 59, 37, '~'); // piscina
rect(51, 40, 58, 43, '_'); rect(26, 34, 27, 43, '_');
// Parcela sur: aulas, primaria, guardería e infantil
rect(9, 52, 86, 56, '_');                 // patio delantero
rect(9, 74, 10, 77, '_');                 // acceso de servicio
rect(11, 72, 23, 82, '1');                // césped
rect(55, 72, 67, 82, '6');                // pista lila
rect(51, 70, 54, 81, '7');                // porche blanco
rect(27, 84, 68, 86, '5'); rect(48, 84, 53, 97, '5'); // caminos rojos
rect(43, 88, 45, 93, '8'); rect(55, 88, 62, 93, '8'); // juegos
// Vallas y accesos
box(8, 8, 87, 44, '='); box(8, 51, 87, 95, '=');
rect(53, 44, 56, 44, '_');                // verja de la calle, lado deportivo
rect(87, 33, 87, 36, '_');                // portón de las residencias
rect(8, 27, 8, 30, ' ');                  // agujero de la valla
rect(72, 51, 75, 51, '_');                // verja de la calle, lado aulas
rect(49, 95, 52, 95, '5');                // entrada principal
rect(8, 74, 8, 77, '_');                  // puerta de servicio (oeste)

// ---------------------------------------------------------------- edificios
/** Residencias: rectángulo con las esquinas en bisel (planta casi redonda). */
function rounded([x0, y0, x1, y1], cut, doors) {
  const inside = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1
    && Math.min(x - x0, x1 - x) + Math.min(y - y0, y1 - y) >= cut;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!inside(x, y)) continue;
    let edge = false;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (!inside(x + a, y + b)) edge = true;
    g[y][x] = edge ? '#' : '.';
  }
  for (const [a, b, c, d] of doors) rect(a, b, c, d, 'D');
}
for (const b of station.buildings) rect(...b, '#');
const rooms = station.rooms.filter((r) => r.rect && !r.shape);
for (const r of rooms) rect(...r.rect, '.');
for (const r of rooms) {
  const [x0, y0, x1, y1] = r.rect;
  for (const d of r.doors ?? []) {
    const w = d.w ?? 2;
    if (d.wall === 'N' || d.wall === 'S') { const y = d.wall === 'N' ? y0 - 1 : y1 + 1; rect(x0 + d.at, y, x0 + d.at + w - 1, y, 'D'); } else { const x = d.wall === 'W' ? x0 - 1 : x1 + 1; rect(x, y0 + d.at, x, y0 + d.at + w - 1, 'D'); }
  }
}
for (const r of station.rooms.filter((q) => q.shape)) rounded(r.shape.outer, r.shape.cut, r.shape.doors);
for (const r of station.rooms.filter((q) => q.rect)) {
  const [x0, y0] = r.rect;
  for (const f of r.furniture ?? []) rect(x0 + f.x, y0 + f.y, x0 + f.x + (f.w ?? 1) - 1, y0 + f.y + (f.h ?? 1) - 1, 'o');
  for (const t of r.tiles ?? []) rect(x0 + t.x, y0 + t.y, x0 + t.x + (t.w ?? 1) - 1, y0 + t.y + (t.h ?? 1) - 1, t.ch);
}

// ---------------------------------------------------------------- mobiliario exterior
put(60, 53, 61, 53, 'o');                 // transformador
put(53, 82, 54, 83, 'o');                 // torre de vigilancia
put(46, 93, 47, 94, 'o');                 // caseta de la entrada principal
for (const [x, y] of [[57, 71], [64, 71], [12, 84], [76, 66], [76, 80], [28, 25], [44, 33]]) put(x, y, x + 2, y, 'o'); // bancos
// Pistas ('n' = estorba el paso pero no las balas): porterías, redes y fondos de pádel; canastas.
for (const q of [[9, 15, 9, 18], [36, 15, 36, 18], [10, 29, 10, 30], [25, 29, 25, 30], [43, 28, 43, 29], [50, 28, 50, 29], // porterías
  [48, 17, 54, 17], [57, 17, 63, 17], [39, 17, 44, 17], [67, 17, 72, 17], [66, 9, 73, 9], [66, 25, 73, 25], // redes y cristales
  [17, 25, 17, 25], [17, 34, 17, 34], [61, 71, 61, 71], [61, 83, 61, 83]]) put(...q, 'n'); // canastas
// Piscina, juegos, porche y patio.
for (const q of [[52, 29, 52, 30], [52, 33, 52, 34], [61, 35, 61, 36], [52, 32, 52, 32], [57, 26, 57, 26], [48, 33, 48, 33],
  [57, 88, 57, 90], [59, 92, 61, 92], [60, 89, 60, 89], [44, 88, 44, 88], [44, 93, 44, 93], [54, 71, 54, 71], [54, 75, 54, 75], [54, 79, 54, 79],
  [83, 54, 85, 54], [30, 56, 33, 56], [45, 56, 48, 56]]) put(...q, 'o');
const trees = [[76, 11], [80, 13], [84, 10], [78, 18], [83, 20], [75, 22], [85, 25], [12, 35], [51, 25], [60, 41], [62, 42], [66, 43], [71, 42], [78, 41], [83, 41],
  [73, 58], [79, 60], [83, 58], [85, 65], [80, 69], [72, 72], [77, 74], [84, 73], [80, 78], [73, 80], [84, 83], [81, 88], [84, 92], [12, 59], [10, 65], [13, 69], [12, 87], [16, 90], [11, 93], [17, 85], [37, 72], [38, 78], [37, 82], [24, 71], [69, 78], [69, 84]];
for (const [x, y] of trees) put(x, y, x, y, 'o');
for (const [x, y] of [[20, 34], [10, 70]]) put(x, y, x + 2, y + 1, 'k'); // contenedores
for (const [x, y] of [[18, 53], [25, 53], [47, 53], [64, 54], [14, 47], [62, 46], [80, 48]]) put(x, y, x + 3, y + 1, 'c');
put(31, 47, 38, 48, 'c');                  // autobús escolar
for (const [x, y] of [[32, 55], [55, 55], [70, 55], [13, 63], [72, 63], [24, 79], [38, 75], [55, 70], [68, 72], [24, 84], [44, 86], [56, 87], [73, 84], [82, 80], [14, 82],
  [4, 47], [30, 46], [58, 49], [90, 47], [3, 62], [3, 88], [92, 62], [92, 88], [30, 99], [62, 99], [3, 20], [92, 20], [30, 3], [62, 3],
  [37, 9], [37, 24], [46, 9], [46, 24], [65, 24], [27, 29], [42, 28], [51, 33], [62, 33], [62, 26], [72, 41], [9, 25]]) put(x, y, x, y, 'L');
// Apariciones a 50-75 m andando del inicio, como en la comisaría: más lejos, la primera noche se hace larga.
for (const [x, y] of [[13, 50], [93, 48], [12, 101], [48, 101], [72, 101], [2, 75], [93, 58], [93, 40], [2, 58]]) put(x, y, x, y, 'S');

const rows = g.map((r) => r.join(''));
fs.writeFileSync(path.join(__dirname, '..', 'src', 'data', 'colegio', 'map.json'), JSON.stringify({ name: 'Colegio El Último Recreo', rows }, null, 2) + '\n');
if (process.argv.includes('-v')) console.log(rows.join('\n'));
