import * as THREE from 'three';
import './styles/main.css';
import { AssetLoader } from './world/assetLoader.js';
import { CampusRenderer } from './world/campusRenderer.js';
import { buildCampusAdditions } from './world/campusAdditions.js';
import { DormAndClassroomManager } from './world/dormAndClassroom.js';
import { CampusCatManager } from './entities/campusCatManager.js';
import { createCollisionWorld, pointInPolygon, toPolygon } from './physics/collision.js';
import { createElevationField } from './world/elevation.js';
import { createCampusIndex } from './world/campusIndex.js';
import { IndoorManager } from './world/indoorManager.js';
import {
  createBikeState, createCarState, createPlayerState, stepBike, stepCar, stepWalk,
} from './physics/movement.js';
import { PlayerAvatar } from './entities/stylizedCharacter.js';
import { SpiderWebSystem } from './entities/spiderWebSystem.js';
import { VehicleManager } from './entities/vehicleManager.js';
import { CampusClock, ShuttleManager } from './entities/shuttleManager.js';
import { NpcManager } from './entities/npcManager.js';
import { TeleportEffectManager } from './entities/teleportBeam.js';
import { CameraController } from './camera/cameraController.js';
import { Minimap } from './ui/minimap.js';
import { FullMapModal } from './ui/fullMapModal.js';
import { DirectoryModal } from './ui/directoryModal.js';
import { createMapBaseCache } from './ui/mapDrawing.js';
import { Hud } from './ui/hud.js';
import { SettingsModal } from './ui/settingsModal.js';
import {
  ACTIVITY_PRESETS, ENTERABLE_ID_SET, OUTFIT_PRESETS, QUALITY_PRESETS, SHUTTLE_SCHEDULE, SPAWN_POINT, TIME_PRESETS, WEATHER_PRESETS, resolveTimePresetForMinutes,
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
let minimap = null;
let fullMap = null;
let directory = null;
let settings = null;
let baseCache = null;
let camera = null;
let canvas = null;

let booted = false;
let pointerDrag = null;
let lastTime = 0;
let nextStatusAt = 0;
let nextInteractAt = 0;
let lastBumpSoundAt = 0;
let lastTickErrLogAt = 0;
let lastOcclusionHintAt = 0;
let flightDaySeconds = 0;
let flightNightHintShown = false;
try { flightNightHintShown = localStorage.getItem('CHU-World-flight-night-hint') === '1'; } catch { /* ignore */ }
let spiderBadgeVisible = false;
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
  player: createPlayerState(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z, SPAWN_POINT.yaw),
  bikeState: createBikeState(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z, SPAWN_POINT.yaw),
  carState: createCarState(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z, SPAWN_POINT.yaw),
  indoor: null, // { site, floors, currentIndex, returnPos }
  seated: null, // { seat, mode: 'study'|'music'|'course', elapsedSec, courseIdx }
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
  return Boolean(fullMap?.isOpen || directory?.isOpen || settings?.isOpen || hud?.isElevatorOpen?.() || (welcome && !welcome.hidden));
}

function openWelcomeModal() {
  const modal = $('welcome-modal');
  if (!modal) return;
  closeNpcDialog();
  clearInputState();
  modal.hidden = false;
}

function closeWelcomeModal({ markSeen = true } = {}) {
  const modal = $('welcome-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  if (markSeen) {
    try { localStorage.setItem('CHU-World-onboarding-done', '1'); } catch { /* ignore */ }
  }
  handleModalClosed();
}
function canTeleportNow() {
  return !app.vehicleKind;
}

function syncShiftFromEvent(e) {
  if (!e) return;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
    if (e.type === 'keydown') shiftHeld = true;
    else if (e.type === 'keyup') shiftHeld = false;
  } else if (typeof e.shiftKey === 'boolean') {
    shiftHeld = e.shiftKey;
  }
}

function clearInputState() {
  keys.clear();
  jumpQueued = false;
  doubleTapSprint = false;
  shiftHeld = false;
  lastTap = null;
  if (pointerDrag) {
    try { canvas?.releasePointerCapture(pointerDrag.pointerId); } catch { /* ignore */ }
    pointerDrag = null;
    canvas?.classList.remove('is-dragging');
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
  if (!app.seated) return;
  app.seated = null;
  avatar?.setSeatProps?.({ deskProp: null, hasHeadphones: false });
  dormClassroom?.music?.stop?.();
  hud.setSeatHUD(null);
  if (announce) hud.toast('已起身');
}

function setSeatMode(mode) {
  if (!app.seated) return;
  app.seated.mode = mode;
  app.seated.elapsedSec = 0;
  if (mode === 'music') {
    // 听歌模式：戴上头戴式耳机！
    avatar?.setSeatProps?.({ deskProp: null, hasHeadphones: true });
    dormClassroom?.music?.start?.();
    hud.toast('🎧 已戴上头戴式耳机 · 开启轻柔 Lo-Fi 音乐', { duration: 2000 });
  } else if (mode === 'course') {
    // 听网课模式：桌前打开平板电脑！
    avatar?.setSeatProps?.({ deskProp: 'tablet', hasHeadphones: false });
    dormClassroom?.music?.stop?.();
  } else {
    // 自习模式：桌前翻开书本！
    avatar?.setSeatProps?.({ deskProp: 'openBook', hasHeadphones: false });
    dormClassroom?.music?.stop?.();
  }
  const courses = dormClassroom?.getCourses?.() ?? [];
  const course = courses[app.seated.courseIdx % Math.max(1, courses.length)];
  const status = mode === 'music'
    ? '听歌放松 · 戴上耳机播放 Lo-Fi 钢琴中'
    : mode === 'course'
      ? `听网课 · 平板播放 ${course?.title ?? '课程'} (0%)`
      : '专注自习 · 翻开书本阅读 00:00';
  hud.setSeatHUD({ title: app.seated.seat.label, mode, status }, {
    onMode: m => setSeatMode(m),
    onStand: () => standUpFromSeat({ announce: true }),
  });
}

function sitDownAtSeat(seat) {
  closeNpcDialog();
  app.seated = { seat, mode: 'study', elapsedSec: 0, courseIdx: Math.floor(Math.random() * 4) };
  app.player.x = seat.x;
  app.player.y = seat.y;
  app.player.z = seat.z;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.heading = seat.heading ?? 0;
  controller.yaw = seat.heading ?? 0;
  avatar?.setSeatProps?.({ deskProp: 'openBook', hasHeadphones: false });
  hud.setInteractPrompt(null);
  hud.setSeatHUD({
    title: seat.label,
    mode: 'study',
    status: '专注自习 · 翻开书本阅读 00:00',
  }, {
    onMode: m => setSeatMode(m),
    onStand: () => standUpFromSeat({ announce: true }),
  });
}

function openDormElevator() {
  if (app.mode !== 'indoor-roam' || !app.indoor) return false;
  const sid = app.indoor.site.id;
  if (sid !== 'D21A' && sid !== 'D21B') return false;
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
      const target = app.indoor?.floors?.[idx];
      if (target) hud.toast(`电梯已到达 ${target.label} · ${target.name}`, { tone: 'success' });
    },
  });
  return true;
}

