/**
 * 基于 three-mesh-bvh 的双树分层 3D 网格碰撞器（无 stride 跳面破洞）：
 * - wallBvh：室外全结构竖向碰撞墙（wall/hero/floor/terrace/basement/sport/park/court/viaduct）
 * - floorBvh：可行走楼板与室内楼梯/坡道面（floor/hero/terrace/basement 朝上面，支持 1F->2F->3F 走楼梯）
 * - indoorWallBvh：按需收录室内家具/隔墙（inside 组），仅在 indoor-roam 启用
 * - 支持通用门洞/台阶豁免盒 addExemptionBox 与精确法线推离 resolveCapsule
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const MAX_WALL_TRIANGLES = 1_600_000;
const MAX_FLOOR_TRIANGLES = 1_600_000;
const MAX_INDOOR_TRIANGLES = 240_000;
const MAX_WEB_TRIANGLES = 360_000;
const STEP_HEIGHT = 0.55;

const WALL_GROUPS = new Set(['wall', 'hero', 'floor', 'terrace', 'basement', 'sport', 'park', 'court', 'viaduct']);
const FLOOR_GROUPS = new Set(['floor', 'hero', 'terrace', 'basement', 'wall', 'roof', 'park', 'court', 'land', 'sport']);
const WEB_TARGET_GROUPS = new Set(['sign', 'car', 'bus', 'seats', 'prop', 'leaves']);

const FLOOR_SAMPLE_OFFSETS = [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]];

const DEFAULT_EXEMPTION_BOXES = [
  // 逸夫图书馆正面大台阶与二层玻璃大门通道（x∈[-13.5, 7.5], y∈[70.0, 86.2], z≤7.2）
  { minX: -13.5, minY: 70.0, minZ: -1.0, maxX: 7.5, maxY: 86.2, maxZ: 7.2 },
  // 明远湖折廊东西两侧新开台阶通道（y∈[-79.6, -76.2], z≤2.35）
  { minX: -138.0, minY: -79.6, minZ: -0.5, maxX: -129.0, maxY: -76.2, maxZ: 2.35 },
  // 明远湖折廊内部通行净空走廊（杜绝任何装饰/栏杆杂面挡路形成空气墙）
  { minX: -134.6, minY: -114.0, minZ: 0.95, maxX: -132.4, maxY: -65.0, maxZ: 2.6 },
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
      const idx = Math.min(2, cuts.length - 1);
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
  addSpecMesh(spec, xyz, ind, instanceMatrices) {
    if (!xyz?.length || !ind?.length || !instanceMatrices?.length) return;
    const g = spec.g;
    const isCampusEdge = g === 'outside' && /校园界面/.test(spec.name || '');
    const isProvingTrack = g === 'sport' && /汽车试验场|试车场/.test(spec.name || '');
    const isSunkenRailing = /鸿渐园|生活荟|下沉天井|护栏|栏杆/.test(spec.name || '');
    const isWallGroup = WALL_GROUPS.has(g) || isCampusEdge;
    const isFloorGroup = FLOOR_GROUPS.has(g);
    const isInsideGroup = g === 'inside';
    const isRedSign = /红色校名|校徽|题字/.test(spec.name || '');
    const isWebTargetGroup = WEB_TARGET_GROUPS.has(g) || isRedSign;
    const isHighHeroTarget = g === 'hero' && /图书馆|北辰楼|体育馆/.test(spec.name || '');
    const isClassroomInside = isInsideGroup && /教室模块/.test(spec.name || '');
    if (!isWallGroup && !isFloorGroup && !isInsideGroup && !isWebTargetGroup && !isHighHeroTarget) return;

    // 关键修复：
    // 1) 鸿渐园/生活荟的白木栏杆细竖杆仅存在于 fullLOD
    // 2) roof 组 51/53 个屋顶在 lowLOD 被砍掉 85%~97% 面片，必须全量 LOD 才能无洞行走！
    // 3) 「长安大学」红色校名、路牌、车辆必须全量 LOD 收录进飞丝与站立目标树！
    const useFullLodForRailing = /鸿渐园 · (下沉天井|入口导览|蓝字校训)|生活荟 · 双层平台/.test(spec.name || '');
    const useFullLodForRoof = g === 'roof' || (g === 'wall' && /屋面|屋顶|屋冠/.test(spec.name || ''));
    const useFullLodForWeb = isRedSign || g === 'sign' || g === 'car' || g === 'bus' || isHighHeroTarget;
    const limit = (useFullLodForRailing || useFullLodForRoof || useFullLodForWeb) ? ind.length : this._pickLowLodLimit(spec, ind.length);
    if (!limit || limit < 3) return;

    // 针对高面数小物件做面积阈值过滤；对 hero 检索台/书车与北侧护壁采用更精细阈值防止穿模
    const minWallArea = g === 'hero' ? 0.02 : (g === 'sport' || isCampusEdge) ? 0.06 : (g === 'park' || g === 'court') ? 0.08 : 0.14;
    const minWallArea2 = (minWallArea * 2) * (minWallArea * 2);
    const railingArea2 = (0.003 * 2) * (0.003 * 2);

    const wallOut = (isWallGroup && this._triCount < this.maxTriangles) ? [] : null;
    const floorOut = (isFloorGroup && this._floorTriCount < this.maxFloorTriangles) ? [] : null;
    const indoorOut = (isInsideGroup && this._indoorTriCount < this.maxIndoorTriangles) ? [] : null;
    const webOut = ((isWebTargetGroup || isHighHeroTarget) && this._webTriCount < MAX_WEB_TRIANGLES) ? [] : null;
    if (!wallOut && !floorOut && !indoorOut && !webOut) return;

    const maxInstForInside = isInsideGroup ? Math.min(instanceMatrices.length, 64) : instanceMatrices.length;

    const isTrafficOrDormStair = /交通与共享空间/.test(spec.name || '') || (g === 'floor' && /(公寓.*· (首层|标准层|顶层)|街区 [1-4] 号楼 · 首层)/.test(spec.name || ''));
    const isLandingScanTarget = isTrafficOrDormStair;
    const is1951Shop5Inside = isInsideGroup && /一九五一 5 号楼 · 首层室内/.test(spec.name || '');
    const isClassroomModule = isInsideGroup && /^教室模块/.test(spec.name || '');
    const isWX2Traffic = /^WX2 · [1-5]F · 交通与共享空间$/.test(spec.name || '');
    const isWX2Outer = spec.name === 'WX2 · 外墙与屋面';
    const specC = spec.c ?? [0, 0, 0];
    const wx2FlMatch = isWX2Traffic ? spec.name.match(/([1-5])F/) : null;
    const wx2FloorTopZ = wx2FlMatch ? [0.31, 4.42, 8.53, 12.63, 16.74][Math.max(0, Math.min(4, Number(wx2FlMatch[1]) - 1))] : 0;

    for (let mIdx = 0; mIdx < maxInstForInside; mIdx++) {
      const mat = instanceMatrices[mIdx];
      const e = mat.elements ?? mat;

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
        const isRoofSurface = g === 'roof' || (g === 'wall' && /屋面|屋顶|屋冠/.test(spec.name || '') && mz > 4.5);
        const effFloorNzn = isRoofSurface ? Math.abs(nzn) : nzn;
        if (floorOut && effFloorNzn >= minFloorNzn && this._floorTriCount + floorOut.length / 9 < this.maxFloorTriangles) {
          const minFloorArea2 = g === 'land' ? 0.04 : 0.004;
          if (area2 >= minFloorArea2) {
            floorOut.push(ax, ay, az, bx, by, bz, cx, cy, cz);
          }
        }
        if (landingRaw && nzn >= 0.88 && (maxZ - minZ) < 0.08 && area2 >= 0.5) {
          if (minZ < instMinZ) instMinZ = minZ;
          landingRaw.push({ x0: Math.min(ax, bx, cx), x1: Math.max(ax, bx, cx), y0: Math.min(ay, by, cy), y1: Math.max(ay, by, cy), z: mz });
        }

        // 竖向结构墙体（覆盖 1F~12F 全部外墙、隔墙与中庭护栏；鸿渐园/生活荟及全校教学楼/宿舍楼梯细栏杆采用精细阈值防缺失！）
        const maxWallAbsNzn = isProvingTrack ? 0.32 : 0.65;
        const inRailingHeight = maxZ >= 0.25 && minZ <= 1.85;
        if ((useFullLodForRailing || useFullLodForRoof || useFullLodForWeb) && !useFullLodForRailing && i >= this._pickLowLodLimit(spec, ind.length)) continue;
        if (useFullLodForRailing && !inRailingHeight && i >= this._pickLowLodLimit(spec, ind.length)) continue;
        const effWallArea2 = ((isSunkenRailing && inRailingHeight) || isTrafficOrDormStair) ? railingArea2 : minWallArea2;
        if (wallOut && minZ <= 42.0 && Math.abs(nzn) <= maxWallAbsNzn && area2 >= effWallArea2 && this._triCount + wallOut.length / 9 < this.maxTriangles) {
          const skipLowParkEdge = (g === 'park' || g === 'court') && maxZ < 1.5;
          if (!skipLowParkEdge && !this._isExempt(mx, my, mz, maxZ)) {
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
    const c = Math.cos(0.029), s = Math.sin(0.029);
    const toWorld = (u, v) => [-1167 + c * u + s * v, 106 - s * u + c * v];
    const segs = [
      [-44.0, -9.0, -30.0, -9.0],   // 南侧木栈道边栏杆
      [-30.0, -9.0, -30.0, 6.2],    // 下沉坑东侧竖向栏杆
      [-30.0, 6.2, -16.0, 6.2],     // 三跑阶梯南侧上层护栏
      [-16.5, 6.2, -16.5, 9.83],    // 主阶梯南立柱端头护栏（补齐缺口）
      [-36.0, 18.0, -16.5, 18.0],   // 三跑阶梯北侧上层护栏（补齐整段漏加！）
      [-16.5, 14.45, -16.5, 18.0],  // 主阶梯北立柱端头护栏
      [-43.5, -9.0, -43.5, 10.2],   // 下沉坑西侧栏杆
      [-43.5, 10.2, -36.0, 10.2],   // 西北端转角栏杆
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

    // 自动排查并封堵全校所有教学楼/宿舍/商铺楼梯半平台两侧临空无护栏缺口
    if (this.floorReady && this.ready && this._trafficLandingSpecs.length) {
      this._autoSealStairLandingGuards();
    } else if (this.floorReady && this.ready && this._triCount > 1000) {
      this._appendGuardSegments(this._getWX2NativeLandingGuards());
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
        const checks = [
          { x: bx.x0 + 0.08, y: cy, nx: -1, ny: 0, x0: bx.x0, y0: bx.y0, x1: bx.x0, y1: bx.y1 },
          { x: bx.x1 - 0.08, y: cy, nx: 1, ny: 0, x0: bx.x1, y0: bx.y0, x1: bx.x1, y1: bx.y1 },
          { x: cx, y: bx.y0 + 0.08, nx: 0, ny: -1, x0: bx.x0, y0: bx.y0, x1: bx.x1, y1: bx.y0 },
          { x: cx, y: bx.y1 - 0.08, nx: 0, ny: 1, x0: bx.x0, y0: bx.y1, x1: bx.x1, y1: bx.y1 },
        ];
        for (const ch of checks) {
          const oh = this.sampleWalkableFloor(ch.x + ch.nx * 0.72, ch.y + ch.ny * 0.72, bx.z, { maxStepUp: 0.75, maxStepDown: 2.8 });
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
    for (const ws of explicitWx2) {
      const dup = segs.some(s =>
        Math.abs(s.z - ws.z) < 0.25 &&
        Math.hypot(s.x0 - ws.x0, s.y0 - ws.y0) < 0.35 &&
        Math.hypot(s.x1 - ws.x1, s.y1 - ws.y1) < 0.35
      );
      if (!dup) segs.push(ws);
    }
    this._appendGuardSegments(segs);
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
    if (tris.length >= 9) {
      const guardRes = this._buildSingleTree([new Float32Array(tris)], 8);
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

  _runCapsuleAgainstBvh(bvh, seg, box, radius, minIgnoreTopZ = -Infinity) {
    const triPoint = this._triPoint;
    const capPoint = this._capPoint;
    const delta = this._delta;
    let pushed = false;
    let accNx = 0;
    let accNy = 0;
    let maxDepth = 0;

    bvh.shapecast({
      intersectsBounds: b => b.intersectsBox(box),
      intersectsTriangle: tri => {
        // 关键修复（图五/六/七小台阶双向空气墙）：忽略高度 <= footZ + STEP_HEIGHT 的低矮踏步与路缘石！
        if (Math.max(tri.a.z, tri.b.z, tri.c.z) <= minIgnoreTopZ) return false;
        const dist = tri.closestPointToSegment(seg, triPoint, capPoint);
        if (dist < radius) {
          // 关键修复（明远折廊空气墙 & 全校大跨度门洞）：按真实接触点 triPoint 判定豁免盒，杜绝长横栏/大墙质心在盒外漏判！
          if (this._isExemptPoint(triPoint.x, triPoint.y, triPoint.z)) return false;
          delta.subVectors(capPoint, triPoint);
          const len = delta.length();
          if (len > 1e-6) {
            delta.multiplyScalar(1 / len);
            // 仅对近似竖向墙面（|nz| < 0.58）执行水平滑动推离，防止平地面/楼梯踏面误弹
            if (Math.abs(delta.z) < 0.58) {
              const depth = radius - len;
              const hLen = Math.hypot(delta.x, delta.y);
              if (hLen > 1e-4) {
                const ux = delta.x / hLen;
                const uy = delta.y / hLen;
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
          }
        }
        return false;
      },
    });
    return { pushed, accNx, accNy, maxDepth };
  }

  /**
   * 3D 胶囊体碰撞推离（主要处理水平墙面滑动）。
   * - 室外使用 STEP_HEIGHT = 0.48m 踏步净空，彻底根治 21A/采芹苑等两级小台阶双向空气墙
   * - 室内家具/沙发（indoorWallBvh）使用较低起算高度 footZ + 0.16m，牢牢挡住沙发/桌椅不穿模不站上去
   */
  resolveCapsule(x, y, footZ, radius = 0.45, height = 1.65, options = {}) {
    if (!this.ready && !(options.indoor && (this.indoorReady || this._dynamicDoorBlockers.length > 0))) {
      return { x, y, z: footZ, hit: false, normal: [0, 0], depth: 0 };
    }

    const skipRailings = Boolean(options.skipRailings || options.flying);
    // 跳跃越栏或飞行模式下抬高忽略阈值，仅放行 <= 1.48m 的建筑护栏/矮墙/楼梯扶手，完整保留实体整层高墙防穿模！
    const wallIgnoreTopZ = skipRailings ? footZ + 1.48 : footZ + STEP_HEIGHT;
    const startZ = footZ + (skipRailings ? 1.48 : STEP_HEIGHT) + Math.min(0.24, radius * 0.45);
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

    let hit = false;
    let accNx = 0;
    let accNy = 0;
    let maxDepth = 0;

    if (this.ready && this.bvh) {
      const r1 = this._runCapsuleAgainstBvh(this.bvh, seg, box, radius, wallIgnoreTopZ);
      if (r1.pushed) {
        hit = true;
        accNx += r1.accNx;
        accNy += r1.accNy;
        maxDepth = Math.max(maxDepth, r1.maxDepth);
      }
    }
    if (this.guardBvh && !skipRailings) {
      const rg = this._runCapsuleAgainstBvh(this.guardBvh, seg, box, radius, footZ + 0.15);
      if (rg.pushed) {
        hit = true;
        accNx += rg.accNx;
        accNy += rg.accNy;
        maxDepth = Math.max(maxDepth, rg.maxDepth);
      }
    }

    if (options.indoor && this.indoorReady && this.indoorWallBvh) {
      // 关键修复（图五教室阶梯免跳）：忽略 <= 0.36m 低矮踏步立面，同时牢牢挡住课桌/椅子/沙发/墙体不穿模！
      const indoorMinIgnore = skipRailings ? footZ + 1.48 : footZ + 0.36;
      const inStartZ = indoorMinIgnore;
      const inEndZ = Math.max(inStartZ + 0.1, footZ + height - 0.15);
      seg.start.z = inStartZ;
      seg.end.z = inEndZ;
      box.min.z = inStartZ - radius;
      box.max.z = inEndZ + radius;
      const r2 = this._runCapsuleAgainstBvh(this.indoorWallBvh, seg, box, radius, indoorMinIgnore);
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
        const hw = d.halfW + radius * 0.65;
        const ht = d.halfT + radius;
        if (Math.abs(u) <= hw && Math.abs(v) < ht) {
          const sign = v >= 0 ? 1 : -1;
          const depth = ht - Math.abs(v);
          const nx = -d.sinY * sign;
          const ny = d.cosY * sign;
          curX += nx * depth;
          curY += ny * depth;
          accNx += nx * depth;
          accNy += ny * depth;
          if (depth > maxDepth) maxDepth = depth;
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
   * 相机防穿墙弹簧臂：室内外统一检测墙体，室内额外检测 indoorWallBvh（隔墙/梁柱/书架），彻底消除教室旋转遮挡！
   */
  raycastCamera(target, desiredEye, minDist = 0.65, wallPadding = 0.30, options = {}) {
    const dir = this._delta.subVectors(desiredEye, target);
    const maxDist = dir.length();
    if ((!this.ready && !this.indoorReady) || maxDist < minDist + 0.05) return maxDist;

    dir.multiplyScalar(1 / maxDist);
    this._ray.set(target, dir);
    let best = maxDist;
    if (this.ready && this.bvh) {
      const hit = this.bvh.raycastFirst(this._ray, THREE.DoubleSide, 0.12, maxDist);
      if (hit) best = Math.min(best, hit.distance - wallPadding);
    }
    if (options.indoor && this.indoorReady && this.indoorWallBvh) {
      const hit2 = this.indoorWallBvh.raycastFirst(this._ray, THREE.DoubleSide, 0.12, maxDist);
      if (hit2) best = Math.min(best, hit2.distance - wallPadding);
    }
    // 室内额外检测 floorBvh，防止相机向上穿进 3.0m 天花板/上层楼板造成遮挡（图三）
    if (options.indoor && this.floorReady && this.floorBvh) {
      const hit3 = this.floorBvh.raycastFirst(this._ray, THREE.DoubleSide, 0.12, maxDist);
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
    this.indoorWallGeometry?.dispose?.();
    this.guardGeometry?.dispose?.();
    this.webTargetGeometry?.dispose?.();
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
  }
}
