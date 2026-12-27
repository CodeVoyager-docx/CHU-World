import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CameraController } from '../../src/camera/cameraController.js';
import { decodeChunk } from '../../src/world/assetLoader.js';
import { ENTERABLE_ID_SET, SHUTTLE_SCHEDULE } from '../../src/world/constants.js';
import { createCampusIndex } from '../../src/world/campusIndex.js';
import { IndoorManager } from '../../src/world/indoorManager.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { createElevationField } from '../../src/world/elevation.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { stripBakedShuttleDriver } from '../../src/world/campusRenderer.js';
import { LofiMusicPlayer } from '../../src/world/dormAndClassroom.js';
import { PlayerAvatar } from '../../src/entities/stylizedCharacter.js';
import { CampusClock, ShuttleManager } from '../../src/entities/shuttleManager.js';
import { NpcManager } from '../../src/entities/npcManager.js';
import { HijackOrchestrator } from '../../src/entities/hijackSystem.js';
import {
  CAR_CATALOG,
  EBIKE_CATALOG,
  FirstPersonCockpitRig,
  SHARED_VEH_BOX,
  createCatalogCarMesh,
  createCatalogEbikeMesh,
  getCatalogStats,
} from '../../src/entities/vehicleCatalog.js';
import { drawCampusMap } from '../../src/ui/mapDrawing.js';
import { installFakeDocument } from './testDoubles.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));
const manifest = JSON.parse(readFileSync(new URL('../../public/assets/manifest.json', import.meta.url), 'utf8'));

function decodeSpecByIndex(targetIdx) {
  let first = 0;
  for (const entry of manifest.geo) {
    const hi = entry.last;
    if (targetIdx >= first && targetIdx <= hi) {
      const buf = gunzipSync(readFileSync(new URL(`../../public/assets/${entry.file}`, import.meta.url)));
      let found = null;
      decodeChunk(buf, meta.items, first, hi, (spec, xyz, col, ind) => {
        if (meta.items.indexOf(spec) === targetIdx) found = { spec, xyz, col, ind };
      });
      return found;
    }
    first = hi + 1;
  }
  return null;
}

let restoreDoc;
beforeAll(() => { restoreDoc = installFakeDocument(); });
afterAll(() => { restoreDoc?.(); });

