// Plano de obra (de día, con el reloj parado): construir dibujando sobre el mapa visto desde
// arriba. Aquí va la lógica, sin pantalla ni ratón: qué casillas admiten cada pieza, trazos,
// quitar, reponer lo roto y deshacer. La vista y los gestos están en ui/PlanView.js.

/** Estado de una casilla para la pieza elegida. */
export const SITE = { FREE: 0, WALL: 1, OBJECT: 2, UNFIT: 3 };
const WALL_CHARS = new Set(['#', '=', '|']);

export class BuildPlan {
  /** @param {import('./BuildSystem.js').BuildSystem} build */
  constructor(build) {
    this.build = build;
    this.log = [];      // trazos hechos desde que se abrió el plano (el último, al final)
    this.stroke = null; // trazo en curso
    this.reason = null; // por qué no se ha podido hacer lo último
    this.mask = new Uint8Array(build.game.grid.w * build.game.grid.h);
  }

  /** Al abrir el plano: con el tiempo parado, todo lo que se haga se puede deshacer. */
  open() {
    this.log.length = 0;
    this.stroke = null;
    this.reason = null;
  }

  /** Qué casillas admiten `type` (muros, objetos y sitios reservados, no). Reutiliza la misma lista. */
  siteMask(type) {
    const { build, mask } = this;
    const { grid, interactions } = build.game;
    const only = build.pieces[type]?.onlyOn;
    for (let k = 0; k < mask.length; k++) {
      const c = grid.chars[k];
      if (WALL_CHARS.has(c)) mask[k] = SITE.WALL;
      else if (build.siteReason(k)) mask[k] = SITE.OBJECT;
      else mask[k] = only && c !== only ? SITE.UNFIT : SITE.FREE;
    }
    for (const it of interactions.items) {
      if (it.dynamic) continue;
      const k = grid.walkableCellAt(it.x, it.z);
      if (k >= 0 && mask[k] !== SITE.WALL) mask[k] = SITE.OBJECT;
    }
    return mask;
  }

  /** ¿Se pone arrastrando en fila? Torretas, focos, generadores y puertas van de una en una. */
  isLine(type) {
    return type !== 'puerta' && this.build.pieces[type].kind !== 'utilidad';
  }

  // ------------------------------------------------------------------ trazos
  begin() { this.stroke = []; this.reason = null; }

  /** Cierra el trazo y lo deja listo para deshacer. @returns {number} cuántas cosas se han hecho */
  end() {
    const n = this.stroke?.length ?? 0;
    if (n) this.log.push(this.stroke);
    this.stroke = null;
    return n;
  }

  /** Anula el trazo en curso (p. ej. si era el principio de un gesto con dos dedos). */
  cancel() {
    if (this.stroke) this.revert(this.stroke);
    this.stroke = null;
  }

  put(type, k) {
    const b = this.build;
    if (b.structures.has(k)) return false;
    const free = b.freeBarricades;
    this.reason = b.canPlace(type, k);
    if (this.reason || !b.place(type, k)) return false;
    const s = b.structures.get(k);
    this.stroke.push({ op: 'place', s, cost: s.invested, free: free - b.freeBarricades });
    return true;
  }

  /** Toque suelto: coloca, y si es el hueco de una puerta, lo cierra entero. */
  putTap(type, k) {
    const b = this.build;
    if (!this.put(type, k)) return 0;
    let n = 1;
    if (b.game.grid.chars[k] === 'D' && b.pieces[type].blocks && this.isLine(type)) {
      const why = this.reason;
      for (const c of b.doorGroup(k)) if (this.put(type, c)) n++;
      this.reason = why;
    }
    return n;
  }

