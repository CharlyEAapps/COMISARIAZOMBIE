import { BoneTexture, characterMaterial, characterDepthMaterial, CharacterMesh, character, hasCharacter, loadCharacters, installShadowLod, NB } from './Characters.js';
import nearUrl from '../../assets/chars-cerca.bin?url';
import { makeRig, frames, solve } from './Rig.js';

// Reparto en escena: una textura de huesos y un material para todos los personajes. Cada quien
// tiene una fila fija (los zombis, su id del pool; Carlos, Luigi, el concejal… filas extra).
const EXTRA = 9;
const NEAR = '+'; // sufijo de los modelos para ver de cerca (tools/characters/cerca.mjs)
const alwaysHi = (id) => id === 'carlos' || id === 'manos' || id.endsWith(NEAR); // siempre con todo el detalle

export class Crew {
  constructor(scene, renderer, maxZombies) {
    this.scene = scene;
    this.rows = maxZombies + EXTRA;
    this.nextRow = maxZombies;
    this.bones = new BoneTexture(this.rows);
    const u = this.uniforms = { uBones: { value: this.bones.tex } };
    this.material = characterMaterial(u);
    this.depth = characterDepthMaterial(u);
    this.meshes = new Map();
    this.rigs = new Map();
    this.nearIds = new Map();
    this.lod = false;
    if (renderer) installShadowLod(renderer, scene);
  }

  /** Reserva una fila para un personaje único. */
  row() { return this.freed?.pop() ?? (this.nextRow < this.rows ? this.nextRow++ : this.rows - 1); }
  freeRow(r) { (this.freed ??= []).push(r); }

  rig(id) {
    let r = this.rigs.get(id);
    if (!r) { const c = character(id); this.rigs.set(id, r = makeRig(c.joints, c.rig, c)); }
    return r;
  }

  mesh(id) {
    let m = this.meshes.get(id);
    if (!m) {
      m = new CharacterMesh(id, this.rows, this.uniforms, id.endsWith(NEAR) ? (this.nearMaterial ??= characterMaterial(this.uniforms, true)) : this.material, this.depth);
      this.meshes.set(id, m);
      installShadowLod.list.add(m);
      this.scene.add(m.mesh);
      if (this.lod && !alwaysHi(id)) m.setLod(true);
    }
    return m;
  }

  /** Descarga los modelos de cerca la primera vez que hacen falta (solo en primera persona). */
  loadNear() {
    this.nearLoad ??= loadCharacters(nearUrl).catch(() => { this.nearLoad = null; }); // sin conexión: se sigue con los normales
    return this.nearLoad;
  }

  /** Id de la versión de cerca de un personaje, si la tiene y ya está cargada. */
  nearId(id) {
    let n = this.nearIds.get(id);
    if (!n) this.nearIds.set(id, n = id + NEAR);
    return hasCharacter(n) ? n : null;
  }

  begin() { for (const m of this.meshes.values()) m.begin(); }

  /** Calcula la pose y añade la instancia a su malla. */
  draw(id, row, pose, skin, shirt, pants, flash = 0, burn = 0, gone = 0, seed = 0, near = false) {
    solve(this.rig(id), pose, this.bones.data, row * NB * 12);
    this.mesh(near ? this.nearId(id) : id).add(row, skin, shirt, pants, flash, burn, gone, seed);
  }

  end() {
    for (const m of this.meshes.values()) m.end();
    this.bones.flush();
  }

  /** Malla ligera para todos (hordas grandes o calidad baja). */
  setLod(lo) {
    if (lo === this.lod) return;
    this.lod = lo;
    for (const [id, m] of this.meshes) if (!alwaysHi(id)) m.setLod(lo);
  }

  dispose() {
    for (const m of this.meshes.values()) { installShadowLod.list.delete(m); m.dispose(); }
    this.meshes.clear();
    this.material.dispose(); this.nearMaterial?.dispose(); this.depth.dispose(); this.bones.dispose();
  }
}
export { frames };
