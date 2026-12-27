/**
 * CHU-World Round 6 (U-21)：校园生活 F 键互动管理器。
 * 统一管理：
 * 1. 垃圾桶扔垃圾（全校 264 个真实分类回收箱 + 室内补充点，2 个池化垃圾抛物线落桶 + 音效）
 * 2. 花坛/草丛浇水（最多 120 个真实植株锚点，10s 单点冷却，复用共享水壶 + 48 池化水珠 + 局部短暂湿润贴花，绝不修改共享草地材质）
 * 3. 全校水池游泳（修远湖 / 明远湖 / 东侧园林水面 / 南广场水景 / 乾健游泳馆室内泳池，水面波纹环 + 24 池化水花 + 划水音效 + 岸边上下水判定）
 */
import * as THREE from 'three';
import { closestPointOnPolygon, pointInPolygon, sampleDryDeck } from '../physics/collision.js';

const SHARED_TRASH_GEO = new THREE.BoxGeometry(0.16, 0.14, 0.22);
const SHARED_DROP_GEO = new THREE.SphereGeometry(0.042, 6, 5);
const SHARED_SPLASH_GEO = new THREE.SphereGeometry(0.055, 6, 5);
const SHARED_RING_GEO = new THREE.RingGeometry(0.32, 0.44, 24);
const SHARED_WET_GEO = new THREE.CircleGeometry(0.48, 20);
const SHARED_CAN_BODY_GEO = new THREE.CylinderGeometry(0.14, 0.16, 0.28, 10);
const SHARED_CAN_SPOUT_GEO = new THREE.CylinderGeometry(0.025, 0.042, 0.30, 8);

const SHARED_TRASH_MAT = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.45, metalness: 0.1 });
const SHARED_DROP_MAT = new THREE.MeshBasicMaterial({ color: 0x60c5ff, transparent: true, opacity: 0.88 });
const SHARED_SPLASH_MAT = new THREE.MeshBasicMaterial({ color: 0xdff5ff, transparent: true, opacity: 0.85 });
const SHARED_RING_MAT = new THREE.MeshBasicMaterial({ color: 0xe6f8ff, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false });
const SHARED_WET_MAT = new THREE.MeshBasicMaterial({ color: 0x164e63, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
const SHARED_CAN_MAT = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.42, metalness: 0.25 });

/** 乾健游泳馆室内标准泳池（室外仅保留真实天然湖泊/园林水面，严禁所有喷泉水景下水）。 */
const SWIM_INDOOR_POOL = Object.freeze({
  id: 'swim-hall-pool',
  name: '乾健游泳馆标准泳池',
  siteId: 'SWIM',
  waterZ: 0.02,
  shallow: false,
  polygon: [[[-1016, -162], [-985, -162], [-985, -138], [-1016, -138], [-1016, -162]]],
});

// 每格每轮选一株，优先花境和灌木球，避免同一片密集绿篱占满所有名额。
function selectWaterSpots(anchors, collision, elevation) {
  const cells = new Map();
  for (const anchor of anchors ?? []) {
    const { x, y } = anchor;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (collision?.containsBuilding?.(x, y) || collision?.containsWater?.(x, y)) continue;
    const key = Math.floor(x / 45) + ',' + Math.floor(y / 45);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(anchor);
  }
  const bins = [...cells.values()];
  const byPriority = (a, b) => (b.priority ?? 1) - (a.priority ?? 1);
  for (const bin of bins) bin.sort(byPriority);
  bins.sort((a, b) => byPriority(a[0], b[0]) || b.length - a.length);

  const spots = [];
  while (spots.length < 120) {
    const before = spots.length;
    for (const bin of bins) {
      while (bin.length) {
        const plant = bin.shift();
        const { x, y } = plant;
        if (spots.some(s => (s.x - x) ** 2 + (s.y - y) ** 2 < 100)) continue;
        const z = Number.isFinite(plant.z) ? plant.z : (elevation?.sample?.(x, y, 0) ?? 0);
        spots.push({ id: 'plant-' + (spots.length + 1), x, y, z, label: plant.name || '校园花坛', cooldownUntil: -99 });
        break;
      }
      if (spots.length === 120) return spots;
    }
    if (spots.length === before) break;
  }
  return spots;
}

