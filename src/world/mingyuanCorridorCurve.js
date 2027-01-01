/**
 * CHU-World 明远湖折廊高程与净空模型（Round 7/8 Bugfix · #3）：
 * - 100% 保留原版实体折廊地板与拐角结构、以及除东西台阶出入口外的全部原版栏杆
 * - 仅在东西 6 级花岗岩台阶出入口（y ∈ [-79.55, -76.25]）处通过 meshCarver 精准切开原版栏杆
 * - 保留兼容导出符号（sampleCorridorArc / getCorridorCornerSamples / getCorridorRailingPolylines）避免外部引用断裂
 */

export const CORRIDOR_DECK_Z = 0.96;
export const CORRIDOR_RAIL_TOP_Z = 1.68;
export const CORRIDOR_HALF_WIDTH = 1.85;
export const CORRIDOR_ARC_RADIUS = 3.80;

export const CORRIDOR_NS_X = -133.45;
export const CORRIDOR_EW_Y = -117.50;
export const CORRIDOR_ARC_CX = CORRIDOR_NS_X - CORRIDOR_ARC_RADIUS; // -137.25
export const CORRIDOR_ARC_CY = CORRIDOR_EW_Y + CORRIDOR_ARC_RADIUS; // -113.70

// 东西台阶开口 Y 区间（留出 3.3m 宽敞入口，仅切除此区间栏杆）
export const CORRIDOR_STAIR_OPENING_MIN_Y = -79.55;
export const CORRIDOR_STAIR_OPENING_MAX_Y = -76.25;

// 保留导出常量兼容（已不再裁剪原折廊拐角地板）
export const CORRIDOR_CORNER_CLIP = Object.freeze({
  minX: -143.6,
  maxX: -130.6,
  minY: -120.8,
  maxY: -110.2,
});

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function sampleCorridorArc(u) {
  const t = clamp(u, 0, 1);
  const theta = -t * (Math.PI * 0.5);
  const cs = Math.cos(theta);
  const sn = Math.sin(theta);
  return {
    x: CORRIDOR_ARC_CX + CORRIDOR_ARC_RADIUS * cs,
    y: CORRIDOR_ARC_CY + CORRIDOR_ARC_RADIUS * sn,
    tx: sn,
    ty: -cs,
    nx: cs,
    ny: sn,
    theta,
  };
}

export function getCorridorCornerSamples(arcSegments = 16) {
  const pts = [];
  pts.push({ x: CORRIDOR_NS_X, y: -109.8, tx: 0, ty: -1, nx: 1, ny: 0 });
  pts.push({ x: CORRIDOR_NS_X, y: -111.75, tx: 0, ty: -1, nx: 1, ny: 0 });
  for (let i = 0; i <= arcSegments; i++) {
    pts.push(sampleCorridorArc(i / arcSegments));
  }
  pts.push({ x: -140.5, y: CORRIDOR_EW_Y, tx: -1, ty: 0, nx: 0, ny: -1 });
  pts.push({ x: -144.0, y: CORRIDOR_EW_Y, tx: -1, ty: 0, nx: 0, ny: -1 });
  return pts;
}

/**
 * 判断 (x, y) 是否落在明远折廊原版实体甲板范围内（完整涵盖南北直段、原版东南拐角平台与东西直段/八角亭）。
 */
export function isPointOnCorridorDeck(x, y, halfWidth = CORRIDOR_HALF_WIDTH) {
  const hw = halfWidth;
  // 1) 南北直段（含原版完整拐角至 y = -119.55）
  if (y >= -119.55 && y <= -57.77 && Math.abs(x - CORRIDOR_NS_X) <= hw) {
    return true;
  }
  // 2) 西段按实体甲板两端的中点插值。八角亭屋檐的投影伸到岸上，不能当作桥面。
  if (x < -140.57) {
    const centerY = -118.2635 - (x + 179.05) * (0.4839 / 38.48);
    return x >= -179.05 && Math.abs(y - centerY) <= hw;
  }
  if (x <= CORRIDOR_NS_X + hw && Math.abs(y - CORRIDOR_EW_Y) <= hw) return true;
  // 3) 拐角内过渡弧带兼容
  if (x >= CORRIDOR_ARC_CX - 0.05 && y <= CORRIDOR_ARC_CY + 0.05) {
    const dist = Math.hypot(x - CORRIDOR_ARC_CX, y - CORRIDOR_ARC_CY);
    if (dist >= CORRIDOR_ARC_RADIUS - hw && dist <= CORRIDOR_ARC_RADIUS + hw) {
      return true;
    }
  }
  return false;
}

/**
 * 明远折廊东西 6 级花岗岩台阶 + 原版实体走廊甲板高程采样（z = 0.96m）。
 */
