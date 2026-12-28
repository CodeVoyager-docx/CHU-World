/**
 * 统一载具管理器（100% 复用原版高精度单车/助力车/SUV/两厢车/轿车网格）：
 * - 靠近停放区单车按 F 即可骑走（18/25 km/h）；B 键可随时召唤 7MA 小蓝车
 * - 路边 69 辆 SUV/轿车靠近按 F 即可亲自驾驶（<=45 km/h，带夜间大灯/尾灯与车宽碰撞）
 * - 停稳后按距离或时间自动归位：单车 15m / 15s，汽车 22m / 30s
 * - WebAudio 扫码解锁音、自行车清脆车铃、汽车轻鸣喇叭
 */
import * as THREE from 'three';
import { ensureAudioContext, playEffectTone } from '../audio.js';
import { BIKE_FOOTPRINTS, CAR_FOOTPRINTS } from '../physics/movement.js';
import {
  ARCHETYPE_DIMS,
  CAR_CATALOG,
  EBIKE_CATALOG,
  createCatalogCarMesh,
  createCatalogEbikeMesh,
  createMergedStaticCarMesh,
  createMergedStaticEbikeMesh,
} from './vehicleCatalog.js';

function getCarObbHalfExtents(spec) {
  const d = ARCHETYPE_DIMS[spec?.archetype];
  if (d) return { halfW: d.w * 0.5, halfL: d.l * 0.5 };
  return { halfW: 0.96, halfL: 2.24 };
}

let sharedGlowTex = null;
function getGlowTexture() {
  if (sharedGlowTex) return sharedGlowTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,244,195,0.75)');
  g.addColorStop(1, 'rgba(255,215,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  sharedGlowTex = new THREE.CanvasTexture(c);
  sharedGlowTex.colorSpace = THREE.SRGBColorSpace;
  return sharedGlowTex;
}

function createVehicleLights(isCar = false) {
  const tex = getGlowTexture();
  const group = new THREE.Group();
  const headPositions = isCar ? [[-0.68, 2.25, 0.72], [0.68, 2.25, 0.72]] : [[0, 0.85, 0.78]];
  const tailPositions = isCar ? [[-0.72, -2.30, 0.74], [0.72, -2.30, 0.74]] : [[0, -0.84, 0.68]];
  const sprites = [];

  for (const [x, y, z] of headPositions) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0xfff0b8, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.position.set(x, y, z);
    sp.scale.set(isCar ? 1.5 : 0.75, isCar ? 1.5 : 0.75, 1);
    group.add(sp);
    sprites.push(sp);
  }
  for (const [x, y, z] of tailPositions) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0xff4035, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.position.set(x, y, z);
    sp.scale.set(isCar ? 0.95 : 0.45, isCar ? 0.95 : 0.45, 1);
    group.add(sp);
    sprites.push(sp);
  }
  group.visible = false;
  return group;
}

