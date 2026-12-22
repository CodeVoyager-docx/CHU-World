import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CameraController } from '../../src/camera/cameraController.js';
import { PlayerAvatar } from '../../src/entities/stylizedCharacter.js';
import { TeleportEffectManager } from '../../src/entities/teleportBeam.js';
import { installFakeDocument } from './testDoubles.js';

let restoreDocument;
beforeAll(() => { restoreDocument = installFakeDocument(); });
afterAll(() => { restoreDocument?.(); });

describe('v2 相机控制器（已移除航拍）', () => {
  it('支持第三人称、拖拽 yaw/pitch、滚轮缩放、第一人称与室内漫游模式', () => {
    const cam = new THREE.PerspectiveCamera(53, 16 / 9, 0.1, 10000);
    const ctrl = new CameraController(cam, { elevation: () => 0 });
    ctrl.setRoamPose({ yaw: 0, pitch: -0.14, zoom: 6.2 });
    ctrl.update(1 / 60, { playerPos: { x: 0, y: 0, z: 0 }, input: {} });
    expect(cam.position.y).toBeLessThan(-4);
    ctrl.rotateBy(120, -25);
    expect(ctrl.yaw).toBeGreaterThan(0);
    ctrl.toggleFirstPerson();
    for (let i = 0; i < 120; i++) ctrl.update(1 / 60, { playerPos: { x: 0, y: 0, z: 0 } });
    expect(ctrl.viewMode).toBe('first');
    expect(cam.position.z).toBeCloseTo(1.56, 1);

    ctrl.setMode('indoor-roam');
    expect(ctrl.mode).toBe('indoor-roam');
    ctrl.returnToRoam();
    expect(ctrl.mode).toBe('roam');
  });
});

describe('1.68m 微圆角潮玩主角', () => {
  it('支持 4 套穿搭（含大四学士服）、身高 ~1.68m、各姿态动画与第一人称隐藏', () => {
    const scene = new THREE.Scene();
    const avatar = new PlayerAvatar(scene);
    expect(avatar.height).toBeCloseTo(1.68, 2);
    for (const id of ['changda-blue', 'autumn-knit', 'campus-sport', 'graduate']) {
      expect(avatar.setOutfit(id)).toBe(id);
    }
    expect(avatar.gradGroup.visible).toBe(true);
    expect(avatar.gownGroup.visible).toBe(true);
    expect(avatar.cycleOutfit()).toBe('changda-blue');
    avatar.setTransform(10, 20, 0, Math.PI / 2, true, 0.18);
    expect(avatar.root.position.x).toBeLessThan(10);
    expect(avatar.visual.rotation.y).toBeCloseTo(0.18, 4);
    avatar.setFirstPerson(true);
    expect(avatar.root.visible).toBe(false);
    avatar.dispose();
  });

  it('传送光柱与跳跃粒子创建、更新并自动清理', () => {
    const scene = new THREE.Scene();
    const manager = new TeleportEffectManager(scene);
    manager.spawnBeam(1, 2, 0, 0.3);
    expect(manager.activeCount).toBe(1);
    for (let i = 0; i < 20; i++) manager.update(1 / 20);
    expect(manager.activeCount).toBe(0);
  });
});
