/**
 * CHU-World v5 零绿标 · 纯 3D 门洞与原地无缝进出管理器。
 * 1) 零地面渲染物体，无历史 armedExits / portal 垫片
 * 2) 维护关键建筑门洞豁免盒与安全出口（传送 / Esc 回退）
 * 3) findEnterableSiteContaining / distanceOutsideSite 驱动全校任意敞开 3D 门与连廊原地无缝进出
 */
import { DORM_ANGLE, DORM_ENTRY, EAST_PAIR, pairPoint } from './architecture/dormLayout.js';
import { ART_PORTAL, HALL, ROAD_ENTRIES, TIANXING, VENUES, hallPoint, hallOutline, venuePoint } from './architecture/layout.js';
import { ENTERABLE_ID_SET, LUCKIN, luckinPoint } from '../world/constants.js';
import { closestPointOnPolygon, pointInPolygon, polygonBounds, toPolygon } from '../physics/collision.js';

// Round 7/8 Bugfix (#9)：1951 商业街 1/2 号楼 2F 真实封闭室内轮廓（局部基准 (444.1, 279.92), rot=0.44，精确对齐玻璃大门门槛线，彻底排除门外 15–19m 露天 2F 露台）
const _1951_COS = Math.cos(0.44);
const _1951_SIN = Math.sin(0.44);
function local1951ToWorldRing(uvPts) {
  return uvPts.map(([u, v]) => [
    444.1 + u * _1951_COS - v * _1951_SIN,
    279.92 + u * _1951_SIN + v * _1951_COS,
  ]);
}
export const FLOOR_2F_POLYGONS = Object.freeze({
  // 1 号楼 2F（临窗简餐）：北侧玻璃双开门门槛精确位于 v = 31.82，东门 u = -8.65
  B1202005649: toPolygon(local1951ToWorldRing([
    [-38.0, 12.30],
    [-8.65, 11.75],
    [-8.65, 20.25],
    [-11.35, 20.25],
    [-11.35, 31.82],
    [-18.65, 31.82],
    [-25.00, 25.35],
    [-33.50, 18.30],
    [-38.00, 12.80],
  ])),
  // 2 号楼 2F（L 形非凸封闭室）：南门 v = 54.06、东翼玻璃门 u = -9.72、中厅临露台双开门 v = 63.92
  HS2: toPolygon(local1951ToWorldRing([
    [-14.20, 54.06],
    [-9.72, 54.06],
    [-9.72, 63.92],
    [-2.84, 63.92],
    [-2.84, 74.92],
    [-4.81, 74.92],
    [-4.81, 82.04],
    [-10.75, 82.04],
    [-10.75, 74.65],
    [-12.90, 74.65],
    [-14.20, 63.92],
  ])),
});

// Round 9 Stage 2 (#4)：北门 23 号公寓 1F 统一纳入双座共享门厅 [209]（x∈[579.85, 591.85], y∈[335.365, 366.625]），
// 踏入东侧玻璃大门（x=591.85, y≈350.90）即无缝切换第一人称，跨出大门即切回第三人称！
export const FLOOR_1F_POLYGONS = Object.freeze({
  // 21A 原始西北角延伸到商业街，首层只认真实楼体。北门位于楼体局部 x=1.87。
  D21A: toPolygon([[-1228.5, 69.1], [-1124, 66.5], [-1123.5, 84.75], [-1228, 87.36]]),
  D21B: toPolygon([[-1210.59, 127.83], [-1125.14, 125.35], [-1124.61, 143.65], [-1210.05, 146.12]]),
  D23A: toPolygon([
    [533.865, 317.035],
    [602.415, 317.035],
    [602.415, 335.365],
    [591.85, 335.365],
    [591.85, 366.625],
    [579.85, 366.625],
    [579.85, 335.365],
    [533.865, 335.365],
  ]),
  D23B: toPolygon([
    [533.865, 366.625],
    [579.85, 366.625],
    [579.85, 335.365],
    [591.85, 335.365],
    [591.85, 366.625],
    [602.415, 366.625],
    [602.415, 384.955],
    [533.865, 384.955],
  ]),
});

// 从 geo*.bin.gz 定位首层入口。玻璃双扇门半宽约 0.86 米，明远 E 沿用开放门厅。
const VERIFIED_TEACHING_MAIN_DOORS = {
  WMA: { x: -200.5, y: -68.0, label: '南正门' },
  WMB: { x: -272.08, y: -138.0, label: '南正门' },
  WMC: { x: -210.36, y: -206.0, label: '南正门' },
  WMD: { x: -66.4, y: -48.0, label: '北正门' },
  WME: { x: -69.2, y: -204.6, label: '南正门' },
  WX1: { x: -199.65, y: 136.0, label: '南正门' },
  WX2: { x: -196.23, y: 87.36, label: '东正门' },
  WX3: { x: -202.8, y: 42.56, label: '东正门' },
  WX4: { x: -139.6, y: 139.26, label: '东正门' },
  WH2: { x: -471.1, y: -180.15, label: '东正门' },
  WT: { x: 107.2, y: 6.1, label: '南正门' },
};

// 地图传送在门轴上从门槛向外退的距离（米）。窄人行道留在门阶前，
// 广场和退台门厅多退几米。图书馆避开南广场校庆雕塑，落在大台阶下段。
const APPROACH_METRES = Object.freeze({
  ART: 11, SVC: 13, LIB: 14.2, ROAD: 2.75, GYM: 10, SWIM: 9,
  FOOD1: 14, FOOD2: 8, FOOD3: 8, FOOD4: 6,
  WMA: 3.15, WMB: 3.65, WMC: 3.15, WMD: 4, WME: 7,
  WX1: 3.6, WX2: 10, WX3: 4, WX4: 8, WH1: 8, WH2: 3.4, WT: 4,
  D14: 9, D15: 9, D21A: 8, D21B: 8, D23A: 8, D23B: 8,
});

function makeCenterBoxPoly(x, y, hx = 4.2, hy = 4.2) {
  return [[[x - hx, y - hy], [x + hx, y - hy], [x + hx, y + hy], [x - hx, y + hy]]];
}

function isAtDoorThreshold(px, py, pz, lineX, lineY, z, yaw, halfW, outsideTol = 0.25, insideTol = 0.95, zTol = 1.65) {
  if (Math.abs((pz ?? 0) - z) > zTol) return false;
  const dx = px - lineX;
  const dy = py - lineY;
  const inX = Math.sin(yaw);
  const inY = Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightY = -Math.sin(yaw);
  const u = dx * rightX + dy * rightY;
  const v = dx * inX + dy * inY;
  return Math.abs(u) <= halfW && v >= -outsideTol && v <= insideTol;
}

