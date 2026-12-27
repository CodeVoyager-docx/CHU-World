/**
 * CHU-World v4 程序化校园补强（100% 不修改原始只读 HTML 资产）：
 * 1) 图三：明远湖折廊东西两侧栏杆无损内存开洞 + 6 级浅灰花岗岩踏步台阶与暖木扶手
 * 2) 图四：明远教学楼 A 栋临湖首层「明远创客咖啡」室外店面（招牌/雨棚/外摆桌椅/黑板立牌）与可进入室内咖啡馆
 * 3) 在 10 处硬化广场边缘增补高精度共享单车与电动单车（复用原版模板）
 */
import * as THREE from 'three';
import { buildCampusDisplays } from './campusDisplays.js';
import { COMMUNITY_PLAZA } from './constants.js';
import {
  CORRIDOR_DECK_Z,
  CORRIDOR_STAIR_OPENING_MAX_Y,
  CORRIDOR_STAIR_OPENING_MIN_Y,
} from './mingyuanCorridorCurve.js';
import { carveRectHoleInSlab, carveRectHoleInWallXZ, clipMeshByHalfPlane, sliceMeshByAxisInterval } from './meshCarver.js';

export const MAKER_CAFE_META = Object.freeze({
  id: 'MAKER_CAFE',
  name: '明远创客咖啡',
  group: '商业街',
  category: 'commercial',
  x: -121.5,
  y: -71.8,
  z: 0,
  floors: 1,
  outside: [-121.5, -76.5, 0],
  note: '明远教学楼 A 栋临湖首层 Maker Coffee · 桂花拿铁、创客路演与湖景外摆座椅。',
  polygon: [[[-128.5, -74.6], [-114.5, -74.6], [-114.5, -68.5], [-128.5, -68.5]]],
});

/**
 * Round 7/8 Bugfix (#3)：LOD 保真纯内存精准切开明远湖折廊（MESH[585]）东西两侧台阶入口/出口栏杆：
 * - 100% 原样保留整条折廊原始实体地板、原拐角结构、屋顶瓦片及除台阶口外全部原版栏杆；
 * - 仅对东西栏杆带中跨越/落入台阶口 y ∈ [-79.55, -76.25] 的栏杆三角面执行按 LOD tier 原位平面裁剪
 *   （离散 paint[3] 材质码严禁插值），全 LOD 档位零断层、零地板挖空。
 */
export function carveCorridorStairOpenings(spec, xyz, colorsOrInd, maybeInd = null) {
  const hasColors = maybeInd !== null;
  const colors = hasColors ? colorsOrInd : null;
  const ind = hasColors ? maybeInd : colorsOrInd;
  if (!spec?.name?.includes('折廊')) {
    return hasColors ? { xyz, colors, ind, cuts: spec?.cuts ?? [ind.length], removed: 0, split: 0, modified: false } : ind;
  }

  const res = sliceMeshByAxisInterval(spec, xyz, colors, ind, {
    axis: 'y',
    cutMin: CORRIDOR_STAIR_OPENING_MIN_Y,
    cutMax: CORRIDOR_STAIR_OPENING_MAX_Y,
    predicate: info => {
      // 仅针对栏杆高度段 [0.95, 2.20]，100% 保护原版地板（z <= 0.96）与屋顶（z > 2.20）
      if (info.minZ < 0.95 || info.maxZ > 2.20) return false;
      // 仅针对东西两侧窄栏杆带（绝不误伤横向跨宽地板或横梁）
      const spanX = info.maxX - info.minX;
      if (spanX > 1.25) return false;
      const hitWestRail = info.maxX >= -135.75 && info.minX <= -134.55;
      const hitEastRail = info.maxX >= -132.45 && info.minX <= -131.25;
      return hitWestRail || hitEastRail;
    },
  });
  return hasColors ? res : res.ind;
}

/**
 * Round 7/8 Bugfix (#4)：LOD 保真纯内存打通挡在「明远创客咖啡」门窗后的明远 A 栋（WMA[9]/WMA[13]）1F 竖向外墙：
 * - 严格仅筛竖向墙面（|nz| < 0.70），100% 保护 z=0.29 水平首层地板与 z>3.66 二层以上立面；
 * - 对跨宽 17.2m 长条底墙沿 x=-128.4 / -114.6 原位平面切分，完整保留咖啡馆外侧 WMA 原外墙无破洞。
 */
export function carveMakerCafeWallOpening(spec, xyz, colors, ind) {
  const nm = spec?.name || '';
  if (nm !== 'WMA · 外墙与屋面' && nm !== 'WMA · 1F · 交通与共享空间') {
    return { xyz, colors, ind, cuts: spec?.cuts ?? [ind.length], removed: 0, split: 0, modified: false };
  }
  return sliceMeshByAxisInterval(spec, xyz, colors, ind, {
    axis: 'x',
    cutMin: -128.4,
    cutMax: -114.6,
    predicate: info => {
      if (Math.abs(info.nzNorm) >= 0.70) return false; // 严保水平地板与挑檐
      if (info.maxY < -75.15 || info.minY > -73.15) return false;
      if (info.maxZ < 0.05 || info.minZ > 3.66) return false;
      return info.maxZ <= 3.72; // 严保 2F 以上外立面
    },
  });
}

function makeSignTexture(title, subtitle, opts = {}) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = opts.width ?? 1024;
  c.height = opts.height ?? 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = opts.bg ?? '#241c18';
  ctx.fillRect(0, 0, c.width, c.height);

  // 精致暖金边框
  ctx.strokeStyle = opts.accent ?? '#d7a86b';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, c.width - 28, c.height - 28);

  // 咖啡杯简化图标
  const ix = 112;
  ctx.fillStyle = opts.accent ?? '#e6bb80';
  ctx.fillRect(ix - 28, 92, 56, 56);
  ctx.fillRect(ix + 28, 102, 16, 30);
  ctx.fillStyle = opts.bg ?? '#241c18';
  ctx.fillRect(ix + 28, 110, 8, 14);
  ctx.fillStyle = '#f8e6c8';
  ctx.fillRect(ix - 34, 152, 68, 8);
  // 热气
  ctx.fillRect(ix - 14, 62, 6, 22);
  ctx.fillRect(ix + 6, 56, 6, 28);

  ctx.fillStyle = '#fff8ee';
  ctx.font = '800 88px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 188, 104);

  ctx.fillStyle = opts.accent ?? '#e6bb80';
  ctx.font = '700 32px -apple-system, "PingFang SC", Arial, sans-serif';
  ctx.fillText(subtitle, 192, 178);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMenuBoardTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 384; c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#1d2226';
  ctx.fillRect(0, 0, 384, 512);
  ctx.strokeStyle = '#c89b62';
  ctx.lineWidth = 14;
  ctx.strokeRect(12, 12, 360, 488);
  ctx.fillStyle = '#f6d598';
  ctx.font = '800 38px "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('今日特调', 192, 78);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 28px "PingFang SC", sans-serif';
  const rows = [
    '渭水桂花拿铁  ¥18',
    '明远手冲美式  ¥15',
    '创客海盐焦糖  ¥20',
    '抹茶星冰乐    ¥22',
    '彩虹桥冷萃    ¥19',
    '手工曲奇/可颂 ¥12',
  ];
  rows.forEach((line, i) => ctx.fillText(line, 192, 152 + i * 54));
  ctx.fillStyle = '#a8c6c0';
  ctx.font = '600 22px "PingFang SC", sans-serif';
  ctx.fillText('欢迎进店自习 · 路演 · 聊天', 192, 462);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function degenerateRemoveTriangles(spec, xyz, colors, ind, predicate) {
  const c = spec?.c ?? [0, 0, 0];
  const t0 = spec?.t?.[0] ?? [0, 0, 0, 0, 1, 1, 1];
  const ang = Number(t0[3]) || 0;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const sx = t0[4] ?? 1, sy = t0[5] ?? 1, sz = t0[6] ?? 1;
  const px = (t0[0] ?? 0) + c[0] * sx * cs - c[1] * sy * sn;
  const py = (t0[1] ?? 0) + c[0] * sx * sn + c[1] * sy * cs;
  const pz = (t0[2] ?? 0) + c[2] * sz;

  const out = ind.slice();
  let removed = 0;
  for (let i = 0; i + 2 < out.length; i += 3) {
    const a = out[i], b = out[i + 1], d = out[i + 2];
    if (a === b || b === d || a === d) continue;
    const i0 = a * 3, i1 = b * 3, i2 = d * 3;
    const ax = sx * cs * xyz[i0] - sy * sn * xyz[i0 + 1] + px;
    const ay = sx * sn * xyz[i0] + sy * cs * xyz[i0 + 1] + py;
    const az = sz * xyz[i0 + 2] + pz;
    const bx = sx * cs * xyz[i1] - sy * sn * xyz[i1 + 1] + px;
    const by = sx * sn * xyz[i1] + sy * cs * xyz[i1 + 1] + py;
    const bz = sz * xyz[i1 + 2] + pz;
    const cx = sx * cs * xyz[i2] - sy * sn * xyz[i2 + 1] + px;
    const cy = sx * sn * xyz[i2] + sy * cs * xyz[i2 + 1] + py;
    const cz = sz * xyz[i2 + 2] + pz;
    const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx);
    const minY = Math.min(ay, by, cy), maxY = Math.max(ay, by, cy);
    const minZ = Math.min(az, bz, cz), maxZ = Math.max(az, bz, cz);
    const r = colors ? colors[a * 4] : 0;
    const g = colors ? colors[a * 4 + 1] : 0;
    const bl = colors ? colors[a * 4 + 2] : 0;
    const m = colors ? colors[a * 4 + 3] : 0;
    if (predicate({
      minX, maxX, minY, maxY, minZ, maxZ,
      mx: (ax + bx + cx) / 3, my: (ay + by + cy) / 3, mz: (az + bz + cz) / 3,
      r, g, b: bl, m,
    })) {
      out[i + 1] = a;
      out[i + 2] = a;
      removed++;
    }
  }
  return { xyz, colors, ind: removed ? out : ind, cuts: spec?.cuts ?? [ind.length], removed, split: 0, modified: removed > 0 };
}

/**
 * Round 7/8 Bugfix (#11)：树蕙园（FOOD1）与天行健（FOOD4）结构纯内存精准裁剪：
 * 1) 树蕙园（FOOD1 [211]）：撤销原 x=508 误裁，改为精准拆掉西南侧「树蕙园」直梯顶 2F 围墙/窗台（x∈[475.35,479.85]）
 *    与西邻 3F 入口窗墙（x∈[471.40,475.30]），严格按 spanX<=6.0 & minZ>=4.66/9.00 保护 71.7m 长横梁与金色招牌；
 * 2) 天行健（FOOD4 [412]/[425]/[436]）：跨三网格彻底清除原外部 U 型折跑楼梯、悬挑中间平台、二层外挑楼梯休息区与护栏，
 *    并用 carveRectHoleInSlab 在 2F 楼板西翼（x∈[358.0,364.8], y∈[397.4,408.6]）精准挖出新建室内楼梯井洞口！
 */
