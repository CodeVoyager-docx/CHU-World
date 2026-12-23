/** Hi-CHD v2 极简 HUD：左上状态、右上 4 键、底部 34px PC 操作栏、右下紧凑胶囊、NPC 气泡。 */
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
    this.vehicleHud = this.$('vehicle-hud');
    this.indoorHud = this.$('indoor-hud');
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
    this._vhCache = { speed: null, title: null, sub: null };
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

    this.$('pc-bar-toggle')?.addEventListener('click', () => {
      this.pcBar.hidden = true;
      this.pcBarRestore.hidden = false;
    });
    this.pcBarRestore?.addEventListener('click', () => {
      this.pcBar.hidden = false;
      this.pcBarRestore.hidden = true;
    });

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

  updateVehicleHUD(info = null) {
    if (!info) {
      if (!this.vehicleHud.hidden) this.vehicleHud.hidden = true;
      return;
    }
    if (this.vehicleHud.hidden) this.vehicleHud.hidden = false;
    const speedText = String(Math.round(Math.max(0, info.speedKmh ?? 0)));
    const title = info.title || '';
    const sub = info.sub || '';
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
  }

  setIndoorHUD(active, info = null, onSelectFloor = null) {
    this.indoorHud.hidden = !active;
    if (!active || !info) return;
    this.$('indoor-title').textContent = info.buildingName || '';
    this.$('indoor-subtitle').textContent = info.currentFloorName || '';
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
