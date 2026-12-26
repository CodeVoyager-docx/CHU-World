import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';

import { decodeChunk } from '../../src/world/assetLoader.js';
import { createCampusIndex } from '../../src/world/campusIndex.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { createElevationField } from '../../src/world/elevation.js';
import { createPlayerState, stepWalk } from '../../src/physics/movement.js';
import { IndoorManager } from '../../src/world/indoorManager.js';
import { buildCampusAdditions, carveCanteenStructures } from '../../src/world/campusAdditions.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));
const manifest = JSON.parse(readFileSync(new URL('../../public/assets/manifest.json', import.meta.url), 'utf8'));

function loadGeoSpecs(ids) {
  const wanted = new Set(ids);
  const out = new Map();
  let prevLast = -1;
  for (const ch of manifest.geo) {
    const first = prevLast + 1;
    const last = ch.last;
    prevLast = last;
    let hit = false;
    for (let i = first; i <= last; i++) if (wanted.has(i)) { hit = true; break; }
    if (!hit) continue;
    const bytes = new Uint8Array(gunzipSync(readFileSync(new URL(`../../public/assets/${ch.file}`, import.meta.url))));
    let cur = first;
    decodeChunk(bytes, meta.items, first, last, (spec, xyz, col, ind) => {
      if (wanted.has(cur)) out.set(cur, { spec, xyz, col, ind });
      cur++;
    });
  }
  return out;
}

function worldVert(spec, xyz, idx, ti = 0) {
  const c = spec.c || [0, 0, 0];
  const t = spec.t?.[ti] || [0, 0, 0, 0, 1, 1, 1];
  const ang = Number(t[3]) || 0;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const sx = t[4] ?? 1, sy = t[5] ?? 1, sz = t[6] ?? 1;
  const px = (t[0] ?? 0) + c[0] * sx * cs - c[1] * sy * sn;
  const py = (t[1] ?? 0) + c[0] * sx * sn + c[1] * sy * cs;
  const pz = (t[2] ?? 0) + c[2] * sz;
  const lx = xyz[idx * 3], ly = xyz[idx * 3 + 1], lz = xyz[idx * 3 + 2];
  return [sx * cs * lx - sy * sn * ly + px, sx * sn * lx + sy * cs * ly + py, sz * lz + pz];
}

function specMatrix(spec, ti = 0) {
  const c = spec.c || [0, 0, 0];
  const t = spec.t?.[ti] || [0, 0, 0, 0, 1, 1, 1];
  const ang = Number(t[3]) || 0;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const sx = t[4] ?? 1, sy = t[5] ?? 1, sz = t[6] ?? 1;
  const x = (t[0] ?? 0) + c[0] * sx * cs - c[1] * sy * sn;
  const y = (t[1] ?? 0) + c[0] * sx * sn + c[1] * sy * cs;
  const z = (t[2] ?? 0) + c[2] * sz;
  return new THREE.Matrix4().set(sx * cs, -sy * sn, 0, x, sx * sn, sy * cs, 0, y, 0, 0, sz, z, 0, 0, 0, 1);
}

// 一次性解码第二轮全部目标真实资产网格（树蕙园[211]/[1076]、天行健[412]/[425]、21A宿舍标准层[180]）
const realSpecs = loadGeoSpecs([180, 211, 412, 425, 1076]);

