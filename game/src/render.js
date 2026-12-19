// Chase-view renderer: projected terrain, rings, thermals, runways, the
// aircraft in frame, and a lit instrument HUD (ALT / SPD / HDG / HEAT).

import { RINGS, THERMALS, RUNWAYS, fieldColour, headingDeg, angleWrap } from "./world.js";

const W = 1280, H = 720;
const FOCAL = 620;

export function makeCamera(plane) {
  return {
    x: plane.x - Math.sin(plane.heading) * 26,
    z: plane.z - Math.cos(plane.heading) * 26,
    alt: plane.alt + 9,
    heading: plane.heading,
    pitch: plane.pitch,
    roll: plane.roll,
  };
}

// Project a world point. Returns null behind the camera.
export function project(cam, x, z, alt) {
  const dx = x - cam.x, dz = z - cam.z;
  const sin = Math.sin(cam.heading), cos = Math.cos(cam.heading);
  const fwd = dx * sin + dz * cos;
  const right = dx * cos - dz * sin;
  if (fwd < 6) return null;
  const horizon = H * 0.46 + cam.pitch * 190;
  return {
    x: W / 2 + (right / fwd) * FOCAL,
    y: horizon + ((cam.alt - alt) / fwd) * FOCAL,
    fwd,
    scale: FOCAL / fwd,
  };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSky(ctx, cam, time) {
  const horizon = H * 0.46 + cam.pitch * 190;
  const grad = ctx.createLinearGradient(0, 0, 0, horizon + 90);
  grad.addColorStop(0, "#2f6fb8");
  grad.addColorStop(0.55, "#79b9e8");
  grad.addColorStop(1, "#d9eef7");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Sun with a warm halo, fixed to the north-east sky.
  const sunBearing = angleWrap(0.65 - cam.heading);
  const sunX = W / 2 + Math.tan(sunBearing) * FOCAL;
  if (sunX > -160 && sunX < W + 160) {
    const halo = ctx.createRadialGradient(sunX, 118, 8, sunX, 118, 190);
    halo.addColorStop(0, "rgba(255,244,190,0.95)");
    halo.addColorStop(0.25, "rgba(255,226,150,0.45)");
    halo.addColorStop(1, "rgba(255,226,150,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(sunX - 200, -80, 400, 400);
    ctx.beginPath(); ctx.arc(sunX, 118, 34, 0, 6.29);
    ctx.fillStyle = "#fff3c4"; ctx.fill();
  }

  // Two mountain ridges sliding with heading for depth.
  for (const [base, amp, colour, par] of [
    [horizon + 4, 92, "#7d9dbd", 260],
    [horizon + 10, 58, "#5d87a8", 430],
  ]) {
    ctx.beginPath();
    ctx.moveTo(0, base);
    for (let x = 0; x <= W; x += 32) {
      const a = cam.heading + (x - W / 2) / FOCAL;
      const y = base - Math.abs(Math.sin(a * 3.1 + par)) * amp - Math.abs(Math.sin(a * 7.7)) * amp * 0.35;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, base);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  }
  return horizon;
}

function drawGround(ctx, cam, horizon) {
  // Sea first, then island field patches projected cell by cell.
  const sea = ctx.createLinearGradient(0, horizon, 0, H);
  sea.addColorStop(0, "#7fb6cf");
  sea.addColorStop(1, "#2e6f96");
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, W, H - horizon);

  const cell = 150;
  const cells = [];
  for (let fwd = 40; fwd < 1500; fwd += cell) {
    for (let right = -1200; right <= 1200; right += cell) {
      const sin = Math.sin(cam.heading), cos = Math.cos(cam.heading);
      const wx = cam.x + sin * fwd + cos * right;
      const wz = cam.z + cos * fwd - sin * right;
      const islandD = Math.hypot(wx, wz - 450);
      if (islandD > 1420) continue;
      cells.push({ fwd, right, wx, wz, islandD });
    }
  }
  cells.sort((a, b) => b.fwd - a.fwd);
  for (const c of cells) {
    const corners = [[0, 0], [cell, 0], [cell, cell], [0, cell]].map(([dr, df]) => {
      const sin = Math.sin(cam.heading), cos = Math.cos(cam.heading);
      const wx = cam.x + sin * (c.fwd + df) + cos * (c.right + dr);
      const wz = cam.z + cos * (c.fwd + df) - sin * (c.right + dr);
      return project(cam, wx, wz, 0);
    });
    if (corners.some((p) => !p)) continue;
    const beach = c.islandD > 1240;
    poly(ctx, corners, beach ? "#e4d29a" : fieldColour(Math.round(c.wx / cell), Math.round(c.wz / cell)));
    ctx.strokeStyle = "rgba(46,84,44,0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // A river ribbon winding north through the isles.
  ctx.beginPath();
  let started = false;
  for (let z = -700; z <= 1750; z += 70) {
    const x = Math.sin(z * 0.0038) * 330 - 60;
    const p = project(cam, x, z, 1);
    if (!p) { started = false; continue; }
    if (!started) { ctx.moveTo(p.x, p.y); started = true; }
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = "rgba(84,168,214,0.85)";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.stroke();
}

function drawRunway(ctx, cam, rw, done, time) {
  const sin = Math.sin(rw.heading), cos = Math.cos(rw.heading);
  const corner = (along, side) => project(
    cam,
    rw.x + sin * along + cos * side,
    rw.z + cos * along - sin * side,
    2,
  );
  const L = rw.length / 2, Wd = rw.width / 2;
  const pts = [corner(-L, -Wd), corner(L, -Wd), corner(L, Wd), corner(-L, Wd)];
  if (pts.some((p) => !p)) return;
  poly(ctx, pts, done ? "#4c5a52" : "#3c4652");
  ctx.strokeStyle = "#f4f7f9"; ctx.lineWidth = Math.max(1, pts[0].scale * 1.4); ctx.stroke();
  // Centreline dashes + threshold bars.
  ctx.fillStyle = "#ffffff";
  for (let a = -L + 24; a < L - 10; a += 44) {
    const p1 = corner(a, -2), p2 = corner(a + 22, 2);
    if (p1 && p2) ctx.fillRect(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y),
      Math.max(2, Math.abs(p2.x - p1.x)), Math.max(1, Math.abs(p2.y - p1.y)));
  }
  // Edge lights blink amber until this strip is landed on.
  for (let a = -L; a <= L; a += 56) {
    for (const side of [-Wd - 4, Wd + 4]) {
      const p = corner(a, side);
      if (!p) continue;
      const on = done || Math.sin(time * 4 + a * 0.05) > -0.2;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, p.scale * 2.2), 0, 6.29);
      ctx.fillStyle = done ? "#7dff9a" : on ? "#ffc44d" : "#8a6a2a";
      ctx.fill();
    }
  }
  const label = project(cam, rw.x, rw.z, 46);
  if (label && label.fwd < 1300) drawTag(ctx, label.x, label.y, rw.name, done ? "#7dff9a" : "#ffe2a8");
}

