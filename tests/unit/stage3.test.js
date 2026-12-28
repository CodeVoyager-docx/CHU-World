import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, PerspectiveCamera } from 'three';
import { CameraController } from '../../src/camera/cameraController.js';
import { CAR_CATALOG, getCar3dProfile } from '../../src/entities/vehicleCatalog.js';
import { NpcManager } from '../../src/entities/npcManager.js';
import { CollisionWorld } from '../../src/physics/collision.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import {
  createBikeState, createCarState, createPlayerState, stepBike, stepCar, stepWalk,
} from '../../src/physics/movement.js';
import { decodeChunk } from '../../src/world/assetLoader.js';
import { ElevationField } from '../../src/world/elevation.js';

it('真实环道两侧四类载具冲坡，Shift 飞得更高更远', () => {
  const read = file => readFileSync(new URL('../../public/assets/' + file, import.meta.url));
  const { items } = JSON.parse(gunzipSync(read('meta.json.gz')));
  const { geo } = JSON.parse(read('manifest.json'));
  const track = items.find(s => s.name?.includes('双向变坡高速环道'));
  const straight = items.find(s => s.name?.includes('直线道、操稳广场'));
  const bvh = new BvhWorldCollider();
  let first = 0;
  for (const { file, last } of geo) {
    if (last >= items.indexOf(track)) {
      decodeChunk(gunzipSync(read(file)), items, first, last, (spec, xyz, col, ind) => {
        if (spec === track || spec === straight) {
          bvh.addSpecMesh(spec, xyz, ind, [new Matrix4().makeTranslation(...spec.c)], col);
        }
      });
    }
    if (last >= items.indexOf(straight)) break;
    first = last + 1;
  }
  bvh.build();
  const elevation = new ElevationField();
  elevation.attachFloorBvh(bvh);
  const world = new CollisionWorld();
  world.attachBvh(bvh);
  for (const direction of [1, -1]) {
    for (const kind of ['bike', 'ebike', 'car', 'shuttle']) {
      const bike = kind.endsWith('bike');
      const flight = run => {
        const state = (bike ? createBikeState : createCarState)(direction > 0 ? 360 : -670, 307, 0, direction * Math.PI / 2);
        const input = { forward: 1, run, isEbike: kind === 'ebike', isShuttle: kind === 'shuttle' };
        let start, peak = 0;
        for (let frame = 0; frame < 500; frame++) {
          (bike ? stepBike : stepCar)(state, input, 1 / 60, world, elevation);
          if (state.launched) start = state.x;
          peak = Math.max(peak, state.z);
          if (start && state.landed) {
            expect(state.stuntInvincible).toBe(false);
            return { distance: Math.abs(state.x - start), peak };
          }
          if (start && !state.stuntInvincible) throw Error('空中保护中断');
        }
        throw Error(kind + ' 未完成飞跃');
      };
      const normal = flight(false), sprint = flight(true);
      expect(sprint.peak).toBeGreaterThan(normal.peak);
      expect(sprint.distance).toBeGreaterThan(normal.distance * 1.35);
    }
  }
  bvh.dispose();
});

it('全部品牌车可跳上车尾、走上风挡和车顶、自由离开并飞行降落', () => {
  for (const spec of CAR_CATALOG) {
    const world = new CollisionWorld();
    const p = getCar3dProfile(spec);
    world.setObbObstacle('car', 0, 0, p.halfW, p.halfL).profile3d = p;
    const player = createPlayerState(0, -p.halfL - 0.35);
    const walk = input => stepWalk(player, input, 1 / 60, world);
    for (let i = 0; i < 30; i++) walk({ forward: 1 });
    expect(player.y).toBeLessThan(-p.halfL);
    let peak = 0;
    for (let i = 0; i < 180; i++) {
      walk({ forward: 1, jumpPressed: i === 0 });
      if (player.onGround) peak = Math.max(peak, player.z);
    }
    expect(peak, spec.id).toBeCloseTo(p.roofTopZ);
    expect(player.y).toBeGreaterThan(p.halfL);
    expect(player.z).toBe(0);
    Object.assign(player, createPlayerState(0, 0, 3), { flying: true, onGround: false });
    for (let i = 0; i < 60; i++) walk({ flyDown: true });
    expect(player.z).toBeCloseTo(p.roofTopZ);
    expect(player.flying).toBe(false);
    world.setObstacleEnabled('car', false);
    for (let i = 0; i < 60; i++) walk({});
    expect(player.z).toBe(0);
  }
});

