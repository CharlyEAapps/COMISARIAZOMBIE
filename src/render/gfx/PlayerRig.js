import * as THREE from 'three';
import config from '../../data/config.json';
import { B, Pose, gait, ikArm, smooth, clamp } from './Rig.js';
import { frames } from './Crew.js';
import { fallCurve } from '../BlockyCharacter.js';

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
const VIS = config.world.characterScale; // tamaño visual (la colisión no cambia)
const WHITE = new THREE.Color(1, 1, 1);

export class PlayerRig {
  constructor(game, player) {
    this.game = game; this.player = player;
    this.crew = game.crew;
    this.row = this.crew?.row() ?? 0;
    this.pose = new Pose();
    this.ph = { lower: 0, belt: 0, mag: 0, hasMag: false, bump: 0 };
    this.yaw = 0; this.hip = 0; this.move = 0; this.run = 0; this.mf = 1; this.mr = 0; this.lowerK = 0; this.last = 0;
    this.M = new THREE.Matrix4(); this.R = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ');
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
    // Giro visual suave.
    let d = p.facing - this.yaw; d = atan2(sin(d), cos(d)); this.yaw += d * k(24);
    const sp = hypot(p.velocity.x, p.velocity.z), moving = p.alive && sp > 0.1;
    this.move += ((moving ? 1 : 0) - this.move) * k(12);
    this.run += ((moving ? clamp((sp / p.data.speed - 1) / (p.data.sprintSpeed / p.data.speed - 1), 0, 1) : 0) - this.run) * k(9);
    if (moving) {
      // Dirección local del paso: delante (f) y a la izquierda (r, +X).
      const s = sin(this.yaw), c = cos(this.yaw), f = (p.velocity.x * s + p.velocity.z * c) / sp, r = (p.velocity.x * c - p.velocity.z * s) / sp;
      this.mf += (f - this.mf) * k(12); this.mr += (r - this.mr) * k(12);
    }
    const back = this.mf < -0.2 ? -1 : 1, turn = clamp(atan2(this.mr * back, abs(this.mf) + 0.15), -0.95, 0.95) * this.move;
    this.hip += (turn - this.hip) * k(14);

    P.clear(); P.x = p.position.x; P.y = 0; P.z = p.position.z; P.yaw = this.yaw; P.scale = VIS;
    const ph = p.walkPhase * 0.86 * (1 - this.run * 0.12);
    gait(P, ph * back, this.move * (0.85 + this.run * 0.15), this.run, 1, 0, 0.055 + 0.03 * this.move);
    const breath = sin(t * FXP.breathSpeed) * (1 - this.move);
    P.add(B.hips, 0, this.hip, sin(ph) * 0.02 * this.move);
    P.add(B.spine, 0.05 + this.run * FXP.sprintLean * 0.8 + breath * 0.012, -this.hip * 0.5 + H.twist * 0.5, 0);
    P.add(B.chest, 0.05 + this.run * 0.08 + breath * 0.02, -this.hip * 0.5 + H.twist * 0.5, 0);
    P.add(B.head, -0.06 - this.run * 0.2, -H.twist * 0.95, 0);
    // Pies separados en guardia.
    const idle = 1 - this.move; P.add(B.thL, -0.16 * idle, 0.1 * idle, 0.09 * idle); P.add(B.shL, 0.14 * idle); P.add(B.thR, 0.10 * idle, -0.3 * idle, -0.09 * idle); P.add(B.shR, 0.10 * idle);

    const W = game.weapons, def = W?.defs?.[this.id], rc = def?.melee ? 0 : min(1.6, game.effects?.recoil ?? 0), hurt = p.alive && p.hurtTimer > 0 ? p.hurtTimer / p.data.hurtFlashTime : 0;
    P.add(B.spine, -rc * 0.05 - hurt * 0.22, 0, sin(t * 38) * hurt * 0.12); P.add(B.head, rc * 0.06 - hurt * 0.3);

    // ---- colocación del arma (espacio del personaje)
    const using = p.medkitTimer > 0 ? 1 : 0;
    this.lowerK += (max(using, this.swap > 0.05 ? this.swap : 0) - this.lowerK) * k(16); this.swap *= exp(-9 * dt);
    let [gx, gy, gz] = H.p, pitch = H.pitch, yaw = H.yaw, roll = 0;
    const lw = reload ? reload.lower : 0, low = max(this.run * (def?.melee ? 0.2 : 0.75), this.lowerK);
    gx += low * 0.06 + lw * 0.03; gy -= low * 0.14 + lw * 0.08; gz -= low * 0.10 + lw * 0.07;
    pitch += low * 0.55 - lw * 0.30 + (reload?.bump ?? 0) * 0.12; yaw += low * 0.65 + lw * 0.25; roll -= lw * 0.55;
    if (def?.melee && W.meleeTimer > 0) {
      // Golpe en diagonal: carga atrás y barre de derecha a izquierda.
      const q = 1 - W.meleeTimer * def.fireRate, a = q < 0.18 ? smooth(0, 0.18, q) : 1, b = smooth(0.18, 0.5, q), c = smooth(0.62, 1, q);
      const mix = (u, v, w) => u + (v - u) * w;
      gx = mix(mix(H.p[0], -0.40, a), 0.26, b); gy = mix(mix(H.p[1], 1.50, a), 1.02, b); gz = mix(mix(H.p[2], 0.05, a), 0.42, b);
      pitch = mix(mix(H.pitch, -1.5, a), 0.42, b); yaw = mix(mix(H.yaw, -0.9, a), 1.25, b);
      gx = mix(gx, H.p[0], c); gy = mix(gy, H.p[1], c); gz = mix(gz, H.p[2], c); pitch = mix(pitch, H.pitch, c); yaw = mix(yaw, H.yaw, c);
      P.add(B.spine, 0.12 * b * (1 - c), (-0.35 * a + 0.8 * b) * (1 - c)); P.add(B.chest, 0.1 * b * (1 - c), (-0.35 * a + 0.75 * b) * (1 - c));
    }
    gz -= rc * 0.055; gy += rc * 0.012; pitch -= rc * 0.10;
    gy += breath * 0.004 + sin(ph * 2) * 0.008 * this.move; gx += sin(ph) * 0.012 * this.move;

    // ---- caída
    if (!p.alive) {
      const q = fallCurve(min(1, p.deathTime / 0.55));
      P.fallYaw = this.yaw + PI; P.fall = q * PI / 2; P.y = q * 0.13; P.ground = 1 - q;
      P.add(B.thL, -0.5 * q, 0.2 * q); P.add(B.shL, 0.9 * q); P.add(B.head, -0.2 * q, 0.6 * q);
      P.set(B.uaL, -0.4 * q, 0, 1.1); P.set(B.faL, -0.5); P.set(B.uaR, -0.5 * q, 0, -1.0); P.set(B.faR, -0.4);
    }
    frames(rig, P);
    const F = P.F, dy = P.ground > 0 ? (rig.footY - min(F[B.ftL * 12 + 10], F[B.ftR * 12 + 10])) * P.ground : 0;
    const root = p.mesh; root.rotation.y = this.yaw;
    if (p.alive) {
      // El arma sigue al pecho en altura; las manos van a ella.
      const cy = F[B.chest * 12 + 10] - 1.22;
      this.R.makeRotationFromEuler(this.e.set(pitch, yaw, roll));
      this.M.copy(this.R).setPosition(gx, gy + cy, gz);
      const m = this.M, v = this.v, h = rig.bs[B.haR];
      v.set(0.0, -0.018, -0.082 * h).applyMatrix4(m);
      ikArm(rig, P, false, v.x, v.y, v.z, def?.melee ? -0.9 : -0.55, -1, -0.35);
      const sup = this.spec?.support;
      if (sup) v.set(sup[0] + 0.098, sup[1] - 0.012, sup[2] - 0.125).applyMatrix4(m); // la muñeca queda antes: la palma es la que abraza el guardamanos
      else if (H === HOLD.pistol) v.set(0.035, -0.045, -0.062).applyMatrix4(m);
      else v.set(0.24, 1.02 + cy, 0.12 + sin(ph) * 0.12 * this.move);
      if (using) v.set(0.05, 1.24 + cy, 0.24);
      if (reload) {
        const w = this.w; w.set(0.19, 0.98 + cy, 0.10); v.lerp(w, clamp(reload.belt, 0, 1));
        w.set(0.02, -0.13, (sup ? sup[2] * 0.5 : 0.0) - 0.05).applyMatrix4(m); v.lerp(w, clamp(reload.mag, 0, 1));
      }
      ikArm(rig, P, true, v.x, v.y, v.z, 0.7, -1, -0.1);
      this.mag.visible = !!reload?.hasMag;
      if (this.mag.visible) { this.mag.position.set(v.x, v.y + dy + 0.05, v.z + 0.07); this.mag.rotation.set(0.2, 0, 0.2); }
      m.elements[13] += dy;
      p.weaponMesh.matrix.copy(m); p.weaponMesh.visible = !using;
    } else {
      this.mag.visible = false; p.weaponMesh.visible = true;
      // El arma cae al suelo a su lado.
      const q = min(1, p.deathTime / 0.4);
      this.M.makeRotationFromEuler(this.e.set(0, 0.7, PI / 2 * q)).setPosition(-0.45, 1.1 * (1 - q * q) + 0.04, 0.25 - 0.4 * q);
      p.weaponMesh.matrix.copy(this.M);
    }
    this.S ??= new THREE.Matrix4().makeScale(VIS, VIS, VIS); p.weaponMesh.matrix.premultiply(this.S); this.mag.position.multiplyScalar(VIS); this.mag.scale.setScalar(VIS);
    p.weaponMesh.matrixWorldNeedsUpdate = true;
    crew.draw('carlos', this.row, P, WHITE, WHITE, WHITE, hurt * 0.5, 0, 0, 2);
  }
}
