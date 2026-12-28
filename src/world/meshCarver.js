/**
 * CHU-World 内存级 LOD 保真网格裁剪引擎（零修改 public/assets/ 只读资产）：
 * 1) sliceMeshByAxisInterval：按世界 X/Y/Z 轴区间对跨界长三角面做 Sutherland-Hodgman 平面裁剪，
 *    原位写回所属 LOD tier 保持 6 级 cuts 单调保真；新增交点线性插值坐标与 RGB，
 *    离散材质字节 paint[3] 严禁插值（严格继承原边顶点材质码）！
 * 2) carveRectHoleInSlab：对整片大型水平楼板（如 50.8m×34.4m 天行健 2F 楼板）做精确 2D 矩形布尔差集开洞，
 *    保留楼梯井四周全部楼板与 6 级 LOD cuts，绝不整面挖空。
 */

function getSpecWorldTransform(spec) {
  const c = spec?.c ?? [0, 0, 0];
  const t0 = spec?.t?.[0] ?? [0, 0, 0, 0, 1, 1, 1];
  const ang = Number(t0[3]) || 0;
  const cs = Math.cos(ang);
  const sn = Math.sin(ang);
  const sx = t0[4] ?? 1;
  const sy = t0[5] ?? 1;
  const sz = t0[6] ?? 1;
  const px = (t0[0] ?? 0) + c[0] * sx * cs - c[1] * sy * sn;
  const py = (t0[1] ?? 0) + c[0] * sx * sn + c[1] * sy * cs;
  const pz = (t0[2] ?? 0) + c[2] * sz;
  return { cs, sn, sx, sy, sz, px, py, pz };
}

function toWorld(tr, lx, ly, lz) {
  return [
    tr.sx * tr.cs * lx - tr.sy * tr.sn * ly + tr.px,
    tr.sx * tr.sn * lx + tr.sy * tr.cs * ly + tr.py,
    tr.sz * lz + tr.pz,
  ];
}

function makeVertRecord(xyz, colors, tr, idx) {
  const lx = xyz[idx * 3];
  const ly = xyz[idx * 3 + 1];
  const lz = xyz[idx * 3 + 2];
  const [wx, wy, wz] = toWorld(tr, lx, ly, lz);
  return {
    origIdx: idx,
    lx, ly, lz,
    wx, wy, wz,
    r: colors ? colors[idx * 4] : 200,
    g: colors ? colors[idx * 4 + 1] : 200,
    b: colors ? colors[idx * 4 + 2] : 200,
    m: colors ? colors[idx * 4 + 3] : 0,
  };
}

function lerpVert(a, b, t) {
  const f = Math.max(0, Math.min(1, t));
  return {
    origIdx: -1,
    lx: a.lx + (b.lx - a.lx) * f,
    ly: a.ly + (b.ly - a.ly) * f,
    lz: a.lz + (b.lz - a.lz) * f,
    wx: a.wx + (b.wx - a.wx) * f,
    wy: a.wy + (b.wy - a.wy) * f,
    wz: a.wz + (b.wz - a.wz) * f,
    r: Math.round(a.r + (b.r - a.r) * f),
    g: Math.round(a.g + (b.g - a.g) * f),
    b: Math.round(a.b + (b.b - a.b) * f),
    // 关键红线：paint 第 4 字节是离散材质 ID，严禁线性插值！
    m: a.m,
  };
}

// 距离跨过边界时先写交点，再写位于保留侧的终点。顶点顺序影响三角扇和材质。
function clipPolygon(poly, inside, intersect) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const keepB = inside(b);
    if (inside(a) !== keepB) out.push(lerpVert(a, b, intersect(a, b)));
    if (keepB) out.push(b);
  }
  return out;
}

function clipPolyHalfSpace(poly, axisKey, plane, keepLess) {
  return clipPolygon(poly,
    v => keepLess ? v[axisKey] <= plane + 1e-6 : v[axisKey] >= plane - 1e-6,
    (a, b) => {
      const delta = b[axisKey] - a[axisKey];
      return Math.abs(delta) > 1e-9 ? (plane - a[axisKey]) / delta : 0;
    });
}

