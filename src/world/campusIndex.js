/**
 * 校园索引：129 处信息点、489 组 GeoJSON、建筑/室内视点、搜索别名与大地图绘制数据。
 */
import {
  ANNIVERSARIES, BIKE_STATIONS, ENTERABLE_ID_SET, LUCKIN, luckinPoint, MAP_FILTERS, SITE_BOUNDARY_ID,
} from './constants.js';
import { streetWidth } from './architecture/streetLayout.js';
import { FLOOR_1F_POLYGONS } from './architecture/dormLayout.js';
import { MAKER_CAFE_META } from './campusAdditions.js';
import {
  normalizeRing,
  pointInPolygon,
  polygonBounds,
  toPolygon,
} from '../physics/collision.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function norm(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\s·・\-—_/\\（）()【】[\],，。.:：]/g, '')
    .trim();
}

function distance2D(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function polygonArea(poly) {
  const ring = poly?.[0];
  if (!Array.isArray(ring) || ring.length < 3) return Infinity;
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return Math.abs(area) * 0.5;
}

// 重叠时优先最小的包含多边形，没有命中再按容差选最近的地标。
export function findSiteAt(sites, x, y, toleranceMeters) {
  let bestPoly = null, bestArea = Infinity;
  let best = null, bestDist = Infinity;
  for (const site of sites) {
    if (site.polygon && pointInPolygon(x, y, site.polygon)) {
      const area = polygonArea(site.polygon);
      if (area < bestArea) {
        bestArea = area;
        bestPoly = site;
      }
    }
    const d = distance2D(x, y, site.x, site.y);
    if (d < bestDist) { bestDist = d; best = site; }
  }
  if (bestPoly) return bestPoly;
  return bestDist <= toleranceMeters ? best : null;
}

function featurePolygon(feature) {
  if (!feature?.geometry) return null;
  if (feature.geometry.type === 'Polygon') return toPolygon(feature.geometry.coordinates);
  return null;
}

function siteFootprint(site, featureById) {
  if (site.outline) {
    const p = toPolygon(site.outline);
    if (p) return p;
  }
  const geom = featureById.get(site.osmid)?.geometry;
  const splitTower = /^D23[AB]$/.test(site.id);
  if (!splitTower && geom?.type === 'Polygon') {
    const p = toPolygon(geom.coordinates);
    if (p) return p;
  }
  const w = splitTower ? 34.275 : site.id === 'SOUTH' ? 24 : 11;
  const h = splitTower ? 9.165 : 4;
  const { x, y } = site;
  return [[[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]]];
}

/** 房间局部坐标系与原版 academic.py / residence.py 一致。 */
export function roomPoint(row, x, y, z) {
  const angle = row[6];
  const c = Math.cos(angle), s = Math.sin(angle);
  return [
    row[3] + x * row[7] * c - y * row[8] * s,
    row[4] + x * row[7] * s + y * row[8] * c,
    row[5] + z * row[9],
  ];
}

export function roomLabel(type, styles) {
  return styles?.[type] ?? type ?? '室内空间';
}

export function isDormSite(site) {
  return site?.group === '学生公寓';
}

/** 从 meta.data.rooms 的紧凑行数据换算教室 / 宿舍视点。 */
export function roomShot(site, row, reversed = false) {
  const at = (x, y, z) => roomPoint(row, x, y, z);
  const type = row[2];
  if (isDormSite(site)) {
    const shared = ['west', 'grad', 'north', 'new23'].includes(type);
    return reversed
      ? { eye: at(0.1, shared ? 5.289 : 4.314, 1.475), target: at(0, 0.136, 1.283), lens: 17.4 }
      : { eye: at(-0.013, 0.693, 1.493), target: at(0.013, 4.96, 1.348), lens: site.floors > 8 ? 15.9 : 16.4 };
  }
  const high = ['lecture', 'wt', 'wh2', 'blue'].includes(type);
  if (reversed) return { eye: at(-2.53, 4.64, 1.86), target: at(0.46, -1.48, high ? 1.56 : 1.12), lens: 16.8 };
  const x = type === 'blue' ? 0.441 : type === 'group' ? 1.263 : 1.91;
  return {
    eye: at(x, -5.305, high ? 2.48 : 1.581),
    target: at(-0.176, 2.851, high ? 1.218 : 1.491),
    lens: 17.4,
  };
}

function categoryOf(site) {
  const g = site.group;
  const name = site.name;
  if (site.id === 'ART' || g === '地标' || g === '湖园') return 'landmark';
  if (['教学楼', '科研楼', '实验实训', '实训场地'].includes(g)) return 'teaching';
  if (g === '学生公寓' || g === '教职工住宅') return 'dorm';
  if (g === '生活服务') return 'dining';
  if (g === '商业街' || /1951|商业街|生活荟/.test(name)) return 'commercial';
  if (g === '运动空间') return 'sports';
  return 'teaching';
}

function accessGroup(site) {
  if (site.id === 'ART') return '文化场馆';
  if (site.group === '学生公寓') return '学生公寓';
  if (site.group === '教学楼') return '教学楼';
  if (site.group === '生活服务') return '餐厅档口';
  if (site.group === '商业街') return '商业街';
  return site.group || '校园点位';
}

function dedupeStops(stops) {
  const seen = new Set();
  const result = [];
  for (const stop of stops) {
    if (!stop || !Array.isArray(stop.eye) || !Array.isArray(stop.target)) continue;
    const key = `${stop.name}|${stop.eye[0].toFixed(2)}|${stop.eye[1].toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(stop);
  }
  return result;
}

export function buildCampusIndex(meta) {
  const data = meta?.data ?? meta ?? {};
  const infos = Object.values(data.info ?? {});
  const features = data.features ?? [];
  const featureById = new Map(features.map(f => [f.id, f]));
  const rooms = data.rooms ?? [];
  const stops = data.stops ?? [];
  const stalls = Object.values(data.stalls ?? {});
  const shops = Object.values(data.shops ?? {});
  shops.push({
    id: 'LUCKIN', key: LUCKIN.key, doorId: LUCKIN.key + '-luckin',
    name: '瑞幸咖啡 luckin coffee', level: 1, inside: true,
    eye: luckinPoint(0, LUCKIN.entryDepth, 1.84), target: luckinPoint(0, 5.5, 1.7), side: '1 号楼南侧',
  });
  const styles = data.styles ?? {};

  const roomsBySite = new Map();
  for (const row of rooms) {
    if (!roomsBySite.has(row[0])) roomsBySite.set(row[0], []);
    roomsBySite.get(row[0]).push(row);
  }
  const stopsBySite = new Map();
  for (const stop of stops) {
    if (!stop.key || !stop.inside) continue;
    if (!stopsBySite.has(stop.key)) stopsBySite.set(stop.key, []);
    stopsBySite.get(stop.key).push(stop);
  }

  const sites = infos.map(raw => {
    const polygon = siteFootprint(raw, featureById);
    const xs = polygon[0].map(p => p[0]);
    const ys = polygon[0].map(p => p[1]);
    const site = {
      ...raw,
      polygon,
      category: categoryOf(raw),
      width: Math.max(...xs) - Math.min(...xs),
      depth: Math.max(...ys) - Math.min(...ys),
    };
    site.aliases = buildAliases(site, styles, roomsBySite.get(site.id));
    return site;
  });
  // 注入图四新增地标：明远创客咖啡
  if (!sites.some(s => s.id === MAKER_CAFE_META.id)) {
    const cafeSite = {
      ...MAKER_CAFE_META,
      polygon: MAKER_CAFE_META.polygon,
      width: 14.0,
      depth: 6.1,
      aliases: ['明远创客咖啡', '创客咖啡', '咖啡', '咖啡馆', '明远咖啡', 'maker coffee', 'maker', 'cafe'],
    };
    sites.push(cafeSite);
  }
  const byId = new Map(sites.map(s => [s.id, s]));

  // 室内入口资料预先计算，供地图卡片和搜索共用。
  const indoorAccess = new Map();
  const stopsByBuilding = new Map();
  for (const site of sites) {
    if (!ENTERABLE_ID_SET.has(site.id)) continue;
    const roomRows = roomsBySite.get(site.id) ?? [];
    const ownStops = stopsBySite.get(site.id) ?? [];
    const ownStalls = stalls.filter(s => s.key === site.id);
    const ownShops = shops.filter(s => s.key === site.id);
    const ownDetails = Object.entries(site.details ?? {})
      .filter(([, d]) => Array.isArray(d?.eye) && Array.isArray(d?.target))
      .map(([focus, d]) => ({ ...d, focus, key: site.id, inside: true }));
    const combined = dedupeStops([...ownStops, ...ownStalls, ...ownShops, ...ownDetails]);

    let access = null;
    if (roomRows.length) {
      const levels = [...new Set(roomRows.map(r => r[1]))].sort((a, b) => a - b);
      const defaultLevel = levels.includes(site.primary?.level) ? site.primary.level : levels[0];
      access = {
        kind: 'rooms',
        levels,
        defaultLevel,
        defaultRoom: 1,
        stopCount: roomRows.length,
        group: accessGroup(site),
      };
    } else if (combined.length) {
      access = {
        kind: 'stops',
        levels: [...new Set(combined.map(s => Number(s.level) || 1))].sort((a, b) => a - b),
        defaultStop: 0,
        stopCount: combined.length,
        stops: combined,
        group: accessGroup(site),
      };
    } else if (site.id === MAKER_CAFE_META.id) {
      access = {
        kind: 'stops',
        levels: [1],
        defaultStop: 0,
        stopCount: 1,
        stops: [{
          name: '明远创客咖啡 · 1F 吧台与创客区',
          eye: [-121.5, -72.8, 1.56],
          target: [-121.5, -69.5, 1.4],
          lens: 20,
          level: 1,
          inside: true,
          key: site.id,
        }],
        group: '商业街',
      };
    } else if (Array.isArray(site.roomEntry)) {
      const target = Array.isArray(site.roomTarget)
        ? site.roomTarget
        : [site.roomEntry[0], site.roomEntry[1] + 1.5, site.roomEntry[2]];
      access = {
        kind: 'stops',
        levels: [1],
        defaultStop: 0,
        stopCount: 1,
        stops: [{
          name: `${site.name} · 室内入口`,
          eye: site.roomEntry,
          target,
          lens: 19,
          level: 1,
          inside: true,
          key: site.id,
        }],
        group: accessGroup(site),
      };
    } else if (ENTERABLE_ID_SET.has(site.id)) {
      // 为无自带内景视点的开放建筑自动提供简洁室内门厅空间，支持自由探索
      access = {
        kind: 'stops',
        levels: [1],
        defaultStop: 0,
        stopCount: 1,
        stops: [{
          name: `${site.name} · 1F 门厅`,
          eye: [site.x, site.y - 2.0, 1.56],
          target: [site.x, site.y + 2.0, 1.4],
          lens: 20,
          level: 1,
          inside: true,
          key: site.id,
        }],
        group: accessGroup(site),
      };
    }
    if (access) {
      indoorAccess.set(site.id, access);
      stopsByBuilding.set(site.id, access.kind === 'stops' ? access.stops : []);
    }
  }

  const searchItems = ANNIVERSARIES.map(({ name, x, y, angle }, i) => ({
    id: 'anniversary-' + i, type: 'landmark', typeLabel: '校庆地标',
    name: '75周年校庆 · ' + name, subtitle: '传送到雕塑正面拍照',
    searchText: norm('长安大学 75 周年 校庆 地标 1951–2026 ' + name),
    x: x + 4.5 * Math.sin(angle), y: y - 4.5 * Math.cos(angle), yaw: -angle,
  }));
  searchItems.push({
    id: 'test-track', type: 'landmark', typeLabel: '试验场', actionLabel: '传送到东侧坡道入口',
    name: '汽车试验场 · 高速环道坡道', subtitle: '东侧弯道入口，按 B 骑车，按住 Shift 加速冲坡',
    searchText: norm('汽车试验场 高速环道 坡道 飞跃'), x: 360, y: 307, yaw: Math.PI / 2,
  });
  for (const site of sites) {
    const access = indoorAccess.get(site.id);
    searchItems.push({
      id: `site:${site.id}`,
      key: site.id,
      type: 'site',
      typeLabel: site.group || '校园点位',
      name: site.name,
      subtitle: `${site.group ?? ''}${site.floors ? ` · ${site.floors} 层` : ''}${access ? ' · 可进入室内' : ''}`,
      x: site.x,
      y: site.y,
      site,
      aliases: site.aliases,
      indoor: Boolean(access),
      searchText: norm(`${site.name} ${site.id} ${site.group ?? ''} ${site.note ?? ''} ${(site.aliases ?? []).join(' ')}`),
    });
  }
  // 室内视点（食堂楼层、图书馆阅览层、生活荟等）同样可被目录搜索（P1-14：按所属建筑类型精确赋予别名）。
  for (const stop of stops) {
    if (!stop.inside || !stop.key || !Array.isArray(stop.eye) || !Array.isArray(stop.target)) continue;
    if (!indoorAccess.has(stop.key)) continue;
    const site = byId.get(stop.key);
    if (!site) continue;
    const extraAliases = [];
    if (site.category === 'dining' || /^FOOD/.test(site.id)) extraAliases.push('食堂', '餐厅');
    if (site.id === 'LIB') extraAliases.push('图书馆', '阅览室');
    if (site.group === '学生公寓' || site.category === 'dorm') extraAliases.push('宿舍', '公寓');
    if (site.group === '教学楼' || site.category === 'teaching') extraAliases.push('教室', '教学楼');
    if (site.category === 'commercial' || /1951|商业街|生活荟/.test(site.name)) extraAliases.push('商业街', '店铺');
    const viewAliases = [...new Set([stop.name, site.name, stop.note, ...extraAliases].filter(Boolean))];
    searchItems.push({
      id: `view:${stop.key}:${stop.name}`,
      key: stop.name,
      buildingKey: stop.key,
      type: 'view',
      typeLabel: stop.group === '教学内景' || stop.group === '宿舍内景' ? stop.group : '室内视点',
      name: stop.name,
      subtitle: `${site.name} · ${stop.level ?? 1}F · 室内视点`,
      x: stop.eye[0],
      y: stop.eye[1],
      site,
      stop,
      aliases: viewAliases,
      indoor: true,
      searchText: norm(`${stop.name} ${site.name} ${stop.group ?? ''} ${stop.note ?? ''} ${extraAliases.join(' ')}`),
    });
  }

  for (const stall of stalls) {
    const site = byId.get(stall.key);
    if (!site || !Array.isArray(stall.eye)) continue;
    const aliases = [stall.name, stall.key, stall.id, site.name, '食堂', '档口', '餐厅'];
    searchItems.push({
      id: `stall:${stall.id}`,
      key: stall.id,
      buildingKey: stall.key,
      type: 'stall',
      typeLabel: '食堂档口',
      name: `${stall.name} · ${site.name}`,
      subtitle: `${site.name} · ${stall.level ?? 1}F · 档口 ${stall.id}`,
      x: stall.eye[0],
      y: stall.eye[1],
      site,
      stop: stall,
      aliases,
      indoor: indoorAccess.has(stall.key),
      searchText: norm(`${stall.name} ${stall.id} ${site.name} 食堂 餐厅 档口 ${stall.side ?? ''} ${stall.note ?? ''}`),
    });
  }
  for (const shop of shops) {
    const site = byId.get(shop.key);
    if (!site || !Array.isArray(shop.eye)) continue;
    const aliases = [shop.name, shop.key, shop.id, site.name, '1951', '商业街', '店铺'];
    searchItems.push({
      id: `shop:${shop.id}`,
      key: shop.id,
      buildingKey: shop.key,
      type: 'shop',
      typeLabel: '商业店铺',
      name: `${shop.name} · ${site.name}`,
      subtitle: `${site.name} · ${shop.level ?? 1}F · 1951 商业街`,
      x: shop.eye[0],
      y: shop.eye[1],
      site,
      stop: shop,
      aliases,
      indoor: indoorAccess.has(shop.key),
      searchText: norm(`${shop.name} ${shop.id} ${site.name} 1951 商业街 店铺 ${shop.side ?? ''} ${shop.note ?? ''}`),
    });
  }

  const boundaryFeature = features.find(f => f.id === SITE_BOUNDARY_ID || f.properties?.amenity === 'university');
  const boundaryPoly = featurePolygon(boundaryFeature);
  const boundary = boundaryPoly?.[0] ?? null;
  const waterPolys = features.filter(f => f.properties?.natural === 'water').map(featurePolygon).filter(Boolean);
  // 23 号公寓的旧用地框覆盖了整个庭院，改画两座首层和共用门厅。
  const buildingPolys = features.filter(f => f.properties?.building && f.id !== 255697337)
    .map(featurePolygon).filter(Boolean);
  if (featureById.has(255697337)) buildingPolys.push(FLOOR_1F_POLYGONS.D23A, FLOOR_1F_POLYGONS.D23B);
  const roadLines = [], roadWidths = [];
  for (const f of features) {
    const { highway } = f.properties ?? {};
    if (!highway) continue;
    const g = f.geometry;
    const lines = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
    for (const line of lines) {
      roadLines.push(line.map(p => [p[0], p[1]]));
      roadWidths.push(streetWidth(f.properties));
    }
  }
  const greenPolys = features
    .filter(f => ['grass', 'park', 'pitch', 'track'].includes(f.properties?.landuse) ||
      ['grass', 'park', 'pitch', 'track'].includes(f.properties?.leisure) ||
      ['grass', 'park', 'pitch', 'track'].includes(f.properties?.sport))
    .map(featurePolygon)
    .filter(Boolean);
  const mapBounds = boundary
    ? polygonBounds([boundary])
    : (() => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const line of roadLines) for (const [x, y] of line) {
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
        return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : { minX: -1300, minY: -400, maxX: 1000, maxY: 600 };
      })();

  const stations = BIKE_STATIONS.map(st => ({ ...st, category: 'bikes' }));

  const index = {
    data,
    styles,
    sites,
    byId,
    featureById,
    roomsBySite,
    stopsBySite,
    stopsByBuilding,
    indoorAccess,
    searchItems,
    boundary,
    mapModel: {
      boundary,
      waterPolys,
      buildingPolys,
      roadLines, roadWidths,
      greenPolys,
      bounds: mapBounds,
      sites,
      stations,
    },
    filters: MAP_FILTERS,

    nearestSite(x, y, maxDistance = Infinity) {
      let best = null, bestDist = Infinity;
      for (const site of sites) {
        const d = distance2D(x, y, site.x, site.y);
        if (d < bestDist) { bestDist = d; best = site; }
      }
      return best && bestDist <= maxDistance ? { site: best, distance: bestDist } : null;
    },

    zoneFor(x, y) {
      const nearest = this.nearestSite(x, y);
      const station = stations.reduce((best, st) => {
        const d = distance2D(x, y, st.x, st.y);
        return !best || d < best.distance ? { station: st, distance: d } : best;
      }, null);
      if (station && station.distance < 12 && (!nearest || station.distance < nearest.distance * 0.18)) {
        return `${station.station.short} 7MA 停放点`;
      }
      if (nearest && nearest.distance < 130) {
        return nearest.distance < 22 ? nearest.site.name : `${nearest.site.name}附近`;
      }
      return '长安大学渭水校区';
    },

    hitTestSite(x, y) {
      return findSiteAt(sites, x, y, 8);
    },

    getSitesForFilter(filter = 'all') {
      if (!filter || filter === 'all') return sites;
      return sites.filter(s => s.category === filter);
    },

    getIndoorAccess(key) {
      return indoorAccess.get(key) ?? null;
    },

    /**
     * 生成室内视点。opts: { level, room, stopIndex }
     * 房间用 1-based room；档口/商铺/详情点用 stopIndex。
     */
    getIndoorView(key, opts = {}) {
      const site = byId.get(key);
      const access = indoorAccess.get(key);
      if (!site || !access) return null;
      if (access.kind === 'rooms') {
        const rowsAll = roomsBySite.get(key) ?? [];
        const levels = access.levels;
        const wanted = Number(opts.level);
        const level = levels.includes(wanted) ? wanted : access.defaultLevel;
        const rows = rowsAll.filter(r => r[1] === level);
        const roomCount = rows.length;
        const room = clamp(Math.round(Number(opts.room) || 1), 1, roomCount);
        const row = rows[room - 1];
        const shot = roomShot(site, row, Boolean(opts.reverse));
        // 根据房间真实局部坐标生成四面墙内框多边形，确保出生点严格位于框内，杜绝穿墙悬空于中庭
        const isDorm = isDormSite(site);
        const shared = ['west', 'grad', 'north', 'new23'].includes(row[2]);
        const minX = isDorm ? -1.45 : -3.0;
        const maxX = isDorm ? 1.45 : 3.0;
        const minY = isDorm ? 0.35 : -5.6;
        const maxY = isDorm ? (shared ? 5.15 : 4.25) : 4.2;
        const p0 = roomPoint(row, minX, minY, 0);
        const p1 = roomPoint(row, maxX, minY, 0);
        const p2 = roomPoint(row, maxX, maxY, 0);
        const p3 = roomPoint(row, minX, maxY, 0);
        const roomPolygon = [[[p0[0], p0[1]], [p1[0], p1[1]], [p2[0], p2[1]], [p3[0], p3[1]]]];
        return {
          key,
          buildingName: site.name,
          kind: 'rooms',
          roomLabel: roomLabel(row[2], styles),
          label: `${roomLabel(row[2], styles)} · ${room}号`,
          level,
          room,
          roomCount,
          levels,
          stopIndex: 0,
          stopCount: 0,
          roomPolygon,
          ...shot,
        };
      }
      const stopsList = access.stops;
      const stopIndex = clamp(Math.round(Number(opts.stopIndex) || 0), 0, stopsList.length - 1);
      const stop = stopsList[stopIndex];
      return {
        key,
        buildingName: site.name,
        kind: 'stops',
        roomLabel: stop.name,
        label: stop.name,
        level: Number(stop.level) || 1,
        room: stopIndex + 1,
        roomCount: stopsList.length,
        levels: access.levels,
        stopIndex,
        stopCount: stopsList.length,
        eye: [...stop.eye],
        target: [...stop.target],
        lens: Number(stop.lens) || 20,
        stop,
      };
    },

    search(query, limit = 30) {
      const q = norm(query);
      if (!q) {
        const featured = ['LIB', 'WMA', 'FOOD1', 'FOOD3', 'B1202005649', 'TECH1', 'D01']
          .map(k => searchItems.find(i => i.key === k && i.type === 'site'))
          .filter(Boolean);
        return (featured.length ? featured : searchItems.slice(0, 12)).slice(0, limit);
      }
      const scored = [];
      // 去掉间隔号后「乾健游泳馆」与「乾健 · 游泳馆」相同，优先返回原文精确匹配的地点。
      const exact = String(query).trim();
      // 按楼号搜索时将整栋宿舍排在同名的室内视点之前，保留 A、B 两座。
      const dorm = /^(\d{1,2})号(?:宿舍楼?|公寓|楼)$/.exec(q);
      for (const item of searchItems) {
        const name = norm(item.name);
        let score = 0;
        if (name === q) score = item.name === exact ? 1001 : 1000;
        else if (dorm && item.type === 'site' && /^D\d+[AB]?$/.test(item.key) &&
          Number.parseInt(item.key.slice(1), 10) === Number(dorm[1])) score = 920;
        else if (name.startsWith(q)) score = 850 - Math.min(100, name.length - q.length);
        else if (name.includes(q)) score = 700 - name.indexOf(q);
        else {
          let bestAlias = Infinity;
          for (const alias of item.aliases ?? []) {
            const a = norm(alias);
            if (!a) continue;
            if (a === q) bestAlias = Math.min(bestAlias, 0);
            else if (a.startsWith(q)) bestAlias = Math.min(bestAlias, 1);
            else if (a.includes(q)) bestAlias = Math.min(bestAlias, 2);
          }
          if (bestAlias < Infinity) score = 600 - bestAlias * 60;
          else if (item.searchText.includes(q)) score = 400;
        }
        if (score > 0) scored.push({ item, score });
      }
      scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, 'zh-CN'));
      return scored.slice(0, limit).map(s => s.item);
    },

    getMapModel() {
      return this.mapModel;
    },

    getRoomsForSiteFloor(siteId, level) {
      const rows = roomsBySite.get(siteId) ?? [];
      return rows
        .filter(r => r[1] === level)
        .map(r => ({
          row: r,
          type: r[2],
          label: roomLabel(r[2], styles),
          level: r[1],
        }));
    },
  };
  return index;
}

function buildAliases(site, styles, roomRows) {
  const aliases = [site.name, site.id, site.group, site.note];
  if (/^(WM[A-D]|WX[1-4]|WH[12])$/.test(site.id)) {
    const stem = site.name.slice(0, 2);
    const code = site.id.slice(0, 2);
    const zone = code === 'WM' ? 'ABCD'.indexOf(site.id[2]) + 1 : Number(site.id[2]);
    for (const n of ['一二三四'[zone - 1], zone]) {
      aliases.push(stem + n + '区', stem + '教学楼' + n + '区', code + n + '区');
    }
  }
  if (/^WM[A-E]$/.test(site.id)) aliases.push('明远' + site.id[2] + '栋');
  if (site.id === 'WT') aliases.push('图书馆东侧楼', '图书馆教学楼', '图文楼');
  if (site.id === 'ART') aliases.push('大学生活动中心', '大活', '文化艺术中心');
  if (site.id === 'B255892814') aliases.push('公路交通博物馆', '交通博物馆');
  if (site.id === 'SVC') aliases.push('一站式服务大厅', '办事大厅');
  if (site.id === 'EAST') aliases.push('朝晖运动场', '东区操场', '东操');
  if (site.id === 'WEST') aliases.push('鸿翔运动场', '西区操场', '西操');
  if (/^FOOD/.test(site.id)) aliases.push('食堂', site.name.replace('餐厅', '食堂'), '餐厅');
  if (site.id === 'LIB') aliases.push('图书馆', '逸夫图书馆', '主图书馆', '阅览室', '图书馆南广场');
  if (site.group === '学生公寓') {
    aliases.push('宿舍', '公寓', '寝室');
    const number = /^D(\d+)([AB]?)$/.exec(site.id);
    if (number) {
      const label = number[1] + '号';
      aliases.push(label + '宿舍', label + '宿舍楼', label + '楼', label + '公寓' + number[2]);
    }
  }
  if (site.group === '教学楼') aliases.push('教室', '上课', '教学楼');
  if (/1951|商业街/.test(site.name)) aliases.push('1951', '商业街', '一九五一');
  if (/生活荟/.test(site.name)) aliases.push('生活荟', '商业街', '下沉商业街');
  if (/体育|运动|球场/.test(site.name) || site.group === '运动空间') aliases.push('运动', '体育');
  if (/湖/.test(site.name)) aliases.push('湖', '散步');
  for (const row of roomRows ?? []) {
    const label = roomLabel(row[2], styles);
    if (label) aliases.push(label);
  }
  return [...new Set(aliases.filter(Boolean))];
}

export function createCampusIndex(meta) {
  return buildCampusIndex(meta);
}
