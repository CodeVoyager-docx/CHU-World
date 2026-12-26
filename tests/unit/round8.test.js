import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';

import { buildCampusIndex } from '../../src/world/campusIndex.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { createElevationField } from '../../src/world/elevation.js';
import { IndoorManager } from '../../src/world/indoorManager.js';
import { buildCanteenSeatRegistry, SEATED_HIP_OFFSET_Z } from '../../src/world/canteenSeats.js';
import { IndoorNavGrid, buildNpcPortals, stepOutdoorNpcMove } from '../../src/entities/npcNavigation.js';
import { NpcManager } from '../../src/entities/npcManager.js';
import { CampusCatManager, getCatCoatCacheStats } from '../../src/entities/campusCatManager.js';
import {
  PERSONA_CHAINS,
  PERSONA_TYPES,
  countTotalDialogueLines,
  getBumpLine,
  getNpcDialogue,
  resolveSchedulePhase,
} from '../../src/entities/npcDialogues.js';
import { SEATED_HIP_HEIGHT, getSharedCharacterMaterialCount } from '../../src/entities/stylizedCharacter.js';
import { ShuttleManager, CampusClock } from '../../src/entities/shuttleManager.js';
import { installFakeDocument } from './testDoubles.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));

describe('Round 8 · U-11 四大食堂全楼层真实座椅零悬空落座', () => {
  it('四大食堂 1F/2F/3F 均从真实餐桌椅提取座椅，坐姿 NPC 严格贴合绑定座椅且零重复占位', () => {
    const restore = installFakeDocument();
    try {
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const mgr = new NpcManager(new THREE.Scene(), meta.data, collision, elevation, {
        count: 10,
        metaItems: meta.items,
      });

      const cases = [
        ['FOOD1', 1, 0.315, 505, 76],
        ['FOOD1', 2, 4.635, 505, 76],
        ['FOOD1', 3, 8.955, 505, 76],
        ['FOOD2', 1, 0.315, -502, 82],
        ['FOOD2', 2, 4.635, -502, 82],
        ['FOOD2', 3, 8.955, -502, 82],
        ['FOOD3', 1, 0.315, -894, 118],
        ['FOOD3', 2, 4.635, -894, 118],
        ['FOOD3', 3, 8.955, -894, 118],
        ['FOOD4', 1, 0.315, 384, 408],
        ['FOOD4', 2, 5.295, 384, 408],
      ];

      for (const [siteId, level, fz, cx, cy] of cases) {
        mgr.setIndoorScene(siteId, { level, x: cx, y: cy, z: fz, yaw: 0 });
        // 推进 60s 采样断言（30 步 × 2s）
        for (let step = 0; step < 30; step++) {
          mgr.update(2.0, { x: cx, y: cy, z: fz }, null, 1280, 720, false);
          const claimed = new Set();
          for (const npc of mgr.indoorNpcs) {
            if (!npc.seated) continue;
            expect(npc.boundSeatId).toBeTruthy();
            expect(claimed.has(npc.boundSeatId)).toBe(false);
            claimed.add(npc.boundSeatId);
            const seat = mgr.canteenSeatRegistry.getSeatById(npc.boundSeatId);
            expect(seat).toBeTruthy();
            expect(seat.siteId).toBe(siteId);
            expect(seat.floorLevel).toBe(level);
            const horizErr = Math.hypot(npc.x - seat.x, npc.y - seat.y);
            const vertErr = Math.abs((npc.z + SEATED_HIP_HEIGHT) - seat.zSeat);
            expect(horizErr).toBeLessThan(0.35);
            expect(vertErr).toBeLessThan(0.08);
          }
        }
      }
      expect(SEATED_HIP_HEIGHT).toBeCloseTo(SEATED_HIP_OFFSET_Z, 3);
      mgr.dispose();
    } finally {
      restore();
    }
  });

  it('食堂空座已满时绝不触发悬空坐姿，仅站立等待或走动', () => {
    const restore = installFakeDocument();
    try {
      const reg = buildCanteenSeatRegistry(null);
      const f4Seats = reg.getSeatsForFloor('FOOD4', 2);
      expect(f4Seats.length).toBeGreaterThan(0);

      const mgr = new NpcManager(new THREE.Scene(), meta.data, null, null, { count: 8 });
      // 把 FOOD4 2F 全部座位先用外部占位占满，再切入 FOOD4 2F 检查若再次占满时不坐空气
      mgr.setIndoorScene('FOOD4', { level: 2, x: 384, y: 408, z: 5.295, yaw: 0 });
      const allSeats = mgr.canteenSeatRegistry.getSeatsForFloor('FOOD4', 2);
      for (const s of allSeats) s.occupiedBy = 'external-blocker';
      const standingNpc = mgr.indoorNpcs.find(n => !n.seated && n.itinerary?.some(st => st.isCanteenSeat));
      if (standingNpc) {
        const eatStep = standingNpc.itinerary.find(st => st.isCanteenSeat);
        mgr._enterItineraryAction(standingNpc, eatStep);
        expect(standingNpc.seated).toBe(false);
        expect(standingNpc.boundSeatId).toBeNull();
      }
      mgr.dispose();
    } finally {
      restore();
    }
  });
});

