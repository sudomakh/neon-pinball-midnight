// NEON PINBALL: Midnight Circuit — the three.js stage.
// One file, one job: turn the physics state into a neon 3D table. It reads
// the game object and never owns rules; the HUD owns the DOM overlay.

import * as THREE from 'three';
import {
  BUMPERS, COLORS, JACKPOT_TARGET, LANES, RAMP_PATH, RAMP_SENSOR,
  TABLE, TARGETS,
} from './config.js';

const PLAYFIELD_TOP = 0.75; // the playfield box top, where the ball rolls
const BALL_REST_Z = PLAYFIELD_TOP + 1.15;

/** Deterministic pseudo-random, so the playfield art never changes. */
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The playfield top: dark circuit-board art with neon traces. */
function playfieldTexture() {
  const tex = canvasTexture(512, 1024, (g, w, h) => {
    g.fillStyle = '#0b0b1e';
    g.fillRect(0, 0, w, h);
    const rand = mulberry32(20261208);
    // Faint grid.
    g.strokeStyle = 'rgba(80, 90, 180, 0.16)';
    g.lineWidth = 1;
    for (let x = 0; x <= w; x += 32) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
    }
    for (let y = 0; y <= h; y += 32) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    }
    // Neon circuit traces.
    const traceColors = ['rgba(255, 46, 166, 0.5)', 'rgba(34, 230, 255, 0.5)', 'rgba(139, 92, 255, 0.4)'];
    for (let i = 0; i < 26; i += 1) {
      g.strokeStyle = traceColors[i % traceColors.length];
      g.lineWidth = 2;
      g.beginPath();
      let x = rand() * w; let y = rand() * h;
      g.moveTo(x, y);
      for (let s = 0; s < 4; s += 1) {
        if (rand() < 0.5) x += (rand() - 0.5) * 220;
        else y += (rand() - 0.5) * 220;
        x = Math.max(8, Math.min(w - 8, x));
        y = Math.max(8, Math.min(h - 8, y));
        g.lineTo(x, y);
      }
      g.stroke();
      g.fillStyle = traceColors[i % traceColors.length];
      g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
    }
    // Circuit dots.
    for (let i = 0; i < 60; i += 1) {
      g.fillStyle = rand() < 0.5 ? 'rgba(255, 46, 166, 0.35)' : 'rgba(34, 230, 255, 0.35)';
      g.beginPath(); g.arc(rand() * w, rand() * h, 2.5, 0, Math.PI * 2); g.fill();
    }
    // Table title, low on the playfield where the ball rarely sits.
    g.textAlign = 'center';
    g.font = '900 44px Arial, sans-serif';
    g.fillStyle = 'rgba(255, 46, 166, 0.85)';
    g.fillText('MIDNIGHT', w / 2, h - 96);
    g.fillStyle = 'rgba(34, 230, 255, 0.85)';
    g.fillText('CIRCUIT', w / 2, h - 48);
  });
  // The box's top face maps the canvas upside-down; rotate it back so the
  // title reads from the player's side of the table.
  tex.center.set(0.5, 0.5);
  tex.rotation = Math.PI;
  return tex;
}

/** The backbox header: the game's name in lights. */
function headerTexture() {
  return canvasTexture(1024, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#1a0533');
    grad.addColorStop(0.5, '#2b0a4d');
    grad.addColorStop(1, '#0a1a33');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(34, 230, 255, 0.6)';
    g.lineWidth = 4;
    g.strokeRect(6, 6, w - 12, h - 12);
    g.textAlign = 'center';
    g.font = '900 110px Arial, sans-serif';
    g.shadowColor = '#ff2ea6';
    g.shadowBlur = 34;
    g.fillStyle = '#ff2ea6';
    g.fillText('NEON PINBALL', w / 2, 118);
    g.shadowColor = '#22e6ff';
    g.shadowBlur = 22;
    g.font = '900 52px Arial, sans-serif';
    g.fillStyle = '#22e6ff';
    g.fillText('★ MIDNIGHT CIRCUIT ★', w / 2, 198);
  });
}

