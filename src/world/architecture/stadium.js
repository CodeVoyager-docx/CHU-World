import { BuildingMesh, DARK, METAL, WHITE, PAVING } from './geometry.js';
import { STADIUM } from './layout.js';

const { x, y, yaw } = STADIUM;
const c = Math.cos(yaw), s = Math.sin(yaw);
const bay = 146 / 11;
const uWall = t => 82.6 - 5.65 * (t / 73) ** 2;
const eave = t => 14.33 - 3.65 * (t / 73) ** 2;
const outer = (t, u, z) => [x - u * c + t * s, y - u * s - t * c, z];
const aluminium = [0xcecfd0, 9];
const ash = [0xb5afa4, 15];
const shadow = [0x77716c, 15];
const blue = [0x27617e, 7];
const roofSteel = [0xc8c7c0, 9];
const tread = [0x96928c, 12];
const red = [0x982c40, 10];

// 原外场是青色，内场为明显条纹。地面实拍里跑道是暗红，缓冲区偏灰绿。
const fieldColor = new Map([
  [0x488988, 0x668b76], [0xb66151, 0xa05349], [0xb0513e, 0x994a3c],
  [0x497642, 0x4c7134], [0x4f7852, 0x52763a],
]);

export function shapeMembrane([cx, cy, cz], xyz, colors) {
  for (let i = 0; i < colors.length; i += 4) {
    const rgb = colors[i] << 16 | colors[i + 1] << 8 | colors[i + 2];
    const tint = fieldColor.get(rgb);
    if (tint) {
      colors[i] = tint >> 16;
      colors[i + 1] = (tint >> 8) & 255;
      colors[i + 2] = tint & 255;
    }
    if (rgb !== 0xe4e5df && rgb !== 0x7b8385 && rgb !== 0xdddeda) continue;
    const j = i / 4 * 3;
    const dx = xyz[j] + cx - x, dy = xyz[j + 1] + cy - y;
    const u = -dx * c - dy * s, t = dx * s - dy * c;
    if (u < 61 || xyz[j + 2] + cz < 2.94) continue;
    // 保留临场内的桁架弧线，抬高后缘，沿原网格的 11 个模数拉出张拉膜尖顶。
    xyz[j + 2] += edgeLift(t, u);
  }
}

function edgeLift(t, u) {
  return Math.min(1, Math.max(0, (u - 61) / 15)) * 6.49 * (t / 73) ** 2;
}

function roof(m) {
  const fabric = [0xece9db, 0];
  const at = (t, r) => {
    // 张拉点在后缘以内，膜面对齐弧桁架的内外端，伸出部分仍留有下垂量。
    const d = (t / 73) ** 2;
    const u = 69.095 + (2 * r - 1) * (16.145 - 5.57 * d);
    const sin = Math.sin(Math.PI * r);
    const curve = 21.23 - 6.9 * (r - sin / Math.PI) - 10.145 * d + edgeLift(t, u);
    const span = t / bay;
    const ribs = 1.31 * Math.sqrt(sin) * Math.abs(Math.sin(span * 2 * Math.PI));
    const radius = Math.hypot(2 * (span - Math.round(span)), (r - 0.94) / 0.27);
    const peak = 3.85 * Math.max(0, 1 - radius) ** 1.85;
    return outer(t, u, curve + ribs * Math.min(1, (1 - r) * 3) + peak);
  };
  const ribs = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.7, 0.75, 0.81, 0.86, 0.9, 0.925, 0.94, 0.968, 1];
  for (let j = 0; j < 11 * 20; j++) {
    const a = -73 + j * bay / 20, b = a + bay / 20;
    for (let k = 1; k < ribs.length; k++) {
      const u = ribs[k - 1], v = ribs[k];
      m.add([at(a, u), at(a, v), at(b, v), at(b, u)], fabric);
    }
    if (j % 20 === 10) {
      const p = at(a, 0.94);
      m.box(...p, 0.41, 0.51, 0.16, roofSteel, 1, yaw);
    }
  }
}