function drawThermal(ctx, cam, th, visited, time) {
  const base = project(cam, th.x, th.z, 0);
  if (!base || base.fwd > 1250) return;
  // Translucent rising column: stacked ellipses spiralling upward.
  for (let i = 0; i < 7; i++) {
    const alt = 26 + i * 52 + ((time * 34 + i * 17) % 46);
    const p = project(cam, th.x, th.z, alt);
    if (!p) continue;
    const rx = Math.min(190, Math.max(4, th.r * p.scale * (0.66 + i * 0.05)));
    const ry = rx * 0.24;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx, ry, 0, 0, 6.29);
    ctx.strokeStyle = visited ? "rgba(125,255,190,0.42)" : "rgba(255,176,84,0.5)";
    ctx.lineWidth = Math.max(1.4, p.scale * 3.2);
    ctx.stroke();
    // Spiral motes riding the updraft.
    for (let m = 0; m < 3; m++) {
      const a = time * 2.4 + m * 2.1 + i * 0.9;
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * rx * 0.8, p.y + Math.sin(a) * ry, Math.max(1.4, p.scale * 2.6), 0, 6.29);
      ctx.fillStyle = visited ? "#baffd9" : "#ffd28a";
      ctx.fill();
    }
  }
  const top = project(cam, th.x, th.z, 520);
  if (top && top.fwd < 950) drawTag(ctx, top.x, top.y, `${th.name} thermal +${th.lift} m/s`, visited ? "#baffd9" : "#ffd28a");
}

