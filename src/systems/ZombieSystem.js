import * as THREE from 'three';
import { SCENARIO_DATA } from '../core/Scenario.js';
import { FlowField, WideFlowField } from './FlowField.js';
import { resolveCircleVsGrid, raycastGrid, rayCircle, SpatialHash } from './Physics.js';
import { hitReaction } from '../render/BlockyCharacter.js';
import { Crew, frames } from '../render/gfx/Crew.js';
import { charUniforms } from '../render/gfx/Characters.js';
import { Pose, B } from '../render/gfx/Rig.js';
import { zombiePose, flinch, collapse, strideOf } from '../render/gfx/ZombieAnim.js';
import config from '../data/config.json';

const zombieData = SCENARIO_DATA.zombies;

const FX_HIT = config.fx.zombieHit;
const FX_ANIM = config.fx.zombieAnim;
const FP = config.firstPerson;
const FX_DEATH = config.fx.zombieDeath;
const LOOK = zombieData._look;

export const Z_STATE = { CHASE: 0, DYING: 1 };

const hexes = (list, fallback) => (list ?? fallback).map((c) => new THREE.Color(c));
/** Aspecto de un tipo: modelos entre los que se elige, animación y paletas de piel y ropa. */
export function lookOf(d) {
  return { models: d.models ?? ['oficinista'], anim: d.anim ?? 'shamble', skins: hexes(d.skins, LOOK.skins), shirts: hexes(d.shirts, LOOK.shirts), pants: hexes(d.pants, LOOK.pants) };
}
const pick = (a, r = Math.random()) => a[(r * a.length) | 0];

function makeZombie(id) {
  return {
    id, active: false, type: '', data: null,
    pos: { x: 0, z: 0 }, vx: 0, vz: 0, facing: 0, scale: 1,
    hp: 0, maxHp: 0, speed: 0, radius: 0.38,
    state: Z_STATE.CHASE, windup: 0, cooldown: 0, attackAnim: 0,
    losTimer: 0, hasLos: false, walked: 0, walkedR: 0, cycle: 0, amp: 0, vis: 0, side: 1, struck: false, flash: 0, near: false, nearD: 0, headX: 0, headY: 0, headZ: 0, hitHead: false, hitTwist: 0,
    deathTimer: 0, fall: 0, sink: 0,
    hitAt: -9, hitDirX: 0, hitDirZ: 0, hitPower: 1, fallYaw: 0, // reacciones visuales a impactos
    stunTimer: 0, slowMul: 1, vandal: false, attackTarget: 0, // 0 jugador, 1 estructura, 2 transformador
    targetCell: -1, look: null, model: '', seed: 0, turn: 0, big: false, nick: '', shieldMsgAt: -9,
    spitCd: 0, spitWindup: 0, spitLos: false, narrow: false, selfDestruct: false, exploded: false,
    castCd: 0, castT: 0, castTotal: 1, rage: 0, strikeAt: -9,
    colors: [new THREE.Color(), new THREE.Color(), new THREE.Color()], // piel, camisa, pantalón
  };
}

const rnd = (v) => 1 + (Math.random() * 2 - 1) * v;

export class ZombieSystem {
  constructor(game) {
    this.game = game;
    this.types = zombieData;
    this.ai = zombieData._ai;
    this.looks = {};
    for (const [type, d] of Object.entries(zombieData)) if (!type.startsWith('_')) this.looks[type] = lookOf(d);
    this.boss = null; // jefe vivo (barra de vida en el HUD)
    const max = this.ai.maxZombies;
    this.pool = Array.from({ length: max }, (_, id) => makeZombie(id));
    // Pila de huecos libres del pool: spawn O(1).
    this.free = this.pool.map((z) => z).reverse();
    this.active = [];
    this.flow = new FlowField(game.grid);
    this.bigFlow = new WideFlowField(game.grid); // rutas anchas para tanques y jefes
    this.decoyFlow = new FlowField(game.grid); // rutas hacia el señuelo (sirena)
    this.vandalFlow = new FlowField(game.grid); // rutas hacia el transformador
    this.flowDirty = false; // una construcción ha cambiado: recalcular los flow fields
    this.vandalTarget = -1;
    this.flowTimer = 0;
    this.flowCell = -1;
    const g = game.grid;
    this.hash = new SpatialHash(Math.max(g.w, g.h) * g.cellSize, 2, max + 8);
    this.neighbors = new Array(max + 8); // resultado reutilizable de las consultas al hash
    this.pose = new Pose();
    this._s = { v: 0, ph: 0, atk: 0, hit: 0, seed: 0, t: 0, stun: 0, cast: 0, spit: 0, run: 0 };
    this.blockedWalk = (i, j) => !g.isWalkable(i, j);
    this.blockedShot = (i, j) => g.isShotBlocked(i, j);
    this._vandalTargets = [];
    this._wp = { x: 0, z: 0 };

    // Personajes con esqueleto (gfx/Crew): un draw call por modelo distinto en pantalla.
    this.ownCrew = !game.crew;
    this.crew = game.crew ?? new Crew(game.scene, null, max);
    // Brillo de los ojos (0 de día, 1 de noche): lo mueven Lighting y la niebla de las misiones.
    this.eyeMaterial = { opacity: 0 };

    // Señuelo (sirena de coche) y modificador global de velocidad (alarma).
    this.decoy = { x: 0, z: 0, timer: 0, radius: 0 };
    this.speedMul = 1;
    this.speedMulTimer = 0;
    this._c = new THREE.Color();
  }

  get aliveCount() {
    let n = 0;
    for (const z of this.active) if (z.state !== Z_STATE.DYING) n++;
    return n;
  }

  reset() {
    for (const z of this.active) this.release(z);
    this.active.length = 0;
    this.flowCell = -1;
    this.flowTimer = 0;
    this.flowDirty = false;
    this.vandalTarget = -1;
    this.boss = null;
    this.decoy.timer = 0;
    this.speedMul = 1;
    this.speedMulTimer = 0;
  }