export function retainStadiumFace(rgb, material, px, py, z) {
  const u = (px - x) * c + (py - y) * s;
  if (u > 62.82 && u < 63.09 && z >= 4.09 && z < 5.33) return false;
  // 黑色占位门、悬空旧牌及其底板。保留原看台、悬索、场灯与场内赛事设施。
  return rgb !== 0xece9db && rgb !== 0x383c3d && rgb !== 0x244064 &&
    !(rgb === 0xe8e6df && (x - px) * c + (y - py) * s > 88);
}

function gate(m, signs, f, i, half) {
  const n = Math.abs(i);
  const number = i < 0 ? 1 - 2 * i : i === 0 ? 1 : 2 * i;
  const height = 6.94 - n * 0.31;
  const ledge = eave(i * bay) - 2.06;
  const floor = 1.02;
  const solid = n > 3;
  f.panel(-half, half, -0.28, 0.11, floor, 1.16, ash);
  f.panel(-half, half, -0.05, floor, height, 0.26, solid ? ash : blue);
  if (!solid) {
    for (let j = -4; j <= 4; j++) f.box(j * 1.43, 0.118, (height + floor) / 2,
      0.069, 0.12, height - floor, METAL, 1);
    for (let z = 2.16; z < height; z += 1.28) f.panel(-half, half, 0.11, z, z + 0.078, 0.11, METAL, 1);
  }
  if (n <= 4) {
    const width = i === 0 ? 7.08 : n === 4 ? 2.52 : 3.3;
    const darkGlass = [0x163948, 7];
    f.box(0, 0.17, 2.29, width, 0.08, 2.56, darkGlass);
    f.box(0, 0.238, 1.23, width, 0.09, 0.17, METAL, 2);
    f.box(0, 0.22, 3.28, width, 0.1, 0.074, METAL, 2);
    for (let j = -2; j <= 2; j++) f.box(j * width / 4, 0.246, 2.31, 0.087, 0.095, 2.58, METAL, 1);
    f.box(0, 0.21, 3.58, width, 0.17, 0.11, METAL, 1);
    for (const side of [-1, 1]) f.box(0.17 * side, 0.31, 2.17, 0.046, 0.07, 0.81, METAL, 2);
    signs.push(f.glyph(String(number), 0, 0.258, 4.16, 1.04, { round: true }));
    if (!n) {
      f.box(0, 1.78, 4.99, 9.04, 3.66, 0.13, [0x53767b, 4]);
      for (let u = -4; u <= 4; u += 2) {
        m.beam(f.at(u, 0.1, 5.94), f.at(u, 3.48, 4.99), 0.05, 0.05, METAL, 2);
        f.box(u, 1.78, 4.87, 0.094, 3.66, 0.19, DARK, 1);
      }
    }
  }
  f.panel(-half, half, 0.02, height, ledge, 0.39, ash);
  if (!solid) {
    const w = n < 2 ? 1.19 : half - 0.51;
    const bottom = height + 1.1, top = ledge - 0.7;
    f.panel(-w, w, 0.237, bottom, top, 0.088, blue);
    for (let v = -w; v <= w; v += 1.49) {
      f.box(v, 0.32, (bottom + top) / 2, 0.069, 0.14, top - bottom, METAL, 2);
    }
    const count = n < 2 ? 2 : 6;
    for (let j = 0; j <= count; j++) {
      f.box(0, 0.32, bottom + (top - bottom) * j / count, 2 * w, 0.24, 0.1, DARK, 1);
    }
  }
  for (let j = -2; j <= 2; j++) {
    f.box(j * 2.44, 0.22, (height + ledge) / 2, 0.025, 0.027, ledge - height, shadow, 2);
  }
  f.box(0, 0.224, height + 1.04, half * 2, 0.063, 0.06, shadow, 1);
}

