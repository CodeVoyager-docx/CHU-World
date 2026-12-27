import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { createPlayerState, PHYSICS, stepWalk } from '../../src/physics/movement.js';
import { Hud } from '../../src/ui/hud.js';

function makeFakeElement(id = '') {
  const listeners = new Map();
  const classes = new Set();
  const el = {
    id,
    hidden: false,
    textContent: '',
    innerHTML: '',
    dataset: {},
    style: {},
    children: [],
    blurred: 0,
    focused: 0,
    classList: {
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (force) classes.add(c);
        else classes.delete(c);
      },
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
    setAttribute() {},
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, evt = {}) {
      const e = { preventDefault() {}, pointerId: 1, ...evt };
      for (const fn of listeners.get(type) ?? []) fn(e);
    },
    blur() { this.blurred++; },
    focus() { this.focused++; },
    setPointerCapture() {},
    releasePointerCapture() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  return el;
}

describe('Round 3 · U-02 蹲趴物理、头顶净空与飞行 C 消歧', () => {
  it('下蹲与趴下严格限制移速并同步碰撞胶囊高度，飞行态 C 仍下降且复位站立', () => {
    const seenHeights = [];
    const mockCollision = {
      moveCircle(x, y, dx, dy, _r, _l, _z, opts) {
        seenHeights.push(opts?.height);
        return { x: x + dx, y: y + dy, hit: false, boundaryHit: false, waterHit: false, normal: [0, 0] };
      },
    };
    const p = createPlayerState(0, 0, 0, 0);
    p.stance = 'crouch';
    for (let i = 0; i < 40; i++) stepWalk(p, { forward: 1, run: true, yaw: 0 }, 1 / 60, mockCollision, () => 0);
    expect(p.actualSpeed).toBeCloseTo(PHYSICS.CROUCH_SPEED, 2);
    expect(p.run).toBe(false);
    expect(p.capsuleHeight).toBeCloseTo(PHYSICS.CROUCH_HEIGHT, 2);
    expect(seenHeights.at(-1)).toBeCloseTo(PHYSICS.CROUCH_HEIGHT, 2);

    p.stance = 'prone';
    for (let i = 0; i < 40; i++) stepWalk(p, { forward: 1, run: true, yaw: 0 }, 1 / 60, mockCollision, () => 0);
    expect(p.actualSpeed).toBeCloseTo(PHYSICS.PRONE_SPEED, 2);
    expect(p.capsuleHeight).toBeCloseTo(PHYSICS.PRONE_HEIGHT, 2);
    expect(seenHeights.at(-1)).toBeCloseTo(PHYSICS.PRONE_HEIGHT, 2);

    // 进入飞行态自动复位站立，且 flyDown（KeyC）正常下降
    p.flying = true;
    p.z = 10;
    stepWalk(p, { flyDown: true }, 1 / 60, mockCollision, () => 0);
    expect(p.stance).toBe('stand');
    expect(p.capsuleHeight).toBeCloseTo(PHYSICS.STAND_HEIGHT, 2);
    expect(p.z).toBeLessThan(10);
  });

  it('BvhWorldCollider.hasHeadroom 能准确拦截头顶低矮楼板防起身穿顶', () => {
    const bvh = new BvhWorldCollider();
    // 在 z = 1.45 处放置一块 4x4m 的水平楼板
    const xyz = new Float32Array([
      -2, -2, 1.45,
      2, -2, 1.45,
      2, 2, 1.45,
      -2, 2, 1.45,
    ]);
    const ind = new Uint16Array([0, 1, 2, 0, 2, 3]);
    bvh.addSpecMesh({ g: 'floor', name: '低矮顶棚', cuts: [6] }, xyz, ind, [new THREE.Matrix4()]);
    bvh.build();

    expect(bvh.hasHeadroom(0, 0, 0, PHYSICS.CROUCH_HEIGHT)).toBe(true);
    expect(bvh.hasHeadroom(0, 0, 0, PHYSICS.STAND_HEIGHT)).toBe(false);
    expect(bvh.hasHeadroom(10, 10, 0, PHYSICS.STAND_HEIGHT)).toBe(true);
    bvh.dispose();
  });

  it('悬空自动进入飞行模式需持续悬空超过 AUTO_FLIGHT_AIR_TIME 秒，避免短跳与矮台阶误判', () => {
    const noCollision = {
      moveCircle(x, y, dx, dy) {
        return { x: x + dx, y: y + dy, hit: false, boundaryHit: false, waterHit: false, normal: [0, 0] };
      },
    };
    // 1) 从 3m 矮台跳落：滞空 < AUTO_FLIGHT_AIR_TIME，自然落地且不触发飞行
    const low = createPlayerState(0, 0, 3, 0);
    low.takeoffZ = 3;
    const lowGround = (_x, y) => (y < 0.5 ? 3 : 0);
    let enteredLow = false;
    for (let i = 0; i < 120; i++) {
      stepWalk(low, { forward: 1, jumpPressed: i === 0, yaw: 0 }, 1 / 60, noCollision, lowGround);
      if (low.flying) enteredLow = true;
    }
    expect(enteredLow).toBe(false);
    expect(low.onGround).toBe(true);
    expect(low.z).toBeCloseTo(0, 2);

    // 2) 从 25m 高楼跳落：悬空超过 AUTO_FLIGHT_AIR_TIME（1.6s）且离地 > 1m 时平稳自动进入飞行
    const high = createPlayerState(0, 0, 25, 0);
    high.takeoffZ = 25;
    const highGround = (_x, y) => (y < 0.5 ? 25 : 0);
    let enteredAtStep = -1;
    for (let i = 0; i < 160; i++) {
      stepWalk(high, { forward: 1, jumpPressed: i === 0, yaw: 0 }, 1 / 60, noCollision, highGround);
      if (high.flightEntered && enteredAtStep < 0) {
        enteredAtStep = i;
        break;
      }
    }
    expect(enteredAtStep).toBeGreaterThanOrEqual(Math.floor(PHYSICS.AUTO_FLIGHT_AIR_TIME * 60) - 2);
    expect(high.flying).toBe(true);
    expect(high.z).toBeGreaterThan(1.0);
  });
});

