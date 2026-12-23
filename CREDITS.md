# Créditos

Todos los assets de terceros son **CC0** (dominio público). Aunque no es obligatorio, se acredita a sus autores. Licencia comprobada en la página de cada asset el 2026-10-09. Los originales se han recortado y convertido a OGG (mono, 22 kHz para efectos) con ffmpeg. Cada OGG tiene además una copia MP3 (`tools/convert_audio.py`) para Safari/iOS. Los iconos de la app se generan por código (`tools/gen_icons.py`).

| Asset | Autor | URL | Licencia | Ruta local |
|---|---|---|---|---|
| Monster Snarls (5 archivos, cortados en clips) | Darsycho | https://opengameart.org/content/monster-snarls | CC0 | `public/audio/zombie_01..30.ogg` |
| Zombie moans (cortado en clips) | Darsycho | https://opengameart.org/content/zombie-moans | CC0 | `public/audio/zombie_31..33.ogg` |
| 5 Hit Sounds + Dying (die1) | TinyWorlds | https://opengameart.org/content/5-hit-sounds-dying | CC0 | `public/audio/death_1.ogg` |
| CC0 Deep Monster Roar (recortado a 3,5 s) | trazzz123 | https://opengameart.org/content/cc0-deep-monster-roar | CC0 | `public/audio/boss_roar.ogg` |
| Sirens and Alarm Noise (siren, recortada a 8 s) | aquinn | https://opengameart.org/content/sirens-and-alarm-noise | CC0 | `public/audio/siren.ogg` |
| Synthwave House Loop — música de día | Fupi | https://opengameart.org/content/synthwave-house-loop | CC0 | `public/audio/music_day.ogg` (+ .mp3) |
| Zombies' March (ZombiesAreComing) — música de noche | yd | https://opengameart.org/node/6802 | CC0 | `public/audio/music_night.ogg` |
| Boss Battle #9 [Metal] (loop) — música del jefe | nene | https://opengameart.org/content/boss-battle-9-metal | CC0 | `public/audio/music_boss.ogg` (+ .mp3) |
| Impact Sounds (pasos de hormigón; golpes de madera, metal, blandos, puñetazo, minería y chapa) | Kenney | https://kenney.nl/assets/impact-sounds | CC0 | `public/audio/step_*, wood_*, metal_*, soft_*, punch_*, concrete_*, plate_*` |
| The Free Firearm Sound Library — disparos (recortados y mezclados) | The Free Firearm Sound Library | https://opengameart.org/content/the-free-firearm-sound-library | CC0 | `public/audio/hq/gun_*` |
| Gun reload sounds — cargadores, corredera y bombeo | SpringySpringo | https://opengameart.org/content/gun-reload-sounds | CC0 | `public/audio/hq/rel_mag_*, rel_slide, rel_bolt*, rel_pump` |
| Shotgun Reload Sound effects — cartuchos | (ver página) | https://opengameart.org/content/shotgun-reload-sound-effects | CC0 | `public/audio/hq/rel_shell_*` |
| 100 Combat Sound Effects (recopilación de Kenney, Kronbits, lentikula y Cosmo Myzrail Gorynych) — golpes, roturas, láser, táser y explosiones | (ver página) | https://opengameart.org/content/100-combat-sound-effects | CC0 | `public/audio/hq/blow_*, flesh_*, crash_*, laser_*, taser_*, stomp_*, boom_*, thunder_*, blackout` |
| 25 CC0 bang / firework SFX — explosiones y truenos | (ver página) | https://opengameart.org/content/25-cc0-bang-firework-sfx | CC0 | `public/audio/hq/boom_*, thunder_*` |
| Rain (loopable) — lluvia | Ylmir | https://opengameart.org/content/rain-loopable | CC0 | `public/audio/hq/amb_rain` |
| wind whoosh loop — viento | SketchMan3 | https://opengameart.org/content/wind-whoosh-loop | CC0 | `public/audio/hq/amb_wind` |

`public/audio/hq` (44,1 kHz) se fabrica con `tools/audio/build_sfx.py`; licencias comprobadas el 2026-12-23. `zdeath_*` y `amb_horde` salen de los gemidos de Darsycho; `amb_crickets`, `amb_hum`, `fall_*`, `laser_over`, `laser_ready`, `laser_lock` y el sable (`saber_*`, `amb_saber`) son sintéticos; el encendido y los impactos del sable llevan además capas de «100 Combat Sound Effects».

El resto de efectos (trampas, interfaz, radio, casquillos, melodías cortas…) se sintetizan por código en `src/audio/Synth.js`. El arte del juego es todo procedural.

## Software
- [three.js](https://threejs.org): MIT
- [Vite](https://vite.dev): MIT
- [Vitest](https://vitest.dev): MIT
- [lil-gui](https://lil-gui.georgealways.com): MIT
- [ffmpeg](https://ffmpeg.org) (solo para preparar los audios, no se distribuye): LGPL/GPL
