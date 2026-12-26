import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { CollisionWorld } from '../../src/physics/collision.js';
import { DormAndClassroomManager } from '../../src/world/dormAndClassroom.js';

describe('教室单一木门（50%/50% 默认开闭 + 真实 CollisionWorld 物理阻挡）与智慧教室清理', () => {
  it('已彻底移除独立智慧教室进阶方法', () => {
    const mgr = new DormAndClassroomManager(new THREE.Scene(), null);
    expect(mgr.enterClassroomWorld).toBeUndefined();
    expect(mgr.isInClassroomWorld).toBeUndefined();
    expect(mgr.classroomOrigin).toBeUndefined();
  });

  it('教学楼教室单木门通过真实 CollisionWorld 同步阻挡：步行与高速冲刺（dt=0.05s）均零穿关门，开门后可顺利通过', () => {
    const scene = new THREE.Scene();
    const bvh = new BvhWorldCollider();
    const collision = new CollisionWorld({});
    collision.attachBvh(bvh);
    const mgr = new DormAndClassroomManager(scene, collision);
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

    // 验证 >=2 樘关闭教室门在正常步行与高速冲刺（RUN_SPEED * 0.05 = 0.56m/帧 × 20 帧）下零穿门
    const closedIndices = mgr._doors.map((d, i) => (!d.open ? i : -1)).filter(i => i >= 0).slice(0, 2);
    expect(closedIndices.length).toBeGreaterThanOrEqual(2);

    for (const closedIdx of closedIndices) {
      const dr = mgr._doors[closedIdx];
      const nx = -Math.sin(dr.yaw);
      const ny = Math.cos(dr.yaw);
      let px = dr.doorCenter.x + nx * 1.2;
      let py = dr.doorCenter.y + ny * 1.2;
      for (let step = 0; step < 20; step++) {
        const res = collision.constrainInsideBuilding(px, py, -nx * 0.56, -ny * 0.56, 0.32, null, 0.32, dr.z0 + 0.1, { freeBvhIndoor: true });
        px = res.x;
        py = res.y;
      }
      // 必须始终停在原侧（与门中心有向距离 > 0.25m）
      const signedAfter = (px - dr.doorCenter.x) * nx + (py - dr.doorCenter.y) * ny;
      expect(signedAfter).toBeGreaterThan(0.25);

      // 按 F 开门后可顺利越过门面 > 1.5m
      expect(mgr.toggleClassroomDoor(closedIdx)).toBe(true);
      let ox = dr.doorCenter.x + nx * 1.2;
      let oy = dr.doorCenter.y + ny * 1.2;
      for (let step = 0; step < 10; step++) {
        const res = collision.constrainInsideBuilding(ox, oy, -nx * 0.4, -ny * 0.4, 0.32, null, 0.32, dr.z0 + 0.1, { freeBvhIndoor: true });
        ox = res.x;
        oy = res.y;
      }
      const signedOpen = (ox - dr.doorCenter.x) * nx + (oy - dr.doorCenter.y) * ny;
      expect(signedOpen).toBeLessThan(-1.5);
    }
    mgr.dispose();
  });
});
