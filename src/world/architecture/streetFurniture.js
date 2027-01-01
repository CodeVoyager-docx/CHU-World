import placements from './streetPlacements.json' with { type: 'json' };
import { alignForecourtTrees } from './layout.js';
import { venueBeds, venueLane } from './streetLayout.js';

// 只读原始实例。选址在已建好碰撞树的真实场景上离线完成，
// 渲染、碰撞与阴影共用一张表，文件分块抵达顺序不影响落点。
// 修改路面或资产后用 npm run test:roads -- --write-placements 复算。
export function loadStreetPlacements(meta) {
  const furniture = new WeakMap(), bikes = new Map();
  if (meta.data?.features?.some(f => f.id === 255698431)) {
    for (const [j, spec] of meta.items.entries()) {
      const changes = placements[spec.name];
      if (!changes) continue;
      if (spec.g === 'bike') {
        for (const [i, x, y, z, angle] of changes) bikes.set(j + ':' + i, { x, y, z, angle });
      } else {
        const t = alignForecourtTrees(spec).t.slice();
        for (const [i, x, y, z] of changes) t[i] = [x, y, z, ...t[i].slice(3)];
        furniture.set(spec, { ...spec, t });
      }
    }
    addVenuePlanting(furniture, meta.items);
  }
  return { furniture, bikes };
}

// 北广场两侧的花池与石墩共用老模型的材质、碰撞和烘焙流程。
function addVenuePlanting(moves, items) {
  const rows = new Map();
  function add(name, x, y, z, angle, scale, height = scale) {
    if (!rows.has(name)) rows.set(name, []);
    rows.get(name).push([x, y, z, angle, scale, scale, height]);
  }
  for (const x of venueBeds) {
    for (let i = 0; i < 2; i++) add('广玉兰 1 · 枝叶', x, -89.1 - i * 8.2, .264, i * 2.4, .42, .37);
    for (let i = 0; i < 12; i++) {
      add('修剪球灌木 · 金叶女贞', x + (i % 2 ? .14 : -.14), -87.69 - i * 1.09, .26, i * 1.66, .78, .5);
    }
    add('石墩', venueLane + Math.sign(x - venueLane) * 1.65, -100.3, .148, 0, 1);
  }
  for (const spec of items) {
    const extra = rows.get(spec.name);
    if (!extra) continue;
    const base = moves.get(spec) ?? spec;
    moves.set(spec, { ...base, t: [...base.t, ...extra] });
  }
}
