/**
 * 步行 / 奔跑 / 重力跳跃 / 二段跳物理 + 爽快漫游速度（单车 / 电动单车 / 汽车）
 * - 彻底修复东门边界反弹：基于法线剥离法向速度，绝不用 (x - beforeX) / dt 反算速度
 * - 彻底修复 Shift 加速突然失效：移除隐形 sprintEnergy 耗尽锁死
 * - 记录碰撞冲击强度 impactStrength，供镜头微震与轻钝接触音效反馈
 * - 支持室内真实 3D 楼板/楼梯采样（indoorFloorSampler）
 */

export const PHYSICS = Object.freeze({
  WALK_SPEED: 5.8,
  RUN_SPEED: 11.2,
  WALK_ACCEL: 38,
  RUN_ACCEL: 54,
  WALK_DECEL: 40,
  AIR_ACCEL: 9.5,
  JUMP_SPEED: 6.4,
  GRAVITY: -18.5,
  FLY_SPEED: 10.5,
  FLY_SPRINT_SPEED: 19.5,
  FLY_VERT_SPEED: 8.5,
  FLY_SPRINT_VERT_SPEED: 14.0,
  // 爽快校园共享单车速度：巡航 30.2 km/h (8.4 m/s)、冲刺 48.2 km/h (13.4 m/s)
  BIKE_CRUISE_SPEED: 8.4,
  BIKE_SPRINT_SPEED: 13.4,
  BIKE_REVERSE_SPEED: 5.2,
  BIKE_ACCEL: 18.5,
  BIKE_SPRINT_ACCEL: 27.0,
  BIKE_BRAKE: 22.0,
  BIKE_HOP_SPEED: 4.3,
  BIKE_GRAVITY: -16.0,
  BIKE_RADIUS: 0.68,
  // 爽快校园电动单车速度：巡航 36.7 km/h (10.2 m/s)、冲刺 56.2 km/h (15.6 m/s)
  EBIKE_CRUISE_SPEED: 10.2,
  EBIKE_SPRINT_SPEED: 15.6,
  EBIKE_ACCEL: 24.0,
  EBIKE_SPRINT_ACCEL: 34.0,
  // 校内漫游汽车速度：普通 59.4 km/h (16.5 m/s)、Shift 加速 75.6 km/h (21.0 m/s)
  CAR_MAX_SPEED: 16.5,
  CAR_SPRINT_SPEED: 21.0,
  CAR_REVERSE_SPEED: 8.5,
  CAR_ACCEL: 13.5,
  CAR_SPRINT_ACCEL: 20.5,
  CAR_BRAKE: 22.0,
  CAR_RADIUS: 1.9,
  PLAYER_RADIUS: 0.42,
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function clamp1(value) {
  return clamp(Number.isFinite(value) ? value : 0, -1, 1);
}
export function constrainDt(dt) {
  const n = Number(dt);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(0.05, n);
}
export function dampAngle(current, target, lambda, dt) {
  let delta = (target - current + Math.PI) % (Math.PI * 2);
  if (delta < 0) delta += Math.PI * 2;
  delta -= Math.PI;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

export function createPlayerState(x = 0, y = 0, z = 0, heading = 0) {
  return {
    x, y, z,
    vx: 0, vy: 0, vz: 0,
    heading,
    onGround: true,
    jumpCount: 0,
    takeoffZ: z,
    flying: false,
    flightEntered: false,
    flightExited: false,
    actualSpeed: 0,
    run: false,
    jumped: false,
    doubleJumped: false,
    landed: false,
    collisionHit: false,
    boundaryHit: false,
    waterHit: false,
    actorHit: false,
    hitActors: [],
    impactStrength: 0,
  };
}

export function createBikeState(x = 0, y = 0, z = 0, heading = 0) {
  return {
    x, y, z,
    speed: 0,
    heading,
    lean: 0,
    steer: 0,
    vz: 0,
    onGround: true,
    jumpCount: 0,
    sprintEnergy: 1,
    boosting: false,
    braking: false,
    crankAngle: 0,
    wheelAngle: 0,
    wallHit: false,
    boundaryHit: false,
    waterHit: false,
    actorHit: false,
    hitActors: [],
    impactStrength: 0,
    jumped: false,
    landed: false,
    speedKmh: 0,
  };
}

export function createCarState(x = 0, y = 0, z = 0, heading = 0) {
  return {
    x, y, z,
    speed: 0,
    heading,
    steer: 0,
    braking: false,
    boosting: false,
    wallHit: false,
    boundaryHit: false,
    waterHit: false,
    actorHit: false,
    hitActors: [],
    impactStrength: 0,
    speedKmh: 0,
  };
}

function groundHeight(elevation, x, y, currentZ, prevZ) {
  if (typeof elevation === 'function') return elevation(x, y, currentZ, { prevZ });
  return elevation?.sample?.(x, y, currentZ, { prevZ }) ?? 0;
}

function moveAgainstCollision(state, dx, dy, radius, collision, options = {}) {
  const startX = state.x, startY = state.y;
  if (!collision) {
    state.x += dx;
    state.y += dy;
    return { hit: false, boundaryHit: false, waterHit: false, actorHit: false, hitActors: [], normal: [0, 0], dx, dy };
  }
  if (options.indoorPolygon) {
    const res = collision.constrainInsideBuilding(
      startX, startY, dx, dy, radius,
      options.indoorPolygon, options.indoorInset ?? 0.42, state.z ?? 0, options,
    );
    state.x = res.x;
    state.y = res.y;
    state.collisionHit = res.hit;
    state.boundaryHit = false;
    state.waterHit = false;
    state.actorHit = Boolean(res.actorHit);
    state.hitActors = res.hitActors ?? [];
    return { ...res, boundaryHit: false, waterHit: false };
  }
  const result = collision.moveCircle(startX, startY, dx, dy, radius, ['building', 'water'], state.z ?? 0, options);
  state.x = result.x;
  state.y = result.y;
  state.collisionHit = result.hit;
  state.boundaryHit = result.boundaryHit;
  state.waterHit = result.waterHit;
  state.actorHit = Boolean(result.actorHit);
  state.hitActors = result.hitActors ?? [];
  return result;
}

/** 地面/室内主角步进。 */
export function stepWalk(state, input = {}, dtRaw = 1 / 60, collision = null, elevation = null, options = {}) {
  const dt = constrainDt(dtRaw);
  state.jumped = false;
  state.doubleJumped = false;
  state.landed = false;
  state.flightEntered = false;
  state.flightExited = false;
  state.impactStrength = 0;
  state.hitActors = [];
  if (!dt) return state;

  let forward = clamp1(input.forward ?? 0);
  let strafe = clamp1(input.strafe ?? 0);
  const inputMag = Math.hypot(forward, strafe);
  if (inputMag > 1) {
    forward /= inputMag;
    strafe /= inputMag;
  }
  const running = Boolean(input.run);
  const yaw = Number.isFinite(input.yaw) ? input.yaw : state.heading;
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  const dirX = sy * forward + cy * strafe;
  const dirY = cy * forward - sy * strafe;
  const moving = Math.hypot(dirX, dirY) > 0.01;

  // 飞行模式：Space 上升 / C 下降 / WASD(+Shift) 自由水平飞行 / 无按键悬停 / 落地自动退出
  if (state.flying) {
    const flyMax = running ? PHYSICS.FLY_SPRINT_SPEED : PHYSICS.FLY_SPEED;
    const flyVert = running ? PHYSICS.FLY_SPRINT_VERT_SPEED : PHYSICS.FLY_VERT_SPEED;
    const targetVx = dirX * flyMax;
    const targetVy = dirY * flyMax;
    const fDelta = 34 * dt;
    const dvx = targetVx - state.vx;
    const dvy = targetVy - state.vy;
    const dvLen = Math.hypot(dvx, dvy);
    if (dvLen <= fDelta || dvLen < 1e-9) { state.vx = targetVx; state.vy = targetVy; }
    else { state.vx += (dvx / dvLen) * fDelta; state.vy += (dvy / dvLen) * fDelta; }
    if (moving) state.heading = dampAngle(state.heading, Math.atan2(dirX, dirY), 14, dt);

    const flyUp = Boolean(input.flyUp);
    const flyDown = Boolean(input.flyDown);
    state.vz = (flyUp ? flyVert : 0) - (flyDown ? flyVert : 0);

    const prevZ = state.z;
    const flyOpts = { ...options, skipRailings: true, flying: true };
    moveAgainstCollision(state, state.vx * dt, state.vy * dt, PHYSICS.PLAYER_RADIUS, collision, flyOpts);
    // 放宽下降下限至 -8.0m（此前 -2.0m 空气地板卡死 21A 下沉广场 -5.188m 阶梯无法着陆退出飞行！）
    state.z = Math.max(-8.0, Math.min(130.0, state.z + state.vz * dt));

    let landingZ = null;
    if (typeof options.indoorFloorSampler === 'function') {
      const s = options.indoorFloorSampler(state.x, state.y, state.z, prevZ);
      if (Number.isFinite(s)) landingZ = s;
    } else if (Number.isFinite(options.floorZ)) {
      landingZ = options.floorZ;
    } else {
      // 室外飞行优先探测真实 3D 建筑屋顶/露台/树冠/校名表面；低空或下沉台阶区协同 elevation.sample 确保精准落地退出飞行
      const elevZ = elevation ? groundHeight(elevation, state.x, state.y, state.z, prevZ) : null;
      const roof = typeof options.rooftopFloorSampler === 'function'
        ? options.rooftopFloorSampler(state.x, state.y, state.z, prevZ)
        : null;
      if (Number.isFinite(roof) && Number.isFinite(elevZ)) {
        landingZ = Math.max(roof, elevZ);
      } else if (Number.isFinite(roof)) {
        landingZ = roof;
      } else if (Number.isFinite(elevZ)) {
        landingZ = elevZ;
      } else {
        landingZ = 0;
      }
    }
    if (Number.isFinite(landingZ) && !flyUp && state.z <= landingZ + 0.14 && (flyDown || prevZ > landingZ + 0.18)) {
      state.z = landingZ;
      state.vz = 0;
      state.onGround = true;
      state.jumpCount = 0;
      state.takeoffZ = landingZ;
      state.flying = false;
      state.flightExited = true;
      state.landed = true;
    }
    state.actualSpeed = Math.hypot(state.vx, state.vy);
    state.run = running && moving;
    return state;
  }

  const maxSpeed = running ? PHYSICS.RUN_SPEED : PHYSICS.WALK_SPEED;
  const targetVx = dirX * maxSpeed;
  const targetVy = dirY * maxSpeed;

  const accel = state.onGround
    ? (moving ? (running ? PHYSICS.RUN_ACCEL : PHYSICS.WALK_ACCEL) : PHYSICS.WALK_DECEL)
    : (moving ? PHYSICS.AIR_ACCEL : 2.8);
  const maxDelta = accel * dt;
  const dvx = targetVx - state.vx;
  const dvy = targetVy - state.vy;
  const dvLen = Math.hypot(dvx, dvy);
  if (dvLen <= maxDelta || dvLen < 1e-9) {
    state.vx = targetVx;
    state.vy = targetVy;
  } else {
    state.vx += (dvx / dvLen) * maxDelta;
    state.vy += (dvy / dvLen) * maxDelta;
  }

  if (moving) state.heading = dampAngle(state.heading, Math.atan2(dirX, dirY), 16, dt);

  if (input.jumpPressed) {
    if (state.onGround) {
      state.takeoffZ = state.z;
      state.vz = PHYSICS.JUMP_SPEED;
      state.onGround = false;
      state.jumpCount = 1;
      state.jumped = true;
    } else if (state.jumpCount < 2) {
      state.vz = PHYSICS.JUMP_SPEED;
      state.jumpCount = 2;
      state.jumped = true;
      state.doubleJumped = true;
    }
  }

  const prevX = state.x;
  const prevY = state.y;
  const prevZ = state.z;
  const isAirborne = !state.onGround || Boolean(input.jumpPressed);
  const moveOpts = isAirborne ? { ...options, skipRailings: true } : options;
  const result = moveAgainstCollision(state, state.vx * dt, state.vy * dt, PHYSICS.PLAYER_RADIUS, collision, moveOpts);
  // 关键修复：仅剥离朝墙法向的速度分量，严禁使用 (newX - oldX) / dt 反算导致东门等处把人弹飞！
  if (result.hit) {
    const [nx, ny] = result.normal ?? [0, 0];
    const nLen = Math.hypot(nx, ny);
    if (nLen > 1e-4) {
      const ux = nx / nLen;
      const uy = ny / nLen;
      const vn = state.vx * ux + state.vy * uy;
      if (vn < 0) {
        if (-vn > 1.8) state.impactStrength = Math.min(1, -vn / 10);
        state.vx -= vn * ux;
        state.vy -= vn * uy;
      }
    }
  }

  let groundZ;
  let floorBelowForFlight = null;
  if (typeof options.indoorFloorSampler === 'function') {
    const curFloorZ = Number.isFinite(options.floorZ) ? options.floorZ : 0;
    const sampled = options.indoorFloorSampler(state.x, state.y, state.z, prevZ);
    const prevSampled = options.indoorFloorSampler(prevX, prevY, prevZ, prevZ);
    floorBelowForFlight = Number.isFinite(sampled) ? sampled : null;
    // 1) 若玩家站在高于当前楼层地面的栏杆/书车上且前方是本层安全地板，无条件允许走下来！
    const steppingOffPropToFloor = Number.isFinite(sampled) && sampled >= curFloorZ - 0.45 && state.z > curFloorZ + 0.35;
    // 2) 仅在「贴地行走未起跳」时保留防误坠保护；起跳/空中越过任何建筑或楼梯护栏绝不空气墙回拉，直接进入飞行模式！
    const missingHighFloor = !isAirborne && !steppingOffPropToFloor && state.z > 2.0 && Number.isFinite(prevSampled) && !Number.isFinite(sampled);
    const stairSideDrop = !isAirborne && !steppingOffPropToFloor && state.onGround && state.z > 0.55 && Number.isFinite(prevSampled) && (!Number.isFinite(sampled) || sampled < state.z - 1.45);
    if (missingHighFloor || stairSideDrop) {
      state.x = prevX;
      state.y = prevY;
      state.vx = 0;
      state.vy = 0;
      groundZ = state.z;
    } else {
      groundZ = Number.isFinite(sampled) ? sampled : curFloorZ;
    }
    // 空中主动起跳越过楼层/楼梯护栏进入悬空区域 -> 自动进入飞行模式（走下矮护栏/小推车仍自然落地）
    if (isAirborne && !state.flying && !steppingOffPropToFloor && (state.jumpCount > 0 || state.vz < -2.5)) {
      const takeoff = Number.isFinite(state.takeoffZ) ? state.takeoffZ : prevZ;
      const droppedIntoVoid = (!Number.isFinite(floorBelowForFlight) && state.z > 1.35)
        || (Number.isFinite(floorBelowForFlight) && takeoff - floorBelowForFlight > 1.25 && state.z > floorBelowForFlight + 1.0);
      if (droppedIntoVoid) {
        state.flying = true;
        state.flightEntered = true;
        state.onGround = false;
        state.vz = Math.max(0, state.vz * 0.25);
        state.actualSpeed = Math.hypot(state.vx, state.vy);
        state.run = running && moving;
        return state;
      }
    }
  } else if (Number.isFinite(options.floorZ)) {
    groundZ = options.floorZ;
  } else {
    groundZ = groundHeight(elevation, state.x, state.y, state.z, prevZ);
    floorBelowForFlight = groundZ;
    // 贴地行走遇高处悬崖防误滑落；主动起跳越过护栏/平台边缘 -> 零空气墙并自动进入飞行模式！
    if (state.onGround && !input.jumpPressed && state.z > 1.25 && groundZ < state.z - 0.95) {
      state.x = prevX;
      state.y = prevY;
      state.vx = 0;
      state.vy = 0;
      groundZ = state.z;
    } else if (isAirborne && !state.flying) {
      const takeoff = Number.isFinite(state.takeoffZ) ? state.takeoffZ : prevZ;
      if (takeoff - groundZ > 1.25 && state.z > groundZ + 1.0) {
        state.flying = true;
        state.flightEntered = true;
        state.onGround = false;
        state.vz = Math.max(0, state.vz * 0.25);
        state.actualSpeed = Math.hypot(state.vx, state.vy);
        state.run = running && moving;
        return state;
      }
    }
  }

  if (state.onGround) {
    if (groundZ < state.z - 0.62) {
      state.takeoffZ = state.z;
      state.onGround = false;
      state.vz = 0;
    } else {
      state.z = groundZ;
      state.takeoffZ = groundZ;
      state.vz = 0;
      state.jumpCount = 0;
    }
  }
  if (!state.onGround) {
    state.vz += PHYSICS.GRAVITY * dt;
    state.z += state.vz * dt;
    if (state.z <= groundZ && state.vz <= 0) {
      state.z = groundZ;
      state.vz = 0;
      state.onGround = true;
      state.jumpCount = 0;
      state.landed = true;
    }
  }

  state.actualSpeed = Math.hypot(state.vx, state.vy);
  state.run = running && moving;
  return state;
}

/** 7MA / 共享单车 / 电动单车步进：彻底移除 Shift 隐形体力锁死，持续高速冲刺！ */
export function stepBike(state, input = {}, dtRaw = 1 / 60, collision = null, elevation = null) {
  const dt = constrainDt(dtRaw);
  state.jumped = false;
  state.landed = false;
  state.wallHit = false;
  state.impactStrength = 0;
  state.hitActors = [];
  if (!dt) return state;

  const isEbike = Boolean(input.isEbike);
  const cruiseSpeed = isEbike ? PHYSICS.EBIKE_CRUISE_SPEED : PHYSICS.BIKE_CRUISE_SPEED;
  const sprintSpeed = isEbike ? PHYSICS.EBIKE_SPRINT_SPEED : PHYSICS.BIKE_SPRINT_SPEED;
  const baseAccel = isEbike ? PHYSICS.EBIKE_ACCEL : PHYSICS.BIKE_ACCEL;
  const sprintAccel = isEbike ? PHYSICS.EBIKE_SPRINT_ACCEL : PHYSICS.BIKE_SPRINT_ACCEL;

  const forward = clamp1(input.forward ?? 0);
  const steerInput = clamp1(input.steer ?? 0);
  const wantsSprint = Boolean(input.run);
  state.steer += (steerInput - state.steer) * (1 - Math.exp(-13 * dt));
  if (Math.abs(state.steer) < 0.002) state.steer = 0;

  // 关键修复：彻底移除 sprintEnergy > 0.01 限制，按住 Shift 始终持续稳定冲刺
  const canSprint = wantsSprint && forward > 0.05;
  const cap = canSprint ? sprintSpeed : cruiseSpeed;
  state.braking = forward < -0.05 && state.speed > 0.25;
  state.sprintEnergy = 1;

  if (forward > 0.05) {
    if (state.speed < 0) state.speed = Math.min(0, state.speed + PHYSICS.BIKE_BRAKE * dt);
    else {
      const accel = canSprint ? sprintAccel : baseAccel;
      const launchBoost = state.speed < 3.0 ? 1.45 : 1.0;
      state.speed = Math.min(cap, state.speed + accel * launchBoost * dt);
    }
  } else if (forward < -0.05) {
    if (state.speed > 0.25) state.speed = Math.max(0, state.speed - PHYSICS.BIKE_BRAKE * dt);
    else state.speed = Math.max(-PHYSICS.BIKE_REVERSE_SPEED, state.speed - 11.0 * dt);
  } else {
    const drag = (1.35 + 0.035 * state.speed * state.speed) * dt;
    if (Math.abs(state.speed) <= drag) state.speed = 0;
    else state.speed -= Math.sign(state.speed) * drag;
  }

  if (!canSprint && state.speed > cruiseSpeed) {
    state.speed = Math.max(cruiseSpeed, state.speed - 3.2 * dt);
  }
  state.boosting = canSprint && state.speed > cruiseSpeed * 0.85;

  const absSpeed = Math.abs(state.speed);
  if (absSpeed > 0.12 && Math.abs(state.steer) > 0.001) {
    const speedRatio = clamp(absSpeed / sprintSpeed, 0, 1);
    const turnRate = (2.15 - 0.65 * speedRatio) * clamp(absSpeed / 2.2, 0.25, 1);
    state.heading += state.steer * turnRate * dt * Math.sign(state.speed);
  }

  const targetLean = state.steer * clamp(absSpeed / sprintSpeed, 0, 1) * 0.36;
  state.lean += (targetLean - state.lean) * (1 - Math.exp(-9.5 * dt));

  if (input.jumpPressed && state.onGround) {
    state.vz = PHYSICS.BIKE_HOP_SPEED;
    state.onGround = false;
    state.jumpCount = 1;
    state.jumped = true;
  }

  const prevZ = state.z;
  const dirX = Math.sin(state.heading);
  const dirY = Math.cos(state.heading);
  const result = moveAgainstCollision(state, dirX * state.speed * dt, dirY * state.speed * dt, PHYSICS.BIKE_RADIUS, collision, { height: 1.55 });
  if (result.hit) {
    state.wallHit = true;
    const prevSpeed = Math.abs(state.speed);
    const [nx, ny] = result.normal ?? [0, 0];
    const nLen = Math.hypot(nx, ny);
    if (nLen > 1e-4) {
      const ux = nx / nLen, uy = ny / nLen;
      const vn = (dirX * state.speed) * ux + (dirY * state.speed) * uy;
      if (vn < -1.5) state.impactStrength = Math.min(1, -vn / 11);
      // 保留切向滑动分量（刮墙顺滑减速不瞬停卡死）
      const align = Math.abs(dirX * ux + dirY * uy);
      if (align > 0.72) state.speed *= 0.2;
      else state.speed *= Math.max(0.35, 1 - align * 0.65);
    } else if (prevSpeed > 1.5) {
      state.speed *= 0.35;
    }
  }

  const groundZ = groundHeight(elevation, state.x, state.y, state.z, prevZ);
  if (state.onGround) {
    if (groundZ < state.z - 0.6) {
      state.onGround = false;
      state.vz = 0;
    } else {
      state.z = groundZ;
      state.vz = 0;
    }
  }
  if (!state.onGround) {
    state.vz += PHYSICS.BIKE_GRAVITY * dt;
    state.z += state.vz * dt;
    if (state.z <= groundZ && state.vz <= 0) {
      state.z = groundZ;
      state.vz = 0;
      state.onGround = true;
      state.jumpCount = 0;
      state.landed = true;
    }
  }

  if (!isEbike) state.crankAngle += (state.speed === 0 ? 0 : state.speed / 0.42) * dt;
  state.wheelAngle += (state.speed / 0.34) * dt;
  state.speedKmh = Math.abs(state.speed) * 3.6;
  return state;
}

/** 校园汽车物理：阿克曼转向、爽快提速、Shift 加速至 75 km/h、精确 OBB/BVH 碰撞。 */
export function stepCar(state, input = {}, dtRaw = 1 / 60, collision = null, elevation = null) {
  const dt = constrainDt(dtRaw);
  state.wallHit = false;
  state.impactStrength = 0;
  state.hitActors = [];
  if (!dt) return state;

  const forward = clamp1(input.forward ?? 0);
  const steerInput = clamp1(input.steer ?? 0);
  const wantsSprint = Boolean(input.run);
  state.steer += (steerInput - state.steer) * (1 - Math.exp(-9.5 * dt));
  if (Math.abs(state.steer) < 0.002) state.steer = 0;

  const cap = wantsSprint ? PHYSICS.CAR_SPRINT_SPEED : PHYSICS.CAR_MAX_SPEED;
  const accel = wantsSprint ? PHYSICS.CAR_SPRINT_ACCEL : PHYSICS.CAR_ACCEL;
  state.braking = forward < -0.05 && state.speed > 0.3;
  state.boosting = wantsSprint && forward > 0.05 && state.speed > PHYSICS.CAR_MAX_SPEED * 0.72;

  if (forward > 0.05) {
    if (state.speed < 0) state.speed = Math.min(0, state.speed + PHYSICS.CAR_BRAKE * dt);
    else state.speed = Math.min(cap, state.speed + accel * dt);
  } else if (forward < -0.05) {
    if (state.speed > 0.3) state.speed = Math.max(0, state.speed - PHYSICS.CAR_BRAKE * dt);
    else state.speed = Math.max(-PHYSICS.CAR_REVERSE_SPEED, state.speed - 12.0 * dt);
  } else {
    const drag = (1.8 + 0.028 * state.speed * state.speed) * dt;
    if (Math.abs(state.speed) <= drag) state.speed = 0;
    else state.speed -= Math.sign(state.speed) * drag;
  }

  if (!wantsSprint && state.speed > PHYSICS.CAR_MAX_SPEED) {
    state.speed = Math.max(PHYSICS.CAR_MAX_SPEED, state.speed - 4.0 * dt);
  }

  const absSpeed = Math.abs(state.speed);
  if (absSpeed > 0.15 && Math.abs(state.steer) > 0.001) {
    const turnScale = clamp(absSpeed / 3.2, 0.25, 1) * (1.42 - 0.36 * clamp(absSpeed / PHYSICS.CAR_SPRINT_SPEED, 0, 1));
    state.heading += state.steer * turnScale * dt * Math.sign(state.speed);
  }

  const prevZ = state.z;
  const dirX = Math.sin(state.heading);
  const dirY = Math.cos(state.heading);
  const result = moveAgainstCollision(state, dirX * state.speed * dt, dirY * state.speed * dt, PHYSICS.CAR_RADIUS, collision, {
    height: 1.6,
    useBvh: true,
  });
  if (result.hit) {
    state.wallHit = true;
    const [nx, ny] = result.normal ?? [0, 0];
    const nLen = Math.hypot(nx, ny);
    if (nLen > 1e-4) {
      const ux = nx / nLen, uy = ny / nLen;
      const vn = (dirX * state.speed) * ux + (dirY * state.speed) * uy;
      if (vn < -1.8) state.impactStrength = Math.min(1, -vn / 14);
      const align = Math.abs(dirX * ux + dirY * uy);
      if (align > 0.72) state.speed = 0;
      else state.speed *= Math.max(0.25, 1 - align * 0.75);
    } else {
      state.speed *= 0.2;
    }
  }

  state.z = groundHeight(elevation, state.x, state.y, state.z, prevZ);
  state.speedKmh = Math.abs(state.speed) * 3.6;
  return state;
}

export function getBikeSpeedKmh(state) {
  return Math.abs(state?.speed ?? 0) * 3.6;
}