describe('Round 9 Stage 2 · #4 北门 23 号公寓共享门厅自动切人称与门口草丛去空气墙', () => {
  it('跨入 23 号公寓共享门厅 [209] 东侧玻璃大门触发自动进楼，门厅内保持室内态，走出大门外自动切回室外', () => {
    const idx = createCampusIndex(meta.data);
    const col = createCollisionWorld(meta.data);
    const indoor = new IndoorManager(null, idx, col);

    // 站在大门正外面向西（-X）走入玻璃门线 x=591.85, y=350.90 -> 触发自动进入 D23A/D23B
    const entered = indoor.checkAutoEnter({ x: 591.95, y: 350.9, z: 0.31, vx: -2.0, vy: 0, heading: -Math.PI / 2 }, 2.0);
    expect(entered).not.toBeNull();
    expect(['D23A', 'D23B']).toContain(entered.siteId);

    // 共享门厅 [209] 内部任意点均识别为室内，绝不误判退出
    const insideLobby = indoor.findEnterableSiteContaining(586.5, 350.9, 0.31);
    expect(insideLobby).not.toBeNull();
    expect(['D23A', 'D23B']).toContain(insideLobby.id);
    expect(indoor.checkAutoExit({ x: 586.5, y: 350.9, z: 0.31 }, insideLobby)).toBe(false);

    // 走出东侧玻璃门外（x=592.6 > 591.85 + 0.36）立刻触发自动退出回第三人称
    expect(indoor.checkAutoExit({ x: 592.6, y: 350.9, z: 0.31 }, insideLobby)).toBe(true);
  });

  it('stepWalk 步行自动跳过灌丛 layer=bush 圆形空气墙，同时 NPC 避障仍尊重灌丛障碍', () => {
    const col = createCollisionWorld(meta.data);
    const elev = createElevationField(meta.data);
    col.setObstacle('bush-d23-test', 604.9, 359.85, 0.32, true, 'bush');

    // NPC/默认 resolvePoint 仍避开灌丛
    const npcRes = col.resolvePoint(604.9, 359.5, 0.35, [], 0.3, { useBvh: false });
    expect(npcRes.obstacleHit).toBe(true);

    // 玩家步行通过门口灌丛旁完全顺畅无空气墙阻挡
    const p = createPlayerState(604.9, 358.8, 0.3, 0);
    for (let i = 0; i < 15; i++) {
      stepWalk(p, { forward: 1, strafe: 0, run: false, yaw: 0 }, 0.05, col, elev);
    }
    expect(p.y).toBeGreaterThan(360.2);
  });
});

describe('Round 9 Stage 2 · #5 树蕙园外部楼梯口清除树池花坛与银杏树', () => {
  it('carveCanteenStructures 彻底删除 [1076] 楼梯口挡路花坛（x∈[475.5,482.2], y∈[38,42]），保留林下其余环凳', () => {
    const s1076 = realSpecs.get(1076);
    const r = carveCanteenStructures(s1076.spec, s1076.xyz, s1076.col, s1076.ind);
    expect(r.modified).toBe(true);
    expect(r.removed).toBeGreaterThan(900);

    let remainInStairFoot = 0;
    let remainElsewhere = 0;
    for (let i = 0; i + 2 < r.ind.length; i += 3) {
      const a = r.ind[i], b = r.ind[i + 1], c = r.ind[i + 2];
      if (a === b || b === c || a === c) continue;
      const p0 = worldVert(s1076.spec, r.xyz, a);
      const p1 = worldVert(s1076.spec, r.xyz, b);
      const p2 = worldVert(s1076.spec, r.xyz, c);
      const mx = (p0[0] + p1[0] + p2[0]) / 3;
      const my = (p0[1] + p1[1] + p2[1]) / 3;
      if (mx >= 475.5 && mx <= 482.2 && my >= 38.0 && my <= 42.0) remainInStairFoot++;
      else remainElsewhere++;
    }
    expect(remainInStairFoot).toBe(0);
    expect(remainElsewhere).toBeGreaterThan(500);
  });
});

