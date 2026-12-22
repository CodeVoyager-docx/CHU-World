import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CameraController } from '../../src/camera/cameraController.js';
import { BlockAvatar } from '../../src/entities/avatar.js';
import { Bike7maManager, createBikeModel } from '../../src/entities/bike7ma.js';
import { TeleportEffectManager } from '../../src/entities/teleportBeam.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { createElevationField } from '../../src/world/elevation.js';
import { createBikeState, stepBike } from '../../src/physics/movement.js';
import { MapViewport, drawCampusMap } from '../../src/ui/mapDrawing.js';
import { buildCampusIndex } from '../../src/world/campusIndex.js';
import { createCanvasContextStub, createFakeCanvas, installFakeDocument } from './testDoubles.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));
let restoreDocument;

beforeAll(() => { restoreDocument = installFakeDocument(); });
afterAll(() => { restoreDocument?.(); });

describe('三态相机控制器', () => {
  it('roam 初始背后视角、拖拽 yaw/pitch、滚轮缩放、V 平滑第一人称', () => {
    const cam = new THREE.PerspectiveCamera(53, 16 / 9, 0.1, 10000);
    const ctrl = new CameraController(cam, { elevation: () => 0 });
    ctrl.setRoamPose({ yaw: 0, pitch: -0.16, zoom: 7.2 });
    ctrl.update(1 / 60, { playerPos: { x: 0, y: 0, z: 0 }, input: {} });
    expect(cam.position.y).toBeLessThan(-5);
    expect(cam.position.z).toBeGreaterThan(1);
    const yaw0 = ctrl.yaw, pitch0 = ctrl.pitch;
    ctrl.rotateBy(120, -35);
    expect(ctrl.yaw).toBeGreaterThan(yaw0);
    expect(ctrl.pitch).toBeGreaterThan(pitch0);
    ctrl.handleWheel(-220);
    for (let i = 0; i < 60; i++) ctrl.update(1 / 60, { playerPos: { x: 0, y: 0, z: 0 } });
    expect(ctrl.zoomCurrent).toBeLessThan(6.2);
    ctrl.toggleFirstPerson();
    for (let i = 0; i < 120; i++) ctrl.update(1 / 60, { playerPos: { x: 0, y: 0, z: 0 } });
    expect(ctrl.viewMode).toBe('first');
    expect(ctrl.firstBlend).toBeGreaterThan(0.96);
    expect(cam.position.z).toBeCloseTo(1.64, 1);
  });

  it('aerial 俯瞰、缩放与室内视点切换均输出有限相机矩阵', () => {
    const cam = new THREE.PerspectiveCamera(53, 16 / 9, 0.1, 10000);
    const ctrl = new CameraController(cam, { elevation: () => 0 });
    ctrl.setMode('aerial');
    ctrl.update(1 / 60, { input: { forward: 1, strafe: 0, turn: 0.4, run: true } });
    expect(cam.position.z).toBeGreaterThan(200);
    ctrl.handleWheel(-300);
    for (let i = 0; i < 90; i++) ctrl.update(1 / 60, { input: {} });
    expect(ctrl.aerial.distance).toBeLessThan(700);
    ctrl.setMode('indoor', { view: { eye: [0, -5, 2], target: [0, 0, 1.5], lens: 20 } });
    ctrl.update(1 / 60, {});
    expect(ctrl.mode).toBe('indoor');
    expect(cam.position.toArray().every(Number.isFinite)).toBe(true);
    expect(cam.fov).toBeGreaterThan(42);
    expect(cam.fov).toBeLessThan(72);
    ctrl.returnToRoam();
    expect(ctrl.mode).toBe('roam');
  });
});

