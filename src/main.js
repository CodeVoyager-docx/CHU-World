import * as THREE from 'three';
import './styles/main.css';
import { AssetLoader } from './world/assetLoader.js';
import { BootWatchdog } from './world/bootWatchdog.js';
import { CampusRenderer } from './world/campusRenderer.js';
import { buildLuckinBvhTriangles } from './world/campusDisplays.js';
import { buildCampusAdditions, buildCanteen2FBvhTriangles } from './world/campusAdditions.js';
import { buildCorridorBvhTriangles } from './world/mingyuanCorridorCurve.js';
import { DormAndClassroomManager } from './world/dormAndClassroom.js';
import { CampusCatManager } from './entities/campusCatManager.js';
import { closestPointOnPolygon, createCollisionWorld, pointInPolygon, toPolygon } from './physics/collision.js';
import { createElevationField } from './world/elevation.js';
import { createCampusIndex } from './world/campusIndex.js';
import { IndoorManager } from './world/indoorManager.js';
import {
  BIKE_FOOTPRINTS, CAR_FOOTPRINTS, SHUTTLE_FOOTPRINTS, rescueVehicle, vehicleBlocked,
  createBikeState, createCarState, createPlayerState, getStanceHeight, PHYSICS, stepBike, stepCar, stepSwim, stepWalk,
} from './physics/movement.js';
import { OUTFIT_CONFIGS, PlayerAvatar } from './entities/stylizedCharacter.js';
import { SpiderWebSystem } from './entities/spiderWebSystem.js';
import { VehicleManager } from './entities/vehicleManager.js';
import { FirstPersonCockpitRig, getCatalogStats } from './entities/vehicleCatalog.js';
import { HijackOrchestrator } from './entities/hijackSystem.js';
import {
  CampusClock,
  SHUTTLE_DRIVER_SEAT,
  SHUTTLE_PASSENGER_SEATS,
  ShuttleManager,
  computeShuttleSeatWorldPose,
} from './entities/shuttleManager.js';
import { NpcManager } from './entities/npcManager.js';
import { CampusLifeManager } from './entities/campusLifeManager.js';
import { TeleportEffectManager } from './entities/teleportBeam.js';
import { CameraController } from './camera/cameraController.js';
import { createPointerLook, pointerControls } from './camera/pointerLook.js';
import { Minimap } from './ui/minimap.js';
import { FullMapModal } from './ui/fullMapModal.js';
import { AudioDirector } from './audio/audioDirector.js';
import { FeedbackModal } from './ui/feedbackModal.js';
import { createMapBaseCache } from './ui/mapDrawing.js';
import { Hud } from './ui/hud.js';
import { SettingsModal } from './ui/settingsModal.js';
import { SnakeGameModal } from './ui/snakeGameModal.js';
import {
  ACTIVITY_PRESETS, APP_VERSION, getSpiderBadgeState, ENTERABLE_ID_SET, OUTFIT_PRESETS, QUALITY_PRESETS, SHUTTLE_SCHEDULE, SPAWN_POINT, TIME_PRESETS, WEATHER_PRESETS, isFlightBannedSite, resolveTimePresetForMinutes,
} from './world/constants.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

let hud = null;
let loader = null;
let core = null;
let collision = null;
let elevation = null;
let index = null;
let renderer = null;
let campusAdditions = null;
let controller = null;
let avatar = null;
let spiderWeb = null;
let vehicleManager = null;
let clock = null;
let shuttleManager = null;
let npcManager = null;
let catManager = null;
let dormClassroom = null;
let indoorManager = null;
let effects = null;
let cockpitRig = null;
let hijackSystem = null;
let campusLife = null;
let snakeModal = null;
let minimap = null;
let fullMap = null;
let feedback = null;
let music = null;
let settings = null;
let baseCache = null;
let camera = null;
let canvas = null;

let booted = false;
let currentBootEpoch = 0;
let activeBootAbort = null;
let bootWatchdog = null;
const bootGuard = typeof window !== 'undefined' ? (window.__CHU_BOOT_GUARD__ || null) : null;
let pointerDrag = null;
let hiddenCaptureId = null;
let cursorVisible = false; // 默认隐藏鼠标指针，主动按 Alt / Option 才召唤指针
let pointerLook = null;
let cursorBeforeAlt = null;
let mobileFlyUpHeld = false;
let mobileFlyDownHeld = false;
let lastTime = 0;
let nextStatusAt = 0;
let nextInteractAt = 0;
let lastTabletUpdateAt = 0;
let nextFullMapSyncAt = 0;
let lastBumpSoundAt = 0;
let lastFlightBanToastAt = 0;
let lastTickErrLogAt = 0;
let lastOcclusionHintAt = 0;
let flightDaySeconds = 0;
let flightNightHintShown = false;
try { flightNightHintShown = localStorage.getItem('CHU-World-flight-night-hint') === '1'; } catch { /* ignore */ }
let cursorHintTimer;
let webTargetHit = null;
let nextWebProbeAt = 0;
let jumpQueued = false;
let doubleTapSprint = false;
let shiftHeld = false; // IME 免疫的 Shift 实时校准状态
let lastTap = null;
let currentInteract = null;
let activeDialogNpc = null;
let activeSunkenShop = null;
let doorCooldown = 0;
const keys = new Set();

const app = {
  ready: false,
  mode: 'roam', // 'roam' | 'indoor-roam'
  viewMode: 'third',
  vehicleKind: null, // null | 'bike' | 'car' | 'shuttle'
  carInvincible: false, // Round 7/8 Bugfix (#14)：汽车无敌穿墙模式（快捷键 X，仅驾驶汽车生效）
  drivingShuttle: null, // 抢走后自由驾驶中的小白车句柄
  player: createPlayerState(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z, SPAWN_POINT.yaw),
  bikeState: createBikeState(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z, SPAWN_POINT.yaw),
  carState: createCarState(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z, SPAWN_POINT.yaw),
  indoor: null, // { site, floors, currentIndex, returnPos }
  seated: null, // { seat, mode: 'study'|'music'|'course', elapsedSec, courseIdx }
  resting: null, // U-21：独立于 seated 的宿舍床铺睡觉态 { type: 'sleep', bed, elapsed, phase, clockAdvanced }
  swimPool: null, // U-21：当前游泳所在水池对象
  _preShuttleOutfit: null, // R6-EX5：抢小白客串司机前保存的穿搭 ID，下车自动恢复
  teleportAnim: null, // { from, to, targetYaw, label, landed, endBeamSpawned }
  timeOfDay: 'day',
  weather: 'clear',
  activity: 'daily',
  quality: 'normal',
  sensitivity: 1,
  themeSetting: 'auto',
  resolvedTheme: 'light',
  gender: 'male',
  outfit: 'changda-blue',
  photoHidden: false,
  spiderMode: false,
  currentZone: '逸夫图书馆附近',
  teleportCount: 0,
  frameCount: 0,
  tickErrorCount: 0,
  bootError: null,
  lastExitAttempt: null, // U-19：下车诊断埋点
};

const ZERO_INPUT = Object.freeze({
  forward: 0, strafe: 0, run: false, turn: 0, lookY: 0, jumpPressed: false,
});

function nextFrame() {
  return new Promise(resolve => requestAnimationFrame(resolve));
}
function timePreset(id) {
  return TIME_PRESETS.find(p => p.id === id) ?? TIME_PRESETS[0];
}
function weatherPreset(id) {
  return WEATHER_PRESETS.find(p => p.id === id) ?? WEATHER_PRESETS[0];
}
function activityPreset(id) {
  return ACTIVITY_PRESETS.find(p => p.id === id) ?? ACTIVITY_PRESETS[0];
}
function outfitPreset(id) {
  return OUTFIT_PRESETS.find(p => p.id === id) ?? OUTFIT_PRESETS[0];
}
function anyModalOpen() {
  const welcome = $('welcome-modal');
  return Boolean(fullMap?.isOpen || feedback?.isOpen || settings?.isOpen || snakeModal?.isOpen || hud?.isElevatorOpen?.() || (welcome && !welcome.hidden));
}

/** Round 6 (U-14)：纯判定函数 —— 宿舍楼、食堂、体育馆（含游泳馆）、商业街所有商铺（含下沉商铺）内部禁止飞行。 */
function isFlightBannedIndoor(state = app) {
  if (!state) return false;
  if (state.mode === 'indoor-roam' && isFlightBannedSite(state.indoor?.site)) return true;
  if (activeSunkenShop) return true;
  return false;
}

function syncFlightBannedUi() {
  hud?.setFlightBanned?.(isFlightBannedIndoor(app));
}

function toastFlightBanned(msg = '当前室内场所禁止飞行，请步行探索') {
  const now = performance.now();
  if (now - lastFlightBanToastAt < 1500) return;
  lastFlightBanToastAt = now;
  hud?.toast?.(msg, { tone: 'warn', duration: 2200 });
}

function enforceIndoorFlightBan() {
  const banned = isFlightBannedIndoor(app);
  hud?.setFlightBanned?.(banned);
  if (!banned) return false;
  if (app.player.flying || spiderWeb?.isActive?.()) {
    const activeFloor = app.mode === 'indoor-roam' && app.indoor
      ? app.indoor.floors[app.indoor.currentIndex]
      : null;
    const sampled = renderer?.bvhCollider?.floorReady
      ? renderer.bvhCollider.sampleWalkableFloor(app.player.x, app.player.y, app.player.z, { maxStepUp: 0.45, maxStepDown: 2.5 })
      : null;
    const floorZ = Number.isFinite(sampled)
      ? sampled
      : (activeFloor ? activeFloor.z : elevation.sample(app.player.x, app.player.y, app.player.z));
    exitFlightState({ resetVelocity: true });
    app.player.z = floorZ;
    app.player.onGround = true;
    app.player.jumpCount = 0;
    app.player.takeoffZ = floorZ;
    toastFlightBanned('已进入禁飞室内区域，自动平稳落地');
    return true;
  }
  return false;
}

/** Round 6 (U-21)：退出游泳模式并安全置回陆地（不残留游泳态）。 */
function clearSwimmingState({ landPos = null, announce = false } = {}) {
  if (!app.player.swimming && !app.swimPool) return false;
  app.player.swimming = false;
  app.player.swimPool = null;
  app.player.swimPushEdgeTime = 0;
  app.swimPool = null;
  if (landPos) {
    app.player.x = landPos.x;
    app.player.y = landPos.y;
    app.player.z = landPos.z;
    app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
    app.player.onGround = true;
    app.player.jumpCount = 0;
    app.player.takeoffZ = landPos.z;
    campusLife?.playSplashSound?.(false);
  }
  if (announce) hud.toast('已安全上岸', { duration: 1500 });
  return true;
}

function enterSwimming(entry) {
  if (!entry?.pool || app.vehicleKind || app.resting) return false;
  closeNpcDialog();
  standUpFromSeat({ announce: false });
  resetStance();
  exitFlightState({ resetVelocity: true });
  app.swimPool = entry.pool;
  app.player.swimming = true;
  app.player.swimPool = entry.pool;
  app.player.swimPushEdgeTime = 0;
  app.player.x = entry.entryPos.x;
  app.player.y = entry.entryPos.y;
  app.player.z = entry.entryPos.z;
  app.player.heading = entry.heading ?? app.player.heading;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.onGround = false;
  campusLife?.playSplashSound?.(true);
  effects?.spawnJumpBurst?.(entry.entryPos.x, entry.entryPos.y, (entry.waterZ ?? -0.18) + 0.05, 0x79f5ff, true);
  hud.toast(`已进入${entry.pool.name}游泳 · Shift 加速 · 游近岸边按 F 或推岸自动上岸`, { tone: 'success', duration: 3000 });
  return true;
}

/** Round 7 (R7-EX3) & Bugfix (#1)：宿舍床铺睡觉（切过道正侧面平视第三人称，贴实床垫、闭眼/ZZZ/鼻涕泡、零穿墙过渡帧）。 */
function startBedSleep(bed) {
  if (!bed || app.resting || app.vehicleKind || app.player.swimming) return false;
  closeNpcDialog();
  standUpFromSeat({ announce: false });
  resetStance();
  exitFlightState({ resetVelocity: true });
  clearInputState();
  const prevViewMode = controller?.viewMode ?? app.viewMode ?? 'first';
  const prevZoom = controller?.zoomGoal ?? 6.2;
  const prevPitch = controller?.pitch ?? -0.14;
  const prevIndoorPreset = controller?.indoorViewPreset ?? 'semi-top';
  const prevIndoorUserLocked = Boolean(controller?.indoorUserLocked);
  app.resting = {
    type: 'sleep',
    bed,
    elapsed: 0,
    prevViewMode,
    prevZoom,
    prevPitch,
    prevIndoorPreset,
    prevIndoorUserLocked,
  };
  app.player.x = bed.x;
  app.player.y = bed.y;
  app.player.z = bed.mattressZ ?? (bed.z + 0.52);
  app.player.heading = bed.heading ?? 0;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.onGround = true;
  if (controller) {
    const yaw = Number.isFinite(bed.sleepCamYaw) ? bed.sleepCamYaw : ((bed.heading ?? 0) + Math.PI * 0.5);
    const zoom = Number.isFinite(bed.sleepZoom) ? bed.sleepZoom : 1.70;
    controller.snapSleepPose({
      yaw,
      pitch: -0.05,
      zoom,
      focus: bed.sleepFocus ?? { x: bed.x, y: bed.y, z: app.player.z + 0.32 },
    });
    app.viewMode = 'third';
    hud.setFirstPerson('third');
    if (app.mode === 'indoor-roam') hud.setIndoorViewPresetLabel('semi-top');
  }
  hud.setFirstPersonMusicOverlay?.(false);
  hud.setInteractPrompt(null);
  hud.toast('💤 已上床入睡 · 移动鼠标自由环视 · 按 Esc / Space / F 起床', { tone: 'success', duration: 2800 });
  return true;
}

function cancelOrFinishBedSleep({ cancelled = true } = {}) {
  const rest = app.resting;
  if (!rest) return false;
  const el = $('door-transition');
  if (el) el.classList.remove('is-active');
  const wake = rest.bed?.wakePos ?? { x: rest.bed?.x ?? app.player.x, y: rest.bed?.y ?? app.player.y, z: rest.bed?.z ?? app.player.z };
  const prevViewMode = rest.prevViewMode ?? 'first';
  const prevZoom = rest.prevZoom ?? 6.2;
  const prevPitch = rest.prevPitch ?? -0.14;
  const prevIndoorPreset = rest.prevIndoorPreset ?? 'semi-top';
  const prevIndoorUserLocked = Boolean(rest.prevIndoorUserLocked);
  app.resting = null;
  app.player.x = wake.x;
  app.player.y = wake.y;
  app.player.z = wake.z;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.onGround = true;
  if (controller) {
    controller._sleepingActive = false;
    controller.indoorViewPreset = prevIndoorPreset;
    controller.indoorUserLocked = prevIndoorUserLocked;
    controller.zoomGoal = prevZoom;
    controller.pitch = prevPitch;
    controller.setViewMode(prevViewMode);
    app.viewMode = controller.viewMode;
    hud.setFirstPerson(app.viewMode);
    if (app.mode === 'indoor-roam') hud.setIndoorViewPresetLabel(controller.indoorViewPreset);
  }
  hud.toast(cancelled ? '已起床离开床铺' : '已起床', { duration: 1600 });
  return true;
}

function openWelcomeModal() {
  const modal = $('welcome-modal');
  if (!modal) return;
  closeNpcDialog();
  closeOtherModals();
  if (hud?.isElevatorOpen?.()) hud.hideElevatorModal();
  clearInputState();
  modal.hidden = false;
  syncCursorUi();
}

function closeWelcomeModal({ markSeen = true, start = false } = {}) {
  const modal = $('welcome-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  if (markSeen) {
    try { localStorage.setItem('CHU-World-onboarding-done', '1'); } catch { /* ignore */ }
  }
  // 通过引导页进入时，默认隐藏鼠标指针
  cursorVisible = false;
  handleModalClosed();
  if (start) music?.unlock();
  if (!isTouchPrimaryDevice()) {
    $('cursor-hint-banner').hidden = false;
    clearTimeout(cursorHintTimer);
    cursorHintTimer = setTimeout(hideCursorHint, 8000);
  }
}

function hideCursorHint() {
  clearTimeout(cursorHintTimer);
  $('cursor-hint-banner').hidden = true;
}

// MediaQueryList 会随主输入设备变化更新，避免为高轮询率鼠标每次移动都创建查询。
const coarsePointer = window.matchMedia?.('(pointer: coarse)');
function isTouchPrimaryDevice() {
  return Boolean(coarsePointer?.matches);
}

const { keyLabel: cursorKeyLabel, clickToLock } = pointerControls(navigator);

let cursorToast;
let resumeOnMove = false;
let resumeTimer;

function clearLookRecovery() {
  resumeOnMove = false;
  clearTimeout(resumeTimer);
  cursorToast?.remove();
}

// 回访没有欢迎页手势。关窗或切回时先尝试恢复，浏览器未授予锁时可用首次移动键接续。
function resumeFreeLook({ request = true } = {}) {
  if (!freeLookEnabled() || !document.hasFocus() || document.hidden || pointerLook.isPointerLocked()) return;
  resumeOnMove = !clickToLock && Boolean(canvas.requestPointerLock);
  if (request && resumeOnMove) pointerLook.requestCanvasPointerLock();
  clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => {
    if (!freeLookEnabled() || !document.hasFocus() || pointerLook.isPointerLocked()) return;
    if (app.photoHidden || feedback?.recording || !$('cursor-hint-banner').hidden) return;
    cursorToast?.remove();
    const action = resumeOnMove ? '按 WASD 或单击画面' : '单击画面';
    cursorToast = hud.toast(canvas.requestPointerLock ? action + '开启连续环视' : '当前浏览器仅支持窗口内环视',
      { duration: 5000 });
  }, 300);
}

function freeLookEnabled() {
  return app.ready && !cursorVisible && !anyModalOpen() && !isTouchPrimaryDevice();
}

function syncCursorUi() {
  syncSpiderHUD();
  const hideNow = freeLookEnabled();
  canvas?.classList.toggle('is-cursor-hidden', hideNow);
  document.body?.classList.toggle('is-cursor-hidden', hideNow);
  if (!hideNow) {
    pointerLook?.exitCanvasPointerLock();
    clearLookRecovery();
  }
  hud?.setCursorVisibleBadge?.(Boolean(cursorVisible && !isTouchPrimaryDevice()), cursorKeyLabel);
}

function setCursorVisible(visible, { announce = false } = {}) {
  if (isTouchPrimaryDevice()) return;
  controller?.resetCabinLook();
  cursorVisible = Boolean(visible);
  if (!cursorVisible && pointerDrag) {
    try { canvas?.releasePointerCapture(pointerDrag.pointerId); } catch { /* ignore */ }
    pointerDrag = null;
    canvas?.classList.remove('is-dragging');
    controller?.endDrag?.();
  }
  pointerLook?.resetMotion();
  syncCursorUi();
  if (!cursorVisible) resumeFreeLook();
  cursorToast?.remove();
  cursorToast = announce && cursorVisible
    ? hud?.toast('已召唤鼠标指针，可点击界面或按左键拖移视角', { tone: 'success', duration: 2200 })
    : null;
}

function togglePointerCursorMode() {
  if (!app.ready || anyModalOpen() || isTouchPrimaryDevice()) return;
  setCursorVisible(!cursorVisible, { announce: true });
}

function resetStance() {
  if (!app.player) return;
  app.player.stance = 'stand';
  app.player.capsuleHeight = PHYSICS.STAND_HEIGHT;
}

function canChangeStanceHeight(targetStance) {
  const targetH = getStanceHeight(targetStance);
  const currentH = app.player.capsuleHeight ?? getStanceHeight(app.player.stance);
  if (targetH <= currentH + 0.02) return true;
  if (!renderer?.bvhCollider?.hasHeadroom) return true;
  return renderer.bvhCollider.hasHeadroom(
    app.player.x,
    app.player.y,
    app.player.z,
    targetH,
    { indoor: app.mode === 'indoor-roam' },
  );
}

function setPlayerStance(nextStance, { announce = true } = {}) {
  if (!app.ready || app.player.flying || app.vehicleKind || app.seated || app.resting || app.player.swimming || app.teleportAnim) return false;
  const normalized = nextStance === 'prone' ? 'prone' : (nextStance === 'crouch' ? 'crouch' : 'stand');
  if (app.player.stance === normalized) return true;
  if (!canChangeStanceHeight(normalized)) {
    if (announce) hud?.toast?.('头顶空间不足，无法起身', { tone: 'warn', duration: 1600 });
    return false;
  }
  app.player.stance = normalized;
  app.player.capsuleHeight = getStanceHeight(normalized);
  if (announce) {
    const label = normalized === 'prone' ? '趴下姿态（按 Z 或 Space 起身）' : (normalized === 'crouch' ? '下蹲姿态（按 C 或 Space 起身）' : '已恢复站立');
    hud?.toast?.(label, { duration: 1300 });
  }
  return true;
}

function togglePlayerStance(kind) {
  const next = app.player.stance === kind ? 'stand' : kind;
  return setPlayerStance(next, { announce: true });
}
function canTeleportNow() {
  return !app.vehicleKind;
}

function syncShiftFromEvent(e) {
  const shift = e.code === 'ShiftLeft' || e.code === 'ShiftRight';
  if (shift && e.type === 'keydown') {
    shiftHeld = true;
    return;
  }
  if (shift) keys.delete(e.code);
  if (e.shiftKey === false || (shift && !keys.has('ShiftLeft') && !keys.has('ShiftRight'))) {
    if (shift || shiftHeld) doubleTapSprint = false;
    keys.delete('ShiftLeft');
    keys.delete('ShiftRight');
    shiftHeld = false;
  } else if (e.shiftKey) shiftHeld = true;
}

function clearInputState() {
  controller?.resetCabinLook();
  controller?.cancelRampStuntCam();
  keys.clear();
  jumpQueued = false;
  doubleTapSprint = false;
  shiftHeld = false;
  lastTap = null;
  mobileFlyUpHeld = false;
  mobileFlyDownHeld = false;
  pointerLook?.resetMotion();
  if (pointerDrag) {
    try { canvas?.releasePointerCapture(pointerDrag.pointerId); } catch { /* ignore */ }
    pointerDrag = null;
    canvas?.classList.remove('is-dragging');
  }
  if (hiddenCaptureId !== null) {
    try { canvas?.releasePointerCapture(hiddenCaptureId); } catch { /* ignore */ }
    hiddenCaptureId = null;
  }
  controller?.endDrag?.();
  hud?.resetControls?.();
}

