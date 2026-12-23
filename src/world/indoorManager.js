/**
 * 建筑正门走过自动进出与室内真实房间约束漫游管理器。
 * - 覆盖全部可进入建筑：逸夫图书馆 (LIB)、四大食堂 (FOOD1-4)、全部 25 栋宿舍 (D01-D23B)、全部教学楼与场馆
 * - 无需按 F：步行走过发光入口门垫即可平滑渐隐进入，走到室内绿色出门门垫即可自动回到门外
 * - 教室/宿舍严格使用 data.rooms 计算的单个房间四面墙 walkPolygon，彻底杜绝修远二区等中空建筑悬空
 */
import * as THREE from 'three';
import { ENTERABLE_ID_SET } from '../world/constants.js';
import { closestPointOnPolygon, pointInPolygon, polygonBounds, toPolygon } from '../physics/collision.js';

const SHARED_MAT_GEO = new THREE.PlaneGeometry(2.5, 1.5);
const SHARED_ARROW_GEO = new THREE.ConeGeometry(0.32, 0.56, 3);
SHARED_ARROW_GEO.rotateX(Math.PI / 2);

const PAD_MATS = {
  lib: new THREE.MeshBasicMaterial({
    color: 0x2a88ff, transparent: true, opacity: 0.46, side: THREE.DoubleSide, depthWrite: false,
  }),
  dining: new THREE.MeshBasicMaterial({
    color: 0xff9b38, transparent: true, opacity: 0.46, side: THREE.DoubleSide, depthWrite: false,
  }),
  default: new THREE.MeshBasicMaterial({
    color: 0x27c798, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false,
  }),
  exit: new THREE.MeshBasicMaterial({
    color: 0x22c55e, transparent: true, opacity: 0.58, side: THREE.DoubleSide, depthWrite: false,
  }),
};

function makeCenterBoxPoly(x, y, hx = 4.2, hy = 4.2) {
  return [[[x - hx, y - hy], [x + hx, y - hy], [x + hx, y + hy], [x - hx, y + hy]]];
}

export class IndoorManager {
  constructor(scene, index, collision) {
    this.scene = scene;
    this.index = index;
    this.collision = collision;
    this.entrances = [];
    this.padGroups = [];
    this._exitPortal = null;
    this._exitGroup = null;
    this._initEntrances();
    this._initExitMesh();
  }

  _findSouthDoor(site) {
    const poly = toPolygon(site.polygon ?? site.poly);
    if (poly) {
      const b = polygonBounds(poly);
      const cx = (b.minX + b.maxX) * 0.5;
      for (const offset of [1.2, 2.0, 2.8, 3.8]) {
        const y = b.minY - offset;
        if (this.collision.isSafe(cx, y, 1.0)) {
          return { x: cx, y, z: 0, facingYaw: 0 };
        }
      }
      // 在南边 X 范围内搜索
      for (const dx of [-6, 6, -12, 12]) {
        const x = cx + dx;
        if (x < b.minX || x > b.maxX) continue;
        for (const offset of [1.4, 2.4]) {
          const y = b.minY - offset;
          if (this.collision.isSafe(x, y, 1.0)) {
            return { x, y, z: 0, facingYaw: 0 };
          }
        }
      }
    }
    const fallback = this.collision.findSafeEntranceForSite(site, 1.5);
    return fallback ? { x: fallback.x, y: fallback.y, z: 0, facingYaw: fallback.facingYaw ?? 0 } : null;
  }

  _computeReturnPos(record) {
    if (Number.isFinite(record.returnX) && Number.isFinite(record.returnY)) {
      return {
        x: record.returnX,
        y: record.returnY,
        z: record.returnZ ?? 0,
        yaw: (record.facingYaw ?? 0) + Math.PI,
      };
    }
    const backDist = 2.5;
    const rx = record.x - Math.sin(record.facingYaw) * backDist;
    const ry = record.y - Math.cos(record.facingYaw) * backDist;
    const safe = this.collision.isSafe(rx, ry, 0.8)
      ? { x: rx, y: ry }
      : (this.collision.findNearestSafeGround(rx, ry, 0.8) ?? { x: record.x, y: record.y });
    return {
      x: safe.x,
      y: safe.y,
      z: record.z ?? 0,
      yaw: (record.facingYaw ?? 0) + Math.PI,
    };
  }