export function carveCanteenStructures(spec, xyz, colors, ind) {
  const nm = spec?.name || '';
  const noop = { xyz, colors, ind, cuts: spec?.cuts ?? [ind.length], removed: 0, split: 0, modified: false };

  // 1) 树蕙园立面 [211]：
  //    1a) 删除红圈内原有直顶墙面无过渡的西南直梯（x∈[475.35,479.90], y∈[41.95,50.85], z∈[0.15,5.72]）
  //    1b) 用 carveRectHoleInWallXZ 彻底切穿 2F & 3F 入口大门处的通高灰墙柱、窗台与蓝框玻璃（严保 71.7m 长横梁与 y≈46.6 金色招牌！）
  if (nm === '树蕙园 · 立面') {
    let curSpec = spec;
    let curXyz = xyz;
    let curCol = colors;
    let curInd = ind;
    let totalRemoved = 0;
    let totalSplit = 0;

    // 1a) 删除原西南直梯（踏步/嵌条/斜栏板/扶手，严保 y≈46.6 z>=6.5 金字招牌与主墙）
    const rStair = degenerateRemoveTriangles(curSpec, curXyz, curCol, curInd, info => {
      if (info.minX < 475.30 || info.maxX > 479.92 || info.minY < 41.90 || info.maxY > 50.86 || info.maxZ > 5.75) return false;
      const isStep = info.r === 180 && info.g === 178 && info.b === 167;
      const isTrim = info.r === 110 && info.g === 112 && info.b === 112;
      const isWall = info.r === 184 && info.g === 184 && info.b === 174;
      const isRail = info.r === 191 && info.g === 194 && info.b === 190;
      return isStep || isTrim || isWall || isRail;
    });
    if (rStair.modified) {
      curInd = rStair.ind;
      totalRemoved += rStair.removed;
    }

    // 1b) 精确 X-Z 矩形切穿 2F 入口大门（x∈[475.20, 480.00], y∈[50.15, 51.65], z∈[4.64, 8.20]）
    //     连同 71.7m 通长半高围墙（z=4.63..5.41）精确局部切开，严保 z<=4.63 楼板边梁、西侧外墙与 y≈46.6 金色招牌！
    const r2F = carveRectHoleInWallXZ(curSpec, curXyz, curCol, curInd, {
      minX: 475.20,
      maxX: 480.00,
      minY: 50.15,
      maxY: 51.65,
      minZ: 4.64,
      maxZ: 8.20,
      predicate: info => info.minY >= 50.15 && info.maxY <= 51.65,
    });
    if (r2F.modified) {
      curXyz = r2F.xyz;
      curCol = r2F.colors;
      curInd = r2F.ind;
      curSpec = { ...curSpec, n: curXyz.length / 3, cuts: r2F.cuts };
      totalRemoved += r2F.removed;
      totalSplit += r2F.split;
    }

    // 1c) 精确 X-Z 矩形切穿 3F 入口大门（x∈[472.45, 476.05], y∈[50.15, 51.65], z∈[8.96, 12.65]），完全避开 x=472.08 西外墙角！
    const r3F = carveRectHoleInWallXZ(curSpec, curXyz, curCol, curInd, {
      minX: 472.45,
      maxX: 476.05,
      minY: 50.15,
      maxY: 51.65,
      minZ: 8.96,
      maxZ: 12.65,
      predicate: info => info.minY >= 50.15 && info.maxY <= 51.65,
    });
    if (r3F.modified) {
      curXyz = r3F.xyz;
      curCol = r3F.colors;
      curInd = r3F.ind;
      curSpec = { ...curSpec, n: curXyz.length / 3, cuts: r3F.cuts };
      totalRemoved += r3F.removed;
      totalSplit += r3F.split;
    }

    // 1d) Round 9 Stage 2 (#6)：先将 3D 金色立体字「树蕙园」（rgb(230,187,105), 原 z∈[6.56,8.14]）整体上移 +3.65m
    //     至实心上半部中央（z∈[10.21, 11.79]，居中落在粉线 z=9.20 与顶檐 z=12.81 之间）
    let signShifted = false;
    if (curCol && curXyz) {
      const c0 = curSpec?.c ?? [0, 0, 0];
      const t0 = curSpec?.t?.[0] ?? [0, 0, 0, 0, 1, 1, 1];
      const ang = Number(t0[3]) || 0;
      const cs = Math.cos(ang), sn = Math.sin(ang);
      const sx = t0[4] ?? 1, sy = t0[5] ?? 1, sz = t0[6] ?? 1;
      const px = (t0[0] ?? 0) + c0[0] * sx * cs - c0[1] * sy * sn;
      const py = (t0[1] ?? 0) + c0[0] * sx * sn + c0[1] * sy * cs;
      const pz = (t0[2] ?? 0) + c0[2] * sz;
      const vertCount = Math.floor(curXyz.length / 3);
      const goldMask = new Uint8Array(vertCount);
      let goldHits = 0;
      for (let i = 0; i + 2 < curInd.length; i += 3) {
        const a = curInd[i], b = curInd[i + 1], d = curInd[i + 2];
        if (a === b || b === d || a === d) continue;
        if (curCol[a * 4] !== 230 || curCol[a * 4 + 1] !== 187 || curCol[a * 4 + 2] !== 105) continue;
        const wx = sx * cs * curXyz[a * 3] - sy * sn * curXyz[a * 3 + 1] + px;
        const wy = sx * sn * curXyz[a * 3] + sy * cs * curXyz[a * 3 + 1] + py;
        const wz = sz * curXyz[a * 3 + 2] + pz;
        if (wx >= 474.5 && wx <= 480.5 && wy >= 46.4 && wy <= 46.8 && wz >= 6.2 && wz <= 8.5) {
          if (!goldMask[a]) { goldMask[a] = 1; goldHits++; }
          if (!goldMask[b]) { goldMask[b] = 1; goldHits++; }
          if (!goldMask[d]) { goldMask[d] = 1; goldHits++; }
        }
      }
      if (goldHits > 0) {
        const nextXyz = curXyz.slice();
        const dzLocal = 3.65 / (Math.abs(sz) > 1e-6 ? sz : 1);
        for (let v = 0; v < vertCount; v++) {
          if (goldMask[v]) nextXyz[v * 3 + 2] += dzLocal;
        }
        curXyz = nextXyz;
        signShifted = true;
      }
    }

    // 1e) Round 9 Stage 2 (#6)：仅精准切除图3红框内的中段悬吊矮墙与浅棕槽条（x∈[473.64, 481.60], z∈[5.50, 9.20]），
    //     100% 保留左右两侧原始实心立柱（x∈[472.09,473.63] 与 x∈[481.61,483.53]）自地面直通上半部承托不悬空，
    //     2F 平台至粉线 z=9.20 净高达 4.57m，彻底根治上楼梯卡头！
    const rFascia = carveRectHoleInWallXZ(curSpec, curXyz, curCol, curInd, {
      minX: 473.64,
      maxX: 481.60,
      minY: 46.50,
      maxY: 47.46,
      minZ: 5.50,
      maxZ: 9.20,
      predicate: info => info.minY >= 46.50 && info.maxY <= 47.46 && info.maxZ <= 9.24,
    });
    if (rFascia.modified) {
      curXyz = rFascia.xyz;
      curCol = rFascia.colors;
      curInd = rFascia.ind;
      curSpec = { ...curSpec, n: curXyz.length / 3, cuts: rFascia.cuts };
      totalRemoved += rFascia.removed;
      totalSplit += rFascia.split;
    }

    return {
      xyz: curXyz,
      colors: curCol,
      ind: curInd,
      cuts: curSpec.cuts ?? [curInd.length],
      removed: totalRemoved,
      split: totalSplit,
      modified: totalRemoved > 0 || totalSplit > 0 || signShifted,
    };
  }

  // 1f) Round 9 Stage 2 (#5)：删除挡在树蕙园西南外部楼梯口（x∈[475.5,482.2], y∈[38.0,42.0]）的树池、环凳与绿篱 [1076]
  if (nm === '树蕙园 · 林下环凳、树池与绿篱') {
    return degenerateRemoveTriangles(spec, xyz, colors, ind, info =>
      info.mx >= 475.50 && info.mx <= 482.20 && info.my >= 38.00 && info.my <= 42.00
    );
  }

  // 1d) 彻底拆除树蕙园内部西侧老楼梯、楼梯井护栏与指示牌（[259] 1F / [283] 2F / [300] 3F），西侧仅保留外部楼梯！
  if (nm === '树蕙园 · 1F 一餐厅 · 自选餐' || nm === '树蕙园 · 2F 二层 · 中炒部' || nm === '树蕙园 · 3F 三层 · 民族餐厅') {
    return degenerateRemoveTriangles(spec, xyz, colors, ind, info => {
      if (info.minX < 474.60 || info.maxX > 478.60 || info.minY < 51.85 || info.maxY > 58.92) return false;
      const isStairConcrete = info.r === 180 && info.g === 178 && info.b === 167;
      const isRail = info.r === 123 && info.g === 131 && info.b === 133;
      const isBaluster = info.r === 104 && info.g === 113 && info.b === 118;
      const isSignBoard = info.r === 59 && info.g === 105 && info.b === 106;
      const isSignText = info.r === 247 && info.g === 243 && info.b === 235;
      return isStairConcrete || isRail || isBaluster || isSignBoard || isSignText;
    });
  }

  // 2) 天行健 1F [425]：彻底删除原外部 U 型折跑楼梯踏步、中间悬挑平台、金属扶手/立柱及悬浮楼梯指示牌，
  //    并沿南立面斜线（0.462189*x + 0.886766*y >= 534.80）对 z>=4.20 的二楼挑空外露顶灯与灰格栅龙骨执行半平面精准裁剪（#7）
  if (nm === '天行健餐厅 · 1F 一层 · 长安夜市') {
    const rStair = degenerateRemoveTriangles(spec, xyz, colors, ind, info => {
      if (info.minX < 384.0 || info.maxX > 388.15 || info.minY < 392.20 || info.maxY > 399.50) return false;
      const isStairConcrete = info.r === 180 && info.g === 178 && info.b === 167;
      const isStairRail = info.r === 123 && info.g === 131 && info.b === 133;
      const isStairBaluster = info.r === 104 && info.g === 113 && info.b === 118;
      const isStairSign = (info.r === 59 && info.g === 105 && info.b === 106)
        || (info.r === 247 && info.g === 243 && info.b === 235);
      return isStairConcrete || isStairRail || isStairBaluster || isStairSign;
    });
    const curSpec = rStair.modified ? { ...spec, cuts: rStair.cuts } : spec;
    const rCeil = clipMeshByHalfPlane(curSpec, rStair.xyz, rStair.colors, rStair.ind, {
      nx: 0.462189,
      ny: 0.886766,
      d: 534.80,
      predicate: info => info.minZ >= 4.20,
    });
    return {
      xyz: rCeil.xyz,
      colors: rCeil.colors,
      ind: rCeil.ind,
      cuts: rCeil.cuts,
      removed: rStair.removed + rCeil.removed,
      split: rCeil.split,
      modified: rStair.modified || rCeil.modified,
    };
  }

  // 3) 天行健 2F [436]：沿真实西南主玻璃立面斜线 A(356.78, 417.20) -> B(407.47, 390.78) 精确半平面裁剪，
  //    彻底拆除二楼伸出建筑外部的全部悬挑平台板、黑色嵌条、外梯护栏、悬浮楼梯牌与外露顶灯，100% 保留二楼室内全部楼板与档口！
  if (nm === '天行健餐厅 · 2F 二层 · 风味餐厅') {
    return clipMeshByHalfPlane(spec, xyz, colors, ind, {
      nx: 0.462189,
      ny: 0.886766,
      d: 534.80,
    });
  }

  // 4) 天行健立面 [412]：清理外梯区残留挑台边框/护栏 + 二楼棕檐外侧残留的 72 片悬空圆形顶灯（rgb(232,230,223), z≈5.01, #7）
  if (nm === '天行健餐厅 · 立面') {
    return degenerateRemoveTriangles(spec, xyz, colors, ind, info => {
      // 清除二楼棕檐外侧（d < 534.78）残留悬空圆形小顶灯
      if (info.r === 232 && info.g === 230 && info.b === 223 && info.minZ >= 4.95 && info.maxZ <= 5.08) {
        if (0.462189 * info.mx + 0.886766 * info.my < 534.78) return true;
      }
      if (info.maxX - info.minX > 8.5) return false; // 保护建筑通长门头梁
      if (info.minX < 380.85 || info.maxX > 388.10) return false;
      if (info.minY < 390.30 || info.maxY > 397.80) return false;
      return info.minZ >= 0.10 && info.maxZ <= 6.35;
    });
  }

  return noop;
}

