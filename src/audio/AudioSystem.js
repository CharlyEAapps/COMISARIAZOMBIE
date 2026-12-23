import * as THREE from 'three';
import config from '../data/config.json';
import { SCENARIO_DATA } from '../core/Scenario.js';
import { RECIPES, renderRecipe } from './Synth.js';
import { Music } from './Music.js';
import { Mixer, cutoffFor } from './Mixer.js';
import { Ambience } from './Ambience.js';
import { roomAt, ROOM_BY_ID } from '../systems/Station.js';
import { PHASE } from '../systems/DayNight.js';

const cfg = SCENARIO_DATA.audio;

const STORE_KEY = 'turno-de-noche.audio';
const BASE = import.meta.env?.BASE_URL ?? '/';
const MATERIAL_SOUND = { madera: 'hit_wood', metal: 'hit_metal', blando: 'hit_soft', hormigon: 'hit_concrete' };
const CAST_SOUND = { scream: 'neighbour_scream', heal: 'heal_pulse', summon: 'summon_horn' };
const HIT_OPTS = { vol: cfg.ambient.hitVolume };
const HIT_FP = { vol: config.firstPerson.hit.volume }, KILL_FP = { vol: config.firstPerson.hit.killVolume }, HEAD_FP = { vol: config.firstPerson.hit.headVolume, rate: config.firstPerson.hit.headRate }; // en primera persona pega más
const BOSS_OPTS = { rate: cfg.ambient.bossVoiceRate };
const DEFAULT_VOICE = cfg.zombieVoices.caminante;
const _o = { vol: 1, rate: 1, lp: 1 };

/** Material de una pieza para su sonido de golpe (según tipo y nivel). */
export function structureMaterial(type, level) {
  if (type === 'sacos') return 'blando';
  if (type === 'barricada') return ['madera', 'metal', 'hormigon'][level] ?? 'madera';
  return 'metal';
}

/**
 * ¿Hay que usar MP3 en lugar de OGG? Safari/iOS no decodifica bien OGG Vorbis con
 * decodeAudioData, así que se usa MP3 si el navegador no declara soporte de Vorbis o es Safari.
 * @param {string} canPlayOgg resultado de `new Audio().canPlayType('audio/ogg; codecs="vorbis"')`
 * @param {string} userAgent
 */
export function preferMp3(canPlayOgg, userAgent = '') {
  if (!canPlayOgg) return true;
  const safari = /safari/i.test(userAgent) && !/chrome|chromium|crios|fxios|edg|android/i.test(userAgent);
  const iosWebkit = /iphone|ipad|ipod/i.test(userAgent);
  return safari || iosWebkit;
}

/** Cambia la extensión de audio de una URL (`audio/x.ogg` → `audio/x.mp3`). */
export function withAudioExt(url, ext) {
  return url.replace(/\.(ogg|mp3)$/i, '.' + ext);
}

function detectMp3() {
  try {
    return preferMp3(new Audio().canPlayType('audio/ogg; codecs="vorbis"'), navigator.userAgent);
  } catch { return true; }
}

/**
 * Pasos de una recarga: [[progreso 0..1, sonido], ...]. En la escopeta entra un cartucho por cada
 * hueco (hasta `maxShells`); el resto usa la secuencia fija de su arma.
 */
export function reloadSteps(id, missing, table = cfg.reloads) {
  const r = table[id];
  if (!r) return null;
  if (!r.shells) return r.steps;
  const n = Math.max(1, Math.min(r.shells.max, missing)), [a, b] = r.shells.span, out = [];
  for (let i = 0; i < n; i++) out.push([a + (b - a) * (n === 1 ? 0.5 : i / (n - 1)), r.shells.sound]);
  return out.concat(r.steps);
}

/** Índice de la primera muestra audible (los MP3 añaden silencio al principio y retrasarían el golpe). */
export function leadIn(data, threshold = 0.01) {
  let i = 0;
  while (i < data.length && Math.abs(data[i]) < threshold) i++;
  return i < data.length ? i : 0;
}

