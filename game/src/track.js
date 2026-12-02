// track.js — Ember Loop: the circuit definition, its centreline and the
// geometry queries the cars and the renderer use (nearest point, progress,
// off-track test, start/finish line). One job: know where the road is.

export const TRACK_NAME = 'Ember Loop';
export const TRACK_LENGTH_M = 4120; // displayed lap length, metres
export const ROAD_HALF = 78;        // half the road width, world px
export const LAPS = 3;

// Control points of the loop, in world coordinates. The loop runs
// counter-clockwise: control point 0 sits mid-way along the start
// straight, so the grid behind the line is on straight road, heading
// into a sweeping right-hander, a fast top section with an S-curve,
// then a tight hairpin at the bottom-left that spits the cars back
// onto the straight.
const CONTROL = [
  [1000, 1340], [1600, 1330], [2100, 1250], [2380, 950],
  [2400, 600], [2200, 380], [1800, 340], [1500, 460],
  [1200, 360], [800, 380], [480, 520], [380, 800],
  [450, 1080], [750, 1150], [500, 1300],
];
const WORLD_W = 2600;
const WORLD_H = 1700;

// Catmull-Rom sampling: build a dense centreline once, with cumulative
// arc length, so every later query is a cheap local search.
function buildCentreline() {
  const pts = [];
  const n = CONTROL.length;
  const SEGMENTS = 42; // samples per control segment
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < SEGMENTS; s++) {
      const t = s / SEGMENTS;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t
        + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
        + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t
        + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
        + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push({ x, y });
    }
  }
  // Cumulative distance along the line.
  let dist = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    a.s = dist;
    a.nx = 0; a.ny = 0;
    dist += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const total = dist;
  // Unit tangent + normal per point.
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    a.tx = (b.x - a.x) / len;
    a.ty = (b.y - a.y) / len;
    a.nx = -a.ty;
    a.ny = a.tx;
  }
  return { pts, total };
}

const line = buildCentreline();
export const CENTRELINE = line.pts;
export const TRACK_LENGTH_PX = line.total;
export const START_INDEX = 0; // control point 0 sits on the start straight

// The start/finish line sits at centreline index 0; the halfway
// checkpoint guards against cutting the loop (a lap only counts after
// the car has passed it since the last crossing).
export const HALFWAY_INDEX = Math.floor(CENTRELINE.length / 2);

/** World position + heading of a point on the centreline. */
export function pointAt(index, lateral = 0) {
  // Callers pass fractional look-aheads; the centreline is discrete.
  const i = Math.floor(((index % CENTRELINE.length) + CENTRELINE.length) % CENTRELINE.length);
  const p = CENTRELINE[i];
  return {
    x: p.x + p.nx * lateral,
    y: p.y + p.ny * lateral,
    angle: Math.atan2(p.ty, p.tx),
    tx: p.tx, ty: p.ty, nx: p.nx, ny: p.ny,
    s: p.s,
  };
}

/** Signed curvature ahead of an index: + is a left-hander. */
export function curvatureAt(index, ahead = 0) {
  const i = Math.floor(((index + ahead) % CENTRELINE.length + CENTRELINE.length) % CENTRELINE.length);
  const a = CENTRELINE[(i - 6 + CENTRELINE.length) % CENTRELINE.length];
  const b = CENTRELINE[(i + 6) % CENTRELINE.length];
  const angA = Math.atan2(a.ty, a.tx);
  const angB = Math.atan2(b.ty, b.tx);
  let d = angB - angA;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d; // radians of heading change across the 12-point window
}

/**
 * Nearest centreline point to (x, y). Searches a window around the last
 * known index so it stays cheap and never jumps across the loop.
 * Returns { index, dist, lateral, s } where lateral is signed: + is left
 * of the direction of travel.
 */
export function nearestOnTrack(x, y, hintIndex = 0) {
  const n = CENTRELINE.length;
  // A narrow window keeps the search continuous: the hairpin folds back
  // on itself, and a wide window can snap across the fold to the other
  // leg (which would count a free lap). The car moves ~1 index a frame,
  // so ±25 is plenty.
  const WINDOW = 25;
  let best = -1;
  let bestD2 = Infinity;
  for (let k = -WINDOW; k <= WINDOW; k++) {
    const i = (((hintIndex + k) % n) + n) % n;
    const p = CENTRELINE[i];
    const dx = x - p.x;
    const dy = y - p.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  // If the hint was stale (teleport / first frame), fall back to a full
  // scan — but still prefer continuity, within 120 indices of the hint.
  if (bestD2 > ROAD_HALF * ROAD_HALF * 9) {
    bestD2 = Infinity;
    for (let i = 0; i < n; i++) {
      const circ = Math.min(Math.abs(i - hintIndex), n - Math.abs(i - hintIndex));
      if (circ > 120) continue;
      const p = CENTRELINE[i];
      const dx = x - p.x;
      const dy = y - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
  }
  const p = CENTRELINE[best];
  const dx = x - p.x;
  const dy = y - p.y;
  const lateral = dx * p.nx + dy * p.ny;
  return { index: best, dist: Math.sqrt(bestD2), lateral, s: p.s };
}

/** True when the car is on the asphalt (a small margin keeps the edge forgiving). */
export function isOnTrack(x, y, hintIndex = 0) {
  return nearestOnTrack(x, y, hintIndex).dist <= ROAD_HALF + 6;
}

/** Distance along the lap, in px, from the start line (0..TRACK_LENGTH_PX). */
export function progressOf(index) {
  return CENTRELINE[((index % CENTRELINE.length) + CENTRELINE.length) % CENTRELINE.length].s;
}

/** World bounds of the whole circuit, for the camera and the minimap. */
export function trackBounds() {
  return { w: WORLD_W, h: WORLD_H };
}
