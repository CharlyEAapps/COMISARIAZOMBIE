import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import tiles from '../src/data/tiles.json';
import map from '../src/data/map.json';
import zombies from '../src/data/zombies.json';
import daynight from '../src/data/daynight.json';
import { NavGrid } from '../src/systems/NavGrid.js';
import { LightGrid } from '../src/render/gfx/LightGrid.js';
import { surfaceLookup } from '../src/render/gfx/Ground.js';
import { SURFACE_INDEX, SURFACES } from '../src/render/gfx/Surfaces.js';
import { ROOMS_LIST, STATION } from '../src/systems/Station.js';
import { JOINTS, BONE as B } from '../src/render/gfx/RigData.js';
import { makeRig, Pose, frames, solve, ikArm, gait } from '../src/render/gfx/Rig.js';
import { zombiePose, limp } from '../src/render/gfx/ZombieAnim.js';
import { ZombieSystem, Z_STATE } from '../src/systems/ZombieSystem.js';
import { EventBus } from '../src/core/EventBus.js';
import { PropBuilder } from '../src/render/props/Builder.js';

const grid = new NavGrid(map.rows, tiles, 1);

describe('Rejilla de luz', () => {
  const lg = new LightGrid(grid);
  const room = ROOMS_LIST.find((r) => r.id === 'recepcion').rect;
  const at = (i, j) => (Math.floor(j * 4)) * lg.w + Math.floor(i * 4);

  it('ilumina la sala, no atraviesa muros y pierde fuerza con la distancia', () => {
    const cx = (room[0] + room[2] + 1) / 2, cz = (room[1] + room[3] + 1) / 2;
    lg.bakeStatic([{ x: grid.originX + cx, z: grid.originZ + cz, r: 9, y: 2.4, e: 1, color: [1, 0.8, 0.6] }], [], daynight.lights.grid);
    const near = lg.inR[at(cx, cz)], far = lg.inR[at(cx + 4, cz)];
    expect(near).toBeGreaterThan(0.5);
    expect(far).toBeLessThan(near);
    expect(far).toBeGreaterThan(0);
    // Al otro lado del muro oeste de la sala (enfermería) no llega nada.
    expect(lg.inR[at(room[0] - 2.5, cz)]).toBe(0);
    expect(lg.inG[at(cx, cz)]).toBeCloseTo(near * 0.8, 3);
  });

  it('los focos construidos van en su propio canal', () => {
    lg.bakeFocos([{ cx: 0, cz: 20 }], daynight.lights.grid);
    expect(Math.max(...lg.foco)).toBeGreaterThan(0.5);
    lg.bakeFocos([], daynight.lights.grid);
    expect(Math.max(...lg.foco)).toBe(0);
  });

  it('todas las salas tienen su color de luz', () => {
    for (const r of ROOMS_LIST) if (r.rect) expect(daynight.lights.grid.rooms[r.id], r.id).toBeTruthy();
  });
});

describe('Suelo', () => {
  const at = surfaceLookup(grid);
  it('cada sala lleva su material y alrededor del edificio hay acera', () => {
    for (const r of ROOMS_LIST) if (r.rect) expect(SURFACES[at(r.rect[0] * 8 + 20, r.rect[1] * 8 + 20)].id).toBe(r.floor);
    expect(at(30 * 8, (STATION.building[3] + 1) * 8 + 6)).toBe(SURFACE_INDEX.acera);
    expect(at(30 * 8, 50 * 8)).toBe(SURFACE_INDEX.asfalto);
  });
});

describe('Esqueleto', () => {
  const rig = makeRig(JOINTS), P = new Pose(), out = new Float32Array(18 * 12);
  const apply = (b, p) => [0, 1, 2].map((i) => out[b * 12 + i * 4] * p[0] + out[b * 12 + i * 4 + 1] * p[1] + out[b * 12 + i * 4 + 2] * p[2] + out[b * 12 + i * 4 + 3]);

  it('en reposo, la cadera no se mueve y los brazos cuelgan', () => {
    P.clear(); frames(rig, P); solve(rig, P, out, 0);
    const h = apply(B.hips, [0, 1, 0]);
    expect(h[1]).toBeCloseTo(1, 3);
    const hand = apply(B.haL, JOINTS[B.haL]);
    expect(Math.abs(hand[0] - JOINTS[B.uaL][0])).toBeLessThan(0.03); // vertical bajo el hombro
    expect(hand[1]).toBeLessThan(0.95);
  });

  it('andando, siempre hay un pie en el suelo', () => {
    for (let ph = 0; ph < 7; ph += 0.3) {
      P.clear(); gait(P, ph, 1, 0.5); frames(rig, P); solve(rig, P, out, 0);
      const l = apply(B.ftL, JOINTS[B.ftL])[1], r = apply(B.ftR, JOINTS[B.ftR])[1];
      expect(Math.min(l, r)).toBeCloseTo(rig.footY, 4);
    }
  });

  it('la IK lleva la muñeca al objetivo si está al alcance', () => {
    P.clear(); frames(rig, P);
    ikArm(rig, P, true, 0.1, 1.25, 0.35, 0.6, -1, 0);
    const o = B.haL * 12 + 9;
    expect(P.F[o]).toBeCloseTo(0.1, 4); expect(P.F[o + 1]).toBeCloseTo(1.25, 4); expect(P.F[o + 2]).toBeCloseTo(0.35, 4);
  });

  it('todas las animaciones dan matrices finitas en cualquier estado', () => {
    for (const [t, d] of Object.entries(zombies)) {
      if (t.startsWith('_')) continue;
      for (const s of [{ atk: 0.7 }, { hit: 0.5 }, { cast: 1 }, { spit: 0.8 }, { stun: 1 }, {}]) {
        zombiePose(P, d.anim, { v: 0.8, ph: 2, atk: 0, hit: 0, seed: 0.3, t: 1, stun: 0, cast: 0, spit: 0, run: 0.5, ...s });
        limp(P, 0.5, 0.3, d.anim); frames(rig, P); solve(rig, P, out, 0);
        for (const v of out) if (!Number.isFinite(v)) throw new Error(`${t}: NaN`);
      }
    }
  });
});

