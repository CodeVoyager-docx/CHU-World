/**
 * 基于 three-mesh-bvh 的双树分层 3D 网格碰撞器（无 stride 跳面破洞）：
 * - wallBvh：室外全结构竖向碰撞墙（wall/hero/floor/terrace/basement/sport/park/court/viaduct）
 * - floorBvh：可行走楼板与室内楼梯/坡道面（floor/hero/terrace/basement 朝上面，支持 1F->2F->3F 走楼梯）
 * - indoorWallBvh：按需收录室内家具/隔墙（inside 组），仅在 indoor-roam 启用
 * - 支持通用门洞/台阶豁免盒 addExemptionBox 与精确法线推离 resolveCapsule
 */
import { sunkenUvToWorld as toWorld } from '../world/sunkenMarket.js';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { getCorridorClearanceBoxes } from '../world/mingyuanCorridorCurve.js';

// 只给实物补侧面。排桌不包两侧座位，洗衣房不把中间的通道封死。
function furnitureBounds(spec, xyz) {
  const name = spec.name || '';
  if (/^公共洗衣|^公共盥洗室|^楼层盥洗室/.test(name)) {
    const end = name.startsWith('公共洗衣') ? 3.11 : 2.28;
    return [[-1.66, 0.76, 0.02, -0.99, end, 1], [0.99, 0.76, 0.02, 1.66, end, 1]];
  }
  if (/鸿渐园 · 19、20 号楼层洗衣/.test(name)) return [[-1.62, 0.51, 0, -0.94, 2.54, 1]];
  if (/双联桌|圆角椅/.test(name)) return [[-1.43, -0.39, 0, 1.43, 0.39, 0.78]];
  if (/^阅览长桌/.test(name)) return [[-1.14, -0.54, 0, 1.14, 0.54, 0.8]];
  if (!/^(供餐|后厨) · /.test(name)) return null;
  const box = new THREE.Box3().setFromArray(xyz).translate(new THREE.Vector3(...spec.c));
  return [[...box.min.toArray(), ...box.max.toArray()]];
}

function addFurnitureWalls(out, bounds, e, c) {
  for (const [x0, y0, z0, x1, y1, z1] of bounds) {
    const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [
      e[12] + (x - c[0]) * e[0] + (y - c[1]) * e[4],
      e[13] + (x - c[0]) * e[1] + (y - c[1]) * e[5],
    ]);
    const low = e[14] + (z0 - c[2]) * e[10], high = e[14] + (z1 - c[2]) * e[10];
    for (let k = 0; k < 4; k++) {
      const a = corners[k], b = corners[(k + 1) % 4];
      out.push(...a, low, ...b, low, ...b, high, ...a, low, ...b, high, ...a, high);
    }
  }
}

const MAX_WALL_TRIANGLES = 1_800_000;
const MAX_FLOOR_TRIANGLES = 1_600_000;
const MAX_INDOOR_TRIANGLES = 650_000;
const MAX_WEB_TRIANGLES = 360_000;
const STEP_HEIGHT = 0.55;

const WALL_GROUPS = new Set(['wall', 'hero', 'floor', 'terrace', 'basement', 'sport', 'park', 'court', 'viaduct']);
const FLOOR_GROUPS = new Set(['floor', 'hero', 'terrace', 'basement', 'wall', 'roof', 'park', 'court', 'land', 'sport']);
const WEB_TARGET_GROUPS = new Set(['sign', 'car', 'bus', 'seats', 'prop', 'leaves']);

const FLOOR_SAMPLE_OFFSETS = [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]];

const DEFAULT_EXEMPTION_BOXES = [
  // 逸夫图书馆正面室外大台阶低空净空（停在 y=84.3，绝不挖空 y=85.5 两侧落地玻璃幕墙）
  { minX: -13.5, minY: 70.0, minZ: -1.0, maxX: 7.5, maxY: 84.3, maxZ: 5.4 },
  // 逸夫图书馆二层正门真实敞开玻璃门洞（x∈[-5.65, -0.35]，紧贴中心双开门，完整保留两侧玻璃幕墙碰撞）
  { minX: -5.65, minY: 84.0, minZ: 4.1, maxX: -0.35, maxY: 86.5, maxZ: 7.1 },
  // 明远湖折廊东西两侧新开台阶通道（y∈[-79.6, -76.2], z≤2.35）
  { minX: -138.0, minY: -79.6, minZ: -0.5, maxX: -129.0, maxY: -76.2, maxZ: 2.35 },
  // 明远创客咖啡敞开双扇玻璃正门净空（彻底畅通）
  { minX: -123.0, minY: -75.6, minZ: -0.3, maxX: -120.0, maxY: -72.8, maxZ: 3.25 },
  // 树蕙园西南侧 2F & 3F 新开外部楼梯入口门洞净空
  { minX: 475.2, minY: 49.8, minZ: 4.55, maxX: 480.0, maxY: 51.8, maxZ: 8.20 },
  { minX: 472.45, minY: 49.8, minZ: 8.85, maxX: 476.05, maxY: 51.8, maxZ: 12.65 },
  // Round 9 Stage 2 (#4)：北门 23 号公寓双座共享门厅 [209] 东侧敞开玻璃双开门洞净空
  { minX: 590.1, minY: 349.3, minZ: -0.3, maxX: 593.4, maxY: 352.5, maxZ: 3.2 },
  // Round 7/8 Bugfix (#3)：明远折廊内部贴合中心线窄分段净空（宽 <= 2.0m，绝不罩住两侧原版护栏）
  ...getCorridorClearanceBoxes(),
  // 乾健体育馆南/北两翼真实敞开的左右双扇玻璃门（实测 x=-1084 与 x=-1062，解决图一只有中间能进！）
  { minX: -1087.0, minY: -185.0, minZ: -0.5, maxX: -1081.0, maxY: -179.0, maxZ: 3.0 },
  { minX: -1065.0, minY: -185.0, minZ: -0.5, maxX: -1059.0, maxY: -179.0, maxZ: 3.0 },
  { minX: -1087.0, minY: -108.0, minZ: -0.5, maxX: -1081.0, maxY: -102.0, maxZ: 3.0 },
  { minX: -1065.0, minY: -108.0, minZ: -0.5, maxX: -1059.0, maxY: -102.0, maxZ: 3.0 },
  // 修远一区南门内通道、游泳馆东西小门、天行健北门、D05 西门、明德园扶轮大厦连廊末端精确净空
  { minX: -215.5, minY: 108.5, minZ: -0.5, maxX: -210.5, maxY: 113.5, maxZ: 3.0 },
  { minX: -979.0, minY: -156.5, minZ: -0.5, maxX: -974.5, maxY: -152.5, maxZ: 3.0 },
  { minX: -1029.5, minY: -156.5, minZ: -0.5, maxX: -1025.0, maxY: -152.5, maxZ: 3.0 },
  { minX: 379.5, minY: 419.8, minZ: -0.5, maxX: 384.5, maxY: 424.5, maxZ: 3.0 },
  { minX: -431.5, minY: 86.5, minZ: -0.5, maxX: -427.0, maxY: 91.0, maxZ: 3.0 },
  { minX: -105.5, minY: 222.0, minZ: 4.0, maxX: -101.0, maxY: 226.5, maxZ: 7.2 },
  // 鸿远教学楼一区（WH1）北正门（长安都柏林国际交通学院）直达共享研讨区大厅通道（图一 & 图二）
  { minX: -507.4, minY: -79.2, minZ: -0.5, maxX: -501.2, maxY: -72.8, maxZ: 3.9 },
  // 彩虹桥进修远连廊转角及北端明德园楼梯通道（实测 Bridge #2/#5/#6/#7）
  { minX: -191.5, minY: 162.5, minZ: 5.5, maxX: -187.8, maxY: 166.2, maxZ: 8.2 },
  { minX: -177.2, minY: 238.5, minZ: 4.2, maxX: -173.4, maxY: 242.2, maxZ: 7.0 },
  { minX: -177.2, minY: 211.0, minZ: 1.8, maxX: -173.4, maxY: 219.2, maxZ: 6.0 },
];

export class BvhWorldCollider {
  constructor(options = {}) {
    this.maxTriangles = options.maxTriangles ?? MAX_WALL_TRIANGLES;
    this.maxFloorTriangles = options.maxFloorTriangles ?? MAX_FLOOR_TRIANGLES;
    this.maxIndoorTriangles = options.maxIndoorTriangles ?? MAX_INDOOR_TRIANGLES;

    this._wallChunks = [];
    this._floorChunks = [];
    this._indoorChunks = [];
    this._webChunks = [];
    this._trafficLandingSpecs = [];
    this._dormRailGuardTris = [];
    this.addedStairGuards = [];
    this.guardBvh = null;
    this.guardGeometry = null;
    this.webTargetBvh = null;
    this.webTargetGeometry = null;
    this.webReady = false;
    this._triCount = 0;
    this._floorTriCount = 0;
    this._indoorTriCount = 0;
    this._webTriCount = 0;

    this._exemptionBoxes = DEFAULT_EXEMPTION_BOXES.map(b => ({ ...b }));
    this._dynamicDoorBlockers = [];

    this.bvh = null;
    this.mesh = null;
    this.geometry = null;
    this.floorBvh = null;
    this.floorGeometry = null;
    this.indoorWallBvh = null;
    this.indoorWallGeometry = null;
    this.ready = false;
    this.floorReady = false;
    this.indoorReady = false;
    this.buildMs = 0;

    // 复用的临时对象，避免每帧 GC 抖动
    this._box = new THREE.Box3();
    this._seg = new THREE.Line3();
    this._triPoint = new THREE.Vector3();
    this._capPoint = new THREE.Vector3();
    this._delta = new THREE.Vector3();
    this._ray = new THREE.Ray();
    this._tmpTriNorm = new THREE.Vector3();
  }

