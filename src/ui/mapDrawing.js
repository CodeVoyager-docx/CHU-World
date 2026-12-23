/**
 * 2D 校园地图绘制 + MapBaseCache 离屏预渲染底图缓存（大地图秒开 <2ms，60fps 丝滑缩放悬停）。
 * 实时叠加：筛选建筑高亮、4 辆小白通勤车、7MA 站点、可进入建筑标记、防重叠标签与玩家 FOV。
 */
import { pointInPolygon } from '../physics/collision.js';

export function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export class MapViewport {
  constructor(bounds) {
    this.bounds = bounds;
    this.cx = (bounds.minX + bounds.maxX) / 2;
    this.cy = (bounds.minY + bounds.maxY) / 2;
    this.baseScale = 0.28;
    this.scale = 0.28;
  }

  fit(width, height, padding = 36) {
    const bw = Math.max(100, this.bounds.maxX - this.bounds.minX);
    const bh = Math.max(100, this.bounds.maxY - this.bounds.minY);
    this.baseScale = Math.max(0.05, Math.min((width - padding * 2) / bw, (height - padding * 2) / bh));
    this.scale = this.baseScale;
    this.cx = (this.bounds.minX + this.bounds.maxX) / 2;
    this.cy = (this.bounds.minY + this.bounds.maxY) / 2;
    return this;
  }

  toScreen(x, y, width, height) {
    return [width / 2 + (x - this.cx) * this.scale, height / 2 - (y - this.cy) * this.scale];
  }

  toWorld(sx, sy, width, height) {
    return {
      x: this.cx + (sx - width / 2) / this.scale,
      y: this.cy - (sy - height / 2) / this.scale,
    };
  }

  zoomAt(sx, sy, factor, width, height) {
    const before = this.toWorld(sx, sy, width, height);
    this.scale = clamp(this.scale * factor, this.baseScale * 0.65, this.baseScale * 11);
    const after = this.toWorld(sx, sy, width, height);
    this.cx += before.x - after.x;
    this.cy += before.y - after.y;
    this.clampCenter();
  }

  panBy(dx, dy) {
    this.cx -= dx / this.scale;
    this.cy += dy / this.scale;
    this.clampCenter();
  }

  clampCenter() {
    const padX = (this.bounds.maxX - this.bounds.minX) * 0.35;
    const padY = (this.bounds.maxY - this.bounds.minY) * 0.45;
    this.cx = clamp(this.cx, this.bounds.minX - padX, this.bounds.maxX + padX);
    this.cy = clamp(this.cy, this.bounds.minY - padY, this.bounds.maxY + padY);
  }

  visibleBounds(width, height) {
    const a = this.toWorld(0, height, width, height);
    const b = this.toWorld(width, 0, width, height);
    return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y };
  }
}

function tracePolygon(ctx, polygon, project) {
  ctx.beginPath();
  for (const ring of polygon) {
    for (let i = 0; i < ring.length; i++) {
      const [sx, sy] = project(ring[i][0], ring[i][1]);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
  }
}

function traceLine(ctx, line, project) {
  ctx.beginPath();
  for (let i = 0; i < line.length; i++) {
    const [sx, sy] = project(line[i][0], line[i][1]);
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
}

function polyBounds(polygon) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of polygon) {
    for (const [x, y] of ring) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  return { minX, minY, maxX, maxY };
}

function intersects(a, b) {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY);
}

