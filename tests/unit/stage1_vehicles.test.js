import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NpcManager } from '../../src/entities/npcManager.js';
import { VehicleManager } from '../../src/entities/vehicleManager.js';
import { EBIKE_CATALOG } from '../../src/entities/vehicleCatalog.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { addExtraParkedFleet } from '../../src/world/campusAdditions.js';
import { buildBikeExclusions, CampusRenderer } from '../../src/world/campusRenderer.js';
import { BIKE_STATIONS } from '../../src/world/constants.js';
import { installFakeDocument } from './testDoubles.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))));
let restore;
beforeAll(() => { restore = installFakeDocument(); });
afterAll(() => restore());

function bikeRenderer(bikes = []) {
  const bikeTemplates = new Map(['blue', 'electric'].map(key => [key, {
    key, isEbike: key === 'electric', geometry: new THREE.BufferGeometry(), material: new THREE.MeshBasicMaterial(),
  }]));
  return {
    scene: new THREE.Scene(),
    vehicleRegistry: { bikeTemplates, bikes, cars: [], originalBikeCount: bikes.length },
    createLiveVehicleMesh: () => ({ mesh: new THREE.Group(), setPose() {} }),
    setStaticVehicleVisible: vi.fn(),
  };
}

describe('Stage 1 · 全校静态单车与电动车', () => {
  it('跨模板、跨网格统计邻车，剔除车道内的密集车辆和孤车，保留站点', () => {
    const station = BIKE_STATIONS[0];
    const items = ['共享单车', '助力单车', '电动单车'].map((name, i) => ({
      g: 'bike', name, t: [[100 + i, -1 + i], [200 + i, 3.1]],
    }));
    items[0].t.push([500, 400], [station.x, station.y]);
    const roads = [[190, 0, 210, 0]];
    expect(buildBikeExclusions({ items }, roads)).toEqual(new Set(['0:1', '1:1', '2:1', '0:2']));
  });

  it('剔除中间一辆后，渲染槽位、骑行句柄与 BVH 均只包含保留的两辆车', () => {
    const spec = { g: 'bike', name: '共享单车', r: 1, t: [[1, 1], [2, 1], [3, 1]] };
    const renderer = {
      ...bikeRenderer(), meta: { items: [spec] }, core: {}, nodes: [], specCount: 0, totalTriangles: 0,
      _excludedBikes: new Set(['0:1']), _surfaceMaterial: () => new THREE.MeshBasicMaterial(),
      bvhCollider: { addSpecMesh: vi.fn() },
    };
    CampusRenderer.prototype._addSpec.call(renderer, spec,
      new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), new Uint8Array(12), new Uint16Array([0, 1, 2]));
    const [{ mesh }] = renderer.nodes;
    expect(mesh.count).toBe(2);
    expect([mesh.instanceMatrix.getComponent(0, 12), mesh.instanceMatrix.getComponent(1, 12)]).toEqual([1, 3]);
    expect(renderer.vehicleRegistry.bikes.map(b => [b.x, b.slotIndex])).toEqual([[1, 0], [3, 1]]);
    expect(renderer.bvhCollider.addSpecMesh.mock.calls[0][3].map(m => m.elements[12])).toEqual([1, 3]);
  });

  it('修远三区七辆单车沿路缘停放，步道中线双向通行，归位后不再占道', () => {
    const renderer = {
      ...bikeRenderer(), meta, core: {}, nodes: [], specCount: 0, totalTriangles: 0,
      _excludedBikes: buildBikeExclusions(meta), _surfaceMaterial: () => new THREE.MeshBasicMaterial(),
      bvhCollider: { addSpecMesh() {} },
    };
    for (const spec of meta.items.filter(s => s.g === 'bike')) {
      CampusRenderer.prototype._addSpec.call(renderer, spec,
        new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), new Uint8Array(12), new Uint16Array([0, 1, 2]));
    }
    const bikes = renderer.vehicleRegistry.bikes;
    expect(bikes).toHaveLength(931);
    const row = bikes.filter(b => Math.abs(b.x + 296.45) < 5 && Math.abs(b.y - 20) < 5).sort((a, b) => a.y - b.y);
    expect(row).toHaveLength(7);
    for (const [i, b] of row.entries()) {
      expect(b.x).toBeCloseTo(-293.8);
      expect(b.y).toBeCloseTo(20 + (i - 3) * 1.15);
      expect(b.heading).toBeCloseTo(Math.PI / 2);
      expect(b.mesh.instanceMatrix.getComponent(b.slotIndex, 12)).toBeCloseTo(b.homeMatrix[12]);
    }
    const world = createCollisionWorld(meta.data);
    const vm = new VehicleManager(renderer, world);
    const bike = row[3];
    vm.enterCandidate(vm.findNearestInteractable(bike.x, bike.y));
    expect(bike.occupied).toBe(true);
    vm.exitActive({ sound: false });
    vm.update(15, bike);
    expect(world.obstacles.get(bike.id)).toMatchObject({ x: bike.x, y: bike.y, enabled: true });
    for (const dir of [1, -1]) {
      const path = world.moveCircle(-296.45, 20 - dir * 5, 0, dir * 10, 0.42);
      expect(path.hit).toBe(false);
      expect(path.y).toBeCloseTo(20 + dir * 5);
    }
    vm.dispose();
  });

  it('24 种原版模板保留 931 辆，原车无首尾相接，10 处增补车队严格垂直并排', () => {
    const excluded = buildBikeExclusions(meta);
    const bikes = [];
    for (const [j, spec] of meta.items.entries()) {
      if (spec.g !== 'bike') continue;
      for (const [i, [x, y, , a]] of spec.t.entries()) {
        if (!excluded.has(`${j}:${i}`)) bikes.push({ x, y, heading: -a });
        else expect(spec.name).not.toMatch(/^电动单车/);
      }
    }
    expect(excluded.size).toBe(174);
    expect(bikes).toHaveLength(931);
    const renderer = bikeRenderer(bikes);
    const collision = createCollisionWorld(meta);
    const { count } = addExtraParkedFleet(renderer, collision);
    expect(count).toBe(102);
    expect(renderer.vehicleRegistry.originalBikeCount).toBe(931);
    let ends = 0, adjacent = 0;
    for (const b of bikes) {
      const extra = b.id?.startsWith('extra-');
      let neighbors = 0;
      for (const other of bikes) {
        if (b === other) continue;
        const dx = other.x - b.x, dy = other.y - b.y;
        if (Math.abs(dx) >= 2 || Math.abs(dy) >= 2) continue;
        const dist = Math.hypot(dx, dy);
        if (dist >= 2) continue;
        const dot = Math.abs((dx * Math.sin(b.heading) + dy * Math.cos(b.heading)) / dist);
        expect(dot).toBeLessThan(extra ? 0.20 : 0.65);
        if (extra) {
          expect(dist).toBeCloseTo(1.15);
          expect(other.heading).toBe(b.heading);
          neighbors++;
        } else adjacent++;
      }
      if (extra) {
        expect([1, 2]).toContain(neighbors);
        if (neighbors === 1) ends++;
        expect(collision.isInGrass(b.x, b.y, 0.9)).toBe(false);
        expect(collision.isSafe(b.x, b.y, 3.2)).toBe(true);
        expect(b.homeMatrix[4]).toBeCloseTo(Math.sin(b.heading));
        expect(b.homeMatrix[5]).toBeCloseTo(Math.cos(b.heading));
      }
    }
    expect(adjacent).toBeGreaterThan(2000);
    expect(ends).toBe(2 * 10);
  });
});