describe('Round 4 原定项：门线瞬切、状态同步与第一人称全场景体验（U-06 / U-18 / P2-20 / P3-12~14）', () => {
  it('U-06：公路学院与 1951 1/2/3/5 号楼 2F 全部开放进入，门线退出滞回 ≤ 0.5m', () => {
    const index = createCampusIndex(meta);
    const collision = createCollisionWorld(meta.data);
    const indoor = new IndoorManager(null, index, collision);

    expect(ENTERABLE_ID_SET.has('ROAD')).toBe(true);
    expect(indoor.getBuildingFloors('ROAD')?.floors?.length).toBeGreaterThanOrEqual(1);

    // 1951 1/2/3/5 号楼均补齐 2F 逻辑楼层（z ≈ 4.65m）
    for (const id of ['B1202005649', 'HS2', 'B1202005653', 'B1202005652']) {
      const info = indoor.getBuildingFloors(id);
      expect(info?.floors?.some(f => f.level === 2)).toBe(true);
    }

    // 跨出建筑外沿 0.45m 即触发 checkAutoExit（消除旧 >1.25m 延迟）
    const cafeSite = index.byId.get('MAKER_CAFE');
    expect(indoor.checkAutoExit({ x: -121.5, y: -71.5, z: 0 }, cafeSite)).toBe(false);
    expect(indoor.checkAutoExit({ x: -121.5, y: -75.05, z: 0 }, cafeSite)).toBe(true);
  });

  it('P2-20 & P3-12：室内滚轮切第一人称同步锁定状态，第一人称抛物线传送落地无缝衔接', () => {
    const cam = new THREE.PerspectiveCamera(53, 16 / 9, 0.1, 10000);
    const ctrl = new CameraController(cam, { elevation: () => 0 });
    ctrl.setMode('indoor-roam', { comfortStyle: 'semi-top' });
    expect(ctrl.indoorUserLocked).toBe(false);
    for (let i = 0; i < 8; i++) ctrl.handleWheel(-400);
    expect(ctrl.viewMode).toBe('first');
    expect(ctrl.indoorViewPreset).toBe('first');
    expect(ctrl.indoorUserLocked).toBe(true);

    // P3-12：第一人称抛物线传送终点对齐第一人称眼位（to.z + 1.56）与目标 FOV，无次帧瞬移
    ctrl.setMode('roam');
    ctrl.setViewMode('first');
    ctrl.firstBlend = 1;
    ctrl.startTeleportFlight({ from: { x: 0, y: 0, z: 0 }, to: { x: 40, y: 20, z: 0 }, targetYaw: 0, duration: 0.5 });
    for (let i = 0; i < 35; i++) ctrl.updateTeleportFlight(1 / 60);
    expect(ctrl.isTeleporting()).toBe(false);
    const endPos = cam.position.clone();
    ctrl.update(1 / 60, { playerPos: { x: 40, y: 20, z: 0 } });
    expect(cam.position.distanceTo(endPos)).toBeLessThan(0.25);
  });

  it('U-18 & P3-14：载具第一人称前移防黑屏 + 前景座舱 + 落座三件套实时音乐平板且换装不丢失', () => {
    const cam = new THREE.PerspectiveCamera(53, 16 / 9, 0.1, 10000);
    const ctrl = new CameraController(cam, { elevation: () => 0 });
    ctrl.setViewMode('first');
    ctrl.firstBlend = 1;
    ctrl.update(1 / 60, { playerPos: { x: 0, y: 0, z: 0 }, vehicle: 'car', vehicleHeading: 0 });
    expect(cam.position.y).toBeCloseTo(0.55, 2);
    expect(cam.position.z).toBeCloseTo(1.36, 2);

    ctrl.update(1 / 60, { playerPos: { x: 0, y: 0, z: 0 }, vehicle: 'shuttle', vehicleHeading: 0 });
    expect(cam.position.y).toBeCloseTo(1.15, 2);
    expect(cam.position.z).toBeCloseTo(2.02, 2);

    const scene = new THREE.Scene();
    const rig = new FirstPersonCockpitRig(scene);
    rig.update({ visible: true, kind: 'car', x: 0, y: 0, z: 0, heading: 0, steer: 0.4, bodyColor: 0xdc141c });
    expect(rig.root.visible).toBe(true);
    expect(rig.carGroup.visible).toBe(true);
    rig.dispose();

    const avatar = new PlayerAvatar(scene);
    avatar.setSeatProps({ deskProp: 'studyTrio', hasHeadphones: true });
    avatar.setFirstPerson(true);
    expect(avatar.visual.visible).toBe(false);
    expect(avatar.character.deskPropGroup.visible).toBe(true);

    // P3-14：落座期间切换穿搭仍保留桌面三件套与耳机
    avatar.setOutfit('m-denim');
    expect(avatar.character.deskPropGroup.visible).toBe(true);
    expect(avatar.character.headphonesGroup.visible).toBe(true);

    const lofi = new LofiMusicPlayer();
    const st = lofi.getPlaybackState(1000);
    expect(st.trackTitle.length).toBeGreaterThan(2);
    expect(st.levels).toHaveLength(8);
    expect(avatar.updateDeskTablet({ ...st, playing: true, mode: 'music' })).toBe(true);
    avatar.dispose();
  });
});

describe('Round 4 室外景观防穿模与小白烘焙司机剔除', () => {
  it('583 广场网格升至 LOD 3 且不跳过 0.36m–1.5m 的水渠条凳、1951 喷泉环与绿篱花坛', () => {
    const decoded = decodeSpecByIndex(583);
    expect(decoded).toBeTruthy();
    const bvh = new BvhWorldCollider();
    const idMat = new THREE.Matrix4().makeTranslation(decoded.spec.c[0], decoded.spec.c[1], decoded.spec.c[2]);
    bvh.addSpecMesh(decoded.spec, decoded.xyz, decoded.ind, [idMat]);
    bvh.build();
    expect(bvh.ready).toBe(true);
    // 含条凳 + 1951 喷泉圆台 + 绿篱花坛，有效墙体三角面远高于旧 LOD 0 (<100)
    expect(bvh._triCount).toBeGreaterThan(1500);
    bvh.dispose();
  });

  it('690 双折门小白精准剔除原烘焙写实司机三角面且保持 cuts 结构不变', () => {
    const decoded = decodeSpecByIndex(690);
    expect(decoded).toBeTruthy();
    const res = stripBakedShuttleDriver(decoded.spec, decoded.xyz, decoded.col, decoded.ind);
    expect(res.removed).toBeGreaterThan(500);
    expect(res.ind.length).toBe(decoded.ind.length);
  });
});

