// Hornea todos los personajes: node tools/characters/bake.mjs [id…]  → src/assets/chars.bin y chars-colegio.bin
// (los que no se nombran se conservan de la última vez en .cache). Usa varios procesos.
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { cpus } from 'node:os';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { compile, surfaceNets, project, decimate, ambient, bounds, grad, clamp } from './sdf.mjs';
import { BONE, BONES, JOINTS, JOINTS_DOG } from '../../src/render/gfx/RigData.js';

// El juego importa JSON al estilo de Vite; en node se sirve como módulo.
registerHooks({ load(url, ctx, next) { return url.endsWith('.json') ? { format: 'module', shortCircuit: true, source: `export default ${readFileSync(fileURLToPath(url), 'utf8')}` } : next(url, ctx); } });

const here = path.dirname(fileURLToPath(import.meta.url)), CACHE = path.join(here, '.cache');
const MASK = { fixed: 0, skin: 1, shirt: 2, pants: 3, eye: 4, hair: 5 };
const s2l = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), l2s = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Hueso de cada primitiva → pesos por cercanía (hasta 4). */
function weightsAt(fs, p, soft) {
  const d = new Map();
  for (const s of fs) { if (s.sub) continue; const v = s.f(p[0], p[1], p[2]), b = s.p.bone; if (!d.has(b) || v < d.get(b)) d.set(b, v); }
  let m = 9; for (const v of d.values()) m = Math.min(m, v);
  let l = [...d].map(([b, v]) => [b, Math.exp(-(v - m) / soft)]).sort((a, b) => b[1] - a[1]).slice(0, 4).filter((e) => e[1] > 0.03);
  const s = l.reduce((a, e) => a + e[1], 0);
  return l.map(([b, w]) => [b, w / s]);
}

