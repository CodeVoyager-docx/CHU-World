import { ART_PORTAL as entry } from './layout.js';
import { BuildingMesh, DARK, METAL, PAVING, rad } from './geometry.js';

const tile = [0xd4bfa9, 24];
const grout = [0xa79482, 15];
const buff = [0xdacbb7, 15];
const blue = [0x316c94, 5];
const bronze = [0x4d4640, 9];
const joint = [0x796c5e, 9];
const cx = 576.13, cy = 5.62;
const titleAngle = rad(224);
const drum = (angle, r, z) => [cx + r * Math.cos(angle), cy + r * Math.sin(angle), z];

export function retainArtsFace(rgb, material, x, y, z) {
  // 保留楼板、吊灯、字模、屋顶机电，去掉四面重复窗和旧圆厅外墙。
  if (rgb === 0xc6b09a || rgb === 0xcbbca7 || rgb === 0xd7c7b1) return false;
  return z >= 17.46 || material === 23 || material === 8 || material === 11 ||
    material === 17 || material === 18 || material === 12;
}

export function placeArtsTitle([ox, oy, oz], xyz, colors) {
  // 原有立体金字沿西南切面排布。字模局部 +X 是从正面看向右的方向。
  const u = Math.cos(titleAngle), v = Math.sin(titleAngle);
  for (let i = 0; i < colors.length; i += 4) {
    if (colors[i + 3] !== 23) continue;
    const k = i / 4 * 3;
    const s = (xyz[k] + ox - 576.7) * 1.38, r = 21.21 - (xyz[k + 1] + oy + 15.45);
    xyz[k] = cx + r * u - s * v - ox;
    xyz[k + 1] = cy + r * v + s * u - oy;
    xyz[k + 2] = (xyz[k + 2] + oz - 9.32) * 1.27 + 9.54 - oz;
  }
}

function rotunda(m) {
  // 面向树蕙园的三道竖窗，转过题字是通高曲幕墙，东侧为三道横窗。
  for (let i = 0; i < 100; i++) {
    const a = rad(174 + 1.92 * i), b = a + rad(1.92);
    const segment = (r, lo, hi, d, mat, lod = 0) =>
      m.wall(drum(a, r), drum(b, r), lo, hi, d, mat, lod);
    const slit = [7, 13, 19].some(j => i === j || i === j + 1);
    if (i < 30 || i >= 96) {
      if (slit) {
        segment(20.86, 0.3, 16.5, 0.09, blue);
        segment(21, 16.5, 18.13, 0.35, tile);
        for (let z = 1.88; z < 16.5; z += 1.68) segment(20.91, z, z + 0.056, 0.12, DARK, 2);
      } else {
        segment(21, 0.24, 18.13, 0.34, tile);
        if (i % 5 === 1) m.box(...drum(a, 21.16, 9.1), 0.04, 0.04, 17.85, grout, 3, a);
      }
    } else if (i < 65) {
      segment(20.94, 0.3, 17.89, 0.12, blue);
      if (i % 2 === 0) m.box(...drum(a, 21.03, 9.09), 0.17, 0.075, 17.65, DARK, 1, a);
      for (let z = 1.95; z < 17.8; z += 1.75) {
        segment(21.04, z, z + 0.08, 0.14, DARK, 2);
      }
    } else {
      for (let j = 0; j < 3; j++) {
        const z = 0.28 + j * 5.26;
        segment(21, z, z + 2.79, 0.39, tile);
        segment(20.88, z + 2.79, z + 5.26, 0.1, blue);
        segment(21.04, z + 2.73, z + 2.8, 0.43, bronze, 2);
      }
      if (i % 2 === 0) m.box(...drum(a, 20.94, 8.12), 0.13, 0.071, 15.72, DARK, 2, a);
      segment(21, 16.06, 18.13, 0.39, tile);
    }
    segment(21, 17.94, 18.18, 0.48, buff);
  }
  // 西南侧玻璃竖向翼片与贯通首层的东侧条形墙。
  for (const r of [20.96, 23.6]) {
    m.box(...drum(rad(236), r, 9.94), 0.16, 0.38, 19.35, METAL, 1, rad(236));
  }
  m.box(...drum(rad(236), 22.28, 9.94), 2.64, 0.19, 19.35, blue, 0, rad(236));
  for (let z = 0.52; z < 19.7; z += 1.75) {
    m.box(...drum(rad(236), 22.28, z), 2.79, 0.29, 0.074, METAL, 2, rad(236));
  }
  m.box(...drum(rad(299), 21.07, 9.19), 0.52, 3.58, 17.82, tile, 0, rad(299));
  for (const [x, y, end] of [[555.35, 7.65, entry.west], [597.01, 7.65, entry.east]]) {
    m.wall([x, y], [end, 14.6], 0.23, 18.08, 0.32, buff);
  }
}

