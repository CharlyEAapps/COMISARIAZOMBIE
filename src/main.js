import { Game } from './core/Game.js';
import { loadCharacters } from './render/gfx/Characters.js';
import charsUrl from './assets/chars.bin?url';
import colegioUrl from './assets/chars-colegio.bin?url';
import { SCENARIO } from './core/Scenario.js';

/** Personajes propios de cada escenario (se suman a los comunes). */
const EXTRA_CHARS = { colegio: [colegioUrl] };

// Los modelos de los personajes se cargan antes de crear el juego (los precachea el service worker).
const boot = document.getElementById('boot');
try {
  await loadCharacters(charsUrl, ...(EXTRA_CHARS[SCENARIO.id] ?? []));
} catch (e) {
  boot.lastElementChild.textContent = 'No se han podido cargar los personajes. Comprueba la conexión y vuelve a abrir el juego.';
  throw e;
}

const game = new Game({
  canvas: document.getElementById('game-canvas'),
  uiRoot: document.getElementById('ui-root'),
});

boot.remove();

// Acceso para depuración y para el agente de QA.
window.__game = game;

// PWA: service worker solo en producción (en dev estorbaría con la caché) y con ruta relativa,
// para que valga tanto en la raíz como en una subruta (GitHub Pages).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    try {
      navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker:', e));
    } catch (e) {
      console.warn('Service worker:', e);
    }
  });
}
