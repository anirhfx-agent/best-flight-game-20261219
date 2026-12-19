// AERION renderer: a small software 3D pipeline on Canvas 2D. Terrain is a
// heightfield mesh drawn far-to-near with fog; trees, towers, rings and clouds
// are projected sprites/polygons sorted into the same depth pass; the plane is
// a detailed vector drawing anchored low-centre, banking and pitching with
// the flight model so the pilot always reads attitude off the airframe.


const FOV = 1.9; // focal length in half-screen widths

function makeCamera(plane, t) {
  // Chase camera: behind and above the plane, lagging heading slightly.
  const back = 46, up = 15;
  const hx = Math.sin(plane.heading), hz = -Math.cos(plane.heading);
  return {
    x: plane.x - hx * back,
    y: plane.y + up + Math.sin(t * 0.7) * 0.4,
    z: plane.z - hz * back,
    heading: plane.heading,
    pitch: plane.pitch * 0.55 - 0.06,
    roll: plane.roll * 0.45,
  };
}

function projector(cam, w, h) {
  const sinH = Math.sin(cam.heading), cosH = Math.cos(cam.heading);
  const sinP = Math.sin(cam.pitch), cosP = Math.cos(cam.pitch);
  const sinR = Math.sin(cam.roll), cosR = Math.cos(cam.roll);
  const focal = (w / 2) * FOV;
  return (x, y, z) => {
    let dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    // World -> heading frame (forward = -z after rotation).
    let fwd = dx * sinH - dz * cosH;
    let side = dx * cosH + dz * sinH;
    // Pitch.
    const dy2 = dy * cosP - fwd * sinP;
    fwd = dy * sinP + fwd * cosP;
    dy = dy2;
    if (fwd < 2) return null;
    let sx = (side / fwd) * focal;
    let sy = (-dy / fwd) * focal;
    // Roll the whole frame.
    const rx = sx * cosR - sy * sinR;
    const ry = sx * sinR + sy * cosR;
    return { x: w / 2 + rx, y: h / 2 + ry, depth: fwd, scale: focal / fwd };
  };
}

function fogMix(c, depth) {
  const f = clamp((depth - 700) / 3400, 0, 0.82);
  return `rgb(${Math.round(c[0] + (196 - c[0]) * f)},${Math.round(c[1] + (220 - c[1]) * f)},${Math.round(c[2] + (238 - c[2]) * f)})`;
}

function drawSky(ctx, w, h, cam, t) {
  const horizon = h / 2 + Math.tan(cam.pitch) * (w / 2) * FOV * 0.9;
  const g = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  g.addColorStop(0, '#2e6db4');
  g.addColorStop(0.55, '#6fa8d8');
  g.addColorStop(1, '#cfe6f5');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Sun, fixed in the south-west sky, with a soft halo.
  const project = projector(cam, w, h);
  const sun = project(cam.x - 6000, cam.y + 2600, cam.z + 5200);
  if (sun) {
    const halo = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 190);
    halo.addColorStop(0, 'rgba(255,246,200,0.95)');
    halo.addColorStop(0.18, 'rgba(255,238,170,0.55)');
    halo.addColorStop(1, 'rgba(255,238,170,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sun.x - 200, sun.y - 200, 400, 400);
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 30, 0, Math.PI * 2); ctx.fill();
  }
  return horizon;
}