describe('方块人主角与 7MA 程序化模型（Node + stub canvas）', () => {
  it('方块人具有完整关节层次、3 套穿搭和 5 类状态动画', () => {
    const scene = new THREE.Scene();
    const avatar = new BlockAvatar(scene);
    expect(avatar.legL.children.length).toBeGreaterThanOrEqual(2);
    expect(avatar.upperBody.children.length).toBeGreaterThan(5);
    expect(avatar.head.children.length).toBeGreaterThan(4);
    for (const id of ['changda-blue', 'casual', 'graduate']) {
      expect(avatar.setOutfit(id)).toBe(id);
    }
    expect(avatar.gradGroup.visible).toBe(true);
    expect(avatar.gownSkirt.visible).toBe(true);
    expect(avatar.cycleOutfit()).toBe('changda-blue');
    avatar.setTransform(10, 20, 0, Math.PI / 2, true, 0.2);
    expect(avatar.root.position.x).toBeLessThan(10);
    expect(avatar.root.position.y).toBeCloseTo(20, 4);
    expect(avatar.visual.rotation.y).toBeCloseTo(0.2, 4);
    avatar.setTransform(10, 20, 0, 0.5, false);
    for (const anim of [
      { speed: 0, moving: false },
      { speed: 4, moving: true, running: false, onGround: true },
      { speed: 8.8, moving: true, running: true, onGround: true },
      { speed: 0, moving: false, onGround: false, jumpCount: 2, vz: 3 },
      { speed: 12, moving: true, riding: true, onGround: true, crankAngle: 2 },
    ]) avatar.update(1 / 30, anim);
    avatar.setFirstPerson(true);
    expect(avatar.root.visible).toBe(false);
    expect(avatar.shadow.visible).toBe(false);
    expect(Number.isFinite(avatar.armR.rotation.x)).toBe(true);
  });

  it('7MA 模型包含车把/车筐/轮组/车灯/尾牌/车撑，管理器生成 14 站 37 辆车', () => {
    const model = createBikeModel();
    const parts = model.userData.parts;
    expect(parts.rearWheel).toBeTruthy();
    expect(parts.frontWheel).toBeTruthy();
    expect(parts.frontSteer).toBeTruthy();
    expect(parts.crankGroup).toBeTruthy();
    expect(parts.basketWire.isLineSegments).toBe(true);
    expect(parts.headGlow.isSprite).toBe(true);
    expect(parts.tailGlow.isSprite).toBe(true);
    expect(parts.kickstand).toBeTruthy();
    model.traverse(o => { if (o.isMesh) expect(o.material).toBeTruthy(); });

    const world = createCollisionWorld(meta.data);
    const elev = createElevationField(meta.data);
    const scene = new THREE.Scene();
    const manager = new Bike7maManager(scene, world, elev);
    expect(manager.stations).toHaveLength(14);
    expect(manager.bikes).toHaveLength(37);
    const st = manager.stations[0];
    const near = manager.findNearestParked(st.safeX, st.safeY, 3.8);
    expect(near).not.toBeNull();
    const bike = manager.mountBike(near.bike, { sound: false });
    expect(manager.ridingBike).toBe(bike);
    expect(bike.state).toBe('ridden');
    const bs = createBikeState(bike.x, bike.y, bike.z, bike.heading);
    for (let i = 0; i < 90; i++) stepBike(bs, { forward: 1, steer: 0, run: true }, 1 / 60, world, elev);
    manager.syncRiding(bs);
    manager.update(1 / 60, null);
    expect(manager.ridingBike.x).toBe(bs.x);
    manager.dismount({ sound: false });
    expect(manager.ridingBike).toBeNull();
    const summoned = manager.summonNear(bs.x, bs.y, 0, 1.9);
    expect(summoned).not.toBeNull();
    expect(manager.ridingBike).toBe(summoned);
    manager.setNight(true);
    expect(summoned.model.userData.parts.headGlow.visible).toBe(true);
    manager.setNight(false);
    expect(summoned.model.userData.parts.headGlow.visible).toBe(false);
  });

  it('传送光柱与跳跃粒子创建、更新并自动清理', () => {
    const scene = new THREE.Scene();
    const manager = new TeleportEffectManager(scene);
    manager.spawnBeam(1, 2, 0, 0.3);
    manager.spawnJumpBurst(1, 2, 0, 0xffffff, true);
    expect(manager.activeCount).toBe(2);
    for (let i = 0; i < 20; i++) manager.update(1 / 20);
    expect(manager.activeCount).toBe(0);
    expect(scene.children.length).toBe(0);
  });
});

describe('2D 地图绘制核心', () => {
  it('全屏与紧凑小地图绘制 489 GeoJSON、站点、选中建筑、玩家 FOV 均不抛错', () => {
    const index = buildCampusIndex(meta);
    const model = index.getMapModel();
    const viewport = new MapViewport(model.bounds).fit(900, 620, 36);
    const ctx = createCanvasContextStub();
    expect(() => drawCampusMap(ctx, 900, 620, viewport, model, {
      selectedId: 'LIB', hoverId: 'WMA', showStations: true, labels: true, grid: true, player: { x: -3, y: 28, yaw: 0 },
    })).not.toThrow();
    const logical = 144, scale = 0.305, px = -3, py = 28;
    const compactCam = { scale, toScreen: (x, y) => [logical / 2 + (x - px) * scale, logical / 2 - (y - py) * scale], visibleBounds: () => ({ minX: -300, maxX: 300, minY: -300, maxY: 300 }) };
    expect(() => drawCampusMap(ctx, 144, 144, compactCam, model, {
      compact: true, activeSiteIds: [], player: { x: px, y: py, yaw: 0.3 },
      labelSites: model.sites.slice(0, 4),
    })).not.toThrow();
  });
});
