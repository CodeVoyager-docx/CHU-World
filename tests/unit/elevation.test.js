import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createElevationField } from '../../src/world/elevation.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));
const elev = createElevationField(meta.data);

describe('高度敏感多层高程场（根治彩虹桥自动传送）', () => {
  it('普通广场地面返回 0', () => {
    expect(elev.sample(-3, 28, 0)).toBe(0);
    expect(elev.sample(18, 22, 0)).toBe(0);
  });

  it('彩虹桥下方 z=0 行走/骑车/开车绝不会瞬移上桥（保持 0）', () => {
    const paths = meta.data.info.TECH1.bridgeWalk;
    let tested = 0;
    for (const path of paths) {
      for (const pt of path) {
        if (pt[2] > 3.0) {
          const under = elev.sample(pt[0], pt[1], 0);
          expect(under).toBe(0);
          const onBridge = elev.sample(pt[0], pt[1], pt[2]);
          expect(onBridge).toBeGreaterThan(2.5);
          tested++;
        }
      }
    }
    expect(tested).toBeGreaterThan(0);
  });

  it('21 号楼下沉商业街阶梯支持从地面平滑下沉', () => {
    const z = elev.stairElevation(-1202, 106);
    expect(z === null || Number.isFinite(z)).toBe(true);
    expect(elev.sample(-1199.4, 115.2, 0)).toBeLessThanOrEqual(0);
  });

  it('逸夫图书馆真实离散大台阶（y=70.42→81.15→84.5）逐级贴合、侧向不悬空、平台不瞬移', () => {
    // 台阶脚：y=70.0 基座 z=0.31m
    let curZ = elev.sample(-3, 70.0, 0);
    expect(curZ).toBeCloseTo(0.31, 2);

    // 上行：逐级离散踏步（每步约 0.169m，绝不超过 0.5m），跨过 y=81.15 抵达 4.36m 平台
    for (let y = 70.45; y <= 81.25; y += 0.45) {
      const nextZ = elev.sample(-3, y, curZ);
      expect(nextZ).toBeGreaterThanOrEqual(curZ);
      expect(nextZ - curZ).toBeLessThan(0.5);
      curZ = nextZ;
    }
    curZ = elev.sample(-3, 81.25, curZ);
    expect(curZ).toBeCloseTo(4.36, 2);

    // 二层入口平台：从台阶顶走上保持 4.36m（门墙 y≈85.3 仍在平台内）
    expect(elev.sample(-3, 84.2, 4.36)).toBeCloseTo(4.36, 2);
    expect(elev.sample(-3, 85.0, 4.36)).toBeCloseTo(4.36, 2);

    // 下行：从平台走下台阶单步 |Δz| < 0.5m
    let downZ = elev.sample(-3, 82.0, 4.36);
    for (let y = 81.5; y >= 69.5; y -= 0.45) {
      const nextZ = elev.sample(-3, y, downZ);
      expect(Math.abs(nextZ - downZ)).toBeLessThan(0.5);
      downZ = nextZ;
    }
    expect(downZ).toBeCloseTo(0, 2);

    // 台阶带外侧 x=-20 沿 y 上行始终为 0，且不会瞬移到 4.36m
    for (let y = 55; y <= 85; y += 2) {
      expect(elev.sample(-20, y, 0)).toBe(0);
    }
    expect(elev.sample(-3, 84.2, 0)).toBe(0);
  });
});
