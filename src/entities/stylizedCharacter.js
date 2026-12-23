/**
 * Hi-CHD v3 HiBUAA 同款可爱方正像素风学生角色（精确 1.68m 真实校园身高，脚底 z = 0，面朝 +Y）。
 * - 极简高性能：全校主角 + 50 名 NPC 共享模块级单位 BoxGeometry / PlaneGeometry，单人仅 ~10 个 Mesh
 * - 清晰像素五官：独立 +Y 正面 32×32 NearestFilter 贴图，眼睛永远清晰亮晶晶（昼夜均可见）
 * - 4 款立体像素发型（short / side / ponytail / bob）与 4 套长大主题穿搭（含毕业学士服）
 * - 保留完整动画与对外 API：呼吸、摆臂行走、奔跑、跳跃/二段跳、骑车蹬踏、乘车坐姿、挥手、头部注视
 */
import * as THREE from 'three';
import { OUTFIT_PRESETS } from '../world/constants.js';

const OUTFIT_CONFIGS = {
  'changda-blue': {
    top: 0x2664dc, accent: 0xf4f7fb, inner: 0xffffff, pants: 0x334158, shoes: 0xf2f4f8, sole: 0x243a62,
    skin: 0xf8d7be, hair: 0x2d2420, hairStyle: 'short', backpack: 0x21499e, scarf: 0x5c96ff,
    cap: 0x2a3242, trim: 0x3b82f6, tassel: 0xf5cc4e,
    hasHood: true, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: true,
    pattern: 'varsity',
  },
  'autumn-knit': {
    top: 0xdccbb2, accent: 0xb76f43, inner: 0xfaf7f2, pants: 0x4f443b, shoes: 0xf4efe8, sole: 0x7c5c43,
    skin: 0xf8d9c0, hair: 0x433025, hairStyle: 'side', backpack: 0x8d5b3e, scarf: 0xb85c38,
    cap: 0x26211d, trim: 0xb85c38, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: true, hasScarf: true, hasGown: false, hasCap: false, hasBadge: false,
    pattern: 'knit',
  },
  'campus-sport': {
    top: 0x39a48a, accent: 0xf2f6f5, inner: 0xf8faf9, pants: 0x2e3945, shoes: 0xf6f8f8, sole: 0x257460,
    skin: 0xf6d4ba, hair: 0x28211e, hairStyle: 'ponytail', backpack: 0x2b4a4d, scarf: 0x52c4a6,
    cap: 0x223333, trim: 0x39a48a, tassel: 0xf5cc4e,
    hasHood: true, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false,
    pattern: 'sport',
  },
  graduate: {
    top: 0x3b4860, accent: 0x4b93ff, inner: 0xf8fafd, pants: 0x313c52, shoes: 0x2d3648, sole: 0x1f2634,
    skin: 0xf7d6bd, hair: 0x3d302a, hairStyle: 'short', backpack: 0x313c52, scarf: 0x4b93ff,
    cap: 0x37435a, trim: 0x52a0ff, tassel: 0xf8d45c,
    hasHood: false, hasBackpack: false, hasScarf: false, hasGown: true, hasCap: true, hasBadge: false,
    pattern: 'gown',
  },
};

// 全校共享单位几何体（禁止在单角色 dispose() 中销毁！）
const SHARED_BOX = new THREE.BoxGeometry(1, 1, 1);
const SHARED_PLANE = new THREE.PlaneGeometry(1, 1);

const faceTextureCache = new Map();
const torsoTextureCache = new Map();
let sharedShadowTexture = null;

function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function hexToCss(hex) {
  return `#${(hex >>> 0).toString(16).padStart(6, '0')}`;
}

function shadeHex(hex, factor) {
  const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((hex & 255) * factor)));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.78,
    metalness: opts.metalness ?? 0.02,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
}

