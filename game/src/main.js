// NEON PINBALL: Midnight Circuit — entry point. Wires the physics
// (physics.js), the stage (table.js), the HUD (hud.js) and the sound layer
// (audio.js) into one game: launch with the plunger, keep the ball alive
// with the flippers, light NEON, drop the targets, hit the jackpot.
// With ?shot=<scene> it stages a screenshot scene instead of playing.

import { createGame, advanceGame, launchBall, serveBall } from './physics.js';
import { createStage } from './table.js';
import { createHud } from './hud.js';
import { stageShotScene } from './shots.js';
import { sfx, unlockAudio } from './audio.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '1') || 1;

const canvas = document.getElementById('game');
const hud = createHud();
const game = createGame();
game.hiScore = 31200;
const stage = createStage(canvas, game);

const logLines = [
  'Welcome to the Midnight Circuit — light NEON, drop the targets, hit the jackpot.',
];

function syncHud() {
  hud.setScore(game.score, game.hiScore, game.multiplier, game.ballsLeft, game.ballNumber);
  hud.setMission(game.missionStage, game.table.jackpotLit);
  hud.setBallSave(game.phase === 'play' && game.time < game.ballSaveUntil && !game.ballSaveUsed);
  hud.setPlunger(game.phase === 'plunger', game.plungerCharge);
}

/** React to one physics event: banner, sound and ticker line. */
function handleEvent(e) {
  switch (e.type) {
    case 'bumper':
      sfx.bumper();
      logLines.push(`Bumper! +${e.points} pts.`);
      break;
    case 'sling':
      sfx.sling();
      logLines.push(`Slingshot! +${e.points} pts.`);
      break;
    case 'lane':
      sfx.lane();
      logLines.push(`Lane ${e.letter} lit — +${e.points} pts.`);
      break;
    case 'target':
      sfx.target();
      logLines.push(`Drop target down! +${e.points} pts.`);
      break;
    case 'ramp':
      sfx.ramp();
      hud.showBanner('RAMP RIDE!', 'ramp', `+${e.points} PTS`);
      logLines.push(`RAMP RIDE! +${e.points} pts.`);
      break;
    case 'jackpot':
      sfx.jackpot();
      hud.showBanner('JACKPOT!', 'jackpot', `+${e.points.toLocaleString('en-US')} PTS`);
      logLines.push(`JACKPOT! +${e.points.toLocaleString('en-US')} pts.`);
      break;
    case 'mission':
      sfx.mission();
      hud.showBanner('MISSION COMPLETE!', 'jackpot', `+${e.points.toLocaleString('en-US')} PTS · EXTRA BALL`);
      logLines.push(`MISSION COMPLETE! +${e.points.toLocaleString('en-US')} pts — extra ball!`);
      break;
    case 'missionStage':
      hud.showBanner(e.label, 'ramp', '');
      logLines.push(e.label);
      break;
    case 'multUp':
      hud.showBanner(`MULTIPLIER x${e.multiplier}!`, 'ramp', 'NEON COMPLETE');
      logLines.push(`NEON complete — multiplier x${e.multiplier}!`);
      break;
    case 'extraBall':
      sfx.extraBall();
      logLines.push('EXTRA BALL!');
      break;
    case 'launch':
      sfx.launch();
      hud.setHint('Z / ← left flipper · M / → right flipper · arrows nudge');
      break;
    case 'drain':
      sfx.drain();
      stage.shake(2.5);
      logLines.push(e.saved ? 'BALL SAVE! The circuit gives it back.' : 'Drained…');
      if (e.saved) hud.showBanner('BALL SAVE!', 'ramp', '');
      break;
    case 'backToPlunger':
      hud.setHint('Ball back on the plunger — hold SPACE to charge, release to launch.');
      break;
    case 'gameOver':
      hud.setHint('');
      hud.showEnd(true, {
        score: e.score,
        hiScore: game.hiScore,
        isNewBest: e.score >= game.hiScore && e.score > 0,
        detail: `Mission x${game.missionValue - 1} complete · best multiplier x${game.multiplier}`,
      });
      break;
    default:
      break;
  }
  hud.setLog(logLines);
}

function startGame() {
  unlockAudio();
  const fresh = createGame();
  fresh.hiScore = Math.max(game.hiScore, game.score);
  Object.assign(game, fresh);
  game.hiScore = fresh.hiScore;
  logLines.length = 0;
  logLines.push('Ball 1 — hold SPACE to charge the plunger, release to launch.');
  hud.showTitle(false);
  hud.showEnd(false);
  serveBall(game);
  hud.setHint('Hold SPACE to charge the plunger, release to launch.');
  syncHud();
}