  _initEntrances() {
    for (const site of this.index.sites) {
      if (!ENTERABLE_ID_SET.has(site.id) || !this.index.getIndoorAccess(site.id)) continue;

      let ent = null;
      let triggerRadius = 1.9;
      let returnOverride = null;

      if (site.id === 'LIB') {
        // 逸夫图书馆正门在二层入口大平台正中玻璃门前（真实 3D 阶梯 y=70.42→81.15, 门墙 y≈85.3）
        ent = { x: -3.0, y: 84.2, z: 4.36, facingYaw: 0 };
        triggerRadius = 2.0;
        returnOverride = { returnX: -3.0, returnY: 81.8, returnZ: 4.36 };
      } else if (/^FOOD[1-4]$/.test(site.id)) {
        ent = this._findSouthDoor(site);
        triggerRadius = 2.1;
      } else if (Array.isArray(site.outside) && site.outside.length >= 2) {
        const ox = Number(site.outside[0]);
        const oy = Number(site.outside[1]);
        ent = {
          x: ox,
          y: oy,
          z: 0,
          facingYaw: Math.atan2(site.x - ox, site.y - oy),
        };
        triggerRadius = 1.95;
      } else {
        const found = this.collision.findSafeEntranceForSite(site, 1.5);
        ent = found ? { x: found.x, y: found.y, z: 0, facingYaw: found.facingYaw ?? 0 } : null;
      }
      if (!ent) continue;

      const record = {
        id: `ent-${site.id}`,
        siteId: site.id,
        name: site.name,
        group: site.group,
        x: ent.x,
        y: ent.y,
        z: ent.z ?? 0,
        facingYaw: ent.facingYaw ?? 0,
        triggerRadius,
        ...(returnOverride || {}),
      };
      record.returnPos = this._computeReturnPos(record);
      this.entrances.push(record);

      if (this.scene) {
        const grp = new THREE.Group();
        grp.position.set(record.x, record.y, record.z + 0.045);
        grp.rotation.z = -record.facingYaw;
        grp.name = `入口门垫 · ${site.name}`;

        const mat = site.id === 'LIB'
          ? PAD_MATS.lib
          : (site.group === '生活服务' ? PAD_MATS.dining : PAD_MATS.default);
        const pad = new THREE.Mesh(SHARED_MAT_GEO, mat);
        if (site.id === 'LIB') pad.scale.set(1.55, 1.25, 1);
        else if (/^FOOD/.test(site.id)) pad.scale.set(1.2, 1.05, 1);
        pad.renderOrder = 3;

        const arrow = new THREE.Mesh(SHARED_ARROW_GEO, mat);
        arrow.position.set(0, 0.28, 0.05);
        arrow.rotation.z = Math.PI; // 指向 +Y 门内方向
        arrow.renderOrder = 4;

        grp.add(pad, arrow);
        grp.visible = false; // 由 update() 按 95m 距离动态显隐，零远距 Draw Call
        this.scene.add(grp);
        this.padGroups.push({ grp, record });
      }
    }
  }

  _initExitMesh() {
    if (!this.scene) return;
    const grp = new THREE.Group();
    grp.name = '室内出门门垫';
    grp.visible = false;

    const pad = new THREE.Mesh(SHARED_MAT_GEO, PAD_MATS.exit);
    pad.scale.set(0.95, 0.9, 1);
    pad.renderOrder = 5;

    const arrow = new THREE.Mesh(SHARED_ARROW_GEO, PAD_MATS.exit);
    arrow.position.set(0, -0.18, 0.05);
    arrow.renderOrder = 6;

    grp.add(pad, arrow);
    this.scene.add(grp);
    this._exitGroup = grp;
  }

