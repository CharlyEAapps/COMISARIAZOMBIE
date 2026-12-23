import * as THREE from 'three';
import { Pose, B } from './gfx/Rig.js';
import { quad, quadStride, walk, WALK } from './gfx/Gait.js';
import { frames } from './gfx/Crew.js';
import { PropBuilder } from './props/Builder.js';
import { VEHICLES } from './props/vehicles.js';
import { bakeBuilder } from './PropRenderer.js';

// Dibuja lo que crean las misiones (src/systems/Missions.js): la caja de pruebas, el gato, el
// concejal, el coche patrulla y los anillos de aviso; y aplica sus efectos globales a la escena
// (niebla, apagón) justo DESPUÉS de Lighting.update, que fija esos valores cada frame, así que no
// hace falta deshacer nada. Todo se crea con primitivas; cada vista tiene su geometría y sus
// materiales y los libera al quitarse la entidad.

const FOG_COLOR = new THREE.Color(0x8d98a6);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

const RING_COLORS = { box: 0xffd24a, cat: 0xffa84a, concejal: 0xff5a4a, car: 0x6ab4ff };

// ---------------------------------------------------------------- vistas de cada tipo
function buildBox() {
  const root = new THREE.Group();
  const kraft = std(0xb98a52), tape = std(0xe9d9a8), flag = std(0xd9473b);
  root.add(box(0.56, 0.38, 0.42, kraft, 0, 0.19, 0));
  root.add(box(0.12, 0.392, 0.43, tape, 0, 0.19, 0));
  root.add(box(0.2, 0.02, 0.12, tape, 0.13, 0.385, 0.1));
  const pole = box(0.03, 0.5, 0.03, std(0x3a3d44), -0.24, 0.62, -0.16);
  root.add(pole, box(0.2, 0.12, 0.02, flag, -0.14, 0.78, -0.16));
  return { root, animate(e, t, g) {
    const carried = e.state === 'carried';
    root.scale.setScalar(carried ? 0.85 : 1);
    const p = g.player;
    root.position.set(e.x, carried ? 0.95 : 0, e.z);
    root.rotation.y = carried ? p.facing : (e.x * 0.7);
  } };
}

const WHITE = new THREE.Color(1, 1, 1);
/** Vista de un personaje con esqueleto (gato, concejal). */
function actor(game, id, scale, animate) {
  const root = new THREE.Group(), P = new Pose(), row = game.crew.row();
  return { root, row, animate(e, t, g) { P.clear(); P.scale = scale; P.x = e.x; P.y = 0; P.z = e.z; animate(P, e, t, g); frames(g.crew.rig(id), P); g.crew.draw(id, row, P, WHITE, WHITE, WHITE, e.hurt > 0 ? 0.6 : 0, 0, 0, 2); } };
}

const buildCat = (game) => actor(game, 'gato', 0.62, (P, e, t, g) => {
  const speed = Math.hypot(e.vx ?? 0, e.vz ?? 0), carried = e.state === 'carried', sit = e.state === 'safe';
  const last = e._t ?? t, vis = speed / 0.62; e._t = t; e._cyc = ((e._cyc ?? 0) + Math.min(0.1, Math.max(0, t - last)) * vis / quadStride(vis)) % 1;
  if (!sit) quad(P, e._cyc, vis, speed > 0.1 ? 1 : 0);
  P.set(B.extra, speed > 2 ? -0.2 : 0.7, Math.sin(t * (speed > 2 ? 14 : 3)) * 0.45); P.add(B.head, sit ? -0.15 : 0, Math.sin(t * 0.8) * 0.4 * (speed < 0.1 ? 1 : 0));
  if (sit) { P.set(B.hips, -0.6); P.set(B.thL, -1.0); P.set(B.thR, -1.0); P.set(B.shL, 1.2); P.set(B.shR, 1.2); P.lift = -0.14; }
  P.y = carried ? 0.95 : 0; P.yaw = carried ? g.player.facing + Math.PI / 2 : (e.facing ?? 0);
});

const buildConcejal = (game) => actor(game, 'concejal', 1.12, (P, e, t, g) => {
  // Brazos en alto agitándose y un temblor de miedo.
  const p = g.player.position, q = Math.sin(t * 16);
  P.y = (e.y ?? 0) + Math.abs(Math.sin(t * 6)) * 0.04; P.yaw = Math.atan2(p.x - e.x, p.z - e.z);
  walk(P, 0, 1, 0, WALK); P.lift -= 0.05 + q * 0.008; P.dx += q * 0.006;
  P.add(B.spine, 0.06, Math.sin(t * 3) * 0.15); P.set(B.head, -0.25, Math.sin(t * 5) * 0.35); P.set(B.jaw, 0.35 + Math.sin(t * 11) * 0.2);
  P.set(B.uaL, -2.75 + Math.sin(t * 8) * 0.3, 0, 0.35); P.set(B.uaR, -2.6 + Math.sin(t * 8 + 1.3) * 0.35, 0, -0.35); P.set(B.faL, -0.4 + Math.sin(t * 9) * 0.3); P.set(B.faR, -0.4 - Math.sin(t * 9) * 0.3);
});

