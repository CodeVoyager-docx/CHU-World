import { describe, expect, it } from 'vitest';
import {
  PHYSICS, createBikeState, createCarState, createPlayerState, stepBike, stepCar, stepWalk,
} from '../../src/physics/movement.js';
import { CollisionWorld } from '../../src/physics/collision.js';

describe('爽快漫游速度 / 零反弹 / 持续 Shift 冲刺 / 电动单车物理', () => {
  it('步行、奔跑与二段跳手感爽快', () => {
    const p = createPlayerState(0, 0, 0, 0);
    for (let i = 0; i < 40; i++) stepWalk(p, { forward: 1, strafe: 0, run: false, yaw: 0 }, 1 / 60);
    expect(p.actualSpeed).toBeCloseTo(PHYSICS.WALK_SPEED, 1);

    for (let i = 0; i < 40; i++) stepWalk(p, { forward: 1, strafe: 0, run: true, yaw: 0 }, 1 / 60);
    expect(p.actualSpeed).toBeCloseTo(PHYSICS.RUN_SPEED, 1);

    stepWalk(p, { jumpPressed: true }, 1 / 60);
    expect(p.onGround).toBe(false);
    expect(p.jumpCount).toBe(1);
    for (let i = 0; i < 8; i++) stepWalk(p, {}, 1 / 60);
    stepWalk(p, { jumpPressed: true }, 1 / 60);
    expect(p.jumpCount).toBe(2);
    let peak = p.z;
    for (let i = 0; i < 120; i++) {
      stepWalk(p, {}, 1 / 60);
      peak = Math.max(peak, p.z);
    }
    expect(peak).toBeGreaterThan(1.4);
    expect(p.onGround).toBe(true);
    expect(p.jumpCount).toBe(0);
  });

  it('撞墙与东门边界时法向速度归零，绝不产生反向弹飞速度', () => {
    const world = new CollisionWorld({
      boundary: [[[-20, -20], [20, -20], [20, 20], [-20, 20]]],
    });
    const p = createPlayerState(19.8, 0, 0, Math.PI / 2);
    let everHitBoundary = false;
    for (let i = 0; i < 60; i++) {
      stepWalk(p, { forward: 1, strafe: 0, run: true, yaw: Math.PI / 2 }, 1 / 60, world);
      if (p.boundaryHit) everHitBoundary = true;
      expect(p.vx).toBeGreaterThanOrEqual(-0.01);
      expect(p.x).toBeLessThanOrEqual(20.0);
    }
    expect(everHitBoundary).toBe(true);
  });

  it('7MA 单车持续按住 Shift 15 秒绝不掉速，电动单车速度更快', () => {
    const b = createBikeState(0, 0, 0, 0);
    for (let i = 0; i < 30; i++) stepBike(b, { forward: 1, steer: 0, run: false }, 1 / 60);
    expect(b.speedKmh).toBeGreaterThan(20);

    for (let i = 0; i < 120; i++) stepBike(b, { forward: 1, steer: 0, run: false }, 1 / 60);
    expect(b.speedKmh).toBeCloseTo(PHYSICS.BIKE_CRUISE_SPEED * 3.6, 0);

    // 连续冲刺 15 秒（900 帧 @60fps）验证无隐形体力耗尽掉速！
    for (let i = 0; i < 900; i++) stepBike(b, { forward: 1, steer: 0, run: true }, 1 / 60);
    expect(b.boosting).toBe(true);
    expect(b.speedKmh).toBeCloseTo(PHYSICS.BIKE_SPRINT_SPEED * 3.6, 0);

    const e = createBikeState(0, 0, 0, 0);
    for (let i = 0; i < 180; i++) stepBike(e, { forward: 1, steer: 0, run: true, isEbike: true }, 1 / 60);
    expect(e.boosting).toBe(true);
    expect(e.speedKmh).toBeGreaterThan(b.speedKmh);
    expect(e.speedKmh).toBeCloseTo(PHYSICS.EBIKE_SPRINT_SPEED * 3.6, 0);
  });

  it('校园汽车支持普通爽快驾驶、Shift 加速与更快倒车', () => {
    const c = createCarState(0, 0, 0, 0);
    for (let i = 0; i < 180; i++) stepCar(c, { forward: 1, steer: 0, run: false }, 1 / 60);
    expect(c.speedKmh).toBeCloseTo(PHYSICS.CAR_MAX_SPEED * 3.6, 0);

    for (let i = 0; i < 180; i++) stepCar(c, { forward: 1, steer: 0, run: true }, 1 / 60);
    expect(c.boosting).toBe(true);
    expect(c.speedKmh).toBeCloseTo(PHYSICS.CAR_SPRINT_SPEED * 3.6, 0);

    for (let i = 0; i < 180; i++) stepCar(c, { forward: -1, steer: 0 }, 1 / 60);
    expect(c.speed).toBeLessThan(-5.0);
  });

  it('室外高处（彩虹桥/二层平台）步行遇缺栏杆悬崖自动防坠落', () => {
    const elev = (x, y) => (y < 2.0 ? 4.5 : 0.0);
    const p = createPlayerState(0, 1.5, 4.5, 0);
    for (let i = 0; i < 40; i++) stepWalk(p, { forward: 1, strafe: 0, run: false, yaw: 0 }, 1 / 60, null, elev);
    expect(p.z).toBeCloseTo(4.5, 2);
    expect(p.y).toBeLessThan(2.05);
  });

  it('站在高于本层地板的栏杆/图书小推车上时，走回安全地板不会被防坠反锁卡死', () => {
    const p = createPlayerState(0, 0, 5.4, 0);
    const opts = {
      floorZ: 4.36,
      indoorFloorSampler: (x, y) => (y > 0.2 ? 4.36 : null),
    };
    for (let i = 0; i < 30; i++) stepWalk(p, { forward: 1, strafe: 0, run: false, yaw: 0 }, 1 / 60, null, null, opts);
    expect(p.y).toBeGreaterThan(0.5);
    expect(p.z).toBeCloseTo(4.36, 2);
  });

  it('跳出高处建筑或楼梯护栏自动进入飞行模式，支持 Space 上升 / C 下降 / 悬停 / 落地退出', () => {
    // 室内跳出 2F 护栏进入悬空区域
    const p = createPlayerState(0, 0.2, 4.42, 0);
    const opts = {
      floorZ: 4.42,
      indoorFloorSampler: (x, y) => (y < 0.8 ? 4.42 : null),
    };
    stepWalk(p, { forward: 1, yaw: 0, jumpPressed: true }, 1 / 60, null, null, opts);
    for (let i = 0; i < 30 && !p.flying; i++) {
      stepWalk(p, { forward: 1, yaw: 0 }, 1 / 60, null, null, opts);
    }
    expect(p.flying).toBe(true);
    expect(p.y).toBeGreaterThan(0.8);

    const zMid = p.z;
    for (let i = 0; i < 20; i++) stepWalk(p, { flyUp: true }, 1 / 60, null, null, opts);
    expect(p.z).toBeGreaterThan(zMid + 1.5);

    const zTop = p.z;
    for (let i = 0; i < 10; i++) stepWalk(p, {}, 1 / 60, null, null, opts);
    expect(p.z).toBeCloseTo(zTop, 3);

    // 室外降落到地面后自动退出飞行
    const elev = (x, y) => (y < 0.8 ? 4.5 : 0.0);
    const pOut = createPlayerState(0, 0.3, 4.5, 0);
    stepWalk(pOut, { forward: 1, yaw: 0, jumpPressed: true }, 1 / 60, null, elev);
    for (let i = 0; i < 30 && !pOut.flying; i++) {
      stepWalk(pOut, { forward: 1, yaw: 0 }, 1 / 60, null, elev);
    }
    expect(pOut.flying).toBe(true);
    for (let i = 0; i < 120 && pOut.flying; i++) {
      stepWalk(pOut, { flyDown: true }, 1 / 60, null, elev);
    }
    expect(pOut.flying).toBe(false);
    expect(pOut.onGround).toBe(true);
    expect(pOut.z).toBeCloseTo(0, 2);
  });

  it('平地二段跳不会误触发飞行模式', () => {
    const p = createPlayerState(0, 0, 0, 0);
    stepWalk(p, { jumpPressed: true }, 1 / 60);
    for (let i = 0; i < 10; i++) stepWalk(p, {}, 1 / 60);
    stepWalk(p, { jumpPressed: true }, 1 / 60);
    for (let i = 0; i < 40; i++) {
      stepWalk(p, {}, 1 / 60);
      expect(p.flying).toBe(false);
    }
  });
});
