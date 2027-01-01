import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import ClipperLib from 'clipper-lib';
import { stepOutdoorNpcMove } from '../../src/entities/npcNavigation.js';
import { CampusWalkGraph, pointSafeForWalkEdge } from '../../src/entities/campusWalkGraph.js';
import { createCollisionWorld, pointInRing } from '../../src/physics/collision.js';
import { buildCampusIndex } from '../../src/world/campusIndex.js';
import { IndoorManager, FLOOR_1F_POLYGONS } from '../../src/world/indoorManager.js';
import { intersectsBike, planBikeClearance, xiuyuanParking } from '../../src/world/bikeClearance.js';
import { buildBikeExclusions } from '../../src/world/campusRenderer.js';
import { loadStreetPlacements } from '../../src/world/architecture/streetFurniture.js';
import { alignForecourtTrees, alignCampusLayout } from '../../src/world/architecture/layout.js';
import { streetLinks, districts } from '../../src/world/architecture/streetLayout.js';
import { buildStreets } from '../../src/world/architecture/streets.js';
import { trimOldStreets } from '../../src/world/architecture/streetCut.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))));
const { data } = meta;
alignCampusLayout(data);
const collision = createCollisionWorld(data);
const line = (coordinates, layer = 0) => ({
  geometry: { type: 'LineString', coordinates }, properties: { highway: 'footway', layer },
});

function reachable(graph, start) {
  const seen = new Set([start]);
  for (const id of seen) {
    for (const i of graph.nodes[id].edges) {
      const { a, b } = graph.edges[i];
      seen.add(a === id ? b : a);
    }
  }
  return seen;
}

describe('路口、架空桥与行人图', () => {
  it('长边中段的十字和不到一米的丁字口连通，桥面与桥下同坐标节点分开', () => {
    const graph = new CampusWalkGraph({ features: [
      line([[-50, 0], [0, 0], [50, 0]]), line([[-30, -28], [-30, 25]]),
      line([[35, .6], [35, 20]]), line([[0, -40], [0, 0], [0, 40]], 1),
      line([[0, 40], [0, 63]]),
    ] });
    const at = (x, y, layer = 0) => graph.nodes.find(n => n.x === x && n.y === y && n.layer === layer);
    expect(at(-30, 0).edges).toHaveLength(4);
    expect(at(35, 0).edges).toHaveLength(3);
    const upper = reachable(graph, at(0, 0, 1).id);
    expect(upper.has(at(0, 0).id)).toBe(false);
    expect(upper.has(at(0, 63).id)).toBe(true);
  });

  it('坡脚的短折角经合并仍连接柱廊和主路', () => {
    const graph = new CampusWalkGraph({ features: [
      line([[-193, 151], [-192.8, 169.24]]),
      line([[-192.8, 169.24], [-192.27, 170.65], [-192.27, 172.25], [-192.8, 177.47]]),
      line([[-215, 177.47], [-170, 177.47]]),
    ] }, {});
    const start = graph.findNearestEdge(-193, 151);
    const end = graph.findNearestEdge(-170, 177.47);
    expect(reachable(graph, start.a)).toContain(end.b);
  });

  it('地面行人避开护坡与坡脚，坡上高架、骑行和场内空地保留通行', () => {
    const collision = { bvh: { trackHeight: (x, y) => y >= 195 && y < 201 ? 2.4 : null } };
    expect(pointSafeForWalkEdge(280, 194.7, collision)).toBe(false);
    expect(pointSafeForWalkEdge(280, 222, collision)).toBe(true);
    const move = (behavior, z, fastOffscreen) => {
      const npc = { x: 280, y: 194.4, z, behavior, heading: 0 };
      stepOutdoorNpcMove(npc, 280, 201, 1.5, .25, { collision, fastOffscreen });
      return npc.y;
    };
    for (const far of [true, false]) {
      expect(move('walk', 0, far)).toBe(194.4);
      expect(move('walk', 6, far)).toBeGreaterThan(194.4);
      expect(move('cycle', 0, far)).toBeGreaterThan(194.4);
      expect(move('drive_car', 0, far)).toBeGreaterThan(194.4);
    }
  });

  it('25 个宿舍主门外均可接入同一张步行图，后场回路也通到问远路', () => {
    const graph = new CampusWalkGraph(data, collision);
    const indoor = new IndoorManager(null, buildCampusIndex(meta), null);
    const main = reachable(graph, graph.findNearestEdge(-559, 120).a);
    const dist = (x, y) => Math.min(...graph.edges.filter(e => main.has(e.a)).map(e => {
      const d = Math.max(0, Math.min(e.len, (x - e.ax) * e.dx + (y - e.ay) * e.dy));
      return Math.hypot(e.ax + e.dx * d - x, e.ay + e.dy * d - y);
    }));
    const dorms = Object.keys(data.info).filter(k => /^D\d/.test(k));
    expect(dorms).toHaveLength(25);
    for (const id of dorms) {
      const door = indoor.getDoorsForSite(id).find(d => d.isMain);
      expect(dist(door.outX, door.outY), id).toBeLessThan(4);
    }
    expect(dist(-632, 155.5)).toBeLessThan(1);
    expect(dist(-371, 159.3)).toBeLessThan(1);
  });
});

