import config from '../data/config.json';
import weaponsData from '../data/weapons.json';
import { describeSave, RunSaveStore } from '../save/RunSave.js';
import { SCENARIOS, SCENARIO, SCENARIO_DATA, changeScenario } from '../core/Scenario.js';

const TRAVEL_MS = 120;
const STATE_MENU = 'menu'; // Game.STATE.MENU (sin importar Game para evitar el ciclo)
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Descripción de una mejora con sus valores reales ({per}, {pct}, {reserve}). */
function upgradeDesc(u) {
  return u.desc
    .replaceAll('{per}', String(u.per))
    .replaceAll('{pct}', String(Math.round(u.per * 100)))
    .replaceAll('{reserve}', String(weaponsData.escopeta.reserve));
}

const CONTROLS = [
  ['WASD / flechas', 'Moverse'], ['Mayús', 'Esprintar'], ['Ratón', 'Apuntar · clic: disparar'],
  ['R', 'Recargar'], ['1-0', 'Cambiar de arma'], ['G', 'Lanzar granada'], ['Q', 'Usar botiquín'],
  ['E (mantener)', 'Interactuar · abrir tiendas y puertas'], ['B', 'Construir: de día se abre el plano y se para el reloj'],
  ['Tab', 'Construyendo: siguiente pieza'], ['Z', 'En el plano: deshacer'], ['Clic dcho ×2', 'De noche: vender una pieza'], ['N', 'Empezar la noche ya'],
  ['Rueda', 'Zoom'], ['Esc', 'Pausa / volver'], ['Enter', 'Jugar / reintentar'], ['F1', 'Panel de depuración'],
];

const TAGLINES = SCENARIO_DATA.textos.lemas;

// Menús del juego en DOM: principal, tablón de mejoras, récords, opciones, controles, pausa y
// fin de partida. Navegación con ratón; Esc vuelve atrás y Enter confirma (jugar/reintentar).
export class Menus {
  constructor(game) {
    this.game = game;
    this.root = document.createElement('div');
    this.root.className = 'menus';
    game.uiRoot.appendChild(this.root);
    this.stack = [];
    this.current = null;
    this.resetArmed = false;
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('input', (e) => this.onInput(e));
    // Iniciales de recreativa en la pantalla de fin (Enter o botón para guardar).
    this.root.addEventListener('submit', (e) => {
      if (e.target.dataset.form !== 'initials') return;
      e.preventDefault();
      const input = e.target.querySelector('input');
      if (this.game.meta.setRecordInitials(input.value)) {
        this.initialsSaved = true;
        this.game.audio?.play('ui_buy');
        input.blur();
        this.render();
      }
    });
    this.root.addEventListener('change', (e) => this.onInput(e));
    this._off = game.bus.on('meta:runFinished', () => this.show('gameover', true, true));
  }

  dispose() {
    this._off();
    this.root.remove();
  }

  get open() { return !!this.current; }

  /**
   * Muestra una pantalla. reset = vaciar el historial (pantallas raíz); silent = sin clic
   * (aperturas automáticas: arranque, fin de turno).
   */
  show(name, reset = false, silent = false) {
    if (reset) this.stack.length = 0;
    else if (this.current && this.current !== name) this.stack.push(this.current);
    this.current = name;
    this.resetArmed = false;
    this.abandonArmed = false;
    this.buyArmed = null;
    this.newArmed = false;
    this.initialsSaved = false;
    this.render();
    this.root.classList.add('show');
    // El HUD se oculta en el menú principal y en el fin de turno (en la pausa se ve detrás).
    this.game.uiRoot.classList.toggle('in-menu', this.game.state !== 'paused');
    // En los menús, Tab recorre los botones (en juego cambia de página de construcción).
    this.game.input.captureTab = false;
    if (!silent) this.game.audio?.play('ui_click');
  }

  hide() {
    this.current = null;
    this.stack.length = 0;
    this.root.classList.remove('show');
    this.root.innerHTML = '';
    this.game.uiRoot.classList.remove('in-menu');
    this.game.input.captureTab = true;
  }

  /** Esc: vuelve atrás; en la pausa, continúa la partida. */
  back() {
    if (!this.current) return;
    if (this.stack.length) {
      this.current = this.stack.pop();
      this.resetArmed = false;
      this.abandonArmed = false;
      this.render();
      this.game.audio?.play('ui_click');
    } else if (this.current === 'pause' || this.current === 'ending') {
      this.game.resume();
    }
  }

