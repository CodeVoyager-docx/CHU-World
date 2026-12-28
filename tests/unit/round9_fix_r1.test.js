import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';

import { createCollisionWorld } from '../../src/physics/collision.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { createElevationField } from '../../src/world/elevation.js';
import { createCarState, stepCar } from '../../src/physics/movement.js';
import { NpcManager } from '../../src/entities/npcManager.js';
import { ShuttleManager, CampusClock } from '../../src/entities/shuttleManager.js';
import { DormAndClassroomManager } from '../../src/world/dormAndClassroom.js';
import { createStylizedCharacter, OUTFIT_CONFIGS } from '../../src/entities/stylizedCharacter.js';
import { Hud } from '../../src/ui/hud.js';
import { installFakeDocument } from './testDoubles.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));

describe('Round 9 First-Stage Fix · #1 小白通勤车默认无敌穿墙穿人', () => {
  it('stepCar 驾驶小白默认无须传 invincible 即自由穿建筑与穿人，不撞击不爬墙', () => {
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    // 在小白前方放置迎面 NPC
    collision.setDynamicActorsProvider(() => [{ id: 'ped-1', x: -3, y: 83, radius: 0.34, behavior: 'walk' }]);

    const shuttle = createCarState(-3, 80, 0, 0);
    shuttle.speed = 10;
    for (let i = 0; i < 40; i++) {
      stepCar(shuttle, { forward: 1, steer: 0, isShuttle: true }, 0.05, collision, elevation);
      expect(shuttle.wallHit).toBe(false);
      expect(shuttle.actorHit).toBe(false);
      expect(shuttle.impactStrength).toBe(0);
      expect(shuttle.z).toBeLessThan(1.0);
    }
    expect(shuttle.y).toBeGreaterThan(98);
  });

  it('ShuttleManager 不为小白注册阻挡人物的碰撞 OBB，滑行态也不撞墙停滞', () => {
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    const clock = new CampusClock(9 * 60);
    const sm = new ShuttleManager(new THREE.Scene(), meta.data, collision, elevation, clock, { count: 2 });
    sm.update(0.05, { x: 0, y: 0, z: 0 });
    for (const bus of sm.buses) {
      const obs = collision.obstacles.get(bus.id);
      expect(obs ? obs.enabled : false).toBe(false);
    }
    // 抢车后高速滑行穿越建筑不卡死
    const bus = sm.buses[0];
    sm.hijackBus(bus);
    bus.x = -3; bus.y = 82; bus.heading = 0;
    sm.releaseHijackedBus(bus, { carrySpeed: 10, steerAngle: 0 });
    for (let i = 0; i < 20; i++) sm.update(0.05, { x: -3, y: 82, z: 0 });
    expect(bus.y).toBeGreaterThan(88);
    sm.dispose();
  });
});

