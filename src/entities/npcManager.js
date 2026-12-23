/**
 * 活态校园 NPC 管理系统（约 50 名同源 1.68m 微圆角潮玩学生）。
 * - walk（~34 名）：沿提取自真实校园道路的路线散步/赶课，遇玩家主动轻度避让
 * - chat（~10 名）：广场/食堂/商业街成对面对面交谈点头
 * - wait（~6 名）：站在小白候车站张望等待校车
 * - 靠近 5.5m 平滑转头看向玩家，向 HUD 输出最多 2 个屏幕投影场景气泡
 * - 靠近 3.0m 可按 F 主动搭话换句台词并挥手回应
 */
import * as THREE from 'three';
import { SHUTTLE_STOPS } from '../world/constants.js';
import { createStylizedCharacter } from './stylizedCharacter.js';

const NPC_PALETTES = [
  { top: 0x3b6ea5, accent: 0xf0f4f8, pants: 0x2c3645, hair: 0x231f1e, hairStyle: 'short', backpack: 0x243b55 },
  { top: 0xd8a790, accent: 0xfaf5f0, pants: 0x4b4440, hair: 0x3e2c24, hairStyle: 'ponytail', backpack: 0x996a56 },
  { top: 0x5c8f7a, accent: 0xeef4f0, pants: 0x374149, hair: 0x252221, hairStyle: 'bob', backpack: 0x3b594d },
  { top: 0xe6dcc8, accent: 0xbf7d4b, pants: 0x50463c, hair: 0x3a2b22, hairStyle: 'side', backpack: 0x8f6642 },
  { top: 0x53638a, accent: 0xf5f7fc, pants: 0x252d3c, hair: 0x1e1d1c, hairStyle: 'short', backpack: 0x29324a },
  { top: 0xc26e68, accent: 0xf8f0ee, pants: 0x353c48, hair: 0x332420, hairStyle: 'ponytail', backpack: 0x7d4540 },
  { top: 0x7f8fa6, accent: 0xffffff, pants: 0x2f3640, hair: 0x2a2422, hairStyle: 'bob', backpack: 0x485460 },
  { top: 0x4a7ab8, accent: 0xfafcff, pants: 0x243147, hair: 0x221f1e, hairStyle: 'side', backpack: 0x1f3c66 },
];

const SCENE_DIALOGUES = {
  library: [
    '二楼靠窗那排插座真难抢，幸好今天来得早。',
    '图书馆闭馆曲一响，感觉又度过充实的一天。',
    '你大四了吗？听说毕业论文查重快开始了。',
    '今天风好舒服，看完书去南广场晒晒太阳吧。',
    '图书馆西翼报告厅今晚好像有学术讲座。',
  ],
  teaching: [
    '早八冲明远 A 栋，差点又没赶上签到。',
    '下节课在修远三区，骑 7MA 过去正好三分钟。',
    '鸿远这边机房网速挺快的，实验报告快肝完了。',
    '等会下课去彩虹桥那边走走，傍晚超好看！',
    '这学期排课跨东西区，全靠小白和单车续命。',
  ],
  dining: [
    '今天采芹苑一楼长安夜市排队人好多啊。',
    '树蕙园二楼中炒部的番茄炒蛋真香，推荐你尝尝。',
    '滋兰苑新开的窗口味道不错，性价比很高。',
    '走，去采芹苑三楼买杯蜜雪冰城解解暑。',
    '天行健餐厅晚上吃夜宵的人可真不少！',
  ],
  dorm21: [
    '生活荟地下街取快递的人排到台阶上啦。',
    '21A 和 21B 中间的下沉广场晚上挺热闹的。',
    '回宿舍前顺手买瓶水，楼下便利店很方便。',
    '快拍毕业照了，室友约好穿学士服在南门集合！',
  ],
  commercial: [
    '1951 商业街晚上灯一亮，特别有烟火气。',
    '这家文创店的渭水明信片超好看，买两张留纪念。',
    '刚才在二层连桥上吹风，视野超棒。',
  ],
  shuttle: [
    '小白快来了吧，听说早上八点一直开到晚上九点半。',
    '去东门还是等小白省力，直接坐到门口。',
    '晚上九点半之后小白就收车啦，得早点回宿舍。',
    '小白一圈停八个站，从南门一路晃到采芹苑。',
  ],
  bridge: [
    '晚上七点半之后彩虹桥亮灯，流光倒映超绝！',
    '站在桥上看问远路车流，渭水的黄昏真浪漫。',
  ],
  general: [
    '同学你好呀，骑 7MA 记得停回划线点哦。',
    '路边的共享单车靠近按 F 就能直接骑走！',
    '渭水春天的树荫特别茂密，逛一圈心情都好了。',
    '长安大学加油，祝大四的学长学姐前程似锦！',
  ],
};

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function classifyDialogueTopic(x, y) {
  if (Math.hypot(x + 3, y - 40) < 65) return 'library';
  if (x > -280 && x < -120 && y > 130 && y < 260) return 'bridge';
  if (x < -1080 && y > 40 && y < 170) return 'dorm21';
  if (x > 370 && x < 480 && y > 260 && y < 400) return 'commercial';
  if (
    Math.hypot(x - 507, y - 75) < 60 ||
    Math.hypot(x + 502, y - 85) < 60 ||
    Math.hypot(x + 892, y - 122) < 60 ||
    Math.hypot(x - 385, y - 410) < 60
  ) return 'dining';
  if ((x > -560 && x < -100 && y > -210 && y < 150)) return 'teaching';
  return 'general';
}