export const carveCanteen2FEntrances = carveCanteenStructures;

/**
 * Round 7/8 Bugfix (#11)：天行健室内西侧 U 型楼梯 + 树蕙园西南 1F–2F–2.5F–3F 外部楼梯的同源 BVH 三角面。
 */
export function buildCanteen2FBvhTriangles() {
  const floorList = [];
  const wallList = [];
  const pushFloorRect = (x0, y0, x1, y1, z) => {
    floorList.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z);
  };
  const pushSlopeQuad = (a, b, c, d) => {
    floorList.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  const pushWallSeg = (x0, y0, x1, y1, z0, z1) => {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const px = -(y1 - y0) / len * 0.08;
    const py = (x1 - x0) / len * 0.08;
    wallList.push(
      x0 + px, y0 + py, z0, x1 + px, y1 + py, z0, x1 + px, y1 + py, z1,
      x0 + px, y0 + py, z0, x1 + px, y1 + py, z1, x0 + px, y0 + py, z1,
      x1 - px, y1 - py, z0, x0 - px, y0 - py, z0, x0 - px, y0 - py, z1,
      x1 - px, y1 - py, z0, x0 - px, y0 - py, z1, x1 - px, y1 - py, z1,
    );
  };

  // === 树蕙园（FOOD1）西南侧 1F -> 1.5F 休息平台 -> 2F 大过渡平台 -> 2.5F 休息平台 -> 3F 过渡平台 ===
  // （天行健 FOOD4 外部西侧楼梯与外部 2F 平台已全部彻底拆除）
  // 1F -> 1.5F 休息平台（x∈[475.5, 479.8], y: 39.2 (0.14) -> 42.6 (2.38)）
  pushSlopeQuad([475.5, 39.2, 0.14], [479.8, 39.2, 0.14], [479.8, 42.6, 2.38], [475.5, 42.6, 2.38]);
  // 1.5F 中间过渡休息平台（x∈[475.5, 479.8], y∈[42.6, 44.0], z=2.38）
  pushFloorRect(475.5, 42.6, 479.8, 44.0, 2.38);
  // 1.5F -> 2F 过渡平台（x∈[475.5, 479.8], y: 44.0 (2.38) -> 47.2 (4.63)）
  pushSlopeQuad([475.5, 44.0, 2.38], [479.8, 44.0, 2.38], [479.8, 47.2, 4.63], [475.5, 47.2, 4.63]);
  // 2F 宽敞平齐一体过渡平台（含原图3红圈处完全铺平为平台，x∈[467.2, 480.0], y∈[47.2, 51.35], z=4.63，无任何栏杆横切！）
  pushFloorRect(467.2, 47.2, 480.0, 51.35, 4.63);
  // 2F -> 2.5F 休息平台（西侧净空区 x∈[469.55, 471.60], y: 47.2 (4.63) -> 43.2 (6.79)）
  pushSlopeQuad([469.55, 47.2, 4.63], [471.60, 47.2, 4.63], [471.60, 43.2, 6.79], [469.55, 43.2, 6.79]);
  // 2.5F 外部平台休息区（x∈[467.2, 471.6], y∈[40.6, 43.25], z=6.79）
  pushFloorRect(467.2, 40.6, 471.6, 43.25, 6.79);
  // 2.5F -> 3F（x∈[467.20, 469.25], y: 43.2 (6.79) -> 47.2 (8.95)）
  pushSlopeQuad([467.20, 43.2, 6.79], [469.25, 43.2, 6.79], [469.25, 47.2, 8.95], [467.20, 47.2, 8.95]);
  // 3F 宽敞门厅过渡平台（x∈[467.2, 476.2], y∈[47.2, 51.35], z=8.95，与 3F 入口大门洞完全对齐且避开西外墙角）
  pushFloorRect(467.2, 47.2, 476.2, 51.35, 8.95);
  // 树蕙园室内西侧拆除老楼梯后，填平 2F (z=4.63) 与 3F (z=8.95) 楼梯井洞口（x∈[474.5, 478.7], y∈[51.7, 59.0]）
  pushFloorRect(474.5, 51.7, 478.7, 59.0, 4.63);
  pushFloorRect(474.5, 51.7, 478.7, 59.0, 8.95);

  // 1F->2F->2.5F->3F 仅外缘安全护栏碰撞墙（所有平台转折面完全敞通零拦阻！）
  pushWallSeg(475.5, 39.2, 475.5, 47.2, 0.14, 5.75);
  pushWallSeg(479.8, 39.2, 479.8, 51.2, 0.14, 5.80);
  pushWallSeg(467.2, 47.2, 469.55, 47.2, 4.63, 5.80);
  pushWallSeg(471.6, 47.2, 475.5, 47.2, 4.63, 5.80);
  pushWallSeg(467.2, 47.2, 467.2, 51.2, 4.63, 5.80);
  pushWallSeg(467.2, 40.6, 471.6, 40.6, 6.79, 7.98);
  pushWallSeg(467.2, 40.6, 467.2, 47.2, 6.79, 10.12);
  pushWallSeg(471.6, 40.6, 471.6, 47.2, 4.63, 7.98);
  pushWallSeg(469.4, 43.2, 469.4, 47.2, 4.63, 10.12);
  pushWallSeg(469.25, 47.2, 476.2, 47.2, 8.95, 10.12);
  pushWallSeg(467.2, 47.2, 467.2, 51.2, 8.95, 10.12);
  pushWallSeg(476.2, 47.2, 476.2, 51.2, 8.95, 10.12);

  return {
    floorTriangles: new Float32Array(floorList),
    wallTriangles: new Float32Array(wallList),
  };
}

/** 辅助：构建匹配食堂门厅风格的敞开双扇玻璃大门框与门头标识。 */
function addOpenCanteenDoorFrame(parent, x, y, z, width, title, subtitle, accent = '#f59e0b', mats = {}) {
  const { frameMat, glassMat, handleMat } = mats;
  const d = new THREE.Group();
  d.position.set(x, y, z);
  const hw = width * 0.5;
  const postL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 3.0), frameMat);
  postL.position.set(-hw, 0, 1.5);
  const postR = postL.clone();
  postR.position.x = hw;
  const header = new THREE.Mesh(new THREE.BoxGeometry(width + 0.32, 0.28, 0.28), frameMat);
  header.position.set(0, 0, 2.95);
  d.add(postL, postR, header);

  // 两扇向内（+Y）敞开 ±82° 的玻璃门扇（中央完全畅通无挡）
  const leafW = Math.min(1.05, width * 0.28);
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * (hw - 0.1), 0, 0);
    pivot.rotation.z = side < 0 ? 1.42 : -1.42;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.05, 2.55), glassMat);
    leaf.position.set(-side * leafW * 0.5, 0, 1.28);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(leafW + 0.04, 0.08, 0.10), frameMat);
    rim.position.set(-side * leafW * 0.5, 0, 0.06);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.52), handleMat);
    handle.position.set(-side * (leafW - 0.14), -0.08, 1.18);
    pivot.add(leaf, rim, handle);
    d.add(pivot);
  }

  const tex = makeSignTexture(title, subtitle, { width: 768, height: 192, bg: '#16283e', accent });
  if (tex) {
    const signMat = new THREE.MeshStandardMaterial({
      map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.36, roughness: 0.4,
    });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(Math.min(width + 0.2, 4.4), 0.12, 0.58), [
      frameMat, frameMat, frameMat, signMat, frameMat, frameMat,
    ]);
    sign.position.set(0, -0.22, 3.28);
    d.add(sign);
  }
  parent.add(d);
}

/** 辅助：绘制水平或倾斜三横杆金属安全护栏。 */
function addMetalRailRun(parent, x0, y0, z0, x1, y1, z1, railMat, height = 1.08) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  const horiz = Math.hypot(dx, dy);
  const len = Math.hypot(horiz, dz);
  if (len < 0.15) return;
  const yaw = Math.atan2(dy, dx);
  const pitch = Math.atan2(dz, Math.max(1e-4, horiz));
  const holder = new THREE.Group();
  holder.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
  holder.rotation.z = yaw;

  for (const rz of [0.34, 0.70, height]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(len + 0.04, 0.055, 0.055), railMat);
    bar.position.set(0, 0, rz);
    bar.rotation.y = -pitch;
    holder.add(bar);
  }
  const posts = Math.max(2, Math.round(horiz / 1.15) + 1);
  for (let i = 0; i < posts; i++) {
    const t = posts === 1 ? 0.5 : i / (posts - 1);
    const px = (t - 0.5) * horiz;
    const pz = (t - 0.5) * dz;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, height + 0.04), railMat);
    post.position.set(px, 0, pz + height * 0.5);
    holder.add(post);
  }
  parent.add(holder);
}

