/**
 * 步行 / 奔跑 / 重力跳跃 / 二段跳物理，以及 7MA 单车动量骑行物理。
 * dt 始终钳制到 0.05s，避免切后台回来时穿透墙体。
 */

export const PHYSICS = Object.freeze({
  WALK_SPEED: 5.2,
  RUN_SPEED: 8.8,
  WALK_ACCEL: 27,
  RUN_ACCEL: 36,
  WALK_DECEL: 34,
  AIR_ACCEL: 7.5,
  JUMP_SPEED: 6.4,
  GRAVITY: -18.5,
  BIKE_CRUISE_SPEED: 11.5,
  BIKE_SPRINT_SPEED: 16.0,
  BIKE_REVERSE_SPEED: 2.7,
  BIKE_ACCEL: 5.9,
  BIKE_SPRINT_ACCEL: 8.4,
  BIKE_BRAKE: 16.5,
  BIKE_HOP_SPEED: 4.2,
  BIKE_GRAVITY: -16.0,
  BIKE_RADIUS: 0.85,
  PLAYER_RADIUS: 0.55,
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value) {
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
  };
}

function groundHeight(elevation, x, y) {
  return typeof elevation === 'function' ? elevation(x, y) : elevation?.sample?.(x, y) ?? 0;
}

function moveAgainstCollision(state, dx, dy, radius, collision) {
  const startX = state.x, startY = state.y;
  if (!collision) {
    state.x += dx;
    state.y += dy;
    return { hit: false, boundaryHit: false, waterHit: false, dx, dy };
  }
  const result = collision.moveCircle(startX, startY, dx, dy, radius, ['building', 'water']);
  state.x = result.x;
  state.y = result.y;
  state.collisionHit = result.hit;
  state.boundaryHit = result.boundaryHit;
  state.waterHit = result.waterHit;
  return result;
}

