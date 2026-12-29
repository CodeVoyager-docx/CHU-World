import { BuildingMesh, METAL, DARK } from './geometry.js';

const stone = [0xd3bda8, 16];
const graphite = [0x596568, 9];
const blue = [0x244780, 0];

// 保留原模型笔画和厚度。外侧金属字面复用校园题字的镀金材质，字侧较暗。
export function gildEastGate(colors) {
  for (let k = 0; k < colors.length; k += 4) {
    if (colors[k + 3] !== 9) continue;
    const rgb = (colors[k] << 16) | (colors[k + 1] << 8) | colors[k + 2];
    if (rgb === 0x695543) colors.set([230, 187, 105, 23], k);
    if (rgb === 0x493d32) colors.set([172, 119, 54, 23], k);
  }
}

function booth(m) {
  // 实拍 05-03。校内侧为方窗和偏南的木色单门，上方有扁平挑檐。
  const f = m.facade(840.245, -31.015, -Math.PI / 2);
  f.box(0, 0.074, 1.52, 3.96, 0.1, 2.63, stone);
  const joint = [0xa48b77, 16];
  for (let i = -2; i <= 2; i++) f.box(i * 0.82, 0.126, 1.52, 0.016, 0.01, 2.63, joint, 1);
  for (let i = 0; i < 5; i++) f.box(0, 0.126, 0.38 + 0.54 * i, 3.96, 0.01, 0.014, joint, 1);
  f.box(0.89, 0.154, 1.49, 1.13, 0.099, 2.54, [0x432e2e, 11]);
  f.box(0.89, 0.2, 1.45, 0.99, 0.051, 2.22, [0x793835, 11]);
  f.box(0.9, 0.293, 0.26, 1.37, 0.49, 0.14, stone);
  for (const z of [0.66, 0.75, 1.7, 1.79, 2.17]) f.box(0.89, 0.228, z, 0.87, 0.014, 0.019, [0x592729, 11], 1);
  f.box(1.24, 0.257, 1.39, 0.035, 0.078, 0.2, METAL, 1);
  f.box(-0.71, 0.159, 1.93, 1.11, 0.101, 1.48, DARK);
  f.box(-0.71, 0.203, 1.93, 0.96, 0.032, 1.34, [0x293e46, 7]);
  f.box(-0.71, 0.229, 1.18, 1.26, 0.32, 0.075, stone, 1);
  f.box(-0.71, 0.218, 1.93, 0.044, 0.056, 1.34, graphite, 1);
  f.box(0.62, 0.55, 3.36, 2.73, 1.2, 0.58, stone);
  f.box(0.62, 0.59, 3.066, 2.57, 1.12, 0.057, graphite, 1);
  f.box(0.62, 0.52, 3.03, 1.07, 0.14, 0.041, [0xffefc9, 8], 1);
}

function shelter(m) {
  // 实拍 05-02。薄坡棚只在两端落柱，留出原有人行闸机和盲道。
  const f = m.facade(840.18, -45.27, -Math.PI / 2);
  m.prism([f.at(-2.52, 2.79), f.at(2.52, 2.79), f.at(2.52, -0.13), f.at(-2.52, -0.13)],
    [2.69, 2.69, 3.04, 3.04], [2.8, 2.8, 3.15, 3.15], METAL);
  f.box(0, 2.71, 2.65, 5.03, 0.17, 0.19, graphite);
  for (const u of [-2.34, 2.34]) {
    f.box(u, 2.58, 1.46, 0.101, 0.1, 2.52, METAL);
    f.box(u, 2.58, 0.28, 0.23, 0.21, 0.15, graphite, 1);
    m.beam(f.at(u, 2.58, 2.04), f.at(u, 1.79, 2.77), 0.07, 0.07, METAL, 1);
    m.beam(f.at(u, 2.74, 2.63), f.at(u, -0.12, 2.98), 0.081, 0.12, graphite, 1);
  }
  for (let i = -8; i <= 8; i++) {
    m.beam(f.at(i * 0.304, 2.78, 2.815), f.at(i * 0.304, -0.13, 3.166), 0.04, 0.066, graphite, 2);
  }
  // 道路顶面 0.086，前坪 0.202。分段喷线，避开路缘高差与黄色触感带。
  for (let i = 0; i < 14; i++) {
    const x = 826.99 + i * 0.742;
    const z = x < 833.4 ? 0.105 : 0.209;
    const y = x < 835.24 ? -45.28 : -44.58;
    const half = x < 835.24 ? 1.45 : 0.76;
    m.add([[x, y - half, z], [x + 0.39, y - half, z],
      [x + 0.39, y + half, z], [x, y + half, z]], [0xe4e1d7, 0], 1);
  }
}

function laneSigns(m, signs) {
  // 移动校牌原模型仅面向校外，补齐背面。
  const f = m.facade(846.72, -40.6, -Math.PI / 2);
  f.box(0, 0.019, 0.96, 2.03, 0.061, 0.79, blue, 1);
  [...'长安大学'].forEach((c, i) => signs.push(f.glyph(c, (i - 1.5) * 0.38, 0.057, 0.99, 0.39)));
  for (const [x, y, rows] of [[837.39, -42.92, ['行人通道', '校内车辆']], [839.91, -33.42, ['车辆', '入口']]]) {
    const panel = m.facade(x, y, -Math.PI / 2);
    panel.box(0, 0, 0.86, 0.055, 0.067, 1.34, graphite, 1);
    panel.box(0, 0, 1.42, 0.56, 0.059, 0.97, blue, 1);
    rows.forEach((row, i) => [...row].forEach((c, j) => {
      signs.push(panel.glyph(c, (0.5 - i) * 0.234, 0.041, 1.42 + ((row.length - 1) / 2 - j) * 0.211, 0.206));
    }));
  }
}

export function buildEastGate(add, signs) {
  const m = new BuildingMesh('东门 · 校内门房、行人雨棚与过街线');
  booth(m);
  shelter(m);
  laneSigns(m, signs);
  m.submit(add);
}