// 校园着色器用 instanceMatrix 读取世界坐标。将同材质方块合批，保留昼夜与天气的共享 uniforms。
function batchSurfaceBoxes(parent, renderer, boxes, paint, name) {
  if (!renderer?._surfaceMaterial || !boxes.length) return;
  const geo = new THREE.BoxGeometry();
  const colors = new Uint8Array(geo.attributes.position.count * 4);
  for (let i = 0; i < colors.length; i += 4) colors.set(paint, i);
  geo.setAttribute('paint', new THREE.BufferAttribute(colors, 4));
  const { uniforms, defines, vertexShader, fragmentShader, side } = renderer._surfaceMaterial(colors, 'floor');
  const material = new THREE.ShaderMaterial({
    uniforms, defines, vertexShader, fragmentShader, side,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const batch = new THREE.InstancedMesh(geo, material, boxes.length);
  batch.name = name;
  parent.updateMatrixWorld(true);
  boxes.forEach((box, i) => {
    const { width, height, depth } = box.geometry.parameters;
    batch.setMatrixAt(i, box.matrixWorld.clone().scale(new THREE.Vector3(width, height, depth)));
    box.removeFromParent();
  });
  parent.add(batch);
}

/**
 * Round 7/8 Bugfix (#11.1 & #11.2)：
 * 1) 天行健（FOOD4）室内西侧 U 型双跑楼梯（参考采芹/滋兰风格）+ 原外梯位 2F 玻璃幕墙封口；
 * 2) 树蕙园（FOOD1）西南侧 1F -> 2F 入口 -> 2.5F 休息平台 -> 3F 入口外部折跑楼梯（彻底删除原 x=508 诡异入口）。
 */
function buildCanteen2FEntrances(group, renderer) {
  const g = new THREE.Group();
  g.name = '食堂楼梯与多楼层入口系统';

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd4d0c8, roughness: 0.76, metalness: 0.04 });
  const treadTrimMat = new THREE.MeshStandardMaterial({ color: 0x56606b, roughness: 0.65 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xc2beb6, roughness: 0.82 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b4858, metalness: 0.55, roughness: 0.35 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xb7dcf2, transparent: true, opacity: 0.34, roughness: 0.12, metalness: 0.2, side: THREE.DoubleSide,
  });
  const gunmetalMat = new THREE.MeshStandardMaterial({ color: 0x45505e, metalness: 0.52, roughness: 0.38 });
  const silverRailMat = new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.62, roughness: 0.32 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.85, roughness: 0.2 });
  const woodBenchMat = new THREE.MeshStandardMaterial({ color: 0xb58352, roughness: 0.66 });

  const buildStairFlight = (parent, { xCenter, width, yStart, yEnd, zStart, zEnd, steps, mat, trimMat }) => {
    const dy = yEnd - yStart;
    const dz = zEnd - zStart;
    const stepRun = dy / steps;
    const stepRise = dz / steps;
    for (let i = 0; i < steps; i++) {
      const topZ = zStart + (i + 1) * stepRise;
      const sy = yStart + (i + 0.5) * stepRun;
      const thick = Math.abs(stepRise) + 0.16;
      const tread = new THREE.Mesh(new THREE.BoxGeometry(width, Math.abs(stepRun) + 0.05, thick), mat);
      tread.position.set(xCenter, sy, topZ - thick * 0.5);
      parent.add(tread);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(width - 0.08, 0.045, 0.016), trimMat);
      lip.position.set(xCenter, sy - Math.sign(dy) * (Math.abs(stepRun) * 0.44), topZ + 0.005);
      parent.add(lip);
    }
    const slopeLen = Math.hypot(dy, dz);
    const slopeAng = Math.atan2(dz, dy);
    const carriage = new THREE.Mesh(new THREE.BoxGeometry(width - 0.06, slopeLen + 0.18, 0.22), concreteMat);
    carriage.position.set(xCenter, (yStart + yEnd) * 0.5, (zStart + zEnd) * 0.5 - 0.18);
    carriage.rotation.x = slopeAng;
    parent.add(carriage);
  };

  // （天行健 FOOD4 外部西侧楼梯与南侧悬浮 2F 玻璃墙/平台均已彻底拆除）

  // =========================================================================
  // 树蕙园（FOOD1）西南侧 1F -> 1.5F 休息平台 -> 2F 大过渡平台 -> 2.5F 休息平台 -> 3F 过渡平台
  //    - 原图3红圈处直顶墙面楼梯已彻底删除并铺平为宽敞 2F 过渡平台（x∈[467.2,480.0], y∈[47.2,51.3], z=4.63）
  //    - 每次转折均设宽敞平整平台、无栏杆横切通行；室内西侧原老楼梯已彻底拆除并用匹配地砖板填平 2F/3F 楼梯井
  // =========================================================================
  const f1Grp = new THREE.Group();
  f1Grp.name = '树蕙园 · 西南 1F-2F-3F 外部楼梯与过渡平台';
  const hallFloorMat = new THREE.MeshStandardMaterial({ color: 0xd1ccc0, roughness: 0.78 });

  // 室内西侧拆完老楼梯后，用与食堂同色的实心楼板平整填补 2F & 3F 原楼梯井空洞（x∈[474.55, 478.65], y∈[51.75, 58.95]）
  const f1Patch2F = new THREE.Mesh(new THREE.BoxGeometry(4.15, 7.25, 0.22), hallFloorMat);
  f1Patch2F.position.set(476.6, 55.35, 4.63 - 0.11);
  const f1Patch3F = new THREE.Mesh(new THREE.BoxGeometry(4.15, 7.25, 0.22), hallFloorMat);
  f1Patch3F.position.set(476.6, 55.35, 8.95 - 0.11);
  f1Grp.add(f1Patch2F, f1Patch3F);

  // 1F -> 1.5F 休息平台 -> 2F 一体大过渡平台（每次上升衔接宽敞平台，彻底消除直顶墙面！）
  buildStairFlight(f1Grp, { xCenter: 477.65, width: 4.3, yStart: 39.2, yEnd: 42.6, zStart: 0.14, zEnd: 2.38, steps: 12, mat: stoneMat, trimMat: treadTrimMat });
  const f1Rest15F = new THREE.Mesh(new THREE.BoxGeometry(4.36, 1.46, 0.26), stoneMat);
  f1Rest15F.position.set(477.65, 43.3, 2.38 - 0.13);
  f1Grp.add(f1Rest15F);
  for (const [cx, cy] of [[475.7, 42.8], [479.6, 42.8], [475.7, 43.8], [479.6, 43.8]]) {
    const h = 2.38 + 0.25;
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, h), concreteMat);
    col.position.set(cx, cy, 2.38 - h * 0.5);
    f1Grp.add(col);
  }
  buildStairFlight(f1Grp, { xCenter: 477.65, width: 4.3, yStart: 44.0, yEnd: 47.2, zStart: 2.38, zEnd: 4.63, steps: 12, mat: stoneMat, trimMat: treadTrimMat });

  // 2F 整片平整大过渡平台（完整覆盖原图3红圈处 y∈[47.2, 51.3] 与西侧转向区，12.8m × 4.15m 零高差无缝过渡！）
  const f1Deck2F = new THREE.Mesh(new THREE.BoxGeometry(12.84, 4.15, 0.24), stoneMat);
  f1Deck2F.position.set(473.60, 49.27, 4.63 - 0.12);
  f1Grp.add(f1Deck2F);
  for (const [cx, cy] of [[467.45, 47.45], [471.55, 47.45], [475.55, 47.45], [479.65, 47.45], [467.45, 50.85], [471.55, 50.85]]) {
    const h = 4.63 + 0.25;
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.30, h), concreteMat);
    col.position.set(cx, cy, 4.63 - h * 0.5);
    f1Grp.add(col);
  }

  // 2F -> 2.5F 第一跑（西侧净空区 x∈[469.55, 471.60], 宽 2.05m, 12 级 28.4° 缓坡）
  buildStairFlight(f1Grp, { xCenter: 470.575, width: 2.05, yStart: 47.2, yEnd: 43.2, zStart: 4.63, zEnd: 6.79, steps: 12, mat: stoneMat, trimMat: treadTrimMat });
  // 2.5F 宽敞外部平台休息区（x∈[467.2, 471.6], y∈[40.6, 43.25], z=6.79）
  const f1Rest25F = new THREE.Mesh(new THREE.BoxGeometry(4.44, 2.66, 0.26), stoneMat);
  f1Rest25F.position.set(469.4, 41.92, 6.79 - 0.13);
  f1Grp.add(f1Rest25F);
  for (const [cx, cy] of [[467.45, 40.85], [471.35, 40.85], [467.45, 43.05], [471.35, 43.05]]) {
    const h = 6.79 + 0.25;
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, h), concreteMat);
    col.position.set(cx, cy, 6.79 - h * 0.5);
    f1Grp.add(col);
  }
  const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.46, 0.08), woodBenchMat);
  benchSeat.position.set(469.4, 41.02, 6.79 + 0.44);
  const benchLegL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.42, 0.42), gunmetalMat);
  benchLegL.position.set(468.55, 41.02, 6.79 + 0.21);
  const benchLegR = benchLegL.clone();
  benchLegR.position.x = 470.25;
  f1Grp.add(benchSeat, benchLegL, benchLegR);

  // 2.5F -> 3F 第二跑（x∈[467.20, 469.25], 宽 2.05m, 12 级 28.4° 缓坡折返向北）
  buildStairFlight(f1Grp, { xCenter: 468.225, width: 2.05, yStart: 43.2, yEnd: 47.2, zStart: 6.79, zEnd: 8.95, steps: 12, mat: stoneMat, trimMat: treadTrimMat });
  // 3F 宽敞门厅过渡平台（x∈[467.2, 476.2], y∈[47.2, 51.35], z=8.95，上段承重柱对齐 2F 柱顶）
  const f1Deck3F = new THREE.Mesh(new THREE.BoxGeometry(9.04, 4.15, 0.24), stoneMat);
  f1Deck3F.position.set(471.70, 49.27, 8.95 - 0.12);
  f1Grp.add(f1Deck3F);
  for (const [cx, cy] of [[467.45, 47.45], [471.55, 47.45], [475.95, 47.45]]) {
    const h = 8.95 - 4.63;
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, h), concreteMat);
    col.position.set(cx, cy, 4.63 + h * 0.5);
    f1Grp.add(col);
  }

  // 全段银白金属三横杆安全护栏（仅包覆临空外沿，所有转折平台畅通无任何横切栏杆！）
  addMetalRailRun(f1Grp, 475.52, 39.2, 0.14, 475.52, 42.6, 2.38, silverRailMat);
  addMetalRailRun(f1Grp, 475.52, 42.6, 2.38, 475.52, 44.0, 2.38, silverRailMat);
  addMetalRailRun(f1Grp, 475.52, 44.0, 2.38, 475.52, 47.2, 4.63, silverRailMat);
  addMetalRailRun(f1Grp, 479.80, 39.2, 0.14, 479.80, 42.6, 2.38, silverRailMat);
  addMetalRailRun(f1Grp, 479.80, 42.6, 2.38, 479.80, 44.0, 2.38, silverRailMat);
  addMetalRailRun(f1Grp, 479.80, 44.0, 2.38, 479.80, 47.2, 4.63, silverRailMat);
  addMetalRailRun(f1Grp, 479.96, 47.2, 4.63, 479.96, 51.2, 4.63, silverRailMat);
  addMetalRailRun(f1Grp, 467.22, 47.22, 4.63, 469.52, 47.22, 4.63, silverRailMat);
  addMetalRailRun(f1Grp, 471.62, 47.22, 4.63, 475.52, 47.22, 4.63, silverRailMat);
  addMetalRailRun(f1Grp, 467.22, 47.22, 4.63, 467.22, 51.18, 4.63, silverRailMat);
  addMetalRailRun(f1Grp, 469.55, 47.2, 4.63, 469.55, 43.2, 6.79, silverRailMat);
  addMetalRailRun(f1Grp, 471.58, 47.2, 4.63, 471.58, 43.2, 6.79, silverRailMat);
  addMetalRailRun(f1Grp, 467.22, 40.62, 6.79, 471.58, 40.62, 6.79, silverRailMat);
  addMetalRailRun(f1Grp, 467.22, 40.62, 6.79, 467.22, 43.2, 6.79, silverRailMat);
  addMetalRailRun(f1Grp, 471.58, 40.62, 6.79, 471.58, 43.2, 6.79, silverRailMat);
  addMetalRailRun(f1Grp, 467.22, 43.2, 6.79, 467.22, 47.2, 8.95, silverRailMat);
  addMetalRailRun(f1Grp, 469.25, 43.2, 6.79, 469.25, 47.2, 8.95, silverRailMat);
  addMetalRailRun(f1Grp, 469.25, 47.22, 8.95, 476.18, 47.22, 8.95, silverRailMat);
  addMetalRailRun(f1Grp, 467.22, 47.22, 8.95, 467.22, 51.18, 8.95, silverRailMat);
  addMetalRailRun(f1Grp, 476.18, 47.22, 8.95, 476.18, 51.18, 8.95, silverRailMat);

  // Round 9 Stage 2 (#6)：树蕙园前立面粉线（z=9.20）以上两道横向镂空窗槽补实为同色灰石墙（rgb(207,201,189) -> 0xcfc9bd），
  // 内缩 0.01m 避免与现有立面 Z-fighting，底面恰好封平 z=9.20 门楣底板，使上移后的金色「树蕙园」三字稳立于完整实心墙面！
  const fasciaMat = new THREE.MeshStandardMaterial({ color: 0xcfc9bd, roughness: 0.78, metalness: 0.04 });
  const f1UpperSlot1 = new THREE.Mesh(new THREE.BoxGeometry(8.02, 0.72, 0.65), fasciaMat);
  f1UpperSlot1.name = '树蕙园 · 上半部下槽封实墙';
  f1UpperSlot1.position.set(477.62, 46.99, 9.525);
  const f1UpperSlot2 = new THREE.Mesh(new THREE.BoxGeometry(8.02, 0.72, 0.65), fasciaMat);
  f1UpperSlot2.name = '树蕙园 · 上半部上槽封实墙';
  f1UpperSlot2.position.set(477.62, 46.99, 11.335);
  f1Grp.add(f1UpperSlot1, f1UpperSlot2);

  const stone = [207, 201, 189, 15];
  const stairs = [];
  f1Grp.traverse(obj => {
    if ([stoneMat, concreteMat, treadTrimMat, silverRailMat].includes(obj.material)) stairs.push(obj);
  });
  batchSurfaceBoxes(f1Grp, renderer, stairs, stone, '树蕙园 · 西侧楼梯');
  batchSurfaceBoxes(f1Grp, renderer, [f1Patch2F, f1Patch3F], [209, 204, 192, 18], '树蕙园 · 西侧楼板');
  for (const slot of [f1UpperSlot1, f1UpperSlot2]) batchSurfaceBoxes(f1Grp, renderer, [slot], stone, slot.name);

  // 2F & 3F 敞开玻璃大门框（紧贴彻底切穿无墙柱无围墙的宽敞大门洞）
  addOpenCanteenDoorFrame(f1Grp, 477.6, 50.85, 4.63, 4.5, '树蕙园 2F 入口', '二层中炒部 · 陕西小吃 / 特色面食', '#f59e0b', { frameMat, glassMat, handleMat });
  addOpenCanteenDoorFrame(f1Grp, 474.25, 50.85, 8.95, 3.6, '树蕙园 3F 入口', '三层民族餐厅 · 牛肉面 / 烤肉 / 甜胚子', '#38bdf8', { frameMat, glassMat, handleMat });
  g.add(f1Grp);

  group.add(g);
}

