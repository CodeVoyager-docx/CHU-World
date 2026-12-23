/**
 * 基于 three-mesh-bvh 的轻量 3D 网格碰撞器。
 * - 从关键建筑立面/壳层收集简化世界三角形（控制在 ~120k 三角形内，构建 <200ms）
 * - 提供胶囊体滑墙推离 resolveCapsule 与第三人称相机防穿墙射线 raycastCamera
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const MAX_TOTAL_TRIANGLES = 130_000;
const COLLISION_GROUPS = new Set(['wall', 'hero', 'terrace', 'basement']);

export class BvhWorldCollider {
  constructor(options = {}) {
    this.maxTriangles = options.maxTriangles ?? MAX_TOTAL_TRIANGLES;
    this._chunks = [];
    this._triCount = 0;
    this.bvh = null;
    this.mesh = null;
    this.geometry = null;
    this.ready = false;
    this.buildMs = 0;

    // 复用的临时对象，避免每帧 GC 抖动
    this._box = new THREE.Box3();
    this._seg = new THREE.Line3();
    this._triPoint = new THREE.Vector3();
    this._capPoint = new THREE.Vector3();
    this._delta = new THREE.Vector3();
    this._ray = new THREE.Ray();
    this._hitPoint = new THREE.Vector3();
  }

  /**
   * 从某个静态 spec 的低 LOD（优先 cuts[0]，过少时取 cuts[1]）收集世界坐标三角形。
   * 跳过地板/草坪等纯水平大面积面，仅保留竖向墙面与关键结构体，大幅提升查询速度与精度。
   */
  addSpecMesh(spec, xyz, ind, instanceMatrices) {
    if (!COLLISION_GROUPS.has(spec.g)) return;
    if (!xyz?.length || !ind?.length || !instanceMatrices?.length) return;
    if (this._triCount >= this.maxTriangles) return;

    const cuts = spec.cuts ?? [ind.length];
    const limit = Math.min(ind.length, cuts[0] > 0 ? cuts[0] : (cuts[1] > 0 ? cuts[1] : cuts[cuts.length - 1]));
    if (!limit || limit < 3) return;

    const instCount = instanceMatrices.length;
    // 对超高面数/多实例批次做均匀采样上限保护，确保启动流畅。
    const perInstMax = spec.g === 'hero' ? 4500 : 1200;
    const estTris = Math.floor(limit / 3) * instCount;
    const stride = estTris > perInstMax * 3 ? Math.max(1, Math.floor(estTris / perInstMax)) : 1;

    const localOut = [];
    for (let mIdx = 0; mIdx < instCount; mIdx++) {
      const mat = instanceMatrices[mIdx];
      const e = mat.elements ?? mat;
      for (let i = 0; i + 2 < limit; i += 3 * stride) {
        if (this._triCount + localOut.length / 9 >= this.maxTriangles) break;
        const i0 = ind[i] * 3;
        const i1 = ind[i + 1] * 3;
        const i2 = ind[i + 2] * 3;

        const ax = e[0] * xyz[i0] + e[4] * xyz[i0 + 1] + e[8] * xyz[i0 + 2] + e[12];
        const ay = e[1] * xyz[i0] + e[5] * xyz[i0 + 1] + e[9] * xyz[i0 + 2] + e[13];
        const az = e[2] * xyz[i0] + e[6] * xyz[i0 + 1] + e[10] * xyz[i0 + 2] + e[14];

        const bx = e[0] * xyz[i1] + e[4] * xyz[i1 + 1] + e[8] * xyz[i1 + 2] + e[12];
        const by = e[1] * xyz[i1] + e[5] * xyz[i1 + 1] + e[9] * xyz[i1 + 2] + e[13];
        const bz = e[2] * xyz[i1] + e[6] * xyz[i1 + 1] + e[10] * xyz[i1 + 2] + e[14];

        const cx = e[0] * xyz[i2] + e[4] * xyz[i2 + 1] + e[8] * xyz[i2 + 2] + e[12];
        const cy = e[1] * xyz[i2] + e[5] * xyz[i2 + 1] + e[9] * xyz[i2 + 2] + e[13];
        const cz = e[2] * xyz[i2] + e[6] * xyz[i2 + 1] + e[10] * xyz[i2 + 2] + e[14];

        // 快速剔除地下过深或远高于行人/车辆范围的屋顶三角面
        const maxZ = Math.max(az, bz, cz);
        const minZ = Math.min(az, bz, cz);
        if (maxZ < -5.5 || minZ > 65) continue;

        // 跳过面积近零的退化三角形
        const abx = bx - ax, aby = by - ay, abz = bz - az;
        const acx = cx - ax, acy = cy - ay, acz = cz - az;
        const nx = aby * acz - abz * acy;
        const ny = abz * acx - abx * acz;
        const nz = abx * acy - aby * acx;
        const area2 = nx * nx + ny * ny + nz * nz;
        if (area2 < 1e-4) continue;
        // 过滤近水平面三角形，将 BVH 预算全部留给竖向墙面
        if (Math.abs(nz) / Math.sqrt(area2) > 0.68) continue;

        // 豁免逸夫图书馆真实大门台阶与二层入口通道区域（y=70.0→85.8），防止台阶立面和玻璃门框卡脚挡门
        const mx = (ax + bx + cx) / 3;
        const my = (ay + by + cy) / 3;
        if (mx >= -13.3 && mx <= 7.3 && my >= 70.0 && my <= 85.8 && maxZ <= 7.2) continue;

        localOut.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      }
    }

    if (localOut.length >= 9) {
      const chunk = new Float32Array(localOut);
      this._chunks.push(chunk);
      this._triCount += chunk.length / 9;
    }
  }

  /** 直接添加扁平三角形数组（便于单元测试与轮廓挤压补充）。 */
  addRawTriangles(floatArray) {
    if (!floatArray?.length || floatArray.length % 9 !== 0) return;
    const chunk = floatArray instanceof Float32Array ? floatArray : new Float32Array(floatArray);
    this._chunks.push(chunk);
    this._triCount += chunk.length / 9;
  }

  /** 构建 BVH 加速树。 */
  build() {
    if (!this._chunks.length) {
      this.ready = false;
      return false;
    }
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const totalFloats = this._chunks.reduce((sum, c) => sum + c.length, 0);
    const positions = new Float32Array(totalFloats);
    let offset = 0;
    for (const c of this._chunks) {
      positions.set(c, offset);
      offset += c.length;
    }
    this._chunks.length = 0;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const bvh = new MeshBVH(geometry, { maxLeafTris: 12 });
    geometry.boundsTree = bvh;

    this.geometry = geometry;
    this.bvh = bvh;
    this.mesh = new THREE.Mesh(geometry);
    this.mesh.name = 'HiCHD BVH Collider';
    this.ready = true;
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.buildMs = Math.round((t1 - t0) * 10) / 10;
    return true;
  }

  /**
   * 3D 胶囊体碰撞推离（主要处理水平墙面滑动）。
   * 返回 { x, y, z, hit }。
   */
  resolveCapsule(x, y, footZ, radius = 0.45, height = 1.65) {
    if (!this.ready || !this.bvh) return { x, y, z: footZ, hit: false };

    const startZ = footZ + radius + 0.35; // 留出小台阶容忍，避免被台阶/拼缝卡住
    const endZ = Math.max(startZ + 0.05, footZ + height - radius);
    const seg = this._seg;
    seg.start.set(x, y, startZ);
    seg.end.set(x, y, endZ);

    const box = this._box;
    box.makeEmpty();
    box.expandByPoint(seg.start);
    box.expandByPoint(seg.end);
    box.min.addScalar(-radius);
    box.max.addScalar(radius);

    const triPoint = this._triPoint;
    const capPoint = this._capPoint;
    const delta = this._delta;
    let pushed = false;

    this.bvh.shapecast({
      intersectsBounds: b => b.intersectsBox(box),
      intersectsTriangle: tri => {
        const dist = tri.closestPointToSegment(seg, triPoint, capPoint);
        if (dist < radius) {
          delta.subVectors(capPoint, triPoint);
          const len = delta.length();
          if (len > 1e-6) {
            delta.multiplyScalar(1 / len);
            // 仅对近似竖向墙面（|nz| < 0.58）执行水平滑动推离，防止平地面误弹
            if (Math.abs(delta.z) < 0.58) {
              const depth = radius - len;
              const hLen = Math.hypot(delta.x, delta.y);
              if (hLen > 1e-4) {
                const moveX = (delta.x / hLen) * depth;
                const moveY = (delta.y / hLen) * depth;
                seg.start.x += moveX;
                seg.start.y += moveY;
                seg.end.x += moveX;
                seg.end.y += moveY;
                box.min.x += moveX;
                box.max.x += moveX;
                box.min.y += moveY;
                box.max.y += moveY;
                pushed = true;
              }
            }
          }
        }
        return false;
      },
    });

    return {
      x: seg.start.x,
      y: seg.start.y,
      z: footZ,
      hit: pushed,
    };
  }

  /**
   * 相机防穿墙弹簧臂：从 target 朝 desiredEye 发射射线。
   * 若遇到建筑墙体，返回距墙面退让 0.42m 的安全距离（不小于 minDist）；无遮挡返回原距离。
   */
  raycastCamera(target, desiredEye, minDist = 0.85, wallPadding = 0.42) {
    const dir = this._delta.subVectors(desiredEye, target);
    const maxDist = dir.length();
    if (!this.ready || !this.bvh || maxDist < minDist + 0.05) return maxDist;

    dir.multiplyScalar(1 / maxDist);
    this._ray.set(target, dir);
    const hit = this.bvh.raycastFirst(this._ray, THREE.DoubleSide, 0.15, maxDist);
    if (!hit) return maxDist;
    return Math.max(minDist, Math.min(maxDist, hit.distance - wallPadding));
  }

  getStats() {
    return {
      ready: this.ready,
      triangles: this._triCount,
      buildMs: this.buildMs,
    };
  }

  dispose() {
    this.geometry?.dispose?.();
    this.geometry = null;
    this.bvh = null;
    this.mesh = null;
    this.ready = false;
  }
}
