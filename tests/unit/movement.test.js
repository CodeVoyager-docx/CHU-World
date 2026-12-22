import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../../src/physics/collision.js';
import {
  PHYSICS,
  createBikeState,
  createPlayerState,
  stepBike,
  stepWalk,
} from '../../src/physics/movement.js';

const DT = 1 / 60;
const flat = () => 0;
const input = (forward = 0, strafe = 0, extra = {}) => ({ forward, strafe, yaw: 0, ...extra });

function runFrames(state, step, frames, keys, collision = null, elevation = flat) {
  for (let i = 0; i < frames; i++) step(state, keys, DT, collision, elevation);
  return state;
}

describe('主角步行、奔跑、跳跃与二段跳', () => {
  it('W 前进沿相机朝向（yaw=0 朝北），普通步行速度不超过 5.2 m/s', () => {
    const state = createPlayerState(0, 0, 0, 0);
    runFrames(state, stepWalk, 120, input(1, 0));
    expect(state.y).toBeGreaterThan(8);
    expect(Math.abs(state.x)).toBeLessThan(0.01);
    expect(state.actualSpeed).toBeCloseTo(PHYSICS.WALK_SPEED, 2);
    expect(state.actualSpeed).toBeLessThanOrEqual(PHYSICS.WALK_SPEED + 0.02);
  });

  it('斜向输入归一化，不会斜跑加速', () => {
    const state = createPlayerState();
    runFrames(state, stepWalk, 120, input(1, 1));
    expect(state.actualSpeed).toBeCloseTo(PHYSICS.WALK_SPEED, 2);
    expect(state.actualSpeed).toBeLessThanOrEqual(PHYSICS.WALK_SPEED + 0.02);
    expect(state.x).toBeGreaterThan(5);
    expect(state.y).toBeGreaterThan(5);
  });

  it('Shift / run 奔跑速度显著高于普通步行', () => {
    const walk = runFrames(createPlayerState(), stepWalk, 90, input(1, 0));
    const sprint = runFrames(createPlayerState(), stepWalk, 90, input(1, 0, { run: true }));
    expect(sprint.actualSpeed).toBeCloseTo(PHYSICS.RUN_SPEED, 1);
    expect(sprint.actualSpeed).toBeGreaterThan(walk.actualSpeed * 1.5);
  });

  it('Space 起跳达到 >0.5m，空中第二次 Space 触发二段跳，落地后计数清零', () => {
    const state = createPlayerState();
    stepWalk(state, input(0, 0, { jumpPressed: true }), DT, null, flat);
    expect(state.onGround).toBe(false);
    expect(state.jumpCount).toBe(1);
    let maxFirstHeight = 0;
    for (let i = 0; i < 17; i++) {
      stepWalk(state, input(0, 0), DT, null, flat);
      maxFirstHeight = Math.max(maxFirstHeight, state.z);
    }
    expect(maxFirstHeight).toBeGreaterThan(0.5);
    stepWalk(state, input(0, 0, { jumpPressed: true }), DT, null, flat);
    expect(state.jumpCount).toBe(2);
    expect(state.vz).toBeGreaterThan(5.5);

    let maxSecondHeight = state.z;
    for (let i = 0; i < 240 && !state.onGround; i++) {
      stepWalk(state, input(0, 0), DT, null, flat);
      maxSecondHeight = Math.max(maxSecondHeight, state.z);
    }
    expect(maxSecondHeight).toBeGreaterThan(maxFirstHeight);
    expect(state.onGround).toBe(true);
    expect(state.jumpCount).toBe(0);
    expect(state.z).toBe(0);
  });

  it('空中第三次触发不会超过二段跳上限', () => {
    const state = createPlayerState();
    stepWalk(state, input(0, 0, { jumpPressed: true }), DT, null, flat);
    stepWalk(state, input(0, 0, { jumpPressed: true }), DT, null, flat);
    stepWalk(state, input(0, 0, { jumpPressed: true }), DT, null, flat);
    expect(state.jumpCount).toBe(2);
  });

  it('dt 被钳制到 0.05s，不会因后台恢复大跨步穿墙', () => {
    const state = createPlayerState();
    stepWalk(state, input(1, 0), 5, null, flat);
    expect(state.y).toBeLessThan(0.5);
  });
});

