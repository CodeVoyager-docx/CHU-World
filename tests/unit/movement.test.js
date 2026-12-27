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

  it('撞实心墙时法向速度归零绝不弹飞，且越过校园原边界可自由出校（U-15）', () => {
    const world = new CollisionWorld({
      buildings: [{ id: 'WALL1', name: '东侧实心墙', polygon: [[[20, -20], [26, -20], [26, 20], [20, 20]]] }],
      boundary: [[[-20, -20], [20, -20], [20, 20], [-20, 20]]],
    });
    const p = createPlayerState(19.5, 0, 0, Math.PI / 2);
    let everHitWall = false;
    for (let i = 0; i < 60; i++) {
      stepWalk(p, { forward: 1, strafe: 0, run: true, yaw: Math.PI / 2 }, 1 / 60, world);
      if (p.collisionHit) everHitWall = true;
      expect(p.vx).toBeGreaterThanOrEqual(-0.01);
      expect(p.x).toBeLessThanOrEqual(20.0);
    }
    expect(everHitWall).toBe(true);

    // U-15：无建筑阻挡的方向越过原校园边界可自由出校不弹回
    const freeWorld = new CollisionWorld({
      boundary: [[[-20, -20], [20, -20], [20, 20], [-20, 20]]],
    });
    const pOut = createPlayerState(19.5, 0, 0, Math.PI / 2);
    for (let i = 0; i < 60; i++) {
      stepWalk(pOut, { forward: 1, strafe: 0, run: true, yaw: Math.PI / 2 }, 1 / 60, freeWorld);
    }
    expect(pOut.boundaryHit).toBe(false);
    expect(pOut.x).toBeGreaterThan(25);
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

  it('室外低台阶、护栏仍保留防坠保护', () => {
    const elev = (x, y) => (y < 2.0 ? 3.79 : 0.0);
    const p = createPlayerState(0, 1.5, 3.79, 0);
    for (let i = 0; i < 40; i++) stepWalk(p, { forward: 1, strafe: 0, run: false, yaw: 0 }, 1 / 60, null, elev);
    expect(p.z).toBeCloseTo(3.79, 2);
    expect(p.y).toBeLessThan(2.05);
  });

  it.each([3.8, 4.5, 50])('室外 %sm 平台允许自然走落，持续滞空才自动起飞', height => {
    const elev = (x, y) => (y < 2 ? height : 0);
    const p = createPlayerState(0, 1.5, height);
    for (let i = 0; i < 40; i++) stepWalk(p, { forward: 1 }, 1 / 60, null, elev);
    expect(p.y).toBeGreaterThan(2);
    expect(p.z).toBeLessThan(height);
    expect(p.vz).toBeLessThan(0);
    expect(p.flying).toBe(false);
    for (let i = 0; i < 120 && !p.flying && !p.onGround; i++) stepWalk(p, { forward: 1 }, 1 / 60, null, elev);
    if (height === 50) expect(p.flightEntered).toBe(true);
    else expect(p).toMatchObject({ flying: false, onGround: true, z: 0 });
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

  it('高处跳出护栏且持续悬空超过阈值后自动进入飞行模式，支持 Space 上升 / C 下降 / 悬停 / 落地退出', () => {
    // 室内跳出高层护栏进入悬空区域，超过 AUTO_FLIGHT_AIR_TIME 后自动进入飞行
    const p = createPlayerState(0, 0.2, 24.0, 0);
    const opts = {
      floorZ: 24.0,
      indoorFloorSampler: (x, y) => (y < 0.8 ? 24.0 : null),
    };
    stepWalk(p, { forward: 1, yaw: 0, jumpPressed: true }, 1 / 60, null, null, opts);
    for (let i = 0; i < 30; i++) {
      stepWalk(p, { forward: 1, yaw: 0 }, 1 / 60, null, null, opts);
    }
    // 短时悬空（0.5s < 阈值）不误判入飞
    expect(p.flying).toBe(false);
    for (let i = 0; i < 120 && !p.flying; i++) {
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

    // 室外从高楼跳落持续悬空超过阈值后自动入飞，降落到地面后自动退出飞行
    const elev = (x, y) => (y < 0.8 ? 25.0 : 0.0);
    const pOut = createPlayerState(0, 0.3, 25.0, 0);
    stepWalk(pOut, { forward: 1, yaw: 0, jumpPressed: true }, 1 / 60, null, elev);
    for (let i = 0; i < 150 && !pOut.flying; i++) {
      stepWalk(pOut, { forward: 1, yaw: 0 }, 1 / 60, null, elev);
    }
    expect(pOut.flying).toBe(true);
    for (let i = 0; i < 300 && pOut.flying; i++) {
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