  /** Enter: jugar desde el menú principal, reintentar tras caer o seguir tras el final. */
  confirm() {
    if (this.current === 'ending') this.game.resume();
    else if (this.current === 'main' && this.game.runSave.load()) this.game.continueRun();
    else if (this.current === 'main' || this.current === 'gameover') this.game.startRun();
  }

  // ------------------------------------------------------------------ pantallas
  render() {
    const html = this[`screen_${this.current}`]?.() ?? '';
    this.root.innerHTML = `<div class="menu-screen menu-${this.current}">${html}</div>`;
  }

  medalsChip() {
    return `<span class="medals-chip" title="Medallas para el tablón">🎖️ ${this.game.meta.medals}</span>`;
  }

  /** Tarjetas para elegir escenario (cambiar guarda la elección y recarga la página). */
  scenarioPicker() {
    const cards = SCENARIOS.map((s) => {
      const save = describeSave(new RunSaveStore(s.runKey).load());
      const on = s.id === SCENARIO.id, loading = this.travelling === s.id;
      const sub = loading ? 'Abriendo…' : save ? `Día ${save.night} guardado` : s.place;
      return `<button class="scenario${on ? ' on' : ''}" data-scenario="${s.id}" aria-pressed="${on}" ${this.travelling ? 'disabled' : ''}>
        <span class="sc-icon">${s.icon}</span><span class="sc-text"><b>${esc(s.name)}</b><small>${esc(sub)}</small></span></button>`;
    }).join('');
    return `<div class="scenarios" role="group" aria-label="Escenario">${cards}</div>`;
  }

  /** Vista clásica o primera persona. */
  viewPicker() {
    const fps = this.game.fp?.enabled, b = (v, on, icon, t) => `<button class="${on ? 'on' : ''}" data-view="${v}" aria-pressed="${on}">${icon} ${t}</button>`;
    return `<div class="views" role="group" aria-label="Vista">${b('clasica', !fps, '🎥', 'Vista clásica')}${b('fps', fps, '👁️', 'Primera persona <small>prueba</small>')}</div>`;
  }

  /** Ajustes propios de la primera persona (el disparo automático solo existe en táctil). */
  fpsOptions() {
    const { fp, input } = this.game;
    if (!fp?.enabled) return '';
    const b = (v, on, t, sub) => `<button class="${on ? 'on' : ''}" data-fire="${v}" aria-pressed="${on}">${t}<small>${sub}</small></button>`;
    return `<label><span>👆 Velocidad de giro</span><input type="range" min="0.4" max="2" step="0.05" data-set="look" value="${fp.sensitivity}"></label>
      ${input.lastDevice === 'touch' ? `<div class="views fire" role="group" aria-label="Disparo">${b('auto', fp.auto, 'Disparo automático', 'al apuntar a un zombi')}${b('manual', !fp.auto, 'Disparo manual', 'botón a cada lado')}</div>` : ''}`;
  }

  screen_main() {
    const m = this.game.meta;
    const best = m.records[0];
    const save = describeSave(this.game.runSave.load());
    const tag = TAGLINES[(Math.random() * TAGLINES.length) | 0];
    return `
      <div class="menu-title"><h1>Turno de noche</h1><p>${esc(tag)}</p></div>
      <div class="panel menu-box">
        ${this.scenarioPicker()}
        ${this.viewPicker()}
        ${save ? `<button class="btn big" data-act="continue">▶ Continuar turno <span class="key">Enter</span><small class="btn-sub">Día ${save.night} · ${save.points} puntos · ${save.nights} ${save.nights === 1 ? 'noche superada' : 'noches superadas'}</small></button>
        <button class="btn ghost" data-act="new">${this.newArmed ? '¿Seguro? Se pierde el turno guardado' : 'Turno nuevo'}</button>`
    : '<button class="btn big" data-act="play">Empezar el turno <span class="key">Enter</span></button>'}
        <button class="btn ghost" data-go="tablon">${esc(SCENARIO_DATA.textos.tablon)} ${this.medalsChip()}</button>
        <div class="menu-links"><button class="btn ghost" data-go="records">Récords</button>
        <button class="btn ghost" data-go="options">Opciones</button>
        <button class="btn ghost" data-go="controls">Controles</button></div>
        ${best ? `<p class="menu-note">Mejor turno: <b>${best.points}</b> puntos · ${best.nights} ${best.nights === 1 ? 'noche' : 'noches'}</p>` : ''}
        ${m.store.ok ? '' : '<p class="menu-note warn">⚠ No se puede guardar el progreso en este navegador.</p>'}
      </div>`;
  }

