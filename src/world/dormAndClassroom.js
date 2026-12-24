/**
 * CHU-World v5 精建室内互动系统：
 * 1) 鸿渐园 21 号公寓 A 座（男生宿舍）& B 座（女生宿舍）精细化 1F 门厅 + 真实可乘电梯（B1 / 1F~12F）+ 四人间宿舍
 * 2) 教学楼（修远/鸿远/明远/图文）单一可开关教室木门（50% 默认开 / 50% 默认关，关门阻挡、开门自由进出原生教室）
 * 3) 全场景落座系统（图书馆 2F 真实书桌椅位 / 21A&21B 宿舍书桌 / 明远创客咖啡）
 *    支持专注自习计时器、内置 WebAudio 轻柔 Lo-Fi 听歌放松、迷你听网课进度
 */
import * as THREE from 'three';
import { createStylizedCharacter } from '../entities/stylizedCharacter.js';
import { roomPoint } from './campusIndex.js';

function isDoorDefaultOpen(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 2 === 0;
}

const SHARED_SEAT_COURSES = [
  { id: 'math', title: '高等数学（下）强化 · 曲面积分与格林公式', durationMin: 45 },
  { id: 'robot', title: '机器人与具身智能导论 · 空间运动学', durationMin: 40 },
  { id: 'road', title: '公路与桥梁工程 · 预应力结构设计', durationMin: 50 },
  { id: 'cs', title: '信息工程 · 数据结构与路径搜索算法', durationMin: 42 },
];

function makeCanvasTex(width, height, drawFn) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 轻量内置 WebAudio 轻柔 Lo-Fi 钢琴和弦循环（零外部音频依赖）。 */
export class LofiMusicPlayer {
  constructor() {
    this.ctx = null;
    this.timer = null;
    this.playing = false;
    this.step = 0;
  }

