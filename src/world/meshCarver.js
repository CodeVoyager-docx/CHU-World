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

/**
 * Sutherland-Hodgman 裁剪多边形至半空间：
 * keepLess=true 保留 coord <= plane；keepLess=false 保留 coord >= plane。
 */
function clipPolyHalfSpace(poly, axisKey, plane, keepLess) {
  if (!poly.length) return [];
  const out = [];
  const inside = v => (keepLess ? v[axisKey] <= plane + 1e-6 : v[axisKey] >= plane - 1e-6);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const inA = inside(a);
    const inB = inside(b);
    if (inA && inB) {
      out.push(b);
    } else if (inA && !inB) {
      const denom = b[axisKey] - a[axisKey];
      const t = Math.abs(denom) > 1e-9 ? (plane - a[axisKey]) / denom : 0;
      out.push(lerpVert(a, b, t));
    } else if (!inA && inB) {
      const denom = b[axisKey] - a[axisKey];
      const t = Math.abs(denom) > 1e-9 ? (plane - a[axisKey]) / denom : 0;
      out.push(lerpVert(a, b, t));
      out.push(b);
    }
  }
  return out;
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
  if (poly.length < 3) return 0;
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
  let addedTris = 0;
  for (let i = 1; i + 1 < indices.length; i++) {
    const a = indices[0], b = indices[i], c = indices[i + 1];
    if (a === b || b === c || a === c) continue;
    outInd.push(a, b, c);
    addedTris++;
  }
  return addedTris;
}

function buildTriInfo(va, vb, vc) {
  const minX = Math.min(va.wx, vb.wx, vc.wx);
  const maxX = Math.max(va.wx, vb.wx, vc.wx);
  const minY = Math.min(va.wy, vb.wy, vc.wy);
  const maxY = Math.max(va.wy, vb.wy, vc.wy);
  const minZ = Math.min(va.wz, vb.wz, vc.wz);
  const maxZ = Math.max(va.wz, vb.wz, vc.wz);
  const abx = vb.wx - va.wx, aby = vb.wy - va.wy, abz = vb.wz - va.wz;
  const acx = vc.wx - va.wx, acy = vc.wy - va.wy, acz = vc.wz - va.wz;
  const nx = aby * acz - abz * acy;
  const ny = abz * acx - abx * acz;
  const nz = abx * acy - aby * acx;
  const area2 = Math.hypot(nx, ny, nz);
  return {
    va, vb, vc,
    minX, maxX, minY, maxY, minZ, maxZ,
    mx: (va.wx + vb.wx + vc.wx) / 3,
    my: (va.wy + vb.wy + vc.wy) / 3,
    mz: (va.wz + vb.wz + vc.wz) / 3,
    nzNorm: area2 > 1e-8 ? nz / area2 : 0,
    area: area2 * 0.5,
  };
}

/**
 * 按指定世界坐标轴（'x'|'y'|'z'）区间 [cutMin, cutMax] 对满足 predicate 的三角面执行 LOD 原位精准裁剪：
 * - 完全落在区间内的目标三角面被剔除
 * - 跨越区间边界的目标长三角面被切分为 <= cutMin 与 >= cutMax 两半，原位保留在所属 LOD tier 中
 */