/** 创建图三明远湖折廊东西两侧实心接地 6 级浅灰花岗岩踏步台阶与暖木扶手（毫米级咬合廊面，零悬空零缝隙）。 */
function buildMingyuanCorridorStairs(group) {
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xc9c6be, roughness: 0.78, metalness: 0.04 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xded9cf, roughness: 0.72, metalness: 0.04 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x6f513b, roughness: 0.65, metalness: 0.08 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0xbcb7ad, roughness: 0.74 });

  const buildStairSide = (startX, dirX, label) => {
    const stairGrp = new THREE.Group();
    stairGrp.name = label;
    const steps = 6;
    const totalRun = 2.45;
    const totalRise = 0.96;
    const stepRun = totalRun / steps;
    const stepRise = totalRise / steps;
    const width = 3.0;
    const centerY = -77.9;
    const baseDepth = 0.25; // 向下扎入地面 0.25m，彻底根治任何坡地/草缘悬空

    for (let i = 0; i < steps; i++) {
      const topZ = (i + 1) * stepRise;
      const boxH = topZ + baseDepth;
      const sx = startX + dirX * (i * stepRun + stepRun * 0.5);
      const step = new THREE.Mesh(new THREE.BoxGeometry(stepRun + 0.08, width, boxH), stoneMat);
      step.position.set(sx, centerY, topZ - boxH * 0.5);
      stairGrp.add(step);

      // 踏步前沿亮边方便识别
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.06, width, 0.024), trimMat);
      lip.position.set(sx - dirX * (stepRun * 0.45), centerY, topZ + 0.004);
      stairGrp.add(lip);

      // 两侧实心阶梯状挡墙（完全接地至 -0.25m，彻底删除旧版斜歪 curb）
      for (const side of [-1, 1]) {
        const ry = centerY + side * (width * 0.5 + 0.09);
        const curbH = topZ + 0.14 + baseDepth;
        const curb = new THREE.Mesh(new THREE.BoxGeometry(stepRun + 0.08, 0.18, curbH), trimMat);
        curb.position.set(sx, ry, topZ + 0.14 - curbH * 0.5);
        stairGrp.add(curb);
      }
    }

    // 两侧垂直立柱与精准倾斜对齐的暖木扶手
    for (const side of [-1, 1]) {
      const ry = centerY + side * (width * 0.5 + 0.09);
      for (const frac of [0.06, 0.94]) {
        const px = startX + dirX * (totalRun * frac);
        const pzTop = totalRise * frac + 0.92;
        const postH = pzTop + baseDepth;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, postH), postMat);
        post.position.set(px, ry, pzTop - postH * 0.5);
        stairGrp.add(post);
      }

      const slopeLen = Math.hypot(totalRun, totalRise);
      const handrail = new THREE.Mesh(new THREE.BoxGeometry(slopeLen + 0.14, 0.08, 0.065), railMat);
      handrail.position.set(startX + dirX * (totalRun * 0.5), ry, totalRise * 0.5 + 0.92);
      handrail.rotation.y = dirX > 0 ? -Math.atan2(totalRise, totalRun) : Math.atan2(totalRise, totalRun);
      stairGrp.add(handrail);
    }

    group.add(stairGrp);
  };

  // 西侧台阶：x = -137.70 -> -135.25（与 -135.30 折廊西缘无缝咬合）
  buildStairSide(-137.70, 1, '明远湖折廊西侧花岗岩台阶');
  // 东侧台阶：x = -129.20 -> -131.65（与 -131.60 折廊东缘无缝咬合）
  buildStairSide(-129.20, -1, '明远湖折廊东侧花岗岩台阶');

  // 接续西侧石板小路至西台阶脚
  const patch = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.0, 0.22), trimMat);
  patch.position.set(-138.9, -77.9, -0.09);
  group.add(patch);
}

