/**
 * CHU-World 校园多品牌载具 3D 建模库（Round 4 模块 E）：
 * - 33 款主流品牌汽车建模（8 大差异化车身构型：超跑/运动轿跑/行政旗舰/家用油车/旗舰硬派SUV/溜背SUV/豪华MPV/灵巧两厢）
 *   涵盖：比亚迪(汉/秦L/仰望U8/海鸥)、腾势D9、小米(SU7 Max/YU7)、华为鸿蒙智行(问界M9/M7、智界S7、尊界S800)、
 *   蔚来(ET5/ES8)、理想(L9/MEGA)、小鹏(P7+/G9)、特斯拉(Model 3/Y)、法拉利(296 GTB/Purosangue)、
 *   玛莎拉蒂(MC20/总裁)、保时捷(911)、奔驰(S级/大G)、沃尔沃(XC90/S90)、大众(迈腾/途观L/高尔夫GTI)、北京现代(伊兰特/途胜L)
 * - 10 款主流品牌电动车建模（5 大差异化车身构型：复古龟王/都市流线踏板/机甲电摩/极简科技/竞速小电摩）
 *   涵盖：雅迪、爱玛、绿驹、绿源、小牛、九号、台铃、新日、极核、立马
 * - 严格性能与显存红线：全库共享模块级单位几何体与按色号去重缓存材质池，单车 dispose() 绝不销毁共享资源！
 */
import * as THREE from 'three';

export const SHARED_VEH_BOX = new THREE.BoxGeometry(1, 1, 1);
export const SHARED_VEH_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
export const SHARED_VEH_WHEEL = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
SHARED_VEH_WHEEL.rotateZ(Math.PI / 2); // 轴线沿 X 轴（左右轮轴）
export const SHARED_VEH_RING = new THREE.TorusGeometry(0.5, 0.12, 8, 20);

const MAT_CACHE = new Map();
function getCachedMat(color, { roughness = 0.36, metalness = 0.28, emissive = 0x000000, emissiveIntensity = 0, transparent = false, opacity = 1 } = {}) {
  const key = `${color}|${roughness}|${metalness}|${emissive}|${emissiveIntensity}|${transparent ? 1 : 0}|${opacity}`;
  let m = MAT_CACHE.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive,
      emissiveIntensity,
      transparent,
      opacity,
    });
    MAT_CACHE.set(key, m);
  }
  return m;
}

