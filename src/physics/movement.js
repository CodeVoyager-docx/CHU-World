/**
 * 步行 / 奔跑 / 重力跳跃 / 二段跳物理 + 校准后 7MA 单车动量物理（18/25 km/h）+ 汽车驾驶物理（<=45 km/h）。
 * 全部高程采样传入当前高度 currentZ 与 prevZ，彻底杜绝桥下瞬移上彩虹桥。
 */

export const PHYSICS = Object.freeze({
  WALK_SPEED: 4.6,
  RUN_SPEED: 7.4,
  WALK_ACCEL: 27,
  RUN_ACCEL: 36,
  WALK_DECEL: 34,
  AIR_ACCEL: 7.5,
  JUMP_SPEED: 6.1,
  GRAVITY: -18.5,
  // 流畅校园单车速度：巡航 22.3 km/h (6.2 m/s)、冲刺 31.7 km/h (8.8 m/s)
  BIKE_CRUISE_SPEED: 6.2,
  BIKE_SPRINT_SPEED: 8.8,
  BIKE_REVERSE_SPEED: 2.2,
  BIKE_ACCEL: 11.5,
  BIKE_SPRINT_ACCEL: 16.0,
  BIKE_BRAKE: 18.0,
  BIKE_HOP_SPEED: 3.9,
  BIKE_GRAVITY: -16.0,
  BIKE_RADIUS: 0.72,
  // 校内汽车限速：45 km/h (12.5 m/s)
  CAR_MAX_SPEED: 12.5,
  CAR_REVERSE_SPEED: 4.2,
  CAR_ACCEL: 6.8,
  CAR_BRAKE: 15.0,
  CAR_RADIUS: 1.95,
  PLAYER_RADIUS: 0.44,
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
    actualSpeed: 0,
    run: false,
    jumped: false,
    doubleJumped: false,
    landed: false,
    collisionHit: false,
    boundaryHit: false,
    waterHit: false,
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
    wallHit: false,
    boundaryHit: false,
    waterHit: false,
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
    return { hit: false, boundaryHit: false, waterHit: false, dx, dy };
  }
  if (options.indoorPolygon) {
    const res = collision.constrainInsideBuilding(startX, startY, dx, dy, radius, options.indoorPolygon, options.indoorInset ?? 0.55);
    state.x = res.x;
    state.y = res.y;
    state.collisionHit = res.hit;
    state.boundaryHit = false;
    state.waterHit = false;
    return { ...res, boundaryHit: false, waterHit: false };
  }
  const result = collision.moveCircle(startX, startY, dx, dy, radius, ['building', 'water'], state.z ?? 0, options);
  state.x = result.x;
  state.y = result.y;
  state.collisionHit = result.hit;
  state.boundaryHit = result.boundaryHit;
  state.waterHit = result.waterHit;
  return result;
}

