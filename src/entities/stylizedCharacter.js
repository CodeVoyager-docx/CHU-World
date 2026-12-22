/**
 * Hi-CHD v2 精致微圆角潮玩学生角色模型（精确 1.68m 真实校园身高）。
 * 彻底告别生硬方块砖头人：
 * - 圆润胶囊肢体 + 分层立体发型（短碎发/高马尾/齐肩发/偏分）
 * - 256×256 Canvas 绘制柔和五官表情贴图（高光亮瞳、自然微笑、微红腮红）
 * - 4 套长大主题学院穿搭 + 主角/全校 50 名动态 NPC 同源复用
 * - 支持待机呼吸、步行摆臂、奔跑前倾、跳跃/二段跳、骑单车蹬踏、乘车/挥手、头部注视转头
 */
import * as THREE from 'three';
import { OUTFIT_PRESETS } from '../world/constants.js';

const OUTFIT_CONFIGS = {
  'changda-blue': {
    top: 0x2664dc, accent: 0xf4f7fb, inner: 0xffffff, pants: 0x334158, shoes: 0xf2f4f8, sole: 0x2c3e5e,
    skin: 0xf6d0b4, hair: 0x382d29, hairStyle: 'short', backpack: 0x244da8, scarf: 0x5c96ff,
    cap: 0x2a3242, trim: 0x3b82f6, tassel: 0xf2c94c,
    hasHood: true, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: true,
  },
  'autumn-knit': {
    top: 0xdccbb2, accent: 0xb76f43, inner: 0xfaf7f2, pants: 0x4f443b, shoes: 0xf4efe8, sole: 0x7c5c43,
    skin: 0xf7d2b8, hair: 0x443025, hairStyle: 'side', backpack: 0x8d5b3e, scarf: 0xb85c38,
    cap: 0x26211d, trim: 0xb85c38, tassel: 0xf2c94c,
    hasHood: false, hasBackpack: true, hasScarf: true, hasGown: false, hasCap: false, hasBadge: false,
  },
  'campus-sport': {
    top: 0x3da68b, accent: 0xeef3f2, inner: 0xf8faf9, pants: 0x313b47, shoes: 0xf6f8f8, sole: 0x2b7a66,
    skin: 0xf4cfb2, hair: 0x2b2421, hairStyle: 'ponytail', backpack: 0x2c4b4e, scarf: 0x52c4a6,
    cap: 0x223333, trim: 0x3da68b, tassel: 0xf2c94c,
    hasHood: true, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false,
  },
  graduate: {
    top: 0x3b4860, accent: 0x4b93ff, inner: 0xf8fafd, pants: 0x313c52, shoes: 0x2d3648, sole: 0x222938,
    skin: 0xf5cfb3, hair: 0x4b3b34, hairStyle: 'short', backpack: 0x313c52, scarf: 0x4b93ff,
    cap: 0x37435a, trim: 0x52a0ff, tassel: 0xf8d45c,
    hasHood: false, hasBackpack: false, hasScarf: false, hasGown: true, hasCap: true, hasBadge: false,
  },
};

const faceTextureCache = new Map();
const badgeTextureCache = new Map();
let sharedShadowTexture = null;

function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.72,
    metalness: opts.metalness ?? 0.03,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
}

