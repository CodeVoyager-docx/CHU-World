/**
 * CHU-World v4 多元活态校园人群与动态骑行车流系统（~220+ 活跃 NPC + 室内专属人群）。
 * - 室外步行中国学生 / 老师教授（戴眼镜持教案）/ 外国留学生（多肤色中英双语）
 * - 校园情侣（10 对并肩漫步） / 三五成群干饭小队（12 队 compact 队形 + 接龙气泡）
 * - 操场运动健将（慢跑/热身） / 小白 8 站候车师生
 * - 36 名骑共享单车 & 电动单车的动态骑行学生（复用原版高精度模板）
 * - 严格避开草丛花坛（collision.isInGrass），彻底修复 21A 同学站进草丛
 * - <= 60m 每帧实时骨骼动画（传 walkRefSpeed: 1.45 彻底告别飘着走）
 * - 室内专属人群（图书馆/食堂/教学楼/明远创客咖啡）
 * - 支持玩家-NPC 柔性分离碰撞与多轮对话卡片互动
 */
import * as THREE from 'three';
import { SHUTTLE_STOPS } from '../world/constants.js';
import { roomPoint } from '../world/campusIndex.js';
import { createStylizedCharacter } from './stylizedCharacter.js';
import { getBumpLine, getNpcDialogue, getNpcProfile, getSquadChain } from './npcDialogues.js';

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

