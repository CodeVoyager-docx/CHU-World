/**
 * CHU-World v3 HiBUAA 同款可爱方正像素风学生角色（精确 1.68m 真实校园身高，脚底 z = 0，面朝 +Y）。
 * - 极简高性能：全校主角 + 50 名 NPC 共享模块级单位 BoxGeometry / PlaneGeometry，单人仅 ~10 个 Mesh
 * - 清晰像素五官：独立 +Y 正面 32×32 NearestFilter 贴图，眼睛永远清晰亮晶晶（昼夜均可见）
 * - 4 款立体像素发型（short / side / ponytail / bob）与 4 套长大主题穿搭（含毕业学士服）
 * - 保留完整动画与对外 API：呼吸、摆臂行走、奔跑、跳跃/二段跳、骑车蹬踏、乘车坐姿、挥手、头部注视
 */
import * as THREE from 'three';
import { OUTFIT_PRESETS } from '../world/constants.js';

// Three.js 默认仍会递归更新隐藏子树。重新显示时按当前姿态更新整套骨骼。
export class CharacterGroup extends THREE.Group {
  updateMatrixWorld(force) {
    if (this.visible) super.updateMatrixWorld(force);
  }
}

const OUTFIT_CONFIGS = {
  // === 男生 10 套 ===
  'changda-blue': {
    top: 0x2664dc, accent: 0xf4f7fb, inner: 0xffffff, pants: 0x334158, shoes: 0xf2f4f8, sole: 0x243a62,
    skin: 0xf8d7be, hair: 0x2d2420, hairStyle: 'short', backpack: 0x21499e, scarf: 0x5c96ff,
    cap: 0x2a3242, trim: 0x3b82f6, tassel: 0xf5cc4e,
    hasHood: true, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: true, pattern: 'varsity',
  },
  'm-autumn-knit': {
    top: 0xdccbb2, accent: 0xb76f43, inner: 0xfaf7f2, pants: 0x4f443b, shoes: 0xf4efe8, sole: 0x7c5c43,
    skin: 0xf8d9c0, hair: 0x433025, hairStyle: 'side', backpack: 0x8d5b3e, scarf: 0xb85c38,
    cap: 0x26211d, trim: 0xb85c38, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: true, hasScarf: true, hasGown: false, hasCap: false, hasBadge: false, pattern: 'knit',
  },
  'm-denim': {
    top: 0x436a94, accent: 0xf2f5f9, inner: 0xffffff, pants: 0x2f3542, shoes: 0xf2f4f7, sole: 0x3d4f66,
    skin: 0xf8d7be, hair: 0x26211e, hairStyle: 'short', backpack: 0x594a3e, scarf: 0x94a3b8,
    cap: 0x2a3242, trim: 0x436a94, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false, pattern: 'sport',
  },
  'm-sport-navy': {
    top: 0x1d4070, accent: 0xf1f5f9, inner: 0xffffff, pants: 0x1e293b, shoes: 0xf8fafc, sole: 0x1d4ed8,
    skin: 0xf7d6bd, hair: 0x221d1a, hairStyle: 'short', backpack: 0x1e3a5f, scarf: 0x38bdf8,
    cap: 0x1e293b, trim: 0x38bdf8, tassel: 0xf5cc4e,
    hasHood: true, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false, pattern: 'sport',
  },
  'm-olive-cargo': {
    top: 0x596949, accent: 0xd9d2c5, inner: 0xf7f5f0, pants: 0x3f3c35, shoes: 0x544a41, sole: 0x2b2723,
    skin: 0xf6d4ba, hair: 0x2e2621, hairStyle: 'side', backpack: 0x3d4435, scarf: 0xa3a380,
    cap: 0x2e3528, trim: 0x6b7c59, tassel: 0xf5cc4e,
    hasHood: true, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false, pattern: 'varsity',
  },
  'm-charcoal-coat': {
    top: 0x4c535e, accent: 0xe2e8f0, inner: 0xfafafa, pants: 0x282c34, shoes: 0x2d2926, sole: 0x1a1816,
    skin: 0xf8d9c0, hair: 0x252220, hairStyle: 'side', backpack: 0x3b4048, scarf: 0x94a3b8,
    cap: 0x282c34, trim: 0x64748b, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: false, hasScarf: true, hasGown: false, hasCap: false, hasBadge: false, pattern: 'knit',
  },
  'm-white-shirt': {
    top: 0xf1f5f9, accent: 0xcbd5e1, inner: 0xffffff, pants: 0x334155, shoes: 0xf8fafc, sole: 0x475569,
    skin: 0xf8d7be, hair: 0x2b221e, hairStyle: 'short', backpack: 0x334155, scarf: 0x64748b,
    cap: 0x334155, trim: 0x3b82f6, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false, pattern: 'knit',
  },
  'm-burgundy': {
    top: 0x8a2c3c, accent: 0xf5ebe0, inner: 0xffffff, pants: 0x2d292c, shoes: 0xf2ede8, sole: 0x5c1a25,
    skin: 0xf7d6bd, hair: 0x261f1d, hairStyle: 'side', backpack: 0x4a2c2f, scarf: 0xd6ccc2,
    cap: 0x3b1f24, trim: 0xa63a4c, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false, pattern: 'knit',
  },
  'm-forest-hoodie': {
    top: 0x2d6a4f, accent: 0xe6f4ea, inner: 0xffffff, pants: 0x2f363c, shoes: 0xf4f6f5, sole: 0x1b4332,
    skin: 0xf6d4ba, hair: 0x241e1b, hairStyle: 'short', backpack: 0x1f3d30, scarf: 0x52b788,
    cap: 0x1b4332, trim: 0x40916c, tassel: 0xf5cc4e,
    hasHood: true, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false, pattern: 'varsity',
  },
  graduate: {
    top: 0x3b4860, accent: 0x4b93ff, inner: 0xf8fafd, pants: 0x313c52, shoes: 0x2d3648, sole: 0x1f2634,
    skin: 0xf7d6bd, hair: 0x3d302a, hairStyle: 'short', backpack: 0x313c52, scarf: 0x4b93ff,
    cap: 0x37435a, trim: 0x52a0ff, tassel: 0xf8d45c,
    hasHood: false, hasBackpack: false, hasScarf: false, hasGown: true, hasCap: true, hasBadge: false, pattern: 'gown',
  },
  // === 女生 10 套 ===
  'campus-sport': {
    top: 0x39a48a, accent: 0xf2f6f5, inner: 0xf8faf9, pants: 0x2e3945, shoes: 0xf6f8f8, sole: 0x257460,
    skin: 0xf6d4ba, hair: 0x28211e, hairStyle: 'ponytail', backpack: 0x2b4a4d, scarf: 0x52c4a6,
    cap: 0x223333, trim: 0x39a48a, tassel: 0xf5cc4e,
    hasHood: true, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false, pattern: 'sport',
  },
  'f-sakura-knit': {
    top: 0xeea4b8, accent: 0xfff5f7, inner: 0xffffff, pants: 0x5e5058, shoes: 0xfbf8f9, sole: 0xc9738c,
    skin: 0xfce0cc, hair: 0x3e2d26, hairStyle: 'bob', backpack: 0xb87687, scarf: 0xfad2df,
    cap: 0x4a353c, trim: 0xeea4b8, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false, pattern: 'knit',
  },
  'f-cream-coat': {
    top: 0xefe6d8, accent: 0xc8b296, inner: 0xffffff, pants: 0x6b5848, shoes: 0xf6f1ea, sole: 0x8d725b,
    skin: 0xfce0cc, hair: 0x473327, hairStyle: 'bob', backpack: 0x9c7f63, scarf: 0xd8b896,
    cap: 0x524236, trim: 0xc8b296, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: false, hasScarf: true, hasGown: false, hasCap: false, hasBadge: false, pattern: 'knit',
  },
  'f-sky-hoodie': {
    top: 0x5eb0f0, accent: 0xf4f9ff, inner: 0xffffff, pants: 0x3b485c, shoes: 0xf8fbff, sole: 0x2f7dc4,
    skin: 0xfbe0cb, hair: 0x302622, hairStyle: 'ponytail', backpack: 0x3b6ea5, scarf: 0x93c5fd,
    cap: 0x2a3f5c, trim: 0x5eb0f0, tassel: 0xf5cc4e,
    hasHood: true, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false, pattern: 'varsity',
  },
  'f-lavender': {
    top: 0xa78bfa, accent: 0xf5f3ff, inner: 0xffffff, pants: 0x454158, shoes: 0xfaf9ff, sole: 0x6d28d9,
    skin: 0xfce0cc, hair: 0x342824, hairStyle: 'ponytail', backpack: 0x6d5b97, scarf: 0xddd6fe,
    cap: 0x3f335c, trim: 0xa78bfa, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: true, hasScarf: true, hasGown: false, hasCap: false, hasBadge: false, pattern: 'knit',
  },
  'f-mustard': {
    top: 0xe6b544, accent: 0xfffaf0, inner: 0xffffff, pants: 0x4d4336, shoes: 0xfaf6ed, sole: 0x9c6e19,
    skin: 0xfbe0cb, hair: 0x3d2c22, hairStyle: 'bob', backpack: 0x8f6628, scarf: 0xf7e3a8,
    cap: 0x4f3d23, trim: 0xe6b544, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false, pattern: 'knit',
  },
  'f-denim-girl': {
    top: 0x6897c4, accent: 0xf8f9fa, inner: 0xffffff, pants: 0x344254, shoes: 0xf6f8fa, sole: 0x41698e,
    skin: 0xfce0cc, hair: 0x2f2521, hairStyle: 'ponytail', backpack: 0x8c6d53, scarf: 0xf1ece4,
    cap: 0x344254, trim: 0x6897c4, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: true, hasScarf: true, hasGown: false, hasCap: false, hasBadge: false, pattern: 'sport',
  },
  'f-cocoa': {
    top: 0x9c7353, accent: 0xf2e8de, inner: 0xfcfaf7, pants: 0x42352c, shoes: 0xf5efe9, sole: 0x664933,
    skin: 0xfbe0cb, hair: 0x33241d, hairStyle: 'bob', backpack: 0x61442e, scarf: 0xdcc5b0,
    cap: 0x3b2a1f, trim: 0x9c7353, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: true, hasScarf: true, hasGown: false, hasCap: false, hasBadge: false, pattern: 'knit',
  },
  'f-crimson-preppy': {
    top: 0xb83c4c, accent: 0xfff5f5, inner: 0xffffff, pants: 0x353238, shoes: 0xf7f2f2, sole: 0x731d28,
    skin: 0xfce0cc, hair: 0x2c2220, hairStyle: 'ponytail', backpack: 0x6e2b34, scarf: 0xf5d0d4,
    cap: 0x471d23, trim: 0xc94a58, tassel: 0xf5cc4e,
    hasHood: false, hasBackpack: true, hasScarf: false, hasGown: false, hasCap: false, hasBadge: true, pattern: 'varsity',
  },
  'f-graduate': {
    top: 0x3b4860, accent: 0x4b93ff, inner: 0xf8fafd, pants: 0x313c52, shoes: 0x2d3648, sole: 0x1f2634,
    skin: 0xfce0cc, hair: 0x332622, hairStyle: 'ponytail', backpack: 0x313c52, scarf: 0x4b93ff,
    cap: 0x37435a, trim: 0x52a0ff, tassel: 0xf8d45c,
    hasHood: false, hasBackpack: false, hasScarf: false, hasGown: true, hasCap: true, hasBadge: false, pattern: 'gown',
  },
  // === 隐藏彩蛋：屋顶解锁经典红蓝蜘蛛侠战衣 ===
  'spider-man': {
    top: 0xdc2626, accent: 0x1d4ed8, inner: 0x1d4ed8, pants: 0x1d4ed8, shoes: 0xdc2626, sole: 0x991b1b,
    skin: 0xdc2626, hair: 0xb91c1c, hairStyle: 'mask', backpack: 0x1d4ed8, scarf: 0xdc2626,
    cap: 0xdc2626, trim: 0x111827, tassel: 0xffffff, mood: 'spider',
    hasHood: false, hasBackpack: false, hasScarf: false, hasGown: false, hasCap: false, hasBadge: false, pattern: 'spider',
  },
  // === Round 4：校园通勤车（小白车）统一像素风司机装束 ===
  'shuttle-driver': {
    top: 0x1d4b82, accent: 0xdbeafe, inner: 0xf8fafc, pants: 0x1e293b, shoes: 0x181c22, sole: 0x0f172a,
    skin: 0xf5cfb2, hair: 0x241f1c, hairStyle: 'short', backpack: 0x1e293b, scarf: 0x38bdf8,
    cap: 0x163254, trim: 0xfbbf24, tassel: 0xfbbf24,
    hasHood: false, hasBackpack: false, hasScarf: false, hasGown: false, hasCap: false, hasDriverCap: true, hasBadge: true, pattern: 'varsity',
  },
};

// 全校共享单位几何体（禁止在单角色 dispose() 中销毁！）
const SHARED_BOX = new THREE.BoxGeometry(1, 1, 1);
const SHARED_PLANE = new THREE.PlaneGeometry(1, 1);

const faceTextureCache = new Map();
const torsoTextureCache = new Map();
const sharedSolidMatCache = new Map();
const sharedTexMatCache = new Map();
let sharedShadowTexture = null;
let sharedFlightRingTexture = null;

export const SEATED_HIP_HEIGHT = 0.42;

export function getSharedCharacterMaterialCount() {
  return sharedSolidMatCache.size + sharedTexMatCache.size;
}

function getSharedSolidMat(color, opts = {}) {
  const r = opts.roughness ?? 0.78;
  const m = opts.metalness ?? 0.05;
  const e = opts.emissive !== undefined ? opts.emissive : -1;
  const ei = opts.emissiveIntensity ?? 0;
  const key = `${color}|${r}|${m}|${e}|${ei}`;
  let mat = sharedSolidMatCache.get(key);
  if (!mat) {
    mat = makeMat(color, opts);
    sharedSolidMatCache.set(key, mat);
  }
  return mat;
}

function getSharedFaceMat(skin, hair, mood, hasGlasses) {
  const key = `face|${skin}|${hair}|${mood}|${hasGlasses ? 1 : 0}`;
  let mat = sharedTexMatCache.get(key);
  if (!mat) {
    const tex = createPixelFaceTexture(skin, hair, mood, hasGlasses);
    mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex,
      transparent: true,
      roughness: 0.72,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: 0.42,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    sharedTexMatCache.set(key, mat);
  }
  return mat;
}

