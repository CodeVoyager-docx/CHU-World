#!/usr/bin/env node
/**
 * world-CHU 无损资产拆包器。
 * 只读 3D资产：CHD渭水校区自由漫游.html（兼容历史文件名），把 68 段内嵌资产写入 public/assets/。
 * 默认幂等：manifest 完整且全部产物存在时直接跳过；仅在缺失或 --force 时读取源文件拆包。
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const SOURCE_CANDIDATES = [
  '3D资产：CHD渭水校区自由漫游.html',
  '基于3D资产：自由漫游分享版.html',
  '自由漫游分享版.html',
];
const assetsDir = path.join(root, 'public', 'assets');
const shadersDir = path.join(assetsDir, 'shaders');
const manifestPath = path.join(assetsDir, 'manifest.json');
const force = process.argv.includes('--force');

const MATERIAL_TEXTURES = ['wood', 'pave', 'road', 'grass', 'stone', 'wall', 'plaster', 'tile', 'gategranite'];
const SKY_TEXTURES = ['day', 'sunset', 'dusk'];
const SHADERS = ['crownVertex', 'crownShader', 'meshShader', 'resolveShader'];
const REQUIRED_OCTET_COUNT = 68;
const GEO_COUNT = 48;

function fail(message) {
  console.error(`[extract-assets] ${message}`);
  process.exit(1);
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function parseAttributes(raw) {
  const attrs = {};
  for (const match of raw.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) attrs[match[1]] = match[2];
  return attrs;
}

function decodeBase64(text, id) {
  const clean = text.replace(/\s+/g, '');
  if (!clean || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) fail(`资产 ${id} 不是有效 base64`);
  return Buffer.from(clean, 'base64');
}

function assertMagic(bytes, kind, id) {
  if (kind === 'jpg') {
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) fail(`${id} 不是有效 JPEG`);
  } else if (kind === 'webp') {
    if (bytes.subarray(0, 4).toString('ascii') !== 'RIFF' || bytes.subarray(8, 12).toString('ascii') !== 'WEBP') fail(`${id} 不是有效 WebP`);
  } else if (kind === 'gzip') {
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) fail(`${id} 不是有效 gzip`);
  }
}

function writeAsset(relPath, bytes, manifestAssets) {
  const target = path.join(assetsDir, relPath);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, bytes);
  manifestAssets.push(relPath.replaceAll(path.sep, '/'));
}

function listWorktreeRoots() {
  const dirs = [];
  try {
    const out = execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    for (const line of out.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) {
        const wt = line.slice('worktree '.length).trim();
        if (wt && path.resolve(wt) !== path.resolve(root)) dirs.push(wt);
      }
    }
  } catch { /* ignore */ }
  return dirs;
}

function isAssetsDirComplete(dir) {
  const mp = path.join(dir, 'manifest.json');
  if (!existsSync(mp)) return false;
  try {
    const manifest = JSON.parse(readFileSync(mp, 'utf8'));
    if (!Array.isArray(manifest.assets) || manifest.assets.length < REQUIRED_OCTET_COUNT) return false;
    return manifest.assets.every(rel => existsSync(path.join(dir, rel)));
  } catch {
    return false;
  }
}

function resolveSourceInDir(dir) {
  for (const name of SOURCE_CANDIDATES) {
    const candidate = path.join(dir, name);
    if (existsSync(candidate)) return candidate;
  }
  try {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.html')) continue;
      const candidate = path.join(dir, entry.name);
      if (statSync(candidate).size > 20 * 1024 * 1024) return candidate;
    }
  } catch { /* ignore */ }
  return null;
}

function resolveSourcePath() {
  const local = resolveSourceInDir(root);
  if (local) return local;
  for (const wt of listWorktreeRoots()) {
    const found = resolveSourceInDir(wt);
    if (found) return found;
  }
  return null;
}

function tryReuseWorktreeAssets() {
  if (force || existsSync(assetsDir)) return false;
  for (const wt of listWorktreeRoots()) {
    const otherAssets = path.join(wt, 'public', 'assets');
    if (isAssetsDirComplete(otherAssets)) {
      mkdirSync(path.dirname(assetsDir), { recursive: true });
      symlinkSync(otherAssets, assetsDir, 'dir');
      console.log(`[extract-assets] 已复用主工作区资产：${otherAssets}`);
      return true;
    }
  }
  return false;
}

function canSkip(resolvedSourcePath) {
  if (force || !existsSync(manifestPath)) return false;
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (!Array.isArray(manifest.assets) || manifest.assets.length < REQUIRED_OCTET_COUNT) return false;
    if (!manifest.assets.every(rel => existsSync(path.join(assetsDir, rel)))) return false;
    if (resolvedSourcePath && existsSync(resolvedSourcePath)) {
      return statSync(resolvedSourcePath).size === manifest.source?.size;
    }
    return true;
  } catch {
    return false;
  }
}

