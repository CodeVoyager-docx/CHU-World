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

/**
 * Round 7 (R7-EX1)：严格判定玩家是否已真正进入目标宿舍房间内部（排除走廊 ly < 0.22 与隔壁宿舍 |lx| > 1.74）。
 */
export function isPlayerInsideDormRoom(px, py, pz, roomBound) {
  if (!roomBound) return true;
  if (Number.isFinite(pz) && Number.isFinite(roomBound.oz) && Math.abs(pz - roomBound.oz) > 1.85) {
    return false;
  }
  const dx = px - roomBound.ox;
  const dy = py - roomBound.oy;
  const lx = (dx * roomBound.cosA + dy * roomBound.sinA) / (roomBound.sx || 1);
  const ly = (-dx * roomBound.sinA + dy * roomBound.cosA) / (roomBound.sy || 1);
  return lx >= -1.74 && lx <= 1.74 && ly >= 0.22 && ly <= 5.98;
}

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

const SHARED_DOOR_LEAF_GEO = new THREE.BoxGeometry(1.08, 0.06, 2.28);
const SHARED_DOOR_HANDLE_GEO = new THREE.BoxGeometry(0.05, 0.14, 0.16);
const SHARED_DOOR_LEAF_MAT = new THREE.MeshStandardMaterial({ color: 0xc8a373, roughness: 0.6 });
const SHARED_DOOR_HANDLE_MAT = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.72, roughness: 0.3 });
const SHARED_BALL_GEO = new THREE.SphereGeometry(0.145, 16, 12);
const SHARED_BED_FRAME_GEO = new THREE.BoxGeometry(0.96, 1.96, 0.36);
const SHARED_BED_MATTRESS_GEO = new THREE.BoxGeometry(0.90, 1.88, 0.14);
const SHARED_BED_PILLOW_GEO = new THREE.BoxGeometry(0.56, 0.32, 0.12);
const SHARED_LAPTOP_BASE_GEO = new THREE.BoxGeometry(0.42, 0.28, 0.036);
const SHARED_LAPTOP_LID_GEO = new THREE.BoxGeometry(0.40, 0.03, 0.26);
const SHARED_BED_FRAME_MAT = new THREE.MeshStandardMaterial({ color: 0x8d6748, roughness: 0.72 });
const SHARED_BED_QUILT_MAT = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.85 });
const SHARED_BED_PILLOW_MAT = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
const SHARED_LAPTOP_DARK_MAT = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });

let cachedBasketballMat = null;
function getSharedBasketballMat() {
  if (cachedBasketballMat) return cachedBasketballMat;
  const tex = makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#e06620';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1f1916';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w * 0.25, 0); ctx.lineTo(w * 0.25, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w * 0.75, 0); ctx.lineTo(w * 0.75, h); ctx.stroke();
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.5, h * 0.42, 0, Math.PI * 2); ctx.stroke();
  });
  cachedBasketballMat = new THREE.MeshStandardMaterial({ color: 0xe67329, map: tex ?? null, roughness: 0.62, metalness: 0.05 });
  SHARED_DORM_ASSETS.add(cachedBasketballMat);
  if (tex) SHARED_DORM_ASSETS.add(tex);
  return cachedBasketballMat;
}

let cachedLaptopScreenMat = null;
function getSharedLaptopScreenMat() {
  if (cachedLaptopScreenMat) return cachedLaptopScreenMat;
  const tex = makeCanvasTex(256, 160, (ctx, w, h) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(40, 74, 86, 14);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(126, 74, 16, 14);
    ctx.fillStyle = '#fb923c';
    ctx.beginPath(); ctx.arc(182, 81, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 20px monospace';
    ctx.fillText('SNAKE · CHU', 46, 44);
  });
  cachedLaptopScreenMat = new THREE.MeshBasicMaterial({ map: tex ?? null, color: tex ? 0xffffff : 0x38bdf8 });
  SHARED_DORM_ASSETS.add(cachedLaptopScreenMat);
  if (tex) SHARED_DORM_ASSETS.add(tex);
  return cachedLaptopScreenMat;
}

const SHARED_DORM_ASSETS = new Set([
  SHARED_DOOR_LEAF_GEO,
  SHARED_DOOR_HANDLE_GEO,
  SHARED_DOOR_LEAF_MAT,
  SHARED_DOOR_HANDLE_MAT,
  SHARED_BALL_GEO,
  SHARED_BED_FRAME_GEO,
  SHARED_BED_MATTRESS_GEO,
  SHARED_BED_PILLOW_GEO,
  SHARED_LAPTOP_BASE_GEO,
  SHARED_LAPTOP_LID_GEO,
  SHARED_BED_FRAME_MAT,
  SHARED_BED_QUILT_MAT,
  SHARED_BED_PILLOW_MAT,
  SHARED_LAPTOP_DARK_MAT,
]);

const LOFI_PLAYLIST = Object.freeze([
  { title: '渭水晚风 · Lo-Fi Piano', artist: '长安校园电台', durationSec: 188 },
  { title: '明远湖畔自习室', artist: 'CHU Study Beats', durationSec: 214 },
  { title: '霓远桥下的黄昏', artist: 'Weishui Chillhop', durationSec: 172 },
]);

/** 轻量内置 WebAudio 轻柔 Lo-Fi 钢琴和弦循环（零外部音频依赖，防挂起爆音与立即静音，支持曲目与播放进度读取）。 */
export class LofiMusicPlayer {
  constructor(getAudioContext = null) {
    this._getAudioContext = typeof getAudioContext === 'function' ? getAudioContext : null;
    this.ctx = null;
    this._ownsCtx = false;
    this.masterGain = null;
    this.timer = null;
    this.playing = false;
    this.step = 0;
    this.trackIndex = 0;
    this.startedAtMs = 0;
    this._pausedElapsedSec = 0;
    this._activeNodes = new Set();
  }

