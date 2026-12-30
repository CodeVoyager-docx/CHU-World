import { expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { createPointerLook, pointerControls } from '../../src/camera/pointerLook.js';
import { CAMERA_LOOK, CameraController } from '../../src/camera/cameraController.js';

function setup() {
  const win = Object.assign(new EventTarget(), { innerWidth: 1280, innerHeight: 720 });
  const doc = Object.assign(new EventTarget(), {
    defaultView: win, hasFocus: () => true, hidden: false, exitPointerLock: vi.fn(),
  });
  const canvas = { ownerDocument: doc, requestPointerLock: vi.fn(() => Promise.resolve()) };
  const callbacks = {
    enabled: vi.fn(() => true), now: vi.fn(() => 0), escape: vi.fn(),
    clearInput: vi.fn(), hint: vi.fn(), rotate: vi.fn(),
  };
  const look = createPointerLook(canvas, callbacks);
  function change(locked) {
    doc.pointerLockElement = locked ? canvas : null;
    doc.dispatchEvent(new Event('pointerlockchange'));
  }
  const move = (movementX, movementY, buttons = 0) =>
    doc.dispatchEvent(Object.assign(new Event('mousemove'), { movementX, movementY, buttons }));
  const point = (clientX, clientY, pointerType = 'mouse') =>
    doc.dispatchEvent(Object.assign(new Event('pointermove'), { clientX, clientY, pointerType }));
  return { win, doc, canvas, look, change, point, move, ...callbacks };
}

it.each(['throw', 'reject', 'event'])('原始位移不兼容时回退无参请求：%s', async mode => {
  const { look, canvas, doc } = setup();
  canvas.requestPointerLock.mockImplementationOnce(() => {
    if (mode === 'throw') throw new TypeError();
    if (mode === 'reject') return Promise.reject(new DOMException('', 'NotSupportedError'));
  });
  look.requestCanvasPointerLock();
  expect(canvas.requestPointerLock).toHaveBeenCalledWith({ unadjustedMovement: true });
  if (mode === 'event') doc.dispatchEvent(new Event('pointerlockerror'));
  await Promise.resolve();
  expect(canvas.requestPointerLock.mock.calls[1]).toEqual([]);
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
});

it.each(['SecurityError', 'NotAllowedError'])('浏览器拒绝锁定时不提示也不重试，等待下次手势：%s', async name => {
  const { look, canvas, hint } = setup();
  canvas.requestPointerLock.mockRejectedValue(new DOMException('', name));
  look.requestCanvasPointerLock();
  await Promise.resolve();
  expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
  expect(hint).not.toHaveBeenCalled();
});

it('关窗时只申请一次锁，被拒后可在下一次真实操作中重新申请', async () => {
  const { look, canvas, change, enabled } = setup();
  canvas.requestPointerLock.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
  expect(look.requestCanvasPointerLock()).toBe(true);
  expect(look.requestCanvasPointerLock()).toBe(true);
  expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
  await Promise.resolve();
  look.requestCanvasPointerLock();
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
  change(true);
  enabled.mockReturnValue(false);
  look.exitCanvasPointerLock();
  change(false);
  expect(look.requestCanvasPointerLock()).toBe(false);
  enabled.mockReturnValue(true);
  expect(look.requestCanvasPointerLock()).toBe(true);
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(3);
});

it('弹窗打开再关闭后，旧请求的拒绝不重试，迟到锁立即释放', async () => {
  const { doc, canvas, look, change, escape, enabled } = setup();
  canvas.requestPointerLock.mockRejectedValueOnce(new TypeError());
  look.requestCanvasPointerLock();
  enabled.mockReturnValue(false);
  look.exitCanvasPointerLock();
  enabled.mockReturnValue(true);
  await Promise.resolve();
  expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
  change(true);
  expect(doc.exitPointerLock).toHaveBeenCalledOnce();
  change(false);
  expect(escape).not.toHaveBeenCalled();
});

it.each(['blur', 'hidden', 'Alt'])('切窗和主动释放不误关室内状态：%s', reason => {
  const { doc, look, change, escape, clearInput } = setup();
  look.requestCanvasPointerLock();
  change(true);
  if (reason === 'blur') doc.hasFocus = () => false;
  if (reason === 'hidden') doc.hidden = true;
  if (reason === 'Alt') look.exitCanvasPointerLock();
  change(false);
  expect(escape).not.toHaveBeenCalled();
  if (reason !== 'Alt') expect(clearInput).toHaveBeenCalledOnce();
});

it.each(['before', 'after', 'swallowed'])('Esc 与浏览器退锁事件仅处理一层：%s', order => {
  const { look, change, now, escape, canvas } = setup();
  look.requestCanvasPointerLock();
  change(true);
  if (order === 'before') look.handleEscapeKey();
  change(false);
  now.mockReturnValue(50);
  if (order === 'after') look.handleEscapeKey();
  expect(escape).toHaveBeenCalledOnce();
  now.mockReturnValue(160);
  look.handleEscapeKey();
  expect(escape).toHaveBeenCalledTimes(2);
  look.requestCanvasPointerLock();
  expect(canvas.requestPointerLock.mock.calls[1]).toEqual([]);
});

it('锁定时两次独立 Esc 分别生效，随后退锁不会再关闭第三层', () => {
  const { look, change, now, escape } = setup();
  look.requestCanvasPointerLock();
  change(true);
  look.handleEscapeKey();
  now.mockReturnValue(45);
  look.handleEscapeKey();
  change(false);
  expect(escape).toHaveBeenCalledTimes(2);
});

it('高刷鼠标按帧预热，过滤归中和异常增量，左键松开与退锁清状态', () => {
  const { look, win, change, move, point, now, rotate } = setup();
  look.requestCanvasPointerLock();
  change(true);
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 10; j++) move(6, 2);
    look.step(0.008);
  }
  now.mockReturnValue(20);
  move(81, 0);
  point(1, 1);
  expect(rotate).not.toHaveBeenCalled();
  move(10, -5, 1);
  expect(rotate).toHaveBeenCalledWith(8, -4);
  expect(look.leftDown).toBe(true);
  win.dispatchEvent(new Event('pointerup'));
  expect(look.leftDown).toBe(false);
  now.mockReturnValue(36);
  move(300, -300, 1);
  move(-351, 0);
  expect(rotate).toHaveBeenLastCalledWith(140, -140);
  expect(rotate).toHaveBeenCalledTimes(2);
  change(false);
  expect(look.leftDown).toBe(false);
  point(500, 360);
  expect(rotate).toHaveBeenCalledTimes(2);
});