// 主看台背面由 11 个折面组成。中央为 1 号门，面向建筑时左奇右偶。
function westStand(m, signs) {
  const half = bay / 2;
  for (let i = -5; i <= 5; i++) {
    const t = i * bay, l = t - half, r = t + half;
    const p = uWall(l), q = uWall(r);
    const angle = yaw - Math.PI / 2 - Math.atan2(q - p, bay);
    const [ox, oy] = outer(t, (p + q) / 2);
    const f = m.facade(ox, oy, angle);
    const width = Math.hypot(bay, q - p);
    gate(m, signs, f, i, width / 2);
    const ledge = eave(t) - 2.06;
    const cornice = eave(t) - 1.06;
    const slope = (u, v, z) => f.at(u * width / 2, v, z);
    m.add([slope(-1, -0.27, ledge), slope(1, -0.27, ledge), slope(1, 0.22, ledge), slope(-1, 0.22, ledge),
      slope(-1, -0.27, cornice), slope(1, -0.27, cornice), slope(1, 1.25, cornice), slope(-1, 1.25, cornice)], shadow);
    f.panel(-width / 2, width / 2, 0.52, cornice, cornice + 0.78, 1.48, ash);
    // 外沿桁架、牵引索和外折的铝板支座。
    for (let j = 0; j < 10; j++) {
      const a = l + j * bay / 10, b = a + bay / 10;
      const strut = (t, bottom) => outer(t, uWall(t) + 1.36, eave(t) - (bottom ? 0.84 : 0.14));
      m.beam(strut(a, j % 2), strut(b, !(j % 2)), 0.093, 0.089, roofSteel, 1);
      m.beam(strut(a, true), strut(b, true), 0.14, 0.12, roofSteel, 1);
    }
    for (const a of i === 5 ? [l, r] : [l]) {
      const [px, py] = outer(a, uWall(a));
      const pier = m.facade(px, py, angle);
      const z = eave(a);
      pier.box(0, 0.45, (z - 2.3) / 2, 1.26, 1.5, z - 2.3, aluminium);
      m.beam(pier.at(0, 0.42, z - 2.58), pier.at(0, 1.61, z - 1.23), 1.26, 1.15, aluminium);
      pier.box(0, 1.61, z - 0.92, 1.28, 1.32, 1.81, aluminium);
      for (let h = 1.85; h < z - 2.36; h += 1.61) pier.box(0, 1.2, h, 1.27, 0.014, 0.03, shadow, 2);
    }
    f.panel(-width / 2, width / 2, 0.83, 0.02, 1.02, 1.72, tread);
    for (let j = 0; j < 5; j++) {
      const h = 0.85 - 0.17 * j;
      f.box(0, 1.89 + j * 0.42, h / 2, width + 0.065, 0.42, h, tread);
      for (const dir of [-1, 1]) f.box(dir * 1.58, 2.1 + j * 0.42, h - 0.06, 0.51, 0.02, 0.063, [0xd69a39, 10], 2);
    }
    const apron = (a, b, paint) => m.prism([
      outer(l, p + a), outer(l, p + b), outer(r, q + b), outer(r, q + a),
    ], 0.04, 0.163, paint);
    apron(3.65, 11.72, [0xac7364, 12]);
    if (Math.abs(i) < 2) apron(11.72, 20.87, PAVING);
    if (Math.abs(i) === 1) {
      const u = Math.sign(i) * 3.65;
      const ramp = (a, b, dz, paint) => m.prism([
        f.at(a, 8.81), f.at(b, 8.81), f.at(b, 1.53), f.at(a, 1.53),
      ], 0.08, [0.18 + dz, 0.18 + dz, 1.03 + dz, 1.03 + dz], paint);
      ramp(u - 1.34, u + 1.34, 0, PAVING);
      for (const d of [-1, 1]) ramp(u + d * 1.39 - 0.1, u + d * 1.39 + 0.1, 0.19, WHITE);
    }
  }
  for (const sign of [-1, 1]) {
    const t = 73 * sign;
    const end = (r, z) => outer(t, r, z);
    m.add([end(55, 0.12), end(uWall(t), 0.12), end(uWall(t), 10.22), end(55, 0.69)], ash);
    m.beam(end(55, 0.71), end(uWall(t), 10.26), 0.65, 0.34, WHITE);
    for (let i = 0; i <= 6; i++) {
      const a = end(55 + i * 3.6, 0.71 + 1.59 * i);
      m.beam(a, [a[0], a[1], a[2] + 1], 0.06, 0.073, METAL, 1);
    }
    m.beam(end(55, 1.69), end(uWall(t), 11.24), 0.071, 0.076, METAL, 1);
  }
}

