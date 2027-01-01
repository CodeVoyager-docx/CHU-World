import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createElevationField } from '../../src/world/elevation.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));
const elev = createElevationField(meta.data);

describe('高度敏感多层高程场（彩虹桥 / 图书馆平滑台阶 / 折廊台阶 / 21A 地下广场保底）', () => {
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
          expect(elev.sample(pt[0], pt[1], 0)).toBe(0);
          expect(elev.sample(pt[0], pt[1], pt[2])).toBeGreaterThan(2.5);
          tested++;
        }
      }
    }
    expect(tested).toBeGreaterThan(0);
  });

  it('社区西梯前坪按真实凸条取高，首级之后仍平滑上楼', () => {
    const field = createElevationField(meta.data);
    field.floorBvh = { floorReady: true, sampleWalkableFloor: () => .212 };
    expect(field.sample(332.5, 132.82, .154)).toBeCloseTo(.212, 3);
    expect(field.placementZ(332.5, 137.66)).toBeCloseTo(.212, 3);
    expect(field.sample(334.036, 135.346, .154)).toBeCloseTo(.154, 3);
    expect(field.sample(335, 135.346, .58)).toBeGreaterThan(.6);
  });

  it('21 号楼下沉商业街：走下阶梯后进入下沉广场稳定保持 -5.188m 不跳回 0', () => {
    const m = meta.data.info.D21A.market;
    expect(m).toBeTruthy();
    const c = Math.cos(0.029), s = Math.sin(0.029);
    const toWorld = (u, v) => [-1167 + c * u + s * v, 106 - s * u + c * v];

    // 阶梯底端衔接与整个下沉庭院主体区域
    const bottomPt = toWorld(-33.0, m.centre);
    expect(elev.sample(bottomPt[0], bottomPt[1], -4.8)).toBeCloseTo(m.lower, 2);

    const plazaPt = toWorld(-36.5, 4.0);
    expect(elev.sample(plazaPt[0], plazaPt[1], m.lower)).toBeCloseTo(m.lower, 2);

    const widePt = toWorld(-24.0, -4.0);
    expect(elev.sample(widePt[0], widePt[1], m.lower)).toBeCloseTo(m.indoor, 2);

    // 上层草坪地面跳跃绝不误吸到负高程（露天天井外区域）
    expect(elev.sample(-1160, 108, 0.5)).toBe(0);
    // 露天天井内（含图四阶梯南缘天井）即使从 z=0 跳栏杆也无条件返回 m.lower (-5.188m)
    const pitPt = toWorld(-35.0, 4.0);
    expect(elev.sample(pitPt[0], pitPt[1], 0.4)).toBeCloseTo(m.lower, 2);
    const stairSouthPit = toWorld(-24.0, 9.0);
    expect(elev.sample(stairSouthPit[0], stairSouthPit[1], 0.4)).toBeCloseTo(m.lower, 2);
    // 地下书廊东侧 (u=10) 行走/跳跃绝不闪退回 z=0
    const eastB1 = toWorld(10.0, 2.0);
    expect(elev.sample(eastB1[0], eastB1[1], -4.2, { prevZ: -4.9 })).toBeCloseTo(m.indoor, 2);
  });

  it('明远湖折廊东西新台阶与廊面 (0.96m) 毫米级咬合平滑连续', () => {
    let curZ = 0;
    for (let x = -137.75; x <= -135.25; x += 0.3) {
      const nextZ = elev.sample(x, -77.9, curZ);
      expect(nextZ).toBeGreaterThanOrEqual(curZ);
      expect(nextZ - curZ).toBeLessThan(0.2);
      curZ = nextZ;
    }
    expect(elev.sample(-133.5, -77.9, curZ)).toBeCloseTo(0.96, 2);
    expect(elev.sample(-133.5, -100.0, 0.96)).toBeCloseTo(0.96, 2);
    expect(elev.sample(-150.0, -117.5, 0.96)).toBeCloseTo(0.96, 2);
    // 从东侧台阶平稳回到地面 0
    expect(elev.sample(-129.15, -77.9, 0.2)).toBeCloseTo(0, 2);
    // 西端八角亭檐下的南北引道在岸上，0.12 m 路面不能突然吸上 0.96 m 的甲板。
    for (const y of [-114.3, -115.2, -121.3]) {
      expect(elev.sample(-169.4, y, 0.12)).toBe(0);
    }
    expect(elev.sample(-169.4, -119.9, 0.96)).toBeCloseTo(0.96, 2);
    // 廊下水面不吸附
    expect(elev.sample(-133.5, -100.0, 0)).toBe(0);
  });

  it('逸夫图书馆正面平滑坡道大台阶（消除逐级跳高抖动）', () => {
    let curZ = elev.sample(-3, 70.42, 0);
    expect(curZ).toBeCloseTo(0.31, 2);
    for (let y = 70.6; y <= 81.15; y += 0.4) {
      const nextZ = elev.sample(-3, y, curZ);
      expect(nextZ).toBeGreaterThanOrEqual(curZ);
      expect(nextZ - curZ).toBeLessThan(0.22);
      curZ = nextZ;
    }
    expect(elev.sample(-3, 84.2, curZ)).toBeCloseTo(4.36, 2);
    expect(elev.sample(-20, 75, 0)).toBe(0);
  });
});
