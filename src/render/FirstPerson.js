import * as THREE from 'three';
import config from '../data/config.json';
import { raycastGrid } from '../systems/Physics.js';

// Vista en primera persona (opcional, se elige en el menú). Comparte toda la lógica con la vista
// clásica: aquí solo se decide hacia dónde se mira, dónde va la cámara y a qué se apunta.
//  - Se gira solo a los lados; la altura del disparo la pone el juego (y baja la mirada hacia lo
//    que está cerca y a ras de suelo).
//  - El arma se mueve con las animaciones de Carlos (PlayerRig), pero las manos son otras, esculpidas
//    sobre cada empuñadura (HandsRig). La sombra sigue siendo la del cuerpo entero.
//  - El interior estrena techo, que en la vista clásica no existe.
const P = config.firstPerson, RAD = Math.PI / 180;
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Movimiento de pantalla (x derecha, y atrás) → mundo, mirando hacia `yaw` (0 = +Z). */
export function viewToWorld(x, y, yaw, out) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const wx = -c * x - s * y, wz = s * x - c * y;
  out.x = wx; out.y = wz;
  return out;
}

/**
 * Zombi al que va el disparo: el más centrado dentro del ángulo de ayuda (contando su anchura) y a
 * la vista. `seen(z, d)` comprueba que no haya un muro en medio.
 */
export function pickTarget(list, px, pz, yaw, range, angle, seen) {
  let best = null, bestOff = angle;
  for (const z of list) {
    if (z.state !== 0) continue;
    const dx = z.pos.x - px, dz = z.pos.z - pz, d = Math.hypot(dx, dz);
    if (d > range || d < 1e-3) continue;
    const off = Math.max(0, Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw)) - Math.atan2(z.radius, d));
    // A igual puntería (dos en el centro), el de delante tapa al de detrás.
    if ((off < bestOff || (off === bestOff && best && d < best.d)) && seen(z, d)) { bestOff = off; best = { z, d, off }; }
  }
  return best;
}

export class FirstPerson {
  constructor(game) {
    this.game = game;
    this.enabled = game.meta.settings.view === 'fps';
    this.applied = false;
    this.yaw = P.startYawDeg * RAD;
    this.pitch = 0;
    this.eye = new THREE.Vector3();
    this.target = null;      // zombi en la mira
    this.onTarget = 0;       // segundos con alguien en la mira
    this.autoFire = false;
    this.turning = 0;        // media vuelta pendiente (radianes)
    this.padTurn = 0;        // joystick derecho del mando
    this.eyeY = P.eyeHeight / config.world.characterScale; // en el espacio del personaje
    this.hold = P.hold; this.elbow = P.elbow; this.sprint = P.sprintPose; this.reload = P.reloadPose; this.swing = P.swing;
    this._t = new THREE.Vector3();
    this._seen = (z, d) => raycastGrid(game.grid, this.px, this.pz, (z.pos.x - this.px) / d, (z.pos.z - this.pz) / d, d, game.weapons.shotBlocked) >= d - z.radius;
    this._tall = (i, j) => (game.grid.tiles[game.grid.chars[game.grid.index(i, j)]]?.height ?? 0) > P.eyeHeight;
    this.cross = document.createElement('div');
    this.cross.className = 'fp-cross';
    this.mark = document.createElement('div');
    this.mark.className = 'fp-hit';
    game.uiRoot.prepend(this.cross, this.mark);
    // Con el ratón capturado, Esc lo suelta sin avisar al juego: eso es pausar.
    this._lock = () => {
      const on = !!document.pointerLockElement;
      if (this.locked && !on && !this.releasing && this.active && game.state === 'playing') game.pause();
      this.locked = on; this.releasing = false;
    };
    this._click = () => { if (this.live && !this.locked && !game.input.analog) this.capture(); };
    document.addEventListener('pointerlockchange', this._lock);
    game.canvas.addEventListener('mousedown', this._click);
    this._off = game.bus.on('run:start', () => { this.yaw = P.startYawDeg * RAD; this.pitch = this.turning = 0; this.eye.copy(game.player.position); this.hint(); });
  }

