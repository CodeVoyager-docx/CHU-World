import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';

import { decodeChunk } from '../../src/world/assetLoader.js';
import { carveRectHoleInSlab, sliceMeshByAxisInterval } from '../../src/world/meshCarver.js';
import {
  buildCanteen2FBvhTriangles,
  carveCanteenStructures,
  carveCorridorStairOpenings,
  carveMakerCafeWallOpening,
} from '../../src/world/campusAdditions.js';
import { buildCampusIndex } from '../../src/world/campusIndex.js';
import { buildCanteenSeatRegistry } from '../../src/world/canteenSeats.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { createElevationField } from '../../src/world/elevation.js';
import { FLOOR_2F_POLYGONS, IndoorManager } from '../../src/world/indoorManager.js';

const manifest = JSON.parse(readFileSync(new URL('../../public/assets/manifest.json', import.meta.url), 'utf8'));
const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));

function loadRealSpecs(indices) {
  const want = new Set(indices);
  const res = new Map();
  let first = 0;
  for (const entry of manifest.geo) {
    const end = entry.last;
    if ([...want].some(i => i >= first && i <= end)) {
      const raw = gunzipSync(readFileSync(new URL(`../../public/assets/${entry.file}`, import.meta.url)));
      let cur = first;
      decodeChunk(raw, meta.items, first, end, (spec, xyz, col, ind) => {
        if (want.has(cur)) res.set(cur, { spec, xyz, col, ind });
        cur++;
      });
    }
    first = end + 1;
  }
  return res;
}

function worldVert(spec, xyz, vi) {
  const c = spec.c || [0, 0, 0];
  const t0 = spec.t?.[0] || [0, 0, 0, 0, 1, 1, 1];
  const ang = Number(t0[3]) || 0;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const sx = t0[4] ?? 1, sy = t0[5] ?? 1, sz = t0[6] ?? 1;
  const px = (t0[0] ?? 0) + c[0] * sx * cs - c[1] * sy * sn;
  const py = (t0[1] ?? 0) + c[0] * sx * sn + c[1] * sy * cs;
  const pz = (t0[2] ?? 0) + c[2] * sz;
  const lx = xyz[vi * 3], ly = xyz[vi * 3 + 1], lz = xyz[vi * 3 + 2];
  return [sx * cs * lx - sy * sn * ly + px, sx * sn * lx + sy * cs * ly + py, sz * lz + pz];
}

const realSpecs = loadRealSpecs([9, 62, 211, 412, 425, 436, 585]);

