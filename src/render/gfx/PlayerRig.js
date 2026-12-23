import * as THREE from 'three';
import config from '../../data/config.json';
import { B, Pose, ikArm, smooth, clamp } from './Rig.js';
import { WALK, RUN, mixGait, walk, TAU } from './Gait.js';
import { collapse } from './ZombieAnim.js';
import { frames } from './Crew.js';
import { HandsRig } from './HandsRig.js';

// Animación de Carlos: marcha en cualquier dirección (las piernas siguen al movimiento y el torso
// al arma), arma colocada en el espacio del pecho con las dos manos por cinemática inversa,
// retroceso, recarga, golpes cuerpo a cuerpo, daño y caída.
const FXP = config.fx.player;
const { sin, cos, atan2, hypot, PI, min, max, abs, exp } = Math;

/** Agarre por clase de arma: posición del puño derecho, cabeceo, guiñada y codos. */
const HOLD = {
  rifle: { p: [-0.115, 1.30, 0.27], pitch: 0.03, yaw: 0, twist: -0.32 },
  hip: { p: [-0.17, 1.06, 0.24], pitch: 0.02, yaw: 0, twist: -0.25 },
  pistol: { p: [-0.02, 1.365, 0.47], pitch: 0, yaw: 0, twist: -0.12 },
  melee: { p: [-0.29, 1.10, 0.27], pitch: -0.95, yaw: 0.25, twist: -0.2 },
};
const CLASS = { pistola: 'pistol', taser: 'pistol', porra: 'melee', sable: 'melee', lanzallamas: 'hip' };
/** Dónde entra el cargador (espacio del arma): ahí llega la mano izquierda al recargar. */
const MAG = { pistol: [0, -0.165, -0.042], rifle: [0, -0.15, 0.115], small: [0.62, 1, 0.62], big: [0.75, 1.1, 0.9] };
/** Golpe cuerpo a cuerpo: del arma atrás al final del barrido [x, y, z, cabeceo, guiñada, balanceo]. */
const SWING = { back: [-0.40, 1.50, 0.05, -1.5, -0.9, 0], hit: [0.26, 1.02, 0.42, 0.42, 1.25, 0] };
const VIS = config.world.characterScale; // tamaño visual (la colisión no cambia)
// Marcha de Carlos: pasos firmes al andar, carrera ligera con la guardia puesta y esprint.
const G_WALK = { ...WALK, crouch: 0.03, stand: 0.11, wide: 0 }, G_RUN = { ...RUN, d: 0.35, h: 0.2, toe: 0.8, fold: 0.55, bob: -0.022, crouch: 0.06, twist: 0.13, wide: -0.02 }, G_SPRINT = { ...RUN, d: 0.3, h: 0.34, bob: -0.035 };
const wrap = (a) => atan2(sin(a), cos(a));
const WHITE = new THREE.Color(1, 1, 1);

export class PlayerRig {
  constructor(game, player) {
    this.game = game; this.player = player;
    this.crew = game.crew;
    this.row = this.crew?.row() ?? 0;
    this.pose = new Pose();
    this.ph = { lower: 0, belt: 0, mag: 0, hasMag: false, bump: 0 };
    this.yaw = 0; this.hip = 0; this.move = 0; this.run = 0; this.mf = 1; this.mr = 0; this.lowerK = 0; this.last = 0;
    this.g = mixGait({}, G_WALK, G_WALK, 0); this.fast = 0;
    this.footL = this.footR = 0; this.turnT = 1; this.turnFrom = 0; // giro de los pies en el sitio
    this.vf = this.vr = 0; this.leanF = this.leanR = 0; this.swayY = this.cyS = 0; // inercia del tronco y del arma
    this.M = new THREE.Matrix4(); this.R = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ');
    this.tilt = new THREE.Matrix4(); this.tq = new THREE.Quaternion();
    this.v = new THREE.Vector3(); this.w = new THREE.Vector3();
    // Cargador en la mano izquierda durante la recarga.
    const R = FXP.reload;
    this.mag = new THREE.Mesh(new THREE.BoxGeometry(...R.magSize).scale(0.62, 0.8, 0.62), new THREE.MeshStandardMaterial({ color: Number(R.magColor), roughness: 0.4, metalness: 0.7 }));
    this.mag.castShadow = true; this.mag.visible = false;
    player.mesh.add(this.mag);
  }

