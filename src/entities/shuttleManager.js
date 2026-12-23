/**
 * 校园通勤车「双折门小白」环校运营系统 + 内置校园时钟。
 * - 运营时间严格限定为 08:00–21:30（480 ~ 1290 分钟）
 * - 沿渭水真实 OSM residential/service 路网做图搜索串联 8 大固定站点
 * - 复用原版高精度「白色校园摆渡车 · 双折门小白」模型驱动 4 辆动态小白
 * - 每站平滑停靠 8 秒，支持靠近按 F 乘车观光、随时按 F 下车
 */
import * as THREE from 'three';
import { SHUTTLE_SCHEDULE, SHUTTLE_STOPS } from '../world/constants.js';

export class CampusClock {
  constructor(initialMinutes = SHUTTLE_SCHEDULE.DEFAULT_MINUTES) {
    this.minutes = ((initialMinutes % 1440) + 1440) % 1440;
    this.syncRealTime = false;
    this.speedMinutesPerSec = 0.15; // 现实约 6.6 秒 = 校园 1 分钟
  }

  setMinutes(minutes) {
    this.syncRealTime = false;
    this.minutes = ((Number(minutes) % 1440) + 1440) % 1440;
  }

  setSyncRealTime(enabled) {
    this.syncRealTime = Boolean(enabled);
    if (this.syncRealTime) this._applyRealTime();
  }

  _applyRealTime() {
    const d = new Date();
    this.minutes = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  }

  step(dt) {
    if (this.syncRealTime) {
      this._applyRealTime();
    } else {
      this.minutes = (this.minutes + Math.max(0, dt) * this.speedMinutesPerSec) % 1440;
    }
  }

  isShuttleOperating() {
    return this.minutes >= SHUTTLE_SCHEDULE.OPEN_MINUTES && this.minutes < SHUTTLE_SCHEDULE.CLOSE_MINUTES;
  }

  format() {
    const total = Math.floor(this.minutes);
    const h = String(Math.floor(total / 60) % 24).padStart(2, '0');
    const m = String(total % 60).padStart(2, '0');
    return `${h}:${m}`;
  }
}

/** 基于 OSM 道路线段构建连通图，并用 Dijkstra 连接 8 个固定站点生成贴合校道的闭合环线。 */
export function buildCampusRoadLoop(data, stops = SHUTTLE_STOPS) {
  const nodes = [];
  const adj = [];
  const keyMap = new Map();

  const getNodeId = (x, y) => {
    const key = `${Math.round(x * 2)},${Math.round(y * 2)}`;
    if (keyMap.has(key)) return keyMap.get(key);
    const id = nodes.length;
    nodes.push([x, y]);
    adj.push([]);
    keyMap.set(key, id);
    return id;
  };

  for (const f of data?.features ?? []) {
    if (f?.geometry?.type !== 'LineString') continue;
    const hw = f.properties?.highway;
    if (!['residential', 'service', 'unclassified', 'tertiary', 'secondary'].includes(hw)) continue;
    const coords = f.geometry.coordinates;
    if (!coords || coords.length < 2) continue;
    for (let i = 1; i < coords.length; i++) {
      const a = getNodeId(coords[i - 1][0], coords[i - 1][1]);
      const b = getNodeId(coords[i][0], coords[i][1]);
      if (a === b) continue;
      const w = Math.hypot(nodes[b][0] - nodes[a][0], nodes[b][1] - nodes[a][1]);
      adj[a].push([b, w]);
      adj[b].push([a, w]);
    }
  }

  const nearestNode = (tx, ty) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const d = Math.hypot(nodes[i][0] - tx, nodes[i][1] - ty);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };

  const shortestPath = (start, goal) => {
    const n = nodes.length;
    if (!n) return [nodes[start] ?? [0, 0]];
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const used = new Uint8Array(n);
    dist[start] = 0;

    for (let iter = 0; iter < n; iter++) {
      let u = -1, best = Infinity;
      for (let i = 0; i < n; i++) {
        if (!used[i] && dist[i] < best) { best = dist[i]; u = i; }
      }
      if (u === -1 || u === goal) break;
      used[u] = 1;
      for (const [v, w] of adj[u]) {
        const nd = dist[u] + w;
        if (nd < dist[v]) { dist[v] = nd; prev[v] = u; }
      }
    }
    if (!Number.isFinite(dist[goal])) {
      return [nodes[start], nodes[goal]];
    }
    const path = [];
    let cur = goal;
    while (cur !== -1) {
      path.push(nodes[cur]);
      cur = prev[cur];
    }
    path.reverse();
    return path;
  };

  const stopIds = stops.map(s => nearestNode(s.x, s.y));
  const polyline = [];
  const stopDistances = [];
  let totalLength = 0;

  for (let i = 0; i < stopIds.length; i++) {
    const a = stopIds[i];
    const b = stopIds[(i + 1) % stopIds.length];
    stopDistances.push(totalLength);
    const seg = shortestPath(a, b);
    for (let k = 0; k < seg.length; k++) {
      const pt = seg[k];
      if (!pt) continue;
      if (polyline.length) {
        const prev = polyline[polyline.length - 1];
        const step = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
        if (step < 0.25) continue;
        totalLength += step;
      }
      polyline.push([pt[0], pt[1], totalLength]);
    }
  }
  // 闭合回起点
  if (polyline.length >= 2) {
    const last = polyline[polyline.length - 1];
    const first = polyline[0];
    const closeLen = Math.hypot(first[0] - last[0], first[1] - last[1]);
    if (closeLen > 0.25) {
      totalLength += closeLen;
      polyline.push([first[0], first[1], totalLength]);
    }
  }

  return {
    polyline,
    totalLength: Math.max(1, totalLength),
    stops: stops.map((s, i) => {
      const nodePt = nodes[stopIds[i]] ?? [s.x, s.y];
      return {
        ...s,
        x: nodePt[0],
        y: nodePt[1],
        distance: stopDistances[i] ?? 0,
      };
    }),
  };
}

