// AERION HUD: glass-cockpit instruments over the 3D view — altitude and speed
// tapes, compass strip, artificial horizon, throttle gauge, minimap with the
// ring course, a guidance chevron toward the active ring, and the title /
// help / pause / debrief panels. Everything is drawn, nothing is an image.


const INK = '#eaf4ff';
const DIM = 'rgba(190,220,245,0.75)';
const AMBER = '#ffb020';
const PANEL = 'rgba(8,22,38,0.62)';
const EDGE = 'rgba(140,200,255,0.4)';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = 'center', weight = '600') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function tape(ctx, x, y, h, value, step, fmt, label, warn) {
  panel(ctx, x, y, 74, h);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, 74, h, 10); ctx.clip();
  const pxPerUnit = h / (step * 6);
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    const ty = y + h / 2 - (v - value) * pxPerUnit;
    if (ty < y + 8 || ty > y + h - 8) continue;
    ctx.strokeStyle = DIM;
    ctx.beginPath(); ctx.moveTo(x + 8, ty); ctx.lineTo(x + 20, ty); ctx.stroke();
    text(ctx, fmt(v), x + 46, ty, 13, DIM);
  }
  ctx.restore();
  // Current-value window.
  ctx.beginPath();
  ctx.roundRect(x + 4, y + h / 2 - 15, 66, 30, 6);
  ctx.fillStyle = warn ? 'rgba(160,32,24,0.85)' : 'rgba(16,52,84,0.92)';
  ctx.fill();
  ctx.strokeStyle = warn ? '#ff7a6b' : AMBER;
  ctx.stroke();
  text(ctx, fmt(Math.round(value)), x + 37, y + h / 2 + 1, 17, '#fff', 'center', '700');
  panel(ctx, x + 7, y - 26, 60, 20, 6);
  text(ctx, label, x + 37, y - 15, 12, INK, 'center', '700');
}

