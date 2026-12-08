// Screenshot harness: drives the headless Chromium build in the Playwright
// cache over CDP, opens each scene from shots.json, waits for the game's
// window.__npReady flag, and saves a JPEG per scene into screenshots/.
// Also reports any console errors the page logged. Node 22, stdlib only.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = join(here, '..');
const PORT = 9334;
const BASE = 'http://127.0.0.1:8138';
const chromePath = join(
  homedir(),
  '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
);
if (!existsSync(chromePath)) {
  console.error(`headless chromium not found at ${chromePath}`);
  process.exit(1);
}

const chrome = spawn(chromePath, [
  `--remote-debugging-port=${PORT}`,
  '--remote-debugging-address=127.0.0.1',
  '--user-data-dir=/tmp/np-profile-capture',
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
  const res = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  }, sessionId);
  if (res.exceptionDetails) {
    throw new Error(`evaluate failed: ${res.exceptionDetails.text}`);
  }
  return res.result?.value;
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

  const shots = JSON.parse(readFileSync(join(repo, 'shots.json'), 'utf8'));
  mkdirSync(join(repo, 'screenshots'), { recursive: true });
  for (const shot of shots) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, sessionId);
    await send('Runtime.enable', {}, sessionId);
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440, height: 900, deviceScaleFactor: 1, mobile: false,
    }, sessionId);
    await send('Page.navigate', { url: `${BASE}/index.html${shot.query}` }, sessionId);
    // The page's main thread blocks for a while on first WebGL render under
    // SwiftShader, so be patient: poll for up to ~100 s per scene.
    let ready = false;
    for (let i = 0; i < 200 && !ready; i += 1) {
      await sleep(500);
      ready = await evaluate(sessionId, 'window.__npReady === true').catch(() => false);
    }
    if (!ready) throw new Error(`scene ${shot.name} never flagged ready`);
    await sleep(350);
    const shotRes = await send('Page.captureScreenshot', {
      format: 'jpeg', quality: 80, captureBeyondViewport: false,
    }, sessionId);
    const outPath = join(repo, 'screenshots', shot.name);
    writeFileSync(outPath, Buffer.from(shotRes.data, 'base64'));
    console.log(`captured ${shot.name}`);
    await send('Target.closeTarget', { targetId });
  }
  if (consoleErrors.length) {
    console.log('CONSOLE ERRORS:');
    for (const line of consoleErrors) console.log(`  ${line}`);
  } else {
    console.log('no console errors');
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => {
    try { ws?.close(); } catch { /* already closed */ }
    chrome.kill('SIGKILL');
  });
