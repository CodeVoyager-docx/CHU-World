import './styles/main.css';
import { AssetLoader } from './world/assetLoader.js';
import { CampusRenderer } from './world/campusRenderer.js';
import { createCollisionWorld } from './physics/collision.js';
import { createElevationField } from './world/elevation.js';
import { createCampusIndex } from './world/campusIndex.js';
import { IndoorManager } from './world/indoorManager.js';
import {
  createBikeState, createCarState, createPlayerState, stepBike, stepCar, stepWalk,
} from './physics/movement.js';
import { PlayerAvatar } from './entities/stylizedCharacter.js';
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
import { pointInPolygon, toPolygon } from './physics/collision.js';
import {
  ACTIVITY_PRESETS, ENTERABLE_ID_SET, OUTFIT_PRESETS, QUALITY_PRESETS, SHUTTLE_SCHEDULE, SPAWN_POINT, TIME_PRESETS, WEATHER_PRESETS,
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
let controller = null;
let avatar = null;
let vehicleManager = null;
let clock = null;
let shuttleManager = null;
let npcManager = null;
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
let lastTickErrLogAt = 0;
let jumpQueued = false;
let doubleTapSprint = false;
let lastTap = null;
let currentInteract = null;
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
  timeOfDay: 'day',
  weather: 'clear',
  activity: 'daily',
  quality: 'normal',
  sensitivity: 1,
  themeSetting: 'auto',
  resolvedTheme: 'light',
  outfit: 'changda-blue',
  photoHidden: false,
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
  return Boolean(fullMap?.isOpen || directory?.isOpen || settings?.isOpen);
}

function clearInputState() {
  keys.clear();
  jumpQueued = false;
  doubleTapSprint = false;
  lastTap = null;
  if (pointerDrag) {
    try { canvas?.releasePointerCapture(pointerDrag.pointerId); } catch { /* ignore */ }
    pointerDrag = null;
    canvas?.classList.remove('is-dragging');
  }
  controller?.endDrag?.();
  hud?.resetControls?.();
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
  closeOtherModals(fullMap);
  if (app.photoHidden) exitPhotoMode();
  clearInputState();
  fullMap.setShuttles(shuttleManager?.getMapMarkers() ?? []);
  fullMap.open({ focusSearch: false });
  if (options.siteId) fullMap.selectSiteById(options.siteId, true);
}

function openSearch(options = {}) {
  if (!app.ready) return;
  closeOtherModals(directory);
  if (app.photoHidden) exitPhotoMode();
  clearInputState();
  directory.open(options);
}

