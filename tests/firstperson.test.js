import { describe, it, expect } from 'vitest';
import config from '../src/data/config.json';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import weapons from '../src/data/weapons.json';
import zombies from '../src/data/zombies.json';
import { ZombieSystem } from '../src/systems/ZombieSystem.js';
import { FirstPerson, viewToWorld, wrapAngle } from '../src/render/FirstPerson.js';
import { cookieTexture } from '../src/render/Lighting.js';
import { TouchControls } from '../src/input/TouchControls.js';
import { HANDS, FOREARMS } from '../src/render/gfx/HandsData.js';
import { HandsRig } from '../src/render/gfx/HandsRig.js';
import { NB, parseCharacters } from '../src/render/gfx/Characters.js';
import { WEAPON_SPECS, weaponGeometry } from '../src/render/WeaponModels.js';

const near = (o, x, y) => { expect(o.x).toBeCloseTo(x); expect(o.y).toBeCloseTo(y); };

describe('Primera persona: movimiento relativo a la mirada', () => {
  it('mirando al norte (−Z) coincide con la vista clásica', () => {
    near(viewToWorld(0, -1, Math.PI, {}), 0, -1); // adelante
    near(viewToWorld(1, 0, Math.PI, {}), 1, 0);   // derecha
  });
  it('mirando al este, adelante es +X y la derecha es +Z', () => {
    near(viewToWorld(0, -1, Math.PI / 2, {}), 1, 0);
    near(viewToWorld(1, 0, Math.PI / 2, {}), 0, 1);
  });
  it('se puede escribir sobre el propio vector y no cambia la velocidad', () => {
    const v = { x: 0.6, y: -0.8 };
    viewToWorld(v.x, v.y, 1.234, v);
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1);
  });
});

