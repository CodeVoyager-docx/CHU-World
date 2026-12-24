/** CHU-World v2 极简 HUD：左上状态、右上 4 键、底部 34px PC 操作栏、右下紧凑胶囊、NPC 气泡。 */
function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export class Hud {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.$ = id => document.getElementById(id);
    this.loadingScreen = this.$('loading-screen');
    this.loadingBar = this.$('loading-bar');
    this.loadingLabel = this.$('loading-label');
    this.loadingPercent = this.$('loading-percent');
    this.loadingProgress = this.$('loading-progress');
    this.loadingError = this.$('loading-error');
    this.toastStack = this.$('toast-stack');
    this.promptBtn = this.$('interact-prompt');
    this.promptText = this.$('interact-prompt-text');
    this.npcDialogCard = this.$('npc-dialog-card');
    this.teleportVignette = this.$('teleport-vignette');
    this.vehicleHud = this.$('vehicle-hud');
    this.flightHud = this.$('flight-hud');
    this.flightBadge = this.$('flight-badge');
    this.spiderBadge = this.$('spider-badge');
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
    this.joystickVector = { x: 0, y: 0 };
    this.joystickPointer = null;
    this.photoMode = false;
    this._bubblePool = [];
    this._vhCache = { speed: null, title: null, sub: null, boosting: null };
    this._dialogCallbacks = null;
    this._bind();
  }

  _bind() {
    document.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.callbacks.onAction?.(btn.dataset.action);
        btn.blur();
      });
    });
    this.$('minimap-card')?.addEventListener('click', () => this.callbacks.onAction?.('map'));
    this.promptBtn?.addEventListener('click', () => this.callbacks.onAction?.('interact'));
    this.photoExit?.addEventListener('click', () => this.callbacks.onPhotoExit?.());
    this.$('retry-button')?.addEventListener('click', () => window.location.reload());
    this.$('indoor-exit')?.addEventListener('click', () => this.callbacks.onIndoorExit?.());
    this.$('indoor-view-toggle')?.addEventListener('click', () => this.callbacks.onIndoorViewToggle?.());

    this.$('pc-bar-toggle')?.addEventListener('click', () => {
      this.pcBar.hidden = true;
      this.pcBarRestore.hidden = false;
    });
    this.pcBarRestore?.addEventListener('click', () => {
      this.pcBar.hidden = false;
      this.pcBarRestore.hidden = true;
    });
    this.$('npc-dialog-next')?.addEventListener('click', () => this._dialogCallbacks?.onNext?.());
    this.$('npc-dialog-special')?.addEventListener('click', () => this._dialogCallbacks?.onSpecial?.());
    this.$('npc-dialog-close')?.addEventListener('click', () => this._dialogCallbacks?.onClose?.());
    this.$('seat-stand')?.addEventListener('click', () => this._seatCallbacks?.onStand?.());
    this.seatHud?.querySelectorAll('[data-seat-mode]').forEach(btn => {
      btn.addEventListener('click', () => this._seatCallbacks?.onMode?.(btn.dataset.seatMode));
    });
    this.$('elevator-close')?.addEventListener('click', () => this.hideElevatorModal());
    this.elevatorModal?.addEventListener('click', e => { if (e.target === this.elevatorModal) this.hideElevatorModal(); });

    this._bindJoystick();
    this.$('mobile-jump')?.addEventListener('pointerdown', e => { e.preventDefault(); this.callbacks.onJump?.(); });
    this.$('mobile-interact')?.addEventListener('pointerdown', e => { e.preventDefault(); this.callbacks.onAction?.('interact'); });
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
  }

  setProgress(fraction, label = '') {
    const f = clamp(Number(fraction) || 0, 0, 1);
    this.loadingBar.style.transform = `scaleX(${Math.max(0.02, f)})`;
    this.loadingPercent.textContent = `${Math.round(f * 100)}%`;
    this.loadingProgress.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    if (label) this.loadingLabel.textContent = label;
  }

  finishLoading() {
    this.setProgress(1, '欢迎来到渭水');
    this.loadingScreen.classList.add('is-hidden');
    setTimeout(() => { this.loadingScreen.hidden = true; }, 480);
  }

  showLoadingError(error) {
    this.loadingError.hidden = false;
    this.$('boot-error-text').textContent = String(error?.message || error || '未知错误').slice(0, 600);
    this.loadingLabel.textContent = '三维视图未能启动';
    this.loadingPercent.textContent = '!';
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
  }

  updateStatus({ clockText, zone, operating }) {
    const clockEl = this.$('clock-text');
    const zoneEl = this.$('zone-text');
    const shuttleEl = this.$('shuttle-state');
    if (clockEl && clockText && clockEl.textContent !== clockText) clockEl.textContent = clockText;
    if (zoneEl && zone && zoneEl.textContent !== zone) zoneEl.textContent = zone;
    if (shuttleEl && operating !== undefined) {
      const text = operating ? '小白运营中' : '小白已收车';
      if (shuttleEl.textContent !== text) shuttleEl.textContent = text;
      shuttleEl.classList.toggle('is-on', Boolean(operating));
      shuttleEl.classList.toggle('is-off', !operating);
    }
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
    this.$('elevator-title').textContent = title || '公寓电梯';
    this.$('elevator-current').textContent = currentLabel || '1F';
    this.$('elevator-sub').textContent = '请选择目标楼层 · 直达 B1 / 1F–12F';
    const grid = this.$('elevator-grid');
    grid.innerHTML = (floors ?? []).map(f => `
      <button type="button" class="elevator-btn ${f.label === currentLabel ? 'is-active' : ''}" data-el-idx="${f.index}">${f.label}</button>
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
    if (this.elevatorModal) this.elevatorModal.hidden = true;
  }

  isElevatorOpen() {
    return Boolean(this.elevatorModal && !this.elevatorModal.hidden);
  }

  setTeleportVignette(active) {
    if (this.teleportVignette) this.teleportVignette.classList.toggle('is-active', Boolean(active));
  }

  setFlightHUD(active, spiderMode = false) {
    const on = Boolean(active);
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

  setSpiderHUD(visible, active) {
    if (!this.spiderBadge) return;
    this.spiderBadge.hidden = !visible;
    const on = Boolean(active);
    this.spiderBadge.classList.toggle('is-active', on);
    this.spiderBadge.setAttribute('aria-pressed', String(on));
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
        spBtn.textContent = '点一杯桂花拿铁';
      } else {
        spBtn.hidden = true;
      }
    }
    this.npcDialogCard.hidden = false;
  }

  updateVehicleHUD(info = null) {
    if (!info) {
      if (!this.vehicleHud.hidden) this.vehicleHud.hidden = true;
      return;
    }
    if (this.vehicleHud.hidden) this.vehicleHud.hidden = false;
    const speedText = String(Math.round(Math.max(0, info.speedKmh ?? 0)));
    const title = info.title || '';
    const sub = info.sub || '';
    const boosting = Boolean(info.boosting);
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
      this.$('vh-sub').innerHTML = sub;
    }
    if (this._vhCache.boosting !== boosting) {
      this._vhCache.boosting = boosting;
      this.vehicleHud.classList.toggle('is-boosting', boosting);
      const badge = this.$('vh-boost-badge');
      if (badge) badge.hidden = !boosting;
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
        ${f.label}
      </button>
    `).join('');
    list.querySelectorAll('[data-floor-idx]').forEach(btn => {
      btn.addEventListener('click', () => onSelectFloor?.(Number(btn.dataset.floorIdx)));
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
  }

  togglePhotoMode() {
    this.setPhotoMode(!this.photoMode);
    return this.photoMode;
  }
}