function configurePixelTex(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 32×32 HiBUAA 风格清晰可爱像素正脸贴图（仅使用 fillRect/clearRect，兼容测试 mock）。
 * 坐标系：Canvas (0,0) 为左上，经 PlaneGeometry 旋转 (π/2, 0, π) 后严格映射至头顶 +Z、正前 +Y。
 */
function createPixelFaceTexture(skinHex = 0xf8d7be, hairHex = 0x2d2420, mood = 'smile') {
  const key = `pxface-${skinHex}-${hairHex}-${mood}`;
  if (faceTextureCache.has(key)) return faceTextureCache.get(key);
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 32, 32);

  // 肤色底色（与头方块无缝融合）
  ctx.fillStyle = hexToCss(skinHex);
  ctx.fillRect(0, 0, 32, 32);

  // 顶部淡淡刘海阴影与碎发边缘（严格停在 y <= 8，绝不遮眼睛）
  ctx.fillStyle = shadeHex(skinHex, 0.90);
  ctx.fillRect(0, 5, 32, 2);

  const hairCss = hexToCss(hairHex);
  const hairDark = shadeHex(hairHex, 0.78);
  ctx.fillStyle = hairCss;
  ctx.fillRect(0, 0, 32, 5);
  // 碎刘海小齿
  ctx.fillRect(0, 5, 4, 4);
  ctx.fillRect(4, 5, 3, 2);
  ctx.fillRect(10, 5, 5, 2);
  ctx.fillRect(17, 5, 4, 3);
  ctx.fillRect(24, 5, 4, 2);
  ctx.fillRect(28, 5, 4, 4);
  // 鬓角发丝
  ctx.fillStyle = hairDark;
  ctx.fillRect(0, 8, 2, 11);
  ctx.fillRect(30, 8, 2, 11);

  // 柔和眉毛（y = 10..11）
  ctx.fillStyle = shadeHex(hairHex, 0.85);
  ctx.fillRect(7, 10, 5, 2);
  ctx.fillRect(20, 10, 5, 2);

  // 清晰可爱的 HiBUAA 像素大眼（左 x=7..11, 右 x=20..24, y=13..18）
  for (const ex of [7, 20]) {
    // 眼眶微亮白边底
    ctx.fillStyle = '#fffdfa';
    ctx.fillRect(ex - 1, 13, 7, 6);
    // 深墨棕瞳孔
    ctx.fillStyle = '#201916';
    ctx.fillRect(ex, 13, 5, 6);
    // 上睫毛加深
    ctx.fillStyle = '#120e0d';
    ctx.fillRect(ex - 1, 12, 7, 2);
    // 下部暖棕反光
    ctx.fillStyle = '#6f4c3b';
    ctx.fillRect(ex + 1, 17, 3, 1);
    // 左上晶亮高光（2×2）
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ex + 1, 14, 2, 2);
    // 右下副高光（1×1）
    ctx.fillRect(ex + 4, 17, 1, 1);
  }

  // 可爱淡粉腮红（x=4..6 / 25..27, y=19..20）
  ctx.fillStyle = 'rgba(244, 132, 132, 0.48)';
  ctx.fillRect(4, 19, 3, 2);
  ctx.fillRect(25, 19, 3, 2);

  // 柔和像素鼻子高光
  ctx.fillStyle = shadeHex(skinHex, 0.88);
  ctx.fillRect(15, 20, 2, 1);

  // 暖笑像素嘴
  ctx.fillStyle = '#a84f49';
  if (mood === 'cheer') {
    ctx.fillRect(13, 23, 6, 3);
    ctx.fillStyle = '#e58882';
    ctx.fillRect(14, 24, 4, 2);
  } else {
    ctx.fillRect(13, 23, 1, 1);
    ctx.fillRect(14, 24, 4, 1);
    ctx.fillRect(18, 23, 1, 1);
  }

  const tex = configurePixelTex(canvas);
  faceTextureCache.set(key, tex);
  return tex;
}

