/**
 * CHU-World Round 8 (U-16 / P2-31) 校园猫咪生态（56 只美化像素小猫）。
 * - 5 种模块级缓存像素毛色 CanvasTexture（橘猫虎斑 / 狸花条纹 / 奶牛双色 / 三花玳瑁 / 纯白布偶），严禁每猫新建贴图
 * - 造型升级：双层尖耳（外耳+粉嫩内耳）、彩色项圈与金铃铛、两节铰接摆尾（tailPivot + tailTipPivot）、部分幼猫比例（0.76x）
 * - 全部 56 处点位过建筑/水面/下沉天井三重安全校验，游荡同步避水与避天井
 * - 修复 72m 休眠分支冻结 bubbleTimer 问题，远离视野时气泡计时照常衰减
 */
import * as THREE from 'three';
import { CharacterGroup } from './stylizedCharacter.js';
import { isPointOnCorridorDeck } from '../world/mingyuanCorridorCurve.js';

const SHARED_CAT_BOX = new THREE.BoxGeometry(1, 1, 1);
const SHARED_NOSE_MAT = new THREE.MeshBasicMaterial({ color: 0xec8ea4 });
const SHARED_INNER_EAR_MAT = new THREE.MeshStandardMaterial({ color: 0xf4b6c2, roughness: 0.85 });
const SHARED_WHISKER_MAT = new THREE.MeshBasicMaterial({ color: 0x2b2724 });
const SHARED_EYE_GLINT_MAT = new THREE.MeshBasicMaterial({ color: 0xffffff });
const SHARED_BELL_MAT = new THREE.MeshStandardMaterial({ color: 0xf6c945, metalness: 0.55, roughness: 0.28, emissive: 0xd49b1a, emissiveIntensity: 0.22 });
const COLLAR_MATS = [
  new THREE.MeshStandardMaterial({ color: 0xd94b5a, roughness: 0.6 }),
  new THREE.MeshStandardMaterial({ color: 0x3b82c4, roughness: 0.6 }),
  new THREE.MeshStandardMaterial({ color: 0x3da36c, roughness: 0.6 }),
  new THREE.MeshStandardMaterial({ color: 0xe69530, roughness: 0.6 }),
];

const breedMatCache = new Map();
const coatTexCache = new Map();

function isInSunkenPitWorld(x, y) {
  const u = (x - (-1151.1)) * Math.cos(-0.27) - (y - 107.6) * Math.sin(-0.27);
  const v = (x - (-1151.1)) * Math.sin(-0.27) + (y - 107.6) * Math.cos(-0.27);
  if (u > -46.5 && u < -9.0 && v > -20.0 && v < 8.0) return true;
  if (u > -60.0 && u < -38.0 && v > -6.5 && v < 18.0) return true;
  return false;
}

export const CAT_BREEDS = Object.freeze([
  { id: 'orange', name: '大橘', body: 0xe69546, stripe: '#b85c1b', belly: '#fbf0dc', patch: 0xf7e6cf, ear: 0xd1762c, eye: 0x241d17 },
  { id: 'tabby',  name: '狸花', body: 0x8f7d69, stripe: '#43382e', belly: '#d8cfc4', patch: 0x4f4338, ear: 0x4f4338, eye: 0x385828 },
  { id: 'tuxedo', name: '奶牛', body: 0xf5f5f5, stripe: '#222429', belly: '#ffffff', patch: 0x28292d, ear: 0x28292d, eye: 0x252320 },
  { id: 'calico', name: '三花', body: 0xf8f3eb, stripe: '#d97e38', belly: '#fffaf2', patch: 0xd9833d, ear: 0x38322f, eye: 0x22201e },
  { id: 'white',  name: '纯白', body: 0xfcfaf6, stripe: '#e5ddd0', belly: '#ffffff', patch: 0xeadfce, ear: 0xecc8c4, eye: 0x3b78b8 },
]);