function getSharedTorsoMat(cfg, side) {
  const tex = createPixelTorsoTexture(cfg, side);
  const key = `torso|${side}|${cfg.top}|${cfg.accent}|${cfg.inner}|${cfg.hasHood ? 1 : 0}|${cfg.hasGown ? 1 : 0}|${cfg.hasDriverCap ? 1 : 0}|${cfg.isSpiderMan ? 1 : 0}|${cfg.gender || 'm'}`;
  let mat = sharedTexMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex,
      roughness: 0.78,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: side === 'front' ? 0.24 : 0.20,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    sharedTexMatCache.set(key, mat);
  }
  return mat;
}

function getFlightRingTexture() {
  if (sharedFlightRingTexture) return sharedFlightRingTexture;
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;
  const ringR = 96;

  // 绘制柔和半透明彩虹渐变环（粉紫 -> 晴蓝 -> 青绿 -> 暖黄 -> 粉红）
  const stops = [
    [0.00, 'rgba(244, 114, 182, 0.85)'],
    [0.20, 'rgba(192, 132, 252, 0.82)'],
    [0.42, 'rgba(56, 189, 248, 0.88)'],
    [0.64, 'rgba(52, 211, 153, 0.84)'],
    [0.82, 'rgba(250, 204, 21, 0.80)'],
    [1.00, 'rgba(244, 114, 182, 0.85)'],
  ];
  const segs = 120;
  ctx.save();
  ctx.translate(cx, cy);
  const lerpColor = (t) => {
    const u = ((t % 1) + 1) % 1;
    let a = stops[0], b = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i++) {
      if (u >= stops[i][0] && u <= stops[i + 1][0]) {
        a = stops[i]; b = stops[i + 1];
        break;
      }
    }
    const span = Math.max(1e-5, b[0] - a[0]);
    const k = (u - a[0]) / span;
    const pa = a[1].match(/[\d.]+/g).map(Number);
    const pb = b[1].match(/[\d.]+/g).map(Number);
    const r = Math.round(pa[0] + (pb[0] - pa[0]) * k);
    const g = Math.round(pa[1] + (pb[1] - pa[1]) * k);
    const bl = Math.round(pa[2] + (pb[2] - pa[2]) * k);
    const al = (pa[3] + (pb[3] - pa[3]) * k).toFixed(3);
    return `rgba(${r},${g},${bl},${al})`;
  };
  for (let pass = 0; pass < 2; pass++) {
    ctx.lineWidth = pass === 0 ? 34 : 10;
    ctx.globalAlpha = pass === 0 ? 0.36 : 0.78;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1.35) / segs) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, a0, a1);
      ctx.strokeStyle = lerpColor(i / segs);
      ctx.stroke();
    }
  }
  ctx.restore();
  sharedFlightRingTexture = new THREE.CanvasTexture(canvas);
  sharedFlightRingTexture.colorSpace = THREE.SRGBColorSpace;
  return sharedFlightRingTexture;
}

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
function createPixelFaceTexture(skinHex = 0xf8d7be, hairHex = 0x2d2420, mood = 'smile', hasGlasses = false) {
  const key = `pxface-${skinHex}-${hairHex}-${mood}-${hasGlasses ? 'g' : 'n'}`;
  if (faceTextureCache.has(key)) return faceTextureCache.get(key);
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 32, 32);

  // 隐藏彩蛋：经典电影风红蓝蜘蛛侠面罩（全红蛛网纹 + 黑描边上挑白色大眼）
  if (mood === 'spider') {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, 32, 32);
    // 细黑蛛网放射线与横弧
    ctx.fillStyle = 'rgba(20, 12, 16, 0.58)';
    for (const x of [0, 7, 15, 24, 31]) ctx.fillRect(x, 0, 1, 32);
    for (const y of [4, 11, 18, 25]) ctx.fillRect(0, y, 32, 1);
    ctx.fillRect(0, 0, 32, 2);
    ctx.fillRect(0, 30, 32, 2);
    // 经典黑描边白色大眼（左右对称微上挑）
    const drawEye = (isRight) => {
      const ox = isRight ? 18 : 3;
      for (let row = 0; row < 10; row++) {
        const w = row < 2 ? 9 - row : (row < 6 ? 10 : Math.max(4, 10 - (row - 5) * 2));
        const bx = isRight ? (ox + (10 - w)) : ox;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(bx - 1, 9 + row, w + 2, 2);
      }
      for (let row = 1; row < 9; row++) {
        const w = row < 2 ? 7 : (row < 6 ? 8 : Math.max(3, 8 - (row - 5) * 2));
        const bx = isRight ? (ox + 1 + (8 - w)) : (ox + 1);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(bx, 9 + row, w, 1);
      }
    };
    drawEye(false);
    drawEye(true);
    const tex = configurePixelTex(canvas);
    faceTextureCache.set(key, tex);
    return tex;
  }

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

  // 清晰可爱的 HiBUAA 像素大眼（sleep 态绘制闭眼弯月睫毛，其余绘制亮晶晶大眼）
  if (mood === 'sleep') {
    for (const ex of [7, 20]) {
      // 柔和闭合眼线（向下微微弯曲的熟睡闭眼）
      ctx.fillStyle = '#201916';
      ctx.fillRect(ex - 1, 16, 2, 1);
      ctx.fillRect(ex + 1, 17, 3, 2);
      ctx.fillRect(ex + 4, 16, 2, 1);
      // 轻微上眼皮阴影
      ctx.fillStyle = shadeHex(skinHex, 0.86);
      ctx.fillRect(ex, 14, 5, 2);
    }
  } else {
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
  }

  // 可爱淡粉腮红（x=4..6 / 25..27, y=19..20）
  ctx.fillStyle = 'rgba(244, 132, 132, 0.48)';
  ctx.fillRect(4, 19, 3, 2);
  ctx.fillRect(25, 19, 3, 2);

  // 柔和像素鼻子高光
  ctx.fillStyle = shadeHex(skinHex, 0.88);
  ctx.fillRect(15, 20, 2, 1);

  // 教师专属像素眼镜框
  if (hasGlasses) {
    ctx.fillStyle = '#2d333b';
    // 左框
    ctx.fillRect(5, 11, 9, 1);
    ctx.fillRect(5, 19, 9, 1);
    ctx.fillRect(5, 11, 1, 9);
    ctx.fillRect(13, 11, 1, 9);
    // 右框
    ctx.fillRect(18, 11, 9, 1);
    ctx.fillRect(18, 19, 9, 1);
    ctx.fillRect(18, 11, 1, 9);
    ctx.fillRect(26, 11, 1, 9);
    // 鼻梁架
    ctx.fillRect(14, 14, 4, 1);
    ctx.fillRect(0, 14, 5, 1);
    ctx.fillRect(27, 14, 5, 1);
  }

  // 暖笑像素嘴（sleep 态为放松微张的熟睡小嘴）
  ctx.fillStyle = '#a84f49';
  if (mood === 'sleep') {
    ctx.fillRect(14, 23, 4, 2);
    ctx.fillStyle = '#e58882';
    ctx.fillRect(15, 24, 2, 1);
  } else if (mood === 'cheer') {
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

  if (cfg.pattern === 'spider') {
    // 经典红蓝蜘蛛侠战衣（红胸+黑蛛网+宝蓝侧腰+胸前黑蜘蛛/背后红蜘蛛）
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(6, 0, 20, 26);
    ctx.fillRect(0, 0, 32, 7);
    ctx.fillRect(0, 25, 32, 4);
    // 细黑蛛网纹
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    for (const x of [9, 15, 22]) ctx.fillRect(x, 0, 1, 25);
    for (const y of [4, 10, 16, 22]) ctx.fillRect(6, y, 20, 1);
    ctx.fillRect(0, 25, 32, 1);
    // 胸前黑色小蜘蛛 / 背后圆润亮红蜘蛛
    if (side === 'front') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(14, 11, 4, 6);
      ctx.fillRect(12, 10, 2, 2); ctx.fillRect(18, 10, 2, 2);
      ctx.fillRect(11, 13, 3, 1); ctx.fillRect(18, 13, 3, 1);
      ctx.fillRect(12, 16, 2, 2); ctx.fillRect(18, 16, 2, 2);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(13, 10, 6, 8);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(14, 11, 4, 6);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(10, 11, 3, 1); ctx.fillRect(19, 11, 3, 1);
      ctx.fillRect(10, 14, 3, 1); ctx.fillRect(19, 14, 3, 1);
      ctx.fillRect(10, 17, 3, 1); ctx.fillRect(19, 17, 3, 1);
    }
  } else if (cfg.pattern === 'gown') {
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

/** Round 7/8 Bugfix (#8)：将纯刚体同材质多盒部件合并为单一共享 BufferGeometry（逆转置法线安全，降 25,000+ 冗余场景节点）。 */
function buildMergedStaticBoxGeo(boxDefs) {
  const pos = [];
  const norm = [];
  const idx = [];
  const srcPos = SHARED_BOX.attributes.position;
  const srcNorm = SHARED_BOX.attributes.normal;
  const srcIdx = SHARED_BOX.index;
  const mat4 = new THREE.Matrix4();
  const nMat = new THREE.Matrix3();
  const q = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  let vBase = 0;

  for (let bi = 0; bi < boxDefs.length; bi++) {
    const [sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0] = boxDefs[bi];
    eul.set(rx, ry, rz);
    q.setFromEuler(eul);
    p.set(x, y, z);
    sc.set(sx, sy, sz);
    mat4.compose(p, q, sc);
    nMat.getNormalMatrix(mat4);
    for (let i = 0; i < srcPos.count; i++) {
      v.fromBufferAttribute(srcPos, i).applyMatrix4(mat4);
      pos.push(v.x, v.y, v.z);
      n.fromBufferAttribute(srcNorm, i).applyMatrix3(nMat).normalize();
      norm.push(n.x, n.y, n.z);
    }
    for (let i = 0; i < srcIdx.count; i++) {
      idx.push(vBase + srcIdx.getX(i));
    }
    vBase += srcPos.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

const BASE_HAIR_BOXES = [
  [0.47, 0.47, 0.10, 0, -0.005, 0.43],
  [0.47, 0.11, 0.38, 0, -0.195, 0.21],
  [0.055, 0.34, 0.28, -0.215, -0.04, 0.26],
  [0.055, 0.34, 0.28, 0.215, -0.04, 0.26],
];

const SHARED_HAIR_GEOS = Object.freeze({
  short: buildMergedStaticBoxGeo([...BASE_HAIR_BOXES, [0.16, 0.045, 0.06, -0.12, 0.22, 0.39], [0.16, 0.045, 0.05, 0.12, 0.22, 0.395]]),
  side: buildMergedStaticBoxGeo([...BASE_HAIR_BOXES, [0.24, 0.05, 0.07, -0.08, 0.22, 0.39], [0.14, 0.045, 0.05, 0.14, 0.22, 0.40]]),
  ponytail: buildMergedStaticBoxGeo([...BASE_HAIR_BOXES, [0.38, 0.045, 0.06, 0, 0.22, 0.395], [0.14, 0.12, 0.26, 0, -0.32, 0.20, 0.26, 0, 0]]),
  bob: buildMergedStaticBoxGeo([...BASE_HAIR_BOXES, [0.40, 0.045, 0.06, 0, 0.22, 0.395], [0.48, 0.13, 0.18, 0, -0.19, 0.06]]),
  mask: buildMergedStaticBoxGeo([[0.455, 0.455, 0.03, 0, 0, 0.445]]),
});
const SHARED_SCARF_GEO = buildMergedStaticBoxGeo([
  [0.42, 0.26, 0.09, 0, 0, 0.53],
  [0.10, 0.05, 0.24, 0.08, 0.135, 0.39],
]);

let sharedFarProxyGeo = null;
/** Round 7/8 Bugfix (#8)：Tier-2 远景（85–145m）单 Draw Call InstancedMesh 人形代理几何（1.68m 高，脚底贴 z=0）。 */
export function createFarNpcProxyGeometry() {
  if (sharedFarProxyGeo) return sharedFarProxyGeo;
  sharedFarProxyGeo = buildMergedStaticBoxGeo([
    [0.34, 0.18, 0.66, 0, 0, 0.33],   // 双腿简形
    [0.42, 0.24, 0.56, 0, 0, 0.94],   // 躯干与上衣
    [0.44, 0.44, 0.44, 0, 0, 1.44],   // 像素方块头
  ]);
  return sharedFarProxyGeo;
}

/**
 * 构建单个 HiBUAA 风格可爱方正像素学生实例（精确 1.68m 高，脚底严丝合缝贴合 z = 0，面朝 +Y）。
 */
const SHARED_PROP_MATS = Object.freeze({
  apronFront: new THREE.MeshStandardMaterial({ color: 0x2f2520, roughness: 0.88, metalness: 0.05 }),
  apronPocket: new THREE.MeshStandardMaterial({ color: 0x8d6342, roughness: 0.82, metalness: 0.05 }),
  handBook: new THREE.MeshStandardMaterial({ color: 0x2f5f9e, roughness: 0.65, metalness: 0.05 }),
  handCup: new THREE.MeshStandardMaterial({ color: 0xf5efe6, roughness: 0.5, metalness: 0.05 }),
  phoneBody: new THREE.MeshStandardMaterial({ color: 0x1f2530, roughness: 0.36, metalness: 0.4 }),
  phoneGlow: new THREE.MeshStandardMaterial({ color: 0x93d2ff, emissive: 0x67baff, emissiveIntensity: 0.9, roughness: 0.18, metalness: 0.05 }),
  bkCover: new THREE.MeshStandardMaterial({ color: 0x2b5f8f, roughness: 0.65, metalness: 0.05 }),
  bkPage: new THREE.MeshStandardMaterial({ color: 0xfaf7ef, roughness: 0.85, metalness: 0.05 }),
  lpBase: new THREE.MeshStandardMaterial({ color: 0x2f3540, roughness: 0.42, metalness: 0.35 }),
  lpScreen: new THREE.MeshStandardMaterial({ color: 0x1f2633, roughness: 0.35, metalness: 0.05 }),
  lpGlow: new THREE.MeshStandardMaterial({ color: 0x88c8ff, emissive: 0x6cb8ff, emissiveIntensity: 0.85, roughness: 0.2, metalness: 0.05 }),
  tbBody: new THREE.MeshStandardMaterial({ color: 0x252a33, roughness: 0.4, metalness: 0.05 }),
  tbScreen: new THREE.MeshStandardMaterial({ color: 0xbbe2ff, emissive: 0x86c5f4, emissiveIntensity: 0.65, roughness: 0.2, metalness: 0.05 }),
  trayBase: new THREE.MeshStandardMaterial({ color: 0xe7dfd1, roughness: 0.62, metalness: 0.05 }),
  bowlRim: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.05 }),
  riceTop: new THREE.MeshStandardMaterial({ color: 0xfcfaf2, roughness: 0.9, metalness: 0.05 }),
  dishA: new THREE.MeshStandardMaterial({ color: 0xd96b43, roughness: 0.65, metalness: 0.05 }),
  dishB: new THREE.MeshStandardMaterial({ color: 0x5d9960, roughness: 0.65, metalness: 0.05 }),
  chopstick: new THREE.MeshStandardMaterial({ color: 0x9a6b42, roughness: 0.72, metalness: 0.05 }),
  hpBand: new THREE.MeshStandardMaterial({ color: 0x232830, roughness: 0.45, metalness: 0.35 }),
  hpCup: new THREE.MeshStandardMaterial({ color: 0x3a485c, roughness: 0.38, metalness: 0.45 }),
  hpAccent: new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.05 }),
  mugCeramic: new THREE.MeshStandardMaterial({ color: 0xf4ead5, roughness: 0.42, metalness: 0.04 }),
  mugCoffee: new THREE.MeshStandardMaterial({ color: 0x5c3822, roughness: 0.35, metalness: 0.05 }),
  earbudCase: new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.28, metalness: 0.15 }),
  memoPaper: new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.85, metalness: 0.02 }),
  inkStroke: new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65, metalness: 0.02 }),
});