function portico(m, dir) {
  const x = dir > 0 ? entry.west : entry.east;
  const z = entry.z;
  const point = (u, v, h) => [x + v * dir, entry.y - u * dir, h];
  const box = (u, v, h, w, d, height, mat, lod) =>
    m.box(...point(u, v, h), d, w, height, mat, lod);
  // 门廊延伸到圆厅旁，六步上台，进门后沿缓坡回到原首层。
  box(0, -2.16, z / 2, 15.4, 7.68, z, PAVING);
  m.prism([point(-7.7, 1.68), point(7.7, 1.68), point(7.7, 5.6), point(-7.7, 5.6)],
    0.18, [z, z, 0.32, 0.32], PAVING);
  const tread = 0.42;
  const blueStep = [[0x16899f, 12], [0x347eae, 12], [0x4c6b98, 12], [0x514b75, 12]];
  const colorStep = [[0x35abac, 12], [0x8fbe70, 12], [0xcfae49, 12], [0xd66e48, 12]];
  for (let i = 0; i < 6; i++) {
    const top = 0.14 + (i + 1) * (z - 0.14) / 6;
    const v = -6 - (5.5 - i) * tread;
    box(0, v, top / 2, 15.4, tread, top, PAVING);
    for (let side of [-1, 1]) {
      const tint = (dir > 0 ? colorStep : blueStep)[Math.floor(i / 1.5)];
      box(4.56 * side, v, top + 0.008, 5.6, tread, 0.015, tint, 2);
      box(4.56 * side, v - tread / 2, top - 0.08, 5.6, 0.017, 0.16, tint, 2);
    }
  }
  for (const u of [-7.56, -1.62, 1.62, 7.56]) {
    m.beam(point(u, -8.5, 1.12), point(u, -6.05, z + 0.87), 0.061, 0.065, METAL, 1);
    for (const v of [-8.27, -6.19]) box(u, v, v < -8 ? 0.74 : 1.55, 0.058, 0.058, 0.87, METAL, 2);
  }
  box(0, -3.96, 11.85, 19.2, 8.45, 0.52, buff);
  box(0, -4.05, 11.55, 18.8, 8.15, 0.13, [0x8a8680, 9], 1);
  for (const u of [-8.12, 0, 8.12]) {
    box(u, -4.75, 5.94, 1.01, 1.1, 11.54, tile);
    box(u, -4.17, 11.71, 0.44, 8.77, 1.05, buff);
    box(u, -4.75, 1.35, 1.2, 1.28, 0.48, grout, 2);
  }
  for (let u = -8; u <= 8; u += 2) {
    box(u, -4.08, 11.47, 0.042, 8.03, 0.04, bronze, 3);
    for (const v of [-2, -6.4]) box(u + 0.5, v, 11.42, 0.19, 0.19, 0.055, [0xfff1cb, 8], 3);
  }
  box(0, 0, 14.75, 17.8, 0.41, 6.42, tile);
  box(0, -0.1, 5.06, 18, 0.56, 0.86, buff);
  box(0, 0, 8.54, 17.8, 0.12, 6.13, blue);
  for (const side of [-1, 1]) {
    const u = side * entry.offset;
    box(side * 0.78, 0, 2.32, 1.54, 0.31, 4.64, buff);
    box(side * 6.67, 0, 2.85, 4.45, 0.11, 3.56, blue);
    box(u, -0.04, 4.31, 2.96, 0.12, 0.66, blue);
    for (const j of [-1, 1]) {
      box(u + 1.42 * j, -0.08, 2.53, 0.14, 0.21, 2.8, bronze);
      box(u + 1.42 * j, 0.56, 2.55, 0.09, 1.05, 2.75, blue, 2);
    }
    box(u, -0.13, 3.96, 3.02, 0.28, 0.15, bronze, 2);
  }
  for (let i = -6; i <= 6; i++) box(i * 1.38, -0.09, 8.55, 0.081, 0.19, 6.21, DARK, 2);
  for (const h of [7.49, 9.56]) box(0, -0.08, h, 17.88, 0.2, 0.1, DARK, 2);
}

