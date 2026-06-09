'use strict';

/* ============================================================
   PARCHÍS — tablero español clásico de 68 casillas
   ============================================================ */

const COLORS = ['yellow', 'green', 'red', 'blue']; // orden de turno (sentido de la marcha)
const NAMES = { yellow: 'Amarillo', green: 'Verde', red: 'Rojo', blue: 'Azul' };
const START = { yellow: 5, green: 22, red: 39, blue: 56 };   // casillas de salida
const ENTRY = { yellow: 68, green: 17, red: 34, blue: 51 };  // última casilla antes del pasillo
const SAFE = new Set([5, 12, 17, 22, 29, 34, 39, 46, 51, 56, 63, 68]); // seguros

/* ---------- Geometría del tablero (unidades sobre 800) ---------- */

const TRACK = {};
(function buildGeometry() {
  // Brazo inferior (vertical)
  for (let n = 1; n <= 8; n++)  TRACK[n] = { x: 440, y: 800 - 35 * n, w: 80, h: 35, rot: 0 };
  // Brazo derecho (horizontal)
  for (let n = 9; n <= 16; n++) TRACK[n] = { x: 520 + 35 * (n - 9), y: 440, w: 35, h: 80, rot: 90 };
  TRACK[17] = { x: 765, y: 360, w: 35, h: 80, rot: 90 };
  for (let n = 18; n <= 25; n++) TRACK[n] = { x: 520 + 35 * (25 - n), y: 280, w: 35, h: 80, rot: 90 };
  // Brazo superior (vertical)
  for (let n = 26; n <= 33; n++) TRACK[n] = { x: 440, y: 35 * (33 - n), w: 80, h: 35, rot: 180 };
  TRACK[34] = { x: 360, y: 0, w: 80, h: 35, rot: 180 };
  for (let n = 35; n <= 42; n++) TRACK[n] = { x: 280, y: 35 * (n - 35), w: 80, h: 35, rot: 180 };
  // Brazo izquierdo (horizontal)
  for (let n = 43; n <= 50; n++) TRACK[n] = { x: 35 * (50 - n), y: 280, w: 35, h: 80, rot: 270 };
  TRACK[51] = { x: 0, y: 360, w: 35, h: 80, rot: 270 };
  for (let n = 52; n <= 59; n++) TRACK[n] = { x: 35 * (n - 52), y: 440, w: 35, h: 80, rot: 270 };
  // Brazo inferior, columna izquierda y casilla 68
  for (let n = 60; n <= 67; n++) TRACK[n] = { x: 280, y: 520 + 35 * (n - 60), w: 80, h: 35, rot: 0 };
  TRACK[68] = { x: 360, y: 765, w: 80, h: 35, rot: 0 };
})();

const CORRIDOR = { yellow: [], green: [], red: [], blue: [] };
for (let c = 1; c <= 7; c++) {
  CORRIDOR.yellow[c] = { x: 360, y: 765 - 35 * c, w: 80, h: 35 };
  CORRIDOR.green[c]  = { x: 765 - 35 * c, y: 360, w: 35, h: 80 };
  CORRIDOR.red[c]    = { x: 360, y: 35 * c, w: 80, h: 35 };
  CORRIDOR.blue[c]   = { x: 35 * c, y: 360, w: 35, h: 80 };
}

const HOME_CENTER = { red: [140, 140], green: [660, 140], blue: [140, 660], yellow: [660, 660] };
const HOME_SLOTS = [[-34, -34], [34, -34], [-34, 34], [34, 34]];
const GOAL_POS = { red: [400, 316], green: [484, 400], yellow: [400, 484], blue: [316, 400] };

/* ---------- Estado ---------- */

let G = null;

const $ = (sel) => document.querySelector(sel);
const boardEl = $('#board');
const dieEl = $('#die');
const rollBtn = $('#roll-btn');
const msgEl = $('#message');
const logEl = $('#log');

