// EMBERWING — 12 rings, 7 thermals, 1 overheating engine.
// The one mechanic: full throttle cooks the engine. Thermals are the cure —
// they lift the aircraft and shed heat, so fast flying means planning
// thermal stops instead of holding the throttle open.

import { RINGS, THERMALS, RUNWAYS, MISSIONS, WORLD, buildScatter, groundHeight, angleWrap } from "./world.js";
import { drawScene, roundRect, formatTime } from "./render.js";
import {
  startAudio, updateAudio, chimeRing, chimeThermal, chimeLand,
  buzzStall, thudCrash, fanfare,
} from "./audio.js";

const canvas = document.getElementById("sky");
const ctx = canvas.getContext("2d");
const W = 1280, H = 720;
const scatter = buildScatter();
const params = new URLSearchParams(location.search);
const shot = params.get("shot");

const keys = new Set();
let mouse = null;

function freshPlane() {
  return {
    x: WORLD.start.x, z: WORLD.start.z, alt: WORLD.start.alt,
    heading: WORLD.start.heading, pitch: 0, roll: 0,
    speed: 38, vspeed: 0, throttle: 0.55,
    heat: 34, fuel: 100, cutout: 0, inThermal: false, stalled: false,
  };
}

function freshGame(missionIndex = 0) {
  return {
    state: "title",
    mission: MISSIONS[missionIndex],
    missionIndex,
    progress: 0,
    nextRing: 0,
    thermalsDone: new Set(),
    runwaysDone: new Set(),
    score: 0,
    elapsed: 0,
    toast: "",
    toastT: 0,
    muted: false,
    endReason: "",
    best: Number(localStorage.getItem("emberwing-best") || 0),
  };
}

let plane = freshPlane();
let game = freshGame(0);

function toast(text) {
  game.toast = text;
  game.toastT = 2.6;
}

function startMission(index) {
  plane = freshPlane();
  const muted = game.muted;
  game = freshGame(index);
  game.muted = muted;
  game.state = "fly";
  startAudio();
  toast(`${game.mission.title} — ${game.mission.goal} ${game.mission.unit}`);
}

function completeMission() {
  game.state = "complete";
  const timeBonus = Math.max(0, 900 - Math.floor(game.elapsed) * 3);
  game.score += timeBonus;
  if (game.score > game.best) {
    game.best = game.score;
    localStorage.setItem("emberwing-best", String(game.best));
  }
  fanfare();
}

function crash(reason) {
  game.state = "crashed";
  game.endReason = reason;
  thudCrash();
}

// --- Input -----------------------------------------------------------------

addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  keys.add(k);
  startAudio();
  if (game.state === "title" || game.state === "complete" || game.state === "crashed") {
    if (k === "1" || k === "2" || k === "3") startMission(Number(k) - 1);
    else if (k === "enter" || k === " ") startMission(game.missionIndex);
    return;
  }
  if (k === "p" || k === "escape") game.state = game.state === "paused" ? "fly" : "paused";
  if (k === "r") startMission(game.missionIndex);
  if (k === "m") game.muted = !game.muted;
  if (k === "1" || k === "2" || k === "3") startMission(Number(k) - 1);
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

canvas.addEventListener("pointermove", (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse = {
    x: ((e.clientX - rect.left) / rect.width - 0.5) * 2,
    y: ((e.clientY - rect.top) / rect.height - 0.5) * 2,
  };
});
canvas.addEventListener("pointerleave", () => { mouse = null; });
canvas.addEventListener("pointerdown", () => {
  startAudio();
  if (game.state !== "fly" && game.state !== "paused") startMission(game.missionIndex);
});

// --- Flight model ----------------------------------------------------------