  /** 设置当前室内楼层的绿色出门门垫（严格确保落在 walkPolygon 内）。 */
  setIndoorExitPortal(floor, sitePolygon = null) {
    if (!floor) {
      this._exitPortal = null;
      if (this._exitGroup) this._exitGroup.visible = false;
      return null;
    }
    const poly = toPolygon(floor.walkPolygon ?? sitePolygon);
    const yaw = floor.yaw ?? 0;
    const backX = -Math.sin(yaw);
    const backY = -Math.cos(yaw);
    let ex = floor.x + backX * 2.4;
    let ey = floor.y + backY * 2.4;

    if (poly) {
      if (!pointInPolygon(ex, ey, poly)) {
        const res = this.collision.constrainInsideBuilding(
          floor.x, floor.y, backX * 2.4, backY * 2.4, 0.4, poly, 0.85,
        );
        ex = res.x;
        ey = res.y;
      } else {
        const near = closestPointOnPolygon(ex, ey, poly);
        if (near.distance < 0.72) {
          const nx = (ex - near.x) / Math.max(near.distance, 1e-6);
          const ny = (ey - near.y) / Math.max(near.distance, 1e-6);
          const px = near.x + nx * 0.78;
          const py = near.y + ny * 0.78;
          if (pointInPolygon(px, py, poly)) {
            ex = px;
            ey = py;
          }
        }
      }
      // 防止出门垫与出生点完全重叠，若太近则向后/向内微偏 1.3m
      if (Math.hypot(ex - floor.x, ey - floor.y) < 1.1) {
        const candX = floor.x + backX * 1.35;
        const candY = floor.y + backY * 1.35;
        if (pointInPolygon(candX, candY, poly)) {
          ex = candX;
          ey = candY;
        }
      }
    }

    this._exitPortal = {
      x: ex,
      y: ey,
      z: floor.z,
      yaw,
      radius: 1.25,
    };
    if (this._exitGroup) {
      this._exitGroup.position.set(ex, ey, floor.z + 0.045);
      this._exitGroup.rotation.z = -yaw;
      this._exitGroup.visible = true;
    }
    return this._exitPortal;
  }

  clearIndoorExitPortal() {
    this._exitPortal = null;
    if (this._exitGroup) this._exitGroup.visible = false;
  }

  getExitPortal() {
    return this._exitPortal;
  }

  /**
   * 室外走过门垫自动进门检测：
   * 在主角移动且踏入入口触发半径并大致朝向门内（或深入中心 <1.15m）时触发。
   */
  checkAutoEnter(player, speedNow = 0) {
    if (!player || speedNow < 0.25) return null;
    const vx = player.vx ?? 0;
    const vy = player.vy ?? 0;
    const vLen = Math.hypot(vx, vy);
    const vdx = vLen > 0.05 ? vx / vLen : Math.sin(player.heading ?? 0);
    const vdy = vLen > 0.05 ? vy / vLen : Math.cos(player.heading ?? 0);

    for (const ent of this.entrances) {
      const dist = Math.hypot(player.x - ent.x, player.y - ent.y);
      if (dist > ent.triggerRadius) continue;
      if (Math.abs((player.z ?? 0) - ent.z) > 1.45) continue;
      const inX = Math.sin(ent.facingYaw);
      const inY = Math.cos(ent.facingYaw);
      const dot = vdx * inX + vdy * inY;
      if (dot > 0.22 || (dist < 0.85 && dot > -0.15)) return ent;
    }
    return null;
  }

  /** 室内走到绿色出门门垫自动出门检测。 */
  checkAutoExit(player, speedNow = 0) {
    const p = this._exitPortal;
    if (!p || !player || speedNow < 0.2) return false;
    const dist = Math.hypot(player.x - p.x, player.y - p.y);
    return dist <= p.radius && Math.abs((player.z ?? 0) - p.z) <= 1.5;
  }

  /** 查找距主角最近的建筑正门入口。 */
  findNearestEntrance(px, py, maxDistance = 4.6) {
    let best = null;
    let bestDist = maxDistance;
    for (const ent of this.entrances) {
      const d = Math.hypot(ent.x - px, ent.y - py);
      if (d <= bestDist) {
        bestDist = d;
        best = { entrance: ent, distance: d };
      }
    }
    return best;
  }

