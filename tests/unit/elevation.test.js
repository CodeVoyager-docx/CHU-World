import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ElevationField } from '../../src/world/elevation.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));
const field = new ElevationField(meta);
const data = meta.data;

describe('地面 / 彩虹桥 / 社区坡道 / 下沉商业街阶梯高程', () => {
  it('普通广场与道路地面高程为 0', () => {
    expect(field.sample(-3, 28)).toBe(0);
    expect(field.sample(800, 400)).toBe(0);
  });

  it('霓远桥 / 彩虹桥桥面沿中心线插值，覆盖带外回落普通地面', () => {
    const [a, b] = data.info.TECH1.bridgeWalk[0];
    const midX = (a[0] + b[0]) / 2;
    const midY = (a[1] + b[1]) / 2;
    expect(field.bridgeElevation(midX, midY)).toBeCloseTo((a[2] + b[2]) / 2, 4);
    expect(field.sample(midX, midY)).toBeCloseTo((a[2] + b[2]) / 2, 4);
    expect(field.bridgeElevation(midX, midY + 30)).toBeNull();
    expect(field.sample(midX, midY + 30)).toBe(0);
  });

  it('朝晖园西入口与鸿翔园东入口坡道高程可解析', () => {
    const east = field.communityElevation(338.5, 135.346);
    expect(east).not.toBeNull();
    expect(east).toBeGreaterThan(0.15);
    expect(east).toBeLessThan(2.4);
    const west = field.communityElevation(-651.5, 57.579);
    expect(west).not.toBeNull();
    expect(west).toBeGreaterThanOrEqual(0.312);
    expect(field.communityElevation(340, 300)).toBeNull();
  });

  it('鸿渐园 21 号楼下沉商业街三跑阶梯按踏步数下降为负高程', () => {
    const z = field.stairElevation(-1187.4, 117.7);
    expect(z).not.toBeNull();
    expect(z).toBeCloseTo(-1.548, 2);
    expect(z).toBeLessThan(0);
    expect(field.sample(-1187.4, 117.7)).toBeCloseTo(z, 5);
  });

  it('楼梯上方取反后回到桥面 datum 附近', () => {
    const m = data.info.D21A.market;
    const c = Math.cos(0.029), s = Math.sin(0.029);
    const u = m.top + 0.5, v = m.centre;
    const x = -1167 + c * u + s * v;
    const y = 106 - s * u + c * v;
    const z = field.stairElevation(x, y);
    expect(z).toBeCloseTo(m.datum, 2);
  });
});