function formatMmSs(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(s / 60)).padStart(2, '0');
  const r = String(s % 60).padStart(2, '0');
  return `${m}:${r}`;
}

function standUpFromSeat({ announce = false } = {}) {
  if (!app.seated) {
    hud?.setFirstPersonMusicOverlay?.(false);
    return;
  }
  const { exitX, exitY } = app.seated.seat;
  if (Number.isFinite(exitX) && Number.isFinite(exitY)) {
    app.player.x = exitX;
    app.player.y = exitY;
  }
  app.seated = null;
  avatar?.setSeatProps?.({ deskProp: null, hasHeadphones: false, mode: null });
  hud.setSeatHUD(null);
  hud?.setFirstPersonMusicOverlay?.(false);
  if (announce) hud.toast('已起身');
}

const SEAT_MODE_ORDER = ['study', 'music', 'course'];
function cycleSeatMode(current, delta = 1) {
  const idx = Math.max(0, SEAT_MODE_ORDER.indexOf(current));
  return SEAT_MODE_ORDER[(idx + delta + SEAT_MODE_ORDER.length) % SEAT_MODE_ORDER.length];
}

function setSeatMode(mode) {
  if (!app.seated) return;
  app.seated.mode = mode;
  app.seated.elapsedSec = 0;
  const courses = dormClassroom?.getCourses?.() ?? [];
  const course = courses[app.seated.courseIdx % Math.max(1, courses.length)];
  // R7-EX4 & Bugfix (#2)：全场景一/三人称模式聚焦视觉反馈（自习翻开笔记本写字+马克杯、听歌头戴耳机+高清音乐平板+轻柔音符层、听网课高清视频平板+便签）
  if (mode === 'music') {
    avatar?.setSeatProps?.({ deskProp: 'studyTrio', hasHeadphones: true, mode: 'music' });
    avatar?.updateDeskTablet?.({ ...music?.playback(), mode: 'music' });
    hud.toast('🎧 听歌模式 · 已戴上头戴式耳机（←/→ 可切换模式）', { duration: 1800 });
  } else if (mode === 'course') {
    avatar?.setSeatProps?.({ deskProp: 'studyTrio', hasHeadphones: false, mode: 'course' });
    hud?.setFirstPersonMusicOverlay?.(false);
    avatar?.updateDeskTablet?.({ playing: false, mode: 'course', courseTitle: course?.title ?? '', progress: 0, elapsedSec: 0 });
    hud.toast(`💻 网课模式 · 平板播放「${course?.title ?? '在线课程'}」（←/→ 可切换模式）`, { duration: 1800 });
  } else {
    avatar?.setSeatProps?.({ deskProp: 'studyTrio', hasHeadphones: false, mode: 'study' });
    hud?.setFirstPersonMusicOverlay?.(false);
    avatar?.updateDeskTablet?.({ playing: false, mode: 'study', elapsedSec: 0 });
  }
  const status = mode === 'music'
    ? '听歌放松 · 耳机与音乐平板同步中（←/→ 切模式）'
    : mode === 'course'
      ? `听网课 · ${course?.title ?? '课程'} (0%)（←/→ 切模式）`
      : '专注自习 · 书写笔记 00:00（←/→ 切模式）';
  hud.setSeatHUD({ title: app.seated.seat.label, mode, status }, {
    onMode: m => setSeatMode(m),
    onStand: () => standUpFromSeat({ announce: true }),
  });
}

function sitDownAtSeat(seat) {
  closeNpcDialog();
  resetStance();
  app.seated = { seat, mode: 'study', elapsedSec: 0, courseIdx: Math.floor(Math.random() * 4) };
  app.player.x = seat.x;
  app.player.y = seat.y;
  app.player.z = seat.z;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.heading = seat.heading ?? 0;
  controller.yaw = seat.heading ?? 0;
  if (controller.viewMode === 'first') {
    controller.pitch = -0.38;
  }
  avatar?.setDeskPlacement?.({
    deskLocalZ: seat.deskLocalZ ?? 0.80,
    deskForward: seat.deskForward ?? 0.50,
    deskLateralOffset: seat.deskLateralOffset ?? 0,
  });
  avatar?.setSeatProps?.({ deskProp: 'studyTrio', hasHeadphones: false, mode: 'study' });
  avatar?.updateDeskTablet?.({ playing: false, mode: 'study', elapsedSec: 0 });
  hud?.setFirstPersonMusicOverlay?.(false);
  hud.setInteractPrompt(null);
  hud.setSeatHUD({
    title: seat.label,
    mode: 'study',
    status: '专注自习 · 书写笔记 00:00（←/→ 切模式）',
  }, {
    onMode: m => setSeatMode(m),
    onStand: () => standUpFromSeat({ announce: true }),
  });
}

/** P2-05 & P1-04：统一退出飞行与取消蛛丝的原子收口，杜绝任何入口残留 flying/webActive。 */
function exitFlightState({ resetVelocity = true } = {}) {
  if (app.player) {
    app.player.flying = false;
    app.player.airborneTime = 0;
    if (resetVelocity) {
      app.player.vx = 0;
      app.player.vy = 0;
      app.player.vz = 0;
      app.player.actualSpeed = 0;
    }
  }
  keys.delete('KeyC');
  mobileFlyUpHeld = false;
  mobileFlyDownHeld = false;
  setSpiderMode(false, { silent: true });
}

/** P2-05：所有上车入口的统一前置清理（起身、关对话、清姿态、退飞行与取消蛛丝）。 */
function prepareForVehicleMount() {
  doubleTapSprint = false;
  lastTap = null;
  closeNpcDialog();
  standUpFromSeat({ announce: false });
  resetStance();
  exitFlightState({ resetVelocity: true });
}

function openDormElevator() {
  if (app.mode !== 'indoor-roam' || !app.indoor) return false;
  // P1-12：拍照模式下不隐身弹电梯锁死界面
  if (app.photoHidden) exitPhotoMode();
  const sid = app.indoor.site.id;
  if (sid !== 'D21A' && sid !== 'D21B') return false;
  closeNpcDialog();
  closeOtherModals();
  clearInputState();
  const curLabel = app.indoor.floors[app.indoor.currentIndex]?.label ?? '1F';
  const floors = app.indoor.floors.map((f, index) => ({ index, label: f.label, level: f.level }));
  hud.showElevatorModal({
    title: sid === 'D21A' ? '21A 男生宿舍电梯' : '21B 女生宿舍电梯',
    currentLabel: curLabel,
    floors,
    onSelect: idx => {
      dormClassroom?.playElevatorDing?.();
      playDoorTransition();
      switchIndoorFloor(idx);
      syncCursorUi();
      const target = app.indoor?.floors?.[idx];
      if (target) hud.toast(`电梯已到达 ${target.label} · ${target.name}`, { tone: 'success' });
    },
  });
  syncCursorUi();
  return true;
}

function refreshSpecialInterior(siteId, floor) {
  if (!dormClassroom) return;
  if (siteId === 'D21A' || siteId === 'D21B') {
    const rooms = index?.getRoomsForSiteFloor?.(siteId, floor?.level ?? 1) ?? [];
    dormClassroom.setupDormInterior(siteId, floor, rooms);
  } else if (/^D\d/.test(siteId)) {
    // Round 6 (U-21)：全校其余 23 栋学生公寓均配备可睡觉床铺与可玩贪吃蛇电脑
    const rooms = index?.getRoomsForSiteFloor?.(siteId, floor?.level ?? 1) ?? [];
    dormClassroom.setupGenericDormInterior(siteId, floor, rooms);
  } else if (siteId === 'GYM') {
    // Round 6 (U-21)：乾健体育馆 1F 篮球场放置 3 个共享球体可拍篮球
    dormClassroom.setupGymInterior(siteId, floor);
  } else if (/^(W[MXH]|WT)/.test(siteId)) {
    // 全部教学楼（明远/修远/鸿远/图文）全部楼层：单一可开关木门（50% 默认开 / 50% 默认关）
    const rooms = index?.getRoomsForSiteFloor?.(siteId, floor?.level ?? 1) ?? [];
    dormClassroom.setupTeachingCorridorDoor(siteId, floor, rooms);
  } else {
    dormClassroom.setupStandardSeats(siteId, floor);
  }
}

function closeNpcDialog() {
  activeDialogNpc = null;
  hud?.showNpcDialog(null);
}

function handleModalClosed() {
  clearInputState();
  syncCursorUi();
  // 等同一操作中的弹窗切换完成，保留本次点击或按键的用户激活。
  queueMicrotask(() => {
    if (anyModalOpen()) return;
    try { canvas?.focus({ preventScroll: true }); } catch { /* ignore */ }
    resumeFreeLook();
  });
}

function closeOtherModals(keep = null) {
  if (fullMap && fullMap !== keep && fullMap.isOpen) fullMap.close();
  if (feedback?.isOpen && feedback !== keep) feedback.close();
  if (settings && settings !== keep && settings.isOpen) settings.close();
  if (snakeModal && snakeModal !== keep && snakeModal.isOpen) snakeModal.close();
}

function openMap(options = {}) {
  if (!app.ready) return;
  closeNpcDialog();
  closeOtherModals(fullMap);
  if (app.photoHidden) exitPhotoMode();
  clearInputState();
  fullMap.setShuttles(shuttleManager?.getMapMarkers() ?? []);
  fullMap.setShuttleLoop(shuttleManager?.loop ?? null);
  fullMap.setPlayer({ x: app.player.x, y: app.player.y, yaw: controller?.yaw ?? app.player.heading ?? 0, heading: app.player.heading ?? controller?.yaw ?? 0 });
  fullMap.setCanTeleport(canTeleportNow());
  fullMap.open({ focusSearch: Boolean(options.focusSearch), query: options.query });
  syncCursorUi();
  if (options.siteId) fullMap.selectSiteById(options.siteId, true);
}

function openSearch() {
  openMap({ focusSearch: true });
}

function openFeedback() {
  if (!app.ready || app.teleportAnim || hijackSystem?.isActive?.() || feedback.recording) return;
  const { x, y, z, flying, swimming } = app.player;
  const mode = app.vehicleKind || (app.indoor ? '室内' : '室外') + (app.spiderMode ? '蜘蛛侠' : flying ? '飞行' : swimming ? '游泳' : '步行');
  const zone = app.indoor?.site?.name || app.currentZone;
  const browser = navigator.userAgent.match(/Edg\/[^ ]+|Firefox\/[^ ]+|Chrome\/[^ ]+|Version\/[^ ]+.*Safari\/[^ ]+/g)?.at(-1);
  feedback.open([
    'CHU-World ' + APP_VERSION, zone, mode, '(' + [x, y, z].map(n => n.toFixed(2)).join(', ') + ')',
    '画质 ' + app.quality, browser || navigator.userAgent, innerWidth + '×' + innerHeight,
  ].join(' · '));
}

function openSettings() {
  if (!app.ready) return;
  closeNpcDialog();
  closeOtherModals(settings);
  if (app.photoHidden) exitPhotoMode();
  clearInputState();
  settings.open({
    time: app.timeOfDay,
    weather: app.weather,
    clockMinutes: clock?.minutes ?? SHUTTLE_SCHEDULE.DEFAULT_MINUTES,
    gender: app.gender,
    outfit: app.outfit,
    activity: app.activity,
    quality: app.quality,
    sensitivity: app.sensitivity,
    theme: app.themeSetting,
  });
  syncCursorUi();
}

function applyTheme() {
  const resolved = app.themeSetting === 'auto'
    ? ((app.timeOfDay === 'day' || app.timeOfDay === 'sunset') ? 'light' : 'dark')
    : app.themeSetting;
  app.resolvedTheme = resolved === 'dark' ? 'dark' : 'light';
  document.body.dataset.theme = app.resolvedTheme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', app.resolvedTheme === 'dark' ? '#0b1629' : '#b9d7e8');
}

function setTimeOfDay(id, { announce = false, syncClock = true } = {}) {
  const preset = timePreset(id);
  app.timeOfDay = preset.id;
  renderer?.setTimeOfDay(preset.id);
  const night = preset.id === 'dusk' || preset.id === 'night';
  vehicleManager?.setNight(night);
  shuttleManager?.setNight(night);
  campusAdditions?.setNight?.(night);
  npcManager?.setContext?.({ timeOfDay: preset.id });
  if (syncClock && clock && Number.isFinite(preset.clockMinutes)) {
    clock.setMinutes(preset.clockMinutes);
    npcManager?.setContext?.({ clockMinutes: clock.minutes });
  }
  settings?.setState({ time: preset.id, clockMinutes: clock?.minutes ?? SHUTTLE_SCHEDULE.DEFAULT_MINUTES });
  applyTheme();
  if (announce) {
    hud.toast(`时段：${preset.name}${night ? ' · 彩虹桥流光与车灯已亮起' : ''}`, { tone: 'success' });
  }
}

function setWeather(id, { announce = false } = {}) {
  const preset = weatherPreset(id);
  app.weather = preset.id;
  renderer?.setWeather(preset.id);
  npcManager?.setContext?.({ weather: preset.id });
  settings?.setState({ weather: preset.id });
  if (announce) hud.toast(`天气：${preset.name}`, { tone: 'success' });
}

/** P2-01：时钟变化（滑块 / 同步现实 / tick 跨界）时自动同步时段光影与主题，不回拨时钟。 */
function syncTimePresetToClock() {
  if (!clock) return;
  const target = resolveTimePresetForMinutes(clock.minutes);
  if (target && target !== app.timeOfDay) {
    setTimeOfDay(target, { announce: false, syncClock: false });
  }
}

function setClockMinutes(mins, { announce = false } = {}) {
  if (!clock) return;
  clock.setMinutes(mins);
  npcManager?.setContext?.({ clockMinutes: clock.minutes });
  syncTimePresetToClock();
  const op = shuttleManager?.isOperating?.() ?? clock.isShuttleOperating();
  if (!op && app.vehicleKind === 'shuttle' && !app.drivingShuttle) {
    exitCurrentVehicle({ announce: false });
    hud.toast('当前为小白非运营时段（07:30–21:00），已安全送你至就近站台', { tone: 'warn' });
  }
  hud.updateStatus({ clockText: clock.format() });
  if (announce) hud.toast(`校园时钟：${clock.format()}（${op ? '小白运营中' : '小白非运营时段'}）`);
}

function syncRealClock() {
  if (!clock) return;
  clock.setSyncRealTime(true);
  npcManager?.setContext?.({ clockMinutes: clock.minutes });
  syncTimePresetToClock();
  settings?.setState({ clockMinutes: clock.minutes });
  hud.updateStatus({ clockText: clock.format() });
  hud.toast(`已同步现实时间：${clock.format()}`, { tone: 'success' });
}

function setActivity(id, { announce = false } = {}) {
  const preset = activityPreset(id);
  app.activity = preset.id;
  renderer?.setActivity(preset.mask);
  collision?.setActivityObstaclesEnabled?.(preset.mask);
  settings?.setState({ activity: preset.id });
  if (announce) hud.toast(`校园活动：${preset.name}`, { tone: 'success' });
}

function setQuality(id, { announce = false } = {}) {
  const preset = QUALITY_PRESETS.find(p => p.id === id) ?? QUALITY_PRESETS[1];
  app.quality = preset.id;
  renderer?.setQuality(preset.id);
  npcManager?.setQuality?.(preset.id);
  vehicleManager?.setQuality?.(preset.id);
  settings?.setState({ quality: preset.id });
  if (announce) hud.toast(`画质：${preset.name}`, { tone: 'success' });
}

function setSensitivity(value) {
  controller.setSensitivity(value);
  app.sensitivity = controller.sensitivity;
  settings?.setState({ sensitivity: app.sensitivity });
}

function setThemeSetting(id, { announce = false } = {}) {
  app.themeSetting = ['light', 'dark', 'auto'].includes(id) ? id : 'auto';
  settings?.setState({ theme: app.themeSetting });
  applyTheme();
  if (announce) hud.toast(`界面主题：${app.themeSetting === 'auto' ? '随昼夜' : app.themeSetting === 'dark' ? '深色' : '亮色'}`);
}

function setOutfit(id, { announce = true } = {}) {
  if (!avatar) return;
  const preset = outfitPreset(id);
  const chosen = avatar.setOutfit(preset.id);
  app.outfit = chosen;
  if (preset.gender) app.gender = preset.gender;
  try {
    localStorage.setItem('CHU-World-gender', app.gender);
    localStorage.setItem('CHU-World-outfit', app.outfit);
  } catch { /* ignore */ }
  settings?.setState({ gender: app.gender, outfit: chosen });
  if (announce) hud.toast(`已换装：${preset.name}`, { tone: 'success' });
}

function setGender(gender, firstOutfitId = null) {
  app.gender = gender === 'female' ? 'female' : 'male';
  const nextId = firstOutfitId ?? OUTFIT_PRESETS.find(o => o.gender === app.gender)?.id ?? 'changda-blue';
  setOutfit(nextId, { announce: true });
}

function togglePhotoMode() {
  if (!hud || !app.ready) return;
  closeNpcDialog();
  hideCursorHint();
  app.photoHidden = hud.togglePhotoMode();
  syncSpiderHUD();
}

function exitPhotoMode() {
  if (!hud) return;
  hud.setPhotoMode(false);
  app.photoHidden = false;
  syncSpiderHUD();
}

function toggleFirstPerson() {
  if (!controller) return;
  let view;
  if (app.mode === 'indoor-roam') {
    // P2-20：室内按 V 调用 setIndoorViewPreset 锁定 indoorUserLocked 并保持卡片与快捷栏一致
    const nextPreset = controller.viewMode === 'first' ? 'semi-top' : 'first';
    controller.setIndoorViewPreset(nextPreset);
    hud.setIndoorViewPresetLabel(controller.indoorViewPreset);
    view = controller.viewMode;
  } else {
    view = controller.toggleFirstPerson();
  }
  controller.cancelRampStuntCam();
  app.viewMode = view;
  hud.setFirstPerson(view);
  hud.toast(view === 'first' ? '第一人称视角 · 按 V 切回' : (app.mode === 'indoor-roam' ? '室内斜俯视视角' : '第三人称视角'), { duration: 1500 });
}

function syncTeleportEligibilityToUi() {
  const allowed = canTeleportNow();
  fullMap?.setCanTeleport?.(allowed);
}

function startDriving(rec, kind) {
  prepareForVehicleMount();
  const car = kind === 'car';
  app.vehicleKind = kind;
  if (car) app.carState = createCarState(rec.x, rec.y, rec.z, rec.heading);
  else app.bikeState = createBikeState(rec.x, rec.y, rec.z, rec.heading);
  Object.assign(app.player, {
    x: rec.x, y: rec.y, z: rec.z, heading: rec.heading,
    vx: 0, vy: 0, vz: 0, actualSpeed: 0, onGround: true, jumpCount: 0,
  });
  controller.autoCooldown = 0;
  if (car) avatar.setFirstPerson(true);
  hud.setInteractPrompt(null);
  hud.updateVehicleHUD({
    speedKmh: 0,
    title: car ? rec.name : rec.name || (rec.isEbike ? '校园电动单车' : '7MA 共享单车'),
    boosting: false,
    sub: `<kbd>F</kbd> 下车 · <kbd>Shift</kbd> 加速 · <kbd>R</kbd> ${car || rec.isEbike ? '喇叭' : '铃'}`,
  });
  syncTeleportEligibilityToUi();
}

function syncDriver(state, bike = false) {
  const player = app.player;
  player.x = state.x;
  player.y = state.y;
  player.z = state.z;
  player.heading = state.heading;
  player.vx = Math.sin(state.heading) * state.speed;
  player.vy = Math.cos(state.heading) * state.speed;
  player.vz = state.vz;
  player.onGround = state.onGround;
  if (bike) player.jumpCount = state.jumpCount;
  player.actualSpeed = Math.abs(state.speed);
}

function updateCarHud() {
  hud?.updateVehicleHUD?.({
    speedKmh: app.carState.speedKmh,
    title: vehicleManager.activeVehicle?.name ?? '校园汽车',
    boosting: app.carState.boosting,
    stunt: app.carState.stuntInvincible, airborne: app.carState.airborne, cabin: controller.viewMode === 'first',
    isCar: true,
    invincible: Boolean(app.carInvincible),
    sub: '<kbd>F</kbd> 下车 · <kbd>Shift</kbd> 加速 · <kbd>R</kbd> 喇叭 · <kbd>X</kbd> 无敌',
  });
}

function carDoorEvents(npc, isCar) {
  return {
    onDoorOpen: () => vehicleManager?.playCarDoorSound?.(true),
    onDoorClose: () => vehicleManager?.playCarDoorSound?.(false),
    onDoorAngle: angle => {
      if (isCar) npc?.carMesh?.setDoorOpen?.(angle);
    },
  };
}

function startShuttleRiding(bus) {
  prepareForVehicleMount();
  clearSwimmingState();
  shuttleManager.board(bus);
  app.vehicleKind = 'shuttle';
  app.drivingShuttle = null;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0; app.player.actualSpeed = 0;
  app.player.onGround = true; app.player.jumpCount = 0;
  // R6-EX4：不再强制隐藏主角，第三人称实时坐在小白车厢后排乘坐位
  avatar.setFirstPerson(controller.viewMode === 'first' && controller.firstBlend > 0.45);
  hud.setInteractPrompt(null);
  const st = shuttleManager.getRidingStatus();
  hud.updateVehicleHUD({
    speedKmh: st?.speedKmh ?? 0,
    title: st?.busName ?? '小白通勤车',
    boosting: false,
    sub: `下一站：${st?.nextStop ?? '环校线'} · <kbd>F</kbd> 下车`,
  });
  hud.toast(`已登上${bus.name}，沿环校路线观光中 · 按 F 下车`, { tone: 'success' });
  syncTeleportEligibilityToUi();
}

