// NEON PINBALL: Midnight Circuit — the table physics.
// Pure numbers, no DOM and no three.js: the ball lives in table coordinates
// (x across, y up-table from the drain), gravity pulls it toward y = 0, and
// the stage in table.js renders whatever this module reports. A Node test can
// import this file and simulate thousands of steps without a browser.

import {
  BUMPERS, JACKPOT_TARGET, LANES, LANE_RADIUS, RAMP_MIN_UP_SPEED, RAMP_PATH, RAMP_SECONDS,
  RAMP_SENSOR, SCORE, TABLE, TARGETS, TARGET_HALF_WIDTH,
} from './config.js';

const TAU = Math.PI * 2;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dist2(ax, ay, bx, by) { const dx = ax - bx; const dy = ay - by; return dx * dx + dy * dy; }

/** A wall segment the ball bounces off: {x1,y1,x2,y2,kick?,sling?}. */
function seg(x1, y1, x2, y2, extra = {}) {
  return { x1, y1, x2, y2, ...extra };
}

/** The top arch, approximated by segments of a half-ellipse. Dead bounce: the
 * ball should roll along the arch through the lanes, not ricochet across. */
function archSegments() {
  const out = [];
  const cx = 0; const cy = 78; const rx = 23; const ry = 14;
  const steps = 12;
  let prev = { x: rx, y: cy };
  for (let i = 1; i <= steps; i += 1) {
    const a = (i / steps) * Math.PI;
    const p = { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
    out.push(seg(prev.x, prev.y, p.x, p.y, { rest: 0.12 }));
    prev = p;
  }
  return out;
}

/** Build every static wall segment of the table (mirrored where it matters). */
export function buildWalls() {
  const W = TABLE.halfWidth;
  const walls = [
    // Outer side walls.
    seg(-W, 14, -W, 78),
    seg(W, 4, W, 78),
    // Plunger lane: divider wall and the plate the ball rests on.
    seg(TABLE.plungerWallX, 4, TABLE.plungerWallX, TABLE.plungerTopY),
    seg(TABLE.plungerWallX, 4, W, 4),
    // Top arch.
    ...archSegments(),
    // Outlane dividers (the gap beside each is the outlane drain).
    seg(-17.5, 2, -17.5, 14),
    seg(17.5, 2, 17.5, 14),
    // Slingshots: a kicking face and a lower guide that feeds the flipper.
    seg(-16.5, 22, -10.5, 16, { sling: 'left' }),
    seg(-10.5, 16, -12.5, 9),
    seg(16.5, 22, 10.5, 16, { sling: 'right' }),
    seg(10.5, 16, 12.5, 9),
    // A short deflector at the top of the plunger divider, tipping the ball
    // left out of the launch lane and into the rollover lanes.
    seg(TABLE.plungerWallX, TABLE.plungerTopY, 16, 82),
    // Orbit guides: a ball coming down either side wall is fed back into
    // play above the slingshots, instead of dropping straight to an outlane.
    seg(-23, 34, -16, 24),
    seg(19.5, 34, 16, 24),
  ];
  return walls;
}

/**
 * A flipper: a pivoting segment. `side` is 'left' or 'right'; the angle is
 * measured from the horizontal, positive when the tip is raised up-table.
 * The flipper snaps up in flipperSwingMs and falls back a little slower.
 */
export function createFlipper(side) {
  const sign = side === 'left' ? 1 : -1;
  const pivotX = sign * 7.5;
  return {
    side,
    pivotX,
    pivotY: 6,
    length: TABLE.flipperLength,
    angle: (TABLE.flipperRestDeg * Math.PI) / 180,
    targetAngle: (TABLE.flipperRestDeg * Math.PI) / 180,
    restAngle: (TABLE.flipperRestDeg * Math.PI) / 180,
    upAngle: (TABLE.flipperUpDeg * Math.PI) / 180,
    angularVelocity: 0,
    active: false,
    // Tip in table coordinates, given the current angle.
    tip() {
      const dir = this.side === 'left' ? 1 : -1;
      return {
        x: this.pivotX + dir * this.length * Math.cos(this.angle),
        y: this.pivotY + this.length * Math.sin(this.angle),
      };
    },
    setActive(on) {
      this.active = on;
      this.targetAngle = on ? this.upAngle : this.restAngle;
    },
    step(dt) {
      const swing = (this.upAngle - this.restAngle) / (TABLE.flipperSwingMs / 1000);
      const speed = this.active ? swing : swing * 0.55;
      const prev = this.angle;
      if (this.angle < this.targetAngle) this.angle = Math.min(this.targetAngle, this.angle + speed * dt);
      else if (this.angle > this.targetAngle) this.angle = Math.max(this.targetAngle, this.angle - speed * dt);
      this.angularVelocity = (this.angle - prev) / Math.max(dt, 1e-6);
    },
  };
}

export function createBall() {
  return {
    x: TABLE.plungerX, y: 8, vx: 0, vy: 0, r: TABLE.ballRadius,
    inPlunger: true, // resting on the plunger plate, awaiting launch
    onRamp: false, rampT: 0, rampFrom: null,
    trail: [], // last table positions, for the motion trail
  };
}

/** Fresh per-ball lamps and mission state. */
export function createTableState() {
  return {
    bumpers: BUMPERS.map(() => ({ flash: 0 })),
    targetsDown: TARGETS.map(() => false),
    lanesLit: LANES.map(() => false),
    jackpotLit: false,
    slingFlash: { left: 0, right: 0 },
    rampFlash: 0,
  };
}

/**
 * The whole game state. `events` collects what happened this step so the
 * HUD and the sound layer can react: {type, ...} with types bumper, sling,
 * lane, target, ramp, jackpot, drain, launch, multUp, mission, extraBall.
 */
export function createGame() {
  return {
    walls: buildWalls(),
    ball: createBall(),
    leftFlipper: createFlipper('left'),
    rightFlipper: createFlipper('right'),
    table: createTableState(),
    score: 0,
    hiScore: 0,
    multiplier: 1,
    ballsLeft: 3, // balls after the one in play
    ballNumber: 1,
    ballAge: 0, // seconds since this ball was served
    ballSaveUntil: 0,
    ballSaveUsed: false, // one save per served ball; a saved ball gets none
    extraBallAwarded: false,
    missionStage: 0, // 0 NEON, 1 TARGETS, 2 JACKPOT, 3 done (resets)
    missionValue: 1, // grows each completed mission
    jackpotValue: SCORE.jackpotBase,
    phase: 'title', // title | plunger | play | ramp | over
    plungerCharge: 0,
    plungerCharging: false,
    events: [],
    stuckTimer: 0,
    time: 0,
  };
}

function addScore(game, base, eventType, extra = {}) {
  const points = base * game.multiplier;
  game.score += points;
  game.events.push({ type: 'score', points, ...extra });
  if (eventType) game.events.push({ type: eventType, points, ...extra });
  if (!game.extraBallAwarded && game.score >= SCORE.extraBallAt) {
    game.extraBallAwarded = true;
    game.ballsLeft += 1;
    game.events.push({ type: 'extraBall' });
  }
  return points;
}

/** Serve a fresh ball onto the plunger. */
export function serveBall(game) {
  game.ball = createBall();
  game.ballAge = 0;
  game.ballSaveUntil = game.time + TABLE.ballSaveSeconds;
  game.phase = 'plunger';
  game.plungerCharge = 0;
  game.plungerCharging = false;
  game.table = createTableState();
  game.missionStage = 0;
  game.jackpotValue = SCORE.jackpotBase;
  game.events.push({ type: 'serve', ballNumber: game.ballNumber });
}

/** The player launched the ball: vy from the plunger charge (0..1). */
export function launchBall(game, charge) {
  const ball = game.ball;
  ball.inPlunger = false;
  ball.vy = 175 + 235 * clamp(charge, 0, 1);
  ball.vx = 0;
  game.phase = 'play';
  game.events.push({ type: 'launch', charge });
}

/** Move the ball along the ramp's 3D path; returns true while riding. */
function stepRamp(game, dt) {
  const ball = game.ball;
  ball.rampT += dt / RAMP_SECONDS;
  const t = clamp(ball.rampT, 0, 1);
  const pts = RAMP_PATH;
  const f = t * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const u = f - i;
  const a = pts[i]; const b = pts[i + 1];
  ball.x = a.x + (b.x - a.x) * u;
  ball.y = a.y + (b.y - a.y) * u;
  ball.rampZ = a.z + (b.z - a.z) * u;
  ball.vx = 0; ball.vy = 0;
  if (ball.rampT >= 1) {
    ball.onRamp = false;
    ball.rampZ = 0;
    // The ramp drops the ball into the right inlane, heading down-table.
    ball.vx = -35;
    ball.vy = -70;
    game.phase = 'play';
    game.events.push({ type: 'rampExit' });
    return false;
  }
  return true;
}

/** Closest point on segment (x1,y1)-(x2,y2) to (px,py). */
function closestOnSegment(px, py, w) {
  const dx = w.x2 - w.x1; const dy = w.y2 - w.y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - w.x1) * dx + (py - w.y1) * dy) / len2;
  t = clamp(t, 0, 1);
  return { x: w.x1 + dx * t, y: w.y1 + dy * t, t };
}

