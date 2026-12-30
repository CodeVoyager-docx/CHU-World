import { BuildingMesh, DARK, METAL, PAVING } from './geometry.js';
import { MUSEUM } from './layout.js';

const marble = [0xe3d6be, 15];
const trim = [0xccc1aa, 15];
const blue = [0x376b81, 7];
const blueGlass = [0x40829a, 7];
const darkGlass = [0x173641, 7];
const edge = [0x797568, 9];
const { front, entrance, college } = MUSEUM;

// 转盘方向的西立面与南侧建筑馆围成前场。保留原立体字形，按各自的外法线布置。
export function placeMuseumTitle([x, y, z], xyz, colors, museum) {
  for (let i = 0; i < colors.length; i += 4) {
    if (colors[i + 3] !== 23 || colors[i] !== 0xe6) continue;
    const k = i / 4 * 3;
    const dx = x + xyz[k], dy = y + xyz[k + 1], h = z + xyz[k + 2];
    if (museum) {
      xyz[k] = front - 3.05 - (dy + 70.63) - x;
      xyz[k + 1] = entrance + 7.58 + 1.48 * (dx - 714.79) - y;
      xyz[k + 2] = 11.95 + (h - 11.9) * 1.48 - z;
    } else {
      xyz[k] = college + (dx - 707.575) * 2.97 - x;
      xyz[k + 1] = -128.56 + (dy + 129.5) - y;
      xyz[k + 2] = 12.51 + (h - 4.29) * 2.72 - z;
    }
  }
}

export function keepMuseum(rgb, material, x, y, z) {
  if (material === 23 || material === 17 || material === 18 || z > 18.87) return true;
  return x > 679.51 && y < -74.28;
}

export function keepCollege(rgb, material, x, y, z) {
  return material === 23 || material === 17 || material === 18 || y < -130.67 || z > 18.87;
}

function glazing(f, a, b, low, high, v, nx, ny, tint = blue) {
  f.panel(a, b, v, low, high, 0.14, tint);
  for (let i = 0; i <= nx; i++) {
    f.box(a + i * (b - a) / nx, v + 0.087, (low + high) / 2, 0.072, 0.084, high - low, DARK, 1);
  }
  for (let i = 1; i < ny; i++) {
    const z = low + (high - low) * i / ny;
    f.panel(a, b, v + 0.091, z, z + 0.071, 0.09, DARK, 2);
  }
}

// 上层悬挑窗带。实拍里沿外檐是一圈短竖窗，下面是连续裙墙和退进的长窗。
function gallery(f, left, right, n, offset = 0, top = 18.73) {
  const pitch = (right - left) / n;
  f.panel(left, right, offset + 0.74, 11.52, 13.66, 1.67, marble);
  f.panel(left, right, offset + 0.74, 16.66, top, 1.67, marble);
  f.panel(left, right, offset + 0.98, 13.66, 16.66, 0.17, blue);
  for (let i = 0; i <= n; i++) {
    const u = left + pitch * i;
    f.box(u, offset + 1.18, 15.16, pitch * 0.41, 0.86, 3, marble);
    if (i !== n) f.box(u + pitch / 2, offset + 1.08, 15.3, pitch * 0.65, 0.13, 0.076, METAL, 2);
    f.box(u, offset + 1.59, top - 0.97, 0.026, 0.033, 1.93, trim, 2);
  }
  for (const z of [12.29, 12.98, 17.28, 18.01]) {
    if (z < top) f.panel(left, right, offset + 1.58, z, z + 0.031, 0.037, trim, 1);
  }
}

function pier(f, u, w, h) {
  f.box(u, 1.31, h / 2, w, 3.24, h, marble);
  for (let z = 0.78; z < h; z += 0.83) f.box(u, 2.942, z, w, 0.025, 0.028, trim, 2);
  f.box(u, 2.947, h / 2, 0.021, 0.032, h, trim, 2);
  f.box(u, 1.36, h + 0.08, w + 0.14, 3.39, 0.16, trim, 1);
}

function doors(f, u, width, low, top) {
  const h = top - low;
  glazing(f, u - width / 2, u + width / 2, low, top, 0.13, 6, 3, darkGlass);
  for (let i = -3; i <= 3; i++) f.box(u + i * width / 6, 0.24, low + h / 2, 0.083, 0.16, h, METAL, 1);
  for (let i = -1; i <= 1; i++) {
    for (const dir of [-1, 1]) f.box(u + i * width / 3 + dir * 0.14, 0.36, low + 1.1, 0.049, 0.065, 0.71, METAL, 2);
  }
  f.box(u, 0.24, low + 2.47, width, 0.18, 0.12, METAL, 1);
}