  /** ¿Se ve la partida en primera persona? (en el menú principal se queda la vista clásica) */
  get active() { return this.enabled && this.game.state !== 'menu'; }
  /** …y además se está jugando, sin plano ni tienda delante. */
  get live() { return this.active && this.game.state === 'playing' && !this.game.build.planning && !this.game.shop.open; }

  setEnabled(on) {
    this.enabled = on;
    this.game.meta.setSetting('view', on ? 'fps' : 'clasica');
  }

  /** La primera vez en el móvil, cómo se mira y se dispara. */
  hint() {
    const { game } = this, s = game.meta.settings;
    if (!this.enabled || s.fpHint || game.input.lastDevice !== 'touch') return;
    game.meta.setSetting('fpHint', true);
    game.hud?.toast(`👆 Desliza el pulgar derecho para mirar. ${this.auto ? 'Con un zombi en la mira, dispara solo' : 'Dispara con los botones amarillos'} (se cambia en Opciones)`, P.hintSeconds);
  }

  capture() {
    try { this.game.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* sin captura también se juega */ }
  }

  release() {
    if (!this.locked) return;
    this.releasing = true;
    document.exitPointerLock?.();
  }

  // ------------------------------------------------------------------ mirar
  turn(rad) { this.yaw = wrapAngle(this.yaw + rad); }

  /**
   * Arrastre del dedo (px en `ms`). Despacio es preciso y rápido gira más, para darse la vuelta con
   * un gesto. Con alguien en la mira va más lento: cuesta menos seguirlo.
   */
  drag(px, ms) {
    const [v0, v1] = P.touchAccelPxPerMs, k = Math.min(1, Math.max(0, (Math.abs(px) / Math.max(ms || 16, 4) - v0) / (v1 - v0)));
    this.turn(-px * P.touchDegPerPx * RAD * this.sensitivity * (1 + (P.touchAccelMax - 1) * k) * (this.target ? P.targetFriction + (1 - P.targetFriction) * k : 1));
  }

  /** Ajustes del jugador: velocidad de giro y disparo automático (solo táctil). */
  get sensitivity() { return this.game.meta.settings.look ?? 1; }
  get auto() { return this.game.meta.settings.fpFire !== 'manual'; }

  halfTurn() { if (!this.turning) this.turning = Math.PI; }

  /** Al principio de cada fotograma: giros y movimiento relativo a la mirada. */
  sample(dt) {
    const { game } = this, { input } = game;
    this.sync();
    this.dt = dt;
    const look = input.look; input.look = 0;
    if (!this.live) { if (this.active && (game.state !== 'playing' || game.shop.open || game.build.planning)) this.release(); return; }
    if (look) this.turn(-look * P.mouseDegPerPx * RAD);
    if (this.padTurn) this.turn(-this.padTurn * P.padDegPerSecond * RAD * dt * (this.target ? P.targetFriction : 1));
    if (this.turning > 0) { const a = Math.min(this.turning, (Math.PI / P.halfTurnSeconds) * dt); this.turn(a); this.turning -= a; if (this.turning < 1e-4) this.turning = 0; }
    viewToWorld(input.move.x, input.move.y, this.yaw, input.move);
  }

