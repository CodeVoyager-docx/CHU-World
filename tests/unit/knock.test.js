import { expect, it } from 'vitest';
import { NpcManager } from '../../src/entities/npcManager.js';
import { installFakeDocument } from './testDoubles.js';
import { CollisionWorld } from '../../src/physics/collision.js';
import { createBikeState, createCarState, stepBike, stepCar } from '../../src/physics/movement.js';
import { knockLine, PERSONA_TYPES } from '../../src/entities/npcDialogues.js';

it('地面连续撞人有减速下限，空中和跨楼层不触发', () => {
  const world = new CollisionWorld();
  for (const fps of [30, 60])
    for (const gap of [0.5, 2, 8])
      for (const count of [10, 20]) {
        const people = Array.from({ length: count }, (_, i) => ({ x: 0, y: 3 + i * gap, z: 0, behavior: 'walk' }));
        world.setDynamicActorsProvider(() => people);
        const car = createCarState();
        car.speed = 75 / 3.6;
        let slowest = car.speed;
        for (let frame = 0; frame < fps * 14; frame++) {
          stepCar(car, { forward: 1, run: true }, 1 / fps, world);
          slowest = Math.min(slowest, car.speed);
          expect(car.hitActors.length).toBeLessThanOrEqual(8);
        }
        expect(slowest).toBeGreaterThanOrEqual((75 / 3.6) * 0.75 - 1e-4);
        expect(slowest).toBeLessThan(75 / 3.6);
        expect(car.knockDebt).toBe(0);
      }
  const actor = { x: 0, y: 1, z: -5.2 };
  world.setDynamicActorsProvider(() => [actor]);
  const car = createCarState();
  car.speed = 14;
  stepCar(car, { forward: 1 }, 1 / 60, world);
  expect(car.hitActors).toHaveLength(0);
  actor.z = 0;
  car.stuntInvincible = true;
  stepCar(car, { forward: 1 }, 1 / 60, world);
  expect(car.hitActors).toHaveLength(0);
  expect(car.knockedActors).toHaveLength(0);
});

it('同帧三人、倒车、低速、免疫、两类单车、小白车', () => {
  const world = new CollisionWorld();
  const people = [
    { x: 0, y: 0.6 },
    { x: 0.1, y: 0.7 },
    { x: 0.05, y: 0.55 },
  ];
  world.setDynamicActorsProvider(() => [...people, people[0]]);
  for (const [type, rate] of [
    ['car', 0.2],
    ['bike', 0.35],
    ['electric', 0.28],
    ['bus', 0],
  ]) {
    const bike = ['bike', 'electric'].includes(type);
    const car = bike ? createBikeState() : createCarState();
    car.speed = 10;
    (bike ? stepBike : stepCar)(
      car,
      { forward: 1, run: true, isEbike: type === 'electric', isShuttle: type === 'bus' },
      0.03,
      world,
    );
    expect(car.knockDebt).toBeCloseTo(rate);
    expect(type === 'bus' ? car.knockedActors : car.hitActors).toHaveLength(3);
    expect(car.wallHit).toBe(false);
  }
  const car = createCarState();
  car.speed = 1;
  stepCar(car, { forward: 1 }, 0.03, world);
  expect(car.knockDebt).toBe(0);
  car.speed = -4;
  stepCar(car, { forward: -1 }, 0.03, world);
  expect(car.knockDebt).toBeCloseTo(0.2);
  people.forEach((a) => (a.knockReact = { phase: 'getup', time: 1 }));
  stepCar(car, { forward: -1 }, 0.03, world);
  expect(car.hitActors).toHaveLength(0);
});

it('十二种身份默认台词不含粗口，重复撞击单独响应', () => {
  const recent = [];
  for (const personaType of PERSONA_TYPES) {
    const actor = { personaType };
    for (let i = 0; i < 32; i++)
      expect(knockLine(actor, 'library', i % 2, false, false, recent, Math.random)).not.toMatch(
        /我靠|眼瞎|有病吧/,
      );
    expect(knockLine(actor, 'lake', false, true, true, recent, () => 0)).toMatch(/我靠！.*又/);
  }
  expect(recent).toHaveLength(24);
});

it('远景和重复碰撞按时恢复，换场景不悬空、不改行程，12 人封顶', () => {
  const restore = installFakeDocument();
  const world = new CollisionWorld();
  const mgr = new NpcManager(null, { features: [] }, world, null, { count: 16 });
  try {
    const actor = mgr.npcs[0];
    const vehicle = { heading: 0, speed: 14 };
    const home = [actor.x, actor.y, actor.z, actor.heading, actor.behavior, actor.itineraryIdx, actor.routeIdx];
    mgr.onCarKnockNpc(actor, vehicle, 1);
    for (let i = 0; i < 26; i++) mgr.update(0.05, { x: 1e4, y: 1e4 });
    expect(actor.knockReact.phase).toBe('getup');
    expect(mgr.onCarKnockNpc(actor, vehicle, -1)).toBe(true);
    expect(actor.knockReact.line).toMatch(/又|还来/);
    for (const n of mgr.npcs.slice(1, 15)) mgr.onCarKnockNpc(n, vehicle, 1);
    expect(mgr._reacting.size).toBe(12);
    mgr.setIndoorScene('WX3', { x: 0, y: 0, z: 0, level: 1 });
    expect(mgr._reacting.size).toBe(0);
    expect([actor.x, actor.y, actor.z, actor.heading, actor.behavior, actor.itineraryIdx, actor.routeIdx]).toEqual(
      home,
    );
    expect(actor.character.root.position.z).toBe(actor.z);
    mgr.clearIndoorScene();
    mgr.setOutdoorVisible(true);
    mgr.onCarKnockNpc(actor, vehicle, 1);
    mgr._onSchedulePhaseChange('morning');
    expect(actor.knockReact).toBeNull();
  } finally {
    mgr.dispose?.();
    restore();
  }
});