  getPlaybackState(nowMs = (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
    const track = LOFI_PLAYLIST[this.trackIndex % LOFI_PLAYLIST.length];
    const rawElapsed = this.playing
      ? this._pausedElapsedSec + Math.max(0, (nowMs - this.startedAtMs) / 1000)
      : this._pausedElapsedSec;
    const elapsedSec = rawElapsed % track.durationSec;
    const progress = Math.max(0, Math.min(1, elapsedSec / track.durationSec));
    const beatPhase = (rawElapsed * 2.15) % (Math.PI * 2);
    const levels = [];
    for (let i = 0; i < 8; i++) {
      levels.push(this.playing
        ? Math.max(0.14, Math.min(1, 0.45 + 0.42 * Math.sin(rawElapsed * (3.6 + i * 0.72) + i * 1.1) + 0.13 * Math.cos(rawElapsed * 6.2 + i)))
        : 0.12);
    }
    return {
      playing: this.playing,
      trackTitle: track.title,
      artist: track.artist,
      elapsedSec,
      durationSec: track.durationSec,
      progress,
      beatPhase,
      levels,
    };
  }

  _ensureContext() {
    if (this._getAudioContext) {
      const shared = this._getAudioContext();
      if (shared) {
        this.ctx = shared;
        this._ownsCtx = false;
      }
    }
    if (!this.ctx) {
      const Ctx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!Ctx) return null;
      try {
        this.ctx = new Ctx();
        this._ownsCtx = true;
      } catch {
        return null;
      }
    }
    if (!this.masterGain && this.ctx) {
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  start() {
    if (this.playing) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (this.masterGain) {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(1.0, now);
    }
    this.playing = true;
    this.startedAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // 柔和治愈 Cmaj7 - Am7 - Fmaj7 - G6
    const chords = [
      [261.63, 329.63, 392.00, 493.88],
      [220.00, 261.63, 329.63, 392.00],
      [174.61, 220.00, 261.63, 329.63],
      [196.00, 246.94, 293.66, 329.63],
    ];
    const playChord = () => {
      if (!this.playing || !this.ctx || !this.masterGain) return;
      // 挂起态绝不堆叠振荡器节点，彻底消除恢复时爆音
      if (this.ctx.state !== 'running') return;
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
        gain.connect(this.masterGain);
        const entry = { osc, filter, gain };
        this._activeNodes.add(entry);
        osc.onended = () => {
          this._activeNodes.delete(entry);
          try { osc.disconnect(); } catch { /* ignore */ }
          try { filter.disconnect(); } catch { /* ignore */ }
          try { gain.disconnect(); } catch { /* ignore */ }
        };
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 2.25);
      });
    };
    playChord();
    this.timer = setInterval(playChord, 2350);
  }

  stop() {
    if (this.playing) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this._pausedElapsedSec += Math.max(0, (nowMs - this.startedAtMs) / 1000);
    }
    this.playing = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx && this.masterGain) {
      try {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
        this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.06);
      } catch { /* ignore */ }
    }
    for (const entry of this._activeNodes) {
      try { entry.osc.onended = null; } catch { /* ignore */ }
      try { entry.osc.stop(); } catch { /* ignore */ }
      try { entry.osc.disconnect(); } catch { /* ignore */ }
      try { entry.filter.disconnect(); } catch { /* ignore */ }
      try { entry.gain.disconnect(); } catch { /* ignore */ }
    }
    this._activeNodes.clear();
  }

  dispose() {
    this.stop();
    if (this.masterGain) {
      try { this.masterGain.disconnect(); } catch { /* ignore */ }
      this.masterGain = null;
    }
    if (this._ownsCtx && this.ctx) {
      try { this.ctx.close?.(); } catch { /* ignore */ }
    }
    this.ctx = null;
    this._ownsCtx = false;
  }
}

export class DormAndClassroomManager {
  constructor(scene, collision = null) {
    this.scene = scene;
    this.collision = collision;
    this._audioCtx = null;
    this._dingTimers = new Set();
    this.music = new LofiMusicPlayer(() => this._ensureAudio());

    this._activeGroup = null;
    this._activeSiteId = null;
    this._activeLevel = null;
    this._elevatorPos = null;
    this._doors = []; // 真实教室走廊侧单一可开关木门列表 [{ pivot, open, targetAngle, pos, doorCenter, yaw, halfW, z0, z1, label }]
    this._dormBlockers = []; // Round 6 Bugfix：当前宿舍楼层全房间隔墙 + 上床下桌实体家具 OBB 碰撞
    this._seats = [];
    this._beds = [];
    this._computers = [];
    this._basketballs = [];
    this._ownedGeometries = new Set();
    this._ownedMaterials = new Set();
    this._ownedTextures = new Set();
  }