  /** ¿Está el círculo del zombi a menos de `reach` de la caja [minX,minZ,maxX,maxZ] en arr[o..o+3]? */
  nearBox(zb, arr, o, reach) {
    const cx = Math.max(arr[o], Math.min(zb.pos.x, arr[o + 2]));
    const cz = Math.max(arr[o + 1], Math.min(zb.pos.z, arr[o + 3]));
    return (zb.pos.x - cx) ** 2 + (zb.pos.z - cz) ** 2 < reach * reach;
  }

  /** Atrae hacia (x,z) a los zombis en `radius` que no ven al jugador, durante `seconds`. */
  setDecoy(x, z, seconds, radius) {
    Object.assign(this.decoy, { x, z, timer: seconds, radius });
    const g = this.game.grid;
    const cell = g.walkableCellAt(x, z);
    if (cell >= 0) this.decoyFlow.compute(cell % g.w, (cell / g.w) | 0);
  }

  /** Multiplica la velocidad de todos los zombis durante `seconds` (alarma). */
  slowAll(mul, seconds) {
    this.speedMul = mul;
    this.speedMulTimer = seconds;
  }

  release(zb) {
    zb.active = false;
    this.free.push(zb);
  }

  /** Aturde (cepo, táser, valla) respetando la resistencia del tipo. */
  stun(zb, seconds) {
    zb.stunTimer = Math.max(zb.stunTimer, seconds * (1 - (zb.data.stunResist ?? 0)));
  }

  /**
   * ¿Para el escudo el impacto que viaja en la dirección (dx, dz)? Solo los que llegan de
   * frente, dentro del arco del escudo.
   */
  shieldBlocks(zb, dx, dz) {
    const sh = zb.data.shield;
    if (!sh || zb.state === Z_STATE.DYING) return false;
    const dot = dx * Math.sin(zb.facing) + dz * Math.cos(zb.facing);
    return dot < -Math.cos(THREE.MathUtils.degToRad(sh.arcDeg / 2));
  }

  /** Chispas y aviso de un impacto parado por el escudo. */
  shieldHit(zb, dx, dz) {
    const fx = Math.sin(zb.facing), fz = Math.cos(zb.facing);
    const r = zb.radius + 0.25;
    this.game.effects.burst(zb.pos.x + fx * r, 1.2 * zb.scale, zb.pos.z + fz * r, 5, 0xffe2a0, { speed: 2.5, up: 2, size: 0.05, life: 0.35, dirX: -dx, dirZ: -dz });
    if (this.game.time - zb.shieldMsgAt > zb.data.shield.msgCooldown) {
      zb.shieldMsgAt = this.game.time;
      this.game.floating?.spawn(zb.data.shield.msg ?? '¡Escudo!', zb.pos.x, 2.6 * zb.scale, zb.pos.z, 'neg');
    }
    this.game.bus.emit('zombie:blocked', { zombie: zb });
  }

  /** @param {{hpMul?:number, speedMul?:number}} [mods] escalado por noche */
  spawn(type, x, z, mods) {
    const zb = this.free.pop();
    if (!zb) return null;
    const d = this.types[type];
    zb.active = true;
    zb.type = type;
    zb.data = d;
    zb.look = this.looks[type];
    zb.seed = Math.random();
    zb.model = pick(zb.look.models);
    zb.pos.x = x; zb.pos.z = z;
    zb.vx = zb.vz = 0;
    zb.facing = Math.random() * Math.PI * 2;
    zb.scale = d.scale * rnd(0.06);
    zb.radius = d.radius * zb.scale;
    zb.hp = zb.maxHp = d.hp * (mods?.hpMul ?? 1);
    zb.speed = d.speed * rnd(d.speedVariance) * (mods?.speedMul ?? 1);
    zb.state = Z_STATE.CHASE;
    zb.windup = 0; zb.cooldown = 0; zb.attackAnim = 0;
    zb.losTimer = Math.random() * this.ai.losCheckInterval;
    zb.hasLos = false;
    zb.walked = zb.walkedR = 0; zb.cycle = Math.random(); zb.amp = zb.vis = 0; zb.side = Math.random() < 0.5 ? -1 : 1; zb.struck = false;
    zb.headX = zb.headY = zb.headZ = 0; zb.hitHead = false;
    zb.flash = 0; zb.deathTimer = 0; zb.fall = 0; zb.sink = 0;
    zb.hitAt = -9; zb.hitDirX = zb.hitDirZ = 0; zb.hitPower = 1; zb.fallYaw = 0;
    zb.stunTimer = 0; zb.slowMul = 1; zb.attackTarget = 0; zb.targetCell = -1;
    zb.turn = d.turnSharpness ?? this.ai.turnSharpness;
    zb.spitCd = d.spit ? d.spit.cooldown * Math.random() : 0;
    zb.spitWindup = 0; zb.spitLos = false; zb.narrow = false; zb.selfDestruct = false; zb.exploded = false;
    zb.shieldMsgAt = -9; zb.strikeAt = -9;
    zb.castCd = d.cast ? d.cast.cooldown * (0.35 + Math.random() * 0.5) : 0; zb.castT = 0; zb.rage = 0;
    const build = this.game.build;
    const tcfg = build?.cfg.transformer;
    // Los jefes no se distraen con las instalaciones eléctricas.
    zb.big = zb.radius > this.ai.bigRadius;
    // Los grandes no se distraen (solo siguen rutas anchas hacia el jugador).
    zb.vandal = !zb.big && !d.boss && !!build && build.vandalTargetsAlive() &&
      this.game.dayNight.night >= tcfg.vandalFromNight && Math.random() < tcfg.vandalChance;
    zb.trapAcc = 0;
    zb.colors[0].copy(pick(zb.look.skins)).multiplyScalar(rnd(d.colorVariance ?? 0.1));
    zb.colors[1].copy(pick(zb.look.shirts)).multiplyScalar(rnd(0.12));
    zb.colors[2].copy(pick(zb.look.pants)).multiplyScalar(rnd(0.12));
    if (d.boss) {
      this.boss = zb;
      zb.nick = this.game.humor?.pick('bossNames') ?? '';
    }
    this.active.push(zb);
    return zb;
  }

