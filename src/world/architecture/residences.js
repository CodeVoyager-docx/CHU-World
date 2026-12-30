import { BuildingMesh } from './geometry.js';

// 1–13 号公寓共用两套镜像阶形平面。这里沿用每栋楼的旋转、标高和筛选编号。
const stepped = /^(?:鸿翔园|朝晖园) ([1-9]|1[0-3]) 号公寓 · 屋面与门头$/;
const mullion = [0x47717a, 9];

export function hasStairTower(name) {
  return stepped.test(name);
}

export function alignResidence(spec, xyz, colors) {
  for (let i = 0; i < colors.length; i += 4) {
    const rgb = colors[i] << 16 | colors[i + 1] << 8 | colors[i + 2];
    if (rgb === 0x2b566c) {
      // 避免整座楼梯间呈现为一块深蓝色实墙。
      colors.set([0x67, 0xb2, 0xb8, 7], i);
    }
    if (rgb !== 0xecd347 && rgb !== 0x6b9dbe) continue;
    const j = i * 3 / 4, x = xyz[j] + spec.c[0];
    if (spec.name.startsWith('朝晖园 11 ') && x < -43 && x > -49) {
      // 校方楼号 11 的照片中，西端黄框只环绕两组大窗。将边缘落在两窗之间。
      xyz[j] -= 3.58;
    }
  }
}

export function retainResidenceFace(rgb, material, x, y, z) {
  // 去除每层横向穿过室外机的色条，保留外侧竖条和顶边。
  if (rgb !== 0xecd347 && rgb !== 0x6b9dbe) return true;
  const level = Math.round((z - 0.095) / 3.24);
  return level < 1 || level > 4 || Math.abs(z - (0.095 + 3.24 * level)) > 0.13;
}

function glassTower(m, y) {
  // 从西面正立面连续转过两角，窗间分隔与层间铝板线贯通。
  for (const [x, offset, angle, half] of [
    [-62.85, 0, -Math.PI / 2, 2.17], [-61.48, -2.17, 0, 1.37], [-61.48, 2.17, Math.PI, 1.37],
  ]) {
    const f = m.facade(x, y + offset, angle);
    const count = offset ? 2 : 4;
    const width = 2 * half / count;
    for (let i = 0; i <= count; i++) f.box(i * width - half, 0.027, 9.72, 0.04, 0.044, 19.73, mullion, 1);
    for (let j = 0; j <= 12; j++) {
      const z = j * 1.62;
      f.box(0, 0.029, z, 2 * half, 0.051, j % 2 ? 0.036 : 0.061, mullion, 1);
      if (j < 1 || j > 10 || j % 3 !== 1) continue;
      const u = ((j === 4 || j === 7) ? 0.5 : -0.5) * width;
      const a = u - width * 0.47, b = u + width * 0.47;
      const lower = v => f.at(v, 0.27, z + 0.07);
      const upper = v => f.at(v, 0.065, z + 1.53);
      m.add([lower(a), lower(b), upper(b), upper(a)], [0x58898b, 7], 2);
      m.beam(lower(a), lower(b), 0.059, 0.058, mullion, 2);
      for (const edge of [a, b]) m.beam(lower(edge), upper(edge), 0.057, 0.047, mullion, 2);
    }
  }
}

export function buildResidences(add, items) {
  // 只生成两份楼梯窗，复用现有实例批次。外墙的碰撞仍由原玻璃体提供。
  const towers = [[], []];
  for (const spec of items) {
    const match = stepped.exec(spec.name);
    if (match) towers[Number(match[1]) % 2].push(...spec.t);
  }
  towers.forEach((rows, direction) => {
    if (!rows.length) return;
    const m = new BuildingMesh('六层公寓 · 西侧楼梯间分格 ' + direction);
    glassTower(m, direction ? -7.27 : 7.27);
    m.submit(add, rows);
  });
}
