import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Scene } from 'three';
import { CampusCatManager } from '../../src/entities/campusCatManager.js';
import { createStylizedCharacter } from '../../src/entities/stylizedCharacter.js';
import { CampusWalkGraph, walkRoadKind } from '../../src/entities/campusWalkGraph.js';
import { createNpcPersistentProfile, getNpcDialogue, getNpcProfile, PERSONA_TYPES } from '../../src/entities/npcDialogues.js';
import { NpcManager } from '../../src/entities/npcManager.js';
import { NpcSpatialHash, stepOutdoorNpcMove } from '../../src/entities/npcNavigation.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { decodeChunk } from '../../src/world/assetLoader.js';
import { createElevationField } from '../../src/world/elevation.js';
import { installFakeDocument } from './testDoubles.js';

describe('Stage 1 · NPC 身份和台词', () => {
  it('240 份档案覆盖 20 个学院和 12 类人设，交互与路过台词使用当前档案', () => {
    const colleges = new Set(), personas = new Set();
    const roles = ['student', 'teacher', 'international', 'couple', 'squad', 'athlete', 'cyclist', 'barista', 'warden', 'driver'];
    for (const role of roles) {
      for (let i = 0; i < 24; i++) {
        const profile = createNpcPersistentProfile(role, Math.random, i);
        expect(profile).toMatchObject(getNpcProfile(role, Math.random, i));
        const { college, personaType, grade, roleBadge, activity } = profile;
        colleges.add(college);
        personas.add(personaType);
        if (personaType === 'freshman_stem') expect(['大一', '大二']).toContain(grade);
        if (personaType === 'senior_grad') expect(grade).toBe('大四');
        if (personaType === 'postgrad_lab') {
          expect(['研一', '研二']).toContain(grade);
          expect(activity).toMatch(/实验|课题组|研究|论文|开题/);
        }
        if (role === 'student') expect(roleBadge).toBe(`${grade} · ${college}`);
        if (role === 'teacher') expect(roleBadge).toBe(`${college} · 教师`);
        const npc = { role, profile, topic: 'teaching', seed: i };
        const lines = [];
        for (let n = 0; n < 64; n++) {
          npc._interactiveTurn = n < 16;
          npc.lineOffset = n;
          lines.push(getNpcDialogue(npc));
        }
        const dialogue = lines.join('\n');
        expect(dialogue).not.toMatch(/\{college\}|\{grade\}|\bB1\b|我公路的|Highway & Bridge/);
        if (role === 'student') expect(dialogue).toContain(`我是${college}的`);
        if (role === 'international') expect(dialogue).toContain(`我在${college}认识`);
        if (personaType !== 'freshman_stem') expect(dialogue).not.toMatch(/高数下册|大物实验/);
        if (personaType !== 'senior_grad') expect(dialogue).not.toContain('改毕业论文');
        if (personaType === 'postgrad_lab') expect(dialogue).toContain(`我读${grade}`);
        if (role === 'teacher' || role === 'warden' || role === 'driver' || role === 'barista') {
          expect(dialogue).not.toMatch(/同学叫我起床|谢谢老师|谢谢阿姨|老师好！|师傅辛苦了|课堂签到/);
        }
      }
    }
    expect([...personas].sort()).toEqual([...PERSONA_TYPES].sort());
    expect(colleges.size).toBe(20);
    expect(colleges.has('机器人与具身智能学院')).toBe(true);
  });
});

it('隐藏的学生和猫跳过整棵子树，重新显示首帧恢复姿态', () => {
  const restore = installFakeDocument();
  const scene = new Scene();
  const student = createStylizedCharacter({}, { sharedMaterials: true });
  scene.add(student.root);
  const cats = new CampusCatManager(scene, null, null);
  try {
    for (const root of [student.root, cats.cats[0].mesh.root]) {
      scene.updateMatrixWorld();
      const child = root.children[0];
      const x = child.matrixWorld.elements[12];
      root.visible = false;
      root.position.x += 6;
      scene.updateMatrixWorld(true);
      expect(child.matrixWorld.elements[12]).toBe(x);
      root.visible = true;
      scene.updateMatrixWorld();
      expect(child.matrixWorld.elements[12]).toBeCloseTo(x + 6);
    }
  } finally {
    cats.dispose();
    student.dispose();
    restore();
  }
});

