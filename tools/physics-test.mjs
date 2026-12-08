// Headless physics smoke test (dev only, not shipped in game/).
import { advanceGame, createGame, launchBall, serveBall } from '../game/src/physics.js';

let escaped = 0;
let nanSeen = 0;
let drains = 0;
let totalScore = 0;
let gamesOver = 0;
const eventCounts = {};

for (let run = 0; run < 6; run += 1) {
  const game = createGame();
  game.phase = 'plunger';
  serveBall(game);
  let steps = 0;
  let launched = false;
  let flipTimer = 0;
  while (steps < 60 * 120 && game.phase !== 'over') {
    steps += 1;
    const dt = 1 / 60;
    if (!launched && steps > 30) {
      launchBall(game, 0.55 + Math.random() * 0.45);
      launched = true;
    }
    flipTimer -= dt;
    if (flipTimer <= 0 && game.phase === 'play') {
      // Random flipper mashing, like a real player.
      const left = Math.random() < 0.5;
      if (left) game.leftFlipper.setActive(true);
      else game.rightFlipper.setActive(true);
      flipTimer = 0.12 + Math.random() * 0.3;
      setTimeout(() => {}, 0);
    }
    if (steps % 12 === 0) {
      game.leftFlipper.setActive(false);
      game.rightFlipper.setActive(false);
    }
    if (game.phase === 'plunger' && launched && steps > 120) {
      launchBall(game, 0.8);
    }
    advanceGame(game, dt);
    for (const e of game.events) {
      eventCounts[e.type] = (eventCounts[e.type] || 0) + 1;
      if (e.type === 'drain') drains += 1;
    }
    const b = game.ball;
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.vx) || !Number.isFinite(b.vy)) {
      nanSeen += 1;
      break;
    }
    if (b.x < -25 || b.x > 25 || b.y > 98 || b.y < -2) {
      escaped += 1;
      console.log(`ESCAPED run=${run} step=${steps} x=${b.x.toFixed(2)} y=${b.y.toFixed(2)} vx=${b.vx.toFixed(1)} vy=${b.vy.toFixed(1)} phase=${game.phase}`);
      break;
    }
  }
  totalScore += game.score;
  if (game.phase === 'over') gamesOver += 1;
  console.log(`run ${run}: steps=${steps} score=${game.score} ballsLeft=${game.ballsLeft} phase=${game.phase} drains=${drains}`);
}

console.log(`escaped=${escaped} nan=${nanSeen} drains=${drains} totalScore=${totalScore} gamesOver=${gamesOver}`);
console.log('eventCounts:', JSON.stringify(eventCounts));
if (escaped > 0 || nanSeen > 0) process.exit(1);
if (drains === 0) { console.log('WARN: no drains in 6 runs — ball may never drain'); process.exit(1); }
console.log('PHYSICS OK');
