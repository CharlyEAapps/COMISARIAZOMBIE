import * as THREE from 'three';
import { installWorldShading } from './gfx/WorldShading.js';
import { buildEnvironments } from './gfx/Environment.js';
import { PostFX } from './gfx/PostFX.js';

const SHADOW_HALF = 25; // media anchura (m) de la zona con sombra del sol/luna

// Envoltorio del WebGLRenderer: escena, sol y cielo, entornos de reflejo, posprocesado HDR y
// resolución adaptativa. La iluminación día/noche la mueve Lighting.
export class Renderer {
  constructor(canvas, qualityPreset) {
    installWorldShading();
    // Sin antialias en el lienzo: lo hace el destino HDR con MSAA (PostFX).
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xbfd3e0);
    this.scene.fog = new THREE.Fog(0xbfd3e0, 45, 120);

    this.hemi = new THREE.HemisphereLight(0xeef3ff, 0x6b6250, 1.5);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sun.position.set(-20, 40, 15);
    this.sun.castShadow = true;
    const s = this.sun.shadow, H = SHADOW_HALF;
    s.camera.left = -H; s.camera.right = H; s.camera.top = H; s.camera.bottom = -H;
    s.camera.near = 1; s.camera.far = 110;
    s.bias = -0.0004;
    s.normalBias = 0.03;
    s.radius = 2.2;
    this.scene.add(this.sun, this.sun.target);
    this._snap = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._dir = new THREE.Vector3();

    this.envs = buildEnvironments(this.renderer);
    this.setEnvironment('dia');

    const gl = this.renderer.getContext();
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.post = new PostFX(this.renderer);

    // Resolución adaptativa: baja la escala interna si no llega a los fps y la recupera después.
    this.shadowHalf = SHADOW_HALF;
    this.autoScale = true;
    this.scale = 1;
    this._ms = 16; this._slow = 0; this._fast = 0; this._hold = 0;
    this._w = 1; this._h = 1;

    this.applyQuality(qualityPreset);
  }

  /** Entorno de reflejos ('dia' | 'atardecer' | 'noche'); cambiarlo no recompila nada. */
  setEnvironment(name) {
    if (this.envName === name) return;
    this.envName = name;
    this.scene.environment = this.envs[name].texture;
  }

  applyQuality(preset) {
    this.preset = preset;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.sun.castShadow = preset.shadows;
    this.sun.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.post.setQuality({ bloom: preset.bloom, ao: preset.ao, samples: preset.samples });
    this.scale = 1;
    this.resize(this._w, this._h);
  }

  /** Media anchura (m) de la zona con sombra; sin argumento, la normal del juego. */
  setShadowSpan(half = SHADOW_HALF) {
    if (this.shadowHalf === half) return;
    this.shadowHalf = half;
    const c = this.sun.shadow.camera;
    c.left = -half; c.right = half; c.top = half; c.bottom = -half;
    c.updateProjectionMatrix();
  }

  /** La sombra del sol sigue al foco de la cámara, ajustada a texeles enteros para que no tiemble. */
  followFocus(focus) {
    // sunAngle (rad) lo fija el sistema de iluminación según la hora del día.
    const a = this.sunAngle ?? -0.4;
    const ox = Math.sin(a) * 28, oy = this.sunHeight ?? 40, oz = Math.cos(a) * 22;
    const dir = this._dir.set(-ox, -oy, -oz).normalize();
    const right = this._right.set(0, 1, 0).cross(dir).normalize();
    const up = this._up.copy(dir).cross(right).normalize();
    const px = (this.shadowHalf * 2) / this.sun.shadow.mapSize.x;
    const r = Math.round(focus.dot(right) / px) * px, u = Math.round(focus.dot(up) / px) * px, d = focus.dot(dir);
    const t = this._snap.set(0, 0, 0).addScaledVector(right, r).addScaledVector(up, u).addScaledVector(dir, d);
    this.sun.target.position.copy(t);
    this.sun.position.set(t.x + ox, t.y + oy, t.z + oz);
  }

  resize(w, h) {
    this._w = w; this._h = h;
    const pr = Math.min(window.devicePixelRatio, this.preset.pixelRatio);
    // El lienzo va a la resolución nominal; lo que se adapta es el destino de la escena.
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.post.setSize(w * pr * this.scale, h * pr * this.scale);
  }

  /** Mide el ritmo real y ajusta la escala interna (con histéresis para no oscilar). */
  adapt(ms) {
    if (!this.autoScale || ms > 250) return;
    this._ms += (ms - this._ms) * 0.06;
    if (this._hold > 0) { this._hold -= ms; return; }
    this._slow = this._ms > 21 ? this._slow + ms : 0;
    this._fast = this._ms < 17.4 && this.scale < 1 ? this._fast + ms : 0;
    if (this._slow > 1200 && this.scale > 0.6) this.setScale(this.scale - 0.1, 1500);
    // Subir de nuevo se intenta cada vez menos: si vuelve a ir lento, espera más.
    else if (this._fast > (this._upWait ??= 8000)) { this._upWait *= 1.8; this.setScale(this.scale + 0.1, 2500); }
  }

  setScale(v, hold) {
    this.scale = Math.max(0.6, Math.min(1, Math.round(v * 20) / 20));
    this._slow = this._fast = 0; this._hold = hold;
    this.resize(this._w, this._h);
  }

  render(camera) {
    if (this.hdr) this.post.render(this.scene, camera);
    else this.renderer.render(this.scene, camera);
  }

  dispose() {
    this.post.dispose();
    for (const e of Object.values(this.envs)) e.dispose();
    this.renderer.dispose();
  }
}