  /** Toque sobre una pieza: la repara si está dañada; si no, la mejora. @returns {string|null} */
  improve(s) {
    const b = this.build, pts = b.game.run.points;
    this.reason = null;
    const rc = b.repairCostOf(s);
    if (rc) {
      if (pts < rc) { this.reason = `Repararla cuesta ${rc} puntos`; return null; }
      const hp = s.hp;
      s.repairReady = 0; // el tiempo está parado: no hay espera entre reparaciones
      if (!b.repair(s)) return null;
      this.stroke.push({ op: 'repair', s, hp, cost: rc });
      return 'repair';
    }
    const uc = b.upgradeCost(s);
    if (!uc) { this.reason = s.auto ? 'Es del edificio: no se mejora aquí' : `${s.def.levels[s.level].name}: ya está al máximo`; return null; }
    if (!b.upgradeUnlocked(s)) { this.reason = `🔒 ${s.def.levels[s.level + 1].name}: desbloquéalo en el almacén`; return null; }
    if (pts < uc) { this.reason = `Mejorarla cuesta ${uc} puntos`; return null; }
    const prev = { ammo: s.ammo, freshNight: s.freshNight, freshCost: s.freshCost };
    if (!b.upgrade(s)) return null;
    this.stroke.push({ op: 'upgrade', s, cost: uc, prev });
    return 'upgrade';
  }

  /** Quita una pieza y devuelve sus puntos (todos, si es de hoy). */
  take(s) {
    const b = this.build;
    this.reason = null;
    if (!s || !b.all.has(s)) return false;
    if (s.auto) { this.reason = b.autoReason(s); return false; }
    const back = b.sellValue(s);
    const free = b.isFresh(s) ? s.freeUnits ?? 0 : 0;
    b.game.run.points += back;
    b.freeBarricades += free;
    this.stroke.push({ op: 'take', s, back, free });
    b.remove(s);
    b.game.bus.emit('build:sold', { s, fresh: b.isFresh(s) });
    return true;
  }

  // ------------------------------------------------------------------ reponer lo roto
  /** Coste de reparar lo dañado y volver a levantar lo destruido. @returns {{cost:number, n:number}} */
  restoreCost() {
    const b = this.build;
    let cost = 0, n = 0;
    for (const s of b.all) { const c = b.repairCostOf(s); if (c) { cost += c; n++; } }
    for (const l of b.lost) if (this.canRestore(l)) { cost += b.lostCost(l); n++; }
    return { cost, n };
  }

  canRestore(l) {
    const b = this.build;
    return l.cells.every((c) => !b.structures.has(c) && !b.siteReason(c));
  }

  /** Repone todo lo que den los puntos, en el orden en que se rompió. @returns {number} */
  restoreAll() {
    const b = this.build;
    let n = 0;
    for (const s of [...b.all]) if (s.hp < s.maxHp && b.repairCostOf(s) <= b.game.run.points && this.improve(s)) n++;
    for (const l of [...b.lost]) {
      if (!this.canRestore(l)) continue;
      const cost = b.lostCost(l);
      if (cost > b.game.run.points || b.bodyReason(l.type, l.cells)) continue;
      b.game.run.points -= cost;
      const s = b.createStructure(l.type, l.cells, l.level, cost);
      b.markFresh(s, cost);
      b.lost.splice(b.lost.indexOf(l), 1);
      b.game.bus.emit('build:placed', { type: l.type, k: l.cells[0] });
      b.changed(s.def.blocks);
      this.stroke.push({ op: 'place', s, cost, free: 0, lost: l });
      n++;
    }
    return n;
  }

  // ------------------------------------------------------------------ deshacer
  undo() {
    const last = this.log.pop();
    if (!last) return false;
    this.revert(last);
    return true;
  }

  revert(ops) {
    const b = this.build, { run, bus } = b.game;
    for (let n = ops.length - 1; n >= 0; n--) {
      const o = ops[n], { s } = o;
      if (o.op === 'place') {
        b.remove(s);
        run.points += o.cost;
        b.freeBarricades += o.free;
        if (o.lost) b.lost.push(o.lost);
        bus.emit('build:undone', { s });
      } else if (o.op === 'take') {
        run.points -= o.back;
        b.freeBarricades -= o.free;
        b.register(s);
        b.changed(s.def.blocks);
        bus.emit('build:redone', { s, fresh: b.isFresh(s) });
      } else {
        run.points += o.cost;
        if (o.op === 'upgrade') {
          s.level--;
          s.invested -= o.cost;
          Object.assign(s, o.prev);
          s.maxHp = b.maxHpOf(s);
          s.hp = s.maxHp;
          if (s.type === 'torreta') s.ammoMax = b.levelStat(s.def, s.level, 'ammo');
        } else s.hp = o.hp;
        b.applyGrid(s);
        b.changed(s.def.blocks);
      }
    }
  }
}
