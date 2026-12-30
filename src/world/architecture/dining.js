import { clipMeshByHalfPlane } from '../meshCarver.js';
import { TIANXING } from './layout.js';
import { BuildingMesh, DARK, METAL, WHITE } from './geometry.js';

const stone = [0xd2c9b9, 15];
const panel = [0xc7bdad, 15];
const joint = [0x978e82, 9];
const glass = [0x345878, 4];
const inset = [0x42505c, 7];

// 旧几何同时包含折线外墙和斜向实景门厅。所有层沿同一条直线裁切，保留门廊柱、檐和立体红字。
const portico = new Set([0xb4b2a7, 0x6e7070, 0xe8e6df, 0x563b2b, 0xc91118, 0xdddeda, 0x513f39]);
const roofUnits = new Set([0x7b8385, 0x949b9e, 0x596465, 0x44494c, 0x687176]);

export function alignTianxing(spec, xyz, colors, indices) {
  const { x, y, angle } = TIANXING;
  const nx = -Math.sin(angle), ny = Math.cos(angle);
  if (spec.name === '屋面 · 餐厅排风箱与消声段') {
    const t = spec.t.map(row => Math.abs(row[0] - 368.37) < 0.01 && Math.abs(row[1] - 409.27) < 0.01
      ? [370.21, 413.32, row[2], angle, ...row.slice(4)] : row);
    return [{ ...spec, t }, xyz, colors, indices];
  }
  const facade = spec.name === '天行健餐厅 · 立面';
  if (facade) {
    // 将立面模型内的另一台风机移回屋顶，保留原散热片和减震座。
    const [cx, cy, cz] = spec.c;
    for (let i = 0, j = 0; i < colors.length; i += 4, j += 3) {
      const rgb = colors[i] << 16 | colors[i + 1] << 8 | colors[i + 2];
      if (rgb === 0xc91118 && colors[i + 3] === 23) {
        // 红字沿斜向檐带展开，保持原字模与立面的距离。
        const u = (xyz[j] + cx - x) * ny - (xyz[j + 1] + cy - y) * nx;
        xyz[j] += u * 0.45 * ny;
        xyz[j + 1] -= u * 0.45 * nx;
        xyz[j + 2] += (xyz[j + 2] + cz - 10.08) * 0.14;
        continue;
      }
      if (xyz[j + 2] + cz < 10.26 || xyz[j] + cx < 381 || xyz[j] + cx > 398 ||
          xyz[j + 1] + cy < 397 || xyz[j + 1] + cy > 404) continue;
      if (!roofUnits.has(rgb)) continue;
      xyz[j] += 4.6 * nx;
      xyz[j + 1] += 4.6 * ny;
    }
  }
  const clipped = clipMeshByHalfPlane(spec, xyz, colors, indices, {
    nx, ny, d: x * nx + y * ny - (facade ? 0.19 : 0.035),
    predicate: facade ? ({ r, g, b }) => !portico.has(r << 16 | g << 8 | b) : undefined,
  });
  return [{ ...spec, cuts: clipped.cuts, n: clipped.xyz.length / 3 }, clipped.xyz, clipped.colors, clipped.ind];
}

export function retainDiningFace(rgb, material, x, y, z) {
  // 保留南面原字模、门窗、混凝土柱和屋面。西南角的高位门继续交给原楼梯模块开洞。
  if (y < 51.44 || z > 13.26 || (x > 473 && x < 541 && y < 98.36)) return true;
  return ![0x354346, 0x74919b, 0xcfc9bd, 0xbebfbd, 0xe4e5df].includes(rgb);
}

// 北面的厨房高窗、东墙的水平槽窗和西墙的实墙分别布置。
function ribbon(f, left, right, opts = {}) {
  const { insetLeft = 0.7, insetRight = 0.7, low = 0.27, solid = false } = opts;
  const a = left + insetLeft, b = right - insetRight;
  let base = low;
  for (const sill of [2.53, 6.85, 11.17]) {
    if (sill < low || (solid && sill < 10)) continue;
    const top = sill + (solid ? 1.33 : 0.85);
    f.panel(left, right, 0.04, base, sill, 0.38, stone);
    f.panel(left, a, 0.04, sill, top, 0.38, stone);
    f.panel(b, right, 0.04, sill, top, 0.38, stone);
    f.panel(a, b, -0.07, sill, top, 0.11, glass);
    f.panel(a, b, 0.09, sill - 0.036, sill + 0.045, 0.4, METAL, 1);
    const count = Math.ceil((b - a) / (sill < 3 ? 0.21 : 0.94));
    for (let j = 1; j < count; j++) {
      f.box(a + j * (b - a) / count, 0.01, (sill + top) / 2,
        0.044, 0.086, top - sill, sill < 3 ? METAL : DARK, 2);
    }
    base = top;
  }
  f.panel(left, right, 0.04, base, 13.86, 0.38, stone);
  for (let h = 1.07; h < 13.6; h += 1.08) {
    if (h < low || (!solid || h > 10) && Math.abs(h % 4.32 - 3) < 0.51) continue;
    f.panel(left, right, 0.232, h, h + 0.023, 0.018, joint, 3);
  }
}

