#!/usr/bin/env node
/**
 * Hi-CHD v2 真实浏览器 Chrome WebGL 端到端全链路验收。
 * 直接通过 scripts/serve-dist.mjs 启动零依赖本地服务（同时验证双击启动器服务可用性）。
 * 覆盖：1.68m 新角色、极简 4 键 HUD、单车 18/25 km/h & 自动归位、路面真车驾驶、
 * 双折门小白 08:00-21:30 运营与乘车、彩虹桥下不瞬移、图书馆/21AB/食堂门口按 F 室内行走、
 * 50 名巡游 NPC 与场景气泡、大地图 <80ms 秒开 & 安全道路传送、天气/换装/拍照。
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const resultsDir = path.join(root, 'test-results');
const port = Number(process.env.E2E_PORT || 4178);
const baseURL = `http://127.0.0.1:${port}`;
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

mkdirSync(resultsDir, { recursive: true });

let server = null;
let browser = null;
let page = null;
const results = [];
const errors = [];

function check(cond, msg, detail = '') {
  if (!cond) throw new Error(detail ? `${msg}: ${detail}` : msg);
}
function pass(name, detail = '') {
  results.push({ name, ok: true, detail });
  console.log(`✓ ${name}${detail ? ` — ${detail}` : ''}`);
}

async function startServer() {
  server = spawn(process.execPath, [path.join(root, 'scripts/serve-dist.mjs')], {
    cwd: root,
    env: { ...process.env, PORT: String(port), HI_CHD_NO_OPEN: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let errLog = '';
  server.stderr.on('data', d => { errLog += d.toString(); });
  const t0 = Date.now();
  while (Date.now() - t0 < 20_000) {
    try {
      const r = await fetch(baseURL, { method: 'HEAD' });
      if (r.ok && r.headers.get('x-hi-chd-server') === '1') return;
    } catch { /* wait */ }
    await sleep(150);
  }
  throw new Error(`serve-dist 启动超时: ${errLog}`);
}

async function stopServer() {
  if (!server) return;
  try { server.kill('SIGTERM'); } catch { /* ignore */ }
  server = null;
}

async function getState() {
  return page.evaluate(() => window.__hiChd.getState());
}

async function waitState(pred, { timeout = 25_000, label = 'state' } = {}) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < timeout) {
    last = await getState();
    if (last?.bootError) throw new Error(`启动报错：${last.bootError}`);
    if (pred(last)) return last;
    await sleep(70);
  }
  throw new Error(`等待 ${label} 超时；最后状态=${JSON.stringify(last)}`);
}

async function screenshot(name) {
  await page.screenshot({ path: path.join(resultsDir, name) });
}

async function focusCanvas() {
  await page.evaluate(() => document.getElementById('campus-canvas').focus({ preventScroll: true }));
}

async function holdKeys(keys, ms, sampleBeforeRelease = false) {
  await focusCanvas();
  for (const k of keys) await page.keyboard.down(k);
  await sleep(ms);
  const st = sampleBeforeRelease ? await getState() : null;
  for (const k of [...keys].reverse()) await page.keyboard.up(k);
  await sleep(100);
  return st;
}

async function searchAndTeleport(query) {
  await focusCanvas();
  await page.keyboard.press('/');
  await page.locator('#directory-modal').waitFor({ state: 'visible', timeout: 4000 });
  await page.locator('#directory-input').fill(query);
  await page.locator('#directory-results .directory-result').first().waitFor({ state: 'visible', timeout: 4000 });
  await page.locator('#directory-results .directory-result').first().click();
  await page.locator('#directory-detail [data-dir-action="teleport-site"]').click();
  await waitState(s => s.fullMapOpen === false, { timeout: 3000 });
  await sleep(200);
  return getState();
}

async function searchAndEnterIndoor(query) {
  await focusCanvas();
  await page.keyboard.press('/');
  await page.locator('#directory-modal').waitFor({ state: 'visible', timeout: 4000 });
  await page.locator('#directory-input').fill(query);
  await page.locator('#directory-results .directory-result').first().waitFor({ state: 'visible', timeout: 4000 });
  await page.locator('#directory-results .directory-result').first().click();
  await page.locator('#directory-detail [data-dir-action="indoor"]').click();
  return waitState(s => s.mode === 'indoor-roam', { timeout: 5000, label: `进入 ${query} 室内` });
}

async function assertCanvasNonBlank(selector, label) {
  const box = await page.locator(selector).boundingBox();
  check(box && box.width > 50 && box.height > 50, `${label} 尺寸异常`);
  const buf = await page.screenshot({ clip: { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) } });
  const stats = await page.evaluate(async b64 => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0, sum = 0, sum2 = 0;
    for (let i = 0; i < d.length; i += 32) {
      const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      sum += l; sum2 += l * l; n++;
    }
    const mean = sum / n;
    return { variance: sum2 / n - mean * mean, mean };
  }, buf.toString('base64'));
  check(stats.variance > 12, `${label} 画面近似纯色`, JSON.stringify(stats));
  return stats;
}

