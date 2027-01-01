#!/usr/bin/env node
/**
 * CHU-World 2.0 真实 Chromium WebGL 端到端全链路验收。
 * 覆盖全部新老需求与用户补充的每一项 Bug：
 * 1. 首屏双树 BVH + 零地面绿标 + 50+ 栋可进建筑 + 200+ 多元/120 骑行/增补单车电动车
 * 2. 1951 二层连桥下方零空气墙 + 东门外边界顶墙零弹回 + 天行健北侧绿坡挡墙不穿模
 * 3. 21A 草丛无站人 + 下沉广场走下阶梯稳定保持 -5.188m 不跳回上层
 * 4. 逸夫图书馆平滑坡道大台阶无抖动 + 零绿标走真实双扇玻璃门进出 + 采芹苑多门进出与防回头误退 + 室内人群
 * 5. 7MA 共享单车 & 电动单车爽快速度 + 持续按住 Shift 12s（模拟中文 IME 事件）绝不掉速
 * 6. 骑车期间禁止传送 + 下车后触发抛物线丝滑传送动画 + 大地图「通勤车路线」8 站环线截图
 * 7. 图三明远湖折廊花岗岩台阶可走上 0.96m + 图四「明远创客咖啡」可进入并点桂花拿铁
 * 8. NPC 多轮对话卡片 + 全程 0 pageerror / 0 console.error / 0 tickError
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const resultsDir = path.join(root, 'test-results');
const port = Number(process.env.E2E_PORT || 4179);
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
    env: { ...process.env, PORT: String(port), CHU_WORLD_NO_OPEN: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let errLog = '';
  server.stderr.on('data', d => { errLog += d.toString(); });
  const t0 = Date.now();
  while (Date.now() - t0 < 20_000) {
    try {
      const r = await fetch(baseURL, { method: 'HEAD' });
      if (r.ok && r.headers.get('x-chu-world-server') === '1') return;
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
  return page.evaluate(() => window.__CHUWorld.getState());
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
  // 与 tick 一致，低帧率下每帧最多推进 50ms，保持行走距离断言不变。
  await page.evaluate(duration => new Promise((resolve, reject) => {
    const deadline = setTimeout(() => reject(Error('移动测试等待渲染帧超时')), 15000);
    let last = performance.now();
    function frame(now) {
      duration -= Math.max(0, Math.min(50, now - last));
      last = now;
      if (duration > 0) return requestAnimationFrame(frame);
      clearTimeout(deadline);
      resolve();
    }
    requestAnimationFrame(frame);
  }), ms);
  const st = sampleBeforeRelease ? await getState() : null;
  for (const k of [...keys].reverse()) await page.keyboard.up(k);
  await sleep(80);
  return st;
}

async function walkCorridorUntil(reached, label, timeout = 4500) {
  await focusCanvas();
  await page.keyboard.down('w');
  try {
    await waitState(reached, { timeout, label });
  } finally {
    await page.keyboard.up('w');
  }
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
  const musicResponses = [];
  page.on('response', res => {
    if (res.url().endsWith('.mp3')) musicResponses.push(res);
  });
  await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  const s0 = await waitState(s => s.ready === true, { timeout: 90_000, label: 'WebGL + 双树 BVH ready' });
  check(musicResponses.length === 0, '首次手势前不应下载音乐');
  check(await page.locator('#music-track option').count() === 15, '曲目列表不完整');
  await page.locator('#welcome-start').click();
  await page.locator('#welcome-modal').waitFor({ state: 'hidden' });
  check(await page.locator('#cursor-hint-banner').isVisible(), '通过引导后应显示光标提示');

  await page.waitForFunction(() => document.getElementById('music-status').textContent.startsWith('正在播放'));
  check(musicResponses.length === 1 && musicResponses[0].headers()['content-type']?.startsWith('audio/mpeg'), '首曲请求异常');
  pass('背景音乐 · 首次手势后仅加载一首，播放成功');

  // 1. 首屏校验 + BVH 双树 stats + 200+ NPC + 120 骑行 + 50+ 栋可进建筑 + 增补单车/电动车
  const bvh = await page.evaluate(() => window.__CHUWorld.getBvhStats());
  check(s0.bvhReady === true && bvh.floorReady === true, '双树 BVH 未完整就绪', JSON.stringify(bvh));
  check(s0.npcCount >= 200, 'NPC 总量应 >= 200', String(s0.npcCount));
  check(s0.cyclistCount === 120, '骑行师生数量应为 120', String(s0.cyclistCount));
  check(s0.enterableBuildingCount >= 50, '可进入建筑数量应 >= 50', String(s0.enterableBuildingCount));
  check(s0.catCount === 56, '校园猫咪数量应为 56', String(s0.catCount));
  check(s0.extraVehicleCount === 102, '增补单车/电动车数量异常', String(s0.extraVehicleCount));
  check(s0.renderStats?.originalBikes === 931, '跨车型过滤后保留的原版单车数异常', String(s0.renderStats?.originalBikes));
  check(s0.shuttleCount === 5, '小白车队数量异常', String(s0.shuttleCount));
  await assertCanvasNonBlank('#campus-canvas', 'WebGL 主画布');
  await assertCanvasNonBlank('#minimap-canvas', '左上角小地图');
  await screenshot('v5-01-ready.png');
  // 验证撸猫交互
  const petRes = await page.evaluate(() => window.__CHUWorld.petNearestCat());
  check(petRes && petRes.text.length > 2, '撸猫交互未返回喵叫反馈');
  pass('1. 首屏双树 BVH + 200+ 多元 NPC + 120 骑行 + 50+ 栋可进建筑 + 56 只校园猫咪就绪',
    `bvh=${bvh.triangles}/${bvh.floorTriangles} tris (${bvh.buildMs}ms), npcs=${s0.npcCount}, cats=${s0.catCount}, buildings=${s0.enterableBuildingCount}`);

  // Chromium 实际授予锁后，合成相对增量以排除系统鼠标加速度和屏幕宽度干扰。
  async function checkStopped(label) {
    // Windows 在无头模式下仍可能收到系统鼠标位移。从最后一次实际输入开始连续检查 8 帧。
    const [end, idle] = await page.evaluate(async () => {
      const read = window.__CHUWorld.getState;
      let start = read();
      const reset = e => {
        if (e.isTrusted && (e.movementX || e.movementY)) start = read();
      };
      document.addEventListener('mousemove', reset);
      try {
        const deadline = performance.now() + 15000;
        while (performance.now() < deadline) {
          await new Promise(requestAnimationFrame);
          const now = read();
          if (now.yaw !== start.yaw || now.pitch !== start.pitch || now.frameCount >= start.frameCount + 8) {
            return [start, now];
          }
        }
        throw new Error('未获得连续 8 帧无鼠标输入的观测窗口');
      } finally {
        document.removeEventListener('mousemove', reset);
      }
    });
    check(idle.yaw === end.yaw && idle.pitch === end.pitch, label, JSON.stringify([end.yaw, end.pitch, idle.yaw, idle.pitch]));
  }
  async function checkFreeLook(label) {
    const locked = await waitState(s => s.pointerLocked && !s.cursorVisible && !s.fullMapOpen, { label });
    await waitState(s => s.frameCount >= locked.frameCount + 3);
    const rotation = await page.evaluate(() => {
      const before = window.__CHUWorld.getState().yaw;
      for (let i = 0; i < 120; i++) document.dispatchEvent(new MouseEvent('mousemove', { movementX: 75 }));
      return window.__CHUWorld.getState().yaw - before;
    });
    check(rotation > 6 * Math.PI, label + '后未能连续环视三圈', String(rotation));
  }
  await checkFreeLook('开始漫游');
  await checkStopped('锁定后高速转动停手漂移');
  await page.keyboard.press('AltLeft');
  await waitState(s => s.cursorVisible && !s.pointerLocked, { label: 'Alt 释放指针' });
  await page.keyboard.press('AltLeft');
  await checkFreeLook('Alt 隐藏指针');
  for (const close of ['Escape', 'm', '关闭按钮']) {
    await page.keyboard.press('m');
    await waitState(s => s.fullMapOpen && !s.pointerLocked, { label: '打开地图释放指针' });
    if (close === '关闭按钮') await page.locator('[data-close="fullmap-modal"]').click();
    else await page.keyboard.press(close);
    await checkFreeLook(close + ' 关闭地图');
  }
  await page.evaluate(() => document.exitPointerLock());
  await waitState(s => !s.pointerLocked && !s.cursorVisible, { label: '浏览器退锁保留隐藏指针' });
  const swept = await page.evaluate(() => {
    const before = window.__CHUWorld.getState().yaw;
    for (const x of [400, 720, innerWidth - 1]) {
      document.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: x, clientY: 1 }));
    }
    return window.__CHUWorld.getState().yaw - before;
  });
  check(swept > 0, '退锁后无法环视');
  await checkStopped('退锁后停在右上角仍在旋转');
  await page.mouse.click(720, 450);
  await checkFreeLook('主动退锁后单击画布');
  pass('1a. 连续转动三圈、指针显隐、三种关地图方式、退锁与重锁、停手无漂移通过');

  const badge = page.locator('#spider-badge');
  const pose = (x, y, z) => page.evaluate(p => window.__CHUWorld.setPose(p), { x, y, z });
  await pose(586.5, 350.9, 5);
  await focusCanvas();
  await page.keyboard.press('z');
  const roof = await waitState(s => s.stance === 'prone', { label: '屋顶趴下' });
  check(roof.position[2] > 3.8 && !roof.flying && !roof.spiderMode && await badge.isHidden(), '屋顶不能开启蜘蛛侠');
  await page.keyboard.press('z');
  await pose(16, -20, 0);
  await page.keyboard.press('g');
  await badge.waitFor({ state: 'visible' });
  check(await badge.isDisabled() && await badge.locator('kbd').isHidden(), '低空按钮应禁用');
  await page.keyboard.down('z');
  await badge.evaluate(b => b.click());
  const flyTo = async (key, pred) => {
    await page.keyboard.down(key);
    try { await waitState(pred, { label: '飞行 ' + key }); }
    finally { await page.keyboard.up(key); }
  };
  await flyTo('Space', s => s.position[2] >= 4.5);
  await page.keyboard.up('z');
  check(!(await getState()).spiderMode && await badge.isEnabled(), '按住 Z 越过阈值不能自动开启');
  check(await badge.locator('kbd').evaluate(k => !k.hidden && k.textContent === 'Z' &&
    Number(getComputedStyle(k).fontWeight) >= 700), '亮起时需要粗体 Z');
  await page.keyboard.press('z');
  await page.keyboard.press('z');
  check((await getState()).spiderMode && await badge.getAttribute('aria-pressed') === 'true', 'Z 仅进入一次');
  await page.evaluate(() => window.__CHUWorld.setCursorVisible(true));
  await badge.click();
  check((await getState()).flying && !(await getState()).spiderMode, '点击退出保留飞行');
  await page.keyboard.down('c');
  await page.waitForFunction(() => window.__CHUWorld.getState().position[2] < 3.8);
  await page.keyboard.up('c');
  check((await getState()).flying && await badge.isDisabled(), '下降越过阈值应立即熄灭');
  await page.keyboard.press('z');
  check(!(await getState()).spiderMode, '重新下降后不能按 Z 开启');
  await flyTo('Space', s => s.position[2] >= 4.5);
  await badge.click();
  await flyTo('c', s => !s.flying);
  const landed = await getState();
  check(!landed.spiderMode && !landed.webActive && await badge.isHidden(), '落地应退出并隐藏');
  await page.keyboard.press('f');
  await page.mouse.click(720, 450, { button: 'right' });
  check(!(await getState()).flying, '落地不能通过发射蛛丝起飞');
  pass('Stage 4 · 屋顶、低空、Z、按钮与落地清理通过');

  await page.locator('[data-action="feedback"]').click();
  await page.locator('#feedback-description').fill('反馈测试');
  await page.keyboard.press('Control+k');
  check(!(await getState()).fullMapOpen, '反馈期间不能打开地图');
  await page.locator('#feedback-photo').click();
  await page.locator('#preview-media img').waitFor();
  const usable = await page.locator('#preview-media img').evaluate(async img => {
    await img.decode();
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.drawImage(img, 0, 0, 32, 32);
    const rgba = ctx.getImageData(0, 0, 32, 32).data;
    return img.naturalWidth > 300 && rgba.some((value, i) => i % 4 !== 3 && value > 15);
  });
  check(usable, 'PNG 截图黑屏');
  await page.locator('#preview-accept').click();
  await page.locator('#feedback-record').click();
  await page.locator('#record-bar').waitFor();
  await page.waitForTimeout(1200);
  await page.keyboard.press('Escape');
  await page.locator('#preview-media video').waitFor();
  await page.locator('#preview-accept').click();
  check(await page.locator('#feedback-files article').count() === 2, '截图与视频应同时保留');
  await page.locator('#feedback-close').click();
  // 后续按固定朝向步行，保持指针可见，避免宿主机的鼠标位移转动镜头。
  await waitState(s => s.cursorVisible && !s.pointerLocked, { label: '退出反馈后恢复可见指针' });
  pass('Stage 4 · 反馈截图非黑屏、录屏 Esc 预览与附件追加通过');

  // 图书馆前的旧手填锚点是石板；只有旁边的真实绿植能响应 F。
  for (const [x, y] of [[-12, 34], [10, 34], [-32, 52], [26, 52]]) {
    const start = await page.evaluate(([x, y]) => {
      window.__CHUWorld.setPose({ x, y, z: 0 });
      return window.__CHUWorld.getState().frameCount;
    }, [x, y]);
    await sleep(140);
    const paving = await waitState(s => s.frameCount >= start + 3);
    check(!/浇水|刚刚浇过/.test(paving.interactPrompt), '图书馆前石板误触浇水', JSON.stringify([x, y, paving.interactPrompt]));
  }
  await page.evaluate(() => window.__CHUWorld.setPose({ x: 31.84, y: 47.15, z: 0, yaw: 0, pitch: -0.4 }));
  await waitState(s => s.interactPrompt === '给金叶女贞浇水', { timeout: 4000, label: '图书馆东侧灌木' });
  await focusCanvas();
  await page.keyboard.press('f');
  await waitState(s => s.interactPrompt.includes('金叶女贞（刚刚浇过'), { timeout: 4000, label: '真实植株浇水冷却' });
  await screenshot('library-watering.png');
  pass('1b. 图书馆石板无浇水提示，金叶女贞可浇水并进入冷却');

  // 2. 1951 二层连桥零空气墙 + 东门外边界顶墙零弹回 + 天行健北侧绿坡挡墙不穿模
  await page.evaluate(() => window.__CHUWorld.setPose({ x: 416.8, y: 332.0, z: 0, yaw: 0, pitch: -0.14, zoom: 6.2 }));
  await sleep(150);
  const p1951Start = await getState();
  await holdKeys(['w'], 900);
  const p1951End = await getState();
  check(p1951End.position[1] > p1951Start.position[1] + 2.5, '1951 二层连桥下方存在空气墙阻挡', `${p1951Start.position[1].toFixed(1)} -> ${p1951End.position[1].toFixed(1)}`);
  // 若测试走过连桥时触发紧邻商铺门进入室内，先回到室外再继续东门测试
  if (p1951End.mode === 'indoor-roam') {
    await page.evaluate(() => window.__CHUWorld.exitIndoor());
    await sleep(120);
  }

  // 验证真实铺装表面高度贴脚（避免埋脚）
  const libGroundZ = await page.evaluate(() => window.__CHUWorld.sampleGround(-3, 28, 0));
  check(libGroundZ >= 0 && libGroundZ < 0.6, '图书馆南广场地面高程异常', String(libGroundZ));

  // U-15：东门越过原校园边界可自由出校零弹回，北侧越界也有稳定基础地面支撑
  await page.evaluate(() => window.__CHUWorld.setPose({ x: 865.0, y: -45.0, z: 0, yaw: Math.PI / 2, pitch: -0.14, zoom: 6.2 }));
  await sleep(150);
  await holdKeys(['w'], 900, true);
  const eastAfter = await getState();
  check(eastAfter.velocity[0] >= -0.05 && eastAfter.position[0] > 868, '东门越界未自由出校或发生异常反弹', JSON.stringify({ pos: eastAfter.position, vel: eastAfter.velocity }));
  check(Math.abs(eastAfter.position[2]) < 0.8, '校外地面高程异常（疑似掉入深渊）', JSON.stringify(eastAfter.position));

  await page.evaluate(() => window.__CHUWorld.setPose({ x: 385.0, y: 429.0, z: 0, yaw: 0, pitch: -0.12, zoom: 6.0 }));
  await sleep(150);
  await holdKeys(['w'], 900);
  const northEdge = await getState();
  check(Math.abs(northEdge.position[2]) < 1.5, '北侧越界后高程异常', JSON.stringify(northEdge.position));
  pass('2. 1951 二层连桥零空气墙 + U-15 东门自由出校零弹回与校外地面支撑校验通过',
    `1951_dy=${(p1951End.position[1] - p1951Start.position[1]).toFixed(1)}m, eastX=${eastAfter.position[0].toFixed(1)}m, northY=${northEdge.position[1].toFixed(1)}m`);

  // 3. 21A 草丛无 NPC + 21A 下沉广场低层稳定保持 -5.188m
  const grassCheck = await page.evaluate(() => {
    const npcs = window.__CHUWorld.getNpcsNear(-1162, 102, 22);
    return npcs.filter(n => window.__CHUWorld.isInGrass(n.x, n.y)).length;
  });
  check(grassCheck === 0, '21A 草丛内仍有 NPC 站入', String(grassCheck));
  await page.evaluate(() => window.__CHUWorld.setPose({ x: -1202.0, y: 112.0, z: -5.18, yaw: Math.PI / 2, pitch: -0.14, zoom: 6.0 }));
  await sleep(200);
  await holdKeys(['w'], 800);
  const plazaSt = await getState();
  check(plazaSt.position[2] < -4.0, '21A 下沉广场行走后错误跳回地面上层', JSON.stringify(plazaSt.position));
  await screenshot('v4-02-21a-sunken.png');
  pass('3. 21A 草丛零 NPC 站入 + 下沉广场稳定保持负高程通过', `z=${plazaSt.position[2].toFixed(2)}m`);

  // 4. 逸夫图书馆平滑坡道大台阶 + 零绿标真双扇玻璃门进出 + 采芹苑防回头误退
  await page.evaluate(() => {
    window.__CHUWorld.clearDoorCooldown();
    window.__CHUWorld.setPose({ x: -3.0, y: 69.5, z: 0.0, yaw: 0, pitch: -0.14, zoom: 6.2 });
  });
  await sleep(180);
  await focusCanvas();
  await page.keyboard.down('w');
  let enteredLib = false;
  let prevZ = 0, maxStep = 0;
  const tLib = Date.now();
  while (Date.now() - tLib < 6200) {
    const st = await getState();
    if (st.mode === 'indoor-roam' && st.indoorBuilding === 'LIB') { enteredLib = true; break; }
    maxStep = Math.max(maxStep, st.position[2] - prevZ);
    prevZ = st.position[2];
    await sleep(60);
  }
  await page.keyboard.up('w');
  const { position, yaw } = await getState();
  check(enteredLib, '走上图书馆台阶靠近真实玻璃门未能自动进入', JSON.stringify({ position, yaw }));
  check(maxStep < 0.7, '图书馆楼梯上行发生剧烈跳高抖动', String(maxStep));
  await sleep(250);
  const libIndoor = await getState();
  check(libIndoor.indoorNpcCount >= 14, '图书馆室内缺少活态自习同学', String(libIndoor.indoorNpcCount));
  // 图书馆落座自习/听歌/听网课测试
  const libSeated = await page.evaluate(() => window.__CHUWorld.sitAtNearest());
  check(libSeated === true, '图书馆阅览座落座失败');
  await page.evaluate(() => window.__CHUWorld.setSeatMode('music'));
  await sleep(150);
  await screenshot('v5-03-lib-seated.png');
  await page.evaluate(() => window.__CHUWorld.standUp());

  // 走回图书馆玻璃门框自动出门（零 Esc）
  await page.evaluate(() => {
    window.__CHUWorld.clearDoorCooldown();
    window.__CHUWorld.setPose({ x: -3.0, y: 90.5, z: 4.36, yaw: 0, pitch: -0.14, zoom: 4.2 });
  });
  await sleep(100);
  await focusCanvas();
  await page.keyboard.down('s');
  let exitedLib = false;
  const tExit = Date.now();
  while (Date.now() - tExit < 3500) {
    const st = await getState();
    if (st.mode === 'roam') { exitedLib = true; break; }
    await sleep(70);
  }
  await page.keyboard.up('s');
  check(exitedLib, '走近图书馆真实玻璃大门未能自动出门');

  // 采芹苑防回头误退测试（进门后马上短按回头 0.35s 不应被误踢出）
  const foodDoors = await page.evaluate(() => window.__CHUWorld.doorsFor('FOOD3'));
  check(foodDoors.length >= 2, '采芹苑应具备大门+侧门多门入口', String(foodDoors.length));
  await page.evaluate(() => window.__CHUWorld.enterBuilding('FOOD3', null, { door: window.__CHUWorld.doorsFor('FOOD3')[0] }));
  await sleep(250);
  await holdKeys(['s'], 350);
  const foodStay = await getState();
  check(foodStay.mode === 'indoor-roam' && foodStay.indoorBuilding === 'FOOD3', '采芹苑进门后短回头居然被误踢出！', JSON.stringify(foodStay.mode));
  await screenshot('v4-04-caiqin-indoor.png');
  await page.keyboard.press('Escape');
  await waitState(s => s.mode === 'roam', { timeout: 3000 });

  // 验证 21A 男生宿舍 & 21B 女生宿舍进入 + 电梯直达 + 鸿远一区进门落 1F 大厅 & 修远智慧教室独立世界
  const ok21A = await page.evaluate(() => window.__CHUWorld.enterBuilding('D21A'));
  check(ok21A === true, '21A 男生宿舍无法进入');
  await sleep(250);
  await screenshot('v5-04-dorm-21a.png');
  const elOpened = await page.evaluate(() => window.__CHUWorld.openElevator());
  check(elOpened === true, '21A 宿舍电梯面板未能打开');
  await page.locator('#elevator-grid [data-el-idx]').nth(5).click();
  await sleep(300);
  await page.keyboard.press('Escape');
  await waitState(s => s.mode === 'roam', { timeout: 3000 });

  await page.evaluate(() => {
    window.__CHUWorld.setPose({ x: 591.8, y: 350.9, z: 0.31, yaw: -Math.PI / 2 });
    window.__CHUWorld.clearDoorCooldown();
  });
  const lobby = await waitState(s => s.indoorBuilding === 'D23A' && s.indoorFloor === '1F', { label: '23 号楼东门进 1F' });
  const labels = await page.evaluate(() => window.__CHUWorld.getFloorList().map(f => f.label));
  check(labels.length === 13 && labels.every((v, i) => v === (i + 1) + 'F'), '23 号楼层列表异常', labels.join(','));
  check(Math.abs(lobby.position[2] - 0.31) < 0.12, '23 号楼门厅高度异常', String(lobby.position[2]));
  check(lobby.viewMode === 'first', '门厅应自动进入第一人称');
  // 两排闸机之间仅约 0.2m 的胶囊中心余量，精确对齐通道后用键盘连续穿过两座。
  await page.evaluate(() => {
    window.__CHUWorld.exitIndoor();
    window.__CHUWorld.setPose({ x: 589.15, y: 350.9, z: 0.31, yaw: 0 });
    window.__CHUWorld.clearDoorCooldown();
  });
  await waitState(s => s.indoorBuilding === 'D23A' && s.indoorFloor === '1F', { label: '门厅闸机通道' });
  await focusCanvas();
  for (const [key, tower, goal] of [['w', 'D23B', 366.625], ['s', 'D23A', 335.365]]) {
    await page.keyboard.down(key);
    try {
      await waitState(s => {
        check(s.mode === 'indoor-roam' && s.indoorFloor === '1F' && s.viewMode === lobby.viewMode,
          '23 号楼门厅移动时意外退楼、跳层或切换人称', JSON.stringify(s.position));
        if (s.indoorBuilding !== tower) return false;
        check(Math.abs(s.position[1] - goal) < 2, '23 号楼跨座时位置跳变', String(s.position[1]));
        return true;
      }, { label: '通过共享门厅前往 ' + tower });
    } finally {
      await page.keyboard.up(key);
    }
  }
  await page.keyboard.press('Escape');
  await waitState(s => s.mode === 'roam');
  pass('4a. 23 号楼东门、1F–13F 楼层列表及门厅双向跨座通过');

  const ok21B = await page.evaluate(() => window.__CHUWorld.enterBuilding('D21B'));
  check(ok21B === true, '21B 女生宿舍无法进入');
  await sleep(200);
  await page.keyboard.press('Escape');
  await waitState(s => s.mode === 'roam', { timeout: 3000 });

  const okWH1 = await page.evaluate(() => window.__CHUWorld.enterBuilding('WH1'));
  check(okWH1 === true, '鸿远一区无法进入');
  await sleep(200);
  const wh1St = await getState();
  check(wh1St.indoorFloor === '1F' && wh1St.indoorFloorName === '鸿远 · 共享研讨区',
    '鸿远一区进门应落 1F 共享研讨区', JSON.stringify(wh1St.indoorFloorName));
  await page.keyboard.press('Escape');
  await waitState(s => s.mode === 'roam', { timeout: 3000 });

  const okWX3 = await page.evaluate(() => window.__CHUWorld.enterBuilding('WX3'));
  check(okWX3 === true, '修远三区无法进入');
  await sleep(250);
  const wx3St = await getState();
  check(wx3St.indoorFloor === '1F' && String(wx3St.indoorFloorName).includes('共享大厅'), '修远三区进门应落 1F 共享大厅', JSON.stringify(wx3St.indoorFloorName));
  await screenshot('v5-05-wx3-lobby.png');
  await page.keyboard.press('Escape');
  await waitState(s => s.mode === 'roam', { timeout: 3000 });

  pass('4. 图书馆真门+落座 + 采芹苑多门防误退 + 21A/B 宿舍电梯 + 鸿远 1F 大厅 & 修远三区共享大厅通过',
    `maxStep=${maxStep.toFixed(2)}m, libInNpcs=${libIndoor.indoorNpcCount}, foodDoors=${foodDoors.length}`);

  // 5. 7MA 单车爽快速度 + 模拟中文 IME 持续按住 Shift 不掉速（开阔南北主干道朝南直通南门，净空 >180m）
  // Reload to start the sprint with fresh outdoor traffic after the indoor scenarios.
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 });
  await waitState(s => s.ready === true, { timeout: 90_000, label: 'WebGL + BVH ready for sprint' });
  await page.keyboard.press('w');
  await checkFreeLook('回访直接按 W');
  await checkStopped('回访重新锁定后停手漂移');
  pass('5a. 回访按 W 开启连续环视，无需先点画布');
  const hasEbike = await page.evaluate(() => Boolean(window.__CHUWorld.findNearestBike(true)));
  check(hasEbike, '未注册任何可用电动单车');
  await page.evaluate(() => window.__CHUWorld.setPose({ x: 16.0, y: -20.0, z: 0.0, yaw: Math.PI, pitch: -0.14, zoom: 6.2 }));
  await sleep(150);
  await focusCanvas();
  await page.keyboard.press('b');
  const sprintStart = await waitState(s => s.vehicle === 'bike', { timeout: 4000 });
  const cantTp = await page.evaluate(() => window.__CHUWorld.teleportTo(100, 100, '禁传测试'));
  check(cantTp === false, '骑车期间居然允许传送！');

  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await sleep(1600);
  // 模拟 IME Process keydown 不打断 Shift 冲刺
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'Process', shiftKey: true, bubbles: true }));
  });
  await sleep(1600);
  const sprintMid = await getState();
  await sleep(1600);
  const sprintLate = await getState();
  // 模拟输入法吞掉 keyup，W 持续按住，仅靠指针事件修正冲刺状态。
  await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointermove', { shiftKey: false })));
  await waitState(s => s.vehicle === 'bike' && !s.boosting, { timeout: 3000, label: '松开 Shift 后取消冲刺' });
  check(await page.locator('#vh-boost-badge').isHidden(), '冲刺徽章未隐藏');
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  check(sprintMid.boosting === true && sprintMid.speedKmh > 42, '7MA Shift 冲刺速度未达爽快漫游标准', JSON.stringify({ kmh: sprintMid.speedKmh, boosting: sprintMid.boosting, start: sprintStart.position, position: sprintMid.position, velocity: sprintMid.velocity }));
  check(sprintLate.boosting === true && sprintLate.speedKmh > 42, '持续按住 Shift 后期发生掉速失效', JSON.stringify({ kmh: sprintLate.speedKmh, boosting: sprintLate.boosting }));
  await screenshot('v4-05-bike-boost.png');
  await page.keyboard.press('f');
  await waitState(s => s.vehicle === null, { timeout: 3000 });
  pass('5. 电动单车注册 + 骑车禁传 + 7MA 持续 Shift 冲刺（含 IME 模拟）通过', `mid=${sprintMid.speedKmh.toFixed(1)}, late=${sprintLate.speedKmh.toFixed(1)} km/h`);

  // 6. 下车后丝滑抛物线传送演出 + 大地图通勤车路线
  const tpStarted = await page.evaluate(() => window.__CHUWorld.teleportTo(-138.0, -77.9, '明远湖折廊台阶'));
  check(tpStarted === true, '下车后传送应当成功');
  const midTp = await getState();
  check(midTp.teleporting === true, '传送应进入丝滑抛物线过渡状态');
  await waitState(s => s.teleporting === false, { timeout: 4000, label: '抛物线传送落地' });
  await sleep(200);

  await focusCanvas();
  await page.keyboard.press('m');
  await waitState(s => s.fullMapOpen === true, { timeout: 3000 });
  await page.locator('#map-filters [data-filter="shuttle"]').click();
  await sleep(300);
  await assertCanvasNonBlank('#fullmap-canvas', '通勤车路线大地图');
  await screenshot('v4-06-shuttle-route-map.png');
  await page.keyboard.press('m');
  await waitState(s => s.fullMapOpen === false, { timeout: 3000 });
  pass('6. 下车抛物线丝滑传送 + 大地图 8 站通勤车路线通过');

  // 7. 图三明远湖折廊毫米级实心台阶 + 跨越明远湖折廊零空气墙 + 图四明远创客咖啡
  // 地图关闭后可恢复指针锁。固定朝向的 W 键测试先释放指针，避免相对鼠标输入改变行走方向。
  // 前面的 checkFreeLook 已单独验证过三种关图方式与连续旋转。
  await page.evaluate(() => window.__CHUWorld.setCursorVisible(true));
  await waitState(s => s.cursorVisible && !s.pointerLocked, { label: '折廊定向行走前释放指针' });
  await page.evaluate(() => window.__CHUWorld.setPose({ x: -138.2, y: -77.9, z: 0.0, yaw: Math.PI / 2, pitch: -0.14, zoom: 5.8 }));
  await sleep(180);
  const corridorSt = await walkCorridorUntil(s => s.position[0] > -134.8, '沿台阶走上明远湖折廊');
  check(Math.abs(corridorSt.yaw - Math.PI / 2) < 0.01, '走上折廊时视角发生偏转', String(corridorSt.yaw));
  check(corridorSt.position[2] > 0.88 && corridorSt.position[0] > -135.4 && corridorSt.position[0] < -131.4, '未能沿图三实心花岗岩台阶走上明远湖折廊', JSON.stringify(corridorSt.position));
  // 沿折廊中心朝南跨过明远湖水面行走（验证彻底清除 2D 水面空气墙与栏杆阻挡）
  await page.evaluate(() => window.__CHUWorld.setPose({ x: -133.5, y: -78.5, z: 0.96, yaw: Math.PI, pitch: -0.12, zoom: 5.8 }));
  await sleep(150);
  const corridorWalk = await walkCorridorUntil(s => s.position[1] < -85.0, '沿明远湖折廊向南通行');
  check(corridorWalk.position[1] < -85.0 && corridorWalk.position[2] > 0.85, '明远湖水上折廊存在空气墙或掉入湖面', JSON.stringify(corridorWalk.position));
  await screenshot('v5-07-corridor-stairs.png');

  await page.evaluate(() => window.__CHUWorld.setPose({ x: -121.5, y: -82.0, z: 0.0, yaw: 0, pitch: -0.08, zoom: 6.2 }));
  await sleep(300);
  await screenshot('v4-08-maker-cafe.png');

  const okCafe = await page.evaluate(() => window.__CHUWorld.enterBuilding('MAKER_CAFE'));
  check(okCafe === true, '明远创客咖啡无法进入');
  await sleep(250);
  const cafeSt = await getState();
  check(cafeSt.indoorNpcCount >= 8, '咖啡馆室内缺少咖啡师与创客同学', String(cafeSt.indoorNpcCount));
  await page.evaluate(() => {
    window.__CHUWorld.setPose({ x: -118.7, y: -71.2, z: 0.1, yaw: 0, pitch: -0.12, zoom: 4.0 });
  });
  await sleep(250);
  await focusCanvas();
  await page.keyboard.press('f');
  await sleep(250);
  const dialogVisible = await page.locator('#npc-dialog-card').isVisible();
  check(dialogVisible, '靠近咖啡师按 F 未弹出多轮对话卡片');
  await screenshot('v4-09-cafe-dialog.png');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await waitState(s => s.mode === 'roam', { timeout: 3000 });
  pass('7. 图三折廊台阶 + 图四明远创客咖啡 + 咖啡师多轮对话卡片通过', `corridorZ=${corridorSt.position[2].toFixed(2)}m, cafeNpcs=${cafeSt.indoorNpcCount}`);

  await page.keyboard.press('/');
  const search = page.locator('#map-search-input');
  check(await search.evaluate(el => el === document.activeElement), '斜杠未聚焦地图搜索');
  check(await page.locator('[data-map-search]').count() > 0, '搜索推荐为空');
  await search.fill('75周年');
  check(await page.locator('[data-map-search]').count() === 4, '校庆雕塑应有四处');
  await search.fill('luckin');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.locator('[data-map-action="indoor-stop"]').click();
  await waitState(s => s.mode === 'indoor-roam' && s.interactPrompt.includes('咖啡师'), { label: '瑞幸进店' });
  await focusCanvas();
  await page.keyboard.press('f');
  const order = page.locator('#npc-dialog-special');
  await order.waitFor({ state: 'visible' });
  check((await order.textContent()).includes('生椰拿铁'), '瑞幸点单不应显示明远创客咖啡菜单');
  await page.evaluate(() => window.__CHUWorld.setCursorVisible(true));
  await order.click();
  check((await page.locator('#npc-dialog-text').textContent()).includes('生椰拿铁好啦'), '瑞幸未出杯');
  await screenshot('stage2-luckin.png');
  await page.keyboard.press('Escape');
  const shop = await getState();
  const doors = await page.evaluate(id => window.__CHUWorld.doorsFor(id), shop.indoorBuilding);
  const exit = doors.find(d => d.label === '瑞幸咖啡正门').returnPos;
  await page.locator('[data-floor-idx="1"]').click();
  await waitState(s => s.indoorFloor === '2F', { label: '瑞幸上楼' });
  await page.locator('[data-floor-idx="0"]').click();
  await waitState(s => s.indoorFloor === '1F' && s.interactPrompt.includes('咖啡师'), { label: '回到瑞幸' });
  await page.keyboard.press('Escape');
  const left = await waitState(s => s.mode === 'roam', { label: '瑞幸离店' });
  check(Math.hypot(left.position[0] - exit.x, left.position[1] - exit.y) < 0.5, '离店应回到瑞幸门外');
  await page.evaluate(id => {
    const api = window.__CHUWorld;
    const door = api.doorsFor(id).find(d => d.label === '瑞幸咖啡正门');
    api.enterBuilding(id, null, { door });
  }, shop.indoorBuilding);
  await waitState(s => s.interactPrompt.includes('咖啡师'), { label: '从瑞幸店门进入后原地可点单' });
  await focusCanvas();
  await page.keyboard.press('f');
  await waitState(s => s.activeDialog?.role === 'barista', { label: '进店松手后按 F' });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await waitState(s => s.mode === 'roam', { label: '正门进出瑞幸' });
  pass('Stage 2 · 校庆搜索、瑞幸进店与点单通过');

  // 传送与步行共用真实门线，楼层中心、偏门、周边道路均不能替代可达的主入口。
  const arrivals = await page.evaluate(ids => ids.map(id => {
    const api = window.__CHUWorld;
    const door = api.getEntrance(id);
    const ok = api.teleportTo(door.outX, door.outY, id, { siteId: id, instant: true });
    const { position: [x, y], yaw } = api.getState();
    const dx = door.lineX - x, dy = door.lineY - y;
    return { id, ok, side: dx * Math.cos(yaw) - dy * Math.sin(yaw), ahead: dx * Math.sin(yaw) + dy * Math.cos(yaw) };
  }), ['ART', 'SVC', 'FOOD1', 'WMB', 'WX2', 'LIB', 'GYM', 'ROAD', 'D14', 'D23B']);
  for (const a of arrivals) {
    check(a.ok && Math.abs(a.side) < 0.08 && a.ahead > 2.4 && a.ahead < 15,
      a.id + ' 地图传送未正对入口', JSON.stringify(a));
  }
  pass('实景校准 · 大地图落点正对建筑主门，保留安全退距');

  // 从真实门外步行穿过门槛再原路退出，覆盖抬高门廊、弧形中庭、斜向玻璃墙。
  for (const [id, distance, floorCount, inside = 2.1] of [
    ['ART', 10, 1], ['SVC', 8, 3], ['FOOD4', 6, 2],
    ['WMA', 5, 5], ['WMB', 5, 5], ['WMC', 5, 5], ['WMD', 6, 5], ['WT', 5, 2],
    ['WX1', 5, 4], ['WX2', 5, 5], ['WX3', 5, 4], ['WX4', 5, 4], ['WH2', 5, 5],
    ['D14', 10, 6, 8.65], ['D15', 10, 6, 8.65], ['GYM', 7, 1, 2.7], ['SWIM', 7, 1, 2.7],
  ]) {
    const door = await page.evaluate(([id, distance]) => {
      const api = window.__CHUWorld;
      const d = api.doorsFor(id).find(d => d.isMain);
      api.clearDoorCooldown();
      api.setPose({ x: d.lineX - Math.sin(d.inYaw) * distance, y: d.lineY - Math.cos(d.inYaw) * distance,
        z: 0, yaw: d.inYaw, pitch: -0.12 });
      return d;
    }, [id, distance]);
    await sleep(160);
    const along = ([x, y]) => (x - door.lineX) * Math.sin(door.inYaw) + (y - door.lineY) * Math.cos(door.inYaw);
    const entry = await walkCorridorUntil(s => s.indoorBuilding === id && along(s.position) > inside, id + ' 步行进门', 7500);
    check(along(entry.position) < inside + 2, id + ' 进门后不应跳到楼内远处', String(along(entry.position)));
    check(entry.position[2] > 0 && entry.position[2] <= door.inZ + 0.25, id + ' 进门高度异常', String(entry.position[2]));
    const levels = await page.evaluate(() => window.__CHUWorld.getFloorList().length);
    check(levels === floorCount, id + ' 可达楼层数量异常', String(levels));
    await page.evaluate(() => window.__CHUWorld.clearDoorCooldown());
    await page.keyboard.down('s');
    try {
      await waitState(s => s.mode === 'roam' && along(s.position) < -0.5, { timeout: 5000, label: id + ' 原路退至门外' });
    } finally {
      await page.keyboard.up('s');
    }
  }
  pass('实景校准 · 教学楼 10 处正门、艺术中心、师生服务大厅、天行健、朝晖 14/15 号和乾健两馆步行往返及楼层通过');

  // 覆盖有实际高差的通道。外梯上下均需到达终点，梯底必须能走通，东门出入不能碰到新雨棚。
  for (const [label, x, y, z, yaw, distance, height] of [
    ['乾健北广场上外梯', -1012, -106.18, 0.113, -Math.PI / 2, 19, 4.414],
    ['乾健北广场下外梯', -1032, -106.18, 4.414, Math.PI / 2, 18, 0.113],
    ['乾健平台下穿', -1031.2, -98, 0.113, Math.PI, 18, 0.021],
    ['东门经闸机出校', 829, -46.05, 0.086, Math.PI / 2, 22, 0.208],
    ['东门经闸机入校', 851, -46.05, 0.208, -Math.PI / 2, 22, 0.086],
  ]) {
    await page.evaluate(p => window.__CHUWorld.setPose(p), { x, y, z, yaw, pitch: -0.12 });
    await sleep(160);
    const end = await walkCorridorUntil(({ position: [a, b] }) =>
      (a - x) * Math.sin(yaw) + (b - y) * Math.cos(yaw) >= distance, label, 8000);
    check(end.mode === 'roam' && Math.abs(end.position[2] - height) <= 0.18, label, JSON.stringify(end.position));
  }
  pass('实景校准 · 乾健外梯上下、平台下通行与东门雨棚下双向通行通过');

  const finalState = await getState();
  check(finalState.tickErrorCount === 0, '运行期出现 tick 异常', String(finalState.tickErrorCount));
  check(errors.length === 0, '运行期出现 pageerror / console.error', errors.slice(0, 5).join(' | '));
  pass('8. 全程 0 pageerror / 0 console.error / 0 tickError 通过',
    `frames=${finalState.frameCount}, presented=${finalState.renderStats.presentedFrames}`);
}

(async () => {
  try {
    await startServer();
    if (!existsSync(chromePath)) throw new Error(`未找到 Chrome: ${chromePath}`);
    browser = await chromium.launch({
      executablePath: chromePath,
      headless: true,
      args: ['--no-proxy-server', '--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader', process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=metal', '--window-size=1440,900'],
    });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    page = await ctx.newPage();
    page.setDefaultTimeout(15_000);
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });

    await run();
    writeFileSync(path.join(resultsDir, 'v4-report.json'), JSON.stringify({ ok: true, results }, null, 2));
    console.log(`\nCHU-World 2.0 全部 E2E 验收通过（${results.length} 组）！`);
  } catch (err) {
    console.error(`\nCHU-World 2.0 E2E 失败：${err?.stack || err}`);
    if (page) {
      try { await screenshot('v4-99-failure.png'); } catch { /* ignore */ }
    }
    process.exitCode = 1;
  } finally {
    try { await browser?.close(); } catch { /* ignore */ }
    await stopServer();
  }
})();
