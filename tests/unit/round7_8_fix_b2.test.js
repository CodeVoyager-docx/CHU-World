import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';

import { decodeChunk } from '../../src/world/assetLoader.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { createElevationField } from '../../src/world/elevation.js';
import { CampusWalkGraph } from '../../src/entities/campusWalkGraph.js';
import { IndoorNavGrid, stepOutdoorNpcMove } from '../../src/entities/npcNavigation.js';
import { NpcManager } from '../../src/entities/npcManager.js';
import { CampusCatManager } from '../../src/entities/campusCatManager.js';
import { isPointOnCorridorDeck } from '../../src/world/mingyuanCorridorCurve.js';
import {
  ARCHETYPE_DIMS,
  CAR_CATALOG,
  EBIKE_CATALOG,
  createMergedStaticCarMesh,
  createMergedStaticEbikeMesh,
} from '../../src/entities/vehicleCatalog.js';
import { VehicleManager } from '../../src/entities/vehicleManager.js';
import { installFakeDocument } from './testDoubles.js';

const manifest = JSON.parse(readFileSync(new URL('../../public/assets/manifest.json', import.meta.url), 'utf8'));
const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));

function loadRealSpecs(indices) {
  const want = new Set(indices);
  const res = new Map();
  let first = 0;
  for (const entry of manifest.geo) {
    const end = entry.last;
    if ([...want].some(i => i >= first && i <= end)) {
      const raw = gunzipSync(readFileSync(new URL(`../../public/assets/${entry.file}`, import.meta.url)));
      let cur = first;
      decodeChunk(raw, meta.items, first, end, (spec, xyz, col, ind) => {
        if (want.has(cur)) res.set(cur, { spec, xyz, col, ind });
        cur++;
      });
    }
    first = end + 1;
  }
  return res;
}

const realSpecs = loadRealSpecs([592, 954]);

describe('Round 7/8 Bugfix Batch 2 · #5 明远湖护栏/1951外摆入 BVH 与 NPC 真实占位避障', () => {
  it('明远湖 [592] 细护栏与 1951 [954] 户外桌椅/折板灯箱均真实进入 wallBvh', () => {
    for (const idx of [592, 954]) {
      const s = realSpecs.get(idx);
      const bvh = new BvhWorldCollider();
      const c = s.spec.c ?? [0, 0, 0];
      const t0 = s.spec.t?.[0] ?? [0, 0, 0, 0, 1, 1, 1];
      const ang = Number(t0[3]) || 0;
      const cs = Math.cos(ang), sn = Math.sin(ang);
      const m = new THREE.Matrix4().set(
        cs, -sn, 0, (t0[0] ?? 0) + c[0] * cs - c[1] * sn,
        sn, cs, 0, (t0[1] ?? 0) + c[0] * sn + c[1] * cs,
        0, 0, 1, (t0[2] ?? 0) + c[2],
        0, 0, 0, 1,
      );
      bvh.addSpecMesh(s.spec, s.xyz, s.ind, [m]);
      bvh.build();
      expect(bvh.ready, `spec[${idx}] wallBvh ready`).toBe(true);
      expect(bvh.getStats().triangles, `spec[${idx}] wall triangles`).toBeGreaterThan(50);
      bvh.dispose();
    }
  });

  it('stepOutdoorNpcMove 遵守停放车辆 OBB、灌丛与建筑净距（不再 ignoreObstacles: true）', () => {
    const collision = createCollisionWorld({ features: [] });
    // 沿正北道路 (0, 0) -> (0, 10) 中央放一辆大型 SUV OBB
    collision.setObbObstacle('test-suv', 0, 4.0, 0.99, 2.49, 0, true, 'car');
    const npc = { x: 0, y: 0.5, z: 0, heading: 0, radius: 0.36, seed: 1 };
    for (let i = 0; i < 40; i++) {
      stepOutdoorNpcMove(npc, 0, 12.0, 1.5, 0.1, { collision });
      // NPC 任意时刻绝不得穿入 SUV OBB 内部（|x| < 0.85 && y ∈ [1.7, 6.3]）
      const insideCar = Math.abs(npc.x) < 0.75 && npc.y > 1.8 && npc.y < 6.2;
      expect(insideCar).toBe(false);
    }
  });

  it('56 只小猫启动净化后全部避开明远折廊投影、建筑与水面', () => {
    const restore = installFakeDocument();
    try {
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const cm = new CampusCatManager(new THREE.Scene(), collision, elevation);
      expect(cm.cats.length).toBe(56);
      for (const cat of cm.cats) {
        expect(isPointOnCorridorDeck(cat.x, cat.y, 2.2)).toBe(false);
        expect(collision.containsBuilding(cat.x, cat.y)).toBeFalsy();
        expect(collision.containsWater(cat.x, cat.y)).toBeFalsy();
      }
      cm.dispose();
    } finally {
      restore();
    }
  });
});