/** 离屏底图缓存：启动后一次性把 489 个 GeoJSON 绘制到高分辨率 offscreen canvas。 */
export function createMapBaseCache(model, targetWidth = 2048) {
  if (typeof document === 'undefined' || !model?.bounds) return null;
  const b = model.bounds;
  const pad = 120;
  const minX = b.minX - pad;
  const maxX = b.maxX + pad;
  const minY = b.minY - pad;
  const maxY = b.maxY + pad;
  const worldW = maxX - minX;
  const worldH = maxY - minY;
  const width = targetWidth;
  const height = Math.max(512, Math.round((worldH / worldW) * width));
  const scale = width / worldW;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const project = (x, y) => [(x - minX) * scale, (maxY - y) * scale];

  ctx.fillStyle = '#e8e5dc';
  ctx.fillRect(0, 0, width, height);

  // 绿地
  for (const poly of model.greenPolys ?? []) {
    tracePolygon(ctx, poly, project);
    ctx.fillStyle = '#ccdcbe';
    ctx.fill('evenodd');
  }
  // 水系
  for (const poly of model.waterPolys ?? []) {
    tracePolygon(ctx, poly, project);
    ctx.fillStyle = '#84c9df';
    ctx.fill('evenodd');
    ctx.strokeStyle = '#53a5c2';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  // 道路双层描绘
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const pass of [0, 1]) {
    for (const line of model.roadLines ?? []) {
      if (line.length < 2) continue;
      traceLine(ctx, line, project);
      if (pass === 0) {
        ctx.strokeStyle = 'rgba(132, 126, 115, 0.42)';
        ctx.lineWidth = 4.6;
      } else {
        ctx.strokeStyle = '#fcf9f1';
        ctx.lineWidth = 2.8;
      }
      ctx.stroke();
    }
  }
  // 全部静态建筑底图
  for (const poly of model.buildingPolys ?? []) {
    tracePolygon(ctx, poly, project);
    ctx.fillStyle = '#d9d0bd';
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(116, 102, 82, 0.36)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  // 校园电子围栏
  if (model.boundary) {
    traceLine(ctx, [...model.boundary, model.boundary[0]], project);
    ctx.strokeStyle = 'rgba(32, 96, 165, 0.72)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([12, 8]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  return { canvas, width, height, minX, maxX, minY, maxY, worldW, worldH, scale };
}

function drawLabel(ctx, text, x, y, style = {}) {
  ctx.save();
  ctx.font = style.font ?? '700 10.5px -apple-system, "PingFang SC", sans-serif';
  const tw = ctx.measureText(text)?.width ?? text.length * 9;
  const h = style.height ?? 19;
  const w = tw + 12;
  const rx = x - w / 2;
  const ry = y - h / 2;
  ctx.fillStyle = style.bg ?? 'rgba(255,255,255,.92)';
  ctx.strokeStyle = style.border ?? 'rgba(35,68,108,.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(rx, ry, w, h, h / 2);
  else ctx.rect(rx, ry, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = style.color ?? '#1e3450';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function shorten(text, max = 9) {
  const s = String(text ?? '').replace(/^长安大学/, '').replace(/学生公寓/, '公寓').replace(/教学楼/, '楼');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function drawStation(ctx, x, y, compact) {
  const r = compact ? 4.2 : 6.2;
  ctx.save();
  ctx.fillStyle = '#1484ff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = compact ? 1.4 : 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (!compact) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 7.5px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('7', x, y + 0.5);
  }
  ctx.restore();
}

function drawShuttleMarker(ctx, x, y, heading = 0, compact = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  const w = compact ? 6 : 9;
  const h = compact ? 10 : 15;
  ctx.fillStyle = '#0ea5e9';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, 3);
  else ctx.rect(-w / 2, -h / 2, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** 绘制小白通勤车 8 站真实路网闭合环线与方向箭头/编号站标。 */
export function drawShuttleRoute(ctx, project, loop, { highlight = false, compact = false, width = 1280, height = 720 } = {}) {
  const poly = loop?.polyline;
  if (!poly || poly.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 外描边
  ctx.beginPath();
  for (let i = 0; i < poly.length; i++) {
    const [sx, sy] = project(poly[i][0], poly[i][1]);
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.strokeStyle = highlight ? 'rgba(12, 74, 110, 0.72)' : 'rgba(14, 165, 233, 0.25)';
  ctx.lineWidth = compact ? 3.2 : (highlight ? 7.5 : 4.5);
  ctx.stroke();

  // 内层高亮主线
  ctx.strokeStyle = highlight ? '#0ea5e9' : 'rgba(14, 165, 233, 0.65)';
  ctx.lineWidth = compact ? 1.8 : (highlight ? 4.2 : 2.6);
  if (!highlight) ctx.setLineDash([7, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  // 行驶方向箭头（大地图非紧凑模式下均匀标注）
  if (!compact) {
    const step = Math.max(8, Math.floor(poly.length / 18));
    for (let i = step; i < poly.length - 1; i += step) {
      const a = poly[i - 1];
      const b = poly[i];
      const [ax, ay] = project(a[0], a[1]);
      const [bx, by] = project(b[0], b[1]);
      if (bx < -20 || by < -20 || bx > width + 20 || by > height + 20) continue;
      if (Math.hypot(bx - ax, by - ay) < 1.5) continue;
      const ang = Math.atan2(by - ay, bx - ax);
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(ang);
      ctx.fillStyle = highlight ? '#ffffff' : 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.moveTo(5, 0);
      ctx.lineTo(-3.5, -3.5);
      ctx.lineTo(-3.5, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // 8 大站点序号圆标与站名胶囊
  const stops = loop.stops ?? [];
  for (let i = 0; i < stops.length; i++) {
    const st = stops[i];
    const [sx, sy] = project(st.x, st.y);
    if (sx < -30 || sy < -30 || sx > width + 30 || sy > height + 30) continue;
    const r = compact ? 3.2 : (highlight ? 9.5 : 7);
    ctx.fillStyle = highlight ? '#0284c7' : '#0ea5e9';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = compact ? 1.2 : 2;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (!compact) {
      ctx.fillStyle = '#ffffff';
      ctx.font = highlight ? '800 10px Arial, sans-serif' : '700 8.5px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), sx, sy + 0.5);

      if (highlight) {
        drawLabel(ctx, `${i + 1}. ${st.short || st.name}`, sx, sy - 18, {
          font: '700 10px -apple-system, "PingFang SC", sans-serif',
          bg: 'rgba(255,255,255,0.94)',
          color: '#0c4a6e',
          border: 'rgba(2,132,199,0.45)',
          height: 18,
        });
      }
    }
  }
  ctx.restore();
}

function drawPlayer(ctx, x, y, yaw, compact, heading = null) {
  const radius = compact ? 26 : 40;
  // 视角扇形锥（随相机 yaw）
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(yaw - Math.PI / 2);
  const gradient = ctx.createRadialGradient(0, 0, 1, 0, 0, radius);
  gradient.addColorStop(0, 'rgba(38, 168, 255, .42)');
  gradient.addColorStop(0.7, 'rgba(38, 168, 255, .12)');
  gradient.addColorStop(1, 'rgba(38, 168, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, radius, -0.48, 0.48);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // GTA 风格「我的位置」白边蓝色导航箭头（尖端严格指向人物朝向 heading）
  const dir = Number.isFinite(heading) ? heading : yaw;
  const s = compact ? 1.0 : 1.32;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dir);
  ctx.beginPath();
  ctx.moveTo(0, -8.8 * s);
  ctx.lineTo(6.6 * s, 6.2 * s);
  ctx.lineTo(0, 3.0 * s);
  ctx.lineTo(-6.6 * s, 6.2 * s);
  ctx.closePath();
  ctx.fillStyle = '#1d7bff';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = compact ? 1.9 : 2.3;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

export function drawCampusMap(ctx, width, height, camera, model, options = {}) {
  const compact = Boolean(options.compact);
  const project = (x, y) => camera.toScreen(x, y, width, height);
  const activeSet = options.activeSiteIds ? new Set(options.activeSiteIds) : null;
  const selectedId = options.selectedId ?? null;
  const hoverId = options.hoverId ?? null;
  const showStations = options.showStations ?? true;
  const stationData = options.stations ?? model.stations ?? [];
  const activeStation = options.activeStationId ?? null;
  const shuttles = options.shuttles ?? [];
  const baseCache = options.baseCache ?? model._baseCache ?? null;

  ctx.fillStyle = options.background ?? '#e8e5dc';
  ctx.fillRect(0, 0, width, height);

  // 优先走离屏底图缓存（瞬时 blit，省去重绘 489 个 GeoJSON）
  if (baseCache?.canvas) {
    const [tlx, tly] = project(baseCache.minX, baseCache.maxY);
    const [brx, bry] = project(baseCache.maxX, baseCache.minY);
    ctx.drawImage(baseCache.canvas, tlx, tly, brx - tlx, bry - tly);
  } else {
    // 单元测试 stub 兜底直接路径绘制
    for (const poly of model.greenPolys ?? []) {
      tracePolygon(ctx, poly, project);
      ctx.fillStyle = '#ccdcbe';
      ctx.fill('evenodd');
    }
    for (const poly of model.waterPolys ?? []) {
      tracePolygon(ctx, poly, project);
      ctx.fillStyle = '#84c9df';
      ctx.fill('evenodd');
    }
    for (const line of model.roadLines ?? []) {
      if (line.length < 2) continue;
      traceLine(ctx, line, project);
      ctx.strokeStyle = '#fcf9f1';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (const poly of model.buildingPolys ?? []) {
      tracePolygon(ctx, poly, project);
      ctx.fillStyle = '#d9d0bd';
      ctx.fill('evenodd');
    }
  }

  // 动态高亮：筛选 / 选中 / 悬停建筑
  const visible = camera.visibleBounds?.(width, height);
  for (const site of model.sites ?? []) {
    if (!site.polygon) continue;
    const isSelected = site.id === selectedId;
    const isHover = site.id === hoverId;
    const isFiltered = activeSet && activeSet.has(site.id);
    if (!isSelected && !isHover && !isFiltered) continue;
    if (visible && !intersects(polyBounds(site.polygon), visible)) continue;
    tracePolygon(ctx, site.polygon, project);
    ctx.fillStyle = isSelected ? 'rgba(31,125,255,.32)' : isHover ? 'rgba(255,155,40,.3)' : 'rgba(255,198,108,.75)';
    ctx.fill('evenodd');
    ctx.strokeStyle = isSelected ? '#1c7dff' : isHover ? '#ff9b28' : 'rgba(155,98,32,.6)';
    ctx.lineWidth = isSelected ? 2.6 : 1.5;
    ctx.stroke();
  }

  // 通勤车 8 站真实环线（小地图默认淡显，大地图按开关或「通勤车路线」筛选高亮）
  if (options.shuttleLoop && options.showShuttleRoute !== false) {
    drawShuttleRoute(ctx, project, options.shuttleLoop, {
      highlight: Boolean(options.highlightShuttleRoute),
      compact,
      width,
      height,
    });
  }

  // 实时小白通勤车图标
  for (const sh of shuttles) {
    if (!sh.operating) continue;
    const [sx, sy] = project(sh.x, sh.y);
    if (sx < -20 || sy < -20 || sx > width + 20 || sy > height + 20) continue;
    drawShuttleMarker(ctx, sx, sy, sh.heading ?? 0, compact);
  }

  const placedBoxes = [];
  const tryReserveBox = (x, y, text, font, h, padX = 12, force = false) => {
    ctx.save();
    ctx.font = font;
    const w = (ctx.measureText(text)?.width ?? text.length * 9) + padX;
    ctx.restore();
    const box = { x: x - w / 2 - 2, y: y - h / 2 - 2, w: w + 4, h: h + 4 };
    if (!force && placedBoxes.some(b => box.x < b.x + b.w && b.x < box.x + box.w && box.y < b.y + b.h && b.y < box.y + box.h)) {
      return false;
    }
    placedBoxes.push(box);
    return true;
  };

  // 7MA 站点
  const stationLabels = [];
  if (showStations) {
    for (const station of stationData) {
      const [sx, sy] = project(station.x ?? station.safeX, station.y ?? station.safeY);
      if (sx < -20 || sy < -20 || sx > width + 20 || sy > height + 20) continue;
      drawStation(ctx, sx, sy, compact);
      if (!compact && (options.labels || activeStation === station.id || camera.scale > 0.85)) {
        stationLabels.push({ station, sx, sy, active: activeStation === station.id });
      }
    }
  }

  // 标注避让
  const labelIds = new Set();
  if (options.labelSites) for (const site of options.labelSites) labelIds.add(site.id);
  else if (options.labels) {
    for (const site of model.sites ?? []) {
      if (activeSet && activeSet.has(site.id)) {
        const [sx, sy] = project(site.x, site.y);
        if (sx > 14 && sy > 14 && sx < width - 14 && sy < height - 14) labelIds.add(site.id);
      }
    }
  }
  if (selectedId) labelIds.add(selectedId);
  if (hoverId) labelIds.add(hoverId);

  const siteById = new Map((model.sites ?? []).map(s => [s.id, s]));
  const orderedIds = [...labelIds].sort((a, b) => (a === selectedId || a === hoverId ? 0 : 1) - (b === selectedId || b === hoverId ? 0 : 1));
  for (const id of orderedIds) {
    const site = siteById.get(id);
    if (!site) continue;
    const [sx, sy] = project(site.x, site.y);
    if (sx < -30 || sy < -30 || sx > width + 30 || sy > height + 30) continue;
    const selected = id === selectedId || id === hoverId;
    const label = shorten(site.name, compact ? 6 : 12);
    const font = compact ? '700 8.5px -apple-system, "PingFang SC", sans-serif' : '700 10px -apple-system, "PingFang SC", sans-serif';
    const lh = compact ? 14 : 19;
    const ly = sy + (compact ? 14 : 7);
    if (!tryReserveBox(sx, ly, label, font, lh, 12, selected)) continue;
    drawLabel(ctx, label, sx, ly, {
      font,
      bg: selected ? 'rgba(24,127,255,.96)' : 'rgba(255,255,255,.92)',
      color: selected ? '#fff' : '#243b57',
      border: 'rgba(33,74,118,.16)',
      height: lh,
    });
  }

  for (const { station, sx, sy, active } of stationLabels.sort((a, b) => Number(b.active) - Number(a.active))) {
    const label = station.short ?? station.name;
    const font = '700 9.5px -apple-system, "PingFang SC", sans-serif';
    const lh = 18;
    const ly = sy - 18;
    if (!tryReserveBox(sx, ly, label, font, lh, 12, active)) continue;
    drawLabel(ctx, label, sx, ly, {
      font,
      bg: active ? 'rgba(24,127,255,.96)' : 'rgba(255,255,255,.9)',
      color: active ? '#fff' : '#26547e',
      border: 'rgba(45,105,170,.18)',
      height: lh,
    });
  }

  if (options.player) {
    const [px, py] = project(options.player.x, options.player.y);
    if (px > -40 && py > -40 && px < width + 40 && py < height + 40) {
      drawPlayer(ctx, px, py, options.player.yaw ?? 0, compact, options.player.heading ?? null);
    }
  }
}

export function hitTestSite(model, x, y, toleranceMeters = 5) {
  let nearest = null, best = Infinity;
  for (const site of model.sites ?? []) {
    if (site.polygon && pointInPolygon(x, y, site.polygon)) return site;
    const d = Math.hypot(site.x - x, site.y - y);
    if (d < best) { best = d; nearest = site; }
  }
  return best <= toleranceMeters ? nearest : null;
}

export function renderSiteCard(site, options = {}) {
  const tags = [site.group, site.floors ? `${site.floors} 层` : null, site.roomType].filter(Boolean)
    .map(t => `<span class="side-tag">${escapeHtml(t)}</span>`).join('');
  const actionButtons = [];
  if (options.canTeleport !== false) {
    actionButtons.push(`<button class="primary-button" data-map-action="teleport" data-key="${escapeHtml(site.id)}" type="button">传送至正门</button>`);
  } else {
    actionButtons.push(`<button class="primary-button is-disabled" data-map-action="teleport" data-key="${escapeHtml(site.id)}" type="button" title="骑行/驾车期间不可传送，请先下车">下车后可传送</button>`);
  }
  if (options.indoor) {
    actionButtons.push(`<button class="secondary-button" data-map-action="indoor" data-key="${escapeHtml(site.id)}" type="button">进入楼内</button>`);
  }
  if (options.locate !== false) {
    actionButtons.push(`<button class="secondary-button" data-map-action="locate" data-key="${escapeHtml(site.id)}" type="button">定位</button>`);
  }
  return `
    <span class="side-eyebrow">${escapeHtml(site.group || '校园点位')} · ${escapeHtml(site.id)}</span>
    <h3>${escapeHtml(site.name)}</h3>
    <p>${escapeHtml(site.note || '传送会精准落在建筑门外真实校道上，避免穿模。')}</p>
    <div class="map-side-tags">${tags}</div>
    <dl class="map-side-meta">
      <dt>坐标</dt><dd>${site.x.toFixed(1)}, ${site.y.toFixed(1)} m</dd>
      <dt>楼层</dt><dd>${site.floors ? `${site.floors} 层` : '室外 / 开放空间'}</dd>
      ${site.area ? `<dt>面积</dt><dd>${Number(site.area).toLocaleString('zh-CN')} m²</dd>` : ''}
    </dl>
    <div class="map-side-actions">${actionButtons.join('')}</div>
  `;
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
