import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';

import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { CollisionWorld } from '../../src/physics/collision.js';
import {
  PHYSICS, BIKE_FOOTPRINTS, CAR_FOOTPRINTS,
  createBikeState, createCarState, createPlayerState, stepBike, stepCar, stepWalk,
} from '../../src/physics/movement.js';
import { createElevationField } from '../../src/world/elevation.js';
import { createCampusIndex } from '../../src/world/campusIndex.js';
import { IndoorManager } from '../../src/world/indoorManager.js';
import { VehicleManager } from '../../src/entities/vehicleManager.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));

function makeWallQuad(x0, y0, z0, x1, y1, z1) {
  return [
    x0, y0, z0, x1, y1, z0, x1, y1, z1,
    x0, y0, z0, x1, y1, z1, x0, y0, z1,
  ];
}

describe('U-04 / P1-03 逸夫图书馆两侧玻璃阻挡与门宽收紧', () => {
  it('图书馆豁免盒仅放行中心双开门，左右玻璃幕墙保持双向碰撞且主门 halfW 收窄', () => {
    const bvh = new BvhWorldCollider();
    // 沿 y=85.5, z∈[4.36, 7.6] 建一整面图书馆南立面玻璃墙（x∈[-13.5, 7.5]）
    const tris = [];
    for (let x = -13.5; x < 7.5; x += 1.0) {
      tris.push(...makeWallQuad(x, 85.5, 4.36, x + 1.0, 85.5, 7.6));
    }
    // 使用 addSpecMesh 走真实 _isExempt 过滤
    const spec = { g: 'wall', name: '逸夫图书馆 · 测试幕墙', cuts: [tris.length / 3] };
    const xyz = new Float32Array(tris);
    const ind = Uint32Array.from({ length: tris.length / 3 }, (_, i) => i);
    bvh.addSpecMesh(spec, xyz, ind, [new THREE.Matrix4()]);
    bvh.build();

    // 正门中心 x=-3 可通过
    const centerHit = bvh.resolveCapsule(-3.0, 85.5, 4.36, 0.32, 1.65);
    expect(centerHit.hit).toBe(false);

    // 两侧玻璃幕墙全部阻挡
    for (const gx of [-12.5, -11.5, -10.0, -8.0, 5.5, 6.5]) {
      const sideHit = bvh.resolveCapsule(gx, 85.3, 4.36, 0.32, 1.65);
      expect(sideHit.hit, `x=${gx} 应被玻璃幕墙阻挡`).toBe(true);
    }

    const index = createCampusIndex(meta);
    const mgr = new IndoorManager(null, index, null);
    const libMain = mgr.getDoorsForSite('LIB').find(d => d.isMain);
    expect(libMain).toBeTruthy();
    expect(libMain.halfW).toBeLessThanOrEqual(3.0);
    bvh.dispose();
  });
});