describe('Primera persona: puntería libre y cabeza', () => {
  const H = config.headshot, S = config.world.characterScale, EYE = config.firstPerson.eyeHeight;
  const Z = ZombieSystem.prototype, headY = H.height.default * S;
  const zb = (z, o = {}) => ({ state: 0, type: 'caminante', pos: { x: 0, z }, radius: 0.38, scale: 1, headX: 0, headY: 0, headZ: 0, data: {}, ...o });
  /** Dispara desde los ojos hacia +Z apuntando a la altura `y` a la distancia `d`, desviado `side` radianes. */
  const shoot = (list, y, d, { side = 0, max = 50, exclude } = {}) => {
    const h = Z.raycast3.call({ active: list }, 0, EYE, 0, Math.sin(side), Math.cos(side), (y - EYE) / d, max, exclude);
    return h && { ...h };
  };
  it('a la cabeza es crítico; al pecho y a las piernas, no', () => {
    const q = zb(5);
    expect(shoot([q], headY, 5)).toMatchObject({ zombie: q, head: true });
    expect(shoot([q], 1.1, 5)).toMatchObject({ zombie: q, head: false });
    expect(shoot([q], 0.3, 4.6)).toMatchObject({ zombie: q, head: false });
  });
  it('por encima de la cabeza, al lado o al suelo de delante, falla', () => {
    const q = zb(5);
    expect(shoot([q], headY + 0.4, 5)).toBe(null);
    expect(shoot([q], headY, 5, { side: 0.06 })).toBe(null); // junto a la oreja
    expect(shoot([q], 1, 5, { side: 0.12 })).toBe(null);
    expect(shoot([q], 0, 2)).toBe(null);
  });
  it('acierta donde la animación pone la cabeza, no donde suele estar', () => {
    const q = zb(5, { headX: 0.25, headY: 1.3, headZ: -0.3 });
    expect(shoot([q], 1.3, 4.7, { side: Math.atan2(0.25, 4.7) }).head).toBe(true);
    expect(shoot([q], headY, 5)).toBe(null);
  });
  it('el de delante tapa al de detrás, un muro corta y la perforación sigue', () => {
    const a = zb(4), b = zb(7);
    expect(shoot([b, a], 1.1, 4).zombie).toBe(a);
    expect(shoot([b, a], 1.1, 4, { exclude: new Set([a]) }).zombie).toBe(b);
    expect(shoot([b, a], 1.1, 4, { max: 3 })).toBe(null);
  });
  it('al perro y al reptador hay que apuntarles abajo', () => {
    for (const type of ['perro', 'reptador']) {
      const q = zb(4, { type });
      expect(shoot([q], headY, 4)).toBe(null);
      expect(shoot([q], H.height[type] * S, 4).head).toBe(true);
    }
  });
  it('el casco y los perdigones rebajan el crítico, pero siempre compensa', () => {
    const m = (type, pellets) => Z.headMul.call(null, { data: zombies[type] }, pellets);
    expect(m('caminante')).toBe(H.mul); expect(m('comisario')).toBeLessThan(m('caminante'));
    expect(m('caminante', 8)).toBe(H.pelletMul);
    for (const [k, z] of Object.entries(zombies)) if (z.hp) expect(m(k)).toBeGreaterThan(1);
    expect(weapons.pistola.damage * H.mul).toBeGreaterThanOrEqual(zombies.caminante.hp); // el primer día, un tiro en la cabeza basta
  });
  it('la vista sube y baja con topes, y nada la mueve hacia el zombi', () => {
    const P = config.firstPerson, F = FirstPerson.prototype, me = { pitch: 0, yaw: 0 };
    F.tilt.call(me, 0.3); expect(me.pitch).toBeCloseTo(0.3);
    F.tilt.call(me, 9); expect(me.pitch).toBeCloseTo(P.maxUpDeg * Math.PI / 180);
    F.tilt.call(me, -9); expect(me.pitch).toBeCloseTo(-P.maxDownDeg * Math.PI / 180);
    const q = zb(5, { pos: { x: 0.35, z: 5 } }), aim = { y: 1, set(x, y, z) { this.x = x; this.z = z; } };
    const f = Object.assign(Object.create(F), { yaw: 0.05, pitch: -0.1, viewY: EYE, eye: { x: 0, y: 0, z: 0 }, reach: () => 30 });
    f.game = { player: { position: { x: 0, z: 0 } }, build: {}, weapons: { weapon: { data: { range: 30 } } }, zombies: { raycast3: Z.raycast3, active: [q] }, aimPoint: aim, groundPoint: { set() {} } };
    f.aim();
    expect(f.target).toBe(q); expect([f.yaw, f.pitch]).toEqual([0.05, -0.1]);
    expect(Math.atan2(aim.x, aim.z)).toBeCloseTo(0.05); // el arma apunta a la mira, no al centro del zombi
  });
});

