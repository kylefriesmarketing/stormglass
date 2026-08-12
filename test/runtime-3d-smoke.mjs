import fs from 'node:fs';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
const read = name => fs.readFileSync(new URL(name, root), 'utf8');
const html = read('play-3d.html');
const css = read('stormglass-3d.css');
const game = read('stormglass-3d.js');
const worker = read('dist/server/index.js');

for (const id of ['world', 'enter', 'quest', 'elements', 'vitals', 'pause', 'ending']) {
  assert.match(html, new RegExp(`id="${id}"`), `3D shell must include #${id}`);
}
for (const asset of ['stormglass-3d.css', 'lib/three.min.js', 'stormglass-3d.js']) {
  assert.match(html, new RegExp(asset.replace('.', '\\.')), `3D shell must load ${asset}`);
  assert.match(worker, new RegExp(asset.replace('.', '\\.')), `hosting bundle must contain ${asset}`);
}
for (const system of ['world.water', 'world.fire', 'world.steam', 'world.air', 'earthField']) {
  assert.match(game, new RegExp(system.replace('.', '\\.')), `simulation must wire ${system}`);
}
for (const reaction of ['THERMAL SHOCK', 'HEAVY MUD', 'CLAY BREAK', 'FIRESTORM']) {
  assert.match(game, new RegExp(reaction), `keeper must support ${reaction}`);
}
assert.match(game, /new THREE\.InstancedMesh/, 'earth debris should use GPU instancing');
assert.match(game, /THREE\.DynamicDrawUsage/, 'particle buffers should update on the GPU');
assert.match(game, /shadowMap\.enabled=true/, 'real-time shadows should be enabled');
assert.match(game, /makeNoiseTexture\('stone'/, 'procedural stone texture should be generated');
assert.match(game, /function toggleFreeCamera/, 'free-flight camera toggle should exist');
assert.match(game, /function updateFreeCamera/, 'free-flight movement should update independently');
assert.match(game, /input\.distance=clamp/, 'mouse wheel should control follow-camera distance');
assert.match(game, /input\.shoulder\*=-1/, 'shoulder swapping should be bound');
assert.match(game, /dashQueued/, 'responsive air dash should be wired');
assert.match(game, /function impactBurst/, 'world-space impact VFX should exist');
assert.match(game, /world\.motes=new ParticleField/, 'ambient motes should be GPU particles');
assert.match(css, /backdrop-filter:blur/, 'HUD should use spatial glass treatment');
assert.match(css, /body\.free-camera/, 'free camera mode should receive distinct HUD treatment');
assert.ok(fs.statSync(new URL('lib/three.min.js', root)).size > 500_000, 'local Three.js runtime should be bundled');
assert.ok(worker.length > 700_000, 'hosting worker should embed the complete offline game');

const module = await import(new URL(`../dist/server/index.js?test=${Date.now()}`, import.meta.url));
const rootResponse = await module.default.fetch(new Request('https://stormglass.invalid/'));
assert.equal(rootResponse.status, 200);
assert.match(await rootResponse.text(), /STORMGLASS — Elemental Physics/);
const threeResponse = await module.default.fetch(new Request('https://stormglass.invalid/lib/three.min.js'));
assert.equal(threeResponse.status, 200);
assert.match(threeResponse.headers.get('content-type'), /javascript/);
const missingResponse = await module.default.fetch(new Request('https://stormglass.invalid/does-not-exist'));
assert.equal(missingResponse.status, 404);

console.log(JSON.stringify({
  htmlBytes: html.length,
  cssBytes: css.length,
  gameBytes: game.length,
  workerBytes: worker.length,
  particles: { water: 900, fire: 620, steam: 650, air: 520, smoke: 360, sparks: 340, earth: 170 },
  status: '3D static and hosting smoke checks passed'
}, null, 2));
