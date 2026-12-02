// game.js — race state, laps, timing and the main loop. One job: own the
// state machine (menu → countdown → racing → results), run the cars,
// count laps, spawn the effects, and drive the camera.

import { TRACK_NAME, LAPS, pointAt, nearestOnTrack, HALFWAY_INDEX, CENTRELINE, TRACK_LENGTH_PX, progressOf } from './track.js';
import { CAR_MODELS, carModel, makeCar, placeOnGrid, stepCar } from './cars.js';
import { makeOpponents, stepOpponent, updateProgress, raceOrder, positionOf } from './opponents.js';
import { renderer } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();
const params = new URLSearchParams(location.search);

const W = renderer.W;
const H = renderer.H;

// --- race state ---
let screen = 'menu'; // menu | countdown | racing | finished
let selectedCar = 0;
let player = null;
let opponents = [];
let allCars = [];
let raceTime = 0;
let countdownT = 0;
let countdownStep = -1;
let goFlash = 0;
let finalLapShown = false;
let finalLapT = 0;
let finishT = 0;
let results = null;
let menuRects = null;

// Camera: follows the player, zooms out with speed, shakes off-track.
const camera = { x: 1300, y: 850, zoom: 0.62, shake: 0 };
// Effects.
let skidMarks = [];
let particles = [];
let autoDrive = params.get('autodrive') === '1';

function setupRace(modelId) {
  const model = carModel(modelId);
  player = makeCar(model, 0, 0);
  opponents = makeOpponents(modelId);
  allCars = [player, ...opponents];
  for (const car of allCars) placeOnGrid(car, pointAt);
  for (const car of allCars) {
    car.trackIndex = nearestOnTrack(car.x, car.y, car.trackIndex).index;
    car.lap = 1;
    car.lapStart = 0;
    car.lapTimes = [];
    car.bestLap = null;
    car.totalTime = null;
    car.finished = false;
    car.passedHalfway = false;
    updateProgress(car);
  }
  raceTime = 0;
  countdownT = 0;
  countdownStep = -1;
  goFlash = 0;
  finalLapShown = false;
  finalLapT = 0;
  finishT = 0;
  results = null;
  skidMarks = [];
  particles = [];
  // Snap the camera to the grid so the countdown frames the cars.
  camera.x = player.x;
  camera.y = player.y;
  camera.zoom = 0.66;
  screen = 'countdown';
  audio.unlock();
  input.flush();
}

function startCountdownStep() {
  // 3 lights, 0.75 s apart, then GO.
  countdownT += 1 / 60;
  const step = Math.floor(countdownT / 0.75);
  if (step !== countdownStep) {
    countdownStep = step;
    if (step < 3) audio.countBeep(false);
    else {
      audio.countBeep(true);
      screen = 'racing';
      goFlash = 1.1;
    }
  }
}

function crossStartLine(car, prevIndex) {
  // The start line is centreline index 0: crossing means the index
  // wrapped from near the end back to near the start.
  const n = CENTRELINE.length;
  return prevIndex > n * 0.85 && car.trackIndex < n * 0.15;
}

function stepRace(dt) {
  raceTime += dt;
  const prevIndex = player.trackIndex;

  // Player: autopilot when ?autodrive=1 (used for screenshots), else keys.
  const drive = autoDrive ? autoPilot(player) : input.drive();
  stepCar(player, drive, dt);
  for (const ai of opponents) stepOpponent(ai, player.progress, dt, raceTime);

  // Lap + checkpoint logic, for every car.
  for (const car of allCars) {
    if (!car.passedHalfway && Math.abs(car.trackIndex - HALFWAY_INDEX) < 24) {
      car.passedHalfway = true;
    }
    if (crossStartLine(car, car === player ? prevIndex : car.prevIndex ?? car.trackIndex)) {
      if (car.passedHalfway && !car.finished) {
        const lapTime = raceTime - car.lapStart;
        car.lapTimes.push(lapTime);
        if (car.bestLap == null || lapTime < car.bestLap) car.bestLap = lapTime;
        car.lapStart = raceTime;
        car.passedHalfway = false;
        car.lap += 1;
        if (car === player && car.lap === LAPS) { finalLapShown = true; finalLapT = 3; }
        if (car.lap > LAPS) {
          car.finished = true;
          car.totalTime = raceTime;
          if (car === player) finishRace();
        }
      }
    }
    car.prevIndex = car.trackIndex;
    updateProgress(car);
  }

  spawnEffects(dt);
  updateCamera(dt);
  audio.update(
    Math.min(1, Math.abs(player.speed) / 730),
    player.drifting, player.offTrack, screen === 'racing',
  );
  if (goFlash > 0) goFlash -= dt;
  if (finalLapT > 0) finalLapT -= dt;
}