  /**
   * Aplica daño. Devuelve true si lo mata.
   * @param {boolean} [quiet] daño continuo (trampas): sin destello, empuje ni evento de impacto
   */
  damage(zb, amount, dirX = 0, dirZ = 0, knockback = 0, quiet = false) {
    if (zb.state === Z_STATE.DYING) return false;
    zb.hp -= amount;
    knockback *= 1 - (zb.data.knockbackResist ?? 0);
    if (!quiet) {
      zb.flash = 0.1;
      // Reacción visual: sacudida en la dirección del impacto y caída hacia allí al morir.
      if (dirX || dirZ) {
        zb.hitDirX = dirX; zb.hitDirZ = dirZ;
        zb.hitAt = this.game.time ?? 0;
        zb.hitTwist = Math.random() * 2 - 1; // hacia qué lado gira el tronco (primera persona)
        zb.hitPower = 1 - (zb.data.knockbackResist ?? 0) * FX_HIT.resistDamp;
      }
      if (knockback) {
        zb.pos.x += dirX * knockback;
        zb.pos.z += dirZ * knockback;
        resolveCircleVsGrid(zb.pos, zb.radius, this.game.grid);
      }
      this.game.bus.emit('zombie:hit', { zombie: zb, amount });
    }
    if (zb.hp <= 0) {
      this.kill(zb);
      return true;
    }
    return false;
  }

  kill(zb) {
    const d = zb.data;
    zb.state = Z_STATE.DYING;
    zb.hp = 0;
    zb.deathTimer = 0;
    zb.windup = 0;
    zb.attackAnim = 0;
    zb.spitWindup = 0;
    // Cae en la dirección del último impacto (con algo de variación); sin impacto, hacia atrás.
    const hasDir = zb.hitDirX !== 0 || zb.hitDirZ !== 0;
    zb.fallYaw = (hasDir ? Math.atan2(zb.hitDirX, zb.hitDirZ) : zb.facing + Math.PI) + (Math.random() - 0.5) * 2 * FX_DEATH.yawJitter;
    if (this.boss === zb) {
      this.boss = null;
      this.game.bus.emit('boss:killed', { type: zb.type, x: zb.pos.x, z: zb.pos.z });
    }
    // Los explosivos revientan al morir (en cadena si hay más cerca).
    if (d.explosion && !zb.exploded) {
      zb.exploded = true;
      this.game.blasts.schedule(zb.pos.x, zb.pos.z, d.explosion, zb.selfDestruct ? 0 : d.explosion.chainDelay);
    }
    // Si revienta él solo al alcanzarte, no da puntos.
    this.game.bus.emit('zombie:killed', {
      type: zb.type, points: zb.selfDestruct ? 0 : d.points, x: zb.pos.x, z: zb.pos.z, selfDestruct: zb.selfDestruct,
      fallX: Math.sin(zb.fallYaw), fallZ: Math.cos(zb.fallYaw), scale: zb.scale,
    });
  }

  /**
   * Primer zombi vivo que corta el rayo antes de maxDist. Ignora los de `exclude`.
   * @returns {{zombie:object, t:number}|null}
   */
  raycast(ox, oz, dx, dz, maxDist, exclude) {
    let best = null, bestT = maxDist;
    for (const zb of this.active) {
      if (zb.state === Z_STATE.DYING || exclude?.has(zb)) continue;
      const t = rayCircle(ox, oz, dx, dz, zb.pos.x, zb.pos.z, zb.radius + this.ai.hitPadding);
      if (t >= 0 && t < bestT) { bestT = t; best = zb; }
    }
    return best ? { zombie: best, t: bestT } : null;
  }

  /**
   * Disparo con altura (primera persona): sale de (ox, oy, oz), avanza por (dx, dz) y sube `slope`
   * metros por metro. La cabeza es una bola donde la pone la animación; el cuerpo, un cilindro
   * hasta los hombros. El resultado se reutiliza: hay que leerlo antes de la siguiente llamada.
   */
  raycast3(ox, oy, oz, dx, dz, slope, maxDist, exclude) {
    const H = config.headshot, out = this._hit3 ??= { zombie: null, t: 0, head: false }, dd = 1 + slope * slope;
    out.zombie = null; out.t = maxDist; out.head = false;
    for (const zb of this.active) {
      if (zb.state === Z_STATE.DYING || exclude?.has(zb)) continue;
      const fx = zb.pos.x - ox, fz = zb.pos.z - oz, S = zb.scale * config.world.characterScale;
      const along = fx * dx + fz * dz;
      if (along < -1 || along - 1.5 > out.t) continue;
      const hy = zb.headY || (H.height[zb.type] ?? H.height.default) * S, R = H.radius * S + H.pad;
      const hx = fx + zb.headX, hz = fz + zb.headZ, vy = hy - oy;
      const tc = (hx * dx + hz * dz + vy * slope) / dd, m2 = hx * hx + hz * hz + vy * vy - tc * tc * dd;
      if (tc > 0 && m2 < R * R) {
        const t = Math.max(0, tc - Math.sqrt((R * R - m2) / dd));
        if (t < out.t) { out.t = t; out.zombie = zb; out.head = true; }
        continue;
      }
      const r = zb.radius * H.body, disc = along * along - (fx * fx + fz * fz - r * r);
      if (disc < 0) continue;
      const q = Math.sqrt(disc), t1 = along + q, top = Math.max(hy - R * H.neck, H.minTop * S);
      let t = Math.max(0, along - q);
      if (t1 < 0) continue;
      const y0 = oy + slope * t, y1 = oy + slope * t1;
      if (y0 > top) { if (y1 > top) continue; t = (top - oy) / slope; } else if (y0 < 0 && y1 < 0) continue;
      if (t < out.t) { out.t = t; out.zombie = zb; out.head = false; }
    }
    return out.zombie ? out : null;
  }

