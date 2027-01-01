#!/usr/bin/env node
/**
 * CHU-World 离线单文件 HTML 构建器。
 * 将 dist/ 打包产物（HTML + CSS + JS）与 public/assets/（manifest.json + 68 项二进制/贴图/着色器）
 * 内联为单个可直接通过 file:// 双击打开、零 CORS 报错的 CHU-World.html。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { TRACKS } from '../src/audio/musicCatalog.js';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const distDir = path.join(root, 'dist');
const distIndexPath = path.join(distDir, 'index.html');
const assetsDir = path.join(root, 'public', 'assets');
const manifestPath = path.join(assetsDir, 'manifest.json');
const outputPath = path.join(root, 'CHU-World.html');

function fail(msg) {
  console.error(`[build-single-html] ${msg}`);
  process.exit(1);
}

function escapeInlineScript(js) {
  return js.replace(/<\/script/gi, '<\\/script');
}

function escapeInlineStyle(css) {
  return css.replace(/<\/style/gi, '<\\/style');
}

function buildEmbeddedLoaderBootstrap() {
  return `
window.__CHU_EMBEDDED_LOADER__ = (function () {
  const cache = new Map();
  function decodeBase64ToArrayBuffer(raw) {
    const clean = raw.replace(/\\s+/g, '');
    if (typeof Uint8Array.fromBase64 === 'function') {
      return Uint8Array.fromBase64(clean).buffer;
    }
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  return function loadEmbeddedAsset(relPath, mode) {
    const key = String(relPath || '').replace(/^\\.?\\//, '').split('?')[0];
    const cacheKey = mode + ':' + key;
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const tag = document.getElementById('embedded-' + key);
    if (!tag) return null;
    const raw = (tag.textContent || '').trim();
    if (mode === 'dataUrl') {
      const mime = key.endsWith('.jpg') || key.endsWith('.jpeg')
        ? 'image/jpeg'
        : key.endsWith('.webp')
          ? 'image/webp'
          : key.endsWith('.png')
            ? 'image/png'
            : 'application/octet-stream';
      const url = 'data:' + mime + ';base64,' + raw;
      cache.set(cacheKey, url);
      return url;
    }
    const buf = decodeBase64ToArrayBuffer(raw);
    cache.set(cacheKey, buf);
    return buf;
  };
})();
`.trim();
}

export function buildSingleHtml({ rebuild = false } = {}) {
  if (rebuild || !existsSync(distIndexPath)) {
    const isWin = process.platform === 'win32';
    const npmCmd = isWin ? 'npm.cmd' : 'npm';
    console.log('[build-single-html] 正在执行 npm run build 生成最新 dist/…');
    const res = spawnSync(npmCmd, ['run', 'build'], { cwd: root, stdio: 'inherit', shell: isWin });
    if (res.status !== 0) process.exit(res.status || 1);
  }
  if (!existsSync(distIndexPath)) fail('缺少 dist/index.html');
  if (!existsSync(manifestPath)) fail('缺少 public/assets/manifest.json');

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const assetList = ['manifest.json', ...(manifest.assets ?? [])];
  for (const rel of assetList) {
    const p = path.join(assetsDir, rel);
    if (!existsSync(p)) fail(`缺少资产文件：${rel}`);
  }

  let html = readFileSync(distIndexPath, 'utf8');

  // 1. 内联所有外部样式表
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, tag => {
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    if (!hrefMatch) return tag;
    const cssPath = path.resolve(distDir, hrefMatch[1].replace(/^\.\//, '').replace(/^\//, ''));
    if (!existsSync(cssPath)) fail(`找不到样式文件：${hrefMatch[1]}`);
    const css = readFileSync(cssPath, 'utf8');
    return `<style>\n${escapeInlineStyle(css)}\n</style>`;
  });

  // 2. 移除 modulepreload 链接（file:// 下不需要且会触发跨域报错）
  html = html.replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*>\s*/gi, '');

  // 3. 收集并内联入口 module script（保证在所有 embedded-* 数据标签之后执行，或将脚本放到 </body> 前）
  const inlinedScripts = [];
  html = html.replace(/<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*><\/script>/gi, (_, src) => {
    const jsPath = path.resolve(distDir, src.replace(/^\.\//, '').replace(/^\//, ''));
    if (!existsSync(jsPath)) fail(`找不到脚本文件：${src}`);
    const js = readFileSync(jsPath, 'utf8');
    inlinedScripts.push(escapeInlineScript(js));
    return '';
  });

  if (!inlinedScripts.length) fail('未在 dist/index.html 中找到主入口 module 脚本');

  // 4. 拼接全部内嵌资产 <script type="application/octet-stream" id="embedded-...">
  const embeddedTags = assetList.map(rel => {
    const bytes = readFileSync(path.join(assetsDir, rel));
    const b64 = bytes.toString('base64');
    return `<script type="application/octet-stream" id="embedded-${rel}">${b64}</script>`;
  });

  for (const { file } of TRACKS) {
    const bytes = readFileSync(path.join(root, 'public', 'music', file));
    embeddedTags.push(`<script type="audio/mpeg" id="embedded-music/${file}">${bytes.toString('base64')}</script>`);
  }

  const bootstrapScript = `<script>${buildEmbeddedLoaderBootstrap()}</script>`;
  const appScripts = inlinedScripts.map(code => `<script type="module">\n${code}\n</script>`).join('\n');
  const notices = readFileSync(path.join(distDir, 'THIRD_PARTY_NOTICES.txt'), 'utf8');
  const credits = '<script type="text/plain" id="third-party-notices">' + notices + '</script>';
  const injection = `\n${embeddedTags.join('\n')}\n${credits}\n${bootstrapScript}\n${appScripts}\n`;

  if (!html.includes('</body>')) fail('dist/index.html 缺少 </body> 标签');
  html = html.replace('</body>', () => `${injection}</body>`);

  if (Buffer.byteLength(html) > 60_000_000) fail('离线 HTML 超过 60 MB，请检查资源体积');
  writeFileSync(outputPath, html, 'utf8');
  const sizeMb = (Buffer.byteLength(html, 'utf8') / (1024 * 1024)).toFixed(2);
  console.log(`[build-single-html] 生成完成：${path.basename(outputPath)}（${sizeMb} MB，内嵌 ${assetList.length} 项资产和 ${TRACKS.length} 首音乐）`);
  return { outputPath, assetCount: assetList.length, sizeMb: Number(sizeMb) };
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectEntry) {
  const rebuild = process.argv.includes('--rebuild');
  buildSingleHtml({ rebuild });
}
