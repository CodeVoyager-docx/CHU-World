/**
 * 2D 圆—多边形滑动碰撞、湖泊柔性阻挡、校园电子围栏与安全落点查找。
 * 坐标与校园一致：+X 东、+Y 北。所有几何均为 [x, y] 点列。
 */
import { SITE_BOUNDARY_ID, SPAWN_POINT } from '../world/constants.js';

const EPS = 1e-8;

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
  let ex = edge.bx - edge.ax;
  let ey = edge.by - edge.ay;
  const len = Math.hypot(ex, ey) || 1;
  // 边的两个法向中，指向多边形外部的那一个。
  const n1x = -ey / len, n1y = ex / len;
  const probe = 0.03;
  if (!pointInPolygon(edge.x + n1x * probe, edge.y + n1y * probe, poly)) return [n1x, n1y];
  return [-n1x, -n1y];
}

/**
 * 计算半径为 radius 的圆与实心多边形（含孔洞）的碰撞。
 * 返回推离后的圆心和推离法线；未相交返回 null。
 */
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
    // 把圆心推到边界外侧 radius 处。内点沿“当前点 -> 最近边界点”的方向即为向外。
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
  constructor({ buildings = [], waters = [], boundary = null, cellSize = 64, fallback = SPAWN_POINT } = {}) {
    this.cellSize = cellSize;
    this.colliders = [];
    this.grid = new Map();
    this.boundary = toPolygon(boundary);
    this.boundaryEdge = null;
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
    // 从边界外侧回到校园内侧；保留少量身体半径，贴边时不会抖动。
    const inset = Math.min(0.55, radius * 0.45 + 0.04);
    return {
      x: near.x - ox * inset,
      y: near.y - oy * inset,
      hit: true,
      normal: [-ox, -oy],
    };
  }

  /** 单点推离：先解决建筑/水体，再夹回校园轮廓，最多迭代 5 轮。 */
  resolvePoint(x, y, radius = 0.55, types = ['building', 'water']) {
    let hit = false, boundaryHit = false, buildingHit = false, waterHit = false;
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
    return { x, y, hit, boundaryHit, buildingHit, waterHit, hits, normal: lastNormal };
  }

  /**
   * 以细分子步移动圆，碰到外墙时切向滑行。
   * 返回实际位移、最终位置和碰撞信息。
   */
  moveCircle(x, y, dx, dy, radius = 0.55, types = ['building', 'water']) {
    const distance = Math.hypot(dx, dy);
    if (distance < 1e-9) {
      const start = this.resolvePoint(x, y, radius, types);
      return { ...start, dx: 0, dy: 0, startX: x, startY: y };
    }
    const maxStep = Math.max(0.14, radius * 0.42);
    const steps = Math.min(72, Math.max(1, Math.ceil(distance / maxStep)));
    const stepX = dx / steps, stepY = dy / steps;
    let cx = x, cy = y;
    let hit = false, boundaryHit = false, buildingHit = false, waterHit = false;
    let normal = [0, 0];
    const hits = [];

    for (let i = 0; i < steps; i++) {
      const res = this.resolvePoint(cx + stepX, cy + stepY, radius, types);
      cx = res.x; cy = res.y;
      if (res.hit) {
        hit = true;
        boundaryHit ||= res.boundaryHit;
        buildingHit ||= res.buildingHit;
        waterHit ||= res.waterHit;
        normal = res.normal;
        if (hits.length < 24) hits.push(...res.hits.slice(0, 24 - hits.length));
      }
    }
    return {
      x: cx, y: cy, dx: cx - x, dy: cy - y,
      hit, boundaryHit, buildingHit, waterHit, normal, hits,
    };
  }

  /** 判断一个圆心是否满足建筑/水体安全边距，并位于校园围栏内。 */
  isSafe(x, y, margin = 1.5) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (!this.isInsideBoundary(x, y)) return false;
    if (this.boundary && this.distanceToBoundary(x, y) < 0.06) return false;
    const nearby = this.query(x, y, margin + 0.5);
    for (const collider of nearby) {
      if (polygonCollision(x, y, margin, collider.polygon)) return false;
    }
    return true;
  }

  /**
   * 数学级安全落点：先取原点，若不安全则按递增半径的 24 向环形搜索。
   * 结果保证位于建筑外、湖面外、校园轮廓内。
   */
  findNearestSafeGround(x, y, margin = 1.5) {
    const safeMargin = Number.isFinite(margin) ? Math.max(0.1, margin) : 1.5;
    let sx = Number.isFinite(x) ? x : this.fallback.x;
    let sy = Number.isFinite(y) ? y : this.fallback.y;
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

    // 极端的自定义世界兜底：围绕校园轮廓质心继续寻找。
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

  /** 便于 UI 判定建筑内外的只读查询。 */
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

export function createCollisionWorld(metaOrData, options = {}) {
  const data = metaOrData?.data ?? metaOrData ?? {};
  const features = data.features ?? [];
  const buildings = [];
  const waters = [];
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
      if (poly) buildings.push({ id: feature.id, name: props.name ?? '', polygon: poly });
    } else if (props.natural === 'water') {
      const poly = featurePolygon(feature);
      if (poly) waters.push({ id: feature.id, name: props.name ?? '水面', polygon: poly });
    }
  }
  return new CollisionWorld({ buildings, waters, boundary, ...options });
}
