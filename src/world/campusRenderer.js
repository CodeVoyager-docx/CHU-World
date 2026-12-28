/**
 * CHU-World v2 校园渲染器（Three.js r160 / WebGL2）
 * - 完整保留原版 48 块几何、paint/材质 ID、烘焙遮挡、4 时段、透明玻璃 pass、复色法线、南门校徽/花坛、彩虹桥流光
 * - 接入原版 tex-crowns Cycles 树冠图集 + woodland 远景林木
 * - 过滤室外僵直静态路人（仅保留室内“阅读 · *”读者）
 * - 捕获原版高精「共享单车/助力车」「SUV/两厢车/轿车」「双折门小白」模板与按实例隐显控制
 * - 同步构建 three-mesh-bvh 3D 胶囊体与相机防穿墙碰撞树
 * - 内置轻量晴朗 / 微雨 / 飘雪天气粒子层
 */
import * as THREE from 'three';
import { ByteProgressMeter, decodeChunk } from './assetLoader.js';
import { BIKE_STATIONS, inCommunityPlaza } from './constants.js';
import { BvhWorldCollider } from '../physics/bvhCollider.js';
import {
  carveCanteenStructures,
  carveCorridorStairOpenings,
  carveMakerCafeWallOpening,
} from './campusAdditions.js';

const TEXTURE_KEYS = ['wood', 'pave', 'road', 'grass', 'stone', 'wall', 'plaster', 'tile'];
const QUALITY_INDEX = { low: 0, normal: 1, high: 2 };

const TIME_LIGHT_PRESETS = [
  { sun: 0xfff1d2, sunI: 2.55, rim: 0xd8ebff, rimI: 0.45, sky: 0xbddcff, ground: 0x7f705c, hemiI: 1.25, amb: 0xffffff, ambI: 0.62, fog: 0xaecbe0, near: 160, far: 1600 },
  { sun: 0xffb36b, sunI: 2.7, rim: 0xffd2a6, rimI: 0.55, sky: 0xffd8b8, ground: 0x68555e, hemiI: 1.08, amb: 0xffd8c0, ambI: 0.58, fog: 0xd5a78a, near: 130, far: 1300 },
  { sun: 0x8297d1, sunI: 1.35, rim: 0xaac4ff, rimI: 0.72, sky: 0x7488c4, ground: 0x454961, hemiI: 1.0, amb: 0x8fa6e0, ambI: 0.85, fog: 0x5c6680, near: 110, far: 1100 },
  { sun: 0xa2bdf2, sunI: 1.45, rim: 0xdcebff, rimI: 1.55, sky: 0x5c7db8, ground: 0x3b445c, hemiI: 1.45, amb: 0xaec4ee, ambI: 1.55, fog: 0x0f1a29, near: 95, far: 960 },
];

const CROWN_ROWS = {
  '侧柏1 · 针叶': [0.515, 0.471, 0.779, 0.3673, 0.3599, 0.8824, 0.7512, 0.6731, 0.9721, 0.4109, 0.3891, 0.9776],
  '修剪灌丛 1 · 枝叶': [0.5446, 0.4814, 0.8862, 0.4511, 0.4202, 0.8208, 0.0562, 0.1042, 0.6649, 0.2142, 0.2243, 0.8235],
  '初秋银杏 1 · 枝叶': [0.052, 0.181, 0.6839, 0.2016, 0.3044, 0.8019, 0.3343, 0.4096, 0.933, 0.1452, 0.2527, 0.6604],
  '垂柳 1 · 枝叶': [0.0229, 0.0774, 0.481, 0.1456, 0.1895, 0.6618, 0.1096, 0.1584, 0.7333, 0.2656, 0.2755, 0.9147],
  '垂柳 2 · 枝叶': [-0.0525, 0.0108, 0.4764, 0.0936, 0.1447, 0.6734, 0.3898, 0.3787, 0.9121, 0.382, 0.363, 0.948],
  '广玉兰 1 · 枝叶': [0.2252, 0.2523, 0.8204, 0.4999, 0.4725, 0.954, 0.2012, 0.2418, 0.9189, 0.2223, 0.2576, 1.013],
  '广玉兰 2 · 枝叶': [0.349, 0.3518, 0.8001, 0.1301, 0.1769, 0.818, 0.2402, 0.2686, 0.9478, 0.4518, 0.4303, 1.0802],
  '广玉兰 3 · 枝叶': [0.324, 0.3278, 0.782, 0.4165, 0.4019, 0.8894, 0.067, 0.1169, 0.8031, 0.5019, 0.4527, 1.0415],
  '悬铃木 1 · 枝叶': [0.4795, 0.4712, 0.7346, 0.2914, 0.3182, 0.8487, 0.3475, 0.3583, 0.984, 0.3513, 0.361, 1.0654],
  '悬铃木 2 · 枝叶': [0.1942, 0.2179, 0.5755, 0.3044, 0.3098, 0.7849, 0.4374, 0.4042, 0.9522, 0.1707, 0.2013, 0.9227],
  '新植行道树 1 · 枝叶': [0.2355, 0.2641, 0.7408, 0.1393, 0.1827, 0.7657, 0.2069, 0.2369, 0.8619, 0.3701, 0.363, 0.9823],
  '樱花 1 · 枝叶': [-0.2654, -0.2253, -0.1538, -0.1899, -0.1477, -0.0742, -0.0075, 0.0196, 0.0656, -0.1054, -0.0642, 0.007],
  '紫叶李 1 · 枝叶': [0.4915, 0.4579, 0.6911, 0.2314, 0.3727, 0.6318, 0.2834, 0.3942, 0.6384, 0.1624, 0.3348, 0.5886],
  '紫叶李 2 · 枝叶': [0.291, 0.3779, 0.6081, 0.2311, 0.3722, 0.6103, 0.4302, 0.4675, 0.6674, 0.113, 0.3003, 0.5564],
  '银杏 1 · 枝叶': [0.3759, 0.3706, 0.8636, 0.0795, 0.1416, 0.7163, 0.2973, 0.3144, 0.9479, 0.152, 0.1946, 0.847],
  '银杏 2 · 枝叶': [0.2519, 0.2945, 0.871, 0.3135, 0.3477, 0.932, 0.3269, 0.3586, 0.9796, 0.3628, 0.3769, 1.0878],
  '雪松1 · 针叶': [0.5521, 0.5175, 0.7521, 0.4374, 0.4261, 0.6962, 0.3873, 0.3882, 0.6761, 0.2976, 0.2978, 0.5507],
  '雪松2 · 针叶': [0.461, 0.4353, 0.6653, 0.5056, 0.4816, 0.696, 0.3568, 0.3493, 0.6244, 0.3406, 0.3213, 0.547],
};

const GROUP_RANGES = {
  track: 186,
  bus: 650,
  flower: 48,
  weather: 26,
  roof: 520,
  yard: 70,
  car: 555,
  bike: 95,
  people: 140,
  prop: 115,
  sign: 126,
};

// 仅结构分组在 cuts[lod] 为 0 时向上兜底；细节分组严格尊重原版 cuts[lod] === 0 自动隐去
const STRUCTURAL_GROUPS = new Set([
  'wall', 'hero', 'floor', 'land', 'park', 'sport', 'outside', 'horizon', 'city',
  'roof', 'terrace', 'court', 'basement', 'viaduct', 'emu',
]);

function tileSizeFor(group) {
  if (group === 'leaves') return 28;
  if (group === 'inside') return 72;
  if (['people', 'bike', 'car', 'weather', 'prop', 'sign', 'flower', 'aud0', 'aud1', 'aud2', 'seats'].includes(group)) return 96;
  return 260;
}

function isDriveableCarSpec(spec) {
  if (spec.g !== 'car') return false;
  return /^(城市越野车|两厢车|紧凑型轿车)/.test(spec.name || '');
}

function isRideableBikeSpec(spec) {
  if (spec.g !== 'bike') return false;
  return /^(共享单车|助力单车|电动单车)/.test(spec.name || '');
}

const BAKED_SHUTTLE_DRIVER_COLORS = new Set([
  '193,136,102,0', // 司机皮肤
  '38,52,65,10',   // 司机上衣
  '54,61,68,10',   // 司机裤装
  '23,25,27,0',    // 司机头发
  '44,45,50,10',   // 司机下肢/鞋
  '52,100,129,10', // 司机衣领
  '185,128,94,0',  // 司机面部细节
  '37,31,27,0',
  '53,38,36,0',
  '101,59,50,0',
  '173,115,80,0',
  '178,112,94,0',
]);

/**
 * Round 4：精准剔除 690 号「白色校园摆渡车 · 双折门小白」中烘焙的写实低模司机三角面（原地退化，保持 cuts 完整不变），
 * 保留方向盘、仪表台与驾驶座椅，交由 ShuttleManager 统一挂载像素风司机装束 NPC。
 */
export function stripBakedShuttleDriver(spec, xyz, colors, ind) {
  if (!spec || !xyz?.length || !colors?.length || !ind?.length) return { ind, removed: 0 };
  const c0 = spec.c ?? [0, 0, 0];
  const out = ind.slice();
  let removed = 0;
  for (let i = 0; i + 2 < out.length; i += 3) {
    const a = out[i], b = out[i + 1], d = out[i + 2];
    const keyA = `${colors[a * 4]},${colors[a * 4 + 1]},${colors[a * 4 + 2]},${colors[a * 4 + 3]}`;
    const keyB = `${colors[b * 4]},${colors[b * 4 + 1]},${colors[b * 4 + 2]},${colors[b * 4 + 3]}`;
    const keyD = `${colors[d * 4]},${colors[d * 4 + 1]},${colors[d * 4 + 2]},${colors[d * 4 + 3]}`;
    if (!BAKED_SHUTTLE_DRIVER_COLORS.has(keyA) && !BAKED_SHUTTLE_DRIVER_COLORS.has(keyB) && !BAKED_SHUTTLE_DRIVER_COLORS.has(keyD)) {
      continue;
    }
    const lx = (xyz[a * 3] + xyz[b * 3] + xyz[d * 3]) / 3 + c0[0];
    const ly = (xyz[a * 3 + 1] + xyz[b * 3 + 1] + xyz[d * 3 + 1]) / 3 + c0[1];
    const lz = (xyz[a * 3 + 2] + xyz[b * 3 + 2] + xyz[d * 3 + 2]) / 3 + c0[2];
    if (lx >= -0.72 && lx <= -0.10 && ly >= 0.82 && ly <= 1.98 && lz >= 0.42 && lz <= 1.82) {
      out[i + 1] = a;
      out[i + 2] = a;
      removed++;
    }
  }
  return { ind: removed ? out : ind, removed };
}

function cameraCacheKey(camera, width, height) {
  return `${camera.position.x}|${camera.position.y}|${camera.position.z}|${camera.quaternion.x}|${camera.quaternion.y}|${camera.quaternion.z}|${camera.quaternion.w}|${camera.fov}|${camera.aspect}|${camera.near}|${camera.far}|${width}|${height}`;
}

function buildShadowTexture(occlBytes, shadowMeta, renderer) {
  const size = shadowMeta.size;
  const maxTex = renderer.capabilities.maxTextureSize;
  let w = size[0], h = size[1], raw = occlBytes;
  if (w > maxTex || h > maxTex) {
    const rw = w >> 1, rh = h >> 1;
    const px = new Uint8Array(rw * rh * 2);
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        const offset = (y * 2 * w + x * 2) * 2;
        px[(y * rw + x) * 2] = occlBytes[offset];
        px[(y * rw + x) * 2 + 1] = occlBytes[offset + 1];
      }
    }
    raw = px; w = rw; h = rh;
  }
  const atlas = new THREE.DataTexture(raw, w, h, THREE.RGFormat, THREE.UnsignedByteType);
  atlas.minFilter = THREE.NearestFilter;
  atlas.magFilter = THREE.NearestFilter;
  atlas.generateMipmaps = false;
  atlas.needsUpdate = true;
  return { atlas, w, h };
}

function extractWindowIndices(ind, colors, cuts) {
  const indices = [];
  let start = 0;
  const paneCuts = [];
  for (const end of cuts) {
    for (let i = start; i < end; i += 3) {
      const tag = colors[ind[i] * 4 + 3];
      if (tag >= 3 && tag <= 6 && colors[ind[i + 1] * 4 + 3] === tag && colors[ind[i + 2] * 4 + 3] === tag) {
        indices.push(ind[i], ind[i + 1], ind[i + 2]);
      }
    }
    start = end;
    paneCuts.push(indices.length);
  }
  if (!indices.length) return null;
  const IndexArray = ind.constructor;
  return {
    cuts: paneCuts,
    attr: new THREE.BufferAttribute(new IndexArray(indices), 1),
  };
}

function wateringPlant(spec) {
  // 只认有独立位置的陆生植株。大片合并绿篱、水生植物和树冠不能作为浇水目标。
  if ((spec.r ?? 0) > 12) return null;
  const name = spec.name ?? '';
  if (spec.g === 'flower') return { name: '校园花坛', priority: 3 };
  if (spec.g === 'yard') {
    if (name.includes('郁金香')) return { name: '郁金香', priority: 3 };
    const species = name.match(/黄杨球|金叶女贞|红叶小檗|小叶绿篱|麦冬|彩叶花边|沿阶草|疏剪绿篱/);
    if (species) return { name: species[0], priority: 2 };
  }
  if (spec.g === 'leaves' && name.includes('修剪灌丛')) return { name: '灌木丛', priority: 1 };
  if (spec.g === 'park' && name.includes('绿篱叶簇')) return { name: '绿篱', priority: 1 };
  return null;
}

function buildGateBed(spec, xyz, colors, ind) {
  const red = spec.name.endsWith('red');
  const pos = Array.from(xyz);
  const paint = Array.from(colors);
  const index = Array.from(ind);
  for (let i = 3; i < paint.length; i += 4) paint[i] = 43;
  let seed = red ? 12341 : 8964;
  const next = () => (((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296);
  function point(x, y, z, tone, petal) {
    pos.push(x, y, z);
    const c = petal ? (red ? [174, 39, 35] : [223, 178, 69]) : [48, 82, 32];
    paint.push(Math.round(c[0] * tone), Math.round(c[1] * tone), Math.round(c[2] * tone), 44);
  }
  for (let i = 0; i < 144; i++) {
    const phi = i * 2.399963 + 0.16 * next();
    const r = Math.sqrt((i + 0.5) / 144) * 0.994;
    const a = Math.cos(phi), b = Math.sin(phi);
    const x = 0.493 * r * a, y = 0.427 * r * b, z = 0.1589 * Math.sqrt(1 - r * r) + 0.006 + next() * 0.012;
    const ra = 0.032 + next() * 0.019;
    const spin = next() * 6.28;
    const base = pos.length / 3;
    const shade = 0.704 + next() * 0.332;
    const petal = next() > 0.137;
    point(x, y, z - 0.003, shade * 0.73, petal);
    for (let l = 0; l < 10; l++) {
      const m = spin + l * 0.62831853;
      const s = ra * (l % 2 === 0 ? 0.72 : 1);
      const u = s * Math.cos(m), v = s * Math.sin(m);
      const dip = r * (0.51 + 0.21 * next()) * (a * u + b * v);
      point(x + u, y + v, z + 0.004 + next() * 0.011 - dip, shade * (l % 2 === 0 ? 0.843 : 1.061), petal);
      index.push(base, base + 1 + l, base + 1 + ((l + 1) % 10));
    }
  }
  const nextCuts = [...spec.cuts];
  nextCuts[5] = index.length;
  return [
    { ...spec, cuts: nextCuts, r: (spec.r ?? 1) + 0.065, n: pos.length / 3 },
    new Float32Array(pos),
    new Uint8Array(paint),
    new Uint16Array(index),
  ];
}

const CAR_ROAD_HIGHWAYS = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'service']);

