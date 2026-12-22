import './styles/main.css';
import { AssetLoader } from './world/assetLoader.js';
import { CampusRenderer } from './world/campusRenderer.js';
import { createCollisionWorld } from './physics/collision.js';
import { createElevationField } from './world/elevation.js';
import { createCampusIndex } from './world/campusIndex.js';
import {
  createBikeState, createPlayerState, stepBike, stepWalk,
} from './physics/movement.js';
import { BlockAvatar } from './entities/avatar.js';
import { Bike7maManager } from './entities/bike7ma.js';
import { TeleportEffectManager } from './entities/teleportBeam.js';
import { CameraController } from './camera/cameraController.js';
import { Minimap } from './ui/minimap.js';
import { FullMapModal } from './ui/fullMapModal.js';
import { DirectoryModal } from './ui/directoryModal.js';
import { Hud } from './ui/hud.js';
import { SettingsModal } from './ui/settingsModal.js';
import {
  ACTIVITY_PRESETS, OUTFIT_PRESETS, QUALITY_PRESETS, SPAWN_POINT, TIME_PRESETS,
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
let bikeManager = null;
let effects = null;
let minimap = null;
let fullMap = null;
let directory = null;
let settings = null;
let camera = null;
let canvas = null;

let booted = false;
let pointerDrag = null;
let lastTime = 0;
let nextZoneAt = 0;
let lastPromptVisible = false;
let lastViewMode = 'third';
let jumpQueued = false;
let doubleTapSprint = false;
let lastTap = null;
const keys = new Set();

const app = {
  ready: false,
  mode: 'roam',
  viewMode: 'third',
  player: createPlayerState(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z, SPAWN_POINT.yaw),
  bikeState: createBikeState(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z, SPAWN_POINT.yaw),
  ridingBike: null,
  nearbyBike: null,
  mountBlend: 1,
  timeOfDay: 'day',
  activity: 'daily',
  quality: 'normal',
  sensitivity: 1,
  themeSetting: 'light',
  resolvedTheme: 'light',
  outfit: 'changda-blue',
  photoHidden: false,
  currentZone: '逸夫图书馆附近',
  indoor: null,
  currentIndoorView: null,
  teleportCount: 0,
  frameCount: 0,
  bootError: null,
};

const ZERO_INPUT = Object.freeze({
  forward: 0, strafe: 0, run: false, turn: 0, lookY: 0,
  ascend: 0, descend: 0, jumpPressed: false,
});

function nextFrame() {
  return new Promise(resolve => requestAnimationFrame(resolve));
}

function activityPreset(id) {
  return ACTIVITY_PRESETS.find(p => p.id === id) ?? ACTIVITY_PRESETS[0];
}
function timePreset(id) {
  return TIME_PRESETS.find(p => p.id === id) ?? TIME_PRESETS[0];
}
function outfitPreset(id) {
  return OUTFIT_PRESETS.find(p => p.id === id) ?? OUTFIT_PRESETS[0];
}

function anyModalOpen() {
  return Boolean(fullMap?.isOpen || directory?.isOpen || settings?.isOpen);
}

function syncMapStations() {
  if (!bikeManager) return;
  const stations = bikeManager.getStations().map(s => ({ ...s, x: s.safeX, y: s.safeY }));
  minimap?.setStations(stations);
  fullMap?.setStations(stations);
  directory?.setStations(stations);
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
  setTimeout(() => {
    try { canvas?.focus({ preventScroll: true }); } catch { /* ignore */ }
  }, 0);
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
  hud.setOutfitPopover(false);
  syncMapStations();
  fullMap.open({ focusSearch: false });
  if (options.siteId) fullMap.selectSiteById(options.siteId, true);
}

function openSearch(options = {}) {
  if (!app.ready) return;
  closeOtherModals(directory);
  if (app.photoHidden) exitPhotoMode();
  clearInputState();
  hud.setOutfitPopover(false);
  syncMapStations();
  directory.open(options);
}

function openSettings() {
  if (!app.ready) return;
  closeOtherModals(settings);
  if (app.photoHidden) exitPhotoMode();
  clearInputState();
  hud.setOutfitPopover(false);
  settings.open({
    time: app.timeOfDay, activity: app.activity, quality: app.quality,
    sensitivity: app.sensitivity, theme: app.themeSetting,
  });
}

function applyTheme() {
  const resolved = app.themeSetting === 'auto'
    ? (app.timeOfDay === 'day' ? 'light' : 'dark')
    : app.themeSetting;
  app.resolvedTheme = resolved === 'dark' ? 'dark' : 'light';
  document.body.dataset.theme = app.resolvedTheme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', app.resolvedTheme === 'dark' ? '#0b1629' : '#b9d7e8');
}

function setTimeOfDay(id, { announce = false } = {}) {
  const preset = timePreset(id);
  app.timeOfDay = preset.id;
  renderer?.setTimeOfDay(preset.id);
  bikeManager?.setNight(preset.id === 'dusk' || preset.id === 'night');
  hud?.setTimeLabel(preset.name);
  settings?.setState({ time: preset.id });
  applyTheme();
  if (announce) {
    const night = preset.id === 'dusk' || preset.id === 'night';
    hud.toast(`时段切换：${preset.name}${night ? ' · 彩虹桥流光与 7MA 车灯已亮起' : ''}`, { tone: 'success' });
  }
}

function cycleTime() {
  const idx = TIME_PRESETS.findIndex(p => p.id === app.timeOfDay);
  setTimeOfDay(TIME_PRESETS[(idx + 1) % TIME_PRESETS.length].id, { announce: true });
}

function setActivity(id, { announce = false } = {}) {
  const preset = activityPreset(id);
  app.activity = preset.id;
  renderer?.setActivity(preset.mask);
  settings?.setState({ activity: preset.id });
  if (announce) hud.toast(`校园活动：${preset.name} · ${preset.description}`, { tone: 'success' });
}

function setQuality(id, { announce = false } = {}) {
  const preset = QUALITY_PRESETS.find(p => p.id === id) ?? QUALITY_PRESETS[1];
  app.quality = preset.id;
  renderer?.setQuality(preset.id);
  settings?.setState({ quality: preset.id });
  if (announce) hud.toast(`画质：${preset.name}`, { tone: 'success' });
}

function setSensitivity(value, { announce = false } = {}) {
  app.sensitivity = clamp(Number(value) || 1, 0.5, 1.8);
  controller?.setSensitivity(app.sensitivity);
  settings?.setState({ sensitivity: app.sensitivity });
  if (announce) hud.toast(`鼠标灵敏度：${app.sensitivity.toFixed(2)}×`);
}

function setThemeSetting(id, { announce = false } = {}) {
  app.themeSetting = ['light', 'dark', 'auto'].includes(id) ? id : 'light';
  settings?.setState({ theme: app.themeSetting });
  applyTheme();
  if (announce) hud.toast(`UI 主题：${app.themeSetting === 'auto' ? '随昼夜' : app.themeSetting === 'dark' ? '深色' : '亮色'}`, { tone: 'success' });
}

function setOutfit(id, { announce = true } = {}) {
  if (!avatar) return;
  const chosen = avatar.setOutfit(id);
  app.outfit = chosen;
  hud?.renderOutfits(chosen);
  if (announce) hud.toast(`已换装：${outfitPreset(chosen).name}`, { tone: 'success' });
}

function cycleOutfit() {
  if (!avatar) return;
  const chosen = avatar.cycleOutfit();
  app.outfit = chosen;
  hud?.renderOutfits(chosen);
  hud?.toast(`已换装：${outfitPreset(chosen).name}`, { tone: 'success' });
}

function togglePhotoMode() {
  if (!hud || !app.ready) return;
  const hidden = hud.togglePhotoMode();
  app.photoHidden = hidden;
  if (hidden) hud.setOutfitPopover(false);
}

function exitPhotoMode() {
  if (!hud) return;
  hud.setPhotoMode(false);
  app.photoHidden = false;
}

function toggleFirstPerson() {
  if (!controller || controller.mode !== 'roam') {
    hud?.toast('请先返回地面漫游，再切换第一人称视角', { tone: 'warn' });
    return;
  }
  const view = controller.toggleFirstPerson();
  app.viewMode = view;
  hud.setFirstPerson(view);
  hud.toast(view === 'first' ? '第一人称视角 · 按 V 可切回' : '第三人称视角', { duration: 1600 });
}

function startRiding(bike) {
  if (!bike) return;
  app.ridingBike = bike;
  app.nearbyBike = null;
  app.bikeState = createBikeState(bike.x, bike.y, bike.z, bike.heading);
  app.mountBlend = 0;
  app.player.x = bike.x;
  app.player.y = bike.y;
  app.player.z = bike.z;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.heading = bike.heading;
  app.player.onGround = true;
  app.player.jumpCount = 0;
  controller.autoCooldown = 0;
  hud.setBikePrompt(false);
  lastPromptVisible = false;
  hud.setRiding(true, app.bikeState);
  bikeManager.setSelected(null);
}

function dismountBike({ sound = true, announce = true } = {}) {
  if (!app.ridingBike) return null;
  bikeManager.syncRiding(app.bikeState);
  const bike = bikeManager.dismount({ sound });
  if (!bike) return null;
  app.ridingBike = null;
  app.nearbyBike = bike;
  app.mountBlend = 1;
  app.player.x = app.bikeState.x;
  app.player.y = app.bikeState.y;
  app.player.z = app.bikeState.z;
  app.player.vx = 0; app.player.vy = 0; app.player.vz = 0;
  app.player.heading = app.bikeState.heading;
  app.player.onGround = true;
  app.player.jumpCount = 0;
  app.player.actualSpeed = 0;
  controller.autoCooldown = 0;
  hud.setRiding(false);
  if (announce) hud.toast('已减速落锁 · 7MA 稳稳停在这里，可再次按 F 骑走');
  return bike;
}

function parkBikeForModeChange() {
  if (!app.ridingBike) return false;
  dismountBike({ sound: false, announce: false });
  return true;
}

function handleInteractAction() {
  if (!app.ready || controller.mode !== 'roam') return;
  if (app.ridingBike) {
    dismountBike();
    return;
  }
  const near = bikeManager.findNearestParked(app.player.x, app.player.y, 3.8);
  if (!near) {
    hud.toast('附近 3.8m 内没有可骑的 7MA · 按 B 可一键召唤', { tone: 'warn' });
    return;
  }
  const bike = bikeManager.mountBike(near.bike, { sound: true });
  if (bike) {
    startRiding(bike);
    hud.toast('7MA 扫码解锁成功 · W 加速，A/D 转向，Shift 冲刺', { tone: 'success' });
  }
}

function handleSummonAction() {
  if (!app.ready) return;
  if (controller.mode !== 'roam') {
    hud.toast('请先返回地面漫游，再召唤 7MA', { tone: 'warn' });
    return;
  }
  if (app.ridingBike) {
    dismountBike();
    return;
  }
  const near = bikeManager.findNearestParked(app.player.x, app.player.y, 3.8);
  let bike = null;
  if (near) bike = bikeManager.mountBike(near.bike, { sound: true });
  else bike = bikeManager.summonNear(app.player.x, app.player.y, controller.yaw);
  if (!bike) {
    hud.toast('身边没有找到安全空地，无法召唤 7MA', { tone: 'warn' });
    return;
  }
  startRiding(bike);
  hud.toast(near ? '已跨上附近的 7MA 小蓝车' : '已在你身边安全空地召唤 7MA · 已自动跨上车', { tone: 'success' });
}

function teleportTo({ x, y, label = '已抵达安全落点', siteId = null } = {}) {
  if (!app.ready || !collision || !elevation) return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (controller.mode === 'indoor') exitIndoor({ announce: false });
  if (controller.mode === 'aerial') exitAerial({ announce: false });
  const safe = collision.findNearestSafeGround(x, y, 1.5);
  if (!safe) {
    hud.toast('该坐标附近找不到安全落点，请改选道路或广场', { tone: 'warn' });
    return false;
  }
  const z = elevation.sample(safe.x, safe.y);

  if (app.ridingBike) {
    Object.assign(app.bikeState, {
      x: safe.x, y: safe.y, z,
      speed: 0, vz: 0, lean: 0, steer: 0,
      onGround: true, jumpCount: 0, boosting: false, braking: false,
    });
    Object.assign(app.player, {
      x: safe.x, y: safe.y, z,
      heading: app.bikeState.heading, vx: 0, vy: 0, vz: 0,
      onGround: true, jumpCount: 0, actualSpeed: 0,
    });
    bikeManager.syncRiding(app.bikeState);
  } else {
    Object.assign(app.player, {
      x: safe.x, y: safe.y, z,
      vx: 0, vy: 0, vz: 0,
      heading: controller.yaw, onGround: true, jumpCount: 0, actualSpeed: 0,
    });
  }
  app.mountBlend = 1;
  app.nearbyBike = null;
  controller.autoCooldown = 0;
  hud.setBikePrompt(false);
  lastPromptVisible = false;
  bikeManager.setSelected(null);
  effects.spawnBeam(safe.x, safe.y, z, 1.2);
  effects.spawnJumpBurst(safe.x, safe.y, z + 0.12, 0x72f4ff, true);
  app.currentZone = index.zoneFor(safe.x, safe.y);
  hud.updateZone(app.currentZone);
  app.teleportCount++;
  hud.toast(`青金光柱传送 · ${label}`, { tone: 'success' });
  return true;
}

function enterBuilding(key, opts = {}) {
  if (!app.ready) return false;
  const access = index.getIndoorAccess(key);
  if (!access) {
    hud.toast('该建筑暂未开放室内视点，可先传送到楼外', { tone: 'warn' });
    return false;
  }
  const parked = parkBikeForModeChange();
  if (app.photoHidden) exitPhotoMode();
  hud.setOutfitPopover(false);
  clearInputState();

  let level = access.kind === 'rooms' ? access.defaultLevel : 1;
  let room = 1;
  let stopIndex = access.kind === 'stops' ? (access.defaultStop ?? 0) : 0;
  if (opts.level != null) level = Number(opts.level);
  if (opts.room != null) room = Number(opts.room);
  if (access.kind === 'stops' && opts.stopName) {
    const found = access.stops.findIndex(s => s.name === opts.stopName || (opts.focus && s.focus === opts.focus));
    if (found >= 0) stopIndex = found;
  }
  const view = index.getIndoorView(key, { level, room, stopIndex });
  if (!view) return false;
  app.indoor = { key, level: view.level, room: view.room, stopIndex: view.stopIndex };
  app.currentIndoorView = view;
  applyIndoorView(view);
  hud.toast(`进入室内视点 · ${view.buildingName}${parked ? ' · 7MA 已稳停在原地' : ''}`, { tone: 'success' });
  return true;
}

function applyIndoorView(view) {
  controller.setIndoorView(view);
  app.mode = 'indoor';
  app.viewMode = 'third';
  app.currentIndoorView = view;
  hud.setAerialMode(false);
  hud.setRiding(false);
  hud.setIndoorMode(true, view);
  app.currentZone = `室内 · ${view.buildingName}`;
  hud.updateZone(app.currentZone);
  hud.setBikePrompt(false);
  hud.setFirstPerson('third');
  lastPromptVisible = false;
  avatar.setFirstPerson(true);
  bikeManager.setSelected(null);
}

function changeIndoor(control) {
  if (control === 'back') {
    exitIndoor();
    return;
  }
  if (!app.indoor || controller.mode !== 'indoor' || !app.currentIndoorView) return;
  const { key } = app.indoor;
  const access = index.getIndoorAccess(key);
  const current = app.currentIndoorView;
  if (!access) return;
  let next = {};
  if (access.kind === 'rooms') {
    if (control === 'levelUp' || control === 'levelDown') {
      const idx = Math.max(0, access.levels.indexOf(current.level));
      const delta = control === 'levelUp' ? 1 : -1;
      const level = access.levels[clamp(idx + delta, 0, access.levels.length - 1)];
      next = { level, room: 1 };
    } else if (control === 'prev' || control === 'next') {
      const delta = control === 'next' ? 1 : -1;
      next = { level: current.level, room: clamp(current.room + delta, 1, current.roomCount) };
    }
  } else {
    if (control === 'prev' || control === 'next') {
      const delta = control === 'next' ? 1 : -1;
      const count = current.stopCount;
      next = { stopIndex: (current.stopIndex + delta + count) % count };
    } else {
      return;
    }
  }
  const view = index.getIndoorView(key, next);
  if (!view) return;
  app.indoor = { key, level: view.level, room: view.room, stopIndex: view.stopIndex };
  app.currentIndoorView = view;
  applyIndoorView(view);
}

function exitIndoor({ announce = true } = {}) {
  if (controller.mode !== 'indoor') return;
  controller.returnToRoam();
  app.mode = 'roam';
  app.indoor = null;
  app.currentIndoorView = null;
  hud.setIndoorMode(false);
  app.currentZone = index.zoneFor(app.player.x, app.player.y);
  hud.updateZone(app.currentZone);
  hud.setFirstPerson(controller.viewMode);
  avatar.setFirstPerson(controller.viewMode === 'first' && controller.firstBlend > 0.42);
  clearInputState();
  if (announce) hud.toast('已返回地面漫游');
}

function toggleAerial() {
  if (!app.ready) return;
  if (controller.mode === 'aerial') {
    exitAerial({ announce: true });
    return;
  }
  if (controller.mode === 'indoor') exitIndoor({ announce: false });
  const parked = parkBikeForModeChange();
  if (app.photoHidden) exitPhotoMode();
  clearInputState();
  controller.setMode('aerial');
  app.mode = 'aerial';
  app.viewMode = 'third';
  hud.setIndoorMode(false);
  hud.setRiding(false);
  hud.setBikePrompt(false);
  hud.setAerialMode(true);
  hud.setFirstPerson('third');
  hud.setOutfitPopover(false);
  lastPromptVisible = false;
  avatar.setFirstPerson(false);
  hud.toast(parked ? '已切换航拍 · 7MA 稳停在原地' : '已切换航拍 · WASD 平移，Q/E 转向，滚轮缩放', { tone: 'success' });
}

function exitAerial({ announce = true } = {}) {
  if (controller.mode !== 'aerial') return;
  controller.returnToRoam();
  app.mode = 'roam';
  app.viewMode = controller.viewMode;
  hud.setAerialMode(false);
  hud.setFirstPerson(controller.viewMode);
  avatar.setFirstPerson(controller.viewMode === 'first' && controller.firstBlend > 0.42);
  clearInputState();
  if (announce) hud.toast('已返回地面漫游');
}

function goHome() {
  if (!app.ready) return;
  closeOtherModals();
  if (controller.mode === 'indoor') exitIndoor({ announce: false });
  if (controller.mode === 'aerial') exitAerial({ announce: false });
  if (app.photoHidden) exitPhotoMode();
  controller.setRoamPose({ yaw: SPAWN_POINT.yaw, pitch: SPAWN_POINT.pitch, zoom: SPAWN_POINT.zoom });
  app.mode = 'roam';
  app.viewMode = 'third';
  hud.setFirstPerson('third');
  avatar.setFirstPerson(false);
  clearInputState();
  teleportTo({ x: SPAWN_POINT.x, y: SPAWN_POINT.y, label: '逸夫图书馆南广场' });
}

function handleEscape() {
  if (settings?.isOpen) { settings.close(); return; }
  if (directory?.isOpen) { directory.close(); return; }
  if (fullMap?.isOpen) { fullMap.close(); return; }
  if (controller?.mode === 'indoor') { exitIndoor(); return; }
  if (app.photoHidden) { exitPhotoMode(); return; }
  if (controller?.mode === 'aerial') { exitAerial(); return; }
  if (hud && !hud.outfitPopover.hidden) { hud.setOutfitPopover(false); }
}

function handleAction(action) {
  switch (action) {
    case 'map': openMap(); break;
    case 'search': openSearch(); break;
    case 'bike': handleSummonAction(); break;
    case 'bike-interact': handleInteractAction(); break;
    case 'aerial': toggleAerial(); break;
    case 'outfit-menu': hud?.toggleOutfitPopover(); break;
    case 'outfit-cycle': cycleOutfit(); break;
    case 'time': cycleTime(); break;
    case 'settings': openSettings(); break;
    case 'firstperson': toggleFirstPerson(); break;
    case 'photo': togglePhotoMode(); break;
    case 'home': goHome(); break;
    default: break;
  }
}

function requestJump() {
  if (!app.ready || anyModalOpen()) return;
  if (controller.mode === 'roam') jumpQueued = true;
  else if (controller.mode === 'aerial') hud.toast('航拍模式请用键盘 Space / C 升降');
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
      if (controller.mode === 'roam') jumpQueued = true;
      e.preventDefault();
      break;
    case 'KeyQ': case 'KeyE':
    case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown':
      keys.add(e.code);
      e.preventDefault();
      break;
    case 'KeyC':
      if (!e.repeat && controller.mode === 'roam') cycleOutfit();
      break;
    case 'KeyV':
      if (!e.repeat) toggleFirstPerson();
      break;
    case 'KeyF':
      if (!e.repeat) handleInteractAction();
      break;
    case 'KeyB':
      if (!e.repeat) handleSummonAction();
      break;
    case 'KeyR':
      if (!e.repeat && app.ridingBike) bikeManager.playBell();
      break;
    case 'KeyM':
      if (!e.repeat) openMap();
      break;
    case 'Slash':
      if (!e.repeat) { e.preventDefault(); openSearch(); }
      break;
    case 'KeyG':
      if (!e.repeat) toggleAerial();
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
  return {
    forward, strafe, run, turn, lookY,
    ascend: keys.has('Space') ? 1 : 0,
    descend: (keys.has('KeyC') || keys.has('ControlLeft') || keys.has('ControlRight')) ? 1 : 0,
    jumpPressed: jumpQueued,
  };
}

function bindCanvasEvents() {
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !app.ready || anyModalOpen()) return;
    e.preventDefault();
    try { canvas.focus({ preventScroll: true }); } catch { /* ignore */ }
    pointerDrag = {
      pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
      lastX: e.clientX, lastY: e.clientY, moved: false,
    };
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
    const drag = pointerDrag;
    pointerDrag = null;
    canvas.classList.remove('is-dragging');
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    controller.endDrag();
    if (!drag.moved) handleCanvasClick(e);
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

function handleCanvasClick(e) {
  if (controller.mode !== 'aerial') return; // 地面漫游单击绝不瞬移
  const rect = canvas.getBoundingClientRect();
  const ndc = {
    x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
    y: -((e.clientY - rect.top) / rect.height) * 2 + 1,
  };
  if (controller.setAerialTargetFromScreen(ndc, camera)) {
    hud.toast('航拍目标已定位到点击区域');
  }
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

  const input = getControlInput();
  const mode = controller.mode;

  if (mode === 'roam') {
    if (app.ridingBike) {
      stepBike(app.bikeState, {
        forward: input.forward, steer: input.strafe, run: input.run, jumpPressed: input.jumpPressed,
      }, dt, collision, elevation);
      if (app.bikeState.jumped) {
        effects.spawnJumpBurst(app.bikeState.x, app.bikeState.y, app.bikeState.z + 0.12, 0x83f4ff, false);
      }
      app.player.x = app.bikeState.x;
      app.player.y = app.bikeState.y;
      app.player.z = app.bikeState.z;
      app.player.heading = app.bikeState.heading;
      app.player.vx = Math.sin(app.bikeState.heading) * app.bikeState.speed;
      app.player.vy = Math.cos(app.bikeState.heading) * app.bikeState.speed;
      app.player.vz = app.bikeState.vz;
      app.player.onGround = app.bikeState.onGround;
      app.player.jumpCount = app.bikeState.jumpCount;
      app.player.actualSpeed = Math.abs(app.bikeState.speed);
      bikeManager.syncRiding(app.bikeState);
      app.mountBlend = Math.min(1, app.mountBlend + dt / 0.26);
    } else {
      stepWalk(app.player, {
        forward: input.forward, strafe: input.strafe, run: input.run,
        yaw: controller.yaw, jumpPressed: input.jumpPressed,
      }, dt, collision, elevation);
      app.mountBlend = 1;
      if (app.player.jumped) {
        effects.spawnJumpBurst(app.player.x, app.player.y, app.player.z + 0.05,
          app.player.doubleJumped ? 0x79f5ff : 0xd6f1ff, app.player.doubleJumped);
      }
    }
    jumpQueued = false;

    const riding = Boolean(app.ridingBike);
    const groundZ = elevation.sample(app.player.x, app.player.y);
    avatar.setTransform(app.player.x, app.player.y, app.player.z, app.player.heading, riding, riding ? app.bikeState.lean : 0);
    avatar.setShadow(app.player.x, app.player.y, groundZ, Math.max(0, app.player.z - groundZ));
    avatar.update(dt, {
      speed: riding ? Math.abs(app.bikeState.speed) : app.player.actualSpeed,
      moving: riding ? Math.abs(app.bikeState.speed) > 0.25 : app.player.actualSpeed > 0.25,
      running: riding ? app.bikeState.boosting : app.player.run,
      onGround: riding ? app.bikeState.onGround : app.player.onGround,
      vz: riding ? app.bikeState.vz : app.player.vz,
      jumpCount: riding ? app.bikeState.jumpCount : app.player.jumpCount,
      riding,
      steer: app.bikeState.steer,
      crankAngle: app.bikeState.crankAngle,
      mountBlend: app.mountBlend,
    });

    if (!riding) {
      const near = bikeManager.findNearestParked(app.player.x, app.player.y, 3.8);
      app.nearbyBike = near?.bike ?? null;
      bikeManager.setSelected(near?.bike ?? null);
    } else {
      app.nearbyBike = null;
      bikeManager.setSelected(null);
    }
  } else {
    // 航拍保留地面角色；室内隐藏角色。二者都停止地面物理。
    jumpQueued = false;
    app.nearbyBike = null;
    bikeManager.setSelected(null);
    const groundZ = elevation.sample(app.player.x, app.player.y);
    avatar.setTransform(app.player.x, app.player.y, app.player.z, app.player.heading, false);
    avatar.setShadow(app.player.x, app.player.y, groundZ, Math.max(0, app.player.z - groundZ));
    avatar.update(dt, { speed: 0, moving: false, running: false, onGround: true, riding: false });
  }

  controller.update(dt, {
    playerPos: app.player,
    riding: Boolean(app.ridingBike),
    bikeHeading: app.bikeState.heading,
    bikeSpeed: Math.abs(app.bikeState.speed),
    input,
  });
  app.mode = controller.mode;

  if (app.viewMode !== controller.viewMode) {
    app.viewMode = controller.viewMode;
    hud.setFirstPerson(app.viewMode);
  }
  const hideAvatar = app.mode === 'indoor' || (app.mode === 'roam' && controller.firstBlend > 0.42);
  if (avatar.firstPersonHidden !== hideAvatar) avatar.setFirstPerson(hideAvatar);

  if (app.ridingBike) hud.updateBikeHUD(app.bikeState);

  const showPrompt = app.mode === 'roam' && !app.ridingBike && Boolean(app.nearbyBike) && !anyModalOpen();
  if (showPrompt !== lastPromptVisible) {
    lastPromptVisible = showPrompt;
    hud.setBikePrompt(showPrompt);
  }

  if (app.mode !== 'indoor' && now >= nextZoneAt) {
    nextZoneAt = now + 180;
    const zone = index.zoneFor(app.player.x, app.player.y);
    if (zone !== app.currentZone) {
      app.currentZone = zone;
      hud.updateZone(zone);
    }
  }

  effects.update(dt);
  bikeManager.update(dt, camera);
  renderer.present(camera, {
    dynamic: true,
    indoor: app.mode === 'indoor',
    aerial: app.mode === 'aerial',
  });

  if (!app.photoHidden && app.mode === 'roam') {
    minimap.update(app.player, controller, initial);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!booted) return;
  if (anyModalOpen()) {
    lastTime = now;
    return;
  }
  tick(now, false);
}

function getPublicState() {
  const ctrl = controller;
  const mode = ctrl?.mode ?? app.mode;
  const riding = Boolean(app.ridingBike);
  const posSource = riding ? app.bikeState : app.player;
  let yaw = ctrl?.yaw ?? SPAWN_POINT.yaw;
  let pitch = ctrl?.pitch ?? SPAWN_POINT.pitch;
  let zoom = ctrl?.zoomCurrent ?? SPAWN_POINT.zoom;
  if (mode === 'aerial' && ctrl) {
    yaw = ctrl.aerial.yaw;
    pitch = ctrl.aerial.pitch;
    zoom = ctrl.aerial.distance;
  }
  const velocity = riding
    ? [Math.sin(app.bikeState.heading) * app.bikeState.speed, Math.cos(app.bikeState.heading) * app.bikeState.speed, app.bikeState.vz]
    : [app.player.vx, app.player.vy, app.player.vz];
  return {
    ready: app.ready,
    mode,
    viewMode: ctrl?.viewMode ?? app.viewMode,
    position: [posSource.x, posSource.y, posSource.z],
    velocity,
    yaw,
    pitch,
    zoom,
    onGround: riding ? app.bikeState.onGround : app.player.onGround,
    jumpCount: riding ? app.bikeState.jumpCount : app.player.jumpCount,
    ridingBike: riding,
    speedKmh: riding ? Math.abs(app.bikeState.speed) * 3.6 : Math.hypot(app.player.vx, app.player.vy) * 3.6,
    nearbyBike: Boolean(app.nearbyBike),
    bikeStationCount: bikeManager?.stations.length ?? 0,
    currentZone: app.currentZone,
    timeOfDay: app.timeOfDay,
    activity: app.activity,
    outfit: app.outfit,
    fullMapOpen: fullMap?.isOpen ?? false,
    hudHidden: app.photoHidden,
    frameCount: app.frameCount,
    bootError: app.bootError,
    renderStats: renderer?.getStats?.() ?? null,
  };
}

async function boot() {
  canvas = $('campus-canvas');
  hud = new Hud({
    onAction: action => handleAction(action),
    onOutfit: id => setOutfit(id),
    onIndoorControl: control => changeIndoor(control),
    onJump: () => requestJump(),
    onPhotoExit: () => exitPhotoMode(),
  });
  hud.setProgress(0.012, '读取 Hi-CHD 资产清单');
  loader = new AssetLoader(null, (fraction, label) => hud.setProgress(fraction, label));

  core = await loader.loadCore();
  hud.setProgress(0.185, '构建建筑碰撞、高程与室内索引');
  await nextFrame();

  collision = createCollisionWorld(core.meta.data);
  elevation = createElevationField(core.meta.data);
  index = createCampusIndex(core.meta);
  hud.setProgress(0.205, '搭建三维校园');
  await nextFrame();

  renderer = new CampusRenderer(canvas, loader, core);
  await renderer.init((fraction, label) => hud.setProgress(0.21 + fraction * 0.72, label));
  hud.setProgress(0.94, '载入 7MA 小蓝车、方块人与 HUD');
  await nextFrame();

  camera = renderer.camera;
  controller = new CameraController(camera, { elevation, bounds: index.mapModel.bounds });
  controller.setSensitivity(app.sensitivity);
  controller.setRoamPose({ yaw: SPAWN_POINT.yaw, pitch: SPAWN_POINT.pitch, zoom: SPAWN_POINT.zoom });

  avatar = new BlockAvatar(renderer.scene);
  bikeManager = new Bike7maManager(renderer.scene, collision, elevation);
  effects = new TeleportEffectManager(renderer.scene);

  minimap = new Minimap($('minimap-canvas'), () => openMap());
  minimap.setModel(index.mapModel, bikeManager.getStations());

  fullMap = new FullMapModal({
    index,
    callbacks: {
      onTeleport: info => teleportTo(info),
      onEnterIndoor: (key, opts) => enterBuilding(key, opts),
      onClose: handleModalClosed,
    },
  });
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
      onActivity: id => setActivity(id, { announce: true }),
      onQuality: id => setQuality(id, { announce: true }),
      onSensitivity: value => setSensitivity(value, { announce: false }),
      onTheme: id => setThemeSetting(id, { announce: true }),
      onClose: handleModalClosed,
    },
  });
  syncMapStations();
  bindGlobalEvents();

  const spawnSafe = collision.findNearestSafeGround(SPAWN_POINT.x, SPAWN_POINT.y, 1.5) ?? { x: SPAWN_POINT.x, y: SPAWN_POINT.y };
  const spawnZ = elevation.sample(spawnSafe.x, spawnSafe.y);
  app.player = createPlayerState(spawnSafe.x, spawnSafe.y, spawnZ, SPAWN_POINT.yaw);
  app.mode = 'roam';
  app.viewMode = 'third';

  renderer.setQuality(app.quality);
  renderer.setTimeOfDay(app.timeOfDay);
  renderer.setActivity(activityPreset(app.activity).mask);
  bikeManager.setNight(false);
  avatar.setOutfit(app.outfit);
  hud.renderOutfits(app.outfit);
  hud.setFirstPerson('third');
  hud.setTimeLabel('白天');
  settings.setState({
    time: app.timeOfDay, activity: app.activity, quality: app.quality,
    sensitivity: app.sensitivity, theme: app.themeSetting,
  });
  applyTheme();
  app.currentZone = index.zoneFor(app.player.x, app.player.y);
  hud.updateZone(app.currentZone);

  booted = true;
  lastTime = performance.now();
  tick(lastTime, true);
  app.ready = true;
  hud.setProgress(1, '已到达逸夫图书馆南广场');
  requestAnimationFrame(frame);
  setTimeout(() => hud.finishLoading(), 70);
}

window.__hiChd = Object.freeze({
  version: '0.1.0-alpha',
  getState: getPublicState,
});

boot().catch(error => {
  app.bootError = String(error?.stack || error?.message || error);
  console.error('[Hi-CHD] 启动失败', error);
  hud?.showLoadingError(error);
});