/** 32×32 像素衣身贴图（正/背面区分细节，含蓝白棒球服/针织衫/运动服/学士服）。 */
function createPixelTorsoTexture(cfg, side = 'front') {
  const key = `pxtorso-${cfg.pattern}-${cfg.top}-${cfg.accent}-${cfg.inner}-${cfg.trim}-${side}`;
  if (torsoTextureCache.has(key)) return torsoTextureCache.get(key);
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const top = hexToCss(cfg.top);
  const topDark = shadeHex(cfg.top, 0.84);
  const topLight = shadeHex(cfg.top, 1.12);
  const accent = hexToCss(cfg.accent);
  const inner = hexToCss(cfg.inner);
  const trim = hexToCss(cfg.trim);

  ctx.fillStyle = top;
  ctx.fillRect(0, 0, 32, 32);

  // 两侧衣身明暗立体边
  ctx.fillStyle = topDark;
  ctx.fillRect(0, 0, 2, 32);
  ctx.fillRect(30, 0, 2, 32);
  ctx.fillRect(0, 29, 32, 3);

  if (cfg.pattern === 'gown') {
    // 毕业学士服：白衬衫领 + 工学蓝垂布 + 中央拉链门襟
    ctx.fillStyle = topDark;
    ctx.fillRect(15, 0, 2, 32);
    if (side === 'front') {
      ctx.fillStyle = inner;
      ctx.fillRect(11, 0, 10, 7);
      ctx.fillStyle = '#d62828';
      ctx.fillRect(15, 2, 2, 5); // 小领带
      ctx.fillStyle = trim;
      ctx.fillRect(8, 0, 3, 24);
      ctx.fillRect(21, 0, 3, 24);
      ctx.fillRect(10, 7, 12, 2);
      // 垂布亮边
      ctx.fillStyle = '#8cc2ff';
      ctx.fillRect(8, 0, 1, 24);
      ctx.fillRect(23, 0, 1, 24);
    } else {
      ctx.fillStyle = trim;
      ctx.fillRect(8, 0, 16, 11);
      ctx.fillStyle = '#8cc2ff';
      ctx.fillRect(8, 10, 16, 2);
    }
  } else if (cfg.pattern === 'knit') {
    // 渭水秋日针织衫：竖纹织法 + 内搭白领 + 菱格
    ctx.fillStyle = topLight;
    for (let x = 4; x < 28; x += 6) ctx.fillRect(x, 4, 2, 24);
    ctx.fillStyle = topDark;
    ctx.fillRect(0, 26, 32, 3);
    if (side === 'front') {
      ctx.fillStyle = inner;
      ctx.fillRect(10, 0, 12, 5);
      ctx.fillStyle = accent;
      ctx.fillRect(10, 5, 12, 2);
      // 小口袋
      ctx.fillStyle = topDark;
      ctx.fillRect(19, 14, 6, 6);
      ctx.fillStyle = accent;
      ctx.fillRect(19, 14, 6, 1);
    }
  } else if (cfg.pattern === 'sport') {
    // 春日运动夹克：斜拼白条 + 拉链 + 胸口条纹
    ctx.fillStyle = accent;
    ctx.fillRect(0, 12, 32, 4);
    ctx.fillStyle = topDark;
    ctx.fillRect(0, 26, 32, 3);
    if (side === 'front') {
      ctx.fillStyle = inner;
      ctx.fillRect(11, 0, 10, 4);
      ctx.fillStyle = '#dce6e3';
      ctx.fillRect(15, 4, 2, 28);
      ctx.fillStyle = topLight;
      ctx.fillRect(5, 8, 6, 2);
    }
  } else {
    // 长大蓝学院卫衣/棒球服：白领 + 白色下摆罗纹 + 正面拉链/口袋 + 胸口 CHD 像素徽标
    ctx.fillStyle = accent;
    ctx.fillRect(0, 26, 32, 3);
    ctx.fillStyle = '#184299';
    ctx.fillRect(0, 29, 32, 3);
    if (side === 'front') {
      // 白内搭 V 领
      ctx.fillStyle = inner;
      ctx.fillRect(10, 0, 12, 4);
      ctx.fillRect(12, 4, 8, 2);
      // 中央明线/拉链
      ctx.fillStyle = accent;
      ctx.fillRect(15, 6, 2, 20);
      // 左胸白色校徽方块
      ctx.fillStyle = '#f8fbff';
      ctx.fillRect(20, 9, 7, 5);
      ctx.fillStyle = '#1d56cc';
      ctx.fillRect(21, 10, 1, 3);
      ctx.fillRect(23, 10, 1, 3);
      ctx.fillRect(25, 10, 1, 3);
      // 袋鼠兜
      ctx.fillStyle = topDark;
      ctx.fillRect(6, 19, 8, 5);
      ctx.fillRect(18, 19, 8, 5);
      ctx.fillStyle = topLight;
      ctx.fillRect(6, 19, 8, 1);
      ctx.fillRect(18, 19, 8, 1);
    } else {
      // 背面简洁白横条
      ctx.fillStyle = accent;
      ctx.fillRect(8, 10, 16, 2);
      ctx.fillStyle = topLight;
      ctx.fillRect(10, 14, 12, 2);
    }
  }

  const tex = configurePixelTex(canvas);
  torsoTextureCache.set(key, tex);
  return tex;
}

function getSoftShadowTexture() {
  if (sharedShadowTexture) return sharedShadowTexture;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 64, 64);
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 28);
  g.addColorStop(0, 'rgba(12, 20, 36, 0.78)');
  g.addColorStop(0.55, 'rgba(12, 20, 36, 0.40)');
  g.addColorStop(1, 'rgba(12, 20, 36, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  sharedShadowTexture = new THREE.CanvasTexture(canvas);
  sharedShadowTexture.colorSpace = THREE.SRGBColorSpace;
  return sharedShadowTexture;
}

function makeBox(w, d, h, mat) {
  const m = new THREE.Mesh(SHARED_BOX, mat);
  m.scale.set(w, d, h);
  return m;
}

/**
 * 构建单个 HiBUAA 风格可爱方正像素学生实例（精确 1.68m 高，脚底严丝合缝贴合 z = 0，面朝 +Y）。
 */
