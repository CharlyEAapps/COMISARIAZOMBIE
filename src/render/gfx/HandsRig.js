import * as THREE from 'three';
import { HANDS, FOREARMS } from './HandsData.js';
import { NB } from './Characters.js';

// Manos de primera persona. Cada mano está esculpida cerrada sobre el arma, así que su hueso lleva
// la MISMA matriz que el arma: no puede separarse ni al recargar ni al retroceder. Los antebrazos
// salen de la muñeca hacia un codo fijo bajo la vista.
const ALL = [...Object.values(HANDS), ...Object.values(FOREARMS)].map((h) => h.bone);
const ONE = new THREE.Vector3(1, 1, 1), WHITE = new THREE.Color(1, 1, 1);

export class HandsRig {
  constructor(crew) {
    this.crew = crew;
    this.row = crew.row();
    crew.mesh('manos').mesh.castShadow = false; // la sombra ya la da el cuerpo entero
    this.space = new THREE.Matrix4();           // espacio del personaje → mundo
    this.left = new THREE.Matrix4();            // mano izquierda, en el espacio del personaje
    this._m = new THREE.Matrix4(); this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._z = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._r = new THREE.Quaternion();
  }

  /** Empieza el fotograma con todo escondido (matrices nulas bajo el suelo). */
  begin() {
    const out = this.crew.bones.data, at = this.row * NB * 12;
    for (const b of ALL) { const w = at + b * 12; out.fill(0, w, w + 12); out[w + 7] = -50; }
  }

  /** Lleva `m` (espacio del personaje) al hueso `bone`, esculpido alrededor de `rest`. */
  put(bone, rest, m) {
    const e = this._m.multiplyMatrices(this.space, m).elements, out = this.crew.bones.data, w = (this.row * NB + bone) * 12;
    for (let i = 0; i < 3; i++) {
      out[w + i * 4] = e[i]; out[w + i * 4 + 1] = e[4 + i]; out[w + i * 4 + 2] = e[8 + i];
      out[w + i * 4 + 3] = e[12 + i] - (e[i] * rest[0] + e[4 + i] * rest[1] + e[8 + i] * rest[2]);
    }
  }

  /** Mano `id` con el arma en `m` y su antebrazo hacia el codo (x, y, z). */
  hand(id, m, right, x, y, z) {
    const h = HANDS[id], f = right ? FOREARMS.R : FOREARMS.L, W = this._a.fromArray(h.wrist).applyMatrix4(m), { _x: X, _y: Y, _z: Z } = this;
    this.put(h.bone, h.at, m);
    Z.set(W.x - x, W.y - y, W.z - z).normalize();
    X.setFromMatrixColumn(m, 1).cross(Z).normalize(); Y.crossVectors(Z, X);
    this._f ??= new THREE.Matrix4();
    this.put(f.bone, f.at, this._f.makeBasis(X, Y, Z).setPosition(W));
  }

  /**
   * Mano izquierda: del agarre (`grip` = { hand, at, w } en el arma `m`) al cinturón y al cargador
   * según las fases de la recarga. Devuelve qué mano toca.
   */
  place(grip, m, reload, beltX, beltY, beltZ, mag) {
    const L = this.left, p = this._b, q = this._q, s = this._s;
    L.copy(m); if (grip) L.multiply(this._m.makeTranslation(grip.at[0], grip.at[1], grip.at[2]));
    L.decompose(p, q, s);
    let id = grip?.hand ?? 'vertical';
    if (reload) {
      const r = this._r.setFromRotationMatrix(m), c = this._c;
      p.lerp(c.set(beltX, beltY, beltZ), Math.min(1, Math.max(0, reload.belt)));
      p.lerp(c.fromArray(mag).applyMatrix4(m), Math.min(1, Math.max(0, reload.mag)));
      q.slerp(r, reload.mag);
      if (reload.hasMag || reload.mag > 0.5) id = 'vertical';
    }
    L.compose(p, q, ONE);
    if (id === grip?.hand && grip.w) L.scale(s.set(grip.w / 0.035, 1, 1)); // guardamanos más estrecho
    return id;
  }

  end() { this.crew.mesh('manos').add(this.row, WHITE, WHITE, WHITE, 0, 0, 0, 2); }
}