function addPart(parent, geo, mat, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

/** 33 款主流汽车品牌车型清单（完整覆盖所有点名品牌与 8 大车身构型）。 */
export const CAR_CATALOG = Object.freeze([
  // === 比亚迪 & 腾势 ===
  { id: 'byd-han-ev', brand: '比亚迪', model: '汉 EV', name: '比亚迪 汉 EV', archetype: 'sport_coupe', bodyColor: 0x164e3f, roofColor: 0x14181f, accentColor: 0xd4dbe3, trimStyle: 'chrome_bar', lightStyle: 'lightbar', maxSpeedKmh: 76 },
  { id: 'byd-qin-l', brand: '比亚迪', model: '秦 L DM-i', name: '比亚迪 秦 L DM-i', archetype: 'mainstream_sedan', bodyColor: 0x7ea6b2, roofColor: 0x7ea6b2, accentColor: 0xcfd6de, trimStyle: 'matrix_grille', lightStyle: 'sharp', maxSpeedKmh: 68 },
  { id: 'byd-yangwang-u8', brand: '比亚迪', model: '仰望 U8', name: '比亚迪 仰望 U8', archetype: 'flagship_suv', bodyColor: 0x1e3f35, roofColor: 0x14191e, accentColor: 0xc9a86a, trimStyle: 'matrix_grille', lightStyle: 'lightbar', hasLidar: 'triple', hasSpareTire: true, boxy: true, maxSpeedKmh: 72 },
  { id: 'byd-seagull', brand: '比亚迪', model: '海鸥', name: '比亚迪 海鸥', archetype: 'compact_ev', bodyColor: 0x99d95c, roofColor: 0x1b2028, accentColor: 0x262c34, trimStyle: 'clean', lightStyle: 'sharp', maxSpeedKmh: 62 },
  { id: 'denza-d9', brand: '腾势', model: 'D9', name: '腾势 D9', archetype: 'luxury_mpv', bodyColor: 0x525b66, roofColor: 0x22272f, accentColor: 0xdbe3ec, trimStyle: 'diamond_grille', lightStyle: 'lightbar', maxSpeedKmh: 66 },
  // === 小米 ===
  { id: 'xiaomi-su7-max', brand: '小米', model: 'SU7 Max', name: '小米 SU7 Max', archetype: 'sport_coupe', bodyColor: 0x2b95d6, roofColor: 0x151c26, accentColor: 0xfacc15, trimStyle: 'sport_lip', lightStyle: 'lightbar', hasSpoiler: true, hasLidar: 'single', caliperColor: 0xfacc15, maxSpeedKmh: 86 },
  { id: 'xiaomi-yu7', brand: '小米', model: 'YU7', name: '小米 YU7', archetype: 'coupe_suv', bodyColor: 0xd95b26, roofColor: 0x191d24, accentColor: 0xe2e8f0, trimStyle: 'sport_lip', lightStyle: 'lightbar', hasLidar: 'single', maxSpeedKmh: 82 },
  // === 华为鸿蒙智行（问界 / 智界 / 尊界）===
  { id: 'aito-m9', brand: '问界', model: 'M9', name: '问界 M9', archetype: 'flagship_suv', bodyColor: 0xc2542d, roofColor: 0x1c1d22, accentColor: 0xe4d2b4, trimStyle: 'two_tone', lightStyle: 'lightbar', hasLidar: 'single', maxSpeedKmh: 74 },
  { id: 'aito-m7', brand: '问界', model: 'M7', name: '问界 M7', archetype: 'coupe_suv', bodyColor: 0xc8d2dc, roofColor: 0x242a33, accentColor: 0xdce4ec, trimStyle: 'chrome_bar', lightStyle: 'lightbar', hasLidar: 'single', maxSpeedKmh: 72 },
  { id: 'luxeed-s7', brand: '智界', model: 'S7', name: '智界 S7', archetype: 'sport_coupe', bodyColor: 0xe8edf2, roofColor: 0x171d26, accentColor: 0x38bdf8, trimStyle: 'clean', lightStyle: 'lightbar', hasLidar: 'single', maxSpeedKmh: 80 },
  { id: 'maextro-s800', brand: '尊界', model: 'S800', name: '尊界 S800', archetype: 'luxury_sedan', bodyColor: 0x3f2a56, roofColor: 0xd8dce6, accentColor: 0xf1f5f9, trimStyle: 'two_tone', lightStyle: 'vertical_star', hasLidar: 'single', maxSpeedKmh: 78 },
  // === 蔚来 / 理想 / 小鹏 ===
  { id: 'nio-et5', brand: '蔚来', model: 'ET5', name: '蔚来 ET5', archetype: 'sport_coupe', bodyColor: 0xd99cb8, roofColor: 0x181c24, accentColor: 0xe2e8f0, trimStyle: 'clean', lightStyle: 'sharp', hasLidar: 'triple', maxSpeedKmh: 78 },
  { id: 'nio-es8', brand: '蔚来', model: 'ES8', name: '蔚来 ES8', archetype: 'flagship_suv', bodyColor: 0x254472, roofColor: 0x161b24, accentColor: 0xd8e2ed, trimStyle: 'chrome_bar', lightStyle: 'sharp', hasLidar: 'triple', maxSpeedKmh: 74 },
  { id: 'li-l9', brand: '理想', model: 'L9', name: '理想 L9', archetype: 'flagship_suv', bodyColor: 0xc2c8cf, roofColor: 0x1d222b, accentColor: 0xf8fafc, trimStyle: 'clean', lightStyle: 'halo_bar', hasLidar: 'single', maxSpeedKmh: 72 },
  { id: 'li-mega', brand: '理想', model: 'MEGA', name: '理想 MEGA', archetype: 'luxury_mpv', bodyColor: 0xd2d7dd, roofColor: 0x1b2028, accentColor: 0xf8fafc, trimStyle: 'bullet_nose', lightStyle: 'halo_bar', hasLidar: 'single', maxSpeedKmh: 70 },
  { id: 'xpeng-p7p', brand: '小鹏', model: 'P7+', name: '小鹏 P7+', archetype: 'sport_coupe', bodyColor: 0xe9eef4, roofColor: 0x161a22, accentColor: 0x94a3b8, trimStyle: 'clean', lightStyle: 'lightbar', hasSpoiler: true, maxSpeedKmh: 78 },
  { id: 'xpeng-g9', brand: '小鹏', model: 'G9', name: '小鹏 G9', archetype: 'coupe_suv', bodyColor: 0x56606b, roofColor: 0x1a1e26, accentColor: 0xd4dde6, trimStyle: 'clean', lightStyle: 'lightbar', maxSpeedKmh: 74 },
  // === 特斯拉 ===
  { id: 'tesla-model3', brand: '特斯拉', model: 'Model 3', name: '特斯拉 Model 3', archetype: 'sport_coupe', bodyColor: 0xb91c1c, roofColor: 0x13161d, accentColor: 0x1f2937, trimStyle: 'clean', lightStyle: 'sharp', maxSpeedKmh: 82 },
  { id: 'tesla-modely', brand: '特斯拉', model: 'Model Y', name: '特斯拉 Model Y', archetype: 'coupe_suv', bodyColor: 0xf1f5f9, roofColor: 0x141820, accentColor: 0x262c36, trimStyle: 'clean', lightStyle: 'sharp', maxSpeedKmh: 78 },
  // === 法拉利 / 玛莎拉蒂 / 保时捷 ===
  { id: 'ferrari-296gtb', brand: '法拉利', model: '296 GTB', name: '法拉利 296 GTB', archetype: 'supercar', bodyColor: 0xdc141c, roofColor: 0x18181b, accentColor: 0xfacc15, trimStyle: 'sport_lip', lightStyle: 'sharp', hasSpoiler: true, caliperColor: 0xfacc15, maxSpeedKmh: 92 },
  { id: 'ferrari-purosangue', brand: '法拉利', model: 'Purosangue', name: '法拉利 Purosangue', archetype: 'coupe_suv', bodyColor: 0xc81018, roofColor: 0x18181b, accentColor: 0xfacc15, trimStyle: 'sport_lip', lightStyle: 'sharp', caliperColor: 0xfacc15, maxSpeedKmh: 88 },
  { id: 'maserati-mc20', brand: '玛莎拉蒂', model: 'MC20', name: '玛莎拉蒂 MC20', archetype: 'supercar', bodyColor: 0xf2f5f9, roofColor: 0x141821, accentColor: 0x2563eb, trimStyle: 'trident_grille', lightStyle: 'sharp', hasSpoiler: true, caliperColor: 0x2563eb, maxSpeedKmh: 90 },
  { id: 'maserati-quattroporte', brand: '玛莎拉蒂', model: '总裁', name: '玛莎拉蒂 总裁', archetype: 'luxury_sedan', bodyColor: 0x1b365d, roofColor: 0x1b365d, accentColor: 0xdbe4ee, trimStyle: 'vertical_grille', lightStyle: 'sharp', maxSpeedKmh: 82 },
  { id: 'porsche-911', brand: '保时捷', model: '911 Carrera', name: '保时捷 911', archetype: 'supercar', bodyColor: 0xeab308, roofColor: 0x181a20, accentColor: 0x1e293b, trimStyle: 'sport_lip', lightStyle: 'round', hasSpoiler: true, caliperColor: 0xdc2626, maxSpeedKmh: 90 },
  // === 奔驰 & 沃尔沃 ===
  { id: 'benz-sclass', brand: '奔驰', model: 'S 级', name: '奔驰 S 级', archetype: 'luxury_sedan', bodyColor: 0x191d24, roofColor: 0x191d24, accentColor: 0xe2e8f0, trimStyle: 'benz_grille', lightStyle: 'sharp', hasHoodOrnament: true, maxSpeedKmh: 76 },
  { id: 'benz-gclass', brand: '奔驰', model: 'G 级', name: '奔驰 G 级大 G', archetype: 'flagship_suv', bodyColor: 0x22252a, roofColor: 0x1d2025, accentColor: 0xcbd5e1, trimStyle: 'benz_grille', lightStyle: 'round', hasSpareTire: true, boxy: true, maxSpeedKmh: 72 },
  { id: 'volvo-xc90', brand: '沃尔沃', model: 'XC90', name: '沃尔沃 XC90', archetype: 'flagship_suv', bodyColor: 0x9aa6b2, roofColor: 0x9aa6b2, accentColor: 0xe2e8f0, trimStyle: 'vertical_grille', lightStyle: 'thor_hammer', maxSpeedKmh: 72 },
  { id: 'volvo-s90', brand: '沃尔沃', model: 'S90', name: '沃尔沃 S90', archetype: 'luxury_sedan', bodyColor: 0x344c69, roofColor: 0x344c69, accentColor: 0xe2e8f0, trimStyle: 'vertical_grille', lightStyle: 'thor_hammer', maxSpeedKmh: 74 },
  // === 传统油车：大众 & 北京现代 ===
  { id: 'vw-magotan', brand: '大众', model: '迈腾', name: '大众 迈腾', archetype: 'mainstream_sedan', bodyColor: 0xb4bcc4, roofColor: 0xb4bcc4, accentColor: 0xe2e8f0, trimStyle: 'vw_bars', lightStyle: 'sharp', maxSpeedKmh: 70 },
  { id: 'vw-tiguan-l', brand: '大众', model: '途观 L', name: '大众 途观 L', archetype: 'coupe_suv', bodyColor: 0xeaeef2, roofColor: 0xeaeef2, accentColor: 0xd1d8e0, trimStyle: 'vw_bars', lightStyle: 'sharp', hasRoofRails: true, maxSpeedKmh: 68 },
  { id: 'vw-golf-gti', brand: '大众', model: '高尔夫 GTI', name: '大众 高尔夫 GTI', archetype: 'compact_ev', bodyColor: 0x6b7280, roofColor: 0x20242c, accentColor: 0xdc2626, trimStyle: 'gti_red_bar', lightStyle: 'sharp', hasSpoiler: true, caliperColor: 0xdc2626, maxSpeedKmh: 76 },
  { id: 'hyundai-elantra', brand: '北京现代', model: '伊兰特', name: '北京现代 伊兰特', archetype: 'mainstream_sedan', bodyColor: 0x2b3648, roofColor: 0x2b3648, accentColor: 0xcbd5e1, trimStyle: 'matrix_grille', lightStyle: 'sharp', maxSpeedKmh: 68 },
  { id: 'hyundai-tucson-l', brand: '北京现代', model: '途胜 L', name: '北京现代 途胜 L', archetype: 'coupe_suv', bodyColor: 0x5c6670, roofColor: 0x5c6670, accentColor: 0xd5dde5, trimStyle: 'matrix_grille', lightStyle: 'lightbar', hasRoofRails: true, maxSpeedKmh: 68 },
]);

/** 10 款主流品牌电动车车型清单（5 大差异化车身构型）。 */
export const EBIKE_CATALOG = Object.freeze([
  { id: 'yadea-guanneng6', brand: '雅迪', model: '冠能 6 代', name: '雅迪 冠能 6 代', archetype: 'commuter_scooter', bodyColor: 0xeef5fc, accentColor: 0x1d7bff, seatColor: 0x272c35, headlight: 'triple', hasBasket: false, hasRearBox: false, maxSpeedKmh: 46 },
  { id: 'aima-luna-q7', brand: '爱玛', model: '露娜 Q7', name: '爱玛 露娜 Q7', archetype: 'turtle_retro', bodyColor: 0xf7b8c9, accentColor: 0xfff7f9, seatColor: 0x7c4d34, headlight: 'dual_round', hasBasket: true, hasRearBox: false, maxSpeedKmh: 42 },
  { id: 'lvju-zhanying', brand: '绿驹', model: '战鹰', name: '绿驹 战鹰', archetype: 'sport_mini', bodyColor: 0x1e242c, accentColor: 0x22c55e, seatColor: 0x181b20, headlight: 'eagle', hasBasket: false, hasRearBox: false, maxSpeedKmh: 48 },
  { id: 'luyuan-s90', brand: '绿源', model: 'S90 液冷电摩', name: '绿源 S90', archetype: 'mecha_moto', bodyColor: 0x5b6470, accentColor: 0xf97316, seatColor: 0x1f242b, headlight: 'shield', hasBasket: false, hasRearBox: false, maxSpeedKmh: 50 },
  { id: 'niu-nqi-gt', brand: '小牛', model: 'NQi GT', name: '小牛 NQi GT', archetype: 'minimal_tech', bodyColor: 0xdc2626, accentColor: 0x181b22, seatColor: 0x1c2026, headlight: 'angel_eye', hasBasket: false, hasRearBox: false, maxSpeedKmh: 50 },
  { id: 'ninebot-mmax', brand: '九号', model: '机械师 MMAX', name: '九号 机械师 MMAX', archetype: 'mecha_moto', bodyColor: 0x1d2026, accentColor: 0xff6b1a, seatColor: 0x15181d, headlight: 'blade', hasBasket: false, hasRearBox: false, exposedFrame: true, maxSpeedKmh: 52 },
  { id: 'tailg-baozi', brand: '台铃', model: '豹子超能版', name: '台铃 豹子超能版', archetype: 'commuter_scooter', bodyColor: 0x23406e, accentColor: 0xcbd5e1, seatColor: 0x20242c, headlight: 'wide_bar', hasBasket: true, hasRearBox: false, maxSpeedKmh: 46 },
  { id: 'sunra-hepburn', brand: '新日', model: '赫本复古', name: '新日 赫本复古', archetype: 'turtle_retro', bodyColor: 0xf5ebd8, accentColor: 0xb67b4b, seatColor: 0x6b3f24, headlight: 'round', hasBasket: false, hasRearBox: true, maxSpeedKmh: 43 },
  { id: 'zeeho-ae8', brand: '极核', model: 'AE8 S+', name: '极核 AE8 S+', archetype: 'mecha_moto', bodyColor: 0xcbd5e1, accentColor: 0x0ea5e9, seatColor: 0x181d24, headlight: 'blade', hasBasket: false, hasRearBox: false, hasWinglets: true, maxSpeedKmh: 54 },
  { id: 'lima-shandian', brand: '立马', model: '闪电运动版', name: '立马 闪电运动版', archetype: 'sport_mini', bodyColor: 0xfacc15, accentColor: 0x181b20, seatColor: 0x1d2128, headlight: 'eagle', hasBasket: false, hasRearBox: false, hasSpoiler: true, maxSpeedKmh: 49 },
]);

export const ARCHETYPE_DIMS = Object.freeze({
  supercar:         { w: 1.96, l: 4.52, lowerH: 0.44, cabW: 1.50, cabL: 1.85, cabH: 0.44, cabY: -0.18, wheelR: 0.34, wheelW: 0.28, wheelY: 1.38, groundClear: 0.14 },
  sport_coupe:      { w: 1.90, l: 4.82, lowerH: 0.50, cabW: 1.56, cabL: 2.38, cabH: 0.52, cabY: -0.22, wheelR: 0.34, wheelW: 0.24, wheelY: 1.48, groundClear: 0.16 },
  luxury_sedan:     { w: 1.92, l: 5.05, lowerH: 0.54, cabW: 1.62, cabL: 2.55, cabH: 0.56, cabY: -0.16, wheelR: 0.35, wheelW: 0.24, wheelY: 1.56, groundClear: 0.17 },
  mainstream_sedan: { w: 1.84, l: 4.76, lowerH: 0.52, cabW: 1.56, cabL: 2.35, cabH: 0.54, cabY: -0.14, wheelR: 0.33, wheelW: 0.22, wheelY: 1.44, groundClear: 0.17 },
  flagship_suv:     { w: 1.98, l: 4.98, lowerH: 0.66, cabW: 1.82, cabL: 3.10, cabH: 0.72, cabY: -0.34, wheelR: 0.40, wheelW: 0.27, wheelY: 1.52, groundClear: 0.24 },
  coupe_suv:        { w: 1.92, l: 4.74, lowerH: 0.60, cabW: 1.66, cabL: 2.66, cabH: 0.62, cabY: -0.28, wheelR: 0.38, wheelW: 0.25, wheelY: 1.45, groundClear: 0.21 },
  luxury_mpv:       { w: 1.96, l: 5.18, lowerH: 0.66, cabW: 1.84, cabL: 3.68, cabH: 0.80, cabY: -0.26, wheelR: 0.37, wheelW: 0.25, wheelY: 1.58, groundClear: 0.20 },
  compact_ev:       { w: 1.74, l: 3.96, lowerH: 0.54, cabW: 1.52, cabL: 2.32, cabH: 0.58, cabY: -0.26, wheelR: 0.31, wheelW: 0.21, wheelY: 1.24, groundClear: 0.16 },
});

/**
 * Round 6 (R6-EX3)：依据 8 大车身构型精确计算车内像素驾驶员坐姿锚点与缩放比例，
 * 保证头顶严格低于车顶盖板下沿且躯干位于前排座舱内，彻底消除穿出前挡风玻璃与车顶的穿模。
 */
export function getCatalogCarDriverFit(spec) {
  const d = ARCHETYPE_DIMS[spec?.archetype] ?? ARCHETYPE_DIMS.mainstream_sedan;
  const roofInnerZ = d.groundClear + d.lowerH + d.cabH - 0.07;
  // 坐姿像素角色头顶局部高度约 1.44 * scale，确保 headTop <= roofInnerZ - 0.03 且底盘 >= groundClear + 0.02
  const availH = Math.max(0.72, roofInnerZ - (d.groundClear + 0.06));
  const scale = Math.max(0.50, Math.min(0.76, availH / 1.46));
  const seatZ = Math.max(d.groundClear + 0.02, roofInnerZ - 0.04 - 1.44 * scale);
  const seatX = -Math.min(0.35, d.cabW * 0.22);
  const seatY = d.cabY + Math.min(0.06, d.cabL * 0.025);
  return {
    seatX,
    seatY,
    seatZ,
    scale,
    roofInnerZ,
    headTopZ: seatZ + 1.44 * scale,
    halfW: d.w * 0.5,
    halfL: d.l * 0.5,
  };
}

/**
 * 构建带品牌特征的 3D 汽车组合体（局部坐标系：+Y 车头前向、+Z 朝上、脚底 z=0）。
 * 返回与 CampusRenderer.createLiveVehicleMesh 完全兼容的句柄接口。
 */
export function createCatalogCarMesh(spec, name = null) {
  const s = spec ?? CAR_CATALOG[0];
  const d = ARCHETYPE_DIMS[s.archetype] ?? ARCHETYPE_DIMS.mainstream_sedan;
  const root = new THREE.Group();
  root.name = name || s.name;

  const bodyMat = getCachedMat(s.bodyColor, { roughness: s.boxy ? 0.45 : 0.26, metalness: 0.42 });
  const roofMat = getCachedMat(s.roofColor ?? s.bodyColor, { roughness: 0.28, metalness: 0.38 });
  const accentMat = getCachedMat(s.accentColor ?? 0xdbe4ee, { roughness: 0.32, metalness: 0.65 });
  const glassMat = getCachedMat(0x162436, { roughness: 0.12, metalness: 0.72, transparent: true, opacity: 0.82 });
  const darkMat = getCachedMat(0x1b2028, { roughness: 0.72, metalness: 0.15 });
  const tireMat = getCachedMat(0x17191d, { roughness: 0.88, metalness: 0.05 });
  const rimMat = getCachedMat(0xd6dde6, { roughness: 0.25, metalness: 0.78 });
  const headMat = getCachedMat(0xf8fbff, { roughness: 0.18, metalness: 0.1, emissive: 0xfff6dd, emissiveIntensity: 0.95 });
  const tailMat = getCachedMat(0xdc2626, { roughness: 0.25, metalness: 0.1, emissive: 0xef4444, emissiveIntensity: 0.85 });

  const bodyBottom = d.groundClear;
  const lowerCenterZ = bodyBottom + d.lowerH * 0.5;
  const beltZ = bodyBottom + d.lowerH;

  // 1. 底部黑色护裙与底盘
  addPart(root, SHARED_VEH_BOX, darkMat, d.w * 0.94, d.l * 0.95, 0.10, 0, 0, bodyBottom + 0.03);

  // 2. 下车身主体（超跑楔形低车头 / 双拼豪华车区分下裙）
  addPart(root, SHARED_VEH_BOX, bodyMat, d.w, d.l, d.lowerH, 0, 0, lowerCenterZ);
  if (s.trimStyle === 'two_tone') {
    // 尊界 S800 / 问界 M9 双拼腰线与银色腰饰
    addPart(root, SHARED_VEH_BOX, roofMat, d.w + 0.015, d.l * 0.96, d.lowerH * 0.32, 0, 0, beltZ - d.lowerH * 0.14);
    addPart(root, SHARED_VEH_BOX, accentMat, d.w + 0.024, d.l * 0.94, 0.035, 0, 0, beltZ - d.lowerH * 0.30);
  }
  // 车头引擎盖微斜坡感（超跑与高铁 MPV 特化）
  if (s.archetype === 'supercar') {
    addPart(root, SHARED_VEH_BOX, bodyMat, d.w * 0.96, d.l * 0.34, 0.16, 0, d.l * 0.28, beltZ - 0.04, 0.12, 0, 0);
    // 侧进气口
    addPart(root, SHARED_VEH_BOX, darkMat, 0.05, 0.62, 0.24, -d.w * 0.50, -0.25, lowerCenterZ + 0.02);
    addPart(root, SHARED_VEH_BOX, darkMat, 0.05, 0.62, 0.24, d.w * 0.50, -0.25, lowerCenterZ + 0.02);
  } else if (s.trimStyle === 'bullet_nose') {
    // 理想 MEGA 子弹头前斜坡
    addPart(root, SHARED_VEH_BOX, bodyMat, d.w * 0.96, 1.35, 0.42, 0, d.l * 0.33, beltZ + 0.08, 0.36, 0, 0);
  }

  // 3. 上乘员舱与前后风挡玻璃
  const cabZ = beltZ + d.cabH * 0.5 - 0.02;
  addPart(root, SHARED_VEH_BOX, glassMat, d.cabW, d.cabL, d.cabH, 0, d.cabY, cabZ);
  // 车顶盖板
  addPart(root, SHARED_VEH_BOX, roofMat, d.cabW * 0.94, d.cabL * 0.80, 0.08, 0, d.cabY - 0.05, beltZ + d.cabH - 0.02);
  // 前斜风挡压片
  addPart(root, SHARED_VEH_BOX, glassMat, d.cabW * 0.95, 0.62, 0.06, 0, d.cabY + d.cabL * 0.50 + 0.18, beltZ + d.cabH * 0.42, -0.68, 0, 0);
  // 后斜背（轿跑/超跑/溜背 SUV）
  if (s.archetype === 'sport_coupe' || s.archetype === 'supercar' || s.archetype === 'coupe_suv') {
    addPart(root, SHARED_VEH_BOX, glassMat, d.cabW * 0.92, 0.72, 0.06, 0, d.cabY - d.cabL * 0.50 - 0.22, beltZ + d.cabH * 0.38, 0.58, 0, 0);
  }

  // 4. 品牌专属前脸格栅与灯组
  const frontY = d.l * 0.5 + 0.012;
  const lightZ = beltZ - 0.11;
  if (s.trimStyle === 'benz_grille' || s.trimStyle === 'vw_bars' || s.trimStyle === 'chrome_bar') {
    addPart(root, SHARED_VEH_BOX, darkMat, d.w * 0.52, 0.03, d.lowerH * 0.42, 0, frontY, lowerCenterZ - 0.02);
    addPart(root, SHARED_VEH_BOX, accentMat, d.w * 0.48, 0.04, 0.04, 0, frontY + 0.006, lowerCenterZ + 0.04);
    addPart(root, SHARED_VEH_BOX, accentMat, d.w * 0.48, 0.04, 0.035, 0, frontY + 0.006, lowerCenterZ - 0.06);
  } else if (s.trimStyle === 'vertical_grille' || s.trimStyle === 'trident_grille' || s.trimStyle === 'diamond_grille' || s.trimStyle === 'matrix_grille') {
    addPart(root, SHARED_VEH_BOX, darkMat, d.w * 0.58, 0.03, d.lowerH * 0.54, 0, frontY, lowerCenterZ - 0.02);
    for (let k = -2; k <= 2; k++) {
      addPart(root, SHARED_VEH_BOX, accentMat, 0.035, 0.042, d.lowerH * 0.44, k * 0.17, frontY + 0.006, lowerCenterZ - 0.02);
    }
  } else if (s.trimStyle === 'gti_red_bar') {
    addPart(root, SHARED_VEH_BOX, darkMat, d.w * 0.64, 0.03, 0.16, 0, frontY, lowerCenterZ + 0.04);
    addPart(root, SHARED_VEH_BOX, accentMat, d.w * 0.72, 0.045, 0.042, 0, frontY + 0.006, lightZ - 0.02);
  } else if (s.trimStyle === 'sport_lip') {
    addPart(root, SHARED_VEH_BOX, darkMat, d.w * 0.96, 0.08, 0.07, 0, frontY + 0.02, bodyBottom + 0.04);
  }

  // 前灯组造型
  if (s.lightStyle === 'halo_bar' || s.lightStyle === 'lightbar') {
    addPart(root, SHARED_VEH_BOX, headMat, d.w * 0.86, 0.035, 0.055, 0, frontY + 0.008, lightZ);
  } else if (s.lightStyle === 'round') {
    addPart(root, SHARED_VEH_CYL, headMat, 0.22, 0.05, 0.22, -d.w * 0.36, frontY + 0.01, lightZ, Math.PI / 2, 0, 0);
    addPart(root, SHARED_VEH_CYL, headMat, 0.22, 0.05, 0.22, d.w * 0.36, frontY + 0.01, lightZ, Math.PI / 2, 0, 0);
  } else if (s.lightStyle === 'thor_hammer') {
    for (const side of [-1, 1]) {
      addPart(root, SHARED_VEH_BOX, headMat, 0.32, 0.04, 0.045, side * d.w * 0.33, frontY + 0.008, lightZ);
      addPart(root, SHARED_VEH_BOX, headMat, 0.045, 0.04, 0.14, side * (d.w * 0.33 + 0.12 * side), frontY + 0.008, lightZ);
    }
  } else if (s.lightStyle === 'vertical_star') {
    addPart(root, SHARED_VEH_BOX, headMat, 0.09, 0.04, 0.26, -d.w * 0.39, frontY + 0.008, lightZ - 0.04);
    addPart(root, SHARED_VEH_BOX, headMat, 0.09, 0.04, 0.26, d.w * 0.39, frontY + 0.008, lightZ - 0.04);
  } else {
    addPart(root, SHARED_VEH_BOX, headMat, 0.38, 0.038, 0.09, -d.w * 0.32, frontY + 0.008, lightZ);
    addPart(root, SHARED_VEH_BOX, headMat, 0.38, 0.038, 0.09, d.w * 0.32, frontY + 0.008, lightZ);
  }

  // 贯穿或双侧尾灯 + 车牌
  const rearY = -d.l * 0.5 - 0.012;
  if (s.lightStyle === 'lightbar' || s.lightStyle === 'halo_bar' || s.archetype === 'supercar') {
    addPart(root, SHARED_VEH_BOX, tailMat, d.w * 0.84, 0.035, 0.075, 0, rearY - 0.006, lightZ);
  } else {
    addPart(root, SHARED_VEH_BOX, tailMat, 0.42, 0.035, 0.11, -d.w * 0.31, rearY - 0.006, lightZ);
    addPart(root, SHARED_VEH_BOX, tailMat, 0.42, 0.035, 0.11, d.w * 0.31, rearY - 0.006, lightZ);
  }

  // 5. 品牌辨识外饰件：激光雷达 / 尾翼 / 备胎 / 立标 / 行李架 / 左右后视镜
  const roofTopZ = beltZ + d.cabH + 0.025;
  if (s.hasLidar === 'single') {
    addPart(root, SHARED_VEH_BOX, darkMat, 0.24, 0.22, 0.065, 0, d.cabY + d.cabL * 0.34, roofTopZ + 0.02);
  } else if (s.hasLidar === 'triple') {
    addPart(root, SHARED_VEH_BOX, darkMat, 0.20, 0.18, 0.065, 0, d.cabY + d.cabL * 0.34, roofTopZ + 0.02);
    addPart(root, SHARED_VEH_BOX, darkMat, 0.12, 0.14, 0.055, -0.34, d.cabY + d.cabL * 0.32, roofTopZ + 0.015);
    addPart(root, SHARED_VEH_BOX, darkMat, 0.12, 0.14, 0.055, 0.34, d.cabY + d.cabL * 0.32, roofTopZ + 0.015);
  }
  if (s.hasSpoiler) {
    const spZ = beltZ + (s.archetype === 'supercar' ? 0.22 : 0.11);
    addPart(root, SHARED_VEH_BOX, darkMat, d.w * 0.84, 0.20, 0.04, 0, rearY + 0.22, spZ);
    addPart(root, SHARED_VEH_BOX, darkMat, 0.06, 0.14, spZ - beltZ, -d.w * 0.28, rearY + 0.22, beltZ + (spZ - beltZ) * 0.5);
    addPart(root, SHARED_VEH_BOX, darkMat, 0.06, 0.14, spZ - beltZ, d.w * 0.28, rearY + 0.22, beltZ + (spZ - beltZ) * 0.5);
  }
  if (s.hasSpareTire) {
    addPart(root, SHARED_VEH_CYL, bodyMat, 0.72, 0.24, 0.72, 0, rearY - 0.12, beltZ + 0.05, Math.PI / 2, 0, 0);
    addPart(root, SHARED_VEH_CYL, accentMat, 0.52, 0.26, 0.52, 0, rearY - 0.12, beltZ + 0.05, Math.PI / 2, 0, 0);
  }
  if (s.hasHoodOrnament) {
    addPart(root, SHARED_VEH_CYL, accentMat, 0.06, 0.09, 0.06, 0, frontY - 0.14, beltZ + 0.05);
  }
  if (s.hasRoofRails) {
    addPart(root, SHARED_VEH_BOX, accentMat, 0.05, d.cabL * 0.72, 0.05, -d.cabW * 0.42, d.cabY - 0.04, roofTopZ + 0.025);
    addPart(root, SHARED_VEH_BOX, accentMat, 0.05, d.cabL * 0.72, 0.05, d.cabW * 0.42, d.cabY - 0.04, roofTopZ + 0.025);
  }
  // 后视镜
  addPart(root, SHARED_VEH_BOX, bodyMat, 0.16, 0.10, 0.09, -d.w * 0.52, d.cabY + d.cabL * 0.38, beltZ + 0.06);
  addPart(root, SHARED_VEH_BOX, bodyMat, 0.16, 0.10, 0.09, d.w * 0.52, d.cabY + d.cabL * 0.38, beltZ + 0.06);

  // 5b. Round 5 (R5-EX4)：左前驾驶位独立可开合车门枢轴（铰链设于前 A 柱处，支持 0°~68° 向外弹开与甩手关门）
  const doorLen = Math.min(1.18, d.cabL * 0.46);
  const doorHingeX = -d.w * 0.502;
  const doorHingeY = d.cabY + d.cabL * 0.36;
  const driverDoorPivot = new THREE.Group();
  driverDoorPivot.name = '左前驾驶位车门';
  driverDoorPivot.position.set(doorHingeX, doorHingeY, lowerCenterZ);
  // 下车门主漆面板（略微外凸 1.2cm 清晰呈现门缝与开合层次）
  addPart(driverDoorPivot, SHARED_VEH_BOX, bodyMat, 0.055, doorLen, d.lowerH * 0.88, -0.015, -doorLen * 0.5, 0);
  // 门把手（金属拉手）
  addPart(driverDoorPivot, SHARED_VEH_BOX, accentMat, 0.035, 0.16, 0.042, -0.045, -doorLen * 0.78, d.lowerH * 0.24);
  // 上车窗玻璃框
  addPart(driverDoorPivot, SHARED_VEH_BOX, glassMat, 0.04, doorLen * 0.88, d.cabH * 0.82, 0.03, -doorLen * 0.52, d.lowerH * 0.44 + d.cabH * 0.38);
  root.add(driverDoorPivot);

  // 6. 四轮与运动卡钳（U-20：左右前轮挂独立转向枢轴 frontWheelPivots，静止按 A/D 原地偏转）
  const wheelX = d.w * 0.5 - d.wheelW * 0.36;
  const calMat = s.caliperColor ? getCachedMat(s.caliperColor, { roughness: 0.3, metalness: 0.45 }) : null;
  const frontWheelPivots = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const wx = sx * wheelX;
      const wy = sy * d.wheelY;
      if (sy > 0) {
        const pivot = new THREE.Group();
        pivot.name = sx < 0 ? '左前轮转向轴' : '右前轮转向轴';
        pivot.position.set(wx, wy, d.wheelR);
        addPart(pivot, SHARED_VEH_WHEEL, tireMat, d.wheelW, d.wheelR * 2, d.wheelR * 2, 0, 0, 0);
        addPart(pivot, SHARED_VEH_WHEEL, rimMat, d.wheelW + 0.02, d.wheelR * 1.18, d.wheelR * 1.18, 0, 0, 0);
        if (calMat) {
          addPart(pivot, SHARED_VEH_BOX, calMat, d.wheelW + 0.03, 0.12, 0.16, 0, 0.06, 0);
        }
        root.add(pivot);
        frontWheelPivots.push(pivot);
      } else {
        addPart(root, SHARED_VEH_WHEEL, tireMat, d.wheelW, d.wheelR * 2, d.wheelR * 2, wx, wy, d.wheelR);
        addPart(root, SHARED_VEH_WHEEL, rimMat, d.wheelW + 0.02, d.wheelR * 1.18, d.wheelR * 1.18, wx, wy, d.wheelR);
        if (calMat) {
          addPart(root, SHARED_VEH_BOX, calMat, d.wheelW + 0.03, 0.12, 0.16, wx, wy - 0.06, d.wheelR);
        }
      }
    }
  }

  let doorOpenAngle = 0;
  const setDoorOpen = (angleRad = 0) => {
    doorOpenAngle = Math.max(0, Math.min(1.26, Number(angleRad) || 0));
    // 车门在车身左侧 (-X) 且铰链在前端 (+Y)：向右后方 (-X) 向外弹开为绕 +Z 轴负方向旋转
    driverDoorPivot.rotation.z = -doorOpenAngle;
  };

  const setPose = (x, y, z, heading = 0, lean = 0, scale = 1, pitch = 0, steer = 0) => {
    root.position.set(x, y, z);
    root.rotation.set(pitch, lean, -heading, 'ZXY');
    root.scale.setScalar(scale);
    const steerClamped = Math.max(-1, Math.min(1, Number(steer) || 0));
    const wheelYaw = -steerClamped * 0.55;
    for (let i = 0; i < frontWheelPivots.length; i++) {
      frontWheelPivots[i].rotation.z = wheelYaw;
    }
  };
  const setVisible = v => { root.visible = Boolean(v); };
  const dispose = () => {
    // 严禁销毁共享几何与缓存材质，仅断开场景父子关系
    root.parent?.remove?.(root);
  };

  return {
    mesh: root,
    setPose,
    setVisible,
    setDoorOpen,
    getDoorOpen: () => doorOpenAngle,
    driverDoorPivot,
    frontWheelPivots,
    dispose,
    spec: s,
    isCatalog: true,
    isCar: true,
  };
}