export async function bakeOne(model, PropBuilder) {
  const all = compile(model.layers), out = { hi: null, lo: null };
  // Las capas `ghost` (el arma que empuña una mano) solo tapan y dan sombra: no se dibujan.
  const built = model.layers.map((layer, li) => {
    if (layer.ghost) return { layer, T: [] };
    const one = all.L[li], f = (x, y, z) => all.evalLayer(one, x, y, z), vox = layer.voxel ?? 0.013;
    const [lo, hi] = bounds([layer], 0.03 + vox * 2);
    let { V, T } = surfaceNets(f, lo, hi, vox);
    project(V, f, 4);
    // Fuera lo que queda tapado por otras capas.
    const others = all.L.filter((_, k) => k !== li), hid = V.map((v) => others.some((o) => all.evalLayer(o, v[0], v[1], v[2]) < -(layer.hide ?? 0.0095)));
    T = T.filter((t) => !(hid[t[0]] && hid[t[1]] && hid[t[2]]));
    let area = 0;
    for (const [a, b, c] of T) { const A = V[a], B = V[b], C = V[c], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; }
    return { layer, one, f, V, T, area };
  });
  for (const lod of ['hi', 'lo']) {
    const P = [], N = [], C = [], M = [], R = [], W = [], I = [];
    for (const { layer, one, f, V, T, area } of built) {
      if (!T.length) continue;
      const dens = (lod === 'hi' ? (layer.density ?? 1) * (model.density ?? 1100) : 300 * (layer.lo ?? 1));
      const target = Math.max(8, Math.round(area * dens));
      const d = T.length > target ? decimate(V.map((v) => v.slice()), T, target, layer.importance ?? null) : { V, T };
      project(d.V, f, 3);
      if (process.env.CAPAS && lod === 'hi') console.log(`  ${layer.name}: ${d.T.length}`);
      const base = P.length / 3;
      for (const v of d.V) {
        const n = grad(f, v[0], v[1], v[2], layer.voxel && layer.voxel < 0.01 ? 0.0016 : 0.003), ao = ambient(all.dist, v, n);
        let c = layer.color ?? [1, 1, 1];
        const pr = all.prim(one, v[0], v[1], v[2]);
        if (pr?.color) c = pr.color;
        if (layer.paint) c = layer.paint(v, c, n, pr);
        const mask = MASK[pr?.mask ?? layer.mask ?? 'fixed'];
        P.push(...v); N.push(...n); C.push(...c); M.push([mask, ao]);
        const [me, ro] = pr?.pbr ?? layer.pbr ?? [0, 0.85]; R.push([me, ro]);
        W.push(weightsAt(one.fs, v, layer.soft ?? 0.022));
      }
      for (const t of d.T) I.push(t[0] + base, t[1] + base, t[2] + base);
    }
    // Equipo de superficie dura (cajas biseladas, cilindros…) pegado a un hueso.
    if (model.hard && (lod === 'hi' || model.hardLo !== false)) {
      const b = new PropBuilder({ bevel: lod === 'hi', round: false }); b.root(0, 0, 0);
      const spans = []; let bone = 0;
      const mark = () => { const n = b.layers.solid.pos.length / 3; if (spans.length) spans[spans.length - 1][2] = n; spans.push([bone, n, n]); };
      const api = { b, on(name) { bone = BONE[name]; mark(); return api; }, hi: lod === 'hi' };
      model.hard(api); mark();
      const L = b.layers.solid, G = b.layers.glow, base = P.length / 3, n = L.pos.length / 3;
      const push = (S, from, to, eye, bo) => {
        for (let k = from; k < to; k++) {
          const v = [S.pos[k * 3], S.pos[k * 3 + 1], S.pos[k * 3 + 2]], no = [S.nor[k * 3], S.nor[k * 3 + 1], S.nor[k * 3 + 2]];
          P.push(...v); N.push(...no); C.push(l2s(S.col[k * 3]), l2s(S.col[k * 3 + 1]), l2s(S.col[k * 3 + 2]));
          M.push([eye ? MASK.eye : 0, eye ? 1 : ambient(all.dist, [v[0] + no[0] * 0.004, v[1] + no[1] * 0.004, v[2] + no[2] * 0.004], no)]);
          R.push([S.pbr[k * 2] ?? 0, S.pbr[k * 2 + 1] || 0.5]); W.push([[bo, 1]]);
        }
      };
      for (const [bo, a, z] of spans) push(L, a, z, false, bo);
      if (L.idx) for (const i of L.idx) I.push(i + base); else for (let k = 0; k < n; k++) I.push(k + base);
      if (G.pos.length) { const g0 = P.length / 3, gn = G.pos.length / 3; push(G, 0, gn, true, BONE[model.glowBone ?? 'head']); if (G.idx) for (const i of G.idx) I.push(i + g0); else for (let k = 0; k < gn; k++) I.push(k + g0); }
    }
    // Funde vértices idénticos (el equipo llega sin indexar).
    {
      const key = new Map(), map = new Int32Array(P.length / 3), keep = [];
      for (let k = 0; k < map.length; k++) {
        const id = [P[k * 3], P[k * 3 + 1], P[k * 3 + 2], N[k * 3], N[k * 3 + 1], N[k * 3 + 2]].map((v) => Math.round(v * 4000)).join() + C.slice(k * 3, k * 3 + 3).map((v) => Math.round(v * 40)).join() + M[k][0];
        if (!key.has(id)) { key.set(id, keep.length); keep.push(k); }
        map[k] = key.get(id);
      }
      const g3 = (A) => keep.flatMap((k) => [A[k * 3], A[k * 3 + 1], A[k * 3 + 2]]);
      const p2 = g3(P), n2 = g3(N), c2 = g3(C), m2 = keep.map((k) => M[k]), r2 = keep.map((k) => R[k]), w2 = keep.map((k) => W[k]), i2 = I.map((i) => map[i]);
      for (const [A, B] of [[P, p2], [N, n2], [C, c2], [M, m2], [R, r2], [W, w2], [I, i2]]) { A.length = 0; for (const v of B) A.push(v); }
    }
    const n = P.length / 3, buf = new ArrayBuffer(n * 24), dv = new DataView(buf);
    for (let k = 0; k < n; k++) {
      const o = k * 24, q = (v) => clamp(Math.round(v / 2.56 * 32767), -32767, 32767);
      dv.setInt16(o, q(P[k * 3]), true); dv.setInt16(o + 2, q(P[k * 3 + 1]), true); dv.setInt16(o + 4, q(P[k * 3 + 2]), true);
      dv.setInt16(o + 6, Math.round(clamp(R[k][1], 0.03, 1) * 32767) * (R[k][0] > 0.4 ? -1 : 1), true);
      for (let a = 0; a < 3; a++) dv.setInt8(o + 8 + a, clamp(Math.round(N[k * 3 + a] * 127), -127, 127));
      dv.setUint8(o + 11, Math.round(M[k][1] * 255));
      for (let a = 0; a < 3; a++) dv.setUint8(o + 12 + a, Math.round(clamp(C[k * 3 + a], 0, 1) * 255));
      dv.setUint8(o + 15, M[k][0]);
      const w = W[k]; let sum = 0;
      for (let a = 0; a < 4; a++) { dv.setUint8(o + 16 + a, w[a]?.[0] ?? 0); const v = a ? Math.round((w[a]?.[1] ?? 0) * 255) : 0; sum += v; if (a) dv.setUint8(o + 20 + a, v); }
      dv.setUint8(o + 20, 255 - sum);
    }
    out[lod] = { verts: n, vbuf: new Uint8Array(buf), idx: new Uint8Array(Uint16Array.from(I).buffer), tris: I.length / 3 };
    if (n > 65535) throw new Error(`${model.id}: demasiados vértices`);
  }
  return out;
}

