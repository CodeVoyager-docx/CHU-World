import { BuildingMesh, METAL } from './geometry.js';

const stone = [0xd1ccc1, 15];
const slab = [0xc7c1b7, 15];
const dark = [0x4d5657, 9];
const joint = [0x938f89, 0];

// 墙线与原门扇同轴。B、C 的折角在南侧，D 的大框廊朝北。
const fronts = {
  B: [-272.085, -138.309, -0.01322],
  C: [-210.359, -206.393, -0.01244],
  D: [-66.403, -48.034, Math.PI - 0.00098],
};

// 只移除正门上旧的细雨棚与编号。楼板、门框、室内和台阶都留在原位。
export function mingyuanFilter(name) {
  const [cx, cy, yaw] = fronts[name[2]];
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return (rgb, material, x, y, z) => {
    if (rgb === 0x244064) return false;
    if (z < 3.3 || z > 4.9 || Math.abs(x - cx) > 4.6) return true;
    return ![0x687176, 0xe4e5df, 0xb0c6c9, 0xedb864].includes(rgb) ||
      (x - cx) * s - (y - cy) * c < 0.025;
  };
}

// A 栋半圆厅附着在西端的多边形外轮廓上。西北侧保留原窗台，不在窗下生成入口。
function rotunda(add, outline) {
  if (!outline?.length) return;
  const m = new BuildingMesh('明远 A · 半圆厅和开敞回廊');
  const inner = outline.filter(([x, y]) => x < -241 && y < -50);
  if (inner.length < 3) return;
  const ring = scale => inner.map(([x, y]) => [x + (x + 251.7) * scale, y + (y + 61.1) * scale]);
  const outer = ring(0.155), back = ring(0.119);
  const cladding = [0xd8d6cf, 15];
  for (let i = 1; i < inner.length; i++) {
    const bay = [outer[i - 1], outer[i], inner[i], inner[i - 1]];
    const wall = [outer[i - 1], outer[i], back[i], back[i - 1]];
    for (const z of [4.31, 8.33, 20.72]) m.prism(bay, z - 0.31, z, cladding);
    const sill = i === 3 || i === 7 ? 11.9 : 8.33;
    m.prism(wall, sill, 21.22, cladding);
    for (let z = 9.02; z < 21.1; z += 1.35) {
      if (z > sill) m.wall(outer[i - 1], outer[i], z, z + 0.023, 0.041, joint, 1);
    }
    for (const base of sill > 10 ? [4.31, 8.33] : [4.31]) {
      for (let j = 1; j <= 4; j++) {
        const h = base + 0.27 * j;
        m.wall(back[i - 1], back[i], h, h + 0.05, 0.065, METAL, 1);
      }
    }
  }
  back.forEach(([x, y], i) => {
    m.box(x, y, 4.18, 0.58, 0.58, 8.28, cladding);
    if (i === 0 || i === inner.length - 1) m.wall([x, y], inner[i], 8.33, 21.22, 0.42, cladding);
    const [a, b] = outer[i];
    m.box(a, b, 14.78, 0.035, 0.035, 12.88, joint, 1);
  });
  m.submit(add);
}

function title(signs, f, letter, u, v) {
  const style = { color: letter === 'B' ? '#183659' : '#926414' };
  signs.push(f.glyph(letter, u, v, 18.18, 1.93, style));
  [...'明远教学楼'].forEach((c, i) =>
    signs.push(f.glyph(c, u + (i - 2) * (letter === 'D' ? 0.68 : 0.87), v, 16.79, 0.82, style)));
}

function wallPanel(f, a, b, v, bottom, top) {
  f.panel(a, b, v - 0.28, bottom, top, 0.56, stone);
  for (let h = bottom + 1.39; h < top; h += 1.39) {
    f.panel(a, b, v + 0.01, h, h + 0.026, 0.024, joint, 1);
  }
}

function southBay(letter, add, signs) {
  const m = new BuildingMesh('明远 ' + letter + ' · 架空入口和石材山墙');
  const f = m.facade(...fronts[letter]);
  const half = 8.48, depth = 2.5;
  wallPanel(f, -half, half, depth, 4.03, 21.27);
  for (const z of [4.24, 20.91]) f.box(0, 1.07, z, 16.95, 2.23, 0.41, slab);
  for (const d of [-1, 1]) {
    f.box(d * 8.23, 1.03, 12.69, 0.49, 2.22, 17.15, stone);
    for (const u of [3.66, 8.05]) f.box(d * u, 2.06, 2.09, 0.66, 0.71, 4.12, stone);
    for (let j = 1; j <= 4; j++) {
      const z = 2.36 + j * 4.025;
      f.box(d * 8.495, 1.13, z, 0.05, 1.33, 1.77, [0x435866, 7], 1);
      for (const dh of [-0.76, 0, 0.76]) f.box(d * 8.54, 1.13, z + dh, 0.06, 1.33, 0.066, dark, 1);
    }
  }
  title(signs, f, letter, 4.61, depth + 0.066);
  if (letter === 'C') {
    // 南墙四台外机及上引管线。
    for (const x of [-2.31, -0.61]) {
      f.box(x + 0.51, 2.57, 16.3, 0.076, 0.11, 9.58, METAL, 1);
      for (const z of [11.65, 12.98]) {
        f.box(x, 2.81, z, 1.11, 0.64, 0.87, [0xe2e2df, 9], 1);
        f.box(x, 2.79, z - 0.48, 1.23, 0.69, 0.082, dark, 1);
        for (let i = 0; i < 8; i++) {
          const t = i * Math.PI / 4;
          const h = t + Math.PI / 4;
          const p = a => f.at(x + 0.28 * Math.cos(a), 3.16, z + 0.28 * Math.sin(a));
          m.beam(p(t), p(h), 0.05, 0.06, dark, 2);
          m.beam(p(t), f.at(x, 3.16, z), 0.044, 0.07, dark, 2);
        }
      }
    }
  }
  m.submit(add);
}

function northPortal(add, signs) {
  const m = new BuildingMesh('明远 D · 双跨通高框廊');
  const f = m.facade(...fronts.D);
  const depth = 2.58;
  // 北门在第一跨，西端让出折向的步道和 1.75 米净空。
  for (const [a, b] of [[-17.94, -11.73], [8.18, 11.26], [18.15, 22.03]]) {
    wallPanel(f, a, b, depth, 0.05, 21.52);
    for (const u of [a + 0.25, b - 0.25]) f.box(u, 1.07, 10.61, 0.5, 2.35, 21.12, stone);
    f.panel(a, b, -0.14, 0.05, 21.35, 0.46, stone);
  }
  f.box(2.045, 1.10, 21.12, 39.97, 2.97, 0.8, stone);
  title(signs, f, 'D', 20.09, depth + 0.067);
  m.submit(add);
}

export function buildMingyuan(add, signs, outline) {
  rotunda(add, outline);
  southBay('B', add, signs);
  southBay('C', add, signs);
  northPortal(add, signs);
}