/** Bounce the ball off a static segment; returns true on a hit. */
function collideSegment(ball, w, restitution) {
  const c = closestOnSegment(ball.x, ball.y, w);
  const dx = ball.x - c.x; const dy = ball.y - c.y;
  const d2 = dx * dx + dy * dy;
  const r = ball.r;
  if (d2 >= r * r || d2 === 0) return false;
  const d = Math.sqrt(d2);
  const nx = dx / d; const ny = dy / d;
  ball.x = c.x + nx * r;
  ball.y = c.y + ny * r;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= (1 + restitution) * vn * nx;
    ball.vy -= (1 + restitution) * vn * ny;
  }
  return true;
}

/** Bounce the ball off a flipper, adding the flipper's own swing. */
function collideFlipper(ball, flipper) {
  const tip = flipper.tip();
  const w = {
    x1: flipper.pivotX, y1: flipper.pivotY, x2: tip.x, y2: tip.y,
  };
  const c = closestOnSegment(ball.x, ball.y, w);
  const dx = ball.x - c.x; const dy = ball.y - c.y;
  const d2 = dx * dx + dy * dy;
  const r = ball.r + 0.35; // the flipper rubber is a little fat
  if (d2 >= r * r || d2 === 0) return false;
  const d = Math.sqrt(d2);
  const nx = dx / d; const ny = dy / d;
  ball.x = c.x + nx * r;
  ball.y = c.y + ny * r;
  // Surface velocity at the contact point from the flipper's rotation.
  const rx = c.x - flipper.pivotX; const ry = c.y - flipper.pivotY;
  const wAng = flipper.angularVelocity;
  const svx = -wAng * ry; const svy = wAng * rx;
  const rvx = ball.vx - svx; const rvy = ball.vy - svy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const restitution = 0.35;
    ball.vx -= (1 + restitution) * vn * nx;
    ball.vy -= (1 + restitution) * vn * ny;
    // A snapping flipper throws the ball: add the swing along the normal.
    if (flipper.active && Math.abs(wAng) > 1) {
      const boost = Math.abs(wAng) * 2.2;
      ball.vx += nx * boost * 0.35;
      ball.vy += Math.abs(ny) * boost * 0.9 + 40;
    }
  }
  return true;
}

