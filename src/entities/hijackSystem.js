/**
 * Round 4 / Round 5 (R5-EX4)：对标 GTA 风格的抢车动作演出协调器。
 * - 单车 / 电动车 / 小白（0.72s 两段式）：冲至车侧猛拽下车 → 跨上/坐入驾驶位接管。
 * - 小轿车（1.15s 三段式电影演出）：
 *   阶段 1 (0.00s–0.28s)：冲至左前车门外侧，伸手猛拉门把手将左前门弹开至 68°（金属锁扣声）；
 *   阶段 2 (0.28s–0.72s)：探身进入驾驶室强行横拖车主出车外并侧摔倒地翻滚（闷响/震屏/尘土特效）；
 *   阶段 3 (0.72s–1.15s)：跨入驾驶位坐稳并甩手关回左前车门（关门砰声 + 引擎轰鸣起步）。
 */

export const HIJACK_DURATION = 0.72;
export const HIJACK_YANK_END = 0.38;

export const CAR_HIJACK_DURATION = 1.15;
export const CAR_OPEN_END = 0.28;
export const CAR_YANK_END = 0.72;
export const CAR_DOOR_MAX_ANGLE = 1.18; // ~68°

export const RECLAIM_DURATION = 0.78;
export const CAR_RECLAIM_DURATION = 1.05;
export const RECLAIM_EMPTY_DURATION = 0.52;

export class HijackOrchestrator {
  constructor() {
    this.active = null;
  }

  isActive() {
    return Boolean(this.active);
  }

  getMode() {
    return this.active?.mode ?? null;
  }

  /**
   * 启动一次 GTA 抢车演出（玩家抢 NPC 的车）。
   */
  start({
    vehicleKind = 'bike',
    vehicleName = '车辆',
    vehiclePos,
    playerStart,
    victimNpc = null,
    payload = null,
    onImpact = null,
    onDoorOpen = null,
    onDoorClose = null,
    onDoorAngle = null,
    onComplete = null,
  } = {}) {
    if (!vehiclePos || this.active) return null;
    const heading = Number(vehiclePos.heading) || 0;
    const isCar = vehicleKind === 'car';
    // 驾驶位在车辆左侧（局部 -X）：世界左方向 = (-cos(h), +sin(h))，车头前向 = (sin(h), cos(h))
    const leftX = -Math.cos(heading);
    const leftY = Math.sin(heading);
    const fwdX = Math.sin(heading);
    const fwdY = Math.cos(heading);

    const doorOffset = vehicleKind === 'shuttle' ? 1.55 : isCar ? 1.44 : 0.78;
    const doorFwd = isCar ? -0.18 : 0;
    const leanOffset = isCar ? 1.06 : doorOffset;
    const ejectDist = vehicleKind === 'shuttle' ? 2.85 : isCar ? 3.05 : 1.75;

    const doorSpot = {
      x: vehiclePos.x + leftX * doorOffset + fwdX * doorFwd,
      y: vehiclePos.y + leftY * doorOffset + fwdY * doorFwd,
      z: vehiclePos.z ?? 0,
    };
    const leanSpot = {
      x: vehiclePos.x + leftX * leanOffset + fwdX * 0.04,
      y: vehiclePos.y + leftY * leanOffset + fwdY * 0.04,
      z: vehiclePos.z ?? 0,
    };
    const ejectSpot = {
      x: vehiclePos.x + leftX * ejectDist - fwdX * (isCar ? 0.82 : 0.55),
      y: vehiclePos.y + leftY * ejectDist - fwdY * (isCar ? 0.82 : 0.55),
      z: vehiclePos.z ?? 0,
    };
    const seatSpot = {
      x: vehiclePos.x + leftX * (isCar ? 0.36 : 0) + fwdX * (isCar ? 0.08 : 0),
      y: vehiclePos.y + leftY * (isCar ? 0.36 : 0) + fwdY * (isCar ? 0.08 : 0),
      z: vehiclePos.z ?? 0,
    };

    this.active = {
      mode: 'hijack',
      locksPlayer: true,
      vehicleKind,
      vehicleName,
      isCar,
      vehiclePos: { x: vehiclePos.x, y: vehiclePos.y, z: vehiclePos.z ?? 0, heading },
      playerStart: { x: playerStart?.x ?? doorSpot.x, y: playerStart?.y ?? doorSpot.y, z: playerStart?.z ?? (vehiclePos.z ?? 0) },
      doorSpot,
      leanSpot,
      seatSpot,
      ejectSpot,
      leftX,
      leftY,
      victimNpc,
      victimStart: victimNpc ? { x: victimNpc.x, y: victimNpc.y, z: victimNpc.z ?? (vehiclePos.z ?? 0) } : null,
      payload,
      elapsed: 0,
      duration: isCar ? CAR_HIJACK_DURATION : HIJACK_DURATION,
      doorAngle: 0,
      doorOpenTriggered: false,
      doorCloseTriggered: false,
      impactTriggered: false,
      onImpact,
      onDoorOpen,
      onDoorClose,
      onDoorAngle,
      onComplete,
    };

    if (!isCar && typeof onImpact === 'function') {
      this.active.impactTriggered = true;
      onImpact(this.active);
    }
    return this.active;
  }

