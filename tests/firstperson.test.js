import { describe, it, expect } from 'vitest';
import config from '../src/data/config.json';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import weapons from '../src/data/weapons.json';
import { viewToWorld, pickTarget, wrapAngle } from '../src/render/FirstPerson.js';
import { HANDS, FOREARMS } from '../src/render/gfx/HandsData.js';
import { HandsRig } from '../src/render/gfx/HandsRig.js';
import { NB, parseCharacters } from '../src/render/gfx/Characters.js';
import { WEAPON_SPECS, weaponGeometry } from '../src/render/WeaponModels.js';

const near = (o, x, y) => { expect(o.x).toBeCloseTo(x); expect(o.y).toBeCloseTo(y); };
const zombie = (x, z, o = {}) => ({ state: 0, pos: { x, z }, radius: 0.4, ...o });
const all = () => true;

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

describe('Primera persona: a quién se apunta', () => {
  const angle = config.firstPerson.assistAngleDeg * Math.PI / 180;
  it('elige al más centrado, no al más cercano', () => {
    const a = zombie(1.2, -2), b = zombie(0, -8);
    expect(pickTarget([a, b], 0, 0, Math.PI, 12, angle, all).z).toBe(b);
  });
  it('en la misma línea, el de delante', () => {
    const far = zombie(0, -8), close = zombie(0, -3);
    expect(pickTarget([far, close], 0, 0, Math.PI, 12, angle, all).z).toBe(close);
    expect(pickTarget([close, far], 0, 0, Math.PI, 12, angle, all).z).toBe(close);
  });
  it('ignora a los de la espalda, los lejanos, los caídos y los tapados por un muro', () => {
    expect(pickTarget([zombie(0, 3)], 0, 0, Math.PI, 12, angle, all)).toBeNull();
    expect(pickTarget([zombie(0, -13)], 0, 0, Math.PI, 12, angle, all)).toBeNull();
    expect(pickTarget([zombie(0, -3, { state: 1 })], 0, 0, Math.PI, 12, angle, all)).toBeNull();
    expect(pickTarget([zombie(0, -3)], 0, 0, Math.PI, 12, angle, () => false)).toBeNull();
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