/** Bounce the ball off a bumper cap; returns true on a hit. */
function collideBumper(ball, bumper, state) {
  const dx = ball.x - bumper.x; const dy = ball.y - bumper.y;
  const rr = ball.r + bumper.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr || d2 === 0) return false;
  const d = Math.sqrt(d2);
  const nx = dx / d; const ny = dy / d;
  ball.x = bumper.x + nx * rr;
  ball.y = bumper.y + ny * rr;
  // Pop bumpers kick: reflect, then shove outward hard.
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= 2 * vn * nx;
    ball.vy -= 2 * vn * ny;
  }
  const kick = 235;
  ball.vx += nx * kick;
  ball.vy += ny * kick;
  state.flash = 1;
  return true;
}

function checkMissionProgress(game) {
  if (game.missionStage === 0 && game.table.lanesLit.every(Boolean)) {
    game.missionStage = 1;
    game.events.push({ type: 'missionStage', stage: 1, label: 'NEON LIT — DROP THE TARGETS!' });
  }
  if (game.missionStage === 1 && game.table.targetsDown.every(Boolean)) {
    game.missionStage = 2;
    game.table.jackpotLit = true;
    game.events.push({ type: 'missionStage', stage: 2, label: 'TARGETS DOWN — JACKPOT IS LIT!' });
  }
}