  /** Punto de apuntado: el zombi en la mira o, si no hay, lo que quede al frente. */
  aim(range) {
    const { game } = this, p = game.player.position;
    this.px = p.x; this.pz = p.z;
    const hit = game.build.active ? null : pickTarget(game.zombies.active, p.x, p.z, this.yaw, range, P.assistAngleDeg * RAD, this._seen);
    this.target = hit?.z ?? null;
    this.targetDist = hit?.d ?? 0;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    // Disparo automático: el zombi centrado, a tiro y un instante en la mira (no al barrer la vista).
    const on = !!hit && this.live && this.auto && game.input.lastDevice === 'touch' && game.player.alive && hit.off <= P.autoFire.angleDeg * RAD && hit.d <= Math.min(range, P.autoFire.range);
    this.onTarget = on ? this.onTarget + (this.dt || 0) : 0;
    this.autoFire = on && this.onTarget >= P.autoFire.delay;
    game.touch?.syncFire();
    if (hit) game.aimPoint.set(hit.z.pos.x, game.aimPoint.y, hit.z.pos.z);
    else game.aimPoint.set(p.x + s * P.aimDistance, game.aimPoint.y, p.z + c * P.aimDistance);
    // La obra de noche se hace en la casilla de delante.
    game.groundPoint.set(p.x + s * P.buildDistance, 0, p.z + c * P.buildDistance);
  }

  /** Altura a la que la mira toca algo que está a `d` metros. */
  hitHeight(d, scale = 1) { return Math.min(1.7 * scale, Math.max(0.2, P.eyeHeight + Math.tan(this.pitch) * d)); }

  /**
   * Un golpe o una bala acaba de dar a un zombi a `d` metros: se ve en su piel (no en el centro del
   * cuerpo, que desde los ojos queda tapado) y lo confirman la mira y una sacudida al abatirlo.
   */
  onHit(zb, d, dx, dz, color, killed) {
    const { effects } = this.game, p = this.game.player.position;
    effects.fleshHit(p.x + dx * d, this.hitHeight(d, zb.scale) + (Math.random() - 0.5) * 0.12, p.z + dz * d, dx, dz, color, killed, this.hits = (this.hits ?? 0) + 1);
    if (killed) effects.shake(P.hit.kick);
    this.marked = killed ? 2 : Math.max(this.marked ?? 0, 1);
  }

  /** La aspa de acierto, una por disparo aunque den varios perdigones. */
  flushMark() {
    const k = this.marked; if (!k) return;
    this.marked = this.hits = 0;
    this.mark.classList.toggle('kill', k > 1);
    this.mark.animate?.([{ opacity: 1, transform: `scale(${k > 1 ? 1.7 : 1.35})` }, { opacity: 1, transform: 'scale(1)', offset: 0.35 }, { opacity: 0, transform: 'scale(1)' }], { duration: (k > 1 ? P.hit.killMarker : P.hit.marker) * 1000, easing: 'ease-out' });
  }

  /** ¿Se ve desde aquí un punto del suelo? (los avisos «!» no atraviesan paredes) */
  sees(x, z) {
    const { grid, player } = this.game, p = player.position, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    return d < P.markerRange && (d < 1 || raycastGrid(grid, p.x, p.z, dx / d, dz / d, d, this._tall) >= d - 1);
  }

  // ------------------------------------------------------------------ cámara
  /** Entra o sale de la vista cuando toca (menú, opciones, plano de obra). */
  sync() {
    const { game } = this, on = this.active;
    if (on !== this.applied) {
      this.applied = on;
      game.uiRoot.classList.toggle('fps', on);
      const rig = game.cameraRig;
      rig.lens = on ? P : null;
      rig.applyFov();
      if (on) this.eye.copy(game.player.position); else { this.release(); this.target = null; this.autoFire = false; game.touch?.syncFire(); rig.snap(game.player.position); }
    }
    const inside = on && !game.build.planning; // el plano se mira desde arriba: sin techo
    if (on && !this.nearAsked) { this.nearAsked = true; game.crew?.loadNear?.(); }
    this.showArms(inside && game.player.alive);
    if (inside && !this.ceiling) this.buildCeiling();
    if (this.ceiling) this.ceiling.visible = inside;
  }

  /** Se ven las manos y el arma de cerca, o el cuerpo entero. */
  showArms(arms) {
    if (arms === this.arms) return;
    this.arms = arms;
    this.game.crew?.mesh('carlos').shadowOnly(arms);
    this.game.player.setCloseUp(arms);
  }

