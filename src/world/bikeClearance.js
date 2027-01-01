import { walkRoadKind, WALK_ANCHOR_ROUTES } from '../entities/campusWalkGraph.js';

const HALF_W = 0.36;
const HALF_L = 0.92;
// 步行者最大靠边偏移 0.61 m 加身体半径 0.36 m
export const WALK_BIKE_CLEARANCE = 0.98;
const CLUSTER_GAP = 1.5;
const RIDEABLE = /^(共享单车|助力单车|电动单车)/;

function walkSegments(data) {
  const segs = [];
  for (const f of data?.features ?? []) {
    if (f?.geometry?.type !== 'LineString' || walkRoadKind(f.properties?.highway) !== 'sidewalk') continue;
    const p = f.geometry.coordinates;
    for (let i = 1; i < p.length; i++) segs.push([p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]]);
  }
  return segs;
}

// 车身坐标系中，矩形与线段的最近点必在端点、角点或相交处。
function blocksSegment([ax, ay, bx, by], { x, y, c, s }) {
  const u = (ax - x) * c - (ay - y) * s, v = (ax - x) * s + (ay - y) * c;
  const dx = (bx - ax) * c - (by - ay) * s, dy = (bx - ax) * s + (by - ay) * c;
  const len2 = dx * dx + dy * dy;
  const near = (a, b) => Math.max(0, Math.abs(a) - HALF_W) ** 2
    + Math.max(0, Math.abs(b) - HALF_L) ** 2 < WALK_BIKE_CLEARANCE ** 2;
  if (near(u, v) || near(u + dx, v + dy)) return true;
  if (!len2) return false;
  // 半宽、半长都小于净距，穿过矩形的长线段也必有角点落入净距。
  for (const a of [-HALF_W, HALF_W]) for (const b of [-HALF_L, HALF_L]) {
    const t = Math.max(0, Math.min(1, ((a - u) * dx + (b - v) * dy) / len2));
    if ((u + t * dx - a) ** 2 + (v + t * dy - b) ** 2 < WALK_BIKE_CLEARANCE ** 2) return true;
  }
  return false;
}

// 修远三区这排车已在路缘重新排过，周围其他单车也要避开这些实际车位。
export function xiuyuanParking(x, y) {
  if (x >= -298 && x <= -293 && y >= 19.8 && y <= 20.2) {
    return { x: -293.8, y: 20 + Math.round((x + 295.55) / 0.775) * 1.15, heading: Math.PI / 2 };
  }
}

// 车头朝局部 +Y。分离轴测试同时覆盖对向、斜放的车排。
export function intersectsBike(a, b) {
  const x = a.x - b.x, y = a.y - b.y;
  if (x * x + y * y >= 4) return false;
  const c = Math.abs(a.c * b.c + a.s * b.s), s = Math.abs(a.c * b.s - a.s * b.c);
  const w = HALF_W * (1 + c) + HALF_L * s, l = HALF_L * (1 + c) + HALF_W * s;
  return Math.abs(x * a.c - y * a.s) < w && Math.abs(x * a.s + y * a.c) < l &&
    Math.abs(x * b.c - y * b.s) < w && Math.abs(x * b.s + y * b.c) < l;
}

// 整排平移时，原有的斜放角度会让相邻车辆互相穿入。
// 沿车排最远两点的法向摆正车身，保留各车原先的朝向一侧。
function parkRow(row) {
  const overlaps = list => list.some((a, i) => list.slice(i + 1).some(b => intersectsBike(a, b)));
  if (!overlaps(row)) return row;
  let width = 0, u = 0, v = 0;
  for (const a of row) for (const b of row) {
    const dx = a.x - b.x, dy = a.y - b.y;
    const d = Math.hypot(dx, dy);
    if (d > width) { width = d; u = dx / d; v = -dy / d; }
  }
  if (!width) return null;
  const straight = row.map(b => {
    const sign = u * b.c + v * b.s < 0 ? -1 : 1;
    return { ...b, c: u * sign, s: v * sign };
  });
  return overlaps(straight) ? null : straight;
}

