/**
 * CHU-World Round 7/8 Bugfix (#6 / #10 / #5)：真实校园步行路网图与 60m×60m 网格均匀配额引擎。
 * - 从 OSM 分别提取步道与车行道，按 2.5m 容差合并路口节点；
 * - 启动期用 building(margin=0.95m)、water(margin=1.2m)、下沉天井、bush 与 bvh.resolveCapsule 预净化脏边，
 *   确保即便在远景 fastOffscreen 状态下推进，NPC 也不钻墙、不穿栏、不入水；
 * - 空路网输入（如单测 { features: [] }）自动回退内置安全校验主干交叉图；
 * - nextEdgeFrom() 按平滑前向/转弯夹角选边，严禁非尽头路口无故 180° 往复折返。
 */

function isInSunkenPitWorld(x, y) {
  const u = (x - (-1151.1)) * Math.cos(-0.27) - (y - 107.6) * Math.sin(-0.27);
  const v = (x - (-1151.1)) * Math.sin(-0.27) + (y - 107.6) * Math.cos(-0.27);
  if (u > -46.5 && u < -9.0 && v > -20.0 && v < 8.0) return true;
  if (u > -60.0 && u < -38.0 && v > -6.5 && v < 18.0) return true;
  return false;
}

const SIDEWALKS = new Set(['footway', 'pedestrian', 'path', 'steps']);
export const WALK_ANCHOR_ROUTES = [
  [[-32, 22], [18, 22], [18, 50], [-32, 50]],                       // 图书馆南广场
  [[-15, -30], [22, -30], [22, -110], [-15, -110]],                 // 主轴林荫
  [[-205, 8], [-115, 8], [-115, -24], [-205, -24]],                 // 明远-修远中轴
  [[-142, -78], [-170, -78], [-170, -118], [-134, -118]],           // 明远湖边
  [[-130, -76], [-94, -76], [-94, -125], [-130, -125]],             // 创客咖啡-东湖岸
  [[-470, 48], [-530, 48], [-530, 12], [-470, 12]],                 // 滋兰苑前
  [[-868, 78], [-920, 78], [-920, 52], [-868, 52]],                 // 采芹苑前
  [[-1132, 114], [-1196, 114], [-1196, 98], [-1132, 98]],           // 21A-B 铺装通道
  [[422, 272], [422, 355], [405, 355]],                             // 1951 商业街
  [[448, 60], [448, 120], [468, 120]],                              // 树蕙园前
  [[752, -32], [798, -32], [798, -58], [752, -58]],                 // 东门广场
  [[2, -210], [2, -145], [28, -145]],                               // 南门主路
  // 修远教学楼群（WX1-WX4）专属林荫/环道锚点，提升大面积教学区人气
  [[-285, 62], [-220, 62], [-220, 96], [-285, 96]],                 // 修远二区周边
  [[-265, 24], [-185, 24], [-185, 58], [-265, 58]],                 // 修远一/三区广场
  [[-175, 118], [-115, 118], [-115, 156], [-175, 156]],             // 修远四区东侧
  [[-245, 128], [-178, 128], [-178, 168], [-245, 168]],             // 修远北通道
  [[-325, -45], [-215, -45], [-215, -18], [-325, -18]],             // 明远-修远西连接
  [[-515, -80], [-455, -80], [-455, -42], [-515, -42]],             // 鸿远教学楼周边
];

const ROADS = new Set(['residential', 'service', 'unclassified']);

export function walkRoadKind(highway) {
  if (SIDEWALKS.has(highway)) return 'sidewalk';
  return ROADS.has(highway) ? 'road' : null;
}

export function pointSafeForWalkEdge(x, y, collision, elevation = null) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x < -1260 || x > 840 || y < -265 || y > 430) return false;
  if (isInSunkenPitWorld(x, y)) return false;
  if (!collision) return true;
  // CollisionWorld.isSafe 包含建筑/水域及其边界余量；轻量碰撞桩可只提供两个查询函数。
  if (collision.isSafe) {
    if (!collision.isSafe(x, y, 0.92, { ignoreObstacles: true, allowOutsideBoundary: true })) return false;
  } else if (collision.containsBuilding?.(x, y) || collision.containsWater?.(x, y)) return false;
  if (collision.isInGrass?.(x, y, 0.35)) return false;
  if (collision.bvh?.ready) {
    const z = elevation?.sample?.(x, y, 0) ?? 0;
    const res = collision.bvh.resolveCapsule(x, y, z, 0.38, 1.62, { indoor: false });
    if (res?.hit && Math.hypot(res.x - x, res.y - y) > 0.28) return false;
  }
  return true;
}

function edgeSafeForWalk(ax, ay, bx, by, collision, elevation = null) {
  if (!collision) return true;
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 1.5) return false;
  const samples = Math.min(5, Math.max(2, Math.ceil(len / 8)));
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    if (!pointSafeForWalkEdge(ax + (bx - ax) * t, ay + (by - ay) * t, collision, elevation)) {
      return false;
    }
  }
  return true;
}