function eastStand(m, signs) {
  const front = m.facade(x, y, yaw - Math.PI / 2);
  // 七组座椅，保留球场朝西的视线。每排按同一条台阶定位，近景再显示单椅靠背。
  const tones = [0x45745a, 0x4b6c89, 0xc19855, 0x963e4a];
  for (let group = -3; group <= 3; group++) {
    const u = group * 19.3;
    const color = [tones[3 - Math.abs(group)], 10];
    for (let row = 0; row < 8; row++) {
      const v = -(55.71 + 0.866 * row), z = 0.74 + 0.414 * row;
      front.box(u, v, z + 0.144, 17.28, 0.41, 0.18, color, 1);
      for (let j = 0; j < 32; j++) {
        const a = u - 8.62 + 0.54 * j;
        const p = (u, h) => front.at(u, v - 0.17 - h * 0.15, z + h);
        m.add([p(a, 0.17), p(a + 0.49, 0.17), p(a + 0.46, 0.51), p(a + 0.03, 0.51)], color, 2);
      }
    }
  }
  const slogan = '享受乐趣增强体质健全人格锤炼意志';
  // 从场内看，楼梯平台分别在 -53、-21、16、53 米，字牌和立柱让开四处出入口。
  const centres = [-57, -50, -43.8, -37.6, -25, -17.8, -11.5, -5.2, 5, 11.3, 19.7, 26, 37.6, 43.8, 50, 57];
  [...slogan].forEach((letter, i) => {
    const u = centres[i];
    front.box(u, -62.63, 5.72, 2.34, 0.14, 2.14, red);
    for (const d of [-0.81, 0.81]) front.box(u + d, -62.75, 5.45, 0.098, 0.12, 2.68, DARK, 1);
    signs.push(front.glyph(letter, u, -62.54, 5.72, 1.98));
  });
  const rear = m.facade(x, y, yaw + Math.PI / 2);
  rear.box(0, 63.11, 2.05, 135.95, 0.36, 4, ash);
  const stairs = [-53, -16, 21, 53];
  let left = -67.99;
  for (const right of [...stairs.map(t => t - 1.48), 67.99]) {
    rear.panel(left, right, 63.11, 4.05, 5.14, 0.36, ash);
    rear.panel(left, right, 63.13, 5.1, 5.22, 0.49, shadow);
    left = right + 2.96;
  }
  for (let u = -67.9; u <= 68; u += 2.41) rear.box(u, 63.3, 2.02, 0.03, 0.04, 3.92, shadow, 2);
  for (let z = 1.24; z < 4; z += 1.26) rear.box(0, 63.3, z, 135.96, 0.04, 0.038, shadow, 2);
  for (const center of stairs) {
    // 双跑室外疏散梯，24 级踏步对应最后一级看台的高程。
    rear.box(center, 64.54, 3.93, 3.08, 2.75, 0.24, PAVING);
    for (const z of [4.32, 4.62, 5.08]) rear.box(center, 65.84, z, 3.08, 0.085, 0.055, METAL, 1);
    for (const dir of [-1, 1]) {
      const at = (i, h = 0) => rear.at(center + dir * (1.54 + i * 0.332), 65.84, 4.05 - i * 0.16 + h);
      for (let i = 0; i < 24; i++) {
        rear.box(center + dir * (1.54 + (i + 0.5) * 0.332), 64.54, 3.79 - i * 0.16, 0.332, 2.7, 0.25, PAVING);
        if (i % 4 === 0) m.beam(at(i), at(i, 1.03), 0.064, 0.064, METAL, 1);
      }
      m.beam(at(0, -0.16), at(24, -0.16), 0.29, 0.36, ash);
      for (const h of [0.33, 0.67, 1.03]) m.beam(at(0, h), at(24, h), 0.063, 0.06, METAL, 1);
      m.beam(at(24), at(24, 1.03), 0.07, 0.07, METAL, 1);
    }
  }
}