function drawRing(ctx, cam, ring, index, state, time) {
  const p = project(cam, ring.x, ring.z, ring.alt);
  if (!p || p.fwd > 2100) return;
  const r = Math.max(5, ring.r * p.scale);
  const pulse = state === "next" ? 1 + Math.sin(time * 5) * 0.05 : 1;
  ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse, 0, 6.29);
  ctx.strokeStyle = state === "done" ? "rgba(125,255,154,0.75)"
    : state === "next" ? "#ffd23e" : "rgba(190,225,255,0.8)";
  ctx.lineWidth = Math.max(2, r * 0.13);
  ctx.shadowColor = state === "next" ? "#ffb52e" : "transparent";
  ctx.shadowBlur = state === "next" ? 22 : 0;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.82 * pulse, 0, 6.29);
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = Math.max(1, r * 0.04);
  ctx.stroke();
  if (r > 15) {
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${Math.min(30, r * 0.52)}px Trebuchet MS, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(index + 1), p.x, p.y);
  }
  if (state === "next") {
    // Guide chevrons above the target ring.
    ctx.fillStyle = "#ffd23e";
    for (let i = 0; i < 3; i++) {
      const y = p.y - r - 16 - i * 15 + Math.sin(time * 5 - i) * 3;
      ctx.beginPath();
      ctx.moveTo(p.x - 13, y); ctx.lineTo(p.x, y + 10); ctx.lineTo(p.x + 13, y);
      ctx.lineTo(p.x + 13, y + 6); ctx.lineTo(p.x, y + 16); ctx.lineTo(p.x - 13, y + 6);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawScatter(ctx, cam, scatter, time) {
  const items = [];
  for (const t of scatter.trees) items.push({ ...t, kind: "tree" });
  for (const r of scatter.rocks) items.push({ ...r, kind: "rock" });
  for (const h of scatter.houses) items.push({ ...h, kind: "house" });
  const drawn = [];
  for (const it of items) {
    const p = project(cam, it.x, it.z, 0);
    if (p && p.fwd < 1250 && p.x > -80 && p.x < W + 80) drawn.push({ it, p });
  }
  drawn.sort((a, b) => b.p.fwd - a.p.fwd);
  for (const { it, p } of drawn) {
    const s = p.scale * it.s;
    if (s < 0.35) continue;
    if (it.kind === "tree") {
      ctx.fillStyle = "#5a4230";
      ctx.fillRect(p.x - s * 1.1, p.y - s * 9, s * 2.2, s * 9);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - s * 30);
      ctx.lineTo(p.x - s * 9, p.y - s * 8);
      ctx.lineTo(p.x + s * 9, p.y - s * 8);
      ctx.closePath();
      ctx.fillStyle = it.hue > 0.75 ? "#2e7d46" : "#35794a";
      ctx.fill();
    } else if (it.kind === "rock") {
      ctx.beginPath();
      ctx.moveTo(p.x - s * 10, p.y);
      ctx.lineTo(p.x - s * 4, p.y - s * 11);
      ctx.lineTo(p.x + s * 6, p.y - s * 8);
      ctx.lineTo(p.x + s * 11, p.y);
      ctx.closePath();
      ctx.fillStyle = "#8b95a1"; ctx.fill();
    } else {
      const w = s * 17, h = s * 11;
      ctx.fillStyle = "#f2e4c8";
      ctx.fillRect(p.x - w / 2, p.y - h, w, h);
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.62, p.y - h);
      ctx.lineTo(p.x, p.y - h - s * 8);
      ctx.lineTo(p.x + w * 0.62, p.y - h);
      ctx.closePath();
      ctx.fillStyle = it.roof > 0.5 ? "#b5533c" : "#8a5a44";
      ctx.fill();
      ctx.fillStyle = "#ffe9a8";
      ctx.fillRect(p.x - s * 2, p.y - h * 0.62, s * 4, s * 4);
    }
  }
  // Clouds drift as soft triple puffs.
  for (const c of scatter.clouds) {
    const p = project(cam, c.x + Math.sin(time * 0.02 + c.z) * 30, c.z, c.alt);
    if (!p || p.fwd > 2400 || p.fwd < 260) continue;
    const s = Math.min(1.15, p.scale * c.s);
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    for (const [ox, oy, r] of [[-26, 4, 20], [0, -6, 27], [28, 5, 19], [4, 8, 22]]) {
      ctx.beginPath(); ctx.arc(p.x + ox * s, p.y + oy * s, r * s, 0, 6.29); ctx.fill();
    }
  }
  // Birds: two flapping strokes.
  ctx.strokeStyle = "rgba(30,45,66,0.85)";
  ctx.lineWidth = 2;
  for (const b of scatter.birds) {
    const p = project(cam, b.x + Math.sin(time * 0.35 + b.phase) * 90, b.z, b.alt + Math.sin(time + b.phase) * 8);
    if (!p || p.fwd > 900) continue;
    const flap = Math.sin(time * 9 + b.phase) * 6 * Math.max(0.4, p.scale);
    const w = Math.max(5, 13 * p.scale);
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y + flap);
    ctx.quadraticCurveTo(p.x, p.y - 3, p.x + w, p.y + flap);
    ctx.stroke();
  }
}

