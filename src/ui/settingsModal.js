/** 设置面板：时段、活动彩蛋、画质、灵敏度、UI 主题、按键指南与原作者致谢。 */
import { ACTIVITY_PRESETS, QUALITY_PRESETS, TIME_PRESETS, UI_THEMES } from '../world/constants.js';

export class SettingsModal {
  constructor(options = {}) {
    this.callbacks = options.callbacks ?? options;
    this.root = document.getElementById('settings-modal');
    this.timeEl = document.getElementById('settings-time');
    this.activityEl = document.getElementById('settings-activity');
    this.qualityEl = document.getElementById('settings-quality');
    this.themeEl = document.getElementById('settings-theme');
    this.sensitivityEl = document.getElementById('settings-sensitivity');
    this.sensitivityValue = document.getElementById('settings-sensitivity-value');
    this.isOpen = false;
    this.state = { time: 'day', activity: 'daily', quality: 'normal', sensitivity: 1, theme: 'light' };
    this._renderStatic();
    this._bind();
  }

  _renderStatic() {
    this.timeEl.innerHTML = TIME_PRESETS.map(o => `<button type="button" data-time="${o.id}">${o.name}</button>`).join('');
    this.activityEl.innerHTML = ACTIVITY_PRESETS.map(o => `<button type="button" data-activity="${o.id}" title="${o.description}">${o.name}</button>`).join('');
    this.qualityEl.innerHTML = QUALITY_PRESETS.map(o => `<button type="button" data-quality="${o.id}">${o.name}</button>`).join('');
    this.themeEl.innerHTML = UI_THEMES.map(o => `<button type="button" data-theme="${o.id}">${o.name}</button>`).join('');
  }

  _bind() {
    this.root.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => this.close()));
    this.root.addEventListener('click', e => { if (e.target === this.root) this.close(); });
    this.timeEl.addEventListener('click', e => {
      const b = e.target.closest('[data-time]'); if (!b) return;
      this.state.time = b.dataset.time; this._render(); this.callbacks.onTime?.(this.state.time);
    });
    this.activityEl.addEventListener('click', e => {
      const b = e.target.closest('[data-activity]'); if (!b) return;
      this.state.activity = b.dataset.activity; this._render(); this.callbacks.onActivity?.(this.state.activity);
    });
    this.qualityEl.addEventListener('click', e => {
      const b = e.target.closest('[data-quality]'); if (!b) return;
      this.state.quality = b.dataset.quality; this._render(); this.callbacks.onQuality?.(this.state.quality);
    });
    this.themeEl.addEventListener('click', e => {
      const b = e.target.closest('[data-theme]'); if (!b) return;
      this.state.theme = b.dataset.theme; this._render(); this.callbacks.onTheme?.(this.state.theme);
    });
    this.sensitivityEl.addEventListener('input', () => {
      const v = Number(this.sensitivityEl.value);
      this.state.sensitivity = v;
      this.sensitivityValue.textContent = `${v.toFixed(2)}×`;
      this.callbacks.onSensitivity?.(v);
    });
  }

  _render() {
    this.timeEl.querySelectorAll('[data-time]').forEach(b => b.classList.toggle('is-active', b.dataset.time === this.state.time));
    this.activityEl.querySelectorAll('[data-activity]').forEach(b => b.classList.toggle('is-active', b.dataset.activity === this.state.activity));
    this.qualityEl.querySelectorAll('[data-quality]').forEach(b => b.classList.toggle('is-active', b.dataset.quality === this.state.quality));
    this.themeEl.querySelectorAll('[data-theme]').forEach(b => b.classList.toggle('is-active', b.dataset.theme === this.state.theme));
    this.sensitivityEl.value = String(this.state.sensitivity ?? 1);
    this.sensitivityValue.textContent = `${Number(this.state.sensitivity ?? 1).toFixed(2)}×`;
  }

  setState(patch) {
    Object.assign(this.state, patch);
    this._render();
  }

  open(state = null) {
    if (state) Object.assign(this.state, state);
    this._render();
    this.root.hidden = false;
    this.isOpen = true;
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.hidden = true;
    this.callbacks.onClose?.();
  }
}
