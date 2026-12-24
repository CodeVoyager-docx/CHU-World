/**
 * CHU-World v4 相机控制器：
 * - 垂直平滑滤波（彻底消除上下图书馆/室内楼梯的镜头抖动）
 * - 三段式抛物线高空传送运镜（startTeleportFlight / updateTeleportFlight）
 * - 碰撞微震反馈（addBump）
 * - three-mesh-bvh 第三人称相机防穿墙平滑弹簧臂（缩近快、回弹柔）
 */
import * as THREE from 'three';

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}
function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}
function dampAngle(current, target, lambda, dt) {
  let d = (target - current + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  d -= Math.PI;
  return current + d * (1 - Math.exp(-lambda * dt));
}
function smooth01(t) {
  const v = clamp(t, 0, 1);
  return v * v * (3 - 2 * v);
}
function easeInOutCubic(t) {
  const v = clamp(t, 0, 1);
  return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
}
function forwardVector(yaw, pitch, out = new THREE.Vector3()) {
  const cp = Math.cos(pitch);
  return out.set(Math.sin(yaw) * cp, Math.cos(yaw) * cp, Math.sin(pitch));
}

export class CameraController {
  constructor(camera, { elevation = null, bvhCollider = null } = {}) {
    this.camera = camera;
    camera.up.set(0, 0, 1);
    this.elevation = elevation;
    this.bvhCollider = bvhCollider;
    this.mode = 'roam'; // 'roam' | 'indoor-roam'
    this.viewMode = 'third';
    this.yaw = 0;
    this.pitch = -0.14;
    this.zoomGoal = 6.2;
    this.zoomCurrent = 6.2;
    this.firstBlend = 0;
    this.firstTarget = 0;
    this.firstFovGoal = 68;
    this.sensitivity = 1;
    this.dragging = false;
    this.autoCooldown = 0;
    this.elapsed = 0;

    // 垂向平滑与碰撞微震
    this._smoothTargetZ = null;
    this._smoothSpringDist = 6.2;
    this._bumpTimer = 0;
    this._bumpStrength = 0;
    // 室内自适应最舒适视角：'spacious' 宽敞斜俯视 / 'semi-top' 紧凑斜俯视 / 'first' 窄房间第一人称
    this.indoorViewPreset = 'semi-top'; // 'spacious' | 'semi-top' | 'first'
    this.indoorUserLocked = false;
    this.effectiveFirstBlend = 0;
    this._autoPinchBlend = 0;
    this._indoorCeilingCap = 2.30;

    // 抛物线传送飞行状态
    this._flight = null;

    this._fwd = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._firstEye = new THREE.Vector3();
    this._thirdEye = new THREE.Vector3();
    this._look = new THREE.Vector3();
  }

  setBvhCollider(bvhCollider) {
    this.bvhCollider = bvhCollider ?? null;
  }

  groundAt(x, y, refZ = 0) {
    if (typeof this.elevation === 'function') return this.elevation(x, y, refZ);
    return this.elevation?.sample?.(x, y, refZ) ?? 0;
  }

  setSensitivity(value) {
    this.sensitivity = clamp(Number(value) || 1, 0.35, 2.0);
  }

  addBump(strength = 0.4) {
    const s = clamp(Number(strength) || 0, 0, 1);
    if (s < 0.08) return;
    this._bumpStrength = Math.max(this._bumpStrength, s);
    this._bumpTimer = 0.16;
  }

  /** 启动三段式抛物线丝滑传送运镜。 */
  startTeleportFlight({ from, to, targetYaw = this.yaw, duration = 1.05 } = {}) {
    const dist = Math.hypot((to.x ?? 0) - (from.x ?? 0), (to.y ?? 0) - (from.y ?? 0));
    const dur = Math.max(0.45, Math.min(1.4, duration));
    const arcHeight = clamp(dist * 0.20, 18, 110);
    this._flight = {
      from: { x: from.x ?? 0, y: from.y ?? 0, z: from.z ?? 0 },
      to: { x: to.x ?? 0, y: to.y ?? 0, z: to.z ?? 0 },
      startCam: this.camera.position.clone(),
      startYaw: this.yaw,
      targetYaw,
      arcHeight,
      duration: dur,
      elapsed: 0,
    };
    this._smoothTargetZ = null;
  }

  cancelTeleportFlight() {
    this._flight = null;
  }

  isTeleporting() {
    return Boolean(this._flight);
  }

  updateTeleportFlight(dtRaw) {
    const f = this._flight;
    if (!f) return { done: true, progress: 1 };
    const dt = Math.min(0.05, Math.max(0, Number(dtRaw) || 0));
    f.elapsed += dt;
    const t = clamp(f.elapsed / f.duration, 0, 1);
    const e = easeInOutCubic(t);

    const endYaw = f.targetYaw;
    const endPitch = -0.14;
    const endZoom = Math.max(4.8, this.zoomGoal);
    forwardVector(endYaw, endPitch, this._fwd);
    const endTarget = this._look.set(f.to.x, f.to.y, f.to.z + 1.42);
    const endCam = this._thirdEye.copy(endTarget).addScaledVector(this._fwd, -endZoom);

    // 抛物线高空弧线：起飞 -> 俯瞰校园 -> 俯冲落地
    const lift = Math.sin(t * Math.PI) * f.arcHeight;
    const cx = f.startCam.x + (endCam.x - f.startCam.x) * e;
    const cy = f.startCam.y + (endCam.y - f.startCam.y) * e;
    const cz = f.startCam.z + (endCam.z - f.startCam.z) * e + lift;
    this.camera.position.set(cx, cy, cz);

    const tx = f.from.x + (f.to.x - f.from.x) * e;
    const ty = f.from.y + (f.to.y - f.from.y) * e;
    const tz = f.from.z + (f.to.z - f.from.z) * e + 1.42 + lift * 0.14;
    this._target.set(tx, ty, tz);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(this._target);

    // 动态微增 FOV 强化跃迁速度感
    const boostFov = 53 + Math.sin(t * Math.PI) * 14;
    if (Math.abs(this.camera.fov - boostFov) > 0.05) {
      this.camera.fov = boostFov;
      this.camera.updateProjectionMatrix();
    }

    if (t >= 1) {
      this.yaw = endYaw;
      this.pitch = endPitch;
      this.zoomCurrent = endZoom;
      this._smoothTargetZ = f.to.z + 1.42;
      this._smoothSpringDist = endZoom;
      this._flight = null;
      return { done: true, progress: 1 };
    }
    return { done: false, progress: t };
  }

  setRoamPose({ yaw = this.yaw, pitch = this.pitch, zoom = this.zoomGoal } = {}) {
    this.yaw = yaw;
    this.pitch = clamp(pitch, -1.2, 0.72);
    this.zoomGoal = clamp(zoom, 2.4, 22);
    this.zoomCurrent = this.zoomGoal;
    this._smoothSpringDist = this.zoomGoal;
    this._smoothTargetZ = null;
    this.firstTarget = 0;
    this.firstBlend = 0;
    this.viewMode = 'third';
    this.mode = 'roam';
    this.autoCooldown = 0;
    this._flight = null;
  }

  setMode(mode, { comfortStyle = null } = {}) {
    this.mode = mode === 'indoor-roam' ? 'indoor-roam' : 'roam';
    this._smoothTargetZ = null;
    this._autoPinchBlend = 0;
    if (this.mode === 'indoor-roam') {
      const style = this.indoorUserLocked ? this.indoorViewPreset : (comfortStyle ?? this.indoorViewPreset ?? 'semi-top');
      this.applyIndoorStyle(style);
    }
  }

  applyIndoorStyle(style) {
    this.indoorViewPreset = style === 'first' ? 'first' : (style === 'spacious' ? 'spacious' : 'semi-top');
    if (this.indoorViewPreset === 'first') {
      this._indoorCeilingCap = 2.30;
      this.setViewMode('first');
    } else if (this.indoorViewPreset === 'spacious') {
      this._indoorCeilingCap = 2.85;
      this.setViewMode('third');
      this.pitch = -0.32;
      this.zoomGoal = 3.35;
      this.zoomCurrent = 3.35;
      this._smoothSpringDist = 3.35;
    } else {
      this._indoorCeilingCap = 2.30;
      this.setViewMode('third');
      this.pitch = -0.38;
      this.zoomGoal = 2.65;
      this.zoomCurrent = 2.65;
      this._smoothSpringDist = 2.65;
    }
    return this.indoorViewPreset;
  }

  setIndoorViewPreset(preset) {
    this.indoorUserLocked = true;
    return this.applyIndoorStyle(preset);
  }

  setViewMode(view) {
    this.viewMode = view === 'first' ? 'first' : 'third';
    this.firstTarget = this.viewMode === 'first' ? 1 : 0;
    if (this.viewMode === 'third') {
      this.zoomGoal = Math.max(2.4, this.zoomGoal);
    } else {
      this.firstFovGoal = 68;
    }
    return this.viewMode;
  }

  toggleFirstPerson() {
    return this.setViewMode(this.viewMode === 'first' ? 'third' : 'first');
  }

  beginDrag() {
    this.dragging = true;
  }

  endDrag() {
    this.dragging = false;
    this.autoCooldown = 1.15;
  }

  rotateBy(dx, dy) {
    const s = this.sensitivity;
    this.yaw += dx * 0.0024 * s;
    this.pitch = clamp(this.pitch - dy * 0.0020 * s, -1.2, 0.72);
    this.autoCooldown = 1.15;
  }

  rotateKeys(dt, turn = 0, lookY = 0) {
    if (!turn && !lookY) return;
    this.yaw += turn * 1.55 * dt;
    this.pitch = clamp(this.pitch + lookY * 1.05 * dt, -1.2, 0.72);
    this.autoCooldown = Math.max(this.autoCooldown, 0.28);
  }

  handleWheel(deltaY) {
    const dy = clamp(Number(deltaY) || 0, -600, 600);
    if (this.viewMode === 'first') {
      this.firstFovGoal = clamp(this.firstFovGoal + dy * 0.018, 54, 80);
      return this.firstFovGoal;
    }
    const maxZoom = this.mode === 'indoor-roam' ? 6.0 : 22;
    const raw = clamp(this.zoomGoal * Math.exp(dy * 0.0011), 1.2, maxZoom);
    if (raw < 1.85) {
      this.zoomGoal = 2.4;
      this.zoomCurrent = Math.max(2.4, Math.min(this.zoomCurrent, 3.0));
      this.setViewMode('first');
      return this.zoomGoal;
    }
    this.zoomGoal = raw;
    return this.zoomGoal;
  }

  update(dtRaw, ctx = {}) {
    if (this._flight) return this.camera;

    const dt = Math.min(0.05, Math.max(0, Number(dtRaw) || 0));
    this.elapsed += dt;
    this.autoCooldown = Math.max(0, this.autoCooldown - dt);
    this.firstBlend = damp(this.firstBlend, this.firstTarget, 9, dt);
    if (Math.abs(this.firstBlend - this.firstTarget) < 0.002) this.firstBlend = this.firstTarget;

    if (this._bumpTimer > 0) {
      this._bumpTimer = Math.max(0, this._bumpTimer - dt);
      if (this._bumpTimer === 0) this._bumpStrength = 0;
    }

    const pos = ctx.playerPos ?? { x: 0, y: 0, z: 0 };
    const vehicle = ctx.vehicle ?? null;
    const speed = Math.max(0, Number(ctx.speed) || 0);
    const input = ctx.input;

    if (input && (input.turn || input.lookY)) {
      this.rotateKeys(dt, input.turn || 0, input.lookY || 0);
    }
    if (vehicle && this.autoCooldown <= 0 && !this.dragging && Number.isFinite(ctx.vehicleHeading)) {
      const followRate = vehicle === 'shuttle' ? 1.6 : (this.viewMode === 'first' ? 3.5 : 2.35);
      this.yaw = dampAngle(this.yaw, ctx.vehicleHeading, followRate, dt);
    }

    const spiderLift = (ctx.spiderFlight && this.viewMode !== 'first')
      ? Math.min(1.18, Math.max(0.55, this.zoomCurrent * 0.19))
      : 0;
    const focusHeight = (vehicle === 'shuttle' ? 2.0 : vehicle === 'car' ? 1.48 : vehicle === 'bike' ? 1.32 : 1.42) + spiderLift;
    const desiredTargetZ = pos.z + focusHeight;
    if (this._smoothTargetZ === null || Math.abs(desiredTargetZ - this._smoothTargetZ) > 3.0) {
      this._smoothTargetZ = desiredTargetZ;
    } else {
      // 垂直阻尼平滑：彻底消除图书馆门前与室内楼梯爬升时的微小抖动
      const zRate = pos.onGround === false ? 22 : 15;
      this._smoothTargetZ = damp(this._smoothTargetZ, desiredTargetZ, zRate, dt);
    }
    this._target.set(pos.x, pos.y, this._smoothTargetZ);

    const baseOffset = vehicle === 'shuttle' ? 6.2 : vehicle === 'car' ? 3.4 : vehicle === 'bike' ? 0.65 : 0;
    const speedBoost = vehicle ? Math.min(2.2, speed * 0.1) : Math.min(0.6, speed * 0.05);
    const maxZoom = this.mode === 'indoor-roam' ? 6.0 : 24;
    const effectiveGoal = clamp(this.zoomGoal + baseOffset + speedBoost, 2.4, maxZoom);
    this.zoomCurrent = damp(this.zoomCurrent, effectiveGoal, 7.2, dt);
    if (Math.abs(this.zoomCurrent - effectiveGoal) < 0.001) this.zoomCurrent = effectiveGoal;

    forwardVector(this.yaw, this.pitch, this._fwd);
    let desiredDist = this.zoomCurrent;

    // 室内外统一启用 three-mesh-bvh 防穿墙弹簧臂（彻底消除教室转视角被隔墙/斜底板遮挡！）
    if ((this.bvhCollider?.ready || this.bvhCollider?.indoorReady) && vehicle !== 'shuttle') {
      this._thirdEye.copy(this._target).addScaledVector(this._fwd, -this.zoomCurrent);
      const isIn = this.mode === 'indoor-roam';
      const safeDist = this.bvhCollider.raycastCamera(
        this._target, this._thirdEye,
        isIn ? 0.65 : 1.35,
        isIn ? 0.28 : 0.44,
        { indoor: isIn },
      );
      desiredDist = safeDist;
    }
    const springRate = desiredDist < this._smoothSpringDist ? 24 : 8.5;
    this._smoothSpringDist = damp(this._smoothSpringDist, desiredDist, springRate, dt);
    this._thirdEye.copy(this._target).addScaledVector(this._fwd, -this._smoothSpringDist);

    // 室内斜俯视天花板安全软上限（严格低于天花板，消除穿楼板遮挡）
    const ceilCap = this._indoorCeilingCap ?? 2.30;
    if (this.mode === 'indoor-roam' && this._thirdEye.z > pos.z + ceilCap) {
      this._thirdEye.z = pos.z + ceilCap;
    }

    const groundUnderCamera = this.mode === 'indoor-roam' ? pos.z : this.groundAt(this._thirdEye.x, this._thirdEye.y, pos.z);
    if (this._thirdEye.z < groundUnderCamera + 0.35) this._thirdEye.z = groundUnderCamera + 0.35;

    // 极窄房间自动防糊脸（Smart Pinch-to-FirstPerson）：飞行模式下绝不自动切换第一/第三人称！
    const wantsPinch = !ctx.flying && this.mode === 'indoor-roam' && this.viewMode !== 'first' && this._smoothSpringDist < 1.22;
    this._autoPinchBlend = damp(this._autoPinchBlend, wantsPinch ? 1 : 0, 12, dt);
    if (Math.abs(this._autoPinchBlend - (wantsPinch ? 1 : 0)) < 0.005) this._autoPinchBlend = wantsPinch ? 1 : 0;

    const eyeH = vehicle === 'shuttle' ? 2.15 : vehicle === 'car' ? 1.38 : vehicle === 'bike' ? 1.38 : 1.56;
    const smoothEyeZ = this._smoothTargetZ - focusHeight + eyeH;
    this._firstEye.set(pos.x, pos.y, smoothEyeZ);

    const effective = Math.max(this.firstBlend, this._autoPinchBlend);
    this.effectiveFirstBlend = effective;
    const blend = smooth01(effective);
    this.camera.position.lerpVectors(this._thirdEye, this._firstEye, blend);

    // 碰撞微震（极短 0.16s 指数衰减）
    if (this._bumpTimer > 0 && this._bumpStrength > 0) {
      const amp = (this._bumpTimer / 0.16) * this._bumpStrength * 0.085;
      this.camera.position.x += Math.sin(this.elapsed * 95) * amp;
      this.camera.position.y += Math.cos(this.elapsed * 82) * amp;
      this.camera.position.z += Math.sin(this.elapsed * 110) * amp * 0.45;
    }

    const farLook = this._look.copy(this._firstEye).addScaledVector(this._fwd, 12);
    this._target.lerp(farLook, blend);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(this._target);

    const speedFactor = clamp(speed / 15.0, 0, 1);
    const thirdFov = 53 + (vehicle ? speedFactor * 8.0 : speedFactor * 3.0);
    const firstFov = this.firstFovGoal + (vehicle ? speedFactor * 6.0 : 0);
    const nextFov = thirdFov + (firstFov - thirdFov) * blend;
    if (Math.abs(this.camera.fov - nextFov) > 0.015) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    return this.camera;
  }

  returnToRoam({ preserveView = false } = {}) {
    this.mode = 'roam';
    this.indoorUserLocked = false;
    this._smoothTargetZ = null;
    this._autoPinchBlend = 0;
    if (!preserveView) {
      this.setViewMode('third');
      this.pitch = -0.14;
      this.zoomGoal = 6.2;
    }
    this.effectiveFirstBlend = this.firstBlend;
  }

  getState() {
    return {
      mode: this.mode,
      viewMode: this.viewMode,
      yaw: this.yaw,
      pitch: this.pitch,
      zoom: this.zoomCurrent,
      zoomGoal: this.zoomGoal,
      firstBlend: this.firstBlend,
      teleporting: Boolean(this._flight),
    };
  }
}