it('远处队员逐帧跟随，累计移动半米才重新采样高度', () => {
  let calls = 0;
  const manager = Object.assign(Object.create(NpcManager.prototype), {
    elevation: { sample: x => { calls++; return x; } },
  });
  const leader = { x: 10, y: 12, heading: 0 };
  const npc = { squadLeader: leader, squadOffset: { side: 1, back: 0 }, z: 0 };
  for (const x of [10, 10, 10.2, 10.49, 10.5]) {
    leader.x = x;
    manager._syncFollowOffscreen(npc);
    expect(npc.x).toBe(x + 1);
    expect(npc.z).toBe(x < 10.5 ? 11 : 11.5);
  }
  expect(calls).toBe(2);
});

describe('Stage 1 · 步道分流和防聚堆', () => {
  it('等角路口 9:1 优先步道，禁用偏好后恢复等权，车道路肩避开危险区域', () => {
    for (const kind of ['steps', 'path', 'pedestrian', 'footway']) expect(walkRoadKind(kind)).toBe('sidewalk');
    for (const kind of ['residential', 'service', 'unclassified']) expect(walkRoadKind(kind)).toBe('road');
    const graph = new CampusWalkGraph({ features: [] });
    graph._addSegment(600, 100, 600, 110);
    graph._addSegment(600, 110, 610, 110, null, null, false, 'road');
    graph._addSegment(600, 110, 590, 110);
    const [prev, road] = graph.edges.slice(-3);
    const count = preferSidewalk => {
      let n = 0;
      for (let i = 0; i < 100; i++) {
        const pick = graph.nextEdgeFrom(prev.b, prev.id, 0, 1, () => (i + 0.5) / 100, { preferSidewalk });
        if (pick.edge.roadKind === 'sidewalk') n++;
      }
      return n;
    };
    expect(count(true)).toBe(90);
    expect(count(false)).toBe(50);
    const rng = () => 0.5;
    expect(graph.samplePointOnEdge(road, rng).y).toBe(107);
    graph.collision = { containsWater: (x, y) => x > 609 && y < 109 };
    expect(graph.samplePointOnEdge(road, rng).y).toBe(113);
    graph.collision.isInGrass = (_x, y) => y > 111;
    expect(Math.abs(graph.samplePointOnEdge(road, rng).latOff)).toBeLessThanOrEqual(1);
  });

  it('同向五人以上持续堵住时才触发随机侧移，视距外分散也走实体碰撞', () => {
    const pedestrians = new NpcSpatialHash();
    const actor = { x: 0, y: 0, z: 0, heading: 0, behavior: 'walk' };
    pedestrians.insert(actor);
    for (let i = 0; i < 5; i++) pedestrians.insert({ ...actor, x: i * 0.4 });
    let probes = 0;
    const ctx = { pedestrians, rng: () => 0.75, fastOffscreen: true,
      collision: { resolvePoint(x, y) { probes++; return { x, y }; } } };
    for (let k = 0; k < 20; k++) {
      actor.y = 0; // 前排始终将行人挤回原位
      stepOutdoorNpcMove(actor, 0, 10, 1, 0.125, ctx); // 精确累计 2.5 秒
    }
    expect(actor.x).toBe(0);
    stepOutdoorNpcMove(actor, 0, 10, 1, 0.1, ctx);
    expect(Math.abs(actor.x)).toBeGreaterThan(0.08);
    expect(probes).toBeGreaterThan(0);
  });
});

function readAsset(file) {
  return readFileSync(new URL(`../../public/assets/${file}`, import.meta.url));
}

