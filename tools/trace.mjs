// Trace one ball's path after launch (dev only).
import { advanceGame, createGame, launchBall, serveBall } from '../game/src/physics.js';

const game = createGame();
game.phase = 'plunger';
serveBall(game);
launchBall(game, 0.9);
for (let step = 0; step < 240; step += 1) {
  advanceGame(game, 1 / 60);
  const b = game.ball;
  if (step % 6 === 0) {
    console.log(`t=${(step / 60).toFixed(2)} x=${b.x.toFixed(1)} y=${b.y.toFixed(1)} vx=${b.vx.toFixed(0)} vy=${b.vy.toFixed(0)} phase=${game.phase} ev=${game.events.map((e) => e.type).join(',')}`);
  }
  if (game.phase === 'plunger' || game.phase === 'over') {
    console.log(`ended phase=${game.phase} at t=${(step / 60).toFixed(2)}`);
    break;
  }
}