const FALLBACK_NETWORK_LINES = [
  [[-120, -180], [-120, -60], [-120, 20], [-120, 120], [-120, 220]],
  [[20, -210], [20, -110], [20, -20], [20, 45], [20, 160]],
  [[-480, 10], [-280, 10], [-120, 10], [20, 10], [220, 10], [450, 10], [740, 10]],
  [[-920, 62], [-680, 62], [-480, 62], [-280, 62], [-120, 62]],
  [[-480, -60], [-280, -60], [-120, -60], [20, -60], [240, -60], [450, -60], [740, -60]],
  [[450, -60], [450, 10], [450, 120], [450, 240], [420, 320]],
  [[-920, -40], [-920, 62], [-920, 150]],
  [[-1140, 110], [-920, 110], [-680, 110]],
];

export class CampusWalkGraph {
  constructor(data, collision = null, elevation = null, options = {}) {
    this.mergeRadius = options.mergeRadius ?? 2.5;
    this.cellSize = options.cellSize ?? 60;
    this.nodes = [];      // [{ id, x, y, edges: edgeId[] }]
    this.edges = [];
    this.sidewalkEdges = [];
    this.collision = collision;
    this.elevation = elevation;
    this.edgesByCell = new Map(); // cellKey -> edge[]
    this._nodeBucket = new Map();
    this._build(data, collision, elevation);
  }