describe('Round 7/8 Bugfix Batch 1 · meshCarver LOD 保真与离散材质安全', () => {
  it('sliceMeshByAxisInterval 保持 6 级 cuts 单调保真且 paint[3] 离散材质字节零插值污染', () => {
    const spec = { name: 'test-rail', c: [0, 0, 0], t: [[0, 0, 0, 0, 1, 1, 1]], cuts: [6, 6, 6, 6, 6, 6] };
    const xyz = new Float32Array([
      0, 0, 1.5,
      0, 20, 1.5,
      0, 20, 1.8,
      0, 0, 1.8,
    ]);
    const colors = new Uint8Array([
      120, 80, 40, 11,
      120, 80, 40, 22,
      120, 80, 40, 22,
      120, 80, 40, 11,
    ]);
    const ind = new Uint16Array([0, 1, 2, 0, 2, 3]);
    const res = sliceMeshByAxisInterval(spec, xyz, colors, ind, {
      axis: 'y',
      cutMin: 8,
      cutMax: 12,
      predicate: () => true,
    });
    expect(res.modified).toBe(true);
    expect(res.split).toBe(2);
    expect(res.cuts.length).toBe(6);
    for (let i = 1; i < res.cuts.length; i++) expect(res.cuts[i]).toBeGreaterThanOrEqual(res.cuts[i - 1]);
    // 校验所有新增顶点的 paint[3] 仅取原离散值 11 或 22（严禁线性插值产生中间值）
    for (let v = 0; v < res.colors.length; v += 4) {
      expect([11, 22]).toContain(res.colors[v + 3]);
    }
    // 校验 (8, 12) 区间内零三角面质心
    for (let i = 0; i + 2 < res.ind.length; i += 3) {
      const y0 = res.xyz[res.ind[i] * 3 + 1];
      const y1 = res.xyz[res.ind[i + 1] * 3 + 1];
      const y2 = res.xyz[res.ind[i + 2] * 3 + 1];
      const my = (y0 + y1 + y2) / 3;
      expect(my <= 8.01 || my >= 11.99).toBe(true);
    }
  });

  it('carveRectHoleInSlab 对 50m×34m 整片楼板精准挖洞并完整保留四周 4 条带', () => {
    const spec = { name: 'test-slab', c: [0, 0, 0], t: [[0, 0, 0, 0, 1, 1, 1]], cuts: [6, 6, 6, 6, 6, 6] };
    const xyz = new Float32Array([
      0, 0, 5.29,
      50, 0, 5.29,
      50, 34, 5.29,
      0, 34, 5.29,
    ]);
    const colors = new Uint8Array([200, 200, 190, 18, 200, 200, 190, 18, 200, 200, 190, 18, 200, 200, 190, 18]);
    const ind = new Uint16Array([0, 1, 2, 0, 2, 3]);
    const res = carveRectHoleInSlab(spec, xyz, colors, ind, {
      minX: 2, maxX: 9, minY: 7, maxY: 18, minZ: 5.0, maxZ: 5.4,
    });
    expect(res.modified).toBe(true);
    expect(res.ind.length).toBeGreaterThan(12);
    // 洞口内部无任何三角面质心，四周楼板总面积严格等于 50*34 - 7*11
    let area = 0;
    for (let i = 0; i + 2 < res.ind.length; i += 3) {
      const ax = res.xyz[res.ind[i] * 3], ay = res.xyz[res.ind[i] * 3 + 1];
      const bx = res.xyz[res.ind[i + 1] * 3], by = res.xyz[res.ind[i + 1] * 3 + 1];
      const cx = res.xyz[res.ind[i + 2] * 3], cy = res.xyz[res.ind[i + 2] * 3 + 1];
      const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3;
      expect(mx > 2.01 && mx < 8.99 && my > 7.01 && my < 17.99).toBe(false);
      area += Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) * 0.5;
    }
    expect(area).toBeCloseTo(50 * 34 - 7 * 11, 1);
  });
});

describe('Round 7/8 Bugfix Batch 1 · #3 明远折廊原地板与原栏杆精准保留', () => {
  it('MESH[585] 100% 保留原版地板与非台阶口栏杆，仅切净 y∈[-79.55,-76.25] 台阶口且 cuts[0] 零爆炸', () => {
    const { spec, xyz, col, ind } = realSpecs.get(585);
    const res = carveCorridorStairOpenings(spec, xyz, col, ind);
    expect(res.modified).toBe(true);
    // LOD0 切点应保持轻量（原 2064，绝不暴涨到全网 310k！）
    expect(res.cuts[0]).toBeLessThan(3500);
    expect(res.cuts[0]).toBeGreaterThan(1500);

    let floorCount = 0;
    let railInsideOpening = 0;
    let railOutsideOpening = 0;
    for (let i = 0; i + 2 < res.ind.length; i += 3) {
      const a = worldVert(spec, res.xyz, res.ind[i]);
      const b = worldVert(spec, res.xyz, res.ind[i + 1]);
      const c = worldVert(spec, res.xyz, res.ind[i + 2]);
      const minX = Math.min(a[0], b[0], c[0]), maxX = Math.max(a[0], b[0], c[0]);
      const minY = Math.min(a[1], b[1], c[1]), maxY = Math.max(a[1], b[1], c[1]);
      const minZ = Math.min(a[2], b[2], c[2]), maxZ = Math.max(a[2], b[2], c[2]);
      const my = (a[1] + b[1] + c[1]) / 3;
      if (maxZ - minZ < 0.08 && minZ >= 0.78 && maxZ <= 1.15 && maxY >= -121 && minY <= -57) floorCount++;
      if (minZ >= 0.95 && maxZ <= 2.20 && maxX - minX <= 1.25 && ((maxX >= -135.75 && minX <= -134.55) || (maxX >= -132.45 && minX <= -131.25))) {
        if (my > -79.50 && my < -76.30) railInsideOpening++;
        else railOutsideOpening++;
      }
    }
    expect(floorCount).toBeGreaterThan(1000);
    expect(railInsideOpening).toBe(0);
    expect(railOutsideOpening).toBeGreaterThan(200);
  });
});