  screen_tablon() {
    const list = this.game.meta.upgradeList();
    const cards = list.map((u) => {
      const stars = `${'★'.repeat(u.level)}${'☆'.repeat(Math.max(0, u.maxLevel - u.level))}`;
      const btn = u.nextCost
        ? `<button class="btn small${this.buyArmed === u.id ? ' armed' : ''}" data-buy="${u.id}" ${u.canBuy ? '' : 'disabled'}>${this.buyArmed === u.id ? '👆 Toca otra vez para mejorar' : `Mejorar · 🎖️ ${u.nextCost}`}</button>`
        : '<span class="maxed">Al máximo</span>';
      return `<div class="upgrade-card panel ${u.level ? 'owned' : ''}">
        <div class="up-head"><span class="up-icon">${u.icon}</span><span class="up-name">${esc(u.name)}</span><span class="up-stars">${stars}</span></div>
        <div class="up-desc">${esc(upgradeDesc(u))}</div><div class="up-flavor">«${esc(u.flavor)}»</div>${btn}</div>`;
    }).join('');
    return `
      <div class="menu-header"><h2>${esc(SCENARIO_DATA.textos.tablon)}</h2>${this.medalsChip()}</div>
      ${this.game.meta.store.ok ? '' : '<p class="menu-note warn">⚠ Este navegador no deja guardar: las mejoras se perderán al recargar.</p>'}
      <p class="menu-note">Las medallas se ganan en cada turno: por noche sobrevivida, hitos y logros. Las mejoras son permanentes.</p>
      <div class="upgrade-grid">${cards}</div>
      <div class="menu-footer"><button class="btn ghost" data-act="back">Volver <span class="key">Esc</span></button></div>`;
  }

  screen_records() {
    const rows = this.game.meta.records;
    const last = this.game.meta.lastRun;
    const body = rows.length ? rows.map((r, k) => `<tr class="${last && last.rank === k ? 'me' : ''}">
        <td>${k + 1}</td><td class="ini">${esc(r.initials || '???')}</td><td title="${esc(SCENARIOS.find((s) => s.id === r.scenario)?.name ?? '')}">${SCENARIOS.find((s) => s.id === r.scenario)?.icon ?? ''} <b>${r.points}</b></td><td>${r.nights}</td><td>${r.kills}</td><td>${fmtTime(r.time)}</td><td class="opt">${esc(r.weapon || '—')}</td><td class="opt">${esc(r.date)}</td></tr>`).join('')
      : '<tr><td colspan="8" class="empty">Todavía no hay turnos registrados. El expediente está limpio. Sospechosamente limpio.</td></tr>';
    const st = this.game.meta.data.stats;
    return `
      <div class="menu-header"><h2>Récords</h2></div>
      <div class="panel menu-box wide">
        <table class="records"><thead><tr><th>#</th><th>Jugador</th><th>Puntos</th><th>Noches</th><th>Bajas</th><th>Tiempo</th><th class="opt">Arma favorita</th><th class="opt">Fecha</th></tr></thead><tbody>${body}</tbody></table>
        <p class="menu-note">Turnos jugados: ${st.runs} · Mejor noche: ${st.bestNight} · Bajas totales: ${st.totalKills}</p>
      </div>
      <div class="menu-footer"><button class="btn ghost" data-act="back">Volver <span class="key">Esc</span></button></div>`;
  }

  screen_options() {
    const a = this.game.audio, s = this.game.meta.settings;
    const vol = (k, label) => `<label><span>${label}</span><input type="range" min="0" max="1" step="0.05" data-vol="${k}" value="${a?.volumes[k] ?? 1}"></label>`;
    const q = Object.keys(config.quality.presets)
      .map((n) => `<option value="${n}" ${this.game.qualityName === n ? 'selected' : ''}>${n[0].toUpperCase()}${n.slice(1)}</option>`).join('');
    return `
      <div class="menu-header"><h2>Opciones</h2></div>
      <div class="panel menu-box options">
        ${this.viewPicker()}${this.fpsOptions()}
        ${vol('music', '🎵 Música')}${vol('sfx', '🔊 Efectos')}${vol('ambient', '🌧️ Ambiente')}${vol('master', '🎚️ General')}
        <label><span>🖥️ Calidad gráfica</span><select data-set="quality">${q}</select></label>
        <label><span>📳 Temblor de cámara</span><input type="checkbox" data-set="shake" ${s.shake === false ? '' : 'checked'}></label>
        ${this.game.state === STATE_MENU ? `<button class="btn danger small" data-act="reset">${this.resetArmed ? '¿Seguro? Pulsa otra vez para borrar todo' : 'Borrar el progreso (medallas, mejoras y récords)'}</button>` : ''}
      </div>
      <div class="menu-footer"><button class="btn ghost" data-act="back">Volver <span class="key">Esc</span></button></div>`;
  }