describe('Round 8 · P1-15 / P2-30 / P2-31 / U-12 / P3-09 室内解冻、编队同步、避水与防穿墙', () => {
  it('P1-15：室内走廊步行 NPC 不再被室外 containsBuilding 冻结，能正常行走且不穿关闭的教室门', () => {
    const restore = installFakeDocument();
    try {
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const mgr = new NpcManager(new THREE.Scene(), meta.data, collision, elevation, { count: 10 });
      // 进入 21A 1F 宿舍（真实建筑轮廓内，containsBuilding 为真）
      mgr.setIndoorScene('D21A', { level: 1, x: -1176, y: 77, z: 0.27, yaw: 0 });
      const walkers = mgr.indoorNpcs.filter(n => n.behavior === 'walk');
      expect(walkers.length).toBeGreaterThanOrEqual(4);
      const startPos = walkers.map(w => [w.x, w.y]);
      for (let i = 0; i < 60; i++) {
        mgr.update(0.1, { x: -1176, y: 77, z: 0.27 }, null, 1280, 720, false);
      }
      const movedCount = walkers.filter((w, i) => Math.hypot(w.x - startPos[i][0], w.y - startPos[i][1]) > 0.5).length;
      expect(movedCount).toBeGreaterThanOrEqual(3);

      // IndoorNavGrid 严格绕开关门阻挡
      const grid = new IndoorNavGrid({
        centerX: 0, centerY: 0, floorZ: 0, cellSize: 2.0,
        doorBlockers: [{ cx: 0, cy: 0, z0: 0, z1: 2.4, cosY: 1, sinY: 0, halfW: 0.8, halfT: 0.2 }],
      });
      expect(grid.segmentHitsClosedDoor(0, -2, 0, 2)).toBe(true);
      const detour = grid.findPath(0, -4, 0, 4);
      expect(detour).toBeTruthy();
      for (let i = 1; i < detour.length; i++) {
        expect(grid.segmentHitsClosedDoor(detour[i - 1][0], detour[i - 1][1], detour[i][0], detour[i][1], 0.25)).toBe(false);
      }
      mgr.dispose();
    } finally {
      restore();
    }
  });

  it('P2-30：视距外连续推进 180 秒后，全校所有 follow 情侣/小队成员仍紧随领队 <= 3m', () => {
    const restore = installFakeDocument();
    try {
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const mgr = new NpcManager(new THREE.Scene(), meta.data, collision, elevation);
      const followers = mgr.npcs.filter(n => n.behavior === 'follow' && n.squadLeader);
      expect(followers.length).toBeGreaterThanOrEqual(50);

      // 玩家远在校园角落外，推进 180s（每步 0.5s，360 步）
      for (let i = 0; i < 360; i++) {
        mgr.update(0.5, { x: 2500, y: 2500, z: 0 }, null, 1280, 720, false);
      }
      let maxGap = 0;
      for (const f of followers) {
        const gap = Math.hypot(f.x - f.squadLeader.x, f.y - f.squadLeader.y);
        if (gap > maxGap) maxGap = gap;
      }
      expect(maxGap).toBeLessThanOrEqual(3.0);
      mgr.dispose();
    } finally {
      restore();
    }
  });

  it('U-12 & P2-31 & P3-09：动态门线 Portal 覆盖核实大门、室外滑步避水避建筑、小白侧向避让不误卡窄路', () => {
    const idx = buildCampusIndex(meta);
    const collision = createCollisionWorld(meta.data);
    const indoor = new IndoorManager(new THREE.Scene(), idx, collision);
    const portals = buildNpcPortals(indoor);
    expect(portals.length).toBeGreaterThanOrEqual(15);
    expect(portals.some(p => p.siteId === 'LIB')).toBe(true);
    expect(portals.some(p => p.siteId === 'FOOD1')).toBe(true);

    // 室外步进从明远湖北岸陆地朝湖心直走，会被避水拦截或沿岸滑步，绝不落入水中
    const mockNpc = { x: -134, y: -76, z: 0, heading: 0, radius: 0.34, seed: 3 };
    expect(collision.containsWater(mockNpc.x, mockNpc.y)).toBeFalsy();
    for (let i = 0; i < 40; i++) {
      stepOutdoorNpcMove(mockNpc, -134, -115, 1.5, 0.2, { collision });
      expect(collision.containsWater(mockNpc.x, mockNpc.y)).toBeFalsy();
      expect(collision.containsBuilding(mockNpc.x, mockNpc.y)).toBeFalsy();
    }

    // P3-09：距小白中轴 2.4m 的人行道 NPC 不再误逼停小白
    const clock = new CampusClock(9 * 60);
    const sm = new ShuttleManager(null, meta.data, collision, createElevationField(meta.data), clock);
    const bus = sm.buses[0];
    bus.x = 0; bus.y = 0; bus.heading = 0; bus.z = 0.08;
    sm.setYieldTargetsProvider(() => [{ x: 2.4, y: 4.0, z: 0.08, radius: 0.35 }]);
    expect(sm._hasForwardObstacle(bus)).toBe(false);
    sm.setYieldTargetsProvider(() => [{ x: 0.6, y: 4.0, z: 0.08, radius: 0.35 }]);
    expect(sm._hasForwardObstacle(bus)).toBe(true);
    sm.dispose();
  });
});

