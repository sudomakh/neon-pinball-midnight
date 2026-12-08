// NEON PINBALL: Midnight Circuit — staged scenes for the screenshots.
// Each scene arranges the real game state and the real HUD into a composed
// frame: the same code paths live play uses, frozen at the money moment.
// ?shot=title | play | jackpot | end (with ?seed=1 in shots.json).

import { LANES, TARGETS } from './config.js';
import { advanceGame, launchBall, serveBall } from './physics.js';

function setLanes(game, count) {
  game.table.lanesLit = LANES.map((_, i) => i < count);
}

function setTargetsDown(game, count) {
  game.table.targetsDown = TARGETS.map((_, i) => i < count);
}

/**
 * Stage the named scene. Returns how many seconds of game time main.js
 * should simulate before rendering, so motion (the ramp ride, the ball
 * flight) lands mid-frame.
 */
export function stageShotScene(name, game, stage, hud) {
  if (name === 'play') {
    // Mid-game: 12,450 points, multiplier x3, ball 2 of 3, riding the ramp
    // with the bumpers flashing and two drop targets already down.
    game.score = 12450;
    game.hiScore = 31200;
    game.multiplier = 3;
    game.ballsLeft = 1;
    game.ballNumber = 2;
    game.phase = 'plunger';
    serveBall(game);
    launchBall(game, 1);
    game.ball.onRamp = true;
    game.ball.rampT = 0;
    game.phase = 'ramp';
    game.ballSaveUntil = -1; // staged mid-game: no ball-save badge
    setLanes(game, 3);
    setTargetsDown(game, 2);
    game.table.bumpers.forEach((b) => { b.flash = 1; });
    hud.showTitle(false);
    hud.setScore(game.score, game.hiScore, game.multiplier, game.ballsLeft, game.ballNumber);
    hud.setMission(0, false);
    hud.setLog([
      'RAMP RIDE! +500 pts — the ball screams around the circuit.',
      'Drop target down! +250 pts — three to go.',
      'Lane E lit — one more letter lights NEON.',
    ]);
    hud.setHint('');
    hud.pinBanner('RAMP RIDE!', 'ramp', '+500 PTS');
    stage.setFraming('play');
    return 0.1; // just into the ramp ride: the ball sits low on the ramp,
    // clear of the banner, riding between the rails with its trail behind it
  }

  if (name === 'jackpot') {
    // The money moment: every target down, NEON complete, multiplier x5, the
    // jackpot target lit and the ball a breath away from it.
    game.score = 48200;
    game.hiScore = 48200;
    game.multiplier = 5;
    game.ballsLeft = 1;
    game.ballNumber = 3;
    game.phase = 'plunger';
    serveBall(game);
    launchBall(game, 0.85);
    game.ball.x = 0;
    game.ball.y = 44;
    game.ball.vx = 0;
    game.ball.vy = 130;
    game.ballSaveUntil = -1; // staged mid-game: no ball-save badge
    game.missionStage = 2;
    game.table.jackpotLit = true;
    setLanes(game, 4);
    setTargetsDown(game, 5);
    game.table.bumpers.forEach((b) => { b.flash = 1; });
    hud.showTitle(false);
    hud.setScore(game.score, game.hiScore, game.multiplier, game.ballsLeft, game.ballNumber);
    hud.setMission(2, true);
    hud.setLog([
      'JACKPOT IS LIT! Hit the gold target for 25,000 pts!',
      'TARGETS DOWN — the circuit is complete.',
      'NEON complete — multiplier x5!',
    ]);
    hud.setHint('');
    hud.pinBanner('JACKPOT!', 'jackpot', '25,000 PTS');
    stage.setFraming('jackpot');
    return 0.1; // the ball closes on the gold target
  }

  if (name === 'end') {
    // Game over on a new high score: 52,300, the end card front and centre.
    game.score = 52300;
    game.hiScore = 52300;
    game.multiplier = 2;
    game.ballsLeft = 0;
    game.ballNumber = 3;
    game.missionStage = 1;
    game.phase = 'over';
    game.ball.x = -2;
    game.ball.y = 2;
    game.ball.vx = 0;
    game.ball.vy = 0;
    setTargetsDown(game, 3);
    setLanes(game, 2);
    hud.showTitle(false);
    hud.setScore(game.score, game.hiScore, 2, 0, 3);
    hud.setMission(1, false);
    hud.setLog(['GAME OVER — the last ball slipped past the flippers.']);
    hud.setHint('');
    hud.showEnd(true, {
      score: 52300,
      hiScore: 52300,
      isNewBest: true,
      detail: '3 balls · 1 mission complete · best multiplier x4',
    });
    stage.setFraming('end');
    return 0;
  }

  // title (default): the grand title screen, ball staged mid-table, every
  // lamp breathing, the circuit waiting.
  game.phase = 'title';
  game.score = 0;
  game.hiScore = 31200;
  game.ball.x = -8;
  game.ball.y = 42;
  game.ball.vx = 0;
  game.ball.vy = 0;
  setLanes(game, 2);
  setTargetsDown(game, 1);
  hud.setScore(0, game.hiScore, 1, 2, 1);
  hud.setMission(0, false);
  hud.setLog(['Welcome to the Midnight Circuit — light NEON, drop the targets, hit the jackpot.']);
  hud.setHint('');
  hud.showTitle(true);
  stage.setFraming('title');
  return 0;
}