  screen_controls() {
    const rows = CONTROLS.map(([k, v]) => `<tr><td><span class="key">${esc(k)}</span></td><td>${esc(v)}</td></tr>`).join('');
    return `
      <div class="menu-header"><h2>Controles</h2></div>
      <div class="panel menu-box"><table class="controls">${rows}</table></div>
      <div class="menu-footer"><button class="btn ghost" data-act="back">Volver <span class="key">Esc</span></button></div>`;
  }

  screen_pause() {
    return `
      <div class="panel menu-box">
        <h2>Pausa</h2>
        <button class="btn big" data-act="resume">Continuar <span class="key">Esc</span></button>
        <button class="btn ghost" data-go="options">Opciones</button>
        <button class="btn ghost" data-go="controls">Controles</button>
        <button class="btn ghost danger-text" data-act="abandon">${this.abandonArmed ? '¿Seguro? Pulsa otra vez' : 'Abandonar el turno'}</button>
      </div>`;
  }

  screen_gameover() {
    const r = this.game.meta.lastRun;
    if (!r) {
      // Algo falló al registrar el turno: al menos, que se pueda seguir jugando.
      return `<div class="panel menu-box"><h1 class="danger">Fin del turno</h1>
        <button class="btn big" data-act="play">Reintentar <span class="key">Enter</span></button>
        <button class="btn ghost" data-act="menu">Menú principal</button></div>`;
    }
    const kills = r.killsByType.length
      ? r.killsByType.map((k) => `<li><span>${esc(k.name)}</span><b>${k.n}</b></li>`).join('')
      : '<li><span>Ninguna. Ni una.</span><b>0</b></li>';
    const medals = r.medals.length
      ? r.medals.map((m) => `<li><span>${esc(m.label)}</span><b>+${m.medals} 🎖️</b></li>`).join('')
      : '<li><span>Sin medallas este turno</span><b>0</b></li>';
    const record = r.rank >= 0 ? `<div class="new-record">${r.rank === 0 ? '🏆 ¡Nuevo récord!' : `📋 Entra en el top ${this.game.meta.cfg.maxRecords}: puesto ${r.rank + 1}`}</div>
        <form class="initials" data-form="initials" autocomplete="off">
          <label for="initials-input">Tus iniciales</label>
          <input id="initials-input" name="initials" maxlength="3" autocapitalize="characters" spellcheck="false" value="${esc(r.initials || '')}" placeholder="AAA">
          <button class="btn small" type="submit">${this.initialsSaved ? '✔ Guardadas' : 'Guardar'}</button>
        </form>` : '';
    return `
      <div class="panel menu-box wide gameover">
        <h1 class="danger">${r.abandoned ? 'Turno abandonado' : 'Has caído'}</h1>
        <p class="obit">${r.abandoned ? 'Has pedido la baja voluntaria. Recursos Humanos ya está redactando el despido.' : esc(this.game.hud.el.obit?.textContent || '')}</p>
        ${record}
        <div class="summary">
          <div><span class="label">Noches</span><span class="val big">${r.nights}</span></div>
          <div><span class="label">Tiempo</span><span class="val big">${fmtTime(r.time)}</span></div>
          <div><span class="label">Bajas</span><span class="val big">${r.kills}</span></div>
          <div><span class="label">Puntos</span><span class="val big">${r.points}</span></div>
        </div>
        <div class="go-cols">
          <div><h3>Bajas por tipo</h3><ul class="go-list">${kills}</ul>
            <p class="menu-note">Arma favorita: <b>${esc(r.favorite || '—')}</b> · Mejor combo: <b>${r.maxCombo}</b></p></div>
          <div><h3>Medallas</h3><ul class="go-list">${medals}</ul>
            <p class="menu-note">Total: <b>+${r.totalMedals} 🎖️</b> · Tienes ${this.game.meta.medals}${r.saved ? '' : ' · ⚠ no se ha podido guardar'}</p></div>
        </div>
        <div class="go-buttons">
          <button class="btn big" data-act="play">Reintentar <span class="key">Enter</span></button>
          <button class="btn ghost" data-go="tablon">Tablón ${this.medalsChip()}</button>
          <button class="btn ghost" data-act="menu">Menú principal</button>
        </div>
      </div>`;
  }

