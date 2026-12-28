/**
 * 高度敏感多层高程场：地面 (0) / 彩虹桥（霓远桥）/ 社区坡道 / 鸿渐园 21 号楼下沉商业街阶梯 /
 * 逸夫图书馆平滑斜坡大台阶（彻底消除逐级跳高抖动）/ 明远湖折廊东西花岗岩台阶与廊面 (0.96m)。
 */

import { getCorridorElevation } from './mingyuanCorridorCurve.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function inProvingZone(x, y) {
  return x >= -725 && x <= 412 && y >= 178 && y <= 436;
}

export class ElevationField {
  trackHeight(x, y) {
    return inProvingZone(x, y) ? this.floorBvh?.trackHeight?.(x, y) ?? null : null;
  }

  constructor(metaOrData = null) {
    const data = metaOrData?.data ?? metaOrData ?? {};
    this.bridgePaths = data.info?.TECH1?.bridgeWalk ?? [];
    this.market = data.info?.D21A?.market ?? null;
    this.floorBvh = null;
  }

  /** 挂接 BvhWorldCollider 以启用室外真实铺装/台阶/楼梯高度贴脚（根治脚埋地里与树蕙园楼梯卡死）。 */
  attachFloorBvh(bvhCollider) {
    this.floorBvh = bvhCollider ?? null;
  }