function step(dt) {
  game.elapsed += dt;
  if (game.toastT > 0) game.toastT -= dt;

  // Controls: keyboard first, mouse as a gentle stick.
  let bankInput = 0, pitchInput = 0;
  if (keys.has("arrowleft") || keys.has("a")) bankInput -= 1;
  if (keys.has("arrowright") || keys.has("d")) bankInput += 1;
  if (keys.has("arrowup")) pitchInput += 1;    // pull back: climb
  if (keys.has("arrowdown")) pitchInput -= 1;  // push: dive
  if (mouse && bankInput === 0) bankInput = Math.max(-1, Math.min(1, mouse.x * 1.15));
  if (mouse && pitchInput === 0) pitchInput = Math.max(-1, Math.min(1, -mouse.y * 0.9));

  if (keys.has("w")) plane.throttle = Math.min(1, plane.throttle + dt * 0.55);
  if (keys.has("s")) plane.throttle = Math.max(0, plane.throttle - dt * 0.55);
  const braking = keys.has(" ");

  const targetRoll = bankInput * 0.95;
  plane.roll += (targetRoll - plane.roll) * Math.min(1, dt * 4.2);
  const targetPitch = pitchInput * 0.42;
  plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 3.4);

  // Turn rate grows with bank, eases off at very high speed.
  plane.heading = angleWrap(plane.heading + Math.sin(plane.roll) * dt * (30 / Math.max(22, plane.speed)) * 1.55);

  // Speed: throttle pulls toward its cruise, pitch trades speed for height.
  const enginePower = plane.cutout > 0 || plane.fuel <= 0 ? 0 : plane.throttle;
  const cruise = 16 + enginePower * 62;
  plane.speed += (cruise - plane.speed) * dt * 0.32;
  plane.speed -= Math.sin(plane.pitch) * dt * 21;
  if (braking) plane.speed -= dt * 17;
  plane.speed = Math.max(6, Math.min(96, plane.speed));

  plane.stalled = plane.speed < 21;
  if (plane.stalled && Math.random() < dt * 2.2) buzzStall();

  // Thermals: lift + cooling, the heart of the game.
  plane.inThermal = false;
  let thermalLift = 0;
  THERMALS.forEach((th, i) => {
    const d = Math.hypot(plane.x - th.x, plane.z - th.z);
    if (d < th.r && plane.alt < 560) {
      plane.inThermal = true;
      thermalLift = Math.max(thermalLift, th.lift * (1 - d / th.r * 0.45));
      if (!game.thermalsDone.has(i)) {
        game.thermalsDone.add(i);
        game.score += 120;
        chimeThermal();
        toast(`${th.name} thermal! +${th.lift} m/s, engine cooling`);
        if (game.mission.id === "thermals") {
          game.progress = game.thermalsDone.size;
          if (game.progress >= game.mission.goal) completeMission();
        }
      }
    }
  });

  // Vertical speed: pitch climb, sink when slow or stalled, thermal lift.
  const sink = plane.stalled ? -13 : -2.2 - Math.max(0, 30 - plane.speed) * 0.12;
  plane.vspeed = Math.sin(plane.pitch) * plane.speed * 0.82 + sink + thermalLift
    + (braking ? -2.5 : 0);
  plane.alt += plane.vspeed * dt;
  plane.alt = Math.min(WORLD.ceiling, plane.alt);

  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * plane.speed * dt;
  // Soft world edge: a gentle headwind turns you back.
  const edge = Math.hypot(plane.x, plane.z - 450);
  if (edge > 1650) {
    const home = Math.atan2(-plane.x, 450 - plane.z);
    plane.heading += angleWrap(home - plane.heading) * dt * 0.5;
    toast("Headwind — turning back to the isles");
  }

  // HEAT: the mechanic. High throttle cooks, thermals and idle cool.
  if (plane.cutout > 0) {
    plane.cutout -= dt;
    plane.heat = Math.max(38, plane.heat - dt * 13);
    if (plane.cutout <= 0) toast("Engine relit — mind the heat");
  } else {
    const heating = Math.max(0, plane.throttle - 0.58) * 26;
    const cooling = 3.4 + (plane.inThermal ? 17 : 0) + Math.max(0, 0.4 - plane.throttle) * 9;
    plane.heat += (heating - cooling) * dt;
    plane.heat = Math.max(8, Math.min(104, plane.heat));
    if (plane.heat >= 100) {
      plane.cutout = 4.5;
      plane.scorePenalty = true;
      game.score = Math.max(0, game.score - 150);
      toast("OVERHEATED — engine cut for 4.5 s");
    }
  }
  if (plane.fuel > 0) plane.fuel = Math.max(0, plane.fuel - dt * (0.16 + plane.throttle * 0.62));

  checkRings();
  checkLanding();

  const ground = groundHeight(plane.x, plane.z);
  if (plane.alt <= ground + 2 && game.state === "fly") {
    if (plane.speed < 30 && Math.abs(plane.vspeed) < 7 && nearRunway()) {
      plane.alt = ground + 3;
    } else {
      crash(plane.speed >= 30
        ? "Too fast into the ground. Land slow, lined up on a strip."
        : "Hard arrival. Flare with ↑ and brake with Space.");
    }
  }
  updateAudio(enginePower, plane.speed, plane.inThermal, game.muted);
}