/** Round 4 / Round 6 (R6-EX4 & R6-EX5)：抢走小白车后 Cos 司机制服，驾驶到任意站点停靠可接送候车同学。 */
function startHijackedShuttleDriving(bus) {
  if (!bus) return;
  prepareForVehicleMount();
  clearSwimmingState();
  shuttleManager.hijackBus(bus);
  app.vehicleKind = 'shuttle';
  app.drivingShuttle = bus;
  // R6-EX5：客串小白司机自动换上小白司机制服（下车自动无损还原原穿搭）
  if (!app._preShuttleOutfit) {
    app._preShuttleOutfit = app.outfit;
    avatar?.character?.applyConfig?.({ ...OUTFIT_CONFIGS['shuttle-driver'] });
  }
  app.carState = createCarState(bus.x, bus.y, Math.max(0, (bus.z ?? 0.08) - 0.08), bus.heading ?? 0);
  app.player.x = bus.x; app.player.y = bus.y; app.player.z = app.carState.z;
  app.player.heading = bus.heading ?? 0;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0; app.player.actualSpeed = 0;
  app.player.onGround = true; app.player.jumpCount = 0;
  controller.autoCooldown = 0;
  // R6-EX4：第三人称实时显示主角坐在左前黑色驾驶位
  avatar.setFirstPerson(controller.viewMode === 'first' && controller.firstBlend > 0.45);
  hud.setInteractPrompt(null);
  hud.updateVehicleHUD({
    speedKmh: 0,
    title: `${bus.name} · 代班司机（${bus.passengers?.length ?? 0}/6 人）`,
    boosting: false,
    sub: '开往任意小白站停车接送同学 · ⚡ 默认无敌穿墙<br><kbd>F</kbd> 下车 · <kbd>Shift</kbd> 加速 · <kbd>R</kbd> 喇叭',
  });
  hud.toast(`已接管${bus.name}客串小白司机（默认无敌穿墙）！开往任意小白站减速停靠即可拉载候车同学`, { tone: 'success', duration: 3400 });
  syncTeleportEligibilityToUi();
}

/** Round 4 / Round 5 / Round 6 (R6-EX1)：GTA 风格抢走动态骑行/驾驶 NPC 的车辆（含实时车速供追上反抢判定）。 */
function startNpcVehicleHijack(hit) {
  if (!hit?.npc || hijackSystem?.isActive?.() || app.vehicleKind || app.teleportAnim || app.player.swimming) return false;
  prepareForVehicleMount();
  clearInputState();
  const isCar = hit.kind === 'car';
  const vehicleCategory = isCar ? 'car' : (hit.isEbike ? 'ebike' : 'bicycle');
  // Bugfix：无论汽车、自行车还是电动车，抢车拉人演出期间均保留原车体在原地可见，完成后同帧切换，彻底消除车子消失 0.72s Bug
  const victim = npcManager.beginHijackVictim(hit.npc, { keepCarVisible: true });
  const vehPose = { x: hit.x, y: hit.y, z: hit.z ?? 0, heading: hit.heading ?? 0 };
  hud.setInteractPrompt(null);
  vehicleManager?.update?.(0, app.player, null);

  hijackSystem.start({
    vehicleKind: hit.kind,
    vehicleName: hit.name,
    vehiclePos: vehPose,
    playerStart: { x: app.player.x, y: app.player.y, z: app.player.z },
    victimNpc: victim,
    payload: hit,
    ...carDoorEvents(victim, isCar),
    onImpact: () => {
      controller?.addBump?.(isCar ? 0.92 : 0.85);
      vehicleManager?.playHijackSound?.(hit.kind);
      effects?.spawnJumpBurst?.(vehPose.x, vehPose.y, vehPose.z + 0.18, 0x35d6ff, true);
      hud.toast(isCar ? `拉开车门拽出车主！正在抢走 ${hit.name}…` : `拉下车主！正在抢走 ${hit.name}…`, { tone: 'warn', duration: 1800 });
    },
    onComplete: () => {
      npcManager.finishCarHijackSwap(victim);
      const rec = vehicleManager.enterHijackedVehicle({
        kind: hit.kind,
        isEbike: Boolean(hit.isEbike),
        name: hit.name,
        catalogSpec: hit.catalogSpec ?? null,
        x: vehPose.x,
        y: vehPose.y,
        z: vehPose.z,
        heading: vehPose.heading,
        onReturn: () => npcManager?.restoreHijackedNpcVehicle?.(victim),
      });
      if (rec) startDriving(rec, hit.kind === 'car' ? 'car' : 'bike');
      // R5-EX1 / R6-EX1：受害 NPC 全程追踪被抢车辆并感知实时车速，低速/停靠被追上即触发反抢回车！
      const vehicleRef = rec ? {
        getPos: () => {
          if (rec.returned) return { x: rec.x, y: rec.y, z: rec.z, heading: rec.heading, active: false, occupied: false, speed: 0 };
          const isPlayerOn = vehicleManager.activeVehicle === rec;
          const curSpeed = isPlayerOn
            ? Math.abs(hit.kind === 'car' ? (app.carState?.speed ?? 0) : (app.bikeState?.speed ?? 0))
            : Math.abs(rec.coastSpeed ?? 0);
          return {
            x: rec.x,
            y: rec.y,
            z: rec.z,
            heading: rec.heading,
            active: true,
            occupied: isPlayerOn,
            speed: curSpeed,
            record: rec,
            kind: hit.kind,
            name: hit.name,
          };
        },
      } : null;
      npcManager.startVictimChase(victim, {
        vehicleRef,
        vehicleCategory,
        vehicleName: hit.name,
      });
    },
  });
  return true;
}

/** Round 4 / Round 5 / Round 6 (R6-EX1)：GTA 风格抢走运营中的小白通勤车（司机追车，追上可反抢回环线）。 */
function startShuttleHijack(bus) {
  if (!bus || hijackSystem?.isActive?.() || app.vehicleKind || app.teleportAnim || app.player.swimming) return false;
  prepareForVehicleMount();
  clearInputState();
  const hadDriver = !bus.hijacked;
  const victim = hadDriver ? npcManager.spawnHijackedShuttleDriver(bus) : null;
  if (bus.driverChar) bus.driverChar.root.visible = false;
  bus.speed = 0;
  const vehPose = { x: bus.x, y: bus.y, z: Math.max(0, (bus.z ?? 0.08) - 0.08), heading: bus.heading ?? 0 };
  hud.setInteractPrompt(null);
  vehicleManager?.update?.(0, app.player, null);

  hijackSystem.start({
    vehicleKind: 'shuttle',
    vehicleName: bus.name,
    vehiclePos: vehPose,
    playerStart: { x: app.player.x, y: app.player.y, z: app.player.z },
    victimNpc: victim,
    payload: bus,
    onImpact: () => {
      controller?.addBump?.(0.95);
      vehicleManager?.playHijackSound?.('shuttle');
      effects?.spawnJumpBurst?.(vehPose.x, vehPose.y, vehPose.z + 0.25, 0x35d6ff, true);
      hud.toast(`拉下小白司机！正在接管 ${bus.name}…`, { tone: 'warn', duration: 1800 });
    },
    onComplete: () => {
      startHijackedShuttleDriving(bus);
      if (victim) {
        const vehicleRef = {
          getPos: () => (!bus.hijacked ? { x: bus.x, y: bus.y, z: bus.z, heading: bus.heading, active: false, occupied: false, speed: 0 } : {
            x: bus.x,
            y: bus.y,
            z: bus.z,
            heading: bus.heading,
            active: true,
            occupied: Boolean(bus.controlledByPlayer),
            speed: bus.controlledByPlayer ? Math.abs(app.carState?.speed ?? 0) : Math.abs(bus.coastSpeed ?? 0),
            bus,
            kind: 'shuttle',
            name: bus.name,
          }),
        };
        npcManager.startVictimChase(victim, {
          vehicleRef,
          vehicleCategory: 'shuttle',
          vehicleName: bus.name,
        });
      }
    },
  });
  return true;
}

/** Round 6 (R6-EX1)：受害 NPC 在追逐限时内追上被抢车辆，触发反向抢回车演出（支持单车/电动车/小轿车/小白车）。 */
function handleNpcReclaimVehicle(victimNpc, vehInfo) {
  if (!victimNpc || !vehInfo || hijackSystem?.isActive?.() || app.teleportAnim) return false;
  const kind = vehInfo.kind || victimNpc.vehicleKind || 'bike';
  const isCar = kind === 'car';
  const isShuttle = kind === 'shuttle';
  const occupied = Boolean(vehInfo.occupied);
  const vehPose = {
    x: vehInfo.x,
    y: vehInfo.y,
    z: isShuttle ? Math.max(0, (vehInfo.z ?? 0.08) - 0.08) : (vehInfo.z ?? 0),
    heading: vehInfo.heading ?? 0,
  };
  const vehName = vehInfo.name || victimNpc.hijackVehicleName || '车辆';

  if (occupied && drivingState()?.stuntInvincible) return false;
  if (occupied) {
    clearInputState();
    closeNpcDialog();
    cockpitRig?.update?.({ visible: false });
    if (isShuttle && app.drivingShuttle) {
      shuttleManager.setBusFirstPersonHidden(app.drivingShuttle, false);
    } else if (!isShuttle) {
      vehicleManager.setActiveFirstPersonHidden(false);
    }
    // 玩家在车上被反抢：立刻安全释放玩家载具占用并恢复原穿搭
    app.vehicleKind = null;
    app.carInvincible = false;
    app.drivingShuttle = null;
    if (app._preShuttleOutfit) {
      const orig = app._preShuttleOutfit;
      app._preShuttleOutfit = null;
      avatar?.setOutfit?.(orig);
    }
    if (avatar?.root) avatar.root.scale.setScalar(1.0);
    app.player.vx = 0; app.player.vy = 0; app.player.vz = 0; app.player.actualSpeed = 0;
    app.bikeState.speed = 0; app.bikeState.speedKmh = 0;
    app.carState.speed = 0; app.carState.speedKmh = 0;
    hud?.updateVehicleHUD?.(null);
    hud?.setInteractPrompt?.(null);
    syncTeleportEligibilityToUi();
  }

  // 反抢演出前：立刻销毁玩家临时活态车，并让原 NPC 的车壳/单车在当前坐标保持可见做完整拉人上车演出，彻底零双车！
  if (!isShuttle && vehInfo.record) {
    vehicleManager.reclaimHijackedRecord(vehInfo.record);
  }
  if (isCar && victimNpc.carMesh) {
    victimNpc.keepCarVisibleDuringYank = true;
    victimNpc.carMesh.setPose(vehPose.x, vehPose.y, vehPose.z, vehPose.heading, 0, 1);
    victimNpc.carMesh.setVisible(true);
  } else if (!isShuttle && victimNpc.bikeMesh) {
    victimNpc.keepCarVisibleDuringYank = true;
    victimNpc.bikeMesh.setPose(vehPose.x, vehPose.y, vehPose.z, vehPose.heading, 0, 1);
    victimNpc.bikeMesh.setVisible(true);
  }

  const leftX = -Math.cos(vehPose.heading);
  const leftY = Math.sin(vehPose.heading);
  const ejectDist = isShuttle ? 2.85 : isCar ? 3.05 : 1.95;
  const rawEx = vehPose.x + leftX * ejectDist;
  const rawEy = vehPose.y + leftY * ejectDist;
  const safeEx = collision?.findNearestSafeGround?.(rawEx, rawEy, 0.55) ?? { x: rawEx, y: rawEy };
  const ejectSpot = { x: safeEx.x, y: safeEx.y, z: elevation?.sample?.(safeEx.x, safeEx.y, vehPose.z) ?? vehPose.z };

  hijackSystem.startReclaim({
    vehicleKind: kind,
    vehicleName: vehName,
    vehiclePos: vehPose,
    npc: victimNpc,
    occupied,
    driverFit: isCar ? victimNpc.driverFit : null,
    playerEjectSpot: ejectSpot,
    ...carDoorEvents(victimNpc, isCar),
    onImpact: () => {
      if (occupied) controller?.addBump?.(1.0);
      vehicleManager?.playReclaimSound?.(kind);
      effects?.spawnJumpBurst?.(vehPose.x, vehPose.y, vehPose.z + 0.22, 0xff7b35, true);
      hud.toast(
        occupied
          ? `车主追上了！一把将你拽下车，重新夺回了 ${vehName}！`
          : `原车主追上停在路边的 ${vehName} 并把车开走了！`,
        { tone: 'warn', duration: 2800 },
      );
    },
    onComplete: () => {
      if (isCar) victimNpc.carMesh?.setDoorOpen?.(0);
      if (isShuttle && vehInfo.bus) {
        shuttleManager.reclaimBusToRoute(vehInfo.bus);
      }
      npcManager.completeVictimReclaim(victimNpc, vehPose, { wasOccupied: occupied });
      if (occupied) {
        app.player.x = ejectSpot.x;
        app.player.y = ejectSpot.y;
        app.player.z = ejectSpot.z;
        app.player.onGround = true;
      }
    },
  });
  return true;
}

function drivingState() {
  if (app.vehicleKind === 'bike') return app.bikeState;
  return app.vehicleKind === 'car' || app.drivingShuttle ? app.carState : null;
}

function rescueStuckVehicle() {
  const state = drivingState();
  if (!state?.vehicleStuck || anyModalOpen()) return;
  const footprints = app.drivingShuttle ? SHUTTLE_FOOTPRINTS
    : app.vehicleKind === 'bike' ? BIKE_FOOTPRINTS : CAR_FOOTPRINTS;
  rescueVehicle(state, collision, elevation, footprints);
  clearInputState();
  hud.toast('车辆已复位至安全地面');
}
function toggleCarInvincible({ force = null, announce = true } = {}) {
  const next = force === null ? !app.carInvincible : Boolean(force);
  if (next && app.vehicleKind !== 'car') return false;
  if (app.carInvincible === next) return app.carInvincible;
  app.carInvincible = next;
  let unstuck = false;
  if (!next && app.vehicleKind === 'car' && collision && !app.carState.stuntInvincible) {
    unstuck = vehicleBlocked(app.carState, collision);
    if (unstuck) rescueVehicle(app.carState, collision, elevation, CAR_FOOTPRINTS);
    app.carState.wallHit = false;
    app.carState.boundaryHit = false;
    app.carState.waterHit = false;
    app.carState.actorHit = false;
    app.carState.impactStrength = 0;
    app.carState.hitActors = [];
    app.player.x = app.carState.x;
    app.player.y = app.carState.y;
    app.player.z = app.carState.z;
    vehicleManager?.syncActive?.(app.carState);
  }
  if (app.vehicleKind === 'car' && app.carState) {
    updateCarHud();
  }
  if (announce) {
    hud?.toast?.(
      next
        ? '⚡ 已开启汽车无敌穿墙模式 · 可直穿建筑、湖面与护栏（按 X 关闭）'
        : (unstuck ? '已关闭无敌模式 · 已自动脱离障碍并恢复正常碰撞' : '已关闭汽车无敌模式 · 已恢复正常建筑与人物碰撞'),
      { tone: next ? 'success' : 'info', duration: 2200 },
    );
  }
  return app.carInvincible;
}

function exitCurrentVehicle({ announce = true, immediateReturn = false } = {}) {
  controller.cancelRampStuntCam();
  controller.resetCabinLook();
  doubleTapSprint = false;
  lastTap = null;
  const prevKind = app.vehicleKind;
  if (!prevKind) {
    app.lastExitAttempt = { ts: performance.now(), ok: false, prevKind: null, reason: 'not_in_vehicle', distFromVehicle: 0, coasting: false };
    return false;
  }

  let exitToast = null;
  let coasting = false;
  let distFromVehicle = 0;
  let exitError = null;

  try {
    closeNpcDialog();
    cockpitRig?.update?.({ visible: false });
    if (prevKind === 'shuttle') {
      if (app.drivingShuttle) {
        const bus = app.drivingShuttle;
        shuttleManager.setBusFirstPersonHidden(bus, false);
        const hazard = !app.carState.onGround || app.carState.stuntInvincible ||
          vehicleBlocked(app.carState, collision, SHUTTLE_FOOTPRINTS);
        if (hazard) {
          rescueVehicle(app.carState, collision, elevation, SHUTTLE_FOOTPRINTS);
          shuttleManager.syncHijackedBus(bus, app.carState);
        }
        const carrySpeed = immediateReturn ? 0 : (app.carState?.speed ?? 0);
        const steerAngle = app.carState?.steer ?? 0;
        const res = shuttleManager.releaseHijackedBus(bus, { carrySpeed, steerAngle });
        coasting = Boolean(res?.coasting);
        if (res?.exitPos) {
          distFromVehicle = Math.hypot(res.exitPos.x - bus.x, res.exitPos.y - bus.y);
          app.player.x = res.exitPos.x;
          app.player.y = res.exitPos.y;
          app.player.z = res.exitPos.z;
        }
        if (hazard) shuttleManager.returnHijackedBus(bus, false);
        exitToast = hazard ? '已安全下车，小白已返回环线' : coasting
          ? `已从${bus.name}跳车！车辆惯性滑行中，停稳后 30 秒自动归位`
          : `已从${bus.name}下车 · 远离或 30 秒后自动归位恢复环线`;
      } else {
        const busRef = shuttleManager.ridingBus;
        if (busRef) shuttleManager.setBusFirstPersonHidden(busRef, false);
        const res = shuttleManager.alight();
        if (res?.exitPos) {
          distFromVehicle = busRef ? Math.hypot(res.exitPos.x - busRef.x, res.exitPos.y - busRef.y) : 0;
          app.player.x = res.exitPos.x;
          app.player.y = res.exitPos.y;
          app.player.z = res.exitPos.z;
        }
        exitToast = '已从小白下车';
      }
    } else {
      vehicleManager.setActiveFirstPersonHidden(false);
      const vehState = prevKind === 'bike' ? app.bikeState : app.carState;
      const vehBefore = vehicleManager.activeVehicle ? { x: vehicleManager.activeVehicle.x, y: vehicleManager.activeVehicle.y } : null;
      // Round 7/8 Bugfix (#14)：无敌穿墙状态下若在建筑/水域内部下车，强制归位车辆并把玩家平稳放到最近安全干地防卡死
      const exitingInHazard = !vehState.onGround || vehState.stuntInvincible
        || (prevKind === 'car' && app.carInvincible && vehicleBlocked(vehState, collision));
      const effImmediate = immediateReturn || exitingInHazard;
      if (vehState) vehicleManager.syncActive(vehState);
      const carrySpeed = effImmediate ? 0 : (vehState?.speed ?? 0);
      const steerAngle = vehState?.steer ?? 0;
      const exited = vehicleManager.exitActive({
        sound: prevKind === 'bike',
        immediateReturn: effImmediate,
        carrySpeed,
        steerAngle,
      });
      coasting = Boolean(exited?.coasting);
      if (exitingInHazard && vehState) {
        const safeOut = collision?.findNearestSafeGround?.(vehState.x, vehState.y, 1.8, { allowOutsideBoundary: true });
        if (safeOut) {
          app.player.x = safeOut.x;
          app.player.y = safeOut.y;
          app.player.z = elevation?.sample?.(safeOut.x, safeOut.y, 0) ?? 0;
        }
      } else if (exited?.exitPos) {
        distFromVehicle = vehBefore ? Math.hypot(exited.exitPos.x - vehBefore.x, exited.exitPos.y - vehBefore.y) : 0;
        app.player.x = exited.exitPos.x;
        app.player.y = exited.exitPos.y;
        app.player.z = exited.exitPos.z;
      }
      exitToast = exitingInHazard
        ? '已安全下车并回收载具'
        : coasting
          ? (prevKind === 'car' ? '高速跳车！车辆惯性滑行减速中，停稳后自动归位' : '高速下车！单车滑行减速中，停稳后自动归位')
          : (prevKind === 'car' ? '已停车熄火 · 远离后自动归位' : '已落锁停放 · 远离或 15 秒后自动归位');
    }
  } catch (err) {
    exitError = String(err?.message || err);
  } finally {
    // U-19 & P3-15 & R6-EX4/EX5 & #14：try/finally 原子清理，下车立即关闭汽车无敌模式、归位主角缩放并还原原穿搭
    app.vehicleKind = null;
    app.carInvincible = false;
    app.drivingShuttle = null;
    if (app._preShuttleOutfit) {
      const orig = app._preShuttleOutfit;
      app._preShuttleOutfit = null;
      avatar?.setOutfit?.(orig);
    }
    if (avatar?.root) avatar.root.scale.setScalar(1.0);
    app.player.vx = 0;
    app.player.vy = 0;
    app.player.vz = 0;
    app.player.actualSpeed = 0;
    app.player.onGround = true;
    app.player.jumpCount = 0;
    app.bikeState.speed = 0;
    app.bikeState.speedKmh = 0;
    app.carState.speed = 0;
    app.carState.speedKmh = 0;
    avatar?.setFirstPerson?.(controller.viewMode === 'first' && controller.firstBlend > 0.42);
    hud?.updateVehicleHUD?.(null);
    syncTeleportEligibilityToUi();
    try { canvas?.focus?.({ preventScroll: true }); } catch { /* ignore */ }
    app.lastExitAttempt = {
      ts: performance.now(),
      ok: true,
      prevKind,
      reason: exitError ? `recovered:${exitError}` : 'ok',
      distFromVehicle: Math.round(distFromVehicle * 100) / 100,
      coasting,
    };
  }

  if (announce && exitToast) hud.toast(exitToast);
  return true;
}

function playDoorTransition() {
  const el = $('door-transition');
  if (!el) return;
  el.classList.remove('is-active');
  void el.offsetWidth;
  el.classList.add('is-active');
  setTimeout(() => el.classList.remove('is-active'), 260);
}

function handleSummonBike() {
  if (!app.ready || app.teleportAnim || app.resting || hijackSystem?.isActive?.()) return;
  if (app.player.swimming) {
    hud.toast('水中无法召唤单车，请先上岸', { tone: 'warn', duration: 2000 });
    return;
  }
  if (app.mode === 'indoor-roam') {
    hud.toast('室内无法召唤单车，请先离开建筑', { tone: 'warn' });
    return;
  }
  if (app.vehicleKind === 'bike') {
    exitCurrentVehicle();
    return;
  }
  // P2-05：高空/飞行态拦截按 B 召唤单车，防止高空瞬移落回地面
  const groundZ = elevation?.sample?.(app.player.x, app.player.y, app.player.z) ?? 0;
  if (app.player.flying || app.player.z - groundZ > 0.55) {
    hud.toast('请先落至地面再召唤单车', { tone: 'warn', duration: 2200 });
    return;
  }
  if (app.vehicleKind) exitCurrentVehicle({ announce: false });

  const near = vehicleManager.findNearestInteractable(app.player.x, app.player.y, { bikeRange: 3.4, carRange: 0, pz: app.player.z });
  const rec = near ? vehicleManager.enterCandidate(near) : vehicleManager.summonBikeNear(app.player.x, app.player.y, controller.yaw);
  if (!rec) {
    hud.toast('身边没有找到安全空地召唤 7MA', { tone: 'warn' });
    return;
  }
  startDriving(rec, 'bike');
  hud.toast(near ? `已骑上附近的${rec.name}` : '已在身边召唤 7MA 共享单车（巡航 30 / 冲刺 48 km/h）', { tone: 'success' });
}

