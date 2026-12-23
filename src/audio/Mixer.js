// Mesa de mezclas: efectos, música y ambiente por separado, eco de interior y exterior,
// atenuación de la música en los momentos importantes y un limitador final para que las noches
// con torretas, explosiones y horda no saturen el altavoz.

/** Filtro de paso bajo (Hz) de un sonido según la distancia y si hay un muro de por medio. */
export function cutoffFor(dist, sameSpace, cfg) {
  const air = cfg.open * Math.exp(-Math.max(0, dist - cfg.near) / cfg.falloff);
  return Math.max(cfg.min, sameSpace ? air : Math.min(air, cfg.wall));
}

/** Respuesta de sala sintética: rebotes sueltos (`taps`: [s, volumen]) y cola de ruido que se apaga. */
function impulse(ctx, { time, damp, taps, tail, predelay }) {
  const sr = ctx.sampleRate, n = Math.ceil((time + predelay) * sr), buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c), off = Math.floor(predelay * sr);
    let lp = 0;
    for (let i = off; i < n; i++) {
      const t = (i - off) / sr;
      // El filtro se va cerrando: los agudos mueren antes que los graves.
      const k = damp * (1 - 0.7 * t / time);
      lp += k * ((Math.random() * 2 - 1) - lp);
      d[i] = lp * tail * Math.exp(-6.9 * t / time) * Math.min(1, t * 200);
    }
    for (const [t, v] of taps) {
      // Cada rebote llega un poco distinto a cada oído y algo emborronado.
      const at = Math.floor((t * (c ? 1.07 : 1)) * sr), w = Math.floor(0.004 * sr);
      for (let i = 0; i < w && at + i < n; i++) d[at + i] += v * (1 - i / w) * (Math.random() * 0.6 + 0.4) * (i % 2 ? -0.4 : 1) * 0.5;
    }
  }
  return buf;
}

export class Mixer {
  constructor(ctx, listener, cfg) {
    this.ctx = ctx;
    this.cfg = cfg;
    const out = listener.getInput(), G = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    this.sfxBus = G(); this.sfxBus.connect(out);
    this.ambBus = G(); this.ambBus.connect(out);
    // Música: volumen del jugador → filtro (se abre con el peligro) → atenuación.
    this.musicBus = G(); this.musicLp = ctx.createBiquadFilter(); this.musicLp.type = 'lowpass'; this.musicLp.frequency.value = cfg.music.open; this.musicLp.Q.value = 0.4;
    this.musicDuck = G(); this.musicBus.connect(this.musicLp).connect(this.musicDuck).connect(out);
    // Eco: los envíos de cada voz van al de interior o al de exterior según dónde esté Carlos.
    this.send = G(); this.inGain = G(0); this.outGain = G(1);
    this.rooms = [['interior', this.inGain], ['exterior', this.outGain]].map(([k, g]) => {
      const c = ctx.createConvolver(); c.normalize = true; c.buffer = impulse(ctx, cfg.reverb[k]);
      const r = G(cfg.reverb[k].level); this.send.connect(g).connect(c).connect(r).connect(this.sfxBus); return c;
    });
    const L = cfg.limiter, lim = this.limiter = ctx.createDynamicsCompressor();
    lim.threshold.value = L.threshold; lim.knee.value = L.knee; lim.ratio.value = L.ratio; lim.attack.value = L.attack; lim.release.value = L.release;
    listener.setFilter(lim);
    this.duckT = 0; this.duckTo = 1; this.hold = 1; this._duck = 1; this._inside = null; this._lp = 0;
  }

  volumes(v) { this.sfxBus.gain.value = v.sfx; this.musicBus.gain.value = v.music; this.ambBus.gain.value = v.ambient; }

  /** El eco se quita en calidad baja (es lo que más cuesta del audio). */
  echo(on) { this.send.gain.value = on ? 1 : 0; }

  /** Baja la música a `level` (0..1) durante `time` s; gana la petición más fuerte. */
  duck(level, time) {
    if (this.duckT <= 0 || level < this.duckTo) this.duckTo = level;
    this.duckT = Math.max(this.duckT, time);
  }

  /** @param {number} dt @param {boolean} inside @param {number} cutoff filtro de la música (Hz) */
  update(dt, inside, cutoff) {
    const now = this.ctx.currentTime;
    if (inside !== this._inside) {
      this._inside = inside;
      // Fundido con final exacto en 0: el eco que no se usa deja de calcularse.
      for (const [g, v] of [[this.inGain.gain, inside ? 1 : 0], [this.outGain.gain, inside ? 0 : 1]]) { g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(v, now + 0.35); }
    }
    this.duckT -= dt;
    const d = Math.min(this.hold, this.duckT > 0 ? this.duckTo : 1);
    if (d !== this._duck) { this.musicDuck.gain.setTargetAtTime(d, now, d < this._duck ? 0.04 : this.cfg.duck.release); this._duck = d; }
    if (Math.abs(cutoff - this._lp) > this._lp * 0.04) { this._lp = cutoff; this.musicLp.frequency.setTargetAtTime(cutoff, now, this.cfg.music.glide); }
  }
}
