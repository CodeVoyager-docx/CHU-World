import { inCommunityPlaza } from '../constants.js';
import { alignPairLayout } from './dormLayout.js';
import { alignStreetLayout } from './streetLayout.js';
import { trimGrass } from './streets.js';

export const MUSEUM = Object.freeze({ front: 678.72, entrance: -92.89, college: 648.7 });
// 公路学院大楼以实景东立面为主入口。门线与实景构件共享两条墙边的中点和方位。
export const ROAD_ENTRIES = Object.freeze([
  { name: 'east', label: '东门厅正门', x: -1019.278, y: -7.7565, yaw: Math.PI / 2 - 0.02204, half: 1.69 },
  { name: 'south', label: '南门', x: -1047.802, y: -37.568, yaw: -0.04055, half: 0.85 },
]);

// 天行健主体朝向 1951 商业街。以两端廊柱确定玻璃墙法线，正中是双扇门。
export const TIANXING = Object.freeze({
  x: 382.125, y: 403.99, angle: Math.atan2(-26.42, 50.69),
  west: [356.78, 417.2], east: [407.47, 390.78],
});

// 体育馆和游泳馆北面均为三组玻璃双门，局部 u 指向东、v 指向馆内。
// 原理图中的摄影机架在看台上，门槛应以首层厅面标高为准。
export const VENUES = Object.freeze({
  GYM: { x: -1073.23628, y: -103.64987, angle: -0.005325, half: 32.69, depth: 79.35, top: 20.09 },
  SWIM: { x: -1000.59642, y: -113.35331, angle: -0.034995, half: 27.76, depth: 62.75, top: 16.02 },
});

export function venuePoint({ x, y, angle }, u, v) {
  const s = Math.sin(angle), c = Math.cos(angle);
  return [x + u * c + v * s, y + u * s - v * c];
}

function alignVenues(data) {
  for (const [key, venue] of Object.entries(VENUES)) {
    const info = data.info?.[key];
    if (!info) continue;
    const { half: w, depth: d } = venue;
    const edge = [[w, 0], [7.5, 0], [7.5, -0.66], [-7.5, -0.66], [-7.5, 0], [-w, 0], [-w, d]];
    const outline = points => [[...points, points[0]].map(([u, v]) => venuePoint(venue, u, v))];
    info.outline = outline([...edge, [w, d]]);
    info.note = (key === 'GYM' ? '体育馆朝东分三层布置赭色竖板。' : '东面为银灰斜幕墙，北广场设三段外梯。') +
      '参考校方航拍及场馆实景，尺寸、外梯级数与场内布局为估算。';
    // 游泳馆后勤附楼保留在地图上，室内游泳区域止于泳馆本身。
    const feature = data.features?.find(f => f.id === info.osmid);
    if (feature) feature.geometry.coordinates = key === 'GYM' ? info.outline :
      outline([...edge, [-10.43, d], [-8.97, 83.44], [27.86, 84.07], [w, d]]);
  }
}

export const STADIUM = Object.freeze({ x: 729.509, y: 256.66, yaw: -0.07318 });

// 从原扇形屋顶的圆弧拟合。角度从正东逆时针计，内弧朝向中心广场。
export const HALL = Object.freeze({
  x: 27.35, y: -47.34, angle: -44 * Math.PI / 180,
  span: 70.5 * Math.PI / 180, front: 61.55, back: 86.55, bays: 15,
  floors: [0.31, 5.29, 9.48], roof: 13.96,
});

export function hallPoint(radius, angle = HALL.angle, z = 0) {
  return [HALL.x + radius * Math.cos(angle), HALL.y + radius * Math.sin(angle), z];
}

export function hallOutline(inner = HALL.front) {
  const ring = [];
  const n = HALL.bays * 4;
  for (let i = 0; i <= n; i++) {
    const a = HALL.angle + HALL.span * (i / n - 0.5);
    ring.push(hallPoint(HALL.back, a).slice(0, 2));
    ring.unshift(hallPoint(inner, a).slice(0, 2));
  }
  ring.push(ring[0]);
  return [ring];
}

// 首层三排档口原来横穿侧门。连同点餐机、灯箱、后厨设备和导览机位整体平移。
function stallOffset(x, y) {
  if (y > 94) return [x < 507.52 ? -3.65 : 3.65, 0];
  return [0, x < 480 && y > 75 ? 3.46 : -4.31];
}