function pickIndoorComfortStyle() {
  // 统一所有建筑物进门默认切换为第一人称（按 V 可随时切换）
  return 'first';
}

function enterBuilding(siteId, floorOrOpts = null, { transition = false, door = null, seamlessInPlace = false, source = 'door' } = {}) {
  if (!app.ready || app.teleportAnim || hijackSystem?.isActive?.()) return false;
  // P2-04：UI 来源进楼在骑行/驾车期间拦截弹提示，不下车不关窗
  if (source === 'ui' && app.vehicleKind) {
    hud.toast('骑行或驾车期间不可直接进楼，请先按 F 下车', { tone: 'warn', duration: 2600 });
    return false;
  }
  if (!ENTERABLE_ID_SET.has(siteId)) {
    hud.toast('该建筑暂未开放室内漫游', { tone: 'warn' });
    return false;
  }
  const info = indoorManager.getBuildingFloors(siteId);
  if (!info?.floors?.length) {
    hud.toast('该建筑暂未开放室内漫游', { tone: 'warn' });
    return false;
  }
  closeNpcDialog();
  if (app.resting) cancelOrFinishBedSleep({ cancelled: true });
  clearSwimmingState();
  standUpFromSeat({ announce: false });
  const indoorTransfer = seamlessInPlace && app.mode === 'indoor-roam';
  if (!indoorTransfer) resetStance();
  const wasFlyingIntoBanned = app.player.flying && isFlightBannedSite(info.site);
  exitFlightState({ resetVelocity: !seamlessInPlace });
  if (wasFlyingIntoBanned) toastFlightBanned('已进入禁飞室内区域，自动平稳落地');
  if (app.vehicleKind) exitCurrentVehicle({ announce: false });
  if (transition && !seamlessInPlace) playDoorTransition();

  const stopOpts = floorOrOpts && typeof floorOrOpts === 'object' ? floorOrOpts : null;
  let targetIdx = info.defaultIndex;
  if (seamlessInPlace) {
    let bestDiff = Infinity;
    for (let i = 0; i < info.floors.length; i++) {
      const d = Math.abs(app.player.z - info.floors[i].z);
      if (d < bestDiff) { bestDiff = d; targetIdx = i; }
    }
  } else if (typeof floorOrOpts === 'number' && Number.isFinite(floorOrOpts)) {
    targetIdx = clamp(Math.floor(floorOrOpts), 0, info.floors.length - 1);
  } else if (stopOpts) {
    const lvl = Number(stopOpts.level);
    if (Number.isFinite(lvl)) {
      const match = info.floors.findIndex(fl => fl.level === lvl);
      if (match >= 0) targetIdx = match;
    } else if (stopOpts.stopName) {
      const st = info.stops?.find(s => s.name === stopOpts.stopName);
      if (st && Number.isFinite(Number(st.level))) {
        const match = info.floors.findIndex(fl => fl.level === Number(st.level));
        if (match >= 0) targetIdx = match;
      }
    }
  } else if (door?.entryLevel != null) {
    const match = info.floors.findIndex(fl => fl.level === door.entryLevel);
    if (match >= 0) targetIdx = match;
  }

  const f = info.floors[targetIdx];
  const matchedStop = stopOpts?.stopName ? info.stops?.find(s => s.name === stopOpts.stopName) : null;
  if (!door && matchedStop?.doorId) {
    door = indoorManager.getDoorsForSite(siteId).find(d => d.doorId === matchedStop.doorId);
  }
  const eyeArr = Array.isArray(stopOpts?.eye) ? stopOpts.eye : matchedStop?.eye;
  const targetArr = Array.isArray(stopOpts?.target) ? stopOpts.target : matchedStop?.target;
  const walkPoly = toPolygon(f.walkPolygon ?? info.site.polygon);

  let spawnX = seamlessInPlace ? app.player.x : f.x;
  let spawnY = seamlessInPlace ? app.player.y : f.y;
  let spawnZ = seamlessInPlace ? app.player.z : f.z;
  let spawnYaw = seamlessInPlace ? controller.yaw : f.yaw;
  const isLuckin = door?.doorId?.endsWith('-luckin');
  let floorLabelName = isLuckin ? '瑞幸咖啡' : f.name;

  const isTeaching = /^(W[MXH]|WT)/.test(siteId);
  const entry = indoorTransfer ? null : { x: app.player.x, y: app.player.y };
  let matchedDoor = door;
  if (!matchedDoor && siteId === 'WH1') {
    // 无缝踏入 WH1 时自动匹配最近的已核实入口门（北正门朝南 / 西侧门朝东）
    const whDoors = indoorManager.getDoorsForSite('WH1');
    let bestD = Infinity;
    for (const wd of whDoors) {
      const dd = Math.hypot(app.player.x - wd.outX, app.player.y - wd.outY);
      if (dd < bestD) { bestD = dd; matchedDoor = wd; }
    }
  }
  if (!seamlessInPlace && matchedDoor && !stopOpts && (!isTeaching || siteId === 'WH1' || /^WX[1-4]$/.test(siteId)) && Number.isFinite(matchedDoor.spawnX) && Number.isFinite(matchedDoor.spawnY)) {
    const { spawnX: x, spawnY: y } = matchedDoor;
    const probe = /^WX[1-4]$/.test(siteId) && collision.bvh?.resolveCapsule(x, y, spawnZ, 0.36, 1.68, { indoor: true });
    if ((!walkPoly || pointInPolygon(x, y, walkPoly)) && (!probe || Math.hypot(probe.x - x, probe.y - y) < 0.02)) {
      spawnX = matchedDoor.spawnX;
      spawnY = matchedDoor.spawnY;
      spawnYaw = matchedDoor.inYaw;
    }
  } else if (!seamlessInPlace && Array.isArray(eyeArr) && eyeArr.length >= 2 && Number.isFinite(eyeArr[0]) && Number.isFinite(eyeArr[1])) {
    if (!walkPoly || pointInPolygon(eyeArr[0], eyeArr[1], walkPoly)) {
      spawnX = eyeArr[0];
      spawnY = eyeArr[1];
      if (Number.isFinite(f.tourZ)) spawnZ = f.tourZ;
      if (Array.isArray(targetArr) && targetArr.length >= 2) {
        spawnYaw = Math.atan2(targetArr[0] - spawnX, targetArr[1] - spawnY);
      }
      if (stopOpts?.stopName) floorLabelName = stopOpts.stopName;
    }
  }
  if (siteId === 'WH1' && matchedDoor && !stopOpts) {
    // 鸿远一区进门默认朝向：北正门朝南看教室、西侧门朝东（无论显式还是无缝踏入均生效）
    spawnYaw = matchedDoor.inYaw;
  }

  // ESC 退出始终使用已核实的固定大门外安全点（避免从窗户退出）
  const exitDoorRef = (door && door.returnPos && indoorManager._isVerifiedDoor?.(door))
    ? door
    : indoorManager.getEntranceBySiteId(siteId);
  const returnPos = exitDoorRef?.returnPos
    ? { ...exitDoorRef.returnPos }
    : { x: app.player.x, y: app.player.y, z: app.player.z, yaw: controller.yaw };

  // 楼层列表仅用于本次进楼，其他商户仍使用各自的默认位置。
  if (isLuckin && f.level === 1) {
    info.floors[targetIdx] = { ...f, x: spawnX, y: spawnY, yaw: spawnYaw, name: floorLabelName };
  }
  const wasOutdoor = app.mode !== 'indoor-roam';
  app.indoor = {
    site: info.site,
    floors: info.floors,
    currentIndex: targetIdx,
    returnPos: !wasOutdoor && app.indoor?.site?.id === siteId && !matchedStop ? app.indoor.returnPos : returnPos,
  };
  app.mode = 'indoor-roam';
  doorCooldown = seamlessInPlace ? 0.35 : 0.7;
  nextInteractAt = 0;

  if (!seamlessInPlace) {
    app.player.x = spawnX;
    app.player.y = spawnY;
    app.player.z = spawnZ;
    app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
    app.player.heading = spawnYaw;
    app.player.onGround = true; app.player.jumpCount = 0;
  } else if (siteId === 'WH1' && matchedDoor) {
    app.player.heading = spawnYaw;
  } else if (door?.seamlessInPlace && app.player.onGround) {
    // 有些门厅架在台阶上，门内还有一段坡道，跨门线时不能直接吸到大厅地坪。
    const landingZ = door.entryLevel === f.level && Number.isFinite(door.inZ) ? door.inZ : f.z;
    app.player.z = landingZ;
    app.player.takeoffZ = landingZ;
  }

  if (wasOutdoor) controller.indoorUserLocked = false;
  const comfortStyle = pickIndoorComfortStyle(siteId, f.level);
  if (!indoorTransfer) controller.setMode('indoor-roam', { comfortStyle });
  if (!seamlessInPlace || (siteId === 'WH1' && matchedDoor)) controller.yaw = spawnYaw;
  app.viewMode = controller.viewMode;
  hud.setFirstPerson(app.viewMode);

  refreshSpecialInterior(siteId, f);
  const rooms = /^(W[MXH]|WT)/.test(siteId) ? (index?.getRoomsForSiteFloor?.(siteId, f?.level ?? 1) ?? []) : [];
  npcManager.setContext({ clockMinutes: clock.minutes });
  npcManager.setIndoorScene(siteId, f, info.site, rooms, { entry });

  hud.renderNpcBubbles([]);
  hud.setInteractPrompt(null);
  hud.updateVehicleHUD(null);
  hud.setIndoorHUD(true, {
    buildingName: info.site.name,
    currentFloorName: floorLabelName,
    floors: info.floors,
    currentIndex: targetIdx,
    viewPreset: controller.indoorViewPreset,
  }, idx => switchIndoorFloor(idx));

  app.currentZone = `室内 · ${info.site.name}`;
  hud.updateStatus({ zone: app.currentZone });
  syncFlightBannedUi();
  if (wasOutdoor) {
    hud.toast(`已进入 ${info.site.name}${door?.label ? `（${door.label}）` : ''} · 已切换第一人称，按 V 切换视角`, { tone: 'success', duration: 3200 });
  }
  return true;
}

function switchIndoorFloor(floorIdx, { preservePos = false } = {}) {
  if (app.mode !== 'indoor-roam' || !app.indoor) return;
  if (!preservePos) resetStance();
  const prevIdx = app.indoor.currentIndex;
  const idx = clamp(floorIdx, 0, app.indoor.floors.length - 1);
  const f = app.indoor.floors[idx];
  app.indoor.currentIndex = idx;
  exitFlightState({ resetVelocity: !preservePos });
  if (!preservePos) {
    doorCooldown = 0.7;
    app.player.x = f.x;
    app.player.y = f.y;
    app.player.z = f.z;
    app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
    app.player.heading = f.yaw;
    controller.yaw = f.yaw;
  } else if (idx !== prevIdx) {
    // P1-02：走楼梯跨层补 0.5s 门冷却防误触发退楼，同时绝不重置玩家位置
    doorCooldown = Math.max(doorCooldown, 0.5);
  }
  standUpFromSeat();
  if (!controller.indoorUserLocked) {
    controller.applyIndoorStyle(pickIndoorComfortStyle(app.indoor.site.id, f.level));
    app.viewMode = controller.viewMode;
    hud.setFirstPerson(app.viewMode);
  }
  // P1-02：无论 preservePos 与否，只要楼层变更均刷新室内门/电梯/家具
  if (!preservePos || idx !== prevIdx) refreshSpecialInterior(app.indoor.site.id, f);
  const rooms = /^(W[MXH]|WT)/.test(app.indoor.site.id) ? (index?.getRoomsForSiteFloor?.(app.indoor.site.id, f?.level ?? 1) ?? []) : [];
  npcManager.setContext({ clockMinutes: clock.minutes });
  npcManager.setIndoorScene(app.indoor.site.id, f, app.indoor.site, rooms);
  hud.setIndoorHUD(true, {
    buildingName: app.indoor.site.name,
    currentFloorName: f.name,
    floors: app.indoor.floors,
    currentIndex: idx,
    viewPreset: controller.indoorViewPreset,
  }, i => switchIndoorFloor(i));
}

// 鸿渐园 21A/21B 地下负一层生活荟 8 家小店真实 UV 范围（仅用于进店切第一人称/出店切第三人称，不恢复 21A B1 逻辑层）
const SUNKEN_SHOPS = Object.freeze([
  { id: 'shop-6', name: '长大一九五一', u0: -27.7, u1: -18.9, v0: -24.8, v1: -2.65 },
  { id: 'shop-2', name: '理发店', u0: -18.9, u1: -14.7, v0: -14.1, v1: -2.65 },
  { id: 'shop-3', name: '眼镜店', u0: -27.9, u1: -22.9, v0: 2.15, v1: 6.1 },
  { id: 'shop-5', name: '甜品茶饮', u0: -23.1, u1: -18.7, v0: 2.15, v1: 6.1 },
  { id: 'shop-4', name: '手机电脑维修', u0: -18.8, u1: -14.6, v0: 2.15, v1: 6.1 },
  { id: 'shop-7', name: '咖啡店', u0: -46.7, u1: -39.5, v0: -22.5, v1: -10.25 },
  { id: 'shop-8', name: '简餐店', u0: -39.7, u1: -35.3, v0: -21.8, v1: -10.25 },
  { id: 'shop-1', name: '家常小炒', u0: -35.3, u1: -27.9, v0: -25.9, v1: -10.25 },
]);
const _SC_COS = Math.cos(0.029);
const _SC_SIN = Math.sin(0.029);
function findSunkenShop(x, y, z, margin = 0) {
  if ((z ?? 0) > -2.5 || (z ?? 0) < -6.8) return null;
  const lx = x + 1167;
  const ly = y - 106;
  const u = _SC_COS * lx - _SC_SIN * ly;
  const v = _SC_SIN * lx + _SC_COS * ly;
  if (u < -48 || u > -13 || v < -27 || v > 7.5) return null;
  for (let i = 0; i < SUNKEN_SHOPS.length; i++) {
    const s = SUNKEN_SHOPS[i];
    if (u >= s.u0 - margin && u <= s.u1 + margin && v >= s.v0 - margin && v <= s.v1 + margin) return s;
  }
  return null;
}

function exitIndoor({ announce = true, transition = false, exitDoor = null, seamlessInPlace = false, preserveView = false } = {}) {
  if (app.mode !== 'indoor-roam') return;
  closeNpcDialog();
  if (app.resting) cancelOrFinishBedSleep({ cancelled: true });
  clearSwimmingState();
  standUpFromSeat();
  if (!seamlessInPlace) resetStance();
  dormClassroom?.clearScene?.();
  if (transition && !seamlessInPlace) playDoorTransition();
  const ret = seamlessInPlace ? null : (exitDoor?.returnPos ?? app.indoor?.returnPos);
  app.mode = 'roam';
  app.indoor = null;
  doorCooldown = seamlessInPlace ? 0.45 : 0.9;
  nextInteractAt = 0;
  npcManager.clearIndoorScene();
  npcManager.setOutdoorVisible(true);
  controller.returnToRoam({ preserveView });
  app.viewMode = controller.viewMode;
  hud.setFirstPerson(app.viewMode);
  if (ret) {
    app.player.x = ret.x;
    app.player.y = ret.y;
    app.player.z = elevation.sample(ret.x, ret.y, ret.z ?? 0);
    app.player.heading = ret.yaw ?? 0;
    controller.yaw = ret.yaw ?? 0;
    app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
    app.player.onGround = true; app.player.jumpCount = 0;
    exitFlightState();
  }
  hud.setIndoorHUD(false);
  syncFlightBannedUi();
  app.currentZone = index.zoneFor(app.player.x, app.player.y);
  hud.updateStatus({ zone: app.currentZone });
  if (!seamlessInPlace) clearInputState();
  if (announce && !seamlessInPlace) hud.toast(exitDoor?.label ? `已从${exitDoor.label}回到室外` : '已回到室外');
}

function teleportTo({ x, y, yaw, label = '安全落点', siteId = null, instant = false } = {}) {
  if (!app.ready || !collision || !elevation) return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;

  // 关键守卫（Bug 10）：骑车/开车/乘小白期间严禁传送
  if (app.vehicleKind) {
    hud.toast('骑行或驾车期间不可传送，请先按 F 下车后再传送', { tone: 'warn', duration: 2800 });
    return false;
  }
  if (app.teleportAnim && !instant) return false;

  closeNpcDialog();
  if (app.resting) cancelOrFinishBedSleep({ cancelled: true });
  clearSwimmingState();
  standUpFromSeat({ announce: false });
  resetStance();
  activeSunkenShop = null; // P3-13：传送前清空下沉商铺记录，防切第三人称残留
  syncFlightBannedUi();
  exitFlightState({ resetVelocity: true }); // P1-04：传送前强制取消蛛丝牵引与飞行状态
  hijackSystem?.cancel?.();
  if (app.mode === 'indoor-roam') exitIndoor({ announce: false });

  let safe = null;
  let facingYaw = yaw ?? controller.yaw;
  if (siteId) {
    const site = index.byId.get(siteId);
    if (site) {
      safe = indoorManager?.getMapArrival(siteId, 1.8) ?? collision.findSafeEntranceForSite(site, 1.8);
      if (safe?.facingYaw != null) facingYaw = safe.facingYaw;
    }
  }
  if (!safe) safe = collision.findNearestSafeGround(x, y, 1.8);
  if (!safe) {
    hud.toast('未找到安全落点，请选择道路或广场', { tone: 'warn' });
    return false;
  }

  const targetZ = elevation.placementZ(safe.x, safe.y);
  if (elevation.libraryStairElevation(safe.x, safe.y) != null) facingYaw = 0;
  const from = { x: app.player.x, y: app.player.y, z: app.player.z };
  const to = { x: safe.x, y: safe.y, z: targetZ };
  const dist = Math.hypot(to.x - from.x, to.y - from.y);

  // 短距测试或强制瞬移兜底
  if (instant || dist < 1.5) {
    Object.assign(app.player, { x: to.x, y: to.y, z: to.z, vx: 0, vy: 0, vz: 0, heading: facingYaw, onGround: true, jumpCount: 0, flying: false, actualSpeed: 0 });
    hud?.setFlightHUD?.(false);
    controller.setRoamPose({ yaw: facingYaw, pitch: -0.14, zoom: SPAWN_POINT.zoom });
    effects.spawnBeam(to.x, to.y, to.z, 1.15);
    app.currentZone = index.zoneFor(to.x, to.y);
    hud.updateStatus({ zone: app.currentZone });
    app.teleportCount++;
    hud.toast(`已传送至 ${label}`, { tone: 'success' });
    return true;
  }

  // 三段式丝滑抛物线高空传送演出（Bug 6）
  const duration = dist < 30 ? 0.55 : dist < 160 ? 0.85 : 1.12;
  clearInputState();
  effects.spawnBeam(from.x, from.y, from.z, 0.85);
  vehicleManager?.playTeleportSound?.();
  hud.setTeleportVignette(true);
  app.teleportAnim = {
    from, to, targetYaw: facingYaw, label,
    landed: false, endBeamSpawned: false,
  };
  controller.startTeleportFlight({ from, to, targetYaw: facingYaw, duration });
  app.teleportCount++;
  nextInteractAt = 0;
  return true;
}

function goHome() {
  if (!app.ready || app.teleportAnim || hijackSystem?.isActive?.()) return;
  if (app.vehicleKind) {
    hud.toast('骑行或驾车期间不可传送，请先按 F 下车后再回广场', { tone: 'warn', duration: 2800 });
    return;
  }
  closeOtherModals();
  exitFlightState({ resetVelocity: true });
  if (app.mode === 'indoor-roam') exitIndoor({ announce: false });
  if (app.photoHidden) exitPhotoMode();
  clearInputState();
  teleportTo({ x: SPAWN_POINT.x, y: SPAWN_POINT.y, label: SPAWN_POINT.label });
}

