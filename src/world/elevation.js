/**
 * 高度敏感多层高程场：地面 (0) / 彩虹桥（霓远桥）/ 社区坡道 / 鸿渐园 21 号楼下沉商业街阶梯 /
 * 逸夫图书馆平滑斜坡大台阶（彻底消除逐级跳高抖动）/ 明远湖折廊东西花岗岩台阶与廊面 (0.96m)。
 */

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export class ElevationField {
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

    // 1. 三跑主阶梯（西向下行 m.datum -> m.lower）
    if (Math.abs(v - m.centre) < m.half + 0.15 && u >= m.bottom - 1.85 && u <= m.top + 1.85) {
      let t = m.top - u;
      let n = 0;
      for (const steps of m.flights) {
        const len = m.run * steps;
        n += clamp(t, 0, len) / m.run;
        t -= len + m.landing;
      }
      return m.datum + ((m.lower - m.datum) * n) / m.steps;
    }

    // 2. 商铺门槛微台阶（仅当角色已在下沉层时生效）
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
    }

    // 3. 西侧折返坡道（衔接 m.lower <-> m.rampBase <-> m.datum）
    // 关键修复（图四）：严格增加 zRef 高度门控，站在底层广场 -5.188m 靠近花池往前走时绝不被吸上二层坡道！
    const rampBase = m.rampBase;
    if (u > -38.936 && u < -36.279 && v > 7.86 && v < 13.83) {
      const rampZ = m.lower + (rampBase - m.lower) * clamp((v - 9.556) / 0.646, 0, 1);
      if (zRef >= rampZ - 0.9 && zRef <= rampZ + 0.85) {
        return rampZ;
      }
    }
    if (u > -43.254 && u < -38.936 && v > -2.97 && v < 13.83) {
      const mid = (m.datum + rampBase) / 2;
      const t = clamp((v - 0.019) / 10.1, 0, 1);
      const rampZ = v <= 0.019
        ? mid
        : (u < -40.98 ? mid + (m.datum - mid) * t : (v > 10.119 ? rampBase : mid + (rampBase - mid) * t));
      if (zRef >= rampZ - 0.95 && zRef <= rampZ + 0.85) {
        return rampZ;
      }
    }

    // 4. 楼梯底部衔接带：刚走下阶梯准备迈进下沉广场时平稳落在 m.lower
    if (u >= -35.8 && u <= m.bottom + 0.85 && Math.abs(v - m.centre) < m.half + 2.1 && zRef <= -0.35) {
      return m.lower;
    }

    // 5. 关键修复（图四/图七/图八 21A/21B 露天天井无顶棚区）：
    //    在主下沉庭院露天天井（u∈[-42.5, -30.5], v∈[-9.2, 15.8]）及阶梯南缘天井（u∈[-31.5, -16.2], v∈[7.8, 15.2]）内，
    //    无论当前 zRef 为多少，无条件返回 m.lower (-5.188m)！跳出任意段栏杆均按真实重力落入负一层，彻底告别悬空！
    const inMainOpenPit = u >= -42.5 && u <= -30.5 && v >= -9.2 && v <= 15.8;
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
   * 明远湖折廊东西新台阶与水上折廊甲板（经 3D 顶点毫米级实测校准）：
   * - 西侧台阶：x ∈ [-137.75, -135.25], y ∈ [-79.55, -76.25], z: 0 → 0.96m
   * - 东侧台阶：x ∈ [-131.65, -129.15], y ∈ [-79.55, -76.25], z: 0.96 → 0
   * - 折廊南北段：x ∈ [-135.45, -131.45], y ∈ [-114.2, -64.8], z: 0.96m
   * - 折廊东西段与八角亭：x ∈ [-179.5, -135.0], y ∈ [-120.8, -114.2], z: 0.96m
   */
  mingyuanCorridorElevation(x, y) {
    if (y >= -79.55 && y <= -76.25) {
      if (x >= -137.75 && x <= -135.25) {
        return 0.96 * clamp((x - (-137.75)) / 2.5, 0, 1);
      }
      if (x >= -131.65 && x <= -129.15) {
        return 0.96 * clamp(((-129.15) - x) / 2.5, 0, 1);
      }
    }
    if (x >= -135.45 && x <= -131.45 && y >= -114.2 && y <= -64.8) {
      return 0.96;
    }
    if (x >= -179.5 && x <= -135.0 && y >= -120.8 && y <= -114.2) {
      return 0.96;
    }
    return null;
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
        const inProvingZone = x >= -680 && x <= 120 && y >= 160 && y <= 440;
        const onRoofHeight = zRef >= 3.0;
        const upTol = onRoofHeight ? 0.78 : (inSunkenZone ? 0.45 : (inProvingZone ? Math.max(0.95, stepUp) : 0.55));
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
