import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  CollisionWorld,
  createCollisionWorld,
  pointInPolygon,
  polygonCollision,
} from '../../src/physics/collision.js';
import { BIKE_STATIONS, SPAWN_POINT } from '../../src/world/constants.js';
import { createCampusIndex } from '../../src/world/campusIndex.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));

function rect(x0, y0, x1, y1) {
  return [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];
}

function makeWorld() {
  return new CollisionWorld({
    buildings: [{ id: 'B1', name: '测试楼', polygon: rect(0, 0, 10, 10) }],
    waters: [{ id: 'W1', name: '测试湖', polygon: rect(20, 20, 30, 30) }],
    boundary: rect(-50, -50, 50, 50),
    fallback: { x: -10, y: -10 },
  });
}

describe('2D 圆—多边形碰撞与滑墙', () => {
  it('能识别多边形内外与最近边推离', () => {
    const poly = rect(0, 0, 10, 10);
    expect(pointInPolygon(5, 5, poly)).toBe(true);
    expect(pointInPolygon(-1, 5, poly)).toBe(false);
    const col = polygonCollision(-0.2, 5, 0.55, poly);
    expect(col).not.toBeNull();
    expect(col.x).toBeCloseTo(-0.552, 2);
    expect(col.nx).toBeCloseTo(-1, 5);
  });

  it('长步行隔步检测 BVH 并检查末步，实体载具对每个碰撞圆逐步检测', () => {
    const world = makeWorld();
    world.bvh = { ready: true };
    const checks = [];
    world.resolvePoint = (x, y, radius, types, z, options) => {
      checks.push([options.useBvh, options.ignoreActors]);
      return { x, y, hit: false };
    };
    world.moveCircle(0, 0, 0.9, 0, 0.5);
    expect(checks).toEqual([[true, true], [false, true], [true, true], [true, false]]);
    checks.length = 0;
    const wheels = [{ r: 0.5, offset: -1 }, { r: 0.5, offset: 1 }];
    world.moveMultiCircle(0, 0, 0.9, 0, 0, wheels, [], 0, { solidActors: true });
    expect(checks).toEqual(Array(8).fill([true, false]));
  });

  it('斜向撞墙时沿墙切向滑动，不会穿入建筑', () => {
    const world = makeWorld();
    const res = world.moveCircle(-1, 5, 2, 1, 0.5);
    expect(res.hit).toBe(true);
    expect(res.buildingHit).toBe(true);
    expect(res.x).toBeLessThanOrEqual(-0.49);
    expect(res.x).toBeGreaterThanOrEqual(-0.56);
    expect(res.y).toBeGreaterThan(5.8);
    expect(pointInPolygon(res.x, res.y, rect(0, 0, 10, 10))).toBe(false);
  });

  it('正面撞墙时静止在墙外，多帧持续前进也不穿透', () => {
    const world = makeWorld();
    let p = { x: -2, y: 5 };
    for (let i = 0; i < 120; i++) {
      const res = world.moveCircle(p.x, p.y, 4 / 60, 0, 0.55);
      p = { x: res.x, y: res.y };
    }
    expect(p.x).toBeCloseTo(-0.552, 2);
    expect(pointInPolygon(p.x, p.y, rect(0, 0, 10, 10))).toBe(false);
  });

  it('如果圆心意外落入建筑内部，单次推离会把它送回外边', () => {
    const world = makeWorld();
    const res = world.resolvePoint(5, 5, 0.55);
    expect(res.hit).toBe(true);
    expect(res.buildingHit).toBe(true);
    expect(pointInPolygon(res.x, res.y, rect(0, 0, 10, 10))).toBe(false);
  });

  it('湖泊水面形成柔性阻挡边界，不会掉进湖里', () => {
    const world = makeWorld();
    const res = world.moveCircle(19.6, 25, 1.2, 0, 0.5);
    expect(res.waterHit).toBe(true);
    expect(res.x).toBeLessThanOrEqual(19.5);
    expect(pointInPolygon(res.x, res.y, rect(20, 20, 30, 30))).toBe(false);

    // 走在水上折廊 (z=0.96m) 或景观桥上时，忽略 2D 水面阻挡（零水上空气墙）
    const onCorridor = world.resolvePoint(25, 25, 0.42, ['building', 'water'], 0.96);
    expect(onCorridor.waterHit).toBe(false);
  });

  it('U-15：已删除边界空气墙与回拉，角色可自由走出校园边界且 isInsideBoundary 仍可查询状态', () => {
    const world = makeWorld();
    const res = world.moveCircle(49.5, 0, 3, 0, 0.32);
    expect(res.boundaryHit).toBe(false);
    expect(res.x).toBeGreaterThan(51.5);
    expect(world.isInsideBoundary(res.x, res.y)).toBe(false);
  });
});