// 两块体育场网格已烘焙朝向且无额外实例变换，使用真实几何校验看台与跑道。
function buildStadiumBvh(meta) {
  const bvh = new BvhWorldCollider();
  let first = 0;
  for (const { file, last } of JSON.parse(readAsset('manifest.json')).geo) {
    if (first <= 561 && last >= 555) {
      let i = first;
      decodeChunk(new Uint8Array(gunzipSync(readAsset(file))), meta.items, first, last, (spec, xyz, colors, ind) => {
        const id = i++;
        if (id === 555 || id === 561) bvh.addSpecMesh(spec, xyz, ind, [new Matrix4().makeTranslation(...spec.c)], colors);
      });
    }
    first = last + 1;
  }
  bvh.build();
  return bvh;
}

it('千人真实路网中步道优先、骑行及汽车走车道，56 名运动员分六道绕场且换时段不跑进楼', () => {
  const meta = JSON.parse(gunzipSync(readAsset('meta.json.gz')));
  const bvh = buildStadiumBvh(meta);
  const collision = createCollisionWorld(meta.data);
  const elevation = createElevationField(meta.data);
  collision.attachBvh(bvh);
  elevation.attachFloorBvh(bvh);
  const restore = installFakeDocument();
  const mgr = new NpcManager(null, meta.data, collision, elevation);
  try {
    const walkers = mgr.npcs.filter(n => n.graphEdge);
    const onRoad = walkers.filter(n => n.graphEdge.roadKind === 'road');
    expect(mgr.walkGraph.sidewalkEdges.length).toBeGreaterThan(200);
    expect(onRoad.length).toBeGreaterThan(0);
    expect(onRoad.length).toBeLessThan(walkers.length * 0.25);
    for (const n of onRoad) {
      const e = n.graphEdge;
      const offset = () => Math.abs((n.x - e.ax) * e.dy - (n.y - e.ay) * e.dx);
      expect(offset()).toBeGreaterThanOrEqual(2.59);
      mgr._advanceRoute(n, 0.2, true);
      expect(offset()).toBeGreaterThanOrEqual(2.59);
    }
    expect(mgr.cyclists).toHaveLength(120);
    expect(mgr.carDrivers).toHaveLength(25);
    const motorRoutes = new Set(meta.data.features.filter(f => walkRoadKind(f.properties?.highway) === 'road')
      .map(f => f.geometry.coordinates));
    for (const n of [...mgr.cyclists, ...mgr.carDrivers]) {
      expect(motorRoutes.has(n.route)).toBe(true);
      if (n.riderKind === 'teacher') expect(n.profile.grade).toBe('教师');
    }
    const athletes = mgr.npcs.filter(n => n.role === 'athlete');
    expect(athletes).toHaveLength(56);
    expect(athletes.filter(n => n.x < 0)).toHaveLength(32);
    const lanes = new Set(athletes.map(n => n.route));
    expect(lanes.size).toBe(6);
    expect(new Set(athletes.map(n => `${n.x},${n.y}`)).size).toBe(56);
    for (const route of lanes) {
      for (const [x, y] of route) {
        const west = x < 0;
        expect(Math.hypot(x - (west ? -722 : 729.5), y - (west ? -111.4 : 256.7))).toBeLessThan(95);
        const z = elevation.sample(x, y, 0);
        expect(z).toBeGreaterThan(0.18);
        expect(bvh.resolveCapsule(x, y, z, 0.38, 1.62).hit).toBe(false);
      }
    }
    for (const clockMinutes of [540, 1050, 1240]) {
      mgr.setContext({ clockMinutes });
      expect(athletes.every(n => !n.graphEdge && lanes.has(n.route) && n.topic === 'sports')).toBe(true);
      const cells = new Map();
      let unsafe = 0;
      for (const n of mgr.npcs) {
        const key = `${Math.floor(n.x / 60)},${Math.floor(n.y / 60)}`;
        cells.set(key, (cells.get(key) ?? 0) + 1);
        if (n.z >= -2 && (collision.containsBuilding(n.x, n.y) || collision.containsWater(n.x, n.y))) unsafe++;
      }
      expect(unsafe).toBe(0);
      expect(cells.size).toBeGreaterThanOrEqual(80);
      expect(Math.max(...cells.values())).toBeLessThanOrEqual(18);
    }
  } finally {
    mgr.dispose();
    restore();
    bvh.dispose();
  }
});
