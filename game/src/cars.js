// cars.js — the three cars and how a car moves. One job: car identity
// (stats + silhouette) and arcade handling: acceleration, braking,
// steering, drift and off-track drag.

import { nearestOnTrack, ROAD_HALF, TRACK_LENGTH_PX } from './track.js';

// Top speed is in world px/s; 1 px ≈ 0.62 m on this circuit, so
// 620 px/s reads as ~230 km/h on the HUD.
export const CAR_MODELS = [
  {
    id: 'comet',
    name: 'COMET GT',
    tag: 'Balanced',
    color: '#e8442e', dark: '#8f1d10', accent: '#ffd23e',
    topSpeed: 640, accel: 430, brake: 760, grip: 5.2, steer: 2.55,
    body: 'coupe', // sleek coupe silhouette
    desc: 'Balanced and forgiving.',
  },
  {
    id: 'falcon',
    name: 'FALCON RS',
    tag: 'Top speed',
    color: '#2e7de8', dark: '#123a75', accent: '#ffffff',
    topSpeed: 730, accel: 360, brake: 700, grip: 4.1, steer: 2.35,
    body: 'formula', // long nose, big rear wing
    desc: 'Fastest, but loose in corners.',
  },
  {
    id: 'sprite',
    name: 'SPRITE R',
    tag: 'Quick off the line',
    color: '#37b24d', dark: '#145c22', accent: '#ffe066',
    topSpeed: 560, accel: 560, brake: 820, grip: 6.4, steer: 2.85,
    body: 'hatch', // short compact hatch
    desc: 'Quick out of slow corners.',
  },
];

export function carModel(id) {
  return CAR_MODELS.find((m) => m.id === id) ?? CAR_MODELS[0];
}

/** A fresh car state, placed on the grid. `slot` is the grid position (0 = front). */
export function makeCar(model, slot, trackIndex) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const back = 46 + row * 52; // metres behind the line, in px
  const side = col === 0 ? -34 : 34;
  const ahead = trackIndex - Math.round(back / (TRACK_LENGTH_PX / 630));
  return {
    model,
    x: 0, y: 0, angle: 0,
    speed: 0,           // forward speed, px/s
    slide: 0,           // lateral slide velocity, px/s (drift)
    steerVis: 0,        // smoothed visual steering angle
    trackIndex: ahead,
    lap: 1,
    lapStart: 0,        // race time when this lap began
    lapTimes: [],
    bestLap: null,
    totalTime: null,
    finished: false,
    passedHalfway: false,
    offTrack: false,
    drifting: false,
    scrape: false,      // scraping the road edge
    gridSlot: slot,
    gridBack: back,
    gridSide: side,
    progress: 0,        // lap * length + s, for positions
  };
}

/** Place a car on its grid slot (called once at race setup). */
export function placeOnGrid(car, trackPointAt) {
  const p = trackPointAt(car.trackIndex, car.gridSide);
  car.x = p.x;
  car.y = p.y;
  car.angle = p.angle;
}

/**
 * One physics step for a driven car.
 * input: { throttle 0..1, brake 0..1, steer -1..1 }.
 * Returns nothing; mutates the car. dt in seconds.
 */
export function stepCar(car, input, dt) {
  const m = car.model;
  const near = nearestOnTrack(car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.offTrack = near.dist > ROAD_HALF - 4;
  car.scrape = !car.offTrack && near.dist > ROAD_HALF - 26;

  // --- longitudinal ---
  if (input.throttle > 0) {
    // Engine pull fades as top speed approaches.
    const pull = 1 - Math.max(0, car.speed) / m.topSpeed;
    car.speed += m.accel * pull * input.throttle * dt;
  }
  if (input.brake > 0) {
    if (car.speed > 8) car.speed -= m.brake * input.brake * dt;
    else car.speed -= 260 * input.brake * dt; // reverse, capped below
    if (car.speed < -140) car.speed = -140;
  }
  // Rolling drag + a little extra at the very top end.
  car.speed -= car.speed * 0.22 * dt;
  if (car.offTrack) car.speed -= car.speed * 3.0 * dt; // gravel traps speed hard
  if (car.speed < 0 && input.throttle <= 0 && input.brake <= 0) {
    car.speed += 120 * dt; // roll to a stop, never creep backwards
    if (car.speed > 0) car.speed = 0;
  }

  // --- steering: quick at low speed, calmer flat-out ---
  const speedFactor = 1 / (1 + Math.abs(car.speed) * 0.0016);
  const steerRate = m.steer * speedFactor;
  const targetSteer = input.steer * steerRate;
  const maxTurn = 2.6; // rad/s at full lock, low speed
  const turn = targetSteer * maxTurn * Math.sign(car.speed || 1);
  car.angle += turn * dt * (car.speed >= 0 ? 1 : -1);
  car.steerVis += (input.steer - car.steerVis) * Math.min(1, dt * 10);

  // --- drift: hard steering at speed breaks the rear loose ---
  const wantDrift = Math.abs(input.steer) > 0.72 && Math.abs(car.speed) > 330;
  const grip = car.offTrack ? m.grip * 0.45 : m.grip;
  const driftTarget = wantDrift ? input.steer * Math.abs(car.speed) * 0.34 : 0;
  const slideRate = wantDrift ? 2.6 : grip;
  car.slide += (driftTarget - car.slide) * Math.min(1, slideRate * dt);
  car.drifting = wantDrift && Math.abs(car.slide) > 60;

  // --- integrate ---
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const sideX = -forwardY;
  const sideY = forwardX;
  car.x += (forwardX * car.speed + sideX * car.slide) * dt;
  car.y += (forwardY * car.speed + sideY * car.slide) * dt;

  // Keep the car inside the world; the road edge is the real limit.
  car.x = Math.max(30, Math.min(2570, car.x));
  car.y = Math.max(30, Math.min(1670, car.y));
}

/** Speed in km/h for the HUD (calibrated so top speed reads ~230 km/h). */
export function speedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.32);
}
