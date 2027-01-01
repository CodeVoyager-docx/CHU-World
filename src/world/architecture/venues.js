import { BuildingMesh, DARK, METAL, WHITE } from './geometry.js';
import { VENUES } from './layout.js';
import { venueBeds } from './streetLayout.js';

const gym = VENUES.GYM;
const c = Math.cos(gym.angle), s = Math.sin(gym.angle);
const stairPaint = new Set([0xbfc2be, 0xb4b2a7, 0x6e7070, 0xb8b8ae]);

export function keepGym(rgb, material, x, y, z) {
  const dx = x - gym.x, dy = y - gym.y;
  const u = dx * c + dy * s, v = dx * s - dy * c;
  // 旧外梯与实心平台在两馆夹缝深处。移除整组构件，保留场馆地坪和原桁架。
  if (u > 29 && v > 20 && v < 46 && z < 5.6) {
    if (stairPaint.has(rgb) || rgb === 0xe8e6df) return false;
    if (rgb === 0x8a8479 && v > 30) return false;
  }
  // 北面旧的等分横梁改为三段竖板间的窄铝带。
  return !(rgb === 0xdddeda && v < 0 && Math.abs(u) < 36 && z > 11.2 && z < 12.4);
}

// 校方东北向实景与航拍中，体育馆朝东的三排赭色遮阳片、泳馆朝东的银灰板
// 是两种不同的立面。分格在原斜幕墙外，门厅、采光和室内钢架仍在原位。
function eastSkin(m, venue) {
  const { x, y, angle, half, depth, top } = venue;
  const f = m.facade(x, y, angle);
  const pool = venue === VENUES.SWIM;
  const point = (u, z, bump = 0) => {
    const q = (z - 0.31) / (top - 0.52);
    return f.at(half + 0.47 + q * 3.9 + bump, u * (depth - 0.23 + q * 4.4) + 0.115 - q * 2.2, z);
  };
  const sheet = (l, r, z0, z1, paint, lod, d = 0) => {
    m.add([point(r, z0, d), point(l, z0, d), point(l, z1, d), point(r, z1, d)], paint, lod);
  };
  const bays = pool ? 24 : 31;
  const rows = pool ? [0.36, 15.57] : [4.63, 9.21, 13.73, 18.32];
  for (let i = 0; i < bays; i++) {
    const left = i / bays, right = (i + 1) / bays;
    const mid = left + (pool && i % 3 === 0 ? 0.74 : pool ? 0.55 : 0.54) / bays;
    const paint = pool ? (i % 2 ? METAL : [0xb6bfc1, 9]) : [0xae7252, 15];
    for (let k = 1; k < rows.length; k++) {
      const low = rows[k - 1], high = rows[k];
      sheet(left, mid, low, high, paint, 0);
      sheet(mid, right, low, high, [0x243b4c, 7], 0, -0.034);
      m.beam(point(mid, low), point(mid, high), 0.038, 0.075, DARK, 1);
    }
    m.beam(point(left, rows[0]), point(left, rows.at(-1)), 0.052, 0.086, DARK, 1);
    if (pool) {
      for (let j = 1; j < 8; j++) {
        const z = rows[0] + j * 1.905;
        sheet(left, right, z, z + 0.028, [0x696e73, 9], 2, 0.015);
      }
    }
  }
  for (const z of rows) {
    m.beam(point(0, z, 0.05), point(1, z, 0.05), 0.28, pool ? 0.14 : 0.245, WHITE);
  }
  if (pool) {
    // 银灰墙板以圆角压顶收边。
    const edge = a => [half + 3.72 + 0.75 * Math.cos(a), top - 0.51 + 0.75 * Math.sin(a)];
    for (let i = 0; i < 6; i++) {
      const [u, z] = edge(i * Math.PI / 12), [v, h] = edge((i + 1) * Math.PI / 12);
      m.add([f.at(u, depth + 2.14, z), f.at(u, -2.14, z),
        f.at(v, -2.14, h), f.at(v, depth + 2.14, h)], METAL);
    }
  } else {
    for (const [z, v, w] of [[9.21, -1.53, 69.3], [13.73, -2.18, 71.89]]) {
      f.box(0, v, z, w, 1.21, 0.26, WHITE);
    }
    f.box(half + 4.24, depth / 2, top - 0.42, 2.52, depth + 5.04, 1.49, METAL);
    f.box(half + 4.35, depth / 2, top - 1.18, 2.43, depth + 5.03, 0.084, DARK, 1);
  }
}

