/**
 * 统一碰撞世界（CHU-World v4）：
 * - 室外：3D BVH 为主权威（零 OSM 错位/架空连桥空气墙），内缩 2D 建筑核防高速穿空壳
 * - 排除 1951 二层连桥、北辰连桥等所有架空连桥特征
 * - 支持圆形与旋转矩形 OBB 静态/动态障碍（汽车/小白/路灯/长凳/垃圾桶/石墩/树干/单车）
 * - 支持动态 NPC 柔性分离碰撞回调 dynamicActorsProvider
 * - 东门/校园电子围栏零弹飞：inset=0.02m + 精确法线切向滑动
 */
import { SHUTTLE_STOPS, inCommunityPlaza, SITE_BOUNDARY_ID, SPAWN_POINT } from '../world/constants.js';

const EPS = 1e-8;
const DRIVABLE_HIGHWAYS = new Set(['residential', 'service', 'pedestrian', 'footway', 'unclassified', 'tertiary', 'secondary', 'path']);

// 水域轮廓包含引桥和岸边台阶。只采样真实可行走网格，不能用默认地面高度替代。
export function sampleDryDeck(bvh, x, y, footZ) {
  if (!bvh?.floorReady) return null;
  const z = bvh.sampleWalkableFloor(x, y, Math.max(footZ, 0.05), { maxStepUp: 0.75, maxStepDown: 0.45 });
  return Number.isFinite(z) && z >= 0.18 ? z : null;
}

// 架空连桥/二层连廊黑名单（绝不可作为地面实心空气墙）
const ELEVATED_BRIDGE_IDS = new Set([
  1202005654, // 1951 商业街 · 二层连桥
  1202005665, // 师生服务大厅 · 北辰连桥
  831108648,
  1202005679,
  1208298142,
  1208298143,
]);

export function normalizeRing(ring) {
  const points = [];
  for (const p of ring ?? []) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const x = Number(p[0]);
    const y = Number(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const prev = points[points.length - 1];
    if (!prev || Math.hypot(prev[0] - x, prev[1] - y) > 1e-9) points.push([x, y]);
  }
  if (points.length > 2) {
    const first = points[0];
    const last = points[points.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-9) points.pop();
  }
  return points;
}

export function toPolygon(value) {
  if (!Array.isArray(value) || !value.length) return null;
  if (Array.isArray(value[0]) && typeof value[0][0] === 'number') {
    const ring = normalizeRing(value);
    return ring.length >= 3 ? [ring] : null;
  }
  const rings = value.map(normalizeRing).filter(ring => ring.length >= 3);
  return rings.length ? rings : null;
}

export function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || EPS) + xi) inside = !inside;
  }
  return inside;
}

export function pointInPolygon(x, y, polygon) {
  if (!polygon?.length || !pointInRing(x, y, polygon[0])) return false;
  for (let i = 1; i < polygon.length; i++) if (pointInRing(x, y, polygon[i])) return false;
  return true;
}

export function polygonBounds(polygon) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of polygon) {
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { minX, minY, maxX, maxY };
}

/** 返回点到多边形所有边界线段的最近点及距离。 */
export function closestPointOnPolygon(x, y, polygon) {
  let best = {
    x: 0, y: 0, distance: Infinity,
    ax: 0, ay: 0, bx: 0, by: 0,
  };
  for (const ring of polygon) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ax = ring[j][0], ay = ring[j][1];
      const bx = ring[i][0], by = ring[i][1];
      const vx = bx - ax, vy = by - ay;
      const len2 = vx * vx + vy * vy;
      const t = len2 > EPS ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / len2)) : 0;
      const px = ax + vx * t;
      const py = ay + vy * t;
      const distance = Math.hypot(x - px, y - py);
      if (distance < best.distance) best = { x: px, y: py, distance, ax, ay, bx, by };
    }
  }
  return best;
}

function edgeOutwardNormal(x, y, poly, edge) {
  const ex = edge.bx - edge.ax;
  const ey = edge.by - edge.ay;
  const len = Math.hypot(ex, ey) || 1;
  const n1x = -ey / len, n1y = ex / len;
  const probe = 0.03;
  if (!pointInPolygon(edge.x + n1x * probe, edge.y + n1y * probe, poly)) return [n1x, n1y];
  return [-n1x, -n1y];
}

export function polygonCollision(x, y, radius, polygon) {
  const inside = pointInPolygon(x, y, polygon);
  const near = closestPointOnPolygon(x, y, polygon);
  if (!inside && near.distance >= radius - 1e-7) return null;

  let nx, ny;
  if (inside) {
    if (near.distance > 1e-7) {
      nx = (near.x - x) / near.distance;
      ny = (near.y - y) / near.distance;
    } else {
      [nx, ny] = edgeOutwardNormal(x, y, polygon, near);
    }
    let targetX = near.x + nx * (radius + 0.002);
    let targetY = near.y + ny * (radius + 0.002);
    if (pointInPolygon(targetX, targetY, polygon)) {
      const [ox, oy] = edgeOutwardNormal(x, y, polygon, near);
      nx = ox; ny = oy;
      targetX = near.x + nx * (radius + 0.002);
      targetY = near.y + ny * (radius + 0.002);
    }
    return {
      x: targetX, y: targetY, nx, ny,
      penetration: near.distance + radius,
      fromInside: true,
      nearest: near,
    };
  }

  const dist = near.distance;
  if (dist > 1e-7) {
    nx = (x - near.x) / dist;
    ny = (y - near.y) / dist;
  } else {
    [nx, ny] = edgeOutwardNormal(x, y, polygon, near);
  }
  return {
    x: near.x + nx * (radius + 0.002),
    y: near.y + ny * (radius + 0.002),
    nx, ny,
    penetration: radius - dist,
    fromInside: false,
    nearest: near,
  };
}