function buildResultBuffers(baseXyz, baseColors, extraXyz, extraColors, outIndArr, newCuts) {
  const baseVertCount = baseXyz.length / 3;
  const extraVertCount = extraXyz.length / 3;
  const totalVerts = baseVertCount + extraVertCount;

  let xyzOut = baseXyz;
  let colOut = baseColors;
  if (extraVertCount > 0) {
    xyzOut = new Float32Array(totalVerts * 3);
    xyzOut.set(baseXyz, 0);
    xyzOut.set(extraXyz, baseXyz.length);
    if (baseColors) {
      colOut = new Uint8Array(totalVerts * 4);
      colOut.set(baseColors, 0);
      colOut.set(extraColors, baseColors.length);
    }
  }
  const IndexArray = totalVerts >= 65535 ? Uint32Array : Uint16Array;
  const indOut = new IndexArray(outIndArr);
  return { xyz: xyzOut, colors: colOut, ind: indOut, cuts: newCuts };
}

function appendPolyFan(poly, extraXyz, extraColors, baseVertCount, outInd) {
  if (poly.length < 3) return;
  const indices = new Array(poly.length);
  for (let i = 0; i < poly.length; i++) {
    const v = poly[i];
    if (v.origIdx >= 0) {
      indices[i] = v.origIdx;
    } else {
      const newIdx = baseVertCount + extraXyz.length / 3;
      extraXyz.push(v.lx, v.ly, v.lz);
      extraColors.push(v.r, v.g, v.b, v.m);
      indices[i] = newIdx;
    }
  }
  for (let i = 1; i + 1 < indices.length; i++) {
    const a = indices[0], b = indices[i], c = indices[i + 1];
    if (a === b || b === c || a === c) continue;
    outInd.push(a, b, c);
  }
}

function triangleBounds(va, vb, vc) {
  const minX = Math.min(va.wx, vb.wx, vc.wx);
  const maxX = Math.max(va.wx, vb.wx, vc.wx);
  const minY = Math.min(va.wy, vb.wy, vc.wy);
  const maxY = Math.max(va.wy, vb.wy, vc.wy);
  const minZ = Math.min(va.wz, vb.wz, vc.wz);
  const maxZ = Math.max(va.wz, vb.wz, vc.wz);
  return {
    minX, maxX, minY, maxY, minZ, maxZ,
    mx: (va.wx + vb.wx + vc.wx) / 3,
    my: (va.wy + vb.wy + vc.wy) / 3,
    mz: (va.wz + vb.wz + vc.wz) / 3,
  };
}

function buildTriInfo(va, vb, vc) {
  const abx = vb.wx - va.wx, aby = vb.wy - va.wy, abz = vb.wz - va.wz;
  const acx = vc.wx - va.wx, acy = vc.wy - va.wy, acz = vc.wz - va.wz;
  const nx = aby * acz - abz * acy;
  const ny = abz * acx - abx * acz;
  const nz = abx * acy - aby * acx;
  const area2 = Math.hypot(nx, ny, nz);
  return {
    va, vb, vc,
    ...triangleBounds(va, vb, vc),
    nzNorm: area2 > 1e-8 ? nz / area2 : 0,
    area: area2 * 0.5,
  };
}

function unchanged(spec, xyz, colors, ind) {
  return { xyz, colors, ind, cuts: spec?.cuts ?? [ind?.length ?? 0], removed: 0, split: 0, modified: false };
}

// 每个三角形返回 null 保留原索引，空数组删除，或返回裁剪后的多边形列表。
function carveMesh(spec, xyz, colors, ind, cutTriangle, monotonicCuts = false) {
  const tr = getSpecWorldTransform(spec);
  const cuts = Array.isArray(spec?.cuts) && spec.cuts.length ? spec.cuts : [ind.length];
  const extraXyz = [];
  const extraColors = [];
  const outInd = [];
  const newCuts = [];
  let removed = 0;
  let split = 0;
  let start = 0;
  for (const cut of cuts) {
    const end = Math.min(ind.length, monotonicCuts ? Math.max(start, cut) : (cut ?? ind.length));
    for (let i = start; i + 2 < end; i += 3) {
      const a = ind[i], b = ind[i + 1], c = ind[i + 2];
      if (a === b || b === c || a === c) continue;
      const parts = cutTriangle(
        makeVertRecord(xyz, colors, tr, a),
        makeVertRecord(xyz, colors, tr, b),
        makeVertRecord(xyz, colors, tr, c),
      );
      if (!parts) {
        outInd.push(a, b, c);
        continue;
      }
      const before = outInd.length;
      for (const part of parts) appendPolyFan(part, extraXyz, extraColors, xyz.length / 3, outInd);
      if (outInd.length > before) split++;
      else removed++;
    }
    newCuts.push(outInd.length);
    start = end;
  }

  if (!removed && !split) return { xyz, colors, ind, cuts, removed, split, modified: false };
  const built = buildResultBuffers(xyz, colors, extraXyz, extraColors, outInd, newCuts);
  return { ...built, removed, split, modified: true };
}

