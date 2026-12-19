// AERION — Ring Runner over Dawnwater Valley.
// A complete arcade flight game: take off from the valley strip, thread eight
// rings over lake, river, city and snow ridge, then land back on the runway.
// Flight model: heading / pitch / roll with throttle, drag, gravity sag and
// stall; collisions against the same heightfield the renderer draws.


const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280, H = 800;

// ---------------------------------------------------------------- audio ----
let audio = null, engineOsc = null, engineGain = null, muted = false;
function initAudio() {
  if (audio) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = audio.createOscillator();
    engineOsc.type = 'sawtooth';
    engineGain = audio.createGain();
    engineGain.gain.value = 0;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineOsc.connect(filter).connect(engineGain).connect(audio.destination);
    engineOsc.start();
  } catch { audio = null; }
}
function beep(freq, dur = 0.16, type = 'sine', gain = 0.12, when = 0) {
  if (!audio || muted) return;
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(gain, audio.currentTime + when);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + when + dur);
  o.connect(g).connect(audio.destination);
  o.start(audio.currentTime + when);
  o.stop(audio.currentTime + when + dur + 0.02);
}

// ---------------------------------------------------------------- state ----
const START = { x: -330, y: 18, z: 0, heading: Math.PI / 2 }; // on runway, facing east
let state;
function reset(phase = 'title') {
  state = {
    phase,                       // title | flying | paused | help | landed | crashed
    helpFrom: 'title',
    plane: {
      ...START, pitch: 0, roll: 0, speed: 0, throttle: 0, vy: 0,
      airborne: false, prevSide: 0,
    },
    score: 0, time: 0, nextRing: 0,
    message: '', messageT: 0, endReason: '',
    best: state ? state.best : 0,
    ringFlash: 0,
  };
}
reset();

const keys = new Set();
let mouseSteer = null;
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');       // cover | rings | city | landing
const testMode = params.has('test');

function say(message, secs = 2.6) {
  state.message = message;
  state.messageT = secs;
}

// ------------------------------------------------------------- physics -----
function step(dt, input) {
  const p = state.plane;
  state.time += dt;

  // Controls -> attitude.
  const rollTarget = input.roll * 1.05;
  p.roll += (rollTarget - p.roll) * Math.min(1, dt * 3.2);
  const pitchRate = input.pitch * 0.85;
  p.pitch = clamp(p.pitch + pitchRate * dt, -0.62, 0.58);
  if (!input.pitch) p.pitch += (0 - p.pitch) * Math.min(1, dt * 0.55);
  p.throttle = clamp(p.throttle + input.throttle * dt * 0.55, 0, 1);

  // Speed: thrust vs drag vs gravity along the flight path.
  const thrust = p.throttle * 26;
  const drag = 0.0048 * p.speed * p.speed + 1.0;
  p.speed = clamp(p.speed + (thrust - drag - Math.sin(p.pitch) * 16) * dt, 0, 82);

  const stallSpeed = 30;
  state.stall = p.airborne && p.speed < stallSpeed && p.pitch > 0.08;
  if (state.stall) p.pitch = clamp(p.pitch - dt * 0.9, -0.62, 0.58); // nose drops

  // Turn rate from bank, scaled by speed.
  if (p.airborne) {
    p.heading += Math.sin(p.roll) * clamp(p.speed / 52, 0.25, 1.5) * 0.62 * dt;
  } else if (p.speed > 4) {
    p.heading += input.roll * 0.22 * dt; // nose-wheel steering on the roll
  }

  const hx = Math.sin(p.heading), hz = -Math.cos(p.heading);
  const groundHere = Math.max(terrainHeight(p.x, p.z), WORLD.waterLevel);
  p.vy = Math.sin(p.pitch) * p.speed - (p.airborne && p.speed < stallSpeed ? (stallSpeed - p.speed) * 0.55 : 0);

  if (!p.airborne) {
    // Ground roll: glued to the strip until rotation speed + pitch.
    p.y = groundHere;
    p.vy = 0;
    if (p.speed > 38 && p.pitch > 0.07) {
      p.airborne = true;
      p.vy = Math.sin(p.pitch) * p.speed * 0.7;
      p.y = groundHere + 3;
      say('AIRBORNE — HEAD FOR RING 1', 3);
      beep(520, 0.14); beep(780, 0.18, 'sine', 0.12, 0.12);
    }
  }
  p.x += hx * p.speed * Math.cos(p.pitch) * dt;
  p.z += hz * p.speed * Math.cos(p.pitch) * dt;
  if (p.airborne) p.y += p.vy * dt;
  p.y = Math.min(p.y, 980);
  // Soft world edge: nudge the nose back toward the valley.
  const edge = WORLD.size * 0.62;
  if (Math.abs(p.x) > edge || Math.abs(p.z) > edge) {
    const home = Math.atan2(-p.x, p.z);
    let rel = home - p.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    p.heading += clamp(rel, -1, 1) * dt * 0.5;
    if (state.messageT <= 0) say('TURN BACK — LEAVING THE VALLEY', 2);
  }

  checkRing(dt);
  checkGround(groundHere);
  if (state.messageT > 0) state.messageT -= dt;
  if (engineOsc && audio) {
    engineOsc.frequency.value = 52 + p.throttle * 88 + p.speed * 0.22;
    engineGain.gain.value = muted || state.phase !== 'flying' ? 0 : 0.018 + p.throttle * 0.035;
  }
}

