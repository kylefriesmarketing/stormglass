import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const noop = () => {};
class FakeGradient { addColorStop() {} }
const drawContext = new Proxy({
  createLinearGradient: () => new FakeGradient(),
  createRadialGradient: () => new FakeGradient()
}, { get(target, key) { return key in target ? target[key] : noop; }, set(target, key, value) { target[key] = value; return true; } });

class FakeElement {
  constructor(selector = '') {
    this.selector = selector;
    this.width = selector === '#game' ? 960 : undefined;
    this.height = selector === '#game' ? 540 : undefined;
    this.style = {};
    this.dataset = {};
    this.textContent = '';
    this.innerHTML = '';
    this.classList = { add: noop, remove: noop, toggle: noop };
  }
  addEventListener() {}
  querySelector(selector) { return new FakeElement(selector); }
  setAttribute() {}
  focus() {}
  getContext() { return drawContext; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 960, height: 540 }; }
  setPointerCapture() {}
  releasePointerCapture() {}
}

const elements = new Map();
function element(selector) {
  if (!elements.has(selector)) elements.set(selector, new FakeElement(selector));
  return elements.get(selector);
}
const elemental = ['water', 'fire', 'air', 'earth'].map(name => {
  const el = new FakeElement('.element'); el.dataset.element = name; return el;
});
const movement = ['left', 'jump', 'right'].map(name => {
  const el = new FakeElement('[data-move]'); el.dataset.move = name; return el;
});
const stored = new Map();

globalThis.window = globalThis;
globalThis.document = {
  querySelector: element,
  querySelectorAll: selector => selector === '.element' ? elemental : selector === '[data-move]' ? movement : []
};
globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
globalThis.matchMedia = () => ({ matches: false });
globalThis.requestAnimationFrame = noop;
globalThis.addEventListener = noop;

vm.runInThisContext(fs.readFileSync(new URL('../game.js', import.meta.url), 'utf8'), { filename: 'game.js' });
const game = globalThis.__stormglass;
assert.ok(game, 'game diagnostics should boot');
game.start();

let report = game.step(600);
assert.equal(report.frame, 600);
assert.ok(Number.isFinite(report.player.x), 'player position must remain finite');
assert.ok(report.player.x >= 0 && report.player.x <= 960, 'player should remain inside the globe');
assert.ok(report.particles.water > 750 && report.particles.water <= 1000, 'finite water particles should remain bounded');
assert.ok(Number.isFinite(report.fields.maxHeat) && report.fields.maxHeat > 0, 'thermal field should stay live and finite');
assert.ok(Number.isFinite(report.fields.maxWind), 'velocity field should stay finite');
game.render();

game.state.pointer.x = 110;
game.state.pointer.y = 180;
game.state.pointer.mode = 'focus';
game.state.pointer.down = true;
game.step(90);
assert.ok(game.state.pointer.charge > .8, 'focus casting should accumulate charge');
game.releaseFocus();
assert.equal(game.state.pointer.charge, 0, 'focus release should spend its charge');
game.state.pointer.down = false;
game.render();

game.setElement('fire');
assert.equal(game.inspect().selected, 'fire');
game.completeStage('gate');
report = game.step(180);
assert.equal(game.state.keeperActive, true, 'opening the gate should activate the keeper encounter');
assert.ok(Number.isFinite(report.objectives.keeper), 'keeper state must remain finite');
assert.equal(JSON.parse(stored.get('stormglass-save')).started, true, 'first input should create the house save contract');

console.log(JSON.stringify(report, null, 2));