describe('安全落点与真实校园数据', () => {
  it('findNearestSafeGround 从建筑中心找到满足 margin 的校园空地', () => {
    const world = makeWorld();
    const safe = world.findNearestSafeGround(5, 5, 1.5);
    expect(safe).not.toBeNull();
    expect(safe.changed).toBe(true);
    expect(world.isSafe(safe.x, safe.y, 1.5)).toBe(true);
    expect(pointInPolygon(safe.x, safe.y, rect(0, 0, 10, 10))).toBe(false);
  });

  it('真实 129 点/489 GeoJSON 构建的碰撞世界中，出生点与 14 处 7MA 停放点兜底后全部安全', () => {
    const world = createCollisionWorld(meta.data);
    expect(world.colliders.filter(c => c.type === 'building').length).toBeGreaterThanOrEqual(115);
    expect(world.colliders.filter(c => c.type === 'water').length).toBe(3);
    expect(world.boundary).toBeTruthy();
    expect(world.isSafe(SPAWN_POINT.x, SPAWN_POINT.y, 1.5)).toBe(true);

    for (const station of BIKE_STATIONS) {
      const safe = world.findNearestSafeGround(station.x, station.y, 1.5);
      expect(safe, station.name).not.toBeNull();
      expect(world.isSafe(safe.x, safe.y, 1.5), station.name).toBe(true);
      expect(world.containsBuilding(safe.x, safe.y)).toBeNull();
      expect(world.containsWater(safe.x, safe.y)).toBeNull();
    }
  });

  it('1951 二层连桥 (1202005654) 与北辰连桥 (1202005665) 不再阻挡地面道路，且支持 OBB 与草坪判定', () => {
    const world = createCollisionWorld(meta.data);
    const ids = new Set(world.colliders.filter(c => c.type === 'building').map(c => c.id));
    expect(ids.has(1202005654)).toBe(false);
    expect(ids.has(1202005665)).toBe(false);
    expect(world.containsBuilding(416.8, 337.4)).toBeNull();

    // OBB 障碍阻挡测试
    world.setObbObstacle('test-car', 0, 0, 0.95, 2.2, 0, true, 'car');
    const hitCar = world.resolvePoint(0.7, 1.5, 0.45, [], 0, { useBvh: false });
    expect(hitCar.obstacleHit).toBe(true);
    expect(hitCar.x).toBeGreaterThan(1.3);

    // 草坪多边形已收录
    expect(world.grassPolys.length).toBeGreaterThan(5);
  });

  it('已补齐 D23A/D23B/SWIM 等遗漏建筑碰撞体，且重点建筑 findSafeEntranceForSite 均落在建筑外安全校道', () => {
    const world = createCollisionWorld(meta.data);
    const ids = new Set(world.colliders.filter(c => c.type === 'building').map(c => c.id));
    expect(ids.has('D23A')).toBe(true);
    expect(ids.has('D23B')).toBe(true);
    expect(ids.has('SWIM')).toBe(true);

    const idx = createCampusIndex(meta);
    for (const sid of ['LIB', 'D21A', 'D21B', 'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4', 'WMA']) {
      const site = idx.byId.get(sid);
      expect(site, sid).toBeTruthy();
      const ent = world.findSafeEntranceForSite(site, 1.6);
      expect(ent, sid).not.toBeNull();
      expect(world.containsBuilding(ent.x, ent.y), sid).toBeNull();
      expect(world.containsWater(ent.x, ent.y), sid).toBeNull();
      expect(world.isInsideBoundary(ent.x, ent.y), sid).toBe(true);
    }
  });

  it('v5 纯 3D BVH 权威：挂接 BVH 后步行穿过建筑轮廓不受 2D 空气墙阻挡，汽车仍受 2D 轮廓保护', () => {
    const world = createCollisionWorld(meta.data);
    world.attachBvh({
      ready: true,
      indoorReady: false,
      resolveCapsule: (x, y, z) => ({ x, y, z, hit: false, normal: [0, 0], depth: 0 }),
    });
    // 体育馆内部某点
    const gx = -1070, gy = -142;
    const walkRes = world.resolvePoint(gx, gy, 0.42, ['building', 'water'], 0);
    expect(walkRes.buildingHit).toBe(false);
    // 汽车 (radius=1.9) 仍受 2D 轮廓保护
    const carRes = world.resolvePoint(gx, gy, 1.9, ['building', 'water'], 0);
    expect(carRes.buildingHit).toBe(true);
  });
});
