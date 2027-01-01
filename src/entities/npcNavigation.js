/**
 * CHU-World Round 7/8 Bugfix (#5 / #6 / #8 / #10)：室内外统一 NPC 真实体积防穿模导航与空间哈希引擎。
 * 1. 动态门线 Portal（buildNpcPortals）：读取 IndoorManager 全部经核实门线（外 2.5m <-> 内 2.5m）+ 修远开放走廊。
 * 2. NpcSpatialHash（16m 空间哈希）：为千人 NPC 互斥分离、巡航汽车礼让与 getDynamicObstaclesNear 提供 O(1) 邻域查询。
 * 3. 室外统一真实体积防穿墙步进（stepOutdoorNpcMove）：
 *    - 建筑外轮廓 >= 0.85m 净距（防贴外墙立柱/窗台）、水域 >= 1.0m 净距、下沉天井与灌丛过滤；
 *    - 启用全量静态/动态障碍 OBB（ignoreObstacles: false：汽车/单车/电车/灌丛/桌椅/路灯/小白）；
 *    - 近中景单次 3D BVH 胶囊滑步（明远湖 3 道棕色护栏、折廊栏杆、1951 户外桌椅灯箱、花坛喷泉零穿模）。
 * 4. 室内 2m 可行走网格 + A* 寻路缓存（IndoorNavGrid）：
 *    - _buildStaticGrid 真实接入 indoorWallBvh/wallBvh 探针，屏蔽走廊沙发、结构柱与楼梯底板；
 *    - findPath 直线捷径逐格校验防直穿沙发/立柱；
 *    - sampleDiverseWalkableAnchors 最远点采样二维分散锚点，彻底消灭修远一维轨道化。
 */

import { onTestTrack } from './campusWalkGraph.js';
import { closestPointOnPolygon, pointInPolygon, toPolygon } from '../physics/collision.js';

function normalizeAngle(a) {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

/** 轻量 16m 空间哈希网格（零每帧数组分配，供 O(1) 邻域查询与 NPC 柔性分离）。 */
export class NpcSpatialHash {
  constructor(cellSize = 16) {
    this.cellSize = Math.max(4, cellSize);
    this.buckets = new Map();
    this._usedKeys = [];
  }

  clear() {
    for (let i = 0; i < this._usedKeys.length; i++) {
      const arr = this.buckets.get(this._usedKeys[i]);
      if (arr) arr.length = 0;
    }
    this._usedKeys.length = 0;
  }

  _key(cx, cy) {
    return `${cx},${cy}`;
  }

  insert(npc) {
    if (!npc || !Number.isFinite(npc.x) || !Number.isFinite(npc.y)) return;
    const cx = Math.floor(npc.x / this.cellSize);
    const cy = Math.floor(npc.y / this.cellSize);
    const k = this._key(cx, cy);
    let arr = this.buckets.get(k);
    if (!arr) {
      arr = [];
      this.buckets.set(k, arr);
    }
    if (arr.length === 0) this._usedKeys.push(k);
    arr.push(npc);
  }

  query(x, y, radius, out = []) {
    out.length = 0;
    const r = Math.max(0.5, radius);
    const r2 = r * r;
    const x0 = Math.floor((x - r) / this.cellSize);
    const x1 = Math.floor((x + r) / this.cellSize);
    const y0 = Math.floor((y - r) / this.cellSize);
    const y1 = Math.floor((y + r) / this.cellSize);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const arr = this.buckets.get(this._key(cx, cy));
        if (!arr || !arr.length) continue;
        for (let i = 0; i < arr.length; i++) {
          const n = arr[i];
          const dx = n.x - x;
          const dy = n.y - y;
          if (dx * dx + dy * dy <= r2) out.push(n);
        }
      }
    }
    return out;
  }
}

