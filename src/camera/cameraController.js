/**
 * CHU-World v4 相机控制器：
 * - 垂直平滑滤波（彻底消除上下图书馆/室内楼梯的镜头抖动）
 * - 三段式抛物线高空传送运镜（startTeleportFlight / updateTeleportFlight）
 * - 碰撞微震反馈（addBump）
 * - three-mesh-bvh 第三人称相机防穿墙平滑弹簧臂（缩近快、回弹柔）
 */
import * as THREE from 'three';

export const CAMERA_LOOK = Object.freeze({
  MIN_SENSITIVITY: 0.25,
  MAX_SENSITIVITY: 1.8,
  YAW_SENSITIVITY: 0.00272,   // Round 5 (R5-EX3): 0.8× of previous 0.0034
  PITCH_SENSITIVITY: 0.00208, // Round 5 (R5-EX3): 0.8× of previous 0.0026
  PITCH_MIN: -1.2,
  PITCH_MAX: 0.82,
});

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
    this.cabin = false;
    this.resetCabinLook();
    this.cancelRampStuntCam();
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
    this._smoothEyeH = 1.56;
    this._smoothFocusH = 1.42;
    this._lastVehicle = null;
    this._bumpTimer = 0;
    this._bumpStrength = 0;
    // 室内自适应最舒适视角：'spacious' 宽敞斜俯视 / 'semi-top' 紧凑斜俯视 / 'first' 窄房间第一人称
    this.indoorViewPreset = 'semi-top'; // 'spacious' | 'semi-top' | 'first'
    this.indoorUserLocked = false;
    this.effectiveFirstBlend = 0;
    this._autoPinchBlend = 0;
    this._indoorCeilingCap = 2.30;
    this._sleepingActive = false;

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
    this.sensitivity = clamp(Number(value) || 1, CAMERA_LOOK.MIN_SENSITIVITY, CAMERA_LOOK.MAX_SENSITIVITY);
  }

  addBump(strength = 0.4) {
    const s = clamp(Number(strength) || 0, 0, 1);
    if (s < 0.08) return;
    this._bumpStrength = Math.max(this._bumpStrength, s);
    this._bumpTimer = 0.16;
  }

  /** 启动三段式抛物线丝滑传送运镜（P3-12：第一人称下对齐第一人称落地眼位与 FOV，杜绝次帧闪跳）。 */
  startTeleportFlight({ from, to, targetYaw = this.yaw, duration = 1.05 } = {}) {
    const dist = Math.hypot((to.x ?? 0) - (from.x ?? 0), (to.y ?? 0) - (from.y ?? 0));
    const dur = Math.max(0.45, Math.min(1.4, duration));
    const arcHeight = clamp(dist * 0.20, 18, 110);
    const preserveFirst = this.viewMode === 'first' || this.firstTarget > 0.5;
    this._flight = {
      from: { x: from.x ?? 0, y: from.y ?? 0, z: from.z ?? 0 },
      to: { x: to.x ?? 0, y: to.y ?? 0, z: to.z ?? 0 },
      startCam: this.camera.position.clone(),
      startYaw: this.yaw,
      targetYaw,
      arcHeight,
      duration: dur,
      elapsed: 0,
      preserveFirst,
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
    const endPitch = f.preserveFirst ? clamp(this.pitch, -0.35, 0.25) : -0.14;
    const endZoom = Math.max(4.8, this.zoomGoal);
    forwardVector(endYaw, endPitch, this._fwd);
    const endTarget = f.preserveFirst
      ? this._look.set(f.to.x, f.to.y, f.to.z + 1.56).addScaledVector(this._fwd, 12)
      : this._look.set(f.to.x, f.to.y, f.to.z + 1.42);
    const endCam = f.preserveFirst
      ? this._firstEye.set(f.to.x, f.to.y, f.to.z + 1.56)
      : this._thirdEye.copy(endTarget).addScaledVector(this._fwd, -endZoom);

    // 抛物线高空弧线：起飞 -> 俯瞰校园 -> 俯冲落地
    const lift = Math.sin(t * Math.PI) * f.arcHeight;
    const cx = f.startCam.x + (endCam.x - f.startCam.x) * e;
    const cy = f.startCam.y + (endCam.y - f.startCam.y) * e;
    const cz = f.startCam.z + (endCam.z - f.startCam.z) * e + lift;
    this.camera.position.set(cx, cy, cz);

    const baseEndLookX = f.preserveFirst ? endTarget.x : f.to.x;
    const baseEndLookY = f.preserveFirst ? endTarget.y : f.to.y;
    const baseEndLookZ = f.preserveFirst ? endTarget.z : (f.to.z + 1.42);
    const tx = f.from.x + (baseEndLookX - f.from.x) * e;
    const ty = f.from.y + (baseEndLookY - f.from.y) * e;
    const tz = (f.from.z + 1.42) + (baseEndLookZ - (f.from.z + 1.42)) * e + lift * 0.14;
    this._target.set(tx, ty, tz);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(this._target);

    // 动态微增 FOV 强化跃迁速度感；终点无缝衔接当前人称目标 FOV
    const endBaseFov = f.preserveFirst ? this.firstFovGoal : 53;
    const boostFov = endBaseFov + Math.sin(t * Math.PI) * 12;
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
      if (f.preserveFirst) {
        this.viewMode = 'first';
        this.firstTarget = 1;
        this.firstBlend = 1;
        this.effectiveFirstBlend = 1;
      }
      this._flight = null;
      return { done: true, progress: 1 };
    }
    return { done: false, progress: t };
  }

  setRoamPose({ yaw = this.yaw, pitch = this.pitch, zoom = this.zoomGoal } = {}) {
    this.yaw = yaw;
    this.pitch = clamp(pitch, CAMERA_LOOK.PITCH_MIN, CAMERA_LOOK.PITCH_MAX);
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

  resetCabinLook() {
    this.cabinDragging = false;
    this.lookYaw = this.lookPitch = 0;
  }

  dragCabin(dx, dy) {
    if (!this.cabinDragging) return;
    const limit = Math.PI * 0.75;
    this.lookYaw = clamp(this.lookYaw + dx * CAMERA_LOOK.YAW_SENSITIVITY * this.sensitivity, -limit, limit);
    this.lookPitch = clamp(this.lookPitch - dy * CAMERA_LOOK.PITCH_SENSITIVITY * this.sensitivity, -0.45, 0.42);
  }

  cancelRampStuntCam() {
    this.stuntBlend = this.stuntTime = 0;
  }

  beginDrag() {
    this.dragging = true;
  }

  endDrag() {
    this.dragging = false;
    this.autoCooldown = 1.15;
  }

  rotateBy(dx, dy) {
    if (this.cabin) return this.dragCabin(dx, dy);
    const s = this.sensitivity;
    this.yaw += dx * CAMERA_LOOK.YAW_SENSITIVITY * s;
    this.pitch = clamp(this.pitch - dy * CAMERA_LOOK.PITCH_SENSITIVITY * s, CAMERA_LOOK.PITCH_MIN, CAMERA_LOOK.PITCH_MAX);
    this.autoCooldown = 1.15;
  }

  /**
   * 锁定时采用线性相对位移。只有未锁定时才传入指针坐标，用于近边补偿。
   */
  rotateFreeLook(dx, dy, { prevX = null, prevY = null, viewportWidth = 0, viewportHeight = 0 } = {}) {
    if (this.cabin) return this.dragCabin(dx, dy);
    const s = this.sensitivity;
    const baseYaw = CAMERA_LOOK.YAW_SENSITIVITY * s;
    const basePitch = CAMERA_LOOK.PITCH_SENSITIVITY * s;

    if (dx !== 0) {
      let yawGain = baseYaw;
      if (viewportWidth > 0 && Number.isFinite(prevX)) {
        const roomX = dx > 0 ? Math.max(0, viewportWidth - prevX) : Math.max(0, prevX);
        const edgeZone = Math.max(180, viewportWidth * 0.25);
        if (roomX < edgeZone) {
          // 仅在靠近目标边缘的 25% 区域内做平滑二次补偿（上限 1.8×），主画面保持完全线性、稳重不发飘
          const t = 1 - roomX / edgeZone;
          yawGain = baseYaw * (1 + 0.8 * t * t);
        }
      }
      this.yaw += dx * yawGain;
    }

    if (dy !== 0) {
      let pitchGain = basePitch;
      if (viewportHeight > 0 && Number.isFinite(prevY)) {
        if (dy > 0) {
          const roomDown = Math.max(16, viewportHeight - prevY - 16);
          const pitchRoom = Math.max(0, this.pitch - CAMERA_LOOK.PITCH_MIN);
          pitchGain = Math.max(basePitch, Math.min(basePitch * 3.8, pitchRoom / roomDown));
        } else {
          const roomUp = Math.max(16, prevY - 16);
          const pitchRoom = Math.max(0, CAMERA_LOOK.PITCH_MAX - this.pitch);
          pitchGain = Math.max(basePitch, Math.min(basePitch * 3.8, pitchRoom / roomUp));
        }
      }
      this.pitch = clamp(this.pitch - dy * pitchGain, CAMERA_LOOK.PITCH_MIN, CAMERA_LOOK.PITCH_MAX);
    }

    if (dx !== 0 || dy !== 0) this.autoCooldown = 1.15;
  }

  rotateKeys(dt, turn = 0, lookY = 0) {
    if (this.cabin || (!turn && !lookY)) return;
    this.yaw += turn * 1.55 * dt;
    this.pitch = clamp(this.pitch + lookY * 1.05 * dt, CAMERA_LOOK.PITCH_MIN, CAMERA_LOOK.PITCH_MAX);
    this.autoCooldown = Math.max(this.autoCooldown, 0.28);
  }

  /** Round 7/8 Bugfix (#1)：进入宿舍床铺熟睡时瞬时对齐过道正侧面平视相机位，零穿墙过渡帧。 */
  snapSleepPose({ yaw = this.yaw, pitch = -0.05, zoom = 1.70, focus = null } = {}) {
    this._sleepingActive = true;
    this.viewMode = 'third';
    this.firstTarget = 0;
    this.firstBlend = 0;
    this._autoPinchBlend = 0;
    this.effectiveFirstBlend = 0;
    this.yaw = yaw;
    this.pitch = clamp(pitch, CAMERA_LOOK.PITCH_MIN, CAMERA_LOOK.PITCH_MAX);
    this.zoomGoal = clamp(zoom, 1.35, 2.02);
    this.zoomCurrent = this.zoomGoal;
    this._smoothSpringDist = this.zoomGoal;
    if (focus && Number.isFinite(focus.z)) this._smoothTargetZ = focus.z;
    this.autoCooldown = 1.5;
  }

  handleWheel(deltaY) {
    const dy = clamp(Number(deltaY) || 0, -600, 600);
    if (this._sleepingActive) {
      // Round 7/8 Bugfix (#1)：宿舍床上熟睡第三人称观赏态严禁滚轮误切第一人称，安全锁死在过道区间 [1.35, 2.02]
      this.zoomGoal = clamp(this.zoomGoal * Math.exp(dy * 0.0011), 1.35, 2.02);
      return this.zoomGoal;
    }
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
      // P2-20：室内滚轮拉近切入第一人称时同步锁定 indoorViewPreset 与 indoorUserLocked
      if (this.mode === 'indoor-roam') {
        this.indoorViewPreset = 'first';
        this.indoorUserLocked = true;
      }
      return this.zoomGoal;
    }
    this.zoomGoal = raw;
    return this.zoomGoal;
  }

  update(dtRaw, ctx = {}) {
    if (this._flight) return this.camera;

    const dt = Math.min(0.05, Math.max(0, Number(dtRaw) || 0));
    this._sleepingActive = Boolean(ctx.sleeping);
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

    const cabin = this.viewMode === 'first' && (vehicle === 'car' || Boolean(ctx.drivingShuttle));
    const tilt = clamp(ctx.vehiclePitch ?? 0, -0.48, 0.42);
    if (this.cabin !== cabin) {
      this.cabin = cabin;
      this.resetCabinLook();
      if (!cabin && this.viewMode === 'third') this.pitch = -0.14;
    }
    if (input && (input.turn || input.lookY)) {
      this.rotateKeys(dt, input.turn || 0, input.lookY || 0);
    }
    if (cabin) {
      if (!this.cabinDragging) {
        this.lookYaw = damp(this.lookYaw, 0, 10, dt);
        this.lookPitch = damp(this.lookPitch, 0, 10, dt);
      }
      this.yaw = ctx.vehicleHeading + this.lookYaw;
      this.pitch = tilt - 0.04 + this.lookPitch;
    } else if (vehicle && this.autoCooldown <= 0 && !this.dragging && Number.isFinite(ctx.vehicleHeading)) {
      const followRate = vehicle === 'shuttle' ? 1.6 : (this.viewMode === 'first' ? 3.5 : 2.35);
      this.yaw = dampAngle(this.yaw, ctx.vehicleHeading, followRate, dt);
    }

    const spiderLift = (ctx.spiderFlight && this.viewMode !== 'first')
      ? Math.min(1.18, Math.max(0.55, this.zoomCurrent * 0.19))
      : 0;
    const stance = (!vehicle && !ctx.flying && !ctx.seated)
      ? (ctx.stance === 'prone' ? 'prone' : ctx.stance === 'crouch' ? 'crouch' : 'stand')
      : 'stand';
    const targetWalkFocusH = stance === 'prone' ? 0.48 : stance === 'crouch' ? 0.96 : 1.42;
    const targetWalkEyeH = stance === 'prone' ? 0.42 : stance === 'crouch' ? 1.05 : 1.56;
    this._smoothFocusH = damp(this._smoothFocusH, targetWalkFocusH, 12, dt);
    this._smoothEyeH = damp(this._smoothEyeH, targetWalkEyeH, 12, dt);

    const sleepFocus = ctx.sleeping && ctx.sleepFocus ? ctx.sleepFocus : null;
    const focusHeight = (vehicle === 'shuttle' ? 2.0 : vehicle === 'car' ? 1.48 : vehicle === 'bike' ? 1.32 : ctx.sleeping ? 0.32 : ctx.seated ? 1.08 : this._smoothFocusH) + spiderLift;
    const desiredTargetZ = sleepFocus && Number.isFinite(sleepFocus.z) ? sleepFocus.z : (pos.z + focusHeight);
    if (this._lastVehicle !== vehicle) {
      this._lastVehicle = vehicle;
      this._smoothTargetZ = desiredTargetZ;
    } else if (this._smoothTargetZ === null || Math.abs(desiredTargetZ - this._smoothTargetZ) > 3.0) {
      this._smoothTargetZ = desiredTargetZ;
    } else {
      // 垂直阻尼平滑：彻底消除图书馆门前与室内楼梯爬升时的微小抖动
      const zRate = pos.onGround === false ? 22 : 15;
      this._smoothTargetZ = damp(this._smoothTargetZ, desiredTargetZ, zRate, dt);
    }
    this._target.set(
      sleepFocus && Number.isFinite(sleepFocus.x) ? sleepFocus.x : pos.x,
      sleepFocus && Number.isFinite(sleepFocus.y) ? sleepFocus.y : pos.y,
      this._smoothTargetZ,
    );

    const baseOffset = vehicle === 'shuttle' ? 6.2 : vehicle === 'car' ? 3.4 : vehicle === 'bike' ? 0.65 : 0;
    const speedBoost = vehicle ? Math.min(2.2, speed * 0.1) : Math.min(0.6, speed * 0.05);
    const maxZoom = ctx.sleeping ? 2.02 : (this.mode === 'indoor-roam' ? 6.0 : 24);
    const minZoom = ctx.sleeping ? 1.35 : 2.4;
    const effectiveGoal = clamp(this.zoomGoal + baseOffset + speedBoost, minZoom, maxZoom);
    this.zoomCurrent = damp(this.zoomCurrent, effectiveGoal, 7.2, dt);
    if (Math.abs(this.zoomCurrent - effectiveGoal) < 0.001) this.zoomCurrent = effectiveGoal;

    if (!vehicle || this.viewMode === 'first') this.cancelRampStuntCam();
    this.stuntTime = ctx.stuntAirborne ? Math.max(0, this.stuntTime - dt) : 0;
    this.stuntBlend = damp(this.stuntBlend, this.stuntTime > 0 ? 1 : 0, this.stuntTime > 0 ? 8 : 5, dt);
    // 绕车转动而非直线穿过车身，落地后平滑回到原视角。
    const arc = (ctx.vehicleHeading ?? this.yaw) + Math.PI * 1.24 - this.yaw;
    const yaw = this.yaw + Math.atan2(Math.sin(arc), Math.cos(arc)) * this.stuntBlend;
    forwardVector(yaw, this.pitch + (0.07 - this.pitch) * this.stuntBlend, this._fwd);
    let desiredDist = this.zoomCurrent;

    // 室内外统一启用 three-mesh-bvh 防穿墙弹簧臂（上铺熟睡跳过自身床栏 0.72m，避免被护栏顶进脸）
    if ((this.bvhCollider?.ready || this.bvhCollider?.indoorReady) && vehicle !== 'shuttle') {
      this._thirdEye.copy(this._target).addScaledVector(this._fwd, -this.zoomCurrent);
      const isIn = this.mode === 'indoor-roam';
      const safeDist = this.bvhCollider.raycastCamera(
        this._target, this._thirdEye,
        ctx.sleeping ? 1.25 : (isIn ? 0.65 : 1.35),
        ctx.sleeping ? 0.16 : (isIn ? 0.28 : 0.44),
        { indoor: isIn, minHitDist: ctx.sleeping ? 0.72 : 0.12 },
      );
      desiredDist = safeDist;
    }
    const springRate = desiredDist < this._smoothSpringDist ? 24 : 8.5;
    this._smoothSpringDist = damp(this._smoothSpringDist, desiredDist, springRate, dt);
    this._thirdEye.copy(this._target).addScaledVector(this._fwd, -this._smoothSpringDist);

    // 室内斜俯视天花板安全软上限（上铺熟睡控制在床垫上方 0.75m 以内，远离 2.95m 天花板）
    const ceilCap = ctx.sleeping ? 0.75 : (this._indoorCeilingCap ?? 2.30);
    if (this.mode === 'indoor-roam' && this._thirdEye.z > pos.z + ceilCap) {
      this._thirdEye.z = pos.z + ceilCap;
    }

    const groundUnderCamera = this.mode === 'indoor-roam' ? (ctx.sleeping ? pos.z - 0.6 : pos.z) : this.groundAt(this._thirdEye.x, this._thirdEye.y, pos.z);
    if (this._thirdEye.z < groundUnderCamera + 0.35) this._thirdEye.z = groundUnderCamera + 0.35;

    // 极窄房间自动防糊脸（Smart Pinch-to-FirstPerson）：飞行模式或熟睡第三人称观赏模式绝不自动切第一人称！
    const wantsPinch = !ctx.flying && !ctx.sleeping && this.mode === 'indoor-roam' && this.viewMode !== 'first' && this._smoothSpringDist < 1.22;
    this._autoPinchBlend = damp(this._autoPinchBlend, wantsPinch ? 1 : 0, 12, dt);
    if (Math.abs(this._autoPinchBlend - (wantsPinch ? 1 : 0)) < 0.005) this._autoPinchBlend = wantsPinch ? 1 : 0;

    // U-18：四类载具与落座专属第一人称眼位（沿车头前移防穿车壳黑屏）
    const eyeH = vehicle === 'shuttle' ? 2.02
      : vehicle === 'car' ? 1.36
        : vehicle === 'bike' ? 1.46
          : ctx.seated ? 1.18 : this._smoothEyeH;
    const fwdShift = vehicle === 'shuttle' ? 1.15
      : vehicle === 'car' ? 0.55
        : vehicle === 'bike' ? 0.22
          : ctx.seated ? 0.06 : 0;
    const refH = Number.isFinite(ctx.vehicleHeading) ? ctx.vehicleHeading : this.yaw;
    const eyeForward = fwdShift * Math.cos(tilt) - eyeH * Math.sin(tilt);
    const smoothEyeZ = this._smoothTargetZ - focusHeight + eyeH * Math.cos(tilt) + fwdShift * Math.sin(tilt);
    this._firstEye.set(
      pos.x + Math.sin(refH) * eyeForward,
      pos.y + Math.cos(refH) * eyeForward,
      smoothEyeZ,
    );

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
    const vehicleBaseFirstFov = vehicle === 'shuttle' ? 78
      : vehicle === 'car' ? 75
        : vehicle === 'bike' ? 72 : this.firstFovGoal;
    const firstFov = vehicleBaseFirstFov + (vehicle ? speedFactor * 5.0 : 0);
    const nextFov = thirdFov + (firstFov - thirdFov) * blend + (64 - thirdFov) * this.stuntBlend;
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