export class IndoorManager {
  constructor(scene, index, collision) {
    this.scene = scene ?? null;
    this.index = index;
    this.collision = collision;
    this.entrances = [];        // 关键门洞列表（用于 BVH 门洞豁免与显式入口）
    this.siteDoors = new Map(); // siteId -> DoorDef[]
    this._enterableMeta = [];   // [{ site, poly, area }]（按面积升序，避免嵌套误判）
    this._initAllDoors();
  }

  _buildDoorsForSite(site) {
    const doors = [];
    const poly = toPolygon(site.polygon ?? site.poly);
    const b = poly ? polygonBounds(poly) : { minX: site.x - 10, maxX: site.x + 10, minY: site.y - 10, maxY: site.y + 10 };
    const cx = (b.minX + b.maxX) * 0.5;
    const cy = (b.minY + b.maxY) * 0.5;
    const w = b.maxX - b.minX;
    const h = b.maxY - b.minY;

    const addDoor = (suffix, label, isMain, outX, outY, outZ, inYaw, halfW = 3.2, extra = {}) => {
      const inDx = Math.sin(inYaw);
      const inDy = Math.cos(inYaw);
      const inX = extra.inX ?? (outX + inDx * 1.45);
      const inY = extra.inY ?? (outY + inDy * 1.45);
      const inZ = extra.inZ ?? outZ;
      const spawnX = extra.spawnX ?? (outX + inDx * 4.1);
      const spawnY = extra.spawnY ?? (outY + inDy * 4.1);
      const returnX = extra.returnX ?? (outX - inDx * 2.2);
      const returnY = extra.returnY ?? (outY - inDy * 2.2);

      const safeRet = outZ >= 2.8
        ? { x: returnX, y: returnY }
        : (this.collision?.isSafe?.(returnX, returnY, 0.55)
          ? { x: returnX, y: returnY }
          : (this.collision?.findNearestSafeGround?.(returnX, returnY, 0.55) ?? { x: outX, y: outY }));

      const lineX = extra.lineX ?? ((outX + inX) * 0.5);
      const lineY = extra.lineY ?? ((outY + inY) * 0.5);

      doors.push({
        id: `door-${site.id}-${suffix}`,
        doorId: `${site.id}-${suffix}`,
        siteId: site.id,
        name: site.name,
        label,
        isMain,
        group: site.group,
        outX,
        outY,
        outZ,
        inX,
        inY,
        inZ,
        lineX,
        lineY,
        spawnX,
        spawnY,
        spawnZ: inZ,
        inYaw,
        outYaw: inYaw + Math.PI,
        halfW,
        enterHalfW: extra.enterHalfW ?? halfW,
        exemptHalfW: extra.exemptHalfW,
        exemptHalfD: extra.exemptHalfD,
        outsideTol: extra.outsideTol ?? 0.25,
        insideTol: extra.insideTol ?? 0.95,
        halfD: extra.halfD ?? 1.55,
        exitHalfD: extra.exitHalfD ?? 1.75,
        entryLevel: extra.entryLevel ?? 1,
        seamlessInPlace: extra.seamlessInPlace ?? false,
        returnPos: { x: safeRet.x, y: safeRet.y, z: outZ, yaw: inYaw + Math.PI },
      });
    };

    const probeSafeOutside = (tx, ty, nx, ny, margin = 0.6) => {
      for (const offset of [0.6, 1.3, 2.0, 3.0]) {
        const px = tx + nx * offset;
        const py = ty + ny * offset;
        if (!this.collision || this.collision.isSafe(px, py, margin)) {
          return { x: px, y: py };
        }
      }
      return null;
    };

    if (site.id === 'LIB') {
      // 逸夫图书馆：U-04/P1-03 收窄至中心真实敞开玻璃双开门洞（x∈[-5.65, -0.35], halfW=2.65），杜绝两侧玻璃幕墙提前吸人
      addDoor('main', '二层正门', true, -3.0, 84.8, 4.36, 0, 2.65, {
        inX: -3.0, inY: 86.2, inZ: 4.36,
        lineX: -3.0, lineY: 85.5,
        spawnX: -3.0, spawnY: 91.0,
        returnX: -3.0, returnY: 82.4,
        halfD: 1.55, exitHalfD: 1.9,
        outsideTol: 0.2, insideTol: 0.95,
        entryLevel: 2,
      });
      const east = probeSafeOutside(b.maxX, cy - 8, 1, 0, 0.7);
      if (east) addDoor('east', '东侧小门', false, east.x, east.y, 0, -Math.PI / 2, 3.2, { entryLevel: 2 });
      const west = probeSafeOutside(b.minX, cy - 12, -1, 0, 0.7);
      if (west) addDoor('west', '西侧小门', false, west.x, west.y, 0, Math.PI / 2, 3.2, { entryLevel: 2 });
    } else if (site.id === 'ART') {
      for (const dir of [1, -1]) {
        const west = dir === 1;
        const x = west ? ART_PORTAL.west : ART_PORTAL.east;
        for (const offset of [-ART_PORTAL.offset, ART_PORTAL.offset]) {
          const y = ART_PORTAL.y + offset;
          const main = west && offset < 0;
          const label = (west ? '树蕙园广场西门' : '天问路东门') + (offset < 0 ? '南侧' : '北侧');
          addDoor(main ? 'main' : (west ? 'west' : 'east') + offset, label, main,
            x - dir, y, ART_PORTAL.z, dir * Math.PI / 2, 1.32, {
              lineX: x, lineY: y, inX: x + dir, inY: y, inZ: ART_PORTAL.z,
              spawnX: x + dir * 1.2, spawnY: y, returnX: x - 2.5 * dir, returnY: y,
              enterHalfW: 1.28, exemptHalfW: 1.3, exemptHalfD: 0.8, seamlessInPlace: true,
            });
        }
      }
    } else if (site.id === 'FOOD4') {
      const { x, y, angle } = TIANXING;
      const nx = -Math.sin(angle), ny = Math.cos(angle);
      // 只有中间一对玻璃门是开口。避免在旧外轮廓上提前进入，或从后厨窗口穿墙。
      addDoor('south', '商业街正门', true, x - nx, y - ny, 0.31, -angle, 0.85, {
        lineX: x, lineY: y, inX: x + nx, inY: y + ny, inZ: 0.31,
        spawnX: x + nx * 1.4, spawnY: y + ny * 1.4,
        returnX: x - nx * 2.7, returnY: y - ny * 2.7,
        enterHalfW: 0.84, exemptHalfW: 0.86, exemptHalfD: 0.76, seamlessInPlace: true,
      });
    } else if (VENUES[site.id]) {
      const venue = VENUES[site.id];
      for (const [pos, u, label] of [['main', 0, '正门'], ['west', -5, '西门扇'], ['east', 5, '东门扇']]) {
        const [x, y] = venuePoint(venue, u, -0.66);
        const [ox, oy] = venuePoint(venue, u, -1.7);
        const [ix, iy] = venuePoint(venue, u, 0.36);
        const [sx, sy] = venuePoint(venue, u, 1.58);
        addDoor(pos, '北广场' + label, pos === 'main', ox, oy, 0.31, Math.PI - venue.angle, 0.83, {
          lineX: x, lineY: y, inX: ix, inY: iy, inZ: 0.31, spawnX: sx, spawnY: sy,
          enterHalfW: 0.72, exemptHalfW: 0.83, exemptHalfD: 0.99, seamlessInPlace: true,
        });
      }
    } else if (site.id === 'ROAD') {
      for (const { name, label, x, y, yaw, half } of ROAD_ENTRIES) {
        const dx = Math.sin(yaw), dy = -Math.cos(yaw);
        addDoor(name, label, name === 'east', x + dx, y + dy, 0.31, -yaw, half, {
          lineX: x, lineY: y, inX: x - dx, inY: y - dy, inZ: 0.31,
          spawnX: x - 1.35 * dx, spawnY: y - 1.35 * dy,
          returnX: x + 2.2 * dx, returnY: y + 2.2 * dy,
          enterHalfW: half, exemptHalfW: half, exemptHalfD: 0.7, seamlessInPlace: true,
        });
      }
    } else if (site.id === 'SVC') {
      const [x, y] = hallPoint(HALL.front);
      const [ox, oy] = hallPoint(HALL.front - 0.95);
      const [sx, sy] = hallPoint(HALL.front + 3.2);
      addDoor('main', '中心广场拱廊正门', true, ox, oy, HALL.floors[0], Math.PI / 2 - HALL.angle, 1.86, {
        lineX: x, lineY: y, spawnX: sx, spawnY: sy,
        enterHalfW: 1.81, exemptHalfW: 1.78, exemptHalfD: 0.85, seamlessInPlace: true,
      });
    } else if (site.id === 'MAKER_CAFE') {
      // 明远创客咖啡临湖双开玻璃正门
      addDoor('main', '创客咖啡正门', true, -121.5, -74.9, 0, 0, 2.6, {
        inX: -121.5, inY: -73.8, inZ: 0,
        spawnX: -121.5, spawnY: -71.5,
        returnX: -121.5, returnY: -76.9,
        halfD: 1.4, exitHalfD: 1.4,
        entryLevel: 1,
      });
    } else if (EAST_PAIR[site.id]) {
      const { x, y, z } = DORM_ENTRY;
      const at = delta => pairPoint(site.id, x, y + delta);
      const [lineX, lineY] = at(0), [outX, outY] = at(-1.25);
      const [inX, inY] = at(1), [spawnX, spawnY] = at(3.6), [returnX, returnY] = at(-4.65);
      addDoor('main', '弧形门厅正门', true, outX, outY, z, -DORM_ANGLE, 0.94, {
        lineX, lineY, inX, inY, inZ: z, spawnX, spawnY, returnX, returnY,
        enterHalfW: 0.9, exemptHalfW: 0.95, exemptHalfD: 0.52, seamlessInPlace: true,
      });
    } else if (site.id === 'D21A') {
      // 鸿渐园 21 号公寓 A 座（男生宿舍）：仅保留真实北向玻璃正门（带「21号学生公寓 A 座」牌匾与闸机），彻底清除南/西/东实墙假门！
      addDoor('main', '21A 北正门', true, -1173.9, 87.7, 0.27, Math.PI, 0.86, {
        inX: -1173.9, inY: 84.76, inZ: 0.27,
        lineX: -1173.9, lineY: 86.23, enterHalfW: 0.78, outsideTol: 0.05,
        exemptHalfW: 0.78, exemptHalfD: 1.0, seamlessInPlace: true,
        spawnX: -1173.9, spawnY: 81.8,
        returnX: -1173.9, returnY: 91.2,
        halfD: 2.2, exitHalfD: 2.1,
        entryLevel: 1,
      });
    } else if (site.id === 'WH1') {
      // 鸿远教学楼一区（长安都柏林国际交通学院）：北正门直达 1F 共享研讨区大厅（北排 5 间挡路教室已在渲染/碰撞层同步移除）
      addDoor('main', '北正门（长安都柏林）', true, -504.3, -73.8, 0.25, Math.PI, 3.4, {
        inX: -504.3, inY: -78.2, inZ: 0.25,
        spawnX: -504.3, spawnY: -94.0,
        returnX: -504.3, returnY: -71.5,
        halfD: 2.2, exitHalfD: 2.0,
        entryLevel: 1,
      });
      addDoor('west', '西门厅侧门', false, -518.6, -104.0, 0.25, Math.PI / 2, 3.0, {
        inX: -515.5, inY: -104.0, inZ: 0.25,
        spawnX: -512.0, spawnY: -104.0,
        returnX: -521.0, returnY: -104.0,
        halfD: 2.0, exitHalfD: 2.0,
        entryLevel: 1,
      });
      addDoor('south', '南侧门', false, -506.0, -127.8, 0.25, 0, 3.4, {
        inX: -506.0, inY: -124.8, inZ: 0.25,
        spawnX: -506.0, spawnY: -120.5,
        returnX: -506.0, returnY: -130.0,
        halfD: 2.0, exitHalfD: 2.0,
        entryLevel: 1,
      });
    } else if (site.id === 'D21B') {
      // 鸿渐园 21 号公寓 B 座（女生宿舍）：仅保留真实南向玻璃正门（朝向中间下沉广场），彻底清除空白外墙假门！
      addDoor('main', '21B 南正门', true, -1167.9, 125.0, 0.27, 0, 0.9, {
        inX: -1167.9, inY: 127.9, inZ: 0.27,
        lineX: -1167.9, lineY: 126.45,
        enterHalfW: 0.8, outsideTol: 0.05, insideTol: 0.95,
        exemptHalfW: 0.8, exemptHalfD: 1.0,
        seamlessInPlace: true,
        spawnX: -1168.1, spawnY: 131.2,
        returnX: -1168.1, returnY: 121.8,
        halfD: 2.2, exitHalfD: 2.1,
        entryLevel: 1,
      });
    } else if (site.id === 'D23A' || site.id === 'D23B') {
      // Round 9 Stage 2 (#4)：北门 23 号公寓双座共享门厅 [209] 东侧真实敞开玻璃双开门（x=591.85, y∈[349.80, 352.00]）
      addDoor('main', '23号公寓共享门厅正门', true, 593.0, 350.9, 0.31, -Math.PI / 2, 1.45, {
        inX: 590.5, inY: 350.9, inZ: 0.31,
        lineX: 591.85, lineY: 350.9,
        enterHalfW: 1.55,
        outsideTol: 0.25, insideTol: 1.15,
        spawnX: 589.2, spawnY: site.id === 'D23A' ? 348.5 : 353.3,
        returnX: 594.6, returnY: 350.9,
        halfD: 1.6, exitHalfD: 1.6,
        entryLevel: 1, seamlessInPlace: true,
      });
    } else if (site.id === 'HS2') {
      // 1951 商业街 · 2 号楼（泡芙盒子 / 一只酸奶牛 / 轻食窗口 / 悸动烧仙草）：
      // 彻底移除误建在波纹金属侧墙上的宽幅假门，严格按 [481] 实测敞开玻璃大门洞（门宽 1.66m，半宽 0.78m，门外容差 0.06m）设定，
      // 确保撞两侧实体墙或固定玻璃绝不触发进入，仅在真实踏入大门边界时平稳进店！
      const inYawEast = Math.atan2(-Math.cos(0.44), -Math.sin(0.44)); // -2.011 rad（垂直门面朝室内 -u）
      const addShopDoor = (suffix, label, isMain, lx, ly, yaw) => {
        const dx = Math.sin(yaw);
        const dy = Math.cos(yaw);
        addDoor(suffix, label, isMain, lx - dx * 0.7, ly - dy * 0.7, 0.31, yaw, 0.82, {
          inX: lx + dx * 0.9,
          inY: ly + dy * 0.9,
          inZ: 0.31,
          lineX: lx,
          lineY: ly,
          enterHalfW: 0.78,
          outsideTol: 0.06,
          insideTol: 0.85,
          spawnX: lx + dx * 1.15,
          spawnY: ly + dy * 1.15,
          returnX: lx - dx * 1.55,
          returnY: ly - dy * 1.55,
          halfD: 1.0,
          exitHalfD: 1.1,
          entryLevel: 1,
        });
      };
      addShopDoor('puff-box', '泡芙盒子正门', true, 413.17, 338.94, inYawEast);
      addShopDoor('yogurt-cow', '一只酸奶牛正门', false, 410.88, 343.95, inYawEast);
      addShopDoor('light-food', '轻食窗口正门', false, 414.76, 330.01, inYawEast);
      addShopDoor('grass-jelly', '悸动烧仙草正门', false, 406.24, 349.15, inYawEast);
      addShopDoor('south-door', '2号楼南门', false, 409.52, 321.05, -0.44);
    } else {
      const verifiedMain = VERIFIED_TEACHING_MAIN_DOORS[site.id];
      const glassEntry = Boolean(verifiedMain && site.id !== 'WME');
      const isDining = /^FOOD/.test(site.id);
      const mainHalfW = isDining ? 6.0 : 4.2;
      const sideHalfW = isDining ? 4.8 : 3.4;

      // 关键修复：将候选门点投影到建筑真实多边形墙边并沿真实法线生成门洞（根治 WX1/WX3/WX4 等凹形楼门洞飘到草坪上/错位进别楼）
      const addPolygonSnappedDoor = (suffix, label, isMain, probeX, probeY, halfW, halfD = 1.9, exitHalfD = 1.95) => {
        if (!poly) return false;
        const edge = closestPointOnPolygon(probeX, probeY, poly);
        if (!Number.isFinite(edge.distance)) return false;
        const ex = edge.bx - edge.ax;
        const ey = edge.by - edge.ay;
        const elen = Math.hypot(ex, ey);
        if (elen < 1e-4) return false;
        let nx = -ey / elen;
        let ny = ex / elen;
        if (pointInPolygon(edge.x + nx * 0.12, edge.y + ny * 0.12, poly)) {
          nx = -nx;
          ny = -ny;
        }
        // 确保外侧点确实落在建筑外
        let outX = edge.x + nx * 0.9;
        let outY = edge.y + ny * 0.9;
        if (pointInPolygon(outX, outY, poly)) return false;
        if (this.collision && !this.collision.isSafe(outX, outY, 0.45)) {
          const altOutX = edge.x + nx * 1.6;
          const altOutY = edge.y + ny * 1.6;
          if (!pointInPolygon(altOutX, altOutY, poly) && this.collision.isSafe(altOutX, altOutY, 0.45)) {
            outX = altOutX;
            outY = altOutY;
          } else {
            return false;
          }
        }
        // 确保内侧触发点与进门落点 100% 落在当前建筑实体轮廓内
        let inX = edge.x - nx * 1.1;
        let inY = edge.y - ny * 1.1;
        if (!pointInPolygon(inX, inY, poly)) {
          inX = edge.x - nx * 0.55;
          inY = edge.y - ny * 0.55;
          if (!pointInPolygon(inX, inY, poly)) return false;
        }
        let spawnX = inX;
        let spawnY = inY;
        for (const depth of [3.2, 2.4, 1.8, 1.2]) {
          const cxCand = edge.x - nx * depth;
          const cyCand = edge.y - ny * depth;
          if (pointInPolygon(cxCand, cyCand, poly)) {
            spawnX = cxCand;
            spawnY = cyCand;
            break;
          }
        }
        const inYaw = Math.atan2(-nx, -ny);
        const returnX = edge.x + nx * 2.2;
        const returnY = edge.y + ny * 2.2;
        const enterHalfW = isDining ? (isMain ? 4.2 : 3.4) : Math.min(halfW, 3.2);
        addDoor(suffix, label, isMain, outX, outY, 0, inYaw, halfW, {
          inX, inY, lineX: edge.x, lineY: edge.y, enterHalfW,
          outsideTol: 0.22, insideTol: 0.95,
          ...(isMain && glassEntry && {
            inZ: 0.31, outsideTol: 0, exemptHalfW: 0.85, exemptHalfD: 0.72, seamlessInPlace: true,
          }),
          spawnX, spawnY, returnX, returnY, halfD, exitHalfD,
        });
        return true;
      };

      const southOk = verifiedMain
        ? addPolygonSnappedDoor('main', verifiedMain.label, true, verifiedMain.x, verifiedMain.y, glassEntry ? 0.85 : mainHalfW, 1.9, 1.95)
        : addPolygonSnappedDoor('south', '南正门', true, cx, b.minY - 0.5, mainHalfW, 1.9, 1.95);
      if (!southOk && Array.isArray(site.outside) && site.outside.length >= 2) {
        const ox = Number(site.outside[0]);
        const oy = Number(site.outside[1]);
        const ok = addPolygonSnappedDoor('main', '正大门', true, ox, oy, mainHalfW, 1.9, 1.95);
        if (!ok) {
          const yaw = Math.atan2(site.x - ox, site.y - oy);
          addDoor('main', '正大门', true, ox, oy, 0, yaw, mainHalfW);
        }
      }

      if (w > 18 || h > 14) {
        addPolygonSnappedDoor('east', '东侧小门', false, b.maxX + 0.5, cy, sideHalfW, 1.9, 1.95);
        addPolygonSnappedDoor('west', '西侧小门', false, b.minX - 0.5, cy, sideHalfW, 1.9, 1.95);
      }
      if (isDining || w > 40) {
        addPolygonSnappedDoor('north', '北侧小门', false, cx, b.maxY + 0.5, sideHalfW, 1.9, 1.95);
      }
      // 采芹苑南西/南东侧门与西侧台阶小门精准补全（触发线严格收在门面 y=99.85，不再门外 4m 提前吸入！）
      if (site.id === 'FOOD3') {
        addDoor('sw-side', '西南小门', false, -912.5, 98.0, 0, 0, 3.8, {
          inX: -912.5, inY: 100.8, lineX: -912.5, lineY: 99.85, enterHalfW: 3.0,
          outsideTol: 0.22, insideTol: 0.95,
          spawnX: -912.5, spawnY: 104.5, returnX: -912.5, returnY: 95.8,
          halfD: 2.3, exitHalfD: 2.0,
        });
        addDoor('se-side', '东南小门', false, -871.0, 98.0, 0, 0, 3.8, {
          inX: -871.0, inY: 100.8, lineX: -871.0, lineY: 99.85, enterHalfW: 3.0,
          outsideTol: 0.22, insideTol: 0.95,
          spawnX: -871.0, spawnY: 104.5, returnX: -871.0, returnY: 95.8,
          halfD: 2.3, exitHalfD: 2.0,
        });
      }
      // 滋兰苑东南部西餐厅独立门
      if (site.id === 'FOOD2') {
        addDoor('cafe', '西餐厅侧门', false, -481.7, 62.6, 0, 0, 3.0, {
          inX: -481.7, inY: 64.2, spawnX: -481.7, spawnY: 67.2, returnX: -481.7, returnY: 60.4,
        });
      }
      // Round 7/8 Bugfix (#11.2)：树蕙园（FOOD1）撤销原 x=508 假门，改为西南侧真实外部楼梯 2F & 3F 敞开大门入口
      if (site.id === 'FOOD1') {
        addDoor('2f-sw', '2F 西南外部楼梯入口', false, 477.6, 50.1, 4.63, 0, 2.1, {
          inX: 477.6, inY: 51.8, inZ: 4.63,
          lineX: 477.6, lineY: 50.85,
          enterHalfW: 2.0,
          outsideTol: 0.45, insideTol: 1.15,
          spawnX: 477.6, spawnY: 53.8,
          returnX: 477.6, returnY: 49.6,
          halfD: 1.4, exitHalfD: 1.6,
          entryLevel: 2,
        });
        addDoor('3f-sw', '3F 西南外部楼梯入口', false, 474.25, 50.1, 8.95, 0, 1.8, {
          inX: 474.25, inY: 51.8, inZ: 8.95,
          lineX: 474.25, lineY: 50.85,
          enterHalfW: 1.75,
          outsideTol: 0.45, insideTol: 1.15,
          spawnX: 474.25, spawnY: 53.8,
          returnX: 474.25, returnY: 49.6,
          halfD: 1.4, exitHalfD: 1.6,
          entryLevel: 3,
        });
      }

      if (!doors.length) {
        const fallback = this.collision?.findSafeEntranceForSite?.(site, 1.2);
        if (fallback) addDoor('main', '主入口', true, fallback.x, fallback.y, 0, fallback.facingYaw ?? 0, 3.5);
      }
    }
    if (site.id === LUCKIN.key) {
      const [ox, oy] = luckinPoint(0, -0.7);
      const [sx, sy] = luckinPoint(0, LUCKIN.entryDepth);
      addDoor('luckin', '瑞幸咖啡正门', false, ox, oy, 0.31, -LUCKIN.angle, 0.80, {
        lineX: LUCKIN.x, lineY: LUCKIN.y, enterHalfW: 0.78, outsideTol: 0.06, insideTol: 0.85,
        spawnX: sx, spawnY: sy, entryLevel: 1,
      });
    }
    return doors;
  }

