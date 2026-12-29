/**
 * 蜘蛛侠飞丝系统（电影感射丝 + 摆荡牵引物理 + WebAudio 音效 + 蛛网爆闪与气流拖尾动效）
 * - 纯 Three.js 与 WebAudio 程序化合成，零外部资源依赖
 */
import * as THREE from 'three';
import { ensureAudioContext } from '../audio.js';

const UNIT_Z = new THREE.Vector3(0, 0, 1);
const SURFACE_CLEARANCE = 0.22; // 脚底净空要高于普通飞行的 0.14 m 落地阈值
const IMPACT_POOL_SIZE = 8;
const PARTICLE_POOL_SIZE = 40;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function aboveSurface(z, floorZ) {
  return Number.isFinite(floorZ) ? Math.max(z, floorZ + SURFACE_CLEARANCE) : z;
}

export class SpiderWebSystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = '蜘蛛侠飞丝特效';
    scene.add(this.group);

    this.active = null;
    this.audioCtx = null;

    // 发光白银蛛丝主线（动态拉伸 + 朝向锚点）
    this.webCoreGeo = new THREE.CylinderGeometry(0.022, 0.016, 1, 6, 1, true);
    this.webCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    this.webCore = new THREE.Mesh(this.webCoreGeo, this.webCoreMat);
    this.webCore.visible = false;

    this.webGlowGeo = new THREE.CylinderGeometry(0.055, 0.04, 1, 6, 1, true);
    this.webGlowMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.webGlow = new THREE.Mesh(this.webGlowGeo, this.webGlowMat);
    this.webGlow.visible = false;
    this.group.add(this.webCore, this.webGlow);

    // 射丝波纹折线（射出前 0.12s 抖动拉直效果）
    const zigPts = new Float32Array(12 * 3);
    this.zigGeo = new THREE.BufferGeometry();
    this.zigGeo.setAttribute('position', new THREE.BufferAttribute(zigPts, 3));
    this.zigMat = new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.92 });
    this.zigLine = new THREE.Line(this.zigGeo, this.zigMat);
    this.zigLine.visible = false;
    this.group.add(this.zigLine);

    // 锚点蛛网爆闪环定长对象池（零运行期 new/dispose GC 抖动）
    this.impactRingGeo = new THREE.RingGeometry(0.18, 0.36, 18);
    this.impacts = [];
    this._impactPool = [];
    for (let i = 0; i < IMPACT_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf0f9ff,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.impactRingGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this._impactPool.push({ mesh, mat, age: 0, life: 0.42, active: false });
    }

    // 速度风线拖尾粒子定长对象池
    this.particleGeo = new THREE.BoxGeometry(0.08, 0.08, 0.34);
    this.particles = [];
    this._particlePool = [];
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xfca5a5 : 0xe0f2fe,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this._particlePool.push({ mesh, mat, age: 0, life: 0.24, vx: 0, vy: 0, vz: 0, active: false });
    }
    this._spawnAcc = 0;

    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpUp = new THREE.Vector3(0, 1, 0);
    this._tmpQuat = new THREE.Quaternion();
  }

  _ensureAudio() {
    this.audioCtx = ensureAudioContext(this.audioCtx);
    return this.audioCtx;
  }

  /** 经典电影感「Thwip!」射丝音效（带通滤波白噪声 + 高频弹性脉冲）。 */
  playWebShoot() {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. 短促丝线爆裂白噪声
    const bufLen = Math.floor(ctx.sampleRate * 0.14);
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.28));
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3200, now);
    filter.frequency.exponentialRampToValueAtTime(760, now + 0.13);
    filter.Q.value = 1.6;

    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.28, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    noise.connect(filter).connect(ng).connect(ctx.destination);
    noise.start(now);

    // 2. 机械发射弹性音
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1650, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.09);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.16, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(og).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** 凌空飞驰破风呼啸音效。 */
  playWebWhoosh(dist = 30) {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = clamp(0.32 + dist * 0.008, 0.35, 0.85);
    const bufLen = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(360, now);
    filter.frequency.exponentialRampToValueAtTime(1450, now + dur * 0.42);
    filter.frequency.exponentialRampToValueAtTime(420, now + dur);
    filter.Q.value = 1.1;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.13, now + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
  }

  /** 红蓝战衣切换提示音。 */
  playSuitToggle(on) {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(on ? 420 : 660, now);
    osc.frequency.exponentialRampToValueAtTime(on ? 980 : 320, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  isActive() {
    return Boolean(this.active);
  }

  getAnchor() {
    return this.active ? this.active.anchor : null;
  }

  /** 发射蜘蛛丝勾住目标点，返回 true 表示成功触发（P2-25：起点采用脚底海拔 player.z，仅渲染端加手偏移）。 */
  fire(player, targetPoint, targetNormal = null) {
    if (!player || !targetPoint) return false;
    const start = new THREE.Vector3(player.x, player.y, player.z);
    const rawDist = start.distanceTo(targetPoint);
    if (rawDist < 2.2) return false;

    const anchor = targetPoint.clone();
    // 稍微沿命中法线外移 0.9m，让玩家飞到屋顶/外墙表面外侧不穿模
    const landTarget = anchor.clone();
    if (targetNormal) {
      if (targetNormal.z > 0.55) {
        landTarget.z += SURFACE_CLEARANCE;
      } else {
        landTarget.addScaledVector(targetNormal, 1.05);
        landTarget.z += 0.45;
      }
    }

    const totalDist = start.distanceTo(landTarget);
    const speed = clamp(28 + totalDist * 0.25, 32, 85);
    const duration = clamp(totalDist / speed, 0.24, 5.2);
    const sag = Math.min(8.5, totalDist * 0.08) * (Math.abs(landTarget.z - start.z) < totalDist * 0.45 ? 1 : 0.35);

    this.active = {
      start,
      anchor,
      landTarget,
      totalDist,
      duration,
      elapsed: 0,
      sag,
      shootPhase: 0.11,
      waveTime: 0,
    };
    this._spawnAcc = 0;

    this._spawnImpactRing(anchor, targetNormal);
    this.playWebShoot();
    this.playWebWhoosh(totalDist);
    return true;
  }

  cancel() {
    this.active = null;
    this.webCore.visible = false;
    this.webGlow.visible = false;
    this.zigLine.visible = false;
  }

  _spawnImpactRing(pos, normal) {
    let slot = this._impactPool.find(s => !s.active);
    if (!slot) slot = this._impactPool[0];
    slot.active = true;
    slot.age = 0;
    slot.life = 0.42;
    slot.mat.opacity = 0.92;
    slot.mesh.scale.set(1, 1, 1);
    slot.mesh.position.copy(pos);
    if (normal && normal.lengthSq() > 0.01) {
      slot.mesh.lookAt(this._tmpA.copy(pos).add(normal));
      slot.mesh.position.addScaledVector(normal, 0.08);
    }
    slot.mesh.visible = true;
    if (!this.impacts.includes(slot)) this.impacts.push(slot);
  }

  _spawnWindStreak(x, y, z, dir) {
    let slot = this._particlePool.find(s => !s.active);
    if (!slot) slot = this._particlePool[0];
    slot.active = true;
    slot.age = 0;
    slot.life = 0.24;
    slot.mat.color.setHex(Math.random() > 0.35 ? 0xe0f2fe : 0xfca5a5);
    slot.mat.opacity = 0.72;
    slot.mesh.position.set(
      x + (Math.random() - 0.5) * 1.1,
      y + (Math.random() - 0.5) * 1.1,
      z + 0.4 + (Math.random() - 0.5) * 0.9,
    );
    this._tmpDir.copy(dir).normalize();
    slot.mesh.quaternion.setFromUnitVectors(UNIT_Z, this._tmpDir);
    slot.vx = -dir.x * 0.14;
    slot.vy = -dir.y * 0.14;
    slot.vz = -dir.z * 0.14;
    slot.mesh.visible = true;
    if (!this.particles.includes(slot)) this.particles.push(slot);
  }

  /**
   * 推进飞丝牵引物理并更新 3D 蛛丝与爆闪/风线特效。
   * 返回 { active: boolean, arrived: boolean, speed: number, boostFov: number }
   */
  update(dtRaw, player, cameraYaw = 0, sampleFloor = null) {
    const dt = Math.min(0.05, Math.max(0, Number(dtRaw) || 0));

    // 更新锚点爆闪环（池化复用）
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const imp = this.impacts[i];
      imp.age += dt;
      const t = imp.age / imp.life;
      if (t >= 1) {
        imp.active = false;
        imp.mesh.visible = false;
        this.impacts.splice(i, 1);
      } else {
        const s = 1 + t * 4.2;
        imp.mesh.scale.set(s, s, 1);
        imp.mat.opacity = 0.9 * (1 - t);
      }
    }

    // 更新风线拖尾粒子（池化复用）
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        p.active = false;
        p.mesh.visible = false;
        this.particles.splice(i, 1);
      } else {
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mat.opacity = 0.72 * (1 - t);
      }
    }

    const s = this.active;
    if (!s || !player) {
      this.webCore.visible = false;
      this.webGlow.visible = false;
      this.zigLine.visible = false;
      return { active: false, arrived: false, speed: 0, boostFov: 0 };
    }

    s.elapsed += dt;
    s.waveTime += dt;
    const rawT = clamp(s.elapsed / s.duration, 0, 1);
    // 电影感缓入疾飞缓出曲线（easeInOutQuad 变体，中段极速掠过）
    const e = rawT < 0.35
      ? (rawT / 0.35) * (rawT / 0.35) * 0.25
      : 0.25 + (1 - Math.pow(1 - (rawT - 0.35) / 0.65, 2.2)) * 0.75;

    const prevX = player.x;
    const prevY = player.y;
    const prevZ = player.z;

    const nx = s.start.x + (s.landTarget.x - s.start.x) * e;
    const ny = s.start.y + (s.landTarget.y - s.start.y) * e;
    const nz = s.start.z + (s.landTarget.z - s.start.z) * e - Math.sin(rawT * Math.PI) * s.sag;

    let footZ = nz;
    if (sampleFloor) {
      // 高速时分段跟随坡面。用上个安全脚高选层，避免按下垂后的高度误入楼板下方。
      const steps = Math.max(1,
        Math.ceil(Math.hypot(nx - prevX, ny - prevY) / 0.6),
        Math.ceil((prevZ - nz) / 1.5),
      );
      footZ = prevZ;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const floor = sampleFloor(prevX + (nx - prevX) * t, prevY + (ny - prevY) * t, footZ);
        footZ = aboveSurface(prevZ + (nz - prevZ) * t, floor);
      }
      // 贴近低台后，上层踏面可能刚进入采样高度范围，在写回角色位置前再核对一次。
      footZ = aboveSurface(footZ, sampleFloor(nx, ny, footZ));
    }
    player.x = nx;
    player.y = ny;
    player.z = clamp(footZ, -7.5, 130);
    const vx = (player.x - prevX) / Math.max(dt, 1e-4);
    const vy = (player.y - prevY) / Math.max(dt, 1e-4);
    const vz = (player.z - prevZ) / Math.max(dt, 1e-4);
    player.vx = vx;
    player.vy = vy;
    player.vz = vz;
    player.actualSpeed = Math.hypot(vx, vy);
    player.onGround = false;
    player.flying = true;
    if (Math.hypot(vx, vy) > 0.5) {
      player.heading = Math.atan2(vx, vy);
    }

    // 计算角色右手世界坐标作为蛛丝发射点
    const h = player.heading ?? cameraYaw;
    const rightX = Math.cos(h) * 0.28 + Math.sin(h) * 0.36;
    const rightY = -Math.sin(h) * 0.28 + Math.cos(h) * 0.36;
    this._tmpA.set(player.x + rightX, player.y + rightY, player.z + 1.18);

    // 射出瞬间拉伸动画
    const extend = clamp(s.elapsed / s.shootPhase, 0, 1);
    this._tmpB.lerpVectors(this._tmpA, s.anchor, extend);
    const distNow = this._tmpA.distanceTo(this._tmpB);

    if (distNow > 0.2) {
      this._tmpDir.subVectors(this._tmpB, this._tmpA).multiplyScalar(1 / distNow);
      this._tmpQuat.setFromUnitVectors(this._tmpUp, this._tmpDir);

      this.webCore.visible = true;
      this.webGlow.visible = true;
      this.webCore.position.lerpVectors(this._tmpA, this._tmpB, 0.5);
      this.webCore.quaternion.copy(this._tmpQuat);
      this.webCore.scale.set(1, distNow, 1);
      this.webCoreMat.opacity = rawT > 0.85 ? (1 - rawT) / 0.15 : 0.96;

      this.webGlow.position.copy(this.webCore.position);
      this.webGlow.quaternion.copy(this._tmpQuat);
      this.webGlow.scale.set(1, distNow, 1);
      this.webGlowMat.opacity = 0.34 * this.webCoreMat.opacity;

      // 前 0.18s 蛛丝抖动拉直波纹线
      if (s.elapsed < 0.20) {
        this.zigLine.visible = true;
        const posArr = this.zigGeo.attributes.position.array;
        const amp = (1 - s.elapsed / 0.20) * 0.22;
        for (let k = 0; k < 12; k++) {
          const u = k / 11;
          const jitter = Math.sin(u * Math.PI * 5 + s.waveTime * 58) * amp * Math.sin(u * Math.PI);
          posArr[k * 3] = this._tmpA.x + (this._tmpB.x - this._tmpA.x) * u + (-this._tmpDir.y) * jitter;
          posArr[k * 3 + 1] = this._tmpA.y + (this._tmpB.y - this._tmpA.y) * u + (this._tmpDir.x) * jitter;
          posArr[k * 3 + 2] = this._tmpA.z + (this._tmpB.z - this._tmpA.z) * u + jitter * 0.4;
        }
        this.zigGeo.attributes.position.needsUpdate = true;
      } else {
        this.zigLine.visible = false;
      }
    }

    // 速度风线粒子
    this._spawnAcc += dt;
    if (this._spawnAcc > 0.025 && player.actualSpeed > 8) {
      this._spawnAcc = 0;
      this._spawnWindStreak(player.x, player.y, player.z, this._tmpDir.set(vx, vy, vz));
    }

    const boostFov = Math.sin(rawT * Math.PI) * 15;
    if (rawT >= 1) {
      // 松丝并保留一点柔和惯性动量
      player.vx *= 0.28;
      player.vy *= 0.28;
      player.vz = Math.max(0, player.vz * 0.15);
      this.cancel();
      return { active: false, arrived: true, speed: player.actualSpeed, boostFov: 0 };
    }
    return { active: true, arrived: false, speed: player.actualSpeed, boostFov };
  }

  dispose() {
    this.cancel();
    for (const imp of this._impactPool) { this.group.remove(imp.mesh); imp.mat.dispose(); }
    for (const p of this._particlePool) { this.group.remove(p.mesh); p.mat.dispose(); }
    this._impactPool.length = 0;
    this._particlePool.length = 0;
    this.impacts.length = 0;
    this.particles.length = 0;
    this.webCoreGeo.dispose();
    this.webCoreMat.dispose();
    this.webGlowGeo.dispose();
    this.webGlowMat.dispose();
    this.zigGeo.dispose();
    this.zigMat.dispose();
    this.impactRingGeo.dispose();
    this.particleGeo.dispose();
    this.scene.remove(this.group);
    try { this.audioCtx?.close?.(); } catch { /* ignore */ }
  }
}
