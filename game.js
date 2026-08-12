(() => {
  'use strict';

  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d', { alpha: false });
  const W = canvas.width;
  const H = canvas.height;
  const GW = 120;
  const GH = 68;
  const CW = W / GW;
  const CH = H / GH;
  const N = GW * GH;
  const FIXED_DT = 1 / 60;
  const SAVE_KEY = 'stormglass-save';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const hypot = Math.hypot;
  const id = (x, y) => clamp(x | 0, 0, GW - 1) + clamp(y | 0, 0, GH - 1) * GW;
  const fract = n => n - Math.floor(n);
  const hash = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);

  const A = {
    vx: new Float32Array(N), vy: new Float32Array(N),
    vx2: new Float32Array(N), vy2: new Float32Array(N),
    pressure: new Float32Array(N), div: new Float32Array(N),
    temp: new Float32Array(N), temp2: new Float32Array(N),
    fire: new Float32Array(N), fire2: new Float32Array(N),
    smoke: new Float32Array(N), smoke2: new Float32Array(N),
    fuel: new Float32Array(N),
    earth: new Float32Array(N), wet: new Float32Array(N),
    water: new Float32Array(N)
  };

  const water = [];
  const looseEarth = [];
  const steam = [];
  const embers = [];
  const hostile = [];
  const motes = [];
  const castTrail = [];
  const impactFx = [];
  const keys = new Set();
  const touchKeys = new Set();
  const state = {
    running: false,
    startedAt: 0,
    elapsed: 0,
    frame: 0,
    selected: 'water',
    wheel: 0,
    wheelAngle: 0,
    furnace: 0,
    gate: 0,
    gateLift: 0,
    keeper: 100,
    keeperActive: false,
    won: false,
    shake: 0,
    flash: 0,
    whisperTimer: 0,
    lastTip: '',
    castEnergy: 0,
    lastEarthLift: 0,
    player: { x: 110, y: 438, vx: 0, vy: 0, grounded: true, hp: 100, invuln: 0 },
    pointer: { x: 150, y: 250, px: 150, py: 250, vx: 0, vy: 0, down: false, t: 0, mode: 'flow', charge: 0 },
    keeperClock: 0,
    keeperTell: null,
    keeperWet: 0,
    keeperHeat: 0,
    keeperMud: 0,
    keeperStagger: 0,
    comboCd: 0,
    respawnClock: 0,
    hintClock: 0,
    discoveries: {}
  };

  const save = loadSave();
  let audio = null;
  let lastNow = performance.now();
  let accumulator = 0;
  let hudClock = 0;

  function loadSave() {
    try {
      return Object.assign({ started: false, runs: 0, completed: false, bestTime: null, mute: false }, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
    } catch (_) {
      return { started: false, runs: 0, completed: false, bestTime: null, mute: false };
    }
  }

  function writeSave() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (_) { /* local privacy mode */ }
  }

  function sample(arr, gx, gy) {
    gx = clamp(gx, 0, GW - 1.001);
    gy = clamp(gy, 0, GH - 1.001);
    const x0 = gx | 0, y0 = gy | 0;
    const x1 = Math.min(GW - 1, x0 + 1), y1 = Math.min(GH - 1, y0 + 1);
    const tx = gx - x0, ty = gy - y0;
    return lerp(lerp(arr[x0 + y0 * GW], arr[x1 + y0 * GW], tx), lerp(arr[x0 + y1 * GW], arr[x1 + y1 * GW], tx), ty);
  }

  function solidCell(x, y) {
    if (x < 1 || x >= GW - 1 || y < 1 || y >= GH - 1) return true;
    if (A.earth[id(x, y)] > .64) return true;
    const gateX = 75;
    const gateTop = 27 - state.gateLift * 23;
    return x >= gateX && x <= gateX + 2 && y >= gateTop && y <= 56;
  }

  function solidWorld(x, y) {
    return solidCell(x / CW, y / CH);
  }

  function resetWorld() {
    for (const arr of Object.values(A)) arr.fill(0);
    water.length = looseEarth.length = steam.length = embers.length = hostile.length = motes.length = castTrail.length = 0;
    impactFx.length = 0;
    Object.assign(state, {
      elapsed: 0, frame: 0, wheel: 0, wheelAngle: 0, furnace: 0, gate: 0,
      gateLift: 0, keeper: 100, keeperActive: false, won: false, shake: 0,
      flash: 0, keeperClock: 0, keeperTell: null, respawnClock: 0, hintClock: 0,
      lastTip: '', discoveries: {}, castEnergy: 0, keeperWet:0, keeperHeat:0, keeperMud:0, keeperStagger:0, comboCd:0
    });
    Object.assign(state.player, { x: 110, y: 438, vx: 0, vy: 0, grounded: true, hp: 100, invuln: 0 });

    // A destructible, uneven courtyard floor.
    for (let x = 0; x < GW; x++) {
      const floor = 56 + Math.round(Math.sin(x * .17) * .8 + Math.sin(x * .043) * 1.2);
      for (let y = floor; y < GH; y++) {
        A.earth[id(x, y)] = y === floor ? .78 : 1;
        A.fuel[id(x, y)] = .025;
      }
    }
    // Cistern lip, furnace plinth and keeper-side ledge.
    rectEarth(5, 15, 22, 2, 1);
    rectEarth(5, 15, 2, 15, 1);
    rectEarth(25, 15, 2, 12, 1);
    rectEarth(58, 52, 12, 4, 1);
    rectEarth(83, 51, 26, 5, 1);
    for (let x = 45; x < 55; x++) for (let y = 53; y < 56; y++) A.earth[id(x, y)] = .76;

    // A real cistern bottom with a narrow right-hand sluice: gravity alone only dribbles.
    rectEarth(5, 27, 18, 2, 1);

    // Fuel lives in two real places. Flame must be carried from the brazier to the furnace.
    seedFuel(18, 50, 3, 8);
    seedFuel(64, 51, 4, 5);
    ignite(18, 49, 2.6);

    // Hanging cistern and a smaller furnace basin. Water is finite.
    seedWaterRect(8 * CW, 17 * CH, 16 * CW, 10 * CH, 650);
    seedWaterRect(58 * CW, 45 * CH, 10 * CW, 6 * CH, 230);
    seedWaterRect(31 * CW, 51 * CH, 8 * CW, 4 * CH, 90);

    for (let i = 0; i < 240; i++) {
      motes.push({ x: 30 + Math.random() * 900, y: 40 + Math.random() * 420, a: Math.random() * 6.28, life: Math.random() });
    }
    whisper('the cistern is full. the wheel below is dry.', 4.2);
  }

  function rectEarth(x, y, w, h, d) {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) A.earth[id(xx, yy)] = d;
  }

  function seedFuel(cx, cy, r, amount) {
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (hypot(x - cx, y - cy) <= r) A.fuel[id(x, y)] = amount;
    }
  }

  function ignite(cx, cy, r) {
    for (let y = cy - Math.ceil(r); y <= cy + r; y++) for (let x = cx - Math.ceil(r); x <= cx + r; x++) {
      const d = hypot(x - cx, y - cy);
      if (d < r) {
        const k = id(x, y);
        A.fire[k] = Math.max(A.fire[k], 1 - d / r);
        A.temp[k] = Math.max(A.temp[k], .9);
      }
    }
  }

  function seedWaterRect(x, y, w, h, count) {
    for (let i = 0; i < count; i++) {
      water.push({
        x: x + 3 + Math.random() * (w - 6), y: y + 3 + Math.random() * (h - 6),
        vx: (Math.random() - .5) * 4, vy: (Math.random() - .5) * 4,
        alive: true, hot: 0, hitCd: 0
      });
    }
  }

  function makeAudio() {
    if (audio) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    const master = ac.createGain();
    master.gain.value = save.mute ? 0 : .16;
    master.connect(ac.destination);

    const noiseBuffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const wind = ac.createBufferSource();
    const windFilter = ac.createBiquadFilter();
    const windGain = ac.createGain();
    wind.buffer = noiseBuffer; wind.loop = true;
    windFilter.type = 'bandpass'; windFilter.frequency.value = 330; windFilter.Q.value = .28;
    windGain.gain.value = .11;
    wind.connect(windFilter).connect(windGain).connect(master); wind.start();

    audio = {
      ac, master, windFilter,
      tone(freq, duration = .12, type = 'sine', gain = .15, slide = 1) {
        if (save.mute) return;
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = type; o.frequency.setValueAtTime(freq, ac.currentTime);
        o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), ac.currentTime + duration);
        g.gain.setValueAtTime(gain, ac.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + duration);
        o.connect(g).connect(master); o.start(); o.stop(ac.currentTime + duration);
      },
      hiss(duration = .18, gain = .15) {
        if (save.mute) return;
        const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
        s.buffer = noiseBuffer; f.type = 'highpass'; f.frequency.value = 900;
        g.gain.setValueAtTime(gain, ac.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + duration);
        s.connect(f).connect(g).connect(master); s.start(); s.stop(ac.currentTime + duration);
      }
    };
  }

  function setElement(name) {
    if (!['water', 'fire', 'air', 'earth'].includes(name)) return;
    state.selected = name;
    document.querySelectorAll('.element').forEach(btn => {
      const on = btn.dataset.element === name;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', String(on));
    });
    const notes = { water: 246, fire: 329.6, air: 440, earth: 164.8 };
    audio?.tone(notes[name], .16, name === 'earth' ? 'triangle' : 'sine', .1, 1.08);
  }

  function pointerWorld(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }

  function pointerDown(e) {
    if (!state.running || state.won) return;
    const p = pointerWorld(e);
    const mode = e.button === 2 || keys.has('shift') ? 'focus' : 'flow';
    Object.assign(state.pointer, { x: p.x, y: p.y, px: p.x, py: p.y, vx: 0, vy: 0, down: true, t: performance.now(), mode, charge: 0 });
    castTrail.length = 0;
    canvas.setPointerCapture?.(e.pointerId);
    if (state.selected === 'earth') liftEarth(p.x, p.y, true);
    makeAudio();
  }

  function pointerMove(e) {
    const p = pointerWorld(e), now = performance.now();
    const dt = clamp((now - state.pointer.t) / 1000, .008, .06);
    state.pointer.px = state.pointer.x; state.pointer.py = state.pointer.y;
    state.pointer.x = p.x; state.pointer.y = p.y;
    state.pointer.vx = clamp((p.x - state.pointer.px) / dt, -1500, 1500);
    state.pointer.vy = clamp((p.y - state.pointer.py) / dt, -1500, 1500);
    state.pointer.t = now;
    castTrail.push({ x:p.x, y:p.y, life:1 });
    if (castTrail.length > 24) castTrail.shift();
  }

  function pointerUp(e) {
    if (!state.pointer.down) return;
    const speed = hypot(state.pointer.vx, state.pointer.vy);
    if (speed > 500) {
      state.castEnergy = Math.min(1, speed / 1400);
      audio?.hiss(.1, .08);
    }
    if (state.pointer.mode === 'focus' && state.pointer.charge > .12) releaseFocus();
    state.pointer.down = false;
    canvas.releasePointerCapture?.(e.pointerId);
  }

  function liftEarth(wx, wy, force = false) {
    const now = performance.now();
    if (!force && now - state.lastEarthLift < 105) return;
    state.lastEarthLift = now;
    const gx = wx / CW, gy = wy / CH;
    let lifted = 0;
    for (let r = 0; r < 8 && lifted < 14; r++) {
      const a = Math.random() * Math.PI * 2;
      const x = Math.round(gx + Math.cos(a) * r), y = Math.round(gy + Math.sin(a) * r);
      const k = id(x, y);
      if (x > 2 && x < GW - 2 && y > 3 && y < GH - 1 && A.earth[k] > .68) {
        const density = A.earth[k];
        A.earth[k] = Math.max(0, A.earth[k] - .52);
        looseEarth.push({ x: (x + .5) * CW, y: (y + .5) * CH, vx: 0, vy: -25 - Math.random() * 20, wet: A.wet[k], mass: density, alive: true, hitCd: 0 });
        lifted++;
      }
    }
    if (lifted) audio?.tone(92, .18, 'triangle', .08, .72);
  }

  function applyGesture(dt) {
    if (!state.pointer.down) return;
    const p = state.pointer;
    const speed = hypot(p.vx, p.vy);
    const radius = state.selected === 'air' ? 120 : 92;
    const strength = clamp(.25 + speed / 900, .25, 1.8);
    const focus = p.mode === 'focus';
    if (focus) p.charge = clamp(p.charge + dt * .72, 0, 1);
    state.castEnergy = lerp(state.castEnergy, clamp(speed / 900, .12, 1), .2);

    if (state.selected === 'water') {
      for (const q of water) {
        if (!q.alive) continue;
        const dx = p.x - q.x, dy = p.y - q.y, d = hypot(dx, dy);
        if (d < radius && d > 1) {
          const f = (1 - d / radius) * (focus ? 1.35 + p.charge : strength);
          q.vx += (dx / d * 115 + p.vx * .38) * f * dt * 5;
          q.vy += (dy / d * 115 + p.vy * .38) * f * dt * 5;
        }
      }
    } else if (state.selected === 'earth') {
      liftEarth(p.x, p.y);
      for (const q of looseEarth) {
        if (!q.alive) continue;
        const dx = p.x - q.x, dy = p.y - q.y, d = hypot(dx, dy);
        if (d < radius * 1.3 && d > 1) {
          const f = (1 - d / (radius * 1.3)) * (focus ? 1.4 + p.charge : strength);
          q.vx += (dx / d * 180 + p.vx * .48) * f * dt * 5;
          q.vy += (dy / d * 180 + p.vy * .48) * f * dt * 5;
        }
      }
    }

    if (state.selected === 'air' || state.selected === 'fire') {
      const gx = p.x / CW, gy = p.y / CH, rr = radius / CW;
      for (let y = Math.max(1, (gy - rr) | 0); y < Math.min(GH - 1, gy + rr); y++) {
        for (let x = Math.max(1, (gx - rr) | 0); x < Math.min(GW - 1, gx + rr); x++) {
          const dx = gx - x, dy = gy - y, d = hypot(dx, dy);
          if (d >= rr || solidCell(x, y)) continue;
          const f = (1 - d / rr) * strength;
          const k = id(x, y);
          A.vx[k] += (p.vx / CW * .035 + dx / Math.max(1, d) * (focus ? 2.8 : 1.4)) * f;
          A.vy[k] += (p.vy / CH * .035 + dy / Math.max(1, d) * (focus ? 2.8 : 1.4)) * f;
          if (state.selected === 'fire' && A.fire[k] > .04) A.temp[k] = Math.min(1.5, A.temp[k] + .04);
        }
      }
    }
  }

  function releaseFocus() {
    const p = state.pointer, charge = p.charge, radius = 58 + charge * 82;
    const launch = 120 + charge * 360;
    if (state.selected === 'water') for (const q of water) {
      if (!q.alive) continue;
      const dx=q.x-p.x, dy=q.y-p.y, d=hypot(dx,dy);
      if(d<radius&&d>1){const f=(1-d/radius)*launch;q.vx+=dx/d*f;q.vy+=dy/d*f;}
    }
    if (state.selected === 'earth') for (const q of looseEarth) {
      if (!q.alive) continue;
      const dx=q.x-p.x, dy=q.y-p.y, d=hypot(dx,dy);
      if(d<radius*1.2&&d>1){const f=(1-d/(radius*1.2))*launch;q.vx+=dx/d*f;q.vy+=dy/d*f;}
    }
    const gx=p.x/CW, gy=p.y/CH, rr=radius/CW;
    for(let y=Math.max(1,(gy-rr)|0);y<Math.min(GH-1,gy+rr);y++) for(let x=Math.max(1,(gx-rr)|0);x<Math.min(GW-1,gx+rr);x++){
      const dx=x-gx,dy=y-gy,d=hypot(dx,dy);if(d>=rr||d<.2||solidCell(x,y))continue;
      const k=id(x,y),f=(1-d/rr)*charge;
      A.vx[k]+=dx/d*f*(state.selected==='air'?15:7);A.vy[k]+=dy/d*f*(state.selected==='air'?15:7);
      if(state.selected==='fire'){A.temp[k]=Math.min(1.5,A.temp[k]+f*.35);A.fire[k]=Math.min(1.4,A.fire[k]+A.fire[id(gx,gy)]*f*.16);}
    }
    if(state.keeperActive){const d=hypot(p.x-830,p.y-420);if(d<radius+35){const mult={water:5,fire:4,air:2.5,earth:7}[state.selected];hurtKeeper(charge*mult*(1-d/(radius+35)),state.selected);}}
    state.shake=Math.max(state.shake,.18+charge*.4);state.flash=Math.max(state.flash,charge*.18);
    audio?.tone({water:128,fire:246,air:390,earth:82}[state.selected],.2,'triangle',.1,1.7);
    audio?.hiss(.16,.07+charge*.08);p.charge=0;
  }

  function updatePlayer(dt) {
    const p = state.player;
    const left = keys.has('a') || keys.has('arrowleft') || touchKeys.has('left');
    const right = keys.has('d') || keys.has('arrowright') || touchKeys.has('right');
    const jump = keys.has('w') || keys.has('arrowup') || keys.has(' ') || touchKeys.has('jump');
    p.vx += ((right ? 1 : 0) - (left ? 1 : 0)) * 820 * dt;
    p.vx *= Math.pow(.001, dt);
    p.vx = clamp(p.vx, -155, 155);
    if (jump && p.grounded) { p.vy = -290; p.grounded = false; audio?.tone(180, .09, 'sine', .05, 1.3); }
    p.vy += 780 * dt;
    const oldX = p.x;
    p.x = clamp(p.x + p.vx * dt, 22, W - 22);
    if (state.gateLift < .84 && oldX < 600 && p.x >= 588) { p.x = 588; p.vx = 0; }
    if (state.gateLift < .84 && oldX > 621 && p.x <= 633) { p.x = 633; p.vx = 0; }
    p.y += p.vy * dt;
    const ground = groundY(p.x);
    if (p.y >= ground - 14) { p.y = ground - 14; p.vy = 0; p.grounded = true; }
    if (p.invuln > 0) p.invuln -= dt;
    if (state.respawnClock > 0) {
      state.respawnClock -= dt;
      if (state.respawnClock <= 0) {
        Object.assign(p, { x: 110, y: 438, vx: 0, vy: 0, hp: 100, invuln: 2 });
        whisper('the glass holds. try a different current.', 3);
      }
    }
  }

  function groundY(wx) {
    const gx = clamp((wx / CW) | 0, 1, GW - 2);
    for (let y = 2; y < GH; y++) if (solidCell(gx, y)) return y * CH;
    return H - 8;
  }

  function simulateAir(dt) {
    applyGesture(dt);
    const { vx, vy, vx2, vy2, pressure, div } = A;

    // Heat and smoke make their own updraft; rain and walls interrupt it.
    for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
      const k = id(x, y);
      if (solidCell(x, y)) { vx[k] = vy[k] = 0; continue; }
      vy[k] -= (A.temp[k] * 7.5 + A.smoke[k] * 2.8) * dt;
      vx[k] += Math.sin(state.elapsed * .23 + y * .17) * .03 * dt;
      vx[k] *= .997; vy[k] *= .997;
    }

    // A short diffusion pass is enough at this resolution.
    for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
      const k = id(x, y);
      if (solidCell(x, y)) { vx2[k] = vy2[k] = 0; continue; }
      vx2[k] = vx[k] * .84 + (vx[k - 1] + vx[k + 1] + vx[k - GW] + vx[k + GW]) * .04;
      vy2[k] = vy[k] * .84 + (vy[k - 1] + vy[k + 1] + vy[k - GW] + vy[k + GW]) * .04;
    }
    vx.set(vx2); vy.set(vy2);

    // Incompressibility projection. Air can be compressed briefly by gesture, then pushes back.
    pressure.fill(0);
    for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
      const k = id(x, y);
      div[k] = solidCell(x, y) ? 0 : -.5 * (vx[k + 1] - vx[k - 1] + vy[k + GW] - vy[k - GW]);
    }
    for (let iter = 0; iter < 7; iter++) {
      for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
        if (solidCell(x, y)) continue;
        const k = id(x, y);
        pressure[k] = (div[k] + pressure[k - 1] + pressure[k + 1] + pressure[k - GW] + pressure[k + GW]) * .25;
      }
    }
    for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
      const k = id(x, y);
      if (solidCell(x, y)) continue;
      vx[k] -= .5 * (pressure[k + 1] - pressure[k - 1]);
      vy[k] -= .5 * (pressure[k + GW] - pressure[k - GW]);
      vx[k] = clamp(vx[k], -18, 18); vy[k] = clamp(vy[k], -18, 18);
    }
  }

  function advectReactive(dt) {
    const fields = [[A.temp, A.temp2, .994], [A.fire, A.fire2, .985], [A.smoke, A.smoke2, .995]];
    for (const [src, dst, decay] of fields) {
      for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
        const k = id(x, y);
        if (solidCell(x, y)) { dst[k] = 0; continue; }
        dst[k] = sample(src, x - A.vx[k] * dt * 2.4, y - A.vy[k] * dt * 2.4) * decay;
      }
      src.set(dst);
    }

    for (let y = 2; y < GH - 2; y++) for (let x = 2; x < GW - 2; x++) {
      const k = id(x, y);
      if (solidCell(x, y)) continue;
      const nearbyHeat = Math.max(A.temp[k], A.temp[k - 1], A.temp[k + 1], A.temp[k + GW]);
      if (A.fuel[k] > .005 && nearbyHeat > .36) {
        const burn = Math.min(A.fuel[k], (.08 + nearbyHeat * .16) * dt);
        A.fuel[k] -= burn;
        A.fire[k] = clamp(A.fire[k] + burn * 7.5, 0, 1.4);
        A.temp[k] = clamp(A.temp[k] + burn * 5, 0, 1.5);
        A.smoke[k] = clamp(A.smoke[k] + burn * 2.2, 0, 1);
        if (Math.random() < burn * 7) embers.push({ x: x * CW, y: y * CH, vx: A.vx[k] * 8, vy: -25, life: 1 });
      }
      A.temp[k] *= 1 - dt * .035;
      if (A.water[k] > .18) { A.fire[k] *= 1 - dt * 4; A.temp[k] *= 1 - dt * 1.8; }
    }
  }

  function simulateWater(dt) {
    A.water.fill(0);
    const buckets = new Map();
    const bkey = (x, y) => ((x / 12) | 0) + ',' + ((y / 12) | 0);
    for (let i = 0; i < water.length; i++) {
      const p = water[i];
      if (!p.alive) continue;
      const gx = p.x / CW, gy = p.y / CH;
      const k = id(gx, gy);
      const avx = sample(A.vx, gx, gy) * CW, avy = sample(A.vy, gx, gy) * CH;
      p.vx += (avx - p.vx) * .055 * dt;
      p.vy += 540 * dt + avy * .018 * dt;
      p.vx *= Math.pow(.985, dt * 60);
      p.hitCd = Math.max(0, p.hitCd - dt);

      let nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (solidWorld(nx, p.y)) { p.vx *= -.28; nx = p.x; }
      if (solidWorld(nx, ny)) {
        if (p.vy > 70) audioWaterImpact(p.vy);
        p.vy *= -.15; p.vx *= .88; ny = p.y;
        const below = id(nx / CW, (p.y + 5) / CH);
        A.wet[below] = clamp(A.wet[below] + .004, 0, 1);
      }
      p.x = clamp(nx, CW * 1.1, W - CW * 1.1);
      p.y = clamp(ny, CH * 1.1, H - CH * 1.1);
      A.water[k] = clamp(A.water[k] + .09, 0, 1);

      // Furnace heat turns actual water particles into actual steam particles.
      const heat = sample(A.temp, p.x / CW, p.y / CH);
      if (heat > .62 && p.y > 330 && p.x > 455 && p.x < 570 && Math.random() < heat * dt * 1.35) {
        p.alive = false;
        steam.push({ x: p.x, y: p.y, vx: p.vx * .25 + (Math.random() - .5) * 20, vy: -80 - Math.random() * 50, life: 1.7, hot: heat });
        discover('steam', 'discovered: steam is water carrying heat and pressure.');
        A.temp[k] *= .87;
      }

      // The wheel reads mass flux, not proximity alone.
      const dw = hypot(p.x - 300, p.y - 349);
      if (dw < 58 && hypot(p.vx, p.vy) > 32) {
        state.wheel = clamp(state.wheel + hypot(p.vx, p.vy) * dt * .0033, 0, 100);
        state.wheelAngle += (p.vx + p.vy) * dt * .007;
      }

      if (state.keeperActive && p.x > 760 && hypot(p.x - 830, p.y - 420) < 43 && hypot(p.vx, p.vy) > 105 && p.hitCd <= 0) {
        state.keeperWet = 4;
        hurtKeeper(clamp(hypot(p.vx, p.vy) * .014, .5, 2.4), 'water'); p.hitCd = .8;
      }

      const bk = bkey(p.x, p.y);
      if (!buckets.has(bk)) buckets.set(bk, []);
      buckets.get(bk).push(p);
    }

    // Local particle separation gives water volume and piling without an expensive global solve.
    for (const list of buckets.values()) {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
        if (d2 > .01 && d2 < 34) {
          const d = Math.sqrt(d2), push = (5.8 - d) * .055;
          a.vx -= dx / d * push; a.vy -= dy / d * push;
          b.vx += dx / d * push; b.vy += dy / d * push;
        }
      }
    }
  }

  let lastSplash = 0;
  function audioWaterImpact(speed) {
    if (!audio || performance.now() - lastSplash < 90 || speed < 130) return;
    lastSplash = performance.now();
    audio.tone(110 + Math.random() * 30, .06, 'sine', .025, .7);
  }

  function simulateLooseEarth(dt) {
    for (const p of looseEarth) {
      if (!p.alive) continue;
      const gx = p.x / CW, gy = p.y / CH;
      p.vx += sample(A.vx, gx, gy) * 3.4 * dt;
      p.vy += 610 * dt + sample(A.vy, gx, gy) * 2.4 * dt;
      p.vx *= Math.pow(p.wet > .25 ? .975 : .988, dt * 60);
      p.hitCd = Math.max(0, p.hitCd - dt);
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (solidWorld(nx, p.y)) p.vx *= -.2; else p.x = nx;
      if (solidWorld(p.x, ny)) {
        const impact = hypot(p.vx, p.vy);
        p.vy *= p.wet > .25 ? -.03 : -.18; p.vx *= .58;
        if (impact < 48 || p.wet > .45) {
          const x = clamp((p.x / CW) | 0, 2, GW - 3), y = clamp((p.y / CH) | 0, 2, GH - 2);
          const settle = !solidCell(x, y - 1) ? id(x, y - 1) : id(x, y);
          A.earth[settle] = clamp(A.earth[settle] + .44 * p.mass, 0, 1);
          A.wet[settle] = Math.max(A.wet[settle], p.wet);
          p.alive = false;
        }
      } else p.y = ny;
      const wk = id(p.x / CW, p.y / CH);
      if (A.water[wk] > .12) {
        const wasDry = p.wet <= .3;
        p.wet = clamp(p.wet + dt * .8, 0, 1);
        if (wasDry && p.wet > .3) discover('mud', 'discovered: wet earth keeps weight but loses its bounce.');
      }
      if (sample(A.temp, p.x / CW, p.y / CH) > .6) p.wet = Math.max(0, p.wet - dt * .7);
      if (state.keeperActive && hypot(p.x - 830, p.y - 420) < 47 && hypot(p.vx, p.vy) > 82 && p.hitCd <= 0) {
        hurtKeeper(clamp(hypot(p.vx, p.vy) * .035, 1.4, 7), p.wet > .35 ? 'mud' : 'earth');
        p.vx *= -.35; p.vy *= -.35; p.hitCd = 1;
      }
    }
    if (looseEarth.length > 700) looseEarth.splice(0, looseEarth.length - 700);
  }

  function simulateSteam(dt) {
    for (const p of steam) {
      p.life -= dt * .22;
      const gx = p.x / CW, gy = p.y / CH;
      p.vx += sample(A.vx, gx, gy) * 13 * dt;
      p.vy += (sample(A.vy, gx, gy) * 10 - 33) * dt;
      p.vx *= .995; p.vy *= .995;
      let nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (solidWorld(nx, p.y)) { p.vx *= -.35; nx = p.x; }
      if (solidWorld(nx, ny)) { p.vy *= -.35; ny = p.y; }
      p.x = nx; p.y = ny;
      if (p.x > 565 && p.x < 625 && p.y > 205 && p.y < 455) {
        state.gate = clamp(state.gate + dt * 7.8 * p.hot, 0, 100);
        p.vx *= .93;
      }
      if (state.keeperActive && hypot(p.x - 830, p.y - 420) < 42 && p.hot > .6) hurtKeeper(dt * .9, 'steam');
      if (p.life <= 0 || p.y < 5) {
        p.life = 0;
        if (Math.random() < .22) water.push({ x: clamp(p.x, 12, W - 12), y: clamp(p.y + 8, 10, H - 10), vx: p.vx * .2, vy: 0, alive: true, hot: 0, hitCd: 0 });
      }
    }
    if (steam.length > 1100) steam.splice(0, steam.length - 1100);
  }

  function simulateEmbers(dt) {
    for (const p of embers) {
      p.life -= dt * .7;
      const gx = p.x / CW, gy = p.y / CH;
      p.vx += sample(A.vx, gx, gy) * 9 * dt;
      p.vy += (sample(A.vy, gx, gy) * 7 - 20) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (state.keeperActive && p.x > 780 && hypot(p.x - 830, p.y - 420) < 40) hurtKeeper(dt * 1.3, 'fire');
    }
    while (embers.length && embers[0].life <= 0) embers.shift();
  }

  function updateObjectives(dt) {
    const furnaceCell = id(64, 50);
    let heat = 0, wind = 0;
    for (let y = 46; y < 54; y++) for (let x = 59; x < 70; x++) {
      const k = id(x, y); heat += A.fire[k] + A.temp[k] * .4; wind += hypot(A.vx[k], A.vy[k]);
    }
    if (state.wheel >= 99) {
      const feed = clamp(heat / 34, 0, 1) * clamp(.25 + wind / 80, 0, 1);
      state.furnace = clamp(state.furnace + feed * dt * 18, 0, 100);
      if (state.furnace > 18) {
        A.temp[furnaceCell] = Math.max(A.temp[furnaceCell], .84 + state.furnace / 250);
        A.temp[furnaceCell - GW] = Math.max(A.temp[furnaceCell - GW], .72);
      }
    }
    state.gateLift = lerp(state.gateLift, state.gate / 100, .025);
    if (state.gate >= 99 && !state.keeperActive) {
      state.keeperActive = true;
      state.shake = .8;
      whisper('the gate was not keeping you out.', 4.2);
      audio?.tone(67, .8, 'sawtooth', .16, .65);
    }
    if (state.keeperActive) updateKeeperV3(dt);

    if (state.wheel >= 100 && state.lastTip !== 'wheel') { state.lastTip = 'wheel'; whisper('water remembers the path. now bring the brazier east.', 4); audio?.tone(220, .3, 'sine', .12, 1.5); }
    if (state.furnace >= 100 && state.lastTip !== 'furnace') { state.lastTip = 'furnace'; whisper('heat below. water above. pressure between.', 4); audio?.tone(277, .35, 'sine', .12, 1.5); }

    state.hintClock += dt;
    if (state.hintClock > 14 && state.whisperTimer <= 0) {
      state.hintClock = 0;
      if (state.wheel < 20) whisper('water: pull from the cistern sluice, then sweep through the wheel.', 4.5);
      else if (state.furnace < 20) whisper('fire: carry the left brazier east. air: fan it inside the furnace.', 4.5);
      else if (state.gate < 20) whisper('the basin is already wet. keep heat below it and steam beneath the gate.', 4.5);
      else if (state.keeperActive) whisper('the keeper weighs more when soaked. mud and momentum finish the lesson.', 4.5);
    }
  }

  function discover(name, text) {
    if (state.discoveries[name]) return;
    state.discoveries[name] = true;
    whisper(text, 4.2);
    audio?.tone(name === 'steam' ? 392 : 146.8, .32, 'triangle', .09, 1.35);
  }

  function updateKeeper(dt) {
    state.keeperClock += dt;
    if (state.keeperClock > 2.6 && !state.won) {
      state.keeperClock = 0;
      const p = state.player;
      const dx = p.x - 830, dy = p.y - 420, d = Math.max(1, hypot(dx, dy));
      const phase = ((state.frame / 156) | 0) % 3;
      if (phase === 0) {
        hostile.push({ type: 'gust', x: 815, y: 399, vx: dx / d * 235, vy: dy / d * 235, life: 3, r: 16 });
        audio?.hiss(.35, .12);
      } else if (phase === 1) {
        hostile.push({ type: 'rock', x: 820, y: 390, vx: dx / d * 175, vy: -180, life: 4, r: 8 });
        audio?.tone(105, .18, 'square', .07, .7);
      } else {
        hostile.push({ type: 'ember', x: 815, y: 396, vx: dx / d * 145, vy: dy / d * 145 - 40, life: 4, r: 9 });
        audio?.tone(240, .22, 'sawtooth', .06, 1.4);
      }
    }

    const localFire = sample(A.fire, 830 / CW, 420 / CH);
    const localWater = sample(A.water, 830 / CW, 420 / CH);
    if (localFire > .35) hurtKeeper(localFire * dt * (localWater > .15 ? 1.8 : .55), 'fire');
  }

  function updateKeeperV3(dt) {
    const localFire=sample(A.fire,830/CW,420/CH),localWater=sample(A.water,830/CW,420/CH);
    if(localFire>.35)hurtKeeper(localFire*dt*(localWater>.15?1.8:.55),'fire');
    if(state.keeperTell){
      state.keeperTell.t-=dt;
      if(state.keeperTell.t<=0){
        const type=state.keeperTell.type,p=state.player,dx=p.x-830,dy=p.y-420,d=Math.max(1,hypot(dx,dy));
        if(type==='gust'){hostile.push({type,x:815,y:399,vx:dx/d*235,vy:dy/d*235,life:3,r:16});audio?.hiss(.35,.12);}
        else if(type==='rock'){hostile.push({type,x:820,y:390,vx:dx/d*175,vy:-180,life:4,r:8});audio?.tone(105,.18,'square',.07,.7);}
        else{hostile.push({type:'ember',x:815,y:396,vx:dx/d*145,vy:dy/d*145-40,life:4,r:9});audio?.tone(240,.22,'sawtooth',.06,1.4);}
        state.keeperTell=null;
      }
      return;
    }
    state.keeperClock+=dt;
    if(state.keeperClock>1.95&&!state.won){
      state.keeperClock=0;
      state.keeperTell={type:['gust','rock','ember'][((state.frame/120)|0)%3],t:.72};
      audio?.tone(73,.28,'sine',.05,1.15);
    }
  }

  function updateHostile(dt) {
    for (const p of hostile) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.type === 'rock') p.vy += 330 * dt;
      if (p.type === 'gust') {
        const gx = p.x / CW, gy = p.y / CH, k = id(gx, gy);
        A.vx[k] += p.vx / 120; A.vy[k] += p.vy / 120;
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (solidWorld(p.x, p.y)) { p.life = 0; if (p.type === 'ember') ignite(p.x / CW, p.y / CH, 1.5); }
      const pl = state.player;
      if (pl.invuln <= 0 && state.respawnClock <= 0 && hypot(p.x - pl.x, p.y - (pl.y - 13)) < p.r + 12) {
        damagePlayer(p.type === 'rock' ? 22 : p.type === 'ember' ? 16 : 11);
        pl.vx += p.vx * .55; pl.vy += p.vy * .35;
        p.life = 0;
      }
    }
    if (hostile.length > 80) hostile.splice(0, hostile.length - 80);
  }

  function damagePlayer(amount) {
    const p = state.player;
    p.hp = Math.max(0, p.hp - amount); p.invuln = .7;
    state.shake = .55; state.flash = .35;
    audio?.tone(95, .22, 'sawtooth', .12, .6);
    if (p.hp <= 0) state.respawnClock = 1.25;
  }

  let keeperSound = 0;
  function hurtKeeper(amount, kind) {
    if (!state.keeperActive || state.won) return;
    let combo = '', color = '#f1d89c';
    if (kind === 'water') {
      if (state.keeperHeat > .4) { amount *= 2.6; combo = 'THERMAL SHOCK'; color = '#d9f6ff'; state.keeperHeat = 0; }
      state.keeperWet = 4;
    } else if (kind === 'fire' || kind === 'steam') {
      if (kind === 'fire' && state.keeperWet > .4) { amount *= 1.75; combo = 'FLASH STEAM'; color = '#fff3d1'; }
      state.keeperHeat = Math.max(state.keeperHeat, kind === 'steam' ? 2 : 4);
    } else if (kind === 'mud') {
      amount *= 1.25; state.keeperMud = 4.5; combo = 'HEAVY MUD'; color = '#d3b27a';
    } else if (kind === 'earth' && state.keeperMud > .4) {
      amount *= 1.55; state.keeperStagger = .42; combo = 'CLAY BREAK'; color = '#f2c476';
    } else if (kind === 'air' && state.keeperHeat > .4) {
      amount *= 1.5; combo = 'FIRESTORM'; color = '#ffd28a';
    }
    state.keeper = Math.max(0, state.keeper - amount);
    if (combo && state.comboCd <= 0) { comboBurst(combo, color); state.comboCd = .65; }
    if (performance.now() - keeperSound > 150) {
      keeperSound = performance.now();
      audio?.tone(kind === 'earth' || kind === 'mud' ? 122 : 185, .07, 'triangle', .035, .8);
    }
    if (state.keeper <= 0) winGame();
  }

  function comboBurst(text, color='#f1d89c', x=830, y=350) {
    impactFx.push({ text, color, x, y, life:1, ring:4 });
    state.shake = Math.max(state.shake, .38);
    audio?.tone(196, .2, 'triangle', .08, 1.8);
  }

  function updateMotes(dt) {
    for (const p of motes) {
      const gx = p.x / CW, gy = p.y / CH;
      p.x += sample(A.vx, gx, gy) * CW * dt * .7;
      p.y += sample(A.vy, gx, gy) * CH * dt * .7;
      p.a += dt;
      if (p.x < 10) p.x = W - 10; if (p.x > W - 10) p.x = 10;
      if (p.y < 10) p.y = H - 20; if (p.y > H - 10) p.y = 12;
    }
  }

  function winGame() {
    state.won = true;
    state.shake = 1; state.flash = 1;
    const time = state.elapsed;
    save.completed = true; save.runs = (save.runs || 0) + 1;
    save.bestTime = save.bestTime == null ? time : Math.min(save.bestTime, time);
    writeSave();
    audio?.tone(164.8, .8, 'sine', .14, 2);
    setTimeout(() => {
      document.querySelector('#end-copy').textContent = 'You did not overpower the courtyard. You taught every piece of it where to go.';
      document.querySelector('#end-stats').innerHTML = `<span>${formatTime(time)} ritual</span><span>${water.filter(p => p.alive).length} drops remained</span>`;
      document.querySelector('#end-screen').classList.add('open');
    }, 1000);
  }

  function formatTime(s) {
    const m = (s / 60) | 0;
    return `${m}:${String((s % 60) | 0).padStart(2, '0')}`;
  }

  function tick(dt) {
    if (!state.running || state.won) return;
    state.elapsed += dt; state.frame++;
    updatePlayer(dt);
    simulateAir(dt);
    advectReactive(dt);
    simulateWater(dt);
    simulateLooseEarth(dt);
    simulateSteam(dt);
    simulateEmbers(dt);
    updateHostile(dt);
    updateObjectives(dt);
    updateMotes(dt);
    state.castEnergy *= Math.pow(.2, dt);
    for(const p of castTrail)p.life-=dt*2.4;
    while(castTrail.length&&castTrail[0].life<=0)castTrail.shift();
    state.shake = Math.max(0, state.shake - dt * 2.5);
    state.flash = Math.max(0, state.flash - dt * 2);
    state.whisperTimer = Math.max(0, state.whisperTimer - dt);
    if (state.whisperTimer <= 0) document.querySelector('#whisper').classList.remove('show');
    if (audio) audio.windFilter.frequency.setTargetAtTime(260 + averageWind() * 24, audio.ac.currentTime, .2);
    hudClock -= dt;
    if (hudClock <= 0) { hudClock = .16; updateHUD(); }
  }

  function averageWind() {
    let sum = 0;
    for (let i = 0; i < N; i += 89) sum += hypot(A.vx[i], A.vy[i]);
    return sum / (N / 89);
  }

  function updateHUD() {
    const cast=document.querySelector('#cast-readout');
    if(cast){
      const focus=state.pointer.down&&state.pointer.mode==='focus';
      cast.classList.toggle('focus',focus);cast.querySelector('b').textContent=focus?'focus':'flow';
      cast.querySelector('span').textContent=focus?'release to burst':'drag to conduct';
      cast.querySelector('i').style.width=`${focus?state.pointer.charge*100:0}%`;
    }
    document.querySelector('#health-fill').style.width = `${state.player.hp}%`;
    document.querySelector('#keeper-meter').classList.toggle('hidden', !state.keeperActive);
    document.querySelector('#keeper-fill').style.width = `${state.keeper}%`;
    const stages = [
      ['wake the old wheel', state.wheel, 'conduct water through its paddles'],
      ['give the furnace breath', state.furnace, 'carry flame east, then feed it air'],
      ['teach the gate pressure', state.gate, 'boil the basin and hold steam below'],
      ['quiet what it kept', state.keeperActive ? 100 - state.keeper : 0, 'momentum, heat and mud all leave a mark']
    ];
    const current = stages.findIndex(s => s[1] < 99);
    document.querySelector('#objectives').innerHTML = stages.map((s, i) =>
      `<li class="${s[1] >= 99 ? 'done' : i === current ? 'current' : ''}"><span>${s[0]}</span><small>${s[1] >= 99 ? 'remembered' : `${Math.floor(s[1])}% · ${s[2]}`}</small></li>`
    ).join('');
  }

  function whisper(text, seconds = 3) {
    const el = document.querySelector('#whisper');
    el.textContent = text; el.classList.add('show'); state.whisperTimer = seconds;
  }

  function render() {
    const sx = reducedMotion ? 0 : (Math.random() - .5) * state.shake * 8;
    const sy = reducedMotion ? 0 : (Math.random() - .5) * state.shake * 5;
    ctx.save(); ctx.translate(sx, sy);
    drawSkyV3();
    drawAirV3();
    drawStructuresBackV3();
    drawTerrainV3();
    drawWaterV3();
    drawReactiveV3();
    drawLooseMatter();
    drawStructuresFrontV3();
    drawCharacters();
    drawHostile();
    drawCastingV3();
    drawGlass();
    if (state.flash > 0 && !reducedMotion) { ctx.fillStyle = `rgba(237,245,224,${state.flash * .16})`; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
  }

  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#102834'); g.addColorStop(.62, '#17343a'); g.addColorStop(1, '#111d1c');
    ctx.fillStyle = g; ctx.fillRect(-10, -10, W + 20, H + 20);
    const moon = ctx.createRadialGradient(715, 83, 2, 715, 83, 105);
    moon.addColorStop(0, 'rgba(236,239,203,.58)'); moon.addColorStop(.16, 'rgba(208,227,200,.12)'); moon.addColorStop(1, 'rgba(145,205,198,0)');
    ctx.fillStyle = moon; ctx.fillRect(580, 0, 270, 230);
    ctx.fillStyle = '#d9e1c3'; ctx.beginPath(); ctx.arc(715, 83, 25, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(14,30,38,.22)'; ctx.beginPath(); ctx.arc(726, 76, 25, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(9,19,23,.5)';
    for (let i = 0; i < 18; i++) {
      const x = i * 60 - 30, h = 90 + hash(i, 2) * 100;
      ctx.fillRect(x, 380 - h, 42 + hash(i, 3) * 28, h);
    }
    for (const p of motes) {
      ctx.fillStyle = `rgba(210,235,216,${.07 + p.life * .11})`;
      ctx.fillRect(p.x, p.y, 1.4, 1.4);
    }
  }

  function drawAir() {
    if (state.selected !== 'air' && !state.pointer.down) return;
    ctx.save(); ctx.strokeStyle = 'rgba(210,241,222,.12)'; ctx.lineWidth = 1;
    for (let y = 5; y < GH - 8; y += 5) for (let x = 3; x < GW - 3; x += 6) {
      const k = id(x, y), vx = A.vx[k], vy = A.vy[k], m = hypot(vx, vy);
      if (m < .18) continue;
      ctx.beginPath(); ctx.moveTo(x * CW, y * CH); ctx.quadraticCurveTo(x * CW + vx * 2, y * CH + vy * 2, x * CW + vx * 4, y * CH + vy * 4); ctx.stroke();
    }
    ctx.restore();
  }

  function drawTerrain() {
    for (let y = 10; y < GH; y++) for (let x = 0; x < GW; x++) {
      const k = id(x, y), e = A.earth[k];
      if (e < .2) continue;
      const wet = A.wet[k];
      const n = hash(x, y);
      const r = lerp(111, 70, wet), g = lerp(83, 68, wet), b = lerp(50, 58, wet);
      ctx.fillStyle = `rgb(${r + n * 16},${g + n * 12},${b + n * 8})`;
      ctx.globalAlpha = clamp(e, .35, 1);
      ctx.fillRect(x * CW, y * CH, CW + .6, CH + .6);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(233,190,117,.14)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 32) { const y = groundY(x + 1); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 22, groundY(x + 22)); ctx.stroke(); }
  }

  function drawWater() {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const p of water) {
      if (!p.alive) continue;
      const speed = hypot(p.vx, p.vy), len = clamp(speed * .018, 1.5, 8);
      ctx.strokeStyle = `rgba(79,191,236,${.22 + Math.min(.48, speed / 420)})`;
      ctx.lineWidth = 3.3;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx / Math.max(1, speed) * len, p.y - p.vy / Math.max(1, speed) * len); ctx.stroke();
    }
    ctx.restore();
  }

  function drawReactive() {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let y = 2; y < GH - 2; y += 2) for (let x = 2; x < GW - 2; x += 2) {
      const k = id(x, y), f = A.fire[k], s = A.smoke[k];
      if (f > .035) {
        const rr = 3 + f * 10;
        const grad = ctx.createRadialGradient(x * CW, y * CH, 0, x * CW, y * CH, rr);
        grad.addColorStop(0, `rgba(255,236,143,${clamp(f,0,.8)})`); grad.addColorStop(.35, `rgba(255,120,39,${f * .65})`); grad.addColorStop(1, 'rgba(214,41,16,0)');
        ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x * CW, y * CH, rr, 0, 6.29); ctx.fill();
      }
      if (s > .08) { ctx.fillStyle = `rgba(117,130,128,${s * .065})`; ctx.beginPath(); ctx.arc(x * CW, y * CH, 5 + s * 9, 0, 6.29); ctx.fill(); }
    }
    for (const p of steam) if (p.life > 0) {
      ctx.fillStyle = `rgba(211,240,232,${clamp(p.life * .13, 0, .22)})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 5 + (1.7 - p.life) * 4, 0, 6.29); ctx.fill();
    }
    for (const p of embers) if (p.life > 0) { ctx.fillStyle = `rgba(255,172,66,${p.life})`; ctx.fillRect(p.x, p.y, 2, 2); }
    ctx.restore();
  }

  function drawLooseMatter() {
    for (const p of looseEarth) {
      if (!p.alive) continue;
      ctx.fillStyle = p.wet > .3 ? '#665349' : '#c19a62';
      ctx.beginPath(); ctx.arc(p.x, p.y, 3 + p.mass * 2.2, 0, 6.29); ctx.fill();
      if (p.wet > .5) { ctx.strokeStyle = 'rgba(104,177,187,.5)'; ctx.stroke(); }
    }
  }

  function drawStructuresBack() {
    // Cistern.
    ctx.fillStyle = '#36474a'; ctx.fillRect(40, 112, 180, 17); ctx.fillRect(40, 112, 12, 122); ctx.fillRect(208, 112, 12, 91);
    ctx.strokeStyle = '#9baaa2'; ctx.lineWidth = 2; ctx.strokeRect(40, 112, 180, 17);
    ctx.fillStyle = '#1a2729'; ctx.fillRect(205, 198, 28, 10);
    // Ruined arches.
    ctx.strokeStyle = 'rgba(94,116,112,.8)'; ctx.lineWidth = 10;
    for (const x of [380, 715, 900]) { ctx.beginPath(); ctx.moveTo(x - 45, 438); ctx.lineTo(x - 45, 255); ctx.arc(x, 255, 45, Math.PI, 0); ctx.lineTo(x + 45, 438); ctx.stroke(); }
  }

  function drawStructuresFront() {
    // Water wheel.
    ctx.save(); ctx.translate(300, 349); ctx.rotate(state.wheelAngle);
    ctx.strokeStyle = '#b58a54'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 43, 0, 6.29); ctx.stroke();
    ctx.lineWidth = 4;
    for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(52, 0); ctx.stroke(); ctx.fillStyle='#8b663e'; ctx.fillRect(39,-7,21,14); }
    ctx.fillStyle='#d0aa6d'; ctx.beginPath(); ctx.arc(0,0,8,0,6.29); ctx.fill(); ctx.restore();

    // Furnace and basin.
    ctx.fillStyle = '#293233'; ctx.fillRect(475, 402, 91, 45); ctx.fillStyle='#0a0d0c'; ctx.fillRect(499, 416, 45, 31);
    ctx.strokeStyle='#776b58'; ctx.lineWidth=5; ctx.strokeRect(470,398,101,53);
    ctx.fillStyle='rgba(94,153,160,.35)'; ctx.fillRect(464,356,111,9);
    ctx.strokeStyle='#9ca8a0'; ctx.lineWidth=3; ctx.strokeRect(464,351,111,15);
    // Pressure pipe.
    ctx.strokeStyle='#687a75'; ctx.lineWidth=8; ctx.beginPath(); ctx.moveTo(560,416); ctx.lineTo(600,416); ctx.lineTo(600,250); ctx.lineTo(615,250); ctx.stroke();

    // Gate rises as pressure accumulates.
    const gy = 215 - state.gateLift * 184;
    ctx.fillStyle='#293738'; ctx.fillRect(596, gy, 25, 232);
    ctx.strokeStyle='#94a49d'; ctx.lineWidth=2;
    for (let y=gy+5;y<gy+230;y+=18){ctx.beginPath();ctx.moveTo(596,y);ctx.lineTo(621,y);ctx.stroke();}
    ctx.fillStyle='#b99b62'; ctx.fillRect(590,206,37,10);

    // Labels are physical chalk, not HUD.
    ctx.font='10px ui-monospace, monospace'; ctx.fillStyle='rgba(226,221,184,.54)';
    ctx.fillText('I · FLOW', 272, 410); ctx.fillText('II · BREATH', 482, 471); ctx.fillText('III · PRESSURE', 568, 190);
  }

  function drawCharacters() {
    const p = state.player;
    ctx.save(); ctx.translate(p.x, p.y);
    if (p.invuln > 0 && ((p.invuln * 10) | 0) % 2) ctx.globalAlpha=.45;
    const color = {water:'#79d6f3',fire:'#ff9c4a',air:'#d8ebdc',earth:'#d1a066'}[state.selected];
    ctx.shadowColor=color; ctx.shadowBlur=state.pointer.down?18:5;
    ctx.strokeStyle='#d7ded5'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(7,-18); ctx.lineTo(15,-48); ctx.stroke();
    ctx.fillStyle=color; ctx.beginPath(); ctx.arc(16,-50,3.5+state.castEnergy*3,0,6.29); ctx.fill();
    ctx.shadowBlur=0; ctx.fillStyle='#162329'; ctx.beginPath(); ctx.moveTo(-13,0);ctx.lineTo(-7,-34);ctx.lineTo(8,-34);ctx.lineTo(17,0);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#aebcb6';ctx.lineWidth=1.5;ctx.stroke();
    ctx.fillStyle='#c9a987';ctx.beginPath();ctx.arc(0,-42,8,0,6.29);ctx.fill();
    ctx.fillStyle='#25363c';ctx.beginPath();ctx.moveTo(-12,-43);ctx.lineTo(2,-68);ctx.lineTo(12,-42);ctx.closePath();ctx.fill();
    ctx.fillStyle=color;ctx.fillRect(-8,-31,16,3);
    ctx.restore();

    if (state.keeperActive && !state.won) {
      ctx.save();ctx.translate(830,420);
      ctx.shadowColor='#d78148';ctx.shadowBlur=14;
      ctx.fillStyle='#665547';ctx.beginPath();ctx.moveTo(-27,20);ctx.lineTo(-21,-39);ctx.lineTo(-8,-55);ctx.lineTo(7,-57);ctx.lineTo(23,-37);ctx.lineTo(29,20);ctx.closePath();ctx.fill();
      ctx.strokeStyle='#c58c55';ctx.lineWidth=3;ctx.stroke();ctx.shadowBlur=0;
      ctx.fillStyle='#f3b75d';ctx.fillRect(-11,-31,7,3);ctx.fillRect(6,-31,7,3);
      ctx.strokeStyle='rgba(235,169,89,.55)';ctx.beginPath();ctx.moveTo(-7,-18);ctx.lineTo(1,-8);ctx.lineTo(9,-18);ctx.stroke();
      ctx.restore();
    }
  }

  function drawHostile() {
    for (const p of hostile) {
      if (p.life <= 0) continue;
      if (p.type === 'gust') { ctx.strokeStyle='rgba(215,238,222,.45)';ctx.lineWidth=3;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,5);ctx.stroke(); }
      if (p.type === 'rock') { ctx.fillStyle='#9d7b53';ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,6.29);ctx.fill(); }
      if (p.type === 'ember') { ctx.fillStyle='#ff8b39';ctx.shadowColor='#ff6426';ctx.shadowBlur=12;ctx.beginPath();ctx.arc(p.x,p.y,p.r*.6,0,6.29);ctx.fill();ctx.shadowBlur=0; }
    }
  }

  function drawCasting() {
    const p=state.pointer, color={water:'117,216,255',fire:'255,151,70',air:'218,240,220',earth:'211,167,103'}[state.selected];
    ctx.strokeStyle=`rgba(${color},${p.down?.75:.24})`;ctx.lineWidth=p.down?2:1;
    ctx.beginPath();ctx.arc(p.x,p.y,12+state.castEnergy*9,0,6.29);ctx.stroke();
    if(p.down){ctx.beginPath();ctx.moveTo(p.px,p.py);ctx.lineTo(p.x,p.y);ctx.stroke();}
  }

  function drawGlass() {
    const rim=ctx.createRadialGradient(W/2,H*.44,H*.2,W/2,H*.44,W*.64);
    rim.addColorStop(.72,'rgba(255,255,255,0)');rim.addColorStop(.91,'rgba(172,225,217,.04)');rim.addColorStop(1,'rgba(0,0,0,.5)');
    ctx.fillStyle=rim;ctx.fillRect(0,0,W,H);
    ctx.strokeStyle='rgba(222,248,239,.11)';ctx.lineWidth=3;ctx.beginPath();ctx.arc(W*.32,H*.18,150,-2.6,-1.55);ctx.stroke();
  }

  function drawSkyV3(){
    const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#07151f');g.addColorStop(.46,'#173039');g.addColorStop(1,'#273b34');ctx.fillStyle=g;ctx.fillRect(-10,-10,W+20,H+20);
    const glow=ctx.createRadialGradient(730,92,3,730,92,210);glow.addColorStop(0,'rgba(242,234,185,.55)');glow.addColorStop(.18,'rgba(152,205,193,.13)');glow.addColorStop(1,'rgba(70,112,115,0)');ctx.fillStyle=glow;ctx.fillRect(500,-40,450,350);
    ctx.fillStyle='#e1dfbb';ctx.beginPath();ctx.arc(730,88,31,0,6.29);ctx.fill();ctx.fillStyle='#10242d';ctx.beginPath();ctx.arc(744,80,31,0,6.29);ctx.fill();
    for(let layer=0;layer<3;layer++){ctx.fillStyle=['#0b1b24','#10252b','#17312f'][layer];ctx.globalAlpha=.72-layer*.12;ctx.beginPath();ctx.moveTo(0,385+layer*22);for(let x=0;x<=W;x+=40){const y=290+layer*46+Math.sin(x*.011+layer)*35+hash(x,layer)*28;ctx.lineTo(x,y);}ctx.lineTo(W,H);ctx.lineTo(0,H);ctx.closePath();ctx.fill();}ctx.globalAlpha=1;
    ctx.fillStyle='rgba(5,12,16,.5)';for(let i=0;i<19;i++){const x=i*56-20,h=70+hash(i,9)*125,w=32+hash(i,4)*32;ctx.fillRect(x,420-h,w,h);ctx.fillStyle='rgba(210,193,123,.12)';if(i%3===0)ctx.fillRect(x+w*.35,432-h,3,3);ctx.fillStyle='rgba(5,12,16,.5)';}
    ctx.strokeStyle='rgba(188,221,210,.08)';ctx.lineWidth=18;for(let i=0;i<3;i++){const y=130+i*62+Math.sin(state.elapsed*.06+i)*8;ctx.beginPath();ctx.moveTo(-30,y);ctx.bezierCurveTo(210,y-45,430,y+42,690,y-12);ctx.stroke();}
    for(const p of motes){ctx.fillStyle=`rgba(222,239,209,${.08+p.life*.18})`;ctx.beginPath();ctx.arc(p.x,p.y,1+p.life,0,6.29);ctx.fill();}
  }

  function drawAirV3(){if(state.selected!=='air'&&!state.pointer.down&&averageWind()<.45)return;ctx.save();ctx.globalCompositeOperation='screen';for(let y=5;y<GH-8;y+=4)for(let x=3;x<GW-3;x+=5){const k=id(x,y),vx=A.vx[k],vy=A.vy[k],m=hypot(vx,vy);if(m<.16)continue;ctx.strokeStyle=`rgba(213,241,222,${clamp(m*.045,.035,.28)})`;ctx.lineWidth=1+Math.min(2,m*.12);ctx.beginPath();ctx.moveTo(x*CW,y*CH);ctx.quadraticCurveTo(x*CW+vx*2,y*CH+vy*2,x*CW+vx*5,y*CH+vy*5);ctx.stroke();}ctx.restore();}

  function drawTerrainV3(){
    ctx.fillStyle='#4b4133';ctx.beginPath();ctx.moveTo(0,H);for(let x=0;x<=W;x+=8)ctx.lineTo(x,groundY(clamp(x,1,W-1)));ctx.lineTo(W,H);ctx.closePath();ctx.fill();
    for(let y=10;y<GH;y++)for(let x=0;x<GW;x++){const k=id(x,y),e=A.earth[k];if(e<.2)continue;const wet=A.wet[k],n=hash(x,y),px=x*CW,py=y*CH;ctx.fillStyle=`rgb(${lerp(120,64,wet)+n*18},${lerp(91,65,wet)+n*10},${lerp(55,58,wet)+n*7})`;ctx.globalAlpha=clamp(e,.3,1);ctx.beginPath();ctx.moveTo(px+n*2,py);ctx.lineTo(px+CW,py+(1-n)*1.8);ctx.lineTo(px+CW-.8,py+CH);ctx.lineTo(px,py+CH-1);ctx.closePath();ctx.fill();}ctx.globalAlpha=1;ctx.strokeStyle='rgba(237,196,120,.2)';ctx.lineWidth=1.4;ctx.beginPath();for(let x=0;x<W;x+=8){const y=groundY(x+1);if(x===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();
  }

  function drawWaterV3(){ctx.save();ctx.globalCompositeOperation='screen';ctx.lineCap='round';for(const p of water){if(!p.alive)continue;const speed=hypot(p.vx,p.vy),len=clamp(2+speed*.025,2,14),ux=p.vx/Math.max(1,speed),uy=p.vy/Math.max(1,speed);ctx.strokeStyle=`rgba(39,137,195,${.22+Math.min(.38,speed/500)})`;ctx.lineWidth=5.2;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x-ux*len,p.y-uy*len);ctx.stroke();ctx.strokeStyle=`rgba(174,239,255,${.16+Math.min(.45,speed/420)})`;ctx.lineWidth=1.35;ctx.beginPath();ctx.moveTo(p.x,p.y-1);ctx.lineTo(p.x-ux*len*.7,p.y-uy*len*.7-1);ctx.stroke();}ctx.restore();}

  function drawReactiveV3(){ctx.save();for(let y=2;y<GH-2;y+=2)for(let x=2;x<GW-2;x+=2){const k=id(x,y),s=A.smoke[k];if(s>.06){ctx.fillStyle=`rgba(42,50,49,${s*.11})`;ctx.beginPath();ctx.arc(x*CW,y*CH,7+s*13,0,6.29);ctx.fill();}}ctx.globalCompositeOperation='lighter';for(let y=2;y<GH-2;y+=2)for(let x=2;x<GW-2;x+=2){const k=id(x,y),f=A.fire[k];if(f>.025){const sway=Math.sin(state.elapsed*11+x*1.7+y)*4*f,rr=5+f*13,g=ctx.createRadialGradient(x*CW+sway,y*CH+rr*.2,0,x*CW,y*CH,rr);g.addColorStop(0,`rgba(255,250,185,${clamp(f*1.2,0,1)})`);g.addColorStop(.26,`rgba(255,176,61,${clamp(f,0,.85)})`);g.addColorStop(.72,`rgba(230,61,24,${f*.45})`);g.addColorStop(1,'rgba(150,25,15,0)');ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(x*CW-rr*.55,y*CH+rr*.45);ctx.quadraticCurveTo(x*CW+sway,y*CH-rr*1.3,x*CW+rr*.55,y*CH+rr*.45);ctx.fill();}}for(const p of steam)if(p.life>0){ctx.fillStyle=`rgba(218,242,232,${clamp(p.life*.17,0,.3)})`;ctx.beginPath();ctx.arc(p.x,p.y,6+(1.7-p.life)*6,0,6.29);ctx.fill();}for(const p of embers)if(p.life>0){ctx.fillStyle=`rgba(255,190,70,${p.life})`;ctx.beginPath();ctx.arc(p.x,p.y,1.5+p.life,0,6.29);ctx.fill();}ctx.restore();}

  function stoneBlock(x,y,w,h,lit=0){const g=ctx.createLinearGradient(x,y,x,y+h);g.addColorStop(0,lit?'#68726a':'#46524f');g.addColorStop(1,lit?'#3d4947':'#293634');ctx.fillStyle=g;ctx.fillRect(x,y,w,h);ctx.strokeStyle='rgba(202,220,202,.15)';ctx.strokeRect(x+.5,y+.5,w-1,h-1);}
  function drawStructuresBackV3(){ctx.save();ctx.shadowColor='rgba(0,0,0,.4)';ctx.shadowBlur=14;for(let i=0;i<9;i++)stoneBlock(38+i*21,108+(i%2)*2,22,17,i<2);for(let y=126;y<235;y+=18){stoneBlock(38,y,15,19);stoneBlock(208,y,15,19);}ctx.fillStyle='rgba(103,151,158,.23)';ctx.fillRect(58,133,130,78);ctx.strokeStyle='rgba(184,220,211,.32)';ctx.lineWidth=2;ctx.strokeRect(57,132,132,80);ctx.fillStyle='#1b2828';ctx.fillRect(202,196,34,13);ctx.strokeStyle='#b5a16e';ctx.strokeRect(202,196,34,13);ctx.shadowBlur=0;for(const x of [380,715,900]){ctx.strokeStyle='rgba(86,105,98,.9)';ctx.lineWidth=18;ctx.beginPath();ctx.moveTo(x-48,443);ctx.lineTo(x-48,255);ctx.arc(x,255,48,Math.PI,0);ctx.lineTo(x+48,443);ctx.stroke();ctx.strokeStyle='rgba(171,190,171,.13)';ctx.lineWidth=3;ctx.stroke();}ctx.restore();}

  function drawStructuresFrontV3(){
    const wheelGlow=state.wheel/100;ctx.save();ctx.translate(300,349);ctx.rotate(state.wheelAngle);ctx.shadowColor=`rgba(98,207,224,${wheelGlow})`;ctx.shadowBlur=18*wheelGlow;ctx.strokeStyle='#c19a61';ctx.lineWidth=8;ctx.beginPath();ctx.arc(0,0,44,0,6.29);ctx.stroke();ctx.lineWidth=4;for(let i=0;i<8;i++){ctx.rotate(Math.PI/4);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(53,0);ctx.stroke();ctx.fillStyle='#78583a';ctx.fillRect(39,-8,22,16);}ctx.fillStyle='#ead092';ctx.beginPath();ctx.arc(0,0,9,0,6.29);ctx.fill();ctx.restore();
    const heat=state.furnace/100,fg=ctx.createRadialGradient(522,428,4,522,428,78);fg.addColorStop(0,`rgba(255,129,42,${heat*.46})`);fg.addColorStop(1,'rgba(255,80,20,0)');ctx.fillStyle=fg;ctx.fillRect(440,345,165,130);for(let i=0;i<5;i++)stoneBlock(468+i*21,395+(i%2)*2,22,18,heat>.4);ctx.fillStyle='#111515';ctx.fillRect(497,413,50,36);ctx.strokeStyle='#a07e4d';ctx.lineWidth=4;ctx.strokeRect(468,394,106,58);ctx.fillStyle='rgba(76,159,174,.38)';ctx.fillRect(462,351,115,15);ctx.strokeStyle='#a9b8ae';ctx.lineWidth=3;ctx.strokeRect(462,350,115,17);
    ctx.strokeStyle='#687a75';ctx.lineWidth=10;ctx.beginPath();ctx.moveTo(563,419);ctx.lineTo(601,419);ctx.lineTo(601,250);ctx.lineTo(615,250);ctx.stroke();ctx.strokeStyle=`rgba(213,242,224,${state.gate/170})`;ctx.lineWidth=3;ctx.stroke();const gy=215-state.gateLift*184;ctx.fillStyle='#263435';ctx.fillRect(594,gy,29,232);ctx.strokeStyle='#a1b2a9';ctx.lineWidth=2;for(let y=gy+5;y<gy+230;y+=18){ctx.beginPath();ctx.moveTo(594,y);ctx.lineTo(623,y);ctx.stroke();}ctx.fillStyle='#c4a665';ctx.fillRect(587,204,43,12);ctx.font='600 10px ui-monospace,monospace';ctx.textAlign='center';ctx.fillStyle='rgba(240,223,163,.7)';ctx.fillText('I · FLOW',300,414);ctx.fillText('II · BREATH',520,476);ctx.fillText('III · PRESSURE',603,188);ctx.textAlign='left';if(state.keeperTell){const t=state.keeperTell.t/.72,col={gust:'206,240,221',rock:'207,157,92',ember:'255,105,42'}[state.keeperTell.type];ctx.strokeStyle=`rgba(${col},${.35+t*.6})`;ctx.lineWidth=3;ctx.beginPath();ctx.arc(830,390,38+(1-t)*22,-Math.PI*.9,Math.PI*.4);ctx.stroke();ctx.fillStyle=`rgba(${col},.8)`;ctx.font='9px ui-monospace,monospace';ctx.fillText(state.keeperTell.type.toUpperCase(),805,330);}
  }

  function drawCastingV3(){const p=state.pointer,color={water:'85,205,255',fire:'255,133,45',air:'220,245,224',earth:'220,172,103'}[state.selected];ctx.save();ctx.globalCompositeOperation='screen';if(castTrail.length>1){ctx.lineCap='round';for(let i=1;i<castTrail.length;i++){const a=castTrail[i-1],b=castTrail[i];ctx.strokeStyle=`rgba(${color},${b.life*.42})`;ctx.lineWidth=1+b.life*5;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}}const focus=p.down&&p.mode==='focus',r=14+state.castEnergy*8+(focus?p.charge*42:0);ctx.strokeStyle=`rgba(${color},${p.down?.9:.3})`;ctx.lineWidth=focus?3:1.5;ctx.beginPath();ctx.arc(p.x,p.y,r,0,6.29);ctx.stroke();if(focus){for(let i=0;i<8;i++){const a=i*.785-state.elapsed*2.2,rr=r+8;ctx.fillStyle=`rgba(${color},${.25+p.charge*.55})`;ctx.beginPath();ctx.arc(p.x+Math.cos(a)*rr,p.y+Math.sin(a)*rr,1.5+p.charge*2,0,6.29);ctx.fill();}}if(p.down&&!focus){ctx.strokeStyle=`rgba(${color},.65)`;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(p.px,p.py);ctx.lineTo(p.x,p.y);ctx.stroke();}ctx.restore();}

  function loop(now) {
    const realDt=clamp((now-lastNow)/1000,0,.05);lastNow=now;accumulator+=realDt;
    while(accumulator>=FIXED_DT){tick(FIXED_DT);accumulator-=FIXED_DT;}
    render();requestAnimationFrame(loop);
  }

  function startGame() {
    makeAudio();audio?.ac.resume();
    document.querySelector('#start-screen').classList.remove('open');
    document.querySelector('#end-screen').classList.remove('open');
    save.started=true;writeSave();
    state.running=true;state.startedAt=performance.now();lastNow=performance.now();
    resetWorld();updateHUD();canvas.focus();
  }

  function toggleMute() {
    save.mute=!save.mute;writeSave();
    if(audio) audio.master.gain.setTargetAtTime(save.mute?0:.16,audio.ac.currentTime,.03);
    document.querySelector('#mute-btn').textContent=save.mute?'sound off':'sound on';
    document.querySelector('#mute-btn').setAttribute('aria-label',save.mute?'Turn sound on':'Mute sound');
  }

  document.querySelector('#start-btn').addEventListener('click',startGame);
  document.querySelector('#again-btn').addEventListener('click',startGame);
  document.querySelector('#help-btn').addEventListener('click',()=>document.querySelector('#help-screen').classList.add('open'));
  document.querySelector('[data-close="help"]').addEventListener('click',()=>document.querySelector('#help-screen').classList.remove('open'));
  document.querySelector('#mute-btn').addEventListener('click',toggleMute);
  document.querySelector('#mute-btn').textContent=save.mute?'sound off':'sound on';
  document.querySelectorAll('.element').forEach(btn=>btn.addEventListener('click',()=>setElement(btn.dataset.element)));
  document.querySelectorAll('[data-move]').forEach(btn=>{
    const key=btn.dataset.move;
    const down=e=>{e.preventDefault();touchKeys.add(key);};
    const up=e=>{e.preventDefault();touchKeys.delete(key);};
    btn.addEventListener('pointerdown',down);btn.addEventListener('pointerup',up);btn.addEventListener('pointercancel',up);btn.addEventListener('pointerleave',up);
  });
  canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);
  canvas.addEventListener('pointerup',pointerUp);canvas.addEventListener('pointercancel',pointerUp);
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  window.addEventListener('keydown',e=>{
    const k=e.key.toLowerCase();
    if(['arrowleft','arrowright','arrowup','arrowdown',' '].includes(k))e.preventDefault();
    keys.add(k);
    if(k>='1'&&k<='4')setElement(['water','fire','air','earth'][+k-1]);
    if(k==='m')toggleMute();
    if(k==='?'||k==='/')document.querySelector('#help-screen').classList.add('open');
    if(k==='escape')document.querySelector('#help-screen').classList.remove('open');
  });
  window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur',()=>{keys.clear();touchKeys.clear();state.pointer.down=false;});

  resetWorld();updateHUD();requestAnimationFrame(loop);

  window.__stormglass = {
    version: 1,
    start: startGame,
    reset: resetWorld,
    step(frames=1){for(let i=0;i<frames;i++)tick(FIXED_DT);return this.inspect();},
    render,
    releaseFocus,
    inspect(){return {
      running:state.running,selected:state.selected,frame:state.frame,
      objectives:{wheel:+state.wheel.toFixed(2),furnace:+state.furnace.toFixed(2),gate:+state.gate.toFixed(2),keeper:+state.keeper.toFixed(2)},
      particles:{water:water.filter(p=>p.alive).length,earth:looseEarth.filter(p=>p.alive).length,steam:steam.filter(p=>p.life>0).length,embers:embers.filter(p=>p.life>0).length},
      fields:{maxFire:Math.max(...A.fire),maxHeat:Math.max(...A.temp),maxWind:Math.max(...A.vx.map(Math.abs))},
      player:{x:+state.player.x.toFixed(1),hp:state.player.hp},won:state.won
    };},
    setElement,
    completeStage(name){ if(name==='wheel')state.wheel=100;if(name==='furnace'){state.wheel=100;state.furnace=100;}if(name==='gate'){state.wheel=state.furnace=state.gate=100;} },
    arrays:A,state
  };
})();