  /** 注册门洞/台阶 AABB 豁免盒（必须在 build() 之前调用）。 */
  addExemptionBox(minX, minY, minZ, maxX, maxY, maxZ) {
    this._exemptionBoxes.push({ minX, minY, minZ, maxX, maxY, maxZ });
  }

  _isExempt(mx, my, mz, maxZ) {
    for (let i = 0; i < this._exemptionBoxes.length; i++) {
      const b = this._exemptionBoxes[i];
      if (mx >= b.minX && mx <= b.maxX && my >= b.minY && my <= b.maxY && maxZ <= b.maxZ && mz >= b.minZ) {
        return true;
      }
    }
    return false;
  }

  /**
   * 仅选择最低非零 LOD，严禁使用 stride 随机跳面以免墙体变筛子破洞。
   */
  _pickLowLodLimit(spec, indLength) {
    const cuts = spec.cuts ?? [indLength];
    const nm = spec.name || '';
    // 关键修复（图三/图四/图六）：教学楼「交通与共享空间」与宿舍「公寓 · 首层/标准层/顶层」在 lowLOD (cuts[0])
    // 中丢掉了 90%~95% 的楼梯踏步与栏杆！切到 cuts[4]（教学楼，合计仅 ~160k tris）/ cuts[2]（宿舍，含完整楼梯踏步）
    if (/交通与共享空间/.test(nm)) {
      const idx = Math.min(4, cuts.length - 1);
      if (cuts[idx] > 0) return Math.min(indLength, cuts[idx]);
    }
    if (spec.g === 'floor' && /(公寓.*· (首层|标准层|顶层)|街区 [1-5] 号楼 · 首层)/.test(nm)) {
      // Round 9 Stage 2 (#10)：开放宿舍（21/22/23号公寓）提升至 cuts[3]，完整收录楼梯间金属栏杆立柱与细横杆
      const tierIdx = /(21|22|23)\s*号公寓/.test(nm) ? 3 : 2;
      const idx = Math.min(tierIdx, cuts.length - 1);
      if (cuts[idx] > 0) return Math.min(indLength, cuts[idx]);
    }
    // Round 4 & Round 7/8 Bugfix (#5)：室外景观与 1951 户外桌椅/折板灯箱在 lowLOD(cuts[0]) 中被大量裁剪，升至 cuts[3] 完整收录碰撞
    if (spec.g === 'park' && /图书馆前广场|广场南段|花池|花坛|绿篱|水景|喷泉|树池|长凳|石砖/.test(nm)) {
      const idx = Math.min(3, cuts.length - 1);
      if (cuts[idx] > 0) return Math.min(indLength, cuts[idx]);
    }
    if (spec.g === 'prop' && /一九五一 · 折板灯箱|户外桌椅/.test(nm)) {
      const idx = Math.min(3, cuts.length - 1);
      if (cuts[idx] > 0) return Math.min(indLength, cuts[idx]);
    }
    if (/生活荟 · \d+ 号铺|^百货架|^冷藏展柜|鸿渐园 · (公共书廊|共享书廊)/.test(nm)) {
      const idx = Math.min(/鸿渐园/.test(nm) ? 2 : 3, cuts.length - 1);
      if (cuts[idx] > 0) return Math.min(indLength, cuts[idx]);
    }
    for (let i = 0; i < cuts.length; i++) {
      if (cuts[i] > 0) return Math.min(indLength, cuts[i]);
    }
    return Math.min(indLength, cuts[cuts.length - 1] ?? 0);
  }

