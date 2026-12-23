import registry from '../data/escenarios.json';
import map from '../data/map.json';
import station from '../data/station.json';
import despacho from '../data/despacho.json';
import missions from '../data/missions.json';
import props from '../data/props.json';
import zombies from '../data/zombies.json';
import waves from '../data/waves.json';
import humor from '../data/humor.json';
import story from '../data/story.json';
import familia from '../data/familia.json';
import shop from '../data/shop.json';
import interactions from '../data/interactions.json';
import meta from '../data/meta.json';
import audio from '../data/audio.json';
import textos from '../data/textos.json';
import colegioMap from '../data/colegio/map.json';
import colegioStation from '../data/colegio/station.json';
import colegioPatch from '../data/colegio/ajustes.json';
import colegioProps from '../data/colegio/props.json';
import colegioMisiones from '../data/colegio/misiones.json';
import colegioZombis from '../data/colegio/zombis.json';
import colegioTextos from '../data/colegio/textos.json';
import colegioHistoria from '../data/colegio/historia.json';

// Escenario activo: el único sitio que decide con qué mapa y datos arranca el juego. Se elige UNA
// vez, al cargar la página (muchos módulos precalculan cosas con las salas), así que cambiar de
// escenario en el menú guarda la elección y recarga. Los datos comunes (precios, equilibrado) son los
// de siempre; cada escenario aporta su mapa, sus salas y lo que cambia: zombis, oleadas, historia,
// humor, tiendas y misiones. Los textos comunes que nombran la comisaría se adaptan con `palabras`.

export const SCENARIOS = registry.list;

/** Copia de `base` con los cambios de `patch` (objetos: se mezclan; listas y valores: se sustituyen). */
export function mergeData(base, patch) {
  if (patch === undefined) return base;
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(base) || !isObj(patch)) return patch;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = mergeData(base[k], v);
  return out;
}

/** Copia de `v` con las parejas [de, a] de `words` cambiadas en todos sus textos (no en las claves). */
export function reword(v, words) {
  if (typeof v === 'string') return words.reduce((t, [from, to]) => t.replaceAll(from, to), v);
  if (Array.isArray(v)) return v.map((x) => reword(x, words));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, reword(x, words)]));
  return v;
}

/** Tipos de zombi nuevos: `like` hereda del tipo común indicado (mismo equilibrado) y el resto lo cambia. */
export function deriveZombies(base, patch) {
  const out = { ...base };
  for (const [id, { like, ...d }] of Object.entries(patch)) out[id] = mergeData(like ? base[like] : base[id], d);
  return out;
}

/** Cambia el texto de humor de los artículos de la tienda por su `id`. */
const withFlavors = (data, flavors) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k,
  Array.isArray(v) ? v.map((it) => (flavors[it?.id] ? { ...it, flavor: flavors[it.id] } : it)) : v]));

const DATA = {
  comisaria: () => ({ map, station, despacho, missions, props, zombies, waves, humor, story, familia, shop, interactions, meta, audio, textos, words: [] }),
  colegio: () => {
    const T = colegioTextos, words = T.palabras, own = (base, patch) => mergeData(reword(base, words), patch);
    return {
      map: colegioMap, station: colegioStation, props: colegioProps, words,
      despacho: own(despacho, colegioPatch.despacho), missions: own(missions, colegioMisiones),
      zombies: deriveZombies(zombies, colegioZombis.zombies), waves: mergeData(waves, colegioZombis.waves),
      audio: mergeData(audio, colegioZombis.audio),
      story: { ...mergeData(story, colegioHistoria), speakers: colegioHistoria.speakers },
      humor: mergeData(humor, T.humor), shop: withFlavors(own(shop, T.shop), T.flavors), familia: own(familia, T.familia),
      interactions: own(interactions, T.interactions), meta: own(meta, T.meta), textos: own(textos, T.textos),
    };
  },
};

const valid = (id) => (SCENARIOS.some((s) => s.id === id) ? id : null);

/** Elección: tests (__ESCENARIO) → ?escenario=… (pruebas) → la guardada en el menú → la primera. */
function pick() {
  const forced = valid(globalThis.__ESCENARIO);
  if (forced) return forced;
  try {
    const q = valid(new URLSearchParams(globalThis.location?.search ?? '').get('escenario'));
    return q ?? valid(globalThis.localStorage?.getItem(registry.storageKey)) ?? SCENARIOS[0].id;
  } catch { return SCENARIOS[0].id; }
}

export const SCENARIO = SCENARIOS.find((s) => s.id === pick());
export const SCENARIO_DATA = DATA[SCENARIO.id]();

/** Un texto común, con las palabras del escenario activo. */
export const localize = (text) => (text ? reword(text, SCENARIO_DATA.words) : text);

/** Guarda el escenario elegido y recarga la página con él. @returns {boolean} si se ha podido */
export function changeScenario(id) {
  if (!valid(id) || id === SCENARIO.id) return false;
  try { globalThis.localStorage.setItem(registry.storageKey, id); } catch { /* sin guardado: va por la URL */ }
  const url = new URL(globalThis.location.href);
  url.searchParams.delete('escenario');
  let stored = null;
  try { stored = globalThis.localStorage.getItem(registry.storageKey); } catch { /* bloqueado */ }
  if (stored !== id) url.searchParams.set('escenario', id);
  if (url.href === globalThis.location.href) globalThis.location.reload();
  else globalThis.location.replace(url.href);
  return true;
}