function checkRing() {
  const p = state.plane;
  if (state.nextRing >= RINGS.length || !p.airborne) return;
  const ring = RINGS[state.nextRing];
  const side = (p.x - ring.x) * ring.nx + (p.z - ring.z) * ring.nz;
  const crossed = p.prevSide < 0 && side >= 0;
  p.prevSide = side;
  if (!crossed) return;
  const lateral = Math.abs((p.x - ring.x) * -ring.nz + (p.z - ring.z) * ring.nx);
  const vertical = Math.abs(p.y - ring.y);
  const miss = Math.hypot(lateral, vertical);
  if (miss <= ring.r) {
    const centreBonus = Math.round(400 * (1 - miss / ring.r));
    const gained = 1000 + centreBonus;
    state.score += gained;
    state.nextRing += 1;
    state.plane.prevSide = -1;
    if (state.nextRing >= RINGS.length) {
      say(`ALL RINGS CLEAR +${gained} — LAND ON THE RUNWAY`, 4);
      beep(660, 0.16); beep(880, 0.16, 'sine', 0.12, 0.14); beep(1320, 0.3, 'sine', 0.12, 0.28);
    } else {
      say(`RING ${state.nextRing} CLEAR +${gained}${centreBonus > 300 ? ' · DEAD CENTRE!' : ''}`, 2.8);
      beep(880, 0.15); beep(1174, 0.22, 'sine', 0.12, 0.11);
    }
  } else if (miss <= ring.r * 1.9) {
    say('SO CLOSE — MISSED THE RING, LOOP BACK', 2.6);
    beep(220, 0.25, 'triangle', 0.14);
    p.prevSide = -1; // allow another attempt from the front
  }
}

function checkGround(groundHere) {
  const p = state.plane;
  if (!p.airborne || state.phase !== 'flying') return;
  const ground = Math.max(terrainHeight(p.x, p.z), WORLD.waterLevel);
  if (p.y > ground + 2.2 || p.vy > 1.2) return; // climbing away is not a crash
  const gentle = p.vy > -7.5 && Math.abs(p.roll) < 0.34 && p.speed < 74;
  if (onRunway(p.x, p.z, 18) && gentle) { // forgiving arcade touchdown zone
    p.y = ground;
    p.airborne = false;
    if (state.nextRing >= RINGS.length) {
      const timeBonus = Math.max(0, 3600 - Math.round(state.time) * 9);
      const softBonus = Math.round(600 * clamp(1 + p.vy / 7.5, 0, 1));
      state.score += 1500 + timeBonus + softBonus;
      state.phase = 'landed';
      state.endReason = `Textbook landing. Time bonus +${timeBonus}, soft touchdown +${softBonus}.`;
      state.best = Math.max(state.best, state.score);
      beep(523, 0.2); beep(659, 0.2, 'sine', 0.12, 0.16); beep(784, 0.2, 'sine', 0.12, 0.32); beep(1046, 0.45, 'sine', 0.13, 0.48);
    } else {
      say('TOUCHDOWN — BUT RINGS REMAIN. THROTTLE UP AND GO AGAIN', 3.4);
      beep(392, 0.2, 'triangle');
    }
  } else if (onRunway(p.x, p.z, 18) && p.vy > -13 && Math.abs(p.roll) < 0.6) {
    // Firm arrival: bounce back into the air, pride dented.
    p.y = ground + 6;
    p.pitch = Math.max(p.pitch, 0.12);
    state.score = Math.max(0, state.score - 250);
    say('HEAVY BOUNCE −250 — GO AROUND', 2.6);
    beep(140, 0.3, 'triangle', 0.18);
  } else {
    state.phase = 'crashed';
    state.endReason = ground <= WORLD.waterLevel + 0.5
      ? 'Ditched in the lake. The valley keeps the plane; you keep the lesson.'
      : onRunway(p.x, p.z)
        ? 'Came in too hot and too steep for the strip.'
        : 'Flew into the terrain. Altitude is life — spend it slowly.';
    state.best = Math.max(state.best, state.score);
    beep(98, 0.7, 'sawtooth', 0.16);
    if (engineGain) engineGain.gain.value = 0;
  }
}

