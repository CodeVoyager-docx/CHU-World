import { buildArtsCentre, placeArtsTitle, retainArtsFace } from './arts.js';
import { buildEastGate, gildEastGate } from './eastGate.js';
import { buildBeichen, placeTowerName, retainTowerFace } from './beichen.js';
import { alignTianxing, buildDiningFronts, buildShuhuiDiningHall, retainDiningFace } from './dining.js';
import { alignPairRooms, buildEastPair, keepGroundFace, keepPairRoof, moveGroundBay } from './eastPair.js';
import { HALL, alignForecourtTrees, alignStallInstances, forecourtX } from './layout.js';
import { trimOldStreets } from './streetCut.js';
import { buildStreets } from './streets.js';
import { alignCourt, buildStadium, retainStadiumFace, shapeMembrane } from './stadium.js';
import { buildLibrary, retainLibraryFace } from './library.js';
import { buildMingyuan, mingyuanFilter } from './mingyuan.js';
import { buildMuseumCourt, keepCollege, keepMuseum, placeMuseumTitle } from './museum.js';
import { buildResearch, keepRoadCollege, moveLab } from './research.js';
import { alignResidence, buildResidences, hasStairTower, retainResidenceFace } from './residences.js';
import { buildTeaching, keepXiuyuan } from './teaching.js';
import { buildVenues, keepGym } from './venues.js';
import { buildServiceHall } from './serviceHall.js';

// 过滤原网格时同步重建六级索引前缀。相机、碰撞体和渲染共用结果。
export function filterFaces(spec, xyz, colors, ind, keep) {
  const [cx, cy, cz] = spec.c;
  const result = new ind.constructor(ind.length);
  const cuts = [];
  let end = 0, n = 0;
  for (const limit of spec.cuts) {
    while (end < limit) {
      const a = ind[end++], b = ind[end++], c = ind[end++];
      const p = a * 3, q = b * 3, r = c * 3, k = 4 * a;
      const rgb = colors[k] << 16 | colors[k + 1] << 8 | colors[k + 2];
      if (!keep(rgb, colors[k + 3],
        cx + (xyz[p] + xyz[q] + xyz[r]) / 3,
        cy + (xyz[p + 1] + xyz[q + 1] + xyz[r + 1]) / 3,
        cz + (xyz[p + 2] + xyz[q + 2] + xyz[r + 2]) / 3)) continue;
      result[n++] = a;
      result[n++] = b;
      result[n++] = c;
    }
    cuts.push(n);
  }
  return [{ ...spec, cuts }, xyz, colors, result.subarray(0, n)];
}

