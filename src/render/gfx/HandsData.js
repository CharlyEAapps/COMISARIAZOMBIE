import { BONE as B } from './RigData.js';

// Manos de primera persona (modelo «manos» de chars.bin). Cada mano está esculpida EN EL ESPACIO DEL
// ARMA, cerrada sobre su empuñadura, así que en el juego va pegada a ella (HandsRig) y no puede
// separarse. Aquí, lo que comparten el escultor (tools/characters/manos.mjs) y el juego:
//  - bone:  hueso que lleva esa mano,
//  - at:    dónde está el origen del arma en la postura de reposo (separadas para no mezclarse),
//  - wrist: muñeca, en el espacio del arma; de ahí sale el antebrazo.
export const HANDS = {
  pistola: { bone: B.haR, at: [-0.3, 0, 0], wrist: [-0.013, -0.056, -0.104] },   // derecha, índice en el gatillo
  mango: { bone: B.uaR, at: [-0.9, 0, 0], wrist: [-0.012, 0.082, -0.062] },      // derecha, porra y sable
  apoyo: { bone: B.haL, at: [0.3, 0, 0], wrist: [0.046, -0.098, -0.082] },       // izquierda, envuelve a la derecha
  guardamanos: { bone: B.uaL, at: [0.9, 0, 0], wrist: [0.04, -0.058, -0.088] },  // izquierda, palma arriba
  vertical: { bone: B.thL, at: [1.5, 0, 0], wrist: [0.013, -0.062, -0.092] },    // izquierda, empuñadura delantera o cargador
};
/** Antebrazos: la muñeca en `at` y el codo hacia −Z. */
export const FOREARMS = { R: { bone: B.faR, at: [-2.1, 0, 0] }, L: { bone: B.faL, at: [2.1, 0, 0] } };