function checkRings() {
  const ring = RINGS[game.nextRing];
  if (!ring) return;
  const d = Math.hypot(plane.x - ring.x, plane.z - ring.z);
  const dz = Math.abs(plane.alt - ring.alt);
  if (d < ring.r * 0.92 && dz < ring.r * 0.95) {
    game.nextRing += 1;
    game.score += 250 + Math.round(Math.max(0, 60 - dz));
    chimeRing();
    if (game.mission.id === "rings") {
      game.progress = game.nextRing;
      if (game.progress >= game.mission.goal) { completeMission(); return; }
    }
    toast(`Ring ${game.nextRing} of 12 — next ring lit gold`);
  }
}

function nearRunway() {
  return RUNWAYS.some((rw) => Math.hypot(plane.x - rw.x, plane.z - rw.z) < rw.length * 0.62);
}

function checkLanding() {
  if (plane.alt > 26) return;
  RUNWAYS.forEach((rw, i) => {
    const dx = plane.x - rw.x, dz = plane.z - rw.z;
    const along = dx * Math.sin(rw.heading) + dz * Math.cos(rw.heading);
    const side = dx * Math.cos(rw.heading) - dz * Math.sin(rw.heading);
    const aligned = Math.abs(angleWrap(plane.heading - rw.heading)) < 0.42
      || Math.abs(angleWrap(plane.heading - rw.heading - Math.PI)) < 0.42;
    if (Math.abs(along) < rw.length / 2 && Math.abs(side) < rw.width / 2
        && aligned && plane.speed < 34 && plane.vspeed > -8 && plane.alt < 18) {
      plane.fuel = 100;
      plane.heat = Math.min(plane.heat, 30);
      plane.cutout = 0;
      if (!game.runwaysDone.has(i)) {
        game.runwaysDone.add(i);
        game.score += 300;
        chimeLand();
        toast(`Landed at ${rw.name} — refuelled, engine cool`);
        if (game.mission.id === "runways") {
          game.progress = game.runwaysDone.size;
          if (game.progress >= game.mission.goal) completeMission();
        }
      }
    }
  });
}

// --- Screens ---------------------------------------------------------------

function drawTitle(time) {
  drawScene(ctx, plane, game, scatter, time);
  ctx.fillStyle = "rgba(8,20,36,0.42)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd23e";
  ctx.font = "900 92px Trebuchet MS, sans-serif";
  ctx.shadowColor = "rgba(255,140,40,0.8)"; ctx.shadowBlur = 26;
  ctx.fillText("EMBERWING", W / 2, 158);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 27px Trebuchet MS, sans-serif";
  ctx.fillText("12 rings · 7 thermals · 1 overheating engine", W / 2, 202);
  ctx.font = "600 19px Trebuchet MS, sans-serif";
  ctx.fillStyle = "#d8eefc";
  ctx.fillText("Full throttle cooks the engine. Thermals lift you and cool it — plan your stops.", W / 2, 236);

  MISSIONS.forEach((m, i) => {
    const x = W / 2 - 470 + i * 322, y = 286;
    ctx.fillStyle = "rgba(10,26,44,0.88)";
    roundRect(ctx, x, y, 296, 196, 16); ctx.fill();
    ctx.strokeStyle = i === 0 ? "#ffd23e" : "rgba(150,215,255,0.55)";
    ctx.lineWidth = i === 0 ? 3 : 1.6; ctx.stroke();
    ctx.fillStyle = "#ffd23e"; ctx.font = "800 24px Trebuchet MS, sans-serif";
    ctx.fillText(`[${m.key}] ${m.title}`, x + 148, y + 44);
    ctx.fillStyle = "#eaf6ff"; ctx.font = "600 16.5px Trebuchet MS, sans-serif";
    wrapText(m.brief, x + 148, y + 82, 252, 23);
  });

  ctx.fillStyle = "#ffffff"; ctx.font = "800 23px Trebuchet MS, sans-serif";
  ctx.fillText("Press 1, 2 or 3 to fly", W / 2, 548);
  ctx.font = "600 17px Trebuchet MS, sans-serif"; ctx.fillStyle = "#cfe9fa";
  ctx.fillText("W/S throttle · ←→ bank · ↑ climb · ↓ dive · mouse steers · Space flap-brake · P pause · M mute", W / 2, 584);
  if (game.best > 0) ctx.fillText(`Best score ${game.best}`, W / 2, 618);
}

function wrapText(text, cx, y, maxWidth, lineHeight) {
  const words = text.split(" ");
  let line = "", yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, cx, yy);
      yy += lineHeight;
      line = word;
    } else line = trial;
  }
  if (line) ctx.fillText(line, cx, yy);
}

