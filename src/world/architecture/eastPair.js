import { BuildingMesh, DARK, METAL } from './geometry.js';
import { BAY_SHIFT, DORM_ENTRY, movePairRoom } from './dormLayout.js';

const tile = [0xd8d3c6, 15];
const blue = [0x62aabb, 7];
const rail = [0x878987, 9];
const granite = [0xafa59b, 15];
const glass = [0x456577, 4];
const trim = [0x576a73, 9];

export function alignPairRooms(spec) {
  const grille = spec.name.startsWith('外机细部 · 护网与铜管 ');
  if (!grille && !spec.name.startsWith('居住单元 · east ')) return spec;
  const t = spec.t.map(row => {
    if ((row[7] !== 32 && row[7] !== 33) || (grille ? row[2] !== 0.31 : row[8] !== 1)) return row;
    const pos = movePairRoom(row[7] === 32 ? 'D14' : 'D15', row[0], row[1], grille);
    return pos ? [...pos, ...row.slice(2)] : row;
  });
  return { ...spec, t };
}

export function keepPairRoof(rgb, material, x, y, z) {
  // 旧玻璃雨棚、门头和密集的黄色框线。保留端墙的原立体楼号。
  if (rgb === 0xecd347) return false;
  return !(x > 22 && x < 30 && y < -4.45 && z < 4.15);
}

export function keepGroundFace(rgb, material, x, y, z) {
  if (x <= 24.32 || x >= 28.14 || z > 3.2) return true;
  if (y < -3.68 && y > -5.13 && z > -0.03 && material !== 17) return false;
  return !(rgb === 0xc3996c && y < 2.84);
}

// 开间边缘与相邻墙面共用坐标。仅移动完整落在前窗或内门范围内的连通构件，
// 任一三角形越界就逐轮排除共用它的顶点，避免将侧墙拉长一个开间以上。
export function moveGroundBay([cx, cy], xyz, indices) {
  const zone = new Uint8Array(xyz.length / 3);
  for (let i = 0; i < zone.length; i++) {
    const x = xyz[i * 3] + cx, y = xyz[i * 3 + 1] + cy;
    if (x < -1.23 || x > 2.45) continue;
    if (y >= -5.38 && y < -4.42) zone[i] = 1;
    if (y > 1.84 && y < 3.06) zone[i] = 2;
  }
  let changed;
  do {
    changed = false;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      if (zone[a] === zone[b] && zone[b] === zone[c]) continue;
      zone[a] = zone[b] = zone[c] = 0;
      changed = true;
    }
  } while (changed);
  for (let i = 0; i < zone.length; i++) {
    if (zone[i]) xyz[i * 3] += BAY_SHIFT;
  }
}

// 两个翼楼错位处各有一面弧形蓝玻璃，楼层间压条和可开启上悬扇沿圆弧展开。
function drum(m, sign) {
  const point = (i, r, z) => {
    const a = (i / 8 - 1) * Math.PI / 2;
    return [-1.11 + sign * (0.04 + r * Math.cos(a)), sign * (-4.66 + r * Math.sin(a)), z];
  };
  const panel = (i, r, a, b, d, paint, lod) => m.wall(point(i, r), point(i + 1, r), a, b, d, paint, lod);
  for (let i = 0; i < 8; i++) {
    panel(i, 5.24, 2.83, 4.02, 0.32, METAL);
    panel(i, 5.23, 4.02, 19.56, 0.105, blue);
    panel(i, 5.25, 19.56, 20.62, 0.31, METAL);
    for (const h of [2.85, 4.04, 19.6, 20.6]) panel(i, 5.41, h, h + 0.057, 0.042, trim, 2);
    m.box(...point(i, 5.32, 11.8), 0.063, 0.067, 15.55, trim, 1);
    for (let j = 1; j <= 9; j++) {
      const z = 3.24 + 1.62 * j;
      panel(i, 5.31, z, z + 0.045, 0.078, trim, 2);
      if (j % 3 !== 1 || i !== (j === 4 ? 3 : 5)) continue;
      const sash = [point(i, 5.55, z), point(i + 1, 5.55, z),
        point(i + 1, 5.33, z + 0.73), point(i, 5.33, z + 0.73)];
      m.add(sash, [0x417d86, 7], 2);
      for (let k = 0; k < 4; k++) m.beam(sash[k], sash[(k + 1) % 4], 0.048, 0.049, DARK, 2);
    }
  }
  // 封闭上下盖板，防止从台阶下方、屋顶俯瞰时看到空壳。
  for (const h of [2.79, 20.52]) {
    for (let i = 0; i < 8; i++) {
      m.prism([point(i, 0.04), point(i, 5.32), point(i + 1, 5.32), point(i + 1, 0.04)],
        h, h + 0.14, h < 3 ? granite : tile);
    }
  }
  // 入口顶灯。
  m.box(-1.1 + sign * 2.03, -6.91 * sign, 2.75, 0.9, 0.44, 0.07, [0xffe9b3, 8], 1);
}

