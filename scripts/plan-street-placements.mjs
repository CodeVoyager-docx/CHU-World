// 用加载后的静态三角网标定，发布版直接应用落点，无需构建第二份碰撞树。
import { pointInRing } from '../src/physics/collision.js';
import { alignForecourtTrees, omitTree } from '../src/world/architecture/layout.js';
import { districts, streetLinks, streetWidth } from '../src/world/architecture/streetLayout.js';
import { planBikeClearance } from '../src/world/bikeClearance.js';

// 所有物件先按原实例顺序登记，再就近找路外空位。加载块的先后不影响结果。
// 路段和占位圆分别登记到覆盖范围内的格子，选址只查当前格。
function spatialIndex() {
  const buckets = new Map();
  const cell = x => Math.floor(x / 16);
  const key = (i, j) => i * 1024 + j;
  return {
    add(item, x, y, r, u = x, v = y) {
      for (let i = cell(Math.min(x, u) - r); i <= cell(Math.max(x, u) + r); i++) {
        for (let j = cell(Math.min(y, v) - r); j <= cell(Math.max(y, v) + r); j++) {
          const id = key(i, j);
          if (!buckets.has(id)) buckets.set(id, []);
          buckets.get(id).push(item);
        }
      }
    },
    near: (x, y) => buckets.get(key(cell(x), cell(y))) ?? [],
  };
}

function footprint({ g, name }) {
  if (g === 'leaves') return /灌丛/.test(name) ? .65 : .26;
  if (g !== 'prop' && g !== 'sign') return 0;
  if (/长凳/.test(name)) return .86;
  if (/分类回收箱|导览牌|校内路牌|石墩/.test(name)) return .38;
  return /柱灯|庭院灯|挑臂灯|步道矮灯/.test(name) ? .18 : 0;
}

function roadIndex(data) {
  const changed = new Set(streetLinks.map(link => link.id));
  const roads = spatialIndex();
  function addLine(points, half, edited) {
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1], [bx, by] = points[i];
      const dx = bx - ax, dy = by - ay;
      const lengthSq = dx * dx + dy * dy;
      if (!lengthSq) continue;
      roads.add({ edited, intersects(x, y, r) {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSq));
        return (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2 < (r + half) ** 2;
      } }, ax, ay, half + 1.5, bx, by);
    }
  }
  for (const { id, properties, geometry } of data.features) {
    if (properties?.highway && geometry.type === 'LineString') {
      addLine(geometry.coordinates, streetWidth(properties) / 2, changed.has(id));
    }
  }
  // 球场围网没有建筑占地，单靠建筑碰撞会让长凳穿过围网。
  const pitches = data.features.filter(f => f.properties?.leisure === 'pitch' &&
    f.geometry.type === 'Polygon').map(f => f.geometry.coordinates[0]);
  for (const loop of pitches) addLine(loop, .4, false);
  const pads = districts.flatMap(({ pads, flares = [], beds = [] }) => [...pads, ...flares, ...beds]);
  for (const loop of pads) addLine([...loop, loop[0]], 0, true);
  return (x, y, radius, editedOnly = false) => roads.near(x, y).some(s =>
    (!editedOnly || s.edited) && s.intersects(x, y, radius)) || pads.some(p => pointInRing(x, y, p)) ||
    (!editedOnly && pitches.some(p => pointInRing(x, y, p)));
}

export function planStreetPlacements(meta, collision, bvh, excluded) {
  const placements = {};
  const failed = [];
  const level = (x, y) => bvh.sampleWalkableFloor(x, y, .14, { maxStepUp: .28, maxStepDown: .6 });
  const fits = (x, y, z, r, h) => {
    if (!Number.isFinite(z) || z < .01 || z > .26 || !bvh.hasHeadroom(x, y, z, h)) return false;
    const p = bvh.resolveCapsule(x, y, z, r, Math.max(1, h), { indoor: false });
    return Math.hypot(p.x - x, p.y - y) < .01;
  };
  function record(name, i, x, y, z, ...rotation) {
    (placements[name] ??= []).push([i, ...[x, y, z].map(v => +v.toFixed(4)), ...rotation]);
  }
  const onRoad = roadIndex(meta.data);
  const spaces = spatialIndex();
  const blocked = [];
  for (const spec of meta.items) {
    const r = footprint(spec);
    const fixed = spec.g === 'bike' ? 1 : spec.g === 'car' ? 2.5 : /东南角 · 设备箱/.test(spec.name) ? 3.45 : 0;
    if (!r && !fixed) continue;
    const { t } = alignForecourtTrees(spec);
    t.forEach((row, i) => {
      const [x, y, z] = row;
      if (!Number.isFinite(z) || z > 1.2 || row[9]) return;
      if (spec.g === 'leaves' && omitTree(x, y)) return;
      const item = { x, y, r: r || fixed, bike: spec.g === 'bike' };
      spaces.add(item, x, y, item.r + 2);
      // 高花池内的植株和设备箱固定，地面小品可以平移。保留实例下标与方向。
      if (r && z < .25 && onRoad(x, y, r + .14, true)) blocked.push({ item, spec, t, i });
    });
  }
  const directions = Array.from({ length: 24 }, (_, i) => [Math.cos(i * Math.PI / 12), Math.sin(i * Math.PI / 12)]);
  for (const { item, spec, t, i } of blocked) {
    const { x: u, y: v, r } = item;
    let found = false;
    search: for (let d = .5; d <= 10; d += .5) {
      for (const [dx, dy] of directions) {
        const x = u + dx * d, y = v + dy * d;
        if (onRoad(x, y, r + .24) || omitTree(x, y)) continue;
        if (spaces.near(x, y).some(o => o !== item && (x - o.x) ** 2 + (y - o.y) ** 2 < (r + o.r + .65) ** 2)) continue;
        if (!collision.isSafe(x, y, r + .6, { ignoreObstacles: true })) continue;
        const z = level(x, y);
        const tree = spec.g === 'leaves';
        const bench = spec.name === '长凳';
        if (!fits(x, y, z, tree ? .47 : Math.min(r, .48), tree ? 6 : bench ? 1.2 : 3.1)) continue;
        if (bench) {
          const a = t[i][3], dx = Math.cos(a) * .72, dy = Math.sin(a) * .72;
          if ([1, -1].some(k => Math.abs(level(x + k * dx, y + k * dy) - z) > .018)) continue;
        }
        // 原座椅的最低点在实例原点上方 1.57 cm。
        record(spec.name, i, x, y, bench ? z - .0157 : z);
        found = true;
        item.x = x;
        item.y = y;
        spaces.add(item, x, y, r + 2);
        break search;
      }
    }
    if (!found) failed.push([spec.name, i, u, v]);
  }
  function fitsBike({ x, y, s, c }) {
    const z = level(x, y);
    for (const d of [-.59, 0, .59]) {
      const u = x + s * d, v = y + c * d;
      if (spaces.near(u, v).some(o => !o.bike && (u - o.x) ** 2 + (v - o.y) ** 2 < (o.r + .39) ** 2)) return false;
      if (Math.abs(level(u, v) - z) > .02 || !fits(u, v, z, .35, 1.38)) return false;
    }
    return true;
  }
  const parking = planBikeClearance(meta, collision, excluded, { alignRows: true, accepts: fitsBike });
  for (const [id, { x, y, c, s }] of parking) {
    const [j, i] = id.split(':').map(Number);
    record(meta.items[j].name, i, x, y, level(x, y), +Math.atan2(-s, c).toFixed(6));
  }
  return { placements, failed, unresolved: parking.unresolved };
}
