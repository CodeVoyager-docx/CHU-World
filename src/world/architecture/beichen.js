import { BuildingMesh, METAL, WHITE } from './geometry.js';

const edge = [0xc7c5bc, 15];
const seam = [0x96938b, 9];
const glass = [0x22547e, 7];
const frame = [0x395469, 9];

export function placeTowerName([ox, , oz], xyz, colors) {
  // 竖排校名与右侧通风孔同处西南端墙。保留屋顶校训字模的比例。
  for (let i = 0, j = 0; i < colors.length; i += 4, j += 3) {
    if (colors[i + 3] !== 23 || xyz[j + 2] + oz > 51 || xyz[j] + ox > 61) continue;
    xyz[j] += -0.35 - (xyz[j] + ox - 59.17) * 0.14;
  }
}

export function retainTowerFace(rgb, material, x, y, z) {
  // 南北中间两列原有一片透明玻璃直接穿过窗框。层间窗带改为完整的连续凹槽。
  if (rgb === 0x497b9a && z > 9 && x > 75 && x < 82) return false;
  // 端墙只有靠南转角的玻璃竖带，其余是有水平分缝的实墙。
  return rgb !== 0x263a47 && !(rgb === 0x2b566c && y > -180);
}

function towerEnd(m, west) {
  const x = west ? 55 : 102, side = west ? -1 : 1;
  const f = m.facade(x, -175.8, side * Math.PI / 2);
  m.box(x + side * 0.22, -183.7, 30.5, 0.18, 4.86, 43.16, glass);
  for (let i = 1; i < 4; i++) m.box(x + side * 0.33, -186.11 + 1.205 * i, 30.5, 0.06, 0.064, 43.13, frame, 2);
  for (let i = 0; i < 11; i++) {
    const z = 8.96 + i * 3.83;
    f.box(2.39 * side, 0.08, z, 15.56, 0.33, 0.15, WHITE, 1);
    f.box(2.39 * side, 0.064, z - 0.14, 15.55, 0.19, 0.085, seam, 2);
    m.box(x + side * 0.324, -183.7, z + 1.95, 0.065, 4.85, 0.053, frame, 2);
    m.box(x + side * 0.324, -183.7, z, 0.065, 4.85, 0.075, frame, 2);
    for (const y of [-179.6, -175.3, -171.2, -167.2]) {
      m.box(x + side * 0.012, y, z + 1.91, 0.028, 0.035, 3.59, seam, 3);
    }
    // 校名旁的两行方孔与各楼层对齐。
    for (const dx of [5.5, 6.06]) {
      for (const dz of [1.63, 2.22]) m.box(x - side * dx, -185.94, z + dz, 0.3, 0.095, 0.32, frame, 2);
    }
  }
  for (const u of [-0.4, 0.98, 1.36, 3.8]) {
    m.box(x - side * 1.14, -178.5 + u, 58.67, 0.11, 0.11, 2.22, METAL, 2);
  }
}

// 保留底模的校名、校训、楼板和真实八列窗洞。外窗沿 3.83 米层距收口。
export function buildBeichen(add) {
  const m = new BuildingMesh('北辰楼 · 两侧端墙与中轴窗框');
  for (const south of [true, false]) {
    towerEnd(m, south);
    const f = m.facade(78.5, south ? -185.17 : -166.43, south ? 0 : Math.PI);
    const dx = 4.327;
    for (let i = 0; i < 11; i++) {
      const z = 8.93 + 3.83 * i;
      const middle = i < 8;
      for (let j = 0; j < 8; j++) {
        if (middle && (j === 3 || j === 4)) continue;
        const u = (j - 3.5) * dx;
        f.box(u, 0.02, z + 0.78, 3.18, 0.28, 0.11, edge, 1);
        f.box(u, 0.02, z + 3.08, 3.18, 0.28, 0.12, edge, 1);
        for (const side of [-1, 1]) f.box(u + side * 1.55, 0.01, z + 1.94, 0.12, 0.26, 2.26, edge, 2);
      }
      if (middle) {
        f.box(0, 0.084, z + 1.91, 7.51, 0.15, 3.54, glass);
        for (let j = -3; j <= 3; j++) f.box(j * 1.245, 0.185, z + 1.91, 0.067, 0.092, 3.54, frame, 1);
        f.box(0, 0.186, z + 2.26, 7.51, 0.095, 0.06, frame, 2);
        for (const u of [-3.89, 3.89]) f.box(u, 0.19, z + 1.91, 0.19, 0.56, 3.61, edge, 1);
      }
      f.box(0, 0.1, z, 35, 0.53, 0.21, WHITE, 1);
      for (const u of [-20.2, 20.2]) f.box(u, 0.784, z, 6.42, 0.19, 0.15, WHITE, 1);
    }
    f.box(0, 0.01, 51.1, 34.9, 0.94, 0.36, WHITE);
  }
  m.submit(add);
}
