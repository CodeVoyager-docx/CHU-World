import { BuildingMesh, METAL, WHITE, PAVING } from './geometry.js';

const blue = [0x2864ab, 0];
const stone = [0xe1dcd2, 15];
const steel = [0x315466, 9];
const tile = [0xeeeae2, 24];
const ochre = [0xdbc477, 15];
const brick = [0xb8836e, 24];
const east = Math.PI / 2;
const angle = east - 0.01355;
const origin = [-196.19, 90.178];
const c = Math.cos(angle), s = Math.sin(angle);

// 东墙尽量沿用底模的竖排楼名、门扇、玻璃和窗框。去掉重叠的雨棚与旧色块。
export function keepXiuyuan(rgb, material, x, y, z) {
  if (rgb === 0x276ac5) return false;
  const depth = (x - origin[0]) * s - (y - origin[1]) * c;
  if (depth < 0.42) return true;
  return rgb === 0x244064 || (z < 0.35 && material === 12);
}

// 以塔、斜拉桥与同心弧线概括校园实拍中的铜色交通浮雕，不把照片贴在墙上。
function relief(m, f) {
  const bronze = [0x684631, 9], dark = [0x47392e, 9], light = [0x946745, 9];
  const line = (pts, thickness, tint = bronze, depth = 1.35, lod = 1) => {
    for (let j = 1; j < pts.length; j++) {
      const at = ([u, z]) => f.at(u, depth, z);
      m.beam(at(pts[j - 1]), at(pts[j]), 0.092, thickness, tint, lod);
    }
  };
  function arc(u, h, a, b, start, end, width, color, offset, lod) {
    const pts = [];
    const n = Math.ceil(Math.abs(end - start) * 6);
    for (let j = 0; j <= n; j++) {
      const t = start + j * (end - start) / n;
      pts.push([u + a * Math.cos(t), h + b * Math.sin(t)]);
    }
    line(pts, width, color, offset, lod);
  }
  const shape = (rows, color) => {
    for (let j = 1; j < rows.length; j++) {
      const [z, a, b] = rows[j - 1], [h, p, q] = rows[j];
      const face = (v, x, y, height) => [f.at(x, v, height), f.at(y, v, height)];
      const segment = (x, y, height) => [...face(1.27, x, y, height), ...face(1.12, y, x, height)];
      m.add([...segment(a, b, z), ...segment(p, q, h)], color, 1);
    }
  };
  shape([[2.5, 1.95, 4.39], [4.6, 1.92, 4.8], [7.5, 1.93, 3.98], [9.9, 1.94, 3.47],
    [11.6, 1.91, 2.44], [12.7, 2.15, 3.12]], bronze);
  shape([[2.47, 4.87, 7.25], [4.93, 5.62, 6.66], [7.9, 4.64, 6.03], [9.7, 3.49, 6.34],
    [11.3, 6.13, 8.62], [13.67, 7.69, 10.14], [16.18, 8.94, 10.14]], dark);
  shape([[5.6, 6.47, 9.93], [7.66, 7.21, 8.89], [10.37, 8.06, 9.23], [11.85, 9.1, 10.14]], bronze);
  // 塔檐和桥索
  for (let i = 0; i < 7; i++) {
    const w = 1.13 - i * 0.119;
    f.box(2.54, 1.25, 12.94 + i * 0.405, w, 0.23, 0.42, dark, 1);
    f.box(2.54, 1.27, 13.11 + i * 0.405, w + 0.21, 0.27, 0.084, light, 1);
  }
  line([[2.54, 15.49], [2.54, 16]], 0.084);
  line([[2.09, 11.5], [8.83, 12.29]], 0.21, dark);
  line([[5.79, 11.72], [5.79, 13.74]], 0.2);
  for (const dir of [-1, 1]) for (let i = 1; i <= 6; i++) {
    line([[5.79, 13.74 - i * 0.13], [5.79 + dir * i * 0.42, 11.95 + dir * i * 0.05]], 0.062, bronze, 1.4);
  }
  for (let i = 0; i < 5; i++) {
    arc(7.8, 11.23, 4.6 - i * 0.24, 5.1 - i * 0.28, 1.59, 3.03, 0.21, i % 2 ? dark : bronze, 1.29, 1);
    arc(4.66, 9.57, 1.49 - i * 0.258, 0.9 - i * 0.148, 0, Math.PI * 2, 0.13, i % 2 ? dark : light, 1.36, 2);
  }
  arc(6.34, 5.06, 1.28, 1.38, 1.53, 6.78, 0.36, dark, 1.31, 1);
  arc(8.96, 2.08, 2.21, 2.56, 0.63, 2.96, 0.43, bronze, 1.25, 1);
  for (let i = 0; i < 3; i++) {
    arc(8.96, 2.08, 2.38 - i * 0.24, 2.7 - i * 0.24, 0.63, 2.91, 0.07, light, 1.4, 2);
    arc(3.23, 5.21, 0.96 - i * 0.25, 2.28 - i * 0.33, 0.47, 4.57, 0.084, dark, 1.37, 2);
  }
  for (let i = 0; i < 6; i++) {
    const u = 6.7 + i * 0.58;
    f.box(u, 1.34, 10.12 + i * 0.644, 0.32, 0.1, 1.67 + i * 0.4, i % 2 ? bronze : dark, 2);
    f.box(u - 0.1, 1.41, 10.12 + i * 0.644, 0.036, 0.082, 1.67 + i * 0.4, light, 2);
  }
  for (const [u, z] of [[7.83, 15.24], [7.97, 16.19], [4.39, 7.89], [5.28, 6.17]]) {
    line([[u - 0.35, z + 0.04], [u, z - 0.16], [u + 0.23, z + 0.18]], 0.13, bronze, 1.45);
  }
}

