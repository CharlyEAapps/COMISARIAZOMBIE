// Esqueleto común de los personajes (postura de reposo en A, mirando a +Z; la izquierda del
// personaje es +X). Lo comparten el escultor (tools/characters) y la animación del juego.
export const BONES = ['hips', 'spine', 'chest', 'head', 'uaL', 'faL', 'haL', 'uaR', 'faR', 'haR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR', 'extra', 'jaw'];
export const BONE = Object.fromEntries(BONES.map((b, i) => [b, i]));
export const PARENT = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14, 2, 3];
export const JOINTS = [
  [0, 0.95, 0], [0, 1.04, -0.005], [0, 1.22, -0.01], [0, 1.50, 0],
  [0.185, 1.42, -0.01], [0.3275, 1.173, -0.015], [0.4575, 0.948, 0],
  [-0.185, 1.42, -0.01], [-0.3275, 1.173, -0.015], [-0.4575, 0.948, 0],
  [0.098, 0.92, 0], [0.112, 0.50, 0.012], [0.118, 0.095, -0.02],
  [-0.098, 0.92, 0], [-0.112, 0.50, 0.012], [-0.118, 0.095, -0.02],
  [0, 1.30, -0.1], [0, 1.625, 0.01],
];
/** Cuadrúpedos (perro zombi, Luigi, gato): mismos 18 huesos con otro significado. */
export const JOINTS_DOG = [
  [0, 0.56, -0.24], [0, 0.57, -0.05], [0, 0.57, 0.16], [0, 0.68, 0.34],
  [0.09, 0.52, 0.22], [0.095, 0.30, 0.18], [0.095, 0.10, 0.21],
  [-0.09, 0.52, 0.22], [-0.095, 0.30, 0.18], [-0.095, 0.10, 0.21],
  [0.09, 0.52, -0.27], [0.1, 0.32, -0.22], [0.1, 0.15, -0.36],
  [-0.09, 0.52, -0.27], [-0.1, 0.32, -0.22], [-0.1, 0.15, -0.36],
  [0, 0.60, -0.38], [0, 0.69, 0.42],
];