export function alignStallInstances(spec) {
  if (!/^(树蕙园 1F |餐饮 · 点餐终端|灯箱 · |后厨 · |供餐 · )/.test(spec.name)) return spec;
  const t = spec.t.map(row => {
    // 44 是离线模型里树蕙园的建筑索引，下一位为楼层。
    if (row[7] !== 44 || row[8] !== 1) return row;
    const [x, y] = row;
    const [dx, dy] = stallOffset(x, y);
    return [x + dx, y + dy, ...row.slice(2)];
  });
  return { ...spec, t };
}

function alignDiningViews(data) {
  for (const stall of Object.values(data.stalls ?? {})) {
    if (stall.key !== 'FOOD1' || stall.level !== 1) continue;
    const [dx, dy] = stallOffset(...stall.target);
    for (const p of [stall.eye, stall.target]) {
      p[0] += dx;
      p[1] += dy;
    }
  }
  const hall = data.stops?.find(s => s.key === 'FOOD1' && s.inside && s.level === 1);
  if (hall) hall.target[0] += stallOffset(...hall.target)[0];
}

// 技术底图保留在原始压缩包中。运行时先对齐，再让地图、门线、寻路与碰撞读取同一份数据。
const calibrated = new WeakSet();

export function alignCampusLayout(data) {
  if (!data || calibrated.has(data)) return;
  calibrated.add(data);
  alignDiningViews(data);
  alignVenues(data);
  alignPairLayout(data);
  alignStreetLayout(data);
  trimGrass(data);
  const dining = data.info?.FOOD4;
  if (dining) {
    const site = data.features?.find(f => f.id === dining.osmid);
    if (site) {
      const [nw, ne] = site.geometry.coordinates[0];
      // 用实景门厅所在边替换旧拐角。保持原北墙不动。
      site.geometry.coordinates = [[nw, ne, [...TIANXING.east], [...TIANXING.west], [...nw]]];
    }
    dining.note = '南侧斜向玻璃门厅面向 1951 商业街，二楼经室内楼梯进入。外立面参考校方照片，档口与座位布局为示意。';
    data.stops?.push({
      key: 'FOOD4', group: '校园风景', name: '天行健餐厅 · 商业街入口',
      eye: [389.99, 390.18, 2.12], target: [382.1, 403.98, 5.72], lens: 18,
    });
  }
  const courts = data.features?.find(f => f.id === 1194050483);
  if (courts) courts.properties.sport = 'badminton;table_tennis';
  if (data.info?.GEAST) {
    data.info.GEAST.note = '东门北侧是四窗门房，朝校内的一面有红门和挑檐。南侧雨棚、闸机、过街线及东侧题字对照现场实拍，尺度与设备为示意。';
  }
  if (data.info?.SOUTH) data.info.SOUTH.outside = [2.5, -268, 1.8];
  if (data.info?.EAST) {
    // 西看台 1 号门前。沿体育场短轴退至红色步道外缘。
    const { x, y, yaw } = STADIUM;
    data.info.EAST.outside = [x - 96.5 * Math.cos(yaw), y - 96.5 * Math.sin(yaw), 1.8];
    data.info.EAST.note = '朝晖体育场。西看台门号、膜结构、东看台分色座椅与外梯参考现场照片。看台后方羽毛球网和乒乓球桌数量按空间估计。';
  }
  if (data.info?.ROAD) {
    data.info.ROAD.note = '公路基础设施创新建设平台综合实验楼。外观参考基建处四面实景，东门、南门可进入。科研空间与机房位置为示意。';
  }
  const museum = data.info?.B255892814, college = data.info?.B393548970;
  if (museum) museum.note = '公路交通博物馆。西侧入口、竖排馆名、转角玻璃和上层挑檐参考校档案馆实景，背面为示意。';
  if (college) college.note = '建筑馆。北侧前场、入口两侧竖窗和通往交通馆的连廊参考校档案馆实景，其余立面为示意。';
  const art = data.info?.ART;
  if (art) {
    art.details = [{
      name: '长安文化艺术中心 · 一层门厅', level: 1,
      eye: [577.2, 23.4, 1.83], target: [561, 23.4, 1.65], lens: 21,
    }];
    art.note = '长安文化艺术中心（大学生活动中心）。西立面朝树蕙园广场，南端为弧形展厅。门廊与窗带参考现场照片，内部分隔为示意。';
  }
  const hall = data?.info?.SVC;
  if (!hall) return;
  const footprint = data.features?.find(f => f.id === hall.osmid);
  if (footprint) footprint.geometry.coordinates = hallOutline();
  hall.floors = HALL.floors.length;
  hall.height = HALL.roof;
  hall.note = '面向中心广场的连续拱廊、通高中庭和三层环廊。楼层据竣工报道，层高与开间按图估算。';
  hall.details = HALL.floors.map((z, i) => ({
    name: '师生服务大厅 · ' + ['一层办事大厅', '二层研习回廊', '三层会议回廊'][i],
    level: i + 1,
    eye: hallPoint(i ? 72.5 : 66, HALL.angle, z + 1.52),
    target: hallPoint(i ? 63 : 79, HALL.angle, z + 1.3),
    lens: 21,
  }));
}