/** One letter on a transparent tile (bumper caps, lane lights). */
function letterTexture(letter, color) {
  return canvasTexture(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 84px Arial, sans-serif';
    g.shadowColor = color;
    g.shadowBlur = 18;
    g.fillStyle = color;
    g.fillText(letter, 64, 70);
  });
}

function glowTexture() {
  return canvasTexture(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.28)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}

function backdropTexture() {
  return canvasTexture(1024, 512, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#05050f');
    grad.addColorStop(0.6, '#0d0a26');
    grad.addColorStop(1, '#12082e');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    const rand = mulberry32(77);
    for (let i = 0; i < 220; i += 1) {
      const a = 0.25 + rand() * 0.6;
      g.fillStyle = `rgba(180, 200, 255, ${a})`;
      const r = rand() < 0.08 ? 2.4 : 1.2;
      g.beginPath(); g.arc(rand() * w, rand() * h, r, 0, Math.PI * 2); g.fill();
    }
  });
}

function wallMesh(w, material, stripMaterial) {
  const dx = w.x2 - w.x1; const dy = w.y2 - w.y1;
  const len = Math.hypot(dx, dy);
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(len, 1, 2.4), material);
  body.position.set(0, 0, PLAYFIELD_TOP + 1.2);
  group.add(body);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 1.06, 0.18), stripMaterial);
  strip.position.set(0, 0, PLAYFIELD_TOP + 2.45);
  group.add(strip);
  group.position.set((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2, 0);
  group.rotation.z = Math.atan2(dy, dx);
  return group;
}

function makeFlipperMesh(color) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color, metalness: 0.35, roughness: 0.3, emissive: color, emissiveIntensity: 0.35,
    side: THREE.DoubleSide,
  });
  const arm = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.7, 1.0), mat);
  arm.position.set(3.6, 0, 0);
  group.add(arm);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.0, 20), mat);
  tip.rotation.x = Math.PI / 2;
  tip.position.set(7.2, 0, 0);
  group.add(tip);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 1.1, 20), mat);
  hub.rotation.x = Math.PI / 2;
  group.add(hub);
  return group;
}

