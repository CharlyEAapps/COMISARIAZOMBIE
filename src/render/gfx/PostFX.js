import * as THREE from 'three';

// Posprocesado propio y compacto (sin EffectComposer): la escena se dibuja en un destino HDR con
// MSAA y se compone en un solo pase con bloom, oclusión ambiental (calidad alta), curva ACES,
// etalonado por hora del día, viñeta y grano. Todos los destinos se reutilizan.

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

const pass = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
});

const DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float thr;
vec3 s(vec2 o) { vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(24.)); if (thr > 0.) { float l = max(c.r, max(c.g, c.b)); float k = clamp(l - thr + .35, 0., .7); c *= max(k * k / 1.4, l - thr) / max(l, 1e-4); c /= 1. + max(c.r, max(c.g, c.b)) * .12; } return c; }
void main() {
  vec3 c = s(vec2(0.)) * .25;
  c += (s(vec2(-1., -1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)) + s(vec2(1., 1.))) * .125;
  c += (s(vec2(-2., 0.)) + s(vec2(2., 0.)) + s(vec2(0., -2.)) + s(vec2(0., 2.))) * .0625;
  gl_FragColor = vec4(c, 1.);
}`;
const UP = /* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k;
void main() {
  vec3 c = texture2D(t, vUv).rgb * 4.;
  c += (texture2D(t, vUv + vec2(-1., 0.) * px).rgb + texture2D(t, vUv + vec2(1., 0.) * px).rgb + texture2D(t, vUv + vec2(0., -1.) * px).rgb + texture2D(t, vUv + vec2(0., 1.) * px).rgb) * 2.;
  c += texture2D(t, vUv + vec2(-1., -1.) * px).rgb + texture2D(t, vUv + vec2(1., -1.) * px).rgb + texture2D(t, vUv + vec2(-1., 1.) * px).rgb + texture2D(t, vUv + vec2(1., 1.) * px).rgb;
  gl_FragColor = vec4(c / 16. * k, 1.);
}`;
const AO = /* glsl */`
varying vec2 vUv; uniform highp sampler2D d; uniform mat4 iP; uniform vec2 res; uniform float rad; uniform float projY;
vec3 pos(vec2 uv) { vec4 p = iP * vec4(uv * 2. - 1., texture2D(d, uv).r * 2. - 1., 1.); return p.xyz / p.w; }
void main() {
  vec3 p = pos(vUv);
  vec3 dx = dFdx(p), dy = dFdy(p); vec3 n = normalize(cross(dx, dy));
  float a0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853;
  float r = rad * projY / -p.z, o = 0.;
  for (int i = 0; i < 10; i++) {
    float f = (float(i) + .5) / 10., a = a0 + float(i) * 2.399963;
    vec3 q = pos(vUv + vec2(cos(a) * res.y / res.x, sin(a)) * f * r) - p;
    float l2 = dot(q, q);
    o += max(0., dot(q, n) - .03) / (l2 + .06) * clamp(1.6 - l2 / (rad * rad), 0., 1.);
  }
  gl_FragColor = vec4(clamp(1. - o * .16, 0., 1.), 0., 0., 1.);
}`;
const FINAL = /* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform sampler2D b; uniform sampler2D ao; uniform vec2 aoPx;
uniform float bloom; uniform float useAo; uniform float exposure; uniform float time; uniform float grain;
uniform vec3 shadowTint; uniform vec3 lightTint; uniform vec2 satCon; uniform float vig; uniform float hurt;
vec3 fit(vec3 v) { vec3 a = v * (v + .0245786) - .000090537; vec3 c = v * (.983729 * v + .4329510) + .238081; return a / c; }
vec3 aces(vec3 c) {
  const mat3 I = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777);
  const mat3 O = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  return clamp(O * fit(I * (c * exposure / .6)), 0., 1.);
}
void main() {
  vec3 c = texture2D(t, vUv).rgb;
  #ifdef USE_AO
    float o = texture2D(ao, vUv + aoPx * vec2(-.5, -.5)).r + texture2D(ao, vUv + aoPx * vec2(1.5, -.5)).r + texture2D(ao, vUv + aoPx * vec2(-.5, 1.5)).r + texture2D(ao, vUv + aoPx * vec2(1.5, 1.5)).r;
    float lum = dot(c, vec3(.3, .59, .11));
    c *= mix(o * .25, 1., smoothstep(.9, 2.5, lum));
  #endif
  #ifdef USE_BLOOM
    c += texture2D(b, vUv).rgb * bloom;
  #endif
  c = aces(max(c, 0.));
  float l = dot(c, vec3(.2126, .7152, .0722));
  c *= mix(shadowTint, lightTint, smoothstep(0., .75, l));
  c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, satCon.x * (1. - hurt * .55));
  c = mix(c, c * c * (3. - 2. * c), satCon.y);
  vec2 q = vUv - .5; float v = dot(q, q);
  c *= 1. - vig * smoothstep(.12, .62, v);
  c = mix(c, c * vec3(1.05, .45, .4), hurt * smoothstep(.08, .5, v));
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
  float g = fract(sin(dot(gl_FragCoord.xy + time * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5;
  c += g * grain;
  gl_FragColor = vec4(c, 1.);
}`;

export class PostFX {
  constructor(renderer) {
    this.r = renderer;
    this.enabled = true;
    this.size = new THREE.Vector2(1, 1);
    this.quad = new THREE.Mesh(new THREE.BufferGeometry(), null);
    this.quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad.frustumCulled = false;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.down = pass(DOWN, { t: { value: null }, px: { value: new THREE.Vector2() }, thr: { value: 0 } });
    this.up = pass(UP, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.aoMat = pass(AO, { d: { value: null }, iP: { value: new THREE.Matrix4() }, res: { value: new THREE.Vector2() }, rad: { value: 0.7 }, projY: { value: 1 } });
    this.final = pass(FINAL, {
      t: { value: null }, b: { value: null }, ao: { value: null }, aoPx: { value: new THREE.Vector2() },
      bloom: { value: 0.5 }, useAo: { value: 0 }, exposure: { value: 1 }, time: { value: 0 }, grain: { value: 0.02 },
      shadowTint: { value: new THREE.Vector3(1, 1, 1) }, lightTint: { value: new THREE.Vector3(1, 1, 1) },
      satCon: { value: new THREE.Vector2(1, 0) }, vig: { value: 0.3 }, hurt: { value: 0 },
    });
    this.opts = { bloom: true, ao: false, samples: 4 };
    this.mips = [];
  }

  /** Parámetros de etalonado (uniforms del pase final) para que Lighting los module. */
  get grade() { return this.final.uniforms; }

  setQuality({ bloom = true, ao = false, samples = 4 }) {
    this.opts = { bloom, ao, samples };
    this.final.defines = { ...(bloom ? { USE_BLOOM: 1 } : {}), ...(ao ? { USE_AO: 1 } : {}) };
    this.final.needsUpdate = true;
    this.build();
  }

  /** Tamaño en píxeles reales del destino. */
  setSize(w, h) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    if (this.size.x === w && this.size.y === h && this.scene) return;
    this.size.set(w, h);
    this.build();
  }

  build() {
    this.free();
    const { x: w, y: h } = this.size, o = this.opts;
    const base = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false };
    this.scene = new THREE.WebGLRenderTarget(w, h, { ...base, depthBuffer: true, samples: o.samples });
    if (o.ao) {
      this.scene.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      this.aoRt = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { depthBuffer: false, format: THREE.RedFormat });
    }
    if (o.bloom) {
      let a = w >> 2, b = h >> 2;
      for (let n = 0; n < 5 && Math.min(a, b) >= 4; n++) {
        this.mips.push(new THREE.WebGLRenderTarget(a, b, base));
        a >>= 1; b >>= 1;
      }
    }
  }

  free() {
    this.scene?.depthTexture?.dispose();
    this.scene?.dispose(); this.aoRt?.dispose();
    for (const m of this.mips) m.dispose();
    this.scene = this.aoRt = null;
    this.mips.length = 0;
  }

  blit(material, target) {
    this.quad.material = material;
    this.r.setRenderTarget(target);
    this.r.render(this.quad, this.cam);
  }

  render(scene, camera) {
    const { r, final, down, up, mips, opts } = this;
    const info = r.info, auto = info.autoReset;
    info.autoReset = false;
    info.reset();
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    this.stats = { calls: info.render.calls, triangles: info.render.triangles };
    const clear = r.autoClear, sh = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.autoClear = false;
    if (opts.ao && camera.isOrthographicCamera) {
      // El sombreado de contacto está pensado para la cámara en perspectiva: en el plano, sin él.
      r.getClearColor(this._clear ??= new THREE.Color());
      const alpha = r.getClearAlpha();
      r.setClearColor(0xffffff, 1);
      r.setRenderTarget(this.aoRt);
      r.clear();
      r.setClearColor(this._clear, alpha);
    } else if (opts.ao) {
      const u = this.aoMat.uniforms;
      u.d.value = this.scene.depthTexture;
      u.iP.value.copy(camera.projectionMatrixInverse);
      u.res.value.copy(this.size);
      u.projY.value = camera.projectionMatrix.elements[5] * 0.5;
      this.blit(this.aoMat, this.aoRt);
    }
    if (opts.bloom && mips.length) {
      let src = this.scene;
      down.uniforms.thr.value = this.threshold ?? 1.0;
      for (const m of mips) {
        down.uniforms.t.value = src.texture;
        down.uniforms.px.value.set(1 / src.width, 1 / src.height);
        this.blit(down, m);
        down.uniforms.thr.value = 0;
        src = m;
      }
      for (let n = mips.length - 1; n > 0; n--) {
        up.uniforms.t.value = mips[n].texture;
        up.uniforms.px.value.set(1 / mips[n].width, 1 / mips[n].height);
        up.uniforms.k.value = 0.85;
        this.blit(up, mips[n - 1]);
      }
    }
    const u = final.uniforms;
    u.t.value = this.scene.texture;
    u.b.value = mips[0]?.texture ?? null;
    u.ao.value = this.aoRt?.texture ?? null;
    if (this.aoRt) u.aoPx.value.set(1 / this.aoRt.width, 1 / this.aoRt.height);
    u.exposure.value = r.toneMappingExposure;
    u.time.value = (performance.now() / 1000) % 60;
    this.blit(final, null);
    r.autoClear = clear;
    r.shadowMap.autoUpdate = sh;
    info.autoReset = auto;
  }

  dispose() {
    this.free();
    for (const m of [this.down, this.up, this.aoMat, this.final]) m.dispose();
    this.quad.geometry.dispose();
  }
}
