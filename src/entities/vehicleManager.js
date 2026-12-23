/**
 * 统一载具管理器（100% 复用原版高精度单车/助力车/SUV/两厢车/轿车网格）：
 * - 全校路面 1,105 辆单车靠近按 F 即可骑走（18/25 km/h）；B 键可随时召唤 7MA 小蓝车
 * - 路边 69 辆 SUV/轿车靠近按 F 即可亲自驾驶（<=45 km/h，带夜间大灯/尾灯与车宽碰撞）
 * - 自动归位：下车离开 >18m（单车）/ >22m（汽车）或超时 25s / 30s 后自动归位回原车位
 * - WebAudio 扫码解锁音、自行车清脆车铃、汽车轻鸣喇叭
 */
import * as THREE from 'three';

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
    this.parkedLive = [];      // 下车后临时停在路面等待自动归位的活动载具
    this._clock = 0;

    // 注册静态汽车精确旋转矩形 OBB 碰撞体（开走时解除碰撞，归位时恢复碰撞）
    for (const car of this.registry.cars) {
      this.collision?.setObbObstacle?.(car.id, car.x, car.y, 0.96, 2.24, car.heading ?? 0, true, 'car');
    }
    // 注册全部静态停放单车 & 电动单车圆形碰撞体
    for (const bike of this.registry.bikes) {
      this.collision?.setObstacle?.(bike.id, bike.x, bike.y, 0.38, true, 'bike');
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
    if (this.audioContext) {
      if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => {});
      return this.audioContext;
    }
    const Ctx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!Ctx) return null;
    try { this.audioContext = new Ctx(); } catch { return null; }
    return this.audioContext;
  }

  playUnlockSound() {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(1040, now + 0.11);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playBell() {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const [offset, freq] of [[0, 1980], [0.11, 2140]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.14, now + offset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.38);
    }
  }

  playHorn() {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const freq of [392, 494]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  }

  playEbikeHorn() {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const offset of [0, 0.14]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1800;
      osc.frequency.setValueAtTime(1120, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.045, now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.095);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.11);
    }
  }

  playBumpSound(strength = 0.5) {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const s = Math.max(0.15, Math.min(1, strength));
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125 + s * 40, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.12);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.08 * s, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playTeleportSound() {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.35);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.72);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.78);
  }

  registerExtraBikeObstacles() {
    for (const bike of this.registry.bikes) {
      this.collision?.setObstacle?.(bike.id, bike.x, bike.y, 0.38, !bike.occupied, 'bike');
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

  /** 在玩家附近查找最近的可用载具（优先临时停在路边的活态车，其次原版静态单车/汽车）。 */
  findNearestInteractable(px, py, { bikeRange = 3.2, carRange = 4.2 } = {}) {
    if (this.activeVehicle) return null;
    let best = null;
    let bestScore = Infinity;

    for (const rec of this.parkedLive) {
      const limit = rec.kind === 'car' ? carRange : bikeRange;
      const d = Math.hypot(rec.x - px, rec.y - py);
      if (d <= limit && d < bestScore) {
        bestScore = d;
        best = { source: 'live', record: rec, kind: rec.kind, isEbike: Boolean(rec.isEbike), name: rec.name, x: rec.x, y: rec.y, z: rec.z, distance: d };
      }
    }

    for (const h of this.registry.bikes) {
      if (h.occupied) continue;
      const d = Math.hypot(h.x - px, h.y - py);
      if (d <= bikeRange && d < bestScore) {
        bestScore = d;
        best = { source: 'static', handle: h, kind: 'bike', isEbike: Boolean(h.isEbike), name: h.name, x: h.x, y: h.y, z: h.z, distance: d };
      }
    }

    for (const h of this.registry.cars) {
      if (h.occupied) continue;
      const d = Math.hypot(h.x - px, h.y - py);
      if (d <= carRange && d * 0.92 < bestScore) {
        bestScore = d * 0.92;
        best = { source: 'static', handle: h, kind: 'car', name: h.name, x: h.x, y: h.y, z: h.z, distance: d };
      }
    }

    return best;
  }

  _spawnLiveFromHandle(handle) {
    const map = handle.kind === 'car' ? this.registry.carTemplates : this.registry.bikeTemplates;
    const tpl = map.get(handle.templateKey);
    if (!tpl) return null;
    const live = this.renderer.createLiveVehicleMesh(tpl, `${handle.name} (活动)`);
    if (!live) return null;

    const lights = createVehicleLights(handle.kind === 'car');
    const holder = new THREE.Group();
    holder.add(lights);
    this.scene.add(live.mesh);
    this.scene.add(holder);

    this.renderer.setStaticVehicleVisible(handle, false);
    handle.occupied = true;
    this.collision?.setObstacleEnabled(handle.id, false);

    return {
      id: handle.id,
      kind: handle.kind,
      isEbike: Boolean(handle.isEbike),
      name: handle.name,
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

  /** 按 F 骑走/驾驶最近的静态或临时停放载具。 */
  enterCandidate(candidate, { sound = true } = {}) {
    if (!candidate || this.activeVehicle) return null;
    let rec = null;
    if (candidate.source === 'live') {
      rec = candidate.record;
      this.parkedLive = this.parkedLive.filter(r => r !== rec);
      rec.parkedAt = 0;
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

  /** 每帧同步正在骑乘/驾驶的活态载具位置与倾斜角（汽车在高环坡道自动采样前后左右轮位高程贴合坡面）。 */
  syncActive(state) {
    const rec = this.activeVehicle;
    if (!rec || !state) return;
    rec.x = state.x;
    rec.y = state.y;
    rec.z = state.z;
    rec.heading = state.heading;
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
    rec.live.setPose(rec.x, rec.y, rec.z, rec.heading, lean, rec.scale, pitch);
    rec.holder.position.set(rec.x, rec.y, rec.z);
    rec.holder.rotation.set(pitch, lean, -rec.heading, 'ZXY');
  }

  /** 下车/熄火：单车稳停在原地等待自动归位，返回玩家安全落点。 */
  exitActive({ sound = true, immediateReturn = false } = {}) {
    const rec = this.activeVehicle;
    if (!rec) return null;
    this.activeVehicle = null;
    if (rec.lights) rec.lights.visible = false;

    const sideOffset = rec.kind === 'car' ? -2.25 : -0.9;
    const wx = rec.x + Math.cos(rec.heading) * sideOffset;
    const wy = rec.y - Math.sin(rec.heading) * sideOffset;
    const safe = this.collision?.findNearestSafeGround(wx, wy, 0.5) ?? { x: rec.x, y: rec.y };

    if (immediateReturn) {
      this._returnRecord(rec, false);
    } else {
      rec.parkedAt = this._clock;
      rec.live.setPose(rec.x, rec.y, rec.z, rec.heading, rec.kind === 'bike' ? -0.1 : 0, rec.scale);
      this.parkedLive.push(rec);
    }

    if (sound && rec.kind === 'bike') this.playUnlockSound();
    return { record: rec, exitPos: { x: safe.x, y: safe.y, z: this.elevation?.sample(safe.x, safe.y, rec.z) ?? 0 } };
  }

  _returnRecord(rec, notify = true) {
    this.scene.remove(rec.live.mesh);
    this.scene.remove(rec.holder);
    if (rec.handle) {
      rec.handle.occupied = false;
      this.renderer.setStaticVehicleVisible(rec.handle, true);
      this.collision?.setObstacleEnabled(rec.handle.id, true);
    }
    if (notify && this.onReturnNotice) {
      this.onReturnNotice(rec.kind === 'car' ? `${rec.name}已自动归位至原车位` : `${rec.name}已自动归位至原停放点`);
    }
  }

  /**
   * 更新选中光环与自动归位计时器：
   * - 单车：玩家远离 >18m 或停放满 25s 自动归位
   * - 汽车：玩家远离 >22m 或停放满 30s 自动归位
   */
  update(dt, playerPos, candidate = null) {
    this._clock += dt;

    if (this.parkedLive.length) {
      const keep = [];
      for (const rec of this.parkedLive) {
        const age = this._clock - rec.parkedAt;
        const dist = playerPos ? Math.hypot(playerPos.x - rec.x, playerPos.y - rec.y) : 999;
        const maxAge = rec.kind === 'car' ? 30 : 25;
        const maxDist = rec.kind === 'car' ? 22 : 18;
        if (age >= maxAge || dist >= maxDist) {
          this._returnRecord(rec, true);
        } else {
          keep.push(rec);
        }
      }
      this.parkedLive = keep;
    }

    if (candidate && !this.activeVehicle) {
      this.selectionRing.visible = true;
      const pulse = 1 + Math.sin(this._clock * 4.5) * 0.06;
      const baseScale = candidate.kind === 'car' ? 2.4 : 1.0;
      const groundZ = Math.max(candidate.z ?? 0, this.elevation?.sample?.(candidate.x, candidate.y, 0) ?? 0);
      this.selectionRing.scale.set(baseScale * pulse, baseScale * pulse, 1);
      this.selectionRing.position.set(candidate.x, candidate.y, groundZ + 0.085);
      this.selectionRing.material.color.setHex(candidate.kind === 'car' ? 0xffbf52 : (candidate.isEbike ? 0x22e6b8 : 0x35d6ff));
    } else {
      this.selectionRing.visible = false;
    }
  }

  /** 强制归位所有临时停放车（测试或切换模式用）。 */
  returnAllParked(notify = false) {
    for (const rec of this.parkedLive) this._returnRecord(rec, notify);
    this.parkedLive.length = 0;
  }

  getStats() {
    return {
      staticBikes: this.registry.originalBikeCount,
      staticCars: this.registry.originalCarCount,
      parkedLiveCount: this.parkedLive.length,
      activeKind: this.activeVehicle?.kind ?? null,
    };
  }
}