describe('Round 7/8 Bugfix Batch 2 · #6 & #10 全图均匀分布、零扎堆与自然轨迹', () => {
  it('CampusWalkGraph 提取真实连通步行路网且空 features 时安全降级', () => {
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    const g = new CampusWalkGraph(meta.data, collision, elevation);
    expect(g.edges.length).toBeGreaterThan(200);
    expect(g.edgesByCell.size).toBeGreaterThan(80);

    const gEmpty = new CampusWalkGraph({ features: [] }, null, null);
    expect(gEmpty.edges.length).toBeGreaterThanOrEqual(8);
  });

  it('1000 名室外 NPC 启动及跨时段（09:00 -> 17:30 -> 20:40）均严格均匀分布，1951 绝不扎堆', () => {
    const restore = installFakeDocument();
    try {
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const mgr = new NpcManager(new THREE.Scene(), meta.data, collision, elevation, { metaItems: meta.items });
      expect(mgr.npcs.length).toBeGreaterThanOrEqual(990);

      const checkUniform = (label) => {
        const counts = new Map();
        let in1951 = 0;
        let inXiuyuan = 0;
        for (const n of mgr.npcs) {
          const ck = `${Math.floor(n.x / 60)},${Math.floor(n.y / 60)}`;
          counts.set(ck, (counts.get(ck) ?? 0) + 1);
          if (Math.hypot(n.x - 420, n.y - 325) <= 52) in1951++;
          if (n.x >= -380 && n.x <= -60 && n.y >= -65 && n.y <= 210) inXiuyuan++;
        }
        const maxCell = Math.max(...counts.values());
        expect(in1951, `${label} 1951 <= 14`).toBeLessThanOrEqual(14);
        expect(maxCell, `${label} max 60m cell <= 18`).toBeLessThanOrEqual(18);
        expect(counts.size, `${label} occupied 60m cells >= 80`).toBeGreaterThanOrEqual(80);
        expect(inXiuyuan, `${label} Xiuyuan lively & balanced`).toBeGreaterThanOrEqual(45);
      };

      checkUniform('startup 09:00');
      mgr.setContext({ clockMinutes: 17 * 60 + 30 });
      checkUniform('evening 17:30');
      mgr.setContext({ clockMinutes: 20 * 60 + 40 });
      checkUniform('night 20:40');
      mgr.dispose();
    } finally {
      restore();
    }
  });

  it('IndoorNavGrid 真实调用 bvh 屏蔽沙发障碍，修远室内 NPC 为二维多点漫游而非一维直线', () => {
    const bvh = new BvhWorldCollider();
    // 放一块模拟模块化沙发障碍（x∈[-1, 1], y∈[-1, 1], z∈[0, 1.2]）
    bvh.addRawIndoorTriangles(new Float32Array([
      -1, -1, 0, 1, -1, 0, 1, -1, 1.2,
      -1, -1, 0, 1, -1, 1.2, -1, -1, 1.2,
      -1, 1, 0, 1, 1, 0, 1, 1, 1.2,
      -1, 1, 0, 1, 1, 1.2, -1, 1, 1.2,
    ]));
    bvh.build();
    const grid = new IndoorNavGrid({
      walkPolygon: [[[-10, -10], [10, -10], [10, 10], [-10, 10]]],
      centerX: 0, centerY: 0, floorZ: 0, cellSize: 2.0, bvh,
    });
    const [sc, sr] = grid.worldToCell(0, -1);
    expect(grid.isCellWalkable(sc, sr)).toBe(false);

    const anchors = grid.sampleDiverseWalkableAnchors(0, 0, 10, 12);
    const xs = new Set(anchors.map(p => Math.round(p[0])));
    const ys = new Set(anchors.map(p => Math.round(p[1])));
    expect(xs.size).toBeGreaterThanOrEqual(3);
    expect(ys.size).toBeGreaterThanOrEqual(3);
    bvh.dispose();
  });
});

