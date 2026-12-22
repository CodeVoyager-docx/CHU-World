/**
 * 建筑正门入口与室内自由行走漫游管理器。
 * 重点打通：逸夫图书馆 (LIB)、21A/21B 公寓 (D21A/D21B)、
 * 四大食堂 (树蕙园 FOOD1 / 滋兰苑 FOOD2 / 采芹苑 FOOD3 / 天行健 FOOD4) 及教学楼。
 */
import * as THREE from 'three';
import { PRIORITY_ENTERABLE_IDS } from '../world/constants.js';

export class IndoorManager {
  constructor(scene, index, collision) {
    this.scene = scene;
    this.index = index;
    this.collision = collision;
    this.entrances = [];
    this.ringMeshes = [];
    this._activeEntrance = null;
    this._initEntrances();
  }

  _initEntrances() {
    const candidates = new Set(PRIORITY_ENTERABLE_IDS);
    for (const site of this.index.sites) {
      if (!candidates.has(site.id) && !this.index.getIndoorAccess(site.id)) continue;
      if (!this.index.getIndoorAccess(site.id)) continue;

      let ent = null;
      // 优先精准指定重点建筑正门坐标，确保走在正门口就能弹 [F] 进入
      if (site.id === 'LIB') {
        const safe = this.collision.findNearestSafeGround(-3.5, 72.5, 1.4);
        ent = safe ? { x: safe.x, y: safe.y, facingYaw: 0 } : null;
      } else if (site.id === 'D21A' && Array.isArray(site.outside)) {
        ent = { x: site.outside[0], y: site.outside[1], facingYaw: Math.PI };
      } else if (site.id === 'D21B' && Array.isArray(site.outside)) {
        ent = { x: site.outside[0], y: site.outside[1], facingYaw: 0 };
      } else {
        ent = this.collision.findSafeEntranceForSite(site, 1.6);
      }
      if (!ent) continue;

      const isPriority = candidates.has(site.id);
      const record = {
        id: `ent-${site.id}`,
        siteId: site.id,
        name: site.name,
        group: site.group,
        x: ent.x,
        y: ent.y,
        z: 0.04,
        facingYaw: ent.facingYaw ?? 0,
        priority: isPriority,
      };
      this.entrances.push(record);

      if (this.scene && isPriority) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(1.1, 1.38, 36),
          new THREE.MeshBasicMaterial({
            color: site.id === 'LIB' ? 0x2a88ff : site.group === '生活服务' ? 0xff9b38 : 0x35c9a0,
            transparent: true,
            opacity: 0.62,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        ring.position.set(record.x, record.y, 0.04);
        ring.renderOrder = 3;
        ring.name = `入口光环 · ${site.name}`;
        this.scene.add(ring);
        this.ringMeshes.push(ring);
      }
    }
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

  /** 根据建筑 id 返回用于室内漫游的楼层列表和默认落地坐标（主角脚底 Z）。 */
  getBuildingFloors(siteId) {
    const access = this.index.getIndoorAccess(siteId);
    if (!access) return null;
    const site = this.index.byId.get(siteId);

    if (access.kind === 'rooms') {
      const floors = access.levels.map(lvl => {
        const view = this.index.getIndoorView(siteId, { level: lvl, room: 1 });
        const floorZ = view ? Math.max(-4.5, (view.eye?.[2] ?? 1.8) - 1.52) : 0;
        return {
          level: lvl,
          label: lvl < 0 ? `B${Math.abs(lvl)}F` : `${lvl}F`,
          name: view?.label || `${lvl} 层`,
          x: view?.eye?.[0] ?? site.x,
          y: view?.eye?.[1] ?? site.y,
          z: floorZ,
          yaw: view ? Math.atan2(view.target[0] - view.eye[0], view.target[1] - view.eye[1]) : 0,
        };
      });
      // 若建筑本身有 stops（如 21A 地下书廊/门厅），一并追加快捷楼层
      const extraStops = (this.index.stopsBySite?.get(siteId) ?? site.stops ?? []).filter(s => s.inside);
      for (const s of extraStops) {
        if (floors.some(f => f.name === s.name)) continue;
        floors.push({
          level: s.level ?? 1,
          label: (s.level ?? 1) < 0 ? 'B1' : `${s.level ?? 1}F`,
          name: s.name,
          x: s.eye[0],
          y: s.eye[1],
          z: Math.max(-4.5, s.eye[2] - 1.52),
          yaw: Math.atan2(s.target[0] - s.eye[0], s.target[1] - s.eye[1]),
        });
      }
      return { site, floors, defaultIndex: 0 };
    }

    // 图书馆 / 四大食堂（基于 inside stops，严格按楼层 level 去重，杜绝 30+ 重复按钮）
    const byLevel = new Map();
    for (const s of access.stops) {
      const lvl = Number.isFinite(Number(s.level)) ? Number(s.level) : 1;
      if (!byLevel.has(lvl)) {
        byLevel.set(lvl, {
          level: lvl,
          label: lvl < 0 ? `B${Math.abs(lvl)}F` : `${lvl}F`,
          name: s.name,
          x: s.eye[0],
          y: s.eye[1],
          z: Math.max(-4.5, (s.eye[2] ?? 1.8) - 1.52),
          yaw: Math.atan2((s.target?.[0] ?? s.eye[0]) - s.eye[0], (s.target?.[1] ?? s.eye[1] + 1) - s.eye[1]),
        });
      }
    }
    const floors = [...byLevel.values()].sort((a, b) => a.level - b.level);
    return { site, floors, defaultIndex: 0 };
  }

  getEntranceBySiteId(siteId) {
    return this.entrances.find(e => e.siteId === siteId) ?? null;
  }

  update(time = 0) {
    const s = 1 + Math.sin(time * 2.6) * 0.05;
    for (const ring of this.ringMeshes) {
      ring.scale.set(s, s, 1);
    }
  }
}