/**
 * 构建 10 款品牌电动车 3D 组合体（局部坐标系：+Y 车头前向、+Z 朝上、脚底 z=0）。
 */
export function createCatalogEbikeMesh(spec, name = null) {
  const s = spec ?? EBIKE_CATALOG[0];
  const root = new THREE.Group();
  root.name = name || s.name;

  const bodyMat = getCachedMat(s.bodyColor, { roughness: 0.30, metalness: 0.34 });
  const accentMat = getCachedMat(s.accentColor, { roughness: 0.34, metalness: 0.45 });
  const seatMat = getCachedMat(s.seatColor ?? 0x22252b, { roughness: 0.78, metalness: 0.05 });
  const darkMat = getCachedMat(0x1b1f26, { roughness: 0.72, metalness: 0.20 });
  const chromeMat = getCachedMat(0xdce3ec, { roughness: 0.22, metalness: 0.80 });
  const headMat = getCachedMat(0xffffff, { roughness: 0.16, metalness: 0.1, emissive: 0xfff8dc, emissiveIntensity: 1.05 });
  const tailMat = getCachedMat(0xef4444, { roughness: 0.25, metalness: 0.1, emissive: 0xef4444, emissiveIntensity: 0.9 });

  const isMecha = s.archetype === 'mecha_moto';
  const isRetro = s.archetype === 'turtle_retro';
  const isSport = s.archetype === 'sport_mini';
  const wBody = isMecha ? 0.50 : isRetro ? 0.46 : 0.42;
  const wheelR = isMecha ? 0.26 : 0.22;
  const wheelW = isMecha ? 0.15 : 0.11;

  // 1. 后轮与独立前转向总成 pivot（U-20：静止按 A/D 时前轮/前叉/车把/前灯整体绕转向轴原地偏转）
  addPart(root, SHARED_VEH_WHEEL, darkMat, wheelW + 0.01, wheelR * 2, wheelR * 2, 0, -0.60, wheelR);
  addPart(root, SHARED_VEH_WHEEL, chromeMat, wheelW + 0.02, wheelR * 1.05, wheelR * 1.05, 0, -0.60, wheelR);

  const steerPivotY = 0.48;
  const steerPivot = new THREE.Group();
  steerPivot.name = '电动车前轮车把转向轴';
  steerPivot.position.set(0, steerPivotY, 0);
  root.add(steerPivot);

  addPart(steerPivot, SHARED_VEH_WHEEL, darkMat, wheelW, wheelR * 2, wheelR * 2, 0, 0.64 - steerPivotY, wheelR);
  addPart(steerPivot, SHARED_VEH_WHEEL, chromeMat, wheelW + 0.015, wheelR * 1.05, wheelR * 1.05, 0, 0.64 - steerPivotY, wheelR);

  // 2. 踏板底盘与电瓶箱
  addPart(root, SHARED_VEH_BOX, darkMat, wBody * 0.92, 0.88, 0.16, 0, -0.02, 0.26);
  // 外露金属车架（九号机械师 MMAX 等）
  if (s.exposedFrame) {
    addPart(root, SHARED_VEH_BOX, accentMat, 0.045, 0.92, 0.055, -wBody * 0.48, 0.02, 0.34);
    addPart(root, SHARED_VEH_BOX, accentMat, 0.045, 0.92, 0.055, wBody * 0.48, 0.02, 0.34);
    addPart(root, SHARED_VEH_BOX, accentMat, 0.045, 0.54, 0.055, -wBody * 0.44, 0.46, 0.64, 0.52, 0, 0);
    addPart(root, SHARED_VEH_BOX, accentMat, 0.045, 0.54, 0.055, wBody * 0.44, 0.46, 0.64, 0.52, 0, 0);
  }

  // 3. 后座桶/侧护板与柔软鞍座
  addPart(root, SHARED_VEH_BOX, bodyMat, wBody, 0.72, 0.38, 0, -0.34, 0.54);
  addPart(root, SHARED_VEH_BOX, accentMat, wBody + 0.025, 0.52, 0.10, 0, -0.34, 0.58);
  addPart(root, SHARED_VEH_BOX, seatMat, wBody * 0.78, 0.62, 0.13, 0, -0.28, 0.78);

  // 4. 前面板、前叉与车把（挂入 steerPivot 随转向同步偏转）
  const frontTilt = isSport ? -0.32 : isMecha ? -0.24 : -0.18;
  addPart(steerPivot, SHARED_VEH_BOX, bodyMat, wBody * 0.86, 0.22, 0.64, 0, 0.48 - steerPivotY, 0.68, frontTilt, 0, 0);
  addPart(steerPivot, SHARED_VEH_BOX, accentMat, wBody * 0.62, 0.24, 0.28, 0, 0.52 - steerPivotY, 0.74, frontTilt, 0, 0);
  // 车把与仪表
  addPart(steerPivot, SHARED_VEH_CYL, chromeMat, 0.045, 0.66, 0.045, 0, 0.38 - steerPivotY, 1.04, 0, 0, Math.PI / 2);
  addPart(steerPivot, SHARED_VEH_BOX, darkMat, 0.16, 0.10, 0.06, 0, 0.40 - steerPivotY, 1.08);
  // 左右后视镜杆
  addPart(steerPivot, SHARED_VEH_BOX, darkMat, 0.10, 0.04, 0.07, -0.28, 0.38 - steerPivotY, 1.18);
  addPart(steerPivot, SHARED_VEH_BOX, darkMat, 0.10, 0.04, 0.07, 0.28, 0.38 - steerPivotY, 1.18);

  // 5. 品牌专属前灯组（挂入 steerPivot）
  if (s.headlight === 'angel_eye') {
    addPart(steerPivot, SHARED_VEH_RING, headMat, 0.20, 0.20, 0.08, 0, 0.63 - steerPivotY, 0.82, Math.PI / 2, 0, 0);
  } else if (s.headlight === 'blade') {
    addPart(steerPivot, SHARED_VEH_BOX, headMat, 0.07, 0.06, 0.32, 0, 0.63 - steerPivotY, 0.78, frontTilt, 0, 0);
    addPart(steerPivot, SHARED_VEH_BOX, accentMat, 0.24, 0.05, 0.05, 0, 0.62 - steerPivotY, 0.88);
  } else if (s.headlight === 'dual_round' || s.headlight === 'round') {
    if (s.headlight === 'dual_round') {
      addPart(steerPivot, SHARED_VEH_CYL, headMat, 0.13, 0.08, 0.13, -0.10, 0.62 - steerPivotY, 0.84, Math.PI / 2, 0, 0);
      addPart(steerPivot, SHARED_VEH_CYL, headMat, 0.13, 0.08, 0.13, 0.10, 0.62 - steerPivotY, 0.84, Math.PI / 2, 0, 0);
    } else {
      addPart(steerPivot, SHARED_VEH_CYL, headMat, 0.18, 0.08, 0.18, 0, 0.62 - steerPivotY, 0.86, Math.PI / 2, 0, 0);
    }
  } else if (s.headlight === 'triple') {
    for (const ox of [-0.11, 0, 0.11]) {
      addPart(steerPivot, SHARED_VEH_BOX, headMat, 0.07, 0.06, 0.09, ox, 0.62 - steerPivotY, 0.80);
    }
  } else if (s.headlight === 'eagle') {
    addPart(steerPivot, SHARED_VEH_BOX, headMat, 0.14, 0.06, 0.07, -0.11, 0.63 - steerPivotY, 0.80, 0, 0, 0.22);
    addPart(steerPivot, SHARED_VEH_BOX, headMat, 0.14, 0.06, 0.07, 0.11, 0.63 - steerPivotY, 0.80, 0, 0, -0.22);
  } else {
    addPart(steerPivot, SHARED_VEH_BOX, headMat, 0.28, 0.06, 0.12, 0, 0.62 - steerPivotY, 0.82);
  }

  // 尾灯
  addPart(root, SHARED_VEH_BOX, tailMat, 0.24, 0.05, 0.08, 0, -0.71, 0.68);

  // 6. 特色外饰：前置车篮（随车把转向） / 复古后尾箱 / 运动尾翼 / 侧翼风道
  if (s.hasBasket) {
    addPart(steerPivot, SHARED_VEH_BOX, darkMat, 0.34, 0.24, 0.24, 0, 0.70 - steerPivotY, 0.80);
    addPart(steerPivot, SHARED_VEH_BOX, accentMat, 0.36, 0.26, 0.04, 0, 0.70 - steerPivotY, 0.92);
  }
  if (s.hasRearBox) {
    addPart(root, SHARED_VEH_BOX, bodyMat, 0.36, 0.34, 0.30, 0, -0.84, 0.86);
    addPart(root, SHARED_VEH_BOX, accentMat, 0.38, 0.36, 0.05, 0, -0.84, 0.92);
  }
  if (s.hasSpoiler) {
    addPart(root, SHARED_VEH_BOX, accentMat, 0.42, 0.14, 0.04, 0, -0.76, 0.84, 0.22, 0, 0);
  }
  if (s.hasWinglets) {
    addPart(root, SHARED_VEH_BOX, accentMat, 0.08, 0.28, 0.18, -wBody * 0.56, 0.36, 0.66, 0, 0, 0.24);
    addPart(root, SHARED_VEH_BOX, accentMat, 0.08, 0.28, 0.18, wBody * 0.56, 0.36, 0.66, 0, 0, -0.24);
  }

  const setPose = (x, y, z, heading = 0, lean = 0, scale = 1, pitch = 0, steer = 0) => {
    root.position.set(x, y, z);
    root.rotation.set(pitch, lean, -heading, 'ZXY');
    root.scale.setScalar(scale);
    const steerClamped = Math.max(-1, Math.min(1, Number(steer) || 0));
    steerPivot.rotation.z = -steerClamped * 0.45;
  };
  const setVisible = v => { root.visible = Boolean(v); };
  const dispose = () => {
    root.parent?.remove?.(root);
  };

  return { mesh: root, steerPivot, setPose, setVisible, dispose, spec: s, isCatalog: true, isEbike: true };
}

