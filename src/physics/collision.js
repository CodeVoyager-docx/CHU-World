/**
 * 2D 圆—多边形滑动碰撞、湖泊柔性阻挡、校园电子围栏、动态停放车辆障碍、
 * 室内外墙约束与真实校道入口安全落点查找。
 * 坐标与校园一致：+X 东、+Y 北。所有几何均为 [x, y] 点列。
 */
import { SITE_BOUNDARY_ID, SPAWN_POINT } from '../world/constants.js';

const EPS = 1e-8;
const DRIVABLE_HIGHWAYS = new Set(['residential', 'service', 'pedestrian', 'footway', 'unclassified', 'tertiary', 'secondary', 'path']);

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
  constructor({ buildings = [], waters = [], boundary = null, roadPoints = [], cellSize = 64, fallback = SPAWN_POINT } = {}) {
    this.cellSize = cellSize;
    this.colliders = [];
    this.grid = new Map();
    this.obstacles = new Map(); // id -> { id, x, y, radius, enabled }
    this.obstacleGrid = new Map();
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
    this._indexRoadPoints();
  }

  attachBvh(bvhCollider) {
    this.bvh = bvhCollider ?? null;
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

  /** 注册静态停放汽车等圆形障碍物，支持随开走/归位开关碰撞。 */
  setObstacle(id, x, y, radius = 1.9, enabled = true) {
    const existing = this.obstacles.get(id);
    if (existing) {
      existing.x = x;
      existing.y = y;
      existing.radius = radius;
      existing.enabled = enabled;
      return existing;
    }
    const obs = { id, x, y, radius, enabled };
    this.obstacles.set(id, obs);
    const key = `${Math.floor(x / this.cellSize)},${Math.floor(y / this.cellSize)}`;
    let bucket = this.obstacleGrid.get(key);
    if (!bucket) this.obstacleGrid.set(key, (bucket = []));
    bucket.push(obs);
    return obs;
  }

  setObstacleEnabled(id, enabled) {
    const obs = this.obstacles.get(id);
    if (obs) obs.enabled = Boolean(enabled);
  }

  addCollider(type, item) {
    const polygon = toPolygon(item.polygon ?? item.coordinates ?? item.poly ?? item);
    if (!polygon) return null;
    const bounds = polygonBounds(polygon);
    const collider = {
      type,
      id: item.id ?? null,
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
    const x0 = Math.floor((x - radius - 3) / size), x1 = Math.floor((x + radius + 3) / size);
    const y0 = Math.floor((y - radius - 3) / size), y1 = Math.floor((y + radius + 3) / size);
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

  _enforceBoundary(x, y, radius) {
    if (!this.boundary) return { x, y, hit: false };
    if (pointInPolygon(x, y, this.boundary)) return { x, y, hit: false };
    const near = closestPointOnPolygon(x, y, this.boundary);
    let ox = x - near.x, oy = y - near.y;
    let d = Math.hypot(ox, oy);
    if (d < 1e-7) {
      [ox, oy] = edgeOutwardNormal(x, y, this.boundary, near);
      d = 1;
    } else {
      ox /= d; oy /= d;
    }
    const inset = Math.min(0.55, radius * 0.45 + 0.04);
    return {
      x: near.x - ox * inset,
      y: near.y - oy * inset,
      hit: true,
      normal: [-ox, -oy],
    };
  }

  resolvePoint(x, y, radius = 0.45, types = ['building', 'water'], footZ = 0, options = {}) {
    let hit = false, boundaryHit = false, buildingHit = false, waterHit = false, obstacleHit = false;
    const hits = [];
    let lastNormal = [0, 0];

    for (let pass = 0; pass < 5; pass++) {
      let moved = false;
      const nearby = this.query(x, y, radius + 1.5, types);
      for (const collider of nearby) {
        if (!types.includes(collider.type)) continue;
        const hitResult = polygonCollision(x, y, radius, collider.polygon);
        if (!hitResult) continue;
        x = hitResult.x;
        y = hitResult.y;
        moved = true;
        hit = true;
        lastNormal = [hitResult.nx, hitResult.ny];
        if (collider.type === 'building') buildingHit = true;
        if (collider.type === 'water') waterHit = true;
        if (hits.length < 24) hits.push({ type: collider.type, id: collider.id, name: collider.name, nx: hitResult.nx, ny: hitResult.ny });
      }

      if (!options.ignoreObstacles) {
        for (const obs of this._queryObstacles(x, y, radius)) {
          const dx = x - obs.x;
          const dy = y - obs.y;
          const minDist = radius + obs.radius;
          const d = Math.hypot(dx, dy);
          if (d < minDist) {
            const nx = d > 1e-5 ? dx / d : 1;
            const ny = d > 1e-5 ? dy / d : 0;
            x = obs.x + nx * (minDist + 0.01);
            y = obs.y + ny * (minDist + 0.01);
            moved = true;
            hit = true;
            obstacleHit = true;
            lastNormal = [nx, ny];
          }
        }
      }

      const bounded = this._enforceBoundary(x, y, radius);
      if (bounded.hit) {
        x = bounded.x;
        y = bounded.y;
        moved = true;
        hit = true;
        boundaryHit = true;
        lastNormal = bounded.normal;
      }
      if (!moved) break;
    }

    // 叠加 three-mesh-bvh 3D 胶囊体精细碰撞（排除门洞/异形弧墙穿模）
    if (this.bvh?.ready && options.useBvh !== false && footZ > -2 && footZ < 20) {
      const bvhRes = this.bvh.resolveCapsule(x, y, footZ, Math.min(radius, 0.55), options.height ?? 1.65);
      if (bvhRes.hit) {
        // 避免 BVH 把点反推进 2D 建筑内部
        if (!this.containsBuilding(bvhRes.x, bvhRes.y)) {
          x = bvhRes.x;
          y = bvhRes.y;
          hit = true;
          buildingHit = true;
        }
      }
    }

    return { x, y, hit, boundaryHit, buildingHit, waterHit, obstacleHit, hits, normal: lastNormal };
  }

  moveCircle(x, y, dx, dy, radius = 0.45, types = ['building', 'water'], footZ = 0, options = {}) {
    const distance = Math.hypot(dx, dy);
    if (distance < 1e-9) {
      const start = this.resolvePoint(x, y, radius, types, footZ, options);
      return { ...start, dx: 0, dy: 0, startX: x, startY: y };
    }
    const maxStep = Math.max(0.14, radius * 0.42);
    const steps = Math.min(72, Math.max(1, Math.ceil(distance / maxStep)));
    const stepX = dx / steps, stepY = dy / steps;
    let cx = x, cy = y;
    let hit = false, boundaryHit = false, buildingHit = false, waterHit = false, obstacleHit = false;
    let normal = [0, 0];
    const hits = [];

    const subOpts = options.useBvh === false ? options : { ...options, useBvh: false };
    for (let i = 0; i < steps; i++) {
      const res = this.resolvePoint(cx + stepX, cy + stepY, radius, types, footZ, subOpts);
      cx = res.x; cy = res.y;
      if (res.hit) {
        hit = true;
        boundaryHit ||= res.boundaryHit;
        buildingHit ||= res.buildingHit;
        waterHit ||= res.waterHit;
        obstacleHit ||= res.obstacleHit;
        normal = res.normal;
        if (hits.length < 24) hits.push(...res.hits.slice(0, 24 - hits.length));
      }
    }
    // 仅在子步结束的最终落点执行一次 BVH 胶囊体精细推离，避免每帧重复查询 5~10 次
    if (this.bvh?.ready && options.useBvh !== false && footZ > -2 && footZ < 20) {
      const bvhRes = this.bvh.resolveCapsule(cx, cy, footZ, Math.min(radius, 0.55), options.height ?? 1.65);
      if (bvhRes.hit && !this.containsBuilding(bvhRes.x, bvhRes.y)) {
        cx = bvhRes.x;
        cy = bvhRes.y;
        hit = true;
        buildingHit = true;
      }
    }
    return {
      x: cx, y: cy, dx: cx - x, dy: cy - y,
      hit, boundaryHit, buildingHit, waterHit, obstacleHit, normal, hits,
    };
  }

  /** 室内漫游约束：限制主角活动在建筑轮廓内侧（收缩 inset 米），防止穿出外墙。 */
  constrainInsideBuilding(x, y, dx, dy, radius = 0.42, polygon = null, inset = 0.55) {
    const targetX = x + dx;
    const targetY = y + dy;
    const poly = toPolygon(polygon);
    if (!poly) return { x: targetX, y: targetY, dx, dy, hit: false };

    if (pointInPolygon(targetX, targetY, poly)) {
      const near = closestPointOnPolygon(targetX, targetY, poly);
      if (near.distance >= Math.max(radius, inset)) {
        return { x: targetX, y: targetY, dx, dy, hit: false };
      }
      // 距离内墙太近：沿内法线推回
      const nx = (targetX - near.x) / Math.max(near.distance, 1e-6);
      const ny = (targetY - near.y) / Math.max(near.distance, 1e-6);
      const px = near.x + nx * Math.max(radius, inset);
      const py = near.y + ny * Math.max(radius, inset);
      if (pointInPolygon(px, py, poly)) {
        return { x: px, y: py, dx: px - x, dy: py - y, hit: true };
      }
    }

    // 越出轮廓：尝试沿 X 或 Y 单轴滑动
    if (pointInPolygon(x + dx, y, poly)) return { x: x + dx, y, dx, dy: 0, hit: true };
    if (pointInPolygon(x, y + dy, poly)) return { x, y: y + dy, dx: 0, dy, hit: true };
    // 若起点已在轮廓内，则停在原地
    if (pointInPolygon(x, y, poly)) return { x, y, dx: 0, dy: 0, hit: true };
    // 若起点意外落在轮廓外：强行拉回最近边界内侧，绝不放行自由穿墙
    const nearOut = closestPointOnPolygon(x, y, poly);
    const [ix, iy] = edgeOutwardNormal(x, y, poly, nearOut);
    const safeDist = Math.max(radius, inset);
    const rx = nearOut.x - ix * safeDist;
    const ry = nearOut.y - iy * safeDist;
    if (pointInPolygon(rx, ry, poly)) return { x: rx, y: ry, dx: rx - x, dy: ry - y, hit: true };
    return { x: nearOut.x, y: nearOut.y, dx: nearOut.x - x, dy: nearOut.y - y, hit: true };
  }

  isSafe(x, y, margin = 1.5, options = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (!this.isInsideBoundary(x, y)) return false;
    if (this.boundary && this.distanceToBoundary(x, y) < 0.12) return false;
    const nearby = this.query(x, y, margin + 0.5);
    for (const collider of nearby) {
      if (polygonCollision(x, y, margin, collider.polygon)) return false;
    }
    if (!options.ignoreObstacles) {
      for (const obs of this._queryObstacles(x, y, margin)) {
        if (Math.hypot(x - obs.x, y - obs.y) < obs.radius + margin) return false;
      }
    }
    return true;
  }

  findNearestSafeGround(x, y, margin = 1.5) {
    const safeMargin = Number.isFinite(margin) ? Math.max(0.1, margin) : 1.5;
    const sx = Number.isFinite(x) ? x : this.fallback.x;
    const sy = Number.isFinite(y) ? y : this.fallback.y;
    if (this.isSafe(sx, sy, safeMargin)) return { x: sx, y: sy, changed: false, distance: 0, margin: safeMargin };

    const angles = 24;
    const step = 0.75;
    const maxRadius = 180;
    for (let radius = step; radius <= maxRadius; radius += step) {
      const phase = radius * 0.173;
      for (let i = 0; i < angles; i++) {
        const angle = phase + (i * Math.PI * 2) / angles;
        const cx = sx + Math.cos(angle) * radius;
        const cy = sy + Math.sin(angle) * radius;
        if (this.isSafe(cx, cy, safeMargin)) {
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
   * 真实校道入口安全落点查找（根治搜索传送穿模）：
   * 1) 优先使用原版 site.outside 精确正门坐标
   * 2) 否则沿建筑外轮廓周边查找距轮廓 2.5m~28m 的真实校道安全点
   * 3) 最后回退到外扩 findNearestSafeGround
   */
  findSafeEntranceForSite(site, margin = 2.0) {
    if (!site) return this.findNearestSafeGround(this.fallback.x, this.fallback.y, margin);
    const sx = Number(site.x) || 0;
    const sy = Number(site.y) || 0;
    const poly = toPolygon(site.polygon ?? site.poly);

    // 1. 原版自带精确正门坐标
    if (Array.isArray(site.outside) && site.outside.length >= 2) {
      const ox = Number(site.outside[0]);
      const oy = Number(site.outside[1]);
      if (this.isSafe(ox, oy, Math.min(margin, 1.35))) {
        return { x: ox, y: oy, facingYaw: Math.atan2(sx - ox, sy - oy), source: 'outside' };
      }
    }

    // 2. 在周围校道采样点中寻找离建筑外轮廓最近且安全开阔的点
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
            // 略微偏好靠近南侧（主采光/正门朝向）且贴近轮廓边缘的点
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

    // 3. 回退到外扩安全点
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
  const addedOsmIds = new Set();
  let boundary = null;

  for (const feature of features) {
    const props = feature.properties ?? {};
    if (feature.id === SITE_BOUNDARY_ID || props.amenity === 'university') {
      const poly = featurePolygon(feature);
      if (poly) boundary = poly;
      continue;
    }
    if (props.building) {
      const poly = featurePolygon(feature);
      if (poly) {
        buildings.push({ id: feature.id, name: props.name ?? '', polygon: poly });
        addedOsmIds.add(feature.id);
      }
    } else if (props.natural === 'water') {
      const poly = featurePolygon(feature);
      if (poly) waters.push({ id: feature.id, name: props.name ?? '水面', polygon: poly });
    }
  }

  // 补齐 data.info 中缺失于 props.building 的实体建筑（D23A/B、游泳馆、各校门、幼儿园等）
  const infoMap = data.info ?? {};
  for (const [sid, site] of Object.entries(infoMap)) {
    if (!site || site.group === '湖园' || site.group === '实训场地') continue;
    if (site.group === '运动空间' && !['GYM', 'SWIM', 'GRAND'].includes(sid)) continue;
    const isSplitTower = /^D23[AB]$/.test(sid);
    if (!isSplitTower && site.osmid && addedOsmIds.has(site.osmid)) continue;
    if (site.outline) {
      const poly = toPolygon(site.outline);
      if (poly) buildings.push({ id: sid, name: site.name ?? sid, polygon: poly });
      continue;
    }
    // 对校门/双塔/游泳馆补充精确近似轮廓，防止直接穿门柱或游泳馆
    if (isSplitTower) {
      buildings.push({ id: sid, name: site.name ?? sid, polygon: splitBoxPolygon(site.x, site.y, 34.2, 9.1) });
    } else if (sid === 'SWIM') {
      buildings.push({ id: sid, name: site.name ?? sid, polygon: splitBoxPolygon(site.x, site.y, 26, 17) });
    } else if (sid === 'KINDER') {
      buildings.push({ id: sid, name: site.name ?? sid, polygon: splitBoxPolygon(site.x, site.y, 18, 12) });
    } else if (sid === 'SOUTH') {
      // 南门主体为校名墙，保留东西两侧通行通道
      buildings.push({ id: sid, name: '南门校名墙', polygon: splitBoxPolygon(site.x, site.y, 14, 2.2) });
    }
  }

  // 逸夫图书馆正面大台阶两侧花岗岩护栏/侧墙，防止从台阶或二层平台边缘横向悬空跌落
  buildings.push(
    { id: 'LIB_STAIR_W', name: '逸夫图书馆台阶西护栏', polygon: toPolygon([[-14.25, 70.4], [-13.5, 70.4], [-13.5, 85.6], [-14.25, 85.6]]) },
    { id: 'LIB_STAIR_E', name: '逸夫图书馆台阶东护栏', polygon: toPolygon([[7.5, 70.4], [8.25, 70.4], [8.25, 85.6], [7.5, 85.6]]) },
  );

  const roadPoints = sampleRoadPoints(features, 4.5);
  return new CollisionWorld({ buildings, waters, boundary, roadPoints, ...options });
}
