#!/usr/bin/env node
/**
 * Hi-CHD 真实浏览器端到端验收。
 * 启动 Vite preview -> playwright-core + 本机 Chrome -> 真实键盘/鼠标驱动全部 9 组场景。
 * 截图与报告输出到 test-results/（gitignored）。
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const resultsDir = path.join(root, 'test-results');
const port = Number(process.env.E2E_PORT || 4173);
const baseURL = `http://127.0.0.1:${port}`;
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const headless = process.env.E2E_HEADED !== '1';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

mkdirSync(resultsDir, { recursive: true });

const meta = JSON.parse(gunzipSync(readFileSync(path.join(root, 'public/assets/meta.json.gz'))).toString('utf8'));
const boundaryFeature = meta.data.features.find(f => f.id === 271773865);
const boundary = boundaryFeature.geometry.coordinates[0];
const mapBounds = {
  minX: Math.min(...boundary.map(p => p[0])), maxX: Math.max(...boundary.map(p => p[0])),
  minY: Math.min(...boundary.map(p => p[1])), maxY: Math.max(...boundary.map(p => p[1])),
};
const libInfo = meta.data.info.LIB;
const libFeature = meta.data.features.find(f => f.id === libInfo.osmid);
const libPolygon = libFeature.geometry.coordinates;

const results = [];
let server = null;
let browser = null;
let page = null;

function logStep(ok, name, detail = '') {
  const prefix = ok ? '✓' : '✗';
  console.log(`${prefix} ${name}${detail ? ` — ${detail}` : ''}`);
}
function check(condition, message, detail = '') {
  if (!condition) throw new Error(detail ? `${message}: ${detail}` : message);
}
function pass(name, detail = '') {
  results.push({ name, ok: true, detail });
  logStep(true, name, detail);
}

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
  }
  return inside;
}
function pointInPolygon(x, y, polygon) {
  return pointInRing(x, y, polygon[0]) && !polygon.slice(1).some(hole => pointInRing(x, y, hole));
}

async function startPreview() {
  const viteEntry = path.join(root, 'node_modules/vite/bin/vite.js');
  if (!existsSync(viteEntry)) throw new Error('未找到本地 Vite，请确认 node_modules 已预装');
  if (!existsSync(path.join(root, 'dist/index.html'))) {
    console.log('dist/ 不存在，先执行 npm run build …');
    const built = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
    if (built.status !== 0) throw new Error('npm run build 失败，无法启动 E2E');
  }
  server = spawn(process.execPath, [viteEntry, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: root,
    env: { ...process.env, NO_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  let stdout = '', stderr = '', exited = false, exitInfo = '';
  server.stdout.on('data', d => { stdout += d.toString(); });
  server.stderr.on('data', d => { stderr += d.toString(); });
  server.on('exit', (code, signal) => { exited = true; exitInfo = `code=${code} signal=${signal} ${stderr || stdout}`; });

  const started = Date.now();
  while (Date.now() - started < 25_000) {
    if (exited) throw new Error(`Vite preview 启动失败（${exitInfo.trim()}）`);
    try {
      const res = await fetch(baseURL, { method: 'HEAD' });
      if (res.ok) return;
    } catch { /* server still starting */ }
    await sleep(160);
  }
  throw new Error(`等待 preview 服务超时：${baseURL}${stderr ? `\n${stderr}` : ''}`);
}

async function stopPreview() {
  if (!server) return;
  const child = server;
  server = null;
  try {
    if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGTERM');
    else child.kill('SIGTERM');
  } catch { /* ignore */ }
}

