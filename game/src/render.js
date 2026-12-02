// render.js — everything the eye sees. One job: draw the world (grass,
// road, kerbs, start gantry), the cars (three different silhouettes),
// the effects (smoke, sparks, skid marks, speed lines) and the HUD
// (lap, position, speed, times, minimap) — all in canvas, no images.

import { CENTRELINE, ROAD_HALF, TRACK_NAME, pointAt, trackBounds } from './track.js';
import { speedKmh } from './cars.js';

const W = 1280;
const H = 720;

// --- pre-rendered grass: speckles so the infield is not flat green ---
function makeGrass() {
  const c = document.createElement('canvas');
  c.width = 2600; c.height = 1700;
  const g = c.getContext('2d');
  g.fillStyle = '#2c5e33';
  g.fillRect(0, 0, 2600, 1700);
  // Mown stripes across the infield.
  for (let i = 0; i < 17; i++) {
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    g.fillRect(0, i * 100, 2600, 100);
  }
  // Speckle.
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * 2600;
    const y = Math.random() * 1700;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    g.fillRect(x, y, 3, 3);
  }
  // Ember-red runoff patches near the hairpin and the fast right-hander.
  for (const [x, y, r] of [[420, 940, 210], [2320, 800, 190], [1500, 420, 150]]) {
    const grad = g.createRadialGradient(x, y, 10, x, y, r);
    grad.addColorStop(0, 'rgba(190,70,25,0.5)');
    grad.addColorStop(1, 'rgba(190,70,25,0)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  return c;
}
let grassCanvas = null;

function roadPath(ctx, inset) {
  ctx.beginPath();
  for (let i = 0; i <= CENTRELINE.length; i++) {
    const p = CENTRELINE[i % CENTRELINE.length];
    const x = p.x + p.nx * inset;
    const y = p.y + p.ny * inset;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawTrack(ctx) {
  if (!grassCanvas) grassCanvas = makeGrass();
  const b = trackBounds();
  ctx.drawImage(grassCanvas, 0, 0, b.w, b.h);

  // Asphalt: a ribbon stroked along the centreline (a fill would paint
  // the whole infield grey).
  roadPath(ctx, 0);
  ctx.strokeStyle = '#3a3f47';
  ctx.lineWidth = ROAD_HALF * 2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Kerbs: red-white blocks along both edges, drawn over the asphalt
  // edge so they read (they sit just inside the road's outer edge).
  for (const side of [-1, 1]) {
    for (let i = 0; i < CENTRELINE.length; i += 2) {
      const p = CENTRELINE[i];
      const q = CENTRELINE[(i + 2) % CENTRELINE.length];
      const inset = side * (ROAD_HALF - 7);
      const x1 = p.x + p.nx * inset, y1 = p.y + p.ny * inset;
      const x2 = q.x + q.nx * inset, y2 = q.y + q.ny * inset;
      const corner = Math.abs(Math.sin(i * 0.05)) > 0.55; // kerbs only near corners
      ctx.strokeStyle = (Math.floor(i / 2) % 2 === 0) ? '#d8442e' : '#f2ede0';
      ctx.globalAlpha = corner ? 0.95 : 0.16;
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  // Rubbered-in racing line: darker wear where cars run.
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 46;
  ctx.beginPath();
  for (let i = 0; i <= CENTRELINE.length; i++) {
    const p = CENTRELINE[i % CENTRELINE.length];
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.stroke();
  // Centre dashed line.
  ctx.strokeStyle = 'rgba(240,240,230,0.5)';
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 34]);
  ctx.beginPath();
  for (let i = 0; i <= CENTRELINE.length; i++) {
    const p = CENTRELINE[i % CENTRELINE.length];
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  drawStartGantry(ctx);
}

function drawStartGantry(ctx) {
  const p = pointAt(0, 0);
  // Chequered start/finish strip across the road.
  const sq = 13;
  for (let r = -2; r < 2; r++) {
    for (let c = 0; c < 12; c++) {
      const lat = -ROAD_HALF + c * (ROAD_HALF * 2 / 12);
      const px = p.x + p.nx * lat + p.tx * (r * sq);
      const py = p.y + p.ny * lat + p.ty * (r * sq);
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f5f2e8' : '#14161a';
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.fillRect(-sq / 2, -sq / 2, sq, sq);
      ctx.restore();
    }
  }
  // Gantry posts + banner.
  const postL = { x: p.x + p.nx * (ROAD_HALF + 16), y: p.y + p.ny * (ROAD_HALF + 16) };
  const postR = { x: p.x - p.nx * (ROAD_HALF + 16), y: p.y - p.ny * (ROAD_HALF + 16) };
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(postL.x, postL.y); ctx.lineTo(postL.x - p.tx * 0, postL.y);
  ctx.moveTo(postR.x, postR.y); ctx.lineTo(postR.x, postR.y);
  ctx.stroke();
  ctx.fillStyle = '#14161a';
  ctx.fillRect(postL.x - 5, postL.y - 5, 10, 10);
  ctx.fillRect(postR.x - 5, postR.y - 5, 10, 10);
  // Banner text sits above the road, rotated with the track.
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.ty, p.tx));
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 26px Verdana, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FINISH', 0, -ROAD_HALF - 26);
  ctx.restore();
}

// --- cars: three silhouettes, told apart by shape AND colour ---
function drawCar(ctx, car) {
  const m = car.model;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 24, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels (front pair turns with steering).
  ctx.fillStyle = '#101216';
  const wheel = (x, y, a) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillRect(-7, -4, 14, 8); ctx.restore();
  };
  const steerA = (car.steerVis || 0) * 0.42;
  if (m.body === 'formula') {
    wheel(17, -11, steerA); wheel(17, 11, steerA);
    wheel(-17, -11, 0); wheel(-17, 11, 0);
  } else {
    wheel(13, -11, steerA); wheel(13, 11, steerA);
    wheel(-13, -11, 0); wheel(-13, 11, 0);
  }
  // Body by silhouette.
  ctx.fillStyle = m.color;
  ctx.strokeStyle = m.dark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (m.body === 'formula') {
    // Long nose, wide rear wing, open wheels.
    ctx.moveTo(26, 0); ctx.lineTo(16, -7); ctx.lineTo(-8, -8);
    ctx.lineTo(-20, -6); ctx.lineTo(-20, 6); ctx.lineTo(-8, 8);
    ctx.lineTo(16, 7); ctx.closePath();
  } else if (m.body === 'hatch') {
    // Short compact hatch with a rounded tail.
    ctx.moveTo(20, 0); ctx.lineTo(14, -9); ctx.lineTo(-6, -11);
    ctx.lineTo(-18, -8); ctx.lineTo(-20, 0); ctx.lineTo(-18, 8);
    ctx.lineTo(-6, 11); ctx.lineTo(14, 9); ctx.closePath();
  } else {
    // Sleek coupe.
    ctx.moveTo(24, 0); ctx.lineTo(15, -8); ctx.lineTo(-4, -10);
    ctx.lineTo(-19, -7); ctx.lineTo(-22, 0); ctx.lineTo(-19, 7);
    ctx.lineTo(-4, 10); ctx.lineTo(15, 8); ctx.closePath();
  }
  ctx.fill(); ctx.stroke();
  // Cockpit / windshield.
  ctx.fillStyle = 'rgba(20,28,38,0.9)';
  ctx.beginPath();
  if (m.body === 'formula') { ctx.ellipse(-2, 0, 7, 5, 0, 0, Math.PI * 2); }
  else if (m.body === 'hatch') { ctx.ellipse(1, 0, 9, 6, 0, 0, Math.PI * 2); }
  else { ctx.ellipse(2, 0, 10, 6, 0, 0, Math.PI * 2); }
  ctx.fill();
  // Accent stripe + number.
  ctx.strokeStyle = m.accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(10, 0); ctx.stroke();
  if (m.body === 'formula') {
    // Rear wing.
    ctx.fillStyle = m.dark;
    ctx.fillRect(-25, -13, 5, 26);
    ctx.fillStyle = m.accent;
    ctx.fillRect(-25, -13, 2, 26);
  }
  if (car.name) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(car.name, 0, -16);
  }
  ctx.restore();
}

// --- effects ---
function drawSkidMarks(ctx, marks) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const mk of marks) {
    ctx.strokeStyle = `rgba(12,12,14,${0.5 * mk.life})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(mk.x1, mk.y1); ctx.lineTo(mk.x2, mk.y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    if (p.kind === 'smoke') {
      ctx.fillStyle = `rgba(220,220,220,${0.34 * p.life})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - p.life * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = `rgba(255,${140 + Math.floor(80 * p.life)},30,${p.life})`;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    } else { // dust, kicked up off-track
      ctx.fillStyle = `rgba(190,160,110,${0.4 * p.life})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawSpeedLines(ctx, speedRatio) {
  if (speedRatio < 0.55) return;
  const n = Math.floor((speedRatio - 0.55) * 26);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.7;
    const r1 = 430 + ((i * 37) % 120);
    const r2 = r1 + 26 + speedRatio * 40;
    ctx.beginPath();
    ctx.moveTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1 * 0.62);
    ctx.lineTo(W / 2 + Math.cos(a) * r2, H / 2 + Math.sin(a) * r2 * 0.62);
    ctx.stroke();
  }
  ctx.restore();
}

// --- HUD: kept in the corners, off the road ---
function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,12,18,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

function drawHud(ctx, race) {
  const player = race.player;
  const pos = race.position;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Top-left: lap + position.
  panel(ctx, 18, 16, 208, 86);
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 30px Verdana, sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, 3)}/3`, 34, 50);
  ctx.fillStyle = pos === 1 ? '#7dff8a' : '#ffffff';
  ctx.font = 'bold 24px Verdana, sans-serif';
  ctx.fillText(ordinal(pos), 34, 84);
  ctx.fillStyle = '#9aa4b2';
  ctx.font = '13px Verdana, sans-serif';
  ctx.fillText('POSITION', 120, 84);

  // Top-centre: race clock.
  ctx.textAlign = 'center';
  panel(ctx, W / 2 - 95, 16, 190, 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Verdana, sans-serif';
  ctx.fillText(fmtTime(race.time), W / 2, 52);
  ctx.textAlign = 'left';

  // Top-right: speed.
  panel(ctx, W - 226, 16, 208, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px Verdana, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${speedKmh(player)}`, W - 96, 62);
  ctx.fillStyle = '#9aa4b2';
  ctx.font = 'bold 15px Verdana, sans-serif';
  ctx.fillText('km/h', W - 34, 62);
  ctx.textAlign = 'left';
  // Speed bar.
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(W - 208, 84, 172, 6);
  ctx.fillStyle = '#ff5a14';
  ctx.fillRect(W - 208, 84, 172 * Math.min(1, Math.abs(player.speed) / 730), 6);

  // Bottom-left: best lap + last lap.
  panel(ctx, 18, H - 78, 250, 60);
  ctx.fillStyle = '#9aa4b2';
  ctx.font = '12px Verdana, sans-serif';
  ctx.fillText('BEST LAP', 34, H - 54);
  ctx.fillText('LAST LAP', 34, H - 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px Verdana, sans-serif';
  ctx.fillText(fmtTime(player.bestLap), 130, H - 54);
  const last = player.lapTimes.length ? player.lapTimes[player.lapTimes.length - 1] : null;
  ctx.fillText(fmtTime(last), 130, H - 30);

  drawMinimap(ctx, race);
}

function drawMinimap(ctx, race) {
  const mw = 210, mh = 138;
  const x0 = W - mw - 18, y0 = H - mh - 18;
  panel(ctx, x0, y0, mw, mh);
  ctx.save();
  ctx.translate(x0 + 10, y0 + 8);
  const sx = (mw - 20) / 2600;
  const sy = (mh - 16) / 1700;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let i = 0; i <= CENTRELINE.length; i++) {
    const p = CENTRELINE[i % CENTRELINE.length];
    if (i === 0) ctx.moveTo(p.x * sx, p.y * sy);
    else ctx.lineTo(p.x * sx, p.y * sy);
  }
  ctx.closePath(); ctx.stroke();
  // Start line tick.
  const s0 = CENTRELINE[0];
  ctx.fillStyle = '#ffd23e';
  ctx.fillRect(s0.x * sx - 3, s0.y * sy - 3, 6, 6);
  // Cars as dots.
  for (const car of race.allCars) {
    ctx.fillStyle = car.model.color;
    ctx.beginPath();
    ctx.arc(car.x * sx, car.y * sy, car === race.player ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

function drawCountdown(ctx, phase, count) {
  const cx = W / 2, cy = 190;
  // Five-light gantry, like a real start: lights build up 1 → 3 → 5,
  // then all five go green at GO.
  panel(ctx, cx - 150, cy - 52, 300, 104);
  const litCount = phase === 'go' ? 5 : Math.max(0, (3 - count) * 2 + 1);
  for (let i = 0; i < 5; i++) {
    const lit = i < litCount;
    ctx.fillStyle = lit ? '#ff2e2e' : '#3a2020';
    if (phase === 'go') ctx.fillStyle = '#37e05a';
    ctx.beginPath();
    ctx.arc(cx - 112 + i * 56, cy, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px Verdana, sans-serif';
  ctx.fillText(phase === 'go' ? 'GO!' : count > 0 ? String(count) : 'READY', cx, cy + 96);
  ctx.textAlign = 'left';
}

function drawCentreMessage(ctx, text, sub) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,12,18,0.66)';
  const w = ctx.measureText(text).width + 90;
  ctx.beginPath();
  ctx.roundRect(W / 2 - w / 2 - 40, 250, w + 80, sub ? 116 : 92, 14);
  ctx.fill();
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 44px Verdana, sans-serif';
  ctx.fillText(text, W / 2, 312);
  if (sub) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '20px Verdana, sans-serif';
    ctx.fillText(sub, W / 2, 348);
  }
  ctx.restore();
}

function drawMenu(ctx, models, selected, mouse) {
  ctx.fillStyle = 'rgba(8,10,14,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 64px Verdana, sans-serif';
  ctx.fillText('EMBER LOOP', W / 2, 108);
  ctx.fillStyle = '#ffffff';
  ctx.font = '22px Verdana, sans-serif';
  ctx.fillText('A top-down sprint around a circuit that bites back', W / 2, 146);
  ctx.fillStyle = '#9aa4b2';
  ctx.font = '15px Verdana, sans-serif';
  ctx.fillText('3 laps  ·  4 cars  ·  brake early, drift the hairpin, mind the kerbs', W / 2, 174);

  // Car cards: click one (or use ← →) then press ENTER / click RACE.
  const cardW = 268, cardH = 300, gap = 28;
  const totalW = cardW * 3 + gap * 2;
  const x0 = (W - totalW) / 2;
  const y0 = 210;
  const hovered = [];
  models.forEach((m, i) => {
    const x = x0 + i * (cardW + gap);
    const isSel = i === selected;
    const isHover = mouse.x >= x && mouse.x <= x + cardW && mouse.y >= y0 && mouse.y <= y0 + cardH;
    hovered.push(isHover);
    ctx.fillStyle = isSel ? 'rgba(255,210,62,0.14)' : 'rgba(16,19,26,0.85)';
    ctx.beginPath();
    ctx.roundRect(x, y0, cardW, cardH, 14);
    ctx.fill();
    ctx.strokeStyle = isSel ? '#ffd23e' : isHover ? '#8a94a6' : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = isSel ? 3 : 1;
    ctx.stroke();
    // Car silhouette, drawn large.
    ctx.save();
    ctx.translate(x + cardW / 2, y0 + 92);
    ctx.scale(2.6, 2.6);
    ctx.rotate(0);
    drawCar(ctx, { model: m, x: 0, y: 0, angle: -0.12, steerVis: 0, name: null });
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Verdana, sans-serif';
    ctx.fillText(m.name, x + cardW / 2, y0 + 168);
    ctx.fillStyle = m.color;
    ctx.font = 'bold 15px Verdana, sans-serif';
    ctx.fillText(m.tag.toUpperCase(), x + cardW / 2, y0 + 194);
    // Stat bars: top speed / acceleration / grip.
    const stats = [
      ['TOP SPEED', m.topSpeed / 730],
      ['ACCEL', m.accel / 560],
      ['GRIP', m.grip / 6.4],
    ];
    stats.forEach(([label, v], s) => {
      const sy = y0 + 218 + s * 24;
      ctx.fillStyle = '#9aa4b2';
      ctx.font = '12px Verdana, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(label, x + 22, sy);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(x + 108, sy - 9, 138, 8);
      ctx.fillStyle = m.color;
      ctx.fillRect(x + 108, sy - 9, 138 * Math.min(1, v), 8);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#c8d0da';
    ctx.font = '13px Verdana, sans-serif';
    const words = m.desc.split(' ');
    ctx.fillText(m.desc, x + cardW / 2, y0 + 292);
  });
  // Race button.
  const bx = W / 2 - 130, by = 556, bw = 260, bh = 58;
  const btnHover = mouse.x >= bx && mouse.x <= bx + bw && mouse.y >= by && mouse.y <= by + bh;
  ctx.fillStyle = btnHover ? '#ff7a2e' : '#ff5a14';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Verdana, sans-serif';
  ctx.fillText('▶  RACE', W / 2, by + 39);
  ctx.fillStyle = '#9aa4b2';
  ctx.font = '15px Verdana, sans-serif';
  ctx.fillText('← → choose car   ·   ENTER or click RACE to start   ·   Arrows / WASD to drive', W / 2, 652);
  ctx.textAlign = 'left';
  return { cardRects: models.map((_, i) => ({ x: x0 + i * (cardW + gap), y: y0, w: cardW, h: cardH })), hovered, raceButton: { x: bx, y: by, w: bw, h: bh } };
}

function drawResults(ctx, race) {
  ctx.fillStyle = 'rgba(8,10,14,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  const won = race.position === 1;
  ctx.fillStyle = won ? '#7dff8a' : '#ffd23e';
  ctx.font = 'bold 52px Verdana, sans-serif';
  ctx.fillText(won ? 'YOU WIN!' : `FINISHED ${ordinal(race.position).toUpperCase()}`, W / 2, 120);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px Verdana, sans-serif';
  ctx.fillText(`${TRACK_NAME}  ·  3 laps  ·  total ${fmtTime(race.player.totalTime)}`, W / 2, 158);

  // Results table.
  const rows = race.results;
  panel(ctx, W / 2 - 330, 190, 660, 56 + rows.length * 44);
  ctx.font = 'bold 19px Verdana, sans-serif';
  rows.forEach((r, i) => {
    const y = 232 + i * 44;
    ctx.fillStyle = r.car === race.player ? '#ffd23e' : '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(`${ordinal(i + 1)}`, W / 2 - 300, y);
    ctx.fillText(r.name, W / 2 - 230, y);
    ctx.fillStyle = r.car.model.color;
    ctx.fillRect(W / 2 - 90, y - 14, 26, 14);
    ctx.fillStyle = '#c8d0da';
    ctx.textAlign = 'right';
    ctx.fillText(r.total == null ? 'DNF' : fmtTime(r.total), W / 2 + 300, y);
    ctx.textAlign = 'center';
    if (i > 0 && r.total != null && rows[0].total != null) {
      ctx.fillStyle = '#9aa4b2';
      ctx.font = '16px Verdana, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`+${(r.total - rows[0].total).toFixed(3)}`, W / 2 + 130, y);
      ctx.font = 'bold 19px Verdana, sans-serif';
    }
  });
  ctx.fillStyle = '#9aa4b2';
  ctx.font = '16px Verdana, sans-serif';
  ctx.fillText('BEST LAP  ' + fmtTime(race.player.bestLap) + '     ·     PRESS ENTER OR CLICK TO RACE AGAIN', W / 2, 190 + 56 + rows.length * 44 + 46);
  ctx.textAlign = 'left';
}

export const renderer = {
  W, H,
  drawTrack, drawCar, drawSkidMarks, drawParticles, drawSpeedLines,
  drawHud, drawCountdown, drawCentreMessage, drawMenu, drawResults, fmtTime, ordinal,
};