export function createStylizedCharacter(initialConfig = {}, options = {}) {
  const cfg = { ...OUTFIT_CONFIGS['changda-blue'], ...initialConfig };
  const useSharedMaterials = Boolean(options.sharedMaterials);
  const resolveSolid = (hex, opts) => (useSharedMaterials ? getSharedSolidMat(hex, opts) : makeMat(hex, opts));
  const buildMatsForCfg = (p) => {
    if (useSharedMaterials) {
      return {
        top: resolveSolid(p.top, { roughness: 0.78, emissive: p.top, emissiveIntensity: 0.24 }),
        accent: resolveSolid(p.accent, { roughness: 0.78 }),
        inner: resolveSolid(p.inner, { roughness: 0.80 }),
        pants: resolveSolid(p.pants, { roughness: 0.80, emissive: p.pants, emissiveIntensity: 0.16 }),
        shoes: resolveSolid(p.shoes, { roughness: 0.70 }),
        sole: resolveSolid(p.sole, { roughness: 0.82 }),
        skin: resolveSolid(p.skin, { roughness: 0.76, emissive: p.skin, emissiveIntensity: 0.18 }),
        hair: resolveSolid(p.hair, { roughness: 0.82, emissive: p.hair, emissiveIntensity: 0.28 }),
        backpack: resolveSolid(p.backpack, { roughness: 0.78, emissive: p.backpack, emissiveIntensity: 0.18 }),
        scarf: resolveSolid(p.scarf, { roughness: 0.86 }),
        cap: resolveSolid(p.cap, { roughness: 0.68, emissive: p.cap, emissiveIntensity: 0.42 }),
        trim: resolveSolid(p.trim, { roughness: 0.65 }),
        tassel: resolveSolid(p.tassel, { roughness: 0.35, metalness: 0.18, emissive: p.tassel, emissiveIntensity: 0.68 }),
        face: getSharedFaceMat(p.skin, p.hair, p.mood || 'smile', Boolean(p.hasGlasses)),
        torsoFront: getSharedTorsoMat(p, 'front'),
        torsoBack: getSharedTorsoMat(p, 'back'),
      };
    }
    const faceTex = createPixelFaceTexture(p.skin, p.hair, p.mood || 'smile', Boolean(p.hasGlasses));
    const tfTex = createPixelTorsoTexture(p, 'front');
    const tbTex = createPixelTorsoTexture(p, 'back');
    return {
      top: makeMat(p.top, { roughness: 0.78, emissive: p.top, emissiveIntensity: 0.24 }),
      accent: makeMat(p.accent, { roughness: 0.78 }),
      inner: makeMat(p.inner, { roughness: 0.80 }),
      pants: makeMat(p.pants, { roughness: 0.80, emissive: p.pants, emissiveIntensity: 0.16 }),
      shoes: makeMat(p.shoes, { roughness: 0.70 }),
      sole: makeMat(p.sole, { roughness: 0.82 }),
      skin: makeMat(p.skin, { roughness: 0.76, emissive: p.skin, emissiveIntensity: 0.18 }),
      hair: makeMat(p.hair, { roughness: 0.82, emissive: p.hair, emissiveIntensity: 0.28 }),
      backpack: makeMat(p.backpack, { roughness: 0.78, emissive: p.backpack, emissiveIntensity: 0.18 }),
      scarf: makeMat(p.scarf, { roughness: 0.86 }),
      cap: makeMat(p.cap, { roughness: 0.68, emissive: p.cap, emissiveIntensity: 0.42 }),
      trim: makeMat(p.trim, { roughness: 0.65 }),
      tassel: makeMat(p.tassel, { roughness: 0.35, metalness: 0.18, emissive: p.tassel, emissiveIntensity: 0.68 }),
      face: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: faceTex,
        transparent: true,
        roughness: 0.72,
        emissive: 0xffffff,
        emissiveMap: faceTex,
        emissiveIntensity: 0.42,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      torsoFront: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tfTex,
        roughness: 0.78,
        emissive: 0xffffff,
        emissiveMap: tfTex,
        emissiveIntensity: 0.24,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      torsoBack: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tbTex,
        roughness: 0.78,
        emissive: 0xffffff,
        emissiveMap: tbTex,
        emissiveIntensity: 0.20,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    };
  };
  const mats = buildMatsForCfg(cfg);

  const root = new CharacterGroup();
  root.name = 'CHU-World 像素学生';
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

  // 围巾（秋日针织，合批为单 Mesh）
  const scarfGroup = new THREE.Group();
  const scarfMerged = new THREE.Mesh(SHARED_SCARF_GEO, mats.scarf);
  scarfGroup.add(scarfMerged);
  upperBody.add(scarfGroup);

  // 咖啡师围裙，按店铺复用服装或道具材质
  const apronGroup = new THREE.Group();
  const apronFront = makeBox(0.32, 0.03, 0.42, cfg.hasBaseballCap ? mats.accent : SHARED_PROP_MATS.apronFront);
  apronFront.position.set(0, 0.122, 0.18);
  const apronPocket = makeBox(0.18, 0.02, 0.12, cfg.hasBaseballCap ? mats.cap : SHARED_PROP_MATS.apronPocket);
  apronPocket.position.set(0, 0.138, 0.14);
  apronGroup.add(apronFront, apronPocket);
  upperBody.add(apronGroup);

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

  // 手部小道具（书本/教案/咖啡杯/智能手机，全部复用共享材质防切层泄漏）
  const handPropBook = makeBox(0.14, 0.18, 0.05, SHARED_PROP_MATS.handBook);
  handPropBook.position.set(0, 0.07, -0.22);
  elbowL.add(handPropBook);
  const handPropCup = makeBox(0.075, 0.075, 0.12, SHARED_PROP_MATS.handCup);
  handPropCup.position.set(0, 0.05, -0.21);
  elbowR.add(handPropCup);

  const handPropPhone = new THREE.Group();
  const phoneBody = makeBox(0.085, 0.022, 0.155, SHARED_PROP_MATS.phoneBody);
  const phoneGlow = makeBox(0.068, 0.008, 0.128, SHARED_PROP_MATS.phoneGlow);
  phoneGlow.position.set(0, -0.013, 0);
  handPropPhone.add(phoneBody, phoneGlow);
  handPropPhone.position.set(0, 0.065, -0.215);
  handPropPhone.rotation.x = 0.25;
  handPropPhone.visible = false;
  elbowR.add(handPropPhone);

  // Round 7 (R7-EX4)：自习握笔写字中性笔（第三人称右手握笔，模块级共享几何/材质）
  const handPropPen = new THREE.Group();
  const hpBarrel = makeBox(0.022, 0.16, 0.022, SHARED_PROP_MATS.hpBand);
  const hpTip = makeBox(0.014, 0.032, 0.014, SHARED_PROP_MATS.hpAccent);
  hpTip.position.set(0, 0.092, 0);
  handPropPen.add(hpBarrel, hpTip);
  handPropPen.position.set(0, 0.07, -0.21);
  handPropPen.rotation.x = 0.52;
  handPropPen.visible = false;
  elbowR.add(handPropPen);

  // 桌前自习/用餐道具（翻开的课本与写字笔 / 发光笔记本电脑 / 高清斜立平板 / 食堂餐盘碗筷 / 暖色咖啡杯 / 耳机盒 / 侧边便签）
  const deskPropGroup = new THREE.Group();
  deskPropGroup.position.set(0, 0.48, 0.78);
  const propOpenBook = new THREE.Group();
  const bkCover = makeBox(0.44, 0.30, 0.024, SHARED_PROP_MATS.bkCover);
  const bkPageL = makeBox(0.195, 0.27, 0.030, SHARED_PROP_MATS.bkPage);
  bkPageL.position.set(-0.102, 0, 0.016);
  const bkPageR = bkPageL.clone();
  bkPageR.position.x = 0.102;
  // 纸面手写笔记横线（左页固定笔记 + 右页随书写逐步显现的蓝色笔迹）
  const rightInkLines = [];
  for (let li = 0; li < 5; li++) {
    const lnL = makeBox(0.145, 0.011, 0.004, SHARED_PROP_MATS.hpBand);
    lnL.position.set(-0.102, 0.09 - li * 0.042, 0.033);
    const lnR = makeBox(0.145, 0.011, 0.004, SHARED_PROP_MATS.inkStroke);
    lnR.position.set(0.102, 0.09 - li * 0.042, 0.033);
    propOpenBook.add(lnL, lnR);
    rightInkLines.push(lnR);
  }
  // 桌面动态写字笔（自习态在翻开笔记本纸面上往复书写）
  const propDeskPen = new THREE.Group();
  const dpBarrel = makeBox(0.018, 0.16, 0.018, SHARED_PROP_MATS.hpBand);
  const dpCap = makeBox(0.02, 0.036, 0.02, SHARED_PROP_MATS.hpAccent);
  dpCap.position.set(0, -0.068, 0);
  propDeskPen.add(dpBarrel, dpCap);
  propDeskPen.position.set(0.08, 0.02, 0.085);
  propDeskPen.rotation.set(0.68, 0.18, -0.45);
  propDeskPen.visible = false;
  propOpenBook.add(bkCover, bkPageL, bkPageR, propDeskPen);

  // 自习角落暖白马克杯
  const propStudyMug = new THREE.Group();
  const mugBody = makeBox(0.088, 0.088, 0.105, SHARED_PROP_MATS.mugCeramic);
  mugBody.position.set(0, 0, 0.0525);
  const mugTop = makeBox(0.072, 0.072, 0.008, SHARED_PROP_MATS.mugCoffee);
  mugTop.position.set(0, 0, 0.103);
  const mugHandle = makeBox(0.025, 0.02, 0.056, SHARED_PROP_MATS.mugCeramic);
  mugHandle.position.set(0.052, 0, 0.056);
  propStudyMug.add(mugBody, mugTop, mugHandle);
  propStudyMug.position.set(0.30, 0.05, 0);
  propStudyMug.visible = false;

  // 听歌角落白色耳机充电仓
  const propEarbudCase = new THREE.Group();
  const ebBox = makeBox(0.072, 0.052, 0.032, SHARED_PROP_MATS.earbudCase);
  ebBox.position.set(0, 0, 0.016);
  const ebLed = makeBox(0.012, 0.006, 0.006, SHARED_PROP_MATS.hpAccent);
  ebLed.position.set(0, -0.027, 0.018);
  propEarbudCase.add(ebBox, ebLed);
  propEarbudCase.position.set(-0.25, -0.04, 0);
  propEarbudCase.rotation.z = 0.24;
  propEarbudCase.visible = false;

  // 网课侧边黄色速记便签本 + 记笔记笔
  const propCourseMemo = new THREE.Group();
  const memoPad = makeBox(0.17, 0.22, 0.016, SHARED_PROP_MATS.memoPaper);
  memoPad.position.set(0, 0, 0.008);
  const memoLine1 = makeBox(0.12, 0.009, 0.003, SHARED_PROP_MATS.inkStroke);
  memoLine1.position.set(0, 0.05, 0.018);
  const memoLine2 = makeBox(0.10, 0.009, 0.003, SHARED_PROP_MATS.inkStroke);
  memoLine2.position.set(-0.01, 0.01, 0.018);
  const memoLine3 = makeBox(0.11, 0.009, 0.003, SHARED_PROP_MATS.inkStroke);
  memoLine3.position.set(0, -0.03, 0.018);
  propCourseMemo.add(memoPad, memoLine1, memoLine2, memoLine3);
  propCourseMemo.position.set(0.27, -0.04, 0);
  propCourseMemo.rotation.z = -0.14;
  propCourseMemo.visible = false;

  const propLaptop = new THREE.Group();
  const lpBase = makeBox(0.38, 0.26, 0.026, SHARED_PROP_MATS.lpBase);
  const lpScreen = makeBox(0.36, 0.022, 0.23, SHARED_PROP_MATS.lpScreen);
  lpScreen.position.set(0, 0.13, 0.115);
  lpScreen.rotation.x = -0.18;
  const lpGlow = makeBox(0.32, 0.012, 0.19, SHARED_PROP_MATS.lpGlow);
  lpGlow.position.set(0, 0.118, 0.118);
  lpGlow.rotation.x = -0.18;
  propLaptop.add(lpBase, lpScreen, lpGlow);

  // Round 7/8 Bugfix (#2)：放大清晰斜立平板（0.42×0.28m，55° 支架倾角，第一人称抬头/低头清晰直视高清画面）
  const propTablet = new THREE.Group();
  const tbTilt = 0.96; // ~55° 立式倾角，正对坐姿眼位
  const tbBody = makeBox(0.42, 0.27, 0.020, SHARED_PROP_MATS.tbBody);
  tbBody.rotation.x = tbTilt;
  const tbStand = makeBox(0.18, 0.14, 0.016, SHARED_PROP_MATS.lpBase);
  tbStand.position.set(0, 0.08, -0.045);
  tbStand.rotation.x = -0.52;
  let tabletCanvas = null;
  let tabletCtx = null;
  let tabletTexture = null;
  let tabletScreenMat = null;
  let tbScreen = null;
  if (options.enableLiveTablet && typeof document !== 'undefined') {
    tabletCanvas = document.createElement('canvas');
    tabletCanvas.width = 512;
    tabletCanvas.height = 320;
    tabletCtx = tabletCanvas.getContext('2d');
    if (tabletCtx) {
      tabletTexture = new THREE.CanvasTexture(tabletCanvas);
      tabletTexture.colorSpace = THREE.SRGBColorSpace;
      tabletScreenMat = new THREE.MeshBasicMaterial({ map: tabletTexture });
      tbScreen = new THREE.Mesh(SHARED_PLANE, tabletScreenMat);
      tbScreen.scale.set(0.382, 0.238, 1);
      tbScreen.position.set(0, -0.011, 0.008);
      tbScreen.rotation.set(tbTilt, 0, 0);
    }
  }
  if (!tbScreen) {
    tbScreen = makeBox(0.38, 0.235, 0.010, SHARED_PROP_MATS.tbScreen);
    tbScreen.position.set(0, -0.010, 0.007);
    tbScreen.rotation.x = tbTilt;
  }
  propTablet.add(tbBody, tbStand, tbScreen);
  propTablet.position.set(0, 0.05, 0.11);

  // Round 7/8 Bugfix (#2)：第一人称世界锚定前景双手与握笔组件（仅第一人称落座可见，第三人称严格隐藏防双臂！）
  const firstPersonSeatRig = new THREE.Group();
  firstPersonSeatRig.name = '第一人称落座前景双手';
  firstPersonSeatRig.visible = false;
  const fpArmL = new THREE.Group();
  const fpSleeveL = makeBox(0.105, 0.24, 0.095, mats.accent);
  fpSleeveL.position.set(0, -0.14, 0);
  const fpHandL = makeBox(0.095, 0.11, 0.072, mats.skin);
  fpHandL.position.set(0, 0.02, -0.008);
  fpArmL.add(fpSleeveL, fpHandL);
  fpArmL.position.set(-0.20, -0.14, 0.065);
  fpArmL.rotation.set(-0.18, 0, -0.26);

  const fpArmR = new THREE.Group();
  const fpSleeveR = makeBox(0.105, 0.24, 0.095, mats.accent);
  fpSleeveR.position.set(0, -0.14, 0);
  const fpHandR = makeBox(0.095, 0.11, 0.072, mats.skin);
  fpHandR.position.set(0, 0.02, -0.008);
  const fpPen = new THREE.Group();
  const fpPenBarrel = makeBox(0.016, 0.17, 0.016, SHARED_PROP_MATS.hpBand);
  const fpPenTip = makeBox(0.012, 0.032, 0.012, SHARED_PROP_MATS.hpAccent);
  fpPenTip.position.set(0, 0.095, 0);
  fpPen.add(fpPenBarrel, fpPenTip);
  fpPen.position.set(-0.025, 0.075, -0.015);
  fpPen.rotation.set(-0.62, 0, 0.42);
  fpArmR.add(fpSleeveR, fpHandR, fpPen);
  fpArmR.position.set(0.18, -0.12, 0.075);
  fpArmR.rotation.set(-0.22, 0, 0.30);
  firstPersonSeatRig.add(fpArmL, fpArmR);

  // U-18：落座常驻三件套（平板居中 + 左侧翻开书本 + 右侧手机）
  const propDeskPhone = new THREE.Group();
  const dpBody = makeBox(0.095, 0.165, 0.016, SHARED_PROP_MATS.phoneBody);
  const dpScreen = makeBox(0.08, 0.14, 0.006, SHARED_PROP_MATS.phoneGlow);
  dpScreen.position.set(0, 0, 0.010);
  propDeskPhone.add(dpBody, dpScreen);
  propDeskPhone.position.set(0.32, -0.02, 0.012);
  propDeskPhone.rotation.z = -0.22;
  propDeskPhone.visible = false;

  const propMealTray = new THREE.Group();
  const trayBase = makeBox(0.42, 0.28, 0.022, SHARED_PROP_MATS.trayBase);
  const bowlRim = makeBox(0.14, 0.14, 0.075, SHARED_PROP_MATS.bowlRim);
  bowlRim.position.set(-0.10, -0.02, 0.046);
  const riceTop = makeBox(0.11, 0.11, 0.022, SHARED_PROP_MATS.riceTop);
  riceTop.position.set(-0.10, -0.02, 0.088);
  const dishA = makeBox(0.13, 0.10, 0.04, SHARED_PROP_MATS.dishA);
  dishA.position.set(0.08, -0.04, 0.032);
  const dishB = makeBox(0.13, 0.10, 0.04, SHARED_PROP_MATS.dishB);
  dishB.position.set(0.08, 0.06, 0.032);
  const chopstick = makeBox(0.18, 0.014, 0.014, SHARED_PROP_MATS.chopstick);
  chopstick.position.set(-0.02, 0.10, 0.022);
  chopstick.rotation.z = 0.18;
  propMealTray.add(trayBase, bowlRim, riceTop, dishA, dishB, chopstick);

  deskPropGroup.add(propOpenBook, propStudyMug, propEarbudCase, propCourseMemo, propLaptop, propTablet, propDeskPhone, propMealTray, firstPersonSeatRig);
  root.add(deskPropGroup);

  // 4. HiBUAA 方正可爱像素头部（基准 z = 0.56 -> 世界 z = 1.22 .. 1.66，顶发 +0.02 = 精确 1.68m）
  const head = new THREE.Group();
  head.position.set(0, 0, 0.56);
  upperBody.add(head);

  const skull = makeBox(0.44, 0.44, 0.44, mats.skin);
  skull.position.set(0, 0, 0.22);
  head.add(skull);

  // 关键修复：独立正面 +Y 的 32×32 清晰像素脸（'ZXY' 顺序 -> 法线 +Y，顶部 +Z，外凸 3mm 零 Z-fighting）
  const faceOverlay = new THREE.Mesh(SHARED_PLANE, mats.face);
  faceOverlay.scale.set(0.44, 0.44, 1);
  faceOverlay.rotation.set(Math.PI / 2, 0, Math.PI, 'ZXY');
  faceOverlay.position.set(0, 0.223, 0.22);
  faceOverlay.name = '像素正脸';
  head.add(faceOverlay);

// Round 7 (R7-EX3)：模块级共享熟睡动效几何与 Z 贴图缓存（全仓仅 1 份，500+ NPC 零冗余分配）
const SHARED_SNOT_BUBBLE_GEO = new THREE.SphereGeometry(0.058, 12, 10);
let sharedSleepZTexture = null;
function getSharedSleepZTexture() {
  if (sharedSleepZTexture) return sharedSleepZTexture;
  if (typeof document === 'undefined') return null;
  const zc = document.createElement('canvas');
  zc.width = 64; zc.height = 64;
  const zctx = zc.getContext('2d');
  if (!zctx) return null;
  zctx.clearRect?.(0, 0, 64, 64);
  zctx.font = '900 48px "Arial Rounded MT Bold", "PingFang SC", sans-serif';
  zctx.textAlign = 'center';
  zctx.textBaseline = 'middle';
  if (typeof zctx.strokeText === 'function') {
    zctx.lineWidth = 6;
    zctx.strokeStyle = 'rgba(30, 58, 138, 0.85)';
    zctx.strokeText('Z', 32, 34);
  }
  zctx.fillStyle = '#e0f2fe';
  zctx.fillText?.('Z', 32, 34);
  sharedSleepZTexture = new THREE.CanvasTexture(zc);
  sharedSleepZTexture.colorSpace = THREE.SRGBColorSpace;
  return sharedSleepZTexture;
}

  // Round 7 (R7-EX3)：第三人称真实睡觉动效组（仅主角或 enableSleepEffects 时构建，渐大上浮 ZZZ 精灵 + 鼻子周期性半透明气泡）
  const sleepEffectsGroup = new THREE.Group();
  sleepEffectsGroup.name = '熟睡动效组';
  sleepEffectsGroup.visible = false;
  const sleepZSprites = [];
  const sleepZMaterials = [];
  let snotBubbleMat = null;
  let snotBubble = null;
  if (options.enableSleepEffects === true || options.enableLiveTablet === true) {
    const sleepZTex = getSharedSleepZTexture();
    for (let zi = 0; zi < 3; zi++) {
      const smat = new THREE.SpriteMaterial({
        map: sleepZTex,
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      sleepZMaterials.push(smat);
      const sp = new THREE.Sprite(smat);
      sp.position.set(0.18, 0.28, 0.34);
      sp.scale.set(0.14, 0.14, 1);
      sleepEffectsGroup.add(sp);
      sleepZSprites.push({ sprite: sp, mat: smat, offset: zi / 3 });
    }
    snotBubbleMat = new THREE.MeshStandardMaterial({
      color: 0xbfe9ff,
      emissive: 0x7dd3fc,
      emissiveIntensity: 0.32,
      transparent: true,
      opacity: 0.68,
      roughness: 0.12,
      metalness: 0.08,
    });
    snotBubble = new THREE.Mesh(SHARED_SNOT_BUBBLE_GEO, snotBubbleMat);
    snotBubble.name = '熟睡鼻涕泡';
    snotBubble.position.set(0.02, 0.26, 0.155);
    sleepEffectsGroup.add(snotBubble);
  }
  head.add(sleepEffectsGroup);

  // Round 7/8 Bugfix (#8)：5 款立体像素发型合批为单 hairMesh + 可选发圈（每 NPC 减少 24 个节点与 5–6 次 Draw Call）
  const hairMesh = new THREE.Mesh(SHARED_HAIR_GEOS.short, mats.hair);
  hairMesh.name = '合批像素发型';
  const ponytailTie = makeBox(0.14, 0.06, 0.06, mats.accent);
  ponytailTie.position.set(0, -0.265, 0.33);
  ponytailTie.visible = false;
  head.add(hairMesh, ponytailTie);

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

  // 校车司机大檐帽（Round 4 统一像素风司机装束专属）
  const driverCapGroup = new THREE.Group();
  driverCapGroup.name = cfg.hasBaseballCap ? '店员棒球帽' : '司机大檐帽';
  driverCapGroup.position.set(0, 0, 0.45);
  const dCapTop = makeBox(0.48, 0.48, 0.09, mats.cap);
  dCapTop.position.set(0, -0.01, 0.045);
  const dCapBand = makeBox(0.49, 0.49, 0.03, mats.trim);
  dCapBand.position.set(0, -0.01, 0.005);
  const dCapVisor = makeBox(0.44, 0.18, 0.024, mats.shoes);
  dCapVisor.position.set(0, 0.28, -0.006);
  dCapVisor.rotation.x = 0.14;
  if (cfg.hasBaseballCap) {
    dCapTop.scale.set(0.44, 0.45, 0.115);
    dCapBand.visible = false;
    dCapVisor.material = mats.cap;
  }
  driverCapGroup.add(dCapTop, dCapBand, dCapVisor);
  driverCapGroup.visible = false;
  head.add(driverCapGroup);

  // 头戴式耳机（落座「听歌」模式专属：黑色磨砂头梁 + 银蓝耳罩，复用共享材质）
  const headphonesGroup = new THREE.Group();
  headphonesGroup.name = '头戴式耳机';
  const hpTop = makeBox(0.50, 0.08, 0.055, SHARED_PROP_MATS.hpBand);
  hpTop.position.set(0, 0.0, 0.485);
  const hpSideL = makeBox(0.045, 0.075, 0.28, SHARED_PROP_MATS.hpBand);
  hpSideL.position.set(-0.245, 0.0, 0.34);
  const hpSideR = hpSideL.clone();
  hpSideR.position.x = 0.245;
  const hpCupL = makeBox(0.075, 0.16, 0.17, SHARED_PROP_MATS.hpCup);
  hpCupL.position.set(-0.26, 0.0, 0.20);
  const hpCupR = hpCupL.clone();
  hpCupR.position.x = 0.26;
  const hpRingL = makeBox(0.018, 0.09, 0.09, SHARED_PROP_MATS.hpAccent);
  hpRingL.position.set(-0.302, 0.0, 0.20);
  const hpRingR = hpRingL.clone();
  hpRingR.position.x = 0.302;
  headphonesGroup.add(hpTop, hpSideL, hpSideR, hpCupL, hpCupR, hpRingL, hpRingR);
  headphonesGroup.visible = false;
  head.add(headphonesGroup);

  let currentFaceCfg = { skin: cfg.skin, hair: cfg.hair, mood: cfg.mood || 'smile', hasGlasses: Boolean(cfg.hasGlasses) };
  let isSleepEyesApplied = false;
  let savedBackpackBeforeSleep = null;
  let isFirstPersonMode = false;

  const applyConfig = next => {
    const p = { ...OUTFIT_CONFIGS['changda-blue'], ...next };
    currentFaceCfg = { skin: p.skin, hair: p.hair, mood: p.mood || 'smile', hasGlasses: Boolean(p.hasGlasses) };
    isSleepEyesApplied = false;
    if (useSharedMaterials) {
      const nextMats = buildMatsForCfg(p);
      const oldToNew = new Map();
      for (const [k, oldMat] of Object.entries(mats)) {
        if (nextMats[k] && nextMats[k] !== oldMat) {
          oldToNew.set(oldMat, nextMats[k]);
          mats[k] = nextMats[k];
        }
      }
      if (oldToNew.size) {
        root.traverse(obj => {
          if (obj.isMesh && oldToNew.has(obj.material)) {
            obj.material = oldToNew.get(obj.material);
          }
        });
      }
    } else {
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

      const fTex = createPixelFaceTexture(p.skin, p.hair, p.mood || 'smile', Boolean(p.hasGlasses));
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
    }

    scarfGroup.visible = Boolean(p.hasScarf);
    apronGroup.visible = Boolean(p.hasApron);
    backpackGroup.visible = Boolean(p.hasBackpack);
    gownGroup.visible = Boolean(p.hasGown);
    gradGroup.visible = Boolean(p.hasCap);
    driverCapGroup.visible = Boolean(p.hasDriverCap || p.hasBaseballCap);
    handPropBook.visible = p.propHand === 'book';
    handPropCup.visible = p.propHand === 'cup';
    handPropPhone.visible = p.propHand === 'phone';
    // P3-14：仅当参数显式传入 deskProp / hasHeadphones 时才重置落座道具，避免落座换装丢失平板与耳机
    if (next && Object.prototype.hasOwnProperty.call(next, 'deskProp')) {
      const isTrio = next.deskProp === 'studyTrio';
      propOpenBook.position.set(isTrio ? -0.34 : 0, isTrio ? -0.02 : 0, 0);
      propOpenBook.visible = next.deskProp === 'openBook' || isTrio;
      propLaptop.visible = next.deskProp === 'laptop';
      propTablet.visible = next.deskProp === 'tablet' || isTrio;
      propDeskPhone.visible = isTrio;
      propMealTray.visible = next.deskProp === 'mealTray';
      deskPropGroup.visible = Boolean(next.deskProp);
    }
    if (next && Object.prototype.hasOwnProperty.call(next, 'hasHeadphones')) {
      headphonesGroup.visible = Boolean(next.hasHeadphones);
    }

    const style = SHARED_HAIR_GEOS[p.hairStyle] ? p.hairStyle : 'short';
    hairMesh.geometry = SHARED_HAIR_GEOS[style];
    ponytailTie.visible = style === 'ponytail';
  };
  // 初始化落座桌面与耳机默认显隐
  propOpenBook.visible = cfg.deskProp === 'openBook' || cfg.deskProp === 'studyTrio';
  propLaptop.visible = cfg.deskProp === 'laptop';
  propTablet.visible = cfg.deskProp === 'tablet' || cfg.deskProp === 'studyTrio';
  propDeskPhone.visible = cfg.deskProp === 'studyTrio';
  propMealTray.visible = cfg.deskProp === 'mealTray';
  deskPropGroup.visible = Boolean(cfg.deskProp);
  headphonesGroup.visible = Boolean(cfg.hasHeadphones);
  applyConfig(cfg);

  const state = {
    time: 0,
    phase: Number(initialConfig.phaseOffset) || 0,
    lookYaw: 0,
    targetLookYaw: 0,
    waveTimer: 0,
  };

  // 飞行模式专属：彩虹半透明光环 + 绕环漂浮菱形晶体光点（仅主角 enableFlightAura===true 时按需创建）
  let flightAura = null;
  let ringGeo = null;
  let ringMat = null;
  let ringMesh = null;
  let innerRingGeo = null;
  let innerRingMat = null;
  let innerRingMesh = null;
  let gemGeo = null;
  let flightGems = [];

  if (options.enableFlightAura === true) {
    flightAura = new THREE.Group();
    flightAura.name = '飞行彩虹光环';
    flightAura.position.set(0, -0.02, 0.78);
    flightAura.visible = false;

    const ringTex = getFlightRingTexture();
    ringMat = new THREE.MeshBasicMaterial({
      map: ringTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    ringGeo = new THREE.PlaneGeometry(1.78, 1.78);
    ringMesh = new THREE.Mesh(ringGeo, ringMat);
    flightAura.add(ringMesh);

    // 内层细亮光环增强发光层次
    innerRingGeo = new THREE.RingGeometry(0.56, 0.61, 48);
    innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    innerRingMesh = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRingMesh.position.z = 0.015;
    flightAura.add(innerRingMesh);

    const gemColors = [0xfde047, 0x38bdf8, 0xfb923c, 0xc084fc, 0x4ade80];
    gemGeo = new THREE.OctahedronGeometry(0.062, 0);
    flightGems = gemColors.map((hex, i) => {
      const gMat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.94,
      });
      const gem = new THREE.Mesh(gemGeo, gMat);
      const angle = (i / gemColors.length) * Math.PI * 2;
      const radius = i % 2 === 0 ? 0.68 : 0.78;
      gem.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0.04);
      flightAura.add(gem);
      return { mesh: gem, mat: gMat, angle, radius, phase: i * 1.37 };
    });
    visual.add(flightAura);
  }

  const animate = (dt, anim = {}) => {
    state.time += dt;
    if (state.waveTimer > 0) state.waveTimer = Math.max(0, state.waveTimer - dt);

    const speed = Math.max(0, Number(anim.speed) || 0);
    const moving = Boolean(anim.moving) && speed > 0.14;
    const running = Boolean(anim.running) && speed > 4.2;
    const riding = Boolean(anim.riding);
    const seated = Boolean(anim.seated);
    const flying = Boolean(anim.flying);
    const webSwing = Boolean(anim.webSwing);
    const flyDir = Number(anim.flyDir) || 0;
    const airborne = anim.onGround === false;
    const jumpCount = anim.jumpCount ?? 0;
    const walkRefSpeed = Math.max(0.8, Number(anim.walkRefSpeed) || 5.4);
    const activityPose = anim.activityPose || null;
    const stance = (!riding && !seated && !flying && !webSwing && !airborne)
      ? (anim.stance === 'prone' ? 'prone' : anim.stance === 'crouch' ? 'crouch' : 'stand')
      : 'stand';

    let legLTarget = 0, legRTarget = 0, kneeLTarget = 0, kneeRTarget = 0;
    let armLTarget = 0, armRTarget = 0, elbowLTarget = 0.06, elbowRTarget = 0.06;
    let armZTarget = 0.05, armZLTarget = null, armZRTarget = null;
    let bodyLean = 0, bodyRoll = 0, bodyBob = 0;
    let visualPitchTarget = 0;
    let visualRollTarget = 0;
    let visualOffsetZ = 0;
    let visualOffsetY = 0;
    let headPitchTarget = 0;
    let swimHeadYaw = null;

    if (webSwing) {
      // 电影蜘蛛侠飞丝荡跃姿势：右手笔直前伸射丝、左手后甩平衡、身体大角度前倾俯冲、双腿错落屈膝！
      visualPitchTarget = -0.68;
      armRTarget = 1.68;
      elbowRTarget = 0.04;
      armLTarget = -0.65;
      elbowLTarget = 0.38;
      armZTarget = 0.26;
      legLTarget = 0.48;
      kneeLTarget = -0.88;
      legRTarget = -0.28;
      kneeRTarget = -0.45;
      bodyRoll = -0.12;
      bodyBob = 0.06;
    } else if (flying) {
      // 飞行滑翔姿势（参照用户图二）：整个人前倾俯冲约 34°、双臂微向后外张、双腿并拢微曲向后延伸
      visualPitchTarget = flyDir > 0 ? -0.44 : (flyDir < 0 ? -0.72 : -0.58);
      legLTarget = -0.14 + Math.sin(state.time * 3.0) * 0.05;
      legRTarget = -0.22 - Math.sin(state.time * 3.0) * 0.05;
      kneeLTarget = -0.32;
      kneeRTarget = -0.44;
      armLTarget = -0.34;
      armRTarget = -0.34;
      armZTarget = 0.36;
      elbowLTarget = elbowRTarget = 0.18;
      bodyLean = 0;
      bodyBob = Math.sin(state.time * 3.8) * 0.032;
    } else if (seated) {
      legLTarget = legRTarget = 1.32;
      kneeLTarget = kneeRTarget = -1.32;
      armLTarget = armRTarget = 0.48;
      elbowLTarget = elbowRTarget = 0.72;
      bodyBob = -0.16;
      const ph = state.time + (cfg.phaseOffset ?? 0);
      if (activityPose === 'sleep') {
        // 趴桌睡觉：上身前趴枕着手臂、低头轻缓呼吸
        bodyLean = -0.62;
        headPitchTarget = -0.34;
        armLTarget = 1.12;
        armRTarget = 1.05;
        elbowLTarget = 1.18;
        elbowRTarget = 1.25;
        bodyBob = -0.18 + Math.sin(ph * 1.4) * 0.01;
      } else if (activityPose === 'eat') {
        // 坐下吃饭：右手循环舀饭/送嘴边，身体微微前倾
        const chew = Math.sin(ph * 2.8);
        bodyLean = -0.14;
        headPitchTarget = -0.16 + Math.max(0, chew) * 0.08;
        armLTarget = 0.56;
        elbowLTarget = 0.92;
        armRTarget = 0.78 + Math.max(0, chew) * 0.42;
        elbowRTarget = 0.95 + Math.max(0, chew) * 0.48;
      } else if (activityPose === 'phone') {
        // 坐着玩手机：低头、右手托手机轻晃
        bodyLean = -0.10;
        headPitchTarget = -0.32;
        armLTarget = 0.50;
        elbowLTarget = 0.85;
        armRTarget = 0.88 + Math.sin(ph * 3.4) * 0.05;
        elbowRTarget = 0.98 + Math.sin(ph * 5.2) * 0.04;
      } else if (activityPose === 'discuss') {
        // 坐着讨论：双臂交替轻比划、轻微点头
        const g = Math.sin(ph * 3.0);
        headPitchTarget = Math.sin(ph * 4.2) * 0.06;
        armLTarget = 0.58 + g * 0.18;
        armRTarget = 0.58 - g * 0.18;
        elbowLTarget = 0.82;
        elbowRTarget = 0.82;
      } else if (activityPose === 'study' || activityPose === 'class') {
        // R7-EX4 & Round 7/8 Bugfix (#2) 自习写字：左手按本、右手握笔平滑书写，偶抬头思索；桌面右页笔迹随书写动态推进
        const stroke = Math.sin(ph * 5.6);
        const lineShift = Math.cos(ph * 1.8);
        const thinking = Math.sin(ph * 0.65) > 0.72;
        bodyLean = thinking ? -0.06 : -0.15;
        headPitchTarget = thinking ? 0.04 : -0.26;
        armLTarget = 0.58;
        elbowLTarget = 0.90;
        armRTarget = thinking ? 0.54 : (0.68 + stroke * 0.09);
        elbowRTarget = thinking ? 0.84 : (0.96 - stroke * 0.08);
        armZRTarget = 0.08 + lineShift * 0.07;
        handPropPen.visible = true;
        propDeskPen.visible = !isFirstPersonMode;
        propDeskPen.position.set(0.09 + lineShift * 0.048, 0.01 + stroke * 0.034, 0.082);
        propDeskPen.rotation.z = -0.42 + stroke * 0.18;
        // 纸面右页渐进笔迹
        const progressLines = (ph * 0.45) % (rightInkLines.length + 0.5);
        for (let li = 0; li < rightInkLines.length; li++) {
          const frac = Math.max(0.05, Math.min(1, progressLines - li));
          rightInkLines[li].visible = progressLines > li;
          rightInkLines[li].scale.x = 0.145 * frac;
          rightInkLines[li].position.x = 0.102 - 0.145 * (1 - frac) * 0.5;
        }
        // 第一人称前景双手实时写字
        if (firstPersonSeatRig.visible) {
          fpArmL.position.set(-0.20, -0.14, 0.062);
          fpArmL.rotation.set(-0.16, 0, -0.24);
          fpArmR.position.set(
            thinking ? 0.20 : (0.15 + lineShift * 0.048),
            thinking ? -0.13 : (-0.11 + stroke * 0.034),
            thinking ? 0.095 : 0.072,
          );
          fpArmR.rotation.set(thinking ? -0.34 : (-0.22 + stroke * 0.05), 0, 0.28 + lineShift * 0.06);
          fpPen.visible = true;
        }
      } else if (activityPose === 'course') {
        // R7-EX4 & Round 7/8 Bugfix (#2) 听网课：前倾专注看视频、偶轻点头并侧手在便签记笔记/轻点屏幕
        const jotPhase = (ph * 0.5) % 4;
        const jotting = jotPhase > 2.6;
        const jotWave = Math.sin(ph * 6.0);
        bodyLean = -0.11;
        headPitchTarget = -0.12 + Math.sin(ph * 1.45) * 0.06;
        armLTarget = 0.52;
        elbowLTarget = 0.85;
        armRTarget = jotting ? (0.64 + jotWave * 0.06) : (0.54 + Math.sin(ph * 1.9) * 0.03);
        elbowRTarget = jotting ? (0.94 - jotWave * 0.05) : 0.86;
        handPropPen.visible = jotting;
        propDeskPen.visible = false;
        if (firstPersonSeatRig.visible) {
          fpArmL.position.set(-0.22, -0.15, 0.058);
          fpArmL.rotation.set(-0.14, 0, -0.22);
          fpArmR.position.set(
            jotting ? (0.26 + Math.cos(ph * 2.2) * 0.025) : 0.22,
            jotting ? (-0.12 + jotWave * 0.024) : -0.16,
            jotting ? 0.068 : 0.058,
          );
          fpArmR.rotation.set(-0.20, 0, jotting ? 0.22 : 0.14);
          fpPen.visible = jotting;
        }
      } else if (activityPose === 'music') {
        // R7-EX4 & Round 7/8 Bugfix (#2) 听歌放松：戴头戴式耳机，头部与双肩随 Lo-Fi 节拍摇摆，右手轻敲节拍
        const groove = Math.sin(ph * 2.15);
        const tap = Math.max(0, Math.sin(ph * 4.3));
        bodyLean = -0.05 + Math.sin(ph * 4.3) * 0.03;
        bodyRoll = groove * 0.085;
        headPitchTarget = -0.06 + Math.sin(ph * 4.3) * 0.085;
        armLTarget = 0.48 + groove * 0.04;
        armRTarget = 0.52 + tap * 0.08;
        elbowLTarget = 0.78;
        elbowRTarget = 0.82 - tap * 0.08;
        handPropPen.visible = false;
        propDeskPen.visible = false;
        if (firstPersonSeatRig.visible) {
          fpArmL.position.set(-0.22, -0.16, 0.055);
          fpArmL.rotation.set(-0.12, 0, -0.20);
          fpArmR.position.set(0.22, -0.15, 0.055 + tap * 0.022);
          fpArmR.rotation.set(-0.14 - tap * 0.08, 0, 0.18);
          fpPen.visible = false;
        }
      } else if (activityPose === 'coffee') {
        const sip = Math.max(0, Math.sin(ph * 1.15) - 0.55) * 2.2;
        armRTarget = 0.62 + sip * 0.55;
        elbowRTarget = 0.88 + sip * 0.45;
        headPitchTarget = sip * 0.08;
      } else if (activityPose === 'haircut') {
        bodyLean = -0.04;
        headPitchTarget = Math.sin(ph * 0.9) * 0.08;
        armLTarget = armRTarget = 0.42;
      }
    } else if (riding) {
      const crank = anim.crankAngle ?? 0;
      legLTarget = 0.68 + Math.sin(crank) * 0.30;
      legRTarget = 0.68 - Math.sin(crank) * 0.30;
      kneeLTarget = -(0.86 + 0.24 * Math.max(0, Math.sin(crank)));
      kneeRTarget = -(0.86 + 0.24 * Math.max(0, -Math.sin(crank)));
      armLTarget = armRTarget = 1.08;
      elbowLTarget = elbowRTarget = 0.16;
      bodyLean = -0.14 - Math.min(0.08, speed * 0.008);
      bodyBob = Math.sin(state.time * 2.8) * 0.006;
    } else if (anim.swimming) {
      // Round 6 Bugfix：高拟真全身自由泳（前进/冲刺）与自然踩水（静止）动作细节（优先级高于 airborne！）
      const swimFreq = running ? 7.2 : (moving ? 5.0 : 2.3);
      state.phase += dt * swimFreq;
      if (moving) {
        // 1) 水平俯卧水面，背脊、双臂高肘划弧、侧转面部与打水双腿清晰可见
        visualPitchTarget = -1.46;
        visualOffsetZ = 0.34;
        visualOffsetY = -0.64;
        bodyLean = 0.04;

        // 2) 左右臂 360° 自由泳高肘交替大回环（相位差 π）
        const phiL = state.phase;
        const phiR = state.phase + Math.PI;
        const strokeArm = phi => {
          const s = Math.sin(phi);
          const c = Math.cos(phi);
          const recovery = Math.max(0, s);
          const pitch = Math.PI + c * 1.62 + recovery * 0.42;
          const elbow = 0.22 + recovery * 0.96;
          const abduct = 0.24 + recovery * 0.56;
          return { pitch, elbow, abduct };
        };
        const aL = strokeArm(phiL);
        const aR = strokeArm(phiR);
        armLTarget = aL.pitch;
        armRTarget = aR.pitch;
        elbowLTarget = aL.elbow;
        elbowRTarget = aR.elbow;
        armZLTarget = -aL.abduct;
        armZRTarget = aR.abduct;

        // 3) 身体随划臂绕前进纵轴自然转肩滚转（Body Roll）
        visualRollTarget = Math.sin(state.phase) * (running ? 0.34 : 0.26);
        bodyRoll = Math.sin(state.phase) * 0.14;
        bodyBob = Math.sin(state.phase * 2) * 0.025;

        // 4) 每 2 个完整划臂周期侧头抬头换气一次（清晰可见面部五官侧转呼吸，随后回正埋头）
        const cyclePos = ((state.phase / (Math.PI * 2)) % 2 + 2) % 2;
        if (cyclePos >= 0.14 && cyclePos <= 0.58) {
          const u = (cyclePos - 0.14) / 0.44;
          const breathEnv = Math.sin(u * Math.PI);
          swimHeadYaw = breathEnv * 0.68;
          headPitchTarget = 0.66 + breathEnv * 0.30;
        } else {
          swimHeadYaw = Math.sin(state.phase) * 0.10;
          headPitchTarget = 0.62;
        }

        // 5) 自由泳高频 6 拍交替鞭状打腿（脚背拍打水面激起持续尾流白花）
        const kick = state.phase * 3.0;
        const ks = Math.sin(kick);
        legLTarget = -0.10 + ks * 0.42;
        legRTarget = -0.10 - ks * 0.42;
        kneeLTarget = -0.18 - Math.max(0, -ks) * 0.38;
        kneeRTarget = -0.18 - Math.max(0, ks) * 0.38;
      } else {
        // 水面静止踩水：身体半直立浮水，头脸与双肩自然露在水面上方，双臂柔和左右拨水、双腿踩水
        const s = Math.sin(state.phase);
        const c = Math.cos(state.phase);
        visualPitchTarget = -0.32;
        visualRollTarget = Math.sin(state.phase * 0.5) * 0.04;
        visualOffsetZ = 0.16;
        visualOffsetY = -0.18;
        bodyLean = -0.06;
        bodyBob = s * 0.045;
        headPitchTarget = 0.18 + s * 0.04;
        swimHeadYaw = Math.sin(state.phase * 0.45) * 0.18;
        armLTarget = 0.95 + c * 0.24;
        armRTarget = 0.95 - c * 0.24;
        armZLTarget = -(0.52 + s * 0.28);
        armZRTarget = 0.52 + s * 0.28;
        elbowLTarget = 0.62 + Math.max(0, -s) * 0.22;
        elbowRTarget = 0.62 + Math.max(0, s) * 0.22;
        legLTarget = 0.28 + s * 0.36;
        legRTarget = 0.28 - s * 0.36;
        kneeLTarget = -0.58 - Math.max(0, s) * 0.35;
        kneeRTarget = -0.58 - Math.max(0, -s) * 0.35;
      }
    } else if (airborne) {
      const tuck = jumpCount >= 2 ? 0.56 : 0.38;
      legLTarget = tuck;
      legRTarget = tuck * 0.72;
      kneeLTarget = kneeRTarget = jumpCount >= 2 ? -0.95 : -0.72;
      armLTarget = armRTarget = -0.32;
      armZTarget = 0.45;
      bodyLean = jumpCount >= 2 ? -0.08 : -0.03;
    } else if (activityPose === 'sleep_bed') {
      // Round 7/8 Bugfix (#1)：宿舍床铺仰躺真实贴实床垫（隐藏双肩包消除 15–20cm 悬空，头枕枕头，自然呼吸）
      visualPitchTarget = 1.54;
      visualOffsetZ = 0.115;
      visualOffsetY = 0.74;
      bodyLean = 0;
      const breath = Math.sin(state.time * 2.4);
      bodyBob = breath * 0.014;
      headPitchTarget = -0.04 + breath * 0.02;
      armLTarget = armRTarget = 0.12;
      armZTarget = 0.16;
      elbowLTarget = elbowRTarget = 0.18;
      legLTarget = legRTarget = 0.02;
      kneeLTarget = kneeRTarget = -0.02;
    } else if (stance === 'prone') {
      // U-02 趴下贴地匍匐姿态：双臂沿本地 +Z 伸展（俯卧后贴地朝前匍匐，静止/移动全程 minZ >= 0 零穿地）
      visualPitchTarget = -1.54;
      visualOffsetZ = 0.30;
      visualOffsetY = -0.78;
      bodyLean = 0.04;
      bodyBob = 0;
      headPitchTarget = 0.45;
      if (moving) {
        state.phase += dt * Math.max(4.5, speed * 4.2);
        const s = Math.sin(state.phase);
        armLTarget = 2.90 + s * 0.22;
        armRTarget = 2.90 - s * 0.22;
        elbowLTarget = 0.16 + Math.max(0, s) * 0.12;
        elbowRTarget = 0.16 + Math.max(0, -s) * 0.12;
        armZTarget = 0.24;
        legLTarget = -0.04 - s * 0.12;
        legRTarget = -0.04 + s * 0.12;
        kneeLTarget = -0.04 - Math.max(0, -s) * 0.12;
        kneeRTarget = -0.04 - Math.max(0, s) * 0.12;
        bodyRoll = s * 0.06;
      } else {
        armLTarget = armRTarget = 2.92;
        elbowLTarget = elbowRTarget = 0.18;
        armZTarget = 0.26;
        legLTarget = legRTarget = -0.02;
        kneeLTarget = kneeRTarget = -0.05;
      }
    } else if (activityPose === 'knocked_aside') {
      const t = anim.knockTime;
      const flail = Math.sin(Math.min(1, t / 0.55) * Math.PI);
      const steady = Math.sin(Math.max(0, Math.min(1, (t - 0.55) / 1.1)) * Math.PI);
      const swing = Math.sin(t * 24);
      bodyLean = 0.52 * flail - 0.32 * steady;
      bodyRoll = 0.28 * flail;
      armLTarget = (1.8 + swing * 0.5) * flail + 0.5 * steady;
      armRTarget = (1.8 - swing * 0.5) * flail + (0.55 + swing * 0.24) * steady;
      elbowLTarget = elbowRTarget = 0.7 * steady;
      legLTarget = swing * flail * 0.8;
      legRTarget = -legLTarget;
      kneeLTarget = kneeRTarget = -0.6 * flail;
    } else if (activityPose === 'exhausted') {
      // Round 4：被抢车追击耗尽体力 -> 原地蹲下双手撑膝急促喘气（严格保证 minZ >= 0 不穿地）
      const pant = Math.sin(state.time * 6.8);
      visualOffsetZ = -0.075;
      visualOffsetY = 0;
      bodyLean = -0.44 + pant * 0.055;
      bodyBob = -0.065 + pant * 0.018;
      headPitchTarget = -0.26 + pant * 0.06;
      legLTarget = 0.90;
      legRTarget = 0.80;
      kneeLTarget = -1.44;
      kneeRTarget = -1.32;
      armLTarget = 0.56 + pant * 0.05;
      armRTarget = 0.56 - pant * 0.05;
      elbowLTarget = elbowRTarget = 0.42;
    } else if (activityPose === 'yanked_fall') {
      // Round 5 (R5-EX4)：被强行拽出轿车后侧摔倒地翻滚缓冲（严格防穿地 minZ >= 0）
      const wobble = Math.sin(state.time * 14);
      visualOffsetZ = -0.10;
      bodyLean = 0.62 + wobble * 0.08;
      bodyRoll = 0.38 + wobble * 0.14;
      bodyBob = -0.14;
      headPitchTarget = -0.32;
      armLTarget = 1.75 + wobble * 0.25;
      armRTarget = 1.25 - wobble * 0.25;
      elbowLTarget = elbowRTarget = 0.65;
      legLTarget = 0.72;
      legRTarget = -0.45;
      kneeLTarget = -1.15;
      kneeRTarget = -0.58;
    } else if (activityPose === 'car_open_door') {
      // Round 5 (R5-EX4)：阶段 1 弓步伸手猛拉左前车门把手
      const reach = Math.sin(state.time * 14);
      bodyLean = -0.24;
      bodyRoll = -0.12;
      armRTarget = 1.72 + reach * 0.18;
      armLTarget = 0.45;
      elbowRTarget = 0.32;
      elbowLTarget = 0.55;
      legLTarget = 0.36;
      legRTarget = -0.28;
      kneeLTarget = -0.38;
      kneeRTarget = -0.22;
    } else if (activityPose === 'car_yank') {
      // Round 5 (R5-EX4)：阶段 2 俯身探入驾驶室双手发力把车主横拽出车
      const yank = Math.sin(state.time * 20);
      bodyLean = -0.36;
      bodyRoll = 0.18 + yank * 0.16;
      armLTarget = 1.85 + yank * 0.42;
      armRTarget = 1.78 - yank * 0.38;
      elbowLTarget = elbowRTarget = 0.76;
      legLTarget = 0.42;
      legRTarget = -0.36;
      kneeLTarget = -0.52;
      kneeRTarget = -0.24;
    } else if (activityPose === 'car_board') {
      // Round 5 (R5-EX4)：阶段 3 弯腰跨腿钻入驾驶位并甩手关门
      visualOffsetZ = -0.05;
      bodyLean = -0.30;
      bodyRoll = 0.08;
      armLTarget = 1.15;
      armRTarget = 0.92;
      elbowLTarget = 0.62;
      elbowRTarget = 0.48;
      legLTarget = 0.78;
      legRTarget = 0.25;
      kneeLTarget = -1.12;
      kneeRTarget = -0.45;
    } else if (activityPose === 'yanked') {
      // Round 4：GTA 被拉下车踉跄后仰动作
      const flail = Math.sin(state.time * 16);
      bodyLean = 0.28;
      bodyRoll = flail * 0.14;
      armLTarget = 1.65 + flail * 0.35;
      armRTarget = 1.45 - flail * 0.35;
      elbowLTarget = elbowRTarget = 0.5;
      legLTarget = -0.35;
      legRTarget = 0.42;
      kneeLTarget = -0.4;
      kneeRTarget = -0.55;
    } else if (activityPose === 'hijacking') {
      // Round 4：GTA 玩家拉车门拽人猛烈挥臂动作
      const pull = Math.sin(state.time * 18);
      bodyLean = -0.22;
      bodyRoll = pull * 0.12;
      armLTarget = 1.52 + pull * 0.45;
      armRTarget = 1.38 - pull * 0.45;
      elbowLTarget = elbowRTarget = 0.68;
      legLTarget = 0.28;
      legRTarget = -0.24;
    } else if (stance === 'crouch') {
      // U-02 下蹲低姿：深屈膝压低重心，visualOffsetZ=-0.075 保证双脚鞋底严格 minZ >= 0 零沉地
      visualOffsetZ = -0.075;
      visualOffsetY = 0;
      bodyLean = -0.26;
      bodyBob = -0.06;
      headPitchTarget = 0.20;
      if (moving) {
        state.phase += dt * Math.max(4.0, speed * 2.8);
        const s = Math.sin(state.phase);
        legLTarget = 0.78 + s * 0.26;
        legRTarget = 0.78 - s * 0.26;
        kneeLTarget = -1.28 - Math.max(0, -s) * 0.18;
        kneeRTarget = -1.28 - Math.max(0, s) * 0.18;
        armLTarget = 0.32 - s * 0.32;
        armRTarget = 0.32 + s * 0.32;
        elbowLTarget = elbowRTarget = 0.58;
        bodyRoll = s * 0.04;
        bodyBob = -0.06 + Math.abs(s) * 0.022;
      } else {
        legLTarget = 0.88;
        legRTarget = 0.76;
        kneeLTarget = -1.42;
        kneeRTarget = -1.28;
        armLTarget = armRTarget = 0.34;
        elbowLTarget = elbowRTarget = 0.62;
      }
    } else if (moving) {
      // 关键修复：支持传入 walkRefSpeed（NPC 传 1.45），彻底消除 NPC 步幅被压缩、像直腿飘着走的问题！
      const isSlowWalker = walkRefSpeed < 2.8;
      state.phase += dt * (running ? speed * 1.55 : (isSlowWalker ? Math.max(3.6, speed * 3.55) : speed * 1.95));
      const motion = Math.min(1, Math.max(isSlowWalker ? 0.68 : 0.32, speed / (running ? 9.6 : walkRefSpeed)));
      const swing = (running ? 0.86 : 0.66) * motion;
      const s = Math.sin(state.phase);
      legLTarget = s * swing;
      legRTarget = -s * swing;
      kneeLTarget = -Math.max(0, -s) * (running ? 0.82 : 0.56) * motion;
      kneeRTarget = -Math.max(0, s) * (running ? 0.82 : 0.56) * motion;
      armLTarget = -s * swing * 0.78;
      armRTarget = s * swing * 0.78;
      elbowLTarget = elbowRTarget = running ? 0.64 : 0.24;
      bodyLean = -(running ? 0.12 : 0.05) * motion;
      bodyRoll = s * 0.048 * motion;
      bodyBob = Math.abs(Math.sin(state.phase)) * (running ? 0.042 : 0.032) * motion;
    } else {
      const ph = state.time + (cfg.phaseOffset ?? 0);
      bodyBob = Math.sin(ph * 2.1) * 0.008;
      armLTarget = Math.sin(ph * 1.45) * 0.03;
      armRTarget = -Math.sin(ph * 1.45) * 0.03;
      if (activityPose === 'phone') {
        headPitchTarget = -0.32;
        armRTarget = 0.86 + Math.sin(ph * 3.2) * 0.04;
        elbowRTarget = 0.96 + Math.sin(ph * 4.8) * 0.04;
        armLTarget = 0.18;
      } else if (activityPose === 'order') {
        // 食堂窗口点菜/指菜品
        bodyLean = -0.05;
        armRTarget = 0.92 + Math.sin(ph * 2.6) * 0.16;
        elbowRTarget = 0.28;
        headPitchTarget = 0.05;
      } else if (activityPose === 'discuss') {
        const g = Math.sin(ph * 3.1);
        headPitchTarget = Math.sin(ph * 4.0) * 0.06;
        armLTarget = 0.42 + g * 0.22;
        armRTarget = 0.42 - g * 0.22;
        elbowLTarget = 0.65;
        elbowRTarget = 0.65;
      } else if (activityPose === 'shop' || activityPose === 'glasses') {
        // 逛店挑东西/试戴眼镜端详镜子
        armLTarget = 0.48 + Math.sin(ph * 2.0) * 0.10;
        armRTarget = activityPose === 'glasses' ? 1.15 + Math.sin(ph * 2.4) * 0.08 : 0.56 - Math.sin(ph * 2.0) * 0.10;
        elbowLTarget = 0.65;
        elbowRTarget = activityPose === 'glasses' ? 0.92 : 0.72;
        headPitchTarget = -0.08;
      } else if (activityPose === 'coffee') {
        const sip = Math.max(0, Math.sin(ph * 1.1) - 0.55) * 2.2;
        armRTarget = 0.58 + sip * 0.58;
        elbowRTarget = 0.85 + sip * 0.42;
      } else if (activityPose === 'eat') {
        armRTarget = 0.78 + Math.max(0, Math.sin(ph * 2.6)) * 0.35;
        elbowRTarget = 0.98;
      }
      if (state.waveTimer > 0) {
        armRTarget = 2.15 + Math.sin(state.time * 14) * 0.28;
        elbowRTarget = 0.22;
      }
    }

    const rate = riding ? 12 : airborne ? 13 : 17;
    legL.rotation.x = damp(legL.rotation.x, legLTarget, rate, dt);
    legR.rotation.x = damp(legR.rotation.x, legRTarget, rate, dt);
    kneeL.rotation.x = damp(kneeL.rotation.x, kneeLTarget, rate, dt);
    kneeR.rotation.x = damp(kneeR.rotation.x, kneeRTarget, rate, dt);
    armL.rotation.x = damp(armL.rotation.x, armLTarget, rate, dt);
    armR.rotation.x = damp(armR.rotation.x, armRTarget, rate, dt);
    armL.rotation.z = damp(armL.rotation.z, armZLTarget !== null ? armZLTarget : -armZTarget, rate * 0.85, dt);
    armR.rotation.z = damp(armR.rotation.z, armZRTarget !== null ? armZRTarget : armZTarget, rate * 0.85, dt);
    elbowL.rotation.x = damp(elbowL.rotation.x, elbowLTarget, rate, dt);
    elbowR.rotation.x = damp(elbowR.rotation.x, elbowRTarget, rate, dt);
    upperBody.rotation.x = damp(upperBody.rotation.x, bodyLean, 10, dt);
    upperBody.rotation.z = damp(upperBody.rotation.z, bodyRoll, 10, dt);
    // Round 9 (#8)：坐姿同步下沉双腿髋部节点与上身一致（0.66 - 0.16 = 0.50，大腿底面齐平 SEATED_HIP_HEIGHT=0.42m 严丝合缝贴实椅垫）
    const seatedHipZ = 0.66 + (seated ? bodyBob : 0);
    legL.position.z = seatedHipZ;
    legR.position.z = seatedHipZ;
    upperBody.position.z = 0.66 + bodyBob;
    visual.rotation.x = damp(visual.rotation.x, visualPitchTarget, flying ? 8.5 : 11, dt);
    visual.rotation.y = damp(visual.rotation.y, visualRollTarget, 10, dt);
    visual.position.z = damp(visual.position.z, visualOffsetZ, 12, dt);
    visual.position.y = damp(visual.position.y, visualOffsetY, 12, dt);

    if (flightAura) {
      flightAura.visible = flying;
      if (flying) {
        // 光环略倾斜环绕人物腰部并缓慢旋转，5 颗彩色小菱形绕环公转闪烁
        flightAura.position.z = 0.78 + bodyBob * 0.5;
        flightAura.rotation.x = 0.14 + Math.sin(state.time * 2.1) * 0.04;
        flightAura.rotation.y = Math.cos(state.time * 1.7) * 0.05;
        ringMesh.rotation.z = state.time * 0.95;
        innerRingMesh.rotation.z = -state.time * 0.65;
        ringMat.opacity = 0.78 + Math.sin(state.time * 3.4) * 0.09;
        for (const gm of flightGems) {
          const a = gm.angle + state.time * 1.45;
          const r = gm.radius + Math.sin(state.time * 2.8 + gm.phase) * 0.04;
          gm.mesh.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.03 + Math.sin(state.time * 3.6 + gm.phase) * 0.06);
          gm.mesh.rotation.x = state.time * 2.4 + gm.phase;
          gm.mesh.rotation.y = state.time * 1.8;
        }
      }
    }

    const effectiveYawTarget = swimHeadYaw !== null ? swimHeadYaw : state.targetLookYaw;
    state.lookYaw = damp(state.lookYaw, effectiveYawTarget, swimHeadYaw !== null ? 10 : 7.5, dt);
    head.rotation.z = -state.lookYaw;
    head.rotation.x = damp(head.rotation.x, headPitchTarget, 8.5, dt);

    // 第一人称前景双手仅在第一人称落座且启用桌面道具时显示，严防第三人称双臂重影
    const showFpHands = Boolean(
      isFirstPersonMode && seated && deskPropGroup.visible
      && (activityPose === 'study' || activityPose === 'class' || activityPose === 'music' || activityPose === 'course'),
    );
    firstPersonSeatRig.visible = showFpHands;

    // 非自习/网课速记姿态及时收起写字笔
    if (!seated || (activityPose !== 'study' && activityPose !== 'class' && activityPose !== 'course')) {
      handPropPen.visible = false;
      propDeskPen.visible = false;
    }

    // Round 7 (R7-EX3) & Bugfix (#1)：熟睡闭眼贴图 + 临时隐藏双肩包贴实床垫 + 渐大上浮 ZZZ（控制在天花板下方）+ 鼻涕泡
    const isSleepingBed = activityPose === 'sleep_bed';
    if (isSleepingBed && savedBackpackBeforeSleep === null) {
      savedBackpackBeforeSleep = backpackGroup.visible;
      backpackGroup.visible = false;
    } else if (!isSleepingBed && savedBackpackBeforeSleep !== null) {
      backpackGroup.visible = savedBackpackBeforeSleep;
      savedBackpackBeforeSleep = null;
    }
    if (isSleepingBed !== isSleepEyesApplied) {
      isSleepEyesApplied = isSleepingBed;
      const targetMood = isSleepingBed ? 'sleep' : currentFaceCfg.mood;
      const fTex = createPixelFaceTexture(currentFaceCfg.skin, currentFaceCfg.hair, targetMood, currentFaceCfg.hasGlasses);
      if (fTex) {
        mats.face.map = fTex;
        mats.face.emissiveMap = fTex;
        mats.face.needsUpdate = true;
      }
    }
    sleepEffectsGroup.visible = isSleepingBed;
    if (isSleepingBed && sleepZSprites.length && snotBubble && snotBubbleMat) {
      // 仰躺时 head 本地 +Y 指向世界天空 +Z，控制 rise <= 0.66m 完整留在宿舍天花板与平视画面内
      const cycleSec = 2.8;
      for (let zi = 0; zi < sleepZSprites.length; zi++) {
        const zObj = sleepZSprites[zi];
        const u = ((state.time / cycleSec) + zObj.offset) % 1;
        const rise = 0.18 + u * 0.48;
        const swayX = 0.14 + Math.sin(u * Math.PI * 2 + zi) * 0.06 + u * 0.11;
        const swayZ = 0.26 + u * 0.14;
        const scale = 0.11 + u * 0.21; // 从小渐大（0.11 -> 0.32）
        const fade = u < 0.15 ? (u / 0.15) : (u > 0.78 ? (1 - u) / 0.22 : 1);
        zObj.sprite.position.set(swayX, rise, swayZ);
        zObj.sprite.scale.set(scale, scale, 1);
        zObj.mat.opacity = Math.max(0, Math.min(0.95, fade * 0.92));
      }
      // 鼻涕泡周期吹大、微晃与收缩（~2.6s 一次完整呼吸引律）
      const bPhase = (state.time % 2.6) / 2.6;
      let bScale = 0.2;
      if (bPhase < 0.62) {
        const grow = bPhase / 0.62;
        bScale = 0.22 + Math.sin(grow * Math.PI * 0.5) * 1.15;
      } else if (bPhase < 0.84) {
        bScale = 1.37 - ((bPhase - 0.62) / 0.22) * 0.92;
      } else {
        bScale = 0.45 - ((bPhase - 0.84) / 0.16) * 0.23;
      }
      const wobble = Math.sin(state.time * 6.5) * 0.006;
      snotBubble.scale.setScalar(Math.max(0.18, bScale));
      snotBubble.position.set(0.02 + wobble, 0.24 + bScale * 0.036, 0.155);
      snotBubbleMat.opacity = 0.45 + Math.min(0.35, bScale * 0.22);
    }

    if (gradGroup.visible) {
      tasselPivot.rotation.y = Math.sin(state.time * 3.1) * 0.12 + (moving ? Math.sin(state.phase) * 0.12 : 0);
      tasselPivot.rotation.x = Math.sin(state.time * 2.5) * 0.06;
    }
  };

  const dispose = () => {
    // 绝不 dispose 共享几何体 SHARED_BOX / SHARED_PLANE / SHARED_SNOT_BUBBLE_GEO、共享道具材质、共享角色材质及全局缓存贴图
    if (!useSharedMaterials) {
      for (const m of Object.values(mats)) m.dispose();
    }
    if (tabletScreenMat) tabletScreenMat.dispose();
    if (tabletTexture) tabletTexture.dispose();
    for (const sm of sleepZMaterials) sm.dispose();
    if (snotBubbleMat) snotBubbleMat.dispose();
    if (flightAura) {
      ringGeo?.dispose?.();
      ringMat?.dispose?.();
      innerRingGeo?.dispose?.();
      innerRingMat?.dispose?.();
      gemGeo?.dispose?.();
      for (const gm of flightGems) gm.mat.dispose();
    }
  };

  // Round 8 (U-16)：四级距离 LOD 细节控制（level >= 2 时隐藏背包/围巾/围裙/手部与桌面小件降 draw call）
  let currentDetailLevel = 0;
  let savedPropState = null;
  const setDetailLevel = (level = 0) => {
    const nextLvl = level >= 2 ? 2 : (level <= 0 ? 0 : 1);
    if (nextLvl === currentDetailLevel) return;
    if (nextLvl >= 2 && currentDetailLevel < 2) {
      savedPropState = {
        backpack: backpackGroup.visible,
        scarf: scarfGroup.visible,
        apron: apronGroup.visible,
        book: handPropBook.visible,
        cup: handPropCup.visible,
        phone: handPropPhone.visible,
        pen: handPropPen.visible,
        desk: deskPropGroup.visible,
        hp: headphonesGroup.visible,
      };
      backpackGroup.visible = false;
      scarfGroup.visible = false;
      apronGroup.visible = false;
      handPropBook.visible = false;
      handPropCup.visible = false;
      handPropPhone.visible = false;
      handPropPen.visible = false;
      deskPropGroup.visible = false;
      headphonesGroup.visible = false;
    } else if (nextLvl < 2 && currentDetailLevel >= 2 && savedPropState) {
      backpackGroup.visible = savedPropState.backpack;
      scarfGroup.visible = savedPropState.scarf;
      apronGroup.visible = savedPropState.apron;
      handPropBook.visible = savedPropState.book;
      handPropCup.visible = savedPropState.cup;
      handPropPhone.visible = savedPropState.phone;
      handPropPen.visible = savedPropState.pen;
      deskPropGroup.visible = savedPropState.desk;
      headphonesGroup.visible = savedPropState.hp;
      savedPropState = null;
    }
    currentDetailLevel = nextLvl;
  };

  let lastTabletDrawKey = '';
  const updateDeskTablet = ({ playing = false, mode = 'study', trackTitle = '渭水晚风 · Lo-Fi Piano', artist = '长安校园电台', progress = 0, beatPhase = 0, levels = null, courseTitle = '', elapsedSec = 0 } = {}) => {
    if (!tabletCtx || !tabletTexture) return false;
    const showMusic = playing || mode === 'music';
    const drawKey = showMusic
      ? `play|${trackTitle}|${Math.round(progress * 200)}|${Math.round(beatPhase * 8)}`
      : mode === 'course'
        ? `course|${courseTitle}|${Math.round(progress * 100)}|${Math.floor(elapsedSec * 2)}`
        : `study|${Math.floor(elapsedSec)}`;
    if (drawKey === lastTabletDrawKey) return false;
    lastTabletDrawKey = drawKey;

    const w = tabletCanvas.width;
    const h = tabletCanvas.height;
    tabletCtx.fillStyle = showMusic ? '#0f172a' : (mode === 'course' ? '#0c1a2e' : '#f8f5ec');
    tabletCtx.fillRect(0, 0, w, h);

    if (showMusic) {
      // 实时音乐播放页：封面黑胶唱片 + 歌名 + 进度条 + 8 柱律动条
      tabletCtx.fillStyle = '#1e293b';
      tabletCtx.fillRect(18, 18, w - 36, h - 36);
      tabletCtx.fillStyle = '#020617';
      tabletCtx.fillRect(42, 54, 128, 128);
      tabletCtx.fillStyle = '#38bdf8';
      tabletCtx.fillRect(84, 96, 44, 44);
      const dotX = Math.round(106 + Math.cos(beatPhase) * 44);
      const dotY = Math.round(118 + Math.sin(beatPhase) * 44);
      tabletCtx.fillStyle = '#facc15';
      tabletCtx.fillRect(dotX - 6, dotY - 6, 12, 12);
      tabletCtx.fillStyle = '#f8fafc';
      tabletCtx.font = 'bold 26px "PingFang SC", sans-serif';
      tabletCtx.fillText(trackTitle.slice(0, 18), 192, 92);
      tabletCtx.fillStyle = '#94a3b8';
      tabletCtx.font = '18px "PingFang SC", sans-serif';
      tabletCtx.fillText(artist.slice(0, 20), 192, 126);
      const bars = Array.isArray(levels) && levels.length ? levels : [0.4, 0.7, 0.9, 0.6, 0.8, 0.5, 0.7, 0.4];
      for (let i = 0; i < 8; i++) {
        const bh = playing ? Math.max(12, Math.round((bars[i] ?? 0.4) * 58)) : 2;
        tabletCtx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#818cf8';
        tabletCtx.fillRect(194 + i * 32, 206 - bh, 20, bh);
      }
      tabletCtx.fillStyle = '#334155';
      tabletCtx.fillRect(42, 250, w - 84, 12);
      tabletCtx.fillStyle = '#38bdf8';
      tabletCtx.fillRect(42, 250, Math.max(10, Math.round((w - 84) * Math.max(0, Math.min(1, progress)))), 12);
    } else if (mode === 'course') {
      // R7-EX4 & Bugfix (#2) 动态网课视频平板：LIVE 徽章 + 授课讲师动态剪影 + 动态黑板波形/几何课件 + 底部双行中文字幕与播放条
      const pct = Math.max(0, Math.min(1, progress));
      const sceneIdx = Math.floor(elapsedSec / 6) % 3;
      tabletCtx.fillStyle = '#0b192c';
      tabletCtx.fillRect(0, 0, w, h);
      tabletCtx.fillStyle = '#132a47';
      tabletCtx.fillRect(16, 16, w - 32, 224);
      // 顶部状态栏 + 红点 LIVE 徽标
      tabletCtx.fillStyle = '#1d4ed8';
      tabletCtx.fillRect(16, 16, w - 32, 40);
      tabletCtx.fillStyle = '#ef4444';
      tabletCtx.fillRect(28, 28, 12, 12);
      tabletCtx.fillStyle = '#ffffff';
      tabletCtx.font = 'bold 20px "PingFang SC", sans-serif';
      tabletCtx.fillText('LIVE  长安大学在线课堂 · 1080P', 48, 43);
      // 左侧多媒体课件黑板区
      tabletCtx.fillStyle = '#0a1f36';
      tabletCtx.fillRect(28, 66, 280, 124);
      tabletCtx.fillStyle = '#38bdf8';
      tabletCtx.fillRect(44, 170, 244, 3);
      tabletCtx.fillRect(44, 82, 3, 91);
      for (let k = 0; k < 17; k++) {
        const px = 54 + k * 14;
        const amp = sceneIdx === 1 ? 26 : 34;
        const py = Math.round(130 - Math.sin(k * 0.42 + elapsedSec * 1.8 + sceneIdx) * amp);
        tabletCtx.fillStyle = k % 3 === 0 ? '#facc15' : (sceneIdx === 2 ? '#34d399' : '#60a5fa');
        tabletCtx.fillRect(px, py, 9, 9);
      }
      // 右侧讲台动态授课教师窗（随节奏抬手讲解）
      tabletCtx.fillStyle = '#1e3a5f';
      tabletCtx.fillRect(320, 66, 164, 124);
      const gestureY = Math.round(Math.sin(elapsedSec * 3.2) * 7);
      tabletCtx.fillStyle = '#fde68a';
      tabletCtx.fillRect(388, 86, 28, 28); // 讲师头
      tabletCtx.fillStyle = '#2563eb';
      tabletCtx.fillRect(374, 118, 56, 48); // 西装上衣
      tabletCtx.fillStyle = '#fde68a';
      tabletCtx.fillRect(354, 126 + gestureY, 18, 12); // 讲解右手
      tabletCtx.fillStyle = '#94a3b8';
      tabletCtx.fillRect(340, 166, 124, 24); // 讲台
      // 底部滚动中文字幕条
      const subtitles = [
        '“注意边界条件与曲面定向，这一步很关键…”',
        '“把矩阵展开后可以看到特征值沿主轴收敛…”',
        '“期末重点题型，大家在便签上记一下推导！”',
      ];
      tabletCtx.fillStyle = 'rgba(2, 6, 23, 0.86)';
      tabletCtx.fillRect(28, 196, w - 56, 34);
      tabletCtx.fillStyle = '#fef08a';
      tabletCtx.font = 'bold 17px "PingFang SC", sans-serif';
      tabletCtx.fillText(subtitles[sceneIdx], 38, 219);
      // 播放器进度条与时间码
      const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
      const ss = String(Math.floor(elapsedSec % 60)).padStart(2, '0');
      const titleText = courseTitle || '高等数学 · 精选网课';
      tabletCtx.fillStyle = '#e2e8f0';
      tabletCtx.font = 'bold 16px "PingFang SC", sans-serif';
      tabletCtx.fillText(`${titleText.slice(0, 18)}  ·  ${mm}:${ss} / 45:00  (${Math.round(pct * 100)}%)`, 28, 266);
      tabletCtx.fillStyle = '#334155';
      tabletCtx.fillRect(28, 278, w - 56, 14);
      tabletCtx.fillStyle = '#38bdf8';
      tabletCtx.fillRect(28, 278, Math.max(14, Math.round((w - 56) * pct)), 14);
    } else {
      // R7-EX4 自习电子笔记页：标题栏 + 手写进度条 + 计时器
      const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
      const ss = String(Math.floor(elapsedSec % 60)).padStart(2, '0');
      tabletCtx.fillStyle = '#1d4ed8';
      tabletCtx.fillRect(24, 24, w - 48, 52);
      tabletCtx.fillStyle = '#ffffff';
      tabletCtx.font = 'bold 22px "PingFang SC", sans-serif';
      tabletCtx.fillText(`CHU 自习笔记 · ${mm}:${ss}`, 44, 58);
      tabletCtx.fillStyle = '#334155';
      tabletCtx.fillRect(44, 106, w - 120, 12);
      tabletCtx.fillRect(44, 138, w - 160, 12);
      tabletCtx.fillRect(44, 170, w - 100, 12);
      tabletCtx.fillStyle = '#2563eb';
      const inkW = 40 + ((Math.floor(elapsedSec * 14)) % (w - 160));
      tabletCtx.fillRect(44, 206, inkW, 10);
      tabletCtx.fillStyle = '#94a3b8';
      tabletCtx.fillRect(44, 238, w - 140, 10);
    }
    tabletTexture.needsUpdate = true;
    return true;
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
    driverCapGroup,
    headphonesGroup,
    deskPropGroup,
    firstPersonSeatRig,
    propOpenBook,
    propTablet,
    propStudyMug,
    propEarbudCase,
    propCourseMemo,
    backpackGroup,
    sleepEffectsGroup,
    sleepZSprites,
    snotBubble,
    handPropPen,
    propDeskPen,
    tabletTexture,
    updateDeskTablet,
    mats,
    applyConfig,
    setFirstPersonMode(isFirst = false) {
      isFirstPersonMode = Boolean(isFirst);
      if (!isFirstPersonMode) firstPersonSeatRig.visible = false;
    },
    setSeatProps({ deskProp = null, hasHeadphones = false, mode = null } = {}) {
      if (mode === 'study') {
        propOpenBook.position.set(0.0, -0.02, 0.015);
        propOpenBook.visible = true;
        propStudyMug.visible = true;
        propTablet.visible = false;
        propDeskPhone.visible = false;
        propEarbudCase.visible = false;
        propCourseMemo.visible = false;
        propLaptop.visible = false;
        propMealTray.visible = false;
        deskPropGroup.visible = Boolean(deskProp);
      } else if (mode === 'music') {
        propTablet.position.set(0.0, 0.05, 0.115);
        propTablet.visible = true;
        propEarbudCase.visible = true;
        propOpenBook.visible = false;
        propStudyMug.visible = false;
        propDeskPhone.visible = false;
        propCourseMemo.visible = false;
        propLaptop.visible = false;
        propMealTray.visible = false;
        deskPropGroup.visible = Boolean(deskProp);
      } else if (mode === 'course') {
        propTablet.position.set(-0.04, 0.05, 0.115);
        propTablet.visible = true;
        propCourseMemo.visible = true;
        propOpenBook.visible = false;
        propStudyMug.visible = false;
        propDeskPhone.visible = false;
        propEarbudCase.visible = false;
        propLaptop.visible = false;
        propMealTray.visible = false;
        deskPropGroup.visible = Boolean(deskProp);
      } else {
        const isTrio = deskProp === 'studyTrio';
        propOpenBook.position.set(isTrio ? -0.34 : 0, isTrio ? -0.02 : 0, 0);
        propTablet.position.set(0, 0.05, 0.11);
        propOpenBook.visible = deskProp === 'openBook' || isTrio;
        propStudyMug.visible = false;
        propEarbudCase.visible = false;
        propCourseMemo.visible = false;
        propLaptop.visible = deskProp === 'laptop';
        propTablet.visible = deskProp === 'tablet' || isTrio;
        propDeskPhone.visible = isTrio;
        propMealTray.visible = deskProp === 'mealTray';
        deskPropGroup.visible = Boolean(deskProp);
      }
      if (!deskProp) firstPersonSeatRig.visible = false;
      headphonesGroup.visible = Boolean(hasHeadphones);
    },
    setDeskPlacement({ deskLocalZ = 0.78, deskForward = 0.48, deskLateralOffset = 0 } = {}) {
      deskPropGroup.position.set(
        Number.isFinite(deskLateralOffset) ? deskLateralOffset : 0,
        Number.isFinite(deskForward) ? deskForward : 0.48,
        Number.isFinite(deskLocalZ) ? deskLocalZ : 0.78,
      );
    },
    setActivityProps({ handProp = undefined, deskProp = undefined, hasHeadphones = undefined } = {}) {
      if (handProp !== undefined) {
        handPropBook.visible = handProp === 'book';
        handPropCup.visible = handProp === 'cup';
        handPropPhone.visible = handProp === 'phone';
      }
      if (deskProp !== undefined) {
        propOpenBook.visible = deskProp === 'openBook';
        propLaptop.visible = deskProp === 'laptop';
        propTablet.visible = deskProp === 'tablet';
        propMealTray.visible = deskProp === 'mealTray';
        deskPropGroup.visible = Boolean(deskProp);
      }
      if (hasHeadphones !== undefined) {
        headphonesGroup.visible = Boolean(hasHeadphones);
      }
    },
    setDetailLevel,
    getDetailLevel: () => currentDetailLevel,
    setDeskPropHeight(localZ = 0.72) {
      deskPropGroup.position.z = Number.isFinite(localZ) ? localZ : 0.72;
    },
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
    this._seatProps = { deskProp: null, hasHeadphones: false };
    this.character = createStylizedCharacter(OUTFIT_CONFIGS['changda-blue'], { enableFlightAura: true, enableLiveTablet: true });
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
    if (!this.spiderMode) {
      this.character.applyConfig(OUTFIT_CONFIGS[chosen]);
      // P3-14：换装后自动保活落座桌面道具与头戴式耳机
      if (this._seatProps.deskProp || this._seatProps.hasHeadphones) {
        this.character.setSeatProps(this._seatProps);
      }
    }
    return chosen;
  }

  setSpiderMode(enabled) {
    this.spiderMode = Boolean(enabled);
    if (this.spiderMode) {
      this.character.applyConfig(OUTFIT_CONFIGS['spider-man']);
    } else {
      this.character.applyConfig(OUTFIT_CONFIGS[this.outfitId] ?? OUTFIT_CONFIGS['changda-blue']);
    }
    if (this._seatProps.deskProp || this._seatProps.hasHeadphones) {
      this.character.setSeatProps(this._seatProps);
    }
    return this.spiderMode;
  }

  setSeatProps(opts = {}) {
    this._seatProps = {
      deskProp: opts.deskProp ?? null,
      hasHeadphones: Boolean(opts.hasHeadphones),
      mode: opts.mode ?? null,
    };
    this.character.setSeatProps(this._seatProps);
  }

  setDeskPlacement(opts = {}) {
    this.character.setDeskPlacement?.(opts);
  }

  updateDeskTablet(opts = {}) {
    return this.character.updateDeskTablet?.(opts) ?? false;
  }

  cycleOutfit() {
    const idx = OUTFIT_PRESETS.findIndex(o => o.id === this.outfitId);
    return this.setOutfit(OUTFIT_PRESETS[(idx + 1) % OUTFIT_PRESETS.length].id);
  }

  setFirstPerson(hidden) {
    this.firstPersonHidden = Boolean(hidden);
    // U-18 & Round 7/8 Bugfix (#2)：第一人称隐藏人物主体与阴影，保留 deskPropGroup 并启用世界锚定前景双手写字组件
    this.visual.visible = !this.firstPersonHidden;
    this.shadow.visible = !this.firstPersonHidden;
    this.character.setFirstPersonMode?.(this.firstPersonHidden);
  }

  setTransform(x, y, z, heading, riding = false, lean = 0, pitch = 0) {
    this.riding = riding;
    const h = heading ?? 0;
    const seatBack = riding ? -0.22 : 0;
    const seatLift = riding ? 0.08 : 0;
    this.root.position.set(
      x + Math.sin(h) * seatBack,
      y + Math.cos(h) * seatBack,
      z + seatLift,
    );
    this.root.rotation.set(pitch, 0, -h, 'ZXY');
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