function samplePolyline(loop, dist) {
  const { polyline, totalLength } = loop;
  if (!polyline.length) return { x: 0, y: 0, heading: 0 };
  const s = ((dist % totalLength) + totalLength) % totalLength;
  for (let i = 1; i < polyline.length; i++) {
    const a = polyline[i - 1];
    const b = polyline[i];
    if (s <= b[2] || i === polyline.length - 1) {
      const span = Math.max(1e-5, b[2] - a[2]);
      const t = Math.max(0, Math.min(1, (s - a[2]) / span));
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      const heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
      return { x, y, heading };
    }
  }
  return { x: polyline[0][0], y: polyline[0][1], heading: 0 };
}

function makeStopSignMesh(stop) {
  const group = new THREE.Group();
  group.name = `小白站牌 · ${stop.name}`;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.045, 2.25, 10),
    new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.45, metalness: 0.4 }),
  );
  pole.rotation.x = Math.PI / 2;
  pole.position.z = 1.125;
  group.add(pole);

  let tex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 192;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f2848';
      ctx.fillRect(0, 0, 512, 192);
      ctx.fillStyle = '#31a8ff';
      ctx.fillRect(0, 0, 512, 18);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 44px "PingFang SC", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('小白通勤车', 28, 76);
      ctx.font = '700 32px "PingFang SC", Arial, sans-serif';
      ctx.fillStyle = '#8dd3ff';
      ctx.fillText(stop.name, 28, 128);
      ctx.font = '600 22px "PingFang SC", Arial, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.fillText('运营时间 08:00–21:30 · 按 F 乘车', 28, 168);
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.08, 0.48),
    tex
      ? [
          new THREE.MeshStandardMaterial({ color: 0x163254 }),
          new THREE.MeshStandardMaterial({ color: 0x163254 }),
          new THREE.MeshBasicMaterial({ map: tex }),
          new THREE.MeshBasicMaterial({ map: tex }),
          new THREE.MeshStandardMaterial({ color: 0x163254 }),
          new THREE.MeshStandardMaterial({ color: 0x163254 }),
        ]
      : new THREE.MeshStandardMaterial({ color: 0x163254 }),
  );
  board.position.z = 2.08;
  group.add(board);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.35, 32),
    new THREE.MeshBasicMaterial({
      color: 0x4cc3ff, transparent: true, opacity: 0.42,
      side: THREE.DoubleSide, depthWrite: false,
    }),
  );
  ring.position.z = 0.038;
  group.add(ring);

  return group;
}

export class ShuttleManager {
  constructor(renderer, data, collision, elevation, clock) {
    this.renderer = renderer;
    this.scene = renderer?.scene ?? null;
    this.collision = collision;
    this.elevation = elevation;
    this.clock = clock ?? new CampusClock();
    this.loop = buildCampusRoadLoop(data, SHUTTLE_STOPS);
    this.stops = this.loop.stops;
    this.buses = [];
    this.signGroups = [];
    this.ridingBus = null;
    this.night = false;
    this._yieldTargetsProvider = null;

    this._initStopsAndBuses();
  }

  /** 注册前方防撞礼让检测回调：返回 [{ x, y, radius, onYield? }]（玩家/NPC/车辆）。 */
  setYieldTargetsProvider(fn) {
    this._yieldTargetsProvider = typeof fn === 'function' ? fn : null;
  }