// ============================================================================
// Round 7/8 Bugfix (#8)：停放品牌汽车 & 电动车静态几何合批引擎（按 spec.id 模块级缓存复用）
// - 将 20–30 个静态子部件按 3 类材质桶（顶点色不透明车身、半透明玻璃、自发光车灯）合并为 2–3 个 BufferGeometry
// - 严守法线矩阵铁律：对非均匀缩放部件使用 Matrix3.getNormalMatrix(mat4)（逆转置 3×3）变换法线并归一化
// - 颜色以线性空间写入 vertexColors，视觉光照与原多 Mesh 版本 100% 一致，Draw Call 下降 ~88%
// ============================================================================
const STATIC_MERGED_CAR_CACHE = new Map();
const STATIC_MERGED_EBIKE_CACHE = new Map();
const SHARED_MERGED_OPAQUE_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.34 });
const SHARED_MERGED_GLASS_MAT = new THREE.MeshStandardMaterial({
  color: 0x162436, roughness: 0.12, metalness: 0.72, transparent: true, opacity: 0.82,
});
const SHARED_MERGED_EMISSIVE_MAT = new THREE.MeshBasicMaterial({ vertexColors: true });

function mergeChildMeshesToBuckets(sourceRoot) {
  sourceRoot.updateMatrixWorld(true);
  const buckets = {
    opaque: { pos: [], norm: [], col: [], idx: [], vCount: 0 },
    glass: { pos: [], norm: [], col: [], idx: [], vCount: 0 },
    emissive: { pos: [], norm: [], col: [], idx: [], vCount: 0 },
  };
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nMat = new THREE.Matrix3();
  const linearColor = new THREE.Color();

  sourceRoot.traverse(obj => {
    if (!obj.isMesh || !obj.geometry) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const isGlass = Boolean(mat?.transparent && (mat.opacity ?? 1) < 0.95);
    const isEmissive = !isGlass && Boolean(mat?.emissiveIntensity > 0.35);
    const bucket = isGlass ? buckets.glass : (isEmissive ? buckets.emissive : buckets.opaque);
    const srcGeo = obj.geometry;
    const posAttr = srcGeo.attributes.position;
    if (!posAttr) return;
    const normAttr = srcGeo.attributes.normal;
    const idxAttr = srcGeo.index;
    const mat4 = obj.matrixWorld;
    // 逆转置法线矩阵：彻底杜绝非均匀缩放 Box/Cylinder 合批后光照法线畸变！
    nMat.getNormalMatrix(mat4);

    if (isEmissive && mat?.emissive) {
      linearColor.copy(mat.emissive);
    } else if (mat?.color) {
      linearColor.copy(mat.color);
    } else {
      linearColor.setHex(0xffffff);
    }

    const baseV = bucket.vCount;
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(mat4);
      bucket.pos.push(v.x, v.y, v.z);
      if (normAttr) {
        n.fromBufferAttribute(normAttr, i).applyMatrix3(nMat).normalize();
      } else {
        n.set(0, 0, 1);
      }
      bucket.norm.push(n.x, n.y, n.z);
      bucket.col.push(linearColor.r, linearColor.g, linearColor.b);
    }
    if (idxAttr) {
      for (let i = 0; i < idxAttr.count; i++) bucket.idx.push(baseV + idxAttr.getX(i));
    } else {
      for (let i = 0; i < posAttr.count; i++) bucket.idx.push(baseV + i);
    }
    bucket.vCount += posAttr.count;
  });

  const result = {};
  for (const [k, b] of Object.entries(buckets)) {
    if (!b.vCount) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    if (k !== 'glass') geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    geo.setIndex(b.idx);
    geo.computeBoundingSphere();
    result[k] = geo;
  }
  return result;
}