  start() {
    if (this.playing) return;
    const Ctx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!Ctx) return;
    if (!this.ctx) {
      try { this.ctx = new Ctx(); } catch { return; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this.playing = true;
    // 柔和治愈 Cmaj7 - Am7 - Fmaj7 - G6
    const chords = [
      [261.63, 329.63, 392.00, 493.88],
      [220.00, 261.63, 329.63, 392.00],
      [174.61, 220.00, 261.63, 329.63],
      [196.00, 246.94, 293.66, 329.63],
    ];
    const playChord = () => {
      if (!this.playing || !this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = chords[this.step % chords.length];
      this.step++;
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        filter.type = 'lowpass';
        filter.frequency.value = 1100;
        gain.gain.setValueAtTime(0.0008, now + idx * 0.08);
        gain.gain.linearRampToValueAtTime(0.028, now + idx * 0.08 + 0.14);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.08 + 2.2);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 2.25);
      });
    };
    playChord();
    this.timer = setInterval(playChord, 2350);
  }

  stop() {
    this.playing = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

export class DormAndClassroomManager {
  constructor(scene, collision = null) {
    this.scene = scene;
    this.collision = collision;
    this.music = new LofiMusicPlayer();

    this._activeGroup = null;
    this._activeSiteId = null;
    this._activeLevel = null;
    this._elevatorPos = null;
    this._doors = []; // 真实教室走廊侧单一可开关木门列表 [{ pivot, open, targetAngle, pos, doorCenter, yaw, halfW, z0, z1, label }]
    this._seats = [];
    this._audioCtx = null;
  }

  _playTone(freq = 660, dur = 0.25, type = 'sine', vol = 0.08) {
    const Ctx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!Ctx) return;
    if (!this._audioCtx) {
      try { this._audioCtx = new Ctx(); } catch { return; }
    }
    const ctx = this._audioCtx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playElevatorDing() {
    this._playTone(784, 0.24, 'sine', 0.07);
    setTimeout(() => this._playTone(1046, 0.42, 'sine', 0.08), 160);
  }

  playDoorSound(opening = true) {
    this._playTone(opening ? 260 : 190, 0.14, 'triangle', 0.06);
  }

  clearScene() {
    if (this._activeGroup) {
      this.scene?.remove?.(this._activeGroup);
      this._activeGroup = null;
    }
    this._activeSiteId = null;
    this._activeLevel = null;
    this._elevatorPos = null;
    this._doors = [];
    this._seats = [];
    this.collision?.bvhCollider?.setDynamicDoorBlockers?.([]);
  }

  getCourses() {
    return SHARED_SEAT_COURSES;
  }

  getSeatSpots() {
    return this._seats;
  }

  getClosedDoorBlockers() {
    const out = [];
    for (const dr of this._doors) {
      if (dr.open) continue;
      out.push({
        cx: dr.doorCenter.x,
        cy: dr.doorCenter.y,
        z0: dr.z0,
        z1: dr.z1,
        cosY: Math.cos(dr.yaw),
        sinY: Math.sin(dr.yaw),
        halfW: dr.halfW,
        halfT: 0.14,
      });
    }
    return out;
  }

  _syncDoorBlockers() {
    this.collision?.bvhCollider?.setDynamicDoorBlockers?.(this.getClosedDoorBlockers());
  }

  getElevatorInteract(px, py, pz) {
    if (!this._elevatorPos) return null;
    const d = Math.hypot(px - this._elevatorPos.x, py - this._elevatorPos.y);
    if (d <= 2.6 && Math.abs(pz - this._elevatorPos.z) < 2.2) {
      return { kind: 'elevator', siteId: this._activeSiteId, distance: d, label: '乘坐电梯（选楼层 B1 / 1F–12F）' };
    }
    return null;
  }

  getDoorInteract(px, py, pz) {
    let best = null;
    let bestDist = 2.6;
    for (let i = 0; i < this._doors.length; i++) {
      const dr = this._doors[i];
      const d = Math.hypot(px - dr.pos.x, py - dr.pos.y);
      if (d <= bestDist && Math.abs(pz - dr.pos.z) < 2.0) {
        bestDist = d;
        best = {
          kind: 'classroom-door',
          doorIndex: i,
          distance: d,
          label: dr.open ? `关闭${dr.label}` : `打开${dr.label}`,
        };
      }
    }
    return best;
  }

  getSeatInteract(px, py, pz) {
    let best = null;
    let bestDist = 1.9;
    for (const s of this._seats) {
      const d = Math.hypot(px - s.x, py - s.y);
      if (d <= bestDist && Math.abs(pz - s.z) < 1.8) {
        bestDist = d;
        best = { kind: 'seat', seat: s, distance: d, label: `落座 · ${s.label}` };
      }
    }
    return best;
  }

  isDoorOpen(idx = 0) {
    return Boolean(this._doors[idx]?.open);
  }

  toggleClassroomDoor(idx = 0) {
    const dr = this._doors[idx];
    if (!dr) return false;
    dr.open = !dr.open;
    dr.targetAngle = dr.open ? Math.PI * 0.52 : 0;
    this._syncDoorBlockers();
    this.playDoorSound(dr.open);
    return dr.open;
  }

  /** 进入图书馆/食堂/创客咖啡时注册精确可落座点位（与真实桌椅坐标一一对应）。 */
  setupStandardSeats(siteId, floor) {
    this.clearScene();
    this._activeSiteId = siteId;
    this._activeLevel = floor?.level ?? 1;
    const fz = floor?.z ?? 0;

    if (siteId === 'LIB') {
      // 逸夫图书馆 2F 全部 11 张阅览桌：偶数桌已有同学，玩家自动落座对面椅位；奇数桌完全空闲，直接落座正位！
      const allDesks = [
        [-39, 83.8, 0.24], [-34, 84.9, 0.21], [-29, 85.9, 0.17], [-24, 86.7, 0.14],
        [-19, 87.3, 0.11], [-14, 87.7, 0.07], [11, 87.5, -0.09], [16, 86.9, -0.13],
        [21, 86.2, -0.16], [26, 85.3, -0.19], [31, 84.3, -0.23],
      ];
      allDesks.forEach(([dx, dy, ang], i) => {
        const npcOnFront = i % 2 === 0;
        const offX = Math.sin(ang) * 0.72;
        const offY = -Math.cos(ang) * 0.72;
        if (npcOnFront) {
          // 坐在该同学的对面（绝不抢位置叠在一起！）
          this._seats.push({
            id: `lib-seat-opp-${i + 1}`,
            x: dx - offX,
            y: dy - offY,
            z: fz,
            heading: -ang + Math.PI,
            oppositeOfNpc: true,
            label: '对面空位（与同学同桌自习 / 听歌 / 网课）',
          });
        } else {
          this._seats.push({
            id: `lib-seat-free-${i + 1}`,
            x: dx + offX,
            y: dy + offY,
            z: fz,
            heading: -ang,
            oppositeOfNpc: false,
            label: '空自习座（自习 / 听歌 / 网课）',
          });
        }
      });
    } else if (siteId === 'MAKER_CAFE') {
      this._seats.push({
        id: 'cafe-seat-1',
        x: -125.9,
        y: -71.8,
        z: fz,
        heading: Math.PI / 2,
        label: '明远创客咖啡靠窗座',
      });
    }
  }

  /** 精细化搭建 21A（男生宿舍）/ 21B（女生宿舍）1F 门厅（含宿管值班室、门禁、快递架、可乘电梯）或楼上四人间陈设。 */
  setupDormInterior(siteId, floor) {
    this.clearScene();
    if (!this.scene) return;
    this._activeSiteId = siteId;
    const lvl = floor?.level ?? 1;
    this._activeLevel = lvl;
    const isBoys = siteId === 'D21A';
    const fz = floor?.z ?? 0;
    const cx = floor?.x ?? (isBoys ? -1176 : -1167.6);
    const cy = floor?.y ?? (isBoys ? 76.9 : 135.7);

    const grp = new THREE.Group();
    grp.name = `${siteId}-${lvl}F-精装`;
    const wallMat = new THREE.MeshStandardMaterial({ color: isBoys ? 0xeef3f8 : 0xfaf0f3, roughness: 0.78 });
    const accentMat = new THREE.MeshStandardMaterial({ color: isBoys ? 0x2a66c9 : 0xd96b8c, roughness: 0.52 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xbac4d0, metalness: 0.65, roughness: 0.28 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb5865a, roughness: 0.68 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x252c36, roughness: 0.55 });

    // 醒目公寓牌匾（明确区分 A 男生宿舍 / B 女生宿舍）
    const signTex = makeCanvasTex(1024, 192, (ctx, w, h) => {
      ctx.fillStyle = isBoys ? '#18448c' : '#9c365a';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 58px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`鸿渐园 21 号公寓 ${isBoys ? 'A 座 · 男生宿舍' : 'B 座 · 女生宿舍'}`, w / 2, h / 2 - 14);
      ctx.font = '600 28px "PingFang SC", sans-serif';
      ctx.fillStyle = isBoys ? '#a8d1ff' : '#ffd2e0';
      ctx.fillText(`${lvl === 1 ? '1F 门厅 · 宿管值班 · 电梯厅' : `${lvl}F 宿舍层 · 电梯直达 B1 / 1F–12F`}`, w / 2, h / 2 + 44);
    });
    if (signTex) {
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 1.05), new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.28 }));
      plaque.position.set(cx, cy + 4.8, fz + 2.75);
      grp.add(plaque);
    }

    // 真实可乘金属双开电梯（位于门厅右侧/北侧显眼处）
    const elX = cx + 4.6;
    const elY = cy + 2.6;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.36, 2.75), accentMat);
    frame.position.set(elX, elY, fz + 1.38);
    const doorL = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.12, 2.38), metalMat);
    doorL.position.set(elX - 0.55, elY - 0.18, fz + 1.19);
    const doorR = doorL.clone();
    doorR.position.x = elX + 0.55;
    const dispTex = makeCanvasTex(256, 96, (ctx, w, h) => {
      ctx.fillStyle = '#0e1726';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '800 54px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lvl < 0 ? 'B1' : `${lvl}F`, w / 2, h / 2);
    });
    if (dispTex) {
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.1, 0.32), new THREE.MeshBasicMaterial({ map: dispTex }));
      screen.position.set(elX, elY - 0.22, fz + 2.58);
      grp.add(screen);
    }
    const callBtn = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.34), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.65 }));
    callBtn.position.set(elX + 1.48, elY - 0.2, fz + 1.15);
    grp.add(frame, doorL, doorR, callBtn);
    this._elevatorPos = { x: elX, y: elY - 1.1, z: fz };

    if (lvl === 1) {
      // 1F 门厅：宿管值班台、人脸门禁闸机、快递取件架、直饮水机
      const desk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 1.05), woodMat);
      desk.position.set(cx - 3.6, cy + 1.2, fz + 0.52);
      const booth = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 2.2), wallMat);
      booth.position.set(cx - 3.6, cy + 2.6, fz + 1.1);
      // 门禁闸机
      for (const gx of [-1.2, 0.0, 1.2]) {
        const gate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, 0.98), darkMat);
        gate.position.set(cx + gx, cy - 0.5, fz + 0.49);
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
        led.position.set(cx + gx, cy - 1.05, fz + 0.92);
        grp.add(gate, led);
      }
      // 快递货架
      const rack = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 1.85), metalMat);
      rack.position.set(cx - 4.8, cy - 2.2, fz + 0.92);
      const pkg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.38, 0.32), new THREE.MeshStandardMaterial({ color: 0xd0a26c }));
      pkg.position.set(cx - 4.4, cy - 2.2, fz + 1.98);
      // 直饮水机
      const water = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 1.38), new THREE.MeshStandardMaterial({ color: 0xf4f7fb }));
      water.position.set(cx + 2.5, cy + 3.2, fz + 0.69);
      grp.add(desk, booth, rack, pkg, water);
    } else {
      // 2F~12F 宿舍层：精细四人间生活陈设（上床下桌细节 + 发光笔记本 + 可落座书桌）
      const deskSpotX = cx - 2.2;
      const deskSpotY = cy + 0.6;
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.68, 0.74), woodMat);
      desk.position.set(deskSpotX, deskSpotY, fz + 0.37);
      const laptop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.04), darkMat);
      laptop.position.set(deskSpotX, deskSpotY, fz + 0.76);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.04, 0.25), new THREE.MeshBasicMaterial({ color: 0x67b7ff }));
      screen.position.set(deskSpotX, deskSpotY + 0.14, fz + 0.89);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.36, 10), new THREE.MeshStandardMaterial({ color: 0xfff0c2, emissive: 0xffd780, emissiveIntensity: 0.75 }));
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(deskSpotX - 0.45, deskSpotY + 0.18, fz + 0.92);
      const chair = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.45), accentMat);
      chair.position.set(deskSpotX, deskSpotY - 0.68, fz + 0.22);
      grp.add(desk, laptop, screen, lamp, chair);

      // 玩家专属落座书桌（支持自习/听歌/听网课）
      this._seats.push({
        id: `${siteId}-${lvl}f-desk`,
        x: deskSpotX,
        y: deskSpotY - 0.68,
        z: fz,
        heading: 0,
        label: `${isBoys ? '21A 男生宿舍' : '21B 女生宿舍'} ${lvl}F 书桌`,
      });
    }

    this.scene.add(grp);
    this._activeGroup = grp;
  }

  /** 教学楼（修远/鸿远/明远/图文）全部楼层：在已裁剪静态门板的原生门洞中挂载单一可开关木门（50% 默认开 / 50% 默认关）。 */
  setupTeachingCorridorDoor(siteId, floor, rooms = []) {
    this.clearScene();
    if (!this.scene) return;
    this._activeSiteId = siteId;
    const lvl = floor?.level ?? 1;
    this._activeLevel = lvl;
    const fz = floor?.z ?? 0;

    const grp = new THREE.Group();
    grp.name = `教学楼教室单木门-${siteId}-${lvl}F`;
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xc8a373, roughness: 0.6 });
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.72, roughness: 0.3 });

    const addRoomNativeDoor = (dx, dy, dz, yaw, labelText, openKey) => {
      const openByDefault = isDoorDefaultOpen(openKey);
      const initAngle = openByDefault ? Math.PI * 0.52 : 0;
      const doorGrp = new THREE.Group();
      doorGrp.position.set(dx, dy, dz);
      doorGrp.rotation.z = yaw;

      // 单一木门枢轴扇：贴合已裁剪静态门板后的原生门框，零重叠、零蓝色悬浮方块
      const pivot = new THREE.Group();
      pivot.position.set(-0.54, 0, 0);
      pivot.rotation.z = initAngle;

      const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.06, 2.28), leafMat);
      leaf.position.set(0.54, 0, 1.14);
      const handleOut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.16), handleMat);
      handleOut.position.set(0.95, 0.04, 1.02);
      const handleIn = handleOut.clone();
      handleIn.position.y = -0.04;
      pivot.add(leaf, handleOut, handleIn);
      doorGrp.add(pivot);
      grp.add(doorGrp);

      // 交互锚点居中于门洞，走廊侧与教室内侧均可按 F 开关门
      this._doors.push({
        pivot,
        open: openByDefault,
        targetAngle: initAngle,
        pos: { x: dx, y: dy, z: dz },
        doorCenter: { x: dx, y: dy },
        yaw,
        halfW: 0.62,
        z0: dz - 0.1,
        z1: dz + 2.35,
        label: labelText,
      });
    };

    if (Array.isArray(rooms) && rooms.length > 0) {
      rooms.forEach((rm, idx) => {
        const row = rm?.row ?? rm;
        if (!Array.isArray(row) || row.length < 10) return;
        // 过滤掉已删除的 WH1 北排 1F 教室（y ≈ -82.2）与 WX3 东翼 T 型口挡路 lecture 教室（-208.2, 34.2）
        if (siteId === 'WH1' && lvl === 1 && row[4] > -86.5 && row[4] < -78.0) return;
        if (siteId === 'WX3' && lvl === 1 && row[3] > -214.0 && row[3] < -203.0 && row[4] > 28.0 && row[4] < 40.0) return;
        // 实测全部 12 类教室模块的门洞中心位于局部 x = +4.16, y = ±4.46
        const doorZ = Number.isFinite(row[5]) ? row[5] : fz;
        const baseName = rm?.label || '教室';
        const yaw = (Number(row[6]) || 0) + Math.PI / 2;
        const [wx1, wy1] = roomPoint(row, 4.16, -4.46, 0);
        const [wx2, wy2] = roomPoint(row, 4.16, 4.46, 0);
        addRoomNativeDoor(wx1, wy1, doorZ, yaw, `${baseName}门`, `${siteId}|${lvl}|${idx}|f`);
        if (/lecture|wh|group|interactive|seminar|study|computer|traditional/.test(row[2] || '')) {
          addRoomNativeDoor(wx2, wy2, doorZ, yaw, `${baseName}后门`, `${siteId}|${lvl}|${idx}|b`);
        }
      });
    }

    this.scene.add(grp);
    this._activeGroup = grp;
    this._syncDoorBlockers();
  }

  update(dt) {
    for (const dr of this._doors) {
      if (dr.pivot) dr.pivot.rotation.z += (dr.targetAngle - dr.pivot.rotation.z) * Math.min(1, dt * 8);
    }
  }

  dispose() {
    this.music.stop();
    this.clearScene();
  }
}
