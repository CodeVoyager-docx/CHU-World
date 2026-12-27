import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  FLIGHT_BANNED_INDOOR_IDS,
  SHUTTLE_SCHEDULE,
  isFlightBannedSite,
} from '../../src/world/constants.js';
import { closestPointOnPolygon, createCollisionWorld, pointInPolygon } from '../../src/physics/collision.js';
import { createElevationField } from '../../src/world/elevation.js';
import { createPlayerState, stepSwim, stepWalk } from '../../src/physics/movement.js';
import { createStylizedCharacter } from '../../src/entities/stylizedCharacter.js';
import { VehicleManager } from '../../src/entities/vehicleManager.js';
import {
  ARCHETYPE_DIMS,
  CAR_CATALOG,
  getCatalogCarDriverFit,
} from '../../src/entities/vehicleCatalog.js';
import {
  HIJACK_DIALOGUES,
  SHUTTLE_COS_ALIGHT_LINES,
  SHUTTLE_COS_BOARD_LINES,
  pickHijackLine,
} from '../../src/entities/npcDialogues.js';
import { HijackOrchestrator } from '../../src/entities/hijackSystem.js';
import { NpcManager } from '../../src/entities/npcManager.js';
import {
  CampusClock,
  SHUTTLE_DRIVER_SEAT,
  SHUTTLE_PASSENGER_SEATS,
  ShuttleManager,
  computeShuttleSeatWorldPose,
} from '../../src/entities/shuttleManager.js';
import { CampusLifeManager } from '../../src/entities/campusLifeManager.js';
import { DormAndClassroomManager } from '../../src/world/dormAndClassroom.js';
import { SnakeGameEngine } from '../../src/ui/snakeGameModal.js';
import { drawCampusMap } from '../../src/ui/mapDrawing.js';
import { createCampusIndex, roomPoint } from '../../src/world/campusIndex.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));

describe('Round 6 · U-14 室内禁飞区判定与自动起飞拦截', () => {
  it('宿舍楼 / 四大食堂 / 体育馆与游泳馆 / 1951 商街与创客咖啡全部禁飞；教学楼与图书馆允许飞行', () => {
    const bannedSamples = ['D01', 'D21A', 'D21B', 'D23B', 'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4', 'GYM', 'SWIM', 'B1202005649', 'HS2', 'MAKER_CAFE', 'B255892580', 'B393548955'];
    for (const id of bannedSamples) {
      expect(isFlightBannedSite(id)).toBe(true);
    }
    expect(FLIGHT_BANNED_INDOOR_IDS.length).toBeGreaterThanOrEqual(38);

    const allowedSamples = ['WMA', 'WMB', 'WX1', 'WX2', 'WH1', 'WT', 'LIB', 'LIB-W', 'BC', 'ROAD'];
    for (const id of allowedSamples) {
      expect(isFlightBannedSite(id)).toBe(false);
    }
  });

  it('禁飞室内即使长期悬空下落（forbidAutoFlight: true）也不会自动切入飞行模式', () => {
    const p = createPlayerState(0, 0, 8, 0);
    p.onGround = false;
    p.takeoffZ = 8;
    p.jumpCount = 1;
    p.airborneTime = 2.0;
    p.vz = -3.0;
    stepWalk(p, { forward: 0, strafe: 0, yaw: 0 }, 0.05, null, null, {
      indoorFloorSampler: () => 0,
      floorZ: 0,
      forbidAutoFlight: true,
    });
    expect(p.flying).toBe(false);
    expect(p.flightEntered).toBe(false);
  });
});

