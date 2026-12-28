/**
 * 校园通勤车「双折门小白」环校运营系统 + 内置校园时钟。
 * - 运营时间：07:30–21:00（450 ~ 1260 分钟发车，21:00 末班发车跑完本圈回库再收车）
 * - 沿渭水真实 OSM 路网对齐官方图16 外围逆时针蓝虚线串联 8 大固定站点
 * - 复用原版高精度「白色校园摆渡车 · 双折门小白」模型驱动 5 辆动态小白
 * - 每站平滑停靠 8 秒，支持靠近按 F 乘车观光或抢车 Cos 司机，随时按 F 安全下车
 */
import * as THREE from 'three';
import { SHUTTLE_SCHEDULE, SHUTTLE_STOPS } from '../world/constants.js';
import { SHUTTLE_FOOTPRINTS } from '../physics/movement.js';
import { OUTFIT_CONFIGS, createStylizedCharacter } from './stylizedCharacter.js';

export class CampusClock {
  constructor(initialMinutes = SHUTTLE_SCHEDULE.DEFAULT_MINUTES) {
    const raw = Number(initialMinutes);
    const valid = Number.isFinite(raw) ? raw : SHUTTLE_SCHEDULE.DEFAULT_MINUTES;
    this.minutes = ((valid % 1440) + 1440) % 1440;
    this.syncRealTime = false;
    this.speedMinutesPerSec = 0.15; // 现实约 6.6 秒 = 校园 1 分钟
  }

  setMinutes(minutes) {
    const raw = Number(minutes);
    if (!Number.isFinite(raw)) return;
    this.syncRealTime = false;
    this.minutes = ((raw % 1440) + 1440) % 1440;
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
      const safeDt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
      const next = (this.minutes + safeDt * this.speedMinutesPerSec) % 1440;
      if (Number.isFinite(next)) this.minutes = next;
    }
  }

  isShuttleOperating(closeArrivalMinutes = null) {
    const first = SHUTTLE_SCHEDULE.FIRST_DEPART_MINUTES ?? SHUTTLE_SCHEDULE.OPEN_MINUTES;
    const last = SHUTTLE_SCHEDULE.LAST_DEPART_MINUTES ?? SHUTTLE_SCHEDULE.CLOSE_MINUTES;
    const end = Number.isFinite(closeArrivalMinutes) ? Math.max(last, closeArrivalMinutes) : last;
    return this.minutes >= first && this.minutes <= end;
  }

  isAcceptingNewDispatch() {
    const first = SHUTTLE_SCHEDULE.FIRST_DEPART_MINUTES ?? SHUTTLE_SCHEDULE.OPEN_MINUTES;
    const last = SHUTTLE_SCHEDULE.LAST_DEPART_MINUTES ?? SHUTTLE_SCHEDULE.CLOSE_MINUTES;
    return this.minutes >= first && this.minutes <= last;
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
  // 辅助引导点：确保西区采芹苑站 -> 南门站沿鸿翔路南段 × 金石路外环闭合（对齐图16 蓝虚线，不切修远大道中东段）
  const swCornerId = nodes.length ? nearestNode(-559.0, -230.0) : -1;
  const polyline = [];
  const stopDistances = [];
  let totalLength = 0;

  const appendSegment = seg => {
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
  };

  for (let i = 0; i < stopIds.length; i++) {
    const a = stopIds[i];
    const b = stopIds[(i + 1) % stopIds.length];
    stopDistances.push(totalLength);
    if (i === stopIds.length - 1 && swCornerId >= 0 && swCornerId !== a && swCornerId !== b && stops[i]?.id === 'sh-caiqin') {
      appendSegment(shortestPath(a, swCornerId));
      appendSegment(shortestPath(swCornerId, b));
    } else {
      appendSegment(shortestPath(a, b));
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
      ctx.fillText('运营时间 07:30–21:00 · 按 F 乘车', 28, 168);
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x163254 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.48), frameMat);
  board.position.z = 2.08;
  group.add(board);

  // P2-27：前后双面使用两块独立正立 PlaneGeometry，彻底消除 Z-up 坐标系下 +Y 背面文字倒置与镜像！
  if (tex) {
    const faceGeo = new THREE.PlaneGeometry(1.14, 0.44);
    const faceMat = new THREE.MeshBasicMaterial({ map: tex });
    const frontFace = new THREE.Mesh(faceGeo, faceMat);
    frontFace.rotation.x = Math.PI / 2;
    frontFace.position.set(0, -0.044, 2.08);
    const backFace = new THREE.Mesh(faceGeo, faceMat);
    backFace.rotation.set(Math.PI / 2, 0, Math.PI, 'ZXY');
    backFace.position.set(0, 0.044, 2.08);
    group.add(frontFace, backFace);
  }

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

export const SHUTTLE_DRIVER_SEAT = Object.freeze({
  lx: -0.41,
  ly: 1.22,
  lz: 0.44,
  yawOffset: 0,
  scale: 0.84,
});

/** Round 6 (R6-EX4)：小白车后舱 6 个米色长椅乘坐位（左右各 3 座，面向车厢通道略斜向前，透过大玻璃窗清晰可见）。 */
export const SHUTTLE_PASSENGER_SEATS = Object.freeze([
  { lx: 0.44, ly: -0.08, lz: 0.44, yawOffset: -Math.PI * 0.42, scale: 0.82 },
  { lx: -0.44, ly: -0.08, lz: 0.44, yawOffset: Math.PI * 0.42, scale: 0.82 },
  { lx: 0.44, ly: -0.82, lz: 0.44, yawOffset: -Math.PI * 0.42, scale: 0.82 },
  { lx: -0.44, ly: -0.82, lz: 0.44, yawOffset: Math.PI * 0.42, scale: 0.82 },
  { lx: 0.44, ly: -1.56, lz: 0.44, yawOffset: -Math.PI * 0.42, scale: 0.82 },
  { lx: -0.44, ly: -1.56, lz: 0.44, yawOffset: Math.PI * 0.42, scale: 0.82 },
]);

/** 根据小白车世界位姿与局部座椅定义计算乘员的精确世界坐标与朝向。 */
export function computeShuttleSeatWorldPose(bus, seat = SHUTTLE_DRIVER_SEAT) {
  const heading = Number(bus?.heading) || 0;
  const sinH = Math.sin(heading);
  const cosH = Math.cos(heading);
  const lx = seat?.lx ?? 0;
  const pitch = bus?.pitch ?? 0;
  const y = seat?.ly ?? 0;
  const lz = seat?.lz ?? 0.44;
  const ly = y * Math.cos(pitch) - lz * Math.sin(pitch);
  return {
    x: (bus?.x ?? 0) + lx * cosH + ly * sinH,
    y: (bus?.y ?? 0) - lx * sinH + ly * cosH,
    z: (bus?.z ?? 0.08) + lz * Math.cos(pitch) + y * Math.sin(pitch),
    heading: heading + (seat?.yawOffset ?? 0),
    scale: seat?.scale ?? 0.82,
  };
}

function findNearestLoopDistance(loop, x, y) {
  const pts = loop?.points;
  const cum = loop?.cumDist;
  if (!pts?.length || !cum?.length) return 0;
  let bestDist = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i][0] - x;
    const dy = pts[i][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestDist = cum[i] ?? 0;
    }
  }
  return bestDist;
}