const EPS = 1e-5;

// 按世界坐标轴切除指定区间，保留两侧。
export function sliceMeshByAxisInterval(spec, xyz, colors, ind, { axis = 'y', cutMin, cutMax, predicate }) {
  if (!spec || !xyz?.length || !ind?.length || typeof predicate !== 'function') {
    return unchanged(spec, xyz, colors, ind);
  }
  const key = axis === 'x' ? 'wx' : axis === 'z' ? 'wz' : 'wy';
  return carveMesh(spec, xyz, colors, ind, (a, b, c) => {
    if (!predicate(buildTriInfo(a, b, c))) return null;
    const min = Math.min(a[key], b[key], c[key]);
    const max = Math.max(a[key], b[key], c[key]);
    if (max <= cutMin + EPS || min >= cutMax - EPS) return null;
    if (min >= cutMin - EPS && max <= cutMax + EPS) return [];
    const tri = [a, b, c];
    return [clipPolyHalfSpace(tri, key, cutMin, true), clipPolyHalfSpace(tri, key, cutMax, false)];
  });
}

// 两种洞口都沿 X 切出左右两侧，再沿楼板 Y 或墙面 Z 切中间带，避免重叠。
function carveRect(spec, xyz, colors, ind, { minX, maxX, minY, maxY, minZ, maxZ, predicate }, wall) {
  if (!spec || !xyz?.length || !ind?.length) return unchanged(spec, xyz, colors, ind);
  const key = wall ? 'wz' : 'wy';
  const lo = wall ? minZ : minY;
  const hi = wall ? maxZ : maxY;
  return carveMesh(spec, xyz, colors, ind, (a, b, c) => {
    const info = buildTriInfo(a, b, c);
    const inDepth = wall ? info.maxY >= minY && info.minY <= maxY : info.maxZ >= minZ && info.minZ <= maxZ;
    const min = wall ? info.minZ : info.minY;
    const max = wall ? info.maxZ : info.maxY;
    const overlaps = info.maxX > minX + EPS && info.minX < maxX - EPS && max > lo + EPS && min < hi - EPS;
    if (!inDepth || !overlaps || (predicate && !predicate(info))) return null;
    if (info.minX >= minX - EPS && info.maxX <= maxX + EPS && min >= lo - EPS && max <= hi + EPS) return [];

    const tri = [a, b, c];
    const mid = clipPolyHalfSpace(clipPolyHalfSpace(tri, 'wx', minX, false), 'wx', maxX, true);
    return [
      clipPolyHalfSpace(tri, 'wx', minX, true),
      clipPolyHalfSpace(tri, 'wx', maxX, false),
      clipPolyHalfSpace(mid, key, lo, true),
      clipPolyHalfSpace(mid, key, hi, false),
    ];
  });
}

export function carveRectHoleInSlab(spec, xyz, colors, ind, { minZ = -Infinity, maxZ = Infinity, ...rect }) {
  return carveRect(spec, xyz, colors, ind, { ...rect, minZ, maxZ }, false);
}

export function carveRectHoleInWallXZ(spec, xyz, colors, ind, rect) {
  return carveRect(spec, xyz, colors, ind, rect, true);
}

// 只保留 nx * wx + ny * wy >= d 的部分。斜切时防止异常 LOD 切点回退。
export function clipMeshByHalfPlane(spec, xyz, colors, ind, { nx, ny, d, predicate } = {}) {
  if (!xyz || !ind?.length || ![nx, ny, d].every(Number.isFinite)) return unchanged(spec, xyz, colors, ind);
  const distance = v => nx * v.wx + ny * v.wy - d;
  const inside = v => distance(v) >= -EPS;
  const intersect = (a, b) => {
    const da = distance(a);
    const delta = da - distance(b);
    return Math.abs(delta) > 1e-9 ? da / delta : 0;
  };
  return carveMesh(spec, xyz, colors, ind, (a, b, c) => {
    if (inside(a) && inside(b) && inside(c)) return null;
    if (predicate && !predicate({ ...triangleBounds(a, b, c), r: a.r, g: a.g, b: a.b, m: a.m })) return null;
    if (distance(a) <= EPS && distance(b) <= EPS && distance(c) <= EPS) return [];
    return [clipPolygon([a, b, c], inside, intersect)];
  }, true);
}
