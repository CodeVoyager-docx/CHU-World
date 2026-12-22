/** 左上角常驻实时小地图：校园轮廓、道路、水系、建筑、7MA 点、FOV 扇形与附近建筑名。 */
import { drawCampusMap, hitTestSite } from './mapDrawing.js';

export class Minimap {
  constructor(canvas, onOpen) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onOpen = onOpen;
    this.model = null;
    this.stations = null;
    this.player = { x: 0, y: 0, yaw: 0 };
    this.scale = 0.305;
    this.logical = 144;
    this._lastDraw = 0;
    this._lastX = Infinity;
    this._lastY = Infinity;
    this._lastYaw = Infinity;
    this._tooltip = document.createElement('span');
    this._tooltip.className = 'minimap-tooltip';
    this._tooltip.hidden = true;
    canvas.parentElement.appendChild(this._tooltip);
    canvas.addEventListener('pointermove', e => this._onPointerMove(e));
    canvas.addEventListener('pointerleave', () => { this._tooltip.hidden = true; });
  }

  setModel(model, stations = null) {
    this.model = model;
    this.stations = stations;
  }

  setStations(stations) {
    this.stations = stations;
  }

  _camera() {
    const px = this.player.x, py = this.player.y;
    const sc = this.scale;
    const logical = this.logical;
    const camera = {
      scale: sc,
      toScreen: (x, y) => [logical / 2 + (x - px) * sc, logical / 2 - (y - py) * sc],
      visibleBounds: () => {
        const half = logical / (2 * sc) + 35;
        return { minX: px - half, maxX: px + half, minY: py - half, maxY: py + half };
      },
      toWorld: (sx, sy) => ({ x: px + (sx - logical / 2) / sc, y: py - (sy - logical / 2) / sc }),
    };
    return camera;
  }

  _nearbyLabels(camera) {
    if (!this.model?.sites) return [];
    const view = camera.visibleBounds();
    const list = [];
    for (const site of this.model.sites) {
      if (site.x < view.minX || site.x > view.maxX || site.y < view.minY || site.y > view.maxY) continue;
      const d = Math.hypot(site.x - this.player.x, site.y - this.player.y);
      if (d < 30) continue; // 自己脚下不显示标签，避免遮挡玩家圆点
      list.push({ site, d });
    }
    list.sort((a, b) => a.d - b.d);
    return list.slice(0, 4).map(x => x.site);
  }

  update(player, controller, force = false) {
    if (!this.model) return;
    this.player.x = player.x;
    this.player.y = player.y;
    this.player.yaw = controller?.yaw ?? player.heading ?? 0;
    const now = performance.now();
    const moved = Math.abs(this.player.x - this._lastX) + Math.abs(this.player.y - this._lastY) > 0.06;
    const turned = Math.abs(this.player.yaw - this._lastYaw) > 0.012;
    if (!force && !moved && !turned && now - this._lastDraw < 140) return;
    if (!force && now - this._lastDraw < 38) return;
    this._lastDraw = now;
    this._lastX = this.player.x;
    this._lastY = this.player.y;
    this._lastYaw = this.player.yaw;

    const ctx = this.ctx;
    const scaleRatio = this.canvas.width / this.logical;
    ctx.setTransform(scaleRatio, 0, 0, this.canvas.height / this.logical, 0, 0);
    const camera = this._camera();
    const labelSites = this._nearbyLabels(camera);
    drawCampusMap(ctx, this.logical, this.logical, camera, this.model, {
      compact: true,
      activeSiteIds: [],
      showStations: true,
      stations: this.stations ?? this.model.stations,
      player: { x: this.player.x, y: this.player.y, yaw: this.player.yaw },
      labelSites,
      background: '#e7e3d8',
      green: '#cbd9bf',
      water: '#84c9dc',
      roadCasing: 'rgba(155,149,138,.45)',
      roadFill: '#fbf7ed',
      building: '#dbd0ba',
      activeBuilding: '#ffd181',
      boundary: 'rgba(32,96,157,.78)',
    });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  _onPointerMove(event) {
    if (!this.model) return;
    const rect = this.canvas.getBoundingClientRect();
    const sx = ((event.clientX - rect.left) / rect.width) * this.logical;
    const sy = ((event.clientY - rect.top) / rect.height) * this.logical;
    const camera = this._camera();
    const world = camera.toWorld(sx, sy);
    const site = hitTestSite(this.model, world.x, world.y, 12);
    if (!site) { this._tooltip.hidden = true; return; }
    this._tooltip.textContent = `${site.name} · 点击打开大地图`;
    this._tooltip.hidden = false;
    const host = this.canvas.parentElement;
    const hostRect = host.getBoundingClientRect();
    const left = Math.min(hostRect.width - 24, Math.max(10, event.clientX - hostRect.left + 12));
    const top = Math.min(hostRect.height - 36, Math.max(10, event.clientY - hostRect.top + 12));
    this._tooltip.style.left = `${left}px`;
    this._tooltip.style.top = `${top}px`;
  }
}
