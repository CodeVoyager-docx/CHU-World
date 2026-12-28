/** 全屏交互大地图：8 类筛选、缩放/拖拽、搜索、建筑卡片、光柱传送与进入室内入口。 */
import { MAP_FILTERS } from '../world/constants.js';
import {
  MapViewport, clamp, drawCampusMap, escapeHtml, hitTestSite, renderSiteCard,
} from './mapDrawing.js';

export class FullMapModal {
  constructor({ index, callbacks = {} }) {
    this.index = index;
    this.model = index.getMapModel();
    this.callbacks = callbacks;
    this.root = document.getElementById('fullmap-modal');
    this.canvas = document.getElementById('fullmap-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.filtersEl = document.getElementById('map-filters');
    this.searchInput = document.getElementById('map-search-input');
    this.searchResultsEl = document.getElementById('map-search-results');
    this.sideCard = document.getElementById('map-side-card');
    this.viewport = new MapViewport(this.model.bounds);
    this.filter = 'all';
    this.query = '';
    this.selectedSite = null;
    this.selectedSearchItem = null;
    this.selectedStation = null;
    this.hoverSite = null;
    this.stations = this.model.stations;
    this.shuttles = [];
    this.shuttleLoop = null;
    this.showShuttleRoute = false;
    this.canTeleport = true;
    this.baseCache = null;
    this.lastOpenMs = 0;
    this.isOpen = false;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.drag = null;
    this._bind();
    this._defaultSide = this.sideCard.innerHTML;
    this._resizeObserver = new ResizeObserver(() => {
      if (this.isOpen) {
        this._resize(true);
        this._render();
      }
    });
    this._resizeObserver.observe(this.canvas.parentElement);
  }

  setStations(stations) {
    this.stations = stations;
    if (this.isOpen) this._render();
  }

  setBaseCache(cache) {
    this.baseCache = cache;
    if (this.model) this.model._baseCache = cache;
  }

  setShuttles(shuttles) {
    this.shuttles = shuttles ?? [];
    if (this.isOpen) this._render();
  }

  setShuttleLoop(loop) {
    this.shuttleLoop = loop ?? null;
    if (this.isOpen) this._render();
  }

  setCanTeleport(allowed) {
    if (this.canTeleport === Boolean(allowed)) return;
    this.canTeleport = Boolean(allowed);
    if (this.isOpen) this._renderSide();
  }

  setPlayer(player) {
    this.player = player ? { x: player.x, y: player.y, yaw: player.yaw ?? 0, heading: player.heading ?? player.yaw ?? 0 } : null;
    if (this.isOpen) this._render();
  }

  _bind() {
    this.root.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => this.close()));
    this.root.addEventListener('click', e => {
      if (e.target === this.root) { this.close(); return; }
      const action = e.target.closest('[data-map-action]');
      if (action && !action.disabled) this._handleSideAction(action.dataset.mapAction, action.dataset.key);
      const stationBtn = e.target.closest('[data-station-teleport]');
      if (stationBtn && !stationBtn.disabled) {
        const st = this.stations.find(s => s.id === stationBtn.dataset.stationTeleport);
        if (st) {
          if (!this.canTeleport) {
            this.callbacks.onTeleport?.({ x: st.x ?? st.safeX, y: st.y ?? st.safeY, label: `${st.name} 7MA 停放点`, station: true });
            return;
          }
          this.close();
          this.callbacks.onTeleport?.({ x: st.x ?? st.safeX, y: st.y ?? st.safeY, label: `${st.name} 7MA 停放点`, station: true });
        }
      }
      const shuttleStopBtn = e.target.closest('[data-shuttle-stop]');
      if (shuttleStopBtn) {
        const stopIdx = Number(shuttleStopBtn.dataset.shuttleStop);
        const st = this.shuttleLoop?.stops?.[stopIdx];
        if (st) {
          this._centerOn(st.x, st.y, 2.0);
        }
      }
      const shuttleTpBtn = e.target.closest('[data-shuttle-tp]');
      if (shuttleTpBtn && !shuttleTpBtn.disabled) {
        const stopIdx = Number(shuttleTpBtn.dataset.shuttleTp);
        const st = this.shuttleLoop?.stops?.[stopIdx];
        if (st) {
          if (this.canTeleport) this.close();
          this.callbacks.onTeleport?.({ x: st.x, y: st.y, label: `小白站 · ${st.name}` });
        }
      }
    });