describe('Round 4 模块 E：33 款主流品牌汽车 + 10 款品牌电动车独立建模库', () => {
  it('覆盖 ≥30 款主流品牌汽车与 ≥10 款主流品牌电动车，且单车 dispose 不破坏共享几何', () => {
    expect(CAR_CATALOG.length).toBeGreaterThanOrEqual(30);
    expect(EBIKE_CATALOG.length).toBeGreaterThanOrEqual(10);

    const stats = getCatalogStats();
    for (const brand of ['比亚迪', '奔驰', '法拉利', '特斯拉', '小米', '蔚来', '理想', '小鹏', '腾势', '沃尔沃', '问界', '智界', '尊界', '大众', '北京现代', '玛莎拉蒂']) {
      expect(stats.carBrands).toContain(brand);
    }
    for (const brand of ['雅迪', '爱玛', '绿驹', '绿源', '小牛', '九号']) {
      expect(stats.ebikeBrands).toContain(brand);
    }

    const scene = new THREE.Scene();
    for (const spec of CAR_CATALOG) {
      const car = createCatalogCarMesh(spec);
      scene.add(car.mesh);
      car.setPose(10, 20, 0, 0.5);
      expect(car.mesh.children.length).toBeGreaterThanOrEqual(10);
      car.dispose();
    }
    for (const spec of EBIKE_CATALOG) {
      const eb = createCatalogEbikeMesh(spec);
      scene.add(eb.mesh);
      eb.setPose(5, 8, 0, -0.3);
      expect(eb.mesh.children.length).toBeGreaterThanOrEqual(8);
      eb.dispose();
    }
    expect(SHARED_VEH_BOX.attributes.position.count).toBeGreaterThan(0);
  });
});