  /** Final de la historia (amanecer del día 16): rescate con giro, resumen y modo infinito. */
  screen_ending() {
    const e = this.game.story?.endingData();
    if (!e) return '<div class="panel menu-box"><button class="btn big" data-act="resume">Seguir <span class="key">Enter</span></button></div>';
    const story = e.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('');
    return `
      <div class="panel menu-box wide ending">
        <h1>${esc(e.title)}</h1>
        <p class="ending-sub">${esc(e.subtitle)}</p>
        <div class="ending-story">${story}</div>
        <div class="summary">
          <div><span class="label">Noches</span><span class="val big">${e.nights}</span></div>
          <div><span class="label">Tiempo</span><span class="val big">${fmtTime(e.time)}</span></div>
          <div><span class="label">Bajas</span><span class="val big">${e.kills}</span></div>
          <div><span class="label">Puntos</span><span class="val big">${e.points}</span></div>
        </div>
        <p class="menu-note">Jefes abatidos: <b>${e.bosses}</b> · Mejor combo: <b>${e.maxCombo}</b>${e.bonusText ? `<br>${esc(e.bonusText)}` : ''}</p>
        <div class="go-buttons">
          <button class="btn big" data-act="resume">${esc(e.continueLabel)} <span class="key">Enter</span></button>
          <button class="btn ghost" data-act="menu">Menú principal</button>
        </div>
        <p class="menu-note">${esc(e.footer)}</p>
      </div>`;
  }

  // ------------------------------------------------------------------ interacción
  onClick(e) {
    const el = e.target.closest('[data-act],[data-go],[data-buy],[data-scenario],[data-view],[data-fire]');
    if (!el || el.disabled) return;
    const g = this.game;
    if (el.dataset.scenario) {
      if (this.travelling || el.dataset.scenario === SCENARIO.id) return;
      this.travelling = el.dataset.scenario;
      g.audio?.play('ui_click');
      this.render();
      setTimeout(() => changeScenario(this.travelling), TRAVEL_MS); // deja pintar «Abriendo…» y oír el clic
      return;
    }
    if (el.dataset.view) { g.fp.setEnabled(el.dataset.view === 'fps'); g.audio?.play('ui_click'); this.render(); return; }
    if (el.dataset.fire) { g.meta.setSetting('fpFire', el.dataset.fire); g.audio?.play('ui_click'); this.render(); return; }
    if (el.dataset.go) { this.show(el.dataset.go); return; }
    if (el.dataset.buy) {
      // En el móvil, doble toque: el primero pide confirmación (las medallas no se recuperan).
      const touch = g.input.lastDevice === 'touch';
      if (touch && this.buyArmed !== el.dataset.buy) {
        this.buyArmed = el.dataset.buy;
        g.audio?.play('ui_click');
        this.render();
        return;
      }
      this.buyArmed = null;
      if (g.meta.buyUpgrade(el.dataset.buy)) g.audio?.play('ui_buy');
      else g.audio?.play('ui_error');
      this.render();
      return;
    }
    switch (el.dataset.act) {
      case 'play': g.startRun(); break;
      case 'continue': g.continueRun(); break;
      case 'new':
        if (this.newArmed) { this.newArmed = false; g.startRun(); } else { this.newArmed = true; this.render(); }
        break;
      case 'resume': g.resume(); break;
      case 'back': this.back(); break;
      case 'menu': g.quitToMenu(); break;
      case 'abandon':
        if (this.abandonArmed) { this.abandonArmed = false; g.abandonRun(); } else { this.abandonArmed = true; this.render(); }
        break;
      case 'reset':
        if (this.resetArmed) { g.meta.resetProgress(); this.resetArmed = false; g.audio?.play('break'); } else this.resetArmed = true;
        this.render();
        break;
    }
  }

  onInput(e) {
    const t = e.target;
    const g = this.game;
    if (t.dataset.vol) g.audio?.setVolume(t.dataset.vol, Number(t.value));
    if (t.dataset.set === 'look') g.meta.setSetting('look', Number(t.value));
    if (t.dataset.set === 'quality' && e.type === 'change') {
      g.setQuality(t.value);
      g.meta.setSetting('quality', t.value);
    }
    if (t.dataset.set === 'shake' && e.type === 'change') {
      g.meta.setSetting('shake', t.checked);
      g.effects.shakeMul = t.checked ? 1 : 0;
    }
  }
}