function yellowWall(m) {
  const f = m.facade(...origin, angle);
  const part = (l, r, low, high) => f.panel(l, r, 0.78, low, high, 0.7, ochre);
  part(-11.47, -5.74, 0, 20.94);
  part(-0.01, 11.35, 0, 20.94);
  part(-5.74, -0.01, 16.68, 20.94);
  part(-11.47, 5.23, 20.94, 25.32);
  part(9.64, 11.35, 20.94, 25.32);
  part(-11.47, 11.35, 25.32, 26.46);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    f.box(-5.47 + i * 1.67, 1.142, 17.74 + j * 1.69, 0.29, 0.025, 0.3, [0x463411, 0], 1);
  }
  for (const z of [4.21, 8.35, 12.53]) {
    const d = z === 8.35 ? 0.34 : z < 5 ? 2.33 : 1.36;
    f.box(-2.875, 0.4 + d / 2, z, z === 8.35 ? 5.78 : 7.75, d, z < 5 ? 0.44 : 0.58, tile);
  }
  f.box(-2.875, 0.58, 3.58, 5.73, 0.23, 0.96, tile, 1);
  for (let i = 0; i <= 5; i++) f.box(-5.69 + i * 1.128, 0.47, 9.94, 0.064, 0.11, 13.57, steel, 1);
  for (let z = 4.98; z < 16.6; z += 0.82) f.box(-2.875, 0.48, z, 5.73, 0.093, 0.088, steel, 1);

  // 正门与侧向无障碍坡道连接。门洞正中保留 1.72 米双扇门净宽。
  for (const dir of [-1, 1]) {
    const u = -2.82 + dir * 1.78;
    f.box(u, 0.435, 1.46, 1.76, 0.05, 0.11, [0x264e85, 0], 1);
    f.box(u, 0.45, 1.7, 0.076, 0.12, 2.72, steel, 1);
  }
  const a = 1.1, b = 6.02;
  m.prism([f.at(a, 2.85), f.at(b, 2.85), f.at(b, 1.16), f.at(a, 1.16)], 0.021,
    [0.31, 0.15, 0.15, 0.31], PAVING);
  for (const v of [1.26, 2.78]) {
    for (const h of [0.5, 0.92]) m.beam(f.at(a, v, h + 0.31), f.at(b, v, h + 0.15), 0.065, 0.065, WHITE, 1);
    for (let j = 0; j <= 4; j++) f.box(a + j * (b - a) / 4, v, 0.77 - j * 0.04, 0.068, 0.068, 0.94, WHITE, 1);
  }
  relief(m, f);
}

