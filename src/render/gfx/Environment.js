import * as THREE from 'three';

// Entornos de iluminación por imagen (reflejos y luz de cielo), generados por código: un cielo en
// degradado con "ventanas" de luz, prefiltrado con PMREM. Uno por hora del día.
const SKIES = {
  dia: { top: 0x6fa3dd, mid: 0xcfe2f0, low: 0x7d7a70, boxes: [[0xfff2d8, 9, -0.5, 0.75, 0.3, 0.34], [0xeaf4ff, 2.2, 0.8, 0.6, -0.4, 0.5]] },
  atardecer: { top: 0x4a5a92, mid: 0xf0a070, low: 0x54443c, boxes: [[0xff9a50, 9, 0.85, 0.28, 0.2, 0.4], [0xc6a0d0, 1.4, -0.7, 0.6, -0.3, 0.5]] },
  noche: { top: 0x0b1530, mid: 0x25365f, low: 0x0c0f18, boxes: [[0xaec6ff, 3.2, 0.3, 0.8, 0.25, 0.16], [0xffb870, 1.1, -0.8, 0.22, 0.3, 0.34], [0x6f9cff, 0.7, 0.8, 0.3, -0.5, 0.4]] },
};

export function buildEnvironments(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const out = {};
  for (const [name, s] of Object.entries(SKIES)) {
    const scene = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false,
      uniforms: {
        top: { value: new THREE.Color(s.top) }, mid: { value: new THREE.Color(s.mid) }, low: { value: new THREE.Color(s.low) },
        bc: { value: [0, 1, 2].map((k) => (s.boxes[k] ? new THREE.Color(s.boxes[k][0]).multiplyScalar(s.boxes[k][1]) : new THREE.Color(0))) },
        bd: { value: [0, 1, 2].map((k) => { const b = s.boxes[k] ?? [0, 0, 0, 1, 0, 0.01]; const v = new THREE.Vector3(b[2], b[3], b[4]).normalize(); return new THREE.Vector4(v.x, v.y, v.z, b[5]); }) },
      },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 top, mid, low; uniform vec3 bc[3]; uniform vec4 bd[3];
        void main(){ vec3 n = normalize(d); vec3 c = n.y > 0. ? mix(mid, top, pow(n.y, .6)) : mix(mid * .7, low, smoothstep(0., .25, -n.y));
          for (int i = 0; i < 3; i++) { float a = acos(clamp(dot(n, bd[i].xyz), -1., 1.)); c += bc[i] * smoothstep(bd[i].w, bd[i].w * .55, a); }
          gl_FragColor = vec4(c, 1.); }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat);
    scene.add(sky);
    out[name] = pm.fromScene(scene, 0.02, 0.1, 50);
    sky.geometry.dispose(); mat.dispose();
  }
  pm.dispose();
  return out;
}