function onLaneLit(game, index) {
  if (game.table.lanesLit[index]) return;
  game.table.lanesLit[index] = true;
  addScore(game, SCORE.lane, 'lane', { letter: LANES[index].letter });
  if (game.table.lanesLit.every(Boolean)) {
    game.table.lanesLit = LANES.map(() => false);
    if (game.multiplier < SCORE.maxMultiplier) {
      game.multiplier += 1;
      game.events.push({ type: 'multUp', multiplier: game.multiplier });
    }
  }
  checkMissionProgress(game);
}

function onTargetHit(game, index) {
  if (game.table.targetsDown[index]) return;
  game.table.targetsDown[index] = true;
  addScore(game, SCORE.target, 'target', { index });
  checkMissionProgress(game);
}

function onJackpot(game) {
  const value = game.jackpotValue * game.multiplier;
  game.score += value;
  game.table.jackpotLit = false;
  game.jackpotValue = SCORE.jackpotBase;
  game.events.push({ type: 'jackpot', points: value });
  if (game.missionStage === 2) {
    // Mission complete: big bonus, an extra ball, and the circuit resets.
    const bonus = SCORE.missionComplete * game.missionValue;
    game.score += bonus;
    game.ballsLeft += 1;
    game.missionValue += 1;
    game.missionStage = 0;
    game.table.targetsDown = TARGETS.map(() => false);
    game.events.push({ type: 'mission', points: bonus });
    game.events.push({ type: 'extraBall' });
  }
}

function drainBall(game) {
  const saved = game.time < game.ballSaveUntil && !game.ballSaveUsed;
  game.events.push({ type: 'drain', saved });
  if (saved) {
    game.ballSaveUsed = true;
    serveBall(game);
    return;
  }
  if (game.ballsLeft > 0) {
    game.ballsLeft -= 1;
    game.ballNumber += 1;
    game.ballSaveUsed = false;
    serveBall(game);
    return;
  }
  game.phase = 'over';
  if (game.score > game.hiScore) game.hiScore = game.score;
  game.events.push({ type: 'gameOver', score: game.score });
}

/** One fixed physics step (dt in seconds). Appends to game.events; the
 * caller (advanceGame) clears them once per frame. */