describe('Round 4 GTA 抢车、5 辆统一像素司机小白、25 辆汽车 NPC 与地图动态轨迹', () => {
  it('小白车等距发车且配备统一像素风司机，抢走后脱轨自由驾驶并在离车 30s 后归位', () => {
    const scene = new THREE.Scene();
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    const clock = new CampusClock(10 * 60);
    const mgr = new ShuttleManager({ scene, vehicleRegistry: {} }, meta.data, collision, elevation, clock);

    expect(SHUTTLE_SCHEDULE.BUS_COUNT).toBe(5);
    expect(mgr.buses).toHaveLength(SHUTTLE_SCHEDULE.BUS_COUNT);
    mgr.buses.forEach((b, i) => expect(b.distance).toBeCloseTo(i * mgr.loop.totalLength / 5));
    expect(mgr.buses.every(b => Boolean(b.driverChar))).toBe(true);

    const bus = mgr.buses[1]; // 避开 0 号站初始 8s 停靠，验证巡航中动态尾迹采样
    for (let i = 0; i < 30; i++) mgr.update(0.2, { x: 999, y: 999, z: 0 });
    expect(bus.trail.length).toBeGreaterThan(2);

    // 抢走小白车脱轨自由驾驶
    const origPos = { x: bus.x, y: bus.y };
    mgr.hijackBus(bus);
    expect(bus.hijacked).toBe(true);
    expect(bus.offRoutePos).toEqual(origPos);
    mgr.syncHijackedBus(bus, { x: origPos.x + 12, y: origPos.y + 8, z: 0, heading: 0.4, speed: 8 });
    expect(bus.offRouteTrail.length).toBeGreaterThanOrEqual(2);

    // 验证地图绘制带动态轨迹与已脱离轨迹标注不抛错
    const fakeCtx = {
      save() {}, restore() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
      closePath() {}, stroke() {}, fill() {}, arc() {}, translate() {}, rotate() {},
      setLineDash() {}, rect() {}, roundRect() {}, fillText() {},
      measureText: t => ({ width: String(t).length * 8 }),
      createRadialGradient: () => ({ addColorStop() {} }),
    };
    const markers = mgr.getMapMarkers();
    expect(markers[1].hijacked).toBe(true);
    expect(markers[1].offRoutePos).toBeTruthy();
    expect(() => drawCampusMap(fakeCtx, 400, 300, {
      scale: 0.3,
      toScreen: (x, y) => [200 + x * 0.3, 150 - y * 0.3],
      visibleBounds: () => ({ minX: -1500, maxX: 1500, minY: -1500, maxY: 1500 }),
    }, { sites: [], stations: [] }, {
      shuttles: markers,
      shuttleLoop: mgr.loop,
      showShuttleRoute: true,
    })).not.toThrow();

    // 下车后停放满 30s 自动归位恢复环线运营
    mgr.releaseHijackedBus(bus);
    expect(bus.status).toBe('parked_offroute');
    for (let i = 0; i < 65; i++) mgr.update(0.5, { x: bus.x + 2, y: bus.y, z: 0 });
    expect(bus.hijacked).toBe(false);
    expect(bus.offRoutePos).toBeNull();
    mgr.buses.forEach((b, i) => mgr._parkBusAtDepot(b, i));
    for (const [parity, offsets] of [[0, [-6.5, 0, 6.5]], [1, [-3.25, 3.25]]]) {
      const parked = mgr.getMapMarkers().filter((_, i) => i % 2 === parity);
      expect(parked.map(b => b.x)).toEqual(offsets.map(dx => mgr.stops[parity * 2].x + dx));
    }
    mgr.dispose();
  });

  it('25 辆动态巡航汽车 NPC、GTA 拉人下车演出、受害者追击 → 蹲下喘气（零穿地）→ 自动放弃全闭环', () => {
    const scene = new THREE.Scene();
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    const npcMgr = new NpcManager(scene, meta.data, collision, elevation);

    expect(npcMgr.carDrivers).toHaveLength(25);
    const targetCar = npcMgr.carDrivers[0];
    const hit = npcMgr.findNearestHijackable(targetCar.x + 1.5, targetCar.y, targetCar.z);
    expect(hit).toBeTruthy();
    expect(hit.kind).toBe('car');
    expect(hit.isHijack).toBe(true);

    // R5-EX4：小轿车抢车演出升级为 1.15s 三段式开门→拽人倒地→关门
    const orch = new HijackOrchestrator();
    let impacted = false;
    let doorOpened = false;
    let doorClosed = false;
    let maxDoorAngle = 0;
    let completed = false;
    const victim = npcMgr.beginHijackVictim(targetCar, { keepCarVisible: true });
    orch.start({
      vehicleKind: 'car',
      vehicleName: hit.name,
      vehiclePos: { x: hit.x, y: hit.y, z: hit.z, heading: hit.heading },
      playerStart: { x: hit.x + 1.5, y: hit.y, z: hit.z },
      victimNpc: victim,
      onDoorOpen: () => { doorOpened = true; },
      onDoorClose: () => { doorClosed = true; },
      onDoorAngle: a => {
        maxDoorAngle = Math.max(maxDoorAngle, a);
        victim.carMesh?.setDoorOpen?.(a);
      },
      onImpact: () => { impacted = true; },
      onComplete: () => {
        completed = true;
        npcMgr.finishCarHijackSwap(victim);
        npcMgr.startVictimChase(victim, {
          vehicleRef: { getPos: () => ({ x: victim.x + 62, y: victim.y, z: 0, active: true, occupied: true }) },
          vehicleCategory: 'car',
          vehicleName: hit.name,
        });
      },
    });
    for (let i = 0; i < 42; i++) orch.update(0.03);
    expect(doorOpened).toBe(true);
    expect(impacted).toBe(true);
    expect(doorClosed).toBe(true);
    expect(maxDoorAngle).toBeGreaterThan(1.0);
    expect(completed).toBe(true);
    expect(victim.behavior).toBe('chase_hijacker');

    // 追击拉远超过新阈值（55m）后切入蹲下喘气（exhausted）并检验双脚不穿地
    const playerNear = { x: victim.x + 5, y: victim.y, z: 0 };
    npcMgr.update(0.1, playerNear, null, 1280, 720, false);
    expect(victim.behavior).toBe('exhausted');
    for (let i = 0; i < 30; i++) {
      victim.character.animate(1 / 60, { moving: false, onGround: true, activityPose: 'exhausted' });
    }
    victim.character.root.position.set(0, 0, 0);
    victim.character.root.updateMatrixWorld(true);
    let minZ = Infinity;
    victim.character.root.traverse(c => {
      if (!c.isMesh) return;
      for (let p = c; p; p = p.parent) if (p.visible === false) return;
      const box = new THREE.Box3().setFromObject(c);
      if (box.min.z < minZ) minZ = box.min.z;
    });
    expect(minZ).toBeGreaterThanOrEqual(-0.02);

    // 喘气 5.4s 后自动放弃追击
    for (let i = 0; i < 130; i++) {
      npcMgr.update(0.05, { x: victim.x + 5, y: victim.y, z: 0 }, null, 1280, 720, false);
    }
    expect(victim.gaveUp).toBe(true);
    expect(victim.behavior).not.toBe('chase_hijacker');
    expect(victim.behavior).not.toBe('exhausted');
    npcMgr.dispose();
  });
});