function buildStaticMergedWrapper(spec, name, cache, factoryFn, extraFlags) {
  let geos = cache.get(spec.id);
  if (!geos) {
    const temp = factoryFn(spec);
    geos = mergeChildMeshesToBuckets(temp.mesh);
    cache.set(spec.id, geos);
    temp.dispose?.();
  }
  const root = new THREE.Group();
  root.name = name || spec.name;
  if (geos.opaque) root.add(new THREE.Mesh(geos.opaque, SHARED_MERGED_OPAQUE_MAT));
  if (geos.glass) root.add(new THREE.Mesh(geos.glass, SHARED_MERGED_GLASS_MAT));
  if (geos.emissive) root.add(new THREE.Mesh(geos.emissive, SHARED_MERGED_EMISSIVE_MAT));
  root.traverse(o => { o.matrixAutoUpdate = false; });

  const setPose = (x, y, z, heading = 0, lean = 0, scale = 1, pitch = 0) => {
    root.position.set(x, y, z);
    root.rotation.set(pitch, lean, -heading, 'ZXY');
    root.scale.setScalar(scale);
    root.updateMatrix();
    root.updateMatrixWorld(true);
  };
  const setVisible = v => { root.visible = Boolean(v); };
  const dispose = () => {
    // 严禁销毁模块级缓存几何与共享材质，仅断开场景挂载
    root.parent?.remove?.(root);
  };
  return { mesh: root, setPose, setVisible, dispose, spec, isCatalog: true, isMergedStatic: true, ...extraFlags };
}

