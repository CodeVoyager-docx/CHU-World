/**
 * CHU-World Round 8 (U-11)：四大食堂（树蕙园/滋兰苑/采芹苑/天行健）全楼层真实餐桌椅单一数据源。
 * - 直接从 meta.items 实测烘焙双联桌（0/1/2/3）与采芹一层圆角椅实例矩阵提取精确椅面坐标与朝向
 * - 同步合入 Round 7 在树蕙园/天行健 2F 程序化补建的木质餐桌椅，确保 1F/2F/3F 均有真实座椅锚点
 * - 统一管理座位申请/释放（occupiedBy），保证零双人重占、零窗台/过道悬空坐姿
 */

export const SEATED_HIP_OFFSET_Z = 0.42; // 与 stylizedCharacter.js 坐姿臀部底面高度对齐

// 依据 geo17/18/19 顶点实测得到的双联桌与圆角椅 4 椅位局部偏移（相对实例中心 + 旋转角 rotZ）
// 双联桌桌面宽度 X ∈ [-1.43, 1.43]，南北双排椅中心 ly = ±0.66，面向桌面中心 ly = 0
const DOUBLE_TABLE_LOCAL_SEATS = Object.freeze([
  { lx: -0.72, ly: -0.66, localFacing: 0,       prepLy: -1.18, tableLx: -0.72, tableLy: -0.18 },
  { lx: -0.72, ly:  0.66, localFacing: Math.PI, prepLy:  1.18, tableLx: -0.72, tableLy:  0.18 },
  { lx:  0.72, ly: -0.66, localFacing: 0,       prepLy: -1.18, tableLx:  0.72, tableLy: -0.18 },
  { lx:  0.72, ly:  0.66, localFacing: Math.PI, prepLy:  1.18, tableLx:  0.72, tableLy:  0.18 },
]);

// Round 7 (U-10) 树蕙园 / 天行健 2F 程序化木质餐桌坐标（与 dormAndClassroom.js 同源）
const PROCEDURAL_2F_TABLES = Object.freeze({
  FOOD1: {
    floorZ: 4.635,
    rows: [
      [495.5, 65.5], [501.0, 65.5], [515.0, 65.5], [520.5, 65.5],
      [495.5, 73.5], [501.0, 73.5], [515.0, 73.5], [520.5, 73.5],
    ],
  },
  FOOD4: {
    floorZ: 5.295,
    rows: [
      [374.5, 404.5], [380.0, 404.5], [388.5, 404.5], [394.5, 404.5],
      [374.5, 411.5], [380.0, 411.5], [388.5, 411.5], [394.5, 411.5],
    ],
  },
});

const PROCEDURAL_LOCAL_SEATS = Object.freeze([
  { lx: -0.42, ly: -0.66, localFacing: 0,       prepLy: -1.14, tableLx: -0.42, tableLy: -0.15 },
  { lx:  0.42, ly: -0.66, localFacing: 0,       prepLy: -1.14, tableLx:  0.42, tableLy: -0.15 },
  { lx: -0.42, ly:  0.66, localFacing: Math.PI, prepLy:  1.14, tableLx: -0.42, tableLy:  0.15 },
  { lx:  0.42, ly:  0.66, localFacing: Math.PI, prepLy:  1.14, tableLx:  0.42, tableLy:  0.15 },
]);

// 单元测试无 meta.items 时的真实桌椅精简回退表（全部取自实测 meta.items[250/319/372/389/424] 的前排双联桌）
const FALLBACK_REAL_TABLES = Object.freeze({
  FOOD1: [
    [503.57, 88.95, 0.315, -0.0018, 1],
    [503.56, 86.14, 0.315, -0.0018, 1],
    [503.56, 83.33, 0.315, -0.0018, 1],
    [510.41, 71.90, 0.315, -0.0018, 1],
    [503.57, 88.95, 4.635, -0.0018, 2],
    [503.56, 83.33, 4.635, -0.0018, 2],
    [503.57, 88.95, 8.955, -0.0018, 3],
  ],
  FOOD2: [
    [-505.79, 95.43, 0.315, 0.0101, 1],
    [-505.76, 92.62, 0.315, 0.0101, 1],
    [-505.74, 89.81, 0.315, 0.0101, 1],
    [-505.79, 95.43, 4.635, 0.0101, 2],
    [-505.79, 95.43, 8.955, 0.0101, 3],
  ],
  FOOD3: [
    [-895.47, 132.88, 0.315, -0.0376, 1],
    [-895.58, 130.07, 0.315, -0.0376, 1],
    [-895.68, 127.26, 0.315, -0.0376, 1],
    [-895.47, 132.88, 4.635, -0.0376, 2],
    [-895.47, 132.88, 8.955, -0.0376, 3],
  ],
  FOOD4: [
    [390.00, 413.76, 0.315, 0, 1],
    [390.00, 410.95, 0.315, 0, 1],
    [390.00, 408.14, 0.315, 0, 1],
    [390.00, 413.76, 5.295, 0, 2],
    [390.00, 410.95, 5.295, 0, 2],
  ],
});