describe('Round 8 · U-16 千人扩容 + 四级 LOD + 共享材质池 & 56 只美化小猫', () => {
  it('室外常驻 ~1000 名（修远片区重点补强）、零落建筑/水面、共享材质复用、四级 LOD 生效', () => {
    const restore = installFakeDocument();
    try {
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const mgr = new NpcManager(new THREE.Scene(), meta.data, collision, elevation, { metaItems: meta.items });

      expect(mgr.npcs.length).toBeGreaterThanOrEqual(970);
      expect(mgr.npcs.length).toBeLessThanOrEqual(1030);
      expect(mgr.cyclists.length).toBeGreaterThanOrEqual(110);
      expect(mgr.cyclists.length).toBeLessThanOrEqual(135);
      expect(mgr.getMovementStats(false).ratio).toBeGreaterThanOrEqual(0.9);

      // 千人共享材质池总数恒定有界（<320，较未共享 ~16,000 下降 >98%）
      expect(getSharedCharacterMaterialCount()).toBeLessThan(320);

      // 校验地面室外 NPC 零落入水面与建筑内部（地下生活荟 z < -2 除外）
      let inWater = 0;
      let inBuilding = 0;
      let inXiuyuan = 0;
      for (const n of mgr.npcs) {
        if (n.z < -2.0) continue;
        if (collision.containsWater(n.x, n.y)) inWater++;
        if (n.behavior !== 'cycle' && collision.containsBuilding(n.x, n.y)) inBuilding++;
        if (n.x >= -380 && n.x <= -60 && n.y >= -65 && n.y <= 210) inXiuyuan++;
      }
      expect(inWater).toBe(0);
      expect(inBuilding).toBe(0);
      // #6：全图 60m×60m Water-Filling 均匀分布，修远保持合理活力且不再过度堆积
      expect(inXiuyuan).toBeGreaterThanOrEqual(45);
      expect(inXiuyuan).toBeLessThanOrEqual(160);

      // 站在修远广场触发画质联动四级距离 LOD（正常画质 0–38 / 38–85 / 85–145 / >145m）
      mgr.update(0.05, { x: -220, y: 60, z: 0.3 }, null, 1280, 720, true);
      expect(mgr.lodStats.near + mgr.lodStats.mid + mgr.lodStats.far + mgr.lodStats.culled).toBeGreaterThanOrEqual(900);
      expect(mgr.lodStats.culled).toBeGreaterThan(200);
      const farNpc = mgr.npcs.find(n => {
        const d = Math.hypot(n.x - (-220), n.y - 60);
        return d > 86 && d < 144;
      });
      if (farNpc) expect(farNpc.character.getDetailLevel()).toBe(2);

      mgr.dispose();
    } finally {
      restore();
    }
  });

  it('校园小猫扩至 56 只、共享 <=5 份缓存毛色贴图、零落水/建筑/下沉天井且 72m 休眠气泡正常衰减', () => {
    const restore = installFakeDocument();
    try {
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const catMgr = new CampusCatManager(new THREE.Scene(), collision, elevation);

      expect(catMgr.cats.length).toBe(56);
      const cacheStats = getCatCoatCacheStats();
      expect(cacheStats.breeds).toBe(5);
      expect(cacheStats.textures).toBeLessThanOrEqual(5);

      for (const c of catMgr.cats) {
        expect(collision.containsWater(c.x, c.y)).toBeFalsy();
        expect(collision.containsBuilding(c.x, c.y)).toBeFalsy();
        expect(c.mesh.tailPivot).toBeTruthy();
        expect(c.mesh.tailTipPivot).toBeTruthy();
      }

      // 撸猫后瞬移至 200m 外，验证 72m 休眠分支下 bubbleTimer 仍照常衰减归零
      const targetCat = catMgr.cats[0];
      catMgr.pet(targetCat);
      expect(targetCat.bubbleTimer).toBeGreaterThan(2.0);
      for (let i = 0; i < 20; i++) {
        catMgr.update(0.2, { x: targetCat.x + 200, y: targetCat.y + 200, z: 0 }, null, 1280, 720, true);
      }
      expect(targetCat.bubbleTimer).toBe(0);
      catMgr.dispose();
    } finally {
      restore();
    }
  });
});

