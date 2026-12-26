/* A headless smoke test: stubs just enough of the DOM and canvas to
   boot the game modules and drive a short run of the simulation. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function stubCtx() {
  const noop = () => {};
  return new Proxy({}, {
    get(t, k) {
      if (k === 'canvas') return { width: 512, height: 512 };
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        return () => ({ addColorStop: noop });
      }
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'createPattern') return () => ({});
      return typeof k === 'string' ? noop : undefined;
    },
    set() { return true; },
  });
}

function stubCanvas() {
  const c = {
    width: 512, height: 512,
    getContext: () => stubCtx(),
    addEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 512, height: 512 }),
    style: {},
    classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
  };
  return c;
}

const elements = new Map();
function makeEl(id) {
  const el = {
    id,
    innerHTML: '', textContent: '', value: '',
    style: { setProperty: () => {} },
    dataset: {},
    classList: {
      _s: new Set(),
      add(...c) { c.forEach((x) => this._s.add(x)); },
      remove(...c) { c.forEach((x) => this._s.delete(x)); },
      toggle(c, v) { if (v === undefined) v = !this._s.has(c); v ? this._s.add(c) : this._s.delete(c); },
      contains(c) { return this._s.has(c); },
    },
    appendChild(c) { (this._children = this._children || []).push(c); return c; },
    querySelector: () => makeEl('x'),
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
    getContext: () => stubCtx(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 512, height: 512 }),
    setAttribute: () => {},
    getAttribute: () => null,
  };
  return el;
}

const doc = {
  documentElement: makeEl('html'),
  body: makeEl('body'),
  createElement: (tag) => (tag === 'canvas' ? stubCanvas() : makeEl(tag)),
  getElementById: (id) => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  },
  querySelector: () => makeEl('q'),
  querySelectorAll: () => [],
  addEventListener: () => {},
};

const listeners = {};
const win = {
  document: doc,
  navigator: { userAgent: 'node' },
  location: { search: '?demo=1&screen=monolith', href: 'http://x/' },
  URLSearchParams,
  performance: { now: () => Date.now() },
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: () => {},
  addEventListener: (k, f) => { (listeners[k] = listeners[k] || []).push(f); },
  removeEventListener: () => {},
  AudioContext: undefined,
  webkitAudioContext: undefined,
  Image: function () { return { addEventListener: () => {} }; },
  setTimeout: () => 0,
  clearTimeout: () => {},
  console,
};
win.window = win;
win.self = win;

const sandbox = vm.createContext(win);
sandbox.globalThis = sandbox;

function load(f) {
  const code = fs.readFileSync(path.join(__dirname, f), 'utf8');
  vm.runInContext(code, sandbox, { filename: f });
}

['js/utils.js', 'js/audio.js', 'js/input.js', 'js/data.js', 'js/world.js',
 'js/movement.js', 'js/views.js', 'js/weather.js', 'js/entities.js',
 'js/verdant.js', 'js/character-meshes.js', 'js/human-motion.js',
 'js/options.js', 'js/chronicle.js', 'js/save.js', 'js/graphics.js',
 'js/render.js', 'js/ui.js', 'js/game.js'].forEach(load);

const AC = sandbox.AC;
console.log('modules loaded. AC keys:', Object.keys(AC).join(', '));

// ── data sanity ──────────────────────────────────────────────
const D = AC.DATA;
console.log('ARMOURS', D.ARMOURS.length, '| CONSUMABLES', D.CONSUMABLES.length,
  '| BOONS', D.BOONS.length, '| REGIONS', D.REGIONS.length);

let bad = D.ARMOURS.filter((a) => !a.slot || !a.mods || !a.price).map((a) => a.id);
if (bad.length) console.log('BAD ARMOURS:', bad);
bad = D.CONSUMABLES.filter((c) => !c.kind || c.price === undefined).map((c) => c.id);
if (bad.length) console.log('BAD CONSUMABLES:', bad);

// ── world sanity ─────────────────────────────────────────────
const W = AC.World;
console.log('WORLD_RADIUS', W.WORLD_RADIUS, '| waystones', W.waystones.length,
  '| merchants', W.MERCHANTS.length, '| regionProps', W.regionProps.length);
console.log('colliders', W.colliders.length, '| boxes', W.boxes.length);

// every waystone/merchant must be inside the world and on solid ground
let outOfBounds = [];
for (const w of W.waystones) {
  if (Math.hypot(w.x, w.y) > W.WORLD_RADIUS - 100) outOfBounds.push('stone ' + w.id);
}
for (const m of W.MERCHANTS) {
  if (Math.hypot(m.x, m.y) > W.WORLD_RADIUS - 100) outOfBounds.push('merchant ' + m.id);
}
console.log(outOfBounds.length ? 'OUT OF BOUNDS: ' + outOfBounds : 'all landmarks in bounds');

// ── boot a run ───────────────────────────────────────────────
const G = AC.Game;
G.init();
G.startRun({ race: 'human', weapon: 'longsword', god: 'rhoc' });
console.log('state after start:', G.state);
const p = G.player;
console.log('player at', p.x.toFixed(0), p.y.toFixed(0),
  '| hp', p.maxHealth, '| spd', p.moveSpeed.toFixed(1));

// ── simulate movement + sprint ───────────────────────────────
const IN = AC.Input;
IN._down = new Set(['KeyW']);
IN._pressed = new Set();
IN.justPressed = (k) => IN._pressed.has(k);
IN.isDown = (k) => IN._down.has(k);
IN.mouse = { x: 0, y: 0, dx: 0, dy: 0, wheel: 0, left: false, right: false, leftPressed: false, rightPressed: false, middle: false };
IN.clear = () => { IN._down.clear(); IN._pressed.clear(); };
IN.endFrame = () => { IN._pressed.clear(); };

const before = { x: p.x, y: p.y };
for (let i = 0; i < 60; i++) G.update(1 / 60);
const walkDist = Math.hypot(p.x - before.x, p.y - before.y);
console.log('walked in 1s:', walkDist.toFixed(1), '| stamina', p.stamina.toFixed(1));

IN._down.add('ShiftLeft');
const b2 = { x: p.x, y: p.y };
for (let i = 0; i < 60; i++) G.update(1 / 60);
const sprintDist = Math.hypot(p.x - b2.x, p.y - b2.y);
console.log('sprinted in 1s:', sprintDist.toFixed(1), '| stamina', p.stamina.toFixed(1));
console.log(sprintDist > walkDist ? 'SPRINT IS FASTER ✓' : 'SPRINT NOT FASTER ✗');
IN._down.delete('ShiftLeft');

// ── xp and levelling ─────────────────────────────────────────
p.xp = 0;
const levels = p.gainXp(D.xpForLevel(0));
console.log('after one bar of xp: level', p.level, '| statPoints', p.statPoints,
  '| gained levels', levels);
if (p.statPoints !== D.STAT_POINTS_PER_LEVEL) console.log('✗ stat point count wrong');

const hpBefore = p.maxHealth;
G.spendStatPoint('vigor');
console.log('vigor spend: maxHealth', hpBefore, '->', p.maxHealth,
  '| points left', p.statPoints);

// ── shop ─────────────────────────────────────────────────────
const smith = W.MERCHANTS[0];
G.openShop(smith);
console.log('state after openShop:', G.state);
const stock = G.shopStock(smith);
console.log('smith stock:', stock.length, 'items');
p.runes = 99999;
const bought = G.buyFromShop(stock[0]);
console.log('bought', stock[0].label, '->', bought, '| runes', p.runes,
  '| chest', p.armour.chest && p.armour.chest.name);
G.closeShop();
console.log('state after closeShop:', G.state);

// ── consumables ─────────────────────────────────────────────
p.runes = 99999;
const alch = W.MERCHANTS.find((m) => m.stock === 'potions');
G.openShop(alch);
const potEntry = G.shopStock(alch).find((e) => e.id === 'potion_health');
console.log('potions stall has', G.shopStock(alch).length, 'items; potion_health found:', !!potEntry);
p.hp = 10;
G.buyFromShop(potEntry);
console.log('pouch after buy:', JSON.stringify(p.pouch));
const used = G.usePouchItem('potion_health');
console.log('potion used:', used, '| hp now', p.hp.toFixed(0), '| pouch', JSON.stringify(p.pouch));
G.closeShop();

// ── region lookup ───────────────────────────────────────────
const reg = W.regionAt(1450, 900);
console.log('region at (1450,900):', reg && reg.name);
console.log('region at (0,0):', (W.regionAt(0, 0) || {}).name);

// ── waystone ────────────────────────────────────────────────
const stone = W.waystones[0];
p.x = stone.x; p.y = stone.y;
G.tryInteract();
console.log('waystone touched. lit:', G.merchantGifts.has(stone.id));

// ── merchant interaction ────────────────────────────────────
p.x = smith.x; p.y = smith.y;
G.tryInteract();
console.log('merchant interact -> state:', G.state);
G.closeShop();

// ── level-up through a kill ─────────────────────────────────
p.xp = 0; p.statPoints = 0; p.level = 0;
const e = G.enemies[0];
if (e) {
  e.hp = 1;
  e.takeDamage(999, G, { angle: 0, sourceX: p.x, sourceY: p.y });
}
console.log('after kill: level', p.level, '| statPoints', p.statPoints, '| xp', p.xp);

// ── far travel: can the pilgrim walk to the edge? ───────────
p.x = 0; p.y = 0; p.vx = 0; p.vy = 0;
for (let i = 0; i < 200; i++) {
  IN._down.clear();
  IN._down.add('KeyW');
  IN._down.add('ShiftLeft');
  G.update(1 / 60);
}
console.log('after sprinting north 200 frames: y =', p.y.toFixed(0),
  '| hp', p.hp.toFixed(0));

console.log('\nSMOKE TEST COMPLETE');
module.exports = { AC, sandbox, elements };
