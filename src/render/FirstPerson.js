import * as THREE from 'three';
import config from '../data/config.json';
import { raycastGrid } from '../systems/Physics.js';

// Vista en primera persona (opcional, se elige en el menú). Comparte toda la lógica con la vista
// clásica: aquí solo se decide hacia dónde se mira, dónde va la cámara y a qué se apunta.
//  - Se mira libremente, también arriba y abajo, y la bala va justo por el centro de la mira: nadie
//    la dobla hacia el zombi. En la cabeza hace más daño (ZombieSystem.raycast3, config → headshot).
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

export class FirstPerson {
  constructor(game) {
    this.game = game;
    this.enabled = game.meta.settings.view === 'fps';
    this.applied = false;
    this.yaw = P.startYawDeg * RAD;
    this.pitch = P.pitchDeg * RAD;
    this.viewY = P.eyeHeight; // altura de la cámara en el último fotograma: de ahí salen las balas
    this.eye = new THREE.Vector3();
    this.target = null;      // zombi en la mira
    this.turning = 0;        // media vuelta pendiente (radianes)
    this.padTurn = this.padPitch = 0; // joystick derecho del mando
    this.restPitch = P.pitchDeg * RAD; // mirada con la que está colocada el arma
    this.eyeY = P.eyeHeight / config.world.characterScale; // en el espacio del personaje
    this.hold = P.hold; this.elbow = P.elbow; this.sprint = P.sprintPose; this.reload = P.reloadPose; this.swing = P.swing; this.sway = P.sway;
    this._t = new THREE.Vector3();
    this._tall = (i, j) => (game.grid.tiles[game.grid.chars[game.grid.index(i, j)]]?.height ?? 0) > P.eyeHeight;
    this.cross = document.createElement('div');
    this.cross.className = 'fp-cross';
    this.mark = document.createElement('div');
    this.mark.className = 'fp-hit';
    this.crit = document.createElement('div');
    this.crit.className = 'fp-crit';
    this.crit.textContent = '¡Crítico!';
    game.uiRoot.prepend(this.cross, this.mark, this.crit);
    // Con el ratón capturado, Esc lo suelta sin avisar al juego: eso es pausar.
    this._lock = () => {
      const on = !!document.pointerLockElement;
      if (this.locked && !on && !this.releasing && this.active && game.state === 'playing') game.pause();
      this.locked = on; this.releasing = false;
    };
    this._click = () => { if (this.live && !this.locked && !game.input.analog) this.capture(); };
    document.addEventListener('pointerlockchange', this._lock);
    game.canvas.addEventListener('mousedown', this._click);
    this._off = game.bus.on('run:start', () => { this.yaw = P.startYawDeg * RAD; this.pitch = P.pitchDeg * RAD; this.turning = 0; this.eye.copy(game.player.position); this.hint(); });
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
    game.hud?.toast(`👆 Desliza el pulgar derecho para mirar y apuntar. Dispara con los botones amarillos; en la cabeza hace más daño`, P.hintSeconds);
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
  tilt(rad) { this.pitch = Math.max(-P.maxDownDeg * RAD, Math.min(P.maxUpDeg * RAD, this.pitch + rad)); }

  /**
   * Arrastre del dedo (px en `ms`). Despacio es preciso y rápido gira más, para darse la vuelta con
   * un gesto. Con alguien en la mira va más lento: cuesta menos seguirlo.
   */
  drag(px, py, ms) {
    const [v0, v1] = P.touchAccelPxPerMs, k = Math.min(1, Math.max(0, (Math.hypot(px, py) / Math.max(ms || 16, 4) - v0) / (v1 - v0)));
    const g = P.touchDegPerPx * RAD * this.sensitivity * (1 + (P.touchAccelMax - 1) * k) * (this.target ? P.targetFriction + (1 - P.targetFriction) * k : 1);
    this.turn(-px * g);
    this.tilt(-py * g * P.verticalMul);
  }

  /** Ajuste del jugador: velocidad de giro. */
  get sensitivity() { return this.game.meta.settings.look ?? 1; }

  halfTurn() { if (!this.turning) this.turning = Math.PI; }

  /** Al principio de cada fotograma: giros y movimiento relativo a la mirada. */
  sample(dt) {
    const { game } = this, { input } = game;
    this.sync();
    const look = input.look, lookY = input.lookY; input.look = input.lookY = 0;
    if (!this.live) { if (this.active && (game.state !== 'playing' || game.shop.open || game.build.planning)) this.release(); return; }
    if (look || lookY) { this.turn(-look * P.mouseDegPerPx * RAD); this.tilt(-lookY * P.mouseDegPerPx * RAD); }
    if (this.padTurn || this.padPitch) {
      const g = P.padDegPerSecond * RAD * dt * (this.target ? P.targetFriction : 1);
      this.turn(-this.padTurn * g); this.tilt(-this.padPitch * g * P.verticalMul);
    }
    if (this.turning > 0) { const a = Math.min(this.turning, (Math.PI / P.halfTurnSeconds) * dt); this.turn(a); this.turning -= a; if (this.turning < 1e-4) this.turning = 0; }
    viewToWorld(input.move.x, input.move.y, this.yaw, input.move);
  }

  /**
   * Hasta dónde llega una línea que sale de los ojos con esa pendiente: muro, suelo o techo (en
   * metros sobre el plano). `stop` dice con qué ha topado.
   */
  reach(dx, dz, slope, max) {
    const { game } = this, { x, z } = this.eye, g = game.grid;
    let d = raycastGrid(g, x, z, dx, dz, max, game.weapons.shotBlocked);
    this.stop = d < max ? 'muro' : null;
    if (slope < 0 && this.viewY / -slope < d) { d = this.viewY / -slope; this.stop = 'suelo'; }
    if (slope > 0) {
      const t = (P.ceilingHeight - this.viewY) / slope, i = g.cellX(x + dx * t), j = g.cellZ(z + dz * t);
      if (t < d && g.inBounds(i, j) && game.audio.inside?.[g.index(i, j)]) { d = t; this.stop = 'techo'; }
    }
    return d;
  }

  /** Quién está justo en la mira, y el punto al que se apunta (para el arma, las granadas y la obra). */
  aim() {
    const { game } = this, range = game.weapons.weapon?.data.range ?? P.aimDistance, p = game.player.position, s = Math.sin(this.yaw), c = Math.cos(this.yaw), slope = Math.tan(this.pitch);
    const hit = game.build.active ? null : game.zombies.raycast3(this.eye.x, this.viewY, this.eye.z, s, c, slope, this.reach(s, c, slope, range));
    this.target = hit?.zombie ?? null;
    this.targetDist = hit?.t ?? 0;
    this.onHead = !!hit?.head;
    // Mirar más arriba lanza más lejos; mirando al suelo, cae donde se mira.
    const d = hit ? Math.max(hit.t, 0.5) : slope < 0 ? Math.min(P.aimDistance, Math.max(1, this.viewY / -slope)) : P.aimDistance * (1 + slope * P.throwUp);
    game.aimPoint.set(p.x + s * d, game.aimPoint.y, p.z + c * d);
    // La obra de noche se hace en la casilla de delante.
    game.groundPoint.set(p.x + s * P.buildDistance, 0, p.z + c * P.buildDistance);
  }

  /** Altura a la que la mira toca algo que está a `d` metros. */
  hitHeight(d, scale = 1) { return Math.min(1.7 * scale, Math.max(0.2, this.viewY + Math.tan(this.pitch) * d)); }

  /**
   * Un golpe o una bala acaba de dar a un zombi a `d` metros: se ve en su piel (no en el centro del
   * cuerpo, que desde los ojos queda tapado) y lo confirman la mira y una sacudida al abatirlo.
   */
  onHit(zb, d, dx, dz, color, killed, y = this.hitHeight(d, zb.scale), head = false) {
    const { effects } = this.game;
    effects.fleshHit(this.eye.x + dx * d, y, this.eye.z + dz * d, dx, dz, color, killed, this.hits = (this.hits ?? 0) + 1);
    if (killed) effects.shake(P.hit.kick);
    this.marked = killed ? 2 : Math.max(this.marked ?? 0, 1);
    if (head && !this.headed) { this.headed = true; this.game.bus?.emit('zombie:head', { zombie: zb }); }
  }

  /** La aspa de acierto, una por disparo aunque den varios perdigones. */
  flushMark() {
    const k = this.marked; if (!k) return;
    const head = !!this.headed;
    this.marked = this.hits = 0; this.headed = false;
    this.mark.classList.toggle('kill', k > 1);
    this.mark.classList.toggle('head', head);
    if (head) this.crit.animate?.([{ opacity: 1, transform: 'translate(-50%, 0) scale(1.25)' }, { opacity: 1, transform: 'translate(-50%, 0) scale(1)', offset: 0.25 }, { opacity: 0, transform: 'translate(-50%, 6px) scale(1)' }], { duration: P.hit.critSeconds * 1000, easing: 'ease-out' });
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
      if (on) this.eye.copy(game.player.position); else { this.release(); this.target = null; rig.snap(game.player.position); }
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
    let y = P.eyeHeight, roll = 0;
    if (p.alive) {
      const k = Math.min(1, p.velocity.length() / p.data.speed);
      y += Math.cos(p.walkPhase * 2) * P.bob * k * game.effects.shakeMul;
    } else {
      const k = Math.min(1, p.deathTime / P.fallSeconds), e = k * k;
      y += (P.fallHeight - y) * e; roll = P.fallRollDeg * RAD * e;
    }
    this.viewY = y;
    cam.position.set(this.eye.x, y, this.eye.z);
    const c = Math.cos(this.pitch);
    cam.lookAt(this._t.set(this.eye.x + Math.sin(this.yaw) * c, y + Math.sin(this.pitch), this.eye.z + Math.cos(this.yaw) * c));
    if (roll) cam.rotateZ(roll);
    cam.updateMatrixWorld();
    this.flushMark();
    const hot = !!this.target;
    if (hot !== this.hot) { this.hot = hot; this.cross.classList.toggle('on', hot); }
    if (this.onHead !== this.goldCross) { this.goldCross = this.onHead; this.cross.classList.toggle('head', !!this.onHead); }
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
    this.cross.remove(); this.mark.remove(); this.crit.remove();
    if (this.ceiling) { this.ceiling.geometry.dispose(); this.ceiling.material.dispose(); this.ceiling.removeFromParent(); }
  }
}