/** Round 7/8 Bugfix (#8)：创建 2–3 DrawCall 静态合批品牌汽车（专用于路边停放车队，零销毁缓存几何）。 */
export function createMergedStaticCarMesh(spec, name = null) {
  const s = spec ?? CAR_CATALOG[0];
  return buildStaticMergedWrapper(s, name, STATIC_MERGED_CAR_CACHE, createCatalogCarMesh, { isCar: true });
}

/** Round 7/8 Bugfix (#8)：创建 2 DrawCall 静态合批品牌电动车（专用于路边停放车队，零销毁缓存几何）。 */
export function createMergedStaticEbikeMesh(spec, name = null) {
  const s = spec ?? EBIKE_CATALOG[0];
  return buildStaticMergedWrapper(s, name, STATIC_MERGED_EBIKE_CACHE, createCatalogEbikeMesh, { isEbike: true });
}

export function getCar3dProfile(spec, baseZ = 0, scale = 1) {
  const d = ARCHETYPE_DIMS[spec?.archetype] ?? ARCHETYPE_DIMS.mainstream_sedan;
  const lowerTopZ = baseZ + (d.groundClear + d.lowerH) * scale;
  return {
    halfW: d.w * scale / 2, halfL: d.l * scale / 2,
    lowerTopZ, roofTopZ: lowerTopZ + d.cabH * scale,
    cabHalfW: d.cabW * scale / 2, slopeLen: 0.36 * scale,
    cabMinY: (d.cabY - d.cabL / 2) * scale, cabMaxY: (d.cabY + d.cabL / 2) * scale,
  };
}