  /**
   * 从某个静态 spec 收集世界坐标三角面：
   * - 竖向结构面 -> wallChunks（过滤面积过小的细碎装饰面以留足预算给所有首层/立面/小品）
   * - 朝上水平/斜坡面 -> floorChunks（用于室内走楼梯上下楼）
   * - inside 组低面数竖向面 -> indoorChunks（室内桌椅书架防穿模）
   */
  addSpecMesh(spec, xyz, ind, instanceMatrices, colors = null) {
    if (!xyz?.length || !ind?.length || !instanceMatrices?.length) return;
    const g = spec.g;
    // U-15：解除外圈围墙（outside 校园界面）碰撞阻挡，保留其视觉地标供任意方向自由出校
    const isProvingTrack = g === 'sport' && /双向变坡高速环道/.test(spec.name || '');
    const isLakeRailing = g === 'park' && /明远湖 · 绿岸、水面与莲叶/.test(spec.name || '');
    const isLakeSurface = g === 'park' && /绿岸、水面与莲叶/.test(spec.name || '');
    const is1951OutdoorProp = g === 'prop' && /一九五一 · 折板灯箱|户外桌椅/.test(spec.name || '');
    const isSunkenRailing = /鸿渐园|生活荟|下沉天井|护栏|栏杆/.test(spec.name || '') || isLakeRailing;
    const fineShopProp = is1951OutdoorProp || /^百货架|^冷藏展柜/.test(spec.name || '');
    const isWallGroup = (WALL_GROUPS.has(g) || is1951OutdoorProp)
      && !/伸缩门|开启的行人摆闸|东门人行厅摆闸/.test(spec.name || '');
    const isFloorGroup = FLOOR_GROUPS.has(g);
    const isInsideGroup = g === 'inside';
    const isRedSign = /红色校名|校徽|题字/.test(spec.name || '');
    const isWebTargetGroup = WEB_TARGET_GROUPS.has(g) || isRedSign;
    const isHighHeroTarget = g === 'hero' && /图书馆|北辰楼|体育馆/.test(spec.name || '');
    const isClassroomInside = isInsideGroup && /教室模块/.test(spec.name || '');
    // P1-08：跳过不可进入宿舍楼的超重型居住单元精模，将室内 BVH 预算 100% 留给教室/书架/餐桌/商铺与 21/23 号开放公寓
    const isNonEnterableDormInside = isInsideGroup && /居住单元 · (west|east|twin|north|grad|steel19) /.test(spec.name || '');
    if (isNonEnterableDormInside) return;
    if (!isWallGroup && !isFloorGroup && !isInsideGroup && !isWebTargetGroup && !isHighHeroTarget) return;

    // 关键修复：
    // 1) 鸿渐园/生活荟的白木栏杆与明远湖 3 道棕色滨水护栏（[592] 176 块细栏）仅存在于 fullLOD
    // 2) roof 组 51/53 个屋顶在 lowLOD 被砍掉 85%~97% 面片，必须全量 LOD 才能无洞行走！
    // 3) 「长安大学」红色校名、路牌、车辆必须全量 LOD 收录进飞丝与站立目标树！
    const useFullLodForRailing = /鸿渐园 · (下沉天井|入口导览|蓝字校训)|生活荟 · 双层平台/.test(spec.name || '') || isLakeRailing;
    const isDorm23Lobby = spec.name === '23号公寓 · 双座共享门厅与入口';
    const useFullLodForRoof = g === 'roof' || isDorm23Lobby || (g === 'wall' && /屋面|屋顶|屋冠/.test(spec.name || ''));
    const useFullLodForWeb = isRedSign || g === 'sign' || g === 'car' || g === 'bus' || isHighHeroTarget;
    const limit = (useFullLodForRailing || useFullLodForRoof || useFullLodForWeb) ? ind.length : this._pickLowLodLimit(spec, ind.length);
    if (!limit || limit < 3) return;

    // 针对高面数小物件做面积阈值过滤；对 hero 检索台/书车与北侧护壁采用更精细阈值防止穿模
    const minWallArea = g === 'hero' ? 0.02 : g === 'sport' ? 0.06 : (g === 'park' || g === 'court') ? 0.08 : 0.14;
    const minWallArea2 = (minWallArea * 2) * (minWallArea * 2);
    const railingArea2 = (0.003 * 2) * (0.003 * 2);

    const wallOut = (!isProvingTrack && isWallGroup && this._triCount < this.maxTriangles) ? [] : null;
    const floorOut = ((isFloorGroup || isClassroomInside) && this._floorTriCount < this.maxFloorTriangles) ? [] : null;
    const indoorOut = (isInsideGroup && this._indoorTriCount < this.maxIndoorTriangles) ? [] : null;
    const webOut = ((isWebTargetGroup || isHighHeroTarget) && this._webTriCount < MAX_WEB_TRIANGLES) ? [] : null;
    if (!wallOut && !floorOut && !indoorOut && !webOut) return;

    // P1-08：取消 64 实例硬截断，开放建筑教室/书架/餐桌/21&23 公寓 100% 全量收录
    const maxInstForInside = instanceMatrices.length;

    const isDormFloorSpec = g === 'floor' && /公寓.*· (首层|标准层|顶层)/.test(spec.name || '');
    const isTrafficOrDormStair = /交通与共享空间/.test(spec.name || '') || isDormFloorSpec || (g === 'floor' && /街区 [1-4] 号楼 · 首层/.test(spec.name || ''));
    const isLandingScanTarget = isTrafficOrDormStair;
    const is1951Shop5Inside = isInsideGroup && /一九五一 5 号楼 · 首层室内/.test(spec.name || '');
    const isClassroomModule = isInsideGroup && /^教室模块/.test(spec.name || '');
    const isWX2Traffic = /^WX2 · [1-5]F · 交通与共享空间$/.test(spec.name || '');
    const isWX4Traffic = /^WX4 · [1-4]F · 交通与共享空间$/.test(spec.name || '');
    const isWX2Outer = spec.name === 'WX2 · 外墙与屋面';
    const specC = spec.c ?? [0, 0, 0];
    const furniture = indoorOut && furnitureBounds(spec, xyz);
    const wx2FlMatch = isWX2Traffic ? spec.name.match(/([1-5])F/) : null;
    const wx2FloorTopZ = wx2FlMatch ? [0.31, 4.42, 8.53, 12.63, 16.74][Math.max(0, Math.min(4, Number(wx2FlMatch[1]) - 1))] : 0;
    const wx4FlMatch = isWX4Traffic ? spec.name.match(/([1-4])F/) : null;
    const wx4FloorTopZ = wx4FlMatch ? [0.31, 4.42, 8.53, 12.63][Math.max(0, Math.min(3, Number(wx4FlMatch[1]) - 1))] : 0;

    for (let mIdx = 0; mIdx < maxInstForInside; mIdx++) {
      const mat = instanceMatrices[mIdx];
      const e = mat.elements ?? mat;
      if (furniture) addFurnitureWalls(indoorOut, furniture, e, specC);

      // 每个实例单独收集楼梯中间休息平台候选面（全校教学楼 + 1951 1–5 号楼 + 全部宿舍楼！）
      const landingRaw = isLandingScanTarget ? [] : null;
      let instMinZ = Infinity;

      // 关键修复：同步过滤 WH1 北排 1F 挡路教室 & WX3 东翼 T 型口挡路 lecture 教室（-208.2, 34.2）
      if (isClassroomModule) {
        const ix = e[12], iy = e[13], iz = e[14];
        if (ix >= -535.0 && ix <= -478.0 && iy >= -86.5 && iy <= -78.0 && iz < 4.5) continue;
        if (ix >= -214.0 && ix <= -203.0 && iy >= 28.0 && iy <= 40.0 && iz < 4.0) continue;
      }

      for (let i = 0; i + 2 < limit; i += 3) {
        const i0 = ind[i] * 3;
        const i1 = ind[i + 1] * 3;
        const i2 = ind[i + 2] * 3;

        const ax = e[0] * xyz[i0] + e[4] * xyz[i0 + 1] + e[8] * xyz[i0 + 2] + e[12];
        const ay = e[1] * xyz[i0] + e[5] * xyz[i0 + 1] + e[9] * xyz[i0 + 2] + e[13];
        const az = e[2] * xyz[i0] + e[6] * xyz[i0 + 1] + e[10] * xyz[i0 + 2] + e[14];

        const bx = e[0] * xyz[i1] + e[4] * xyz[i1 + 1] + e[8] * xyz[i1 + 2] + e[12];
        const by = e[1] * xyz[i1] + e[5] * xyz[i1 + 1] + e[9] * xyz[i1 + 2] + e[13];
        const bz = e[2] * xyz[i1] + e[6] * xyz[i1 + 1] + e[10] * xyz[i1 + 2] + e[14];

        const cx = e[0] * xyz[i2] + e[4] * xyz[i2 + 1] + e[8] * xyz[i2 + 2] + e[12];
        const cy = e[1] * xyz[i2] + e[5] * xyz[i2 + 1] + e[9] * xyz[i2 + 2] + e[13];
        const cz = e[2] * xyz[i2] + e[6] * xyz[i2 + 1] + e[10] * xyz[i2 + 2] + e[14];

        const maxZ = Math.max(az, bz, cz);
        const minZ = Math.min(az, bz, cz);
        // 放宽高度上限至 110m，完整收录全校最高 91.48m 建筑屋顶与高层墙体
        const zUpper = 110.0;
        if (maxZ < -5.5 || minZ > zUpper) continue;

        const abx = bx - ax, aby = by - ay, abz = bz - az;
        const acx = cx - ax, acy = cy - ay, acz = cz - az;
        const nx = aby * acz - abz * acy;
        const ny = abz * acx - abx * acz;
        const nz = abx * acy - aby * acx;
        const area2 = nx * nx + ny * ny + nz * nz;

        // Round 9 Stage 2 (#10)：对全校宿舍楼（首层/标准层/顶层）在 cuts[0..3] 中纯粹位于楼梯间的金属扶手 rgb(123,131,133)，
        // 沿其最长水平边向下拉伸 0.92m 合成连续实体安全护栏面（guardBvh），彻底封死栏杆立柱间隙与低栏穿模跌落！
        if (isDormFloorSpec && colors) {
          const v0 = ind[i];
          if (colors[v0 * 4] === 123 && colors[v0 * 4 + 1] === 131 && colors[v0 * 4 + 2] === 133) {
            const e01 = Math.hypot(bx - ax, by - ay);
            const e12 = Math.hypot(cx - bx, cy - by);
            const e20 = Math.hypot(ax - cx, ay - cy);
            let p0x = ax, p0y = ay, p0z = az, p1x = bx, p1y = by, p1z = bz, bestL = e01;
            if (e12 > bestL) { p0x = bx; p0y = by; p0z = bz; p1x = cx; p1y = cy; p1z = cz; bestL = e12; }
            if (e20 > bestL) { p0x = cx; p0y = cy; p0z = cz; p1x = ax; p1y = ay; p1z = az; bestL = e20; }
            if (bestL >= 0.14 && bestL <= 6.5) {
              const halfT = 0.06;
              const ox = -(p1y - p0y) / bestL * halfT;
              const oy = (p1x - p0x) / bestL * halfT;
              const z0a = p0z - 0.92, z1a = p0z + 0.22;
              const z0b = p1z - 0.92, z1b = p1z + 0.22;
              this._dormRailGuardTris.push(
                p0x + ox, p0y + oy, z0a, p1x + ox, p1y + oy, z0b, p1x + ox, p1y + oy, z1b,
                p0x + ox, p0y + oy, z0a, p1x + ox, p1y + oy, z1b, p0x + ox, p0y + oy, z1a,
                p1x - ox, p1y - oy, z0b, p0x - ox, p0y - oy, z0a, p0x - ox, p0y - oy, z1a,
                p1x - ox, p1y - oy, z0b, p0x - ox, p0y - oy, z1a, p1x - ox, p1y - oy, z1b,
              );
            }
          }
        }

        if (area2 < 1e-4) continue;
        const invArea = 1 / Math.sqrt(area2);
        const nzn = nz * invArea;

        const mx = (ax + bx + cx) / 3;
        const my = (ay + by + cy) / 3;
        const mz = (az + bz + cz) / 3;

        if (isInsideGroup) {
          // 图四：改用建筑局部坐标（xyz + c）剔除 1951 5号楼（便利店）嵌入楼梯及周边通道的货架碰撞面
          if (is1951Shop5Inside) {
            const lx = (xyz[i0] + xyz[i1] + xyz[i2]) / 3 + specC[0];
            const ly = (xyz[i0 + 1] + xyz[i1 + 1] + xyz[i2 + 1]) / 3 + specC[1];
            const lz = (xyz[i0 + 2] + xyz[i1 + 2] + xyz[i2 + 2]) / 3 + specC[2];
            if (lx >= 14.5 && lx <= 22.2 && ly >= 27.5 && ly <= 39.2 && lz >= 0.25 && lz <= 4.50) {
              continue;
            }
          }
          // 跳过教室模块已裁剪的静态木门板三角面，确保开门状态无隐形门阻挡
          if (isClassroomModule) {
            const lx0 = xyz[i0], ly0 = xyz[i0 + 1], lz0 = xyz[i0 + 2];
            const lx1 = xyz[i1], ly1 = xyz[i1 + 1], lz1 = xyz[i1 + 2];
            const lx2 = xyz[i2], ly2 = xyz[i2 + 1], lz2 = xyz[i2 + 2];
            const lmx = (lx0 + lx1 + lx2) / 3;
            const lmy = (ly0 + ly1 + ly2) / 3;
            const lmz = (lz0 + lz1 + lz2) / 3;
            const dySpan = Math.max(ly0, ly1, ly2) - Math.min(ly0, ly1, ly2);
            if (lmx >= 4.00 && lmx <= 4.30 && lmz <= 0.42 && dySpan <= 1.45 && ((lmy >= -5.00 && lmy <= -3.92) || (lmy >= 3.92 && lmy <= 5.00))) {
              continue;
            }
          }
          // 关键修复（图五教室阶梯免跳 & 图八禁止走上书架/图书小推车顶面）：仅将教室模块朝上踏面加入 floorBvh！
          if (isClassroomInside && floorOut && nzn >= 0.65 && area2 >= 0.06 && this._floorTriCount + floorOut.length / 9 < this.maxFloorTriangles) {
            floorOut.push(ax, ay, az, bx, by, bz, cx, cy, cz);
          }
          if (indoorOut && this._indoorTriCount + indoorOut.length / 9 < this.maxIndoorTriangles) {
            if (Math.abs(nzn) <= 0.65 && area2 >= 0.015) {
              indoorOut.push(ax, ay, az, bx, by, bz, cx, cy, cz);
            }
          }
          continue;
        }

        // Round 7/8 Bugfix (#13)：离线/直接调用 addSpecMesh 时同步剔除修远四（WX4）入门走廊沙发与底座碰撞面（严保地砖）
        if (isWX4Traffic) {
          const isFlatSlab = nzn >= 0.90 && (maxZ - minZ) < 0.08 && Math.abs(mz - wx4FloorTopZ) < 0.12;
          if (!isFlatSlab && mx >= -175.85 && mx <= -172.45 && my >= 144.95 && my <= 147.88 && mz >= wx4FloorTopZ - 0.01 && mz <= wx4FloorTopZ + 1.50) {
            continue;
          }
        }
        // 图二：离线/直接调用 addSpecMesh 时也同步剔除 WX2 新增灰楼梯、楼层牌与电梯（保留平直走廊楼板）
        if (isWX2Traffic) {
          const isFlatSlab = nzn >= 0.90 && (maxZ - minZ) < 0.08 && Math.abs(mz - wx2FloorTopZ) < 0.25;
          if (!isFlatSlab) {
            const inGreyStair = mx >= -267.05 && mx <= -262.45 && my >= 83.80 && my <= 90.25;
            const inFloorPlaque = mx >= -267.25 && mx <= -266.55 && my >= 83.62 && my <= 83.90;
            const inElevator = mx >= -264.45 && mx <= -262.10 && my >= 92.52 && my <= 93.15;
            if (inGreyStair || inFloorPlaque || inElevator) continue;
          }
        }
        // 图三：离线/直接调用 addSpecMesh 时也同步剔除 WX2 西/东翼自带楼梯 2F–5F 整根挡路矮墙与护栏
        if (isWX2Outer && minZ >= 3.9 && maxZ < 19.5) {
          const xMinT = Math.min(ax, bx, cx), xMaxT = Math.max(ax, bx, cx);
          const yMinT = Math.min(ay, by, cy), yMaxT = Math.max(ay, by, cy);
          const inOpeningY = yMaxT >= 83.22 && yMinT <= 88.68;
          if (inOpeningY && ((xMaxT >= -261.15 && xMinT <= -260.60) || (xMaxT >= -212.50 && xMinT <= -211.95))) {
            continue;
          }
        }

        // 收集飞丝与可站立扩展目标（校名红字/路牌/汽车/公交/看台/树冠/雕塑/图书馆高层主楼&大字）
        if (webOut && this._webTriCount + webOut.length / 9 < MAX_WEB_TRIANGLES) {
          const skipLowHero = isHighHeroTarget && !isWebTargetGroup && maxZ < 38.0;
          const isLeafSparse = g === 'leaves' && i >= this._pickLowLodLimit(spec, ind.length);
          const minWebArea2 = isRedSign ? 0.0004 : (g === 'leaves' ? 0.18 : 0.015);
          if (!skipLowHero && !isLeafSparse && area2 >= minWebArea2) {
            webOut.push(ax, ay, az, bx, by, bz, cx, cy, cz);
          }
        }
        if (!isWallGroup && !isFloorGroup && !isInsideGroup) continue;

        // 可行走楼板与室外/室内铺装、楼梯/坡道面及汽车试验场高环曲面（支持 45°–50° 高环倾角！）
        // 关键修复：屋顶（g==='roof' 或屋面名称且 z>4.5m）有 32 个构件含法线朝下绕序反转的平/斜屋面，用 |nzn| 确保完整收录不漏洞！
        const minFloorNzn = isProvingTrack ? 0.35 : 0.42;
        const isRoofSurface = g === 'roof' || (useFullLodForRoof && mz > 4.5);
        const effFloorNzn = isRoofSurface ? Math.abs(nzn) : nzn;
        if (floorOut && effFloorNzn >= minFloorNzn && this._floorTriCount + floorOut.length / 9 < this.maxFloorTriangles) {
          const minFloorArea2 = g === 'land' ? 0.04 : 0.004;
          // 湖面与莲叶不提供支撑，保留同批网格的石阶、平台和独立护栏碰撞。
          if (area2 >= minFloorArea2 && !(isLakeSurface && mz <= 0.20)) {
            floorOut.push(ax, ay, az, bx, by, bz, cx, cy, cz);
          }
        }
        if (landingRaw && nzn >= 0.88 && (maxZ - minZ) < 0.08 && area2 >= 0.5) {
          if (minZ < instMinZ) instMinZ = minZ;
          landingRaw.push({ x0: Math.min(ax, bx, cx), x1: Math.max(ax, bx, cx), y0: Math.min(ay, by, cy), y1: Math.max(ay, by, cy), z: mz });
        }

        // 竖向结构墙体（覆盖 1F~12F 全部外墙、隔墙与中庭护栏；鸿渐园/生活荟、明远湖细护栏、1951 户外桌椅及全校楼梯栏杆精细收录）
        const maxWallAbsNzn = 0.65;
        // [209] 上层檐口与女儿墙不阻挡屋面通行，保留楼下玻璃墙及门洞碰撞。
        if (isDorm23Lobby && mz >= 4.65) continue;
        const inRailingHeight = (maxZ >= 0.25 && minZ <= 2.15)
          || (isSunkenRailing && maxZ >= -4.95 && minZ <= -2.8);
        if ((useFullLodForRailing || useFullLodForRoof || useFullLodForWeb) && !useFullLodForRailing && i >= this._pickLowLodLimit(spec, ind.length)) continue;
        if (useFullLodForRailing && !inRailingHeight && i >= this._pickLowLodLimit(spec, ind.length)) continue;
        const effWallArea2 = ((isSunkenRailing && inRailingHeight) || isTrafficOrDormStair)
          ? railingArea2
          : (fineShopProp ? (0.04 * 2) * (0.04 * 2) : minWallArea2);
        if (wallOut && minZ <= 108.0 && Math.abs(nzn) <= maxWallAbsNzn && area2 >= effWallArea2 && this._triCount + wallOut.length / 9 < this.maxTriangles) {
          // 仅跳过极矮石阶/路缘与 1951 贴地薄片，完整保留条凳、喷泉、绿篱、明远湖细栏与 1951 桌椅灯箱碰撞
          const zSpan = maxZ - minZ;
          const isLowCurbOrStep = maxZ < 0.36 || (zSpan < 0.14 && maxZ < 0.42);
          const skipLowParkEdge = (g === 'park' || g === 'court') && isLowCurbOrStep && !isLakeRailing;
          const skip1951GroundDecal = is1951OutdoorProp && (maxZ < 0.35 || minZ > 2.4);
          if (!skipLowParkEdge && !skip1951GroundDecal && !this._isExempt(mx, my, mz, maxZ)) {
            wallOut.push(ax, ay, az, bx, by, bz, cx, cy, cz);
          }
        }
      }

      if (landingRaw && landingRaw.length && Number.isFinite(instMinZ)) {
        const isDorm = /公寓 ·/.test(spec.name || '');
        const zLo = instMinZ + (isDorm ? 1.05 : 1.15);
        const zHi = instMinZ + (isDorm ? 2.75 : 3.25);
        const filtered = landingRaw.filter(fb => fb.z >= zLo && fb.z <= zHi);
        if (filtered.length) this._trafficLandingSpecs.push(filtered);
      }
    }

    if (wallOut && wallOut.length >= 9) {
      const chunk = new Float32Array(wallOut);
      this._wallChunks.push(chunk);
      this._triCount += chunk.length / 9;
    }
    if (floorOut && floorOut.length >= 9) {
      const chunk = new Float32Array(floorOut);
      // 单独采样环道，避免将相邻建筑和桥面当成起跳坡顶。
      if (isProvingTrack) this.track = this._buildSingleTree([chunk]);
      this._floorChunks.push(chunk);
      this._floorTriCount += chunk.length / 9;
    }
    if (indoorOut && indoorOut.length >= 9) {
      const chunk = new Float32Array(indoorOut);
      this._indoorChunks.push(chunk);
      this._indoorTriCount += chunk.length / 9;
    }
    if (webOut && webOut.length >= 9) {
      const chunk = new Float32Array(webOut);
      this._webChunks.push(chunk);
      this._webTriCount += chunk.length / 9;
    }
  }

