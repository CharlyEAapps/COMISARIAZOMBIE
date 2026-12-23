// Ambiente: camas en bucle muy suaves (lluvia, viento, grillos, fluorescentes y el murmullo de la
// horda) y detalles sueltos de vez en cuando (pájaros de día, un perro lejano de noche). Nada suena
// siempre: cada cama aparece solo cuando tiene sentido y se para del todo cuando no se oye.
export class Ambience {
  /** @param {AudioContext} ctx @param {AudioNode} out @param {object} cfg audio.json → ambience */
  constructor(ctx, out, cfg) {
    this.ctx = ctx; this.cfg = cfg; this.out = out; this.beds = {}; this.timer = 0; this.extra = cfg.extraEvery;
    for (const [name, c] of Object.entries(cfg.beds)) {
      const gain = ctx.createGain(), lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner?.() ?? null;
      gain.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = c.open ?? 18000;
      lp.connect(gain); if (pan) gain.connect(pan).connect(out); else gain.connect(out);
      this.beds[name] = { c, gain, lp, pan, source: null, level: 0, quiet: 0 };
    }
  }

  /** Nivel (0..1), filtro (Hz) y lado (-1..1) de una cama. */
  set(name, level, cutoff, pan, buffers) {
    const b = this.beds[name], buf = buffers.get(b.c.sound), now = this.ctx.currentTime, g = level * b.c.vol;
    if (g > 0.002 && !b.source && buf) {
      const s = b.source = this.ctx.createBufferSource();
      s.buffer = buf; s.loop = true;
      // Ventana de duración exacta dentro del margen del archivo: el bucle no tiene costura ni en MP3.
      s.loopStart = this.cfg.pad / 2; s.loopEnd = s.loopStart + b.c.length;
      s.connect(b.lp); s.start(0, s.loopStart + Math.random() * b.c.length);
    }
    if (!b.source) return;
    b.quiet = g > 0.002 ? 0 : b.quiet + this.cfg.every;
    b.gain.gain.setTargetAtTime(g, now, g > b.level ? 0.8 : 0.5); b.level = g;
    if (cutoff) b.lp.frequency.setTargetAtTime(cutoff, now, 0.15);
    if (b.pan) b.pan.pan.setTargetAtTime(pan, now, 0.4);
    if (b.quiet > this.cfg.stopAfter) { b.source.stop(); b.source.disconnect(); b.source = null; b.quiet = 0; }
  }

  /** Estado del mundo `w`: { on, inside, night, rain, storm, power, horde, side }. */
  update(dt, w, buffers, play) {
    if ((this.timer -= dt) > 0) return;
    this.timer = this.cfg.every;
    const on = w.on ? 1 : 0, C = this.cfg, dry = 1 - Math.min(1, w.rain);
    // Bajo techo la lluvia es un rumor apagado sobre el tejado.
    this.set('rain', on * Math.min(1, w.rain) * (w.inside ? C.roof.level : 1), w.inside ? C.roof.cutoff : 15000, 0, buffers);
    this.set('wind', on * (w.inside ? 0.25 : 1) * (0.35 + 0.65 * Math.min(1, w.night * 0.5 + w.rain * 0.7)), w.inside ? 500 : 6000, 0, buffers);
    // Los grillos se callan cuando se acerca la horda.
    this.set('crickets', on * w.night * dry * (w.inside ? 0.12 : 1) * Math.max(0, 1 - w.horde * 3), 0, 0.25, buffers);
    this.set('hum', on * (w.inside && w.power ? 1 : 0), 0, 0, buffers);
    this.set('horde', on * w.horde, w.inside ? 700 : 2600, w.side, buffers);
    if (on && (this.extra -= C.every) <= 0) {
      this.extra = C.extraEvery * (0.6 + Math.random() * 0.9);
      if (w.night < 0.3 && dry > 0.7) play('birds'); else if (w.night > 0.7 && w.horde < 0.1) play('far_dog');
    }
  }

  dispose() { for (const b of Object.values(this.beds)) { try { b.source?.stop(); } catch { /* ya parada */ } b.gain.disconnect(); } }
}
