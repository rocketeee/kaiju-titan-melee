#!/usr/bin/env node
/**
 * KAIJU: TITAN MELEE — Live Local WebGL2 Playtester & 1920x1080 Screenshot Director
 * Zero external dependencies: uses Node 25 built-in http, fs, child_process, fetch, and WebSocket CDP.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const SCREENSHOT_DIR = path.join(PROJECT_ROOT, 'docs', 'screenshots');
const REPORT_PATH = path.join(__dirname, 'qa_report.json');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PREVIEW_HOST = '127.0.0.1';
const PREVIEW_PORT = 4173;
const CDP_PORT = 9222;
const BASE_URL = `http://${PREVIEW_HOST}:${PREVIEW_PORT}`;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startStaticServer(rootDir, port) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', `http://${PREVIEW_HOST}:${port}`);
        let relPath = decodeURIComponent(reqUrl.pathname);
        if (relPath === '/' || relPath === '') relPath = '/index.html';
        const fullPath = path.resolve(rootDir, '.' + relPath);
        if (!fullPath.startsWith(rootDir)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        let targetFile = fullPath;
        if (fs.existsSync(targetFile) && fs.statSync(targetFile).isDirectory()) {
          targetFile = path.join(targetFile, 'index.html');
        }
        if (!fs.existsSync(targetFile)) {
          res.writeHead(404);
          res.end(`Not Found: ${relPath}`);
          return;
        }
        const ext = path.extname(targetFile).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        const stat = fs.statSync(targetFile);
        res.writeHead(200, {
          'Content-Type': mime,
          'Content-Length': stat.size,
          'Cache-Control': 'no-cache',
        });
        fs.createReadStream(targetFile).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end(String(err));
      }
    });
    server.on('error', reject);
    server.listen(port, PREVIEW_HOST, () => resolve(server));
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (err) => reject(err));
      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
        if (msg.id) {
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            if (msg.error) {
              entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message}`));
            } else {
              entry.resolve(msg.result);
            }
          }
        } else if (msg.method) {
          const cbs = this.listeners.get(msg.method);
          if (cbs) {
            for (const cb of cbs) cb(msg.params);
          }
        }
      });
      ws.addEventListener('close', () => {
        for (const entry of this.pending.values()) {
          entry.reject(new Error('CDP WebSocket closed'));
        }
        this.pending.clear();
      });
    });
  }

  on(method, cb) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(cb);
  }

  send(method, params = {}, timeoutMs = 30000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout (${timeoutMs}ms) on ${method}`));
        }
      }, timeoutMs);
      this.pending.set(id, {
        method,
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression, awaitPromise = true) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
    });
    if (res.exceptionDetails) {
      const text =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        'Evaluate exception';
      throw new Error(`JS Eval failed: ${text}`);
    }
    return res.result?.value;
  }

  async close() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.close();
    }
  }
}

async function waitForCDP(port, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (resp.ok) {
        const targets = await resp.json();
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page;
      }
    } catch {
      // Chrome still booting
    }
    await sleep(200);
  }
  throw new Error(`Timed out waiting for Chrome CDP on port ${port}`);
}

async function waitForCondition(cdp, jsExpr, label, timeoutMs = 25000, pollMs = 150) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const val = await cdp.evaluate(jsExpr);
      if (val) return val;
    } catch {
      // Page may still be navigating
    }
    await sleep(pollMs);
  }
  throw new Error(`Timed out waiting for condition: ${label}`);
}

async function waitAnimationFrames(cdp, count = 4) {
  await cdp.evaluate(`
    new Promise((resolve) => {
      let n = 0;
      const step = () => {
        if (++n >= ${count}) resolve(true);
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    })
  `);
}

async function saveScreenshot(cdp, filename) {
  await waitAnimationFrames(cdp, 3);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const outPath = path.join(SCREENSHOT_DIR, filename);
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`  [SHOT] Saved ${filename} (${sizeKb} KB)`);
  return outPath;
}

const KEY_DEFS = {
  KeyW: { key: 'w', code: 'KeyW', keyCode: 87 },
  KeyA: { key: 'a', code: 'KeyA', keyCode: 65 },
  KeyS: { key: 's', code: 'KeyS', keyCode: 83 },
  KeyD: { key: 'd', code: 'KeyD', keyCode: 68 },
  KeyJ: { key: 'j', code: 'KeyJ', keyCode: 74 },
  KeyK: { key: 'k', code: 'KeyK', keyCode: 75 },
  KeyU: { key: 'u', code: 'KeyU', keyCode: 85 },
  KeyL: { key: 'l', code: 'KeyL', keyCode: 76 },
  KeyI: { key: 'i', code: 'KeyI', keyCode: 73 },
  KeyO: { key: 'o', code: 'KeyO', keyCode: 79 },
  Space: { key: ' ', code: 'Space', keyCode: 32 },
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
};

async function keyDown(cdp, code) {
  const def = KEY_DEFS[code];
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: def.key,
    code: def.code,
    windowsVirtualKeyCode: def.keyCode,
    nativeVirtualKeyCode: def.keyCode,
  });
}

async function keyUp(cdp, code) {
  const def = KEY_DEFS[code];
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: def.key,
    code: def.code,
    windowsVirtualKeyCode: def.keyCode,
    nativeVirtualKeyCode: def.keyCode,
  });
}

async function tapKey(cdp, code, holdMs = 80) {
  await keyDown(cdp, code);
  await sleep(holdMs);
  await keyUp(cdp, code);
}

async function clickSelector(cdp, selector) {
  const rect = await cdp.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);
  if (!rect || rect.w <= 0 || rect.h <= 0) {
    throw new Error(`Element not clickable/visible: ${selector}`);
  }
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: rect.x,
    y: rect.y,
    button: 'none',
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: rect.x,
    y: rect.y,
    button: 'left',
    clickCount: 1,
  });
  await sleep(40);
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: rect.x,
    y: rect.y,
    button: 'left',
    clickCount: 1,
  });
}

async function navigateAndWaitReady(cdp, url) {
  const loadPromise = new Promise((resolve) => {
    const handler = () => resolve();
    cdp.on('Page.loadEventFired', handler);
    setTimeout(resolve, 12000);
  });
  await cdp.send('Page.navigate', { url });
  await loadPromise;
}

async function setDesktopViewport(cdp) {
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false,
  });
}

async function setMobileViewport(cdp) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 915,
    height: 412,
    deviceScaleFactor: 2,
    mobile: true,
    screenOrientation: { type: 'landscapePrimary', angle: 90 },
  });
  await cdp.send('Emulation.setTouchEmulationEnabled', {
    enabled: true,
    maxTouchPoints: 5,
  });
}

function killChromeProcess(proc) {
  if (!proc || !proc.pid) return;
  try {
    execFileSync('taskkill', ['/F', '/T', '/PID', String(proc.pid)], {
      stdio: 'ignore',
    });
  } catch {
    // Already exited
  }
}

async function main() {
  if (!fs.existsSync(DIST_DIR)) {
    throw new Error(`dist/ not found at ${DIST_DIR}`);
  }
  if (!fs.existsSync(CHROME_PATH)) {
    throw new Error(`Chrome not found at ${CHROME_PATH}`);
  }
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiju-qa-chrome-'));
  let server = null;
  let chromeProc = null;
  let cdp = null;

  const telemetry = {
    startedAt: new Date().toISOString(),
    gpuInfo: null,
    consoleLogs: [],
    consoleErrors: [],
    pageExceptions: [],
    browserLogErrors: [],
    failedNetwork: [],
    phases: {},
    screenshots: [],
  };

  let currentPhase = 'init';

  try {
    console.log('[1/6] Starting local static HTTP server on', BASE_URL);
    server = await startStaticServer(DIST_DIR, PREVIEW_PORT);

    console.log('[2/6] Launching Chrome with GPU WebGL2 (ANGLE D3D11)...');
    const chromeArgs = [
      '--headless=new',
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      `--remote-debugging-port=${CDP_PORT}`,
      '--window-size=1920,1080',
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      'about:blank',
    ];
    chromeProc = spawn(CHROME_PATH, chromeArgs, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });

    const target = await waitForCDP(CDP_PORT);
    cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Network.enable');

    // Capture ALL console, exception, log, and network failure events
    cdp.on('Runtime.consoleAPICalled', (params) => {
      const text = (params.args || [])
        .map((a) => (a.value !== undefined ? String(a.value) : a.description || a.type))
        .join(' ');
      const entry = { phase: currentPhase, type: params.type, text };
      telemetry.consoleLogs.push(entry);
      if (params.type === 'error') {
        telemetry.consoleErrors.push(entry);
        console.error(`  [CONSOLE ERROR @ ${currentPhase}]`, text);
      }
    });

    cdp.on('Runtime.exceptionThrown', (params) => {
      const d = params.exceptionDetails || {};
      const text = d.exception?.description || d.text || 'Unknown exception';
      const entry = { phase: currentPhase, text, url: d.url, line: d.lineNumber };
      telemetry.pageExceptions.push(entry);
      console.error(`  [PAGE EXCEPTION @ ${currentPhase}]`, text);
    });

    cdp.on('Log.entryAdded', (params) => {
      const e = params.entry || {};
      if (e.level === 'error') {
        const entry = { phase: currentPhase, source: e.source, text: e.text, url: e.url };
        telemetry.browserLogErrors.push(entry);
        console.error(`  [LOG ERROR @ ${currentPhase}]`, e.text);
      }
    });

    const reqUrls = new Map();
    cdp.on('Network.requestWillBeSent', (params) => {
      reqUrls.set(params.requestId, params.request?.url || '');
    });
    cdp.on('Network.responseReceived', (params) => {
      const status = params.response?.status ?? 0;
      if (status >= 400) {
        const entry = {
          phase: currentPhase,
          status,
          url: params.response?.url || reqUrls.get(params.requestId) || '',
        };
        telemetry.failedNetwork.push(entry);
        console.error(`  [HTTP ${status} @ ${currentPhase}]`, entry.url);
      }
    });
    cdp.on('Network.loadingFailed', (params) => {
      if (params.canceled) return; // Ignore intentional navigation cancellations
      const entry = {
        phase: currentPhase,
        errorText: params.errorText,
        url: reqUrls.get(params.requestId) || '',
      };
      telemetry.failedNetwork.push(entry);
      console.error(`  [NET FAIL @ ${currentPhase}]`, entry.errorText, entry.url);
    });

    await setDesktopViewport(cdp);

    // =========================================================================
    // PHASE 1: Title Screen Live Verification
    // =========================================================================
    currentPhase = 'title_screen';
    console.log('[3/6] Phase 1: Title Screen live WebGL2 verification...');
    await navigateAndWaitReady(cdp, `${BASE_URL}/`);

    await waitForCondition(
      cdp,
      `Boolean(window.__GAME_DEBUG__ && window.__GAME_DEBUG__.getState().screen === 'title' && window.__GAME_DEBUG__.getState().loadedModels.loadedModels > 0)`,
      'Title screen + loaded 3D models',
      30000,
    );

    // Probe WebGL2 GPU string via an offscreen canvas (doesn't touch #game-canvas)
    telemetry.gpuInfo = await cdp.evaluate(`(() => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      if (!gl) return { webgl2: false };
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const info = {
        webgl2: true,
        vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        version: gl.getParameter(gl.VERSION),
      };
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return info;
    })()`);
    console.log('  [GPU]', JSON.stringify(telemetry.gpuInfo));

    // Wait ~1.5s for FPS counter & Title Arena animation to settle
    await sleep(1500);
    const titleState = await cdp.evaluate(`window.__GAME_DEBUG__.getState()`);
    console.log('  [TITLE STATE]', JSON.stringify(titleState));
    telemetry.phases.title = titleState;

    const titleShot = await saveScreenshot(cdp, '00_title_screen.png');
    telemetry.screenshots.push(titleShot);

    // =========================================================================
    // PHASE 2: Campaign Map Navigation
    // =========================================================================
    currentPhase = 'campaign_map';
    console.log('[4/6] Phase 2: Campaign Map + Live Match Playtest...');
    await clickSelector(cdp, '[data-act="campaign"]');
    await waitForCondition(
      cdp,
      `window.__GAME_DEBUG__.getState().screen === 'campaign_map'`,
      'Campaign Map screen',
    );
    await sleep(500);
    const campShot = await saveScreenshot(cdp, '07_campaign_map.png');
    telemetry.screenshots.push(campShot);
    telemetry.phases.campaignMap = await cdp.evaluate(`window.__GAME_DEBUG__.getState()`);

    // =========================================================================
    // PHASE 3: Real Live Match Playtest (Campaign -> Select -> Combat -> Actions -> Pause/MoveList)
    // =========================================================================
    currentPhase = 'live_match';
    await clickSelector(cdp, '[data-act="choose-fighter"]');
    await waitForCondition(
      cdp,
      `window.__GAME_DEBUG__.getState().screen === 'character_select'`,
      'Character Select screen',
    );
    await sleep(600);
    await clickSelector(cdp, '[data-act="launch"]');
    await waitForCondition(
      cdp,
      `window.__GAME_DEBUG__.getState().screen === 'combat'`,
      'Combat screen (after VS Splash)',
      25000,
    );
    await sleep(600);

    const readCombatHud = async () =>
      cdp.evaluate(`(() => {
        const parseHp = (sel) => {
          const t = document.querySelector(sel)?.textContent || '0 / 0';
          const m = t.match(/(\\d+)\\s*\\/\\s*(\\d+)/);
          return m ? { hp: Number(m[1]), maxHp: Number(m[2]) } : { hp: 0, maxHp: 0 };
        };
        const destrText = document.querySelector('[data-hud="destr"]')?.textContent || '0%';
        const destrPct = Number((destrText.match(/(\\d+)/) || [0, 0])[1]);
        const timer = document.querySelector('[data-hud="timer"]')?.textContent || '';
        return {
          state: window.__GAME_DEBUG__.getState(),
          player: parseHp('[data-slot="player"] [data-f="hp-num"]'),
          cpu: parseHp('[data-slot="cpu"] [data-f="hp-num"]'),
          destructionPct: destrPct,
          timer,
        };
      })()`);

    const initialCombat = await readCombatHud();
    console.log('  [COMBAT START]', JSON.stringify({
      playerHp: initialCombat.player,
      cpuHp: initialCombat.cpu,
      destr: initialCombat.destructionPct,
      fps: initialCombat.state.fps,
    }));

    // Simulate real player movement, Light/Heavy combos, Beam, Grab, Jump, Block
    // Move forward & toward opponent (right/forward) + unleash attacks
    await keyDown(cdp, 'KeyD');
    await keyDown(cdp, 'KeyW');
    await sleep(900);
    await keyUp(cdp, 'KeyW');
    await keyUp(cdp, 'KeyD');

    // Light-Light-Heavy combo x2
    for (let c = 0; c < 2; c++) {
      await tapKey(cdp, 'KeyJ', 70);
      await sleep(140);
      await tapKey(cdp, 'KeyJ', 70);
      await sleep(140);
      await tapKey(cdp, 'KeyK', 90);
      await sleep(320);
    }

    // Beam hold (deals damage to enemy + nearby buildings!)
    await keyDown(cdp, 'KeyI');
    await sleep(1100);
    await keyUp(cdp, 'KeyI');
    await sleep(250);

    // Move laterally to smash/approach nearby buildings + Grab + Heavy + Jump + Block
    await keyDown(cdp, 'KeyA');
    await sleep(550);
    await keyUp(cdp, 'KeyA');
    await tapKey(cdp, 'KeyU', 90);
    await sleep(250);
    await tapKey(cdp, 'KeyK', 90);
    await sleep(250);
    await tapKey(cdp, 'Space', 80);
    await sleep(250);
    await keyDown(cdp, 'KeyL');
    await sleep(300);
    await keyUp(cdp, 'KeyL');

    // Trigger Rage Overdrive + Rage Ultimate (also fires massive AoE that hits enemy & collapses buildings!)
    await cdp.evaluate(`window.__GAME_DEBUG__.triggerAction('player', 'rage')`);
    await sleep(250);
    await tapKey(cdp, 'KeyO', 100);
    await sleep(400);
    await cdp.evaluate(`window.__GAME_DEBUG__.triggerAction('player', 'ultimate')`);
    await sleep(1500);

    // Extra beam sweep to ensure buildings & enemy took clear hits
    await keyDown(cdp, 'KeyD');
    await sleep(450);
    await keyUp(cdp, 'KeyD');
    await tapKey(cdp, 'KeyJ', 70);
    await sleep(120);
    await tapKey(cdp, 'KeyK', 90);
    await sleep(450);

    const afterCombat = await readCombatHud();
    console.log('  [COMBAT AFTER ACTIONS]', JSON.stringify({
      playerHp: afterCombat.player,
      cpuHp: afterCombat.cpu,
      destr: afterCombat.destructionPct,
      timer: afterCombat.timer,
      fps: afterCombat.state.fps,
      errorCount: afterCombat.state.errorCount,
    }));

    // Test Pause -> Resume -> Move List Modal -> Close
    await clickSelector(cdp, '[data-hud-btn="pause"]');
    await waitForCondition(
      cdp,
      `window.__GAME_DEBUG__.getState().screen === 'pause'`,
      'Pause screen',
    );
    const pausedScreenOk = true;
    await sleep(250);
    await clickSelector(cdp, '[data-act="resume"]');
    await waitForCondition(
      cdp,
      `window.__GAME_DEBUG__.getState().screen === 'combat'`,
      'Resume back to combat',
    );
    await sleep(200);

    // Open MoveList via HUD button (pauses & opens MoveListModal)
    await clickSelector(cdp, '[data-hud-btn="movelist"]');
    await sleep(350);
    const moveListAudit = await cdp.evaluate(`(() => {
      const modal = document.querySelector('.movelist-backdrop, .movelist-modal');
      const visible = modal ? !modal.classList.contains('is-hidden') && modal.getBoundingClientRect().width > 100 : false;
      const textLen = modal ? (modal.textContent || '').trim().length : 0;
      return { visible, textLen, screen: window.__GAME_DEBUG__.getState().screen };
    })()`);
    console.log('  [PAUSE & MOVELIST]', JSON.stringify({ pausedScreenOk, moveListAudit }));

    telemetry.phases.liveMatch = {
      initial: initialCombat,
      after: afterCombat,
      hpChanged:
        afterCombat.cpu.hp < initialCombat.cpu.hp ||
        afterCombat.player.hp < initialCombat.player.hp,
      cpuHpDecreased: afterCombat.cpu.hp < initialCombat.cpu.hp,
      buildingsDamagedOrCollapsed: afterCombat.destructionPct > initialCombat.destructionPct,
      pausedScreenOk,
      moveListAudit,
    };

    // =========================================================================
    // PHASE 4: Real Mobile Landscape Viewport (915x412 @ 2x) + Touch Ergonomics Audit
    // =========================================================================
    currentPhase = 'mobile_viewport';
    console.log('[5/6] Phase 4: Mobile Landscape Viewport (915x412 @ 2x) HUD & Touch audit...');
    await setMobileViewport(cdp);
    await navigateAndWaitReady(cdp, `${BASE_URL}/`);
    await waitForCondition(
      cdp,
      `Boolean(window.__GAME_DEBUG__ && window.__GAME_DEBUG__.getState().screen === 'title')`,
      'Mobile title load',
    );

    // Start a real live versus match on Osaka Citadel Sunset with touch controls enabled
    await cdp.evaluate(`window.__GAME_DEBUG__.startQuickMatch('atomic_rex', 'aureus_07', 'osaka_citadel', 'versus', 'sunset')`);
    await waitForCondition(
      cdp,
      `window.__GAME_DEBUG__.getState().screen === 'combat'`,
      'Mobile live combat',
    );
    await cdp.evaluate(`window.__GAME_DEBUG__.toggleTouch(true)`);
    await sleep(700);
    // Do a quick live move + beam so combat is active on screen
    await keyDown(cdp, 'KeyD');
    await sleep(350);
    await keyUp(cdp, 'KeyD');
    await keyDown(cdp, 'KeyI');
    await sleep(350);

    const mobileAudit = await cdp.evaluate(`(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rectOf = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          left: Math.round(r.left * 10) / 10,
          top: Math.round(r.top * 10) / 10,
          right: Math.round(r.right * 10) / 10,
          bottom: Math.round(r.bottom * 10) / 10,
          width: Math.round(r.width * 10) / 10,
          height: Math.round(r.height * 10) / 10,
        };
      };
      const overlaps = (a, b, tol = 2) => {
        if (!a || !b) return false;
        return !(a.right <= b.left + tol || a.left >= b.right - tol || a.bottom <= b.top + tol || a.top >= b.bottom - tol);
      };

      const touchRoot = document.querySelector('.touch-controls');
      const touchVisible = Boolean(touchRoot && !touchRoot.classList.contains('is-touch-hidden'));
      const p1Hud = rectOf(document.querySelector('.hud-fighter--player'));
      const centerHud = rectOf(document.querySelector('.hud-center'));
      const cpuHud = rectOf(document.querySelector('.hud-fighter--cpu'));
      const stickBase = rectOf(document.querySelector('.touch-stick-base'));
      const btnNodes = Array.from(document.querySelectorAll('.touch-btn'));
      const buttons = btnNodes.map((b) => ({
        action: b.dataset.action,
        rect: rectOf(b),
        label: b.textContent.replace(/\\s+/g, ' ').trim(),
      }));

      const issues = [];
      if (!touchVisible) issues.push('Touch controls hidden on mobile viewport!');
      if (overlaps(p1Hud, centerHud)) issues.push('HUD overlap: player vs center');
      if (overlaps(centerHud, cpuHud)) issues.push('HUD overlap: center vs cpu');
      if (overlaps(p1Hud, cpuHud)) issues.push('HUD overlap: player vs cpu');

      const topBars = [
        { name: 'p1Hud', rect: p1Hud },
        { name: 'centerHud', rect: centerHud },
        { name: 'cpuHud', rect: cpuHud },
      ];
      for (const tb of topBars) {
        if (overlaps(tb.rect, stickBase)) issues.push('Overlap: ' + tb.name + ' vs stickBase');
        for (const b of buttons) {
          if (overlaps(tb.rect, b.rect)) issues.push('Overlap: ' + tb.name + ' vs btn:' + b.action);
        }
      }
      for (const b of buttons) {
        if (overlaps(stickBase, b.rect)) issues.push('Overlap: stickBase vs btn:' + b.action);
        if (b.rect.left < -1 || b.rect.top < -1 || b.rect.right > vw + 1 || b.rect.bottom > vh + 1) {
          issues.push('Out-of-bounds btn:' + b.action + ' ' + JSON.stringify(b.rect));
        }
      }
      for (let i = 0; i < buttons.length; i++) {
        for (let j = i + 1; j < buttons.length; j++) {
          if (overlaps(buttons[i].rect, buttons[j].rect, 1)) {
            issues.push('Button overlap: ' + buttons[i].action + ' vs ' + buttons[j].action);
          }
        }
      }
      if (stickBase && (stickBase.left < -1 || stickBase.top < -1 || stickBase.right > vw + 1 || stickBase.bottom > vh + 1)) {
        issues.push('Out-of-bounds stickBase ' + JSON.stringify(stickBase));
      }

      // Check text truncation on HUD names & buttons
      const truncations = [];
      document.querySelectorAll('.hud-fighter-name strong, .hud-stage-meta, .hud-hp-num, .touch-btn__main, .touch-btn__sub').forEach((el) => {
        if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
          truncations.push({
            cls: el.className,
            text: el.textContent.trim(),
            scrollW: el.scrollWidth,
            clientW: el.clientWidth,
          });
        }
      });

      return {
        viewport: { vw, vh, dpr: window.devicePixelRatio },
        touchVisible,
        p1Hud,
        centerHud,
        cpuHud,
        stickBase,
        buttons,
        issues,
        truncations,
        gameState: window.__GAME_DEBUG__.getState(),
      };
    })()`);

    const mobShot = await saveScreenshot(cdp, '08_mobile_viewport.png');
    await keyUp(cdp, 'KeyI');
    telemetry.screenshots.push(mobShot);
    telemetry.phases.mobileViewport = mobileAudit;
    console.log('  [MOBILE AUDIT]', JSON.stringify({
      viewport: mobileAudit.viewport,
      touchVisible: mobileAudit.touchVisible,
      issues: mobileAudit.issues,
      truncations: mobileAudit.truncations,
    }));

    // =========================================================================
    // PHASE 5: Capture All 6 High-Impact 1920x1080 Showcase Screenshots
    // =========================================================================
    console.log('[6/6] Phase 5: Capturing 6x 1920x1080 Showcase Screenshots...');
    await setDesktopViewport(cdp);

    const showcaseJobs = [
      { shot: 'hero', file: '01_hero_clash.png' },
      { shot: 'beam_clash', file: '02_beam_clash_boss.png' },
      { shot: 'king_joe_ult', file: '03_king_joe_ultimate.png' },
      { shot: 'destruction', file: '04_city_destruction.png' },
      { shot: 'character_select', file: '05_character_select_3d.png' },
      { shot: 'mobile_hud', file: '06_mobile_hud_combat.png' },
    ];

    telemetry.phases.showcases = {};
    for (const job of showcaseJobs) {
      currentPhase = `showcase:${job.shot}`;
      console.log(`  Loading ?showcase=${job.shot} ...`);
      await navigateAndWaitReady(cdp, `${BASE_URL}/?showcase=${job.shot}`);
      await waitForCondition(
        cdp,
        `window.__SHOWCASE_READY__ === true`,
        `__SHOWCASE_READY__ for ${job.shot}`,
        35000,
      );
      await waitAnimationFrames(cdp, 4);
      const state = await cdp.evaluate(`window.__GAME_DEBUG__.getState()`);
      const outPath = await saveScreenshot(cdp, job.file);
      telemetry.screenshots.push(outPath);
      telemetry.phases.showcases[job.shot] = {
        file: job.file,
        loadedModels: state.loadedModels,
        errorCount: state.errorCount,
        fps: state.fps,
      };
      console.log(`    models=${state.loadedModels.loadedModels}, tris=${state.loadedModels.totalTriangles}, errs=${state.errorCount}`);
    }

    telemetry.finishedAt = new Date().toISOString();
    telemetry.summary = {
      consoleErrorCount: telemetry.consoleErrors.length,
      pageExceptionCount: telemetry.pageExceptions.length,
      browserLogErrorCount: telemetry.browserLogErrors.length,
      failedNetworkCount: telemetry.failedNetwork.length,
      totalScreenshots: telemetry.screenshots.length,
    };

    fs.writeFileSync(REPORT_PATH, JSON.stringify(telemetry, null, 2), 'utf8');
    console.log('\n=== QA PLAYTEST & CAPTURE COMPLETE ===');
    console.log(JSON.stringify(telemetry.summary, null, 2));
    console.log('Report written to:', REPORT_PATH);
  } finally {
    if (cdp) {
      try {
        await cdp.send('Browser.close', {}, 3000);
      } catch {
        // Ignore if already closing
      }
      await cdp.close();
    }
    if (chromeProc) {
      await sleep(300);
      killChromeProcess(chromeProc);
    }
    if (server) {
      await new Promise((resolve) => server.close(() => resolve()));
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Temp cleanup best-effort
    }
  }
}

main().catch((err) => {
  console.error('QA SCRIPT FATAL ERROR:', err);
  process.exitCode = 1;
});