/** Coche de la misión (`vehicle` en missions.json): un modelo del aparcamiento, con daños. */
function buildCar(game, e) {
  const root = new THREE.Group(), b = new PropBuilder({ bevel: true });
  b.root(0, 0, 0); b.matClass = 'pintura'; VEHICLES[e.look.type].build(b, { rot: 0, ld: 2, variant: e.look.variant });
  const M = game.props.materials, own = (m) => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.userData = m.userData; return c; };
  const solid = own(M.solid), red = own(M.red), blue = own(M.blue), glow = own(M.glow);
  const baked = bakeBuilder(b, { ...M, solid, red, blue, glow }, root, true);
  const dispose = () => { for (const g of baked.geometries) g.dispose(); for (const m of [solid, red, blue, glow]) m.dispose(); };
  return { root, dispose, animate(e, t, g) {
    root.position.set(e.x + (e.hurt > 0 ? Math.sin(t * 60) * 0.03 : 0), 0, e.z);
    root.rotation.y = e.rot === 90 ? Math.PI / 2 : 0;
    const dead = e.hp <= 0, dmg = 1 - clamp01(e.hp / e.maxHp), on = !dead && Math.floor(g.time * 5) % 2 === 0;
    solid.color.setScalar(dead ? 0.12 : 1 - dmg * 0.55);
    solid.emissive.setRGB(e.hurt > 0 ? 0.35 : 0, 0, 0);
    red.color.setScalar(dead ? 0.1 : on ? 3 : 0.25); blue.color.setScalar(dead ? 0.1 : on ? 0.25 : 3); glow.color.setScalar(dead ? 0.1 : 1.6);
  } };
}

const BUILDERS = { box: buildBox, cat: buildCat, concejal: buildConcejal, car: buildCar };

export class MissionRenderer {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'misiones';
    game.scene.add(this.group);
    this.views = new Map();
    this.version = -1;
    this.fogK = 0;
    this.blackK = 0;
    this._fogP = null;
    this.ringGeo = new THREE.RingGeometry(0.7, 0.95, 40);
    this.ringGeo.rotateX(-Math.PI / 2);
  }

  /** Crea las vistas de las entidades nuevas y quita las de las que ya no existen. */
  sync() {
    const M = this.game.missions;
    this.version = M.entityVersion;
    const live = new Set(M.entities);
    for (const [e, v] of this.views) {
      if (live.has(e)) continue;
      this.disposeView(v);
      this.views.delete(e);
    }
    for (const e of M.entities) {
      if (this.views.has(e) || !BUILDERS[e.kind]) continue;
      const v = BUILDERS[e.kind](this.game, e);
      v.ring = null;
      if (RING_COLORS[e.kind]) {
        v.ringMat = new THREE.MeshBasicMaterial({ color: RING_COLORS[e.kind], transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
        v.ring = new THREE.Mesh(this.ringGeo, v.ringMat);
        v.ring.position.y = 0.06;
        v.ring.renderOrder = 3;
        this.group.add(v.ring);
      }
      this.group.add(v.root);
      this.views.set(e, v);
    }
  }

  disposeView(v) {
    this.group.remove(v.root);
    if (v.dispose) { v.dispose(); v.root.clear(); }
    if (v.row != null) this.game.crew.freeRow(v.row);
    v.root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    if (v.ring) { this.group.remove(v.ring); v.ringMat.dispose(); }
  }

  update(dt) {
    const g = this.game;
    const M = g.missions;
    if (!M) return;
    if (M.entityVersion !== this.version) this.sync();
    const t = g.time;
    for (const [e, v] of this.views) {
      v.animate(e, t, g);
      if (v.ring) {
        const show = e.state !== 'carried' && e.state !== 'safe' && e.state !== 'delivered' && e.hp > 0;
        v.ring.visible = show;
        if (show) {
          const r = e.kind === 'car' ? 2.6 : e.kind === 'concejal' ? 1.8 : 1.1;
          const pulse = 1 + Math.sin(t * 4) * 0.12;
          v.ring.position.x = e.x; v.ring.position.z = e.z;
          v.ring.scale.setScalar(r * pulse);
        }
      }
    }
    this.applyBlackout(dt);
    this.applyFog(dt);
  }

  /** Apagón: sin farolas ni luz interior (Lighting lee `blackout` al calcular la luz horneada). */
  applyBlackout(dt) {
    const g = this.game;
    const target = g.missions.fx.blackout ? 1 : 0;
    const bstep = dt / 1.2;
    this.blackK = clamp01(this.blackK + Math.max(-bstep, Math.min(bstep, target - this.blackK)));
    const k = this.blackK;
    g.lighting.blackout = k;
    if (k > 0.001) g.renderer.hemi.intensity *= 1 - 0.4 * k;
  }

  /** Niebla: acerca la niebla a la cámara (en proporción a su distancia al policía) y la aclara. */
  applyFog(dt) {
    const g = this.game;
    const P = g.missions.fx.fog;
    if (P) this._fogP = P;
    const p = this._fogP;
    if (!p) return;
    const target = P ? 1 : 0;
    const step = dt / Math.max(0.1, p.fadeSeconds);
    this.fogK = clamp01(this.fogK + Math.max(-step, Math.min(step, target - this.fogK)));
    const k = this.fogK;
    if (k <= 0.001) { if (!P) this._fogP = null; return; }
    const scene = g.scene;
    const d = g.cameraRig.camera.position.distanceTo(g.player.position);
    const night = g.dayNight.nightFactor();
    scene.fog.near += (d * p.nearMul - scene.fog.near) * k;
    scene.fog.far += (d * p.farMul - scene.fog.far) * k;
    scene.fog.color.lerp(FOG_COLOR, p.tint * k * night);
    scene.background.copy(scene.fog.color);
    const eyes = g.zombies.eyeMaterial;
    if (eyes) eyes.opacity *= 1 - (1 - p.eyesMul) * k;
  }

  dispose() {
    for (const v of this.views.values()) this.disposeView(v);
    this.views.clear();
    this.ringGeo.dispose();
    this.game.scene.remove(this.group);
  }
}
