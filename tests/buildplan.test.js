import { describe, it, expect, beforeEach } from 'vitest';
import tiles from '../src/data/tiles.json';
import map from '../src/data/map.json';
import buildData from '../src/data/build.json';
import { NavGrid } from '../src/systems/NavGrid.js';
import { BuildSystem } from '../src/systems/BuildSystem.js';
import { SITE } from '../src/systems/BuildPlan.js';
import { InteractionSystem } from '../src/systems/InteractionSystem.js';
import { EventBus } from '../src/core/EventBus.js';
import { PHASE } from '../src/systems/DayNight.js';
import { cellLine } from '../src/ui/PlanView.js';

const noop = () => {};
function makeGame() {
  const game = {
    grid: new NavGrid(map.rows, tiles, 1), bus: new EventBus(), time: 0,
    run: { points: 5000 }, power: { generator: true, lightsOn: true },
    dayNight: { phase: PHASE.DAY, night: 1 },
    player: { position: { x: 0, z: 0 }, radius: 0.35, alive: true },
    zombies: { active: [], flowDirty: false, damage: noop },
    effects: { burst: noop, shake: noop, muzzleFlash: noop },
    hud: { toast: noop }, floating: { spawn: noop }, props: null,
  };
  game.interactions = new InteractionSystem(game);
  game.build = new BuildSystem(game);
  return game;
}