export function sliceMeshByAxisInterval(spec, xyz, colors, ind, { axis = 'y', cutMin, cutMax, predicate }) {
  if (!spec || !xyz?.length || !ind?.length || typeof predicate !== 'function') {
    return { xyz, colors, ind, cuts: spec?.cuts ?? [ind?.length ?? 0], removed: 0, split: 0, modified: false };
  }
  const axisKey = axis === 'x' ? 'wx' : axis === 'z' ? 'wz' : 'wy';
  const tr = getSpecWorldTransform(spec);
  const rawCuts = Array.isArray(spec.cuts) && spec.cuts.length ? spec.cuts : [ind.length];
  const baseVertCount = xyz.length / 3;
  const extraXyz = [];
  const extraColors = [];
  const outInd = [];
  const newCuts = new Array(rawCuts.length);

  let removed = 0;
  let split = 0;
  let start = 0;

  for (let tier = 0; tier < rawCuts.length; tier++) {
    const end = Math.min(ind.length, rawCuts[tier] ?? ind.length);
    for (let i = start; i + 2 < end; i += 3) {
      const i0 = ind[i], i1 = ind[i + 1], i2 = ind[i + 2];
      if (i0 === i1 || i1 === i2 || i0 === i2) continue;
      const va = makeVertRecord(xyz, colors, tr, i0);
      const vb = makeVertRecord(xyz, colors, tr, i1);
      const vc = makeVertRecord(xyz, colors, tr, i2);
      const info = buildTriInfo(va, vb, vc);

      if (!predicate(info)) {
        outInd.push(i0, i1, i2);
        continue;
      }

      const cMin = Math.min(va[axisKey], vb[axisKey], vc[axisKey]);
      const cMax = Math.max(va[axisKey], vb[axisKey], vc[axisKey]);

      // 不相交则保留原三角面
      if (cMax <= cutMin + 1e-5 || cMin >= cutMax - 1e-5) {
        outInd.push(i0, i1, i2);
        continue;
      }

      // 完全落在切除区间内 -> 删除
      if (cMin >= cutMin - 1e-5 && cMax <= cutMax + 1e-5) {
        removed++;
        continue;
      }

      // 跨越边界 -> Sutherland-Hodgman 切分并原位保留区间外两段
      const triPoly = [va, vb, vc];
      const lower = clipPolyHalfSpace(triPoly, axisKey, cutMin, true);
      const upper = clipPolyHalfSpace(triPoly, axisKey, cutMax, false);
      const addedLo = appendPolyFan(lower, extraXyz, extraColors, baseVertCount, outInd);
      const addedHi = appendPolyFan(upper, extraXyz, extraColors, baseVertCount, outInd);
      if (addedLo + addedHi > 0) split++;
      else removed++;
    }
    newCuts[tier] = outInd.length;
    start = end;
  }

  if (removed === 0 && split === 0) {
    return { xyz, colors, ind, cuts: rawCuts, removed: 0, split: 0, modified: false };
  }
  const built = buildResultBuffers(xyz, colors, extraXyz, extraColors, outInd, newCuts);
  return { ...built, removed, split, modified: true };
}

/**
 * 在整片大型水平楼板中做精确 2D 矩形布尔差集开洞（保留开洞矩形四周的 4 个非重叠外带），
 * 100% 原位保真 6 级 LOD cuts 与离散材质字节 paint[3]。
 */
export function carveRectHoleInSlab(spec, xyz, colors, ind, { minX, maxX, minY, maxY, minZ = -Infinity, maxZ = Infinity, predicate = null }) {
  if (!spec || !xyz?.length || !ind?.length) {
    return { xyz, colors, ind, cuts: spec?.cuts ?? [ind?.length ?? 0], removed: 0, split: 0, modified: false };
  }
  const tr = getSpecWorldTransform(spec);
  const rawCuts = Array.isArray(spec.cuts) && spec.cuts.length ? spec.cuts : [ind.length];
  const baseVertCount = xyz.length / 3;
  const extraXyz = [];
  const extraColors = [];
  const outInd = [];
  const newCuts = new Array(rawCuts.length);

  let removed = 0;
  let split = 0;
  let start = 0;

  for (let tier = 0; tier < rawCuts.length; tier++) {
    const end = Math.min(ind.length, rawCuts[tier] ?? ind.length);
    for (let i = start; i + 2 < end; i += 3) {
      const i0 = ind[i], i1 = ind[i + 1], i2 = ind[i + 2];
      if (i0 === i1 || i1 === i2 || i0 === i2) continue;
      const va = makeVertRecord(xyz, colors, tr, i0);
      const vb = makeVertRecord(xyz, colors, tr, i1);
      const vc = makeVertRecord(xyz, colors, tr, i2);
      const info = buildTriInfo(va, vb, vc);

      const overlapsZ = info.maxZ >= minZ && info.minZ <= maxZ;
      const overlapsXY = info.maxX > minX + 1e-5 && info.minX < maxX - 1e-5 && info.maxY > minY + 1e-5 && info.minY < maxY - 1e-5;
      if (!overlapsZ || !overlapsXY || (predicate && !predicate(info))) {
        outInd.push(i0, i1, i2);
        continue;
      }

      // 完全落在洞口内 -> 删除
      if (info.minX >= minX - 1e-5 && info.maxX <= maxX + 1e-5 && info.minY >= minY - 1e-5 && info.maxY <= maxY + 1e-5) {
        removed++;
        continue;
      }

      // 精确 2D 矩形差集：拆为 4 块互不重叠的外带（左、右、中下、中上）
      const triPoly = [va, vb, vc];
      const leftStrip = clipPolyHalfSpace(triPoly, 'wx', minX, true);
      const rightStrip = clipPolyHalfSpace(triPoly, 'wx', maxX, false);
      let midBand = clipPolyHalfSpace(triPoly, 'wx', minX, false);
      midBand = clipPolyHalfSpace(midBand, 'wx', maxX, true);
      const botStrip = clipPolyHalfSpace(midBand, 'wy', minY, true);
      const topStrip = clipPolyHalfSpace(midBand, 'wy', maxY, false);

      let added = 0;
      added += appendPolyFan(leftStrip, extraXyz, extraColors, baseVertCount, outInd);
      added += appendPolyFan(rightStrip, extraXyz, extraColors, baseVertCount, outInd);
      added += appendPolyFan(botStrip, extraXyz, extraColors, baseVertCount, outInd);
      added += appendPolyFan(topStrip, extraXyz, extraColors, baseVertCount, outInd);
      if (added > 0) split++;
      else removed++;
    }
    newCuts[tier] = outInd.length;
    start = end;
  }

  if (removed === 0 && split === 0) {
    return { xyz, colors, ind, cuts: rawCuts, removed: 0, split: 0, modified: false };
  }
  const built = buildResultBuffers(xyz, colors, extraXyz, extraColors, outInd, newCuts);
  return { ...built, removed, split, modified: true };
}