/** 创建图四「明远创客咖啡」室外店面与可进入室内咖啡馆。 */
function buildMakerCafe(group, collision) {
  const cafe = new THREE.Group();
  cafe.name = '明远创客咖啡';

  const cx = -121.5;
  const frontY = -74.55;
  const backY = -68.6;
  const width = 13.8;
  const height = 4.2;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5336, roughness: 0.68, metalness: 0.04 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x432b1c, roughness: 0.72 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.45, metalness: 0.35 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4eadc, roughness: 0.78 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xd9c2a6, roughness: 0.74 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xaed4e8, transparent: true, opacity: 0.32, roughness: 0.12, metalness: 0.25,
    side: THREE.DoubleSide,
  });

  // 室外木平台基座
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width + 1.2, 8.6, 0.12), new THREE.MeshStandardMaterial({ color: 0x9b7a5a, roughness: 0.8 }));
  deck.position.set(cx, -73.0, 0.06);
  cafe.add(deck);

  // 室内温暖木地板 + 暖色室内吊顶与吸顶灯带（防止透过敞开门窗或室内抬头看到空心墙背）
  const indoorFloor = new THREE.Mesh(new THREE.BoxGeometry(width, 5.95, 0.06), floorMat);
  indoorFloor.position.set(cx, (frontY + backY) * 0.5, 0.09);
  const indoorCeiling = new THREE.Mesh(new THREE.BoxGeometry(width + 0.2, 6.2, 0.14), creamMat);
  indoorCeiling.position.set(cx, (frontY + backY) * 0.5, 3.62);
  const ceilLightMat = new THREE.MeshBasicMaterial({ color: 0xfff5dd });
  for (const lx of [cx - 3.6, cx, cx + 3.6]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.36, 0.04), ceilLightMat);
    panel.position.set(lx, (frontY + backY) * 0.5, 3.53);
    cafe.add(panel);
  }
  cafe.add(indoorFloor, indoorCeiling);

  // 背墙与两侧墙（包围咖啡馆室内）
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(width, 0.28, height), creamMat);
  backWall.position.set(cx, backY, height * 0.5);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.0, height), creamMat);
  leftWall.position.set(cx - width * 0.5, (frontY + backY) * 0.5, height * 0.5);
  const rightWall = leftWall.clone();
  rightWall.position.x = cx + width * 0.5;
  cafe.add(backWall, leftWall, rightWall);

  // 正面落地黑框玻璃（留中央 2.6m 双开玻璃门洞）
  const glassW = 5.4;
  for (const side of [-1, 1]) {
    const gx = cx + side * (1.3 + glassW * 0.5);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(glassW, 0.08, 3.1), glassMat);
    pane.position.set(gx, frontY, 1.65);
    cafe.add(pane);
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 3.2), frameMat);
    mullion.position.set(gx, frontY, 1.65);
    cafe.add(mullion);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(glassW, 0.16, 0.14), frameMat);
    topBar.position.set(gx, frontY, 3.18);
    cafe.add(topBar);
  }
  // 门头横梁 + 外凸深木门框 + Round 7/8 Bugfix (#4) 向室内 (+Y) 敞开 ±82° 的双扇通透玻璃门（不撞外摆桌椅）
  const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 0.65), frameMat);
  doorHeader.position.set(cx, frontY, 2.95);
  const doorArchTop = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.42, 0.24), darkWoodMat);
  doorArchTop.position.set(cx, frontY - 0.18, 3.16);
  const doorPillarL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.38, 3.24), darkWoodMat);
  doorPillarL.position.set(cx - 1.54, frontY - 0.16, 1.62);
  const doorPillarR = doorPillarL.clone();
  doorPillarR.position.x = cx + 1.54;
  cafe.add(doorHeader, doorArchTop, doorPillarL, doorPillarR);

  const goldHandleMat = new THREE.MeshStandardMaterial({ color: 0xe3b874, metalness: 0.65, roughness: 0.28 });
  const leafWidth = 1.16;
  for (const side of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.name = side < 0 ? '创客咖啡敞开左门扇' : '创客咖啡敞开右门扇';
    hinge.position.set(cx + side * 1.28, frontY, 0);
    // 左门扇绕 +Z 逆时针 +82°、右门扇顺时针 -82°，两扇齐向室内 (+Y) 敞开
    hinge.rotation.z = side < 0 ? 1.43 : -1.43;
    const leafPane = new THREE.Mesh(new THREE.BoxGeometry(leafWidth, 0.055, 2.52), glassMat);
    leafPane.position.set(-side * leafWidth * 0.5, 0, 1.32);
    const leafTop = new THREE.Mesh(new THREE.BoxGeometry(leafWidth + 0.04, 0.09, 0.09), frameMat);
    leafTop.position.set(-side * leafWidth * 0.5, 0, 2.56);
    const leafBot = new THREE.Mesh(new THREE.BoxGeometry(leafWidth + 0.04, 0.09, 0.16), frameMat);
    leafBot.position.set(-side * leafWidth * 0.5, 0, 0.12);
    const leafEdge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 2.56), frameMat);
    leafEdge.position.set(-side * leafWidth, 0, 1.32);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.52), goldHandleMat);
    handle.position.set(-side * (leafWidth - 0.15), -0.07, 1.16);
    hinge.add(leafPane, leafTop, leafBot, leafEdge, handle);
    cafe.add(hinge);
  }
  // 门口迎宾地垫（强化敞开可进店视觉引导）
  const welcomeMat = new THREE.Mesh(
    new THREE.BoxGeometry(2.35, 1.05, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x363b42, roughness: 0.92 }),
  );
  welcomeMat.position.set(cx, frontY - 0.25, 0.13);
  cafe.add(welcomeMat);

  // 暖木格栅挑檐雨棚
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(width + 0.8, 2.2, 0.24), darkWoodMat);
  canopy.position.set(cx, frontY - 0.95, 3.55);
  cafe.add(canopy);
  for (let x = -6.4; x <= 6.4; x += 0.8) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.1, 0.08), woodMat);
    slat.position.set(cx + x, frontY - 0.95, 3.4);
    cafe.add(slat);
  }

  // Round 7 (U-07 / P2-26)：昼夜发光高清门头招牌「Maker Coffee / 明远创客咖啡」，贴图放在朝南 -Y 的 index 3（原 index 5 为 -Z 底面导致正面纯黑！）
  const signTex = makeSignTexture('Maker Coffee', '明远创客咖啡 · 咖啡 · 创客 · 自习', { bg: '#221a16', accent: '#ebb870' });
  const signMat = signTex
    ? new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffe4b8, emissiveIntensity: 0.62, roughness: 0.38 })
    : new THREE.MeshStandardMaterial({ color: 0x221a16, emissive: 0xd7a86b, emissiveIntensity: 0.35 });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.24, 1.38), [
    darkWoodMat, darkWoodMat, darkWoodMat, signMat, darkWoodMat, darkWoodMat,
  ]);
  signBoard.position.set(cx, frontY - 1.94, 4.18);
  cafe.add(signBoard);

  // P2-26：门口特调黑板立牌同步修正贴图至朝南 -Y 正面（index 3）
  const menuTex = makeMenuBoardTexture();
  const menuMat = menuTex
    ? new THREE.MeshStandardMaterial({ map: menuTex, emissiveMap: menuTex, emissive: 0xfff0d0, emissiveIntensity: 0.24, roughness: 0.65 })
    : new THREE.MeshStandardMaterial({ color: 0x1d2226 });
  const menuStand = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, 1.05), [
    darkWoodMat, darkWoodMat, darkWoodMat, menuMat, darkWoodMat, darkWoodMat,
  ]);
  menuStand.position.set(cx + 2.45, frontY - 1.25, 0.62);
  menuStand.rotation.x = -0.16;
  menuStand.rotation.z = -0.18;
  cafe.add(menuStand);

  // 3 组临湖遮阳伞外摆咖啡桌椅 + 碰撞注册 + P2-26 落地玻璃墙与东西侧墙静态 OBB 碰撞（中央 2.6m 门洞敞开）
  const umbrellaMat = new THREE.MeshStandardMaterial({ color: 0xf4ead8, roughness: 0.85, side: THREE.DoubleSide });
  const tableTopMat = new THREE.MeshStandardMaterial({ color: 0xa47148, roughness: 0.65 });
  const outdoorPositions = [cx - 4.8, cx - 1.8, cx + 4.8];
  const obstacleIds = [];
  const wallObbs = [
    { id: 'cafe-glass-west', x: cx - (1.3 + glassW * 0.5), y: frontY, hw: glassW * 0.5, hl: 0.16 },
    { id: 'cafe-glass-east', x: cx + (1.3 + glassW * 0.5), y: frontY, hw: glassW * 0.5, hl: 0.16 },
    { id: 'cafe-wall-west', x: cx - width * 0.5, y: (frontY + backY) * 0.5, hw: 0.18, hl: 3.05 },
    { id: 'cafe-wall-east', x: cx + width * 0.5, y: (frontY + backY) * 0.5, hw: 0.18, hl: 3.05 },
    { id: 'cafe-wall-back', x: cx, y: backY, hw: width * 0.5, hl: 0.18 },
  ];
  for (const w of wallObbs) {
    obstacleIds.push(w.id);
    collision?.setObbObstacle?.(w.id, w.x, w.y, w.hw, w.hl, 0, true, 'building');
  }
  outdoorPositions.forEach((tx, idx) => {
    const ty = frontY - 2.35;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 2.35, 10), frameMat);
    pole.rotation.x = Math.PI / 2;
    pole.position.set(tx, ty, 1.18);
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 16), tableTopMat);
    tableTop.rotation.x = Math.PI / 2;
    tableTop.position.set(tx, ty, 0.76);
    const umb = new THREE.Mesh(new THREE.ConeGeometry(1.38, 0.42, 8), umbrellaMat);
    umb.rotation.x = Math.PI / 2;
    umb.position.set(tx, ty, 2.35);
    cafe.add(pole, tableTop, umb);

    // 两把原木椅子
    for (const side of [-1, 1]) {
      const chair = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.46), woodMat);
      chair.position.set(tx + side * 0.88, ty, 0.25);
      cafe.add(chair);
    }
    const obsId = `cafe-table-${idx}`;
    obstacleIds.push(obsId);
    collision?.setObstacle?.(obsId, tx, ty, 0.95, true, 'prop');
  });

  // 室内吧台、咖啡机、创客书墙与讨论桌
  const counter = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.95, 1.05), darkWoodMat);
  counter.position.set(cx + 2.8, backY + 1.35, 0.56);
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(5.75, 1.08, 0.08), creamMat);
  counterTop.position.set(cx + 2.8, backY + 1.35, 1.1);
  const espresso = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.52, 0.48), new THREE.MeshStandardMaterial({ color: 0xc0c6ce, metalness: 0.75, roughness: 0.25 }));
  espresso.position.set(cx + 2.1, backY + 1.3, 1.38);
  const pastry = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.58, 0.58), glassMat);
  pastry.position.set(cx + 4.1, backY + 1.32, 1.4);
  cafe.add(counter, counterTop, espresso, pastry);

  // 室内暖光氛围点光源（夜间与室内清晰柔和）
  const warmLights = [];
  for (const lx of [cx - 3.6, cx + 3.0]) {
    const pt = new THREE.PointLight(0xffd79e, 14, 18, 1.8);
    pt.position.set(lx, -71.8, 3.0);
    cafe.add(pt);
    warmLights.push(pt);
  }
  // 门口壁灯发光球
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe4ad, emissive: 0xffc966, emissiveIntensity: 0.8 });
  for (const bx of [cx - 5.2, cx, cx + 5.2]) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), bulbMat);
    bulb.position.set(bx, frontY - 1.5, 3.25);
    cafe.add(bulb);
  }

  // 创客白板与书架
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 1.4), new THREE.MeshStandardMaterial({ color: 0xf7fafc, roughness: 0.35 }));
  board.position.set(cx - 3.2, backY + 0.22, 1.85);
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.42, 2.35), woodMat);
  shelf.position.set(cx - 6.3, backY + 0.38, 1.2);
  shelf.rotation.z = 0;
  cafe.add(board, shelf);

  // 室内 4 组木质卡座/电脑桌 + P2-26 配齐靠窗与讨论桌实木椅（与 cafe-seat-1 坐标对齐，零穿桌）
  for (const [tx, ty] of [[cx - 4.4, -72.0], [cx - 4.4, -70.0], [cx - 1.2, -71.8], [cx + 4.4, -72.2]]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.78, 0.74), tableTopMat);
    t.position.set(tx, ty, 0.42);
    cafe.add(t);
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.08), woodMat);
    chairSeat.position.set(tx, ty - 0.84, 0.48);
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.42), woodMat);
    chairBack.position.set(tx, ty - 1.04, 0.72);
    const chairBase = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.38, 0.44), darkWoodMat);
    chairBase.position.set(tx, ty - 0.84, 0.24);
    cafe.add(chairSeat, chairBack, chairBase);
  }

  group.add(cafe);
  return {
    cafe,
    signMat,
    bulbMat,
    warmLights,
    obstacleIds,
    setNight(night) {
      signMat.emissiveIntensity = night ? 1.15 : 0.48;
      bulbMat.emissiveIntensity = night ? 2.2 : 0.5;
      for (const l of warmLights) l.intensity = night ? 28 : 10;
    },
  };
}