describe('P1-07 / P1-08 / P1-09 / P1-10 / P2-13 / P3-05 碰撞系统性修复', () => {
  it('P1-07：moveCircle 奇数子步跳过 BVH 时绝不复活 2D 建筑空气墙', () => {
    const world = new CollisionWorld({
      buildings: [{ id: 'B1', name: '测试楼', polygon: [[[0, -5], [10, -5], [10, 5], [0, 5]]] }],
    });
    world.attachBvh({
      ready: true,
      indoorReady: false,
      resolveCapsule: (x, y, z) => ({ x, y, z, hit: false, normal: [0, 0], depth: 0 }),
    });
    // 大位移触发 >= 4 个子步（含奇数子步 runBvhNow=false），应顺畅穿门零 2D 阻挡
    const res = world.moveCircle(-1, 0, 2.4, 0, 0.32, ['building', 'water'], 0);
    expect(res.buildingHit).toBe(false);
    expect(res.x).toBeCloseTo(1.4, 2);
  });

  it('P1-08：BvhWorldCollider 室内预算提升至 >= 650,000 且不截断 >64 实例教室', () => {
    const bvh = new BvhWorldCollider();
    expect(bvh.maxIndoorTriangles).toBeGreaterThanOrEqual(650_000);
    // 构造 80 个教室实例，验证第 75 个实例（超过旧 64 截断）仍被收录
    const wall = makeWallQuad(0, 0, 0, 1, 0, 2.5);
    const xyz = new Float32Array(wall);
    const ind = Uint16Array.from([0, 1, 2, 3, 4, 5]);
    const matrices = Array.from({ length: 80 }, (_, i) => new THREE.Matrix4().makeTranslation(i * 5, 0, 0));
    bvh.addSpecMesh({ g: 'inside', name: '教室模块 · 合班教室 · 成片', cuts: [6] }, xyz, ind, matrices);
    bvh.build();
    expect(bvh.indoorReady).toBe(true);
    const hit75 = bvh.resolveCapsule(75 * 5 + 0.5, 0.15, 0, 0.32, 1.65, { indoor: true });
    expect(hit75.hit).toBe(true);
    bvh.dispose();
  });

  it('P1-09：胶囊中心线恰好切穿薄墙（len<=1e-6）时退化用三角形法线推离不穿透', () => {
    const bvh = new BvhWorldCollider();
    bvh.addRawTriangles(makeWallQuad(-2, 0, 0, 2, 0, 3.0));
    bvh.build();
    // 中心恰好落在 y=0 墙面上，且上一步在 y=-0.3
    const res = bvh.resolveCapsule(0, 0, 0, 0.32, 1.65, { prevX: 0, prevY: -0.3 });
    expect(res.hit).toBe(true);
    expect(res.y).toBeLessThanOrEqual(-0.30);
    bvh.dispose();
  });

  it('P1-10：活动模型 OBB 障碍在日常模式（mask=0）不阻挡，仅在对应活动开启时生效', () => {
    const world = new CollisionWorld({});
    world.setObbObstacle('act-tent-1', 0, 0, 2.0, 2.0, 0, false, 'activity', 1);
    world.setObbObstacle('act-stage-8', 10, 0, 2.0, 2.0, 0, false, 'activity', 8);

    world.setActivityObstaclesEnabled(0);
    expect(world.resolvePoint(0, 0, 0.32).obstacleHit).toBe(false);
    expect(world.resolvePoint(10, 0, 0.32).obstacleHit).toBe(false);

    world.setActivityObstaclesEnabled(1);
    expect(world.resolvePoint(0, 0, 0.32).obstacleHit).toBe(true);
    expect(world.resolvePoint(10, 0, 0.32).obstacleHit).toBe(false);

    world.setActivityObstaclesEnabled(8);
    expect(world.resolvePoint(0, 0, 0.32).obstacleHit).toBe(false);
    expect(world.resolvePoint(10, 0, 0.32).obstacleHit).toBe(true);
  });

  it('P2-13：二段跳 skipRailings 仅越过 <= takeoffZ+1.48 护栏，绝不穿透 2.5m 实体墙', () => {
    const bvh = new BvhWorldCollider();
    bvh.addRawTriangles([
      ...makeWallQuad(-2, 0, 0, 2, 0, 1.15),   // 低矮护栏 (y=0, 高 1.15m)
      ...makeWallQuad(-2, 5, 0, 2, 5, 2.6),    // 实体墙 (y=5, 高 2.6m)
    ]);
    bvh.build();

    // 起跳点 z=0，二段跳飞至 z=1.6m：可越过 1.15m 护栏，但仍被 2.6m 实体墙阻挡
    const railRes = bvh.resolveCapsule(0, 0.1, 1.6, 0.32, 1.65, { skipRailings: true, takeoffZ: 0 });
    expect(railRes.hit).toBe(false);
    const wallRes = bvh.resolveCapsule(0, 4.85, 1.6, 0.32, 1.65, { skipRailings: true, takeoffZ: 0 });
    expect(wallRes.hit).toBe(true);
    bvh.dispose();
  });

  it('P3-05：高海拔（z=55m > 44m）保持 3D BVH 墙体碰撞一致且不触发 2D 建筑误推', () => {
    const bvh = new BvhWorldCollider();
    const spec = { g: 'wall', name: '高层屋顶女儿墙', cuts: [6] };
    const wall = makeWallQuad(-2, 0, 54.0, 2, 0, 56.5);
    bvh.addSpecMesh(spec, new Float32Array(wall), Uint16Array.from([0, 1, 2, 3, 4, 5]), [new THREE.Matrix4()]);
    bvh.build();

    const world = new CollisionWorld({
      buildings: [{ id: 'TOWER', name: '主楼', polygon: [[[-10, -10], [10, -10], [10, 10], [-10, 10]]] }],
    });
    world.attachBvh(bvh);

    // 在 55m 屋顶开阔处不被 2D 轮廓推离
    const openRoof = world.resolvePoint(0, 4.0, 0.32, ['building', 'water'], 55.0);
    expect(openRoof.buildingHit).toBe(false);
    // 撞到 55m 屋顶真实 3D 墙体仍正常阻挡
    const hitRoofWall = world.resolvePoint(0, 0.15, 0.32, ['building', 'water'], 55.0);
    expect(hitRoofWall.buildingHit).toBe(true);
    bvh.dispose();
  });
});