function computeInteractTarget() {
  if (app.vehicleKind || anyModalOpen() || app.teleportAnim || app.seated || app.resting || hijackSystem?.isActive?.()) return null;

  const px = app.player.x;
  const py = app.player.y;
  const pz = app.player.z;

  // U-21：游泳模式下靠近岸边 <= 1.85m 优先提示「上岸」
  if (app.player.swimming && app.swimPool) {
    const exit = campusLife?.findSwimExit?.(px, py, app.swimPool, 1.85);
    if (exit) return { kind: 'swim-exit', label: exit.label, payload: exit };
    return null;
  }

  const candidates = [];

  if (app.mode === 'indoor-roam') {
    const el = dormClassroom?.getElevatorInteract?.(px, py, pz);
    if (el) candidates.push({ score: el.distance - 0.5, target: { kind: 'elevator', label: el.label, payload: el } });
    const dr = dormClassroom?.getDoorInteract?.(px, py, pz);
    if (dr) candidates.push({ score: dr.distance - 0.4, target: { kind: dr.kind, label: dr.label, payload: dr } });
    // Bugfix：宿舍内采用第一人称视线准星对准检测原版电脑与上铺床铺（看着电脑提示玩贪吃蛇，看着床铺提示睡觉）
    const isDormIndoor = /^D\d/.test(app.indoor?.site?.id || '');
    const isFirstView = (controller?.viewMode ?? app.viewMode) === 'first';
    if (isDormIndoor) {
      const gaze = dormClassroom?.getDormGazeInteract?.(camera, px, py, pz, isFirstView);
      if (gaze) {
        candidates.push({
          score: gaze.distance - 1.2,
          target: { kind: gaze.kind, label: gaze.label, payload: gaze },
        });
      }
    } else {
      const pc = dormClassroom?.getComputerInteract?.(px, py, pz);
      if (pc) candidates.push({ score: pc.distance - 0.35, target: { kind: 'computer', label: pc.label, payload: pc } });
      const bed = dormClassroom?.getBedInteract?.(px, py, pz);
      if (bed) candidates.push({ score: bed.distance - 0.25, target: { kind: 'bed', label: bed.label, payload: bed } });
      const st = dormClassroom?.getSeatInteract?.(px, py, pz);
      if (st) candidates.push({ score: st.distance - 0.2, target: { kind: 'seat', label: st.label, payload: st.seat } });
    }
    const ball = dormClassroom?.getBasketballInteract?.(px, py, pz);
    if (ball) candidates.push({ score: ball.distance - 0.3, target: { kind: 'basketball', label: ball.label, payload: ball } });
    const swimIn = campusLife?.findSwimEntry?.(px, py, pz, 'indoor-roam', app.indoor?.site?.id);
    if (swimIn) candidates.push({ score: swimIn.distance - 0.15, target: { kind: 'swim-enter', label: swimIn.label, payload: swimIn } });
  }

  if (app.mode === 'roam') {
    const cat = catManager?.findNearestPettable?.(px, py, 2.6, pz);
    if (cat) {
      candidates.push({
        score: cat.distance - 0.15,
        target: { kind: 'cat', label: `撸一撸「${cat.cat.name}」`, payload: cat.cat },
      });
    }
    if (!app.player.flying) {
      // Round 4 / Bugfix：仅走到车辆贴身跟前才可按 F 抢走（单车/电车 <= 1.9m、汽车 <= 2.6m），且抢车优先级绝对高于对话！
      const hijackNpc = npcManager?.findNearestHijackable?.(px, py, pz, { bikeRange: 1.9, carRange: 2.6 });
      if (hijackNpc) {
        candidates.push({
          score: hijackNpc.distance - 3.0,
          target: {
            kind: 'hijack-npc',
            label: `抢走 ${hijackNpc.name}`,
            payload: hijackNpc,
          },
        });
      }
      // 靠近正在运营的小白通勤车车门跟前（<= 3.4m）-> 亮青色光环 + 按 F 抢走小白车客串司机（高于路人对话）
      const bus = shuttleManager.findNearestBoardable(px, py, 3.4, pz);
      if (bus) {
        candidates.push({
          score: (bus.distance ?? 3.4) - 2.6,
          target: {
            kind: bus.isOffRoute ? 'drive-shuttle' : 'hijack-shuttle',
            label: bus.isOffRoute ? `驾驶 ${bus.bus.name}` : `抢走 ${bus.bus.name}`,
            payload: {
              ...bus,
              kind: 'shuttle',
              x: bus.bus.x,
              y: bus.bus.y,
              z: bus.bus.z,
              isHijack: true,
            },
          },
        });
      }

      // Round 6 (U-21)：全校水池游泳、垃圾桶扔垃圾、花坛草丛浇水（统一 Z 高程校验）
      const swimOut = campusLife?.findSwimEntry?.(px, py, pz, 'roam', null);
      if (swimOut) {
        candidates.push({
          score: swimOut.distance - 0.1,
          target: { kind: 'swim-enter', label: swimOut.label, payload: swimOut },
        });
      }
      const trash = campusLife?.findNearestTrashcan?.(px, py, pz);
      if (trash) {
        candidates.push({
          score: trash.distance + 0.05,
          target: { kind: 'trashcan', label: trash.label, payload: trash },
        });
      }
      const plant = campusLife?.findNearestWaterSpot?.(px, py, pz);
      if (plant) {
        candidates.push({
          score: plant.distance + 0.1,
          target: { kind: 'water-plants', label: plant.label, payload: plant },
        });
      }
    }

    const veh = vehicleManager.findNearestInteractable(px, py, { bikeRange: 3.3, carRange: 4.3, pz });
    if (veh) {
      candidates.push({
        score: veh.distance ?? Math.hypot((veh.x ?? px) - px, (veh.y ?? py) - py),
        target: {
          kind: veh.kind,
          label: veh.kind === 'car' ? `驾驶 ${veh.name}` : `骑走 ${veh.name}`,
          payload: veh,
        },
      });
    }
  }

  const talk = npcManager.findNearestTalkable(px, py, 3.2, pz);
  if (talk) {
    candidates.push({
      score: talk.distance ?? 3.2,
      target: {
        kind: 'npc',
        label: talk.npc.role === 'barista' ? '向咖啡师点单 / 聊天' : `与${talk.npc.name}聊聊`,
        payload: talk.npc,
      },
    });
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => a.score - b.score);
  return candidates[0].target;
}

function openOrAdvanceNpcDialog(npc) {
  activeDialogNpc = npc;
  const res = npcManager.interactWith(npc);
  if (!res) return;
  hud.showNpcDialog(res, {
    onNext: () => openOrAdvanceNpcDialog(npc),
    onSpecial: () => {
      if (res.specialAction === 'order_coffee') {
        const message = res.luckin ? '☕ 瑞幸咖啡 · 生椰拿铁已出杯，请到右侧取餐。'
          : '☕ 点了一杯「渭水桂花拿铁」！祝你在明远湖畔灵感满满～';
        hud.toast(message, { tone: 'success', duration: 3200 });
        hud.showNpcDialog({
          ...res,
          text: res.luckin ? '你的生椰拿铁好啦！椰乳沉在杯底，喝之前先摇一摇。'
            : '好嘞！这是刚萃取的双份桂花拿铁，拉花是彩虹桥图案哦，请慢用～',
          specialAction: null,
        }, {
          onNext: () => openOrAdvanceNpcDialog(npc),
          onClose: () => closeNpcDialog(),
        });
      }
    },
    onClose: () => closeNpcDialog(),
  });
}

function handleInteractAction() {
  if (!app.ready || hijackSystem?.isActive?.()) return;
  // U-19 最高优先级铁律：在车上按 F 永远最先走下车（即使对话卡残留或传送状态异常也优先安全下车）
  if (app.vehicleKind) {
    if (app.teleportAnim) {
      app.teleportAnim = null;
      controller?.cancelTeleportFlight?.();
      hud?.setTeleportVignette?.(false);
    }
    closeNpcDialog();
    exitCurrentVehicle();
    return;
  }
  if (app.teleportAnim) return;
  // P1-12：拍照模式下拦截非下车 F 交互，避免盲按 F 隐身开电梯/落座锁死操作
  if (app.photoHidden) {
    hud.toast('拍照模式下请先按 H 退出后再交互', { tone: 'warn', duration: 1800 });
    return;
  }
  // 若正在和 NPC 对话，按 F 直接推进下一轮对话
  if (activeDialogNpc) {
    openOrAdvanceNpcDialog(activeDialogNpc);
    return;
  }
  const target = computeInteractTarget();
  if (!target) {
    hud.toast('附近没有可交互目标', { tone: 'warn', duration: 2000 });
    return;
  }
  if (target.kind === 'elevator') {
    openDormElevator();
  } else if (target.kind === 'classroom-door') {
    const doorIdx = target.payload?.doorIndex ?? 0;
    const isNowOpen = dormClassroom.toggleClassroomDoor(doorIdx);
    hud.toast(isNowOpen ? '已打开教室门' : '已关闭教室门', { duration: 1400 });
  } else if (target.kind === 'seat') {
    sitDownAtSeat(target.payload);
  } else if (target.kind === 'computer') {
    if (target.payload?.computer?.seat) sitDownAtSeat(target.payload.computer.seat);
    closeOtherModals(snakeModal);
    clearInputState();
    snakeModal?.open?.();
    syncCursorUi();
  } else if (target.kind === 'bed') {
    startBedSleep(target.payload?.bed);
  } else if (target.kind === 'basketball') {
    const ok = dormClassroom?.bounceBasketball?.(target.payload?.ballIndex ?? 0, app.player.heading);
    if (ok) {
      avatar?.character?.triggerWave?.(0.55);
      hud.toast('🏀 运球拍打篮球！碰壁还会自动回弹哦', { tone: 'success', duration: 1800 });
    }
  } else if (target.kind === 'trashcan') {
    campusLife?.throwTrash?.(app.player, target.payload?.target);
    avatar?.character?.triggerWave?.(0.65);
    hud.toast('♻️ 已投递至分类回收箱，爱护渭水校园环境 +1', { tone: 'success', duration: 2000 });
  } else if (target.kind === 'water-plants') {
    const res = campusLife?.startWatering?.(app.player, app.player.heading, target.payload?.spot);
    if (res?.ok) {
      avatar?.character?.triggerWave?.(1.1);
      hud.toast(`💧 正在给${target.payload?.spot?.label || '绿植'}浇水，叶片焕然一新～`, { tone: 'success', duration: 2200 });
    } else if (res?.reason === 'cooldown') {
      hud.toast(`这片绿植刚浇过水，${res.cooldownLeft} 秒后再来照顾它吧`, { duration: 1800 });
    }
  } else if (target.kind === 'swim-enter') {
    enterSwimming(target.payload);
  } else if (target.kind === 'swim-exit') {
    clearSwimmingState({ landPos: target.payload?.exitPos, announce: true });
  } else if (target.kind === 'cat') {
    const res = catManager?.pet?.(target.payload);
    if (res) hud.toast(`🐱 ${res.name}：${res.text}`, { tone: 'success', duration: 2600 });
  } else if (target.kind === 'hijack-npc') {
    startNpcVehicleHijack(target.payload);
  } else if (target.kind === 'hijack-shuttle') {
    startShuttleHijack(target.payload.bus);
  } else if (target.kind === 'drive-shuttle') {
    startHijackedShuttleDriving(target.payload.bus);
  } else if (target.kind === 'shuttle') {
    startShuttleRiding(target.payload);
  } else if (target.kind === 'bike' || target.kind === 'car') {
    const rec = vehicleManager.enterCandidate(target.payload);
    if (rec) startDriving(rec, target.kind);
  } else if (target.kind === 'npc') {
    openOrAdvanceNpcDialog(target.payload);
  }
}

function handleEscape() {
  // 每次 Esc 只处理当前最上层。
  const welcome = $('welcome-modal');
  if (welcome && !welcome.hidden) { closeWelcomeModal(); return; }
  if (feedback?.handleEscape()) return;
  if (snakeModal?.isOpen) { snakeModal.close(); syncCursorUi(); return; }
  if (hud?.isElevatorOpen?.()) { hud.hideElevatorModal(); return; }
  if (settings?.isOpen) { settings.close(); return; }
  if (fullMap?.isOpen) { fullMap.close(); return; }
  if (activeDialogNpc) { closeNpcDialog(); return; }
  if (!app.photoHidden && !$('cursor-hint-banner').hidden) { hideCursorHint(); return; }
  if (app.resting) { cancelOrFinishBedSleep({ cancelled: true }); return; }
  if (app.seated) { standUpFromSeat({ announce: true }); return; }
  if (app.mode === 'indoor-roam') { exitIndoor(); return; }
  if (app.photoHidden) { exitPhotoMode(); return; }
}

function toggleFlightMode() {
  if (!app.ready || anyModalOpen() || app.teleportAnim || app.resting) return;
  if (app.vehicleKind) {
    hud.toast('骑行或驾车期间不可切换飞行模式，请先按 F 下车', { tone: 'warn', duration: 2400 });
    return;
  }
  if (app.player.swimming) {
    hud.toast('水中无法起飞，请先游到岸边按 F 上岸', { tone: 'warn', duration: 2200 });
    return;
  }
  // U-14：宿舍/食堂/体育馆/商业街商铺室内禁止起飞
  if (!app.player.flying && isFlightBannedIndoor(app)) {
    syncFlightBannedUi();
    toastFlightBanned('当前室内场所禁止飞行，请步行探索');
    return;
  }
  if (app.seated) standUpFromSeat({ announce: false });
  if (app.player.flying) {
    const activeFloor = app.mode === 'indoor-roam' && app.indoor
      ? app.indoor.floors[app.indoor.currentIndex]
      : null;
    const sampled = renderer?.bvhCollider?.floorReady
      ? renderer.bvhCollider.sampleWalkableFloor(app.player.x, app.player.y, app.player.z, { maxStepUp: 0.45, maxStepDown: 2.2, includeWebTargets: true })
      : null;
    const floorZ = Number.isFinite(sampled)
      ? sampled
      : (activeFloor ? activeFloor.z : elevation.sample(app.player.x, app.player.y, app.player.z));
    if (app.player.z - floorZ > 0.55) {
      hud.toast('请先落至地面', { tone: 'warn', duration: 2200 });
      return;
    }
    exitFlightState({ resetVelocity: false });
    doorCooldown = Math.max(doorCooldown, 0.9);
    resetStance();
    app.player.vz = 0;
    app.player.z = floorZ;
    app.player.onGround = true;
    app.player.jumpCount = 0;
    app.player.takeoffZ = floorZ;
    hud.toast('已退出飞行模式', { duration: 1800 });
  } else {
    resetStance();
    keys.delete('KeyC');
    app.player.flying = true;
    app.player.vz = 0;
    if (app.player.onGround) {
      app.player.z += 0.45;
      app.player.onGround = false;
      app.player.jumpCount = 1;
    }
    syncSpiderHUD();
    hud?.setFlightHUD?.(true, app.spiderMode);
    hud.toast(
      app.spiderMode
        ? '蜘蛛侠飞行 · F / 右键 飞丝 · Space 上升 · C 下降 · 落地退出'
        : '已开启飞行模式 · Space 上升 · C 下降 · 落地退出',
      { tone: 'success', duration: 3000 },
    );
  }
}

function hasSpiderFlight() {
  return app.ready && app.player?.flying === true && !app.vehicleKind && !app.player.swimming &&
    !app.seated && !app.resting && !app.teleportAnim && !hijackSystem?.isActive?.() && !isFlightBannedIndoor();
}

function readSpiderBadge() {
  return getSpiderBadgeState(app.player, app.spiderMode, !hasSpiderFlight() || anyModalOpen() || app.photoHidden);
}

function syncSpiderHUD() {
  hud?.setSpiderHUD(readSpiderBadge());
}

function toggleSpiderMode({ enterOnly = false } = {}) {
  const state = readSpiderBadge();
  if (state !== 'ready' && !(state === 'active' && !enterOnly)) return false;
  setSpiderMode(state === 'ready');
  return true;
}

function setSpiderMode(next, { silent = false } = {}) {
  if (!next) {
    spiderWeb?.cancel();
    webTargetHit = null;
    nextWebProbeAt = 0;
    hud?.setWebCrosshair(false, false);
  }
  if (app.spiderMode !== next) {
    app.spiderMode = next;
    avatar?.setSpiderMode(next);
    if (!silent) {
      spiderWeb?.playSuitToggle(next);
      hud.toast(next ? '已切换蜘蛛侠模式 · F 或右键发射蛛丝' : '已退出蜘蛛侠模式，恢复原有穿搭',
        { tone: next ? 'success' : 'info', duration: 2800 });
    }
  }
  hud?.setFlightHUD(Boolean(app.player?.flying), next);
  syncSpiderHUD();
}

const WEB_MAX_RANGE = 480;
function isPointInsideCampusWebBounds(pt) {
  if (!pt) return false;
  return pt.x >= -1320 && pt.x <= 920 && pt.y >= -310 && pt.y <= 490 && pt.z >= -4 && pt.z <= 125;
}

function probeWebTarget() {
  if (!renderer?.bvhCollider || !camera) return null;
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const origin = camera.position.clone();
  const distToPlayer = Math.hypot(
    app.player.x - origin.x,
    app.player.y - origin.y,
    (app.player.z + 1.2) - origin.z,
  );
  const minDist = controller.viewMode === 'first' ? 2.0 : Math.max(2.0, distToPlayer + 1.1);
  const hit = renderer.bvhCollider.raycastTarget(origin, dir, WEB_MAX_RANGE, {
    indoor: app.mode === 'indoor-roam',
    minDist,
    includeWebTargets: true,
  });
  if (!hit || !isPointInsideCampusWebBounds(hit.point)) return null;
  return hit;
}

function fireSpiderWeb() {
  if (!app.spiderMode || !hasSpiderFlight() || !spiderWeb || anyModalOpen() || app.photoHidden) return false;
  const hit = probeWebTarget();
  if (!hit) {
    hud.toast('请将准星对准建筑、屋顶、校名、树木或车辆再发射蛛丝', { tone: 'warn', duration: 1600 });
    return false;
  }
  const ok = spiderWeb.fire(app.player, hit.point, hit.normal);
  if (ok) {
    resetStance();
    controller.addBump(0.18);
    music?.soften();
  }
  return ok;
}

function handleAction(action) {
  switch (action) {
    case 'map': openMap(); break;
    case 'feedback': openFeedback(); break;
    case 'photo': togglePhotoMode(); break;
    case 'settings': openSettings(); break;
    case 'firstperson': toggleFirstPerson(); break;
    case 'flight': toggleFlightMode(); break;
    case 'spider': toggleSpiderMode(); break;
    case 'cursor-toggle': togglePointerCursorMode(); break;
    case 'bike': handleSummonBike(); break;
    case 'home': goHome(); break;
    case 'interact':
      // P2-17：移动端 #mobile-interact 补齐蜘蛛侠飞丝分支，与桌面按 F 保持一致
      if (app.spiderMode && hasSpiderFlight()) {
        fireSpiderWeb();
      } else {
        handleInteractAction();
      }
      break;
    default: break;
  }
}

function handleDoubleTap(code) {
  const now = performance.now();
  if (lastTap && lastTap.code === code && now - lastTap.time <= 300) {
    doubleTapSprint = true;
    lastTap = null;
  } else {
    lastTap = { code, time: now };
  }
}

function isTypingTarget(target) {
  return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}
function isControlTarget(target) {
  return target instanceof Element && Boolean(target.closest('button, a, summary'));
}

function onKeyDown(e) {
  syncShiftFromEvent(e);
  const target = e.target;
  if (e.code === 'Escape') {
    e.preventDefault();
    if (app.ready && !e.repeat) pointerLook.handleEscapeKey();
    return;
  }
  if (e.code === 'KeyK' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    // P2-07：Ctrl/Cmd+K 严格纳入 !app.ready 与 anyModalOpen() 守卫，不叠开在 welcome/电梯/设置/大地图之上
    if (fullMap?.isOpen && !feedback?.isOpen) fullMap.searchInput.focus();
    else if (app.ready && !anyModalOpen() && !app.teleportAnim) openSearch();
    return;
  }
  if (!app.ready || isTypingTarget(target)) return;
  if (fullMap?.isOpen && e.code === 'KeyM') { e.preventDefault(); fullMap.close(); return; }
  if (fullMap?.isOpen && e.code === 'Slash') { e.preventDefault(); fullMap.searchInput.focus(); return; }
  if (anyModalOpen()) return;
  // P1-11：传送动画或抢车演出期间屏蔽冲突快捷键（但车上紧急按 F 仍允许下车）
  if ((app.teleportAnim || hijackSystem?.isActive?.()) && !(e.code === 'KeyF' && app.vehicleKind)) return;
  if (isControlTarget(target) && (e.code === 'Space' || e.code === 'Enter')) return;
  if (e.code === 'AltLeft' || e.code === 'AltRight') {
    if (!app.ready || anyModalOpen() || isTouchPrimaryDevice()) return;
    e.preventDefault();
    if (e.repeat) return;
    cursorBeforeAlt = cursorVisible;
    togglePointerCursorMode();
    return;
  }
  if ((e.ctrlKey || e.metaKey || e.altKey) && e.code !== 'KeyK') return;

  if (resumeOnMove && e.isTrusted && !e.repeat && /^(Key[WASDQE]|Arrow(Up|Down|Left|Right)|Space)$/.test(e.code)) {
    resumeOnMove = false;
    pointerLook.requestCanvasPointerLock();
  }

  // IME 免疫：画布聚焦无弹窗时忽略 e.isComposing / Process，按物理键码稳定响应移动与 Shift
  switch (e.code) {
    case 'KeyW': case 'KeyA': case 'KeyS': case 'KeyD':
      if (!e.repeat && !app.vehicleKind) handleDoubleTap(e.code);
      keys.add(e.code);
      e.preventDefault();
      break;
    case 'ShiftLeft': case 'ShiftRight':
      keys.add(e.code);
      shiftHeld = true;
      break;
    case 'Space':
      if (e.repeat) break;
      e.preventDefault();
      // R7-EX3：正在床上睡觉时按 Space 立即醒来起身
      if (app.resting) {
        cancelOrFinishBedSleep({ cancelled: true });
        break;
      }
      // U-02：地面下蹲/趴下时按 Space 优先恢复站立（检测头顶净空），站立或飞行态走跳跃/上升
      if (!app.player.flying && !app.vehicleKind && !app.seated && app.player.stance !== 'stand') {
        setPlayerStance('stand', { announce: true });
        break;
      }
      keys.add('Space');
      jumpQueued = true;
      break;
    case 'KeyC':
      if (app.player.flying) {
        keys.add('KeyC');
      } else if (!e.repeat && !app.vehicleKind && !app.seated) {
        togglePlayerStance('crouch');
      }
      break;
    case 'KeyZ':
      if (e.repeat) break;
      if (app.player.flying) {
        if (toggleSpiderMode({ enterOnly: true })) e.preventDefault();
      } else if (!app.vehicleKind && !app.seated) togglePlayerStance('prone');
      break;
    case 'ArrowLeft':
    case 'ArrowRight':
      // R7-EX2：落座状态且隐藏鼠标指针时，按左右方向键循环切换 自习 / 听歌 / 听网课
      if (app.seated && !cursorVisible && !anyModalOpen()) {
        e.preventDefault();
        if (!e.repeat) {
          setSeatMode(cycleSeatMode(app.seated.mode, e.code === 'ArrowRight' ? 1 : -1));
        }
        break;
      }
      keys.add(e.code);
      e.preventDefault();
      break;
    case 'KeyQ': case 'KeyE':
    case 'ArrowUp': case 'ArrowDown':
      keys.add(e.code);
      e.preventDefault();
      break;
    case 'KeyV':
      if (!e.repeat && !app.resting) toggleFirstPerson();
      break;
    case 'KeyG':
      if (!e.repeat) toggleFlightMode();
      break;
    case 'KeyF':
      if (!e.repeat) {
        // R7-EX3：床上睡觉时按 F 也可直接起床
        if (app.resting) {
          cancelOrFinishBedSleep({ cancelled: true });
          break;
        }
        // U-19：在车上按 F 最高优先级永远走下车，绝不被蜘蛛侠模式抢占！
        if (app.vehicleKind) handleInteractAction();
        else if (app.spiderMode && hasSpiderFlight()) fireSpiderWeb();
        else handleInteractAction();
      }
      break;
    case 'KeyB':
      if (!e.repeat) handleSummonBike();
      break;
    case 'KeyX':
      // Round 7/8 Bugfix (#14)：仅驾驶汽车时按 X 开关无敌穿墙模式
      if (!e.repeat && app.vehicleKind === 'car' && !app.resting && !app.seated && !app.teleportAnim) {
        toggleCarInvincible();
      }
      break;
    case 'KeyR':
      if (!e.repeat) {
        if (drivingState()?.vehicleStuck) {
          rescueStuckVehicle();
          break;
        }
        if (app.vehicleKind === 'bike') {
          music?.soften();
          if (vehicleManager.activeVehicle?.isEbike) vehicleManager.playEbikeHorn();
          else vehicleManager.playBell();
        } else if (app.vehicleKind === 'car' || app.vehicleKind === 'shuttle') {
          music?.soften();
          vehicleManager.playHorn();
        }
      }
      break;
    case 'KeyM':
      if (!e.repeat) openMap();
      break;
    case 'Slash':
      if (!e.repeat) { e.preventDefault(); openSearch(); }
      break;
    case 'KeyH':
      if (!e.repeat) togglePhotoMode();
      break;
    default:
      break;
  }
}

