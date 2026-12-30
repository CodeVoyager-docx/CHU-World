import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createCollisionWorld, pointInPolygon } from '../../src/physics/collision.js';
import { decodeChunk } from '../../src/world/assetLoader.js';
import { buildCampusIndex } from '../../src/world/campusIndex.js';
import { IndoorManager } from '../../src/world/indoorManager.js';
import { alignBuilding, buildArchitecture } from '../../src/world/architecture/campus.js';
import { pairPoint } from '../../src/world/architecture/dormLayout.js';
import { alignCampusLayout, HALL, TIANXING } from '../../src/world/architecture/layout.js';

const root = new URL('../../public/assets/', import.meta.url);
const bytes = name => readFileSync(new URL(name, root));
const meta = JSON.parse(gunzipSync(bytes('meta.json.gz')));
const { data, items } = meta;
alignCampusLayout(data);
const index = buildCampusIndex(meta);
const indoor = new IndoorManager(null, index, null);
const doors = id => indoor.getDoorsForSite(id);
const item = name => items.find(s => s.name === name);
const instances = name => alignBuilding(item(name))[0].t;

function checkMesh(spec, xyz, colors, ind) {
  expect(xyz.length, spec.name).toBe(spec.n * 3);
  expect(colors.length, spec.name).toBe(spec.n * 4);
  expect(spec.cuts).toHaveLength(6);
  expect(spec.cuts.every((n, i, list) => n % 3 === 0 && n >= (list[i - 1] ?? 0)), spec.name).toBe(true);
  expect(spec.cuts.at(-1)).toBe(ind.length);
  expect(xyz.every(Number.isFinite), spec.name).toBe(true);
  expect(ind.every(i => i < spec.n), spec.name).toBe(true);
}