  /**
   * Round 6 (R6-EX1)：受害 NPC 追上被抢车辆后触发反向夺回演出。
   * - occupied=true：NPC 冲到车门将玩家强行拽下车摔退并自己上车开走（锁定玩家至落地）
   * - occupied=false：玩家已弃车，NPC 冲到空车旁迅速重新骑/开走（不锁定玩家自由移动）
   */
  startReclaim({
    vehicleKind = 'bike',
    vehicleName = '车辆',
    vehiclePos,
    npc,
    occupied = true,
    playerEjectSpot = null,
    driverFit = null,
    payload = null,
    onImpact = null,
    onDoorOpen = null,
    onDoorClose = null,
    onDoorAngle = null,
    onComplete = null,
  } = {}) {
    if (!vehiclePos || !npc || this.active) return null;
    const heading = Number(vehiclePos.heading) || 0;
    const isCar = vehicleKind === 'car';
    const leftX = -Math.cos(heading);
    const leftY = Math.sin(heading);
    const fwdX = Math.sin(heading);
    const fwdY = Math.cos(heading);
    const rightX = Math.cos(heading);
    const rightY = -Math.sin(heading);

    const doorOffset = vehicleKind === 'shuttle' ? 1.55 : isCar ? 1.44 : 0.82;
    const ejectDist = vehicleKind === 'shuttle' ? 2.85 : isCar ? 3.15 : 1.95;

    const doorSpot = {
      x: vehiclePos.x + leftX * doorOffset - fwdX * (isCar ? 0.14 : 0),
      y: vehiclePos.y + leftY * doorOffset - fwdY * (isCar ? 0.14 : 0),
      z: vehiclePos.z ?? 0,
    };
    const seatSpot = isCar && driverFit
      ? {
          x: vehiclePos.x + driverFit.seatX * rightX + driverFit.seatY * fwdX,
          y: vehiclePos.y + driverFit.seatX * rightY + driverFit.seatY * fwdY,
          z: (vehiclePos.z ?? 0) + driverFit.seatZ,
        }
      : {
          x: vehiclePos.x + leftX * (isCar ? 0.34 : 0),
          y: vehiclePos.y + leftY * (isCar ? 0.34 : 0),
          z: vehiclePos.z ?? 0,
        };
    const ejectSpot = playerEjectSpot ?? {
      x: vehiclePos.x + leftX * ejectDist - fwdX * (isCar ? 0.72 : 0.45),
      y: vehiclePos.y + leftY * ejectDist - fwdY * (isCar ? 0.72 : 0.45),
      z: vehiclePos.z ?? 0,
    };

    const duration = !occupied
      ? RECLAIM_EMPTY_DURATION
      : (isCar ? CAR_RECLAIM_DURATION : RECLAIM_DURATION);

    this.active = {
      mode: occupied ? 'reclaim_player' : 'reclaim_empty',
      occupied: Boolean(occupied),
      locksPlayer: Boolean(occupied),
      vehicleKind,
      vehicleName,
      isCar,
      driverFit: driverFit ?? null,
      vehiclePos: { x: vehiclePos.x, y: vehiclePos.y, z: vehiclePos.z ?? 0, heading },
      playerStart: { ...seatSpot },
      doorSpot,
      leanSpot: doorSpot,
      seatSpot,
      ejectSpot,
      leftX,
      leftY,
      victimNpc: npc,
      victimStart: { x: npc.x, y: npc.y, z: npc.z ?? (vehiclePos.z ?? 0) },
      payload,
      elapsed: 0,
      duration,
      doorAngle: 0,
      doorOpenTriggered: false,
      doorCloseTriggered: false,
      impactTriggered: false,
      onImpact,
      onDoorOpen,
      onDoorClose,
      onDoorAngle,
      onComplete,
    };

    if (!isCar && typeof onImpact === 'function') {
      this.active.impactTriggered = true;
      onImpact(this.active);
    }
    return this.active;
  }