async function launchChrome() {
  if (!existsSync(chromePath)) throw new Error(`未找到 Chrome：${chromePath}`);
  const common = [
    '--no-proxy-server',
    '--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader',
    '--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--window-size=1440,900',
  ];
  const modes = process.env.E2E_SOFTWARE === '1'
    ? [['--use-angle=swiftshader']]
    : (process.platform === 'darwin' ? [['--use-angle=metal'], ['--use-angle=swiftshader']] : [['--use-angle=swiftshader']]);
  const errors = [];
  for (const extra of modes) {
    try {
      return await chromium.launch({
        executablePath: chromePath,
        headless,
        args: [...common, ...extra],
      });
    } catch (error) {
      errors.push(`${extra.join(' ')}: ${error.message.split('\n')[0]}`);
    }
  }
  throw new Error(`Chrome 启动失败（若为工作区沙箱限制，请在宿主机运行）：${errors.join(' | ')}`);
}

async function getState() {
  return page.evaluate(() => window.__hiChd.getState());
}

async function waitState(predicate, { timeout = 20_000, label = 'state' } = {}) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeout) {
    try {
      last = await getState();
      if (last?.bootError) throw new Error(`应用启动失败：${last.bootError}`);
      if (predicate(last)) return last;
    } catch (error) {
      if (String(error?.message || '').startsWith('应用启动失败：')) throw error;
      last = { evaluateError: String(error?.message || error) };
    }
    await sleep(65);
  }
  throw new Error(`等待 ${label} 超时；最后状态=${JSON.stringify(last)}`);
}

async function screenshot(name) {
  const file = path.join(resultsDir, name);
  await page.screenshot({ path: file });
  return file;
}

async function pixelStatsFromBuffer(pngBuffer) {
  const base64 = pngBuffer.toString('base64');
  return page.evaluate(async b64 => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0, sum = 0, sum2 = 0, min = 255, max = 0;
    const colors = new Set();
    for (let i = 0; i < data.length; i += 24) {
      const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      sum += lum; sum2 += lum * lum; n++;
      if (lum < min) min = lum;
      if (lum > max) max = lum;
      colors.add(((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3));
    }
    const mean = sum / n;
    return { width: img.width, height: img.height, mean, variance: sum2 / n - mean * mean, min, max, unique: colors.size };
  }, base64);
}

async function assertCanvasVariance(selectorOrClip, label, { minVariance = 12, minUnique = 12 } = {}) {
  let clip;
  if (typeof selectorOrClip === 'string') {
    const box = await page.locator(selectorOrClip).boundingBox();
    check(box, `${label} 不存在`);
    clip = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
  } else clip = selectorOrClip;
  const buffer = await page.screenshot({ clip });
  const stats = await pixelStatsFromBuffer(buffer);
  check(stats.width > 20 && stats.height > 20, `${label} 尺寸异常`);
  check(stats.variance > minVariance, `${label} 像素方差过低`, JSON.stringify(stats));
  check(stats.unique > minUnique, `${label} 色彩种类过少`, JSON.stringify(stats));
  check(stats.max - stats.min > 18, `${label} 接近纯色`, JSON.stringify(stats));
  return stats;
}

async function focusCanvas() {
  await page.evaluate(() => document.getElementById('campus-canvas').focus({ preventScroll: true }));
}

async function holdKeys(keysToHold, ms, { sampleBeforeRelease = false } = {}) {
  await focusCanvas();
  for (const key of keysToHold) await page.keyboard.down(key);
  await sleep(ms);
  const state = sampleBeforeRelease ? await getState() : null;
  for (const key of [...keysToHold].reverse()) await page.keyboard.up(key);
  await sleep(110);
  return state;
}

async function pressKey(key) {
  await focusCanvas();
  await page.keyboard.press(key);
}

async function clickHome() {
  if (await page.locator('#photo-exit').isVisible()) await page.locator('#photo-exit').click();
  await page.locator('#bottom-dock [data-action="home"]').click();
  return waitState(s => s.mode === 'roam' && s.onGround && s.position[0] > -4 && s.position[0] < -2 && s.position[1] > 27 && s.position[1] < 29, { label: '回到逸夫图书馆南广场' });
}