function lobby(m) {
  const { x, y, z } = DORM_ENTRY;
  const landing = z - 0.31;
  const f = m.facade(x, y);
  const jamb = [0x325677, 9];
  f.box(0, -0.46, 2.8, 3.67, 1.12, 0.64, granite);
  f.box(0, -3.64, 3.015, 1.1, 0.34, 0.091, [0xffedbf, 8], 1);
  for (const d of [-1, 1]) {
    f.box(d * 1.44, 0, 1.31, 0.73, 0.19, 2.62, granite);
    f.box(d * 1.065, 0.099, 1.46, 0.1, 0.16, 2.16, jamb);
    f.box(d * 1.025, -0.4, 1.49, 0.068, 0.93, 2.08, glass);
    f.box(d * 1.024, -0.4, 0.75, 0.08, 0.94, 0.55, jamb, 1);
    f.box(d * 1.02, -0.75, 1.52, 0.09, 0.055, 0.53, METAL, 1);
    f.box(d * 1.79, -0.37, 1.31, 0.12, 0.84, 2.62, granite);
  }
  f.box(0, 0.1, 2.59, 2.24, 0.12, 0.27, jamb);
  f.box(0, 0.18, 2.59, 1.12, 0.04, 0.23, [0x692723, 9], 1);
  // 门内顺坡回到首层，沿原楼梯的侧面通往公共走廊。
  m.prism([f.at(-1.7, 0), f.at(1.7, 0), f.at(1.7, -3.18), f.at(-1.7, -3.18)],
    -0.04, [landing, landing, 0.004, 0.004], granite);
  f.box(0.41, 0.91, 0.102, 4.37, 1.84, 0.615, granite);
  // 四级弧形踏步，弧顶比两边向外多出约半米。
  for (let i = 0; i < 4; i++) {
    const h = landing - 0.15 * i;
    const v = (k, d) => f.at((k / 6 - 1) * (1.74 + d * 0.127), 1.82 + d * 0.36 + 0.42 * (1 - (k / 6 - 1) ** 2));
    for (let j = 0; j < 12; j++) {
      const a = i ? v(j, i) : f.at((j / 6 - 1) * 1.74, 1.72);
      const b = i ? v(j + 1, i) : f.at(((j + 1) / 6 - 1) * 1.74, 1.72);
      m.prism([v(j, i + 1), v(j + 1, i + 1), b, a], -0.23, h, granite);
    }
  }
  const end = 10.42;
  m.prism([f.at(2.58, 1.82), f.at(end, 1.82), f.at(end, 0.19), f.at(2.58, 0.19)],
    -0.23, [landing, -0.168, -0.168, landing], granite);
  for (const v of [0.28, 1.75]) {
    for (const h of [0.48, 0.96]) {
      m.beam(f.at(2.57, v, landing + h), f.at(end, v, h - 0.168), 0.067, 0.06, METAL, 1);
    }
    for (let j = 0; j <= 6; j++) {
      f.box(2.59 + j * 1.29, v, landing - j * 0.095 + 0.48, 0.056, 0.056, 0.97, METAL, 1);
    }
  }
  f.box(0.17, 6.51, -0.19, 4.12, 8.92, 0.055, [0xb6afa3, 12]);
}

function gables(m) {
  // 两个端头各有独立的窄窗、浅绿色悬挑玻璃檐和深蓝色门框。
  for (const east of [true, false]) {
    const f = m.facade(east ? 53.68 : -55.89, east ? 3.92 : -3.92, east ? Math.PI / 2 : -Math.PI / 2);
    f.box(0, 0.32, 1.26, 1.65, 0.1, 2.39, [0x294c66, 9]);
    for (const u of [-0.36, 0.36]) {
      f.box(u, 0.39, 1.37, 0.61, 0.081, 1.95, glass, 1);
      m.beam(f.at(2 * u, 0.28, 3.3), f.at(2 * u, 1.61, 2.72), 0.04, 0.04, rail, 1);
    }
    f.box(0, 0.96, 2.72, 2.48, 1.45, 0.08, [0x7faaa0, 5], 1);
    for (let i = 0; i < 3; i++) f.box(0, 0.68 + i * 0.34, -0.072 * i, 2.62, 0.48, 0.17, granite);
  }
}

