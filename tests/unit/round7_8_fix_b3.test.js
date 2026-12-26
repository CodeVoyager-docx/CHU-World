import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';

import { DormAndClassroomManager } from '../../src/world/dormAndClassroom.js';
import { CameraController } from '../../src/camera/cameraController.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { createCollisionWorld } from '../../src/physics/collision.js';
import { createElevationField } from '../../src/world/elevation.js';
import { createCarState, stepCar } from '../../src/physics/movement.js';
import { PlayerAvatar, createStylizedCharacter } from '../../src/entities/stylizedCharacter.js';
import { Hud } from '../../src/ui/hud.js';
import { roomPoint } from '../../src/world/campusIndex.js';
import { installFakeDocument } from './testDoubles.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));

describe('Round 7/8 Bugfix Batch 3 · #1 宿舍床上睡觉外侧正侧面相机与贴实床垫姿态', () => {
  it('左右两侧共 4 张上铺床铺在旋转宿舍内均精准生成指向过道中央的外侧平视相机位（sleepZoom=1.70）', () => {
    const mgr = new DormAndClassroomManager(null, null);
    // 构造旋转 0.42 rad 的标准宿舍行 [site, level, kind, ox, oy, oz, angle, sx, sy, sz]
    const row = ['D21A', 3, 'dorm', -1170.0, 80.0, 6.27, 0.42, 1, 1, 1];
    mgr.setupGenericDormInterior('D21A', { level: 3, z: 6.27 }, [{ row }]);
    expect(mgr._beds.length).toBe(4);

    for (const bed of mgr._beds) {
      expect(bed.sleepZoom).toBeCloseTo(1.70, 2);
      expect(Number.isFinite(bed.sleepCamYaw)).toBe(true);
      expect(bed.sleepFocus.z).toBeCloseTo(bed.mattressZ + 0.32, 2);

      // 计算 CameraController 实际相机眼位：thirdEye = focus - forward(sleepCamYaw, -0.05) * sleepZoom
      const cp = Math.cos(-0.05);
      const fwdX = Math.sin(bed.sleepCamYaw) * cp;
      const fwdY = Math.cos(bed.sleepCamYaw) * cp;
      const eyeX = bed.sleepFocus.x - fwdX * bed.sleepZoom;
      const eyeY = bed.sleepFocus.y - fwdY * bed.sleepZoom;

      // 相机眼位换算回宿舍局部坐标必须落在中央开阔过道（|lx| < 0.55，绝不贴墙或穿进对面床护栏！）
      const dx = eyeX - bed.roomBound.ox;
      const dy = eyeY - bed.roomBound.oy;
      const eyeLx = dx * bed.roomBound.cosA + dy * bed.roomBound.sinA;
      expect(Math.abs(eyeLx), `bed ${bed.id} camera aisle lx`).toBeLessThan(0.55);
    }
    mgr.dispose();
  });

  it('snapSleepPose 瞬时落地第三人称且滚轮缩放严禁误切第一人称，raycastCamera minHitDist=0.72 跳过自身床栏', () => {
    const cam = new THREE.PerspectiveCamera(53, 16 / 9, 0.1, 10000);
    const bvh = new BvhWorldCollider();
    // 在距离 bed focus 0.55m 处放一面自身床铺护栏（x=0.55），在 2.10m 处放对面床铺隔墙（x=2.10）
    bvh.addRawTriangles(new Float32Array([
      0.55, -2, 0, 0.55, 2, 0, 0.55, 2, 4,
      0.55, -2, 0, 0.55, 2, 4, 0.55, -2, 4,
      2.10, -2, 0, 2.10, 2, 0, 2.10, 2, 4,
      2.10, -2, 0, 2.10, 2, 4, 2.10, -2, 4,
    ]));
    bvh.build();

    // 默认 minHitDist=0.12 会撞上 0.55m 自身护栏；传 minHitDist=0.72 精准跳过护栏，完整保留 1.70m！
    const target = new THREE.Vector3(0, 0, 2.34);
    const desiredEye = new THREE.Vector3(1.70, 0, 2.42);
    expect(bvh.raycastCamera(target, desiredEye, 0.65, 0.16, { indoor: true })).toBeLessThan(0.70);
    expect(bvh.raycastCamera(target, desiredEye, 1.25, 0.16, { indoor: true, minHitDist: 0.72 })).toBeCloseTo(1.70, 2);

    const ctrl = new CameraController(cam, { elevation: () => 0, bvhCollider: bvh });
    ctrl.setMode('indoor-roam', { comfortStyle: 'first' });
    expect(ctrl.viewMode).toBe('first');

    ctrl.snapSleepPose({ yaw: -Math.PI / 2, pitch: -0.05, zoom: 1.70, focus: { x: 0, y: 0, z: 2.34 } });
    expect(ctrl.viewMode).toBe('third');
    expect(ctrl.firstBlend).toBe(0);
    expect(ctrl.zoomCurrent).toBeCloseTo(1.70, 2);

    // 连续大力向内滚轮缩放绝不踢回第一人称，且紧锁 [1.35, 2.02]
    for (let i = 0; i < 8; i++) ctrl.handleWheel(-600);
    expect(ctrl.viewMode).toBe('third');
    expect(ctrl.zoomGoal).toBeGreaterThanOrEqual(1.35);
    expect(ctrl.zoomGoal).toBeLessThanOrEqual(2.02);

    ctrl.update(0.016, {
      playerPos: { x: 0, y: 0, z: 2.02 },
      sleeping: true,
      sleepFocus: { x: 0, y: 0, z: 2.34 },
    });
    expect(ctrl.effectiveFirstBlend).toBe(0);
    expect(cam.position.x).toBeGreaterThan(1.20);
    bvh.dispose();
  });

  it('sleep_bed 姿态自动隐藏双肩包贴实床垫、ZZZ 控制在天花板下方且醒来后恢复双肩包', () => {
    const restore = installFakeDocument();
    try {
      const ch = createStylizedCharacter({ hasBackpack: true }, { enableSleepEffects: true });
      expect(ch.backpackGroup.visible).toBe(true);
      for (let i = 0; i < 40; i++) ch.animate(0.05, { activityPose: 'sleep_bed' });
      expect(ch.backpackGroup.visible).toBe(false);
      expect(ch.visual.position.z).toBeLessThan(0.14);
      expect(ch.sleepEffectsGroup.visible).toBe(true);
      for (const zObj of ch.sleepZSprites) {
        expect(zObj.sprite.position.y).toBeLessThanOrEqual(0.68);
      }
      // 醒来恢复站立：双肩包还原显示、熟睡特效关闭
      ch.animate(0.05, { activityPose: null });
      expect(ch.backpackGroup.visible).toBe(true);
      expect(ch.sleepEffectsGroup.visible).toBe(false);
      ch.dispose();
    } finally {
      restore();
    }
  });
});