  setWeapon(id, spec) {
    this.id = id; this.spec = spec;
    this.hold = HOLD[CLASS[id] ?? 'rifle'];
    this.swap = 1; // el arma nueva sube desde la cadera
  }

  render(reload) {
    const { player: p, game, pose: P, hold: H, crew } = this;
    if (!crew) return;
    const rig = crew.rig('carlos'), now = performance.now(), dt = min(0.1, (now - this.last) / 1000 || 0.016), t = game.time ?? 0;
    this.last = now;
    const k = (r) => 1 - exp(-r * dt);
    // Giro visual suave; el arma llega un poco tarde al girar.
    // En primera persona los brazos van con la mirada, sin retraso (solo el vaivén del arma).
    const fp = game.fp?.arms ? game.fp : null;
    let d = wrap((fp ? fp.yaw : p.facing) - this.yaw); const spin = fp ? d : d * k(24); this.yaw = wrap(this.yaw + spin);
    this.swayY += (clamp(-spin / dt * 0.018, -0.16, 0.16) - this.swayY) * k(14);
    const sp = hypot(p.velocity.x, p.velocity.z), moving = p.alive && sp > 0.1;
    this.move += ((moving ? 1 : 0) - this.move) * k(11);
    this.run += ((moving ? clamp((sp / p.data.speed - 1) / (p.data.sprintSpeed / p.data.speed - 1), 0, 1) : 0) - this.run) * k(9);
    if (moving) this.fast += (smooth(2.2, 4.4, sp) - this.fast) * k(9);
    // Velocidad local: delante (f) y a la izquierda (r, +X).
    const s = sin(this.yaw), c = cos(this.yaw), lf = p.alive ? p.velocity.x * s + p.velocity.z * c : 0, lr = p.alive ? p.velocity.x * c - p.velocity.z * s : 0;
    if (moving) { this.mf += (lf / sp - this.mf) * k(12); this.mr += (lr / sp - this.mr) * k(12); }
    // Inercia: al arrancar se echa hacia delante, al frenar hacia atrás y en los cambios se inclina.
    this.vf += (lf - this.vf) * k(7); this.vr += (lr - this.vr) * k(7);
    this.leanF += (clamp((lf - this.vf) * 0.045, -0.2, 0.2) - this.leanF) * k(12); this.leanR += (clamp((lr - this.vr) * 0.04, -0.16, 0.16) - this.leanR) * k(12);
    const back = this.mf < -0.2 ? -1 : 1, turn = clamp(atan2(this.mr * back, abs(this.mf) + 0.15), -0.95, 0.95);

    // Pies: andando siguen a la cadera; parado se quedan clavados y, si gira mucho, da dos pasitos.
    let hopL = 0, hopR = 0;
    if (this.move > 0.35) {
      const w = wrap(this.yaw + turn);
      this.footL = wrap(this.footL + wrap(w - this.footL) * k(14)); this.footR = wrap(this.footR + wrap(w - this.footR) * k(14)); this.turnT = 1;
    } else if (p.alive) {
      if (this.turnT >= 1) { const off = wrap(this.yaw - (this.footL + wrap(this.footR - this.footL) * 0.5)); if (abs(off) > 0.62) { this.turnT = 0; this.turnSide = off > 0; } }
      if (this.turnT < 1) {
        this.turnT = min(1, this.turnT + dt / 0.36);
        const a = smooth(0, 0.55, this.turnT), b = smooth(0.45, 1, this.turnT), l = this.turnSide ? a : b, r = this.turnSide ? b : a;
        if (l > 0) this.footL = wrap(this.footL + wrap(this.yaw - this.footL) * l); if (r > 0) this.footR = wrap(this.footR + wrap(this.yaw - this.footR) * r);
        hopL = sin(PI * l) * 0.06; hopR = sin(PI * r) * 0.06;
      }
    }
    const nl = clamp(wrap(this.footL - this.yaw), -1.3, 1.3), nr = clamp(wrap(this.footR - this.yaw), -1.3, 1.3), hip = (nl + nr) * 0.5;

    const at = fp ? fp.eye : p.position; P.clear(); P.x = at.x; P.y = 0; P.z = at.z; P.yaw = this.yaw; P.scale = VIS;
    const g = this.g, cyc = p.walkPhase / TAU, ph = p.walkPhase, amp = this.move, air = cos(2 * TAU * (cyc - 0.08)) * amp;
    if (this.run > 0.01) mixGait(g, G_RUN, G_SPRINT, this.run); else mixGait(g, G_WALK, G_RUN, this.fast);
    walk(P, cyc, p.stride / VIS, amp, g, this.mf, this.mr, nl, nr);
    P.ft[2] += hopL; P.ft[10] += hopR;
    const breath = sin(t * FXP.breathSpeed) * (1 - amp), idle = 1 - amp, shift = sin(t * 0.55) * idle;
    P.dx += shift * 0.018; P.lift += breath * 0.003 - 0.012 * idle;
    P.add(B.hips, this.leanF * 0.5 + 0.03 * this.fast * amp * this.mf, hip, -this.leanR * 0.5 + shift * 0.02);
    const lean = 0.05 + this.fast * amp * 0.07 * this.mf + this.run * FXP.sprintLean * 0.8 + this.leanF;
    P.add(B.spine, lean + breath * 0.012, -hip * 0.5 + H.twist * 0.5, -this.leanR - shift * 0.02);
    P.add(B.chest, 0.05 + this.run * 0.08 + breath * 0.02 + air * 0.025, -hip * 0.5 + H.twist * 0.5, -this.leanR * 0.5);
    P.add(B.head, -0.06 - this.run * 0.2 - this.leanF * 1.2 - this.fast * amp * 0.08 * this.mf - air * 0.02, -H.twist * 0.95, this.leanR * 1.3 + 0.0);

    const W = game.weapons, def = W?.defs?.[this.id], rc = def?.melee ? 0 : min(1.6, game.effects?.recoil ?? 0), hurt = p.alive && p.hurtTimer > 0 ? p.hurtTimer / p.data.hurtFlashTime : 0;
    P.add(B.spine, -rc * 0.05 - hurt * 0.22, 0, sin(t * 38) * hurt * 0.12); P.add(B.head, rc * 0.06 - hurt * 0.3);

    // ---- colocación del arma (espacio del personaje)
    const using = p.medkitTimer > 0 ? 1 : 0;
    this.lowerK += (max(using, this.swap > 0.05 ? this.swap : 0) - this.lowerK) * k(16); this.swap *= exp(-9 * dt);
    let [gx, gy, gz] = H.p, pitch = H.pitch, yaw = H.yaw, roll = 0;
    if (fp) { const o = fp.hold[this.id] ?? fp.hold[CLASS[this.id] ?? 'rifle']; gx += o[0]; gy += o[1]; gz += o[2]; pitch += o[3]; yaw += o[4]; roll += o[5]; }
    const swK = fp ? fp.sway.turn : 1, stK = fp ? fp.sway.step : 1; // de cerca, el vaivén se ve mucho más
    yaw += this.swayY * swK; roll += this.swayY * 0.6 * swK;
    const lw = reload ? reload.lower : 0, low = max(this.run * (def?.melee ? 0.2 : 0.75), this.lowerK);
    if (fp) { // a un palmo de los ojos: al correr baja menos y al recargar sube y se ladea, para ver entrar el cargador
      const o = fp.sprint, l = using ? 1 : low, u = fp.reload[this.id] ?? fp.reload[CLASS[this.id] ?? 'rifle'] ?? fp.reload.rifle, b = (reload?.bump ?? 0) * 0.03;
      gx += l * o[0] + lw * u[0]; gy += l * o[1] + lw * u[1] + b; gz += l * o[2] + lw * u[2];
      pitch += l * o[3] + lw * u[3] - b; yaw += l * o[4] + lw * u[4]; roll += l * o[5] + lw * u[5];
    } else {
      gx += low * 0.06 + lw * 0.03; gy -= low * 0.14 + lw * 0.08; gz -= low * 0.10 + lw * 0.07;
      pitch += low * 0.55 - lw * 0.30 + (reload?.bump ?? 0) * 0.12; yaw += low * 0.65 + lw * 0.25; roll -= lw * 0.55;
    }
    if (def?.melee && W.meleeTimer > 0) {
      // Golpe en diagonal: carga atrás y barre de derecha a izquierda.
      const q = 1 - W.meleeTimer * def.fireRate, a = q < 0.18 ? smooth(0, 0.18, q) : 1, b = smooth(0.18, 0.5, q), c = smooth(0.62, 1, q);
      const mix = (u, v, w) => u + (v - u) * w;
      const S = fp ? fp.swing : SWING, x0 = gx, y0 = gy, z0 = gz, p0 = pitch, w0 = yaw, r0 = roll;
      const sw = (u, i) => mix(mix(mix(u, S.back[i], a), S.hit[i], b), u, c);
      gx = sw(x0, 0); gy = sw(y0, 1); gz = sw(z0, 2); pitch = sw(p0, 3); yaw = sw(w0, 4); roll = sw(r0, 5);
      P.add(B.spine, 0.12 * b * (1 - c), (-0.35 * a + 0.8 * b) * (1 - c)); P.add(B.chest, 0.1 * b * (1 - c), (-0.35 * a + 0.75 * b) * (1 - c));
    }
    gz -= rc * 0.055; gy += rc * 0.012; pitch -= rc * 0.10;
    // Los pasos se notan en el arma: bote doble y vaivén, con retraso respecto a la cadera.
    const bob = (0.006 + 0.012 * this.fast + 0.012 * this.run) * amp * stK;
    gy += breath * 0.004 + cos(2 * TAU * (cyc - 0.28)) * bob; gx += cos(TAU * (cyc - 0.2)) * bob * 0.9; yaw += cos(TAU * (cyc - 0.24)) * bob * 1.8; pitch += cos(2 * TAU * (cyc - 0.34)) * bob * 1.2;

    // ---- caída
    if (!p.alive) {
      P.set(B.uaL, -0.9, 0, 0.3); P.set(B.faL, -0.9); P.set(B.uaR, -0.7, 0, -0.3); P.set(B.faR, -1.0);
      collapse(P, min(1, p.deathTime / 0.8), 0.35, 'human', this.yaw, this.yaw + PI + 0.4, VIS);
    }
    frames(rig, P);
    const F = P.F;
    const root = p.mesh; root.rotation.y = this.yaw;
    if (p.alive) {
      // El arma sigue al pecho en altura; las manos van a ella.
      let cy = F[B.chest * 12 + 10] - 1.22;
      this.cyS += (cy - this.cyS) * k(3); if (fp) cy = this.cyS + (cy - this.cyS) * stK; // sin el bote de cada paso
      this.R.makeRotationFromEuler(this.e.set(pitch, yaw, roll));
      this.M.copy(this.R).setPosition(gx, gy + cy, gz);
      const m = this.M, v = this.v, h = rig.bs[B.haR];
      v.set(0.0, -0.018, -0.082 * h).applyMatrix4(m);
      ikArm(rig, P, false, v.x, v.y, v.z, def?.melee ? -0.9 : -0.55, -1, -0.35);
      const sup = this.spec?.support;
      if (sup) v.set(sup[0] + 0.098, sup[1] - 0.045, sup[2] - 0.125).applyMatrix4(m); // la muñeca queda antes: la palma es la que abraza el guardamanos
      else if (H === HOLD.pistol) v.set(0.035, -0.045, -0.062).applyMatrix4(m);
      else v.set(0.25, 1.0 + cy + 0.10 * this.fast * amp, 0.13 - cos(TAU * (cyc - 0.03)) * (0.10 + 0.12 * this.fast) * amp); // braceo contrario a la pierna
      if (using) v.set(0.05, 1.24 + cy, 0.24);
      if (reload) {
        const w = this.w; w.set(0.19, 0.98 + cy, 0.10); v.lerp(w, clamp(reload.belt, 0, 1));
        w.set(0.02, -0.13, (sup ? sup[2] * 0.5 : 0.0) - 0.05).applyMatrix4(m); v.lerp(w, clamp(reload.mag, 0, 1));
      }
      ikArm(rig, P, true, v.x, v.y, v.z, 0.7, -1, -0.1);
      this.mag.visible = !!reload?.hasMag;
      if (this.mag.visible) { this.mag.position.set(v.x, v.y + 0.05, v.z + 0.07); this.mag.rotation.set(0.2, 0, 0.2); }
      p.weaponMesh.matrix.copy(m); p.weaponMesh.visible = !using;
      if (fp) {
        const Q = this.hands ??= new HandsRig(crew), ey = fp.eyeY, r = fp.elbow.R, l = fp.elbow.L;
        const ex = at.x - p.position.x, ez = at.z - p.position.z;
        Q.space.makeRotationY(this.yaw).scale(this.w.setScalar(VIS)).setPosition(root.position.x + ex, root.position.y, root.position.z + ez);
        // Brazos y arma giran con la mirada alrededor de los ojos.
        this.tilt.makeRotationX(fp.restPitch - fp.pitch); v.set(0, ey, 0).applyMatrix4(this.tilt); this.tilt.setPosition(0, ey - v.y, -v.z);
        Q.space.multiply(this.tilt);
        Q.begin();
        if (!using) {
          Q.hand(def?.melee ? 'mango' : 'pistola', m, true, r[0], ey + r[1], r[2]);
          if (!def?.melee) {
            const id = Q.place(this.spec?.grip, m, reload, 0.19, 0.98 + cy, 0.10, sup ? MAG.rifle : MAG.pistol);
            Q.hand(id, Q.left, false, l[0], ey + l[1], l[2]);
            if (this.mag.visible) { this.mag.position.set(0, 0.055, 0).applyMatrix4(Q.left); this.mag.quaternion.setFromRotationMatrix(Q.left); this.mag.scale.fromArray(sup ? MAG.big : MAG.small); }
          }
        }
        Q.end();
        p.weaponMesh.matrix.premultiply(this.tilt);
        if (this.mag.visible) { this.mag.position.applyMatrix4(this.tilt); this.mag.quaternion.premultiply(this.tq.setFromRotationMatrix(this.tilt)); }
      }
    } else {
      this.mag.visible = false; p.weaponMesh.visible = true;
      // El arma cae al suelo a su lado.
      const q = min(1, p.deathTime / 0.4);
      this.M.makeRotationFromEuler(this.e.set(0, 0.7, PI / 2 * q)).setPosition(-0.45, 1.1 * (1 - q * q) + 0.04, 0.25 - 0.4 * q);
      p.weaponMesh.matrix.copy(this.M);
    }
    this.S ??= new THREE.Matrix4().makeScale(VIS, VIS, VIS); p.weaponMesh.matrix.premultiply(this.S); this.mag.position.multiplyScalar(VIS); if (fp) this.mag.scale.multiplyScalar(VIS); else this.mag.scale.setScalar(VIS);
    if (fp) { // la raíz sigue en la posición lógica; el arma, con los ojos
      const ex = at.x - p.position.x, ez = at.z - p.position.z, lx = ex * c - ez * s, lz = ex * s + ez * c;
      p.weaponMesh.matrix.elements[12] += lx; p.weaponMesh.matrix.elements[14] += lz; this.mag.position.x += lx; this.mag.position.z += lz;
    }
    p.weaponMesh.matrixWorldNeedsUpdate = true;
    crew.draw('carlos', this.row, P, WHITE, WHITE, WHITE, hurt * 0.5, 0, 0, 2);
  }
}
