import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';

describe('three-mesh-bvh 3D 胶囊体与相机防穿墙碰撞', () => {
  function buildWallCollider() {
    const c = new BvhWorldCollider();
    // 在 y = 5 处建立一面竖向墙（x ∈ [-4, 4], z ∈ [0, 4]）
    const tris = new Float32Array([
      -4, 5, 0,  4, 5, 0,  4, 5, 4,
      -4, 5, 0,  4, 5, 4, -4, 5, 4,
    ]);
    c.addRawTriangles(tris);
    c.build();
    return c;
  }

  it('成功构建 BVH 树并在墙前水平推离胶囊体', () => {
    const c = buildWallCollider();
    expect(c.ready).toBe(true);
    const res = c.resolveCapsule(0, 4.78, 0, 0.45, 1.68);
    expect(res.hit).toBe(true);
    expect(res.y).toBeLessThan(4.6);

    const free = c.resolveCapsule(0, 2.0, 0, 0.45, 1.68);
    expect(free.hit).toBe(false);
  });

  it('相机射线遇到墙体时自动拉近防穿墙', () => {
    const c = buildWallCollider();
    const target = new THREE.Vector3(0, 2, 1.5);
    const eyeBehindWall = new THREE.Vector3(0, 9, 1.5);
    const safeDist = c.raycastCamera(target, eyeBehindWall, 0.85, 0.4);
    expect(safeDist).toBeLessThan(3.0);
    expect(safeDist).toBeGreaterThanOrEqual(2.4);

    const eyeClear = new THREE.Vector3(0, 4, 1.5);
    const clearDist = c.raycastCamera(target, eyeClear, 0.85, 0.4);
    expect(clearDist).toBeCloseTo(2.0, 3);
  });
});