// 东立面在一、三区均为浅色开敞走道，南端是带小方孔的蓝色楼梯间。
function gallery(m, x, y, span, count, theta, tower) {
  const f = m.facade(x, y, theta);
  const width = span / count;
  for (let i = 0; i <= count; i++) {
    f.box(i * width, 2.22, 8.37, 0.59, 0.65, 16.5, stone);
    if (i < count) {
      const u = (i + 0.5) * width;
      for (let j = 1; j <= 3; j++) {
        const z = 0.31 + j * 4.108;
        f.box(u, 2.02, z + 0.39, width - 0.5, 0.28, 0.78, tile);
        f.box(u, 2.07, z + 1.06, width - 0.5, 0.065, 0.078, METAL, 1);
        for (const d of [-1, 0, 1]) f.box(u + d * width / 4, 2.07, z + 0.9, 0.052, 0.06, 0.29, METAL, 2);
        f.box(u, 1.01, z + 3.39, 1.34, 0.21, 0.067, [0xfff5d7, 8], 2);
      }
    }
  }
  for (let j = 1; j <= 4; j++) {
    f.box(span / 2, 1.14, 0.08 + j * 4.108, span + 0.54, 2.52, 0.46, stone);
  }
  f.box(span / 2, 2.47, 16.93, span + 0.61, 0.39, 1.19, blue);
  if (!tower) return;
  f.box(8.1, 2.29, 0.105, 6.77, 4.64, 0.16, PAVING);
  f.box(-2.17, 2.1, 8.84, 4.77, 1.02, 17.42, blue);
  for (let i = -1; i <= 1; i++) {
    for (let j = 0; j < 12; j++) {
      f.box(-2.17 + i * 0.94, 2.64, 2.6 + j * 1.12, 0.23, 0.067, 0.28, [0x153458, 7], 1);
    }
  }
  const glass = [0x51889e, 7];
  f.box(-6.32, 1.55, 9.28, 3.62, 3.53, 15.94, glass);
  f.box(-6.32, 1.53, 0.72, 3.69, 3.6, 1.22, blue);
  for (let i = 0; i <= 4; i++) {
    f.box(-8.12 + i * 0.9, 3.35, 9.41, 0.086, 0.12, 15.95, steel, 1);
    f.box(-8.17, i * 0.82, 9.41, 0.11, 0.086, 15.95, steel, 1);
    f.box(-6.33, 1.58, 1.46 + i * 3.98, 3.84, 3.72, 0.32, steel);
  }
}

function hongyuan(add) {
  // 二区东北端靠樱花道的突出山墙与方框。连桥和北门沿用打包的实测构件。
  const m = new BuildingMesh('鸿远二区 · 樱花道山墙');
  const f = m.facade(-466.46, -165.11, east - 0.0034);
  f.box(0, 0.47, 10.96, 12.86, 0.59, 21.49, brick);
  f.box(0, 0.87, 11.8, 8.71, 0.46, 8.98, [0xc8957d, 24]);
  f.box(1.17, 1.12, 14.73, 1.41, 0.12, 2.54, [0x805440, 24]);
  for (const d of [-1, 1]) {
    f.box(d * 4.52, 1.24, 11.81, 0.41, 1.02, 9.73, brick);
    f.box(0, 1.24, 11.81 + d * 4.66, 8.67, 1.02, 0.41, brick);
    f.box(d * 5.53, 0.79, 11.02, 0.23, 0.27, 21.6, stone);
    f.box(d * 2.01, 0.79, 20.13, 3.02, 0.05, 0.41, [0x68534a, 7], 1);
  }
  f.box(0, 0.72, 21.85, 13.1, 0.73, 0.29, stone);
  m.submit(add);
}