function newGame(config) {
  G = {
    id: (G ? G.id + 1 : 1),
    players: config,                       // color -> 'human' | 'cpu'
    order: COLORS.filter(c => config[c]),
    turn: 0,
    phase: 'roll',                         // roll | rolling | move | gameover
    raw: null,                             // valor real del dado
    count: null,                           // valor a mover (6 puede valer 7)
    sixes: 0,
    bonuses: [],
    bonusActive: null,
    moves: [],
    lastMoved: null,
    counter: 0,
    pieces: {},
  };
  for (const c of G.order) {
    G.pieces[c] = [0, 1, 2, 3].map(i => ({ color: c, idx: i, st: 'home', pos: 0, arrived: 0 }));
  }
  logEl.innerHTML = '';
  buildPieces();
  render();
  updatePanel();
  setMessage(`Empieza ${NAMES[cur()]}.`);
  maybeCpu();
}

const cur = () => G.order[G.turn];
const isHuman = (c) => G.players[c] === 'human';

/* ---------- Utilidades de posición ---------- */

function allPieces() {
  const out = [];
  for (const c of G.order) out.push(...G.pieces[c]);
  return out;
}
const piecesAt = (n) => allPieces().filter(p => p.st === 'track' && p.pos === n);
const corrAt = (color, c) => G.pieces[color].filter(p => p.st === 'corr' && p.pos === c);

function nextLoc(color, loc) {
  if (loc.t === 'track') {
    if (loc.n === ENTRY[color]) return { t: 'corr', c: 1 };
    return { t: 'track', n: (loc.n % 68) + 1 };
  }
  if (loc.t === 'corr') return loc.c < 7 ? { t: 'corr', c: loc.c + 1 } : { t: 'goal' };
  return null; // ya está en la meta
}

/* ---------- Cálculo de movimientos legales ---------- */

function computeDest(color, piece, count) {
  let loc = piece.st === 'track' ? { t: 'track', n: piece.pos } : { t: 'corr', c: piece.pos };
  for (let i = 1; i <= count; i++) {
    loc = nextLoc(color, loc);
    if (!loc) return null; // se pasaría de la meta
    if (loc.t === 'track') {
      if (piecesAt(loc.n).length >= 2) return null;          // barrera / casilla llena
    } else if (loc.t === 'corr') {
      if (corrAt(color, loc.c).length >= 2) return null;
    } else if (i !== count) {
      return null; // la meta requiere número exacto
    }
  }
  if (loc.t === 'track') {
    const opp = piecesAt(loc.n).find(q => q.color !== color);
    if (opp && !SAFE.has(loc.n)) return { piece, to: loc, capture: opp };
  }
  return { piece, to: loc };
}

function legalMoves(color, count, allowExit) {
  // Sacar ficha con un 5 es obligatorio si es posible
  if (allowExit && count === 5) {
    const home = G.pieces[color].filter(p => p.st === 'home');
    if (home.length) {
      const n = START[color];
      const occ = piecesAt(n);
      const own = occ.filter(q => q.color === color);
      if (own.length < 2) {
        if (occ.length < 2) {
          return home.map(p => ({ piece: p, to: { t: 'track', n }, exit: true }));
        }
        // Salida llena: se come la última ficha rival que llegó
        const opps = occ.filter(q => q.color !== color);
        if (opps.length) {
          const victim = opps.reduce((a, b) => (a.arrived > b.arrived ? a : b));
          return home.map(p => ({ piece: p, to: { t: 'track', n }, capture: victim, exit: true }));
        }
        return []; // bloqueado por barrera propia + rival: no puede sacar ni mover otra cosa con el 5? sí puede
      }
    }
    // No puede sacar: se permiten movimientos normales
  }
  const res = [];
  for (const p of G.pieces[color]) {
    if (p.st !== 'track' && p.st !== 'corr') continue;
    const m = computeDest(color, p, count);
    if (m) res.push(m);
  }
  return res;
}

const isBarrierPiece = (p) =>
  p.st === 'track' && piecesAt(p.pos).filter(q => q.color === p.color).length >= 2;

/* ---------- Flujo de turno ---------- */