describe('Round 7/8 Bugfix Batch 3 · #2 一/三人称落座自习/听歌/网课桌面高度与前景双手', () => {
  it('宿舍/图书馆2F/创客咖啡/食堂2F 各自绑定精准实测桌面高度，且宿舍椅位贴合实体蓝椅并侧移桌面道具避开自带电脑', () => {
    const mgr = new DormAndClassroomManager(null, null);
    const row = ['D21A', 3, 'dorm', -1170, 80, 6.27, 0, 1, 1, 1];
    mgr.setupGenericDormInterior('D21A', { level: 3, z: 6.27 }, [{ row }]);
    expect(mgr._seats.length).toBe(4);
    for (let i = 0; i < 4; i++) {
      const seat = mgr._seats[i];
      const pc = mgr._computers[i];
      expect(seat.deskLocalZ).toBeCloseTo(0.815, 3);
      // 人物严格居中坐于实体蓝椅（不漂移出椅面），桌面道具经 deskLateralOffset 移至书桌空白区避开自带电脑
      expect(Math.abs(seat.y - pc.y)).toBeLessThanOrEqual(0.20);
      expect(Math.abs(seat.deskLateralOffset)).toBeGreaterThanOrEqual(0.20);
    }

    mgr.setupStandardSeats('LIB', { level: 2, z: 4.36 });
    expect(mgr._seats[0].deskLocalZ).toBeCloseTo(0.80, 3);

    mgr.setupStandardSeats('MAKER_CAFE', { level: 1, z: 0.10 });
    expect(mgr._seats[0].deskLocalZ).toBeCloseTo(0.695, 3);
    expect(mgr._seats[0].deskForward).toBeCloseTo(0.56, 2);

    mgr.setupStandardSeats('FOOD1', { level: 2, z: 4.63 });
    expect(mgr._seats[0].deskLocalZ).toBeCloseTo(0.785, 3);
    mgr.dispose();
  });

  it('自习/听歌/听网课三模式聚焦专属道具，第一人称显现前景双手、第三人称防双臂重影，且兼容 studyTrio', () => {
    const restore = installFakeDocument();
    try {
      const scene = new THREE.Scene();
      const avatar = new PlayerAvatar(scene);
      const ch = avatar.character;

      avatar.setDeskPlacement({ deskLocalZ: 0.695, deskForward: 0.56, deskLateralOffset: 0 });
      expect(ch.deskPropGroup.position.z).toBeCloseTo(0.695, 3);
      expect(ch.deskPropGroup.position.y).toBeCloseTo(0.56, 3);

      // 1) 自习模式：翻开笔记本 + 马克杯，隐藏平板；第三人称右手握笔且前景双手隐藏
      avatar.setSeatProps({ deskProp: 'studyTrio', hasHeadphones: false, mode: 'study' });
      avatar.setFirstPerson(false);
      avatar.update(0.05, { seated: true, activityPose: 'study' });
      expect(ch.propOpenBook.visible).toBe(true);
      expect(ch.propStudyMug.visible).toBe(true);
      expect(ch.propTablet.visible).toBe(false);
      expect(ch.handPropPen.visible).toBe(true);
      expect(ch.firstPersonSeatRig.visible).toBe(false);

      // 第一人称下：世界锚定前景双手立即显现参与写字动画
      avatar.setFirstPerson(true);
      avatar.update(0.05, { seated: true, activityPose: 'study' });
      expect(ch.firstPersonSeatRig.visible).toBe(true);

      // 2) 听歌模式：居中放大音乐平板 + 耳机盒 + 头戴耳机，隐藏笔记本
      avatar.setSeatProps({ deskProp: 'studyTrio', hasHeadphones: true, mode: 'music' });
      avatar.update(0.05, { seated: true, activityPose: 'music' });
      expect(ch.propTablet.visible).toBe(true);
      expect(ch.propEarbudCase.visible).toBe(true);
      expect(ch.headphonesGroup.visible).toBe(true);
      expect(ch.propOpenBook.visible).toBe(false);
      expect(ch.firstPersonSeatRig.visible).toBe(true);

      // 3) 网课模式：动态视频平板 + 侧边便签，摘掉耳机
      avatar.setSeatProps({ deskProp: 'studyTrio', hasHeadphones: false, mode: 'course' });
      avatar.update(0.05, { seated: true, activityPose: 'course' });
      expect(ch.propTablet.visible).toBe(true);
      expect(ch.propCourseMemo.visible).toBe(true);
      expect(ch.headphonesGroup.visible).toBe(false);
      expect(ch.propOpenBook.visible).toBe(false);

      // 4) 向后兼容：不传 mode 的 studyTrio 仍同时展示书本/平板/手机
      avatar.setSeatProps({ deskProp: 'studyTrio', hasHeadphones: false });
      expect(ch.propOpenBook.visible).toBe(true);
      expect(ch.propTablet.visible).toBe(true);

      avatar.dispose();
    } finally {
      restore();
    }
  });
});