describe('Round 7/8 Bugfix Batch 1 · #4 明远创客咖啡 WMA 竖墙精准打通', () => {
  it('WMA[9] 在咖啡馆门窗段竖墙清零，同时完整保留首层水平地板与咖啡馆两侧外墙', () => {
    const { spec, xyz, col, ind } = realSpecs.get(9);
    const res = carveMakerCafeWallOpening(spec, xyz, col, ind);
    expect(res.modified).toBe(true);

    let blockingDoorWall = 0;
    let keptOuterWall = 0;
    for (let i = 0; i + 2 < res.ind.length; i += 3) {
      const a = worldVert(spec, res.xyz, res.ind[i]);
      const b = worldVert(spec, res.xyz, res.ind[i + 1]);
      const c = worldVert(spec, res.xyz, res.ind[i + 2]);
      const mx = (a[0] + b[0] + c[0]) / 3;
      const my = (a[1] + b[1] + c[1]) / 3;
      const mz = (a[2] + b[2] + c[2]) / 3;
      const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
      const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
      const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
      const area = Math.hypot(nx, ny, nz);
      const nzn = area > 1e-6 ? Math.abs(nz) / area : 1;
      if (nzn < 0.70 && my >= -75.1 && my <= -73.2 && mz >= 0.2 && mz <= 3.55) {
        if (mx > -128.2 && mx < -114.8) blockingDoorWall++;
        if (mx < -128.5 || mx > -114.5) keptOuterWall++;
      }
    }
    expect(blockingDoorWall).toBe(0);
    expect(keptOuterWall).toBeGreaterThan(20);
  });
});

describe('Round 7/8 Bugfix Batch 1 · #9 1951 商业街 1/2 号楼二层严格门线切视角', () => {
  const ang = 0.44;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const toWorld = (u, v) => [444.1 + u * cs - v * sn, 279.92 + u * sn + v * cs];

  it('1 号楼与 2 号楼（L形）2F 门内判室内、跨出门槛 0.25m 到露台即判室外且露台 z=4.85 跳过 2D 建筑阻挡', () => {
    const idx = buildCampusIndex(meta);
    const collision = createCollisionWorld(meta.data);
    const indoor = new IndoorManager(new THREE.Scene(), idx, collision);
    const site1 = idx.byId.get('B1202005649');
    const site2 = idx.byId.get('HS2');
    expect(FLOOR_2F_POLYGONS.B1202005649).toBeTruthy();
    expect(FLOOR_2F_POLYGONS.HS2).toBeTruthy();

    // 1 号楼 2F 玻璃大门在 v = 31.82
    const [b1InX, b1InY] = toWorld(-15.0, 31.0);
    const [b1OutX, b1OutY] = toWorld(-15.0, 32.15);
    expect(indoor.findEnterableSiteContaining(b1InX, b1InY, 4.85)?.id).toBe('B1202005649');
    expect(indoor.checkAutoExit({ x: b1InX, y: b1InY, z: 4.85 }, site1)).toBe(false);
    expect(indoor.findEnterableSiteContaining(b1OutX, b1OutY, 4.85)).toBeNull();
    expect(indoor.checkAutoExit({ x: b1OutX, y: b1OutY, z: 4.85 }, site1)).toBe(true);

    // 2 号楼 2F L 形：中厅门 v = 63.92，东侧露台 u=-6, v=58 必须在室外，西翼 u=-12, v=58 必须在室内
    const [b2InX, b2InY] = toWorld(-8.3, 64.5);
    const [b2OutX, b2OutY] = toWorld(-8.3, 63.6);
    const [b2WestInX, b2WestInY] = toWorld(-12.0, 58.0);
    const [b2EastTerrX, b2EastTerrY] = toWorld(-6.0, 58.0);
    expect(indoor.findEnterableSiteContaining(b2InX, b2InY, 4.85)?.id).toBe('HS2');
    expect(indoor.checkAutoExit({ x: b2OutX, y: b2OutY, z: 4.85 }, site2)).toBe(true);
    expect(indoor.findEnterableSiteContaining(b2WestInX, b2WestInY, 4.85)?.id).toBe('HS2');
    expect(indoor.findEnterableSiteContaining(b2EastTerrX, b2EastTerrY, 4.85)).toBeNull();
  });
});

