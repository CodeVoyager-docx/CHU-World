// 锁定时用相对位移。拒绝授权或暂时退锁时，窗口四边最后 20px 连续转动。
export function unlockedEdgePanSpeed(pos, size) {
  const distance = Math.max(0, Math.min(pos, size - pos));
  if (distance >= 20) return 0;
  return (pos < size / 2 ? -1 : 1) * 920 * (1 - distance / 20) ** 2;
}

const limit = (delta, max) => Math.max(-max, Math.min(max, delta));

/** 每个画布只在绑定全局事件时创建一次。UI 状态由主控提供，浏览器锁定状态以文档为准。 */
export function createPointerLook(canvas, { enabled, rotate, hint, clearInput, escape, now = () => performance.now() }) {
  const doc = canvas.ownerDocument;
  const win = doc.defaultView;
  let plEpoch = 0;
  let plReqEpoch = -1;
  let locked = false;
  let lockedLeftBtnDown = false;
  let plWarmupFrames = 0;
  let plLockedAt = 0;
  let lastPlEscAt = -Infinity;
  let lastExternalUnlockAt = -Infinity;
  let lastFreeMouse = null;
  let rawMovement = false;
  let legacyRetry = null;

  const isPointerLocked = () => doc.pointerLockElement === canvas;
  const canLook = () => !doc.hidden && doc.hasFocus() && enabled();
  const validRequest = epoch => epoch === plEpoch && plReqEpoch === plEpoch && canLook();

  function resetMotion() {
    lastFreeMouse = null;
    lockedLeftBtnDown = false;
  }

  function exitCanvasPointerLock() {
    ++plEpoch;
    legacyRetry = null;
    locked = false; // 主动解锁不能被当作 Esc
    resetMotion();
    hint('');
    if (isPointerLocked()) {
      try { doc.exitPointerLock(); } catch { /* 页面可能已经失去焦点 */ }
    }
  }

  function requestCanvasPointerLock() {
    if (!canLook() || isPointerLocked() || !canvas.requestPointerLock) return false;
    const myEpoch = ++plEpoch;
    plReqEpoch = myEpoch;
    resetMotion();
    const failed = (err, raw) => {
      if (!validRequest(myEpoch) || isPointerLocked()) return;
      // 不支持原始增量时再尝试普通锁。用户拒绝或 Esc 后冷却期内不自动反复请求。
      if (raw && err?.name !== 'SecurityError' && err?.name !== 'NotAllowedError') {
        attempt(false);
      } else {
        hint('单击画面进入无限 360° 自由视角');
      }
    };
    function attempt(raw) {
      rawMovement = raw;
      legacyRetry = null;
      try {
        const ret = raw ? canvas.requestPointerLock({ unadjustedMovement: true }) : canvas.requestPointerLock();
        // 旧实现只发事件，且可能直接忽略 options。
        if (ret == null) {
          rawMovement = false;
          if (raw) legacyRetry = () => failed(null, true);
        }
        Promise.resolve(ret).catch(err => failed(err, raw));
      } catch (err) {
        failed(err, raw);
      }
    }
    // 退锁后仍响应每次真实点击，冷却期内只请求普通锁。
    attempt(now() - lastExternalUnlockAt >= 1250);
    return true;
  }

  doc.addEventListener('pointerlockerror', () => {
    if (isPointerLocked() || !validRequest(plReqEpoch)) return;
    if (legacyRetry) legacyRetry();
    else hint('单击画面进入无限 360° 自由视角');
  });

  doc.addEventListener('pointerlockchange', () => {
    resetMotion();
    legacyRetry = null;
    if (isPointerLocked()) {
      // 弹窗、Alt、切窗都可能发生在请求和浏览器真正授予锁之间。
      if (!validRequest(plReqEpoch)) return exitCanvasPointerLock();
      locked = true;
      plWarmupFrames = 2;
      plLockedAt = now();
      hint('');
      return;
    }
    if (!locked) return;
    locked = false;
    ++plEpoch;
    if (doc.hidden || !doc.hasFocus()) {
      clearInput();
      return;
    }
    if (!enabled()) return;
    lastExternalUnlockAt = now();
    // 有些内核只发退锁事件，另一些还会在前后发 Escape。只关闭一层。
    const handled = lastExternalUnlockAt - lastPlEscAt < 150;
    lastPlEscAt = lastExternalUnlockAt;
    if (!handled) escape();
    if (canLook()) hint('点击画面恢复无限自由视角');
  });

  function handleEscapeKey() {
    const t = now();
    if (t - lastPlEscAt < 150) return;
    if (locked || isPointerLocked()) lastPlEscAt = t;
    escape();
  }

  // 使用 mousemove 兼容锁定时没有 pointermove 的浏览器，避免两套事件重复计数。
  doc.addEventListener('mousemove', e => {
    if (!locked || !isPointerLocked() || !canLook()) return;
    lockedLeftBtnDown = Boolean(e.buttons & 1);
    if (plWarmupFrames > 0) return;
    const mx = e.movementX, my = e.movementY;
    if (!Number.isFinite(mx) || !Number.isFinite(my)) return;
    const peak = Math.max(Math.abs(mx), Math.abs(my));
    if (!peak || peak > 350 || (peak > 80 && now() - plLockedAt < 35)) return;
    const gain = rawMovement ? 0.8 : 1;
    rotate(limit(mx * gain, 140), limit(my * gain, 140));
  });

  doc.addEventListener('pointermove', e => {
    if (locked || isPointerLocked() || e.pointerType !== 'mouse' || !canLook()) return;
    const x = e.clientX, y = e.clientY;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (!lastFreeMouse) {
      lastFreeMouse = { x, y };
      return;
    }
    const { x: prevX, y: prevY } = lastFreeMouse;
    lastFreeMouse.x = x;
    lastFreeMouse.y = y;
    if (x !== prevX || y !== prevY) {
      rotate(limit(x - prevX, 160), limit(y - prevY, 160), {
        prevX, prevY, viewportWidth: win.innerWidth, viewportHeight: win.innerHeight,
      });
    }
  });
  doc.addEventListener('mouseleave', resetMotion);
  win.addEventListener('pointerup', e => { if (!(e.buttons & 1)) lockedLeftBtnDown = false; });
  win.addEventListener('pointercancel', () => { lockedLeftBtnDown = false; });

  function step(dt) {
    if (plWarmupFrames > 0) --plWarmupFrames;
    if (!lastFreeMouse || locked || isPointerLocked() || !canLook()) return;
    const dx = unlockedEdgePanSpeed(lastFreeMouse.x, win.innerWidth) * dt;
    const dy = unlockedEdgePanSpeed(lastFreeMouse.y, win.innerHeight) * dt;
    if (dx || dy) rotate(dx, dy);
  }

  return {
    isPointerLocked, requestCanvasPointerLock, exitCanvasPointerLock, handleEscapeKey, resetMotion, step,
    pressLeft() { lockedLeftBtnDown = true; },
    get leftDown() { return lockedLeftBtnDown; },
  };
}
