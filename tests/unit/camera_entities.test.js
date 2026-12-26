import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CAMERA_LOOK, CameraController } from '../../src/camera/cameraController.js';
import { PlayerAvatar, SHARED_BOX, SHARED_PLANE } from '../../src/entities/stylizedCharacter.js';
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

    // U-02：第一人称下蹲与趴下眼高平滑过渡（1.56 -> 1.05 -> 0.42）
    ctrl.setViewMode('first');
    for (let i = 0; i < 120; i++) ctrl.update(1 / 60, { playerPos: { x: 0, y: 0, z: 0 }, stance: 'crouch' });
    expect(cam.position.z).toBeCloseTo(1.05, 1);
    for (let i = 0; i < 120; i++) ctrl.update(1 / 60, { playerPos: { x: 0, y: 0, z: 0 }, stance: 'prone' });
    expect(cam.position.z).toBeCloseTo(0.42, 1);
  });

  it('主画面保持稳重线性灵敏度，且 rotateFreeLook 在近边温和补偿下不卡死并覆盖完整俯仰', () => {
    const cam = new THREE.PerspectiveCamera(53, 16 / 9, 0.1, 10000);
    const ctrl = new CameraController(cam, { elevation: () => 0 });
    ctrl.setRoamPose({ yaw: 0, pitch: -0.14, zoom: 6.2 });

    // 1) 主画面中段严格保持线性基准灵敏度（不发飘）
    ctrl.rotateFreeLook(100, 0, { prevX: 540, prevY: 360, viewportWidth: 1280, viewportHeight: 720 });
    expect(ctrl.yaw).toBeCloseTo(100 * CAMERA_LOOK.YAW_SENSITIVITY, 5);

    // 2) R5-EX3（0.8× 基准灵敏度）：从中线滑至右边缘转向 >110°（1.9 rad），全屏横扫可轻松完成 >180° 回头
    ctrl.setRoamPose({ yaw: 0, pitch: -0.14, zoom: 6.2 });
    let x = 640;
    for (let i = 0; i < 64; i++) {
      ctrl.rotateFreeLook(10, 0, { prevX: x, prevY: 360, viewportWidth: 1280, viewportHeight: 720 });
      x += 10;
    }
    expect(ctrl.yaw).toBeGreaterThan(1.9);

    ctrl.setRoamPose({ yaw: 0, pitch: -0.14, zoom: 6.2 });
    let fx = 0;
    for (let i = 0; i < 128; i++) {
      ctrl.rotateFreeLook(10, 0, { prevX: fx, prevY: 360, viewportWidth: 1280, viewportHeight: 720 });
      fx += 10;
    }
    expect(ctrl.yaw).toBeGreaterThan(Math.PI);

    // 3) 从 y=540 向下移到下边缘（180px 空间），必达完整俯角下限 PITCH_MIN
    let y = 540;
    for (let i = 0; i < 18; i++) {
      ctrl.rotateFreeLook(0, 10, { prevX: 640, prevY: y, viewportWidth: 1280, viewportHeight: 720 });
      y += 10;
    }
    expect(ctrl.pitch).toBeCloseTo(CAMERA_LOOK.PITCH_MIN, 2);

    // 4) 从 y=320（且当前在最底俯角）向上移到上边缘，必达完整仰角上限 PITCH_MAX
    y = 320;
    for (let i = 0; i < 32; i++) {
      ctrl.rotateFreeLook(0, -10, { prevX: 640, prevY: y, viewportWidth: 1280, viewportHeight: 720 });
      y -= 10;
    }
    expect(ctrl.pitch).toBeCloseTo(CAMERA_LOOK.PITCH_MAX, 2);
  });
});

describe('1.68m HiBUAA 同款方正像素风主角', () => {
  it('支持 4 套穿搭（含大四学士服）、身高 1.68m、正脸朝 +Y 且 dispose 不销毁共享几何', () => {
    const scene = new THREE.Scene();
    const avatar = new PlayerAvatar(scene);
    expect(avatar.height).toBeCloseTo(1.68, 2);
    const face = avatar.head.getObjectByName('像素正脸');
    expect(face).toBeTruthy();
    expect(face.position.y).toBeGreaterThan(0.2);
    // 验证法线严格朝 +Y（正前方）
    const normal = new THREE.Vector3(0, 0, 1).applyEuler(face.rotation);
    expect(normal.y).toBeCloseTo(1, 3);
    expect(Math.abs(normal.x)).toBeLessThan(0.01);
    expect(Math.abs(normal.z)).toBeLessThan(0.01);

    for (const id of ['changda-blue', 'm-autumn-knit', 'campus-sport', 'f-sakura-knit', 'f-graduate', 'graduate']) {
      expect(avatar.setOutfit(id)).toBe(id);
    }
    expect(avatar.gradGroup.visible).toBe(true);
    expect(avatar.gownGroup.visible).toBe(true);
    expect(avatar.cycleOutfit()).toBe('campus-sport');
    avatar.setTransform(10, 20, 0, Math.PI / 2, true, 0.18);
    expect(avatar.root.position.x).toBeLessThan(10);
    expect(avatar.visual.rotation.y).toBeCloseTo(0.18, 4);
    avatar.setFirstPerson(true);
    expect(avatar.visual.visible).toBe(false);
    expect(avatar.shadow.visible).toBe(false);
    avatar.setFirstPerson(false);
    expect(avatar.visual.visible).toBe(true);
    avatar.setTransform(0, 0, 0, 0, false, 0);
    const getVisibleMinZ = () => {
      avatar.root.updateMatrixWorld(true);
      let minZ = Infinity;
      avatar.root.traverse(c => {
        if (!c.isMesh) return;
        for (let p = c; p; p = p.parent) if (p.visible === false) return;
        const b = new THREE.Box3().setFromObject(c);
        if (b.min.z < minZ) minZ = b.min.z;
      });
      return minZ;
    };
    for (let i = 0; i < 90; i++) avatar.update(1 / 60, { stance: 'crouch', moving: false });
    expect(getVisibleMinZ()).toBeGreaterThanOrEqual(-0.02);
    for (let i = 0; i < 120; i++) avatar.update(1 / 60, { stance: 'prone', moving: false });
    expect(avatar.visual.rotation.x).toBeLessThan(-1.4);
    expect(getVisibleMinZ()).toBeGreaterThanOrEqual(-0.02);
    for (let i = 0; i < 60; i++) avatar.update(1 / 60, { stance: 'prone', moving: true, speed: 1.2 });
    expect(getVisibleMinZ()).toBeGreaterThanOrEqual(-0.02);
    avatar.dispose();
    // 确认共享几何体完好无损
    expect(SHARED_BOX.attributes.position.count).toBeGreaterThan(0);
    expect(SHARED_PLANE.attributes.position.count).toBeGreaterThan(0);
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