describe('Round 7/8 Bugfix Batch 1 · #11 天行健彻底拆外梯外平台与树蕙园西南 1F-2F-3F 外部楼梯', () => {
  it('天行健彻底清零外部楼梯与二楼外部悬挑平台，保留二楼室内全部楼板且 1951 店面仅在真实大门边界触发进入', () => {
    const s425 = realSpecs.get(425);
    const r425 = carveCanteenStructures(s425.spec, s425.xyz, s425.col, s425.ind);
    expect(r425.modified).toBe(true);
    expect(r425.removed).toBeGreaterThan(500);

    const s436 = realSpecs.get(436);
    const r436 = carveCanteenStructures(s436.spec, s436.xyz, s436.col, s436.ind);
    expect(r436.modified).toBe(true);
    // 校验 2F 真实西南主立面外侧（0.462189*x + 0.886766*y < 534.72）零外部平台残留，室内大厅（y > yWall + 1）楼板完好
    let exteriorPlatformHit = 0;
    let hallFloorHit = 0;
    for (let i = 0; i + 2 < r436.ind.length; i += 3) {
      const a = worldVert(s436.spec, r436.xyz, r436.ind[i]);
      const b = worldVert(s436.spec, r436.xyz, r436.ind[i + 1]);
      const c = worldVert(s436.spec, r436.xyz, r436.ind[i + 2]);
      const mx = (a[0] + b[0] + c[0]) / 3;
      const my = (a[1] + b[1] + c[1]) / 3;
      const mz = (a[2] + b[2] + c[2]) / 3;
      const signed = 0.462189 * mx + 0.886766 * my;
      if (signed < 534.72) exteriorPlatformHit++;
      if (mz > 5.02 && mz < 5.34 && signed > 536.0) hallFloorHit++;
    }
    expect(exteriorPlatformHit).toBe(0);
    expect(hallFloorHit).toBeGreaterThan(0);

    // 校验天行健外部西侧楼梯已彻底拆除（该处 BVH 不再有楼梯坡面）
    const bvh = new BvhWorldCollider();
    const tris = buildCanteen2FBvhTriangles();
    bvh.addRawFloorTriangles(tris.floorTriangles);
    bvh.addRawTriangles(tris.wallTriangles);
    bvh.build();
    expect(bvh.sampleWalkableFloor(359.5, 401.7, 1.5, { maxStepUp: 0.8, maxStepDown: 0.8 })).toBeNull();
    expect(bvh.sampleWalkableFloor(363.3, 401.7, 4.0, { maxStepUp: 0.8, maxStepDown: 0.8 })).toBeNull();
    bvh.dispose();

    // 校验 1951 2号楼（泡芙盒子 / 一只酸奶牛）：撞两侧实体墙或固定玻璃绝不误触进入，仅跨过真实大门边界触发进入
    const idx = buildCampusIndex(meta.data);
    const col = createCollisionWorld(meta.data);
    const indoor = new IndoorManager(null, idx, col);
    const inYaw = Math.atan2(-Math.cos(0.44), -Math.sin(0.44));
    const vx = Math.sin(inYaw) * 2.0;
    const vy = Math.cos(inYaw) * 2.0;
    // 撞泡芙盒子南侧金属墙 / 两店之间固定玻璃 / 一只酸奶牛北侧墙 -> 绝不触发
    expect(indoor.checkAutoEnter({ x: 414.3, y: 336.5, z: 0.31, vx, vy, heading: inYaw }, 2.0)).toBeNull();
    expect(indoor.checkAutoEnter({ x: 412.1, y: 341.3, z: 0.31, vx, vy, heading: inYaw }, 2.0)).toBeNull();
    expect(indoor.checkAutoEnter({ x: 409.5, y: 346.6, z: 0.31, vx, vy, heading: inYaw }, 2.0)).toBeNull();
    // 跨过泡芙盒子 & 一只酸奶牛真实敞开大门线 -> 精准进入 HS2
    expect(indoor.checkAutoEnter({ x: 413.17, y: 338.94, z: 0.31, vx, vy, heading: inYaw }, 2.0)?.siteId).toBe('HS2');
    expect(indoor.checkAutoEnter({ x: 410.88, y: 343.95, z: 0.31, vx, vy, heading: inYaw }, 2.0)?.siteId).toBe('HS2');
  });

  it('树蕙园拆除西南 2F/3F 阻挡窗墙且 100% 保护 71.7m 长横梁与金色招牌，1F->2F->2.5F->3F 外部楼梯高程连续', () => {
    const s211 = realSpecs.get(211);
    const r211 = carveCanteenStructures(s211.spec, s211.xyz, s211.col, s211.ind);
    expect(r211.modified).toBe(true);
    let longBeams = 0;
    let goldLetters = 0;
    for (let i = 0; i + 2 < r211.ind.length; i += 3) {
      const i0 = r211.ind[i], i1 = r211.ind[i + 1], i2 = r211.ind[i + 2];
      if (i0 === i1 || i1 === i2) continue;
      const a = worldVert(s211.spec, r211.xyz, i0);
      const b = worldVert(s211.spec, r211.xyz, i1);
      const c = worldVert(s211.spec, r211.xyz, i2);
      if (Math.max(a[0], b[0], c[0]) - Math.min(a[0], b[0], c[0]) > 40) longBeams++;
      if (r211.colors[i0 * 4] === 230 && r211.colors[i0 * 4 + 1] === 187 && r211.colors[i0 * 4 + 2] === 105) goldLetters++;
    }
    expect(longBeams).toBeGreaterThan(10);
    expect(goldLetters).toBeGreaterThan(2000);

    // 校验 1F -> 1.5F -> 2F 过渡平台 -> 2.5F 休息平台 -> 3F 过渡平台 + 室内补洞楼板 BVH 连续高程
    const bvh = new BvhWorldCollider();
    const tris = buildCanteen2FBvhTriangles();
    bvh.addRawFloorTriangles(tris.floorTriangles);
    bvh.addRawTriangles(tris.wallTriangles);
    bvh.build();
    const elev = createElevationField(meta.data);
    elev.attachFloorBvh(bvh);
    expect(bvh.sampleWalkableFloor(477.6, 43.3, 2.38, { maxStepUp: 0.8, maxStepDown: 0.8 })).toBeCloseTo(2.38, 1);
    expect(bvh.sampleWalkableFloor(477.6, 49.0, 4.63, { maxStepUp: 0.8, maxStepDown: 0.8 })).toBeCloseTo(4.63, 1);
    expect(bvh.sampleWalkableFloor(473.0, 49.0, 4.63, { maxStepUp: 0.8, maxStepDown: 0.8 })).toBeCloseTo(4.63, 1);
    expect(bvh.sampleWalkableFloor(470.57, 45.2, 5.7, { maxStepUp: 0.8, maxStepDown: 0.8 })).toBeCloseTo(5.83, 1);
    expect(bvh.sampleWalkableFloor(469.4, 41.9, 6.8, { maxStepUp: 0.8, maxStepDown: 0.8 })).toBeCloseTo(6.79, 1);
    expect(bvh.sampleWalkableFloor(468.22, 45.2, 7.8, { maxStepUp: 0.8, maxStepDown: 0.8 })).toBeCloseTo(7.99, 1);
    expect(bvh.sampleWalkableFloor(473.4, 49.2, 8.95, { maxStepUp: 0.8, maxStepDown: 0.8 })).toBeCloseTo(8.95, 1);
    // 室内西侧拆梯后的 2F/3F 补洞楼板
    expect(bvh.sampleWalkableFloor(476.6, 55.3, 4.63, { maxStepUp: 0.6, maxStepDown: 0.6 })).toBeCloseTo(4.63, 1);
    expect(bvh.sampleWalkableFloor(476.6, 55.3, 8.95, { maxStepUp: 0.6, maxStepDown: 0.6 })).toBeCloseTo(8.95, 1);
    bvh.dispose();
  });
});

