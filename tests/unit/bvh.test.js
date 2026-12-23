import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';

describe('three-mesh-bvh 双树 3D 胶囊体、楼板楼梯采样、豁免盒与相机防穿墙', () => {
  function buildWallCollider() {
    const c = new BvhWorldCollider();
    // 在 y = 5 处建立一面竖向墙（x ∈ [-4, 4], z ∈ [0, 4]）
    const tris = new Float32Array([
      -4, 5, 0,  4, 5, 0,  4, 5, 4,
      -4, 5, 0,  4, 5, 4, -4, 5, 4,
    ]);
    c.addRawTriangles(tris);
    // 在 x ∈ [-2, 2], y ∈ [0, 6] 处建立一条斜坡楼梯 z: 0 -> 3
    const floorTris = new Float32Array([
      -2, 0, 0,  2, 0, 0,  2, 6, 3,
      -2, 0, 0,  2, 6, 3, -2, 6, 3,
    ]);
    c.addRawFloorTriangles(floorTris);
    c.build();
    return c;
  }

  it('成功构建双树 BVH 并在墙前返回法线水平推离胶囊体', () => {
    const c = buildWallCollider();
    expect(c.ready).toBe(true);
    expect(c.floorReady).toBe(true);
    const res = c.resolveCapsule(0, 4.78, 0, 0.45, 1.68);
    expect(res.hit).toBe(true);
    expect(res.y).toBeLessThan(4.6);
    expect(res.normal[1]).toBeLessThan(-0.9);

    const free = c.resolveCapsule(0, 2.0, 0, 0.45, 1.68);
    expect(free.hit).toBe(false);
  });

  it('sampleWalkableFloor 能平滑采样室内斜坡楼梯高度', () => {
    const c = buildWallCollider();
    const h1 = c.sampleWalkableFloor(0, 0.5, 0);
    const h2 = c.sampleWalkableFloor(0, 3.0, 1.4);
    const h3 = c.sampleWalkableFloor(0, 5.5, 2.6);
    expect(h1).toBeGreaterThan(0.2);
    expect(h2).toBeGreaterThan(h1);
    expect(h3).toBeGreaterThan(h2);
    expect(h3).toBeLessThanOrEqual(3.01);
    expect(c.sampleWalkableFloor(10, 10, 0)).toBeNull();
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

  it('5F 高层墙体（z=16.7m）与汽车试验场高环倾斜路面均正确分层录入 BVH', () => {
    const c = new BvhWorldCollider();
    const mat = new THREE.Matrix4();
    // 5F 竖墙 z∈[16.0, 19.5]
    const wall5f = new Float32Array([-2, 5, 16, 2, 5, 16, 2, 5, 19.5]);
    c.addSpecMesh({ g: 'wall', name: 'WX2 · 5F', cuts: [3] }, wall5f, new Uint16Array([0, 1, 2]), [mat]);
    // 汽车试验场 ~45° 高环路面 (nzn ≈ 0.71)
    const bankTri = new Float32Array([0, 0, 0, 4, 0, 0, 4, 4, 4]);
    c.addSpecMesh({ g: 'sport', name: '汽车试验场 · 双向变坡高速环道', cuts: [3] }, bankTri, new Uint16Array([0, 1, 2]), [mat]);
    // 鸿渐园细白栏杆（单面极小面积，仍须实心阻挡）
    const thinRail = new Float32Array([10, 5, 0.3, 10.05, 5, 0.3, 10.05, 5, 1.3]);
    c.addSpecMesh({ g: 'wall', name: '鸿渐园 · 栏杆', cuts: [3] }, thinRail, new Uint16Array([0, 1, 2]), [mat]);
    // 非教室 inside 图书推车顶面绝不进 floorBvh
    const cartTop = new Float32Array([20, 0, 0.9, 21, 0, 0.9, 21, 1, 0.9]);
    c.addSpecMesh({ g: 'inside', name: '图书手推车', cuts: [3] }, cartTop, new Uint16Array([0, 1, 2]), [mat]);
    c.build();
    expect(c.resolveCapsule(0, 4.78, 16.5, 0.45, 1.68).hit).toBe(true);
    expect(c.sampleWalkableFloor(2.5, 2.0, 1.8)).toBeGreaterThan(1.5);
    expect(c.resolveCapsule(2.5, 2.0, 2.0, 0.45, 1.68).hit).toBe(false);
    expect(c.resolveCapsule(10.02, 4.82, 0, 0.45, 1.68).hit).toBe(true);
    expect(c.sampleWalkableFloor(20.6, 0.4, 0.8)).toBeNull();
  });
});