describe('Round 9 Stage 2 · #6 树蕙园红框掏空、两侧立柱贯通、上半补实与金色招牌上移', () => {
  it('仅切除红框内悬吊中墙（x∈[473.64,481.60], z∈[5.50,9.20]），两侧立柱 0~13.7m 完整贯通，金字上移至 z∈[10.2,11.8]', () => {
    const s211 = realSpecs.get(211);
    const r211 = carveCanteenStructures(s211.spec, s211.xyz, s211.col, s211.ind);
    expect(r211.modified).toBe(true);

    let redBoxBlockingTris = 0;
    let leftPillarFullHeight = 0;
    let rightPillarFullHeight = 0;
    let goldMinZ = Infinity, goldMaxZ = -Infinity, goldTris = 0;

    for (let i = 0; i + 2 < r211.ind.length; i += 3) {
      const a = r211.ind[i], b = r211.ind[i + 1], c = r211.ind[i + 2];
      if (a === b || b === c || a === c) continue;
      const p0 = worldVert(s211.spec, r211.xyz, a);
      const p1 = worldVert(s211.spec, r211.xyz, b);
      const p2 = worldVert(s211.spec, r211.xyz, c);
      const x0 = Math.min(p0[0], p1[0], p2[0]), x1 = Math.max(p0[0], p1[0], p2[0]);
      const y0 = Math.min(p0[1], p1[1], p2[1]), y1 = Math.max(p0[1], p1[1], p2[1]);
      const z0 = Math.min(p0[2], p1[2], p2[2]), z1 = Math.max(p0[2], p1[2], p2[2]);
      const cr = r211.colors[a * 4], cg = r211.colors[a * 4 + 1], cb = r211.colors[a * 4 + 2];

      if (cr === 230 && cg === 187 && cb === 105 && x0 >= 474.5 && x1 <= 480.5 && y0 >= 46.4 && y1 <= 46.8) {
        goldTris++;
        goldMinZ = Math.min(goldMinZ, z0);
        goldMaxZ = Math.max(goldMaxZ, z1);
        continue;
      }
      if (y1 >= 46.50 && y0 <= 47.46) {
        // 红框中段净空区（x∈[473.8, 481.4], z∈[5.6, 9.15]）必须零残留遮挡面
        if (x1 > 473.80 && x0 < 481.40 && z1 > 5.60 && z0 < 9.15) {
          redBoxBlockingTris++;
        }
        // 左右两侧实体立柱必须从底直通顶部（z0 < 1.0 && z1 > 13.0）
        if (x0 >= 472.0 && x1 <= 473.70 && z0 < 1.0 && z1 > 13.0) leftPillarFullHeight++;
        if (x0 >= 481.55 && x1 <= 483.60 && z0 < 1.0 && z1 > 13.0) rightPillarFullHeight++;
      }
    }

    expect(redBoxBlockingTris).toBe(0);
    expect(leftPillarFullHeight).toBeGreaterThanOrEqual(4);
    expect(rightPillarFullHeight).toBeGreaterThanOrEqual(4);
    expect(goldTris).toBeGreaterThan(2000);
    expect(goldMinZ).toBeGreaterThan(10.0);
    expect(goldMaxZ).toBeLessThan(12.2);

    // 校验程序化补齐的上半部两道封实槽墙存在
    const scene = new THREE.Scene();
    buildCampusAdditions({ scene }, null, null);
    expect(scene.getObjectByName('树蕙园 · 上半部下槽封实墙')).toBeTruthy();
    expect(scene.getObjectByName('树蕙园 · 上半部上槽封实墙')).toBeTruthy();
  });
});

describe('Round 9 Stage 2 · #7 天行健二楼外沿残留悬空顶灯与灰格栅龙骨彻底清零', () => {
  it('[425] 斜面外 z>=4.2 零残留顶灯与灰格栅且室内顶灯完好；[412] 棕檐外零残留圆形小顶灯', () => {
    const s425 = realSpecs.get(425);
    const r425 = carveCanteenStructures(s425.spec, s425.xyz, s425.col, s425.ind);
    expect(r425.modified).toBe(true);

    let outCeilTris = 0;
    let inCeilTris = 0;
    for (let i = 0; i + 2 < r425.ind.length; i += 3) {
      const a = r425.ind[i], b = r425.ind[i + 1], c = r425.ind[i + 2];
      if (a === b || b === c || a === c) continue;
      const ps = [a, b, c].map(k => worldVert(s425.spec, r425.xyz, k));
      const minZ = Math.min(ps[0][2], ps[1][2], ps[2][2]);
      if (minZ < 4.25) continue;
      const dMin = Math.min(...ps.map(p => 0.462189 * p[0] + 0.886766 * p[1] - 534.80));
      if (dMin < -0.05) outCeilTris++;
      else inCeilTris++;
    }
    expect(outCeilTris).toBe(0);
    expect(inCeilTris).toBeGreaterThan(50);

    const s412 = realSpecs.get(412);
    const r412 = carveCanteenStructures(s412.spec, s412.xyz, s412.col, s412.ind);
    let outRoundDiscs = 0;
    for (let i = 0; i + 2 < r412.ind.length; i += 3) {
      const a = r412.ind[i], b = r412.ind[i + 1], c = r412.ind[i + 2];
      if (a === b || b === c || a === c) continue;
      if (r412.colors[a * 4] !== 232 || r412.colors[a * 4 + 1] !== 230 || r412.colors[a * 4 + 2] !== 223) continue;
      const ps = [a, b, c].map(k => worldVert(s412.spec, r412.xyz, k));
      const minZ = Math.min(ps[0][2], ps[1][2], ps[2][2]);
      const maxZ = Math.max(ps[0][2], ps[1][2], ps[2][2]);
      const mx = (ps[0][0] + ps[1][0] + ps[2][0]) / 3;
      const my = (ps[0][1] + ps[1][1] + ps[2][1]) / 3;
      if (minZ >= 4.95 && maxZ <= 5.08 && 0.462189 * mx + 0.886766 * my < 534.78) outRoundDiscs++;
    }
    expect(outRoundDiscs).toBe(0);
  });
});