// ---- input ----
const keys = {};
let nudgeCooldown = 0;

function pressFlipper(side, on) {
  if (game.phase !== 'play' && game.phase !== 'ramp') return;
  if (side === 'left') game.leftFlipper.setActive(on);
  else game.rightFlipper.setActive(on);
  if (on) sfx.flipper();
}

function nudge(dir) {
  const now = performance.now();
  if (now < nudgeCooldown) return;
  if (game.phase !== 'play') return;
  nudgeCooldown = now + 700;
  game.ball.vx += dir * 70;
  game.ball.vy += 25;
  stage.shake(1.6);
}

window.addEventListener('keydown', (ev) => {
  if (ev.repeat) return;
  unlockAudio();
  keys[ev.code] = true;
  if (ev.code === 'Enter' && game.phase === 'title') { startGame(); return; }
  if ((ev.code === 'KeyR' || ev.code === 'Enter') && game.phase === 'over') {
    startGame();
    return;
  }
  if (ev.code === 'KeyZ' || ev.code === 'ArrowLeft') pressFlipper('left', true);
  if (ev.code === 'KeyM' || ev.code === 'Slash' || ev.code === 'ArrowRight') pressFlipper('right', true);
  if (ev.code === 'KeyA') nudge(-1);
  if (ev.code === 'KeyD') nudge(1);
  if (ev.code === 'Space') {
    ev.preventDefault();
    if (game.phase === 'plunger') game.plungerCharging = true;
  }
});

window.addEventListener('keyup', (ev) => {
  keys[ev.code] = false;
  if (ev.code === 'KeyZ' || ev.code === 'ArrowLeft') pressFlipper('left', false);
  if (ev.code === 'KeyM' || ev.code === 'Slash' || ev.code === 'ArrowRight') pressFlipper('right', false);
  if (ev.code === 'Space' && game.phase === 'plunger' && game.plungerCharging) {
    game.plungerCharging = false;
    launchBall(game, game.plungerCharge);
    game.plungerCharge = 0;
    syncHud();
  }
});

canvas.addEventListener('pointerdown', (ev) => {
  unlockAudio();
  if (game.phase === 'title') { startGame(); return; }
  if (game.phase === 'over') { startGame(); return; }
  if (game.phase === 'plunger') { game.plungerCharging = true; return; }
  const rect = canvas.getBoundingClientRect();
  const left = ev.clientX - rect.left < rect.width / 2;
  pressFlipper(left ? 'left' : 'right', true);
});
canvas.addEventListener('pointerup', (ev) => {
  if (game.phase === 'plunger' && game.plungerCharging) {
    game.plungerCharging = false;
    launchBall(game, game.plungerCharge);
    game.plungerCharge = 0;
    syncHud();
    return;
  }
  pressFlipper('left', false);
  pressFlipper('right', false);
});
document.getElementById('titleScreen').addEventListener('click', () => {
  if (game.phase === 'title') startGame();
});
document.getElementById('endScreen').addEventListener('click', () => {
  if (game.phase === 'over') startGame();
});

// ---- main loop ----
let last = performance.now();
let elapsed = 0;

function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  elapsed += dt;
  advanceGame(game, dt);
  for (const e of game.events) handleEvent(e);
  stage.sync(game, elapsed);
  stage.render(elapsed);
  syncHud();
  window.requestAnimationFrame(loop);
}

if (shotName) {
  // Staged screenshot: simulate a fixed slice of game time, render the frozen
  // scene synchronously a few times (headless browsers throttle timers and
  // animation frames, so readiness must not wait on either), then flag the
  // screenshot harness.
  stage.ready.then(() => {
    const leadSeconds = stageShotScene(shotName, game, stage, hud);
    const step = 1 / 60;
    for (let t = 0; t < leadSeconds; t += step) advanceGame(game, step);
    for (const e of game.events) handleEvent(e);
    syncHud();
    for (let i = 0; i < 4; i += 1) {
      stage.sync(game, i * 0.016);
      stage.render(i * 0.016);
    }
    window.__npReady = true;
  });
} else {
  hud.showTitle(true);
  syncHud();
  // Only live play animates on the frame loop; a staged screenshot scene is
  // frozen (rendered synchronously above) and must leave the main thread
  // idle so the screenshot harness can talk to the page.
  window.requestAnimationFrame(loop);
}