function drawTag(ctx, x, y, text, colour) {
  ctx.font = "700 15px Trebuchet MS, sans-serif";
  const w = ctx.measureText(text).width + 18;
  ctx.fillStyle = "rgba(12,26,42,0.72)";
  roundRect(ctx, x - w / 2, y - 14, w, 27, 8); ctx.fill();
  ctx.fillStyle = colour;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The aircraft, seen from behind-above, banking with the pilot's roll.
// The engine cowling glows hotter as HEAT climbs: the mechanic, visible.
function drawPlane(ctx, plane, time) {
  const cx = W / 2, cy = H * 0.68 + Math.sin(time * 2.1) * 3 - plane.pitch * 46;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.92);
  const heat = plane.heat / 100;

  // Contrails from the wingtips when fast or in a thermal.
  if (plane.speed > 46 || plane.inThermal) {
    ctx.strokeStyle = plane.inThermal ? "rgba(255,205,130,0.75)" : "rgba(255,255,255,0.55)";
    ctx.lineWidth = 4; ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 168, 6);
      ctx.quadraticCurveTo(side * 196, 44, side * 178, 118);
      ctx.stroke();
    }
  }

  // Tailplane + fin.
  ctx.fillStyle = "#c8432b";
  poly(ctx, [{ x: -64, y: 52 }, { x: 64, y: 52 }, { x: 46, y: 70 }, { x: -46, y: 70 }], "#c8432b");
  poly(ctx, [{ x: -7, y: 58 }, { x: 0, y: 6 }, { x: 9, y: 58 }], "#e05535");

  // Main wings with cream tips and roundels.
  poly(ctx, [{ x: -176, y: -2 }, { x: -34, y: -20 }, { x: -30, y: 8 }, { x: -168, y: 18 }], "#e8eef2");
  poly(ctx, [{ x: 176, y: -2 }, { x: 34, y: -20 }, { x: 30, y: 8 }, { x: 168, y: 18 }], "#e8eef2");
  poly(ctx, [{ x: -176, y: -2 }, { x: -138, y: -8 }, { x: -136, y: 14 }, { x: -168, y: 18 }], "#c8432b");
  poly(ctx, [{ x: 176, y: -2 }, { x: 138, y: -8 }, { x: 136, y: 14 }, { x: 168, y: 18 }], "#c8432b");
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.arc(side * 104, -2, 13, 0, 6.29);
    ctx.fillStyle = "#2f6fb8"; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 104, -2, 6, 0, 6.29);
    ctx.fillStyle = "#ffd23e"; ctx.fill();
  }

  // Fuselage.
  const body = ctx.createLinearGradient(0, -58, 0, 66);
  body.addColorStop(0, "#f6f9fb");
  body.addColorStop(0.55, "#d7e2ea");
  body.addColorStop(1, "#9fb4c4");
  ctx.beginPath();
  ctx.ellipse(0, 4, 31, 66, 0, 0, 6.29);
  ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = "rgba(40,60,80,0.35)"; ctx.lineWidth = 2; ctx.stroke();

  // Canopy glass with a sky reflection.
  ctx.beginPath(); ctx.ellipse(0, -12, 19, 30, 0, 0, 6.29);
  const glass = ctx.createLinearGradient(-16, -42, 16, 18);
  glass.addColorStop(0, "#bfe6ff"); glass.addColorStop(0.5, "#3d7fb8"); glass.addColorStop(1, "#1d4e79");
  ctx.fillStyle = glass; ctx.fill();
  ctx.beginPath(); ctx.ellipse(-6, -24, 6, 14, -0.35, 0, 6.29);
  ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.fill();

  // Engine cowling: dull iron cold, ember-orange at full heat.
  const glow = Math.round(70 + heat * 185);
  ctx.beginPath(); ctx.ellipse(0, -52, 22, 17, 0, 0, 6.29);
  ctx.fillStyle = plane.cutout > 0 ? "#3a3f45" : `rgb(${glow},${Math.round(52 + heat * 60)},36)`;
  ctx.fill();
  if (heat > 0.55 && plane.cutout <= 0) {
    ctx.beginPath(); ctx.ellipse(0, -52, 30, 24, 0, 0, 6.29);
    ctx.fillStyle = `rgba(255,120,40,${(heat - 0.55) * 0.55})`;
    ctx.fill();
  }
  // Exhaust puffs, denser when hot.
  if (plane.throttle > 0.15) {
    ctx.fillStyle = "rgba(240,246,250,0.5)";
    for (let i = 0; i < 4; i++) {
      const t = (time * 2.6 + i * 0.25) % 1;
      ctx.beginPath();
      ctx.arc((i % 2 ? 20 : -20) + Math.sin(time * 7 + i) * 4, -34 + t * 74, 4 + t * 11, 0, 6.29);
      ctx.fill();
    }
  }
  // Propeller blur disc.
  if (plane.cutout <= 0 && plane.throttle > 0.04) {
    ctx.beginPath(); ctx.ellipse(0, -58, 58, 13, 0, 0, 6.29);
    ctx.fillStyle = "rgba(30,40,52,0.28)"; ctx.fill();
    const a = time * 46;
    ctx.strokeStyle = "rgba(24,32,42,0.75)"; ctx.lineWidth = 5; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -54, -58 + Math.sin(a) * 11);
    ctx.lineTo(Math.cos(a) * 54, -58 - Math.sin(a) * 11);
    ctx.stroke();
  }
  ctx.restore();

  // Ground shadow sells altitude.
  const shadowScale = Math.max(0.18, 1 - plane.alt / 700);
  ctx.beginPath();
  ctx.ellipse(cx, H * 0.94, 150 * shadowScale, 20 * shadowScale, 0, 0, 6.29);
  ctx.fillStyle = `rgba(20,40,30,${0.3 * shadowScale})`;
  ctx.fill();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = "rgba(10,24,40,0.78)";
  roundRect(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = "rgba(150,215,255,0.5)"; ctx.lineWidth = 1.5; ctx.stroke();
}