// 按东看台后侧实拍，北段是红色地坪的乒乓球区，南段为羽毛球网，数量按地块净宽估算。
// 校园篮球场在南侧攀岩区旁，使用底模独立的一组篮球架。
const court = { x: 813.688, y: 243.154, yaw: -0.043106 };

export function alignCourt(spec) {
  if (spec.name === '运动场 · basketball 1') {
    return { ...spec, t: spec.t.filter(([px, py]) => px < 793 || py < 184 || py > 303) };
  }
  if (spec.name !== '运动场 · badminton 0') return spec;
  const t = spec.t.slice();
  const c = Math.cos(court.yaw), s = Math.sin(court.yaw);
  // 复用原有带球网、白线的球场，不另加载资源。
  for (let j = 0; j < 9; j++) {
    const v = j * 9.55 - 52;
    for (const u of [-8.25, 8.25]) {
      t.push([court.x + u * c - v * s, court.y + u * s + v * c, 0.192, court.yaw + Math.PI / 2, 1, 1, 1]);
    }
  }
  return { ...spec, t };
}

function tableTennis(m) {
  const f = m.facade(court.x, court.y, court.yaw);
  f.box(0, 14.55, 0.179, 33.7, 87.2, 0.018, [0x668d7e, 20]);
  f.box(0, -29.39, 0.21, 33.95, 0.26, 0.08, [0xe6ba57, 20]);
  for (let j = -2; j <= 2; j++) {
    for (const y of [-36, -44, -52]) {
      const u = j * 6.08;
      const steel = [0xe19c45, 9];
      f.box(u, y, 0.91, 1.525, 2.74, 0.061, [0x2e7db5, 9]);
      for (const d of [-1, 1]) {
        f.box(u + 0.743 * d, y, 0.946, 0.03, 2.74, 0.011, WHITE, 1);
        f.box(u, y + 1.35 * d, 0.946, 1.52, 0.041, 0.011, WHITE, 1);
        for (const v of [-1, 1]) {
          m.beam(f.at(u + d * 0.72, y + v * 0.96, 0.18), f.at(u + d * 0.38, y + v * 0.61, 0.91), 0.072, 0.074, steel);
        }
        f.box(u, y + 0.79 * d, 0.51, 1.14, 0.058, 0.072, DARK, 1);
      }
      f.box(u, y, 1.022, 1.83, 0.023, 0.152, DARK, 1);
      f.box(u, y, 1.1, 1.83, 0.026, 0.014, WHITE, 2);
    }
  }
}

export function buildStadium(add, signs) {
  const west = new BuildingMesh('朝晖体育场 · 西看台九门与铝板柱', 'sport');
  roof(west);
  westStand(west, signs);
  west.submit(add);
  const east = new BuildingMesh('朝晖体育场 · 东看台与疏散梯', 'sport');
  eastStand(east, signs);
  east.submit(add);
  const courts = new BuildingMesh('朝晖体育场 · 东侧乒乓球区', 'sport');
  tableTennis(courts);
  courts.submit(add);
}