function sideDoor(f, tower) {
  const half = 3.54;
  const end = tower ? 15.14 : 13.86;
  f.panel(-half, half, 0.09, 3.3, 4.36, 0.47, panel);
  f.panel(-half, half, 0.77, 3.26, 3.42, 1.88, METAL);
  f.panel(-half, half, -0.11, 4.36, end - 1.2, 0.15, glass);
  f.panel(-half, half, 0.07, end - 1.2, end, 0.5, stone);
  for (let j = -3; j <= 3; j++) {
    f.box(j * 1.16, -0.02, (end + 3.16) / 2, 0.089, 0.18, end - 5.56, DARK, 1);
  }
  for (let z = 5.53; z < end - 1.32; z += 1.49) {
    f.panel(-half, half, 0.03, z, z + 0.09, 0.15, DARK, 1);
  }
  for (const sign of [-1, 1]) {
    f.box(sign * 3.86, 0.36, end / 2, 0.68, 1.06, end, stone);
    f.box(sign * 3.37, -0.62, 1.78, 0.11, 1.52, 2.97, glass, 1);
    f.box(sign * 3.44, 0.14, 1.78, 0.14, 0.29, 2.97, DARK);
  }
}

function eastAndWest(m) {
  const east = m.facade(543.304, 74.99, 1.5923);
  ribbon(east, -24.35, -3.54, { insetLeft: 4.2, insetRight: 3.75 });
  sideDoor(east, true);
  // 东侧楼梯间背后的小方窗和退进的竖向窗带。
  for (const [a, b] of [[3.54, 10.54], [10.54, 15.92], [15.92, 24.28]]) {
    const step = b < 14;
    for (let i = 0; i < 3; i++) {
      const z = 0.28 + 4.32 * i;
      const mid = (a + b) / 2;
      east.panel(a, b, 0.04, z, z + 1.59, 0.38, stone);
      east.panel(a, b, 0.04, z + 2.97, z + 4.32, 0.38, stone);
      east.panel(a, mid - 0.59, 0.04, z + 1.59, z + 2.97, 0.38, stone);
      east.panel(mid + 0.59, b, 0.04, z + 1.59, z + 2.97, 0.38, stone);
      east.box(mid, -0.09, z + 2.28, 1.18, 0.09, 1.38, glass);
      east.box(mid, 0, z + 2.28, 0.06, 0.18, 1.37, DARK, 2);
    }
    east.panel(a, b, 0.04, 13.24, step ? 15.14 : 13.86, 0.38, stone);
    if (b < 20) east.box(b, 0.27, 7.26, 0.66, 0.13, 13.2, inset, 1);
  }
  // 车棚侧的弧形浅顶和支撑，首层门线留空。
  for (let i = 0; i < 8; i++) {
    const p = (u, k) => east.at(u, 1.2 - 1.18 * Math.cos(k * Math.PI / 8), 2.15 + 0.62 * Math.sin(k * Math.PI / 8));
    m.add([p(-23.2, i), p(-23.2, i + 1), p(-6, i + 1), p(-6, i)], WHITE, 1);
    for (let j = 0; j <= 6; j++) {
      const u = -23.2 + 17.2 * j / 6;
      m.beam(p(u, i), p(u, i + 1), 0.055, 0.055, METAL, 2);
      if (!i) east.box(u, 0.49, 1.22, 0.065, 0.08, 2.31, DARK, 1);
    }
  }
  const west = m.facade(471.971, 75.05, -1.5384);
  ribbon(west, -23.8, -3.54, { solid: true, low: 3.61 });
  west.panel(-23.8, -3.54, -0.29, 0.26, 3.61, 0.19, inset);
  for (let u = -23.62; u < -4; u += 4.93) west.box(u, 0.18, 2.12, 0.62, 0.74, 4.04, panel);
  sideDoor(west, false);
  const stair = m.facade(472.09, 71.52, -Math.PI / 2);
  ribbon(stair, 0, 20.77, { solid: true, low: 3.59, insetLeft: 2.18, insetRight: 2.18 });
  stair.panel(0, 20.77, -0.12, 0.3, 3.59, 0.18, inset);
  stair.box(18.4, 0.24, 7.92, 0.52, 0.09, 4.69, inset, 1);
  stair.box(14.52, 0.24, 7.7, 1.64, 0.09, 2.43, inset, 1);
}