/**
 * 在垂直外墙（沿 Y≈const 的 X-Z 平面）中做精确 2D 矩形布尔差集开洞（切穿通高立柱/窗框，保留上下左右墙体），
 * 100% 原位保真 6 级 LOD cuts 与离散材质字节 paint[3]。
 */
export function carveRectHoleInWallXZ(spec, xyz, colors, ind, { minX, maxX, minY, maxY, minZ, maxZ, predicate = null }) {
  if (!spec || !xyz?.length || !ind?.length) {
    return { xyz, colors, ind, cuts: spec?.cuts ?? [ind?.length ?? 0], removed: 0, split: 0, modified: false };
  }
  const tr = getSpecWorldTransform(spec);
  const rawCuts = Array.isArray(spec.cuts) && spec.cuts.length ? spec.cuts : [ind.length];
  const baseVertCount = xyz.length / 3;
  const extraXyz = [];
  const extraColors = [];
  const outInd = [];
  const newCuts = new Array(rawCuts.length);

  let removed = 0;
  let split = 0;
  let start = 0;

  for (let tier = 0; tier < rawCuts.length; tier++) {
    const end = Math.min(ind.length, rawCuts[tier] ?? ind.length);
    for (let i = start; i + 2 < end; i += 3) {
      const i0 = ind[i], i1 = ind[i + 1], i2 = ind[i + 2];
      if (i0 === i1 || i1 === i2 || i0 === i2) continue;
      const va = makeVertRecord(xyz, colors, tr, i0);
      const vb = makeVertRecord(xyz, colors, tr, i1);
      const vc = makeVertRecord(xyz, colors, tr, i2);
      const info = buildTriInfo(va, vb, vc);

      const overlapsY = info.maxY >= minY && info.minY <= maxY;
      const overlapsXZ = info.maxX > minX + 1e-5 && info.minX < maxX - 1e-5 && info.maxZ > minZ + 1e-5 && info.minZ < maxZ - 1e-5;
      if (!overlapsY || !overlapsXZ || (predicate && !predicate(info))) {
        outInd.push(i0, i1, i2);
        continue;
      }

      if (info.minX >= minX - 1e-5 && info.maxX <= maxX + 1e-5 && info.minZ >= minZ - 1e-5 && info.maxZ <= maxZ + 1e-5) {
        removed++;
        continue;
      }

      const triPoly = [va, vb, vc];
      const leftStrip = clipPolyHalfSpace(triPoly, 'wx', minX, true);
      const rightStrip = clipPolyHalfSpace(triPoly, 'wx', maxX, false);
      let midBand = clipPolyHalfSpace(triPoly, 'wx', minX, false);
      midBand = clipPolyHalfSpace(midBand, 'wx', maxX, true);
      const botStrip = clipPolyHalfSpace(midBand, 'wz', minZ, true);
      const topStrip = clipPolyHalfSpace(midBand, 'wz', maxZ, false);

      let added = 0;
      added += appendPolyFan(leftStrip, extraXyz, extraColors, baseVertCount, outInd);
      added += appendPolyFan(rightStrip, extraXyz, extraColors, baseVertCount, outInd);
      added += appendPolyFan(botStrip, extraXyz, extraColors, baseVertCount, outInd);
      added += appendPolyFan(topStrip, extraXyz, extraColors, baseVertCount, outInd);
      if (added > 0) split++;
      else removed++;
    }
    newCuts[tier] = outInd.length;
    start = end;
  }

  if (removed === 0 && split === 0) {
    return { xyz, colors, ind, cuts: rawCuts, removed: 0, split: 0, modified: false };
  }
  const built = buildResultBuffers(xyz, colors, extraXyz, extraColors, outInd, newCuts);
  return { ...built, removed, split, modified: true };
}

