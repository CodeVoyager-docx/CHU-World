/** `/` 或 Ctrl+K 校园目录搜索：建筑、宿舍、食堂档口、1951 商铺与 7MA 站点。 */
import { escapeHtml } from './mapDrawing.js';

const DEFAULT_SITE_KEYS = ['LIB', 'WMA', 'D01', 'FOOD1', 'FOOD3', 'B1202005649', 'TECH1', 'WEST'];

function iconFor(item) {
  if (item.type === 'station') return '7';
  if (item.type === 'stall') return '餐';
  if (item.type === 'shop') return '铺';
  if (item.type === 'view') return '室';
  const g = item.site?.group;
  if (g === '地标') return '★';
  if (g === '教学楼') return '教';
  if (g === '学生公寓') return '宿';
  if (g === '生活服务') return '食';
  if (g === '商业街') return '商';
  if (g === '运动空间') return '动';
  return '楼';
}

export class DirectoryModal {
  constructor({ index, callbacks = {} }) {
    this.index = index;
    this.callbacks = callbacks;
    this.root = document.getElementById('directory-modal');
    this.input = document.getElementById('directory-input');
    this.resultsEl = document.getElementById('directory-results');
    this.detailEl = document.getElementById('directory-detail');
    this.isOpen = false;
    this.query = '';
    this.items = [];
    this.selectedIndex = -1;
    this.canTeleport = true;
    this.stations = index.getMapModel().stations;
    this._emptyDetail = this.detailEl.innerHTML;
    this._bind();
  }

  setStations(stations) {
    this.stations = stations;
    if (this.isOpen) this._renderResults();
  }

  setCanTeleport(allowed) {
    this.canTeleport = Boolean(allowed);
    if (this.isOpen && this.selectedIndex >= 0) this._renderDetail(this.items[this.selectedIndex]);
  }

