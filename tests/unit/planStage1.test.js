import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { it, expect } from 'vitest';
import { NpcManager } from '../../src/entities/npcManager.js';
import { stepOutdoorNpcMove } from '../../src/entities/npcNavigation.js';
import { planBikeClearance } from '../../src/world/bikeClearance.js';
import { buildBikeExclusions } from '../../src/world/campusRenderer.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { installFakeDocument } from './testDoubles.js';

it('空目标与召唤指针只保留指定提示', () => {
  const main = readFileSync(new URL('../../src/main.js', import.meta.url), 'utf8');
  expect(main).toContain("toast('附近没有可交互目标',");
  expect(main).toContain("toast('已召唤鼠标指针，可点击界面或按左键拖移视角',");
  expect(main).not.toMatch(/门、座位、电梯|按 B 召唤 7MA|已隐藏鼠标指针|showLockHint|setPointerLockHint/);
});

it('全校停放单车移出步行线后无需二次调整', () => {
  const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))));
  const world = createCollisionWorld(meta.data);
  const excluded = buildBikeExclusions(meta);
  const moves = planBikeClearance(meta, world, excluded);
  expect(moves.size).toBeGreaterThan(100);
  expect(moves.unresolved).toEqual([]);
  for (const [id, { x, y }] of moves) {
    expect(excluded.has(id)).toBe(false);
    const [j, i] = id.split(':');
    const t = meta.items[j].t[i];
    expect(Math.hypot(x - t[0], y - t[1])).toBeLessThanOrEqual(8.001);
    expect(world.containsBuilding(x, y) || world.containsWater(x, y)).toBeFalsy();
    t[0] = x;
    t[1] = y;
  }
  const again = planBikeClearance(meta, world, excluded);
  expect(again.unresolved).toEqual([]);
  expect(again.size).toBe(0);
});

it('六秒始终未接近目标触发改道，持续前进不会触发', () => {
  const npc = { x: 0, y: 0, z: 0, heading: 0 };
  let move;
  for (let i = 0; i < 63; i++) {
    npc.x = i % 2 * 0.1;
    npc.y = 0;
    move = stepOutdoorNpcMove(npc, 0, 20, 1, 0.1);
    if (move.reroute) break;
  }
  expect(move.reroute).toBe(true);
  for (let i = 0; i < 90; i++) expect(stepOutdoorNpcMove(npc, 0, 20, 1, 0.1).reroute).toBeFalsy();
});

it('门外行人继续沿原路走，不参与楼内碰撞，远离、换层或退出清理', () => {
  const restore = installFakeDocument();
  const mgr = new NpcManager(null, { features: [] }, null, null, { count: 8 });
  try {
    const n = mgr.npcs[0];
    Object.assign(n, { x: 10, y: 0, z: 0, behavior: 'walk', speed: 1.3, graphEdge: null,
      route: [[10, 0], [10, 20]], routeIdx: 1, routeIndex: 1, pauseTimer: 0, _portalGoal: null });
    const floor = { x: 0, y: 0, z: 0, level: 1 }, entry = { x: 0, y: 0 };
    const enter = () => mgr.setIndoorScene('WX3', floor, null, [], { entry });
    enter();
    expect(n.character.root.visible).toBe(true);
    for (let i = 0; i < 15; i++) mgr.update(0.05, entry);
    expect(n.y).toBeGreaterThan(0.1);
    expect(mgr.getDynamicObstaclesNear(n.x, n.y, 3, true)).not.toContain(n);
    mgr.update(0.05, { x: -30, y: 0 });
    expect(n.character.root.visible).toBe(false);
    enter();
    mgr.setIndoorScene('WX3', { ...floor, level: 2 });
    expect(n.character.root.visible).toBe(false);
    enter();
    mgr.setOutdoorVisible(true);
    expect(mgr._keptOutdoor).toHaveLength(0);
  } finally {
    mgr.dispose?.();
    restore();
  }
});