// 实拍中两侧墙面大多为浅色小砖，窗集中在退进的柱间。北端为成对窄窗。
function wing(m, from, to, n, end = false) {
  const dx = (to[0] - from[0]) / n, dy = (to[1] - from[1]) / n;
  const length = Math.hypot(dx, dy), yaw = Math.atan2(dy, dx);
  for (let i = 0; i < n; i++) {
    const x = from[0] + (i + 0.5) * dx, y = from[1] + (i + 0.5) * dy;
    const box = (u, v, z, w, d, h, mat, lod) => m.box(
      x + (u * dx + v * dy) / length, y + (u * dy - v * dx) / length, z, w, d, h, mat, lod, yaw);
    box(0, 0, 9.1, length + 0.015, 0.15, 17.71, blue);
    box(0, 0.19, 1.31, length, 0.55, 2.24, buff);
    box(0, 0.19, 16.79, length, 0.63, 2.4, tile);
    box(length / 2, 0.38, 8.34, 0.98, 1.08, 16.58, tile);
    box(0, 0.5, 15.73, length, 1.22, 0.52, buff);
    box(0, 0.13, 8.91, length - (end ? 4.1 : 3.12), 0.48, 13.15, tile);
    for (const z of [5.64, 10.25, 14.59]) {
      box(0, 0.05, z, length - 0.85, 0.31, end ? 2.94 : 0.73, buff, 1);
    }
    for (let z = 2.51; z < 15.6; z += 1.27) {
      box(0, 0.1, z, length - 0.92, 0.13, 0.058, DARK, 3);
    }
  }
}

// 从两侧门廊向弧形展厅过渡，留出贯穿东西的无障碍通道。室内灯槽为示意。
function foyer(m) {
  const x0 = (entry.west + entry.east) / 2;
  const light = [0xffedc5, 8], wood = [0x895638, 11];
  for (const side of [-1, 1]) {
    const y = entry.y + side * 7.65;
    m.box(x0, y, 4.32, 37.68, 0.68, 0.34, tile, 1);
    m.box(x0, y - side * 0.36, 4.36, 37.68, 0.07, 0.19, light, 2);
    for (const x of [x0 - 10.4, x0 + 10.4]) {
      m.box(x, y, 2.29, 0.66, 0.65, 4.13, buff);
      m.box(x, y, 0.54, 0.72, 0.72, 0.47, bronze, 2);
      m.box(x, y, 4.01, 0.81, 0.81, 0.25, wood, 2);
    }
  }
  for (let i = -4; i <= 4; i++) {
    const x = x0 + i * 4.17;
    for (const d of [-1, 1]) {
      m.box(x + d * 2.035, entry.y, 4.44, 0.072, 14.75, 0.095, wood, 2);
      m.box(x, entry.y + d * 3.8, 4.455, 2.9, 0.095, 0.075, light, 2);
    }
    m.box(x, entry.y, 4.46, 0.225, 0.225, 0.074, light, 2);
  }
  for (const y of [19.17, 27.63]) {
    m.box(x0, y, 0.322, 26.78, 0.13, 0.018, grout, 2);
  }
}

export function buildArtsCentre(add) {
  const m = new BuildingMesh('长安文化艺术中心 · 弧形展厅与东西门廊');
  rotunda(m);
  foyer(m);
  portico(m, 1);
  portico(m, -1);
  wing(m, [558.81, 52.27], [entry.west, 32.25], 2);
  wing(m, [555.89, 99.07], [558.81, 52.27], 5);
  wing(m, [entry.east, 32.25], [597.12, 98.95], 7);
  wing(m, [597.12, 98.95], [555.89, 99.07], 4, true);
  m.submit(add);
}