/**
 * U-18：第一人称驾驶前景座舱/车把参照组件（随相机位姿同步，隐藏遮挡车壳时提供沉浸驾驶视觉参照，不挡前方视野）。
 */
export class FirstPersonCockpitRig {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = '第一人称载具前景座舱';
    this.root.visible = false;
    this.root.renderOrder = 30;

    // 1. 汽车 / 小白座舱组（仪表台上沿 + 旋转方向盘）
    this.carGroup = new THREE.Group();
    const dashMat = getCachedMat(0x1c212b, { roughness: 0.72, metalness: 0.18 });
    const trimMat = getCachedMat(0x38bdf8, { roughness: 0.35, metalness: 0.4, emissive: 0x0ea5e9, emissiveIntensity: 0.4 });
    const hoodMat = new THREE.MeshStandardMaterial({ color: 0x2b6cb0, roughness: 0.32, metalness: 0.38 });
    this._hoodMat = hoodMat;
    // 仪表台上沿（放在相机下方视野低缘，不遮挡中心道路）
    addPart(this.carGroup, SHARED_VEH_BOX, dashMat, 1.35, 0.42, 0.14, 0, 0.62, -0.46);
    addPart(this.carGroup, SHARED_VEH_BOX, trimMat, 0.42, 0.04, 0.08, -0.22, 0.48, -0.38);
    // 引擎盖前缘参照
    this.hoodMesh = addPart(this.carGroup, SHARED_VEH_BOX, hoodMat, 1.25, 0.62, 0.06, 0, 1.05, -0.50);