describe('Round 3 · 地面射线工具与隐藏指针规范', () => {
  it('raycastGround 支持室外高程求交并在前方有实墙时标记 blockedByWall', () => {
    const bvh = new BvhWorldCollider();
    const wallXyz = new Float32Array([
      -2, 5, 0,
      2, 5, 0,
      2, 5, 4,
      -2, 5, 4,
    ]);
    const wallInd = new Uint16Array([0, 1, 2, 0, 2, 3]);
    bvh.addSpecMesh({ g: 'wall', name: '测试竖墙', cuts: [6] }, wallXyz, wallInd, [new THREE.Matrix4()]);
    bvh.build();

    const origin = new THREE.Vector3(0, 0, 2.2);
    const dirOpen = new THREE.Vector3(10, 0, -2.2).normalize();
    const hitOpen = bvh.raycastGround(origin, dirOpen, 60, { indoor: false, elevation: () => 0 });
    expect(hitOpen).not.toBeNull();
    expect(hitOpen.blockedByWall).toBe(false);
    expect(hitOpen.point.x).toBeCloseTo(10, 0);
    expect(hitOpen.point.z).toBeCloseTo(0, 1);

    const dirWall = new THREE.Vector3(0, 10, -1.0).normalize();
    const hitWall = bvh.raycastGround(origin, dirWall, 60, { indoor: false, elevation: () => 0 });
    expect(hitWall).not.toBeNull();
    expect(hitWall.blockedByWall).toBe(true);
    bvh.dispose();
  });

  it('主控启用带竞态保护与降级的 Pointer Lock，保留点地与 Cmd+, 冲突禁令', () => {
    const mainSrc = readFileSync(new URL('../../src/main.js', import.meta.url), 'utf8');
    const look = readFileSync(new URL('../../src/camera/pointerLook.js', import.meta.url), 'utf8');
    expect(mainSrc).toContain('requestCanvasPointerLock()');
    expect(mainSrc).toContain('exitCanvasPointerLock()');
    for (const token of ['requestPointerLock', 'pointerlockchange', 'pointerlockerror', 'plReqEpoch === plEpoch', 'unadjustedMovement']) {
      expect(look).toContain(token);
    }
    expect(look).not.toContain('edgeTurnRate');
    expect(look).not.toContain('unlockedEdgePanSpeed');
    expect(mainSrc).not.toContain('triggerGroundClick');
    expect(mainSrc).not.toContain("e.code === 'Comma'");
    expect(mainSrc).not.toContain('edgeTurnRate');
  });
});