async function run(id) {
  const { MODELS } = await import('./models.mjs');
  const { PropBuilder } = await import('../../src/render/props/Builder.js');
  const m = MODELS[id](), t = Date.now(), r = await bakeOne(m, PropBuilder);
  mkdirSync(CACHE, { recursive: true });
  const meta = { id, rig: m.rig ?? 'human', joints: m.joints ?? (m.rig === 'dog' ? JOINTS_DOG : JOINTS), hi: { v: r.hi.verts, t: r.hi.tris }, lo: { v: r.lo.verts, t: r.lo.tris }, head: m.head ?? 1.18, hand: m.hand ?? 1.08, foot: m.foot ?? 1.06 };
  writeFileSync(path.join(CACHE, `${id}.json`), JSON.stringify(meta));
  writeFileSync(path.join(CACHE, `${id}.bin`), Buffer.concat([r.hi.vbuf, r.hi.idx, r.lo.vbuf, r.lo.idx].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))));
  return `${id.padEnd(16)} ${r.hi.tris} tri (${r.hi.verts} v) · sombra ${r.lo.tris} tri · ${Date.now() - t} ms`;
}

if (!isMainThread) run(workerData).then((s) => parentPort.postMessage(s), (e) => parentPort.postMessage(`!! ${workerData}: ${e.stack}`));
else {
  const { MODELS, FILES } = await import('./models.mjs');
  const ids = Object.keys(MODELS), want = process.argv.slice(2).length ? process.argv.slice(2) : ids, q = [...want];
  await Promise.all(Array.from({ length: Math.min(q.length, Math.max(2, Math.floor(cpus().length / 2))) }, async () => {
    while (q.length) { const id = q.shift(); console.log(await new Promise((r) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: id }); w.once('message', r); w.once('error', (e) => r(`!! ${id} ${e.stack}`)); })); }
  }));
  for (const [file, group] of Object.entries(FILES)) {
  if (!group.some((id) => want.includes(id))) continue; // sin cambios en este archivo
  const metas = [], bins = [];
  let off = 0;
  for (const id of group) {
    if (!existsSync(path.join(CACHE, `${id}.json`))) throw new Error(`Falta ${id}: hornéalo todo una vez (node tools/characters/bake.mjs)`);
    const m = JSON.parse(readFileSync(path.join(CACHE, `${id}.json`), 'utf8')), b = readFileSync(path.join(CACHE, `${id}.bin`));
    m.off = off; const pad = (4 - (b.length % 4)) % 4;
    bins.push(b, Buffer.alloc(pad)); off += b.length + pad; metas.push(m);
  }
  let head = Buffer.from(JSON.stringify(metas)); head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 32)]);
  const n = Buffer.alloc(4); n.writeUInt32LE(head.length);
  writeFileSync(path.join(here, '../../src/assets', file), Buffer.concat([n, head, ...bins]));
  console.log(`${file}: ${((4 + head.length + off) / 1024).toFixed(0)} kB, ${metas.length} personajes`);
  }
}
void BONES; void s2l;