export function alignBuilding(spec, xyz, colors, ind, furniture) {
  const streets = trimOldStreets(spec, xyz, colors, ind);
  if (streets) return streets;
  spec = furniture?.get(spec) ?? alignForecourtTrees(alignStallInstances(moveLab(alignPairRooms(spec))));
  if (spec.name === '双座 · 东侧庭院与通道') {
    for (let i = 0; i < xyz.length; i += 3) xyz[i] = forecourtX(spec.c[0] + xyz[i]) - spec.c[0];
  }
  if (spec.name === '校门 · 东门北侧四窗石材门房与题字') gildEastGate(colors);
  if (/^朝晖园 1[45] 号公寓 · 屋面与门头$/.test(spec.name)) {
    return filterFaces(spec, xyz, colors, ind, keepPairRoof);
  }
  if (spec.name === '阶形东 · east 2 · 首层') {
    const mesh = filterFaces(spec, xyz, colors, ind, keepGroundFace);
    moveGroundBay(spec.c, xyz, mesh[3]);
    return mesh;
  }
  if (spec.name === '天行健餐厅 · 立面' || spec.name === '天行健餐厅 · 屋面风道' ||
      spec.name === '天行健餐厅 · 1F 一层 · 长安夜市' || spec.name === '屋面 · 餐厅排风箱与消声段') {
    return alignTianxing(spec, xyz, colors, ind);
  }
  if (hasStairTower(spec.name)) {
    alignResidence(spec, xyz, colors);
    return filterFaces(spec, xyz, colors, ind, retainResidenceFace);
  }
  if (spec.name === '乾健体育馆 · 斜撑外墙与钢桁架') {
    return filterFaces(spec, xyz, colors, ind, keepGym);
  }
  if (spec.name === '公路学院 · 石材窗套与基座') {
    return filterFaces(spec, xyz, colors, ind, keepRoadCollege);
  }
  if (spec.name === 'B255892814 · 交通馆' || spec.name === 'B393548970 · 建筑馆') {
    const museum = spec.name.startsWith('B255892814');
    placeMuseumTitle(spec.c, xyz, colors, museum);
    return filterFaces(spec, xyz, colors, ind, museum ? keepMuseum : keepCollege);
  }
  if (/^WM[BCD] · 外墙与屋面$/.test(spec.name)) {
    return filterFaces(spec, xyz, colors, ind, mingyuanFilter(spec.name));
  }
  if (spec.name === 'WX4 · 外墙与屋面') {
    return filterFaces(spec, xyz, colors, ind, rgb => rgb !== 0x276ac5);
  }
  if (spec.name === 'WX2 · 外墙与屋面') {
    return filterFaces(spec, xyz, colors, ind, keepXiuyuan);
  }
  if (spec.g === 'sport') spec = alignCourt(spec);
  if (spec.name === '朝晖体育场 · 田径场与看台') {
    shapeMembrane(spec.c, xyz, colors);
    return filterFaces(spec, xyz, colors, ind, retainStadiumFace);
  }
  if (spec.name === '球场 · 1194050483') {
    return filterFaces(spec, xyz, colors, ind, rgb => rgb !== 0x287666);
  }
  if (spec.name === '北辰楼 · 主楼及基座') {
    placeTowerName(spec.c, xyz, colors);
    return filterFaces(spec, xyz, colors, ind, retainTowerFace);
  }
  if (spec.name === '逸夫图书馆 · 弧形主楼') {
    return filterFaces(spec, xyz, colors, ind, retainLibraryFace);
  }
  if (spec.name === '树蕙园 · 林下环凳、树池与绿篱') {
    // 步行中轴的三棵柳树已撤，原来与它们分开存储的圆树池也要裁去。
    return filterFaces(spec, xyz, colors, ind, (rgb, material, x, y) =>
      x < 502.8 || x > 514.4 || y < 27.2 || y > 40.2);
  }
  if (spec.name === '树蕙园 · 立面') {
    return filterFaces(spec, xyz, colors, ind, retainDiningFace);
  }
  if (spec.name === '长安文化艺术中心 · 环形门厅') {
    placeArtsTitle(spec.c, xyz, colors);
    return filterFaces(spec, xyz, colors, ind, retainArtsFace);
  }
  if (spec.name === '教室模块 · 弧形报告厅 · 成片') {
    // 首层靠西的示意报告厅原来封住了双门廊之间的通道，移至北端空跨。
    const t = spec.t.map(row => Math.abs(row[0] - 566.95) < 0.02 && Math.abs(row[1] - 26.39) < 0.02 && row[2] < 1
      ? [row[0], 86.99, ...row.slice(2)] : row);
    spec = { ...spec, t };
  }
  if (spec.name === '广场 · 柱灯') {
    const t = spec.t.map(row => Math.abs(row[0] - 548.38) < 0.02 && Math.abs(row[1] - 22.41) < 0.02
      ? [row[0], 33.9, ...row.slice(2)] : row);
    spec = { ...spec, t };
  }
  if (spec.name === '师生服务大厅 · 弧形白色挑檐') {
    // 保留底模的立体馆名，弧形主体改用三层拱廊。
    const [cx, cy] = spec.c;
    for (let i = 0; i < colors.length; i += 4) {
      if (colors[i] !== 0xed || colors[i + 1] !== 0xb8) continue;
      const j = i * 3 / 4;
      const x = xyz[j] + cx - HALL.x, y = xyz[j + 1] + cy - HALL.y;
      const r = Math.hypot(x, y) - HALL.front;
      const a = HALL.angle + 0.67 * (Math.atan2(y, x) - HALL.angle);
      xyz[j] = HALL.x + (HALL.front + r) * Math.cos(a) - cx;
      xyz[j + 1] = HALL.y + (HALL.front + r) * Math.sin(a) - cy;
    }
    return filterFaces(spec, xyz, colors, ind, rgb => rgb === 0xedb864);
  }
  if (spec.name === '屋面 · 双风扇冷凝机') {
    const t = spec.t.map(row => row[2] === 10.12 && row[0] > 60 && row[0] < 98 && row[1] < -73 && row[1] > -115
      ? [row[0], row[1], HALL.roof, ...row.slice(3)] : row);
    spec = { ...spec, t };
  }
  if (spec.name === '师生服务大厅 · 扇形屋面与箱体底座') {
    const [x, y, z] = spec.c;
    spec = { ...spec, c: [x, y, z + HALL.roof - 10.12] };
  }
  return [spec, xyz, colors, ind];
}

export function buildArchitecture(add, { items, data }) {
  const outline = id => data.features.find(f => f.id === data.info[id]?.osmid)?.geometry.coordinates[0];
  const signs = [];
  buildStreets(add);
  buildServiceHall(add);
  buildArtsCentre(add);
  buildShuhuiDiningHall(add);
  buildDiningFronts(add);
  buildStadium(add, signs);
  buildVenues(add);
  buildLibrary(add);
  buildBeichen(add);
  buildEastGate(add, signs);
  buildTeaching(add, outline('WT'));
  buildMingyuan(add, signs, outline('WMA'));
  buildResearch(add);
  buildResidences(add, items);
  buildEastPair(add, items);
  buildMuseumCourt(add, signs);
  return signs;
}