describe('7MA 单车动量、转向、压弯与跃坎', () => {
  it('W 渐进加速到 11.5 m/s 巡航，Shift 冲刺可达 16 m/s', () => {
    const cruise = createBikeState();
    runFrames(cruise, stepBike, 240, { forward: 1, steer: 0 });
    expect(cruise.speed).toBeCloseTo(PHYSICS.BIKE_CRUISE_SPEED, 1);

    const sprint = createBikeState();
    runFrames(sprint, stepBike, 180, { forward: 1, steer: 0, run: true });
    expect(sprint.speed).toBeGreaterThan(PHYSICS.BIKE_CRUISE_SPEED + 2);
    expect(sprint.speed).toBeLessThanOrEqual(PHYSICS.BIKE_SPRINT_SPEED + 0.01);
    expect(sprint.sprintEnergy).toBeLessThan(1);
    expect(sprint.boosting).toBe(true);
  });

  it('松手自然滑行减速，S 强刹车，低速 S 可倒车', () => {
    const state = createBikeState();
    runFrames(state, stepBike, 180, { forward: 1, steer: 0 });
    const before = state.speed;
    runFrames(state, stepBike, 30, { forward: 0, steer: 0 });
    expect(state.speed).toBeLessThan(before);
    expect(state.speed).toBeGreaterThan(0);
    runFrames(state, stepBike, 30, { forward: -1, steer: 0 });
    expect(state.speed).toBeLessThan(before * 0.55);
    runFrames(state, stepBike, 180, { forward: -1, steer: 0 });
    expect(state.speed).toBeLessThan(-1.5);
  });

  it('A/D 转向改变航向，车身向弯内产生压弯倾角', () => {
    const state = createBikeState();
    runFrames(state, stepBike, 90, { forward: 1, steer: 0 });
    const heading0 = state.heading;
    runFrames(state, stepBike, 45, { forward: 1, steer: 1 });
    expect(state.heading).toBeGreaterThan(heading0 + 0.25);
    expect(state.lean).toBeGreaterThan(0.15);
    const left = createBikeState(0, 0, 0, 0);
    runFrames(left, stepBike, 90, { forward: 1, steer: 0 });
    runFrames(left, stepBike, 45, { forward: 1, steer: -1 });
    expect(left.heading).toBeLessThan(-0.25);
    expect(left.lean).toBeLessThan(-0.15);
  });

  it('Space 轻盈跃坎并在重力作用下落地', () => {
    const state = createBikeState();
    runFrames(state, stepBike, 60, { forward: 1, steer: 0 });
    stepBike(state, { forward: 1, steer: 0, jumpPressed: true }, DT, null, flat);
    expect(state.onGround).toBe(false);
    let peak = state.z;
    for (let i = 0; i < 180 && !state.onGround; i++) {
      stepBike(state, { forward: 1, steer: 0 }, DT, null, flat);
      peak = Math.max(peak, state.z);
    }
    expect(peak).toBeGreaterThan(0.3);
    expect(peak).toBeLessThan(0.9);
    expect(state.onGround).toBe(true);
  });

  it('自行车撞墙时会被建筑外轮廓拦住', () => {
    const world = new CollisionWorld({
      buildings: [{ id: 'wall', polygon: [[[-20, 0], [20, 0], [20, 5], [-20, 5]]] }],
      boundary: [[[-100, -100], [100, -100], [100, 100], [-100, 100]]],
    });
    const state = createBikeState(0, -4, 0, 0);
    runFrames(state, stepBike, 180, { forward: 1, steer: 0, run: true }, world, flat);
    expect(state.y).toBeLessThanOrEqual(-PHYSICS.BIKE_RADIUS + 0.02);
    expect(state.wallHit).toBe(true);
  });
});