// 北广场外梯有三跑，照片无法确定具体级数。沿用旧平台高度和楼梯总级数，
// 按实景转到泳馆正面。下面留出穿行空间，两边及平台尽头以玻璃栏板收口。
function podium(m) {
  const w = 8.28, y = -106.18, deck = 4.414, ground = 0.115;
  const step = 0.357, rise = (deck - ground) / 27, rest = 1.26;
  const granite = [0xa69f97, 12], panel = [0x70a3aa, 5];
  function rail(x, end, a, b, side) {
    const v = y + side * (w / 2 - 0.094);
    const bar = (dz, width, height, paint, lod) =>
      m.beam([x, v, a + dz], [end, v, b + dz], width, height, paint, lod);
    bar(0.087, 0.181, 0.237, WHITE, 0);
    bar(1.084, 0.069, 0.079, METAL, 1);
    m.add([[x, v, a + 0.13], [end, v, b + 0.13], [end, v, b + 1.08], [x, v, a + 1.08]], panel);
    const n = Math.ceil((x - end) / 1.18);
    for (let i = 0; i < n; i++) {
      m.box(x + (end - x) * i / n, v, a + (b - a) * i / n + 0.58, 0.043, 0.049, 1.01, METAL, 1);
    }
  }
  function slab(x, end, h) {
    m.box((x + end) / 2, y, h - 0.155, x - end, w, 0.31, WHITE);
    for (const side of [-1, 1]) rail(x, end, h, h, side);
    // 两个短休息平台有中柱。顶层连廊按全景只在道路两边落柱。
    if (x - end > rest + .01) return;
    for (const v of [y - 3.52, y + 3.52]) {
      m.box((x + end) / 2, v, h / 2 - 0.14, 0.38, 0.42, h - 0.27, METAL);
    }
  }
  let x = -1015.91;
  for (let k = 0; k < 3; k++) {
    const a = ground + k * 9 * rise, b = a + 9 * rise;
    const end = x - 9 * step;
    for (let i = 0; i < 9; i++) {
      const z = a + (i + 1) * rise;
      const u = x - (i + 0.5) * step;
      m.box(u, y, z - 0.17, step, w - 0.19, 0.34, granite);
      m.box(u + step / 2 - 0.029, y, z + 0.002, 0.052, w - 0.25, 0.008, DARK, 1);
    }
    m.beam([x, y, a - 0.241], [end, y, b - 0.241], w, 0.285, WHITE);
    for (const side of [-1, 1]) rail(x, end, a + rise, b, side);
    x = k === 2 ? -1040.05 : end - rest;
    slab(end, x, b);
  }
  // 平台下方首尾两排柱。
  for (const u of [-1028.73, -1039.12]) {
    for (const v of [y - 3.52, y + 3.52]) m.box(u, v, 2.01, 0.4, 0.43, 4.03, METAL);
  }
}

export function buildVenues(add) {
  const m = new BuildingMesh('乾健两馆 · 分层陶板、银灰斜幕墙与北广场外梯', 'sport');
  for (const venue of Object.values(VENUES)) eastSkin(m, venue);
  podium(m);
  for (const x of venueBeds) {
    // 广场地砖上两条不连续的种植池，横过广场的步道留在池北。
    m.box(x, -93.725, .172, 1.94, 13.65, .18, [0xa7a29a, 16]);
    m.box(x, -93.725, .262, 1.66, 13.37, .014, [0x596630, 16]);
  }
  m.submit(add);
}
