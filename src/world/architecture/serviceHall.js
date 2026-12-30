import { BuildingMesh, DARK, GLASS, METAL, STONE, WHITE } from './geometry.js';
import { HALL, hallPoint as at } from './layout.js';

const wood = [0xa46540, 11];
const porcelain = [0xe3e1dc, 17];
const tint = [0x436776, 5];
const { angle: axis, front, back, span, bays, floors, roof } = HALL;
const bay = span / bays;
const start = axis - span / 2;

// 楼板、檐口和玻璃都沿同一组径线分段，防止接缝漏光。
function sector(m, a, b, r, s, bottom, top, paint, lod = 0) {
  m.prism([at(r, a), at(s, a), at(s, b), at(r, b)], bottom, top, paint, lod);
}

// 曲面拱肩采用内缘半椭圆，上缘保持水平，厚度沿径向展开。
function arch(m, radius, a, b, thickness) {
  const n = 12;
  const point = (i, r, top) => {
    const t = Math.PI * i / n;
    const angle = (a + b) / 2 - (b - a) / 2 * Math.cos(t);
    return at(r, angle, top ? roof - 0.22 : roof - 3.12 + Math.sin(t) * 2.56);
  };
  for (let i = 0; i < n; i++) {
    const side = top => [
      point(i, radius, top), point(i, radius + thickness, top),
      point(i + 1, radius + thickness, top), point(i + 1, radius, top),
    ];
    m.add([...side(false), ...side(true)], WHITE);
  }
}

// 面向中庭的折返楼梯。把平台接到第 13 跨的两段栏杆之间，留出右转空间。
const stairBay = bays - 3;
function atriumStairs(m) {
  const t = start + (stairBay + 0.75) * bay;
  const f = m.facade(HALL.x, HALL.y, t + Math.PI / 2);
  const run = 4.65, count = 15;
  const flight = (r, low, high, dir) => {
    const rise = (high - low) / count, length = run / count;
    for (let i = 0; i < count; i++) {
      const u = dir > 0 ? (i + 0.5) * length : run - (i + 0.5) * length;
      const z = low + rise * (i + 1);
      f.box(u, r, z - 0.145, length, 2.51, 0.29, porcelain);
      f.box(u - dir * (length / 2 - 0.027), r, z + 0.004, 0.045, 2.49, 0.009, METAL, 2);
      for (const v of [r - 1.23, r + 1.23]) {
        f.box(u, v, z + 0.46, 0.055, 0.065, 0.95, wood, 2);
      }
    }
    for (const v of [r - 1.23, r + 1.23]) {
      const side = (z, h, lod) => m.beam(f.at(dir > 0 ? 0 : run, v, low + z),
        f.at(dir > 0 ? run : 0, v, high + z), 0.098, h, wood, lod);
      side(0.03, 0.57, 0);
      side(1.02, 0.087, 1);
    }
  };
  for (const [i, z] of floors.entries()) {
    if (i) {
      f.box(-1.39, 65.32, z - 0.136, 2.78, 6.13, 0.27, porcelain);
      f.box(-2.75, 65.25, z + 0.41, 0.1, 6.04, 1.43, wood);
      f.box(-1.39, 62.28, z + 0.41, 2.79, 0.11, 1.43, wood);
    }
    if (i === floors.length - 1) {
      f.box(-0.05, 63.65, z + 0.41, 0.1, 2.83, 1.43, wood);
      break;
    }
    const mid = (floors[i + 1] + z) / 2;
    flight(63.57, z, mid, 1);
    flight(66.21, mid, floors[i + 1], -1);
    f.box(run + 0.93, 64.89, mid - 0.14, 1.86, 5.27, 0.28, porcelain);
    for (const v of [62.32, 67.46]) f.box(run + 0.93, v, mid + 0.35, 1.86, 0.12, 1.36, wood);
    f.box(run + 1.85, 64.89, mid + 0.35, 0.12, 5.27, 1.36, wood);
  }
}

const light = [0xfff3dd, 8];
const oak = [0xc99961, 11];
function fitOut(m, a, b, counter) {
  const t = (a + b) / 2;
  m.box(...at(65.27, t, roof - 0.66), 0.22, 0.22, 0.085, light, 2, t);
  for (const [i, z] of floors.entries()) {
    const soffit = (floors[i + 1] ?? roof - 0.28) - 0.32;
    // 每层向中庭开敞，走廊顶为白色条板，背后房间采用暖色护墙。
    for (let j = 0; j < 17; j++) {
      const angle = a + bay * (j + 0.5) / 17;
      m.wall(at(68.5, angle), at(i ? 76.5 : 77.8, angle), soffit - 0.09, soffit, 0.15, WHITE, 3);
    }
    m.wall(at(71.12, a + 0.02), at(71.12, b - 0.02), soffit - 0.13, soffit - 0.08, 0.14, light, 2);
    if (i) {
      m.wall(at(76.4, t), at(76.4, b), z, soffit, 0.12, oak, 2);
      continue;
    }
    if (!counter) continue;
    m.wall(at(73, a + 0.006), at(73, b - 0.006), z, 1.39, 0.94, WHITE);
    m.wall(at(73, a + 0.006), at(73, b - 0.006), 1.39, 1.46, 1.02, oak, 2);
    for (const offset of [-0.018, 0.018]) {
      const q = t + offset;
      m.box(...at(73.23, q, 1.67), 0.11, 0.59, 0.4, DARK, 2, q);
      m.box(...at(72.41, q, 3.84), 0.13, 1.11, 0.54, DARK, 2, q);
      m.box(...at(72.33, q, 3.84), 0.037, 1, 0.45, [0x386baa, 7], 2, q);
      m.box(...at(72.41, q, 4.5), 0.051, 0.055, 0.82, METAL, 2, q);
    }
  }
}

