import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildCampusIndex } from '../../src/world/campusIndex.js';
import { BIKE_STATIONS, MAP_FILTERS, SPAWN_POINT } from '../../src/world/constants.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));
const index = buildCampusIndex(meta);

describe('校园索引、搜索与室内视点', () => {
  it('索引 129 处 info、489 组 GeoJSON、14 处 7MA 停放点与 8 类筛选', () => {
    expect(index.sites.length).toBe(129);
    expect(index.data.features.length).toBe(489);
    expect(index.mapModel.stations.length).toBe(BIKE_STATIONS.length);
    expect(index.filters.length).toBe(MAP_FILTERS.length);
    expect(index.mapModel.roadLines.length).toBeGreaterThan(150);
    expect(index.mapModel.waterPolys.length).toBe(3);
  });

  it('别名搜索可找到图书馆、食堂档口与 1951 商铺', () => {
    expect(index.search('图书馆')[0].key).toBe('LIB');
    expect(index.search('肯德基')[0].name).toContain('肯德基');
    expect(index.search('凉皮肉夹馍')[0].type).toBe('stall');
    expect(index.search('长安夜市').length).toBeGreaterThan(0);
    expect(index.search('1951')[0].name).toContain('1951');
  });

  it('当前区域胶囊：出生点返回逸夫图书馆附近', () => {
    expect(index.zoneFor(SPAWN_POINT.x, SPAWN_POINT.y)).toContain('逸夫图书馆');
  });

  it('仅开放逸夫图书馆与四大食堂（5 栋）可进入室内', () => {
    for (const id of ['LIB', 'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4']) {
      expect(index.getIndoorAccess(id)).not.toBeNull();
    }
    expect(index.indoorAccess.size).toBe(5);
    for (const blocked of ['WMA', 'WX2', 'D21A', 'D21B', 'B1202005649']) {
      expect(index.getIndoorAccess(blocked)).toBeNull();
    }
    const dormHits = index.search('21 号公寓').filter(i => i.type === 'site');
    expect(dormHits.length).toBeGreaterThan(0);
    for (const item of dormHits) {
      expect(item.indoor).toBe(false);
      expect(item.subtitle).not.toContain('可进入室内');
    }

    const food = index.getIndoorView('FOOD3', { stopIndex: 1 });
    expect(food).not.toBeNull();
    expect(food.buildingName).toContain('采芹苑');
    expect(food.eye.every(Number.isFinite)).toBe(true);
  });

  it('地图分类筛选覆盖全部建筑，7MA 停放点单独提供', () => {
    const total = index.getSitesForFilter('all').length;
    const sum = ['landmark', 'teaching', 'dorm', 'dining', 'commercial', 'sports']
      .reduce((n, f) => n + index.getSitesForFilter(f).length, 0);
    expect(total).toBe(129);
    expect(sum).toBe(total);
  });
});
