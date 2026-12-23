import { describe, expect, it } from 'vitest';
import {
  PHYSICS, createBikeState, createCarState, createPlayerState, stepBike, stepCar, stepWalk,
} from '../../src/physics/movement.js';

describe('步行 / 跳跃 / 7MA 单车真实速度 / 校园汽车物理', () => {
  it('步行、奔跑与二段跳手感正常', () => {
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

  it('7MA 单车提速优化：0.45s 起步破 14 km/h，巡航 ~22.3 km/h，冲刺 ~31.7 km/h', () => {
    const b = createBikeState(0, 0, 0, 0);
    // 0.45s（27 帧 @60fps）起步爆发加速测试
    for (let i = 0; i < 27; i++) stepBike(b, { forward: 1, steer: 0, run: false }, 1 / 60);
    expect(b.speedKmh).toBeGreaterThan(14);

    for (let i = 0; i < 120; i++) stepBike(b, { forward: 1, steer: 0, run: false }, 1 / 60);
    expect(b.speedKmh).toBeCloseTo(22.3, 0);

    for (let i = 0; i < 120; i++) stepBike(b, { forward: 1, steer: 0, run: true }, 1 / 60);
    expect(b.speedKmh).toBeGreaterThan(29);
    expect(b.speedKmh).toBeLessThanOrEqual(32.5);

    stepBike(b, { forward: 1, steer: 1 }, 1 / 60);
    expect(b.lean).not.toBe(0);
  });

  it('校园汽车最高限速 45 km/h 并支持转向与刹车', () => {
    const c = createCarState(0, 0, 0, 0);
    for (let i = 0; i < 200; i++) stepCar(c, { forward: 1, steer: 0 }, 1 / 60);
    expect(c.speedKmh).toBeLessThanOrEqual(45.5);
    expect(c.speedKmh).toBeGreaterThan(40);

    const h0 = c.heading;
    for (let i = 0; i < 20; i++) stepCar(c, { forward: 1, steer: 1 }, 1 / 60);
    expect(c.heading).toBeGreaterThan(h0);

    for (let i = 0; i < 120; i++) stepCar(c, { forward: -1, steer: 0 }, 1 / 60);
    expect(c.speed).toBeLessThan(0.1);
  });
});