export function createStage(canvas, game) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x05050f, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 600);
  const cameraHome = new THREE.Vector3(0, -34, 96);
  const lookHome = new THREE.Vector3(0, 48, 0);
  camera.position.copy(cameraHome);
  camera.lookAt(lookHome);

  // ---- lights ----
  scene.add(new THREE.AmbientLight(0x8890c0, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 2.0);
  key.position.set(20, -50, 70);
  scene.add(key);
  const magentaLight = new THREE.PointLight(COLORS.magenta, 900, 90, 1.8);
  magentaLight.position.set(-16, 82, 16);
  scene.add(magentaLight);
  const cyanLight = new THREE.PointLight(COLORS.cyan, 900, 90, 1.8);
  cyanLight.position.set(16, 14, 16);
  scene.add(cyanLight);

  // ---- backdrop ----
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 190),
    new THREE.MeshBasicMaterial({ map: backdropTexture() }),
  );
  backdrop.position.set(0, 125, 40);
  scene.add(backdrop);

  const tableGroup = new THREE.Group();
  scene.add(tableGroup);

  // ---- playfield ----
  const pfMat = new THREE.MeshStandardMaterial({
    map: playfieldTexture(), roughness: 0.65, metalness: 0.08,
  });
  const playfield = new THREE.Mesh(new THREE.BoxGeometry(46, 96, 1.5), pfMat);
  playfield.position.set(0, 48, 0);
  tableGroup.add(playfield);

  // Neon edge trim around the playfield.
  const trimMatMag = new THREE.MeshBasicMaterial({ color: COLORS.magenta });
  const trimMatCyan = new THREE.MeshBasicMaterial({ color: COLORS.cyan });
  const trimL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 96, 0.5), trimMatMag);
  trimL.position.set(-23.1, 48, PLAYFIELD_TOP + 0.2);
  tableGroup.add(trimL);
  const trimR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 96, 0.5), trimMatCyan);
  trimR.position.set(23.1, 48, PLAYFIELD_TOP + 0.2);
  tableGroup.add(trimR);

  // ---- backbox header ----
  const header = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 11.5),
    new THREE.MeshBasicMaterial({ map: headerTexture() }),
  );
  header.position.set(0, 99.5, 10);
  header.rotation.x = -0.42;
  tableGroup.add(header);
  const headerBack = new THREE.Mesh(
    new THREE.BoxGeometry(46, 1.2, 11.5),
    new THREE.MeshStandardMaterial({ color: 0x12082a, roughness: 0.6, metalness: 0.4 }),
  );
  headerBack.position.set(0, 99.5, 7.5);
  headerBack.rotation.x = -0.42;
  tableGroup.add(headerBack);

  // ---- walls ----
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x3a3a5e, roughness: 0.35, metalness: 0.7,
  });
  const stripMat = new THREE.MeshBasicMaterial({ color: COLORS.cyan });
  for (const w of game.walls) tableGroup.add(wallMesh(w, wallMat, stripMat));

  // ---- bumpers ----
  const glowTex = glowTexture();
  const bumperParts = BUMPERS.map((b) => {
    const group = new THREE.Group();
    group.position.set(b.x, b.y, 0);
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(b.r, b.r * 1.06, 1.8, 28),
      new THREE.MeshStandardMaterial({
        color: 0x1a1a30, roughness: 0.3, metalness: 0.5,
        emissive: b.color, emissiveIntensity: 0.25,
      }),
    );
    body.rotation.x = Math.PI / 2;
    body.position.z = PLAYFIELD_TOP + 0.9;
    group.add(body);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(b.r, 0.3, 12, 32),
      new THREE.MeshBasicMaterial({ color: b.color }),
    );
    ring.position.z = PLAYFIELD_TOP + 1.9;
    group.add(ring);
    const cap = new THREE.Mesh(
      new THREE.CircleGeometry(b.r * 0.82, 28),
      new THREE.MeshBasicMaterial({
        map: letterTexture(b.letter, '#ffffff'), transparent: true,
      }),
    );
    cap.position.z = PLAYFIELD_TOP + 1.86;
    group.add(cap);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: b.color, transparent: true, opacity: 0.25,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.scale.set(11, 11, 1);
    glow.position.z = PLAYFIELD_TOP + 2.4;
    group.add(glow);
    tableGroup.add(group);
    return { group, ring, glow, body };
  });

  // ---- drop targets ----
  const targetParts = TARGETS.map((t) => {
    const group = new THREE.Group();
    group.position.set(t.x, t.y, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x30103a, roughness: 0.35, metalness: 0.3,
      emissive: COLORS.magenta, emissiveIntensity: 0.7,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.0, 1.9), mat);
    box.position.z = PLAYFIELD_TOP + 0.95;
    group.add(box);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.4),
      new THREE.MeshBasicMaterial({ color: COLORS.yellow }),
    );
    face.position.set(0, -0.51, PLAYFIELD_TOP + 0.95);
    face.rotation.x = Math.PI / 2; // face down-table, toward the player
    group.add(face);
    tableGroup.add(group);
    return { group, mat, face, baseZ: 0 };
  });

  // ---- rollover lane lights + letters ----
  const laneParts = LANES.map((lane) => {
    const group = new THREE.Group();
    group.position.set(lane.x, lane.y, 0);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1.5, 24),
      new THREE.MeshBasicMaterial({ color: 0x223344 }),
    );
    disc.position.z = PLAYFIELD_TOP + 0.05;
    group.add(disc);
    const letter = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 3.4),
      new THREE.MeshBasicMaterial({
        map: letterTexture(lane.letter, COLORS.cyanCss), transparent: true, opacity: 0.3,
      }),
    );
    letter.position.z = PLAYFIELD_TOP + 0.1;
    group.add(letter);
    tableGroup.add(group);
    return { disc, letter };
  });

  // ---- jackpot target ----
  const jackpotGroup = new THREE.Group();
  jackpotGroup.position.set(JACKPOT_TARGET.x, JACKPOT_TARGET.y, 0);
  const jackpotBody = new THREE.Mesh(
    new THREE.CylinderGeometry(JACKPOT_TARGET.r, JACKPOT_TARGET.r, 1.7, 28),
    new THREE.MeshStandardMaterial({
      color: 0x2a1a00, roughness: 0.3, metalness: 0.5,
      emissive: COLORS.yellow, emissiveIntensity: 0.2,
    }),
  );
  jackpotBody.rotation.x = Math.PI / 2;
  jackpotBody.position.z = PLAYFIELD_TOP + 0.85;
  jackpotGroup.add(jackpotBody);
  const jackpotRing = new THREE.Mesh(
    new THREE.TorusGeometry(JACKPOT_TARGET.r + 0.15, 0.3, 12, 32),
    new THREE.MeshBasicMaterial({ color: COLORS.yellow }),
  );
  jackpotRing.position.z = PLAYFIELD_TOP + 1.8;
  jackpotGroup.add(jackpotRing);
  const jackpotGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: COLORS.yellow, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  jackpotGlow.scale.set(12, 12, 1);
  jackpotGlow.position.z = PLAYFIELD_TOP + 2.4;
  jackpotGroup.add(jackpotGlow);
  tableGroup.add(jackpotGroup);

  // ---- ramp: two bright rails the ball rides between, so it stays visible
  // from above (a closed tube would hide it), plus support posts. ----
  const rampCurve = new THREE.CatmullRomCurve3(RAMP_PATH.map(
    (p) => new THREE.Vector3(p.x, p.y, PLAYFIELD_TOP + p.z + 0.6),
  ));
  const railMat = new THREE.MeshBasicMaterial({
    color: COLORS.cyan, transparent: true, opacity: 0.9,
  });
  const railOffset = 1.7;
  const railCurves = [-1, 1].map((side) => {
    const pts = rampCurve.getPoints(48).map((p, i, arr) => {
      const next = arr[Math.min(i + 1, arr.length - 1)];
      const prev = arr[Math.max(i - 1, 0)];
      const dx = next.x - prev.x; const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      return new THREE.Vector3(
        p.x + (-dy / len) * railOffset * side,
        p.y + (dx / len) * railOffset * side,
        p.z,
      );
    });
    return new THREE.CatmullRomCurve3(pts);
  });
  for (const curve of railCurves) {
    tableGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 72, 0.22, 8), railMat));
  }
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x2a2a4a, roughness: 0.4, metalness: 0.6,
  });
  rampCurve.getPoints(48).forEach((p, i) => {
    if (i % 8 !== 0) return;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, p.z - PLAYFIELD_TOP, 8), postMat);
    post.position.set(p.x, p.y, PLAYFIELD_TOP + (p.z - PLAYFIELD_TOP) / 2);
    tableGroup.add(post);
  });
  const rampRing = new THREE.Mesh(
    new THREE.TorusGeometry(RAMP_SENSOR.r, 0.22, 10, 28),
    new THREE.MeshBasicMaterial({ color: COLORS.cyan }),
  );
  rampRing.position.set(RAMP_SENSOR.x, RAMP_SENSOR.y, PLAYFIELD_TOP + 0.15);
  tableGroup.add(rampRing);
  const rampLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 2.4),
    new THREE.MeshBasicMaterial({
      map: letterTexture('R', COLORS.cyanCss), transparent: true, opacity: 0.8,
    }),
  );
  rampLabel.position.set(-19, 36, PLAYFIELD_TOP + 0.15);
  tableGroup.add(rampLabel);

  // ---- flippers ----
  const leftFlipper = makeFlipperMesh(COLORS.magenta);
  leftFlipper.position.set(game.leftFlipper.pivotX, game.leftFlipper.pivotY, PLAYFIELD_TOP + 0.55);
  tableGroup.add(leftFlipper);
  const rightFlipper = makeFlipperMesh(COLORS.cyan);
  rightFlipper.scale.x = -1;
  rightFlipper.position.set(game.rightFlipper.pivotX, game.rightFlipper.pivotY, PLAYFIELD_TOP + 0.55);
  tableGroup.add(rightFlipper);

  // ---- plunger ----
  const plunger = new THREE.Group();
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 5.5, 14),
    new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.9, roughness: 0.25 }),
  );
  rod.rotation.x = Math.PI / 2;
  rod.position.set(0, 0, PLAYFIELD_TOP + 0.8);
  plunger.add(rod);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 18, 14),
    new THREE.MeshStandardMaterial({
      color: COLORS.yellow, metalness: 0.4, roughness: 0.3,
      emissive: COLORS.yellow, emissiveIntensity: 0.4,
    }),
  );
  knob.position.set(0, -2.6, PLAYFIELD_TOP + 0.8);
  plunger.add(knob);
  plunger.position.set(TABLE.plungerX, 6.5, 0);
  tableGroup.add(plunger);

  // ---- ball + trail ----
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(TABLE.ballRadius, 28, 20),
    new THREE.MeshStandardMaterial({
      color: 0xf2f2f2, metalness: 0.95, roughness: 0.18,
      emissive: 0x223344, emissiveIntensity: 0.35,
    }),
  );
  tableGroup.add(ballMesh);
  const ballLight = new THREE.PointLight(COLORS.cyan, 60, 22, 1.8);
  tableGroup.add(ballLight);
  // A soft glow riding the ball so it reads at a glance, even mid-ramp.
  const ballGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xbfefff, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  ballGlow.scale.set(7.5, 7.5, 1);
  tableGroup.add(ballGlow);
  const trailMeshes = [];
  for (let i = 0; i < 10; i += 1) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: COLORS.cyan, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    s.scale.set(2.4, 2.4, 1);
    tableGroup.add(s);
    trailMeshes.push(s);
  }

  // ---- slingshot faces (visible wedges above the flippers) ----
  const slingMat = new THREE.MeshStandardMaterial({
    color: 0x1c1440, roughness: 0.4, metalness: 0.4,
    emissive: COLORS.violet, emissiveIntensity: 0.35,
  });
  function slingWedge(sign) {
    const shape = new THREE.Shape();
    shape.moveTo(sign * 16.5, 22);
    shape.lineTo(sign * 10.5, 16);
    shape.lineTo(sign * 12.5, 9);
    shape.lineTo(sign * 16.5, 12);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.8, bevelEnabled: false });
    const mesh = new THREE.Mesh(geo, slingMat);
    mesh.position.z = PLAYFIELD_TOP;
    return mesh;
  }
  tableGroup.add(slingWedge(-1));
  tableGroup.add(slingWedge(1));

  let shakeAmount = 0;
  let framing = { pos: cameraHome, look: lookHome };

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  /** Copy the physics state onto the meshes. */
  function sync(gameState, elapsed) {
    const ball = gameState.ball;
    const ballZ = ball.onRamp
      ? PLAYFIELD_TOP + (ball.rampZ ?? 1.5) + 0.4
      : BALL_REST_Z;
    ballMesh.position.set(ball.x, ball.y, ballZ);
    ballLight.position.set(ball.x, ball.y, ballZ + 2.5);
    ballGlow.position.set(ball.x, ball.y, ballZ + 0.5);

    // Motion trail: newest first, fading out.
    const trail = ball.trail || [];
    for (let i = 0; i < trailMeshes.length; i += 1) {
      const s = trailMeshes[i];
      const p = trail[trail.length - 1 - i * 1];
      if (p && gameState.phase !== 'title') {
        s.position.set(p.x, p.y, BALL_REST_Z);
        s.material.opacity = 0.4 * (1 - i / trailMeshes.length);
        const sc = 2.4 * (1 - i / trailMeshes.length * 0.7);
        s.scale.set(sc, sc, 1);
      } else {
        s.material.opacity = 0;
      }
    }

    leftFlipper.rotation.z = gameState.leftFlipper.angle;
    rightFlipper.rotation.z = -gameState.rightFlipper.angle;

    // Title-screen idle shimmer: the bumpers breathe even before play.
    const idle = gameState.phase === 'title'
      ? 0.35 + 0.2 * Math.sin(elapsed * 2.4) : 0;
    BUMPERS.forEach((b, i) => {
      const flash = Math.max(gameState.table.bumpers[i].flash, idle);
      bumperParts[i].glow.material.opacity = 0.22 + flash * 0.65;
      bumperParts[i].body.material.emissiveIntensity = 0.25 + flash * 1.6;
      const sc = 1 + flash * 0.07;
      bumperParts[i].ring.scale.set(sc, sc, 1);
    });

    TARGETS.forEach((t, i) => {
      const down = gameState.table.targetsDown[i];
      targetParts[i].group.position.z = down ? -1.35 : 0;
      targetParts[i].mat.emissiveIntensity = down ? 0.05 : 0.7;
      targetParts[i].face.material.color.setHex(down ? 0x442200 : COLORS.yellow);
    });

    LANES.forEach((lane, i) => {
      const lit = gameState.table.lanesLit[i];
      laneParts[i].disc.material.color.setHex(lit ? COLORS.cyan : 0x223344);
      laneParts[i].letter.material.opacity = lit ? 1 : 0.3;
    });

    const jackpotLit = gameState.table.jackpotLit;
    jackpotRing.material.color.setHex(jackpotLit ? COLORS.yellow : 0x554400);
    jackpotGlow.material.opacity = jackpotLit
      ? 0.45 + 0.3 * Math.sin(elapsed * 6) : 0;
    jackpotBody.material.emissiveIntensity = jackpotLit ? 1.2 : 0.2;

    railMat.opacity = 0.75 + gameState.table.rampFlash * 0.25;
    rampRing.material.color.setHex(
      gameState.table.rampFlash > 0.4 ? COLORS.magenta : COLORS.cyan,
    );

    plunger.position.y = 6.5 - (gameState.plungerCharging ? gameState.plungerCharge * 2.4 : 0);
  }

  function setFraming(name) {
    if (name === 'title' || name === 'end') {
      framing = {
        pos: new THREE.Vector3(0, -42, 106),
        look: new THREE.Vector3(0, 43, 0),
      };
    } else if (name === 'jackpot') {
      framing = {
        pos: new THREE.Vector3(0, -32, 88),
        look: new THREE.Vector3(0, 50, 0),
      };
    } else {
      framing = {
        pos: new THREE.Vector3(0, -36, 98),
        look: new THREE.Vector3(0, 43, 0),
      };
    }
    camera.position.copy(framing.pos);
    camera.lookAt(framing.look);
  }

  function render(elapsed) {
    if (shakeAmount > 0.01) {
      camera.position.x = framing.pos.x + (Math.random() - 0.5) * shakeAmount;
      camera.position.y = framing.pos.y + (Math.random() - 0.5) * shakeAmount;
      shakeAmount *= 0.86;
    } else {
      camera.position.copy(framing.pos);
    }
    camera.lookAt(framing.look);
    renderer.render(scene, camera);
  }

  return {
    ready: Promise.resolve(true),
    sync,
    render,
    setFraming,
    shake(amount) { shakeAmount = amount; },
    resize,
  };
}
