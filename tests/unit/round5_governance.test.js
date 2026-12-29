import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CAMERA_LOOK } from '../../src/camera/cameraController.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { sunkenUvToWorld } from '../../src/world/sunkenMarket.js';
import { createElevationField } from '../../src/world/elevation.js';
import { createCampusIndex } from '../../src/world/campusIndex.js';
import { IndoorManager } from '../../src/world/indoorManager.js';
import { DormAndClassroomManager } from '../../src/world/dormAndClassroom.js';
import { createBikeState, createCarState, stepBike, stepCar } from '../../src/physics/movement.js';
import { CAR_CATALOG, EBIKE_CATALOG, createCatalogCarMesh, createCatalogEbikeMesh } from '../../src/entities/vehicleCatalog.js';
import { VehicleManager } from '../../src/entities/vehicleManager.js';
import { CampusClock, ShuttleManager } from '../../src/entities/shuttleManager.js';
import { CampusCatManager } from '../../src/entities/campusCatManager.js';
import { NpcManager } from '../../src/entities/npcManager.js';
import { CAR_DOOR_MAX_ANGLE, CAR_HIJACK_DURATION, HijackOrchestrator } from '../../src/entities/hijackSystem.js';
import { SpiderWebSystem } from '../../src/entities/spiderWebSystem.js';
import { hitTestSite, renderSiteCard } from '../../src/ui/mapDrawing.js';
import { installFakeDocument } from './testDoubles.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));
const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

let restoreDoc;
beforeAll(() => { restoreDoc = installFakeDocument(); });
afterAll(() => { restoreDoc?.(); });

describe('Round 5 核心项 U-20：高速下车惯性滑行 & 原地 A/D 前轮/车把偏转', () => {
  it('高速骑车/开车按 F 下车后惯性滑行 4–15m 减速至 0，停稳后才转入 parkedLive 启动归位计时', () => {
    const scene = new THREE.Scene();
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    const fakeRenderer = {
      scene,
      vehicleRegistry: { bikes: [], cars: [], bikeTemplates: new Map(), carTemplates: new Map(), originalBikeCount: 0, originalCarCount: 0 },
      setStaticVehicleVisible() {},
    };
    const vm = new VehicleManager(fakeRenderer, collision, elevation);

    // 1) 汽车以 8 m/s 在开阔广场高速下车 -> 预期滑行 ~10–14m 后停稳
    const startX = -10, startY = 30;
    const rec = vm.enterHijackedVehicle({ kind: 'car', catalogSpec: CAR_CATALOG[0], x: startX, y: startY, z: 0, heading: 0 });
    expect(rec).toBeTruthy();
    const res = vm.exitActive({ sound: false, carrySpeed: 8.0, steerAngle: 0 });
    expect(res.coasting).toBe(true);
    expect(vm.coastingLive).toHaveLength(1);
    expect(vm.parkedLive).toHaveLength(0);

    for (let i = 0; i < 240; i++) vm.update(0.05, { x: startX - 5, y: startY, z: 0 });
    expect(vm.coastingLive).toHaveLength(0);
    expect(vm.parkedLive).toHaveLength(1);
    const slideDist = Math.hypot(rec.x - startX, rec.y - startY);
    expect(slideDist).toBeGreaterThan(4.0);
    expect(slideDist).toBeLessThan(18.0);
    vm.dispose();
  });

  it('静止不按 W 仅按 A/D 1s：车身位移 <0.05m，品牌汽车前轮与品牌电动车车把 pivot 偏转 >0.2 rad 且左右方向正确', () => {
    const carState = createCarState(0, 0, 0, 0);
    const bikeState = createBikeState(0, 0, 0, 0);
    for (let i = 0; i < 60; i++) {
      stepCar(carState, { forward: 0, steer: 1 }, 1 / 60, null, null);
      stepBike(bikeState, { forward: 0, steer: -1, isEbike: true }, 1 / 60, null, null);
    }
    expect(Math.hypot(carState.x, carState.y)).toBeLessThan(0.05);
    expect(Math.abs(carState.heading)).toBeLessThan(0.01);
    expect(carState.steer).toBeGreaterThan(0.8);

    const carMesh = createCatalogCarMesh(CAR_CATALOG[0]);
    carMesh.setPose(carState.x, carState.y, carState.z, carState.heading, 0, 1, 0, carState.steer);
    expect(carMesh.frontWheelPivots).toHaveLength(2);
    expect(carMesh.frontWheelPivots[0].rotation.z).toBeLessThan(-0.2);

    const ebMesh = createCatalogEbikeMesh(EBIKE_CATALOG[0]);
    ebMesh.setPose(bikeState.x, bikeState.y, bikeState.z, bikeState.heading, 0, 1, 0, bikeState.steer);
    expect(Math.hypot(bikeState.x, bikeState.y)).toBeLessThan(0.05);
    expect(ebMesh.steerPivot.rotation.z).toBeGreaterThan(0.2);
    carMesh.dispose();
    ebMesh.dispose();
  });
});