describe('Stage 1 · 停稳后计时与归还', () => {
  it('F 键骑走后距车 15m 时恢复原车并清理临时碰撞体', () => {
    const handle = { id: 'bike-0', kind: 'bike', templateKey: 'blue', x: 0, y: 0, z: 0, heading: 0 };
    const renderer = bikeRenderer([handle]);
    const collision = createCollisionWorld({ features: [] });
    const vm = new VehicleManager(renderer, collision);
    vm.enterCandidate(vm.findNearestInteractable(0, 0));
    vm.exitActive({ sound: false });
    vm.update(1, { x: 14.99, y: 0 });
    expect(handle.occupied).toBe(true);
    expect(collision.obstacles.has('parked-bike-0')).toBe(true);
    vm.update(0, { x: 15, y: 0 });
    expect(handle.occupied).toBe(false);
    expect(collision.obstacles.has('parked-bike-0')).toBe(false);
    expect(collision.obstacles.get(handle.id).enabled).toBe(true);
    expect(renderer.setStaticVehicleVisible).toHaveBeenLastCalledWith(handle, true);
    vm.dispose();
  });

  it('B 键召唤车滑行时间不计入 15 秒，回收后旧候选不能重新骑走', () => {
    const notice = vi.fn();
    const vm = new VehicleManager(bikeRenderer(), null, null, { onReturnNotice: notice });
    const rec = vm.summonBikeNear(0, 0);
    vm.exitActive({ carrySpeed: 3.2, sound: false });
    for (let i = 0; i < 8; i++) vm.update(0.25, { x: -2, y: 0 });
    expect(rec.parkedAt).toBe(2);
    const candidate = vm.findNearestInteractable(rec.x, rec.y);
    vm.update(14.99, rec);
    expect(notice).not.toHaveBeenCalled();
    vm.update(0.01, rec, candidate);
    expect(notice).toHaveBeenCalledWith('7MA 共享单车已自动回收');
    expect(vm.enterCandidate(candidate)).toBeNull();
    vm.dispose();
  });

  it.each([false, true])('被弃车归位重置追击者，反抢不会重复触发回调，电动=%s', isEbike => {
    const npcManager = Object.assign(Object.create(NpcManager.prototype), { _outdoorVisible: true });
    const npc = {
      hijacked: true, behavior: 'chase_hijacker', vehicleKind: 'bike', chaseVehicleRef: {},
      bikeMesh: { setVisible: vi.fn() }, character: { root: new THREE.Group() },
    };
    const vm = new VehicleManager(bikeRenderer());
    const onReturn = vi.fn(() => npcManager.restoreHijackedNpcVehicle(npc));
    const rec = vm.enterHijackedVehicle({ isEbike, catalogSpec: isEbike ? EBIKE_CATALOG[0] : null, onReturn });
    vm.exitActive({ sound: false });
    vm.update(15, rec);
    expect(npc).toMatchObject({ behavior: 'cycle', hijacked: false, chaseVehicleRef: null });
    expect(npc.bikeMesh.setVisible).toHaveBeenCalledWith(true);
    expect(vm.reclaimHijackedRecord(rec)).toBe(false);
    const reclaimed = vm.enterHijackedVehicle({ onReturn });
    vm.exitActive({ sound: false });
    expect(vm.reclaimHijackedRecord(reclaimed)).toBe(true);
    vm.update(15, rec);
    expect(onReturn).toHaveBeenCalledTimes(1);
    vm.dispose();
  });

  it('汽车仍按 30 秒或 22 米归还', () => {
    const vm = new VehicleManager(bikeRenderer());
    for (const byTime of [true, false]) {
      const rec = vm.enterHijackedVehicle({ kind: 'car' });
      vm.exitActive({ sound: false });
      vm.update(29, { x: 21, y: 0 });
      expect(rec.returned).toBeFalsy();
      vm.update(byTime ? 1 : 0, { x: byTime ? 21 : 22, y: 0 });
      expect(rec.returned).toBe(true);
    }
    vm.dispose();
  });
});