function openSettings() {
  if (!app.ready) return;
  closeOtherModals(settings);
  if (app.photoHidden) exitPhotoMode();
  clearInputState();
  settings.open({
    time: app.timeOfDay,
    weather: app.weather,
    clockMinutes: clock?.minutes ?? SHUTTLE_SCHEDULE.DEFAULT_MINUTES,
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
  if (syncClock && clock && Number.isFinite(preset.clockMinutes)) {
    clock.setMinutes(preset.clockMinutes);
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
  settings?.setState({ weather: preset.id });
  if (announce) hud.toast(`天气：${preset.name}`, { tone: 'success' });
}

function setClockMinutes(mins, { announce = false } = {}) {
  if (!clock) return;
  clock.setMinutes(mins);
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
  const chosen = avatar.setOutfit(id);
  app.outfit = chosen;
  settings?.setState({ outfit: chosen });
  if (announce) hud.toast(`已换装：${outfitPreset(chosen).name}`, { tone: 'success' });
}

function togglePhotoMode() {
  if (!hud || !app.ready) return;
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
  app.viewMode = view;
  hud.setFirstPerson(view);
  hud.toast(view === 'first' ? '第一人称视角 · 按 V 切回' : '第三人称视角', { duration: 1500 });
}

function startBikeRiding(rec) {
  app.vehicleKind = 'bike';
  app.bikeState = createBikeState(rec.x, rec.y, rec.z, rec.heading);
  app.player.x = rec.x; app.player.y = rec.y; app.player.z = rec.z;
  app.player.heading = rec.heading;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.onGround = true; app.player.jumpCount = 0;
  controller.autoCooldown = 0;
  hud.setInteractPrompt(null);
  hud.updateVehicleHUD({
    speedKmh: 0,
    title: rec.name,
    sub: '<kbd>F</kbd> 下车 · <kbd>Shift</kbd> 冲刺 · <kbd>R</kbd> 铃',
  });
}

function startCarDriving(rec) {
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
    sub: '<kbd>F</kbd> 下车 · <kbd>R</kbd> 喇叭 · 限速 45',
  });
}

function startShuttleRiding(bus) {
  shuttleManager.board(bus);
  app.vehicleKind = 'shuttle';
  avatar.setFirstPerson(true);
  hud.setInteractPrompt(null);
  const st = shuttleManager.getRidingStatus();
  hud.updateVehicleHUD({
    speedKmh: st?.speedKmh ?? 0,
    title: st?.busName ?? '小白通勤车',
    sub: `下一站：${st?.nextStop ?? '环校线'} · <kbd>F</kbd> 下车`,
  });
  hud.toast(`已登上${bus.name}，沿环校路线观光中 · 按 F 下车`, { tone: 'success' });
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
  hud.toast(near ? `已骑上附近的${rec.name}` : '已在身边召唤 7MA 共享单车（巡航 22 / 冲刺 32 km/h）', { tone: 'success' });
}

function enterBuilding(siteId, floorOrOpts = null, { transition = false } = {}) {
  if (!app.ready) return false;
  if (!ENTERABLE_ID_SET.has(siteId)) {
    hud.toast('当前仅开放逸夫图书馆与四大食堂室内漫游', { tone: 'warn' });
    return false;
  }
  const info = indoorManager.getBuildingFloors(siteId);
  if (!info?.floors?.length) {
    hud.toast('该建筑暂未开放室内漫游', { tone: 'warn' });
    return false;
  }
  if (app.vehicleKind) exitCurrentVehicle({ announce: false });
  if (transition) playDoorTransition();

  const stopOpts = floorOrOpts && typeof floorOrOpts === 'object' ? floorOrOpts : null;
  let targetIdx = info.defaultIndex;
  if (typeof floorOrOpts === 'number' && Number.isFinite(floorOrOpts)) {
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
  }
  const f = info.floors[targetIdx];
  const matchedStop = stopOpts?.stopName ? info.stops?.find(s => s.name === stopOpts.stopName) : null;
  const eyeArr = Array.isArray(stopOpts?.eye) ? stopOpts.eye : matchedStop?.eye;
  const targetArr = Array.isArray(stopOpts?.target) ? stopOpts.target : matchedStop?.target;
  const walkPoly = toPolygon(f.walkPolygon ?? info.site.polygon);
  let spawnX = f.x;
  let spawnY = f.y;
  let spawnYaw = f.yaw;
  let floorLabelName = f.name;
  if (Array.isArray(eyeArr) && eyeArr.length >= 2 && Number.isFinite(eyeArr[0]) && Number.isFinite(eyeArr[1])) {
    if (!walkPoly || pointInPolygon(eyeArr[0], eyeArr[1], walkPoly)) {
      spawnX = eyeArr[0];
      spawnY = eyeArr[1];
      if (Array.isArray(targetArr) && targetArr.length >= 2) {
        spawnYaw = Math.atan2(targetArr[0] - spawnX, targetArr[1] - spawnY);
      }
      if (stopOpts?.stopName) floorLabelName = stopOpts.stopName;
    }
  }

  const ent = indoorManager.getEntranceBySiteId(siteId);
  const returnPos = ent?.returnPos
    ? { ...ent.returnPos }
    : ent
      ? { x: ent.x, y: ent.y, z: ent.z ?? elevation.sample(ent.x, ent.y, 0), yaw: (ent.facingYaw ?? 0) + Math.PI }
      : { x: app.player.x, y: app.player.y, z: app.player.z, yaw: controller.yaw };

  app.indoor = {
    site: info.site,
    floors: info.floors,
    currentIndex: targetIdx,
    returnPos: app.mode === 'indoor-roam' && app.indoor?.site?.id === siteId ? app.indoor.returnPos : returnPos,
  };
  app.mode = 'indoor-roam';
  doorCooldown = 1.8;
  nextInteractAt = 0;
  app.player.x = spawnX;
  app.player.y = spawnY;
  app.player.z = f.z;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.heading = spawnYaw;
  app.player.onGround = true; app.player.jumpCount = 0;
  controller.setMode('indoor-roam');
  controller.yaw = spawnYaw;
  controller.pitch = -0.08;
  controller.zoomGoal = 4.0;
  indoorManager.setIndoorExitPortal(f, info.site.polygon);

  npcManager.setVisible(false);
  hud.renderNpcBubbles([]);
  hud.setInteractPrompt(null);
  hud.updateVehicleHUD(null);
  hud.setIndoorHUD(true, {
    buildingName: info.site.name,
    currentFloorName: floorLabelName,
    floors: info.floors,
    currentIndex: targetIdx,
  }, idx => switchIndoorFloor(idx));

  app.currentZone = `室内 · ${info.site.name}`;
  hud.updateStatus({ zone: app.currentZone });
  hud.toast(`已进入 ${info.site.name}${stopOpts?.stopName ? ` · ${stopOpts.stopName}` : ''} · 走到绿色门垫或按 Esc 离开`, { tone: 'success' });
  return true;
}

function switchIndoorFloor(floorIdx) {
  if (app.mode !== 'indoor-roam' || !app.indoor) return;
  const idx = clamp(floorIdx, 0, app.indoor.floors.length - 1);
  const f = app.indoor.floors[idx];
  app.indoor.currentIndex = idx;
  doorCooldown = 1.2;
  app.player.x = f.x;
  app.player.y = f.y;
  app.player.z = f.z;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.heading = f.yaw;
  controller.yaw = f.yaw;
  indoorManager.setIndoorExitPortal(f, app.indoor.site.polygon);
  hud.setIndoorHUD(true, {
    buildingName: app.indoor.site.name,
    currentFloorName: f.name,
    floors: app.indoor.floors,
    currentIndex: idx,
  }, i => switchIndoorFloor(i));
}

function exitIndoor({ announce = true, transition = false } = {}) {
  if (app.mode !== 'indoor-roam') return;
  if (transition) playDoorTransition();
  const ret = app.indoor?.returnPos;
  app.mode = 'roam';
  app.indoor = null;
  doorCooldown = 1.8;
  nextInteractAt = 0;
  indoorManager.clearIndoorExitPortal();
  controller.returnToRoam();
  controller.zoomGoal = SPAWN_POINT.zoom;
  if (ret) {
    app.player.x = ret.x;
    app.player.y = ret.y;
    app.player.z = ret.z;
    app.player.heading = ret.yaw ?? 0;
    controller.yaw = ret.yaw ?? 0;
  }
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.onGround = true; app.player.jumpCount = 0;
  npcManager.setVisible(true);
  hud.setIndoorHUD(false);
  app.currentZone = index.zoneFor(app.player.x, app.player.y);
  hud.updateStatus({ zone: app.currentZone });
  clearInputState();
  if (announce) hud.toast('已回到室外正门');
}

function teleportTo({ x, y, label = '安全落点', siteId = null } = {}) {
  if (!app.ready || !collision || !elevation) return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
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

  const z = elevation.sample(safe.x, safe.y, 0);
  if (app.vehicleKind === 'shuttle') exitCurrentVehicle({ announce: false });

  if (app.vehicleKind === 'bike') {
    Object.assign(app.bikeState, { x: safe.x, y: safe.y, z, speed: 0, vz: 0, lean: 0, steer: 0, onGround: true, jumpCount: 0 });
    Object.assign(app.player, { x: safe.x, y: safe.y, z, heading: app.bikeState.heading, vx: 0, vy: 0, vz: 0, onGround: true, jumpCount: 0 });
    vehicleManager.syncActive(app.bikeState);
  } else if (app.vehicleKind === 'car') {
    Object.assign(app.carState, { x: safe.x, y: safe.y, z, speed: 0, steer: 0 });
    Object.assign(app.player, { x: safe.x, y: safe.y, z, heading: app.carState.heading, vx: 0, vy: 0, vz: 0, onGround: true, jumpCount: 0 });
    vehicleManager.syncActive(app.carState);
  } else {
    Object.assign(app.player, { x: safe.x, y: safe.y, z, vx: 0, vy: 0, vz: 0, heading: facingYaw, onGround: true, jumpCount: 0, actualSpeed: 0 });
    controller.yaw = facingYaw;
  }

  effects.spawnBeam(safe.x, safe.y, z, 1.15);
  effects.spawnJumpBurst(safe.x, safe.y, z + 0.12, 0x72f4ff, true);
  app.currentZone = index.zoneFor(safe.x, safe.y);
  hud.updateStatus({ zone: app.currentZone });
  app.teleportCount++;
  nextInteractAt = 0;
  hud.toast(`已传送至 ${label}`, { tone: 'success' });
  return true;
}

function goHome() {
  if (!app.ready) return;
  closeOtherModals();
  if (app.mode === 'indoor-roam') exitIndoor({ announce: false });
  if (app.vehicleKind) exitCurrentVehicle({ announce: false, immediateReturn: true });
  if (app.photoHidden) exitPhotoMode();
  controller.setRoamPose({ yaw: SPAWN_POINT.yaw, pitch: SPAWN_POINT.pitch, zoom: SPAWN_POINT.zoom });
  app.viewMode = 'third';
  hud.setFirstPerson('third');
  avatar.setFirstPerson(false);
  clearInputState();
  teleportTo({ x: SPAWN_POINT.x, y: SPAWN_POINT.y, label: SPAWN_POINT.label });
}

function computeInteractTarget() {
  if (app.mode === 'indoor-roam' || app.vehicleKind || anyModalOpen()) return null;

  // 建筑正门改为直接走过发光门垫自动进入，[F] 仅保留给载具与同学互动。
  // 按有效距离择优（小白加 1.2m 权重避免远距离路过劫持近身搭话/骑车）。
  const px = app.player.x;
  const py = app.player.y;
  const candidates = [];

  const bus = shuttleManager.findNearestBoardable(px, py, 6.2);
  if (bus) {
    candidates.push({
      score: (bus.distance ?? 5.0) + 1.2,
      target: { kind: 'shuttle', label: `搭乘小白通勤车（下一站：${bus.nextStopName}）`, payload: bus.bus },
    });
  }

  const veh = vehicleManager.findNearestInteractable(px, py, { bikeRange: 3.2, carRange: 4.2 });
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

  const talk = npcManager.findNearestTalkable(px, py, 3.0);
  if (talk) {
    candidates.push({
      score: talk.distance ?? 3.0,
      target: { kind: 'npc', label: '与同学打招呼', payload: talk.npc },
    });
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => a.score - b.score);
  return candidates[0].target;
}

function handleInteractAction() {
  if (!app.ready) return;
  if (app.vehicleKind) {
    exitCurrentVehicle();
    return;
  }
  if (app.mode === 'indoor-roam') {
    exitIndoor();
    return;
  }
  const target = computeInteractTarget();
  if (!target) {
    hud.toast('附近没有可交互目标 · 走过建筑门垫可自动进出，按 B 召唤 7MA', { tone: 'warn', duration: 2000 });
    return;
  }
  if (target.kind === 'shuttle') {
    startShuttleRiding(target.payload);
  } else if (target.kind === 'bike') {
    const rec = vehicleManager.enterCandidate(target.payload);
    if (rec) startBikeRiding(rec);
  } else if (target.kind === 'car') {
    const rec = vehicleManager.enterCandidate(target.payload);
    if (rec) startCarDriving(rec);
  } else if (target.kind === 'npc') {
    const line = npcManager.interactWith(target.payload);
    if (line) hud.toast(`同学：${line}`, { duration: 2800 });
  }
}

function handleEscape() {
  if (settings?.isOpen) { settings.close(); return; }
  if (directory?.isOpen) { directory.close(); return; }
  if (fullMap?.isOpen) { fullMap.close(); return; }
  if (app.mode === 'indoor-roam') { exitIndoor(); return; }
  if (app.photoHidden) { exitPhotoMode(); return; }
}

function handleAction(action) {
  switch (action) {
    case 'map': openMap(); break;
    case 'search': openSearch(); break;
    case 'photo': togglePhotoMode(); break;
    case 'settings': openSettings(); break;
    case 'firstperson': toggleFirstPerson(); break;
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

  switch (e.code) {
    case 'KeyW': case 'KeyA': case 'KeyS': case 'KeyD':
      if (!e.repeat) handleDoubleTap(e.code);
      keys.add(e.code);
      e.preventDefault();
      break;
    case 'ShiftLeft': case 'ShiftRight':
      keys.add(e.code);
      break;
    case 'Space':
      if (e.repeat) break;
      keys.add('Space');
      jumpQueued = true;
      e.preventDefault();
      break;
    case 'KeyQ': case 'KeyE':
    case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown':
      keys.add(e.code);
      e.preventDefault();
      break;
    case 'KeyV':
      if (!e.repeat) toggleFirstPerson();
      break;
    case 'KeyF':
      if (!e.repeat) handleInteractAction();
      break;
    case 'KeyB':
      if (!e.repeat) handleSummonBike();
      break;
    case 'KeyR':
      if (!e.repeat) {
        if (app.vehicleKind === 'bike') vehicleManager.playBell();
        else if (app.vehicleKind === 'car') vehicleManager.playHorn();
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
  keys.delete(e.code);
  const movement = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
  if (movement.includes(e.code) && !movement.some(k => keys.has(k))) doubleTapSprint = false;
}

function getControlInput() {
  if (!app.ready || anyModalOpen()) return ZERO_INPUT;
  const joy = hud.getJoystick();
  let forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - joy.y;
  let strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + joy.x;
  const len = Math.hypot(forward, strafe);
  if (len > 1) { forward /= len; strafe /= len; }
  const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || doubleTapSprint;
  const turn = ((keys.has('KeyE') || keys.has('ArrowRight')) ? 1 : 0) - ((keys.has('KeyQ') || keys.has('ArrowLeft')) ? 1 : 0);
  const lookY = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  return { forward, strafe, run, turn, lookY, jumpPressed: jumpQueued };
}

function bindCanvasEvents() {
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !app.ready || anyModalOpen()) return;
    e.preventDefault();
    try { canvas.focus({ preventScroll: true }); } catch { /* ignore */ }
    pointerDrag = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    controller.beginDrag();
    canvas.classList.add('is-dragging');
  });

  canvas.addEventListener('pointermove', e => {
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

function tick(now, initial = false) {
  if (!booted) return;
  const dt = initial ? 1 / 60 : Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000 || 1 / 60));
  lastTime = now;
  app.frameCount++;

  // 更新校园时钟与小白环校运营
  if (doorCooldown > 0) doorCooldown = Math.max(0, doorCooldown - dt);
  clock.step(dt);
  shuttleManager.update(dt);
  if (!clock.isShuttleOperating() && app.vehicleKind === 'shuttle') {
    exitCurrentVehicle({ announce: false });
    hud.toast('21:30 小白已收车', { tone: 'warn' });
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
        sub: `${st.currentStop ? `已到站：${st.currentStop}` : `下一站：${st.nextStop}`} · <kbd>F</kbd> 下车`,
      });
    }
  } else if (app.vehicleKind === 'bike') {
    stepBike(app.bikeState, { forward: input.forward, steer: input.strafe, run: input.run, jumpPressed: input.jumpPressed }, dt, collision, elevation);
    if (app.bikeState.jumped) effects.spawnJumpBurst(app.bikeState.x, app.bikeState.y, app.bikeState.z + 0.1, 0x83f4ff, false);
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
      title: vehicleManager.activeVehicle?.name ?? '7MA 共享单车',
      sub: `<kbd>F</kbd> 下车 · <kbd>Shift</kbd> 冲刺 · <kbd>R</kbd> 铃`,
    });
  } else if (app.vehicleKind === 'car') {
    stepCar(app.carState, { forward: input.forward, steer: input.strafe }, dt, collision, elevation);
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
      sub: `<kbd>F</kbd> 下车 · <kbd>R</kbd> 喇叭 · 限速 45`,
    });
  } else {
    const activeFloor = app.mode === 'indoor-roam' && app.indoor
      ? app.indoor.floors[app.indoor.currentIndex]
      : null;
    const walkOpts = activeFloor
      ? {
          indoorPolygon: activeFloor.walkPolygon ?? app.indoor.site.polygon,
          indoorInset: activeFloor.walkInset ?? 0.55,
          floorZ: activeFloor.z,
        }
      : {};
    stepWalk(app.player, {
      forward: input.forward, strafe: input.strafe, run: input.run, yaw: controller.yaw, jumpPressed: input.jumpPressed,
    }, dt, collision, elevation, walkOpts);
    if (app.player.jumped) {
      effects.spawnJumpBurst(app.player.x, app.player.y, app.player.z + 0.05, app.player.doubleJumped ? 0x79f5ff : 0xd6f1ff, app.player.doubleJumped);
    }
    speedNow = app.player.actualSpeed;
  }
  jumpQueued = false;

  // 走过门垫自动进门 / 走到室内绿色出门门垫自动出门（无需按 F）
  if (doorCooldown <= 0 && !app.vehicleKind && !anyModalOpen()) {
    if (app.mode === 'roam') {
      const enterHit = indoorManager.checkAutoEnter(app.player, speedNow);
      if (enterHit) {
        enterBuilding(enterHit.siteId, null, { transition: true });
      }
    } else if (app.mode === 'indoor-roam') {
      if (indoorManager.checkAutoExit(app.player, speedNow)) {
        exitIndoor({ transition: true });
      }
    }
  }

  const isRidingBike = app.vehicleKind === 'bike';
  const hideAvatar = app.vehicleKind === 'car' || app.vehicleKind === 'shuttle' || controller.firstBlend > 0.45;
  if (avatar.firstPersonHidden !== hideAvatar) avatar.setFirstPerson(hideAvatar);

  const groundZ = app.mode === 'indoor-roam' && app.indoor
    ? app.indoor.floors[app.indoor.currentIndex].z
    : elevation.sample(app.player.x, app.player.y, app.player.z);
  avatar.setTransform(app.player.x, app.player.y, app.player.z, app.player.heading, isRidingBike, isRidingBike ? app.bikeState.lean : 0);
  avatar.setShadow(app.player.x, app.player.y, groundZ, Math.max(0, app.player.z - groundZ));
  avatar.update(dt, {
    speed: speedNow,
    moving: speedNow > 0.2,
    running: isRidingBike ? app.bikeState.boosting : app.player.run,
    onGround: isRidingBike ? app.bikeState.onGround : app.player.onGround,
    vz: isRidingBike ? app.bikeState.vz : app.player.vz,
    jumpCount: isRidingBike ? app.bikeState.jumpCount : app.player.jumpCount,
    riding: isRidingBike,
    crankAngle: app.bikeState.crankAngle,
  });

  controller.update(dt, {
    playerPos: app.player,
    vehicle: app.vehicleKind,
    vehicleHeading,
    speed: speedNow,
    input,
  });
  if (app.viewMode !== controller.viewMode) {
    app.viewMode = controller.viewMode;
    hud.setFirstPerson(app.viewMode);
  }

  // 更新附近交互提示（100ms 降频，避免每帧 O(1300) 全量扫描）与载具选中光环/自动归位
  if (now >= nextInteractAt) {
    nextInteractAt = now + 100;
    currentInteract = computeInteractTarget();
  }
  hud.setInteractPrompt(currentInteract && !app.photoHidden ? currentInteract : null);
  const vehCandidate = currentInteract && (currentInteract.kind === 'bike' || currentInteract.kind === 'car') ? currentInteract.payload : null;
  vehicleManager.update(dt, app.player, vehCandidate);
  indoorManager.update(now * 0.001, app.player, app.mode === 'roam');
  effects.update(dt);

  // 更新 50 名动态 NPC 与屏幕投影对话气泡
  const bubbles = npcManager.update(
    dt,
    app.player,
    camera,
    canvas.clientWidth || window.innerWidth,
    canvas.clientHeight || window.innerHeight,
    app.mode === 'roam' && !app.photoHidden,
  );
  hud.renderNpcBubbles(app.mode === 'roam' && !app.photoHidden ? bubbles : []);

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
      console.error('[Hi-CHD] frame tick error:', err);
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
    position: [pos.x, pos.y, pos.z],
    velocity: [app.player.vx, app.player.vy, app.player.vz],
    yaw: controller?.yaw ?? SPAWN_POINT.yaw,
    pitch: controller?.pitch ?? SPAWN_POINT.pitch,
    zoom: controller?.zoomCurrent ?? SPAWN_POINT.zoom,
    onGround: app.vehicleKind === 'bike' ? app.bikeState.onGround : app.player.onGround,
    jumpCount: app.vehicleKind === 'bike' ? app.bikeState.jumpCount : app.player.jumpCount,
    speedKmh,
    interactPrompt: currentInteract?.label ?? '',
    clockMinutes: clock?.minutes ?? SHUTTLE_SCHEDULE.DEFAULT_MINUTES,
    clockText: clock?.format() ?? '09:00',
    shuttleOperating: shuttleManager?.isOperating() ?? false,
    shuttleCount: shuttleManager?.buses.length ?? 0,
    shuttlePositions: shuttleManager?.getMapMarkers() ?? [],
    npcCount: npcManager?.npcs.length ?? 0,
    visibleNpcCount: npcManager?.visibleCount ?? 0,
    activeBubbles: npcManager?.getActiveBubbles().length ?? 0,
    indoorBuilding: app.indoor?.site?.id ?? null,
    indoorFloor: app.indoor ? app.indoor.floors[app.indoor.currentIndex]?.label : null,
    indoorFloorName: app.indoor ? app.indoor.floors[app.indoor.currentIndex]?.name : null,
    doorCooldown,
    exitPortal: indoorManager?.getExitPortal?.() ?? null,
    entranceCount: indoorManager?.entrances.length ?? 0,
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
    nearestCar: (() => {
      let best = null;
      let bd = Infinity;
      for (const c of renderer?.vehicleRegistry?.cars ?? []) {
        if (c.occupied) continue;
        const d = Math.hypot(c.x - app.player.x, c.y - app.player.y);
        if (d < bd) { bd = d; best = { id: c.id, name: c.name, x: c.x, y: c.y, z: c.z, heading: c.heading, dist: d }; }
      }
      return best;
    })(),
  };
}