function finishRace() {
  screen = 'finished';
  finishT = 0;
  audio.finishFanfare();
  // Any rival still running gets an estimated finish (they were close).
  for (const ai of opponents) {
    if (!ai.finished) {
      const remaining = Math.max(0, (LAPS - ai.lap + 1) * TRACK_LENGTH_PX - progressOf(ai.trackIndex));
      const estSpeed = 480;
      ai.totalTime = raceTime + remaining / estSpeed + Math.random() * 2;
      ai.finished = true;
    }
  }
  const order = raceOrder(allCars);
  results = order.map(({ car }) => ({
    car,
    name: car === player ? 'YOU' : car.name,
    total: car.totalTime,
  }));
}

function autoPilot(car) {
  // The same line-following the AI uses, so screenshots show the car
  // actually racing instead of parked.
  const lookAhead = 26 + Math.abs(car.speed) * 0.055;
  const target = pointAt(car.trackIndex + lookAhead, 0);
  const dx = target.x - car.x;
  const dy = target.y - car.y;
  const want = Math.atan2(dy, dx);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  const bend = Math.abs((() => {
    const i = car.trackIndex;
    const a = CENTRELINE[(i - 6 + CENTRELINE.length) % CENTRELINE.length];
    const b = CENTRELINE[(i + 6) % CENTRELINE.length];
    let d = Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  })());
  let targetSpeed = 640;
  if (bend > 0.25) targetSpeed = 470;
  if (bend > 0.55) targetSpeed = 330;
  if (bend > 0.9) targetSpeed = 235;
  return {
    throttle: car.speed < targetSpeed ? 1 : 0.2,
    brake: car.speed > targetSpeed + 30 ? 0.85 : 0,
    steer,
  };
}

function spawnEffects(dt) {
  // Tyre smoke + skid marks while drifting; dust off-track; sparks on the edge.
  for (const car of allCars) {
    const rearX = car.x - Math.cos(car.angle) * 16;
    const rearY = car.y - Math.sin(car.angle) * 16;
    if (car.drifting) {
      for (const side of [-1, 1]) {
        const wx = rearX + Math.cos(car.angle + Math.PI / 2) * side * 10;
        const wy = rearY + Math.sin(car.angle + Math.PI / 2) * side * 10;
        particles.push({ kind: 'smoke', x: wx, y: wy, size: 7 + Math.random() * 6, life: 1, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30 });
        skidMarks.push({ x1: wx, y1: wy, x2: wx - Math.cos(car.angle) * car.speed * dt * 1.4, y2: wy - Math.sin(car.angle) * car.speed * dt * 1.4, life: 1 });
      }
    }
    if (car.offTrack && Math.abs(car.speed) > 120) {
      particles.push({ kind: 'dust', x: rearX, y: rearY, size: 5 + Math.random() * 5, life: 1, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40 });
    }
    if (car.scrape && Math.abs(car.speed) > 200 && Math.random() < 0.5) {
      const side = car.trackIndex % 2 === 0 ? 1 : -1;
      particles.push({
        kind: 'spark',
        x: car.x + Math.cos(car.angle + Math.PI / 2) * side * 22,
        y: car.y + Math.sin(car.angle + Math.PI / 2) * side * 22,
        size: 3, life: 1,
        vx: (Math.random() - 0.5) * 160, vy: (Math.random() - 0.5) * 160,
      });
    }
  }
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt * (p.kind === 'smoke' ? 1.4 : 2.2);
  }
  particles = particles.filter((p) => p.life > 0);
  for (const m of skidMarks) m.life -= dt * 0.06;
  skidMarks = skidMarks.filter((m) => m.life > 0.15);
  if (skidMarks.length > 500) skidMarks.splice(0, skidMarks.length - 500);
  if (particles.length > 400) particles.splice(0, particles.length - 400);
}