export class VehicleManager {
  constructor(renderer, collision, elevation, options = {}) {
    this.renderer = renderer;
    this.scene = renderer.scene;
    this.collision = collision;
    this.elevation = elevation;
    this.registry = renderer.vehicleRegistry;
    this.onReturnNotice = options.onReturnNotice ?? null;

    this.night = false;
    this.audioContext = null;
    this.activeVehicle = null; // 当前驾驶/骑行中的载具记录
    this.coastingLive = [];    // U-20：高速下车后沿惯性滑行减速中的活动载具
    this.parkedLive = [];      // 下车停稳后等待自动归位的活动载具
    this.parkedCatalogProxies = []; // 33 款品牌汽车 & 10 款品牌电动车静态合批停放模型（视距裁剪）
    this.proxyCullRange = 105; // 随画质档位联动：low=75m / normal=105m / high=155m
    this._clock = 0;

    // #7 & #8：注册按 ARCHETYPE_DIMS 精确尺寸的旋转矩形 OBB 碰撞体，并用 2–3 DrawCall 静态合批模型替代原多 Mesh 停放车
    for (let i = 0; i < this.registry.cars.length; i++) {
      const car = this.registry.cars[i];
      const spec = CAR_CATALOG[i % CAR_CATALOG.length];
      car.catalogSpec = spec;
      car.name = spec.name;
      const ext = getCarObbHalfExtents(spec);
      this.collision?.setObbObstacle?.(car.id, car.x, car.y, ext.halfW, ext.halfL, car.heading ?? 0, true, 'car');
      if (this.scene && this.renderer?.setStaticVehicleVisible) {
        this.renderer.setStaticVehicleVisible(car, false);
        const proxy = createMergedStaticCarMesh(spec, `${spec.name} (停放)`);
        proxy.setPose(car.x, car.y, car.z ?? 0, car.heading ?? 0, 0, car.scale ?? 1);
        this.scene.add(proxy.mesh);
        car.catalogProxy = proxy;
        this.parkedCatalogProxies.push({ handle: car, proxy });
      }
    }
    // #7 & #8：全部静态单车 & 10 款品牌电动车升级为真实旋转矩形 OBB（0.36×0.92m，防穿前后轮与车把），停放电动车启用静态合批
    let ebikeCatalogIdx = 0;
    for (const bike of this.registry.bikes) {
      this.collision?.setObbObstacle?.(bike.id, bike.x, bike.y, 0.36, 0.92, bike.heading ?? 0, true, 'bike');
      if (bike.isEbike) {
        const spec = EBIKE_CATALOG[ebikeCatalogIdx++ % EBIKE_CATALOG.length];
        bike.catalogSpec = spec;
        bike.name = spec.name;
        if (this.scene && this.renderer?.setStaticVehicleVisible) {
          this.renderer.setStaticVehicleVisible(bike, false);
          const proxy = createMergedStaticEbikeMesh(spec, `${spec.name} (停放)`);
          proxy.setPose(bike.x, bike.y, bike.z ?? 0, bike.heading ?? 0, 0, bike.scale ?? 1);
          this.scene.add(proxy.mesh);
          bike.catalogProxy = proxy;
          this.parkedCatalogProxies.push({ handle: bike, proxy });
        }
      }
    }

    // 简洁地面选中光环（抬升至真实铺装表面上方 + polygonOffset 杜绝被白砖遮挡消失！）
    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1.16, 40),
      new THREE.MeshBasicMaterial({
        color: 0x35d6ff, transparent: true, opacity: 0.88,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }),
    );
    this.selectionRing.name = '载具选中光环';
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 14;
    this.scene.add(this.selectionRing);
  }

  _ensureAudio() {
    this.audioContext = ensureAudioContext(this.audioContext);
    return this.audioContext;
  }

  playUnlockSound() {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    playEffectTone(ctx, ctx.currentTime, {
      freq: 660, sweep: [[1040, 0.11]], volume: 0.11, peak: 0.02, end: 0.22, stop: 0.24,
    });
  }

  playBell() {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const [offset, freq] of [[0, 1980], [0.11, 2140]]) {
      playEffectTone(ctx, now + offset, { type: 'triangle', freq, volume: 0.14, peak: 0.012, end: 0.36, stop: 0.38 });
    }
  }

  playHorn() {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const freq of [392, 494]) {
      playEffectTone(ctx, now, {
        type: 'sawtooth', freq, lowpass: 1100, volume: 0.06, peak: 0.03, end: 0.28, stop: 0.3,
      });
    }
  }

  playEbikeHorn() {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const offset of [0, 0.14]) {
      playEffectTone(ctx, now + offset, {
        type: 'square', freq: 1120, lowpass: 1800, volume: 0.045, peak: 0.015, end: 0.095, stop: 0.11,
      });
    }
  }

  playBumpSound(strength = 0.5) {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const s = Math.max(0.15, Math.min(1, strength));
    playEffectTone(ctx, ctx.currentTime, {
      freq: 125 + s * 40, sweep: [[48, 0.12]], volume: 0.08 * s, peak: 0.012, end: 0.14, stop: 0.15,
    });
  }

  playTeleportSound() {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    playEffectTone(ctx, ctx.currentTime, {
      freq: 320, sweep: [[880, 0.35], [520, 0.72]], volume: 0.06, peak: 0.08, end: 0.75, stop: 0.78,
    });
  }

  playCarDoorSound(opening = true) {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    playEffectTone(ctx, ctx.currentTime, opening
      ? { type: 'triangle', freq: 620, sweep: [[240, 0.08]], volume: 0.11, peak: 0.01, end: 0.11, stop: 0.12 }
      : { freq: 145, sweep: [[38, 0.16]], volume: 0.20, peak: 0.012, end: 0.18, stop: 0.20 });
  }

  playHijackSound(vehicleKind = 'car') {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    playEffectTone(ctx, now, {
      type: 'triangle', freq: 165, sweep: [[42, 0.19]], volume: 0.18, peak: 0.015, end: 0.22, stop: 0.24,
    });
    if (vehicleKind === 'bike') {
      this.playBell();
      playEffectTone(ctx, now, {
        type: 'sawtooth', freq: 420, sweep: [[180, 0.20]], start: 0.05, volume: 0.07, peak: 0.07, end: 0.22, stop: 0.24,
      });
      return;
    }

    // 汽车/小白急刹胎噪（短促滤波白噪扫频）
    try {
      const sampleLen = Math.max(1, Math.floor(ctx.sampleRate * 0.22));
      const noiseBuf = ctx.createBuffer(1, sampleLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < sampleLen; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / sampleLen);
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600, now);
      bp.frequency.exponentialRampToValueAtTime(750, now + 0.20);
      bp.Q.value = 3.2;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.09, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
    } catch { /* ignore */ }

    // 警报喇叭和引擎起步声。
    for (const off of [0.14, 0.30]) {
      playEffectTone(ctx, now + off, {
        type: 'sawtooth', freq: vehicleKind === 'shuttle' ? 310 : 440, lowpass: 1250,
        volume: 0.065, peak: 0.02, end: 0.11, stop: 0.13,
      });
    }
    playEffectTone(ctx, now, {
      type: 'sawtooth', freq: 72, sweep: [[168, 0.68]], start: 0.36, volume: 0.055, peak: 0.44, end: 0.72, stop: 0.74,
    });
  }

  playReclaimSound(vehicleKind = 'bike') {
    const ctx = this._ensureAudio();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    playEffectTone(ctx, now, {
      type: 'triangle', freq: 190, sweep: [[52, 0.22]], volume: 0.18, peak: 0.015, end: 0.24, stop: 0.26,
    });
    const baseFreq = vehicleKind === 'shuttle' ? 350 : vehicleKind === 'car' ? 490 : 720;
    for (const [idx, off] of [0.12, 0.24, 0.36].entries()) {
      playEffectTone(ctx, now + off, {
        type: vehicleKind === 'bike' ? 'sine' : 'sawtooth',
        freq: baseFreq * (idx === 2 ? 1.18 : 1.0), volume: 0.055, peak: 0.015, end: 0.09, stop: 0.10,
      });
    }
  }

  /** Round 6 (R6-EX1 / R6-EX2 / Bugfix)：原 NPC 夺回车辆时彻底销毁玩家活态副本与车灯光晕（绝不抛错、绝不留僵尸车）。 */
  reclaimHijackedRecord(rec) {
    if (!rec || rec.returned) return false;
    rec.returned = true;
    rec.coasting = false;
    rec.coastSpeed = 0;
    rec.onReturn = null;
    if (this.activeVehicle === rec) this.activeVehicle = null;
    this.parkedLive = this.parkedLive.filter(r => r !== rec);
    this.coastingLive = this.coastingLive.filter(r => r !== rec);
    this._syncParkedObstacle(rec, false);
    this._disposeRecordLights(rec);
    if (rec.live?.mesh) {
      this.scene?.remove?.(rec.live.mesh);
      if (typeof rec.live.dispose === 'function') rec.live.dispose();
      else rec.live.mesh.dispose?.();
    }
    if (rec.holder) this.scene?.remove?.(rec.holder);
    return true;
  }

  /** Round 6 (R6-EX3) & Round 7/8 Bugfix (#7)：暴露当前活态/滑行/停放车辆真实 OBB 供 NPC 避让。 */
  getActiveVehicleObstacles() {
    const out = [];
    const pushRec = rec => {
      if (!rec || rec.returned) return;
      const ext = rec.kind === 'car' ? getCarObbHalfExtents(rec.catalogSpec) : { halfW: 0.36, halfL: 0.92 };
      out.push({
        id: rec.id,
        kind: rec.kind,
        x: rec.x,
        y: rec.y,
        z: rec.z ?? 0,
        heading: rec.heading ?? 0,
        halfW: ext.halfW,
        halfL: ext.halfL,
      });
    };
    if (this.activeVehicle) pushRec(this.activeVehicle);
    for (let i = 0; i < this.parkedLive.length; i++) pushRec(this.parkedLive[i]);
    for (let i = 0; i < this.coastingLive.length; i++) pushRec(this.coastingLive[i]);
    return out;
  }

  setQuality(quality = 'normal') {
    this.proxyCullRange = quality === 'low' ? 75 : quality === 'high' ? 155 : 105;
  }

  registerExtraBikeObstacles() {
    for (const bike of this.registry.bikes) {
      this.collision?.setObbObstacle?.(bike.id, bike.x, bike.y, 0.36, 0.92, bike.heading ?? 0, !bike.occupied, 'bike');
    }
  }

  setNight(isNight) {
    this.night = Boolean(isNight);
    if (this.activeVehicle?.lights) this.activeVehicle.lights.visible = this.night;
    for (const rec of this.parkedLive) {
      if (rec.lights) rec.lights.visible = false;
    }
  }

  _getBlueBikeTemplate() {
    const maps = this.registry.bikeTemplates;
    for (const [k, tpl] of maps) if (k.includes('共享单车 · blue')) return tpl;
    for (const [, tpl] of maps) if (tpl.isBlueBike) return tpl;
    return maps.values().next().value ?? null;
  }

  /** 在玩家附近查找最近的可用载具（优先临时停在路边的活态车，其次原版静态单车/汽车；P2-02 补齐 Z 高程过滤）。 */
  findNearestInteractable(px, py, { bikeRange = 3.2, carRange = 4.2, pz = null, maxDz = 2.0 } = {}) {
    if (this.activeVehicle) return null;
    let best = null;
    let bestScore = Infinity;
    const checkZ = Number.isFinite(pz);

    // 相同距离沿用遍历顺序。只有静态汽车享受 0.92 的距离权重。
    const scan = (records, staticKind = null, coasting = false) => {
      for (const rec of records) {
        if (staticKind && rec.occupied) continue;
        if (checkZ && Math.abs((rec.z ?? 0) - pz) > maxDz) continue;
        if (coasting && Math.abs(rec.coastSpeed ?? 0) > 2.2) continue;
        const kind = staticKind ?? rec.kind;
        const limit = kind === 'car' ? carRange : bikeRange;
        const distance = Math.hypot(rec.x - px, rec.y - py);
        const score = staticKind === 'car' ? distance * 0.92 : distance;
        if (distance <= limit && score < bestScore) {
          bestScore = score;
          best = staticKind ? { source: 'static', handle: rec, kind } : { source: 'live', record: rec, kind };
          if (staticKind !== 'car') best.isEbike = Boolean(rec.isEbike);
          best.name = rec.name;
          best.x = rec.x;
          best.y = rec.y;
          best.z = rec.z;
          best.distance = distance;
        }
      }
    };
    scan(this.parkedLive);
    scan(this.coastingLive, null, true);
    scan(this.registry.bikes, 'bike');
    scan(this.registry.cars, 'car');
    return best;
  }

  _spawnLiveFromHandle(handle) {
    let live = null;
    if (handle.catalogSpec) {
      live = handle.kind === 'car'
        ? createCatalogCarMesh(handle.catalogSpec, `${handle.name} (活动)`)
        : createCatalogEbikeMesh(handle.catalogSpec, `${handle.name} (活动)`);
    } else {
      const map = handle.kind === 'car' ? this.registry.carTemplates : this.registry.bikeTemplates;
      const tpl = map.get(handle.templateKey);
      if (!tpl) return null;
      live = this.renderer.createLiveVehicleMesh(tpl, `${handle.name} (活动)`);
    }
    if (!live) return null;

    const lights = createVehicleLights(handle.kind === 'car');
    const holder = new THREE.Group();
    holder.add(lights);
    this.scene.add(live.mesh);
    this.scene.add(holder);

    if (handle.catalogProxy) handle.catalogProxy.setVisible(false);
    else this.renderer.setStaticVehicleVisible(handle, false);
    handle.occupied = true;
    this.collision?.setObstacleEnabled(handle.id, false);

    return {
      id: handle.id,
      kind: handle.kind,
      isEbike: Boolean(handle.isEbike),
      name: handle.name,
      catalogSpec: handle.catalogSpec ?? null,
      maxSpeedKmh: handle.catalogSpec?.maxSpeedKmh ?? null,
      handle,
      isSummoned: false,
      live,
      lights,
      holder,
      x: handle.x,
      y: handle.y,
      z: handle.z,
      heading: handle.heading,
      scale: handle.scale ?? 1,
      parkedAt: 0,
    };
  }

  /** Round 4：接管被抢走的 NPC 自行车 / 电动车 / 品牌汽车。 */
  enterHijackedVehicle({ kind = 'bike', isEbike = false, name = '7MA 共享单车', catalogSpec = null, x = 0, y = 0, z = 0, heading = 0, onReturn = null } = {}) {
    if (this.activeVehicle) return null;
    let live = null;
    if (kind === 'car') {
      const spec = catalogSpec ?? CAR_CATALOG[0];
      live = createCatalogCarMesh(spec, `${spec.name} (抢走)`);
    } else if (isEbike && catalogSpec) {
      live = createCatalogEbikeMesh(catalogSpec, `${catalogSpec.name} (抢走)`);
    } else {
      const tpl = this._getBlueBikeTemplate();
      if (tpl && this.renderer?.createLiveVehicleMesh) {
        live = this.renderer.createLiveVehicleMesh(tpl, `${name} (抢走)`);
      }
    }
    if (!live) return null;
    const lights = createVehicleLights(kind === 'car');
    const holder = new THREE.Group();
    holder.add(lights);
    this.scene.add(live.mesh);
    this.scene.add(holder);
    lights.visible = this.night;

    const rec = {
      id: `hijack-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      kind,
      isEbike: Boolean(isEbike),
      name: catalogSpec?.name ?? name,
      catalogSpec: catalogSpec ?? null,
      maxSpeedKmh: catalogSpec?.maxSpeedKmh ?? null,
      handle: null,
      isSummoned: false,
      isHijacked: true,
      onReturn,
      live,
      lights,
      holder,
      x,
      y,
      z,
      heading,
      scale: 1,
      parkedAt: 0,
    };
    live.setPose(x, y, z, heading, 0, 1);
    this.activeVehicle = rec;
    this.selectionRing.visible = false;
    return rec;
  }

  setActiveFirstPersonHidden(hidden) {
    if (!this.activeVehicle?.live) return;
    this.activeVehicle.live.setVisible?.(!hidden);
  }

  /** 按 F 骑走/驾驶最近的静态或临时停放载具。 */
  enterCandidate(candidate, { sound = true } = {}) {
    if (!candidate || this.activeVehicle) return null;
    let rec = null;
    if (candidate.source === 'live') {
      rec = candidate.record;
      if (!rec || rec.returned) return null;
      this.parkedLive = this.parkedLive.filter(r => r !== rec);
      this.coastingLive = this.coastingLive.filter(r => r !== rec);
      this._syncParkedObstacle(rec, false);
      rec.parkedAt = 0;
      rec.coasting = false;
      rec.coastSpeed = 0;
    } else if (candidate.source === 'static') {
      rec = this._spawnLiveFromHandle(candidate.handle);
    }
    if (!rec) return null;
    this.activeVehicle = rec;
    if (rec.lights) rec.lights.visible = this.night;
    this.selectionRing.visible = false;
    if (sound) this.playUnlockSound();
    return rec;
  }

  /** 按 B 在身边安全空地一键召唤一辆原版高精 7MA 小蓝车并直接跨上。 */
  summonBikeNear(px, py, yaw = 0) {
    if (this.activeVehicle) return null;
    const tpl = this._getBlueBikeTemplate();
    if (!tpl) return null;
    const sx = px + Math.sin(yaw) * 1.1;
    const sy = py + Math.cos(yaw) * 1.1;
    const safe = this.collision?.findNearestSafeGround(sx, sy, 0.9) ?? { x: px, y: py };
    const z = this.elevation?.sample(safe.x, safe.y, 0) ?? 0;
    const live = this.renderer.createLiveVehicleMesh(tpl, '7MA 召唤小蓝车');
    if (!live) return null;
    const lights = createVehicleLights(false);
    const holder = new THREE.Group();
    holder.add(lights);
    this.scene.add(live.mesh);
    this.scene.add(holder);
    lights.visible = this.night;

    const rec = {
      id: `summon-${Date.now()}`,
      kind: 'bike',
      isEbike: false,
      name: '7MA 共享单车',
      handle: null,
      isSummoned: true,
      live,
      lights,
      holder,
      x: safe.x,
      y: safe.y,
      z,
      heading: yaw,
      scale: 1,
      parkedAt: 0,
    };
    rec.live.setPose(rec.x, rec.y, rec.z, rec.heading, 0, 1);
    this.activeVehicle = rec;
    this.selectionRing.visible = false;
    this.playUnlockSound();
    return rec;
  }

  /** 每帧同步正在骑乘/驾驶的活态载具位置、倾斜角与前轮/车把转向角（U-20）。 */
  syncActive(state) {
    const rec = this.activeVehicle;
    if (!rec || !state) return;
    rec.x = state.x;
    rec.y = state.y;
    rec.z = state.z;
    rec.heading = state.heading;
    rec.steer = Number(state.steer) || 0;
    let lean = rec.kind === 'bike' ? (state.lean ?? 0) : 0;
    let pitch = 0;
    if (rec.kind === 'car' && this.elevation?.sample) {
      const fx = Math.sin(rec.heading), fy = Math.cos(rec.heading);
      const rx = Math.cos(rec.heading), ry = -Math.sin(rec.heading);
      const zFront = this.elevation.sample(rec.x + fx * 1.6, rec.y + fy * 1.6, rec.z);
      const zBack = this.elevation.sample(rec.x - fx * 1.6, rec.y - fy * 1.6, rec.z);
      const zRight = this.elevation.sample(rec.x + rx * 0.95, rec.y + ry * 0.95, rec.z);
      const zLeft = this.elevation.sample(rec.x - rx * 0.95, rec.y - ry * 0.95, rec.z);
      pitch = Math.max(-0.65, Math.min(0.65, Math.atan2(zFront - zBack, 3.2)));
      lean = Math.max(-0.65, Math.min(0.65, Math.atan2(zLeft - zRight, 1.9)));
      rec.pitch = (rec.pitch ?? 0) + (pitch - (rec.pitch ?? 0)) * 0.28;
      rec.lean = (rec.lean ?? 0) + (lean - (rec.lean ?? 0)) * 0.28;
      pitch = rec.pitch;
      lean = rec.lean;
    }
    rec.live.setPose(rec.x, rec.y, rec.z, rec.heading, lean, rec.scale, pitch, rec.steer);
    rec.holder.position.set(rec.x, rec.y, rec.z);
    rec.holder.rotation.set(pitch, lean, -rec.heading, 'ZXY');
  }

  /** U-19 多向安全下车落点搜索：优先驾驶左侧，其次副驾右侧、车尾、车头及周围安全地。 */
  _findSafeExitPosition(rec) {
    const h = rec.heading ?? 0;
    const fx = Math.sin(h), fy = Math.cos(h);
    const rx = Math.cos(h), ry = -Math.sin(h);
    const sideDist = rec.kind === 'car' ? 2.15 : 0.92;
    const backDist = rec.kind === 'car' ? 2.85 : 1.25;
    const probes = [
      [rec.x - rx * sideDist, rec.y - ry * sideDist], // 驾驶左侧
      [rec.x + rx * sideDist, rec.y + ry * sideDist], // 副驾右侧
      [rec.x - fx * backDist, rec.y - fy * backDist], // 车尾后方
      [rec.x + fx * backDist, rec.y + fy * backDist], // 车头前方
    ];
    for (const [tx, ty] of probes) {
      if (!this.collision) return { x: tx, y: ty };
      const blocked = this.collision.containsBuilding?.(tx, ty) || this.collision.containsWater?.(tx, ty);
      if (!blocked) {
        const safe = this.collision.findNearestSafeGround(tx, ty, 0.45);
        if (safe && Math.hypot(safe.x - rec.x, safe.y - rec.y) < 4.0) return safe;
      }
    }
    const fallback = this.collision?.findNearestSafeGround(probes[0][0], probes[0][1], 0.5) ?? { x: rec.x, y: rec.y };
    return fallback;
  }

  /** 下车/熄火：支持 U-20 高速惯性滑行（>1.5 m/s 先滑行减速停稳再起算归位计时）与 U-19 多向安全落点。 */
  exitActive({ sound = true, immediateReturn = false, carrySpeed = 0, steerAngle = 0 } = {}) {
    const rec = this.activeVehicle;
    if (!rec) return null;
    this.activeVehicle = null;
    if (rec.lights) rec.lights.visible = false;

    const safe = this._findSafeExitPosition(rec);
    const exitZ = this.elevation?.sample(safe.x, safe.y, rec.z) ?? 0;
    const speedNum = Number.isFinite(carrySpeed) ? carrySpeed : 0;
    const willCoast = !immediateReturn && Math.abs(speedNum) > 1.5;

    if (immediateReturn) {
      this._returnRecord(rec, false);
    } else if (willCoast) {
      rec.coasting = true;
      rec.coastSpeed = speedNum;
      rec.coastSteer = Math.max(-1, Math.min(1, Number(steerAngle) || 0));
      rec.coastGraceTimer = 0.55;
      rec.parkedAt = 0;
      this._syncParkedObstacle(rec, true);
      this.coastingLive.push(rec);
    } else {
      rec.coasting = false;
      rec.coastSpeed = 0;
      rec.parkedAt = this._clock;
      rec.live.setPose(rec.x, rec.y, rec.z, rec.heading, rec.kind === 'bike' ? -0.1 : 0, rec.scale, 0, 0);
      this._syncParkedObstacle(rec, true);
      this.parkedLive.push(rec);
    }

    if (sound && rec.kind === 'bike') this.playUnlockSound();
    return {
      record: rec,
      coasting: willCoast,
      exitPos: { x: safe.x, y: safe.y, z: exitZ },
    };
  }

  _stepCoastingVehicles(dt, playerPos) {
    if (!this.coastingLive.length) return;
    const stillCoasting = [];
    for (let i = 0; i < this.coastingLive.length; i++) {
      const rec = this.coastingLive[i];
      const decel = rec.kind === 'car' ? 2.4 : 1.6;
      const sign = Math.sign(rec.coastSpeed) || 1;
      const absNext = Math.max(0, Math.abs(rec.coastSpeed) - decel * dt);
      rec.coastSpeed = sign * absNext;
      rec.coastSteer *= Math.exp(-3.8 * dt);
      if (rec.coastGraceTimer > 0) rec.coastGraceTimer = Math.max(0, rec.coastGraceTimer - dt);

      const absSp = Math.abs(rec.coastSpeed);
      if (absSp > 0.15 && Math.abs(rec.coastSteer) > 0.005) {
        const turnScale = rec.kind === 'car' ? 0.65 : 0.85;
        rec.heading += rec.coastSteer * turnScale * Math.min(1, absSp / 5.0) * dt * sign;
      }

      const fx = Math.sin(rec.heading), fy = Math.cos(rec.heading);
      const dx = fx * rec.coastSpeed * dt;
      const dy = fy * rec.coastSpeed * dt;

      // 滑行碰撞检测时先临时关闭自身障碍，防止自己撞自己
      this._syncParkedObstacle(rec, false);
      let hit = false;
      if (this.collision) {
        const footprints = rec.kind === 'car' ? CAR_FOOTPRINTS : BIKE_FOOTPRINTS;
        const moveRes = typeof this.collision.moveMultiCircle === 'function'
          ? this.collision.moveMultiCircle(rec.x, rec.y, dx, dy, rec.heading, footprints, ['building', 'water'], rec.z ?? 0, {
              height: rec.kind === 'car' ? 1.6 : 1.5,
              useBvh: rec.kind === 'car',
            })
          : this.collision.moveCircle(rec.x, rec.y, dx, dy, rec.kind === 'car' ? 0.95 : 0.42, ['building', 'water'], rec.z ?? 0);
        rec.x = moveRes.x;
        rec.y = moveRes.y;
        hit = Boolean(moveRes.hit || moveRes.waterHit);
      } else {
        rec.x += dx;
        rec.y += dy;
      }

      // 刚下车保护期内不碾到玩家；若非保护期极近则主动刹车停稳
      if (playerPos && rec.coastGraceTimer <= 0) {
        const dp = Math.hypot(playerPos.x - rec.x, playerPos.y - rec.y);
        if (dp < (rec.kind === 'car' ? 1.3 : 0.7)) hit = true;
      }
      if (hit) rec.coastSpeed *= 0.22;

      rec.z = this.elevation?.sample?.(rec.x, rec.y, rec.z) ?? rec.z;
      const lean = rec.kind === 'bike' ? rec.coastSteer * Math.min(1, absSp / 10) * 0.22 : 0;
      rec.live.setPose(rec.x, rec.y, rec.z, rec.heading, lean, rec.scale, 0, rec.coastSteer);
      rec.holder.position.set(rec.x, rec.y, rec.z);
      rec.holder.rotation.set(0, lean, -rec.heading, 'ZXY');
      this._syncParkedObstacle(rec, true);

      if (Math.abs(rec.coastSpeed) < 0.15) {
        rec.coasting = false;
        rec.coastSpeed = 0;
        rec.coastSteer = 0;
        rec.parkedAt = this._clock;
        rec.live.setPose(rec.x, rec.y, rec.z, rec.heading, rec.kind === 'bike' ? -0.1 : 0, rec.scale, 0, 0);
        this.parkedLive.push(rec);
      } else {
        stillCoasting.push(rec);
      }
    }
    this.coastingLive = stillCoasting;
  }

  _syncParkedObstacle(rec, enabled) {
    if (!rec || !this.collision) return;
    const obsId = `parked-${rec.id}`;
    if (!enabled) {
      this.collision.removeObstacle?.(obsId);
      return;
    }
    const ext = rec.kind === 'car' ? getCarObbHalfExtents(rec.catalogSpec) : { halfW: 0.36, halfL: 0.92 };
    this.collision.setObbObstacle?.(obsId, rec.x, rec.y, ext.halfW, ext.halfL, rec.heading, true, 'parked');
  }

  _disposeRecordLights(rec) {
    if (!rec?.holder) return;
    rec.holder.traverse(obj => {
      if (obj.isSprite && obj.material) {
        // 仅释放 SpriteMaterial，严禁销毁全局共享光晕纹理 sharedGlowTex
        obj.material.dispose?.();
      }
    });
  }

  _returnRecord(rec, notify = true) {
    if (rec.returned) return;
    rec.returned = true;
    rec.coasting = false;
    this._syncParkedObstacle(rec, false);
    this._disposeRecordLights(rec);
    if (rec.live?.mesh) {
      this.scene.remove(rec.live.mesh);
      if (typeof rec.live.dispose === 'function') rec.live.dispose();
      else rec.live.mesh.dispose?.();
    }
    this.scene.remove(rec.holder);
    if (rec.handle) {
      rec.handle.occupied = false;
      if (rec.handle.catalogProxy) rec.handle.catalogProxy.setVisible(true);
      else this.renderer.setStaticVehicleVisible(rec.handle, true);
      this.collision?.setObstacleEnabled(rec.handle.id, true);
    }
    if (typeof rec.onReturn === 'function') {
      try { rec.onReturn(rec); } catch { /* ignore */ }
    }
    if (notify && this.onReturnNotice) {
      if (rec.isSummoned) this.onReturnNotice('7MA 共享单车已自动回收');
      else if (rec.isHijacked) this.onReturnNotice(`${rec.name}已归还原车主`);
      else this.onReturnNotice(rec.kind === 'car' ? `${rec.name}已自动归位至原车位` : `${rec.name}已自动归位至原停放点`);
    }
  }

  /**
   * 更新惯性滑行、选中光环、品牌停放车视距裁剪与自动归位计时器：
   * - 滑行停稳（<0.15 m/s）后才入 parkedLive 起算自动归位计时
   * - 单车：玩家远离 15m 或停放满 15s 自动归位
   * - 汽车：玩家远离 22m 或停放满 30s 自动归位
   */
  update(dt, playerPos, candidate = null) {
    this._clock += dt;
    this._stepCoastingVehicles(dt, playerPos);

    // 品牌停放车视距裁剪（随画质档位联动：low=75m / normal=105m / high=155m）
    if (playerPos && this.parkedCatalogProxies.length) {
      const range2 = this.proxyCullRange * this.proxyCullRange;
      for (let i = 0; i < this.parkedCatalogProxies.length; i++) {
        const item = this.parkedCatalogProxies[i];
        if (item.handle.occupied) {
          item.proxy.setVisible(false);
          continue;
        }
        const dx = item.handle.x - playerPos.x;
        const dy = item.handle.y - playerPos.y;
        item.proxy.setVisible(dx * dx + dy * dy <= range2);
      }
    }

    if (this.parkedLive.length) {
      const keep = [];
      for (const rec of this.parkedLive) {
        const age = this._clock - rec.parkedAt;
        const dist = playerPos ? Math.hypot(playerPos.x - rec.x, playerPos.y - rec.y) : 0;
        const maxAge = rec.kind === 'car' ? 30 : 15;
        const maxDist = rec.kind === 'car' ? 22 : 15;
        if (age >= maxAge || dist >= maxDist) {
          this._returnRecord(rec, true);
        } else {
          keep.push(rec);
        }
      }
      this.parkedLive = keep;
    }

    if (candidate && !candidate.record?.returned && !this.activeVehicle) {
      this.selectionRing.visible = true;
      const pulse = 1 + Math.sin(this._clock * 4.5) * 0.06;
      const baseScale = candidate.kind === 'shuttle' ? 3.2 : (candidate.kind === 'car' ? 2.4 : 1.0);
      const candZ = Number.isFinite(candidate.z) ? candidate.z : 0;
      const sampledZ = this.elevation?.sample?.(candidate.x, candidate.y, candZ);
      const groundZ = Number.isFinite(sampledZ) ? Math.max(candZ, sampledZ) : candZ;
      this.selectionRing.scale.set(baseScale * pulse, baseScale * pulse, 1);
      this.selectionRing.position.set(candidate.x, candidate.y, groundZ + 0.085);
      // 抢车目标统一采用图4同款亮青色光环（非抢车静态汽车用暖金色、单车用青色）
      const ringColor = candidate.isHijack
        ? 0x35d6ff
        : (candidate.kind === 'car' ? 0xffbf52 : (candidate.isEbike ? 0x22e6b8 : 0x35d6ff));
      this.selectionRing.material.color.setHex(ringColor);
    } else {
      this.selectionRing.visible = false;
    }
  }

  /** 强制归位所有临时停放与滑行中车辆（测试或切换模式用）。 */
  returnAllParked(notify = false) {
    for (const rec of this.coastingLive) this._returnRecord(rec, notify);
    this.coastingLive.length = 0;
    for (const rec of this.parkedLive) this._returnRecord(rec, notify);
    this.parkedLive.length = 0;
  }

  dispose() {
    if (this.activeVehicle) {
      this._returnRecord(this.activeVehicle, false);
      this.activeVehicle = null;
    }
    this.returnAllParked(false);
    for (const item of this.parkedCatalogProxies) {
      item.proxy.dispose?.();
    }
    this.parkedCatalogProxies = [];
    if (this.selectionRing) {
      this.scene?.remove?.(this.selectionRing);
      this.selectionRing.geometry?.dispose?.();
      this.selectionRing.material?.dispose?.();
      this.selectionRing = null;
    }
    if (this.audioContext) {
      try { this.audioContext.close?.(); } catch { /* ignore */ }
      this.audioContext = null;
    }
  }

  getStats() {
    return {
      staticBikes: this.registry.bikes.length,
      staticCars: this.registry.originalCarCount,
      coastingLiveCount: this.coastingLive.length,
      parkedLiveCount: this.parkedLive.length,
      activeKind: this.activeVehicle?.kind ?? null,
    };
  }
}