// 南北两面的框线落在不同翼楼。照片可见的黄色门形框跨两个大窗，
// 一侧较宽并带一列小窗，非黄色翼楼只做淡蓝竖带。位置按本模型窗距取整。
function wing(m, y, left, pitch, yellow, windows, count) {
  const outward = Math.sign(y);
  const f = m.facade(0, y, y > 0 ? Math.PI : 0);
  const put = (x, v, z, w, d, h, paint, lod) => f.box(-outward * x, v, z, w, d, h, paint, lod);
  const right = left + pitch * 2;
  const accent = yellow ? [0xe9bf71, 15] : [0xb1cbd4, 15];
  const thin = left - outward * 0.55;
  const pier = right - outward * 0.14;
  const top = yellow ? 16.32 : 19.31;
  put(pier, 0.178, (top - 0.14) / 2, 1.31, 0.162, top + 0.14, accent);
  if (yellow) {
    put(thin, 0.178, 8.1, 0.51, 0.16, 16.44, accent);
    put((thin + pier) / 2, 0.178, 15.92, pier - thin - 0.51, 0.16, 0.8, accent);
    // 首层外挑檐廊保留原有房间，不把照片看不到的空间挖通。
    const west = Math.max(windows - pitch * 0.5, left - 1.99 * pitch);
    const east = Math.min(windows + pitch * (count - 0.5), right + 2 * pitch);
    const start = y === -4.63 ? Math.max(11.9, west) : west;
    put((start + east) / 2, 0.88, 3.04, east - start, 1.74, 0.26, tile);
    put((start + east) / 2, 0.88, -0.194, east - start, 2.71, 0.09, [0xb9b2a6, 12]);
    for (const x of [start + 0.22, thin, pier, east - 0.22]) {
      if (Math.abs(x - thin) < 2 && x !== thin) continue;
      const thick = x === pier;
      put(x, 1.54, 1.4, thick ? 1.24 : 0.44, 0.39, 3.05, x === thin || thick ? accent : tile);
    }
    put((thin + pier) / 2, 1.78, 2.88, pier - thin, 0.05, 0.082, trim, 1);
  }
  for (let j = yellow ? 1 : 0; j < (yellow ? 5 : 6); j++) {
    put(right, 0.27, 1.875 + j * 3.24, 0.51, 0.04, 0.68, DARK, 1);
    put(right, 0.296, 1.875 + j * 3.24, 0.429, 0.035, 0.574, [0x3c5263, 7], 1);
  }
  // 窗外横杆、细竖格栅仅在靠近首层时出现。
  for (let j = 0; j < count; j++) {
    const x = windows + pitch * j;
    if (Math.abs(x) < 5.6) continue;
    for (const z of [1.26, 2.3]) put(x, 0.16, z, 2.02, 0.03, 0.031, trim, 2);
    for (let i = -4; i <= 4; i++) {
      const u = -outward * x + i * 0.209;
      m.add([f.at(u, 0.165, 0.85), f.at(u + 0.024, 0.165, 0.85),
        f.at(u + 0.024, 0.165, 2.68), f.at(u, 0.165, 2.68)], trim, 2);
    }
  }
}

function wings(add, row) {
  const is14 = row[7] === 32;
  const m = new BuildingMesh('朝晖园 ' + (is14 ? '14' : '15') + ' 号公寓 · 色带与底层檐廊');
  wing(m, -12.47, -23.91, 3.623, is14, -54.5, 14);
  wing(m, -4.63, 12.78, 3.66, !is14, 7.5, 11);
  wing(m, 12.47, 10.4, 3.66, is14, 1.04, 15);
  wing(m, 4.63, -26.28, 3.623, !is14, -53.65, 12);
  m.submit(add, [row]);
}

export function buildEastPair(add, items) {
  const t = items.find(s => s.name === '阶形东 · east 2 · 首层')?.t;
  if (!t?.length) return;
  const m = new BuildingMesh('朝晖园 14、15 号公寓 · 弧幕门厅与坡道');
  for (const d of [-1, 1]) drum(m, d);
  lobby(m);
  gables(m);
  m.submit(add, t);
  for (const row of t) wings(add, row);
}