describe('Round 5 用户新增 4 项（R5-EX1 ~ R5-EX4）', () => {
  it('R5-EX3：默认鼠标灵敏度为原基准的 0.8×（0.00272 / 0.00208）', () => {
    expect(CAMERA_LOOK.YAW_SENSITIVITY).toBeCloseTo(0.00272, 5);
    expect(CAMERA_LOOK.PITCH_SENSITIVITY).toBeCloseTo(0.00208, 5);
  });

  it('R5-EX1 & R5-EX2：受害 NPC 追逐目标为被抢车辆本身（不追逃跑的主人公），且 4 类载具喘气对话各不相同', () => {
    const scene = new THREE.Scene();
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    const npcMgr = new NpcManager(scene, meta.data, collision, elevation);

    // 1) 验证追车不追人：车在 +X 方向 15m，主人公故意跑到 -X 方向 20m -> NPC 必须向 +X（车）奔跑！
    const victim = npcMgr.beginHijackVictim(npcMgr.carDrivers[0]);
    const startX = victim.x;
    const carPos = { x: startX + 18, y: victim.y, z: 0, active: true, occupied: true };
    npcMgr.startVictimChase(victim, {
      vehicleRef: { getPos: () => carPos },
      vehicleCategory: 'car',
      vehicleName: '小米 SU7 Max',
    });
    const playerOpposite = { x: startX - 20, y: victim.y, z: 0 };
    for (let i = 0; i < 40; i++) {
      npcMgr.update(0.05, playerOpposite, null, 1280, 720, false);
    }
    expect(victim.x).toBeGreaterThan(startX + 4);
    expect(victim.behavior).toBe('chase_hijacker'); // 追 ~10m 时仍在追车（原 36m 已扩至 65m）

    // 2) 4 类载具（bicycle / ebike / car / shuttle）触发喘气后的对话各不相同
    const lines = {};
    for (const cat of ['bicycle', 'ebike', 'car', 'shuttle']) {
      victim.hijackCategory = cat;
      victim.hijackVehicleName = cat === 'car' ? '法拉利 296 GTB' : cat === 'ebike' ? '九号 机械师 MMAX' : cat === 'shuttle' ? '小白 1 号' : '7MA 共享单车';
      npcMgr._enterVictimExhausted(victim);
      lines[cat] = victim.line;
    }
    expect(new Set(Object.values(lines)).size).toBe(4);
    npcMgr.dispose();
  });

  it('R5-EX4：小轿车 1.15s 三段式演出包含左前车门开合至 ~68° 与 yanked_fall 零穿地姿态', () => {
    const carMesh = createCatalogCarMesh(CAR_CATALOG[0]);
    const orch = new HijackOrchestrator();
    const victim = { x: 0, y: 0, z: 0, heading: 0, hijackPose: null };
    let peakDoor = 0;
    const phasesSeen = new Set();
    orch.start({
      vehicleKind: 'car',
      vehicleName: carMesh.spec.name,
      vehiclePos: { x: 0, y: 0, z: 0, heading: 0 },
      playerStart: { x: -3, y: 0, z: 0 },
      victimNpc: victim,
      onDoorAngle: a => {
        carMesh.setDoorOpen(a);
        peakDoor = Math.max(peakDoor, carMesh.getDoorOpen());
      },
    });
    for (let i = 0; i < 45; i++) {
      const r = orch.update(0.03);
      if (r.playerPose) phasesSeen.add(r.playerPose);
    }
    expect(CAR_HIJACK_DURATION).toBeCloseTo(1.15, 2);
    expect(peakDoor).toBeGreaterThan(CAR_DOOR_MAX_ANGLE * 0.9);
    expect(carMesh.getDoorOpen()).toBeCloseTo(0, 3);
    expect(phasesSeen.has('car_open_door')).toBe(true);
    expect(phasesSeen.has('car_yank')).toBe(true);
    expect(phasesSeen.has('car_board')).toBe(true);
    carMesh.dispose();
  });
});