describe('路面、建筑和停车位', () => {
  it('校准不重复添加要素，旧闭合道路恢复为中心线，裁切窗口保持凸形', () => {
    const snapshot = JSON.stringify(data.features);
    alignCampusLayout(data);
    expect(JSON.stringify(data.features) === snapshot).toBe(true);
    const all = data.features.filter(f => f.properties?.highway);
    const ids = new Set(streetLinks.map(r => r.id));
    expect(ids.size).toBe(streetLinks.length);
    expect(all.filter(f => ids.has(f.id))).toHaveLength(ids.size);
    for (const id of [277529726, 277532813, 438354957, 1206040275, 1208298161]) {
      expect(all.find(f => f.id === id)?.geometry.type).toBe('LineString');
    }
    for (const { masks } of districts) for (const ring of masks) {
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = ring[i], [a, b] = ring[(i + 1) % ring.length];
        const [u, v] = ring[(i + 2) % ring.length];
        expect((a - x) * (v - y) - (b - y) * (u - x)).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('逐段检查步行中心线不穿楼、不落水，也没有隐形草地', () => {
    const blocked = [];
    for (const { id, points } of streetLinks) {
      for (let i = 1; i < points.length; i++) {
        const [x, y] = points[i - 1], [u, v] = points[i];
        const count = Math.ceil(Math.hypot(u - x, v - y) / .5);
        for (let j = 0; j <= count; j++) {
          const a = x + (u - x) * j / count, b = y + (v - y) * j / count;
          if (!collision.isSafe(a, b, .38, { ignoreObstacles: true }) || collision.isInGrass(a, b, .25)) {
            blocked.push([id, a, b]);
            break;
          }
        }
      }
    }
    expect(blocked).toEqual([]);
  });

  it('裁切保留分级索引，边界内的旧路面移除，边界外原三角形不变', () => {
    const spec = { name: '渭水校区 · 道路与路缘石', c: [0, 0, 0], n: 9, cuts: [3, 6, 9, 9, 9, 9] };
    const xyz = new Float32Array([
      -411, 39, .11, -409, 39, .11, -409, 41, .11,
      -444, 60, .11, -439, 60, .11, -444, 63, .11,
      -490, 80, .11, -480, 80, .11, -480, 82, .11,
    ]);
    const [result, pos, , ind] = trimOldStreets(spec, xyz, new Uint8Array(36).fill(12),
      Uint16Array.from({ length: 9 }, (_, i) => i));
    expect(result.cuts).toEqual([0, 6, 9, 9, 9, 9]);
    expect([...ind.slice(-3)]).toEqual([6, 7, 8]);
    expect(Array.from(ind.slice(0, 6), i => pos[i * 3]).every(x => x <= -442)).toBe(true);
  });

  it('以实际顶面三角形核对首层墙脚，三处环形花坛中央留空', () => {
    const { Clipper, PolyType, ClipType, PolyFillType } = ClipperLib;
    const mm = ([x, y]) => ({ X: Math.round(x * 1000), Y: Math.round(y * 1000) });
    const clip = new Clipper();
    const pools = [[-376.5, 63], [372, 81], [531, 221.5]].map(mm);
    let faces = 0;
    buildStreets(({ c, n, cuts, name }, xyz, colors, ind) => {
      expect(ind.every(i => i < n), name).toBe(true);
      expect(cuts.at(-1)).toBe(ind.length);
      const point = i => mm([c[0] + xyz[i * 3], c[1] + xyz[i * 3 + 1]]);
      for (let i = 0; i < cuts[0]; i += 3) {
        const triangle = [point(ind[i]), point(ind[i + 1]), point(ind[i + 2])];
        if (Clipper.Area(triangle) <= 0) throw new Error(name + ' 存在退化或反向路面');
        if (pools.some(p => Clipper.PointInPolygon(p, triangle))) throw new Error(name + ' 花池被覆盖');
        clip.AddPath(triangle, PolyType.ptSubject, true);
        faces++;
      }
    });
    expect(faces).toBeGreaterThan(0);
    const footprints = data.features.filter(f => f.properties?.building && f.geometry.type === 'Polygon'
      && ![255697337, 1202682512, 1202682513].includes(f.id)).map(f => f.geometry.coordinates);
    for (const rings of footprints.concat(Object.values(FLOOR_1F_POLYGONS))) {
      rings.forEach((points, i) => {
        const path = points.map(mm);
        if (Clipper.Orientation(path) !== (i === 0)) path.reverse();
        clip.AddPath(path, PolyType.ptClip, true);
      });
    }
    const result = [];
    clip.Execute(ClipType.ctIntersection, result, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
    expect(result.map(p => Clipper.Area(p))).toEqual([]);
  }, 15000);

  it('调整后的长凳、花木和灯柱不落入球场，不改写原始实例', () => {
    const snapshot = JSON.stringify(meta.items.map(s => s.t));
    const { furniture } = loadStreetPlacements(meta);
    const courts = data.features.filter(f => f.properties?.leisure === 'pitch' &&
      f.geometry.type === 'Polygon').map(f => f.geometry.coordinates[0]);
    let count = 0;
    for (const s of meta.items) {
      const next = furniture.get(s);
      if (!next) continue;
      const before = alignForecourtTrees(s);
      for (const [i, [x, y, z]] of next.t.entries()) {
        const t = before.t[i];
        if (t && x === t[0] && y === t[1]) continue;
        expect(Number.isFinite(z)).toBe(true);
        expect(courts.some(loop => pointInRing(x, y, loop)), s.name + ' ' + i).toBe(false);
        count++;
      }
    }
    expect(count).toBeGreaterThan(0);
    expect(JSON.stringify(meta.items.map(s => s.t))).toEqual(snapshot);
  });

  it('实际车位逐个核对车身方向、相邻间隙、可通行性和二次选址', () => {
    const excluded = buildBikeExclusions(meta);
    const { bikes } = loadStreetPlacements(meta);
    const all = [];
    const items = meta.items.map((s, j) => s.g !== 'bike' ? s : {
      ...s, t: s.t.map((row, i) => {
        const id = j + ':' + i;
        const move = bikes.get(id);
        if (excluded.has(id)) { expect(move).toBeUndefined(); return row; }
        const slot = xiuyuanParking(row[0], row[1]);
        const [x, y] = move ? [move.x, move.y] : slot ? [slot.x, slot.y] : row;
        const h = move ? -move.angle : slot?.heading ?? -row[3];
        all.push({ id, x, y, c: Math.cos(h), s: Math.sin(h), move });
        if (!move) return row;
        expect([x, y, move.z, move.angle].every(Number.isFinite)).toBe(true);
        expect(Math.hypot(x - row[0], y - row[1]), id).toBeLessThanOrEqual(8.001);
        return [x, y, move.z, move.angle, ...row.slice(4)];
      }),
    });
    const moved = all.filter(b => b.move);
    expect(moved.length).toEqual(bikes.size);
    expect(bikes.size).toBeGreaterThan(0);
    for (const a of moved) {
      const hit = all.find(b => b !== a && intersectsBike(a, b));
      expect(hit?.id, a.id).toBeUndefined();
    }
    const again = planBikeClearance({ data, items }, collision, excluded);
    expect(again.unresolved).toEqual([]);
    expect(again.size).toBe(0);
  }, 15000);
});