// 只对玩家开放车辆表面，驾驶和 NPC 避障仍使用完整车身。
function deckHeight(obs, x, y) {
  const p = obs.profile3d;
  const c = Math.cos(obs.heading), s = Math.sin(obs.heading);
  const lx = Math.abs((x - obs.x) * c - (y - obs.y) * s);
  const ly = (x - obs.x) * s + (y - obs.y) * c;
  if (lx > p.halfW || Math.abs(ly) > p.halfL) return null;
  if (lx > p.cabHalfW) return p.lowerTopZ;
  const t = Math.min(ly - p.cabMinY, p.cabMaxY - ly) / p.slopeLen;
  return p.lowerTopZ + (p.roofTopZ - p.lowerTopZ) * Math.max(0, Math.min(1, t));
}

// 车头车尾留出风挡斜面。侧面只保留座舱宽度，防止从侧窗穿入。
function blocksCabin(obs, x, y, radius, footZ) {
  const p = obs.profile3d;
  if (footZ >= p.roofTopZ - 0.14) return false;
  const c = Math.cos(obs.heading), s = Math.sin(obs.heading);
  const lx = Math.abs((x - obs.x) * c - (y - obs.y) * s);
  const ly = (x - obs.x) * s + (y - obs.y) * c;
  return Math.min(ly - p.cabMinY, p.cabMaxY - ly) >= p.slopeLen
    && Math.abs(lx - p.cabHalfW) < radius;
}

const protectedRoles = new Set(['cycle', 'drive_car', 'riding_shuttle', 'boarding_shuttle',
  'yanked', 'reclaiming', 'chase_hijacker', 'exhausted']);

function pedestrian(a) {
  return a && !a.seated && !a.hijacked && !a.ridingBus && !a.boardingBus && !a.bikeMesh && !a.carMesh
    && !a.indoor && !protectedRoles.has(a.behavior);
}

/** 圆与旋转矩形 OBB 碰撞解算。heading=0 朝 +Y，halfW 沿 +X，halfL 沿 +Y。 */
export function resolveCircleVsObb(x, y, radius, obb) {
  const ch = Math.cos(obb.heading || 0);
  const sh = Math.sin(obb.heading || 0);
  // 世界 -> OBB 局部（局部 +Y 朝 (sh, ch)，局部 +X 朝 (ch, -sh)）
  const dx = x - obb.x;
  const dy = y - obb.y;
  const lx = dx * ch - dy * sh;
  const ly = dx * sh + dy * ch;
  const hw = obb.halfW;
  const hl = obb.halfL;
  const cx = Math.max(-hw, Math.min(hw, lx));
  const cy = Math.max(-hl, Math.min(hl, ly));
  const rx = lx - cx;
  const ry = ly - cy;
  const dist = Math.hypot(rx, ry);

  if (dist >= radius) return null;

  let lnx = 0, lny = 0, depth = 0;
  if (dist > 1e-6) {
    lnx = rx / dist;
    lny = ry / dist;
    depth = radius - dist;
  } else {
    // 圆心在矩形内部：沿最近边推出
    const penX = hw - Math.abs(lx);
    const penY = hl - Math.abs(ly);
    if (penX < penY) {
      lnx = lx >= 0 ? 1 : -1;
      lny = 0;
      depth = penX + radius;
    } else {
      lnx = 0;
      lny = ly >= 0 ? 1 : -1;
      depth = penY + radius;
    }
  }

  // 局部法线 -> 世界法线
  const nx = lnx * ch + lny * sh;
  const ny = -lnx * sh + lny * ch;
  return {
    x: x + nx * (depth + 0.005),
    y: y + ny * (depth + 0.005),
    nx,
    ny,
    depth,
  };
}

function polygonCentroid(polygon) {
  const ring = polygon[0];
  let twiceArea = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j];
    const [x1, y1] = ring[i];
    const f = x0 * y1 - x1 * y0;
    twiceArea += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  if (Math.abs(twiceArea) < 1e-7) {
    const n = ring.length || 1;
    return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * twiceArea), cy / (3 * twiceArea)];
}

export class CollisionWorld {
  constructor({ buildings = [], waters = [], grassPolys = [], boundary = null, roadPoints = [], cellSize = 64, fallback = SPAWN_POINT } = {}) {
    this.cellSize = cellSize;
    this.colliders = [];
    this.grid = new Map();
    this.grassPolys = [];
    this.obstacles = new Map(); // id -> circle | obb
    this.obstacleGrid = new Map();
    this.dynamicActorsProvider = null;
    this.roadPoints = roadPoints;
    this.roadGrid = new Map();
    this.boundary = toPolygon(boundary);
    this.boundaryEdge = null;
    this.bvh = null; // 由 CampusRenderer 构建完成后挂接
    this.fallback = { x: fallback.x ?? SPAWN_POINT.x, y: fallback.y ?? SPAWN_POINT.y };

    if (this.boundary) {
      this.boundaryEdge = {
        polygon: this.boundary,
        bounds: polygonBounds(this.boundary),
        closest: (x, y) => closestPointOnPolygon(x, y, this.boundary),
        inside: (x, y) => pointInPolygon(x, y, this.boundary),
      };
    }

    for (const item of buildings ?? []) this.addCollider('building', item);
    for (const item of waters ?? []) this.addCollider('water', item);
    for (const g of grassPolys ?? []) {
      const poly = toPolygon(g.polygon ?? g);
      if (poly) this.grassPolys.push({ polygon: poly, bounds: polygonBounds(poly) });
    }
    this._indexRoadPoints();
  }

  /** 判断点是否位于草坪/花坛内部（供 NPC 生成与路径规避，防止站进 21A 草丛）。 */
  isInGrass(x, y, margin = 0.4) {
    if (inCommunityPlaza(x, y)) return false;
    for (let i = 0; i < this.grassPolys.length; i++) {
      const g = this.grassPolys[i];
      const b = g.bounds;
      if (x + margin < b.minX || x - margin > b.maxX || y + margin < b.minY || y - margin > b.maxY) continue;
      if (pointInPolygon(x, y, g.polygon)) return true;
      if (margin > 0 && closestPointOnPolygon(x, y, g.polygon).distance < margin) return true;
    }
    return false;
  }

  attachBvh(bvhCollider) {
    this.bvh = bvhCollider ?? null;
  }