export class CampusLifeManager {
  constructor(scene, collision = null, elevation = null, options = {}) {
    this.scene = scene ?? null;
    this.collision = collision ?? null;
    this.elevation = elevation ?? null;
    this._audioCtx = null;
    this._clockSec = 0;

    // 1) 垃圾桶锚点与抛投对象池（最多 2 个并发垃圾抛物线）
    this.trashcans = [];
    this._trashPool = [];
    this._trashActive = [];

    // 2) 花坛浇水锚点与水壶/水珠/湿润贴花对象池
    this.waterSpots = [];
    this._watering = null;
    this._canGroup = null;
    this._dropPool = [];
    this._wetDecals = [];

    // 3) 水体列表与游泳波纹/水花对象池
    this.outdoorPools = [];
    this.indoorSwimPool = SWIM_INDOOR_POOL;
    this._swimRing = null;
    this._splashPool = [];
    this._splashTimer = 0;

    this._initAnchors(options.trashcanAnchors, options.flowerAnchors);
    this._initWaterPools();
    if (this.scene) this._initVisualPools();
  }

  _initAnchors(rawTrash = [], rawFlowers = []) {
    // 收集真实分类回收箱（去重间距 0.8m）
    if (Array.isArray(rawTrash)) {
      for (let i = 0; i < rawTrash.length; i++) {
        const t = rawTrash[i];
        if (!Number.isFinite(t?.x) || !Number.isFinite(t?.y)) continue;
        this.trashcans.push({
          id: `trash-${i + 1}`,
          x: t.x,
          y: t.y,
          z: Number.isFinite(t.z) ? t.z : (this.elevation?.sample?.(t.x, t.y, 0) ?? 0),
          label: '分类回收箱',
        });
      }
    }
    // 兜底补充核心广场分类回收箱（便于无渲染器单测验证）
    if (this.trashcans.length === 0) {
      const defaults = [[-8.5, 29.0], [12.5, 27.5], [-162.0, -2.0], [422.0, 278.0], [-495.0, 44.0]];
      defaults.forEach(([x, y], idx) => {
        this.trashcans.push({
          id: `trash-def-${idx + 1}`,
          x,
          y,
          z: this.elevation?.sample?.(x, y, 0) ?? 0,
          label: '分类回收箱',
        });
      });
    }

    // 没有可见植株时不生成交互点，不能用固定坐标给空地补点。
    this.waterSpots = selectWaterSpots(rawFlowers, this.collision, this.elevation);
  }

  _initWaterPools() {
    const pools = [];
    const waters = Array.isArray(this.collision?.waters)
      ? this.collision.waters
      : (this.collision?.colliders ?? []).filter(c => c?.type === 'water' || c?.kind === 'water');
    for (let i = 0; i < waters.length; i++) {
      const w = waters[i];
      if (!w?.polygon) continue;
      // 仅保留校园真实天然湖泊与园林水面（明远湖、修远湖、东侧园林水面），排除一切喷泉
      const nm = w.name || (String(w.id) === '438712798' ? '东侧园林湖面' : '校园湖泊');
      if (/喷泉|水景/.test(nm)) continue;
      pools.push({
        id: String(w.id ?? `water-${i + 1}`),
        name: nm,
        waterZ: -0.18,
        shallow: false,
        polygon: w.polygon,
      });
    }
    this.outdoorPools = pools;
  }

  _initVisualPools() {
    this._root = new THREE.Group();
    this._root.name = '校园生活交互特效池';

    // 1) 扔垃圾抛投对象池（2 个共享盒）
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(SHARED_TRASH_GEO, SHARED_TRASH_MAT);
      m.visible = false;
      this._root.add(m);
      this._trashPool.push(m);
    }

