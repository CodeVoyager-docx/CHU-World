/** 设置面板：时段、天气、校园时钟（小白 07:30–21:00）、男女各 10 套穿搭、活动、画质、灵敏度、主题、版本更新记录与 Contributor。 */
import {
  ACTIVITY_PRESETS, APP_VERSION, OUTFIT_PRESETS, QUALITY_PRESETS, SHUTTLE_SCHEDULE, TIME_PRESETS, UI_THEMES, WEATHER_PRESETS,
} from '../world/constants.js';
import { TRACKS } from '../audio/musicCatalog.js';
import { CHANGELOG_ENTRIES } from './changelogData.js';
import { CAMERA_LOOK } from '../camera/cameraController.js';

export function renderChangelogInto(container, entries = CHANGELOG_ENTRIES) {
  if (!container || typeof document === 'undefined') return;
  container.textContent = '';
  for (const entry of entries) {
    const details = document.createElement('details');
    details.className = 'changelog-item';
    if (entry.defaultOpen) details.open = true;

    const summary = document.createElement('summary');
    summary.className = 'changelog-summary';

    const verEl = document.createElement('strong');
    verEl.className = 'changelog-ver';
    verEl.textContent = `v${entry.version}`;
    summary.appendChild(verEl);

    if (entry.tag) {
      const tagEl = document.createElement('span');
      tagEl.className = 'changelog-tag';
      tagEl.textContent = entry.tag;
      summary.appendChild(tagEl);
    }

    if (entry.date) {
      const dateEl = document.createElement('span');
      dateEl.className = 'changelog-date';
      dateEl.textContent = entry.date;
      summary.appendChild(dateEl);
    }
    details.appendChild(summary);

    const body = document.createElement('div');
    body.className = 'changelog-body';

    if (entry.summary) {
      const intro = document.createElement('p');
      intro.className = 'changelog-intro';
      intro.textContent = entry.summary;
      body.appendChild(intro);
    }

    for (const grp of entry.groups ?? []) {
      const grpWrap = document.createElement('div');
      grpWrap.className = 'changelog-group';

      const grpTitle = document.createElement('h4');
      grpTitle.textContent = grp.title;
      grpWrap.appendChild(grpTitle);

      const ul = document.createElement('ul');
      for (const line of grp.items ?? []) {
        const li = document.createElement('li');
        li.textContent = line;
        ul.appendChild(li);
      }
      grpWrap.appendChild(ul);
      body.appendChild(grpWrap);
    }

    details.appendChild(body);
    container.appendChild(details);
  }
}

function copyViaSelection(text) {
  if (typeof document === 'undefined') return false;
  const ta = document.createElement('textarea');
  try {
    ta.value = text;
    ta.readOnly = true;
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    return Boolean(document.execCommand?.('copy'));
  } catch {
    return false;
  } finally {
    ta.remove();
  }
}

export async function copyTextSafely(text, synchronousFirst = false) {
  if (synchronousFirst && copyViaSelection(text)) return true;
  if (globalThis.navigator?.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch { /* 受限环境使用选区 */ }
  }
  return !synchronousFirst && copyViaSelection(text);
}

function formatMinutes(m) {
  const total = ((Math.floor(m) % 1440) + 1440) % 1440;
  const h = String(Math.floor(total / 60)).padStart(2, '0');
  const min = String(total % 60).padStart(2, '0');
  const on = total >= SHUTTLE_SCHEDULE.OPEN_MINUTES && total < SHUTTLE_SCHEDULE.CLOSE_MINUTES;
  return `${h}:${min} · ${on ? '小白运营中' : '已收车'}`;
}