  /** 彩虹桥 / 霓远桥步行桥面高程；不在桥面覆盖带内时返回 null。 */
  bridgeElevation(x, y) {
    let score = Infinity;
    let level = null;
    for (const path of this.bridgePaths) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1];
        const b = path[i];
        const u = b[0] - a[0];
        const v = b[1] - a[1];
        const dx = x - a[0];
        const dy = y - a[1];
        if (Math.abs(dx) > Math.abs(u) + 2.6 || Math.abs(dy) > Math.abs(v) + 2.6) continue;
        const f = clamp((dx * u + dy * v) / (u * u + v * v || 1e-9), 0, 1);
        const ds = (dx - f * u) ** 2 + (dy - f * v) ** 2;
        const width = a[3] + f * (b[3] - a[3]) + 0.40; // 增加 0.4m 边缘容错，防彩虹桥楼梯转角漏踩掉下
        if (ds <= width * width && ds < score) {
          score = ds;
          level = a[2] + (b[2] - a[2]) * f;
        }
      }
    }
    return level;
  }

  /** 社区入口坡道与衔接桥面高程；无覆盖时返回 null。 */
  communityElevation(x, y) {
    if (x > -220 && x < -43 && y > 143 && y < 247) return this.bridgeElevation(x, y);

    // 朝晖园 7 号楼西入口：两跑 13 级台阶 + 0.923m 休息平台（平滑连续）。
    if (x > 331.4 && x < 345.96 && Math.abs(y - 135.346) < 4.024) {
      const t = x - 334.036;
      const run = 13 * 0.307;
      return 0.154 + 2.135 * (clamp(t / run, 0, 1) + clamp((t - run - 0.923) / run, 0, 1));
    }

    // 鸿翔园 2 号楼东入口：右侧浅坡道与上层平台衔接。
    if (x > -654.6 && x < -645.5) {
      const d = x + 652.724;
      const v = y - 57.579;
      if (v > -2.18 && v < 3.665) {
        if (d <= 1.783) return 0.312;
        if (v <= 2.18) return 0.154 + 0.158 * clamp((2.836 - d) / 0.527, 0, 1);
        if (v >= 2.241) return 0.154 + 0.158 * clamp((5.012 - d) / 3.229, 0, 1);
      }
    }
    return null;
  }

  /**
   * 鸿渐园 21 号楼（生活荟）下沉商业街三跑阶梯、下沉广场全区域、入口台阶与折返坡道。
   * 彻底修复：下楼梯进入下沉广场后突然返回 null 跳回地面 z=0；以及上层草坪跳跃误吸到负高程。
   */
  stairElevation(x, y, currentZ = 0) {
    const m = this.market;
    if (!m) return null;
    const lx = x + 1167;
    const ly = y - 106;
    const c = Math.cos(0.029);
    const s = Math.sin(0.029);
    const u = c * lx - s * ly;
    const v = s * lx + c * ly;
    const zRef = Number.isFinite(currentZ) ? currentZ : 0;

    // 1. 三跑主阶梯（西向下行 m.datum -> m.lower）与东侧入口地坪平缓衔接（U-23 修复图14鸿渐园入口陷地）
    if (Math.abs(v - m.centre) < m.half + 0.35 && u >= m.bottom - 1.85 && u <= m.top + 3.2) {
      if (u > m.top + 0.65) {
        // 入口上沿过渡带：平滑从外侧地坪 0.0 过渡到平台 m.datum (0.272m)，消除脚没入地砖断层
        const blend = clamp((m.top + 3.2 - u) / 2.55, 0, 1);
        return m.datum * blend;
      }
      let t = m.top - u;
      let n = 0;
      for (const steps of m.flights) {
        const len = m.run * steps;
        n += clamp(t, 0, len) / m.run;
        t -= len + m.landing;
      }
      return m.datum + ((m.lower - m.datum) * n) / m.steps;
    }

    // 2. 商铺门槛微台阶与地下商业街室内走廊（U-23 修复图13跨入商业街门槛后跌回 -5.188m 陷地）
    if (zRef <= -1.2) {
      if (u > m.front - 2.11 && u < m.front + 1.21 && v > -0.81 && v < 6.024) {
        return m.lower + (m.indoor - m.lower) * clamp((u - m.front + 0.566) / 0.614, 0, 1);
      }
      if (u > -43.67 && u < m.front && v > -10.51 && v < -8.196) {
        return m.lower + (m.indoor - m.lower) * clamp((-v - 8.757) / 0.621, 0, 1);
      }
      if (u > -36.411 && u < m.top && v > 15.12 && v < 18.22) {
        return m.lower + (m.indoor - m.lower) * clamp((v - 15.738) / 0.487, 0, 1);
      }
      // 跨过东侧商业街大门进入室内长廊（v∈[-0.81, 6.024]）保持 m.indoor (-4.906m)，不再跌回露天广场 m.lower (-5.188m)
      if (u >= m.front + 0.05 && u <= -10.0 && v >= -0.81 && v <= 6.024) {
        return m.indoor;
      }
      // 南侧（咖啡/简餐/小炒）与北侧室内商铺保持 m.indoor
      if (u >= -44.0 && u <= m.front + 0.2 && v <= -9.4 && v >= -24.0) {
        return m.indoor;
      }
      if (u >= -36.5 && u <= m.top + 2.0 && v >= 16.3 && v <= 22.0) {
        return m.indoor;
      }
    }

    // 3. 西侧折返坡道（衔接 m.lower <-> m.rampBase <-> m.datum）
    // P2-16：允许在坡道上起跳/二段跳（zRef <= rampZ + 3.6）稳落回坡道，同时底层广场 zRef < rampZ - 0.95 绝不被误吸上坡！
    const rampBase = m.rampBase;
    if (u > -38.936 && u < -36.279 && v > 7.86 && v < 13.83) {
      const rampZ = m.lower + (rampBase - m.lower) * clamp((v - 9.556) / 0.646, 0, 1);
      if (zRef >= rampZ - 0.9 && zRef <= rampZ + 3.6) {
        return rampZ;
      }
    }
    if (u > -43.254 && u < -38.936 && v > -2.97 && v < 13.83) {
      const mid = (m.datum + rampBase) / 2;
      const t = clamp((v - 0.019) / 10.1, 0, 1);
      const rampZ = v <= 0.019
        ? mid
        : (u < -40.98 ? mid + (m.datum - mid) * t : (v > 10.119 ? rampBase : mid + (rampBase - mid) * t));
      if (zRef >= rampZ - 0.95 && zRef <= rampZ + 3.6) {
        return rampZ;
      }
    }

    // 4. 楼梯底部衔接带：刚走下阶梯准备迈进下沉广场时平稳落在 m.lower
    if (u >= -35.8 && u <= m.bottom + 0.85 && Math.abs(v - m.centre) < m.half + 2.1 && zRef <= -0.35) {
      return m.lower;
    }

    // 5. P2-16：将主露天天井西边界收紧至 u >= -38.94，彻底避免西侧折返坡道（u∈[-43.25,-38.94]）跳跃穿板摔落 -5.188m
    const inMainOpenPit = u >= -38.94 && u <= -30.5 && v >= -9.2 && v <= 15.8;
    const inStairSouthPit = u >= -31.5 && u <= -16.2 && v >= 7.8 && v <= 15.2;
    const inStairWell = u >= m.bottom - 0.8 && u <= m.top + 0.2 && Math.abs(v - m.centre) < m.half + 0.15;
    if (inMainOpenPit || inStairSouthPit || inStairWell) {
      return m.lower;
    }

    // 6. 关键修复（图八地下走一走突然闪退回上层 z=0）：
    //    将地下负一层包容包络扩展覆盖整个 1205663654 鸿渐园学生社区地下书廊（u∈[-54, 46], v∈[-24, 22]），
    //    且只要已在地下层（zRef <= -0.35），即使跳跃或走向东侧地下书廊也绝不返回 null 跳回地面！
    if (u >= -54.0 && u <= 46.0 && v >= -24.0 && v <= 22.0 && zRef <= -0.35) {
      return m.lower;
    }

    // 在上层地面/草坪区域时返回 null，避免跳跃时误吸附到负高程
    return null;
  }

  /**
   * 逸夫图书馆正面大台阶：平滑连续斜坡（彻底消除每级 17cm 离散跳高导致的镜头抖动）。
   * - X ∈ [-13.6, 7.6], Y ∈ [69.95, 87.2]
   * - y ∈ [69.95, 70.42] 平滑过渡 0 → 0.31m
   * - y ∈ [70.42, 81.15] 平滑坡道 0.31m → 4.36m
   * - y ∈ [81.15, 87.2] 恒定 4.36m 二层大平台
   */
  libraryStairElevation(x, y) {
    if (x < -13.6 || x > 7.6 || y < 69.95 || y > 87.2) return null;
    if (y < 70.42) return 0.31 * clamp((y - 69.95) / 0.47, 0, 1);
    if (y < 81.15) {
      const t = clamp((y - 70.42) / (81.15 - 70.42), 0, 1);
      return 0.31 + t * (4.36 - 0.31);
    }
    return 4.36;
  }

  /**
   * Round 7 (U-07 / U-28)：明远湖折廊东西花岗岩台阶与 C1 连续圆弧/直段甲板（z = 0.96m），
   * 与 mingyuanCorridorCurve.js 单一中心线模型完全同源，彻底消除旧直角锯齿高程框。
   */
  mingyuanCorridorElevation(x, y) {
    return getCorridorElevation(x, y);
  }

  /**
   * 高度敏感地面高程采样。
   * - 无参调用 `sample(x, y)` 默认 `currentZ = 0`，桥下/平台下地面绝不会误判到高层。
   * - 行走/骑行/开车时传入当前 `z` 与可选 `{ prevZ, stepUp }`，上坡/上阶梯顺滑跟随，桥下直行保持 0。
   */
  sample(x, y, currentZ = 0, options = {}) {
    const zRef = Number.isFinite(currentZ) ? currentZ : 0;
    const prevZ = Number.isFinite(options.prevZ) ? options.prevZ : zRef;
    const stepUp = Number.isFinite(options.stepUp) ? options.stepUp : 0.85;
    const ceiling = Math.max(zRef, prevZ) + stepUp;

    // 关键修复（图一逸夫图书馆 53m 楼顶被下方 4.36m 入口台阶覆盖导致无法行走！）：
    // 当玩家位于高处屋顶/树冠/校名红字/车顶 (zRef >= 2.8) 且非地下负一层时，优先信任真实 3D BVH 顶面！
    if (zRef >= 2.8 && (this.floorBvh?.floorReady || this.floorBvh?.webReady)) {
      const highSample = this.floorBvh.sampleWalkableFloor(x, y, zRef, {
        maxStepUp: Math.max(0.95, stepUp),
        maxStepDown: 2.8,
        includeWebTargets: true,
      });
      if (Number.isFinite(highSample) && highSample >= 1.5 && highSample <= 115.0) {
        return highSample;
      }
    }

    const stair = this.stairElevation(x, y, Math.min(zRef, prevZ));
    const community = this.communityElevation(x, y);
    const libStair = this.libraryStairElevation(x, y);
    const corridor = this.mingyuanCorridorElevation(x, y);

    let best = 0;
    let hasNegativeStair = false;

    if (stair !== null) {
      // 露天天井（stair <= -4.0）无论玩家从上方跳入还是已在地下二段跳，一律保持负一层真实地面，绝不制造 z=0 隐形地板或闪退回地面！
      if (stair < 0 && (stair <= -4.0 || zRef <= 0.65 || prevZ <= 0.65)) {
        best = stair;
        hasNegativeStair = true;
      } else if (stair <= ceiling && (stair <= 0.35 || Math.max(zRef, prevZ) >= stair - 1.15)) {
        best = Math.max(best, stair);
      }
    }

    if (community !== null && !hasNegativeStair) {
      const reachable = community <= ceiling && (community <= 0.35 || Math.max(zRef, prevZ) >= community - 1.15);
      if (reachable) {
        best = Math.max(best, community);
      }
    }

    if (libStair !== null && !hasNegativeStair) {
      const reachable = libStair <= ceiling && (libStair <= 0.45 || Math.max(zRef, prevZ) >= libStair - 1.15);
      if (reachable) {
        best = Math.max(best, libStair);
      }
    }

    if (corridor !== null && !hasNegativeStair) {
      const reachable = corridor <= ceiling && (corridor <= 0.45 || Math.max(zRef, prevZ) >= corridor - 1.15);
      if (reachable) {
        best = Math.max(best, corridor);
      }
    }

    // 关键修复：
    // 1) 去掉 stair/community/libStair/corridor 对高处屋顶的粗暴短路（否则逸夫图书馆/21A/B/朝晖7/鸿翔2 屋顶落地后返回 0 导致防滑落锁死！）
    // 2) 当 best===0 且非负一层时，统一允许采样真实 3D floorBvh 表面（覆盖屋顶、露台、斜坡与小台阶）
    if (best === 0 && !hasNegativeStair) {
      if (this.floorBvh?.floorReady && zRef >= -0.3) {
        const inSunkenZone = x >= -1218 && x <= -1150 && y >= 88 && y <= 128;
        const onRoofHeight = zRef >= 3.0;
        const upTol = onRoofHeight ? 0.78 : (inSunkenZone ? 0.45 : (inProvingZone(x, y) ? Math.max(0.95, stepUp) : 0.55));
        const downTol = onRoofHeight ? 2.8 : (inSunkenZone ? 7.5 : 2.6);
        const sampled = this.floorBvh.sampleWalkableFloor(x, y, zRef, { maxStepUp: upTol, maxStepDown: downTol });
        if (Number.isFinite(sampled) && sampled >= (inSunkenZone ? -6.2 : -0.05) && sampled <= 115.0) {
          if (sampled <= Math.max(zRef, prevZ) + upTol) best = sampled;
        }
      }
    }

    return best;
  }

  groundAt(x, y, currentZ = 0, options = {}) {
    return this.sample(x, y, currentZ, options);
  }
}

export function createElevationField(metaOrData) {
  return new ElevationField(metaOrData);
}