  setDynamicDoorBlockers(blockers = []) {
    this.bvh?.setDynamicDoorBlockers?.(blockers);
  }

  setActivityObstaclesEnabled(mask = 0) {
    const m = Number(mask) || 0;
    for (const obs of this.obstacles.values()) {
      if (obs.activityFlag) {
        obs.enabled = (obs.activityFlag & m) !== 0;
      }
    }
  }

  setDynamicActorsProvider(fn) {
    this.dynamicActorsProvider = typeof fn === 'function' ? fn : null;
  }

  _indexRoadPoints() {
    const size = 48;
    for (const pt of this.roadPoints) {
      const key = `${Math.floor(pt[0] / size)},${Math.floor(pt[1] / size)}`;
      let bucket = this.roadGrid.get(key);
      if (!bucket) this.roadGrid.set(key, (bucket = []));
      bucket.push(pt);
    }
  }

  _obstacleBucketKey(x, y) {
    return `${Math.floor(x / this.cellSize)},${Math.floor(y / this.cellSize)}`;
  }

  _placeObstacleInGrid(obs) {
    const key = this._obstacleBucketKey(obs.x, obs.y);
    if (obs._bucketKey === key) return;
    if (obs._bucketKey) {
      const old = this.obstacleGrid.get(obs._bucketKey);
      if (old) {
        const idx = old.indexOf(obs);
        if (idx >= 0) old.splice(idx, 1);
      }
    }
    obs._bucketKey = key;
    let bucket = this.obstacleGrid.get(key);
    if (!bucket) this.obstacleGrid.set(key, (bucket = []));
    bucket.push(obs);
  }

  /** 注册圆形障碍物（汽车旧接口兼容 / 单车 / 电动车 / 路灯 / 树干 / 垃圾桶 / 石墩）。 */
  setObstacle(id, x, y, radius = 1.9, enabled = true, layer = 'default') {
    const existing = this.obstacles.get(id);
    if (existing) {
      existing.kind = 'circle';
      existing.x = x;
      existing.y = y;
      existing.radius = radius;
      existing.enabled = enabled;
      existing.layer = layer;
      this._placeObstacleInGrid(existing);
      return existing;
    }
    const obs = { id, kind: 'circle', x, y, radius, enabled, layer, _bucketKey: null };
    this.obstacles.set(id, obs);
    this._placeObstacleInGrid(obs);
    return obs;
  }

  /** 注册或更新旋转矩形 OBB 障碍物（汽车 / 小白通勤车 / 北门大巴 / 长凳 / 动态活动模型）。 */
  setObbObstacle(id, x, y, halfW, halfL, heading = 0, enabled = true, layer = 'car', activityFlag = 0, zRange = null) {
    const boundingRadius = Math.hypot(halfW, halfL);
    const existing = this.obstacles.get(id);
    if (existing) {
      existing.kind = 'obb';
      existing.x = x;
      existing.y = y;
      existing.halfW = halfW;
      existing.halfL = halfL;
      existing.heading = heading;
      existing.radius = boundingRadius;
      existing.enabled = enabled;
      existing.layer = layer;
      existing.activityFlag = Number(activityFlag) || 0;
      existing.zRange = zRange;
      this._placeObstacleInGrid(existing);
      return existing;
    }
    const obs = {
      id, kind: 'obb', x, y, halfW, halfL, heading, zRange,
      radius: boundingRadius, enabled, layer, activityFlag: Number(activityFlag) || 0, _bucketKey: null,
    };
    this.obstacles.set(id, obs);
    this._placeObstacleInGrid(obs);
    return obs;
  }

  sampleVehicleDeckHeight(x, y) {
    let best = null;
    for (const obs of this._queryObstacles(x, y, 0)) {
      if (!obs.profile3d) continue;
      const z = deckHeight(obs, x, y);
      if (z !== null && (best === null || z > best)) best = z;
    }
    return best;
  }

  // 对整车扫过的轴线做一次胶囊检测，避免多圆、多子步重复触发。
  collectPedestrians(state, footprints, shuttle, travel) {
    const hits = [];
    if (!this.dynamicActorsProvider) return hits;
    const s = Math.sin(state.heading), c = Math.cos(state.heading);
    const reach = footprints[0].offset;
    const radius = footprints[0].r;
    const front = reach + Math.max(0, -travel);
    const back = -reach - Math.max(0, travel);
    const actors = this.dynamicActorsProvider(state.x, state.y, reach + radius + Math.abs(travel) + 1);
    for (const actor of actors) {
      if (!pedestrian(actor) || actor.knockReact?.time < 1.2) continue;
      if (Math.abs((actor.z ?? 0) - state.z) > 1.6) continue;
      const dx = actor.x - state.x, dy = actor.y - state.y;
      const along = Math.max(back, Math.min(front, dx * s + dy * c));
      if (Math.hypot(dx - s * along, dy - c * along) >= radius + (actor.radius ?? 0.34)) continue;
      if (shuttle && SHUTTLE_STOPS.some(stop => Math.hypot(actor.x - stop.x, actor.y - stop.y) < 5.5)) continue;
      if (!hits.some(h => h.actor === actor)) hits.push({ actor, side: Math.sign(dx * c - dy * s) || 1 });
      if (hits.length === 8) break;
    }
    return hits;
  }

  setObstacleEnabled(id, enabled) {
    const obs = this.obstacles.get(id);
    if (obs) obs.enabled = Boolean(enabled);
  }

  removeObstacle(id) {
    const obs = this.obstacles.get(id);
    if (!obs) return;
    if (obs._bucketKey) {
      const bucket = this.obstacleGrid.get(obs._bucketKey);
      if (bucket) {
        const idx = bucket.indexOf(obs);
        if (idx >= 0) bucket.splice(idx, 1);
      }
    }
    this.obstacles.delete(id);
  }