function bindMusic(music) {
  const el = id => document.getElementById('music-' + id);
  const enabled = el('enabled'), volume = el('volume'), list = el('track'), mode = el('mode');
  if (!music || !enabled || !volume || !list || !mode) return;
  for (const track of TRACKS) list.add(new Option(track.title, track.id));
  enabled.onchange = () => music.set({ enabled: enabled.checked });
  volume.oninput = () => music.set({ volume: Number(volume.value) / 100 });
  mode.onchange = () => music.set({ mode: mode.value, trackId: list.value });
  list.onchange = () => music.set({ mode: 'manual', trackId: list.value });
  for (const [id, direction] of [['prev', -1], ['next', 1]]) {
    const button = el(id);
    if (button) button.onclick = () => music.skip(direction);
  }
  music.onChange = () => {
    const { prefs, current, pending } = music;
    enabled.checked = prefs.enabled;
    mode.value = prefs.mode;
    volume.value = Math.round(prefs.volume * 100);
    if (el('value')) el('value').textContent = volume.value + '%';
    list.value = pending?.track.id ?? current?.track.id ?? prefs.trackId;
    const status = !prefs.enabled ? '已关闭' : music.failures >= 3 ? '本次漫游中曲目加载失败'
      : music.paused ? '已暂停' : pending ? '正在载入 ' + pending.track.title
      : current ? '正在播放 ' + current.track.title : music.ctx ? '曲间休息' : '首次操作后播放';
    if (el('status')) el('status').textContent = status;
  };
  music.onChange();
}

export class SettingsModal {
  constructor(options = {}) {
    bindMusic(options.music);
    this.callbacks = options.callbacks ?? options;
    this.root = document.getElementById('settings-modal');
    this.timeEl = document.getElementById('settings-time');
    this.weatherEl = document.getElementById('settings-weather');
    this.clockSlider = document.getElementById('settings-clock-slider');
    this.clockReadout = document.getElementById('settings-clock-readout');
    this.clockSyncBtn = document.getElementById('settings-clock-sync');
    this.genderEl = document.getElementById('settings-gender');
    this.outfitEl = document.getElementById('settings-outfit');
    this.activityEl = document.getElementById('settings-activity');
    this.qualityEl = document.getElementById('settings-quality');
    this.themeEl = document.getElementById('settings-theme');
    const language = document.getElementById('settings-npc-language');
    if (language) {
      try { language.checked = localStorage.getItem('CHU-World-npc-language') === '1'; } catch {}
      this.callbacks.onNpcLanguage?.(language.checked);
      language.addEventListener('change', () => {
        try { localStorage.setItem('CHU-World-npc-language', language.checked ? '1' : '0'); } catch {}
        this.callbacks.onNpcLanguage?.(language.checked);
      });
    }
    this.sensitivityEl = document.getElementById('settings-sensitivity');
    this.sensitivityEl.min = String(CAMERA_LOOK.MIN_SENSITIVITY);
    this.sensitivityEl.max = String(CAMERA_LOOK.MAX_SENSITIVITY);
    this.sensitivityValue = document.getElementById('settings-sensitivity-value');
    this.guideBtn = document.getElementById('settings-open-guide');
    this.versionBadge = document.getElementById('settings-version-badge');
    this.changelogList = document.getElementById('settings-changelog-list');
    this.copyQqBtn = document.getElementById('copy-qq-btn');
    this.isOpen = false;
    this.state = {
      time: 'day', weather: 'clear', clockMinutes: SHUTTLE_SCHEDULE.DEFAULT_MINUTES,
      gender: 'male', outfit: 'changda-blue', activity: 'daily', quality: 'normal', sensitivity: 1, theme: 'auto',
    };
    this._renderStatic();
    this._bind();
  }

  _renderStatic() {
    this.timeEl.innerHTML = TIME_PRESETS.map(o => `<button type="button" data-time="${o.id}">${o.name}</button>`).join('');
    this.weatherEl.innerHTML = WEATHER_PRESETS.map(o => `<button type="button" data-weather="${o.id}">${o.name}</button>`).join('');
    if (this.genderEl) {
      this.genderEl.innerHTML = `
        <button type="button" data-gender="male">男生（10套）</button>
        <button type="button" data-gender="female">女生（10套）</button>
      `;
    }
    this._renderOutfits();
    this.activityEl.innerHTML = ACTIVITY_PRESETS.map(o => `<button type="button" data-activity="${o.id}" title="${o.description}">${o.name}</button>`).join('');
    this.qualityEl.innerHTML = QUALITY_PRESETS.map(o => `<button type="button" data-quality="${o.id}">${o.name}</button>`).join('');
    this.themeEl.innerHTML = UI_THEMES.map(o => `<button type="button" data-theme="${o.id}">${o.name}</button>`).join('');
    if (this.versionBadge) this.versionBadge.textContent = `v${APP_VERSION}`;
    if (this.changelogList) renderChangelogInto(this.changelogList, CHANGELOG_ENTRIES);
  }

