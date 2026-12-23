/** 左上角常驻实时小地图（复用离屏底图缓存 + 实时小白 + FOV 扇形）。 */
import { drawCampusMap } from './mapDrawing.js';

export class Minimap {
  constructor(canvas, onOpen) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onOpen = onOpen;
    this.model = null;
    this.stations = null;
    this.shuttles = [];
    this.shuttleLoop = null;
    this.baseCache = null;
    this.player = { x: 0, y: 0, yaw: 0 };
    this.scale = 0.295;
    this.logical = 132;
    this._lastDraw = 0;
    this._lastX = Infinity;
    this._lastY = Infinity;
    this._lastYaw = Infinity;
  }

  setModel(model, stations = null) {
    this.model = model;
    this.stations = stations;
  }

  setStations(stations) {
    this.stations = stations;
  }

  setBaseCache(cache) {
    this.baseCache = cache;
    if (this.model) this.model._baseCache = cache;
  }

  setShuttles(shuttles) {
    this.shuttles = shuttles ?? [];
  }

  setShuttleLoop(loop) {
    this.shuttleLoop = loop ?? null;
  }

  _camera() {
    const px = this.player.x, py = this.player.y;
    const sc = this.scale;
    const logical = this.logical;
    return {
      scale: sc,
      toScreen: (x, y) => [logical / 2 + (x - px) * sc, logical / 2 - (y - py) * sc],
      visibleBounds: () => {
        const half = logical / (2 * sc) + 35;
        return { minX: px - half, maxX: px + half, minY: py - half, maxY: py + half };
      },
      toWorld: (sx, sy) => ({ x: px + (sx - logical / 2) / sc, y: py - (sy - logical / 2) / sc }),
    };
  }

  _nearbyLabels(camera) {
    if (!this.model?.sites) return [];
    const view = camera.visibleBounds();
    const list = [];
    for (const site of this.model.sites) {
      if (site.x < view.minX || site.x > view.maxX || site.y < view.minY || site.y > view.maxY) continue;
      const d = Math.hypot(site.x - this.player.x, site.y - this.player.y);
      if (d < 34) continue;
      list.push({ site, d });
    }
    list.sort((a, b) => a.d - b.d);
    return list.slice(0, 3).map(x => x.site);
  }

  update(player, controller, force = false) {
    if (!this.model) return;
    const yaw = controller?.yaw ?? player.heading ?? 0;
    const now = performance.now();
    const elapsed = now - this._lastDraw;
    if (!force && elapsed < 90) return;
    const moved = Math.hypot(player.x - this._lastX, player.y - this._lastY);
    const heading = player.heading ?? yaw;
    const turned = Math.max(Math.abs(yaw - this._lastYaw), Math.abs(heading - (this._lastHeading ?? heading)));
    if (!force && moved < 0.25 && turned < 0.02 && elapsed < 400) return;

    this.player.x = player.x;
    this.player.y = player.y;
    this.player.yaw = yaw;
    this.player.heading = heading;
    this._lastX = player.x;
    this._lastY = player.y;
    this._lastYaw = yaw;
    this._lastHeading = heading;
    this._lastDraw = now;

    const ctx = this.ctx;
    ctx.setTransform(this.canvas.width / this.logical, 0, 0, this.canvas.height / this.logical, 0, 0);
    const camera = this._camera();
    const labelSites = this._nearbyLabels(camera);
    drawCampusMap(ctx, this.logical, this.logical, camera, this.model, {
      compact: true,
      activeSiteIds: [],
      showStations: true,
      stations: this.stations ?? this.model.stations,
      shuttles: this.shuttles,
      shuttleLoop: this.shuttleLoop,
      showShuttleRoute: true,
      baseCache: this.baseCache,
      player: { x: this.player.x, y: this.player.y, yaw: this.player.yaw, heading: this.player.heading },
      labelSites,
      background: '#e8e5dc',
    });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}