  /** 根据建筑 id 返回用于室内漫游的楼层列表（每个楼层自带严格可走区域 walkPolygon）。 */
  getBuildingFloors(siteId) {
    if (!ENTERABLE_ID_SET.has(siteId)) return null;
    const access = this.index.getIndoorAccess(siteId);
    if (!access) return null;
    const site = this.index.byId.get(siteId);

    if (access.kind === 'rooms') {
      const floors = access.levels.map(lvl => {
        const view = this.index.getIndoorView(siteId, { level: lvl, room: 1 });
        const floorZ = view ? Math.max(-4.5, (view.eye?.[2] ?? 1.8) - 1.52) : 0;
        const eyeX = view?.eye?.[0] ?? site.x;
        const eyeY = view?.eye?.[1] ?? site.y;
        return {
          level: lvl,
          label: lvl < 0 ? `B${Math.abs(lvl)}F` : `${lvl}F`,
          name: view?.label || `${lvl} 层`,
          x: eyeX,
          y: eyeY,
          z: floorZ,
          yaw: view ? Math.atan2(view.target[0] - eyeX, view.target[1] - eyeY) : 0,
          // 关键修复：教室/宿舍严格使用房间四面墙 walkPolygon，绝不穿墙悬空到中庭！
          walkPolygon: view?.roomPolygon ?? makeCenterBoxPoly(eyeX, eyeY, 2.8, 3.8),
          walkInset: 0.42,
          isHall: false,
        };
      });

      // 追加开放大厅/门厅（如 WX2 天光中庭 1F、D21A/D23B 门厅 1F、地下书廊）
      const extraStops = (this.index.stopsBySite?.get(siteId) ?? site.stops ?? []).filter(s => s.inside);
      for (const s of extraStops) {
        if (floors.some(f => f.name === s.name)) continue;
        const lvl = Number.isFinite(Number(s.level)) ? Number(s.level) : 1;
        const floorZ = Math.max(-4.5, (s.eye[2] ?? 1.8) - 1.52);
        const isGroundHall = lvl === 1 && /中庭|门厅|大厅/.test(s.name || '');
        floors.push({
          level: lvl,
          label: lvl < 0 ? `B${Math.abs(lvl)}F` : `${lvl}F`,
          name: s.name,
          x: s.eye[0],
          y: s.eye[1],
          z: isGroundHall ? Math.min(floorZ, 0.55) : floorZ,
          yaw: Math.atan2(s.target[0] - s.eye[0], s.target[1] - s.eye[1]),
          walkPolygon: isGroundHall ? site.polygon : makeCenterBoxPoly(s.eye[0], s.eye[1], 4.5, 4.5),
          walkInset: isGroundHall ? 0.8 : 0.45,
          isHall: isGroundHall,
        });
      }

      floors.sort((a, b) => a.level - b.level || (b.isHall ? 1 : 0) - (a.isHall ? 1 : 0));
      // 走进一楼正门默认落入 1F 门厅/大厅（若无 1F 大厅则取最低楼层）
      let defaultIndex = floors.findIndex(f => f.isHall && f.level === 1);
      if (defaultIndex < 0) defaultIndex = Math.max(0, floors.findIndex(f => f.level === 1));
      if (defaultIndex < 0) defaultIndex = 0;
      return { site, floors, defaultIndex };
    }

    // 图书馆 / 四大食堂（基于 inside stops，按 level 去重）
    const libHallPoly = [[[-43.0, 86.0], [37.0, 86.0], [37.0, 105.5], [-43.0, 105.5]]];
    const byLevel = new Map();
    for (const s of access.stops) {
      const lvl = Number.isFinite(Number(s.level)) ? Number(s.level) : 1;
      if (!byLevel.has(lvl)) {
        const floorZ = Math.max(-4.5, (s.eye[2] ?? 1.8) - 1.52);
        const isLibMain = siteId === 'LIB' && lvl === 2;
        byLevel.set(lvl, {
          level: lvl,
          label: lvl < 0 ? `B${Math.abs(lvl)}F` : `${lvl}F`,
          name: s.name,
          x: isLibMain ? -3.0 : s.eye[0],
          y: isLibMain ? 90.8 : s.eye[1],
          z: floorZ,
          yaw: isLibMain ? 0 : Math.atan2((s.target?.[0] ?? s.eye[0]) - s.eye[0], (s.target?.[1] ?? s.eye[1] + 1) - s.eye[1]),
          walkPolygon: siteId === 'LIB' ? libHallPoly : site.polygon,
          walkInset: siteId === 'LIB' ? 1.0 : 0.9,
          isHall: true,
        });
      }
    }
    const floors = [...byLevel.values()].sort((a, b) => a.level - b.level);
    return { site, floors, defaultIndex: 0, stops: access.stops };
  }

  getEntranceBySiteId(siteId) {
    return this.entrances.find(e => e.siteId === siteId) ?? null;
  }

  update(time = 0, playerPos = null, outdoor = true) {
    const pulse = 1 + Math.sin(time * 2.8) * 0.045;
    for (const { grp, record } of this.padGroups) {
      if (!outdoor || !playerPos) {
        grp.visible = false;
        continue;
      }
      const dist = Math.hypot(record.x - playerPos.x, record.y - playerPos.y);
      const show = dist < 95;
      grp.visible = show;
      if (show) grp.scale.set(pulse, pulse, 1);
    }
    if (this._exitGroup?.visible) {
      this._exitGroup.scale.set(pulse, pulse, 1);
    }
  }
}
