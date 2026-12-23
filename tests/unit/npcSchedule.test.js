import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { isClassTimeMinutes, NpcManager } from '../../src/entities/npcManager.js';

describe('教室上课时间表（08:30–20:35，50%教室有师生）与 80%+ 活动轨迹比例', () => {
  it('isClassTimeMinutes 严格按 08:30–20:35 边界判定', () => {
    expect(isClassTimeMinutes(8 * 60 + 29)).toBe(false);
    expect(isClassTimeMinutes(8 * 60 + 30)).toBe(true);
    expect(isClassTimeMinutes(12 * 60)).toBe(true);
    expect(isClassTimeMinutes(20 * 60 + 35)).toBe(true);
    expect(isClassTimeMinutes(20 * 60 + 36)).toBe(false);
  });

  it('室外默认人群 80% 以上沿固定轨迹活动，静止比例不超过 20%', () => {
    const nm = new NpcManager(new THREE.Scene(), { features: [] }, null, null);
    const stats = nm.getMovementStats(false);
    expect(stats.total).toBeGreaterThan(150);
    expect(stats.ratio).toBeGreaterThanOrEqual(0.8);
    nm.dispose();
  });

  it('教学楼 08:30–20:35 期间 50% 教室安排老师+学生，其余时间教室为空', () => {
    const nm = new NpcManager(new THREE.Scene(), { features: [] }, null, null, { count: 20 });
    const rooms = Array.from({ length: 10 }, (_, i) => ({
      row: ['WX1', 1, 'group', -215 - i * 10, 120, 0.31, Math.PI / 2, 1.0, 0.95, 1.014],
      label: `分组研讨室${i + 1}`,
    }));
    nm.setContext({ clockMinutes: 10 * 60 }); // 10:00 上课中
    nm.setIndoorScene('WX1', { level: 1, x: -240, y: 125, z: 0.31, yaw: 0 }, null, rooms);
    const dayTeachers = nm.indoorNpcs.filter(n => n.role === 'teacher').length;
    const dayStudentsSeated = nm.indoorNpcs.filter(n => n.seated).length;
    expect(dayStudentsSeated).toBeGreaterThanOrEqual(15); // 至少 3 间 × 5 人
    expect(dayStudentsSeated).toBeLessThanOrEqual(35);    // 约 50% 教室
    expect(dayTeachers).toBeGreaterThanOrEqual(4);

    // 切换至 22:00 放学后 -> 自动刷新为空教室，仅保留走廊人群
    nm.setContext({ clockMinutes: 22 * 60 });
    expect(nm.indoorNpcs.filter(n => n.seated).length).toBe(0);
    const corridorStats = nm.getMovementStats(true);
    expect(corridorStats.ratio).toBeGreaterThanOrEqual(0.8);
    nm.dispose();
  });

  it('食堂与 21A 宿舍 1F 均保持 80% 以上 NPC 沿固定路线走动', () => {
    const nm = new NpcManager(new THREE.Scene(), { features: [] }, null, null, { count: 20 });
    nm.setIndoorScene('FOOD1', { level: 1, x: 507, y: 76, z: 0, yaw: 0 });
    expect(nm.getMovementStats(true).ratio).toBeGreaterThanOrEqual(0.8);
    nm.setIndoorScene('D21A', { level: 1, x: -1176, y: 77, z: 0.27, yaw: Math.PI });
    expect(nm.getMovementStats(true).ratio).toBeGreaterThanOrEqual(0.8);
    nm.dispose();
  });

  it('食堂/商业街/图书馆/创客咖啡/教室均具备多阶段活动轨迹并真实流转', () => {
    const nm = new NpcManager(new THREE.Scene(), { features: [] }, null, null);

    // 1) 室外整体活跃比例 + 东区 1951 & 西区地下商业街进店行程
    expect(nm.getMovementStats(false).ratio).toBeGreaterThanOrEqual(0.9);
    const allActions = new Set(nm.npcs.flatMap(n => (n.itinerary ?? []).map(s => s.action)));
    for (const act of ['shop', 'haircut', 'glasses', 'eat', 'coffee', 'order', 'discuss', 'phone']) {
      expect(allActions.has(act)).toBe(true);
    }
    const basementNpcs = nm.npcs.filter(n => n.z < -2.0 && n.behavior === 'itinerary');
    expect(basementNpcs.length).toBe(6);

    // 2) 食堂：点菜 -> 走往餐桌 -> 坐下吃饭 -> 玩手机，并验证推进时间状态切换
    nm.setIndoorScene('FOOD1', { level: 1, x: 507, y: 76, z: 0, yaw: 0 });
    expect(nm.getMovementStats(true).ratio).toBeGreaterThanOrEqual(0.8);
    const diner = nm.indoorNpcs.find(n => n.behavior === 'itinerary' && n.itineraryIdx === 0);
    expect(diner).toBeTruthy();
    const initialAction = diner.itineraryAction;
    diner.itineraryTimer = 0.01;
    nm.update(0.1, { x: 507, y: 76, z: 0 }, null, 1280, 720, true);
    expect(diner.itineraryIdx).toBe(1);
    expect(diner.itineraryPhase).toBe('move');
    expect(initialAction).toBe('order');

    // 3) 图书馆：保留 6 位落座自习同学（留 5 张空桌），覆盖 study/phone/sleep/discuss
    nm.setIndoorScene('LIB', { level: 2, x: -3, y: 92, z: 4.36, yaw: 0 });
    expect(nm.getMovementStats(true).ratio).toBeGreaterThanOrEqual(0.9);
    const libSeated = nm.indoorNpcs.filter(n => n.seated);
    expect(libSeated.length).toBe(6);
    const libActions = new Set(libSeated.flatMap(n => (n.itinerary ?? []).map(s => s.action)));
    for (const act of ['study', 'phone', 'sleep', 'discuss']) {
      expect(libActions.has(act)).toBe(true);
    }

    // 4) 明远创客咖啡：仅咖啡师固定，顾客 90% 活跃
    nm.setIndoorScene('MAKER_CAFE', { level: 1, x: -121, y: -71, z: 0.1, yaw: 0 });
    expect(nm.getMovementStats(true).ratio).toBeGreaterThanOrEqual(0.9);
    nm.dispose();
  });
});