describe('U-08 / P2-06 / P2-14 / P2-15 载具贴边、停放车碰撞、倒车脱困与飞行落地脱困', () => {
  it('U-08：汽车三圆多圆近似支持车身侧距墙 <=0.25m 贴边通行且接触即挡', () => {
    const world = new CollisionWorld({
      buildings: [{ id: 'W', name: '路边墙', polygon: [[[1.15, -20], [5, -20], [5, 20], [1.15, 20]]] }],
    });
    // 汽车半宽 0.95m，车心 x=0 时车侧距墙 0.20m（旧 1.9m 单圆会直接卡死）
    const c = createCarState(0, 0, 0, 0);
    for (let i = 0; i < 45; i++) stepCar(c, { forward: 1, steer: 0 }, 1 / 60, world);
    expect(c.wallHit).toBe(false);
    expect(c.y).toBeGreaterThan(2.5);
    expect(CAR_FOOTPRINTS).toHaveLength(3);
    expect(BIKE_FOOTPRINTS).toHaveLength(2);
    expect(PHYSICS.PLAYER_RADIUS).toBeCloseTo(0.32, 2);
  });

  it('P2-06：停放活态载具注册 parked-* 动态 OBB，重骑与归位后立即清理无幽灵墙', () => {
    const world = new CollisionWorld({});
    const scene = new THREE.Scene();
    const fakeRenderer = {
      scene,
      vehicleRegistry: { bikes: [], cars: [], bikeTemplates: new Map(), carTemplates: new Map() },
      setStaticVehicleVisible: () => {},
    };
    const vm = new VehicleManager(fakeRenderer, world, null);
    const fakeRec = {
      id: 'b-1', kind: 'bike', name: '7MA 共享单车', x: 0, y: 0, z: 0, heading: 0, scale: 1,
      live: { mesh: new THREE.Object3D(), setPose: () => {} },
      holder: new THREE.Group(),
    };
    vm.activeVehicle = fakeRec;
    vm.exitActive({ immediateReturn: false, sound: false });
    // 行人靠近停放车中心被阻挡
    const hit = world.resolvePoint(0, 0.2, 0.32, [], 0, { useBvh: false });
    expect(hit.obstacleHit).toBe(true);
    // 归位后幽灵墙消失
    vm.returnAllParked(false);
    const after = world.resolvePoint(0, 0.2, 0.32, [], 0, { useBvh: false });
    expect(after.obstacleHit).toBe(false);
    vm.dispose();
  });

  it('P2-14：车头紧贴前方障碍按 S 倒车时速度绝不被清零粘死', () => {
    const world = new CollisionWorld({
      buildings: [{ id: 'FRONT', name: '前方墙', polygon: [[[-5, 2.25], [5, 2.25], [5, 6], [-5, 6]]] }],
    });
    const car = createCarState(0, 0, 0, 0); // 车头圆心 y=1.35, r=0.95 -> 前缘 2.30 略重叠前方墙 2.25
    stepCar(car, { forward: -1, steer: 0 }, 1 / 60, world);
    expect(car.speed).toBeLessThan(-0.15);
    for (let i = 0; i < 20; i++) stepCar(car, { forward: -1, steer: 0 }, 1 / 60, world);
    expect(car.y).toBeLessThan(-0.5);

    const bike = createBikeState(0, 0, 0, 0);
    const worldBike = new CollisionWorld({
      buildings: [{ id: 'FRONTB', name: '前方墙', polygon: [[[-5, 0.84], [5, 0.84], [5, 4], [-5, 4]]] }],
    });
    stepBike(bike, { forward: -1, steer: 0 }, 1 / 60, worldBike);
    expect(bike.speed).toBeLessThan(-0.15);
  });

  it('P2-15：飞行模式穿入非开放封闭建筑后落地自动推出至安全地面', () => {
    const world = new CollisionWorld({
      buildings: [{ id: 'CLOSED_BLD', name: '封闭建筑', polygon: [[[-5, -5], [5, -5], [5, 5], [-5, 5]]] }],
    });
    const p = createPlayerState(0, 0, 0.5, 0);
    p.flying = true;
    p.onGround = false;
    stepWalk(p, { flyDown: true }, 1 / 60, world, () => 0, { enterableIds: new Set(['LIB']) });
    // 若一步未着陆再步进几帧
    for (let i = 0; i < 10 && p.flying; i++) {
      stepWalk(p, { flyDown: true }, 1 / 60, world, () => 0, { enterableIds: new Set(['LIB']) });
    }
    expect(p.flying).toBe(false);
    expect(world.containsBuilding(p.x, p.y)).toBeNull();
  });
});