// 旧接口仅平移车位。只有同步保存并应用旋角的三维标定流程才允许整排摆正。
export function planBikeClearance(meta, collision, excluded = new Set(), { alignRows = false, accepts } = {}) {
  const segs = walkSegments(meta.data);
  for (const r of WALK_ANCHOR_ROUTES) for (let i = 1; i < r.length; i++) segs.push([r[i - 1][0], r[i - 1][1], r[i][0], r[i][1]]);
  const bikes = [];
  for (const [j, spec] of (meta.items ?? []).entries()) {
    if (spec.g !== 'bike' || !RIDEABLE.test(spec.name || '')) continue;
    for (const [ti, t] of (spec.t ?? []).entries()) {
      const id = `${j}:${ti}`;
      if (excluded.has(id)) continue;
      const { x, y, heading } = xiuyuanParking(t[0], t[1]) ?? { x: t[0], y: t[1], heading: -(Number(t[3]) || 0) };
      bikes.push({ id, x, y, c: Math.cos(heading), s: Math.sin(heading) });
    }
  }
  // 预筛最大位移 8m 内的候选线段，找车位时无需反复扫描全校路网。
  for (const b of bikes) {
    b.near = segs.filter(([ax, ay, bx, by]) => b.x > Math.min(ax, bx) - 11 && b.x < Math.max(ax, bx) + 11
      && b.y > Math.min(ay, by) - 11 && b.y < Math.max(ay, by) + 11);
    b.blocked = b.near.find(seg => blocksSegment(seg, b));
  }
  const moves = new Map();
  const unresolved = [];
  const park = ({ id, x, y, c, s }) => moves.set(id, alignRows ? { x, y, c, s } : { x, y });
  const seen = new Set();
  for (const seed of bikes) {
    if (seen.has(seed) || !seed.blocked) continue;
    const group = [seed];
    seen.add(seed);
    for (let k = 0; k < group.length; k++) {
      for (const o of bikes) {
        if (!seen.has(o) && Math.hypot(o.x - group[k].x, o.y - group[k].y) <= CLUSTER_GAP) { seen.add(o); group.push(o); }
      }
    }
    const members = new Set(group);
    const others = bikes.filter(o => !members.has(o));
    const axes = [];
    for (const b of group) {
      const s = b.blocked;
      if (!s) continue;
      const L = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1;
      const nx = -(s[3] - s[1]) / L, ny = (s[2] - s[0]) / L;
      if (!axes.some(a => Math.abs(a[0] * nx + a[1] * ny) > 0.98)) axes.push([nx, ny]);
    }
    const spotOk = (b, from, keepOut) => {
      if (b.near.some(seg => blocksSegment(seg, b))) return false;
      if (collision.containsBuilding?.(b.x, b.y) || collision.containsWater?.(b.x, b.y)) return false;
      // 多个原生车棚本身就落在 OSM 草地面内，只禁止从铺装挪进草地
      if (collision.isInGrass?.(b.x, b.y, 0.6) && !collision.isInGrass?.(from.x, from.y, 0.6)) return false;
      if (collision.isSafe && !collision.isSafe(b.x, b.y, 0.95, { ignoreObstacles: true })) return false;
      if (keepOut.some(o => {
        const p = moves.get(o.id);
        return intersectsBike(b, p ? { ...o, ...p } : o);
      })) return false;
      return !accepts || accepts(b);
    };
    const search = (members2, dirs, keepOut) => {
      for (let d = 0.25; d <= 8; d += 0.25) {
        for (const [ax, ay] of dirs) {
          for (const sign of [1, -1]) {
            const next = members2.map(b => ({ ...b, x: b.x + ax * sign * d, y: b.y + ay * sign * d }));
            if (next.every((b, k) => spotOk(b, members2[k], keepOut))) return next;
          }
        }
      }
      return null;
    };
    const row = alignRows ? parkRow(group) : group;
    const done = row && search(row, axes, others);
    if (done) {
      done.forEach(park);
      continue;
    }
    // 环形花池、斜路口的可用空位可能不在车轴或道路法线上。
    // 整排挪不开时只挪挡路的那几辆，在 8 米之内依次查找空位。
    const directions = Array.from({ length: 36 }, (_, i) =>
      [Math.cos(i * Math.PI / 36), Math.sin(i * Math.PI / 36)]);
    for (const b of group.filter(o => o.blocked)) {
      const one = search([b], [...axes, [b.c, -b.s], [b.s, b.c], ...directions], bikes.filter(o => o !== b));
      if (one) park(one[0]);
      else unresolved.push(b.id);
    }
  }
  moves.unresolved = unresolved;
  return moves;
}