  _ensureAudio() {
    if (this._audioCtx) {
      if (this._audioCtx.state === 'suspended') this._audioCtx.resume().catch(() => {});
      return this._audioCtx;
    }
    const Ctx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!Ctx) return null;
    try { this._audioCtx = new Ctx(); } catch { return null; }
    return this._audioCtx;
  }

  _playTone(freq = 660, dur = 0.25, type = 'sine', vol = 0.08) {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (ctx.state !== 'running') return;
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
    const tid = setTimeout(() => {
      this._dingTimers.delete(tid);
      this._playTone(1046, 0.42, 'sine', 0.08);
    }, 160);
    this._dingTimers.add(tid);
  }

  playDoorSound(opening = true) {
    this._playTone(opening ? 260 : 190, 0.14, 'triangle', 0.06);
  }

  _registerOwnedFromGroup(group) {
    if (!group) return;
    group.traverse(obj => {
      if (obj.geometry && !SHARED_DORM_ASSETS.has(obj.geometry)) {
        this._ownedGeometries.add(obj.geometry);
      }
      const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
      for (const m of mats) {
        if (!m || SHARED_DORM_ASSETS.has(m)) continue;
        this._ownedMaterials.add(m);
        if (m.map) this._ownedTextures.add(m.map);
        if (m.emissiveMap) this._ownedTextures.add(m.emissiveMap);
      }
    });
  }

  clearScene() {
    if (this._activeGroup) {
      this.scene?.remove?.(this._activeGroup);
      this._activeGroup = null;
    }
    for (const g of this._ownedGeometries) g.dispose?.();
    for (const m of this._ownedMaterials) m.dispose?.();
    for (const t of this._ownedTextures) t.dispose?.();
    this._ownedGeometries.clear();
    this._ownedMaterials.clear();
    this._ownedTextures.clear();
    this._activeSiteId = null;
    this._activeLevel = null;
    this._elevatorPos = null;
    this._doors = [];
    this._dormBlockers = [];
    this._seats = [];
    this._beds = [];
    this._computers = [];
    this._basketballs = [];
    if (typeof this.collision?.setDynamicDoorBlockers === 'function') {
      this.collision.setDynamicDoorBlockers([]);
    } else {
      this.collision?.bvhCollider?.setDynamicDoorBlockers?.([]);
    }
  }

  getCourses() {
    return SHARED_SEAT_COURSES;
  }

  getSeatSpots() {
    return this._seats;
  }

  getClosedDoorBlockers() {
    const out = this._dormBlockers.length ? this._dormBlockers.slice() : [];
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
    const blockers = this.getClosedDoorBlockers();
    if (typeof this.collision?.setDynamicDoorBlockers === 'function') {
      this.collision.setDynamicDoorBlockers(blockers);
    } else {
      this.collision?.bvhCollider?.setDynamicDoorBlockers?.(blockers);
    }
  }

  getElevatorInteract(px, py, pz) {
    if (!this._elevatorPos) return null;
    const d = Math.hypot(px - this._elevatorPos.x, py - this._elevatorPos.y);
    if (d <= 2.6 && Math.abs(pz - this._elevatorPos.z) < 2.2) {
      return { kind: 'elevator', siteId: this._activeSiteId, distance: d, label: '乘坐电梯（选楼层 1F–12F）' };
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
      if (s.roomBound && !isPlayerInsideDormRoom(px, py, pz, s.roomBound)) continue;
      const d = Math.hypot(px - s.x, py - s.y);
      if (d <= bestDist && Math.abs(pz - s.z) < 1.8) {
        bestDist = d;
        best = { kind: 'seat', seat: s, distance: d, label: `落座 · ${s.label}` };
      }
    }
    return best;
  }

  /** Round 6 (U-21) / Round 7 (R7-EX1)：宿舍床铺睡觉交互探测（<= 2.6m, dz <= 2.4m，必须已进入对应宿舍房间内部）。 */
  getBedInteract(px, py, pz) {
    let best = null;
    let bestDist = 2.6;
    for (const b of this._beds) {
      if (b.roomBound && !isPlayerInsideDormRoom(px, py, pz, b.roomBound)) continue;
      const d = Math.hypot(px - b.x, py - b.y);
      if (d <= bestDist && Math.abs(pz - b.z) < 2.4) {
        bestDist = d;
        best = { kind: 'bed', bed: b, distance: d, label: `上床睡觉 · ${b.label}` };
      }
    }
    return best;
  }

  /** Round 6 (U-21) / Round 7 (R7-EX1)：宿舍电脑贪吃蛇交互探测（<= 2.4m, dz <= 2.0m，必须已进入对应宿舍房间内部）。 */
  getComputerInteract(px, py, pz) {
    let best = null;
    let bestDist = 2.4;
    for (const c of this._computers) {
      if (c.roomBound && !isPlayerInsideDormRoom(px, py, pz, c.roomBound)) continue;
      const d = Math.hypot(px - c.x, py - c.y);
      if (d <= bestDist && Math.abs(pz - c.z) < 2.0) {
        bestDist = d;
        best = { kind: 'computer', computer: c, distance: d, label: '打开电脑玩贪吃蛇' };
      }
    }
    return best;
  }

  /**
   * Round 6 Bugfix / Round 7 (R7-EX1)：宿舍第一人称视线准星对准检测。
   * - 未进入对应宿舍房间内部时绝不允许与房内电脑/床铺/书桌交互；
   * - 进入房间后，第一人称视线对准任意一台原版宿舍笔记本电脑或上铺床铺即弹出对应按 F 提示。
   */
  getDormGazeInteract(camera, px, py, pz, isFirstPerson = true) {
    if (!this._computers.length && !this._beds.length) return null;
    if (!isFirstPerson || !camera?.getWorldDirection) {
      // 第三人称兼容兜底：按距离优先最近电脑或床铺（同样受 roomBound 门禁约束）
      const pc = this.getComputerInteract(px, py, pz);
      const bed = this.getBedInteract(px, py, pz);
      if (pc && bed) return pc.distance <= bed.distance ? pc : bed;
      return pc || bed;
    }

    const eye = camera.position;
    const look = new THREE.Vector3();
    camera.getWorldDirection(look);
    look.normalize();

    let best = null;
    let bestScore = -Infinity;

    // 1) 检测视线对准的宿舍原版笔记本电脑（必须身处本房间内，3D 视线点积 >= 0.80，距离 <= 3.1m）
    for (let i = 0; i < this._computers.length; i++) {
      const c = this._computers[i];
      if (c.roomBound && !isPlayerInsideDormRoom(px, py, pz, c.roomBound)) continue;
      if (Math.abs(pz - c.z) > 2.0) continue;
      const tx = c.x - eye.x;
      const ty = c.y - eye.y;
      const tz = (c.targetZ ?? (c.z + 0.98)) - eye.z;
      const d3 = Math.hypot(tx, ty, tz);
      if (d3 > 3.1 || d3 < 0.12) continue;
      const dot = (tx * look.x + ty * look.y + tz * look.z) / d3;
      if (dot >= 0.80) {
        const score = dot * 3.0 - d3 * 0.25;
        if (score > bestScore) {
          bestScore = score;
          best = { kind: 'computer', computer: c, distance: d3, gazeDot: dot, label: '打开电脑玩贪吃蛇' };
        }
      }
    }

    // 2) 检测视线对准的宿舍原版上铺床铺（必须身处本房间内，3D 视线点积 >= 0.74，距离 <= 3.6m）
    for (let i = 0; i < this._beds.length; i++) {
      const b = this._beds[i];
      if (b.roomBound && !isPlayerInsideDormRoom(px, py, pz, b.roomBound)) continue;
      if (Math.abs(pz - b.z) > 2.4) continue;
      const tx = b.x - eye.x;
      const ty = b.y - eye.y;
      const tz = (b.targetZ ?? b.mattressZ ?? (b.z + 2.04)) - eye.z;
      const d3 = Math.hypot(tx, ty, tz);
      if (d3 > 3.6 || d3 < 0.2) continue;
      const dot = (tx * look.x + ty * look.y + tz * look.z) / d3;
      if (dot >= 0.74) {
        const score = dot * 3.0 - d3 * 0.22;
        if (score > bestScore) {
          bestScore = score;
          best = { kind: 'bed', bed: b, distance: d3, gazeDot: dot, label: `上床睡觉 · ${b.label}` };
        }
      }
    }
    return best;
  }

  /** Round 6 (U-21)：乾健体育馆拍篮球交互探测（<= 2.5m, dz <= 1.8m）。 */
  getBasketballInteract(px, py, pz) {
    let best = null;
    let bestDist = 2.5;
    for (let i = 0; i < this._basketballs.length; i++) {
      const b = this._basketballs[i];
      const d = Math.hypot(px - b.x, py - b.y);
      if (d <= bestDist && Math.abs(pz - b.floorZ) < 1.8) {
        bestDist = d;
        best = { kind: 'basketball', ballIndex: i, ball: b, distance: d, label: '拍打篮球' };
      }
    }
    return best;
  }

  playBasketballThump() {
    this._playTone(135, 0.14, 'triangle', 0.11);
  }

  /** Round 6 (U-21)：触发规律拍球上下弹跳（3 下运球 + 沿玩家朝向轻滚减速与墙面反弹）。 */
  bounceBasketball(idx = 0, playerHeading = 0) {
    const b = this._basketballs[idx];
    if (!b) return false;
    b.dribbleTimer = 1.35;
    b.dribbleElapsed = 0;
    b.lastBounceCount = 0;
    const fx = Math.sin(playerHeading);
    const fy = Math.cos(playerHeading);
    b.vx = fx * 2.8;
    b.vy = fy * 2.8;
    b.vz = 4.6;
    this.playBasketballThump();
    return true;
  }

  /**
   * Round 6 Bugfix：基于 geo*.bin.gz 实测 7 类宿舍统一局部尺寸（X∈[-1.80,1.80], Y∈[0.08,6.08]）：
   * 1) 为当前楼层全部真实房间生成毫米级隔墙 + 走廊门侧墙柱 + 两侧上床下桌实体家具 OBB，彻底杜绝穿模穿隔壁宿舍；
   * 2) 不额外乱摆穿模假床假桌，直接绑定每间原版宿舍自带的 4 台笔记本电脑（z≈0.98）与 4 张上铺床铺（z≈2.06）供第一人称视线对准交互！
   */
  _registerDormRoomsPhysicsAndProps(siteId, lvl, fz, rooms = [], labelPrefix = '宿舍') {
    const validRows = [];
    if (Array.isArray(rooms)) {
      for (let i = 0; i < rooms.length; i++) {
        const row = rooms[i]?.row ?? rooms[i];
        if (Array.isArray(row) && row.length >= 10) validRows.push(row);
      }
    }

    // 若单元测试未传 rooms，保底注册 1 组虚拟锚点以维持单测兼容
    if (!validRows.length) {
      const seatObj = {
        id: `${siteId}-${lvl}f-desk`,
        x: 0,
        y: 1.6,
        z: fz,
        heading: 0,
        deskLocalZ: 0.815,
        deskForward: 0.50,
        deskLateralOffset: 0,
        label: `${labelPrefix} ${lvl}F 书桌`,
      };
      this._seats.push(seatObj);
      this._computers.push({ id: `${siteId}-${lvl}f-pc`, x: 0, y: 2.3, z: fz, targetZ: fz + 0.98, seat: seatObj, label: `${labelPrefix} ${lvl}F 笔记本电脑` });
      this._beds.push({
        id: `${siteId}-${lvl}f-bed`,
        x: 1.35,
        y: 2.3,
        z: fz,
        targetZ: fz + 2.05,
        mattressZ: fz + 2.02,
        heading: 0,
        sleepCamYaw: Math.PI / 2,
        sleepFocus: { x: 1.35, y: 2.3, z: fz + 2.02 + 0.32 },
        sleepZoom: 1.70,
        wakePos: { x: 0, y: 2.1, z: fz },
        label: `${labelPrefix} ${lvl}F 上铺床铺`,
      });
      return;
    }

    // Round 9 (#8)：依据 geo*.bin.gz 实测 21A/21B/23号公寓 4 把实体蓝椅座面中心精确落座（x=±0.88, y=1.51/3.36, 座面 z=0.43m），
    // 人物稳坐椅面正中绝不偏离浮空或撞进衣柜；桌面道具通过 deskLateralOffset=±0.24m 平放于自带笔记本旁空白书桌垫区（离衣柜留余 >=0.13m）
    const LAPTOP_SLOTS = [
      { lx: -1.46, ly: 1.38, lz: 0.98, sx: -0.88, sy: 1.51, deskLat: 0.24, tag: '1号位书桌' },
      { lx: -1.52, ly: 3.35, lz: 1.00, sx: -0.88, sy: 3.36, deskLat: 0.24, tag: '2号位书桌' },
      { lx: 1.52,  ly: 1.48, lz: 1.00, sx: 0.88,  sy: 1.51, deskLat: -0.24, tag: '3号位书桌' },
      { lx: 1.50,  ly: 3.42, lz: 0.98, sx: 0.86,  sy: 3.36, deskLat: -0.24, tag: '4号位书桌' },
    ];
    const BED_SLOTS = [
      { lx: -1.36, ly: 1.80, lz: 2.05, wx: 0.0, wy: 1.85, tag: '1号上铺' },
      { lx: -1.35, ly: 3.65, lz: 2.07, wx: 0.0, wy: 3.55, tag: '2号上铺' },
      { lx: 1.36,  ly: 1.65, lz: 2.06, wx: 0.0, wy: 1.85, tag: '3号上铺' },
      { lx: 1.35,  ly: 3.65, lz: 2.07, wx: 0.0, wy: 3.55, tag: '4号上铺' },
    ];

    for (let rIdx = 0; rIdx < validRows.length; rIdx++) {
      const row = validRows[rIdx];
      const angle = Number(row[6]) || 0;
      const sx = Math.abs(Number(row[7]) || 1);
      const sy = Math.abs(Number(row[8]) || 1);
      const sz = Math.abs(Number(row[9]) || 1);
      const rz = Number.isFinite(row[5]) ? row[5] : fz;
      const cosX = Math.cos(angle), sinX = Math.sin(angle);
      const cosYAxis = -sinX, sinYAxis = cosX;
      const z0 = rz - 0.1;
      const z1 = rz + 2.95 * sz;
      const [originX, originY] = roomPoint(row, 0, 0, 0);
      const roomBound = {
        id: `${siteId}-${lvl}f-r${rIdx + 1}`,
        ox: originX,
        oy: originY,
        oz: rz,
        cosA: cosX,
        sinA: sinX,
        sx,
        sy,
        sz,
      };

      // 1) 左、右相邻宿舍实体隔墙（彻底封死从一个宿舍穿进隔壁宿舍！）
      const [lwX, lwY] = roomPoint(row, -1.78, 3.06, 0);
      const [rwX, rwY] = roomPoint(row, 1.78, 3.06, 0);
      this._dormBlockers.push(
        { cx: lwX, cy: lwY, z0, z1, cosY: cosYAxis, sinY: sinYAxis, halfW: 2.98 * sy, halfT: 0.09 * sx },
        { cx: rwX, cy: rwY, z0, z1, cosY: cosYAxis, sinY: sinYAxis, halfW: 2.98 * sy, halfT: 0.09 * sx },
      );

      // 2) 后侧阳台窗墙（防穿阳台掉出楼外）
      const [bwX, bwY] = roomPoint(row, 0, 6.02, 0);
      this._dormBlockers.push(
        { cx: bwX, cy: bwY, z0, z1, cosY: cosX, sinY: sinX, halfW: 1.80 * sx, halfT: 0.10 * sy },
      );

      // 3) 走廊侧前墙左右柱（中央留出 X∈[-0.76, +0.76] = 1.52m 真实大门洞自由进出）
      const [flX, flY] = roomPoint(row, -1.28, 0.14, 0);
      const [frX, frY] = roomPoint(row, 1.28, 0.14, 0);
      this._dormBlockers.push(
        { cx: flX, cy: flY, z0, z1, cosY: cosX, sinY: sinX, halfW: 0.50 * sx, halfT: 0.10 * sy },
        { cx: frX, cy: frY, z0, z1, cosY: cosX, sinY: sinX, halfW: 0.50 * sx, halfT: 0.10 * sy },
      );

      // 4) 左右两侧上床下桌实体家具 OBB（isSolidBox: true，中间留出 1.66m 真实过道不穿桌不穿柜）
      const [lfX, lfY] = roomPoint(row, -1.29, 2.74, 0);
      const [rfX, rfY] = roomPoint(row, 1.29, 2.74, 0);
      this._dormBlockers.push(
        { cx: lfX, cy: lfY, z0: rz, z1: rz + 2.65 * sz, cosY: cosX, sinY: sinX, halfW: 0.44 * sx, halfT: 1.90 * sy, isSolidBox: true },
        { cx: rfX, cy: rfY, z0: rz, z1: rz + 2.65 * sz, cosY: cosX, sinY: sinX, halfW: 0.44 * sx, halfT: 1.90 * sy, isSolidBox: true },
      );

      // 5) 注册本房间原版 4 台笔记本电脑与书桌椅位（正面朝向靠墙书桌空白区，deskLocalZ=0.815 精准贴桌面）
      for (let k = 0; k < LAPTOP_SLOTS.length; k++) {
        const slot = LAPTOP_SLOTS[k];
        const [cx, cy, cz] = roomPoint(row, slot.lx, slot.ly, slot.lz);
        const [px, py] = roomPoint(row, slot.sx, slot.sy, 0);
        const [tx, ty] = roomPoint(row, slot.lx, slot.sy, 0);
        const heading = Math.atan2(tx - px, ty - py);
        const seatObj = {
          id: `${siteId}-${lvl}f-r${rIdx + 1}-s${k + 1}`,
          x: px,
          y: py,
          z: rz,
          heading,
          deskLocalZ: 0.815,
          deskForward: 0.42,
          deskLateralOffset: slot.deskLat ?? 0,
          roomBound,
          label: `${labelPrefix} ${lvl}F ${slot.tag}`,
        };
        this._seats.push(seatObj);
        this._computers.push({
          id: `${siteId}-${lvl}f-r${rIdx + 1}-pc${k + 1}`,
          x: cx,
          y: cy,
          z: rz,
          targetZ: cz,
          seat: seatObj,
          roomBound,
          label: `${labelPrefix} ${lvl}F ${slot.tag}电脑`,
        });
      }

      // 6) 注册本房间原版 4 张上铺床铺（按床铺左右侧精确计算过道外侧法线与正侧面平视相机位，绝不贴墙穿模）
      for (let k = 0; k < BED_SLOTS.length; k++) {
        const slot = BED_SLOTS[k];
        const [bx, by, bz] = roomPoint(row, slot.lx, slot.ly, slot.lz);
        const [ax, ay] = roomPoint(row, 0, slot.ly, 0);
        const [wx, wy] = roomPoint(row, slot.wx, slot.wy, 0);
        const outDx = ax - bx;
        const outDy = ay - by;
        const outLen = Math.hypot(outDx, outDy) || 1;
        const ux = outDx / outLen;
        const uy = outDy / outLen;
        const mattressZ = bz - 0.04;
        // CameraController: thirdEye = target - fwd * dist，fwd = (-ux, -uy) 保证相机稳居宿舍过道内正侧面平视床铺！
        const sleepCamYaw = Math.atan2(-ux, -uy);
        this._beds.push({
          id: `${siteId}-${lvl}f-r${rIdx + 1}-bed${k + 1}`,
          x: bx,
          y: by,
          z: rz,
          targetZ: bz,
          mattressZ,
          heading: -angle,
          sleepCamYaw,
          sleepFocus: { x: bx, y: by, z: mattressZ + 0.32 },
          sleepZoom: 1.70,
          wakePos: { x: wx, y: wy, z: rz },
          roomBound,
          label: `${labelPrefix} ${lvl}F ${slot.tag}`,
        });
      }
    }
  }

  /** Round 6 (U-21 / Bugfix)：为全校所有普通学生公寓（D01–D20 / D22 / D23A / D23B）注册全房间隔墙/家具碰撞与原版电脑/床铺交互。 */
  setupGenericDormInterior(siteId, floor, rooms = []) {
    this.clearScene();
    this._activeSiteId = siteId;
    const lvl = floor?.level ?? 1;
    this._activeLevel = lvl;
    const fz = floor?.z ?? 0;
    this._registerDormRoomsPhysicsAndProps(siteId, lvl, fz, rooms, `${siteId} 公寓`);
    this._syncDoorBlockers();
  }

  /** Round 6 (U-21)：进入乾健体育馆（GYM）1F 时在球场木地板摆放 3 个共享球体可拍篮球。 */
  setupGymInterior(siteId, floor) {
    this.clearScene();
    this._activeSiteId = siteId;
    const lvl = floor?.level ?? 1;
    this._activeLevel = lvl;
    const fz = floor?.z ?? 0;
    if (lvl !== 1) return;
    const grp = this.scene ? new THREE.Group() : null;
    if (grp) grp.name = `GYM-篮球场互动`;
    const ballMat = getSharedBasketballMat();
    const spots = [
      [-1076.5, -157.5],
      [-1072.0, -162.5],
      [-1079.2, -164.0],
    ];
    const bounds = { minX: -1094, maxX: -1054, minY: -178, maxY: -136 };
    for (let i = 0; i < spots.length; i++) {
      const [bx, by] = spots[i];
      let mesh = null;
      if (grp) {
        mesh = new THREE.Mesh(SHARED_BALL_GEO, ballMat);
        mesh.position.set(bx, by, fz + 0.145);
        grp.add(mesh);
      }
      this._basketballs.push({
        id: `gym-ball-${i + 1}`,
        mesh,
        x: bx,
        y: by,
        z: fz + 0.145,
        floorZ: fz,
        vx: 0,
        vy: 0,
        vz: 0,
        dribbleTimer: 0,
        dribbleElapsed: 0,
        lastBounceCount: 0,
        bounds,
      });
    }
    if (grp && this.scene) {
      this._registerOwnedFromGroup(grp);
      this.scene.add(grp);
      this._activeGroup = grp;
    }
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
            deskLocalZ: 0.80,
            deskForward: 0.50,
            deskLateralOffset: 0,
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
            deskLocalZ: 0.80,
            deskForward: 0.50,
            deskLateralOffset: 0,
            oppositeOfNpc: false,
            label: '空自习座（自习 / 听歌 / 网课）',
          });
        }
      });
    } else if (siteId === 'MAKER_CAFE') {
      // P2-26 & Round 7/8 Bugfix (#2)：创客咖啡桌面实测世界高 0.79m（seat.z=0.10 -> deskLocalZ=0.695 严丝合缝贴桌零悬空）
      this._seats.push(
        {
          id: 'cafe-seat-1',
          x: -125.9,
          y: -72.84,
          z: fz,
          heading: 0,
          deskLocalZ: 0.695,
          deskForward: 0.56,
          deskLateralOffset: 0,
          label: 'Maker Coffee 靠窗咖啡座',
        },
        {
          id: 'cafe-seat-2',
          x: -122.7,
          y: -72.64,
          z: fz,
          heading: 0,
          deskLocalZ: 0.695,
          deskForward: 0.56,
          deskLateralOffset: 0,
          label: 'Maker Coffee 创客讨论座',
        },
      );
    } else if ((siteId === 'FOOD1' || siteId === 'FOOD4') && this._activeLevel === 2) {
      // Round 7 (U-10)：树蕙园 / 天行健 2F 补齐基础规整木质餐桌椅与可落座点位（共享几何/材质，利好 R8 U-11）
      const grp = this.scene ? new THREE.Group() : null;
      if (grp) grp.name = `${siteId}-2F-基础餐桌椅`;
      const tableMat = new THREE.MeshStandardMaterial({ color: 0xc99c6b, roughness: 0.65 });
      const legMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.5, metalness: 0.4 });
      const seatMat = new THREE.MeshStandardMaterial({ color: 0x6b8cae, roughness: 0.68 });
      const rows = siteId === 'FOOD1'
        ? [
            [495.5, 65.5], [501.0, 65.5], [515.0, 65.5], [520.5, 65.5],
            [495.5, 73.5], [501.0, 73.5], [515.0, 73.5], [520.5, 73.5],
          ]
        : [
            [374.5, 404.5], [380.0, 404.5], [388.5, 404.5], [394.5, 404.5],
            [374.5, 411.5], [380.0, 411.5], [388.5, 411.5], [394.5, 411.5],
          ];
      const tblTopGeo = new THREE.BoxGeometry(1.5, 0.85, 0.06);
      const tblLegGeo = new THREE.BoxGeometry(0.1, 0.72, 0.72);
      const chairGeo = new THREE.BoxGeometry(0.42, 0.42, 0.44);
      rows.forEach(([tx, ty], idx) => {
        if (grp) {
          const top = new THREE.Mesh(tblTopGeo, tableMat);
          top.position.set(tx, ty, fz + 0.75);
          const legL = new THREE.Mesh(tblLegGeo, legMat);
          legL.position.set(tx - 0.62, ty, fz + 0.36);
          const legR = new THREE.Mesh(tblLegGeo, legMat);
          legR.position.set(tx + 0.62, ty, fz + 0.36);
          grp.add(top, legL, legR);
          for (const dy of [-0.66, 0.66]) {
            for (const dx of [-0.42, 0.42]) {
              const ch = new THREE.Mesh(chairGeo, seatMat);
              ch.position.set(tx + dx, ty + dy, fz + 0.22);
              grp.add(ch);
            }
          }
        }
        if (idx < 4) {
          this._seats.push({
            id: `${siteId.toLowerCase()}-2f-seat-${idx + 1}`,
            x: tx - 0.42,
            y: ty - 0.66,
            z: fz,
            heading: 0,
            deskLocalZ: 0.785,
            deskForward: 0.50,
            deskLateralOffset: 0,
            label: `${siteId === 'FOOD1' ? '树蕙园' : '天行健'} 2F 餐桌座`,
          });
        }
      });
      if (grp && this.scene) {
        this._registerOwnedFromGroup(grp);
        this.scene.add(grp);
        this._activeGroup = grp;
      }
    }
  }

  /** 精细化搭建 21A（男生宿舍）/ 21B（女生宿舍）1F 门厅与 2F–12F 竖井对齐电梯及合规格房间书桌（P2-23 / P3-10）。 */
  setupDormInterior(siteId, floor, rooms = []) {
    this.clearScene();
    if (!this.scene) return;
    this._activeSiteId = siteId;
    const lvl = floor?.level ?? 1;
    this._activeLevel = lvl;
    const isBoys = siteId === 'D21A';
    const fz = floor?.z ?? 0;
    // P2-23：1F–12F 电梯竖井与门厅牌匾严格固定对齐 1F 竖井 XY（D21A: -1171.4, 79.5；D21B: -1163.0, 138.3）
    const shaftBaseX = isBoys ? -1176.0 : -1167.6;
    const shaftBaseY = isBoys ? 76.9 : 135.7;
    const cx = lvl === 1 ? (floor?.x ?? shaftBaseX) : shaftBaseX;
    const cy = lvl === 1 ? (floor?.y ?? shaftBaseY) : shaftBaseY;

    const grp = new THREE.Group();
    grp.name = `${siteId}-${lvl}F-精装`;
    const wallMat = new THREE.MeshStandardMaterial({ color: isBoys ? 0xeef3f8 : 0xfaf0f3, roughness: 0.78 });
    const accentMat = new THREE.MeshStandardMaterial({ color: isBoys ? 0x2a66c9 : 0xd96b8c, roughness: 0.52 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xbac4d0, metalness: 0.65, roughness: 0.28 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb5865a, roughness: 0.68 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x252c36, roughness: 0.55 });

    // 醒目公寓牌匾（P3-10：1F–12F 绝不提及不存在的 B1；P2-23：固定对齐竖井大厅，不横跨宿舍）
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
      ctx.fillText(`${lvl === 1 ? '1F 门厅 · 宿管值班 · 电梯厅' : `${lvl}F 宿舍层 · 电梯直达 1F–12F`}`, w / 2, h / 2 + 44);
    });
    if (signTex) {
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(lvl === 1 ? 5.6 : 3.2, 0.14, 0.92), new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.28 }));
      plaque.position.set(shaftBaseX, shaftBaseY + 4.8, fz + 2.75);
      grp.add(plaque);
    }

    // 真实可乘金属双开电梯（各楼层严格对齐 1F 竖井 XY，仅 z 随楼层变）
    const elX = shaftBaseX + 4.6;
    const elY = shaftBaseY + 2.6;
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
      ctx.fillText(`${lvl}F`, w / 2, h / 2);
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
      // Round 6 Bugfix：21A/21B 2F~12F 直接绑定全部原版房间隔墙/家具碰撞与每间原版 4 电脑+4 上铺床铺，彻底告别额外假床穿模！
      this._registerDormRoomsPhysicsAndProps(siteId, lvl, fz, rooms, isBoys ? '21A 男生宿舍' : '21B 女生宿舍');
    }

    this._registerOwnedFromGroup(grp);
    this.scene.add(grp);
    this._activeGroup = grp;
    this._syncDoorBlockers();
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

    const addRoomNativeDoor = (dx, dy, dz, yaw, labelText, openKey) => {
      const openByDefault = isDoorDefaultOpen(openKey);
      const initAngle = openByDefault ? Math.PI * 0.52 : 0;
      const doorGrp = new THREE.Group();
      doorGrp.position.set(dx, dy, dz);
      doorGrp.rotation.z = yaw;

      // 单一木门枢轴扇：复用共享几何与材质，零重复分配与泄漏
      const pivot = new THREE.Group();
      pivot.position.set(-0.54, 0, 0);
      pivot.rotation.z = initAngle;

      const leaf = new THREE.Mesh(SHARED_DOOR_LEAF_GEO, SHARED_DOOR_LEAF_MAT);
      leaf.position.set(0.54, 0, 1.14);
      const handleOut = new THREE.Mesh(SHARED_DOOR_HANDLE_GEO, SHARED_DOOR_HANDLE_MAT);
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
        // P2-24：补齐 panel|blue|wt 恢复全校 52 间教室后门
        if (/lecture|wh|group|interactive|seminar|study|computer|traditional|panel|blue|wt/.test(row[2] || '')) {
          addRoomNativeDoor(wx2, wy2, doorZ, yaw, `${baseName}后门`, `${siteId}|${lvl}|${idx}|b`);
        }
      });
    }

    this._registerOwnedFromGroup(grp);
    this.scene.add(grp);
    this._activeGroup = grp;
    this._syncDoorBlockers();
  }

  update(dt) {
    const step = Math.min(0.05, Math.max(0, Number(dt) || 0));
    for (const dr of this._doors) {
      if (dr.pivot) dr.pivot.rotation.z += (dr.targetAngle - dr.pivot.rotation.z) * Math.min(1, step * 8);
    }
    // Round 6 (U-21)：乾健体育馆篮球拍打反弹 + 滚停与球场边界反弹
    const r = 0.145;
    for (let i = 0; i < this._basketballs.length; i++) {
      const b = this._basketballs[i];
      if (b.dribbleTimer > 0) {
        b.dribbleTimer = Math.max(0, b.dribbleTimer - step);
        b.dribbleElapsed += step;
        const bounceCycle = Math.floor(b.dribbleElapsed / 0.42);
        if (bounceCycle > b.lastBounceCount) {
          b.lastBounceCount = bounceCycle;
          this.playBasketballThump();
        }
        const phase = (b.dribbleElapsed % 0.42) / 0.42;
        b.z = b.floorZ + r + Math.sin(phase * Math.PI) * 0.92;
        b.x += b.vx * 0.35 * step;
        b.y += b.vy * 0.35 * step;
      } else if (Math.abs(b.vx) > 0.04 || Math.abs(b.vy) > 0.04 || Math.abs(b.vz) > 0.04 || b.z > b.floorZ + r + 0.005) {
        b.vz -= 16.5 * step;
        b.z += b.vz * step;
        if (b.z <= b.floorZ + r) {
          b.z = b.floorZ + r;
          if (Math.abs(b.vz) > 1.2) {
            b.vz = -b.vz * 0.58;
            this.playBasketballThump();
          } else {
            b.vz = 0;
          }
        }
        b.x += b.vx * step;
        b.y += b.vy * step;
        const drag = Math.exp(-1.55 * step);
        b.vx *= drag;
        b.vy *= drag;
        if (Math.hypot(b.vx, b.vy) < 0.04) { b.vx = 0; b.vy = 0; }
      }
      if (b.bounds) {
        if (b.x < b.bounds.minX) { b.x = b.bounds.minX; b.vx = Math.abs(b.vx) * 0.72; }
        else if (b.x > b.bounds.maxX) { b.x = b.bounds.maxX; b.vx = -Math.abs(b.vx) * 0.72; }
        if (b.y < b.bounds.minY) { b.y = b.bounds.minY; b.vy = Math.abs(b.vy) * 0.72; }
        else if (b.y > b.bounds.maxY) { b.y = b.bounds.maxY; b.vy = -Math.abs(b.vy) * 0.72; }
      }
      if (b.mesh) {
        b.mesh.position.set(b.x, b.y, b.z);
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 0.05) {
          b.mesh.rotation.x += spd * step * 4.5;
          b.mesh.rotation.y += spd * step * 3.0;
        }
      }
    }
  }

  dispose() {
    for (const tid of this._dingTimers) clearTimeout(tid);
    this._dingTimers.clear();
    this.music.dispose();
    this.clearScene();
    if (this._audioCtx) {
      try { this._audioCtx.close?.(); } catch { /* ignore */ }
      this._audioCtx = null;
    }
  }
}