describe('建筑、地图与通行共用校准数据', () => {
  it('服务大厅的入口、弧形外墙和三层回廊对齐，冷凝机全部回到屋面', () => {
    const levels = indoor.getBuildingFloors('SVC').floors;
    expect(levels.map(f => +f.z.toFixed(2))).toEqual([0.31, 5.29, 9.48]);
    const [d] = doors('SVC');
    expect(Math.hypot(d.lineX - HALL.x, d.lineY - HALL.y)).toBeCloseTo(HALL.front, 3);
    expect(pointInPolygon(d.inX, d.inY, index.byId.get('SVC').polygon)).toBe(true);
    expect(pointInPolygon(d.outX, d.outY, index.byId.get('SVC').polygon)).toBe(false);
    const fans = instances('屋面 · 双风扇冷凝机').filter(([x, y]) => pointInPolygon(x, y, levels[0].walkPolygon));
    expect(fans).toHaveLength(4);
    expect(fans.every(t => t[2] === HALL.roof)).toBe(true);
  });

  it('艺术中心东西两侧各开两道高门，公路学院和修远二区入口对准门洞', () => {
    expect(doors('ART')).toHaveLength(4);
    expect(doors('ART').filter(d => d.inYaw > 0)).toHaveLength(2);
    expect(doors('ART').every(d => d.inZ === 1.16 && d.seamlessInPlace)).toBe(true);
    expect(doors('ROAD').map(d => d.label)).toEqual(['东门厅正门', '南门']);
    expect(doors('ROAD')[0].inX).toBeLessThan(doors('ROAD')[0].lineX);
    expect(doors('WX2').find(d => d.isMain).lineY).toBeCloseTo(87.36, 1);
    expect(index.search('大学生活动中心')[0].key).toBe('ART');
    expect(index.search('公路交通博物馆')[0].key).toBe('B255892814');
  });

  it('明远分区与图文教室可搜索，双扇门仅允许从玻璃门口原地进入', () => {
    for (const [query, id] of [['明远一区', 'WMA'], ['明远2区', 'WMB'], ['明远教学楼三区', 'WMC'],
      ['WM4区', 'WMD'], ['图书馆东侧楼', 'WT'], ['明远B栋', 'WMB'], ['修远二区', 'WX2'],
      ['修远4区', 'WX4'], ['鸿远二区', 'WH2']]) {
      expect(index.search(query)[0]?.key).toBe(id);
    }
    for (const id of ['WMA', 'WMB', 'WMC', 'WMD', 'WX1', 'WX2', 'WX3', 'WX4', 'WH2', 'WT']) {
      const d = doors(id).find(d => d.isMain);
      const vx = Math.sin(d.inYaw), vy = Math.cos(d.inYaw);
      const enter = (across, along) => indoor.checkAutoEnter({
        x: d.lineX + vy * across + vx * along, y: d.lineY - vx * across + vy * along,
        z: 0.31, vx, vy,
      }, 1);
      expect(enter(0, -0.12), id).toBeNull();
      expect(enter(0.42, 0.02)?.siteId, id).toBe(id);
      expect(enter(1.25, 0.02), id).toBeNull();
      expect(d.seamlessInPlace, id).toBe(true);
      expect(d.exemptHalfW, id).toBeLessThanOrEqual(0.86);
    }
  });

  it('地图传送落在真实正门的朝外轴线上，体育场和南门看向正立面', () => {
    const world = createCollisionWorld(data);
    const im = new IndoorManager(null, index, world);
    const ids = ['ART', 'SVC', 'LIB', 'ROAD', 'GYM', 'SWIM', 'FOOD1', 'FOOD2', 'FOOD3', 'FOOD4',
      'WMA', 'WMB', 'WMC', 'WMD', 'WME', 'WX1', 'WX2', 'WX3', 'WX4', 'WH1', 'WH2', 'WT',
      'D14', 'D15', 'D21A', 'D21B', 'D23A', 'D23B'];
    for (const id of ids) {
      const d = im.getEntranceBySiteId(id);
      const spot = im.getMapArrival(id);
      expect(spot, id).not.toBeNull();
      const dx = d.lineX - spot.x, dy = d.lineY - spot.y;
      expect(spot.facingYaw, id).toBe(d.inYaw);
      expect(dx * Math.cos(d.inYaw) - dy * Math.sin(d.inYaw), id).toBeCloseTo(0, 4);
      expect(dx * Math.sin(d.inYaw) + dy * Math.cos(d.inYaw), id).toBeGreaterThanOrEqual(2.5);
      expect(Math.hypot(dx, dy), id).toBeLessThan(15);
      expect(world.isSafe(spot.x, spot.y, 1.8), id).toBe(true);
    }
    for (const id of ['EAST', 'SOUTH']) {
      const spot = world.findSafeEntranceForSite(index.byId.get(id), 1.8);
      expect(spot.source).toBe('outside');
      expect(world.isSafe(spot.x, spot.y, 1.8)).toBe(true);
    }
  });

  it('传送落点被灌木或单车占据时沿轴线重选，全部受阻后回退到校道', () => {
    const world = createCollisionWorld(data);
    const im = new IndoorManager(null, index, world);
    const first = im.getMapArrival('SVC');
    const door = im.getEntranceBySiteId('SVC');
    const distance = p => Math.hypot(p.x - door.lineX, p.y - door.lineY);
    world.setObstacle('shrub', first.x, first.y, 0.42, true, 'bush');
    const second = im.getMapArrival('SVC');
    expect(distance(second)).toBeLessThan(distance(first) - 2);
    world.setObstacle('bike', second.x, second.y, 16, true, 'bike');
    expect(im.getMapArrival('SVC')).toBeNull();
    expect(im.getMapArrival('D11')).toBeNull();
  });

  it('树蕙园中轴线无残留树影，离线资源表与实际阴影图一致', () => {
    const manifest = JSON.parse(bytes('manifest.json'));
    const name = manifest.binary.occl;
    const packed = bytes(name);
    expect(packed.byteLength).toBe(manifest.sizes[name]);
    const map = gunzipSync(packed);
    const { size: [width, height], v: [ox, oy, scale] } = meta.shadow;
    expect(map.byteLength).toBe(2 * width * height);
    for (const [x, y] of [[501, 44], [505, 38], [510, 33]]) {
      const pixel = Math.floor((x - ox) * scale) + width * Math.floor((y - oy) * scale);
      const z = map.readUInt16LE(2 * pixel) / 128;
      expect(z).toBeGreaterThan(0);
      expect(z).toBeLessThan(0.5);
    }
  });

  it('23 号两座和共享门厅是建筑，西侧院落不再被旧地块填满', () => {
    const built = (x, y) => index.mapModel.buildingPolys.some(poly => pointInPolygon(x, y, poly));
    expect(built(568, 326) && built(568, 376) && built(585, 350)).toBe(true);
    expect(built(566, 350)).toBe(false);
  });

  it('树蕙园首层 15 个档口与导览机位同步移动，重复加载不累加偏移和景点', () => {
    const stalls = Object.values(data.stalls).filter(s => s.key === 'FOOD1' && s.level === 1);
    expect(stalls).toHaveLength(15);
    const original = JSON.stringify(stalls);
    alignCampusLayout(data);
    expect(JSON.stringify(stalls)).toBe(original);
    expect(data.stops.filter(s => s.name.includes('天行健餐厅 · 商业街入口'))).toHaveLength(1);
    const positions = items.filter(s => s.name.startsWith('树蕙园 1F · ')).flatMap(s => instances(s.name));
    for (const { name, target: [x, y] } of stalls) {
      expect(positions.some(([a, b]) => Math.hypot(a - x, b - y) < 0.01), name).toBe(true);
    }
    expect(doors('FOOD1')).toHaveLength(6);
    expect(doors('FOOD1').filter(d => d.inZ > 4)).toHaveLength(2);
  });

  it('天行健玻璃门以斜边为门槛，门外广场不判定为室内', () => {
    const poly = index.byId.get('FOOD4').polygon;
    const [d] = doors('FOOD4');
    expect(doors('FOOD4')).toHaveLength(1);
    expect(pointInPolygon(d.outX, d.outY, poly)).toBe(false);
    expect(pointInPolygon(d.inX, d.inY, poly)).toBe(true);
    expect(indoor.getBuildingFloors('FOOD4').floors.map(f => f.level)).toEqual([1, 2]);
    expect(d.lineX).toBeCloseTo(382.125);
    expect(d.lineY).toBeCloseTo(403.99);
  });

  it('朝晖 14、15 号的门线、房间、寝具与空调外机都跟随首层开间', () => {
    expect(index.search('14号宿舍')[0].key).toBe('D14');
    expect(index.search('23号公寓').slice(0, 2).map(item => item.key)).toEqual(['D23A', 'D23B']);
    expect(index.search('15号楼')[0].key).toBe('D15');
    expect(index.search('东门')[0].key).toBe('GEAST');
    expect(index.search('乾健游泳馆')[0].key).toBe('SWIM');
    expect(index.search('乾健 · 游泳馆')[0].type).toBe('view');
    const furniture = items.filter(s => s.name.startsWith('居住单元 · east ')).flatMap(s => instances(s.name));
    const grilles = items.filter(s => s.name.startsWith('外机细部 · 护网与铜管 ')).flatMap(s => instances(s.name));
    for (const id of ['D14', 'D15']) {
      const [d] = doors(id);
      const site = index.byId.get(id);
      const near = (u, v) => {
        const [a, b] = pairPoint(id, u, v);
        return ([x, y]) => Math.hypot(x - a, y - b) < 0.02;
      };
      expect(doors(id)).toHaveLength(1);
      expect(near(0.61, -5.48)([d.lineX, d.lineY])).toBe(true);
      expect(pointInPolygon(d.inX, d.inY, site.polygon)).toBe(true);
      expect(pointInPolygon(d.outX, d.outY, site.polygon)).toBe(false);
      expect(indoor.getBuildingFloors(id).floors).toHaveLength(6);
      const rooms = data.rooms.filter(r => r[0] === id && r[1] === 1).map(r => r.slice(3));
      for (const set of [rooms, furniture.filter(r => r[8] === 1)]) {
        expect(set.some(near(0.61, 2.83))).toBe(false);
        expect(set.filter(near(26.23, 2.83))).toHaveLength(1);
      }
      const ground = grilles.filter(r => r[2] === 0.31);
      expect(ground.some(near(-0.02, -4.63))).toBe(false);
      expect(ground.filter(near(25.6, -4.63))).toHaveLength(1);
      expect(furniture.some(r => r[8] === 2 && near(0.61, 2.83)(r))).toBe(true);
    }
  });

  it('乾健两馆六道门对齐门槛，独立保存看台导览高度', () => {
    for (const id of ['GYM', 'SWIM']) {
      const site = index.byId.get(id);
      const [floor] = indoor.getBuildingFloors(id).floors;
      expect(doors(id)).toHaveLength(3);
      expect(floor.z).toBeCloseTo(0.31, 3);
      expect(floor.tourZ).toBeCloseTo(id === 'GYM' ? 0.877 : 2.37);
      expect(pointInPolygon(floor.x, floor.y, site.polygon)).toBe(true);
      for (const d of doors(id)) {
        expect(d.inZ).toBe(floor.z);
        expect(pointInPolygon(d.inX, d.inY, site.polygon)).toBe(true);
        expect(pointInPolygon(d.outX, d.outY, site.polygon)).toBe(false);
      }
    }
  });

  it('只替换东看台后方的球场，保留南侧及西区篮球场', () => {
    expect(instances('运动场 · basketball 1')).toHaveLength(0);
    expect(instances('运动场 · basketball 0')).toHaveLength(8);
    expect(instances('运动场 · basketball 2')).toHaveLength(10);
    expect(instances('运动场 · badminton 0')).toHaveLength(item('运动场 · badminton 0').t.length + 18);
    expect(index.featureById.get(1194050483).properties.sport).toContain('badminton');
  });
});