// -------------------------------------------------------------- autopilot --
// Used by the screenshot poses and the headless self-test: steer toward a
// target point with the same control limits a player has.
function autopilot(target) {
  const p = state.plane;
  const bearing = Math.atan2(target.x - p.x, -(target.z - p.z));
  let rel = bearing - p.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const dist = Math.hypot(target.x - p.x, target.z - p.z);
  const wantPitch = clamp(Math.atan2(target.y - p.y, Math.max(dist, 60)), -0.4, 0.42);
  return {
    roll: clamp(rel * 3.1, -1, 1),
    pitch: clamp((wantPitch - p.pitch) * 2.4, -1, 1),
    throttle: p.speed < 61 && p.throttle < 0.88 ? 1 : p.speed > 68 ? -1 : 0,
  };
}

function playerInput() {
  const input = { roll: 0, pitch: 0, throttle: 0 };
  if (keys.has('arrowleft') || keys.has('a')) input.roll -= 1;
  if (keys.has('arrowright') || keys.has('d')) input.roll += 1;
  if (keys.has('arrowup') || keys.has('w')) input.pitch += 1;
  if (keys.has('arrowdown') || keys.has('s')) input.pitch -= 1;
  if (keys.has('shift')) input.throttle += 1;
  if (keys.has('control')) input.throttle -= 1;
  if (mouseSteer) {
    input.roll = clamp(mouseSteer.dx / 160, -1, 1);
    input.pitch = clamp(-mouseSteer.dy / 160, -1, 1);
  }
  return input;
}

// ----------------------------------------------------------------- poses ---
// Deterministic scenes for screenshots: place the plane, then let the
// autopilot fly it for a fixed number of simulated seconds.
function pose(name) {
  reset('flying');
  const p = state.plane;
  const place = (x, y, z, heading, speed, nextRing, score, time) => {
    Object.assign(p, { x, y, z, heading, speed, throttle: 0.85, airborne: true, pitch: 0.02, roll: 0.18, prevSide: -1 });
    state.nextRing = nextRing;
    state.score = score;
    state.time = time;
  };
  if (name === 'cover') {
    // Banking over the lake toward ring 2, ridge and city in frame.
    place(-920, 185, 430, Math.atan2(-500, -550), 62, 1, 1380, 74);
  } else if (name === 'rings') {
    place(-330, 155, 150, Math.atan2(-450, -270), 60, 0, 0, 38);
  } else if (name === 'city') {
    place(1120, 215, 420, Math.atan2(210, 680), 63, 5, 6420, 196);
  } else if (name === 'landing') {
    place(-980, 120, -40, Math.PI / 2, 52, 8, 10450, 312);
    p.throttle = 0.42;
    p.pitch = -0.05;
  } else {
    place(-330, 155, 150, Math.atan2(-450, -270), 60, 0, 0, 38);
  }
  state.message = '';
  state.messageT = 0;
  const target = state.nextRing < RINGS.length
    ? RINGS[state.nextRing]
    : { x: 0, y: 46, z: 0 };
  for (let i = 0; i < 90; i++) step(1 / 30, autopilot(target)); // 3 s of flight
  state.message = '';
  state.messageT = 0;
}