const ITEM_SITE_MAP = Object.freeze({
  '餐厅 · 双联桌 0 细节': { siteId: 'FOOD1', seatH: 0.44, tableH: 0.78 },
  '餐厅 · 双联桌 1 细节': { siteId: 'FOOD2', seatH: 0.44, tableH: 0.78 },
  '采芹一层 · 圆角椅':    { siteId: 'FOOD3', seatH: 0.45, tableH: 0.78 },
  '餐厅 · 双联桌 2 细节': { siteId: 'FOOD3', seatH: 0.44, tableH: 0.78 },
  '餐厅 · 双联桌 3 细节': { siteId: 'FOOD4', seatH: 0.44, tableH: 0.78 },
});

function inferFloorLevel(siteId, z) {
  if (siteId === 'FOOD4') {
    return z >= 3.0 ? 2 : 1;
  }
  if (z >= 7.0) return 3;
  if (z >= 2.8) return 2;
  return 1;
}

function normalizeHeading(a) {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

function pushTableSeats(out, siteId, floorLevel, tx, ty, fz, rotZ, seatH, tableH, localSpecs, prefix) {
  const cs = Math.cos(rotZ);
  const sn = Math.sin(rotZ);
  for (let si = 0; si < localSpecs.length; si++) {
    const ls = localSpecs[si];
    const wx = tx + ls.lx * cs - ls.ly * sn;
    const wy = ty + ls.lx * sn + ls.ly * cs;
    const px = tx + ls.lx * cs - ls.prepLy * sn;
    const py = ty + ls.lx * sn + ls.prepLy * cs;
    const tblX = tx + ls.tableLx * cs - ls.tableLy * sn;
    const tblY = ty + ls.tableLx * sn + ls.tableLy * cs;
    // 角色 root.rotation.z = -heading 且局部前向为 +Y，故面向桌面中心：heading = atan2(tblX - wx, tblY - wy)
    const heading = normalizeHeading(Math.atan2(tblX - wx, tblY - wy));
    out.push({
      id: `${prefix}-${si}`,
      siteId,
      floorLevel,
      x: wx,
      y: wy,
      zFloor: fz,
      zSeat: fz + seatH,
      heading,
      tableX: tblX,
      tableY: tblY,
      tableZ: fz + tableH,
      prepX: px,
      prepY: py,
      exitX: px, exitY: py,
      occupiedBy: null,
    });
  }
}

export class CanteenSeatRegistry {
  constructor(metaItems = null) {
    this.seats = [];
    this._byId = new Map();
    this._bySiteFloor = new Map();
    this._build(metaItems);
  }

  _addSeat(seat) {
    this.seats.push(seat);
    this._byId.set(seat.id, seat);
    const key = `${seat.siteId}|${seat.floorLevel}`;
    let arr = this._bySiteFloor.get(key);
    if (!arr) {
      arr = [];
      this._bySiteFloor.set(key, arr);
    }
    arr.push(seat);
  }

  _build(metaItems) {
    let extractedAny = false;
    if (Array.isArray(metaItems) && metaItems.length > 0) {
      for (let i = 0; i < metaItems.length; i++) {
        const item = metaItems[i];
        const cfg = ITEM_SITE_MAP[item?.name];
        if (!cfg || !Array.isArray(item.t)) continue;
        extractedAny = true;
        const ts = item.t;
        for (let ti = 0; ti < ts.length; ti++) {
          const row = ts[ti];
          if (!Array.isArray(row) || row.length < 4) continue;
          const tx = Number(row[0]);
          const ty = Number(row[1]);
          const fz = Number(row[2]);
          const rotZ = Number(row[3]) || 0;
          if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(fz)) continue;
          const lvl = inferFloorLevel(cfg.siteId, fz);
          const tmp = [];
          pushTableSeats(
            tmp,
            cfg.siteId,
            lvl,
            tx,
            ty,
            fz,
            rotZ,
            cfg.seatH,
            cfg.tableH,
            DOUBLE_TABLE_LOCAL_SEATS,
            `${cfg.siteId}-L${lvl}-T${i}_${ti}`,
          );
          for (const s of tmp) this._addSeat(s);
        }
      }
    }

    if (!extractedAny) {
      // 无 meta.items 时使用来自真实实例矩阵的精简回退表，绝不生成过道/窗台假座
      for (const [siteId, rows] of Object.entries(FALLBACK_REAL_TABLES)) {
        rows.forEach(([tx, ty, fz, rotZ, lvl], ti) => {
          const tmp = [];
          pushTableSeats(
            tmp,
            siteId,
            lvl,
            tx,
            ty,
            fz,
            rotZ,
            0.44,
            0.78,
            DOUBLE_TABLE_LOCAL_SEATS,
            `${siteId}-L${lvl}-FB${ti}`,
          );
          for (const s of tmp) this._addSeat(s);
        });
      }
    }

    // 同步合入 Round 7 (U-10) 在 FOOD1/FOOD4 2F 补建的基础木质餐桌椅（避免与原烘焙双联桌重叠）
    for (const [siteId, def] of Object.entries(PROCEDURAL_2F_TABLES)) {
      const existing = this._bySiteFloor.get(`${siteId}|2`) ?? [];
      def.rows.forEach(([tx, ty], ti) => {
        const overlaps = existing.some(s => Math.hypot(s.tableX - tx, s.tableY - ty) < 1.35);
        if (overlaps) return;
        const tmp = [];
        pushTableSeats(
          tmp,
          siteId,
          2,
          tx,
          ty,
          def.floorZ,
          0,
          0.44,
          0.78,
          PROCEDURAL_LOCAL_SEATS,
          `${siteId}-L2-R7T${ti}`,
        );
        for (const s of tmp) this._addSeat(s);
      });
    }
  }

  getSeatsForFloor(siteId, floorLevel = 1, floorZ = null) {
    const list = this._bySiteFloor.get(`${siteId}|${floorLevel}`) ?? [];
    if (!Number.isFinite(floorZ)) return list;
    return list.filter(s => Math.abs(s.zFloor - floorZ) <= 1.2);
  }

  getSeatById(seatId) {
    return this._byId.get(seatId) ?? null;
  }

  claimSeat(seatId, npcId) {
    if (!seatId || !npcId) return null;
    const seat = this._byId.get(seatId);
    if (!seat) return null;
    if (seat.occupiedBy && seat.occupiedBy !== npcId) return null;
    seat.occupiedBy = npcId;
    return seat;
  }

  claimFreeSeat(siteId, floorLevel, npcId, preferX = null, preferY = null, floorZ = null) {
    if (!npcId) return null;
    const list = this.getSeatsForFloor(siteId, floorLevel, floorZ);
    let best = null;
    let bestScore = Infinity;
    const hasPref = Number.isFinite(preferX) && Number.isFinite(preferY);
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.occupiedBy && s.occupiedBy !== npcId) continue;
      const d = hasPref ? Math.hypot(s.x - preferX, s.y - preferY) : i;
      if (d < bestScore) {
        bestScore = d;
        best = s;
      }
    }
    if (!best) return null;
    best.occupiedBy = npcId;
    return best;
  }

  releaseSeat(seatId, npcId = null) {
    const seat = this._byId.get(seatId);
    if (!seat) return false;
    if (npcId && seat.occupiedBy !== npcId) return false;
    seat.occupiedBy = null;
    return true;
  }

  releaseAllForNpc(npcId) {
    if (!npcId) return 0;
    let released = 0;
    for (let i = 0; i < this.seats.length; i++) {
      if (this.seats[i].occupiedBy === npcId) {
        this.seats[i].occupiedBy = null;
        released++;
      }
    }
    return released;
  }

  releaseFloor(siteId, floorLevel = null) {
    for (let i = 0; i < this.seats.length; i++) {
      const s = this.seats[i];
      if (s.siteId === siteId && (floorLevel === null || s.floorLevel === floorLevel)) {
        s.occupiedBy = null;
      }
    }
  }
}

export function buildCanteenSeatRegistry(metaItems = null) {
  return new CanteenSeatRegistry(metaItems);
}