function rollDice() {
  if (!G || G.phase !== 'roll') return;
  G.phase = 'rolling';
  updatePanel();
  const myId = G.id;
  dieEl.classList.add('rolling');
  const anim = setInterval(() => { dieEl.textContent = 1 + Math.floor(Math.random() * 6); }, 70);
  setTimeout(() => {
    clearInterval(anim);
    dieEl.classList.remove('rolling');
    if (!G || G.id !== myId) return;
    const raw = 1 + Math.floor(Math.random() * 6);
    dieEl.textContent = raw;
    resolveRoll(raw);
  }, 650);
}

function resolveRoll(raw) {
  const color = cur();
  G.raw = raw;
  log(`${NAMES[color]} saca un ${raw}.`);

  if (raw === 6) {
    G.sixes++;
    if (G.sixes === 3) {
      log(`¡Tres seises seguidos de ${NAMES[color]}!`);
      const p = G.lastMoved;
      if (p && p.st === 'track') {
        p.st = 'home'; p.pos = 0;
        log(`La última ficha movida de ${NAMES[color]} vuelve a casa.`);
        render();
      }
      endTurn();
      return;
    }
  }

  const allOut = G.pieces[color].every(p => p.st !== 'home');
  const count = (raw === 6 && allOut) ? 7 : raw;
  G.count = count;
  if (count === 7) setMessage('Sin fichas en casa: el 6 vale 7.');

  let moves = legalMoves(color, count, true);

  // Con un 6 es obligatorio abrir barrera propia si se puede
  if (raw === 6) {
    const breaking = moves.filter(m => !m.exit && isBarrierPiece(m.piece));
    if (breaking.length && G.pieces[color].some(isBarrierPiece)) moves = breaking;
  }

  if (!moves.length) {
    log(`${NAMES[color]} no puede mover.`);
    endOrRollAgain();
    return;
  }

  G.moves = moves;
  G.phase = 'move';
  updatePanel();
  if (isHuman(color)) {
    setMessage(`Mueve ${count} casillas: elige una ficha.`);
    highlightMoves();
  } else {
    setTimeout(() => {
      if (G && G.phase === 'move') applyMove(bestMove(moves));
    }, 850);
  }
}

function applyMove(m) {
  if (!G || G.phase !== 'move') return;
  const color = cur();
  const p = m.piece;
  clearHighlights();
  G.moves = [];

  if (m.to.t === 'track') { p.st = 'track'; p.pos = m.to.n; }
  else if (m.to.t === 'corr') { p.st = 'corr'; p.pos = m.to.c; }
  else { p.st = 'goal'; p.pos = 0; }
  p.arrived = ++G.counter;
  G.lastMoved = p;

  if (m.exit) log(`${NAMES[color]} saca una ficha.`);

  if (m.capture) {
    m.capture.st = 'home';
    m.capture.pos = 0;
    log(`¡${NAMES[color]} se come una ficha de ${NAMES[m.capture.color]}! Cuenta 20.`);
    G.bonuses.push(20);
  }
  if (m.to.t === 'goal') {
    log(`Una ficha de ${NAMES[color]} llega a la meta. Cuenta 10.`);
    G.bonuses.push(10);
  }

  render();

  if (checkWin(color)) return;
  processBonusOrContinue();
}

function processBonusOrContinue() {
  const color = cur();
  while (G.bonuses.length) {
    const v = G.bonuses.shift();
    const moves = legalMoves(color, v, false);
    if (!moves.length) {
      log(`${NAMES[color]} no puede usar el bonus de ${v}.`);
      continue;
    }
    G.moves = moves;
    G.count = v;
    G.bonusActive = v;
    G.phase = 'move';
    updatePanel();
    if (isHuman(color)) {
      setMessage(`Bonus: mueve ${v} casillas con una ficha.`);
      highlightMoves();
    } else {
      setTimeout(() => {
        if (G && G.phase === 'move') applyMove(bestMove(G.moves));
      }, 850);
    }
    return;
  }
  G.bonusActive = null;
  endOrRollAgain();
}

function endOrRollAgain() {
  if (G.raw === 6 && G.sixes < 3) {
    G.phase = 'roll';
    updatePanel();
    setMessage(`${NAMES[cur()]} vuelve a tirar por el 6.`);
    maybeCpu();
  } else {
    endTurn();
  }
}