  _initAllDoors() {
    for (const site of this.index.sites) {
      if (!ENTERABLE_ID_SET.has(site.id) || !this.index.getIndoorAccess(site.id)) continue;
      const doors = this._buildDoorsForSite(site);
      if (!doors.length) continue;
      this.siteDoors.set(site.id, doors);
      for (const d of doors) this.entrances.push(d);
      const poly = toPolygon(site.polygon ?? site.poly);
      if (poly) {
        const b = polygonBounds(poly);
        this._enterableMeta.push({ site, poly, bounds: b, area: (b.maxX - b.minX) * (b.maxY - b.minY) });
      }
    }
    this._enterableMeta.sort((a, b) => a.area - b.area);
  }

  /** 判断某个门洞是否经过真实 3D 坐标核实（仅核实过的门允许 BVH 豁免盒与显式触发，杜绝假侧门贴墙瞬间穿进宿舍/教学楼！）。 */
  _isVerifiedDoor(d) {
    if (!d) return false;
    if (EAST_PAIR[d.siteId]) return d.isMain;
    if (d.doorId === LUCKIN.key + '-luckin' || d.siteId === 'ART' || d.siteId === 'ROAD') return true;
    if ([
      'LIB', 'MAKER_CAFE', 'D21A', 'D21B', 'D23A', 'D23B', 'WH1', 'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4', 'GYM', 'SWIM',
      'HS2',
      'B255892580', 'B393548955', 'B1202005693', 'B1547090977', 'BC', 'BCC', 'SVC', 'LIB-W',
    ].includes(d.siteId)) {
      return d.isMain || ['LIB', 'WH1', 'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4', 'GYM', 'SWIM', 'HS2'].includes(d.siteId);
    }
    // 放行全部 12 栋教学楼经实测校准的真实正门（绝不放行宿舍 14/15 或教学楼推断假侧门）
    return Boolean(d.isMain && VERIFIED_TEACHING_MAIN_DOORS[d.siteId]);
  }