function drawEnd(time) {
  drawScene(ctx, plane, game, scatter, time);
  ctx.fillStyle = "rgba(8,20,36,0.55)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  const won = game.state === "complete";
  ctx.fillStyle = won ? "#7dff9a" : "#ff8a70";
  ctx.font = "900 68px Trebuchet MS, sans-serif";
  ctx.fillText(won ? "SORTIE COMPLETE" : "DOWN IN THE ISLES", W / 2, 238);
  ctx.fillStyle = "#ffffff"; ctx.font = "700 25px Trebuchet MS, sans-serif";
  ctx.fillText(won
    ? `${game.mission.title} done in ${formatTime(game.elapsed)}`
    : game.endReason, W / 2, 292);
  ctx.font = "600 21px Trebuchet MS, sans-serif"; ctx.fillStyle = "#d8eefc";
  ctx.fillText(`Score ${game.score} · Best ${game.best} · Rings ${game.nextRing}/12 · Thermals ${game.thermalsDone.size}/7 · Landings ${game.runwaysDone.size}/3`, W / 2, 342);
  ctx.fillStyle = "#ffd23e"; ctx.font = "800 24px Trebuchet MS, sans-serif";
  ctx.fillText("Press 1, 2 or 3 to fly again", W / 2, 420);
}

function drawPaused(time) {
  drawScene(ctx, plane, game, scatter, time);
  ctx.fillStyle = "rgba(8,20,36,0.5)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff"; ctx.font = "900 58px Trebuchet MS, sans-serif";
  ctx.fillText("PAUSED", W / 2, 330);
  ctx.font = "700 21px Trebuchet MS, sans-serif"; ctx.fillStyle = "#d8eefc";
  ctx.fillText("P resume · R restart · 1/2/3 change mission", W / 2, 378);
}

// Screenshot presets: real game states, posed for the dossier cover shots.
// ?shot=1 cover chase · 2 title/missions · 3 thermal climb · 4 runway final
function poseShot(n) {
  if (n === 2) {
    plane = { ...freshPlane(), x: 60, z: -60, alt: 210, heading: 0.18, roll: 0.34, pitch: 0.08, speed: 52, throttle: 0.72, heat: 57 };
    game = freshGame(0);
    game.state = "title";
    game.nextRing = 1; game.progress = 1; game.score = 310;
    return;
  }
  plane = freshPlane();
  game = freshGame(0);
  game.state = "fly";
  if (n === 1) {
    Object.assign(plane, { x: -26, z: -452, alt: 152, heading: 0.05, roll: 0.3, pitch: 0.1, speed: 54, vspeed: 4.2, throttle: 0.78, heat: 66, fuel: 88 });
    game.nextRing = 0; game.progress = 0; game.score = 0; game.elapsed = 24;
    toast("Ring 1 of 12 — next ring lit gold");
  } else if (n === 3) {
    Object.assign(plane, { x: 118, z: 96, alt: 238, heading: 0.42, roll: -0.55, pitch: 0.22, speed: 44, vspeed: 16.4, throttle: 0.32, heat: 41, fuel: 74, inThermal: true });
    game.nextRing = 2; game.progress = 2; game.score = 760; game.elapsed = 96;
    game.thermalsDone.add(0);
    toast("Kettle thermal! +15 m/s, engine cooling");
  } else if (n === 4) {
    game = freshGame(2);
    game.state = "fly";
    Object.assign(plane, { x: 6, z: -820, alt: 74, heading: 0.02, roll: 0.06, pitch: -0.12, speed: 29, vspeed: -3.4, throttle: 0.28, heat: 38, fuel: 46 });
    game.nextRing = 5; game.score = 1180; game.elapsed = 214;
    game.runwaysDone.add(1);
    game.progress = 1;
    toast("Final approach — Hearth Strip, slow and lined up");
  }
  game.toastT = 9;
}

if (shot) poseShot(Number(shot));

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const time = now / 1000;
  if (game.state === "fly" && !shot) step(dt);
  else if (game.state === "title" && !shot) {
    // Slow scenic drift behind the title.
    plane.heading += dt * 0.045;
    plane.x += Math.sin(plane.heading) * 16 * dt;
    plane.z += Math.cos(plane.heading) * 16 * dt;
    plane.roll = Math.sin(time * 0.5) * 0.3;
  }
  if (game.state === "title") drawTitle(time);
  else if (game.state === "paused") drawPaused(time);
  else if (game.state === "complete" || game.state === "crashed") drawEnd(time);
  else drawScene(ctx, plane, game, scatter, time);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
