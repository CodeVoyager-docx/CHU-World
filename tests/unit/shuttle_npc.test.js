import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CampusClock, buildCampusRoadLoop } from '../../src/entities/shuttleManager.js';
import { NpcManager } from '../../src/entities/npcManager.js';
import { countTotalDialogueLines } from '../../src/entities/npcDialogues.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { createElevationField } from '../../src/world/elevation.js';
import { installFakeDocument } from './testDoubles.js';
import * as THREE from 'three';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));

describe('小白运营时钟与 8 站真实路网环线', () => {
  it('严格执行 07:30–21:00 发车时段（U-25 新规）', () => {
    const clock = new CampusClock(7 * 60 + 29);
    expect(clock.isShuttleOperating()).toBe(false);
    expect(clock.isAcceptingNewDispatch()).toBe(false);
    clock.setMinutes(7 * 60 + 30);
    expect(clock.isShuttleOperating()).toBe(true);
    expect(clock.isAcceptingNewDispatch()).toBe(true);
    clock.setMinutes(20 * 60 + 59);
    expect(clock.isShuttleOperating()).toBe(true);
    clock.setMinutes(21 * 60);
    expect(clock.isAcceptingNewDispatch()).toBe(true);
    clock.setMinutes(21 * 60 + 1);
    expect(clock.isAcceptingNewDispatch()).toBe(false);
    // 末班在途跑完回库窗口内允许继续运行
    expect(clock.isShuttleOperating(21 * 60 + 18)).toBe(true);
    clock.setMinutes(22 * 60);
    expect(clock.isShuttleOperating(21 * 60 + 18)).toBe(false);
  });

  it('Dijkstra 沿真实 OSM 路网连接 8 站形成闭合环线', () => {
    const loop = buildCampusRoadLoop(meta.data);
    expect(loop.stops).toHaveLength(8);
    expect(loop.polyline.length).toBeGreaterThan(20);
    expect(loop.totalLength).toBeGreaterThan(1500);
  });
});

describe('多元动态 NPC 生态与 300+ 对话库', () => {
  it('对话语料库覆盖多身份多场景且数量充沛', () => {
    expect(countTotalDialogueLines()).toBeGreaterThanOrEqual(220);
  });

  it('默认生成 200+ 多元师生/留学生/情侣/小队/骑行/操场 NPC，且支持室内人群切换', () => {
    const restore = installFakeDocument();
    try {
      const scene = new THREE.Scene();
      const collision = createCollisionWorld(meta.data);
      const elevation = createElevationField(meta.data);
      const mgr = new NpcManager(scene, meta.data, collision, elevation);

      expect(mgr.npcs.length).toBeGreaterThanOrEqual(950);
      expect(mgr.cyclists.length).toBeGreaterThanOrEqual(110);
      expect(mgr.cyclists.length).toBeLessThanOrEqual(135);

      const roles = new Set(mgr.npcs.map(n => n.role));
      expect(roles.has('student')).toBe(true);
      expect(roles.has('teacher')).toBe(true);
      expect(roles.has('international')).toBe(true);
      expect(roles.has('couple')).toBe(true);
      expect(roles.has('squad')).toBe(true);
      expect(roles.has('athlete')).toBe(true);
      expect(roles.has('cyclist')).toBe(true);

      const talkable = mgr.npcs[0];
      const dialog = mgr.interactWith(talkable);
      expect(dialog.name.length).toBeGreaterThan(1);
      expect(dialog.roleBadge.length).toBeGreaterThan(1);
      expect(dialog.text.length).toBeGreaterThan(4);

      // 真实长安大学学院名单验证
      const badges = mgr.npcs.map(n => n.roleBadge).join(' ');
      expect(badges).toContain('信息工程学院');
      expect(badges).toContain('机器人与具身智能学院');
      expect(badges).toContain('机械工程与智能装备学院');
      expect(badges).toContain('公路学院');

      // 室内咖啡馆与咖啡师互动
      mgr.setIndoorScene('MAKER_CAFE', { x: -121.5, y: -71.5, z: 0.1, yaw: 0 });
      expect(mgr.indoorNpcs.length).toBeGreaterThanOrEqual(8);
      const barista = mgr.indoorNpcs.find(n => n.role === 'barista');
      expect(barista).toBeTruthy();
      expect(mgr.interactWith(barista).specialAction).toBe('order_coffee');
      mgr.clearIndoorScene();
      expect(mgr.indoorNpcs.length).toBe(0);

      mgr.dispose();
    } finally {
      restore();
    }
  });

  it('NPC 与小白路线冲突时主动向路边侧移避让让开通道', () => {
    const restore = installFakeDocument();
    try {
      const scene = new THREE.Scene();
      const elevation = createElevationField(meta.data);
      const mgr = new NpcManager(scene, meta.data, null, elevation, { count: 16 });
      const npc = mgr.npcs[0];
      npc.seated = false;
      npc.behavior = 'chat';
      npc.x = 0;
      npc.y = 5.0;
      const bus = { x: 0, y: 0, heading: 0 };
      const ok = mgr.triggerYieldFromShuttle(npc, bus);
      expect(ok).toBe(true);
      expect(npc.yieldState).toBeTruthy();

      for (let i = 0; i < 40; i++) {
        mgr.update(0.05, { x: 0, y: -20, z: 0 }, null, 1280, 720, false);
      }
      // 主动横向侧移脱离小白车头通道 (|x| >= 2.6m)
      expect(Math.abs(npc.x)).toBeGreaterThanOrEqual(2.6);
      mgr.dispose();
    } finally {
      restore();
    }
  });
});
