// Safari 的系统横幅由浏览器绘制，只在玩家主动单击画布时申请无限环视。
export function pointerControls(nav) {
  const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent || '';
  const mac = /mac|darwin/i.test(platform);
  const clickToLock = mac && /Version\/[^ ]+.*Safari\//.test(nav.userAgent || '');
  return { keyLabel: mac ? 'Option' : 'Alt', clickToLock };
}

// 仅在坐标被窗口边界截断时使用本次事件的向外增量。静止坐标本身不能产生旋转。
function unlockedAxisDelta(pos, prev, size, movement) {
  if (pos !== prev) return pos - prev;
  if (!Number.isFinite(movement)) return 0;
  return (pos <= 0 && movement < 0) || (pos >= size - 1 && movement > 0) ? movement : 0;
}

const limit = (delta, max) => Math.max(-max, Math.min(max, delta));

/** 每个画布只在绑定全局事件时创建一次。UI 状态由主控提供，浏览器锁定状态以文档为准。 */
export function createPointerLook(canvas, { enabled, rotate, clearInput, escape, now = () => performance.now() }) {
  const doc = canvas.ownerDocument;
  const win = doc.defaultView;
  let plEpoch = 0;
  let plReqEpoch = -1;
  let locked = false;
  let lockedLeftBtnDown = false;
  let plWarmupFrames = 0;
  let plLockedAt = 0;
  let lastLockedKeyAt = -Infinity;
  let lastExternalUnlockAt = -Infinity;
  let lastFreeMouse = null;
  let rawMovement = false;
  let legacyRetry = null;
  let pending = false;

  const isPointerLocked = () => doc.pointerLockElement === canvas;
  const canLook = () => !doc.hidden && doc.hasFocus() && enabled();
  // 主线程忙时，丢弃排队超过 100ms 的旧位移，避免停手后逐帧回放。
  const stale = e => e.timeStamp > 0 && now() - e.timeStamp > 100;
  const validRequest = epoch => epoch === plEpoch && plReqEpoch === plEpoch && canLook();

  function resetMotion() {
    lastFreeMouse = null;
    lockedLeftBtnDown = false;
  }

  function exitCanvasPointerLock() {
    ++plEpoch;
    pending = false;
    legacyRetry = null;
    locked = false; // 主动解锁不能被当作 Esc
    resetMotion();
    if (isPointerLocked()) {
      try { doc.exitPointerLock(); } catch { /* 页面可能已经失去焦点 */ }
    }
  }

  function requestCanvasPointerLock() {
    if (!canLook() || isPointerLocked() || !canvas.requestPointerLock) return false;
    // 同一帧的关窗、移动键和画布点击共享一次申请，禁止同时启动指针捕获。
    if (pending) return true;
    const myEpoch = ++plEpoch;
    plReqEpoch = myEpoch;
    resetMotion();
    const failed = (err, raw) => {
      if (myEpoch !== plEpoch || isPointerLocked()) return;
      pending = false;
      legacyRetry = null;
      if (!canLook()) return;
      // 不支持原始增量时再尝试普通锁。用户拒绝或 Esc 后冷却期内不自动反复请求。
      if (raw && err?.name !== 'SecurityError' && err?.name !== 'NotAllowedError') {
        attempt(false);
      }
    };
    function attempt(raw) {
      pending = true;
      rawMovement = raw;
      legacyRetry = null;
      try {
        const ret = raw ? canvas.requestPointerLock({ unadjustedMovement: true }) : canvas.requestPointerLock();
        // 旧实现只发事件，且可能直接忽略 options。
        if (ret == null) {
          rawMovement = false;
          legacyRetry = () => failed(null, raw);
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
    legacyRetry?.();
  });

  doc.addEventListener('pointerlockchange', () => {
    resetMotion();
    if (isPointerLocked()) {
      legacyRetry = null;
      pending = false;
      // 弹窗、Alt、切窗都可能发生在请求和浏览器真正授予锁之间。
      if (!validRequest(plReqEpoch)) return exitCanvasPointerLock();
      locked = true;
      plWarmupFrames = 2;
      plLockedAt = now();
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
    if (lastExternalUnlockAt - lastLockedKeyAt >= 150) escape();
  });

  function handleEscapeKey() {
    const t = now();
    // 只合并按键和退锁两种来源。连续两次非重复按键分别关闭对话、退出室内。
    if (t - lastExternalUnlockAt < 150) return;
    if (locked || isPointerLocked()) lastLockedKeyAt = t;
    escape();
  }

  // 使用 mousemove 兼容锁定时没有 pointermove 的浏览器，避免两套事件重复计数。
  doc.addEventListener('mousemove', e => {
    if (!locked || !isPointerLocked() || !canLook()) return;
    lockedLeftBtnDown = Boolean(e.buttons & 1);
    if (plWarmupFrames > 0 || stale(e)) return;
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
    // 过期事件也要更新绝对坐标基准，避免下次移动补上整段距离。
    if (stale(e)) return;
    const dx = unlockedAxisDelta(x, prevX, win.innerWidth, e.movementX);
    const dy = unlockedAxisDelta(y, prevY, win.innerHeight, e.movementY);
    if (dx || dy) {
      rotate(limit(dx, 160), limit(dy, 160), {
        prevX, prevY, viewportWidth: win.innerWidth, viewportHeight: win.innerHeight,
      });
    }
  });
  doc.addEventListener('mouseleave', resetMotion);
  win.addEventListener('pointerup', e => { if (!(e.buttons & 1)) lockedLeftBtnDown = false; });
  win.addEventListener('pointercancel', () => { lockedLeftBtnDown = false; });

  function step() {
    if (plWarmupFrames > 0) --plWarmupFrames;
  }

  return {
    isPointerLocked, requestCanvasPointerLock, exitCanvasPointerLock, handleEscapeKey, resetMotion, step,
    pressLeft() { lockedLeftBtnDown = true; },
    get leftDown() { return lockedLeftBtnDown; },
  };
}