const sourcePath = resolveSourcePath();
if (canSkip(sourcePath)) {
  console.log('[extract-assets] 资产已完整，跳过拆包（使用 --force 可强制重抽）。');
  process.exit(0);
}
if (tryReuseWorktreeAssets()) {
  process.exit(0);
}
if (!sourcePath) {
  fail('未找到三维资产源文件（期望 3D资产：CHD渭水校区自由漫游.html）');
}
const sourceStat = statSync(sourcePath);

const sourceBuffer = readFileSync(sourcePath);
const html = sourceBuffer.toString('utf8');
const tags = new Map();
for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  const attrs = parseAttributes(match[1]);
  if (attrs.type !== 'application/octet-stream' || !attrs.id) continue;
  if (tags.has(attrs.id)) fail(`发现重复资产 id: ${attrs.id}`);
  tags.set(attrs.id, { body: match[2], attrs });
}

if (tags.size !== REQUIRED_OCTET_COUNT) fail(`应提取 ${REQUIRED_OCTET_COUNT} 段资产，实际发现 ${tags.size} 段`);
for (let i = 0; i < GEO_COUNT; i++) if (!tags.has(`geo${i}`)) fail(`缺少 geo${i}`);

mkdirSync(shadersDir, { recursive: true });
const manifestAssets = [];
const geo = [];

// 二进制 gzip 资源：解码 base64 后原样保存压缩字节，不重压缩、不改字节。
const metaBytes = decodeBase64(tags.get('meta').body, 'meta');
assertMagic(metaBytes, 'gzip', 'meta');
gunzipSync(metaBytes); // 仅校验 gzip 完整性
writeAsset('meta.json.gz', metaBytes, manifestAssets);

const occlBytes = decodeBase64(tags.get('occl').body, 'occl');
assertMagic(occlBytes, 'gzip', 'occl');
writeAsset('occl.bin.gz', occlBytes, manifestAssets);

for (let i = 0; i < GEO_COUNT; i++) {
  const id = `geo${i}`;
  const tag = tags.get(id);
  const bytes = decodeBase64(tag.body, id);
  assertMagic(bytes, 'gzip', id);
  const file = `${id}.bin.gz`;
  writeAsset(file, bytes, manifestAssets);
  geo.push({ id, file, last: Number(tag.attrs['data-last']) });
}

const textures = {};
for (const name of MATERIAL_TEXTURES) {
  const id = `tex-${name}`;
  const bytes = decodeBase64(tags.get(id)?.body ?? '', id);
  assertMagic(bytes, 'jpg', id);
  const file = `tex-${name}.jpg`;
  writeAsset(file, bytes, manifestAssets);
  textures[name] = file;
}

const skies = {};
for (const name of SKY_TEXTURES) {
  const id = `tex-${name}`;
  const bytes = decodeBase64(tags.get(id)?.body ?? '', id);
  assertMagic(bytes, 'jpg', id);
  const file = `tex-${name}.jpg`;
  writeAsset(file, bytes, manifestAssets);
  skies[name] = file;
}

const crownsBytes = decodeBase64(tags.get('tex-crowns')?.body ?? '', 'tex-crowns');
assertMagic(crownsBytes, 'webp', 'tex-crowns');
writeAsset('tex-crowns.webp', crownsBytes, manifestAssets);

const crownsMetaText = tags.get('crowns-meta')?.body.trim() ?? '';
let crownsMeta;
try {
  crownsMeta = JSON.parse(crownsMetaText);
} catch {
  fail('crowns-meta 不是有效 JSON');
}
writeAsset('crowns-meta.json', Buffer.from(`${crownsMetaText}\n`), manifestAssets);

const shaders = {};
for (const id of SHADERS) {
  const text = tags.get(id)?.body.trim() ?? '';
  if (!text) fail(`缺少着色器 ${id}`);
  const file = `shaders/${id}.glsl`;
  writeAsset(file, Buffer.from(`${text}\n`), manifestAssets);
  shaders[id] = file;
}

const manifest = {
  version: 1,
  generatedAt: new Date().toISOString(),
  source: {
    name: path.basename(sourcePath),
    size: sourceStat.size,
    mtimeMs: sourceStat.mtimeMs,
    sha256: sha256(sourceBuffer),
  },
  counts: {
    octetScripts: tags.size,
    geoChunks: geo.length,
    materialTextures: MATERIAL_TEXTURES.length,
    skyTextures: SKY_TEXTURES.length,
    crownAtlases: 1,
    crownMetadata: 1,
    shaders: SHADERS.length,
  },
  assets: manifestAssets.sort(),
  binary: { meta: 'meta.json.gz', occl: 'occl.bin.gz' },
  geo,
  textures,
  skies,
  crowns: 'tex-crowns.webp',
  crownsMeta: 'crowns-meta.json',
  crownsMetaData: crownsMeta,
  shaders,
};
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
manifestAssets.push('manifest.json');
console.log(`[extract-assets] 完成：${geo.length} 个 geo 块，${MATERIAL_TEXTURES.length + SKY_TEXTURES.length + 1} 张贴图，${SHADERS.length} 个着色器。`);
console.log(`[extract-assets] 源文件校验：${manifest.source.sha256}`);
