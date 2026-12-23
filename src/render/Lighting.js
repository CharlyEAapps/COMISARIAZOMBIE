import * as THREE from 'three';
import config from '../data/config.json';
import dn from '../data/daynight.json';
import { LightGrid } from './gfx/LightGrid.js';
import { worldUniforms } from './gfx/WorldShading.js';
import { charUniforms } from './gfx/Characters.js';
import { raycastGrid } from '../systems/Physics.js';
import { ROOM_RECTS, STATION, roomAt } from '../systems/Station.js';

// Iluminación día/noche. Número de luces FIJO (cambiarlo recompila todos los shaders):
// hemisférica + sol/luna (Renderer) + linterna + luz de alarma + fogonazo (Effects). Las lámparas,
// farolas y focos van horneados en la rejilla de luz (gfx/LightGrid), sin límite de número.

/** Plantilla óptica de la linterna: anillos suaves y reflector irregular. */
/** Con `dipped` (0-1) es una luz de cruce: entera hacia el suelo y solo esa parte de la altura de la mira hacia arriba. */
export function cookieTexture(dipped = 1) {
  const n = 128, d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (x + 0.5) / n * 2 - 1, dy = (y + 0.5) / n * 2 - 1, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    let v = 0.62 + 0.38 * Math.exp(-r * r * 9) + 0.05 * Math.sin(r * 34) * (1 - r) + 0.035 * Math.sin(a * 9 + r * 5);
    v *= 1 - Math.max(0, Math.min(1, (r - 0.72) / 0.28)) ** 1.5;
    if (dipped < 1) v = (1 - Math.max(0, Math.min(1, (r - 0.55) / 0.45)) ** 1.5) * (dipped + (1 - dipped) * THREE.MathUtils.smoothstep(-dy, 0, 0.5));
    const k = (y * n + x) * 4, c = Math.max(0, Math.min(1, v)) * 255;
    d[k] = c; d[k + 1] = c; d[k + 2] = c * 0.97; d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const PAL = {};
for (const [k, p] of Object.entries(dn.palettes)) {
  PAL[k] = {
    background: new THREE.Color(p.background), hemiSky: new THREE.Color(p.hemiSky),
    hemiGround: new THREE.Color(p.hemiGround), sun: new THREE.Color(p.sun),
    hemiIntensity: p.hemiIntensity, sunIntensity: p.sunIntensity, envIntensity: p.envIntensity,
    fogNear: p.fogNear, fogFar: p.fogFar, exposure: p.exposure, env: p.env,
    shadowTint: new THREE.Vector3(...p.shadowTint), lightTint: new THREE.Vector3(...p.lightTint),
    sat: p.sat, contrast: p.contrast, vignette: p.vignette, bloom: p.bloom, sunHeight: p.sunHeight,
  };
}

export class Lighting {
  constructor(game) {
    this.game = game;
    this.cfg = dn.lights;
    const { scene, grid } = game;
    this.r = game.renderer;
    this.nightFactor = 0;
    this.alarmTimer = 0;
    this.flashlightMul = 1; // mejora permanente "Linterna LED"
    this.blackout = 0;      // 0..1: apagón de una misión (sin farolas ni interior)
    this.lightning = 0;     // destello de relámpago (Weather)

    // Linterna del policía.
    const L = this.cfg;
    this.flashlight = new THREE.SpotLight(0xfff2d8, 0, L.flashlightDistance, THREE.MathUtils.degToRad(L.flashlightAngleDeg), L.flashlightPenumbra, 1.0);
    this.flashlight.shadow.mapSize.set(1024, 1024);
    this.flashlight.shadow.camera.near = 0.3;
    this.flashlight.shadow.bias = -0.002;
    this.flashlight.shadow.radius = 2;
    this.cookie = cookieTexture();
    this.cookieFp = cookieTexture(config.firstPerson.flashlight.dipped);
    this.flashlight.map = this.cookie;
    scene.add(this.flashlight, this.flashlight.target);

    // Luz roja de alarma.
    this.alarmLight = new THREE.PointLight(0xff2a2a, 0, 40, 1.2);
    scene.add(this.alarmLight);

    // Rejilla de luz horneada y rectángulo del edificio (para la lluvia).
    this.lightGrid = new LightGrid(grid);
    const [x0, y0, x1, y1] = STATION.building, cs = grid.cellSize;
    this.inRect = [grid.originX + (x0 + 0.35) * cs, grid.originZ + (y0 + 0.35) * cs, grid.originX + (x1 + 0.65) * cs, grid.originZ + (y1 + 0.65) * cs];
    worldUniforms.uInRect.value.fromArray(this.inRect);
    this._focoVersion = -1;
    this._yardVersion = -1;
    this._focoAll = []; // focos construidos + focos del patio (despacho del comisario)
    this.anchors = [];
    this.setAnchors(grid.lights.map(({ i, j }) => ({ type: 'farola', x: grid.centerX(i), y: 4.3, z: grid.centerZ(j) })));

    this._open = 1;
    this._shot = (i, j) => grid.isShotBlocked(i, j);
    this._c = new THREE.Color();
    this._v = new THREE.Vector3();
    this._lampCol = new THREE.Color(L.grid.lampColor);
    this._focoCol = new THREE.Color(L.grid.focoColor);
  }

  /** Luces de techo de cada sala: repartidas por su rectángulo con el color de la sala. */
  roomLights() {
    const G = this.cfg.grid, g = this.game.grid, out = [];
    for (const [id, r] of Object.entries(ROOM_RECTS)) {
      const c = new THREE.Color(G.rooms[id]?.color ?? G.roomColor), e = (G.rooms[id]?.e ?? 1) * G.roomE;
      const w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1;
      const nx = Math.max(1, Math.round(w / G.roomSpacing)), nz = Math.max(1, Math.round(h / G.roomSpacing));
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        out.push({
          x: g.originX + (r.x0 + (a + 0.5) * w / nx) * g.cellSize, z: g.originZ + (r.y0 + (b + 0.5) * h / nz) * g.cellSize,
          r: G.roomR, y: 2.4, e, color: [c.r, c.g, c.b],
        });
      }
    }
    return out;
  }

  /** Hornea la luz a partir de los anchors (farolas del mapa y lámparas de PropRenderer). */
  setAnchors(anchors) {
    const G = this.cfg.grid;
    this.anchors = anchors;
    this.lamps = anchors.filter((a) => a.type === 'farola');
    const interior = this.roomLights();
    const c = new THREE.Color();
    for (const a of anchors) {
      if (a.type !== 'lampara' && a.type !== 'pantalla') continue;
      const k = a.type === 'lampara' ? G.accentE : G.screenE;
      c.set(a.color);
      interior.push({ x: a.x, z: a.z, r: G.accentR, y: 1, e: k, color: [c.r, c.g, c.b] });
    }
    this.lightGrid.bakeStatic(interior, this.lamps, G);
  }

  /** Vuelve a hornear los focos construidos y los del patio cuando cambian. */
  syncFocos() {
    const build = this.game.build;
    const despacho = this.game.despacho;
    const yv = despacho?.version ?? 0;
    if (!build || (build.version === this._focoVersion && yv === this._yardVersion)) return;
    this._focoVersion = build.version;
    this._yardVersion = yv;
    const list = this._focoAll;
    let sig = 0;
    list.length = 0;
    for (const f of build.lights) { list.push(f); sig = (sig * 31 + f.cx * 7 + f.cz * 13 + 1) % 1e9; }
    for (const f of despacho?.yardLights ?? []) { list.push(f); sig = (sig * 31 + f.cx * 7 + f.cz * 13 + 2) % 1e9; }
    if (sig === this._focoSig) return;
    this._focoSig = sig;
    this.lightGrid.bakeFocos(list, this.cfg.grid);
  }

  /** Halos (carteles aditivos) de las farolas y focos cercanos y de las sirenas encendidas. */
  updateHalos(H, p) {
    H.length = 0;
    const pool = (this._haloPool ??= []), G = this.cfg.halo, R2 = G.range * G.range;
    const put = (x, y, z, s, r, g, b, k) => { const o = (pool[H.length] ??= {}); o.x = x; o.y = y; o.z = z; o.s = s; o.r = r; o.g = g; o.b = b; o.k = k; H.push(o); };
    const near = (x, z) => (x - p.position.x) ** 2 + (z - p.position.z) ** 2 < R2;
    if (this.lampGlow > 0.02) for (const l of this.lamps) if (near(l.x, l.z)) put(l.x, l.y - 0.02, l.z, G.lampSize, 1, 0.66, 0.32, G.lamp * this.lampGlow);
    if (this.focoGlow > 0.02) for (const f of this._focoAll) if (near(f.cx, f.cz)) put(f.cx, 2.25, f.cz, G.focoSize, 1, 0.9, 0.7, G.foco * this.focoGlow);
    if (this.sirens) {
      const on = Math.floor(this.sirenPhase * 8) % 2 === 0;
      for (const a of this.anchors) if (a.type === 'sirena' && near(a.x, a.z)) { const red = a.color === 0xff2a2a || a.color === 0xff3a3a; if (red === on) put(a.x, a.y - 0.05, a.z, 3.4, red ? 1 : 0.15, red ? 0.1 : 0.3, red ? 0.08 : 1, 1.5); }
    }
  }

  /** Activa/desactiva sombras de la linterna según la calidad. */
  applyQuality(preset) {
    this.flashlight.castShadow = preset.shadows;
  }

  triggerAlarm(seconds) {
    this.alarmTimer = seconds;
  }

  /** Temporizadores de juego (paso fijo): misma fuente de verdad que la ralentización de zombis. */
  updateLogic(dt) {
    if (this.alarmTimer > 0) this.alarmTimer = Math.max(0, this.alarmTimer - dt);
  }

  dispose() {
    const { scene } = this.game;
    this.lightGrid.dispose();
    this.cookie.dispose();
    this.cookieFp.dispose();
    this.flashlight.dispose();
    scene.remove(this.flashlight, this.flashlight.target, this.alarmLight);
    this.alarmLight.dispose();
  }

  update(dt) {
    const { game, r, cfg } = this;
    const dnSys = game.dayNight;
    const blend = dnSys.paletteBlend();
    const a = PAL[blend.from], b = PAL[blend.to], t = blend.t;
    const night = this.nightFactor = dnSys.nightFactor();

    // Paleta del cielo, niebla, luz ambiente y sol/luna.
    const scene = r.scene;
    scene.background.copy(a.background).lerp(b.background, t);
    scene.fog.color.copy(scene.background);
    scene.fog.near = a.fogNear + (b.fogNear - a.fogNear) * t;
    scene.fog.far = a.fogFar + (b.fogFar - a.fogFar) * t;
    r.hemi.color.copy(a.hemiSky).lerp(b.hemiSky, t);
    r.hemi.groundColor.copy(a.hemiGround).lerp(b.hemiGround, t);
    r.hemi.intensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * t;
    r.sun.color.copy(a.sun).lerp(b.sun, t);
    r.sun.intensity = a.sunIntensity + (b.sunIntensity - a.sunIntensity) * t;
    r.renderer.toneMappingExposure = a.exposure + (b.exposure - a.exposure) * t;
    r.sunHeight = a.sunHeight + (b.sunHeight - a.sunHeight) * t;
    r.setEnvironment((t < 0.5 ? a : b).env);
    scene.environmentIntensity = (a.envIntensity + (b.envIntensity - a.envIntensity) * t);
    const gr = r.post.grade;
    gr.shadowTint.value.copy(a.shadowTint).lerp(b.shadowTint, t);
    gr.lightTint.value.copy(a.lightTint).lerp(b.lightTint, t);
    gr.satCon.value.set(a.sat + (b.sat - a.sat) * t, a.contrast + (b.contrast - a.contrast) * t);
    gr.vig.value = a.vignette + (b.vignette - a.vignette) * t;
    gr.bloom.value = a.bloom + (b.bloom - a.bloom) * t;
    const pl0 = game.player;
    const low = pl0.alive ? Math.max(0, 1 - pl0.hp / pl0.maxHp / cfg.lowHpFrom) : 0;
    this._hurt = (this._hurt ?? 0) + (low - (this._hurt ?? 0)) * Math.min(1, dt * 4);
    gr.hurt.value = this._hurt * (0.75 + 0.25 * Math.sin(game.time * 5));
    // Relámpago: la luna y el cielo se encienden un instante.
    if (this.lightning > 0) {
      r.sun.intensity += this.lightning * cfg.lightningSun;
      r.hemi.intensity += this.lightning * cfg.lightningHemi;
      scene.background.lerp(this._c.set(0x9fb4e8), this.lightning * 0.5);
    }
    // El sol recorre el cielo durante el día (sombras que giran); de noche, luna fija.
    r.sunAngle = dnSys.phase === 'dia' ? -0.9 + dnSys.progress * 1.8 : dnSys.phase === 'atardecer' ? 0.9 + dnSys.progress * 0.4 : 0.3;

    // Alarma: parpadeo rojo y ambiente teñido (tiempo de juego: se congela en pausa).
    if (this.alarmTimer > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(game.time * Math.PI * 2 * cfg.alarmPulseHz);
      this.alarmLight.intensity = cfg.alarmLightIntensity * pulse;
      r.hemi.color.lerp(this._c.set(0xff3030), cfg.alarmTint * pulse);
      r.hemi.intensity += cfg.alarmHemiBoost * pulse;
    } else {
      this.alarmLight.intensity = 0;
    }

    // Linterna: sigue la dirección de apuntado del jugador.
    const p = game.player;
    const fl = this.flashlight;
    const dir = p.aimDir;
    const [curveA, curveB] = cfg.flashlightNightCurve;
    // Desde los ojos, una linterna propia: cae poco con la distancia, para llegar lejos sin quemar
    // lo que se tiene delante, y sale algo alta y apunta hacia abajo, para dar en el suelo y no en el techo.
    const fp = game.fp?.applied ? config.firstPerson.flashlight : null;
    fl.intensity = p.alive ? (fp ? fp.intensity : cfg.flashlightIntensity) * this.flashlightMul * Math.max(0, night * curveA - curveB) : 0;
    fl.distance = (fp ? fp.distance : cfg.flashlightDistance) * this.flashlightMul;
    fl.map = fp ? this.cookieFp : this.cookie;
    fl.decay = fp ? fp.decay : 1;
    fl.angle = THREE.MathUtils.degToRad(fp ? fp.angleDeg : cfg.flashlightAngleDeg);
    fl.penumbra = fp ? fp.penumbra : cfg.flashlightPenumbra;
    // Sin luz no hace falta el pase de sombra (WebGLShadowMap no mira la intensidad). Pero el
    // mapa de sombras debe existir: si nunca se ha renderizado, los shaders muestrean una
    // textura de tipo incorrecto y WebGL descarta todos los draws que reciben sombra.
    fl.shadow.autoUpdate = fl.intensity > 0 || !fl.shadow.map;
    // Por delante del cuerpo (que da sombra), pero sin pasar al otro lado de una pared; y bajo
    // techo o con una pared o un zombi cerca baja, como se acostumbra la vista, para no quemar nada.
    let ahead = 0.9;
    if (fp) {
      const clear = raycastGrid(game.grid, p.position.x, p.position.z, dir.x, dir.z, fp.openAt, this._shot);
      ahead = Math.min(fp.ahead, Math.max(0, clear - fp.wallGap));
      const g = game.grid, i = g.cellX(p.position.x), j = g.cellZ(p.position.z);
      const inside = roomAt(i, j) || (g.inBounds(i, j) && g.tiles[g.chars[g.index(i, j)]]?.floor === 'interior');
      const open = inside ? fp.indoor : fp.indoor + (1 - fp.indoor) * (Math.min(clear, game.fp.target ? game.fp.targetDist * fp.targetOpen : clear) / fp.openAt) ** 2;
      this._open += (open - this._open) * Math.min(1, dt * fp.adapt);
      fl.intensity *= this._open;
    }
    const side = fp ? fp.side : 0;
    fl.position.set(p.position.x + dir.x * ahead - dir.z * side, fp ? fp.height : 1.55, p.position.z + dir.z * ahead + dir.x * side);
    fl.target.position.set(p.position.x + dir.x * 9, fp ? fp.aimHeight + Math.tan(game.fp.pitch - game.fp.restPitch) * 9 : 0, p.position.z + dir.z * 9);
    this.alarmLight.position.set(p.position.x, 6, p.position.z);

    // Rejilla de luz: interior (con corriente), farolas y focos construidos.
    const G = cfg.grid, on = 1 - this.blackout;
    const interiorOn = game.power?.lightsOn && game.power?.generator;
    this._power = (this._power ?? 1) + ((interiorOn ? 1 : 0) - (this._power ?? 1)) * Math.min(1, dt * 5);
    // Los tubos parpadean un poco; mucho más si el transformador está tocado.
    const tr = game.build?.transformer, bad = tr && tr.maxHp ? 1 - tr.hp / tr.maxHp : 0;
    const n0 = Math.sin(game.time * 31) * Math.sin(game.time * 12.7 + 1.3) * Math.sin(game.time * 5.1);
    const flicker = 1 - (n0 > 0.55 - bad * 0.45 ? 0.1 + bad * 0.55 : 0);
    const inK = this._power * on * flicker * (G.dayIn + (1 - G.dayIn) * night) * G.inIntensity;
    const al = this.alarmTimer > 0 ? 0.5 + 0.5 * Math.sin(game.time * Math.PI * 2 * cfg.alarmPulseHz) : 0;
    worldUniforms.uLgIn.value.set(inK * (1 + al * 0.6), inK * (1 - al * 0.75), inK * (1 - al * 0.8));
    const lk = G.lampIntensity * night * on, fk = Math.max(0, (night - cfg.focoMinNight) / (1 - cfg.focoMinNight));
    worldUniforms.uLgLamp.value.set(this._lampCol.r * lk, this._lampCol.g * lk, this._lampCol.b * lk);
    this.syncFocos();
    worldUniforms.uLgFoco.value.set(this._focoCol.r, this._focoCol.g, this._focoCol.b).multiplyScalar(G.focoIntensity * fk);
    this.focoGlow = fk;
    this.lampGlow = night * on;
    worldUniforms.uTimeW.value = game.time;

    // Props: sirenas de los coches (atardecer, señuelo o alarma) y brillo de pantallas y lámparas.
    const props = game.props;
    if (props) {
      const sirens = game.zombies.decoy.timer > 0 || this.alarmTimer > 0 || dnSys.phase === 'atardecer';
      this.sirens = sirens; this.sirenPhase = game.time * cfg.sirenHz / 4;
      props.setSirens(sirens, this.sirenPhase);
      props.setGlow(night > 0.5 ? (interiorOn ? cfg.glowNightLit : cfg.glowNightDark) : cfg.glowDay);
    }

    // Contorno y relleno de los personajes: de noche hacen falta para que se recorten.
    const C = cfg.characters;
    charUniforms.uRim.value.set(...C.rimDay).lerp(this._v.set(...C.rimNight), night);
    charUniforms.uFill.value.setScalar(C.fillDay + (C.fillNight - C.fillDay) * night);
    // Ambiente de las partículas y halos de farolas, focos y sirenas.
    const fx = game.effects;
    if (fx?.sprites) {
      const am = 0.95 - 0.78 * night;
      fx.sprites.amb.value.set(am, am * (1 + night * 0.12), am * (1 + night * 0.5));
      this.updateHalos(fx.halos, p);
    }
    // Ojos de los zombis: brillan de noche.
    const eyes = game.zombies.eyeMaterial;
    if (eyes) eyes.opacity = cfg.zombieEyesDay + (cfg.zombieEyesNight - cfg.zombieEyesDay) * night;
  }
}