function onKeyUp(e) {
  if (e.code === 'AltLeft' || e.code === 'AltRight') {
    if (app.ready && !anyModalOpen()) e.preventDefault();
    cursorBeforeAlt = null;
  }
  syncShiftFromEvent(e);
  keys.delete(e.code);
  const movement = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
  if (movement.includes(e.code) && !movement.some(k => keys.has(k))) doubleTapSprint = false;
}

function getControlInput() {
  if (!app.ready || anyModalOpen() || app.teleportAnim) return ZERO_INPUT;
  const joy = hud.getJoystick();
  let forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - joy.y;
  let strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + joy.x;
  const len = Math.hypot(forward, strafe);
  if (len > 1) { forward /= len; strafe /= len; }
  const run = shiftHeld || (!app.vehicleKind && doubleTapSprint);
  const turn = ((keys.has('KeyE') || keys.has('ArrowRight')) ? 1 : 0) - ((keys.has('KeyQ') || keys.has('ArrowLeft')) ? 1 : 0);
  const lookY = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  const isFlying = Boolean(app.player?.flying);
  return {
    forward, strafe, run, turn, lookY,
    jumpPressed: jumpQueued,
    flyUp: isFlying && (keys.has('Space') || mobileFlyUpHeld),
    flyDown: isFlying && (keys.has('KeyC') || mobileFlyDownHeld),
  };
}

function bindCanvasEvents() {
  pointerLook = createPointerLook(canvas, {
    enabled: freeLookEnabled,
    rotate: (dx, dy, viewport) => controller.rotateFreeLook(dx, dy, viewport),
    clearInput: clearInputState,
    escape: handleEscape,
  });
  document.addEventListener('pointerlockchange', () => {
    if (pointerLook.isPointerLocked()) clearLookRecovery();
    else resumeFreeLook({ request: false });
  });
  canvas.addEventListener('pointerdown', e => {
    syncShiftFromEvent(e);
    if (e.button === 2) {
      e.preventDefault();
      if (!app.ready || anyModalOpen() || app.teleportAnim || hijackSystem?.isActive?.()) return;
      if (app.spiderMode && hasSpiderFlight()) {
        fireSpiderWeb();
      }
      return;
    }
    if (e.button !== 0 || !app.ready || anyModalOpen() || app.teleportAnim) return;
    e.preventDefault();
    try { canvas.focus({ preventScroll: true }); } catch { /* ignore */ }
    if (controller.cabin) controller.cabinDragging = true;
    // 已锁定或正在请求锁定时，绝不再 setPointerCapture。
    if (pointerLook.isPointerLocked()) {
      pointerLook.pressLeft();
      return;
    }
    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (isTouch || cursorVisible) {
      pointerDrag = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      controller.beginDrag();
      canvas.classList.add('is-dragging');
    } else if (!pointerLook.requestCanvasPointerLock()) {
      hiddenCaptureId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  });

  // 触屏单指拖拽 / 召唤指针态左键拖拽切换视角
  canvas.addEventListener('pointermove', e => {
    if (pointerLook.isPointerLocked() || !pointerDrag || pointerDrag.pointerId !== e.pointerId) return;
    const dx = e.clientX - pointerDrag.lastX;
    const dy = e.clientY - pointerDrag.lastY;
    pointerDrag.lastX = e.clientX;
    pointerDrag.lastY = e.clientY;
    if (Math.hypot(e.clientX - pointerDrag.startX, e.clientY - pointerDrag.startY) >= 4) pointerDrag.moved = true;
    if (pointerDrag.moved) controller.rotateBy(dx, dy);
  });

  // 隐藏鼠标指针态下拦截浏览器默认拖拽/选中/辅助键交互，防止与浏览器自身交互
  const blockHiddenBrowserAction = e => {
    if (!app.ready || anyModalOpen() || cursorVisible) return;
    e.preventDefault();
  };
  document.addEventListener('dragstart', blockHiddenBrowserAction);
  document.addEventListener('selectstart', blockHiddenBrowserAction);
  document.addEventListener('auxclick', blockHiddenBrowserAction);

  const endDrag = e => {
    if (e.type === 'pointercancel' || !(e.buttons & 1)) controller.cabinDragging = false;
    if (hiddenCaptureId !== null && hiddenCaptureId === e.pointerId) {
      hiddenCaptureId = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    if (!pointerDrag || pointerDrag.pointerId !== e.pointerId) return;
    pointerDrag = null;
    canvas.classList.remove('is-dragging');
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    controller.endDrag();
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  document.addEventListener('pointermove', syncShiftFromEvent, true);
  document.addEventListener('mousemove', syncShiftFromEvent, true);
  document.getElementById('vehicle-rescue').addEventListener('click', rescueStuckVehicle);

  canvas.addEventListener('wheel', e => {
    if (!app.ready || anyModalOpen()) return;
    e.preventDefault();
    controller.handleWheel(e.deltaY);
    if (app.viewMode !== controller.viewMode) controller.cancelRampStuntCam();
    // P2-20：滚轮拉近自动切入第一人称时立即同步底部快捷栏与右下角室内卡片文案
    if (app.viewMode !== controller.viewMode) {
      app.viewMode = controller.viewMode;
      hud.setFirstPerson(app.viewMode);
      if (app.mode === 'indoor-roam') hud.setIndoorViewPresetLabel(controller.indoorViewPreset);
    }
  }, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
}

function bindGlobalEvents() {
  coarsePointer?.addEventListener?.('change', syncCursorUi);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  let restoreLock = false;
  const loseFocus = () => {
    restoreLock ||= pointerLook.isPointerLocked() || cursorBeforeAlt === false;
    // Alt+Tab 不是单独按 Alt，保留切窗前的指针选择。
    if (cursorBeforeAlt !== null) {
      cursorVisible = cursorBeforeAlt;
      cursorBeforeAlt = null;
      syncCursorUi();
    }
    clearLookRecovery();
    pointerLook.exitCanvasPointerLock();
    clearInputState();
  };
  const regainFocus = () => {
    if (document.hidden || !document.hasFocus()) return;
    resumeFreeLook({ request: restoreLock });
    restoreLock = false;
  };
  window.addEventListener('blur', loseFocus);
  window.addEventListener('focus', regainFocus);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) loseFocus();
    else regainFocus();
    syncMusicPause();
  });
  window.addEventListener('pageshow', () => clearInputState());
  bindCanvasEvents();
}

function syncMusicPause() {
  music?.pause(document.hidden || !feedback.preview.hidden);
}

function handleImpactFeedback(now, strength, hitActors) {
  if (strength > 0.22) {
    controller?.addBump?.(strength);
    if (now - lastBumpSoundAt > 240) {
      lastBumpSoundAt = now;
      music?.soften();
      vehicleManager?.playBumpSound?.(strength);
    }
  }
  if (hitActors?.length) {
    for (const h of hitActors) {
      if (h?.side) {
        const vehicle = drivingState();
        if (!vehicle || !npcManager.onCarKnockNpc(h.actor, vehicle, h.side, vehicle === app.bikeState)) continue;
        effects.spawnKnockImpact(h.actor.x, h.actor.y, h.actor.z + 0.6);
        controller.addBump(0.24 + Math.min(0.14, Math.abs(vehicle.speed) * 0.007));
        music?.soften();
        vehicleManager.playNpcKnockSound(Math.min(1, Math.abs(vehicle.speed) / 20));
      } else if (h?.actor && drivingState() !== app.carState) {
        npcManager?.onPlayerBump?.(h.actor);
      }
    }
  }
}

function tick(now, initial = false) {
  if (!booted) return;
  const dt = initial ? 1 / 60 : Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000 || 1 / 60));
  lastTime = now;
  app.frameCount++;
  pointerLook?.step();

  if (doorCooldown > 0) doorCooldown = Math.max(0, doorCooldown - dt);
  clock.step(dt);
  syncTimePresetToClock();
  music?.update();
  shuttleManager.update(dt, app.player);

  // Round 4 / Round 6 (R6-EX1)：GTA 风格抢车 & 受害 NPC 反向夺回车辆演出驱动
  if (hijackSystem?.isActive?.()) {
    const hRes = hijackSystem.update(dt);
    if (hRes.locksPlayer !== false) {
      if (Number.isFinite(hRes.playerX)) {
        app.player.x = hRes.playerX;
        app.player.y = hRes.playerY;
        app.player.z = hRes.playerZ;
        app.player.heading = hRes.playerHeading;
      }
      const groundZ = elevation.sample(app.player.x, app.player.y, app.player.z);
      avatar.setFirstPerson(false);
      if (avatar?.root) avatar.root.scale.setScalar(1.0);
      avatar.setTransform(app.player.x, app.player.y, app.player.z, app.player.heading, false, 0);
      avatar.setShadow(app.player.x, app.player.y, groundZ, Math.max(0, app.player.z - groundZ));
      avatar.update(dt, { moving: false, onGround: true, activityPose: hRes.playerPose || 'hijacking' });
      controller.update(dt, { playerPos: app.player, speed: 0, input: ZERO_INPUT });
      effects.update(dt);
      const vwH = canvas.clientWidth || window.innerWidth;
      const vhH = canvas.clientHeight || window.innerHeight;
      const hBubbles = npcManager.update(dt, app.player, camera, vwH, vhH, !app.photoHidden);
      hud.renderNpcBubbles(!app.photoHidden ? hBubbles : []);
      renderer.present(camera, { dt, dynamic: true, indoor: false });
      return;
    }
  }

  // 三段式丝滑抛物线传送演出驱动
  if (app.teleportAnim) {
    const tp = app.teleportAnim;
    const fl = controller.updateTeleportFlight(dt);
    if (!tp.endBeamSpawned && fl.progress >= 0.48) {
      tp.endBeamSpawned = true;
      effects.spawnBeam(tp.to.x, tp.to.y, tp.to.z, 1.15);
      effects.spawnJumpBurst(tp.to.x, tp.to.y, tp.to.z + 0.12, 0x72f4ff, true);
      Object.assign(app.player, {
        x: tp.to.x, y: tp.to.y, z: tp.to.z,
        vx: 0, vy: 0, vz: 0, heading: tp.targetYaw, onGround: true, jumpCount: 0, flying: false, actualSpeed: 0,
      });
      exitFlightState({ resetVelocity: true }); // P1-04：抛物线落地与瞬移分支保持一致，彻底清除飞行/蛛丝
      tp.landed = true;
      app.currentZone = index.zoneFor(tp.to.x, tp.to.y);
      hud.updateStatus({ zone: app.currentZone });
    }
    if (fl.done) {
      hud.setTeleportVignette(false);
      hud.toast(`已传送至 ${tp.label}`, { tone: 'success' });
      app.teleportAnim = null;
    }
    effects.update(dt);
    avatar.setTransform(app.player.x, app.player.y, app.player.z, app.player.heading, false, 0);
    avatar.setFirstPerson(!tp.landed);
    renderer.present(camera, { dt, dynamic: true, indoor: false });
    return;
  }

  const input = getControlInput();
  let speedNow = 0;
  let vehicleHeading = undefined;
  const driven = drivingState();
  const vehicleDt = controller.stuntTime > 0 ? dt * 0.65 : dt;

  if (app.vehicleKind === 'shuttle') {
    if (app.drivingShuttle) {
      // Round 4 & Round 9 (#1/#2/#3)：抢走后的小白车默认开启无敌穿墙穿人模式，到站接送零弹飞，HUD 分行清晰显示
      stepCar(app.carState, { forward: input.forward, steer: input.strafe, run: input.run, isShuttle: true, invincible: true }, vehicleDt, collision, elevation);
      handleImpactFeedback(now, 0, app.carState.knockedActors);
      syncDriver(app.carState);
      shuttleManager.syncHijackedBus(app.drivingShuttle, app.carState, dt);
      const stopSvc = app.carState.onGround && !app.carState.stuntInvincible
        ? shuttleManager.updatePlayerDriverStopService(app.drivingShuttle, dt) : null;
      speedNow = app.player.actualSpeed;
      vehicleHeading = app.carState.heading;
      const paxCount = app.drivingShuttle.passengers?.length ?? 0;
      const stopHint = stopSvc?.stop
        ? (stopSvc.waitingForStop ? `到达 ${stopSvc.stop.name} · 减速停稳接送同学` : `停靠 ${stopSvc.stop.name} · 同学上下车中`)
        : '开往任意小白站停车接送同学';
      hud.updateVehicleHUD({
        speedKmh: app.carState.speedKmh,
        title: `${app.drivingShuttle.name} · 代班司机（${paxCount}/6 人）`,
        boosting: app.carState.boosting,
        stunt: app.carState.stuntInvincible, airborne: app.carState.airborne, cabin: controller.viewMode === 'first',
        sub: `${stopHint} · ⚡ 无敌穿墙<br><kbd>F</kbd> 下车 · <kbd>Shift</kbd> 加速 · <kbd>R</kbd> 喇叭`,
      });
    } else {
      const st = shuttleManager.getRidingStatus();
      if (st) {
        app.player.x = st.x; app.player.y = st.y; app.player.z = st.z;
        app.player.heading = st.heading;
        speedNow = st.speedKmh / 3.6;
        vehicleHeading = st.heading;
        hud.updateVehicleHUD({
          speedKmh: st.speedKmh,
          title: st.busName,
          boosting: false,
          sub: `${st.currentStop ? `已到站：${st.currentStop}` : `下一站：${st.nextStop}`} · <kbd>F</kbd> 下车`,
        });
      }
    }
  } else if (app.vehicleKind === 'bike') {
    const isEbike = Boolean(vehicleManager.activeVehicle?.isEbike);
    stepBike(app.bikeState, {
      forward: input.forward, steer: input.strafe, run: input.run, jumpPressed: input.jumpPressed, isEbike,
      maxSpeedKmh: vehicleManager.activeVehicle?.maxSpeedKmh,
    }, vehicleDt, collision, elevation);
    if (app.bikeState.jumped) effects.spawnJumpBurst(app.bikeState.x, app.bikeState.y, app.bikeState.z + 0.1, 0x83f4ff, false);
    handleImpactFeedback(now, app.bikeState.impactStrength, app.bikeState.hitActors);
    syncDriver(app.bikeState, true);
    vehicleManager.syncActive(app.bikeState);
    speedNow = app.player.actualSpeed;
    vehicleHeading = app.bikeState.heading;
    hud.updateVehicleHUD({
      speedKmh: app.bikeState.speedKmh,
      title: vehicleManager.activeVehicle?.name ?? (isEbike ? '校园电动单车' : '7MA 共享单车'),
      boosting: app.bikeState.boosting,
      stunt: app.bikeState.stuntInvincible, airborne: app.bikeState.airborne,
      sub: `<kbd>F</kbd> 下车 · <kbd>Shift</kbd> 冲刺 · <kbd>R</kbd> ${isEbike ? '喇叭' : '铃'}`,
    });
  } else if (app.vehicleKind === 'car') {
    stepCar(app.carState, {
      forward: input.forward, steer: input.strafe, run: input.run,
      maxSpeedKmh: vehicleManager.activeVehicle?.maxSpeedKmh,
      invincible: Boolean(app.carInvincible),
    }, vehicleDt, collision, elevation);
    handleImpactFeedback(now, app.carState.impactStrength, app.carState.knockedActors.length ? app.carState.knockedActors : app.carState.hitActors);
    syncDriver(app.carState);
    vehicleManager.syncActive(app.carState);
    speedNow = app.player.actualSpeed;
    vehicleHeading = app.carState.heading;
    updateCarHud();
  } else if (app.resting) {
    // Round 7 (R7-EX3)：保持第三人称真实熟睡画面（闭眼 + 渐大 ZZZ + 鼻涕泡），不自动推进至白天；按 Esc/Space/F 起床
    app.resting.elapsed += dt;
    speedNow = 0;
  } else if (app.player.swimming && app.swimPool) {
    // Round 6 (U-21 / Bugfix)：全身自由泳物理 + 严格内缩水域边界 + 触边前进即顺滑上岸 + 越界强制退游看门狗
    stepSwim(app.player, {
      forward: input.forward,
      strafe: input.strafe,
      run: input.run,
      yaw: controller.yaw,
    }, dt, app.swimPool, pointInPolygon, closestPointOnPolygon);
    speedNow = app.player.actualSpeed;
    const stillInWater = campusLife?.isInsidePool?.(app.player.x, app.player.y, app.swimPool, 0);
    if (app.player.swimAutoExit || !stillInWater) {
      const exit = campusLife?.findSwimExit?.(app.player.x, app.player.y, app.swimPool, 3.5);
      const landPos = exit?.exitPos ?? {
        x: app.player.x,
        y: app.player.y,
        z: elevation.sample(app.player.x, app.player.y, 0),
      };
      clearSwimmingState({ landPos, announce: true });
    }
  } else if (app.seated) {
    // R7-EX4：全场景落座实时计时、网课平板画面、自习笔记平板与音乐平板同步更新
    app.seated.elapsedSec += dt;
    if (input.jumpPressed) {
      standUpFromSeat({ announce: true });
    } else if (app.seated.mode === 'study') {
      hud.updateSeatStatus(`专注自习 · 书写笔记 ${formatMmSs(app.seated.elapsedSec)}（←/→ 切模式）`);
      if (now - lastTabletUpdateAt >= 450) {
        lastTabletUpdateAt = now;
        avatar?.updateDeskTablet?.({ playing: false, mode: 'study', elapsedSec: app.seated.elapsedSec });
      }
    } else if (app.seated.mode === 'course') {
      const courses = dormClassroom?.getCourses?.() ?? [];
      const course = courses[app.seated.courseIdx % Math.max(1, courses.length)];
      const progress = Math.min(1, (app.seated.elapsedSec / 60) * 0.1);
      const pct = Math.min(100, Math.floor(progress * 100));
      hud.updateSeatStatus(`听网课 · ${course?.title ?? '课程'} (${pct}%)（←/→ 切模式）`);
      if (now - lastTabletUpdateAt >= 250) {
        lastTabletUpdateAt = now;
        avatar?.updateDeskTablet?.({
          playing: false,
          mode: 'course',
          courseTitle: course?.title ?? '',
          progress,
          elapsedSec: app.seated.elapsedSec,
        });
      }
    } else if (app.seated.mode === 'music' && now - lastTabletUpdateAt >= 150) {
      lastTabletUpdateAt = now;
      const pb = music?.playback();
      if (pb) avatar?.updateDeskTablet?.({ ...pb, mode: 'music' });
    }
    speedNow = 0;
  } else {
    const activeFloor = app.mode === 'indoor-roam' && app.indoor
      ? app.indoor.floors[app.indoor.currentIndex]
      : null;
    const walkOpts = activeFloor
      ? {
          // v5 纯 3D BVH 自由室内：不设 2D polygon 牢笼，从任意敞开门/二层连廊均可自由进出！
          freeBvhIndoor: true,
          indoorPolygon: activeFloor.walkPolygon ?? app.indoor.site.polygon,
          indoorInset: activeFloor.walkInset ?? 0.35,
          floorZ: activeFloor.z,
          indoorFloorSampler: (x, y, z) => {
            // 收紧 maxStepUp 至 0.48m：允许顺滑走上楼梯/教室阶梯，但绝不抬脚站上 0.85m+ 图书小推车或矮柜
            let sampled = renderer.bvhCollider.sampleWalkableFloor(x, y, z, { maxStepUp: 0.48, maxStepDown: 1.65 });
            // 宿舍/教学楼楼梯中间休息平台衔接兜底（避免 21A/B 休息区临界切换时漏采样掉落！）
            if (!Number.isFinite(sampled) && z > 0.8) {
              sampled = renderer.bvhCollider.sampleWalkableFloor(x, y, z, { maxStepUp: 0.72, maxStepDown: 2.35 });
            }
            if ((activeFloor.level ?? 1) >= 2) return sampled;
            return Number.isFinite(sampled) ? sampled : activeFloor.z;
          },
        }
      : {
          enterableIds: ENTERABLE_ID_SET,
          rooftopFloorSampler: (x, y, z) => (
            (renderer?.bvhCollider?.floorReady || renderer?.bvhCollider?.webReady)
              ? renderer.bvhCollider.sampleWalkableFloor(x, y, z, { maxStepUp: 0.45, maxStepDown: 2.2, includeWebTargets: true })
              : null
          ),
        };
    if ((app.spiderMode && !hasSpiderFlight()) || (!app.spiderMode && spiderWeb?.isActive())) {
      setSpiderMode(false, { silent: true });
    }
    const webRes = spiderWeb?.isActive?.()
      ? spiderWeb.update(dt, app.player, controller.yaw, (x, y, z) =>
          walkOpts.indoorFloorSampler?.(x, y, z) ?? elevation.sample(x, y, z))
      : { active: false, arrived: false, speed: 0, boostFov: 0 };
    if (webRes.active) {
      if (input.flyUp || input.flyDown) {
        spiderWeb.cancel();
      } else {
        speedNow = webRes.speed;
      }
    }
    if (!webRes.active) {
      stepWalk(app.player, {
        forward: input.forward, strafe: input.strafe, run: input.run, yaw: controller.yaw,
        jumpPressed: input.jumpPressed, flyUp: input.flyUp, flyDown: input.flyDown,
      }, dt, collision, elevation, {
        ...walkOpts,
        forbidAutoFlight: isFlightBannedIndoor(app),
        allowJumpIntoWater: !app.player.flying && app.mode === 'roam',
      });
    }
    // Round 6 Bugfix：支持跳跃直接落入明远湖/修远湖/东侧园林水面/游泳馆泳池自动开始游泳
    if (!app.player.flying && !app.player.swimming && !app.vehicleKind && !app.seated && !app.resting) {
      const jumpedInPool = campusLife?.findPoolContaining?.(
        app.player.x,
        app.player.y,
        app.player.z,
        app.mode,
        app.indoor?.site?.id ?? null,
      );
      if (jumpedInPool) {
        enterSwimming(jumpedInPool);
      }
    }
    enforceIndoorFlightBan();
    if (app.player.flightEntered) {
      resetStance();
      keys.delete('KeyC');
      hud?.setFlightHUD?.(true, app.spiderMode);
      hud.toast(
        app.spiderMode
          ? '蜘蛛侠飞行 · F / 右键 飞丝 · Space 上升 · C 下降 · 落地退出'
          : '已进入飞行模式 · Space 上升 · C 下降 · 落地自动退出',
        { tone: 'success', duration: 3000 },
      );
    } else if (app.player.flightExited) {
      doorCooldown = Math.max(doorCooldown, 0.9);
      resetStance();
      exitFlightState({ resetVelocity: false });
      hud.toast('已落地，退出飞行模式', { duration: 1800 });
    }
    handleImpactFeedback(now, app.player.impactStrength, app.player.hitActors);
    if (app.player.jumped) {
      effects.spawnJumpBurst(app.player.x, app.player.y, app.player.z + 0.05, app.player.doubleJumped ? 0x79f5ff : 0xd6f1ff, app.player.doubleJumped);
    }
    speedNow = app.player.actualSpeed;

    // 室内走楼梯跨楼层自动刷新楼层状态与门洞触发区（飞行状态下暂不抢切楼层视角）
    if (!app.player.flying && app.mode === 'indoor-roam' && app.indoor && app.indoor.floors.length > 1) {
      let closestIdx = app.indoor.currentIndex;
      let bestDiff = Math.abs(app.player.z - app.indoor.floors[closestIdx].z);
      for (let i = 0; i < app.indoor.floors.length; i++) {
        const d = Math.abs(app.player.z - app.indoor.floors[i].z);
        if (d < bestDiff - 0.85) {
          bestDiff = d;
          closestIdx = i;
        }
      }
      if (closestIdx !== app.indoor.currentIndex) {
        switchIndoorFloor(closestIdx, { preservePos: true });
      }
    }
  }
  jumpQueued = false;

  // 若走离当前对话 NPC > 5.5m 自动关闭对话卡片
  if (activeDialogNpc) {
    const dd = Math.hypot(app.player.x - activeDialogNpc.x, app.player.y - activeDialogNpc.y);
    if (dd > 5.5) closeNpcDialog();
  }

  // v5 原地无缝进出：显式正门触发 + 全校任意敞开 3D 门/连廊穿入穿出（飞行模式下禁止自动进楼与强制切换第一/第三人称）
  if (app.mode === 'roam' && !app.player.flying && !app.vehicleKind && !anyModalOpen() && !app.seated) {
    const insideShop = activeSunkenShop
      ? findSunkenShop(app.player.x, app.player.y, app.player.z, 0.35)
      : findSunkenShop(app.player.x, app.player.y, app.player.z, 0);
    if (insideShop && !activeSunkenShop) {
      activeSunkenShop = insideShop;
      syncFlightBannedUi();
      enforceIndoorFlightBan();
      controller.setViewMode('first');
      app.viewMode = 'first';
      hud.setFirstPerson('first');
      hud.toast(`已进入「${insideShop.name}」· 已切换第一人称，按 V 切换视角`, { tone: 'success', duration: 2800 });
    } else if (!insideShop && activeSunkenShop) {
      activeSunkenShop = null;
      syncFlightBannedUi();
      controller.setViewMode('third');
      app.viewMode = 'third';
      hud.setFirstPerson('third');
    }
  } else if (activeSunkenShop && (app.mode !== 'roam' || app.vehicleKind || app.player.flying)) {
    // P3-13：从下沉商铺起飞离开或切换模式时清空记录，防他处第一人称落地被强切第三人称
    activeSunkenShop = null;
    syncFlightBannedUi();
  }

  if (doorCooldown <= 0 && !app.vehicleKind && !anyModalOpen() && !app.seated) {
    if (app.mode === 'roam' && !app.player.flying) {
      const enterDoor = indoorManager.checkAutoEnter(app.player, speedNow);
      if (enterDoor) {
        enterBuilding(enterDoor.siteId, null, {
          transition: !enterDoor.seamlessInPlace,
          seamlessInPlace: enterDoor.seamlessInPlace,
          door: enterDoor,
        });
      } else {
        const insideSite = indoorManager.findEnterableSiteContaining(app.player.x, app.player.y, app.player.z);
        if (insideSite) {
          enterBuilding(insideSite.id, null, { seamlessInPlace: true });
        }
      }
    } else if (app.mode === 'indoor-roam' && app.indoor?.site && !app.player.flying) {
      const level = app.indoor.floors[app.indoor.currentIndex].level;
      const nextTower = indoorManager.getDorm23Transfer(app.player, app.indoor.site.id, level);
      if (nextTower) {
        enterBuilding(nextTower, null, { seamlessInPlace: true });
      } else if (indoorManager.checkAutoExit(app.player, app.indoor.site)) {
        exitIndoor({ seamlessInPlace: true, announce: false });
      }
    } else if (app.mode === 'indoor-roam' && app.indoor?.site && app.player.flying) {
      if (indoorManager.distanceOutsideSite(app.player.x, app.player.y, app.indoor.site, app.player.z) > 0.25) {
        exitIndoor({ seamlessInPlace: true, announce: false, preserveView: true });
      }
    }
  }

  const isRidingBike = app.vehicleKind === 'bike';
  const webActive = Boolean(spiderWeb?.isActive?.());
  // 更新飞丝特效（空闲时也推进爆闪环和拖尾粒子消散）
  if (!webActive) spiderWeb?.update?.(dt, null, controller.yaw);

  // 1) 白天 / 日落 / 暮色模式下累计飞行超过 60s，左侧仅提示一次夜景彩蛋
  if (app.player.flying && !flightNightHintShown && app.timeOfDay !== 'night' && !anyModalOpen()) {
    flightDaySeconds += dt;
    if (flightDaySeconds >= 60) {
      flightNightHintShown = true;
      try { localStorage.setItem('CHU-World-flight-night-hint', '1'); } catch { /* ignore */ }
      hud.toast('飞行模式下，夜晚的长大更美丽哦～', { duration: 4800 });
    }
  }

  syncSpiderHUD();
  const showCrosshair = app.spiderMode && hasSpiderFlight() && !anyModalOpen() && !app.photoHidden;
  if (showCrosshair) {
    if (now >= nextWebProbeAt) {
      nextWebProbeAt = now + 60;
      webTargetHit = probeWebTarget();
    }
    hud?.setWebCrosshair?.(true, Boolean(webTargetHit), webTargetHit?.distance ?? null);
  } else {
    webTargetHit = null;
    hud?.setWebCrosshair?.(false, false, null);
  }

  const effBlend = controller.effectiveFirstBlend ?? controller.firstBlend;
  // R6-EX4：乘坐或驾驶小白车时在第三人称下实时显现主角坐于司机位或后排乘坐位（不再隐藏）
  const hideAvatar = app.vehicleKind === 'car' || effBlend > 0.45;
  if (avatar.firstPersonHidden !== hideAvatar) avatar.setFirstPerson(hideAvatar);
  // Round 7/8 Bugfix (#2)：第一人称听歌模式轻柔耳机轮廓与音符层（切模式/切第三人称/起身/拍照/弹窗均自动清零）
  hud?.setFirstPersonMusicOverlay?.(Boolean(app.seated?.mode === 'music' && effBlend > 0.45 && !app.photoHidden && !anyModalOpen()));

  // U-18：第一人称驾驶汽车/小白时隐藏单体不透明车壳防黑屏，并同步轻量前景座舱/车把参照
  const inFirstVehicle = Boolean(app.vehicleKind && effBlend > 0.45);
  if (app.vehicleKind === 'car') {
    vehicleManager.setActiveFirstPersonHidden(inFirstVehicle);
  } else if (app.vehicleKind === 'shuttle') {
    const activeBus = app.drivingShuttle ?? shuttleManager.ridingBus;
    if (activeBus) shuttleManager.setBusFirstPersonHidden(activeBus, inFirstVehicle);
  }

  const groundZ = app.mode === 'indoor-roam' && app.indoor
    ? app.player.z
    : elevation.sample(app.player.x, app.player.y, app.player.z);

  // R6-EX4：小白车司机位/乘客位精准坐标同步，其他状态维持正常主角定位与 1.0 比例
  if (app.vehicleKind === 'shuttle' && !hideAvatar) {
    const activeBus = app.drivingShuttle ?? shuttleManager.ridingBus;
    if (activeBus) {
      const seat = app.drivingShuttle ? SHUTTLE_DRIVER_SEAT : SHUTTLE_PASSENGER_SEATS[0];
      const sp = computeShuttleSeatWorldPose(activeBus, seat);
      if (avatar?.root) avatar.root.scale.setScalar(sp.scale);
      avatar.setTransform(sp.x, sp.y, sp.z, sp.heading, false, 0, activeBus.pitch ?? 0);
      avatar.setShadow(sp.x, sp.y, sp.z, 99);
    }
  } else {
    if (avatar?.root && avatar.root.scale.x !== 1) avatar.root.scale.setScalar(1.0);
    avatar.setTransform(app.player.x, app.player.y, app.player.z, app.player.heading, isRidingBike,
      isRidingBike ? app.bikeState.lean : 0, isRidingBike ? app.bikeState.pitch : 0);
    avatar.setShadow(app.player.x, app.player.y, groundZ, app.player.swimming ? 99 : Math.max(0, app.player.z - groundZ));
  }
  avatar.update(dt, {
    speed: speedNow,
    moving: speedNow > 0.2 && !app.seated && !app.resting && app.vehicleKind !== 'shuttle',
    running: isRidingBike ? app.bikeState.boosting : app.player.run,
    onGround: isRidingBike ? app.bikeState.onGround : app.player.onGround,
    vz: isRidingBike ? app.bikeState.vz : app.player.vz,
    jumpCount: isRidingBike ? app.bikeState.jumpCount : app.player.jumpCount,
    riding: isRidingBike,
    seated: Boolean(app.seated) || app.vehicleKind === 'shuttle',
    swimming: Boolean(app.player.swimming),
    activityPose: app.resting ? 'sleep_bed' : (app.seated ? app.seated.mode : null),
    flying: Boolean(app.player.flying) && !isRidingBike && !app.player.swimming,
    stance: app.player.stance ?? 'stand',
    webSwing: webActive,
    flyDir: (input.flyUp ? 1 : 0) - (input.flyDown ? 1 : 0),
    crankAngle: app.bikeState.crankAngle,
  });

  campusLife?.update?.(dt, app.player);

  // U-21：游泳第一人称眼位锁定于水面上方 +0.42m 防穿水
  const camPlayerPos = app.player.swimming && app.swimPool
    ? { x: app.player.x, y: app.player.y, z: (app.swimPool.waterZ ?? -0.18) - 1.14, heading: app.player.heading }
    : app.player;

  if (driven?.launched && controller.viewMode === 'third' && !anyModalOpen()) controller.stuntTime = 1.1;
  const wasCabin = controller.cabin;
  controller.update(dt, {
    vehiclePitch: driven?.pitch,
    drivingShuttle: Boolean(app.drivingShuttle),
    stuntAirborne: driven?.stuntInvincible && !driven.onGround,
    playerPos: camPlayerPos,
    vehicle: app.vehicleKind,
    vehicleHeading,
    speed: speedNow,
    flying: Boolean(app.player.flying),
    seated: Boolean(app.seated),
    sleeping: Boolean(app.resting),
    sleepFocus: app.resting?.bed?.sleepFocus ?? null,
    stance: app.player.stance ?? 'stand',
    spiderFlight: app.spiderMode && hasSpiderFlight(),
    input,
  });
  cockpitRig?.update?.({
    visible: inFirstVehicle,
    eye: controller._firstEye,
    pitch: Math.max(-0.48, Math.min(0.42, driven?.pitch ?? 0)),
    lean: driven?.lean ?? 0,
    kind: app.vehicleKind,
    x: app.player.x,
    y: app.player.y,
    z: app.player.z,
    heading: vehicleHeading ?? app.player.heading,
    steer: app.vehicleKind === 'bike' ? app.bikeState.steer : app.carState.steer,
    bodyColor: app.vehicleKind === 'car'
      ? (vehicleManager.activeVehicle?.catalogSpec?.bodyColor ?? 0x2b6cb0)
      : 0xeef4fa,
  });
  if (controller.cabin && !wasCabin) hud.toast('第一人称驾驶 · 默认跟随车头，按住鼠标左键拖动环视');
  document.getElementById('vehicle-rescue').hidden = !driven?.vehicleStuck || app.photoHidden || anyModalOpen();
  if (app.viewMode !== controller.viewMode) {
    app.viewMode = controller.viewMode;
    hud.setFirstPerson(app.viewMode);
    if (app.mode === 'indoor-roam') hud.setIndoorViewPresetLabel(controller.indoorViewPreset);
  }
  // 狭窄空间或视野被墙体/柱子遮挡时，主动温和提醒按 V 切换第一人称视角（飞行模式跳过）
  if (
    !app.player.flying
    && controller.viewMode !== 'first'
    && app.vehicleKind !== 'shuttle'
    && !anyModalOpen()
    && !app.photoHidden
    && (controller._smoothSpringDist ?? 99) < 1.48
    && (now - lastOcclusionHintAt > 18000)
  ) {
    lastOcclusionHintAt = now;
    hud.toast('视野受阻或空间较窄，按 V 可切换第一人称视角', { duration: 2600 });
  }

  if (now >= nextInteractAt) {
    nextInteractAt = now + 100;
    currentInteract = computeInteractTarget();
  }
  hud.setInteractPrompt(currentInteract && !activeDialogNpc && !app.photoHidden ? currentInteract : null);
  const vehCandidate = currentInteract
    && (currentInteract.kind === 'bike'
      || currentInteract.kind === 'car'
      || currentInteract.kind === 'hijack-npc'
      || currentInteract.kind === 'hijack-shuttle'
      || currentInteract.kind === 'drive-shuttle')
    ? currentInteract.payload
    : null;
  vehicleManager.update(dt, app.player, vehCandidate);
  dormClassroom?.update?.(dt);
  effects.update(dt);

  const vw = canvas.clientWidth || window.innerWidth;
  const vh = canvas.clientHeight || window.innerHeight;
  const catBubbles = catManager?.update?.(dt, app.player, camera, vw, vh, app.mode === 'roam' && !app.photoHidden) ?? [];
  const bubbles = npcManager.update(
    dt,
    app.player,
    camera,
    vw,
    vh,
    !app.photoHidden && !activeDialogNpc,
  );
  hud.renderNpcBubbles(!app.photoHidden && !activeDialogNpc ? [...bubbles, ...catBubbles] : []);

  if (now >= nextStatusAt) {
    nextStatusAt = now + 220;
    if (app.mode === 'roam') app.currentZone = index.zoneFor(app.player.x, app.player.y);
    hud.updateStatus({
      clockText: clock.format(),
      zone: app.currentZone,
      operating: clock.isShuttleOperating(),
    });
  }

  renderer.present(camera, {
    dt,
    dynamic: true,
    indoor: app.mode === 'indoor-roam',
  });

  if (feedback.pendingCapture) feedback.captureFrame();

  if (!app.photoHidden && app.mode === 'roam' && !fullMap?.isOpen) {
    minimap.setShuttles(shuttleManager.getMapMarkers());
    minimap.update(app.player, controller, initial);
  } else if (fullMap?.isOpen && now >= nextFullMapSyncAt) {
    nextFullMapSyncAt = now + 260;
    fullMap.setShuttles(shuttleManager.getMapMarkers());
    fullMap.setPlayer({ x: app.player.x, y: app.player.y, yaw: controller.yaw, heading: app.player.heading });
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!booted) return;
  try {
    tick(now, false);
  } catch (err) {
    app.tickErrorCount++;
    if (now - lastTickErrLogAt > 2000) {
      lastTickErrLogAt = now;
      console.error('[CHU-World] frame tick error:', err);
    }
    try {
      renderer?.present(camera, { dt: 1 / 60, dynamic: false, indoor: app.mode === 'indoor-roam' });
    } catch { /* ignore */ }
  }
}