async function walkTo(targetX, targetY, tolerance = 1.5, timeout = 20_000) {
  const started = Date.now();
  let last = await getState();
  while (Date.now() - started < timeout) {
    last = await getState();
    const dx = targetX - last.position[0], dy = targetY - last.position[1];
    const dist = Math.hypot(dx, dy);
    if (dist <= tolerance) return last;
    const yaw = last.yaw;
    const forward = dx * Math.sin(yaw) + dy * Math.cos(yaw);
    const strafe = dx * Math.cos(yaw) - dy * Math.sin(yaw);
    const keysToHold = [];
    if (forward > 0.45) keysToHold.push('w');
    else if (forward < -0.45) keysToHold.push('s');
    if (strafe > 0.45) keysToHold.push('d');
    else if (strafe < -0.45) keysToHold.push('a');
    if (!keysToHold.length) return last;
    const duration = Math.max(150, Math.min(620, (Math.min(dist, 4.2) / 5.2) * 1000));
    await holdKeys(keysToHold, duration);
  }
  throw new Error(`walkTo(${targetX}, ${targetY}) 超时，最后位置=${JSON.stringify(last.position)}`);
}

function keysToward(dx, dy, yaw) {
  const forward = dx * Math.sin(yaw) + dy * Math.cos(yaw);
  const strafe = dx * Math.cos(yaw) - dy * Math.sin(yaw);
  const keysToHold = [];
  if (forward > 0) keysToHold.push('w'); else if (forward < 0) keysToHold.push('s');
  if (strafe > 0) keysToHold.push('d'); else if (strafe < 0) keysToHold.push('a');
  return keysToHold;
}

async function openSettings() {
  await page.locator('#quick-nav [data-action="settings"]').click();
  await page.locator('#settings-modal').waitFor({ state: 'visible' });
}
async function closeModal(modalId) {
  await page.locator(`#${modalId} [data-close]`).click();
  await page.locator(`#${modalId}`).waitFor({ state: 'hidden' });
  await focusCanvas();
}