function tape(ctx, x, y, value, step, label, unit, colour) {
  panel(ctx, x, y, 92, 252);
  ctx.fillStyle = "#9fd4ff";
  ctx.font = "700 14px Trebuchet MS, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, x + 46, y + 22);
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 4, y + 32, 84, 182); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    const yy = y + 123 - (v - value) / step * 42;
    ctx.strokeStyle = "rgba(200,235,255,0.65)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 12, yy); ctx.lineTo(x + 30, yy); ctx.stroke();
    ctx.fillStyle = "#eaf6ff"; ctx.font = "600 15px Trebuchet MS, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(String(Math.round(v)), x + 36, yy + 5);
  }
  ctx.restore();
  ctx.fillStyle = colour;
  roundRect(ctx, x + 8, y + 214, 76, 30, 7); ctx.fill();
  ctx.fillStyle = "#0b1c2e";
  ctx.font = "800 18px Trebuchet MS, sans-serif"; ctx.textAlign = "center";
  ctx.fillText(`${Math.round(value)}${unit}`, x + 46, y + 235);
}

function gauge(ctx, cx, cy, r, frac, label, valueText, colour, dangerAt = 2) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29);
  ctx.fillStyle = "rgba(10,24,40,0.85)"; ctx.fill();
  ctx.strokeStyle = "rgba(150,215,255,0.55)"; ctx.lineWidth = 2; ctx.stroke();
  const start = Math.PI * 0.78, sweep = Math.PI * 1.44;
  ctx.beginPath(); ctx.arc(cx, cy, r - 9, start, start + sweep);
  ctx.strokeStyle = "rgba(255,255,255,0.22)"; ctx.lineWidth = 8; ctx.stroke();
  if (dangerAt <= 1) {
    ctx.beginPath(); ctx.arc(cx, cy, r - 9, start + sweep * dangerAt, start + sweep);
    ctx.strokeStyle = "rgba(255,80,60,0.8)"; ctx.lineWidth = 8; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(cx, cy, r - 9, start, start + sweep * Math.max(0, Math.min(1, frac)));
  ctx.strokeStyle = colour; ctx.lineWidth = 8; ctx.lineCap = "round"; ctx.stroke();
  ctx.fillStyle = "#9fd4ff"; ctx.font = "700 12px Trebuchet MS, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, cx, cy - 4);
  ctx.fillStyle = "#ffffff"; ctx.font = "800 19px Trebuchet MS, sans-serif";
  ctx.fillText(valueText, cx, cy + 20);
}