/** Escala el buffer para que su pico sea `peak` (iguala sonidos sintetizados y grabados). */
export function normalize(buffer, peak) {
  let max = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > max) max = a; }
  }
  if (max < 1e-6) return buffer;
  const k = peak / max;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= k;
  }
  return buffer;
}

/** Volúmenes guardados (solo números entre 0 y 1; lo demás se ignora). */
function loadVolumes() {
  let raw;
  try { raw = JSON.parse(localStorage.getItem(STORE_KEY)); } catch { return {}; }
  const out = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) if (typeof v === 'number' && v >= 0 && v <= 1) out[k] = v;
  }
  return out;
}

// Audio del juego: efectos posicionales (THREE.PositionalAudio, el oyente va con el policía y
// orientado como la cámara), sonidos de interfaz sin posición y música de día y noche, con
// volúmenes separados que se guardan en el navegador. Los efectos se sintetizan al arrancar
// (Synth.js) y los archivos CC0 de public/audio sustituyen o amplían los grupos.
export class AudioSystem {
  constructor(game) {
    this.game = game;
    this.cfg = cfg;
    this.volumes = { ...cfg.volumes, ...loadVolumes() };
    this.buffers = new Map();
    this.ready = false;
    this.enabled = typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
    if (!this.enabled) return;

    this.listener = new THREE.AudioListener();
    game.scene.add(this.listener);
    const ctx = this.ctx = this.listener.context;
    this.mixer = new Mixer(ctx, this.listener, cfg.mix);
    this.sfxBus = this.mixer.sfxBus;
    this.musicBus = this.mixer.musicBus;
    this.applyQuality(game.qualityName);
    this.blade = new Ambience(ctx, this.sfxBus, { ...cfg.ambience, beds: { saber: cfg.saber } });
    this.bladeT = 0; this.bladeYaw = 0; this.lastWeapon = '';
    this.ambience = new Ambience(ctx, this.mixer.ambBus, cfg.ambience);
    this.applyVolumes();

    const mk = (positional) => {
      const a = positional ? new THREE.PositionalAudio(this.listener) : new THREE.Audio(this.listener);
      a.gain.disconnect();
      a.gain.connect(this.sfxBus);
      if (positional) {
        a.setDistanceModel(cfg.distanceModel);
        a.setRefDistance(cfg.refDistance);
        a.setRolloffFactor(cfg.rolloff);
        a.setMaxDistance(cfg.maxDistance);
        // Paneo sencillo: con 28 voces, el HRTF por defecto cuesta mucho en un móvil.
        a.panner.panningModel = 'equalpower';
        const lp = a.userData.lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cfg.mix.distance.open; a.setFilter(lp);
        const send = a.userData.send = ctx.createGain(); send.gain.value = 0; a.gain.connect(send); send.connect(this.mixer.send);
      }
      a.userData.name = '';
      a.userData.t = 0;
      a.userData.pri = 0;
      game.scene.add(a);
      return a;
    };
    this.positional = Array.from({ length: cfg.voices.positional }, () => mk(true));
    this.flat = Array.from({ length: cfg.voices.flat }, () => mk(false));
    this.music = new Music(ctx, this.musicBus, cfg.music);
    this.groups = new Map(Object.entries(cfg.groups));

    // Los navegadores no dejan sonar nada hasta el primer gesto del usuario.
    this.unlocked = false;
    this._unlock = () => {
      this.unlocked = true;
      if (ctx.state !== 'running' && ctx.state !== 'closed' && !document.hidden) ctx.resume().catch(() => {});
    };
    window.addEventListener('pointerdown', this._unlock);
    window.addEventListener('keydown', this._unlock);
    // iOS solo desbloquea el AudioContext con touchend/click (pointerdown no basta).
    window.addEventListener('touchend', this._unlock);
    window.addEventListener('click', this._unlock);
    // Con la pestaña oculta no suena nada (ni la música de fondo).
    this._visibility = () => {
      if (ctx.state === 'closed') return;
      if (document.hidden) ctx.suspend().catch(() => {});
      else if (this.unlocked) ctx.resume().catch(() => {});
    };
    document.addEventListener('visibilitychange', this._visibility);

    this.groanTimer = 0;
    this.roarTimer = 0;
    this.heartTimer = 0;
    this.lastStep = 0;
    this.repeats = [];
    this.lastPick = new Map();
    this.reload = null;    // recarga en curso: { w, steps, i }
    this.world = { on: false, inside: false, night: 0, rain: 0, power: true, horde: 0, side: 0 };
    this.inside = this.insideMap(game.grid);
    this.load();
    this.bindEvents();
  }