  cancel() {
    const prev = this.active;
    if (prev && typeof prev.onDoorAngle === 'function') {
      try { prev.onDoorAngle(0); } catch { /* ignore */ }
    }
    this.active = null;
    return prev;
  }

  /**
   * 推进抢车演出一帧，返回当前玩家姿态、车门角度与是否完成。
   */
  update(dtRaw) {
    const s = this.active;
    if (!s) return { active: false, done: false, doorAngle: 0 };
    const dt = Math.min(0.05, Math.max(0, Number(dtRaw) || 0));
    s.elapsed += dt;
    const t = Math.min(1, s.elapsed / s.duration);

    let px, py, pz, playerHeading, playerPose;
    let doorAngle = 0;

    if (s.mode === 'reclaim_player' || s.mode === 'reclaim_empty') {
      const npc = s.victimNpc;
      if (s.mode === 'reclaim_empty') {
        const k = 1 - Math.pow(1 - t, 2.4);
        if (npc && s.victimStart) {
          npc.x = s.victimStart.x + (s.seatSpot.x - s.victimStart.x) * k;
          npc.y = s.victimStart.y + (s.seatSpot.y - s.victimStart.y) * k;
          npc.z = s.seatSpot.z;
          npc.heading = s.vehiclePos.heading;
          npc.hijackPose = s.isCar ? 'car_board' : 'hijacking';
        }
        if (s.isCar) {
          if (!s.doorOpenTriggered && t >= 0.08) {
            s.doorOpenTriggered = true;
            s.onDoorOpen?.(s);
          }
          doorAngle = t < 0.55
            ? CAR_DOOR_MAX_ANGLE * Math.min(1, t / 0.45)
            : CAR_DOOR_MAX_ANGLE * Math.max(0, 1 - (t - 0.55) / 0.42);
          if (!s.doorCloseTriggered && t >= 0.85) {
            s.doorCloseTriggered = true;
            s.onDoorClose?.(s);
          }
          s.doorAngle = doorAngle;
          s.onDoorAngle?.(doorAngle);
        }
      } else {
        // NPC 追上并强行将玩家拽下车夺回载具
        const openEnd = s.isCar ? 0.24 : 0.22;
        const yankEnd = s.isCar ? 0.68 : 0.64;
        if (t <= openEnd) {
          const p1 = Math.min(1, t / openEnd);
          const k = 1 - Math.pow(1 - p1, 2.5);
          if (npc && s.victimStart) {
            npc.x = s.victimStart.x + (s.doorSpot.x - s.victimStart.x) * k;
            npc.y = s.victimStart.y + (s.doorSpot.y - s.victimStart.y) * k;
            npc.z = s.doorSpot.z;
            npc.heading = Math.atan2(s.vehiclePos.x - s.doorSpot.x, s.vehiclePos.y - s.doorSpot.y);
            npc.hijackPose = s.isCar ? 'car_open_door' : 'hijacking';
          }
          px = s.playerStart.x;
          py = s.playerStart.y;
          pz = s.playerStart.z;
          playerHeading = s.vehiclePos.heading;
          playerPose = 'yanked';
          if (s.isCar) {
            if (!s.doorOpenTriggered && p1 >= 0.2) {
              s.doorOpenTriggered = true;
              s.onDoorOpen?.(s);
            }
            doorAngle = CAR_DOOR_MAX_ANGLE * k;
          }
        } else if (t <= yankEnd) {
          const p2 = Math.max(0, Math.min(1, (t - openEnd) / (yankEnd - openEnd)));
          if (!s.impactTriggered) {
            s.impactTriggered = true;
            s.onImpact?.(s);
          }
          const pullEase = 1 - Math.pow(1 - p2, 2.2);
          const hopZ = Math.sin(p2 * Math.PI) * (s.isCar ? 0.42 : 0.28);
          px = s.playerStart.x + (s.ejectSpot.x - s.playerStart.x) * pullEase;
          py = s.playerStart.y + (s.ejectSpot.y - s.playerStart.y) * pullEase;
          pz = s.ejectSpot.z + hopZ;
          playerHeading = Math.atan2(s.vehiclePos.x - s.ejectSpot.x, s.vehiclePos.y - s.ejectSpot.y) + (1 - p2) * 0.55;
          playerPose = p2 > 0.35 ? 'yanked_fall' : 'yanked';
          if (npc) {
            npc.x = s.doorSpot.x;
            npc.y = s.doorSpot.y;
            npc.z = s.doorSpot.z;
            npc.heading = Math.atan2(s.vehiclePos.x - s.doorSpot.x, s.vehiclePos.y - s.doorSpot.y);
            npc.hijackPose = s.isCar ? 'car_yank' : 'hijacking';
          }
          if (s.isCar) doorAngle = CAR_DOOR_MAX_ANGLE;
        } else {
          const p3 = Math.max(0, Math.min(1, (t - yankEnd) / (1 - yankEnd)));
          const boardK = p3 * p3 * (3 - 2 * p3);
          px = s.ejectSpot.x;
          py = s.ejectSpot.y;
          pz = s.ejectSpot.z;
          playerHeading = Math.atan2(s.vehiclePos.x - s.ejectSpot.x, s.vehiclePos.y - s.ejectSpot.y);
          playerPose = p3 < 0.6 ? 'yanked_fall' : 'exhausted';
          if (npc) {
            npc.x = s.doorSpot.x + (s.seatSpot.x - s.doorSpot.x) * boardK;
            npc.y = s.doorSpot.y + (s.seatSpot.y - s.doorSpot.y) * boardK;
            npc.z = s.doorSpot.z + (s.seatSpot.z - s.doorSpot.z) * boardK;
            npc.heading = s.vehiclePos.heading;
            npc.hijackPose = s.isCar ? 'car_board' : 'hijacking';
            if (s.isCar && s.driverFit?.scale && npc.character?.root) {
              npc.character.root.scale.setScalar(1.0 + (s.driverFit.scale - 1.0) * boardK);
            }
          }
          if (s.isCar) {
            const closeK = Math.max(0, Math.min(1, (p3 - 0.22) / 0.72));
            doorAngle = CAR_DOOR_MAX_ANGLE * (1 - closeK * closeK);
            if (!s.doorCloseTriggered && closeK >= 0.75) {
              s.doorCloseTriggered = true;
              s.onDoorClose?.(s);
            }
          }
        }
        if (s.isCar) {
          s.doorAngle = doorAngle;
          s.onDoorAngle?.(doorAngle);
        }
      }
    } else if (s.isCar) {
      // 小轿车三段式电影演出：0.00-0.28 开门 -> 0.28-0.72 拽人倒地 -> 0.72-1.15 上车关门
      if (s.elapsed <= CAR_OPEN_END) {
        const p1 = Math.min(1, s.elapsed / CAR_OPEN_END);
        const moveK = 1 - Math.pow(1 - p1, 3);
        px = s.playerStart.x + (s.doorSpot.x - s.playerStart.x) * moveK;
        py = s.playerStart.y + (s.doorSpot.y - s.playerStart.y) * moveK;
        pz = s.doorSpot.z;
        playerHeading = Math.atan2(s.vehiclePos.x - s.doorSpot.x, s.vehiclePos.y - s.doorSpot.y);
        playerPose = 'car_open_door';

        // 0.06s 触发车门金属锁扣声并迅速向外弹开至 68°
        if (!s.doorOpenTriggered && s.elapsed >= 0.05) {
          s.doorOpenTriggered = true;
          s.onDoorOpen?.(s);
        }
        const openK = Math.max(0, Math.min(1, (s.elapsed - 0.05) / (CAR_OPEN_END - 0.05)));
        doorAngle = CAR_DOOR_MAX_ANGLE * (1 - Math.pow(1 - openK, 2.6));
        if (s.victimNpc) s.victimNpc.hijackPose = 'yanked';
      } else if (s.elapsed <= CAR_YANK_END) {
        const p2 = Math.max(0, Math.min(1, (s.elapsed - CAR_OPEN_END) / (CAR_YANK_END - CAR_OPEN_END)));
        const leanK = Math.sin(p2 * Math.PI);
        px = s.doorSpot.x + (s.leanSpot.x - s.doorSpot.x) * leanK;
        py = s.doorSpot.y + (s.leanSpot.y - s.doorSpot.y) * leanK;
        pz = s.doorSpot.z;
        playerHeading = Math.atan2(s.vehiclePos.x - s.doorSpot.x, s.vehiclePos.y - s.doorSpot.y);
        playerPose = 'car_yank';
        doorAngle = CAR_DOOR_MAX_ANGLE;

        if (!s.impactTriggered) {
          s.impactTriggered = true;
          s.onImpact?.(s);
        }

        // 车主先横向扯过门框再抛弧侧摔倒地翻滚
        if (s.victimNpc && s.victimStart) {
          const pullEase = 1 - Math.pow(1 - p2, 2.2);
          const hopZ = Math.sin(p2 * Math.PI) * 0.42;
          s.victimNpc.x = s.victimStart.x + (s.ejectSpot.x - s.victimStart.x) * pullEase;
          s.victimNpc.y = s.victimStart.y + (s.ejectSpot.y - s.victimStart.y) * pullEase;
          s.victimNpc.z = s.ejectSpot.z + hopZ;
          s.victimNpc.heading = Math.atan2(s.vehiclePos.x - s.ejectSpot.x, s.vehiclePos.y - s.ejectSpot.y) + (1 - p2) * 0.65;
          s.victimNpc.hijackPose = p2 > 0.35 ? 'yanked_fall' : 'yanked';
        }
      } else {
        const p3 = Math.max(0, Math.min(1, (s.elapsed - CAR_YANK_END) / (s.duration - CAR_YANK_END)));
        const boardK = p3 * p3 * (3 - 2 * p3);
        px = s.doorSpot.x + (s.seatSpot.x - s.doorSpot.x) * Math.min(1, boardK * 1.25);
        py = s.doorSpot.y + (s.seatSpot.y - s.doorSpot.y) * Math.min(1, boardK * 1.25);
        pz = s.seatSpot.z;
        playerHeading = s.vehiclePos.heading;
        playerPose = 'car_board';

        // 0.86s - 1.12s 甩手猛力关回左前门（68° -> 0°）
        const closeStart = CAR_YANK_END + 0.14;
        const closeDur = Math.max(0.12, s.duration - closeStart - 0.03);
        const closeK = Math.max(0, Math.min(1, (s.elapsed - closeStart) / closeDur));
        doorAngle = CAR_DOOR_MAX_ANGLE * (1 - closeK * closeK);
        if (!s.doorCloseTriggered && closeK >= 0.72) {
          s.doorCloseTriggered = true;
          s.onDoorClose?.(s);
        }

        // 车主倒地后撑地起身准备追车
        if (s.victimNpc) {
          s.victimNpc.x = s.ejectSpot.x;
          s.victimNpc.y = s.ejectSpot.y;
          s.victimNpc.z = s.ejectSpot.z;
          s.victimNpc.heading = Math.atan2(s.vehiclePos.x - s.ejectSpot.x, s.vehiclePos.y - s.ejectSpot.y);
          s.victimNpc.hijackPose = p3 < 0.55 ? 'yanked_fall' : 'exhausted';
        }
      }
      s.doorAngle = doorAngle;
      s.onDoorAngle?.(doorAngle);
    } else {
      // 单车 / 电动车 / 小白：利落 0.72s 两段式拉人抢车
      const phase1 = Math.min(1, s.elapsed / HIJACK_YANK_END);
      const phase2 = Math.max(0, Math.min(1, (s.elapsed - HIJACK_YANK_END) / (s.duration - HIJACK_YANK_END)));
      if (s.elapsed <= HIJACK_YANK_END) {
        const k = 1 - Math.pow(1 - phase1, 3);
        px = s.playerStart.x + (s.doorSpot.x - s.playerStart.x) * k;
        py = s.playerStart.y + (s.doorSpot.y - s.playerStart.y) * k;
        pz = s.doorSpot.z;
        playerHeading = Math.atan2(s.vehiclePos.x - s.doorSpot.x, s.vehiclePos.y - s.doorSpot.y);
        playerPose = 'hijacking';
      } else {
        const k = phase2 * phase2 * (3 - 2 * phase2);
        px = s.doorSpot.x + (s.vehiclePos.x - s.doorSpot.x) * k;
        py = s.doorSpot.y + (s.vehiclePos.y - s.doorSpot.y) * k;
        pz = s.vehiclePos.z;
        playerHeading = s.vehiclePos.heading;
        playerPose = 'hijacking';
      }

      if (s.victimNpc && s.victimStart) {
        const pullK = Math.min(1, s.elapsed / 0.48);
        const easeOut = 1 - Math.pow(1 - pullK, 2);
        const hopZ = Math.sin(pullK * Math.PI) * (s.vehicleKind === 'bike' ? 0.22 : 0.34);
        s.victimNpc.x = s.victimStart.x + (s.ejectSpot.x - s.victimStart.x) * easeOut;
        s.victimNpc.y = s.victimStart.y + (s.ejectSpot.y - s.victimStart.y) * easeOut;
        s.victimNpc.z = s.ejectSpot.z + hopZ;
        s.victimNpc.heading = Math.atan2(s.vehiclePos.x - s.ejectSpot.x, s.vehiclePos.y - s.ejectSpot.y);
        s.victimNpc.hijackPose = 'yanked';
      }
    }

    const done = t >= 1;
    if (done) {
      if (s.isCar) {
        s.doorAngle = 0;
        s.onDoorAngle?.(0);
      }
      if (s.victimNpc) s.victimNpc.hijackPose = null;
      this.active = null;
      if (typeof s.onComplete === 'function') s.onComplete(s);
    }

    return {
      active: !done,
      done,
      mode: s.mode || 'hijack',
      locksPlayer: Boolean(s.locksPlayer),
      progress: t,
      doorAngle,
      playerX: px,
      playerY: py,
      playerZ: pz,
      playerHeading,
      playerPose,
      session: s,
    };
  }
}
