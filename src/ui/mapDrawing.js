/** 小地图与全屏大地图共用的 2D 矢量绘制工具。 */
import { pointInPolygon } from '../physics/collision.js';

export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

export class MapViewport {
  constructor(bounds) {
    this.bounds = bounds;
    this.cx = (bounds.minX + bounds.maxX) / 2;
    this.cy = (bounds.minY + bounds.maxY) / 2;
    this.scale = 1;
    this.baseScale = 1;
  }

  fit(width, height, padding = 20) {
    this.cx = (this.bounds.minX + this.bounds.maxX) / 2;
    this.cy = (this.bounds.minY + this.bounds.maxY) / 2;
    const w = Math.max(1, this.bounds.maxX - this.bounds.minX);
    const h = Math.max(1, this.bounds.maxY - this.bounds.minY);
    this.baseScale = Math.min((width - padding * 2) / w, (height - padding * 2) / h);
    this.scale = this.baseScale;
    return this;
  }

  toScreen(x, y, width, height) {
    return [width / 2 + (x - this.cx) * this.scale, height / 2 - (y - this.cy) * this.scale];
  }

  toWorld(sx, sy, width, height) {
    return { x: this.cx + (sx - width / 2) / this.scale, y: this.cy - (sy - height / 2) / this.scale };
  }

  zoomAt(sx, sy, factor, width, height) {
    const anchor = this.toWorld(sx, sy, width, height);
    this.scale = clamp(this.scale * factor, this.baseScale * 0.6, this.baseScale * 10);
    this.cx = anchor.x - (sx - width / 2) / this.scale;
    this.cy = anchor.y + (sy - height / 2) / this.scale;
  }

  panBy(dx, dy) {
    this.cx -= dx / this.scale;
    this.cy += dy / this.scale;
  }

  visibleBounds(width, height, pad = 50) {
    const a = this.toWorld(-pad, -pad, width, height);
    const b = this.toWorld(width + pad, height + pad, width, height);
    return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
  }
}

function bboxOf(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  return { minX, minY, maxX, maxY };
}

function polyBounds(polygon) {
  return bboxOf(polygon[0]);
}

function intersects(a, b) {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY);
}

