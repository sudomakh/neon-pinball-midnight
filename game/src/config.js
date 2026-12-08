// NEON PINBALL: Midnight Circuit — table constants and scoring rules.
// One file, one job: every number the physics, the stage and the HUD agree on.

export const TABLE = {
  halfWidth: 23, // playfield x from -23 to 23
  length: 96, // playfield y from 0 (drain) to 96 (top arch)
  ballRadius: 1.15,
  gravity: 62, // units / s^2, pulling the ball toward the drain
  maxBallSpeed: 320,
  flipperLength: 7.2,
  flipperRestDeg: -27, // tip below horizontal, pointing at the drain gap
  flipperUpDeg: 30, // tip raised, throwing the ball up-table
  flipperSwingMs: 55, // how fast a flipper snaps up
  plungerX: 21.25, // centre of the launch lane (right edge)
  plungerWallX: 19.5, // divider between the launch lane and the playfield
  plungerTopY: 76, // divider ends here; the arch takes the ball left
  ballSaveSeconds: 12, // a drained ball inside this window is saved
};

export const SCORE = {
  bumper: 100,
  sling: 50,
  lane: 150, // a rollover lane lights its NEON letter
  target: 250, // a drop target
  ramp: 500,
  jackpotBase: 5000,
  missionComplete: 10000,
  extraBallAt: 25000, // score threshold for the one score extra ball
  maxMultiplier: 5,
};

export const COLORS = {
  magenta: 0xff2ea6,
  magentaCss: '#ff2ea6',
  cyan: 0x22e6ff,
  cyanCss: '#22e6ff',
  yellow: 0xffd500,
  yellowCss: '#ffd500',
  violet: 0x8b5cff,
  violetCss: '#8b5cff',
  tableTop: '#0b0b1e',
  tableEdge: '#141432',
};

// Bumper caps: position, light colour, letter shown on the cap.
export const BUMPERS = [
  { x: -9, y: 70, r: 2.6, color: COLORS.magenta, letter: 'M' },
  { x: 0, y: 76, r: 2.6, color: COLORS.cyan, letter: 'C' },
  { x: 9, y: 70, r: 2.6, color: COLORS.yellow, letter: 'X' },
];

// The five drop targets across the middle of the table.
export const TARGETS = [
  { x: -12, y: 56 },
  { x: -6, y: 56 },
  { x: 0, y: 56 },
  { x: 6, y: 56 },
  { x: 12, y: 56 },
];
export const TARGET_HALF_WIDTH = 1.8;

// Rollover lanes under the top arch: lighting N-E-O-N raises the multiplier.
export const LANES = [
  { x: -13.5, y: 85, letter: 'N' },
  { x: -4.5, y: 88.5, letter: 'E' },
  { x: 4.5, y: 88.5, letter: 'O' },
  { x: 13.5, y: 85, letter: 'N' },
];
export const LANE_RADIUS = 1.7;

// The jackpot target sits just above the drop-target bank.
export const JACKPOT_TARGET = { x: 0, y: 65, r: 2.1 };

// The ramp mouth: a fast ball moving up-table here rides the ramp.
export const RAMP_SENSOR = { x: -19, y: 44, r: 3.2 };
export const RAMP_MIN_UP_SPEED = 90;

// The ramp's 3D path (table coords + height above the playfield).
export const RAMP_PATH = [
  { x: -19, y: 44, z: 1.5 },
  { x: -21.5, y: 58, z: 5 },
  { x: -19, y: 74, z: 8 },
  { x: -9, y: 87, z: 9.5 },
  { x: 6, y: 88, z: 9.5 },
  { x: 16, y: 80, z: 8 },
  { x: 18.5, y: 62, z: 5 },
  { x: 17.5, y: 42, z: 2 },
  { x: 16.5, y: 28, z: 1.5 },
];
export const RAMP_SECONDS = 1.15;

// Mission stages, in order: light NEON, drop every target, hit the jackpot.
export const MISSION_STAGES = ['NEON', 'TARGETS', 'JACKPOT'];