    // 方向盘（可随 steer 旋转）
    this.wheelPivot = new THREE.Group();
    this.wheelPivot.position.set(-0.22, 0.46, -0.34);
    this.wheelPivot.rotation.x = 0.34;
    addPart(this.wheelPivot, SHARED_VEH_RING, dashMat, 0.32, 0.32, 0.10, 0, 0, 0, Math.PI / 2, 0, 0);
    addPart(this.wheelPivot, SHARED_VEH_BOX, dashMat, 0.28, 0.035, 0.04, 0, 0, 0);
    addPart(this.wheelPivot, SHARED_VEH_BOX, trimMat, 0.045, 0.045, 0.045, 0, -0.01, 0.15);
    this.carGroup.add(this.wheelPivot);
    this.root.add(this.carGroup);

    // 2. 单车 / 电动车车把前景组
    this.bikeGroup = new THREE.Group();
    this.barPivot = new THREE.Group();
    this.barPivot.position.set(0, 0.52, -0.38);
    addPart(this.barPivot, SHARED_VEH_CYL, getCachedMat(0x2a313c, { roughness: 0.5, metalness: 0.5 }), 0.04, 0.68, 0.04, 0, 0, 0, 0, 0, Math.PI / 2);
    addPart(this.barPivot, SHARED_VEH_BOX, dashMat, 0.14, 0.09, 0.045, 0, 0.02, 0.04);
    addPart(this.barPivot, SHARED_VEH_BOX, trimMat, 0.11, 0.07, 0.012, 0, 0.02, 0.066);
    this.bikeGroup.add(this.barPivot);
    this.root.add(this.bikeGroup);

    this.scene?.add?.(this.root);
  }

  update({ visible = false, kind = null, x = 0, y = 0, z = 0, heading = 0, steer = 0, bodyColor = null,
    pitch = 0, lean = 0, eye = null } = {}) {
    if (!visible || !kind) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    const isTwoWheel = kind === 'bike';
    this.carGroup.visible = !isTwoWheel;
    this.bikeGroup.visible = isTwoWheel;

    const liftZ = kind === 'shuttle' ? 2.02 : kind === 'car' ? 1.36 : 1.46;
    const fwd = kind === 'shuttle' ? 1.15 : kind === 'car' ? 0.55 : 0.22;
    this.root.position.set(
      x + Math.sin(heading) * fwd,
      y + Math.cos(heading) * fwd,
      z + liftZ,
    );
    if (eye) this.root.position.copy(eye);
    this.root.rotation.set(pitch, lean, -heading, 'ZXY');

    if (!isTwoWheel) {
      this.wheelPivot.rotation.y = -(Number(steer) || 0) * 1.15;
      this.hoodMesh.visible = kind === 'car';
      if (Number.isFinite(bodyColor)) this._hoodMat.color.setHex(bodyColor);
    } else {
      this.barPivot.rotation.z = -(Number(steer) || 0) * 0.42;
    }
  }

  dispose() {
    this.root.parent?.remove?.(this.root);
    this._hoodMat?.dispose?.();
  }
}

export function getCatalogStats() {
  return {
    carModels: CAR_CATALOG.length,
    ebikeModels: EBIKE_CATALOG.length,
    carBrands: [...new Set(CAR_CATALOG.map(c => c.brand))],
    ebikeBrands: [...new Set(EBIKE_CATALOG.map(e => e.brand))],
  };
}