function createFaceTexture(mood = 'smile', skinHex = 0xf6d0b4) {
  const key = `${mood}-${skinHex}`;
  if (faceTextureCache.has(key)) return faceTextureCache.get(key);
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 256, 256);

  // 柔和腮红
  for (const cx of [74, 182]) {
    const blush = ctx.createRadialGradient(cx, 152, 2, cx, 152, 26);
    blush.addColorStop(0, 'rgba(244, 128, 122, 0.42)');
    blush.addColorStop(1, 'rgba(244, 128, 122, 0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.arc(cx, 152, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  // 柔和眉毛
  ctx.strokeStyle = '#3b2e28';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(74, 98);
  ctx.quadraticCurveTo(92, 90, 108, 97);
  ctx.moveTo(148, 97);
  ctx.quadraticCurveTo(164, 90, 182, 98);
  ctx.stroke();

  // 灵动亮瞳（深暖棕 + 白色星点高光）
  for (const cx of [91, 165]) {
    ctx.fillStyle = '#241c1a';
    ctx.beginPath();
    ctx.ellipse(cx, 124, 12.5, 16.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 瞳孔下方暖色反光弧
    ctx.fillStyle = 'rgba(138, 98, 82, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, 132, 7.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 主高光
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 4.5, 117.5, 4.4, 0, Math.PI * 2);
    ctx.fill();
    // 副高光
    ctx.beginPath();
    ctx.arc(cx + 4.2, 127.5, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 小巧鼻头高光
  ctx.fillStyle = 'rgba(220, 158, 132, 0.42)';
  ctx.beginPath();
  ctx.ellipse(128, 144, 5, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 微笑嘴巴
  ctx.strokeStyle = '#9c4e48';
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  if (mood === 'cheer') {
    ctx.arc(128, 160, 14, 0.15 * Math.PI, 0.85 * Math.PI);
  } else {
    ctx.moveTo(113, 166);
    ctx.quadraticCurveTo(128, 178, 143, 166);
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  faceTextureCache.set(key, tex);
  return tex;
}

function createChestBadgeTexture(text = 'CHD') {
  if (badgeTextureCache.has(text)) return badgeTextureCache.get(text);
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = 'rgba(248, 251, 255, 0.94)';
  ctx.beginPath();
  ctx.roundRect(10, 10, 140, 60, 20);
  ctx.fill();
  ctx.fillStyle = '#1d56cc';
  ctx.font = '800 34px -apple-system, "PingFang SC", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 80, 42);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  badgeTextureCache.set(text, tex);
  return tex;
}

function getSoftShadowTexture() {
  if (sharedShadowTexture) return sharedShadowTexture;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 58);
  g.addColorStop(0, 'rgba(18, 26, 40, 0.50)');
  g.addColorStop(0.55, 'rgba(18, 26, 40, 0.22)');
  g.addColorStop(1, 'rgba(18, 26, 40, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  sharedShadowTexture = new THREE.CanvasTexture(canvas);
  sharedShadowTexture.colorSpace = THREE.SRGBColorSpace;
  return sharedShadowTexture;
}

function makeCapsule(radius, length, mat) {
  const geo = new THREE.CapsuleGeometry(radius, length, 6, 12);
  // Three.js 胶囊体默认沿 Y 轴，旋至 Z-up
  geo.rotateX(Math.PI / 2);
  return new THREE.Mesh(geo, mat);
}

/**
 * 构建单个高颜值微圆角潮玩学生实例（精确 1.68m 高，脚底 z = 0，面朝 +Y）。
 */
export function createStylizedCharacter(initialConfig = {}) {
  const cfg = { ...OUTFIT_CONFIGS['changda-blue'], ...initialConfig };
  const mats = {
    top: makeMat(cfg.top, { roughness: 0.68, emissive: cfg.top, emissiveIntensity: 0.22 }),
    accent: makeMat(cfg.accent, { roughness: 0.68 }),
    inner: makeMat(cfg.inner, { roughness: 0.78 }),
    pants: makeMat(cfg.pants, { roughness: 0.74, emissive: cfg.pants, emissiveIntensity: 0.16 }),
    shoes: makeMat(cfg.shoes, { roughness: 0.56 }),
    sole: makeMat(cfg.sole, { roughness: 0.7 }),
    skin: makeMat(cfg.skin, { roughness: 0.70, emissive: cfg.skin, emissiveIntensity: 0.12 }),
    hair: makeMat(cfg.hair, { roughness: 0.70, emissive: cfg.hair, emissiveIntensity: 0.26 }),
    backpack: makeMat(cfg.backpack, { roughness: 0.68, emissive: cfg.backpack, emissiveIntensity: 0.16 }),
    scarf: makeMat(cfg.scarf, { roughness: 0.80 }),
    cap: makeMat(cfg.cap, { roughness: 0.62, emissive: cfg.cap, emissiveIntensity: 0.24 }),
    trim: makeMat(cfg.trim, { roughness: 0.56 }),
    tassel: makeMat(cfg.tassel, { roughness: 0.38, metalness: 0.25, emissive: cfg.tassel, emissiveIntensity: 0.12 }),
  };

  const root = new THREE.Group();
  root.name = 'HiCHD 潮玩学生';
  const visual = new THREE.Group();
  root.add(visual);

  // 1. 双腿与双色运动鞋（髋关节 z = 0.74m，总腿长 0.74m -> 脚底严格贴合 z = 0）
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  legL.position.set(-0.105, 0, 0.74);
  legR.position.set(0.105, 0, 0.74);
  visual.add(legL, legR);

  const knees = [];
  for (const [leg] of [[legL], [legR]]) {
    const thigh = makeCapsule(0.082, 0.20, mats.pants);
    thigh.position.set(0, 0, -0.17);
    leg.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, 0, -0.35);
    leg.add(knee);
    knees.push(knee);
    // 圆润膝盖连接球，消除胶囊屈膝缝隙
    const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), mats.pants);
    knee.add(kneeJoint);

    const shin = makeCapsule(0.072, 0.19, mats.pants);
    shin.position.set(0, 0, -0.16);
    knee.add(shin);

    // 双色运动鞋（厚底 + 圆润鞋面）
    const shoeUpper = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), mats.shoes);
    shoeUpper.scale.set(0.88, 1.38, 0.58);
    shoeUpper.position.set(0, 0.045, -0.33);
    knee.add(shoeUpper);

    const shoeSole = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.092, 0.045, 12), mats.sole);
    shoeSole.rotation.x = Math.PI / 2;
    shoeSole.scale.set(0.95, 1.38, 1);
    shoeSole.position.set(0, 0.042, -0.365);
    knee.add(shoeSole);
  }
  const [kneeL, kneeR] = knees;

  // 2. 躯干（微收圆角上身，底座 z = 0.74m）
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0, 0.74);
  visual.add(upperBody);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.185, 0.19, 8, 16), mats.top);
  torso.geometry.rotateX(Math.PI / 2);
  torso.scale.set(1.06, 0.76, 1.0);
  torso.position.set(0, 0, 0.25);
  upperBody.add(torso);

  // 白色内搭圆领
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.025, 8, 16), mats.inner);
  collar.position.set(0, 0.01, 0.455);
  upperBody.add(collar);

  // 连帽帽兜 + 抽绳
  const hoodGroup = new THREE.Group();
  const hoodBack = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), mats.top);
  hoodBack.scale.set(1.12, 0.78, 0.56);
  hoodBack.position.set(0, -0.095, 0.465);
  const drawL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 6), mats.accent);
  drawL.rotation.x = Math.PI / 2;
  drawL.position.set(-0.045, 0.142, 0.36);
  const drawR = drawL.clone();
  drawR.position.x = 0.045;
  hoodGroup.add(hoodBack, drawL, drawR);
  upperBody.add(hoodGroup);

  // 围巾（秋日针织穿搭专属）
  const scarfGroup = new THREE.Group();
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.042, 8, 18), mats.scarf);
  scarfRing.position.set(0, 0.01, 0.455);
  const scarfTail = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.16, 4, 8), mats.scarf);
  scarfTail.geometry.rotateX(Math.PI / 2);
  scarfTail.position.set(0.065, 0.14, 0.34);
  scarfTail.rotation.x = -0.15;
  scarfGroup.add(scarfRing, scarfTail);
  upperBody.add(scarfGroup);

  // 胸口精致 CHD 徽章
  const badgeTex = createChestBadgeTexture('CHD');
  const badgeMat = new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true, depthWrite: false });
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.085), badgeMat);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(0.06, 0.148, 0.31);
  // 翻转朝向 +Y 正前方
  badge.rotation.set(Math.PI / 2, Math.PI, 0);
  badge.scale.x = -1;
  upperBody.add(badge);

  // 圆润双肩包（带弧顶、前袋拉链与同色系精致装饰）
  const backpackGroup = new THREE.Group();
  const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.135, 0.31), mats.backpack);
  packBody.position.set(0, -0.175, 0.255);
  const packTop = new THREE.Mesh(new THREE.CylinderGeometry(0.067, 0.067, 0.28, 12), mats.backpack);
  packTop.rotation.z = Math.PI / 2;
  packTop.position.set(0, -0.175, 0.41);
  const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.04, 0.14), mats.backpack);
  packPocket.position.set(0, -0.245, 0.195);
  const packZip = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.012, 0.016), mats.accent);
  packZip.position.set(0, -0.266, 0.248);
  backpackGroup.add(packBody, packTop, packPocket, packZip);
  upperBody.add(backpackGroup);

  // 学士袍（毕业穿搭专属）
  const gownGroup = new THREE.Group();
  const gownSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.29, 0.72, 16), mats.top);
  gownSkirt.rotation.x = Math.PI / 2;
  gownSkirt.position.set(0, 0, -0.10);
  const stoleL = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.025, 0.56), mats.trim);
  stoleL.position.set(-0.085, 0.145, 0.18);
  const stoleR = stoleL.clone();
  stoleR.position.x = 0.085;
  const collarTrim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.03, 8, 18), mats.trim);
  collarTrim.position.set(0, 0, 0.44);
  gownGroup.add(gownSkirt, stoleL, stoleR, collarTrim);
  upperBody.add(gownGroup);

  // 3. 双臂与手掌
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  armL.position.set(-0.235, 0, 0.41);
  armR.position.set(0.235, 0, 0.41);
  upperBody.add(armL, armR);

  const elbows = [];
  for (const [arm] of [[armL], [armR]]) {
    const upperArm = makeCapsule(0.062, 0.15, mats.top);
    upperArm.position.set(0, 0, -0.11);
    arm.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, 0, -0.23);
    arm.add(elbow);
    elbows.push(elbow);
    // 圆润肩/肘连接球，消除挥臂关节缝隙
    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), mats.top);
    elbow.add(elbowJoint);

    const forearm = makeCapsule(0.056, 0.14, mats.top);
    forearm.position.set(0, 0, -0.105);
    elbow.add(forearm);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.05, 0.04, 10), mats.accent);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 0, -0.19);
    elbow.add(cuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), mats.skin);
    hand.position.set(0, 0, -0.235);
    elbow.add(hand);
  }
  const [elbowL, elbowR] = elbows;

  // 4. 头部（微圆角潮玩大眼表情，头顶精确落于 ~1.68m）
  const head = new THREE.Group();
  head.position.set(0, 0, 0.51);
  upperBody.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.09, 10), mats.skin);
  neck.rotation.x = Math.PI / 2;
  neck.position.set(0, 0, 0.01);
  head.add(neck);

  // 微圆润潮玩头颅（宽略大于深，侧面柔和）
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.205, 22, 18), mats.skin);
  skull.scale.set(1.04, 0.94, 0.98);
  skull.position.set(0, 0, 0.215);
  head.add(skull);

  // 可爱小耳朵
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), mats.skin);
    ear.scale.set(0.6, 0.85, 1.0);
    ear.position.set(side * 0.212, -0.015, 0.205);
    head.add(ear);
  }

  // 高清五官贴图曲面（微微贴合前脸曲面）
  const faceTex = createFaceTexture('smile', cfg.skin);
  const faceGeo = new THREE.SphereGeometry(0.2085, 20, 16, Math.PI * 0.24, Math.PI * 0.52, Math.PI * 0.22, Math.PI * 0.56);
  // SphereGeometry 默认以 -Z/+X 展开；旋转使弧面正对 +Y 脸部
  faceGeo.rotateY(-Math.PI / 2);
  faceGeo.rotateX(Math.PI / 2);
  const faceMat = new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, depthWrite: false });
  const faceOverlay = new THREE.Mesh(faceGeo, faceMat);
  faceOverlay.scale.set(1.04, 0.94, 0.98);
  faceOverlay.position.set(0, 0.002, 0.215);
  head.add(faceOverlay);

  // 4 种分层立体发型容器
  const hairGroups = {};
  const buildHair = () => {
    const baseCap = () => {
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.218, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
        mats.hair,
      );
      cap.rotation.x = Math.PI / 2 - 0.16;
      cap.scale.set(1.04, 1.02, 0.96);
      cap.position.set(0, -0.02, 0.232);
      return cap;
    };

    // short: 少年碎刘海短发
    const short = new THREE.Group();
    short.add(baseCap());
    for (const [bx, by, bz, rz] of [[-0.10, 0.165, 0.345, 0.25], [0.0, 0.185, 0.355, -0.05], [0.105, 0.16, 0.34, -0.3]]) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), mats.hair);
      tuft.scale.set(1.05, 0.62, 0.72);
      tuft.position.set(bx, by, bz);
      tuft.rotation.z = rz;
      short.add(tuft);
    }
    const napeShort = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 10), mats.hair);
    napeShort.scale.set(1.02, 0.62, 0.85);
    napeShort.position.set(0, -0.115, 0.18);
    short.add(napeShort);
    head.add(short);
    hairGroups.short = short;

    // side: 偏分微卷发
    const side = new THREE.Group();
    side.add(baseCap());
    const waveL = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), mats.hair);
    waveL.scale.set(1.2, 0.68, 0.76);
    waveL.position.set(-0.085, 0.165, 0.355);
    const waveR = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), mats.hair);
    waveR.scale.set(1.1, 0.65, 0.72);
    waveR.position.set(0.10, 0.155, 0.35);
    const sideL = makeCapsule(0.055, 0.14, mats.hair);
    sideL.position.set(-0.185, 0.01, 0.19);
    const sideR = makeCapsule(0.055, 0.14, mats.hair);
    sideR.position.set(0.185, 0.01, 0.19);
    const napeSide = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 10), mats.hair);
    napeSide.scale.set(1.04, 0.68, 0.92);
    napeSide.position.set(0, -0.12, 0.175);
    side.add(waveL, waveR, sideL, sideR, napeSide);
    head.add(side);
    hairGroups.side = side;

    // ponytail: 元气高马尾
    const ponytail = new THREE.Group();
    ponytail.add(baseCap());
    const bang = new THREE.Mesh(new THREE.SphereGeometry(0.10, 12, 8), mats.hair);
    bang.scale.set(1.65, 0.52, 0.62);
    bang.position.set(0, 0.168, 0.352);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.015, 6, 12), mats.accent);
    tie.rotation.x = Math.PI / 2 - 0.5;
    tie.position.set(0, -0.22, 0.31);
    const tail = makeCapsule(0.068, 0.18, mats.hair);
    tail.rotation.x = 0.55;
    tail.position.set(0, -0.28, 0.21);
    ponytail.add(bang, tie, tail);
    head.add(ponytail);
    hairGroups.ponytail = ponytail;

    // bob: 柔顺齐肩短发
    const bob = new THREE.Group();
    bob.add(baseCap());
    const bangB = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 8), mats.hair);
    bangB.scale.set(1.75, 0.52, 0.62);
    bangB.position.set(0, 0.165, 0.348);
    const bobBack = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.23, 0.27, 14), mats.hair);
    bobBack.rotation.x = Math.PI / 2;
    bobBack.scale.set(1.04, 0.72, 1.0);
    bobBack.position.set(0, -0.08, 0.12);
    bob.add(bangB, bobBack);
    head.add(bob);
    hairGroups.bob = bob;
  };
  buildHair();

  // 学士帽与动态金流苏
  const gradGroup = new THREE.Group();
  gradGroup.position.set(0, -0.015, 0.405);
  const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.19, 0.10, 16), mats.cap);
  capCrown.rotation.x = Math.PI / 2;
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.032), mats.cap);
  board.rotation.z = Math.PI / 4;
  board.position.z = 0.055;
  const button = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), mats.tassel);
  button.position.z = 0.078;
  const tasselPivot = new THREE.Group();
  tasselPivot.position.set(0.19, 0.08, 0.06);
  const tasselCord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6), mats.tassel);
  tasselCord.rotation.x = Math.PI / 2;
  tasselCord.position.z = -0.12;
  const tasselTip = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.085, 8), mats.tassel);
  tasselTip.rotation.x = Math.PI / 2;
  tasselTip.position.z = -0.255;
  tasselPivot.add(tasselCord, tasselTip);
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

    hoodGroup.visible = Boolean(p.hasHood);
    scarfGroup.visible = Boolean(p.hasScarf);
    backpackGroup.visible = Boolean(p.hasBackpack);
    gownGroup.visible = Boolean(p.hasGown);
    gradGroup.visible = Boolean(p.hasCap);
    badge.visible = Boolean(p.hasBadge);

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
    let armLTarget = 0, armRTarget = 0, elbowLTarget = 0.12, elbowRTarget = 0.12;
    let armZTarget = 0.08, bodyLean = 0, bodyBob = 0;
    let stretch = 1;

    if (seated) {
      legLTarget = legRTarget = 1.35;
      kneeLTarget = kneeRTarget = -1.35;
      armLTarget = armRTarget = 0.45;
      elbowLTarget = elbowRTarget = 0.85;
      armZTarget = 0.14;
      bodyLean = 0;
      bodyBob = -0.14;
    } else if (riding) {
      const crank = anim.crankAngle ?? 0;
      legLTarget = 0.72 + Math.sin(crank) * 0.30;
      legRTarget = 0.72 - Math.sin(crank) * 0.30;
      kneeLTarget = -(0.92 + 0.25 * Math.max(0, Math.sin(crank)));
      kneeRTarget = -(0.92 + 0.25 * Math.max(0, -Math.sin(crank)));
      armLTarget = armRTarget = 1.15;
      elbowLTarget = elbowRTarget = 0.22;
      armZTarget = 0.14;
      bodyLean = -0.16 - Math.min(0.08, speed * 0.009);
      bodyBob = Math.sin(state.time * 2.8) * 0.006;
    } else if (airborne) {
      const tuck = jumpCount >= 2 ? 0.68 : 0.48;
      legLTarget = tuck;
      legRTarget = tuck * 0.75;
      kneeLTarget = kneeRTarget = jumpCount >= 2 ? -1.18 : -0.92;
      armLTarget = armRTarget = -0.34;
      elbowLTarget = elbowRTarget = 0.38;
      armZTarget = 0.62;
      bodyLean = jumpCount >= 2 ? -0.1 : -0.04;
      stretch = 1 + Math.max(-0.03, Math.min(0.06, (anim.vz ?? 0) * 0.01));
    } else if (moving) {
      state.phase += dt * speed * (running ? 1.45 : 1.92);
      const motion = Math.min(1, speed / (running ? 7.2 : 4.6));
      const swing = (running ? 0.85 : 0.56) * motion;
      const s = Math.sin(state.phase);
      legLTarget = s * swing;
      legRTarget = -s * swing;
      kneeLTarget = -Math.max(0, -s) * (running ? 0.98 : 0.48) * motion;
      kneeRTarget = -Math.max(0, s) * (running ? 0.98 : 0.48) * motion;
      armLTarget = -s * swing * 0.72;
      armRTarget = s * swing * 0.72;
      elbowLTarget = elbowRTarget = running ? 0.78 : 0.26;
      armZTarget = 0.08;
      bodyLean = -(running ? 0.14 : 0.05) * motion;
      bodyBob = Math.abs(Math.sin(state.phase * 2)) * (running ? 0.042 : 0.022) - 0.012;
    } else {
      bodyBob = Math.sin(state.time * 2.1) * 0.01;
      armLTarget = Math.sin(state.time * 1.45) * 0.03;
      armRTarget = -Math.sin(state.time * 1.45) * 0.03;
      if (state.waveTimer > 0) {
        armRTarget = 2.15 + Math.sin(state.time * 14) * 0.28;
        elbowRTarget = 0.35;
      }
    }

    const rate = riding ? 12 : airborne ? 13 : 15;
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
    upperBody.position.z = 0.74 + bodyBob;

    // 头部平滑注视
    state.lookYaw = damp(state.lookYaw, state.targetLookYaw, 7.5, dt);
    head.rotation.z = -state.lookYaw;

    visual.scale.z = damp(visual.scale.z, stretch, 14, dt);
    const inv = 1 / Math.sqrt(Math.max(0.5, visual.scale.z));
    visual.scale.x = damp(visual.scale.x, inv, 14, dt);
    visual.scale.y = damp(visual.scale.y, inv, 14, dt);

    if (gradGroup.visible) {
      tasselPivot.rotation.y = Math.sin(state.time * 3.1) * 0.12 + (moving ? Math.sin(state.phase) * 0.12 : 0);
      tasselPivot.rotation.x = Math.sin(state.time * 2.5) * 0.06;
    }
  };

  const dispose = () => {
    root.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
    });
    for (const m of Object.values(mats)) m.dispose();
    faceMat.dispose();
    badgeMat.dispose();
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

/** 主角封装（带柔和接触阴影盘与 4 套长大穿搭预设）。 */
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
      new THREE.PlaneGeometry(1.05, 1.05),
      new THREE.MeshBasicMaterial({
        map: getSoftShadowTexture(),
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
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
    this.shadow.position.set(x, y, groundZ + 0.032);
    this.shadow.scale.set(s, s, 1);
    this.shadow.material.opacity = 0.54 * Math.max(0.28, 1 - height * 0.09);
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

export { OUTFIT_CONFIGS };