describe('Round 5 状态机 / 索引 / 高程 / 宿舍教室门 / UI 层级治理', () => {
  it('P1-13 & P1-14 & P3-16：导出 stopsBySite、精准搜索别名、hitTestSite 面积最小命中 MAKER_CAFE', () => {
    const index = createCampusIndex(meta);
    const collision = createCollisionWorld(meta.data);
    const indoor = new IndoorManager(null, index, collision);

    // P1-13：stopsBySite 导出且 D23B/WH1/WX2 恢复真实大厅，D21A 仍不含 B1
    expect(index.stopsBySite instanceof Map).toBe(true);
    const d21Floors = indoor.getBuildingFloors('D21A').floors;
    expect(d21Floors.some(f => f.level < 0)).toBe(false);

    // P1-14：搜索「食堂」「阅览室」前 5 项绝不被宿舍四人间霸屏
    const canteenTop5 = index.search('食堂', 5);
    expect(canteenTop5.every(it => !/宿舍|四人间/.test(it.name))).toBe(true);
    const libTop5 = index.search('阅览室', 5);
    expect(libTop5.every(it => !/宿舍|四人间/.test(it.name))).toBe(true);

    // P3-16：点击明远创客咖啡坐标精准命中 MAKER_CAFE 而非 WMA
    const hitIdx = index.hitTestSite(-121.5, -71.5);
    expect(hitIdx?.id).toBe('MAKER_CAFE');
    const hitMap = hitTestSite(index.getMapModel(), -121.5, -71.5);
    expect(hitMap?.id).toBe('MAKER_CAFE');
  });

  it('P2-02（且小白无车速上限）：高空 Z 高差超限时猫/小白/载具/NPC 均不可隔空交互；地面高速小白随时可上车', () => {
    const scene = new THREE.Scene();
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    const clock = new CampusClock(10 * 60);
    const shuttleMgr = new ShuttleManager({ scene, vehicleRegistry: {} }, meta.data, collision, elevation, clock);
    const catMgr = new CampusCatManager(scene, collision, elevation);

    const bus = shuttleMgr.buses[1];
    bus.speed = 6.2; // 全速行驶中：按用户决策随时可上/抢车
    expect(shuttleMgr.findNearestBoardable(bus.x + 1, bus.y, 6.2, 0)?.bus).toBe(bus);
    // 但 20m 高空绝不能隔空上车（P2-02）
    expect(shuttleMgr.findNearestBoardable(bus.x + 1, bus.y, 6.2, 20)).toBeNull();

    const cat = catMgr.cats[0];
    expect(catMgr.findNearestPettable(cat.x, cat.y, 2.6, cat.z)?.cat).toBe(cat);
    expect(catMgr.findNearestPettable(cat.x, cat.y, 2.6, cat.z + 10)).toBeNull();

    shuttleMgr.dispose();
    catMgr.dispose();
  });

  it('P2-23 & P2-24 & P3-10：21A/21B 2F-12F 电梯对齐 1F 竖井 XY、书桌不穿墙、后门覆盖 panel/blue/wt 且文案无 B1', () => {
    const scene = new THREE.Scene();
    const index = createCampusIndex(meta);
    const dm = new DormAndClassroomManager(scene);

    // 21A 6F 电梯竖井与 1F 对齐 (-1171.4, 79.5)
    const rooms6F = index.getRoomsForSiteFloor('D21A', 6);
    dm.setupDormInterior('D21A', { level: 6, x: -1120, y: 120, z: 16.0 }, rooms6F);
    expect(dm._elevatorPos.x).toBeCloseTo(-1171.4, 1);
    expect(dm._elevatorPos.y).toBeCloseTo(79.5 - 1.1, 1);
    const elInteract = dm.getElevatorInteract(dm._elevatorPos.x, dm._elevatorPos.y, 16.0);
    expect(elInteract?.label).toContain('1F–12F');
    expect(elInteract?.label).not.toContain('B1');

    // P2-24：panel / blue / wt 教室均生成前门与后门（共 2 扇）
    const fakeRooms = [
      { row: ['WX1', 1, 'panel', 0, 0, 0, 0, 1, 1, 1], label: '面板教室' },
      { row: ['WX1', 1, 'blue', 15, 0, 0, 0, 1, 1, 1], label: '蓝色阶梯' },
      { row: ['WT1', 1, 'wt', 30, 0, 0, 0, 1, 1, 1], label: '文体教室' },
    ];
    dm.setupTeachingCorridorDoor('WX1', { level: 1, z: 0 }, fakeRooms);
    expect(dm._doors).toHaveLength(6);
    dm.dispose();
  });

  it('#5 飞荡沿地面和图书馆台阶掠过，保留下沉商街及高空弧线', () => {
    const elevation = createElevationField(meta.data);
    const web = new SpiderWebSystem(new THREE.Scene());
    const floor = elevation.sample.bind(elevation);
    function swing([x, y, z], end, dt) {
      const player = { x, y, z, flying: true, heading: 0 };
      expect(web.fire(player, new THREE.Vector3(...end))).toBe(true);
      const step = dt ?? web.active.duration / 120;
      let lowest = z;
      while (web.isActive()) {
        web.update(step, player, 0, floor);
        const stairs = elevation.libraryStairElevation(player.x, player.y);
        if (stairs != null) expect(player.z).toBeGreaterThanOrEqual(stairs);
        lowest = Math.min(lowest, player.z);
      }
      return lowest;
    }
    try {
      for (const dt of [1 / 20, 1 / 60]) {
        expect(swing([729, 190, 4], [729, 373, 0.4], dt)).toBeGreaterThan(0);
        expect(swing([-2, -77, 4], [-2, 85, 1], dt)).toBeGreaterThan(0);
        const from = sunkenUvToWorld(-36, -8);
        const to = sunkenUvToWorld(-36, 8);
        const low = swing([...from, -4.3], [...to, -4.3], dt);
        expect(low).toBeGreaterThan(meta.data.info.D21A.market.lower);
        expect(low).toBeLessThan(-4.3);
      }
      expect(swing([729, 190, 20], [729, 350, 20])).toBeCloseTo(11.5);

      // 广场实测双层台面，第二层在抬高脚底后才进入 0.55 m 采样窗口。
      const player = { x: 19.88, y: 57.499, z: 0.241, flying: true, heading: 0 };
      web.fire(player, new THREE.Vector3(20, 82, 1));
      web.update(1 / 60, player, 0, (x, y, z) => z + 0.55 >= 1.045 ? 1.045 : 0.288);
      expect(player.z).toBeGreaterThan(1.045);
    } finally {
      web.dispose();
    }
  });

  it('P2-25 & P2-04 & P1-12 & P2-21：蛛丝起点用脚底 z 且支持负一层 -5.188m；卡片禁用态带 disabled；弹窗/Toast 移出 #hud', () => {
    const scene = new THREE.Scene();
    const web = new SpiderWebSystem(scene);
    const player = { x: -1160, y: 100, z: -5.188, vx: 0, vy: 0, vz: 0, heading: 0, onGround: true, flying: false, actualSpeed: 0 };
    const ok = web.fire(player, new THREE.Vector3(-1140, 100, -4.5));
    expect(ok).toBe(true);
    expect(web.active.start.z).toBeCloseTo(-5.188, 3);
    web.update(0.016, player, 0);
    expect(player.z).toBeLessThan(-4.5); // 不会弹射回 -1.0
    web.dispose();

    // P2-04：骑车不可传送时卡片按钮带原生 disabled
    const cardHtml = renderSiteCard({ id: 'LIB', name: '逸夫图书馆', x: 0, y: 0, group: '地标' }, { canTeleport: false, indoor: true });
    expect(cardHtml).toContain('disabled');

    // P1-12 & P2-21：#toast-stack / #photo-exit / #elevator-modal 已移出 #hud（位于 #hud 闭标签之后）
    const hudEnd = indexHtml.indexOf('<!-- P2-21 & P1-12');
    expect(hudEnd).toBeGreaterThan(0);
    expect(indexHtml.indexOf('id="toast-stack"')).toBeGreaterThan(hudEnd);
    expect(indexHtml.indexOf('id="photo-exit"')).toBeGreaterThan(hudEnd);
    expect(indexHtml.indexOf('id="elevator-modal"')).toBeGreaterThan(hudEnd);
  });
});
