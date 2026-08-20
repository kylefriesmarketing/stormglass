(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const canvas = $('#world');
  const UI = {
    boot: $('#boot'), enter: $('#enter'), loadFill: $('#load-fill'), loadLabel: $('#load-label'),
    topbar: $('#topbar'), quest: $('#quest'), elements: $('#elements'), vitals: $('#vitals'),
    reticle: $('#reticle'), castReadout: $('#cast-readout'), objective: $('#objective strong'),
    castName: $('#cast-name'), castHint: $('#cast-hint'), health: $('#health-fill'), healthValue: $('#health-value'),
    focus: $('#focus-fill'), focusValue: $('#focus-value'), toast: $('#toast'), combo: $('#combo'), damage: $('#damage-flash'),
    tutorial: $('#tutorial'), pause: $('#pause'), ending: $('#ending'), fallback: $('#fallback'),
    cameraMode: $('#camera-mode'), cameraButton: $('#camera-btn'), mastery: $('#mastery'), runstats: $('#runstats'),
    kills: $('#kill-count'), relics: $('#relic-count'), depth: $('#depth-count'), level: $('#level-count'), reward: $('#reward'), rewardCards: $('#reward-cards'),
    touchControls: $('#touch-controls'), controlsButton: $('#controls-btn'), legacyNote: $('#legacy-note')
  };

  const ELEMENTS = {
    water: { color: 0x55d9ff, name: 'WATER', hint: 'CONDUCT THE CURRENT' },
    fire: { color: 0xff6a3d, name: 'FIRE', hint: 'FEED THE FLAME' },
    air: { color: 0xc6fff1, name: 'AIR', hint: 'BEND THE FLOW' },
    earth: { color: 0xd2a861, name: 'EARTH', hint: 'GIVE FORCE A BODY' }
  };
  const REWARD_DEFS = {
    torrent:{icon:'≈',name:'Torrent Crown',desc:'+35% water force and damage',apply:u=>u.water*=1.35},
    wildfire:{icon:'△',name:'Wildfire Heart',desc:'+35% fire damage and reaction heat',apply:u=>u.fire*=1.35},
    tailwind:{icon:'◌',name:'Tailwind Step',desc:'+20% movement speed; dashes cost 35% less',apply:u=>{u.move*=1.2;u.dashCost*=.65;}},
    stonehide:{icon:'◇',name:'Stonehide',desc:'+30 maximum body and 18% damage resistance',apply:u=>{state.maxHealth+=30;state.health+=30;u.defense*=.82;}},
    reservoir:{icon:'✦',name:'Deep Reservoir',desc:'+30 maximum focus and faster recovery',apply:u=>{state.maxEnergy+=30;state.energy=state.maxEnergy;u.regen*=1.18;}},
    focuslens:{icon:'◎',name:'Focus Lens',desc:'Focus charges 45% faster and bursts cost less',apply:u=>{u.focus*=1.45;u.burstCost*=.7;}},
    stormweave:{icon:'ϟ',name:'Stormweave',desc:'+20% damage with every element',apply:u=>u.damage*=1.2},
    reclaimer:{icon:'◆',name:'Relic Reclaimer',desc:'Relics restore more; kills mend 3 body',apply:u=>{u.relicHeal+=12;u.killHeal=3;}},
    prism:{icon:'✧',name:'Prismatic Binding',desc:'+16% power to all four elements',apply:u=>{u.water*=1.16;u.fire*=1.16;u.air*=1.16;u.earth*=1.16;}}
  };
  const REWARD_SETS = [
    ['torrent','tailwind','stonehide'],
    ['wildfire','reservoir','reclaimer'],
    ['focuslens','stormweave','prism']
  ];
  const CHAMBER_NAMES=['FLOODED VESTIBULE','CINDER GALLERY','PRESSURE CRYPT','TEMPEST SANCTUM'];
  const LEGACY_KEY='stormglass-legacy';
  const ARENA = { minX:-44, maxX:44, minZ:-54, maxZ:36, gateZ:-29.7, keeperZ:-43 };
  const AIM_RANGE = 38;
  const PRESSURE_FLOW = { intake:new THREE.Vector3(0,2,-24), pullRadius:40, captureRadius:7, pull:8, captureRate:1.65, lifeMin:7, lifeMax:10 };
  const SHRINE_DEFS = [
    {key:'water',name:'Deepwell',color:0x55d9ff,pos:new THREE.Vector3(-33,0,20),gift:'Water slowly restores your body'},
    {key:'fire',name:'Emberheart',color:0xff6a3d,pos:new THREE.Vector3(33,0,18),gift:'Fire reactions strike harder'},
    {key:'air',name:'Skybreath',color:0xc6fff1,pos:new THREE.Vector3(-33,0,-20),gift:'Dashing costs less focus'},
    {key:'earth',name:'Stoneblood',color:0xd2a861,pos:new THREE.Vector3(33,0,-21),gift:'Stone wards reduce incoming damage'}
  ];
  const SAVE_KEY = 'stormglass-save';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const tempV = new THREE.Vector3();
  const tempV2 = new THREE.Vector3();
  const dummy = new THREE.Object3D();

  let renderer, scene, camera, clock, groundPlane, player, keeper, wheel, furnace, gate, gateGlow;
  let furnaceLight, playerLight, moonLight, earthField, aimRune, castBeam;
  const world = { water: null, fire: null, smoke: null, steam: null, air: null, sparks: null, motes: null, enemies: [], mobs: [], loot: [], ruins: [], vfx: [], machineRunes: [], shrines: [], lamps: [], hazards: [], beacon: null };
  const input = { keys: {}, cast: false, focus: false, focusCharge: 0, yaw: 0, pitch: -0.22, pointerLocked: false,
    distance: 11, shoulder: 1, freeCam: false, freeSpeed: 12, dashQueued: false };
  const state = {
    running: false, paused: false, ended: false, time: 0, selected: 'water', health: 100, energy: 100,
    wheel: 0, heat: 0, pressure: 0, keeperHealth: 100, keeperWet: 0, keeperHeat: 0, keeperMud: 0,
    keeperStagger: 0, keeperAwake: false, gateOpen: 0, combos: 0, casts: 0, lastSave: 0, toastTimer: 0,
    objective: 0, tutorialSeen: false, checkpoint: new THREE.Vector3(0, 0, 27), muted: false,
    moveVelocity: new THREE.Vector3(), dashCd: 0, maxEnergy: 100, maxHealth: 100, keeperPhase: 1,
    masteries: {water:0,fire:0,air:0,earth:0}, masteryDone: {water:false,fire:false,air:false,earth:false},
    dungeonKills: 0, relics: 0, dungeonWave: -1, level: 1, rewardOpen: false, rewardStage: -1,
    chamberCleared: [false,false,false], claimedRewards: [], legacyEarned: 0, legacyRank: 0, legacyTotal: 0,
    upgrades: {damage:1,water:1,fire:1,air:1,earth:1,move:1,dashCost:1,defense:1,regen:1,focus:1,burstCost:1,relicHeal:18,killHeal:0}
  };

  function makeNoiseTexture(kind, base, accent, size = 128) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d');
    x.fillStyle = base; x.fillRect(0, 0, size, size);
    if (kind === 'stone') {
      for (let y = 0; y < size; y += 24) for (let xx = -24; xx < size; xx += 40) {
        const off = (y / 24) % 2 ? 20 : 0;
        x.fillStyle = `rgba(255,255,255,${rand(.018,.055)})`; x.fillRect(xx + off + 1, y + 1, 37, 21);
        x.strokeStyle = 'rgba(0,0,0,.2)'; x.strokeRect(xx + off, y, 39, 23);
      }
    } else if (kind === 'wood') {
      for (let i = 0; i < 32; i++) { x.strokeStyle = `rgba(39,20,10,${rand(.08,.3)})`; x.lineWidth = rand(.5,2); x.beginPath(); x.moveTo(0, rand(0,size)); x.bezierCurveTo(35,rand(0,size),85,rand(0,size),size,rand(0,size)); x.stroke(); }
    } else if (kind === 'soil') {
      for (let i = 0; i < 850; i++) { const a=rand(.03,.18); x.fillStyle = Math.random()>.5?`rgba(255,220,160,${a})`:`rgba(0,0,0,${a})`; const r=rand(.3,1.7); x.fillRect(rand(0,size),rand(0,size),r,r); }
    } else if (kind === 'ceramic') {
      for (let i=0;i<18;i++){x.strokeStyle=`rgba(109,181,177,${rand(.06,.2)})`;x.lineWidth=rand(1,3);x.beginPath();x.arc(rand(0,size),rand(0,size),rand(6,40),0,Math.PI*2);x.stroke();}
    }
    for (let i = 0; i < size * 2; i++) { x.fillStyle = accent; x.globalAlpha = rand(.015,.08); x.fillRect(rand(0,size),rand(0,size),1,1); }
    x.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
  }

  function loadGameTexture(path, repeatX=1, repeatY=1, clampEdges=false) {
    const texture=new THREE.TextureLoader().load(path);
    texture.encoding=THREE.sRGBEncoding;
    texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    texture.wrapS=texture.wrapT=clampEdges?THREE.ClampToEdgeWrapping:THREE.RepeatWrapping;
    texture.repeat.set(repeatX,repeatY);
    return texture;
  }

  function makeParticleTexture(core, edge = 'rgba(255,255,255,0)') {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0, '#fff'); g.addColorStop(.16, core); g.addColorStop(.55, core); g.addColorStop(1, edge);
    x.fillStyle = g; x.fillRect(0,0,64,64); return new THREE.CanvasTexture(c);
  }

  class ParticleField {
    constructor(max, color, size, texture, opacity = 1, blending = THREE.AdditiveBlending) {
      this.max = max; this.items = Array.from({length:max}, () => ({ alive:false, p:new THREE.Vector3(), v:new THREE.Vector3(), life:0, age:0, seed:Math.random()*100 }));
      this.positions = new Float32Array(max * 3); this.positions.fill(9999);
      this.geometry = new THREE.BufferGeometry(); this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
      this.material = new THREE.PointsMaterial({ color, size, map:texture, transparent:true, opacity, depthWrite:false, blending, sizeAttenuation:true });
      this.points = new THREE.Points(this.geometry, this.material); this.points.frustumCulled = false; scene.add(this.points); this.cursor = 0;
    }
    spawn(pos, vel, life = 2) {
      let p = this.items[this.cursor++ % this.max]; p.alive=true; p.p.copy(pos); p.v.copy(vel); p.life=life; p.age=0; p.seed=Math.random()*100; return p;
    }
    update(dt, fn) {
      const a = this.positions;
      for (let i=0;i<this.max;i++) {
        const p=this.items[i];
        if (p.alive) { p.age += dt; p.life -= dt; if (p.life <= 0 || !fn(p,dt)) p.alive=false; }
        const j=i*3; if(p.alive){a[j]=p.p.x;a[j+1]=p.p.y;a[j+2]=p.p.z;}else{a[j]=9999;a[j+1]=9999;a[j+2]=9999;}
      }
      this.geometry.attributes.position.needsUpdate=true;
    }
    clear(){this.items.forEach(p=>p.alive=false);}
    countNear(pos, radius){let n=0;const r2=radius*radius;for(const p of this.items)if(p.alive&&p.p.distanceToSquared(pos)<r2)n++;return n;}
  }

  class EarthField {
    constructor(max, material) {
      this.max=max; this.items=Array.from({length:max},()=>({alive:false,p:new THREE.Vector3(),v:new THREE.Vector3(),life:0,spin:new THREE.Vector3(),scale:1}));
      this.mesh=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.18,0),material,max); this.mesh.castShadow=true;this.mesh.receiveShadow=true;this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(this.mesh);this.cursor=0;
    }
    spawn(pos,vel,life=3,scale=1){const p=this.items[this.cursor++%this.max];p.alive=true;p.p.copy(pos);p.v.copy(vel);p.life=life;p.scale=scale;p.spin.set(rand(-5,5),rand(-5,5),rand(-5,5));return p;}
    update(dt){for(let i=0;i<this.max;i++){const p=this.items[i];if(p.alive){p.life-=dt;p.v.y-=12*dt;p.p.addScaledVector(p.v,dt);if(p.p.y<.16){p.p.y=.16;p.v.y=Math.abs(p.v.y)*.28;p.v.x*=.72;p.v.z*=.72;if(p.v.lengthSq()<.18)p.life-=dt*4;}if(damageMobsAt(p.p,4.5*p.scale,'earth',2.4))p.alive=false;if(state.keeperAwake&&keeper&&p.p.distanceToSquared(tempV2.copy(keeper.position).setY(keeper.position.y+3))<12){damageKeeper(4.5*p.scale,'earth');p.alive=false;}if(p.life<=0)p.alive=false;}dummy.position.set(p.alive?p.p.x:9999,p.alive?p.p.y:9999,p.alive?p.p.z:9999);dummy.rotation.x+=p.spin.x*dt;dummy.rotation.y+=p.spin.y*dt;dummy.rotation.z+=p.spin.z*dt;dummy.scale.setScalar(p.scale);dummy.updateMatrix();this.mesh.setMatrixAt(i,dummy.matrix);}this.mesh.instanceMatrix.needsUpdate=true;}
    clear(){this.items.forEach(p=>p.alive=false);}
  }
  function makeRune(x,z,color,scale=1){const material=new THREE.MeshBasicMaterial({color,transparent:true,opacity:.18,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});const rune=new THREE.Mesh(new THREE.RingGeometry(1.8*scale,2.05*scale,48),material);rune.rotation.x=-Math.PI/2;rune.position.set(x,.08,z);scene.add(rune);world.machineRunes.push(rune);return rune;}
  function buildVfx(){
    world.motes=new ParticleField(240,0x9ee8d8,.13,makeParticleTexture('rgba(170,255,229,.7)'),.42,THREE.AdditiveBlending);
    for(let i=0;i<240;i++)world.motes.spawn(new THREE.Vector3(rand(-42,42),rand(.4,11),rand(-32,32)),new THREE.Vector3(rand(-.08,.08),rand(.02,.09),rand(-.08,.08)),999);
    const beamGeometry=new THREE.BufferGeometry();beamGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(6),3).setUsage(THREE.DynamicDrawUsage));castBeam=new THREE.Line(beamGeometry,new THREE.LineBasicMaterial({color:ELEMENTS.water.color,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false}));castBeam.frustumCulled=false;scene.add(castBeam);
    aimRune=new THREE.Mesh(new THREE.RingGeometry(.44,.57,32),new THREE.MeshBasicMaterial({color:ELEMENTS.water.color,transparent:true,opacity:.65,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));aimRune.rotation.x=-Math.PI/2;scene.add(aimRune);
    makeRune(-20,-8,0x55d9ff,1.45);makeRune(20,-8,0xff6a3d,1.55);makeRune(0,-24,0xb8fff0,1.15);
    const beacon=new THREE.Group(),beam=new THREE.Mesh(new THREE.CylinderGeometry(.12,.68,13,20,1,true),new THREE.MeshBasicMaterial({color:0x55d9ff,transparent:true,opacity:.12,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide})),halo=new THREE.Mesh(new THREE.TorusGeometry(1.15,.075,7,36),new THREE.MeshBasicMaterial({color:0x55d9ff,transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false}));
    beam.position.y=6.5;halo.rotation.x=Math.PI/2;halo.position.y=.18;beacon.add(beam,halo);scene.add(beacon);world.beacon={group:beacon,beam,halo};
  }
  function impactBurst(pos,color=0xffffff,power=1){
    if(!scene)return;const material=new THREE.MeshBasicMaterial({color,transparent:true,opacity:.85,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});const ring=new THREE.Mesh(new THREE.RingGeometry(.28,.42,28),material);ring.rotation.x=-Math.PI/2;ring.position.copy(pos);ring.position.y=Math.max(.09,ring.position.y);scene.add(ring);const light=new THREE.PointLight(color,1.8*power,6+power*4,2);light.position.copy(ring.position).add(new THREE.Vector3(0,.5,0));scene.add(light);world.vfx.push({mesh:ring,material,light,life:.5,max:.5,power});
  }
  function updateVfx(dt){
    world.motes.update(dt,(p,d)=>{p.p.addScaledVector(p.v,d);p.p.x+=Math.sin(p.seed+state.time*.35)*d*.04;p.p.z+=Math.cos(p.seed+state.time*.28)*d*.04;if(p.p.y>12)p.p.y=.3;if(p.p.x<ARENA.minX||p.p.x>ARENA.maxX)p.p.x*=-.98;if(p.p.z<ARENA.minZ||p.p.z>ARENA.maxZ)p.p.z=ARENA.maxZ;return true;});
    for(let i=world.vfx.length-1;i>=0;i--){const fx=world.vfx[i];fx.life-=dt;const t=1-fx.life/fx.max;fx.mesh.scale.setScalar(1+t*5*fx.power);fx.material.opacity=Math.max(0,(1-t)*.8);fx.light.intensity=Math.max(0,(1-t)*2*fx.power);if(fx.life<=0){scene.remove(fx.mesh);scene.remove(fx.light);fx.mesh.geometry.dispose();fx.material.dispose();world.vfx.splice(i,1);}}
    world.machineRunes.forEach((r,i)=>{r.rotation.z+=dt*(i%2?.22:-.18);const progress=[state.wheel,state.heat,state.pressure][i]/100;r.material.opacity=.08+progress*.42+Math.sin(state.time*2+i)*.035;r.scale.setScalar(1+Math.sin(state.time*1.4+i)*.025);});
    if(aimRune){aimRune.visible=!input.freeCam&&state.running&&!state.paused;const target=aimPoint();aimRune.position.set(target.x,.1,target.z);aimRune.rotation.z+=dt*.9;aimRune.material.color.setHex(ELEMENTS[state.selected].color);aimRune.scale.setScalar(1+input.focusCharge*1.8);}
    if(castBeam){castBeam.visible=!input.freeCam&&(input.cast||input.focus);const a=handPos(),b=aimPoint().clone();const pos=castBeam.geometry.attributes.position.array;pos[0]=a.x;pos[1]=a.y;pos[2]=a.z;pos[3]=b.x;pos[4]=b.y+.12;pos[5]=b.z;castBeam.geometry.attributes.position.needsUpdate=true;castBeam.material.color.setHex(ELEMENTS[state.selected].color);castBeam.material.opacity=input.cast?.32:.12+input.focusCharge*.48;}
    if(world.beacon){const targets=[[-20,-8,0x55d9ff],[20,-8,0xff6a3d],[0,-24,0xc6fff1],[keeper?.position.x||0,keeper?.position.z||ARENA.keeperZ,0xd2a861]],target=targets[Math.min(state.objective,3)];world.beacon.group.visible=state.running&&!state.ended;world.beacon.group.position.set(target[0],.05,target[1]);world.beacon.beam.material.color.setHex(target[2]);world.beacon.halo.material.color.setHex(target[2]);world.beacon.beam.material.opacity=.08+Math.sin(state.time*2.2)*.035;world.beacon.halo.material.opacity=.38+Math.sin(state.time*3)*.17;world.beacon.halo.rotation.z+=dt*.6;}
    world.shrines.forEach((s,i)=>{s.crystal.rotation.y+=dt*(.55+i*.08);s.orbit.rotation.z+=dt*(i%2?.7:-.7);const progress=state.masteries[s.def.key]/100;s.crystal.position.y=2.05+Math.sin(state.time*1.8+i)*.12;s.crystalMat.emissiveIntensity=.2+progress*1.4+(s.done?Math.sin(state.time*4)*.35:0);s.light.intensity=.25+progress*1.8;});
    world.lamps.forEach(l=>{const pulse=1+Math.sin(state.time*3.6+l.seed)*.08+Math.sin(state.time*11+l.seed)*.025;l.light.intensity=l.base*pulse;l.bulb.material.emissiveIntensity=2.45+pulse*.55;l.cone.material.opacity=.045+pulse*.012;l.group.rotation.z=Math.sin(state.time*.7+l.seed)*.006;});
    if(player?.userData.aura){player.userData.aura.rotation.z+=dt*.5;player.userData.aura.material.color.setHex(ELEMENTS[state.selected].color);player.userData.aura.material.opacity=.16+(input.cast?.11:0);}
    if(player?.userData.orbit){player.userData.orbit.rotation.y+=dt*(.8+input.focusCharge);player.userData.orbit.children.forEach((g,i)=>g.position.y=Math.sin(state.time*2+i)*.18);}
    playerLight.color.setHex(ELEMENTS[state.selected].color);playerLight.intensity=1.05+(input.cast?.55:0)+input.focusCharge*1.2;
  }

  function mat(opts){return new THREE.MeshStandardMaterial(opts);}
  function mesh(geo, material, x,y,z, cast=true, receive=true){const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);m.castShadow=cast;m.receiveShadow=receive;scene.add(m);return m;}
  function box(w,h,d,material,x,y,z){return mesh(new THREE.BoxGeometry(w,h,d),material,x,y,z);}

  function buildWorld() {
    const stoneTex=loadGameTexture('assets/vault-stone.jpg',1.35,1.35);
    const floorTex=loadGameTexture('assets/vault-floor.jpg',4.2,5.2);
    const muralTex=loadGameTexture('assets/elemental-mural.jpg',1,1,true);
    const woodTex=makeNoiseTexture('wood','#4b3021','rgba(211,154,87,.22)');woodTex.repeat.set(3,5);
    const ceramicTex=makeNoiseTexture('ceramic','#607f7c','rgba(192,246,230,.24)');ceramicTex.repeat.set(3,3);
    const stone=mat({map:stoneTex,color:0x9ba8a4,roughness:.88,metalness:.035});
    const soil=mat({map:floorTex,color:0x8da29c,roughness:.92,metalness:.04});
    const wood=mat({map:woodTex,color:0x9a7250,roughness:.75,metalness:.05});
    const metal=mat({color:0x627474,roughness:.32,metalness:.78});
    const bronze=mat({color:0x8d6238,roughness:.38,metalness:.7});
    const ceramic=mat({map:ceramicTex,color:0xb1cec5,roughness:.38,metalness:.08});
    world.materials={stone,soil,wood,metal,bronze,ceramic,muralTex};

    groundPlane=mesh(new THREE.PlaneGeometry(90,108,20,24),soil,0,0,0,false,true);groundPlane.rotation.x=-Math.PI/2;
    const under=mesh(new THREE.PlaneGeometry(124,132),mat({color:0x071012,roughness:1}),0,-.12,-6,false,true);under.rotation.x=-Math.PI/2;
    // Broken outer walls and an ancient central causeway.
    for(let z=-49;z<=31;z+=8){const h=rand(2.8,6.8);box(rand(2.7,5),h,2.1,stone,-43,h/2,z).rotation.y=rand(-.08,.08);box(rand(2.7,5),h,2.1,stone,43,h/2,z).rotation.y=rand(-.08,.08);}
    for(let x=-38;x<=38;x+=8){if(Math.abs(x)<7)continue;const h=rand(2.4,5.4);box(rand(3.2,6),h,2,stone,x,h/2,-34).rotation.y=rand(-.06,.06);}
    for(let x=-40;x<=40;x+=10){const b=box(rand(2,5),rand(.25,.7),rand(1.5,4),stone,x,.15,rand(-26,30));b.rotation.y=rand(0,Math.PI);}
    for(const p of [[-31,-19],[31,-19],[-29,14],[29,14],[-12,-18],[12,-18]]){
      const col=mesh(new THREE.CylinderGeometry(1.05,1.35,rand(4,8),12),stone,p[0],2.5,p[1]);world.ruins.push(col);
      const cap=box(2.8,.5,2.8,stone,p[0],5,p[1]);cap.rotation.y=Math.PI/4;
    }
    // Water channels.
    const waterMat=mat({color:0x2a99b9,roughness:.1,metalness:.15,transparent:true,opacity:.48,emissive:0x0a536a,emissiveIntensity:.25});
    const channel=mesh(new THREE.PlaneGeometry(5,38),waterMat,-20,.035,10,false,false);channel.rotation.x=-Math.PI/2;
    for(let z=-8;z<=28;z+=6){box(.45,.3,5.5,stone,-22.7,.06,z);box(.45,.3,5.5,stone,-17.3,.06,z);}
    // The western wheel.
    wheel=new THREE.Group();wheel.position.set(-20,3.4,-8);scene.add(wheel);
    const rim=new THREE.Mesh(new THREE.TorusGeometry(3.25,.25,10,30),wood);rim.castShadow=true;wheel.add(rim);
    const hub=new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,1.2,14),bronze);hub.rotation.x=Math.PI/2;hub.castShadow=true;wheel.add(hub);
    for(let i=0;i<10;i++){const a=i*Math.PI*2/10;const spoke=new THREE.Mesh(new THREE.BoxGeometry(.18,3,.2),wood);spoke.position.set(Math.sin(a)*1.5,Math.cos(a)*1.5,0);spoke.rotation.z=-a;spoke.castShadow=true;wheel.add(spoke);const paddle=new THREE.Mesh(new THREE.BoxGeometry(1.45,.38,.62),wood);paddle.position.set(Math.sin(a)*3.35,Math.cos(a)*3.35,0);paddle.rotation.z=-a;paddle.castShadow=true;wheel.add(paddle);}
    box(8,.8,3,stone,-20,.4,-8);box(1,5,2,stone,-24,2.5,-8);box(1,5,2,stone,-16,2.5,-8);

    // The eastern furnace.
    furnace=new THREE.Group();furnace.position.set(20,0,-8);scene.add(furnace);
    const body=new THREE.Mesh(new THREE.CylinderGeometry(3.3,4,5.8,12,1,false,0,Math.PI*2),stone);body.position.y=2.9;body.castShadow=true;body.receiveShadow=true;furnace.add(body);
    const mouth=new THREE.Mesh(new THREE.CircleGeometry(1.55,24),mat({color:0x140b08,emissive:0x441307,emissiveIntensity:1}));mouth.position.set(0,2.25,3.02);furnace.add(mouth);furnace.userData.mouth=mouth;
    for(let i=0;i<4;i++){const ring=new THREE.Mesh(new THREE.TorusGeometry(3.5+i*.08,.15,8,24),bronze);ring.position.y=1.4+i*1.05;ring.rotation.x=Math.PI/2;furnace.add(ring);}
    const chimney=new THREE.Mesh(new THREE.CylinderGeometry(1.25,1.7,3.5,10),metal);chimney.position.y=7.3;chimney.castShadow=true;furnace.add(chimney);
    furnaceLight=new THREE.PointLight(0xff5c2a,0,18,2);furnaceLight.position.set(20,3,-5);scene.add(furnaceLight);

    // Pressure pipes and north gate.
    const pipeMat=bronze;
    for(const x of [-3.6,3.6]){const pipe=new THREE.Mesh(new THREE.CylinderGeometry(.35,.35,14,10),pipeMat);pipe.position.set(x,7,-27);pipe.castShadow=true;scene.add(pipe);}
    gate=new THREE.Group();gate.position.set(0,0,-29.7);scene.add(gate);
    const slab=box(9,10,1.1,stone,0,5,-29.7);scene.remove(slab);gate.add(slab);slab.position.set(0,5,0);
    for(let x=-3.3;x<=3.3;x+=1.1){const bar=new THREE.Mesh(new THREE.BoxGeometry(.18,9,.4),metal);bar.position.set(x,4.5,.65);gate.add(bar);}for(let y=1;y<=8;y+=2){const bar=new THREE.Mesh(new THREE.BoxGeometry(7.4,.18,.4),metal);bar.position.set(0,y,.65);gate.add(bar);}
    const arch=new THREE.Mesh(new THREE.TorusGeometry(6,.9,10,32,Math.PI),stone);arch.position.set(0,8.5,0);arch.rotation.z=Math.PI;gate.add(arch);
    gateGlow=new THREE.PointLight(0x73ffe4,0,18,2);gateGlow.position.set(0,5,-26);scene.add(gateGlow);
    // Pressure bowl where steam is collected.
    const bowl=new THREE.Mesh(new THREE.TorusGeometry(2.2,.28,9,24),bronze);bowl.position.set(0,1.5,-24);bowl.rotation.x=Math.PI/2;scene.add(bowl);
    const bowlDisk=new THREE.Mesh(new THREE.CircleGeometry(2.15,24),mat({color:0x163c3f,emissive:0x0f6f71,emissiveIntensity:.2,transparent:true,opacity:.75}));bowlDisk.position.set(0,1.5,-24);bowlDisk.rotation.x=-Math.PI/2;scene.add(bowlDisk);world.bowl=bowlDisk;

    buildDungeon(stone,bronze,ceramic,muralTex);
    buildShrines(stone,bronze);
    buildPlayer(ceramic,wood,metal);
    buildKeeper(ceramic,bronze,stone);
    buildParticles(stone);
  }

  function buildDungeon(stone,bronze,ceramic,muralTex){
    const lampShell=mat({color:0x3d746f,roughness:.28,metalness:.82});
    const createLamp=(x,y,z,color,base=.72)=>{const group=new THREE.Group(),chain=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,2.2,6),bronze),bulb=new THREE.Mesh(new THREE.OctahedronGeometry(.34),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:2.8,roughness:.12})),cage=new THREE.Mesh(new THREE.TorusGeometry(.48,.045,6,16),lampShell),cone=new THREE.Mesh(new THREE.CylinderGeometry(.18,2.5,7,20,1,true),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.055,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide})),light=new THREE.PointLight(color,base,15,2);chain.position.y=1.1;bulb.position.y=-.3;cage.position.y=-.3;cage.rotation.x=Math.PI/2;cone.position.y=-3.75;light.position.y=-.3;group.add(chain,bulb,cage,cone,light);group.position.set(x,y,z);scene.add(group);world.lamps.push({group,bulb,cone,light,base,seed:rand(0,9)});return group;};
    for(const z of [21,3,-15]){
      for(let x=-39;x<=39;x+=6.5){
        if(Math.abs(x)<5.5)continue;
        const wall=box(5.8,rand(4.8,8),1.7,stone,x,3.2,z);
        wall.rotation.y=rand(-.025,.025);
      }
      const arch=new THREE.Mesh(new THREE.TorusGeometry(6,.72,10,34,Math.PI),bronze);
      arch.position.set(0,6.4,z);
      arch.rotation.z=Math.PI;
      arch.castShadow=true;
      scene.add(arch);
      for(const side of [-1,1]){
        const buttress=box(2.2,8.4,2.8,stone,side*8.2,4.2,z);
        buttress.rotation.z=side*.035;
      }
    }
    for(const room of [{z:13,color:0x55d9ff},{z:-5,color:0xff6a3d},{z:-22,color:0xc6fff1},{z:-43,color:0xd2a861}]){
      const z=room.z;
      const floorRing=new THREE.Mesh(new THREE.RingGeometry(8.8,9.15,64),new THREE.MeshBasicMaterial({color:room.color,transparent:true,opacity:.13,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
      floorRing.rotation.x=-Math.PI/2;floorRing.position.set(0,.065,z);scene.add(floorRing);
      const inset=new THREE.Mesh(new THREE.CylinderGeometry(8.3,8.7,.18,32),world.materials.soil);inset.position.set(0,.02,z);inset.receiveShadow=true;scene.add(inset);
      for(let i=0;i<8;i++){const a=i*Math.PI/4,r=10.4;const brace=box(.7,rand(2.4,4.6),1.25,bronze,Math.sin(a)*r,1.2,z+Math.cos(a)*r);brace.rotation.y=a;}
    }
    for(const [x,z,color] of [[-7,20,0x55d9ff],[7,20,0x55d9ff],[-7,2,0xff6a3d],[7,2,0xff6a3d],[-7,-16,0xc6fff1],[7,-16,0xc6fff1]]){
      const sconce=new THREE.Mesh(new THREE.OctahedronGeometry(.34),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:2.5,roughness:.12}));
      sconce.position.set(x,3,z);scene.add(sconce);
      createLamp(x,8.7,z-3,color,.58);
    }
    const muralMat=new THREE.MeshStandardMaterial({map:muralTex,color:0xa4b1ad,emissive:0x0b3437,emissiveIntensity:.38,roughness:.68,metalness:.12});
    const mural=new THREE.Mesh(new THREE.PlaneGeometry(23,23),muralMat);mural.position.set(0,10,-53.35);scene.add(mural);
    for(const [w,h,x,y] of [[25,1,0,21.7],[25,1,0,-1.7],[1,24,-12,10],[1,24,12,10]]){const frame=box(w,h,.8,bronze,x,y,-53);frame.castShadow=true;}
    createLamp(-10,12,-45,0x55d9ff,1.05);createLamp(10,12,-45,0xff9b54,.92);
    for(let i=0;i<4;i++){const step=box(18-i*1.3,.32,2.2,stone,0,.16+i*.28,-35.8-i*1.5);step.receiveShadow=true;}
    buildLevelHazards(stone,bronze);
    [['water',-13,15,0],['earth',0,10,0],['air',13,15,0],['fire',-15,-3,1],['air',0,-9,1],['earth',15,-3,1],['earth',-15,-21,2],['fire',-5,-25,2],['water',6,-19,2],['air',15,-24,2]].forEach(v=>spawnGlassling(v[1],v[2],v[3],v[0],ceramic));
  }

  function buildLevelHazards(stone,bronze){
    const defs=[
      {stage:0,type:'surge',color:0x55d9ff,x:-6,z:13,r:3.6,period:4.2,offset:0},
      {stage:0,type:'surge',color:0x55d9ff,x:7,z:17,r:3.4,period:4.2,offset:2.1},
      {stage:1,type:'vent',color:0xff6a3d,x:-8,z:-5,r:3.1,period:3.6,offset:.4},
      {stage:1,type:'vent',color:0xff6a3d,x:8,z:-5,r:3.1,period:3.6,offset:1.6},
      {stage:1,type:'vent',color:0xff9b54,x:0,z:-11,r:2.8,period:3.6,offset:2.8},
      {stage:2,type:'gust',color:0xc6fff1,x:-8,z:-22,r:3.5,period:3.2,offset:.2},
      {stage:2,type:'gust',color:0xc6fff1,x:8,z:-22,r:3.5,period:3.2,offset:1.3},
      {stage:2,type:'gust',color:0xc6fff1,x:0,z:-27,r:3.2,period:3.2,offset:2.4}
    ];
    for(const def of defs){
      const group=new THREE.Group();group.position.set(def.x,0,def.z);scene.add(group);
      const plinth=new THREE.Mesh(new THREE.CylinderGeometry(def.r*.72,def.r*.82,.14,24),stone);plinth.position.y=.02;plinth.receiveShadow=true;group.add(plinth);
      const diskMat=new THREE.MeshBasicMaterial({color:def.color,transparent:true,opacity:.025,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});
      const disk=new THREE.Mesh(new THREE.CircleGeometry(def.r,32),diskMat);disk.rotation.x=-Math.PI/2;disk.position.y=.11;group.add(disk);
      const ringMat=new THREE.MeshBasicMaterial({color:def.color,transparent:true,opacity:.12,blending:THREE.AdditiveBlending,depthWrite:false});
      const ring=new THREE.Mesh(new THREE.TorusGeometry(def.r*.76,.08,7,36),ringMat);ring.rotation.x=Math.PI/2;ring.position.y=.14;group.add(ring);
      for(let i=0;i<6;i++){const a=i*Math.PI/3,marker=new THREE.Mesh(new THREE.ConeGeometry(.13,.55,5),bronze);marker.position.set(Math.cos(a)*def.r*.72,.31,Math.sin(a)*def.r*.72);marker.rotation.z=Math.cos(a)*.35;marker.rotation.x=Math.sin(a)*.35;group.add(marker);}
      world.hazards.push({...def,group,disk,ring,lastHit:-1});
    }
  }

  function spawnGlassling(x,z,stage,affinity,ceramic){
    const color=ELEMENTS[affinity].color,group=new THREE.Group();group.position.set(x,0,z);group.visible=false;scene.add(group);const core=new THREE.Mesh(new THREE.OctahedronGeometry(.62),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:1.65,roughness:.14,transparent:true,opacity:.92}));core.position.y=1.45;group.add(core);const shell=new THREE.Mesh(new THREE.DodecahedronGeometry(1.08,0),ceramic.clone());shell.material.transparent=true;shell.material.opacity=.36;shell.material.roughness=.22;shell.position.y=1.45;shell.castShadow=true;group.add(shell);const ring=new THREE.Mesh(new THREE.TorusGeometry(1.28,.085,7,26),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.62,blending:THREE.AdditiveBlending,depthWrite:false}));ring.position.y=1.45;ring.rotation.x=Math.PI/2;group.add(ring);const shadow=new THREE.Mesh(new THREE.CircleGeometry(1.18,24),new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.26,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.025;group.add(shadow);const shards=[];for(let i=0;i<5;i++){const shard=new THREE.Mesh(new THREE.TetrahedronGeometry(.28+stage*.035),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.5,roughness:.32,metalness:.24})),a=i*Math.PI*2/5;shard.position.set(Math.cos(a)*1.55,1.45+Math.sin(i*2.3)*.38,Math.sin(a)*1.55);shard.rotation.set(rand(0,3),rand(0,3),rand(0,3));shard.castShadow=true;group.add(shard);shards.push(shard);}const light=new THREE.PointLight(color,.5,6,2);light.position.y=1.5;group.add(light);world.mobs.push({group,core,ring,shards,light,stage,affinity,hp:24+stage*8,maxHp:24+stage*8,active:false,attack:rand(.3,1.1),seed:rand(0,10)});
  }

  function activateDungeonWave(stage){
    if(stage<=state.dungeonWave)return;state.dungeonWave=stage;let count=0;world.mobs.forEach(m=>{if(m.stage===stage&&!m.active&&m.hp>0){m.active=true;m.group.visible=true;count++;}});if(count){const names=['THE FLOODED VESTIBULE','THE CINDER GALLERY','THE PRESSURE CRYPT'];reaction(names[stage],`${count} glasslings stir in the dark`,1);toast('Clear the chamber or bend past its guardians.');}
  }

  function guardiansRemaining(stage=state.dungeonWave){return world.mobs.filter(m=>m.stage===stage&&m.hp>0).length;}
  function checkChamberClear(){const stage=state.dungeonWave;if(stage<0||stage>2||state.chamberCleared[stage]||guardiansRemaining(stage)>0)return;state.chamberCleared[stage]=true;state.level=stage+2;reaction(`${CHAMBER_NAMES[stage]} CONQUERED`,'The vault yields a binding',1);offerReward(stage);}
  function offerReward(stage){if(state.ended||state.rewardOpen||state.rewardStage>=stage)return;state.rewardOpen=true;state.rewardStage=stage;state.paused=true;input.cast=false;input.focus=false;audio.stopLoop();document.exitPointerLock?.();UI.rewardCards.replaceChildren();for(const id of REWARD_SETS[stage]){const def=REWARD_DEFS[id],button=document.createElement('button');button.className='reward-card';button.type='button';button.dataset.reward=id;button.setAttribute('role','listitem');const icon=document.createElement('span');icon.className='reward-icon';const glyph=document.createElement('i');glyph.textContent=def.icon;icon.append(glyph);const name=document.createElement('b');name.textContent=def.name;const desc=document.createElement('small');desc.textContent=def.desc;button.append(icon,name,desc);button.addEventListener('click',()=>chooseReward(id),{once:true});UI.rewardCards.append(button);}UI.reward.classList.add('active');UI.rewardCards.querySelector('button')?.focus();}
  function chooseReward(id){if(!state.rewardOpen||!REWARD_DEFS[id])return;const def=REWARD_DEFS[id];def.apply(state.upgrades);state.claimedRewards.push(id);state.rewardOpen=false;state.paused=false;state.health=clamp(state.health+12,0,state.maxHealth);state.energy=state.maxEnergy;UI.reward.classList.remove('active');clock.getDelta();impactBurst(player.position.clone().setY(.2),0xf1cc78,2.4);reactionLock=0;reaction(`${def.name.toUpperCase()} BOUND`,def.desc,1);toast(`${def.name} will shape the rest of this descent.`);audio.chord();save();setTimeout(()=>{canvas.focus({preventScroll:true});requestControlLock();},100);}
  function spawnRelic(pos,color){
    const group=new THREE.Group(),gem=new THREE.Mesh(new THREE.OctahedronGeometry(.34),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:1.8,roughness:.12})),ring=new THREE.Mesh(new THREE.TorusGeometry(.55,.055,6,20),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.55}));gem.position.y=.65;ring.position.y=.65;ring.rotation.x=Math.PI/2;group.add(gem,ring);group.position.copy(pos).setY(0);scene.add(group);world.loot.push({group,gem,ring,seed:rand(0,10)});
  }

  function defeatMob(m){m.active=false;m.hp=0;scene.remove(m.group);state.dungeonKills++;if(state.upgrades.killHeal)state.health=clamp(state.health+state.upgrades.killHeal,0,state.maxHealth);spawnRelic(m.group.position,ELEMENTS[m.affinity].color);impactBurst(m.group.position.clone().setY(1),ELEMENTS[m.affinity].color,1.4);audio.reaction();checkChamberClear();}
  function damageMobsAt(pos,amount,type,radius=2.2){let hit=false;for(const m of world.mobs)if(m.active&&m.group.position.distanceToSquared(pos)<radius*radius){let mult=m.affinity===type?.55:1;if((m.affinity==='fire'&&type==='water')||(m.affinity==='earth'&&type==='air'))mult=1.65;m.hp-=amount*mult;m.core.scale.setScalar(1+Math.min(.45,amount*.08));if(m.hp<=0)defeatMob(m);hit=true;}return hit;}

  function buildShrines(stone,bronze){
    SHRINE_DEFS.forEach((def,index)=>{
      const group=new THREE.Group();group.position.copy(def.pos);scene.add(group);
      const base=new THREE.Mesh(new THREE.CylinderGeometry(2.3,2.75,.75,8),stone);base.position.y=.38;base.castShadow=true;base.receiveShadow=true;group.add(base);
      const rim=new THREE.Mesh(new THREE.TorusGeometry(1.65,.16,8,32),bronze);rim.position.y=.84;rim.rotation.x=Math.PI/2;group.add(rim);
      const crystalMat=new THREE.MeshStandardMaterial({color:def.color,emissive:def.color,emissiveIntensity:.25,roughness:.22,metalness:.28,transparent:true,opacity:.76});
      const crystal=new THREE.Mesh(new THREE.OctahedronGeometry(.72,0),crystalMat);crystal.position.y=2.05;crystal.rotation.z=Math.PI/4;crystal.castShadow=true;group.add(crystal);
      const orbit=new THREE.Mesh(new THREE.TorusGeometry(1.05,.055,6,28),new THREE.MeshBasicMaterial({color:def.color,transparent:true,opacity:.22,blending:THREE.AdditiveBlending,depthWrite:false}));orbit.position.y=2.05;orbit.rotation.x=index%2?Math.PI/2:Math.PI/3;group.add(orbit);
      const light=new THREE.PointLight(def.color,.32,7,2);light.position.y=2.1;group.add(light);
      world.shrines.push({def,group,crystal,crystalMat,orbit,light,done:false});
    });
  }

  function buildPlayer(ceramic,wood,metal){
    player=new THREE.Group();player.position.copy(state.checkpoint);scene.add(player);
    const robe=mat({color:0x173f49,roughness:.7,emissive:0x08272e,emissiveIntensity:.45});
    const trim=mat({color:0x86bcb0,roughness:.55,metalness:.18});
    const body=new THREE.Mesh(new THREE.CylinderGeometry(.62,.98,2.3,10),robe);body.position.y=1.4;body.castShadow=true;player.add(body);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.46,16,12),ceramic);head.position.y=2.95;head.castShadow=true;player.add(head);
    const hat=new THREE.Mesh(new THREE.ConeGeometry(.85,1.75,10),robe);hat.position.set(.15,4,0);hat.rotation.z=-.14;hat.castShadow=true;player.add(hat);
    const brim=new THREE.Mesh(new THREE.CylinderGeometry(1.05,1.05,.14,16),trim);brim.position.y=3.35;brim.castShadow=true;player.add(brim);
    const staff=new THREE.Mesh(new THREE.CylinderGeometry(.07,.1,3.2,8),wood);staff.position.set(.78,1.8,.15);staff.rotation.z=-.18;staff.castShadow=true;player.add(staff);player.userData.staff=staff;
    const crystal=new THREE.Mesh(new THREE.OctahedronGeometry(.22),mat({color:0x9cebe0,emissive:0x4af1d8,emissiveIntensity:1.8,roughness:.2}));crystal.position.set(1.05,3.35,.15);player.add(crystal);player.userData.crystal=crystal;
    const mantle=new THREE.Mesh(new THREE.TorusGeometry(.78,.14,8,20,Math.PI*1.72),trim);mantle.position.set(0,2.55,-.04);mantle.rotation.set(Math.PI/2,0,.45);mantle.castShadow=true;player.add(mantle);
    for(const side of [-1,1]){const clasp=new THREE.Mesh(new THREE.OctahedronGeometry(.17),metal);clasp.position.set(side*.57,2.65,.32);clasp.castShadow=true;player.add(clasp);}
    const sash=new THREE.Mesh(new THREE.TorusGeometry(.71,.08,7,18),metal);sash.position.y=1.62;sash.rotation.x=Math.PI/2;player.add(sash);
    const aura=new THREE.Mesh(new THREE.RingGeometry(1.12,1.27,48),new THREE.MeshBasicMaterial({color:0x55d9ff,transparent:true,opacity:.18,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));aura.rotation.x=-Math.PI/2;aura.position.y=.035;player.add(aura);player.userData.aura=aura;
    const orbit=new THREE.Group();orbit.position.y=2.05;player.add(orbit);player.userData.orbit=orbit;
    for(let i=0;i<4;i++){const key=['water','fire','air','earth'][i],gem=new THREE.Mesh(new THREE.OctahedronGeometry(.105),new THREE.MeshBasicMaterial({color:ELEMENTS[key].color,transparent:true,opacity:.8})),a=i*Math.PI/2;gem.position.set(Math.cos(a)*1.08,0,Math.sin(a)*1.08);orbit.add(gem);}
    const cape=new THREE.Mesh(new THREE.PlaneGeometry(1.2,1.85),new THREE.MeshStandardMaterial({color:0x0b2932,roughness:.92,side:THREE.DoubleSide}));cape.position.set(0,1.63,-.72);cape.rotation.x=-.08;cape.castShadow=true;player.add(cape);
    player.userData.cape=cape;
    playerLight=new THREE.PointLight(0x73e8da,1.1,8,2);playerLight.position.set(0,3,0);player.add(playerLight);
  }

  function buildKeeper(ceramic,bronze,stone){
    keeper=new THREE.Group();keeper.position.set(0,0,-40);scene.add(keeper);
    const core=mat({color:0xb5d5cd,map:world.materials.ceramic.map,roughness:.35,metalness:.1,emissive:0x173c3b,emissiveIntensity:.3});
    const torso=new THREE.Mesh(new THREE.CylinderGeometry(1.6,2.15,4.4,10),core);torso.position.y=3.2;torso.castShadow=true;keeper.add(torso);keeper.userData.coreMat=core;
    const head=new THREE.Mesh(new THREE.DodecahedronGeometry(1.45,1),core);head.position.y=6.1;head.castShadow=true;keeper.add(head);
    for(const side of [-1,1]){const arm=new THREE.Mesh(new THREE.CylinderGeometry(.38,.56,4.4,8),core);arm.position.set(side*2.25,3.4,0);arm.rotation.z=side*.45;arm.castShadow=true;keeper.add(arm);}
    const crown=new THREE.Mesh(new THREE.TorusGeometry(1.65,.22,8,10),bronze);crown.position.y=7.6;crown.rotation.x=Math.PI/2;keeper.add(crown);
    for(let i=0;i<7;i++){const a=i*Math.PI*2/7,spire=new THREE.Mesh(new THREE.ConeGeometry(.2,1.25,5),bronze);spire.position.set(Math.cos(a)*1.62,8.12,Math.sin(a)*1.62);spire.rotation.z=Math.cos(a)*.18;spire.rotation.x=Math.sin(a)*.18;spire.castShadow=true;keeper.add(spire);}
    for(const side of [-1,1]){const pauldron=new THREE.Mesh(new THREE.DodecahedronGeometry(.82,0),stone);pauldron.position.set(side*2.15,5.15,0);pauldron.scale.set(1.35,.62,1);pauldron.castShadow=true;keeper.add(pauldron);}
    const chestGem=new THREE.Mesh(new THREE.OctahedronGeometry(.58),new THREE.MeshStandardMaterial({color:0x55d9ff,emissive:0x1bc7c4,emissiveIntensity:1.4,roughness:.1,transparent:true,opacity:.86}));chestGem.position.set(0,4.1,1.75);keeper.add(chestGem);keeper.userData.chestGem=chestGem;
    const mantleRing=new THREE.Mesh(new THREE.TorusGeometry(2.2,.12,8,30),new THREE.MeshBasicMaterial({color:0xd2a861,transparent:true,opacity:.42,blending:THREE.AdditiveBlending,depthWrite:false}));mantleRing.position.y=5.25;mantleRing.rotation.x=Math.PI/2;keeper.add(mantleRing);keeper.userData.mantleRing=mantleRing;
    const bossShadow=new THREE.Mesh(new THREE.CircleGeometry(3.4,32),new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.38,depthWrite:false}));bossShadow.rotation.x=-Math.PI/2;bossShadow.position.y=.03;keeper.add(bossShadow);
    const eyeMat=mat({color:0x152423,emissive:0x66ffe8,emissiveIntensity:2.5});
    for(const x of [-.48,.48]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.15,10,8),eyeMat);eye.position.set(x,6.25,1.23);keeper.add(eye);}keeper.userData.eyeMat=eyeMat;
    // Kintsugi-like crack lines.
    const pts=[];for(let i=0;i<28;i++){const a=rand(0,Math.PI*2),y=rand(1.5,6.5),r=lerp(2,.9,y/7);pts.push(new THREE.Vector3(Math.cos(a)*r,y,Math.sin(a)*r),new THREE.Vector3(Math.cos(a+.24)*r*.9,y+rand(.2,.65),Math.sin(a+.24)*r*.9));}
    const cracks=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:0xe7b85c,transparent:true,opacity:.28}));keeper.add(cracks);keeper.userData.cracks=cracks;
    const aura=new THREE.Mesh(new THREE.RingGeometry(3.6,3.92,64),new THREE.MeshBasicMaterial({color:0xd2a861,transparent:true,opacity:.22,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));aura.rotation.x=-Math.PI/2;aura.position.y=.06;keeper.add(aura);keeper.userData.aura=aura;
    const backLight=new THREE.PointLight(0x73ffe4,1.35,16,2);backLight.position.set(0,6,-2);keeper.add(backLight);
    keeper.userData.backLight=backLight;
    keeper.visible=false;
  }

  function buildParticles(stone){
    world.water=new ParticleField(900,0x5ad9ff,.38,makeParticleTexture('rgba(64,198,255,.8)'));
    world.fire=new ParticleField(620,0xff6a28,.48,makeParticleTexture('rgba(255,92,20,.9)'));
    world.smoke=new ParticleField(360,0x7d8588,.72,makeParticleTexture('rgba(100,110,114,.4)'),.38,THREE.NormalBlending);
    world.steam=new ParticleField(650,0xd9fff6,.58,makeParticleTexture('rgba(225,255,249,.7)'),.58,THREE.NormalBlending);
    world.air=new ParticleField(520,0xb8fff0,.32,makeParticleTexture('rgba(171,255,238,.45)'),.42,THREE.AdditiveBlending);
    world.sparks=new ParticleField(340,0xffd678,.22,makeParticleTexture('rgba(255,211,93,.92)'));
    earthField=new EarthField(170,stone);
    buildVfx();
  }

  function initScene(){
    try {
      renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    } catch(e){ UI.boot.classList.remove('active');UI.fallback.classList.add('active');return false; }
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.setSize(innerWidth,innerHeight,false);
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputEncoding=THREE.sRGBEncoding;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06;
    scene=new THREE.Scene();scene.background=new THREE.Color(0x040c12);scene.fog=new THREE.FogExp2(0x061219,.0175);
    camera=new THREE.PerspectiveCamera(54,innerWidth/innerHeight,.1,180);camera.position.set(0,9,38);
    scene.add(new THREE.HemisphereLight(0x79aeb4,0x07100d,.72));
    moonLight=new THREE.DirectionalLight(0xb5e5ee,1.55);moonLight.position.set(-22,32,18);moonLight.castShadow=true;moonLight.shadow.mapSize.set(2048,2048);moonLight.shadow.camera.left=-45;moonLight.shadow.camera.right=45;moonLight.shadow.camera.top=40;moonLight.shadow.camera.bottom=-40;moonLight.shadow.camera.near=1;moonLight.shadow.camera.far=90;moonLight.shadow.bias=-.00025;scene.add(moonLight);
    const warm=new THREE.DirectionalLight(0xffbd78,.58);warm.position.set(28,13,-30);scene.add(warm);
    buildWorld();clock=new THREE.Clock();resize();return true;
  }

  function resize(){if(!renderer)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight,false);}
  function requestControlLock(){try{const pending=canvas.requestPointerLock?.();pending?.catch?.(()=>{});}catch(e){}}

  function bindInput(){
    canvas.tabIndex=0;
    addEventListener('resize',resize);
    const handleKey=(e,down)=>{if(!e.code)return;input.keys[e.code]=down;if(['KeyW','KeyA','KeyS','KeyD','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();if(!down)return;if(/^Digit[1-4]$/.test(e.code)&&!input.freeCam)selectElement(['water','fire','air','earth'][+e.code.slice(-1)-1]);if(e.code==='KeyC'&&!e.repeat&&state.running)toggleFreeCamera();if(e.code==='KeyQ'&&!e.repeat&&!input.freeCam){input.shoulder*=-1;toast(input.shoulder>0?'Casting over right shoulder':'Casting over left shoulder');}if(e.code==='KeyR'&&!e.repeat){input.yaw=0;input.pitch=-.22;input.distance=11;}if(e.code==='Space'&&!e.repeat&&!input.freeCam)input.dashQueued=true;if(e.code==='Escape'&&state.running&&!state.rewardOpen){if(input.freeCam)toggleFreeCamera();else setPaused(!state.paused);}};
    document.addEventListener('keydown',e=>handleKey(e,true),true);document.addEventListener('keyup',e=>handleKey(e,false),true);
    addEventListener('blur',()=>{for(const key of Object.keys(input.keys))input.keys[key]=false;input.cast=false;input.focus=false;});
    addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas&&!state.paused){input.yaw-=e.movementX*.00225;input.pitch=clamp(input.pitch-e.movementY*.0018,input.freeCam?-1.45:-.72,input.freeCam?1.45:.28);}});
    canvas.addEventListener('mousedown',e=>{if(!state.running||state.paused)return;canvas.focus({preventScroll:true});if(document.pointerLockElement!==canvas)requestControlLock();if(input.freeCam)return;if(e.button===0)input.cast=true;if(e.button===2){input.focus=true;input.focusCharge=0;}});
    addEventListener('mouseup',e=>{if(e.button===0)input.cast=false;if(e.button===2&&input.focus){releaseFocus();input.focus=false;}});
    canvas.addEventListener('wheel',e=>{if(!state.running)return;e.preventDefault();if(input.freeCam)input.freeSpeed=clamp(input.freeSpeed-e.deltaY*.02,4,34);else input.distance=clamp(input.distance+e.deltaY*.012,5.5,18);},{passive:false});
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    document.addEventListener('pointerlockchange',()=>{input.pointerLocked=document.pointerLockElement===canvas;if(!input.pointerLocked){input.cast=false;input.focus=false;audio.stopLoop();}});
    // Touch: drag to aim, second side controls remain tappable.
    let dragId=null,dragLast=null;
    canvas.addEventListener('pointerdown',e=>{if(state.running&&!state.paused&&(e.pointerType==='touch'||document.pointerLockElement!==canvas)){dragId=e.pointerId;dragLast={x:e.clientX,y:e.clientY};if(e.pointerType==='touch')input.cast=true;canvas.setPointerCapture?.(e.pointerId);}});
    canvas.addEventListener('pointermove',e=>{if(e.pointerId===dragId&&dragLast&&document.pointerLockElement!==canvas){const sensitivity=e.pointerType==='touch'?.008:.004;input.yaw-=(e.clientX-dragLast.x)*sensitivity;input.pitch=clamp(input.pitch-(e.clientY-dragLast.y)*sensitivity*.75,-.68,.18);dragLast={x:e.clientX,y:e.clientY};}});
    const endDrag=e=>{if(e.pointerId===dragId){dragId=null;dragLast=null;if(e.pointerType==='touch')input.cast=false;}};canvas.addEventListener('pointerup',endDrag);canvas.addEventListener('pointercancel',endDrag);
    $$('#touch-controls [data-key]').forEach(button=>{const key=button.dataset.key;button.addEventListener('pointerdown',e=>{e.preventDefault();input.keys[key]=true;button.setPointerCapture?.(e.pointerId);});const up=e=>{e.preventDefault();input.keys[key]=false;};button.addEventListener('pointerup',up);button.addEventListener('pointercancel',up);button.addEventListener('lostpointercapture',()=>input.keys[key]=false);});
    $$('#touch-controls [data-action]').forEach(button=>{const action=button.dataset.action;button.addEventListener('pointerdown',e=>{e.preventDefault();if(action==='cast')input.cast=true;if(action==='focus'){input.focus=true;input.focusCharge=0;}if(action==='dash')input.dashQueued=true;button.setPointerCapture?.(e.pointerId);});const up=e=>{e.preventDefault();if(action==='cast')input.cast=false;if(action==='focus'&&input.focus){releaseFocus();input.focus=false;}};button.addEventListener('pointerup',up);button.addEventListener('pointercancel',up);});
    $$('.element').forEach(b=>b.addEventListener('click',()=>selectElement(b.dataset.element)));
    $('#enter').addEventListener('click',startGame);$('#pause-btn').addEventListener('click',()=>setPaused(true));$('#resume').addEventListener('click',()=>setPaused(false));
    UI.cameraButton.addEventListener('click',()=>toggleFreeCamera());
    UI.controlsButton.addEventListener('click',()=>{const hidden=UI.touchControls.classList.toggle('hidden');UI.controlsButton.classList.toggle('active',!hidden);canvas.focus({preventScroll:true});});
    $('#restart').addEventListener('click',()=>location.reload());$('#again').addEventListener('click',()=>location.reload());
    $('#sound-toggle').addEventListener('click',()=>{state.muted=!state.muted;$('#sound-toggle').textContent=`SOUND: ${state.muted?'OFF':'ON'}`;});
    $('#tutorial-close').addEventListener('click',()=>{UI.tutorial.classList.add('hidden');state.tutorialSeen=true;save();});
  }

  function startGame(){
    audio.init();canvas.focus({preventScroll:true});UI.boot.classList.remove('active');[UI.topbar,UI.quest,UI.elements,UI.vitals,UI.reticle,UI.castReadout,UI.mastery,UI.runstats].forEach(x=>x.classList.remove('hidden'));if(matchMedia('(pointer:coarse)').matches)UI.touchControls.classList.remove('hidden');
    if(!state.tutorialSeen)UI.tutorial.classList.remove('hidden');state.running=true;state.paused=false;clock.start();activateDungeonWave(0);requestControlLock();toast(state.legacyRank?`Stormglass rank ${state.legacyRank} strengthens body and focus. Clear the guardians.`:'The vault seals behind you. Glasslings stir ahead.');audio.tone(220,.7,'sine',.06);updateHUD();
  }

  function setPaused(v){if(!state.running||state.ended||state.rewardOpen)return;state.paused=v;input.cast=false;input.focus=false;UI.pause.classList.toggle('active',v);if(!v){clock.getDelta();requestControlLock();}else document.exitPointerLock?.();}
  function toggleFreeCamera(){if(!state.running||state.paused)return;input.freeCam=!input.freeCam;input.cast=false;input.focus=false;input.focusCharge=0;audio.stopLoop();if(input.freeCam){input.yaw=camera.rotation.y;input.pitch=camera.rotation.x;toast('Free camera - WASD fly, Q/E rise and fall, wheel changes speed');}else toast('Returning to the binder');document.body.classList.toggle('free-camera',input.freeCam);UI.cameraMode.classList.toggle('active',input.freeCam);UI.cameraButton.textContent=input.freeCam?'BACK':'CAM';UI.reticle.classList.toggle('free',input.freeCam);UI.castName.textContent=input.freeCam?'FREE CAMERA':ELEMENTS[state.selected].name;UI.castHint.textContent=input.freeCam?'WASD MOVE - Q/E VERTICAL - C RETURN':ELEMENTS[state.selected].hint;requestControlLock();}
  function selectElement(name){if(!ELEMENTS[name])return;state.selected=name;$$('.element').forEach(b=>b.classList.toggle('active',b.dataset.element===name));UI.castName.textContent=ELEMENTS[name].name;UI.castHint.textContent=ELEMENTS[name].hint;UI.reticle.style.color=`#${ELEMENTS[name].color.toString(16).padStart(6,'0')}`;player?.userData.crystal?.material.color.setHex(ELEMENTS[name].color);player?.userData.crystal?.material.emissive.setHex(ELEMENTS[name].color);audio.tick(name);}

  function aimPoint(){
    const dir=tempV2.set(0,0,-1).applyQuaternion(camera.quaternion),origin=camera.position,t=(.12-origin.y)/dir.y;
    if(t>0)tempV.copy(origin).addScaledVector(dir,t);
    else tempV.copy(player.position).addScaledVector(dir.setY(0).normalize(),AIM_RANGE);
    tempV.y=.12;
    const reach=tempV2.copy(tempV).sub(player.position).setY(0);
    if(reach.lengthSq()>AIM_RANGE*AIM_RANGE)tempV.copy(player.position).addScaledVector(reach.normalize(),AIM_RANGE).setY(.12);
    tempV.x=clamp(tempV.x,ARENA.minX+2,ARENA.maxX-2);tempV.z=clamp(tempV.z,ARENA.minZ+2,ARENA.maxZ-2);
    return tempV;
  }
  function handPos(out=new THREE.Vector3()){return out.copy(player.position).add(new THREE.Vector3(.75,2.8,0).applyAxisAngle(new THREE.Vector3(0,1,0),player.rotation.y));}

  function castElement(dt){
    if(state.energy<1)return;const target=aimPoint().clone(),origin=handPos(),dir=target.clone().sub(origin).normalize(),boost=(1+input.focusCharge*.65)*(state.masteryDone[state.selected]?1.24:1)*state.upgrades.damage*state.upgrades[state.selected];
    state.energy=Math.max(0,state.energy-dt*(state.selected==='earth'?9:6));state.casts+=dt;UI.reticle.classList.add('casting');
    if(state.selected==='water'){
      for(let i=0;i<Math.ceil(38*dt);i++){const v=dir.clone().multiplyScalar(rand(10,14)*boost);v.add(new THREE.Vector3(rand(-.8,.8),rand(-.3,1),rand(-.8,.8)));world.water.spawn(origin,v,rand(2.3,4.2));}
      audio.loop('water');
    }else if(state.selected==='fire'){
      for(let i=0;i<Math.ceil(34*dt);i++){const v=dir.clone().multiplyScalar(rand(10,16)*boost);v.add(new THREE.Vector3(rand(-1,1),rand(-.3,1),rand(-1,1)));world.fire.spawn(origin,v,rand(.8,1.8));if(Math.random()<.16)world.sparks.spawn(origin,v.clone().multiplyScalar(1.2),rand(.4,.9));}
      audio.loop('fire');
    }else if(state.selected==='air'){
      for(let i=0;i<Math.ceil(28*dt);i++){const along=rand(0,4),side=new THREE.Vector3(rand(-1.4,1.4),rand(-1,1),rand(-1.4,1.4));const p=origin.clone().addScaledVector(dir,along).add(side);world.air.spawn(p,dir.clone().multiplyScalar(rand(13,22)*boost).add(new THREE.Vector3(0,rand(-.2,.8),0)),rand(.45,1.05));}
      applyAirForce(origin,target,dt*boost);audio.loop('air');
    }else{
      if(Math.random()<dt*13){const v=dir.clone().multiplyScalar(rand(12,17)*boost);v.y+=rand(2.5,5);earthField.spawn(origin,v,rand(2,4),rand(.75,1.35)*boost);audio.thump(.18);}
    }
  }

  function applyAirForce(origin,target,power){
    const dir=target.clone().sub(origin).normalize();for(const field of [world.water,world.fire,world.steam,world.smoke])for(const p of field.items)if(p.alive){const to=p.p.clone().sub(origin),along=to.dot(dir);if(along>0&&along<AIM_RANGE&&to.clone().addScaledVector(dir,-along).length()<5.5){p.v.addScaledVector(dir,power*28);p.v.y+=power*2;}}
    damageMobsAt(target,power*2.4,'air',5.5);if(state.keeperAwake&&dist2(target,keeper.position)<5){state.keeperStagger=Math.max(state.keeperStagger,.35);damageKeeper(power*1.8,'air');}
  }

  function releaseFocus(){
    if(input.focusCharge<.12||state.energy<8)return;const charge=input.focusCharge,target=aimPoint().clone(),origin=handPos(),dir=target.clone().sub(origin).normalize();state.energy=Math.max(0,state.energy-10*charge*state.upgrades.burstCost);
    if(state.selected==='water'){for(let i=0;i<28*charge;i++)world.water.spawn(origin.clone().add(new THREE.Vector3(rand(-.3,.3),rand(-.3,.3),rand(-.3,.3))),dir.clone().multiplyScalar(rand(16,23)).add(new THREE.Vector3(rand(-1,1),rand(0,2),rand(-1,1))),rand(2,3.5));}
    if(state.selected==='fire'){for(let i=0;i<30*charge;i++)world.fire.spawn(origin,dir.clone().multiplyScalar(rand(17,25)).add(new THREE.Vector3(rand(-2,2),rand(-1,2),rand(-2,2))),rand(.8,1.5));}
    if(state.selected==='air'){applyAirForce(origin,target,charge*2.8*state.upgrades.damage*state.upgrades.air);for(let i=0;i<45*charge;i++)world.air.spawn(origin.clone().addScaledVector(dir,rand(0,4)),dir.clone().multiplyScalar(rand(20,31)),rand(.5,1.2));}
    if(state.selected==='earth'){for(let i=0;i<5+8*charge;i++){const v=dir.clone().multiplyScalar(rand(15,23));v.add(new THREE.Vector3(rand(-2,2),rand(2,6),rand(-2,2)));earthField.spawn(origin,v,3,rand(1,1.8)*state.upgrades.damage*state.upgrades.earth);}}
    impactBurst(origin,ELEMENTS[state.selected].color,.5+charge);audio.burst(state.selected,charge);camera.userData.shake=.3*charge;
  }

  function updatePlayer(dt){
    const forward=new THREE.Vector3(-Math.sin(input.yaw),0,-Math.cos(input.yaw)),right=new THREE.Vector3(-forward.z,0,forward.x),move=new THREE.Vector3();
    if(input.keys.KeyW||input.keys.ArrowUp)move.add(forward);if(input.keys.KeyS||input.keys.ArrowDown)move.sub(forward);if(input.keys.KeyD||input.keys.ArrowRight)move.add(right);if(input.keys.KeyA||input.keys.ArrowLeft)move.sub(right);
    if(move.lengthSq())move.normalize();const speed=(input.keys.ShiftLeft?9.2:6.4)*state.upgrades.move;const desired=move.multiplyScalar(speed);state.moveVelocity.lerp(desired,1-Math.exp(-dt*(move.lengthSq()?13:9)));
    state.dashCd=Math.max(0,state.dashCd-dt);if(input.dashQueued){input.dashQueued=false;const dashCost=(state.masteryDone.air?6:12)*state.upgrades.dashCost;if(state.dashCd<=0&&state.energy>=dashCost){const dash=state.moveVelocity.lengthSq()>.1?state.moveVelocity.clone().normalize():forward;player.position.addScaledVector(dash,4.1);state.energy-=dashCost;state.dashCd=state.masteryDone.air?.38:.65;impactBurst(player.position,0xb8fff0,1.25);for(let i=0;i<26;i++)world.air.spawn(player.position.clone().add(new THREE.Vector3(rand(-.8,.8),rand(.2,2),rand(-.8,.8))),dash.clone().multiplyScalar(rand(-9,-3)).add(new THREE.Vector3(rand(-2,2),rand(0,3),rand(-2,2))),rand(.35,.8));audio.burst('air',.6);}}
    player.position.addScaledVector(state.moveVelocity,dt);
    if(state.moveVelocity.lengthSq()>.15){if(!input.cast&&!input.focus)player.rotation.y=lerpAngle(player.rotation.y,Math.atan2(state.moveVelocity.x,state.moveVelocity.z),dt*11);player.userData.walk=(player.userData.walk||0)+dt*(8+state.moveVelocity.length());player.position.y=Math.abs(Math.sin(player.userData.walk))*.055;}else player.position.y=lerp(player.position.y,0,dt*10);
    if(input.cast||input.focus){const a=aimPoint();player.rotation.y=lerpAngle(player.rotation.y,Math.atan2(a.x-player.position.x,a.z-player.position.z),dt*12);}
    player.position.x=clamp(player.position.x,ARENA.minX+2,ARENA.maxX-2);player.position.z=clamp(player.position.z,state.gateOpen>.8?ARENA.minZ+4:ARENA.gateZ+3,ARENA.maxZ-3);
    if(input.focus){input.focusCharge=clamp(input.focusCharge+dt*.75*state.upgrades.focus,0,1);state.energy=Math.max(0,state.energy-dt*2.5);}else input.focusCharge=Math.max(0,input.focusCharge-dt*3);
    if(input.cast)castElement(dt);else{UI.reticle.classList.remove('casting');audio.stopLoop();}
    if(!input.cast&&!input.focus)state.energy=clamp(state.energy+dt*10*state.upgrades.regen,0,state.maxEnergy);
    player.userData.staff.rotation.z=lerp(player.userData.staff.rotation.z,input.cast?-.72:-.18,dt*9);
    player.userData.crystal.rotation.y+=dt*2.5;player.userData.crystal.scale.setScalar(1+Math.sin(state.time*5)*.08+input.focusCharge*.45);
  }
  function lerpAngle(a,b,t){let d=(b-a+Math.PI)%(Math.PI*2)-Math.PI;return a+d*clamp(t,0,1);}

  function updateCamera(dt){
    const distance=input.distance,inputPitch=input.pitch,forward=new THREE.Vector3(-Math.sin(input.yaw),0,-Math.cos(input.yaw)),right=new THREE.Vector3(-forward.z,0,forward.x);const offset=forward.clone().multiplyScalar(-distance).setY(5.5+distance*.08-inputPitch*3.2);const desired=player.position.clone().add(offset).addScaledVector(right,input.shoulder*1.15);const shake=camera.userData.shake||0;if(shake>0){desired.x+=rand(-shake,shake);desired.y+=rand(-shake,shake);camera.userData.shake=Math.max(0,shake-dt*2.3);}camera.position.lerp(desired,1-Math.pow(.001,dt));
    const look=player.position.clone().add(new THREE.Vector3(0,2.05+inputPitch*9,0)).addScaledVector(forward,14+distance*.75).addScaledVector(right,input.shoulder*.42);camera.lookAt(look);
  }
  function updateFreeCamera(dt){
    camera.rotation.order='YXZ';camera.rotation.set(input.pitch,input.yaw,0);const forward=new THREE.Vector3(0,0,-1).applyEuler(camera.rotation),right=new THREE.Vector3(1,0,0).applyEuler(camera.rotation),move=new THREE.Vector3();
    if(input.keys.KeyW||input.keys.ArrowUp)move.add(forward);if(input.keys.KeyS||input.keys.ArrowDown)move.sub(forward);if(input.keys.KeyD||input.keys.ArrowRight)move.add(right);if(input.keys.KeyA||input.keys.ArrowLeft)move.sub(right);if(input.keys.KeyE)move.y+=1;if(input.keys.KeyQ)move.y-=1;
    if(move.lengthSq())camera.position.addScaledVector(move.normalize(),input.freeSpeed*(input.keys.ShiftLeft?2.4:1)*dt);camera.position.x=clamp(camera.position.x,ARENA.minX-14,ARENA.maxX+14);camera.position.y=clamp(camera.position.y,.8,36);camera.position.z=clamp(camera.position.z,ARENA.minZ-4,ARENA.maxZ+12);
  }

  function updateParticles(dt){
    const wheelPos=new THREE.Vector3(-20,3,-8),furnacePos=new THREE.Vector3(20,2.4,-5.2),gatePos=PRESSURE_FLOW.intake;
    world.water.update(dt,(p,d)=>{
      p.v.y-=9.5*d;p.v.x+=Math.sin(p.seed+p.age*3)*.3*d;p.p.addScaledVector(p.v,d);
      if(p.p.y<.12){if(p.v.y<-6&&Math.random()<.07)impactBurst(p.p,0x55d9ff,.35);p.p.y=.12;p.v.y=Math.abs(p.v.y)*.22;p.v.x*=.94;p.v.z*=.94;p.life-=d*.5;}
      if(p.p.distanceToSquared(wheelPos)<18){state.wheel=clamp(state.wheel+d*(1.1+Math.min(3,p.v.length()*.15)),0,100);p.v.z-=2*d;}
      if(state.keeperAwake&&p.p.distanceToSquared(keeper.position.clone().add(new THREE.Vector3(0,3,0)))<8){state.keeperWet=clamp(state.keeperWet+d*2.4,0,5);damageKeeper(d*.38*state.upgrades.damage*state.upgrades.water,'water');}
      damageMobsAt(p.p,d*.9*state.upgrades.damage*state.upgrades.water,'water',1.8);if(p.p.distanceToSquared(furnacePos)<14&&state.heat>8){spawnSteam(p.p,p.v);p.life=0;reaction('FLASH STEAM','Water becomes pressure',.18);}
      return true;
    });
    world.fire.update(dt,(p,d)=>{
      p.v.multiplyScalar(Math.pow(.78,d));p.v.y+=3.8*d;p.v.x+=Math.sin(p.seed+p.age*9)*2*d;p.p.addScaledVector(p.v,d);
      if(Math.random()<d*2)world.smoke.spawn(p.p,p.v.clone().multiplyScalar(.12).add(new THREE.Vector3(0,.7,0)),rand(1.5,3));
      if(p.p.distanceToSquared(furnacePos)<18){state.heat=clamp(state.heat+d*2.2*state.upgrades.fire,0,100);p.life+=d*.5;}
      damageMobsAt(p.p,d*2.2*state.upgrades.damage*state.upgrades.fire,'fire',2);if(state.keeperAwake&&p.p.distanceToSquared(keeper.position.clone().add(new THREE.Vector3(0,3,0)))<10){if(state.keeperWet>.25){spawnSteam(p.p,p.v);state.keeperWet=Math.max(0,state.keeperWet-d*4);damageKeeper(d*6.2*state.upgrades.damage*state.upgrades.fire,'thermal');reaction('THERMAL SHOCK','Heat fractures soaked ceramic',.22);}else{state.keeperHeat=clamp(state.keeperHeat+d*2*state.upgrades.fire,0,5);damageKeeper(d*.7*state.upgrades.damage*state.upgrades.fire,'fire');}}
      return p.p.y<14;
    });
    world.smoke.update(dt,(p,d)=>{p.v.y+=.38*d;p.v.x+=Math.sin(p.seed+p.age)*.18*d;p.v.multiplyScalar(Math.pow(.82,d));p.p.addScaledVector(p.v,d);return p.p.y<18;});
    world.steam.update(dt,(p,d)=>{p.v.y+=.5*d;p.v.x+=Math.sin(p.seed+p.age*2)*.55*d;p.v.z+=Math.cos(p.seed+p.age*1.7)*.35*d;const dx=gatePos.x-p.p.x,dy=gatePos.y-p.p.y,dz=gatePos.z-p.p.z,distSq=dx*dx+dy*dy+dz*dz;if(state.objective>=2&&distSq<PRESSURE_FLOW.pullRadius*PRESSURE_FLOW.pullRadius&&distSq>.01){const pull=PRESSURE_FLOW.pull*d/Math.sqrt(distSq);p.v.x+=dx*pull;p.v.y+=dy*pull;p.v.z+=dz*pull;}p.v.multiplyScalar(Math.pow(.94,d));p.p.addScaledVector(p.v,d);if(distSq<PRESSURE_FLOW.captureRadius*PRESSURE_FLOW.captureRadius){state.pressure=clamp(state.pressure+d*PRESSURE_FLOW.captureRate,0,100);p.life-=d*2.2;}return p.p.y<16;});
    world.air.update(dt,(p,d)=>{p.v.multiplyScalar(Math.pow(.72,d));p.p.addScaledVector(p.v,d);p.p.y+=Math.sin(p.seed+p.age*16)*d*.7;return true;});
    world.sparks.update(dt,(p,d)=>{p.v.y-=5*d;p.p.addScaledVector(p.v,d);return p.p.y>0;});
    earthField.update(dt);
    // Hot furnace boils water routed through the nearby channel, producing a steady pressure source.
    if(state.wheel>=100&&state.heat>35&&Math.random()<dt*(state.heat/22)){const p=new THREE.Vector3(rand(15,21),rand(.2,1),rand(-10,-5)),flow=gatePos.clone().sub(p).normalize().multiplyScalar(rand(5.5,7.5));flow.y=rand(1.2,2.4);spawnSteam(p,flow);}
  }
  function updateShrines(dt){
    world.shrines.forEach(s=>{
      if(s.done)return;let count=0;
      if(s.def.key==='earth'){const r2=16;for(const p of earthField.items)if(p.alive&&p.p.distanceToSquared(s.def.pos)<r2)count++;}
      else count=world[s.def.key].countNear(s.def.pos,4);
      if(count>0)state.masteries[s.def.key]=clamp(state.masteries[s.def.key]+dt*(2+Math.min(18,count)*1.15),0,100);
      if(state.masteries[s.def.key]>=100){s.done=true;state.masteryDone[s.def.key]=true;state.maxEnergy+=8;state.energy=state.maxEnergy;state.health=clamp(state.health+22,0,state.maxHealth);s.crystalMat.opacity=1;impactBurst(s.def.pos.clone().add(new THREE.Vector3(0,1,0)),s.def.color,2.3);reaction(`${s.def.name.toUpperCase()} BOUND`,s.def.gift,1);toast(`${s.def.name}: ${s.def.gift}`);audio.chord();}
    });
    if(state.masteryDone.water&&state.health<state.maxHealth)state.health=clamp(state.health+dt*.7,0,state.maxHealth);
  }
  function spawnSteam(pos,vel){for(let i=0;i<3;i++)world.steam.spawn(pos,new THREE.Vector3(vel.x*.8+rand(-.8,.8),vel.y*.45+rand(.5,1.5),vel.z*.8+rand(-.8,.8)),rand(PRESSURE_FLOW.lifeMin,PRESSURE_FLOW.lifeMax));}

  function updateLevelHazards(dt){for(const h of world.hazards){const enabled=h.stage===state.dungeonWave&&!state.chamberCleared[h.stage]&&!state.rewardOpen;h.group.visible=enabled;if(!enabled)continue;const cycle=Math.floor((state.time+h.offset)/h.period),phase=((state.time+h.offset)%h.period)/h.period,charge=clamp(phase/.7,0,1),active=phase>=.7&&phase<.86;h.disk.material.opacity=active?.62:.035+charge*charge*.34;h.ring.material.opacity=active?.82:.12+charge*.3;h.disk.scale.setScalar(.82+charge*.18+(active?Math.sin(phase*80)*.04:0));h.ring.scale.setScalar(.86+charge*.18);h.ring.rotation.z+=dt*(h.type==='gust'?2.4:.65);if(active&&h.lastHit!==cycle&&dist2(player.position,h.group.position)<h.r){h.lastHit=cycle;const dir=tempV.copy(player.position).sub(h.group.position).setY(0);if(dir.lengthSq()<.01)dir.set(1,0,0);dir.normalize();if(h.type!=='vent')player.position.addScaledVector(dir,h.type==='gust'?4.5:2.8);if(h.type==='gust')state.energy=Math.max(0,state.energy-15);hurtPlayer(h.type==='vent'?14:h.type==='gust'?8:10);impactBurst(h.group.position.clone().setY(.15),h.color,1.7);camera.userData.shake=.28;}}}
  function updateDungeon(dt){
    for(const m of world.mobs){if(!m.active)continue;m.core.scale.lerp(new THREE.Vector3(1,1,1),dt*8);m.core.rotation.y+=dt*2.4;m.ring.rotation.z+=dt*(m.stage%2?1.3:-1.3);m.light.intensity=.38+Math.sin(state.time*5+m.seed)*.13;m.shards.forEach((s,i)=>{const a=state.time*(.65+m.stage*.12)+i*Math.PI*2/m.shards.length;s.position.x=Math.cos(a)*1.55;s.position.z=Math.sin(a)*1.55;s.position.y=1.45+Math.sin(state.time*1.7+i)*.4;s.rotation.x+=dt*(.8+i*.07);s.rotation.y-=dt*(1+i*.05);});m.group.position.y=Math.sin(state.time*2.4+m.seed)*.18;const d=dist2(m.group.position,player.position);if(!input.freeCam&&d<24){if(d>2.2){const dir=tempV.copy(player.position).sub(m.group.position).setY(0).normalize();m.group.position.addScaledVector(dir,dt*(1.25+m.stage*.2));m.group.rotation.y=Math.atan2(dir.x,dir.z);}else{m.attack-=dt;if(m.attack<=0){hurtPlayer(6+m.stage*2);m.attack=1.15;camera.userData.shake=.18;}}}}
    for(let i=world.loot.length-1;i>=0;i--){const l=world.loot[i];l.gem.rotation.y+=dt*2.8;l.ring.rotation.z+=dt;l.group.position.y=Math.sin(state.time*3+l.seed)*.16;if(dist2(l.group.position,player.position)<2.2){scene.remove(l.group);world.loot.splice(i,1);state.relics++;state.health=clamp(state.health+state.upgrades.relicHeal,0,state.maxHealth);state.energy=state.maxEnergy;toast('Stormglass relic claimed — body and focus restored.');audio.chord();}}
  }
  function updateMachines(dt){
    const wheelTarget=state.wheel>0?.65+state.wheel*.02:0;wheel.rotation.z-=dt*wheelTarget;
    state.heat=Math.max(0,state.heat-dt*(state.heat>=100?.05:.35));furnaceLight.intensity=lerp(furnaceLight.intensity,state.heat/100*5,dt*5);furnace.userData.mouth.material.emissiveIntensity=.4+state.heat/22;
    const pulse=.7+Math.sin(state.time*5)*.25;gateGlow.intensity=state.pressure/100*3*pulse;world.bowl.material.emissiveIntensity=.2+state.pressure/18;
    if(state.chamberCleared[0]&&state.wheel>=100&&state.objective<1){state.objective=1;state.checkpoint.set(-20,0,-2);activateDungeonWave(1);toast('The wheel turns. The Cinder Gallery opens.');reaction('CURRENT RESTORED','A deeper chamber answers',1);audio.chord();save();}
    if(state.chamberCleared[1]&&state.heat>=99.5&&state.objective<2){state.objective=2;state.checkpoint.set(20,0,-2);activateDungeonWave(2);toast('Use AIR to drive pale steam into the cyan bowl beneath the north gate.');reaction('FURNACE KINDLED','The Pressure Crypt stirs below',1);audio.chord();save();}
    if(state.chamberCleared[2]&&state.pressure>=99.5&&state.gateOpen<.01){state.objective=3;toast('Pressure finds the lock. Something wakes beyond.');reaction('PRESSURE RELEASE','The north seal is opening',1);audio.chord();save();}
    if(state.objective>=3&&state.gateOpen<1){state.gateOpen=clamp(state.gateOpen+dt*.21,0,1);gate.position.y=easeInOut(state.gateOpen)*12;if(state.gateOpen>.58&&!state.keeperAwake)wakeKeeper();}
  }
  function easeInOut(t){return t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;}

  function wakeKeeper(){state.keeperAwake=true;keeper.visible=true;keeper.position.set(0,0,ARENA.keeperZ);state.checkpoint.set(0,0,-34);toast('THE KEEPER OF THE GLASS');camera.userData.shake=.7;audio.boss();}
  function updateKeeper(dt){
    if(!state.keeperAwake||state.ended)return;state.keeperWet=Math.max(0,state.keeperWet-dt*.18);state.keeperHeat=Math.max(0,state.keeperHeat-dt*.2);state.keeperMud=Math.max(0,state.keeperMud-dt*.16);state.keeperStagger=Math.max(0,state.keeperStagger-dt);
    if(state.keeperHealth<=50&&state.keeperPhase===1){state.keeperPhase=2;keeper.userData.nova=1.2;keeper.scale.setScalar(1.12);keeper.userData.eyeMat.emissive.setHex(0xff6a3d);impactBurst(keeper.position.clone().add(new THREE.Vector3(0,3,0)),0xffd678,3);reaction('TEMPEST FORM','The broken shell releases the storm within',1.5);toast('Phase II: dash through the radial fractures');audio.boss();}
    if(input.freeCam)return;
    const d=dist2(keeper.position,player.position);keeper.userData.attack=(keeper.userData.attack||1.8)-dt;
    if(state.keeperStagger<=0){keeper.rotation.y=Math.atan2(player.position.x-keeper.position.x,player.position.z-keeper.position.z);if(d>8)keeper.position.addScaledVector(tempV.copy(player.position).sub(keeper.position).setY(0).normalize(),dt*(state.keeperMud>0?1.1:2.15));}
    keeper.position.y=Math.sin(state.time*2.3)*.09;keeper.userData.cracks.material.opacity=.28+(1-state.keeperHealth/100)*.7;
    keeper.userData.coreMat.emissive.setHex(state.keeperWet>0?0x0a5c73:state.keeperHeat>0?0x6b1b08:0x173c3b);keeper.userData.eyeMat.emissiveIntensity=2+Math.sin(state.time*5)*.8;
    if(keeper.userData.attack<=0&&d<28){keeper.userData.attack=rand(1.7,2.7);launchEnemyVolley();}
    if(state.keeperPhase===2){keeper.userData.nova=(keeper.userData.nova||4)-dt;if(keeper.userData.nova<=0){launchShockwave();keeper.userData.nova=5.2;}}
    if(d<3.1){hurtPlayer(dt*11);keeper.position.addScaledVector(tempV.copy(keeper.position).sub(player.position).setY(0).normalize(),dt*2);}
    for(let i=world.enemies.length-1;i>=0;i--){const e=world.enemies[i];e.life-=dt;e.v.y-=1.4*dt;e.p.addScaledVector(e.v,dt);e.mesh.position.copy(e.p);e.mesh.rotation.x+=dt*6;e.mesh.rotation.z+=dt*4;if(e.p.distanceToSquared(player.position.clone().add(new THREE.Vector3(0,1.5,0)))<1.5){hurtPlayer(12);e.life=0;}if(e.life<=0){scene.remove(e.mesh);e.mesh.geometry.dispose();world.enemies.splice(i,1);}}
  }
  function enemyShard(origin,v,life=4){const m=new THREE.Mesh(new THREE.OctahedronGeometry(.28),new THREE.MeshStandardMaterial({color:0xff5847,emissive:0xff2010,emissiveIntensity:2}));m.position.copy(origin);m.castShadow=true;scene.add(m);world.enemies.push({mesh:m,p:origin.clone(),v,life});}
  function launchEnemyVolley(){const n=state.keeperPhase===2?5:3,origin=keeper.position.clone().add(new THREE.Vector3(0,4,0));for(let i=0;i<n;i++){const target=player.position.clone().add(new THREE.Vector3(rand(-2,2),1,rand(-2,2))),v=target.sub(origin).normalize().multiplyScalar(rand(8,11));v.y+=rand(.5,2);enemyShard(origin,v,4);}audio.enemy();}
  function launchShockwave(){const origin=keeper.position.clone().add(new THREE.Vector3(0,1.2,0));for(let i=0;i<14;i++){const a=i/14*Math.PI*2;enemyShard(origin,new THREE.Vector3(Math.sin(a)*9,rand(.5,1.4),Math.cos(a)*9),5);}impactBurst(origin,0xff5847,3);camera.userData.shake=.5;audio.enemy();}

  function damageKeeper(amount,type){
    if(!state.keeperAwake||state.keeperStagger<-.1)return;
    let mult=state.masteryDone.fire&&(type==='fire'||type==='thermal')?1.3:1;if(type==='earth'&&state.keeperWet>.3){mult*=2.2;state.keeperMud=2.6;reaction('HEAVY MUD','Wet ceramic yields to stone',.35);}if(type==='earth'&&state.keeperHeat>.35){mult*=1.8;reaction('CLAY BREAK','Heat and impact split the shell',.35);}if(type==='air'&&state.keeperHeat>.4){mult*=2.1;reaction('FIRESTORM','Air drives flame through every crack',.35);}
    state.keeperHealth=clamp(state.keeperHealth-amount*mult,0,100);if(amount*mult>2){camera.userData.shake=Math.min(.5,(camera.userData.shake||0)+.08);impactBurst(keeper.position.clone().add(new THREE.Vector3(rand(-1,1),rand(1.5,5.5),rand(-1,1))),ELEMENTS[type==='thermal'?'fire':type]?.color||0xffffff,clamp(amount*.08,.45,1.4));}if(state.keeperHealth<=0)finishGame();
  }
  function hurtPlayer(amount){if(state.ended)return;amount*=(state.masteryDone.earth?.72:1)*state.upgrades.defense;state.health=clamp(state.health-amount,0,state.maxHealth);UI.damage.classList.add('hit');setTimeout(()=>UI.damage.classList.remove('hit'),100);audio.hurt();if(state.health<=0){state.health=state.maxHealth;state.energy=state.maxEnergy;player.position.copy(state.checkpoint);world.enemies.forEach(e=>scene.remove(e.mesh));world.enemies.length=0;toast('The vault gathers you back at the last chamber seal.');}}

  let reactionLock=0;
  function reaction(title,sub,minGap=.5){if(reactionLock>0)return;reactionLock=minGap;state.combos++;UI.combo.querySelector('strong').textContent=title;UI.combo.querySelector('span').textContent=sub.toUpperCase();UI.combo.classList.remove('combo-show');void UI.combo.offsetWidth;UI.combo.classList.add('combo-show');audio.reaction();}
  function toast(text){UI.toast.textContent=text;UI.toast.classList.remove('show');void UI.toast.offsetWidth;UI.toast.classList.add('show');}

  function finishGame(){state.ended=true;state.running=false;document.exitPointerLock?.();world.enemies.forEach(e=>scene.remove(e.mesh));world.enemies.length=0;const earned=20+Math.floor(state.dungeonKills/2)+state.relics*2+state.claimedRewards.length*4;state.legacyEarned=earned;setTimeout(()=>{UI.ending.classList.add('active');$('#end-time').textContent=formatTime(state.time);$('#end-combos').textContent=state.combos;$('#end-relics').textContent=state.relics;$('#end-legacy').textContent=`+${earned}`;},1100);try{const old=JSON.parse(localStorage.getItem(SAVE_KEY)||'{}'),legacy=JSON.parse(localStorage.getItem(LEGACY_KEY)||'{}');localStorage.setItem(SAVE_KEY,JSON.stringify({completed:true,best:old.best?Math.min(old.best,state.time):state.time,tutorialSeen:true}));localStorage.setItem(LEGACY_KEY,JSON.stringify({total:(legacy.total||0)+earned,runs:(legacy.runs||0)+1,wins:(legacy.wins||0)+1,bestTime:legacy.bestTime?Math.min(legacy.bestTime,state.time):state.time}));}catch(e){}audio.win();}
  function formatTime(s){const m=Math.floor(s/60),ss=Math.floor(s%60);return `${String(m).padStart(2,'0')}:${String(ss).padStart(2,'0')}`;}
  function save(){try{const prior=JSON.parse(localStorage.getItem(SAVE_KEY)||'{}');localStorage.setItem(SAVE_KEY,JSON.stringify({...prior,completed:false,tutorialSeen:state.tutorialSeen,wheel:state.wheel,heat:state.heat,pressure:state.pressure}));}catch(e){}}
  function load(){try{const s=JSON.parse(localStorage.getItem(SAVE_KEY)||'{}'),legacy=JSON.parse(localStorage.getItem(LEGACY_KEY)||'{}');state.tutorialSeen=!!s.tutorialSeen;state.legacyTotal=legacy.total||0;state.legacyRank=Math.min(5,Math.floor(state.legacyTotal/25));state.maxEnergy+=state.legacyRank*4;state.maxHealth+=state.legacyRank*4;state.energy=state.maxEnergy;state.health=state.maxHealth;UI.legacyNote.textContent=state.legacyTotal?`· ${state.legacyTotal} Stormglass · Rank ${state.legacyRank}`:'';}catch(e){}}

  function updateHUD(){
    const vals=[state.wheel,state.heat,state.pressure,100-state.keeperHealth],ids=['water','fire','steam','keeper'];ids.forEach((id,i)=>{$(`#${id}-progress`).style.width=`${vals[i]}%`;const out=$(`#${id}-value`);out.textContent=id==='keeper'&&!state.keeperAwake?'LOCKED':`${Math.round(vals[i])}%`;const row=$(`.quest-row[data-quest=${id}]`);row.classList.toggle('active',i===state.objective);row.classList.toggle('done',vals[i]>=99.5);});
    const objectives=['Wake the water wheel','Kindle the eastern furnace','Guide pale steam into the cyan pressure bowl','Break the Keeper with compound reactions'],remaining=guardiansRemaining(state.dungeonWave);UI.objective.textContent=state.dungeonWave<3&&remaining>0?`${CHAMBER_NAMES[state.dungeonWave]} — ${remaining} guardian${remaining===1?'':'s'} remain`:objectives[Math.min(3,state.objective)];
    UI.health.style.width=`${state.health/state.maxHealth*100}%`;UI.healthValue.textContent=`${Math.ceil(state.health)}/${state.maxHealth}`;UI.focus.style.width=`${state.energy/state.maxEnergy*100}%`;UI.focusValue.textContent=Math.ceil(state.energy);reactionLock=Math.max(0,reactionLock-.05);
    UI.kills.textContent=state.dungeonKills;UI.relics.textContent=state.relics;UI.depth.textContent=['I','II','III','IV'][Math.min(3,state.objective)];UI.level.textContent=state.level;
    SHRINE_DEFS.forEach(def=>{const row=$(`[data-mastery=${def.key}]`),value=state.masteries[def.key];row.querySelector('i').style.width=`${value}%`;row.querySelector('output').textContent=`${Math.round(value)}%`;row.classList.toggle('done',state.masteryDone[def.key]);});
  }

  function simulate(dt){state.time+=dt;if(input.freeCam)updateFreeCamera(dt);else updatePlayer(dt);updateParticles(dt);updateShrines(dt);updateLevelHazards(dt);updateDungeon(dt);updateMachines(dt);updateKeeper(dt);if(!input.freeCam)updateCamera(dt);updateVfx(dt);if(state.time-state.lastSave>12){state.lastSave=state.time;save();}}
  let accumulator=0,last=performance.now();
  function frame(now){requestAnimationFrame(frame);if(!renderer)return;const raw=Math.min(.05,(now-last)/1000);last=now;if(state.running&&!state.paused&&!state.ended){accumulator+=raw;while(accumulator>=1/60){simulate(1/60);accumulator-=1/60;}updateHUD();}else if(player&&!input.freeCam)updateCamera(raw);renderer.render(scene,camera);}

  const audio={
    ctx:null,master:null,loopOsc:null,init(){if(this.ctx)return;try{this.ctx=new (AudioContext||webkitAudioContext)();this.master=this.ctx.createGain();this.master.gain.value=.15;this.master.connect(this.ctx.destination);}catch(e){}},
    tone(freq,dur,type='sine',vol=.1,delay=0){if(!this.ctx||state.muted)return;const o=this.ctx.createOscillator(),g=this.ctx.createGain(),t=this.ctx.currentTime+delay;o.type=type;o.frequency.setValueAtTime(freq,t);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(vol,t+.015);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g);g.connect(this.master);o.start(t);o.stop(t+dur+.02);},
    tick(el){const f={water:410,fire:294,air:530,earth:185}[el];this.tone(f,.11,'sine',.08);},
    loop(el){if(this.loopOsc||!this.ctx||state.muted)return;const o=this.ctx.createOscillator(),g=this.ctx.createGain(),f={water:135,fire:82,air:240}[el]||100;o.type=el==='fire'?'sawtooth':'sine';o.frequency.value=f;g.gain.value=.018;o.connect(g);g.connect(this.master);o.start();this.loopOsc={o,g};},
    stopLoop(){if(!this.loopOsc)return;try{this.loopOsc.g.gain.exponentialRampToValueAtTime(.0001,this.ctx.currentTime+.08);this.loopOsc.o.stop(this.ctx.currentTime+.1);}catch(e){}this.loopOsc=null;},
    thump(v=.1){this.tone(70,.18,'triangle',v);},burst(el,c){this.tone({water:180,fire:120,air:360,earth:65}[el],.45,'sawtooth',.1*c);},hurt(){this.tone(55,.24,'sawtooth',.18);},enemy(){this.tone(95,.38,'square',.06);},reaction(){this.tone(330,.45,'sine',.08);this.tone(495,.55,'sine',.06,.06);},chord(){[220,330,440,660].forEach((f,i)=>this.tone(f,1.2,'sine',.06,i*.07));},boss(){[110,92,73].forEach((f,i)=>this.tone(f,1.6,'sawtooth',.09,i*.12));},win(){[196,247,294,392,494].forEach((f,i)=>this.tone(f,2,'sine',.07,i*.15));}
  };

  function boot(){
    if(typeof THREE==='undefined'){UI.loadLabel.textContent='Three.js failed to arrive';UI.fallback.classList.add('active');return;}
    load();bindInput();const stages=[['Carving procedural stone…',18],['Filling the water channels…',38],['Teaching fire to rise…',57],['Pressurizing the old instrument…',79],['Calling the Keeper…',94]];let i=0;
    const timer=setInterval(()=>{if(i<stages.length){UI.loadLabel.textContent=stages[i][0];UI.loadFill.style.width=`${stages[i][1]}%`;i++;}else{clearInterval(timer);if(initScene()){UI.loadFill.style.width='100%';UI.loadLabel.textContent='The courtyard is listening';UI.enter.disabled=false;requestAnimationFrame(frame);}}},120);
  }

  window.__stormglass3d={state,world,input,get renderer(){return renderer;},get scene(){return scene;},get player(){return player;},setElement:selectElement,toggleFreeCamera,damageKeeper,impactBurst,version:'3d-alpha-3'};
  boot();
})();