function endTurn() {
  G.sixes = 0;
  G.raw = null;
  G.count = null;
  G.lastMoved = null;
  G.bonusActive = null;
  G.turn = (G.turn + 1) % G.order.length;
  G.phase = 'roll';
  updatePanel();
  setMessage(`Turno de ${NAMES[cur()]}.`);
  maybeCpu();
}

function checkWin(color) {
  if (G.pieces[color].every(p => p.st === 'goal')) {
    G.phase = 'gameover';
    updatePanel();
    $('#winner-text').textContent = `¡Gana ${NAMES[color]}!`;
    $('#winner').classList.remove('hidden');
    log(`🏆 ${NAMES[color]} gana la partida.`);
    return true;
  }
  return false;
}

function maybeCpu() {
  if (!G || G.phase !== 'roll') return;
  if (!isHuman(cur())) {
    const myId = G.id;
    setTimeout(() => {
      if (G && G.id === myId && G.phase === 'roll' && !isHuman(cur())) rollDice();
    }, 800);
  }
}

/* ---------- IA sencilla ---------- */

function progress(color, p) {
  if (p.st === 'home') return -1;
  if (p.st === 'goal') return 76;
  if (p.st === 'corr') return 68 + p.pos;
  return (p.pos - START[color] + 68) % 68;
}

function threatened(n, color) {
  for (let d = 1; d <= 6; d++) {
    const behind = ((n - 1 - d + 68) % 68) + 1;
    if (piecesAt(behind).some(q => q.color !== color)) return true;
  }
  return false;
}

function bestMove(moves) {
  const color = cur();
  let best = null, bestScore = -Infinity;
  for (const m of moves) {
    let s = Math.random();
    if (m.capture) s += 100 + progress(m.capture.color, m.capture);
    if (m.to.t === 'goal') s += 90;
    if (m.exit) s += 55;
    if (m.to.t === 'corr') s += 30;
    if (m.to.t === 'track' && SAFE.has(m.to.n)) s += 20;
    if (m.to.t === 'track' && !SAFE.has(m.to.n) && threatened(m.to.n, color)) s -= 35;
    if (!m.exit) s += progress(color, m.piece) / 8; // prioriza fichas adelantadas
    if (s > bestScore) { bestScore = s; best = m; }
  }
  return best;
}

/* ---------- Construcción del tablero (DOM) ---------- */

const pct = (v) => (v / 8) + '%'; // 800 unidades -> %

function buildBoard() {
  boardEl.innerHTML = '';

  // Esquinas (casas)
  for (const color of COLORS) {
    const corner = document.createElement('div');
    corner.className = `corner corner-${color}`;
    corner.innerHTML = '<div class="octa-outer"></div><div class="octa-inner"></div><div class="home-glow"></div>';
    boardEl.appendChild(corner);
  }

  // Centro con las cuatro metas
  const center = document.createElement('div');
  center.id = 'center';
  for (const color of COLORS) {
    const tri = document.createElement('div');
    tri.className = `goal-tri goal-${color}`;
    center.appendChild(tri);
  }
  boardEl.appendChild(center);

  // Casillas numeradas
  for (let n = 1; n <= 68; n++) {
    const r = TRACK[n];
    const cell = document.createElement('div');
    cell.className = 'cell';
    for (const color of COLORS) {
      if (START[color] === n) cell.classList.add(`start-${color}`);
    }
    cell.style.left = pct(r.x);
    cell.style.top = pct(r.y);
    cell.style.width = pct(r.w);
    cell.style.height = pct(r.h);
    const num = document.createElement('span');
    num.className = 'num' + (SAFE.has(n) ? ' safe' : '');
    num.textContent = n;
    num.style.transform = `rotate(${r.rot}deg)`;
    cell.appendChild(num);
    boardEl.appendChild(cell);
  }

  // Pasillos finales
  for (const color of COLORS) {
    for (let c = 1; c <= 7; c++) {
      const r = CORRIDOR[color][c];
      const cell = document.createElement('div');
      cell.className = `cell corr-${color}`;
      cell.style.left = pct(r.x);
      cell.style.top = pct(r.y);
      cell.style.width = pct(r.w);
      cell.style.height = pct(r.h);
      boardEl.appendChild(cell);
    }
  }
}

