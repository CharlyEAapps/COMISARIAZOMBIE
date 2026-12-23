import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import audio from '../src/data/audio.json';
import { RECIPES } from '../src/audio/Synth.js';
import zombies from '../src/data/zombies.json';
import weapons from '../src/data/weapons.json';
import { structureMaterial, reloadSteps, leadIn } from '../src/audio/AudioSystem.js';
import { cutoffFor } from '../src/audio/Mixer.js';

const known = (name) => !!RECIPES[name] || !!audio.files[name] || !!audio.groups[name];

describe('Audio: datos', () => {
  it('cada sonido configurado existe como receta, archivo o grupo', () => {
    for (const name of Object.keys(audio.sounds)) expect(known(name), name).toBe(true);
  });

  it('cada miembro de un grupo existe como receta o archivo', () => {
    for (const [g, list] of Object.entries(audio.groups)) {
      for (const m of list) expect(!!RECIPES[m] || !!audio.files[m], `${g} → ${m}`).toBe(true);
    }
  });

  it('los archivos y la música existen en public/', () => {
    for (const url of [...Object.values(audio.files), ...Object.values(audio.music.files)]) {
      expect(fs.existsSync(`public/${url}`), url).toBe(true);
    }
  });

  it('las recetas tienen duración positiva', () => {
    for (const [name, [dur, fn]] of Object.entries(RECIPES)) {
      expect(dur, name).toBeGreaterThan(0);
      expect(typeof fn).toBe('function');
    }
  });

  it('el material de los golpes depende del tipo y nivel de la pieza', () => {
    expect(structureMaterial('barricada', 0)).toBe('madera');
    expect(structureMaterial('barricada', 1)).toBe('metal');
    expect(structureMaterial('barricada', 2)).toBe('hormigon');
    expect(structureMaterial('sacos', 1)).toBe('blando');
    expect(structureMaterial('puerta', 0)).toBe('metal');
  });
});

describe('Audio: mezcla y ambiente', () => {
  it('cada OGG tiene su copia MP3 para el iPhone', () => {
    for (const url of [...Object.values(audio.files), ...Object.values(audio.music.files)]) expect(fs.existsSync(`public/${url.replace('.ogg', '.mp3')}`), url).toBe(true);
  });

  it('todo sonido que se nombra en los datos existe y tiene volumen', () => {
    const names = [
      ...Object.values(audio.zombieVoices).map((v) => v.sound), ...Object.values(audio.floors).map((f) => f.sound),
      ...Object.values(audio.afterShot).map((a) => a[1]), ...Object.values(audio.reloads).flatMap((r) => [...(r.steps ?? []).map((s) => s[1]), r.shells?.sound]),
    ].filter((n) => n && n.length > 1);
    expect(names.length).toBeGreaterThan(25);
    for (const n of names) { expect(known(n), n).toBe(true); expect(audio.sounds[n], n).toBeTruthy(); }
    for (const b of Object.values(audio.ambience.beds)) expect(audio.files[b.sound], b.sound).toBeTruthy();
  });

  it('todos los zombis tienen voz propia y todas las armas de fuego, varias tomas', () => {
    for (const [id, z] of Object.entries(zombies)) if (z?.hp) expect(audio.zombieVoices[id], id).toBeTruthy();
    for (const id of ['pistola', 'escopeta', 'subfusil', 'fusil', 'francotirador']) { expect(weapons[id]).toBeTruthy(); expect(audio.groups[`shot_${id}`].length, id).toBeGreaterThan(1); }
  });

  it('la recarga va en orden y la escopeta mete un cartucho por hueco', () => {
    for (const id of ['pistola', 'subfusil', 'fusil', 'francotirador', 'escopeta']) {
      const s = reloadSteps(id, 6);
      for (let i = 1; i < s.length; i++) expect(s[i][0], id).toBeGreaterThan(s[i - 1][0]);
      expect(s.at(-1)[0]).toBeLessThan(1);
    }
    const shells = (n) => reloadSteps('escopeta', n).filter((s) => s[1] === 'rel_shell').length;
    expect([shells(1), shells(3), shells(20)]).toEqual([1, 3, audio.reloads.escopeta.shells.max]);
    expect(reloadSteps('taser', 3)).toBe(null);
  });

  it('lejos o tras un muro, el sonido llega más apagado', () => {
    const D = audio.mix.distance;
    expect(cutoffFor(0, true, D)).toBe(D.open);
    expect(cutoffFor(30, true, D)).toBeLessThan(cutoffFor(12, true, D));
    expect(cutoffFor(3, false, D)).toBe(D.wall);
    expect(cutoffFor(500, true, D)).toBe(D.min);
  });

  it('se salta el silencio inicial que añade el MP3', () => {
    const d = new Float32Array(100); d[40] = 0.5;
    expect(leadIn(d)).toBe(40);
    expect(leadIn(new Float32Array(10))).toBe(0);
  });
});
