import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';

import {
  CORRIDOR_DECK_Z,
  buildCorridorBvhTriangles,
  getCorridorClearanceBoxes,
  getCorridorElevation,
  isPointOnCorridorDeck,
  sampleCorridorArc,
} from '../../src/world/mingyuanCorridorCurve.js';
import { buildCampusIndex } from '../../src/world/campusIndex.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { createElevationField } from '../../src/world/elevation.js';
import { IndoorManager } from '../../src/world/indoorManager.js';
import { CampusClock, ShuttleManager } from '../../src/entities/shuttleManager.js';
import { NpcManager } from '../../src/entities/npcManager.js';
import { createStylizedCharacter, createPixelFaceTexture } from '../../src/entities/stylizedCharacter.js';
import { DormAndClassroomManager, isPlayerInsideDormRoom } from '../../src/world/dormAndClassroom.js';
import { drawCampusMap, MapViewport } from '../../src/ui/mapDrawing.js';
import { CHANGELOG_ENTRIES } from '../../src/ui/changelogData.js';
import { installFakeDocument } from './testDoubles.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));

describe('Round 7/8 Bugfix · #3 明远折廊原地板/原栏杆还原与 Maker Coffee', () => {
  it('原版折廊直段与原拐角高程恒定 0.96m，净空盒宽 <= 2.2m 不罩住原栏杆，台阶坡面 BVH 完备', () => {
    for (let i = 0; i <= 16; i++) {
      const p = sampleCorridorArc(i / 16);
      expect(isPointOnCorridorDeck(p.x, p.y)).toBe(true);
      expect(getCorridorElevation(p.x, p.y)).toBeCloseTo(CORRIDOR_DECK_Z, 3);
    }
    // #3：保留原版实体折廊拐角地板
    expect(isPointOnCorridorDeck(-133.45, -118.0)).toBe(true);
    // 净空豁免盒宽度严格 <= 2.2m，不罩住两侧原版护栏
    const boxes = getCorridorClearanceBoxes();
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    for (const b of boxes) {
      expect(Math.min(b.maxX - b.minX, b.maxY - b.minY)).toBeLessThanOrEqual(2.2);
    }
    const tris = buildCorridorBvhTriangles();
    expect(tris.floorTriangles.length).toBeGreaterThan(20);
    expect(tris.wallTriangles.length).toBeGreaterThan(40);
  });

  it('campusIndex 支持 Maker Coffee / maker 搜索别名且 P2-26 咖啡座位脱离实心桌', () => {
    const idx = buildCampusIndex(meta);
    const hits = idx.search('maker', 8);
    expect(hits.some(h => h.site?.id === 'MAKER_CAFE')).toBe(true);

    const mgr = new DormAndClassroomManager(new THREE.Scene(), null);
    mgr.setupStandardSeats('MAKER_CAFE', { level: 1, z: 0.1 });
    const seats = mgr.getSeatSpots();
    expect(seats.length).toBeGreaterThanOrEqual(1);
    // 原嵌桌坐标 (-125.9, -71.8)，修正后应在桌前椅位 y < -72.5 处
    expect(seats[0].y).toBeLessThan(-72.5);
    mgr.dispose();
  });
});

describe('Round 7/8 Bugfix · #11 树蕙园西南 2F/3F 外部楼梯入口与天行健纯室内楼梯', () => {
  it('FOOD1 撤销 x=508 假门并在西南侧注册经核实的 2F & 3F 入口；FOOD4 彻底移除外部 2F 门洞', () => {
    const idx = buildCampusIndex(meta);
    const collision = createCollisionWorld(meta.data);
    const indoor = new IndoorManager(new THREE.Scene(), idx, collision);

    const f1Doors = indoor.getDoorsForSite('FOOD1');
    expect(f1Doors.some(d => Math.abs(d.lineX - 508.0) < 2 && d.entryLevel === 2)).toBe(false);
    const f1_2f = f1Doors.find(d => d.entryLevel === 2);
    const f1_3f = f1Doors.find(d => d.entryLevel === 3);
    expect(f1_2f).toBeTruthy();
    expect(f1_3f).toBeTruthy();
    expect(indoor._isVerifiedDoor(f1_2f)).toBe(true);
    expect(indoor._isVerifiedDoor(f1_3f)).toBe(true);
    expect(f1_2f.outZ).toBeCloseTo(4.63, 2);
    expect(f1_2f.returnPos.z).toBeCloseTo(4.63, 2);
    expect(f1_3f.outZ).toBeCloseTo(8.95, 2);
    expect(f1_3f.returnPos.z).toBeCloseTo(8.95, 2);

    const f4Doors = indoor.getDoorsForSite('FOOD4');
    expect(f4Doors.some(d => d.entryLevel >= 2)).toBe(false);
  });
});