function rear(m) {
  const f = m.facade(507.52, 98.977, Math.PI + 0.00711);
  const start = -35.5, end = 36.55;
  ribbon(f, start, -21.4, { insetRight: 2.26 });
  ribbon(f, -21.4, -3.54);
  ribbon(f, 3.54, 19.8);
  ribbon(f, 19.8, end, { insetRight: 2.1 });
  sideDoor(f, false);
  for (const u of [-32.84, -29.55, -26.26]) {
    f.box(u, 0.248, 6.39, 1.07, 0.11, 11.9, panel, 1);
    for (const z of [2.48, 6.8, 11.12]) f.box(u, 0.31, z, 1.06, 0.11, 1.89, glass, 1);
  }
  f.panel(start, end, 0.06, 14.45, 14.52, 0.075, METAL, 1);
  for (let u = start; u < end; u += 2.4) f.box(u, 0.06, 14.05, 0.05, 0.055, 0.91, METAL, 2);
  for (let i = 0; i < 5; i++) {
    f.box(27.67 + 1.34 * i, 0.55, 1.29, 1.14, 0.74, 0.78, WHITE, 1);
    f.box(27.52 + 1.34 * i, 0.93, 1.29, 0.66, 0.04, 0.62, DARK, 2);
  }
}

function south(m) {
  // 西南题字保留在原金字位置，下部留足楼梯平台净高；仅加高女儿墙及两道窄槽。
  const f = m.facade(477.62, 46.58);
  f.box(0, 0.1, 13.41, 11.14, 0.47, 3.22, stone);
  f.box(0, -1.94, 14.95, 11.14, 4.48, 0.2, stone);
  for (const h of [12.24, 13.71]) {
    f.box(0, 0.354, h, 5.19, 0.082, 0.57, inset);
    f.box(0, 0.49, h + 0.31, 5.38, 0.31, 0.12, panel, 1);
  }
  for (const u of [-5.36, 5.36]) f.box(u, -1.89, 13.52, 0.4, 4.27, 2.97, stone);
  // 框架间的深檐和右侧楼梯间。斜板位于原玻璃墙外，避免遮住南正门。
  const front = m.facade(483.15, 46.99, -0.002);
  front.panel(0, 60.64, 0.07, 13.22, 13.98, 1.2, stone);
  front.panel(0, 60.64, -1.81, 13.42, 13.91, 3.8, stone);
  for (let i = 0; i <= 9; i++) {
    const u = i * 6.699;
    front.box(u, -1.82, 13, 0.69, 4.57, 1.01, stone);
    front.box(u, 0.12, 7.5, 0.83, 1.07, 12.97, stone, 1);
    for (const h of [3.96, 8.28, 12.6]) front.box(u, 0.66, h, 0.83, 0.018, 0.038, joint, 3);
  }
  for (const side of [0, 1]) front.box(33.56 + side * 6.72, 0.14, 7.15, 1.15, 1.35, 13.89, stone);
  // 右侧为沿进深折返的双跑楼梯。半层 13 级，前后两端的休息平台跨接两跑。
  const step = 2.16 / 13, run = 2.73 / 13;
  for (let i = 0; i < 4; i++) {
    const returning = i % 2 === 1;
    const u = returning ? 35.61 : 38.23, v = returning ? -3.26 : -0.53;
    const z = 0.31 + i * 2.16;
    const sign = returning ? 1 : -1;
    const at = (j, h = 0) => front.at(u + (returning ? 1.17 : -1.17), v + sign * j * run, z + h + j * step);
    for (let j = 0; j < 13; j++) {
      front.box(u, v + sign * (j + 0.5) * run, z + (j + 1) * step - 0.121, 2.44, run, 0.242, panel);
      if (j % 3 === 0) m.beam(at(j, 0.08), at(j, 1.12), 0.056, 0.057, METAL, 2);
    }
    for (const d of [-1, 1]) {
      m.beam(front.at(u + d * 1.1, v, z - 0.09), front.at(u + d * 1.1, v + sign * 2.73, z + 2.07),
        0.21, 0.25, stone);
    }
    for (const h of [0.64, 1.12]) m.beam(at(0, h), at(13, h), 0.065, 0.065, METAL, 1);
    const top = z + 2.16;
    front.box(36.92, returning ? -0.015 : -3.615, top - 0.11, 5.69, returning ? 1.04 : 0.73, 0.22, panel);
    if (returning) {
      front.box(36.92, 0.32, top + 0.51, 6.4, 0.37, 1.09, stone);
      front.box(36.92, 0.33, top + 1.09, 6.42, 0.4, 0.09, METAL, 1);
    }
  }
}