  addCollider(type, item) {
    const polygon = toPolygon(item.polygon ?? item.coordinates ?? item.poly ?? item);
    if (!polygon) return null;
    const bounds = polygonBounds(polygon);
    const collider = {
      type,
      id: item.id ?? null,
      siteId: item.siteId ?? null,
      name: item.name ?? item.properties?.name ?? '',
      polygon,
      bounds,
      index: this.colliders.length,
    };
    this.colliders.push(collider);
    const size = this.cellSize;
    const x0 = Math.floor(bounds.minX / size), x1 = Math.floor(bounds.maxX / size);
    const y0 = Math.floor(bounds.minY / size), y1 = Math.floor(bounds.maxY / size);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = `${cx},${cy}`;
        let bucket = this.grid.get(key);
        if (!bucket) this.grid.set(key, (bucket = []));
        bucket.push(collider);
      }
    }
    return collider;
  }

  query(x, y, radius = 0, types = null) {
    const size = this.cellSize;
    const x0 = Math.floor((x - radius) / size), x1 = Math.floor((x + radius) / size);
    const y0 = Math.floor((y - radius) / size), y1 = Math.floor((y + radius) / size);
    const seen = new Set();
    const result = [];
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const bucket = this.grid.get(`${cx},${cy}`);
        if (!bucket) continue;
        for (const collider of bucket) {
          if (seen.has(collider)) continue;
          seen.add(collider);
          if (types && !types.includes(collider.type)) continue;
          const b = collider.bounds;
          if (x + radius < b.minX || x - radius > b.maxX || y + radius < b.minY || y - radius > b.maxY) continue;
          result.push(collider);
        }
      }
    }
    return result;
  }

  _queryObstacles(x, y, radius) {
    if (!this.obstacles.size) return [];
    const size = this.cellSize;
    const pad = radius + 6.0;
    const x0 = Math.floor((x - pad) / size), x1 = Math.floor((x + pad) / size);
    const y0 = Math.floor((y - pad) / size), y1 = Math.floor((y + pad) / size);
    const out = [];
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const bucket = this.obstacleGrid.get(`${cx},${cy}`);
        if (!bucket) continue;
        for (const obs of bucket) if (obs.enabled) out.push(obs);
      }
    }
    return out;
  }

  isInsideBoundary(x, y) {
    return !this.boundary || pointInPolygon(x, y, this.boundary);
  }

  distanceToBoundary(x, y) {
    if (!this.boundary) return Infinity;
    return closestPointOnPolygon(x, y, this.boundary).distance;
  }

  resolvePoint(x, y, radius = 0.45, types = ['building', 'water'], footZ = 0, options = {}) {
    let hit = false, boundaryHit = false, buildingHit = false, waterHit = false, obstacleHit = false, actorHit = false;
    const hits = [];
    let accNx = 0, accNy = 0;
    const hitActors = [];
    // P3-05：同步放宽至 108m 覆盖全校最高 91.48m 建筑屋顶
    const inBvhAltitude = footZ > -8 && footZ < 108;
    const useBvh = Boolean(this.bvh?.ready && options.useBvh !== false && inBvhAltitude);
    // P1-07：将 bvhAuthority 与本子步是否运行 runBvhNow 解耦，杜绝奇数子步复活 2D 建筑空气墙
    const bvhAuthority = options.bvhAuthority !== undefined
      ? Boolean(options.bvhAuthority)
      : Boolean(this.bvh?.ready && options.useBvh !== false && inBvhAltitude);
    // 纯 3D BVH 权威：步行/单车/多圆载具 (radius < 1.2) 或屋顶高空 (footZ >= 3.0) 跳过 2D 建筑多边形空气墙
    const skip2dBuildings = bvhAuthority && !options.useFullBuildings && (radius < 1.2 || footZ >= 3.0);

    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      const nearby = this.query(x, y, radius + 1.5, types);
      for (const collider of nearby) {
        if (!types.includes(collider.type)) continue;
        if (collider.type === 'water' && footZ >= 0.55) continue;
        if (
          skip2dBuildings
          && collider.type === 'building'
          && collider.id !== 'LIB_STAIR_W'
          && collider.id !== 'LIB_STAIR_E'
        ) continue;
        const hitResult = polygonCollision(x, y, radius, collider.polygon);
        if (!hitResult) continue;
        if (collider.type === 'water' && sampleDryDeck(this.bvh, x, y, footZ) !== null) continue;
        x = hitResult.x;
        y = hitResult.y;
        moved = true;
        hit = true;
        accNx += hitResult.nx;
        accNy += hitResult.ny;
        if (collider.type === 'building') buildingHit = true;
        if (collider.type === 'water') waterHit = true;
        if (hits.length < 24) hits.push({ type: collider.type, id: collider.id, name: collider.name, nx: hitResult.nx, ny: hitResult.ny });
      }

      if (!options.ignoreObstacles) {
        const obsList = this._queryObstacles(x, y, radius);
        for (let i = 0; i < obsList.length; i++) {
          const obs = obsList[i];
          if (options.excludeId && obs.id === options.excludeId) continue;
          if (options.excludeLayer && obs.layer === options.excludeLayer) continue;
          const p = options.playerDeck && obs.profile3d;
          if (p && footZ >= p.lowerTopZ - 0.14 && !blocksCabin(obs, x, y, radius, footZ)) continue;
          if (obs.kind === 'obb') {
            const range = obs.zRange;
            if (range && (footZ >= range.max || footZ + (options.height ?? 1.65) <= range.min)) continue;
            const res = resolveCircleVsObb(x, y, radius, obs);
            if (res) {
              x = res.x;
              y = res.y;
              moved = true;
              hit = true;
              obstacleHit = true;
              accNx += res.nx;
              accNy += res.ny;
            }
          } else {
            const dx = x - obs.x;
            const dy = y - obs.y;
            const minDist = radius + obs.radius;
            const d = Math.hypot(dx, dy);
            if (d < minDist) {
              const nx = d > 1e-5 ? dx / d : 1;
              const ny = d > 1e-5 ? dy / d : 0;
              x = obs.x + nx * (minDist + 0.008);
              y = obs.y + ny * (minDist + 0.008);
              moved = true;
              hit = true;
              obstacleHit = true;
              accNx += nx;
              accNy += ny;
            }
          }
        }
      }

      // U-15：删除边界空气墙与回拉，任意模式均可自由出校
      if (!moved) break;
    }

    // 叠加 three-mesh-bvh 3D 胶囊体精细碰撞
    if (useBvh) {
      const bvhRadius = Math.min(radius, 0.95);
      const bvhRes = this.bvh.resolveCapsule(x, y, footZ, bvhRadius, options.height ?? 1.65, {
        indoor: false,
        skipRailings: Boolean(options.skipRailings),
        flying: Boolean(options.flying),
        takeoffZ: options.takeoffZ,
        prevX: options.prevX,
        prevY: options.prevY,
      });
      if (bvhRes.hit) {
        x = bvhRes.x;
        y = bvhRes.y;
        hit = true;
        buildingHit = true;
        accNx += bvhRes.normal[0];
        accNy += bvhRes.normal[1];
      }
    }

    // 玩家汽车单独扫描行人，避免撞人反馈混入墙体法线。
    if (!options.ignoreActors && this.dynamicActorsProvider) {
      const actors = this.dynamicActorsProvider(x, y, radius + 1.2);
      const pushFactor = options.solidActors ? 1.02 : 0.72;
      const normWeight = options.solidActors ? 1.0 : 0.5;
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];
        if (
          !a
          || a.behavior === 'riding_shuttle'
          || a.behavior === 'boarding_shuttle'
          || a.behavior === 'yanked'
          || a.behavior === 'reclaiming'
          || a.ridingBus
          || a.boardingBus
        ) continue;
        if (options.knockPedestrians && (pedestrian(a) || Math.abs((a.z ?? 0) - (options.vehicleZ ?? 0)) > 1.6)) continue;
        const dx = x - a.x;
        const dy = y - a.y;
        const minDist = radius + (a.radius ?? 0.34);
        const d = Math.hypot(dx, dy);
        if (d < minDist) {
          const nx = d > 1e-5 ? dx / d : 1;
          const ny = d > 1e-5 ? dy / d : 0;
          const push = (minDist - d) * pushFactor;
          x += nx * push;
          y += ny * push;
          hit = true;
          actorHit = true;
          accNx += nx * normWeight;
          accNy += ny * normWeight;
          if (hitActors.length < 4) hitActors.push({ actor: a, nx: -nx, ny: -ny, push: minDist - d });
        }
      }
    }

    const nLen = Math.hypot(accNx, accNy);
    const normal = nLen > 1e-6 ? [accNx / nLen, accNy / nLen] : [0, 0];
    return { x, y, hit, boundaryHit, buildingHit, waterHit, obstacleHit, actorHit, hitActors, hits, normal };
  }

  moveCircle(x, y, dx, dy, radius = 0.45, types = ['building', 'water'], footZ = 0, options = {}) {
    return this._moveCircles(x, y, dx, dy, types, footZ, options, radius);
  }

  /** 汽车三圆、单车双圆，按最小半径限制子步长度。 */
  moveMultiCircle(x, y, dx, dy, heading = 0, footprints = [], types = ['building', 'water'], footZ = 0, options = {}) {
    if (!footprints?.length) return this.moveCircle(x, y, dx, dy, 0.5, types, footZ, options);
    let minRadius = Infinity;
    for (const fp of footprints) if (fp.r < minRadius) minRadius = fp.r;
    return this._moveCircles(x, y, dx, dy, types, footZ, options, minRadius, footprints, heading);
  }

  _moveCircles(x, y, dx, dy, types, footZ, options, radius, footprints = null, heading = 0) {
    if (options.flying) {
      return {
        x: x + dx, y: y + dy, dx, dy,
        hit: false, boundaryHit: false, buildingHit: false, waterHit: false, obstacleHit: false, actorHit: false,
        hitActors: [], normal: [0, 0], hits: [],
      };
    }
    const distance = Math.hypot(dx, dy);
    const stationary = distance < 1e-9;
    if (stationary && !footprints) {
      const start = this.resolvePoint(x, y, radius, types, footZ, options);
      return { ...start, dx: 0, dy: 0, startX: x, startY: y };
    }
    const maxStep = Math.max(0.16, radius * (footprints ? 0.48 : 0.46));
    const steps = stationary ? 1 : Math.min(48, Math.max(1, Math.ceil(distance / maxStep)));
    const stepX = stationary ? 0 : dx / steps;
    const stepY = stationary ? 0 : dy / steps;
    const sinH = footprints ? Math.sin(heading) : 0;
    const cosH = footprints ? Math.cos(heading) : 0;
    const count = footprints?.length ?? 1;
    const bvhEnabled = Boolean(this.bvh?.ready && options.useBvh !== false && footZ > -8 && footZ < 108);
    let cx = x, cy = y;
    let hit = false, boundaryHit = false, buildingHit = false, waterHit = false, obstacleHit = false, actorHit = false;
    let accNx = 0, accNy = 0;
    const hits = [];
    const hitActors = [];

    for (let s = 0; s < steps; s++) {
      const prevX = cx, prevY = cy;
      cx += stepX;
      cy += stepY;
      // 载具每步检查 BVH，步行长位移隔步检查，最后一步必查。
      const last = s === steps - 1;
      const useBvh = bvhEnabled && (last || !!footprints || distance <= 0.35 || s % 2 === 0);
      const ignoreActors = options.ignoreActors || !(last || (footprints && options.solidActors));
      for (let f = 0; f < count; f++) {
        const fp = footprints?.[f];
        const offX = fp ? sinH * fp.offset : 0;
        const offY = fp ? cosH * fp.offset : 0;
        const res = this.resolvePoint(cx + offX, cy + offY, fp ? fp.r : radius, types, footZ, {
          ...options, useBvh, bvhAuthority: bvhEnabled, ignoreActors,
          prevX: prevX + offX, prevY: prevY + offY,
        });
        if (footprints && !res.hit) continue;
        cx = res.x - offX;
        cy = res.y - offY;
        if (!res.hit) continue;
        hit = true;
        boundaryHit ||= res.boundaryHit;
        buildingHit ||= res.buildingHit;
        waterHit ||= res.waterHit;
        obstacleHit ||= res.obstacleHit;
        actorHit ||= res.actorHit;
        accNx += res.normal[0];
        accNy += res.normal[1];
        if (hits.length < 24) hits.push(...res.hits.slice(0, 24 - hits.length));
        for (const h of res.hitActors ?? []) {
          if (hitActors.length >= 8) break;
          if (!hitActors.some(prev => prev.actor === h.actor)) hitActors.push(h);
        }
      }
    }

    const nLen = Math.hypot(accNx, accNy);
    const normal = nLen > 1e-6 ? [accNx / nLen, accNy / nLen] : [0, 0];
    return {
      x: cx, y: cy, dx: cx - x, dy: cy - y,
      hit, boundaryHit, buildingHit, waterHit, obstacleHit, actorHit, hitActors, normal, hits,
    };
  }

  /** 室内漫游约束：v5 真实建筑以 3D BVH 为唯一墙体/家具权威（freeBvhIndoor），P1-09 补齐位移子步防冲刺穿门/薄墙。 */
  constrainInsideBuilding(x, y, dx, dy, radius = 0.32, polygon = null, inset = 0.42, footZ = 0, options = {}) {
    // 飞行模式：彻底解除室内多边形围栏与墙体空气墙，允许自由飞出阳台/楼顶并登上任意屋顶
    if (options.flying) {
      return {
        x: x + dx, y: y + dy,
        hit: false, actorHit: false, hitActors: [], normal: [0, 0],
      };
    }
    const distance = Math.hypot(dx, dy);
    const maxStep = Math.max(0.14, radius * 0.45);
    const steps = distance < 1e-9 ? 1 : Math.min(32, Math.max(1, Math.ceil(distance / maxStep)));
    const stepX = distance < 1e-9 ? 0 : dx / steps;
    const stepY = distance < 1e-9 ? 0 : dy / steps;

    let curX = x;
    let curY = y;
    let hit = false;
    let accNx = 0, accNy = 0;
    const hitActors = [];
    const useFreeBvh = Boolean(options.freeBvhIndoor && this.bvh?.ready);
    const poly = useFreeBvh ? null : toPolygon(polygon);

    for (let s = 0; s < steps; s++) {
      const prevX = curX;
      const prevY = curY;
      let targetX = curX + stepX;
      let targetY = curY + stepY;

      if (poly) {
        if (pointInPolygon(targetX, targetY, poly)) {
          const near = closestPointOnPolygon(targetX, targetY, poly);
          const minClear = Math.max(radius, inset);
          if (near.distance < minClear) {
            const nx = (targetX - near.x) / Math.max(near.distance, 1e-6);
            const ny = (targetY - near.y) / Math.max(near.distance, 1e-6);
            const px = near.x + nx * minClear;
            const py = near.y + ny * minClear;
            if (pointInPolygon(px, py, poly)) {
              targetX = px; targetY = py;
              hit = true; accNx += nx; accNy += ny;
            }
          }
        } else if (pointInPolygon(curX + stepX, curY, poly)) {
          targetX = curX + stepX; targetY = curY;
          hit = true; accNy += stepY > 0 ? -1 : 1;
        } else if (pointInPolygon(curX, curY + stepY, poly)) {
          targetX = curX; targetY = curY + stepY;
          hit = true; accNx += stepX > 0 ? -1 : 1;
        } else if (pointInPolygon(curX, curY, poly)) {
          targetX = curX; targetY = curY;
          hit = true; accNx += stepX > 0 ? -1 : 1; accNy += stepY > 0 ? -1 : 1;
        } else {
          const nearOut = closestPointOnPolygon(curX, curY, poly);
          const [ix, iy] = edgeOutwardNormal(curX, curY, poly, nearOut);
          const safeDist = Math.max(radius, inset);
          const rx = nearOut.x - ix * safeDist;
          const ry = nearOut.y - iy * safeDist;
          if (pointInPolygon(rx, ry, poly)) { targetX = rx; targetY = ry; }
          else { targetX = nearOut.x; targetY = nearOut.y; }
          hit = true; accNx -= ix; accNy -= iy;
        }
      }

      // 室内外墙/隔墙、动态教室门与家具 3D BVH 碰撞（传入 prevX/prevY 防冲刺穿门/薄墙）
      if (this.bvh && (useFreeBvh || this.bvh.indoorReady || this.bvh._dynamicDoorBlockers?.length > 0) && options.useIndoorBvh !== false) {
        const bvhR = useFreeBvh ? Math.min(radius, 0.32) : Math.min(radius, 0.34);
        const res = this.bvh.resolveCapsule(targetX, targetY, footZ, bvhR, 1.62, {
          indoor: true,
          skipRailings: Boolean(options.skipRailings),
          flying: Boolean(options.flying),
          takeoffZ: options.takeoffZ,
          prevX,
          prevY,
        });
        if (res.hit) {
          if (!poly || pointInPolygon(res.x, res.y, poly)) {
            targetX = res.x;
            targetY = res.y;
            hit = true;
            accNx += res.normal[0];
            accNy += res.normal[1];
          }
        }
      }

      curX = targetX;
      curY = targetY;
    }

    let targetX = curX;
    let targetY = curY;

    // 室内 NPC 礼让分离碰撞（修复图七狭窄走廊 NPC 挡路过不去）：
    // 缩小阻挡半径为 0.18m，反推力降至 0.12，并让被碰到的室内 NPC 主动侧身让路！
    if (!options.ignoreActors && this.dynamicActorsProvider) {
      const actors = this.dynamicActorsProvider(targetX, targetY, radius + 0.8);
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];
        const adx = targetX - a.x;
        const ady = targetY - a.y;
        const minDist = Math.min(radius, 0.30) + 0.18;
        const d = Math.hypot(adx, ady);
        if (d < minDist) {
          const nx = d > 1e-5 ? adx / d : 1;
          const ny = d > 1e-5 ? ady / d : 0;
          const overlap = minDist - d;
          const pushPlayer = overlap * 0.12;
          const candX = targetX + nx * pushPlayer;
          const candY = targetY + ny * pushPlayer;
          if (!poly || pointInPolygon(candX, candY, poly)) {
            targetX = candX;
            targetY = candY;
          }
          // NPC 礼貌侧身退让（在多边形内偏移并短暂让行）
          const npcX = a.x - nx * overlap * 0.65;
          const npcY = a.y - ny * overlap * 0.65;
          if (!poly || pointInPolygon(npcX, npcY, poly)) {
            a.x = npcX;
            a.y = npcY;
          }
          if (typeof a.pauseTimer === 'number') a.pauseTimer = Math.max(a.pauseTimer, 1.2);
          if (hitActors.length < 4) hitActors.push({ actor: a, nx: -nx, ny: -ny, push: overlap });
        }
      }
    }

    const nLen = Math.hypot(accNx, accNy);
    return {
      x: targetX, y: targetY, dx: targetX - x, dy: targetY - y,
      hit, actorHit: hitActors.length > 0, hitActors,
      normal: nLen > 1e-6 ? [accNx / nLen, accNy / nLen] : [0, 0],
    };
  }

  isSafe(x, y, margin = 1.5, options = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (!options.allowOutsideBoundary) {
      if (!this.isInsideBoundary(x, y)) return false;
      if (this.boundary && this.distanceToBoundary(x, y) < 0.12) return false;
    }
    const nearby = this.query(x, y, margin + 0.5);
    for (const collider of nearby) {
      if (polygonCollision(x, y, margin, collider.polygon)) return false;
    }
    if (!options.ignoreObstacles) {
      for (const obs of this._queryObstacles(x, y, margin)) {
        if (obs.layer === 'prop') continue;
        if (obs.layer === 'bike' && !options.checkBikes) continue;
        if (obs.layer === 'bush' && !options.checkBushes) continue;
        if (obs.kind === 'obb') {
          if (resolveCircleVsObb(x, y, margin, obs)) return false;
        } else if (Math.hypot(x - obs.x, y - obs.y) < obs.radius + margin) {
          return false;
        }
      }
    }
    return true;
  }

  findNearestSafeGround(x, y, margin = 1.5, options = {}) {
    const safeMargin = Number.isFinite(margin) ? Math.max(0.1, margin) : 1.5;
    const sx = Number.isFinite(x) ? x : this.fallback.x;
    const sy = Number.isFinite(y) ? y : this.fallback.y;
    const allowOutside = Boolean(options.allowOutsideBoundary || (this.boundary && !this.isInsideBoundary(sx, sy)));
    const safeOpts = allowOutside ? { allowOutsideBoundary: true } : {};
    const valid = (x, y) => this.isSafe(x, y, safeMargin, safeOpts) && (!options.accept || options.accept(x, y));
    if (valid(sx, sy)) return { x: sx, y: sy, changed: false, distance: 0, margin: safeMargin };

    const angles = 24;
    const step = 0.75;
    const maxRadius = 180;
    for (let radius = step; radius <= maxRadius; radius += step) {
      const phase = radius * 0.173;
      for (let i = 0; i < angles; i++) {
        const angle = phase + (i * Math.PI * 2) / angles;
        const cx = sx + Math.cos(angle) * radius;
        const cy = sy + Math.sin(angle) * radius;
        if (valid(cx, cy)) {
          return { x: cx, y: cy, changed: true, distance: radius, margin: safeMargin };
        }
      }
    }

    const centers = [];
    if (this.boundary) centers.push(polygonCentroid(this.boundary));
    centers.push([this.fallback.x, this.fallback.y], [SPAWN_POINT.x, SPAWN_POINT.y]);
    for (const [cx0, cy0] of centers) {
      if (this.isSafe(cx0, cy0, safeMargin)) return { x: cx0, y: cy0, changed: true, distance: Math.hypot(cx0 - sx, cy0 - sy), margin: safeMargin };
      for (let radius = 2; radius <= 360; radius += 2) {
        for (let i = 0; i < 32; i++) {
          const angle = (i * Math.PI * 2) / 32;
          const cx = cx0 + Math.cos(angle) * radius;
          const cy = cy0 + Math.sin(angle) * radius;
          if (this.isSafe(cx, cy, safeMargin)) {
            return { x: cx, y: cy, changed: true, distance: Math.hypot(cx - sx, cy - sy), margin: safeMargin };
          }
        }
      }
    }
    return null;
  }

  /**
   * 真实校道入口安全落点查找：
   * 1) 优先使用原版 site.outside 精确正门坐标
   * 2) 否则沿建筑外轮廓周边查找距轮廓 2.5m~34m 的真实校道安全点
   * 3) 最后回退到外扩 findNearestSafeGround
   */
  findSafeEntranceForSite(site, margin = 2.0) {
    if (!site) return this.findNearestSafeGround(this.fallback.x, this.fallback.y, margin);
    const sx = Number(site.x) || 0;
    const sy = Number(site.y) || 0;
    const poly = toPolygon(site.polygon ?? site.poly);

    if (Array.isArray(site.outside) && site.outside.length >= 2) {
      const ox = Number(site.outside[0]);
      const oy = Number(site.outside[1]);
      if (this.isSafe(ox, oy, Math.min(margin, 1.35))) {
        return { x: ox, y: oy, facingYaw: Math.atan2(sx - ox, sy - oy), source: 'outside' };
      }
    }

    if (this.roadGrid.size > 0) {
      const b = poly ? polygonBounds(poly) : { minX: sx - 25, maxX: sx + 25, minY: sy - 25, maxY: sy + 25 };
      const size = 48;
      const x0 = Math.floor((b.minX - 32) / size), x1 = Math.floor((b.maxX + 32) / size);
      const y0 = Math.floor((b.minY - 32) / size), y1 = Math.floor((b.maxY + 32) / size);
      let best = null;
      let bestScore = Infinity;

      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          const bucket = this.roadGrid.get(`${cx},${cy}`);
          if (!bucket) continue;
          for (const pt of bucket) {
            const px = pt[0], py = pt[1];
            if (poly && pointInPolygon(px, py, poly)) continue;
            const edgeDist = poly ? closestPointOnPolygon(px, py, poly).distance : Math.hypot(px - sx, py - sy);
            if (edgeDist < margin + 0.5 || edgeDist > 34) continue;
            if (!this.isSafe(px, py, margin)) continue;
            const southBias = py < sy ? -2.0 : 0;
            const score = edgeDist + southBias;
            if (score < bestScore) {
              bestScore = score;
              best = { x: px, y: py, facingYaw: Math.atan2(sx - px, sy - py), source: 'road', edgeDist };
            }
          }
        }
      }
      if (best) return best;
    }

    const fallback = this.findNearestSafeGround(sx, sy, margin);
    if (!fallback) return null;
    return {
      x: fallback.x,
      y: fallback.y,
      facingYaw: Math.atan2(sx - fallback.x, sy - fallback.y),
      source: 'fallback',
    };
  }

  containsBuilding(x, y) {
    for (const collider of this.query(x, y, 0.2, ['building'])) {
      if (pointInPolygon(x, y, collider.polygon)) return collider;
    }
    return null;
  }

  containsWater(x, y) {
    for (const collider of this.query(x, y, 0.2, ['water'])) {
      if (pointInPolygon(x, y, collider.polygon)) return collider;
    }
    return null;
  }
}

