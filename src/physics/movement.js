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
  CROUCH_SPEED: 2.8,
  PRONE_SPEED: 1.3,
  STAND_HEIGHT: 1.68,
  CROUCH_HEIGHT: 1.20,
  PRONE_HEIGHT: 0.65,
  STAND_EYE_HEIGHT: 1.56,
  CROUCH_EYE_HEIGHT: 1.05,
  PRONE_EYE_HEIGHT: 0.42,
  WALK_ACCEL: 38,
  RUN_ACCEL: 54,
  WALK_DECEL: 40,
  AIR_ACCEL: 9.5,
  JUMP_SPEED: 6.4,
  GRAVITY: -18.5,
  AUTO_FLIGHT_AIR_TIME: 1.6,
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
  CAR_RADIUS: 0.95,
  PLAYER_RADIUS: 0.32,
});

// U-08：多圆近似 OBB 脚印（单车前后双圆 r=0.34m，汽车前后三圆 r=0.95m）
export const BIKE_FOOTPRINTS = Object.freeze([
  Object.freeze({ offset: 0.52, r: 0.34 }),
  Object.freeze({ offset: -0.52, r: 0.34 }),
]);

export const CAR_FOOTPRINTS = Object.freeze([
  Object.freeze({ offset: 1.35, r: 0.95 }),
  Object.freeze({ offset: 0.0, r: 0.95 }),
  Object.freeze({ offset: -1.35, r: 0.95 }),
]);

export const SHUTTLE_FOOTPRINTS = Object.freeze([
  Object.freeze({ offset: 1.95, r: 1.04 }),
  Object.freeze({ offset: 0.0, r: 1.06 }),
  Object.freeze({ offset: -1.95, r: 1.04 }),
]);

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

export function getStanceHeight(stance) {
  if (stance === 'prone') return PHYSICS.PRONE_HEIGHT;
  if (stance === 'crouch') return PHYSICS.CROUCH_HEIGHT;
  return PHYSICS.STAND_HEIGHT;
}

export function getStanceEyeHeight(stance) {
  if (stance === 'prone') return PHYSICS.PRONE_EYE_HEIGHT;
  if (stance === 'crouch') return PHYSICS.CROUCH_EYE_HEIGHT;
  return PHYSICS.STAND_EYE_HEIGHT;
}

export function getStanceSpeed(stance) {
  if (stance === 'prone') return PHYSICS.PRONE_SPEED;
  if (stance === 'crouch') return PHYSICS.CROUCH_SPEED;
  return PHYSICS.WALK_SPEED;
}