  /** 直接添加扁平墙体三角形数组（便于单元测试与程序化建筑补充）。 */
  addRawTriangles(floatArray) {
    if (!floatArray?.length || floatArray.length % 9 !== 0) return;
    const chunk = floatArray instanceof Float32Array ? floatArray : new Float32Array(floatArray);
    this._wallChunks.push(chunk);
    this._triCount += chunk.length / 9;
  }

  /** 直接添加可行走楼板/坡道三角形数组。 */
  addRawFloorTriangles(floatArray) {
    if (!floatArray?.length || floatArray.length % 9 !== 0) return;
    const chunk = floatArray instanceof Float32Array ? floatArray : new Float32Array(floatArray);
    this._floorChunks.push(chunk);
    this._floorTriCount += chunk.length / 9;
  }

  /** 直接添加室内障碍物三角形数组。 */
  addRawIndoorTriangles(floatArray) {
    if (!floatArray?.length || floatArray.length % 9 !== 0) return;
    const chunk = floatArray instanceof Float32Array ? floatArray : new Float32Array(floatArray);
    this._indoorChunks.push(chunk);
    this._indoorTriCount += chunk.length / 9;
  }

  _buildSingleTree(chunks, maxLeafTris = 12) {
    if (!chunks.length) return null;
    const totalFloats = chunks.reduce((sum, c) => sum + c.length, 0);
    const positions = new Float32Array(totalFloats);
    let offset = 0;
    for (const c of chunks) {
      positions.set(c, offset);
      offset += c.length;
    }
    chunks.length = 0;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const bvh = new MeshBVH(geometry, { maxLeafTris });
    geometry.boundsTree = bvh;
    return { geometry, bvh };
  }

