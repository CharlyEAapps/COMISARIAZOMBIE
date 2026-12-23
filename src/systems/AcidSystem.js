import * as THREE from 'three';
import { SCENARIO_DATA } from '../core/Scenario.js';
import { raycastGrid } from './Physics.js';
import { worldUniforms } from '../render/gfx/WorldShading.js';

/** Charco de ácido: borde irregular, burbujas que revientan y filo luminoso. */
function acidMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: worldUniforms, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vU; varying vec2 vW; void main() { vU = position.xz / 1.15; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec2 vU; varying vec2 vW; uniform sampler2D uNoiseT; uniform float uTimeW;
      void main() { float n = texture2D(uNoiseT, vW * .55).r, m = texture2D(uNoiseT, vW * .9 + vec2(uTimeW * .05, -uTimeW * .04)).a, r = length(vU) + (n - .5) * .45;
        float a = smoothstep(1., .88, r); if (a < .01) discard; float rim = smoothstep(.55, .93, r);
        vec2 g = vW * 5.5, c = floor(g); float b = 0.; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 q = c + vec2(i, j); vec3 h = fract(sin(vec3(dot(q, vec2(127.1, 311.7)), dot(q, vec2(269.5, 183.3)), dot(q, vec2(419.2, 371.9)))) * 43758.5); float t = fract(uTimeW * .55 + h.z * 7.), R = .32 * t; float d = length(g - q - h.xy); b += smoothstep(.06, 0., abs(d - R)) * (1. - t); }
        vec3 col = mix(${vec(LOOK.dark)}, ${vec(LOOK.light)}, m * .8 + rim * .5) * (.30 + rim * .55) + ${vec(LOOK.bubble)} * b * .40; gl_FragColor = vec4(col, a * (.62 + rim * .3)); }`,
  });
}
const MAX_BLOBS = 32;
const MAX_PUDDLES = 24;
/** Colores del proyectil y del charco (los pone cada escenario en zombies._look.acid). */
const LOOK = SCENARIO_DATA.zombies._look.acid;
const BLOB_COLOR = Number(LOOK.blob);
const vec = (c) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;

// Ácido de los escupidores: proyectiles en arco que dejan un charco temporal. El charco
// quema al jugador que lo pisa y corroe las construcciones de su celda.
export class AcidSystem {
  constructor(game) {
    this.game = game;
    this.blobs = Array.from({ length: MAX_BLOBS }, () => ({ active: false }));
    this.puddles = Array.from({ length: MAX_PUDDLES }, () => ({ active: false }));
    this.shotBlocked = (i, j) => game.grid.isShotBlocked(i, j);

    this.blobMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.17, 2),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(BLOB_COLOR).multiplyScalar(2.2) }),
      MAX_BLOBS,
    );
    this.puddleMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2),
      acidMaterial(),
      MAX_PUDDLES,
    );
    for (const m of [this.blobMesh, this.puddleMesh]) {
      m.count = 0;
      m.frustumCulled = false;
      game.scene.add(m);
    }
    this.puddleMesh.renderOrder = 2;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
  }

  reset() {
    for (const b of this.blobs) b.active = false;
    for (const p of this.puddles) p.active = false;
  }

  /**
   * Lanza un proyectil de ácido de (x0,z0) a (x1,z1). Pasa por encima de lo bajo y se para
   * antes del primer obstáculo alto (muros, barricadas, puertas cerradas).
   */
  launch(x0, z0, x1, z1, sp, height) {
    const b = this.blobs.find((o) => !o.active);
    if (!b) return;
    let dx = x1 - x0, dz = z1 - z0;
    let dist = Math.hypot(dx, dz);
    if (dist < 1e-3) return;
    dx /= dist; dz /= dist;
    const wall = raycastGrid(this.game.grid, x0, z0, dx, dz, dist, this.shotBlocked);
    if (wall < dist) dist = Math.max(0, wall - sp.wallMargin);
    Object.assign(b, {
      active: true, x0, z0, x1: x0 + dx * dist, z1: z0 + dz * dist, t: 0,
      flight: Math.max(sp.minFlight, dist / sp.speed), h0: height, x: x0, y: height, z: z0, sp,
    });
    this.game.bus.emit('acid:spit', { x: x0, z: z0 });
  }

  splash(b) {
    const { game } = this;
    const sp = b.sp;
    const p = this.puddles.find((o) => !o.active) ?? this.puddles.reduce((a, o) => (o.timer < a.timer ? o : a));
    Object.assign(p, { active: true, x: b.x1, z: b.z1, r: sp.puddleRadius, timer: sp.puddleTime, life: sp.puddleTime, sp, acc: 0 });
    game.effects.burst(b.x1, 0.2, b.z1, 12, BLOB_COLOR, { speed: 2.5, up: 2.5, size: 0.08, life: 0.6 });
    game.bus.emit('acid:splash', { x: b.x1, z: b.z1 });
    const pl = game.player;
    if (Math.hypot(pl.position.x - b.x1, pl.position.z - b.z1) < sp.puddleRadius + pl.radius) pl.damage(sp.impactDamage);
  }

  update(dt) {
    const { game } = this;
    for (const b of this.blobs) {
      if (!b.active) continue;
      b.t += dt;
      const k = Math.min(1, b.t / b.flight);
      b.x = b.x0 + (b.x1 - b.x0) * k;
      b.z = b.z0 + (b.z1 - b.z0) * k;
      b.y = b.h0 * (1 - k) + Math.sin(k * Math.PI) * b.sp.arcHeight;
      if (k >= 1) {
        b.active = false;
        this.splash(b);
      }
    }
    const { player, grid, build } = game;
    for (const p of this.puddles) {
      if (!p.active) continue;
      p.timer -= dt;
      if (p.timer <= 0) { p.active = false; continue; }
      // El daño se aplica a golpes (sin destello constante).
      const sp = p.sp, TICK = sp.damageTick;
      p.acc += dt;
      if (p.acc < TICK) continue;
      p.acc -= TICK;
      const r = this.radiusOf(p);
      if (player.alive && Math.hypot(player.position.x - p.x, player.position.z - p.z) < r + player.radius * sp.footprint) {
        player.damage(sp.puddleDps * TICK);
      }
      // Corroe lo construido en su celda y en las vecinas que toca.
      const i0 = grid.cellX(p.x - r), i1 = grid.cellX(p.x + r);
      const j0 = grid.cellZ(p.z - r), j1 = grid.cellZ(p.z + r);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (!grid.inBounds(i, j)) continue;
        const k = grid.index(i, j);
        const s = build.structures.get(k);
        if (!s || s.def.kind === 'trampa') continue;
        const [x0, z0, x1, z1] = grid.cellBox(i, j);
        const cx = Math.max(x0, Math.min(p.x, x1)), cz = Math.max(z0, Math.min(p.z, z1));
        if (Math.hypot(cx - p.x, cz - p.z) < r) build.damageCell(k, sp.structureDps * TICK / s.n, true);
      }
    }
  }

  /** Radio actual de un charco: encoge al secarse. */
  radiusOf(p) {
    return p.r * Math.min(1, p.timer / (p.life * p.sp.shrinkFrom));
  }

  render(time) {
    const { _m, _q, _p, _s } = this;
    let n = 0;
    for (const b of this.blobs) {
      if (!b.active) continue;
      _p.set(b.x, b.y, b.z);
      _s.setScalar(1);
      _m.compose(_p, _q, _s);
      this.blobMesh.setMatrixAt(n++, _m);
    }
    this.blobMesh.count = n;
    this.blobMesh.instanceMatrix.needsUpdate = true;
    n = 0;
    for (const p of this.puddles) {
      if (!p.active) continue;
      const r = this.radiusOf(p) * (1 + 0.04 * Math.sin(time * 6 + p.x));
      _p.set(p.x, 0.03 + n * 0.001, p.z);
      _s.set(r, 1, r);
      _m.compose(_p, _q, _s);
      this.puddleMesh.setMatrixAt(n++, _m);
    }
    this.puddleMesh.count = n;
    this.puddleMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const m of [this.blobMesh, this.puddleMesh]) {
      this.game.scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