/**
 * 按世界 2D 半平面（nx * wx + ny * wy >= d）裁剪网格，仅保留内侧（>= d）几何，
 * 原位保留全部 6 级 LOD cuts，且离散材质字节 paint[3] 严禁线性插值。
 */
export function clipMeshByHalfPlane(spec, xyz, colors, ind, {
  nx,
  ny,
  d,
  predicate = null,
} = {}) {
  if (!xyz || !ind || !ind.length || !Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(d)) {
    return { xyz, colors, ind, cuts: spec?.cuts ?? [ind?.length ?? 0], removed: 0, split: 0, modified: false };
  }
  const tr = getSpecWorldTransform(spec);
  const srcCuts = Array.isArray(spec?.cuts) && spec.cuts.length ? spec.cuts : [ind.length];
  const outIndArr = [];
  const newCuts = new Array(srcCuts.length).fill(0);
  const extraXyz = [];
  const extraColors = [];
  const baseVertCount = xyz.length / 3;
  let removed = 0;
  let split = 0;
  let prevCut = 0;
  const EPS = 1e-5;

  const clipHalfPlanePoly = (poly) => {
    if (!poly.length) return [];
    const out = [];
    const dist = v => nx * v.wx + ny * v.wy - d;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const da = dist(a);
      const db = dist(b);
      const inA = da >= -EPS;
      const inB = db >= -EPS;
      if (inA && inB) {
        out.push(b);
      } else if (inA && !inB) {
        const denom = da - db;
        const t = Math.abs(denom) > 1e-9 ? da / denom : 0;
        out.push(lerpVert(a, b, t));
      } else if (!inA && inB) {
        const denom = da - db;
        const t = Math.abs(denom) > 1e-9 ? da / denom : 0;
        out.push(lerpVert(a, b, t));
        out.push(b);
      }
    }
    return out;
  };

  for (let tier = 0; tier < srcCuts.length; tier++) {
    const endCut = Math.min(ind.length, Math.max(prevCut, srcCuts[tier]));
    for (let i = prevCut; i + 2 < endCut; i += 3) {
      const ia = ind[i], ib = ind[i + 1], ic = ind[i + 2];
      if (ia === ib || ib === ic || ia === ic) continue;
      const va = makeVertRecord(xyz, colors, tr, ia);
      const vb = makeVertRecord(xyz, colors, tr, ib);
      const vc = makeVertRecord(xyz, colors, tr, ic);

      const da = nx * va.wx + ny * va.wy - d;
      const db = nx * vb.wx + ny * vb.wy - d;
      const dc = nx * vc.wx + ny * vc.wy - d;

      if (da >= -EPS && db >= -EPS && dc >= -EPS) {
        outIndArr.push(ia, ib, ic);
        continue;
      }

      if (predicate) {
        const minX = Math.min(va.wx, vb.wx, vc.wx);
        const maxX = Math.max(va.wx, vb.wx, vc.wx);
        const minY = Math.min(va.wy, vb.wy, vc.wy);
        const maxY = Math.max(va.wy, vb.wy, vc.wy);
        const minZ = Math.min(va.wz, vb.wz, vc.wz);
        const maxZ = Math.max(va.wz, vb.wz, vc.wz);
        const info = {
          minX, maxX, minY, maxY, minZ, maxZ,
          mx: (va.wx + vb.wx + vc.wx) / 3,
          my: (va.wy + vb.wy + vc.wy) / 3,
          mz: (va.wz + vb.wz + vc.wz) / 3,
          r: va.r, g: va.g, b: va.b, m: va.m,
        };
        if (!predicate(info)) {
          outIndArr.push(ia, ib, ic);
          continue;
        }
      }

      if (da <= EPS && db <= EPS && dc <= EPS) {
        removed++;
        continue;
      }

      const clipped = clipHalfPlanePoly([va, vb, vc]);
      if (clipped.length < 3) {
        removed++;
      } else {
        split++;
        appendPolyFan(clipped, extraXyz, extraColors, baseVertCount, outIndArr);
      }
    }
    newCuts[tier] = outIndArr.length;
    prevCut = endCut;
  }

  if (removed === 0 && split === 0) {
    return { xyz, colors, ind, cuts: srcCuts, removed: 0, split: 0, modified: false };
  }
  const built = buildResultBuffers(xyz, colors, extraXyz, extraColors, outIndArr, newCuts);
  return { ...built, removed, split, modified: true };
}