describe('Round 6 · R6-EX1 / R6-EX2 / R6-EX3 反向夺车、双车根治与三层防穿模', () => {
  it('R6-EX1：四类载具覆盖 7 阶段深度沉浸对话池且防重机制生效', () => {
    const categories = ['bicycle', 'ebike', 'car', 'shuttle'];
    const stages = ['yell', 'chase', 'closing_in', 'reclaim_player', 'reclaim_empty', 'exhausted', 'giveup'];
    for (const cat of categories) {
      for (const st of stages) {
        expect(HIJACK_DIALOGUES[cat][st].length).toBeGreaterThanOrEqual(5);
        const line = pickHijackLine(cat, st, '小米 SU7 Max', () => 0.1);
        expect(line.length).toBeGreaterThan(6);
        expect(line).not.toContain('{name}');
      }
    }
  });

  it('R6-EX1 / Bugfix：主角抢车前 4 秒免反抢，满 4 秒贴身触发完整反抢演出且 VehicleManager 零报错销毁旧车、NPC 真正坐上车开走', () => {
    const scene = new THREE.Scene();
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    const nm = new NpcManager(scene, meta.data, collision, elevation);
    const victim = nm.carDrivers[0];
    expect(victim).toBeTruthy();

    // 贴身范围收紧验证：离汽车 3.5m 不触发抢车，走到 2.2m 跟前才可抢车
    expect(nm.findNearestHijackable(victim.x + 3.5, victim.y, victim.z)).toBeNull();
    expect(nm.findNearestHijackable(victim.x + 2.2, victim.y, victim.z)?.npc).toBe(victim);

    let reclaimedCalled = false;
    nm.setHijackReclaimHandler((npc, vehInfo) => {
      reclaimedCalled = true;
      expect(npc).toBe(victim);
      expect(vehInfo.occupied).toBe(true);
      return true;
    });

    nm.beginHijackVictim(victim, { keepCarVisible: false });
    const carPos = { x: victim.x + 1.8, y: victim.y, z: victim.z, heading: 0 };
    nm.startVictimChase(victim, {
      vehicleCategory: 'car',
      vehicleName: victim.vehicleName,
      vehicleRef: {
        getPos: () => ({ ...carPos, active: true, occupied: true, speed: 1.2, kind: 'car' }),
      },
    });
    // 前 3.5 秒（70 * 0.05s）即使紧贴车辆也绝不触发反抢！
    for (let i = 0; i < 70; i++) {
      nm.update(0.05, carPos, null, 1280, 720, false);
    }
    expect(reclaimedCalled).toBe(false);

    // 满 4.0 秒后紧贴车门触发反抢
    for (let i = 0; i < 20; i++) {
      nm.update(0.05, carPos, null, 1280, 720, false);
      if (reclaimedCalled) break;
    }
    expect(reclaimedCalled).toBe(true);

    // 验证真实 VehicleManager.reclaimHijackedRecord 零报错销毁活态车壳与车灯 holder
    const fakeRenderer = { scene, vehicleRegistry: { bikes: [], cars: [], bikeTemplates: new Map(), carTemplates: new Map() } };
    const vm = new VehicleManager(fakeRenderer, collision, elevation);
    const hijackedRec = vm.enterHijackedVehicle({ kind: 'car', name: victim.vehicleName, catalogSpec: victim.catalogSpec, ...carPos });
    expect(hijackedRec).toBeTruthy();
    expect(scene.children.includes(hijackedRec.live.mesh)).toBe(true);
    expect(vm.reclaimHijackedRecord(hijackedRec)).toBe(true);
    expect(scene.children.includes(hijackedRec.live.mesh)).toBe(false);
    expect(scene.children.includes(hijackedRec.holder)).toBe(false);

    // 验证反抢演出期间原车壳保持可见且完整三段式开门→拽人→关门，完成后 NPC 真正坐进驾驶位向前驶离
    victim.keepCarVisibleDuringYank = true;
    expect(nm._shouldShowNpcCar(victim, true)).toBe(true);
    const orch = new HijackOrchestrator();
    let opened = false, closed = false, impacted = false, completed = false;
    let maxDoor = 0;
    orch.startReclaim({
      vehicleKind: 'car',
      vehicleName: '小米 SU7 Max',
      vehiclePos: carPos,
      npc: victim,
      occupied: true,
      driverFit: victim.driverFit,
      onDoorOpen: () => { opened = true; },
      onDoorClose: () => { closed = true; },
      onDoorAngle: a => { if (a > maxDoor) maxDoor = a; },
      onImpact: () => { impacted = true; },
      onComplete: () => {
        completed = true;
        nm.completeVictimReclaim(victim, carPos, { wasOccupied: true });
      },
    });
    for (let i = 0; i < 35; i++) orch.update(0.04);
    expect(opened).toBe(true);
    expect(impacted).toBe(true);
    expect(closed).toBe(true);
    expect(completed).toBe(true);
    expect(maxDoor).toBeGreaterThan(0.9);
    expect(victim.behavior).toBe('drive_car');
    expect(victim.seated).toBe(true);
    expect(victim.carMesh.mesh.visible).toBe(true);

    // 夺回后 2.6s 免礼让窗内，哪怕玩家在车旁，NPC 仍立即真正开车向前驶离（位移 > 2m）
    const startX = victim.x, startY = victim.y;
    for (let i = 0; i < 20; i++) nm.update(0.05, { x: startX + 2.5, y: startY, z: 0 }, null, 1280, 720, false);
    expect(Math.hypot(victim.x - startX, victim.y - startY)).toBeGreaterThan(2.0);
    vm.dispose();
    nm.dispose();
  });

  it('R6-EX2：抢走骑行 NPC 电动车/单车后，每帧 update() 与 setOutdoorVisible(true) 均绝不复活原车壳（杜绝两辆车）', () => {
    const scene = new THREE.Scene();
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    const nm = new NpcManager(scene, meta.data, collision, elevation);
    const ebikeNpc = nm.cyclists.find(c => c.isEbike && c.bikeMesh);
    expect(ebikeNpc).toBeTruthy();

    // Bugfix：刚抢走自行车/电动车在拉人演出期间（keepCarVisible: true）原车体保持可见（绝不消失 0.72s），完成后无缝隐藏且不再复活
    nm.beginHijackVictim(ebikeNpc, { keepCarVisible: true });
    expect(nm._shouldShowNpcBike(ebikeNpc, true)).toBe(true);
    expect(ebikeNpc.bikeMesh.mesh.visible).toBe(true);

    // 正在骑车/开车的 NPC 不应被 findNearestTalkable 抢占聊天（确保按 F 优先抢车）
    const activeRider = nm.cyclists.find(c => !c.hijacked && c.behavior === 'cycle');
    if (activeRider) {
      activeRider.talkative = true;
      const talked = nm.findNearestTalkable(activeRider.x, activeRider.y, 1.5, activeRider.z);
      expect(talked?.npc).not.toBe(activeRider);
    }

    nm.finishCarHijackSwap(ebikeNpc);
    expect(ebikeNpc.bikeMesh.mesh.visible).toBe(false);
    nm.startVictimChase(ebikeNpc, {
      vehicleCategory: 'ebike',
      vehicleName: ebikeNpc.vehicleName,
      vehicleRef: { getPos: () => ({ x: ebikeNpc.x + 25, y: ebikeNpc.y, z: 0, active: true, occupied: true, speed: 9.0 }) },
    });

    for (let i = 0; i < 15; i++) {
      nm.update(0.05, { x: ebikeNpc.x + 5, y: ebikeNpc.y, z: 0 }, null, 1280, 720, false);
      expect(ebikeNpc.bikeMesh.mesh.visible).toBe(false);
    }
    nm.setOutdoorVisible(true);
    expect(ebikeNpc.bikeMesh.mesh.visible).toBe(false);

    // 模拟归位恢复后，原车才重新显现
    nm.restoreHijackedNpcVehicle(ebikeNpc);
    expect(ebikeNpc.bikeMesh.mesh.visible).toBe(true);
    nm.dispose();
  });

  it('R6-EX3：全部 33 款品牌汽车驾驶员头顶严格低于车顶内沿且位于座舱内（零穿顶/零穿前挡风玻璃）', () => {
    expect(CAR_CATALOG.length).toBeGreaterThanOrEqual(33);
    for (const spec of CAR_CATALOG) {
      const d = ARCHETYPE_DIMS[spec.archetype];
      const fit = getCatalogCarDriverFit(spec);
      const roofTop = d.groundClear + d.lowerH + d.cabH;
      expect(fit.headTopZ).toBeLessThan(roofTop - 0.05);
      expect(fit.seatZ).toBeGreaterThanOrEqual(d.groundClear);
      expect(Math.abs(fit.seatX)).toBeLessThan(d.cabW * 0.42);
      // 距离前风挡玻璃保留充足空间
      const frontWindshieldY = d.cabY + d.cabL * 0.5;
      expect(frontWindshieldY - fit.seatY).toBeGreaterThan(0.65);
    }
  });
});