function compass(ctx, w, headingDeg) {
  const cw = 340, x = w / 2 - cw / 2, y = 16;
  panel(ctx, x, y, cw, 34);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, cw, 34, 10); ctx.clip();
  const pxPerDeg = cw / 90;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(headingDeg / 5) * 5 + d) % 360 + 360) % 360;
    const tx = w / 2 + (deg - headingDeg + (deg - headingDeg > 180 ? -360 : deg - headingDeg < -180 ? 360 : 0)) * pxPerDeg;
    if (tx < x + 6 || tx > x + cw - 6) continue;
    if (names[deg]) text(ctx, names[deg], tx, y + 17, 15, deg === 0 ? AMBER : INK, 'center', '700');
    else if (deg % 15 === 0) {
      ctx.strokeStyle = DIM;
      ctx.beginPath(); ctx.moveTo(tx, y + 22); ctx.lineTo(tx, y + 30); ctx.stroke();
    }
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 7, y + 36); ctx.lineTo(w / 2 + 7, y + 36); ctx.lineTo(w / 2, y + 46);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(headingDeg) % 360).padStart(3, '0')}°`, w / 2, y + 60, 14, INK, 'center', '700');
}

function horizon(ctx, x, y, r, plane) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * r * 1.6;
  ctx.fillStyle = '#4d90c9';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5c38';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = EDGE; ctx.lineWidth = 2; ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x - r * 0.2, y + 6);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.2, y + 6);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
}

function minimap(ctx, w, h, plane, nextRing) {
  const size = 168, x = w - size - 18, y = h - size - 18;
  panel(ctx, x, y, size, size, 12);
  const scale = size / (WORLD.size * 1.06);
  const mx = (wx) => x + size / 2 + wx * scale;
  const mz = (wz) => y + size / 2 + wz * scale;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 12); ctx.clip();
  ctx.fillStyle = 'rgba(46,96,64,0.55)';
  ctx.fillRect(x, y, size, size);
  // Lake + city + runway landmarks.
  ctx.fillStyle = 'rgba(70,140,205,0.9)';
  ctx.beginPath(); ctx.arc(mx(WORLD.lake.x), mz(WORLD.lake.z), WORLD.lake.radius * scale, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(190,190,185,0.85)';
  ctx.beginPath(); ctx.arc(mx(WORLD.city.x), mz(WORLD.city.z), WORLD.city.radius * scale * 0.8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#f2f5f7';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(mx(WORLD.runway.x0), mz(0));
  ctx.lineTo(mx(WORLD.runway.x1), mz(0));
  ctx.stroke();
  // Course line + rings.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(mx(0), mz(0));
  for (const ring of RINGS) ctx.lineTo(mx(ring.x), mz(ring.z));
  ctx.lineTo(mx(0), mz(0));
  ctx.stroke();
  ctx.setLineDash([]);
  RINGS.forEach((ring, i) => {
    ctx.fillStyle = i < nextRing ? '#3fae6d' : i === nextRing ? AMBER : '#7cc4ff';
    ctx.beginPath(); ctx.arc(mx(ring.x), mz(ring.z), i === nextRing ? 6 : 4.4, 0, Math.PI * 2); ctx.fill();
    text(ctx, String(i + 1), mx(ring.x), mz(ring.z) + 0.5, 8, '#10233c', 'center', '800');
  });
  // Plane arrow.
  ctx.save();
  ctx.translate(mx(plane.x), mz(plane.z));
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.4); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#10233c'; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N', x + size / 2, y + 11, 11, DIM, 'center', '800');
}

function drawHUD(ctx, w, h, state) {
  const { plane, score, time, nextRing, message, messageT, stall } = state;
  const speedKmh = plane.speed * 3.6;
  const headingDeg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;

  compass(ctx, w, headingDeg);
  tape(ctx, 18, h / 2 - 150, 300, speedKmh, 20, (v) => String(v), 'KM/H', stall);
  tape(ctx, w - 92, h / 2 - 150, 300, plane.y, 50, (v) => String(v), 'ALT M', plane.y < 60);
  horizon(ctx, 96, h - 96, 52, plane);

  // Vertical speed + throttle, bottom-left cluster.
  const vs = plane.vy;
  panel(ctx, 160, h - 148, 128, 104);
  text(ctx, 'VERT SPEED', 224, h - 132, 11, DIM, 'center', '700');
  text(ctx, `${vs >= 0 ? '+' : ''}${vs.toFixed(1)} m/s`, 224, h - 112, 17, vs < -9 ? '#ff8a7a' : INK, 'center', '700');
  text(ctx, 'THROTTLE', 224, h - 88, 11, DIM, 'center', '700');
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(176, h - 78, 96, 12, 6); ctx.fill();
  ctx.fillStyle = plane.throttle > 0.92 ? '#ff8a3c' : '#37c978';
  ctx.beginPath(); ctx.roundRect(176, h - 78, 96 * clamp(plane.throttle, 0, 1), 12, 6); ctx.fill();
  text(ctx, `${Math.round(plane.throttle * 100)}%`, 224, h - 56, 13, INK, 'center', '700');

  // Score / time / rings, top-left.
  panel(ctx, 18, 16, 232, 92);
  text(ctx, 'SCORE', 42, 36, 11, DIM, 'left', '700');
  text(ctx, String(score).padStart(6, '0'), 42, 60, 27, '#fff', 'left', '800');
  text(ctx, `TIME ${fmtTime(time)}`, 42, 90, 15, INK, 'left', '700');
  // Ring pips.
  for (let i = 0; i < RINGS.length; i++) {
    const px = 150 + i * 22;
    ctx.beginPath(); ctx.arc(px, 90, 8, 0, Math.PI * 2);
    ctx.fillStyle = i < nextRing ? '#3fae6d' : i === nextRing ? AMBER : 'rgba(255,255,255,0.18)';
    ctx.fill();
    text(ctx, String(i + 1), px, 90.5, 10, i <= nextRing ? '#10233c' : DIM, 'center', '800');
  }

  minimap(ctx, w, h, plane, nextRing);

  // Guidance chevron toward the active ring (or the runway once rings done).
  const target = nextRing < RINGS.length
    ? RINGS[nextRing]
    : { x: 0, y: 40, z: 0 };
  const dx = target.x - plane.x, dz = target.z - plane.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, -dz);
  let rel = bearing - plane.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const gx = w / 2 + clamp(rel, -1.1, 1.1) * (w * 0.32);
  const gy = h * 0.3 - clamp((target.y - plane.y) / 260, -1, 1) * h * 0.14;
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(clamp(rel, -1.2, 1.2));
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(0, -17); ctx.lineTo(13, 9); ctx.lineTo(0, 2); ctx.lineTo(-13, 9);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  const label = nextRing < RINGS.length ? `RING ${nextRing + 1}` : 'LAND ON RUNWAY';
  text(ctx, `${label} · ${dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m'}`,
    gx + 96, gy + 44, 14, AMBER, 'center', '800');

  if (stall) {
    const blink = Math.floor(performance.now() / 280) % 2 === 0;
    if (blink) text(ctx, '⚠ STALL — NOSE DOWN / ADD POWER', w / 2, h * 0.42, 26, '#ff6b5a', 'center', '800');
  }
  if (message && messageT > 0) {
    const a = clamp(messageT, 0, 1);
    ctx.globalAlpha = a;
    panel(ctx, w / 2 - 260, h * 0.16, 520, 52, 12);
    text(ctx, message, w / 2, h * 0.16 + 27, 24, '#fff', 'center', '800');
    ctx.globalAlpha = 1;
  }
  // Controls hint, bottom centre.
  text(ctx, '←→ roll · ↑↓ pitch · Shift/Ctrl throttle · P pause · H help · R restart',
    w / 2, h - 16, 13, 'rgba(234,244,255,0.72)', 'center', '600');
}

