import { BuildingMesh, DARK, METAL, WHITE } from './geometry.js';

// 从原幕墙 26 跨的玻璃接缝反算圆心，校名、东西塔楼、主楼梯及入口门线沿用底模。
const cx = -3, cy = -65.3031, radius = 151;
const angle = i => Math.asin(43 * i / (13 * radius));
const at = (a, r, z) => [cx + r * Math.sin(a), cy + r * Math.cos(a), z];
const ivory = [0xedebe3, 15];
const reveal = [0x536171, 9];

export function retainLibraryFace(rgb, material, x, y, z) {
  if (Math.abs(x - cx) > 43 || y > 87) return true;
  const r = Math.hypot(x - cx, y - cy);
  // 顶层在校名字架下是退台敞廊。下方的阅览室玻璃和外侧塔楼保留。
  if (r > 150.2 && r < 152.3 && z > 48.98 && z < 52.61 &&
      (rgb === 0x74919b || rgb === 0xabb4b9)) return false;
  if (z > 7.96 && z < 9.61 && Math.abs(x - cx) < 13.6 && y < 84.42 &&
      (rgb === 0x687176 || rgb === 0xe4e5df)) return false;
  return true;
}

function entrance(m) {
  const f = m.facade(cx, 85.69);
  f.box(0, 3.77, 8.39, 25.14, 7.83, 0.105, [0x75a1ac, 6]);
  f.box(0, 7.69, 8.36, 25.34, 0.23, 0.36, METAL);
  for (let i = 0; i < 6; i++) {
    const u = (i - 2.5) * 4.82;
    f.box(u, 4.09, 8.17, 1.57, 8.54, 0.45, WHITE);
    f.box(u, 4.14, 7.934, 1.43, 8.41, 0.056, [0x989b98, 9], 2);
    f.box(u, 8.38, 8.19, 1.65, 0.16, 0.53, ivory, 1);
    m.beam(f.at(u, 0.39, 9.86), f.at(u, 6.76, 8.4), 0.047, 0.051, METAL, 2);
    if (i < 5) f.box(u + 2.41, 3.75, 8.33, 0.092, 7.79, 0.18, METAL, 1);
  }
  for (let j = 1; j <= 4; j++) f.box(0, j * 1.69, 8.29, 25.16, 0.102, 0.14, METAL, 2);
  for (const s of [-1, 1]) {
    f.box(10.69 * s, 1.16, 6.15, 0.57, 2.45, 3.61, ivory);
    f.box(6.97 * s, 0.47, 7.86, 7, 0.64, 0.31, ivory);
    f.box(6.97 * s, 0.47, 4.62, 7, 0.6, 0.51, ivory);
    for (const v of [0.31, 0.55]) f.box(3.25 * s, v, 6.14, 0.12, 0.15, 3.5, DARK, 1);
  }
}

export function buildLibrary(add) {
  const m = new BuildingMesh('逸夫图书馆 · 弧形幕墙竖梃、顶廊与二层入口雨棚', 'hero');
  for (let i = -13; i <= 13; i++) {
    const a = angle(i);
    const foot = Math.abs(i) < 4 ? 8.42 : 4.37;
    const z = (40.88 + foot) / 2;
    const f = m.facade(...at(a, 151).slice(0, 2), -a);
    f.box(0, 0.43, z, 0.29, 1.03, 40.88 - foot, ivory);
    f.box(0, 0.933, z, 0.096, 0.081, 40.88 - foot, reveal, 1);
    for (const side of [-1, 1]) f.box(0.153 * side, 0.91, z, 0.063, 0.18, 40.88 - foot, WHITE, 1);
    f.box(0, 0.35, 44.85, 0.44, 0.83, 8.26, ivory);
    if (i % 2 === 0) f.box(0, 0.06, 50.91, 0.51, 1.38, 3.78, ivory);
    if (i === 13) break;
    const b = angle(i + 1);
    const strip = (r, bottom, top, d, paint, lod) => m.wall(at(a, r), at(b, r), bottom, top, d, paint, lod);
    strip(150.5, 40.11, 41.51, 1.32, ivory);
    strip(150.3, 40, 40.15, 1.12, reveal, 1);
    strip(150.54, 48.49, 49.21, 1.21, ivory);
    strip(150.38, 52.49, 53.07, 1.31, WHITE);
    strip(150.13, 49.74, 49.8, 0.08, DARK, 1);
    for (let k = 1; k <= 3; k++) {
      const t = a + (b - a) * k / 4;
      m.box(...at(t, 150.28, 39.04), 0.154, 1.3, k === 2 ? 2.89 : 2.11, WHITE, 1, -t);
    }
    for (let h = 10.12; h < 40; h += 2.025) strip(150.89, h, h + 0.047, 0.105, METAL, 2);
    for (let h = 42.43; h < 48.4; h += 1.27) strip(150.89, h, h + 0.085, 0.145, METAL, 1);
  }
  entrance(m);
  m.submit(add);
}