  _hasForwardObstacle(bus) {
    if (!this._yieldTargetsProvider) return false;
    const fx = Math.sin(bus.heading);
    const fy = Math.cos(bus.heading);
    const rx = Math.cos(bus.heading);
    const ry = -Math.sin(bus.heading);
    const targets = this._yieldTargetsProvider(bus) ?? [];
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const dx = t.x - bus.x;
      const dy = t.y - bus.y;
      const fwd = dx * fx + dy * fy;
      const side = Math.abs(dx * rx + dy * ry);
      const pad = t.radius ?? 0.5;
      if (fwd > 0.2 && fwd < 9.5 + pad && side < 2.3 + pad) {
        if (typeof t.onYield === 'function') t.onYield(bus);
        return true;
      }
    }
    return false;
  }

  _initStopsAndBuses() {
    if (this.scene) {
      for (const stop of this.stops) {
        const sign = makeStopSignMesh(stop);
        const safe = this.collision?.findNearestSafeGround(stop.x + 2.4, stop.y + 1.8, 0.5) ?? { x: stop.x + 2.4, y: stop.y + 1.8 };
        sign.position.set(safe.x, safe.y, this.elevation?.sample(safe.x, safe.y, 0) ?? 0);
        this.scene.add(sign);
        this.signGroups.push(sign);
      }
    }

    const template = this.renderer?.vehicleRegistry?.shuttleTemplate;
    const count = SHUTTLE_SCHEDULE.BUS_COUNT;
    for (let i = 0; i < count; i++) {
      const startDist = (this.loop.totalLength / count) * i;
      const pose = samplePolyline(this.loop, startDist);
      const live = template && this.renderer?.createLiveVehicleMesh
        ? this.renderer.createLiveVehicleMesh(template, `双折门小白 ${i + 1} 号`)
        : null;
      if (live && this.scene) {
        this.scene.add(live.mesh);
        live.setPose(pose.x, pose.y, 0.08, pose.heading, 0, 1);
      }
      this.buses.push({
        id: `shuttle-${i + 1}`,
        name: `小白 ${i + 1} 号`,
        distance: startDist,
        speed: 0,
        x: pose.x,
        y: pose.y,
        z: 0.08,
        heading: pose.heading,
        dwellTimer: 0,
        atStopIndex: -1,
        nextStopIndex: (Math.floor((i * this.stops.length) / count) + 1) % this.stops.length,
        status: 'moving', // moving | dwelling | parked
        live,
      });
    }
  }

  setNight(isNight) {
    this.night = Boolean(isNight);
  }

  _nextStopInfo(dist) {
    const { totalLength } = this.loop;
    const s = ((dist % totalLength) + totalLength) % totalLength;
    let bestIdx = 0;
    let bestAhead = Infinity;
    for (let i = 0; i < this.stops.length; i++) {
      let ahead = this.stops[i].distance - s;
      if (ahead < -0.5) ahead += totalLength;
      if (ahead >= -0.5 && ahead < bestAhead) {
        bestAhead = ahead;
        bestIdx = i;
      }
    }
    return { index: bestIdx, stop: this.stops[bestIdx], ahead: Math.max(0, bestAhead) };
  }

  isOperating() {
    return this.clock.isShuttleOperating();
  }

  update(dt) {
    const operating = this.isOperating();
    const { totalLength } = this.loop;

    for (let i = 0; i < this.buses.length; i++) {
      const bus = this.buses[i];
      if (!operating) {
        bus.speed = 0;
        bus.status = 'parked';
        // 收车停泊在南门/东门站点旁（不再沿线跑）
        const parkStop = this.stops[i % 2 === 0 ? 0 : Math.min(7, this.stops.length - 1)];
        const offset = (Math.floor(i / 2) - 0.5) * 6.5;
        bus.x = parkStop.x + offset;
        bus.y = parkStop.y + (i % 2 === 0 ? -4.2 : 4.2);
        bus.z = 0.08;
        bus.heading = 0;
        if (bus.live) bus.live.setPose(bus.x, bus.y, bus.z, bus.heading, 0, 1);
        this.collision?.setObbObstacle?.(bus.id, bus.x, bus.y, 1.12, 2.95, bus.heading, bus !== this.ridingBus, 'shuttle');
        continue;
      }

      if (bus.dwellTimer > 0) {
        bus.dwellTimer = Math.max(0, bus.dwellTimer - dt);
        bus.speed = 0;
        bus.status = 'dwelling';
        if (bus.dwellTimer === 0) {
          bus.atStopIndex = -1;
          bus.distance = (bus.distance + 1.8) % totalLength;
          bus.nextStopIndex = this._nextStopInfo(bus.distance + 2.0).index;
        }
      } else {
        const nextInfo = this._nextStopInfo(bus.distance);
        bus.nextStopIndex = nextInfo.index;
        const blocked = this._hasForwardObstacle(bus);
        bus.yielding = blocked;
        if (blocked) {
          bus.speed = Math.max(0, bus.speed - 14.0 * dt);
          bus.yieldHold = 0.25;
          bus.status = 'yielding';
        } else if (bus.yieldHold > 0) {
          bus.yieldHold = Math.max(0, bus.yieldHold - dt);
          bus.speed = Math.max(0, bus.speed - 6.0 * dt);
          bus.status = 'yielding';
        } else {
          // 进站前 14m 平滑减速
          const targetSpeed = nextInfo.ahead < 14
            ? Math.max(1.8, (nextInfo.ahead / 14) * SHUTTLE_SCHEDULE.CRUISE_SPEED)
            : SHUTTLE_SCHEDULE.CRUISE_SPEED;
          bus.speed += (targetSpeed - bus.speed) * Math.min(1, dt * 3.5);
          bus.distance = (bus.distance + bus.speed * dt) % totalLength;
          bus.status = 'moving';
        }

        const checkAfter = this._nextStopInfo(bus.distance);
        if (!blocked && (nextInfo.ahead <= 1.6 || (checkAfter.index !== nextInfo.index && nextInfo.ahead < 5.5))) {
          bus.distance = nextInfo.stop.distance;
          bus.speed = 0;
          bus.dwellTimer = SHUTTLE_SCHEDULE.DWELL_SECONDS;
          bus.atStopIndex = nextInfo.index;
          bus.status = 'dwelling';
        }
      }

      const pose = samplePolyline(this.loop, bus.distance);
      bus.x = pose.x;
      bus.y = pose.y;
      bus.z = 0.08;
      bus.heading = pose.heading;
      if (bus.live) bus.live.setPose(bus.x, bus.y, bus.z, bus.heading, 0, 1);
      this.collision?.setObbObstacle?.(bus.id, bus.x, bus.y, 1.12, 2.95, bus.heading, bus !== this.ridingBus, 'shuttle');
    }
  }

  /** 寻找可乘车的小白（停站或低速 <= 3.2 m/s 且距玩家 <= 6.2m）。 */
  findNearestBoardable(px, py, maxDistance = 6.2) {
    if (this.ridingBus || !this.isOperating()) return null;
    let best = null;
    let bestDist = maxDistance;
    for (const bus of this.buses) {
      const d = Math.hypot(bus.x - px, bus.y - py);
      if (d <= bestDist) {
        bestDist = d;
        const stopName = this.stops[bus.nextStopIndex]?.short ?? '环校线';
        best = { bus, distance: d, nextStopName: stopName };
      }
    }
    return best;
  }

  board(bus) {
    if (!bus) return null;
    this.ridingBus = bus;
    return bus;
  }

  alight() {
    const bus = this.ridingBus;
    if (!bus) return null;
    this.ridingBus = null;
    const wx = bus.x + Math.cos(bus.heading) * 2.6;
    const wy = bus.y - Math.sin(bus.heading) * 2.6;
    const safe = this.collision?.findNearestSafeGround(wx, wy, 0.6) ?? { x: wx, y: wy };
    return { bus, exitPos: { x: safe.x, y: safe.y, z: this.elevation?.sample(safe.x, safe.y, 0) ?? 0 } };
  }

  getRidingStatus() {
    const bus = this.ridingBus;
    if (!bus) return null;
    const cur = bus.atStopIndex >= 0 ? this.stops[bus.atStopIndex]?.name : null;
    const next = this.stops[bus.nextStopIndex]?.name ?? '校园环线';
    return {
      busName: bus.name,
      speedKmh: Math.round(bus.speed * 3.6),
      status: bus.status,
      currentStop: cur,
      nextStop: next,
      x: bus.x,
      y: bus.y,
      z: bus.z,
      heading: bus.heading,
    };
  }

  getMapMarkers() {
    return this.buses.map(b => ({
      id: b.id,
      name: b.name,
      x: b.x,
      y: b.y,
      heading: b.heading,
      status: b.status,
      operating: this.isOperating(),
      nextStop: this.stops[b.nextStopIndex]?.short ?? '',
    }));
  }

  getStats() {
    return {
      operating: this.isOperating(),
      busCount: this.buses.length,
      stopCount: this.stops.length,
      riding: Boolean(this.ridingBus),
      clock: this.clock.format(),
    };
  }
}