/** 地面主角步进。输入：forward / strafe ∈ [-1,1], run, yaw, jumpPressed。 */
export function stepWalk(state, input = {}, dtRaw = 1 / 60, collision = null, elevation = null) {
  const dt = constrainDt(dtRaw);
  state.jumped = false;
  state.doubleJumped = false;
  state.landed = false;
  if (!dt) return state;

  let forward = clamp01(input.forward ?? 0);
  let strafe = clamp01(input.strafe ?? 0);
  const inputMag = Math.hypot(forward, strafe);
  if (inputMag > 1) {
    forward /= inputMag;
    strafe /= inputMag;
  }
  const running = Boolean(input.run);
  const yaw = Number.isFinite(input.yaw) ? input.yaw : state.heading;
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  // yaw=0 朝 +Y（北），右侧为 (cos yaw, -sin yaw)。
  const dirX = sy * forward + cy * strafe;
  const dirY = cy * forward - sy * strafe;
  const moving = Math.hypot(dirX, dirY) > 0.01;
  const maxSpeed = running ? PHYSICS.RUN_SPEED : PHYSICS.WALK_SPEED;
  const targetVx = dirX * maxSpeed;
  const targetVy = dirY * maxSpeed;

  let accel;
  if (state.onGround) accel = moving ? (running ? PHYSICS.RUN_ACCEL : PHYSICS.WALK_ACCEL) : PHYSICS.WALK_DECEL;
  else accel = moving ? PHYSICS.AIR_ACCEL : 2.4;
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

  const beforeX = state.x, beforeY = state.y;
  const result = moveAgainstCollision(state, state.vx * dt, state.vy * dt, PHYSICS.PLAYER_RADIUS, collision);
  if (result.hit) {
    // 用实际切向位移同步速度，撞墙时自然沿墙滑行且不会累积穿透。
    state.vx = (state.x - beforeX) / dt;
    state.vy = (state.y - beforeY) / dt;
  }

  const groundZ = groundHeight(elevation, state.x, state.y);
  if (state.onGround) {
    state.z = groundZ;
    state.vz = 0;
    state.jumpCount = 0;
  } else {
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

/** 7MA 动量骑行步进。输入：forward / steer ∈ [-1,1], run, jumpPressed。 */
export function stepBike(state, input = {}, dtRaw = 1 / 60, collision = null, elevation = null) {
  const dt = constrainDt(dtRaw);
  state.jumped = false;
  state.landed = false;
  state.wallHit = false;
  if (!dt) return state;

  const forward = clamp01(input.forward ?? 0);
  const steerInput = clamp01(input.steer ?? 0);
  const wantsSprint = Boolean(input.run);
  state.steer += (steerInput - state.steer) * (1 - Math.exp(-12 * dt));
  if (Math.abs(state.steer) < 0.002) state.steer = 0;

  const canSprint = wantsSprint && state.sprintEnergy > 0.01 && forward > 0;
  const cap = canSprint ? PHYSICS.BIKE_SPRINT_SPEED : PHYSICS.BIKE_CRUISE_SPEED;
  state.braking = forward < -0.05 && state.speed > 0.25;

  if (forward > 0.05) {
    if (state.speed < 0) {
      state.speed = Math.min(0, state.speed + PHYSICS.BIKE_BRAKE * dt);
    } else {
      const accel = canSprint ? PHYSICS.BIKE_SPRINT_ACCEL : PHYSICS.BIKE_ACCEL;
      state.speed = Math.min(cap, state.speed + accel * dt);
    }
  } else if (forward < -0.05) {
    if (state.speed > 0.25) {
      state.speed = Math.max(0, state.speed - PHYSICS.BIKE_BRAKE * dt);
    } else {
      state.speed = Math.max(-PHYSICS.BIKE_REVERSE_SPEED, state.speed - 3.4 * dt);
    }
  } else {
    // 松手自然滑行：滚阻 + 风阻，低速时轻柔停住。
    const drag = (1.15 + 0.024 * state.speed * state.speed) * dt;
    if (Math.abs(state.speed) <= drag) state.speed = 0;
    else state.speed -= Math.sign(state.speed) * drag;
  }

  if (!canSprint && state.speed > PHYSICS.BIKE_CRUISE_SPEED) {
    state.speed = Math.max(PHYSICS.BIKE_CRUISE_SPEED, state.speed - 2.5 * dt);
  }

  if (canSprint && Math.abs(state.speed) > 1.5) {
    state.sprintEnergy = Math.max(0, state.sprintEnergy - 0.092 * dt);
  } else {
    state.sprintEnergy = Math.min(1, state.sprintEnergy + 0.115 * dt);
  }
  state.boosting = canSprint && state.speed > PHYSICS.BIKE_CRUISE_SPEED + 0.2;

  const absSpeed = Math.abs(state.speed);
  if (absSpeed > 0.12 && Math.abs(state.steer) > 0.001) {
    const speedRatio = clamp(absSpeed / PHYSICS.BIKE_SPRINT_SPEED, 0, 1);
    const turnRate = (1.82 - 0.68 * speedRatio) * clamp(absSpeed / 2.2, 0.15, 1);
    // yaw 增大为右转（+X），A/左转 steer<0 则减小。
    state.heading += state.steer * turnRate * dt * Math.sign(state.speed);
  }

  const targetLean = state.steer * clamp(absSpeed / PHYSICS.BIKE_SPRINT_SPEED, 0, 1) * 0.44;
  state.lean += (targetLean - state.lean) * (1 - Math.exp(-8.5 * dt));

  if (input.jumpPressed && state.onGround) {
    state.vz = PHYSICS.BIKE_HOP_SPEED;
    state.onGround = false;
    state.jumpCount = 1;
    state.jumped = true;
  }

  const dirX = Math.sin(state.heading);
  const dirY = Math.cos(state.heading);
  const proposedX = dirX * state.speed * dt;
  const proposedY = dirY * state.speed * dt;
  const result = moveAgainstCollision(state, proposedX, proposedY, PHYSICS.BIKE_RADIUS, collision);
  if (result.hit) {
    state.wallHit = true;
    const progress = result.dx * dirX + result.dy * dirY;
    const intended = state.speed * dt;
    if (Math.abs(intended) < 1e-8 || Math.sign(progress) !== Math.sign(intended) || Math.abs(progress) < 0.012) {
      state.speed = 0;
    } else {
      const retained = Math.max(0, Math.min(1, Math.abs(progress) / Math.abs(intended)));
      state.speed *= retained;
    }
  }

  const groundZ = groundHeight(elevation, state.x, state.y);
  if (state.onGround) {
    state.z = groundZ;
    state.vz = 0;
  } else {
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

  const cadence = state.speed === 0 ? 0 : state.speed / 0.42;
  state.crankAngle += cadence * dt;
  state.wheelAngle += (state.speed / 0.34) * dt;
  state.speedKmh = Math.abs(state.speed) * 3.6;
  return state;
}

export function getBikeSpeedKmh(state) {
  return Math.abs(state?.speed ?? 0) * 3.6;
}