  /**
   * 仅对已核实真实门洞注册 BVH 豁免盒，绝不再给宿舍/教学楼推断的假侧门乱切实心墙面与玻璃窗！
   */
  registerBvhDoorExemptions(bvhCollider) {
    if (!bvhCollider?.addExemptionBox) return;
    for (const d of this.entrances) {
      if (!this._isVerifiedDoor(d)) continue;
      const inX = Math.sin(d.inYaw);
      const inY = Math.cos(d.inYaw);
      const rx = Math.cos(d.inYaw);
      const ry = -Math.sin(d.inYaw);
      const hw = d.exemptHalfW ?? d.halfW + 0.6;
      const hd = d.exemptHalfD ?? 2.0;
      const cx = (d.outX + d.inX) * 0.5;
      const cy = (d.outY + d.inY) * 0.5;
      const ex = Math.abs(rx) * hw + Math.abs(inX) * hd;
      const ey = Math.abs(ry) * hw + Math.abs(inY) * hd;
      bvhCollider.addExemptionBox(cx - ex, cy - ey, d.outZ - 0.5, cx + ex, cy + ey, d.outZ + 3.0);
    }
  }

  /** 按高度 z 返回该建筑在该层的精确室内轮廓（1951 1/2 号楼 2F 收紧至玻璃门内；23 号公寓 1F 纳入双座共享门厅 [209]）。 */
  getSitePolygonAtZ(site, z = 0) {
    const pz = Number.isFinite(z) ? z : 0;
    if (pz >= 3.6 && site?.id && FLOOR_2F_POLYGONS[site.id]) {
      return FLOOR_2F_POLYGONS[site.id];
    }
    if (pz < 3.4 && site?.id && FLOOR_1F_POLYGONS[site.id]) {
      return FLOOR_1F_POLYGONS[site.id];
    }
    return toPolygon(site?.polygon ?? site?.poly);
  }