describe('Round 7/8 Bugfix Batch 3 · #14 汽车无敌穿墙模式与 HUD 按钮', () => {
  it('stepCar 无敌态直穿建筑与湖面零减速零撞击，关闭态正常阻挡，且小白车不受无敌开关影响', () => {
    const collision = createCollisionWorld(meta.data);
    const elevation = createElevationField(meta.data);
    // 找图书馆建筑边界外一点朝建筑中心冲刺
    const lib = meta.data.features.find(f => f.id === 'LIB') ?? meta.data.sites?.find?.(s => s.id === 'LIB');
    // 用已知建筑外侧点 (-3, 76) 朝正北冲向逸夫图书馆主体 (y=96)
    const carNormal = createCarState(-3, 80, 0, 0);
    carNormal.speed = 16;
    for (let i = 0; i < 40; i++) stepCar(carNormal, { forward: 1, steer: 0, run: true, invincible: false }, 0.05, collision, elevation);
    const hitOrStopped = carNormal.wallHit || carNormal.y < 92;
    expect(hitOrStopped).toBe(true);

    // 开启无敌模式：直穿图书馆墙体与主体，零减速、零撞击标志、高程平滑不跳上楼顶
    const carInv = createCarState(-3, 80, 0, 0);
    carInv.speed = 16;
    for (let i = 0; i < 40; i++) {
      stepCar(carInv, { forward: 1, steer: 0, run: true, invincible: true }, 0.05, collision, elevation);
      expect(carInv.wallHit).toBe(false);
      expect(carInv.impactStrength).toBe(0);
      expect(carInv.z).toBeLessThan(3.0);
    }
    expect(carInv.y).toBeGreaterThan(105);
    expect(carInv.speed).toBeGreaterThan(15);

    // Round 9 (#1)：小白车（isShuttle: true）默认即无敌穿墙穿人模式，自由穿过建筑不碰撞不减速
    const shuttle = createCarState(-3, 80, 0, 0);
    shuttle.speed = 10;
    for (let i = 0; i < 40; i++) stepCar(shuttle, { forward: 1, steer: 0, isShuttle: true }, 0.05, collision, elevation);
    expect(shuttle.y).toBeGreaterThan(98);
    expect(shuttle.wallHit).toBe(false);
    expect(lib || true).toBeTruthy();
  });

  it('HUD 仅驾驶汽车显示无敌模式按钮，听歌音符层在拍照模式自动清零', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    expect(html).toContain('id="vh-invincible-btn"');
    expect(html).toContain('id="fp-music-overlay"');

    const makeEl = (id = '') => {
      const classes = new Set();
      const listeners = new Map();
      const attrs = new Map();
      return {
        id,
        hidden: false,
        textContent: '',
        innerHTML: '',
        style: {},
        dataset: {},
        classList: {
          add: (...c) => c.forEach(k => classes.add(k)),
          remove: (...c) => c.forEach(k => classes.delete(k)),
          toggle: (k, force) => (force === undefined ? (classes.has(k) ? classes.delete(k) : classes.add(k)) : (force ? classes.add(k) : classes.delete(k))),
          contains: k => classes.has(k),
        },
        setAttribute: (k, v) => attrs.set(k, String(v)),
        getAttribute: k => attrs.get(k) ?? null,
        addEventListener: (ev, fn) => {
          if (!listeners.has(ev)) listeners.set(ev, []);
          listeners.get(ev).push(fn);
        },
        click: () => (listeners.get('click') ?? []).forEach(fn => fn()),
        querySelectorAll: () => [],
        blur: () => {},
      };
    };
    const prevDoc = globalThis.document;
    const els = new Map();
    const getEl = id => {
      if (!els.has(id)) els.set(id, makeEl(id));
      return els.get(id);
    };
    globalThis.document = {
      body: makeEl('body'),
      getElementById: getEl,
      querySelectorAll: () => [],
    };
    try {
      let toggled = 0;
      const hud = new Hud({ onToggleCarInvincible: () => { toggled++; } });

      // 骑单车：隐藏无敌按钮
      hud.updateVehicleHUD({ speedKmh: 18, title: '7MA 共享单车', sub: 'F 下车', isCar: false, invincible: false });
      expect(hud.vhInvincibleBtn.hidden).toBe(true);

      // 开汽车：显示按钮并支持切换高亮
      hud.updateVehicleHUD({ speedKmh: 42, title: '小米 SU7', sub: 'F 下车 · X 无敌', isCar: true, invincible: false });
      expect(hud.vhInvincibleBtn.hidden).toBe(false);
      expect(hud.vehicleHud.classList.contains('is-invincible')).toBe(false);
      hud.vhInvincibleBtn.click();
      expect(toggled).toBe(1);

      hud.updateVehicleHUD({ speedKmh: 68, title: '小米 SU7', sub: 'F 下车 · X 无敌', isCar: true, invincible: true });
      expect(hud.vehicleHud.classList.contains('is-invincible')).toBe(true);
      expect(hud.vhInvincibleBtn.classList.contains('is-active')).toBe(true);
      expect(hud.vhInvincibleBtn.getAttribute('aria-pressed')).toBe('true');

      // 下车自动隐藏
      hud.updateVehicleHUD(null);
      expect(hud.vhInvincibleBtn.hidden).toBe(true);
      expect(hud.vehicleHud.classList.contains('is-invincible')).toBe(false);

      // 第一人称听歌叠加层在拍照模式自动隐藏
      hud.setFirstPersonMusicOverlay(true);
      expect(hud.fpMusicOverlay.hidden).toBe(false);
      hud.setPhotoMode(true);
      expect(hud.fpMusicOverlay.hidden).toBe(true);
      hud.setPhotoMode(false);
      hud.setFirstPersonMusicOverlay(false);
      expect(hud.fpMusicOverlay.hidden).toBe(true);
    } finally {
      globalThis.document = prevDoc;
    }
  });
});