it('司机视角只允许拖动，松开后跟随车头，乘客不受影响', () => {
  const cam = new CameraController(new PerspectiveCamera());
  cam.setViewMode('first');
  const drive = { vehicle: 'shuttle', drivingShuttle: true, vehicleHeading: 1.1 };
  cam.update(0.05, drive);
  cam.rotateFreeLook(100, 0);
  cam.update(0.05, drive);
  expect(cam.yaw).toBe(1.1);
  cam.cabinDragging = true;
  cam.rotateBy(220, 0);
  cam.update(0.05, drive);
  expect(cam.yaw).toBeGreaterThan(1.2);
  cam.cabinDragging = false;
  drive.vehicleHeading = -0.8;
  for (let i = 0; i < 30; i++) cam.update(0.05, drive);
  expect(cam.yaw).toBeCloseTo(-0.8);
  cam.update(0.05, { ...drive, drivingShuttle: false });
  expect(cam.cabin).toBe(false);
});

it('撞人去重、无敌不减速，受撞者落地恢复且不穿墙', () => {
  const world = new CollisionWorld();
  const actor = { x: 0, y: 1, z: 0, character: { root: { position: { set() {} } }, animate() {} } };
  world.setDynamicActorsProvider(() => [actor, actor]);
  for (const invincible of [true, false]) {
    const car = createCarState();
    car.speed = 10;
    stepCar(car, { forward: 1, invincible }, 0.05, world);
    expect(car.hitActors.filter(h => h.side)).toHaveLength(invincible ? 0 : 1);
    expect(car.knockedActors).toHaveLength(invincible ? 1 : 0);
    expect(car.speed).toBeCloseTo(invincible ? 10.675 : 10.675 * 0.9);
  }
  world.setDynamicActorsProvider(() => [
    { ...actor, seated: true }, { ...actor, behavior: 'boarding_shuttle' }, { ...actor, hijacked: true },
    { ...actor, behavior: 'drive_car' }, { ...actor, behavior: 'cycle' }, { ...actor, behavior: 'chase_hijacker' },
  ]);
  const bus = createCarState();
  bus.speed = 8;
  stepCar(bus, { forward: 1, isShuttle: true }, 0.05, world);
  expect(bus.hitActors).toEqual([]);
  world.addCollider('building', [[1.8, 0], [4, 0], [4, 6], [1.8, 6]]);
  const mgr = Object.assign(Object.create(NpcManager.prototype), {
    collision: world, _reacting: new Set(), _knockRng: () => 0.25, _reactionBag: [true], _recentKnockLines: [],
  });
  actor.heading = 0;
  actor.character.root.rotation = {};
  actor.character.setLookYaw = () => {};
  const vehicle = { heading: 0, speed: 18 };
  mgr.onCarKnockNpc(actor, vehicle, 1);
  expect(mgr.onCarKnockNpc(actor, vehicle, 1)).toBe(false);
  const phases = new Set();
  for (let i = 0; actor.knockReact && i < 260; i++) {
    phases.add(actor.knockReact.phase);
    mgr._stepKnock(actor, 0.05, vehicle);
    expect(actor.x).toBeLessThan(1.8);
    expect(actor.z).toBeCloseTo(0);
  }
  expect([...phases]).toEqual(['fly','getup','react','return']);
  expect(actor.knockReact).toBeNull();
  expect([actor.x,actor.y,actor.heading]).toEqual([0,1,0]);
  expect(Array.from({length:1000},()=>mgr._drawKnockReaction()).filter(Boolean)).toHaveLength(600);
});

it('空中保护只在整车脱离障碍后退出，持续顶墙 3 秒提示复位', () => {
  const world = new CollisionWorld();
  world.setObbObstacle('wall', 0, 2.6, 5, 0.5);
  const car = createCarState(0, 0, 0.01);
  Object.assign(car, { onGround: false, stuntInvincible: true, vz: -1 });
  stepCar(car, {}, 0.05, world);
  expect(car.stuntInvincible).toBe(true);
  for (let i = 0; i < 32; i++) stepCar(car, {}, 0.05, world);
  expect(car.stuntInvincible).toBe(false);
  expect(car.y).toBeLessThan(-0.19);
  for (let i = 0; i < 70; i++) stepCar(car, { steer: 1 }, 0.05, world);
  expect(car.vehicleStuck).toBe(false);
  for (let i = 0; i < 100; i++) stepCar(car, { forward: 1 }, 0.05, world);
  expect(car.vehicleStuck).toBe(true);
});