  /** 查询 (x, y, z) 是否位于某栋开放建筑轮廓内（地下负一层 z < -1.5 或站在屋顶上方时绝不误判进入室内！）。 */
  findEnterableSiteContaining(x, y, z = 0) {
    const pz = z ?? 0;
    if (pz < -1.5) return null;
    // 共享门厅屋面与雨棚低于两端宿舍楼，不能按两座塔楼的最高层判断。
    if (pz >= 3.5 && x >= 579.4 && x <= 597.6 && y >= 334.8 && y <= 367.0) return null;
    for (let i = 0; i < this._enterableMeta.length; i++) {
      const m = this._enterableMeta[i];
      const activePoly = (pz >= 3.6 && FLOOR_2F_POLYGONS[m.site.id])
        ? FLOOR_2F_POLYGONS[m.site.id]
        : ((pz < 3.4 && FLOOR_1F_POLYGONS[m.site.id]) ? FLOOR_1F_POLYGONS[m.site.id] : m.poly);
      const b = activePoly === m.poly ? m.bounds : polygonBounds(activePoly);
      if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) continue;
      if (!pointInPolygon(x, y, activePoly)) continue;
      if (m.maxFloorZ == null) {
        const floors = this.getBuildingFloors(m.site.id)?.floors ?? [];
        m.maxFloorZ = floors.reduce((z, f) => Math.max(z, f.z), -Infinity);
      }
      if (Number.isFinite(m.maxFloorZ) && pz >= m.maxFloorZ + 1.5) continue;
      // 低翼屋面须同时在实体墙与楼板树上向上查空。25m 足以覆盖图书馆、修远中庭与体育馆挑空。
      const bvh = this.collision?.bvh;
      if (pz >= 3.5 && bvh?.ready && bvh.floorReady && bvh.hasHeadroom?.(x, y, pz, 25)) continue;
      return m.site;
    }
    return null;
  }

  /** 共享门厅内维持当前归属，进入对座独有的 1F 区域才切换，防止在重叠区来回切换。 */
  getDorm23Transfer(player, siteId, level) {
    if (level !== 1 || player.z >= 3.4) return null;
    const other = siteId === 'D23A' ? 'D23B' : siteId === 'D23B' ? 'D23A' : null;
    if (!other || pointInPolygon(player.x, player.y, FLOOR_1F_POLYGONS[siteId])) return null;
    return pointInPolygon(player.x, player.y, FLOOR_1F_POLYGONS[other]) ? other : null;
  }

  /** 返回点在建筑该层室内轮廓外的距离；位于轮廓内部则返回 0。 */
  distanceOutsideSite(x, y, site, z = 0) {
    const poly = this.getSitePolygonAtZ(site, z);
    if (!poly) return Infinity;
    if (pointInPolygon(x, y, poly)) return 0;
    return closestPointOnPolygon(x, y, poly).distance;
  }

  /**
   * U-06 & Round 7/8 Bugfix (#9)：严格门线/外沿退出检测：
   * - 1951 1/2 号楼二层以精确玻璃大门门槛为界，滞回 0.18m，跨出大门一步到 2F 露台即瞬切第三人称；
   * - 修远一/二开放走廊滞回 0.30m，其余建筑 0.36m。
   */
  checkAutoExit(player, site) {
    if (!player || !site) return false;
    const pz = player.z ?? 0;
    const distOut = this.distanceOutsideSite(player.x, player.y, site, pz);
    if (distOut <= 0) return false;
    const is1951Upper = pz >= 3.6 && Boolean(FLOOR_2F_POLYGONS[site.id]);
    const threshold = is1951Upper ? 0.18 : ((site.id === 'WX1' || site.id === 'WX2') ? 0.30 : 0.36);
    return distOut > threshold;
  }

  getDoorsForSite(siteId) {
    return this.siteDoors.get(siteId) ?? [];
  }

  /** 室外仅对经核实的真实正/侧门洞且人物真正跨到门线处触发进门（不再站在门外 2~4m 提前吸入室内！）。 */
  checkAutoEnter(player, speedNow = 0) {
    if (!player || speedNow < 0.22) return null;
    const vx = player.vx ?? 0;
    const vy = player.vy ?? 0;
    const vLen = Math.hypot(vx, vy);
    const vdx = vLen > 0.05 ? vx / vLen : Math.sin(player.heading ?? 0);
    const vdy = vLen > 0.05 ? vy / vLen : Math.cos(player.heading ?? 0);

    for (const d of this.entrances) {
      if (!this._isVerifiedDoor(d)) continue;
      if (!isAtDoorThreshold(
        player.x, player.y, player.z,
        d.lineX ?? ((d.outX + d.inX) * 0.5),
        d.lineY ?? ((d.outY + d.inY) * 0.5),
        d.outZ, d.inYaw,
        d.enterHalfW ?? d.halfW,
        d.outsideTol ?? 0.25,
        d.insideTol ?? 0.95,
      )) continue;
      const inX = Math.sin(d.inYaw);
      const inY = Math.cos(d.inYaw);
      if (vdx * inX + vdy * inY > 0.22) return d;
    }
    return null;
  }

  findNearestEntrance(px, py, maxDistance = 5.0) {
    let best = null;
    let bestDist = maxDistance;
    for (const ent of this.entrances) {
      const d = Math.hypot(ent.outX - px, ent.outY - py);
      if (d <= bestDist) {
        bestDist = d;
        best = { entrance: ent, distance: d };
      }
    }
    return best;
  }

  /** 返回建筑室内楼层列表（walkPolygon 紧贴外墙真实门洞）。 */
  getBuildingFloors(siteId) {
    if (!ENTERABLE_ID_SET.has(siteId)) return null;
    const access = this.index.getIndoorAccess(siteId);
    if (!access) return null;
    const site = this.index.byId.get(siteId);

    if (siteId === 'MAKER_CAFE') {
      const poly = [[[-128.2, -74.5], [-114.8, -74.5], [-114.8, -68.9], [-128.2, -68.9]]];
      return {
        site,
        floors: [{
          level: 1,
          label: '1F',
          name: '明远创客咖啡 · 1F 吧台与创客区',
          x: -121.5,
          y: -71.5,
          z: 0.1,
          yaw: 0,
          walkPolygon: poly,
          walkInset: 0.32,
          isHall: true,
        }],
        defaultIndex: 0,
      };
    }

    // D21A / D21B 精装宿舍楼 & 全部教学楼：按 level 严格去重合并，绝不出现两个 1F 按钮！
    if (access.kind === 'rooms') {
      const byLevel = new Map();
      const isTeaching = /^(W[MXH]|WT)/.test(siteId);
      const isDorm21 = siteId === 'D21A' || siteId === 'D21B';

      const is1951Shop = /^B12020056(49|50|52|53)$|^HS2$/.test(siteId);
      const shop2fPoly = FLOOR_2F_POLYGONS[siteId] ?? [[[384, 273], [452, 273], [452, 382], [384, 382]]];
      const d23LobbyPoly = /^D23[AB]$/.test(siteId) ? FLOOR_1F_POLYGONS[siteId] : null;
      for (const lvl of access.levels) {
        const view = this.index.getIndoorView(siteId, { level: lvl, room: 1 });
        const floorZ = view ? Math.max(-4.5, (view.eye?.[2] ?? 1.8) - 1.52) : 0;
        const eyeX = view?.eye?.[0] ?? site.x;
        const eyeY = view?.eye?.[1] ?? site.y;
        byLevel.set(lvl, {
          level: lvl,
          label: lvl < 0 ? `B${Math.abs(lvl)}F` : `${lvl}F`,
          name: view?.label || `${lvl} 层`,
          x: eyeX,
          y: eyeY,
          z: floorZ,
          yaw: view ? Math.atan2(view.target[0] - eyeX, view.target[1] - eyeY) : 0,
          walkPolygon: (is1951Shop && lvl >= 2) ? shop2fPoly : ((lvl === 1 && d23LobbyPoly) ? d23LobbyPoly : (site.polygon ?? (view?.roomPolygon ?? makeCenterBoxPoly(eyeX, eyeY, 2.8, 3.8)))),
          walkInset: 0.38,
          isHall: false,
        });
      }

      if (isDorm21) {
        // 移除 21A/21B 的 B1 逻辑层级，避免与西区地下生活荟商业街/超市空间冲突产生界面与颜色突变
        byLevel.delete(-1);
        byLevel.set(1, {
          level: 1,
          label: '1F',
          name: siteId === 'D21A' ? '21A 男生宿舍 · 1F 门厅与电梯厅' : '21B 女生宿舍 · 1F 门厅与电梯厅',
          x: siteId === 'D21A' ? -1176.0 : -1167.6,
          y: siteId === 'D21A' ? 76.9 : 135.7,
          z: 0.27,
          yaw: siteId === 'D21A' ? Math.PI : 0,
          walkPolygon: FLOOR_1F_POLYGONS[siteId],
          walkInset: 0.38,
          isHall: true,
        });
      }

      // 优先使用 data.stops 中的真实共享大厅/中庭坐标（如 WH1「鸿远 · 共享研讨区」、WX2「修远 · 天光中庭」）覆盖同层周边机房！
      const extraStops = (this.index.stopsBySite?.get(siteId) ?? site.stops ?? []).filter(s => s.inside);
      for (const s of extraStops) {
        const lvl = Number.isFinite(Number(s.level)) ? Number(s.level) : 1;
        if (isDorm21 && lvl <= 1) continue; // 保留实测首层门厅，地下商业街不挂到宿舍。
        const isGroundHall = /中庭|门厅|大厅|共享研讨|书廊/.test(s.name || '');
        if (!isGroundHall && byLevel.has(lvl)) continue;
        const floorZ = Math.max(-4.5, (s.eye[2] ?? 1.8) - 1.52);
        byLevel.set(lvl, {
          level: lvl,
          label: lvl < 0 ? `B${Math.abs(lvl)}F` : `${lvl}F`,
          name: s.name,
          x: s.eye[0],
          y: s.eye[1],
          z: lvl === 1 && isGroundHall ? Math.min(floorZ, 0.45) : floorZ,
          yaw: Math.atan2(s.target[0] - s.eye[0], s.target[1] - s.eye[1]),
          walkPolygon: (lvl === 1 && d23LobbyPoly) ? d23LobbyPoly : (site.polygon ?? makeCenterBoxPoly(s.eye[0], s.eye[1], 4.5, 4.5)),
          walkInset: 0.38,
          isHall: isGroundHall,
        });
      }

      // 23 号两座从 2F 才有寝室，最后写入共享门厅，覆盖 B 座自带的参观站点。
      if (d23LobbyPoly) {
        byLevel.set(1, {
          level: 1,
          label: '1F',
          name: `北门 23 号公寓 ${siteId === 'D23A' ? 'A' : 'B'} 座 · 1F 共享门厅`,
          x: 588.5,
          y: siteId === 'D23A' ? 348.5 : 353.3,
          z: 0.31,
          yaw: -Math.PI / 2,
          walkPolygon: d23LobbyPoly,
          walkInset: 0.35,
          isHall: true,
        });
      }

      if (EAST_PAIR[siteId]) {
        const [x, y] = pairPoint(siteId, DORM_ENTRY.x, -1.34);
        byLevel.set(1, { level: 1, label: '1F', name: site.name + ' · 弧形门厅',
          x, y, z: 0.31, yaw: -DORM_ANGLE, walkPolygon: site.polygon, walkInset: 0.35, isHall: true });
      }

      // 修远教学楼三区（WX3）：1F 新增简洁共享大厅（已移除原东翼 T 型口挡路 lecture 教室），默认进入共享大厅而非教室！
      if (siteId === 'WX3') {
        byLevel.set(1, {
          level: 1,
          label: '1F',
          name: '修远教学楼三区 · 1F 共享大厅',
          x: -207.8,
          y: 33.4,
          z: 0.31,
          yaw: -Math.PI / 2,
          walkPolygon: site.polygon,
          walkInset: 0.4,
          isHall: true,
        });
      }

      // 所有教学楼（明远/修远/鸿远/图文）：若 1F 仍非共享大厅（如误落「实验机房 · 1号」），统一替换为 1F 大厅走廊！
      if (isTeaching && !byLevel.get(1)?.isHall) {
        const sitePoly = toPolygon(site.polygon);
        const mainDoor = this.getEntranceBySiteId(siteId);
        const useCenter = !sitePoly || pointInPolygon(site.x, site.y, sitePoly);
        const hallX = useCenter ? site.x : (mainDoor?.spawnX ?? site.x);
        const hallY = useCenter ? site.y : (mainDoor?.spawnY ?? site.y);
        byLevel.set(1, {
          level: 1,
          label: '1F',
          name: `${site.name} · 1F 大厅走廊`,
          x: hallX,
          y: hallY,
          z: 0.25,
          yaw: useCenter ? 0 : (mainDoor?.inYaw ?? 0),
          walkPolygon: site.polygon,
          walkInset: 0.45,
          isHall: true,
        });
      }

      const floors = [...byLevel.values()].sort((a, b) => a.level - b.level);
      let defaultIndex = floors.findIndex(f => f.level === 1);
      if (defaultIndex < 0) defaultIndex = 0;
      return { site, floors, defaultIndex };
    }

    // 逸夫图书馆 / 四大食堂 / 1951 商铺 stops 型建筑（LIB 南界延伸至 y=85.2 紧贴两扇敞开玻璃大门；1951 2F 覆盖整座二层连桥露台！）
    const libHallPoly = [[[-43.0, 85.2], [37.0, 85.2], [37.0, 105.5], [-43.0, 105.5]]];
    const is1951Shop = /^B12020056(49|50|52|53)$|^HS2$/.test(siteId);
    const shop2fPoly = FLOOR_2F_POLYGONS[siteId] ?? [[[384, 273], [452, 273], [452, 382], [384, 382]]];
    const byLevel = new Map();
    for (const s of access.stops) {
      const lvl = Number.isFinite(Number(s.level)) ? Number(s.level) : 1;
      if (!byLevel.has(lvl)) {
        const floorZ = Math.max(-4.5, (s.eye[2] ?? 1.8) - 1.52);
        const isLibMain = siteId === 'LIB' && lvl === 2;
        byLevel.set(lvl, {
          level: lvl,
          label: lvl < 0 ? `B${Math.abs(lvl)}F` : `${lvl}F`,
          name: s.name,
          x: isLibMain ? -3.0 : s.eye[0],
          y: isLibMain ? 91.0 : s.eye[1],
          z: floorZ,
          yaw: isLibMain ? 0 : Math.atan2((s.target?.[0] ?? s.eye[0]) - s.eye[0], (s.target?.[1] ?? s.eye[1] + 1) - s.eye[1]),
          walkPolygon: siteId === 'LIB' ? libHallPoly
            : siteId === 'SVC' && lvl > 1 ? hallOutline(68.47)
              : is1951Shop && lvl >= 2 ? shop2fPoly : site.polygon,
          walkInset: 0.35,
          isHall: true,
        });
      }
    }
    // 游泳馆导览点在高处看台。人物从广场或楼层列表进入时，应垂直对齐门厅。
    const venue = VENUES[siteId], ground = byLevel.get(1);
    if (venue && ground) {
      ground.tourZ = ground.z;
      [ground.x, ground.y] = venuePoint(venue, 0, 1.58);
      ground.z = 0.31;
      ground.yaw = Math.PI - venue.angle;
    }
    // U-06 & Round 7/8 Bugfix (#9)：1951 商业街 1/2/3/5 号楼二层逻辑楼层（实测地坪 z ≈ 4.85m）
    if (is1951Shop && !byLevel.has(2)) {
      const f1 = byLevel.get(1);
      const c2f = FLOOR_2F_POLYGONS[siteId] ? polygonBounds(FLOOR_2F_POLYGONS[siteId]) : null;
      byLevel.set(2, {
        level: 2,
        label: '2F',
        name: `${site.name} · 2F 室内店铺`,
        x: c2f ? (c2f.minX + c2f.maxX) * 0.5 : (f1?.x ?? site.x),
        y: c2f ? (c2f.minY + c2f.maxY) * 0.5 : (f1?.y ?? site.y),
        z: 4.85,
        yaw: f1?.yaw ?? 0,
        walkPolygon: shop2fPoly,
        walkInset: 0.35,
        isHall: true,
      });
    }
    const floors = [...byLevel.values()].sort((a, b) => a.level - b.level);
    return { site, floors, defaultIndex: 0, stops: access.stops };
  }

  // 仅处理已复核的主门。临时障碍占道时先沿同一条步道靠近门厅，
  // 若无安全位置则交由原来的校道查找处理，不改变 Esc 的返回点。
  getMapArrival(siteId, margin = 1.8) {
    const distance = APPROACH_METRES[siteId];
    if (!Number.isFinite(distance) || !this.collision) return null;
    const door = this.getEntranceBySiteId(siteId);
    if (!door?.isMain || !this._isVerifiedDoor(door)) return null;
    const { lineX, lineY, inYaw } = door;
    const dx = Math.sin(inYaw), dy = Math.cos(inYaw);
    for (let d = distance; d >= 2.5; d -= 0.75) {
      const x = lineX - dx * d, y = lineY - dy * d;
      if (this.collision.isSafe(x, y, margin, { checkBushes: true, checkBikes: true })) {
        return { x, y, facingYaw: inYaw, source: 'door' };
      }
    }
    return null;
  }

  getEntranceBySiteId(siteId) {
    const list = this.siteDoors.get(siteId);
    if (list?.length) return list.find(d => d.isMain) ?? list[0];
    return this.entrances.find(e => e.siteId === siteId) ?? null;
  }
}
