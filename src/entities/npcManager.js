/**
 * CHU-World 多元活态校园人群与动态骑行车流系统（1000 名室外 NPC + 室内专属人群）。
 * - 室外步行中国学生 / 老师教授（戴眼镜持教案）/ 外国留学生（多肤色中英双语）
 * - 校园情侣（22 对并肩漫步） / 三五成群干饭小队（22 队 + 接龙气泡）
 * - 操场运动健将（慢跑/热身） / 小白 8 站候车师生
 * - 120 名骑共享单车与电动单车的师生、25 辆巡航汽车
 * - 严格避开草丛花坛（collision.isInGrass），彻底修复 21A 同学站进草丛
 * - <= 60m 每帧实时骨骼动画（传 walkRefSpeed: 1.45 彻底告别飘着走）
 * - 室内专属人群（图书馆/食堂/教学楼/明远创客咖啡）
 * - 支持玩家-NPC 柔性分离碰撞与多轮对话卡片互动
 */
import * as THREE from 'three';
import { LIBRARY_DESKS, LUCKIN, luckinPoint, SHUTTLE_STOPS } from '../world/constants.js';
import { isInSunkenPitWorld, sunkenUvToWorld } from '../world/sunkenMarket.js';
import { roomPoint } from '../world/campusIndex.js';
import {
  OUTFIT_CONFIGS,
  SEATED_HIP_HEIGHT,
  createFarNpcProxyGeometry,
  createStylizedCharacter,
} from './stylizedCharacter.js';
import { buildCanteenSeatRegistry } from '../world/canteenSeats.js';
import { isPointOnCorridorDeck } from '../world/mingyuanCorridorCurve.js';
import { CampusWalkGraph, WALK_ANCHOR_ROUTES, pointSafeForWalkEdge, walkRoadKind } from './campusWalkGraph.js';
import {
  IndoorNavGrid,
  NpcSpatialHash,
  buildNpcPortals,
  findNearestPortalForSite,
  isOutdoorPointForbidden,
  stepIndoorNpcMove,
  stepOutdoorNpcMove,
} from './npcNavigation.js';
import {
  CAR_CATALOG,
  EBIKE_CATALOG,
  createCatalogCarMesh,
  createCatalogEbikeMesh,
  getCatalogCarDriverFit,
} from './vehicleCatalog.js';
import {
  SHUTTLE_COS_ALIGHT_LINES,
  SHUTTLE_COS_BOARD_LINES,
  createNpcPersistentProfile,
  knockLine,
  getBumpLine,
  getNpcDialogue,
  getSquadChain,
  pickHijackLine,
  resolveSchedulePhase,
} from './npcDialogues.js';

const CLASS_START_MINUTES = 8 * 60 + 30;  // 08:30
const CLASS_END_MINUTES = 20 * 60 + 35;   // 20:35

export function isClassTimeMinutes(minutes = 540) {
  const m = ((Number(minutes) % 1440) + 1440) % 1440;
  return m >= CLASS_START_MINUTES && m <= CLASS_END_MINUTES;
}