describe('Plano de obra', () => {
  let game, build, plan, free, far;
  const P = buildData.pieces;
  const stroke = (fn) => { plan.begin(); fn(); return plan.end(); };

  beforeEach(() => {
    game = makeGame();
    ({ build } = game);
    ({ plan } = build);
    build.setActive(true);
    const mask = plan.siteMask('barricada');
    free = [];
    mask.forEach((m, k) => { if (m === SITE.FREE && !build.canPlace('barricada', k)) free.push(k); });
    const d = (k) => Math.hypot(game.grid.centerX(k % game.grid.w), game.grid.centerZ((k / game.grid.w) | 0));
    far = free.find((k) => d(k) > buildData.buildRange * 2);
  });

  it('de día se abre el plano; de noche, no', () => {
    expect(build.planning).toBe(true);
    build.setActive(false);
    game.dayNight.phase = PHASE.NIGHT;
    build.setActive(true);
    expect(build.active).toBe(true);
    expect(build.planning).toBe(false);
  });

  it('en el plano no hace falta estar cerca; de noche, sí', () => {
    expect(far).toBeDefined();
    expect(build.canPlace('barricada', far)).toBeNull();
    build.setActive(false);
    game.dayNight.phase = PHASE.NIGHT;
    build.setActive(true);
    expect(build.canPlace('barricada', far)).not.toBeNull();
  });

  it('lo que el plano enseña bloqueado no se puede construir, y ningún objeto queda sin marcar', () => {
    const mask = plan.siteMask('barricada');
    let objects = 0;
    for (let k = 0; k < mask.length; k++) {
      if (mask[k] !== SITE.FREE) expect(build.canPlace('barricada', k)).not.toBeNull();
      const i = k % game.grid.w, j = (k / game.grid.w) | 0;
      if (!game.grid.isStaticWalkable(i, j)) expect(mask[k]).not.toBe(SITE.FREE);
      if (mask[k] === SITE.OBJECT) objects++;
    }
    expect(objects).toBeGreaterThan(50);
  });

  it('la puerta reforzada solo encaja en los huecos de puerta', () => {
    const mask = plan.siteMask('puerta');
    for (let k = 0; k < mask.length; k++) if (mask[k] === SITE.FREE) expect(game.grid.chars[k]).toBe('D');
  });

  it('un toque en una puerta cierra el hueco entero y se deshace de una vez', () => {
    const door = free.find((k) => game.grid.chars[k] === 'D' && build.doorGroup(k).length > 1);
    const size = build.doorGroup(door).length;
    stroke(() => expect(plan.putTap('barricada', door)).toBe(size));
    expect(build.all.size).toBe(size);
    expect(plan.undo()).toBe(true);
    expect(build.all.size).toBe(0);
    expect(game.run.points).toBe(5000);
    expect(plan.undo()).toBe(false);
  });

  it('deshacer una mejora, una reparación y un «quitar» deja todo como estaba', () => {
    stroke(() => plan.put('barricada', far));
    const s = build.structures.get(far), pts = game.run.points;
    stroke(() => expect(plan.improve(s)).toBe('upgrade'));
    expect(s.level).toBe(1);
    plan.undo();
    expect([s.level, s.hp, s.maxHp, game.run.points]).toEqual([0, P.barricada.levels[0].hp, P.barricada.levels[0].hp, pts]);
    s.hp = 10;
    stroke(() => expect(plan.improve(s)).toBe('repair'));
    expect(s.hp).toBe(s.maxHp);
    plan.undo();
    expect([s.hp, game.run.points]).toEqual([10, pts]);
    stroke(() => expect(plan.take(s)).toBe(true));
    expect(build.structures.has(far)).toBe(false);
    plan.undo();
    expect(build.structures.get(far)).toBe(s);
    expect(game.run.points).toBe(pts);
  });

  it('una torreta quitada y recuperada conserva su recarga; las interacciones no se duplican', () => {
    const items = () => game.interactions.items.filter((it) => it.type === 'recargar_torreta').length;
    stroke(() => plan.put('torreta', far));
    const s = build.structures.get(far);
    s.ammo = 3;
    stroke(() => plan.take(s));
    expect(items()).toBe(0);
    plan.undo();
    expect(items()).toBe(1);
    expect(s.ammo).toBe(3);
    expect(build.turrets.filter((t) => t === s).length).toBe(1);
  });

  it('lo del día se devuelve entero; al amanecer siguiente, la mitad', () => {
    const cost = P.barricada.levels[0].cost;
    build.place('barricada', far);
    const s = build.structures.get(far);
    expect(build.sellValue(s)).toBe(cost);
    game.dayNight.phase = PHASE.DUSK;
    expect(build.sellValue(s)).toBe(cost);
    for (const phase of [PHASE.NIGHT, PHASE.DAWN]) {
      game.dayNight.phase = phase;
      expect(build.sellValue(s)).toBe(Math.floor(cost * buildData.sellRefund));
    }
  });

  it('las barricadas gratis vuelven al deshacer', () => {
    build.freeBarricades = 2;
    stroke(() => { for (const k of free.slice(0, 3)) plan.put('barricada', k); });
    expect(build.freeBarricades).toBe(0);
    expect(game.run.points).toBe(5000 - P.barricada.levels[0].cost);
    plan.undo();
    expect(build.freeBarricades).toBe(2);
    expect(game.run.points).toBe(5000);
  });

  it('sin puntos, el trazo se corta y dice por qué', () => {
    game.run.points = P.barricada.levels[0].cost * 2;
    expect(stroke(() => { for (const k of free.slice(0, 5)) plan.put('barricada', k); })).toBe(2);
    expect(plan.reason).toMatch(/Necesitas/);
    expect(game.run.points).toBe(0);
  });

  it('un gesto de dos dedos anula lo que se acababa de dibujar', () => {
    plan.begin();
    plan.put('barricada', far);
    plan.cancel();
    expect(build.all.size).toBe(0);
    expect(game.run.points).toBe(5000);
    expect(plan.log.length).toBe(0);
  });

  it('«Reponer» levanta lo destruido donde estaba, con su nivel, y se puede deshacer', () => {
    build.place('barricada', far);
    build.upgrade(build.structures.get(far));
    build.damageCell(far, 1e6);
    expect(build.structures.has(far)).toBe(false);
    expect(build.lost).toHaveLength(1);
    const cost = P.barricada.levels[0].cost + P.barricada.levels[1].cost;
    expect(plan.restoreCost()).toEqual({ cost, n: 1 });
    const pts = game.run.points;
    stroke(() => expect(plan.restoreAll()).toBe(1));
    expect(build.structures.get(far).level).toBe(1);
    expect(game.run.points).toBe(pts - cost);
    expect(build.lost).toHaveLength(0);
    plan.undo();
    expect(build.lost).toHaveLength(1);
    expect(game.run.points).toBe(pts);
  });

  it('al volver a construir encima, lo roto deja de contar', () => {
    build.place('barricada', far);
    build.damageCell(far, 1e6);
    stroke(() => plan.put('sacos', far));
    expect(plan.restoreCost().n).toBe(0);
  });

  it('al amanecer se cierra la obra nocturna', () => {
    build.setActive(false);
    game.input = { consume: () => false, isHeld: () => false };
    game.dayNight.phase = PHASE.NIGHT;
    build.setActive(true);
    game.dayNight.phase = PHASE.DAWN;
    build.update(1 / 60);
    expect(build.active).toBe(false);
  });

  it('de noche, la mano ofrece reparar la pieza dañada de al lado', () => {
    build.place('barricada', free[0]);
    const s = build.structures.get(free[0]);
    expect(build.nearestDamaged(s.cx, s.cz, 1.7)).toBeNull();
    s.hp = 1;
    expect(build.nearestDamaged(s.cx + 1, s.cz, 1.7)).toBe(s);
    expect(build.nearestDamaged(s.cx + 5, s.cz, 1.7)).toBeNull();
    const it = game.interactions.repairItem;
    it.s = s;
    expect(game.interactions.availability(it).ok).toBe(true);
    game.run.points = 0;
    expect(game.interactions.availability(it).ok).toBe(false);
  });

  it('junto a una torreta llena, la mano repara lo dañado; si le falta munición, la recarga', () => {
    build.place('torreta', free[0]);
    const s = build.structures.get(free[0]);
    game.input = { consume: () => false, isHeld: () => false };
    Object.assign(game.player.position, { x: s.cx, z: s.cz });
    s.hp = 1;
    game.interactions.update(1 / 60);
    expect(game.interactions.current.type).toBe('reparar_pieza');
    s.ammo = 0;
    game.interactions.update(1 / 60);
    expect(game.interactions.current.type).toBe('recargar_torreta');
  });

  it('la línea del dedo no deja huecos en diagonal', () => {
    for (const [a, b] of [[7, 4], [-3, 9], [5, 0], [0, -6], [-4, -4]]) {
      let [i, j] = [0, 0];
      const cells = cellLine(0, 0, a, b);
      for (const [x, y] of cells) { expect(Math.abs(x - i) + Math.abs(y - j)).toBe(1); [i, j] = [x, y]; }
      expect([i, j]).toEqual([a, b]);
    }
    expect(cellLine(2, 2, 2, 2)).toEqual([]);
  });
});