describe('Round 8 · U-17 12 类持久人设作息与多轮防重对话', () => {
  it('覆盖 12 类人设、每类 >=5 组 3–4 轮连贯链、连续 15 轮对话无逐字重复且无旧小白/误配英文', () => {
    expect(PERSONA_TYPES.length).toBe(12);
    expect(countTotalDialogueLines()).toBeGreaterThanOrEqual(450);

    for (const pt of PERSONA_TYPES) {
      const chains = PERSONA_CHAINS[pt];
      expect(Array.isArray(chains)).toBe(true);
      expect(chains.length).toBeGreaterThanOrEqual(5);
      for (const c of chains) {
        expect(c.length).toBeGreaterThanOrEqual(3);
        expect(c.length).toBeLessThanOrEqual(4);
        for (const line of c) {
          expect(line).not.toMatch(/21:30|九点半|08:00–21:30/);
          if (pt !== 'intl_student') {
            expect(line).not.toMatch(/Oops,\s*sorry/i);
          }
        }
      }

      // 模拟单名该人设 NPC 连续 15 轮交互对话：前 15 轮全不逐字重复
      const fakeNpc = {
        role: pt === 'professor' ? 'teacher' : pt === 'intl_student' ? 'international' : pt === 'cafe_barista' ? 'barista' : pt === 'dorm_warden' ? 'warden' : 'student',
        profile: { personaType: pt },
        topic: 'teaching',
        seed: 42,
        lineOffset: 0,
        usedLineIds: new Set(),
        activeChainIdx: null,
        activeChainStep: 0,
        _interactiveTurn: true,
      };
      const seen = new Set();
      for (let t = 0; t < 15; t++) {
        fakeNpc.lineOffset += 1;
        const text = getNpcDialogue(fakeNpc, { timeOfDay: 'day', weather: 'clear', clockMinutes: 600 });
        expect(text.length).toBeGreaterThan(4);
        expect(seen.has(text)).toBe(false);
        seen.add(text);
      }
    }

    // 仅 international 碰撞气泡允许 Oops, sorry!
    expect(getBumpLine('student', () => 0)).not.toMatch(/Oops/i);
    expect(resolveSchedulePhase(8 * 60 + 29)).toBe('morning_commute');
    expect(resolveSchedulePhase(8 * 60 + 30)).toBe('morning_class');
    expect(resolveSchedulePhase(12 * 60)).toBe('lunch_break');
    expect(resolveSchedulePhase(20 * 60 + 36)).toBe('night_rest');
  });
});