  _findOrAddNode(x, y) {
    const r = this.mergeRadius;
    const gx = Math.floor(x / r);
    const gy = Math.floor(y / r);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = this._nodeBucket.get(`${gx + dx},${gy + dy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const n = list[i];
          if (Math.hypot(n.x - x, n.y - y) <= r) return n;
        }
      }
    }
    const node = { id: this.nodes.length, x, y, edges: [] };
    this.nodes.push(node);
    const key = `${gx},${gy}`;
    let bucket = this._nodeBucket.get(key);
    if (!bucket) this._nodeBucket.set(key, (bucket = []));
    bucket.push(node);
    return node;
  }

  _addSegment(ax, ay, bx, by, collision, elevation, skipValidation = false, roadKind = 'sidewalk') {
    const segLen = Math.hypot(bx - ax, by - ay);
    if (segLen < 2.0) return;
    // 长线段切分为 <= 26m 子段，保证 60m×60m 网格覆盖均匀且路口颗粒度自然
    const splits = Math.max(1, Math.ceil(segLen / 26));
    let px = ax, py = ay;
    for (let s = 1; s <= splits; s++) {
      const t = s / splits;
      const nx = ax + (bx - ax) * t;
      const ny = ay + (by - ay) * t;
      if (skipValidation || edgeSafeForWalk(px, py, nx, ny, collision, elevation)) {
        const na = this._findOrAddNode(px, py);
        const nb = this._findOrAddNode(nx, ny);
        if (na.id !== nb.id) {
          const dup = na.edges.some(eid => {
            const e = this.edges[eid];
            return (e.a === na.id && e.b === nb.id) || (e.a === nb.id && e.b === na.id);
          });
          if (!dup) {
            const len = Math.hypot(nb.x - na.x, nb.y - na.y);
            if (len >= 1.5) {
              const mx = (na.x + nb.x) * 0.5;
              const my = (na.y + nb.y) * 0.5;
              const cellKey = `${Math.floor(mx / this.cellSize)},${Math.floor(my / this.cellSize)}`;
              const edge = {
                id: this.edges.length,
                a: na.id,
                b: nb.id,
                ax: na.x,
                ay: na.y,
                bx: nb.x,
                by: nb.y,
                len,
                mx,
                my,
                dx: (nb.x - na.x) / len,
                dy: (nb.y - na.y) / len,
                cellKey, roadKind,
              };
              this.edges.push(edge);
              if (roadKind === 'sidewalk') this.sidewalkEdges.push(edge);
              na.edges.push(edge.id);
              nb.edges.push(edge.id);
              let cArr = this.edgesByCell.get(cellKey);
              if (!cArr) this.edgesByCell.set(cellKey, (cArr = []));
              cArr.push(edge);
            }
          }
        }
      }
      px = nx;
      py = ny;
    }
  }

  _build(data, collision, elevation) {
    const features = data?.features ?? [];
    for (let i = 0; i < features.length; i++) {
      const f = features[i];
      if (f?.geometry?.type !== 'LineString') continue;
      const kind = walkRoadKind(f.properties?.highway);
      if (!kind) continue;
      const coords = f.geometry.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      for (let k = 1; k < coords.length; k++) {
        const p0 = coords[k - 1];
        const p1 = coords[k];
        if (!p0 || !p1) continue;
        if (p0[0] < -1260 || p0[0] > 840 || p0[1] < -265 || p0[1] > 430) continue;
        if (p1[0] < -1260 || p1[0] > 840 || p1[1] < -265 || p1[1] > 430) continue;
        this._addSegment(p0[0], p0[1], p1[0], p1[1], collision, elevation, false, kind);
      }
    }
    // 空路网兜底（确保如 tests/unit/npcSchedule.test.js 传入 { features: [] } 时依然畅行无阻）
    if (this.edges.length < 8) {
      for (const line of FALLBACK_NETWORK_LINES) {
        for (let k = 1; k < line.length; k++) {
          this._addSegment(line[k - 1][0], line[k - 1][1], line[k][0], line[k][1], collision, elevation, !collision);
        }
      }
      if (this.edges.length === 0) {
        for (const line of FALLBACK_NETWORK_LINES) {
          for (let k = 1; k < line.length; k++) {
            this._addSegment(line[k - 1][0], line[k - 1][1], line[k][0], line[k][1], null, null, true);
          }
        }
      }
    }
    this._nodeBucket.clear();
  }

  /**
   * 从当前到达的路口 nodeId 选取下一条平滑前向/转弯出边：
   * - 在非尽头路口严禁直接选回 prevEdgeId（彻底消除原地 180° 来回徘徊！）；
   * - 按余弦夹角加权偏向直行与缓转弯，呈现自然漫步轨迹。
   */
  nextEdgeFrom(nodeId, prevEdgeId, prevDirX, prevDirY, rng = Math.random, { preferSidewalk = true } = {}) {
    const node = this.nodes[nodeId];
    if (!node || !node.edges.length) return null;
    if (node.edges.length === 1) {
      const eid = node.edges[0];
      const e = this.edges[eid];
      const nextNode = e.a === nodeId ? e.b : e.a;
      return { edge: e, fromNode: nodeId, toNode: nextNode };
    }
    const candidates = [];
    let totalW = 0;
    for (let i = 0; i < node.edges.length; i++) {
      const eid = node.edges[i];
      if (eid === prevEdgeId) continue;
      const e = this.edges[eid];
      const sign = e.a === nodeId ? 1 : -1;
      const ox = e.dx * sign;
      const oy = e.dy * sign;
      const dot = prevDirX * ox + prevDirY * oy; // [-1, 1]
      // 偏向直行与缓弯，降低急回头权重
      const w = Math.max(0.08, Math.pow((dot + 1.15) * 0.5, 2.2))
        * (preferSidewalk && e.roadKind === 'sidewalk' ? 9 : 1);
      candidates.push({ edge: e, fromNode: nodeId, toNode: e.a === nodeId ? e.b : e.a, w });
      totalW += w;
    }
    if (!candidates.length) {
      const e = this.edges[node.edges[0]];
      return { edge: e, fromNode: nodeId, toNode: e.a === nodeId ? e.b : e.a };
    }
    let pick = rng() * totalW;
    for (let i = 0; i < candidates.length; i++) {
      pick -= candidates[i].w;
      if (pick <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
  }

  /** 查找距离目标区域 (x, y) 最近的合法路网边（限 maxDist 内），用于安全时段重排。 */
  findNearestEdge(x, y, maxDist = 80, cellQuotaFn = null) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < this.edges.length; i++) {
      const e = this.edges[i];
      const d = Math.hypot(e.mx - x, e.my - y);
      if (d >= bestD) continue;
      if (cellQuotaFn && !cellQuotaFn(e.mx, e.my, e.cellKey)) continue;
      bestD = d;
      best = e;
    }
    return best;
  }

  // 每次进入新边时一起校验出生点、路肩及目标路口，整段保持同一横向偏移。
  // 优先靠右行走；一侧被墙、湖或草丛占据时先试另一侧，再逐级向内收。
  walkOffset(edge, toNode, sidewalkOffset, sampleT = 0.5) {
    const sign = toNode === edge.b ? 1 : -1;
    const offsets = edge.roadKind === 'road' ? [-3, 3, -2.6, 2.6, -1.6, 1.6, -0.8, 0.8] : [sidewalkOffset];
    for (const offset of offsets) {
      const ox = -edge.dy * sign * offset;
      const oy = edge.dx * sign * offset;
      if (pointSafeForWalkEdge(edge.ax + ox + edge.dx * edge.len * sampleT,
        edge.ay + oy + edge.dy * edge.len * sampleT, this.collision, this.elevation)
        && edgeSafeForWalk(edge.ax + ox, edge.ay + oy, edge.bx + ox, edge.by + oy, this.collision, this.elevation)) {
        return offset;
      }
    }
    return 0;
  }

  /** 为给定边随机生成起点坐标与目标路口节点。 */
  samplePointOnEdge(edge, rng = Math.random) {
    const t = 0.15 + rng() * 0.7;
    const forward = rng() >= 0.5;
    const x = edge.ax + (edge.bx - edge.ax) * t;
    const y = edge.ay + (edge.by - edge.ay) * t;
    const fromNode = forward ? edge.a : edge.b;
    const toNode = forward ? edge.b : edge.a;
    const dx = forward ? edge.dx : -edge.dx;
    const dy = forward ? edge.dy : -edge.dy;
    const latOff = this.walkOffset(edge, toNode, forward ? 0.4 : -0.4, t);
    return { x: x - dy * latOff, y: y + dx * latOff, latOff,
      heading: Math.atan2(dx, dy), edge, fromNode, toNode, dirX: dx, dirY: dy };
  }
}