function drawCompass(ctx, plane) {
  const cx = W / 2, y = 16, w = 460;
  panel(ctx, cx - w / 2, y, w, 52);
  const deg = headingDeg(plane.heading);
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - w / 2 + 6, y + 4, w - 12, 44); ctx.clip();
  const names = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
  for (let d = Math.floor((deg - 70) / 15) * 15; d <= deg + 70; d += 15) {
    const norm = ((d % 360) + 360) % 360;
    const x = cx + (d - deg) * 3.1;
    ctx.strokeStyle = "rgba(200,235,255,0.7)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y + 34); ctx.lineTo(x, y + 44); ctx.stroke();
    ctx.fillStyle = names[norm] ? "#ffd23e" : "#d8eefc";
    ctx.font = names[norm] ? "800 18px Trebuchet MS, sans-serif" : "600 13px Trebuchet MS, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(names[norm] || String(norm), x, y + 26);
  }
  ctx.restore();
  ctx.fillStyle = "#ff5a3c";
  ctx.beginPath();
  ctx.moveTo(cx - 8, y + 52); ctx.lineTo(cx + 8, y + 52); ctx.lineTo(cx, y + 40);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffffff"; ctx.font = "800 17px Trebuchet MS, sans-serif"; ctx.textAlign = "center";
  ctx.fillText(`HDG ${String(Math.round(deg)).padStart(3, "0")}°`, cx, y + 74);
}