// 根据实际铺装网格选位。OSM 的草地多边形不包含 [600] 底图和 [1065] 花池里的全部草皮。
const EXTRA_VEHICLE_CLUSTERS = [
  { x: -162, y: 56, count: 10, dir: Math.PI / 2, kind: 'mixed' }, // 明远北侧中轴广场南端
  { x: -186, y: 59, count: 10, dir: Math.PI / 2, kind: 'ebike' }, // 修远三区东
  { x: -184, y: 106, count: 10, dir: 0, kind: 'mixed' },    // 修远二区东
  { x: -491, y: -57, count: 12, dir: 0, kind: 'ebike' },    // 鸿远教学楼前
  { x: 468, y: 26, count: 10, dir: 0, kind: 'mixed' },      // 树蕙园南远端广场
  { x: -899, y: 60, count: 10, dir: Math.PI / 2, kind: 'ebike' }, // 采芹苑南广场花池东侧
  { x: -1028, y: -96, count: 12, dir: 0, kind: 'mixed' },   // 乾健体育馆广场
  { x: -29, y: -1, count: 8, dir: 0, kind: 'mixed' },       // 明远湖方向，图书馆广场西南沿
  { x: 16.5, y: 34, count: 10, dir: 0, kind: 'ebike' },     // 图书馆门前东侧石板广场
  { x: 37, y: -177, count: 10, dir: Math.PI / 2, kind: 'mixed' }, // 南门内北辰楼西侧铺装
];

export function addExtraParkedFleet(renderer, collision, elevation = null) {
  const templates = [...(renderer?.vehicleRegistry?.bikeTemplates?.values?.() ?? [])];
  if (!templates.length) return { count: 0, meshes: [], bikeIds: [] };
  const bikeTpls = templates.filter(t => !t.isEbike);
  const ebikeTpls = templates.filter(t => t.isEbike);
  const blueBike = bikeTpls.find(t => t.key?.includes('blue')) ?? bikeTpls[0] ?? templates[0];
  const ePool = ebikeTpls.length ? ebikeTpls : [blueBike];
  const bPool = [blueBike]; // 全部共享单车统一为小蓝 7MA 共享单车

  const existingBikes = renderer.vehicleRegistry.bikes ?? [];
  const placed = existingBikes.map(b => [b.x, b.y]);
  const isTooClose = (x, y, minDist) => {
    const md2 = minDist * minDist;
    for (let k = 0; k < placed.length; k++) {
      const dx = x - placed[k][0];
      const dy = y - placed[k][1];
      if (dx * dx + dy * dy < md2) return true;
    }
    return false;
  };

  // 按模板分组批量 InstancedMesh（零 DrawCall 膨胀）
  const batches = new Map();
  let added = 0;

  for (const cl of EXTRA_VEHICLE_CLUSTERS) {
    for (let i = 0; i < cl.count; i++) {
      const offset = (i - (cl.count - 1) * 0.5) * 1.15;
      const rx = cl.x + Math.cos(cl.dir) * offset;
      const ry = cl.y + Math.sin(cl.dir) * offset;
      const safe = collision?.findNearestSafeGround?.(rx, ry, 2.2);
      if (!safe || Math.hypot(safe.x - rx, safe.y - ry) > 0.35) continue;
      if (renderer.isOnCarRoad?.(safe.x, safe.y)) continue;
      // 严防与既有车队重合叠放、严防进草丛/灌丛/图书馆东绿篱、严防撞入 3D 景观花坛或台阶
      if (collision?.isInGrass?.(safe.x, safe.y, 0.9)) continue;
      if (safe.x >= 16.5 && safe.x <= 56.0 && safe.y >= 40.5 && safe.y <= 61.0) continue; // 严禁落入图书馆东 [583] 绿篱区
      if (!collision?.isSafe?.(safe.x, safe.y, 3.2, { ignoreObstacles: true })) continue;
      if (!collision?.isSafe?.(safe.x, safe.y, 1.0, { checkBikes: true, checkBushes: true })) continue;
      if (isTooClose(safe.x, safe.y, 1.00)) continue;
      // 车头局部 +Y，世界朝向 (sin heading, cos heading)，与队列轴 (cos dir, sin dir) 正交。
      const heading = -cl.dir;
      const gz = elevation?.sample?.(safe.x, safe.y, 0) ?? 0;
      if (collision?.bvh?.ready) {
        const bRes = collision.bvh.resolveCapsule(safe.x, safe.y, gz, 0.72, 1.4, { indoor: false });
        if (bRes?.hit && Math.hypot(bRes.x - safe.x, bRes.y - safe.y) > 0.12) continue;
      }
      const pickEbike = cl.kind === 'ebike' ? (i % 3 !== 0) : (i % 2 === 1);
      const tpl = pickEbike ? ePool[i % ePool.length] : bPool[i % bPool.length];
      if (!batches.has(tpl.key)) batches.set(tpl.key, { tpl, entries: [] });
      batches.get(tpl.key).entries.push({ x: safe.x, y: safe.y, z: gz, heading, isEbike: Boolean(tpl.isEbike) });
      placed.push([safe.x, safe.y]);
      added++;
    }
  }

  const tmp = new THREE.Matrix4();
  const qRot = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posVec = new THREE.Vector3();
  const scaleVec = new THREE.Vector3(1, 1, 1);
  const rotatedOffset = new THREE.Vector3();

  const addedMeshes = [];
  const addedBikeIds = [];

  for (const { tpl, entries } of batches.values()) {
    const n = entries.length;
    if (!n) continue;
    const mesh = new THREE.InstancedMesh(tpl.geometry, tpl.material, n);
    mesh.name = `增补 · ${tpl.name}`;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.matrixWorldAutoUpdate = false;
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16);
    attr.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix = attr;
    mesh.count = n;
    const c = tpl.center ?? [0, 0, 0];
    const localOffset = new THREE.Vector3(c[0], c[1], c[2]);

    for (let i = 0; i < n; i++) {
      const e = entries[i];
      euler.set(0, 0, -e.heading, 'ZXY');
      qRot.setFromEuler(euler);
      rotatedOffset.copy(localOffset).applyQuaternion(qRot);
      posVec.set(e.x + rotatedOffset.x, e.y + rotatedOffset.y, e.z + rotatedOffset.z);
      tmp.compose(posVec, qRot, scaleVec);
      attr.array.set(tmp.elements, i * 16);

      const id = `extra-${addedBikeIds.length}`;
      addedBikeIds.push(id);
      renderer.vehicleRegistry.bikes.push({
        id,
        kind: 'bike',
        isEbike: e.isEbike,
        name: e.isEbike ? '校园电动单车' : '7MA 共享单车',
        isBlue: !e.isEbike,
        isAssist: tpl.isAssistBike,
        templateKey: tpl.key,
        x: e.x,
        y: e.y,
        z: e.z,
        heading: e.heading,
        scale: 1,
        mesh,
        slotIndex: i,
        homeMatrix: new Float32Array(tmp.elements),
        occupied: false,
      });
    }
    attr.needsUpdate = true;
    renderer.scene.add(mesh);
    addedMeshes.push(mesh);
  }
  return { count: added, meshes: addedMeshes, bikeIds: addedBikeIds };
}

/** 精建教学楼明亮铝合金双开玻璃大门（替代原资产中黑漆漆无细节的大门占位板）。 */
function buildTeachingGlassEntrances(group) {
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xbac4cf, metalness: 0.62, roughness: 0.28 });
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x3b4858, metalness: 0.45, roughness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xb7dcf2, transparent: true, opacity: 0.36, roughness: 0.1, metalness: 0.22,
    emissive: 0x8cc2e8, emissiveIntensity: 0.22, side: THREE.DoubleSide,
  });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, metalness: 0.85, roughness: 0.18 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xeef3f8, roughness: 0.55 });
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc });

  const entrances = [
    // WH1 鸿远教学楼一区 北主门（长安都柏林国际交通学院，实测中心 x=-504.3, y=-75.5）与南主门
    { x: -504.3, y: -75.5, yaw: Math.PI, width: 5.2, name: '鸿远一区·明亮玻璃大门(北)' },
    { x: -506.0, y: -127.0, yaw: 0, width: 4.8, name: '鸿远一区·明亮玻璃大门(南)' },
    // WH2 鸿远教学楼二区 主门
    { x: -506.0, y: -162.5, yaw: 0, width: 4.6, name: '鸿远二区·明亮玻璃大门' },
  ];

  for (const e of entrances) {
    const g = new THREE.Group();
    g.name = e.name;
    g.position.set(e.x, e.y, 0.2);
    g.rotation.z = e.yaw;

    const hw = e.width * 0.5;
    // 门厅亮白雨棚与底部暖白吸顶灯
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(e.width + 1.4, 1.85, 0.18), canopyMat);
    canopy.position.set(0, -0.9, 3.65);
    const lightBar = new THREE.Mesh(new THREE.BoxGeometry(e.width * 0.65, 0.45, 0.05), lightMat);
    lightBar.position.set(0, -0.9, 3.54);
    g.add(canopy, lightBar);

    // 铝合金外框与顶部采光亮窗
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 3.55), frameMat);
    postL.position.set(-hw, 0, 1.78);
    const postR = postL.clone(); postR.position.x = hw;
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(e.width + 0.16, 0.2, 0.12), frameMat);
    midBar.position.set(0, 0, 2.55);
    const topBar = midBar.clone(); topBar.position.z = 3.5;
    const transom = new THREE.Mesh(new THREE.BoxGeometry(e.width - 0.12, 0.06, 0.88), glassMat);
    transom.position.set(0, 0, 3.02);
    g.add(postL, postR, midBar, topBar, transom);

    // 双开通透玻璃门扇与不锈钢拉手
    for (const side of [-1, 1]) {
      const leafW = e.width * 0.46;
      const lx = side * (leafW * 0.5 + 0.03);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.06, 2.46), glassMat);
      pane.position.set(lx, 0, 1.24);
      const railBot = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.1, 0.18), darkTrim);
      railBot.position.set(lx, 0, 0.09);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.68, 8), handleMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(side * 0.22, -0.1, 1.12);
      g.add(pane, railBot, handle);
    }

    group.add(g);
  }
}