describe('Round 6 · R6-EX4 / R6-EX5 / R6-EX6 小白乘员显位、Cos司机拉客与地图全量实显', () => {
  it('R6-EX4 & R6-EX5：小白车具备准确司机位与 6 个后排乘客位；玩家 Cos 司机到站停靠可自动征召并搭载同学', () => {
    const scene = new THREE.Scene();
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    const clock = new CampusClock(9 * 60);
    const sm = new ShuttleManager({ scene }, meta.data, collision, elevation, clock);
    const nm = new NpcManager(scene, meta.data, collision, elevation);
    sm.setNpcManager(nm);

    expect(SHUTTLE_PASSENGER_SEATS.length).toBe(6);
    expect(SHUTTLE_COS_BOARD_LINES.length).toBeGreaterThanOrEqual(5);
    expect(SHUTTLE_COS_ALIGHT_LINES.length).toBeGreaterThanOrEqual(4);

    const bus = sm.buses[0];
    const driverPose = computeShuttleSeatWorldPose(bus, SHUTTLE_DRIVER_SEAT);
    expect(Number.isFinite(driverPose.x)).toBe(true);
    expect(Number.isFinite(driverPose.z)).toBe(true);

    // 将一辆小白抢走并停在第一个小白站点旁，放一名步行同学在 5m 内验证上车落座后排
    const stop0 = sm.stops[0];
    sm.hijackBus(bus);
    bus.x = stop0.x;
    bus.y = stop0.y;
    bus.speed = 0;

    const student = nm.npcs.find(n => !n.bikeMesh && !n.seated && n.role === 'student');
    expect(student).toBeTruthy();
    student.x = stop0.x + 3.0;
    student.y = stop0.y + 1.0;
    student.behavior = 'wait';

    const svc = sm.updatePlayerDriverStopService(bus, 0.6);
    expect(svc?.boarding).toBeGreaterThanOrEqual(1);
    expect(student.behavior).toBe('boarding_shuttle');

    // 直接完成登车入座，验证实时坐标同步到车厢后排座位
    expect(sm.seatNpcPassenger(bus, student, stop0.id)).toBe(true);
    expect(bus.passengers.length).toBe(1);
    expect(student.behavior).toBe('riding_shuttle');
    expect(student.seated).toBe(true);
    expect(Math.hypot(student.x - bus.x, student.y - bus.y)).toBeLessThan(2.5);

    nm.dispose();
    sm.dispose();
  });

  it('R6-EX6：地图绘制完全移除「已脱离轨迹 / 脱轨」文字，并实时渲染整支小白车队的位置', () => {
    const index = createCampusIndex(meta);
    const drawnTexts = [];
    let arcCalls = 0;
    const fakeCtx = {
      save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {}, rect() {}, roundRect() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
      arc() { arcCalls++; }, fill() {}, stroke() {}, translate() {}, rotate() {},
      setLineDash() {}, drawImage() {},
      measureText: t => ({ width: String(t).length * 8 }),
      fillText(t) { drawnTexts.push(String(t)); },
      strokeText() {},
      fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '', lineCap: '', lineJoin: '',
    };

    const shuttles = Array.from({ length: SHUTTLE_SCHEDULE.BUS_COUNT }, (_, i) => ({
      id: `shuttle-${i + 1}`,
      name: `小白 ${i + 1} 号`,
      x: -100 + i * 30,
      y: 20,
      heading: 0,
      operating: i < 4, // 刻意模拟部分收车状态，地图仍应全量显示
      hijacked: i === 1,
      controlledByPlayer: i === 1,
      offRoutePos: i === 1 ? { x: -70, y: 20 } : null,
      offRouteTrail: i === 1 ? [{ x: -70, y: 20 }, { x: -60, y: 25 }] : [],
      trail: [{ x: -100 + i * 30, y: 20 }],
    }));

    const fakeCamera = {
      toScreen: (x, y, w, h) => [w / 2 + (x + 100) * 0.9, h / 2 - (y - 20) * 0.9],
    };
    drawCampusMap(fakeCtx, 1200, 800, fakeCamera, index.mapModel, {
      compact: false,
      shuttles,
    });

    expect(drawnTexts.some(t => /脱离轨迹|脱轨/.test(t))).toBe(false);
    expect(drawnTexts.some(t => t.includes('小白2号·我在开'))).toBe(true);
    expect(drawnTexts.filter(t => t.startsWith('小白'))).toHaveLength(SHUTTLE_SCHEDULE.BUS_COUNT);
    expect(arcCalls).toBeGreaterThan(0);
  });
});