export function createStylizedCharacter(initialConfig = {}) {
  const cfg = { ...OUTFIT_CONFIGS['changda-blue'], ...initialConfig };
  const mats = {
    top: makeMat(cfg.top, { roughness: 0.78, emissive: cfg.top, emissiveIntensity: 0.24 }),
    accent: makeMat(cfg.accent, { roughness: 0.78 }),
    inner: makeMat(cfg.inner, { roughness: 0.80 }),
    pants: makeMat(cfg.pants, { roughness: 0.80, emissive: cfg.pants, emissiveIntensity: 0.16 }),
    shoes: makeMat(cfg.shoes, { roughness: 0.70 }),
    sole: makeMat(cfg.sole, { roughness: 0.82 }),
    skin: makeMat(cfg.skin, { roughness: 0.76, emissive: cfg.skin, emissiveIntensity: 0.18 }),
    hair: makeMat(cfg.hair, { roughness: 0.82, emissive: cfg.hair, emissiveIntensity: 0.28 }),
    backpack: makeMat(cfg.backpack, { roughness: 0.78, emissive: cfg.backpack, emissiveIntensity: 0.18 }),
    scarf: makeMat(cfg.scarf, { roughness: 0.86 }),
    cap: makeMat(cfg.cap, { roughness: 0.68, emissive: cfg.cap, emissiveIntensity: 0.42 }),
    trim: makeMat(cfg.trim, { roughness: 0.65 }),
    tassel: makeMat(cfg.tassel, { roughness: 0.35, metalness: 0.18, emissive: cfg.tassel, emissiveIntensity: 0.68 }),
    face: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: createPixelFaceTexture(cfg.skin, cfg.hair, 'smile'),
      transparent: true,
      roughness: 0.72,
      emissive: 0xffffff,
      emissiveMap: createPixelFaceTexture(cfg.skin, cfg.hair, 'smile'),
      emissiveIntensity: 0.42,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    torsoFront: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: createPixelTorsoTexture(cfg, 'front'),
      roughness: 0.78,
      emissive: 0xffffff,
      emissiveMap: createPixelTorsoTexture(cfg, 'front'),
      emissiveIntensity: 0.24,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    torsoBack: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: createPixelTorsoTexture(cfg, 'back'),
      roughness: 0.78,
      emissive: 0xffffff,
      emissiveMap: createPixelTorsoTexture(cfg, 'back'),
      emissiveIntensity: 0.20,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  };

  const root = new THREE.Group();
  root.name = 'HiCHD 像素学生';
  const visual = new THREE.Group();
  root.add(visual);

  // 1. 双腿与方正像素鞋（髋部 z = 0.66，腿长 0.66 -> 脚底严格贴合 z = 0.000）
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  legL.position.set(-0.095, 0, 0.66);
  legR.position.set(0.095, 0, 0.66);
  visual.add(legL, legR);

  const knees = [];
  for (const leg of [legL, legR]) {
    const thigh = makeBox(0.165, 0.18, 0.34, mats.pants);
    thigh.position.set(0, 0, -0.17);
    leg.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, 0, -0.34);
    leg.add(knee);
    knees.push(knee);

    const shin = makeBox(0.16, 0.175, 0.21, mats.pants);
    shin.position.set(0, 0, -0.105);
    knee.add(shin);

    // 简洁方正运动鞋（鞋面 + 贴地深色鞋底，严格收在 z = -0.32m 即世界 z = 0）
    const shoeUpper = makeBox(0.168, 0.21, 0.075, mats.shoes);
    shoeUpper.position.set(0, 0.02, -0.2475);
    knee.add(shoeUpper);

    const shoeSole = makeBox(0.172, 0.216, 0.035, mats.sole);
    shoeSole.position.set(0, 0.02, -0.3025);
    knee.add(shoeSole);
  }
  const [kneeL, kneeR] = knees;

  // 2. 躯干（0.38 × 0.22 × 0.54，基准 z = 0.66 -> 顶 z = 1.20）
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0, 0.66);
  visual.add(upperBody);

  const torso = makeBox(0.38, 0.22, 0.54, mats.top);
  torso.position.set(0, 0, 0.27);
  upperBody.add(torso);

  // 正/背 32×32 像素衣身贴面（'ZXY' 顺序确保 +Y 法线朝正前、顶部 +Z、不倒立不镜像）
  const torsoFront = new THREE.Mesh(SHARED_PLANE, mats.torsoFront);
  torsoFront.scale.set(0.38, 0.54, 1);
  torsoFront.rotation.set(Math.PI / 2, 0, Math.PI, 'ZXY');
  torsoFront.position.set(0, 0.1115, 0.27);
  upperBody.add(torsoFront);

  const torsoBack = new THREE.Mesh(SHARED_PLANE, mats.torsoBack);
  torsoBack.scale.set(0.38, 0.54, 1);
  torsoBack.rotation.set(Math.PI / 2, 0, 0);
  torsoBack.position.set(0, -0.1115, 0.27);
  upperBody.add(torsoBack);

  // 围巾（秋日针织）
  const scarfGroup = new THREE.Group();
  const scarfCollar = makeBox(0.42, 0.26, 0.09, mats.scarf);
  scarfCollar.position.set(0, 0, 0.53);
  const scarfTail = makeBox(0.10, 0.05, 0.24, mats.scarf);
  scarfTail.position.set(0.08, 0.135, 0.39);
  scarfGroup.add(scarfCollar, scarfTail);
  upperBody.add(scarfGroup);

  // 像素双肩包（背侧 -Y，带小口袋和亮色拉链线）
  const backpackGroup = new THREE.Group();
  const packMain = makeBox(0.30, 0.12, 0.34, mats.backpack);
  packMain.position.set(0, -0.17, 0.29);
  const packZip = makeBox(0.24, 0.015, 0.025, mats.accent);
  packZip.position.set(0, -0.236, 0.25);
  backpackGroup.add(packMain, packZip);
  upperBody.add(backpackGroup);

  // 学士袍下摆（毕业穿搭专属）
  const gownGroup = new THREE.Group();
  const gownSkirt = makeBox(0.44, 0.26, 0.44, mats.top);
  gownSkirt.position.set(0, 0, -0.16);
  const gownTrimL = makeBox(0.06, 0.025, 0.42, mats.trim);
  gownTrimL.position.set(-0.085, 0.132, 0.29);
  const gownTrimR = gownTrimL.clone();
  gownTrimR.position.x = 0.085;
  gownGroup.add(gownSkirt, gownTrimL, gownTrimR);
  upperBody.add(gownGroup);

  // 3. 双臂（肩部 x = ±0.26, z = 0.52，上下段共用 SHARED_BOX）
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  armL.position.set(-0.26, 0, 0.52);
  armR.position.set(0.26, 0, 0.52);
  upperBody.add(armL, armR);

  const elbows = [];
  for (const arm of [armL, armR]) {
    const upperArm = makeBox(0.135, 0.16, 0.26, mats.top);
    upperArm.position.set(0, 0, -0.13);
    arm.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, 0, -0.26);
    arm.add(elbow);
    elbows.push(elbow);

    const forearm = makeBox(0.13, 0.155, 0.16, mats.accent);
    forearm.position.set(0, 0, -0.08);
    elbow.add(forearm);

    const hand = makeBox(0.125, 0.145, 0.09, mats.skin);
    hand.position.set(0, 0, -0.205);
    elbow.add(hand);
  }
  const [elbowL, elbowR] = elbows;

  // 4. HiBUAA 方正可爱像素头部（基准 z = 0.56 -> 世界 z = 1.22 .. 1.66，顶发 +0.02 = 精确 1.68m）
  const head = new THREE.Group();
  head.position.set(0, 0, 0.56);
  upperBody.add(head);

  const skull = makeBox(0.44, 0.44, 0.44, mats.skin);
  skull.position.set(0, 0, 0.22);
  head.add(skull);

  // 关键修复：独立正面 +Y 的 32×32 清晰像素脸（'ZXY' 顺序 -> 法线 +Y，顶部 +Z，不倒立不镜像）
  const faceOverlay = new THREE.Mesh(SHARED_PLANE, mats.face);
  faceOverlay.scale.set(0.44, 0.44, 1);
  faceOverlay.rotation.set(Math.PI / 2, 0, Math.PI, 'ZXY');
  faceOverlay.position.set(0, 0.222, 0.22);
  faceOverlay.name = '像素正脸';
  head.add(faceOverlay);

  // 4 款立体 3D 像素发型（前额刘海下沿严格留在 z >= 0.34，绝不遮挡像素大眼）
  const hairGroups = {};
  const buildHair = () => {
    const addBaseHair = group => {
      const topCap = makeBox(0.47, 0.47, 0.10, mats.hair);
      topCap.position.set(0, -0.005, 0.43);
      const backHair = makeBox(0.47, 0.11, 0.38, mats.hair);
      backHair.position.set(0, -0.195, 0.21);
      const sideL = makeBox(0.055, 0.34, 0.28, mats.hair);
      sideL.position.set(-0.215, -0.04, 0.26);
      const sideR = makeBox(0.055, 0.34, 0.28, mats.hair);
      sideR.position.set(0.215, -0.04, 0.26);
      group.add(topCap, backHair, sideL, sideR);
    };

    // short: 利落少年像素碎发
    const short = new THREE.Group();
    addBaseHair(short);
    const bangS1 = makeBox(0.16, 0.045, 0.06, mats.hair);
    bangS1.position.set(-0.12, 0.22, 0.39);
    const bangS2 = makeBox(0.16, 0.045, 0.05, mats.hair);
    bangS2.position.set(0.12, 0.22, 0.395);
    short.add(bangS1, bangS2);
    head.add(short);
    hairGroups.short = short;

    // side: 偏分学长/学姐像素发
    const side = new THREE.Group();
    addBaseHair(side);
    const bangL = makeBox(0.24, 0.05, 0.07, mats.hair);
    bangL.position.set(-0.08, 0.22, 0.39);
    const bangR = makeBox(0.14, 0.045, 0.05, mats.hair);
    bangR.position.set(0.14, 0.22, 0.40);
    side.add(bangL, bangR);
    head.add(side);
    hairGroups.side = side;

    // ponytail: 元气像素高马尾
    const ponytail = new THREE.Group();
    addBaseHair(ponytail);
    const bangP = makeBox(0.38, 0.045, 0.06, mats.hair);
    bangP.position.set(0, 0.22, 0.395);
    const tie = makeBox(0.14, 0.06, 0.06, mats.accent);
    tie.position.set(0, -0.265, 0.33);
    const tail = makeBox(0.14, 0.12, 0.26, mats.hair);
    tail.position.set(0, -0.32, 0.20);
    tail.rotation.x = 0.26;
    ponytail.add(bangP, tie, tail);
    head.add(ponytail);
    hairGroups.ponytail = ponytail;

    // bob: 乖巧齐肩短发
    const bob = new THREE.Group();
    addBaseHair(bob);
    const bangB = makeBox(0.40, 0.045, 0.06, mats.hair);
    bangB.position.set(0, 0.22, 0.395);
    const backLow = makeBox(0.48, 0.13, 0.18, mats.hair);
    backLow.position.set(0, -0.19, 0.06);
    bob.add(bangB, backLow);
    head.add(bob);
    hairGroups.bob = bob;
  };
  buildHair();

  // 学士帽与动态金色像素流苏（graduation 专属）
  const gradGroup = new THREE.Group();
  gradGroup.position.set(0, 0, 0.465);
  const capCrown = makeBox(0.36, 0.36, 0.07, mats.cap);
  const board = makeBox(0.54, 0.54, 0.036, mats.cap);
  board.rotation.z = Math.PI / 4;
  board.position.z = 0.045;
  const button = makeBox(0.055, 0.055, 0.03, mats.tassel);
  button.position.z = 0.072;
  const tasselPivot = new THREE.Group();
  tasselPivot.position.set(0.28, 0.20, 0.048);
  const tasselCordTop = makeBox(0.26, 0.032, 0.026, mats.tassel);
  tasselCordTop.position.set(-0.14, -0.09, 0.028);
  tasselCordTop.rotation.z = 0.62;
  const tasselCord = makeBox(0.036, 0.036, 0.25, mats.tassel);
  tasselCord.position.z = -0.115;
  const tasselTip = makeBox(0.082, 0.082, 0.095, mats.tassel);
  tasselTip.position.z = -0.26;
  tasselPivot.add(tasselCordTop, tasselCord, tasselTip);
  gradGroup.add(capCrown, board, button, tasselPivot);
  head.add(gradGroup);

  const applyConfig = next => {
    const p = { ...OUTFIT_CONFIGS['changda-blue'], ...next };
    mats.top.color.setHex(p.top);
    mats.top.emissive.setHex(p.top);
    mats.accent.color.setHex(p.accent);
    mats.inner.color.setHex(p.inner);
    mats.pants.color.setHex(p.pants);
    mats.pants.emissive.setHex(p.pants);
    mats.shoes.color.setHex(p.shoes);
    mats.sole.color.setHex(p.sole);
    mats.skin.color.setHex(p.skin);
    mats.skin.emissive.setHex(p.skin);
    mats.hair.color.setHex(p.hair);
    mats.hair.emissive.setHex(p.hair);
    mats.backpack.color.setHex(p.backpack);
    mats.backpack.emissive.setHex(p.backpack);
    mats.scarf.color.setHex(p.scarf);
    mats.cap.color.setHex(p.cap);
    mats.cap.emissive.setHex(p.cap);
    mats.trim.color.setHex(p.trim);
    mats.tassel.color.setHex(p.tassel);
    mats.tassel.emissive.setHex(p.tassel);

    const fTex = createPixelFaceTexture(p.skin, p.hair, p.mood || 'smile');
    if (fTex) {
      mats.face.map = fTex;
      mats.face.emissiveMap = fTex;
      mats.face.needsUpdate = true;
    }
    const tfTex = createPixelTorsoTexture(p, 'front');
    if (tfTex) {
      mats.torsoFront.map = tfTex;
      mats.torsoFront.emissiveMap = tfTex;
      mats.torsoFront.needsUpdate = true;
    }
    const tbTex = createPixelTorsoTexture(p, 'back');
    if (tbTex) {
      mats.torsoBack.map = tbTex;
      mats.torsoBack.emissiveMap = tbTex;
      mats.torsoBack.needsUpdate = true;
    }

    scarfGroup.visible = Boolean(p.hasScarf);
    backpackGroup.visible = Boolean(p.hasBackpack);
    gownGroup.visible = Boolean(p.hasGown);
    gradGroup.visible = Boolean(p.hasCap);

    const style = hairGroups[p.hairStyle] ? p.hairStyle : 'short';
    for (const [k, g] of Object.entries(hairGroups)) g.visible = k === style;
  };
  applyConfig(cfg);

  const state = {
    time: 0,
    phase: 0,
    lookYaw: 0,
    targetLookYaw: 0,
    waveTimer: 0,
  };

  const animate = (dt, anim = {}) => {
    state.time += dt;
    if (state.waveTimer > 0) state.waveTimer = Math.max(0, state.waveTimer - dt);

    const speed = Math.max(0, Number(anim.speed) || 0);
    const moving = Boolean(anim.moving) && speed > 0.16;
    const running = Boolean(anim.running) && speed > 5.0;
    const riding = Boolean(anim.riding);
    const seated = Boolean(anim.seated);
    const airborne = anim.onGround === false;
    const jumpCount = anim.jumpCount ?? 0;

    let legLTarget = 0, legRTarget = 0, kneeLTarget = 0, kneeRTarget = 0;
    let armLTarget = 0, armRTarget = 0, elbowLTarget = 0.06, elbowRTarget = 0.06;
    let armZTarget = 0.05, bodyLean = 0, bodyBob = 0;

    if (seated) {
      legLTarget = legRTarget = 1.32;
      kneeLTarget = kneeRTarget = -1.32;
      armLTarget = armRTarget = 0.42;
      elbowLTarget = elbowRTarget = 0.72;
      bodyBob = -0.10;
    } else if (riding) {
      const crank = anim.crankAngle ?? 0;
      legLTarget = 0.68 + Math.sin(crank) * 0.28;
      legRTarget = 0.68 - Math.sin(crank) * 0.28;
      kneeLTarget = -(0.86 + 0.22 * Math.max(0, Math.sin(crank)));
      kneeRTarget = -(0.86 + 0.22 * Math.max(0, -Math.sin(crank)));
      armLTarget = armRTarget = 1.08;
      elbowLTarget = elbowRTarget = 0.16;
      bodyLean = -0.14 - Math.min(0.08, speed * 0.008);
      bodyBob = Math.sin(state.time * 2.8) * 0.005;
    } else if (airborne) {
      const tuck = jumpCount >= 2 ? 0.56 : 0.38;
      legLTarget = tuck;
      legRTarget = tuck * 0.72;
      kneeLTarget = kneeRTarget = jumpCount >= 2 ? -0.95 : -0.72;
      armLTarget = armRTarget = -0.32;
      armZTarget = 0.45;
      bodyLean = jumpCount >= 2 ? -0.08 : -0.03;
    } else if (moving) {
      state.phase += dt * speed * (running ? 1.5 : 2.05);
      const motion = Math.min(1, speed / (running ? 7.2 : 4.6));
      const swing = (running ? 0.82 : 0.54) * motion;
      const s = Math.sin(state.phase);
      legLTarget = s * swing;
      legRTarget = -s * swing;
      kneeLTarget = -Math.max(0, -s) * (running ? 0.72 : 0.32) * motion;
      kneeRTarget = -Math.max(0, s) * (running ? 0.72 : 0.32) * motion;
      armLTarget = -s * swing * 0.76;
      armRTarget = s * swing * 0.76;
      elbowLTarget = elbowRTarget = running ? 0.58 : 0.16;
      bodyLean = -(running ? 0.11 : 0.04) * motion;
      bodyBob = Math.abs(Math.sin(state.phase * 2)) * (running ? 0.032 : 0.018);
    } else {
      bodyBob = Math.sin(state.time * 2.1) * 0.008;
      armLTarget = Math.sin(state.time * 1.45) * 0.025;
      armRTarget = -Math.sin(state.time * 1.45) * 0.025;
      if (state.waveTimer > 0) {
        armRTarget = 2.15 + Math.sin(state.time * 14) * 0.28;
        elbowRTarget = 0.22;
      }
    }

    const rate = riding ? 12 : airborne ? 13 : 16;
    legL.rotation.x = damp(legL.rotation.x, legLTarget, rate, dt);
    legR.rotation.x = damp(legR.rotation.x, legRTarget, rate, dt);
    kneeL.rotation.x = damp(kneeL.rotation.x, kneeLTarget, rate, dt);
    kneeR.rotation.x = damp(kneeR.rotation.x, kneeRTarget, rate, dt);
    armL.rotation.x = damp(armL.rotation.x, armLTarget, rate, dt);
    armR.rotation.x = damp(armR.rotation.x, armRTarget, rate, dt);
    armL.rotation.z = damp(armL.rotation.z, -armZTarget, rate * 0.8, dt);
    armR.rotation.z = damp(armR.rotation.z, armZTarget, rate * 0.8, dt);
    elbowL.rotation.x = damp(elbowL.rotation.x, elbowLTarget, rate, dt);
    elbowR.rotation.x = damp(elbowR.rotation.x, elbowRTarget, rate, dt);
    upperBody.rotation.x = damp(upperBody.rotation.x, bodyLean, 10, dt);
    upperBody.position.z = 0.66 + bodyBob;

    state.lookYaw = damp(state.lookYaw, state.targetLookYaw, 7.5, dt);
    head.rotation.z = -state.lookYaw;

    if (gradGroup.visible) {
      tasselPivot.rotation.y = Math.sin(state.time * 3.1) * 0.12 + (moving ? Math.sin(state.phase) * 0.12 : 0);
      tasselPivot.rotation.x = Math.sin(state.time * 2.5) * 0.06;
    }
  };

  const dispose = () => {
    // 绝不 dispose 共享几何体 SHARED_BOX / SHARED_PLANE 及全局缓存贴图
    for (const m of Object.values(mats)) m.dispose();
  };

  return {
    root,
    visual,
    head,
    upperBody,
    legL,
    legR,
    kneeL,
    kneeR,
    armL,
    armR,
    elbowL,
    elbowR,
    gradGroup,
    gownGroup,
    mats,
    applyConfig,
    animate,
    setLookYaw(yawOffset = 0) {
      state.targetLookYaw = Math.max(-0.96, Math.min(0.96, yawOffset));
    },
    triggerWave(duration = 1.6) {
      state.waveTimer = duration;
    },
    dispose,
  };
}