/** 为全校教学楼楼梯休息平台实测缺口补齐匹配的深灰金属三横杆护栏（图四：视觉与 BVH 碰撞严格对齐）。 */
function buildMissingStairGuardrails(group, guards = []) {
  if (!guards?.length) return;
  const railMat = new THREE.MeshStandardMaterial({ color: 0x3f4650, metalness: 0.45, roughness: 0.42 });
  const g = new THREE.Group();
  g.name = '教学楼楼梯平台补全护栏';
  for (const s of guards) {
    const dx = s.x1 - s.x0;
    const dy = s.y1 - s.y0;
    const len = Math.hypot(dx, dy);
    if (len < 0.35) continue;
    const mx = (s.x0 + s.x1) * 0.5;
    const my = (s.y0 + s.y1) * 0.5;
    const angle = Math.atan2(dy, dx);
    const holder = new THREE.Group();
    holder.position.set(mx, my, s.z);
    holder.rotation.z = angle;
    for (const rz of [0.28, 0.68, 1.08]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.055, 0.055), railMat);
      bar.position.set(0, 0, rz);
      holder.add(bar);
    }
    const postCount = Math.max(2, Math.round(len / 1.1) + 1);
    for (let i = 0; i < postCount; i++) {
      const px = -len * 0.5 + (len * i) / (postCount - 1);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.12), railMat);
      post.position.set(px, 0, 0.56);
      holder.add(post);
    }
    g.add(holder);
  }
  group.add(g);
}

/** 修远教学楼三区（WX3）1F 开放式共享大厅（替代原堵路 lecture 教室，打通东门 → 大厅 → 南排教室与西侧楼梯）。 */
function buildWX3SharedLobby(group) {
  const g = new THREE.Group();
  g.name = '修远三区·1F共享大厅';

  // 柔和顶部照明灯带
  const lightBarMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });
  for (const ly of [28.8, 33.4, 37.6]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.32, 0.05), lightBarMat);
    bar.position.set(-208.1, ly, 3.68);
    g.add(bar);
  }
  const lobbyLight = new THREE.PointLight(0xfff6e3, 18, 18, 1.5);
  lobbyLight.position.set(-208.1, 33.2, 3.4);
  g.add(lobbyLight);

  // 简洁木质休息长椅（靠东侧与南侧布置，绝不阻挡中间通行与西向走廊）
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc29362, roughness: 0.64 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, metalness: 0.55, roughness: 0.42 });
  const addBench = (bx, by, yaw) => {
    const b = new THREE.Group();
    b.position.set(bx, by, 0.31);
    b.rotation.z = yaw;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.52, 0.09), woodMat);
    seat.position.z = 0.44;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.44), woodMat);
    back.position.set(0, -0.22, 0.72);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.42), legMat);
    legL.position.set(-0.85, 0, 0.21);
    const legR = legL.clone();
    legR.position.x = 0.85;
    b.add(seat, back, legL, legR);
    g.add(b);
  };
  addBench(-205.2, 27.6, Math.PI / 2);
  addBench(-205.2, 30.8, Math.PI / 2);

  // 共享大厅导览牌（朝北面向东门入内动线，清晰提示南排教室走廊与西侧楼梯）
  const signTex = makeSignTexture('修远三区 · 共享大厅', '← 西侧走廊：南排教室 / 西翼楼梯 2F–4F    ↑ 东侧入口', {
    width: 1024, height: 224, bg: '#1e3552', accent: '#7ec8ff',
  });
  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 1.3), legMat);
  boardFrame.position.set(-208.1, 26.2, 1.55);
  const standL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 1.0), legMat);
  standL.position.set(-209.3, 26.2, 0.81);
  const standR = standL.clone();
  standR.position.x = -206.9;
  g.add(boardFrame, standL, standR);
  if (signTex) {
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 0.66),
      new THREE.MeshBasicMaterial({ map: signTex }),
    );
    face.rotation.x = Math.PI / 2;
    face.rotation.y = Math.PI;
    face.position.set(-208.1, 26.28, 1.62);
    g.add(face);
  }

  // 两盆简约大厅绿植（角落点缀）
  const potMat = new THREE.MeshStandardMaterial({ color: 0xe2dfd8, roughness: 0.72 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4c8c58, roughness: 0.78 });
  for (const [px, py] of [[-204.2, 26.1], [-211.9, 26.3]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.56, 12), potMat);
    pot.rotation.x = Math.PI / 2;
    pot.position.set(px, py, 0.59);
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), leafMat);
    bush.position.set(px, py, 1.20);
    g.add(pot, bush);
  }

  group.add(g);
}

/** 修远二（WX2）几何补丁：填平已删除灰楼梯井洞口 + 自带楼梯门槛过渡条 + 2F–5F 两侧中庭护栏重建（中间楼梯口 [83.22, 88.68] 彻底敞开）。 */
function buildWX2Patches(group) {
  const g = new THREE.Group();
  g.name = '修远二区·楼板补丁与中庭护栏';
  const slabMat = new THREE.MeshStandardMaterial({ color: 0xe6e4db, roughness: 0.78 });
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c6, roughness: 0.76 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x687176, metalness: 0.45, roughness: 0.42 });

  // 1F–5F 填平图二删除的灰楼梯井洞口（x∈[-266.87, -263.13], y∈[83.88, 90.12]）+ 自带楼梯入口门槛过渡条
  for (const z of [0.31, 4.42, 8.53, 12.63, 16.74]) {
    const holePatch = new THREE.Mesh(new THREE.BoxGeometry(3.84, 6.32, 0.22), slabMat);
    holePatch.position.set(-265.00, 87.00, z - 0.11);
    g.add(holePatch);

    for (const tx of [-260.70, -212.40]) {
      const threshold = new THREE.Mesh(new THREE.BoxGeometry(0.42, 5.46, 0.12), slabMat);
      threshold.position.set(tx, 85.95, z - 0.06);
      g.add(threshold);
    }
  }

  // 2F–5F 在西翼 (x=-260.87) 与东翼 (x=-212.23) 重建两侧保留段矮墙与三横杆护栏，中间 [83.22, 88.68] 彻底敞开供上下楼
  const sideSpans = [
    [79.20, 83.22],
    [88.68, 92.70],
  ];
  for (const z of [4.42, 8.53, 12.63, 16.74]) {
    for (const x of [-260.87, -212.23]) {
      for (const [y0, y1] of sideSpans) {
        const len = y1 - y0;
        const my = (y0 + y1) * 0.5;
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.24, len, 0.96), parapetMat);
        wall.position.set(x, my, z + 0.28);
        g.add(wall);
        for (const rz of [0.86, 1.02, 1.18]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, len, 0.06), railMat);
          bar.position.set(x, my, z + rz);
          g.add(bar);
        }
        for (const py of [y0 + 0.06, my, y1 - 0.06]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.44), railMat);
          post.position.set(x, py, z + 0.98);
          g.add(post);
        }
      }
    }
  }

  group.add(g);
}

/** 统一装配场景补强模块（折廊台阶、明远创客咖啡、明亮教学楼玻璃大门、修远三区共享大厅、修远二区补丁、补全楼梯护栏、额外单车/电动车）。 */
export function buildCampusAdditions(renderer, collision, elevation = null) {
  const scene = renderer?.scene;
  if (!scene) return null;
  const root = new THREE.Group();
  root.name = 'CHU-World 校园补强场景';
  buildMingyuanCorridorStairs(root);
  const p = COMMUNITY_PLAZA;
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(p.width, p.depth, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xb6b2ab }));
  plaza.position.set(p.x, p.y, 0.03);
  root.add(plaza);
  batchSurfaceBoxes(root, renderer, [plaza], [182, 178, 171, 12], '鸿渐园 · 社区入口铺装');
  buildCanteen2FEntrances(root, renderer);
  buildTeachingGlassEntrances(root);
  buildWX3SharedLobby(root);
  buildWX2Patches(root);
  buildMissingStairGuardrails(root, renderer?.bvhCollider?.getAddedStairGuards?.() ?? []);
  const setDisplayNight = buildCampusDisplays(root, collision);
  const cafeHandle = buildMakerCafe(root, collision);
  const extraFleet = addExtraParkedFleet(renderer, collision, elevation);
  // #8：纯静态增补建筑/楼梯/门厅群组矩阵冻结，彻底消除每帧场景图矩阵递归开销
  root.updateMatrixWorld(true);
  root.traverse(obj => { obj.matrixAutoUpdate = false; });
  scene.add(root);

  return {
    root,
    cafeHandle,
    extraVehicleCount: extraFleet.count,
    setNight(night) {
      setDisplayNight(night);
      cafeHandle?.setNight?.(night);
    },
    dispose() {
      scene.remove(root);
      const geos = new Set();
      const mats = new Set();
      const texs = new Set();
      root.traverse(obj => {
        if (obj.isInstancedMesh) obj.dispose();
        if (obj.geometry) geos.add(obj.geometry);
        const list = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
        for (const m of list) {
          if (!m) continue;
          mats.add(m);
          if (m.map) texs.add(m.map);
          if (m.emissiveMap) texs.add(m.emissiveMap);
        }
      });
      for (const g of geos) g.dispose?.();
      for (const m of mats) m.dispose?.();
      for (const t of texs) t.dispose?.();

      // 仅移除并释放增补 InstancedMesh 自身（绝不释放模板共享的 geometry/material）
      for (const mesh of extraFleet.meshes) {
        scene.remove(mesh);
        mesh.dispose?.();
      }
      if (extraFleet.bikeIds.length && Array.isArray(renderer?.vehicleRegistry?.bikes)) {
        const idSet = new Set(extraFleet.bikeIds);
        renderer.vehicleRegistry.bikes = renderer.vehicleRegistry.bikes.filter(b => !idSet.has(b.id));
      }
      for (const id of cafeHandle?.obstacleIds ?? []) {
        collision?.removeObstacle?.(id);
      }
    },
  };
}