  // ------------------------------------------------------------------ carga
  async load() {
    await Promise.all(Object.keys(RECIPES).map(async (name) => {
      try { this.buffers.set(name, normalize(await renderRecipe(name), cfg.normalizePeak)); } catch (e) { console.warn('Audio: receta', name, e); }
    }));
    this.ready = true;
    // Formato: MP3 si el navegador no lee OGG (Safari/iOS); si el OGG falla al decodificar, se reintenta con MP3.
    let mp3 = this.useMp3 = detectMp3();
    const fetchExt = async (url, ext) => {
      const u = withAudioExt(url, ext);
      const res = await fetch(BASE + u);
      if (!res.ok) throw new Error(`${res.status} ${u}`);
      return this.ctx.decodeAudioData(await res.arrayBuffer());
    };
    const fetchBuf = async (url) => {
      if (mp3) return fetchExt(url, 'mp3');
      try { return await fetchExt(url, 'ogg'); } catch {
        const buf = await fetchExt(url, 'mp3');
        mp3 = this.useMp3 = true; // el resto de archivos ya van directos en MP3
        return buf;
      }
    };
    await Promise.all(Object.entries(cfg.files).map(async ([name, url]) => {
      try { this.buffers.set(name, normalize(this.trim(await fetchBuf(url), name), cfg.normalizePeak)); } catch (e) { console.warn('Audio: archivo', url, e.message); }
    }));
    for (const [mode, url] of Object.entries(cfg.music.files)) {
      try { this.music.setTrack(mode, await fetchBuf(url)); } catch (e) { console.warn('Audio: música', url, e.message); }
    }
  }

  applyQuality(name) {
    if (this.enabled) this.mixer.echo(!cfg.mix.reverb.offIn.includes(name));
  }

  /** Quita el silencio inicial de un efecto (los bucles de ambiente se dejan tal cual). */
  trim(buffer, name) {
    if (name.startsWith('amb_')) return buffer;
    const cut = leadIn(buffer.getChannelData(0)) - Math.floor(buffer.sampleRate * 0.001);
    if (cut < buffer.sampleRate * 0.003) return buffer;
    const out = this.ctx.createBuffer(buffer.numberOfChannels, buffer.length - cut, buffer.sampleRate);
    for (let c = 0; c < buffer.numberOfChannels; c++) out.getChannelData(c).set(buffer.getChannelData(c).subarray(cut));
    return out;
  }

  /** Celdas bajo techo (1) y al aire libre (0). */
  insideMap(grid) {
    const m = new Uint8Array(grid.w * grid.h);
    for (let k = 0; k < m.length; k++) m[k] = grid.tiles[grid.chars[k]]?.floor === 'interior' || roomAt(k % grid.w, (k / grid.w) | 0) ? 1 : 0;
    return m;
  }

  isInside(x, z) {
    const g = this.game.grid, i = g.cellX(x), j = g.cellZ(z);
    return g.inBounds(i, j) && this.inside[g.index(i, j)] === 1;
  }

  // ------------------------------------------------------------------ volumen
  applyVolumes() {
    const v = this.volumes;
    this.listener.setMasterVolume(v.master);
    this.mixer.volumes(v);
  }