describe('Round 7 · U-13 1951 近距 NPC 平滑转身正脸朝向玩家', () => {
  it('原本背对玩家的静止 NPC 在 2m 近距下平滑转正，世界正脸法线点积 > 0.8', () => {
    const restore = installFakeDocument();
    try {
      const scene = new THREE.Scene();
      const elevation = createElevationField(meta.data);
      const mgr = new NpcManager(scene, meta.data, null, elevation, { count: 8 });
      const npc = mgr.npcs[0];
      npc.seated = false;
      npc.talkative = false; // 即使非 talkative 也应正脸面对近距玩家
      npc.behavior = 'chat';
      npc.x = 0;
      npc.y = 0;
      npc.z = 0;
      npc.heading = Math.PI; // 初始背朝位于 (0, 2) 的玩家

      for (let i = 0; i < 45; i++) {
        mgr.update(0.05, { x: 0, y: 2.0, z: 0 }, null, 1280, 720, true);
      }
      // 校验 Three.js 世界正脸朝向向量（局部 +Y 经 root.rotation.z = -heading 与 head.rotation.z 变换）
      npc.character.root.updateMatrixWorld(true);
      const faceWorldDir = new THREE.Vector3(0, 1, 0).applyQuaternion(
        npc.character.head.getWorldQuaternion(new THREE.Quaternion()),
      );
      const toPlayer = new THREE.Vector3(0, 1, 0).normalize();
      expect(faceWorldDir.dot(toPlayer)).toBeGreaterThan(0.8);
      mgr.dispose();
    } finally {
      restore();
    }
  });
});

describe('Round 7 · U-25 / P2-29 / P3-17 小白末班回库、防高空逼停与大地图标注', () => {
  it('21:00 末班在途不半路驱赶，离站使用冷却标记不瞬移跳帧，高空飞行不逼停地面小白', () => {
    const restore = installFakeDocument();
    try {
      const clock = new CampusClock(20 * 60 + 59.5);
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const alighted = [];
      const sm = new ShuttleManager(null, meta.data, collision, elevation, clock, {
        onLastTripAlight: (bus, msg) => alighted.push({ bus, msg }),
      });
      const bus = sm.buses[1];
      sm.board(bus);
      // 平滑跨过 21:00 进入末班收班途中，乘客不应半路被踢下车
      clock.minutes = 21 * 60 + 1;
      sm.update(0.05, { x: bus.x, y: bus.y, z: 0 });
      expect(bus.lastTrip).toBe(true);
      expect(alighted.length).toBe(0);

      // P3-17：高空飞行或彩虹桥目标不逼停地面小白
      sm.setYieldTargetsProvider(() => [
        { x: bus.x + Math.sin(bus.heading) * 3.0, y: bus.y + Math.cos(bus.heading) * 3.0, z: 6.5, flying: false, radius: 0.7 },
        { x: bus.x + Math.sin(bus.heading) * 3.0, y: bus.y + Math.cos(bus.heading) * 3.0, z: 0.1, flying: true, radius: 0.7 },
      ]);
      expect(sm._hasForwardObstacle(bus)).toBe(false);

      // P3-17：出站冷却标记生效，无 distance+1.8 跳帧
      bus.dwellTimer = 0.02;
      bus.atStopIndex = 2;
      const distBefore = bus.distance;
      sm.update(0.05, { x: 0, y: 0, z: 0 });
      expect(bus.departedStopIndex).toBe(2);
      expect(Math.abs(bus.distance - distBefore)).toBeLessThan(0.8);
      sm.dispose();
    } finally {
      restore();
    }
  });

  it('P2-29：大地图默认全部筛选（activeSiteIds=null）绘制建筑名称标注', () => {
    const idx = buildCampusIndex(meta);
    const vp = new MapViewport(idx.mapModel.bounds).fit(1000, 700, 36);
    const drawnTexts = [];
    const fakeCtx = {
      save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
      arc() {}, rect() {}, roundRect() {}, fill() {}, stroke() {}, fillRect() {}, setLineDash() {},
      translate() {}, rotate() {}, drawImage() {},
      measureText: t => ({ width: String(t).length * 9 }),
      fillText: t => drawnTexts.push(String(t)),
    };
    drawCampusMap(fakeCtx, 1000, 700, vp, idx.mapModel, {
      activeSiteIds: null,
      labels: true,
      showStations: false,
    });
    expect(drawnTexts.length).toBeGreaterThan(5);
  });
});

