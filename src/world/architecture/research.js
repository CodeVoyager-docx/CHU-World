import { BuildingMesh, DARK, PAVING, WHITE, METAL } from './geometry.js';
import { ROAD_ENTRIES } from './layout.js';

const [east, south] = ROAD_ENTRIES;
const sin = Math.sin(east.yaw), cos = Math.cos(east.yaw);
const panel = [0xdeddd7, 15];
const reveal = [0xadafaa, 15];
const glass = [0x315e72, 7];
const doors = [0x4e7e8b, 4];
const darkGlass = [0x183743, 7];
const trim = [0xcacbc7, 9];

// 东面原有的密排斜撑和整块玻璃封死了门厅。西面是开敞的 U 形内院，去掉跨院玻璃与上横梁。
export function keepRoadCollege(rgb, material, x, y, z) {
  const dx = x - east.x, dy = y - east.y;
  const u = dx * cos + dy * sin, v = dx * sin - dy * cos;
  if (rgb === 0x497b9a) return false;
  if (v > -2) {
    if (rgb === 0xdddeda || rgb === 0xcdcfd0) return false;
    if (rgb === 0x354346 && Math.abs(u) < 28 && v > -0.21) return false;
    if (rgb === 0xdad8d1 && v > -0.12 && z > 36 && Math.abs(u) < 31) return false;
  }
  if (x < -1073 && z > 4.2 && y > -20 && y < 11.6) {
    if (rgb === 0x687176 || rgb === 0x7b8385) return false;
    if (rgb === 0xdad8d1 && Math.abs(y + 4.2) < 14.72) return false;
  }
  return true;
}

// 首层东侧第三间机房原来正对玻璃墙，调整到同行末端空位后留出门厅。
export function moveLab(spec) {
  if (spec.name !== '教室模块 · 实验机房 · 成片') return spec;
  const t = spec.t.map(row => row[7] === 68 && row[8] === 1 && Math.abs(row[1] + 3.718) < 0.01
    ? [row[0], 18.05, row[2], row[3], row[4], 0.78, ...row.slice(6)] : row);
  return { ...spec, t };
}

// 南、北面首两层留出原门头，上部按每层 4.067 米排列。
function sideWall(f, width, bays) {
  const step = width / bays;
  for (let i = 0; i <= bays; i++) {
    const u = -width / 2 + i * step;
    f.box(u, 0.84, 24.9, 0.75, 1.07, 32.84, panel);
    if (i === bays) continue;
    for (let j = 2; j < 10; j++) {
      const h = 0.31 + j * 4.067;
      const shift = i % 2 ? -1 : 1;
      f.box(u + step / 2 + shift * 0.5, 0.7, h + 2.12, 0.37, 1.14, 3.34, WHITE, 1);
      f.box(u + step / 2, 0.17, h + 0.78, step - 0.71, 0.18, 0.31, DARK, 1);
    }
  }
  for (let j = 2; j <= 10; j++) f.box(0, 0.84, 0.31 + j * 4.067, width + 0.69, 1.08, 0.75, panel);
}

function westCourt(m) {
  // 内院两翼面向空庭，沿实际斜向墙边排窗。保留首层穿行空间。
  for (const f of [
    m.facade(-1056.37, 11.86, -0.01341),
    m.facade(-1057.55, -20.04, Math.PI - 0.00916),
  ]) {
    for (let i = -3; i <= 3; i++) {
      const u = i * 4.9;
      f.box(u, 0.26, 23.38, 4.33, 0.27, 35.91, glass);
      f.box(u, 0.42, 23.38, 0.1, 0.14, 35.91, DARK, 1);
      f.box(u - 2.45, 0.38, 23.38, 0.68, 0.96, 35.91, panel);
    }
    for (let j = 2; j <= 10; j++) f.box(0, 0.55, 0.31 + j * 4.067, 34.55, 0.83, 1.1, panel);
  }
  // 两座塔相向的一侧设竖向百叶，后退的部分以深色窄窗分隔。
  for (const [x, y, angle, span, sign] of [
    [-1075.28, -28.16, -Math.PI / 2 - 0.0439, 16.57, -1],
    [-1073.68, 18.65, -Math.PI / 2 - 0.0033, 13.12, 1],
  ]) {
    const f = m.facade(x, y, angle);
    const half = span / 2;
    f.box(0, 0.84, 23.51, span, 2.1, 35.98, panel);
    f.box(sign * (half - 6.13), 1.95, 23.5, 0.79, 0.19, 36, darkGlass);
    f.box(sign * (half - 2.85), 2.15, 23.51, 5.7, 0.78, 35.98, panel);
    for (let i = 0; i < 8; i++) {
      f.box(sign * (half - 0.38 - i * 0.7), 2.64, 23.5, 0.34, 0.43, 36, WHITE);
    }
    for (let j = 1; j < 22; j++) f.box(0, 1.898, 5.55 + j * 1.63, span, 0.02, 0.042, reveal, 1);
  }
}

export function buildResearch(add) {
  const m = new BuildingMesh('公路学院 · 四面石材窗套与东门厅');
  mainEntrance(m, m.facade(east.x, east.y, east.yaw));
  sideWall(m.facade(south.x, south.y, south.yaw), 55.72, 13);
  sideWall(m.facade(-1046.13, 24.2, Math.PI - 0.03683), 55.1, 11);
  westCourt(m);
  m.submit(add);
}