/** 主角封装（带贴地柔和接触阴影与 4 套长大穿搭预设）。 */
export class PlayerAvatar {
  constructor(scene) {
    this.scene = scene;
    this.outfitId = 'changda-blue';
    this.firstPersonHidden = false;
    this.riding = false;
    this.height = 1.68;
    this.character = createStylizedCharacter(OUTFIT_CONFIGS['changda-blue']);
    this.root = this.character.root;
    this.visual = this.character.visual;
    this.head = this.character.head;
    this.upperBody = this.character.upperBody;
    this.gradGroup = this.character.gradGroup;
    this.gownGroup = this.character.gownGroup;
    scene.add(this.root);

    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.96, 0.96),
      new THREE.MeshBasicMaterial({
        map: getSoftShadowTexture(),
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      }),
    );
    this.shadow.renderOrder = 4;
    this.shadow.name = '主角柔和投影';
    scene.add(this.shadow);
  }

  setOutfit(id) {
    const chosen = OUTFIT_CONFIGS[id] ? id : 'changda-blue';
    this.outfitId = chosen;
    this.character.applyConfig(OUTFIT_CONFIGS[chosen]);
    return chosen;
  }

  cycleOutfit() {
    const idx = OUTFIT_PRESETS.findIndex(o => o.id === this.outfitId);
    return this.setOutfit(OUTFIT_PRESETS[(idx + 1) % OUTFIT_PRESETS.length].id);
  }

  setFirstPerson(hidden) {
    this.firstPersonHidden = Boolean(hidden);
    this.root.visible = !this.firstPersonHidden;
    this.shadow.visible = !this.firstPersonHidden;
  }

  setTransform(x, y, z, heading, riding = false, lean = 0) {
    this.riding = riding;
    const h = heading ?? 0;
    const seatBack = riding ? -0.22 : 0;
    const seatLift = riding ? 0.08 : 0;
    this.root.position.set(
      x + Math.sin(h) * seatBack,
      y + Math.cos(h) * seatBack,
      z + seatLift,
    );
    this.root.rotation.z = -h;
    this.visual.rotation.y = riding ? (Number(lean) || 0) : 0;
  }

  setShadow(x, y, groundZ, height = 0) {
    if (this.firstPersonHidden) return;
    const s = Math.max(0.55, Math.min(1, 1 - height * 0.07));
    // 广场底层铺装实际位于 z≈0.11~0.13m，低海拔地面阴影略抬升以免被铺装盖住
    const shadowZ = groundZ < 0.05 ? groundZ + 0.145 : groundZ + 0.035;
    this.shadow.position.set(x, y, shadowZ);
    this.shadow.scale.set(s, s, 1);
    this.shadow.material.opacity = 0.68 * Math.max(0.25, 1 - height * 0.09);
  }

  update(dt, anim = {}) {
    this.character.animate(dt, anim);
  }

  dispose() {
    this.scene.remove(this.root, this.shadow);
    this.character.dispose();
    this.shadow.geometry.dispose();
    this.shadow.material.dispose();
  }
}

export { OUTFIT_CONFIGS, SHARED_BOX, SHARED_PLANE, createPixelFaceTexture };