describe('Round 6 · U-21 六大校园生活 F 键交互核心逻辑', () => {
  it('垃圾桶扔垃圾 / 花坛浇水（含 10s 单点冷却）/ 全校水池（湖泊+水景+游泳馆）上下水与游泳物理全通', () => {
    const scene = new THREE.Scene();
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    const life = new CampusLifeManager(scene, collision, elevation, {
      trashcanAnchors: [{ x: 10, y: 10, z: 0 }],
      flowerAnchors: [{ x: 25, y: 25, z: 0, name: '逸夫花坛' }],
    });

    // 1) 垃圾桶 Z 高程过滤与抛投
    expect(life.findNearestTrashcan(10.5, 10, 0)).toBeTruthy();
    expect(life.findNearestTrashcan(10.5, 10, 5.0)).toBeNull();
    expect(life.throwTrash({ x: 10.5, y: 10, z: 0 }, life.trashcans[0])).toBe(true);

    // 2) 花坛浇水与 10s 单点冷却
    const spot = life.findNearestWaterSpot(25.5, 25, 0);
    expect(spot).toBeTruthy();
    expect(life.startWatering({ x: 25.5, y: 25, z: 0 }, 0, spot.spot).ok).toBe(true);
    expect(life.startWatering({ x: 25.5, y: 25, z: 0 }, 0, spot.spot).reason).toBe('cooldown');

    // 3) 游泳：移除所有喷泉，仅保留天然湖泊（明远湖/修远湖/东侧园林）与游泳馆；支持按 F 或跳跃入水、触边前进即上岸
    expect(life.outdoorPools.some(p => /喷泉|水景/.test(p.name))).toBe(false);
    expect(life.outdoorPools.length).toBe(3); // 修远湖 + 明远湖 + 东侧园林水面
    // 图书馆门口南广场喷泉不可下水
    expect(life.findSwimEntry(-5, -6, 0, 'roam', null)).toBeNull();
    expect(life.findPoolContaining(-5, -6, 0, 'roam', null)).toBeNull();

    const lake = life.outdoorPools.find(p => p.name.includes('明远湖'));
    expect(lake).toBeTruthy();
    const edgePt = lake.polygon[0][0];
    const swimIn = life.findSwimEntry(edgePt[0], edgePt[1], 0, 'roam', null);
    expect(swimIn?.kind).toBe('swim-enter');
    // 验证跳跃落入明远湖内自动触发入水
    expect(life.findPoolContaining(swimIn.entryPos.x, swimIn.entryPos.y, 0.1, 'roam', null)?.pool?.id).toBe(lake.id);

    const indoorPool = life.findSwimEntry(-1000, -150, 0, 'indoor-roam', 'SWIM');
    expect(indoorPool?.pool?.id).toBe('swim-hall-pool');

    const p = createPlayerState(swimIn.entryPos.x, swimIn.entryPos.y, swimIn.entryPos.z, 0);
    p.swimming = true;
    for (let i = 0; i < 12; i++) {
      stepSwim(p, { forward: 1, strafe: 0, run: true, yaw: 0 }, 0.05, lake, pointInPolygon, closestPointOnPolygon);
    }
    expect(p.actualSpeed).toBeGreaterThan(0);
    // 前进自由泳吃水抬高齐水面（高于 -0.55m），绝不深埋只露脑袋
    expect(p.z).toBeGreaterThan(lake.waterZ - 0.55);
    // 严格约束于湖泊多边形内，绝不越界到马路
    expect(life.isInsidePool(p.x, p.y, lake, 0)).toBe(true);

    // 验证自由泳全身动作细节（俯卧水面、身体转肩滚转、周期侧头换气）
    const ch = createStylizedCharacter();
    let maxRoll = 0;
    let maxHeadYaw = 0;
    let minPitch = 0;
    for (let i = 0; i < 60; i++) {
      ch.animate(0.04, { swimming: true, moving: true, running: false, speed: 2.6, onGround: false });
      ch.root.traverse(obj => {
        if (obj.rotation) {
          if (obj.rotation.x < minPitch) minPitch = obj.rotation.x;
          if (obj.rotation.x < -0.9) maxRoll = Math.max(maxRoll, Math.abs(obj.rotation.y));
          if (obj.position && Math.abs(obj.position.z - 0.62) < 0.2) {
            maxHeadYaw = Math.max(maxHeadYaw, Math.abs(obj.rotation.z));
          }
        }
      });
    }
    expect(minPitch).toBeLessThan(-1.2);
    expect(maxRoll).toBeGreaterThan(0.15);
    expect(maxHeadYaw).toBeGreaterThan(0.25);
    ch.dispose();

    const swimOut = life.findSwimExit(edgePt[0], edgePt[1], lake, 2.5);
    expect(swimOut?.kind).toBe('swim-exit');
    life.dispose();
  });

  it('宿舍隔墙防穿进隔壁宿舍 + 第一人称视线对准原版电脑/床铺交互 + 体育馆篮球', () => {
    const scene = new THREE.Scene();
    const bvh = new BvhWorldCollider();
    const collision = createCollisionWorld(meta.data);
    collision.attachBvh(bvh);
    const mgr = new DormAndClassroomManager(scene, collision);
    const index = createCampusIndex(meta);

    // 真实加载朝晖园 11 号公寓（图 1 场景 D11 1F）全部房间
    const d11Rooms = index.getRoomsForSiteFloor('D11', 1);
    expect(d11Rooms.length).toBeGreaterThanOrEqual(4);
    const r0 = d11Rooms[0].row ?? d11Rooms[0];
    mgr.setupGenericDormInterior('D11', { level: 1, x: r0[3], y: r0[4], z: r0[5] }, d11Rooms);
    expect(mgr._dormBlockers.length).toBeGreaterThanOrEqual(d11Rooms.length * 7);
    expect(mgr._computers.length).toBe(d11Rooms.length * 4);
    expect(mgr._beds.length).toBe(d11Rooms.length * 4);

    // 1) 防穿墙断言：从 1 号宿舍过道尝试硬穿左侧隔墙 (lx = -1.78) 进隔壁，必须被动态隔墙挡回
    const [inX, inY, inZ] = roomPoint(r0, -1.35, 3.0, 0);
    const [wallX, wallY] = roomPoint(r0, -1.85, 3.0, 0);
    const resWall = bvh.resolveCapsule(wallX, wallY, inZ, 0.34, 1.65, { indoor: true, prevX: inX, prevY: inY });
    expect(resWall.hit).toBe(true);

    // 2) 第一人称视线对准测试：站在 1 号宿舍过道中央，镜头分别瞄准 1 号电脑与 1 号上铺床铺
    const [eyeX, eyeY, eyeZ] = roomPoint(r0, 0, 1.65, 1.54);
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
    cam.position.set(eyeX, eyeY, eyeZ);

    const pc0 = mgr._computers[0];
    cam.lookAt(pc0.x, pc0.y, pc0.targetZ);
    cam.updateMatrixWorld(true);
    const hitPc = mgr.getDormGazeInteract(cam, eyeX, eyeY, inZ, true);
    expect(hitPc?.kind).toBe('computer');

    const bed0 = mgr._beds[0];
    cam.lookAt(bed0.x, bed0.y, bed0.targetZ);
    cam.updateMatrixWorld(true);
    const hitBed = mgr.getDormGazeInteract(cam, eyeX, eyeY, inZ, true);
    expect(hitBed?.kind).toBe('bed');

    mgr.setupGymInterior('GYM', { level: 1, x: -1074, y: -144, z: 0 });
    expect(mgr._basketballs.length).toBe(3);
    const b0 = mgr._basketballs[0];
    expect(mgr.getBasketballInteract(b0.x + 0.5, b0.y, 0)?.kind).toBe('basketball');
    expect(mgr.bounceBasketball(0, 0)).toBe(true);
    mgr.update(0.1);
    expect(b0.z).toBeGreaterThan(0.2);

    mgr.dispose();
    expect(mgr._basketballs.length).toBe(0);
  });

  it('宿舍电脑内置贪吃蛇引擎：下一拍转向队列防 180° 自杀、食物永不刷在蛇身上、吃食物涨分', () => {
    const engine = new SnakeGameEngine(16, () => 0.25);
    // 初始朝右，直接按左必须被拒绝（防 180° 自杀）
    expect(engine.queueDirection('left')).toBe(false);
    // 同拍连续按 上→左，队列按拍依次执行，不会立刻 180° 撞死
    expect(engine.queueDirection('up')).toBe(true);
    expect(engine.queueDirection('left')).toBe(true);
    const r1 = engine.step();
    expect(r1.gameOver).toBe(false);
    const r2 = engine.step();
    expect(r2.gameOver).toBe(false);

    // 放食物在正前方验证吃食物涨分且新食物不在蛇身上
    const head = engine.snake[0];
    engine.food = { x: head.x + engine.dir.x, y: head.y + engine.dir.y };
    const r3 = engine.step();
    expect(r3.ate).toBe(true);
    expect(engine.score).toBe(10);
    expect(engine.snake.some(s => s.x === engine.food.x && s.y === engine.food.y)).toBe(false);
  });
});
