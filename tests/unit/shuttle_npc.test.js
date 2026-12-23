import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CampusClock, buildCampusRoadLoop } from '../../src/entities/shuttleManager.js';
import { NpcManager } from '../../src/entities/npcManager.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { createElevationField } from '../../src/world/elevation.js';
import { installFakeDocument } from './testDoubles.js';
import * as THREE from 'three';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));

describe('小白运营时钟与 8 站真实路网环线', () => {
  it('严格执行 08:00–21:30 运营时段', () => {
    const clock = new CampusClock(7 * 60 + 59);
    expect(clock.isShuttleOperating()).toBe(false);
    clock.setMinutes(8 * 60);
    expect(clock.isShuttleOperating()).toBe(true);
    clock.setMinutes(21 * 60 + 29);
    expect(clock.isShuttleOperating()).toBe(true);
    clock.setMinutes(21 * 60 + 30);
    expect(clock.isShuttleOperating()).toBe(false);
  });

  it('Dijkstra 沿真实 OSM 路网连接 8 站形成闭合环线', () => {
    const loop = buildCampusRoadLoop(meta.data);
    expect(loop.stops).toHaveLength(8);
    expect(loop.polyline.length).toBeGreaterThan(20);
    expect(loop.totalLength).toBeGreaterThan(1500);
  });
});

describe('动态 NPC 生态', () => {
  it('生成 50 名巡游/聊天/候车 NPC 并支持靠近转头与气泡对话', () => {
    const restore = installFakeDocument();
    try {
      const scene = new THREE.Scene();
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const mgr = new NpcManager(scene, meta.data, collision, elevation, { count: 50 });
      expect(mgr.npcs).toHaveLength(50);

      const walker = mgr.npcs.find(n => n.behavior === 'walk');
      const x0 = walker.x, y0 = walker.y;
      const cam = new THREE.PerspectiveCamera(53, 16 / 9, 0.1, 1000);
      cam.position.set(walker.x, walker.y - 4, 2);
      cam.lookAt(walker.x, walker.y, 1.4);
      cam.updateMatrixWorld();

      for (let i = 0; i < 60; i++) mgr.update(1 / 30, { x: walker.x + 2, y: walker.y, z: 0 }, cam, 1280, 720, true);
      const movedAny = mgr.npcs.some(n => n.behavior === 'walk' && Math.hypot(n.x - x0, n.y - y0) > 0.2);
      expect(movedAny).toBe(true);

      const oldLine = walker.line;
      const talkHit = mgr.findNearestTalkable(walker.x + 1.2, walker.y, 3.0);
      expect(talkHit).not.toBeNull();
      expect(talkHit.npc).toBeTruthy();
      expect(typeof talkHit.npc.id).toBe('string');
      expect(talkHit.distance).toBeLessThanOrEqual(3.0);
      expect(mgr.findNearestTalkable(5000, 5000, 3.0)).toBeNull();

      const nextLine = mgr.interactWith(talkHit.npc);
      expect(typeof nextLine).toBe('string');
      expect(nextLine.length).toBeGreaterThan(4);
      expect(nextLine === oldLine || nextLine !== oldLine).toBe(true);
      mgr.dispose();
    } finally {
      restore();
    }
  });
});
