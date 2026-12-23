import * as THREE from 'three';
import cfgAll from '../../data/daynight.json';
import { WORLD_PARS, worldUniforms } from './WorldShading.js';
import { raycastGrid } from '../../systems/Physics.js';

// Atmósfera: haces de luz con volumen (farolas y linterna), niebla baja, lluvia con salpicaduras,
// tormentas con relámpagos y motas de polvo. El tiempo de cada noche se sortea en DayNight.
const C = cfgAll.weather;
const BEAM_FRAG = /* glsl */`
varying float vK; varying vec3 vN; varying vec3 vV; varying vec3 vWp; uniform vec3 uCol; uniform float uPow;
void main() { float f = abs(dot(normalize(vN), normalize(vV))); float n = texture2D(uNoiseT, vWp.xz * .22 + vec2(uTimeW * .03, vWp.y * .3)).r * .6 + texture2D(uNoiseT, vWp.xy * .5 - uTimeW * .02).a * .4;
  gl_FragColor = vec4(uCol * pow(f, uPow) * vK * (.45 + n), 1.); }`;

export class Atmosphere {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group(); this.group.name = 'atmósfera';
    game.scene.add(this.group);
    this.kind = 'clear'; this.rain = 0; this.fog = 0; this.next = 0; this.bolt = 0; this.flashT = 0;
    this.focus = { value: new THREE.Vector3() };
    this.trash = [];
    this.buildCones(); this.buildBeam(); this.buildMist(); this.buildRain();
    this._off = [
      game.bus.on('phase:atardecer', () => this.roll()),
      game.bus.on('phase:amanecer', () => { if (this.kind !== 'clear' && Math.random() < C.clearAtDawn) this.kind = 'clear'; }),
      game.bus.on('run:start', () => { this.kind = 'clear'; this.rain = this.fog = 0; }),
    ];
    this.shot = (i, j) => game.grid.isShotBlocked(i, j);
  }

  /** Sortea el tiempo de la noche (las primeras, despejadas). */
  roll(r = Math.random()) {
    const n = this.game.dayNight.night;
    if (n < C.fromNight) { this.kind = 'clear'; return; }
    let s = 0; const T = C.odds, tot = Object.values(T).reduce((a, b) => a + b, 0);
    for (const [k, w] of Object.entries(T)) { s += w / tot; if (r <= s) { this.kind = k; return; } }
  }

  add(geo, mat, order) {
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; this.group.add(m); this.trash.push(geo, mat); return m;
  }
  shader(vertexShader, fragmentShader, uniforms, extra = {}) {
    return new THREE.ShaderMaterial({ uniforms: { ...worldUniforms, uFocus: this.focus, ...uniforms }, vertexShader, fragmentShader: fragmentShader.replace('void main', `${WORLD_PARS}\nvoid main`), transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, ...extra });
  }

  /** Cono de luz de cada farola. */
  buildCones() {
    const lamps = this.game.lighting.lamps, geo = new THREE.InstancedBufferGeometry(), c = new THREE.CylinderGeometry(0.16, 2.5, 3.95, 20, 5, true).translate(0, 2.0, 0);
    geo.setAttribute('position', c.attributes.position); geo.setAttribute('normal', c.attributes.normal); geo.setIndex(c.index);
    geo.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(lamps.flatMap((l) => [l.x, l.z])), 2)); geo.instanceCount = lamps.length;
    this.coneCol = { value: new THREE.Vector3() };
    this.cones = this.add(geo, this.shader(/* glsl */`attribute vec2 iP; varying float vK; varying vec3 vN; varying vec3 vV; varying vec3 vWp;
      void main() { vec3 p = position + vec3(iP.x, 0., iP.y); vWp = p; vN = normal; vV = cameraPosition - p; float h = position.y / 4.; vK = h * h * (1. - smoothstep(.97, 1., h) * .3); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, BEAM_FRAG, { uCol: this.coneCol, uPow: { value: 1.6 } }, { side: THREE.DoubleSide }), 7);
  }

  /** Haz de la linterna: se recorta contra el muro que tenga delante. */
  buildBeam() {
    const g = new THREE.CylinderGeometry(1, 0.05, 1, 22, 6, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.beamCol = { value: new THREE.Vector3() };
    this.beam = this.add(g, this.shader(/* glsl */`varying float vK; varying vec3 vN; varying vec3 vV; varying vec3 vWp;
      void main() { vec4 w = modelMatrix * vec4(position, 1.); vWp = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz; float d = position.z; vK = pow(1. - d, 1.8) * smoothstep(0., .04, d); gl_Position = projectionMatrix * viewMatrix * w; }`, BEAM_FRAG, { uCol: this.beamCol, uPow: { value: 1.9 } }, { side: THREE.DoubleSide }), 7);
    this.beamLen = 6;
  }

  /** Dos capas de niebla baja que siguen a la cámara; no entran en el edificio. */
  buildMist() {
    this.mistK = { value: 0 }; this.mistCol = { value: new THREE.Color() };
    this.mist = [0.32, 0.85].map((y, k) => {
      const m = this.add(new THREE.PlaneGeometry(64, 54).rotateX(-Math.PI / 2), this.shader(/* glsl */`uniform vec3 uFocus; varying vec3 vW; void main() { vW = position + vec3(uFocus.x, ${y.toFixed(2)}, uFocus.z - 4.); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
        /* glsl */`varying vec3 vW; uniform float uK; uniform vec3 uCol;
        void main() { float o = 1. - wIndoor(vW.xz); vec2 p = vW.xz * .045; float n = texture2D(uNoiseT, p + vec2(uTimeW * .006, ${k}.37)).a * .6 + texture2D(uNoiseT, p * 2.7 - vec2(uTimeW * .011, 0.)).r * .4;
          vec3 gd; vec3 g = wGrid(vec3(vW.x, .5, vW.z), vec3(0., 1., 0.), gd); float a = smoothstep(.36, .82, n) * uK * o; gl_FragColor = vec4(uCol + g * .16, a); }`,
        { uK: this.mistK, uCol: this.mistCol }, { blending: THREE.NormalBlending }), 4);
      return m;
    });
  }

  /** Lluvia: trazos que caen en una caja alrededor del foco, y salpicaduras en el suelo. */
  buildRain() {
    const mk = (n, base, fill) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv); g.setIndex(base.index); const a = new Float32Array(n * 4); for (let k = 0; k < n * 4; k++) a[k] = Math.random(); g.setAttribute('iS', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = 0; void fill; return g; };
    this.rainK = { value: 0 }; this.rainCol = { value: new THREE.Color() };
    this.drops = this.add(mk(C.drops, new THREE.PlaneGeometry(1, 1)), this.shader(/* glsl */`attribute vec4 iS; uniform vec3 uFocus; uniform float uTimeW; varying float vA; varying vec2 vU; varying vec3 vW;
      void main() { vec3 box = vec3(40., 13., 34.); vec3 p = iS.xyz * box; p.y -= uTimeW * (15. + iS.w * 6.); p.x += uTimeW * 2.2; vec3 o = vec3(uFocus.x - 20., 0., uFocus.z - 21.); p = mod(p - o, box) + o; vW = p; vU = uv;
        vec3 dir = normalize(vec3(-.13, 1., 0.)); vec3 v = normalize(cameraPosition - p), s = normalize(cross(dir, v)); vec3 q = p + dir * position.y * (.55 + iS.w * .35) + s * position.x * .016;
        vA = .3 + .5 * iS.w; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
      'varying float vA; varying vec2 vU; varying vec3 vW; uniform vec3 uCol; uniform float uK; void main() { if (wIndoor(vW.xz) > .5) discard; vec3 gd; vec3 g = wGrid(vec3(vW.x, 1.5, vW.z), vec3(0., 1., 0.), gd); gl_FragColor = vec4((uCol + g * .35) * vA * uK * smoothstep(0., .5, vU.y) * (1. - abs(vU.x - .5) * 1.6), 1.); }', { uK: this.rainK, uCol: this.rainCol }), 8);
    this.splash = this.add(mk(C.splashes, new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), this.shader(/* glsl */`attribute vec4 iS; uniform vec3 uFocus; uniform float uTimeW; varying float vT; varying vec2 vU; varying vec3 vW;
      void main() { float t = uTimeW * 2.6 + iS.z * 9., c = floor(t); vT = fract(t); vec2 h = fract(sin(vec2(c * 12.9 + iS.x * 311.7, c * 7.7 + iS.y * 183.3)) * 43758.5); vW = vec3(uFocus.x + (h.x - .5) * 34., .035, uFocus.z + (h.y - .56) * 28.); vU = uv * 2. - 1.; gl_Position = projectionMatrix * viewMatrix * vec4(vW + position * (.07 + vT * .13), 1.); }`,
      'varying float vT; varying vec2 vU; varying vec3 vW; uniform vec3 uCol; uniform float uK; void main() { if (wIndoor(vW.xz) > .5) discard; float r = length(vU), a = smoothstep(.55, .8, r) * smoothstep(1., .85, r) * (1. - vT) + smoothstep(.25, 0., r) * (1. - vT * 3.); vec3 gd; vec3 g = wGrid(vW, vec3(0., 1., 0.), gd); gl_FragColor = vec4((uCol * 1.2 + g * .35) * max(a, 0.) * uK, 1.); }', { uK: this.rainK, uCol: this.rainCol }), 8);
  }

  applyQuality(preset) { this.detail = [0.35, 0.8, 1][preset.detail ?? 1]; }

  update(dt) {
    const g = this.game, L = g.lighting, night = L.nightFactor, p = g.player, k = (r) => Math.min(1, dt * r);
    const wet = this.kind === 'rain' ? 1 : this.kind === 'storm' ? 1.35 : 0;
    this.rain += (wet - this.rain) * k(0.35);
    this.fog += ((this.kind === 'mist' ? 1 : this.kind === 'clear' ? C.mistClear : C.mistRain) * night - this.fog) * k(0.4);
    worldUniforms.uWet.value += (Math.min(1, wet) - worldUniforms.uWet.value) * k(wet ? 0.3 : 0.06);
    this.focus.value.copy(g.cameraRig.focus);
    // Farolas.
    const lk = L.lampGlow ?? 0; this.cones.visible = lk > 0.02;
    this.coneCol.value.set(0.60, 0.40, 0.20).multiplyScalar(lk * (C.cone + this.fog * 0.25 + this.rain * 0.08));
    // Linterna.
    // El haz en el aire solo se ve desde fuera: en primera persona se está dentro y tapa la vista.
    const fl = L.flashlight, on = fl.intensity > 1 && !g.fp?.applied; this.beam.visible = on;
    if (on) {
      const d = p.aimDir, hit = raycastGrid(g.grid, p.position.x, p.position.z, d.x, d.z, C.beamLength, this.shot);
      this.beamLen += (Math.max(1.2, hit) - this.beamLen) * k(14);
      this.beam.position.set(p.position.x + d.x * 0.55, 1.42, p.position.z + d.z * 0.55); this.beam.rotation.set(0.11, Math.atan2(d.x, d.z), 0, 'YXZ');
      this.beam.scale.set(this.beamLen * 0.42, this.beamLen * 0.26, this.beamLen);
      this.beamCol.value.set(0.55, 0.52, 0.44).multiplyScalar(C.beam * Math.min(1, fl.intensity / L.cfg.flashlightIntensity) * (1 + this.fog * 1.2 + this.rain * 0.3));
    }
    // Niebla.
    this.mistK.value = this.fog * C.mistAlpha; for (const m of this.mist) m.visible = this.mistK.value > 0.01;
    this.mistCol.value.setRGB(0.055, 0.075, 0.13).multiplyScalar(1.1).lerp(this._day ??= new THREE.Color(0.62, 0.66, 0.70), 1 - night);
    // Lluvia.
    const rk = Math.min(1, this.rain); this.drops.visible = this.splash.visible = rk > 0.02;
    this.rainK.value = rk; this.rainCol.value.setRGB(0.13, 0.17, 0.27).lerp(this._rd ??= new THREE.Color(0.42, 0.46, 0.5), 1 - night);
    this.drops.geometry.instanceCount = Math.floor(C.drops * Math.min(1, this.rain / 1.35) * (this.detail ?? 1)); this.splash.geometry.instanceCount = Math.floor(C.splashes * rk * (this.detail ?? 1));
    // Relámpagos.
    if (this.kind === 'storm' && this.rain > 0.7 && (this.next -= dt) <= 0) { this.next = C.boltEvery[0] + Math.random() * (C.boltEvery[1] - C.boltEvery[0]); this.flashT = 0.55; g.bus.emit('weather:lightning'); setTimeout(() => g.bus.emit('weather:thunder'), 500 + Math.random() * 900); }
    if (this.flashT > 0) { this.flashT -= dt; const q = 1 - this.flashT / 0.55; L.lightning = Math.max(0, q < 0.12 ? q / 0.12 : q < 0.25 ? 0.25 : q < 0.36 ? 1 : 1 - (q - 0.36) / 0.64); } else L.lightning = 0;
  }

  dispose() { for (const f of this._off) f(); this.group.removeFromParent(); for (const t of this.trash) t.dispose(); }
}