describe('Primera persona: manos y armas', () => {
  const bin = readFileSync(new URL('../src/assets/chars.bin', import.meta.url));
  const manos = parseCharacters(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)).get('manos').hi;
  const crew = () => ({ bones: { data: new Float32Array(NB * 12) }, row: () => 0, mesh: () => ({ mesh: {}, add() {} }) });
  /** Aplica la matriz de un hueso a un punto de reposo. */
  const skin = (d, bone, [x, y, z]) => [0, 1, 2].map((i) => { const w = bone * 12 + i * 4; return d[w] * x + d[w + 1] * y + d[w + 2] * z + d[w + 3]; });
  /** Vértices de una mano en el espacio del arma. */
  const verts = (id) => { const h = HANDS[id], out = []; for (let k = 0; k < manos.pos.length / 3; k++) if (manos.si[k * 4] === h.bone) out.push([0, 1, 2].map((i) => manos.pos[k * 3 + i] - h.at[i])); return out; };

  it('cada arma de mano tiene agarre: el de la izquierda existe y cae sobre el arma', () => {
    for (const id of Object.keys(WEAPON_SPECS)) {
      const { grip } = WEAPON_SPECS[id];
      if (weapons[id]?.melee) { expect(grip, id).toBeUndefined(); continue; }
      expect(HANDS[grip.hand], id).toBeTruthy();
      const b = weaponGeometry(id, true).boundingBox.clone().expandByScalar(0.01);
      expect(b.containsPoint(new THREE.Vector3(...grip.at)), id).toBe(true);
    }
  });
  it('la mano derecha rodea la empuñadura: hay dedos delante, detrás y a los dos lados', () => {
    const v = verts('pistola').filter(([, y]) => y < -0.03 && y > -0.1);
    expect(v.length).toBeGreaterThan(300);
    expect(Math.max(...v.map((p) => p[2]))).toBeGreaterThan(0.015);
    expect(Math.min(...v.map((p) => p[2]))).toBeLessThan(-0.05);
    expect(Math.max(...v.map((p) => p[0]))).toBeGreaterThan(0.02);
    expect(Math.min(...v.map((p) => p[0]))).toBeLessThan(-0.03);
  });
  it('la mano va pegada al arma en cualquier postura y el antebrazo sale de la muñeca', () => {
    const c = crew(), rig = new HandsRig(c), m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.4, 0.7, 0.3)).setPosition(-0.1, 1.4, 0.5);
    rig.space.makeRotationY(1.1).scale(new THREE.Vector3(1.16, 1.16, 1.16)).setPosition(3, 0, -7);
    rig.begin(); rig.hand('pistola', m, true, -0.26, 1.1, 0.06);
    const world = (p) => new THREE.Vector3(...p).applyMatrix4(m).applyMatrix4(rig.space).toArray(), h = HANDS.pistola, sum = (a, b) => a.map((v, i) => v + b[i]);
    for (const p of [[0, 0, 0], [0.02, -0.08, 0.03], h.wrist]) skin(c.bones.data, h.bone, sum(h.at, p)).forEach((v, i) => expect(v).toBeCloseTo(world(p)[i], 4));
    skin(c.bones.data, FOREARMS.R.bone, FOREARMS.R.at).forEach((v, i) => expect(v).toBeCloseTo(world(h.wrist)[i], 4));
    expect(skin(c.bones.data, HANDS.mango.bone, HANDS.mango.at)[1]).toBe(-50); // las que no se usan, escondidas
  });
  it('al recargar, la izquierda suelta el guardamanos, coge el cargador y vuelve', () => {
    const rig = new HandsRig(crew()), m = new THREE.Matrix4(), g = WEAPON_SPECS.fusil.grip, mag = [0, -0.15, 0.115];
    const at = (r) => [rig.place(g, m, r, 0.19, 0.98, 0.1, mag), new THREE.Vector3().setFromMatrixPosition(rig.left)];
    expect(at(null)[0]).toBe('guardamanos');
    expect(at(null)[1].toArray()).toEqual(g.at);
    const [id, p] = at({ belt: 0, mag: 1, hasMag: true });
    expect(id).toBe('vertical'); expect(p.distanceTo(new THREE.Vector3(...mag))).toBeLessThan(1e-6);
    expect(at({ belt: 0, mag: 0.1, hasMag: false })[0]).toBe('guardamanos');
  });
  it('los ángulos dan la vuelta', () => { expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI); });
});

