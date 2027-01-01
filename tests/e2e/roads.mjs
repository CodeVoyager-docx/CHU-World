#!/usr/bin/env node
// npm run test:roads，添加 -- --dense 以 10 cm 间距复查路缘、桥下与窄门。
// 从本机 Vite 测试实例读取已加载的 BVH，不给发布版添加调试接口。
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const executablePath = [
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium', '/usr/bin/google-chrome',
].find(p => p && existsSync(p));
const server = await createServer({
  configFile: false, logLevel: 'error', server: { host: '127.0.0.1', hmr: false, watch: null },
  plugins: [{
    name: 'street-test', enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/src/main.js')) {
        return code + '\nwindow.testStreets = () => ({ renderer, collision, elevation, npcManager });';
      }
    },
  }],
});

let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath, headless: true,
    args: ['--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 850, height: 510 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__CHUWorld?.getState().ready, null, { timeout: 120000 });
  // 规划只依赖固定三角网和原始实例，不能取决于动态 NPC、车流或加载次序。
  const file = new URL('../../src/world/architecture/streetPlacements.json', import.meta.url);
  const { placements, failed, unresolved } = await page.evaluate(async () => {
    const { renderer, collision } = window.testStreets();
    const { planStreetPlacements } = await import('/scripts/plan-street-placements.mjs');
    return planStreetPlacements(renderer.meta, collision, renderer.bvhCollider, renderer._excludedBikes);
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(failed, [], '设施缺少安全落点');
  assert.deepEqual(unresolved, [], '单车缺少安全落点');
  console.log('检查设施与单车落点', Object.values(placements).flat().length);
  if (process.argv.includes('--write-placements')) {
    assert.ok(Object.keys(placements).length, '没有生成实例');
    const lines = Object.entries(placements).map(([name, rows]) => {
      const body = rows.map(row => JSON.stringify(row)).join(',\n    ');
      return '  ' + JSON.stringify(name) + ': [\n    ' + body + '\n  ]';
    });
    writeFileSync(file, '{\n' + lines.join(',\n') + '\n}\n');
    console.log('已更新设施坐标，请重新运行 npm run test:roads');
  } else {
    assert.deepEqual(placements, JSON.parse(readFileSync(file, 'utf8')),
      '设施落点与路面不同步，请运行 npm run test:roads -- --write-placements');
    await checkRoads(page, errors);
  }
} finally {
  await browser?.close();
  await server.close();
}

async function checkRoads(page, errors) {
  const spacing = process.argv.includes('--dense') ? .1 : .4;
  const result = await page.evaluate(async step => {
    const { renderer, collision, elevation, npcManager } = window.testStreets();
    const bvh = renderer.bvhCollider;
    const { streetLinks } = await import('/src/world/architecture/streetLayout.js');
    const { resolveCircleVsObb } = await import('/src/physics/collision.js');
    const { createPlayerState, stepWalk, createBikeState, stepBike, PHYSICS } = await import('/src/physics/movement.js');
    const radius = PHYSICS.PLAYER_RADIUS + .02;
    const height = PHYSICS.STAND_HEIGHT + .04;
    // 活动设施按全部开启检查。暂时经过的行人、校车不算静态阻挡。
    const stationary = [...collision.obstacles.values()].filter(o =>
      ['prop', 'bush', 'bike', 'car', 'building', 'activity'].includes(o.layer) && !o.id.startsWith('car-npc'));
    const stats = { routes: streetLinks.length, samples: 0, meters: 0, trips: 0, frames: 0, wallChecks: 0, rides: 0 };
    const failures = [];
    function fail(id, x, y, why) {
      if (failures.length < 20) failures.push({ id, x: +x.toFixed(3), y: +y.toFixed(3), why });
    }

    function checkStrip({ id, width, points }) {
      const side = Math.min(.58, width / 2 - radius - .04);
      for (let i = 1; i < points.length; i++) {
        const [a, b] = points[i - 1], [u, v] = points[i];
        const dx = u - a, dy = v - b, len = Math.hypot(dx, dy);
        if (len < .01) continue;
        const count = Math.ceil(len / step);
        const near = stationary.filter(o => o.x > Math.min(a, u) - 12 && o.x < Math.max(a, u) + 12 &&
          o.y > Math.min(b, v) - 12 && o.y < Math.max(b, v) + 12);
        stats.meters += len;
        for (let j = 0; j <= count; j++) for (const offset of [0, -side, side]) {
          const x = a + dx * j / count - offset * dy / len;
          const y = b + dy * j / count + offset * dx / len;
          const floor = bvh.sampleWalkableFloor(x, y, .14, { maxStepUp: .3, maxStepDown: .6 });
          stats.samples++;
          // 底土约 2 cm，最低的旧铺装约 8.6 cm，门口已有台阶最高约 38 cm。
          if (!(floor > .054 && floor < .41)) { fail(id, x, y, '铺装高度 ' + floor); continue; }
          const p = bvh.resolveCapsule(x, y, floor, radius, height, { indoor: false });
          if (Math.hypot(p.x - x, p.y - y) > .025 || !bvh.hasHeadroom(x, y, floor, height) ||
              !collision.isSafe(x, y, radius, { ignoreObstacles: true })) fail(id, x, y, '墙体或净空');
          const item = near.find(o => o.kind === 'obb' ? resolveCircleVsObb(x, y, radius, o) :
            Math.hypot(o.x - x, o.y - y) < radius + o.radius);
          if (item) fail(id, x, y, item.id);
        }
      }
    }

    function follow(id, points) {
      const [x, y] = points[0], p = createPlayerState(x, y, elevation.sample(x, y, .15));
      const dt = 1 / 30;
      for (let i = 1; i < points.length; i++) {
        const [u, v] = points[i], [a, b] = points[i - 1];
        const limit = Math.ceil((Math.hypot(u - a, v - b) / 3.4 + 1.4) / dt);
        for (let frame = 0; frame <= limit; frame++) {
          const dx = u - p.x, dy = v - p.y, d = Math.hypot(dx, dy);
          if (d < .32) break;
          if (frame === limit) return fail(id, p.x, p.y, '受阻');
          const z = p.z;
          stepWalk(p, { yaw: Math.atan2(dx, dy), forward: Math.min(1, d / 1.7), run: d > 6 },
            dt, collision, elevation, { ignoreActors: true });
          stats.frames++;
          if (!(p.z > .054 && p.z < .5) || Math.abs(p.z - z) > .35 || p.collisionHit) {
            return fail(id, p.x, p.y, '连续移动碰撞或异常高差 ' + p.z);
          }
          if (frame % 4 === 0) {
            const z0 = bvh.sampleWalkableFloor(p.x, p.y, p.z, { maxStepUp: .3, maxStepDown: .45 });
            if (z0 - p.z > .055) return fail(id, p.x, p.y, '脚部穿入铺装');
          }
        }
      }
      stats.trips++;
    }

    for (const route of streetLinks) {
      checkStrip(route);
      follow(route.id, route.points);
      follow(route.id, route.points.slice().reverse());
    }

    // 二维中心线与上层投影交叉的六处位置。桥面保留实碰撞，桥下两向均可走。
    const underpasses = [
      [393548956, 414.253, 343.338, 419.357, 332.478],
      [1202005680, -517.003, -149.509, -529.003, -149.441],
      [1202005680, -476.004, -149.742, -488.004, -149.674],
      [1202682506, 99.023, -131.699, 89.409, -138.879],
      [1210176227, 690.001, -119.086, 678.002, -119.22],
      [1210176227, 736.995, -118.558, 724.996, -118.692],
    ];
    for (const [id, x, y, u, v] of underpasses) {
      const points = [[x, y], [u, v]];
      checkStrip({ id, points, width: 3 });
      follow(id, points);
      follow(id, points.slice().reverse());
    }
    stats.underpasses = underpasses.length;

    // 从道路正对无门外墙加速，逐帧验证角色中心和车头均未越过墙面。
    const walls = [
      ['D03', -630, 155, 142.02], ['D06', -377, 159, 148.32], ['D09', 381, 123, 115.98],
      ['D14', 659, 71, 83.24], ['D15', 655, 71, 59.08], ['D18', -1050, 118, 124.05],
      ['D23A', 550, 312, 317.035],
    ];
    for (const [id, x, y, wallY] of walls) for (const ride of [false, true]) {
      const sign = Math.sign(wallY - y), yaw = sign > 0 ? 0 : Math.PI;
      const p = (ride ? createBikeState : createPlayerState)(x, y, elevation.sample(x, y, .15), yaw);
      const input = { yaw, forward: 1, run: true, isEbike: true };
      if (ride) p.speed = 14;
      for (let j = 0; j < 70; j++) {
        if (ride) stepBike(p, input, 1 / 20, collision, elevation);
        else stepWalk(p, input, 1 / 20, collision, elevation, { ignoreActors: true });
        if (!(sign * (wallY - p.y) > (ride ? .5 : .15))) {
          fail(id, p.x, p.y, ride ? '车头越墙' : '人物越墙');
          break;
        }
      }
      stats.wallChecks++;
    }

    // 单车必须能通过两馆石墩之间、宿舍连廊和 1951 斜桥下方。
    for (const [x, y, u, v] of [[-1034.5, -87, -1034.5, -113], [-1123, 101.4, -1130, 101.4],
      [411, 350.26, 421.59, 327.72], [619, 70.94, 664, 71]]) {
      const yaw = Math.atan2(u - x, v - y);
      const p = createBikeState(x, y, elevation.sample(x, y, .15), yaw);
      for (let i = 0; i < 240 && Math.hypot(p.x - u, p.y - v) > .65; i++) {
        stepBike(p, { forward: 1, run: true }, 1 / 30, collision, elevation);
        if (!(p.z > -.03 && p.z < .7)) { fail('bike', p.x, p.y, '骑行高度'); break; }
      }
      if (Math.hypot(p.x - u, p.y - v) > .65) fail('bike', x, y, '骑行受阻');
      stats.rides++;
    }
    // 直接从已加载的环道模型取样，独立检查路网、两侧路肩和换时段后的出生点。
    const graph = npcManager.walkGraph;
    if (!(elevation.trackHeight(278, 198) > 2) || elevation.trackHeight(354, 306) != null) {
      fail('track', 278, 198, '护坡或内场参考点变化');
    }
    stats.walkEdges = graph.edges.length;
    // 不仅验证玩家能走通，校准路段也要接到宿舍区所在的步行图。
    const connected = new Set([graph.findNearestEdge(-559, 120).a]);
    for (const id of connected) for (const i of graph.nodes[id].edges) {
      const { a, b } = graph.edges[i];
      connected.add(a);
      connected.add(b);
    }
    const nodes = [...connected].map(id => graph.nodes[id]);
    for (const { id, points } of streetLinks) {
      const linked = points.some(([x, y]) => nodes.some(n =>
        (n.x - x) ** 2 + (n.y - y) ** 2 <= graph.mergeRadius ** 2));
      if (!linked) fail(id, ...points[0], '未接入步行图');
    }
    for (const e of graph.edges) {
      if (Math.max(e.ay, e.by) < 175 || Math.min(e.ax, e.bx) > 415 || Math.max(e.ax, e.bx) < -728) continue;
      const n = Math.ceil(e.len / step);
      const offsets = [0, graph.walkOffset(e, e.b, -.61), -graph.walkOffset(e, e.a, -.61)];
      for (const offset of offsets) for (let k = 0; k <= n; k++) {
        const x = e.ax + e.dx * e.len * k / n - e.dy * offset;
        const y = e.ay + e.dy * e.len * k / n + e.dx * offset;
        if (elevation.trackHeight(x, y) != null) {
          fail(e.id, x, y, '步行路线进入高环');
          break;
        }
      }
    }
    stats.pedestrianChecks = 0;
    for (const clockMinutes of [null, 540, 1050, 1240]) {
      if (clockMinutes != null) npcManager.setContext({ clockMinutes });
      for (const npc of npcManager.npcs) {
        if (npc.behavior === 'cycle' || npc.behavior === 'drive_car') continue;
        const z = elevation.trackHeight(npc.x, npc.y);
        if (z != null && npc.z <= z + .65) fail(npc.role, npc.x, npc.y, '行人进入高环');
        stats.pedestrianChecks++;
      }
    }
    return { stats, failures };
  }, spacing);
  console.log(result.stats);
  assert.deepEqual(errors, []);
  assert.deepEqual(result.failures, []);
}