function drawMinimap(ctx, plane, game) {
  const cx = W - 112, cy = 122, r = 84;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29);
  ctx.fillStyle = "rgba(16,52,74,0.85)"; ctx.fill();
  ctx.strokeStyle = "rgba(150,215,255,0.6)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r - 3, 0, 6.29); ctx.clip();
  ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.82, r * 0.94, 0, 0, 6.29);
  ctx.fillStyle = "#3f7d4e"; ctx.fill();
  const map = (x, z) => [cx + x / 1500 * r, cy - (z - 450) / 1500 * r];
  THERMALS.forEach((th, i) => {
    const [x, y] = map(th.x, th.z);
    ctx.beginPath(); ctx.arc(x, y, 7, 0, 6.29);
    ctx.fillStyle = game.thermalsDone.has(i) ? "#7dff9a" : "#ffb054"; ctx.fill();
  });
  RUNWAYS.forEach((rw, i) => {
    const [x, y] = map(rw.x, rw.z);
    ctx.save(); ctx.translate(x, y); ctx.rotate(rw.heading);
    ctx.fillStyle = game.runwaysDone.has(i) ? "#7dff9a" : "#ffffff";
    ctx.fillRect(-2.5, -11, 5, 22);
    ctx.restore();
  });
  RINGS.forEach((ring, i) => {
    const [x, y] = map(ring.x, ring.z);
    ctx.beginPath(); ctx.arc(x, y, i === game.nextRing ? 6 : 4, 0, 6.29);
    ctx.strokeStyle = i < game.nextRing ? "#7dff9a" : i === game.nextRing ? "#ffd23e" : "#bfe3ff";
    ctx.lineWidth = 2.4; ctx.stroke();
  });
  const [px, py] = map(plane.x, plane.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fillStyle = "#ff5a3c"; ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = "#dff2ff"; ctx.font = "800 14px Trebuchet MS, sans-serif"; ctx.textAlign = "center";
  ctx.fillText("N ↑ ISLES", cx, cy - r - 8);
}

