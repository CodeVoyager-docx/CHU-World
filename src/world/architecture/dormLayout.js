import { toPolygon } from '../../physics/collision.js';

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

// 14、15 号两座共用阶形东 2 户型。平移值取自首层实例，以下为模型局部米制坐标。
export const EAST_PAIR = Object.freeze({
  D14: [682.28858, 95.63733],
  D15: [682.86868, 54.36955],
});
export const DORM_ANGLE = -0.003;
export const DORM_ENTRY = Object.freeze({ x: 0.61, y: -5.48, z: 0.72 });
export const BAY_SHIFT = 25.62;
const c = Math.cos(DORM_ANGLE), s = Math.sin(DORM_ANGLE);

export function pairPoint(key, u, v) {
  const [x, y] = EAST_PAIR[key];
  return [x + u * c - v * s, y + u * s + v * c];
}

// 旧门头在东翼中段，照片里的门实际在内角弧幕下方。
// 把让出入口的首层示意房间移到原门厅空跨，房号、寝具、索引和摄影机同步移动。
export function movePairRoom(key, x, y, grille = false) {
  const [a, b] = grille ? pairPoint(key, -0.02, -4.63) : pairPoint(key, DORM_ENTRY.x, 2.83);
  return Math.hypot(x - a, y - b) < 0.025 ? [x + BAY_SHIFT * c, y + BAY_SHIFT * s] : null;
}

export function alignPairLayout(data) {
  // 21A 的旧用地斜边把室外天井和西侧通道也包进了楼内。沿用门线检测的首层墙边。
  for (const key of ['D21A', 'D21B']) {
    const info = data.info?.[key];
    if (!info) continue;
    const f = data.features?.find(f => f.id === info.osmid);
    if (f) f.geometry.coordinates = FLOOR_1F_POLYGONS[key].map(ring => ring.map(p => [...p]));
  }
  for (const key of Object.keys(EAST_PAIR)) {
    const info = data.info?.[key];
    if (!info) continue;
    const footprint = [[-55.89, 4.63], [-5.23, 4.63], [-5.23, 10.61], [-1.22, 12.47],
      [53.68, 12.47], [53.68, -4.63], [2.44, -4.63], [2.44, -5.48], [-1.22, -5.48],
      [-1.22, -10.59], [-5.23, -12.47], [-55.89, -12.47], [-55.89, 4.63]];
    const feature = data.features?.find(f => f.id === info.osmid);
    if (feature) feature.geometry.coordinates = [footprint.map(([u, v]) => pairPoint(key, u, v))];
    info.door = [...pairPoint(key, DORM_ENTRY.x, DORM_ENTRY.y), DORM_ENTRY.z + 1.52];
    info.outside = [...pairPoint(key, DORM_ENTRY.x, -14), 1.83];
    info.note = '朝晖园阶形公寓。内角蓝玻璃、端墙和色带依据楼栋实拍。' +
      (key === 'D14' ? '弧形台阶与右侧坡道参考入口近景。' : '入口踏步尺寸借用 14 号楼，栏杆位置为推测。') +
      '房间与室内交通为示意。';
  }
  for (const row of data.rooms ?? []) {
    if (!EAST_PAIR[row[0]] || row[1] !== 1) continue;
    const pos = movePairRoom(row[0], row[3], row[4]);
    if (pos) [row[3], row[4]] = pos;
  }
}