  /** @param {'master'|'music'|'sfx'|'ambient'} kind */
  setVolume(kind, value) {
    this.volumes[kind] = value;
    if (!this.enabled) return;
    this.applyVolumes();
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.volumes)); } catch { /* sin almacenamiento */ }
  }

  // ------------------------------------------------------------------ reproducción
  /** Nombre concreto de un sonido (los grupos eligen una variante al azar entre las cargadas). */
  resolve(name) {
    const g = this.groups.get(name);
    if (!g) return this.buffers.has(name) ? name : null;
    // Nunca dos veces seguidas la misma toma: es lo que más delata un sonido repetido.
    let pick = null, seen = 0;
    const last = this.lastPick.get(name);
    for (const m of g) if ((m !== last || g.length === 1) && this.buffers.has(m) && Math.random() * ++seen < 1) pick = m;
    if (pick) this.lastPick.set(name, pick);
    // Si no ha cargado ningún archivo del grupo, la versión sintetizada.
    const fb = cfg.fallbacks[name];
    if (!pick && fb) for (const m of fb) if (this.buffers.has(m) && Math.random() * ++seen < 1) pick = m;
    return pick ?? (this.buffers.has(name) ? name : null);
  }

  /**
   * Reproduce `name` en (x, z) (o sin posición si x es undefined).
   * @param {{vol?:number, rate?:number, lp?:number}} [o] lp: factor del filtro (menor = más apagado)
   */
  /** Sonido de obra: en el plano suena siempre cerca, aunque la pieza esté en la otra punta. */
  playBuild(name, s) {
    if (this.game.build?.planning) this.play(name); else this.play(name, s.cx, s.cz);
  }

  play(name, x, z, o) {
    if (!this.ready || !this.enabled || this.ctx.state !== 'running') return;
    if (x !== undefined && !Number.isFinite(x + z)) { console.warn('Audio: posición no válida', name); return; }
    const s = cfg.sounds[name] ?? {};
    const now = this.ctx.currentTime;
    const pool = x === undefined ? this.flat : this.positional;
    // Límites: tiempo mínimo entre repeticiones y voces a la vez del mismo sonido.
    let count = 0, oldest = null;
    for (const v of pool) {
      if (v.isPlaying && v.userData.name === name) {
        count++;
        if (now - v.userData.t < (s.min ?? 0)) return;
      }
    }
    if (count >= (s.max ?? 4)) return;
    const real = this.resolve(name);
    if (!real) return;
    // Sin voces libres se corta la menos importante (y, a igualdad, la más antigua); nunca una más importante.
    let voice = null;
    const pri = s.pri ?? 1;
    for (const v of pool) {
      if (!v.isPlaying) { voice = v; break; }
      const u = v.userData;
      if (u.pri <= pri && (!oldest || u.pri < oldest.userData.pri || (u.pri === oldest.userData.pri && u.t < oldest.userData.t))) oldest = v;
    }
    if (!voice && !oldest) return;
    voice ??= oldest;
    if (voice.isPlaying) voice.stop();
    voice.setBuffer(this.buffers.get(real));
    const rate = (o?.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (s.rate ?? 0));
    const vol = (s.vol ?? 1) * (o?.vol ?? 1);
    voice.playbackRate = rate;
    let dist = 0;
    if (x !== undefined) {
      const lp = this.listener.position, u = voice.userData, M = cfg.mix;
      dist = Math.hypot(x - lp.x, z - lp.z);
      const cut = cutoffFor(dist, this.isInside(x, z) === this.world.inside, M.distance), soft = Math.max(M.distance.min, cut * (o?.lp ?? 1));
      u.lp.frequency.cancelScheduledValues(now); u.lp.frequency.setValueAtTime(soft, now);
      // Cuanto más lejos, más eco respecto al sonido directo.
      u.send.gain.setValueAtTime((s.echo ?? M.reverb.send) * (1 + dist / M.reverb.farther), now);
      // Posición del panner al instante (si no, se desliza desde donde sonó lo anterior).
      voice.position.set(x, cfg.sourceHeight, z);
      const p = voice.panner;
      for (const [param, v] of [[p.positionX, x], [p.positionY, cfg.sourceHeight], [p.positionZ, z]]) {
        param.cancelScheduledValues(now);
        param.setValueAtTime(v, now);
      }
    }
    voice.userData.name = name;
    voice.userData.t = now;
    voice.userData.pri = pri;
    if (s.duck && dist < cfg.mix.duck.range) this.mixer.duck(s.duck[0], s.duck[1]);
    voice.play();
    // Volumen y tono al instante (setVolume/setPlaybackRate de three se deslizan ~30 ms).
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setValueAtTime(vol, now);
    voice.source.playbackRate.cancelScheduledValues(now);
    voice.source.playbackRate.setValueAtTime(rate, now);
  }

  /** Para todas las voces (al reiniciar la partida). */
  stopAll() {
    for (const v of [...this.positional, ...this.flat]) if (v.isPlaying) v.stop();
    this.repeats.length = 0;
    this.reload = null;
    this.mixer.hold = 1;
  }

  /** Repite un sonido sin posición `times` veces cada `gap` s (sirena, alarma). */
  repeat(name, times, gap) {
    for (let k = 0; k < times; k++) this.repeats.push({ name, at: this.game.time + k * gap });
  }

  /** Un sonido dentro de `delay` s (cerrojo tras el disparo, cuerpo que cae…). */
  later(name, delay, x, z) {
    this.repeats.push({ name, at: this.game.time + delay, x, z });
  }

  /** Voz de un zombi según su tipo; `boost` la sube (al atacar). */
  zombieVoice(z, boost = 1) {
    const v = cfg.zombieVoices[z.type] ?? DEFAULT_VOICE;
    _o.vol = (v.vol ?? 1) * boost; _o.rate = (v.rate ?? 1) * (z.data.boss ? 1 : 0.94 + z.seed * 0.12); _o.lp = v.lp ?? 1;
    this.play(v.sound, z.pos.x, z.pos.z, _o);
  }

  playAt(name, pos, o) {
    this.play(name, pos.x, pos.z, o);
  }

  cellPos(k) {
    const g = this.game.grid;
    return { x: g.centerX(k % g.w), z: g.centerZ((k / g.w) | 0) };
  }

  // ------------------------------------------------------------------ eventos del juego
  bindEvents() {
    this._unsub = [];
    const bus = { on: (type, fn) => this._unsub.push(this.game.bus.on(type, fn)) };
    const P = () => this.game.player.position;
    bus.on('weapon:fired', ({ id }) => {
      this.playAt(`shot_${id}`, P());
      const a = cfg.afterShot[id];
      if (a) this.later(a[1], a[0]);
    });
    bus.on('weapon:melee', ({ hits, id }) => { this.playAt(id === 'sable' ? 'swing_sable' : 'swing', P()); if (hits) this.playAt(id === 'sable' ? 'saber_hit' : 'melee_hit', P()); });
    bus.on('weapon:overheat', () => this.play('overheat'));
    bus.on('weapon:locked', () => this.play('laser_locked'));
    bus.on('weapon:cooled', () => this.play('cooled'));
    bus.on('weapon:deflect', ({ x, z }) => this.play('deflect', x, z));
    bus.on('weapon:reload', ({ weapon: w }) => {
      const steps = reloadSteps(w.id, w.reserve < 0 ? w.stats.magSize - w.mag : Math.min(w.reserve, w.stats.magSize - w.mag));
      this.reload = steps ? { w, steps, i: 0 } : null;
      if (!steps) this.play('reload');
    });
    bus.on('weapon:reloaded', ({ weapon: w }) => {
      if (this.reload?.w === w) { this.stepReload(1); this.reload = null; } else this.play('reloaded');
    });
    bus.on('weapon:acquired', () => this.play('acquire'));
    bus.on('weapon:switched', ({ id }) => {
      if (this.lastWeapon === 'sable' && id !== 'sable') this.play('saber_off');
      this.lastWeapon = id;
      this.play(id === 'sable' ? 'saber_on' : 'switch');
    });
    bus.on('weapon:empty', () => this.play('empty'));
    bus.on('grenade:thrown', () => this.playAt('grenade_throw', P()));
    bus.on('zombie:hit', ({ zombie }) => this.playAt('hit_flesh', zombie.pos, this.game.fp?.applied ? HIT_FP : HIT_OPTS));
    bus.on('zombie:head', ({ zombie }) => this.playAt('melee_hit', zombie.pos, HEAD_FP));
    bus.on('zombie:attack', ({ zombie }) => this.zombieVoice(zombie, cfg.ambient.attackBoost));
    bus.on('zombie:cast', ({ zombie, kind }) => this.playAt(zombie.data?.cast?.sound ?? CAST_SOUND[kind], zombie.pos));
    bus.on('luigi:bark', (e) => this.playAt('luigi_bark', e?.pos ?? this.game.despacho.luigi.pos));
    bus.on('luigi:yelp', (e) => this.playAt('luigi_yelp', e?.pos ?? this.game.despacho.luigi.pos));
    bus.on('weather:thunder', () => this.play('thunder'));
    bus.on('zombie:blocked', ({ zombie }) => this.playAt('hit_shield', zombie.pos));
    bus.on('zombie:killed', ({ type, x, z, selfDestruct }) => {
      if (SCENARIO_DATA.zombies[type]?.boss) this.play('boss_death', x, z, BOSS_OPTS);
      else if (!selfDestruct) this.play(type === 'perro' ? 'dog_yelp' : 'zombie_death', x, z);
      if (!selfDestruct && this.game.fp?.applied) this.play('melee_hit', x, z, KILL_FP);
      if (!selfDestruct) this.later('body_fall', cfg.ambient.fallDelay, x, z);
    });
    bus.on('boss:killed', () => this.play('victory'));
    bus.on('case:solved', () => this.play('case_solved'));
    bus.on('transformer:destroyed', () => this.play('blackout'));
    bus.on('build:mode', ({ active }) => this.play(active ? 'plan_open' : 'plan_close'));
    bus.on('player:died', () => { this.play('death_sting'); this.later('body_fall', cfg.ambient.fallDelay); });
    // Durante una llamada o un aviso de radio, la música se aparta para que se pueda leer con calma.
    bus.on('story:show', (it) => { this.mixer.hold = cfg.mix.duck[it?.kind] ?? 1; });
    bus.on('story:hide', () => { this.mixer.hold = 1; });
    bus.on('explosion', ({ x, z }) => this.play('explosion', x, z));
    bus.on('player:hurt', () => this.play('hurt'));
    bus.on('medkit:use', () => this.play('medkit'));
    bus.on('build:placed', ({ k }) => (this.game.build?.planning ? this.play('place') : this.playAt('place', this.cellPos(k))));
    bus.on('build:upgraded', ({ s }) => this.playBuild('upgrade', s));
    bus.on('build:repaired', ({ s }) => this.playBuild('repair', s));
    bus.on('build:sold', ({ s }) => this.playBuild('sell', s));
    bus.on('build:destroyed', ({ k }) => this.playAt('break', this.cellPos(k)));
    bus.on('structure:hit', ({ s, x, z }) => this.play(MATERIAL_SOUND[structureMaterial(s.type, s.level)], x, z));
    bus.on('trap', ({ kind, x, z }) => this.play(kind, x, z));
    bus.on('fence:zap', ({ s }) => this.play('zap', s.cx, s.cz));
    bus.on('turret:fired', (s) => this.play('shot_torreta', s.cx, s.cz));
    bus.on('turret:empty', (s) => this.play('turret_empty', s.cx, s.cz));
    bus.on('drone:hum', (p) => this.play('drone_hum', p.x, p.z));
    bus.on('drone:weld', (d) => this.play('drone_weld', d.pos.x, d.pos.z));
    bus.on('acid:spit', ({ x, z }) => this.play('spit', x, z));
    bus.on('acid:splash', ({ x, z }) => this.play('splash', x, z));
    bus.on('door:toggle', ({ x, z }) => this.play('door', x, z));
    bus.on('shop:open', () => this.play('ui_click'));
    bus.on('shop:close', () => this.play('ui_click'));
    bus.on('shop:bought', () => this.play('ui_buy'));
    bus.on('shop:denied', () => this.play('ui_error'));
    bus.on('interact', ({ type }) => this.play(type === 'cafetera' ? 'coffee' : 'interact'));
    bus.on('radio', () => this.play('radio'));
    bus.on('combo', () => this.play('combo'));
    bus.on('phase:atardecer', () => this.repeat('siren', cfg.ambient.sirenRepeats, cfg.ambient.sirenGap));
    // Señuelo: la sirena del coche patrulla suena donde está el coche.
    bus.on('siren', ({ id }) => {
      const it = this.game.interactions.items.find((i) => i.id === id);
      if (it) this.play('siren_car', it.x, it.z);
    });
    bus.on('phase:noche', () => this.play('night_start'));
    bus.on('night:survived', () => this.play('dawn'));
    bus.on('alarm', () => this.repeat('alarm', cfg.ambient.alarmRepeats, cfg.ambient.alarmGap));
    bus.on('boss:spawned', () => {
      this.play('boss_horn');
      const b = this.game.zombies.boss;
      if (b) this.play('boss_roar', b.pos.x, b.pos.z);
    });
    bus.on('run:start', () => this.stopAll());
  }

  // ------------------------------------------------------------------ cada frame
  update(dt) {
    if (!this.enabled) return;
    const { game } = this;
    const p = game.player;
    // Oyente sobre el policía, orientado como la cámara (izquierda/derecha de la pantalla).
    this.listener.position.set(p.position.x, cfg.listenerHeight, p.position.z);
    this.listener.quaternion.copy(game.cameraRig.camera.quaternion);

    const dn = game.dayNight;
    this.music.setMode(game.zombies.boss ? 'jefe' : dn.phase === PHASE.NIGHT ? 'noche' : 'dia');
    this.scan(dt);
    // La música crece con la horda: empieza apagada y contenida, y se abre cuando la cosa se pone fea.
    const w = this.world, A = cfg.ambient, danger = this.music.intensity = Math.min(1, Math.max(game.zombies.aliveCount / cfg.music.intensityZombies, w.horde));
    const M = cfg.mix.music, tense = this.music.mode === 'noche';
    this.mixer.update(dt, w.inside, game.state === 'paused' ? M.paused : p.alive && p.hp < p.maxHp * A.heartbeatBelow && game.state === 'playing' ? M.hurt : tense ? M.calm * (M.open / M.calm) ** danger : M.open);
    this.music.swell(tense ? M.calmLevel + (1 - M.calmLevel) * danger : 1);
    this.ambience.update(dt, w, this.buffers, this._playExtra ??= (n) => this.playAround(n));
    this.updateBlade(dt);
    if (game.state !== 'playing' || game.build?.planning) return;
    this.stepReload();

    for (let n = this.repeats.length - 1; n >= 0; n--) {
      if (game.time >= this.repeats[n].at) { const r = this.repeats[n]; this.repeats.splice(n, 1); this.play(r.name, r.x, r.z); }
    }

    // Pasos del policía (dos por ciclo de zancada).
    const step = Math.floor(p.walkPhase / Math.PI);
    if (step !== this.lastStep) {
      this.lastStep = step;
      if (p.alive && p.velocity.lengthSq() > 0.01) this.footstep(p.position.x, p.position.z);
    }

    // Gruñidos de la horda: de vez en cuando, uno de los cercanos.
    if ((this.groanTimer -= dt) <= 0) {
      this.groanTimer = A.groanInterval * (0.5 + Math.random());
      const list = game.zombies.active;
      if (list.length && Math.random() < A.groanChance) {
        const z = list[(Math.random() * list.length) | 0];
        if (z.state === 0 && Math.hypot(z.pos.x - p.position.x, z.pos.z - p.position.z) < A.groanRange) {
          this.zombieVoice(z);
        }
      }
    }
    const boss = game.zombies.boss;
    if (boss && (this.roarTimer -= dt) <= 0) {
      this.roarTimer = A.bossRoarEvery * (0.7 + Math.random() * 0.6);
      this.play('boss_roar', boss.pos.x, boss.pos.z);
    }
    // Latido con poca vida.
    if (p.alive && p.hp < p.maxHp * A.heartbeatBelow && (this.heartTimer -= dt) <= 0) {
      this.heartTimer = A.heartbeatInterval;
      this.play('heartbeat');
    }
  }

  /** Recorre la horda una vez por frame: cuánta hay cerca, por qué lado viene y los pasos de los grandes. */
  scan(dt) {
    const { game, world: w } = this, p = game.player.position, B = cfg.ambience.hordeNear, e = game.cameraRig.camera.matrixWorld.elements;
    let near = 0, side = 0;
    for (const z of game.zombies.active) {
      if (z.state !== 0) continue;
      const dx = z.pos.x - p.x, dz = z.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d < B.range) { const k = 1 - d / B.range; near += k; side += k * (dx * e[0] + dz * e[2]) / Math.max(1, d); }
      const st = cfg.stomp[z.type];
      if (st && game.state === 'playing') {
        const n = Math.floor(z.cycle * 2);
        if (n !== z.stepN) { if (z.stepN !== undefined && d < B.range && z.amp > 0.4) { _o.vol = st.vol; _o.rate = st.rate; _o.lp = 1; this.play('stomp', z.pos.x, z.pos.z, _o); } z.stepN = n; }
      }
    }
    w.on = game.state === 'playing' || game.state === 'paused';
    w.inside = this.isInside(p.x, p.z);
    w.night = game.lighting?.nightFactor ?? 0;
    w.rain = game.lighting?.atmosphere?.rain ?? game.atmosphere?.rain ?? 0;
    w.power = (game.build?.transformer?.hp ?? 1) > 0;
    w.horde = Math.min(1, near / B.full); w.side = near > 0 ? Math.max(-0.7, Math.min(0.7, side / near)) : 0;
  }

  /** Paso de Carlos según lo que pisa (sala, hierba o asfalto) y si está mojado. */
  footstep(x, z) {
    const g = this.game.grid, i = g.cellX(x), j = g.cellZ(z);
    if (!g.inBounds(i, j)) return;
    const room = roomAt(i, j), floor = room ? ROOM_BY_ID[room].floor : g.tiles[g.chars[g.index(i, j)]].floor;
    const s = cfg.floors[floor] ?? cfg.floors.default;
    this.play(s.sound, x, z, s);
    if (!this.world.inside && this.world.rain > 0.3) this.play('step_wet', x, z);
  }

  /** Zumbido del sable en la mano: sube de tono al girar o correr y calla en pausa o al guardarlo. */
  updateBlade(dt) {
    if ((this.bladeT -= dt) > 0) return;
    this.bladeT = cfg.ambience.every;
    const { game } = this, p = game.player, on = game.state === 'playing' && p.alive && game.weapons.weapon.id === 'sable';
    this.blade.set('saber', on ? 1 : 0, 0, 0, this.buffers);
    const turn = Math.abs(Math.atan2(Math.sin(p.facing - this.bladeYaw), Math.cos(p.facing - this.bladeYaw)));
    this.bladeYaw = p.facing;
    const src = this.blade.beds.saber.source;
    if (src) src.playbackRate.setTargetAtTime(1 + Math.min(cfg.saber.maxSway, cfg.saber.sway * (turn + p.velocity.length() * 0.06)), this.ctx.currentTime, 0.12);
  }

  /** Detalle de ambiente en un punto cualquiera, lejos. */
  playAround(name) {
    const a = Math.random() * Math.PI * 2, p = this.game.player.position, r = cfg.ambience.extraDistance;
    this.play(name, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r);
  }

  /** Suelta los pasos de la recarga que tocan (`q`: progreso; por defecto, el del arma). */
  stepReload(q) {
    const r = this.reload;
    if (!r) return;
    if (q === undefined) {
      if (r.w !== this.game.weapons.weapon || r.w.reloading <= 0) { this.reload = null; return; } // cambio de arma: se corta
      q = 1 - r.w.reloading / r.w.reloadTotal;
    }
    while (r.i < r.steps.length && r.steps[r.i][0] <= q) this.play(r.steps[r.i++][1]);
  }

  dispose() {
    if (!this.enabled) return;
    window.removeEventListener('pointerdown', this._unlock);
    window.removeEventListener('keydown', this._unlock);
    window.removeEventListener('touchend', this._unlock);
    window.removeEventListener('click', this._unlock);
    document.removeEventListener('visibilitychange', this._visibility);
    for (const off of this._unsub) off();
    this.music.dispose();
    this.ambience.dispose();
    this.blade.dispose();
    for (const v of [...this.positional, ...this.flat]) {
      if (v.isPlaying) v.stop();
      this.game.scene.remove(v);
    }
    this.game.scene.remove(this.listener);
    // El AudioContext es el global de three (compartido): no se cierra, solo se suspende.
    this.ctx.suspend().catch(() => {});
  }
}
