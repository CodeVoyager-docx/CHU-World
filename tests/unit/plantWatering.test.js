import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { CampusLifeManager } from '../../src/entities/campusLifeManager.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { CampusRenderer } from '../../src/world/campusRenderer.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))));
const collision = createCollisionWorld(meta.data);

// 运行实际渲染分桶逻辑。锚点取决于实例变换，几何体可用单个三角面代替。
function collect(specs) {
  const renderer = {
    scene: new THREE.Scene(), core: {}, meta, nodes: [], specCount: 0, totalTriangles: 0,
    flowerAnchors: [], staticPropObstacles: [], activityObstacles: [],
    _surfaceMaterial: () => new THREE.MeshBasicMaterial(), bvhCollider: { addSpecMesh() {} },
  };
  for (const spec of specs) {
    CampusRenderer.prototype._addSpec.call(renderer, spec,
      new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), new Uint8Array(12), new Uint16Array([0, 1, 2]));
  }
  return renderer.flowerAnchors;
}

it('图书馆广场的石板不再可浇水，浇水点只出现在真实陆生植株上', () => {
  const specs = meta.items.filter(s => ['yard', 'flower'].includes(s.g)
    || (s.g === 'leaves' && /灌丛/.test(s.name)) || (s.g === 'park' && /绿篱/.test(s.name)));
  const flowerAnchors = collect(specs);
  const life = new CampusLifeManager(null, collision, null, { flowerAnchors });
  for (const [x, y] of [[-12, 34], [10, 34], [-32, 52], [26, 52], [0, 0]]) {
    expect(life.findNearestWaterSpot(x, y, 0)).toBeNull();
  }
  expect(life.findNearestWaterSpot(31.84, 47.15)?.spot.label).toBe('金叶女贞');
  expect(life.findNearestWaterSpot(24.69, -22)?.spot.label).toBe('郁金香');
  expect(life.waterSpots).toHaveLength(120);
  const real = new Set(specs.flatMap(spec => spec.t.map(t => t.slice(0, 3).join(','))));
  for (const [i, spot] of life.waterSpots.entries()) {
    const { x, y, z } = spot;
    expect(real.has([x, y, z].join(','))).toBe(true);
    expect(collision.containsBuilding(x, y)).toBeNull();
    expect(collision.containsWater(x, y)).toBeNull();
    expect(life.waterSpots.slice(0, i).every(s => Math.hypot(s.x - x, s.y - y) >= 10)).toBe(true);
  }
});

it('空变换、临时物件、屋顶、巨型合批与水生植物都不能生成浇水提示', () => {
  const hedge = { g: 'yard', name: '小叶绿篱', r: 1 };
  const flowerAnchors = collect([
    { ...hedge, t: [[], [1, 2], [3, 4, 3], [8, 9, 0, 0, 1, 1, 1, 0, 0, 1]] },
    { ...hedge, r: 60, t: [[5, 6, 0]] },
    { ...hedge, name: '滨水 · 鸢尾', t: [[2, 4, 0]] },
  ]);
  expect(flowerAnchors).toEqual([]);
  expect(new CampusLifeManager(null, null, null, { flowerAnchors }).waterSpots).toEqual([]);
});

it('分格后优先保留花境，旧格式点仍可用，水域与楼内点被排除', () => {
  const world = { containsBuilding: x => x === 50, containsWater: x => x === 70 };
  const flowerAnchors = [
    { x: 0, y: 0 }, { x: 50, y: 0 }, { x: 70, y: 0 }, { x: 17, y: 0 },
    { x: 1, y: 0, priority: 2 }, { x: 90, y: 0 },
  ];
  const life = new CampusLifeManager(null, world, null, { flowerAnchors });
  expect(life.waterSpots.map(s => s.x)).toEqual([1, 90, 17]);
});

it.each([0.5, 2.65])('距植株 %s 米，水滴落入根部，离开后不能沿用旧提示', distance => {
  const life = new CampusLifeManager(new THREE.Scene(), null, null, { flowerAnchors: [{ x: 0, y: distance, z: 0 }] });
  life.playWaterSound = vi.fn();
  const spot = life.findNearestWaterSpot(0, 0).spot;
  expect(life.startWatering({ x: 0, y: -4 }, 1, spot).ok).toBe(false);
  expect(life.startWatering({ x: 0, y: 0, z: 4 }, 1, spot).ok).toBe(false);
  expect(life.startWatering({ x: 0, y: 0, z: 0 }, 1, spot).ok).toBe(true);
  expect(life.findNearestWaterSpot(0, 0).cooldownLeft).toBe(10);
  life.update(0.05);
  const target = life._wetDecals[0].mesh.position;
  expect(target.x).toBeCloseTo(0);
  expect(distance - target.y).toBeCloseTo(Math.min(0.35, distance / 2));
  const drop = life._dropPool[0];
  expect(drop.active).toBe(true);
  const t = drop.maxLife - drop.life;
  expect(Math.hypot(drop.x + drop.vx * t - target.x, drop.y + drop.vy * t - target.y)).toBeLessThan(0.18);
  expect(drop.z + drop.vz * t - 3.6 * t * t).toBeCloseTo(target.z);
  life.dispose();
});