  _addSunkenCourtyardGuards() {
    // 基于实测 ASCII 栏杆地图与 D21A.market 精确参数补全鸿渐园 21A/21B 下沉广场全圈与三跑阶梯两侧斜护栏
    // - 上层水平护栏覆盖 z∈[-0.15, 1.40m]（含此前漏加的北侧 v=18.0 全段与南立柱端头）
    // - 三跑阶梯左右斜护栏（v=9.72 / v=14.56）沿真实踏步坡度 (0.272 → -5.188m) 严丝合缝分段封护
    // - 严格保留主阶梯入口 (u=-16.5, v∈[9.83, 14.45]) 与负一层底下商铺大门净空
    const segs = [
      [-44.0, -9.0, -30.0, -9.0],   // 南侧木栈道边栏杆
      [-30.0, -9.0, -30.0, 6.2],    // 下沉坑东侧竖向栏杆
      [-30.0, 6.2, -16.0, 6.2],     // 三跑阶梯南侧上层护栏
      [-16.5, 6.2, -16.5, 9.83],    // 主阶梯南立柱端头护栏（补齐缺口）
      [-36.0, 18.0, -16.5, 18.0],   // 三跑阶梯北侧上层护栏（补齐整段漏加！）
      [-16.5, 14.45, -16.5, 18.0],  // 主阶梯北立柱端头护栏
      [-43.5, -9.0, -43.5, 10.2],   // 下沉坑西侧栏杆
      [-43.5, 10.2, -43.25, 10.2],  // 留出折返坡道出口
      [-40.98, 10.2, -36.0, 10.2],
      [-36.0, 10.2, -36.0, 18.0],   // 折返坡道内侧栏杆（延伸至 v=18.0 闭合）
    ];
    const tris = [];
    const halfT = 0.09; // 0.18m 实心厚度，防高速冲撞穿薄片
    const pushQuadZ = (x0, y0, x1, y1, z0, z1) => {
      tris.push(x0, y0, z0, x1, y1, z0, x1, y1, z1, x0, y0, z0, x1, y1, z1, x0, y0, z1);
    };
    const addSeg = (u0, v0, u1, v1, z0 = -0.15, z1 = 1.40) => {
      const [ax, ay] = toWorld(u0, v0);
      const [bx, by] = toWorld(u1, v1);
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = -(by - ay) / len * halfT;
      const ny = (bx - ax) / len * halfT;
      pushQuadZ(ax + nx, ay + ny, bx + nx, by + ny, z0, z1);
      pushQuadZ(bx - nx, by - ny, ax - nx, ay - ny, z0, z1);
    };
    for (const [u0, v0, u1, v1] of segs) addSeg(u0, v0, u1, v1, -0.15, 1.40);

    // 三跑阶梯左右斜护栏分段贴合真实踏步高度（top=-16.684, bottom=-31.131, datum=0.272, lower=-5.188）
    const stairTop = -16.684, stairBottom = -31.131, datum = 0.272, lower = -5.188;
    const stairZAt = (u) => {
      const flights = [13, 14, 12];
      const run = 0.303, landing = 1.315, steps = 39;
      let t = stairTop - u;
      let n = 0;
      for (const cnt of flights) {
        const len = run * cnt;
        n += Math.max(0, Math.min(t, len)) / run;
        t -= len + landing;
      }
      return datum + ((lower - datum) * n) / steps;
    };
    const pieces = 10;
    for (let i = 0; i < pieces; i++) {
      const ua = stairTop + (stairBottom - stairTop) * (i / pieces);
      const ub = stairTop + (stairBottom - stairTop) * ((i + 1) / pieces);
      const zMin = Math.min(stairZAt(ua), stairZAt(ub)) - 0.18;
      const zMax = Math.max(stairZAt(ua), stairZAt(ub)) + 1.38;
      addSeg(ua, 9.72, ub, 9.72, zMin, zMax);   // 阶梯南侧斜护栏
      addSeg(ua, 14.56, ub, 14.56, zMin, zMax); // 阶梯北侧斜护栏
    }
    const basementEdge = [[-46.97, -26.31], [-11.95, -26.31], [-11.95, -14.46], [43.63, -14.46],
      [43.63, 16.44], [-11.95, 16.44], [-11.95, 19.27], [-46.97, 19.27], [-46.97, -26.31]];
    for (let i = 0; i + 1 < basementEdge.length; i++) {
      addSeg(...basementEdge[i], ...basementEdge[i + 1], -5.25, -3.0);
    }
    this.addRawTriangles(new Float32Array(tris));
  }

  _addWX2GeometryPatches() {
    const wx2Floors = [0.31, 4.42, 8.53, 12.63, 16.74];
    const floorTris = [];
    const pushFloorRect = (x0, y0, x1, y1, z) => {
      floorTris.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z);
    };
    for (const z of wx2Floors) {
      // 填平图二删除的 WX2 新增灰楼梯井洞口（x∈[-266.87, -263.13], y∈[83.88, 90.12]）
      pushFloorRect(-266.90, 83.84, -263.10, 90.16, z);
      // 补齐自带楼梯东西两翼入口与走廊楼板之间的 0.40m 门槛过渡条
      pushFloorRect(-260.92, 83.22, -260.50, 88.68, z);
      pushFloorRect(-212.60, 83.22, -212.18, 88.68, z);
    }
    this.addRawFloorTriangles(new Float32Array(floorTris));