export function featurePolygon(feature) {
  if (feature?.geometry?.type !== 'Polygon') return null;
  return toPolygon(feature.geometry.coordinates);
}

function splitBoxPolygon(x, y, w, h) {
  return [[[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h], [x - w, y - h]]];
}

function sampleRoadPoints(features, stepMeters = 4.5) {
  const out = [];
  for (const f of features ?? []) {
    if (f?.geometry?.type !== 'LineString') continue;
    const hw = f.properties?.highway;
    if (!DRIVABLE_HIGHWAYS.has(hw)) continue;
    const coords = f.geometry.coordinates;
    if (!coords || coords.length < 2) continue;
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1], b = coords[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.floor(len / stepMeters));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  }
  return out;
}

export function createCollisionWorld(metaOrData, options = {}) {
  const data = metaOrData?.data ?? metaOrData ?? {};
  const features = data.features ?? [];
  const buildings = [];
  const waters = [];
  const grassPolys = [];
  const addedOsmIds = new Set();
  const infoMap = data.info ?? {};
  const siteIdByOsm = new Map();
  for (const [sid, site] of Object.entries(infoMap)) {
    if (site?.osmid != null) siteIdByOsm.set(site.osmid, sid);
  }
  let boundary = null;

  for (const feature of features) {
    const props = feature.properties ?? {};
    if (feature.id === SITE_BOUNDARY_ID || props.amenity === 'university') {
      const poly = featurePolygon(feature);
      if (poly) boundary = poly;
      continue;
    }
    if (props.building) {
      // 23 号楼原始大框还包住庭院与共享门厅。下方按 D23A / D23B 的真实轮廓分别建碰撞体。
      if (feature.id === 255697337) continue;
      // 跳过架空连桥/高架建筑（彻底消除 1951 二层连桥、北辰连桥等地面空气墙）
      if (ELEVATED_BRIDGE_IDS.has(feature.id)) continue;
      if (Number(props.layer) >= 1 && (props.bridge || /连桥/.test(props.name || ''))) continue;

      const poly = featurePolygon(feature);
      if (poly) {
        buildings.push({ id: feature.id, siteId: siteIdByOsm.get(feature.id), name: props.name ?? '', polygon: poly });
        addedOsmIds.add(feature.id);
      }
    } else if (props.natural === 'water') {
      const poly = featurePolygon(feature);
      if (poly) waters.push({ id: feature.id, name: props.name ?? '水面', polygon: poly });
    } else if (props.landuse === 'grass' || props.leisure === 'garden') {
      const poly = featurePolygon(feature);
      if (poly) grassPolys.push({ id: feature.id, polygon: poly });
    }
  }

  // 补齐 data.info 中缺失于 props.building 的实体建筑（D23A/B、游泳馆、南门校名墙、幼儿园等）
  for (const [sid, site] of Object.entries(infoMap)) {
    if (!site || site.group === '湖园' || site.group === '实训场地') continue;
    if (site.group === '运动空间' && !['GYM', 'SWIM', 'GRAND'].includes(sid)) continue;
    if (site.osmid && ELEVATED_BRIDGE_IDS.has(site.osmid)) continue;
    const isSplitTower = /^D23[AB]$/.test(sid);
    if (!isSplitTower && site.osmid && addedOsmIds.has(site.osmid)) continue;
    if (site.outline) {
      const poly = toPolygon(site.outline);
      if (poly) buildings.push({ id: sid, name: site.name ?? sid, polygon: poly });
      continue;
    }
    if (isSplitTower) {
      buildings.push({ id: sid, name: site.name ?? sid, polygon: splitBoxPolygon(site.x, site.y, 34.2, 9.1) });
    } else if (sid === 'SWIM') {
      buildings.push({ id: sid, name: site.name ?? sid, polygon: splitBoxPolygon(site.x, site.y, 26, 17) });
    } else if (sid === 'KINDER') {
      buildings.push({ id: sid, name: site.name ?? sid, polygon: splitBoxPolygon(site.x, site.y, 18, 12) });
    } else if (sid === 'SOUTH') {
      buildings.push({ id: sid, name: '南门校名墙', polygon: splitBoxPolygon(site.x, site.y, 14, 2.2) });
    }
  }

  // 逸夫图书馆正面大台阶两侧花岗岩护栏/侧墙
  buildings.push(
    { id: 'LIB_STAIR_W', name: '逸夫图书馆台阶西护栏', polygon: toPolygon([[-14.25, 70.4], [-13.5, 70.4], [-13.5, 85.6], [-14.25, 85.6]]) },
    { id: 'LIB_STAIR_E', name: '逸夫图书馆台阶东护栏', polygon: toPolygon([[7.5, 70.4], [8.25, 70.4], [8.25, 85.6], [7.5, 85.6]]) },
  );

  const roadPoints = sampleRoadPoints(features, 4.5);
  return new CollisionWorld({ buildings, waters, grassPolys, boundary, roadPoints, ...options });
}
