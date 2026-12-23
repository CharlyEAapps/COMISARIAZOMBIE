import { describe, it, expect } from 'vitest';
import config from '../src/data/config.json';
import { viewToWorld, pickTarget, armTriangles, wrapAngle } from '../src/render/FirstPerson.js';
import { BONE as B } from '../src/render/gfx/RigData.js';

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

describe('Primera persona: brazos', () => {
  it('solo quedan los triángulos cuyos tres vértices mueve un hueso del brazo', () => {
    const bones = [B.haR, B.faR, B.uaR, B.chest, B.haL, B.faL];
    const si = new Uint8Array(24), sw = new Uint8Array(24);
    bones.forEach((b, v) => { si[v * 4] = B.head; si[v * 4 + 1] = b; sw[v * 4] = 40; sw[v * 4 + 1] = 215; });
    expect([...armTriangles({ idx: [0, 1, 2, 2, 3, 0, 4, 5, 4], si, sw })]).toEqual([0, 1, 2, 4, 5, 4]);
  });
  it('los ángulos dan la vuelta', () => { expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI); });
});
