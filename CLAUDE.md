# Turno de Noche (juego de navegador)

Juego de supervivencia zombi en 3D (Three.js + Vite, JavaScript con módulos ES). Un policía defiende una comisaría con ciclo de día y noche, construcción de defensas, tiendas físicas y meta-progresión.

> Este proyecto NO tiene relación con el EA de trading (ORB Breakout) del `CLAUDE.md` de la carpeta superior. Ignora ese contexto aquí.

## Contexto
- Usuario: Carlos. Responder siempre en español.
- La especificación completa está en `PROMPT_JUEGO_ZOMBIS.md` (diseño, fases, agentes). El estado actual está en `PROGRESS.md`.
- El desarrollo va **por fases**: al cerrar cada una se para y se espera el visto bueno de Carlos.

## Estilo visual
Desde diciembre de 2026 (petición de Carlos) el juego busca un aspecto "AAA", ya no de bloques. Detalle en `docs/GRAFICOS_AAA.md`:
- Motor propio en `render/gfx/`: HDR + bloom (`PostFX.js`), luz horneada (`LightGrid.js`) y sombreado común de mundo (`WorldShading.js`, se ajusta con `material.userData.fx`).
- Personajes esculpidos por código en `tools/characters` y horneados en `src/assets/chars.bin` (`node tools/characters/bake.mjs`), con esqueleto y skinning en GPU.
- Animación en `Gait.js` (marcha por apoyos + IK), `ZombieAnim.js` y `PlayerRig.js`. La fase avanza con los **metros recorridos**, nunca con el tiempo: así los pies no patinan. Para revisarla, `/characters-preview.html` y `strip(id, estilo, velocidad, n)`.
- Zombis vistos de cerca (solo en primera persona): `tools/characters/cerca.mjs` → `chars-cerca.bin` (`bake.mjs 'oficinista+'`), con el mismo esqueleto que el normal y tope de 30.000 triángulos. Se revisan en `/characters-preview.html` con el id terminado en `+`.
- Atrezo con `PropBuilder({ bevel: true })`; todo procedural, sin descargas.
- Primera persona opcional (`render/FirstPerson.js`, `config.json → firstPerson`): cualquier cambio de cámara, puntería, HUD o luces hay que mirarlo en las dos vistas (`__game.fp.setEnabled(true)`). Las manos se esculpen en el espacio del arma (`tools/characters/manos.mjs`): si cambia una empuñadura en `WeaponModels.js`, hay que rehornear (`bake.mjs manos`).
- Audio: `audio/Mixer.js` (limitador, eco interior/exterior, música que se aparta), `audio/Ambience.js` (camas en bucle) y `AudioSystem.js`. Toda la mezcla está en `src/data/audio.json`. Las grabaciones de `public/audio/hq` se fabrican con `tools/audio/build_sfx.py`: los graves van limitados porque el altavoz del iPhone no los da.
- HUD de paneles oscuros translúcidos, reloj grande en monoespaciada, barras de color, aviso de tecla "E" y bocadillos "!".

## Comandos
- `npm run dev`: servidor de desarrollo en http://localhost:5173 (configuración "juego" de `.claude/launch.json` para `preview_start`).
- `npm test`: tests unitarios con Vitest (`tests/`).
- `npm run build`: build de producción en `dist/`.

## Convenciones
- La lógica avanza en pasos fijos de 1/60 s (`core/FixedStepLoop.js`); el render va por frame.
- La entrada pasa siempre por acciones abstractas (`input/Input.js`): `consume()` para pulsaciones e `isHeld()` para teclas mantenidas.
- Hay dos escenarios (comisaría y colegio). Los datos de mapa, salas, despacho, misiones, atrezo, zombis, oleadas, historia, humor, tiendas, interacciones y audio se leen de `SCENARIO_DATA` (`core/Scenario.js`), nunca importando el JSON de la comisaría. Un texto común que nombre la comisaría se adapta en `palabras` (`colegio/textos.json`). El colegio está en `src/data/colegio/` y se prueba con `?escenario=colegio`.
- Todo el equilibrado va en `src/data/*.json`. Nada de números mágicos en la lógica.
- Colisiones: `NavGrid.buildCollisionBoxes()` es la fuente única de las cajas de colisión. Los muros, vallas y rejas son barras finas (`collisionInset`), y `MapRenderer` dibuja esas mismas cajas. Como el centro de una entidad puede caer sobre una celda de muro, para todo lo que trabaja por celdas hay que usar `grid.walkableCellAt(x, z)`.
- Sin asignaciones por frame en los bucles calientes: reutilizar vectores temporales y pools.
- Para depurar y hacer QA:
  - `window.__game` expone el juego.
  - `__game.simulate(segundos)` avanza la simulación de forma síncrona. Úsalo cuando el panel del navegador está oculto, porque el navegador congela `requestAnimationFrame`.
  - F1 abre el panel de depuración.
  - Después de cualquier cambio de render (luces, sombras, materiales, shaders), compruébalo con una **captura** y con `gl.getError()` tras un render. `simulate()` no detecta los errores de la GPU: una sombra sin mapa dejó la escena en blanco sin fallar ningún test.
- Solo assets CC0, registrados en `CREDITS.md`. Los candidatos están en `ASSETS_CATALOGO.md`.

## Agentes (`.claude/agents/`)
- Opus: director (sesión principal) y `code-reviewer`.
- Sonnet: `gameplay-dev`, `level-builder`, `qa-tester`, `balance-analyst`.
- Haiku: `asset-scout`, `docs-keeper`.
- Si un agente falla dos veces en la misma tarea, se sube de modelo.