let pieceEls = new Map();

function buildPieces() {
  for (const el of pieceEls.values()) el.remove();
  pieceEls = new Map();
  for (const c of G.order) {
    for (const p of G.pieces[c]) {
      const el = document.createElement('div');
      el.className = `piece piece-${c}`;
      el.addEventListener('click', () => onPieceClick(p));
      boardEl.appendChild(el);
      pieceEls.set(p, el);
    }
  }
}

function onPieceClick(p) {
  if (!G || G.phase !== 'move' || !isHuman(cur())) return;
  const m = G.moves.find(mv => mv.piece === p);
  if (m) applyMove(m);
}

/* ---------- Render de fichas ---------- */

function locKey(p) {
  if (p.st === 'home') return 'h:' + p.color;
  if (p.st === 'track') return 't:' + p.pos;
  if (p.st === 'corr') return 'c:' + p.color + ':' + p.pos;
  return 'g:' + p.color;
}

function render() {
  const groups = new Map();
  for (const p of allPieces()) {
    const k = locKey(p);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }

  for (const [, group] of groups) {
    group.sort((a, b) => a.arrived - b.arrived || a.idx - b.idx);
    group.forEach((p, i) => {
      const el = pieceEls.get(p);
      if (!el) return;
      let x, y;
      if (p.st === 'home') {
        const [cx, cy] = HOME_CENTER[p.color];
        x = cx + HOME_SLOTS[p.idx][0];
        y = cy + HOME_SLOTS[p.idx][1];
      } else if (p.st === 'goal') {
        const [gx, gy] = GOAL_POS[p.color];
        const off = (i - (group.length - 1) / 2) * 26;
        if (p.color === 'red' || p.color === 'yellow') { x = gx + off; y = gy; }
        else { x = gx; y = gy + off; }
      } else {
        const r = p.st === 'track' ? TRACK[p.pos] : CORRIDOR[p.color][p.pos];
        x = r.x + r.w / 2;
        y = r.y + r.h / 2;
        if (group.length > 1) {
          const off = (i - (group.length - 1) / 2) * 24;
          if (r.w > r.h) x += off; else y += off;
        }
      }
      el.style.left = pct(x);
      el.style.top = pct(y);
    });
  }
}

function highlightMoves() {
  clearHighlights();
  for (const m of G.moves) {
    const el = pieceEls.get(m.piece);
    if (el) el.classList.add('movable');
  }
}

function clearHighlights() {
  for (const el of pieceEls.values()) el.classList.remove('movable');
}

/* ---------- Panel / mensajes ---------- */

function updatePanel() {
  if (!G) return;
  const color = cur();
  const chip = $('#turn-chip');
  chip.className = 'chip-' + color;
  $('#turn-name').textContent = `${NAMES[color]} ${isHuman(color) ? '(tú)' : '(CPU)'}`;
  rollBtn.disabled = !(G.phase === 'roll' && isHuman(color));
}

function setMessage(text) {
  msgEl.textContent = text;
}

function log(text) {
  const li = document.createElement('li');
  li.textContent = text;
  logEl.prepend(li);
  while (logEl.children.length > 40) logEl.lastChild.remove();
}

/* ---------- Configuración inicial ---------- */

function showSetup() {
  $('#winner').classList.add('hidden');
  $('#setup').classList.remove('hidden');
}

$('#start-btn').addEventListener('click', () => {
  const config = {};
  let count = 0;
  document.querySelectorAll('#setup select').forEach(sel => {
    const v = sel.value;
    if (v !== 'off') { config[sel.dataset.color] = v; count++; }
  });
  if (count < 2) {
    $('#setup-error').classList.remove('hidden');
    return;
  }
  $('#setup-error').classList.add('hidden');
  $('#setup').classList.add('hidden');
  dieEl.textContent = '?';
  newGame(config);
});

rollBtn.addEventListener('click', rollDice);
$('#new-game-btn').addEventListener('click', showSetup);
$('#again-btn').addEventListener('click', showSetup);

buildBoard();