export class ShuttleManager {
  constructor(renderer, data, collision, elevation, clock, options = {}) {
    this.renderer = renderer;
    this.scene = renderer?.scene ?? null;
    this.collision = collision;
    this.elevation = elevation;
    this.clock = clock ?? new CampusClock();
    this.onReturnNotice = options.onReturnNotice ?? null;
    this.loop = buildCampusRoadLoop(data, SHUTTLE_STOPS);
    this.stops = this.loop.stops;
    // U-25：依据实际环线周长与停站时长动态计算 21:00 末班发车跑完回库的截止分钟数
    const loopRunMin = (this.loop.totalLength / Math.max(1, SHUTTLE_SCHEDULE.CRUISE_SPEED) + this.stops.length * SHUTTLE_SCHEDULE.DWELL_SECONDS) / 60;
    this.closeArrivalMinutes = (SHUTTLE_SCHEDULE.LAST_DEPART_MINUTES ?? 1260) + Math.max(8, Math.ceil(loopRunMin));
    this._lastClockMinutes = this.clock.minutes;
    this.onLastTripAlight = options.onLastTripAlight ?? null;
    this.buses = [];
    this.signGroups = [];
    this.ridingBus = null;
    this.hijackedDrivingBus = null;
    this.night = false;
    this._yieldTargetsProvider = null;
    this._npcManager = null;
    this._passengerEventHandler = null;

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
      // P3-17：忽略飞行中或与小白高差 >= 2.8m 的目标（防彩虹桥或高空飞行逼停地面小白）
      if (t.flying) continue;
      if (Number.isFinite(t.z) && Math.abs(t.z - (bus.z ?? 0.08)) >= 2.8) continue;
      const dx = t.x - bus.x;
      const dy = t.y - bus.y;
      const fwd = dx * fx + dy * fy;
      const side = Math.abs(dx * rx + dy * ry);
      const pad = t.radius ?? 0.5;
      // P3-09：收紧侧向避让宽度（车身半宽 1.12m），防止窄路人行道 NPC 误逼停小白卡死环线
      if (fwd > 0.2 && fwd < 7.4 + pad && side < 1.55 + pad) {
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
      // Round 4：统一替换小白车司机为像素风 NPC + 司机制服（坐于左前驾驶位）
      let driverChar = null;
      if (this.scene) {
        driverChar = createStylizedCharacter({ ...OUTFIT_CONFIGS['shuttle-driver'], phaseOffset: i * 1.1 });
        driverChar.root.name = `小白像素司机-${i + 1}`;
        driverChar.root.scale.setScalar(0.84);
        this.scene.add(driverChar.root);
      }
      const busObj = {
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
        departedStopIndex: -1,
        nextStopIndex: (Math.floor((i * this.stops.length) / count) + 1) % this.stops.length,
        status: 'moving', // moving | dwelling | parked | hijacked | parked_offroute
        lastTrip: false,
        live,
        driverChar,
        trail: [{ x: pose.x, y: pose.y }],
        hijacked: false,
        controlledByPlayer: false,
        offRoutePos: null,
        offRouteTrail: [],
        parkedTimer: 0,
        passengers: [],
        stopDwellAtId: null,
        stopDwellHold: 0,
        stopServiceDoneId: null,
      };
      busObj._acceptBoardingNpc = npc => this.seatNpcPassenger(busObj, npc);
      this.buses.push(busObj);
    }
  }

