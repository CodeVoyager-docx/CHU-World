/**
 * 高度敏感多层高程场：地面 (0) / 彩虹桥（霓远桥）/ 社区坡道 / 鸿渐园 21 号楼下沉商业街阶梯。
 * 彻底修复桥下行走自动瞬移上彩虹桥的 bug：仅当角色当前高度已接近目标层时才会吸附。
 */

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export class ElevationField {
  constructor(metaOrData = null) {
    const data = metaOrData?.data ?? metaOrData ?? {};
    this.bridgePaths = data.info?.TECH1?.bridgeWalk ?? [];
    this.market = data.info?.D21A?.market ?? null;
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
        const width = a[3] + f * (b[3] - a[3]);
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

    // 朝晖园 7 号楼西入口：两跑 13 级台阶 + 0.923m 休息平台。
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

  /** 鸿渐园 21 号楼（生活荟）下沉商业街三跑阶梯、入口台阶与折返坡道。 */
  stairElevation(x, y) {
    const m = this.market;
    if (!m) return null;
    const lx = x + 1167;
    const ly = y - 106;
    const c = Math.cos(0.029);
    const s = Math.sin(0.029);
    const u = c * lx - s * ly;
    const v = s * lx + c * ly;

    if (Math.abs(v - m.centre) < m.half + 0.02 && u >= m.bottom - 1.85 && u <= m.top + 1.85) {
      let t = m.top - u;
      let n = 0;
      for (const steps of m.flights) {
        const len = m.run * steps;
        n += clamp(t, 0, len) / m.run;
        t -= len + m.landing;
      }
      return m.datum + ((m.lower - m.datum) * n) / m.steps;
    }
    if (u > m.front - 2.11 && u < m.front + 1.21 && v > -0.81 && v < 6.024) {
      return m.lower + (m.indoor - m.lower) * clamp((u - m.front + 0.566) / 0.614, 0, 1);
    }
    if (u > -43.67 && u < m.front && v > -10.51 && v < -8.196) {
      return m.lower + (m.indoor - m.lower) * clamp((-v - 8.757) / 0.621, 0, 1);
    }
    if (u > -36.411 && u < m.top && v > 15.12 && v < 18.22) {
      return m.lower + (m.indoor - m.lower) * clamp((v - 15.738) / 0.487, 0, 1);
    }
    const rampBase = m.rampBase;
    if (u > -38.936 && u < -36.279 && v > 7.86 && v < 13.83) {
      return m.lower + (rampBase - m.lower) * clamp((v - 9.556) / 0.646, 0, 1);
    }
    if (u > -43.254 && u < -38.936 && v > -2.97 && v < 13.83) {
      const mid = (m.datum + rampBase) / 2;
      const t = clamp((v - 0.019) / 10.1, 0, 1);
      if (v <= 0.019) return mid;
      if (u < -40.98) return mid + (m.datum - mid) * t;
      if (v > 10.119) return rampBase;
      return mid + (rampBase - mid) * t;
    }
    return null;
  }

  /**
   * 逸夫图书馆正面大台阶（实测原版 Item 0 三维网格）：
   * - 台阶 X 范围：[-13.50, 7.50]，Y 范围：[70.42, 81.15]，共 23 级离散踏步
   * - 每级踏宽 0.46652m、踏高 0.16875m，从 z=0.31m 阶梯升至 z=4.36m
   * - 二层入口大平台：x∈[-13.6, 7.6], y∈[81.15, 87.2]，恒定 z=4.36m（北侧由建筑外墙 y≈83.8~85.6 封口）
   */
  libraryStairElevation(x, y) {
    if (x < -13.6 || x > 7.6 || y < 69.95 || y > 87.2) return null;
    if (y < 70.42) return 0.31;
    if (y < 81.15) {
      const stepIdx = Math.min(23, Math.floor((y - 70.42) / 0.46652) + 1);
      return 0.31 + stepIdx * 0.16875;
    }
    return 4.36;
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

    const stair = this.stairElevation(x, y);
    const community = this.communityElevation(x, y);
    const libStair = this.libraryStairElevation(x, y);

    let best = 0;
    let hasNegativeStair = false;

    if (stair !== null) {
      if (stair < 0 && zRef <= 0.65) {
        best = stair;
        hasNegativeStair = true;
      } else if (stair <= ceiling && (stair <= 0.35 || Math.max(zRef, prevZ) >= stair - 1.15)) {
        best = Math.max(best, stair);
      }
    }

    if (community !== null && !hasNegativeStair) {
      // 关键防瞬移规则：高架桥面（>0.35m）只有当角色已经在接近桥面高度时才能吸附。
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

    return best;
  }

  groundAt(x, y, currentZ = 0, options = {}) {
    return this.sample(x, y, currentZ, options);
  }
}

export function createElevationField(metaOrData) {
  return new ElevationField(metaOrData);
}