describe('Round 7 · R7-EX1 / R7-EX3 / R7-EX4 宿舍房内门禁、第三人称真实睡觉与入座视觉', () => {
  it('R7-EX1：未进入宿舍房间（走廊外/隔壁宿舍）不可触发电脑/床铺/书桌交互', () => {
    const mgr = new DormAndClassroomManager(new THREE.Scene(), null);
    // 构造 1 间朝向 +Y 的标准宿舍房间（原点 (10, 20, 0), angle=0, scale=1）
    const roomRow = ['D11', 1, 'dorm_west', 10, 20, 0, 0, 1, 1, 1];
    mgr.setupGenericDormInterior('D11', { level: 1, z: 0 }, [roomRow]);

    // 站在门外走廊 (10, 19.2, 0) -> 距离很近但 ly = -0.8 < 0.22，不可交互任何房内物品
    expect(isPlayerInsideDormRoom(10, 19.2, 0, mgr._computers[0].roomBound)).toBe(false);
    expect(mgr.getComputerInteract(10, 19.8, 0)).toBeNull();
    expect(mgr.getBedInteract(10, 19.8, 0)).toBeNull();
    expect(mgr.getSeatInteract(10, 19.8, 0)).toBeNull();

    // 跨入房间内部靠近 1 号书桌电脑 (9.18, 21.38, 0) -> ly = 1.38 ∈ [0.22, 5.98]，可正常交互
    expect(isPlayerInsideDormRoom(9.18, 21.38, 0, mgr._computers[0].roomBound)).toBe(true);
    expect(mgr.getComputerInteract(9.18, 21.38, 0)).toBeTruthy();
    expect(mgr.getBedInteract(9.5, 21.8, 0)).toBeTruthy();
    mgr.dispose();
  });

  it('R7-EX3 & R7-EX4：熟睡切闭眼+渐大ZZZ+鼻涕泡；自习写字笔与网课/音乐平板均生效', () => {
    const restore = installFakeDocument();
    try {
      const sleepTex = createPixelFaceTexture(0xf8d7be, 0x2d2420, 'sleep', false);
      const smileTex = createPixelFaceTexture(0xf8d7be, 0x2d2420, 'smile', false);
      expect(sleepTex).toBeTruthy();
      expect(sleepTex).not.toBe(smileTex);

      const ch = createStylizedCharacter({ outfit: 'changda-blue' }, { enableLiveTablet: true });
      // 1) 熟睡态激活闭眼、ZZZ 与鼻涕泡
      ch.animate(0.1, { activityPose: 'sleep_bed', onGround: true });
      expect(ch.sleepEffectsGroup.visible).toBe(true);
      expect(ch.mats.face.map).toBe(sleepTex);
      const zScale0 = ch.sleepZSprites[0].sprite.scale.x;
      ch.animate(0.7, { activityPose: 'sleep_bed', onGround: true });
      const zScale1 = ch.sleepZSprites[0].sprite.scale.x;
      expect(zScale1).not.toBeCloseTo(zScale0, 3);

      // 2) 醒来切回自习态：隐藏熟睡特效，恢复睁眼，显示写字笔
      ch.setSeatProps({ deskProp: 'studyTrio', hasHeadphones: false });
      ch.animate(0.1, { seated: true, activityPose: 'study', onGround: true });
      expect(ch.sleepEffectsGroup.visible).toBe(false);
      expect(ch.handPropPen.visible).toBe(true);
      expect(ch.propDeskPen.visible).toBe(true);

      // 3) 切换网课与听歌：平板动态重绘 + 听歌戴头戴式耳机
      expect(ch.updateDeskTablet({ mode: 'course', courseTitle: '高等数学', progress: 0.25, elapsedSec: 12 })).toBe(true);
      ch.setSeatProps({ deskProp: 'studyTrio', hasHeadphones: true });
      ch.animate(0.1, { seated: true, activityPose: 'music', onGround: true });
      expect(ch.headphonesGroup.visible).toBe(true);
      expect(ch.handPropPen.visible).toBe(false);
      expect(ch.updateDeskTablet({ playing: true, mode: 'music', progress: 0.4, beatPhase: 1.5 })).toBe(true);
      ch.dispose();
    } finally {
      restore();
    }
  });

  it('版本更新记录仅列新增功能，Bug 修复统一概括为「修复了一堆屎山bug」', () => {
    const v2 = CHANGELOG_ENTRIES.find(e => e.version === '2.0.0');
    expect(v2).toBeTruthy();
    const fixGroup = v2.groups.find(g => g.title.includes('修复'));
    expect(fixGroup?.items).toEqual(['修复了一堆屎山bug。']);
  });
});