  /** Por cuánto multiplica un disparo a la cabeza: menos con casco y con perdigones. */
  headMul(zb, pellets = 1) {
    const H = config.headshot, m = zb.data.headMul ?? H.mul;
    return pellets > 1 ? Math.min(m, H.pelletMul) : m;
  }

  update(dt) {
    const { game, ai, flow, hash, neighbors } = this;
    const { grid, player } = game;
    const px = player.position.x, pz = player.position.z;

    // Flow field hacia la celda transitable del jugador (si cambia de celda o cambian las construcciones).
    this.flowTimer -= dt;
    const pcell = grid.walkableCellAt(px, pz);
    // Rutas de los vándalos al transformador y a los generadores (destinos fijos): solo al
    // cambiar las construcciones o el estado del transformador.
    const build = game.build;
    const vandalKey = build?.transformer?.hp > 0 ? 1 : 0;
    let vandalDue = !!build && this.vandalTarget !== vandalKey;
    if (this.flowTimer <= 0 && (pcell !== this.flowCell || this.flowDirty) && pcell >= 0) {
      flow.compute(pcell % grid.w, (pcell / grid.w) | 0);
      this.bigFlow.compute(pcell % grid.w, (pcell / grid.w) | 0);
      this.flowCell = pcell;
      this.flowTimer = ai.flowFieldInterval;
      if (this.flowDirty) vandalDue = !!build;
      if (this.flowDirty && this.decoy.timer > 0) this.setDecoy(this.decoy.x, this.decoy.z, this.decoy.timer, this.decoy.radius);
      this.flowDirty = false;
    }
    if (vandalDue) {
      build.vandalTargetCells(this._vandalTargets);
      this.vandalFlow.computeMulti(this._vandalTargets);
      this.vandalTarget = vandalKey;
    }
    const transformer = game.build?.transformer;
    const trAlive = !!transformer && transformer.hp > 0;
    const vandalsActive = !!game.build && game.build.vandalTargetsAlive();
    const generators = game.build?.generators;

    hash.clear();
    for (const zb of this.active) if (zb.state !== Z_STATE.DYING) hash.insert(zb, zb.pos.x, zb.pos.z);

    const sepR = ai.separationRadius;
    const decoy = this.decoy;
    if (decoy.timer > 0) decoy.timer -= dt;
    if (this.speedMulTimer > 0 && (this.speedMulTimer -= dt) <= 0) this.speedMul = 1;

    for (let n = this.active.length - 1; n >= 0; n--) {
      const zb = this.active[n];
      const d = zb.data;
      zb.flash = Math.max(0, zb.flash - dt);
      if (zb.rage > 0) zb.rage -= dt;

      if (zb.state === Z_STATE.DYING) {
        zb.deathTimer += dt;
        zb.fall = Math.min(1, zb.deathTimer / ai.fallTime);
        if (zb.deathTimer > ai.corpseTime) zb.sink = Math.min(1, (zb.deathTimer - ai.corpseTime) / ai.sinkTime);
        if (zb.deathTimer > ai.corpseTime + ai.sinkTime) {
          this.active.splice(n, 1);
          this.release(zb);
        }
        continue;
      }

      const dx = px - zb.pos.x, dz = pz - zb.pos.z;
      const dist = Math.hypot(dx, dz) || 1e-6;
      const ux = dx / dist, uz = dz / dist;

      // Atrapado en un cepo o aturdido: no se mueve ni ataca (un explosivo a punto de
      // reventar revienta igual).
      if (zb.stunTimer > 0 && !(d.explosion && !d.explosion.onDeathOnly && zb.windup > 0)) {
        zb.stunTimer -= dt;
        zb.vx *= 0.5; zb.vz *= 0.5;
        zb.windup = 0; zb.attackAnim = 0;
        zb.spitWindup = 0; zb.castT = 0;
        zb.slowMul = 1;
        continue;
      }

      // Línea de visión escalonada en el tiempo (no todos los zombis en el mismo paso).
      zb.losTimer -= dt;
      if (zb.losTimer <= 0) {
        zb.losTimer = ai.losCheckInterval;
        zb.hasLos = dist < ai.directChaseRange &&
          raycastGrid(grid, zb.pos.x, zb.pos.z, ux, uz, dist, this.blockedWalk) >= dist;
        // Un zombi grande solo va en línea recta si cabe: comprueba también los dos bordes.
        if (zb.hasLos && zb.big) {
          const ox = -uz * zb.radius, oz = ux * zb.radius;
          zb.hasLos = raycastGrid(grid, zb.pos.x + ox, zb.pos.z + oz, ux, uz, dist, this.blockedWalk) >= dist &&
            raycastGrid(grid, zb.pos.x - ox, zb.pos.z - oz, ux, uz, dist, this.blockedWalk) >= dist;
        }
        // Escupidor: el ácido va en arco y pasa por encima de lo bajo (sacos, vallas).
        if (d.spit) {
          zb.spitLos = player.alive && dist < d.spit.range &&
            raycastGrid(grid, zb.pos.x, zb.pos.z, ux, uz, dist, this.blockedShot) >= dist;
        }
        // Los que atacan de lejos no se plantan en la boca de una puerta: taponarían a los de detrás.
        if (d.standClear && (zb.hasLos || zb.spitLos)) {
          const w = d.standClear.side, ahead = Math.min(dist, d.standClear.ahead);
          zb.narrow = raycastGrid(grid, zb.pos.x - uz * w, zb.pos.z + ux * w, ux, uz, ahead, this.blockedWalk) < ahead ||
            raycastGrid(grid, zb.pos.x + uz * w, zb.pos.z - ux * w, ux, uz, ahead, this.blockedWalk) < ahead;
        }
      }

      // Dirección deseada: directa si ve al jugador; hacia el señuelo si lo oye;
      // si no, la del flow field.
      let mx = ux, mz = uz;
      let toDecoy = false;
      if (!zb.hasLos && decoy.timer > 0 && !zb.big) {
        const dd = Math.hypot(decoy.x - zb.pos.x, decoy.z - zb.pos.z);
        toDecoy = dd < decoy.radius;
        if (toDecoy && dd < 1.5) { mx = 0; mz = 0; }
      }
      // Los vándalos van a por el transformador o los generadores salvo que tengan al jugador encima.
      const goVandal = zb.vandal && vandalsActive && !(zb.hasLos && dist < game.build.cfg.transformer.vandalIgnoreRange);
      zb.targetCell = -1;
      if ((!zb.hasLos || goVandal) && !(toDecoy && mx === 0 && mz === 0)) {
        // Flow field hacia el jugador, el señuelo o el transformador.
        const cell = grid.walkableCellAt(zb.pos.x, zb.pos.z);
        // Los grandes usan rutas anchas; si no hay ninguna (rincones), la normal.
        const wide = zb.big && cell >= 0 && this.bigFlow.dist[cell] < Infinity;
        const field = goVandal ? this.vandalFlow : toDecoy ? this.decoyFlow : wide ? this.bigFlow : flow;
        const nk = cell >= 0 ? field.next[cell] : -1;
        if (nk >= 0) {
          // Los grandes apuntan al centro del hueco libre de 2×2 entre esta celda y la
          // siguiente (si no, se clavan en las esquinas de los muebles).
          const t = field === this.bigFlow ? this.wideWaypoint(zb, cell, nk) : null;
          const tx = (t ? t.x : grid.centerX(nk % grid.w)) - zb.pos.x;
          const tz = (t ? t.z : grid.centerZ((nk / grid.w) | 0)) - zb.pos.z;
          const tl = Math.hypot(tx, tz) || 1;
          mx = tx / tl; mz = tz / tl;
          // La siguiente celda tiene una construcción que bloquea: hay que romperla.
          if (grid.blocked[nk] && this.nearBox(zb, grid.dynBox, nk * 4, zb.radius + ai.structureReach)) zb.targetCell = nk;
        }
        if (goVandal) {
          const reach = zb.radius + game.build.cfg.transformer.attackRange;
          if (trAlive && this.nearBox(zb, transformer.box, 0, reach)) {
            zb.targetCell = -2;
            mx = 0; mz = 0;
          } else {
            for (const s of generators) {
              if (this.nearBox(zb, grid.dynBox, s.k * 4, reach)) { zb.targetCell = s.k; mx = 0; mz = 0; break; }
            }
          }
        }
      }

      // Escupidor: con el jugador a tiro se para a distancia (o retrocede si está muy cerca)
      // y le lanza ácido en arco.
      if (d.spit && !goVandal) {
        const sp = d.spit;
        zb.spitCd -= dt;
        if (zb.spitWindup > 0) {
          zb.spitWindup -= dt;
          mx = 0; mz = 0;
          if (zb.spitWindup <= 0) this.spit(zb, sp);
        } else if (zb.spitLos) {
          if (zb.narrow) { /* sigue andando hasta salir del paso */ }
          else if (dist < sp.minRange) { mx = -ux; mz = -uz; }
          else if (dist <= sp.preferredRange) { mx = 0; mz = 0; }
          if (zb.spitCd <= 0 && dist >= sp.minRange * sp.minFireRangeMul) {
            zb.spitWindup = sp.windup;
            zb.spitCd = sp.cooldown * rnd(sp.cooldownJitter);
          }
        }
      }

      // Habilidades (grito, cura, refuerzos): se para, la prepara y la suelta.
      if (d.cast) {
        zb.castCd -= dt;
        if (zb.castT > 0) {
          mx = 0; mz = 0;
          const before = zb.castT;
          zb.castT -= dt;
          const at = zb.castTotal * (1 - d.cast.releaseAt);
          if (before > at && zb.castT <= at) this.releaseCast(zb, d.cast);
        } else if (zb.castCd <= 0 && player.alive && dist < d.cast.range && zb.windup <= 0 && this.canCast(zb, d.cast)) {
          zb.castT = zb.castTotal = d.cast.time;
          zb.castCd = d.cast.cooldown * rnd(0.2);
          game.bus.emit('zombie:cast', { zombie: zb, kind: d.cast.kind });
        } else if (d.cast.keepRange && zb.hasLos && !zb.narrow && dist < d.cast.keepRange) { mx = -ux * 0.6; mz = -uz * 0.6; }
      }

      // Separación blanda entre zombis (dirección de evitación).
      let sx = 0, sz = 0;
      let count = hash.queryInto(zb.pos.x, zb.pos.z, sepR, neighbors);
      for (let q = 0; q < count; q++) {
        const o = neighbors[q];
        if (o === zb) continue;
        const ox = zb.pos.x - o.pos.x, oz = zb.pos.z - o.pos.z;
        const d2 = ox * ox + oz * oz;
        if (d2 > sepR * sepR || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        const w = (sepR - d) / sepR;
        sx += (ox / d) * w; sz += (oz / d) * w;
      }

      // Ataque: preparación (windup) y golpe si el jugador sigue al alcance y no hay
      // un muro en medio (con muros finos, ambos pueden quedar a menos del alcance).
      const gap = dist - zb.radius - player.radius;
      const near = player.alive && gap < zb.data.attackRange + ai.attackHitTolerance;
      const clear = near && raycastGrid(grid, zb.pos.x, zb.pos.z, ux, uz, dist, this.blockedWalk) >= dist;
      const playerInRange = clear && gap < zb.data.attackRange;
      // Prioridad: jugador al alcance > construcción que bloquea > transformador.
      const inRange = playerInRange || zb.targetCell !== -1;
      zb.cooldown = Math.max(0, zb.cooldown - dt);
      if (zb.windup > 0) {
        zb.windup -= dt;
        zb.attackAnim = 1 - zb.windup / zb.data.attackWindup;
        if (zb.windup <= 0) {
          // El explosivo no golpea: revienta.
          if (d.explosion && !d.explosion.onDeathOnly) {
            zb.selfDestruct = true;
            this.kill(zb);
            continue;
          }
          const sdmg = zb.data.damage * (zb.data.structureDamageMul ?? 1);
          if (zb.attackTarget === 0 && clear) {
            player.damage(zb.data.damage);
            if (d.playerKnockback) player.knockback(ux, uz, d.playerKnockback);
          } else if (zb.attackTarget === 1 && zb.targetCell >= 0) game.build.damageCell(zb.targetCell, sdmg * (d.structureTypeMul?.[game.build.structures.get(zb.targetCell)?.type] ?? 1));
          else if (zb.attackTarget === 2 && zb.targetCell === -2) game.build.damageTransformer(sdmg);
          zb.cooldown = zb.data.attackCooldown;
          zb.strikeAt = game.time ?? 0;
          if (d.grab && zb.attackTarget === 0 && clear) player.addBuff?.('speed', d.grab.slow, d.grab.seconds);
          zb.attackAnim = 0;
        }
      } else if (inRange && zb.cooldown <= 0 && zb.castT <= 0) {
        zb.windup = zb.data.attackWindup;
        zb.attackTarget = playerInRange ? 0 : zb.targetCell >= 0 ? 1 : 2;
        game.bus.emit('zombie:attack', { zombie: zb });
      }

      const turn = 1 - Math.exp(-zb.turn * dt);
      const baseSpeed = zb.speed * this.speedMul * zb.slowMul * (zb.rage > 0 ? ai.rageSpeedMul : 1);
      zb.slowMul = 1; // las trampas lo vuelven a fijar en cada paso
      const speed = zb.windup > 0 || inRange ? baseSpeed * ai.attackSlowFactor : baseSpeed;
      let tvx = mx * speed + sx * ai.separationStrength;
      let tvz = mz * speed + sz * ai.separationStrength;
      const tl = Math.hypot(tvx, tvz);
      const maxV = baseSpeed * ai.maxSpeedFactor;
      if (tl > maxV) { tvx *= maxV / tl; tvz *= maxV / tl; }
      zb.vx += (tvx - zb.vx) * turn;
      zb.vz += (tvz - zb.vz) * turn;
      zb.pos.x += zb.vx * dt;
      zb.pos.z += zb.vz * dt;

      // Colisión "dura" entre zombis: cada uno corrige la mitad del solape (el otro hará
      // su mitad en su turno). Evita que la horda se apile en un mismo punto.
      count = hash.queryInto(zb.pos.x, zb.pos.z, zb.radius * 2 + 0.1, neighbors);
      for (let q = 0; q < count; q++) {
        const o = neighbors[q];
        if (o === zb) continue;
        const ox = zb.pos.x - o.pos.x, oz = zb.pos.z - o.pos.z;
        const minD = zb.radius + o.radius;
        const d2 = ox * ox + oz * oz;
        if (d2 >= minD * minD) continue;
        if (d2 < 1e-8) { zb.pos.x += (Math.random() - 0.5) * 0.02; continue; }
        const d = Math.sqrt(d2);
        const push = (minD - d) * 0.5;
        zb.pos.x += (ox / d) * push;
        zb.pos.z += (oz / d) * push;
      }
      resolveCircleVsGrid(zb.pos, zb.radius, grid);

      // Mira al jugador si está cerca; si golpea algo, hacia ello; si no, hacia donde camina.
      let targetFacing = dist < 3 || zb.hasLos || zb.spitLos ? Math.atan2(dx, dz) : Math.atan2(zb.vx, zb.vz);
      if (zb.targetCell >= 0 && !playerInRange) {
        targetFacing = Math.atan2(grid.centerX(zb.targetCell % grid.w) - zb.pos.x, grid.centerZ((zb.targetCell / grid.w) | 0) - zb.pos.z);
      } else if (zb.targetCell === -2 && !playerInRange) {
        targetFacing = Math.atan2(transformer.x - zb.pos.x, transformer.z - zb.pos.z);
      }
      let df = targetFacing - zb.facing;
      df = Math.atan2(Math.sin(df), Math.cos(df));
      zb.facing += df * turn;
      zb.walked += Math.hypot(zb.vx, zb.vz) * dt; // metros andados: mueven la zancada
    }

    // Empuje jugador–zombis: el jugador cede poco para que la horda no lo arrastre.
    if (player.alive) {
      const pr = player.radius;
      const share = ai.playerPushShare;
      const count = hash.queryInto(px, pz, 1.5, neighbors);
      for (let q = 0; q < count; q++) {
        const o = neighbors[q];
        const ox = player.position.x - o.pos.x, oz = player.position.z - o.pos.z;
        const minD = pr + o.radius;
        const d2 = ox * ox + oz * oz;
        if (d2 >= minD * minD || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        const overlap = minD - d;
        player.position.x += (ox / d) * overlap * share;
        player.position.z += (oz / d) * overlap * share;
        o.pos.x -= (ox / d) * overlap * (1 - share);
        o.pos.z -= (oz / d) * overlap * (1 - share);
        resolveCircleVsGrid(o.pos, o.radius, grid);
      }
      resolveCircleVsGrid(player.position, pr, grid);
    }
  }

  /**
   * Centro del bloque libre de 2×2 que contiene las celdas a y b (o null si no hay). En
   * diagonal es la esquina común; en recto, el lado libre más cercano al zombi.
   */
  blockCenter(zb, a, b, out) {
    const g = this.game.grid, w = g.w;
    const ai = a % w, aj = (a / w) | 0, bi = b % w, bj = (b / w) | 0;
    let ox = 0, oz = 0;
    if (ai !== bi && aj !== bj) {
      // diagonal: el bloque es el que forman
    } else if (ai !== bi) {
      const pref = zb.pos.z >= g.centerZ(aj) ? 1 : -1;
      if (g.isStaticWalkable(ai, aj + pref) && g.isStaticWalkable(bi, aj + pref)) oz = pref * 0.5;
      else if (g.isStaticWalkable(ai, aj - pref) && g.isStaticWalkable(bi, aj - pref)) oz = -pref * 0.5;
      else return null;
    } else {
      const pref = zb.pos.x >= g.centerX(ai) ? 1 : -1;
      if (g.isStaticWalkable(ai + pref, aj) && g.isStaticWalkable(ai + pref, bj)) ox = pref * 0.5;
      else if (g.isStaticWalkable(ai - pref, aj) && g.isStaticWalkable(ai - pref, bj)) ox = -pref * 0.5;
      else return null;
    }
    out.x = g.originX + ((ai + bi) / 2 + 0.5 + ox) * g.cellSize;
    out.z = g.originZ + ((aj + bj) / 2 + 0.5 + oz) * g.cellSize;
    return out;
  }

  /** Punto al que se dirige un zombi grande: el hueco actual o, si ya está en él, el siguiente. */
  wideWaypoint(zb, cell, nk) {
    const out = this._wp;
    let t = this.blockCenter(zb, cell, nk, out);
    if (t && Math.hypot(t.x - zb.pos.x, t.z - zb.pos.z) < this.ai.bigLookahead) {
      const nn = this.bigFlow.next[nk];
      t = nn >= 0 ? this.blockCenter(zb, nk, nn, out) : null;
    }
    return t;
  }

  /** Lanza ácido hacia el jugador (con algo de anticipación y error). */
  spit(zb, sp) {
    const { player, acid } = this.game;
    if (!player.alive || !acid) return;
    const px = player.position.x, pz = player.position.z;
    const dist = Math.hypot(px - zb.pos.x, pz - zb.pos.z);
    const flight = Math.max(sp.minFlight, dist / sp.speed);
    const err = () => (Math.random() - 0.5) * 2 * sp.error;
    const tx = px + player.velocity.x * flight * sp.lead + err();
    const tz = pz + player.velocity.z * flight * sp.lead + err();
    acid.launch(zb.pos.x, zb.pos.z, tx, tz, sp, sp.launchHeight * zb.scale);
  }

  /** ¿Tiene sentido usar la habilidad ahora? (curar solo si hay a quién, gritar si hay público). */
  canCast(zb, c) {
    let n = 0;
    for (const o of this.active) {
      if (o === zb || o.state === Z_STATE.DYING) continue;
      if (Math.hypot(o.pos.x - zb.pos.x, o.pos.z - zb.pos.z) > c.radius) continue;
      if (c.kind === 'heal' && o.hp >= o.maxHp) continue;
      if (++n >= (c.minTargets ?? 1)) return true;
    }
    return c.kind === 'summon' ? this.aliveCount < c.maxAlive : false;
  }

  /** Efecto de una habilidad: 'scream' enfurece, 'heal' cura y 'summon' trae refuerzos. */
  releaseCast(zb, c) {
    const { effects, floating, grid } = this.game;
    const col = Number(c.color);
    effects?.ring?.(zb.pos.x, zb.pos.z, c.radius, 0.7, col, 0, 1.1);
    if (c.kind === 'scream') effects?.ring?.(zb.pos.x, zb.pos.z, c.radius * 0.7, 0.6, col, 0.14, 0.8);
    let left = c.maxTargets ?? 99;
    if (c.kind !== 'heal') effects?.shake?.(c.shake ?? 0);
    for (const o of this.active) {
      if (o.state === Z_STATE.DYING || (c.kind === 'heal' && o === zb)) continue;
      if (Math.hypot(o.pos.x - zb.pos.x, o.pos.z - zb.pos.z) > c.radius) continue;
      if (c.kind === 'heal') {
        if (o.hp >= o.maxHp || left-- <= 0) continue;
        const h = Math.min(c.heal, o.maxHp - o.hp); o.hp += h;
        floating?.spawn(`+${Math.round(h)}`, o.pos.x, 2.2 * o.scale, o.pos.z, 'neg');
        for (let n = 0; n < 5; n++) effects?.spark?.(o.pos.x + (Math.random() - 0.5) * 0.6, 0.4 + Math.random(), o.pos.z + (Math.random() - 0.5) * 0.6, 0, 1.4, 0, col, 0.6, 0.05, 0);
      } else o.rage = c.seconds;
    }
    if (c.kind === 'summon') {
      for (let n = 0; n < c.count; n++) {
        const a = (n / c.count) * Math.PI * 2 + Math.random(), x = zb.pos.x + Math.cos(a) * 2.2, z = zb.pos.z + Math.sin(a) * 2.2;
        if (grid.isWalkable(grid.cellX(x), grid.cellZ(z)) && this.spawn(pick(c.types), x, z, this.game.waves?.mods)) effects?.puff?.(x, 0.3, z, 0, 0.8, 0, 0.5, 1.6, 0.8, 0.5, 0x6b7a5a, 1.5, 0);
      }
    }
    if (c.msg) floating?.spawn(c.msg, zb.pos.x, 2.5 * zb.scale, zb.pos.z, 'neg');
  }

  dispose() {
    if (this.ownCrew) this.crew.dispose();
  }

  /** Marca a los pocos zombis que merecen el modelo de cerca: los más próximos y delante de los ojos. */
  pickNear(fps) {
    const list = this._near ??= [], max = fps ? FP.closeUp.count[this.game.qualityName] ?? 0 : 0;
    const p = this.game.player.position, sy = fps ? Math.sin(this.game.fp.yaw) : 0, cy = fps ? Math.cos(this.game.fp.yaw) : 0;
    let n = 0;
    for (const zb of this.active) {
      const was = zb.near;
      zb.near = false;
      if (!max || !this.crew.nearId(zb.model)) continue;
      // Quien ya lo lleva lo conserva un poco más lejos: así nadie cambia de modelo a cada paso.
      const dx = zb.pos.x - p.x, dz = zb.pos.z - p.z, d = Math.hypot(dx, dz) / (was ? FP.closeUp.keep : 1);
      if (d > FP.closeUp.distance || (d > 1.5 && dx * sy + dz * cy < 0) || (n === max && d >= list[n - 1].nearD)) continue;
      let k = n < max ? n++ : n - 1; // inserción en la lista corta, de más cerca a más lejos
      while (k > 0 && list[k - 1].nearD > d) { list[k] = list[k - 1]; k--; }
      list[k] = zb; zb.nearD = d;
    }
    for (let k = 0; k < n; k++) list[k].near = true;
  }

  /** Apunta dónde ha quedado la cabeza (respecto a los pies), para acertarle donde se la ve. */
  placeHead(zb, rig, P) {
    const F = P.F, o = B.head * 12, C = config.headshot.center[rig.kind] ?? config.headshot.center.human, k = rig.bs[B.head], y = C[0] * k, z = C[1] * k;
    const x = F[o + 9] + F[o + 1] * y + F[o + 2] * z, w = F[o + 11] + F[o + 7] * y + F[o + 8] * z, s = Math.sin(P.yaw), c = Math.cos(P.yaw), S = P.scale;
    zb.headX = (x * c + w * s) * S; zb.headZ = (w * c - x * s) * S;
    zb.headY = (F[o + 10] + F[o + 4] * y + F[o + 5] * z) * S;
  }

  render() {
    const { pose: P, crew, _s: s } = this;
    const now = this.game.time ?? 0;
    charUniforms.uEyes.value = this.eyeMaterial.opacity;
    crew.setLod(this.active.length > (config.quality.presets[this.game.qualityName]?.zombieLodFrom ?? Infinity)); // malla ligera solo en calidad baja
    const fps = !!this.game.fp?.applied;
    this.pickNear(fps);
    const rdt = Math.min(0.1, Math.max(0, now - (this._rt ?? now))); this._rt = now;
    for (const zb of this.active) {
      const d = zb.data, L = zb.look, dying = zb.state === Z_STATE.DYING;
      const S = zb.scale * config.world.characterScale, speed = Math.hypot(zb.vx, zb.vz);
      // La zancada avanza con los metros andados: así el pie apoyado no patina.
      if (!dying) zb.amp += ((speed > zb.speed * 0.12 ? 1 : 0) - zb.amp) * (1 - Math.exp(-rdt * FX_ANIM.blend));
      zb.vis += (speed / S - zb.vis) * (1 - Math.exp(-rdt * FX_ANIM.blend));
      s.v = zb.vis; s.len = strideOf(L.anim, s.v); s.amp = zb.amp;
      zb.cycle += (zb.walked - zb.walkedR) / S / s.len; zb.walkedR = zb.walked;
      s.c = zb.cycle; s.seed = zb.seed; s.t = now + zb.seed * 50;
      s.atk = zb.attackAnim; s.hit = Math.max(0, 1 - (now - zb.strikeAt) / FX_ANIM.strike);
      if (s.hit > 0) zb.struck = true; else if (zb.struck) { zb.struck = false; zb.side = -zb.side; }
      s.side = zb.side;
      s.stun = zb.stunTimer > 0 && !dying ? 1 : 0;
      s.cast = zb.castT > 0 ? Math.min(1, (zb.castTotal - zb.castT) / zb.castTotal * 1.6) * Math.min(1, zb.castT * 5) : 0;
      s.spit = zb.spitWindup > 0 ? 1 - zb.spitWindup / d.spit.windup : 0;
      zombiePose(P, L.anim, s);
      // Reacción a un impacto: el cuerpo cede hacia donde empuja la bala, con los pies en su sitio.
      if (!dying) {
        const hk = hitReaction(now - zb.hitAt, FX_HIT.time) * zb.hitPower, sf = Math.sin(zb.facing), cf = Math.cos(zb.facing);
        const side = zb.hitDirX * cf - zb.hitDirZ * sf;
        if (fps) flinch(P, hk * FP.hit.flinch, zb.hitDirX * sf + zb.hitDirZ * cf, side + zb.hitTwist * FP.hit.twist, L.anim);
        else flinch(P, hk, zb.hitDirX * sf + zb.hitDirZ * cf, side, L.anim);
        if (fps && zb.hitHead) P.add(B.head, -FP.hit.headSnap * hk, FP.hit.headSnap * hk * zb.hitTwist);
        if (zb.near) P.add(B.jaw, FP.closeUp.moan * Math.max(hk, Math.sin(now * 1.7 + zb.seed * 40) * 0.5, s.atk)); // se queja al recibir y gruñe a ratos
      }
      P.yaw = zb.facing; P.y = 0; P.x = zb.pos.x; P.z = zb.pos.z;
      if (dying) collapse(P, zb.fall, zb.seed, L.anim, zb.facing, zb.fallYaw, S);
      // El explosivo se hincha y parpadea mientras está a punto de reventar.
      const fusing = d.explosion && !d.explosion.onDeathOnly && zb.windup > 0 && !dying;
      P.scale = S * (fusing ? 1 + zb.attackAnim * 0.18 * (0.6 + 0.4 * Math.sin(zb.attackAnim * 40)) : 1);
      const flash = zb.flash > 0 ? zb.flash * 10 * (fps ? FP.hit.whiten : 1) : fusing && Math.sin(zb.attackAnim * 40) > 0 ? 0.8 : zb.rage > 0 ? 0.10 + 0.06 * Math.sin(now * 14) : 0;
      const rig = crew.rig(zb.model);
      frames(rig, P);
      if (fps && !dying) this.placeHead(zb, rig, P);
      crew.draw(zb.model, zb.id, P, zb.colors[0], zb.colors[1], zb.colors[2], Math.min(1, flash), zb._burn && !dying ? 1 : 0, zb.sink, zb.seed, zb.near);
    }
  }
}
