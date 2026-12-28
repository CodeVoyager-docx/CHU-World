import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { DormAndClassroomManager } from '../../src/world/dormAndClassroom.js';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { decodeChunk } from '../../src/world/assetLoader.js';
import { CampusRenderer, buildBikeExclusions } from '../../src/world/campusRenderer.js';
import { createCampusIndex } from '../../src/world/campusIndex.js';
import { IndoorManager } from '../../src/world/indoorManager.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { createElevationField } from '../../src/world/elevation.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { sunkenUvToWorld } from '../../src/world/sunkenMarket.js';

const read = (f) => readFileSync(new URL('../../public/assets/' + f, import.meta.url)),
  meta = JSON.parse(gunzipSync(read('meta.json.gz'))),
  chunks = JSON.parse(read('manifest.json')).geo;
function decode(fn) {
  let first = 0;
  for (const { file, last } of chunks) {
    let i = first;
    decodeChunk(new Uint8Array(gunzipSync(read(file))), meta.items, first, last, (spec, xyz, colors, ind) =>
      fn(spec, xyz, colors, ind, i++),
    );
    first = last + 1;
  }
}

it('地图传送按台阶放置，桥下仍按当地地面放置', () => {
  const elevation = createElevationField(meta.data);
  for (let x = -13; x < 8; x += 0.5)
    for (let y = 70; y <= 87; y += 0.25) {
      expect(elevation.placementZ(x, y)).toBeCloseTo(elevation.libraryStairElevation(x, y), 3);
    }
  expect(elevation.placementZ(-3, 82)).toBeCloseTo(4.36);
  expect(elevation.placementZ(343, 135.346)).toBeCloseTo(elevation.communityElevation(343, 135.346));
  expect(elevation.placementZ(-105, 180)).toBe(elevation.sample(-105, 180, 0));
});

it('阅览座位与十一张桌椅对齐，起身点在阻挡盒外，换楼清空', () => {
  const bvh = new BvhWorldCollider(),
    world = createCollisionWorld(meta.data);
  world.attachBvh(bvh);
  const mgr = new DormAndClassroomManager(null, world);
  mgr.setupStandardSeats('LIB', { level: 2, z: 4.36 });
  const seats = mgr.getSeatSpots(),
    boxes = mgr.getClosedDoorBlockers();
  expect(seats).toHaveLength(11);
  expect(boxes).toHaveLength(11);
  for (const [i, s] of seats.entries()) {
    const [x, y, , angle] = meta.items[2].t[11 + i];
    const c = Math.cos(angle),
      sn = Math.sin(angle);
    expect((s.x - x) * c + (s.y - y) * sn).toBeCloseTo(-0.52, 3);
    expect((s.y - y) * c - (s.x - x) * sn).toBeCloseTo(i % 2 ? -0.96 : 0.96, 3);
    for (let j = 0; j < 16; j++) {
      const a = (j * Math.PI) / 8;
      expect(bvh.resolveCapsule(x + Math.sin(a), y + Math.cos(a), 4.36, 0.32, 1.68, { indoor: true }).hit).toBe(
        true,
      );
    }
    expect(bvh.resolveCapsule(s.exitX, s.exitY, 4.36, 0.32, 1.68, { indoor: true }).hit).toBe(false);
  }
  mgr.clearScene();
  expect(mgr.getClosedDoorBlockers()).toHaveLength(0);
});

it('取餐台、灶台、桌椅和洗衣机有实体侧面，桌前保留落座通道', () => {
  const bvh = new BvhWorldCollider();
  const probes = [];
  decode((s, xyz, colors, ind, i) => {
    if (![113, 215, 216, 250, 372, 475].includes(i)) return;
    const origin = probes.length * 10;
    const m = new THREE.Matrix4().makeTranslation(origin + s.c[0], s.c[1], s.c[2]);
    bvh.addSpecMesh(s, xyz, ind, [m], colors);
    const size = new THREE.Box3().setFromArray(xyz).getSize(new THREE.Vector3());
    probes.push({ i, origin, size, center: s.c });
  });
  bvh.build();
  expect(probes).toHaveLength(6);
  const hit = (x, y) => bvh.resolveCapsule(x, y, 0, 0.32, 1.68, { indoor: true }).hit;
  for (const { i, origin, size, center } of probes) {
    if (i === 113) {
      expect(hit(origin, 1.5)).toBe(false);
      expect(hit(origin + 0.85, 1.5)).toBe(true);
      expect(hit(origin - 0.85, 1.5)).toBe(true);
      continue;
    }
    const counter = i === 215 || i === 216;
    const x = origin + center[0],
      y = center[1];
    for (const sign of [-1, 1]) {
      expect(hit(x + sign * (size.x / 2 + 0.1), y)).toBe(true);
      const edge = counter ? size.y / 2 : i === 475 ? 0.54 : 0.39;
      expect(hit(x, y + sign * (edge + 0.1))).toBe(true);
      if (!counter) expect(hit(x, y + sign * 1.18)).toBe(false);
    }
  }
  expect(bvh.getStats().indoorTriangles).toBeGreaterThanOrEqual(56);
});

