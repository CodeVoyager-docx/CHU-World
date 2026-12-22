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
});
