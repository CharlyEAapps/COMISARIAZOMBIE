import config from '../data/config.json';

// Curvas de animación de los personajes (funciones puras, sin asignaciones). Los cuerpos y el
// esqueleto están en gfx/ (Characters, Rig, PlayerRig, ZombieAnim).
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Suavizado 0→1 entre a y b (smoothstep). */
export function smooth(a, b, v) {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/**
 * Curva del ángulo de caída de un zombi muerto (t y resultado en 0..1): arranca despacio,
 * acelera (gravedad) y rebota un poco al tocar el suelo.
 */
export function fallCurve(t, cfg = config.fx.zombieDeath) {
  const c = clamp01(t);
  if (c >= 1) return 1;
  if (c < cfg.settleStart) return Math.pow(c / cfg.settleStart, cfg.fallPower);
  const k = (c - cfg.settleStart) / (1 - cfg.settleStart);
  return 1 - cfg.settleBounce * Math.sin(k * Math.PI);
}

/** Intensidad (1→0) de la reacción a un impacto `age` segundos después de recibirlo. */
export function hitReaction(age, time) {
  if (age < 0 || age >= time) return 0;
  const k = 1 - age / time;
  return k * k;
}

/**
 * Fases de la animación de recarga para el progreso p (0→1). Rellena `out`:
 *  lower  0..1  cuánto baja y se ladea el arma,
 *  belt   0..1  peso de la mano izquierda yendo a la cartuchera,
 *  mag    0..1  peso de la mano izquierda en el cargador del arma,
 *  hasMag       si lleva el cargador en la mano,
 *  bump   0..1  sacudida al encajar el cargador.
 */
export function reloadPhases(out, p, cfg = config.fx.player.reload) {
  const q = clamp01(p);
  out.lower = smooth(0, cfg.lowerAt, q) * (1 - smooth(cfg.raiseFrom, 1, q));
  out.belt = smooth(0, cfg.beltAt, q) - smooth(cfg.beltAt, cfg.handoffAt, q);
  out.mag = smooth(cfg.beltAt, cfg.handoffAt, q) - smooth(cfg.returnAt, cfg.backAt, q);
  out.hasMag = q > cfg.beltAt && q < cfg.insertAt;
  out.bump = Math.max(0, 1 - Math.abs(q - cfg.insertAt) / cfg.bumpWidth);
  return out;
}