  /** Round 6 (R6-EX4 / R6-EX5)：绑定 NPC 管理器以支持小白车到站接送同学与车厢实显乘员。 */
  setNpcManager(npcManager) {
    this._npcManager = npcManager ?? null;
  }

  setPassengerEventHandler(fn) {
    this._passengerEventHandler = typeof fn === 'function' ? fn : null;
  }

  /** 将一名 NPC 同学安置进小白车厢后排空余座位，实时随车渲染。 */
  seatNpcPassenger(bus, npc, stopId = null) {
    if (!bus || !npc) return false;
    if (bus.passengers.some(p => p.npc === npc)) return true;
    const reserveZeroForPlayer = this.ridingBus === bus;
    const used = new Set(bus.passengers.map(p => p.seatIndex));
    if (reserveZeroForPlayer) used.add(0);
    let freeIdx = -1;
    for (let s = 0; s < SHUTTLE_PASSENGER_SEATS.length; s++) {
      if (!used.has(s)) { freeIdx = s; break; }
    }
    if (freeIdx < 0) return false;
    npc.behavior = 'riding_shuttle';
    npc.seated = true;
    npc.ridingBus = bus;
    npc.boardingBus = null;
    const seat = SHUTTLE_PASSENGER_SEATS[freeIdx];
    bus.passengers.push({
      npc,
      seatIndex: freeIdx,
      boardedStopId: stopId ?? bus.stopDwellAtId ?? (bus.atStopIndex >= 0 ? this.stops[bus.atStopIndex]?.id : 'road'),
    });
    const pose = computeShuttleSeatWorldPose(bus, seat);
    npc.x = pose.x;
    npc.y = pose.y;
    npc.z = pose.z;
    npc.heading = pose.heading;
    if (npc.character?.root) {
      npc.character.root.scale.setScalar(pose.scale);
      npc.character.root.position.set(pose.x, pose.y, pose.z);
      npc.character.root.rotation.z = -pose.heading;
      npc.character.root.visible = bus.live ? bus.live.mesh.visible !== false : true;
    }
    this._passengerEventHandler?.({
      type: 'board',
      bus,
      npc,
      stopName: npc.boardingStopName || '校园站台',
      count: bus.passengers.length,
      capacity: SHUTTLE_PASSENGER_SEATS.length,
    });
    return true;
  }

  /** 安全让小白车内指定（或全部）NPC 乘客落回站台/路边地面。 */
  alightNpcPassengers(bus, { stopName = '站点', excludeStopId = null, maxDrop = Infinity } = {}) {
    if (!bus || !bus.passengers.length) return 0;
    const kept = [];
    let dropped = 0;
    const rx = Math.cos(bus.heading), ry = -Math.sin(bus.heading);
    const fx = Math.sin(bus.heading), fy = Math.cos(bus.heading);
    for (let i = 0; i < bus.passengers.length; i++) {
      const entry = bus.passengers[i];
      const canDrop = dropped < maxDrop && (!excludeStopId || entry.boardedStopId !== excludeStopId);
      if (!canDrop) {
        kept.push(entry);
        continue;
      }
      const offX = bus.x + rx * (2.35 + dropped * 0.45) - fx * (0.4 + dropped * 0.5);
      const offY = bus.y + ry * (2.35 + dropped * 0.45) - fy * (0.4 + dropped * 0.5);
      const safe = this.collision?.findNearestSafeGround?.(offX, offY, 0.5) ?? { x: offX, y: offY };
      entry.npc.character?.root?.rotation.set(0, 0, -bus.heading);
      this._npcManager?.releaseShuttlePassenger?.(entry.npc, { x: safe.x, y: safe.y, z: bus.z ?? 0 }, bus.heading + Math.PI * 0.5, stopName);
      dropped++;
    }
    bus.passengers = kept;
    if (dropped > 0) {
      this._passengerEventHandler?.({
        type: 'alight',
        bus,
        stopName,
        dropped,
        count: bus.passengers.length,
        capacity: SHUTTLE_PASSENGER_SEATS.length,
      });
    }
    return dropped;
  }