async function runAcceptance() {
  // 1. 页面加载 + 无错误
  await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const ready = await waitState(s => s.ready === true, { timeout: 180_000, label: 'WebGL 场景 ready' });
  await page.waitForFunction(() => {
    const el = document.getElementById('loading-screen');
    return el.hidden || getComputedStyle(el).visibility === 'hidden' || Number(getComputedStyle(el).opacity) < 0.05;
  }, null, { timeout: 8_000 });
  await sleep(350);
  const s0 = await getState();
  check(s0.ready && s0.mode === 'roam', '启动状态不正确', JSON.stringify(s0));
  check(Math.abs(s0.position[0] + 3) < 1.2 && Math.abs(s0.position[1] - 28) < 1.2, '默认出生点不在逸夫图书馆南广场', JSON.stringify(s0.position));
  check(s0.timeOfDay === 'day', '默认时段应为白天');
  check(s0.outfit === 'changda-blue', '默认穿搭应为长大蓝卫衣');
  check(s0.bikeStationCount === 14, '7MA 站点数应为 14');
  check(s0.fullMapOpen === false && s0.hudHidden === false, '初始弹窗/HUD 状态不正确');
  await screenshot('01-ready.png');
  pass('1. 页面加载成功并直接落地逸夫图书馆南广场', `position=${s0.position.map(v => v.toFixed(1)).join(', ')}`);

  // 2. WebGL 主画布 + 小地图像素方差
  const mainStats = await assertCanvasVariance({ x: 330, y: 130, width: 780, height: 500 }, 'WebGL 主画布', { minVariance: 18, minUnique: 25 });
  const miniStats = await assertCanvasVariance('#minimap-canvas', '左上角小地图', { minVariance: 14, minUnique: 18 });
  await screenshot('02-minimap.png');
  pass('2. WebGL 主画布与小地图均非纯色/非空白', `main variance=${mainStats.variance.toFixed(1)}, unique=${mainStats.unique}; minimap variance=${miniStats.variance.toFixed(1)}, unique=${miniStats.unique}`);

  // 3. WASD + Shift 奔跑
  await clickHome();
  for (const [key, label] of [['w', 'W'], ['a', 'A'], ['s', 'S'], ['d', 'D']]) {
    const before = await getState();
    await holdKeys([key], 880);
    const after = await getState();
    const moved = Math.hypot(after.position[0] - before.position[0], after.position[1] - before.position[1]);
    check(moved > 2, `按 ${label} 位移不足 2m`, `moved=${moved.toFixed(2)}`);
  }
  await clickHome();
  const walkSample = await holdKeys(['w'], 1250, { sampleBeforeRelease: true });
  await sleep(180);
  const sprintSample = await holdKeys(['Shift', 'w'], 1250, { sampleBeforeRelease: true });
  check(sprintSample.speedKmh > walkSample.speedKmh * 1.3, 'Shift 奔跑瞬时速度未显著高于普通步行', `walk=${walkSample.speedKmh.toFixed(1)}, sprint=${sprintSample.speedKmh.toFixed(1)}`);
  await clickHome();
  pass('3. WASD 四向移动均 >2m，Shift 奔跑明显更快', `walk=${walkSample.speedKmh.toFixed(1)} km/h, sprint=${sprintSample.speedKmh.toFixed(1)} km/h`);

  // 4. 跳跃 + 二段跳 + 落地
  await clickHome();
  await pressKey('Space');
  await sleep(95);
  const jump1 = await getState();
  check(!jump1.onGround && jump1.jumpCount === 1, '第一次 Space 未进入跳跃', JSON.stringify({ onGround: jump1.onGround, jumpCount: jump1.jumpCount }));
  await sleep(115);
  await pressKey('Space');
  await sleep(75);
  const jump2 = await getState();
  check(jump2.jumpCount === 2, '空中第二次 Space 未触发二段跳', `jumpCount=${jump2.jumpCount}`);
  let peakZ = jump2.position[2];
  for (let i = 0; i < 16; i++) {
    await sleep(35);
    const s = await getState();
    peakZ = Math.max(peakZ, s.position[2]);
  }
  check(peakZ > 0.5, '跳跃高度不足 0.5m', `peakZ=${peakZ.toFixed(2)}`);
  const landed = await waitState(s => s.onGround === true && s.jumpCount === 0, { timeout: 5_000, label: '二段跳落地' });
  await screenshot('03-after-double-jump.png');
  pass('4. Space 起跳、二段跳与平滑落地', `peakZ=${peakZ.toFixed(2)}m, landed z=${landed.position[2].toFixed(2)}`);

  // 5. 左键拖拽、滚轮、V 第一/第三人称
  await clickHome();
  const cam0 = await getState();
  await page.mouse.move(720, 440);
  await page.mouse.down();
  await page.mouse.move(870, 380, { steps: 14 });
  await page.mouse.up();
  await sleep(180);
  const cam1 = await getState();
  check(Math.abs(cam1.yaw - cam0.yaw) > 0.12, '左键拖拽未显著改变 yaw', `dyaw=${(cam1.yaw - cam0.yaw).toFixed(3)}`);
  check(Math.abs(cam1.pitch - cam0.pitch) > 0.06, '左键拖拽未显著改变 pitch', `dpitch=${(cam1.pitch - cam0.pitch).toFixed(3)}`);

  await page.mouse.move(720, 440);
  await page.mouse.wheel(0, 500);
  await sleep(650);
  const zoomOut = await getState();
  check(zoomOut.zoom > cam1.zoom + 1.0, '滚轮向下未拉远缩放距离', `zoom ${cam1.zoom.toFixed(2)} -> ${zoomOut.zoom.toFixed(2)}`);
  await page.mouse.wheel(0, -700);
  await sleep(750);
  const zoomIn = await getState();
  check(zoomIn.zoom < zoomOut.zoom - 1.0, '滚轮向上未拉近缩放距离', `zoom ${zoomOut.zoom.toFixed(2)} -> ${zoomIn.zoom.toFixed(2)}`);

  await pressKey('v');
  const firstState = await waitState(s => s.viewMode === 'first', { timeout: 3_000, label: '第一人称' });
  await sleep(350);
  await screenshot('04-first-person.png');
  await pressKey('v');
  await waitState(s => s.viewMode === 'third', { timeout: 3_000, label: '第三人称' });
  await sleep(350);
  pass('5. 拖拽改变 yaw/pitch、滚轮平滑缩放、V 双向切换视角', `dyaw=${(cam1.yaw - cam0.yaw).toFixed(2)}, zoom=${cam1.zoom.toFixed(1)}→${zoomOut.zoom.toFixed(1)}→${zoomIn.zoom.toFixed(1)}`);

  // 6. GTA 7MA：靠近站点 -> F 上车 -> 加速/冲刺/跳/铃 -> F 下车 -> B 召唤并骑行
  await clickHome();
  await walkTo(18, 22, 1.25, 20_000);
  const nearState = await waitState(s => s.nearbyBike === true, { timeout: 5_000, label: '7MA 附近交互' });
  await page.locator('#bike-prompt').waitFor({ state: 'visible', timeout: 4_000 });
  const promptText = await page.locator('#bike-prompt').innerText();
  check(promptText.includes('[F]') && promptText.includes('骑走 7MA 共享单车') && promptText.includes('扫码解锁'), 'GTA 交互提示文案缺失', promptText);
  await screenshot('05-bike-prompt.png');

  await pressKey('f');
  await waitState(s => s.ridingBike === true, { timeout: 5_000, label: 'F 上 7MA' });
  await sleep(450);
  const cruiseSample = await holdKeys(['w'], 1700, { sampleBeforeRelease: true });
  check(cruiseSample.speedKmh > 25, '7MA 按 W 加速后速度未显著高于步行', `speed=${cruiseSample.speedKmh.toFixed(1)} km/h`);
  const sprintBikeSample = await holdKeys(['Shift', 'w'], 1200, { sampleBeforeRelease: true });
  check(sprintBikeSample.speedKmh > cruiseSample.speedKmh + 5, '7MA Shift 冲刺未继续提速', `cruise=${cruiseSample.speedKmh.toFixed(1)}, sprint=${sprintBikeSample.speedKmh.toFixed(1)}`);
  await pressKey('r');
  await sleep(180);
  await pressKey('Space');
  await sleep(90);
  const hopState = await getState();
  check(!hopState.onGround || hopState.jumpCount >= 1, '7MA Space 跃坎未触发');
  await waitState(s => s.onGround === true, { timeout: 4_000, label: '7MA 跃坎落地' });
  await screenshot('06-riding-7ma.png');
  await pressKey('f');
  await waitState(s => s.ridingBike === false, { timeout: 5_000, label: 'F 下车落锁' });
  await sleep(200);
  check((await getState()).speedKmh < 1, '下车后速度未归零');

  // 走远后再按 B，验证“身边无车直接召唤”
  await holdKeys(['w'], 1250);
  await pressKey('b');
  const summoned = await waitState(s => s.ridingBike === true, { timeout: 5_000, label: 'B 召唤并跨上 7MA' });
  check(summoned.speedKmh < 1, '刚召唤时速度应接近 0');
  await screenshot('07-summoned-7ma.png');
  await pressKey('b');
  await waitState(s => s.ridingBike === false, { timeout: 5_000, label: 'B 下车' });
  pass('6. 靠近 7MA 弹 GTA 提示，F 扫码上车/落锁，W 加速与 Shift 冲刺，Space 跃坎/R 车铃，B 召唤并骑行',
    `F 巡速=${cruiseSample.speedKmh.toFixed(1)} km/h, 冲刺=${sprintBikeSample.speedKmh.toFixed(1)} km/h`);

  // 7. 大地图筛选 + 空白广场点击光柱传送
  await pressKey('m');
  const mapOpen = await waitState(s => s.fullMapOpen === true, { timeout: 5_000, label: '打开大地图' });
  await page.locator('#fullmap-modal').waitFor({ state: 'visible' });
  await sleep(250);
  await page.locator('#map-filters [data-filter="dining"]').click();
  await sleep(180);
  const activeFilter = await page.locator('#map-filters .is-active').getAttribute('data-filter');
  check(activeFilter === 'dining', '地图分类筛选切换失败', String(activeFilter));
  await page.locator('#map-filters [data-filter="all"]').click();
  await sleep(250);
  await screenshot('08-full-map.png');

  const mapBox = await page.locator('#fullmap-canvas').boundingBox();
  check(mapBox && mapBox.width > 300 && mapBox.height > 250, '全屏大地图画布尺寸异常');
  const mapScale = Math.min((mapBox.width - 72) / (mapBounds.maxX - mapBounds.minX), (mapBox.height - 72) / (mapBounds.maxY - mapBounds.minY));
  const mapCx = (mapBounds.minX + mapBounds.maxX) / 2, mapCy = (mapBounds.minY + mapBounds.maxY) / 2;
  const targetWorld = { x: -325, y: -55 };
  const clickX = mapBox.x + mapBox.width / 2 + (targetWorld.x - mapCx) * mapScale;
  const clickY = mapBox.y + mapBox.height / 2 - (targetWorld.y - mapCy) * mapScale;
  const beforeTeleport = await getState();
  await page.mouse.click(clickX, clickY);
  const teleported = await waitState(s => s.fullMapOpen === false && Math.hypot(s.position[0] - targetWorld.x, s.position[1] - targetWorld.y) < 12, { timeout: 7_000, label: '大地图空白点光柱传送' });
  const teleportDistance = Math.hypot(teleported.position[0] - beforeTeleport.position[0], teleported.position[1] - beforeTeleport.position[1]);
  check(teleportDistance > 80, '光柱传送没有产生大幅位置跳转', `distance=${teleportDistance.toFixed(1)}m`);
  check(teleported.onGround === true && Number.isFinite(teleported.position[2]), '传送落点不在地面');
  await sleep(180);
  await screenshot('09-teleport-beam.png');
  pass('7. M 大地图打开、分类筛选切换无报错，点击空地触发光柱传送并大幅跳转', `位移 ${teleportDistance.toFixed(0)}m，落点 (${teleported.position[0].toFixed(1)}, ${teleported.position[1].toFixed(1)})`);

  // 8. 建筑卡片传送至图书馆旁，并朝墙体持续移动，全程不得进入 polygon
  await pressKey('m');
  await waitState(s => s.fullMapOpen === true, { timeout: 5_000, label: '再次打开大地图' });
  await page.locator('#map-search-input').fill('逸夫图书馆');
  await page.locator('#map-search-results [data-map-search]').first().waitFor({ state: 'visible', timeout: 4_000 });
  await page.locator('#map-search-results [data-map-search]').first().click();
  await page.locator('#map-side-card [data-map-action="teleport"]').waitFor({ state: 'visible', timeout: 4_000 });
  await page.locator('#map-side-card [data-map-action="teleport"]').click();
  await waitState(s => s.fullMapOpen === false, { timeout: 5_000, label: '建筑卡片传送' });
  await sleep(180);
  const nearLib = await getState();
  check(!pointInPolygon(nearLib.position[0], nearLib.position[1], libPolygon), '传送落点位于图书馆建筑内部');
  const towardLib = keysToward(libInfo.x - nearLib.position[0], libInfo.y - nearLib.position[1], nearLib.yaw);
  check(towardLib.length > 0, '未能计算朝向图书馆的移动按键');
  await focusCanvas();
  for (const key of towardLib) await page.keyboard.down(key);
  const wallSamples = [];
  for (let i = 0; i < 28; i++) {
    await sleep(150);
    const s = await getState();
    wallSamples.push(s.position);
    check(!pointInPolygon(s.position[0], s.position[1], libPolygon), '持续撞墙时进入了建筑内部', `sample=${JSON.stringify(s.position)}`);
  }
  for (const key of [...towardLib].reverse()) await page.keyboard.up(key);
  await sleep(160);
  const afterWall = await getState();
  check(!pointInPolygon(afterWall.position[0], afterWall.position[1], libPolygon), '撞墙结束后位于建筑内部');
  await screenshot('10-building-collision.png');
  pass('8. 建筑外轮廓碰撞：持续朝逸夫图书馆墙体移动 4.2s 全程未穿入建筑', `28 个采样点全部在建筑外，终点距中心 ${Math.hypot(afterWall.position[0] - libInfo.x, afterWall.position[1] - libInfo.y).toFixed(1)}m`);

  // 9. 时段 night/day、活动、画质、穿搭、航拍、室内、拍照隐藏
  await clickHome();
  await openSettings();
  await page.locator('#settings-time [data-time="night"]').click();
  await waitState(s => s.timeOfDay === 'night', { timeout: 4_000, label: '夜间时段' });
  await page.locator('#settings-activity [data-activity="charity"]').click();
  await waitState(s => s.activity === 'charity', { timeout: 4_000, label: '社团义卖彩蛋' });
  await page.locator('#settings-quality [data-quality="high"]').click();
  check(await page.locator('#settings-quality [data-quality="high"]').evaluate(el => el.classList.contains('is-active')), '画质切换 UI 状态异常');
  await closeModal('settings-modal');
  await sleep(250);
  await screenshot('11-night.png');

  await openSettings();
  await page.locator('#settings-time [data-time="day"]').click();
  await waitState(s => s.timeOfDay === 'day', { timeout: 4_000, label: '白天时段' });
  await page.locator('#settings-activity [data-activity="daily"]').click();
  await waitState(s => s.activity === 'daily', { timeout: 4_000, label: '恢复日常活动' });
  await page.locator('#settings-quality [data-quality="normal"]').click();
  await closeModal('settings-modal');
  await sleep(200);

  await page.locator('#quick-nav [data-action="outfit"]').click();
  await page.locator('#outfit-popover [data-outfit="graduate"]').waitFor({ state: 'visible', timeout: 3_000 });
  await page.locator('#outfit-popover [data-outfit="graduate"]').click();
  await waitState(s => s.outfit === 'graduate', { timeout: 4_000, label: '大四毕业学士服' });
  await sleep(180);
  await screenshot('12-graduate-outfit.png');

  const beforeAerial = await getState();
  await pressKey('g');
  await waitState(s => s.mode === 'aerial', { timeout: 4_000, label: '切换航拍' });
  await sleep(600);
  await screenshot('13-aerial.png');
  await pressKey('g');
  const backRoam = await waitState(s => s.mode === 'roam', { timeout: 5_000, label: '从航拍返回漫游' });
  check(backRoam.onGround === true, '航拍返回后主角不在地面');
  check(Math.hypot(backRoam.position[0] - beforeAerial.position[0], backRoam.position[1] - beforeAerial.position[1]) < 0.2, '航拍返回后主角位置发生漂移');
  await sleep(300);
  await screenshot('14-roam-return.png');

  // 搜索目录进入明远 A 栋教室，切楼层/换房间，Esc 返回
  await pressKey('/');
  await page.locator('#directory-modal').waitFor({ state: 'visible', timeout: 4_000 });
  await page.locator('#directory-input').fill('明远教学楼A栋');
  await page.locator('#directory-results .directory-result').first().waitFor({ state: 'visible', timeout: 4_000 });
  await page.locator('#directory-results .directory-result').first().click();
  await page.locator('#directory-detail [data-dir-action="indoor"]').waitFor({ state: 'visible', timeout: 3_000 });
  await page.locator('#directory-detail [data-dir-action="indoor"]').click();
  const indoor = await waitState(s => s.mode === 'indoor', { timeout: 5_000, label: '进入室内视点' });
  await page.locator('#indoor-hud').waitFor({ state: 'visible', timeout: 3_000 });
  await sleep(220);
  const levelBefore = await page.locator('#indoor-level-label').innerText();
  await page.locator('#indoor-level-up').click();
  await sleep(180);
  const levelAfter = await page.locator('#indoor-level-label').innerText();
  check(levelAfter !== levelBefore, '室内视点切换楼层失败', `${levelBefore} -> ${levelAfter}`);
  const roomBefore = await page.locator('#indoor-room-label').innerText();
  await page.locator('#indoor-next').click();
  await sleep(180);
  const roomAfter = await page.locator('#indoor-room-label').innerText();
  check(roomAfter !== roomBefore, '室内视点更换房间/档口失败', `${roomBefore} -> ${roomAfter}`);
  await screenshot('15-indoor-wma.png');
  await pressKey('Escape');
  const afterIndoor = await waitState(s => s.mode === 'roam', { timeout: 5_000, label: 'Esc 退出室内' });
  check(afterIndoor.onGround === true, '退出室内后主角不在地面');
  await page.locator('#indoor-hud').waitFor({ state: 'hidden', timeout: 3_000 });

  // H 拍照隐藏 HUD -> H 恢复
  await pressKey('h');
  await waitState(s => s.hudHidden === true, { timeout: 3_000, label: '拍照隐藏 HUD' });
  await sleep(220);
  await screenshot('16-photo-mode.png');
  await pressKey('h');
  await waitState(s => s.hudHidden === false, { timeout: 3_000, label: '恢复 HUD' });
  pass('9. 时段 night/day、活动彩蛋、画质、学士服、航拍往返、明远 A 栋室内切层换房 + Esc、拍照隐藏均流畅',
    `室内 ${levelBefore}→${levelAfter}, ${roomBefore}→${roomAfter}; 返回地面 z=${afterIndoor.position[2].toFixed(2)}`);

  // 最终错误检查
  const finalState = await getState();
  check(errors.length === 0, '运行期出现 pageerror 或 console.error', errors.slice(0, 5).join(' | '));
  await screenshot('17-final.png');
  pass('运行期零 pageerror / 零 console.error', `frameCount=${finalState.frameCount}, mode=${finalState.mode}`);
}

