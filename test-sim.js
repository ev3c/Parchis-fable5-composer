// Prueba headless: simula partidas completas entre 4 CPUs con un DOM falso.
'use strict';
const fs = require('fs');

class El {
  constructor() {
    this.children = [];
    this.parent = null;
    this.style = {};
    this.dataset = {};
    this.textContent = '';
    this.innerHTML = '';
    this.className = '';
    this.classList = { add: () => {}, remove: () => {}, contains: () => false };
  }
  appendChild(c) { c.parent = this; this.children.push(c); }
  prepend(c) { c.parent = this; this.children.unshift(c); }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  remove() {
    if (this.parent) {
      const i = this.parent.children.indexOf(this);
      if (i >= 0) this.parent.children.splice(i, 1);
    }
  }
  addEventListener() {}
}

global.document = {
  querySelector: () => new El(),
  querySelectorAll: () => [],
  createElement: () => new El(),
};
global.setTimeout = (fn) => setImmediate(fn);
global.setInterval = () => 0;
global.clearInterval = () => {};

const src = fs.readFileSync(__dirname + '/game.js', 'utf8');

eval(src + `
let rollCount = 0;
const origRoll = rollDice;
rollDice = function () {
  if (++rollCount > 20000) { console.error('FALLO: demasiadas tiradas, posible bucle'); process.exit(1); }
  origRoll();
};

newGame({ yellow: 'cpu', green: 'cpu', red: 'cpu', blue: 'cpu' });

process.on('beforeExit', () => {
  console.log('Tiradas totales:', rollCount);
  console.log('Fase final:', G.phase);
  for (const c of G.order) {
    const counts = { home: 0, track: 0, corr: 0, goal: 0 };
    for (const p of G.pieces[c]) counts[p.st]++;
    console.log(c, JSON.stringify(counts));
  }
  if (G.phase !== 'gameover') { console.error('FALLO: la partida no terminó'); process.exit(1); }
  console.log('OK: partida completada sin errores');
});
`);