// 四区南翼。横带在顶层窗下折向地面，六根柱子退入檐下。
function fourthZone(add) {
  const m = new BuildingMesh('修远四区 · 蓝色折带与南廊');
  const f = m.facade(-179.489, 119.284, 0.00272);
  const band = [0x44669b, 0];
  f.panel(0.05, 5.74, 0.66, 0.19, 16.9, 1.69, stone);
  f.panel(5.74, 45.79, 1.67, 10.68, 13.37, 0.74, band);
  f.panel(38.83, 45.79, 1.67, 0.19, 10.68, 0.74, band);
  f.panel(0, 46.62, 1.09, 17.18, 17.63, 2.9, stone);
  f.panel(5.74, 45.63, 0.74, 10.68, 10.98, 1.93, band);
  for (let i = 0; i < 6; i++) {
    const u = 10.21 + i * 4.93;
    f.box(u, 2.16, 6.18, 1.19, 1.42, 12.14, stone);
    f.box(u, 1.23, 12.96, 1.19, 1.48, 8.65, stone);
  }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) {
    f.box(40.26 + i * 1.35, 2.057, 2.7 + j * 1.34, 0.34, 0.056, 0.35, [0x122944, 7], 1);
  }
  m.submit(add);
}

// 图书馆东翼弧线由多段折线组成，屋顶框架跟随原有凹凸，中央天井不封顶。
function eastClassrooms(add, outline) {
  if (!outline?.length) return;
  const m = new BuildingMesh('图文教室 · 弧形屋面镂空格架');
  for (let i = 1; i < outline.length; i++) {
    const [ax, ay] = outline[i - 1], [bx, by] = outline[i];
    const w = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.round(w / 6.55));
    const f = m.facade(ax, ay, Math.atan2(by - ay, bx - ax));
    f.box(w / 2, 0, 10.93, w + 0.31, 0.65, 0.45, stone);
    for (let j = 0; j < steps; j++) f.box(j * w / steps, 0, 10.1, 0.49, 0.49, 1.32, stone);
  }
  const front = m.facade(107.1915, 5.9345, -0.0797);
  for (const u of [-6.39, 0, 6.39]) {
    for (const z of [1.18, 5.44]) {
      if (!u && z < 2) continue;
      for (let j = -2; j <= 2; j++) front.box(u + j * 1.196, 0.046, z + 1.32, 0.07, 0.1, 2.72, METAL, 1);
      for (let j = 0; j <= 3; j++) front.box(u, 0.042, z + j * 0.88, 4.84, 0.089, 0.065, METAL, 1);
      if (!u) continue;
      // 外推气窗，保留原先半透明的玻璃和门厅。
      const a = u - 1.16, b = u - 0.04;
      const corners = [front.at(a, 0.43, z + 0.92), front.at(b, 0.43, z + 0.92),
        front.at(b, 0.09, z + 1.74), front.at(a, 0.09, z + 1.74)];
      m.add(corners, [0x7294a2, 7], 1);
      for (let i = 0; i < 4; i++) m.beam(corners[i], corners[(i + 1) % 4], 0.052, 0.062, METAL, 2);
    }
  }
  m.submit(add);
}

export function buildTeaching(add, eastOutline) {
  const m = new BuildingMesh('修远教学楼 · 黄墙、铜饰与开敞走道');
  yellowWall(m);
  gallery(m, -202.53, 34.5, 43.01, 8, east + 0.0074, true);
  gallery(m, -203.58, 103.07, 32.44, 6, east + 0.0063, false);
  m.submit(add);
  hongyuan(add);
  fourthZone(add);
  eastClassrooms(add, eastOutline);
}