  /** 每帧将车厢内全部 NPC 乘客同步贴合至各自长椅座位，播放坐姿骨骼。 */
  _syncPassengersPose(bus, dt = 0.016) {
    if (!bus?.passengers?.length) return;
    const busVis = bus.live ? bus.live.mesh.visible !== false : true;
    for (let i = 0; i < bus.passengers.length; i++) {
      const entry = bus.passengers[i];
      const npc = entry.npc;
      if (!npc?.character?.root) continue;
      const seat = SHUTTLE_PASSENGER_SEATS[entry.seatIndex] ?? SHUTTLE_PASSENGER_SEATS[0];
      const pose = computeShuttleSeatWorldPose(bus, seat);
      npc.x = pose.x;
      npc.y = pose.y;
      npc.z = pose.z;
      npc.heading = pose.heading;
      npc.character.root.visible = busVis;
      if (!busVis) continue;
      npc.character.root.scale.setScalar(pose.scale);
      npc.character.root.position.set(pose.x, pose.y, pose.z);
      npc.character.root.rotation.set(bus.pitch ?? 0, 0, -bus.heading, 'ZXY');
      npc.character.root.rotateZ(-(seat.yawOffset ?? 0));
      npc.character.animate(dt, { seated: true, moving: false, onGround: true });
    }
  }