  _renderOutfits() {
    const g = this.state.gender === 'female' ? 'female' : 'male';
    const list = OUTFIT_PRESETS.filter(o => o.gender === g);
    this.outfitEl.innerHTML = list.map(o => `
      <button type="button" class="outfit-option ${o.id === this.state.outfit ? 'is-active' : ''}" data-outfit="${o.id}">
        <span class="outfit-swatch" style="background:${o.swatch}"></span>
        <span><strong>${o.name}</strong><small>${o.desc}</small></span>
      </button>
    `).join('');
  }

  _bind() {
    this.root.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => this.close()));
    this.root.addEventListener('click', e => { if (e.target === this.root) this.close(); });
    this.timeEl.addEventListener('click', e => {
      const b = e.target.closest('[data-time]'); if (!b) return;
      this.state.time = b.dataset.time; this._render(); this.callbacks.onTime?.(this.state.time);
    });
    this.weatherEl.addEventListener('click', e => {
      const b = e.target.closest('[data-weather]'); if (!b) return;
      this.state.weather = b.dataset.weather; this._render(); this.callbacks.onWeather?.(this.state.weather);
    });
    this.genderEl?.addEventListener('click', e => {
      const b = e.target.closest('[data-gender]'); if (!b) return;
      const nextGender = b.dataset.gender === 'female' ? 'female' : 'male';
      if (this.state.gender === nextGender) return;
      this.state.gender = nextGender;
      const firstOutfit = OUTFIT_PRESETS.find(o => o.gender === nextGender);
      if (firstOutfit) {
        this.state.outfit = firstOutfit.id;
        this.callbacks.onGender?.(nextGender, firstOutfit.id);
      }
      this._render();
    });
    this.outfitEl.addEventListener('click', e => {
      const b = e.target.closest('[data-outfit]'); if (!b) return;
      this.state.outfit = b.dataset.outfit; this._render(); this.callbacks.onOutfit?.(this.state.outfit);
    });
    this.guideBtn?.addEventListener('click', () => {
      this.close();
      this.callbacks.onOpenGuide?.();
    });
    this.copyQqBtn?.addEventListener('click', async () => {
      const qq = this.copyQqBtn.dataset.copyQq || '1512496086';
      const ok = await copyTextSafely(qq);
      this.callbacks.onCopyNotice?.(ok ? `已复制 QQ：${qq}` : `请手动复制 QQ：${qq}`);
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
    this.clockSlider.addEventListener('input', () => {
      const mins = Number(this.clockSlider.value);
      this.state.clockMinutes = mins;
      this.clockReadout.textContent = formatMinutes(mins);
      this.callbacks.onClockChange?.(mins);
    });
    this.clockSyncBtn.addEventListener('click', () => {
      this.callbacks.onClockSyncReal?.();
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
    this.weatherEl.querySelectorAll('[data-weather]').forEach(b => b.classList.toggle('is-active', b.dataset.weather === this.state.weather));
    this.genderEl?.querySelectorAll('[data-gender]').forEach(b => b.classList.toggle('is-active', b.dataset.gender === this.state.gender));
    this._renderOutfits();
    this.outfitEl.querySelectorAll('[data-outfit]').forEach(b => b.classList.toggle('is-active', b.dataset.outfit === this.state.outfit));
    this.activityEl.querySelectorAll('[data-activity]').forEach(b => b.classList.toggle('is-active', b.dataset.activity === this.state.activity));
    this.qualityEl.querySelectorAll('[data-quality]').forEach(b => b.classList.toggle('is-active', b.dataset.quality === this.state.quality));
    this.themeEl.querySelectorAll('[data-theme]').forEach(b => b.classList.toggle('is-active', b.dataset.theme === this.state.theme));
    this.clockSlider.value = String(Math.floor(this.state.clockMinutes ?? 540));
    this.clockReadout.textContent = formatMinutes(this.state.clockMinutes ?? 540);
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