/** 从 IndoorManager 全部核实门线动态提取 npcPortal（门外 2.5m <-> 门内 2.5m）+ 修远开放走廊。 */
export function buildNpcPortals(indoorManager) {
  const portals = [];
  const doorMap = indoorManager?.siteDoors ?? indoorManager?.doorsBySite;
  if (!doorMap) return portals;
  const seen = new Set();
  for (const [siteId, doors] of doorMap.entries()) {
    if (!Array.isArray(doors)) continue;
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      if (typeof indoorManager._isVerifiedDoor === 'function' && !indoorManager._isVerifiedDoor(d)) continue;
      const hasOutIn = Number.isFinite(d.outX) && Number.isFinite(d.outY) && Number.isFinite(d.inX) && Number.isFinite(d.inY);
      const doorX = hasOutIn ? (d.outX + d.inX) * 0.5 : d.x;
      const doorY = hasOutIn ? (d.outY + d.inY) * 0.5 : d.y;
      if (!Number.isFinite(doorX) || !Number.isFinite(doorY)) continue;
      let ux = Number.isFinite(d.nx) ? d.nx : (Number.isFinite(d.inYaw) ? -Math.sin(d.inYaw) : 0);
      let uy = Number.isFinite(d.ny) ? d.ny : (Number.isFinite(d.inYaw) ? -Math.cos(d.inYaw) : -1);
      if (hasOutIn) {
        const ox = d.outX - d.inX;
        const oy = d.outY - d.inY;
        const ol = Math.hypot(ox, oy);
        if (ol > 1e-3) { ux = ox / ol; uy = oy / ol; }
      }
      const nLen = Math.hypot(ux, uy) || 1;
      ux /= nLen;
      uy /= nLen;
      const key = `${siteId}|${d.entryLevel ?? 1}|${Math.round(doorX)}|${Math.round(doorY)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const doorZ = d.outZ ?? d.returnPos?.z ?? 0;
      portals.push({
        id: `portal-${siteId}-${d.entryLevel ?? 1}-${i}`,
        siteId,
        entryLevel: d.entryLevel ?? 1,
        doorX,
        doorY,
        doorZ,
        nx: ux,
        ny: uy,
        outside: { x: doorX + ux * 2.5, y: doorY + uy * 2.5, z: doorZ },
        inside: { x: doorX - ux * 2.5, y: doorY - uy * 2.5, z: doorZ },
        isCorridor: false,
      });
    }
  }
  const corridorPortals = [
    { id: 'portal-WX1-corridor-s', siteId: 'WX1', entryLevel: 1, doorX: -232, doorY: 36, doorZ: 0.31, nx: 0, ny: -1, outside: { x: -232, y: 33.5, z: 0.31 }, inside: { x: -232, y: 38.5, z: 0.31 }, isCorridor: true },
    { id: 'portal-WX2-corridor-s', siteId: 'WX2', entryLevel: 1, doorX: -252, doorY: 70, doorZ: 0.31, nx: 0, ny: -1, outside: { x: -252, y: 67.5, z: 0.31 }, inside: { x: -252, y: 72.5, z: 0.31 }, isCorridor: true },
  ];
  for (const cp of corridorPortals) {
    if (!portals.some(p => p.siteId === cp.siteId && Math.hypot(p.doorX - cp.doorX, p.doorY - cp.doorY) < 4)) {
      portals.push(cp);
    }
  }
  return portals;
}

/** 找到距给定室外坐标最近的某建筑核实大门 Portal。 */
export function findNearestPortalForSite(portals, siteId, x, y, entryLevel = 1) {
  if (!Array.isArray(portals) || !portals.length) return null;
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < portals.length; i++) {
    const p = portals[i];
    if (siteId && p.siteId !== siteId) continue;
    if (entryLevel && p.entryLevel !== entryLevel) continue;
    const d = Math.hypot(p.outside.x - x, p.outside.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/**
 * 室外点位是否触碰禁区（建筑 >= buildingMargin 净距、水域 >= waterMargin 净距、下沉天井、草坪）。
 */
export function isOutdoorPointForbidden(px, py, z, collision, {
  isInSunkenPit = null,
  allowGrass = false,
  allowTrack = false,
  allowSunken = false,
  buildingMargin = 0.85,
  waterMargin = 1.0,
} = {}) {
  if (!allowSunken && (z ?? 0) >= -1.0 && isInSunkenPit?.(px, py)) return true;
  if (!collision) return false;
  if (!allowTrack && onTestTrack(px, py, collision, z)) return true;
  if (!allowGrass && collision.isInGrass?.(px, py, 0.25)) return true;
  const maxR = Math.max(buildingMargin, waterMargin);
  const near = collision.query?.(px, py, maxR + 0.1, ['building', 'water']) ?? [];
  for (let i = 0; i < near.length; i++) {
    const col = near[i];
    const req = col.type === 'water' ? waterMargin : buildingMargin;
    if (pointInPolygon(px, py, col.polygon)) return true;
    if (req > 0 && closestPointOnPolygon(px, py, col.polygon).distance < req) return true;
  }
  return false;
}

// 以一段时间内的净位移识别原地互推。只在持续停滞时查询邻居，复用已有空间哈希。
function updateCrowdDetour(npc, dt, { pedestrians, rng = Math.random }) {
  if (!pedestrians || (npc.behavior !== 'walk' && npc.behavior !== 'follow')) return;
  if (npc._stillX == null || Math.hypot(npc.x - npc._stillX, npc.y - npc._stillY) > 0.45) {
    npc._stillX = npc.x;
    npc._stillY = npc.y;
    npc._stillTime = 0;
  }
  npc._stillTime += dt;
  if (npc._stillTime <= 2.5) return;
  npc._stillTime = 0;
  let sameDirection = 0;
  for (const other of pedestrians.query(npc.x, npc.y, 2.5)) {
    if (other === npc || (other.behavior !== 'walk' && other.behavior !== 'follow')
      || Math.abs((other.z ?? 0) - (npc.z ?? 0)) > 1.2
      || Math.cos(other.heading - npc.heading) < 0.5) continue;
    if (++sameDirection < 5) continue;
    npc._detourSide = rng() < 0.5 ? -1 : 1;
    npc._detourTimer = 1.2;
    npc._crowdTurn = 1.05 + rng() * 0.65;
    npc._blockedTime = 0;
    break;
  }
}

function blockedMove(npc, dt) {
  npc._blockedTime = (npc._blockedTime ?? 0) + dt;
  const reroute = npc._blockedTime > 1.5;
  if (reroute) {
    npc._detourSide = -(npc._detourSide ?? 1);
    npc._detourTimer = 1.6;
    npc._blockedTime = 0;
  }
  return { moved: false, speed: 0, blocked: true, reroute, arrived: false };
}

/**
 * 室外统一真实体积防穿墙步进（#5 / U-12 / P2-31）：
 * - 全量检查建筑（>=0.85m 净距防贴外墙立柱）、水域（>=1.0m 净距）、下沉天井、草坪；
 * - 始终启用 CollisionWorld 静态/动态障碍 OBB（ignoreObstacles: false：汽车/单车/电车/灌丛/桌椅/路灯/小白）；
 * - 近中景（!fastOffscreen）叠加单次 3D BVH 胶囊滑步（明远湖 3 道棕色护栏、折廊栏杆、1951 户外桌椅灯箱零穿模）；
 * - 连续受阻 >1.5s 触发切向绕行方向切换，防止卡死。
 */
export function stepOutdoorNpcMove(npc, targetX, targetY, speed, dt, ctx = {}) {
  const {
    collision = null,
    isInSunkenPit = null,
    allowGrass = false,
    allowSunken = false,
    fastOffscreen = false,
    turnRate = 8,
    buildingMargin = 0.85,
    waterMargin = 1.0,
  } = ctx;

  const dx = targetX - npc.x;
  const dy = targetY - npc.y;
  const dist = Math.hypot(dx, dy);
  // 侧滑也会产生位移。只有向目标实际靠近，才重置停滞时间。
  if (fastOffscreen || dist <= 1.35) npc._goalX = null;
  else if (npc._goalX == null || Math.hypot(targetX - npc._goalX, targetY - npc._goalY) > 1 || dist < npc._goalBest - 0.5) {
    npc._goalX = targetX;
    npc._goalY = targetY;
    npc._goalBest = dist;
    npc._noProgress = 0;
  } else if ((npc._noProgress += dt) > 6) {
    npc._goalX = null;
    npc._blockedTime = 0;
    return { moved: false, speed: 0, blocked: true, reroute: true, arrived: false };
  }
  if (dist < 1e-4) {
    npc._blockedTime = 0;
    return { moved: false, speed: 0, blocked: false, arrived: true };
  }

  const radius = npc.radius ?? 0.36;
  const isCyclist = npc.behavior === 'cycle';
  const isDriver = npc.behavior === 'drive_car';
  const allowTrack = isDriver || isCyclist;
  const effBuildingMargin = isCyclist ? Math.min(buildingMargin, 0.55) : buildingMargin;
  const effWaterMargin = isCyclist ? Math.min(waterMargin, 0.70) : waterMargin;
  const stepDist = Math.min(dist, Math.max(0.1, speed) * dt);
  let dirX = dx / dist;
  let dirY = dy / dist;

  updateCrowdDetour(npc, dt, ctx);
  const crowdTurn = npc._crowdTurn;
  if ((npc._detourTimer ?? 0) > 0) {
    npc._detourTimer = Math.max(0, npc._detourTimer - dt);
    if (npc._detourTimer === 0) npc._crowdTurn = 0;
    const side = npc._detourSide ?? 1;
    const tx = -dirY * side;
    const ty = dirX * side;
    const cos = crowdTurn ? Math.cos(crowdTurn) : 0.45;
    const sin = crowdTurn ? Math.sin(crowdTurn) : 0.89;
    const bx = dirX * cos + tx * sin;
    const by = dirY * cos + ty * sin;
    const bl = Math.hypot(bx, by) || 1;
    dirX = bx / bl;
    dirY = by / bl;
  }

  const candX = npc.x + dirX * stepDist;
  const candY = npc.y + dirY * stepDist;
  const npcZ = npc.z ?? 0;

  // #8 性能关键路径：视距外隐藏/远景代理态（fastOffscreen）行走在启动期预净化的安全路网上，
  // 仅需 O(1) 建筑/水面/天井快检，彻底避免 700+ 不可见 NPC 空耗多轮 resolvePoint 与多边形距离扫描！
  if (fastOffscreen && !crowdTurn) {
    const blockedFast = (!allowSunken && npcZ >= -1.0 && isInSunkenPit?.(candX, candY))
      || (!allowTrack && onTestTrack(candX, candY, collision, npcZ))
      || Boolean(collision && (collision.containsWater?.(candX, candY) || collision.containsBuilding?.(candX, candY)));
    if (!blockedFast) {
      npc.x = candX;
      npc.y = candY;
      npc.heading = Math.atan2(dirX, dirY);
      npc._blockedTime = 0;
      return {
        moved: true,
        speed: stepDist / Math.max(1e-4, dt),
        blocked: false,
        reroute: false,
        arrived: Math.hypot(targetX - npc.x, targetY - npc.y) <= 0.35,
      };
    }
    return blockedMove(npc, dt);
  }

  const excludeId = npc.obsId || npc.cyclistObsId || null;
  const excludeLayer = isDriver ? 'car' : null;
  const forbidOpts = { isInSunkenPit, allowGrass, allowTrack, allowSunken, buildingMargin: isDriver ? 0.35 : effBuildingMargin, waterMargin: effWaterMargin };

  const resolvePhysicalPoint = (px, py) => {
    let rx = px;
    let ry = py;
    let hitAny = false;
    if (collision && typeof collision.resolvePoint === 'function') {
      const res = collision.resolvePoint(rx, ry, radius, ['building', 'water'], npcZ, {
        useBvh: false,
        useFullBuildings: true,
        ignoreObstacles: false,
        ignoreActors: true,
        excludeId,
        excludeLayer,
      });
      if (res && Number.isFinite(res.x) && Number.isFinite(res.y)) {
        rx = res.x;
        ry = res.y;
        hitAny = Boolean(res.hit);
      }
    }
    // 近中景叠加单次 3D BVH 胶囊推离：精准沿明远湖 3 道棕色护栏、折廊栏杆、1951 外摆桌椅与外墙凸柱滑步！
    if (collision?.bvh?.ready && npcZ > -6 && npcZ < 100) {
      const bvhRes = collision.bvh.resolveCapsule(rx, ry, npcZ, Math.max(0.38, radius), 1.65, {
        indoor: false,
        prevX: npc.x,
        prevY: npc.y,
      });
      if (bvhRes?.hit && Number.isFinite(bvhRes.x) && Number.isFinite(bvhRes.y)) {
        rx = bvhRes.x;
        ry = bvhRes.y;
        hitAny = true;
      }
    }
    return { x: rx, y: ry, hit: hitAny };
  };

  let finalX = candX;
  let finalY = candY;
  let slid = false;

  const solved = resolvePhysicalPoint(candX, candY);
  const solvedStep = Math.hypot(solved.x - npc.x, solved.y - npc.y);
  const solvedForbidden = isOutdoorPointForbidden(solved.x, solved.y, npcZ, collision, {
    ...forbidOpts,
    buildingMargin: Math.min(buildingMargin, 0.72),
    waterMargin: Math.min(waterMargin, 0.85),
  });

  if (!solvedForbidden && solvedStep <= stepDist * 1.65 + 0.35 && solvedStep >= stepDist * 0.16) {
    finalX = solved.x;
    finalY = solved.y;
    slid = solved.hit;
  } else {
    // 沿左右 65° 切向探测绕开障碍/栏杆/停放车
    let resolvedOk = false;
    const prefSide = npc._detourSide ?? ((npc.seed ?? 1) % 2 === 0 ? 1 : -1);
    for (const s of [prefSide, -prefSide]) {
      const ang = Math.atan2(dirX, dirY) + s * 1.12;
      const sx = npc.x + Math.sin(ang) * stepDist;
      const sy = npc.y + Math.cos(ang) * stepDist;
      const tryRes = resolvePhysicalPoint(sx, sy);
      if (
        !isOutdoorPointForbidden(tryRes.x, tryRes.y, npcZ, collision, {
          ...forbidOpts,
          buildingMargin: Math.min(buildingMargin, 0.72),
          waterMargin: Math.min(waterMargin, 0.85),
        })
        && Math.hypot(tryRes.x - npc.x, tryRes.y - npc.y) >= stepDist * 0.16
        && Math.hypot(tryRes.x - npc.x, tryRes.y - npc.y) <= stepDist * 1.65 + 0.35
      ) {
        finalX = tryRes.x;
        finalY = tryRes.y;
        resolvedOk = true;
        slid = true;
        npc._detourSide = s;
        break;
      }
    }

    if (!resolvedOk) return blockedMove(npc, dt);
  }

  const movedDist = Math.hypot(finalX - npc.x, finalY - npc.y);
  if (movedDist < stepDist * 0.12) return blockedMove(npc, dt);

  const moveHeading = Math.atan2(finalX - npc.x, finalY - npc.y);
  npc.x = finalX;
  npc.y = finalY;
  npc.heading += normalizeAngle(moveHeading - npc.heading) * (fastOffscreen ? 1 : Math.min(1, dt * turnRate));
  npc._blockedTime = slid ? Math.max(0, (npc._blockedTime ?? 0) + dt * 0.25) : 0;
  return {
    moved: true,
    speed: movedDist / Math.max(1e-4, dt),
    blocked: false,
    reroute: false,
    arrived: Math.hypot(targetX - npc.x, targetY - npc.y) <= 0.35,
  };
}

/**
 * 室内楼层 2m 网格可行走图 + A* 寻路缓存（#10 / U-12 / P1-15）：
 * - _buildStaticGrid() 真实接入 this.bvh 探针，屏蔽走廊沙发、立柱、隔墙与楼梯底板；
 * - 支持动态关闭教室门 OBB 与二维最远点锚点采样（彻底消灭修远一维轨道）。
 */
export class IndoorNavGrid {
  constructor({ walkPolygon = null, centerX = 0, centerY = 0, floorZ = 0, cellSize = 2.0, bvh = null, doorBlockers = [] } = {}) {
    this.cellSize = Math.max(1.0, cellSize);
    this.floorZ = floorZ;
    this.polygon = toPolygon(walkPolygon);
    this.bvh = bvh;
    this.doorBlockers = [];
    this._blockerVersion = 0;
    this._pathCache = new Map();

    if (this.polygon && this.polygon[0]?.length >= 3) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const ring = this.polygon[0];
      for (let i = 0; i < ring.length; i++) {
        const [px, py] = ring[i];
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      this.minX = minX - this.cellSize;
      this.maxX = maxX + this.cellSize;
      this.minY = minY - this.cellSize;
      this.maxY = maxY + this.cellSize;
    } else {
      this.minX = centerX - 24;
      this.maxX = centerX + 24;
      this.minY = centerY - 24;
      this.maxY = centerY + 24;
    }

    this.cols = Math.max(4, Math.min(96, Math.ceil((this.maxX - this.minX) / this.cellSize)));
    this.rows = Math.max(4, Math.min(96, Math.ceil((this.maxY - this.minY) / this.cellSize)));
    this._staticWalkable = new Uint8Array(this.cols * this.rows);
    this._buildStaticGrid();
    this.setDoorBlockers(doorBlockers);
  }

  _idx(c, r) {
    return r * this.cols + c;
  }

  worldToCell(x, y) {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.minX) / this.cellSize)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor((y - this.minY) / this.cellSize)));
    return [c, r];
  }

  cellToWorld(c, r) {
    return [
      this.minX + (c + 0.5) * this.cellSize,
      this.minY + (r + 0.5) * this.cellSize,
    ];
  }

  _buildStaticGrid() {
    const useBvh = Boolean(this.bvh && (this.bvh.indoorReady || this.bvh.ready));
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const [wx, wy] = this.cellToWorld(c, r);
        let ok = true;
        if (this.polygon && !pointInPolygon(wx, wy, this.polygon)) {
          ok = false;
        }
        // #10：真实接入 3D BVH 探针屏蔽室内模块化沙发、立柱、楼梯底板与隔墙！
        if (ok && useBvh) {
          const res = this.bvh.resolveCapsule(wx, wy, this.floorZ, 0.45, 1.65, { indoor: true });
          if (res?.hit && Math.hypot(res.x - wx, res.y - wy) > 0.14) {
            ok = false;
          }
        }
        this._staticWalkable[this._idx(c, r)] = ok ? 1 : 0;
      }
    }
  }

  setDoorBlockers(blockers = []) {
    const list = Array.isArray(blockers) ? blockers : [];
    const normalized = [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (!b || b.active === false) continue;
      const x = Number.isFinite(b.x) ? b.x : b.cx;
      const y = Number.isFinite(b.y) ? b.y : b.cy;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const cosY = Number.isFinite(b.cosY) ? b.cosY : Math.cos(b.yaw ?? 0);
      const sinY = Number.isFinite(b.sinY) ? b.sinY : Math.sin(b.yaw ?? 0);
      normalized.push({
        x,
        y,
        zMin: Number.isFinite(b.zMin) ? b.zMin : b.z0,
        zMax: Number.isFinite(b.zMax) ? b.zMax : b.z1,
        cosY,
        sinY,
        halfW: b.halfW ?? 0.58,
        halfD: b.halfD ?? b.halfT ?? 0.22,
      });
    }
    const sig = normalized.map(b => `${Math.round(b.x * 10)},${Math.round(b.y * 10)},${Math.round(b.halfW * 10)}`).join(';');
    if (sig === this._lastBlockerSig) return;
    this._lastBlockerSig = sig;
    this.doorBlockers = normalized;
    this._blockerVersion++;
    this._pathCache.clear();
  }

  _isBlockedByDoor(x, y, pad = 0.45) {
    for (let i = 0; i < this.doorBlockers.length; i++) {
      const b = this.doorBlockers[i];
      if (Number.isFinite(b.zMin) && this.floorZ < b.zMin - 0.5) continue;
      if (Number.isFinite(b.zMax) && this.floorZ > b.zMax + 0.5) continue;
      const dx = x - b.x;
      const dy = y - b.y;
      const lx = dx * b.cosY + dy * b.sinY;
      const ly = -dx * b.sinY + dy * b.cosY;
      const hw = b.halfW + pad;
      const hd = b.halfD + pad;
      if (Math.abs(lx) <= hw && Math.abs(ly) <= hd) return true;
    }
    return false;
  }

  segmentHitsClosedDoor(x1, y1, x2, y2, pad = 0.35) {
    if (!this.doorBlockers.length) return false;
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(2, Math.ceil(dist / 0.3));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      if (this._isBlockedByDoor(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, pad)) return true;
    }
    return false;
  }

  isCellWalkable(c, r) {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return false;
    if (!this._staticWalkable[this._idx(c, r)]) return false;
    if (this.doorBlockers.length) {
      const [wx, wy] = this.cellToWorld(c, r);
      if (this._isBlockedByDoor(wx, wy, 0.45)) return false;
    }
    return true;
  }

  /** 沿直线逐点检验网格与关门阻挡（防直线捷径横穿沙发或立柱）。 */
  _hasDirectWalkableLine(x1, y1, x2, y2) {
    if (this.segmentHitsClosedDoor(x1, y1, x2, y2, 0.35)) return false;
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(2, Math.ceil(dist / 0.9));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      if (this.polygon && !pointInPolygon(px, py, this.polygon)) return false;
      const [c, r] = this.worldToCell(px, py);
      if (!this.isCellWalkable(c, r)) return false;
    }
    return true;
  }

  _nearestWalkableCell(c0, r0) {
    if (this.isCellWalkable(c0, r0)) return [c0, r0];
    for (let rad = 1; rad <= 6; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          if (this.isCellWalkable(c0 + dc, r0 + dr)) return [c0 + dc, r0 + dr];
        }
      }
    }
    return [c0, r0];
  }

  /**
   * #10：从楼层合法可行走网格中通过最远点采样抽取二维分散漫游锚点（优先非贴墙内部格），
   * 彻底取代修远/教学楼/宿舍一维两点直线往返轨道！
   */
  sampleDiverseWalkableAnchors(centerX, centerY, maxCount = 12, maxRadius = 22) {
    const interior = [];
    const fallback = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (!this.isCellWalkable(c, r)) continue;
        const [wx, wy] = this.cellToWorld(c, r);
        if (Math.hypot(wx - centerX, wy - centerY) > maxRadius) continue;
        const openNeighbors = (this.isCellWalkable(c + 1, r) ? 1 : 0)
          + (this.isCellWalkable(c - 1, r) ? 1 : 0)
          + (this.isCellWalkable(c, r + 1) ? 1 : 0)
          + (this.isCellWalkable(c, r - 1) ? 1 : 0);
        if (openNeighbors >= 3) interior.push([wx, wy]);
        else fallback.push([wx, wy]);
      }
    }
    const pool = interior.length >= 4 ? interior : interior.concat(fallback);
    if (!pool.length) {
      return [
        [centerX - 3.0, centerY - 2.2],
        [centerX + 3.0, centerY - 1.8],
        [centerX + 2.6, centerY + 2.4],
        [centerX - 2.8, centerY + 2.0],
      ];
    }
    // 最远点贪心采样确保锚点在 X 和 Y 两个维度均匀铺开
    const chosen = [pool[0]];
    while (chosen.length < maxCount && chosen.length < pool.length) {
      let bestPt = null;
      let bestMinD = -1;
      for (let i = 0; i < pool.length; i++) {
        const pt = pool[i];
        let minD = Infinity;
        for (let j = 0; j < chosen.length; j++) {
          const d = Math.hypot(pt[0] - chosen[j][0], pt[1] - chosen[j][1]);
          if (d < minD) minD = d;
        }
        if (minD > bestMinD) {
          bestMinD = minD;
          bestPt = pt;
        }
      }
      if (!bestPt || bestMinD < 1.8) break;
      chosen.push(bestPt);
    }
    return chosen;
  }

  /** 使用 A* 在 2m 楼层可行走网格上求解避开墙体、沙发、立柱与关门的路径，并缓存结果。 */
  findPath(startX, startY, goalX, goalY) {
    if (this._hasDirectWalkableLine(startX, startY, goalX, goalY)) {
      return [[goalX, goalY]];
    }

    const [sc0, sr0] = this.worldToCell(startX, startY);
    const [gc0, gr0] = this.worldToCell(goalX, goalY);
    const [sc, sr] = this._nearestWalkableCell(sc0, sr0);
    const [gc, gr] = this._nearestWalkableCell(gc0, gr0);

    const cacheKey = `${this._blockerVersion}|${sc},${sr}->${gc},${gr}`;
    const cached = this._pathCache.get(cacheKey);
    if (cached) {
      const out = cached.slice();
      out[out.length - 1] = [goalX, goalY];
      return out;
    }

    const total = this.cols * this.rows;
    const gScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const startIdx = this._idx(sc, sr);
    const goalIdx = this._idx(gc, gr);
    gScore[startIdx] = 0;

    const open = [{ idx: startIdx, c: sc, r: sr, f: Math.hypot(gc - sc, gr - sr) }];
    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414],
    ];

    let found = false;
    let expand = 0;
    while (open.length && expand < 900) {
      expand++;
      let bestI = 0;
      for (let i = 1; i < open.length; i++) {
        if (open[i].f < open[bestI].f) bestI = i;
      }
      const cur = open.splice(bestI, 1)[0];
      if (cur.idx === goalIdx) {
        found = true;
        break;
      }
      if (closed[cur.idx]) continue;
      closed[cur.idx] = 1;

      for (let di = 0; di < dirs.length; di++) {
        const [dc, dr, cost] = dirs[di];
        const nc = cur.c + dc;
        const nr = cur.r + dr;
        if (!this.isCellWalkable(nc, nr)) continue;
        if (dc !== 0 && dr !== 0 && (!this.isCellWalkable(cur.c + dc, cur.r) || !this.isCellWalkable(cur.c, cur.r + dr))) {
          continue;
        }
        const nIdx = this._idx(nc, nr);
        if (closed[nIdx]) continue;
        const [wx1, wy1] = this.cellToWorld(cur.c, cur.r);
        const [wx2, wy2] = this.cellToWorld(nc, nr);
        if (this.segmentHitsClosedDoor(wx1, wy1, wx2, wy2, 0.32)) continue;
        const ng = gScore[cur.idx] + cost;
        if (ng < gScore[nIdx]) {
          gScore[nIdx] = ng;
          cameFrom[nIdx] = cur.idx;
          open.push({ idx: nIdx, c: nc, r: nr, f: ng + Math.hypot(gc - nc, gr - nr) });
        }
      }
    }

    if (!found) return null;

    const rev = [];
    let p = goalIdx;
    while (p !== -1 && p !== startIdx) {
      const r = Math.floor(p / this.cols);
      const c = p - r * this.cols;
      rev.push(this.cellToWorld(c, r));
      p = cameFrom[p];
    }
    rev.reverse();
    if (!rev.length) rev.push([goalX, goalY]);
    else rev[rev.length - 1] = [goalX, goalY];

    if (this._pathCache.size > 256) this._pathCache.clear();
    this._pathCache.set(cacheKey, rev);
    return rev.slice();
  }
}

/**
 * 室内 NPC 安全步进（P1-15 + U-12 + #10）：
 * - 校验楼层 walkPolygon、关闭教室门 OBB 与 indoorWallBvh 推离
 */
export function stepIndoorNpcMove(npc, targetX, targetY, speed, dt, { navGrid = null, collision = null, floorZ = 0, fastOffscreen = false } = {}) {
  const dx = targetX - npc.x;
  const dy = targetY - npc.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4) return { moved: false, speed: 0, blocked: false, arrived: true };

  const stepDist = Math.min(dist, Math.max(0.1, speed) * dt);
  let nx = npc.x + (dx / dist) * stepDist;
  let ny = npc.y + (dy / dist) * stepDist;

  if (navGrid?.segmentHitsClosedDoor?.(npc.x, npc.y, nx, ny, 0.34)) {
    return { moved: false, speed: 0, blocked: true, arrived: false };
  }

  if (navGrid?.polygon && !pointInPolygon(nx, ny, navGrid.polygon)) {
    return { moved: false, speed: 0, blocked: true, arrived: false };
  }

  if (!fastOffscreen && (collision?.bvh?.indoorReady || collision?.bvh?.ready)) {
    const res = collision.bvh.resolveCapsule(nx, ny, floorZ, npc.radius ?? 0.36, 1.65, { indoor: true });
    if (res && Number.isFinite(res.x) && Number.isFinite(res.y)) {
      if (!navGrid?.segmentHitsClosedDoor?.(npc.x, npc.y, res.x, res.y, 0.32)) {
        nx = res.x;
        ny = res.y;
      }
    }
  }

  const movedDist = Math.hypot(nx - npc.x, ny - npc.y);
  if (movedDist < stepDist * 0.1) {
    return { moved: false, speed: 0, blocked: true, arrived: false };
  }

  const moveHeading = Math.atan2(nx - npc.x, ny - npc.y);
  npc.x = nx;
  npc.y = ny;
  npc.heading += normalizeAngle(moveHeading - npc.heading) * (fastOffscreen ? 1 : Math.min(1, dt * 8));
  return {
    moved: true,
    speed: movedDist / Math.max(1e-4, dt),
    blocked: false,
    arrived: Math.hypot(targetX - npc.x, targetY - npc.y) <= 0.35,
  };
}

/** 楼梯折线控制点按进度插值 Z 高程（供多楼层楼梯通行使用）。 */
export function sampleStairPolyline(points, t) {
  if (!Array.isArray(points) || points.length === 0) return { x: 0, y: 0, z: 0 };
  if (points.length === 1) return { x: points[0][0], y: points[0][1], z: points[0][2] ?? 0 };
  const segLens = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const l = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    segLens.push(l);
    total += l;
  }
  const target = Math.max(0, Math.min(1, t)) * Math.max(1e-5, total);
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    const l = segLens[i];
    if (acc + l >= target || i === segLens.length - 1) {
      const f = l > 1e-5 ? Math.max(0, Math.min(1, (target - acc) / l)) : 0;
      const a = points[i];
      const b = points[i + 1];
      return {
        x: a[0] + (b[0] - a[0]) * f,
        y: a[1] + (b[1] - a[1]) * f,
        z: (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * f,
      };
    }
    acc += l;
  }
  const last = points[points.length - 1];
  return { x: last[0], y: last[1], z: last[2] ?? 0 };
}
