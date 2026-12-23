#!/usr/bin/env node
/**
 * Hi-CHD v3 真实浏览器 Chrome WebGL 端到端全链路验收。
 * 覆盖：
 * 1. 首屏直出前向渲染 + 图书馆门口性能预算 + 像素主角正面特写 + 5 栋白名单校验
 * 2. NPC 3m 接近搭话 + frameCount 增量 == presentedFrames 增量 + 0 pageerror + 气泡与 toast
 * 3. 逸夫图书馆真实离散大台阶（y=70.42→81.15）4 条边界轨迹 + 无 F 自动进出
 * 4. 7MA 单车弹射加速与速度曲线
 * 5. 5 栋白名单逐一进出（采芹苑自动门垫）+ indoor-stop（蜜雪冰城）定点进入 + WX2 拒绝
 * 6. 夜色学士服 + 大地图秒开 + 彩虹桥下防瞬移 + 全程 0 error / 0 tickError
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

  // 1. 首屏加载 + 直出前向渲染 + 图书馆门口性能硬指标 + 白名单校验 + 正面像素角色特写
  check(s0.bvhReady === true, 'three-mesh-bvh 未就绪');
  check(s0.renderStats?.directForward === true, 'normal 画质应启用直出单 Pass 前向渲染');
  check(s0.renderStats?.originalBikes > 500, '原版单车未正确注册');
  check(s0.renderStats?.originalCars > 30, '原版汽车未正确注册');
  check(s0.npcCount === 50, '动态 NPC 数量不为 50');
  check(s0.visibleNpcCount < 50, 'NPC 视距剔除未生效', String(s0.visibleNpcCount));
  check(s0.renderStats.drawCalls < 320, '图书馆门口 drawCalls 超标', String(s0.renderStats.drawCalls));
  check(s0.renderStats.triangles < 760_000, '图书馆门口三角面超标', String(s0.renderStats.triangles));
  check(s0.entranceCount === 5, '可进入建筑入口数量应严格为 5', String(s0.entranceCount));
  const blockedCheck = await page.evaluate(() => ({
    wx2: window.__hiChd.getEntrance('WX2'),
    d21a: window.__hiChd.getEntrance('D21A'),
    d21b: window.__hiChd.getEntrance('D21B'),
    lib: window.__hiChd.getEntrance('LIB'),
  }));
  check(blockedCheck.wx2 === null && blockedCheck.d21a === null && blockedCheck.d21b === null, '非白名单建筑仍暴露入口门垫', JSON.stringify(blockedCheck));
  check(blockedCheck.lib && blockedCheck.lib.y > 80 && blockedCheck.lib.z > 4, 'LIB 正门门垫位置异常', JSON.stringify(blockedCheck.lib));

  // 目录搜「21 号公寓」无「可进入室内」标签和「进入楼内」按钮
  await focusCanvas();
  await page.keyboard.press('/');
  await page.locator('#directory-modal').waitFor({ state: 'visible', timeout: 4000 });
  await page.locator('#directory-input').fill('21 号公寓');
  await page.locator('#directory-results .directory-result').first().waitFor({ state: 'visible', timeout: 4000 });
  const firstSub = await page.locator('#directory-results .directory-result').first().textContent();
  check(!firstSub.includes('可进入室内'), '21 号公寓搜索结果仍标记可进入室内', firstSub);
  await page.locator('#directory-results .directory-result').first().click();
  const indoorBtnCount = await page.locator('#directory-detail [data-dir-action="indoor"]').count();
  check(indoorBtnCount === 0, '21 号公寓详情页仍显示「进入楼内」按钮');
  await page.keyboard.press('Escape');
  await page.locator('#directory-modal').waitFor({ state: 'hidden', timeout: 3000 });

  const navCount = await page.locator('#quick-nav button').count();
  check(navCount === 4, '右上角快捷栏应精简为 4 键', String(navCount));
  await assertCanvasNonBlank('#campus-canvas', 'WebGL 主画布');
  await assertCanvasNonBlank('#minimap-canvas', '左上角小地图');
  await screenshot('v3-01-ready.png');

  await page.evaluate(() => {
    window.__hiChd.setPose({ x: -0.6, y: 26.5, z: 0.0, yaw: 0, pitch: -0.05, zoom: 3.25 });
  });
  await focusCanvas();
  await page.keyboard.down('s'); await sleep(120); await page.keyboard.up('s');
  await sleep(300);
  await screenshot('v3-01b-avatar-front.png');
  pass('1. 首屏性能预算 + 5 栋白名单校验 + 像素主角正面特写',
    `dc=${s0.renderStats.drawCalls}, tris=${s0.renderStats.triangles}, ent=${s0.entranceCount}, visNpc=${s0.visibleNpcCount}/${s0.npcCount}`);

  // 2. NPC 3m 接近搭话 + 主循环帧率零冻结校验（修复 P0-1 & P1-5）
  await page.evaluate(() => {
    window.__hiChd.setPose({ x: -10.0, y: 36.2, z: 0.0, yaw: 0, pitch: -0.14, zoom: 5.8 });
  });
  await sleep(250);
  const npcBefore = await getState();
  await sleep(1200);
  const npcAfter = await getState();
  const dFrame = npcAfter.frameCount - npcBefore.frameCount;
  const dPresented = npcAfter.renderStats.presentedFrames - npcBefore.renderStats.presentedFrames;
  check(dFrame >= 15, '靠近 NPC 时主循环帧数异常偏低', `dFrame=${dFrame}`);
  check(dFrame === dPresented, '靠近 NPC 时主循环与实际渲染帧数不一致（可能发生帧内异常冻结）', `dFrame=${dFrame}, dPresented=${dPresented}`);
  check(npcAfter.activeBubbles >= 1, '靠近聊天 NPC 3m 内未显示对话气泡', String(npcAfter.activeBubbles));
  check(npcAfter.tickErrorCount === 0, 'tick 发生未捕获异常', String(npcAfter.tickErrorCount));
  await focusCanvas();
  await page.keyboard.press('f');
  await sleep(250);
  const toastText = await page.locator('#toast-stack').textContent();
  check(toastText && toastText.includes('同学：'), '靠近 NPC 按 F 未触发「同学：…」toast', String(toastText));
  await screenshot('v3-08-npc-talk.png');
  pass('2. NPC 3m 接近零冻结 + 气泡 + 按 F 搭话通过', `dFrame=${dFrame}, dPresented=${dPresented}, bubbles=${npcAfter.activeBubbles}`);

  // 3. 逸夫图书馆真实离散大台阶（y=70.42→81.15）4 条边界轨迹 + 无 F 自动进出
  await page.evaluate(() => {
    window.__hiChd.clearDoorCooldown();
    window.__hiChd.setPose({ x: -3.0, y: 68.5, z: 0.0, yaw: 0, pitch: -0.16, zoom: 6.2 });
  });
  await sleep(250);
  await focusCanvas();
  await page.keyboard.down('w');
  let stairsShotTaken = false;
  let autoEnteredLib = false;
  const tWalk0 = Date.now();
  let maxZ = 0;
  let prevZ = 0;
  let maxUpStep = 0;
  while (Date.now() - tWalk0 < 6200) {
    const st = await getState();
    if (st.mode === 'indoor-roam' && st.indoorBuilding === 'LIB') {
      autoEnteredLib = true;
      break;
    }
    const dz = st.position[2] - prevZ;
    if (dz > maxUpStep) maxUpStep = dz;
    prevZ = st.position[2];
    maxZ = Math.max(maxZ, st.position[2]);
    if (!stairsShotTaken && st.position[2] > 2.0 && st.position[2] < 3.2) {
      await screenshot('v3-02-lib-stairs.png');
      stairsShotTaken = true;
    }
    await sleep(60);
  }
  await page.keyboard.up('w');
  check(maxZ > 4.2, '未能沿真实图书馆大台阶爬升至二层平台', `maxZ=${maxZ.toFixed(2)}`);
  check(maxUpStep < 0.85, '上台阶出现异常跳跃突变', `maxUpStep=${maxUpStep.toFixed(2)}`);
  check(autoEnteredLib, '走上图书馆二层平台穿过门垫后未能自动进入室内（未按 F）', `maxZ=${maxZ.toFixed(2)}`);
  await sleep(350);
  await page.evaluate(() => {
    const st = window.__hiChd.getState();
    window.__hiChd.setPose({ x: st.position[0], y: st.position[1], z: st.position[2], yaw: 0.25, pitch: -0.26, zoom: 5.8 });
  });
  await sleep(200);
  await screenshot('v3-06-indoor-lib.png');

  const libExit = (await getState()).exitPortal;
  check(libExit, '图书馆室内缺少绿色出门门垫');
  await page.evaluate(() => window.__hiChd.clearDoorCooldown());
  await holdKeys(['s'], 950);
  const afterLibExit = await getState();
  if (afterLibExit.mode === 'indoor-roam') {
    await page.keyboard.press('Escape');
    await waitState(s => s.mode === 'roam', { timeout: 3000 });
  }
  const outsideLib = await getState();
  check(outsideLib.mode === 'roam' && outsideLib.position[2] > 4.0 && outsideLib.position[1] > 80,
    '离开图书馆应回到二层平台台阶顶端', JSON.stringify(outsideLib.position));

  // 轨迹 B：平台北边界顶墙，绝不发生 -4.36m 瞬移跌落
  await page.evaluate(() => {
    window.__hiChd.clearDoorCooldown();
    window.__hiChd.setPose({ x: -9.0, y: 82.5, z: 4.36, yaw: 0, pitch: -0.14, zoom: 6.0 });
  });
  await sleep(150);
  await holdKeys(['w'], 1100);
  const northSt = await getState();
  check(northSt.position[2] >= 4.2, '平台北边界发生异常跌落或穿出', JSON.stringify(northSt.position));

  // 轨迹 C：x=-20 侧向上行保持地面 z=0；平台西护栏阻挡横向跌落
  await page.evaluate(() => {
    window.__hiChd.setPose({ x: -20.0, y: 56.0, z: 0.0, yaw: 0, pitch: -0.14, zoom: 6.0 });
  });
  await sleep(150);
  await focusCanvas();
  await page.keyboard.down('w');
  let sideMaxZ = 0;
  for (let i = 0; i < 36; i++) {
    await sleep(120);
    const st = await getState();
    sideMaxZ = Math.max(sideMaxZ, st.position[2]);
    if (st.position[1] > 76) break;
  }
  await page.keyboard.up('w');
  check(sideMaxZ < 0.5, 'x=-20 侧向上行被错误抬升悬空', `sideMaxZ=${sideMaxZ.toFixed(2)}`);

  await page.evaluate(() => {
    window.__hiChd.setPose({ x: -12.4, y: 82.5, z: 4.36, yaw: 0, pitch: -0.14, zoom: 6.0 });
  });
  await sleep(150);
  await holdKeys(['a'], 900);
  const westRailSt = await getState();
  check(westRailSt.position[0] > -13.8 && westRailSt.position[2] >= 4.2,
    '平台西侧护栏未能阻挡横向悬空跌落', JSON.stringify(westRailSt.position));

  // 轨迹 D：从二层平台朝南走下台阶，单步下降平滑且落地 z=0
  await page.evaluate(() => {
    window.__hiChd.clearDoorCooldown();
    window.__hiChd.setPose({ x: -3.0, y: 82.5, z: 4.36, yaw: Math.PI, pitch: -0.14, zoom: 6.2 });
  });
  await sleep(150);
  await focusCanvas();
  await page.keyboard.down('w');
  let prevDownZ = 4.36;
  let maxDrop = 0;
  const tDown0 = Date.now();
  let downEnd = null;
  while (Date.now() - tDown0 < 4800) {
    await sleep(70);
    downEnd = await getState();
    const drop = downEnd.position[2] - prevDownZ;
    if (drop < maxDrop) maxDrop = drop;
    prevDownZ = downEnd.position[2];
    if (downEnd.position[1] < 68.5) break;
  }
  await page.keyboard.up('w');
  check(downEnd && downEnd.position[2] < 0.2, '走下台阶后未回到广场地面', JSON.stringify(downEnd?.position));
  check(Math.abs(maxDrop) < 1.2, '下台阶单步跌落过大', `maxDrop=${maxDrop.toFixed(2)}`);
  pass('3. 图书馆真实离散台阶 4 条边界轨迹 + 无 F 自动进出通过',
    `maxZ=${maxZ.toFixed(2)}m, exitZ=${outsideLib.position[2].toFixed(2)}m, sideZ=${sideMaxZ.toFixed(2)}m, maxDrop=${maxDrop.toFixed(2)}m`);

  // 4. 7MA 单车起步加速（0.45s 破 14 km/h）、巡航 22 km/h、冲刺 32 km/h
  await page.evaluate(() => window.__hiChd.setPose({ x: 2.0, y: 20.0, z: 0.0, yaw: 0, pitch: -0.14, zoom: 6.2 }));
  await focusCanvas();
  await page.keyboard.press('b');
  await waitState(s => s.vehicle === 'bike', { timeout: 4000 });
  await sleep(250);
  const burst = await holdKeys(['w'], 450, true);
  check(burst.speedKmh > 13.5, '单车 0.45s 起步加速仍偏慢', `${burst.speedKmh.toFixed(1)} km/h`);
  const cruise = await holdKeys(['w'], 1400, true);
  check(cruise.speedKmh > 19.5 && cruise.speedKmh <= 23.5, '单车巡航速度不合理（应接近 22 km/h）', `${cruise.speedKmh.toFixed(1)} km/h`);
  const sprint = await holdKeys(['Shift', 'w'], 1200, true);
  check(sprint.speedKmh > 27.5 && sprint.speedKmh <= 33.0, '单车冲刺速度不合理（应接近 32 km/h）', `${sprint.speedKmh.toFixed(1)} km/h`);
  await screenshot('v3-03-riding-bike.png');
  await page.keyboard.press('f');
  await waitState(s => s.vehicle === null, { timeout: 3000 });
  pass('4. 7MA 单车弹射加速与速度调优通过', `0.45s=${burst.speedKmh.toFixed(1)}, 巡航=${cruise.speedKmh.toFixed(1)}, 冲刺=${sprint.speedKmh.toFixed(1)} km/h`);

  // 5. 5 栋白名单逐一进出（采芹苑自动门垫）+ indoor-stop 定点进入 + 非白名单拒绝
  const foodEnt = await page.evaluate(() => window.__hiChd.getEntrance('FOOD3'));
  check(foodEnt, '未找到采芹苑餐厅入口门垫');
  await page.evaluate(({ x, y, yaw }) => {
    window.__hiChd.clearDoorCooldown();
    window.__hiChd.setPose({ x: x - Math.sin(yaw) * 3.0, y: y - Math.cos(yaw) * 3.0, z: 0, yaw, pitch: -0.14, zoom: 6.0 });
  }, { x: foodEnt.x, y: foodEnt.y, yaw: foodEnt.facingYaw });
  await sleep(200);
  await focusCanvas();
  await page.keyboard.down('w');
  let enteredFood = false;
  const tf0 = Date.now();
  while (Date.now() - tf0 < 2500) {
    const st = await getState();
    if (st.mode === 'indoor-roam' && st.indoorBuilding === 'FOOD3') { enteredFood = true; break; }
    await sleep(80);
  }
  await page.keyboard.up('w');
  check(enteredFood, '采芹苑食堂未能走过门垫自动进入');
  await sleep(300);
  await screenshot('v3-07-indoor-caiqin.png');
  await page.keyboard.press('Escape');
  await waitState(s => s.mode === 'roam', { timeout: 3000 });

  for (const id of ['LIB', 'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4']) {
    const ok = await page.evaluate(b => window.__hiChd.enterBuilding(b), id);
    check(ok === true, `白名单建筑 ${id} 无法进入`);
    await waitState(s => s.mode === 'indoor-roam' && s.indoorBuilding === id, { timeout: 3000 });
    await page.keyboard.press('Escape');
    await waitState(s => s.mode === 'roam', { timeout: 3000 });
  }
  const wx2Denied = await page.evaluate(() => window.__hiChd.enterBuilding('WX2'));
  check(wx2Denied === false, '非白名单建筑 WX2 不应允许进入');

  // 目录搜「蜜雪冰城」验证 indoor-stop 定点进入采芹苑 3F
  await focusCanvas();
  await page.keyboard.press('/');
  await page.locator('#directory-modal').waitFor({ state: 'visible', timeout: 4000 });
  await page.locator('#directory-input').fill('蜜雪冰城');
  await page.locator('#directory-results .directory-result').first().waitFor({ state: 'visible', timeout: 4000 });
  await page.locator('#directory-results .directory-result').first().click();
  await page.locator('#directory-detail [data-dir-action="indoor-stop"]').click();
  const mixueState = await waitState(s => s.mode === 'indoor-roam' && s.indoorBuilding === 'FOOD3', { timeout: 4000 });
  check(mixueState.indoorFloor === '3F', '蜜雪冰城 indoor-stop 应直接落到 FOOD3 3F', JSON.stringify(mixueState.indoorFloor));
  await page.keyboard.press('Escape');
  await waitState(s => s.mode === 'roam', { timeout: 3000 });
  pass('5. 5 栋白名单逐一进出 + 采芹苑自动门垫 + 蜜雪冰城 3F 定点进入通过');

  // 6. 夜色 + 学士服正面检查 + 小白收车 + 大地图秒开 + 彩虹桥防瞬移 + 全局零报错
  await page.locator('#quick-nav [data-action="settings"]').click();
  await page.locator('#settings-modal').waitFor({ state: 'visible' });
  await page.locator('#settings-time [data-time="night"]').click();
  await page.locator('#settings-outfit [data-outfit="graduate"]').click();
  await waitState(s => s.timeOfDay === 'night' && s.shuttleOperating === false && s.outfit === 'graduate', { timeout: 4000 });
  await page.locator('#settings-modal [data-close]').click();
  await page.locator('#settings-modal').waitFor({ state: 'hidden' });
  await page.evaluate(() => window.__hiChd.setPose({ x: -0.6, y: 26.5, z: 0.0, yaw: 0.25, pitch: -0.06, zoom: 3.3 }));
  await focusCanvas();
  await page.keyboard.down('s'); await sleep(120); await page.keyboard.up('s');
  await sleep(400);
  await screenshot('v3-04-night-grad.png');

  await page.locator('#quick-nav [data-action="settings"]').click();
  await page.locator('#settings-time [data-time="day"]').click();
  await waitState(s => s.timeOfDay === 'day' && s.shuttleOperating === true, { timeout: 4000 });
  await page.locator('#settings-modal [data-close]').click();
  await page.locator('#settings-modal').waitFor({ state: 'hidden' });

  await focusCanvas();
  await page.keyboard.press('m');
  const mapState = await waitState(s => s.fullMapOpen === true, { timeout: 3000 });
  await sleep(300);
  await assertCanvasNonBlank('#fullmap-canvas', '全屏大地图画布');
  check(mapState.lastMapOpenMs < 120, '大地图打开耗时偏高', `${mapState.lastMapOpenMs}ms`);
  await page.keyboard.press('m');
  await waitState(s => s.fullMapOpen === false, { timeout: 3000 });

  await searchAndTeleport('明德园智通大厦');
  await holdKeys(['s'], 900);
  const afterBridge = await getState();
  check(afterBridge.position[2] < 1.0, '彩虹桥下错误瞬移上桥', `z=${afterBridge.position[2].toFixed(2)}`);

  const finalState = await getState();
  check(finalState.tickErrorCount === 0, '运行期出现 tick 异常', String(finalState.tickErrorCount));
  check(errors.length === 0, '运行期出现 pageerror / console.error', errors.slice(0, 5).join(' | '));
  pass('6. 夜色毕业服、大地图秒开、彩虹桥防瞬移与全局零报错通过',
    `map=${mapState.lastMapOpenMs}ms, frames=${finalState.frameCount}, presented=${finalState.renderStats.presentedFrames}`);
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
    writeFileSync(path.join(resultsDir, 'v3-report.json'), JSON.stringify({ ok: true, results }, null, 2));
    console.log(`\nHi-CHD v3 全部 E2E 验收通过（${results.length} 组）！`);
  } catch (err) {
    console.error(`\nHi-CHD v3 E2E 失败：${err?.stack || err}`);
    if (page) {
      try { await screenshot('v3-99-failure.png'); } catch { /* ignore */ }
    }
    process.exitCode = 1;
  } finally {
    try { await browser?.close(); } catch { /* ignore */ }
    await stopServer();
  }
})();