    // 为 WX2 西/东翼两侧中庭开口重建保留护栏（[79.20, 83.22] 与 [88.68, 92.70]），留空中间楼梯口 [83.22, 88.68]！
    const guardTris = [];
    const halfT = 0.09;
    const pushWallSeg = (x0, y0, x1, y1, z0, z1) => {
      const len = Math.hypot(x1 - x0, y1 - y0) || 1;
      const nx = -(y1 - y0) / len * halfT;
      const ny = (x1 - x0) / len * halfT;
      guardTris.push(
        x0 + nx, y0 + ny, z0, x1 + nx, y1 + ny, z0, x1 + nx, y1 + ny, z1,
        x0 + nx, y0 + ny, z0, x1 + nx, y1 + ny, z1, x0 + nx, y0 + ny, z1,
        x1 - nx, y1 - ny, z0, x0 - nx, y0 - ny, z0, x0 - nx, y0 - ny, z1,
        x1 - nx, y1 - ny, z0, x0 - nx, y0 - ny, z1, x1 - nx, y1 - ny, z1,
      );
    };
    for (const z of [4.42, 8.53, 12.63, 16.74]) {
      for (const x of [-260.87, -212.23]) {
        pushWallSeg(x, 79.20, x, 83.22, z, z + 1.25);
        pushWallSeg(x, 88.68, x, 92.70, z, z + 1.25);
      }
    }
    this.addRawTriangles(new Float32Array(guardTris));
  }

  _getWX2NativeLandingGuards() {
    // 图一：WX2 西/东翼自带楼梯 4 层中间休息平台（实测 z = 2.36 / 6.47 / 10.58 / 14.69）补齐深灰三横杆护栏
    const segs = [];
    for (const z of [2.36, 6.47, 10.58, 14.69]) {
      // 西翼休息平台 x∈[-256.09, -253.67], y∈[83.26, 88.64]
      segs.push({ x0: -256.09, y0: 83.26, x1: -253.67, y1: 83.26, z });
      segs.push({ x0: -256.09, y0: 88.64, x1: -253.67, y1: 88.64, z });
      segs.push({ x0: -253.67, y0: 83.26, x1: -253.67, y1: 88.64, z });
      // 东翼休息平台 x∈[-219.43, -217.01], y∈[83.26, 88.64]
      segs.push({ x0: -219.43, y0: 83.26, x1: -217.01, y1: 83.26, z });
      segs.push({ x0: -219.43, y0: 88.64, x1: -217.01, y1: 88.64, z });
      segs.push({ x0: -219.43, y0: 83.26, x1: -219.43, y1: 88.64, z });
    }
    return segs;
  }

  /** 构建 BVH 加速树（墙体主树 + 楼板/楼梯树 + 室内家具树）。 */
  build() {
    if (this._triCount > 1000) {
      this._addSunkenCourtyardGuards();
      this._addWX2GeometryPatches();
    }
    if (!this._wallChunks.length && !this._floorChunks.length && !this._indoorChunks.length) {
      this.ready = false;
      this.floorReady = false;
      this.indoorReady = false;
      return false;
    }
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const wallRes = this._buildSingleTree(this._wallChunks, 12);
    if (wallRes) {
      this.geometry = wallRes.geometry;
      this.bvh = wallRes.bvh;
      this.mesh = new THREE.Mesh(wallRes.geometry);
      this.mesh.name = 'CHU-World BVH Wall Collider';
      this.ready = true;
    }

    const floorRes = this._buildSingleTree(this._floorChunks, 12);
    if (floorRes) {
      this.floorGeometry = floorRes.geometry;
      this.floorBvh = floorRes.bvh;
      this.floorReady = true;
    }

    const indoorRes = this._buildSingleTree(this._indoorChunks, 12);
    if (indoorRes) {
      this.indoorWallGeometry = indoorRes.geometry;
      this.indoorWallBvh = indoorRes.bvh;
      this.indoorReady = true;
    }

    const webRes = this._buildSingleTree(this._webChunks, 12);
    if (webRes) {
      this.webTargetGeometry = webRes.geometry;
      this.webTargetBvh = webRes.bvh;
      this.webReady = true;
    }

    // 自动排查并封堵全校所有教学楼/宿舍/商铺楼梯半平台两侧临空无护栏缺口 + 合并宿舍楼梯间扶手实体防坠护栏墙
    if (this.floorReady && this.ready && this._trafficLandingSpecs.length) {
      this._autoSealStairLandingGuards();
    } else if (this.floorReady && this.ready && this._triCount > 1000) {
      this._appendGuardSegments(this._getWX2NativeLandingGuards());
    } else if (this._dormRailGuardTris.length >= 9) {
      this._appendGuardSegments([]);
    }

    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.buildMs = Math.round((t1 - t0) * 10) / 10;
    return this.ready || this.floorReady || this.indoorReady;
  }

  _autoSealStairLandingGuards() {
    const tris = [];
    const halfT = 0.09;
    const pushQuad = (x0, y0, x1, y1, z0, z1) => {
      tris.push(x0, y0, z0, x1, y1, z0, x1, y1, z1, x0, y0, z0, x1, y1, z1, x0, y0, z1);
    };
    const segs = [];
    for (const flatBoxes of this._trafficLandingSpecs) {
      const boxes = [];
      for (const fb of flatBoxes) {
        let merged = false;
        for (const bx of boxes) {
          if (fb.x0 <= bx.x1 + 0.3 && fb.x1 >= bx.x0 - 0.3 && fb.y0 <= bx.y1 + 0.3 && fb.y1 >= bx.y0 - 0.3 && Math.abs(fb.z - bx.z) < 0.25) {
            bx.x0 = Math.min(bx.x0, fb.x0); bx.x1 = Math.max(bx.x1, fb.x1);
            bx.y0 = Math.min(bx.y0, fb.y0); bx.y1 = Math.max(bx.y1, fb.y1);
            merged = true;
            break;
          }
        }
        if (!merged) boxes.push({ ...fb });
      }
      for (const bx of boxes) {
        const w = bx.x1 - bx.x0;
        const d = bx.y1 - bx.y0;
        if (w < 1.0 || d < 0.8 || w > 9.5 || d > 9.5 || w * d > 32) continue;
        const cx = (bx.x0 + bx.x1) * 0.5;
        const cy = (bx.y0 + bx.y1) * 0.5;
        // Round 7 (U-13)：1951 1/2 号楼中庭挑空区改由精确贴地退台轮廓护栏生成，跳过自动合并框避免图09中庭悬空错位蓝栏杆
        if (cx >= 402.0 && cx <= 434.0 && cy >= 274.0 && cy <= 353.0 && bx.z >= 1.5 && bx.z <= 6.2) continue;
        const checks = [
          { x: bx.x0 + 0.08, y: cy, nx: -1, ny: 0, x0: bx.x0, y0: bx.y0, x1: bx.x0, y1: bx.y1 },
          { x: bx.x1 - 0.08, y: cy, nx: 1, ny: 0, x0: bx.x1, y0: bx.y0, x1: bx.x1, y1: bx.y1 },
          { x: cx, y: bx.y0 + 0.08, nx: 0, ny: -1, x0: bx.x0, y0: bx.y0, x1: bx.x1, y1: bx.y0 },
          { x: cx, y: bx.y1 - 0.08, nx: 0, ny: 1, x0: bx.x0, y0: bx.y1, x1: bx.x1, y1: bx.y1 },
        ];
        for (const ch of checks) {
          const oh = this.sampleWalkableFloor(ch.x + ch.nx * 0.72, ch.y + ch.ny * 0.72, bx.z, { maxStepUp: 0.75, maxStepDown: 2.8 });
          // U-23：若平台该侧向外存在连续阶梯/缓坡连接（多点探测落差处于楼梯踏步坡度而非垂直深井），判定为楼梯出入口绝不封挡板！
          const ohNear = this.sampleWalkableFloor(ch.x + ch.nx * 0.36, ch.y + ch.ny * 0.36, bx.z, { maxStepUp: 0.95, maxStepDown: 1.35 });
          const ohFar = this.sampleWalkableFloor(ch.x + ch.nx * 1.35, ch.y + ch.ny * 1.35, oh ?? bx.z, { maxStepUp: 1.2, maxStepDown: 1.8 });
          const isStairConnection = (ohNear !== null && Math.abs(ohNear - bx.z) <= 0.75)
            || (oh !== null && oh >= bx.z - 1.35 && ohFar !== null && Math.abs(ohFar - oh) <= 1.25);
          if (isStairConnection) continue;
          if (oh === null || oh < bx.z - 0.95) {
            // 用紧凑胶囊探测扶手高度 (footZ+0.35..1.10) 是否已存在真实栏杆/墙体，避免低矮踏步误抑制两侧补护栏！
            const probeSeg = this._seg;
            probeSeg.start.set(ch.x + ch.nx * 0.14, ch.y + ch.ny * 0.14, bx.z + 0.45);
            probeSeg.end.set(ch.x + ch.nx * 0.14, ch.y + ch.ny * 0.14, bx.z + 1.05);
            const probeBox = this._box;
            probeBox.makeEmpty().expandByPoint(probeSeg.start).expandByPoint(probeSeg.end);
            probeBox.min.addScalar(-0.16);
            probeBox.max.addScalar(0.16);
            const wallHit = this._runCapsuleAgainstBvh(this.bvh, probeSeg, probeBox, 0.16, bx.z + 0.35);
            if (!wallHit.pushed) {
              const seg = { x0: ch.x0, y0: ch.y0, x1: ch.x1, y1: ch.y1, z: bx.z };
              segs.push(seg);
              const len = Math.hypot(seg.x1 - seg.x0, seg.y1 - seg.y0) || 1;
              const px = -(seg.y1 - seg.y0) / len * halfT;
              const py = (seg.x1 - seg.x0) / len * halfT;
              pushQuad(seg.x0 + px, seg.y0 + py, seg.x1 + px, seg.y1 + py, bx.z, bx.z + 1.28);
              pushQuad(seg.x1 - px, seg.y1 - py, seg.x0 - px, seg.y0 - py, bx.z, bx.z + 1.28);
            }
          }
        }
      }
    }
    this._trafficLandingSpecs.length = 0;
    const explicitWx2 = this._getWX2NativeLandingGuards();
    const explicit1951 = this._get1951LandingGuards();
    for (const ws of [...explicitWx2, ...explicit1951]) {
      const dup = segs.some(s =>
        Math.abs(s.z - ws.z) < 0.25 &&
        Math.hypot(s.x0 - ws.x0, s.y0 - ws.y0) < 0.35 &&
        Math.hypot(s.x1 - ws.x1, s.y1 - ws.y1) < 0.35
      );
      if (!dup) segs.push(ws);
    }
    this._appendGuardSegments(segs);
  }

  /** Round 7 (U-13)：1951 商业街 1/2 号楼 2F 退台与楼梯休息平台贴地连续护栏（严格留出 >= 1.4m 楼梯上下口净宽，零悬空错位）。 */
  _get1951LandingGuards() {
    return [
      // 1951 1 号楼 2F 临街东/南退台外沿连续防护（z = 4.65m，避开楼梯上口）
      { x0: 421.1, y0: 316.0, x1: 427.6, y1: 294.2, z: 4.65 },
      { x0: 429.4, y0: 290.8, x1: 431.4, y1: 287.0, z: 4.65 },
      // 1951 2 号楼 2F 退台外沿连续防护（z = 4.65m，留出步桥连廊与楼梯口 >= 1.6m）
      { x0: 414.8, y0: 325.4, x1: 413.4, y1: 332.2, z: 4.65 },
      { x0: 412.6, y0: 342.4, x1: 409.6, y1: 346.6, z: 4.65 },
    ];
  }

  _appendGuardSegments(segs) {
    const tris = [];
    const halfT = 0.09;
    const pushQuad = (x0, y0, x1, y1, z0, z1) => {
      tris.push(x0, y0, z0, x1, y1, z0, x1, y1, z1, x0, y0, z0, x1, y1, z1, x0, y0, z1);
    };
    for (const seg of segs) {
      const len = Math.hypot(seg.x1 - seg.x0, seg.y1 - seg.y0) || 1;
      const px = -(seg.y1 - seg.y0) / len * halfT;
      const py = (seg.x1 - seg.x0) / len * halfT;
      pushQuad(seg.x0 + px, seg.y0 + py, seg.x1 + px, seg.y1 + py, seg.z, seg.z + 1.28);
      pushQuad(seg.x1 - px, seg.y1 - py, seg.x0 - px, seg.y0 - py, seg.z, seg.z + 1.28);
    }
    this.addedStairGuards = segs;
    const chunks = [];
    if (tris.length >= 9) chunks.push(new Float32Array(tris));
    if (this._dormRailGuardTris.length >= 9) {
      chunks.push(new Float32Array(this._dormRailGuardTris));
      this._dormRailGuardTris.length = 0;
    }
    if (chunks.length) {
      const guardRes = this._buildSingleTree(chunks, 8);
      if (guardRes) {
        this.guardGeometry = guardRes.geometry;
        this.guardBvh = guardRes.bvh;
      }
    }
  }

  /** 设置当前关闭的教室单木门薄板阻挡列表（零重建 BVH，开关门实时生效）。 */
  setDynamicDoorBlockers(blockers = []) {
    this._dynamicDoorBlockers = Array.isArray(blockers) ? blockers : [];
  }

  getAddedStairGuards() {
    return this.addedStairGuards;
  }

  _isExemptPoint(px, py, pz) {
    for (let i = 0; i < this._exemptionBoxes.length; i++) {
      const b = this._exemptionBoxes[i];
      if (px >= b.minX && px <= b.maxX && py >= b.minY && py <= b.maxY && pz >= b.minZ && pz <= b.maxZ) {
        return true;
      }
    }
    return false;
  }

  _runCapsuleAgainstBvh(bvh, seg, box, radius, minIgnoreTopZ = -Infinity, prevX = null, prevY = null) {
    const triPoint = this._triPoint;
    const capPoint = this._capPoint;
    const delta = this._delta;
    const triNorm = this._tmpTriNorm;
    let pushed = false;
    let accNx = 0;
    let accNy = 0;
    let maxDepth = 0;

    bvh.shapecast({
      intersectsBounds: b => b.intersectsBox(box),
      intersectsTriangle: tri => {
        // 关键修复（图五/六/七小台阶双向空气墙）：忽略高度 <= minIgnoreTopZ 的低矮踏步与路缘石！
        if (Math.max(tri.a.z, tri.b.z, tri.c.z) <= minIgnoreTopZ) return false;
        const dist = tri.closestPointToSegment(seg, triPoint, capPoint);
        if (dist < radius) {
          // 关键修复（明远折廊空气墙 & 全校大跨度门洞）：按真实接触点 triPoint 判定豁免盒，杜绝长横栏/大墙质心在盒外漏判！
          if (this._isExemptPoint(triPoint.x, triPoint.y, triPoint.z)) return false;
          delta.subVectors(capPoint, triPoint);
          const len = delta.length();
          let ux = 0;
          let uy = 0;
          let depth = 0;
          if (len > 1e-6) {
            delta.multiplyScalar(1 / len);
            // 仅对近似竖向墙面（|nz| < 0.58）执行水平滑动推离，防止平地面/楼梯踏面误弹
            if (Math.abs(delta.z) < 0.58) {
              const hLen = Math.hypot(delta.x, delta.y);
              if (hLen > 1e-4) {
                ux = delta.x / hLen;
                uy = delta.y / hLen;
                depth = radius - len;
              }
            }
          } else {
            // P1-09：胶囊中心线恰好切穿薄墙三角面（len <= 1e-6）时退化使用三角形水平法线推离，绝不静默穿透！
            tri.getNormal(triNorm);
            if (Math.abs(triNorm.z) < 0.58) {
              const hLen = Math.hypot(triNorm.x, triNorm.y);
              if (hLen > 1e-4) {
                ux = triNorm.x / hLen;
                uy = triNorm.y / hLen;
                if (Number.isFinite(prevX) && Number.isFinite(prevY)) {
                  const dotPrev = (prevX - triPoint.x) * ux + (prevY - triPoint.y) * uy;
                  if (dotPrev < 0) {
                    ux = -ux;
                    uy = -uy;
                  }
                }
                depth = radius;
              }
            }
          }
          if (depth > 0) {
            const moveX = ux * depth;
            const moveY = uy * depth;
            seg.start.x += moveX;
            seg.start.y += moveY;
            seg.end.x += moveX;
            seg.end.y += moveY;
            box.min.x += moveX;
            box.max.x += moveX;
            box.min.y += moveY;
            box.max.y += moveY;
            accNx += ux * depth;
            accNy += uy * depth;
            if (depth > maxDepth) maxDepth = depth;
            pushed = true;
          }
        }
        return false;
      },
    });
    return { pushed, accNx, accNy, maxDepth };
  }

  /**
   * 3D 胶囊体碰撞推离（主要处理水平墙面滑动）。
   * - 室外使用 STEP_HEIGHT = 0.55m 踏步净空，彻底根治两级小台阶双向空气墙
   * - P2-13：跳跃 skipRailings 基于起跳地面高度 takeoffZ + 1.48 过滤护栏面，同时保持完整胶囊高度不压扁，杜绝二段跳穿实体墙/室内隔断
   * - P1-09：动态教室门使用上一步 prevX/prevY 判定推离侧，杜绝冲刺越过 v=0 被反向助推穿门
   */
  resolveCapsule(x, y, footZ, radius = 0.45, height = 1.65, options = {}) {
    if (!this.ready && !(options.indoor && (this.indoorReady || this._dynamicDoorBlockers.length > 0))) {
      return { x, y, z: footZ, hit: false, normal: [0, 0], depth: 0 };
    }

    const flying = Boolean(options.flying);
    const skipRailings = Boolean(options.skipRailings || flying);
    const baseZ = Number.isFinite(options.takeoffZ) ? Math.min(footZ, options.takeoffZ) : footZ;
    // 跳跃越栏时仅放行 <= baseZ + 1.48 的低矮护栏/栏杆，保持胶囊本体完整不压缩，确保 >=2.2m 实墙零穿模！
    const wallIgnoreTopZ = flying ? footZ + 1.48 : (skipRailings ? baseZ + 1.48 : footZ + STEP_HEIGHT);
    const startZ = footZ + (flying ? 1.48 : STEP_HEIGHT) + Math.min(0.24, radius * 0.45);
    const endZ = Math.max(startZ + 0.08, footZ + height - radius * 0.55);
    const seg = this._seg;
    seg.start.set(x, y, startZ);
    seg.end.set(x, y, endZ);

    const box = this._box;
    box.makeEmpty();
    box.expandByPoint(seg.start);
    box.expandByPoint(seg.end);
    box.min.addScalar(-radius);
    box.max.addScalar(radius);

    const prevX = Number.isFinite(options.prevX) ? options.prevX : null;
    const prevY = Number.isFinite(options.prevY) ? options.prevY : null;

    let hit = false;
    let accNx = 0;
    let accNy = 0;
    let maxDepth = 0;

    if (this.ready && this.bvh) {
      const r1 = this._runCapsuleAgainstBvh(this.bvh, seg, box, radius, wallIgnoreTopZ, prevX, prevY);
      if (r1.pushed) {
        hit = true;
        accNx += r1.accNx;
        accNy += r1.accNy;
        maxDepth = Math.max(maxDepth, r1.maxDepth);
      }
    }
    if (this.guardBvh && !skipRailings) {
      const rg = this._runCapsuleAgainstBvh(this.guardBvh, seg, box, radius, footZ + 0.15, prevX, prevY);
      if (rg.pushed) {
        hit = true;
        accNx += rg.accNx;
        accNy += rg.accNy;
        maxDepth = Math.max(maxDepth, rg.maxDepth);
      }
    }

    if (options.indoor && this.indoorReady && this.indoorWallBvh) {
      // 关键修复（教室阶梯免跳 + P2-13 二段跳防穿室内隔断/书架）：
      // 仅忽略 <= baseZ + 1.48 的低矮栏杆（且胶囊仍从 footZ+0.36 起算）
      const indoorMinIgnore = flying ? footZ + 1.48 : (skipRailings ? baseZ + 1.48 : footZ + 0.36);
      const inStartZ = footZ + 0.36;
      const inEndZ = Math.max(inStartZ + 0.1, footZ + height - 0.15);
      seg.start.z = inStartZ;
      seg.end.z = inEndZ;
      box.min.z = inStartZ - radius;
      box.max.z = inEndZ + radius;
      const r2 = this._runCapsuleAgainstBvh(this.indoorWallBvh, seg, box, radius, indoorMinIgnore, prevX, prevY);
      if (r2.pushed) {
        hit = true;
        accNx += r2.accNx;
        accNy += r2.accNy;
        maxDepth = Math.max(maxDepth, r2.maxDepth);
      }
    }

    if (options.indoor && this._dynamicDoorBlockers.length) {
      let curX = seg.start.x;
      let curY = seg.start.y;
      for (let i = 0; i < this._dynamicDoorBlockers.length; i++) {
        const d = this._dynamicDoorBlockers[i];
        if (footZ + height < d.z0 || footZ > d.z1) continue;
        const dx = curX - d.cx;
        const dy = curY - d.cy;
        const u = dx * d.cosY + dy * d.sinY;
        const v = -dx * d.sinY + dy * d.cosY;
        if (d.isSolidBox) {
          // 实体块状家具 OBB（如宿舍上床下桌）：四向最小穿透轴平滑推离，杜绝侧撞瞬移或穿入桌柜
          const hw = d.halfW + radius;
          const ht = d.halfT + radius;
          if (Math.abs(u) < hw && Math.abs(v) < ht) {
            const penU = hw - Math.abs(u);
            const penV = ht - Math.abs(v);
            let nx, ny, pushDist;
            if (penU < penV) {
              const sU = u >= 0 ? 1 : -1;
              nx = d.cosY * sU;
              ny = d.sinY * sU;
              pushDist = penU;
            } else {
              const sV = v >= 0 ? 1 : -1;
              nx = -d.sinY * sV;
              ny = d.cosY * sV;
              pushDist = penV;
            }
            curX += nx * pushDist;
            curY += ny * pushDist;
            accNx += nx * pushDist;
            accNy += ny * pushDist;
            if (pushDist > maxDepth) maxDepth = pushDist;
            hit = true;
          }
          continue;
        }
        const hw = d.halfW + radius * 0.65;
        const ht = d.halfT + radius;
        if (Math.abs(u) <= hw && Math.abs(v) < ht) {
          let sign = v >= 0 ? 1 : -1;
          if (Number.isFinite(prevX) && Number.isFinite(prevY)) {
            const pV = -(prevX - d.cx) * d.sinY + (prevY - d.cy) * d.cosY;
            if (Math.abs(pV) > 1e-4) sign = pV >= 0 ? 1 : -1;
          }
          // 若本步已越过门/隔墙中心（sign 与 v 异号），推离距离须加上 |v| 以送回原侧
          const pushDist = (v * sign < 0) ? (ht + Math.abs(v)) : (ht - Math.abs(v));
          const nx = -d.sinY * sign;
          const ny = d.cosY * sign;
          curX += nx * pushDist;
          curY += ny * pushDist;
          accNx += nx * pushDist;
          accNy += ny * pushDist;
          if (pushDist > maxDepth) maxDepth = pushDist;
          hit = true;
        }
      }
      seg.start.x = curX;
      seg.start.y = curY;
    }

    const nLen = Math.hypot(accNx, accNy);
    const normal = nLen > 1e-6 ? [accNx / nLen, accNy / nLen] : [0, 0];

    return {
      x: seg.start.x,
      y: seg.start.y,
      z: footZ,
      hit,
      normal,
      depth: maxDepth,
    };
  }

  trackHeight(x, y) {
    if (!this.track) return null;
    this._ray.set(this._triPoint.set(x, y, 7), this._delta.set(0, 0, -1));
    return this.track.bvh.raycastFirst(this._ray, THREE.DoubleSide, 0, 7)?.point.z ?? null;
  }

  /**
   * 室内/室外铺装与楼梯可行走表面高程采样（5 点射线防止踏步缝隙漏踩）。
   */
  sampleWalkableFloor(x, y, currentZ = 0, { maxStepUp = 0.62, maxStepDown = 1.85, includeWebTargets = false } = {}) {
    if ((!this.floorReady || !this.floorBvh) && !(includeWebTargets && this.webReady && this.webTargetBvh)) return null;
    const originZ = currentZ + maxStepUp;
    const maxDist = maxStepUp + maxStepDown;
    const dir = this._delta.set(0, 0, -1);
    let bestZ = -Infinity;
    let found = false;
    const check = (tree) => {
      for (let i = 0; i < FLOOR_SAMPLE_OFFSETS.length; i++) {
        const [ox, oy] = FLOOR_SAMPLE_OFFSETS[i];
        this._ray.set(this._triPoint.set(x + ox, y + oy, originZ), dir);
        const hit = tree.raycastFirst(this._ray, THREE.DoubleSide, 0.01, maxDist);
        if (hit) {
          const hz = originZ - hit.distance;
          if (hz <= currentZ + maxStepUp && hz >= currentZ - maxStepDown) {
            if (hz > bestZ) {
              bestZ = hz;
              found = true;
            }
          }
        }
      }
    };
    if (this.floorReady && this.floorBvh) check(this.floorBvh);
    if (includeWebTargets && this.webReady && this.webTargetBvh) check(this.webTargetBvh);
    return found ? bestZ : null;
  }

  /**
   * 通用 3D 射线拾取（供蜘蛛侠飞丝等技能勾取建筑外墙、屋顶、桥面、校名红字、树木、车辆或室内墙体）。
   * 返回 { point: THREE.Vector3, normal: THREE.Vector3, distance: number } | null
   */
  raycastTarget(origin, direction, maxDist = 480, { indoor = false, minDist = 1.5, includeWebTargets = true } = {}) {
    if (!this.ready && !this.floorReady && !this.webReady && !(indoor && this.indoorReady)) return null;
    const len = direction.length();
    if (len < 1e-6) return null;
    const dir = this._delta.copy(direction).multiplyScalar(1 / len);
    this._ray.set(origin, dir);
    let bestHit = null;
    const checkTree = (tree) => {
      if (!tree) return;
      const h = tree.raycastFirst(this._ray, THREE.DoubleSide, minDist, maxDist);
      if (h && (!bestHit || h.distance < bestHit.distance)) bestHit = h;
    };
    if (this.ready && this.bvh) checkTree(this.bvh);
    if (this.floorReady && this.floorBvh) checkTree(this.floorBvh);
    if (includeWebTargets && this.webReady && this.webTargetBvh) checkTree(this.webTargetBvh);
    if (indoor && this.indoorReady && this.indoorWallBvh) checkTree(this.indoorWallBvh);
    if (!bestHit) return null;
    const point = new THREE.Vector3().copy(origin).addScaledVector(dir, bestHit.distance);
    const normal = bestHit.face?.normal ? bestHit.face.normal.clone().normalize() : dir.clone().negate();
    if (normal.dot(dir) > 0) normal.negate();
    return { point, normal, distance: bestHit.distance };
  }

  /**
   * 头顶净空检测（U-02 蹲/趴恢复站立前防穿顶）：
   * 从 footZ + 0.35 沿 +Z 多点发射短射线，检查目标身高 targetHeight 内是否有实体楼板/梁/顶棚遮挡。
   */
  hasHeadroom(x, y, footZ = 0, targetHeight = 1.68, { indoor = false, radius = 0.24 } = {}) {
    const startZ = footZ + 0.35;
    const needed = targetHeight - 0.35 + 0.06;
    if (needed <= 0.05) return true;
    if (!this.ready && !this.floorReady && !(indoor && this.indoorReady)) return true;

    const dir = this._delta.set(0, 0, 1);
    const offsets = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]];
    const checkTree = (tree) => {
      if (!tree) return false;
      for (let i = 0; i < offsets.length; i++) {
        const [ox, oy] = offsets[i];
        this._ray.set(this._triPoint.set(x + ox, y + oy, startZ), dir);
        const hit = tree.raycastFirst(this._ray, THREE.DoubleSide, 0.04, needed);
        if (hit) return true;
      }
      return false;
    };
    if (this.ready && checkTree(this.bvh)) return false;
    if (this.floorReady && checkTree(this.floorBvh)) return false;
    if (indoor && this.indoorReady && checkTree(this.indoorWallBvh)) return false;
    return true;
  }

  /**
   * 地面点地拾取（U-03 鼠标模式右键点地）：
   * 优先求交 floorBvh 可行走朝上面，室外回退沿射线与 elevation.sample 迭代求交；
   * 若更近处被实墙阻挡则标记 hitWall，防止隔墙点地。
   */
  raycastGround(origin, direction, maxDist = 60, { indoor = false, elevation = null, minDist = 0.5, refZ = 0 } = {}) {
    const len = direction.length();
    if (len < 1e-6) return null;
    const dir = this._delta.copy(direction).multiplyScalar(1 / len);
    this._ray.set(origin, dir);

    // 先测最近竖墙距离，避免穿透实墙选中墙后地面
    let wallDist = Infinity;
    let wallPoint = null;
    const checkWall = (tree) => {
      if (!tree) return;
      const h = tree.raycastFirst(this._ray, THREE.DoubleSide, minDist, maxDist);
      if (h && h.distance < wallDist) {
        const nz = Math.abs(h.face?.normal?.z ?? 0);
        if (nz < 0.55) {
          wallDist = h.distance;
          wallPoint = new THREE.Vector3().copy(origin).addScaledVector(dir, h.distance);
        }
      }
    };
    if (this.ready && this.bvh) checkWall(this.bvh);
    if (indoor && this.indoorReady && this.indoorWallBvh) checkWall(this.indoorWallBvh);

    let bestDist = Infinity;
    let bestPoint = null;
    let bestNormal = null;

    if (this.floorReady && this.floorBvh) {
      const fh = this.floorBvh.raycastFirst(this._ray, THREE.DoubleSide, minDist, Math.min(maxDist, wallDist + 0.15));
      if (fh) {
        const nz = Math.abs(fh.face?.normal?.z ?? 1);
        if (nz >= 0.52 && fh.distance <= wallDist + 0.12) {
          bestDist = fh.distance;
          bestPoint = new THREE.Vector3().copy(origin).addScaledVector(dir, fh.distance);
          bestNormal = fh.face?.normal ? fh.face.normal.clone().normalize() : new THREE.Vector3(0, 0, 1);
          if (bestNormal.z < 0) bestNormal.negate();
        }
      }
    }

    // 室外兜底：若 floorBvh 未覆盖（如草坪/路面/校外大地面）则沿射线与 elevation.sample 求交
    if (!indoor && elevation && dir.z < -0.015) {
      const sampleElev = (sx, sy, sz) => (typeof elevation === 'function' ? elevation(sx, sy, sz) : (elevation.sample?.(sx, sy, sz) ?? 0));
      const limit = Math.min(maxDist, bestDist, wallDist);
      const step = 1.25;
      let prevT = minDist;
      let prevDiff = (origin.z + dir.z * prevT) - sampleElev(origin.x + dir.x * prevT, origin.y + dir.y * prevT, refZ);
      for (let t = minDist + step; t <= limit; t += step) {
        const rx = origin.x + dir.x * t;
        const ry = origin.y + dir.y * t;
        const rz = origin.z + dir.z * t;
        const ez = sampleElev(rx, ry, refZ);
        const diff = rz - ez;
        if (prevDiff >= 0 && diff <= 0) {
          let lo = prevT;
          let hi = t;
          for (let k = 0; k < 6; k++) {
            const mid = (lo + hi) * 0.5;
            const mx = origin.x + dir.x * mid;
            const my = origin.y + dir.y * mid;
            const mz = origin.z + dir.z * mid;
            if (mz - sampleElev(mx, my, refZ) > 0) lo = mid;
            else hi = mid;
          }
          const hitT = (lo + hi) * 0.5;
          if (hitT < bestDist && hitT <= wallDist + 0.1) {
            const hx = origin.x + dir.x * hitT;
            const hy = origin.y + dir.y * hitT;
            const hz = sampleElev(hx, hy, refZ);
            bestDist = hitT;
            bestPoint = new THREE.Vector3(hx, hy, hz);
            bestNormal = new THREE.Vector3(0, 0, 1);
          }
          break;
        }
        prevT = t;
        prevDiff = diff;
      }
    }

    if (bestPoint) {
      return { point: bestPoint, normal: bestNormal ?? new THREE.Vector3(0, 0, 1), distance: bestDist, blockedByWall: false };
    }
    if (wallPoint && wallDist <= maxDist) {
      return { point: wallPoint, normal: new THREE.Vector3(0, 0, 1), distance: wallDist, blockedByWall: true };
    }
    return null;
  }

  /**
   * 相机防穿墙弹簧臂：室内外统一检测墙体，室内额外检测 indoorWallBvh（隔墙/梁柱/书架），
   * 支持 options.minHitDist（如宿舍上铺熟睡传 0.72m 跳过本床护栏/蚊帐杆，仅阻挡对面床铺或实墙）。
   */
  raycastCamera(target, desiredEye, minDist = 0.65, wallPadding = 0.30, options = {}) {
    const dir = this._delta.subVectors(desiredEye, target);
    const maxDist = dir.length();
    if ((!this.ready && !this.indoorReady) || maxDist < minDist + 0.05) return maxDist;

    dir.multiplyScalar(1 / maxDist);
    this._ray.set(target, dir);
    const rayStart = Number.isFinite(options.minHitDist) ? Math.max(0.05, options.minHitDist) : 0.12;
    let best = maxDist;
    if (this.ready && this.bvh) {
      const hit = this.bvh.raycastFirst(this._ray, THREE.DoubleSide, rayStart, maxDist);
      if (hit) best = Math.min(best, hit.distance - wallPadding);
    }
    if (options.indoor && this.indoorReady && this.indoorWallBvh) {
      const hit2 = this.indoorWallBvh.raycastFirst(this._ray, THREE.DoubleSide, rayStart, maxDist);
      if (hit2) best = Math.min(best, hit2.distance - wallPadding);
    }
    // 室内额外检测 floorBvh，防止相机向上穿进 3.0m 天花板/上层楼板造成遮挡（图三）
    if (options.indoor && this.floorReady && this.floorBvh) {
      const hit3 = this.floorBvh.raycastFirst(this._ray, THREE.DoubleSide, rayStart, maxDist);
      if (hit3) best = Math.min(best, hit3.distance - wallPadding);
    }
    return Math.max(minDist, Math.min(maxDist, best));
  }

  getStats() {
    return {
      ready: this.ready,
      floorReady: this.floorReady,
      indoorReady: this.indoorReady,
      triangles: this._triCount,
      floorTriangles: this._floorTriCount,
      indoorTriangles: this._indoorTriCount,
      exemptionBoxes: this._exemptionBoxes.length,
      buildMs: this.buildMs,
    };
  }

  dispose() {
    this.geometry?.dispose?.();
    this.floorGeometry?.dispose?.();
    this.track?.geometry.dispose();
    this.track = null;
    this.indoorWallGeometry?.dispose?.();
    this.guardGeometry?.dispose?.();
    this.webTargetGeometry?.dispose?.();
    if (this.mesh?.material) {
      if (Array.isArray(this.mesh.material)) this.mesh.material.forEach(m => m?.dispose?.());
      else this.mesh.material.dispose?.();
    }
    this.geometry = null;
    this.floorGeometry = null;
    this.indoorWallGeometry = null;
    this.guardGeometry = null;
    this.webTargetGeometry = null;
    this.bvh = null;
    this.floorBvh = null;
    this.webTargetBvh = null;
    this.indoorWallBvh = null;
    this.guardBvh = null;
    this.addedStairGuards = [];
    this.mesh = null;
    this.ready = false;
    this.floorReady = false;
    this.indoorReady = false;
    this.webReady = false;
  }
}