export function getCorridorElevation(x, y) {
  if (y >= CORRIDOR_STAIR_OPENING_MIN_Y && y <= CORRIDOR_STAIR_OPENING_MAX_Y) {
    if (x >= -137.75 && x <= -135.25) {
      return CORRIDOR_DECK_Z * clamp((x - (-137.75)) / 2.5, 0, 1);
    }
    if (x >= -131.65 && x <= -129.15) {
      return CORRIDOR_DECK_Z * clamp(((-129.15) - x) / 2.5, 0, 1);
    }
  }
  if (isPointOnCorridorDeck(x, y, CORRIDOR_HALF_WIDTH + 0.12)) {
    return CORRIDOR_DECK_Z;
  }
  return null;
}

/**
 * 折廊内部中心线窄净空豁免盒（宽 <= 2.0m，绝不罩住两侧原版栏杆 x ≈ -135.2 / -131.8）。
 */
export function getCorridorClearanceBoxes() {
  return [
    // 南北直段中心线净空（宽 2.0m）
    {
      minX: CORRIDOR_NS_X - 1.0,
      minY: -118.4,
      minZ: CORRIDOR_DECK_Z + 0.04,
      maxX: CORRIDOR_NS_X + 1.0,
      maxY: -57.77,
      maxZ: 2.65,
    },
    // 东西直段中心线净空（宽 2.0m）
    {
      minX: -178.5,
      minY: CORRIDOR_EW_Y - 1.0,
      minZ: CORRIDOR_DECK_Z + 0.04,
      maxX: CORRIDOR_NS_X + 1.0,
      maxY: CORRIDOR_EW_Y + 1.0,
      maxZ: 2.65,
    },
  ];
}

export function getCorridorRailingPolylines(arcSegments = 16) {
  const rRail = CORRIDOR_HALF_WIDTH - 0.07;
  const cornerPts = getCorridorCornerSamples(arcSegments);
  const outerCorner = cornerPts.map(p => [p.x + p.nx * rRail, p.y + p.ny * rRail]);
  const innerCorner = cornerPts.map(p => [p.x - p.nx * rRail, p.y - p.ny * rRail]);
  const westX = CORRIDOR_NS_X - rRail;
  const eastX = CORRIDOR_NS_X + rRail;
  return {
    outerCorner,
    innerCorner,
    westSouth: [[westX, -110.2], [westX, CORRIDOR_STAIR_OPENING_MIN_Y]],
    westNorth: [[westX, CORRIDOR_STAIR_OPENING_MAX_Y], [westX, -58.2]],
    eastSouth: [[eastX, -110.2], [eastX, CORRIDOR_STAIR_OPENING_MIN_Y]],
    eastNorth: [[eastX, CORRIDOR_STAIR_OPENING_MAX_Y], [eastX, -58.2]],
  };
}

/**
 * 仅注入东西两侧 6 级花岗岩入口台阶的平滑坡面（floorTriangles）与台阶外侧扶手侧壁（wallTriangles）；
 * 折廊主体地板与精准切口后的原版栏杆 100% 由原 MESH[585] 自动进入 floorBvh 与 wallBvh，零重复叠加！
 */
export function buildCorridorBvhTriangles() {
  const floorList = [];
  const wallList = [];
  const pushQuad = (arr, a, b, c, d) => {
    arr.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  const y0 = CORRIDOR_STAIR_OPENING_MIN_Y + 0.1;
  const y1 = CORRIDOR_STAIR_OPENING_MAX_Y - 0.1;

  // 西侧台阶平滑坡面（x: -137.75, z: 0.0 -> x: -135.20, z: 0.96）
  pushQuad(
    floorList,
    [-137.75, y0, 0.02],
    [-135.20, y0, CORRIDOR_DECK_Z],
    [-135.20, y1, CORRIDOR_DECK_Z],
    [-137.75, y1, 0.02],
  );
  // 东侧台阶平滑坡面（x: -129.15, z: 0.0 -> x: -131.70, z: 0.96）
  pushQuad(
    floorList,
    [-131.70, y0, CORRIDOR_DECK_Z],
    [-129.15, y0, 0.02],
    [-129.15, y1, 0.02],
    [-131.70, y1, CORRIDOR_DECK_Z],
  );

  // 台阶两侧挡墙/扶手侧壁防侧滑掉出台阶
  const addStairSideWall = (xA, zA, xB, zB, ySide) => {
    pushQuad(wallList, [xA, ySide, zA], [xB, ySide, zB], [xB, ySide, zB + 0.96], [xA, ySide, zA + 0.96]);
    pushQuad(wallList, [xB, ySide, zB], [xA, ySide, zA], [xA, ySide, zA + 0.96], [xB, ySide, zB + 0.96]);
  };
  for (const ys of [CORRIDOR_STAIR_OPENING_MIN_Y, CORRIDOR_STAIR_OPENING_MAX_Y]) {
    addStairSideWall(-137.70, 0.0, -135.25, CORRIDOR_DECK_Z, ys);
    addStairSideWall(-131.65, CORRIDOR_DECK_Z, -129.20, 0.0, ys);
  }

  return {
    floorTriangles: new Float32Array(floorList),
    wallTriangles: new Float32Array(wallList),
  };
}