function getPublicState() {
  const pos = app.vehicleKind === 'bike' ? app.bikeState : app.vehicleKind === 'car' ? app.carState : app.player;
  const speedKmh = app.vehicleKind === 'shuttle'
    ? (app.drivingShuttle ? app.carState.speedKmh : shuttleManager?.getRidingStatus()?.speedKmh ?? 0)
    : app.vehicleKind === 'bike'
      ? Math.abs(app.bikeState.speed) * 3.6
      : app.vehicleKind === 'car'
        ? Math.abs(app.carState.speed) * 3.6
        : Math.hypot(app.player.vx, app.player.vy) * 3.6;

  return {
    version: APP_VERSION,
    ready: app.ready,
    mode: app.mode,
    viewMode: controller?.viewMode ?? app.viewMode,
    vehicle: app.vehicleKind,
    stuntInvincible: Boolean(drivingState()?.stuntInvincible),
    vehicleStuck: Boolean(drivingState()?.vehicleStuck),
    ridingBike: app.vehicleKind === 'bike',
    isEbike: Boolean(app.vehicleKind === 'bike' && vehicleManager?.activeVehicle?.isEbike),
    canTeleport: canTeleportNow(),
    teleporting: Boolean(app.teleportAnim),
    teleportCount: app.teleportCount,
    position: [pos.x, pos.y, pos.z],
    velocity: [app.player.vx, app.player.vy, app.player.vz],
    yaw: controller?.yaw ?? SPAWN_POINT.yaw,
    pitch: controller?.pitch ?? SPAWN_POINT.pitch,
    zoom: controller?.zoomCurrent ?? SPAWN_POINT.zoom,
    onGround: app.vehicleKind === 'bike' ? app.bikeState.onGround : app.player.onGround,
    jumpCount: app.vehicleKind === 'bike' ? app.bikeState.jumpCount : app.player.jumpCount,
    speedKmh,
    boosting: Boolean(drivingState()?.boosting),
    interactPrompt: currentInteract?.label ?? '',
    activeDialog: activeDialogNpc ? { id: activeDialogNpc.id, name: activeDialogNpc.name, role: activeDialogNpc.role } : null,
    clockMinutes: clock?.minutes ?? SHUTTLE_SCHEDULE.DEFAULT_MINUTES,
    clockText: clock?.format() ?? '09:00',
    shuttleOperating: shuttleManager?.isOperating() ?? false,
    shuttleCount: shuttleManager?.buses.length ?? 0,
    hijackedShuttleCount: shuttleManager?.buses?.filter(b => b.hijacked).length ?? 0,
    drivingShuttle: Boolean(app.drivingShuttle),
    hijacking: Boolean(hijackSystem?.isActive?.()),
    shuttleStopCount: shuttleManager?.stops.length ?? 0,
    shuttlePositions: shuttleManager?.getMapMarkers() ?? [],
    npcCount: npcManager?.npcs.length ?? 0,
    cyclistCount: npcManager?.cyclists.length ?? 0,
    carNpcCount: npcManager?.carDrivers?.length ?? 0,
    catalogStats: getCatalogStats(),
    indoorNpcCount: npcManager?.indoorNpcs.length ?? 0,
    visibleNpcCount: npcManager?.visibleCount ?? 0,
    lodStats: npcManager?.lodStats ?? null,
    npcPortalCount: npcManager?.npcPortals?.length ?? 0,
    activeBubbles: npcManager?.getActiveBubbles().length ?? 0,
    indoorBuilding: app.indoor?.site?.id ?? null,
    indoorFloor: app.indoor ? app.indoor.floors[app.indoor.currentIndex]?.label : null,
    indoorFloorName: app.indoor ? app.indoor.floors[app.indoor.currentIndex]?.name : null,
    seated: Boolean(app.seated),
    seatMode: app.seated?.mode ?? null,
    resting: Boolean(app.resting),
    carInvincible: Boolean(app.carInvincible),
    swimming: Boolean(app.player?.swimming),
    swimPoolName: app.swimPool?.name ?? null,
    flightBanned: isFlightBannedIndoor(app),
    snakeOpen: Boolean(snakeModal?.isOpen),
    shuttlePassengers: app.drivingShuttle?.passengers?.length ?? shuttleManager?.ridingBus?.passengers?.length ?? 0,
    flying: Boolean(app.player?.flying),
    stance: app.player?.stance ?? 'stand',
    capsuleHeight: app.player?.capsuleHeight ?? PHYSICS.STAND_HEIGHT,
    cursorVisible: Boolean(cursorVisible),
    cursorHidden: !cursorVisible,
    pointerLocked: Boolean(pointerLook?.isPointerLocked()),
    lockedLeftBtnDown: Boolean(pointerLook?.leftDown),
    cursorKeyLabel,
    spiderMode: Boolean(app.spiderMode),
    webActive: Boolean(spiderWeb?.isActive?.()),
    elevatorOpen: Boolean(hud?.isElevatorOpen?.()),
    catCount: catManager?.cats?.length ?? 0,
    doorCooldown,
    indoorViewPreset: controller?.indoorViewPreset ?? 'semi-top',
    entranceCount: indoorManager?.entrances.length ?? 0,
    enterableBuildingCount: indoorManager?.siteDoors.size ?? 0,
    extraVehicleCount: campusAdditions?.extraVehicleCount ?? 0,
    timeOfDay: app.timeOfDay,
    weather: app.weather,
    activity: app.activity,
    outfit: app.outfit,
    fullMapOpen: fullMap?.isOpen ?? false,
    lastMapOpenMs: fullMap?.lastOpenMs ?? 0,
    hudHidden: app.photoHidden,
    bvhReady: Boolean(renderer?.bvhCollider?.ready),
    frameCount: app.frameCount,
    tickErrorCount: app.tickErrorCount,
    bootError: app.bootError,
    lastExitAttempt: app.lastExitAttempt,
    renderStats: renderer?.getStats?.() ?? null,
    vehicleStats: vehicleManager?.getStats?.() ?? null,
    inBuilding: Boolean(collision?.containsBuilding(pos.x, pos.y)),
  };
}

function createBootAbortError() {
  const err = new Error('本次启动已被重试或取消');
  err.name = 'AbortError';
  return err;
}

function makeBootTimeoutError(reasonText) {
  const pct = hud?.loadingPercent?.textContent || '';
  const stage = hud?.lastProgressLabel || hud?.loadingLabel?.textContent || '';
  const at = pct && pct !== '!' ? `（超时前进度 ${pct}${stage ? ` · ${stage}` : ''}）` : '';
  const err = new Error(`${reasonText}${at}`);
  err.isTimeout = true;
  err.isBootTimeout = true;
  return err;
}