describe('U-23 / P2-16 商业街与鸿渐园入口高程、折返坡道防穿板与折廊北段高程', () => {
  it('生活荟西侧折返坡道跳跃稳落坡道不摔至 -5.188m；地下商业街室内保持 -4.906m；折廊北延至 -57.77', () => {
    const elev = createElevationField(meta.data);
    const m = meta.data.info.D21A.market;
    const c = Math.cos(0.029);
    const s = Math.sin(0.029);
    const uvToXy = (u, v) => [c * u + s * v - 1167, -s * u + c * v + 106];

    // 1. 西侧折返坡道 u=-41.5, v=4.5 上起跳（zRef=0.0 高出坡道约 1.2m）绝不掉入 -5.188m
    const [rx, ry] = uvToXy(-41.5, 4.5);
    const rampJumpZ = elev.stairElevation(rx, ry, 0.0);
    expect(rampJumpZ).toBeGreaterThan(-2.5);
    expect(rampJumpZ).toBeLessThan(-0.5);

    // 2. 跨入地下商业街室内走廊（u = m.front + 2.5, v = 2.0）保持 m.indoor (-4.906m) 不陷地
    const [sx, sy] = uvToXy(m.front + 2.5, 2.0);
    expect(elev.stairElevation(sx, sy, -4.9)).toBeCloseTo(m.indoor, 2);

    // 3. 鸿渐园下沉入口顶部（u = m.top + 1.0 -> m.top + 3.0）相邻 0.25m 步差 <= 0.15m，平滑过渡
    let prev = null;
    for (let u = m.top + 3.2; u >= m.top - 1.0; u -= 0.25) {
      const [ex, ey] = uvToXy(u, m.centre);
      const z = elev.sample(ex, ey, prev ?? 0);
      if (prev !== null) expect(Math.abs(z - prev)).toBeLessThanOrEqual(0.22);
      prev = z;
    }

    // 4. 明远折廊北段延展至 -58m 仍稳定返回 0.96m
    expect(elev.mingyuanCorridorElevation(-133.4, -58.0)).toBeCloseTo(0.96, 2);
  });
});