function isRoomHavingClass(siteId, level, idx) {
  const key = `cls|${siteId}|${level}|${idx}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 2 === 0;
}

const STUDENT_PALETTES = [
  { top: 0x3b6ea5, accent: 0xf0f4f8, pants: 0x2c3645, hair: 0x231f1e, hairStyle: 'short', backpack: 0x243b55 },
  { top: 0xd8a790, accent: 0xfaf5f0, pants: 0x4b4440, hair: 0x3e2c24, hairStyle: 'ponytail', backpack: 0x996a56 },
  { top: 0x5c8f7a, accent: 0xeef4f0, pants: 0x374149, hair: 0x252221, hairStyle: 'bob', backpack: 0x3b594d },
  { top: 0xe6dcc8, accent: 0xbf7d4b, pants: 0x50463c, hair: 0x3a2b22, hairStyle: 'side', backpack: 0x8f6642 },
  { top: 0x53638a, accent: 0xf5f7fc, pants: 0x252d3c, hair: 0x1e1d1c, hairStyle: 'short', backpack: 0x29324a },
  { top: 0xc26e68, accent: 0xf8f0ee, pants: 0x353c48, hair: 0x332420, hairStyle: 'ponytail', backpack: 0x7d4540 },
  { top: 0x7f8fa6, accent: 0xffffff, pants: 0x2f3640, hair: 0x2a2422, hairStyle: 'bob', backpack: 0x485460 },
  { top: 0x4a7ab8, accent: 0xfafcff, pants: 0x243147, hair: 0x221f1e, hairStyle: 'side', backpack: 0x1f3c66 },
  { top: 0xe8b44c, accent: 0xfffaf0, pants: 0x3a3f4a, hair: 0x2b221e, hairStyle: 'short', backpack: 0x9e7123 },
  { top: 0x7d6b99, accent: 0xf6f3fa, pants: 0x2d303c, hair: 0x241f20, hairStyle: 'ponytail', backpack: 0x4e3e66 },
  { top: 0x458b74, accent: 0xf2faf7, pants: 0x2f383d, hair: 0x25211f, hairStyle: 'side', backpack: 0x285446 },
  { top: 0xd980a2, accent: 0xfff5f8, pants: 0x3c4354, hair: 0x362822, hairStyle: 'bob', backpack: 0x8f4e68 },
];

const TEACHER_PALETTES = [
  { top: 0x2c3e55, accent: 0xeef2f7, inner: 0xffffff, pants: 0x1f2630, hair: 0x2b2a29, hairStyle: 'side', hasGlasses: true, propHand: 'book', hasBackpack: false },
  { top: 0x5c4f45, accent: 0xf4eee6, inner: 0xfbf8f2, pants: 0x2d2926, hair: 0x4a4745, hairStyle: 'short', hasGlasses: true, propHand: 'book', hasBackpack: false },
  { top: 0x394b59, accent: 0xdce6ee, inner: 0xffffff, pants: 0x252c33, hair: 0x332e2c, hairStyle: 'bob', hasGlasses: true, propHand: 'book', hasBackpack: false },
  { top: 0x6e4b45, accent: 0xf7efe9, inner: 0xfaf6f2, pants: 0x2e2a2c, hair: 0x2a2422, hairStyle: 'ponytail', hasGlasses: true, propHand: 'book', hasBackpack: false },
];

const INTL_APPEARANCES = [
  { skin: 0xfde2cc, hair: 0xd8b16a, top: 0x3f7b9e, hairStyle: 'side' },
  { skin: 0x8d5a3b, hair: 0x1a1512, top: 0xd46a43, hairStyle: 'short' },
  { skin: 0xc9966f, hair: 0x221a16, top: 0x2f8564, hairStyle: 'short' },
  { skin: 0xf9dfc9, hair: 0xa64e2e, top: 0x56648f, hairStyle: 'ponytail' },
  { skin: 0x6b4226, hair: 0x161210, top: 0xebc24f, hairStyle: 'short' },
  { skin: 0xe3b896, hair: 0x3a281d, top: 0xa3485a, hairStyle: 'bob' },
];

const ATHLETE_PALETTES = [
  { top: 0x1f82c9, accent: 0xffffff, pants: 0x1f2836, hairStyle: 'short', hasBackpack: false },
  { top: 0xe05248, accent: 0xfff5f4, pants: 0x22262f, hairStyle: 'ponytail', hasBackpack: false },
  { top: 0x22a67a, accent: 0xf4fffa, pants: 0x1e2828, hairStyle: 'side', hasBackpack: false },
  { top: 0xf0a629, accent: 0xffffff, pants: 0x262930, hairStyle: 'short', hasBackpack: false },
];

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeAngle(a) {
  let d = (a + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
}

// x/y 用于校内片区检索，跑道中心和旋转按 [555] / [561] 塑胶面实测，避开偏置的看台。
const SPORTS_TRACKS = [
  { x: -722, y: -111.4, cx: -714.615, cy: -114.271, angle: -0.00649, radius: 42, count: 32 },
  { x: 729.5, y: 256.7, cx: 729.509, cy: 256.66, angle: -0.07318, radius: 41.5, count: 24 },
];

function trackPoint(track, lane, k) {
  // 两条 84.4m 直道连接半圆弯道。沿弧长均分起点，避免用椭圆穿过足球场草皮。
  const straight = 84.4;
  const radius = track.radius + lane * 2.2;
  const halfLap = straight + Math.PI * radius;
  const distance = (k / track.count) * 2 * halfLap;
  const sign = distance < halfLap ? 1 : -1;
  const d = distance % halfLap;
  const turn = Math.max(0, d - straight) / radius;
  const u = sign * radius * Math.cos(turn);
  const v = sign * (Math.min(d, straight) - straight / 2 + radius * Math.sin(turn));
  const cos = Math.cos(track.angle), sin = Math.sin(track.angle);
  return [track.cx + u * cos - v * sin, track.cy + u * sin + v * cos];
}

function classifyDialogueTopic(x, y) {
  if (Math.hypot(x + 121.5, y + 71.8) < 16) return 'cafe';
  if (Math.hypot(x + 145, y + 95) < 42) return 'lake';
  if (Math.hypot(x + 3, y - 40) < 68) return 'library';
  if (x > -280 && x < -120 && y > 130 && y < 260) return 'bridge';
  if (x < -1080 && y > 40 && y < 170) return 'dorm21';
  if (x > 370 && x < 480 && y > 260 && y < 400) return 'commercial';
  if ((x < -960 && y < -90 && y > -210)
    || SPORTS_TRACKS.some(sp => Math.hypot(x - sp.x, y - sp.y) < 95)) return 'sports';
  if (Math.hypot(x - 507, y - 75) < 62) return 'dining_shuhui';
  if (Math.hypot(x + 502, y - 85) < 62) return 'dining_zilan';
  if (Math.hypot(x + 892, y - 122) < 62) return 'dining_caiqin';
  if (Math.hypot(x - 385, y - 410) < 62) return 'dining_tianxingjian';
  if ((x > -560 && x < -100 && y > -210 && y < 150)) return 'teaching';
  return 'general';
}

function diningTopicForSite(siteId) {
  if (siteId === 'FOOD1') return 'dining_shuhui';
  if (siteId === 'FOOD2') return 'dining_zilan';
  if (siteId === 'FOOD3') return 'dining_caiqin';
  if (siteId === 'FOOD4') return 'dining_tianxingjian';
  return 'dining';
}

const ACTION_LABELS = {
  walk: '校园漫步',
  order: '排队点菜',
  eat: '坐下吃饭',
  phone: '玩手机',
  study: '专注自习',
  sleep: '趴桌打盹',
  discuss: '小声讨论',
  class: '认真听课',
  shop: '逛店挑东西',
  glasses: '配眼镜试戴',
  haircut: '理发剪头发',
  coffee: '喝咖啡小憩',
  wait: '候车中',
};

const ACTION_BUBBLE_LINES = {
  order: ['阿姨，我要一份番茄炒蛋加鸡腿！', '这个菜看着好香，帮我多打一勺米饭～', '今天排队挺快的，点个黄焖鸡吧！', '要微辣多葱花，谢谢阿姨！'],
  eat: ['刚打的饭趁热吃，味道不错！', '今天食堂这道菜真下饭～', '吃饱喝足才有力气继续学习。'],
  phone: ['刷会儿校园墙，看看有没有二手书出。', '回个室友消息，等会儿一起回宿舍。', '查一下下节课教室在哪个区。', '看看小红书上附近有什么好吃的。'],
  study: ['再把这一章重点公式推导一遍。', '整理一下今天记的课堂笔记。', '快期中了，抓紧把真题刷完。'],
  sleep: ['早八太困了，趴桌子眯十分钟…', 'Zzz…下课记得叫我一声。', '午休补个小觉，下午继续满血。'],
  discuss: ['我觉得这个题用能量法算更快！', '等会儿小组汇报谁来翻 PPT 呀？', '周末要不要去 1951 逛一逛？', '这一块逻辑咱们再对一下。'],
  class: ['老师这个案例讲得挺清晰的。', '赶紧把黑板上的推导拍下来！', '嗯，这里好像是期末重点。'],
  shop: ['看看店里有没有喜欢的零食和小玩意～', '逛一圈挑点日用品带回宿舍。', '这件文创周边还挺好看的！'],
  glasses: ['试试这副黑框眼镜，显脸小不？', '我感觉右眼度数好像又涨了五十度…', '帮我看看镜架戴着稳不稳。'],
  haircut: ['师傅，两边稍微剪短一点，刘海别剪太齐！', '换个清爽发型迎接新学期～', '前面帮我打薄一点就行，谢谢！'],
  coffee: ['来杯冰美式续命，准备肝一下午代码。', '这杯拿铁拉花真漂亮，香气好足。', '喝口热咖啡歇口气再继续。'],
};

function defaultPropsForAction(action, fallbackDeskProp = null) {
  switch (action) {
    case 'eat': return { handProp: null, deskProp: 'mealTray', seated: true };
    case 'phone': return { handProp: 'phone', deskProp: fallbackDeskProp };
    case 'study':
    case 'class': return { handProp: null, deskProp: fallbackDeskProp || 'openBook', seated: true };
    case 'sleep': return { handProp: null, deskProp: fallbackDeskProp, seated: true };
    case 'coffee': return { handProp: 'cup', deskProp: null };
    case 'haircut': return { handProp: null, deskProp: null, seated: true };
    case 'order':
    case 'shop':
    case 'glasses':
    case 'discuss':
    case 'walk':
    default: return { handProp: null, deskProp: null };
  }
}

const HIJACK_CHASE_MAX_DIST = 68;   // R5-EX2 / Bugfix：配合 4 秒保护期微调追逐距离
const HIJACK_CHASE_MAX_TIME = 15.0; // R5-EX2 / Bugfix：配合 4 秒免反抢保护期提供充足追逐博弈时长
const HIJACK_CHASE_GIVEUP_GAP = 55; // R5-EX2：甩开距离上限
const HIJACK_RECLAIM_GRACE_SECONDS = 4.0; // Bugfix：主角抢车后前 4 秒内不可被其他 NPC 反抢
const HIJACK_RECLAIM_MAX_SPEED = 5.5; // R6-EX1：车辆低于此速度（m/s）或停靠时可被追上夺回
const HIJACK_RECLAIM_RANGE_BY_KIND = Object.freeze({
  bike: 1.65,
  car: 2.25,
  shuttle: 2.75,
});

export class NpcManager {
  constructor(scene, data, collision, elevation, options = {}) {
    this.scene = scene;
    this.data = data;
    this.collision = collision;
    this.elevation = elevation;
    this.renderer = options.renderer ?? null;
    this._indoorManager = options.indoorManager ?? null;
    this._dormClassroom = options.dormClassroom ?? null;
    this.canteenSeatRegistry = buildCanteenSeatRegistry(options.metaItems ?? null);
    this.npcPortals = buildNpcPortals(this._indoorManager);
    this.walkGraph = new CampusWalkGraph(data, collision, elevation);
    this._spatialHash = new NpcSpatialHash(16);
    this._neighborBuf = [];
    this.quality = 'normal';
    this._lodDistances = { t0: 38, t1: 85, t2: 145 };
    this._indoorNavGrid = null;
    this._indoorFloorZ = 0;
    this.rng = mulberry32(20261223);
    this._reacting = new Set();
    this._knockRng = mulberry32(20261229);
    this._reactionBag = [];
    this._recentKnockLines = [];
    this.npcs = [];
    this.cyclists = [];
    this.carDrivers = [];
    this._tempChaseNpcs = [];
    this.indoorNpcs = [];
    this._keptOutdoor = [];
    this._entryFrustum = new THREE.Frustum();
    this._entryMatrix = new THREE.Matrix4();
    this._entryBody = new THREE.Sphere(new THREE.Vector3(), 1);
    this._projVec = new THREE.Vector3();
    this._proxyMat4 = new THREE.Matrix4();
    this._proxyPos = new THREE.Vector3();
    this._proxyQuat = new THREE.Quaternion();
    this._proxyEuler = new THREE.Euler();
    this._proxyScale = new THREE.Vector3(1, 1, 1);
    this._proxyColor = new THREE.Color();
    this._farProxyMesh = null;
    this._farProxyGeo = null;
    this._farProxyMat = null;
    if (this.scene) {
      this._farProxyGeo = createFarNpcProxyGeometry();
      this._farProxyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      this._farProxyMesh = new THREE.InstancedMesh(this._farProxyGeo, this._farProxyMat, 1050);
      this._farProxyMesh.name = 'CHU-World 远景NPC单批代理';
      this._farProxyMesh.frustumCulled = false;
      this._farProxyMesh.count = 0;
      this._farProxyMesh.visible = true;
      this.scene.add(this._farProxyMesh);
    }
    this._activeBubbles = [];
    this._usedHijackLines = new Set();
    this._vehicleObstacleProvider = null;
    this._hijackReclaimHandler = null;
    this.frameTick = 0;
    this.visibleCount = 0;
    this.lodStats = { near: 0, mid: 0, far: 0, culled: 0 };
    this._outdoorVisible = true;
    this._indoorMode = false;
    this._shuttleProvider = null;
    this._context = { timeOfDay: 'day', weather: 'clear', clockMinutes: 540 };
    this._lastSchedulePhase = resolveSchedulePhase(540);
    this._lastPlayerPos = null;
    this._currentIndoorArgs = null;
    this._customCount = Number.isFinite(options.count) ? options.count : null;
    this._spawnAll();
  }

  setIndoorManager(indoorManager) {
    this._indoorManager = indoorManager ?? null;
    this.npcPortals = buildNpcPortals(this._indoorManager);
  }

  setDormClassroom(dormClassroom) {
    this._dormClassroom = dormClassroom ?? null;
  }

  setCanteenMetaItems(metaItems) {
    this.canteenSeatRegistry = buildCanteenSeatRegistry(metaItems ?? null);
  }

  /** Round 7/8 Bugfix (#8)：画质联动四级距离 LOD 档位（正常画质 0–38 / 38–85 / 85–145 / >145m）。 */
  setQuality(quality = 'normal') {
    this.quality = quality === 'low' ? 'low' : quality === 'high' ? 'high' : 'normal';
    if (this.quality === 'low') this._lodDistances = { t0: 28, t1: 64, t2: 110 };
    else if (this.quality === 'high') this._lodDistances = { t0: 48, t1: 105, t2: 180 };
    else this._lodDistances = { t0: 38, t1: 85, t2: 145 };
  }

  _bindNpcToGraphEdge(npc, edge, rng = this.rng, accept = null) {
    if (!npc || !edge) return false;
    const sample = this.walkGraph.samplePointOnEdge(edge, rng);
    if (accept && !accept(sample.x, sample.y)) return false;
    npc.x = sample.x;
    npc.y = sample.y;
    npc.z = this.elevation?.sample?.(sample.x, sample.y, 0) ?? 0;
    npc.heading = sample.heading;
    npc.graphEdge = edge;
    npc.graphToNode = sample.toNode;
    npc.graphDirX = sample.dirX;
    npc.graphDirY = sample.dirY;
    npc.graphLatOff = sample.latOff;
    npc.topic = classifyDialogueTopic(npc.x, npc.y);
    return true;
  }

  setContext({ timeOfDay, weather, clockMinutes } = {}) {
    if (timeOfDay) this._context.timeOfDay = timeOfDay;
    if (weather) this._context.weather = weather;
    if (Number.isFinite(clockMinutes)) {
      const prevClass = isClassTimeMinutes(this._context.clockMinutes);
      this._context.clockMinutes = clockMinutes;
      const nextClass = isClassTimeMinutes(clockMinutes);
      const nextPhase = resolveSchedulePhase(clockMinutes);
      if (nextPhase !== this._lastSchedulePhase) {
        this._lastSchedulePhase = nextPhase;
        this._onSchedulePhaseChange(nextPhase);
      }
      // 在教学楼室内跨过 08:30 / 20:35 时实时切换教室上课师生！
      if (this._indoorMode && prevClass !== nextClass && this._currentIndoorArgs && /^(W[MXH]|WT)/.test(this._currentIndoorArgs.siteId)) {
        const a = this._currentIndoorArgs;
        this.setIndoorScene(a.siteId, a.floor, a.site, a.rooms);
      }
    }
  }

  /**
   * Round 7/8 Bugfix (#6)：时段变化时仅更新全员活动与对话上下文，彻底根治单点瞬移 1951 扎堆灾难；
   * 仅对极少数视距外（>120m）自由步行者在严格受 60m×60m 网格上限（<=10 人）与热区限流约束下，
   * 绑定至目标片区真实路网图的合法边（绝不留数百米外旧路线撞墙！）。
   */
  _onSchedulePhaseChange(phase) {
    for (const npc of this._reacting) this._finishKnock(npc);
    const zoneAnchors = {
      teaching:   [{ x: -232, y: 34 }, { x: -252, y: 68 }, { x: -162, y: -32 }, { x: -495, y: -62 }],
      canteen:    [{ x: 472, y: 36 }, { x: -502, y: 42 }, { x: -895, y: 74 }, { x: 382, y: 382 }],
      library:    [{ x: -8, y: 44 }, { x: 24, y: 36 }],
      sports:     SPORTS_TRACKS,
      lake:       [{ x: -128, y: -88 }, { x: -105, y: -98 }],
      commercial: [{ x: 422, y: 320 }],
      dorm:       [{ x: -1148, y: 112 }, { x: 465, y: 168 }, { x: -660, y: 110 }],
    };
    const cellCounts = new Map();
    let count1951 = 0;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const ck = `${Math.floor(n.x / 60)},${Math.floor(n.y / 60)}`;
      cellCounts.set(ck, (cellCounts.get(ck) ?? 0) + 1);
      if (Math.hypot(n.x - 420, n.y - 325) <= 55) count1951++;
    }
    const pPos = this._lastPlayerPos;
    let relocated = 0;
    const maxRelocate = 18;
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (!npc.profile?.schedule) continue;
      if (npc.behavior === 'cycle' || npc.behavior === 'follow' || npc.behavior === 'riding_shuttle' || npc.behavior === 'yanked' || npc.behavior === 'chase_hijacker' || npc.behavior === 'reclaiming') continue;
      const plan = npc.profile.schedule[phase];
      if (!plan) continue;
      npc.activity = plan.label || npc.activity;
      // 专属跑道是闭环，不能在作息切换时被重新绑定到楼前的普通路网。
      if (relocated >= maxRelocate || npc.behavior !== 'walk' || npc.trackRunner || npc.z < -2.0) continue;
      const pool = zoneAnchors[plan.zone];
      if (!pool?.length) continue;
      const chosen = pool[i % pool.length];
      const distPlayer = pPos ? Math.hypot(pPos.x - npc.x, pPos.y - npc.y) : 999;
      if (distPlayer <= 120) continue;
      const hasQuota = (ex, ey, ck = `${Math.floor(ex / 60)},${Math.floor(ey / 60)}`) => {
        if ((cellCounts.get(ck) ?? 0) >= 10) return false;
        if (Math.hypot(ex - 420, ey - 325) <= 55 && count1951 >= 12) return false;
        return true;
      };
      const edge = this.walkGraph.findNearestEdge(chosen.x, chosen.y, plan.zone === 'sports' ? 130 : 75, hasQuota);
      if (!edge) continue;
      const oldCk = `${Math.floor(npc.x / 60)},${Math.floor(npc.y / 60)}`;
      const was1951 = Math.hypot(npc.x - 420, npc.y - 325) <= 55;
      if (this._bindNpcToGraphEdge(npc, edge, this.rng, hasQuota)) {
        cellCounts.set(oldCk, Math.max(0, (cellCounts.get(oldCk) ?? 1) - 1));
        if (was1951) count1951 = Math.max(0, count1951 - 1);
        const newCk = `${Math.floor(npc.x / 60)},${Math.floor(npc.y / 60)}`;
        cellCounts.set(newCk, (cellCounts.get(newCk) ?? 0) + 1);
        if (Math.hypot(npc.x - 420, npc.y - 325) <= 55) count1951++;
        relocated++;
      }
    }
  }

  getMovementStats(indoor = false) {
    const pool = indoor ? this.indoorNpcs : this.npcs;
    const total = pool.length;
    const moving = pool.filter(n => n.behavior === 'walk' || n.behavior === 'follow' || n.behavior === 'cycle' || n.behavior === 'itinerary').length;
    return { total, moving, stationary: total - moving, ratio: total ? moving / total : 0 };
  }

  /** 为 NPC 绑定循环多阶段活动轨迹（走动 → 到达停留执行动作 → 切换道具/姿势 → 前往下一站）。 */
  _assignItinerary(npc, steps, startIdx = 0, startPhase = 'move') {
    if (!npc || !Array.isArray(steps) || steps.length === 0) return npc;
    npc.behavior = 'itinerary';
    npc.itinerary = steps;
    npc.itineraryIdx = startIdx % steps.length;
    npc.itineraryPhase = startPhase;
    const cur = steps[npc.itineraryIdx];
    npc.itineraryTimer = startPhase === 'act' ? Math.max(1.5, (cur.duration ?? 6) * (0.35 + this.rng() * 0.65)) : 0;
    npc.itineraryAction = startPhase === 'act' ? (cur.action ?? 'discuss') : 'walk';
    npc.pauseTimer = 0;
    if (startPhase === 'act') {
      this._enterItineraryAction(npc, cur, true);
    } else {
      npc.seated = false;
      npc.character?.setActivityProps?.({ handProp: cur.walkHandProp ?? null, deskProp: null });
    }
    return npc;
  }

  _enterItineraryAction(npc, step, keepTimer = false) {
    const action = step.action ?? 'discuss';
    npc.itineraryPhase = 'act';
    npc.itineraryAction = action;
    if (!keepTimer) npc.itineraryTimer = Math.max(1.5, step.duration ?? (5 + this.rng() * 6));

    // Round 8 (U-11)：食堂就座必须持有真实餐椅锚点，绝不允许无椅悬空坐姿或双人重占
    let effectiveAction = action;
    let wantSeated = step.seated !== undefined ? Boolean(step.seated) : Boolean(defaultPropsForAction(action, step.deskProp ?? npc.deskProp ?? null).seated && step.allowSeat !== false);
    if (step.isCanteenSeat) {
      let seat = step.seatId ? this.canteenSeatRegistry?.claimSeat?.(step.seatId, npc.id) : null;
      if (!seat && step.siteId) {
        seat = this.canteenSeatRegistry?.claimFreeSeat?.(step.siteId, step.floorLevel ?? 1, npc.id, npc.x, npc.y, this._indoorFloorZ);
      }
      if (seat) {
        if (npc.boundSeatId && npc.boundSeatId !== seat.id) {
          this.canteenSeatRegistry?.releaseSeat?.(npc.boundSeatId, npc.id);
        }
        npc.boundSeatId = seat.id;
        npc.x = seat.x;
        npc.y = seat.y;
        npc.z = seat.zSeat - SEATED_HIP_HEIGHT;
        npc.heading = seat.heading;
        wantSeated = true;
        npc.character?.setDeskPropHeight?.(Math.max(0.62, Math.min(0.88, seat.tableZ - npc.z - 0.04)));
      } else {
        // 无空座时严禁触发坐姿，保持站立等待/走动
        wantSeated = false;
        effectiveAction = 'discuss';
        npc.itineraryAction = 'discuss';
      }
    } else {
      if (npc.boundSeatId) {
        this.canteenSeatRegistry?.releaseSeat?.(npc.boundSeatId, npc.id);
        npc.boundSeatId = null;
        if (this._indoorMode) npc.z = this._indoorFloorZ;
        npc.character?.setDeskPropHeight?.(0.72);
      }
      if (Number.isFinite(step.heading)) npc.heading = step.heading;
    }

    const defaults = defaultPropsForAction(effectiveAction, step.deskProp ?? npc.deskProp ?? null);
    npc.seated = wantSeated;
    const handProp = step.handProp !== undefined ? step.handProp : defaults.handProp;
    const deskProp = wantSeated ? (step.deskProp !== undefined ? step.deskProp : defaults.deskProp) : null;
    npc.character?.setActivityProps?.({
      handProp: handProp ?? null,
      deskProp: deskProp ?? null,
      hasHeadphones: step.hasHeadphones !== undefined ? Boolean(step.hasHeadphones) : undefined,
    });
    if (step.label || ACTION_LABELS[effectiveAction]) npc.activity = step.label || ACTION_LABELS[effectiveAction];
    if (step.line) {
      npc.line = step.line;
    } else if (ACTION_BUBBLE_LINES[effectiveAction] && this.rng() < 0.65) {
      const list = ACTION_BUBBLE_LINES[effectiveAction];
      npc.line = list[Math.floor(this.rng() * list.length)];
    }
  }

  _stepItinerary(npc, dt, distPlayer, fastOffscreen = false, indoor = this._indoorMode) {
    const steps = npc.itinerary;
    if (!steps?.length) return 0;
    const cur = steps[npc.itineraryIdx % steps.length];
    if (npc.itineraryPhase === 'act') {
      npc.itineraryTimer -= dt;
      if (!cur.isCanteenSeat && Number.isFinite(cur.heading)) {
        npc.heading += normalizeAngle(cur.heading - npc.heading) * (fastOffscreen ? 1 : Math.min(1, dt * 6));
      }
      if (npc.itineraryTimer <= 0) {
        npc.itineraryIdx = (npc.itineraryIdx + 1) % steps.length;
        const next = steps[npc.itineraryIdx];
        // 原地动作轮转（如同一座椅上吃饭↔玩手机、教室上课↔讨论↔自习）
        const distToNext = Math.hypot((next.x ?? npc.x) - npc.x, (next.y ?? npc.y) - npc.y);
        const sameSeat = Boolean(cur.isCanteenSeat && next.isCanteenSeat && cur.seatId && cur.seatId === next.seatId);
        if (sameSeat || distToNext < 0.45) {
          this._enterItineraryAction(npc, next);
        } else {
          if (npc.boundSeatId && (!next.isCanteenSeat || next.seatId !== npc.boundSeatId)) {
            this.canteenSeatRegistry?.releaseSeat?.(npc.boundSeatId, npc.id);
            npc.boundSeatId = null;
            if (indoor) npc.z = this._indoorFloorZ;
            npc.character?.setDeskPropHeight?.(0.72);
          }
          npc.itineraryPhase = 'move';
          npc.itineraryAction = 'walk';
          npc.seated = false;
          npc._indoorPath = null;
          npc._indoorPathIdx = 0;
          npc.character?.setActivityProps?.({ handProp: next.walkHandProp ?? null, deskProp: null });
          if (ACTION_LABELS.walk) npc.activity = ACTION_LABELS.walk;
        }
      }
      return 0;
    }

    // move 阶段：走向当前目标节点（室内走 2m 网格 A* + 避关门，室外走 stepOutdoorNpcMove 沿墙滑步 + 避水）
    const goalX = cur.x ?? npc.x;
    const goalY = cur.y ?? npc.y;
    const dist = Math.hypot(goalX - npc.x, goalY - npc.y);
    const arriveDist = cur.arriveDist ?? 0.55;
    if (dist <= arriveDist) {
      if (Number.isFinite(cur.z)) npc.z = cur.z;
      npc._indoorPath = null;
      this._enterItineraryAction(npc, cur);
      return 0;
    }
    if (!fastOffscreen && !cur.skipYield && distPlayer < 2.0) {
      return 0;
    }
    const spd = Math.max(0.75, cur.speed ?? npc.speed ?? 1.15);

    if (indoor) {
      if (!npc._indoorPath && this._indoorNavGrid) {
        const path = this._indoorNavGrid.findPath(npc.x, npc.y, goalX, goalY);
        npc._indoorPath = path && path.length ? path : [[goalX, goalY]];
        npc._indoorPathIdx = 0;
      }
      const wpList = npc._indoorPath ?? [[goalX, goalY]];
      const wp = wpList[Math.min(npc._indoorPathIdx ?? 0, wpList.length - 1)];
      const moveRes = stepIndoorNpcMove(npc, wp[0], wp[1], spd, dt, {
        navGrid: this._indoorNavGrid,
        collision: this.collision,
        floorZ: this._indoorFloorZ,
        fastOffscreen,
      });
      if (moveRes.arrived && wpList.length > 1 && (npc._indoorPathIdx ?? 0) < wpList.length - 1) {
        npc._indoorPathIdx = (npc._indoorPathIdx ?? 0) + 1;
      }
      if (moveRes.blocked) {
        npc._blockedTime = (npc._blockedTime ?? 0) + dt;
        if (npc._blockedTime > 1.5) {
          npc._blockedTime = 0;
          npc._indoorPath = null;
          npc.itineraryIdx = (npc.itineraryIdx + 1) % steps.length;
        }
        return 0;
      }
      npc._blockedTime = 0;
      return moveRes.speed;
    }

    if (cur.skipCollision || npc.z < -2.0) {
      const step = Math.min(dist, spd * dt);
      npc.x += ((goalX - npc.x) / dist) * step;
      npc.y += ((goalY - npc.y) / dist) * step;
      npc.heading += normalizeAngle(Math.atan2(goalX - npc.x, goalY - npc.y) - npc.heading) * (fastOffscreen ? 1 : Math.min(1, dt * 8));
      return step / Math.max(1e-4, dt);
    }

    const res = stepOutdoorNpcMove(npc, goalX, goalY, spd, dt, {
      collision: this.collision,
      isInSunkenPit: isInSunkenPitWorld,
      allowGrass: npc.role === 'athlete',
      fastOffscreen,
    });
    if (res.reroute) {
      npc.itineraryIdx = (npc.itineraryIdx + 1) % steps.length;
    }
    return res.speed;
  }

  _findSafePaved(x, y, margin = 0.95, avoidCrowd = false) {
    // Round 7/8 Bugfix (#5 / P2-31)：严格避开建筑(>=0.95m)、水域(>=1.15m)、明远折廊投影、草坪灌丛、车辆与 3D 护栏 BVH
    const isSpotClear = (cx, cy) => {
      if (isInSunkenPitWorld(cx, cy)) return false;
      if (isPointOnCorridorDeck(cx, cy, 2.35)) return false;
      if (avoidCrowd && this._spatialHash.query(cx, cy, 2.5, this._neighborBuf).length >= 5) return false;
      if (!this.collision) return true;
      if (this.collision.containsBuilding?.(cx, cy)) return false;
      if (this.collision.containsWater?.(cx, cy)) return false;
      if (this.collision.isInGrass?.(cx, cy, 0.45)) return false;
      if (!this.collision.isSafe?.(cx, cy, margin, { checkBushes: true, checkBikes: true })) return false;
      if (this.collision.bvh?.ready) {
        const gz = this.elevation?.sample?.(cx, cy, 0) ?? 0;
        const bRes = this.collision.bvh.resolveCapsule(cx, cy, gz, 0.40, 1.62, { indoor: false });
        if (bRes?.hit && Math.hypot(bRes.x - cx, bRes.y - cy) > 0.14) return false;
      }
      return true;
    };
    for (let r = 0; r <= 16; r += 1.3) {
      const steps = r === 0 ? 1 : 12;
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const cx = x + Math.cos(ang) * r;
        const cy = y + Math.sin(ang) * r;
        if (isSpotClear(cx, cy)) return { x: cx, y: cy };
      }
    }
    const fallback = this.collision?.findNearestSafeGround?.(x, y, margin);
    if (fallback && !this.collision?.containsWater?.(fallback.x, fallback.y) && !isInSunkenPitWorld(fallback.x, fallback.y) && !isPointOnCorridorDeck(fallback.x, fallback.y, 2.35)) {
      return { x: fallback.x, y: fallback.y };
    }
    return { x: -10, y: 36 };
  }

  _extractWalkRoutes() {
    const routes = [];
    const bikeRoutes = [];
    const features = this.data?.features ?? [];
    for (const f of features) {
      if (f?.geometry?.type !== 'LineString') continue;
      const hw = f.properties?.highway;
      const coords = f.geometry.coordinates;
      if (!coords || coords.length < 3) continue;
      if (coords.some(p => p[0] < -1260 || p[0] > 840 || p[1] < -265 || p[1] > 430)) continue;
      let len = 0;
      for (let i = 1; i < coords.length; i++) {
        len += Math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1]);
      }
      if (walkRoadKind(hw) === 'sidewalk' && len >= 28 && len <= 540) {
        routes.push(coords);
      }
      if (['residential', 'service', 'unclassified', 'tertiary', 'secondary'].includes(hw) && len >= 60 && len <= 900) {
        bikeRoutes.push(coords);
      }
    }

    const fallbackBikeRoutes = [
      [[-50, -10], [40, -10], [40, -180], [-50, -180]],
      [[-450, 0], [-140, 0], [-140, 10], [-450, 10]],
      [[50, 0], [440, 0], [440, 120], [440, 265]],
      [[-860, 48], [-470, 48], [-470, -40], [-860, -40]],
      [[440, -40], [790, -40]],
    ];

    // 按 100m×100m 空间网格均衡抽样全校 OSM 路网，确保每个角落都有路线（不再只取前 42 条）
    const pickSpreadRoutes = (list, maxCount) => {
      if (list.length <= maxCount) return list.slice();
      const buckets = new Map();
      for (const coords of list) {
        const mid = coords[Math.floor(coords.length * 0.5)];
        const key = `${Math.floor(mid[0] / 100)},${Math.floor(mid[1] / 100)}`;
        let arr = buckets.get(key);
        if (!arr) { arr = []; buckets.set(key, arr); }
        arr.push(coords);
      }
      const keys = [...buckets.keys()];
      const out = [];
      let round = 0;
      while (out.length < maxCount) {
        let added = 0;
        for (const k of keys) {
          const arr = buckets.get(k);
          if (round < arr.length) {
            out.push(arr[round]);
            added++;
            if (out.length >= maxCount) break;
          }
        }
        if (!added) break;
        round++;
      }
      return out;
    };

    const spreadWalk = pickSpreadRoutes(routes, 180);
    const spreadBike = pickSpreadRoutes(bikeRoutes, 84);

    return {
      walkRoutes: [...WALK_ANCHOR_ROUTES, ...spreadWalk],
      bikeRoutes: spreadBike.length ? spreadBike : fallbackBikeRoutes,
    };
  }

  _buildCharacterCfg(role, index) {
    if (role === 'driver') {
      return { ...OUTFIT_CONFIGS['shuttle-driver'], phaseOffset: this.rng() * 6.28 };
    }
    if (role === 'warden') {
      return {
        top: 0x3b6e8c, accent: 0xf4f7fa, inner: 0xffffff, pants: 0x2d3540,
        hair: 0x362c28, hairStyle: 'bob', hasGlasses: true, hasApron: true, hasBackpack: false,
        phaseOffset: this.rng() * 6.28,
      };
    }
    if (role === 'teacher') {
      const p = TEACHER_PALETTES[index % TEACHER_PALETTES.length];
      return { ...p, hasHood: false, hasGown: false, hasCap: false, phaseOffset: this.rng() * 6.28 };
    }
    if (role === 'international') {
      const p = INTL_APPEARANCES[index % INTL_APPEARANCES.length];
      return {
        top: p.top, accent: 0xf4f7fb, inner: 0xffffff, pants: 0x2e3745,
        skin: p.skin, hair: p.hair, hairStyle: p.hairStyle,
        hasBackpack: this.rng() > 0.35, hasHood: this.rng() > 0.5,
        propHand: this.rng() > 0.65 ? 'cup' : null,
        phaseOffset: this.rng() * 6.28,
      };
    }
    if (role === 'barista') {
      return {
        top: 0xeee5d6, accent: 0x6b472b, inner: 0xffffff, pants: 0x292522,
        hair: 0x231d19, hairStyle: 'bob', hasApron: true, hasBackpack: false,
        propHand: 'cup', phaseOffset: this.rng() * 6.28,
      };
    }
    if (role === 'athlete') {
      const p = ATHLETE_PALETTES[index % ATHLETE_PALETTES.length];
      return { ...p, pants: p.pants, hair: 0x241e1b, backpack: 0x2d3540, phaseOffset: this.rng() * 6.28 };
    }
    if (index === 3 || index === 21) {
      return {
        top: 0x181c24, accent: 0x2d74e6, pants: 0x151820, hair: 0x221e1d,
        hairStyle: index === 3 ? 'ponytail' : 'short',
        hasGown: true, hasCap: true, hasBackpack: false, hasHood: false,
        phaseOffset: this.rng() * 6.28,
      };
    }
    const p = STUDENT_PALETTES[index % STUDENT_PALETTES.length];
    return {
      ...p,
      hasBackpack: this.rng() > 0.28,
      hasHood: this.rng() > 0.5,
      propHand: this.rng() > 0.78 ? 'book' : (this.rng() > 0.88 ? 'cup' : null),
      phaseOffset: this.rng() * 6.28,
    };
  }

  _spawnNpc({ x, y, zOverride = null, heading = 0, behavior = 'walk', role = 'student', route = null, topic = null, speed = 1.4, index = 0, list = this.npcs, seated = false, customLine = null, deskProp = null, talkative = null }) {
    const pedestrian = list === this.npcs && (behavior === 'walk' || behavior === 'follow');
    const safe = zOverride !== null ? { x, y } : this._findSafePaved(x, y, 0.55, pedestrian);
    const cfg = this._buildCharacterCfg(role, index);
    if (topic === 'luckin') Object.assign(cfg, {
      top: 0xffffff, accent: 0x142e6e, cap: 0x10285b, hasBaseballCap: true, hairStyle: 'short',
    });
    if (deskProp) cfg.deskProp = deskProp;
    // Round 8 (U-16)：全部 NPC 开启模块级共享材质池，千人规模材质总数压至 <80
    const character = createStylizedCharacter(cfg, { sharedMaterials: true });
    character.root.name = `NPC-${role}-${index + 1}`;
    const z = zOverride !== null ? zOverride : (this.elevation?.sample(safe.x, safe.y, 0) ?? 0);
    character.root.position.set(safe.x, safe.y, z);
    character.root.rotation.z = -heading;
    this.scene?.add?.(character.root);

    const npcTopic = topic ?? classifyDialogueTopic(safe.x, safe.y);
    const profile = createNpcPersistentProfile(role, this.rng, index, safe);
    if (topic === 'luckin') {
      profile.name = index === 0 ? '瑞幸咖啡师 · 小许' : '瑞幸咖啡师 · 阿宁';
      profile.roleBadge = '瑞幸咖啡 · 1951 店';
    }
    // 约 50% NPC 安静专注做自己的事（不主动冒泡/搭话），约 50% 可对话；咖啡师/宿管固定可对话
    const isTalkative = talkative !== null
      ? Boolean(talkative)
      : (role === 'barista' || role === 'warden' || Boolean(customLine) ? true : (index % 2 === 0));
    const npc = {
      id: `npc-${role}-${index + 1}-${list === this.indoorNpcs ? 'in' : 'out'}`,
      role,
      personaType: profile.personaType,
      profile,
      name: profile.name,
      roleBadge: profile.roleBadge,
      grade: profile.grade,
      college: profile.college,
      dormTag: profile.dormTag,
      canteenTag: profile.canteenTag,
      activity: profile.activity,
      talkative: isTalkative,
      deskProp,
      behavior,
      seated,
      boundSeatId: null,
      x: safe.x,
      y: safe.y,
      z,
      heading,
      speed,
      route,
      routeIndex: route ? 1 % route.length : 0,
      routeDir: 1,
      topic: npcTopic,
      seed: index * 13 + 7,
      lineOffset: index % 5,
      line: '',
      customLine,
      usedLineIds: new Set(),
      activeChainIdx: null,
      activeChainStep: 0,
      bubbleTimer: 0,
      pauseTimer: this.rng() * 1.4,
      character,
      topColorHex: cfg.top ?? 0x3b6ea5,
      nearPlayer: false,
      radius: behavior === 'cycle' ? 0.52 : 0.36,
      cyclistObsId: null,
      graphEdge: null,
      graphToNode: -1,
      graphDirX: 0,
      graphDirY: 1,
      graphLatOff: 0,
      bumpCooldown: 0,
      squadLeader: null,
      squadOffset: null,
      itinerary: null,
      itineraryIdx: 0,
      itineraryPhase: 'move',
      itineraryTimer: 0,
      itineraryAction: null,
      _blockedTime: 0,
      _detourTimer: 0,
      _detourSide: index % 2 === 0 ? 1 : -1,
      _portalGoal: null,
      _indoorPath: null,
      _indoorPathIdx: 0,
    };
    npc.line = customLine ?? getNpcDialogue(npc, this._context);
    list.push(npc);
    if (pedestrian) this._spatialHash.insert(npc);
    return npc;
  }

  _spawnCyclist(route, index) {
    const tpls = [...(this.renderer?.vehicleRegistry?.bikeTemplates?.values?.() ?? [])];
    const startIdx = Math.floor(this.rng() * Math.max(1, route.length - 1));
    const p = route[startIdx];
    const next = route[(startIdx + 1) % route.length];
    const heading = Math.atan2(next[0] - p[0], next[1] - p[1]);
    const isEbike = index % 2 === 1;
    const isTeacherRider = index % 5 === 0;

    const npc = this._spawnNpc({
      x: p[0],
      y: p[1],
      heading,
      behavior: 'cycle',
      role: isTeacherRider ? 'teacher' : 'cyclist',
      route,
      topic: 'general',
      speed: isEbike ? (5.4 + this.rng() * 1.8) : (4.1 + this.rng() * 1.3),
      index,
    });
    npc.riderKind = isTeacherRider ? 'teacher' : 'student';
    if (isTeacherRider) {
      npc.roleBadge = npc.profile.roleBadge = `${npc.college} · 教师骑行通勤`;
      npc.activity = npc.profile.activity = '骑车去授课';
    }
    npc.routeIndex = (startIdx + 1) % route.length;
    npc.isEbike = isEbike;
    npc.vehicleKind = 'bike';
    npc.crankAngle = this.rng() * 6.28;

    // 电动车骑手轮询分配 10 款品牌电动车建模；自行车骑手复用 7MA 小蓝车
    if (isEbike && this.scene) {
      const eSpec = EBIKE_CATALOG[this.cyclists.length % EBIKE_CATALOG.length];
      const live = createCatalogEbikeMesh(eSpec, `NPC 电动车-${index + 1}`);
      this.scene.add(live.mesh);
      npc.bikeMesh = live;
      npc.catalogSpec = eSpec;
      npc.vehicleName = eSpec.name;
    } else if (tpls.length && this.renderer?.createLiveVehicleMesh && this.scene) {
      const bPool = tpls.filter(t => !t.isEbike && t.key?.includes('blue'));
      const chosen = bPool[0] ?? tpls.find(t => !t.isEbike) ?? tpls[0];
      const live = this.renderer.createLiveVehicleMesh(chosen, `NPC 骑行车-${index + 1}`);
      if (live) {
        this.scene.add(live.mesh);
        npc.bikeMesh = live;
      }
      npc.vehicleName = '7MA 共享单车';
    } else {
      npc.vehicleName = isEbike ? EBIKE_CATALOG[this.cyclists.length % EBIKE_CATALOG.length].name : '7MA 共享单车';
    }
    this.cyclists.push(npc);
    return npc;
  }

  /** Round 4 / Round 6 (R6-EX3)：新增动态巡航汽车 NPC（错开初始车距 + 按车型精确拟合车内驾驶员零穿模）。 */
  _spawnCarDriver(route, carIndex, globalIdx) {
    // R6-EX3：同路线错开初始位置，防止开局即两车重叠追尾
    let startIdx = Math.floor(((carIndex * 5 + 1) / 25) * Math.max(1, route.length)) % Math.max(1, route.length);
    for (let tries = 0; tries < route.length; tries++) {
      const cand = route[startIdx];
      const tooClose = this.carDrivers.some(other => Math.hypot(other.x - cand[0], other.y - cand[1]) < 16);
      if (!tooClose) break;
      startIdx = (startIdx + 1) % route.length;
    }
    const p = route[startIdx];
    const next = route[(startIdx + 1) % route.length];
    const heading = Math.atan2(next[0] - p[0], next[1] - p[1]);
    const spec = CAR_CATALOG[carIndex % CAR_CATALOG.length];
    const driverFit = getCatalogCarDriverFit(spec);
    const driverRole = carIndex % 3 === 0 ? 'teacher' : 'student';

    const npc = this._spawnNpc({
      x: p[0],
      y: p[1],
      zOverride: this.elevation?.sample(p[0], p[1], 0) ?? 0,
      heading,
      behavior: 'drive_car',
      role: driverRole,
      route,
      topic: 'general',
      speed: 6.2 + this.rng() * 2.4,
      index: globalIdx,
      list: this.carDrivers,
      seated: true,
      talkative: false,
    });
    npc.id = `npc-car-${carIndex + 1}`;
    npc.obsId = `car-npc-${carIndex + 1}`;
    npc.routeIndex = (startIdx + 1) % route.length;
    npc.vehicleKind = 'car';
    npc.isEbike = false;
    npc.catalogSpec = spec;
    npc.driverFit = driverFit;
    npc.vehicleName = spec.name;
    npc.radius = 1.1;

    if (this.scene) {
      const live = createCatalogCarMesh(spec, `巡航汽车-${carIndex + 1}-${spec.name}`);
      live.setPose(npc.x, npc.y, npc.z, npc.heading, 0, 1);
      this.scene.add(live.mesh);
      npc.carMesh = live;
      npc.character.root.scale.setScalar(driverFit.scale);
    }
    return npc;
  }

  _spawnAll() {
    const { walkRoutes, bikeRoutes } = this._extractWalkRoutes();
    let idx = 0;

    // 显式传 count 时按紧凑配比生成
    if (this._customCount !== null && this._customCount <= 60) {
      for (let i = 0; i < Math.min(6, SHUTTLE_STOPS.length); i++) {
        const st = SHUTTLE_STOPS[i];
        this._spawnNpc({
          x: st.x + 2.8, y: st.y + (i % 2 === 0 ? 1.8 : -1.8),
          heading: Math.atan2(-2.8, i % 2 === 0 ? -1.8 : 1.8),
          behavior: 'wait', role: 'student', topic: 'shuttle', speed: 0, index: idx++,
        });
      }
      const chatSpots = [[-10, 38], [6, 36], [-496, 38], [-892, 68], [-1156, 114]];
      for (const [cx, cy] of chatSpots) {
        if (idx >= this._customCount) break;
        this._spawnNpc({ x: cx - 0.65, y: cy, heading: Math.PI / 2, behavior: 'chat', role: 'couple', speed: 0, index: idx++ });
        if (idx >= this._customCount) break;
        this._spawnNpc({ x: cx + 0.65, y: cy, heading: -Math.PI / 2, behavior: 'chat', role: 'couple', speed: 0, index: idx++ });
      }
      while (idx < this._customCount) {
        const route = walkRoutes[idx % walkRoutes.length];
        const p = route[idx % route.length];
        this._spawnNpc({ x: p[0], y: p[1], behavior: 'walk', role: idx % 5 === 0 ? 'teacher' : 'student', route, speed: 1.35 + this.rng() * 0.35, index: idx++ });
      }
      return;
    }

    // Round 7/8 Bugfix (#6)：全图热区严格限流（补齐 1951 商业街 cap=12，防止单点过度拥挤拖垮帧率）
    const HOT_ZONES = [
      { x: -3, y: 55, r: 38, cap: 14, count: 0 },     // 图书馆南广场/门口
      { x: -500, y: 45, r: 28, cap: 10, count: 0 },   // 滋兰苑门口
      { x: -895, y: 72, r: 28, cap: 10, count: 0 },   // 采芹苑门口
      { x: 450, y: 72, r: 28, cap: 10, count: 0 },    // 树蕙园门口
      { x: 376, y: 384, r: 26, cap: 8, count: 0 },    // 天行健门口
      { x: -1185, y: 108, r: 38, cap: 10, count: 0 }, // 21A/B 与西区地下商业街
      { x: 420, y: 325, r: 52, cap: 12, count: 0 },   // 1951 商业街全广场严格限流 <= 12
    ];
    const gridDensity = new Map();
    const recordSpot = (x, y) => {
      const key = `${Math.floor(x / 60)},${Math.floor(y / 60)}`;
      gridDensity.set(key, (gridDensity.get(key) ?? 0) + 1);
      for (const hz of HOT_ZONES) {
        if (Math.hypot(x - hz.x, y - hz.y) <= hz.r) hz.count++;
      }
    };
    const isHotCrowded = (x, y) => {
      for (const hz of HOT_ZONES) {
        if (Math.hypot(x - hz.x, y - hz.y) <= hz.r && hz.count >= hz.cap) return true;
      }
      return false;
    };
    const pickSmartRoute = (pool, seed) => {
      let bestRoute = pool[seed % pool.length];
      let bestScore = Infinity;
      const samples = Math.min(12, pool.length);
      for (let k = 0; k < samples; k++) {
        const cand = pool[(seed + k * 7) % pool.length];
        const mid = cand[Math.floor(cand.length * 0.5)];
        const key = `${Math.floor(mid[0] / 60)},${Math.floor(mid[1] / 60)}`;
        const score = (gridDensity.get(key) ?? 0) + (isHotCrowded(mid[0], mid[1]) ? 100 : 0);
        if (score < bestScore) { bestScore = score; bestRoute = cand; }
      }
      return bestRoute;
    };

    // 1. 8 处小白站点候车师生（16 名，加入等车↔看手机查到站时间循环，不再死板罚站）
    for (let i = 0; i < SHUTTLE_STOPS.length; i++) {
      const st = SHUTTLE_STOPS[i];
      const n1 = this._spawnNpc({ x: st.x + 2.6, y: st.y + 1.6, heading: Math.PI, behavior: 'wait', role: i % 4 === 0 ? 'teacher' : 'student', topic: 'shuttle', speed: 0, index: idx++ });
      const n2 = this._spawnNpc({ x: st.x + 3.8, y: st.y - 1.5, heading: 0, behavior: 'wait', role: i % 3 === 1 ? 'international' : 'student', topic: 'shuttle', speed: 0, index: idx++ });
      this._assignItinerary(n1, [
        { x: n1.x, y: n1.y, heading: Math.PI, action: 'wait', allowSeat: false, duration: 7 + (i % 3) * 2 },
        { x: n1.x, y: n1.y, heading: Math.PI - 0.35, action: 'phone', allowSeat: false, handProp: 'phone', duration: 6 + (i % 2) * 3 },
      ], i % 2, 'act');
      this._assignItinerary(n2, [
        { x: n2.x, y: n2.y, heading: 0, action: 'phone', allowSeat: false, handProp: 'phone', duration: 6 + (i % 3) * 2 },
        { x: n2.x, y: n2.y, heading: 0.4, action: 'wait', allowSeat: false, duration: 7 + (i % 2) * 2 },
      ], i % 2, 'act');
      recordSpot(st.x + 3.0, st.y); recordSpot(st.x + 3.0, st.y);
    }

    // 2. 广场/明远湖/创客咖啡外侧/食堂门口聊天组合（#5：移离创客咖啡门洞与明远折廊/滨水护栏线，零堵门零穿栏）
    const chatSpots = [
      [-10, 38, 'student'], [6, 36, 'couple'], [-127.8, -79.4, 'couple'], [-124.8, -90.5, 'lake'],
      [-496, 38, 'student'], [-892, 68, 'squad'], [-1156, 114, 'student'], [426, 304, 'couple'],
      [458, 44, 'squad'], [-114.2, -79.4, 'international'],
    ];
    for (const [cx, cy, kind] of chatSpots) {
      const role = kind === 'couple' ? 'couple' : kind === 'international' ? 'international' : kind === 'squad' ? 'squad' : 'student';
      const topic = kind === 'lake' ? 'lake' : undefined;
      const a = this._spawnNpc({ x: cx - 0.65, y: cy, heading: Math.PI / 2, behavior: 'chat', role, topic, speed: 0, index: idx++ });
      const b = this._spawnNpc({ x: cx + 0.65, y: cy, heading: -Math.PI / 2, behavior: 'chat', role, topic, speed: 0, index: idx++ });
      this._assignItinerary(a, [
        { x: a.x, y: a.y, heading: Math.PI / 2, action: 'discuss', allowSeat: false, duration: 9 },
        { x: a.x, y: a.y, heading: Math.PI / 2, action: 'phone', allowSeat: false, handProp: 'phone', duration: 6 },
      ], 0, 'act');
      this._assignItinerary(b, [
        { x: b.x, y: b.y, heading: -Math.PI / 2, action: 'discuss', allowSeat: false, duration: 10 },
        { x: b.x, y: b.y, heading: -Math.PI / 2, action: 'phone', allowSeat: false, handProp: 'phone', duration: 5 },
      ], 0, 'act');
      recordSpot(cx, cy); recordSpot(cx, cy);
    }

    // 3. 22 对校园情侣并肩漫步（44 名，分散全校）
    for (let i = 0; i < 22; i++) {
      const route = pickSmartRoute(walkRoutes, i * 5 + 1);
      const st = Math.floor(this.rng() * route.length);
      const p = route[st];
      const next = route[(st + 1) % route.length];
      const heading = Math.atan2(next[0] - p[0], next[1] - p[1]);
      const leader = this._spawnNpc({ x: p[0], y: p[1], heading, behavior: 'walk', role: 'couple', route, speed: 1.15 + this.rng() * 0.2, index: idx++ });
      leader.routeIndex = (st + 1) % route.length;
      const partner = this._spawnNpc({ x: p[0] + 0.72, y: p[1], heading, behavior: 'follow', role: 'couple', speed: 1.35, index: idx++ });
      partner.squadLeader = leader;
      partner.squadOffset = { side: 0.76, back: 0.05 };
      recordSpot(p[0], p[1]); recordSpot(p[0], p[1]);
    }

    // 4. 22 队三五成群结伴干饭/下课小队（~77 名，均衡分散避免扎堆）
    for (let s = 0; s < 22; s++) {
      const route = pickSmartRoute(walkRoutes, s * 11 + 3);
      const st = s % route.length;
      const p = route[st];
      const size = 3 + (s % 2);
      const chain = getSquadChain(this.rng);
      const leader = this._spawnNpc({ x: p[0], y: p[1], behavior: 'walk', role: 'squad', route, speed: 1.32 + this.rng() * 0.24, index: idx++, customLine: chain[0] });
      leader.routeIndex = (st + 1) % route.length;
      recordSpot(p[0], p[1]);
      for (let m = 1; m < size; m++) {
        const side = (m % 2 === 1 ? -1 : 1) * (m >= 3 ? 1.35 : 0.78);
        const back = m >= 3 ? 0.85 : 0.65;
        const member = this._spawnNpc({ x: p[0] + side, y: p[1] - back, behavior: 'follow', role: 'squad', speed: 1.5, index: idx++, customLine: chain[m % chain.length] });
        member.squadLeader = leader;
        member.squadOffset = { side, back };
        recordSpot(p[0], p[1]);
      }
    }

    // 5. 老师教授（28 名，戴眼镜持教案）
    for (let i = 0; i < 28; i++) {
      const route = pickSmartRoute(walkRoutes, i * 6 + 9);
      const st = Math.floor(this.rng() * route.length);
      const p = route[st];
      const npc = this._spawnNpc({ x: p[0], y: p[1], behavior: 'walk', role: 'teacher', route, speed: 1.25 + this.rng() * 0.2, index: idx++ });
      npc.routeIndex = (st + 1) % route.length;
      recordSpot(p[0], p[1]);
    }

    // 6. 外国留学生（32 名，多肤色中英双语）
    for (let i = 0; i < 32; i++) {
      const route = pickSmartRoute(walkRoutes, i * 8 + 13);
      const st = Math.floor(this.rng() * route.length);
      const p = route[st];
      const npc = this._spawnNpc({ x: p[0], y: p[1], behavior: 'walk', role: 'international', route, speed: 1.3 + this.rng() * 0.28, index: idx++ });
      npc.routeIndex = (st + 1) % route.length;
      recordSpot(p[0], p[1]);
    }

    // 7. 操场运动人群（东/西运动场共 56 名慢跑与热身）
    for (const sp of SPORTS_TRACKS) {
      const lanes = [-1, 0, 1].map(lane => {
        const oval = [];
        for (let k = 0; k < sp.count; k++) {
          const [x, y] = trackPoint(sp, lane, k);
          if (pointSafeForWalkEdge(x, y, this.collision, this.elevation)) oval.push([x, y]);
        }
        return oval;
      }).filter(oval => oval.length >= 8);
      if (!lanes.length) continue;
      for (let i = 0; i < sp.count; i++) {
        const oval = lanes[i % lanes.length];
        const st = Math.floor((i / sp.count) * oval.length);
        const pt = oval[st];
        const next = oval[(st + 1) % oval.length];
        const npc = this._spawnNpc({
          x: pt[0], y: pt[1], behavior: 'walk', role: 'athlete',
          heading: Math.atan2(next[0] - pt[0], next[1] - pt[1]),
          route: oval, topic: 'sports', speed: i % 3 === 0 ? 1.4 : 2.9 + this.rng() * 0.6, index: idx++,
        });
        npc.routeIndex = (st + 1) % oval.length;
        npc.trackRunner = true;
      }
    }

    // 8. 普通步行学生智能补足（98 名 + 10 名东区 1951 商业街逛店漫游学生 = 108 名）
    for (let i = 0; i < 98; i++) {
      const route = pickSmartRoute(walkRoutes, i * 4 + 2);
      const st = Math.floor(this.rng() * route.length);
      const pt = route[st];
      const npc = this._spawnNpc({ x: pt[0], y: pt[1], behavior: 'walk', role: 'student', route, speed: 1.3 + this.rng() * 0.35, index: idx++ });
      npc.routeIndex = (st + 1) % route.length;
      recordSpot(pt[0], pt[1]);
    }

    // 8b. 东区 1951 商业街（1–5 号楼室外主通道）6 名清爽逛街学生（计入 1951 cap=12，绝不扎堆堵 KFC 外摆）
    const plaza1951 = [
      { x: 432.5, y: 290.0, action: 'shop', heading: -Math.PI / 2, label: '逛 1951 1号楼买东西' },
      { x: 433.0, y: 318.0, action: 'discuss', heading: Math.PI / 2, label: '和同学聊逛街计划' },
      { x: 423.0, y: 328.0, action: 'coffee', heading: Math.PI, label: '喝奶茶/咖啡休息' },
      { x: 416.0, y: 344.0, action: 'phone', heading: 0, label: '查点评刷手机' },
      { x: 406.0, y: 356.0, action: 'shop', heading: -Math.PI / 2, label: '进店挑东西' },
      { x: 434.5, y: 342.0, action: 'eat', allowSeat: false, heading: -Math.PI / 2, label: '边走边吃小吃' },
    ];
    for (let i = 0; i < 6; i++) {
      const start = i % plaza1951.length;
      const p0 = plaza1951[start];
      const npc = this._spawnNpc({
        x: p0.x, y: p0.y, heading: p0.heading,
        behavior: 'itinerary', role: i % 5 === 0 ? 'international' : (i % 3 === 0 ? 'couple' : 'student'),
        topic: 'commercial', speed: 1.15 + this.rng() * 0.25, index: idx++,
      });
      const steps = [];
      for (let k = 0; k < 4; k++) {
        const spot = plaza1951[(start + k * 2) % plaza1951.length];
        steps.push({
          x: spot.x + (i % 2 === 0 ? 0.55 : -0.55),
          y: spot.y,
          heading: spot.heading,
          action: spot.action,
          allowSeat: spot.allowSeat ?? false,
          label: spot.label,
          duration: 6 + (k % 3) * 3,
          speed: 1.15 + (i % 3) * 0.12,
        });
      }
      this._assignItinerary(npc, steps, 0, i % 2 === 0 ? 'act' : 'move');
      recordSpot(p0.x, p0.y);
    }

    // 9. Round 8 (U-16)：120 名动态骑共享单车 & 10 款品牌电动单车的学生/老师（覆盖全校主干道）
    for (let i = 0; i < 120; i++) {
      const route = bikeRoutes[i % bikeRoutes.length];
      this._spawnCyclist(route, idx++);
    }

    // 9b. Round 4：25 辆动态巡航品牌汽车 NPC（覆盖 33 款品牌，支持按 F 抢车）
    for (let i = 0; i < 25; i++) {
      const route = bikeRoutes[(i * 3 + 2) % bikeRoutes.length];
      this._spawnCarDriver(route, i, idx++);
    }

    // 10. 鸿渐园 21A/21B 地下负一层生活荟专属逛店 NPC（保持清爽 6 名，分散进出 8 家小店绝不堵门！）
    const cEast = sunkenUvToWorld(-17.5, -0.4);
    const cMid = sunkenUvToWorld(-24.5, -0.4);
    const cWest = sunkenUvToWorld(-34.5, -6.5);
    const cSW = sunkenUvToWorld(-42.5, -6.8);
    const sunkenShopNodes = {
      shop6: { door: sunkenUvToWorld(-23.3, -1.6), inside: sunkenUvToWorld(-23.3, -6.2), action: 'shop', heading: Math.PI, allowSeat: false, label: '在长大一九五一买东西' },
      shop2: { door: sunkenUvToWorld(-16.8, -1.6), inside: sunkenUvToWorld(-16.8, -6.2), action: 'haircut', heading: Math.PI, allowSeat: true, label: '在理发店剪头发' },
      shop3: { door: sunkenUvToWorld(-25.4, 1.0), inside: sunkenUvToWorld(-25.4, 4.0), action: 'glasses', heading: 0, allowSeat: false, label: '在眼镜店配眼镜' },
      shop5: { door: sunkenUvToWorld(-20.9, 1.0), inside: sunkenUvToWorld(-20.9, 4.0), action: 'order', heading: 0, allowSeat: false, label: '买甜品茶饮' },
      shop4: { door: sunkenUvToWorld(-16.7, 1.0), inside: sunkenUvToWorld(-16.7, 4.0), action: 'discuss', heading: 0, allowSeat: false, label: '咨询手机电脑维修' },
      shop7: { door: sunkenUvToWorld(-43.1, -9.0), inside: sunkenUvToWorld(-43.1, -13.8), action: 'coffee', heading: Math.PI, allowSeat: false, label: '在咖啡店喝咖啡' },
      shop8: { door: sunkenUvToWorld(-37.5, -9.0), inside: sunkenUvToWorld(-37.5, -13.8), action: 'eat', heading: Math.PI, allowSeat: true, label: '在简餐店吃饭' },
      shop1: { door: sunkenUvToWorld(-31.6, -9.0), inside: sunkenUvToWorld(-31.6, -13.8), action: 'eat', heading: Math.PI, allowSeat: true, label: '在家常小炒吃饭' },
    };
    const sunkenRoutines = [
      // 1) 逛走廊聊聊天 -> 进理发店剪头发 -> 出来买甜品茶饮
      [
        { x: cEast[0], y: cEast[1], action: 'discuss', allowSeat: false, duration: 5, label: '走廊聊聊天' },
        { x: sunkenShopNodes.shop2.door[0], y: sunkenShopNodes.shop2.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop2.inside[0], y: sunkenShopNodes.shop2.inside[1], ...sunkenShopNodes.shop2, duration: 12 },
        { x: sunkenShopNodes.shop2.door[0], y: sunkenShopNodes.shop2.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop5.door[0], y: sunkenShopNodes.shop5.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop5.inside[0], y: sunkenShopNodes.shop5.inside[1], ...sunkenShopNodes.shop5, duration: 8 },
        { x: sunkenShopNodes.shop5.door[0], y: sunkenShopNodes.shop5.door[1], action: 'walk', duration: 0.4 },
      ],
      // 2) 走廊转转 -> 进眼镜店配眼镜 -> 出来去手机电脑维修问问
      [
        { x: cMid[0], y: cMid[1], action: 'phone', allowSeat: false, duration: 5, label: '边逛边刷手机' },
        { x: sunkenShopNodes.shop3.door[0], y: sunkenShopNodes.shop3.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop3.inside[0], y: sunkenShopNodes.shop3.inside[1], ...sunkenShopNodes.shop3, duration: 11 },
        { x: sunkenShopNodes.shop3.door[0], y: sunkenShopNodes.shop3.door[1], action: 'walk', duration: 0.4 },
        { x: cEast[0], y: cEast[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop4.door[0], y: sunkenShopNodes.shop4.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop4.inside[0], y: sunkenShopNodes.shop4.inside[1], ...sunkenShopNodes.shop4, duration: 9 },
        { x: sunkenShopNodes.shop4.door[0], y: sunkenShopNodes.shop4.door[1], action: 'walk', duration: 0.4 },
      ],
      // 3) 进长大一九五一买东西 -> 西侧走廊散步 -> 进简餐店吃饭
      [
        { x: sunkenShopNodes.shop6.door[0], y: sunkenShopNodes.shop6.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop6.inside[0], y: sunkenShopNodes.shop6.inside[1], ...sunkenShopNodes.shop6, duration: 10 },
        { x: sunkenShopNodes.shop6.door[0], y: sunkenShopNodes.shop6.door[1], action: 'walk', duration: 0.4 },
        { x: cWest[0], y: cWest[1], action: 'discuss', allowSeat: false, duration: 5, label: '西区商业街转转' },
        { x: sunkenShopNodes.shop8.door[0], y: sunkenShopNodes.shop8.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop8.inside[0], y: sunkenShopNodes.shop8.inside[1], ...sunkenShopNodes.shop8, duration: 12 },
        { x: sunkenShopNodes.shop8.door[0], y: sunkenShopNodes.shop8.door[1], action: 'walk', duration: 0.4 },
      ],
      // 4) 进家常小炒吃饭 -> 咖啡店喝咖啡 -> 走廊散步
      [
        { x: sunkenShopNodes.shop1.door[0], y: sunkenShopNodes.shop1.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop1.inside[0], y: sunkenShopNodes.shop1.inside[1], ...sunkenShopNodes.shop1, duration: 13 },
        { x: sunkenShopNodes.shop1.door[0], y: sunkenShopNodes.shop1.door[1], action: 'walk', duration: 0.4 },
        { x: cSW[0], y: cSW[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop7.door[0], y: sunkenShopNodes.shop7.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop7.inside[0], y: sunkenShopNodes.shop7.inside[1], ...sunkenShopNodes.shop7, duration: 11 },
        { x: sunkenShopNodes.shop7.door[0], y: sunkenShopNodes.shop7.door[1], action: 'walk', duration: 0.4 },
      ],
      // 5) 进咖啡店点咖啡 -> 长大一九五一买东西
      [
        { x: cSW[0], y: cSW[1], action: 'phone', allowSeat: false, duration: 5 },
        { x: sunkenShopNodes.shop7.door[0], y: sunkenShopNodes.shop7.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop7.inside[0], y: sunkenShopNodes.shop7.inside[1], ...sunkenShopNodes.shop7, duration: 10 },
        { x: sunkenShopNodes.shop7.door[0], y: sunkenShopNodes.shop7.door[1], action: 'walk', duration: 0.4 },
        { x: cWest[0], y: cWest[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop6.door[0], y: sunkenShopNodes.shop6.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop6.inside[0], y: sunkenShopNodes.shop6.inside[1], ...sunkenShopNodes.shop6, duration: 9 },
        { x: sunkenShopNodes.shop6.door[0], y: sunkenShopNodes.shop6.door[1], action: 'walk', duration: 0.4 },
      ],
      // 6) 甜品茶饮 -> 理发店 -> 眼镜店
      [
        { x: cWest[0], y: cWest[1], action: 'discuss', allowSeat: false, duration: 5 },
        { x: sunkenShopNodes.shop5.door[0], y: sunkenShopNodes.shop5.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop5.inside[0], y: sunkenShopNodes.shop5.inside[1], ...sunkenShopNodes.shop5, duration: 9 },
        { x: sunkenShopNodes.shop5.door[0], y: sunkenShopNodes.shop5.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop2.door[0], y: sunkenShopNodes.shop2.door[1], action: 'walk', duration: 0.4 },
        { x: sunkenShopNodes.shop2.inside[0], y: sunkenShopNodes.shop2.inside[1], ...sunkenShopNodes.shop2, duration: 11 },
        { x: sunkenShopNodes.shop2.door[0], y: sunkenShopNodes.shop2.door[1], action: 'walk', duration: 0.4 },
      ],
    ];
    for (let i = 0; i < sunkenRoutines.length; i++) {
      const steps = sunkenRoutines[i].map(st => ({ ...st, z: -5.188, skipCollision: true, speed: 1.05 + (i % 3) * 0.1 }));
      const startIdx = (i < 4) ? 2 : 0; // 让多数同学初始就在对应店里活动，走廊清爽不堵门！
      const startPt = steps[startIdx];
      const npc = this._spawnNpc({
        x: startPt.x, y: startPt.y, zOverride: -5.188,
        behavior: 'itinerary', role: i === 2 ? 'international' : 'student',
        topic: i < 2 ? 'commercial' : 'dorm21', speed: 1.05 + (i % 3) * 0.12, index: idx++,
      });
      this._assignItinerary(npc, steps, startIdx, 'act');
    }
    // 11. Round 7/8 Bugfix (#6 / #10)：基于真实步行路网图 CampusWalkGraph 的 60m×60m Water-Filling 全局均匀补足至 1000 名
    //     - 彻底删除旧 xiuyuanTarget=55% 倾倒与 14 个穿墙矩形框
    //     - 步道优先，在各 60m 网格之间均衡投放，拥挤时允许使用带安全路肩的车道
    //     - 沿真实连通步行路网自然选边漫步，路口平滑前向/转弯绝不机械原地往复
    gridDensity.clear();
    for (const zone of HOT_ZONES) zone.count = 0;
    for (const n of this.npcs) recordSpot(n.x, n.y);
    const graphCells = [];
    for (const [key, edges] of this.walkGraph.edgesByCell) {
      const sidewalks = edges.filter(e => e.roadKind === 'sidewalk');
      const roads = edges.filter(e => e.roadKind === 'road');
      if (sidewalks.length) graphCells.push({ key, edges: sidewalks, penalty: 0 });
      if (roads.length) graphCells.push({ key, edges: roads, penalty: 4 });
    }
    const targetOutdoorTotal = 1000;
    const needed = Math.max(0, targetOutdoorTotal - this.npcs.length);

    for (let k = 0; k < needed; k++) {
      const roleRoll = k % 15;
      const role = roleRoll === 0 ? 'teacher'
        : roleRoll === 1 ? 'international'
          : (roleRoll === 2 || roleRoll === 3) ? 'squad'
            : roleRoll === 4 ? 'couple'
              : 'student';

      let chosenEdge = null;
      if (graphCells.length > 0) {
        let bestScore = Infinity;
        const startOffset = (k * 17) % graphCells.length;
        const probeCount = graphCells.length;
        for (let p = 0; p < probeCount; p++) {
          const entry = graphCells[(startOffset + p) % graphCells.length];
          const cnt = gridDensity.get(entry.key) ?? 0;
          if (cnt >= 10) continue;
          const score = cnt + entry.penalty;
          if (score < bestScore) {
            const candidate = entry.edges[(k + p) % entry.edges.length];
            if (isHotCrowded(candidate.mx, candidate.my)) continue;
            bestScore = score;
            chosenEdge = candidate;
            if (score === 0) break;
          }
        }
      }

      if (chosenEdge) {
        const sample = this.walkGraph.samplePointOnEdge(chosenEdge, this.rng);
        const npc = this._spawnNpc({
          x: sample.x,
          y: sample.y,
          heading: sample.heading,
          behavior: 'walk',
          role,
          route: [[chosenEdge.ax, chosenEdge.ay], [chosenEdge.bx, chosenEdge.by]],
          speed: 1.08 + this.rng() * 0.52,
          index: idx++,
        });
        npc.graphEdge = chosenEdge;
        npc.graphToNode = sample.toNode;
        npc.graphDirX = sample.dirX;
        npc.graphDirY = sample.dirY;
        npc.graphLatOff = sample.latOff;
        recordSpot(npc.x, npc.y);
      } else {
        const route = pickSmartRoute(walkRoutes, k * 7 + 19);
        const st = Math.floor(this.rng() * route.length);
        const pt = route[st];
        const npc = this._spawnNpc({
          x: pt[0], y: pt[1], behavior: 'walk', role, route,
          speed: 1.12 + this.rng() * 0.46, index: idx++,
        });
        npc.routeIndex = (st + 1) % route.length;
        recordSpot(npc.x, npc.y);
      }
    }
  }

  /** 进入室内后按楼层生成自然贴合真实座椅/走廊的活态人群（08:30–20:35 给 50% 教室安排上课师生，其余时间教室为空！）。 */
  setIndoorScene(siteId, floor, site = null, rooms = [], { entry } = {}) {
    for (const npc of this._reacting) this._finishKnock(npc);
    this.clearIndoorScene();
    this._indoorMode = true;
    this._currentIndoorArgs = { siteId, floor, site, rooms };
    const keep = entry && this.npcs.filter(npc => ['walk', 'itinerary', 'follow'].includes(npc.behavior)
      && !npc.bikeMesh?.mesh?.visible && !npc.carMesh?.mesh?.visible && Math.hypot(npc.x - entry.x, npc.y - entry.y) <= 18);
    this.setOutdoorVisible(false);
    if (keep) {
      this._entryTime = 0;
      this._keptOutdoor = keep;
      for (const npc of keep) npc.character.root.visible = true;
    }

    const fz = floor?.z ?? 0;
    const cx = floor?.x ?? site?.x ?? 0;
    const cy = floor?.y ?? site?.y ?? 0;
    const yaw = floor?.yaw ?? 0;
    this._indoorFloorZ = fz;
    // Round 8 (U-12 / P1-15)：建立本层 2m 可行走网格 + A* 寻路缓存，动态纳入教室关闭门阻挡
    this._indoorNavGrid = new IndoorNavGrid({
      walkPolygon: floor?.walkPolygon ?? site?.polygon ?? null,
      centerX: cx,
      centerY: cy,
      floorZ: fz,
      cellSize: 2.0,
      bvh: this.collision?.bvh ?? null,
      doorBlockers: this._dormClassroom?.getClosedDoorBlockers?.() ?? [],
    });

    // 辅助：用 indoorWallBvh 把站立 NPC 推离立柱与楼梯墙（消除图十四嵌墙）
    const safeStand = (px, py) => {
      if (this.collision?.bvh?.ready || this.collision?.bvh?.indoorReady) {
        const res = this.collision.bvh.resolveCapsule(px, py, fz, 0.42, 1.65, { indoor: true });
        return { x: res.x, y: res.y };
      }
      return { x: px, y: py };
    };

    if (siteId === LUCKIN.key && (floor?.level ?? 1) === 1) {
      [-1.35, 0.95].forEach((u, index) => {
        const [x, y] = luckinPoint(u, 4.63);
        this._spawnNpc({
          x, y, zOverride: 0.32, heading: Math.PI - LUCKIN.angle, behavior: 'chat',
          role: 'barista', topic: 'luckin', speed: 0, index, list: this.indoorNpcs,
        });
      });
    }

    if (siteId === 'MAKER_CAFE') {
      this._spawnNpc({ x: -118.7, y: -69.5, zOverride: fz, heading: Math.PI, behavior: 'chat', role: 'barista', topic: 'cafe', speed: 0, index: 1, list: this.indoorNpcs });
      const seats = [
        [-125.9, -72.8, 0], [-125.9, -71.2, Math.PI],
        [-125.9, -70.6, 0], [-122.7, -72.5, 0],
        [-122.7, -71.1, Math.PI], [-117.1, -72.9, 0],
        [-117.1, -71.5, Math.PI], [-124.2, -69.8, 0], [-120.2, -73.0, Math.PI / 2],
      ];
      seats.forEach(([sx, sy, sh], i) => {
        const isSeated = i < 7;
        const npc = this._spawnNpc({
          x: sx, y: sy, zOverride: fz, heading: sh, behavior: 'chat',
          role: i === 2 ? 'international' : (i === 5 ? 'teacher' : 'student'),
          topic: 'cafe', speed: 0, index: i + 10, list: this.indoorNpcs, seated: isSeated,
        });
        const actions = isSeated
          ? [
              { x: sx, y: sy, heading: sh, action: 'coffee', seated: true, handProp: 'cup', duration: 8 + (i % 3) * 2 },
              { x: sx, y: sy, heading: sh, action: 'phone', seated: true, handProp: 'phone', duration: 6 + (i % 2) * 2 },
              { x: sx, y: sy, heading: sh, action: 'discuss', seated: true, duration: 7 },
              { x: sx, y: sy, heading: sh, action: 'study', seated: true, deskProp: i % 2 === 0 ? 'laptop' : 'openBook', duration: 9 },
            ]
          : [
              { x: sx, y: sy, heading: sh, action: 'coffee', allowSeat: false, handProp: 'cup', duration: 7 },
              { x: -121.0, y: -70.5, heading: Math.PI, action: 'order', allowSeat: false, duration: 5 },
              { x: sx, y: sy, heading: sh, action: 'phone', allowSeat: false, handProp: 'phone', duration: 6 },
            ];
        this._assignItinerary(npc, actions, i % actions.length, 'act');
      });
      return;
    }

    // 逸夫图书馆：11 张阅览桌只坐 6 位同学（偶数索引），明确留出 5 张空自习位；
    // 坐着的同学在 自习 / 玩手机 / 趴桌打盹 / 小声讨论 之间自然轮转！
    if (siteId === 'LIB') {
      const deskProps = ['openBook', 'laptop', 'tablet'];
      const deskCoords = floor?.level === 2 ? LIBRARY_DESKS : [];
      deskCoords.forEach(({ point, angle: ang }, i) => {
        if (i % 2 === 1) return;
        const { x: sx, y: sy } = point(-0.96);
        const dp = deskProps[(i / 2) % deskProps.length];
        const npc = this._spawnNpc({
          x: sx, y: sy, zOverride: fz, heading: -ang,
          behavior: 'chat', role: i % 4 === 0 ? 'international' : 'student',
          topic: 'library', speed: 0, index: i + 60, list: this.indoorNpcs,
          seated: true, deskProp: dp,
          talkative: i % 4 === 0,
        });
        const steps = [
          { x: sx, y: sy, heading: -ang, action: 'study', seated: true, deskProp: dp, duration: 11 + (i % 3) * 3 },
          { x: sx, y: sy, heading: -ang, action: 'phone', seated: true, handProp: 'phone', deskProp: dp, duration: 6 + (i % 2) * 2 },
          { x: sx, y: sy, heading: -ang, action: 'sleep', seated: true, deskProp: dp, duration: 8 + (i % 2) * 4 },
          { x: sx, y: sy, heading: -ang, action: 'discuss', seated: true, deskProp: dp, duration: 6 },
        ];
        this._assignItinerary(npc, steps, (i / 2) % steps.length, 'act');
      });
      // 大厅与检索台周边：找书架浏览 -> 检索台查书 -> 看手机 -> 讨论 -> 走动
      const libRoutes = [
        [[-14.5, 92.5], [10.5, 92.5], [10.5, 97.5], [-14.5, 97.5]],
        [[14.0, 91.8], [-12.0, 91.8], [-12.0, 99.0], [14.0, 99.0]],
      ];
      const libActions = ['shop', 'order', 'phone', 'discuss'];
      for (let i = 0; i < 10; i++) {
        const rt = libRoutes[i % libRoutes.length];
        const st = rt[i % rt.length];
        const p = safeStand(st[0], st[1]);
        const npc = this._spawnNpc({
          x: p.x, y: p.y, zOverride: fz, heading: (i * 1.1) % (Math.PI * 2),
          behavior: 'itinerary', role: i === 2 ? 'teacher' : 'student',
          route: rt, topic: 'library', speed: 0.95 + (i % 3) * 0.14,
          index: i + 80, list: this.indoorNpcs, seated: false,
        });
        const steps = rt.map((wp, wi) => {
          const sp = safeStand(wp[0], wp[1]);
          const act = libActions[(i + wi) % libActions.length];
          return {
            x: sp.x, y: sp.y, action: act, allowSeat: false,
            handProp: act === 'phone' ? 'phone' : null,
            label: act === 'shop' ? '书架找书浏览' : act === 'order' ? '检索台查馆藏' : undefined,
            duration: 4 + ((i + wi) % 3) * 2,
            speed: 0.95 + (i % 3) * 0.12,
          };
        });
        this._assignItinerary(npc, steps, i % steps.length, i % 3 === 0 ? 'act' : 'move');
      }
      return;
    }

    // 四大食堂室内（FOOD1–FOOD4，覆盖 1F/2F/3F）：Round 8 (U-11) 100% 绑定真实餐桌椅单一数据源，彻底消灭悬空吃饭与坐窗台！
    // 窗口排队点菜 (order) -> 步行至椅后预备点 -> 精确落座真椅面吃饭 (eat + 餐盘对齐桌面) -> 吃完玩手机 -> 起身释放座位走动
    if (/^FOOD/.test(siteId)) {
      const cTopic = diningTopicForSite(siteId);
      const lvl = floor?.level ?? 1;
      const counters = siteId === 'FOOD1'
        ? [[486.0, 91.0], [496.5, 91.0], [508.5, 91.0], [520.0, 91.0]]
        : siteId === 'FOOD2'
          ? [[-518.0, 98.0], [-508.0, 98.0], [-496.0, 98.0], [-486.0, 98.0]]
          : siteId === 'FOOD3'
            ? [[-906.0, 134.6], [-896.0, 134.6], [-886.0, 134.6], [-878.0, 134.6]]
            : [[370.0, 416.8], [380.0, 416.8], [390.0, 416.8], [396.0, 416.8]];
      const exits = siteId === 'FOOD1'
        ? [[507.2, 54.5], [497.0, 56.5]]
        : siteId === 'FOOD2'
          ? [[-502.0, 68.5], [-513.5, 68.5]]
          : siteId === 'FOOD3'
            ? [[-892.0, 105.0], [-902.5, 105.5]]
            : [[384.0, 398.5], [384.0, 402.0]];

      this.canteenSeatRegistry?.releaseFloor?.(siteId, lvl);
      const floorSeats = this.canteenSeatRegistry?.getSeatsForFloor?.(siteId, lvl, fz) ?? [];
      // 均匀分散挑出真实座椅（跨多排餐桌不扎堆且零双人重占）
      const seatStride = floorSeats.length > 12 ? Math.max(1, Math.floor(floorSeats.length / 12)) : 1;

      for (let i = 0; i < 12; i++) {
        const ctr = safeStand(counters[i % counters.length][0], counters[i % counters.length][1]);
        const ex = safeStand(exits[i % exits.length][0], exits[i % exits.length][1]);
        const npcIdPreview = `npc-${i % 5 === 0 ? 'international' : (i % 3 === 0 ? 'squad' : 'student')}-${i + 201}-in`;
        let assignedSeat = null;
        if (floorSeats.length > 0) {
          const preferred = floorSeats[(i * seatStride) % floorSeats.length];
          assignedSeat = this.canteenSeatRegistry.claimSeat(preferred.id, npcIdPreview)
            ?? this.canteenSeatRegistry.claimFreeSeat(siteId, lvl, npcIdPreview, ctr.x, ctr.y, fz);
        }

        const steps = assignedSeat
          ? [
              { x: ctr.x, y: ctr.y, z: fz, heading: 0, action: 'order', allowSeat: false, duration: 6 + (i % 3) * 2, label: '窗口排队点菜', speed: 1.05 },
              { x: assignedSeat.prepX, y: assignedSeat.prepY, z: fz, heading: assignedSeat.heading, action: 'walk', allowSeat: false, duration: 0.4, label: '端餐走向餐桌', speed: 1.05 },
              {
                x: assignedSeat.x, y: assignedSeat.y, z: assignedSeat.zSeat - SEATED_HIP_HEIGHT,
                heading: assignedSeat.heading, action: 'eat', seated: true, isCanteenSeat: true,
                seatId: assignedSeat.id, siteId, floorLevel: lvl, deskProp: 'mealTray',
                duration: 12 + (i % 4) * 2, label: '坐下吃饭', speed: 1.05,
              },
              {
                x: assignedSeat.x, y: assignedSeat.y, z: assignedSeat.zSeat - SEATED_HIP_HEIGHT,
                heading: assignedSeat.heading, action: 'phone', seated: true, isCanteenSeat: true,
                seatId: assignedSeat.id, siteId, floorLevel: lvl, handProp: 'phone', deskProp: 'mealTray',
                duration: 6 + (i % 3) * 2, label: '边吃边玩手机',
              },
              { x: ex.x, y: ex.y, z: fz, heading: Math.PI, action: 'discuss', allowSeat: false, duration: 3.5, label: '吃完起身走动', speed: 1.15 },
            ]
          : [
              // 若本层无空闲真椅：严格禁止坐姿，仅在窗口点餐与过道走动/聊天
              { x: ctr.x, y: ctr.y, z: fz, heading: 0, action: 'order', allowSeat: false, duration: 6 + (i % 3) * 2, label: '窗口排队点菜', speed: 1.05 },
              { x: ex.x, y: ex.y, z: fz, heading: Math.PI, action: 'discuss', allowSeat: false, duration: 5 + (i % 3) * 2, label: '大厅候座走动', speed: 1.05 },
            ];

        // 错峰分布（确保索引 0 从点餐开始、索引 2/3 直接稳坐真实椅面吃饭）
        const startIdx = i % steps.length;
        const startPt = steps[startIdx];
        const startPhase = startPt.isCanteenSeat ? 'act' : (startIdx === 0 ? 'act' : (i % 3 === 2 ? 'move' : 'act'));
        // 若初始阶段不在椅上，先释放预占，待抵达椅位时动态申请，防死占空椅
        if (assignedSeat && !startPt.isCanteenSeat) {
          this.canteenSeatRegistry.releaseSeat(assignedSeat.id, npcIdPreview);
        }
        const npc = this._spawnNpc({
          x: startPt.x, y: startPt.y, zOverride: startPt.z ?? fz, heading: startPt.heading ?? 0,
          behavior: 'itinerary', role: i % 5 === 0 ? 'international' : (i % 3 === 0 ? 'squad' : 'student'),
          topic: cTopic, speed: 1.05 + (i % 3) * 0.14,
          index: i + 200, list: this.indoorNpcs, seated: false,
        });
        this._assignItinerary(npc, steps, startIdx, startPhase);
      }

      // 2 名固定在过道旁候餐/聊天的师生（严格站立，严禁坐姿）
      const sideX = siteId === 'FOOD1' ? [500.5, 513.2]
        : siteId === 'FOOD2' ? [-495.5, -508.5]
          : siteId === 'FOOD3' ? [-887.0, -897.5]
            : [378.0, 387.5];
      const baseY = siteId === 'FOOD1' ? 76.0 : siteId === 'FOOD2' ? 82.0 : siteId === 'FOOD3' ? 118.0 : 407.0;
      sideX.forEach((sx, i) => {
        const p = safeStand(sx, baseY + (i === 0 ? -4.5 : 4.5));
        this._spawnNpc({
          x: p.x, y: p.y, zOverride: fz, heading: (i % 2 === 0 ? 0 : Math.PI),
          behavior: 'chat', role: i === 1 ? 'teacher' : 'student',
          topic: cTopic, speed: 0, index: i + 220, list: this.indoorNpcs, seated: false,
        });
      });
      return;
    }

    // 21A 男生宿舍 / 21B 女生宿舍：宿管阿姨静止值守 + >=80% 同学沿门厅/走廊走动
    if (siteId === 'D21A' || siteId === 'D21B') {
      const isBoys = siteId === 'D21A';
      const lobbyRoute = [[cx - 4.2, cy - 1.2], [cx + 4.2, cy - 1.2], [cx + 4.2, cy + 1.4], [cx - 4.2, cy + 1.4]];
      if ((floor?.level ?? 1) === 1) {
        const wp = safeStand(cx - 2.6, cy + 1.2);
        this._spawnNpc({ x: wp.x, y: wp.y, zOverride: fz, heading: Math.PI * 0.5, behavior: 'chat', role: 'warden', topic: 'dorm21', speed: 0, index: isBoys ? 21 : 22, list: this.indoorNpcs, seated: false });
        for (let i = 0; i < 6; i++) {
          const pt = lobbyRoute[i % lobbyRoute.length];
          const p = safeStand(pt[0], pt[1]);
          const npc = this._spawnNpc({
            x: p.x, y: p.y, zOverride: fz, heading: (i * 0.9) % (Math.PI * 2),
            behavior: 'walk', role: i === 3 ? 'international' : 'student',
            route: lobbyRoute, topic: 'dorm21', speed: 1.0 + (i % 3) * 0.14,
            index: (isBoys ? 100 : 120) + i, list: this.indoorNpcs, seated: false,
          });
          npc.routeIndex = (i + 1) % lobbyRoute.length;
        }
      } else {
        // 宿舍标准层：1 名静止舍友 + 4 名二维分散走动同学（基于 IndoorNavGrid 最远点采样，消除 1D 直线轨道）
        const dormAnchors = this._indoorNavGrid.sampleDiverseWalkableAnchors(cx, cy, 8, 14);
        const actions = ['phone', 'discuss', 'wait'];
        for (let i = 0; i < 5; i++) {
          const isWalker = i !== 0;
          const pt = dormAnchors[i % dormAnchors.length];
          const p = safeStand(pt[0], pt[1]);
          const npc = this._spawnNpc({
            x: p.x, y: p.y, zOverride: fz, heading: (i * 1.4) % (Math.PI * 2),
            behavior: isWalker ? 'itinerary' : 'chat', role: 'student',
            topic: 'dorm21',
            speed: isWalker ? (0.92 + (i % 3) * 0.14) : 0,
            index: (isBoys ? 140 : 155) + i * 2, list: this.indoorNpcs, seated: false,
          });
          if (isWalker) {
            const steps = [];
            for (let s = 0; s < 4; s++) {
              const ap = dormAnchors[(i * 2 + s * 3) % dormAnchors.length];
              const act = actions[(i + s) % actions.length];
              steps.push({
                x: ap[0], y: ap[1], action: act, allowSeat: false,
                handProp: act === 'phone' ? 'phone' : null,
                duration: 3.5 + ((i + s) % 3) * 1.5,
                speed: 0.92 + (i % 3) * 0.12,
              });
            }
            this._assignItinerary(npc, steps, 0, i % 3 === 0 ? 'act' : 'move');
          }
        }
      }
      return;
    }

    // Round 7/8 Bugfix (#10)：教学楼/公寓/场馆彻底删除 hallRoute 固定一维直线，改为基于 IndoorNavGrid 二维最远点分散漫游！
    // 且 08:30–20:35 期间，给教学楼 50% 教室安排老师讲课 + 5 名学生落座听课，其余时间教室为空！
    const isTeaching = /^(W[MXH]|WT)/.test(siteId);
    const isUpperFloor = (floor?.level ?? 1) >= 2;
    const count = isTeaching ? (isUpperFloor ? 5 : 8) : 6;
    const topic = isTeaching ? 'teaching' : 'general';
    const hallAnchors = this._indoorNavGrid.sampleDiverseWalkableAnchors(cx, cy, 12, 22);
    const hallActions = ['phone', 'discuss', 'wait'];
    for (let i = 0; i < count; i++) {
      const isWalker = i !== 0; // 仅 1 人静止（1F 87.5% 走动，2F–5F 80% 走动，其他 83.3% 走动！）
      const a0 = hallAnchors[(i * 2) % hallAnchors.length];
      const p = safeStand(a0[0], a0[1]);
      const role = i === 0 && topic === 'teaching' ? 'teacher' : (i % 6 === 0 ? 'international' : (i % 4 === 0 ? 'squad' : 'student'));
      const npc = this._spawnNpc({
        x: p.x, y: p.y, zOverride: fz, heading: yaw + (i * 1.15),
        behavior: isWalker ? 'itinerary' : 'chat', role,
        topic, speed: isWalker ? (0.92 + (i % 4) * 0.12) : 0, index: i + 40, list: this.indoorNpcs,
        seated: false,
      });
      if (isWalker) {
        const steps = [];
        const hopCount = Math.min(4, Math.max(3, hallAnchors.length));
        for (let s = 0; s < hopCount; s++) {
          const wp = hallAnchors[(i * 3 + s * 2 + 1) % hallAnchors.length];
          const act = hallActions[(i + s) % hallActions.length];
          steps.push({
            x: wp[0], y: wp[1], action: act, allowSeat: false,
            handProp: act === 'phone' ? 'phone' : null,
            duration: 3.0 + ((i + s) % 4) * 1.4,
            speed: 0.90 + ((i + s) % 3) * 0.14,
          });
        }
        this._assignItinerary(npc, steps, 0, i % 3 === 0 ? 'act' : 'move');
      }
    }

    if (isTeaching && isClassTimeMinutes(this._context.clockMinutes) && Array.isArray(rooms) && rooms.length > 0) {
      const deskProps = ['openBook', 'laptop', 'tablet'];
      const studentLocalSpots = [[-1.8, 1.4], [0.4, 1.4], [-1.8, -0.6], [0.4, -0.6], [-1.8, -2.6]];
      const lvl = floor?.level ?? 1;
      rooms.forEach((rm, rIdx) => {
        const row = rm?.row ?? rm;
        if (!Array.isArray(row) || row.length < 10) return;
        if (siteId === 'WH1' && lvl === 1 && row[4] > -86.5 && row[4] < -78.0) return;
        if (siteId === 'WX3' && lvl === 1 && row[3] > -214.0 && row[3] < -203.0 && row[4] > 28.0 && row[4] < 40.0) return;
        if (!isRoomHavingClass(siteId, lvl, rIdx)) return;

        const rz = Number.isFinite(row[5]) ? row[5] : fz;
        const rot = Number(row[6]) || 0;
        const baseIdx = 500 + rIdx * 10;
        // 讲台授课老师（local (-1.2..1.2, 3.8)，朝向学生 -Y，在讲台小范围踱步讲课与板书）
        const [tx, ty] = roomPoint(row, 0.0, 3.8, 0);
        const [tL_x, tL_y] = roomPoint(row, -1.2, 3.8, 0);
        const [tR_x, tR_y] = roomPoint(row, 1.2, 3.8, 0);
        const teacher = this._spawnNpc({
          x: tx, y: ty, zOverride: rz, heading: -(rot + Math.PI),
          behavior: 'itinerary', role: 'teacher', topic: 'teaching', speed: 0.8,
          index: baseIdx, list: this.indoorNpcs, seated: false, talkative: false,
        });
        this._assignItinerary(teacher, [
          { x: tL_x, y: tL_y, heading: -(rot + Math.PI), action: 'discuss', allowSeat: false, duration: 8, label: '讲台授课讲解', speed: 0.78 },
          { x: tR_x, y: tR_y, heading: -(rot + Math.PI), action: 'discuss', allowSeat: false, duration: 8, label: '黑板板书讲解', speed: 0.78 },
        ], rIdx % 2, 'act');
        // 5 名活态听课学生（朝向黑板与讲台 +Y，在听课/讨论/玩手机/趴桌打盹/自习间自然轮转）
        studentLocalSpots.forEach(([lx, ly], sIdx) => {
          const [sx, sy] = roomPoint(row, lx, ly, 0);
          const dp = deskProps[(rIdx + sIdx) % deskProps.length];
          const stu = this._spawnNpc({
            x: sx, y: sy, zOverride: rz, heading: -rot,
            behavior: 'itinerary', role: sIdx === 4 && rIdx % 3 === 0 ? 'international' : 'student',
            topic: 'teaching', speed: 0, index: baseIdx + 1 + sIdx,
            list: this.indoorNpcs, seated: true,
            deskProp: dp,
            talkative: false,
          });
          const seq = [
            { x: sx, y: sy, heading: -rot, action: 'class', seated: true, deskProp: dp, duration: 10 + (sIdx % 3) * 3 },
            { x: sx, y: sy, heading: -rot, action: sIdx % 2 === 0 ? 'study' : 'discuss', seated: true, deskProp: dp, duration: 7 + (sIdx % 2) * 2 },
            { x: sx, y: sy, heading: -rot, action: sIdx === 3 ? 'sleep' : 'phone', seated: true, handProp: sIdx === 3 ? null : 'phone', deskProp: dp, duration: 6 + (sIdx % 2) * 3 },
          ];
          this._assignItinerary(stu, seq, (rIdx + sIdx) % seq.length, 'act');
        });
      });
    }
  }

  clearIndoorScene() {
    if (this._currentIndoorArgs?.siteId && /^FOOD/.test(this._currentIndoorArgs.siteId)) {
      this.canteenSeatRegistry?.releaseFloor?.(this._currentIndoorArgs.siteId, this._currentIndoorArgs.floor?.level ?? null);
    }
    for (const npc of this.indoorNpcs) {
      if (npc.boundSeatId) this.canteenSeatRegistry?.releaseSeat?.(npc.boundSeatId, npc.id);
      this.scene?.remove?.(npc.character.root);
      npc.character.dispose();
    }
    this.indoorNpcs = [];
    this._indoorMode = false;
    this._indoorNavGrid = null;
    for (const npc of this._keptOutdoor) npc.character.root.visible = false;
    this._keptOutdoor.length = 0;
  }

  /** Round 6 (R6-EX2 / Bugfix)：统一判定骑行 NPC 原车壳是否应可见（正常骑行、抢车拉人或反抢演出期可见，消除刚抢车消失 0.72s 与双车问题）。 */
  _shouldShowNpcBike(npc, inRange = true) {
    if (this._indoorMode || !this._outdoorVisible || !inRange) return false;
    if (!npc.hijacked && npc.behavior === 'cycle') return true;
    return Boolean((npc.behavior === 'yanked' || npc.behavior === 'reclaiming') && npc.keepCarVisibleDuringYank);
  }

  /** Round 6 (R6-EX2 / Bugfix)：统一判定汽车 NPC 原车壳是否应可见（正常驾驶、拉门被抢或反抢演出期间可见）。 */
  _shouldShowNpcCar(npc, inRange = true) {
    if (this._indoorMode || !this._outdoorVisible || !inRange) return false;
    if (!npc.hijacked && npc.behavior === 'drive_car') return true;
    return Boolean((npc.behavior === 'yanked' || npc.behavior === 'reclaiming') && npc.keepCarVisibleDuringYank);
  }

  setOutdoorVisible(visible) {
    if (!visible) for (const npc of this._reacting) this._finishKnock(npc);
    this._keptOutdoor.length = 0;
    this._spatialHash.clear();
    this._outdoorVisible = Boolean(visible);
    if (this._farProxyMesh) {
      this._farProxyMesh.visible = this._outdoorVisible && !this._indoorMode;
      if (!this._farProxyMesh.visible) this._farProxyMesh.count = 0;
    }
    for (const npc of this.npcs) {
      npc.character.root.visible = this._outdoorVisible;
      if (npc.bikeMesh) npc.bikeMesh.setVisible(this._shouldShowNpcBike(npc, true));
      if (!this._outdoorVisible && npc.cyclistObsId) {
        this.collision?.removeObstacle?.(npc.cyclistObsId);
        npc.cyclistObsId = null;
      }
    }
    for (const npc of this.carDrivers) {
      npc.character.root.visible = this._outdoorVisible;
      if (npc.carMesh) npc.carMesh.setVisible(this._shouldShowNpcCar(npc, true));
    }
    if (!this._outdoorVisible) this.visibleCount = 0;
  }

  setVisible(visible) {
    this.setOutdoorVisible(visible);
  }

  /** Round 6 (R6-EX3)：注册外部活跃/停放车辆障碍回调（玩家车 + 路边活态车）用于车车避让与人车避让。 */
  setVehicleObstacleProvider(fn) {
    this._vehicleObstacleProvider = typeof fn === 'function' ? fn : null;
  }

  /** Round 6 (R6-EX1)：注册受害 NPC 追上被抢车辆时的反向抢回处理回调。 */
  setHijackReclaimHandler(fn) {
    this._hijackReclaimHandler = typeof fn === 'function' ? fn : null;
  }

  /** Round 6 (R6-EX5)：征召站点附近候车/步行同学准备登上小白车（玩家 Cos 司机或正常运营小白）。 */
  recruitShuttlePassengers(stopPos, bus, maxCount = 2) {
    if (!stopPos || !bus || maxCount <= 0 || this._indoorMode) return [];
    const cands = [];
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (!n || n.hijacked || n.seated || n.bikeMesh || n.behavior === 'cycle') continue;
      if (n.behavior === 'boarding_shuttle' || n.behavior === 'riding_shuttle') continue;
      if (n.behavior === 'yanked' || n.behavior === 'chase_hijacker' || n.behavior === 'exhausted' || n.behavior === 'reclaiming') continue;
      if (n.role === 'warden' || n.role === 'barista' || n.role === 'driver') continue;
      if ((n.shuttleCooldown ?? 0) > 0) continue;
      const d = Math.hypot(n.x - stopPos.x, n.y - stopPos.y);
      if (d <= 22) cands.push({ npc: n, d, priority: n.behavior === 'wait' ? 0 : 1 });
    }
    cands.sort((a, b) => a.priority - b.priority || a.d - b.d);
    const chosen = [];
    for (let i = 0; i < Math.min(maxCount, cands.length); i++) {
      const npc = cands[i].npc;
      this._finishKnock(npc);
      npc._prevBehaviorBeforeShuttle = npc.behavior;
      npc.behavior = 'boarding_shuttle';
      npc.boardingBus = bus;
      npc.boardingTimer = 0;
      npc.boardingStopName = stopPos.name || stopPos.short || '小白站';
      npc.line = SHUTTLE_COS_BOARD_LINES[Math.floor(this.rng() * SHUTTLE_COS_BOARD_LINES.length)];
      npc.bubbleTimer = 4.2;
      npc.talkative = true;
      chosen.push(npc);
    }
    return chosen;
  }

  /** Round 6 (R6-EX5)：让乘小白车的 NPC 同学安全下车到站台地面并恢复正常校园漫步。 */
  releaseShuttlePassenger(npc, dropPos, heading = 0, stopName = '校园站点') {
    if (!npc) return;
    npc.x = dropPos?.x ?? npc.x;
    npc.y = dropPos?.y ?? npc.y;
    npc.z = this.elevation?.sample(npc.x, npc.y, dropPos?.z ?? 0) ?? 0;
    npc.heading = heading;
    npc.seated = false;
    npc.ridingBus = null;
    npc.boardingBus = null;
    npc.character.root.scale.setScalar(1.0);
    npc.character.root.visible = !this._indoorMode && this._outdoorVisible;
    npc.behavior = npc.route?.length >= 2 ? 'walk' : (npc._prevBehaviorBeforeShuttle === 'wait' ? 'wait' : 'wait');
    npc.shuttleCooldown = 28;
    const tpl = SHUTTLE_COS_ALIGHT_LINES[Math.floor(this.rng() * SHUTTLE_COS_ALIGHT_LINES.length)];
    npc.line = tpl.replace(/\{stop\}/g, stopName || '站点');
    npc.bubbleTimer = 4.2;
  }

  /** Round 9 (#3)：判断 NPC 是否处于小白乘车/上车或抢车演出态（绝不可当作外部碰撞体弹飞车辆或触发撞人台词）。 */
  _shouldSkipDynamicObstacle(n) {
    return !n || n.knockReact?.phase === 'fly'
      || n.behavior === 'riding_shuttle'
      || n.behavior === 'boarding_shuttle'
      || n.behavior === 'yanked'
      || n.behavior === 'reclaiming'
      || Boolean(n.ridingBus || n.boardingBus);
  }

  /** 提供附近动态 NPC 圆形碰撞列表给 collision.js 做柔性分离（#8：O(1) 16m 空间哈希查询；#3：严格排除乘/上小白乘客）。 */
  getDynamicObstaclesNear(px, py, radius = 2.5, indoor = false) {
    if (indoor === this._indoorMode && this._spatialHash._usedKeys.length > 0) {
      const hits = this._spatialHash.query(px, py, radius + 0.6, []);
      const out = [];
      for (let i = 0; i < hits.length; i++) {
        const n = hits[i];
        if (this._shouldSkipDynamicObstacle(n)) continue;
        const dx = n.x - px;
        const dy = n.y - py;
        const lim = radius + n.radius;
        if (dx * dx + dy * dy <= lim * lim) out.push(n);
      }
      return out;
    }
    const pool = indoor ? this.indoorNpcs : this.npcs;
    const out = [];
    for (let i = 0; i < pool.length; i++) {
      const n = pool[i];
      if (this._shouldSkipDynamicObstacle(n)) continue;
      const dx = n.x - px;
      const dy = n.y - py;
      if (dx * dx + dy * dy <= (radius + n.radius) * (radius + n.radius)) {
        out.push(n);
      }
    }
    return out;
  }

  /** 注册小白通勤车列表回调，使骑行/步行 NPC 也能避开停靠或行驶中的小白车体与车尾。 */
  setShuttleProvider(fn) {
    this._shuttleProvider = typeof fn === 'function' ? fn : null;
  }

  /**
   * 当 NPC 与小白路线冲突时触发自动避让：
   * - 按小白行驶方向的横向法线（左/右）选择更近且无建筑阻挡的一侧主动迈腿/蹬车让开
   * - 连带同组 squad 队员一齐向同一安全侧避让，彻底消除路中央死锁对视！
   */
  triggerYieldFromShuttle(npc, bus, _cascade = true) {
    if (!npc || !bus || npc.seated) return false;
    if (npc.yieldState && npc.yieldState.timer > 0) {
      // 已在避让中：仅延长保持时间，避免中轴线附近反复翻向抖动
      npc.yieldState.timer = Math.max(npc.yieldState.timer, 0.9);
      return true;
    }
    const fx = Math.sin(bus.heading ?? 0);
    const fy = Math.cos(bus.heading ?? 0);
    const rx = Math.cos(bus.heading ?? 0);
    const ry = -Math.sin(bus.heading ?? 0);
    const dx = npc.x - bus.x;
    const dy = npc.y - bus.y;
    const lat = dx * rx + dy * ry;
    let side = lat >= 0 ? 1 : -1;

    // 若选中避让侧紧贴建筑墙体或水域（P2-31），则自动改向另一侧
    const testX = npc.x + rx * side * 3.0;
    const testY = npc.y + ry * side * 3.0;
    const blockedPrimary = this.collision?.containsBuilding?.(testX, testY)
      || this.collision?.containsWater?.(testX, testY)
      || (npc.z >= -1.0 && isInSunkenPitWorld(testX, testY));
    if (blockedPrimary) {
      const altX = npc.x - rx * side * 3.0;
      const altY = npc.y - ry * side * 3.0;
      const blockedAlt = this.collision?.containsBuilding?.(altX, altY)
        || this.collision?.containsWater?.(altX, altY)
        || (npc.z >= -1.0 && isInSunkenPitWorld(altX, altY));
      if (!blockedAlt) side = -side;
    }

    // 侧移为主、略带少量斜前方分量（避免朝小白方向倒退）
    let vx = rx * side + fx * 0.16;
    let vy = ry * side + fy * 0.16;
    const vLen = Math.hypot(vx, vy) || 1;
    vx /= vLen;
    vy /= vLen;

    const isCycle = npc.behavior === 'cycle';
    npc.yieldState = {
      dirX: vx,
      dirY: vy,
      speed: isCycle ? 4.2 : 2.6,
      timer: 1.4,
      busX: bus.x,
      busY: bus.y,
      busFx: fx,
      busFy: fy,
      busRx: rx,
      busRy: ry,
      side,
    };
    npc.pauseTimer = 0;

    // 通知附近同组小队/情侣同伴一同往同一安全侧避让
    if (_cascade && !this._indoorMode) {
      const leader = npc.squadLeader || npc;
      for (let i = 0; i < this.npcs.length; i++) {
        const other = this.npcs[i];
        if (other === npc || other.seated) continue;
        const sameSquad = other === leader || other.squadLeader === leader;
        if (sameSquad && Math.hypot(other.x - npc.x, other.y - npc.y) < 4.5) {
          this.triggerYieldFromShuttle(other, bus, false);
        }
      }
    }
    return true;
  }

  _drawKnockReaction() {
    if (!this._reactionBag.length) {
      const bag = this._reactionBag = [true, true, true, false, false];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(this._knockRng() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    return this._reactionBag.pop();
  }

  onCarKnockNpc(npc, vehicle, side, bike = false) {
    const prev = npc.knockReact;
    if (prev?.time < 1.2 || (!prev && this._reacting.size >= 12)) return false;
    const speed = Math.abs(vehicle.speed);
    const angle = vehicle.heading + side * (vehicle.speed < 0 ? 2.05 : 1.09);
    if (speed < 2.2) {
      this._moveKnocked(npc, Math.sin(angle) * 0.12, Math.cos(angle) * 0.12);
      return false;
    }
    const distance = bike ? Math.min(1.6, 0.8 + speed * 0.065) : Math.min(4.2, 2.4 + speed * 0.09);
    const speak = Boolean(prev) || this._drawKnockReaction();
    const origin = prev?.origin ?? { x: npc.x, y: npc.y, z: npc.z, heading: npc.heading, line: npc.line };
    npc.knockReact = {
      origin, phase: 'fly', time: 0, dx: Math.sin(angle) * distance, dy: Math.cos(angle) * distance,
      reactUntil: 1.65 + (speak ? 3 + this._knockRng() : 0),
      line: speak ? knockLine(npc, classifyDialogueTopic(npc.x, npc.y), speed >= 12, prev,
        this.roughLanguage, this._recentKnockLines, this._knockRng) : null,
    };
    this._reacting.add(npc);
    npc.character.triggerWave?.(0);
    if (npc.squadLeader) npc.squadLeader.waitForMember = 4;
    npc.yieldState = null;
    npc.bubbleTimer = 0;
    return true;
  }

  _moveKnocked(npc, dx, dy) {
    const radius = npc.radius ?? 0.32;
    const p = this.collision.moveCircle(npc.x, npc.y, dx, dy, radius, ['building', 'water'], npc.z,
      { useFullBuildings: true, ignoreActors: true, useBvh: true });
    if (isOutdoorPointForbidden(p.x, p.y, npc.z, this.collision, {
      isInSunkenPit: isInSunkenPitWorld, allowGrass: true, buildingMargin: radius, waterMargin: radius,
    })) return;
    npc.x = p.x;
    npc.y = p.y;
    npc.z = this.elevation?.sample(p.x, p.y, npc.z) ?? npc.z;
  }

  _finishKnock(npc) {
    if (!npc.knockReact) return;
    // 路线索引和行程在受撞时暂停，恢复时无需重新抽取。
    Object.assign(npc, npc.knockReact.origin, { knockReact: null, bubbleTimer: 0, yieldState: null,
      _blockedTime: 0, _detourTimer: 0, _crowdTurn: 0, _goalX: null, _noProgress: 0, waveTimer: 0, targetLookYaw: 0 });
    this._reacting.delete(npc);
    if (npc.squadLeader) npc.squadLeader.waitForMember = 0;
    npc.character.root.position.set(npc.x, npc.y, npc.z);
    npc.character.root.rotation.z = -npc.heading;
    npc.character.setLookYaw(0);
  }

  _stepKnock(npc, dt, player) {
    const k = npc.knockReact;
    const prev = k.time;
    k.time += dt;
    const t = Math.min(1, k.time / 0.55);
    if (prev < 0.55) {
      const u = prev / 0.55, delta = (t - u) * (2 - t - u);
      this._moveKnocked(npc, k.dx * delta, k.dy * delta);
    }
    if (k.line && prev < 0.15 && k.time >= 0.15) {
      npc.line = k.line;
      npc.bubbleTimer = 2.9;
    }
    k.phase = t < 1 ? 'fly' : k.time < 1.65 ? 'getup' : k.time < k.reactUntil ? 'react' : 'return';
    if (k.phase === 'return') {
      const dx = k.origin.x - npc.x, dy = k.origin.y - npc.y, d = Math.hypot(dx, dy);
      if (d < 0.08 || k.time >= k.reactUntil + 6) return this._finishKnock(npc);
      const step = Math.min(1, dt * 1.75 / d);
      npc.heading = Math.atan2(dx, dy);
      this._moveKnocked(npc, dx * step, dy * step);
      npc.character.setLookYaw(0);
    } else if (k.phase === 'react' && player) {
      const target = Math.atan2(player.x - npc.x, player.y - npc.y);
      npc.heading += normalizeAngle(target - npc.heading) * (1 - Math.exp(-6 * dt));
      npc.character.setLookYaw(normalizeAngle(target - npc.heading));
    }
    npc.character.root.position.set(npc.x, npc.y, npc.z + Math.sin(t * Math.PI) * 0.36);
    npc.character.root.rotation.z = -npc.heading;
    npc.character.animate(dt, { activityPose: k.time < 1.65 ? 'knocked_aside' : null, knockTime: k.time,
      moving: k.phase === 'return', speed: k.phase === 'return' ? 1.75 : 0, onGround: t === 1 });
  }

  /** 玩家轻碰 NPC 时侧身让路并弹出礼貌气泡（乘/上小白乘客直接忽略防误弹撞人台词）。 */
  onPlayerBump(npc) {
    if (!npc || npc.knockReact || npc.bumpCooldown > 0 || this._shouldSkipDynamicObstacle(npc)) return null;
    npc.bumpCooldown = 4.0;
    npc.pauseTimer = 1.4;
    npc.line = getBumpLine(npc.role, this.rng);
    npc.bubbleTimer = 2.4;
    npc.character.triggerWave(1.0);
    return npc.line;
  }

  /** Round 4 / Round 6 Bugfix：查询附近贴身跟前正在骑车或开车的 NPC（收紧至真正跟前：单车/电车 <= 1.9m、汽车 <= 2.6m）。 */
  findNearestHijackable(px, py, pz = 0, { bikeRange = 1.9, carRange = 2.6 } = {}) {
    if (this._indoorMode) return null;
    let best = null;
    let bestScore = Infinity;
    const scan = (pool, behavior, range, maxDz, weight) => {
      for (const npc of pool) {
        if (npc.behavior !== behavior || npc.hijacked || Math.abs((npc.z ?? 0) - pz) > maxDz) continue;
        const distance = Math.hypot(npc.x - px, npc.y - py);
        const score = distance * weight;
        if (distance <= range && score < bestScore) {
          bestScore = score;
          best = { npc, distance };
        }
      }
    };
    scan(this.cyclists, 'cycle', bikeRange, 2.2, 1);
    scan(this.carDrivers, 'drive_car', carRange, 2.4, 0.92);
    if (!best) return null;
    const { npc, distance } = best;
    const car = npc.behavior === 'drive_car';
    const isEbike = !car && Boolean(npc.isEbike);
    return {
      npc,
      kind: car ? 'car' : 'bike',
      isEbike,
      name: npc.vehicleName || (car ? '校园轿车' : isEbike ? '校园电动单车' : '7MA 共享单车'),
      catalogSpec: npc.catalogSpec ?? null,
      x: npc.x, y: npc.y, z: npc.z ?? 0,
      heading: npc.heading ?? 0,
      distance,
      isHijack: true,
    };
  }

  /** GTA 抢车阶段 1：将骑车/开车 NPC 与载具分离，演出期间保留原车壳/单车可见实现 0ms 无缝接力（修复刚抢车消失几秒 Bug）。 */
  beginHijackVictim(npc, { keepCarVisible = false } = {}) {
    if (!npc) return null;
    npc.hijacked = true;
    npc.seated = false;
    npc.behavior = 'yanked';
    npc.hijackPose = 'yanked';
    npc.keepCarVisibleDuringYank = Boolean(keepCarVisible);
    npc.character.root.scale.setScalar(1.0);
    npc.character.root.visible = true;
    // Bugfix：自行车/电动车与小轿车在拉人演出期间同样保持原车体显示，直到 onComplete 接管瞬间再隐藏
    if (npc.bikeMesh && !keepCarVisible) npc.bikeMesh.setVisible(false);
    if (npc.carMesh && !keepCarVisible) npc.carMesh.setVisible(false);
    if (npc.obsId) this.collision?.removeObstacle?.(npc.obsId);
    if (npc.cyclistObsId) {
      this.collision?.removeObstacle?.(npc.cyclistObsId);
      npc.cyclistObsId = null;
    }
    const category = npc.vehicleKind === 'car' ? 'car' : (npc.isEbike ? 'ebike' : 'bicycle');
    npc.hijackCategory = category;
    npc.hijackVehicleName = npc.vehicleName || (category === 'car' ? '校园轿车' : category === 'ebike' ? '校园电动单车' : '7MA 共享单车');
    npc.line = pickHijackLine(category, 'yell', npc.hijackVehicleName, this.rng, this._usedHijackLines);
    npc.bubbleTimer = 4.4;
    npc.talkative = true;
    return npc;
  }

  /** R5-EX4 / Bugfix：抢车演出完成瞬间无缝隐藏原 NPC 车壳/单车（已同帧切换至玩家接管的活态车，零消失零双车）。 */
  finishCarHijackSwap(npc) {
    if (!npc) return;
    npc.keepCarVisibleDuringYank = false;
    if (npc.carMesh) {
      npc.carMesh.setDoorOpen?.(0);
      npc.carMesh.setVisible(false);
    }
    if (npc.bikeMesh) {
      npc.bikeMesh.setVisible(false);
    }
  }

  /** GTA 抢走小白车时，在驾驶位外侧生成一名穿统一司机装束的活态像素司机用于被拉下车与追击喘气。 */
  spawnHijackedShuttleDriver(bus) {
    if (!bus) return null;
    const sinH = Math.sin(bus.heading ?? 0);
    const cosH = Math.cos(bus.heading ?? 0);
    const lx = -0.45, ly = 1.2;
    const x = bus.x + lx * cosH + ly * sinH;
    const y = bus.y - lx * sinH + ly * cosH;
    const z = this.elevation?.sample(x, y, bus.z ?? 0) ?? 0;
    const npc = this._spawnNpc({
      x, y, zOverride: z,
      heading: bus.heading ?? 0,
      behavior: 'yanked',
      role: 'driver',
      speed: 4.5,
      index: 900 + this._tempChaseNpcs.length,
      list: this._tempChaseNpcs,
      seated: false,
      talkative: true,
    });
    npc.name = npc.profile.name = `${bus.name}司机师傅`;
    npc.isShuttleDriver = true;
    npc.hijackedBus = bus;
    npc.hijacked = true;
    npc.vehicleKind = 'shuttle';
    npc.hijackCategory = 'shuttle';
    npc.hijackVehicleName = bus.name || '小白通勤车';
    npc.hijackPose = 'yanked';
    npc.line = pickHijackLine('shuttle', 'yell', npc.hijackVehicleName, this.rng, this._usedHijackLines);
    npc.bubbleTimer = 4.6;
    return npc;
  }

  /**
   * GTA 抢车阶段 2 完成：受害 NPC 全力追击【被抢走的车辆本身】（R5-EX1 & R6-EX1）。
   */
  startVictimChase(npc, { vehicleRef = null, vehicleCategory = null, vehicleName = null } = {}) {
    if (!npc) return;
    npc.keepCarVisibleDuringYank = false;
    if (npc.carMesh) npc.carMesh.setVisible(false);
    if (npc.bikeMesh) npc.bikeMesh.setVisible(false);
    npc.behavior = 'chase_hijacker';
    npc.hijackPose = null;
    npc.chaseDist = 0;
    npc.chaseTime = 0;
    npc.chaseLineRefreshed = false;
    npc.closingLineTriggered = false;
    npc.reclaimTriggered = false;
    npc.exhaustedTimer = 0;
    npc.chaseVehicleRef = vehicleRef ?? null;
    const category = vehicleCategory
      || npc.hijackCategory
      || (npc.isShuttleDriver || npc.vehicleKind === 'shuttle' ? 'shuttle' : npc.vehicleKind === 'car' ? 'car' : npc.isEbike ? 'ebike' : 'bicycle');
    npc.hijackCategory = category;
    if (vehicleName) npc.hijackVehicleName = vehicleName;
    npc.line = pickHijackLine(category, 'chase', npc.hijackVehicleName, this.rng, this._usedHijackLines);
    npc.bubbleTimer = 4.6;
  }

  /** Round 6 (R6-EX1)：受害 NPC 成功重新抢回车辆后，从车辆当前位置无缝恢复巡航并弹出专属台词。 */
  completeVictimReclaim(npc, finalPose = null, { wasOccupied = true } = {}) {
    if (!npc) return;
    const category = npc.hijackCategory
      || (npc.isShuttleDriver ? 'shuttle' : npc.vehicleKind === 'car' ? 'car' : npc.isEbike ? 'ebike' : 'bicycle');
    const stage = wasOccupied ? 'reclaim_player' : 'reclaim_empty';
    npc.line = pickHijackLine(category, stage, npc.hijackVehicleName, this.rng, this._usedHijackLines);
    npc.bubbleTimer = 5.2;
    npc.talkative = true;
    npc.chaseVehicleRef = null;
    npc.hijackPose = null;
    npc.keepCarVisibleDuringYank = false;
    npc.exhaustedTimer = 0;
    npc.reclaimTriggered = false;

    if (finalPose) {
      npc.x = Number.isFinite(finalPose.x) ? finalPose.x : npc.x;
      npc.y = Number.isFinite(finalPose.y) ? finalPose.y : npc.y;
      npc.z = this.elevation?.sample(npc.x, npc.y, finalPose.z ?? npc.z) ?? (finalPose.z ?? 0);
      if (Number.isFinite(finalPose.heading)) npc.heading = finalPose.heading;
    }

    // 临时小白司机夺回后：自身隐藏并标记回收，由 bus.driverChar 正式重坐驾驶位回环线
    if (npc.isShuttleDriver) {
      npc.hijacked = false;
      npc.gaveUp = true;
      npc.behavior = 'reclaimed_shuttle';
      npc.reclaimedHoldTimer = 4.2;
      npc.character.root.visible = false;
      return;
    }

    npc.hijacked = false;
    // 更新 routeIndex 到离当前夺回位置最近的路线节点，避免折返瞬移
    if (Array.isArray(npc.route) && npc.route.length >= 2) {
      let bestIdx = 0, bestD = Infinity;
      for (let i = 0; i < npc.route.length; i++) {
        const d = Math.hypot(npc.route[i][0] - npc.x, npc.route[i][1] - npc.y);
        if (d < bestD) { bestD = d; bestIdx = i; }
      }
      npc.routeIndex = (bestIdx + 1) % npc.route.length;
    }

    if (npc.vehicleKind === 'car' && npc.carMesh) {
      const fit = npc.driverFit || getCatalogCarDriverFit(npc.catalogSpec);
      npc.driverFit = fit;
      npc.behavior = 'drive_car';
      npc.seated = true;
      npc.reclaimDriveGrace = 2.6; // Bugfix：刚夺回车后给 2.6s 免礼让窗，立刻真正开走不被刚甩下的主角卡住
      npc.character.root.scale.setScalar(fit.scale);
      npc.carMesh.setDoorOpen?.(0);
      npc.carMesh.setPose(npc.x, npc.y, npc.z, npc.heading, 0, 1);
      npc.carMesh.setVisible(this._shouldShowNpcCar(npc, true));
      const fx = Math.sin(npc.heading), fy = Math.cos(npc.heading);
      const rx = Math.cos(npc.heading), ry = -Math.sin(npc.heading);
      npc.character.root.position.set(
        npc.x + fit.seatX * rx + fit.seatY * fx,
        npc.y + fit.seatX * ry + fit.seatY * fy,
        npc.z + fit.seatZ,
      );
      npc.character.root.rotation.z = -npc.heading;
      npc.character.animate(0.016, { seated: true, moving: false, onGround: true });
    } else if (npc.bikeMesh) {
      npc.behavior = 'cycle';
      npc.seated = false;
      npc.reclaimDriveGrace = 2.6;
      npc.character.root.scale.setScalar(1.0);
      npc.bikeMesh.setPose(npc.x, npc.y, npc.z, npc.heading, 0, 1);
      npc.bikeMesh.setVisible(this._shouldShowNpcBike(npc, true));
      npc.character.root.position.set(npc.x, npc.y, npc.z);
      npc.character.root.rotation.z = -npc.heading;
      npc.character.animate(0.016, { riding: true, moving: true, onGround: true, speed: npc.speed || 4.5 });
    }
  }

  /** 被抢载具自动归位后，让原 NPC 重新恢复巡航（避免全校动态车越来越少）。 */
  restoreHijackedNpcVehicle(npc) {
    if (!npc || npc.isShuttleDriver) return;
    npc.hijacked = false;
    npc.keepCarVisibleDuringYank = false;
    npc.exhaustedTimer = 0;
    npc.chaseVehicleRef = null;
    npc.hijackPose = null;
    npc.reclaimTriggered = false;
    if (npc.vehicleKind === 'car' && npc.carMesh) {
      const fit = npc.driverFit || getCatalogCarDriverFit(npc.catalogSpec);
      npc.driverFit = fit;
      npc.behavior = 'drive_car';
      npc.seated = true;
      npc.character.root.scale.setScalar(fit.scale);
      npc.carMesh.setDoorOpen?.(0);
      npc.carMesh.setVisible(this._shouldShowNpcCar(npc, true));
    } else if (npc.bikeMesh) {
      npc.behavior = 'cycle';
      npc.seated = false;
      npc.character.root.scale.setScalar(1.0);
      npc.bikeMesh.setVisible(this._shouldShowNpcBike(npc, true));
    }
  }

  _enterVictimExhausted(npc) {
    npc.behavior = 'exhausted';
    npc.exhaustedTimer = 5.4;
    const category = npc.hijackCategory || (npc.isShuttleDriver ? 'shuttle' : npc.vehicleKind === 'car' ? 'car' : npc.isEbike ? 'ebike' : 'bicycle');
    npc.line = pickHijackLine(category, 'exhausted', npc.hijackVehicleName, this.rng, this._usedHijackLines);
    npc.bubbleTimer = 5.4;
  }

  _updateDisplacedDriver(npc, dt, playerPos, followRoute) {
    let speed = 0;
    if (followRoute && npc.behavior === 'walk' && npc.route?.length >= 2) {
      speed = this._advanceRoute(npc, dt, false);
    } else if (npc.behavior === 'yanked' || npc.behavior === 'reclaiming'
        || npc.behavior === 'chase_hijacker' || npc.behavior === 'exhausted') {
      speed = this._stepHijackVictim(npc, dt, playerPos);
    }
    if (npc.behavior === 'yanked' || npc.behavior === 'reclaiming') return;
    npc.z = this.elevation?.sample(npc.x, npc.y, npc.z) ?? 0;
    npc.character.root.position.set(npc.x, npc.y, npc.z);
    npc.character.root.rotation.z = -npc.heading;
    npc.character.animate(dt, {
      speed,
      moving: speed > 0.14,
      running: npc.behavior === 'chase_hijacker',
      onGround: true,
      activityPose: npc.behavior === 'exhausted' ? 'exhausted' : null,
      walkRefSpeed: 1.5,
    });
  }

  _stepHijackVictim(npc, dt, playerPos) {
    if (npc.behavior === 'yanked' || npc.behavior === 'reclaiming') {
      npc.character.root.position.set(npc.x, npc.y, npc.z);
      npc.character.root.rotation.z = -npc.heading;
      npc.character.animate(dt, { moving: false, onGround: true, activityPose: npc.hijackPose || 'yanked' });
      return 0;
    }

    if (npc.behavior === 'chase_hijacker') {
      npc.chaseTime = (npc.chaseTime ?? 0) + dt;
      // R5-EX1：追击目标优先锁定被抢走的车辆本身（而非主人公）
      const vehTarget = typeof npc.chaseVehicleRef?.getPos === 'function' ? npc.chaseVehicleRef.getPos() : null;
      if (npc.chaseVehicleRef && vehTarget && vehTarget.active === false) {
        this._enterVictimExhausted(npc);
        return 0;
      }
      const targetPos = vehTarget || playerPos;
      const tx = targetPos ? targetPos.x - npc.x : 0;
      const ty = targetPos ? targetPos.y - npc.y : 0;
      const dist = Math.hypot(tx, ty);
      const vehSpeed = Math.abs(vehTarget?.speed ?? 0);
      const vehKind = vehTarget?.kind || npc.vehicleKind || 'bike';
      const reclaimRange = HIJACK_RECLAIM_RANGE_BY_KIND[vehKind] ?? 1.65;

      // R6-EX1：追近车辆（<= 7.5m）弹出临近威胁/警告台词，拉满沉浸压迫感
      if (!npc.closingLineTriggered && dist <= 7.5 && dist > reclaimRange && npc.chaseTime >= 1.5) {
        npc.closingLineTriggered = true;
        npc.line = pickHijackLine(npc.hijackCategory || 'bicycle', 'closing_in', npc.hijackVehicleName, this.rng, this._usedHijackLines);
        npc.bubbleTimer = 3.8;
      } else if (!npc.chaseLineRefreshed && npc.chaseTime >= 5.2 && dist > 7.5) {
        npc.chaseLineRefreshed = true;
        npc.line = pickHijackLine(npc.hijackCategory || 'bicycle', 'chase', npc.hijackVehicleName, this.rng, this._usedHijackLines);
        npc.bubbleTimer = 4.2;
      }

      // Bugfix：主角抢车后前 4.0 秒内不可被任何 NPC 反抢；满 4 秒且 NPC 真正追到跟前（reclaimRange）才触发重新抢回！
      const canReclaimNow = Boolean(
        vehTarget
        && vehTarget.active !== false
        && !npc.reclaimTriggered
        && npc.chaseTime >= HIJACK_RECLAIM_GRACE_SECONDS
        && npc.chaseTime < HIJACK_CHASE_MAX_TIME
        && (npc.chaseDist ?? 0) < HIJACK_CHASE_MAX_DIST
        && dist <= reclaimRange
        && (vehTarget.occupied === false || vehSpeed < HIJACK_RECLAIM_MAX_SPEED)
      );
      if (canReclaimNow) {
        npc.reclaimTriggered = true;
        npc.behavior = 'reclaiming';
        npc.hijackPose = 'hijacking';
        if (typeof this._hijackReclaimHandler === 'function') {
          const handled = this._hijackReclaimHandler(npc, vehTarget);
          if (handled === false) {
            this.completeVictimReclaim(npc, vehTarget, { wasOccupied: Boolean(vehTarget.occupied) });
          }
        } else {
          this.completeVictimReclaim(npc, vehTarget, { wasOccupied: Boolean(vehTarget.occupied) });
        }
        return 0;
      }

      // 超出追逐距离 >= 68m / 耗时 >= 15.0s / 被甩开 > 55m -> 停下蹲地喘气并说对应载具专属台词
      if (
        (npc.chaseDist ?? 0) >= HIJACK_CHASE_MAX_DIST
        || npc.chaseTime >= HIJACK_CHASE_MAX_TIME
        || dist > HIJACK_CHASE_GIVEUP_GAP
      ) {
        this._enterVictimExhausted(npc);
        return 0;
      }

      const minFollowGap = npc.chaseTime < HIJACK_RECLAIM_GRACE_SECONDS ? Math.max(1.55, reclaimRange * 0.88) : 1.15;
      if (dist > minFollowGap) {
        const chaseSpeed = 5.35;
        const step = Math.min(dist - Math.max(0.85, minFollowGap - 0.2), chaseSpeed * dt);
        const nx = npc.x + (tx / dist) * step;
        const ny = npc.y + (ty / dist) * step;
        if (!this.collision || (!this.collision.containsBuilding(nx, ny) && !this.collision.containsWater?.(nx, ny))) {
          npc.x = nx;
          npc.y = ny;
          npc.chaseDist = (npc.chaseDist ?? 0) + step;
        } else {
          const sideX = -ty / dist, sideY = tx / dist;
          const ax = npc.x + sideX * step * 0.85;
          const ay = npc.y + sideY * step * 0.85;
          if (!this.collision.containsBuilding(ax, ay)) {
            npc.x = ax;
            npc.y = ay;
            npc.chaseDist = (npc.chaseDist ?? 0) + step * 0.85;
          }
        }
        npc.heading += normalizeAngle(Math.atan2(tx, ty) - npc.heading) * Math.min(1, dt * 11);
        return chaseSpeed;
      }
      return 0;
    }

    if (npc.behavior === 'exhausted') {
      npc.exhaustedTimer = Math.max(0, (npc.exhaustedTimer ?? 0) - dt);
      if (npc.exhaustedTimer <= 0) {
        const category = npc.hijackCategory || (npc.isShuttleDriver ? 'shuttle' : npc.vehicleKind === 'car' ? 'car' : npc.isEbike ? 'ebike' : 'bicycle');
        npc.line = pickHijackLine(category, 'giveup', npc.hijackVehicleName, this.rng, this._usedHijackLines);
        npc.bubbleTimer = 3.4;
        npc.behavior = npc.route?.length >= 2 ? 'walk' : 'wait';
        npc.speed = 1.35;
        npc.gaveUp = true;
      }
      return 0;
    }
    return 0;
  }

  _updateCarDrivers(dt, playerPos, candidates, enabled) {
    if (this._indoorMode || !this._outdoorVisible) {
      for (let i = 0; i < this.carDrivers.length; i++) {
        const c = this.carDrivers[i];
        c.character.root.visible = false;
        if (c.carMesh) c.carMesh.setVisible(false);
        if (c.obsId) this.collision?.removeObstacle?.(c.obsId);
      }
      return;
    }

    const shuttles = this._shuttleProvider?.() ?? [];
    const extVehicles = this._vehicleObstacleProvider?.() ?? [];
    for (let i = 0; i < this.carDrivers.length; i++) {
      const npc = this.carDrivers[i];
      if (npc.bubbleTimer > 0) npc.bubbleTimer = Math.max(0, npc.bubbleTimer - dt);
      const dx = playerPos ? playerPos.x - npc.x : 999;
      const dy = playerPos ? playerPos.y - npc.y : 999;
      const distPlayer = Math.hypot(dx, dy);
      const inRange = distPlayer < 115;

      // R6-EX2：凡被抢状态（yanked/reclaiming/chase_hijacker/exhausted/walk/wait）统一走受害者分支，杜绝复活原车壳
      if (npc.hijacked || npc.behavior !== 'drive_car') {
        npc.character.root.visible = inRange;
        if (npc.carMesh) npc.carMesh.setVisible(this._shouldShowNpcCar(npc, inRange));
        if (!inRange) continue;
        this._updateDisplacedDriver(npc, dt, playerPos, true);
        if (enabled && npc.bubbleTimer > 0 && distPlayer < 32) {
          candidates.push({ npc, dist: distPlayer });
        }
        continue;
      }

      if (npc.carMesh) npc.carMesh.setVisible(this._shouldShowNpcCar(npc, inRange));
      npc.character.root.visible = inRange;
      if (!inRange) {
        if (npc.route?.length >= 2 && (this.frameTick % 4) === (i % 4)) {
          this._advanceRoute(npc, dt * 4, true);
        }
        if (npc.obsId) this.collision?.removeObstacle?.(npc.obsId);
        continue;
      }

      if (npc.reclaimDriveGrace > 0) npc.reclaimDriveGrace = Math.max(0, npc.reclaimDriveGrace - dt);
      const fx = Math.sin(npc.heading), fy = Math.cos(npc.heading);
      const rx = Math.cos(npc.heading), ry = -Math.sin(npc.heading);
      let blocked = false;
      if (playerPos && distPlayer < 9.0 && !(npc.reclaimDriveGrace > 0)) {
        const fwd = dx * fx + dy * fy;
        const side = Math.abs(dx * rx + dy * ry);
        if (fwd > 0.3 && fwd < 7.5 && side < 2.2) blocked = true;
      }
      if (!blocked && shuttles.length) {
        for (let b = 0; b < shuttles.length; b++) {
          const bus = shuttles[b];
          const bdx = bus.x - npc.x, bdy = bus.y - npc.y;
          const fwd = bdx * fx + bdy * fy;
          const side = Math.abs(bdx * rx + bdy * ry);
          if (fwd > 0.5 && fwd < 10.0 && side < 2.6) { blocked = true; break; }
        }
      }
      // R6-EX3：巡航汽车跟车安全间距（防止图2灰车追尾插进红车尾部）
      if (!blocked) {
        for (let j = 0; j < this.carDrivers.length; j++) {
          if (j === i) continue;
          const other = this.carDrivers[j];
          if (other.hijacked || other.behavior !== 'drive_car') continue;
          const odx = other.x - npc.x, ody = other.y - npc.y;
          const dist2 = odx * odx + ody * ody;
          if (dist2 > 81) continue;
          const fwd = odx * fx + ody * fy;
          const side = Math.abs(odx * rx + ody * ry);
          if (fwd > 0.15 && fwd < 8.4 && side < 2.25) {
            blocked = true;
            break;
          }
        }
      }
      // R6-EX3：避让玩家驾驶/停放/滑行中的外部车辆
      if (!blocked && extVehicles.length) {
        for (let v = 0; v < extVehicles.length; v++) {
          const ev = extVehicles[v];
          const vdx = ev.x - npc.x, vdy = ev.y - npc.y;
          const fwd = vdx * fx + vdy * fy;
          const side = Math.abs(vdx * rx + vdy * ry);
          if (fwd > 0.2 && fwd < (ev.kind === 'car' ? 8.2 : 6.2) && side < (ev.halfW + 1.25)) {
            blocked = true;
            break;
          }
        }
      }
      // R6-EX3 & #8：巡航汽车经 16m 空间哈希 O(1) 礼让前方步行/骑行 NPC（替代原 25×1000 全表扫描）
      if (!blocked) {
        const nearPeds = this._spatialHash._usedKeys.length > 0
          ? this._spatialHash.query(npc.x, npc.y, 7.0, this._neighborBuf)
          : this.npcs;
        for (let k = 0; k < nearPeds.length; k++) {
          const ped = nearPeds[k];
          if (ped.seated || ped.behavior === 'riding_shuttle') continue;
          const pdx = ped.x - npc.x, pdy = ped.y - npc.y;
          if (pdx * pdx + pdy * pdy > 42) continue;
          const fwd = pdx * fx + pdy * fy;
          const side = Math.abs(pdx * rx + pdy * ry);
          if (fwd > 0.4 && fwd < 6.0 && side < 1.85) {
            blocked = true;
            break;
          }
        }
      }

      if (!blocked && npc.route?.length >= 2) {
        this._advanceRoute(npc, dt, false);
      }
      npc.z = this.elevation?.sample(npc.x, npc.y, npc.z) ?? 0;
      if (npc.carMesh) npc.carMesh.setPose(npc.x, npc.y, npc.z, npc.heading, 0, 1);

      // R6-EX3：使用按车型精确拟合的驾驶位锚点与缩放，确保头顶低于车顶且绝不穿透挡风玻璃
      const fit = npc.driverFit || getCatalogCarDriverFit(npc.catalogSpec);
      npc.driverFit = fit;
      npc.character.root.scale.setScalar(fit.scale);
      npc.character.root.position.set(
        npc.x + fit.seatX * rx + fit.seatY * fx,
        npc.y + fit.seatX * ry + fit.seatY * fy,
        npc.z + fit.seatZ,
      );
      npc.character.root.rotation.z = -npc.heading;
      npc.character.animate(dt, { seated: true, moving: false, onGround: true });
      if (npc.obsId) {
        this.collision?.setObbObstacle?.(npc.obsId, npc.x, npc.y, fit.halfW ?? 0.96, fit.halfL ?? 2.24, npc.heading, true, 'car');
      }
      if (enabled && npc.bubbleTimer > 0 && distPlayer < 32) {
        candidates.push({ npc, dist: distPlayer });
      }
    }
  }

  _updateTempChaseNpcs(dt, playerPos, candidates, enabled) {
    if (!this._tempChaseNpcs.length) return;
    const keep = [];
    for (let i = 0; i < this._tempChaseNpcs.length; i++) {
      const npc = this._tempChaseNpcs[i];
      if (npc.bubbleTimer > 0) npc.bubbleTimer = Math.max(0, npc.bubbleTimer - dt);
      const distPlayer = playerPos ? Math.hypot(playerPos.x - npc.x, playerPos.y - npc.y) : 999;
      if (npc.gaveUp && distPlayer > 55) {
        this.scene?.remove?.(npc.character.root);
        npc.character.dispose();
        continue;
      }
      if (npc.behavior === 'reclaimed_shuttle') {
        npc.reclaimedHoldTimer = Math.max(0, (npc.reclaimedHoldTimer ?? 0) - dt);
        npc.character.root.visible = false;
        if (npc.hijackedBus) {
          npc.x = npc.hijackedBus.x;
          npc.y = npc.hijackedBus.y;
          npc.z = npc.hijackedBus.z ?? 0;
        }
        if (npc.reclaimedHoldTimer <= 0) {
          this.scene?.remove?.(npc.character.root);
          npc.character.dispose();
          continue;
        }
        keep.push(npc);
        if (enabled && npc.bubbleTimer > 0 && distPlayer < 30) {
          candidates.push({ npc, dist: distPlayer });
        }
        continue;
      }
      keep.push(npc);
      const visible = !this._indoorMode && this._outdoorVisible && distPlayer < 95;
      npc.character.root.visible = visible;
      if (!visible) continue;

      this._updateDisplacedDriver(npc, dt, playerPos, false);
      if (enabled && npc.bubbleTimer > 0 && distPlayer < 26) {
        candidates.push({ npc, dist: distPlayer });
      }
    }
    this._tempChaseNpcs = keep;
  }

  findNearestTalkable(px, py, maxDistance = 3.2, pz = null, maxDz = 2.0) {
    const pool = this._indoorMode ? this.indoorNpcs : this.npcs;
    const checkZ = Number.isFinite(pz);
    let best = null;
    let bestDist = maxDistance;
    for (const npc of pool) {
      if (npc.topic === 'luckin') {
        // 隔墙另一侧是肯德基，不能隔着墙点单。
        const dx = px - LUCKIN.x, dy = py - LUCKIN.y;
        const u = dx * Math.cos(LUCKIN.angle) + dy * Math.sin(LUCKIN.angle);
        const v = dy * Math.cos(LUCKIN.angle) - dx * Math.sin(LUCKIN.angle);
        if (v < 0 || v > 5.5 || u < -4.2 || u > 4.2 - 0.092 * v) continue;
      }
      if (!npc.talkative) continue; // ~50% NPC 专注自己的事，不强行搭话！
      // Bugfix：正在骑车或开车的 NPC 靠近时优先走抢车交互，不触发站立聊天抢占按 F
      if (npc.behavior === 'cycle' || npc.behavior === 'drive_car') continue;
      if (checkZ && Math.abs((npc.z ?? 0) - pz) > maxDz) continue;
      const d = Math.hypot(npc.x - px, npc.y - py);
      if (d <= bestDist) {
        bestDist = d;
        best = npc;
      }
    }
    return best ? { npc: best, distance: bestDist } : null;
  }

  /** 按 F 与 NPC 对话：返回富结构对象（支持 12 类人设多轮防重连贯对话链，兼容直接读取 text 或 string）。 */
  interactWith(npc) {
    if (!npc) return null;
    npc.lineOffset += 1;
    npc._interactiveTurn = true;
    npc.line = getNpcDialogue(npc, this._context);
    npc._interactiveTurn = false;
    npc.pauseTimer = 3.5;
    npc.bubbleTimer = 3.2;
    npc.character.triggerWave(1.4);
    return {
      npcId: npc.id,
      name: npc.name,
      role: npc.role,
      personaType: npc.personaType,
      college: npc.college,
      dormTag: npc.dormTag,
      canteenTag: npc.canteenTag,
      roleBadge: npc.roleBadge,
      text: npc.line,
      canContinue: true,
      luckin: npc.topic === 'luckin',
      specialAction: npc.role === 'barista' ? 'order_coffee' : null,
      toString: () => npc.line,
    };
  }

  /** P2-30：将 follow 队员同步到领队编队坐标（校验非建筑、非水面、非下沉坑）。 */
  _syncFollowOffscreen(npc) {
    const ldr = npc.squadLeader;
    const formationYaw = ldr?.knockReact?.origin.heading ?? ldr?.heading;
    if (!ldr) return;
    const off = npc.squadOffset ?? { side: 0.75, back: 0.65 };
    const rx = Math.cos(formationYaw), ry = -Math.sin(formationYaw);
    const bx = -Math.sin(formationYaw), by = -Math.cos(formationYaw);
    const tx = ldr.x + rx * off.side + bx * off.back;
    const ty = ldr.y + ry * off.side + by * off.back;
    const ok = !this.collision
      || (!this.collision.containsBuilding?.(tx, ty)
        && !this.collision.containsWater?.(tx, ty)
        && !(npc.z >= -1.0 && isInSunkenPitWorld(tx, ty)));
    if (ok) {
      npc.x = tx;
      npc.y = ty;
    } else {
      npc.x = ldr.x;
      npc.y = ldr.y;
    }
    npc.heading = formationYaw;
    // 编队位置逐帧同步，地面高度从上次采样点累计移动半米才刷新。
    if (this._indoorMode) return;
    if (npc._followGroundX != null) {
      const dx = npc.x - npc._followGroundX;
      const dy = npc.y - npc._followGroundY;
      if (dx * dx + dy * dy < 0.25) return;
    }
    npc.z = this.elevation?.sample?.(npc.x, npc.y, npc.z) ?? 0;
    npc._followGroundX = npc.x;
    npc._followGroundY = npc.y;
  }

  _stepWalker(npc, stepDt, distPlayer, indoor) {
    let speedNow = 0;
    if (npc.behavior === 'itinerary' && npc.itinerary?.length >= 1) {
      if (npc.pauseTimer > 0) {
        npc.pauseTimer = Math.max(0, npc.pauseTimer - stepDt);
      } else {
        speedNow = this._stepItinerary(npc, stepDt, distPlayer, false, indoor);
      }
    } else if (npc.behavior === 'follow' && npc.squadLeader) {
      // U-12 + P2-30 + P2-31：follow 队员统一走 stepOutdoorNpcMove 防穿墙/防入水，距离拉大则防穿墙同步
      const ldr = npc.squadLeader;
      const formationYaw = ldr?.knockReact?.origin.heading ?? ldr?.heading;
      const off = npc.squadOffset ?? { side: 0.75, back: 0.65 };
      const rx = Math.cos(formationYaw), ry = -Math.sin(formationYaw);
      const bx = -Math.sin(formationYaw), by = -Math.cos(formationYaw);
      const tx = ldr.x + rx * off.side + bx * off.back;
      const ty = ldr.y + ry * off.side + by * off.back;
      const fd = Math.hypot(tx - npc.x, ty - npc.y);
      if (fd > 18) {
        this._syncFollowOffscreen(npc);
        speedNow = 0;
      } else if (fd > 0.16) {
        const fMove = stepOutdoorNpcMove(npc, tx, ty, Math.max(1.2, ldr.speed * 1.15), stepDt, {
          collision: this.collision,
          pedestrians: this._indoorMode ? null : this._spatialHash, rng: this.rng,
          isInSunkenPit: isInSunkenPitWorld,
          allowGrass: false,
          turnRate: 8,
        });
        speedNow = fMove.speed;
      } else {
        npc.heading += normalizeAngle(formationYaw - npc.heading) * Math.min(1, stepDt * 6);
      }
    } else if ((npc.behavior === 'walk' || npc.behavior === 'cycle') && (npc.graphEdge || npc.route?.length >= 2)) {
      if (npc.reclaimDriveGrace > 0) npc.reclaimDriveGrace = Math.max(0, npc.reclaimDriveGrace - stepDt);
      if (npc.pauseTimer > 0) {
        npc.pauseTimer = Math.max(0, npc.pauseTimer - stepDt);
      } else if (distPlayer < (npc.behavior === 'cycle' ? 3.2 : 2.1) && !(npc.reclaimDriveGrace > 0)) {
        speedNow = 0;
      } else {
        speedNow = this._advanceRoute(npc, stepDt, false, indoor);
      }
    }
    return speedNow;
  }

  _poseWalker(npc, stepDt, speedNow, dx, dy, look, indoor) {
    if (!indoor && npc.behavior !== 'yanked' && npc.behavior !== 'reclaiming') {
      npc.z = this.elevation?.sample(npc.x, npc.y, npc.z) ?? 0;
      if (npc.behavior === 'follow') npc._followGroundX = null;
    }
    npc.character.root.position.set(npc.x, npc.y, npc.z);
    npc.character.root.rotation.z = -npc.heading;

    if (npc.bikeMesh && npc.behavior === 'cycle' && !npc.hijacked) {
      npc.crankAngle = (npc.crankAngle ?? 0) + (npc.isEbike ? 0 : speedNow * 2.2 * stepDt);
      npc.bikeMesh.setPose(npc.x, npc.y, npc.z, npc.heading, 0, 1);
    }

    if (look) {
      const rel = normalizeAngle(Math.atan2(dx, dy) - npc.heading);
      npc.character.setLookYaw(rel);
    } else {
      npc.character.setLookYaw(0);
    }

    if (npc.behavior !== 'yanked' && npc.behavior !== 'reclaiming') {
      const activePose = npc.behavior === 'exhausted'
        ? 'exhausted'
        : ((npc.behavior === 'itinerary' && npc.itineraryPhase === 'act' && speedNow <= 0.14) ? npc.itineraryAction : null);
      npc.character.animate(stepDt, {
        speed: speedNow,
        moving: speedNow > 0.14 && !npc.seated,
        running: (npc.role === 'athlete' && speedNow > 2.4) || npc.behavior === 'chase_hijacker' || npc.behavior === 'boarding_shuttle',
        onGround: true,
        seated: npc.seated,
        riding: npc.behavior === 'cycle' && !npc.hijacked,
        crankAngle: npc.crankAngle ?? 0,
        walkRefSpeed: npc.role === 'athlete' ? 2.8 : 1.45,
        activityPose: activePose,
      });
    }
  }

  // 入口外的行人继续走室外路线，不进入室内碰撞、气泡或人数统计。
  _updateEntryWalkers(dt, player, camera) {
    this._entryTime += dt;
    const checkView = this._entryTime > 12 && camera?.projectionMatrix && camera.matrixWorldInverse;
    if (checkView) this._entryFrustum.setFromProjectionMatrix(this._entryMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (let i = this._keptOutdoor.length - 1; i >= 0; i--) {
      const npc = this._keptOutdoor[i];
      const dx = player.x - npc.x, dy = player.y - npc.y, dist = Math.hypot(dx, dy);
      this._entryBody.center.set(npc.x, npc.y, npc.z + 0.85);
      if (dist > 25 || (checkView && !this._entryFrustum.intersectsSphere(this._entryBody))) {
        npc.character.root.visible = false;
        this._keptOutdoor.splice(i, 1);
        continue;
      }
      const speed = this._stepWalker(npc, dt, dist, false);
      this._poseWalker(npc, dt, speed, dx, dy, dist < 3.6, false);
    }
  }

  update(dt, playerPos, camera, viewportW = 1280, viewportH = 720, enabled = true) {
    if (playerPos && this._keptOutdoor.length) this._updateEntryWalkers(dt, playerPos, camera);
    this._activeBubbles.length = 0;
    this.frameTick++;
    if (playerPos) this._lastPlayerPos = playerPos;
    // 室内每 4 帧同步最新开关教室门阻挡至 2m 寻路网格
    if (this._indoorMode && this._indoorNavGrid && this._dormClassroom && (this.frameTick % 4) === 0) {
      this._indoorNavGrid.setDoorBlockers(this._dormClassroom.getClosedDoorBlockers?.() ?? []);
    }

    const candidates = [];
    let visCount = 0;
    let lodNear = 0, lodMid = 0, lodFar = 0, lodCulled = 0;
    let farProxyCount = 0;
    const pool = this._indoorMode ? this.indoorNpcs : this.npcs;
    const { t0: lodT0, t1: lodT1, t2: lodT2 } = this._lodDistances;

    // #8 & Round 9 (#3)：每帧单次重建 16m 空间哈希，自动排除正在上车/乘坐小白的同学，彻底杜绝车内乘客弹飞小白车！
    this._spatialHash.clear();
    for (let i = 0; i < pool.length; i++) {
      if (!this._shouldSkipDynamicObstacle(pool[i])) this._spatialHash.insert(pool[i]);
    }

    const extVehiclesForPed = !this._indoorMode ? (this._vehicleObstacleProvider?.() ?? []) : [];
    for (let i = 0; i < pool.length; i++) {
      const npc = pool[i];
      if (npc.bumpCooldown > 0) npc.bumpCooldown = Math.max(0, npc.bumpCooldown - dt);
      if (npc.bubbleTimer > 0) npc.bubbleTimer = Math.max(0, npc.bubbleTimer - dt);
      if (npc.shuttleCooldown > 0) npc.shuttleCooldown = Math.max(0, npc.shuttleCooldown - dt);

      const dx = playerPos ? playerPos.x - npc.x : 999;
      const dy = playerPos ? playerPos.y - npc.y : 999;
      const distPlayer = Math.hypot(dx, dy);

      if (npc.knockReact) {
        npc.character.root.visible = this._outdoorVisible && distPlayer < lodT2;
        this._stepKnock(npc, dt, playerPos);
        if (enabled && camera && npc.bubbleTimer > 0 && distPlayer < 28) candidates.push({ npc, dist: distPlayer });
        continue;
      }
      if (npc.waitForMember > 0) {
        npc.waitForMember = Math.max(0, npc.waitForMember - dt);
        npc.character.root.visible = this._outdoorVisible && distPlayer < lodT2;
        if (npc.character.root.visible) npc.character.animate(dt, { speed: 0, moving: false, onGround: true });
        continue;
      }
      // Round 7/8 Bugfix (#8) 画质联动四级 LOD：
      // normal: 0–38m 全精模 | 38–85m 每 3 帧 | 85–145m 单 DrawCall 远景 InstancedMesh 代理（每 8 帧） | >145m 隐藏每 12 帧
      const visibleRange = this._indoorMode ? 55 : lodT2;
      const inRange = distPlayer < visibleRange;
      const lodTier = this._indoorMode
        ? (inRange ? 0 : 3)
        : (distPlayer <= lodT0 ? 0 : distPlayer <= lodT1 ? 1 : distPlayer < lodT2 ? 2 : 3);

      // #7：40m 内动态骑行 NPC 实时维护真实 OBB（0.36×0.92），超 45m 或非骑行立即移除防幽灵空气墙
      if (!this._indoorMode && this._outdoorVisible && npc.behavior === 'cycle' && !npc.hijacked && distPlayer <= 40) {
        if (!npc.cyclistObsId) npc.cyclistObsId = `cyclist-${npc.id}`;
        this.collision?.setObbObstacle?.(npc.cyclistObsId, npc.x, npc.y, 0.36, 0.92, npc.heading, true, 'cyclist');
      } else if (npc.cyclistObsId && (this._indoorMode || !this._outdoorVisible || npc.behavior !== 'cycle' || npc.hijacked || distPlayer > 45)) {
        this.collision?.removeObstacle?.(npc.cyclistObsId);
        npc.cyclistObsId = null;
      }

      // R6-EX5：正在乘坐小白车的 NPC 位置由 ShuttleManager 同步至车厢后排座位，此处仅保气泡投影
      if (npc.behavior === 'riding_shuttle') {
        npc.character.root.visible = !this._indoorMode && this._outdoorVisible && inRange;
        if (npc.bikeMesh) npc.bikeMesh.setVisible(false);
        if (enabled && npc.bubbleTimer > 0 && distPlayer < 26 && camera) {
          candidates.push({ npc, dist: distPlayer });
        }
        continue;
      }

      // Tier 2 远景代理交由 _farProxyMesh 单批绘制，直接隐藏独立 character.root 与 bikeMesh 降 Draw Call！
      const showFullMesh = (this._indoorMode || this._outdoorVisible) && (lodTier <= 1);
      const justVisible = showFullMesh && !npc.character.root.visible;
      npc.character.root.visible = showFullMesh;
      if (npc.bikeMesh) npc.bikeMesh.setVisible(this._shouldShowNpcBike(npc, lodTier <= 1));

      if (lodTier === 3) {
        lodCulled++;
        if (npc.behavior === 'follow' && npc.squadLeader) {
          this._syncFollowOffscreen(npc);
        } else if ((npc.behavior === 'walk' || npc.behavior === 'cycle') && (npc.graphEdge || npc.route?.length >= 2)) {
          if ((this.frameTick % 12) === (i % 12)) this._advanceRoute(npc, dt * 12, true);
        } else if (npc.behavior === 'itinerary' && npc.itinerary?.length >= 1) {
          if ((this.frameTick % 12) === (i % 12)) this._stepItinerary(npc, dt * 12, distPlayer, true);
        }
        npc.nearPlayer = false;
        continue;
      }

      visCount++;
      npc.character.setDetailLevel?.(lodTier);

      if (lodTier === 2) {
        lodFar++;
        if (npc.behavior === 'follow' && npc.squadLeader) {
          this._syncFollowOffscreen(npc);
        } else if ((this.frameTick % 8) === (i % 8)) {
          if ((npc.behavior === 'walk' || npc.behavior === 'cycle') && (npc.graphEdge || npc.route?.length >= 2)) {
            this._advanceRoute(npc, dt * 8, true);
          } else if (npc.behavior === 'itinerary' && npc.itinerary?.length >= 1) {
            this._stepItinerary(npc, dt * 8, distPlayer, true);
          }
          if (!this._indoorMode && npc.behavior !== 'yanked' && npc.behavior !== 'reclaiming') {
            npc.z = this.elevation?.sample(npc.x, npc.y, npc.z) ?? 0;
          }
        }
        if (this._farProxyMesh && this._outdoorVisible && !this._indoorMode && farProxyCount < 1050) {
          this._proxyEuler.set(0, 0, -npc.heading);
          this._proxyQuat.setFromEuler(this._proxyEuler);
          this._proxyPos.set(npc.x, npc.y, npc.z);
          this._proxyMat4.compose(this._proxyPos, this._proxyQuat, this._proxyScale);
          this._farProxyMesh.setMatrixAt(farProxyCount, this._proxyMat4);
          this._proxyColor.setHex(npc.topColorHex ?? 0x3b6ea5);
          this._farProxyMesh.setColorAt(farProxyCount, this._proxyColor);
          farProxyCount++;
        }
        npc.nearPlayer = false;
        continue;
      }

      if (lodTier === 1) lodMid++;
      else lodNear++;

      // 45–110m 中景（非抢车/上车特殊态）：每 3 帧更新逻辑与骨骼动画，降 CPU 开销
      const isSpecialState = npc.behavior === 'yanked' || npc.behavior === 'reclaiming' || npc.behavior === 'chase_hijacker' || npc.behavior === 'exhausted' || npc.behavior === 'boarding_shuttle';
      const stagger = lodTier === 1 && !isSpecialState && !justVisible;
      if (stagger && this.frameTick % 3 !== i % 3) continue;
      const stepDt = stagger ? dt * 3 : dt;

      const dzPlayer = Math.abs((npc.z ?? 0) - (playerPos?.z ?? 0));
      const closeFaceRange = distPlayer < 3.6 && dzPlayer < 2.2;
      const near = enabled && (npc.talkative || closeFaceRange) && distPlayer < (npc.bubbleTimer > 0 ? 7.5 : 5.8);
      npc.nearPlayer = near;

      let speedNow = 0;
      // 0) 小白通勤车 & 汽车自动避让优先级最高（R6-EX3 + P2-31：侧移同步避水与下沉天井）
      if (npc.yieldState && npc.yieldState.timer > 0) {
        const ys = npc.yieldState;
        ys.timer = Math.max(0, ys.timer - stepDt);
        const relX = npc.x - ys.busX;
        const relY = npc.y - ys.busY;
        const curLat = Math.abs(relX * ys.busRx + relY * ys.busRy);
        if (curLat >= 3.45) {
          npc.yieldState = null;
        } else {
          const step = ys.speed * stepDt;
          const nx = npc.x + ys.dirX * step;
          const ny = npc.y + ys.dirY * step;
          if (
            !this.collision?.containsBuilding?.(nx, ny)
            && !this.collision?.containsWater?.(nx, ny)
            && !(npc.z >= -1.0 && isInSunkenPitWorld(nx, ny))
          ) {
            npc.x = nx;
            npc.y = ny;
            npc.heading += normalizeAngle(Math.atan2(ys.dirX, ys.dirY) - npc.heading) * Math.min(1, stepDt * 11);
            speedNow = ys.speed;
          } else {
            npc.yieldState = null;
          }
          if (ys.timer <= 0) npc.yieldState = null;
        }
      } else if (!this._indoorMode && (npc.behavior === 'walk' || npc.behavior === 'cycle')) {
        let nearVeh = null;
        const hfx = Math.sin(npc.heading), hfy = Math.cos(npc.heading);
        if (this._shuttleProvider) {
          const buses = this._shuttleProvider() ?? [];
          for (let bi = 0; bi < buses.length; bi++) {
            const b = buses[bi];
            if (!b || b.visible === false || (b.mesh && !b.mesh.visible)) continue;
            const bx = b.x - npc.x, by = b.y - npc.y;
            const distB = Math.hypot(bx, by);
            if (distB < 5.6) {
              const aheadDot = (bx * hfx + by * hfy) / Math.max(0.1, distB);
              if (aheadDot > 0.35 && distB < 4.8) { nearVeh = b; break; }
            }
          }
        }
        if (!nearVeh) {
          for (let ci = 0; ci < this.carDrivers.length; ci++) {
            const c = this.carDrivers[ci];
            if (c.hijacked || c.behavior !== 'drive_car') continue;
            const cx = c.x - npc.x, cy = c.y - npc.y;
            const distC = Math.hypot(cx, cy);
            if (distC < 4.2) {
              const aheadDot = (cx * hfx + cy * hfy) / Math.max(0.1, distC);
              if (aheadDot > 0.25 || distC < 2.2) { nearVeh = c; break; }
            }
          }
        }
        if (!nearVeh && extVehiclesForPed.length) {
          for (let vi = 0; vi < extVehiclesForPed.length; vi++) {
            const ev = extVehiclesForPed[vi];
            if (ev.kind !== 'car') continue;
            const vx = ev.x - npc.x, vy = ev.y - npc.y;
            const distV = Math.hypot(vx, vy);
            if (distV < 4.0) {
              const aheadDot = (vx * hfx + vy * hfy) / Math.max(0.1, distV);
              if (aheadDot > 0.25 || distV < 2.2) { nearVeh = ev; break; }
            }
          }
        }
        if (nearVeh) {
          this.triggerYieldFromShuttle(npc, nearVeh, false);
          speedNow = 0;
        }
      }

      if (npc.behavior === 'boarding_shuttle') {
        const bus = npc.boardingBus;
        npc.boardingTimer = (npc.boardingTimer ?? 0) + stepDt;
        if (!bus || npc.boardingTimer > 9.0 || Math.hypot(bus.x - npc.x, bus.y - npc.y) > 28) {
          npc.boardingBus = null;
          npc.behavior = npc.route?.length >= 2 ? 'walk' : 'wait';
        } else {
          const rx = Math.cos(bus.heading), ry = -Math.sin(bus.heading);
          const doorX = bus.x + rx * 1.45;
          const doorY = bus.y + ry * 1.45;
          const bx = doorX - npc.x, by = doorY - npc.y;
          const bd = Math.hypot(bx, by);
          if (bd <= 1.35) {
            speedNow = 0;
            if (typeof bus._acceptBoardingNpc === 'function') {
              const ok = bus._acceptBoardingNpc(npc);
              if (!ok) {
                npc.boardingBus = null;
                npc.behavior = npc.route?.length >= 2 ? 'walk' : 'wait';
              }
            }
          } else {
            const bMove = stepOutdoorNpcMove(npc, doorX, doorY, 3.6, stepDt, {
              collision: this.collision,
              isInSunkenPit: isInSunkenPitWorld,
              allowGrass: true,
              turnRate: 10,
            });
            speedNow = bMove.speed;
          }
        }
      } else if (npc.behavior === 'yanked' || npc.behavior === 'reclaiming' || npc.behavior === 'chase_hijacker' || npc.behavior === 'exhausted') {
        speedNow = this._stepHijackVictim(npc, stepDt, playerPos);
      } else if (npc.yieldState) {
        // 避让期间保持上述主动侧移结果
      } else {
        speedNow = this._stepWalker(npc, stepDt, distPlayer, this._indoorMode);
      }

      // Round 7/8 Bugfix (#5 / #10)：近景（Tier 0）与全部室内非入座 NPC 经 16m 空间哈希施加受墙体/关门安全钳制的互斥分离，彻底消除队列重影互穿！
      if (lodTier === 0 && !npc.seated && npc.behavior !== 'cycle' && npc.behavior !== 'yanked' && npc.behavior !== 'reclaiming' && npc.behavior !== 'riding_shuttle') {
        const minSep = this._indoorMode ? 0.72 : 0.78;
        const peers = this._spatialHash.query(npc.x, npc.y, minSep + 0.15, this._neighborBuf);
        let pushX = 0, pushY = 0;
        for (let pi = 0; pi < peers.length; pi++) {
          const other = peers[pi];
          if (other === npc || other.seated || other.behavior === 'riding_shuttle') continue;
          if (Math.abs((other.z ?? 0) - (npc.z ?? 0)) > 1.2) continue;
          const sdx = npc.x - other.x;
          const sdy = npc.y - other.y;
          const sd = Math.hypot(sdx, sdy);
          if (sd < minSep) {
            const nx = sd > 1e-4 ? sdx / sd : Math.cos((npc.seed ?? 1) + pi);
            const ny = sd > 1e-4 ? sdy / sd : Math.sin((npc.seed ?? 1) + pi);
            const mag = (minSep - sd) * 0.42;
            pushX += nx * mag;
            pushY += ny * mag;
          }
        }
        const pLen = Math.hypot(pushX, pushY);
        if (pLen > 0.008) {
          const cap = Math.min(pLen, stepDt * 2.2 + 0.08);
          const cx = npc.x + (pushX / pLen) * cap;
          const cy = npc.y + (pushY / pLen) * cap;
          if (this._indoorMode) {
            if (
              !this._indoorNavGrid?.segmentHitsClosedDoor?.(npc.x, npc.y, cx, cy, 0.34)
              && (!this._indoorNavGrid?.polygon || this._indoorNavGrid.isCellWalkable(...this._indoorNavGrid.worldToCell(cx, cy)))
            ) {
              npc.x = cx;
              npc.y = cy;
            }
          } else if (!isOutdoorPointForbidden(cx, cy, npc.z, this.collision, { isInSunkenPit: isInSunkenPitWorld, allowGrass: npc.role === 'athlete' })) {
            npc.x = cx;
            npc.y = cy;
          }
        }
      }

      // Round 7 (U-13)：近距（<3.6m）或对话中的静止非骑行 NPC 平滑转动身体朝向玩家（绝不反转 lookYaw 符号）
      const canTurnBodyToPlayer = speedNow <= 0.14
        && !npc.seated
        && npc.behavior !== 'cycle'
        && npc.behavior !== 'drive_car'
        && npc.behavior !== 'yanked'
        && npc.behavior !== 'reclaiming'
        && npc.behavior !== 'exhausted'
        && npc.behavior !== 'riding_shuttle';
      if (canTurnBodyToPlayer && (closeFaceRange || npc._talkingToPlayer)) {
        const toPlayerAngle = Math.atan2(dx, dy);
        npc.heading = normalizeAngle(npc.heading + normalizeAngle(toPlayerAngle - npc.heading) * (1 - Math.exp(-4.5 * stepDt)));
      }

      this._poseWalker(npc, stepDt, speedNow, dx, dy, near || closeFaceRange, this._indoorMode);

      if ((near || (enabled && npc.bubbleTimer > 0 && (npc.behavior === 'chase_hijacker' || npc.behavior === 'exhausted' || npc.behavior === 'yanked' || npc.behavior === 'reclaiming' || npc.behavior === 'boarding_shuttle' || npc.behavior === 'cycle') && distPlayer < 28)) && camera) {
        candidates.push({ npc, dist: distPlayer });
      }
    }
    if (this._farProxyMesh) {
      this._farProxyMesh.visible = this._outdoorVisible && !this._indoorMode && farProxyCount > 0;
      this._farProxyMesh.count = farProxyCount;
      if (farProxyCount > 0) {
        this._farProxyMesh.instanceMatrix.needsUpdate = true;
        if (this._farProxyMesh.instanceColor) this._farProxyMesh.instanceColor.needsUpdate = true;
      }
    }
    this._updateCarDrivers(dt, playerPos, candidates, enabled);
    this._updateTempChaseNpcs(dt, playerPos, candidates, enabled);
    this.visibleCount = visCount;
    this.lodStats = { near: lodNear, mid: lodMid, far: lodFar, culled: lodCulled };

    // 投影最多 2 个最近 NPC 的对话气泡到屏幕空间
    if (candidates.length && camera) {
      candidates.sort((a, b) => Number(!!b.npc.knockReact) - Number(!!a.npc.knockReact) || (b.npc.bubbleTimer > 0 ? 1 : 0) - (a.npc.bubbleTimer > 0 ? 1 : 0) || a.dist - b.dist);
      for (const item of candidates) {
        if (this._activeBubbles.length === 2) break;
        const { npc, dist } = item;
        this._projVec.set(npc.x, npc.y, npc.z + 1.98).project(camera);
        if (this._projVec.z < -1 || this._projVec.z > 1) continue;
        const sx = (this._projVec.x * 0.5 + 0.5) * viewportW;
        const sy = (-this._projVec.y * 0.5 + 0.5) * viewportH;
        if (sx < 60 || sx > viewportW - 60 || sy < 56 || sy > viewportH - 80) continue;
        if (sx < 365 && sy < 210) continue;
        this._activeBubbles.push({
          id: npc.id,
          text: npc.line,
          x: sx,
          y: sy,
          dist,
        });
      }
      if (this._activeBubbles.length === 2) {
        const b0 = this._activeBubbles[0];
        const b1 = this._activeBubbles[1];
        if (Math.abs(b1.x - b0.x) < 236 && Math.abs(b1.y - b0.y) < 58) {
          const dir = b1.x >= b0.x ? 1 : -1;
          b1.x = Math.max(124, Math.min(viewportW - 124, b1.x + dir * 28));
          b1.y = Math.max(58, Math.min(b1.y, b0.y - 58));
        }
      }
    }
    return this._activeBubbles;
  }

  _advanceRoute(npc, dt, fastOffscreen, indoor = this._indoorMode) {
    // 若有跨区门线 Portal 引导目标（U-12 + U-17），优先走向门外 Portal 点
    if (!indoor && npc._portalGoal) {
      npc._portalGoal.timer -= dt;
      const dPortal = Math.hypot(npc._portalGoal.x - npc.x, npc._portalGoal.y - npc.y);
      if (dPortal < 1.5 || npc._portalGoal.timer <= 0) {
        npc._portalGoal = null;
      } else {
        const pRes = stepOutdoorNpcMove(npc, npc._portalGoal.x, npc._portalGoal.y, npc.speed, dt, {
          collision: this.collision,
          pedestrians: this._indoorMode ? null : this._spatialHash, rng: this.rng,
          isInSunkenPit: isInSunkenPitWorld,
          allowGrass: npc.role === 'athlete',
          fastOffscreen,
        });
        if (pRes.reroute) npc._portalGoal = null;
        return pRes.speed;
      }
    }

    // Round 7/8 Bugfix (#10)：室外绑定真实路网图 CampusWalkGraph 的步行者沿路口平滑选边，严禁无故原地 180° 往复徘徊
    if (!indoor && npc.graphEdge && npc.graphToNode >= 0) {
      const targetNode = this.walkGraph.nodes[npc.graphToNode];
      if (targetNode) {
        const perpX = -npc.graphDirY;
        const perpY = npc.graphDirX;
        const gx = targetNode.x + perpX * (npc.graphLatOff ?? 0);
        const gy = targetNode.y + perpY * (npc.graphLatOff ?? 0);
        const distNode = Math.hypot(gx - npc.x, gy - npc.y);
        if (distNode < 1.35) {
          const picked = this.walkGraph.nextEdgeFrom(npc.graphToNode, npc.graphEdge.id, npc.graphDirX, npc.graphDirY, this.rng);
          if (picked) {
            npc.graphEdge = picked.edge;
            npc.graphToNode = picked.toNode;
            const sign = picked.edge.a === picked.fromNode ? 1 : -1;
            npc.graphDirX = picked.edge.dx * sign;
            npc.graphDirY = picked.edge.dy * sign;
            const sidewalkOffset = -0.25 - (npc.seed % 3) * 0.18;
            npc.graphLatOff = this.walkGraph.walkOffset(picked.edge, picked.toNode, sidewalkOffset);
            if (!fastOffscreen && this.rng() < 0.14) npc.pauseTimer = 0.7 + this.rng() * 1.4;
          }
          return 0;
        }
        const gRes = stepOutdoorNpcMove(npc, gx, gy, npc.speed, dt, {
          collision: this.collision,
          pedestrians: this._indoorMode ? null : this._spatialHash, rng: this.rng,
          isInSunkenPit: isInSunkenPitWorld,
          allowGrass: npc.role === 'athlete',
          fastOffscreen,
          turnRate: 7,
        });
        if (gRes.reroute) {
          const altNode = npc.graphEdge.a === npc.graphToNode ? npc.graphEdge.b : npc.graphEdge.a;
          npc.graphToNode = altNode;
          npc.graphDirX = -npc.graphDirX;
          npc.graphDirY = -npc.graphDirY;
          npc.graphLatOff = -npc.graphLatOff;
        }
        return gRes.speed;
      }
    }

    const target = npc.route[npc.routeIndex];
    const tx = target[0] - npc.x;
    const ty = target[1] - npc.y;
    const dist = Math.hypot(tx, ty);
    if (dist < 1.3) {
      let nextIdx = npc.routeIndex + npc.routeDir;
      if (nextIdx >= npc.route.length || nextIdx < 0) {
        if (npc.trackRunner) {
          nextIdx = (nextIdx + npc.route.length) % npc.route.length;
        } else {
          npc.routeDir *= -1;
          nextIdx = Math.max(0, Math.min(npc.route.length - 1, npc.routeIndex + npc.routeDir));
          if (!fastOffscreen) npc.pauseTimer = 0.5 + this.rng() * 1.1;
        }
      }
      npc.routeIndex = nextIdx;
      return 0;
    }

    // P1-15：室内模式豁免室外 containsBuilding，改走室内防穿墙步进，彻底解冻教学楼/宿舍/1951 走廊步行 NPC
    if (indoor) {
      const inRes = stepIndoorNpcMove(npc, target[0], target[1], npc.speed, dt, {
        navGrid: this._indoorNavGrid,
        collision: this.collision,
        floorZ: this._indoorFloorZ,
        fastOffscreen,
      });
      if (inRes.blocked) {
        npc.routeDir *= -1;
        npc.routeIndex = Math.max(0, Math.min(npc.route.length - 1, npc.routeIndex + npc.routeDir));
        return 0;
      }
      return inRes.speed;
    }

    // U-12 + P2-31：室外步行/骑行统一经 stepOutdoorNpcMove（避水 + 沿墙滑步 + 受阻 >1.5s 绕行/折返）
    const outRes = stepOutdoorNpcMove(npc, target[0], target[1], npc.speed, dt, {
      collision: this.collision,
      pedestrians: this._indoorMode ? null : this._spatialHash, rng: this.rng,
      isInSunkenPit: isInSunkenPitWorld,
      allowGrass: npc.role === 'athlete' || npc.reclaimDriveGrace > 0,
      fastOffscreen,
      turnRate: 7,
    });
    if (outRes.reroute) {
      npc.routeDir *= -1;
      npc.routeIndex = Math.max(0, Math.min(npc.route.length - 1, npc.routeIndex + npc.routeDir));
    }
    return outRes.speed;
  }

  getActiveBubbles() {
    return this._activeBubbles;
  }

  dispose() {
    this.clearIndoorScene();
    for (const npc of this.npcs) {
      this.scene?.remove?.(npc.character.root);
      if (npc.cyclistObsId) {
        this.collision?.removeObstacle?.(npc.cyclistObsId);
        npc.cyclistObsId = null;
      }
      if (npc.bikeMesh?.mesh) {
        this.scene?.remove?.(npc.bikeMesh.mesh);
        if (npc.bikeMesh.isCatalog) npc.bikeMesh.dispose?.();
        else npc.bikeMesh.mesh.dispose?.();
      }
      npc.character.dispose();
    }
    if (this._farProxyMesh) {
      this.scene?.remove?.(this._farProxyMesh);
      this._farProxyMesh.dispose?.();
      this._farProxyMesh = null;
    }
    if (this._farProxyMat) {
      this._farProxyMat.dispose?.();
      this._farProxyMat = null;
    }
    for (const npc of this.carDrivers) {
      this.scene?.remove?.(npc.character.root);
      if (npc.carMesh) npc.carMesh.dispose?.();
      if (npc.obsId) this.collision?.removeObstacle?.(npc.obsId);
      npc.character.dispose();
    }
    for (const npc of this._tempChaseNpcs) {
      this.scene?.remove?.(npc.character.root);
      npc.character.dispose();
    }
    this.npcs = [];
    this.cyclists = [];
    this.carDrivers = [];
    this._tempChaseNpcs = [];
  }
}