describe('真实几何与分级索引', () => {
  it('新增建筑均有合法局部坐标、索引和包围球，九门号码和看台标语齐全', () => {
    const specs = [];
    const signs = buildArchitecture((spec, xyz, colors, ind) => {
      specs.push(spec);
      checkMesh(spec, xyz, colors, ind);
      let max = 0;
      for (let i = 0; i < xyz.length; i += 3) max = Math.max(max, Math.hypot(xyz[i], xyz[i + 1], xyz[i + 2]));
      expect(max).toBeLessThanOrEqual(spec.r + 1e-4);
    }, meta);
    const dorms = specs.filter(s => s.name.includes('楼梯间分格')).flatMap(s => s.t);
    expect(dorms).toHaveLength(13);
    expect(specs.filter(s => s.name.startsWith('明远 '))).toHaveLength(4);
    expect(signs.map(s => s.text).join('')).toContain('B明远教学楼C明远教学楼D明远教学楼');
    expect(signs.filter(s => s.round).map(s => s.text).sort().join('')).toBe('123456789');
    expect(signs.map(s => s.text).join('')).toContain('享受乐趣增强体质健全人格锤炼意志');
    expect(signs.every(s => s.quad.length === 4 && s.quad.flat().every(Number.isFinite))).toBe(true);
  });

  it('实际压缩块裁剪后每级索引有效，天行健屋面不突出商业街正立面', () => {
    const names = new Set(['阶形东 · east 2 · 首层', '乾健体育馆 · 斜撑外墙与钢桁架',
      '树蕙园 · 林下环凳、树池与绿篱', 'WMB · 外墙与屋面', 'WMC · 外墙与屋面', 'WMD · 外墙与屋面',
      'WX2 · 外墙与屋面', 'WX4 · 外墙与屋面', '校门 · 东门北侧四窗石材门房与题字', '逸夫图书馆 · 弧形主楼', '北辰楼 · 主楼及基座', '长安文化艺术中心 · 环形门厅',
      '树蕙园 · 立面', '天行健餐厅 · 立面', '天行健餐厅 · 屋面风道', '朝晖体育场 · 田径场与看台']);
    let first = 0;
    for (const { file, last } of JSON.parse(bytes('manifest.json')).geo) {
      if (items.slice(first, last + 1).some(s => names.has(s.name))) {
        decodeChunk(gunzipSync(bytes(file)), items, first, last, (s, ...buffers) => {
          if (!names.delete(s.name)) return;
          // 移动完整开间时，每个保留下来的三角形必须刚性平移。共用顶点不能拉长隔墙。
          const original = s.name === '阶形东 · east 2 · 首层' ? buffers[0].slice() : null;
          const mesh = alignBuilding(s, ...buffers);
          checkMesh(...mesh);
          if (s.name === '树蕙园 · 林下环凳、树池与绿篱') {
            const [spec, xyz, , ind] = mesh;
            let wells = 0;
            for (let j = 0; j < ind.length; j += 3) {
              const mid = axis => spec.c[axis] + (xyz[ind[j] * 3 + axis] +
                xyz[ind[j + 1] * 3 + axis] + xyz[ind[j + 2] * 3 + axis]) / 3;
              if (mid(0) > 503 && mid(0) < 514 && mid(1) > 27.5 && mid(1) < 40) wells++;
            }
            expect(wells).toBe(0);
            expect(ind.length).toBeGreaterThan(0);
          }
          if (original) {
            const [, xyz, , ind] = mesh;
            let shifted = 0, warped = 0;
            const delta = i => xyz[i * 3] - original[i * 3];
            for (let j = 0; j < ind.length; j += 3) {
              const dx = delta(ind[j]);
              if (dx > 25) shifted++;
              if (Math.abs(dx - delta(ind[j + 1])) > 1e-4 || Math.abs(dx - delta(ind[j + 2])) > 1e-4) warped++;
            }
            expect(shifted).toBeGreaterThan(0);
            expect(warped).toBe(0);
          }
          if (s.name !== '天行健餐厅 · 屋面风道') return;
          const [spec, xyz, , ind] = mesh;
          const { x, y, angle } = TIANXING;
          const c = Math.cos(angle), sin = Math.sin(angle);
          expect(ind.length).toBeGreaterThan(0);
          expect(ind.every(i => (xyz[3 * i] + spec.c[0] - x) * sin -
            (xyz[3 * i + 1] + spec.c[1] - y) * c <= 0.036)).toBe(true);
        });
      }
      first = last + 1;
    }
    expect(names.size).toBe(0);
  });
});