function drawTerrain(ctx, w, h, cam, project) {
  const step = 125, range = 3100;
  const cx = Math.round(cam.x / step) * step;
  const cz = Math.round(cam.z / step) * step;
  // Height grid computed once per frame; adjacent cells share corners.
  const n = Math.ceil(range / step);
  const heights = new Map();
  const heightAt = (gx, gz) => {
    const key = gx * 1000 + gz;
    let v = heights.get(key);
    if (v === undefined) {
      v = terrainHeight(cx + gx * step, cz + gz * step);
      heights.set(key, v);
    }
    return v;
  };
  const sinH = Math.sin(cam.heading), cosH = Math.cos(cam.heading);
  const cells = [];
  for (let gz = -n; gz < n; gz++) {
    for (let gx = -n; gx < n; gx++) {
      const depth = Math.hypot(gx * step, gz * step);
      if (depth > range) continue;
      const wx = cx + gx * step - cam.x, wz = cz + gz * step - cam.z;
      if (wx * sinH - wz * cosH < -step * 1.5) continue; // behind camera
      cells.push({ gx, gz, depth });
    }
  }
  cells.sort((a, b) => b.depth - a.depth);
  for (const cell of cells) {
    const x = cx + cell.gx * step, z = cz + cell.gz * step;
    const corners = [
      [cell.gx, cell.gz], [cell.gx + 1, cell.gz],
      [cell.gx + 1, cell.gz + 1], [cell.gx, cell.gz + 1],
    ].map(([gx, gz]) => {
      const ph = heightAt(gx, gz);
      return { p: project(cx + gx * step, Math.max(ph, WORLD.waterLevel), cz + gz * step), h: ph };
    });
    if (corners.some((c) => !c.p)) continue;
    const avgH = corners.reduce((s, c) => s + c.h, 0) / 4;
    const slope = Math.max(...corners.map((c) => c.h)) - Math.min(...corners.map((c) => c.h));
    ctx.beginPath();
    corners.forEach((c, i) => (i === 0 ? ctx.moveTo(c.p.x, c.p.y) : ctx.lineTo(c.p.x, c.p.y)));
    ctx.closePath();
    if (avgH < WORLD.waterLevel) {
      const shimmer = 0.5 + 0.5 * Math.sin((x + z) / 140);
      ctx.fillStyle = fogMix([52 + shimmer * 22, 116 + shimmer * 20, 168], cell.depth);
    } else {
      ctx.fillStyle = fogMix(terrainColor(x + step / 2, z + step / 2, avgH, slope / step), cell.depth);
    }
    ctx.fill();
    // Hairline overlap kills seams between quads.
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawRunway(ctx, project) {
  const r = WORLD.runway, y = 18.4;
  const quad = (x0, z0, x1, z1, fill) => {
    const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => project(x, y, z));
    if (pts.some((p) => !p)) return;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  quad(r.x0 - 26, -r.halfWidth - 7, r.x1 + 26, r.halfWidth + 7, '#5d6468'); // apron shoulder
  quad(r.x0, -r.halfWidth, r.x1, r.halfWidth, '#33383d');                    // asphalt
  quad(r.x0, -r.halfWidth, r.x1, -r.halfWidth + 2.2, '#e8edf0');             // edge lines
  quad(r.x0, r.halfWidth - 2.2, r.x1, r.halfWidth, '#e8edf0');
  for (let x = r.x0 + 30; x < r.x1 - 20; x += 62) {
    quad(x, -1.7, x + 34, 1.7, '#f4f7f9');                                   // centreline dashes
  }
  for (const endX of [r.x0 + 8, r.x1 - 44]) {                                // threshold piano keys
    for (let i = -3; i <= 3; i++) quad(endX, i * 6.4 - 2, endX + 36, i * 6.4 + 2, '#f4f7f9');
  }
  // Apron, hangars and tower beside the strip.
  quad(-190, 60, 210, 150, '#7c8287');
}

function box(ctx, project, b) {
  const base = terrainHeight(b.x, b.z);
  const hw = b.w / 2, hd = b.d / 2, top = base + b.h;
  const faces = [
    { pts: [[b.x - hw, base, b.z + hd], [b.x + hw, base, b.z + hd], [b.x + hw, top, b.z + hd], [b.x - hw, top, b.z + hd]], shade: 0.82 },
    { pts: [[b.x + hw, base, b.z - hd], [b.x + hw, base, b.z + hd], [b.x + hw, top, b.z + hd], [b.x + hw, top, b.z - hd]], shade: 0.66 },
    { pts: [[b.x - hw, base, b.z - hd], [b.x - hw, base, b.z + hd], [b.x - hw, top, b.z + hd], [b.x - hw, top, b.z - hd]], shade: 0.74 },
    { pts: [[b.x - hw, top, b.z - hd], [b.x + hw, top, b.z - hd], [b.x + hw, top, b.z + hd], [b.x - hw, top, b.z + hd]], shade: 1.06 },
  ];
  const tone = 168 + b.tone * 52;
  const depth = Math.hypot(b.x, b.z);
  for (const face of faces) {
    const pts = face.pts.map(([x, y, z]) => project(x, y, z));
    if (pts.some((p) => !p)) continue;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fogMix([tone * face.shade, (tone - 6) * face.shade, (tone - 18) * face.shade], depth);
    ctx.fill();
  }
  // Lit windows on the tallest towers.
  if (b.h > 95) {
    const c = project(b.x, top - 6, b.z);
    if (c && c.scale > 0.5) {
      ctx.fillStyle = 'rgba(255,224,150,0.9)';
      const s = Math.max(1.4, c.scale * 1.6);
      for (let i = 0; i < 7; i++) {
        const wx = c.x + Math.sin(i * 39.7 + b.x) * b.w * c.scale * 0.32;
        const wy = c.y + (i % 4) * b.h * c.scale * 0.16;
        ctx.fillRect(wx, wy, s, s * 1.3);
      }
    }
  }
}

function drawObjects(ctx, w, h, cam, project, plane, nextRing, t) {
  const items = [];
  for (const tree of TREES) {
    const depth = Math.hypot(tree.x - cam.x, tree.z - cam.z);
    if (depth < 1900) items.push({ depth, kind: 'tree', o: tree });
  }
  for (const b of BUILDINGS) {
    const depth = Math.hypot(b.x - cam.x, b.z - cam.z);
    if (depth < 3200) items.push({ depth, kind: 'building', o: b });
  }
  // Hangars + control tower.
  items.push({ depth: Math.hypot(-90 - cam.x, 108 - cam.z), kind: 'building', o: { x: -90, z: 108, w: 74, d: 42, h: 17, tone: 0.35 } });
  items.push({ depth: Math.hypot(70 - cam.x, 108 - cam.z), kind: 'building', o: { x: 70, z: 108, w: 74, d: 42, h: 17, tone: 0.55 } });
  items.push({ depth: Math.hypot(178 - cam.x, 96 - cam.z), kind: 'building', o: { x: 178, z: 96, w: 15, d: 15, h: 44, tone: 0.9 } });
  RINGS.forEach((ring, i) => {
    const depth = Math.hypot(ring.x - cam.x, ring.z - cam.z);
    items.push({ depth, kind: 'ring', o: ring, i });
  });
  for (const cloud of CLOUDS) {
    const depth = Math.hypot(cloud.x - cam.x, cloud.z - cam.z);
    if (depth < 5200) items.push({ depth: depth + 400, kind: 'cloud', o: cloud });
  }
  items.sort((a, b) => b.depth - a.depth);

  for (const item of items) {
    if (item.kind === 'tree') {
      const tr = item.o;
      const base = project(tr.x, tr.h, tr.z);
      const tip = project(tr.x, tr.h + 17 * tr.s, tr.z);
      if (!base || !tip) continue;
      const width = Math.max(1.2, 6.4 * tr.s * base.scale);
      ctx.fillStyle = fogMix([34, 92, 52], item.depth);
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(base.x - width, base.y);
      ctx.lineTo(base.x + width, base.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = fogMix([46, 116, 64], item.depth);
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y + (base.y - tip.y) * 0.34);
      ctx.lineTo(base.x - width * 0.72, base.y - (base.y - tip.y) * 0.22);
      ctx.lineTo(base.x + width * 0.72, base.y - (base.y - tip.y) * 0.22);
      ctx.closePath(); ctx.fill();
    } else if (item.kind === 'building') {
      box(ctx, project, item.o);
    } else if (item.kind === 'cloud') {
      const c = item.o;
      const drift = (t * 4) % 9000;
      const centre = project(c.x + drift * 0.12, c.y, c.z);
      if (!centre) continue;
      const R = Math.min(c.s * centre.scale, 260);
      if (R < 4) continue;
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      for (let i = 0; i < c.puffs; i++) {
        const a = c.seed + i * 2.4;
        const px = centre.x + Math.cos(a) * R * 0.55;
        const py = centre.y + Math.sin(a * 1.7) * R * 0.13;
        ctx.beginPath();
        ctx.ellipse(px, py, R * (0.42 - i * 0.03), R * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(214,230,244,0.7)';
      ctx.beginPath();
      ctx.ellipse(centre.x, centre.y + R * 0.13, R * 0.78, R * 0.15, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'ring') {
      drawRing(ctx, project, item.o, item.i, nextRing, t);
    }
  }
}

function drawRing(ctx, project, ring, index, nextRing, t) {
  const done = index < nextRing;
  const active = index === nextRing;
  const pulse = active ? 1 + Math.sin(t * 4.2) * 0.035 : 1;
  const R = ring.r * pulse;
  // Ring plane is perpendicular to its normal (nx, nz); sample the circle.
  const px = -ring.nz, pz = ring.nx;
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const x = ring.x + Math.cos(a) * R * px;
    const y = ring.y + Math.sin(a) * R;
    const z = ring.z + Math.cos(a) * R * pz;
    pts.push(project(x, y, z));
  }
  if (pts.some((p) => !p)) return;
  const centre = project(ring.x, ring.y, ring.z);
  const width = clamp(2.6 * (centre ? centre.scale : 1), 1.2, 15);
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.lineWidth = width + 3;
  ctx.strokeStyle = done ? 'rgba(70,190,120,0.55)' : active ? 'rgba(255,176,32,0.35)' : 'rgba(120,200,255,0.3)';
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = done ? '#3fae6d' : active ? '#ffb020' : '#7cc4ff';
  ctx.stroke();
  // Beacon pillar of light on the active ring so it reads from kilometres out.
  if (active && centre) {
    const ground = project(ring.x, terrainHeight(ring.x, ring.z), ring.z);
    if (ground) {
      const g = ctx.createLinearGradient(0, centre.y, 0, ground.y);
      g.addColorStop(0, 'rgba(255,190,60,0.34)');
      g.addColorStop(1, 'rgba(255,190,60,0)');
      ctx.fillStyle = g;
      const bw = clamp(R * centre.scale * 0.5, 3, 60);
      ctx.fillRect(centre.x - bw / 2, centre.y, bw, ground.y - centre.y);
    }
    // Number badge.
    ctx.fillStyle = '#ffb020';
    ctx.beginPath(); ctx.arc(centre.x, centre.y - R * centre.scale - 16, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#231600';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(index + 1), centre.x, centre.y - R * centre.scale - 15);
  }
}

// The player's plane, drawn from behind-below: fuselage, tapered wings with
// red tips, tailplane, fin, canopy glint and a blurred propeller disc.
function drawPlane(ctx, w, h, plane, t) {
  const cx = w / 2;
  const cy = h * 0.72 + plane.pitch * h * 0.16;
  const s = Math.min(w, h) / 800;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll * 0.92);
  ctx.scale(s, s);

  const wing = (dir) => {
    ctx.beginPath();
    ctx.moveTo(dir * 26, 6);
    ctx.lineTo(dir * 238, 34);
    ctx.lineTo(dir * 252, 52);
    ctx.lineTo(dir * 30, 44);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, dir * 250, 0);
    g.addColorStop(0, '#dfe7ee');
    g.addColorStop(0.75, '#b9c8d6');
    g.addColorStop(1, '#e0473a');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,45,60,0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Aileron hinge line.
    ctx.beginPath();
    ctx.moveTo(dir * 150, 24);
    ctx.lineTo(dir * 238, 42);
    ctx.strokeStyle = 'rgba(30,45,60,0.35)';
    ctx.stroke();
  };
  wing(-1); wing(1);

  // Tailplane.
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * 8, 74);
    ctx.lineTo(dir * 86, 92);
    ctx.lineTo(dir * 90, 104);
    ctx.lineTo(dir * 10, 94);
    ctx.closePath();
    ctx.fillStyle = '#cdd9e4';
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,45,60,0.4)';
    ctx.stroke();
  }
  // Fin.
  ctx.beginPath();
  ctx.moveTo(-4, 96);
  ctx.lineTo(0, 34);
  ctx.lineTo(10, 40);
  ctx.lineTo(12, 96);
  ctx.closePath();
  ctx.fillStyle = '#e0473a';
  ctx.fill();

  // Fuselage.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, '#9fb4c6');
  body.addColorStop(0.42, '#f2f6fa');
  body.addColorStop(1, '#8ba2b6');
  ctx.beginPath();
  ctx.moveTo(0, -92);
  ctx.bezierCurveTo(30, -78, 36, -30, 32, 22);
  ctx.bezierCurveTo(28, 62, 16, 92, 0, 100);
  ctx.bezierCurveTo(-16, 92, -28, 62, -32, 22);
  ctx.bezierCurveTo(-36, -30, -30, -78, 0, -92);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,45,60,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Racing stripe.
  ctx.beginPath();
  ctx.moveTo(-31, 30);
  ctx.quadraticCurveTo(0, 44, 31, 30);
  ctx.lineTo(29, 46);
  ctx.quadraticCurveTo(0, 59, -29, 46);
  ctx.closePath();
  ctx.fillStyle = '#e0473a';
  ctx.fill();
  // Canopy.
  const canopy = ctx.createLinearGradient(-20, -70, 20, -6);
  canopy.addColorStop(0, '#bfe6ff');
  canopy.addColorStop(0.5, '#3d7fb8');
  canopy.addColorStop(1, '#1d4e79');
  ctx.beginPath();
  ctx.moveTo(0, -74);
  ctx.bezierCurveTo(19, -66, 23, -38, 19, -12);
  ctx.quadraticCurveTo(0, -2, -19, -12);
  ctx.bezierCurveTo(-23, -38, -19, -66, 0, -74);
  ctx.closePath();
  ctx.fillStyle = canopy;
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-7, -48, 5, 17, 0.25, 0, Math.PI * 2);
  ctx.fill();
  // Propeller blur + spinner.
  ctx.save();
  ctx.translate(0, -96);
  ctx.fillStyle = 'rgba(40,50,60,0.16)';
  ctx.beginPath(); ctx.ellipse(0, 0, 86, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(Math.sin(t * 55) * 0.5);
  ctx.fillStyle = 'rgba(40,50,60,0.4)';
  ctx.beginPath(); ctx.ellipse(0, 0, 84, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#e0473a';
  ctx.beginPath(); ctx.arc(0, -94, 9, 0, Math.PI * 2); ctx.fill();
  // Wingtip nav lights.
  ctx.fillStyle = '#ff5040';
  ctx.beginPath(); ctx.arc(-250, 46, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#37e08b';
  ctx.beginPath(); ctx.arc(250, 46, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Ground shadow: a soft ellipse tracking the plane over the terrain.
  return { cx, cy };
}

function drawShadow(ctx, project, plane) {
  const groundY = Math.max(terrainHeight(plane.x, plane.z), WORLD.waterLevel);
  const p = project(plane.x, groundY + 0.5, plane.z);
  if (!p) return;
  const agl = plane.y - groundY;
  const r = clamp(46 * p.scale * (1 + agl / 900), 4, 130);
  ctx.fillStyle = `rgba(10,24,16,${clamp(0.34 - agl / 1600, 0.05, 0.34)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r, r * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
}

function renderWorld(ctx, w, h, plane, nextRing, t) {
  const cam = makeCamera(plane, t);
  drawSky(ctx, w, h, cam, t);
  const project = projector(cam, w, h);
  drawTerrain(ctx, w, h, cam, project);
  drawRunway(ctx, project);
  drawShadow(ctx, project, plane);
  drawObjects(ctx, w, h, cam, project, plane, nextRing, t);
  drawPlane(ctx, w, h, plane, t);
  return { cam, project };
}