async function boot() {
  canvas = $('campus-canvas');
  hud = new Hud({
    onAction: action => handleAction(action),
    onIndoorExit: () => exitIndoor(),
    onJump: () => { if (app.ready && !anyModalOpen()) jumpQueued = true; },
    onPhotoExit: () => exitPhotoMode(),
  });
  hud.setProgress(0.02, '读取 Hi-CHD 资产清单');
  loader = new AssetLoader(null, (fraction, label) => hud.setProgress(fraction, label));

  core = await loader.loadCore();
  hud.setProgress(0.18, '构建碰撞网、高程场与道路入口');
  await nextFrame();

  collision = createCollisionWorld(core.meta.data);
  elevation = createElevationField(core.meta.data);
  index = createCampusIndex(core.meta);
  clock = new CampusClock(SHUTTLE_SCHEDULE.DEFAULT_MINUTES);

  renderer = new CampusRenderer(canvas, loader, core);
  await renderer.init((fraction, label) => hud.setProgress(0.2 + fraction * 0.68, label));
  collision.attachBvh(renderer.bvhCollider);

  hud.setProgress(0.90, '初始化 1.68m 角色、50 名 NPC 与小白环线');
  await nextFrame();

  camera = renderer.camera;
  controller = new CameraController(camera, { elevation, bvhCollider: renderer.bvhCollider });
  controller.setSensitivity(app.sensitivity);
  controller.setRoamPose({ yaw: SPAWN_POINT.yaw, pitch: SPAWN_POINT.pitch, zoom: SPAWN_POINT.zoom });

  avatar = new PlayerAvatar(renderer.scene);
  vehicleManager = new VehicleManager(renderer, collision, elevation, {
    onReturnNotice: msg => hud.toast(msg, { duration: 2200 }),
  });
  shuttleManager = new ShuttleManager(renderer, core.meta.data, collision, elevation, clock);
  npcManager = new NpcManager(renderer.scene, core.meta.data, collision, elevation, { count: 50 });
  indoorManager = new IndoorManager(renderer.scene, index, collision);
  effects = new TeleportEffectManager(renderer.scene);

  hud.setProgress(0.95, '预渲染大地图离屏缓存');
  await nextFrame();
  baseCache = createMapBaseCache(index.mapModel, 2048);

  minimap = new Minimap($('minimap-canvas'), () => openMap());
  minimap.setModel(index.mapModel);
  minimap.setBaseCache(baseCache);

  fullMap = new FullMapModal({
    index,
    callbacks: {
      onTeleport: info => teleportTo(info),
      onEnterIndoor: key => enterBuilding(key),
      onClose: handleModalClosed,
    },
  });
  fullMap.setBaseCache(baseCache);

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
      onOutfit: id => setOutfit(id, { announce: true }),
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
  renderer.setQuality(app.quality);
  renderer.setTimeOfDay(app.timeOfDay);
  renderer.setWeather(app.weather);
  renderer.setActivity(activityPreset(app.activity).mask);
  vehicleManager.setNight(false);
  avatar.setOutfit(app.outfit);
  applyTheme();
  hud.setFirstPerson('third');
  app.currentZone = index.zoneFor(app.player.x, app.player.y);
  hud.updateStatus({ clockText: clock.format(), zone: app.currentZone, operating: clock.isShuttleOperating() });

  booted = true;
  lastTime = performance.now();
  tick(lastTime, true);
  app.ready = true;
  hud.setProgress(1, '已到达逸夫图书馆南广场');
  requestAnimationFrame(frame);
  setTimeout(() => hud.finishLoading(), 60);
}

window.__hiChd = Object.freeze({
  version: '0.3.0',
  getState: getPublicState,
  teleportTo: (x, y, label = '测试定位') => teleportTo({ x, y, label }),
  setPose: ({ x, y, z = 0, yaw = 0, pitch = -0.14, zoom = 6.2 }) => {
    if (!app.ready) return false;
    app.player.x = x; app.player.y = y; app.player.z = z;
    app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
    app.player.heading = yaw;
    app.player.onGround = true;
    controller.setRoamPose({ yaw, pitch, zoom });
    return true;
  },
  enterBuilding: (siteId, floorIndex = null) => enterBuilding(siteId, floorIndex),
  getEntrance: siteId => indoorManager?.getEntranceBySiteId(siteId) ?? null,
  getFloorList: () => app.indoor?.floors?.map((f, i) => ({ index: i, level: f.level, label: f.label, name: f.name, x: f.x, y: f.y, z: f.z })) ?? [],
  switchFloor: idx => switchIndoorFloor(idx),
  clearDoorCooldown: () => { doorCooldown = 0; },
});

boot().catch(error => {
  app.bootError = String(error?.stack || error?.message || error);
  console.error('[Hi-CHD] 启动失败', error);
  hud?.showLoadingError(error);
});