describe('Zombis nuevos', () => {
  const make = () => {
    const game = {
      grid, scene: new THREE.Scene(), bus: new EventBus(), time: 1, dayNight: { night: 5 },
      player: { position: { x: 0, z: 25 }, velocity: { x: 0, z: 0 }, radius: 0.35, alive: true, damage() {}, addBuff(n, v) { this.buff = [n, v]; } },
      effects: { burst() {}, ring() {}, shake() {}, spark() {}, puff() {} }, floating: { spawn() {} }, blasts: { list: [], schedule(...a) { this.list.push(a); } }, waves: { mods: {} },
    };
    game.zombies = new ZombieSystem(game);
    return game;
  };

  it('la vecina enfurece a los de alrededor y la rabia se pasa', () => {
    const g = make(), Z = g.zombies, a = Z.spawn('gritona', 0, 20), b = Z.spawn('caminante', 2, 20), c = Z.spawn('caminante', 25, 20);
    Z.releaseCast(a, zombies.gritona.cast);
    expect(b.rage).toBeGreaterThan(0); expect(c.rage).toBe(0);
    for (let k = 0; k < 60 * 6; k++) Z.update(1 / 60);
    expect(b.rage).toBeLessThanOrEqual(0);
  });

  it('la sanitaria cura a los heridos cercanos sin pasarse del máximo', () => {
    const g = make(), Z = g.zombies, a = Z.spawn('sanitaria', 0, 20), b = Z.spawn('tanque', 2, 20), c = Z.spawn('caminante', 1, 21);
    b.hp -= 200; c.hp -= 5;
    expect(Z.canCast(a, zombies.sanitaria.cast)).toBe(true);
    const before = b.hp; Z.releaseCast(a, zombies.sanitaria.cast);
    expect(b.hp).toBe(before + zombies.sanitaria.cast.heal); expect(c.hp).toBe(c.maxHp);
  });

  it('el comisario llama a la guardia', () => {
    const g = make(), Z = g.zombies, a = Z.spawn('comisario', 0, 22);
    expect(Z.boss).toBe(a);
    Z.releaseCast(a, zombies.comisario.cast);
    expect(Z.aliveCount).toBeGreaterThan(1);
  });

  it('el bombero revienta al caer, pero ataca como los demás', () => {
    const g = make(), Z = g.zombies, z = Z.spawn('bombero', 0, 20);
    expect(zombies.bombero.explosion.onDeathOnly).toBe(true);
    Z.damage(z, 1e6);
    expect(z.state).toBe(Z_STATE.DYING); expect(g.blasts.list.length).toBe(1); expect(z.selfDestruct).toBe(false);
  });
});

describe('Biseles y materiales de los props', () => {
  it('una caja biselada son 44 triángulos con las normales hacia fuera', () => {
    const b = new PropBuilder({ bevel: true }); b.root(0, 0, 0); b.box(0, -0.5, 0, 1, 1, 1, 0xb4bcc6);
    const g = b.toGeometry('solid'), i = g.index.array, p = g.attributes.position.array;
    expect(i.length / 3).toBe(44);
    const v = (k) => new THREE.Vector3(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
    for (let t = 0; t < i.length; t += 3) { const [A, C, D] = [v(i[t]), v(i[t + 1]), v(i[t + 2])], n = C.clone().sub(A).cross(D.clone().sub(A)); expect(n.dot(A.add(C).add(D))).toBeGreaterThan(0); }
    expect(g.attributes.aPbr.array[0]).toBeGreaterThan(0.5); // el acero es metal
  });
});
