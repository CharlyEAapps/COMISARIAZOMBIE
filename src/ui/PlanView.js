import * as THREE from 'three';
import buildData from '../data/build.json';
import { SITE } from '../systems/BuildPlan.js';
import { PHASE } from '../systems/DayNight.js';

const P = buildData.plan;
const WHEN = { [PHASE.DAY]: 'para el atardecer', [PHASE.DUSK]: 'para la noche', [PHASE.DAWN]: 'para que amanezca' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Casillas que cruza una línea recta entre dos celdas, sin saltos en diagonal (sin la primera). */
export function cellLine(i0, j0, i1, j1) {
  const out = [], dx = Math.abs(i1 - i0), dy = Math.abs(j1 - j0), sx = Math.sign(i1 - i0), sy = Math.sign(j1 - j0);
  let i = i0, j = j0, a = 0, b = 0;
  while (a < dx || b < dy) {
    if (b >= dy || (a < dx && (a + 0.5) * dy < (b + 0.5) * dx)) { i += sx; a++; } else { j += sy; b++; }
    out.push([i, j]);
  }
  return out;
}

// Plano de obra: el mapa visto justo desde arriba, plano y con el reloj parado. Un dedo dibuja y
// dos mueven y amplían; con ratón, clic dibuja, botón derecho mueve y la rueda amplía. La imagen la
// da la propia escena con una cámara cenital sin perspectiva, y solo se repinta si algo cambia.
export class PlanView {
  constructor(game) {
    this.game = game;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, P.cameraHeight * 2);
    this.camera.up.set(0, 0, -1);
    this.focus = new THREE.Vector3();
    this.px = P.cellPx; // píxeles por casilla
    this.visible = false;
    this.tool = 'pieza'; // 'pieza' | 'quitar' | 'mover'
    this.fingers = new Map();
    this.gesture = null; // null | 'espera' | 'dibujo' | 'una' | 'mapa'
    this.hover = null;   // [i, j] bajo el ratón, el dedo o el cursor del mando
    this.sprites = new Map();
    this._last = {};
    this.buildDom(game.uiRoot);
  }

  buildDom(uiRoot) {
    const root = this.root = document.createElement('div');
    root.className = 'plan-view';
    root.innerHTML = `
      <canvas class="plan-map" aria-label="Plano para construir"></canvas>
      <div class="plan-top">
        <div class="panel plan-clock"><b>⏸ <span data-p="time"></span></b><small data-p="left"></small></div>
        <div class="panel plan-pts">★ <b data-p="points">0</b></div>
        <div class="plan-tools">
          <button class="pbtn" data-do="undo" aria-label="Deshacer">↩<small>Deshacer</small></button>
          <button class="pbtn" data-do="restore" aria-label="Reponer lo roto">🔧<small data-p="restore">Reponer</small></button>
          <button class="pbtn ok" data-do="close">✔<small>Listo</small></button>
        </div>
      </div>
      <div class="plan-zoom"><button class="pbtn" data-do="in" aria-label="Acercar">＋</button><button class="pbtn" data-do="out" aria-label="Alejar">－</button></div>
      <div class="plan-bottom"><div class="panel plan-msg" data-p="msg" aria-live="polite"></div><div class="plan-cards" data-p="cards"></div></div>`;
    uiRoot.appendChild(root);
    this.canvas = root.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.el = {};
    root.querySelectorAll('[data-p]').forEach((e) => { this.el[e.dataset.p] = e; });
    this.btn = {};
    root.querySelectorAll('[data-do]').forEach((e) => { this.btn[e.dataset.do] = e; e.addEventListener('click', () => this.action(e.dataset.do)); });
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.onDown(e));
    c.addEventListener('pointermove', (e) => this.onMove(e));
    c.addEventListener('pointerup', (e) => this.onUp(e));
    c.addEventListener('pointercancel', (e) => this.onUp(e, true));
    c.addEventListener('pointerleave', () => { if (!this.gesture) { this.hover = null; this.dirty = true; } });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? P.zoomStep : 1 / P.zoomStep); }, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    this._onKey = (e) => { if (this.visible && this.game.state === 'playing' && e.code === 'KeyZ') this.action('undo'); };
    window.addEventListener('keydown', this._onKey);
    this._onShow = () => { this.stale = true; };
    document.addEventListener('visibilitychange', this._onShow);
  }

  // ------------------------------------------------------------------ abrir y cerrar
  open() {
    const { game } = this;
    this.visible = true;
    game.uiRoot.classList.add('planning');
    this.root.classList.add('show');
    game.touch?.reset();
    game.player.velocity.set(0, 0, 0);
    this.tool = 'pieza';
    this.fingers.clear();
    this.gesture = null;
    this.hover = null;
    this.focus.copy(game.player.position);
    this._last = {};
    this.stale = true; // hay que volver a sacar la imagen del mapa
    this.buildCards();
    this.refresh();
    this.say(game.input.lastDevice === 'touch' ? 'Dibuja con un dedo. Con dos, mueves y amplías el plano.' : 'Clic y arrastra para construir. Botón derecho: mover el plano. Rueda: ampliar.');
  }

  close() {
    this.finishStroke();
    this.visible = false;
    this.fingers.clear();
    this.game.uiRoot.classList.remove('planning');
    this.root.classList.remove('show');
  }

  buildCards() {
    const { build } = this.game, box = this.el.cards;
    box.replaceChildren();
    this.cards = [];
    const add = (id, icon, name, onClick) => {
      const b = document.createElement('button');
      b.className = 'pcard';
      b.innerHTML = `<span class="icon">${icon}</span><small>${name}</small>`;
      b.addEventListener('click', onClick);
      box.appendChild(b);
      this.cards.push({ id, el: b, sub: b.lastElementChild });
    };
    for (const type of build.available) add(type, build.pieces[type].icon, '', () => { build.select(type); this.setTool('pieza'); });
    add('quitar', '🧽', 'Quitar', () => this.setTool('quitar'));
    add('mover', '✋', 'Mover', () => this.setTool('mover'));
  }

  setTool(tool) {
    const { build } = this.game;
    this.tool = tool;
    if (tool === 'quitar') this.say('Toca o arrastra sobre lo que quieras quitar. Lo de hoy se devuelve entero.');
    else if (tool === 'mover') this.say('Arrastra para mover el plano.');
    else this.say(this.describe(build.selected));
    this.refresh();
  }

  describe(type) {
    const def = this.game.build.pieces[type];
    const how = type === 'puerta' ? 'Solo en los huecos de puerta (en verde).' : this.game.build.plan.isLine(type) ? 'Toca o arrastra para una fila. Toca una ya puesta para mejorarla.' : 'Se pone donde sueltes.';
    return `${def.icon} ${def.name}. ${def.hint ?? ''} ${how}`;
  }

  say(text) { this.el.msg.textContent = text; }

  // ------------------------------------------------------------------ acciones
  action(id) {
    const { build } = this.game, { plan } = build;
    if (id === 'close') { build.setActive(false); return; }
    if (id === 'in' || id === 'out') {
      const r = this.canvas.getBoundingClientRect();
      this.zoomAt(r.left + r.width / 2, r.top + r.height / 2, id === 'in' ? P.zoomStep ** 2 : P.zoomStep ** -2);
      return;
    }
    if (this.gesture) return;
    if (id === 'undo') this.say(plan.undo() ? 'Deshecho.' : 'No hay nada que deshacer.');
    if (id === 'restore') {
      plan.begin();
      const n = plan.restoreAll();
      plan.end();
      const left = plan.restoreCost();
      this.say(n ? `${n} ${n > 1 ? 'piezas repuestas' : 'pieza repuesta'}.${left.n ? ` Para ${left.n} más faltan puntos.` : ''}` : left.n ? `Reponer todo cuesta ${left.cost} puntos.` : 'No hay nada roto.');
    }
    this.refresh();
  }

  /** Toque suelto en la casilla (i, j). */
  tap(i, j) {
    const { build, grid } = this.game, { plan } = build;
    if (!grid.inBounds(i, j)) return;
    const k = grid.index(i, j), s = build.structures.get(k), type = build.selected;
    plan.begin();
    let msg = null;
    if (this.tool === 'quitar') {
      const back = s ? build.sellValue(s) : 0;
      if (s && plan.take(s)) msg = `${s.def.icon} Quitado: +${back} puntos.`;
      else if (!s) msg = 'Ahí no hay nada tuyo.';
    } else if (s) {
      const cost = build.repairCostOf(s) || build.upgradeCost(s);
      const done = plan.improve(s);
      if (done) msg = `${s.def.icon} ${done === 'repair' ? 'Reparada' : s.def.levels[s.level].name} (−${cost}).`;
    } else {
      const n = plan.putTap(type, k);
      if (n) msg = n > 1 ? 'Hueco de la puerta cerrado entero.' : `${build.pieces[type].icon} ${build.pieces[type].name} en su sitio.`;
    }
    plan.end();
    this.say(msg ?? this.why(k));
    this.refresh();
  }

  /** Por qué no se ha podido construir, dicho en claro. */
  why(k) {
    const { build } = this.game;
    if (k >= 0 && !build.structures.has(k)) {
      if (this.mask[k] === SITE.WALL) return '⛔ Ahí hay un muro o una valla.';
      if (this.mask[k] === SITE.OBJECT) return '⛔ Casilla ocupada: hay un objeto o es un sitio de paso.';
    }
    return build.plan.reason ? `⛔ ${build.plan.reason}.` : '';
  }

  finishStroke() {
    const { plan } = this.game.build;
    if (!plan.stroke) return;
    const n = plan.end();
    if (this.tool === 'quitar') this.say(n ? `${n} ${n > 1 ? 'piezas quitadas' : 'pieza quitada'}.` : 'Ahí no hay nada tuyo.');
    else {
      const why = /^Necesitas/.test(plan.reason ?? '') ? ' No te llegan los puntos para más.' : '';
      this.say(n ? `${n} ${n > 1 ? 'piezas' : 'pieza'} de una pasada.${why}` : why.trim() || 'Ahí no cabe: casillas ocupadas.');
    }
    this.refresh();
  }

  paint(i, j) {
    const { build, grid } = this.game;
    if (!grid.inBounds(i, j)) return;
    const k = grid.index(i, j);
    if (this.tool === 'quitar') { const s = build.structures.get(k); if (s && !s.auto) build.plan.take(s); } else build.plan.put(build.selected, k);
  }

  // ------------------------------------------------------------------ gestos
  cellAt(cx, cy) {
    const r = this.canvas.getBoundingClientRect(), { grid } = this.game;
    return [grid.cellX(this.focus.x + (cx - r.left - r.width / 2) / this.px * grid.cellSize), grid.cellZ(this.focus.z + (cy - r.top - r.height / 2) / this.px * grid.cellSize)];
  }

  onDown(e) {
    e.preventDefault();
    this.canvas.setPointerCapture?.(e.pointerId);
    this.game.input.lastDevice = e.pointerType === 'mouse' ? 'kbm' : 'touch';
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.fingers.size === 2) {
      // Era el principio de un gesto de dos dedos: lo que se haya dibujado en ese instante no vale.
      if (this.gesture === 'dibujo') { if (performance.now() - this.downAt < P.pinchGrace * 1000) { this.game.build.plan.cancel(); this.refresh(); } else this.finishStroke(); }
      this.gesture = 'mapa';
      this.hover = null;
      return;
    }
    if (this.fingers.size > 2) return;
    this.downAt = performance.now();
    this.start = this.at = this.cellAt(e.clientX, e.clientY);
    const { build } = this.game;
    if (e.button === 1 || e.button === 2 || this.tool === 'mover') this.gesture = 'mapa';
    else if (this.tool === 'pieza' && !build.plan.isLine(build.selected)) { this.gesture = 'una'; this.hover = this.at; } else { this.gesture = 'espera'; this.hover = this.at; }
    this.dirty = true;
  }

  onMove(e) {
    const f = this.fingers.get(e.pointerId);
    if (!f) {
      if (e.pointerType === 'mouse' && !this.gesture) { this.hover = this.cellAt(e.clientX, e.clientY); this.dirty = true; }
      return;
    }
    e.preventDefault();
    const px = f.x, py = f.y;
    if (this.gesture === 'mapa') {
      const other = [...this.fingers.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const d0 = Math.hypot(px - other.x, py - other.y), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        this.pan((e.clientX - px) / 2, (e.clientY - py) / 2);
        if (d0 > 10 && d1 > 10) this.zoomAt((e.clientX + other.x) / 2, (e.clientY + other.y) / 2, d1 / d0);
      } else this.pan(e.clientX - px, e.clientY - py);
      f.x = e.clientX; f.y = e.clientY;
      return;
    }
    f.x = e.clientX; f.y = e.clientY;
    this.drag(this.cellAt(f.x, f.y));
  }

  /** El dedo ha llegado a otra casilla. */
  drag(c) {
    if (c[0] === this.at[0] && c[1] === this.at[1]) return;
    if (this.gesture === 'espera') { this.gesture = 'dibujo'; this.game.build.plan.begin(); this.paint(...this.start); }
    if (this.gesture === 'dibujo') { for (const [i, j] of cellLine(...this.at, ...c)) this.paint(i, j); this.updateTexts(); }
    this.at = this.hover = c;
    this.dirty = true;
  }

  onUp(e, cancelled = false) {
    if (!this.fingers.delete(e.pointerId)) return;
    const g = this.gesture;
    if (g === 'mapa') { if (!this.fingers.size) this.gesture = null; return; }
    this.gesture = null;
    if (g === 'dibujo') this.finishStroke();
    else if (!cancelled && (g === 'espera' || g === 'una')) this.tap(...this.at);
    if (e.pointerType !== 'mouse') this.hover = null;
    this.dirty = true;
  }

  pan(dx, dy) {
    const { grid } = this.game, m = grid.cellSize / this.px;
    this.focus.x = clamp(this.focus.x - dx * m, grid.originX, grid.originX + grid.w * grid.cellSize);
    this.focus.z = clamp(this.focus.z - dy * m, grid.originZ, grid.originZ + grid.h * grid.cellSize);
    this.stale = true;
  }

  /** Amplía dejando quieto el punto (cx, cy) de la pantalla. */
  zoomAt(cx, cy, mul) {
    const r = this.canvas.getBoundingClientRect(), { grid } = this.game;
    const min = Math.min(P.minCellPx, r.height / grid.h);
    const px = clamp(this.px * mul, min, P.maxCellPx), k = grid.cellSize * (1 / this.px - 1 / px);
    this.focus.x += (cx - r.left - r.width / 2) * k;
    this.focus.z += (cy - r.top - r.height / 2) * k;
    this.px = px;
    this.pan(0, 0);
  }

  // ------------------------------------------------------------------ cada paso y cada fotograma
  /** Paso lógico con el juego parado: teclado y mando. */
  step(dt) {
    const { input, build } = this.game;
    if (input.consume('build')) { build.setActive(false); return; }
    const before = build.selected;
    build.updateSelection();
    if (build.selected !== before) this.setTool('pieza');
    if (input.lastDevice === 'pad') this.stepPad(dt);
    else if (input.move.x || input.move.y) this.pan(-input.move.x * P.keyPan * dt, -input.move.y * P.keyPan * dt);
    // Dibujando cerca del borde, el plano avanza solo.
    if (this.gesture === 'dibujo' || this.gesture === 'una') {
      const f = this.fingers.values().next().value, r = this.canvas.getBoundingClientRect();
      if (!f) return;
      const ex = f.x < r.left + P.edge ? 1 : f.x > r.right - P.edge ? -1 : 0, ey = f.y < r.top + P.edge ? 1 : f.y > r.bottom - P.edge ? -1 : 0;
      if (ex || ey) { this.pan(ex * P.edgePan * dt, ey * P.edgePan * dt); this.drag(this.cellAt(f.x, f.y)); }
    }
  }

  /** Mando: el joystick lleva un cursor, A construye o mejora, X deshace y la cruceta izquierda quita. */
  stepPad(dt) {
    const { input, grid } = this.game;
    this.pad ??= new THREE.Vector3();
    if (!this.hover) { this.pad.copy(this.focus); this.hover = [grid.cellX(this.pad.x), grid.cellZ(this.pad.z)]; }
    if (input.move.x || input.move.y) {
      this.pad.x = clamp(this.pad.x + input.move.x * P.padSpeed * dt, grid.originX, grid.originX + grid.w * grid.cellSize - 0.01);
      this.pad.z = clamp(this.pad.z + input.move.y * P.padSpeed * dt, grid.originZ, grid.originZ + grid.h * grid.cellSize - 0.01);
      this.hover = [grid.cellX(this.pad.x), grid.cellZ(this.pad.z)];
      this.focus.lerp(this.pad, Math.min(1, dt * 4));
      this.stale = true;
    }
    if (input.consume('interact')) this.tap(...this.hover);
    if (input.consume('reload')) this.action('undo');
    if (input.consume('alt')) { this.tool = 'quitar'; this.tap(...this.hover); this.tool = 'pieza'; }

  }

  /** Algo ha cambiado: casillas, textos y dibujo. */
  refresh() {
    const { build } = this.game;
    this.mask = build.plan.siteMask(this.tool === 'pieza' ? build.selected : 'barricada');
    this.updateTexts();
    this.dirty = true;
  }

  set(key, value) {
    if (this._last[key] === value) return;
    this._last[key] = value;
    this.el[key].textContent = value;
  }

  updateTexts() {
    const { game } = this, { build, dayNight, run } = game, { plan } = build;
    this.set('time', `${dayNight.formatClock()} · Día ${dayNight.night}`);
    this.set('left', `Tiempo parado · ${Math.ceil(dayNight.duration - dayNight.t)} s ${WHEN[dayNight.phase] ?? ''}`);
    this.set('points', String(run.points));
    const r = plan.restoreCost();
    this.set('restore', r.n ? `Reponer ${r.cost}` : 'Reponer');
    this.btn.restore.classList.toggle('off', !r.n);
    this.btn.restore.classList.toggle('call', r.n > 0);
    this.btn.undo.classList.toggle('off', !plan.log.length);
    for (const c of this.cards) {
      const piece = build.pieces[c.id];
      c.el.classList.toggle('selected', piece ? this.tool === 'pieza' && build.selected === c.id : this.tool === c.id);
      if (!piece) continue;
      const cost = build.costOf(c.id), text = cost ? String(cost) : 'Gratis';
      c.el.classList.toggle('poor', run.points < cost);
      if (c.sub.textContent !== text) c.sub.textContent = text;
    }
  }

  /** @returns {boolean} hay que volver a dibujar la escena de fondo */
  update() {
    const { build } = this.game;
    if (build.planning !== this.visible) { if (build.planning) this.open(); else this.close(); }
    if (!this.visible) return false;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, P.maxDpr);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.stale = true;
    }
    if (this.seen !== build.version) { this.seen = build.version; this.stale = true; }
    const now = performance.now(), back = this.stale || now - (this.paintedAt ?? 0) > P.repaintSeconds * 1000;
    if (back) {
      this.paintedAt = now;
      const cs = this.game.grid.cellSize, c = this.camera;
      c.right = (w / 2 / this.px) * cs; c.left = -c.right;
      c.top = (h / 2 / this.px) * cs; c.bottom = -c.top;
      c.position.set(this.focus.x, P.cameraHeight, this.focus.z);
      c.lookAt(this.focus.x, 0, this.focus.z);
      c.updateProjectionMatrix();
    }
    if (back || this.dirty) this.draw(w, h, dpr);
    this.stale = this.dirty = false;
    return back;
  }

  /** Dibujo de una pieza (icono sobre ficha), guardado por tamaño. */
  sprite(icon, level, size, color) {
    const id = `${icon}${level}|${size}|${color}`;
    let cv = this.sprites.get(id);
    if (cv) return cv;
    if (this.sprites.size > 120) this.sprites.clear();
    cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const c = cv.getContext('2d'), m = size * 0.06;
    c.fillStyle = color;
    c.beginPath(); c.rect(m, m, size - 2 * m, size - 2 * m); c.fill();
    if (size >= 14) { c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.font = `${Math.round(size * 0.62)}px system-ui, "Segoe UI Emoji", "Apple Color Emoji", sans-serif`; c.fillText(icon, size / 2, size * 0.54); }
    c.fillStyle = '#ffd35a';
    for (let n = 0; n < level; n++) c.fillRect(m * 2 + n * size * 0.2, m * 1.6, size * 0.14, size * 0.1);
    this.sprites.set(id, cv);
    return cv;
  }

  draw(w, h, dpr) {
    const { game, ctx: c, px, mask } = this, { grid, build, player, zombies } = game, cs = grid.cellSize;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const X = (x) => (x - this.focus.x) / cs * px + w / 2, Y = (z) => (z - this.focus.z) / cs * px + h / 2;
    const x0 = X(grid.originX), y0 = Y(grid.originZ);
    const i0 = clamp(Math.floor(-x0 / px), 0, grid.w), i1 = clamp(Math.ceil((w - x0) / px), 0, grid.w), j0 = clamp(Math.floor(-y0 / px), 0, grid.h), j1 = clamp(Math.ceil((h - y0) / px), 0, grid.h);
    // Casillas ocupadas (coches, muebles, mostradores…): velo rojo y una raya.
    const blocked = new Path2D(), lines = new Path2D(), doors = new Path2D();
    const only = this.tool === 'pieza' && build.pieces[build.selected].onlyOn;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const k = grid.index(i, j), x = x0 + i * px, y = y0 + j * px;
      if (mask[k] === SITE.OBJECT) { blocked.rect(x, y, px, px); lines.moveTo(x + px * 0.15, y + px * 0.85); lines.lineTo(x + px * 0.85, y + px * 0.15); }
      if (grid.chars[k] === 'D') doors.rect(x + 1, y + 1, px - 2, px - 2);
    }
    c.fillStyle = 'rgba(196, 40, 32, 0.34)'; c.fill(blocked);
    c.strokeStyle = 'rgba(255, 120, 104, 0.85)'; c.lineWidth = Math.max(1, px * 0.05); c.stroke(lines);
    c.fillStyle = only ? 'rgba(84, 224, 120, 0.45)' : 'rgba(255, 206, 80, 0.26)'; c.fill(doors);
    c.strokeStyle = only ? '#6cff92' : 'rgba(255, 206, 80, 0.85)'; c.lineWidth = 1.5; c.stroke(doors);
    // Cuadrícula (solo si las casillas son grandes).
    if (px >= P.gridFromPx) {
      c.beginPath();
      for (let i = i0; i <= i1; i++) { const x = Math.round(x0 + i * px) + 0.5; c.moveTo(x, y0 + j0 * px); c.lineTo(x, y0 + j1 * px); }
      for (let j = j0; j <= j1; j++) { const y = Math.round(y0 + j * px) + 0.5; c.moveTo(x0 + i0 * px, y); c.lineTo(x0 + i1 * px, y); }
      c.strokeStyle = 'rgba(12, 16, 26, 0.22)'; c.lineWidth = 1; c.stroke();
    }
    const size = Math.max(4, Math.round(px * dpr));
    // Lo que se rompió y se puede reponer.
    c.setLineDash([4, 3]); c.lineWidth = 2; c.strokeStyle = '#ffb03a';
    for (const l of build.lost) for (const k of l.cells) {
      const x = x0 + (k % grid.w) * px, y = y0 + ((k / grid.w) | 0) * px;
      c.globalAlpha = 0.45; c.drawImage(this.sprite(build.pieces[l.type].icon, l.level, size, 'rgba(40, 24, 10, 0.8)'), x, y, px, px); c.globalAlpha = 1;
      c.strokeRect(x + 2, y + 2, px - 4, px - 4);
    }
    c.setLineDash([]);
    for (const s of build.all) for (const k of s.cells) {
      const x = x0 + (k % grid.w) * px, y = y0 + ((k / grid.w) | 0) * px;
      if (x < -px || y < -px || x > w || y > h) continue;
      c.drawImage(this.sprite(s.def.icon, s.level, size, s.auto ? 'rgba(58, 64, 78, 0.85)' : build.isFresh(s) ? 'rgba(28, 92, 156, 0.88)' : 'rgba(18, 26, 40, 0.86)'), x, y, px, px);
      if (s.hp < s.maxHp) { c.fillStyle = '#5a1512'; c.fillRect(x + 2, y + px - 5, px - 4, 3); c.fillStyle = '#ff6a4e'; c.fillRect(x + 2, y + px - 5, (px - 4) * (s.hp / s.maxHp), 3); }
    }
    const tr = build.transformer;
    if (tr) { c.font = `${Math.max(14, px * 0.9)}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('⚡', X(tr.x), Y(tr.z)); }
    c.fillStyle = '#ff5a4a';
    for (const z of zombies.active) if (z.state === 0) { c.beginPath(); c.arc(X(z.pos.x), Y(z.pos.z), Math.max(3, px * 0.28), 0, 6.3); c.fill(); }
    // Carlos.
    const r = Math.max(5, px * 0.36), ax = X(player.position.x), ay = Y(player.position.z);
    c.fillStyle = '#3d8bff'; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(ax, ay, r, 0, 6.3); c.fill(); c.stroke();
    this.drawHover(c, x0, y0, w, h);
  }

  drawHover(c, x0, y0, w, h) {
    const { game, px, hover } = this, { grid, build } = game;
    if (!hover || this.tool === 'mover' || !grid.inBounds(...hover)) return;
    const k = grid.index(...hover), s = build.structures.get(k), type = build.selected;
    const take = this.tool === 'quitar', ok = take ? !!s && !s.auto : s ? !s.auto : !build.canPlace(type, k);
    const x = x0 + hover[0] * px, y = y0 + hover[1] * px, color = ok ? (take ? '#ffb03a' : '#6cff92') : '#ff5a4a';
    // El dedo tapa la casilla: dos guías la señalan desde los bordes.
    if (this.gesture && game.input.lastDevice === 'touch') { c.fillStyle = color; c.globalAlpha = 0.16; c.fillRect(x, 0, px, h); c.fillRect(0, y, w, px); c.globalAlpha = 1; }
    c.strokeStyle = color; c.lineWidth = 3;
    for (const f of s ? s.cells : take ? [k] : build.footprint(type, k)) c.strokeRect(x0 + (f % grid.w) * px + 1.5, y0 + ((f / grid.w) | 0) * px + 1.5, px - 3, px - 3);
    const R = build.pieces[type].radius;
    if (!take && !s && R) { c.lineWidth = 1.5; c.beginPath(); c.arc(x + px / 2, y + px / 2, R / grid.cellSize * px, 0, 6.3); c.stroke(); }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey);
    document.removeEventListener('visibilitychange', this._onShow);
    this.root.remove();
    this.sprites.clear();
  }
}