function createCoatCanvasTexture(breed) {
  if (coatTexCache.has(breed.id)) return coatTexCache.get(breed.id);
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const baseHex = `#${breed.body.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 32, 32);

  if (breed.id === 'orange' || breed.id === 'tabby') {
    // 虎斑/狸花条纹
    ctx.fillStyle = breed.stripe;
    for (let y = 3; y < 29; y += 6) {
      ctx.fillRect(2, y, 28, 2);
      ctx.fillRect(6, y + 2, 20, 1);
    }
    ctx.fillStyle = breed.belly;
    ctx.fillRect(0, 24, 32, 8);
  } else if (breed.id === 'tuxedo') {
    // 奶牛黑白不对称大块斑纹
    ctx.fillStyle = '#222429';
    ctx.fillRect(0, 0, 18, 16);
    ctx.fillRect(14, 12, 18, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(4, 22, 24, 10);
  } else if (breed.id === 'calico') {
    // 三花橘+黑玳瑁斑
    ctx.fillStyle = '#d97e38';
    ctx.fillRect(2, 2, 13, 13);
    ctx.fillRect(19, 14, 11, 10);
    ctx.fillStyle = '#2f2b29';
    ctx.fillRect(17, 2, 13, 11);
    ctx.fillRect(3, 16, 12, 10);
  } else {
    // 纯白柔光布偶浅奶油阴影
    ctx.fillStyle = '#efe7da';
    ctx.fillRect(0, 0, 32, 6);
    ctx.fillRect(10, 10, 12, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  coatTexCache.set(breed.id, tex);
  return tex;
}

function getBreedMaterials(breed) {
  let entry = breedMatCache.get(breed.id);
  if (!entry) {
    const coatTex = createCoatCanvasTexture(breed);
    entry = {
      body: new THREE.MeshStandardMaterial({
        color: coatTex ? 0xffffff : breed.body,
        map: coatTex ?? null,
        roughness: 0.84,
        emissive: breed.body,
        emissiveIntensity: 0.14,
      }),
      patch: new THREE.MeshStandardMaterial({ color: breed.patch, roughness: 0.85 }),
      ear: new THREE.MeshStandardMaterial({ color: breed.ear, roughness: 0.84 }),
      eye: new THREE.MeshBasicMaterial({ color: breed.eye }),
    };
    breedMatCache.set(breed.id, entry);
  }
  return entry;
}

export function getCatCoatCacheStats() {
  return { breeds: breedMatCache.size, textures: coatTexCache.size };
}

// 56 处全校安全点位（覆盖图书馆/明远/修远四区/鸿远/四大食堂/1951/宿舍区/运动场/校门/明德园）
const CAT_SPOTS = [
  // 中心图书馆与南广场 (6)
  ['图书馆大橘', -7.2, 32.0], ['台阶花花', 4.5, 65.5], ['南广场奶牛', 14.5, 24.0],
  ['图西林荫狸花', -32.0, 52.0], ['图东银杏小白', 34.0, 56.0], ['主轴草坪橘宝', 16.0, -38.0],
  // 明远湖与明远教学楼群 (8)
  ['创客咖啡橘', -118.2, -77.6], ['明远湖三花', -138.0, -83.5], ['折廊小白', -135.5, -108.0],
  ['八角亭狸花', -168.0, -116.5], ['明远 A 奶牛', -170.0, -28.0], ['明远 B 小橘', -154.0, -142.0],
  ['明远 C 狸花', -182.0, -162.0], ['明远 D 三花', -108.0, -150.0],
  // 修远一至四区重点补足 (12)
  ['修远中庭橘', -226.0, 74.0], ['修远三区花', -210.0, 22.0], ['修远一区奶牛', -246.0, 32.0],
  ['修远二区狸花', -268.0, 72.0], ['修远二区小白', -234.0, 96.0], ['修远四区大橘', -156.0, 128.0],
  ['修远四区三花', -182.0, 146.0], ['修远北廊狸花', -224.0, 142.0], ['修远西阶奶牛', -296.0, 44.0],
  ['修远林荫橘仔', -196.0, 58.0], ['明修连道花花', -172.0, 10.0], ['修远湖畔白猫', -282.0, -26.0],
  // 四大食堂外广场 (8)
  ['树蕙园大橘', 485.0, 38.0], ['树蕙园三花', 524.0, 40.5], ['滋兰苑狸花', -488.0, 52.0],
  ['滋兰苑小白', -516.0, 48.0], ['采芹苑橘胖', -886.0, 91.5], ['采芹苑奶牛', -908.0, 94.0],
  ['天行健大橘', 376.0, 384.0], ['天行健三花', 402.0, 388.0],
  // 1951 商业街与东区生活区 (6)
  ['1951 奶牛', 426.0, 312.0], ['1951 三花', 418.0, 352.0], ['1951 书吧橘猫', 432.0, 286.0],
  ['朝晖园狸花', 462.0, 185.0], ['朝晖操场小白', 536.0, 196.0], ['东区花坛橘仔', 452.0, 128.0],
  // 鸿渐园 21A/B 与西区公寓 (6)
  ['21A 橘猫', -1168.0, 108.5], ['21B 小白', -1178.0, 118.0], ['生活荟狸花', -1134.0, 114.0],
  ['鸿渐广场三花', -1120.0, 86.0], ['西区林荫奶牛', -960.0, 58.0], ['体育馆狸花', -1032.0, -98.0],
  // 鸿远教学区、北辰楼、彩虹桥与校门 (10)
  ['鸿远一区橘', -494.0, -70.0], ['鸿远二区白', -506.0, -152.0], ['鸿远中庭三花', -468.0, -108.0],
  ['北辰楼三花', 18.0, -158.0], ['北辰东侧奶牛', 56.0, -142.0], ['南门迎宾橘', 6.0, -212.0],
  ['东门大橘', 782.0, -40.0], ['东门花坛小白', 760.0, -64.0], ['彩虹桥畔狸花', -68.0, -184.0],
  ['明德园小三花', 216.0, -124.0],
];

const MEOW_LINES = [
  '喵呜～呼噜呼噜好舒服呀！',
  '喵～ 祝你这学期高数满绩不挂科！',
  '蹭蹭你的裤脚，今天有没有带猫粮？',
  '喵！晒太阳打盹最惬意啦～',
  '咕噜咕噜… 再摸一下下巴嘛！',
  '喵呜！快去明远湖边吹吹风吧～',
  '咪呜～ 铃铛响啦，今天也要开心呀！',
  '踩奶中… 呼噜呼噜，这太阳真暖和～',
];

function makeCatMesh(breed, index = 0) {
  const root = new CharacterGroup();
  const mats = getBreedMaterials(breed);
  const bodyMat = mats.body;
  const patchMat = mats.patch;
  const earMat = mats.ear;
  const eyeMat = mats.eye;
  const collarMat = COLLAR_MATS[index % COLLAR_MATS.length];
  const isKitten = index % 4 === 3;

  const box = (w, d, h, m) => {
    const mesh = new THREE.Mesh(SHARED_CAT_BOX, m);
    mesh.scale.set(w, d, h);
    return mesh;
  };

  const visual = new THREE.Group();
  if (isKitten) visual.scale.setScalar(0.76);
  root.add(visual);

  // 躯干与胸毛（脚底严格 z=0）
  const torso = box(0.22, 0.44, 0.20, bodyMat);
  torso.position.set(0, 0, 0.22);
  const chest = box(0.18, 0.12, 0.15, patchMat);
  chest.position.set(0, 0.18, 0.21);
  // 彩色项圈 + 金色小铃铛
  const collar = box(0.21, 0.06, 0.045, collarMat);
  collar.position.set(0, 0.21, 0.27);
  const bell = box(0.045, 0.045, 0.045, SHARED_BELL_MAT);
  bell.position.set(0, 0.245, 0.245);
  visual.add(torso, chest, collar, bell);

  // 头部 + 双层尖耳 + 高光像素眼 + 粉鼻 + 胡须
  const head = new THREE.Group();
  head.position.set(0, 0.24, 0.30);
  const skull = box(0.24, 0.22, 0.20, bodyMat);
  const muzzle = box(0.11, 0.05, 0.07, patchMat);
  muzzle.position.set(0, 0.115, -0.03);
  // 双层尖耳（阶梯外耳 + 粉嫩内耳）
  const earBaseL = box(0.07, 0.055, 0.06, earMat); earBaseL.position.set(-0.082, 0.015, 0.12);
  const earTipL  = box(0.045, 0.04, 0.05, earMat); earTipL.position.set(-0.088, 0.015, 0.165);
  const earInL   = box(0.038, 0.015, 0.048, SHARED_INNER_EAR_MAT); earInL.position.set(-0.082, 0.042, 0.128);
  const earBaseR = box(0.07, 0.055, 0.06, earMat); earBaseR.position.set(0.082, 0.015, 0.12);
  const earTipR  = box(0.045, 0.04, 0.05, earMat); earTipR.position.set(0.088, 0.015, 0.165);
  const earInR   = box(0.038, 0.015, 0.048, SHARED_INNER_EAR_MAT); earInR.position.set(0.082, 0.042, 0.128);

  const eyeL = box(0.042, 0.02, 0.042, eyeMat); eyeL.position.set(-0.058, 0.112, 0.022);
  const eyeR = box(0.042, 0.02, 0.042, eyeMat); eyeR.position.set(0.058, 0.112, 0.022);
  const glintL = box(0.014, 0.012, 0.014, SHARED_EYE_GLINT_MAT); glintL.position.set(-0.048, 0.12, 0.032);
  const glintR = box(0.014, 0.012, 0.014, SHARED_EYE_GLINT_MAT); glintR.position.set(0.068, 0.12, 0.032);
  const nose = box(0.036, 0.02, 0.024, SHARED_NOSE_MAT); nose.position.set(0, 0.136, -0.015);
  const whiskerL = box(0.07, 0.01, 0.01, SHARED_WHISKER_MAT); whiskerL.position.set(-0.115, 0.112, -0.028);
  const whiskerR = box(0.07, 0.01, 0.01, SHARED_WHISKER_MAT); whiskerR.position.set(0.115, 0.112, -0.028);
  head.add(skull, muzzle, earBaseL, earTipL, earInL, earBaseR, earTipR, earInR, eyeL, eyeR, glintL, glintR, nose, whiskerL, whiskerR);
  visual.add(head);

  // 四条小短腿 + 白色小爪尖
  const legs = [];
  for (const [lx, ly] of [[-0.072, 0.145], [0.072, 0.145], [-0.072, -0.145], [0.072, -0.145]]) {
    const legGrp = new THREE.Group();
    legGrp.position.set(lx, ly, 0.13);
    const upper = box(0.064, 0.064, 0.105, bodyMat);
    upper.position.set(0, 0, -0.0525);
    const paw = box(0.068, 0.078, 0.032, patchMat);
    paw.position.set(0, 0.008, -0.114);
    legGrp.add(upper, paw);
    visual.add(legGrp);
    legs.push(legGrp);
  }

  // 两节铰接摇摆尾巴（tailPivot + tailTipPivot）
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.22, 0.25);
  const tailBase = box(0.048, 0.048, 0.17, bodyMat);
  tailBase.position.set(0, -0.03, 0.085);
  tailBase.rotation.x = -0.32;
  tailPivot.add(tailBase);

  const tailTipPivot = new THREE.Group();
  tailTipPivot.position.set(0, -0.06, 0.165);
  const tailTip = box(0.042, 0.042, 0.15, patchMat);
  tailTip.position.set(0, -0.02, 0.075);
  tailTip.rotation.x = -0.22;
  tailTipPivot.add(tailTip);
  tailPivot.add(tailTipPivot);
  visual.add(tailPivot);

  return { root, visual, head, legs, tail: tailPivot, tailPivot, tailTipPivot, isKitten };
}

export class CampusCatManager {
  constructor(scene, collision, elevation) {
    this.scene = scene;
    this.collision = collision;
    this.elevation = elevation;
    this.cats = [];
    this._audioCtx = null;
    this._projVec = new THREE.Vector3();
    this._bubbles = [];
    this._time = 0;
    this._spawnAll();
  }

  _isPointSafeForCat(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (isInSunkenPitWorld(x, y)) return false;
    // #5：禁止小猫刷在明远折廊投影下方或栏杆夹缝内（拯救明远折廊柱脚小猫！）
    if (isPointOnCorridorDeck(x, y, 2.35)) return false;
    if (!this.collision) return true;
    if (this.collision.containsBuilding?.(x, y)) return false;
    if (this.collision.containsWater?.(x, y)) return false;
    if (!this.collision.isSafe?.(x, y, 0.55, { checkBushes: true, allowOutsideBoundary: true })) return false;
    if (this.collision.bvh?.ready) {
      const z = this.elevation?.sample?.(x, y, 0) ?? 0;
      const res = this.collision.bvh.resolveCapsule(x, y, z, 0.30, 0.75, { indoor: false });
      if (res?.hit && Math.hypot(res.x - x, res.y - y) > 0.14) return false;
    }
    return true;
  }

  _findSafeCatSpot(x, y) {
    const tooCloseToOther = (cx, cy) => this.cats.some(other => Math.hypot(other.x - cx, other.y - cy) < 1.8);
    if (this._isPointSafeForCat(x, y) && !tooCloseToOther(x, y)) return { x, y };
    for (let r = 1.0; r <= 24.0; r += 1.5) {
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2;
        const cx = x + Math.cos(ang) * r;
        const cy = y + Math.sin(ang) * r;
        if (this._isPointSafeForCat(cx, cy) && !tooCloseToOther(cx, cy)) return { x: cx, y: cy };
      }
    }
    const safe = this.collision?.findNearestSafeGround?.(x, y, 0.6);
    if (safe && this._isPointSafeForCat(safe.x, safe.y) && !tooCloseToOther(safe.x, safe.y)) return { x: safe.x, y: safe.y };
    return { x: -7.2 + this.cats.length * 0.45, y: 32.0 };
  }

  _spawnAll() {
    CAT_SPOTS.forEach(([label, x, y], i) => {
      const breed = CAT_BREEDS[i % CAT_BREEDS.length];
      const safe = this._findSafeCatSpot(x, y);
      const z = this.elevation?.sample?.(safe.x, safe.y, 0) ?? 0;
      const mesh = makeCatMesh(breed, i);
      const heading = (i * 1.37) % (Math.PI * 2);
      mesh.root.name = `校园猫咪 · ${label}`;
      mesh.root.position.set(safe.x, safe.y, z);
      mesh.root.rotation.z = -heading;
      this.scene?.add?.(mesh.root);

      this.cats.push({
        id: `cat-${i + 1}`,
        name: label,
        breed: breed.name,
        breedId: breed.id,
        isKitten: mesh.isKitten,
        x: safe.x,
        y: safe.y,
        z,
        homeX: safe.x,
        homeY: safe.y,
        heading,
        mesh,
        mode: i % 3 === 0 ? 'nap' : (i % 3 === 1 ? 'sit' : 'wander'),
        targetAngle: heading,
        hopTimer: 0,
        bubbleTimer: 0,
        bubbleText: '',
        wanderTimer: (i % 5) * 0.8 + 1.5,
      });
    });
  }

  playMeow() {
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
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(580, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.34);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  findNearestPettable(px, py, maxDistance = 2.6, pz = null, maxDz = 2.0) {
    let best = null;
    let bestDist = maxDistance;
    const checkZ = Number.isFinite(pz);
    for (const c of this.cats) {
      if (checkZ && Math.abs((c.z ?? 0) - pz) > maxDz) continue;
      const d = Math.hypot(c.x - px, c.y - py);
      if (d <= bestDist) {
        bestDist = d;
        best = { cat: c, distance: d };
      }
    }
    return best;
  }

  pet(cat) {
    if (!cat) return null;
    this.playMeow();
    cat.hopTimer = 0.5;
    cat.bubbleTimer = 2.8;
    cat.bubbleText = MEOW_LINES[Math.floor(Math.random() * MEOW_LINES.length)];
    return { name: cat.name, text: cat.bubbleText };
  }

  update(dt, playerPos, camera, viewportW = 1280, viewportH = 720, outdoor = true) {
    this._time += dt;
    this._bubbles.length = 0;

    for (let i = 0; i < this.cats.length; i++) {
      const c = this.cats[i];
      // 无论是否超过 72m 视距，始终先衰减气泡与跳跃计时器（修复 72m 休眠气泡永久冻结 bug）
      if (c.hopTimer > 0) c.hopTimer = Math.max(0, c.hopTimer - dt);
      if (c.bubbleTimer > 0) c.bubbleTimer = Math.max(0, c.bubbleTimer - dt);

      if (!outdoor || !playerPos) {
        c.mesh.root.visible = false;
        continue;
      }
      const dist = Math.hypot(playerPos.x - c.x, playerPos.y - c.y);
      const vis = dist < 72;
      c.mesh.root.visible = vis;
      if (!vis) continue;

      let moving = false;
      if (c.mode === 'wander' && dist > 2.0) {
        c.wanderTimer -= dt;
        if (c.wanderTimer <= 0) {
          c.wanderTimer = 2.2 + (i % 4) * 0.9;
          const dx = c.homeX - c.x;
          const dy = c.homeY - c.y;
          c.targetAngle = Math.hypot(dx, dy) > 4.5 ? Math.atan2(dx, dy) : Math.random() * Math.PI * 2;
        }
        const sp = c.isKitten ? 0.62 : 0.54;
        const nx = c.x + Math.sin(c.targetAngle) * sp * dt;
        const ny = c.y + Math.cos(c.targetAngle) * sp * dt;
        // P2-31：游荡严格校验非建筑、非水面、非下沉天井
        if (this._isPointSafeForCat(nx, ny)) {
          c.x = nx;
          c.y = ny;
          c.heading = c.targetAngle;
          moving = true;
        } else {
          // 遇到水边/墙边立即折返朝向家点
          c.targetAngle = Math.atan2(c.homeX - c.x, c.homeY - c.y) + (i % 2 === 0 ? 0.6 : -0.6);
          c.wanderTimer = 1.4;
        }
      }

      const gz = this.elevation?.sample?.(c.x, c.y, c.z) ?? 0;
      c.z = gz;
      const hopZ = c.hopTimer > 0 ? Math.sin((c.hopTimer / 0.5) * Math.PI) * 0.28 : 0;
      c.mesh.root.position.set(c.x, c.y, c.z + hopZ);
      c.mesh.root.rotation.z = -c.heading;

      // 两节尾巴按姿态自然相位差摆动
      const wagFreq = c.mode === 'nap' ? 1.4 : (c.mode === 'sit' ? 3.2 : 5.2);
      const wagAmp = c.mode === 'nap' ? 0.16 : 0.42;
      c.mesh.tailPivot.rotation.y = Math.sin(this._time * wagFreq + i) * wagAmp;
      c.mesh.tailTipPivot.rotation.y = Math.sin(this._time * wagFreq + i - 0.85) * (wagAmp * 0.85);
      c.mesh.head.rotation.z = c.mode === 'nap' ? 0.25 : Math.sin(this._time * 1.6 + i) * 0.12;
      const baseScale = c.isKitten ? 0.76 : 1.0;
      c.mesh.visual.scale.set(baseScale, baseScale, c.mode === 'nap' ? baseScale * 0.68 : baseScale);

      // 走动时四条小短腿轻快迈步
      const legSwing = moving ? Math.sin(this._time * 9.5 + i) * 0.35 : 0;
      if (c.mesh.legs?.length === 4) {
        c.mesh.legs[0].rotation.x = legSwing;
        c.mesh.legs[1].rotation.x = -legSwing;
        c.mesh.legs[2].rotation.x = -legSwing;
        c.mesh.legs[3].rotation.x = legSwing;
      }

      if (c.bubbleTimer > 0 && camera) {
        this._projVec.set(c.x, c.y, c.z + 0.72 + hopZ).project(camera);
        if (this._projVec.z >= -1 && this._projVec.z <= 1) {
          const sx = (this._projVec.x * 0.5 + 0.5) * viewportW;
          const sy = (-this._projVec.y * 0.5 + 0.5) * viewportH;
          this._bubbles.push({ id: c.id, text: `${c.name}：${c.bubbleText}`, x: sx, y: sy });
        }
      }
    }
    return this._bubbles;
  }

  dispose() {
    // 绝不销毁共享几何体 SHARED_CAT_BOX、共享材质与模块级毛色缓存贴图
    for (const c of this.cats) this.scene?.remove?.(c.mesh.root);
    this.cats = [];
    if (this._audioCtx) {
      try { this._audioCtx.close?.(); } catch { /* ignore */ }
      this._audioCtx = null;
    }
  }
}
