/** CHU-World v2 极简 HUD：左上状态、右上 4 键、底部 34px PC 操作栏、右下紧凑胶囊、NPC 气泡。 */
import { escapeHtml } from './mapDrawing.js';
import { OFFLINE_DOWNLOAD_PAGE_URL, OFFLINE_DOWNLOAD_URL } from '../world/constants.js';

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

/** P2-22 & Round 9 (#2)：安全渲染含 <kbd>...</kbd> 快捷键标签与 <br> 换行的提示文案（其余内容严格转义防 XSS）。 */
function formatSafeKbdHtml(raw) {
  const str = String(raw ?? '');
  const parts = str.split(/(<kbd>[^<>]{1,24}<\/kbd>|<br\s*\/?>)/gi);
  return parts.map(part => {
    if (/^<br\s*\/?>$/i.test(part)) return '<br>';
    const m = /^<kbd>([^<>]{1,24})<\/kbd>$/i.exec(part);
    return m ? `<kbd>${escapeHtml(m[1])}</kbd>` : escapeHtml(part);
  }).join('');
}

export class Hud {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.$ = id => document.getElementById(id);
    this.loadingScreen = this.$('loading-screen');
    this.loadingBar = this.$('loading-bar');
    this.loadingLabel = this.$('loading-label');
    this.loadingPercent = this.$('loading-percent');
    this.loadingDetail = this.$('loading-detail');
    this.loadingProgress = this.$('loading-progress');
    this.loadingError = this.$('loading-error');
    this.toastStack = this.$('toast-stack');
    this.promptBtn = this.$('interact-prompt');
    this.promptText = this.$('interact-prompt-text');
    this.npcDialogCard = this.$('npc-dialog-card');
    this.teleportVignette = this.$('teleport-vignette');
    this.vehicleHud = this.$('vehicle-hud');
    this.vhInvincibleBtn = this.$('vh-invincible-btn');
    this.fpMusicOverlay = this.$('fp-music-overlay');
    this.flightHud = this.$('flight-hud');
    this.flightBadge = this.$('flight-badge');
    this.spiderBadge = this.$('spider-badge');
    this.spiderLabel = this.spiderBadge?.querySelector?.('.spider-label');
    this.spiderKey = this.spiderBadge?.querySelector?.('.spider-keycap');
    this.cursorVisibleBadge = this.$('cursor-visible-badge');
    this.webCrosshair = this.$('web-crosshair');
    this.indoorHud = this.$('indoor-hud');
    this.seatHud = this.$('seat-hud');
    this.elevatorModal = this.$('elevator-modal');
    this._seatCallbacks = null;
    this._elevatorCallback = null;
    this.photoExit = this.$('photo-exit');
    this.pcBar = this.$('pc-bar');
    this.pcBarRestore = this.$('pc-bar-restore');
    this.npcBubblesEl = this.$('npc-bubbles');
    this.joystick = this.$('joystick');
    this.joystickKnob = this.$('joystick-knob');
    this.mobileJumpBtn = this.$('mobile-jump');
    this.mobileFlyDownBtn = this.$('mobile-fly-down');
    this._flying = false;
    this.joystickVector = { x: 0, y: 0 };
    this.joystickPointer = null;
    this.photoMode = false;
    this._maxProgressSoFar = 0;
    this._retryHandler = null;
    this.lastProgressLabel = '';
    this._bubblePool = [];
    this._vhCache = { speed: null, title: null, sub: null, boosting: null, isCar: null, invincible: null };
    this._dialogCallbacks = null;
    this._bind();
    // 主下载按钮走国内免梯子高速下载页（github.io 域名）；备用 ZIP / Release 直链保持原标签直接下载
    const offlineLink = this.$('offline-download-link');
    if (offlineLink) {
      offlineLink.href = OFFLINE_DOWNLOAD_PAGE_URL;
      offlineLink.removeAttribute?.('target');
    }
    const releaseLink = this.$('offline-release-link');
    if (releaseLink) {
      releaseLink.href = OFFLINE_DOWNLOAD_URL;
      releaseLink.removeAttribute?.('target');
    }
  }

  _releaseFocus(btn) {
    try { btn?.blur?.(); } catch { /* ignore */ }
    const canvas = this.$('campus-canvas');
    if (canvas && typeof canvas.focus === 'function') {
      try { canvas.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  }

  _bind() {
    document.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.callbacks.onAction?.(btn.dataset.action);
        this._releaseFocus(btn);
      });
    });
    const minimapBtn = this.$('minimap-card');
    minimapBtn?.addEventListener('click', () => {
      this.callbacks.onAction?.('map');
      this._releaseFocus(minimapBtn);
    });
    this.promptBtn?.addEventListener('click', () => {
      this.callbacks.onAction?.('interact');
      this._releaseFocus(this.promptBtn);
    });
    this.photoExit?.addEventListener('click', () => {
      this.callbacks.onPhotoExit?.();
      this._releaseFocus(this.photoExit);
    });
    this.$('retry-button')?.addEventListener('click', () => {
      if (typeof this._retryHandler === 'function') {
        const fn = this._retryHandler;
        fn();
      } else if (typeof this.callbacks.onRetry === 'function') {
        this.callbacks.onRetry();
      } else {
        window.location.reload();
      }
    });
    const indoorExitBtn = this.$('indoor-exit');
    indoorExitBtn?.addEventListener('click', () => {
      this.callbacks.onIndoorExit?.();
      this._releaseFocus(indoorExitBtn);
    });
    const indoorViewBtn = this.$('indoor-view-toggle');
    indoorViewBtn?.addEventListener('click', () => {
      this.callbacks.onIndoorViewToggle?.();
      this._releaseFocus(indoorViewBtn);
    });

    const pcToggleBtn = this.$('pc-bar-toggle');
    pcToggleBtn?.addEventListener('click', () => {
      this.pcBar.hidden = true;
      this.pcBarRestore.hidden = false;
      this._releaseFocus(pcToggleBtn);
    });
    this.pcBarRestore?.addEventListener('click', () => {
      this.pcBar.hidden = false;
      this.pcBarRestore.hidden = true;
      this._releaseFocus(this.pcBarRestore);
    });
    const dlgNext = this.$('npc-dialog-next');
    dlgNext?.addEventListener('click', () => {
      this._dialogCallbacks?.onNext?.();
      this._releaseFocus(dlgNext);
    });
    const dlgSpecial = this.$('npc-dialog-special');
    dlgSpecial?.addEventListener('click', () => {
      this._dialogCallbacks?.onSpecial?.();
      this._releaseFocus(dlgSpecial);
    });
    const dlgClose = this.$('npc-dialog-close');
    dlgClose?.addEventListener('click', () => {
      this._dialogCallbacks?.onClose?.();
      this._releaseFocus(dlgClose);
    });
    const seatStandBtn = this.$('seat-stand');
    seatStandBtn?.addEventListener('click', () => {
      this._seatCallbacks?.onStand?.();
      this._releaseFocus(seatStandBtn);
    });
    this.vhInvincibleBtn?.addEventListener('click', () => {
      this.callbacks.onToggleCarInvincible?.();
      this._releaseFocus(this.vhInvincibleBtn);
    });
    this.seatHud?.querySelectorAll('[data-seat-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        this._seatCallbacks?.onMode?.(btn.dataset.seatMode);
        this._releaseFocus(btn);
      });
    });
    this.$('elevator-close')?.addEventListener('click', () => this.hideElevatorModal());
    this.elevatorModal?.addEventListener('click', e => { if (e.target === this.elevatorModal) this.hideElevatorModal(); });

    this._bindJoystick();
    if (this.mobileJumpBtn) {
      const endFlyUp = () => this.callbacks.onFlyUpChange?.(false);
      this.mobileJumpBtn.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (this._flying) {
          this.mobileJumpBtn.setPointerCapture?.(e.pointerId);
          this.callbacks.onFlyUpChange?.(true);
        } else {
          this.callbacks.onJump?.();
        }
        this._releaseFocus(this.mobileJumpBtn);
      });
      this.mobileJumpBtn.addEventListener('pointerup', endFlyUp);
      this.mobileJumpBtn.addEventListener('pointercancel', endFlyUp);
      this.mobileJumpBtn.addEventListener('lostpointercapture', endFlyUp);
    }
    if (this.mobileFlyDownBtn) {
      const endFlyDown = () => this.callbacks.onFlyDownChange?.(false);
      this.mobileFlyDownBtn.addEventListener('pointerdown', e => {
        e.preventDefault();
        this.mobileFlyDownBtn.setPointerCapture?.(e.pointerId);
        this.callbacks.onFlyDownChange?.(true);
        this._releaseFocus(this.mobileFlyDownBtn);
      });
      this.mobileFlyDownBtn.addEventListener('pointerup', endFlyDown);
      this.mobileFlyDownBtn.addEventListener('pointercancel', endFlyDown);
      this.mobileFlyDownBtn.addEventListener('lostpointercapture', endFlyDown);
    }
    const mobileInteractBtn = this.$('mobile-interact');
    mobileInteractBtn?.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.callbacks.onAction?.('interact');
      this._releaseFocus(mobileInteractBtn);
    });
  }

  _bindJoystick() {
    if (!this.joystick) return;
    const update = e => {
      const rect = this.joystick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const max = Math.max(1, rect.width * 0.32);
      let dx = (e.clientX - cx) / max;
      let dy = (e.clientY - cy) / max;
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      this.joystickVector.x = dx;
      this.joystickVector.y = dy;
      this.joystickKnob.style.transform = `translate(-50%, -50%) translate(${dx * 30}px, ${dy * 30}px)`;
    };
    const end = e => {
      if (this.joystickPointer !== e.pointerId) return;
      this.joystickPointer = null;
      this.joystickVector.x = this.joystickVector.y = 0;
      this.joystickKnob.style.transform = 'translate(-50%, -50%)';
      this.joystick.releasePointerCapture?.(e.pointerId);
    };
    this.joystick.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.joystickPointer = e.pointerId;
      this.joystick.setPointerCapture?.(e.pointerId);
      update(e);
    });
    this.joystick.addEventListener('pointermove', e => {
      if (this.joystickPointer === e.pointerId) { e.preventDefault(); update(e); }
    });
    this.joystick.addEventListener('pointerup', end);
    this.joystick.addEventListener('pointercancel', end);
  }

  getJoystick() {
    return { x: this.joystickVector.x, y: this.joystickVector.y };
  }

  resetControls() {
    this.joystickPointer = null;
    this.joystickVector.x = 0;
    this.joystickVector.y = 0;
    if (this.joystickKnob) this.joystickKnob.style.transform = 'translate(-50%, -50%)';
    this.callbacks.onFlyUpChange?.(false);
    this.callbacks.onFlyDownChange?.(false);
  }

  resetProgress(label = '正在重新加载校园资产…') {
    this._maxProgressSoFar = 0;
    if (this.loadingError) this.loadingError.hidden = true;
    if (this.loadingDetail) {
      this.loadingDetail.textContent = '';
      this.loadingDetail.hidden = true;
    }
    this.setProgress(0, label);
  }

  _formatTransferDetail(meta) {
    if (!meta || typeof meta !== 'object') return '';
    if (typeof window !== 'undefined' && typeof window.__CHU_EMBEDDED_LOADER__ === 'function') return '';
    const loaded = Number(meta.loadedBytes) || 0;
    const total = Number(meta.totalBytes) || 0;
    const speed = Number(meta.speedBps) || 0;
    const source = meta.sourceLabel ? String(meta.sourceLabel) : '';
    const parts = [];
    if (total > 0 && loaded > 0) {
      parts.push(`${(loaded / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB`);
    }
    if (speed >= 1024 * 1024) {
      parts.push(`${(speed / 1048576).toFixed(2)} MB/s`);
    } else if (speed >= 1024) {
      parts.push(`${Math.round(speed / 1024)} KB/s`);
    }
    if (source) parts.push(`节点 ${source}`);
    return parts.join(' · ');
  }

  setProgress(fraction, label = '', meta = null) {
    const raw = clamp(Number(fraction) || 0, 0, 1);
    const f = Math.max(this._maxProgressSoFar, raw);
    this._maxProgressSoFar = f;
    const pct = Math.round(f * 100);
    this.loadingBar.style.transform = `scaleX(${Math.max(0.02, f)})`;
    this.loadingPercent.textContent = `${pct}%`;
    this.loadingProgress.setAttribute('aria-valuenow', String(pct));
    if (label) {
      // 严禁左侧阶段文案自带第二套百分比，保证单一权威进度显示
      const cleanLabel = String(label).replace(/\s*\d{1,3}%\s*$/g, '').trim();
      this.loadingLabel.textContent = cleanLabel || label;
      this.lastProgressLabel = cleanLabel || label;
    }
    if (this.loadingDetail && meta !== null) {
      const detail = typeof meta === 'string' ? meta : this._formatTransferDetail(meta);
      this.loadingDetail.textContent = detail;
      this.loadingDetail.hidden = !detail;
    }
  }

  finishLoading() {
    this.setProgress(1, '欢迎来到渭水', '');
    this.loadingScreen.classList.add('is-hidden');
    setTimeout(() => { this.loadingScreen.hidden = true; }, 480);
  }

  showLoadingError(error, { onRetry = null, isTimeout = false } = {}) {
    this._retryHandler = typeof onRetry === 'function' ? onRetry : null;
    this.loadingError.hidden = false;
    const timeout = Boolean(isTimeout || error?.isTimeout);
    const msg = String(error?.message || error || '未知错误').slice(0, 600);
    const isNetwork = timeout || Boolean(error?.assetLabel) || /加载资产|HTTP|超时|网络|fetch/i.test(msg);
    const titleEl = this.$('loading-error-title');
    const hintEl = this.$('loading-error-hint');
    if (titleEl) {
      titleEl.textContent = timeout ? '加载超时，未能进入校园' : (isNetwork ? '校园资产加载未完成' : '三维视图未能启动');
    }
    if (hintEl) {
      hintEl.textContent = timeout
        ? '网络较慢或连接长时间无数据，已自动停止本次加载。可点击「重试加载」（已下载部分会自动跳过），或点下方「下载离线单文件」进入国内免梯子高速下载页获取 CHU-World.html。'
        : isNetwork
          ? '检测到网络较慢或资产拉取中断，可点击下方「重试加载」（自动跳过已下载文件），或下载离线单文件 CHU-World.html 本地直开。'
          : '请使用支持 WebGL 2 的现代浏览器，并确认已开启硬件加速。';
    }
    this.$('boot-error-text').textContent = msg;
    this.loadingLabel.textContent = timeout ? '加载超时' : (isNetwork ? '资产加载中断' : '三维视图未能启动');
    this.loadingPercent.textContent = timeout
      ? `${Math.round(this._maxProgressSoFar * 100)}%`
      : '!';
  }

  toast(message, { duration = 2600, tone = 'info' } = {}) {
    if (!message) return;
    while (this.toastStack.children.length >= 3) this.toastStack.firstElementChild?.remove();
    const el = document.createElement('div');
    el.className = `toast toast-${tone}`;
    el.textContent = message;
    this.toastStack.appendChild(el);
    setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 240);
    }, duration);
    return el;
  }

  setPointerLockHint(message) {
    if (message && this.lockHint?.isConnected && this.lockHint.textContent === message) return;
    this.lockHint?.remove();
    this.lockHint = message ? this.toast(message, { duration: 2400, tone: 'pointer' }) : null;
  }

  updateStatus({ clockText, zone }) {
    const clockEl = this.$('clock-text');
    const zoneEl = this.$('zone-text');
    if (clockEl && clockText && clockEl.textContent !== clockText) clockEl.textContent = clockText;
    if (zoneEl && zone && zoneEl.textContent !== zone) zoneEl.textContent = zone;
  }

  setInteractPrompt(prompt = null) {
    if (!prompt?.label) {
      this.promptBtn.hidden = true;
      return;
    }
    this.promptBtn.hidden = false;
    if (this.promptText.textContent !== prompt.label) {
      this.promptText.textContent = prompt.label;
    }
  }

  setSeatHUD(info = null, callbacks = {}) {
    if (!this.seatHud) return;
    if (!info) {
      this.seatHud.hidden = true;
      this._seatCallbacks = null;
      return;
    }
    this._seatCallbacks = callbacks;
    this.$('seat-title').textContent = info.title || '座位';
    this.$('seat-status').textContent = info.status || '';
    this.seatHud.querySelectorAll('[data-seat-mode]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.seatMode === info.mode);
    });
    this.seatHud.hidden = false;
  }

  updateSeatStatus(text) {
    const el = this.$('seat-status');
    if (el && el.textContent !== text) el.textContent = text;
  }

  showElevatorModal({ title, currentLabel, floors, onSelect }) {
    if (!this.elevatorModal) return;
    this._elevatorCallback = onSelect;
    const list = Array.isArray(floors) ? floors : [];
    const firstLabel = list[0]?.label ?? '1F';
    const lastLabel = list[list.length - 1]?.label ?? '12F';
    const rangeText = list.length >= 2 ? `${firstLabel}–${lastLabel}` : firstLabel;
    this.$('elevator-title').textContent = title || '公寓电梯';
    this.$('elevator-current').textContent = currentLabel || firstLabel;
    this.$('elevator-sub').textContent = `请选择目标楼层 · 直达 ${rangeText}`;
    const grid = this.$('elevator-grid');
    grid.innerHTML = list.map(f => `
      <button type="button" class="elevator-btn ${f.label === currentLabel ? 'is-active' : ''}" data-el-idx="${Number(f.index) || 0}">${escapeHtml(f.label)}</button>
    `).join('');
    grid.querySelectorAll('[data-el-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.elIdx);
        this.hideElevatorModal();
        this._elevatorCallback?.(idx);
      });
    });
    this.elevatorModal.hidden = false;
  }

  hideElevatorModal() {
    if (!this.isElevatorOpen()) return;
    this.elevatorModal.hidden = true;
    this.callbacks.onElevatorClose?.();
  }

  isElevatorOpen() {
    return Boolean(this.elevatorModal && !this.elevatorModal.hidden);
  }

  setTeleportVignette(active) {
    if (this.teleportVignette) this.teleportVignette.classList.toggle('is-active', Boolean(active));
  }

  setFlightHUD(active, spiderMode = false) {
    const on = Boolean(active);
    this._flying = on;
    if (!on) {
      this.callbacks.onFlyUpChange?.(false);
      this.callbacks.onFlyDownChange?.(false);
    }
    if (this.mobileJumpBtn) {
      this.mobileJumpBtn.textContent = on ? '上升' : '跳跃';
      this.mobileJumpBtn.classList.toggle('mobile-action-fly', on);
    }
    if (this.mobileFlyDownBtn) {
      this.mobileFlyDownBtn.hidden = !on;
    }
    if (this.flightHud) {
      this.flightHud.hidden = !on;
      this.flightHud.innerHTML = spiderMode
        ? '蜘蛛侠飞行 · <kbd>F</kbd> / 右键 飞丝 · <kbd>Space</kbd> 上升 · <kbd>C</kbd> 下降 · 落地退出'
        : '飞行模式 · <kbd>Space</kbd> 上升 · <kbd>C</kbd> 下降 · 落地退出';
    }
    if (this.flightBadge) {
      this.flightBadge.classList.toggle('is-active', on);
      this.flightBadge.setAttribute('aria-pressed', String(on));
      this.flightBadge.setAttribute('aria-label', on ? '切换飞行模式（已开启）' : '切换飞行模式（未开启）');
      this.flightBadge.setAttribute('title', on ? '飞行模式已开启（Space 上升 / C 下降 · 落地退出）' : '点击或按 G 开启飞行模式');
    }
  }

  setFlightBanned(banned) {
    if (!this.flightBadge) return;
    this.flightBadge.classList.toggle('is-banned', Boolean(banned));
  }

  syncCursorKeyLabels(keyLabel = 'Alt') {
    const label = keyLabel === 'Option' ? 'Option' : 'Alt';
    document.querySelectorAll?.('[data-cursor-key]')?.forEach?.(el => {
      el.textContent = label;
    });
  }

  setCursorVisibleBadge(visible, keyLabel = 'Alt') {
    if (!this.cursorVisibleBadge) return;
    const on = Boolean(visible);
    this.cursorVisibleBadge.hidden = !on;
    this.cursorVisibleBadge.classList.toggle('is-active', on);
    this.cursorVisibleBadge.setAttribute('aria-pressed', String(on));
    this.syncCursorKeyLabels(keyLabel);
  }

  setSpiderHUD(state) {
    const btn = this.spiderBadge;
    if (!btn || this.spiderState === state) return;
    this.spiderState = state;
    const ready = state === 'ready';
    const active = state === 'active';
    btn.hidden = state === 'hidden';
    btn.disabled = !ready && !active;
    btn.classList.toggle('is-ready', ready);
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    this.spiderLabel.textContent = active ? '蜘蛛侠 · 退出' : '蜘蛛侠';
    this.spiderKey.hidden = !ready;
    if (ready) btn.setAttribute('aria-keyshortcuts', 'Z');
    else btn.removeAttribute('aria-keyshortcuts');
    btn.title = active ? '点击退出蜘蛛侠模式' : ready ? '点击或按 Z 进入蜘蛛侠模式'
      : btn.hidden ? '' : '继续上升即可开启蜘蛛侠模式';
    btn.setAttribute('aria-label', btn.title);
  }

  setWebCrosshair(visible, locked = false, distance = null) {
    if (!this.webCrosshair) return;
    this.webCrosshair.hidden = !visible;
    const onLock = Boolean(visible && locked);
    this.webCrosshair.classList.toggle('is-locked', onLock);
    const hint = this.webCrosshair.querySelector?.('.wc-hint');
    if (hint) {
      hint.textContent = onLock && Number.isFinite(distance)
        ? `F / 右键 飞丝 · ${Math.round(distance)}m`
        : 'F / 右键 飞丝';
    }
  }

  showNpcDialog(dialog, callbacks = {}) {
    if (!this.npcDialogCard) return;
    if (!dialog) {
      this.npcDialogCard.hidden = true;
      this._dialogCallbacks = null;
      return;
    }
    this._dialogCallbacks = callbacks;
    this.$('npc-dialog-badge').textContent = dialog.roleBadge || '校园同学';
    this.$('npc-dialog-name').textContent = dialog.name || '同学';
    this.$('npc-dialog-text').textContent = dialog.text || '';
    const spBtn = this.$('npc-dialog-special');
    if (spBtn) {
      if (dialog.specialAction === 'order_coffee') {
        spBtn.hidden = false;
        spBtn.textContent = dialog.luckin ? '点一杯生椰拿铁' : '点一杯桂花拿铁';
      } else {
        spBtn.hidden = true;
      }
    }
    this.npcDialogCard.hidden = false;
  }

  setFirstPersonMusicOverlay(visible) {
    if (!this.fpMusicOverlay) return;
    const on = Boolean(visible && !this.photoMode);
    if (this.fpMusicOverlay.hidden !== !on) this.fpMusicOverlay.hidden = !on;
  }

  updateVehicleHUD(info = null) {
    if (!info) {
      if (!this.vehicleHud.hidden) this.vehicleHud.hidden = true;
      if (this.vhInvincibleBtn) this.vhInvincibleBtn.hidden = true;
      this.vehicleHud.classList.remove('is-invincible', 'is-boosting');
      this._vhCache.boosting = null;
      const badge = this.$('vh-boost-badge');
      if (badge) badge.hidden = true;
      this._vhCache.isCar = null;
      this._vhCache.invincible = null;
      return;
    }
    if (this.vehicleHud.hidden) this.vehicleHud.hidden = false;
    const speedText = String(Math.round(Math.max(0, info.speedKmh ?? 0)));
    const title = info.title || '';
    const status = info.stunt ? (info.airborne ? '⚡ 腾空无敌 · ' : '⚡ 出障保护 · ') : '';
    const sub = status + (info.cabin ? '按住左键环视 · ' : '') + (info.sub || '');
    const boosting = Boolean(info.boosting);
    const isCar = Boolean(info.isCar);
    const invincible = Boolean(info.invincible && isCar);
    if (this._vhCache.speed !== speedText) {
      this._vhCache.speed = speedText;
      this.$('vh-speed-value').textContent = speedText;
      this.$('vh-speed-unit').textContent = 'km/h';
    }
    if (this._vhCache.title !== title) {
      this._vhCache.title = title;
      this.$('vh-title').textContent = title;
    }
    if (this._vhCache.sub !== sub) {
      this._vhCache.sub = sub;
      this.$('vh-sub').innerHTML = formatSafeKbdHtml(sub);
    }
    if (this._vhCache.boosting !== boosting) {
      this._vhCache.boosting = boosting;
      this.vehicleHud.classList.toggle('is-boosting', boosting);
      const badge = this.$('vh-boost-badge');
      if (badge) badge.hidden = !boosting;
    }
    if (this._vhCache.isCar !== isCar || this._vhCache.invincible !== invincible) {
      this._vhCache.isCar = isCar;
      this._vhCache.invincible = invincible;
      this.vehicleHud.classList.toggle('is-invincible', invincible);
      if (this.vhInvincibleBtn) {
        this.vhInvincibleBtn.hidden = !isCar;
        this.vhInvincibleBtn.classList.toggle('is-active', invincible);
        this.vhInvincibleBtn.setAttribute('aria-pressed', String(invincible));
        this.vhInvincibleBtn.innerHTML = invincible ? '⚡ 无敌穿墙 <kbd>X</kbd>' : '无敌模式 <kbd>X</kbd>';
      }
    }
  }

  setIndoorHUD(active, info = null, onSelectFloor = null) {
    this.indoorHud.hidden = !active;
    if (!active || !info) return;
    this.$('indoor-title').textContent = info.buildingName || '';
    this.$('indoor-subtitle').textContent = info.currentFloorName || '';
    const vBtn = this.$('indoor-view-toggle');
    if (vBtn && info.viewPreset) this.setIndoorViewPresetLabel(info.viewPreset);
    const list = this.$('indoor-floor-list');
    list.innerHTML = (info.floors ?? []).map((f, i) => `
      <button type="button" class="indoor-floor-btn ${i === info.currentIndex ? 'is-active' : ''}" data-floor-idx="${i}">
        ${escapeHtml(f.label)}
      </button>
    `).join('');
    list.querySelectorAll('[data-floor-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        onSelectFloor?.(Number(btn.dataset.floorIdx));
        this._releaseFocus(btn);
      });
    });
  }

  renderNpcBubbles(bubbles = []) {
    if (!this.npcBubblesEl) return;
    while (this._bubblePool.length < bubbles.length) {
      const el = document.createElement('div');
      el.className = 'npc-bubble';
      this.npcBubblesEl.appendChild(el);
      this._bubblePool.push(el);
    }
    for (let i = 0; i < this._bubblePool.length; i++) {
      const el = this._bubblePool[i];
      const b = bubbles[i];
      if (!b) {
        el.hidden = true;
        continue;
      }
      el.hidden = false;
      const rx = Math.round(b.x);
      const ry = Math.round(b.y);
      if (el._tx !== rx || el._ty !== ry) {
        el._tx = rx;
        el._ty = ry;
        el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
      }
      if (el.textContent !== b.text) el.textContent = b.text;
    }
  }

  setIndoorViewPresetLabel(preset) {
    const vBtn = this.$('indoor-view-toggle');
    if (vBtn) {
      vBtn.textContent = preset === 'first'
        ? '室内视角：第一人称'
        : preset === 'spacious'
          ? '室内视角：舒展斜俯视'
          : '室内视角：紧凑斜俯视';
    }
  }

  setFirstPerson(viewMode) {
    const btn = this.$('btn-firstperson');
    if (btn) {
      btn.classList.toggle('is-active', viewMode === 'first');
      btn.innerHTML = viewMode === 'first' ? '第三人称 <kbd>V</kbd>' : '第一人称 <kbd>V</kbd>';
    }
  }

  setPhotoMode(hidden) {
    this.photoMode = Boolean(hidden);
    document.body.classList.toggle('photo-mode', this.photoMode);
    this.photoExit.hidden = !this.photoMode;
    if (this.photoMode && this.fpMusicOverlay) this.fpMusicOverlay.hidden = true;
  }

  togglePhotoMode() {
    this.setPhotoMode(!this.photoMode);
    return this.photoMode;
  }
}