describe('Round 9 First-Stage Fix · #2 小白驾驶右下角 HUD 分行显示', () => {
  it('Hud.updateVehicleHUD 安全保留 <br> 换行与 <kbd> 按键标签，CSS 允许标题与副标题分行', () => {
    const css = readFileSync(new URL('../../src/styles/main.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.vh-title\s*\{[^}]*white-space:\s*normal/);
    expect(css).toMatch(/\.vh-sub\s*\{[^}]*white-space:\s*normal/);
    expect(css).toContain('.vehicle-hud { right: 12px; bottom: 128px;');

    const makeEl = (id = '') => {
      const classes = new Set();
      return {
        id,
        hidden: false,
        textContent: '',
        innerHTML: '',
        style: {},
        dataset: {},
        classList: {
          add: (...c) => c.forEach(k => classes.add(k)),
          remove: (...c) => c.forEach(k => classes.delete(k)),
          toggle: (k, f) => (f === undefined ? (classes.has(k) ? classes.delete(k) : classes.add(k)) : (f ? classes.add(k) : classes.delete(k))),
          contains: k => classes.has(k),
        },
        setAttribute: () => {},
        getAttribute: () => null,
        addEventListener: () => {},
        querySelectorAll: () => [],
        blur: () => {},
      };
    };
    const els = new Map();
    for (const id of ['vehicle-hud', 'vh-speed-value', 'vh-speed-unit', 'vh-title', 'vh-sub', 'vh-boost-badge', 'vh-invincible-btn']) {
      els.set(id, makeEl(id));
    }
    const prevDoc = globalThis.document;
    globalThis.document = {
      getElementById: id => els.get(id) ?? null,
      querySelectorAll: () => [],
    };
    try {
      const hud = new Hud({});
      hud.updateVehicleHUD({
        speedKmh: 24,
        title: '小白 2 号 · 代班司机（2/6 人）',
        sub: '开往任意小白站停车接送同学 · ⚡ 无敌穿墙<br><kbd>F</kbd> 下车 · <kbd>Shift</kbd> 加速 · <script>x</script>',
      });
      const subHtml = els.get('vh-sub').innerHTML;
      expect(subHtml).toContain('<br>');
      expect(subHtml).toContain('<kbd>F</kbd>');
      expect(subHtml).not.toContain('<script>');
      expect(els.get('vh-title').textContent).toBe('小白 2 号 · 代班司机（2/6 人）');
    } finally {
      globalThis.document = prevDoc;
    }
  });
});

describe('Round 9 First-Stage Fix · #3 小白代班接送同学防弹飞与防误触撞人台词', () => {
  it('boarding_shuttle 与 riding_shuttle 状态的同学严格从动态碰撞与 onPlayerBump 中排除', () => {
    const restore = installFakeDocument();
    try {
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const scene = new THREE.Scene();
      const clock = new CampusClock(9 * 60);
      const sm = new ShuttleManager(scene, meta.data, collision, elevation, clock, { count: 1 });
      const npcMgr = new NpcManager(scene, meta.data, collision, elevation, { count: 6, metaItems: meta.items });
      sm.setNpcManager(npcMgr);

      const bus = sm.buses[0];
      sm.hijackBus(bus);
      const npc = npcMgr.npcs.find(n => n.role === 'student' || n.behavior === 'walk' || n.behavior === 'wait');
      expect(npc).toBeTruthy();

      // 1) 上车途中（boarding_shuttle）排除碰撞与撞人台词
      npc.x = bus.x + 1.0;
      npc.y = bus.y;
      npc.behavior = 'boarding_shuttle';
      npc.boardingBus = bus;
      npcMgr.update(0.016, { x: bus.x, y: bus.y, z: 0 }, null, 1280, 720, false);
      expect(npcMgr.getDynamicObstaclesNear(bus.x, bus.y, 4.0, false).some(n => n === npc)).toBe(false);
      expect(npcMgr.onPlayerBump(npc)).toBeNull();

      // 2) 坐进车厢后（riding_shuttle）彻底排除，即使非无敌推演也不会把车弹飞
      expect(sm.seatNpcPassenger(bus, npc, 'stop-1')).toBe(true);
      npcMgr.update(0.016, { x: bus.x, y: bus.y, z: 0 }, null, 1280, 720, false);
      expect(npcMgr.getDynamicObstaclesNear(bus.x, bus.y, 4.0, false).some(n => n === npc)).toBe(false);
      expect(npcMgr.onPlayerBump(npc)).toBeNull();

      collision.setDynamicActorsProvider((x, y, r) => npcMgr.getDynamicObstaclesNear(x, y, r, false));
      const carState = createCarState(bus.x, bus.y, 0, bus.heading);
      const startX = carState.x, startY = carState.y;
      stepCar(carState, { forward: 0, steer: 0, isShuttle: true, invincible: false }, 0.05, collision, elevation);
      expect(Math.hypot(carState.x - startX, carState.y - startY)).toBeLessThan(0.05);

      npcMgr.dispose();
      sm.dispose();
    } finally {
      restore();
    }
  });
});

describe('Round 9 First-Stage Fix · #8 全场景人物入座严格贴合实体座椅中心', () => {
  it('宿舍 4 套书桌椅位中心严格落在实体蓝椅正中，不漂移至衣柜前，且坐姿双腿髋部同步贴实椅垫', () => {
    const mgr = new DormAndClassroomManager(null, null);
    // 未旋转标准宿舍（便于直接校验局部坐标）
    const row = ['D21B', 4, 'dorm', 0, 0, 10.0, 0, 1, 1, 1];
    mgr.setupGenericDormInterior('D21B', { level: 4, z: 10.0 }, [{ row }]);
    expect(mgr._seats).toHaveLength(4);

    // 实测 new21/new23 蓝椅中心：L1(-0.88,1.51) L2(-0.88,3.36) R1(+0.88,1.51) R2(+0.86,3.36)
    const expected = [
      { x: -0.88, y: 1.51, minY: 1.35, maxY: 1.65 },
      { x: -0.88, y: 3.36, minY: 3.20, maxY: 3.50 },
      { x: 0.88, y: 1.51, minY: 1.35, maxY: 1.65 },
      { x: 0.86, y: 3.36, minY: 3.20, maxY: 3.50 },
    ];
    for (let i = 0; i < 4; i++) {
      const s = mgr._seats[i];
      const e = expected[i];
      expect(s.x).toBeCloseTo(e.x, 2);
      expect(s.y).toBeGreaterThanOrEqual(e.minY);
      expect(s.y).toBeLessThanOrEqual(e.maxY);
      expect(s.deskLocalZ).toBeCloseTo(0.815, 3);
      // 核验桌面道具中心经 deskLateralOffset 后仍安全落在书桌内（y < 3.80，远离 3.98 衣柜壁）
      const rightY = -Math.sin(s.heading);
      const propY = s.y + rightY * (s.deskLateralOffset ?? 0);
      expect(propY).toBeLessThan(3.75);
    }

    // 校验 stylizedCharacter 坐姿下双腿 legL/legR 同步随 bodyBob=-0.16 降至 0.50（贴合 SEATED_HIP_HEIGHT=0.42）
    const ch = createStylizedCharacter(OUTFIT_CONFIGS['changda-blue']);
    ch.animate(0.1, { seated: true, activityPose: 'course', onGround: true });
    const legGroups = ch.visual.children.filter(c => c !== ch.upperBody);
    expect(legGroups.length).toBeGreaterThanOrEqual(2);
    expect(legGroups[0].position.z).toBeCloseTo(0.50, 2);
    expect(legGroups[1].position.z).toBeCloseTo(0.50, 2);

    // 起身后双腿准确归位 0.66
    ch.animate(0.1, { seated: false, onGround: true });
    expect(legGroups[0].position.z).toBeCloseTo(0.66, 2);
    expect(legGroups[1].position.z).toBeCloseTo(0.66, 2);
    ch.dispose();
    mgr.dispose();
  });
});

describe('Round 9 First-Stage Fix · #9 汽车取消无敌模式后立刻恢复建筑与人物碰撞', () => {
  it('开启无敌穿墙后切回正常模式，即使存在 BVH 树也建筑保持刚性碰撞，行人只触发轻微减速', () => {
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    // 挂接一个就绪的空 BVH 树模拟实机 bvh.ready === true 环境（验证 useFullBuildings: true 不再跳过 2D 建筑！）
    const bvh = new BvhWorldCollider();
    bvh.addRawTriangles(new Float32Array([
      900, 900, 0, 901, 900, 0, 901, 900, 3,
    ]));
    bvh.build();
    collision.attachBvh(bvh);

    // 1) 无敌态直穿图书馆且高程始终贴地不爬楼顶
    const car = createCarState(-3, 80, 0, 0);
    car.speed = 16;
    for (let i = 0; i < 30; i++) {
      stepCar(car, { forward: 1, steer: 0, run: true, invincible: true }, 0.05, collision, elevation);
    }
    expect(car.y).toBeGreaterThan(100);
    expect(car.z).toBeLessThan(1.0);

    // 2) 取消无敌（invincible: false）后移至图书馆南侧正对建筑：立即与建筑发生碰撞停阻
    const carBack = createCarState(-3, 80, 0, 0);
    carBack.speed = 16;
    for (let i = 0; i < 35; i++) {
      stepCar(carBack, { forward: 1, steer: 0, run: true, invincible: false }, 0.05, collision, elevation);
    }
    expect(carBack.wallHit || carBack.y < 92).toBe(true);

    // 撞到行人减速一次，不应把人当墙。
    const ped = { id: 'ped-block', x: 0, y: 12, radius: 0.36, behavior: 'walk' };
    collision.setDynamicActorsProvider(() => [ped]);
    const carNpc = createCarState(0, 8, 0, 0);
    carNpc.speed = 14;
    let bumped = false;
    for (let i = 0; i < 25; i++) {
      stepCar(carNpc, { forward: 1, steer: 0, run: true, invincible: false }, 0.05, collision, elevation);
      if (!bumped && carNpc.hitActors.length) {
        bumped = true;
        expect(carNpc.hitActors.map(h => h.actor)).toEqual([ped]);
        expect(carNpc.wallHit).toBe(false);
        expect(carNpc.knockDebt).toBeCloseTo(0.1);
        expect(carNpc.knockHold).toBeCloseTo(0.35);
      }
    }
    expect(bumped).toBe(true);
    expect(carNpc.y).toBeGreaterThan(12);
  });
});