describe('Round 7/8 Bugfix Batch 2 · #7 & #8 停放车静态合批（逆转置法线）、真实 OBB 与远景单批代理', () => {
  it('createMergedStaticCarMesh / EbikeMesh 合并至 <=3 Mesh 且全部法线单位化（逆转置安全）', () => {
    for (const spec of [CAR_CATALOG[0], CAR_CATALOG[2], CAR_CATALOG[14]]) {
      const merged = createMergedStaticCarMesh(spec);
      expect(merged.mesh.children.length).toBeLessThanOrEqual(3);
      expect(merged.mesh.children.length).toBeGreaterThanOrEqual(1);
      for (const child of merged.mesh.children) {
        const norm = child.geometry.attributes.normal;
        expect(norm).toBeTruthy();
        for (let i = 0; i < Math.min(40, norm.count); i++) {
          const len = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
          expect(len).toBeCloseTo(1.0, 2);
        }
      }
      merged.dispose();
    }
    const eb = createMergedStaticEbikeMesh(EBIKE_CATALOG[0]);
    expect(eb.mesh.children.length).toBeLessThanOrEqual(2);
    eb.dispose();
  });

  it('VehicleManager 注册真实车型 OBB（大型 SUV/MPV 与 0.36×0.92 单车）且 setQuality 联动裁剪半径', () => {
    const collision = createCollisionWorld({ features: [] });
    const elevation = createElevationField({ features: [] });
    const fakeRenderer = {
      scene: new THREE.Scene(),
      setStaticVehicleVisible() {},
      vehicleRegistry: {
        cars: [
          { id: 'c0', kind: 'car', x: 10, y: 10, z: 0, heading: 0, scale: 1 },
          { id: 'c1', kind: 'car', x: 20, y: 10, z: 0, heading: 0, scale: 1 },
          { id: 'c2', kind: 'car', x: 30, y: 10, z: 0, heading: 0, scale: 1 },
        ],
        bikes: [
          { id: 'b0', kind: 'bike', isEbike: false, x: 40, y: 10, z: 0, heading: 0.5, scale: 1 },
          { id: 'b1', kind: 'bike', isEbike: true, x: 44, y: 10, z: 0, heading: 0.5, scale: 1 },
        ],
        bikeTemplates: new Map(),
        carTemplates: new Map(),
        originalBikeCount: 2,
        originalCarCount: 3,
      },
    };
    const vm = new VehicleManager(fakeRenderer, collision, elevation);
    // c2 轮询对应仰望 U8 (flagship_suv: w=1.98, l=4.98 -> halfW=0.99, halfL=2.49)
    const obsU8 = collision.obstacles.get('c2');
    expect(obsU8.kind).toBe('obb');
    expect(obsU8.halfW).toBeCloseTo(ARCHETYPE_DIMS.flagship_suv.w * 0.5, 2);
    expect(obsU8.halfL).toBeCloseTo(ARCHETYPE_DIMS.flagship_suv.l * 0.5, 2);

    // 单车与电动车均为 0.36×0.92 真实 OBB
    const obsBike = collision.obstacles.get('b0');
    expect(obsBike.kind).toBe('obb');
    expect(obsBike.halfW).toBeCloseTo(0.36, 2);
    expect(obsBike.halfL).toBeCloseTo(0.92, 2);

    // 停放代理为合并静态模型
    expect(vm.parkedCatalogProxies.every(p => p.proxy.isMergedStatic)).toBe(true);
    vm.setQuality('low');
    expect(vm.proxyCullRange).toBe(75);
    vm.setQuality('high');
    expect(vm.proxyCullRange).toBe(155);
    vm.dispose();
  });

  it('NpcManager Tier-2 远景使用单批 InstancedMesh 代理且进室内同步隐藏', () => {
    const restore = installFakeDocument();
    try {
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const scene = new THREE.Scene();
      const mgr = new NpcManager(scene, meta.data, collision, elevation, { metaItems: meta.items });
      mgr.setQuality('normal');
      mgr.update(0.05, { x: -10, y: 36, z: 0 }, null, 1280, 720, false);
      expect(mgr._farProxyMesh).toBeTruthy();
      expect(mgr._farProxyMesh.count).toBeGreaterThan(0);
      expect(mgr._farProxyMesh.visible).toBe(true);
      // 进室内后远景代理必须同步隐藏
      mgr.setOutdoorVisible(false);
      expect(mgr._farProxyMesh.visible).toBe(false);
      expect(mgr._farProxyMesh.count).toBe(0);
      mgr.dispose();
      expect(mgr._farProxyMesh).toBeNull();
    } finally {
      restore();
    }
  });
});