function tracePolygon(ctx, polygon, toScreen) {
  ctx.beginPath();
  for (const ring of polygon) {
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = toScreen(ring[i][0], ring[i][1]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
}

function traceLine(ctx, line, toScreen) {
  ctx.beginPath();
  for (let i = 0; i < line.length; i++) {
    const [x, y] = toScreen(line[i][0], line[i][1]);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
}

function drawLabel(ctx, text, x, y, options = {}) {
  const font = options.font ?? '700 10px Inter, "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.save();
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 12;
  const h = options.height ?? 19;
  let left = x - w / 2;
  let top = y - h / 2;
  if (options.align === 'left') left = x;
  ctx.fillStyle = options.bg ?? 'rgba(255,255,255,.86)';
  ctx.strokeStyle = options.border ?? 'rgba(30,68,110,.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(left, top, w, h, 7); else ctx.rect(left, top, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = options.color ?? '#263c56';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + w / 2, top + h / 2 + 0.5);
  ctx.restore();
}

function shorten(name, max = 10) {
  const value = String(name ?? '').replace(/^长安大学/, '').replace(/\s*·.*$/, '');
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function drawStation(ctx, x, y, compact) {
  const r = compact ? 5.8 : 8;
  ctx.save();
  ctx.shadowColor = 'rgba(13, 79, 178, .34)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#187fff';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,.96)';
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = `900 ${compact ? 8 : 10}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('7', x, y + 0.5);
  ctx.restore();
}

function drawPlayer(ctx, x, y, yaw, compact) {
  const radius = compact ? 28 : 42;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(yaw - Math.PI / 2);
  const gradient = ctx.createRadialGradient(0, 0, 1, 0, 0, radius);
  gradient.addColorStop(0, 'rgba(40, 174, 255, .48)');
  gradient.addColorStop(0.68, 'rgba(40, 174, 255, .16)');
  gradient.addColorStop(1, 'rgba(40, 174, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, radius, -0.49, 0.49);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.72)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(radius, -radius * 0.45);
  ctx.moveTo(0, 0);
  ctx.lineTo(radius, radius * 0.45);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = 'rgba(0, 36, 89, .4)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, compact ? 6.2 : 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#1f7dff';
  ctx.beginPath();
  ctx.arc(x, y, compact ? 4.1 : 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(x, y, compact ? 1.35 : 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 绘制完整校园底图、筛选高亮、7MA 站点、玩家与 FOV 扇形。
 * camera 需提供 toScreen(x,y,width,height) 与 scale / visibleBounds。
 */
export function drawCampusMap(ctx, width, height, camera, model, options = {}) {
  const compact = Boolean(options.compact);
  const visible = options.visible ?? (camera.visibleBounds ? camera.visibleBounds(width, height, 60) : null);
  const project = (x, y) => camera.toScreen(x, y, width, height);
  const activeSet = options.activeSiteIds ? new Set(options.activeSiteIds) : null;
  const selectedId = options.selectedId ?? null;
  const hoverId = options.hoverId ?? null;
  const showStations = options.showStations !== false;
  const stationData = options.stations ?? model.stations ?? [];
  const activeStation = options.activeStationId ?? null;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = options.background ?? '#ebe7dc';
  ctx.fillRect(0, 0, width, height);

  if (options.grid && camera.visibleBounds) {
    const vb = camera.visibleBounds(width, height, 0);
    const step = camera.scale > 1.5 ? 50 : camera.scale > 0.65 ? 100 : 200;
    ctx.save();
    ctx.strokeStyle = 'rgba(70, 92, 111, .075)';
    ctx.lineWidth = 1;
    for (let x = Math.floor(vb.minX / step) * step; x <= vb.maxX; x += step) {
      const [sx] = project(x, 0);
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, height); ctx.stroke();
    }
    for (let y = Math.floor(vb.minY / step) * step; y <= vb.maxY; y += step) {
      const [, sy] = project(0, y);
      ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(width, sy); ctx.stroke();
    }
    ctx.restore();
  }

  // 绿地 / 运动场
  for (const poly of model.greenPolys ?? []) {
    const b = polyBounds(poly);
    if (visible && !intersects(b, visible)) continue;
    tracePolygon(ctx, poly, project);
    ctx.fillStyle = options.green ?? '#cedcc0';
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(86, 126, 79, .22)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // 水系
  for (const poly of model.waterPolys ?? []) {
    const b = polyBounds(poly);
    if (visible && !intersects(b, visible)) continue;
    tracePolygon(ctx, poly, project);
    ctx.fillStyle = options.water ?? '#83c8dc';
    ctx.fill('evenodd');
    ctx.strokeStyle = options.waterStroke ?? '#54a5c0';
    ctx.lineWidth = compact ? 1.2 : 1.5;
    ctx.stroke();
  }

  // 道路 / 步道
  for (const pass of [0, 1]) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const line of model.roadLines ?? []) {
      if (line.length < 2) continue;
      const b = bboxOf(line);
      if (visible && !intersects(b, visible)) continue;
      traceLine(ctx, line, project);
      if (pass === 0) {
        ctx.strokeStyle = options.roadCasing ?? 'rgba(148, 142, 130, .45)';
        ctx.lineWidth = camera.scale > 0.8 ? 3.8 : 2.6;
      } else {
        ctx.strokeStyle = options.roadFill ?? '#faf6eb';
        ctx.lineWidth = camera.scale > 0.8 ? 2.2 : 1.45;
      }
      ctx.stroke();
    }
  }

  // OSM 建筑底图
  for (const poly of model.buildingPolys ?? []) {
    const b = polyBounds(poly);
    if (visible && !intersects(b, visible)) continue;
    tracePolygon(ctx, poly, project);
    ctx.fillStyle = options.building ?? '#dcd2be';
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(126, 111, 87, .36)';
    ctx.lineWidth = compact ? 0.7 : 1;
    ctx.stroke();
  }

  // 129 个信息点轮廓（带筛选高亮）
  for (const site of model.sites ?? []) {
    if (!site.polygon) continue;
    const b = polyBounds(site.polygon);
    if (visible && !intersects(b, visible)) continue;
    const active = !activeSet || activeSet.has(site.id);
    tracePolygon(ctx, site.polygon, project);
    if (active) {
      ctx.fillStyle = options.activeBuilding ?? 'rgba(255, 196, 104, .86)';
      ctx.fill('evenodd');
      ctx.strokeStyle = 'rgba(135, 91, 34, .58)';
    } else {
      ctx.fillStyle = options.building ?? '#dcd2be';
      ctx.fill('evenodd');
      ctx.strokeStyle = 'rgba(126, 111, 87, .28)';
    }
    ctx.lineWidth = active && !compact ? 1.15 : 0.7;
    ctx.stroke();

    if (site.id === selectedId) {
      tracePolygon(ctx, site.polygon, project);
      ctx.strokeStyle = '#1c7dff';
      ctx.lineWidth = compact ? 2 : 3;
      ctx.shadowColor = 'rgba(28,125,255,.45)';
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.shadowColor = 'transparent';
    } else if (site.id === hoverId) {
      tracePolygon(ctx, site.polygon, project);
      ctx.strokeStyle = '#ff9b28';
      ctx.lineWidth = compact ? 1.5 : 2.3;
      ctx.stroke();
    }
  }

  // 校园电子围栏
  if (model.boundary) {
    traceLine(ctx, [...model.boundary, model.boundary[0]], project);
    ctx.strokeStyle = options.boundary ?? 'rgba(36, 105, 172, .8)';
    ctx.lineWidth = compact ? 1.5 : 2.1;
    ctx.setLineDash(compact ? [] : [7, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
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

  // 7MA 停放点图标先画，标签放后面做统一碰撞避让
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

  // 标注：选中/悬停优先，其次建筑标签，最后 7MA 站点标签，避免重叠
  const labelIds = new Set();
  if (options.labelSites) {
    for (const site of options.labelSites) labelIds.add(site.id);
  } else if (options.labels) {
    for (const site of model.sites ?? []) {
      if (activeSet && activeSet.has(site.id) && sitesWithinView(site, camera, width, height)) labelIds.add(site.id);
    }
  }
  if (selectedId) labelIds.add(selectedId);
  if (hoverId) labelIds.add(hoverId);

  const siteById = new Map((model.sites ?? []).map(s => [s.id, s]));
  const orderedIds = [...labelIds].sort((a, b) => {
    const pa = a === selectedId || a === hoverId ? 0 : 1;
    const pb = b === selectedId || b === hoverId ? 0 : 1;
    return pa - pb;
  });
  for (const id of orderedIds) {
    const site = siteById.get(id);
    if (!site) continue;
    let [sx, sy] = project(site.x, site.y);
    if (options.labelOffset) {
      const off = options.labelOffset[site.id];
      if (off) { sx += off[0]; sy += off[1]; }
    }
    if (sx < -30 || sy < -30 || sx > width + 30 || sy > height + 30) continue;
    const selected = id === selectedId || id === hoverId;
    const label = shorten(site.name, compact ? 7 : 13);
    const font = compact ? '700 8.5px Inter, "PingFang SC", sans-serif' : '700 10px Inter, "PingFang SC", sans-serif';
    const lh = compact ? 14.5 : 19;
    const ly = sy + (compact ? 16 : 7);
    if (!tryReserveBox(sx, ly, label, font, lh, 12, selected)) continue;
    drawLabel(ctx, label, sx, ly, {
      font,
      bg: selected ? 'rgba(24,127,255,.96)' : 'rgba(255,255,255,.9)',
      color: selected ? '#fff' : '#243b57',
      border: 'rgba(33,74,118,.16)',
      height: lh,
    });
  }

  for (const { station, sx, sy, active } of stationLabels.sort((a, b) => Number(b.active) - Number(a.active))) {
    const label = station.short ?? station.name;
    const font = '700 9.5px Inter, "PingFang SC", sans-serif';
    const lh = 18;
    const ly = sy - 18;
    if (!tryReserveBox(sx, ly, label, font, lh, 12, active)) continue;
    drawLabel(ctx, label, sx, ly, {
      font,
      bg: active ? 'rgba(24,127,255,.96)' : 'rgba(255,255,255,.88)',
      color: active ? '#fff' : '#26547e',
      border: 'rgba(45,105,170,.18)',
      height: lh,
    });
  }

  // 玩家与 FOV 扇形
  if (options.player) {
    const [px, py] = project(options.player.x, options.player.y);
    if (px > -40 && py > -40 && px < width + 40 && py < height + 40) {
      drawPlayer(ctx, px, py, options.player.yaw ?? 0, compact);
    }
  }

  if (compact) {
    // 轻量暗角，让地图在毛玻璃卡片内更聚焦
    const g = ctx.createRadialGradient(width / 2, height / 2, width * 0.28, width / 2, height / 2, width * 0.72);
    g.addColorStop(0, 'rgba(15,34,61,0)');
    g.addColorStop(1, 'rgba(15,34,61,.22)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }
}

function sitesWithinView(site, camera, width, height) {
  const [sx, sy] = camera.toScreen(site.x, site.y, width, height);
  return sx > 14 && sy > 14 && sx < width - 14 && sy < height - 14;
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

export function siteActionButtons(site, { indoor = false, teleport = false } = {}) {
  const buttons = [];
  if (teleport) buttons.push(`<button class="primary-button" data-map-action="teleport" data-key="${site.id}" type="button">传送至此</button>`);
  if (indoor) buttons.push(`<button class="secondary-button" data-map-action="indoor" data-key="${site.id}" type="button">进入楼内</button>`);
  return buttons.join('');
}

export function renderSiteCard(site, options = {}) {
  const tags = [site.group, site.floors ? `${site.floors} 层` : null, site.roomType].filter(Boolean)
    .map(t => `<span class="side-tag">${escapeHtml(t)}</span>`).join('');
  const actionButtons = [];
  if (options.canTeleport !== false) {
    actionButtons.push(`<button class="primary-button" data-map-action="teleport" data-key="${escapeHtml(site.id)}" type="button">传送至此</button>`);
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
    <p>${escapeHtml(site.note || '依据校园 GeoJSON 与三维建模索引定位。')}</p>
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
