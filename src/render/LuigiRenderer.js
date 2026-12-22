import * as THREE from 'three';
import { Pose, B, trot } from './gfx/Rig.js';
import { frames } from './gfx/Crew.js';
import { PropBuilder } from './props/Builder.js';

// Luigi, el chihuahua: modelo propio (tools/characters) con el esqueleto de cuadrúpedo. Trote,
// ladrido (cabeza arriba y boca abierta), saltito al morder, voltereta al recibir un manotazo y
// tembleque de chihuahua. El chaleco sale con el nivel II.
const SCALE = 0.62;
const WHITE = new THREE.Color(1, 1, 1);

export class LuigiRenderer {
  constructor(game, parent) {
    this.game = game;
    this.cfg = game.despacho.luigi.cfg;
    this.pose = new Pose();
    this.row = game.crew?.row() ?? 0;
    const b = new PropBuilder({ bevel: true });
    b.root(0, 0, 0);
    // Chaleco (nivel II): azul con franja reflectante, asa y luz de emergencia, por supuesto.
    b.box(0, 0.035, 0, 0.235, 0.085, 0.25, 0x23395f, { mat: 'tela', bevel: 0.025 }); b.box(0, 0.045, 0.07, 0.24, 0.078, 0.035, 0xf2e23a, { mat: 'tela', bevel: 0.01 }); b.box(0, 0.045, -0.07, 0.24, 0.078, 0.02, 0xe8edf2, { bevel: 0.006 });
    b.box(0, 0.125, 0, 0.03, 0.02, 0.12, 0x14161a, { mat: 'goma' }); b.cyl(0, 0.12, -0.09, 0.016, 0.018, 0.025, 0xff3a2a, 10, { mat: 'ceramica', ao: 0 });
    this.vest = new THREE.Mesh(b.toGeometry('solid'), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    this.vest.material.userData.fx = { pbr: true, grime: 0, foot: 0 };
    this.vest.castShadow = true; this.vest.visible = false; this.vest.matrixAutoUpdate = false;
    parent.add(this.vest);
  }

  update() {
    const { game, pose: P, cfg } = this;
    const L = game.despacho.luigi, crew = game.crew;
    this.vest.visible = false;
    if (!L.active || !crew) return;
    const t = game.time, v = Math.min(1, L.speed / cfg.walkSpeed), run = Math.min(1, Math.max(0, L.speed / cfg.walkSpeed - 1));
    P.clear();
    trot(P, L.phase, v, run);
    P.set(B.extra, 0.1, Math.sin(t * (10 + v * 8)) * 0.6);
    const bark = L.barkT > 0 ? Math.sin((L.barkT / cfg.barkSeconds) * Math.PI) : 0;
    P.set(B.head, -0.45 * bark + 0.05, Math.sin(t * 0.9) * 0.3 * (1 - v)); P.set(B.jaw, 0.7 * bark);
    const h = L.hopT > 0 ? L.hopT / cfg.hopSeconds : 0, y = L.yelpT > 0 ? L.yelpT / cfg.yelpSeconds : 0;
    const hop = Math.sin(h * Math.PI) * 0.22 + Math.sin(y * Math.PI) * 0.35;
    if (h > 0) { P.add(B.hips, -0.35 * Math.sin(h * Math.PI)); P.set(B.jaw, 0.8); }
    P.roll = y > 0 ? (1 - y) * Math.PI * 2 : 0;
    const shiver = v < 0.1 && !y ? Math.sin(t * 70) * 0.006 : 0;
    P.x = L.pos.x + shiver; P.y = hop + (y > 0 ? 0.2 * Math.sin(y * Math.PI) : 0); P.z = L.pos.z; P.yaw = L.yaw; P.scale = SCALE;
    const rig = crew.rig('luigi');
    frames(rig, P);
    crew.draw('luigi', this.row, P, WHITE, WHITE, WHITE);
    if (L.level >= 2) {
      // El chaleco sigue al lomo.
      const F = P.F, o = B.spine * 12, m = (this._m ??= new THREE.Matrix4()), r = (this._r ??= new THREE.Matrix4());
      m.set(F[o], F[o + 1], F[o + 2], F[o + 9], F[o + 3], F[o + 4], F[o + 5], F[o + 10] + P.dy, F[o + 6], F[o + 7], F[o + 8], F[o + 11], 0, 0, 0, 1);
      r.makeRotationY(P.yaw).scale((this._sv ??= new THREE.Vector3()).setScalar(SCALE)).setPosition(P.x, P.y, P.z);
      this.vest.matrix.copy(r).multiply(m); this.vest.matrixWorldNeedsUpdate = true; this.vest.visible = true;
    }
  }

  dispose() {
    this.vest.removeFromParent();
    this.vest.geometry.dispose();
    this.vest.material.dispose();
  }
}
