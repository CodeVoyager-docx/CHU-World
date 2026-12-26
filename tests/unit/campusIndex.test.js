import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildCampusIndex } from '../../src/world/campusIndex.js';
import { createCollisionWorld, pointInPolygon } from '../../src/physics/collision.js';
import { IndoorManager } from '../../src/world/indoorManager.js';
import { BIKE_STATIONS, MAP_FILTERS, SPAWN_POINT } from '../../src/world/constants.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));
const index = buildCampusIndex(meta);

describe('校园索引、搜索与室内视点', () => {
  it('索引 130 处 info（含明远创客咖啡）、489 组 GeoJSON、14 处 7MA 停放点与 9 类筛选', () => {
    expect(index.sites.length).toBe(130);
    expect(index.byId.get('MAKER_CAFE')?.name).toBe('明远创客咖啡');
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

  it('开放 50+ 栋校园建筑（含图书馆/食堂/全部教学楼/21A&21B 宿舍/创客咖啡）可进入室内', () => {
    for (const id of ['LIB', 'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4', 'WMA', 'WX2', 'WH1', 'D21A', 'D21B', 'MAKER_CAFE']) {
      expect(index.getIndoorAccess(id), id).not.toBeNull();
    }
    expect(index.indoorAccess.size).toBeGreaterThanOrEqual(50);

    const food = index.getIndoorView('FOOD3', { stopIndex: 1 });
    expect(food).not.toBeNull();
    expect(food.buildingName).toContain('采芹苑');
    expect(food.eye.every(Number.isFinite)).toBe(true);
  });

  it('凹形/C 形教学楼与宿舍所有门洞的 spawn 均严格位于本建筑轮廓内、out 位于轮廓外', () => {
    const collision = createCollisionWorld(meta.data);
    const im = new IndoorManager(null, index, collision);
    for (const sid of ['WX1', 'WX2', 'WX3', 'WX4', 'WH1', 'WH2', 'D21A', 'D21B']) {
      const site = index.byId.get(sid);
      const doors = im.getDoorsForSite(sid);
      expect(doors.length, sid).toBeGreaterThanOrEqual(1);
      for (const d of doors) {
        expect(pointInPolygon(d.spawnX, d.spawnY, site.polygon), `${d.doorId} spawn in ${sid}`).toBe(true);
        expect(pointInPolygon(d.outX, d.outY, site.polygon), `${d.doorId} out outside ${sid}`).toBe(false);
      }
      const fl = im.getBuildingFloors(sid);
      const def = fl.floors[fl.defaultIndex];
      expect(pointInPolygon(def.x, def.y, site.polygon), `${sid} default floor in poly`).toBe(true);
      // 严禁出现重复楼层号（如两个 1F 按钮）
      const levels = fl.floors.map(f => f.level);
      expect(new Set(levels).size, `${sid} duplicate floor levels: ${levels}`).toBe(levels.length);
    }
    // 21A / 21B 仅保留唯一真实正门（北门 / 南门），且移除 B1 逻辑层级避免与地下商业街冲突
    const im2 = new IndoorManager(null, index, createCollisionWorld(meta.data));
    expect(im2.getDoorsForSite('D21A').length).toBe(1);
    expect(im2.getDoorsForSite('D21A')[0].label).toContain('北正门');
    expect(im2.getDoorsForSite('D21B').length).toBe(1);
    expect(im2.getDoorsForSite('D21B')[0].label).toContain('南正门');
    expect(im2.getBuildingFloors('D21A').floors.some(f => f.level < 0)).toBe(false);
    expect(im2.getBuildingFloors('D21B').floors.some(f => f.level < 0)).toBe(false);
    expect(im2.findEnterableSiteContaining(-1185, 105, -5.188)).toBeNull();
    // WH1 鸿远一区默认进 1F 共享研讨区，不直接掉进实验机房；北正门朝南 / 西侧门朝东
    const wh1 = im2.getBuildingFloors('WH1');
    expect(wh1.floors[wh1.defaultIndex].name).not.toContain('实验机房');
    const wh1Doors = im2.getDoorsForSite('WH1');
    expect(wh1Doors.find(d => d.doorId === 'WH1-main')?.inYaw).toBeCloseTo(Math.PI, 4);
    expect(wh1Doors.find(d => d.doorId === 'WH1-west')?.inYaw).toBeCloseTo(Math.PI / 2, 4);
    // WX3 修远三区默认进 1F 共享大厅（而非原分组研讨室）
    const wx3 = im2.getBuildingFloors('WX3');
    expect(wx3.floors[wx3.defaultIndex].name).toContain('共享大厅');
    // 全部 12 栋教学楼实测大门 returnPos 必须严格落在建筑外且经过 _isVerifiedDoor 校验
    for (const tid of ['WX1', 'WX2', 'WX3', 'WX4', 'WH1', 'WH2', 'WMA', 'WMB', 'WMC', 'WMD', 'WME', 'WT']) {
      const site = index.byId.get(tid);
      const md = im2.getEntranceBySiteId(tid);
      expect(md, tid).toBeTruthy();
      expect(im2._isVerifiedDoor(md), `${tid} mainDoor verified`).toBe(true);
      expect(pointInPolygon(md.returnPos.x, md.returnPos.y, site.polygon), `${tid} returnPos outside`).toBe(false);
    }
    // #9：1951 商业街 1 号楼 2F walkPolygon 严格收紧至二层玻璃大门内真实封闭室（排除二层露天连桥 x=425, y=336）
    const shop1 = im2.getBuildingFloors('B1202005649');
    const shop2f = shop1?.floors?.find(f => f.level === 2);
    expect(shop2f).toBeTruthy();
    expect(pointInPolygon(shop2f.x, shop2f.y, shop2f.walkPolygon)).toBe(true);
    expect(pointInPolygon(425, 336, shop2f.walkPolygon)).toBe(false);
    // v5 无缝进出：准确识别体育馆 / 修远一区 / 修远三区 / 修远四区真实楼内坐标与外部距离
    expect(im2.findEnterableSiteContaining(-1070, -142)?.id).toBe('GYM');
    for (const sid of ['WX1', 'WX3', 'WX4']) {
      const d = im2.getDoorsForSite(sid)[0];
      expect(im2.findEnterableSiteContaining(d.spawnX, d.spawnY)?.id, sid).toBe(sid);
    }
    const gymSite = index.byId.get('GYM');
    expect(im2.distanceOutsideSite(-1070, -142, gymSite)).toBe(0);
    expect(im2.distanceOutsideSite(-1000, -142, gymSite)).toBeGreaterThan(20);

    // 门槛线回归验证：在采芹园/图书馆/21A/鸿远门外 1.0m~2.0m 靠近时绝不提前吸入，真正走到门槛线才进入
    const food3Main = im2.getDoorsForSite('FOOD3').find(d => d.doorId === 'FOOD3-south');
    const food3Sw = im2.getDoorsForSite('FOOD3').find(d => d.doorId === 'FOOD3-sw-side');
    for (const d of [food3Main, food3Sw, im2.getDoorsForSite('LIB')[0], im2.getDoorsForSite('D21A')[0], im2.getDoorsForSite('WH1')[0]]) {
      const inX = Math.sin(d.inYaw), inY = Math.cos(d.inYaw);
      const farOutside = { x: d.lineX - inX * 1.1, y: d.lineY - inY * 1.1, z: d.outZ, vx: inX * 1.5, vy: inY * 1.5, heading: d.inYaw };
      expect(im2.checkAutoEnter(farOutside, 1.5), `${d.doorId} should not trigger 1.1m outside`).toBeNull();
      const atLine = { x: d.lineX + inX * 0.1, y: d.lineY + inY * 0.1, z: d.outZ, vx: inX * 1.5, vy: inY * 1.5, heading: d.inYaw };
      expect(im2.checkAutoEnter(atLine, 1.5)?.doorId, `${d.doorId} should trigger at threshold`).toBe(d.doorId);
    }
  });

  it('地图分类筛选覆盖全部建筑（130），7MA 停放点与通勤车路线单独提供', () => {
    const total = index.getSitesForFilter('all').length;
    const sum = ['landmark', 'teaching', 'dorm', 'dining', 'commercial', 'sports']
      .reduce((n, f) => n + index.getSitesForFilter(f).length, 0);
    expect(total).toBe(130);
    expect(sum).toBe(total);
  });
});