function updateCamera(dt) {
  // Zoom out as speed rises so the road ahead stays visible.
  const speedRatio = Math.min(1, Math.abs(player.speed) / 730);
  const targetZoom = 0.66 - speedRatio * 0.16;
  camera.zoom += (targetZoom - camera.zoom) * Math.min(1, dt * 3);
  const ahead = 130 + speedRatio * 150;
  const tx = player.x + Math.cos(player.angle) * ahead;
  const ty = player.y + Math.sin(player.angle) * ahead;
  camera.x += (tx - camera.x) * Math.min(1, dt * 5);
  camera.y += (ty - camera.y) * Math.min(1, dt * 5);
  const shakeTarget = player.offTrack && Math.abs(player.speed) > 150 ? 5 : speedRatio > 0.85 ? 2 : 0;
  camera.shake += (shakeTarget - camera.shake) * Math.min(1, dt * 6);
}

// --- drawing ---
function draw() {
  ctx.clearRect(0, 0, W, H);
  if (screen === 'menu') {
    drawWorld(0.5, 1300, 850, 0); // a slow look at the whole circuit
    menuRects = renderer.drawMenu(ctx, CAR_MODELS, selectedCar, input.mouse());
    return;
  }
  const shakeX = camera.shake ? (Math.random() - 0.5) * camera.shake : 0;
  const shakeY = camera.shake ? (Math.random() - 0.5) * camera.shake : 0;
  drawWorld(camera.zoom, camera.x + shakeX, camera.y + shakeY, Math.min(1, Math.abs(player.speed) / 730));
  if (screen === 'countdown') {
    renderer.drawCountdown(ctx, 'count', 3 - countdownStep);
  } else if (screen === 'racing') {
    if (goFlash > 0) renderer.drawCountdown(ctx, 'go', 0);
    else if (finalLapT > 0) {
      renderer.drawCentreMessage(ctx, 'FINAL LAP', 'One more tour of Ember Loop');
    }
  } else if (screen === 'finished') {
    renderer.drawResults(ctx, { player, position: positionOf(player, allCars), results });
  }
}

function drawWorld(zoom, cx, cy, speedRatio) {
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);
  renderer.drawTrack(ctx);
  renderer.drawSkidMarks(ctx, skidMarks);
  // Opponents first, player on top.
  for (const ai of opponents) renderer.drawCar(ctx, ai);
  if (player) renderer.drawCar(ctx, player);
  renderer.drawParticles(ctx, particles);
  ctx.restore();
  renderer.drawSpeedLines(ctx, speedRatio);
  if (screen === 'racing' || screen === 'countdown' || screen === 'finished') {
    renderer.drawHud(ctx, {
      player,
      position: positionOf(player, allCars),
      time: raceTime,
      allCars,
    });
  }
}

// --- menu interaction ---
function stepMenu() {
  const mouse = input.mouse();
  if (input.wasPressed('ArrowLeft')) selectedCar = (selectedCar + 2) % 3;
  if (input.wasPressed('ArrowRight')) selectedCar = (selectedCar + 1) % 3;
  if (input.wasPressed('Enter') || input.wasPressed('Space')) {
    setupRace(CAR_MODELS[selectedCar].id);
    return;
  }
  if (input.wasClicked() && menuRects) {
    menuRects.cardRects.forEach((r, i) => {
      if (mouse.x >= r.x && mouse.x <= r.x + r.w && mouse.y >= r.y && mouse.y <= r.y + r.h) {
        selectedCar = i;
      }
    });
    const b = menuRects.raceButton;
    if (mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h) {
      setupRace(CAR_MODELS[selectedCar].id);
    }
  }
}

// --- main loop ---
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  try {
    stepFrame(dt);
  } catch (err) {
    // One bad frame must never freeze the game: log it and keep going.
    console.error('frame error', err);
  }
  draw();
  requestAnimationFrame(frame);
}

function stepFrame(dt) {
  if (input.wasPressed('KeyM')) {
    const muted = audio.toggleMute();
    void muted;
  }
  if (input.wasPressed('Escape') && screen !== 'menu') {
    screen = 'menu';
    input.flush();
  }
  if (input.wasPressed('KeyR') && (screen === 'racing' || screen === 'finished')) {
    setupRace(CAR_MODELS[selectedCar].id);
  }
  if (screen === 'menu') stepMenu();
  else if (screen === 'countdown') startCountdownStep();
  else if (screen === 'racing') stepRace(dt);
  else if (screen === 'finished') {
    finishT += dt;
    if ((input.wasPressed('Enter') || input.wasPressed('Space') || input.wasClicked()) && finishT > 0.8) {
      screen = 'menu';
      input.flush();
    }
  }
}

