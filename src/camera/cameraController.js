/**
 * 三态相机控制器：
 * - roam：第三人称左键环绕 + 滚轮 2.6~26m + <1.9m/V 平滑第一人称 + 骑行速度感随动
 * - aerial：俯瞰自由飞行（WASD/QE/滚轮/拖拽/点击地面定位）
 * - indoor：教室/宿舍/食堂档口/1951 商铺室内视点
 * 坐标约定：+X 东、+Y 北、+Z 上；yaw=0 朝北，前进向量 (sin yaw, cos yaw, 0)。
 */
import * as THREE from 'three';
import { CAMPUS_CENTER } from '../world/constants.js';

const DEG = Math.PI / 180;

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
  constructor(camera, { elevation = null, bounds = null } = {}) {
    this.camera = camera;
    camera.up.set(0, 0, 1);
    this.elevation = elevation;
    this.bounds = bounds;
    this.mode = 'roam';
    this.viewMode = 'third';
    this.yaw = 0;
    this.pitch = -0.16;
    this.zoomGoal = 7.2;
    this.zoomCurrent = 7.2;
    this.firstBlend = 0;
    this.firstTarget = 0;
    this.firstFovGoal = 68;
    this.sensitivity = 1;
    this.dragging = false;
    this.autoCooldown = 0;
    this.elapsed = 0;

    this.aerial = {
      target: new THREE.Vector3(CAMPUS_CENTER.x, CAMPUS_CENTER.y, 0),
      yaw: -0.42,
      pitch: -1.02,
      distance: 700,
      distanceGoal: 700,
      fovGoal: 50,
    };
    this.indoor = null;
    this._fwd = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._eye = new THREE.Vector3();
    this._firstEye = new THREE.Vector3();
    this._thirdEye = new THREE.Vector3();
    this._look = new THREE.Vector3();
  }

  groundAt(x, y) {
    if (typeof this.elevation === 'function') return this.elevation(x, y);
    return this.elevation?.sample?.(x, y) ?? 0;
  }

  setSensitivity(value) {
    this.sensitivity = clamp(Number(value) || 1, 0.35, 2.0);
  }

  setRoamPose({ yaw = this.yaw, pitch = this.pitch, zoom = this.zoomGoal } = {}) {
    this.yaw = yaw;
    this.pitch = clamp(pitch, -1.25, 0.72);
    this.zoomGoal = clamp(zoom, 2.6, 26);
    this.zoomCurrent = this.zoomGoal;
    this.firstTarget = 0;
    this.firstBlend = 0;
    this.viewMode = 'third';
    this.mode = 'roam';
    this.autoCooldown = 0;
  }

  setMode(mode, options = {}) {
    if (mode === 'aerial') {
      this.mode = 'aerial';
      this.viewMode = 'third';
      this.firstTarget = 0;
      this.firstBlend = 0;
      const a = this.aerial;
      a.target.set(CAMPUS_CENTER.x, CAMPUS_CENTER.y, 0);
      a.yaw = -0.42;
      a.pitch = -1.02;
      a.distance = 700;
      a.distanceGoal = 700;
    } else if (mode === 'indoor') {
      this.mode = 'indoor';
      this.viewMode = 'third';
      this.firstTarget = 0;
      this.firstBlend = 0;
      this.setIndoorView(options.view);
    } else {
      this.mode = 'roam';
      this.indoor = null;
    }
  }

  setViewMode(view) {
    if (this.mode !== 'roam') return this.viewMode;
    this.viewMode = view === 'first' ? 'first' : 'third';
    this.firstTarget = this.viewMode === 'first' ? 1 : 0;
    if (this.viewMode === 'third') {
      this.zoomGoal = Math.max(2.6, this.zoomGoal);
    } else {
      this.firstFovGoal = 68;
    }
    return this.viewMode;
  }

  toggleFirstPerson() {
    return this.setViewMode(this.viewMode === 'first' ? 'third' : 'first');
  }

  setIndoorView(view) {
    if (!view) return;
    const eye = new THREE.Vector3(...view.eye);
    const target = new THREE.Vector3(...view.target);
    const baseDistance = Math.max(0.6, eye.distanceTo(target));
    this.indoor = {
      eye, target, lens: clamp(Number(view.lens) || 20, 15, 75),
      baseDistance, zoom: 1, zoomGoal: 1, yawOffset: 0, pitchOffset: 0,
    };
    this.mode = 'indoor';
  }

  beginDrag() {
    this.dragging = true;
  }

  endDrag() {
    this.dragging = false;
    this.autoCooldown = 1.15;
  }

  /** 鼠标左键拖拽 / 键盘转视角。dx,dy 像素。 */
  rotateBy(dx, dy) {
    const s = this.sensitivity;
    if (this.mode === 'aerial') {
      const a = this.aerial;
      a.yaw += dx * 0.0024 * s;
      a.pitch = clamp(a.pitch - dy * 0.0020 * s, -1.46, -0.08);
      return;
    }
    if (this.mode === 'indoor' && this.indoor) {
      this.indoor.yawOffset = clamp(this.indoor.yawOffset + dx * 0.0022 * s, -0.78, 0.78);
      this.indoor.pitchOffset = clamp(this.indoor.pitchOffset - dy * 0.0018 * s, -0.42, 0.42);
      return;
    }
    this.yaw += dx * 0.0024 * s;
    this.pitch = clamp(this.pitch - dy * 0.0020 * s, -1.25, 0.72);
    this.autoCooldown = 1.15;
  }

  /** 方向键 / QE 连续转视角。 */
  rotateKeys(dt, turn = 0, lookY = 0) {
    if (!turn && !lookY) return;
    if (this.mode === 'aerial') {
      this.aerial.yaw += turn * 1.05 * dt;
      this.aerial.pitch = clamp(this.aerial.pitch + lookY * 0.72 * dt, -1.46, -0.08);
    } else if (this.mode === 'indoor' && this.indoor) {
      this.indoor.yawOffset = clamp(this.indoor.yawOffset + turn * 0.86 * dt, -0.78, 0.78);
      this.indoor.pitchOffset = clamp(this.indoor.pitchOffset + lookY * 0.56 * dt, -0.42, 0.42);
    } else {
      this.yaw += turn * 1.55 * dt;
      this.pitch = clamp(this.pitch + lookY * 1.05 * dt, -1.25, 0.72);
      this.autoCooldown = Math.max(this.autoCooldown, 0.28);
    }
  }

  /** 滚轮平滑缩放。第三人称 <1.9m 时自动切入第一人称。 */
  handleWheel(deltaY) {
    const dy = clamp(Number(deltaY) || 0, -600, 600);
    if (this.mode === 'aerial') {
      const a = this.aerial;
      a.distanceGoal = clamp(a.distanceGoal * Math.exp(dy * 0.0011), 26, 2500);
      return a.distanceGoal;
    }
    if (this.mode === 'indoor' && this.indoor) {
      this.indoor.zoomGoal = clamp(this.indoor.zoomGoal * Math.exp(dy * 0.0011), 0.55, 1.42);
      return this.indoor.zoomGoal;
    }
    if (this.viewMode === 'first') {
      this.firstFovGoal = clamp(this.firstFovGoal + dy * 0.018, 54, 80);
      return this.firstFovGoal;
    }
    const raw = clamp(this.zoomGoal * Math.exp(dy * 0.0011), 1.2, 26);
    if (raw < 1.9) {
      this.zoomGoal = 2.6;
      this.zoomCurrent = Math.max(2.6, Math.min(this.zoomCurrent, 3.2));
      this.setViewMode('first');
      return this.zoomGoal;
    }
    this.zoomGoal = raw;
    return this.zoomGoal;
  }

  /** 航拍模式下点击画布：把点击射线与 z=0 平面的交点作为新的飞行目标。 */
  setAerialTargetFromScreen(ndc, camera, zPlane = 0) {
    if (this.mode !== 'aerial') return false;
    const origin = camera.position.clone();
    const dir = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(camera).sub(origin).normalize();
    if (Math.abs(dir.z) < 1e-4) return false;
    const t = (zPlane - origin.z) / dir.z;
    if (!Number.isFinite(t) || t <= 0) return false;
    const x = origin.x + dir.x * t;
    const y = origin.y + dir.y * t;
    const b = this.bounds;
    this.aerial.target.set(
      b ? clamp(x, b.minX - 260, b.maxX + 260) : clamp(x, -1800, 1400),
      b ? clamp(y, b.minY - 260, b.maxY + 260) : clamp(y, -900, 1100),
      0,
    );
    return true;
  }

  update(dtRaw, ctx = {}) {
    const dt = Math.min(0.05, Math.max(0, Number(dtRaw) || 0));
    this.elapsed += dt;
    this.autoCooldown = Math.max(0, this.autoCooldown - dt);
    this.firstBlend = damp(this.firstBlend, this.firstTarget, 9, dt);
    if (Math.abs(this.firstBlend - this.firstTarget) < 0.002) this.firstBlend = this.firstTarget;

    if (this.mode === 'aerial') {
      this._updateAerial(dt, ctx);
      return this.camera;
    }
    if (this.mode === 'indoor' && this.indoor) {
      this._updateIndoor(dt, ctx);
      return this.camera;
    }
    this._updateRoam(dt, ctx);
    return this.camera;
  }

  _updateRoam(dt, ctx) {
    const pos = ctx.playerPos ?? { x: 0, y: 0, z: 0 };
    const riding = Boolean(ctx.riding);
    const speed = Math.max(0, Number(ctx.bikeSpeed) || 0);
    const input = ctx.input;

    if (input) {
      if (input.turn || input.lookY) this.rotateKeys(dt, input.turn || 0, input.lookY || 0);
    }
    if (riding && this.autoCooldown <= 0 && !this.dragging && Number.isFinite(ctx.bikeHeading)) {
      this.yaw = dampAngle(this.yaw, ctx.bikeHeading, this.viewMode === 'first' ? 3.4 : 2.25, dt);
    }

    const height = riding ? 1.36 : 1.47;
    this._target.set(pos.x, pos.y, pos.z + height);
    const extraZoom = riding ? Math.min(2.1, Math.max(0, speed) * 0.11) : 0;
    const effectiveGoal = clamp(this.zoomGoal + extraZoom, 2.6, 26);
    this.zoomCurrent = damp(this.zoomCurrent, effectiveGoal, 7.2, dt);
    if (Math.abs(this.zoomCurrent - effectiveGoal) < 0.001) this.zoomCurrent = effectiveGoal;

    forwardVector(this.yaw, this.pitch, this._fwd);
    this._thirdEye.copy(this._target).addScaledVector(this._fwd, -this.zoomCurrent);
    const groundUnderCamera = this.groundAt(this._thirdEye.x, this._thirdEye.y);
    if (this._thirdEye.z < groundUnderCamera + 0.35) this._thirdEye.z = groundUnderCamera + 0.35;

    this._firstEye.set(pos.x, pos.y, pos.z + (riding ? 1.44 : 1.64));
    const blend = smooth01(this.firstBlend);
    this.camera.position.lerpVectors(this._thirdEye, this._firstEye, blend);

    const farLook = this._look.copy(this._firstEye).addScaledVector(this._fwd, 12);
    this._target.lerp(farLook, blend);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(this._target);

    const speedFactor = clamp(speed / 16, 0, 1);
    const thirdFov = 53 + speedFactor * 8.0;
    const firstFov = this.firstFovGoal + speedFactor * 7.0;
    const nextFov = thirdFov + (firstFov - thirdFov) * blend;
    if (Math.abs(this.camera.fov - nextFov) > 0.015) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  _updateAerial(dt, ctx) {
    const a = this.aerial;
    const input = ctx.input;
    if (input) {
      const speed = input.run ? 132 : 58;
      let f = clamp(Number(input.forward) || 0, -1, 1);
      let s = clamp(Number(input.strafe) || 0, -1, 1);
      const len = Math.hypot(f, s);
      if (len > 1) { f /= len; s /= len; }
      const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
      a.target.x += (sy * f + cy * s) * speed * dt;
      a.target.y += (cy * f - sy * s) * speed * dt;
      a.target.z = clamp(a.target.z + ((input.ascend || 0) - (input.descend || 0)) * speed * 0.62 * dt, 0, 180);
      if (input.turn || input.lookY) this.rotateKeys(dt, input.turn || 0, input.lookY || 0);
      if (this.bounds) {
        a.target.x = clamp(a.target.x, this.bounds.minX - 380, this.bounds.maxX + 380);
        a.target.y = clamp(a.target.y, this.bounds.minY - 380, this.bounds.maxY + 380);
      }
    }
    a.distance = damp(a.distance, a.distanceGoal, 6.5, dt);
    forwardVector(a.yaw, a.pitch, this._fwd);
    this._eye.copy(a.target).addScaledVector(this._fwd, -a.distance);
    const ground = this.groundAt(this._eye.x, this._eye.y);
    if (this._eye.z < ground + 2.0) this._eye.z = ground + 2.0;
    this.camera.position.copy(this._eye);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(a.target);
    if (Math.abs(this.camera.fov - a.fovGoal) > 0.02) {
      this.camera.fov = a.fovGoal;
      this.camera.updateProjectionMatrix();
    }
  }

  _updateIndoor(dt, ctx) {
    const v = this.indoor;
    if (ctx.input && (ctx.input.turn || ctx.input.lookY)) this.rotateKeys(dt, ctx.input.turn || 0, ctx.input.lookY || 0);
    v.zoom = damp(v.zoom, v.zoomGoal, 8, dt);
    const baseDir = new THREE.Vector3().subVectors(v.target, v.eye);
    const distance = Math.max(0.35, baseDir.length() * v.zoom);
    if (baseDir.lengthSq() < 1e-8) baseDir.set(0, 1, 0);
    baseDir.normalize();
    const yaw = Math.atan2(baseDir.x, baseDir.y) + v.yawOffset;
    const pitch = clamp(Math.asin(clamp(baseDir.z, -1, 1)) + v.pitchOffset, -1.28, 1.25);
    forwardVector(yaw, pitch, this._fwd);
    this._eye.copy(v.target).addScaledVector(this._fwd, -distance);
    this.camera.position.copy(this._eye);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(v.target);
    const aspect = clamp(this.camera.aspect || 16 / 9, 0.9, 16 / 9);
    const targetFov = clamp((2 * Math.atan(18 / (v.lens * aspect))) / DEG, 18, 92);
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** 离开室内 / 航拍后恢复地面相机时保留用户缩放与朝向。 */
  returnToRoam() {
    this.mode = 'roam';
    this.indoor = null;
  }

  getViewportNdc(clientX, clientY) {
    const rect = this.camera && this.camera.userData?.canvasRect;
    return null;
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
      aerial: {
        target: this.aerial.target.toArray(),
        yaw: this.aerial.yaw,
        pitch: this.aerial.pitch,
        distance: this.aerial.distance,
      },
      indoor: this.indoor ? { lens: this.indoor.lens, zoom: this.indoor.zoom } : null,
    };
  }
}