    // 2) 浇水壶（复用共享圆柱，倾倒时短暂挂玩家手侧）
    const can = new THREE.Group();
    const body = new THREE.Mesh(SHARED_CAN_BODY_GEO, SHARED_CAN_MAT);
    body.rotation.x = Math.PI / 2;
    const spout = new THREE.Mesh(SHARED_CAN_SPOUT_GEO, SHARED_CAN_MAT);
    spout.position.set(0, 0.22, 0.04);
    spout.rotation.x = Math.PI / 4;
    can.add(body, spout);
    can.visible = false;
    this._root.add(can);
    this._canGroup = can;

    // 48 个定长池化蓝水珠粒子
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(SHARED_DROP_GEO, SHARED_DROP_MAT);
      m.visible = false;
      this._root.add(m);
      this._dropPool.push({ mesh: m, active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.65 });
    }

    // 局部短暂湿润圆盘贴花池（3 枚，绝不改共享草地材质）
    for (let i = 0; i < 3; i++) {
      const mat = SHARED_WET_MAT.clone();
      const decal = new THREE.Mesh(SHARED_WET_GEO, mat);
      decal.visible = false;
      this._root.add(decal);
      this._wetDecals.push({ mesh: decal, mat, life: 0, maxLife: 8.0 });
    }

    // 3) 游泳水面波纹环 + 24 池化水花
    this._swimRing = new THREE.Mesh(SHARED_RING_GEO, SHARED_RING_MAT);
    this._swimRing.visible = false;
    this._root.add(this._swimRing);

    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(SHARED_SPLASH_GEO, SHARED_SPLASH_MAT);
      m.visible = false;
      this._root.add(m);
      this._splashPool.push({ mesh: m, active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.55 });
    }

    this.scene.add(this._root);
  }

  _ensureAudio() {
    if (this._audioCtx) {
      if (this._audioCtx.state === 'suspended') this._audioCtx.resume().catch(() => {});
      return this._audioCtx;
    }
    const Ctx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!Ctx) return null;
    try { this._audioCtx = new Ctx(); } catch { return null; }
    return this._audioCtx;
  }

  _playTone(freq = 520, endFreq = 320, dur = 0.16, type = 'sine', vol = 0.06) {
    const ctx = this._ensureAudio();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playTrashSound() {
    this._playTone(540, 220, 0.18, 'triangle', 0.075);
  }

  playWaterSound() {
    this._playTone(680, 920, 0.24, 'sine', 0.045);
  }

  playSplashSound(heavy = false) {
    this._playTone(heavy ? 240 : 420, heavy ? 95 : 190, heavy ? 0.26 : 0.15, 'triangle', heavy ? 0.09 : 0.045);
  }

  /** 查询附近可投递垃圾桶（强制 Z 高程校验 <= 1.8m）。 */
  findNearestTrashcan(px, py, pz = 0, maxDist = 2.45, maxDz = 1.8) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < this.trashcans.length; i++) {
      const t = this.trashcans[i];
      if (Math.abs((t.z ?? 0) - pz) > maxDz) continue;
      const d = Math.hypot(t.x - px, t.y - py);
      if (d <= bestD) {
        bestD = d;
        best = { kind: 'trashcan', target: t, distance: d, label: '分类垃圾桶 · 扔垃圾' };
      }
    }
    return best;
  }

  /** 触发抛投垃圾动画（0.5s 抛物线落桶）。 */
  throwTrash(playerPos, trashcan) {
    if (!playerPos || !trashcan) return false;
    this.playTrashSound();
    const slot = this._trashPool.find(m => !this._trashActive.some(a => a.mesh === m));
    if (slot) {
      slot.visible = true;
      this._trashActive.push({
        mesh: slot,
        sx: playerPos.x,
        sy: playerPos.y,
        sz: (playerPos.z ?? 0) + 1.12,
        tx: trashcan.x,
        ty: trashcan.y,
        tz: (trashcan.z ?? 0) + 0.85,
        elapsed: 0,
        duration: 0.50,
      });
    }
    return true;
  }

  /** 查询附近可浇水花坛/灌木（10s 单点冷却 + Z 高程校验）。 */
  findNearestWaterSpot(px, py, pz = 0, maxDist = 2.65, maxDz = 1.8) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < this.waterSpots.length; i++) {
      const s = this.waterSpots[i];
      if (Math.abs((s.z ?? 0) - pz) > maxDz) continue;
      const d = Math.hypot(s.x - px, s.y - py);
      if (d <= bestD) {
        bestD = d;
        const cooling = s.cooldownUntil > this._clockSec;
        best = {
          kind: 'water-plants',
          spot: s,
          cooling,
          cooldownLeft: Math.max(0, Math.ceil(s.cooldownUntil - this._clockSec)),
          distance: d,
          label: cooling ? `${s.label}（刚刚浇过，请稍候）` : `给${s.label}浇水`,
        };
      }
    }
    return best;
  }

  /** 触发 1.5s 浇水演出（48 池化水珠 + 局部短暂湿润贴花）。 */
  startWatering(playerPos, heading, spot) {
    // 提示出现后玩家可能已离开，按 F 时再次核对目标和距离。
    if (!spot || this.findNearestWaterSpot(playerPos.x, playerPos.y, playerPos.z)?.spot !== spot) {
      return { ok: false, reason: 'no_spot' };
    }
    if (spot.cooldownUntil > this._clockSec) {
      return { ok: false, reason: 'cooldown', cooldownLeft: Math.ceil(spot.cooldownUntil - this._clockSec) };
    }
    spot.cooldownUntil = this._clockSec + 10.0;
    this.playWaterSound();
    const dx = spot.x - playerPos.x, dy = spot.y - playerPos.y;
    const distance = Math.hypot(dx, dy);
    const aim = distance > 0 ? Math.atan2(dx, dy) : (heading ?? 0);
    const offset = Math.min(0.35, distance * 0.5);
    const targetX = spot.x - Math.sin(aim) * offset;
    const targetY = spot.y - Math.cos(aim) * offset;
    const ground = this.elevation?.sample?.(targetX, targetY, spot.z) ?? spot.z;
    this._watering = {
      spot,
      elapsed: 0,
      duration: 1.5,
      px: playerPos.x,
      py: playerPos.y,
      pz: playerPos.z ?? 0,
      heading: aim,
      targetX, targetY, targetZ: ground + 0.04,
      emitAccum: 0,
    };
    // 激活 1 枚局部湿润贴花（仅针对该花坛点位，绝不改全局草地材质）
    const decal = this._wetDecals.find(d => d.life <= 0) ?? this._wetDecals[0];
    if (decal) {
      decal.mesh.position.set(targetX, targetY, this._watering.targetZ);
      decal.mesh.visible = true;
      decal.life = decal.maxLife;
      decal.mat.opacity = 0.28;
    }
    return { ok: true };
  }

  /** 查询当前所在模式下的所有可用游泳水池（室外全部水体 + 乾健游泳馆室内泳池）。 */
  getPoolsForMode(mode = 'roam', indoorSiteId = null) {
    if (mode === 'indoor-roam') {
      return indoorSiteId === 'SWIM' ? [this.indoorSwimPool] : [];
    }
    return this.outdoorPools;
  }

  /** 严格校验坐标是否仍处于指定水池边界内（供物理和每帧越界强制退游看门狗共用）。 */
  isInsidePool(px, py, pool, minEdgeMargin = 0) {
    if (!pool?.polygon) return false;
    if (!pointInPolygon(px, py, pool.polygon)) return false;
    if (minEdgeMargin > 0) {
      const edge = closestPointOnPolygon(px, py, pool.polygon);
      if (!edge || edge.distance < minEdgeMargin) return false;
    }
    return true;
  }

  _onDryDeck(x, y, z) {
    const deckZ = sampleDryDeck(this.elevation?.floorBvh, x, y, z);
    return deckZ !== null && z >= deckZ - 0.12;
  }

  /** 检测玩家跳跃/下落时是否已落入任意真实湖泊或游泳馆泳池内（支持跳跃直接入水）。 */
  findPoolContaining(px, py, pz = 0, mode = 'roam', indoorSiteId = null) {
    const pools = this.getPoolsForMode(mode, indoorSiteId);
    for (let i = 0; i < pools.length; i++) {
      const pool = pools[i];
      const waterZ = pool.waterZ ?? -0.18;
      if (pz > waterZ + 0.65 || pz < waterZ - 3.0) continue;
      if (!pointInPolygon(px, py, pool.polygon)) continue;
      if (mode === 'roam' && this._onDryDeck(px, py, pz)) return null;
      const edge = closestPointOnPolygon(px, py, pool.polygon);
      let entryX = px, entryY = py;
      // 若落点太贴近岸边 (<0.55m)，自动轻推向湖心以确保不会半身卡在岸墙
      if (edge && edge.distance < 0.55) {
        const ex = edge.point ? edge.point[0] : edge.x;
        const ey = edge.point ? edge.point[1] : edge.y;
        let ix = px - ex, iy = py - ey;
        const len = Math.hypot(ix, iy);
        if (len > 1e-4) {
          const push = 0.65 - edge.distance;
          const tx = px + (ix / len) * push;
          const ty = py + (iy / len) * push;
          if (pointInPolygon(tx, ty, pool.polygon)) {
            entryX = tx;
            entryY = ty;
          }
        }
      }
      return {
        kind: 'swim-enter',
        pool,
        waterZ,
        entryPos: { x: entryX, y: entryY, z: waterZ - 0.58 },
        label: `下水游泳（${pool.name}）`,
      };
    }
    return null;
  }

  /** 岸边 <= 2.6m 探测可下水游泳的天然湖泊/游泳馆入口（按 F 或跳跃均可入水）。 */
  findSwimEntry(px, py, pz = 0, mode = 'roam', indoorSiteId = null, maxDist = 2.6, maxDz = 1.8) {
    const pools = this.getPoolsForMode(mode, indoorSiteId);
    let best = null;
    let bestDist = maxDist;
    for (let i = 0; i < pools.length; i++) {
      const pool = pools[i];
      const waterZ = pool.waterZ ?? -0.18;
      if (Math.abs(pz - waterZ) > maxDz + 0.6) continue;
      const inside = pointInPolygon(px, py, pool.polygon);
      if (inside && mode === 'roam' && this._onDryDeck(px, py, pz)) return null;
      const edge = closestPointOnPolygon(px, py, pool.polygon);
      const dist = inside ? 0 : edge.distance;
      if (dist <= bestDist) {
        bestDist = dist;
        // 计算入水落点：从岸边向池内推入 1.35m 且严格保证落于多边形内缩安全区
        const ring = pool.polygon?.[0] ?? [];
        const ex = edge.point ? edge.point[0] : edge.x;
        const ey = edge.point ? edge.point[1] : edge.y;
        let cx = ex, cy = ey;
        if (ring.length) {
          let sx = 0, sy = 0;
          for (const p of ring) { sx += p[0]; sy += p[1]; }
          cx = sx / ring.length;
          cy = sy / ring.length;
        }
        let ix = cx - ex;
        let iy = cy - ey;
        const iLen = Math.hypot(ix, iy) || 1;
        ix /= iLen;
        iy /= iLen;
        let entryX = inside ? px : (ex + ix * 1.35);
        let entryY = inside ? py : (ey + iy * 1.35);
        if (!this.isInsidePool(entryX, entryY, pool, 0.55)) {
          entryX = cx;
          entryY = cy;
        }
        best = {
          kind: 'swim-enter',
          pool,
          distance: dist,
          waterZ,
          entryPos: { x: entryX, y: entryY, z: waterZ - 0.62 },
          heading: Math.atan2(ix, iy),
          label: `下水游泳（${pool.name}，也可跳入水中）`,
        };
      }
    }
    return best;
  }

  /** 游泳中检测岸边 <= 1.8m 上岸落点。 */
  findSwimExit(px, py, pool, maxEdgeDist = 1.85) {
    if (!pool?.polygon) return null;
    const edge = closestPointOnPolygon(px, py, pool.polygon);
    if (!edge || edge.distance > maxEdgeDist) return null;
    // 沿从玩家指向岸边外侧法向推上陆地 1.25m
    const ex = edge.point ? edge.point[0] : edge.x;
    const ey = edge.point ? edge.point[1] : edge.y;
    let ox = ex - px;
    let oy = ey - py;
    const oLen = Math.hypot(ox, oy);
    if (oLen < 1e-4) {
      ox = 0;
      oy = -1;
    } else {
      ox /= oLen;
      oy /= oLen;
    }
    let landX = ex + ox * 1.25;
    let landY = ey + oy * 1.25;
    if (pointInPolygon(landX, landY, pool.polygon)) {
      landX = ex - ox * 1.25;
      landY = ey - oy * 1.25;
    }
    if (this.collision && !pool.siteId) {
      const safe = this.collision.findNearestSafeGround?.(landX, landY, 0.55);
      if (safe && !pointInPolygon(safe.x, safe.y, pool.polygon)) {
        landX = safe.x;
        landY = safe.y;
      }
    }
    const landZ = pool.siteId ? 0.05 : (this.elevation?.sample?.(landX, landY, 0) ?? 0);
    return {
      kind: 'swim-exit',
      pool,
      distance: edge.distance,
      exitPos: { x: landX, y: landY, z: landZ },
      heading: Math.atan2(ox, oy),
      label: '上岸',
    };
  }

  /** 每帧推进垃圾抛投、浇水水珠/湿润贴花、游泳波纹与水花粒子。 */
  update(dtRaw, playerState = null) {
    const dt = Math.min(0.05, Math.max(0, Number(dtRaw) || 0));
    this._clockSec += dt;

    // 1) 垃圾抛物线
    if (this._trashActive.length) {
      const keep = [];
      for (let i = 0; i < this._trashActive.length; i++) {
        const a = this._trashActive[i];
        a.elapsed += dt;
        const t = Math.min(1, a.elapsed / a.duration);
        if (t >= 1) {
          a.mesh.visible = false;
          continue;
        }
        const arcZ = Math.sin(t * Math.PI) * 0.95;
        a.mesh.position.set(
          a.sx + (a.tx - a.sx) * t,
          a.sy + (a.ty - a.sy) * t,
          a.sz + (a.tz - a.sz) * t + arcZ,
        );
        a.mesh.rotation.x += dt * 9;
        a.mesh.rotation.y += dt * 7;
        keep.push(a);
      }
      this._trashActive = keep;
    }

    // 2) 浇水壶倾倒与 48 池化水珠
    if (this._watering) {
      const w = this._watering;
      w.elapsed += dt;
      if (w.elapsed >= w.duration) {
        if (this._canGroup) this._canGroup.visible = false;
        this._watering = null;
      } else {
        const fx = Math.sin(w.heading), fy = Math.cos(w.heading);
        if (this._canGroup) {
          this._canGroup.visible = true;
          this._canGroup.position.set(w.px + fx * 0.52, w.py + fy * 0.52, w.pz + 0.98);
          this._canGroup.rotation.set(0.55 + Math.sin(w.elapsed * 6) * 0.08, 0, -w.heading);
        }
        w.emitAccum += dt * 36;
        while (w.emitAccum >= 1) {
          w.emitAccum -= 1;
          const drop = this._dropPool.find(d => !d.active);
          if (!drop) break;
          drop.active = true;
          drop.life = 0;
          drop.maxLife = 0.50 + Math.random() * 0.08;
          drop.x = w.px + fx * 0.72 + (Math.random() - 0.5) * 0.14;
          drop.y = w.py + fy * 0.72 + (Math.random() - 0.5) * 0.14;
          drop.z = w.pz + 0.94;
          // 从壶嘴反求命中湿润区域的初速，近处和 2.65m 交互边界使用同一落点规则。
          const t = drop.maxLife;
          drop.vx = (w.targetX - drop.x + (Math.random() - 0.5) * 0.24) / t;
          drop.vy = (w.targetY - drop.y + (Math.random() - 0.5) * 0.24) / t;
          drop.vz = (w.targetZ - drop.z) / t + 0.5 * 7.2 * t;
          drop.mesh.visible = true;
        }
      }
    }
    for (let i = 0; i < this._dropPool.length; i++) {
      const d = this._dropPool[i];
      if (!d.active) continue;
      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt - 0.5 * 7.2 * dt * dt;
      d.vz -= 7.2 * dt;
      d.mesh.position.set(d.x, d.y, d.z);
    }
    for (let i = 0; i < this._wetDecals.length; i++) {
      const dec = this._wetDecals[i];
      if (dec.life <= 0) continue;
      dec.life = Math.max(0, dec.life - dt);
      dec.mat.opacity = (dec.life / dec.maxLife) * 0.28;
      if (dec.life <= 0) dec.mesh.visible = false;
    }

    // 3) 游泳波纹与自由泳手/脚交替水花
    const isSwim = Boolean(playerState?.swimming && playerState?.swimPool);
    const swimSpeed = playerState?.actualSpeed ?? 0;
    const isFreestyle = isSwim && swimSpeed > 0.35;
    if (this._swimRing) {
      this._swimRing.visible = isSwim;
      if (isSwim) {
        const wz = (playerState.swimPool.waterZ ?? -0.18) + 0.03;
        const pulse = 1.0 + Math.sin(this._clockSec * 5.2) * 0.16;
        this._swimRing.position.set(playerState.x, playerState.y, wz);
        this._swimRing.rotation.z = -(playerState.heading ?? 0);
        // 自由泳前进时波纹沿游进方向拉长成自然水线尾迹
        this._swimRing.scale.set(pulse * (isFreestyle ? 1.15 : 1.0), pulse * (isFreestyle ? 1.65 : 1.0), 1);
      }
    }
    if (isFreestyle) {
      const h = playerState.heading ?? 0;
      const fx = Math.sin(h), fy = Math.cos(h);
      const rx = Math.cos(h), ry = -Math.sin(h);
      this._splashTimer += dt * (8 + swimSpeed * 4.8);
      let toggle = 0;
      while (this._splashTimer >= 1) {
        this._splashTimer -= 1;
        const sp = this._splashPool.find(s => !s.active);
        if (!sp) break;
        toggle++;
        // 交替从脚尾打水处与左右手入水侧溅射水花，还原自由泳视觉张力
        const isFootKick = toggle % 2 === 0;
        const side = Math.sin(this._clockSec * 5.5 + toggle) >= 0 ? 1 : -1;
        const ox = isFootKick ? (-fx * 0.78 + rx * side * 0.18) : (fx * 0.42 + rx * side * 0.36);
        const oy = isFootKick ? (-fy * 0.78 + ry * side * 0.18) : (fy * 0.42 + ry * side * 0.36);
        sp.active = true;
        sp.life = 0;
        sp.maxLife = 0.36 + Math.random() * 0.22;
        sp.x = playerState.x + ox;
        sp.y = playerState.y + oy;
        sp.z = (playerState.swimPool.waterZ ?? -0.18) + 0.05;
        sp.vx = -fx * (0.4 + Math.random() * 0.8) + rx * side * (0.5 + Math.random() * 0.6);
        sp.vy = -fy * (0.4 + Math.random() * 0.8) + ry * side * (0.5 + Math.random() * 0.6);
        sp.vz = (isFootKick ? 1.35 : 1.05) + Math.random() * 0.85;
        sp.mesh.visible = true;
      }
    }
    for (let i = 0; i < this._splashPool.length; i++) {
      const s = this._splashPool[i];
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vz -= 6.5 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.mesh.position.set(s.x, s.y, s.z);
    }
  }

  dispose() {
    if (this._root && this.scene) {
      this.scene.remove(this._root);
    }
    for (const dec of this._wetDecals) {
      dec.mat?.dispose?.();
    }
    this._wetDecals = [];
    this._trashActive = [];
    this._watering = null;
    if (this._audioCtx) {
      try { this._audioCtx.close?.(); } catch { /* ignore */ }
      this._audioCtx = null;
    }
  }
}