describe('Primera persona: mirar y disparar en el móvil', () => {
  const F = FirstPerson.prototype, C = TouchControls.prototype;
  const gun = () => { const held = new Set(); return { held, lastDevice: 'touch', hold: (a) => held.add(a), release: (a) => held.delete(a) }; };
  /** Controles táctiles mínimos, con el giro acumulado en `turned`. */
  const touch = () => {
    const input = gun(), t = { turned: 0, input, looks: new Map(), sticks: new Map(), buildTouch: -1, firing: false, tilted: 0, knobR: { classList: { toggle() {} } } };
    t.game = { fp: { live: true, drag: (px, py) => { t.turned += px; t.tilted += py; } } };
    for (const k of ['startLook', 'endLook', 'syncFire', 'onMove', 'onUp']) t[k] = C[k];
    return t;
  };
  const ev = (x, ms = 0, id = 1, y = 200) => ({ pointerId: id, clientX: x, clientY: y, timeStamp: ms, preventDefault() {} });

  it('mirar no dispara; el botón de disparo, sí, y también deja mirar', () => {
    const t = touch();
    t.startLook(ev(500), { fire: false, tap: null, free: true }); t.onMove(ev(560, 16));
    expect(t.turned).toBe(60); expect(t.input.held.has('fire')).toBe(false);
    t.startLook(ev(780, 0, 2), { fire: true, tap: null, free: true }); expect(t.input.held.has('fire')).toBe(true);
    t.onMove(ev(770, 16, 2)); expect(t.turned).toBe(50);
    t.onUp(ev(770, 32, 2)); expect(t.input.held.has('fire')).toBe(false);
    expect(t.looks.size).toBe(1); // el otro dedo sigue mirando
    t.onMove(ev(560, 48, 1, 170)); expect(t.tilted).toBe(-30); // y también arriba y abajo
  });
  it('un botón actúa con un toque, pero no si el gesto era para mirar', () => {
    const t = touch(); let n = 0;
    t.startLook(ev(700), { fire: false, tap: () => n++, free: false }); t.onMove(ev(705, 16)); t.endLook(1, true);
    expect([n, t.turned]).toEqual([1, 0]);
    t.startLook(ev(700), { fire: false, tap: () => n++, free: false }); t.onMove(ev(660, 16)); t.onMove(ev(640, 32)); t.endLook(1, true);
    expect([n, t.turned]).toEqual([1, -20]);
  });
  it('un gesto rápido gira más que uno lento de la misma longitud, y la velocidad se ajusta', () => {
    const turn = (px, ms, look) => { let a = 0; F.drag.call({ target: null, sensitivity: look, turn: (r) => { a += r; }, tilt() {} }, px, 0, ms); return Math.abs(a); };
    expect(turn(40, 10, 1)).toBeGreaterThan(turn(40, 200, 1) * 1.5);
    expect(turn(40, 200, 2)).toBeCloseTo(turn(40, 200, 1) * 2);
  });
});