let errors = [];

(async () => {
  try {
    await startPreview();
    browser = await launchChrome();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    page = await context.newPage();
    page.setDefaultTimeout(15_000);
    errors = [];
    page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await runAcceptance();
    writeFileSync(path.join(resultsDir, 'report.json'), JSON.stringify({ ok: true, generatedAt: new Date().toISOString(), results }, null, 2));
    console.log(`\n全部 E2E 验收通过（${results.length} 组）。截图位于 test-results/。`);
    process.exitCode = 0;
  } catch (error) {
    console.error(`\nE2E 验收失败：${error?.stack || error}`);
    results.push({ name: 'fatal', ok: false, detail: String(error?.message || error) });
    if (page) {
      try { await screenshot('99-failure.png'); } catch { /* ignore */ }
      try {
        const state = await getState();
        writeFileSync(path.join(resultsDir, 'failure-state.json'), JSON.stringify(state, null, 2));
      } catch { /* ignore */ }
    }
    writeFileSync(path.join(resultsDir, 'report.json'), JSON.stringify({
      ok: false, generatedAt: new Date().toISOString(), error: String(error?.stack || error), results,
    }, null, 2));
    process.exitCode = 1;
  } finally {
    try { await browser?.close(); } catch { /* ignore */ }
    await stopPreview();
  }
})();
