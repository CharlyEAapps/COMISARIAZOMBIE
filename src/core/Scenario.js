import registry from '../data/escenarios.json';
import map from '../data/map.json';
import station from '../data/station.json';
import despacho from '../data/despacho.json';
import missions from '../data/missions.json';
import props from '../data/props.json';
import colegioMap from '../data/colegio/map.json';
import colegioStation from '../data/colegio/station.json';
import colegioPatch from '../data/colegio/ajustes.json';
import colegioProps from '../data/colegio/props.json';

// Escenario activo: el único sitio que decide con qué mapa y datos arranca el juego. Se elige UNA
// vez, al cargar la página (muchos módulos precalculan cosas con las salas), así que cambiar de
// escenario en el menú guarda la elección y recarga. Los datos comunes (precios, textos, equilibrado)
// son los de siempre; cada escenario solo aporta su mapa, sus salas y los ajustes que cambian.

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

const DATA = {
  comisaria: () => ({ map, station, despacho, missions, props }),
  colegio: () => ({
    map: colegioMap, station: colegioStation, props: colegioProps,
    despacho: mergeData(despacho, colegioPatch.despacho), missions: mergeData(missions, colegioPatch.missions),
  }),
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