// -------------------------------------------------------------- self-test --
function selfTest() {
  const results = [];
  reset('flying');
  // Take off: full throttle, rotate at speed.
  let input = { roll: 0, pitch: 0, throttle: 1 };
  for (let i = 0; i < 60 * 30 && !state.plane.airborne; i++) {
    if (state.plane.speed > 40) input.pitch = 1;
    step(1 / 60, input);
  }
  results.push(['takeoff', state.plane.airborne]);
  // Fly the whole course on autopilot.
  let guard = 0;
  while (state.nextRing < RINGS.length && state.phase === 'flying' && guard++ < 60 * 420) {
    step(1 / 60, autopilot(RINGS[state.nextRing]));
  }
  results.push(['rings', state.nextRing === RINGS.length]);
  // Return and land: aim at a point on final approach, then the strip.
  guard = 0;
  let leg = 0;
  const legs = [
    { x: -1150, y: 135, z: 0, r: 300 },
    { x: -480, y: 66, z: 0, r: 220 },
    { x: 340, y: 19, z: 0, r: 0 },
  ];
  while (state.phase === 'flying' && guard++ < 60 * 300) {
    const p = state.plane;
    if (leg < 2 && Math.hypot(p.x - legs[leg].x, p.z - legs[leg].z) < legs[leg].r) leg++;
    const target = leg === 2
      ? { x: 340, y: 19, z: clamp(-p.z * 0.8, -80, 80) }
      : legs[leg];
    const inp = autopilot(target);
    inp.throttle = p.speed > 52 ? -1 : p.throttle < 0.38 ? 1 : 0;
    if (leg === 2) inp.pitch = clamp(inp.pitch, -0.55, 0.4);
    step(1 / 60, inp);
    if (!state.plane.airborne && state.phase === 'flying') break;
  }
  results.push(['landing', state.phase === 'landed']);
  results.push(['score', state.score > 8000]);
  const ok = results.every(([, v]) => v);
  const endInfo = `phase=${state.phase} pos=${Math.round(state.plane.x)},${Math.round(state.plane.y)},${Math.round(state.plane.z)} spd=${Math.round(state.plane.speed)} vy=${state.plane.vy.toFixed(1)}`;
  document.title = `AERION-TEST ${ok ? 'PASS' : 'FAIL'} ${results.map(([k, v]) => `${k}=${v}`).join(' ')} score=${state.score} time=${Math.round(state.time)} ${endInfo}`;
  window.__aerionTest = { ok, results, score: state.score, phase: state.phase };
  pose('cover'); // leave a handsome frame behind the result
}

// ------------------------------------------------------------------ loop ---
let last = performance.now();
let clock = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  clock += dt;
  if (state.phase === 'flying') {
    if (shotMode) {
      const target = state.nextRing < RINGS.length ? RINGS[state.nextRing] : { x: 0, y: 46, z: 0 };
      step(dt, autopilot(target));
    } else {
      step(dt, playerInput());
    }
  }
  renderWorld(ctx, W, H, state.plane, state.nextRing, clock);
  if (state.phase !== 'title') drawHUD(ctx, W, H, state);
  if (state.phase === 'title') drawTitle(ctx, W, H, state.best);
  if (state.phase === 'help') drawHelp(ctx, W, H);
  if (state.phase === 'paused') drawPause(ctx, W, H);
  if (state.phase === 'landed' || state.phase === 'crashed') drawEnd(ctx, W, H, state);
}

function startFlight() {
  initAudio();
  if (audio && audio.state === 'suspended') audio.resume();
  reset('flying');
  say('FULL THROTTLE (SHIFT) — ROTATE AT 160 KM/H', 4);
}

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  if (k === 'enter' && state.phase === 'title') startFlight();
  else if (k === 'r' && state.phase !== 'title') startFlight();
  else if (k === 'p' || k === 'escape') {
    if (state.phase === 'flying') state.phase = 'paused';
    else if (state.phase === 'paused' || state.phase === 'help') state.phase = state.helpFrom === 'help' ? 'flying' : state.phase === 'help' ? state.helpFrom : 'flying';
  } else if (k === 'h') {
    if (state.phase === 'help') state.phase = state.helpFrom;
    else if (['flying', 'paused', 'title'].includes(state.phase)) {
      state.helpFrom = state.phase === 'paused' ? 'flying' : state.phase;
      state.phase = 'help';
    }
  } else if (k === 'm') {
    muted = !muted;
    if (state.phase === 'flying') say(muted ? 'SOUND OFF' : 'SOUND ON', 1.4);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) / rect.width * W;
  const y = (e.clientY - rect.top) / rect.height * H;
  if (state.phase === 'title' && x > W / 2 - 160 && x < W / 2 + 160 && y > H / 2 + 140 && y < H / 2 + 220) {
    startFlight();
    return;
  }
  if ((state.phase === 'landed' || state.phase === 'crashed')
    && x > W / 2 - 160 && x < W / 2 + 160 && y > H / 2 + 110 && y < H / 2 + 190) {
    startFlight();
    return;
  }
  mouseSteer = { x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 };
});
window.addEventListener('pointermove', (e) => {
  if (mouseSteer) {
    mouseSteer.dx = e.clientX - mouseSteer.x0;
    mouseSteer.dy = e.clientY - mouseSteer.y0;
  }
});
window.addEventListener('pointerup', () => { mouseSteer = null; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  state.plane.throttle = clamp(state.plane.throttle - Math.sign(e.deltaY) * 0.08, 0, 1);
}, { passive: false });

if (testMode) selfTest();
else if (shotMode) pose(shotMode);
else {
  // Title backdrop: a gentle autopilot circuit so the valley is alive.
  pose('cover');
  state.phase = 'title';
  state.score = 0;
  state.nextRing = 1;
}
requestAnimationFrame(frame);
window.__aerion = { get state() { return state; }, step, autopilot, pose, RINGS };
