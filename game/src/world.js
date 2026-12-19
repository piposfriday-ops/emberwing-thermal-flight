// Emberwing archipelago: 12 rings, 7 thermals, 3 runways on one honest map.
// Coordinates are metres: x east, z north, alt up. Heading 0 faces north (+z).

export const WORLD = {
  name: "Emberwing Isles",
  ringCount: 12,
  thermalCount: 7,
  runwayCount: 3,
  ceiling: 620,
  start: { x: 0, z: -420, alt: 150, heading: 0 },
};

export const RINGS = [
  { x: 0,    z: -180, alt: 165, r: 34 },
  { x: 90,   z: 60,   alt: 205, r: 32 },
  { x: 260,  z: 300,  alt: 255, r: 32 },
  { x: 470,  z: 470,  alt: 300, r: 30 },
  { x: 640,  z: 760,  alt: 270, r: 30 },
  { x: 520,  z: 1080, alt: 340, r: 30 },
  { x: 240,  z: 1280, alt: 390, r: 28 },
  { x: -80,  z: 1420, alt: 360, r: 28 },
  { x: -420, z: 1330, alt: 300, r: 30 },
  { x: -660, z: 1040, alt: 250, r: 30 },
  { x: -620, z: 680,  alt: 210, r: 32 },
  { x: -340, z: 320,  alt: 180, r: 34 },
];

export const THERMALS = [
  { x: 150,  z: 180,  r: 95,  lift: 15, name: "Kettle" },
  { x: 560,  z: 620,  r: 105, lift: 18, name: "Forge" },
  { x: 360,  z: 1180, r: 100, lift: 17, name: "Chimney" },
  { x: -240, z: 1400, r: 110, lift: 19, name: "Anvil" },
  { x: -560, z: 880,  r: 95,  lift: 15, name: "Bellows" },
  { x: -480, z: 460,  r: 90,  lift: 14, name: "Ember" },
  { x: -120, z: -60,  r: 85,  lift: 13, name: "Hearth" },
];

export const RUNWAYS = [
  { x: 0,    z: -560, heading: 0,    length: 340, width: 42, name: "Hearth Strip" },
  { x: 760,  z: 980,  heading: -0.6, length: 320, width: 40, name: "Forge Field" },
  { x: -760, z: 1180, heading: 0.7,  length: 320, width: 40, name: "Anvil Air" },
];

export const MISSIONS = [
  {
    id: "rings", key: "1", title: "RING RUN",
    brief: "Thread all 12 rings in order. Full throttle cooks the engine — detour through a thermal to cool it.",
    goal: 12, unit: "rings",
  },
  {
    id: "thermals", key: "2", title: "THERMAL POST",
    brief: "Touch all 7 thermals. Each one lifts you and sheds engine heat: climb for free, glide between them.",
    goal: 7, unit: "thermals",
  },
  {
    id: "runways", key: "3", title: "RUNWAY HOP",
    brief: "Land on all 3 strips: low, slow and lined up. Every landing refuels and cools the engine.",
    goal: 3, unit: "landings",
  },
];

// Deterministic scatter so every pilot flies the same isles.
function seeded(n) {
  let s = n >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildScatter() {
  const rnd = seeded(20261219);
  const trees = [], rocks = [], houses = [], clouds = [], birds = [];
  for (let i = 0; i < 260; i++) {
    trees.push({ x: -1150 + rnd() * 2300, z: -750 + rnd() * 2450, s: 0.7 + rnd() * 1.1, hue: rnd() });
  }
  for (let i = 0; i < 70; i++) {
    rocks.push({ x: -1150 + rnd() * 2300, z: -750 + rnd() * 2450, s: 0.6 + rnd() * 1.6 });
  }
  const villages = [[180, -320], [640, 860], [-640, 1060], [-260, 560], [420, 240]];
  for (const [vx, vz] of villages) {
    for (let i = 0; i < 9; i++) {
      houses.push({ x: vx + (rnd() - 0.5) * 190, z: vz + (rnd() - 0.5) * 190, s: 0.8 + rnd() * 0.7, roof: rnd() });
    }
  }
  for (let i = 0; i < 46; i++) {
    clouds.push({ x: -1400 + rnd() * 2800, z: -900 + rnd() * 2900, alt: 430 + rnd() * 220, s: 0.7 + rnd() * 1.8 });
  }
  for (let i = 0; i < 14; i++) {
    birds.push({ x: -800 + rnd() * 1600, z: -400 + rnd() * 1900, alt: 220 + rnd() * 180, phase: rnd() * 6.28 });
  }
  return { trees, rocks, houses, clouds, birds };
}

// Ground height is gentle: beaches at 0, hills inland. Landing strips sit flat.
export function groundHeight(x, z) {
  const d = Math.hypot(x, z - 450);
  const island = Math.max(0, 1 - d / 1350);
  return island * island * 46 + Math.max(0, Math.sin(x * 0.004) * Math.cos(z * 0.0035)) * 26 * island;
}

export function fieldColour(cx, cz) {
  const palette = ["#69a854", "#7cb45c", "#5d9c52", "#93bd63", "#c9b96a", "#79ad6b", "#4f9455"];
  const h = Math.abs(Math.sin(cx * 127.1 + cz * 311.7) * 43758.5453) % 1;
  return palette[Math.floor(h * palette.length)];
}

export function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function headingDeg(heading) {
  return ((heading * 180 / Math.PI) % 360 + 360) % 360;
}
