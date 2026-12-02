// opponents.js — the AI drivers and the race order. One job: make three
// rivals that race the line, brake for corners, and stay close to the
// player for a whole race (rubber-banding), plus work out who is where.

import { pointAt, curvatureAt, nearestOnTrack, progressOf, TRACK_LENGTH_PX, ROAD_HALF } from './track.js';
import { makeCar, stepCar } from './cars.js';

export const AI_NAMES = ['VEX', 'NOVA', 'JUNO'];
export const AI_COLORS = ['#f08c1e', '#9b5de5', '#e8e8e8'];

function makeAiDriver(model, name, color) {
  return {
    name,
    color,
    // Each driver has a preferred line offset and a touch of aggression.
    lane: (Math.random() * 2 - 1) * 26,
    aggression: 0.92 + Math.random() * 0.16,
    wobble: Math.random() * Math.PI * 2,
  };
}

/** Build the three AI cars, placed on the grid behind the player. */
export function makeOpponents(playerModelId) {
  const models = [
    { id: 'comet', color: '#f08c1e' },
    { id: 'falcon', color: '#9b5de5' },
    { id: 'sprite', color: '#e8e8e8' },
  ];
  return models.map((m, i) => {
    const model = {
      id: m.id,
      name: 'AI',
      color: m.color,
      dark: '#333333',
      accent: '#ffffff',
      topSpeed: 0, accel: 0, brake: 0, grip: 0, steer: 0,
      body: m.id === 'falcon' ? 'formula' : m.id === 'sprite' ? 'hatch' : 'coupe',
    };
    // AI cars use the same stat blocks as the player cars.
    const base = { comet: [640, 430, 760, 5.2, 2.55], falcon: [730, 360, 700, 4.1, 2.35], sprite: [560, 560, 820, 6.4, 2.85] }[m.id];
    [model.topSpeed, model.accel, model.brake, model.grip, model.steer] = base;
    const car = makeCar(model, i + 1, 0);
    car.driver = makeAiDriver(model, AI_NAMES[i], m.color);
    car.name = AI_NAMES[i];
    return car;
  });
}

/**
 * Drive one AI car for a step. It steers at a look-ahead point on its
 * racing line, brakes for the corner ahead, and rubber-bands: it gains
 * pace when it trails the player and eases off when it leads, so the
 * field stays close for the whole race instead of spreading out.
 */
export function stepOpponent(car, playerProgress, dt, raceTime) {
  const d = car.driver;
  // Look ahead further the faster the car goes.
  const lookAhead = 26 + Math.abs(car.speed) * 0.055;
  const lane = d.lane + Math.sin(raceTime * 0.7 + d.wobble) * 8;
  const target = pointAt(car.trackIndex + lookAhead, lane);

  // Steering: angle to the look-ahead point.
  const dx = target.x - car.x;
  const dy = target.y - car.y;
  const want = Math.atan2(dy, dx);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Corner speed: sample the bend ahead and brake early for it.
  const bend = Math.abs(curvatureAt(car.trackIndex, 46));
  let cornerSpeed = 660;
  if (bend > 0.25) cornerSpeed = 470;
  if (bend > 0.55) cornerSpeed = 330;
  if (bend > 0.9) cornerSpeed = 235; // the hairpin
  const targetSpeed = Math.min(car.model.topSpeed, cornerSpeed) * d.aggression;

  // Rubber-band against the player, in race-progress px.
  const gap = playerProgress - car.progress;
  const band = Math.max(-0.16, Math.min(0.2, gap * 0.00012));
  const bandedSpeed = targetSpeed * (1 + band);

  const input = { throttle: 0, brake: 0, steer };
  if (car.speed < bandedSpeed) input.throttle = 1;
  else if (car.speed > bandedSpeed + 26) input.brake = 0.85;
  else input.throttle = 0.25;

  // AI cars drift less: they lift instead of sliding.
  if (Math.abs(steer) > 0.85 && car.speed > 420) input.throttle = 0.35;

  stepCar(car, input, dt);

  // Keep AI cars on the road: if they run wide, steer them back hard.
  const near = nearestOnTrack(car.x, car.y, car.trackIndex);
  if (near.dist > ROAD_HALF - 10) {
    const back = pointAt(car.trackIndex + 14, 0);
    const bx = back.x - car.x;
    const by = back.y - car.y;
    const bWant = Math.atan2(by, bx);
    let bDiff = bWant - car.angle;
    while (bDiff > Math.PI) bDiff -= 2 * Math.PI;
    while (bDiff < -Math.PI) bDiff += 2 * Math.PI;
    car.angle += Math.max(-1, Math.min(1, bDiff * 2.2)) * 1.4 * dt;
  }
}

/** Update a car's race progress (lap * length + distance along the lap). */
export function updateProgress(car) {
  const s = progressOf(car.trackIndex);
  let p = (car.lap - 1) * TRACK_LENGTH_PX + s;
  // A car still on the grid sits just behind the line (s near the end of
  // the lap); count that as negative progress so it does not rank ahead
  // of a car that has already crossed the line.
  if (car.lap === 1 && s > TRACK_LENGTH_PX / 2) p -= TRACK_LENGTH_PX;
  car.progress = p;
}

/**
 * Race order, best first, from progress. Returns an array of
 * { car, position } in running order.
 */
export function raceOrder(cars) {
  const sorted = [...cars].sort((a, b) => b.progress - a.progress);
  return sorted.map((car, i) => ({ car, position: i + 1 }));
}

/** Position of one car (1-based) among the given cars. */
export function positionOf(car, cars) {
  return raceOrder(cars).find((r) => r.car === car).position;
}