function clearInlineTimeoutState() {
  if (!bootGuard) return;
  if (typeof bootGuard.inlineRetryCleanup === 'function') {
    try { bootGuard.inlineRetryCleanup(); } catch { /* ignore */ }
    bootGuard.inlineRetryCleanup = null;
  }
  bootGuard.inlineTimedOut = false;
}

async function boot({ epoch = currentBootEpoch, signal = null, watchdog = null } = {}) {
  const ensureEpoch = () => {
    if (signal?.aborted || epoch !== currentBootEpoch) throw createBootAbortError();
  };
  clearInlineTimeoutState();
  canvas = $('campus-canvas');
  if (!hud) {
    hud = new Hud({
      onAction: action => handleAction(action),
      onElevatorClose: handleModalClosed,
      onIndoorExit: () => exitIndoor(),
      onIndoorViewToggle: () => {
        if (!controller) return;
        const next = controller.indoorViewPreset === 'first' ? 'semi-top' : 'first';
        controller.setIndoorViewPreset(next);
        app.viewMode = controller.viewMode;
        hud.setIndoorViewPresetLabel(next);
        hud.setFirstPerson(app.viewMode);
        hud.toast(next === 'first' ? '室内视角：第一人称' : '室内视角：斜俯视（防遮挡）', { duration: 1400 });
      },
      onJump: () => {
        if (!app.ready || anyModalOpen() || app.teleportAnim) return;
        if (!app.player.flying && !app.vehicleKind && !app.seated && app.player.stance !== 'stand') {
          setPlayerStance('stand', { announce: true });
          return;
        }
        jumpQueued = true;
      },
      onFlyUpChange: held => { mobileFlyUpHeld = Boolean(held); },
      onFlyDownChange: held => { mobileFlyDownHeld = Boolean(held); },
      onPhotoExit: () => exitPhotoMode(),
      onToggleCarInvincible: () => toggleCarInvincible(),
    });
  } else {
    hud.resetProgress('正在重试加载校园资产…');
  }
  hud.syncCursorKeyLabels(cursorKeyLabel);
  hud.setProgress(0.02, '正在连接最快节点并读取资产清单');
  const reportProgress = (fraction, label, meta = null) => {
    if (epoch !== currentBootEpoch) return;
    watchdog?.notifyActivity();
    hud.setProgress(fraction, label, meta);
  };
  if (!loader) {
    loader = new AssetLoader(null, reportProgress, { signal });
  }
  loader.signal = signal;
  loader.onProgress = reportProgress;
  loader.onActivity = () => { if (epoch === currentBootEpoch) watchdog?.notifyActivity(); };

  // 先按系统真实时间确定初始天空盒，其余两张非当前时段天空盒在入园后后台静默预加载
  const bootNowDate = new Date();
  const bootRealMinutes = bootNowDate.getHours() * 60 + bootNowDate.getMinutes();
  const initialTimePreset = resolveTimePresetForMinutes(bootRealMinutes);
  const initialSky = ({ day: 'day', sunset: 'sunset', dusk: 'dusk', night: 'dusk' })[initialTimePreset] || 'day';

  core = await loader.loadCore({ initialSky });
  ensureEpoch();
  hud.setProgress(0.51, '构建碰撞网、高程场与真实门洞索引', loader.getTransferInfo());
  await nextFrame();
  ensureEpoch();

  collision = createCollisionWorld(core.meta.data);
  elevation = createElevationField(core.meta.data);
  index = createCampusIndex(core.meta);
  // 启动时自动读取当前系统真实时间，匹配对应时段、光影与校园时钟
  app.timeOfDay = initialTimePreset;
  clock = new CampusClock(bootRealMinutes);
  indoorManager = new IndoorManager(null, index, collision);

  if (renderer) {
    try { renderer.dispose?.(); } catch { /* ignore */ }
    renderer = null;
  }
  renderer = new CampusRenderer(canvas, loader, core);
  const myRenderer = renderer;
  await renderer.init(
    (fraction, label, meta = null) => {
      if (epoch !== currentBootEpoch) return;
      watchdog?.notifyActivity();
      hud.setProgress(0.52 + clamp(fraction, 0, 1) * 0.38, label, meta ?? loader.getTransferInfo());
    },
    {
      signal,
      collision,
      beforeBvhBuild: bvh => {
        indoorManager.registerBvhDoorExemptions(bvh);
        // Round 7 (U-07 / U-28 / U-10)：注入明远折廊圆弧甲板/护栏与树蕙园/天行健 2F 平台楼梯碰撞三角面
        const corr = buildCorridorBvhTriangles();
        bvh.addRawFloorTriangles(corr.floorTriangles);
        bvh.addRawTriangles(corr.wallTriangles);
        const canteen2f = buildCanteen2FBvhTriangles();
        bvh.addRawFloorTriangles(canteen2f.floorTriangles);
        bvh.addRawTriangles(canteen2f.wallTriangles);
        bvh.addRawTriangles(buildLuckinBvhTriangles());
      },
    },
  );
  ensureEpoch();
  if (renderer !== myRenderer) throw createBootAbortError();
  collision.attachBvh(renderer.bvhCollider);
  elevation.attachFloorBvh(renderer.bvhCollider);

  // 批量注册路灯/树干/垃圾桶/路牌/长凳/北门大巴精确障碍与按活动位掩码切换的活动障碍（P1-10）
  for (const ob of renderer.staticPropObstacles ?? []) {
    if (ob.kind === 'obb') collision.setObbObstacle(ob.id, ob.x, ob.y, ob.halfW, ob.halfL, ob.heading, true, ob.layer);
    else collision.setObstacle(ob.id, ob.x, ob.y, ob.radius, true, ob.layer);
  }
  const initActMask = activityPreset(app.activity).mask;
  for (const ob of renderer.activityObstacles ?? []) {
    const enabled = (ob.activityFlag & initActMask) !== 0;
    collision.setObbObstacle(ob.id, ob.x, ob.y, ob.halfW, ob.halfL, ob.heading, enabled, 'activity', ob.activityFlag);
  }

  hud.setProgress(0.90, '构建折廊台阶、明远创客咖啡与增补小蓝单车/电动车');
  await nextFrame();
  ensureEpoch();
  campusAdditions = buildCampusAdditions(renderer, collision, elevation);

  hud.setProgress(0.93, '初始化多元师生、校园猫咪与小白礼让环线');
  await nextFrame();
  ensureEpoch();

  camera = renderer.camera;
  controller = new CameraController(camera, { elevation, bvhCollider: renderer.bvhCollider });
  controller.setSensitivity(app.sensitivity);
  controller.setRoamPose({ yaw: SPAWN_POINT.yaw, pitch: SPAWN_POINT.pitch, zoom: SPAWN_POINT.zoom });

  avatar = new PlayerAvatar(renderer.scene);
  spiderWeb = new SpiderWebSystem(renderer.scene);
  vehicleManager = new VehicleManager(renderer, collision, elevation, {
    onReturnNotice: msg => hud.toast(msg, { duration: 2200 }),
  });
  vehicleManager.registerExtraBikeObstacles();
  shuttleManager = new ShuttleManager(renderer, core.meta.data, collision, elevation, clock, {
    onReturnNotice: msg => hud.toast(msg, { duration: 2200 }),
    onLastTripAlight: (_bus, msg) => {
      if (app.vehicleKind === 'shuttle' && !app.drivingShuttle) {
        exitCurrentVehicle({ announce: false });
        if (msg) hud.toast(msg, { tone: 'warn', duration: 2800 });
      }
    },
  });
  npcManager = new NpcManager(renderer.scene, core.meta.data, collision, elevation, {
    renderer,
    metaItems: core.meta.items,
    indoorManager,
  });
  cockpitRig = new FirstPersonCockpitRig(renderer.scene);
  hijackSystem = new HijackOrchestrator();
  campusLife = new CampusLifeManager(renderer.scene, collision, elevation, {
    trashcanAnchors: renderer.trashcanAnchors,
    flowerAnchors: renderer.flowerAnchors,
  });
  catManager = new CampusCatManager(renderer.scene, collision, elevation);
  dormClassroom = new DormAndClassroomManager(renderer.scene, collision);
  npcManager.setDormClassroom(dormClassroom);
  shuttleManager.setNpcManager(npcManager);
  shuttleManager.setPassengerEventHandler(evt => {
    if (!evt?.bus?.controlledByPlayer) return;
    if (evt.type === 'board') {
      dormClassroom?.playElevatorDing?.();
      hud.toast(`🚌 ${evt.npc?.name || '同学'}在${evt.stopName}上了你的小白车（当前 ${evt.count}/${evt.capacity} 人）`, { tone: 'success', duration: 2400 });
    } else if (evt.type === 'alight') {
      dormClassroom?.playElevatorDing?.();
      hud.toast(`🚌 ${evt.dropped} 位同学在${evt.stopName}安全下车致谢（车上剩余 ${evt.count}/${evt.capacity} 人）`, { duration: 2200 });
    }
  });
  npcManager.setVehicleObstacleProvider(() => vehicleManager.getActiveVehicleObstacles());
  npcManager.setHijackReclaimHandler((victimNpc, vehInfo) => handleNpcReclaimVehicle(victimNpc, vehInfo));
  snakeModal = new SnakeGameModal($('mini-game-modal'), {
    onOpen: () => { clearInputState(); syncCursorUi(); },
    onClose: handleModalClosed,
  });
  collision.setDynamicActorsProvider((x, y, r) => npcManager.getDynamicObstaclesNear(x, y, r, app.mode === 'indoor-roam'));
  shuttleManager.setYieldTargetsProvider(bus => {
    const out = [];
    // P3-17：仅在室外地面且未飞行且高差 < 2.8m 时触发小白礼让，防彩虹桥/高空飞行逼停地面小白
    if (app.mode === 'roam' && app.vehicleKind !== 'shuttle' && !app.player.flying && Math.abs((app.player.z ?? 0) - (bus.z ?? 0.08)) < 2.8) {
      out.push({
        x: app.player.x,
        y: app.player.y,
        z: app.player.z ?? 0,
        flying: Boolean(app.player.flying),
        radius: app.vehicleKind === 'car' ? 1.9 : 0.7,
      });
    }
    const nearNpcs = npcManager.getDynamicObstaclesNear(bus.x, bus.y, 10.5, false);
    for (let i = 0; i < nearNpcs.length; i++) {
      const n = nearNpcs[i];
      out.push({ x: n.x, y: n.y, z: n.z ?? 0, radius: n.radius, onYield: b => npcManager.triggerYieldFromShuttle(n, b) });
    }
    return out;
  });
  npcManager.setShuttleProvider(() => shuttleManager.buses);
  effects = new TeleportEffectManager(renderer.scene);

  hud.setProgress(0.96, '预渲染大地图离屏缓存');
  await nextFrame();
  ensureEpoch();
  baseCache = createMapBaseCache(index.mapModel, 2048);

  minimap = new Minimap($('minimap-canvas'), () => openMap());
  minimap.setModel(index.mapModel);
  minimap.setBaseCache(baseCache);
  minimap.setShuttleLoop(shuttleManager.loop);

  fullMap = new FullMapModal({
    index,
    callbacks: {
      onTeleport: info => teleportTo(info),
      onEnterIndoor: (key, floorOrOpts, opts) => enterBuilding(key, floorOrOpts, { source: 'ui', ...opts }),
      onClose: handleModalClosed,
    },
  });
  fullMap.setBaseCache(baseCache);
  fullMap.setShuttleLoop(shuttleManager.loop);

  music = new AudioDirector(app, dormClassroom.music);
  feedback = new FeedbackModal(canvas, {
    notify: message => hud.toast(message),
    onChange: () => {
      syncMusicPause();
      if (feedback.recording) hideCursorHint();
      if (feedback.isOpen) {
        closeOtherModals(feedback);
        closeNpcDialog();
        if (app.photoHidden) exitPhotoMode();
        clearInputState();
        syncCursorUi();
      } else handleModalClosed();
    },
  });

  settings = new SettingsModal({
    music,
    callbacks: {
      onTime: id => setTimeOfDay(id, { announce: true }),
      onWeather: id => setWeather(id, { announce: true }),
      onClockChange: mins => setClockMinutes(mins),
      onClockSyncReal: () => syncRealClock(),
      onGender: (g, firstId) => setGender(g, firstId),
      onOutfit: id => setOutfit(id, { announce: true }),
      onOpenGuide: () => openWelcomeModal(),
      onActivity: id => setActivity(id, { announce: true }),
      onQuality: id => setQuality(id, { announce: true }),
      onSensitivity: value => setSensitivity(value),
      onNpcLanguage: enabled => { npcManager.roughLanguage = enabled; },
      onTheme: id => setThemeSetting(id, { announce: true }),
      onCopyNotice: msg => hud.toast(msg, { duration: 1800 }),
      onClose: handleModalClosed,
    },
  });

  bindGlobalEvents();

  const spawnSafe = collision.findNearestSafeGround(SPAWN_POINT.x, SPAWN_POINT.y, 1.5) ?? SPAWN_POINT;
  app.player = createPlayerState(spawnSafe.x, spawnSafe.y, elevation.sample(spawnSafe.x, spawnSafe.y, 0), SPAWN_POINT.yaw);
  try {
    const savedGender = localStorage.getItem('CHU-World-gender');
    const savedOutfit = localStorage.getItem('CHU-World-outfit');
    if (savedGender === 'male' || savedGender === 'female') app.gender = savedGender;
    if (savedOutfit && OUTFIT_PRESETS.some(o => o.id === savedOutfit)) app.outfit = savedOutfit;
  } catch { /* ignore */ }
  // 进入游戏默认隐藏鼠标指针，按系统平台自适应显示 Alt / Option 键帽
  cursorVisible = false;
  syncCursorUi();
  renderer.setQuality(app.quality);
  npcManager?.setQuality?.(app.quality);
  vehicleManager?.setQuality?.(app.quality);
  setTimeOfDay(app.timeOfDay, { announce: false, syncClock: false });
  renderer.setWeather(app.weather);
  renderer.setActivity(activityPreset(app.activity).mask);
  collision.setActivityObstaclesEnabled?.(activityPreset(app.activity).mask);
  avatar.setOutfit(app.outfit);
  hud.setFirstPerson('third');
  app.currentZone = index.zoneFor(app.player.x, app.player.y);
  hud.updateStatus({ clockText: clock.format(), zone: app.currentZone, operating: clock.isShuttleOperating() });

  $('welcome-start')?.addEventListener('click', () => closeWelcomeModal({ start: true }));
  $('welcome-modal')?.addEventListener('click', e => {
    if (e.target?.id === 'welcome-modal') closeWelcomeModal({ start: true });
  });

  ensureEpoch();
  booted = true;
  lastTime = performance.now();
  tick(lastTime, true);
  app.ready = true;
  if (bootGuard) bootGuard.gameReady = true;
  watchdog?.stop();
  syncCursorUi();
  let seen = false;
  try { seen = localStorage.getItem('CHU-World-onboarding-done') === '1'; } catch { /* ignore */ }
  if (seen) resumeFreeLook({ request: false });
  hud.setProgress(1, '已到达逸夫图书馆南广场');
  requestAnimationFrame(frame);
  setTimeout(() => {
    hud.finishLoading();
    loader?.preloadDeferredSkies?.();
    if (!seen) openWelcomeModal();
    syncMusicPause();
    // 回访时没有欢迎按钮，首次有效手势同样可以解锁 Web Audio。
    const unlockMusic = event => {
      if (event.key === 'Escape' || !$('welcome-modal').hidden || music.ctx?.state === 'running') return;
      music.unlock();
    };
    for (const event of ['click', 'pointerup', 'touchend', 'keydown']) {
      window.addEventListener(event, unlockMusic, { capture: true, passive: true });
    }
  }, 60);
}

window.__CHUWorld = Object.freeze({
  version: APP_VERSION,
  getState: getPublicState,
  teleportTo: (x, y, label = '测试定位', opts = {}) => teleportTo({ x, y, label, ...opts }),
  setPose: ({ x, y, z = 0, yaw = 0, pitch = -0.14, zoom = 6.2 }) => {
    if (!app.ready) return false;
    app.teleportAnim = null;
    controller.cancelTeleportFlight?.();
    hud.setTeleportVignette(false);
    exitFlightState({ resetVelocity: true }); // P1-04：setPose 同步取消蛛丝与飞行态
    app.player.x = x; app.player.y = y; app.player.z = z;
    app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
    app.player.heading = yaw;
    app.player.onGround = true;
    controller.setRoamPose({ yaw, pitch, zoom });
    return true;
  },
  enterBuilding: (siteId, floorIndex = null, opts = {}) => enterBuilding(siteId, floorIndex, opts),
  exitIndoor: () => exitIndoor(),
  getEntrance: siteId => indoorManager?.getEntranceBySiteId(siteId) ?? null,
  doorsFor: siteId => indoorManager?.getDoorsForSite(siteId) ?? [],
  getFloorList: () => app.indoor?.floors?.map((f, i) => ({ index: i, level: f.level, label: f.label, name: f.name, x: f.x, y: f.y, z: f.z })) ?? [],
  switchFloor: idx => switchIndoorFloor(idx),
  clearDoorCooldown: () => { doorCooldown = 0; },
  setCursorVisible: visible => setCursorVisible(visible, { announce: false }),
  setStance: s => setPlayerStance(s, { announce: false }),
  getBvhStats: () => renderer?.bvhCollider?.getStats?.() ?? null,
  isInGrass: (x, y) => Boolean(collision?.isInGrass?.(x, y, 0.2)),
  getNpcsNear: (x, y, r = 10) => npcManager?.getDynamicObstaclesNear(x, y, r, app.mode === 'indoor-roam') ?? [],
  findNearestBike: (isEbike = false) => {
    let best = null, bd = Infinity;
    for (const b of renderer?.vehicleRegistry?.bikes ?? []) {
      if (b.occupied || Boolean(b.isEbike) !== isEbike) continue;
      const d = Math.hypot(b.x - app.player.x, b.y - app.player.y);
      if (d < bd) { bd = d; best = { id: b.id, name: b.name, x: b.x, y: b.y, z: b.z, heading: b.heading, isEbike: Boolean(b.isEbike), dist: d }; }
    }
    return best;
  },
  sampleFloor: (x, y, z) => renderer?.bvhCollider?.sampleWalkableFloor?.(x, y, z) ?? null,
  sampleGround: (x, y, z = 0) => elevation?.sample?.(x, y, z) ?? 0,
  openElevator: () => openDormElevator(),
  sitAtNearest: () => {
    const st = dormClassroom?.getSeatInteract?.(app.player.x, app.player.y, app.player.z) ?? (dormClassroom?.getSeatSpots?.()?.[0] ? { seat: dormClassroom.getSeatSpots()[0] } : null);
    if (st?.seat) { sitDownAtSeat(st.seat); return true; }
    return false;
  },
  setSeatMode: m => setSeatMode(m),
  standUp: () => standUpFromSeat(),
  petNearestCat: () => {
    const hit = catManager?.cats?.[0];
    return hit ? catManager.pet(hit) : null;
  },
  isFlightBannedIndoor: () => isFlightBannedIndoor(app),
  toggleFlight: () => toggleFlightMode(),
  toggleCarInvincible: force => toggleCarInvincible({ force: force === undefined ? null : Boolean(force), announce: false }),
  openSnakeGame: () => { snakeModal?.open?.(); return Boolean(snakeModal?.isOpen); },
  closeSnakeGame: () => { snakeModal?.close?.(); return !snakeModal?.isOpen; },
  interact: () => handleInteractAction(),
});

function handleBootTimeout(error, epoch, abortCtrl, watchdog) {
  if (epoch !== currentBootEpoch || booted || app.ready) return;
  currentBootEpoch++; // 使旧 boot 后续所有 await 恢复点失效
  watchdog?.stop();
  abortCtrl?.abort(); // 立即掐断全部在途下载请求，不再后台偷跑流量
  clearInlineTimeoutState();
  app.bootError = `加载超时：${error.message}`;
  hud?.showLoadingError(error, {
    isTimeout: true,
    onRetry: () => {
      if (!booted && !app.ready) startBoot();
    },
  });
}

function startBoot() {
  if (booted || app.ready) return;
  currentBootEpoch++;
  const epoch = currentBootEpoch;
  const abortCtrl = new AbortController();
  activeBootAbort?.abort();
  activeBootAbort = abortCtrl;
  bootWatchdog?.stop();

  const isOfflineMode = () => typeof window !== 'undefined' && typeof window.__CHU_EMBEDDED_LOADER__ === 'function';
  const myWatchdog = new BootWatchdog({
    isOffline: isOfflineMode,
    onTimeout: kind => {
      const reason = kind === 'stall'
        ? '网络连接超过 20 秒没有任何数据下载（连接假死或网络中断）'
        : '页面加载超过 120 秒仍未完成（网络带宽不足或跨境线路不稳定）';
      handleBootTimeout(makeBootTimeoutError(reason), epoch, abortCtrl, myWatchdog);
    },
  });
  bootWatchdog = myWatchdog;
  myWatchdog.start();

  app.bootError = null;
  boot({ epoch, signal: abortCtrl.signal, watchdog: myWatchdog }).catch(error => {
    // 已被新 boot 取代、或属于主动取消的请求：静默退出，绝不弹错或覆盖新 boot 状态
    if (epoch !== currentBootEpoch || error?.name === 'AbortError') return;
    myWatchdog.stop();
    abortCtrl.abort();
    if (error?.isBootTimeout) return; // 超时弹窗已由看门狗展示
    app.bootError = String(error?.stack || error?.message || error);
    console.error('[CHU-World] 启动失败', error);
    hud?.showLoadingError(error, {
      onRetry: () => {
        if (!booted) startBoot();
      },
    });
  });
}

if (typeof window !== 'undefined') {
  window.__CHU_BOOT_ALIVE__ = true;
}
if (bootGuard) {
  bootGuard.bootAlive = true;
  // main.js 接管后注销 L0 20s/120s 静态定时器，由 BootWatchdog 统一接管（重试时重新计时，避免误杀）
  bootGuard.disarmHardLimit?.();
  bootGuard.externalHandler = info => {
    if (booted || app.ready) return;
    const msg = info?.detail || (info?.kind === 'hard-limit' ? '加载总时长超限，仍未进入游戏' : '首屏脚本加载超时');
    handleBootTimeout(makeBootTimeoutError(msg), currentBootEpoch, activeBootAbort, bootWatchdog);
  };
}

startBoot();