describe('Primera persona: zombis de cerca', () => {
  const N = config.firstPerson.closeUp;
  const setup = (list, quality = 'media') => ({
    active: list, crew: { nearId: (m) => (m === 'oficinista' ? 'oficinista+' : null) },
    game: { qualityName: quality, player: { position: { x: 0, z: 0 } }, fp: { yaw: 0 } },
  });
  const zb = (x, z, model = 'oficinista') => ({ pos: { x, z }, model, near: false, nearD: 0 });
  const pick = (s, fps = true) => { ZombieSystem.prototype.pickNear.call(s, fps); return s.active.filter((q) => q.near); };

  it('lleva el modelo detallado a los más cercanos, sin pasar del tope de la calidad', () => {
    const list = [7, 3, 5, 1, 6, 2, 4].map((d) => zb(0, d));
    for (const q of ['baja', 'media', 'alta']) {
      const got = pick(setup(list, q)).map((z) => z.pos.z).sort((a, b) => a - b);
      expect(got).toEqual([1, 2, 3, 4, 5, 6, 7].slice(0, N.count[q]));
    }
  });
  it('ni los lejanos, ni los de detrás, ni quien no tiene versión de cerca; y en la vista clásica, nadie', () => {
    const ok = zb(0, 2), s = setup([zb(0, N.distance + 1), zb(0, -4), zb(0, 3, 'jubilada'), ok]);
    expect(pick(s)).toEqual([ok]);
    expect(pick(s, false)).toEqual([]);
  });
  it('en el límite no va y viene: quien ya lo lleva lo conserva un poco más lejos', () => {
    const q = zb(0, N.distance * 1.1), s = setup([q]);
    expect(pick(s)).toEqual([]);
    q.near = true;
    expect(pick(s)).toEqual([q]);
  });
  it('el archivo de cerca comparte esqueleto y tiene mucho más detalle que el normal', () => {
    const load = (f) => { const b = readFileSync(f); return parseCharacters(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
    const tri = (c) => c.hi.idx.length / 3;
    const near = load('src/assets/chars-cerca.bin').get('oficinista+'), far = load('src/assets/chars.bin').get('oficinista');
    expect(near.rig).toEqual(far.rig);
    expect(near.joints).toEqual(far.joints);
    expect(tri(near)).toBeGreaterThan(tri(far) * 2.5);
    expect(tri(near)).toBeLessThan(30000); // el tope que se paga por cada uno de los cercanos
  });
});

describe('Primera persona: impacto de las balas', () => {
  const fire = (hits) => {
    const out = [], shakes = [], anim = [];
    const f = Object.assign(Object.create(FirstPerson.prototype), {
      pitch: 0, marked: 0, viewY: config.firstPerson.eyeHeight, eye: { x: 0, z: 0 }, mark: { classList: { toggle: (c, on) => { if (c === 'kill') anim.push(on); } }, animate() {} },
      game: { player: { position: { x: 0, z: 0 } }, effects: { fleshHit: (...a) => out.push(a), shake: (v) => shakes.push(v) } },
    });
    for (const [d, killed] of hits) f.onHit({ scale: 1 }, d, 0, 1, 0, killed);
    f.flushMark(); f.flushMark();
    return { out, shakes, anim };
  };
  it('sale en la piel, por delante del cuerpo y a la altura a la que se apunta', () => {
    const [x, y, z] = fire([[2.6, false]]).out[0];
    expect(x).toBe(0); expect(z).toBeCloseTo(2.6);
    expect(y).toBeGreaterThan(1.5); expect(y).toBeLessThan(1.8);
  });
  it('el aviso de crítico sale solo si alguna bala dio en la cabeza, y una vez por disparo', () => {
    const run = (heads) => {
      let crit = 0; const sounds = [];
      const f = Object.assign(Object.create(FirstPerson.prototype), {
        pitch: 0, viewY: 1.7, eye: { x: 0, z: 0 }, mark: { classList: { toggle() {} } }, crit: { animate() { crit++; } },
        game: { effects: { fleshHit() {}, shake() {} }, bus: { emit: (e) => sounds.push(e) } },
      });
      for (const h of heads) f.onHit({ scale: 1 }, 3, 0, 1, 0, false, 1.5, h);
      f.flushMark(); f.flushMark();
      return [crit, sounds.length];
    };
    expect(run([false, false])).toEqual([0, 0]);
    expect(run([true, false, true])).toEqual([1, 1]);
  });
  it('varios perdigones marcan un solo acierto; si uno abate, es el rojo y hay sacudida', () => {
    expect(fire([[3, false], [3, false], [3, false]]).anim).toEqual([false]);
    const k = fire([[3, false], [3, true], [3, false]]);
    expect(k.anim).toEqual([true]); expect(k.shakes).toHaveLength(1);
  });
});

describe('Primera persona: linterna', () => {
  it('alumbra el suelo mucho más que la altura de la cara, para no quemar a quien se acerca', () => {
    const F = config.firstPerson.flashlight, t = cookieTexture(F.dipped).image, at = (y) => t.data[(Math.round(y) * t.width + t.width / 2) * 4];
    expect(at(t.height * 0.25)).toBeGreaterThan(at(t.height * 0.55) * 3); // la fila 0 de la textura es la de abajo
    expect(at(t.height * 0.55)).toBeGreaterThan(0);
    expect(at(0)).toBeLessThan(16); // borde suave
  });
});
