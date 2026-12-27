import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4 } from 'three';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { CampusLifeManager } from '../../src/entities/campusLifeManager.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { createCollisionWorld, sampleDryDeck } from '../../src/physics/collision.js';
import { createBikeState, createPlayerState, stepBike, stepWalk } from '../../src/physics/movement.js';
import { decodeChunk } from '../../src/world/assetLoader.js';
import { createElevationField } from '../../src/world/elevation.js';
import { buildCorridorBvhTriangles, getCorridorCornerSamples } from '../../src/world/mingyuanCorridorCurve.js';

const read = file => readFileSync(new URL('../../public/assets/' + file, import.meta.url));
const meta = JSON.parse(gunzipSync(read('meta.json.gz')));
const bvh = new BvhWorldCollider();
const collision = createCollisionWorld(meta);
const elevation = createElevationField(meta);
const [south, north] = meta.data.features.find(f => f.id === 1208298164).geometry.coordinates;
const bridgePoint = t => south.map((v, i) => v + (north[i] - v) * t);
let life;

beforeAll(() => {
  let first = 0;
  for (const { file, last } of JSON.parse(read('manifest.json')).geo) {
    if (first <= 595 && last >= 585) {
      decodeChunk(gunzipSync(read(file)), meta.items, first, last, (spec, xyz, colors, ind) => {
        // 这六个合批网格只有一个无旋转、无缩放的实例。
        if (![585, 586, 592, 593, 594, 595].includes(meta.items.indexOf(spec))) return;
        bvh.addSpecMesh(spec, xyz, ind, [new Matrix4().makeTranslation(...spec.c)], colors);
      });
    }
    first = last + 1;
  }
  const corridor = buildCorridorBvhTriangles();
  bvh.addRawFloorTriangles(corridor.floorTriangles);
  bvh.addRawTriangles(corridor.wallTriangles);
  bvh.build();
  collision.attachBvh(bvh);
  elevation.attachFloorBvh(bvh);
  life = new CampusLifeManager(null, collision, elevation);
});
afterAll(() => bvh.dispose());

function checkPassage(x, y, z) {
  const pos = collision.resolvePoint(x, y, 0.34, undefined, z);
  expect(pos.hit, '碰撞坐标 ' + [x, y, z]).toBe(false);
  expect(life.findPoolContaining(x, y, z)).toBeNull();
}

it.each([1, -1])('修远湖景观桥 25 点连续采样，含两端低于 0.55m 的引桥，方向 %i', sign => {
  let z = 0;
  for (let i = 0; i <= 24; ++i) {
    const [x, y] = bridgePoint(sign === 1 ? i / 24 : 1 - i / 24);
    z = elevation.sample(x, y, z);
    expect(sampleDryDeck(bvh, x, y, z)).toBeCloseTo(z, 2);
    if (i === 0 || i === 24) expect(z).toBeCloseTo(0.24, 2);
    if (i === 12) expect(z).toBeCloseTo(1.09, 2);
    checkPassage(x, y, z);
    if (collision.containsWater(x, y)) expect(life.findSwimEntry(x, y, z)).toBeNull();
  }
});

it.each(['walk', 'run', 'bike', 'ebike'])('%s 按 60Hz 真实物理从岸上双向过桥，全程无推回或误入水', kind => {
  for (const sign of [1, -1]) {
    const yaw = Math.atan2((north[0] - south[0]) * sign, (north[1] - south[1]) * sign);
    const riding = kind.endsWith('bike');
    const start = bridgePoint(sign > 0 ? -0.08 : 1.08);
    const target = sign > 0 ? north : south;
    const state = (riding ? createBikeState : createPlayerState)(...start, 0, yaw);
    const input = { forward: 1, yaw, isEbike: kind === 'ebike', run: kind !== 'walk' };
    let peak = 0;
    let frames = 0;
    while ((state.y - target[1]) * sign < 1.2 && frames++ < 600) {
      if (riding) stepBike(state, input, 1 / 60, collision, elevation);
      else stepWalk(state, input, 1 / 60, collision, elevation, { allowJumpIntoWater: true });
      peak = Math.max(peak, state.z);
      if (state.waterHit || state.wallHit || life.findPoolContaining(state.x, state.y, state.z)) {
        throw new Error('过桥中断 ' + [state.x, state.y, state.z]);
      }
    }
    expect(frames).toBeLessThan(600);
    expect(peak).toBeCloseTo(1.09, 2);
    expect(state.z).toBeCloseTo(0, 2);
  }
});

it('修远湖亲水台阶与明远湖折廊直线及弯道可通行', () => {
  for (let y = -170.5; y <= -164.5; y += 0.5) {
    const z = elevation.sample(-385, y, 0);
    expect(z).toBeCloseTo(0.5, 2);
    checkPassage(-385, y, z);
  }
  for (let y = -87; y > -110; y--) checkPassage(-133.45, y, 0.96);
  for (const { x, y } of getCorridorCornerSamples()) checkPassage(x, y, 0.96);
  for (let x = -144; x >= -170; x--) checkPassage(x, -117.5, 0.96);
});

it.each([[-385.085, -178.32], [-124.701, -115.239], [164.868, -132.364]])(
  '三处真水面 (%f, %f) 无可站立地板，步行拦截，落水后可游泳', (x, y) => {
    expect(bvh.sampleWalkableFloor(x, y, 0)).toBeNull();
    expect(sampleDryDeck(bvh, x, y, 0)).toBeNull();
    expect(collision.resolvePoint(x, y, 0.32).waterHit).toBe(true);
    expect(life.findPoolContaining(x, y, 0)?.kind).toBe('swim-enter');
  },
);