function mainEntrance(m, f) {
  // 石墙、竖向凹缝、密排白肋和内凹玻璃。外挑最远处距离东侧车道中心线仍有约五米。
  for (const d of [-1, 1]) {
    f.box(d * 26.16, 0.43, 20.9, 9.78, 1.24, 41.2, panel);
    f.box(d * 20.97, 0.4, 20.9, 0.64, 0.54, 41.2, darkGlass);
    f.box(d * 16.74, 1.13, 20.91, 7.8, 2.55, 41.2, panel);
    f.box(d * 12.76, 1.2, 18.26, 0.2, 2.59, 35.94, reveal);
    for (let i = 0; i < 10; i++) {
      f.box(d * (13.18 + i * 0.795), 2.54, 20.91, 0.42, 0.51, 41.2, WHITE);
    }
    for (let i = 0; i < 6; i++) {
      f.box(d * (21.87 + i * 1.63), 1.054, 20.9, 0.048, 0.02, 41.17, reveal, 1);
    }
    for (let j = 1; j < 25; j++) f.box(d * 26.16, 1.056, 0.31 + j * 1.645, 9.76, 0.02, 0.041, reveal, 1);
  }
  f.box(0, 1.13, 38.87, 25.68, 2.55, 5.31, panel);
  f.box(0, 1.14, 36.13, 25.45, 2.57, 0.24, reveal);
  for (let i = -16; i < 16; i++) f.box((i + 0.5) * 0.798, 2.54, 38.87, 0.42, 0.51, 5.31, WHITE);

  f.box(0, 0.038, 21.99, 25.31, 0.14, 28.1, glass);
  for (let j = 2; j <= 8; j++) {
    const z = j * 4.067;
    f.box(0, 0.146, z + 0.23, 25.32, 0.094, 0.94, darkGlass, 1);
    f.box(0, 0.22, z + 2.59, 25.32, 0.087, 0.066, DARK, 1);
  }
  for (let i = -10; i <= 10; i++) {
    const u = i * 1.26;
    f.box(u, 0.243, 21.99, 0.096, 0.12, 28.12, DARK, 1);
    if (i % 2) continue;
    const bend = 23 + (i % 3) * 2.86;
    const offset = i && Math.abs(i) <= 6 ? 0.82 * Math.sign(i) : 0;
    const post = (a, b) => m.beam(f.at(a[0], 0.403, a[1]), f.at(b[0], 0.403, b[1]), 0.16, 0.18, trim);
    post([u, 7.94], [u, bend]);
    post([u, bend], [u + offset, bend + 1.13]);
    post([u + offset, bend + 1.13], [u + offset, 36.05]);
  }

  // 两层高的门廊，玻璃门后仍可看到连续的门厅地面。
  for (const d of [-1, 1]) {
    f.box(d * 11.2, 0.06, 4.17, 2.94, 0.15, 7.8, glass);
    f.box(d * 9, 1.07, 4.17, 1.48, 2.32, 7.86, panel);
    f.box(d * 4.98, 0.081, 2.16, 6.51, 0.14, 3.7, doors);
    f.box(d * 4.98, 0.17, 1.46, 6.49, 0.089, 0.12, [0x225272, 0], 1);
    for (let j = 0; j <= 4; j++) f.box(d * (1.73 + j * 1.63), 0.17, 2.16, 0.085, 0.15, 3.75, DARK);
  }
  f.box(0, 0.12, 3.55, 3.42, 0.21, 1.12, darkGlass);
  f.box(0, 0.25, 2.98, 16.49, 0.15, 0.1, METAL);
  f.box(0, 0.13, 5.1, 16.54, 0.41, 2.18, darkGlass);
  f.box(0, 1.03, 7.06, 16.57, 2.39, 1.87, panel);
  for (let j = -11; j <= 11; j++) {
    f.box(j * 0.81, 2.345, 7.08, 0.48, 0.36, 1.94, WHITE, 1);
    if (Math.abs(j) <= 9) f.box(j * 0.81, 0.42, 5.12, 0.073, 0.16, 2.17, trim, 1);
  }
  f.box(0, 1.31, 0.16, 16.54, 2.62, 0.3, PAVING);
  f.box(0, 2.9, 0.101, 16.66, 0.61, 0.202, PAVING);
  for (const d of [-1, 1]) f.box(d * 6.82, 1.43, 6.1, 1.45, 0.41, 0.085, [0xffedc9, 8], 1);
  for (let v = -2.41; v > -14; v -= 2.12) {
    f.box(2.39, v, 4.058, 10.64, 0.13, 0.12, [0x98663e, 11], 1);
    f.box(0.11, v, 3.976, 1.56, 0.12, 0.045, [0xfff1d8, 8], 1);
  }
  for (const v of [-5.53, -9.77]) {
    f.box(6.79, v, 0.58, 0.73, 3.36, 0.51, [0x98663e, 11]);
    f.box(7.11, v, 1.05, 0.17, 3.36, 0.69, [0x734b32, 11]);
  }
}