    this.canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const p = this._eventPoint(e);
      this.drag = { pointerId: e.pointerId, startX: p.x, startY: p.y, lastX: p.x, lastY: p.y, moved: false };
      this.canvas.setPointerCapture?.(e.pointerId);
      this.canvas.classList.add('is-dragging');
      e.preventDefault();
    });
    this.canvas.addEventListener('pointermove', e => {
      const p = this._eventPoint(e);
      if (this.drag && this.drag.pointerId === e.pointerId) {
        const total = Math.hypot(p.x - this.drag.startX, p.y - this.drag.startY);
        if (total >= 4) this.drag.moved = true;
        if (this.drag.moved) {
          const dx = p.x - this.drag.lastX, dy = p.y - this.drag.lastY;
          this.viewport.panBy(dx, dy);
          this._render();
        }
        this.drag.lastX = p.x;
        this.drag.lastY = p.y;
        return;
      }
      const world = this.viewport.toWorld(p.x, p.y, this.width, this.height);
      const site = hitTestSite(this.model, world.x, world.y, Math.max(2, 4 / this.viewport.scale));
      if (site !== this.hoverSite) {
        this.hoverSite = site;
        this._render();
      }
      this.canvas.style.cursor = site ? 'pointer' : 'grab';
    });
    const endDrag = e => {
      if (!this.drag || this.drag.pointerId !== e.pointerId) return;
      const d = this.drag;
      this.drag = null;
      this.canvas.classList.remove('is-dragging');
      this.canvas.releasePointerCapture?.(e.pointerId);
      if (!d.moved) this._handleCanvasClick(d.startX, d.startY);
      if (!this.hoverSite) this.canvas.style.cursor = 'grab';
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
    this.canvas.addEventListener('pointerleave', () => {
      if (this.drag) return;
      if (this.hoverSite) { this.hoverSite = null; this._render(); }
    });
    this.canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const p = this._eventPoint(e);
      this.viewport.zoomAt(p.x, p.y, Math.exp(-clamp(e.deltaY, -500, 500) * 0.0012), this.width, this.height);
      this._render();
    }, { passive: false });

    document.getElementById('map-zoom-in').addEventListener('click', () => { this.viewport.zoomAt(this.width / 2, this.height / 2, 1.35, this.width, this.height); this._render(); });
    document.getElementById('map-zoom-out').addEventListener('click', () => { this.viewport.zoomAt(this.width / 2, this.height / 2, 0.74, this.width, this.height); this._render(); });
    document.getElementById('map-fit').addEventListener('click', () => { this.viewport.fit(this.width, this.height, 36); this._render(); });
    document.getElementById('map-toggle-shuttle')?.addEventListener('change', e => {
      this.showShuttleRoute = Boolean(e.target.checked);
      this._render();
    });

    this.searchInput.addEventListener('input', () => {
      this.query = this.searchInput.value.trim();
      this._renderSearchResults();
    });
    this.searchInput.addEventListener('focus', () => this._renderSearchResults());
    this.searchInput.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        // P2-07：搜索框展开结果下拉时按 Esc 先收下拉并失焦，不冒泡直接关闭大地图
        if (!this.searchResultsEl.hidden) {
          e.preventDefault();
          e.stopPropagation();
          this.searchResultsEl.hidden = true;
          this.searchInput.blur();
          return;
        }
      }
      if (e.isComposing || !['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      if (this.searchResultsEl.hidden) this._renderSearchResults();
      const rows = this.searchResultsEl.querySelectorAll('button');
      if (!rows.length) return;
      if (e.key === 'Enter') {
        this._selectSearchResult(Math.max(0, this.highlight));
        return;
      }
      rows[this.highlight]?.classList.remove('is-selected');
      const step = e.key === 'ArrowDown' ? 1 : -1;
      this.highlight = ((this.highlight < 0 && step < 0 ? 0 : this.highlight) + step + rows.length) % rows.length;
      rows[this.highlight].classList.add('is-selected');
      rows[this.highlight].scrollIntoView({ block: 'nearest' });
    });
    this.searchResultsEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-map-search]');
      if (btn) this._selectSearchResult(Number(btn.dataset.mapSearch));
    });
    this.root.addEventListener('pointerdown', e => {
      if (!this.searchResultsEl.contains(e.target) && e.target !== this.searchInput) this.searchResultsEl.hidden = true;
    });
  }

  _eventPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: clamp(event.clientX - rect.left, 0, rect.width),
      y: clamp(event.clientY - rect.top, 0, rect.height),
    };
  }

  open(options = {}) {
    const t0 = performance.now();
    this.isOpen = true;
    this.root.hidden = false;
    this._resize(true);
    this.viewport.fit(Math.max(2, this.width || 800), Math.max(2, this.height || 600), 36);
    this._renderFilters();
    if (options.query != null) {
      this.searchInput.value = options.query;
      this.query = String(options.query).trim();
      this._renderSearchResults();
    } else {
      this.searchInput.value = '';
      this.query = '';
      this.searchResultsEl.hidden = true;
    }
    this._renderSide();
    this._render();
    this.lastOpenMs = Math.round((performance.now() - t0) * 10) / 10;
    if (options.focusSearch) this.searchInput.focus();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.hidden = true;
    this.searchResultsEl.hidden = true;
    this.drag = null;
    this.canvas.classList.remove('is-dragging');
    this.callbacks.onClose?.();
  }

  _resize(force = false) {
    if (!this.isOpen) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width));
    const h = Math.max(2, Math.floor(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!force && w === this.width && h === this.height && dpr === this.dpr) return;
    const first = this.width === 0 || this.height === 0;
    const oldFit = this.width > 0 && Math.abs(this.viewport.scale - this.viewport.baseScale) < 0.001;
    this.width = w; this.height = h; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (first || oldFit || !this.viewport.scale) this.viewport.fit(w, h, 36);
  }

  _renderFilters() {
    const counts = new Map();
    for (const f of MAP_FILTERS) {
      if (f.id === 'all') counts.set(f.id, this.index.sites.length);
      else if (f.id === 'shuttle') counts.set(f.id, this.shuttleLoop?.stops?.length ?? 8);
      else if (f.id === 'bikes') counts.set(f.id, this.stations.length);
      else counts.set(f.id, this.index.getSitesForFilter(f.id).length);
    }
    this.filtersEl.innerHTML = MAP_FILTERS.map(f => `
      <button class="filter-chip ${this.filter === f.id ? 'is-active' : ''}" data-filter="${f.id}" role="tab" aria-selected="${this.filter === f.id}" type="button">
        ${escapeHtml(f.label)} <span class="count-badge">${counts.get(f.id)}</span>
      </button>
    `).join('');
    this.filtersEl.querySelectorAll('[data-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.filter = btn.dataset.filter;
        if (this.filter === 'shuttle') {
          this.showShuttleRoute = true;
          const cb = document.getElementById('map-toggle-shuttle');
          if (cb) cb.checked = true;
        }
        if (this.filter !== 'bikes' && this.selectedStation) { this.selectedStation = null; }
        this.selectedSite = null;
        this.selectedSearchItem = null;
        this._renderFilters();
        this._renderSide();
        if (this.filter !== 'all' && this.filter !== 'shuttle') {
          const sites = this.index.getSitesForFilter(this.filter);
          if (sites.length) {
            const b = this.model.bounds;
            this.viewport.cx = sites.reduce((s, x) => s + x.x, 0) / sites.length;
            this.viewport.cy = sites.reduce((s, x) => s + x.y, 0) / sites.length;
            this.viewport.scale = clamp(this.viewport.baseScale * 1.35, this.viewport.baseScale, this.viewport.baseScale * 3);
          }
        } else {
          this.viewport.fit(this.width, this.height, 36);
        }
        this._render();
      });
    });
  }

  _activeSiteIds() {
    if (this.filter === 'bikes' || this.filter === 'shuttle') return [];
    if (this.filter === 'all') return null;
    return this.index.getSitesForFilter(this.filter).map(s => s.id);
  }

  _render() {
    if (!this.isOpen || !this.width || !this.height) return;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // P2-28：统一复选框与路线显隐单一数据源（取消勾选立即隐藏，点击通勤车筛选自动勾选）
    const showShuttle = Boolean(this.showShuttleRoute);
    const cb = document.getElementById('map-toggle-shuttle');
    if (cb && cb.checked !== showShuttle) cb.checked = showShuttle;
    drawCampusMap(ctx, this.width, this.height, this.viewport, this.model, {
      activeSiteIds: this._activeSiteIds(),
      selectedId: this.selectedSite?.id ?? null,
      hoverId: this.hoverSite?.id ?? null,
      stations: this.stations,
      shuttles: this.shuttles,
      shuttleLoop: this.shuttleLoop,
      showShuttleRoute: showShuttle,
      highlightShuttleRoute: this.filter === 'shuttle' || showShuttle,
      baseCache: this.baseCache,
      player: this.player ?? null,
      activeStationId: this.selectedStation?.id ?? null,
      showStations: this.filter !== 'shuttle',
      labels: this.filter !== 'bikes' && this.filter !== 'shuttle',
      grid: true,
      background: '#e8e5dc',
    });
  }

  _renderSide() {
    if (this.filter === 'shuttle' && !this.selectedSite && !this.selectedStation) {
      const stops = this.shuttleLoop?.stops ?? [];
      const rows = stops.map((st, i) => `
        <div class="shuttle-stop-row">
          <button type="button" class="shuttle-stop-name" data-shuttle-stop="${i}">
            <span class="stop-num">${i + 1}</span>
            <span>${escapeHtml(st.name)}</span>
          </button>
          <button type="button" class="shuttle-stop-tp ${this.canTeleport ? '' : 'is-disabled'}" data-shuttle-tp="${i}"${this.canTeleport ? '' : ' disabled'}>${this.canTeleport ? '传送' : '需下车'}</button>
        </div>
      `).join('');
      this.sideCard.innerHTML = `
        <span class="side-eyebrow">蓝色虚线外环 · 07:30–21:00 运营</span>
        <h3>小白通勤车路线</h3>
        <p>逆时针环校 8 大固定站台（21:00 末班发车跑完回库）。点击地图站标可定位，靠近小白按 <kbd>F</kbd> 免费乘车。</p>
        <div class="shuttle-stop-list">${rows}</div>
      `;
      return;
    }
    if (this.selectedSearchItem) {
      const { site, name, subtitle, typeLabel } = this.selectedSearchItem;
      const disabled = this.canTeleport ? '' : ' disabled';
      const button = (action, label, style) =>
        `<button type="button" class="${style}-button" data-map-action="${action}" data-key="${escapeHtml(site.id)}"${disabled}>${label}</button>`;
      this.sideCard.innerHTML = `
        <span class="side-eyebrow">${escapeHtml(typeLabel)}</span>
        <h3>${escapeHtml(name)}</h3>
        <p>${escapeHtml(subtitle || site.name)}</p>
        <div class="map-side-actions">
          ${button('teleport', this.canTeleport ? '传送至楼外' : '下车后可传送', 'secondary')}
          ${this.index.getIndoorAccess(site.id)
            ? button('indoor-stop', this.canTeleport ? '进入该室内点位' : '下车后可进楼', 'primary') : ''}
        </div>`;
      return;
    }
    if (this.selectedSite) {
      const site = this.selectedSite;
      this.sideCard.innerHTML = renderSiteCard(site, {
        indoor: Boolean(this.index.getIndoorAccess(site.id)),
        canTeleport: this.canTeleport,
        locate: true,
      });
      return;
    }
    if (this.selectedStation) {
      const st = this.selectedStation;
      this.sideCard.innerHTML = `
        <span class="side-eyebrow">7MA · 校园共享单车</span>
        <h3>${escapeHtml(st.name)}</h3>
        <p>蓝白 7MA 实体车队停放点，靠近任一车辆按 <kbd>F</kbd> 扫码解锁骑走；也可直接传送到停放点附近。</p>
        <div class="map-side-tags"><span class="side-tag">7MA 小蓝车</span><span class="side-tag">${st.bikes ?? 2} 辆实体车</span><span class="side-tag">光柱传送</span></div>
        <dl class="map-side-meta"><dt>坐标</dt><dd>${(st.x ?? st.safeX).toFixed(1)}, ${(st.y ?? st.safeY).toFixed(1)} m</dd><dt>站点</dt><dd>${escapeHtml(st.short || st.name)}</dd></dl>
        <div class="map-side-actions"><button class="primary-button ${this.canTeleport ? '' : 'is-disabled'}" data-station-teleport="${escapeHtml(st.id)}" type="button"${this.canTeleport ? '' : ' disabled'}>${this.canTeleport ? '传送至 7MA 站点' : '下车后可传送'}</button></div>
      `;
      return;
    }
    this.sideCard.innerHTML = this._defaultSide;
  }

  _handleSideAction(action, key) {
    const site = this.index.byId.get(key);
    if (!site || (!this.canTeleport && action !== 'locate')) return;
    if (action === 'teleport') {
      if (this.canTeleport) this.close();
      this.callbacks.onTeleport?.({ x: site.x, y: site.y, label: site.name, siteId: site.id });
    } else if (action === 'indoor' || action === 'indoor-stop') {
      const item = action === 'indoor-stop' ? this.selectedSearchItem : null;
      if (action === 'indoor-stop' && item?.site !== site) return;
      const stop = item ? { ...item.stop, stopName: item.stop?.name ?? item.name } : null;
      const ok = this.callbacks.onEnterIndoor?.(site.id, stop, { source: 'ui' });
      if (ok !== false) this.close();
    } else if (action === 'locate') {
      this._centerOn(site.x, site.y, 1.8);
    }
  }

  _centerOn(x, y, zoomMultiplier = 1.8) {
    this.viewport.cx = x;
    this.viewport.cy = y;
    this.viewport.scale = clamp(Math.max(this.viewport.scale, this.viewport.baseScale * zoomMultiplier), this.viewport.baseScale * 0.6, this.viewport.baseScale * 10);
    this._render();
  }

  selectSiteById(id, center = true) {
    const site = this.index.byId.get(id);
    if (!site) return false;
    this.selectedStation = null;
    this.selectedSearchItem = null;
    this.selectedSite = site;
    if (center) this._centerOn(site.x, site.y, 1.9);
    else this._render();
    this._renderSide();
    return true;
  }

  _selectSite(site, item = null) {
    this.selectedSearchItem = item;
    this.selectedSite = site;
    this.selectedStation = null;
    this._renderSide();
    this._render();
  }

  _selectStation(station) {
    this.selectedSite = null;
    this.selectedSearchItem = null;
    this.selectedStation = station;
    this._renderSide();
    this._render();
  }

  _handleCanvasClick(sx, sy) {
    const world = this.viewport.toWorld(sx, sy, this.width, this.height);
    // P2-28：通勤车路线可见时支持点击 8 个小白站圆标聚焦（屏幕距离 14px 内）
    if (this.showShuttleRoute && this.shuttleLoop?.stops?.length) {
      let bestStop = null;
      let bestStopDist = 14;
      for (let i = 0; i < this.shuttleLoop.stops.length; i++) {
        const st = this.shuttleLoop.stops[i];
        const [px, py] = this.viewport.toScreen(st.x, st.y, this.width, this.height);
        const d = Math.hypot(px - sx, py - sy);
        if (d < bestStopDist) {
          bestStopDist = d;
          bestStop = { stop: st, index: i };
        }
      }
      if (bestStop) {
        this.selectedSite = null;
        this.selectedSearchItem = null;
        this.selectedStation = null;
        this._centerOn(bestStop.stop.x, bestStop.stop.y, 2.0);
        this.sideCard.innerHTML = `
          <span class="side-eyebrow">小白通勤车站台 · 第 ${bestStop.index + 1} 站</span>
          <h3>${escapeHtml(bestStop.stop.name)}</h3>
          <p>逆时针校园环线固定停靠站（07:30–21:00 发车，每站停靠 8 秒）。靠近小白按 <kbd>F</kbd> 乘车。</p>
          <div class="map-side-actions"><button class="primary-button ${this.canTeleport ? '' : 'is-disabled'}" data-shuttle-tp="${bestStop.index}" type="button"${this.canTeleport ? '' : ' disabled'}>${this.canTeleport ? '传送至此站台' : '下车后可传送'}</button></div>
        `;
        return;
      }
    }

    const hitRadius = Math.max(2.4, 5 / this.viewport.scale);
    const site = hitTestSite(this.model, world.x, world.y, hitRadius);
    if (site) {
      this._selectSite(site);
      return;
    }
    // P2-28：仅在 7MA 站点可见（filter !== 'shuttle'）时检测 7MA 点击，消除隐藏 7MA 幽灵点击！
    if (this.filter !== 'shuttle') {
      let station = null, best = 12;
      for (const st of this.stations) {
        const [px, py] = this.viewport.toScreen(st.x ?? st.safeX, st.y ?? st.safeY, this.width, this.height);
        const d = Math.hypot(px - sx, py - sy);
        if (d < best) { best = d; station = st; }
      }
      if (station) {
        this._selectStation(station);
        return;
      }
    }
    if (this.canTeleport) this.close();
    this.callbacks.onTeleport?.({ x: world.x, y: world.y, label: '大地图选点' });
  }

  _renderSearchResults() {
    const q = this.query.trim().toLowerCase();
    this.highlight = -1;
    const stations = this.stations
      .filter(st => (st.name + ' ' + st.short + ' 7ma 共享单车 小蓝车 停放点 车棚').toLowerCase().includes(q))
      .map(st => ({ type: 'station', station: st, name: st.name, typeLabel: '7MA 停放点', subtitle: st.short }));
    const matches = this.index.search(q, 34);
    this._searchItems = [...matches, ...stations].slice(0, 40);
    if (!this._searchItems.length) {
      this.searchResultsEl.innerHTML = '<div class="map-search-result"><strong>没有匹配的校园点位</strong><small>试试“图书馆 / 食堂 / 宿舍 / 1951 / 7MA”</small></div>';
      this.searchResultsEl.hidden = false;
      return;
    }
    this.searchResultsEl.innerHTML = this._searchItems.map((r, i) => `
      <button class="map-search-result" type="button" data-map-search="${i}">
        <strong>${escapeHtml(r.name)}</strong>
        <small>${escapeHtml(r.typeLabel)} · ${escapeHtml(r.subtitle ?? '')}</small>
      </button>
    `).join('');
    this.searchResultsEl.hidden = false;
  }

  _selectSearchResult(index) {
    const row = this._searchItems?.[index];
    if (!row) return;
    this.searchResultsEl.hidden = true;
    this.searchInput.blur();
    if (this.filter !== 'all') {
      this.filter = 'all';
      this._renderFilters();
    }
    if (row.type === 'station') {
      this._centerOn(row.station.x ?? row.station.safeX, row.station.y ?? row.station.safeY, 2.1);
      this._selectStation(row.station);
      return;
    }
    if (row.type === 'landmark') {
      if (this.canTeleport) this.close();
      this.callbacks.onTeleport?.({ x: row.x, y: row.y, yaw: row.yaw, label: row.name });
      return;
    }
    if (row.site) {
      this._centerOn(row.site.x, row.site.y, 2);
      this._selectSite(row.site, row.type === 'site' ? null : row);
    }
  }

  getState() {
    return {
      open: this.isOpen,
      filter: this.filter,
      selected: this.selectedSite?.id ?? this.selectedStation?.id ?? null,
      query: this.query,
      zoom: this.viewport.baseScale ? this.viewport.scale / this.viewport.baseScale : 1,
    };
  }
}
