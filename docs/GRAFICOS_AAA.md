# Rediseño gráfico "AAA" (petición de Carlos, 22/12/2026)

> «Quiero hacer una revisión de la parte gráfica dotando de más detalle todos los elementos y dándole más
> aspecto de juego AAA. Rehaz de manera autónoma todo el apartado gráfico, incluyendo mejor diseño del
> protagonista y los zombis, añade más variedad de zombis y mejores efectos lumínicos. Trabaja hasta acabar.»
> Si se acaba el cupo de uso, continuar automáticamente al restablecerse.

## Reglas
- Móvil primero (iPhone horizontal, Safari/WebGL2). Todo con presets de calidad y resolución adaptativa.
- Todo procedural (sin descargar nada). Humor ácido sin gore: suciedad y tela rota, nada de sangre.
- Equilibrado en JSON; sin asignaciones por frame; `dispose` de lo que se cree.
- Al terminar: tests y build en verde, capturas, `CACHE` de `public/sw.js` subida, commit y push.

## Plan por capas
1. **Motor** (`src/render/gfx/`): HDR + MSAA, bloom, SSAO (alta), composición con ACES y etalonado por hora,
   entorno IBL día/noche, rejilla de luz horneada con oclusión de muros, sombreado de mundo común.
2. **Suelos y muros**: materiales procedurales con relieve (texture array), hierba, charcos, oclusión de contacto.
3. **Atrezo**: biseles, metal/rugosidad por color, vegetación.
4. **Personajes**: cuerpos esculpidos (SDF) con esqueleto e instanciado por GPU; Carlos nuevo; variantes de zombi.
5. **Zombis nuevos** con mecánica propia.
6. **Efectos y clima**: humo, fuego, fogonazos, lluvia, tormenta, niebla baja, conos de luz.
7. **Pulido**: Luigi, dron, misiones, interfaz, rendimiento, tests, docs, publicación.

## Estado
- [x] 1 Motor
- [x] 2 Suelos y muros
- [x] 3 Atrezo, construcciones y armas
- [x] 4 Personajes (tools/characters → src/assets/chars.bin)
- [x] 5 Zombis nuevos (reptador, perro, gritona, sanitaria, bombero y comisario)
- [x] 6 Efectos y clima, y barrio alrededor (`gfx/City.js`)
- [x] 7 Pulido y publicación (caché v13)

Medido en un portátil a 844×390 ×3: 12 ms por fotograma con 60-130 zombis en calidad media. Sin medir en un iPhone real.

Banco de capturas: `shot.mjs` en el scratchpad de la sesión (Chrome sin ventana con GPU real por CDP).

### Animaciones (petición de Carlos tras publicar)
- [x] Carlos, perros y zombis rehechos con marcha por apoyos, IK de piernas, inercia, giros con pasitos y caídas en dos tiempos (caché v14).