/** 地面/室内主角步进。 */
export function stepWalk(state, input = {}, dtRaw = 1 / 60, collision = null, elevation = null, options = {}) {
  const dt = constrainDt(dtRaw);
  state.jumped = false;
  state.doubleJumped = false;
  state.landed = false;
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
  const maxSpeed = running ? PHYSICS.RUN_SPEED : PHYSICS.WALK_SPEED;
  const targetVx = dirX * maxSpeed;
  const targetVy = dirY * maxSpeed;

  const accel = state.onGround
    ? (moving ? (running ? PHYSICS.RUN_ACCEL : PHYSICS.WALK_ACCEL) : PHYSICS.WALK_DECEL)
    : (moving ? PHYSICS.AIR_ACCEL : 2.4);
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

  if (moving) state.heading = dampAngle(state.heading, Math.atan2(dirX, dirY), 15, dt);

  if (input.jumpPressed) {
    if (state.onGround) {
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

  const beforeX = state.x, beforeY = state.y, prevZ = state.z;
  const result = moveAgainstCollision(state, state.vx * dt, state.vy * dt, PHYSICS.PLAYER_RADIUS, collision, options);
  if (result.hit) {
    state.vx = (state.x - beforeX) / dt;
    state.vy = (state.y - beforeY) / dt;
  }

  const groundZ = Number.isFinite(options.floorZ)
    ? options.floorZ
    : groundHeight(elevation, state.x, state.y, state.z, prevZ);

  if (state.onGround) {
    if (groundZ < state.z - 0.55) {
      state.onGround = false;
      state.vz = 0;
    } else {
      state.z = groundZ;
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

/** 7MA / 校园共享单车步进：巡航 18 km/h、冲刺 25 km/h。 */
export function stepBike(state, input = {}, dtRaw = 1 / 60, collision = null, elevation = null) {
  const dt = constrainDt(dtRaw);
  state.jumped = false;
  state.landed = false;
  state.wallHit = false;
  if (!dt) return state;

  const forward = clamp1(input.forward ?? 0);
  const steerInput = clamp1(input.steer ?? 0);
  const wantsSprint = Boolean(input.run);
  state.steer += (steerInput - state.steer) * (1 - Math.exp(-12 * dt));
  if (Math.abs(state.steer) < 0.002) state.steer = 0;

  const canSprint = wantsSprint && state.sprintEnergy > 0.01 && forward > 0;
  const cap = canSprint ? PHYSICS.BIKE_SPRINT_SPEED : PHYSICS.BIKE_CRUISE_SPEED;
  state.braking = forward < -0.05 && state.speed > 0.25;

  if (forward > 0.05) {
    if (state.speed < 0) state.speed = Math.min(0, state.speed + PHYSICS.BIKE_BRAKE * dt);
    else {
      const accel = canSprint ? PHYSICS.BIKE_SPRINT_ACCEL : PHYSICS.BIKE_ACCEL;
      const launchBoost = state.speed < 2.2 ? 1.35 : 1.0;
      state.speed = Math.min(cap, state.speed + accel * launchBoost * dt);
    }
  } else if (forward < -0.05) {
    if (state.speed > 0.25) state.speed = Math.max(0, state.speed - PHYSICS.BIKE_BRAKE * dt);
    else state.speed = Math.max(-PHYSICS.BIKE_REVERSE_SPEED, state.speed - 2.8 * dt);
  } else {
    const drag = (1.1 + 0.045 * state.speed * state.speed) * dt;
    if (Math.abs(state.speed) <= drag) state.speed = 0;
    else state.speed -= Math.sign(state.speed) * drag;
  }

  if (!canSprint && state.speed > PHYSICS.BIKE_CRUISE_SPEED) {
    state.speed = Math.max(PHYSICS.BIKE_CRUISE_SPEED, state.speed - 2.2 * dt);
  }

  if (canSprint && Math.abs(state.speed) > 1.2) state.sprintEnergy = Math.max(0, state.sprintEnergy - 0.1 * dt);
  else state.sprintEnergy = Math.min(1, state.sprintEnergy + 0.13 * dt);
  state.boosting = canSprint && state.speed > PHYSICS.BIKE_CRUISE_SPEED + 0.15;

  const absSpeed = Math.abs(state.speed);
  if (absSpeed > 0.12 && Math.abs(state.steer) > 0.001) {
    const speedRatio = clamp(absSpeed / PHYSICS.BIKE_SPRINT_SPEED, 0, 1);
    const turnRate = (1.95 - 0.62 * speedRatio) * clamp(absSpeed / 1.8, 0.2, 1);
    state.heading += state.steer * turnRate * dt * Math.sign(state.speed);
  }

  const targetLean = state.steer * clamp(absSpeed / PHYSICS.BIKE_SPRINT_SPEED, 0, 1) * 0.34;
  state.lean += (targetLean - state.lean) * (1 - Math.exp(-8.5 * dt));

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
    const progress = result.dx * dirX + result.dy * dirY;
    const intended = state.speed * dt;
    if (Math.abs(intended) < 1e-8 || Math.sign(progress) !== Math.sign(intended) || Math.abs(progress) < 0.008) {
      state.speed = 0;
    } else {
      state.speed *= Math.max(0, Math.min(1, Math.abs(progress) / Math.abs(intended)));
    }
  }

  const groundZ = groundHeight(elevation, state.x, state.y, state.z, prevZ);
  if (state.onGround) {
    if (groundZ < state.z - 0.55) {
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

  state.crankAngle += (state.speed === 0 ? 0 : state.speed / 0.42) * dt;
  state.wheelAngle += (state.speed / 0.34) * dt;
  state.speedKmh = Math.abs(state.speed) * 3.6;
  return state;
}

/** 校园汽车物理：阿克曼转向、校内限速 45 km/h、车宽防穿墙。 */
export function stepCar(state, input = {}, dtRaw = 1 / 60, collision = null, elevation = null) {
  const dt = constrainDt(dtRaw);
  state.wallHit = false;
  if (!dt) return state;

  const forward = clamp1(input.forward ?? 0);
  const steerInput = clamp1(input.steer ?? 0);
  state.steer += (steerInput - state.steer) * (1 - Math.exp(-8.5 * dt));
  if (Math.abs(state.steer) < 0.002) state.steer = 0;

  state.braking = forward < -0.05 && state.speed > 0.3;
  if (forward > 0.05) {
    if (state.speed < 0) state.speed = Math.min(0, state.speed + PHYSICS.CAR_BRAKE * dt);
    else state.speed = Math.min(PHYSICS.CAR_MAX_SPEED, state.speed + PHYSICS.CAR_ACCEL * dt);
  } else if (forward < -0.05) {
    if (state.speed > 0.3) state.speed = Math.max(0, state.speed - PHYSICS.CAR_BRAKE * dt);
    else state.speed = Math.max(-PHYSICS.CAR_REVERSE_SPEED, state.speed - 4.2 * dt);
  } else {
    const drag = (1.6 + 0.03 * state.speed * state.speed) * dt;
    if (Math.abs(state.speed) <= drag) state.speed = 0;
    else state.speed -= Math.sign(state.speed) * drag;
  }

  const absSpeed = Math.abs(state.speed);
  if (absSpeed > 0.15 && Math.abs(state.steer) > 0.001) {
    const turnScale = clamp(absSpeed / 3.2, 0.2, 1) * (1.28 - 0.34 * clamp(absSpeed / PHYSICS.CAR_MAX_SPEED, 0, 1));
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
    const progress = result.dx * dirX + result.dy * dirY;
    const intended = state.speed * dt;
    if (Math.abs(intended) < 1e-8 || Math.sign(progress) !== Math.sign(intended) || Math.abs(progress) < 0.01) {
      state.speed = 0;
    } else {
      state.speed *= Math.max(0, Math.min(1, Math.abs(progress) / Math.abs(intended)));
    }
  }

  state.z = groundHeight(elevation, state.x, state.y, state.z, prevZ);
  state.speedKmh = Math.abs(state.speed) * 3.6;
  return state;
}

export function getBikeSpeedKmh(state) {
  return Math.abs(state?.speed ?? 0) * 3.6;
}