function bigPanel(ctx, w, h, pw, ph) {
  ctx.fillStyle = 'rgba(6,16,30,0.45)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - pw / 2, h / 2 - ph / 2, pw, ph, 18);
  return { x: w / 2 - pw / 2, y: h / 2 - ph / 2 };
}

function drawTitle(ctx, w, h, best) {
  const { y } = bigPanel(ctx, w, h, 640, 470);
  text(ctx, 'AERION', w / 2, y + 74, 76, '#fff', 'center', '800');
  text(ctx, 'RING RUNNER OVER DAWNWATER VALLEY', w / 2, y + 122, 17, AMBER, 'center', '700');
  const lines = [
    'Thread all 8 glowing rings — over the lake, along the river,',
    'through the city and up toward the snow ridge — then bring',
    'her home and land on the runway. Fast and clean wins.',
    '',
    '← → / A D   roll        ↑ ↓ / W S   pitch',
    'Shift / Ctrl   throttle        Mouse drag   steer',
    'P pause · H help · R restart · M sound',
  ];
  lines.forEach((line, i) => text(ctx, line, w / 2, y + 172 + i * 30, 18, INK));
  ctx.beginPath();
  ctx.roundRect(w / 2 - 150, y + 392, 300, 52, 12);
  ctx.fillStyle = '#e0473a';
  ctx.fill();
  text(ctx, '▶  TAKE OFF  (Enter)', w / 2, y + 419, 21, '#fff', 'center', '800');
  if (best > 0) text(ctx, `Best score ${best}`, w / 2, y + 462 - 14, 14, DIM);
}

function drawHelp(ctx, w, h) {
  const { y } = bigPanel(ctx, w, h, 620, 440);
  text(ctx, 'HOW TO FLY', w / 2, y + 52, 34, '#fff', 'center', '800');
  const rows = [
    ['Roll', '← → or A / D — bank to turn; release to level out'],
    ['Pitch', '↑ ↓ or W / S — climb and descend'],
    ['Throttle', 'Shift raises power, Ctrl lowers it'],
    ['Mouse', 'Hold and drag to steer; wheel trims throttle'],
    ['Objective', 'Fly through the amber ring, in order, 1 to 8'],
    ['Landing', 'After ring 8, touch down gently on the runway'],
    ['Watch out', 'Slow + nose-up = stall. Terrain and towers bite.'],
    ['Scoring', 'Rings, centre bonuses, speed and a soft landing'],
  ];
  rows.forEach(([k, v], i) => {
    text(ctx, k, w / 2 - 270, y + 104 + i * 38, 17, AMBER, 'left', '800');
    text(ctx, v, w / 2 - 130, y + 104 + i * 38, 17, INK, 'left');
  });
  text(ctx, 'Press H or Esc to return', w / 2, y + 412, 15, DIM);
}

function drawPause(ctx, w, h) {
  const { y } = bigPanel(ctx, w, h, 420, 210);
  text(ctx, 'PAUSED', w / 2, y + 62, 40, '#fff', 'center', '800');
  text(ctx, 'P or Esc to resume · R to restart', w / 2, y + 118, 17, INK);
  text(ctx, 'H for help', w / 2, y + 150, 15, DIM);
}

function drawEnd(ctx, w, h, state) {
  const { y } = bigPanel(ctx, w, h, 560, 400);
  const won = state.phase === 'landed';
  text(ctx, won ? 'MISSION COMPLETE' : 'AIRCRAFT DOWN', w / 2, y + 60, 38, won ? '#5ee39a' : '#ff8a7a', 'center', '800');
  text(ctx, state.endReason, w / 2, y + 102, 17, INK);
  const rows = [
    ['Rings threaded', `${state.nextRing} / ${RINGS.length}`],
    ['Flight time', fmtTime(state.time)],
    ['Final score', String(state.score)],
    ['Best score', String(Math.max(state.best, state.score))],
  ];
  rows.forEach(([k, v], i) => {
    text(ctx, k, w / 2 - 200, y + 156 + i * 40, 18, DIM, 'left', '700');
    text(ctx, v, w / 2 + 200, y + 156 + i * 40, 20, '#fff', 'right', '800');
  });
  ctx.beginPath();
  ctx.roundRect(w / 2 - 150, y + 326, 300, 50, 12);
  ctx.fillStyle = '#e0473a';
  ctx.fill();
  text(ctx, '↻  FLY AGAIN  (R)', w / 2, y + 352, 20, '#fff', 'center', '800');
}
