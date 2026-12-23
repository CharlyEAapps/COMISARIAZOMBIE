import { carlos } from './carlos.mjs';
import { manos } from './manos.mjs';
import * as Z from './zombis.mjs';
import * as C from './colegio.mjs';
import { CERCA } from './cerca.mjs';
const { KIT, ...zombis } = Z;
void KIT;
// Versiones de cerca (primera persona): mismo personaje, id con «+».
const near = Object.fromEntries(Object.entries(CERCA).map(([id, f]) => [`${id}+`, f]));
export const MODELS = { carlos, manos, ...zombis, ...C, ...near };
/** Archivos de src/assets: los comunes y los que solo carga cada escenario. */
export const FILES = { 'chars.bin': ['carlos', 'manos', ...Object.keys(zombis)], 'chars-colegio.bin': Object.keys(C), 'chars-cerca.bin': Object.keys(near) };