describe('Round 3 · P2-17/P2-18/P2-19/P3-04 HUD 焦点清理、移动端飞行与响应式契约', () => {
  it('HTML 与 CSS 符合 G 键帽高亮、简化引导页、无多余顶部横幅、移动端飞行与零重叠布局规范', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../../src/styles/main.css', import.meta.url), 'utf8');

    expect(html).toContain('class="flight-keycap"');
    expect(html).not.toContain('id="settings-mouse-mode"');
    expect(html).toContain('id="cursor-visible-badge"');
    expect(html).toContain('class="hud-badge-row"');
    expect(html).not.toContain('id="cursor-hint-banner"');
    expect(html).toContain('data-cursor-key');
    expect(html).not.toContain('data-settings-shortcut');
    expect(html).toContain('class="welcome-tips-grid"');
    expect(html).toContain('id="mobile-fly-down"');
    expect(html).not.toContain('左键拖拽环视');
    expect(css).toContain('.flight-badge.is-banned');
    expect(css).toContain('font-weight: 800');
    expect(css).toContain('.vehicle-hud { right: 12px; bottom: 128px;');
    expect(css).toContain('.indoor-hud { right: 12px; bottom: 128px;');
    expect(css).toContain('max-height: 220px');
  });

  it('Hud 点击非弹窗按钮自动 blur 并交还 canvas 焦点；移动端飞行态启用上升/下降持续触发', () => {
    const prevDoc = globalThis.document;
    const elements = new Map();
    for (const id of [
      'campus-canvas', 'indoor-view-toggle', 'pc-bar-toggle', 'pc-bar', 'pc-bar-restore',
      'mobile-jump', 'mobile-fly-down', 'mobile-interact', 'flight-badge', 'flight-hud',
      'mouse-reticle', 'indoor-hud', 'indoor-title', 'indoor-subtitle', 'indoor-floor-list',
    ]) {
      elements.set(id, makeFakeElement(id));
    }
    const floorBtn = makeFakeElement('floor-btn-1');
    floorBtn.dataset.floorIdx = '1';
    elements.get('indoor-floor-list').querySelectorAll = () => [floorBtn];

    globalThis.document = {
      getElementById: id => elements.get(id) ?? null,
      querySelectorAll: () => [],
    };

    try {
      const onFlyUpChange = vi.fn();
      const onFlyDownChange = vi.fn();
      const onJump = vi.fn();
      const onIndoorViewToggle = vi.fn();
      const onSelectFloor = vi.fn();
      const hud = new Hud({ onFlyUpChange, onFlyDownChange, onJump, onIndoorViewToggle });

      // P2-19：点击非 data-action 按钮后 blur 且焦点回 canvas
      const canvas = elements.get('campus-canvas');
      const viewBtn = elements.get('indoor-view-toggle');
      viewBtn.dispatch('click');
      expect(onIndoorViewToggle).toHaveBeenCalledTimes(1);
      expect(viewBtn.blurred).toBe(1);
      expect(canvas.focused).toBeGreaterThanOrEqual(1);

      hud.setIndoorHUD(true, {
        buildingName: '逸夫图书馆',
        currentFloorName: '2F',
        floors: [{ label: '1F' }, { label: '2F' }],
        currentIndex: 0,
      }, onSelectFloor);
      floorBtn.dispatch('click');
      expect(onSelectFloor).toHaveBeenCalledWith(1);
      expect(floorBtn.blurred).toBe(1);

      // P2-17：非飞行态点 mobile-jump 触发单次跳跃；飞行态切换「上升」+ 显示「下降」并持续触发
      const jumpBtn = elements.get('mobile-jump');
      const downBtn = elements.get('mobile-fly-down');
      jumpBtn.dispatch('pointerdown');
      expect(onJump).toHaveBeenCalledTimes(1);

      hud.setFlightHUD(true, false);
      expect(jumpBtn.textContent).toBe('上升');
      expect(downBtn.hidden).toBe(false);
      jumpBtn.dispatch('pointerdown');
      expect(onFlyUpChange).toHaveBeenLastCalledWith(true);
      jumpBtn.dispatch('pointerup');
      expect(onFlyUpChange).toHaveBeenLastCalledWith(false);
      downBtn.dispatch('pointerdown');
      expect(onFlyDownChange).toHaveBeenLastCalledWith(true);
      downBtn.dispatch('pointerup');
      expect(onFlyDownChange).toHaveBeenLastCalledWith(false);

      hud.setFlightHUD(false, false);
      expect(jumpBtn.textContent).toBe('跳跃');
      expect(downBtn.hidden).toBe(true);
    } finally {
      globalThis.document = prevDoc;
    }
  });
});
