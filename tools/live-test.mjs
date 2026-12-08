// Live-play smoke test (dev only): opens the game with no ?shot, plays it
// with real key events over CDP, and reports console errors plus the score.
// Node 22, stdlib only.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PORT = 9335;
const BASE = 'http://127.0.0.1:8138';
const chromePath = join(
  homedir(),
  '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
);
if (!existsSync(chromePath)) {
  console.error('headless chromium not found');
  process.exit(1);
}

const chrome = spawn(chromePath, [
  `--remote-debugging-port=${PORT}`,
  '--remote-debugging-address=127.0.0.1',
  '--user-data-dir=/tmp/np-profile-live',
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--window-size=1440,900',
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function debuggerUrl() {
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      const json = await res.json();
      if (json.webSocketDebuggerUrl) return json.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('chromium debugger never came up');
}

let msgId = 0;
const pending = new Map();
const consoleErrors = [];
let ws;

function send(method, params = {}, sessionId) {
  msgId += 1;
  const id = msgId;
  return new Promise((resolvePromise, rejectPromise) => {
    pending.set(id, { resolvePromise, rejectPromise });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}

async function evaluate(sessionId, expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (res.exceptionDetails) throw new Error(`evaluate failed: ${res.exceptionDetails.text}`);
  return res.result?.value;
}

async function key(sessionId, type, code, keyName) {
  await send('Input.dispatchKeyEvent', { type, code, key: keyName, windowsVirtualKeyCode: code === 'Space' ? 32 : 0 }, sessionId);
}

async function main() {
  ws = new WebSocket(await debuggerUrl());
  await new Promise((resolvePromise) => ws.addEventListener('open', resolvePromise, { once: true }));
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolvePromise, rejectPromise } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rejectPromise(new Error(msg.error.message));
      else resolvePromise(msg.result);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(`exception: ${msg.params.exceptionDetails?.text ?? 'unknown'}`);
    }
  });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  await send('Page.navigate', { url: `${BASE}/index.html` }, sessionId);
  await sleep(4000); // first WebGL frames under SwiftShader are slow

  // Start the game, charge the plunger, launch.
  await key(sessionId, 'keyDown', 'Enter', 'Enter');
  await key(sessionId, 'keyUp', 'Enter', 'Enter');
  await sleep(800);
  await key(sessionId, 'keyDown', 'Space', ' ');
  await sleep(900);
  await key(sessionId, 'keyUp', 'Space', ' ');
  // Mash the flippers for a few seconds of live play.
  for (let i = 0; i < 14; i += 1) {
    const code = i % 2 === 0 ? 'KeyZ' : 'KeyM';
    const name = i % 2 === 0 ? 'z' : 'm';
    await key(sessionId, 'keyDown', code, name);
    await sleep(120);
    await key(sessionId, 'keyUp', code, name);
    await sleep(180);
  }
  const score = await evaluate(sessionId, "document.getElementById('score').textContent");
  const mult = await evaluate(sessionId, "document.getElementById('mult').textContent");
  const ballLabel = await evaluate(sessionId, "document.getElementById('ballLabel').textContent");
  const ticker = await evaluate(sessionId, "document.getElementById('ticker').innerText");
  const titleHidden = await evaluate(sessionId, "document.getElementById('titleScreen').classList.contains('hidden')");
  console.log(`score=${score} mult=${mult} ball=${ballLabel} titleHidden=${titleHidden}`);
  console.log(`ticker:\n${ticker}`);
  console.log(consoleErrors.length ? `CONSOLE ERRORS:\n${consoleErrors.join('\n')}` : 'no console errors');
  await send('Target.closeTarget', { targetId });
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => { try { ws?.close(); } catch { /* already closed */ } chrome.kill('SIGKILL'); });
