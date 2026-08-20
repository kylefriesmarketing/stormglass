import fs from 'node:fs';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
const read = name => fs.readFileSync(new URL(name, root), 'utf8');
const html = read('play-3d.html');
const css = read('stormglass-3d.css');
const game = read('stormglass-3d.js');
const worker = read('dist/server/index.js');

for (const id of ['world', 'enter', 'quest', 'mastery', 'runstats', 'elements', 'vitals', 'pause', 'ending', 'reward', 'reward-cards', 'touch-controls', 'controls-btn', 'level-count', 'legacy-note']) {
  assert.match(html, new RegExp(`id="${id}"`), `3D shell must include #${id}`);
}
for (const asset of ['stormglass-3d.css', 'lib/three.min.js', 'stormglass-3d.js', 'assets/vault-stone.jpg', 'assets/vault-floor.jpg', 'assets/elemental-mural.jpg']) {
  assert.match(html, new RegExp(asset.replace('.', '\\.')), `3D shell must load ${asset}`);
  assert.match(worker, new RegExp(asset.replace('.', '\\.')), `hosting bundle must contain ${asset}`);
}
for (const system of ['world.water', 'world.fire', 'world.steam', 'world.air', 'earthField']) {
  assert.match(game, new RegExp(system.replace('.', '\\.')), `simulation must wire ${system}`);
}
for (const reaction of ['THERMAL SHOCK', 'HEAVY MUD', 'CLAY BREAK', 'FIRESTORM']) {
  assert.match(game, new RegExp(reaction), `keeper must support ${reaction}`);
}
for (const mastery of ['Deepwell', 'Emberheart', 'Skybreath', 'Stoneblood']) {
  assert.match(html + game, new RegExp(mastery), `elemental mastery content must include ${mastery}`);
}
const arenaMatch = game.match(/const ARENA = \{ minX:([-\d.]+), maxX:([-\d.]+), minZ:([-\d.]+), maxZ:([-\d.]+), gateZ:([-\d.]+), keeperZ:([-\d.]+) \}/);
assert.ok(arenaMatch, 'arena bounds should have one authoritative definition');
const [, minX, maxX, minZ, maxZ, gateZ, keeperZ] = arenaMatch.map(Number);
assert.ok(minX < maxX && minZ < maxZ, 'arena bounds must describe positive playable space');
assert.ok(keeperZ >= minZ + 2 && keeperZ <= maxZ - 2, 'Keeper must stay inside aimable arena bounds');
assert.ok(keeperZ < gateZ, 'Keeper must be staged beyond the north gate');
assert.match(game, /PlaneGeometry\(90,108/, 'ground mesh must physically cover the expanded boss arena');
assert.match(game, /tempV\.z=clamp\(tempV\.z,ARENA\.minZ\+2,ARENA\.maxZ-2\)/, 'aiming must cover the authoritative arena');
assert.match(game, /player\.position\.z=clamp\([^;]+ARENA\.minZ\+4/, 'player must be able to enter the boss arena');
const aimMatch = game.match(/const AIM_RANGE = (\d+(?:\.\d+)?)/);
assert.ok(aimMatch && Number(aimMatch[1]) >= 30, 'free aim should have useful courtyard-scale range');
assert.match(game, /addScaledVector\(forward,14\+distance\*\.75\)/, 'follow camera must look well ahead of the player');
assert.match(game, /along<AIM_RANGE/, 'air bending must act across the full aiming range');
const pressureMatch = game.match(/const PRESSURE_FLOW = \{ intake:new THREE\.Vector3\(([-\d.]+),([-\d.]+),([-\d.]+)\), pullRadius:([-\d.]+), captureRadius:([-\d.]+), pull:([-\d.]+), captureRate:([-\d.]+), lifeMin:([-\d.]+), lifeMax:([-\d.]+) \}/);
assert.ok(pressureMatch, 'north-gate pressure flow must have explicit tuning');
const [, intakeX, intakeY, intakeZ, pullRadius, captureRadius, pull, captureRate, lifeMin, lifeMax] = pressureMatch.map(Number);
const farBoilerDistance = Math.hypot(21 - intakeX, .2 - intakeY, -5 - intakeZ);
assert.ok(pullRadius > farBoilerDistance, 'pressure current must reach the entire boiler spawn area');
let steamPos = { x: 21, y: .2, z: -5 };
let steamVel = { x: (intakeX-steamPos.x)/farBoilerDistance*4.4, y: 1, z: (intakeZ-steamPos.z)/farBoilerDistance*4.4 };
let reachedIntake = false;
for (let i=0; i<lifeMin*60; i++) {
  const dt=1/60,dx=intakeX-steamPos.x,dy=intakeY-steamPos.y,dz=intakeZ-steamPos.z,dist=Math.hypot(dx,dy,dz);
  if (dist<captureRadius) { reachedIntake=true; break; }
  const impulse=pull*dt/dist;
  steamVel.x=(steamVel.x+dx*impulse)*Math.pow(.94,dt);steamVel.y=(steamVel.y+.5*dt+dy*impulse)*Math.pow(.94,dt);steamVel.z=(steamVel.z+dz*impulse)*Math.pow(.94,dt);
  steamPos.x+=steamVel.x*dt;steamPos.y+=steamVel.y*dt;steamPos.z+=steamVel.z*dt;
}
assert.ok(reachedIntake, 'worst-case furnace steam must physically enter the pressure intake before expiring');
assert.ok(captureRadius >= 6 && captureRate > 0, 'pressure intake must be forgiving and productive');
assert.ok(lifeMin >= 6 && lifeMax > lifeMin, 'steam must survive the trip from furnace to gate');
assert.ok(.5 * pull * lifeMin * lifeMin > farBoilerDistance, 'pressure pull must cover the worst-case trip before steam expires');
assert.match(game, /PRESSURE_FLOW\.captureRate/, 'captured steam must advance gate pressure');
assert.match(game, /function updateShrines/, 'physical elemental shrine progression must update');
assert.match(game, /state\.keeperPhase===2/, 'Keeper must have a second combat phase');
assert.match(game, /function launchShockwave/, 'Tempest phase must add a radial attack');
assert.match(game, /world\.beacon/, 'objective guidance beacon must be present');
assert.match(game, /new THREE\.InstancedMesh/, 'earth debris should use GPU instancing');
for (const dungeonSystem of ['buildDungeon', 'spawnGlassling', 'activateDungeonWave', 'updateDungeon', 'spawnRelic', 'damageMobsAt']) {
  assert.match(game, new RegExp(`function ${dungeonSystem}`), `dungeon crawler must implement ${dungeonSystem}`);
}
const glasslingContract = game.match(/world\.mobs\.push\(\{([^}]+)\}\);/);
assert.ok(glasslingContract, 'glassling creation must register a complete runtime object');
for (const property of ['group', 'core', 'ring', 'shards', 'light', 'stage', 'affinity', 'hp', 'active']) {
  assert.match(glasslingContract[1], new RegExp(`\\b${property}\\b`), `glassling runtime object must include ${property}`);
}
assert.match(game, /m\.light\.intensity=/, 'dungeon update expects the registered glassling light');
assert.match(game, /m\.shards\.forEach/, 'dungeon update expects the registered glassling shards');
assert.match(game, /function buildLevelHazards/, 'each chamber must build physical encounter hazards');
assert.match(game, /function updateLevelHazards/, 'chamber hazards must update during play');
assert.match(game, /function offerReward/, 'cleared chambers must offer selectable bindings');
assert.match(game, /function chooseReward/, 'reward choices must apply to the current run');
assert.match(game, /state\.chamberCleared\[0\]&&state\.wheel>=100/, 'the water guardian gate must block progression');
assert.match(game, /state\.chamberCleared\[1\]&&state\.heat>=99\.5/, 'the furnace guardian gate must block progression');
assert.match(game, /state\.chamberCleared\[2\]&&state\.pressure>=99\.5/, 'the pressure guardian gate must block progression');
assert.match(game, /state\.running&&!state\.rewardOpen/, 'Escape must not bypass a binding choice');
assert.match(game, /const LEGACY_KEY='stormglass-legacy'/, 'persistent Stormglass progression must have a stable save key');
assert.match(game, /localStorage\.setItem\(LEGACY_KEY/, 'victory must persist earned Stormglass');
assert.match(game, /state\.maxHealth\+=state\.legacyRank\*4/, 'legacy rank must grant a persistent body bonus');
assert.match(game, /function requestControlLock/, 'pointer-lock failure must be handled without breaking input');
assert.match(game, /document\.addEventListener\('keydown',e=>handleKey\(e,true\),true\)/, 'movement keys must be captured at document level');
assert.match(game, /canvas\.addEventListener\('pointermove'/, 'drag aiming must work when pointer lock is unavailable');
assert.match(html, /data-key="KeyW"/, 'on-screen movement controls must be available');
assert.match(html, /data-action="cast"/, 'on-screen casting controls must be available');
assert.match(game, /version:'3d-alpha-3'/, 'runtime version must identify the repaired controls build');
assert.match(html, /THE SUNKEN VAULT/, '3D game must present the dungeon-crawler setting');
assert.match(html, /GLASSLINGS/, 'HUD must show enemy defeats');
assert.match(html, /RELICS/, 'HUD must show collected dungeon loot');
assert.equal((game.match(/spawnGlassling\(/g)||[]).length >= 2, true, 'dungeon must populate elemental enemies');
assert.match(game, /activateDungeonWave\(1\)/, 'water chamber completion must wake the second encounter');
assert.match(game, /activateDungeonWave\(2\)/, 'furnace completion must wake the third encounter');
assert.match(game, /state\.health=clamp\(state\.health\+state\.upgrades\.relicHeal/, 'relic pickup must restore the player using its reward-scaled value');
assert.match(game, /THREE\.DynamicDrawUsage/, 'particle buffers should update on the GPU');
assert.match(game, /shadowMap\.enabled=true/, 'real-time shadows should be enabled');
for (const asset of ['vault-stone.jpg', 'vault-floor.jpg', 'elemental-mural.jpg']) {
  assert.match(game, new RegExp(asset.replace('.', '\\.')), `renderer must load authored ${asset}`);
  assert.ok(fs.statSync(new URL(`assets/${asset}`, root)).size > 250_000, `${asset} must contain production-resolution art`);
}
assert.match(game, /function loadGameTexture/, 'renderer should configure color-correct anisotropic game textures');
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
assert.ok(worker.length > 2_000_000, 'hosting worker should embed the complete offline game and authored textures');

const module = await import(new URL(`../dist/server/index.js?test=${Date.now()}`, import.meta.url));
const rootResponse = await module.default.fetch(new Request('https://stormglass.invalid/'));
assert.equal(rootResponse.status, 200);
assert.match(await rootResponse.text(), /STORMGLASS — The Sunken Vault/);
const threeResponse = await module.default.fetch(new Request('https://stormglass.invalid/lib/three.min.js'));
assert.equal(threeResponse.status, 200);
assert.match(threeResponse.headers.get('content-type'), /javascript/);
for (const asset of ['vault-stone.jpg', 'vault-floor.jpg', 'elemental-mural.jpg']) {
  const response = await module.default.fetch(new Request(`https://stormglass.invalid/assets/${asset}`));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /image\/jpeg/);
  assert.ok((await response.arrayBuffer()).byteLength > 250_000, `${asset} must survive binary hosting packaging`);
}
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