it('锁定后连续多圈保持线性，滑块与相机使用相同的灵敏度边界', () => {
  const { look, change, now, move, rotate } = setup();
  const camera = new CameraController(new PerspectiveCamera());
  camera.setSensitivity(0.1);
  expect(camera.sensitivity).toBe(0.25);
  camera.setSensitivity(2.2);
  expect(camera.sensitivity).toBe(1.8);
  camera.setSensitivity(1);
  const start = camera.yaw;
  rotate.mockImplementation((dx, dy) => camera.rotateFreeLook(dx, dy));
  look.requestCanvasPointerLock();
  change(true);
  look.step(0.02);
  look.step(0.02);
  now.mockReturnValue(40);
  for (let i = 0; i < 100; ++i) move(100, 0);
  expect(camera.yaw - start).toBeCloseTo(8000 * CAMERA_LOOK.YAW_SENSITIVITY);
  expect(camera.yaw - start).toBeGreaterThan(6 * Math.PI);
});

it('未锁定时快速扫到四边，停手后不再旋转，继续向外移动时只计实际位移', () => {
  const { look, canvas, point, rotate, doc } = setup();
  delete canvas.requestPointerLock;
  expect(look.requestCanvasPointerLock()).toBe(false);
  const camera = new CameraController(new PerspectiveCamera());
  rotate.mockImplementation((...args) => camera.rotateFreeLook(...args));
  for (const [x, y, movementX, movementY] of [[0, 360, -2, 0], [1279, 360, 2, 0], [600, 0, 0, -2], [600, 719, 0, 2]]) {
    look.resetMotion();
    point(640, 360);
    point(x, y);
    const { yaw, pitch } = camera;
    for (let i = 0; i < 60; ++i) look.step();
    expect([camera.yaw, camera.pitch]).toEqual([yaw, pitch]);
    expect(rotate).toHaveBeenCalledOnce();
    doc.dispatchEvent(Object.assign(new Event('pointermove'), {
      pointerType: 'mouse', clientX: x, clientY: y, movementX, movementY,
    }));
    expect(rotate).toHaveBeenLastCalledWith(movementX, movementY, expect.any(Object));
    point(x, y);
    look.step();
    expect(rotate).toHaveBeenCalledTimes(2);
    rotate.mockClear();
  }
});

it('触摸、失焦、离开窗口再进入不会引起跳转', () => {
  const { look, point, rotate, doc } = setup();
  point(0, 0, 'touch');
  point(600, 360);
  doc.hasFocus = () => false;
  point(1279, 360);
  doc.hasFocus = () => true;
  doc.dispatchEvent(new Event('mouseleave'));
  point(640, 360);
  look.step();
  expect(rotate).not.toHaveBeenCalled();
});

it('过期的锁定位移不回放，未锁定时丢弃旧事件后不累加距离', () => {
  const { look, change, doc, now, rotate } = setup();
  const send = (type, timeStamp, clientX) => {
    const e = Object.assign(new Event(type), { pointerType: 'mouse', movementX: 60, movementY: 5, clientX, clientY: 10 });
    doc.dispatchEvent(Object.defineProperty(e, 'timeStamp', { value: timeStamp }));
  };
  now.mockReturnValue(500);
  send('pointermove', 10, 10);
  send('pointermove', 30, 90);
  send('pointermove', 496, 93);
  expect(rotate).toHaveBeenCalledOnce();
  expect(rotate).toHaveBeenCalledWith(3, 0, expect.any(Object));
  look.requestCanvasPointerLock();
  change(true);
  look.step();
  look.step();
  now.mockReturnValue(800);
  send('mousemove', 520);
  expect(rotate).toHaveBeenCalledOnce();
  send('mousemove', 797);
  expect(rotate).toHaveBeenLastCalledWith(48, 4);
  for (let i = 0; i < 60; ++i) look.step();
  expect(rotate).toHaveBeenCalledTimes(2);
});

it.each([
  ['MacIntel', 'AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', 'Option', true],
  ['MacIntel', 'AppleWebKit/537.36 Chrome/130.0 Safari/537.36', 'Option', false],
  ['MacIntel', 'Gecko/20100101 Firefox/133.0', 'Option', false],
  ['Win32', 'Chrome/130.0 Safari/537.36', 'Alt', false],
  ['Linux x86_64', 'Firefox/133.0', 'Alt', false],
])('%s %s 指针键帽与主动点击锁定策略', (platform, userAgent, keyLabel, clickToLock) => {
  expect(pointerControls({ platform, userAgent })).toEqual({ keyLabel, clickToLock });
});