describe('Round 9 Stage 2 · #10 宿舍楼梯围栏防穿模实体护栏与侧向防坠', () => {
  it('宿舍楼层 [180] 送入 BvhWorldCollider 后自动合成楼梯扶手实体 guardBvh，阻挡胶囊穿透楼梯栏杆', () => {
    const s180 = realSpecs.get(180);
    const bvh = new BvhWorldCollider();
    bvh.addSpecMesh(s180.spec, s180.xyz, s180.ind, [specMatrix(s180.spec, 0)], s180.col);
    bvh.build();

    expect(bvh.guardBvh).not.toBeNull();
    // 从 [180] 找到一条真实楼梯金属扶手 rgb(123,131,133) 中点，测试胶囊贴靠其下方站位必被 guardBvh 拦截推离
    let sampleRail = null;
    const limit = s180.spec.cuts[3];
    for (let i = 0; i + 2 < limit; i += 3) {
      const a = s180.ind[i], b = s180.ind[i + 1];
      if (s180.col[a * 4] === 123 && s180.col[a * 4 + 1] === 131 && s180.col[a * 4 + 2] === 133) {
        const p0 = worldVert(s180.spec, s180.xyz, a, 0);
        const p1 = worldVert(s180.spec, s180.xyz, b, 0);
        if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 0.3) {
          sampleRail = { x: (p0[0] + p1[0]) * 0.5, y: (p0[1] + p1[1]) * 0.5, z: (p0[2] + p1[2]) * 0.5 };
          break;
        }
      }
    }
    expect(sampleRail).not.toBeNull();
    // 玩家双脚位于扶手下方 0.85m 处（正常站于梯级）撞向栏杆，必须触发 hit 拦截！
    const res = bvh.resolveCapsule(sampleRail.x, sampleRail.y, sampleRail.z - 0.85, 0.45, 1.65, { indoor: true });
    expect(res.hit).toBe(true);
    bvh.dispose();
  });

  it('stepWalk 在楼梯中段（z > floorZ + 1.2）侧向踏入低层梯段（落差 > 0.68m）时自动阻拦防跌落，正常逐级下楼仍顺畅', () => {
    const col = createCollisionWorld(meta.data);
    const elev = createElevationField(meta.data);
    // 模拟楼梯：x<=0 为上跑（z=4.90m），x>0.1 为下跑（z=3.70m，落差 1.20m，且处于 floorZ=3.27 之上）
    const pDrop = createPlayerState(-0.02, 0, 4.90, Math.PI / 2);
    stepWalk(pDrop, { forward: 1, strafe: 0, run: false, yaw: Math.PI / 2 }, 0.05, col, elev, {
      floorZ: 3.27,
      indoorFloorSampler: (x) => (x <= 0.05 ? 4.90 : 3.70),
    });
    expect(pDrop.x).toBeLessThanOrEqual(0.05);
    expect(pDrop.z).toBeCloseTo(4.90, 2);

    // 正常逐级下楼（每次落差 0.22m < 0.68m）顺畅通行
    const pDown = createPlayerState(-0.02, 0, 4.90, Math.PI / 2);
    stepWalk(pDown, { forward: 1, strafe: 0, run: false, yaw: Math.PI / 2 }, 0.05, col, elev, {
      floorZ: 3.27,
      indoorFloorSampler: (x) => (x <= 0.05 ? 4.90 : 4.68),
    });
    expect(pDown.x).toBeGreaterThan(0.05);
    expect(pDown.z).toBeCloseTo(4.68, 2);
  });
});
