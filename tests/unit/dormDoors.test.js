import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { DormAndClassroomManager } from '../../src/world/dormAndClassroom.js';

describe('教室单一木门（50%/50% 默认开闭 + 物理阻挡）与智慧教室清理', () => {
  it('已彻底移除独立智慧教室进阶方法', () => {
    const mgr = new DormAndClassroomManager(new THREE.Scene(), null);
    expect(mgr.enterClassroomWorld).toBeUndefined();
    expect(mgr.isInClassroomWorld).toBeUndefined();
    expect(mgr.classroomOrigin).toBeUndefined();
  });

  it('教学楼教室单木门按稳定哈希约 50% 默认开 / 50% 默认关，关门阻挡开门通行且已过滤 WX3 挡路教室', () => {
    const scene = new THREE.Scene();
    const bvh = new BvhWorldCollider();
    const mgr = new DormAndClassroomManager(scene, { bvhCollider: bvh });
    const sampleRooms = [
      // WX3 1F 已被移除的挡路 lecture 教室（应被跳过）
      { row: ['WX3', 1, 'lecture', -208.2, 34.2, 0.31, Math.PI, 0.75, 0.98, 1.014], label: '智慧阶梯教室' },
      ...Array.from({ length: 12 }, (_, i) => ({
        row: ['WX3', 1, 'group', -217.5 - i * 11, 27.6, 0.31, Math.PI / 2, 1.0, 0.95, 1.014],
        label: `分组研讨室${i + 1}`,
      })),
    ];

    mgr.setupTeachingCorridorDoor('WX3', { level: 1, z: 0.31 }, sampleRooms);
    const total = mgr._doors.length;
    expect(total).toBe(24); // 12 间 × 前后 2 门，挡路 lecture 未挂载门
    const openCount = mgr._doors.filter(d => d.open).length;
    expect(openCount).toBeGreaterThanOrEqual(8);
    expect(openCount).toBeLessThanOrEqual(16);

    // 验证关闭的门产生阻挡，打开后立刻消除阻挡
    const closedIdx = mgr._doors.findIndex(d => !d.open);
    expect(closedIdx).toBeGreaterThanOrEqual(0);
    const dr = mgr._doors[closedIdx];
    const hitClosed = bvh.resolveCapsule(dr.doorCenter.x, dr.doorCenter.y, dr.z0 + 0.1, 0.34, 1.65, { indoor: true });
    expect(hitClosed.hit).toBe(true);

    expect(mgr.toggleClassroomDoor(closedIdx)).toBe(true);
    const hitOpen = bvh.resolveCapsule(dr.doorCenter.x, dr.doorCenter.y, dr.z0 + 0.1, 0.34, 1.65, { indoor: true });
    expect(hitOpen.hit).toBe(false);
    mgr.dispose();
  });
});