  /** Antes de dibujar a Carlos: los ojos siguen al cuerpo (suaviza el paso fijo de la lógica). */
  follow(dt) {
    if (!this.applied) return;
    this.eye.lerp(this.game.player.position, 1 - Math.exp(-P.followSharpness * dt));
  }

  /** Coloca la cámara en los ojos. */
  update(dt) {
    const { game } = this, p = game.player, cam = game.cameraRig.camera;
    game.cameraRig.focus.copy(this.eye);
    let want = P.pitchDeg * RAD, y = P.eyeHeight, roll = 0;
    if (this.target) {
      const h = P.targetHeight[this.target.type] ?? P.targetHeight.default;
      want = Math.max(-P.maxDownDeg * RAD, Math.min(want, Math.atan2(h - P.eyeHeight, Math.max(0.6, this.targetDist))));
    }
    this.pitch += (want - this.pitch) * (1 - Math.exp(-P.pitchSharpness * dt));
    if (p.alive) {
      const k = Math.min(1, p.velocity.length() / p.data.speed);
      y += Math.cos(p.walkPhase * 2) * P.bob * k * game.effects.shakeMul;
    } else {
      const k = Math.min(1, p.deathTime / P.fallSeconds), e = k * k;
      y += (P.fallHeight - y) * e; roll = P.fallRollDeg * RAD * e;
    }
    cam.position.set(this.eye.x, y, this.eye.z);
    const c = Math.cos(this.pitch);
    cam.lookAt(this._t.set(this.eye.x + Math.sin(this.yaw) * c, y + Math.sin(this.pitch), this.eye.z + Math.cos(this.yaw) * c));
    if (roll) cam.rotateZ(roll);
    cam.updateMatrixWorld();
    this.flushMark();
    const hot = !!this.target;
    if (hot !== this.hot) { this.hot = hot; this.cross.classList.toggle('on', hot); }
  }

  /** Techo de placas sobre las casillas de interior: una sola malla, visible solo desde dentro. */
  buildCeiling() {
    const { grid, audio } = this.game, inside = audio.inside, pos = [], cs = grid.cellSize, y = P.ceilingHeight;
    for (let j = 0; j < grid.h; j++) for (let i = 0; i < grid.w; i++) {
      if (!inside[grid.index(i, j)]) continue;
      let n = i; while (n + 1 < grid.w && inside[grid.index(n + 1, j)]) n++;
      // Media casilla más por cada lado: llega hasta el eje de los muros.
      const x0 = grid.originX + (i - 0.5) * cs, x1 = grid.originX + (n + 1.5) * cs, z0 = grid.originZ + (j - 0.5) * cs, z1 = grid.originZ + (j + 1.5) * cs;
      pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1);
      i = n;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? -1 : 0)), 3));
    const mat = new THREE.MeshStandardMaterial({ color: P.ceilingColor, roughness: 0.95, side: THREE.DoubleSide });
    // Placas de 60 × 120 con su perfil, dibujadas en el propio material.
    mat.userData.fx = { grime: 0.6, foot: 0, wet: 0, pre: `{ vec2 t = abs(fract(wPos.xz / vec2(1.2, .6)) - .5) * vec2(1.2, .6); float g = min(.6 - t.x, .3 - t.y); diffuseColor.rgb *= mix(.55, 1., smoothstep(.008, .02, g)); }`, key: 'techo' };
    this.ceiling = new THREE.Mesh(geo, mat);
    this.ceiling.name = 'techo';
    this.ceiling.matrixAutoUpdate = false;
    this.game.scene.add(this.ceiling);
  }

  dispose() {
    this._off?.();
    document.removeEventListener('pointerlockchange', this._lock);
    this.game.canvas.removeEventListener('mousedown', this._click);
    this.cross.remove(); this.mark.remove();
    if (this.ceiling) { this.ceiling.geometry.dispose(); this.ceiling.material.dispose(); this.ceiling.removeFromParent(); }
  }
}
