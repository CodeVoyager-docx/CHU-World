/** Hi-CHD HUD：加载页、快捷栏、区域胶囊、GTA 骑行提示、速度表、指南、穿搭与触控。 */
import { OUTFIT_PRESETS } from '../world/constants.js';

const OUTFIT_SWATCHES = {
  'changda-blue': 'linear-gradient(145deg,#2d78ff,#123d9e 62%,#f4f8ff)',
  casual: 'linear-gradient(145deg,#f2eee4,#c2b9a6 62%,#f07b46)',
  graduate: 'linear-gradient(145deg,#2a2e39,#0f1219 65%,#f1c84b)',
};

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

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
    this.bikeHud = this.$('bike-hud');
    this.bikePrompt = this.$('bike-prompt');
    this.aerialHud = this.$('aerial-hud');
    this.indoorHud = this.$('indoor-hud');
    this.photoExit = this.$('photo-exit');
    this.guideBar = this.$('guide-bar');
    this.quickNav = this.$('quick-nav');
    this.outfitPopover = this.$('outfit-popover');
    this.outfitOptions = this.$('outfit-options');
    this.speedDial = this.bikeHud.querySelector('.speed-dial');
    this.joystick = this.$('joystick');
    this.joystickKnob = this.$('joystick-knob');
    this.joystickVector = { x: 0, y: 0 };
    this.joystickPointer = null;
    this.photoMode = false;
    this._outfitsRendered = false;
    this._bind();
  }

  _bind() {
    document.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.action;
        if (raw === 'outfit' && btn.closest('#bottom-dock')) this.callbacks.onAction?.('outfit-cycle');
        else if (raw === 'outfit') this.callbacks.onAction?.('outfit-menu');
        else this.callbacks.onAction?.(raw);
        btn.blur();
      });
    });
    this.$('minimap-card').addEventListener('click', () => this.callbacks.onAction?.('map'));
    this.$('bike-prompt').addEventListener('click', () => this.callbacks.onAction?.('bike-interact'));
    this.$('nav-collapse').addEventListener('click', e => {
      e.stopPropagation();
      this.setNavCollapsed(!this.quickNav.classList.contains('is-collapsed'));
    });
    this.$('photo-exit').addEventListener('click', () => this.callbacks.onPhotoExit?.());
    this.$('retry-button').addEventListener('click', () => window.location.reload());
    this.guideBar.addEventListener('toggle', () => {
      document.body.classList.toggle('guide-open', this.guideBar.open);
    });

    this.$('indoor-level-down').addEventListener('click', () => this.callbacks.onIndoorControl?.('levelDown'));
    this.$('indoor-level-up').addEventListener('click', () => this.callbacks.onIndoorControl?.('levelUp'));
    this.$('indoor-prev').addEventListener('click', () => this.callbacks.onIndoorControl?.('prev'));
    this.$('indoor-next').addEventListener('click', () => this.callbacks.onIndoorControl?.('next'));
    this.$('indoor-back').addEventListener('click', () => this.callbacks.onIndoorControl?.('back'));

    document.addEventListener('pointerdown', e => {
      if (this.outfitPopover.hidden) return;
      if (this.outfitPopover.contains(e.target) || e.target.closest('#quick-nav') || e.target.closest('#bottom-dock')) return;
      this.setOutfitPopover(false);
    }, true);

    this._bindJoystick();
    this.$('mobile-jump').addEventListener('pointerdown', e => { e.preventDefault(); this.callbacks.onJump?.(); });
    this.$('mobile-bike').addEventListener('pointerdown', e => { e.preventDefault(); this.callbacks.onAction?.('bike'); });
  }

  _bindJoystick() {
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
      this.joystickKnob.style.transform = `translate(-50%, -50%) translate(${dx * 32}px, ${dy * 32}px)`;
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
    this.joystickKnob.style.transform = 'translate(-50%, -50%)';
  }

  setProgress(fraction, label = '') {
    const f = clamp(Number(fraction) || 0, 0, 1);
    this.loadingBar.style.transform = `scaleX(${Math.max(0.01, f)})`;
    this.loadingPercent.textContent = `${Math.round(f * 100)}%`;
    this.loadingProgress.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    if (label) this.loadingLabel.textContent = label;
    const stage = f < 0.18 ? 0 : f < 0.27 ? 1 : f < 0.96 ? 2 : 3;
    this.loadingScreen.querySelectorAll('[data-stage]').forEach(el => {
      const n = Number(el.dataset.stage);
      el.classList.toggle('is-active', n === stage);
      el.classList.toggle('is-done', n < stage);
    });
  }

  finishLoading() {
    this.setProgress(1, '欢迎来到渭水');
    this.loadingScreen.classList.add('is-hidden');
    setTimeout(() => { this.loadingScreen.hidden = true; }, 620);
  }

  showLoadingError(error) {
    this.loadingError.hidden = false;
    this.$('boot-error-text').textContent = String(error?.message || error || '未知错误').slice(0, 600);
    this.loadingLabel.textContent = '三维视图未能启动';
    this.loadingPercent.textContent = '!';
    this.loadingBar.style.transform = 'scaleX(0.08)';
  }

  toast(message, { duration = 2700, tone = 'info' } = {}) {
    if (!message) return;
    while (this.toastStack.children.length >= 4) this.toastStack.firstElementChild?.remove();
    const el = document.createElement('div');
    el.className = `toast toast-${tone}`;
    el.textContent = message;
    this.toastStack.appendChild(el);
    setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  updateZone(label) {
    if (!label) return;
    const el = this.$('zone-text');
    if (el && el.textContent !== label) el.textContent = label;
  }

  setBikePrompt(visible, text = '骑走 7MA 共享单车') {
    this.bikePrompt.hidden = !visible;
    if (visible) {
      const main = this.bikePrompt.querySelector('.bike-prompt-main');
      if (main.textContent !== text) main.textContent = text;
    }
  }

  updateBikeHUD(state) {
    if (!state) return;
    const kmh = Math.abs(state.speed ?? 0) * 3.6;
    const pct = clamp(Math.abs(state.speed ?? 0) / 16 * 100, 0, 100);
    this.$('bike-speed').textContent = String(Math.round(kmh));
    this.$('bike-energy').style.width = `${Math.round((state.sprintEnergy ?? 1) * 100)}%`;
    this.bikeHud.classList.toggle('is-boosting', Boolean(state.boosting));
    this.speedDial.style.setProperty('--speed-pct', pct.toFixed(1));
    const mode = state.boosting ? '7MA · 冲刺' : state.braking ? '7MA · 刹车' : (state.speed ?? 0) < -0.2 ? '7MA · 倒车' : '7MA · 巡航';
    this.$('bike-mode-label').textContent = mode;
    this.$('bike-speed-limit').textContent = state.boosting ? '16.0 m/s' : '11.5 m/s';
  }

  setRiding(active, state = null) {
    this.bikeHud.hidden = !active;
    if (active) this.updateBikeHUD(state);
  }

  setAerialMode(active) {
    this.aerialHud.hidden = !active;
  }

  setIndoorMode(active, info = null) {
    this.indoorHud.hidden = !active;
    if (!active || !info) return;
    this.$('indoor-title').textContent = info.buildingName || '';
    const kindRooms = info.kind === 'rooms';
    this.$('indoor-subtitle').textContent = kindRooms
      ? `${info.label} · ${info.level}F`
      : `${info.label}${info.level ? ` · ${info.level}F` : ''}`;
    const down = this.$('indoor-level-down');
    const up = this.$('indoor-level-up');
    const levelLabel = this.$('indoor-level-label');
    const divider = this.indoorHud.querySelector('.indoor-divider');
    down.hidden = up.hidden = levelLabel.hidden = divider.hidden = !kindRooms;
    if (kindRooms) {
      const idx = info.levels.indexOf(info.level);
      levelLabel.textContent = `${info.level}F`;
      down.disabled = idx <= 0;
      up.disabled = idx >= info.levels.length - 1;
      this.$('indoor-room-label').textContent = `${info.room} / ${info.roomCount}`;
      this.$('indoor-prev').disabled = info.roomCount <= 1;
      this.$('indoor-next').disabled = info.roomCount <= 1;
    } else {
      this.$('indoor-room-label').textContent = `${info.stopIndex + 1} / ${info.stopCount}`;
      this.$('indoor-prev').disabled = info.stopCount <= 1;
      this.$('indoor-next').disabled = info.stopCount <= 1;
    }
  }

  setFirstPerson(viewMode) {
    const btn = document.querySelector('#bottom-dock [data-action="firstperson"]');
    if (btn) {
      btn.classList.toggle('is-active', viewMode === 'first');
      const label = btn.querySelector('span:nth-child(2)');
      if (label) label.textContent = viewMode === 'first' ? '第三人称' : '第一人称';
    }
    this.$('campus-canvas').classList.toggle('is-first-person', viewMode === 'first');
  }

  renderOutfits(activeId) {
    const presets = OUTFIT_PRESETS;
    if (!this._outfitsRendered) {
      this.outfitOptions.innerHTML = presets.map(o => `
        <button class="outfit-option" data-outfit="${o.id}" type="button">
          <span class="outfit-swatch" style="background:${OUTFIT_SWATCHES[o.id]}"></span>
          <span><strong>${o.name}</strong><small>${o.desc}</small></span>
        </button>`).join('');
      this.outfitOptions.querySelectorAll('[data-outfit]').forEach(btn => {
        btn.addEventListener('click', () => {
          this.callbacks.onOutfit?.(btn.dataset.outfit);
          this.setOutfitPopover(false);
          btn.blur();
        });
      });
      this._outfitsRendered = true;
    }
    this.setOutfit(activeId);
  }

  setOutfit(activeId) {
    const preset = OUTFIT_PRESETS.find(o => o.id === activeId) ?? OUTFIT_PRESETS[0];
    this.$('outfit-dock-label').textContent = preset.name;
    this.outfitOptions.querySelectorAll('[data-outfit]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.outfit === preset.id);
    });
  }

  setOutfitPopover(visible) {
    this.outfitPopover.hidden = !visible;
  }

  toggleOutfitPopover() {
    this.setOutfitPopover(this.outfitPopover.hidden);
  }

  setTimeLabel(name) {
    this.$('nav-time-label').textContent = name;
  }

  setNavCollapsed(collapsed) {
    this.quickNav.classList.toggle('is-collapsed', collapsed);
    this.$('nav-collapse').textContent = collapsed ? '‹' : '›';
    this.$('nav-collapse').title = collapsed ? '展开快捷栏' : '折叠快捷栏';
  }

  setPhotoMode(hidden) {
    this.photoMode = Boolean(hidden);
    document.body.classList.toggle('photo-mode', this.photoMode);
    this.photoExit.hidden = !this.photoMode;
    if (!this.photoMode) this.setOutfitPopover(false);
  }

  togglePhotoMode() {
    this.setPhotoMode(!this.photoMode);
    return this.photoMode;
  }
}