export const ART_PORTAL = Object.freeze({ west: 558.77, east: 596.77, y: 23.4, z: 1.16, offset: 3 });

// 23 号楼东庭院原先一直铺到天问路对面。门厅留在原处，压缩东侧花池、座凳和上方的绿植。
export function forecourtX(x) {
  return x <= 594 ? x : 594 + (x - 594) * .49;
}

// 两馆前场按照片留出抵达路径，把原种在入口、台阶和穿行带内的树移到绿地边缘。
export function alignForecourtTrees(spec) {
  if (spec.g !== 'leaves') return spec;
  const t = spec.t.map(row => {
    const [x, y] = row;
    if (x > 594 && x < 615 && y > 335 && y < 367 && Math.abs(row[2] - .491) < .01) {
      return [forecourtX(x), y, ...row.slice(2)];
    }
    // 两栋朝晖园公寓的新门廊前留出与园路相接的通道。
    if (x > 679 && x < 687 && y > 85 && y < 89) return [x - 7, y - 6, ...row.slice(2)];
    if (x > 679 && x < 687 && y > 43 && y < 47) return [x - 7, y - 6, ...row.slice(2)];
    if (x > 677 && x < 681 && y > 60 && y < 64) return [x + 10, y + 8, ...row.slice(2)];
    // 服务大厅北端靠修远大道，原悬铃木行道树与环廊、室内楼梯相交。
    if (x > 82 && x < 112 && y > -60 && y < -58) {
      if (x < 86) return [117.62, -58.93, ...row.slice(2)];
      return [121.89 + (x - 90.17) * 0.92, -64.68, ...row.slice(2)];
    }
    if (x > 638 && x < 676 && y > -116.6 && y < -115.5) return [635.45, -126 + (x - 639) * 0.64, ...row.slice(2)];
    if (x > 637 && x < 678 && y > -112 && y < -79.1) {
      if (y < -99) return [626.3 + (x - 641) * 0.54, -102.9, ...row.slice(2)];
      return [x, -79.43, ...row.slice(2)];
    }
    if (x > 640 && x < 670 && y > -126 && y < -120) return [x < 660 ? 639.31 : 632.14, -84.73, ...row.slice(2)];
    return row;
  });
  return { ...spec, t };
}

// 广场净空。原来三棵垂柳落在树蕙园餐厅步行中轴线上。
export function omitTree(x, y) {
  if (inCommunityPlaza(x, y) || Math.hypot(x - 477.60, y - 39.99) < 1.2) return true;
  if (x > 502 && x < 515 && y > 27 && y < 40) return true;
  if (x > 620 && x < 810 && y > 173 && y < 345) {
    const dx = x - STADIUM.x, dy = y - STADIUM.y;
    const c = Math.cos(STADIUM.yaw), s = Math.sin(STADIUM.yaw);
    const u = dx * c + dy * s, v = Math.abs(dy * c - dx * s);
    if (v < 20 && u > -104 && u < -86) return true;
    if (v < 73 && ((u < -76 && u > -94 + 5.65 * (v / 73) ** 2) || (u > 61 && u < 67.2))) return true;
  }
  const dx = x - HALL.x, dy = y - HALL.y;
  const along = dx * Math.cos(HALL.angle) + dy * Math.sin(HALL.angle);
  return along > 14 && along < 55 && Math.abs(dy * Math.cos(HALL.angle) - dx * Math.sin(HALL.angle)) < 3.3;
}
