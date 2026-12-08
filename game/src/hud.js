// NEON PINBALL: Midnight Circuit — the arcade HUD (DOM overlay).
// One file, one job: every number and banner the player reads, in DOM so it
// stays crisp at any size. The stage never touches these elements.

import { MISSION_STAGES } from './config.js';

export function createHud() {
  const $ = (id) => document.getElementById(id);
  const scoreEl = $('score');
  const hiEl = $('hiscore');
  const multEl = $('mult');
  const ballsEl = $('balls');
  const missionEl = $('mission');
  const bannerEl = $('banner');
  const tickerEl = $('ticker');
  const hintEl = $('hint');
  const titleEl = $('titleScreen');
  const endEl = $('endScreen');
  const plungerEl = $('plungerWrap');
  const plungerFill = $('plungerFill');
  const ballSaveEl = $('ballSave');

  let bannerTimer = 0;

  function fmt(n) {
    return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  return {
    setScore(score, hiScore, multiplier, ballsLeft, ballNumber) {
      scoreEl.textContent = fmt(score);
      hiEl.textContent = `HI ${fmt(Math.max(hiScore, score))}`;
      multEl.textContent = `x${multiplier}`;
      multEl.classList.toggle('hot', multiplier >= 3);
      ballsEl.innerHTML = '';
      const total = ballsLeft + 1; // the ball in play, plus spares
      for (let i = 0; i < Math.max(0, total); i += 1) {
        const dot = document.createElement('span');
        dot.className = 'ballDot';
        if (i === 0) dot.classList.add('live');
        ballsEl.appendChild(dot);
      }
      const label = $('ballLabel');
      if (label) label.textContent = `BALL ${ballNumber}`;
    },

    setMission(stage, jackpotLit) {
      missionEl.innerHTML = '';
      MISSION_STAGES.forEach((name, i) => {
        const lamp = document.createElement('span');
        lamp.className = 'missionLamp';
        if (i < stage) lamp.classList.add('done');
        else if (i === stage) lamp.classList.add('active');
        if (name === 'JACKPOT' && jackpotLit) lamp.classList.add('lit');
        lamp.textContent = name;
        missionEl.appendChild(lamp);
      });
    },

    showBanner(text, kind, subtext) {
      bannerEl.innerHTML = '';
      const main = document.createElement('div');
      main.textContent = text;
      bannerEl.appendChild(main);
      if (subtext) {
        const sub = document.createElement('div');
        sub.className = 'pts';
        sub.textContent = subtext;
        bannerEl.appendChild(sub);
      }
      bannerEl.className = `show ${kind || ''}`;
      window.clearTimeout(bannerTimer);
      bannerTimer = window.setTimeout(() => {
        bannerEl.className = '';
      }, 1700);
    },

    pinBanner(text, kind, subtext) {
      window.clearTimeout(bannerTimer);
      bannerEl.innerHTML = '';
      const main = document.createElement('div');
      main.textContent = text;
      bannerEl.appendChild(main);
      if (subtext) {
        const sub = document.createElement('div');
        sub.className = 'pts';
        sub.textContent = subtext;
        bannerEl.appendChild(sub);
      }
      bannerEl.className = `show ${kind || ''}`;
    },

    clearBanner() {
      window.clearTimeout(bannerTimer);
      bannerEl.className = '';
    },

    setLog(lines) {
      tickerEl.innerHTML = '';
      lines.slice(-3).forEach((line) => {
        const div = document.createElement('div');
        div.textContent = line;
        tickerEl.appendChild(div);
      });
    },

    setHint(text) {
      hintEl.textContent = text;
    },

    setPlunger(visible, charge) {
      plungerEl.classList.toggle('show', visible);
      plungerFill.style.width = `${Math.round(charge * 100)}%`;
    },

    setBallSave(active) {
      ballSaveEl.classList.toggle('show', active);
    },

    showTitle(show) {
      titleEl.classList.toggle('hidden', !show);
    },

    showEnd(show, data) {
      endEl.classList.toggle('hidden', !show);
      if (show && data) {
        $('endScore').textContent = fmt(data.score);
        $('endBest').textContent = data.isNewBest
          ? '★ NEW HIGH SCORE ★'
          : `BEST ${fmt(data.hiScore)}`;
        $('endDetail').textContent = data.detail || '';
      }
    },
  };
}