function trafficMuseum(m, signs) {
  const f = m.facade(front, entrance, -Math.PI / 2 + 0.00416);
  for (const side of [-1, 1]) {
    const [a, b] = side < 0 ? [-19.55, -7.58] : [7.58, 19.52];
    f.panel(a, b, 0.33, 0.12, 5.53, 1.08, marble);
    glazing(f, a, b, 5.53, 11.52, -0.24, 8, 4, blueGlass);
    gallery(f, a, b, 6);
    pier(f, 7.58 * side, 3.74, 20.87);
    for (let t = 1; t <= 6; t++) f.panel(a, b, 0.875, t * 0.81, t * 0.81 + 0.03, 0.023, trim, 2);
    f.box(7.58 * side, 3.47, 1.22, 2.33, 1.24, 0.43, trim, 1);
  }
  gallery(f, -5.8, 5.8, 6, 0.13);
  glazing(f, -5.79, 5.79, 6.21, 11.52, 0.29, 8, 4);
  f.box(0, 1.17, 5.27, 11.55, 2.11, 1.98, marble);
  doors(f, 0, 11.56, 1.15, 4.29);
  [...'TRANSPORTATION MUSEUM'].forEach((c, i) => {
    if (c !== ' ') signs.push(f.glyph(c, (i - 10) * 0.487, 2.25, 5.26, 0.76, { color: '#987143' }));
  });
  f.box(0, 1.65, 0.64, 11.59, 3.2, 1.03, PAVING);
  for (let j = 0; j < 6; j++) {
    const top = 0.99 - j * 0.16;
    f.box(0, 3.46 + j * 0.43, top / 2, 12.21, 0.43, top, PAVING);
    f.box(0, 3.69 + j * 0.43, top - 0.02, 12.22, 0.04, 0.042, edge, 2);
  }
  const north = m.facade(709.05, -73.06, Math.PI + 0.0121);
  for (let i = -1; i <= 1; i++) {
    const mid = i * 20.28, a = mid - 10.14, b = mid + 10.14;
    north.panel(a, b, 0.06, 0.11, 5.54, 0.83, marble);
    glazing(north, a, b, 5.54, 11.52, -0.23, 12, 4, blueGlass);
    gallery(north, a, b, 11);
    if (i < 1) pier(north, b, 2.59, 19.78);
  }
  f.box(-19.83, 0.4, 15.12, 2.42, 2.48, 7.2, marble);
  f.box(19.04, 0.43, 9.34, 1.18, 2.26, 18.57, marble);
}

function architectureHall(m) {
  const f = m.facade(679.05, -129.9, Math.PI - 0.00035);
  const middle = 679.05 - college;
  for (let j = 0; j < 4; j++) {
    const a = -55.56 + j * 27.78, b = a + 27.78;
    gallery(f, a, b, 12, -0.42, 18.52);
    glazing(f, a, b, 8.01, 11.52, -0.07, 15, 3, blueGlass);
    f.panel(a, b, 0.16, 6.81, 8.01, 0.62, marble);
    f.panel(a, b, 0.16, 3.16, 4.56, 0.62, marble);
    f.panel(a, b, 0.16, 0.12, 0.97, 0.62, marble);
    for (let i = 0; i < 5; i++) {
      const u = a + (i + 0.5) * (b - a) / 5;
      for (const [low, high] of [[0.97, 3.16], [4.56, 6.81]]) {
        glazing(f, u - 1.95, u + 1.95, low, high, -0.04, 3, 2);
        for (const d of [-1, 1]) f.box(u + d * 2.364, 0.16, (low + high) / 2, 0.84, 0.62, high - low, marble);
      }
    }
  }
  for (const dir of [-1, 1]) {
    const u = middle + dir * 10.14;
    glazing(f, u - 1.43, u + 1.43, 0.52, 19.49, 1.51, 2, 10, blue);
    for (const k of [-1, 1]) {
      f.box(u + k * 1.74, 0.93, 9.87, 1.31, 2.98, 19.68, marble);
      for (let z = 1; z < 19; z += 0.86) f.box(u + k * 1.74, 2.43, z, 1.31, 0.026, 0.028, trim, 2);
    }
    f.box(u, 1.04, 19.55, 4.77, 2.68, 0.57, marble);
    f.box(u, 2.86, 0.69, 4.27, 1.08, 0.97, trim);
    f.box(u, 2.86, 1.36, 4.02, 0.82, 0.46, [0x586433, 14]);
  }
  const portal = m.facade(college, -129.12, Math.PI);
  doors(portal, 0, 10.48, 0.46, 3.71);
  portal.box(0, 0.43, 3.83, 11.02, 1.94, 0.28, trim);
  portal.box(0, 1.32, 0.31, 11.31, 3.81, 0.32, PAVING);
  // 交通馆与建筑馆之间的西侧连廊，窗下仍能看到穿过两栋楼的通道。
  const link = m.facade(680.62, -121.21, -Math.PI / 2 + 0.0246);
  gallery(link, -8.98, 8.94, 8, -0.89, 17.04);
  glazing(link, -8.98, 8.94, 4.53, 8.19, 0.32, 9, 3);
  link.box(0, 0.26, 8.67, 17.92, 0.65, 0.95, marble);
}

function forecourt(m) {
  // 将原草坪上被树木隔断的两条抵达路径合并成前场。保留北侧绿化带和临街行道树。
  m.box(659.7, -95.04, 0.101, 37.15, 26.34, 0.131, PAVING);
  m.box(658.51, -118.98, 0.101, 39.53, 21.54, 0.131, PAVING);
  m.box(630.74, entrance, 0.101, 20.77, 8.1, 0.131, PAVING);
  for (const [x, y, w, d] of [[671.85, -81.21, 7.96, 2.26], [671.84, -105.95, 7.96, 2.16],
    [656.36, -123.87, 3.45, 6.09], [642.44, -109.5, 6.09, 1.79]]) {
    m.box(x, y, 0.53, w, d, 0.82, marble);
    m.box(x, y, 1.09, w - 0.23, d - 0.23, 0.57, [0x63743d, 14]);
  }
  for (const dir of [-1, 1]) {
    m.box(646.22, entrance + 3.42 * dir, 0.169, 51.64, 0.13, 0.02, edge, 2);
    m.box(college + 4.1 * dir, -114.9, 0.169, 0.14, 23.94, 0.02, edge, 2);
  }
}

export function buildMuseumCourt(add, signs) {
  const m = new BuildingMesh('东区 · 交通馆、建筑馆与前场');
  trafficMuseum(m, signs);
  architectureHall(m);
  forecourt(m);
  m.submit(add);
}