  /** Round 6 (R6-EX5)：查询距离给定坐标最近的小白站台（用于玩家 Cos 司机进站停靠接送同学）。 */
  findNearestStop(x, y, maxDist = 8.5) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < this.stops.length; i++) {
      const st = this.stops[i];
      const d = Math.hypot(st.x - x, st.y - y);
      if (d <= bestD) {
        bestD = d;
        best = { stop: st, index: i, distance: d };
      }
    }
    return best;
  }

  /** Round 6 (R6-EX5)：玩家抢车后 Cos 小白司机停靠任意站台时，自动触发同学下车与候车同学上车。 */
  updatePlayerDriverStopService(bus, dt = 0.016) {
    if (!bus || !bus.controlledByPlayer) return null;
    const near = this.findNearestStop(bus.x, bus.y, 8.5);
    if (!near) {
      bus.stopDwellAtId = null;
      bus.stopDwellHold = 0;
      bus.stopServiceDoneId = null;
      return null;
    }
    bus.stopDwellAtId = near.stop.id;
    if ((bus.speed ?? 0) <= 1.45) {
      bus.stopDwellHold = (bus.stopDwellHold ?? 0) + dt;
      if (bus.stopDwellHold >= 0.55 && bus.stopServiceDoneId !== near.stop.id) {
        bus.stopServiceDoneId = near.stop.id;
        const dropped = this.alightNpcPassengers(bus, {
          stopName: near.stop.name,
          excludeStopId: near.stop.id,
          maxDrop: 3,
        });
        const capLeft = SHUTTLE_PASSENGER_SEATS.length - bus.passengers.length;
        let recruited = [];
        if (capLeft > 0 && this._npcManager?.recruitShuttlePassengers) {
          recruited = this._npcManager.recruitShuttlePassengers(near.stop, bus, Math.min(capLeft, 3));
        }
        return { stop: near.stop, dropped, boarding: recruited.length, onboard: bus.passengers.length };
      }
    } else {
      bus.stopDwellHold = 0;
    }
    return { stop: near.stop, waitingForStop: (bus.speed ?? 0) > 1.45, onboard: bus.passengers.length };
  }

  _syncDriverPose(bus, dt = 0.016) {
    const dc = bus?.driverChar;
    if (!dc) return;
    const show = !bus.hijacked && (bus.live ? bus.live.mesh.visible !== false : true);
    dc.root.visible = show;
    if (!show) return;
    const pose = computeShuttleSeatWorldPose(bus, SHUTTLE_DRIVER_SEAT);
    dc.root.scale.setScalar(pose.scale);
    dc.root.position.set(pose.x, pose.y, pose.z);
    dc.root.rotation.z = -pose.heading;
    dc.animate(dt, { seated: true, moving: false, onGround: true });
  }

  _recordTrailPoint(list, x, y, maxLen = 28, minStep = 3.5) {
    if (!list) return;
    const last = list[list.length - 1];
    if (!last || Math.hypot(x - last.x, y - last.y) >= minStep) {
      list.push({ x, y });
      if (list.length > maxLen) list.shift();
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
    if (this.clock.isAcceptingNewDispatch()) return true;
    const m = this.clock.minutes;
    const last = SHUTTLE_SCHEDULE.LAST_DEPART_MINUTES ?? 1260;
    if (m > last && m <= this.closeArrivalMinutes) {
      return this.buses.some(b => !b.hijacked && b.status !== 'parked');
    }
    return false;
  }

  _parkBusAtDepot(bus, idx) {
    bus.speed = 0;
    bus.status = 'parked';
    bus.lastTrip = false;
    bus.dwellTimer = 0;
    bus.atStopIndex = -1;
    bus.departedStopIndex = -1;
    if (bus.passengers.length) this.alightNpcPassengers(bus, { stopName: '南门车库站' });
    const parkStop = this.stops[idx % 2 === 0 ? 0 : Math.min(2, this.stops.length - 1)];
    // 奇偶编号分停两处车库，分别按各自车数居中（5 辆时为 3 + 2）。
    const depotCount = Math.ceil((this.buses.length - idx % 2) / 2);
    const offset = (Math.floor(idx / 2) - (depotCount - 1) / 2) * 6.5;
    bus.x = parkStop.x + offset;
    bus.y = parkStop.y + (idx % 2 === 0 ? -4.2 : 4.2);
    bus.z = 0.08;
    bus.heading = 0;
    if (bus.live) bus.live.setPose(bus.x, bus.y, bus.z, bus.heading, 0, 1);
    this._syncDriverPose(bus, 0.016);
    this._syncPassengersPose(bus, 0.016);
    this.collision?.setObbObstacle?.(bus.id, bus.x, bus.y, 1.12, 2.95, bus.heading, false, 'shuttle');
  }

  update(dt, playerPos = null) {
    const nowMin = this.clock.minutes;
    const prevMin = this._lastClockMinutes ?? nowMin;
    const jumpedClock = Math.abs(nowMin - prevMin) > 2.5;
    this._lastClockMinutes = nowMin;
    const first = SHUTTLE_SCHEDULE.FIRST_DEPART_MINUTES ?? 450;
    const last = SHUTTLE_SCHEDULE.LAST_DEPART_MINUTES ?? 1260;
    const inDispatchWindow = nowMin >= first && nowMin <= last;
    const inLastTripGrace = nowMin > last && nowMin <= this.closeArrivalMinutes && !jumpedClock;
    const { totalLength } = this.loop;

    for (let i = 0; i < this.buses.length; i++) {
      const bus = this.buses[i];

      // 已被玩家抢走的小白：驾驶中由 syncHijackedBus 驱动；高速下车先惯性滑行停稳，再累计 30s 或玩家远离 >26m 自动归位恢复环线运营
      if (bus.hijacked) {
        if (bus.controlledByPlayer) {
          bus.status = 'hijacked';
          this.collision?.setObbObstacle?.(bus.id, bus.x, bus.y, 1.12, 2.95, bus.heading, false, 'shuttle');
        } else if (bus.coasting) {
          bus.status = 'coasting_offroute';
          const decel = 2.4;
          const sign = Math.sign(bus.coastSpeed) || 1;
          const absNext = Math.max(0, Math.abs(bus.coastSpeed) - decel * dt);
          bus.coastSpeed = sign * absNext;
          bus.coastSteer = (bus.coastSteer ?? 0) * Math.exp(-3.5 * dt);
          if (Math.abs(bus.coastSpeed) > 0.15 && Math.abs(bus.coastSteer) > 0.005) {
            bus.heading += bus.coastSteer * 0.55 * Math.min(1, Math.abs(bus.coastSpeed) / 5.0) * dt * sign;
          }
          const dx = Math.sin(bus.heading) * bus.coastSpeed * dt;
          const dy = Math.cos(bus.heading) * bus.coastSpeed * dt;
          // Round 9 (#1)：小白通勤车默认无敌模式，滑行期间同样自由穿墙穿人不碰撞不弹飞
          this.collision?.setObbObstacle?.(bus.id, bus.x, bus.y, 1.12, 2.95, bus.heading, false, 'shuttle');
          bus.x += dx;
          bus.y += dy;
          const inHazard = Boolean(this.collision?.containsBuilding?.(bus.x, bus.y) || this.collision?.containsWater?.(bus.x, bus.y));
          bus.z = inHazard ? 0.08 : ((this.elevation?.sample?.(bus.x, bus.y, 0) ?? 0) + 0.08);
          bus.speed = Math.abs(bus.coastSpeed);
          this._recordTrailPoint(bus.offRouteTrail, bus.x, bus.y, 48, 3.0);
          if (bus.live) bus.live.setPose(bus.x, bus.y, bus.z, bus.heading, 0, 1);
          if (Math.abs(bus.coastSpeed) < 0.15) {
            bus.coasting = false;
            bus.coastSpeed = 0;
            bus.speed = 0;
            bus.parkedTimer = 0;
            bus.status = 'parked_offroute';
          }
        } else {
          bus.status = 'parked_offroute';
          bus.speed = 0;
          bus.parkedTimer += dt;
          const distPlayer = playerPos ? Math.hypot(playerPos.x - bus.x, playerPos.y - bus.y) : 0;
          if (bus.parkedTimer >= 30 || distPlayer > 26) {
            this.returnHijackedBus(bus, true);
          } else {
            if (bus.live) bus.live.setPose(bus.x, bus.y, bus.z, bus.heading, 0, 1);
            this.collision?.setObbObstacle?.(bus.id, bus.x, bus.y, 1.12, 2.95, bus.heading, false, 'shuttle');
          }
        }
        this._syncDriverPose(bus, dt);
        if (!bus.controlledByPlayer) this._syncPassengersPose(bus, dt);
        continue;
      }

      // U-25：07:30–21:00 正常运营；21:00 后仍在途的末班车允许继续跑完本圈回到 0 号站再收车，绝不半路瞬移赶人；
      // 若滑块直跳非运营时间（如 22:00 / 06:00），立即在库停靠并安全放下在车乘客
      if (inDispatchWindow) {
        bus.lastTrip = false;
        if (bus.status === 'parked') {
          bus.status = 'moving';
          bus.speed = 0;
        }
      } else if (inLastTripGrace && bus.status !== 'parked') {
        bus.lastTrip = true;
      } else {
        const wasRidingThis = this.ridingBus === bus;
        this._parkBusAtDepot(bus, i);
        if (wasRidingThis && typeof this.onLastTripAlight === 'function') {
          this.onLastTripAlight(bus, '已到达收车时段，已安全送你下车');
        }
        continue;
      }

      if (bus.dwellTimer > 0) {
        bus.dwellTimer = Math.max(0, bus.dwellTimer - dt);
        bus.speed = 0;
        bus.status = 'dwelling';
        if (bus.dwellTimer === 0) {
          // P3-17：以 departedStopIndex 冷却标记平滑离站，彻底消除 distance+1.8 瞬移跳帧
          bus.departedStopIndex = bus.atStopIndex;
          bus.atStopIndex = -1;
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

        // 驶离上一站 > 4.5m 后解除冷却，允许绕圈再次进站
        if (bus.departedStopIndex >= 0) {
          const depStop = this.stops[bus.departedStopIndex];
          if (depStop) {
            const rawDiff = Math.abs(bus.distance - depStop.distance);
            const ringDist = Math.min(rawDiff, totalLength - rawDiff);
            if (ringDist > 4.5) bus.departedStopIndex = -1;
          } else {
            bus.departedStopIndex = -1;
          }
        }

        const checkAfter = this._nextStopInfo(bus.distance);
        const canDock = nextInfo.index !== bus.departedStopIndex;
        if (!blocked && canDock && (nextInfo.ahead <= 1.6 || (checkAfter.index !== nextInfo.index && nextInfo.ahead < 5.5))) {
          bus.distance = nextInfo.stop.distance;
          bus.speed = 0;
          // U-25：末班车跑完本圈回到 0 号南门终点站时安全收车，不再半路驱赶乘客
          if (bus.lastTrip && nextInfo.index === 0) {
            const wasRidingThis = this.ridingBus === bus;
            this._parkBusAtDepot(bus, i);
            if (wasRidingThis && typeof this.onLastTripAlight === 'function') {
              this.onLastTripAlight(bus, '末班小白已平安抵达终点收车，欢迎明日 07:30 再乘坐');
            }
            continue;
          }
          bus.dwellTimer = SHUTTLE_SCHEDULE.DWELL_SECONDS;
          bus.atStopIndex = nextInfo.index;
          bus.status = 'dwelling';
          // R6-EX4：正常运营小白到站停靠时，顺路下客并接载附近 1-2 名候车同学坐进车厢后排
          const st = this.stops[nextInfo.index];
          if (st) {
            this.alightNpcPassengers(bus, { stopName: st.name, excludeStopId: st.id, maxDrop: 2 });
            const free = SHUTTLE_PASSENGER_SEATS.length - bus.passengers.length - (this.ridingBus === bus ? 1 : 0);
            if (free > 0 && this._npcManager?.recruitShuttlePassengers) {
              this._npcManager.recruitShuttlePassengers(st, bus, Math.min(free, 2));
            }
          }
        }
      }

      const pose = samplePolyline(this.loop, bus.distance);
      bus.x = pose.x;
      bus.y = pose.y;
      bus.z = 0.08;
      bus.heading = pose.heading;
      this._recordTrailPoint(bus.trail, bus.x, bus.y, 28, 3.5);
      if (bus.live) bus.live.setPose(bus.x, bus.y, bus.z, bus.heading, 0, 1);
      this._syncDriverPose(bus, dt);
      this._syncPassengersPose(bus, dt);
      this.collision?.setObbObstacle?.(bus.id, bus.x, bus.y, 1.12, 2.95, bus.heading, false, 'shuttle');
    }
  }

  /** 寻找可乘车或可抢车的小白（P2-02 补齐 Z 高程过滤；按用户裁决取消车速限制，随时可上车/抢车）。 */
  findNearestBoardable(px, py, maxDistance = 6.2, pz = null, maxDz = 2.6) {
    if (this.ridingBus || this.hijackedDrivingBus) return null;
    let best = null;
    let bestDist = maxDistance;
    const operating = this.isOperating();
    const checkZ = Number.isFinite(pz);
    for (const bus of this.buses) {
      if (!operating && !bus.hijacked) continue;
      if (bus.controlledByPlayer) continue;
      if (checkZ && Math.abs((bus.z ?? 0.08) - pz) > maxDz) continue;
      const d = Math.hypot(bus.x - px, bus.y - py);
      if (d <= bestDist) {
        bestDist = d;
        const stopName = this.stops[bus.nextStopIndex]?.short ?? '环校线';
        best = { bus, distance: d, nextStopName: stopName, isOffRoute: bus.hijacked };
      }
    }
    return best;
  }

  /** GTA 抢走小白车：标记脱轨并交由玩家自由驾驶。 */
  hijackBus(bus) {
    if (!bus) return null;
    const wasAlreadyHijacked = Boolean(bus.hijacked);
    bus.hijacked = true;
    bus.controlledByPlayer = true;
    bus.coasting = false;
    bus.coastSpeed = 0;
    bus.status = 'hijacked';
    bus.parkedTimer = 0;
    if (!wasAlreadyHijacked) {
      bus.offRoutePos = { x: bus.x, y: bus.y };
      bus.offRouteTrail = [{ x: bus.x, y: bus.y }];
    }
    if (bus.driverChar) bus.driverChar.root.visible = false;
    this.hijackedDrivingBus = bus;
    this.collision?.setObbObstacle?.(bus.id, bus.x, bus.y, 1.12, 2.95, bus.heading, false, 'shuttle');
    return { bus, hadDriver: !wasAlreadyHijacked };
  }

  /** 自由驾驶小白车期间每帧同步车身位姿与脱轨实时轨迹。 */
  syncHijackedBus(bus, carState, dt = 1 / 60) {
    if (!bus || !carState) return;
    bus.x = carState.x;
    bus.y = carState.y;
    bus.z = (carState.z ?? 0) + 0.08;
    bus.heading = carState.heading;
    bus.speed = Math.abs(carState.speed ?? 0);
    this._recordTrailPoint(bus.offRouteTrail, bus.x, bus.y, 48, 3.0);
    bus.pitch = carState.pitch ?? 0;
    this._syncPassengersPose(bus, dt);
    bus.live?.setPose(bus.x, bus.y, bus.z, bus.heading, 0, 1, bus.pitch, carState.steer ?? 0);
  }

  /** 玩家从自由驾驶的小白车下车：支持 U-20 高速惯性滑行，停稳后再开始 30s / >26m 自动归位倒计时。 */
  releaseHijackedBus(bus = this.hijackedDrivingBus, { carrySpeed = 0, steerAngle = 0 } = {}) {
    if (!bus) return null;
    bus.pitch = 0;
    bus.controlledByPlayer = false;
    const speedNum = Number.isFinite(carrySpeed) ? carrySpeed : 0;
    const willCoast = Math.abs(speedNum) > 1.5;
    bus.coasting = willCoast;
    bus.coastSpeed = willCoast ? speedNum : 0;
    bus.coastSteer = willCoast ? Math.max(-1, Math.min(1, Number(steerAngle) || 0)) : 0;
    bus.speed = willCoast ? Math.abs(speedNum) : 0;
    bus.parkedTimer = 0;
    bus.status = willCoast ? 'coasting_offroute' : 'parked_offroute';
    if (this.hijackedDrivingBus === bus) this.hijackedDrivingBus = null;
    if (bus.live) {
      bus.live.setVisible(true);
      bus.live.setPose(bus.x, bus.y, bus.z, bus.heading, 0, 1);
    }
    this.collision?.setObbObstacle?.(bus.id, bus.x, bus.y, 1.12, 2.95, bus.heading, false, 'shuttle');
    const wx = bus.x - Math.cos(bus.heading) * 2.25;
    const wy = bus.y + Math.sin(bus.heading) * 2.25;
    const safe = this.collision?.findNearestSafeGround(wx, wy, 0.6) ?? { x: wx, y: wy };
    return { bus, coasting: willCoast, exitPos: { x: safe.x, y: safe.y, z: this.elevation?.sample(safe.x, safe.y, bus.z) ?? 0 } };
  }

  /** 脱轨小白自动归位或被原司机追上夺回，恢复原环线运营并重置像素司机上岗。 */
  returnHijackedBus(bus, notify = true, { snapToNearestLoop = false } = {}) {
    if (!bus) return;
    if (bus.passengers?.length) {
      this.alightNpcPassengers(bus, { stopName: '路边站台' });
    }
    bus.hijacked = false;
    bus.pitch = 0;
    bus.controlledByPlayer = false;
    bus.coasting = false;
    bus.coastSpeed = 0;
    bus.offRoutePos = null;
    bus.offRouteTrail = [];
    bus.parkedTimer = 0;
    bus.stopDwellAtId = null;
    bus.stopDwellHold = 0;
    bus.stopServiceDoneId = null;
    bus.speed = 0;
    bus.status = this.isOperating() ? 'moving' : 'parked';
    if (this.hijackedDrivingBus === bus) this.hijackedDrivingBus = null;
    if (snapToNearestLoop && this.loop?.points?.length) {
      bus.distance = findNearestLoopDistance(this.loop, bus.x, bus.y);
    }
    const pose = samplePolyline(this.loop, bus.distance);
    bus.x = pose.x;
    bus.y = pose.y;
    bus.z = 0.08;
    bus.heading = pose.heading;
    bus.trail = [{ x: bus.x, y: bus.y }];
    if (bus.live) {
      bus.live.setVisible(true);
      bus.live.setPose(bus.x, bus.y, bus.z, bus.heading, 0, 1);
    }
    this._syncDriverPose(bus, 0.016);
    this._syncPassengersPose(bus, 0.016);
    this.collision?.setObbObstacle?.(bus.id, bus.x, bus.y, 1.12, 2.95, bus.heading, false, 'shuttle');
    if (notify && typeof this.onReturnNotice === 'function') {
      this.onReturnNotice(`${bus.name}已回归环校路线运营`);
    }
  }

  /** Round 6 (R6-EX1)：原小白司机追上夺回小白车后，就近无缝切回环校路线继续运营。 */
  reclaimBusToRoute(bus) {
    if (!bus) return;
    this.returnHijackedBus(bus, false, { snapToNearestLoop: true });
  }

  setBusFirstPersonHidden(bus, hidden) {
    if (!bus?.live) return;
    bus.live.setVisible(!hidden);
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
    // Round 9 (#1)：小白默认无敌免碰撞，下车仍优先停靠安全地面
    this.collision?.setObbObstacle?.(bus.id, bus.x, bus.y, 1.12, 2.95, bus.heading, false, 'shuttle');
    const rx = Math.cos(bus.heading);
    const ry = -Math.sin(bus.heading);
    const rightCand = { x: bus.x + rx * 2.6, y: bus.y + ry * 2.6 };
    const leftCand = { x: bus.x - rx * 2.6, y: bus.y - ry * 2.6 };
    let chosen = rightCand;
    if (this.collision?.isSafe && !this.collision.isSafe(rightCand.x, rightCand.y, 0.55) && this.collision.isSafe(leftCand.x, leftCand.y, 0.55)) {
      chosen = leftCand;
    }
    const safe = this.collision?.findNearestSafeGround(chosen.x, chosen.y, 0.6) ?? chosen;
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
    const operating = this.isOperating();
    return this.buses.map(b => ({
      id: b.id,
      name: b.name,
      x: b.x,
      y: b.y,
      heading: b.heading,
      status: b.status,
      operating: operating || b.hijacked,
      nextStop: this.stops[b.nextStopIndex]?.short ?? '',
      trail: b.trail,
      hijacked: Boolean(b.hijacked),
      controlledByPlayer: Boolean(b.controlledByPlayer),
      passengerCount: b.passengers?.length ?? 0,
      offRoutePos: b.offRoutePos,
      offRouteTrail: b.offRouteTrail,
    }));
  }

  getStats() {
    return {
      operating: this.isOperating(),
      busCount: this.buses.length,
      hijackedCount: this.buses.filter(b => b.hijacked).length,
      stopCount: this.stops.length,
      riding: Boolean(this.ridingBus || this.hijackedDrivingBus),
      clock: this.clock.format(),
    };
  }

  dispose() {
    for (const bus of this.buses) {
      if (bus.live?.mesh) {
        this.scene?.remove?.(bus.live.mesh);
        bus.live.mesh.dispose?.();
      }
      if (bus.driverChar) {
        this.scene?.remove?.(bus.driverChar.root);
        bus.driverChar.dispose?.();
      }
      this.collision?.removeObstacle?.(bus.id);
    }
    for (const sign of this.signGroups) {
      this.scene?.remove?.(sign);
    }
    this.buses = [];
    this.signGroups = [];
  }
}