function pickLine(topic, rng, offset = 0) {
  const pool = SCENE_DIALOGUES[topic] ?? SCENE_DIALOGUES.general;
  return pool[(Math.floor(rng() * pool.length) + offset) % pool.length];
}

function normalizeAngle(a) {
  let d = (a + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
}

export class NpcManager {
  constructor(scene, data, collision, elevation, options = {}) {
    this.scene = scene;
    this.data = data;
    this.collision = collision;
    this.elevation = elevation;
    this.count = options.count ?? 50;
    this.npcs = [];
    this.rng = mulberry32(20261223);
    this._projVec = new THREE.Vector3();
    this._activeBubbles = [];
    this.frameTick = 0;
    this.visibleCount = 0;
    this._outdoorVisible = true;
    this._spawnAll();
  }

  _extractWalkRoutes() {
    const routes = [];
    const features = this.data?.features ?? [];
    for (const f of features) {
      if (f?.geometry?.type !== 'LineString') continue;
      const hw = f.properties?.highway;
      if (!['footway', 'pedestrian', 'residential', 'service', 'path'].includes(hw)) continue;
      const coords = f.geometry.coordinates;
      if (!coords || coords.length < 3) continue;
      let len = 0;
      for (let i = 1; i < coords.length; i++) {
        len += Math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1]);
      }
      if (len < 28 || len > 520) continue;
      // 过滤掉部分远离校区的道路
      if (coords.some(p => p[0] < -1260 || p[0] > 840 || p[1] < -265 || p[1] > 430)) continue;
      routes.push(coords);
    }
    // 核心地标广场循环线（确保出生广场、食堂、21号楼、商业街、彩虹桥两侧必有活态 NPC）
    const anchorRoutes = [
      [[-32, 22], [18, 22], [18, 50], [-32, 50]],
      [[-15, -30], [22, -30], [22, -110], [-15, -110]],
      [[-205, 8], [-115, 8], [-115, -24], [-205, -24]],
      [[-470, 48], [-530, 48], [-530, 12], [-470, 12]],
      [[-868, 78], [-920, 78], [-920, 52], [-868, 52]],
      [[-1145, 95], [-1195, 95], [-1195, 118], [-1145, 118]],
      [[422, 272], [422, 355], [405, 355]],
      [[448, 60], [448, 120], [468, 120]],
      [[752, -32], [798, -32], [798, -58], [752, -58]],
      [[2, -210], [2, -145], [28, -145]],
    ];
    return [...anchorRoutes, ...routes.slice(0, 26)];
  }

  _spawnNpc({ x, y, heading = 0, behavior = 'walk', route = null, topic = null, speed = 1.35, index = 0 }) {
    const safe = this.collision?.findNearestSafeGround(x, y, 0.7) ?? { x, y };
    const palette = NPC_PALETTES[index % NPC_PALETTES.length];
    const hasBag = behavior === 'walk' ? this.rng() > 0.25 : this.rng() > 0.55;
    const isGrad = index === 3 || index === 21;
    const cfg = isGrad
      ? { top: 0x181c24, accent: 0x2d74e6, pants: 0x151820, hair: 0x221e1d, hairStyle: index === 3 ? 'ponytail' : 'short', hasGown: true, hasCap: true, hasBackpack: false, hasHood: false }
      : { ...palette, hasBackpack: hasBag, hasHood: this.rng() > 0.45, hasGown: false, hasCap: false, hasBadge: false };

    const character = createStylizedCharacter(cfg);
    character.root.name = `NPC-${index + 1}`;
    const z = this.elevation?.sample(safe.x, safe.y, 0) ?? 0;
    character.root.position.set(safe.x, safe.y, z);
    character.root.rotation.z = -heading;
    this.scene?.add?.(character.root);

    const npcTopic = topic ?? classifyDialogueTopic(safe.x, safe.y);
    const npc = {
      id: `npc-${index + 1}`,
      behavior,
      x: safe.x,
      y: safe.y,
      z,
      heading,
      speed,
      route,
      routeIndex: route ? 1 % route.length : 0,
      routeDir: 1,
      topic: npcTopic,
      line: pickLine(npcTopic, this.rng, index),
      lineOffset: index,
      pauseTimer: this.rng() * 1.8,
      character,
      nearPlayer: false,
    };
    this.npcs.push(npc);
    return npc;
  }

  _spawnAll() {
    const routes = this._extractWalkRoutes();
    let idx = 0;

    // 1. 约 6 名候车 NPC 站在小白站点
    for (let i = 0; i < Math.min(6, SHUTTLE_STOPS.length); i++) {
      const st = SHUTTLE_STOPS[i];
      this._spawnNpc({
        x: st.x + 2.8,
        y: st.y + (i % 2 === 0 ? 1.8 : -1.8),
        heading: Math.atan2(-2.8, i % 2 === 0 ? -1.8 : 1.8),
        behavior: 'wait',
        topic: 'shuttle',
        speed: 0,
        index: idx++,
      });
    }

    // 2. 约 10 名成对聊天 NPC（广场、食堂、21号楼、1951 商业街）
    const chatSpots = [
      [-10, 38], [6, 36], [-496, 38], [-892, 68], [-1162, 102],
    ];
    for (const [cx, cy] of chatSpots) {
      this._spawnNpc({ x: cx - 0.65, y: cy, heading: Math.PI / 2, behavior: 'chat', speed: 0, index: idx++ });
      this._spawnNpc({ x: cx + 0.65, y: cy, heading: -Math.PI / 2, behavior: 'chat', speed: 0, index: idx++ });
    }

    // 3. 其余约 34 名沿真实校道巡游 NPC
    const walkTarget = Math.max(0, this.count - idx);
    for (let i = 0; i < walkTarget; i++) {
      const route = routes[i % routes.length];
      if (!route?.length) continue;
      const startIdx = Math.floor(this.rng() * route.length);
      const p = route[startIdx];
      const next = route[(startIdx + 1) % route.length];
      const heading = Math.atan2(next[0] - p[0], next[1] - p[1]);
      const npc = this._spawnNpc({
        x: p[0],
        y: p[1],
        heading,
        behavior: 'walk',
        route,
        speed: 1.2 + this.rng() * 0.42,
        index: idx++,
      });
      npc.routeIndex = (startIdx + 1) % route.length;
    }
  }

  /** 寻找附近可主动按 F 搭话的 NPC（<= maxDistance）。 */
  findNearestTalkable(px, py, maxDistance = 3.0) {
    let best = null;
    let bestDist = maxDistance;
    for (const npc of this.npcs) {
      const d = Math.hypot(npc.x - px, npc.y - py);
      if (d <= bestDist) {
        bestDist = d;
        best = npc;
      }
    }
    return best ? { npc: best, distance: bestDist } : null;
  }

  /** 按 F 与 NPC 搭话：切换一句台词并触发挥手。 */
  interactWith(npc) {
    if (!npc) return null;
    npc.lineOffset += 1;
    npc.line = pickLine(npc.topic, this.rng, npc.lineOffset);
    npc.pauseTimer = 3.2;
    npc.character.triggerWave(1.6);
    return npc.line;
  }

  update(dt, playerPos, camera, viewportW = 1280, viewportH = 720, enabled = true) {
    this._activeBubbles.length = 0;
    this.frameTick++;
    const candidates = [];
    let visCount = 0;

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      const dx = playerPos ? playerPos.x - npc.x : 999;
      const dy = playerPos ? playerPos.y - npc.y : 999;
      const distPlayer = Math.hypot(dx, dy);

      // 90m 外彻底剔除渲染，仅每 4 帧低频推进路点（大幅压降 MacBook Air Draw Calls）
      const inRange = distPlayer < 90;
      npc.character.root.visible = this._outdoorVisible && inRange;
      if (!inRange) {
        if (npc.behavior === 'walk' && npc.route?.length >= 2 && (this.frameTick % 4) === (i % 4)) {
          const stepDt = dt * 4;
          if (npc.pauseTimer > 0) npc.pauseTimer = Math.max(0, npc.pauseTimer - stepDt);
          else {
            const target = npc.route[npc.routeIndex];
            const tx = target[0] - npc.x;
            const ty = target[1] - npc.y;
            const dist = Math.hypot(tx, ty);
            if (dist < 1.2) {
              let nextIdx = npc.routeIndex + npc.routeDir;
              if (nextIdx >= npc.route.length || nextIdx < 0) {
                npc.routeDir *= -1;
                nextIdx = Math.max(0, Math.min(npc.route.length - 1, npc.routeIndex + npc.routeDir));
              }
              npc.routeIndex = nextIdx;
            } else {
              const step = Math.min(dist, npc.speed * stepDt);
              const nx = npc.x + (tx / dist) * step;
              const ny = npc.y + (ty / dist) * step;
              if (!this.collision || !this.collision.containsBuilding(nx, ny)) {
                npc.x = nx;
                npc.y = ny;
                npc.heading = Math.atan2(tx, ty);
              }
            }
          }
        }
        npc.nearPlayer = false;
        continue;
      }

      if (this._outdoorVisible) visCount++;
      const near = enabled && distPlayer < 5.6;
      npc.nearPlayer = near;

      let speedNow = 0;
      if (npc.behavior === 'walk' && npc.route && npc.route.length >= 2) {
        if (npc.pauseTimer > 0) {
          npc.pauseTimer = Math.max(0, npc.pauseTimer - dt);
        } else if (distPlayer < 2.2) {
          // 靠近玩家主动停步微笑
          speedNow = 0;
        } else {
          const target = npc.route[npc.routeIndex];
          const tx = target[0] - npc.x;
          const ty = target[1] - npc.y;
          const dist = Math.hypot(tx, ty);
          if (dist < 1.2) {
            let nextIdx = npc.routeIndex + npc.routeDir;
            if (nextIdx >= npc.route.length || nextIdx < 0) {
              npc.routeDir *= -1;
              nextIdx = Math.max(0, Math.min(npc.route.length - 1, npc.routeIndex + npc.routeDir));
              npc.pauseTimer = 0.6 + this.rng() * 1.4;
            }
            npc.routeIndex = nextIdx;
          } else {
            const step = Math.min(dist, npc.speed * dt);
            const nx = npc.x + (tx / dist) * step;
            const ny = npc.y + (ty / dist) * step;
            // 仅在安全地面前进，避免意外穿进建筑
            if (!this.collision || !this.collision.containsBuilding(nx, ny)) {
              npc.x = nx;
              npc.y = ny;
              const targetHeading = Math.atan2(tx, ty);
              npc.heading += normalizeAngle(targetHeading - npc.heading) * Math.min(1, dt * 6);
              speedNow = npc.speed;
            } else {
              npc.routeDir *= -1;
              npc.routeIndex = Math.max(0, Math.min(npc.route.length - 1, npc.routeIndex + npc.routeDir));
            }
          }
        }
      }

      const gz = this.elevation?.sample(npc.x, npc.y, npc.z) ?? 0;
      npc.z = gz;
      npc.character.root.position.set(npc.x, npc.y, npc.z);
      npc.character.root.rotation.z = -npc.heading;

      // 靠近时平滑转头注视玩家
      if (near) {
        const angleToPlayer = Math.atan2(dx, dy);
        const rel = normalizeAngle(angleToPlayer - npc.heading);
        npc.character.setLookYaw(rel);
      } else {
        npc.character.setLookYaw(0);
      }

      // 42m~90m 中距动画每 3 帧更新一次
      if (distPlayer <= 42 || (this.frameTick % 3) === (i % 3)) {
        npc.character.animate(distPlayer <= 42 ? dt : dt * 3, {
          speed: speedNow,
          moving: speedNow > 0.15,
          running: false,
          onGround: true,
        });
      }

      if (near && camera && distPlayer < 5.5) {
        candidates.push({ npc, dist: distPlayer });
      }
    }
    this.visibleCount = visCount;

    // 投影最多 2 个最近 NPC 的对话气泡到屏幕空间
    if (candidates.length && camera) {
      candidates.sort((a, b) => a.dist - b.dist);
      for (const item of candidates.slice(0, 2)) {
        const { npc, dist } = item;
        this._projVec.set(npc.x, npc.y, npc.z + 1.96).project(camera);
        if (this._projVec.z < -1 || this._projVec.z > 1) continue;
        const sx = (this._projVec.x * 0.5 + 0.5) * viewportW;
        const sy = (-this._projVec.y * 0.5 + 0.5) * viewportH;
        if (sx < 60 || sx > viewportW - 60 || sy < 56 || sy > viewportH - 80) continue;
        this._activeBubbles.push({
          id: npc.id,
          text: npc.line,
          x: sx,
          y: sy,
          dist,
        });
      }
      // 双气泡防重叠错层避让：确保相邻聊天的两名 NPC 气泡互不遮挡截断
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

  getActiveBubbles() {
    return this._activeBubbles;
  }

  setVisible(visible) {
    this._outdoorVisible = Boolean(visible);
    for (const npc of this.npcs) {
      npc.character.root.visible = this._outdoorVisible;
    }
    if (!this._outdoorVisible) this.visibleCount = 0;
  }

  dispose() {
    for (const npc of this.npcs) {
      this.scene?.remove?.(npc.character.root);
      npc.character.dispose();
    }
    this.npcs = [];
  }
}
