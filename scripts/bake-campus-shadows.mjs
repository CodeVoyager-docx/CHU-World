// 模型变化后单独运行 node scripts/bake-campus-shadows.mjs --write。
// 不带参数只检查。删除、新移位构件时，可用 --base=路径 传入本轮校准前的原始 occl.bin.gz。
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { decodeChunk } from '../src/world/assetLoader.js';
import { alignBuilding, buildArchitecture } from '../src/world/architecture/campus.js';
import { loadStreetPlacements } from '../src/world/architecture/streetFurniture.js';
import { alignCampusLayout, omitTree } from '../src/world/architecture/layout.js';

const asset = name => new URL('../public/assets/' + name, import.meta.url);
const read = name => readFileSync(asset(name));
const manifest = JSON.parse(read('manifest.json'));
const meta = JSON.parse(gunzipSync(read(manifest.binary.meta)));
const { size: [width, height], v: [ox, oy, scale, dx, dy] } = meta.shadow;
const before = new Uint16Array(width * height);
const after = new Uint16Array(width * height);
const dynamic = new Set(['inside', 'car', 'bus', 'bike', 'people', 'cast', 'aud0', 'aud1', 'aud2', 'emu']);

// 与 meshShader.glsl 的 shade 一致，深度图是沿阳光方向投影的世界 Z（单位 1/128 米）。
// 用像素中心的重心坐标插值。窄边、退化三角形与阴影范围外的顶点不写入相邻行。
function triangle(map, v, a, b, c) {
  const ax = v[a], ay = v[a + 1], bx = v[b], by = v[b + 1], cx = v[c], cy = v[c + 1];
  const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
  const x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx)));
  if (x0 > x1) return;
  const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
  const y1 = Math.min(height - 1, Math.floor(Math.max(ay, by, cy)));
  if (y0 > y1) return;
  const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(det) < 1e-9) return;
  const az = v[a + 2], bz = v[b + 2] - az, cz = v[c + 2] - az;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det;
      const w = ((y - ay) * (bx - ax) - (x - ax) * (by - ay)) / det;
      if (u < -1e-7 || w < -1e-7 || u + w > 1.0000001) continue;
      const p = y * width + x;
      const z = Math.round((az + bz * u + cz * w) * 128);
      if (z > map[p]) map[p] = Math.min(65535, z);
    }
  }
}

function project(map, spec, xyz, colors, ind) {
  if (dynamic.has(spec.g)) return;
  const [cx, cy, cz] = spec.c;
  const coords = new Float64Array(xyz.length);
  for (const t of spec.t) {
    const [x = 0, y = 0, z = 0, angle = 0, sx = 1, sy = 1, sz = 1] = t;
    if (t[9] || (map === after && spec.g === 'leaves' && omitTree(x, y))) continue;
    const s = Math.sin(angle), c = Math.cos(angle);
    for (let i = 0; i < xyz.length; i += 3) {
      const u = (xyz[i] + cx) * sx, v = (xyz[i + 1] + cy) * sy;
      const h = z + (xyz[i + 2] + cz) * sz;
      coords[i] = (x + u * c - v * s - ox - h * dx) * scale - 0.5;
      coords[i + 1] = (y + u * s + v * c - oy - h * dy) * scale - 0.5;
      coords[i + 2] = h;
    }
    for (let j = 0; j < ind.length; j += 3) {
      triangle(map, coords, ind[j] * 3, ind[j + 1] * 3, ind[j + 2] * 3);
    }
  }
}

alignCampusLayout(meta.data);
const { furniture } = loadStreetPlacements(meta);
let start = 0;
for (const { file, last } of manifest.geo) {
  decodeChunk(gunzipSync(read(file)), meta.items, start, last, (spec, xyz, colors, ind) => {
    project(before, spec, xyz, colors, ind);
    project(after, ...alignBuilding(spec, xyz, colors, ind, furniture));
  });
  start = last + 1;
}
buildArchitecture((...args) => project(after, ...args), meta);

// 原始光照图包含底模的细节，只有校准确实改变遮挡的像素才重写。
const key = manifest.binary.occl;
const raw = gunzipSync(read(key));
const source = process.argv.find(arg => arg.startsWith('--base='));
const base = source ? gunzipSync(readFileSync(source.slice(7))) : raw;
if (raw.byteLength !== after.length * 2 || base.byteLength !== raw.byteLength) {
  throw new Error('阴影图尺寸与模型不符');
}
// 底模和导出器对细小树叶采用不同的边缘采样。高度明显变化时额外覆盖
// 周围一圈，避免在原树冠外轮廓留下断续的暗点。
const touched = new Uint8Array(after.length);
for (let p = 0; p < before.length; p++) {
  if (before[p] === after[p]) continue;
  touched[p] = 1;
  if (Math.abs(before[p] - after[p]) < 64) continue;
  const x = p % width;
  for (let k = -1; k <= 1; k++) {
    const q = p + k * width;
    if (q < 0 || q >= after.length) continue;
    touched.fill(1, q - (x > 0 ? 1 : 0), q + (x + 1 < width ? 2 : 1));
  }
}
let changed = 0;
for (let p = 0; p < after.length; p++) {
  const next = touched[p] ? after[p] : base.readUInt16LE(2 * p);
  if (raw.readUInt16LE(2 * p) === next) continue;
  raw.writeUInt16LE(next, 2 * p);
  changed++;
}
console.log('待更新阴影像素', changed, '/', after.length);
if (changed && process.argv.includes('--write')) {
  const packed = gzipSync(raw, { level: 9 });
  manifest.sizes[key] = packed.length;
  manifest.generatedAt = new Date().toISOString();
  writeFileSync(asset(key), packed);
  writeFileSync(asset('manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
}