it('实景碰撞树有余量，教室门分组，商业街墙体、铺位与宿舍门槛', () => {
  const world = createCollisionWorld(meta.data),
    elevation = createElevationField(meta.data);
  const indoor = new IndoorManager(null, createCampusIndex(meta), world);
  const bvh = new BvhWorldCollider();
  const material = new THREE.MeshBasicMaterial(),
    r = Object.assign(Object.create(CampusRenderer.prototype), {
      scene: new THREE.Scene(),
      meta,
      data: meta.data,
      core: {},
      nodes: [],
      specCount: 0,
      totalTriangles: 0,
      activityObstacles: [],
      staticPropObstacles: [],
      trashcanAnchors: [],
      flowerAnchors: [],
      _surfaceMaterial: () => material,
      _buildGateLettering() {},
      materials: { pane: [material, material] },
      _excludedBikes: buildBikeExclusions(meta),
      vehicleRegistry: { bikeTemplates: new Map(), carTemplates: new Map(), bikes: [], cars: [] },
      bvhCollider: bvh,
      isOnCarRoad: () => false,
    });
  let dynamic = 0,
    staticRooms = 0;
  const add = bvh.addSpecMesh.bind(bvh);
  bvh.addSpecMesh = (spec, xyz, ind, matrices, colors) => {
    if (/^教室模块/.test(spec.name)) {
      const inside = (i) => {
        const x = xyz[i] + spec.c[0],
          y = xyz[i + 1] + spec.c[1],
          z = xyz[i + 2] + spec.c[2];
        return x >= 3.19 && x <= 4.225 && y >= -5.04 && y <= -4.7 && z >= -0.01 && z <= 2.245;
      };
      let faces = 0;
      for (let j = 0; j < ind.length; j += 3)
        if (ind[j] !== ind[j + 1] && inside(ind[j] * 3) && inside(ind[j + 1] * 3) && inside(ind[j + 2] * 3))
          faces++;
      if (spec.keepFrontLeaf) staticRooms += matrices.length;
      else dynamic += matrices.length;
      if (faces !== (spec.keepFrontLeaf ? 59 : 0)) throw Error(spec.name + ' ' + faces);
    }
    add(spec, xyz, ind, matrices, colors);
  };
  decode((spec, xyz, colors, ind, i) => {
    try {
      if (!['people', 'bike', 'car', 'tree', 'leaves', 'flower'].includes(spec.g))
        r._addSpec(spec, xyz, colors, ind);
    } catch (e) {
      console.log(i, spec.name);
      throw e;
    }
  });
  indoor.registerBvhDoorExemptions(bvh);
  bvh.build();
  world.attachBvh(bvh);
  elevation.attachFloorBvh(bvh);

  expect([dynamic, staticRooms]).toEqual([610, 282]);
  expect(bvh.getStats().triangles).toBeGreaterThan(1650000);
  expect(bvh.getStats().triangles).toBeLessThan(bvh.maxTriangles);
  expect(bvh.getStats().indoorTriangles).toBeLessThan(bvh.maxIndoorTriangles);
  for (const site of ['D21A', 'D21B']) {
    const door = indoor.getEntranceBySiteId(site),
      dir = site === 'D21A' ? -1 : 1;
    const player = { x: door.lineX, y: door.lineY, z: 0.27, vy: dir };
    expect(indoor.checkAutoEnter(player, 1)?.siteId).toBe(site);
    expect(indoor.getBuildingFloors(site).floors.find((s) => s.level === 1).name).toContain(site.slice(1));
    expect(bvh.resolveCapsule(player.x, player.y, 0.27, 0.32, 1.68).hit).toBe(false);
    for (const side of [-1, 1]) {
      const x = door.lineX + side * 2.4;
      expect(indoor.checkAutoEnter({ ...player, x }, 1)).toBeNull();
      expect(indoor.findEnterableSiteContaining(x, door.lineY - dir * 0.2, 0.27)?.id).not.toBe(site);
      expect(bvh.resolveCapsule(x, door.lineY, 0.27, 0.32, 1.68).hit).toBe(true);
    }
  }
  function walk(from, to, z = -5.188) {
    const [sx, sy] = from,
      [tx, ty] = to;
    const [a, b] = sunkenUvToWorld(sx, sy),
      [x, y] = sunkenUvToWorld(tx, ty),
      len = Math.hypot(x - a, y - b);
    let p = { x: a, y: b },
      d = 0;
    for (let k = 0; k < Math.ceil(len / 0.045); k++) {
      const o = bvh.resolveCapsule(p.x + (0.045 * (x - a)) / len, p.y + (0.045 * (y - b)) / len, z, 0.32, 1.68, {
        prevX: p.x,
        prevY: p.y,
      });
      p = o;
      z = elevation.sample(p.x, p.y, z);
      d = Math.hypot(p.x - a, p.y - b);
    }
    return [d, z].map((v) => +v.toFixed(2));
  }
  const paths = [
    [
      [-39, -6],
      [-32, -6],
    ],
    [
      [-39, 5.5],
      [-32, 5.5],
    ],
    [
      [-41.5, 3],
      [-46, 3],
    ],
    [[-39, 15], [-33, 15], -4.906],
    [
      [-38, 6],
      [-43, 6],
    ],
    [[-25, 0], [-25, -6], -4.906],
    [
      [-22, 8],
      [-22, 12],
    ],
  ];

  expect(paths.map((p) => walk(...p)[0])).toEqual([1.98, 1.3, 1.83, 2.11, 0.58, 2.33, 1.52]);
  expect(elevation.sample(...sunkenUvToWorld(-14, 12.1), 0)).toBeCloseTo(0.272, 3);
  for (const [u, v] of [
    [-30.2, -1.5],
    [-24, -1.8],
    [-39, 17],
  ])
    expect(elevation.sample(...sunkenUvToWorld(u, v), -5.188)).toBeCloseTo(-4.906, 3);
  function exploreMarket() {
    // 在地下层从西门前向八个方向扩展，每格 0.25 米。以实测店内可站立位置为可达参考。
    const seen = new Set(),
      queue = [[-32, 0, -5.188]],
      shops = meta.items.filter((s) => /生活荟 · \d+ 号铺/.test(s.name));
    const reached = new Set(),
      blocked = new Set();
    for (let k = 0; k < queue.length; k++) {
      const [u, v, z] = queue[k];
      if (u < -47.1 || u > 43.8 || v > 19.4 || v < -26.5 || (u > -11.8 && (v < -14.6 || v > 16.6)))
        return [u, v, z];
      for (const s of shops) {
        // 03、04、05 的柜台前沿在 v=2.94，柜台前可站在 v=2.5，中心在柜台后。
        const front = s.c[1] > 0;
        if (Math.hypot(u - s.c[0], v - (front ? 2.5 : s.c[1])) < 0.36) reached.add(s.name);
      }
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const a = u + i * 0.25,
            b = v + j * 0.25,
            key = a * 4000 + b * 4;
          if (seen.has(key) || blocked.has(key)) continue;
          const [x, y] = sunkenUvToWorld(a, b),
            h = elevation.sample(x, y, z);
          if (h > -1 || Math.abs(h - z) > 0.5) continue;
          const p = bvh.resolveCapsule(x, y, h, 0.32, 1.68);
          if (Math.hypot(p.x - x, p.y - y) > 0.005) {
            blocked.add(key);
            continue;
          }
          seen.add(key);
          queue.push([a, b, h]);
        }
    }
    return [queue.length, reached.size, shops.filter((s) => !reached.has(s.name)).map((s) => s.name)];
  }

  expect(exploreMarket()).toEqual([expect.any(Number), 8, []]);
  function roads() {
    const zones = new Map();
    let sampled = 0;
    for (const f of meta.data.features) {
      if (f.geometry?.type !== 'LineString' || !f.properties?.highway) continue;
      const coords = f.geometry.coordinates;
      for (let i = 1; i < coords.length; i++) {
        const [a, b] = coords[i - 1],
          [c, d] = coords[i],
          n = Math.ceil(Math.hypot(c - a, d - b));
        for (let j = 0; j < n; j++) {
          const x = a + ((c - a) * j) / n,
            y = b + ((d - b) * j) / n;
          sampled++;
          const pos = bvh.resolveCapsule(x, y, elevation.sample(x, y, 0), 0.32, 1.68);
          if (Math.hypot(pos.x - x, pos.y - y) > 0.01) {
            const zone = Math.round(x / 100) * 100 + ',' + Math.round(y / 100) * 100;
            zones.set(zone, (zones.get(zone) || 0) + 1);
          }
        }
      }
    }
    return [sampled, Object.fromEntries([...zones].sort())];
  }
  expect(roads()).toEqual([
    36704,
    {
      '-100,-100': 17,
      '-1000,-100': 8,
      '-1000,-200': 24,
      '-1000,100': 6,
      '-200,-100': 7,
      '-200,-200': 2,
      '-200,200': 23,
      '-700,100': 1,
      '-800,200': 6,
      '0,-300': 2,
      '300,100': 10,
      '300,200': 1,
      '400,100': 1,
      '400,200': 1,
      '400,300': 1,
    },
  ]);
  bvh.dispose();
}, 60000);