export function stepGame(game, dt) {
  game.time += dt;
  const ball = game.ball;

  // Flippers always animate, even on the title screen.
  game.leftFlipper.step(dt);
  game.rightFlipper.step(dt);

  // Lamp flashes decay.
  game.table.bumpers.forEach((b) => { b.flash = Math.max(0, b.flash - dt * 2.2); });
  game.table.slingFlash.left = Math.max(0, game.table.slingFlash.left - dt * 2.5);
  game.table.slingFlash.right = Math.max(0, game.table.slingFlash.right - dt * 2.5);
  game.table.rampFlash = Math.max(0, game.table.rampFlash - dt * 1.4);

  if (game.phase === 'title' || game.phase === 'over') return;
  if (game.phase === 'ramp') {
    stepRamp(game, dt);
    return;
  }

  game.ballAge += dt;

  // The plunger: the ball sits on the plate until launched.
  if (game.phase === 'plunger') {
    ball.x = TABLE.plungerX;
    ball.y = 8;
    ball.vx = 0; ball.vy = 0;
    if (game.plungerCharging) {
      game.plungerCharge = clamp(game.plungerCharge + dt / 1.1, 0, 1);
    }
    return;
  }

  // Gravity, then integrate.
  ball.vy -= TABLE.gravity * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > TABLE.maxBallSpeed) {
    ball.vx *= TABLE.maxBallSpeed / speed;
    ball.vy *= TABLE.maxBallSpeed / speed;
  }

  // Walls (a segment may carry its own restitution in `rest`).
  for (const w of game.walls) {
    if (collideSegment(ball, w, w.rest ?? 0.42) && w.sling) {
      const side = w.sling;
      game.table.slingFlash[side] = 1;
      // Slingshots kick the ball back up-table, toward the centre.
      ball.vy = Math.abs(ball.vy) * 0.4 + 150;
      ball.vx += side === 'left' ? 55 : -55;
      addScore(game, SCORE.sling, 'sling', { side });
    }
  }

  // Flippers.
  collideFlipper(ball, game.leftFlipper);
  collideFlipper(ball, game.rightFlipper);

  // Bumpers.
  BUMPERS.forEach((b, i) => {
    if (collideBumper(ball, b, game.table.bumpers[i])) {
      addScore(game, SCORE.bumper, 'bumper', { index: i });
    }
  });

  // Drop targets: thin horizontal bars the ball strikes from below.
  TARGETS.forEach((t, i) => {
    if (game.table.targetsDown[i]) return;
    if (Math.abs(ball.x - t.x) < TARGET_HALF_WIDTH + ball.r
      && Math.abs(ball.y - t.y) < 0.9 + ball.r) {
      // Only count a hit that arrives from below or the side, not a rest.
      onTargetHit(game, i);
      ball.vy = Math.abs(ball.vy) * 0.3 + 30;
    }
  });

  // The jackpot target, only while lit.
  if (game.table.jackpotLit) {
    const d2 = dist2(ball.x, ball.y, JACKPOT_TARGET.x, JACKPOT_TARGET.y);
    const rr = ball.r + JACKPOT_TARGET.r;
    if (d2 < rr * rr) {
      onJackpot(game);
      ball.vy = -Math.abs(ball.vy) * 0.5 - 60;
    }
  }

  // Rollover lanes: lighting a lane also re-arms it on the next pass.
  LANES.forEach((lane, i) => {
    if (dist2(ball.x, ball.y, lane.x, lane.y) < (LANE_RADIUS + ball.r) ** 2) {
      onLaneLit(game, i);
    }
  });

  // The ramp mouth: a fast upward ball rides the ramp.
  if (!ball.onRamp && ball.vy > RAMP_MIN_UP_SPEED
    && dist2(ball.x, ball.y, RAMP_SENSOR.x, RAMP_SENSOR.y) < (RAMP_SENSOR.r + ball.r) ** 2) {
    ball.onRamp = true;
    ball.rampT = 0;
    game.phase = 'ramp';
    game.table.rampFlash = 1;
    addScore(game, SCORE.ramp, 'ramp');
    return;
  }

  // A ball that falls back down the launch lane rests on the plunger again.
  if (game.phase === 'play' && ball.x > TABLE.plungerWallX && ball.y < 12
    && Math.abs(ball.vx) < 8 && Math.abs(ball.vy) < 8) {
    ball.inPlunger = true;
    game.phase = 'plunger';
    game.plungerCharge = 0;
    game.events.push({ type: 'backToPlunger' });
    return;
  }

  // A ball that stops dead gets a nudge, so play never stalls.
  if (speed < 2.5 && game.phase === 'play') {
    game.stuckTimer += dt;
    if (game.stuckTimer > 2.5) {
      ball.vx += (Math.random() - 0.5) * 60;
      ball.vy += 40;
      game.stuckTimer = 0;
    }
  } else {
    game.stuckTimer = 0;
  }

  // Trail for the motion blur on the ball.
  ball.trail.push({ x: ball.x, y: ball.y });
  if (ball.trail.length > 14) ball.trail.shift();

  // Drain: below the flipper line, through the centre gap or an outlane.
  if (ball.y < 0.5) drainBall(game);
}

/** Advance the game by a frame's worth of time, in fixed substeps.
 * The substep shrinks with ball speed so a fast ball can never jump clean
 * through a wall between two collision checks (tunnelling). */
export function advanceGame(game, dt) {
  game.events.length = 0;
  let remaining = Math.min(dt, 0.05);
  while (remaining > 0) {
    const speed = Math.hypot(game.ball.vx, game.ball.vy);
    const maxStep = speed > 1 ? (game.ball.r * 0.85) / speed : 1 / 120;
    const h = Math.min(1 / 120, maxStep, remaining);
    stepGame(game, h);
    remaining -= h;
  }
}