function refreshSpecialInterior(siteId, floor) {
  if (!dormClassroom) return;
  if (siteId === 'D21A' || siteId === 'D21B') {
    dormClassroom.setupDormInterior(siteId, floor);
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
  setTimeout(() => { try { canvas?.focus({ preventScroll: true }); } catch { /* ignore */ } }, 0);
}

function closeOtherModals(keep = null) {
  if (fullMap && fullMap !== keep && fullMap.isOpen) fullMap.close();
  if (directory && directory !== keep && directory.isOpen) directory.close();
  if (settings && settings !== keep && settings.isOpen) settings.close();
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
  fullMap.open({ focusSearch: false });
  if (options.siteId) fullMap.selectSiteById(options.siteId, true);
}

function openSearch(options = {}) {
  if (!app.ready) return;
  closeNpcDialog();
  closeOtherModals(directory);
  if (app.photoHidden) exitPhotoMode();
  clearInputState();
  directory.setCanTeleport(canTeleportNow());
  directory.open(options);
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

function setClockMinutes(mins, { announce = false } = {}) {
  if (!clock) return;
  clock.setMinutes(mins);
  npcManager?.setContext?.({ clockMinutes: clock.minutes });
  const op = clock.isShuttleOperating();
  if (!op && app.vehicleKind === 'shuttle') {
    exitCurrentVehicle({ announce: false });
    hud.toast('已到 21:30 小白收车时间，已安全送你下车', { tone: 'warn' });
  }
  hud.updateStatus({ clockText: clock.format(), operating: op });
  if (announce) hud.toast(`校园时钟：${clock.format()}（${op ? '小白运营中' : '小白已收车'}）`);
}

function syncRealClock() {
  if (!clock) return;
  clock.setSyncRealTime(true);
  const op = clock.isShuttleOperating();
  settings?.setState({ clockMinutes: clock.minutes });
  hud.updateStatus({ clockText: clock.format(), operating: op });
  hud.toast(`已同步现实时间：${clock.format()}（${op ? '小白运营中' : '小白已收车'}）`, { tone: 'success' });
}

function setActivity(id, { announce = false } = {}) {
  const preset = activityPreset(id);
  app.activity = preset.id;
  renderer?.setActivity(preset.mask);
  settings?.setState({ activity: preset.id });
  if (announce) hud.toast(`校园活动：${preset.name}`, { tone: 'success' });
}

function setQuality(id, { announce = false } = {}) {
  const preset = QUALITY_PRESETS.find(p => p.id === id) ?? QUALITY_PRESETS[1];
  app.quality = preset.id;
  renderer?.setQuality(preset.id);
  settings?.setState({ quality: preset.id });
  if (announce) hud.toast(`画质：${preset.name}`, { tone: 'success' });
}

function setSensitivity(value) {
  app.sensitivity = clamp(Number(value) || 1, 0.5, 1.8);
  controller?.setSensitivity(app.sensitivity);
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
  app.photoHidden = hud.togglePhotoMode();
}

function exitPhotoMode() {
  if (!hud) return;
  hud.setPhotoMode(false);
  app.photoHidden = false;
}

function toggleFirstPerson() {
  if (!controller) return;
  const view = controller.toggleFirstPerson();
  if (app.mode === 'indoor-roam') {
    controller.indoorViewPreset = view === 'first' ? 'first' : 'semi-top';
    hud.setIndoorViewPresetLabel(controller.indoorViewPreset);
  }
  app.viewMode = view;
  hud.setFirstPerson(view);
  hud.toast(view === 'first' ? '第一人称视角 · 按 V 切回' : (app.mode === 'indoor-roam' ? '室内斜俯视视角' : '第三人称视角'), { duration: 1500 });
}

function syncTeleportEligibilityToUi() {
  const allowed = canTeleportNow();
  fullMap?.setCanTeleport?.(allowed);
  directory?.setCanTeleport?.(allowed);
}

function startBikeRiding(rec) {
  closeNpcDialog();
  app.vehicleKind = 'bike';
  app.bikeState = createBikeState(rec.x, rec.y, rec.z, rec.heading);
  app.player.x = rec.x; app.player.y = rec.y; app.player.z = rec.z;
  app.player.heading = rec.heading;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.onGround = true; app.player.jumpCount = 0;
  controller.autoCooldown = 0;
  hud.setInteractPrompt(null);
  const label = rec.isEbike ? '校园电动单车' : rec.name;
  hud.updateVehicleHUD({
    speedKmh: 0,
    title: label,
    boosting: false,
    sub: `<kbd>F</kbd> 下车 · <kbd>Shift</kbd> 加速 · <kbd>R</kbd> ${rec.isEbike ? '喇叭' : '铃'}`,
  });
  syncTeleportEligibilityToUi();
}

function startCarDriving(rec) {
  closeNpcDialog();
  app.vehicleKind = 'car';
  app.carState = createCarState(rec.x, rec.y, rec.z, rec.heading);
  app.player.x = rec.x; app.player.y = rec.y; app.player.z = rec.z;
  app.player.heading = rec.heading;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  controller.autoCooldown = 0;
  avatar.setFirstPerson(true);
  hud.setInteractPrompt(null);
  hud.updateVehicleHUD({
    speedKmh: 0,
    title: rec.name,
    boosting: false,
    sub: '<kbd>F</kbd> 下车 · <kbd>Shift</kbd> 加速 · <kbd>R</kbd> 喇叭',
  });
  syncTeleportEligibilityToUi();
}

function startShuttleRiding(bus) {
  closeNpcDialog();
  shuttleManager.board(bus);
  app.vehicleKind = 'shuttle';
  avatar.setFirstPerson(true);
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

function exitCurrentVehicle({ announce = true, immediateReturn = false } = {}) {
  if (!app.vehicleKind) return false;
  if (app.vehicleKind === 'shuttle') {
    const res = shuttleManager.alight();
    if (res) {
      app.player.x = res.exitPos.x;
      app.player.y = res.exitPos.y;
      app.player.z = res.exitPos.z;
      app.player.onGround = true;
      app.player.jumpCount = 0;
    }
    app.vehicleKind = null;
    avatar.setFirstPerson(controller.viewMode === 'first');
    hud.updateVehicleHUD(null);
    syncTeleportEligibilityToUi();
    if (announce) hud.toast('已从小白下车');
    return true;
  }

  const prevKind = app.vehicleKind;
  if (prevKind === 'bike') vehicleManager.syncActive(app.bikeState);
  else if (prevKind === 'car') vehicleManager.syncActive(app.carState);

  const exited = vehicleManager.exitActive({ sound: prevKind === 'bike', immediateReturn });
  app.vehicleKind = null;
  if (exited?.exitPos) {
    app.player.x = exited.exitPos.x;
    app.player.y = exited.exitPos.y;
    app.player.z = exited.exitPos.z;
    app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
    app.player.onGround = true; app.player.jumpCount = 0; app.player.actualSpeed = 0;
  }
  avatar.setFirstPerson(controller.viewMode === 'first' && controller.firstBlend > 0.42);
  hud.updateVehicleHUD(null);
  syncTeleportEligibilityToUi();
  if (announce) {
    hud.toast(prevKind === 'car' ? '已停车熄火 · 远离后自动归位' : '已落锁停放 · 远离或 25 秒后自动归位');
  }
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
  if (!app.ready) return;
  if (app.mode === 'indoor-roam') {
    hud.toast('室内无法召唤单车，请先离开建筑', { tone: 'warn' });
    return;
  }
  if (app.vehicleKind === 'bike') {
    exitCurrentVehicle();
    return;
  }
  if (app.vehicleKind) exitCurrentVehicle({ announce: false });

  const near = vehicleManager.findNearestInteractable(app.player.x, app.player.y, { bikeRange: 3.4, carRange: 0 });
  const rec = near ? vehicleManager.enterCandidate(near) : vehicleManager.summonBikeNear(app.player.x, app.player.y, controller.yaw);
  if (!rec) {
    hud.toast('身边没有找到安全空地召唤 7MA', { tone: 'warn' });
    return;
  }
  startBikeRiding(rec);
  hud.toast(near ? `已骑上附近的${rec.name}` : '已在身边召唤 7MA 共享单车（巡航 30 / 冲刺 48 km/h）', { tone: 'success' });
}

function pickIndoorComfortStyle() {
  // 统一所有建筑物进门默认切换为第一人称（按 V 可随时切换）
  return 'first';
}

function enterBuilding(siteId, floorOrOpts = null, { transition = false, door = null, seamlessInPlace = false } = {}) {
  if (!app.ready) return false;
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
  const eyeArr = Array.isArray(stopOpts?.eye) ? stopOpts.eye : matchedStop?.eye;
  const targetArr = Array.isArray(stopOpts?.target) ? stopOpts.target : matchedStop?.target;
  const walkPoly = toPolygon(f.walkPolygon ?? info.site.polygon);

  let spawnX = seamlessInPlace ? app.player.x : f.x;
  let spawnY = seamlessInPlace ? app.player.y : f.y;
  let spawnZ = seamlessInPlace ? app.player.z : f.z;
  let spawnYaw = seamlessInPlace ? controller.yaw : f.yaw;
  let floorLabelName = f.name;

  const isTeaching = /^(W[MXH]|WT)/.test(siteId);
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
  if (!seamlessInPlace && matchedDoor && !stopOpts && (!isTeaching || siteId === 'WH1') && Number.isFinite(matchedDoor.spawnX) && Number.isFinite(matchedDoor.spawnY)) {
    if (!walkPoly || pointInPolygon(matchedDoor.spawnX, matchedDoor.spawnY, walkPoly)) {
      spawnX = matchedDoor.spawnX;
      spawnY = matchedDoor.spawnY;
      spawnYaw = matchedDoor.inYaw;
    }
  } else if (!seamlessInPlace && Array.isArray(eyeArr) && eyeArr.length >= 2 && Number.isFinite(eyeArr[0]) && Number.isFinite(eyeArr[1])) {
    if (!walkPoly || pointInPolygon(eyeArr[0], eyeArr[1], walkPoly)) {
      spawnX = eyeArr[0];
      spawnY = eyeArr[1];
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

  const wasOutdoor = app.mode !== 'indoor-roam';
  app.indoor = {
    site: info.site,
    floors: info.floors,
    currentIndex: targetIdx,
    returnPos: app.mode === 'indoor-roam' && app.indoor?.site?.id === siteId ? app.indoor.returnPos : returnPos,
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
  }

  if (wasOutdoor) controller.indoorUserLocked = false;
  const comfortStyle = pickIndoorComfortStyle(siteId, f.level);
  controller.setMode('indoor-roam', { comfortStyle });
  if (!seamlessInPlace || (siteId === 'WH1' && matchedDoor)) controller.yaw = spawnYaw;
  app.viewMode = controller.viewMode;
  hud.setFirstPerson(app.viewMode);

  refreshSpecialInterior(siteId, f);
  const rooms = /^(W[MXH]|WT)/.test(siteId) ? (index?.getRoomsForSiteFloor?.(siteId, f?.level ?? 1) ?? []) : [];
  npcManager.setContext({ clockMinutes: clock.minutes });
  npcManager.setIndoorScene(siteId, f, info.site, rooms);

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
  if (wasOutdoor) {
    hud.toast(`已进入 ${info.site.name}${door?.label ? `（${door.label}）` : ''} · 已切换第一人称，按 V 切换视角`, { tone: 'success', duration: 3200 });
  }
  return true;
}

function switchIndoorFloor(floorIdx, { preservePos = false } = {}) {
  if (app.mode !== 'indoor-roam' || !app.indoor) return;
  const idx = clamp(floorIdx, 0, app.indoor.floors.length - 1);
  const f = app.indoor.floors[idx];
  app.indoor.currentIndex = idx;
  if (!preservePos) {
    doorCooldown = 0.7;
    app.player.x = f.x;
    app.player.y = f.y;
    app.player.z = f.z;
    app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
    app.player.heading = f.yaw;
    controller.yaw = f.yaw;
  }
  standUpFromSeat();
  if (!controller.indoorUserLocked) {
    controller.applyIndoorStyle(pickIndoorComfortStyle(app.indoor.site.id, f.level));
    app.viewMode = controller.viewMode;
    hud.setFirstPerson(app.viewMode);
  }
  if (!preservePos) refreshSpecialInterior(app.indoor.site.id, f);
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
  standUpFromSeat();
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
    app.player.flying = false;
    hud?.setFlightHUD?.(false);
  }
  hud.setIndoorHUD(false);
  app.currentZone = index.zoneFor(app.player.x, app.player.y);
  hud.updateStatus({ zone: app.currentZone });
  if (!seamlessInPlace) clearInputState();
  if (announce && !seamlessInPlace) hud.toast(exitDoor?.label ? `已从${exitDoor.label}回到室外` : '已回到室外');
}

function teleportTo({ x, y, label = '安全落点', siteId = null, instant = false } = {}) {
  if (!app.ready || !collision || !elevation) return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;

  // 关键守卫（Bug 10）：骑车/开车/乘小白期间严禁传送
  if (app.vehicleKind) {
    hud.toast('骑行或驾车期间不可传送，请先按 F 下车后再传送', { tone: 'warn', duration: 2800 });
    return false;
  }

  closeNpcDialog();
  if (app.mode === 'indoor-roam') exitIndoor({ announce: false });

  let safe = null;
  let facingYaw = controller.yaw;
  if (siteId) {
    const site = index.byId.get(siteId);
    if (site) {
      safe = collision.findSafeEntranceForSite(site, 1.8);
      if (safe?.facingYaw != null) facingYaw = safe.facingYaw;
    }
  }
  if (!safe) safe = collision.findNearestSafeGround(x, y, 1.8);
  if (!safe) {
    hud.toast('未找到安全落点，请选择道路或广场', { tone: 'warn' });
    return false;
  }

  const targetZ = elevation.sample(safe.x, safe.y, 0);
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
  if (!app.ready) return;
  if (app.vehicleKind) {
    hud.toast('骑行或驾车期间不可传送，请先按 F 下车后再回广场', { tone: 'warn', duration: 2800 });
    return;
  }
  closeOtherModals();
  if (app.mode === 'indoor-roam') exitIndoor({ announce: false });
  if (app.photoHidden) exitPhotoMode();
  clearInputState();
  teleportTo({ x: SPAWN_POINT.x, y: SPAWN_POINT.y, label: SPAWN_POINT.label });
}

function computeInteractTarget() {
  if (app.vehicleKind || anyModalOpen() || app.teleportAnim || app.seated) return null;

  const px = app.player.x;
  const py = app.player.y;
  const pz = app.player.z;
  const candidates = [];

  if (app.mode === 'indoor-roam') {
    const el = dormClassroom?.getElevatorInteract?.(px, py, pz);
    if (el) candidates.push({ score: el.distance - 0.5, target: { kind: 'elevator', label: el.label, payload: el } });
    const dr = dormClassroom?.getDoorInteract?.(px, py, pz);
    if (dr) candidates.push({ score: dr.distance - 0.4, target: { kind: dr.kind, label: dr.label, payload: dr } });
    const st = dormClassroom?.getSeatInteract?.(px, py, pz);
    if (st) candidates.push({ score: st.distance - 0.2, target: { kind: 'seat', label: st.label, payload: st.seat } });
  }

  if (app.mode === 'roam') {
    const cat = catManager?.findNearestPettable?.(px, py, 2.6);
    if (cat) {
      candidates.push({
        score: cat.distance - 0.15,
        target: { kind: 'cat', label: `撸一撸「${cat.cat.name}」`, payload: cat.cat },
      });
    }
    const bus = shuttleManager.findNearestBoardable(px, py, 6.2);
    if (bus) {
      candidates.push({
        score: (bus.distance ?? 5.0) + 1.2,
        target: { kind: 'shuttle', label: `搭乘小白通勤车（下一站：${bus.nextStopName}）`, payload: bus.bus },
      });
    }

    const veh = vehicleManager.findNearestInteractable(px, py, { bikeRange: 3.3, carRange: 4.3 });
    if (veh) {
      candidates.push({
        score: veh.distance ?? Math.hypot((veh.x ?? px) - px, (veh.y ?? py) - py),
        target: {
          kind: veh.kind,
          label: veh.kind === 'car' ? `驾驶 ${veh.name}` : (veh.isEbike ? `骑走 ${veh.name}` : `骑走 ${veh.name}`),
          payload: veh,
        },
      });
    }
  }

  const talk = npcManager.findNearestTalkable(px, py, 3.2);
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
        hud.toast('☕ 点了一杯「渭水桂花拿铁」！祝你在明远湖畔灵感满满～', { tone: 'success', duration: 3200 });
        hud.showNpcDialog({
          ...res,
          text: '好嘞！这是刚萃取的双份桂花拿铁，拉花是彩虹桥图案哦，请慢用～',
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
  if (!app.ready || app.teleportAnim) return;
  // 若正在和 NPC 对话，按 F 直接推进下一轮对话
  if (activeDialogNpc) {
    openOrAdvanceNpcDialog(activeDialogNpc);
    return;
  }
  if (app.vehicleKind) {
    exitCurrentVehicle();
    return;
  }
  const target = computeInteractTarget();
  if (!target) {
    if (app.mode === 'indoor-roam') {
      hud.toast('附近没有可对话的同学 · 直接走到真门口或按 Esc 离开', { tone: 'warn', duration: 2200 });
    } else {
      hud.toast('附近没有可交互目标 · 走近建筑真门口自由进出，按 B 召唤 7MA', { tone: 'warn', duration: 2000 });
    }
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
  } else if (target.kind === 'cat') {
    const res = catManager?.pet?.(target.payload);
    if (res) hud.toast(`🐱 ${res.name}：${res.text}`, { tone: 'success', duration: 2600 });
  } else if (target.kind === 'shuttle') {
    startShuttleRiding(target.payload);
  } else if (target.kind === 'bike') {
    const rec = vehicleManager.enterCandidate(target.payload);
    if (rec) startBikeRiding(rec);
  } else if (target.kind === 'car') {
    const rec = vehicleManager.enterCandidate(target.payload);
    if (rec) startCarDriving(rec);
  } else if (target.kind === 'npc') {
    openOrAdvanceNpcDialog(target.payload);
  }
}

function handleEscape() {
  const welcome = $('welcome-modal');
  if (welcome && !welcome.hidden) { closeWelcomeModal(); return; }
  if (hud?.isElevatorOpen?.()) { hud.hideElevatorModal(); return; }
  if (app.seated) { standUpFromSeat({ announce: true }); return; }
  if (activeDialogNpc) { closeNpcDialog(); return; }
  if (settings?.isOpen) { settings.close(); return; }
  if (directory?.isOpen) { directory.close(); return; }
  if (fullMap?.isOpen) { fullMap.close(); return; }
  if (app.mode === 'indoor-roam') { exitIndoor(); return; }
  if (app.photoHidden) { exitPhotoMode(); return; }
}

function toggleFlightMode() {
  if (!app.ready || anyModalOpen() || app.teleportAnim) return;
  if (app.vehicleKind) {
    hud.toast('骑行或驾车期间不可切换飞行模式，请先按 F 下车', { tone: 'warn', duration: 2400 });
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
    app.player.flying = false;
    spiderWeb?.cancel?.();
    app.player.vz = 0;
    app.player.z = floorZ;
    app.player.onGround = true;
    app.player.jumpCount = 0;
    app.player.takeoffZ = floorZ;
    hud?.setFlightHUD?.(false, app.spiderMode);
    hud?.setWebCrosshair?.(false, false);
    hud.toast('已退出飞行模式', { duration: 1800 });
  } else {
    app.player.flying = true;
    app.player.vz = 0;
    if (app.player.onGround) {
      app.player.z += 0.45;
      app.player.onGround = false;
      app.player.jumpCount = 1;
    }
    hud?.setFlightHUD?.(true, app.spiderMode);
    hud.toast(
      app.spiderMode
        ? '蜘蛛侠飞行 · F / 右键 飞丝 · Space 上升 · C 下降 · 落地退出'
        : '已开启飞行模式 · Space 上升 · C 下降 · 落地退出',
      { tone: 'success', duration: 3000 },
    );
  }
}

function toggleSpiderMode() {
  if (!app.ready || anyModalOpen() || app.teleportAnim) return;
  if (app.vehicleKind) {
    hud.toast('请先按 F 下车后再切换蜘蛛侠模式', { tone: 'warn', duration: 2200 });
    return;
  }
  if (!app.spiderMode && !app.player.flying) {
    hud.toast('请先进入飞行模式再开启蜘蛛侠模式', { tone: 'warn', duration: 2400 });
    return;
  }
  app.spiderMode = !app.spiderMode;
  avatar?.setSpiderMode?.(app.spiderMode);
  spiderWeb?.playSuitToggle?.(app.spiderMode);
  if (!app.spiderMode) {
    spiderWeb?.cancel?.();
    hud?.setWebCrosshair?.(false, false, null);
  }
  hud?.setSpiderHUD?.(true, app.spiderMode);
  hud?.setFlightHUD?.(app.player.flying, app.spiderMode);
  hud.toast(
    app.spiderMode
      ? '已切换蜘蛛侠模式 · 随时按 F 或右键发射蛛丝'
      : '已退出蜘蛛侠模式，恢复原有穿搭',
    { tone: app.spiderMode ? 'success' : 'info', duration: 2800 },
  );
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
  if (!app.spiderMode || !spiderWeb || anyModalOpen() || app.vehicleKind) return false;
  const hit = probeWebTarget();
  if (!hit) {
    hud.toast('请将准星对准建筑、屋顶、校名、树木或车辆再发射蛛丝', { tone: 'warn', duration: 1600 });
    return false;
  }
  const ok = spiderWeb.fire(app.player, hit.point, hit.normal);
  if (ok) {
    if (!app.player.flying) {
      app.player.flying = true;
      app.player.onGround = false;
      hud?.setFlightHUD?.(true, true);
    }
    controller.addBump(0.18);
  }
  return ok;
}

function handleAction(action) {
  switch (action) {
    case 'map': openMap(); break;
    case 'search': openSearch(); break;
    case 'photo': togglePhotoMode(); break;
    case 'settings': openSettings(); break;
    case 'firstperson': toggleFirstPerson(); break;
    case 'flight': toggleFlightMode(); break;
    case 'spider': toggleSpiderMode(); break;
    case 'bike': handleSummonBike(); break;
    case 'home': goHome(); break;
    case 'interact': handleInteractAction(); break;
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
    if (app.ready) handleEscape();
    return;
  }
  if (e.code === 'KeyK' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    if (app.ready && !settings?.isOpen) openSearch();
    return;
  }
  if (!app.ready || isTypingTarget(target)) return;
  if (fullMap?.isOpen && e.code === 'KeyM') { e.preventDefault(); fullMap.close(); return; }
  if (directory?.isOpen && e.code === 'Slash') { e.preventDefault(); directory.close(); return; }
  if (anyModalOpen()) return;
  if (isControlTarget(target) && (e.code === 'Space' || e.code === 'Enter')) return;
  if ((e.ctrlKey || e.metaKey || e.altKey) && e.code !== 'KeyK') return;

  // IME 免疫：画布聚焦无弹窗时忽略 e.isComposing / Process，按物理键码稳定响应移动与 Shift
  switch (e.code) {
    case 'KeyW': case 'KeyA': case 'KeyS': case 'KeyD':
      if (!e.repeat) handleDoubleTap(e.code);
      keys.add(e.code);
      e.preventDefault();
      break;
    case 'ShiftLeft': case 'ShiftRight':
      keys.add(e.code);
      shiftHeld = true;
      break;
    case 'Space':
      if (e.repeat) break;
      keys.add('Space');
      jumpQueued = true;
      e.preventDefault();
      break;
    case 'KeyC':
      keys.add('KeyC');
      break;
    case 'KeyQ': case 'KeyE':
    case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown':
      keys.add(e.code);
      e.preventDefault();
      break;
    case 'KeyV':
      if (!e.repeat) toggleFirstPerson();
      break;
    case 'KeyG':
      if (!e.repeat) toggleFlightMode();
      break;
    case 'KeyF':
      if (!e.repeat) {
        if (app.spiderMode && (app.player.flying || !currentInteract)) fireSpiderWeb();
        else handleInteractAction();
      }
      break;
    case 'KeyB':
      if (!e.repeat) handleSummonBike();
      break;
    case 'KeyR':
      if (!e.repeat) {
        if (app.vehicleKind === 'bike') {
          if (vehicleManager.activeVehicle?.isEbike) vehicleManager.playEbikeHorn();
          else vehicleManager.playBell();
        } else if (app.vehicleKind === 'car') {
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
  const run = shiftHeld || keys.has('ShiftLeft') || keys.has('ShiftRight') || doubleTapSprint;
  const turn = ((keys.has('KeyE') || keys.has('ArrowRight')) ? 1 : 0) - ((keys.has('KeyQ') || keys.has('ArrowLeft')) ? 1 : 0);
  const lookY = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  return {
    forward, strafe, run, turn, lookY,
    jumpPressed: jumpQueued,
    flyUp: keys.has('Space'),
    flyDown: keys.has('KeyC'),
  };
}

function bindCanvasEvents() {
  canvas.addEventListener('pointerdown', e => {
    syncShiftFromEvent(e);
    if (e.button === 2 && app.ready && !anyModalOpen() && app.spiderMode && !app.vehicleKind) {
      e.preventDefault();
      fireSpiderWeb();
      return;
    }
    if (e.button !== 0 || !app.ready || anyModalOpen()) return;
    e.preventDefault();
    try { canvas.focus({ preventScroll: true }); } catch { /* ignore */ }
    pointerDrag = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    controller.beginDrag();
    canvas.classList.add('is-dragging');
  });

  canvas.addEventListener('pointermove', e => {
    syncShiftFromEvent(e);
    if (!pointerDrag || pointerDrag.pointerId !== e.pointerId) return;
    const dx = e.clientX - pointerDrag.lastX;
    const dy = e.clientY - pointerDrag.lastY;
    pointerDrag.lastX = e.clientX;
    pointerDrag.lastY = e.clientY;
    if (Math.hypot(e.clientX - pointerDrag.startX, e.clientY - pointerDrag.startY) >= 4) pointerDrag.moved = true;
    if (pointerDrag.moved) controller.rotateBy(dx, dy);
  });

  const endDrag = e => {
    if (!pointerDrag || pointerDrag.pointerId !== e.pointerId) return;
    pointerDrag = null;
    canvas.classList.remove('is-dragging');
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    controller.endDrag();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', e => {
    if (!app.ready || anyModalOpen()) return;
    e.preventDefault();
    controller.handleWheel(e.deltaY);
  }, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
}

function bindGlobalEvents() {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => clearInputState());
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearInputState(); });
  window.addEventListener('pageshow', () => clearInputState());
  bindCanvasEvents();
}

function handleImpactFeedback(now, strength, hitActors) {
  if (strength > 0.22) {
    controller?.addBump?.(strength);
    if (now - lastBumpSoundAt > 240) {
      lastBumpSoundAt = now;
      vehicleManager?.playBumpSound?.(strength);
    }
  }
  if (hitActors?.length) {
    for (const h of hitActors) {
      if (h?.actor) npcManager?.onPlayerBump?.(h.actor);
    }
  }
}

function tick(now, initial = false) {
  if (!booted) return;
  const dt = initial ? 1 / 60 : Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000 || 1 / 60));
  lastTime = now;
  app.frameCount++;

  if (doorCooldown > 0) doorCooldown = Math.max(0, doorCooldown - dt);
  clock.step(dt);
  shuttleManager.update(dt);
  if (!clock.isShuttleOperating() && app.vehicleKind === 'shuttle') {
    exitCurrentVehicle({ announce: false });
    hud.toast('21:30 小白已收车', { tone: 'warn' });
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
        vx: 0, vy: 0, vz: 0, heading: tp.targetYaw, onGround: true, jumpCount: 0, actualSpeed: 0,
      });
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

  if (app.vehicleKind === 'shuttle') {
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
  } else if (app.vehicleKind === 'bike') {
    const isEbike = Boolean(vehicleManager.activeVehicle?.isEbike);
    stepBike(app.bikeState, {
      forward: input.forward, steer: input.strafe, run: input.run, jumpPressed: input.jumpPressed, isEbike,
    }, dt, collision, elevation);
    if (app.bikeState.jumped) effects.spawnJumpBurst(app.bikeState.x, app.bikeState.y, app.bikeState.z + 0.1, 0x83f4ff, false);
    handleImpactFeedback(now, app.bikeState.impactStrength, app.bikeState.hitActors);
    app.player.x = app.bikeState.x; app.player.y = app.bikeState.y; app.player.z = app.bikeState.z;
    app.player.heading = app.bikeState.heading;
    app.player.vx = Math.sin(app.bikeState.heading) * app.bikeState.speed;
    app.player.vy = Math.cos(app.bikeState.heading) * app.bikeState.speed;
    app.player.vz = app.bikeState.vz;
    app.player.onGround = app.bikeState.onGround;
    app.player.jumpCount = app.bikeState.jumpCount;
    app.player.actualSpeed = Math.abs(app.bikeState.speed);
    vehicleManager.syncActive(app.bikeState);
    speedNow = app.player.actualSpeed;
    vehicleHeading = app.bikeState.heading;
    hud.updateVehicleHUD({
      speedKmh: app.bikeState.speedKmh,
      title: vehicleManager.activeVehicle?.name ?? (isEbike ? '校园电动单车' : '7MA 共享单车'),
      boosting: app.bikeState.boosting,
      sub: `<kbd>F</kbd> 下车 · <kbd>Shift</kbd> 冲刺 · <kbd>R</kbd> ${isEbike ? '喇叭' : '铃'}`,
    });
  } else if (app.vehicleKind === 'car') {
    stepCar(app.carState, { forward: input.forward, steer: input.strafe, run: input.run }, dt, collision, elevation);
    handleImpactFeedback(now, app.carState.impactStrength, app.carState.hitActors);
    app.player.x = app.carState.x; app.player.y = app.carState.y; app.player.z = app.carState.z;
    app.player.heading = app.carState.heading;
    app.player.vx = Math.sin(app.carState.heading) * app.carState.speed;
    app.player.vy = Math.cos(app.carState.heading) * app.carState.speed;
    app.player.vz = 0;
    app.player.onGround = true;
    app.player.actualSpeed = Math.abs(app.carState.speed);
    vehicleManager.syncActive(app.carState);
    speedNow = app.player.actualSpeed;
    vehicleHeading = app.carState.heading;
    hud.updateVehicleHUD({
      speedKmh: app.carState.speedKmh,
      title: vehicleManager.activeVehicle?.name ?? '校园汽车',
      boosting: app.carState.boosting,
      sub: '<kbd>F</kbd> 下车 · <kbd>Shift</kbd> 加速 · <kbd>R</kbd> 喇叭',
    });
  } else if (app.seated) {
    // 落座学习/听歌/听网课状态：更新计时与网课进度，按 Space 起身
    app.seated.elapsedSec += dt;
    if (input.jumpPressed) {
      standUpFromSeat({ announce: true });
    } else if (app.seated.mode === 'study') {
      hud.updateSeatStatus(`专注自习 · ${formatMmSs(app.seated.elapsedSec)}`);
    } else if (app.seated.mode === 'course') {
      const courses = dormClassroom?.getCourses?.() ?? [];
      const course = courses[app.seated.courseIdx % Math.max(1, courses.length)];
      const pct = Math.min(100, Math.floor((app.seated.elapsedSec / 60) * 10));
      hud.updateSeatStatus(`听网课 · ${course?.title ?? '课程'} (${pct}%)`);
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
          rooftopFloorSampler: (x, y, z) => (
            (renderer?.bvhCollider?.floorReady || renderer?.bvhCollider?.webReady)
              ? renderer.bvhCollider.sampleWalkableFloor(x, y, z, { maxStepUp: 0.45, maxStepDown: 2.2, includeWebTargets: true })
              : null
          ),
        };
    const webRes = spiderWeb?.isActive?.()
      ? spiderWeb.update(dt, app.player, controller.yaw)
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
      }, dt, collision, elevation, walkOpts);
    }
    if (app.player.flightEntered) {
      hud?.setFlightHUD?.(true, app.spiderMode);
      hud.toast(
        app.spiderMode
          ? '蜘蛛侠飞行 · F / 右键 飞丝 · Space 上升 · C 下降 · 落地退出'
          : '已进入飞行模式 · Space 上升 · C 下降 · 落地自动退出',
        { tone: 'success', duration: 3000 },
      );
    } else if (app.player.flightExited) {
      spiderWeb?.cancel?.();
      hud?.setFlightHUD?.(false, app.spiderMode);
      hud?.setWebCrosshair?.(false, false);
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
      controller.setViewMode('first');
      app.viewMode = 'first';
      hud.setFirstPerson('first');
      hud.toast(`已进入「${insideShop.name}」· 已切换第一人称，按 V 切换视角`, { tone: 'success', duration: 2800 });
    } else if (!insideShop && activeSunkenShop) {
      activeSunkenShop = null;
      controller.setViewMode('third');
      app.viewMode = 'third';
      hud.setFirstPerson('third');
    }
  } else if (activeSunkenShop && (app.mode !== 'roam' || app.vehicleKind)) {
    activeSunkenShop = null;
  }

  if (doorCooldown <= 0 && !app.vehicleKind && !anyModalOpen() && !app.seated) {
    if (app.mode === 'roam' && !app.player.flying) {
      const enterDoor = indoorManager.checkAutoEnter(app.player, speedNow);
      if (enterDoor) {
        enterBuilding(enterDoor.siteId, null, { transition: true, door: enterDoor });
      } else {
        const insideSite = indoorManager.findEnterableSiteContaining(app.player.x, app.player.y, app.player.z);
        if (insideSite) {
          enterBuilding(insideSite.id, null, { seamlessInPlace: true });
        }
      }
    } else if (app.mode === 'indoor-roam' && app.indoor?.site && !app.player.flying) {
      if (indoorManager.distanceOutsideSite(app.player.x, app.player.y, app.indoor.site) > 1.25) {
        exitIndoor({ seamlessInPlace: true, announce: false });
      }
    } else if (app.mode === 'indoor-roam' && app.indoor?.site && app.player.flying) {
      if (indoorManager.distanceOutsideSite(app.player.x, app.player.y, app.indoor.site) > 0.25) {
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

  // 2) 屋顶自动解锁左上角「蜘蛛侠」模式按钮；已开启时保持显现以便随时退出
  const onRoofNow = app.mode === 'roam' && app.player.z >= 3.8 && !app.vehicleKind;
  const shouldShowSpider = Boolean(app.spiderMode || onRoofNow || (spiderBadgeVisible && app.player.flying));
  if (shouldShowSpider !== spiderBadgeVisible) {
    spiderBadgeVisible = shouldShowSpider;
    hud?.setSpiderHUD?.(spiderBadgeVisible, app.spiderMode);
  }

  // 3) 蜘蛛侠模式下随时显示准星并实时探测目标（无需飞行也可直接瞄准射丝起飞！）
  const showCrosshair = Boolean(app.spiderMode && !anyModalOpen() && !app.photoHidden && !app.vehicleKind);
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
  const hideAvatar = app.vehicleKind === 'car' || app.vehicleKind === 'shuttle' || effBlend > 0.45;
  if (avatar.firstPersonHidden !== hideAvatar) avatar.setFirstPerson(hideAvatar);

  const groundZ = app.mode === 'indoor-roam' && app.indoor
    ? app.player.z
    : elevation.sample(app.player.x, app.player.y, app.player.z);
  avatar.setTransform(app.player.x, app.player.y, app.player.z, app.player.heading, isRidingBike, isRidingBike ? app.bikeState.lean : 0);
  avatar.setShadow(app.player.x, app.player.y, groundZ, Math.max(0, app.player.z - groundZ));
  avatar.update(dt, {
    speed: speedNow,
    moving: speedNow > 0.2 && !app.seated,
    running: isRidingBike ? app.bikeState.boosting : app.player.run,
    onGround: isRidingBike ? app.bikeState.onGround : app.player.onGround,
    vz: isRidingBike ? app.bikeState.vz : app.player.vz,
    jumpCount: isRidingBike ? app.bikeState.jumpCount : app.player.jumpCount,
    riding: isRidingBike,
    seated: Boolean(app.seated),
    flying: Boolean(app.player.flying) && !isRidingBike,
    webSwing: webActive,
    flyDir: (input.flyUp ? 1 : 0) - (input.flyDown ? 1 : 0),
    crankAngle: app.bikeState.crankAngle,
  });

  controller.update(dt, {
    playerPos: app.player,
    vehicle: app.vehicleKind,
    vehicleHeading,
    speed: speedNow,
    flying: Boolean(app.player.flying),
    spiderFlight: Boolean(app.spiderMode && !app.vehicleKind),
    input,
  });
  if (app.viewMode !== controller.viewMode) {
    app.viewMode = controller.viewMode;
    hud.setFirstPerson(app.viewMode);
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
  const vehCandidate = currentInteract && (currentInteract.kind === 'bike' || currentInteract.kind === 'car') ? currentInteract.payload : null;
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

  if (!app.photoHidden && app.mode === 'roam' && !fullMap?.isOpen) {
    minimap.setShuttles(shuttleManager.getMapMarkers());
    minimap.update(app.player, controller, initial);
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
    ? (shuttleManager?.getRidingStatus()?.speedKmh ?? 0)
    : app.vehicleKind === 'bike'
      ? Math.abs(app.bikeState.speed) * 3.6
      : app.vehicleKind === 'car'
        ? Math.abs(app.carState.speed) * 3.6
        : Math.hypot(app.player.vx, app.player.vy) * 3.6;

  return {
    ready: app.ready,
    mode: app.mode,
    viewMode: controller?.viewMode ?? app.viewMode,
    vehicle: app.vehicleKind,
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
    boosting: Boolean(app.vehicleKind === 'bike' ? app.bikeState.boosting : app.vehicleKind === 'car' ? app.carState.boosting : false),
    interactPrompt: currentInteract?.label ?? '',
    activeDialog: activeDialogNpc ? { id: activeDialogNpc.id, name: activeDialogNpc.name, role: activeDialogNpc.role } : null,
    clockMinutes: clock?.minutes ?? SHUTTLE_SCHEDULE.DEFAULT_MINUTES,
    clockText: clock?.format() ?? '09:00',
    shuttleOperating: shuttleManager?.isOperating() ?? false,
    shuttleCount: shuttleManager?.buses.length ?? 0,
    shuttleStopCount: shuttleManager?.stops.length ?? 0,
    shuttlePositions: shuttleManager?.getMapMarkers() ?? [],
    npcCount: npcManager?.npcs.length ?? 0,
    cyclistCount: npcManager?.cyclists.length ?? 0,
    indoorNpcCount: npcManager?.indoorNpcs.length ?? 0,
    visibleNpcCount: npcManager?.visibleCount ?? 0,
    activeBubbles: npcManager?.getActiveBubbles().length ?? 0,
    indoorBuilding: app.indoor?.site?.id ?? null,
    indoorFloor: app.indoor ? app.indoor.floors[app.indoor.currentIndex]?.label : null,
    indoorFloorName: app.indoor ? app.indoor.floors[app.indoor.currentIndex]?.name : null,
    seated: Boolean(app.seated),
    seatMode: app.seated?.mode ?? null,
    flying: Boolean(app.player?.flying),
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
    renderStats: renderer?.getStats?.() ?? null,
    vehicleStats: vehicleManager?.getStats?.() ?? null,
    inBuilding: Boolean(collision?.containsBuilding(pos.x, pos.y)),
  };
}

async function boot() {
  canvas = $('campus-canvas');
  hud = new Hud({
    onAction: action => handleAction(action),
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
    onJump: () => { if (app.ready && !anyModalOpen() && !app.teleportAnim) jumpQueued = true; },
    onPhotoExit: () => exitPhotoMode(),
  });
  hud.setProgress(0.02, '读取 CHU-World 资产清单');
  loader = new AssetLoader(null, (fraction, label) => hud.setProgress(fraction, label));

  core = await loader.loadCore();
  hud.setProgress(0.18, '构建碰撞网、高程场与 17 栋真实门洞索引');
  await nextFrame();

  collision = createCollisionWorld(core.meta.data);
  elevation = createElevationField(core.meta.data);
  index = createCampusIndex(core.meta);
  // 启动时自动读取当前系统真实时间，匹配对应时段、光影与校园时钟
  const nowDate = new Date();
  const realMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  app.timeOfDay = resolveTimePresetForMinutes(realMinutes);
  clock = new CampusClock(realMinutes);
  indoorManager = new IndoorManager(null, index, collision);

  renderer = new CampusRenderer(canvas, loader, core);
  await renderer.init(
    (fraction, label) => hud.setProgress(0.2 + fraction * 0.65, label),
    { beforeBvhBuild: bvh => indoorManager.registerBvhDoorExemptions(bvh) },
  );
  collision.attachBvh(renderer.bvhCollider);
  elevation.attachFloorBvh(renderer.bvhCollider);

  // 批量注册路灯/树干/垃圾桶/路牌/长凳/北门大巴精确障碍
  for (const ob of renderer.staticPropObstacles ?? []) {
    if (ob.kind === 'obb') collision.setObbObstacle(ob.id, ob.x, ob.y, ob.halfW, ob.halfL, ob.heading, true, ob.layer);
    else collision.setObstacle(ob.id, ob.x, ob.y, ob.radius, true, ob.layer);
  }

  hud.setProgress(0.88, '构建折廊台阶、明远创客咖啡与增补小蓝单车/电动车');
  await nextFrame();
  campusAdditions = buildCampusAdditions(renderer, collision, elevation);

  hud.setProgress(0.92, '初始化 230+ 多元师生、28 只校园猫咪与小白礼让环线');
  await nextFrame();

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
  shuttleManager = new ShuttleManager(renderer, core.meta.data, collision, elevation, clock);
  npcManager = new NpcManager(renderer.scene, core.meta.data, collision, elevation, { renderer });
  catManager = new CampusCatManager(renderer.scene, collision, elevation);
  dormClassroom = new DormAndClassroomManager(renderer.scene, collision);
  collision.setDynamicActorsProvider((x, y, r) => npcManager.getDynamicObstaclesNear(x, y, r, app.mode === 'indoor-roam'));
  shuttleManager.setYieldTargetsProvider(bus => {
    const out = [];
    if (app.mode === 'roam' && app.vehicleKind !== 'shuttle') {
      out.push({ x: app.player.x, y: app.player.y, radius: app.vehicleKind === 'car' ? 1.9 : 0.7 });
    }
    const nearNpcs = npcManager.getDynamicObstaclesNear(bus.x, bus.y, 10.5, false);
    for (let i = 0; i < nearNpcs.length; i++) {
      const n = nearNpcs[i];
      out.push({ x: n.x, y: n.y, radius: n.radius, onYield: b => npcManager.triggerYieldFromShuttle(n, b) });
    }
    return out;
  });
  npcManager.setShuttleProvider(() => shuttleManager.buses);
  effects = new TeleportEffectManager(renderer.scene);

  hud.setProgress(0.96, '预渲染大地图离屏缓存');
  await nextFrame();
  baseCache = createMapBaseCache(index.mapModel, 2048);

  minimap = new Minimap($('minimap-canvas'), () => openMap());
  minimap.setModel(index.mapModel);
  minimap.setBaseCache(baseCache);
  minimap.setShuttleLoop(shuttleManager.loop);

  fullMap = new FullMapModal({
    index,
    callbacks: {
      onTeleport: info => teleportTo(info),
      onEnterIndoor: key => enterBuilding(key),
      onClose: handleModalClosed,
    },
  });
  fullMap.setBaseCache(baseCache);
  fullMap.setShuttleLoop(shuttleManager.loop);

  directory = new DirectoryModal({
    index,
    callbacks: {
      onTeleport: info => teleportTo(info),
      onEnterIndoor: (key, opts) => enterBuilding(key, opts),
      onOpenMap: siteId => openMap({ siteId }),
      onClose: handleModalClosed,
    },
  });

  settings = new SettingsModal({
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
      onTheme: id => setThemeSetting(id, { announce: true }),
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
  renderer.setQuality(app.quality);
  setTimeOfDay(app.timeOfDay, { announce: false, syncClock: false });
  renderer.setWeather(app.weather);
  renderer.setActivity(activityPreset(app.activity).mask);
  avatar.setOutfit(app.outfit);
  hud.setFirstPerson('third');
  app.currentZone = index.zoneFor(app.player.x, app.player.y);
  hud.updateStatus({ clockText: clock.format(), zone: app.currentZone, operating: clock.isShuttleOperating() });

  $('welcome-start')?.addEventListener('click', () => closeWelcomeModal());
  $('welcome-modal')?.addEventListener('click', e => { if (e.target?.id === 'welcome-modal') closeWelcomeModal(); });

  booted = true;
  lastTime = performance.now();
  tick(lastTime, true);
  app.ready = true;
  hud.setProgress(1, '已到达逸夫图书馆南广场');
  requestAnimationFrame(frame);
  setTimeout(() => {
    hud.finishLoading();
    let seen = false;
    try { seen = localStorage.getItem('CHU-World-onboarding-done') === '1'; } catch { /* ignore */ }
    if (!seen) openWelcomeModal();
  }, 60);
}

window.__CHUWorld = Object.freeze({
  version: '0.4.0',
  getState: getPublicState,
  teleportTo: (x, y, label = '测试定位', opts = {}) => teleportTo({ x, y, label, ...opts }),
  setPose: ({ x, y, z = 0, yaw = 0, pitch = -0.14, zoom = 6.2 }) => {
    if (!app.ready) return false;
    app.teleportAnim = null;
    controller.cancelTeleportFlight?.();
    hud.setTeleportVignette(false);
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
});

boot().catch(error => {
  app.bootError = String(error?.stack || error?.message || error);
  console.error('[CHU-World] 启动失败', error);
  hud?.showLoadingError(error);
});