// 依据校方实拍，滋兰苑是暖色深檐和透明入口雨棚，采芹苑的顶层是玻璃前的独立深色格片。
export function buildDiningFronts(add) {
  const zil = new BuildingMesh('滋兰苑 · 南广场檐带与玻璃雨棚');
  const a = zil.facade(-501.78, 63.405, 0.01008);
  const buff = [0xcdb89d, 15];
  a.panel(-21.25, 27.4, 1.24, 12.88, 14.02, 0.57, buff);
  a.panel(-19.8, 16.3, 1.14, 8.96, 9.26, 0.32, buff);
  for (let i = 0; i < 5; i++) {
    const u = -17.35 + i * 8.68;
    a.box(u, 1.62, 13.4, 0.048, 0.05, 1.16, joint, 2);
  }
  for (let i = -5; i <= 5; i++) {
    const u = i * 2.25;
    if (i < 5) a.box(u + 1.125, 1.71, 4.32, 2.21, 3.29, 0.09, [0x7caaa8, 5], 1);
    a.box(u, 1.74, 4.23, 0.061, 3.34, 0.15, METAL, 1);
    if (i % 3 === 0) zil.beam(a.at(u, 3.23, 4.31), a.at(u, 0.09, 6.64), 0.05, 0.05, METAL, 1);
  }
  a.box(0, 3.42, 4.31, 22.64, 0.14, 0.16, [0x6b969a, 9], 1);
  zil.submit(add);

  const cai = new BuildingMesh('采芹苑 · 前场玻璃和深窗格');
  const b = cai.facade(-891.866, 100.05, -0.03771);
  b.panel(-13.49, 11.84, 0.234, 9.1, 13.39, 0.041, [0x80acc2, 7], 1);
  for (let i = 0; i <= 28; i++) b.box(-13.45 + i * 0.902, 0.44, 11.37, 0.138, 0.68, 4.85, joint, 1);
  for (const z of [10.69, 12.52]) b.box(-0.82, 0.29, z, 25.21, 0.069, 0.093, DARK, 1);
  // 入口玻璃檐接回旧模型吊索，不遮挡敞开的门扇。
  b.box(-0.8, 2.37, 3.98, 14.21, 2.72, 0.09, [0x528394, 5], 1);
  for (let i = -6; i <= 6; i++) b.box(-0.8 + i * 1.17, 2.38, 3.91, 0.061, 2.83, 0.12, METAL, 1);
  b.box(-0.8, 3.79, 3.92, 14.24, 0.14, 0.18, [0x5393a7, 9], 1);
  cai.submit(add);

  const tx = new BuildingMesh('天行健 · 街口铺装与窗间墙');
  const { x, y, angle } = TIANXING;
  const f = tx.facade(x, y, angle);
  // 折线沿试车场坡脚和商业街路面收边。中间留出一条贯通的大门前步道。
  const edge = [[-27.85, 1.84], [-23.49, 4.19], [3.35, 9.74], [4.9, 12.49], [28.59, 0.19]];
  for (let i = 1; i < edge.length; i++) {
    const [a, v] = edge[i - 1], [b, w] = edge[i];
    tx.prism([f.at(a, v), f.at(b, w), f.at(b, 0.065), f.at(a, 0.065)], 0.026, 0.153, [0xc7b9a6, 12]);
  }
  for (const u of [-2.95, 2.95]) f.box(u, 4.96, 0.156, 0.31, 8.37, 0.013, [0x8e7e69, 12], 1);
  for (const u of [-22.87, -11.43, 0, 11.43, 22.87]) {
    f.box(u, 0.16, 7.34, 0.76, 0.38, 3.11, buff, 1);
    f.box(u, 0.22, 6.36, 10.13, 0.17, 0.39, buff, 1);
    for (const dir of [-1, 1]) f.box(u + dir * 2.64, 0.24, 7.44, 0.098, 0.21, 2.91, DARK, 1);
  }
  f.box(0, -0.01, 10.02, 57.09, 0.11, 1.91, buff);
  tx.submit(add);
}

export function buildShuhuiDiningHall(add) {
  const m = new BuildingMesh('树蕙园 · 柱廊、外廊和三面高窗');
  eastAndWest(m);
  rear(m);
  south(m);
  m.submit(add);
}