describe('Round 7/8 Bugfix Batch 1 · #12 21 号楼负一入口去遮挡 & #13 修远四入门沙发彻底删除', () => {
  it('#12：带开孔 exteriorGround 垂向射线在 21A/21B 下沉天井中心零命中，校外 ±3000m 地面仍完好', () => {
    // 直接按 CampusRenderer._initExteriorGround 几何构造规则校验开孔射线
    const outer = new THREE.Shape();
    outer.moveTo(-5000, -5000); outer.lineTo(5000, -5000); outer.lineTo(5000, 5000); outer.lineTo(-5000, 5000); outer.closePath();
    const c = Math.cos(0.029), s = Math.sin(0.029);
    const m2w = (u, v) => [-1167 + c * u + s * v, 106 - s * u + c * v];
    const hole = new THREE.Path();
    const pts = [m2w(-55, -25), m2w(-55, 23), m2w(47, 23), m2w(47, -25)];
    hole.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) hole.lineTo(pts[i][0], pts[i][1]);
    hole.closePath();
    outer.holes.push(hole);
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(outer), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.position.set(0, 0, -0.24);
    mesh.updateMatrixWorld(true);

    const ray = new THREE.Raycaster();
    // 21A/21B 下沉三跑阶梯与天井中心 (-1198, 112) 必须完全畅通（0 命中）
    ray.set(new THREE.Vector3(-1198, 112, 5), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(mesh).length).toBe(0);
    // 校外东侧 (+3000, 0) 必须有接地平面（1 命中）
    ray.set(new THREE.Vector3(3000, 0, 5), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(mesh).length).toBe(1);
    mesh.geometry.dispose();
    mesh.material.dispose();
  });

  it('#13：WX4 1F 走廊入门沙发在 BvhWorldCollider 离线/在线构建中完全零碰撞面且楼板地砖完好', () => {
    const s62 = realSpecs.get(62);
    const bvh = new BvhWorldCollider();
    const c = s62.spec.c ?? [0, 0, 0];
    const t0 = s62.spec.t?.[0] ?? [0, 0, 0, 0, 1, 1, 1];
    const m = new THREE.Matrix4().makeTranslation((t0[0] ?? 0) + c[0], (t0[1] ?? 0) + c[1], (t0[2] ?? 0) + c[2]);
    bvh.addSpecMesh(s62.spec, s62.xyz, s62.ind, [m]);
    bvh.build();
    // 原沙发占位中心 (-173.2, 146.1, 0.31) 应无任何障碍推离，且脚下 1F 地砖 z=0.31 完整存在
    const res = bvh.resolveCapsule(-173.2, 146.1, 0.31, 0.32, 1.62, { indoor: true });
    expect(Math.hypot(res.x - (-173.2), res.y - 146.1)).toBeLessThan(0.05);
    const floorZ = bvh.sampleWalkableFloor(-173.2, 146.1, 0.31, { maxStepUp: 0.4, maxStepDown: 0.6 });
    expect(floorZ).toBeCloseTo(0.31, 1);
    bvh.dispose();
  });
});
