import * as THREE from 'three';
import { Renderer } from './Renderer.js';
import config from '../data/config.json';
import url from '../assets/chars.bin?url';
import colegioUrl from '../assets/chars-colegio.bin?url';
import cercaUrl from '../assets/chars-cerca.bin?url';
import { loadCharacters, BoneTexture, characterMaterial, characterDepthMaterial, CharacterMesh, NB, charUniforms, character } from './gfx/Characters.js';
import { makeRig, Pose, frames, solve, B } from './gfx/Rig.js';
import * as Gait from './gfx/Gait.js';
import * as ZA from './gfx/ZombieAnim.js';

// Página de desarrollo: ruleta de personajes. window.show(ids, { yaw, dist, y, pose, cols }).
await loadCharacters(url, colegioUrl, cercaUrl);
const canvas = document.getElementById('c');
const R = new Renderer(canvas, config.quality.presets.alta);
R.autoScale = false;
R.scene.background.set(0x39424e); R.scene.fog = null;
R.scene.environmentIntensity = 0.7; R.hemi.intensity = 0.5; R.sun.intensity = 3; R.sunHeight = 34;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.9 }));
floor.receiveShadow = true; R.scene.add(floor);
const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 80);
const bones = new BoneTexture(64), u = { uBones: { value: bones.tex } }, mat = characterMaterial(u), matNear = characterMaterial(u, true), dep = characterDepthMaterial(u);
let meshes = [];
window.show = (ids, { yaw = 0.5, dist = 5, y = 1, x = 0, pitch = 0.12, pose = null, gap = 0.95, lo = false, eyes = 0.6 } = {}) => {
  for (const m of meshes) m.dispose();
  meshes = []; charUniforms.uEyes.value = eyes;
  ids.forEach((id, k) => {
    const m = new CharacterMesh(id, 1, u, id.endsWith('+') ? matNear : mat, dep), rig = makeRig(character(id).joints, character(id).rig, character(id)), P = new Pose();
    P.x = (k - (ids.length - 1) / 2) * gap; P.yaw = yaw; P.clear();
    pose?.(P, k, id); frames(rig, P); solve(rig, P, bones.data, k * NB * 12);
    const c = (h) => new THREE.Color(h);
    m.add(k, c(window.skin ?? [0x8fa06a, 0x9aa37c, 0x7f9a78][k % 3]), c([0xe8e4d8, 0x7a5c3e, 0x4b5d73, 0x8c3b3b][k % 4]), c([0x2e3542, 0x3e3328][k % 2]), 0, 0, 0, k * 0.37);
    m.end(); if (lo) m.setLod(true); R.scene.add(m.mesh); meshes.push(m);
  });
  bones.flush();
  const w = innerWidth, h = innerHeight; R.resize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix();
  cam.position.set(x, y + Math.sin(pitch) * dist, Math.cos(pitch) * dist); cam.lookAt(x, y, 0);
  R.followFocus(new THREE.Vector3()); R.render(cam); R.render(cam);
};
// Tiras de fotogramas: window.strip(id, estilo, velocidad, n, estado(k), opciones) dibuja n fases seguidas.
window.anim = { B, ...Gait, ...ZA };
window.strip = (id, style, v, n, extra, opts = {}) => {
  const len = ZA.strideOf(style, v);
  window.show(Array.from({ length: n }, () => id), { yaw: Math.PI / 2, gap: 1.05, dist: 11, y: 0.8, ...opts, pose: (P, k) => {
    const s = { c: k / n, len, v, amp: 1, atk: 0, hit: 0, side: 1, seed: 0.3, t: 3 + k * 0.1, stun: 0, cast: 0, spit: 0, ...(extra?.(k / (n - 1), k) ?? {}) };
    if (opts.custom) opts.custom(P, s, k); else ZA.zombiePose(P, style, s);
    if (s.die != null) ZA.collapse(P, s.die, s.seed, style, P.yaw, P.yaw + (s.dir ?? Math.PI), 1);
  } });
};
window.ready = true;