function drawHud(ctx, plane, game) {
  drawCompass(ctx, plane);
  tape(ctx, 18, 220, plane.alt, 50, "ALTITUDE", "m", "#ffd23e");
  tape(ctx, W - 110, 220, plane.speed * 3.6, 40, "AIRSPEED", "", "#7dffc8");
  ctx.fillStyle = "#9fd4ff"; ctx.font = "700 12px Trebuchet MS, sans-serif"; ctx.textAlign = "center";
  ctx.fillText("km/h", W - 64, 488);

  // Mission card.
  panel(ctx, 18, 16, 318, 118);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffd23e"; ctx.font = "800 21px Trebuchet MS, sans-serif";
  ctx.fillText(game.mission.title, 36, 48);
  ctx.fillStyle = "#eaf6ff"; ctx.font = "600 16px Trebuchet MS, sans-serif";
  ctx.fillText(`${game.progress} / ${game.mission.goal} ${game.mission.unit}`, 36, 76);
  ctx.fillText(`Score ${game.score}   Time ${formatTime(game.elapsed)}`, 36, 102);
  // Progress pips.
  for (let i = 0; i < game.mission.goal; i++) {
    ctx.beginPath(); ctx.arc(240 + (i % 6) * 15, 44 + Math.floor(i / 6) * 18, 5.5, 0, 6.29);
    ctx.fillStyle = i < game.progress ? "#7dff9a" : "rgba(255,255,255,0.3)";
    ctx.fill();
  }

  drawMinimap(ctx, plane, game);

  // Bottom instrument cluster: horizon, HEAT, throttle, fuel.
  const by = H - 78;
  panel(ctx, W / 2 - 330, by - 46, 660, 112);
  // Artificial horizon.
  ctx.save();
  ctx.beginPath(); ctx.arc(W / 2 - 252, by + 10, 42, 0, 6.29); ctx.clip();
  ctx.translate(W / 2 - 252, by + 10);
  ctx.rotate(-plane.roll);
  ctx.fillStyle = "#57a8dd"; ctx.fillRect(-60, -60 + plane.pitch * 70, 120, 60);
  ctx.fillStyle = "#7a5a38"; ctx.fillRect(-60, plane.pitch * 70, 120, 60);
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-60, plane.pitch * 70); ctx.lineTo(60, plane.pitch * 70); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(W / 2 - 252, by + 10, 42, 0, 6.29);
  ctx.strokeStyle = "rgba(150,215,255,0.6)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = "#ffd23e"; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 282, by + 10); ctx.lineTo(W / 2 - 262, by + 10);
  ctx.moveTo(W / 2 - 242, by + 10); ctx.lineTo(W / 2 - 222, by + 10);
  ctx.stroke();

  const heatColour = plane.heat > 82 ? "#ff4a30" : plane.heat > 58 ? "#ff9a3c" : "#ffd23e";
  gauge(ctx, W / 2 - 118, by + 10, 46, plane.heat / 100, "ENGINE HEAT",
    plane.cutout > 0 ? "CUT!" : `${Math.round(plane.heat)}°`, heatColour, 0.82);
  gauge(ctx, W / 2 + 8, by + 10, 46, plane.throttle, "THROTTLE",
    `${Math.round(plane.throttle * 100)}%`, "#7dffc8");
  gauge(ctx, W / 2 + 134, by + 10, 46, plane.fuel / 100, "FUEL",
    `${Math.round(plane.fuel)}%`, plane.fuel < 22 ? "#ff4a30" : "#8fd0ff", 0);
  // Vertical speed readout.
  ctx.fillStyle = "#9fd4ff"; ctx.font = "700 12px Trebuchet MS, sans-serif"; ctx.textAlign = "center";
  ctx.fillText("VERT SPEED", W / 2 + 252, by - 14);
  ctx.fillStyle = plane.vspeed >= 0 ? "#7dff9a" : "#ffb0a0";
  ctx.font = "800 25px Trebuchet MS, sans-serif";
  ctx.fillText(`${plane.vspeed >= 0 ? "+" : ""}${plane.vspeed.toFixed(1)} m/s`, W / 2 + 252, by + 18);
  if (plane.inThermal) {
    ctx.fillStyle = "#ffd28a"; ctx.font = "800 16px Trebuchet MS, sans-serif";
    ctx.fillText("THERMAL LIFT · COOLING", W / 2 + 252, by + 44);
  }

  // Centre warnings.
  const warn = plane.cutout > 0 ? "ENGINE CUT — GLIDE TO A THERMAL"
    : plane.heat > 86 ? "OVERHEAT! THROTTLE BACK OR FIND A THERMAL"
    : plane.stalled ? "STALL — NOSE DOWN, GAIN SPEED"
    : plane.fuel < 15 ? "LOW FUEL — LAND TO REFUEL" : "";
  if (warn) {
    ctx.font = "800 24px Trebuchet MS, sans-serif";
    const w = ctx.measureText(warn).width + 36;
    ctx.fillStyle = "rgba(120,18,8,0.85)";
    roundRect(ctx, W / 2 - w / 2, 108, w, 42, 10); ctx.fill();
    ctx.fillStyle = "#ffe9e2"; ctx.textAlign = "center";
    ctx.fillText(warn, W / 2, 137);
  }
  if (game.toast && game.toastT > 0) {
    ctx.font = "800 30px Trebuchet MS, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(10,24,40,0.65)";
    const w = ctx.measureText(game.toast).width + 44;
    roundRect(ctx, W / 2 - w / 2, 160, w, 50, 12); ctx.fill();
    ctx.fillStyle = "#ffd23e";
    ctx.fillText(game.toast, W / 2, 195);
  }
}

export function formatTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function drawScene(ctx, plane, game, scatter, time) {
  const cam = makeCamera(plane);
  const horizon = drawSky(ctx, cam, time);
  ctx.save();
  // Roll the whole world a little against the bank: camera follows, not fights.
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-plane.roll * 0.16);
  ctx.translate(-W / 2, -H / 2);
  drawGround(ctx, cam, horizon);
  RUNWAYS.forEach((rw, i) => drawRunway(ctx, cam, rw, game.runwaysDone.has(i), time));
  THERMALS.forEach((th, i) => drawThermal(ctx, cam, th, game.thermalsDone.has(i), time));
  drawScatter(ctx, cam, scatter, time);
  RINGS.forEach((ring, i) => drawRing(ctx, cam, ring, i,
    i < game.nextRing ? "done" : i === game.nextRing ? "next" : "todo", time));
  ctx.restore();
  drawPlane(ctx, plane, time);
  drawHud(ctx, plane, game);
}
