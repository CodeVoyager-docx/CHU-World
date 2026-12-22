/**
 * Hi-CHD v2 相机控制器（已移除航拍模式）。
 * 支持：步行第三/第一人称 (roam) / 骑单车 / 开汽车 / 坐小白观光 / 室内自由行走 (indoor-roam)。
 * 集成 three-mesh-bvh 第三人称相机防穿墙弹簧臂。
 * 坐标约定：+X 东、+Y 北、+Z 上；yaw=0 朝北，前进向量 (sin yaw, cos yaw, 0)。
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

  setRoamPose({ yaw = this.yaw, pitch = this.pitch, zoom = this.zoomGoal } = {}) {
    this.yaw = yaw;
    this.pitch = clamp(pitch, -1.2, 0.72);
    this.zoomGoal = clamp(zoom, 2.4, 22);
    this.zoomCurrent = this.zoomGoal;
    this.firstTarget = 0;
    this.firstBlend = 0;
    this.viewMode = 'third';
    this.mode = 'roam';
    this.autoCooldown = 0;
  }

  setMode(mode) {
    this.mode = mode === 'indoor-roam' ? 'indoor-roam' : 'roam';
    if (this.mode === 'indoor-roam') {
      this.zoomGoal = clamp(this.zoomGoal, 2.4, 5.8);
    }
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
    const maxZoom = this.mode === 'indoor-roam' ? 6.5 : 22;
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
    const dt = Math.min(0.05, Math.max(0, Number(dtRaw) || 0));
    this.elapsed += dt;
    this.autoCooldown = Math.max(0, this.autoCooldown - dt);
    this.firstBlend = damp(this.firstBlend, this.firstTarget, 9, dt);
    if (Math.abs(this.firstBlend - this.firstTarget) < 0.002) this.firstBlend = this.firstTarget;

    const pos = ctx.playerPos ?? { x: 0, y: 0, z: 0 };
    const vehicle = ctx.vehicle ?? null; // null | 'bike' | 'car' | 'shuttle'
    const speed = Math.max(0, Number(ctx.speed) || 0);
    const input = ctx.input;

    if (input && (input.turn || input.lookY)) {
      this.rotateKeys(dt, input.turn || 0, input.lookY || 0);
    }
    if (vehicle && this.autoCooldown <= 0 && !this.dragging && Number.isFinite(ctx.vehicleHeading)) {
      const followRate = vehicle === 'shuttle' ? 1.6 : (this.viewMode === 'first' ? 3.5 : 2.35);
      this.yaw = dampAngle(this.yaw, ctx.vehicleHeading, followRate, dt);
    }

    const focusHeight = vehicle === 'shuttle' ? 2.0 : vehicle === 'car' ? 1.48 : vehicle === 'bike' ? 1.32 : 1.42;
    this._target.set(pos.x, pos.y, pos.z + focusHeight);

    const baseOffset = vehicle === 'shuttle' ? 6.2 : vehicle === 'car' ? 3.2 : vehicle === 'bike' ? 0.65 : 0;
    const speedBoost = vehicle ? Math.min(1.9, speed * 0.1) : 0;
    const maxZoom = this.mode === 'indoor-roam' ? 6.5 : 24;
    const effectiveGoal = clamp(this.zoomGoal + baseOffset + speedBoost, 2.4, maxZoom);
    this.zoomCurrent = damp(this.zoomCurrent, effectiveGoal, 7.2, dt);
    if (Math.abs(this.zoomCurrent - effectiveGoal) < 0.001) this.zoomCurrent = effectiveGoal;

    forwardVector(this.yaw, this.pitch, this._fwd);
    this._thirdEye.copy(this._target).addScaledVector(this._fwd, -this.zoomCurrent);

    // 室内外相机地面净空保护
    const groundUnderCamera = this.mode === 'indoor-roam' ? pos.z : this.groundAt(this._thirdEye.x, this._thirdEye.y, pos.z);
    if (this._thirdEye.z < groundUnderCamera + 0.35) this._thirdEye.z = groundUnderCamera + 0.35;

    // 室外启用 three-mesh-bvh 防穿墙弹簧臂
    if (this.mode === 'roam' && this.bvhCollider?.ready && vehicle !== 'shuttle') {
      const safeDist = this.bvhCollider.raycastCamera(this._target, this._thirdEye, 1.35, 0.45);
      if (safeDist < this.zoomCurrent - 0.05) {
        this._thirdEye.copy(this._target).addScaledVector(this._fwd, -safeDist);
        if (this._thirdEye.z < groundUnderCamera + 0.35) this._thirdEye.z = groundUnderCamera + 0.35;
      }
    }

    const eyeH = vehicle === 'shuttle' ? 2.15 : vehicle === 'car' ? 1.38 : vehicle === 'bike' ? 1.38 : 1.56;
    this._firstEye.set(pos.x, pos.y, pos.z + eyeH);
    const blend = smooth01(this.firstBlend);
    this.camera.position.lerpVectors(this._thirdEye, this._firstEye, blend);

    const farLook = this._look.copy(this._firstEye).addScaledVector(this._fwd, 12);
    this._target.lerp(farLook, blend);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(this._target);

    const speedFactor = clamp(speed / 12.5, 0, 1);
    const thirdFov = 53 + (vehicle ? speedFactor * 6.5 : 0);
    const firstFov = this.firstFovGoal + (vehicle ? speedFactor * 5.0 : 0);
    const nextFov = thirdFov + (firstFov - thirdFov) * blend;
    if (Math.abs(this.camera.fov - nextFov) > 0.015) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    return this.camera;
  }

  returnToRoam() {
    this.mode = 'roam';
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
    };
  }
}