// --- screenshot staging (?shot=countdown|race|corner|finish) ---
// These set the game up in a real state of its own code so a headless
// capture shows the game as it plays; the game is fully playable
// without any parameter.
function stageShot(kind) {
  if (kind === 'countdown') {
    setupRace(CAR_MODELS[1].id);
    countdownT = 0.6; // two lights lit, third about to light
    countdownStep = 0;
  } else if (kind === 'race' || kind === 'corner') {
    autoDrive = true;
    setupRace(CAR_MODELS[0].id);
    screen = 'racing';
    raceTime = 34.6; // two ~17.3 s laps done, halfway through lap 2
    // Place the player mid-race: lap 2, either streaming down the start
    // straight toward the finish gantry (race) or at the hairpin entry
    // (corner), with rivals close.
    const idx = kind === 'corner' ? 480 : 590;
    for (const car of allCars) {
      car.lap = 2;
      car.lapStart = 17.3;
      car.lapTimes = [17.312];
      car.bestLap = 17.312;
      car.passedHalfway = idx > HALFWAY_INDEX;
      // One rival just ahead of the player, two just behind: the cover
      // shows a fight, with the player in 2nd.
      car.trackIndex = idx + (car === player ? 0 : car.gridSlot === 1 ? 14 : -(car.gridSlot * 10));
    }
    for (const car of allCars) {
      const p = pointAt(car.trackIndex, car === player ? 0 : (car.gridSlot - 1.5) * 30);
      car.x = p.x; car.y = p.y; car.angle = p.angle;
      car.speed = kind === 'corner' ? 340 : 560;
      if (car === player && kind === 'corner') {
        // Mid-drift: steering hard, rear sliding, smoke already up.
        car.slide = 150;
        car.drifting = true;
        for (let i = 0; i < 14; i++) {
          particles.push({ kind: 'smoke', x: car.x - Math.cos(car.angle) * (20 + i * 9), y: car.y - Math.sin(car.angle) * (20 + i * 9) + (Math.random() - 0.5) * 14, size: 8 + Math.random() * 8, life: 1.5 - i * 0.03, vx: 0, vy: 0 });
          skidMarks.push({ x1: car.x - Math.cos(car.angle) * (16 + i * 9), y1: car.y - Math.sin(car.angle) * (16 + i * 9) - 10, x2: car.x - Math.cos(car.angle) * (24 + i * 9), y2: car.y - Math.sin(car.angle) * (24 + i * 9) - 10, life: 0.9 });
        }
      }
      updateProgress(car);
    }
    camera.x = player.x;
    camera.y = player.y;
  } else if (kind === 'finish') {
    setupRace(CAR_MODELS[0].id);
    screen = 'racing';
    raceTime = 52.431;
    player.lap = 3;
    player.lapStart = 34.8;
    player.lapTimes = [17.312, 17.480];
    player.bestLap = 17.312;
    player.totalTime = 52.431;
    player.finished = true;
    opponents[0].totalTime = 53.705; opponents[0].finished = true;
    opponents[1].totalTime = 55.002; opponents[1].finished = true;
    opponents[2].totalTime = 57.690; opponents[2].finished = true;
    const order = raceOrder(allCars);
    results = order.map(({ car }) => ({
      car, name: car === player ? 'YOU' : car.name, total: car.totalTime,
    }));
    screen = 'finished';
    finishT = 2;
    for (const car of allCars) {
      const p = pointAt(4 + car.gridSlot * 8, (car.gridSlot - 1.5) * 30);
      car.x = p.x; car.y = p.y; car.angle = p.angle;
      car.speed = 60;
    }
  }
  // Expose state for automated play-testing (headless browser checks).
  window.__ember = {
    screen: () => screen,
    player: () => player && {
      x: player.x, y: player.y, speed: player.speed, lap: player.lap,
      trackIndex: player.trackIndex, finished: player.finished,
      progress: player.progress,
    },
    raceTime: () => raceTime,
    position: () => (player ? positionOf(player, allCars) : 0),
    trackName: TRACK_NAME,
  };
}

const shot = params.get('shot');
if (shot) {
  stageShot(shot);
} else {
  window.__ember = {
    screen: () => screen,
    player: () => player && {
      x: player.x, y: player.y, speed: player.speed, lap: player.lap,
      trackIndex: player.trackIndex, finished: player.finished,
      progress: player.progress,
    },
    raceTime: () => raceTime,
    position: () => (player ? positionOf(player, allCars) : 0),
    trackName: TRACK_NAME,
  };
}

requestAnimationFrame(frame);
