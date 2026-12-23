import { carlos } from './carlos.mjs';
import * as Z from './zombis.mjs';
import * as C from './colegio.mjs';
const { KIT, ...zombis } = Z;
void KIT;
export const MODELS = { carlos, ...zombis, ...C };
/** Archivos de src/assets: los comunes y los que solo carga cada escenario. */
export const FILES = { 'chars.bin': ['carlos', ...Object.keys(zombis)], 'chars-colegio.bin': Object.keys(C) };