export function createPlayerState(x = 0, y = 0, z = 0, heading = 0) {
  return {
    x, y, z,
    vx: 0, vy: 0, vz: 0,
    heading,
    onGround: true,
    jumpCount: 0,
    takeoffZ: z,
    airborneTime: 0,
    stance: 'stand', // 'stand' | 'crouch' | 'prone'
    capsuleHeight: PHYSICS.STAND_HEIGHT,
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

const launchMinSpeed = 6;
const rampGravity = 14;

export function vehicleBlocked(state, collision, footprints = CAR_FOOTPRINTS) {
  if (!collision) return false;
  const sh = Math.sin(state.heading), ch = Math.cos(state.heading);
  return footprints.some(({ offset, r }) => {
    const x = state.x + offset * sh, y = state.y + offset * ch;
    return collision.containsBuilding?.(x, y) || collision.containsWater?.(x, y)
      || collision.resolvePoint?.(x, y, r, ['building', 'water'], state.z, {
        ignoreActors: true, useFullBuildings: true, height: footprints === SHUTTLE_FOOTPRINTS ? 2.3 : 1.6,
      })?.hit;
  });
}

export function rescueVehicle(state, collision, elevation, footprints) {
  const radius = footprints === BIKE_FOOTPRINTS ? 1 : footprints === SHUTTLE_FOOTPRINTS ? 2.4 : 2;
  const heading = Number.isFinite(state.heading) ? state.heading : 0;
  const floor = (x, y) => elevation?.trackHeight?.(x, y) ?? groundHeight(elevation, x, y, 0, 0);
  const safe = collision?.findNearestSafeGround?.(state.x, state.y, radius, {
    allowOutsideBoundary: true,
    accept: (x, y) => !vehicleBlocked({ x, y, heading, z: floor(x, y) }, collision, footprints),
  });
  const x = safe?.x ?? (Number.isFinite(state.x) ? state.x : 0);
  const y = safe?.y ?? (Number.isFinite(state.y) ? state.y : 0);
  const z = floor(x, y);
  const create = footprints === BIKE_FOOTPRINTS ? createBikeState : createCarState;
  Object.assign(state, create(x, y, Number.isFinite(z) ? z : 0, heading));
}

function watchVehicle(state, forward, dt) {
  const speed = Math.abs(state.speed);
  const moved = Math.hypot(state.x - state.watchX, state.y - state.watchY);
  if (state.vehicleStuck && moved < 0.8 && speed < 1.2 && state.onGround) return;
  state.vehicleStuck = false;
  if (!state.onGround || Math.abs(forward) <= 0.1 || moved >= 0.35 || speed >= 0.4) {
    state.watchX = state.x;
    state.watchY = state.y;
    state.stillTime = 0;
  } else {
    state.stillTime += dt;
    if (state.stillTime >= 3 - 1e-8) state.vehicleStuck = true;
  }
}

function stepVehicleHeight(state, forward, dt, collision, elevation, footprints, ghost = false) {
  const { x, y, z, speed, heading } = state;
  state.launched = false;
  state.landed = false;
  const track = elevation?.trackHeight?.(x, y);
  const onTrack = Number.isFinite(track);
  const penetrating = !onTrack && (ghost || state.stuntInvincible)
    && (collision?.containsBuilding?.(x, y) || collision?.containsWater?.(x, y));
  const ref = penetrating || state.stuntInvincible ? 0 : z;
  const ground = (px, py) => groundHeight(elevation, px, py, ref, ref);
  let floor = onTrack ? track : penetrating ? 0.08 : ground(x, y);
  let pitch = 0, lean = 0;
  if (state.onGround && !penetrating && (onTrack || footprints === CAR_FOOTPRINTS)) {
    const s = Math.sin(heading), c = Math.cos(heading);
    const sample = (a, b) => {
      const px = x + a * s + b * c, py = y + a * c - b * s;
      return onTrack ? elevation.trackHeight(px, py) ?? 0 : ground(px, py);
    };
    const front = sample(1, 0), rear = sample(-1, 0);
    pitch = clamp(Math.atan2(front - rear, 2), -0.62, 0.62);
    if (footprints === CAR_FOOTPRINTS) lean = clamp(Math.atan2(sample(0, -1) - sample(0, 1), 2), -0.65, 0.65);
    if (onTrack) {
      floor = Math.max(track, (front + 2 * track + rear) / 4);
      // 连续坡顶在高帧率下每步只下降几厘米，使用前后轮的坡度过零判断。
      if (speed >= launchMinSpeed && state.pitch > 0.11 && pitch <= 0 && track > 1) {
        state.onGround = false;
        state.stuntInvincible = true;
        state.launched = true;
        state.rampLaunchSpeed = speed;
        state.vz = speed * clamp(0.44 + state.pitch * 0.24, 0.46, 0.56);
        state.z = Math.max(z, floor);
      }
    }
  }
  if (state.onGround) {
    if (penetrating) state.z += (floor - z) * Math.min(1, dt * 10);
    else if (floor < z - 0.6) state.onGround = false;
    else state.z = floor;
  }
  if (!state.onGround) {
    state.vz += (state.stuntInvincible ? -rampGravity : PHYSICS.BIKE_GRAVITY) * dt;
    state.z += state.vz * dt;
    if (state.z <= floor && (state.vz <= 0 || onTrack)) {
      state.z = floor;
      state.vz = 0;
      state.onGround = true;
      state.jumpCount = 0;
      state.landed = true;
    } else {
      pitch = clamp(Math.atan2(state.vz, Math.max(Math.abs(speed), 6)), -0.45, 0.42);
    }
  }
  state.airborne = !state.onGround;
  state.pitch += (pitch - state.pitch) * (1 - Math.exp(-16 * dt));
  if (footprints !== BIKE_FOOTPRINTS) state.lean += (lean - state.lean) * (1 - Math.exp(-13 * dt));
  if (state.stuntInvincible && state.onGround) {
    if (!vehicleBlocked(state, collision, footprints)) {
      state.stuntInvincible = false;
      state.escapeTime = 0;
    } else if ((state.escapeTime += dt) >= 1.5) {
      rescueVehicle(state, collision, elevation, footprints);
    }
  }
  if (!Number.isFinite(state.x + state.y + state.z + state.speed + state.heading + state.vz + state.pitch + state.lean)) {
    rescueVehicle(state, collision, elevation, footprints);
  }
  watchVehicle(state, forward, dt);
  state.speedKmh = Math.abs(state.speed) * 3.6;
}

// 同一批接触共用撞前参考速度，避免在密集人群中逐人相乘直至停车。
function pedestrianContact(state, collision, footprints, travel, dt, ghost, isShuttle, rate, limit) {
  state.knockAge += dt;
  if (ghost || state.stuntInvincible) state.knockDebt = 0;
  else if (state.knockAge > 0.35) {
    const remaining = Math.max(0, 1.35 - state.knockAge);
    state.knockDebt *= remaining / Math.min(1, remaining + dt);
  }
  const hits = state.stuntInvincible || !state.onGround || Math.abs(travel) < 1e-6
    ? [] : collision?.collectPedestrians?.(state, footprints, isShuttle, travel) ?? [];
  if (ghost) state.knockedActors = hits;
  else for (const h of hits) {
    if (state.hitActors.length >= 8) break;
    state.hitActors.push(h);
  }
  const speed = Math.abs(state.speed);
  if (hits.length && speed >= 2.2 && !ghost) {
    state.knockRefSpeed = state.knockAge < 4 ? Math.max(speed, state.knockRefSpeed) : speed;
    state.knockDebt = Math.min(limit, state.knockDebt + rate * (hits.length + 1) / 2);
    state.knockAge = 0;
  }
  state.knockHold = Math.max(0, 0.35 - state.knockAge);
  const debt = state.knockDebt;
  if (debt > 0) {
    const ref = state.knockRefSpeed;
    const cap = Math.max(ref * (1 - debt), Math.min(ref, 5.7));
    state.speed = Math.sign(state.speed) * Math.min(speed, cap);
  }
}

function vehicleMotion(x, y) {
  return {
    vz: 0, onGround: true, airborne: false, pitch: 0, lean: 0, rampLaunchSpeed: 0,
    stuntInvincible: false, escapeTime: 0, launched: false, landed: false,
    watchX: x, watchY: y, stillTime: 0, vehicleStuck: false,
    knockDebt: 0, knockRefSpeed: 0, knockHold: 0, knockAge: 4, knockedActors: [],
  };
}

export function createBikeState(x = 0, y = 0, z = 0, heading = 0) {
  return {
    x, y, z,
    speed: 0,
    heading,
    ...vehicleMotion(x, y),
    steer: 0,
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
    speedKmh: 0,
  };
}

export function createCarState(x = 0, y = 0, z = 0, heading = 0) {
  return {
    x, y, z,
    speed: 0,
    heading,
    ...vehicleMotion(x, y),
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
  const blockTypes = options.allowWaterEntry ? ['building'] : ['building', 'water'];
  const result = (options.footprints && typeof collision.moveMultiCircle === 'function')
    ? collision.moveMultiCircle(startX, startY, dx, dy, state.heading ?? 0, options.footprints, blockTypes, state.z ?? 0, options)
    : collision.moveCircle(startX, startY, dx, dy, radius, blockTypes, state.z ?? 0, options);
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
    state.stance = 'stand';
    state.capsuleHeight = PHYSICS.STAND_HEIGHT;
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
    state.airborneTime = 0;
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
      const deck = collision?.sampleVehicleDeckHeight?.(state.x, state.y);
      landingZ = Math.max(Number.isFinite(roof) ? roof : -Infinity, Number.isFinite(elevZ) ? elevZ : -Infinity,
        Number.isFinite(deck) && deck <= prevZ + 0.55 ? deck : -Infinity);
      if (!Number.isFinite(landingZ)) landingZ = 0;
    }
    if (Number.isFinite(landingZ) && !flyUp && state.z <= landingZ + 0.14 && (flyDown || prevZ > landingZ + 0.18)) {
      state.z = landingZ;
      state.vz = 0;
      state.onGround = true;
      state.jumpCount = 0;
      state.takeoffZ = landingZ;
      state.flying = false;
      state.onVehicleDeck = landingZ === collision?.sampleVehicleDeckHeight?.(state.x, state.y);
      state.flightExited = true;
      state.landed = true;
      // P2-15：室外飞行落地若困入非开放封闭建筑空壳（z < 2.0），自动推出至最近安全地面
      if (!options.indoorFloorSampler && state.z < 2.0 && collision && typeof collision.containsBuilding === 'function') {
        const hitBld = collision.containsBuilding(state.x, state.y);
        const isOpen = hitBld && (options.enterableIds?.has(hitBld.siteId) || options.enterableIds?.has(hitBld.id));
        if (hitBld && !isOpen) {
          const safe = collision.findNearestSafeGround(state.x, state.y, 0.85, { allowOutsideBoundary: true });
          if (safe) {
            state.x = safe.x;
            state.y = safe.y;
            const safeZ = elevation ? groundHeight(elevation, safe.x, safe.y, 0, 0) : 0;
            state.z = Number.isFinite(safeZ) ? safeZ : 0;
            state.takeoffZ = state.z;
          }
        }
      }
    }
    state.actualSpeed = Math.hypot(state.vx, state.vy);
    state.run = running && moving;
    return state;
  }

  const stance = state.stance === 'prone' ? 'prone' : (state.stance === 'crouch' ? 'crouch' : 'stand');
  state.stance = stance;
  state.capsuleHeight = getStanceHeight(stance);
  const canRunNow = running && stance === 'stand';
  const maxSpeed = canRunNow ? PHYSICS.RUN_SPEED : getStanceSpeed(stance);
  const targetVx = dirX * maxSpeed;
  const targetVy = dirY * maxSpeed;

  const accel = state.onGround
    ? (moving ? (canRunNow ? PHYSICS.RUN_ACCEL : PHYSICS.WALK_ACCEL) : PHYSICS.WALK_DECEL)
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
      state.stance = 'stand';
      state.capsuleHeight = PHYSICS.STAND_HEIGHT;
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
  if (isAirborne) {
    state.airborneTime = (Number.isFinite(state.airborneTime) ? state.airborneTime : 0) + dt;
  } else {
    state.airborneTime = 0;
  }
  // Round 9 Stage 2 (#4)：玩家步行跳过低矮装饰灌丛圆形空气墙（NPC 与停放车队仍严格避让灌丛），彻底消除 23 号公寓等门口草丛空气墙
  const moveOpts = isAirborne
    ? { ...options, excludeLayer: options.excludeLayer ?? 'bush', skipRailings: true, allowWaterEntry: Boolean(options.allowJumpIntoWater), takeoffZ: state.takeoffZ, height: state.capsuleHeight }
    : { ...options, excludeLayer: options.excludeLayer ?? 'bush', height: state.capsuleHeight };
  moveOpts.playerDeck = !options.indoorFloorSampler;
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
  const canAutoFly = !options.forbidAutoFlight && isAirborne && !state.flying
    && state.airborneTime >= PHYSICS.AUTO_FLIGHT_AIR_TIME;
  const takeoff = Number.isFinite(state.takeoffZ) ? state.takeoffZ : prevZ;
  let enterFlight = false;
  if (typeof options.indoorFloorSampler === 'function') {
    const curFloorZ = Number.isFinite(options.floorZ) ? options.floorZ : 0;
    const sampled = options.indoorFloorSampler(state.x, state.y, state.z, prevZ);
    const prevSampled = options.indoorFloorSampler(prevX, prevY, prevZ, prevZ);
    // 1) 仅当站在本层低矮家具/书车上（z <= curFloorZ + 1.15）且前方是本层平地（|sampled - curFloorZ| <= 0.32）才允许直接走下，
    //    严禁在宿舍/教学楼楼梯上行至半层以上时误触发，彻底封堵贴楼梯栏杆一侧直接踩空跌落（#10）！
    const steppingOffPropToFloor = Number.isFinite(sampled)
      && state.z > curFloorZ + 0.35
      && state.z <= curFloorZ + 1.15
      && Math.abs(sampled - curFloorZ) <= 0.32;
    // 2) 仅在「贴地行走未起跳」时保留防误坠保护（单帧侧向跌落 > 0.68m 即拦截，正常下梯每步 <= 0.32m 丝滑通行）；
    //    起跳/空中越过任何建筑或楼梯护栏绝不空气墙回拉，直接进入飞行模式！
    const missingHighFloor = !isAirborne && !steppingOffPropToFloor && state.z > 2.0 && Number.isFinite(prevSampled) && !Number.isFinite(sampled);
    const stairSideDrop = !isAirborne && !steppingOffPropToFloor && state.onGround && state.z > 0.55 && Number.isFinite(prevSampled) && (!Number.isFinite(sampled) || sampled < state.z - 0.68);
    if (missingHighFloor || stairSideDrop) {
      state.x = prevX;
      state.y = prevY;
      state.vx = 0;
      state.vy = 0;
      groundZ = state.z;
    } else {
      groundZ = Number.isFinite(sampled) ? sampled : (isAirborne ? 0 : curFloorZ);
    }
    if (canAutoFly && !steppingOffPropToFloor && (state.jumpCount > 0 || state.vz < -2.5)) {
      enterFlight = Number.isFinite(sampled)
        ? takeoff - sampled > 1.25 && state.z > sampled + 1.0
        : state.z > 1.35;
    }
  } else if (Number.isFinite(options.floorZ)) {
    groundZ = options.floorZ;
  } else {
    groundZ = groundHeight(elevation, state.x, state.y, state.z, prevZ);
    const deck = collision?.sampleVehicleDeckHeight?.(state.x, state.y);
    const leavingDeck = state.onVehicleDeck;
    if (Number.isFinite(deck) && deck <= state.z + (leavingDeck ? 0.85 : 0.14)) groundZ = Math.max(groundZ, deck);
    state.onVehicleDeck = groundZ === deck;
    // 仅保护低台阶和护栏。屋顶边缘允许走落，由下方通用重力与滞空计时接管。
    if (!leavingDeck && state.onGround && !input.jumpPressed && state.z > 1.25 && state.z < 3.8 && groundZ < state.z - 0.95) {
      state.x = prevX;
      state.y = prevY;
      state.vx = 0;
      state.vy = 0;
      groundZ = state.z;
    } else {
      enterFlight = canAutoFly && takeoff - groundZ > 1.25 && state.z > groundZ + 1.0;
    }
  }

  if (enterFlight) {
    state.flying = true;
    state.flightEntered = true;
    state.onGround = false;
    state.airborneTime = 0;
    state.vz = Math.max(0, state.vz * 0.25);
    state.actualSpeed = Math.hypot(state.vx, state.vy);
    state.run = running && moving;
    return state;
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
      state.airborneTime = 0;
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
      state.airborneTime = 0;
      state.landed = true;
    }
  }

  state.actualSpeed = Math.hypot(state.vx, state.vy);
  state.run = canRunNow && moving;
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
  state.knockedActors = [];
  if (!dt) return state;
  const flying = state.stuntInvincible && !state.onGround;
  const airHeading = state.heading;

  const isEbike = Boolean(input.isEbike);
  const customMaxMs = Number.isFinite(input.maxSpeedKmh) ? (input.maxSpeedKmh / 3.6) : null;
  const cruiseSpeed = isEbike ? (customMaxMs ? customMaxMs * 0.78 : PHYSICS.EBIKE_CRUISE_SPEED) : PHYSICS.BIKE_CRUISE_SPEED;
  const sprintSpeed = isEbike ? (customMaxMs ?? PHYSICS.EBIKE_SPRINT_SPEED) : PHYSICS.BIKE_SPRINT_SPEED;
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

  if (forward > 0.05 && state.speed <= cap) {
    if (state.speed < 0) state.speed = Math.min(0, state.speed + PHYSICS.BIKE_BRAKE * dt);
    else {
      const accel = canSprint ? sprintAccel : baseAccel;
      const launchBoost = state.speed < 3.0 ? 1.45 : 1.0;
      state.speed = Math.min(cap, state.speed + accel * launchBoost * dt);
    }
  } else if (forward < -0.05) {
    if (state.speed > 0.25) state.speed = Math.max(0, state.speed - PHYSICS.BIKE_BRAKE * dt);
    else state.speed = Math.max(-PHYSICS.BIKE_REVERSE_SPEED, state.speed - 11.0 * dt);
  } else if (forward <= 0.05) {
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

  if (flying) {
    state.speed = state.rampLaunchSpeed;
    state.heading = airHeading;
  }
  const dirX = Math.sin(state.heading);
  const dirY = Math.cos(state.heading);
  const travel = state.speed * dt;
  const result = moveAgainstCollision(state, dirX * travel, dirY * travel, 0.34, state.stuntInvincible ? null : collision, {
    height: 1.55, knockPedestrians: true, vehicleZ: state.z,
    footprints: BIKE_FOOTPRINTS,
  });
  if (result.hit) {
    state.wallHit = true;
    const prevSpeed = Math.abs(state.speed);
    const [nx, ny] = result.normal ?? [0, 0];
    const nLen = Math.hypot(nx, ny);
    if (nLen > 1e-4) {
      const ux = nx / nLen, uy = ny / nLen;
      const vn = (dirX * state.speed) * ux + (dirY * state.speed) * uy;
      // P2-14：仅当速度朝障碍推进（vn < 0）时才削减速度，倒车/脱困（vn >= 0）绝不清零粘死！
      if (vn < 0) {
        if (vn < -1.5) state.impactStrength = Math.min(1, -vn / 11);
        const align = Math.abs(dirX * ux + dirY * uy);
        if (align > 0.72) state.speed *= 0.2;
        else state.speed *= Math.max(0.35, 1 - align * 0.65);
      }
    } else if (prevSpeed > 1.5) {
      state.speed *= 0.35;
    }
  }

  pedestrianContact(state, collision, BIKE_FOOTPRINTS, travel, dt, false, false, isEbike ? 0.14 : 0.18, isEbike ? 0.30 : 0.35);
  stepVehicleHeight(state, forward, dt, collision, elevation, BIKE_FOOTPRINTS);
  if (!isEbike) state.crankAngle += (state.speed === 0 ? 0 : state.speed / 0.42) * dt;
  state.wheelAngle += (state.speed / 0.34) * dt;
  return state;
}

/** 校园汽车物理：阿克曼转向、爽快提速、Shift 加速至 75 km/h、精确 OBB/BVH 碰撞。 */
export function stepCar(state, input = {}, dtRaw = 1 / 60, collision = null, elevation = null) {
  const dt = constrainDt(dtRaw);
  state.wallHit = false;
  state.impactStrength = 0;
  state.hitActors = [];
  state.knockedActors = [];
  if (!dt) return state;
  const flying = state.stuntInvincible && !state.onGround;
  const airHeading = state.heading;
  const footprints = input.isShuttle ? SHUTTLE_FOOTPRINTS : CAR_FOOTPRINTS;

  const forward = clamp1(input.forward ?? 0);
  const steerInput = clamp1(input.steer ?? 0);
  const wantsSprint = Boolean(input.run);
  state.steer += (steerInput - state.steer) * (1 - Math.exp(-9.5 * dt));
  if (Math.abs(state.steer) < 0.002) state.steer = 0;

  const isShuttle = Boolean(input.isShuttle);
  const customMaxMs = Number.isFinite(input.maxSpeedKmh) ? (input.maxSpeedKmh / 3.6) : null;
  const baseMax = isShuttle ? 9.2 : (customMaxMs ? customMaxMs * 0.78 : PHYSICS.CAR_MAX_SPEED);
  const sprintMax = isShuttle ? 13.2 : (customMaxMs ?? PHYSICS.CAR_SPRINT_SPEED);
  const cap = wantsSprint ? sprintMax : baseMax;
  const accel = isShuttle
    ? (wantsSprint ? 9.5 : 6.8)
    : (wantsSprint ? PHYSICS.CAR_SPRINT_ACCEL : PHYSICS.CAR_ACCEL);
  state.braking = forward < -0.05 && state.speed > 0.3;
  state.boosting = wantsSprint && forward > 0.05 && state.speed > baseMax * 0.72;

  if (forward > 0.05 && state.speed <= cap) {
    if (state.speed < 0) state.speed = Math.min(0, state.speed + PHYSICS.CAR_BRAKE * dt);
    else state.speed = Math.min(cap, state.speed + accel * dt);
  } else if (forward < -0.05) {
    if (state.speed > 0.3) state.speed = Math.max(0, state.speed - PHYSICS.CAR_BRAKE * dt);
    else state.speed = Math.max(-PHYSICS.CAR_REVERSE_SPEED, state.speed - 12.0 * dt);
  } else if (forward <= 0.05) {
    const drag = (1.8 + 0.028 * state.speed * state.speed) * dt;
    if (Math.abs(state.speed) <= drag) state.speed = 0;
    else state.speed -= Math.sign(state.speed) * drag;
  }

  if (!wantsSprint && state.speed > baseMax) {
    state.speed = Math.max(baseMax, state.speed - 4.0 * dt);
  }

  const absSpeed = Math.abs(state.speed);
  if (absSpeed > 0.15 && Math.abs(state.steer) > 0.001) {
    const steerFactor = isShuttle ? 1.15 : 1.42;
    const turnScale = clamp(absSpeed / 3.2, 0.25, 1) * (steerFactor - 0.34 * clamp(absSpeed / sprintMax, 0, 1));
    state.heading += state.steer * turnScale * dt * Math.sign(state.speed);
  }

  if (flying) {
    state.speed = state.rampLaunchSpeed;
    state.heading = airHeading;
  }
  const dirX = Math.sin(state.heading);
  const dirY = Math.cos(state.heading);
  const ghost = isShuttle ? input.invincible !== false : Boolean(input.invincible);
  const skip = ghost || state.stuntInvincible;
  const travel = state.speed * dt;
  state.actorHit = state.boundaryHit = state.waterHit = false;
  const result = moveAgainstCollision(state, dirX * travel, dirY * travel,
    isShuttle ? 1.06 : PHYSICS.CAR_RADIUS, skip ? null : collision, {
      height: isShuttle ? 2.3 : 1.6, useBvh: true, useFullBuildings: true,
      solidActors: true, knockPedestrians: true, vehicleZ: state.z, footprints,
    });
  if (result.hit) {
    state.wallHit = true;
    const [nx, ny] = result.normal ?? [0, 0];
    const nLen = Math.hypot(nx, ny);
    if (nLen > 1e-4) {
      const ux = nx / nLen, uy = ny / nLen;
      const vn = (dirX * state.speed) * ux + (dirY * state.speed) * uy;
      // P2-14：仅当速度指向障碍内部（vn < 0）时衰减车速，倒车脱困不受阻粘死
      if (vn < 0) {
        if (vn < -1.8) state.impactStrength = Math.min(1, -vn / 14);
        const align = Math.abs(dirX * ux + dirY * uy);
        if (align > 0.72) state.speed = 0;
        else state.speed *= Math.max(0.25, 1 - align * 0.75);
      }
    } else {
      state.speed *= 0.2;
    }
  }

  pedestrianContact(state, collision, footprints, travel, dt, ghost, isShuttle, 0.10, 0.25);
  stepVehicleHeight(state, forward, dt, collision, elevation, footprints, ghost);
  return state;
}

export function getBikeSpeedKmh(state) {
  return Math.abs(state?.speed ?? 0) * 3.6;
}

/**
 * Round 6 (U-21 / Bugfix)：全新游泳模式物理步进（常规 2.6 m/s，Shift 加速 4.2 m/s）。
 * - 严格约束在天然湖泊/游泳馆水域内缩安全边界内，彻底禁止人物走出水域仍在游泳
 * - 前进自由泳吃水抬高至水面层（-0.38m）完整展现手脚全身划水细节，静止平滑沉至踩水深度（-0.86m）
 * - 游到水域边界并继续朝岸前进 >= 0.12s 时立即置 state.swimAutoExit = true 触发顺滑上岸
 */
export function stepSwim(state, input, dtRaw, pool, pointInPolyFn = null, closestPointFn = null) {
  const dt = Math.min(Number(dtRaw) || 0, 0.05);
  state.swimAutoExit = false;
  if (!dt || !pool) return state;

  let forward = clamp1(input?.forward ?? 0);
  let strafe = clamp1(input?.strafe ?? 0);
  const mag = Math.hypot(forward, strafe);
  if (mag > 1) { forward /= mag; strafe /= mag; }
  const sprint = Boolean(input?.run);
  const yaw = Number.isFinite(input?.yaw) ? input.yaw : state.heading;
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  const dirX = sy * forward + cy * strafe;
  const dirY = cy * forward - sy * strafe;
  const moving = Math.hypot(dirX, dirY) > 0.01;

  const maxSpeed = sprint ? 4.2 : 2.6;
  const targetVx = dirX * maxSpeed;
  const targetVy = dirY * maxSpeed;
  const accel = moving ? 8.5 : 6.0;
  const maxD = accel * dt;
  const dvx = targetVx - (state.vx ?? 0);
  const dvy = targetVy - (state.vy ?? 0);
  const dvLen = Math.hypot(dvx, dvy);
  if (dvLen <= maxD || dvLen < 1e-9) {
    state.vx = targetVx;
    state.vy = targetVy;
  } else {
    state.vx = (state.vx ?? 0) + (dvx / dvLen) * maxD;
    state.vy = (state.vy ?? 0) + (dvy / dvLen) * maxD;
  }
  if (moving) state.heading = dampAngle(state.heading, Math.atan2(dirX, dirY), 10, dt);

  const edgeInset = 0.42;
  const isStrictlyInWater = (x, y) => {
    if (typeof pointInPolyFn === 'function' && !pointInPolyFn(x, y, pool.polygon)) return false;
    if (typeof closestPointFn === 'function') {
      const edge = closestPointFn(x, y, pool.polygon);
      if (edge && edge.distance < edgeInset) return false;
    }
    return true;
  };

  const nx = state.x + state.vx * dt;
  const ny = state.y + state.vy * dt;
  if (isStrictlyInWater(nx, ny)) {
    state.x = nx;
    state.y = ny;
    state.swimPushEdgeTime = 0;
  } else {
    // 贴近水域边缘：单轴微滑并计时；只要玩家继续朝岸边前进 >= 0.12s 即立刻顺滑上岸
    const inX = isStrictlyInWater(nx, state.y);
    const inY = isStrictlyInWater(state.x, ny);
    if (inX) state.x = nx;
    if (inY) state.y = ny;
    if (moving) {
      state.swimPushEdgeTime = (state.swimPushEdgeTime ?? 0) + dt;
      if (state.swimPushEdgeTime >= 0.12) {
        state.swimAutoExit = true;
        state.swimPushEdgeTime = 0;
      }
    }
  }

  // 前进自由泳抬升身体齐水面（-0.38m），静止平滑过渡回踩水深度（-0.86m）
  const targetDraft = moving ? 0.38 : 0.86;
  const targetZ = (pool.waterZ ?? -0.18) - targetDraft;
  state.z = Number.isFinite(state.z) ? state.z + (targetZ - state.z) * Math.min(1, dt * 8) : targetZ;
  state.vz = 0;
  state.onGround = false;
  state.actualSpeed = Math.hypot(state.vx, state.vy);
  state.run = sprint && moving;
  return state;
}