function classifyDialogueTopic(x, y) {
  if (Math.hypot(x + 121.5, y + 71.8) < 16) return 'cafe';
  if (Math.hypot(x + 145, y + 95) < 42) return 'lake';
  if (Math.hypot(x + 3, y - 40) < 68) return 'library';
  if (x > -280 && x < -120 && y > 130 && y < 260) return 'bridge';
  if (x < -1080 && y > 40 && y < 170) return 'dorm21';
  if (x > 370 && x < 480 && y > 260 && y < 400) return 'commercial';
  if (x < -940 && y < -40 && y > -210) return 'sports';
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

/** 21A/21B 露天天井与主阶梯洞禁行判别（防止上层 NPC 悬空站在生活荟上方）。 */
function isInSunkenPitWorld(px, py) {
  const lx = px + 1167;
  const ly = py - 106;
  const c = Math.cos(0.029), s = Math.sin(0.029);
  const u = c * lx - s * ly;
  const v = s * lx + c * ly;
  const inMainPit = u >= -43.0 && u <= -29.5 && v >= -10.0 && v <= 16.5;
  const inStairWell = u >= -31.5 && u <= -15.5 && v >= 7.0 && v <= 16.5;
  return inMainPit || inStairWell;
}

const SC_COS = Math.cos(0.029);
const SC_SIN = Math.sin(0.029);
function sunkenUvToWorld(u, v) {
  return [-1167 + SC_COS * u + SC_SIN * v, 106 - SC_SIN * u + SC_COS * v];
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

export class NpcManager {
  constructor(scene, data, collision, elevation, options = {}) {
    this.scene = scene;
    this.data = data;
    this.collision = collision;
    this.elevation = elevation;
    this.renderer = options.renderer ?? null;
    this.rng = mulberry32(20261223);
    this.npcs = [];
    this.cyclists = [];
    this.indoorNpcs = [];
    this._projVec = new THREE.Vector3();
    this._activeBubbles = [];
    this.frameTick = 0;
    this.visibleCount = 0;
    this._outdoorVisible = true;
    this._indoorMode = false;
    this._shuttleProvider = null;
    this._context = { timeOfDay: 'day', weather: 'clear', clockMinutes: 540 };
    this._currentIndoorArgs = null;
    this._customCount = Number.isFinite(options.count) ? options.count : null;
    this._spawnAll();
  }

  setContext({ timeOfDay, weather, clockMinutes } = {}) {
    if (timeOfDay) this._context.timeOfDay = timeOfDay;
    if (weather) this._context.weather = weather;
    if (Number.isFinite(clockMinutes)) {
      const prevClass = isClassTimeMinutes(this._context.clockMinutes);
      this._context.clockMinutes = clockMinutes;
      const nextClass = isClassTimeMinutes(clockMinutes);
      // 在教学楼室内跨过 08:30 / 20:35 时实时切换教室上课师生！
      if (this._indoorMode && prevClass !== nextClass && this._currentIndoorArgs && /^(W[MXH]|WT)/.test(this._currentIndoorArgs.siteId)) {
        const a = this._currentIndoorArgs;
        this.setIndoorScene(a.siteId, a.floor, a.site, a.rooms);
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
    if (Number.isFinite(step.heading)) npc.heading = step.heading;
    const defaults = defaultPropsForAction(action, step.deskProp ?? npc.deskProp ?? null);
    npc.seated = step.seated !== undefined ? Boolean(step.seated) : Boolean(defaults.seated && step.allowSeat !== false);
    const handProp = step.handProp !== undefined ? step.handProp : defaults.handProp;
    const deskProp = step.deskProp !== undefined ? step.deskProp : (npc.seated ? defaults.deskProp : null);
    npc.character?.setActivityProps?.({
      handProp: handProp ?? null,
      deskProp: deskProp ?? null,
      hasHeadphones: step.hasHeadphones !== undefined ? Boolean(step.hasHeadphones) : undefined,
    });
    if (step.label || ACTION_LABELS[action]) npc.activity = step.label || ACTION_LABELS[action];
    if (step.line) {
      npc.line = step.line;
    } else if (ACTION_BUBBLE_LINES[action] && this.rng() < 0.65) {
      const list = ACTION_BUBBLE_LINES[action];
      npc.line = list[Math.floor(this.rng() * list.length)];
    }
  }

  _stepItinerary(npc, dt, distPlayer, fastOffscreen = false) {
    const steps = npc.itinerary;
    if (!steps?.length) return 0;
    const cur = steps[npc.itineraryIdx % steps.length];
    if (npc.itineraryPhase === 'act') {
      npc.itineraryTimer -= dt;
      if (Number.isFinite(cur.heading)) {
        npc.heading += normalizeAngle(cur.heading - npc.heading) * (fastOffscreen ? 1 : Math.min(1, dt * 6));
      }
      if (npc.itineraryTimer <= 0) {
        npc.itineraryIdx = (npc.itineraryIdx + 1) % steps.length;
        const next = steps[npc.itineraryIdx];
        // 原地动作轮转（如教室上课↔讨论↔玩手机↔睡觉 / 图书馆自习）零位移直接切下一阶段
        const distToNext = Math.hypot((next.x ?? npc.x) - npc.x, (next.y ?? npc.y) - npc.y);
        if (distToNext < 0.45) {
          this._enterItineraryAction(npc, next);
        } else {
          npc.itineraryPhase = 'move';
          npc.itineraryAction = 'walk';
          npc.seated = false;
          npc.character?.setActivityProps?.({ handProp: next.walkHandProp ?? null, deskProp: null });
          if (ACTION_LABELS.walk) npc.activity = ACTION_LABELS.walk;
        }
      }
      return 0;
    }

    // move 阶段：走向当前目标节点
    const tx = (cur.x ?? npc.x) - npc.x;
    const ty = (cur.y ?? npc.y) - npc.y;
    const dist = Math.hypot(tx, ty);
    const arriveDist = cur.arriveDist ?? 0.55;
    if (dist <= arriveDist) {
      if (Number.isFinite(cur.z)) npc.z = cur.z;
      this._enterItineraryAction(npc, cur);
      return 0;
    }
    if (!fastOffscreen && !cur.skipYield && distPlayer < 2.0) {
      return 0;
    }
    const spd = Math.max(0.75, cur.speed ?? npc.speed ?? 1.15);
    const step = Math.min(dist, spd * dt);
    const nx = npc.x + (tx / dist) * step;
    const ny = npc.y + (ty / dist) * step;
    const skipCol = Boolean(cur.skipCollision) || this._indoorMode || npc.z < -2.0;
    if (
      skipCol
      || !this.collision
      || (!this.collision.containsBuilding(nx, ny)
        && !(npc.role !== 'athlete' && this.collision.isInGrass?.(nx, ny, 0.25))
        && !(npc.z >= -1.0 && isInSunkenPitWorld(nx, ny)))
    ) {
      npc.x = nx;
      npc.y = ny;
      npc.heading += normalizeAngle(Math.atan2(tx, ty) - npc.heading) * (fastOffscreen ? 1 : Math.min(1, dt * 8));
      return step / Math.max(1e-4, dt);
    }
    // 碰到建筑外墙则直接切入下一个节点，防卡死原地抖动
    npc.itineraryIdx = (npc.itineraryIdx + 1) % steps.length;
    return 0;
  }

  _findSafePaved(x, y, margin = 0.65) {
    // 严格避开草坪/花坛与 21A/21B 下沉天井/阶梯洞悬空带（修复图七/图八悬空 NPC！）
    for (let r = 0; r <= 12; r += 1.2) {
      const steps = r === 0 ? 1 : 10;
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const cx = x + Math.cos(ang) * r;
        const cy = y + Math.sin(ang) * r;
        if (isInSunkenPitWorld(cx, cy)) continue;
        if (this.collision) {
          if (this.collision.isInGrass?.(cx, cy, 0.55)) continue;
          if (this.collision.isSafe?.(cx, cy, margin)) return { x: cx, y: cy };
        } else {
          return { x: cx, y: cy };
        }
      }
    }
    return this.collision?.findNearestSafeGround?.(x, y, margin) ?? { x, y };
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
      if (['footway', 'pedestrian', 'residential', 'service', 'path'].includes(hw) && len >= 28 && len <= 540) {
        routes.push(coords);
      }
      if (['residential', 'service', 'unclassified', 'tertiary', 'secondary'].includes(hw) && len >= 60 && len <= 900) {
        bikeRoutes.push(coords);
      }
    }

    const anchorRoutes = [
      [[-32, 22], [18, 22], [18, 50], [-32, 50]],                       // 图书馆南广场
      [[-15, -30], [22, -30], [22, -110], [-15, -110]],                 // 主轴林荫
      [[-205, 8], [-115, 8], [-115, -24], [-205, -24]],                 // 明远-修远中轴
      [[-142, -78], [-170, -78], [-170, -118], [-134, -118]],           // 明远湖边
      [[-130, -76], [-94, -76], [-94, -125], [-130, -125]],             // 创客咖啡-东湖岸
      [[-470, 48], [-530, 48], [-530, 12], [-470, 12]],                 // 滋兰苑前
      [[-868, 78], [-920, 78], [-920, 52], [-868, 52]],                 // 采芹苑前
      [[-1132, 114], [-1196, 114], [-1196, 98], [-1132, 98]],           // 21A-B 铺装通道
      [[422, 272], [422, 355], [405, 355]],                             // 1951 商业街
      [[448, 60], [448, 120], [468, 120]],                              // 树蕙园前
      [[752, -32], [798, -32], [798, -58], [752, -58]],                 // 东门广场
      [[2, -210], [2, -145], [28, -145]],                               // 南门主路
      // 修远教学楼群（WX1-WX4）专属林荫/环道锚点，提升大面积教学区人气
      [[-285, 62], [-220, 62], [-220, 96], [-285, 96]],                 // 修远二区周边
      [[-265, 24], [-185, 24], [-185, 58], [-265, 58]],                 // 修远一/三区广场
      [[-175, 118], [-115, 118], [-115, 156], [-175, 156]],             // 修远四区东侧
      [[-245, 128], [-178, 128], [-178, 168], [-245, 168]],             // 修远北通道
      [[-325, -45], [-215, -45], [-215, -18], [-325, -18]],             // 明远-修远西连接
      [[-515, -80], [-455, -80], [-455, -42], [-515, -42]],             // 鸿远教学楼周边
    ];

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
      walkRoutes: [...anchorRoutes, ...spreadWalk],
      bikeRoutes: spreadBike.length >= 6 ? spreadBike : fallbackBikeRoutes,
    };
  }

  _buildCharacterCfg(role, index) {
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
    const safe = zOverride !== null ? { x, y } : this._findSafePaved(x, y, 0.55);
    const cfg = this._buildCharacterCfg(role, index);
    if (deskProp) cfg.deskProp = deskProp;
    const character = createStylizedCharacter(cfg);
    character.root.name = `NPC-${role}-${index + 1}`;
    const z = zOverride !== null ? zOverride : (this.elevation?.sample(safe.x, safe.y, 0) ?? 0);
    character.root.position.set(safe.x, safe.y, z);
    character.root.rotation.z = -heading;
    this.scene?.add?.(character.root);

    const npcTopic = topic ?? classifyDialogueTopic(safe.x, safe.y);
    const profile = getNpcProfile(role, this.rng, index);
    // 约 50% NPC 安静专注做自己的事（不主动冒泡/搭话），约 50% 可对话；咖啡师/宿管固定可对话
    const isTalkative = talkative !== null
      ? Boolean(talkative)
      : (role === 'barista' || role === 'warden' || Boolean(customLine) ? true : (index % 2 === 0));
    const npc = {
      id: `npc-${role}-${index + 1}-${list === this.indoorNpcs ? 'in' : 'out'}`,
      role,
      name: profile.name,
      roleBadge: profile.roleBadge,
      grade: profile.grade,
      activity: profile.activity,
      talkative: isTalkative,
      deskProp,
      behavior,
      seated,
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
      bubbleTimer: 0,
      pauseTimer: this.rng() * 1.4,
      character,
      nearPlayer: false,
      radius: role === 'cyclist' ? 0.52 : 0.34,
      bumpCooldown: 0,
      squadLeader: null,
      squadOffset: null,
      itinerary: null,
      itineraryIdx: 0,
      itineraryPhase: 'move',
      itineraryTimer: 0,
      itineraryAction: null,
    };
    npc.line = customLine ?? getNpcDialogue(npc, this._context);
    list.push(npc);
    return npc;
  }

  _spawnCyclist(route, index) {
    const tpls = [...(this.renderer?.vehicleRegistry?.bikeTemplates?.values?.() ?? [])];
    const startIdx = Math.floor(this.rng() * Math.max(1, route.length - 1));
    const p = route[startIdx];
    const next = route[(startIdx + 1) % route.length];
    const heading = Math.atan2(next[0] - p[0], next[1] - p[1]);
    const isEbike = index % 2 === 1;

    const npc = this._spawnNpc({
      x: p[0],
      y: p[1],
      heading,
      behavior: 'cycle',
      role: 'cyclist',
      route,
      topic: 'general',
      speed: isEbike ? (5.4 + this.rng() * 1.8) : (4.1 + this.rng() * 1.3),
      index,
    });
    npc.routeIndex = (startIdx + 1) % route.length;
    npc.isEbike = isEbike;
    npc.crankAngle = this.rng() * 6.28;

    // 复用原版高精度单车/电动单车网格跟随骑行学生
    if (tpls.length && this.renderer?.createLiveVehicleMesh && this.scene) {
      const ePool = tpls.filter(t => t.isEbike);
      const bPool = tpls.filter(t => !t.isEbike && t.key?.includes('blue'));
      const chosen = isEbike && ePool.length ? ePool[index % ePool.length] : (bPool[0] ?? tpls.find(t => !t.isEbike) ?? tpls[0]);
      const live = this.renderer.createLiveVehicleMesh(chosen, `NPC 骑行车-${index + 1}`);
      if (live) {
        this.scene.add(live.mesh);
        npc.bikeMesh = live;
      }
    }
    this.cyclists.push(npc);
    return npc;
  }

  _spawnAll() {
    const { walkRoutes, bikeRoutes } = this._extractWalkRoutes();
    let idx = 0;

    // 单元测试显式传 count 时按紧凑配比生成，保证既有兼容；默认生成 220+ 立体多元校园人群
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

    // 智能分布追踪：防止图书馆门口/食堂/西区地下商业街等繁华热区过度拥挤，优先分流至低密度角落
    const HOT_ZONES = [
      { x: -3, y: 55, r: 36, cap: 10, count: 0 },     // 图书馆南广场/门口
      { x: -500, y: 45, r: 26, cap: 8, count: 0 },    // 滋兰苑门口
      { x: -895, y: 72, r: 26, cap: 8, count: 0 },    // 采芹苑门口
      { x: 450, y: 72, r: 26, cap: 8, count: 0 },     // 树蕙园门口
      { x: 376, y: 384, r: 24, cap: 6, count: 0 },    // 天行健门口
      { x: -1185, y: 108, r: 38, cap: 6, count: 0 },  // 21A/B 与西区地下商业街防堵门
    ];
    const gridDensity = new Map();
    const recordSpot = (x, y) => {
      const key = `${Math.floor(x / 85)},${Math.floor(y / 85)}`;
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
      const samples = Math.min(10, pool.length);
      for (let k = 0; k < samples; k++) {
        const cand = pool[(seed + k * 7) % pool.length];
        const mid = cand[Math.floor(cand.length * 0.5)];
        const key = `${Math.floor(mid[0] / 85)},${Math.floor(mid[1] / 85)}`;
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

    // 2. 广场/明远湖/创客咖啡/食堂门口聊天组合（保持原有 20 名清爽不扎堆，加入讨论↔刷手机自然动作）
    const chatSpots = [
      [-10, 38, 'student'], [6, 36, 'couple'], [-121.5, -78.2, 'couple'], [-134.0, -88.0, 'lake'],
      [-496, 38, 'student'], [-892, 68, 'squad'], [-1156, 114, 'student'], [424, 305, 'couple'],
      [458, 44, 'squad'], [-118, -78.8, 'international'],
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
    const sportsCenters = [
      { cx: -1028, cy: -38, rx: 32, ry: 52, count: 32 }, // 西区体育场
      { cx: 560, cy: 195, rx: 28, ry: 48, count: 24 },   // 东区运动场
    ];
    for (const sp of sportsCenters) {
      const oval = [];
      for (let k = 0; k < 16; k++) {
        const ang = (k / 16) * Math.PI * 2;
        oval.push([sp.cx + Math.cos(ang) * sp.rx, sp.cy + Math.sin(ang) * sp.ry]);
      }
      for (let i = 0; i < sp.count; i++) {
        const st = Math.floor((i / sp.count) * oval.length);
        const pt = oval[st];
        const npc = this._spawnNpc({
          x: pt[0], y: pt[1], behavior: 'walk', role: 'athlete',
          route: oval, topic: 'sports', speed: i % 3 === 0 ? 1.4 : 2.9 + this.rng() * 0.6, index: idx++,
        });
        npc.routeIndex = (st + 1) % oval.length;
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

    // 8b. 东区 1951 商业街（1–5 号楼室外广场）10 名逛街/聊天/买东西/点餐/喝饮品/刷手机动态学生
    const plaza1951 = [
      { x: 434.5, y: 290.0, action: 'shop', heading: -Math.PI / 2, label: '逛 1951 1号楼买东西' },
      { x: 435.0, y: 318.0, action: 'discuss', heading: Math.PI / 2, label: '和同学聊逛街计划' },
      { x: 426.0, y: 326.0, action: 'coffee', heading: Math.PI, label: '喝奶茶/咖啡休息' },
      { x: 417.0, y: 332.0, action: 'order', heading: 0, label: '商业街门口点餐' },
      { x: 406.0, y: 355.0, action: 'shop', heading: -Math.PI / 2, label: '进店挑东西' },
      { x: 403.0, y: 368.0, action: 'glasses', heading: Math.PI / 2, label: '配眼镜试戴' },
      { x: 416.0, y: 348.0, action: 'phone', heading: 0, label: '查点评刷手机' },
      { x: 436.5, y: 340.0, action: 'eat', allowSeat: false, heading: -Math.PI / 2, label: '边走边吃小吃' },
    ];
    for (let i = 0; i < 10; i++) {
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

    // 9. 72 名动态骑共享单车 & 电动单车学生（翻倍覆盖全校主干道）
    for (let i = 0; i < 72; i++) {
      const route = bikeRoutes[i % bikeRoutes.length];
      this._spawnCyclist(route, idx++);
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
    // 剩余 6 名分流到全校低密度室外校道，保持总体生机规模不减
    for (let i = 0; i < 6; i++) {
      const route = pickSmartRoute(walkRoutes, i * 13 + 7);
      const st = Math.floor(this.rng() * route.length);
      const pt = route[st];
      const npc = this._spawnNpc({ x: pt[0], y: pt[1], behavior: 'walk', role: 'student', route, speed: 1.3 + this.rng() * 0.35, index: idx++ });
      npc.routeIndex = (st + 1) % route.length;
      recordSpot(pt[0], pt[1]);
    }
  }

  /** 进入室内后按楼层生成自然贴合真实座椅/走廊的活态人群（08:30–20:35 给 50% 教室安排上课师生，其余时间教室为空！）。 */
  setIndoorScene(siteId, floor, site = null, rooms = []) {
    this.clearIndoorScene();
    this._indoorMode = true;
    this._currentIndoorArgs = { siteId, floor, site, rooms };
    this.setOutdoorVisible(false);

    const fz = floor?.z ?? 0;
    const cx = floor?.x ?? site?.x ?? 0;
    const cy = floor?.y ?? site?.y ?? 0;
    const yaw = floor?.yaw ?? 0;

    // 辅助：用 indoorWallBvh 把站立 NPC 推离立柱与楼梯墙（消除图十四嵌墙）
    const safeStand = (px, py) => {
      if (this.collision?.bvh?.ready || this.collision?.bvh?.indoorReady) {
        const res = this.collision.bvh.resolveCapsule(px, py, fz, 0.42, 1.65, { indoor: true });
        return { x: res.x, y: res.y };
      }
      return { x: px, y: py };
    };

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
      const deskCoords = [
        [-39, 83.8, 0.24], [-34, 84.9, 0.21], [-29, 85.9, 0.17], [-24, 86.7, 0.14],
        [-19, 87.3, 0.11], [-14, 87.7, 0.07], [11, 87.5, -0.09], [16, 86.9, -0.13],
        [21, 86.2, -0.16], [26, 85.3, -0.19], [31, 84.3, -0.23],
      ];
      deskCoords.forEach(([dx, dy, ang], i) => {
        if (i % 2 === 1) return; // 保留 5 张完全空的自习桌（索引 1,3,5,7,9）
        const backX = Math.sin(ang) * 0.72;
        const backY = -Math.cos(ang) * 0.72;
        const sx = dx + backX;
        const sy = dy + backY;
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

    // 四大食堂室内（FOOD1–FOOD4）：完整多阶段干饭循环（12/14 = 85.7% 活跃）！
    // 窗口排队点菜 (order) -> 端餐走过通道 -> 坐下吃饭 (eat + 餐盘碗筷) -> 吃完玩手机 (phone) -> 起身散步离开
    if (/^FOOD/.test(siteId)) {
      const cTopic = diningTopicForSite(siteId);
      const counters = siteId === 'FOOD1'
        ? [[486.0, 91.0], [496.5, 91.0], [508.5, 91.0], [520.0, 91.0]]
        : siteId === 'FOOD2'
          ? [[-518.0, 98.0], [-508.0, 98.0], [-496.0, 98.0], [-486.0, 98.0]]
          : siteId === 'FOOD3'
            ? [[-906.0, 134.6], [-896.0, 134.6], [-886.0, 134.6], [-878.0, 134.6]]
            : [[370.0, 416.8], [380.0, 416.8], [390.0, 416.8], [396.0, 416.8]];
      const tables = siteId === 'FOOD1'
        ? [[497.0, 62.0], [497.0, 74.0], [507.2, 62.0], [507.2, 74.0], [507.2, 83.0], [497.0, 83.0]]
        : siteId === 'FOOD2'
          ? [[-513.5, 72.0], [-513.5, 84.0], [-502.0, 72.0], [-502.0, 84.0], [-502.0, 91.0], [-513.5, 91.0]]
          : siteId === 'FOOD3'
            ? [[-902.5, 108.0], [-902.5, 118.0], [-892.0, 108.0], [-892.0, 118.0], [-892.0, 126.0], [-902.5, 126.0]]
            : [[384.0, 401.0], [384.0, 407.0], [384.0, 412.0], [376.0, 404.0], [391.0, 404.0], [384.0, 414.0]];
      const exits = siteId === 'FOOD1'
        ? [[507.2, 54.5], [497.0, 56.5]]
        : siteId === 'FOOD2'
          ? [[-502.0, 68.5], [-513.5, 68.5]]
          : siteId === 'FOOD3'
            ? [[-892.0, 105.0], [-902.5, 105.5]]
            : [[384.0, 398.5], [384.0, 402.0]];

      for (let i = 0; i < 12; i++) {
        const ctr = safeStand(counters[i % counters.length][0], counters[i % counters.length][1]);
        const tbl = safeStand(tables[i % tables.length][0], tables[i % tables.length][1]);
        const ex = safeStand(exits[i % exits.length][0], exits[i % exits.length][1]);
        const steps = [
          { x: ctr.x, y: ctr.y, heading: 0, action: 'order', allowSeat: false, duration: 6 + (i % 3) * 2, label: '窗口排队点菜', speed: 1.05 },
          { x: tbl.x, y: tbl.y, heading: (i % 2 === 0 ? Math.PI : 0), action: 'eat', seated: true, deskProp: 'mealTray', duration: 12 + (i % 4) * 2, label: '坐下吃饭', speed: 1.05 },
          { x: tbl.x, y: tbl.y, heading: (i % 2 === 0 ? Math.PI : 0), action: 'phone', seated: true, handProp: 'phone', deskProp: 'mealTray', duration: 6 + (i % 3) * 2, label: '边吃边玩手机' },
          { x: ex.x, y: ex.y, heading: Math.PI, action: 'discuss', allowSeat: false, duration: 3.5, label: '吃完起身走动', speed: 1.15 },
        ];
        // 错峰分布：一部分正在窗口排队点菜、一部分坐下吃饭、一部分刷手机、一部分起身走动
        const startIdx = i % steps.length;
        const startPt = steps[startIdx];
        const npc = this._spawnNpc({
          x: startPt.x, y: startPt.y, zOverride: fz, heading: startPt.heading ?? 0,
          behavior: 'itinerary', role: i % 5 === 0 ? 'international' : (i % 3 === 0 ? 'squad' : 'student'),
          topic: cTopic, speed: 1.05 + (i % 3) * 0.14,
          index: i + 200, list: this.indoorNpcs, seated: false,
        });
        this._assignItinerary(npc, steps, startIdx, i % 3 === 2 ? 'move' : 'act');
      }

      // 2 名固定在过道旁候餐/聊天的师生（确保仍有极少数静止角色保持自然节奏）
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
        // 宿舍标准层：1 名静止舍友 + 4 名走廊走动同学（80% 活动轨迹）
        const dormCorridor = [[cx - 4.5, cy], [cx + 4.5, cy]];
        for (let i = 0; i < 5; i++) {
          const isWalker = i !== 0;
          const p = safeStand(cx + (i - 2) * 1.6, cy + (i % 2 === 0 ? 0.5 : -0.5));
          const npc = this._spawnNpc({
            x: p.x, y: p.y, zOverride: fz, heading: Math.PI * (i % 2 === 0 ? 1 : 0),
            behavior: isWalker ? 'walk' : 'chat', role: 'student',
            route: isWalker ? dormCorridor : null, topic: 'dorm21',
            speed: isWalker ? (0.95 + (i % 2) * 0.18) : 0,
            index: (isBoys ? 140 : 155) + i * 2, list: this.indoorNpcs, seated: false,
          });
          if (isWalker) npc.routeIndex = i % 2;
        }
      }
      return;
    }

    // 教学楼/公寓/场馆：>=80% 走廊走动同学 + <=20% 静止讨论；
    // 且 08:30–20:35 期间，给教学楼 50% 教室安排老师讲课 + 5 名学生落座听课，其余时间教室为空！
    const isTeaching = /^(W[MXH]|WT)/.test(siteId);
    const isUpperFloor = (floor?.level ?? 1) >= 2;
    const count = isTeaching ? (isUpperFloor ? 5 : 8) : 6;
    const topic = isTeaching ? 'teaching' : 'general';
    const hallRoute = [[cx - 5.5, cy], [cx + 5.5, cy]];
    for (let i = 0; i < count; i++) {
      const isWalker = i !== 0; // 仅 1 人静止（1F 87.5% 走动，2F–5F 80% 走动，其他 83.3% 走动！）
      const ang = (i / count) * Math.PI * 2;
      const dist = 2.4 + (i % 2) * 1.6;
      const p = safeStand(
        isWalker ? cx + (i % 4 - 1.5) * 2.2 : cx + Math.cos(ang) * dist,
        isWalker ? cy : cy + Math.sin(ang) * dist,
      );
      const role = i === 0 && topic === 'teaching' ? 'teacher' : (i % 6 === 0 ? 'international' : (i % 4 === 0 ? 'squad' : 'student'));
      const npc = this._spawnNpc({
        x: p.x, y: p.y, zOverride: fz, heading: yaw + Math.PI * (i % 2 === 0 ? 0 : 1),
        behavior: isWalker ? 'walk' : 'chat', role, route: isWalker ? hallRoute : null,
        topic, speed: isWalker ? (0.95 + (i % 3) * 0.14) : 0, index: i + 40, list: this.indoorNpcs,
        seated: false,
      });
      if (isWalker) npc.routeIndex = i % 2;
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
    for (const npc of this.indoorNpcs) {
      this.scene?.remove?.(npc.character.root);
      npc.character.dispose();
    }
    this.indoorNpcs = [];
    this._indoorMode = false;
  }

  setOutdoorVisible(visible) {
    this._outdoorVisible = Boolean(visible);
    for (const npc of this.npcs) {
      npc.character.root.visible = this._outdoorVisible;
      if (npc.bikeMesh) npc.bikeMesh.setVisible(this._outdoorVisible);
    }
    if (!this._outdoorVisible) this.visibleCount = 0;
  }

  setVisible(visible) {
    this.setOutdoorVisible(visible);
  }

  /** 提供附近动态 NPC 圆形碰撞列表给 collision.js 做柔性分离。 */
  getDynamicObstaclesNear(px, py, radius = 2.5, indoor = false) {
    const pool = indoor ? this.indoorNpcs : this.npcs;
    const out = [];
    for (let i = 0; i < pool.length; i++) {
      const n = pool[i];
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

    // 若选中避让侧紧贴建筑墙体，则自动改向另一侧
    const testX = npc.x + rx * side * 3.0;
    const testY = npc.y + ry * side * 3.0;
    if (this.collision?.containsBuilding?.(testX, testY)) {
      const altX = npc.x - rx * side * 3.0;
      const altY = npc.y - ry * side * 3.0;
      if (!this.collision?.containsBuilding?.(altX, altY)) side = -side;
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

  /** 玩家轻碰 NPC 时侧身让路并弹出礼貌气泡。 */
  onPlayerBump(npc) {
    if (!npc || npc.bumpCooldown > 0) return null;
    npc.bumpCooldown = 4.0;
    npc.pauseTimer = 1.4;
    npc.line = getBumpLine(npc.role, this.rng);
    npc.bubbleTimer = 2.4;
    npc.character.triggerWave(1.0);
    return npc.line;
  }

  findNearestTalkable(px, py, maxDistance = 3.2) {
    const pool = this._indoorMode ? this.indoorNpcs : this.npcs;
    let best = null;
    let bestDist = maxDistance;
    for (const npc of pool) {
      if (!npc.talkative) continue; // ~50% NPC 专注自己的事，不强行搭话！
      const d = Math.hypot(npc.x - px, npc.y - py);
      if (d <= bestDist) {
        bestDist = d;
        best = npc;
      }
    }
    return best ? { npc: best, distance: bestDist } : null;
  }

  /** 按 F 与 NPC 对话：返回富结构对象（兼容直接读取 text 或 string）。 */
  interactWith(npc) {
    if (!npc) return null;
    npc.lineOffset += 1;
    npc.line = getNpcDialogue(npc, this._context);
    npc.pauseTimer = 3.5;
    npc.bubbleTimer = 3.2;
    npc.character.triggerWave(1.4);
    return {
      npcId: npc.id,
      name: npc.name,
      role: npc.role,
      roleBadge: npc.roleBadge,
      text: npc.line,
      canContinue: true,
      specialAction: npc.role === 'barista' ? 'order_coffee' : null,
      toString: () => npc.line,
    };
  }

  update(dt, playerPos, camera, viewportW = 1280, viewportH = 720, enabled = true) {
    this._activeBubbles.length = 0;
    this.frameTick++;
    const candidates = [];
    let visCount = 0;
    const pool = this._indoorMode ? this.indoorNpcs : this.npcs;

    for (let i = 0; i < pool.length; i++) {
      const npc = pool[i];
      if (npc.bumpCooldown > 0) npc.bumpCooldown = Math.max(0, npc.bumpCooldown - dt);
      if (npc.bubbleTimer > 0) npc.bubbleTimer = Math.max(0, npc.bubbleTimer - dt);

      const dx = playerPos ? playerPos.x - npc.x : 999;
      const dy = playerPos ? playerPos.y - npc.y : 999;
      const distPlayer = Math.hypot(dx, dy);

      const visibleRange = this._indoorMode ? 55 : 95;
      const inRange = distPlayer < visibleRange;
      npc.character.root.visible = (this._indoorMode || this._outdoorVisible) && inRange;
      if (npc.bikeMesh) npc.bikeMesh.setVisible((!this._indoorMode && this._outdoorVisible) && inRange);

      if (!inRange) {
        if ((npc.behavior === 'walk' || npc.behavior === 'cycle') && npc.route?.length >= 2 && (this.frameTick % 4) === (i % 4)) {
          this._advanceRoute(npc, dt * 4, true);
        } else if (npc.behavior === 'itinerary' && npc.itinerary?.length >= 1 && (this.frameTick % 4) === (i % 4)) {
          this._stepItinerary(npc, dt * 4, distPlayer, true);
        }
        npc.nearPlayer = false;
        continue;
      }

      visCount++;
      const near = enabled && npc.talkative && distPlayer < (npc.bubbleTimer > 0 ? 7.5 : 5.8);
      npc.nearPlayer = near;

      let speedNow = 0;
      // 0) 小白通勤车自动避让优先级最高（无论原本是静止聊天、小队跟随、步行还是骑行均主动让开通道）
      if (npc.yieldState && npc.yieldState.timer > 0) {
        const ys = npc.yieldState;
        ys.timer = Math.max(0, ys.timer - dt);
        const relX = npc.x - ys.busX;
        const relY = npc.y - ys.busY;
        const curLat = Math.abs(relX * ys.busRx + relY * ys.busRy);
        // 已经充分远离小白车道中轴线 (>= 3.45m) 时提前结束避让
        if (curLat >= 3.45) {
          npc.yieldState = null;
        } else {
          const step = ys.speed * dt;
          const nx = npc.x + ys.dirX * step;
          const ny = npc.y + ys.dirY * step;
          if (!this.collision?.containsBuilding?.(nx, ny) && !(npc.z >= -1.0 && isInSunkenPitWorld(nx, ny))) {
            npc.x = nx;
            npc.y = ny;
            npc.heading += normalizeAngle(Math.atan2(ys.dirX, ys.dirY) - npc.heading) * Math.min(1, dt * 11);
            speedNow = ys.speed;
          } else {
            npc.yieldState = null;
          }
          if (ys.timer <= 0) npc.yieldState = null;
        }
      } else if (!this._indoorMode && this._shuttleProvider && (npc.behavior === 'walk' || npc.behavior === 'cycle')) {
        // 行走/骑行 NPC 主动探测前方小白车身与车尾，防止追尾或撞车
        const buses = this._shuttleProvider() ?? [];
        let nearBus = null;
        const hfx = Math.sin(npc.heading), hfy = Math.cos(npc.heading);
        for (let bi = 0; bi < buses.length; bi++) {
          const b = buses[bi];
          if (!b || b.visible === false || (b.mesh && !b.mesh.visible)) continue;
          const bx = b.x - npc.x;
          const by = b.y - npc.y;
          const distB = Math.hypot(bx, by);
          if (distB < 5.6) {
            const aheadDot = (bx * hfx + by * hfy) / Math.max(0.1, distB);
            if (aheadDot > 0.35 && distB < 4.8) { nearBus = b; break; }
          }
        }
        if (nearBus) {
          this.triggerYieldFromShuttle(npc, nearBus, false);
          speedNow = 0;
        }
      }

      if (npc.yieldState) {
        // 避让期间保持上述主动侧移结果，不覆盖为常规路线
      } else if (npc.behavior === 'itinerary' && npc.itinerary?.length >= 1) {
        if (npc.pauseTimer > 0) {
          npc.pauseTimer = Math.max(0, npc.pauseTimer - dt);
        } else {
          speedNow = this._stepItinerary(npc, dt, distPlayer, false);
        }
      } else if (npc.behavior === 'follow' && npc.squadLeader) {
        const ldr = npc.squadLeader;
        const off = npc.squadOffset ?? { side: 0.75, back: 0.65 };
        const rx = Math.cos(ldr.heading), ry = -Math.sin(ldr.heading);
        const bx = -Math.sin(ldr.heading), by = -Math.cos(ldr.heading);
        const tx = ldr.x + rx * off.side + bx * off.back;
        const ty = ldr.y + ry * off.side + by * off.back;
        const fx = tx - npc.x, fy = ty - npc.y;
        const fd = Math.hypot(fx, fy);
        if (fd > 0.16) {
          const step = Math.min(fd, Math.max(1.2, ldr.speed * 1.15) * dt);
          npc.x += (fx / fd) * step;
          npc.y += (fy / fd) * step;
          npc.heading += normalizeAngle(Math.atan2(fx, fy) - npc.heading) * Math.min(1, dt * 8);
          speedNow = step / Math.max(1e-4, dt);
        } else {
          npc.heading += normalizeAngle(ldr.heading - npc.heading) * Math.min(1, dt * 6);
        }
      } else if ((npc.behavior === 'walk' || npc.behavior === 'cycle') && npc.route?.length >= 2) {
        if (npc.pauseTimer > 0) {
          npc.pauseTimer = Math.max(0, npc.pauseTimer - dt);
        } else if (distPlayer < (npc.behavior === 'cycle' ? 3.2 : 2.1)) {
          // 靠近玩家主动礼让停步/减速
          speedNow = 0;
        } else {
          speedNow = this._advanceRoute(npc, dt, false);
        }
      }

      if (!this._indoorMode) {
        npc.z = this.elevation?.sample(npc.x, npc.y, npc.z) ?? 0;
      }
      npc.character.root.position.set(npc.x, npc.y, npc.z);
      npc.character.root.rotation.z = -npc.heading;

      if (npc.bikeMesh) {
        npc.crankAngle = (npc.crankAngle ?? 0) + (npc.isEbike ? 0 : speedNow * 2.2 * dt);
        npc.bikeMesh.setPose(npc.x, npc.y, npc.z, npc.heading, 0, 1);
      }

      if (near) {
        const rel = normalizeAngle(Math.atan2(dx, dy) - npc.heading);
        npc.character.setLookYaw(rel);
      } else {
        npc.character.setLookYaw(0);
      }

      // 60m 内每帧实时骨骼动画；60m–95m 每 4 帧更新，兼顾 460+ 全校规模与丝滑帧率
      if (distPlayer <= 60 || (this.frameTick % 4) === (i % 4)) {
        const animDt = distPlayer <= 60 ? dt : dt * 4;
        const activePose = (npc.behavior === 'itinerary' && npc.itineraryPhase === 'act' && speedNow <= 0.14)
          ? npc.itineraryAction
          : null;
        npc.character.animate(animDt, {
          speed: speedNow,
          moving: speedNow > 0.14 && !npc.seated,
          running: npc.role === 'athlete' && speedNow > 2.4,
          onGround: true,
          seated: npc.seated,
          riding: npc.behavior === 'cycle',
          crankAngle: npc.crankAngle ?? 0,
          walkRefSpeed: npc.role === 'athlete' ? 2.8 : 1.45,
          activityPose: activePose,
        });
      }

      if (near && camera) {
        candidates.push({ npc, dist: distPlayer });
      }
    }
    this.visibleCount = visCount;

    // 投影最多 2 个最近 NPC 的对话气泡到屏幕空间
    if (candidates.length && camera) {
      candidates.sort((a, b) => (b.npc.bubbleTimer > 0 ? 1 : 0) - (a.npc.bubbleTimer > 0 ? 1 : 0) || a.dist - b.dist);
      for (const item of candidates.slice(0, 2)) {
        const { npc, dist } = item;
        this._projVec.set(npc.x, npc.y, npc.z + 1.98).project(camera);
        if (this._projVec.z < -1 || this._projVec.z > 1) continue;
        const sx = (this._projVec.x * 0.5 + 0.5) * viewportW;
        const sy = (-this._projVec.y * 0.5 + 0.5) * viewportH;
        // 关键修复（图一气泡被左上角状态条遮挡）：避开左上角小地图 + status-pill 区域 (x < 365 && y < 210)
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

  _advanceRoute(npc, dt, fastOffscreen) {
    const target = npc.route[npc.routeIndex];
    const tx = target[0] - npc.x;
    const ty = target[1] - npc.y;
    const dist = Math.hypot(tx, ty);
    if (dist < 1.3) {
      let nextIdx = npc.routeIndex + npc.routeDir;
      if (nextIdx >= npc.route.length || nextIdx < 0) {
        if (npc.role === 'athlete' && npc.route.length >= 8) {
          nextIdx = 0; // 操场绕圈连续慢跑
        } else {
          npc.routeDir *= -1;
          nextIdx = Math.max(0, Math.min(npc.route.length - 1, npc.routeIndex + npc.routeDir));
          if (!fastOffscreen) npc.pauseTimer = 0.5 + this.rng() * 1.1;
        }
      }
      npc.routeIndex = nextIdx;
      return 0;
    }
    const step = Math.min(dist, npc.speed * dt);
    const nx = npc.x + (tx / dist) * step;
    const ny = npc.y + (ty / dist) * step;
    if (
      !this.collision
      || (!this.collision.containsBuilding(nx, ny)
        && !(npc.role !== 'athlete' && this.collision.isInGrass?.(nx, ny, 0.25))
        && !(npc.z >= -1.0 && isInSunkenPitWorld(nx, ny)))
    ) {
      npc.x = nx;
      npc.y = ny;
      const targetHeading = Math.atan2(tx, ty);
      npc.heading += normalizeAngle(targetHeading - npc.heading) * (fastOffscreen ? 1 : Math.min(1, dt * 7));
      return step / Math.max(1e-4, dt);
    }
    npc.routeDir *= -1;
    npc.routeIndex = Math.max(0, Math.min(npc.route.length - 1, npc.routeIndex + npc.routeDir));
    return 0;
  }

  getActiveBubbles() {
    return this._activeBubbles;
  }

  dispose() {
    this.clearIndoorScene();
    for (const npc of this.npcs) {
      this.scene?.remove?.(npc.character.root);
      if (npc.bikeMesh?.mesh) this.scene?.remove?.(npc.bikeMesh.mesh);
      npc.character.dispose();
    }
    this.npcs = [];
    this.cyclists = [];
  }
}