  _bind() {
    this.root.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => this.close()));
    this.root.addEventListener('click', e => { if (e.target === this.root) this.close(); });
    this.input.addEventListener('input', () => {
      this.query = this.input.value.trim();
      this.selectedIndex = -1;
      this._renderResults();
      this._renderDetail(null);
    });
    // P2-22：将键盘导航挂在 this.root 上，避免点击结果行后失去箭头/Enter/Esc 键盘控制
    this.root.addEventListener('keydown', e => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); this._moveSelection(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); this._moveSelection(-1); }
      else if (e.key === 'Enter') {
        if (e.target instanceof Element && e.target.closest('[data-dir-action], [data-close]')) return;
        e.preventDefault();
        if (this.selectedIndex >= 0) this._activateDefault();
        else if (this.items.length) { this._selectItem(0); }
      }
    });
    this.resultsEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-result-index]');
      if (btn) this._selectItem(Number(btn.dataset.resultIndex));
    });
    this.detailEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-dir-action]');
      if (!btn || btn.disabled) return;
      const item = this.items[this.selectedIndex];
      if (!item) return;
      this._runAction(btn.dataset.dirAction, item);
    });
  }

  open(options = {}) {
    this.isOpen = true;
    this.root.hidden = false;
    this.query = options.query ?? '';
    this.input.value = this.query;
    this.selectedIndex = -1;
    this._renderResults();
    this._renderDetail(null);
    if (options.autoFocus !== false) setTimeout(() => { this.input.focus(); this.input.select(); }, 35);
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.hidden = true;
    this.input.blur();
    this.callbacks.onClose?.();
  }

  _buildItems() {
    const q = this.query.trim();
    if (q) {
      const nq = q.toLowerCase();
      const siteResults = this.index.search(q, 34);
      const stationResults = this.stations
        .filter(st => `${st.name} ${st.short} 7ma 单车 共享单车 小蓝车`.toLowerCase().includes(nq))
        .map(st => ({ type: 'station', station: st, name: st.name, subtitle: `${st.bikes ?? 2} 辆实体 7MA · 点击定位或传送` }));
      return [...siteResults, ...stationResults].slice(0, 40);
    }
    const featured = DEFAULT_SITE_KEYS
      .map(key => this.index.searchItems.find(i => i.key === key && i.type === 'site'))
      .filter(Boolean);
    return [
      ...featured,
      ...this.stations.map(st => ({ type: 'station', station: st, name: st.name, subtitle: `7MA 校园站 · ${st.short}` })),
    ];
  }

  _renderResults() {
    this.items = this._buildItems();
    if (!this.items.length) {
      this.resultsEl.innerHTML = `
        <div class="detail-empty">
          <div class="empty-icon">∅</div>
          <h3>没有找到“${escapeHtml(this.query)}”</h3>
          <p>可以尝试“图书馆”“明远”“宿舍”“食堂”“肯德基”“长安夜市”或“7MA”。</p>
        </div>`;
      return;
    }
    this.resultsEl.innerHTML = this.items.map((item, i) => {
      const selected = i === this.selectedIndex;
      const typeLabel = item.type === 'station' ? '7MA' : (item.typeLabel ?? '校园点位');
      const subtitle = item.subtitle ?? item.site?.group ?? '';
      return `
        <button class="directory-result ${selected ? 'is-selected' : ''}" data-result-index="${i}" role="option" aria-selected="${selected}" type="button">
          <span class="result-icon">${iconFor(item)}</span>
          <span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(subtitle)}</small></span>
          <span class="result-type">${escapeHtml(typeLabel)}</span>
        </button>`;
    }).join('');
  }

  _moveSelection(delta) {
    if (!this.items.length) return;
    const next = Math.max(0, Math.min(this.items.length - 1, (this.selectedIndex < 0 ? (delta > 0 ? -1 : 0) : this.selectedIndex) + delta));
    this._selectItem(next, true);
  }

  _selectItem(index, scroll = false) {
    if (index < 0 || index >= this.items.length) return;
    const prevIdx = this.selectedIndex;
    this.selectedIndex = index;
    // P2-22：原地切换 .is-selected 与 aria-selected，严禁整表重绘导致 DOM 重建失焦
    const nodes = this.resultsEl.querySelectorAll('[data-result-index]');
    if (nodes.length === this.items.length) {
      if (prevIdx >= 0 && nodes[prevIdx]) {
        nodes[prevIdx].classList.remove('is-selected');
        nodes[prevIdx].setAttribute('aria-selected', 'false');
      }
      if (nodes[index]) {
        nodes[index].classList.add('is-selected');
        nodes[index].setAttribute('aria-selected', 'true');
        if (scroll) nodes[index].scrollIntoView({ block: 'nearest' });
      }
    } else {
      this._renderResults();
      if (scroll) this.resultsEl.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
    }
    this._renderDetail(this.items[index]);
  }

  _renderDetail(item) {
    if (!item) {
      this.detailEl.innerHTML = this._emptyDetail;
      return;
    }
    const disAttr = this.canTeleport ? '' : ' disabled';
    const disCls = this.canTeleport ? '' : ' is-disabled';
    if (item.type === 'station') {
      const st = item.station;
      this.detailEl.innerHTML = `
        <div class="detail-card">
          <span class="side-eyebrow">7MA · 共享单车停放点</span>
          <h3>${escapeHtml(st.name)}</h3>
          <p>此处有 ${st.bikes ?? 2} 辆实体 7MA 小蓝车，带地标指示牌。靠近车辆按 <kbd>F</kbd> 扫码解锁；也可以直接传送到站点。</p>
          <div class="map-side-tags"><span class="side-tag">7MA 小蓝车</span><span class="side-tag">扫码解锁</span><span class="side-tag">可再次骑走</span></div>
          <div class="detail-actions">
            <button class="primary-button${disCls}" data-dir-action="teleport-station" type="button"${disAttr}>${this.canTeleport ? '传送至停放点' : '下车后可传送'}</button>
          </div>
        </div>`;
      return;
    }
    if (item.type === 'landmark') {
      this.detailEl.innerHTML = `<div class="detail-card">
        <span class="side-eyebrow">${escapeHtml(item.typeLabel)}</span><h3>${escapeHtml(item.name)}</h3>
        <div class="detail-actions">
          <button class="primary-button${disCls}" data-dir-action="teleport-site" type="button"${disAttr}>
            ${this.canTeleport ? escapeHtml(item.actionLabel ?? '传送到雕塑正面') : '下车后可传送'}
          </button>
        </div></div>`;
      return;
    }
    if (item.type === 'site') {
      const site = item.site;
      const access = this.index.getIndoorAccess(site.id);
      this.detailEl.innerHTML = `
        <div class="detail-card">
          <span class="side-eyebrow">${escapeHtml(site.group || '校园点位')} · ${escapeHtml(site.id)}</span>
          <h3>${escapeHtml(site.name)}</h3>
          <p>${escapeHtml(site.note || '依据校园 GeoJSON 与三维建模索引定位。')}</p>
          <div class="map-side-tags">
            ${site.floors ? `<span class="side-tag">${site.floors} 层</span>` : ''}
            ${site.roomType ? `<span class="side-tag">${escapeHtml(site.roomType)}</span>` : ''}
            ${access ? `<span class="side-tag">可进入室内</span>` : ''}
          </div>
          <div class="detail-actions">
            <button class="primary-button${disCls}" data-dir-action="teleport-site" type="button"${disAttr}>${this.canTeleport ? '传送至此' : '下车后可传送'}</button>
            ${access ? `<button class="secondary-button${disCls}" data-dir-action="indoor" type="button"${disAttr}>${this.canTeleport ? '进入楼内' : '下车后可进楼'}</button>` : ''}
            <button class="secondary-button" data-dir-action="map" type="button">在大地图查看</button>
          </div>
        </div>`;
      return;
    }
    // 档口 / 店铺 / 室内视点（P2-04 & P2-22：补齐 canTeleport 禁用态与原生 disabled）
    const site = item.site;
    const canEnter = Boolean(site && this.index.getIndoorAccess(site.id));
    this.detailEl.innerHTML = `
      <div class="detail-card">
        <span class="side-eyebrow">${escapeHtml(item.typeLabel || '室内点位')} · ${escapeHtml(site?.name || '')}</span>
        <h3>${escapeHtml(item.name)}</h3>
        <p>${escapeHtml(item.subtitle || '')}。${canEnter ? '可传送到所属建筑，并直接进入该室内视点。' : '可传送到所属建筑外侧查看。'}</p>
        <div class="map-side-tags"><span class="side-tag">${escapeHtml(item.typeLabel || '点位')}</span>${canEnter ? '<span class="side-tag">三维内景</span>' : ''}</div>
        <div class="detail-actions">
          ${site ? `<button class="primary-button${disCls}" data-dir-action="teleport-site" type="button"${disAttr}>${this.canTeleport ? '传送至楼外' : '下车后可传送'}</button>` : ''}
          ${canEnter ? `<button class="secondary-button${disCls}" data-dir-action="indoor-stop" type="button"${disAttr}>${this.canTeleport ? '进入该室内点位' : '下车后可进楼'}</button>` : ''}
          ${site ? '<button class="secondary-button" data-dir-action="map" type="button">在大地图查看</button>' : ''}
        </div>
      </div>`;
  }

  _activateDefault() {
    const item = this.items[this.selectedIndex];
    if (!item) return;
    if (item.type === 'station') this._runAction('teleport-station', item);
    else if (item.type === 'site') this._runAction('teleport-site', item);
    else if (item.site && this.index.getIndoorAccess(item.site.id)) this._runAction('indoor-stop', item);
    else this._runAction('teleport-site', item);
  }

  _runAction(action, item) {
    if (action === 'teleport-station') {
      const st = item.station;
      if (this.canTeleport) this.close();
      this.callbacks.onTeleport?.({ x: st.x ?? st.safeX, y: st.y ?? st.safeY, label: `${st.name} 7MA 停放点`, station: true });
      return;
    }
    const site = item.site;
    if (action === 'teleport-site' && item.type === 'landmark') {
      if (this.canTeleport) this.close();
      this.callbacks.onTeleport?.({ x: item.x, y: item.y, yaw: item.yaw, label: item.name });
    } else if (action === 'teleport-site' && site) {
      if (this.canTeleport) this.close();
      this.callbacks.onTeleport?.({ x: site.x, y: site.y, label: site.name, siteId: site.id });
    } else if (action === 'indoor' && site) {
      const ok = this.callbacks.onEnterIndoor?.(site.id, null, { source: 'ui' });
      if (ok !== false) this.close();
    } else if (action === 'indoor-stop') {
      const buildingKey = item.buildingKey ?? item.site?.id;
      if (!buildingKey || !this.index.getIndoorAccess(buildingKey)) return;
      const ok = this.callbacks.onEnterIndoor?.(buildingKey, {
        stopName: item.stop?.name ?? item.name,
        level: item.stop?.level,
        eye: item.stop?.eye,
        target: item.stop?.target,
        focus: item.stop?.focus,
      }, { source: 'ui' });
      if (ok !== false) this.close();
    } else if (action === 'map' && site) {
      this.close();
      this.callbacks.onOpenMap?.(site.id);
    }
  }
}