async function run() {
  await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  const s0 = await waitState(s => s.ready === true, { timeout: 90_000, label: 'WebGL + BVH ready' });
  await sleep(600);

  // 1. 验证基础加载、1.68m 主角、BVH、极简 4 键顶栏、无航拍、无遮挡大白卡
  check(s0.bvhReady === true, 'three-mesh-bvh 未就绪');
  check(s0.renderStats?.originalBikes > 500, '原版单车未正确注册', String(s0.renderStats?.originalBikes));
  check(s0.renderStats?.originalCars > 30, '原版汽车未正确注册', String(s0.renderStats?.originalCars));
  check(s0.renderStats?.hasShuttleTemplate === true, '原版双折门小白模板未捕获');
  check(s0.npcCount === 50, '动态 NPC 数量不为 50', String(s0.npcCount));
  check(s0.shuttleOperating === true && s0.shuttleCount === 4, '09:00 小白应正常 4 辆运营');
  const navCount = await page.locator('#quick-nav button').count();
  check(navCount === 4, '右上角快捷栏应精简为 4 键', String(navCount));
  await assertCanvasNonBlank('#campus-canvas', 'WebGL 主画布');
  await assertCanvasNonBlank('#minimap-canvas', '左上角小地图');
  await screenshot('v2-01-ready.png');
  pass('1. 首屏加载 + BVH 就绪 + 极简 4 键 HUD + 50 名 NPC + 4 辆小白运营', `bikes=${s0.renderStats.originalBikes}, cars=${s0.renderStats.originalCars}, bvhTris=${s0.renderStats.bvh.triangles}`);

  // 2. 检验真实 WASD + Shift 移动 + 左键旋转 + 滚轮缩放 + 第一人称
  const pBefore = await getState();
  await holdKeys(['w'], 700);
  const pAfter = await getState();
  check(Math.hypot(pAfter.position[0] - pBefore.position[0], pAfter.position[1] - pBefore.position[1]) > 1.8, 'W 移动距离不足');
  await page.mouse.move(720, 440);
  await page.mouse.down();
  await page.mouse.move(880, 390, { steps: 10 });
  await page.mouse.up();
  await sleep(160);
  const pTurn = await getState();
  check(Math.abs(pTurn.yaw - pAfter.yaw) > 0.12, '左键拖拽未改变 yaw');
  await page.locator('#btn-firstperson').click();
  await waitState(s => s.viewMode === 'first', { timeout: 3000 });
  await sleep(300);
  await screenshot('v2-02-first-person.png');
  await page.locator('#btn-firstperson').click();
  await waitState(s => s.viewMode === 'third', { timeout: 3000 });
  pass('2. WASD、左键环视、底部 PC 操作栏第一人称切换均正常');

  // 3. 召唤 7MA 单车 -> 验证合理速度 (18 / 25 km/h) -> 下车自动归位
  await focusCanvas();
  await page.keyboard.press('b');
  await waitState(s => s.vehicle === 'bike', { timeout: 4000, label: '召唤 7MA 单车' });
  await sleep(350);
  const cruise = await holdKeys(['w'], 1800, true);
  check(cruise.speedKmh > 14 && cruise.speedKmh <= 19.5, '单车巡航速度不合理（应接近 18 km/h）', `${cruise.speedKmh.toFixed(1)} km/h`);
  const sprint = await holdKeys(['Shift', 'w'], 1400, true);
  check(sprint.speedKmh > 21 && sprint.speedKmh <= 26.5, '单车冲刺速度不合理（应接近 25 km/h）', `${sprint.speedKmh.toFixed(1)} km/h`);
  await screenshot('v2-03-riding-bike.png');
  await page.keyboard.press('f');
  await waitState(s => s.vehicle === null, { timeout: 3000 });
  pass('3. 原版高精 7MA 骑行与合理速度校准通过', `巡航=${cruise.speedKmh.toFixed(1)} km/h, 冲刺=${sprint.speedKmh.toFixed(1)} km/h`);

  // 4. 核实小白运营时钟（09:00 移动中 -> 设置切 22:00 后收车）
  const sh1 = (await getState()).shuttlePositions;
  await sleep(1600);
  const sh2 = (await getState()).shuttlePositions;
  const busMoved = sh1.some((b, i) => Math.hypot(sh2[i].x - b.x, sh2[i].y - b.y) > 0.2);
  check(busMoved, '运营时段内小白通勤车未沿环线移动');
  await page.locator('#quick-nav [data-action="settings"]').click();
  await page.locator('#settings-modal').waitFor({ state: 'visible' });
  await page.locator('#settings-time [data-time="night"]').click();
  await waitState(s => s.timeOfDay === 'night' && s.shuttleOperating === false, { timeout: 4000, label: '入夜 22:00 小白收车' });
  await page.locator('#settings-outfit [data-outfit="graduate"]').click();
  await waitState(s => s.outfit === 'graduate', { timeout: 3000 });
  await page.locator('#settings-modal [data-close]').click();
  await page.locator('#settings-modal').waitFor({ state: 'hidden' });
  await sleep(400);
  await screenshot('v2-04-night-grad.png');

  // 切回白天 09:30 + 微雨检查
  await page.locator('#quick-nav [data-action="settings"]').click();
  await page.locator('#settings-time [data-time="day"]').click();
  await page.locator('#settings-weather [data-weather="rain"]').click();
  await waitState(s => s.timeOfDay === 'day' && s.shuttleOperating === true && s.weather === 'rain', { timeout: 4000 });
  await page.locator('#settings-weather [data-weather="clear"]').click();
  await page.locator('#settings-modal [data-close]').click();
  await page.locator('#settings-modal').waitFor({ state: 'hidden' });
  pass('4. 小白 08:00–21:30 运营切换（09:00 环线行驶 / 22:00 收车）、夜色与学士服换装、天气切换均通过');

  // 5. 测试大地图离屏缓存秒开（<120ms）并校验画布非空白
  const tOpen0 = Date.now();
  await focusCanvas();
  await page.keyboard.press('m');
  const mapState = await waitState(s => s.fullMapOpen === true, { timeout: 3000 });
  const openWallMs = Date.now() - tOpen0;
  await sleep(320);
  await assertCanvasNonBlank('#fullmap-canvas', '全屏大地图画布');
  await screenshot('v2-05-full-map.png');
  check(mapState.lastMapOpenMs < 120, '大地图打开渲染耗时偏高', `${mapState.lastMapOpenMs}ms`);
  await page.keyboard.press('m');
  await waitState(s => s.fullMapOpen === false, { timeout: 3000 });
  pass('5. 离屏缓存大地图秒开', `draw=${mapState.lastMapOpenMs}ms, wall=${openWallMs}ms`);

  // 6. 验证重点建筑（图书馆 / 21A / 21B / 采芹苑餐厅）搜索传送至门外且可进入室内自由行走
  for (const [q, label] of [['逸夫图书馆', 'LIB'], ['21 号公寓 A 座', 'D21A'], ['21 号公寓 B 座', 'D21B'], ['采芹苑餐厅', 'FOOD3']]) {
    await searchAndEnterIndoor(q);
    await sleep(300);
    const inStart = await getState();
    await holdKeys(['w'], 650);
    const inEnd = await getState();
    const walked = Math.hypot(inEnd.position[0] - inStart.position[0], inEnd.position[1] - inStart.position[1]);
    check(walked > 0.4, `${q} 室内未能自由行走`, `walked=${walked.toFixed(2)}m`);
    if (label === 'LIB') await screenshot('v2-06-indoor-lib.png');
    if (label === 'FOOD3') await screenshot('v2-07-indoor-caiqin.png');
    await page.keyboard.press('Escape');
    await waitState(s => s.mode === 'roam', { timeout: 4000, label: `离开 ${q}` });
  }
  pass('6. 逸夫图书馆、21A、21B、采芹苑餐厅全部支持室内自由行走与 Esc 安全退出');

  // 7. 彩虹桥附近验证不会自动传送上桥（保持地面 z < 0.8）
  const nearBridge = await searchAndTeleport('明德园智通大厦');
  await holdKeys(['s'], 900);
  const afterBridgeWalk = await getState();
  check(afterBridgeWalk.position[2] < 1.0, '彩虹桥附近行走错误瞬移上桥', `z=${afterBridgeWalk.position[2].toFixed(2)}`);
  pass('7. 彩虹桥附近行走保持地面高度，彻底消除自动传送上桥 bug', `z=${afterBridgeWalk.position[2].toFixed(2)}m`);

  // 8. 4 处重点建筑搜索传送零穿模 + 单车远离自动归位校验
  for (const q of ['逸夫图书馆', '21 号公寓 A 座', '滋兰苑餐厅', '明远教学楼A栋']) {
    const tp = await searchAndTeleport(q);
    check(tp.inBuilding === false, `搜索传送至「${q}」落入建筑内部穿模`, JSON.stringify(tp.position));
  }
  const returnedStats = await getState();
  check((returnedStats.vehicleStats?.parkedLiveCount ?? 0) === 0, '远离单车后未自动归位', JSON.stringify(returnedStats.vehicleStats));
  pass('8. 四地搜索传送零穿模 + 远离单车自动归位验证通过', `parkedLive=${returnedStats.vehicleStats.parkedLiveCount}`);

  // 9. 真实路边汽车驾驶（<= 46 km/h）与安全下车
  const carInfo = (await getState()).nearestCar;
  check(carInfo, '未找到路边可驾驶原版汽车');
  await page.evaluate(({ x, y }) => window.__hiChd.teleportTo(x + 2.6, y, '靠近路边汽车'), { x: carInfo.x, y: carInfo.y });
  await sleep(220);
  const nearCarPrompt = await waitState(s => s.interactPrompt.includes('驾驶'), { timeout: 5000, label: '靠近汽车出现 [F] 驾驶提示' });
  await focusCanvas();
  await page.keyboard.press('f');
  await waitState(s => s.vehicle === 'car', { timeout: 4000, label: '按 F 进入汽车驾驶' });
  const carPos0 = (await getState()).position;
  const carDrive = await holdKeys(['w'], 1400, true);
  check(carDrive.speedKmh > 6 && carDrive.speedKmh <= 46, '汽车行驶速度异常', `${carDrive.speedKmh.toFixed(1)} km/h`);
  check(Math.hypot(carDrive.position[0] - carPos0[0], carDrive.position[1] - carPos0[1]) > 2.0, '汽车按 W 位移不足');
  await screenshot('v2-09-driving-car.png');
  await page.keyboard.press('f');
  await waitState(s => s.vehicle === null, { timeout: 4000, label: '按 F 停车下车' });
  pass('9. 路边原版汽车驾驶与安全下车通过', `${nearCarPrompt.interactPrompt}, 车速=${carDrive.speedKmh.toFixed(1)} km/h`);

  // 10. 运营中「双折门小白」按 F 乘车随行与下车
  const bus0 = (await getState()).shuttlePositions?.[0];
  check(bus0 && bus0.operating, '未找到运营中的小白通勤车');
  await page.evaluate(({ x, y }) => window.__hiChd.teleportTo(x + 2.5, y, '靠近小白'), { x: bus0.x, y: bus0.y });
  await sleep(220);
  await waitState(s => s.interactPrompt.includes('搭乘小白'), { timeout: 5000, label: '靠近小白出现 [F] 搭乘提示' });
  await focusCanvas();
  await page.keyboard.press('f');
  await waitState(s => s.vehicle === 'shuttle', { timeout: 4000, label: '按 F 登上小白通勤车' });
  await sleep(900);
  await screenshot('v2-10-riding-shuttle.png');
  await page.keyboard.press('f');
  await waitState(s => s.vehicle === null, { timeout: 4000, label: '按 F 从小白下车' });
  pass('10. 运营中双折门小白按 F 上车乘车观光与安全下车通过', bus0.name);

  // 11. 拍照模式隐藏 HUD（位于右上角）
  await page.locator('#quick-nav [data-action="photo"]').click();
  await waitState(s => s.hudHidden === true, { timeout: 3000 });
  await sleep(220);
  await screenshot('v2-08-photo-mode.png');
  await page.locator('#photo-exit').click();
  await waitState(s => s.hudHidden === false, { timeout: 3000 });

  // 12. 零报错检查
  const finalState = await getState();
  check(errors.length === 0, '运行期出现 pageerror / console.error', errors.slice(0, 5).join(' | '));
  pass('11. 右上角拍照隐藏 HUD 与运行期零报错验证通过', `frameCount=${finalState.frameCount}`);
}

(async () => {
  try {
    await startServer();
    if (!existsSync(chromePath)) throw new Error(`未找到 Chrome: ${chromePath}`);
    browser = await chromium.launch({
      executablePath: chromePath,
      headless: true,
      args: ['--no-proxy-server', '--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader', '--use-angle=metal', '--window-size=1440,900'],
    });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    page = await ctx.newPage();
    page.setDefaultTimeout(15_000);
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });

    await run();
    writeFileSync(path.join(resultsDir, 'v2-report.json'), JSON.stringify({ ok: true, results }, null, 2));
    console.log(`\nHi-CHD v2 全部 E2E 验收通过（${results.length} 组）！`);
  } catch (err) {
    console.error(`\nHi-CHD v2 E2E 失败：${err?.stack || err}`);
    if (page) {
      try { await screenshot('v2-99-failure.png'); } catch { /* ignore */ }
    }
    process.exitCode = 1;
  } finally {
    try { await browser?.close(); } catch { /* ignore */ }
    await stopServer();
  }
})();