function extractCarRoadSegments(data) {
  const segs = [];
  for (const f of data?.features ?? []) {
    if (f?.geometry?.type !== 'LineString') continue;
    if (!CAR_ROAD_HIGHWAYS.has(f.properties?.highway)) continue;
    const pts = f.geometry.coordinates;
    if (!Array.isArray(pts) || pts.length < 2) continue;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (!a || !b) continue;
      segs.push([a[0], a[1], b[0], b[1]]);
    }
  }
  return segs;
}

function minDistToSegments(px, py, segs) {
  let best2 = Infinity;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const ax = s[0], ay = s[1], bx = s[2], by = s[3];
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 1e-9 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const ex = px - (ax + t * dx);
    const ey = py - (ay + t * dy);
    const d2 = ex * ex + ey * ey;
    if (d2 < best2) best2 = d2;
  }
  return Math.sqrt(best2);
}

// 车棚常混停不同车型和颜色，必须在整校坐标上统计邻车，不能按分块、模板或渲染桶分别统计。
export function buildBikeExclusions(meta = {}, roads = extractCarRoadSegments(meta.data)) {
  const radius = 6.5;
  const grid = new Map();
  const excluded = new Set();
  for (const [specIdx, spec] of (meta.items ?? []).entries()) {
    if (!isRideableBikeSpec(spec)) continue;
    for (const [ti, [x, y]] of (spec.t ?? []).entries()) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const gx = Math.floor(x / radius), gy = Math.floor(y / radius);
      const cell = `${gx},${gy}`;
      if (!grid.has(cell)) grid.set(cell, []);
      grid.get(cell).push({ x, y, gx, gy, id: `${specIdx}:${ti}` });
    }
  }
  function isIsolated(bike) {
    let neighbors = 0;
    for (let i = bike.gx - 1; i <= bike.gx + 1; i++) {
      for (let j = bike.gy - 1; j <= bike.gy + 1; j++) {
        const cell = grid.get(`${i},${j}`);
        if (!cell) continue;
        for (const other of cell) {
          if (other === bike) continue;
          if (Math.hypot(bike.x - other.x, bike.y - other.y) <= radius && ++neighbors === 2) return false;
        }
      }
    }
    return true;
  }
  for (const cell of grid.values()) {
    for (const bike of cell) {
      const { x, y } = bike;
      if (BIKE_STATIONS.some(s => Math.hypot(x - s.x, y - s.y) <= 12)) continue;
      if (minDistToSegments(x, y, roads) < 3.2 || isIsolated(bike)) excluded.add(bike.id);
    }
  }
  return excluded;
}

const ACTIVITY_COLLIDE_GROUPS = new Set(['wall', 'hero', 'floor', 'terrace', 'basement', 'sport', 'park', 'court']);

export class CampusRenderer {
  constructor(canvas, loader, core) {
    this.canvas = canvas;
    this.loader = loader;
    this.core = core;
    this.meta = core.meta;
    this.data = core.meta.data;
    this.nodes = [];
    this.treeDeck = null;
    this._cards = { anchor: [], bounds: [], sampleTile: [], stretch: [] };
    this.bvhCollider = new BvhWorldCollider();
    this.staticPropObstacles = [];
    this.activityObstacles = [];
    this.trashcanAnchors = [];
    this.flowerAnchors = [];
    this._carRoadSegments = extractCarRoadSegments(this.data);
    this.exteriorGround = null;
    this.vehicleRegistry = {
      bikes: [],
      cars: [],
      bikeTemplates: new Map(),
      carTemplates: new Map(),
      shuttleTemplate: null,
      shuttleNumberTemplate: null,
      originalBikeCount: 0,
      originalCarCount: 0,
    };
    this.totalTriangles = 0;
    this.specCount = 0;
    this.quality = 'normal';
    this.timeOfDay = 'day';
    this.timeIndex = 0;
    this.weather = 'clear';
    this.activityMask = 16 | 32;
    this.audience = false;
    this.frameCount = 0;
    this.presentedFrames = 0;
    this.staticHits = 0;
    this._forceDynamic = true;
    this._ready = false;
    this._cacheValid = false;
    this._cacheKey = '';
    this._dimX = 0;
    this._dimY = 0;
    this._rtW = 0;
    this._rtH = 0;
    this._samples = 0;
    this._adaptiveScale = 1.0;
    this._ewmaFrameMs = 16.7;
    this._slowTime = 0;
    this._fastTime = 0;
    this._adaptiveDropTrees = false;
    this._lastPresentAt = 0;
    this._frustum = new THREE.Frustum();
    this._vpMatrix = new THREE.Matrix4();
    this._testSphere = new THREE.Sphere();
    this._zeroMatrix = new Float32Array(16);
    this.lastStats = { drawCalls: 0, triangles: 0, visibleNodes: 0, reused: false, directForward: true };

    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: true, depth: true, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('未能创建 WebGL 2 绘图环境，请使用支持 WebGL 2 的现代浏览器。');
    this.gl = gl;

    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const driver = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    this.isSoftware = /SwiftShader|llvmpipe|Software|Basic Render/i.test(driver);

    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, alpha: false, antialias: true, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.debug.onShaderError = (glc, program, vert, frag) => {
      throw new Error(`着色器编译失败：${glc.getProgramInfoLog(program)} | ${glc.getShaderInfoLog(vert)} | ${glc.getShaderInfoLog(frag)}`);
    };

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(53, 1, 0.12, 12500);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(-68, -134, 62);
    this.camera.lookAt(0, 60, 23);

    this.scene.fog = new THREE.Fog(0xaecbe0, 160, 1600);
    this._initDynamicLights();
    this._initExteriorGround();
    this._initPipeline();
    this._initUniformsAndMaterials();
    this._initWeather();
  }

  _initDynamicLights() {
    this.sunLight = new THREE.DirectionalLight(0xfff1d2, 2.55);
    this.sunLight.name = 'CHU-World Sun Light';
    this.sunLight.position.copy(this._sunDirection()).multiplyScalar(1000);
    this.sunLight.target.position.set(0, 0, 0);
    this.scene.add(this.sunLight, this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xbddcff, 0x7f705c, 1.25);
    this.hemiLight.name = 'CHU-World Hemisphere Z-Up';
    this.hemiLight.position.set(0, 0, 1);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.62);
    this.ambientLight.name = 'CHU-World Ambient Fill';
    this.scene.add(this.ambientLight);