export function buildServiceHall(add) {
  const m = new BuildingMesh('师生服务大厅 · 广场拱廊与通高中庭');
  const [ground] = floors;
  const entryBay = Math.floor(bays / 2);
  const entry = at(40.5);
  m.box(entry[0], entry[1], 0.105, 36, 5.9, 0.12, [0xbeb8b1, 12], 0, axis);
  for (const offset of [-2.89, 2.89]) {
    m.box(entry[0] - Math.sin(axis) * offset, entry[1] + Math.cos(axis) * offset,
      0.16, 36, 0.12, 0.052, [0x736e6a, 12], 1, axis);
  }
  const col = front - 2.85;
  for (let i = 0; i < bays; i++) {
    const a = start + i * bay, b = a + bay;
    const middle = i === entryBay;
    const stoneEnd = i === 1 || i === bays - 2;
    arch(m, col - 0.23, a + 0.003, b - 0.003, 0.54);
    arch(m, back + 3.75, a + 0.003, b - 0.003, 0.54);
    for (let j = 0; j < 4; j++) {
      const u = a + j * bay / 4, v = u + bay / 4;
      sector(m, u, v, col - 0.53, back + 4.52, 0.08, ground, porcelain);
      sector(m, u, v, front, back, roof - 0.54, roof, STONE);
      for (const [r, s] of [[col - 0.48, col + 0.15], [back + 3.65, back + 4.53]]) {
        sector(m, u, v, r, s, roof - 0.52, roof, WHITE);
      }
      m.wall(at(col, u), at(front, u), roof - 0.36, roof, 0.22, WHITE, 1);
      m.wall(at(back, u), at(back + 4.12, u), roof - 0.36, roof, 0.2, WHITE, 1);
      // 敞开的中央玻璃门位于内弧，外弧与北辰连廊衔接。
      const sill = middle ? 3.24 : ground;
      m.wall(at(front, u), at(front, v), sill, roof - 0.48, 0.085, stoneEnd ? STONE : tint);
      if (!stoneEnd) {
        m.wall(at(front, u), at(front, v), 5.02, 5.89, 0.14, middle ? DARK : GLASS, 2);
        m.wall(at(front, u), at(front, v), 9.25, 9.45, 0.14, METAL, 2);
        m.box(...at(front, u, (sill + roof) / 2), 0.18, 0.08, roof - sill, DARK, 2, u);
      }
      for (const [k, z] of floors.entries()) {
        const top = floors[k + 1] ?? roof;
        m.wall(at(back, u), at(back, v), z, top - 0.25, 0.11, j === 0 ? STONE : GLASS);
        m.wall(at(back, u), at(back, v), top - 0.95, top - 0.03, 0.25, STONE);
        if (!k) continue;
        // 楼上向后退，保留临广场的通高空间和木色栏板。
        sector(m, u, v, 68.3, back, z - 0.26, z, porcelain);
        if (i !== stairBay || (j !== 1 && j !== 2)) {
          m.wall(at(68.38, u), at(68.38, v), z - 0.25, z + 0.29, 0.16, wood);
          m.wall(at(68.38, u), at(68.38, v), z + 1.09, z + 1.16, 0.22, oak, 1);
          for (let k = 0; k < 7; k++) {
            const q = u + k * (v - u) / 7;
            m.box(...at(68.38, q, z + 0.69), 0.095, 0.055, 0.83, wood, 2, q);
          }
        }
        m.wall(at(76.5, u), at(76.5, v), z, top - 0.31, 0.14, j === 1 ? GLASS : STONE);
      }
    }
    fitOut(m, a, b, !middle && !stoneEnd);
  }
  for (let i = 0; i <= bays; i++) {
    const a = start + i * bay;
    for (const r of [col, 68.51, back + 4.02]) {
      m.box(...at(r, a, (roof + ground) / 2), 0.62, 0.45, roof - ground, WHITE, 0, a);
    }
    m.wall(at(col, a), at(68.5, a), roof - 0.62, roof - 0.32, 0.42, WHITE, 1);
    if (i === bays) break;
    for (let j = 1; j < 7; j++) {
      const t = a + j * bay / 7;
      m.wall(at(front, t), at(68.5, t), roof - 0.62, roof - 0.51, 0.09, wood, 3);
    }
  }
  for (const a of [start, start + span]) {
    m.wall(at(front, a), at(back, a), ground, roof, 0.29, STONE);
    for (let i = 0; i < 6; i++) {
      m.box(...at(front + 2.6 + i * 3.95, a, 6.55), 1.68, 0.36, 10.55, GLASS, 1, a);
    }
  }
  m.wall(at(front - 0.42, axis - 0.04), at(front - 0.42, axis + 0.04), 3.22, 3.41, 1.24, DARK);
  for (const side of [-1, 1]) {
    const a = axis + side * 0.036;
    m.wall(at(front, a), at(front + 1.15, a), ground, 3.21, 0.12, GLASS);
    m.box(...at(front, a, 1.79), 0.32, 0.2, 2.96, METAL, 0, a);
  }
  atriumStairs(m);
  m.submit(add);
}