    this.rimLight = new THREE.DirectionalLight(0xd8ebff, 0.45);
    this.rimLight.name = 'CHU-World Back Rim Fill';
    this.rimLight.position.set(-550, 820, 620);
    this.rimLight.target.position.set(0, 0, 0);
    this.scene.add(this.rimLight, this.rimLight.target);
  }

  _sunDirection() {
    return new THREE.Vector3(0.477, -0.782, 1).normalize();
  }

  // U-15 & Round 7/8 Bugfix (#12)：校外大范围基础接地平面（±5000m），使用带开孔 ShapeGeometry
  // 精准挖除鸿渐园 21A/21B 下沉生活荟商业街（含三跑阶梯/天井）、游泳馆下沉泳池及低洼湖区，
  // 且高程降至 z=-0.24m，彻底根治 21 号楼负一入口灰盖板遮挡，同时保持校外四向自由出校无深渊穿帮。
  _initExteriorGround() {
    const outer = new THREE.Shape();
    outer.moveTo(-5000, -5000);
    outer.lineTo(5000, -5000);
    outer.lineTo(5000, 5000);
    outer.lineTo(-5000, 5000);
    outer.closePath();

    const addHole = pts => {
      const hole = new THREE.Path();
      hole.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) hole.lineTo(pts[i][0], pts[i][1]);
      hole.closePath();
      outer.holes.push(hole);
    };

    // 1) 鸿渐园 21A/21B 下沉商业街/三跑主阶梯/西折返坡道全区（D21A.market 旋转矩形 u∈[-55,47], v∈[-25,23]）
    const c = Math.cos(0.029);
    const s = Math.sin(0.029);
    const marketToWorld = (u, v) => [-1167 + c * u + s * v, 106 - s * u + c * v];
    addHole([
      marketToWorld(-55, -25),
      marketToWorld(-55, 23),
      marketToWorld(47, 23),
      marketToWorld(47, -25),
    ]);

    // 2) 游泳馆（SWIM）下沉泳池区域
    addHole([
      [-1030, -174],
      [-1030, -138],
      [-978, -138],
      [-978, -174],
    ]);

    // 3) 明远湖与修远湖核心水域（防 z=-0.24 贴水穿帮）
    addHole([
      [-190, -145],
      [-190, -56],
      [-92, -56],
      [-92, -145],
    ]);
    addHole([
      [-150, 22],
      [-150, 72],
      [-82, 72],
      [-82, 22],
    ]);

    const geo = new THREE.ShapeGeometry(outer);
    const mat = new THREE.MeshLambertMaterial({ color: 0xc2c8be });
    const ground = new THREE.Mesh(geo, mat);
    ground.name = 'CHU-World 校外基础地面';
    ground.position.set(0, 0, -0.24);
    ground.frustumCulled = false;
    ground.matrixAutoUpdate = false;
    ground.updateMatrix();
    this.scene.add(ground);
    this.exteriorGround = ground;
  }

  _initWeather() {
    const count = 900;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 64;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 64;
      positions[i * 3 + 2] = Math.random() * 26;
      seeds[i] = 0.65 + Math.random() * 0.7;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xd9efff,
      size: 0.18,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.name = 'CHU-World Weather Particles';
    pts.frustumCulled = false;
    pts.visible = false;
    pts.renderOrder = 80;
    this.scene.add(pts);
    this.weatherSystem = { points: pts, geo, mat, seeds, count };
  }

  setWeather(weather = 'clear') {
    const valid = ['clear', 'rain', 'snow'].includes(weather) ? weather : 'clear';
    this.weather = valid;
    if (!this.weatherSystem) return valid;
    const { points, mat } = this.weatherSystem;
    if (valid === 'clear') {
      points.visible = false;
    } else if (valid === 'rain') {
      points.visible = true;
      mat.color.setHex(0xcbe8ff);
      mat.size = 0.14;
      mat.opacity = 0.58;
    } else {
      points.visible = true;
      mat.color.setHex(0xffffff);
      mat.size = 0.24;
      mat.opacity = 0.84;
    }
    this._forceDynamic = true;
    return valid;
  }

  _updateWeather(dt, camera) {
    if (!this.weatherSystem || this.weather === 'clear' || !camera) return;
    const { points, geo, seeds, count } = this.weatherSystem;
    points.position.set(camera.position.x, camera.position.y, Math.max(0, camera.position.z - 8));
    const arr = geo.attributes.position.array;
    const fallSpeed = this.weather === 'rain' ? 18.0 : 2.6;
    const driftX = this.weather === 'rain' ? -1.4 : 0.7;
    const now = performance.now() * 0.001;
    for (let i = 0; i < count; i++) {
      const s = seeds[i];
      arr[i * 3 + 2] -= fallSpeed * s * dt;
      arr[i * 3] += (driftX + (this.weather === 'snow' ? Math.sin(now * 1.4 + i) * 0.8 : 0)) * dt;
      if (arr[i * 3 + 2] < -4) {
        arr[i * 3 + 2] = 22 + Math.random() * 6;
        arr[i * 3] = (Math.random() - 0.5) * 64;
        arr[i * 3 + 1] = (Math.random() - 0.5) * 64;
      }
      if (arr[i * 3] < -32) arr[i * 3] += 64;
      if (arr[i * 3] > 32) arr[i * 3] -= 64;
    }
    geo.attributes.position.needsUpdate = true;
  }

  _initPipeline() {
    this.sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
      depthBuffer: true,
      format: THREE.RGBAFormat,
      depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
      samples: 0,
    });
    this.sceneTarget.texture.minFilter = THREE.LinearFilter;
    this.sceneTarget.texture.magFilter = THREE.LinearFilter;

    this.postScene = new THREE.Scene();
    this.screenCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postUniforms = {
      sensor: { value: new THREE.Vector2(1, 1) },
      edgeBoost: { value: 0 },
      deferVignette: { value: 0 },
      depths: { value: this.sceneTarget.depthTexture },
      rgb: { value: this.sceneTarget.texture },
      px: { value: new THREE.Vector2(1, 1) },
      nearZ: { value: 0.12 },
      farZ: { value: 12500 },
      proj: { value: 1 },
      quality: { value: 1 },
      day: { value: 0 },
      indoor: { value: 0 },
    };
    const plane = new THREE.PlaneGeometry(2, 2);
    const fullScreenVertex = 'varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,.99999,1.);}';
    this.resolveMaterial = new THREE.ShaderMaterial({
      uniforms: this.postUniforms,
      vertexShader: fullScreenVertex,
      fragmentShader: this.core.shaders.resolveShader,
      depthTest: false,
      depthWrite: false,
    });
    const resolve = new THREE.Mesh(plane, this.resolveMaterial);
    resolve.frustumCulled = false;
    this.postScene.add(resolve);
    this._fullScreenPlane = plane;
    this._fullScreenVertex = fullScreenVertex;
  }

  _initUniformsAndMaterials() {
    const { meta, core } = this;
    const sh = meta.shadow;
    const shadow = buildShadowTexture(core.occlBytes, sh, this.renderer);
    this.shadowAtlas = shadow.atlas;
    const dummyGateShadow = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
    dummyGateShadow.needsUpdate = true;

    const initialSkyTex = core.skies.day || core.skies.sunset || core.skies.dusk || Object.values(core.skies)[0] || null;
    this.uniforms = {
      sun: { value: new THREE.Vector3(sh.v[3], sh.v[4], 1).normalize() },
      sky: { value: initialSkyTex },
      dMap: { value: shadow.atlas },
      shadowSize: { value: new THREE.Vector2(shadow.w, shadow.h) },
      shadowTransform: { value: new THREE.Vector4(sh.v[0], sh.v[1], sh.v[3], sh.v[4]) },
      shadowScale: { value: (sh.v[2] * shadow.w) / sh.size[0] },
      clipNear: { value: this.camera.near },
      timeOfDay: { value: 0 },
      inside: { value: 0 },
      performance: { value: 1 },
      style: { value: 0 },
      nearTrees: { value: 26 },
      haveSamples: { value: 0 },
      gateStone: { value: core.textures.gategranite },
      gateShadow: { value: dummyGateShadow },
    };
    for (const key of TEXTURE_KEYS) this.uniforms[`${key}Map`] = { value: core.textures[key] };

    const vertexShader = `
      attribute vec4 paint;
      varying vec3 world;
      varying vec3 base;
      varying float code;
      varying float variant;
      #ifdef WS_BRANCHES
        uniform float nearTrees;
        varying float crownMix;
      #endif
      void main(){
        #ifdef WS_BRANCHES
          float dist=length(instanceMatrix[3].xyz-cameraPosition);
          crownMix=smoothstep(nearTrees*.68,nearTrees,dist);
        #endif
        vec4 p=instanceMatrix*vec4(position,1.);
        world=p.xyz;base=paint.rgb/255.;code=paint.a;
        variant=fract(dot(instanceMatrix[3].xy,vec2(.303157,.258719)));
        #ifndef WS_BASIC
        if(code==26.||code==27.){
          vec3 norm=mat3(instanceMatrix)*normal;
          vec2 smoothN=length(norm)>.0001?normalize(norm).xy/max(.19,1.+normalize(norm).z):vec2(0.);
          code+=.235*smoothN.x;
          variant=smoothN.y;
        }
        #endif
        gl_Position=projectionMatrix*viewMatrix*p;
      }
    `;
    const fragmentShader = core.shaders.meshShader;

    this._applyQualityCapabilities();
    const useSamples = (this.supportedSamples[0] ?? 0) > 0;

    this.materials = {
      full: [0, 1].map(i => new THREE.ShaderMaterial({
        uniforms: { ...this.uniforms, style: { value: i } },
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
      })),
      finish: [
        { WS_BASIC: 1 },
        { WS_BASIC: 1, WS_OPAQUE: 1 },
        { WS_BASIC: 1, WS_OPAQUE: 1, WS_STATIC: 1 },
      ].map(defines => new THREE.ShaderMaterial({
        uniforms: { ...this.uniforms, style: { value: 0 } },
        defines,
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
      })),
      pane: [0, 1].map(i => new THREE.ShaderMaterial({
        uniforms: { ...this.uniforms, style: { value: i } },
        defines: { WS_PANE: 1, WS_BASIC: 1 },
        vertexShader,
        fragmentShader,
        transparent: true,
        forceSinglePass: true,
        depthWrite: true,
        side: THREE.DoubleSide,
      })),
      leaves: new THREE.ShaderMaterial({
        uniforms: { ...this.uniforms, style: { value: 0 }, nearTrees: this.uniforms.nearTrees, haveSamples: this.uniforms.haveSamples },
        alphaToCoverage: useSamples,
        defines: { WS_BRANCHES: 1, WS_BASIC: 1, WS_OPAQUE: 1, WS_STATIC: 1 },
        vertexShader,
        fragmentShader,
        side: THREE.DoubleSide,
      }),
    };

    const cloudStart = fragmentShader.indexOf('vec3 cloud(');
    const cloudEnd = fragmentShader.indexOf('float visibleShadow(');
    const cloudFn = cloudStart >= 0 && cloudEnd > cloudStart ? fragmentShader.slice(cloudStart, cloudEnd) : '';
    this.background = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          sky: this.uniforms.sky,
          timeOfDay: this.uniforms.timeOfDay,
          invProjection: { value: this.camera.projectionMatrixInverse },
          camWorld: { value: this.camera.matrixWorld },
        },
        depthWrite: false,
        depthTest: true,
        depthFunc: THREE.EqualDepth,
        vertexShader: this._fullScreenVertex.replace('.99999', '1.0'),
        fragmentShader: `
          varying vec2 tex;
          uniform sampler2D sky;
          uniform mat4 invProjection,camWorld;
          uniform float timeOfDay;
          const float PI=3.14159265;
          ${cloudFn}
          void main(){
            vec3 a=(invProjection*vec4(tex*2.-1.,1.,1.)).xyz;
            vec3 dir=normalize(mat3(camWorld)*a);
            vec3 col=cloud(vec3(dir.xy,max(dir.z,.001)));
            gl_FragColor=vec4(col,1.);
          }
        `,
      }),
    );
    this.background.frustumCulled = false;
    this.background.renderOrder = 100000;
    this.background.name = 'CHU-World Sky';
    this.scene.add(this.background);
    this._initBridgeLeds();
    this._applyTimePreset(0, true);
    this._applyQualityState();
  }

  _surfaceMaterial(colors, group) {
    if (group === 'leaves') return this.materials.leaves;
    if (group === 'inside') return this.materials.full[1];
    let pane = false;
    let reflect = false;
    for (let i = 3; i < colors.length; i += 4) {
      const k = colors[i];
      if (k >= 25) return this.materials.full[0];
      if (k >= 3 && k <= 6) pane = true;
      if (k === 2 || k === 7 || k === 22) reflect = true;
    }
    return this.materials.finish[pane ? 0 : reflect ? 1 : 2];
  }

  _buildGateLettering(spec, xyz, colors, ind) {
    if (typeof document === 'undefined') return;
    const [cx, cy, cz] = spec.c;
    const cs = 0.99988296, sn = -0.0152994;
    const ends = new Float32Array(spec.n * 3);
    for (let j = 0, i = 0; j < colors.length; j += 4, i += 3) {
      if (colors[j] === 237 && colors[j + 1] === 233 && colors[j + 2] === 220 && colors[j + 3] === 15) {
        colors[j + 3] = 41;
      } else if (colors[j] === 255 && colors[j + 1] === 195 && colors[j + 2] === 100 && colors[j + 3] === 23) {
        colors[j + 3] = 42;
        const x = xyz[i] + cx - 2.514;
        const y = xyz[i + 1] + cy + 252.348;
        let s = x * cs + y * sn;
        let z = xyz[i + 2] + cz;
        const w = -0.548 + (-x * sn + y * cs + 0.551) * 0.44;
        const drop = Math.max(0, -0.5295 - w);
        if (z < 1.196 && s > -6.76) {
          z = 1.103 + (z - 0.99) * 0.856;
          s = (s - 1.46) * 1.031 + 1.46;
        }
        xyz[i] = s * cs - w * sn + 2.514 - cx;
        xyz[i + 1] = s * sn + w * cs - 252.348 - cy;
        xyz[i + 2] = z - cz;
        ends[i] = s - drop * 0.61;
        ends[i + 1] = z - drop * 1.01;
        ends[i + 2] = w;
      }
    }
    const mask = document.createElement('canvas');
    mask.width = 4096;
    mask.height = 512;
    const ctx = mask.getContext('2d', { alpha: false });
    if (!ctx) return;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 4096, 512);
    ctx.setTransform(4096 / 24, 0, 0, -512 / 3.2, 2048, 512);
    ctx.fillStyle = '#fff';
    const outline = new Path2D();
    for (let j = 0; j < ind.length; j += 3) {
      let a = ind[j] * 3, b = ind[j + 1] * 3, c = ind[j + 2] * 3;
      if (ends[a + 2] > -0.558 || Math.abs(ends[b + 2] - ends[a + 2]) > 0.001 || Math.abs(ends[c + 2] - ends[a + 2]) > 0.001) continue;
      const x = ends[a], y = ends[a + 1];
      if ((ends[b] - x) * (ends[c + 1] - y) < (ends[c] - x) * (ends[b + 1] - y)) {
        const tmp = b; b = c; c = tmp;
      }
      outline.moveTo(x, y);
      outline.lineTo(ends[b], ends[b + 1]);
      outline.lineTo(ends[c], ends[c + 1]);
      outline.closePath();
    }
    ctx.fill(outline);
    const plate = new THREE.CanvasTexture(mask);
    plate.colorSpace = THREE.NoColorSpace;
    plate.minFilter = THREE.LinearMipmapLinearFilter;
    plate.anisotropy = 2;
    this.uniforms.gateShadow.value = plate;
  }

  _initBridgeLeds() {
    const rows = this.data.info?.TECH1?.bridgeLeds ?? [];
    if (!rows.length) {
      this.ledGroup = null;
      return;
    }
    const positions = new Float32Array(rows.length * 3);
    const linePositions = new Float32Array(rows.length * 6);
    const phases = new Float32Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const x0 = r[0] * 0.001, y0 = r[1] * 0.001, z0 = r[2] * 0.001;
      const x1 = r[3] * 0.001, y1 = r[4] * 0.001, z1 = r[5] * 0.001;
      positions.set([(x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5 + 0.06], i * 3);
      linePositions.set([x0, y0, z0 + 0.04, x1, y1, z1 + 0.04], i * 6);
      phases[i] = i / Math.max(1, rows.length - 1);
    }
    const vertex = `
      attribute float aPhase;
      varying float vPhase;
      uniform float uTime,uPointScale;
      void main(){
        vPhase=aPhase;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(uPointScale*58.0/max(8.0,-mv.z),2.0,13.0);
      }
    `;
    const fragment = `
      precision highp float;
      varying float vPhase;
      uniform float uTime,uActive;
      vec3 palette(float h){
        vec3 ice=vec3(.19,.88,1.), gold=vec3(1.,.88,.47), orchid=vec3(.93,.40,1.), blue=vec3(.28,.5,1.);
        vec3 c=mix(ice,gold,smoothstep(.16,.34,h));
        c=mix(c,orchid,smoothstep(.44,.62,h));
        c=mix(c,blue,smoothstep(.72,.9,h));
        return mix(c,ice,smoothstep(.9,1.,h));
      }
      void main(){
        float wave=.58+.42*sin((vPhase*3.8-uTime*.85)*6.2831853);
        vec3 c=palette(fract(vPhase*2.6+uTime*.105));
        float d=length(gl_PointCoord-.5);
        float a=(1.-smoothstep(.1,.5,d))*uActive*(.34+.66*wave);
        if(a<.012)discard;
        gl_FragColor=vec4(c*(1.15+.65*wave),a);
      }
    `;
    const lineFragment = `
      precision highp float;
      varying float vPhase;
      uniform float uTime,uActive;
      vec3 palette(float h){
        vec3 ice=vec3(.19,.88,1.), gold=vec3(1.,.88,.47), orchid=vec3(.93,.40,1.), blue=vec3(.28,.5,1.);
        vec3 c=mix(ice,gold,smoothstep(.16,.34,h));
        c=mix(c,orchid,smoothstep(.44,.62,h));
        c=mix(c,blue,smoothstep(.72,.9,h));
        return mix(c,ice,smoothstep(.9,1.,h));
      }
      void main(){
        float wave=.4+.6*sin((vPhase*5.-uTime*1.25)*6.2831853);
        vec3 c=palette(fract(vPhase*3.2+uTime*.14));
        gl_FragColor=vec4(c*(.6+.85*wave),uActive*(.18+.32*wave));
      }
    `;
    const uniforms = { uTime: { value: 0 }, uActive: { value: 0 }, uPointScale: { value: 1 } };
    this.ledUniforms = uniforms;

    const pointGeo = new THREE.BufferGeometry();
    pointGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pointGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    const points = new THREE.Points(pointGeo, new THREE.ShaderMaterial({
      uniforms, vertexShader: vertex, fragmentShader: fragment,
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending, fog: false,
    }));
    points.frustumCulled = false;
    points.renderOrder = 30;

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    const linePhases = new Float32Array(rows.length * 2);
    for (let i = 0; i < rows.length; i++) linePhases[i * 2] = linePhases[i * 2 + 1] = phases[i];
    lineGeo.setAttribute('aPhase', new THREE.BufferAttribute(linePhases, 1));
    const lines = new THREE.LineSegments(lineGeo, new THREE.ShaderMaterial({
      uniforms, vertexShader: vertex, fragmentShader: lineFragment,
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending, fog: false,
    }));
    lines.frustumCulled = false;
    lines.renderOrder = 29;
    this.ledGroup = new THREE.Group();
    this.ledGroup.name = '霓远桥动态流光 LED';
    this.ledGroup.add(lines, points);
    this.ledGroup.visible = false;
    this.scene.add(this.ledGroup);
  }

  _applyQualityCapabilities() {
    let samples = [4, 2].filter(n => this.renderer.capabilities.isWebGL2);
    try {
      const levels = fmt => Array.from(this.gl.getInternalformatParameter(this.gl.RENDERBUFFER, fmt, this.gl.SAMPLES) || []);
      const rgb = levels(this.gl.RGBA8);
      const depth = levels(this.gl.DEPTH_COMPONENT24);
      const common = [4, 2].filter(n => rgb.includes(n) && depth.includes(n));
      samples = common.length ? common : [];
    } catch {
      samples = [];
    }
    this.supportedSamples = samples;
  }

  _applyQualityState() {
    const idx = QUALITY_INDEX[this.quality] ?? 1;
    // 关键修复（图三树突然悬空）：normal 画质最低保留 12m 3D 树干显示，绝不骤降到 0 导致只剩悬浮树冠！
    const crownDist = this.quality === 'low' ? 6 : this.quality === 'high' ? 24 : (this._adaptiveDropTrees ? 12 : 16);
    if (this.uniforms) {
      this.uniforms.performance.value = idx;
      this.uniforms.nearTrees.value = crownDist;
    }
    if (this.postUniforms) {
      this.postUniforms.quality.value = this.quality === 'high' ? idx : 0;
      this.postUniforms.edgeBoost.value = 0;
    }
    const usePost = this.quality === 'high';
    const nextSamples = usePost ? (this.supportedSamples[0] ?? 0) : 0;
    this._pendingSamples = nextSamples;
    const actualSamples = usePost
      ? nextSamples
      : (this.gl?.getParameter ? (this.gl.getParameter(this.gl.SAMPLES) || 0) : 0);
    const useAlphaCov = this.quality !== 'low' && actualSamples > 0;
    if (this.uniforms) this.uniforms.haveSamples.value = useAlphaCov ? 1 : 0;
    if (this.materials?.leaves) this.materials.leaves.alphaToCoverage = useAlphaCov;
    if (this.treeDeck?.material) this.treeDeck.material.alphaToCoverage = useAlphaCov;
    this._forceDynamic = true;
  }

  isOnCarRoad(x, y, clearance = 3.2) {
    return minDistToSegments(x, y, this._carRoadSegments) < clearance;
  }

  async init(onProgress = () => {}, options = {}) {
    this._excludedBikes = buildBikeExclusions(this.meta, this._carRoadSegments);
    const chunks = this.core.manifest.geo;
    const signal = options.signal ?? this.loader?.signal ?? null;
    const baseConcurrency = this.loader?.hasMultiSource
      ? Math.max(this.loader?.concurrency ?? 4, 6)
      : (this.loader?.concurrency ?? 4);
    const poolLimit = Math.max(1, Math.min(baseConcurrency, chunks.length));
    const maxReadyAhead = Math.max(poolLimit * 2, 12);

    // 独立并发下载池 + readyBuffers 缓冲：单块慢速或切源重试时绝不阻塞其余几何块继续下载
    const poolAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const onExternalAbort = () => poolAbort?.abort();
    if (signal?.aborted) {
      poolAbort?.abort();
      const err = new Error('场景加载已取消');
      err.name = 'AbortError';
      throw err;
    }
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    const readyBuffers = new Map();
    const waiters = new Map();
    let decodeCursor = 0;
    let nextDownloadIdx = 0;
    let poolError = null;
    const spaceWaiters = [];

    const notifyChunkReady = idx => {
      const fn = waiters.get(idx);
      if (fn) {
        waiters.delete(idx);
        fn();
      }
    };
    const notifyAllWaiters = () => {
      for (const fn of waiters.values()) fn();
      waiters.clear();
      while (spaceWaiters.length) spaceWaiters.shift()();
    };
    const notifySpaceAvailable = () => {
      while (spaceWaiters.length) spaceWaiters.shift()();
    };
    const waitForBufferSpace = () => new Promise(resolve => { spaceWaiters.push(resolve); });
    const waitForChunk = idx => new Promise((resolve, reject) => {
      if (poolError) { reject(poolError); return; }
      if (signal?.aborted) {
        const err = new Error('场景加载已取消');
        err.name = 'AbortError';
        reject(err);
        return;
      }
      if (readyBuffers.has(idx)) { resolve(); return; }
      waiters.set(idx, () => {
        if (poolError) reject(poolError);
        else if (signal?.aborted) {
          const err = new Error('场景加载已取消');
          err.name = 'AbortError';
          reject(err);
        } else resolve();
      });
    });

    const downloadWorker = async () => {
      while (true) {
        if (poolError || signal?.aborted || poolAbort?.signal.aborted) return;
        const idx = nextDownloadIdx++;
        if (idx >= chunks.length) return;
        while (idx - decodeCursor >= maxReadyAhead && !poolError && !signal?.aborted && !poolAbort?.signal.aborted) {
          await waitForBufferSpace();
        }
        if (poolError || signal?.aborted || poolAbort?.signal.aborted) return;
        try {
          const buf = await this.loader.loadGeoChunk(chunks[idx], poolAbort?.signal ?? signal);
          if (poolError || signal?.aborted || poolAbort?.signal.aborted) return;
          readyBuffers.set(idx, buf);
          notifyChunkReady(idx);
        } catch (err) {
          if (!poolError) {
            poolError = err;
            poolAbort?.abort();
            notifyAllWaiters();
          }
          return;
        }
      }
    };

    // 按 48 个几何块精确字节加权汇报进度（优先使用 manifest.sizes，无大小表时平滑回退）
    const geoFiles = new Set(chunks.map(c => c.file));
    const sizeMap = this.core.manifest.sizes && typeof this.core.manifest.sizes === 'object'
      ? this.core.manifest.sizes
      : null;
    const meter = new ByteProgressMeter(chunks.map(c => c.file), 420 * 1024, sizeMap);
    let lastEmitAt = 0;
    const emitProgress = force => {
      const now = Date.now();
      if (!force && now - lastEmitAt < 60) return;
      lastEmitAt = now;
      onProgress(meter.ratio() * 0.90, '搭建三维校园', this.loader?.getTransferInfo?.());
    };
    const removeByteListener = this.loader?.addByteListener
      ? this.loader.addByteListener((rel, loaded, total) => {
        if (!geoFiles.has(rel)) return;
        meter.setProgress(rel, loaded, total);
        emitProgress(false);
      })
      : () => {};

    const workerPromises = Array.from({ length: poolLimit }, () => downloadWorker());
    let first = 0;
    try {
      for (let i = 0; i < chunks.length; i++) {
        if (signal?.aborted) {
          const err = new Error('场景加载已取消');
          err.name = 'AbortError';
          throw err;
        }
        await waitForChunk(i);
        const buf = readyBuffers.get(i);
        readyBuffers.delete(i);
        decodeCursor = i + 1;
        notifySpaceAvailable();
        const entry = chunks[i];
        const end = Number(entry.last);
        decodeChunk(buf, this.meta.items, first, end, (spec, xyz, colors, ind) => {
          this._addSpec(spec, xyz, colors, ind);
        });
        first = end + 1;
        meter.complete(entry.file, sizeMap?.[entry.file] || buf.byteLength);
        emitProgress(true);
        if (i % 3 === 2) await new Promise(resolve => requestAnimationFrame(resolve));
      }
    } finally {
      removeByteListener();
      poolAbort?.abort();
      notifyAllWaiters();
      signal?.removeEventListener('abort', onExternalAbort);
      await Promise.allSettled(workerPromises);
    }
    if (first !== this.meta.items.length) throw new Error('场景分块未完整加载');
    this._buildTreeDeck();
    onProgress(0.92, '构建 3D 碰撞索引', this.loader?.getTransferInfo?.());
    if (typeof options.beforeBvhBuild === 'function') options.beforeBvhBuild(this.bvhCollider);
    // BVH 构建为同步重 CPU 操作，先让浏览器绘制 92% 进度再进入计算
    await new Promise(resolve => requestAnimationFrame(resolve));
    this.bvhCollider.build();
    this._ready = true;
    this._forceDynamic = true;
    onProgress(1, '校园三维场景就绪', this.loader?.getTransferInfo?.());
  }

  _buildTreeDeck() {
    const corona = this.core.crownsMeta;
    const crowns = this.core.crownsTexture;
    if (!corona || !crowns || !this.core.shaders.crownVertex || !this.core.shaders.crownShader) return;

    const crownResponse = new Float32Array(72 * 4);
    corona.names.forEach((name, n) => {
      const row = CROWN_ROWS[name];
      if (!row || n >= 18) return;
      for (let k = 0; k < 4; k++) {
        const start = 16 * n + k * 4;
        crownResponse.set(row.slice(k * 3, k * 3 + 3), start);
        crownResponse[start + 3] = name.includes('樱花') ? 0 : 1;
      }
    });

    const cards = this._cards;
    const list = this.meta.woodland || [];
    const forest = corona.names
      .map((n, i) => (/广玉兰|银杏|悬铃木|雪松/.test(n) && !n.includes('初秋') ? i : -1))
      .filter(i => i >= 0);
    if (forest.length) {
      for (let j = 0; j < list.length; j += 3) {
        const x = list[j] / 10;
        const y = list[j + 1] / 10;
        const s = list[j + 2] / 100;
        const h = x * 0.3098 + y * 0.21923;
        const num = forest[(j * 7 + Math.round(Math.abs(h) * 8)) % forest.length];
        cards.anchor.push(x, y, -0.08);
        cards.bounds.push(x, y, -10000);
        cards.stretch.push(s * 0.943, s);
        cards.sampleTile.push(num % corona.cols, Math.floor(num / corona.cols), h - Math.floor(h));
      }
    }

    const n = cards.anchor.length / 3;
    if (!n) return;
    const pane = new THREE.PlaneGeometry(1, 1);
    const cells = this.isSoftware ? new THREE.BufferGeometry() : new THREE.InstancedBufferGeometry();
    if (this.isSoftware) {
      const index = new Uint32Array(n * 6);
      const quad = pane.index.array;
      for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < 6; i++) index[k++] = j * 4 + quad[i];
      cells.setIndex(new THREE.BufferAttribute(index, 1));
      for (const k of ['position', 'uv']) {
        const a = pane.attributes[k];
        const src = a.array;
        const arr = new Float32Array(n * src.length);
        for (let i = 0; i < arr.length; i += src.length) arr.set(src, i);
        cells.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize));
      }
      for (const [k, src] of Object.entries(cards)) {
        const size = k === 'stretch' ? 2 : 3;
        const arr = new Float32Array(src.length * 4);
        for (let i = 0, j = 0; i < src.length; i += size) {
          for (let v = 0; v < 4; v++) for (let d = 0; d < size; d++) arr[j++] = src[i + d];
        }
        cells.setAttribute(k, new THREE.BufferAttribute(arr, size));
      }
    } else {
      cells.index = pane.index;
      cells.attributes = pane.attributes;
      for (const [k, v] of Object.entries(cards)) {
        cells.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(v), k === 'stretch' ? 2 : 3));
      }
      cells.instanceCount = n;
    }
    this._cards = { anchor: [], bounds: [], sampleTile: [], stretch: [] };

    const mat = new THREE.ShaderMaterial({
      alphaToCoverage: this._pendingSamples > 0,
      uniforms: {
        treeResponse: { value: crownResponse },
        crowns: { value: crowns },
        timeOfDay: this.uniforms.timeOfDay,
        nearTrees: this.uniforms.nearTrees,
        haveSamples: this.uniforms.haveSamples,
        dMap: this.uniforms.dMap,
        shadowSize: this.uniforms.shadowSize,
        shadowTransform: this.uniforms.shadowTransform,
        shadowScale: this.uniforms.shadowScale,
        sheet: { value: new THREE.Vector3(corona.cols, corona.rows, corona.pitch) },
      },
      vertexShader: this.core.shaders.crownVertex,
      fragmentShader: this.core.shaders.crownShader,
      side: THREE.DoubleSide,
    });
    const canopyMesh = new THREE.Mesh(cells, mat);
    canopyMesh.name = 'CHU-World Cycles 树冠图集';
    canopyMesh.renderOrder = 44;
    canopyMesh.frustumCulled = false;
    this.treeDeck = canopyMesh;
    this.scene.add(canopyMesh);
  }

  /**
   * 按实例控制静态车辆/单车显隐。隐藏时写零缩放矩阵，归位时还原 homeMatrix。
   */
  setStaticVehicleVisible(handle, visible) {
    if (!handle?.mesh?.instanceMatrix) return;
    const attr = handle.mesh.instanceMatrix;
    const offset = handle.slotIndex * 16;
    if (visible) {
      attr.array.set(handle.homeMatrix, offset);
    } else {
      attr.array.set(this._zeroMatrix, offset);
    }
    attr.needsUpdate = true;
    this._forceDynamic = true;
  }

  /**
   * 用原版高精度载具模板生成单辆实时可操控模型（严格匹配原版 ShaderMaterial 与 spec.c）。
   * U-20：对于已按局部坐标拆分前轮/车把子网格的烘焙单车模板，生成双 InstancedMesh 组合体并在 setPose(..., steer) 中驱动前轮车把原地偏转。
   */
  createLiveVehicleMesh(template, name = 'Live Vehicle') {
    if (!template?.geometry || !template?.material) return null;
    const c = template.center ?? [0, 0, 0];
    const tmp = new THREE.Matrix4();
    const qRot = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const posVec = new THREE.Vector3();
    const scaleVec = new THREE.Vector3(1, 1, 1);
    const localOffset = new THREE.Vector3(c[0], c[1], c[2]);
    const rotatedOffset = new THREE.Vector3();

    const makeSingleInstanced = (geo, label) => {
      const m = new THREE.InstancedMesh(geo, template.material, 1);
      m.name = label;
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.matrixWorldAutoUpdate = false;
      const a = new THREE.InstancedBufferAttribute(new Float32Array(16), 16);
      a.setUsage(THREE.DynamicDrawUsage);
      m.instanceMatrix = a;
      m.count = 1;
      return { mesh: m, attr: a };
    };

    if (template.rearGeometry && template.frontGeometry) {
      const group = new THREE.Group();
      group.name = name;
      const rear = makeSingleInstanced(template.rearGeometry, `${name}-车身`);
      const front = makeSingleInstanced(template.frontGeometry, `${name}-前轮车把`);
      group.add(rear.mesh, front.mesh);

      const pivotY = Number.isFinite(template.steerPivotY) ? template.steerPivotY : 0.44;
      const px = -c[0], py = pivotY - c[1], pz = -c[2];
      const matToPivot = new THREE.Matrix4().makeTranslation(px, py, pz);
      const matFromPivot = new THREE.Matrix4().makeTranslation(-px, -py, -pz);
      const matSteer = new THREE.Matrix4();
      const frontMat = new THREE.Matrix4();
      let currentSteerAngle = 0;

      const setPose = (x, y, z, heading = 0, lean = 0, scale = 1, pitch = 0, steer = 0) => {
        euler.set(pitch, lean, -heading, 'ZXY');
        qRot.setFromEuler(euler);
        scaleVec.set(scale, scale, scale);
        rotatedOffset.copy(localOffset).multiplyScalar(scale).applyQuaternion(qRot);
        posVec.set(x + rotatedOffset.x, y + rotatedOffset.y, z + rotatedOffset.z);
        tmp.compose(posVec, qRot, scaleVec);
        rear.attr.array.set(tmp.elements, 0);
        rear.attr.needsUpdate = true;

        const steerClamped = Math.max(-1, Math.min(1, Number(steer) || 0));
        currentSteerAngle = -steerClamped * 0.45;
        matSteer.makeRotationZ(currentSteerAngle);
        frontMat.copy(tmp).multiply(matToPivot).multiply(matSteer).multiply(matFromPivot);
        front.attr.array.set(frontMat.elements, 0);
        front.attr.needsUpdate = true;
      };

      const setVisible = v => { group.visible = Boolean(v); };
      const dispose = () => {
        group.parent?.remove?.(group);
        rear.mesh.dispose?.();
        front.mesh.dispose?.();
      };

      return {
        mesh: group,
        rearMesh: rear.mesh,
        frontMesh: front.mesh,
        getSteerAngle: () => currentSteerAngle,
        setPose,
        setVisible,
        dispose,
        template,
      };
    }

    const single = makeSingleInstanced(template.geometry, name);
    const setPose = (x, y, z, heading = 0, lean = 0, scale = 1, pitch = 0) => {
      euler.set(pitch, lean, -heading, 'ZXY');
      qRot.setFromEuler(euler);
      scaleVec.set(scale, scale, scale);
      rotatedOffset.copy(localOffset).multiplyScalar(scale).applyQuaternion(qRot);
      posVec.set(x + rotatedOffset.x, y + rotatedOffset.y, z + rotatedOffset.z);
      tmp.compose(posVec, qRot, scaleVec);
      single.attr.array.set(tmp.elements, 0);
      single.attr.needsUpdate = true;
    };

    const setVisible = v => { single.mesh.visible = Boolean(v); };
    const dispose = () => {
      single.mesh.parent?.remove?.(single.mesh);
      single.mesh.dispose?.();
    };

    return { mesh: single.mesh, setPose, setVisible, dispose, template };
  }

  _addSpec(rawSpec, xyzIn, colorsIn, indIn, sharedBody = null) {
    let spec = rawSpec;
    let xyz = xyzIn;
    let colors = colorsIn;
    let ind = indIn;

    // 1. 彻底过滤全部僵直写实低模路人（含原版室内“阅读 · *”与 basement 写实路人），全校统一 hibuaa 像素方块人画风！
    const isStaticPerson =
      spec.g === 'people' ||
      (spec.g === 'basement' && /^(交谈|驻足|上课途中|骑行|步行|漫步|阅读)/.test(spec.name || ''));
    if (isStaticPerson) {
      this.specCount++;
      return;
    }

    if (!sharedBody) {
      const applyCarve = res => {
        if (!res?.modified) return;
        xyz = res.xyz;
        colors = res.colors;
        ind = res.ind;
        spec = { ...spec, n: xyz.length / 3, cuts: res.cuts };
      };
      if (spec.name?.includes('折廊')) {
        applyCarve(carveCorridorStairOpenings(spec, xyz, colors, ind));
      }
      if (spec.name === 'WMA · 外墙与屋面' || spec.name === 'WMA · 1F · 交通与共享空间') {
        applyCarve(carveMakerCafeWallOpening(spec, xyz, colors, ind));
      }
      if (spec.name?.startsWith('树蕙园 ·') || spec.name?.startsWith('天行健餐厅 ·')) {
        applyCarve(carveCanteenStructures(spec, xyz, colors, ind));
      }
      // 关键修复（图五）：同步剔除修远二区（WX2）1F–5F 西侧楼梯口 x=-263.1 挡路竖栏杆端头（y∈[83.8, 85.4]），视觉与碰撞一致！
      // P2-24：裁剪教室模块烘焙在走廊侧静态网格中的闭合木门板，采用退化三角形原地替换彻底保持 ind.length 与 spec.cuts 精确不变！
      if (spec.g === 'inside' && /^教室模块/.test(spec.name || '')) {
        const out = ind.slice();
        let removed = 0;
        for (let i = 0; i + 2 < out.length; i += 3) {
          const i0 = out[i] * 3, i1 = out[i + 1] * 3, i2 = out[i + 2] * 3;
          const lmx = (xyz[i0] + xyz[i1] + xyz[i2]) / 3;
          const lmy = (xyz[i0 + 1] + xyz[i1 + 1] + xyz[i2 + 1]) / 3;
          const lmz = (xyz[i0 + 2] + xyz[i1 + 2] + xyz[i2 + 2]) / 3;
          const dySpan = Math.max(xyz[i0 + 1], xyz[i1 + 1], xyz[i2 + 1]) - Math.min(xyz[i0 + 1], xyz[i1 + 1], xyz[i2 + 1]);
          if (lmx >= 4.00 && lmx <= 4.30 && lmz <= 0.42 && dySpan <= 1.45 && ((lmy >= -5.00 && lmy <= -3.92) || (lmy >= 3.92 && lmy <= 5.00))) {
            out[i + 1] = out[i];
            out[i + 2] = out[i];
            removed++;
          }
        }
        if (removed) ind = out;
      }
      // 鸿远一区北门。只退化门厅内侧封板和踢脚，不移动玻璃雨棚或改变 LOD 分界。
      if (spec.name === 'WH1 · 外墙与屋面') {
        ind = ind.slice();
        const [cx, cy, cz] = spec.c;
        for (let i = 0; i < ind.length; i += 3) {
          const p = ind[i] * 4;
          const rgb = (colors[p] << 16) | (colors[p + 1] << 8) | colors[p + 2];
          const mat = colors[p + 3];
          if (!(mat === 9 && (rgb === 0x514f50 || rgb === 0x999b99)) && !(mat === 7 && rgb === 0x475362)) continue;
          let j = i;
          for (; j < i + 3; j++) {
            const v = ind[j] * 3;
            const x = xyz[v] + cx, y = xyz[v + 1] + cy, z = xyz[v + 2] + cz;
            if (x < -507.45 || x > -500.90 || y < -77.08 || y > -76.68 ||
                z < 0.30 || z > (rgb === 0x999b99 ? 0.72 : 3.85)) break;
          }
          if (j === i + 3) ind[i + 1] = ind[i + 2] = ind[i];
        }
      }
      // 图四：精确裁剪 1951 5号楼（街口便利店）嵌入楼梯及周边通道的货架/隔断三角面
      // 关键修复：使用建筑局部坐标（xyz + c），彻底消除 0.4398 rad 旋转偏移导致货架未删干净！
      if (spec.g === 'inside' && /一九五一 5 号楼 · 首层室内/.test(spec.name || '')) {
        const c0 = spec.c ?? [0, 0, 0];
        const out = ind.slice();
        let removed = 0;
        for (let i = 0; i + 2 < out.length; i += 3) {
          const i0 = out[i] * 3, i1 = out[i + 1] * 3, i2 = out[i + 2] * 3;
          const lx = (xyz[i0] + xyz[i1] + xyz[i2]) / 3 + c0[0];
          const ly = (xyz[i0 + 1] + xyz[i1 + 1] + xyz[i2 + 1]) / 3 + c0[1];
          const lz = (xyz[i0 + 2] + xyz[i1 + 2] + xyz[i2 + 2]) / 3 + c0[2];
          const p = out[i] * 4;
          const rgb = (colors[p] << 16) | (colors[p + 1] << 8) | colors[p + 2];
          const tube = (rgb === 0xfff7ee || rgb === 0xf0ede4) && lz >= 3.9 && lz <= 4.22;
          // 原货架范围也覆盖了第二盏店内灯的一部分，灯具只按垂直投影判断。
          const remove = tube ? 0.9129 * lx - 0.4082 * ly >= 1.5
            : lx >= 14.5 && lx <= 22.2 && ly >= 27.5 && ly <= 39.2 && lz >= 0.25 && lz <= 4.50;
          if (remove) {
            out[i + 1] = out[i];
            out[i + 2] = out[i];
            removed++;
          }
        }
        if (removed) ind = out;
      }
      // 图二：彻底删除修远二（WX2）1F–5F 新增灰楼梯、楼层牌与电梯（保留平直走廊楼板）
      if (/^WX2 · [1-5]F · 交通与共享空间$/.test(spec.name || '')) {
        const c0 = spec.c ?? [0, 0, 0];
        const t0 = spec.t?.[0] ?? [0, 0, 0, 0, 1, 1, 1];
        const ox = (t0[0] ?? 0) + c0[0] * (t0[4] ?? 1);
        const oy = (t0[1] ?? 0) + c0[1] * (t0[5] ?? 1);
        const oz = (t0[2] ?? 0) + c0[2] * (t0[6] ?? 1);
        const flMatch = spec.name.match(/([1-5])F/);
        const flNum = flMatch ? Number(flMatch[1]) : 1;
        const floorTopZ = [0.31, 4.42, 8.53, 12.63, 16.74][Math.max(0, Math.min(4, flNum - 1))];
        const out = ind.slice();
        let removed = 0;
        for (let i = 0; i + 2 < out.length; i += 3) {
          const a = out[i];
          const i0 = a * 3, i1 = out[i + 1] * 3, i2 = out[i + 2] * 3;
          const mx = (xyz[i0] + xyz[i1] + xyz[i2]) / 3 + ox;
          const my = (xyz[i0 + 1] + xyz[i1 + 1] + xyz[i2 + 1]) / 3 + oy;
          const mz = (xyz[i0 + 2] + xyz[i1 + 2] + xyz[i2 + 2]) / 3 + oz;
          const r = colors[a * 4], g = colors[a * 4 + 1], b = colors[a * 4 + 2];
          const isSlab = (r === 230 && g === 228 && b === 219) || (r === 238 && g === 237 && b === 232);
          if (isSlab && mz <= floorTopZ + 0.08) continue;
          const inGreyStair = mx >= -267.05 && mx <= -262.45 && my >= 83.80 && my <= 90.25;
          const inFloorPlaque = mx >= -267.25 && mx <= -266.55 && my >= 83.62 && my <= 83.90;
          const inElevator = mx >= -264.45 && mx <= -262.10 && my >= 92.52 && my <= 93.15;
          if (inGreyStair || inFloorPlaque || inElevator) {
            out[i + 1] = out[i];
            out[i + 2] = out[i];
            removed++;
          }
        }
        if (removed) ind = out;
      }
      // 图三（关键）：拆除修远二（WX2）西翼与东翼自带楼梯 2F–5F 走廊侧整根连续挡路矮墙 + 三横杆护栏
      // （原横杆跨 y=[79.19, 92.71] 为单根长条三角面，此处整条清除后由 buildWX2Patches 在两侧 [79.20,83.22] 与 [88.68,92.70] 精准重建，留空中间楼梯口！）
      if (spec.name === 'WX2 · 外墙与屋面') {
        const c0 = spec.c ?? [0, 0, 0];
        const t0 = spec.t?.[0] ?? [0, 0, 0, 0, 1, 1, 1];
        const ox = (t0[0] ?? 0) + c0[0] * (t0[4] ?? 1);
        const oy = (t0[1] ?? 0) + c0[1] * (t0[5] ?? 1);
        const oz = (t0[2] ?? 0) + c0[2] * (t0[6] ?? 1);
        const out = ind.slice();
        let removed = 0;
        for (let i = 0; i + 2 < out.length; i += 3) {
          const a = out[i];
          const i0 = a * 3, i1 = out[i + 1] * 3, i2 = out[i + 2] * 3;
          const r = colors[a * 4], g = colors[a * 4 + 1], b = colors[a * 4 + 2];
          if (!((r === 216 && g === 211 && b === 198) || (r === 104 && g === 113 && b === 118))) continue;
          const x0 = Math.min(xyz[i0], xyz[i1], xyz[i2]) + ox;
          const x1 = Math.max(xyz[i0], xyz[i1], xyz[i2]) + ox;
          const y0 = Math.min(xyz[i0 + 1], xyz[i1 + 1], xyz[i2 + 1]) + oy;
          const y1 = Math.max(xyz[i0 + 1], xyz[i1 + 1], xyz[i2 + 1]) + oy;
          const z0 = Math.min(xyz[i0 + 2], xyz[i1 + 2], xyz[i2 + 2]) + oz;
          const z1 = Math.max(xyz[i0 + 2], xyz[i1 + 2], xyz[i2 + 2]) + oz;
          if (z0 < 3.9 || z1 > 19.5) continue;
          if (y1 < 83.22 || y0 > 88.68) continue;
          const inWestBarrier = x1 >= -261.15 && x0 <= -260.60;
          const inEastBarrier = x1 >= -212.50 && x0 <= -211.95;
          if (inWestBarrier || inEastBarrier) {
            out[i + 1] = out[i];
            out[i + 2] = out[i];
            removed++;
          }
        }
        if (removed) ind = out;
      }
      // Round 7/8 Bugfix (#13)：彻底删除修远四（WX4 · [1-4]F · 交通与共享空间）走廊入门连体沙发、底座、茶几及附带绿植
      // （替代原 U-24 半边顶点平移导致的底座拉丝穿模），严格保留浅米色楼板地砖与建筑结构立柱，视觉与 BVH 同步清零！
      if (spec.g === 'floor' && /^WX4 · [1-4]F · 交通与共享空间$/.test(spec.name || '')) {
        const c0 = spec.c ?? [0, 0, 0];
        const t0 = spec.t?.[0] ?? [0, 0, 0, 0, 1, 1, 1];
        const ox = (t0[0] ?? 0) + c0[0] * (t0[4] ?? 1);
        const oy = (t0[1] ?? 0) + c0[1] * (t0[5] ?? 1);
        const oz = (t0[2] ?? 0) + c0[2] * (t0[6] ?? 1);
        const flMatch = spec.name.match(/([1-4])F/);
        const flNum = flMatch ? Number(flMatch[1]) : 1;
        const floorTopZ = [0.31, 4.42, 8.53, 12.63][Math.max(0, Math.min(3, flNum - 1))];
        const out = ind.slice();
        let removed = 0;
        for (let i = 0; i + 2 < out.length; i += 3) {
          const a = out[i], b = out[i + 1], d = out[i + 2];
          if (a === b || b === d || a === d) continue;
          const r = colors[a * 4], g = colors[a * 4 + 1], bl = colors[a * 4 + 2];
          // 100% 保护浅米色楼板地砖
          if ((r === 230 && g === 228 && bl === 219) || (r === 238 && g === 237 && bl === 232)) continue;
          const i0 = a * 3, i1 = b * 3, i2 = d * 3;
          const mx = (xyz[i0] + xyz[i1] + xyz[i2]) / 3 + ox;
          const my = (xyz[i0 + 1] + xyz[i1 + 1] + xyz[i2 + 1]) / 3 + oy;
          const mz = (xyz[i0 + 2] + xyz[i1 + 2] + xyz[i2 + 2]) / 3 + oz;
          if (mx >= -175.85 && mx <= -172.45 && my >= 144.95 && my <= 147.88 && mz >= floorTopZ - 0.01 && mz <= floorTopZ + 1.50) {
            out[i + 1] = a;
            out[i + 2] = a;
            removed++;
          }
        }
        if (removed) ind = out;
      }
      // 图五：删除鸿渐园 21A/21B 等宿舍首层横穿楼梯口的木色/深棕横梁与白色发光灯带
      if (spec.g === 'floor' && /^鸿渐园 21 号公寓 [AB] 座 · 首层$/.test(spec.name || '')) {
        const c0 = spec.c ?? [0, 0, 0];
        const out = ind.slice();
        let removed = 0;
        for (let i = 0; i + 2 < out.length; i += 3) {
          const a = out[i];
          const i0 = a * 3, i1 = out[i + 1] * 3, i2 = out[i + 2] * 3;
          const r = colors[a * 4], g = colors[a * 4 + 1], b = colors[a * 4 + 2], m = colors[a * 4 + 3];
          const lz0 = Math.min(xyz[i0 + 2], xyz[i1 + 2], xyz[i2 + 2]) + c0[2];
          const lz1 = Math.max(xyz[i0 + 2], xyz[i1 + 2], xyz[i2 + 2]) + c0[2];
          const ly = (xyz[i0 + 1] + xyz[i1 + 1] + xyz[i2 + 1]) / 3 + c0[1];
          const isWoodBeam = ((r === 224 && g === 195 && b === 148) || (r === 144 && g === 96 && b === 67)) && lz0 >= 3.80 && lz1 <= 4.18 && Math.abs(ly) <= 3.6;
          const isCeilingLed = (m === 8 && r === 255 && g === 247 && b === 238) && lz0 >= 3.88 && lz1 <= 4.10;
          if (isWoodBeam || isCeilingLed) {
            out[i + 1] = out[i];
            out[i + 2] = out[i];
            removed++;
          }
        }
        if (removed) ind = out;
      } else if (spec.g === 'floor' && /^(朝晖园 16|鸿渐园 (17|18|19|20)|北门 23).*· 首层$/.test(spec.name || '')) {
        const c0 = spec.c ?? [0, 0, 0];
        const out = ind.slice();
        let removed = 0;
        for (let i = 0; i + 2 < out.length; i += 3) {
          const a = out[i];
          const i0 = a * 3, i1 = out[i + 1] * 3, i2 = out[i + 2] * 3;
          const r = colors[a * 4], g = colors[a * 4 + 1], b = colors[a * 4 + 2], m = colors[a * 4 + 3];
          if (!(m === 8 && r === 255 && g === 247 && b === 238)) continue;
          const lz0 = Math.min(xyz[i0 + 2], xyz[i1 + 2], xyz[i2 + 2]) + c0[2];
          const lz1 = Math.max(xyz[i0 + 2], xyz[i1 + 2], xyz[i2 + 2]) + c0[2];
          if (lz0 >= 3.88 && lz1 <= 4.12) {
            out[i + 1] = out[i];
            out[i + 2] = out[i];
            removed++;
          }
        }
        if (removed) ind = out;
      }
      if (spec.g === 'flower' && spec.name?.startsWith('花坛简形 · ')) {
        [spec, xyz, colors, ind] = buildGateBed(spec, xyz, colors, ind);
      }
      if (spec.name === '天行健餐厅 · 立面') {
        const [cx, cy, cz] = spec.c;
        for (let i = 0, j = 0; i < colors.length; i += 4, j += 3) {
          if (colors[i + 3] !== 23 || colors[i] !== 201 || colors[i + 1] !== 17 || colors[i + 2] !== 24) continue;
          const z = xyz[j + 2] + cz;
          xyz[j] += 0.114 * (381.84583 - cx - xyz[j]);
          xyz[j + 1] += 0.114 * (403.42825 - cy - xyz[j + 1]);
          xyz[j + 2] = 9.408 - cz + 0.886 * (z - 10.07946);
        }
      }
      if (spec.name?.startsWith('南校门 · 校徽')) {
        this._buildGateLettering(spec, xyz, colors, ind);
        spec = { ...spec, gateNameplate: true };
      }
    }

    const corona = this.core.crownsMeta;
    if (corona && (spec.g === 'tree' || spec.g === 'treeFar')) {
      this.specCount++;
      return;
    }

    this.specCount++;
    const cuts = spec.cuts ?? [ind.length];
    const cutsArr = cuts.length === 6 ? cuts : [cuts[0], cuts[0], cuts[0], cuts[0], cuts[0], cuts[0]];
    this.totalTriangles += Math.floor((cutsArr[5] ?? 0) / 3) * Math.max(1, spec.t?.length ?? 0);

    let positionAttr;
    let indexAttr;
    let normalAttr = null;
    if (sharedBody) {
      positionAttr = sharedBody.positionAttr;
      indexAttr = sharedBody.indexAttr;
      normalAttr = sharedBody.normalAttr;
    } else {
      positionAttr = new THREE.BufferAttribute(xyz, 3);
      positionAttr.setUsage(THREE.StaticDrawUsage);
      indexAttr = new THREE.BufferAttribute(ind, 1);
      indexAttr.setUsage(THREE.StaticDrawUsage);
    }
    // 全部非电单车（共享单车/助力单车）统一重涂为招牌小蓝「7MA 共享单车」涂装！
    const isSharedNonEbike = isRideableBikeSpec(spec) && !spec.name?.startsWith('电动单车');
    if (isSharedNonEbike && colors?.length) {
      colors = colors.slice();
      for (let i = 0; i < colors.length; i += 4) {
        const r = colors[i], g = colors[i + 1], b = colors[i + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        // 保留轮胎/车座/脚踏等深色及纯金属银灰，仅将彩色车架重涂为 7MA 小蓝
        if (maxC - minC > 24 || (maxC > 130 && minC < 110)) {
          colors[i] = 24;
          colors[i + 1] = 134;
          colors[i + 2] = 255;
        }
      }
    }

    const paintAttr = new THREE.BufferAttribute(colors, 4, false);
    paintAttr.setUsage(THREE.StaticDrawUsage);

    let needsNormals = Boolean(spec.repaint);
    if (!needsNormals && !normalAttr) {
      for (let i = 3; i < colors.length; i += 4) {
        if (colors[i] === 26 || colors[i] === 27) { needsNormals = true; break; }
      }
    }
    if (needsNormals && !normalAttr) {
      const tmpGeo = new THREE.BufferGeometry();
      tmpGeo.setAttribute('position', positionAttr);
      tmpGeo.setIndex(indexAttr);
      tmpGeo.computeVertexNormals();
      normalAttr = tmpGeo.attributes.normal;
      normalAttr.setUsage(THREE.StaticDrawUsage);
    }

    if (!sharedBody && spec.repaint) {
      const shared = { positionAttr, indexAttr, normalAttr };
      for (const [name, transforms, rgb] of spec.repaint) {
        const tint = colors.slice();
        for (let j = 0; j < tint.length; j += 4) if (tint[j + 3] === 26) tint.set(rgb, j);
        this._addSpec({ ...spec, name, t: transforms, repaint: null }, xyz, tint, ind, shared);
      }
    }

    const material = this._surfaceMaterial(colors, spec.g);

    // 2. 捕获原版高精「双折门小白」校车模板，不渲染静止实例（交由 ShuttleManager 统一调度）
    if (spec.g === 'bus') {
      if (spec.name?.includes('双折门小白') && !sharedBody) {
        const stripped = stripBakedShuttleDriver(spec, xyz, colors, ind);
        if (stripped.removed > 0) {
          ind = stripped.ind;
          indexAttr = new THREE.BufferAttribute(ind, 1);
          indexAttr.setUsage(THREE.StaticDrawUsage);
        }
      }
      const tplGeo = new THREE.BufferGeometry();
      tplGeo.setAttribute('position', positionAttr);
      tplGeo.setAttribute('paint', paintAttr);
      if (normalAttr) tplGeo.setAttribute('normal', normalAttr);
      tplGeo.setIndex(indexAttr);
      tplGeo.setDrawRange(0, cutsArr[5] ?? ind.length);
      const tpl = {
        key: spec.name,
        name: spec.name,
        geometry: tplGeo,
        material,
        center: spec.c ? [...spec.c] : [0, 0, 0],
        cuts: cutsArr,
        radius: spec.r ?? 2.8,
      };
      if (spec.name?.includes('双折门小白')) {
        this.vehicleRegistry.shuttleTemplate = tpl;
      } else if (spec.name?.includes('主车编号')) {
        this.vehicleRegistry.shuttleNumberTemplate = tpl;
      }
      return;
    }

    const isBike = isRideableBikeSpec(spec);
    const isCar = isDriveableCarSpec(spec);
    let liveTemplate = null;
    if (isBike || isCar) {
      const drawCount = cutsArr[5] ?? ind.length;
      const tplGeo = new THREE.BufferGeometry();
      tplGeo.setAttribute('position', positionAttr);
      tplGeo.setAttribute('paint', paintAttr);
      if (normalAttr) tplGeo.setAttribute('normal', normalAttr);
      tplGeo.setIndex(indexAttr);
      tplGeo.setDrawRange(0, drawCount);

      // U-20：按局部坐标将烘焙单车（含 7MA/助力单车）拆分为车身与前轮/车把子几何体，用于静止打方向前轮偏转
      let rearGeometry = null;
      let frontGeometry = null;
      const steerPivotY = spec.name.startsWith('电动单车') ? 0.46 : 0.44;
      if (isBike && drawCount >= 6) {
        const cyOff = spec.c?.[1] ?? 0;
        const czOff = spec.c?.[2] ?? 0;
        const rearArr = [];
        const frontArr = [];
        for (let k = 0; k + 2 < drawCount; k += 3) {
          const a = ind[k], b = ind[k + 1], d = ind[k + 2];
          if (a === b || b === d || a === d) continue;
          const cy = (xyz[a * 3 + 1] + xyz[b * 3 + 1] + xyz[d * 3 + 1]) / 3 + cyOff;
          const cz = (xyz[a * 3 + 2] + xyz[b * 3 + 2] + xyz[d * 3 + 2]) / 3 + czOff;
          const isFrontSteer = cy > 0.24 || (cy > 0.16 && cz > 0.80);
          if (isFrontSteer) frontArr.push(a, b, d);
          else rearArr.push(a, b, d);
        }
        if (frontArr.length >= 6 && rearArr.length >= 6) {
          rearGeometry = new THREE.BufferGeometry();
          rearGeometry.setAttribute('position', positionAttr);
          rearGeometry.setAttribute('paint', paintAttr);
          if (normalAttr) rearGeometry.setAttribute('normal', normalAttr);
          rearGeometry.setIndex(new THREE.BufferAttribute(new ind.constructor(rearArr), 1));

          frontGeometry = new THREE.BufferGeometry();
          frontGeometry.setAttribute('position', positionAttr);
          frontGeometry.setAttribute('paint', paintAttr);
          if (normalAttr) frontGeometry.setAttribute('normal', normalAttr);
          frontGeometry.setIndex(new THREE.BufferAttribute(new ind.constructor(frontArr), 1));
        }
      }

      liveTemplate = {
        key: spec.name,
        name: spec.name,
        geometry: tplGeo,
        rearGeometry,
        frontGeometry,
        steerPivotY,
        material,
        center: spec.c ? [...spec.c] : [0, 0, 0],
        cuts: cutsArr,
        radius: spec.r ?? (isCar ? 2.4 : 0.93),
        isBlueBike: isBike && !spec.name.startsWith('电动单车'),
        isAssistBike: isBike && spec.name.startsWith('助力单车'),
        isEbike: isBike && spec.name.startsWith('电动单车'),
      };
      if (isBike) this.vehicleRegistry.bikeTemplates.set(spec.name, liveTemplate);
      if (isCar) this.vehicleRegistry.carTemplates.set(spec.name, liveTemplate);
    }

    const tileSize = tileSizeFor(spec.g);
    const buckets = new Map();
    const identity = [0, 0, 0, 0, 1, 1, 1, 0, 0, 0];
    const c = spec.c ?? [0, 0, 0];
    const transforms = spec.t ?? [];
    const plant = wateringPlant(spec);
    const crownIndex = corona && spec.g === 'leaves' ? corona.names.indexOf(spec.name) : -1;
    const allMatricesForBvh = [];

    const isSignOrGuide = spec.g === 'sign' || (spec.g === 'prop' && /导览牌/.test(spec.name || ''));
    let specLocalFootprint = null;
    if (ACTIVITY_COLLIDE_GROUPS.has(spec.g)) {
      let lx0 = Infinity, lx1 = -Infinity, ly0 = Infinity, ly1 = -Infinity, lz0 = Infinity, lz1 = -Infinity;
      for (let v = 0; v < xyz.length; v += 3) {
        const vx = xyz[v], vy = xyz[v + 1], vz = xyz[v + 2];
        if (vx < lx0) lx0 = vx; if (vx > lx1) lx1 = vx;
        if (vy < ly0) ly0 = vy; if (vy > ly1) ly1 = vy;
        if (vz < lz0) lz0 = vz; if (vz > lz1) lz1 = vz;
      }
      if (Number.isFinite(lx0)) {
        specLocalFootprint = {
          halfW: Math.max(0.25, (lx1 - lx0) * 0.5),
          halfL: Math.max(0.25, (ly1 - ly0) * 0.5),
          height: Math.max(0, lz1 - lz0),
        };
      }
    }

    // specCount 含重涂实例和其他补强网格，原始下标必须取自 meta.items。
    const bikeSpecIdx = isBike ? this.meta.items.indexOf(rawSpec) : -1;
    for (let ti = 0; ti < transforms.length; ti++) {
      if (isBike && this._excludedBikes.has(`${bikeSpecIdx}:${ti}`)) continue;
      const arr = transforms[ti].length ? transforms[ti] : identity;
      let px = arr[0] ?? 0;
      let py = arr[1] ?? 0;
      const pz = arr[2] ?? 0;
      let a = Number(arr[3]) || 0;
      // 修远三区步道原有 7 辆横排车，按原来的东西顺序沿东侧路缘停放。
      if (isBike && px >= -298 && px <= -293 && py >= 19.8 && py <= 20.2) {
        const slot = Math.round((px + 295.55) / 0.775);
        px = -293.8;
        py = 20 + slot * 1.15;
        a = -Math.PI / 2;
      }
      const sx = arr[4] ?? 1;
      const sy = arr[5] ?? 1;
      const sz = arr[6] ?? 1;
      const flag = Number(arr[9]) || 0;
      const sn = Math.sin(a), cs = Math.cos(a);
      const x = px + c[0] * sx * cs - c[1] * sy * sn;
      const y = py + c[0] * sx * sn + c[1] * sy * cs;
      const z = pz + c[2] * sz;

      // U-22：同步剔除落入机动车道内的突兀路牌与导览牌（渲染 buckets、staticPropObstacles、BVH 三处同步清除，绝不留隐形杆）
      if (isSignOrGuide && this.isOnCarRoad(px, py, 3.5)) {
        continue;
      }
      // Round 9 Stage 2 (#5)：剔除挡在树蕙园西南外部楼梯口底部的银杏树 [606] ti=794（渲染、树冠卡、树干碰撞同步移除）
      if (spec.g === 'leaves' && (inCommunityPlaza(px, py) || Math.hypot(px - 477.60, py - 39.99) < 1.2)) {
        continue;
      }

      const mat4 = new THREE.Matrix4().set(
        sx * cs, -sy * sn, 0, x,
        sx * sn, sy * cs, 0, y,
        0, 0, sz, z,
        0, 0, 0, 1,
      );
      // 关键修复：移除 WH1 北排 1F 挡路教室 & WX3 东翼 T 型口挡路 lecture 教室（-208.2, 34.2）
      if (spec.g === 'inside' && /^教室模块/.test(spec.name || '')) {
        if (x >= -535.0 && x <= -478.0 && y >= -86.5 && y <= -78.0 && z < 4.5) continue;
        if (x >= -214.0 && x <= -203.0 && y >= 28.0 && y <= 40.0 && z < 4.0) continue;
      }
      // P1-10：静态 BVH 仅收录 flag === 0 的常驻模型；活动/节庆模型（flag=1/2/4/8）转入动态 activityObstacles 随 activityMask 显隐同步启停
      if (flag === 0) {
        allMatricesForBvh.push(mat4);
      } else if (specLocalFootprint && (flag & 15) && specLocalFootprint.height * Math.abs(sz) >= 0.45) {
        const hw = Math.min(8.0, specLocalFootprint.halfW * Math.abs(sx));
        const hl = Math.min(8.0, specLocalFootprint.halfL * Math.abs(sy));
        if (hw >= 0.35 || hl >= 0.35) {
          this.activityObstacles.push({
            id: `act-${this.activityObstacles.length}`,
            x,
            y,
            halfW: Math.max(0.3, hw),
            halfL: Math.max(0.3, hl),
            heading: -a,
            activityFlag: flag,
          });
        }
      }

      if (crownIndex >= 0) {
        this._cards.anchor.push(px, py, pz);
        this._cards.bounds.push(x, y, z);
        this._cards.stretch.push((sx + sy) * 0.5, sz);
        const h = px * 0.303157 + py * 0.258719;
        this._cards.sampleTile.push(crownIndex % corona.cols, Math.floor(crownIndex / corona.cols), h - Math.floor(h));
        // 树干碰撞 + Round 7/8 Bugfix (#5/#7)：补全 812 处低矮圆球「修剪灌丛」紧凑障碍，防止 NPC 与增补车队插进灌木丛
        if (pz < 1.2) {
          if (/灌丛/.test(spec.name || '')) {
            const bushScale = (Math.abs(sx) + Math.abs(sy)) * 0.5;
            this.staticPropObstacles.push({
              kind: 'circle',
              id: `bush-${this.staticPropObstacles.length}`,
              x: px,
              y: py,
              radius: Math.max(0.24, Math.min(0.65, 3.0 * bushScale)),
              layer: 'bush',
            });
          } else {
            this.staticPropObstacles.push({ kind: 'circle', id: `tree-${this.staticPropObstacles.length}`, x: px, y: py, radius: 0.16, layer: 'prop' });
          }
        }
      }

      // U-08：收紧立面小品碰撞体，路牌/灯杆半径降至 0.08m，贴杆 0.2m 顺畅通过
      if (spec.g === 'prop' || spec.g === 'sign') {
        const nm = spec.name || '';
        if (/长凳/.test(nm)) {
          this.staticPropObstacles.push({ kind: 'obb', id: `prop-${this.staticPropObstacles.length}`, x: px, y: py, halfW: 0.82, halfL: 0.24, heading: -a, layer: 'prop' });
        } else if (/绿色通勤大巴/.test(nm)) {
          this.staticPropObstacles.push({ kind: 'obb', id: `prop-${this.staticPropObstacles.length}`, x: px, y: py, halfW: 1.25, halfL: 5.2, heading: -a, layer: 'prop' });
        } else if (/柱灯|庭院灯|挑臂灯|分类回收箱|导览牌|校内路牌/.test(nm)) {
          const isTrash = /分类回收箱/.test(nm);
          const r = isTrash ? 0.30 : 0.08;
          this.staticPropObstacles.push({ kind: 'circle', id: `prop-${this.staticPropObstacles.length}`, x: px, y: py, radius: r, layer: 'prop' });
          if (isTrash) this.trashcanAnchors.push({ x: px, y: py, z: pz });
        } else if (/石墩/.test(nm)) {
          this.staticPropObstacles.push({ kind: 'circle', id: `prop-${this.staticPropObstacles.length}`, x: px, y: py, radius: 0.24, layer: 'prop' });
        } else if (/步道矮灯/.test(nm)) {
          this.staticPropObstacles.push({ kind: 'circle', id: `prop-${this.staticPropObstacles.length}`, x: px, y: py, radius: 0.16, layer: 'prop' });
        }
      }

      if (plant && !flag && transforms[ti].length >= 3 && pz <= 2 &&
          Number.isFinite(arr[0]) && Number.isFinite(arr[1]) && Number.isFinite(arr[2])) {
        this.flowerAnchors.push({ x: px, y: py, z: pz, ...plant });
      }
      const key = `${Math.floor(x / tileSize)}|${Math.floor(y / tileSize)}|${flag}`;
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, (bucket = { flag, entries: [] }));
      bucket.entries.push({
        x, y, z,
        baseX: px, baseY: py, baseZ: pz,
        heading: -a,
        scale: (Math.abs(sx) + Math.abs(sy)) * 0.5,
        radius: Math.max(Math.abs(sx), Math.abs(sy), Math.abs(sz)) * (spec.r ?? 1),
        m: mat4,
      });
    }

    // 收集关键结构网格送入 three-mesh-bvh 构建 3D 胶囊体/防穿墙碰撞树（传入 colors 识别宿舍楼梯扶手以合成连续防坠护栏墙）
    if (!sharedBody && allMatricesForBvh.length) {
      this.bvhCollider.addSpecMesh(spec, xyz, ind, allMatricesForBvh, colors);
    }

    if (!buckets.size) return;
    const minNonZeroLod = Math.max(0, cutsArr.findIndex(v => v > 0));
    const panes = extractWindowIndices(ind, colors, cutsArr);
    const paneMat = panes ? this.materials.pane[spec.g === 'inside' ? 1 : 0] : null;
    const isGuest = spec.g?.startsWith('aud') || spec.g === 'cast';

    for (const bucket of buckets.values()) {
      const entries = bucket.entries;
      const n = entries.length;
      let cx = 0, cy = 0, cz = 0;
      for (const e of entries) { cx += e.x; cy += e.y; cz += e.z; }
      cx /= n; cy /= n; cz /= n;
      let radius = 0;
      for (const e of entries) radius = Math.max(radius, Math.hypot(e.x - cx, e.y - cy, e.z - cz) + e.radius);

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', positionAttr);
      geometry.setAttribute('paint', paintAttr);
      if (normalAttr) geometry.setAttribute('normal', normalAttr);
      geometry.setIndex(indexAttr);
      geometry.setDrawRange(0, cutsArr[minNonZeroLod] ?? 0);

      const matrices = new Float32Array(n * 16);
      for (let i = 0; i < n; i++) matrices.set(entries[i].m.elements, i * 16);
      const instanceAttr = new THREE.InstancedBufferAttribute(matrices, 16);
      instanceAttr.setUsage((isBike || isCar) ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage);

      const mesh = new THREE.InstancedMesh(geometry, material, n);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.matrixWorldAutoUpdate = false;
      mesh.name = spec.name || `spec-${this.specCount}`;
      mesh.instanceMatrix = instanceAttr;
      mesh.count = n;
      mesh.visible = false;
      this.scene.add(mesh);

      // 注册全校可骑原版单车与可开原版汽车句柄
      if (isBike && liveTemplate) {
        for (let i = 0; i < n; i++) {
          const e = entries[i];
          const idx = this.vehicleRegistry.originalBikeCount++;
          this.vehicleRegistry.bikes.push({
            id: `bike-${idx}`,
            kind: 'bike',
            isEbike: Boolean(liveTemplate.isEbike),
            name: liveTemplate.isEbike ? '校园电动单车' : '7MA 共享单车',
            isBlue: !liveTemplate.isEbike,
            isAssist: liveTemplate.isAssistBike,
            templateKey: spec.name,
            x: e.baseX,
            y: e.baseY,
            z: e.baseZ,
            heading: e.heading,
            scale: e.scale,
            mesh,
            slotIndex: i,
            homeMatrix: new Float32Array(e.m.elements),
            occupied: false,
          });
        }
      } else if (isCar && liveTemplate) {
        for (let i = 0; i < n; i++) {
          const e = entries[i];
          const idx = this.vehicleRegistry.originalCarCount++;
          const label = spec.name.startsWith('城市越野车') ? '校园越野车'
            : spec.name.startsWith('两厢车') ? '校园两厢车' : '校园轿车';
          this.vehicleRegistry.cars.push({
            id: `car-${idx}`,
            kind: 'car',
            name: label,
            templateKey: spec.name,
            x: e.baseX,
            y: e.baseY,
            z: e.baseZ,
            heading: e.heading,
            scale: e.scale,
            mesh,
            slotIndex: i,
            homeMatrix: new Float32Array(e.m.elements),
            occupied: false,
          });
        }
      }

      let paneMesh = null;
      let paneGeo = null;
      if (panes && paneMat) {
        paneGeo = new THREE.BufferGeometry();
        paneGeo.setAttribute('position', positionAttr);
        paneGeo.setAttribute('paint', paintAttr);
        if (normalAttr) paneGeo.setAttribute('normal', normalAttr);
        paneGeo.setIndex(panes.attr);
        paneGeo.setDrawRange(0, panes.cuts[minNonZeroLod] ?? 0);
        paneMesh = new THREE.InstancedMesh(paneGeo, paneMat, n);
        paneMesh.frustumCulled = false;
        paneMesh.matrixAutoUpdate = false;
        paneMesh.matrixWorldAutoUpdate = false;
        paneMesh.name = `${mesh.name} · 玻璃`;
        paneMesh.instanceMatrix = instanceAttr;
        paneMesh.count = n;
        paneMesh.visible = false;
        this.scene.add(paneMesh);
      }

      this.nodes.push({
        mesh,
        geometry,
        paneMesh,
        paneGeo,
        paneCuts: panes?.cuts ?? null,
        spec,
        group: spec.g,
        isGuest,
        flag: bucket.flag,
        cx, cy, cz,
        radius,
        minNonZeroLod,
        cuts: cutsArr,
      });
    }
  }

  _resizeIfNeeded(camera) {
    const cssW = Math.max(2, Math.floor(this.canvas.clientWidth || window.innerWidth || 1280));
    const cssH = Math.max(2, Math.floor(this.canvas.clientHeight || window.innerHeight || 720));
    const dpr = window.devicePixelRatio || 1;
    const baseScale = this.quality === 'low' ? 0.72 : this.quality === 'high' ? 1.25 : 1.0;
    const effectiveAdaptive = this.quality === 'normal' ? this._adaptiveScale : 1;
    const maxScale = baseScale * effectiveAdaptive;
    const basePixels = this.quality === 'low' ? 640_000 : this.quality === 'high' ? 2_600_000 : 1_350_000;
    const maxPixels = Math.round(basePixels * effectiveAdaptive * effectiveAdaptive);
    const ratio = Math.max(0.4, Math.min(dpr, maxScale, Math.sqrt(maxPixels / (cssW * cssH))));
    const rw = Math.max(2, Math.round(cssW * ratio));
    const rh = Math.max(2, Math.round(cssH * ratio));
    const usePost = this.quality === 'high';
    const samples = usePost ? (this._pendingSamples ?? 0) : 0;
    const targetMismatch = usePost && (this.sceneTarget.width !== rw || this.sceneTarget.height !== rh);
    const changed = rw !== this._rtW || rh !== this._rtH || samples !== this._samples || cssW !== this._dimX || cssH !== this._dimY || targetMismatch;
    if (!changed) return false;

    this._dimX = cssW;
    this._dimY = cssH;
    this._rtW = rw;
    this._rtH = rh;
    this._samples = samples;
    if (usePost) {
      if (this.sceneTarget.samples !== samples) {
        this.sceneTarget.samples = samples;
        this.sceneTarget.dispose();
      }
      this.sceneTarget.setSize(rw, rh);
    }
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(cssW, cssH, false);
    this.postUniforms.px.value.set(1 / rw, 1 / rh);
    this.postUniforms.sensor.value.set(1, 1);
    camera.aspect = cssW / cssH;
    camera.updateProjectionMatrix();
    this._forceDynamic = true;
    return true;
  }

  setTimeOfDay(time) {
    const map = { day: 0, sunset: 1, dusk: 2, night: 3 };
    const f = typeof time === 'number' ? THREE.MathUtils.clamp(Math.round(time), 0, 3) : (map[time] ?? 0);
    this.timeIndex = f;
    this.timeOfDay = ['day', 'sunset', 'dusk', 'night'][f];
    this.uniforms.timeOfDay.value = f;
    const skyKey = ['day', 'sunset', 'dusk'][Math.min(2, f)];
    const readySky = this.core.skies[skyKey];
    if (readySky) {
      this.uniforms.sky.value = readySky;
    } else if (this.loader?.ensureSkyTexture) {
      this.loader.ensureSkyTexture(skyKey).then(tex => {
        if (!tex) return;
        const currentKey = ['day', 'sunset', 'dusk'][Math.min(2, this.timeIndex)];
        if (currentKey === skyKey && this.uniforms?.sky) {
          this.uniforms.sky.value = tex;
          this._forceDynamic = true;
        }
      }).catch(() => {});
    }
    this.uniforms.sun.value.set(0.477, -0.782, f === 1 ? 0.43 : 1).normalize();
    this._applyTimePreset(f, false);
    this._forceDynamic = true;
    return this.timeOfDay;
  }

  _applyTimePreset(index, initial = false) {
    const preset = TIME_LIGHT_PRESETS[index] ?? TIME_LIGHT_PRESETS[0];
    const sunDir = this.uniforms?.sun?.value ?? this._sunDirection();
    this.sunLight.position.copy(sunDir).multiplyScalar(1000);
    this.sunLight.color.setHex(preset.sun);
    this.sunLight.intensity = preset.sunI;
    this.hemiLight.color.setHex(preset.sky);
    this.hemiLight.groundColor.setHex(preset.ground);
    this.hemiLight.intensity = preset.hemiI;
    this.hemiLight.position.set(0, 0, 1);
    this.ambientLight.color.setHex(preset.amb);
    this.ambientLight.intensity = preset.ambI;
    if (this.rimLight) {
      this.rimLight.color.setHex(preset.rim ?? 0xc2d8ff);
      this.rimLight.intensity = preset.rimI ?? 0.5;
    }
    this.scene.fog.color.setHex(preset.fog);
    this.scene.fog.near = preset.near;
    this.scene.fog.far = preset.far;
    if (this.ledGroup) {
      this.ledGroup.visible = index >= 2;
      if (this.ledUniforms) this.ledUniforms.uActive.value = index >= 2 ? 1 : 0;
    }
    if (!initial) this._forceDynamic = true;
  }

  setActivity(mask = 0, crowd = false) {
    this.activityMask = mask | (mask & 8 ? 0 : 16) | (mask & 4 ? 0 : 32);
    this.audience = Boolean(crowd || (mask & 12));
    this._forceDynamic = true;
  }

  setQuality(quality) {
    if (!Object.prototype.hasOwnProperty.call(QUALITY_INDEX, quality)) quality = 'normal';
    this.quality = quality;
    this._adaptiveScale = 1;
    this._adaptiveDropTrees = false;
    this._slowTime = 0;
    this._fastTime = 0;
    this._applyQualityState();
    return this.quality;
  }

  visibleRayFrame(camera, options = {}) {
    const key = cameraCacheKey(camera, this._rtW, this._rtH);
    const same = key === this._cacheKey;
    const canReuse = !options.dynamic && !this._forceDynamic && !this._cacheInvalid && this._cacheValid && same;
    if (!canReuse) return false;
    this.staticHits++;
    return true;
  }

  _selectLod(node, eye, dist, centerDist, scale, light, high, indoor) {
    const g = node.group;
    const d = dist / scale;
    let lod = 5;
    if (g === 'wall' || g === 'floor' || g === 'hero') {
      if (g === 'wall' && !high && eye.z < 50 && d > 540) return -1;
      const effective = Math.max(dist, centerDist * 0.378) / scale;
      if (high) {
        lod = effective < 16 ? 5 : effective < 62 ? 4 : effective < 152 ? 3 : effective < 386 ? 2 : effective < 951 ? 1 : 0;
      } else {
        lod = effective < 12 ? 5 : effective < 48 ? 4 : effective < 124 ? 3 : effective < 320 ? 2 : effective < 820 ? 1 : 0;
      }
      if (g === 'hero' && d < 320) lod = Math.min(5, lod + 1);
      if (g === 'floor' && !indoor) {
        if (!high && d > 110) return -1;
        if (d > 32) lod = Math.min(lod, d < 80 ? 2 : 0);
      }
      if (light && d > 114) lod = Math.max(0, lod - 1);
    } else if (g === 'land') {
      lod = eye.z > 450 ? 1 : light ? 1 : high ? 3 : 2;
    } else if (g === 'park' || g === 'sport') {
      const eff = Math.max(dist, centerDist * 0.35) / scale;
      lod = eff < 23 && eye.z < 59 ? 5 : eff < 85 && eye.z < 130 ? 4 : eff < 160 ? 3 : eff < 510 ? 2 : 1;
      if (!high && eff > 180) lod = Math.min(lod, 1);
      if (g === 'sport' && !high && centerDist > 260) lod = Math.min(lod, 1);
      if (light && eff > 36) lod = Math.max(1, lod - 1);
    } else if (g === 'weather') {
      if (light || d > (high ? 45 : 22)) return -1;
      lod = d < 8 ? 5 : 4;
    } else if (g === 'horizon' || g === 'outside') {
      if (light && eye.z < 276 && node.spec.name?.includes('雾中')) return -1;
      lod = eye.z < 55 && d < 93 && high ? 1 : 0;
    } else if (g === 'city') {
      if (d > (light ? 925 : 2110)) return -1;
      lod = d < 520 ? 1 : 0;
    } else if (g === 'inside') {
      if (!indoor) {
        if (!high || d > 12) return -1;
        return 1;
      }
      if (d > 160) return -1;
      lod = d < 10 ? 5 : d < 24 ? 4 : 3;
    } else if (g === 'leaves') {
      lod = high ? (d < 10 ? 5 : 4) : (d < 6 ? 4 : 3);
    } else if (g === 'yard' || g === 'flower') {
      const max = high ? 105 : light ? 40 : 68;
      if (d > max) return -1;
      lod = d < 9 ? (high ? 4 : 3) : d < 24 ? 2 : d < 46 ? 1 : 0;
    } else if (g === 'roof') {
      if (d > 520) return -1;
      lod = d > 360 ? 0 : d > 210 ? 1 : d > 120 ? 2 : d > 58 ? 3 : d > 24 ? 4 : 5;
    } else if (g === 'terrace' || g === 'court') {
      lod = d < 42 ? 5 : d < 92 ? 4 : d < 185 ? 3 : d < 445 ? 2 : d < 840 ? 1 : 0;
    } else if (g === 'basement') {
      lod = d < 34 ? 5 : d < 52 ? 4 : d < 76 ? 3 : d < 123 ? 2 : d < 249 ? 1 : 0;
    } else if (g === 'viaduct') {
      lod = eye.z > 1000 ? 0 : d < 120 ? 3 : 1;
    } else if (g === 'emu') {
      lod = d < 68 ? 5 : d < 135 ? 4 : d < 313 ? 3 : d < 645 ? 1 : 0;
    } else if (g === 'seats') {
      lod = d < 32 ? 5 : d < 55 ? 4 : d < 89 ? 3 : 0;
    } else if (g === 'people' || g === 'bike' || g === 'car' || g === 'prop' || g === 'sign') {
      const max = GROUP_RANGES[g] ?? 180;
      if (d > max) return -1;
      lod = d < 36 ? 5 : d < 68 ? 4 : d < 130 ? 3 : d < 221 ? 2 : 1;
      if (g === 'sign') lod = 5;
    } else {
      const max = GROUP_RANGES[g];
      if (max && d > max) return -1;
      lod = d < 35 ? 5 : d < 75 ? 4 : d < 145 ? 3 : d < 280 ? 2 : 1;
    }
    if (node.spec.gateNameplate && dist < 260) lod = 5;
    return lod;
  }

  _updateCulling(camera, options) {
    const eye = camera.position;
    const high = this.quality === 'high';
    const light = this.quality === 'low';
    const scale = high ? 1.45 : light ? 0.72 : 1.0;
    const indoor = Boolean(options.indoor);
    const crownLimit = light ? 6 : high ? 24 : (this._adaptiveDropTrees ? 12 : 16);
    this.uniforms.nearTrees.value = crownLimit;

    this._vpMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._vpMatrix);

    let visible = 0;
    let triangles = 0;
    for (const node of this.nodes) {
      const g = node.group;
      if (node.flag && !(node.flag & this.activityMask)) {
        node.mesh.visible = false;
        if (node.paneMesh) node.paneMesh.visible = false;
        continue;
      }
      if (!this.audience && node.isGuest) {
        node.mesh.visible = false;
        if (node.paneMesh) node.paneMesh.visible = false;
        continue;
      }
      if (g === 'leaves' && crownLimit <= 0) {
        node.mesh.visible = false;
        continue;
      }
      if (g === 'weather' && eye.z > 74) {
        node.mesh.visible = false;
        continue;
      }
      if (eye.z > 210 && (g === 'bike' || g === 'people' || g === 'flower' || g === 'leaves')) {
        node.mesh.visible = false;
        continue;
      }

      const dx = eye.x - node.cx;
      const dy = eye.y - node.cy;
      const dz = eye.z - node.cz;
      const centerDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const dist = Math.max(0.01, centerDist - node.radius);
      if (g === 'leaves' && dist > crownLimit + 2) {
        node.mesh.visible = false;
        continue;
      }

      this._testSphere.center.set(node.cx, node.cy, node.cz);
      this._testSphere.radius = node.radius + 1.5;
      if (!this._frustum.intersectsSphere(this._testSphere)) {
        node.mesh.visible = false;
        if (node.paneMesh) node.paneMesh.visible = false;
        continue;
      }

      const lod = this._selectLod(node, eye, dist, centerDist, scale, light, high, indoor);
      if (lod < 0) {
        node.mesh.visible = false;
        if (node.paneMesh) node.paneMesh.visible = false;
        continue;
      }
      const useLod = STRUCTURAL_GROUPS.has(g) ? Math.max(lod, node.minNonZeroLod) : lod;
      const cut = node.cuts[useLod] ?? 0;
      if (!cut) {
        node.mesh.visible = false;
        if (node.paneMesh) node.paneMesh.visible = false;
        continue;
      }
      node.geometry.setDrawRange(0, cut);
      node.mesh.visible = true;
      visible++;
      triangles += (cut / 3) * node.mesh.count;

      if (node.paneMesh && node.paneCuts) {
        const paneCut = node.paneCuts[useLod] ?? 0;
        const showPane = paneCut > 0 && (indoor || dist < (high ? 135 : 85));
        node.paneMesh.visible = showPane;
        if (showPane) {
          node.paneGeo.setDrawRange(0, paneCut);
          triangles += (paneCut / 3) * node.paneMesh.count;
        }
      }
    }
    this.lastStats.visibleNodes = visible;
    this.lastStats.triangles = Math.round(triangles);
    return visible;
  }

  _resolveToScreen() {
    const r = this.renderer;
    const u = this.postUniforms;
    u.nearZ.value = this.camera.near;
    u.farZ.value = this.camera.far;
    u.proj.value = this.camera.projectionMatrix.elements[5] * this._rtH * 0.5;
    u.day.value = this.uniforms.timeOfDay.value;
    u.indoor.value = this.uniforms.inside.value;
    r.setRenderTarget(null);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, true);
    r.render(this.postScene, this.screenCamera);
  }

  present(camera, options = {}) {
    this.camera = camera;
    this.frameCount++;
    this._resizeIfNeeded(camera);
    const indoor = Boolean(options.indoor);
    const eye = camera.position;
    const nearAir = Math.min(21, Math.max(0.14, eye.z * 0.019));
    const targetNear = indoor ? 0.05 : nearAir;
    if (Math.abs(camera.near - targetNear) > 0.01) {
      camera.near = targetNear;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    this.uniforms.clipNear.value = camera.near;
    // 全局统一自然日照色调：进出任何建筑/穿过修远四走廊均 0 色差突变！
    this.uniforms.inside.value = 0;
    if (this.background) {
      this.background.material.uniforms.invProjection.value = camera.projectionMatrixInverse;
      this.background.material.uniforms.camWorld.value = camera.matrixWorld;
    }
    if (this.ledUniforms) {
      this.ledUniforms.uTime.value = performance.now() * 0.001;
      this.ledUniforms.uPointScale.value = Math.max(0.7, this._rtH / 720);
    }
    if (this.ledGroup) this.ledGroup.visible = this.timeIndex >= 2;
    this._updateWeather(options.dt ?? 1 / 60, camera);

    const usePost = this.quality === 'high';
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this._lastPresentAt > 0) {
      const frameDelta = Math.min(200, Math.max(1, nowMs - this._lastPresentAt));
      this._ewmaFrameMs = this._ewmaFrameMs * 0.92 + frameDelta * 0.08;
      if (this.quality === 'normal') {
        const dtSec = frameDelta * 0.001;
        if (this._ewmaFrameMs > 28) {
          this._slowTime += dtSec;
          this._fastTime = 0;
          if (this._slowTime > 1.5) {
            this._adaptiveScale = Math.max(0.78, this._adaptiveScale - dtSec * 0.08);
            this._adaptiveDropTrees = true;
          }
        } else if (this._ewmaFrameMs < 17) {
          this._fastTime += dtSec;
          this._slowTime = 0;
          if (this._fastTime > 3.0 && this._adaptiveScale < 1.0) {
            this._adaptiveScale = Math.min(1.0, this._adaptiveScale + dtSec * 0.05);
            if (this._adaptiveScale >= 0.96) this._adaptiveDropTrees = false;
          }
        }
      }
    }
    this._lastPresentAt = nowMs;

    if (usePost && this.visibleRayFrame(camera, options)) {
      this.presentedFrames++;
      this.lastStats.reused = true;
      this.lastStats.drawCalls = 1;
      this.lastStats.directForward = false;
      this._resolveToScreen();
      return this.lastStats;
    }

    this._updateCulling(camera, options);
    this.renderer.info.reset();
    if (usePost) {
      this.renderer.setRenderTarget(this.sceneTarget);
      this.renderer.setClearColor(0x8fb3cf, 1);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, camera);
      const calls = this.renderer.info.render.calls;
      this._resolveToScreen();
      this.lastStats.drawCalls = calls;
      this.lastStats.directForward = false;
    } else {
      // 直出单 Pass 前向渲染（对齐 HiBUAA 丝滑架构，跳过离屏 MSAA 与 17-tap SSAO）
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(0x8fb3cf, 1);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, camera);
      this.lastStats.drawCalls = this.renderer.info.render.calls;
      this.lastStats.directForward = true;
    }
    this.lastStats.reused = false;
    this._cacheKey = cameraCacheKey(camera, this._rtW, this._rtH);
    this._cacheValid = true;
    this._cacheInvalid = false;
    this._forceDynamic = false;
    this.presentedFrames++;
    return this.lastStats;
  }

  draw(camera, options = {}) {
    return this.present(camera, options);
  }

  invalidate() {
    this._cacheValid = false;
    this._forceDynamic = true;
  }

  getStats() {
    return {
      ...this.lastStats,
      frameCount: this.frameCount,
      presentedFrames: this.presentedFrames,
      staticHits: this.staticHits,
      nodes: this.nodes.length,
      specs: this.specCount,
      hasTreeDeck: Boolean(this.treeDeck),
      bvh: this.bvhCollider.getStats(),
      originalBikes: this.vehicleRegistry.originalBikeCount,
      originalCars: this.vehicleRegistry.originalCarCount,
      hasShuttleTemplate: Boolean(this.vehicleRegistry.shuttleTemplate),
      quality: this.quality,
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      fps: Math.round(1000 / Math.max(1, this._ewmaFrameMs)),
      adaptiveScale: Number(this._adaptiveScale.toFixed(2)),
      directForward: Boolean(this.lastStats.directForward),
    };
  }

  dispose() {
    this.bvhCollider?.dispose?.();
    const disposedGeos = new Set();
    const disposedMats = new Set();
    const disposeGeo = g => { if (g && !disposedGeos.has(g)) { disposedGeos.add(g); g.dispose?.(); } };
    const disposeMat = m => { if (m && !disposedMats.has(m)) { disposedMats.add(m); m.dispose?.(); } };

    for (const node of this.nodes ?? []) {
      if (node.mesh) {
        this.scene?.remove?.(node.mesh);
        node.mesh.dispose?.();
      }
      if (node.paneMesh) {
        this.scene?.remove?.(node.paneMesh);
        node.paneMesh.dispose?.();
      }
      disposeGeo(node.geometry);
      disposeGeo(node.paneGeo);
    }
    this.nodes = [];

    if (this.treeDeck) {
      this.scene?.remove?.(this.treeDeck);
      disposeGeo(this.treeDeck.geometry);
      disposeMat(this.treeDeck.material);
      this.treeDeck = null;
    }
    if (this.background) {
      this.scene?.remove?.(this.background);
      disposeGeo(this.background.geometry);
      disposeMat(this.background.material);
      this.background = null;
    }
    if (this.exteriorGround) {
      this.scene?.remove?.(this.exteriorGround);
      disposeGeo(this.exteriorGround.geometry);
      disposeMat(this.exteriorGround.material);
      this.exteriorGround = null;
    }
    if (this.ledGroup) {
      this.scene?.remove?.(this.ledGroup);
      this.ledGroup.traverse(obj => {
        disposeGeo(obj.geometry);
        if (Array.isArray(obj.material)) obj.material.forEach(disposeMat);
        else disposeMat(obj.material);
      });
      this.ledGroup = null;
    }
    if (this.weatherSystem) {
      this.scene?.remove?.(this.weatherSystem.points);
      disposeGeo(this.weatherSystem.geo);
      disposeMat(this.weatherSystem.mat);
      this.weatherSystem = null;
    }
    if (this.materials) {
      const visit = v => {
        if (!v) return;
        if (Array.isArray(v)) v.forEach(visit);
        else if (typeof v.dispose === 'function') disposeMat(v);
        else if (typeof v === 'object') Object.values(v).forEach(visit);
      };
      visit(this.materials);
      this.materials = null;
    }
    disposeGeo(this._fullScreenPlane);
    disposeMat(this.resolveMaterial);
    this.sceneTarget?.depthTexture?.dispose?.();
    this.sceneTarget?.dispose?.();
    this.shadowAtlas?.dispose?.();
    this.uniforms?.gateShadow?.value?.dispose?.();
    this.renderer?.dispose?.();
  }
}
