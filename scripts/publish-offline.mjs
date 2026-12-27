#!/usr/bin/env node
/**
 * 离线包国内免梯子分发构建器：
 * 1. 将根目录 CHU-World.html 切成 4 个 ~11MB 分片，作为单 commit orphan 分支 offline-cdn 强推（jsDelivr 拉取）；
 *    - 分片分支仅包含分片与 chunks.json（总树约 43MB，满足 jsDelivr 单文件 <20MB、包 <150MB 限制）
 *    - 下载页引用该 orphan commit 的精确 SHA（jsDelivr 按 commit SHA 永久缓存，绝无旧缓存串包）
 * 2. 生成纯静态 download.html（内嵌配置与多 CDN 流式拼接下载器），写入 dist/download.html；
 * 3. 生成 dist/CHU-World.zip（纯 Node deflate + CRC32，无需系统 zip 命令），供 Pages 原生直链下载兜底。
 *
 * 用法：
 *   node scripts/publish-offline.mjs            正常推送 offline-cdn 分支并生成 dist 文件
 *   node scripts/publish-offline.mjs --dry-run  不推送远端分支，仅本地生成 commit 与 dist 产物（预演用）
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync,
} from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CHUNK_PARTS = 4;
export const CHUNK_CDN_HOSTS = [
  'https://gcore.jsdelivr.net/gh',
  'https://fastly.jsdelivr.net/gh',
  'https://testingcf.jsdelivr.net/gh',
];
export const RELEASE_DIRECT_URL = 'https://github.com/CodeVoyager-docx/CHU-World/releases/download/latest/CHU-World.html';
export const OFFLINE_DOWNLOAD_PAGE_URL = 'https://codevoyager-docx.github.io/CHU-World/download.html';
export const OFFLINE_ZIP_URL = 'https://codevoyager-docx.github.io/CHU-World/CHU-World.zip';
export const OFFLINE_CDN_BRANCH = 'offline-cdn';

export function splitBufferIntoChunks(buffer, parts = DEFAULT_CHUNK_PARTS) {
  const count = Math.max(1, Math.min(parts, buffer.length || 1));
  const chunkSize = Math.ceil(buffer.length / count);
  const chunks = [];
  for (let offset = 0; offset < buffer.length; offset += chunkSize) {
    chunks.push(buffer.subarray(offset, Math.min(offset + chunkSize, buffer.length)));
  }
  return chunks;
}

export function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 生成只含单个文件的合法 ZIP 压缩包（DEFLATE level 9 + UTF-8 文件名标志位）。 */
export function createSingleFileZip(fileName, contentBuffer) {
  const nameBytes = Buffer.from(fileName, 'utf8');
  const compressed = zlib.deflateRawSync(contentBuffer, { level: 9 });
  const crc = crc32(contentBuffer);

  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(0x0800, 6); // UTF-8 文件名
  localHeader.writeUInt16LE(8, 8); // DEFLATE
  localHeader.writeUInt16LE(0, 10);
  localHeader.writeUInt16LE(0x0021, 12); // 固定日期 1980-01-01 保证可重复构建
  localHeader.writeUInt32LE(crc, 14);
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(contentBuffer.length, 22);
  localHeader.writeUInt16LE(nameBytes.length, 26);
  localHeader.writeUInt16LE(0, 28);

  const centralHeader = Buffer.alloc(46);
  centralHeader.writeUInt32LE(0x02014b50, 0);
  centralHeader.writeUInt16LE(20, 4);
  centralHeader.writeUInt16LE(20, 6);
  centralHeader.writeUInt16LE(0x0800, 8);
  centralHeader.writeUInt16LE(8, 10);
  centralHeader.writeUInt16LE(0, 12);
  centralHeader.writeUInt16LE(0x0021, 14);
  centralHeader.writeUInt32LE(crc, 16);
  centralHeader.writeUInt32LE(compressed.length, 20);
  centralHeader.writeUInt32LE(contentBuffer.length, 24);
  centralHeader.writeUInt16LE(nameBytes.length, 28);
  centralHeader.writeUInt32LE(0, 30); // offset 30..31 extra len = 0、32..33 comment len = 0
  centralHeader.writeUInt16LE(0, 34); // disk start
  centralHeader.writeUInt16LE(0, 36); // internal attrs
  centralHeader.writeUInt32LE(0, 38); // external attrs
  centralHeader.writeUInt32LE(0, 42); // local header offset
  // 上面 centralHeader.writeUInt32LE(0, 30) 覆盖了 offset 28 起的 4 字节，但 offset 30/32 的 extra/comment len 保持 0

  const localPart = Buffer.concat([localHeader, nameBytes, compressed]);
  const centralPart = Buffer.concat([centralHeader, nameBytes]);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralPart.length, 12);
  eocd.writeUInt32LE(localPart.length, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([localPart, centralPart, eocd]);
}

export function buildDownloadPageHtml(config) {
  const safeConfig = JSON.stringify(config).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>CHU-World 离线版下载（国内免梯子高速通道）</title>
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif; background: linear-gradient(135deg, #e8f3fb, #f4f8fc); color: #172b44; }
      .card { width: 100%; max-width: 560px; background: #fff; border-radius: 20px; padding: 28px; box-shadow: 0 14px 40px rgba(25, 65, 110, .12); }
      h1 { margin: 0 0 8px; font-size: 22px; }
      .sub { margin: 0 0 20px; font-size: 13px; color: #56687d; line-height: 1.6; }
      .bar-wrap { height: 12px; border-radius: 99px; background: #e8eef6; overflow: hidden; }
      .bar { height: 100%; width: 0%; background: linear-gradient(90deg, #17a4ff, #1677ff); transition: width .2s ease; }
      .row { display: flex; justify-content: space-between; font-size: 13px; color: #40556e; margin-top: 10px; font-variant-numeric: tabular-nums; }
      #status { margin: 14px 0 18px; font-size: 13.5px; color: #1f3b5c; line-height: 1.6; min-height: 22px; }
      #status.err { color: #b42318; font-weight: 600; }
      #status.ok { color: #157347; font-weight: 600; }
      .actions { display: flex; flex-direction: column; gap: 10px; }
      .btn { display: inline-flex; justify-content: center; align-items: center; text-decoration: none; text-align: center; border: 0; border-radius: 12px; padding: 12px 16px; font-size: 14.5px; font-weight: 600; cursor: pointer; }
      .btn-primary { background: #1677ff; color: #fff; }
      .btn-primary:hover { background: #0f66e0; }
      .btn-secondary { background: #eef4fc; color: #1b4f91; }
      .btn-secondary:hover { background: #dfeaf8; }
      .links { margin-top: 20px; padding-top: 16px; border-top: 1px solid #e8eef5; font-size: 12.5px; color: #66788e; line-height: 1.8; }
      .links a { color: #1677ff; text-decoration: none; margin-right: 12px; }
      .links a:hover { text-decoration: underline; }
      .tips { margin: 18px 0 0; font-size: 12px; color: #7b8a9b; line-height: 1.6; }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>CHU-World 离线单文件下载</h1>
      <p class="sub">国内免梯子高速通道：通过 jsDelivr 多节点并行拉取 4 个分片，在本机自动拼回完整的 <b>CHU-World.html</b>（非压缩包，下载后直接双击即玩）。</p>
      <div class="bar-wrap"><div class="bar" id="bar"></div></div>
      <div class="row"><span id="meta">准备开始下载…</span><span id="pct">0%</span></div>
      <div id="status">正在连接国内可直连的 CDN 节点…</div>
      <div class="actions">
        <a class="btn btn-primary" id="save-btn" href="#" download="CHU-World.html" style="display:none">点击保存 CHU-World.html 到本地</a>
        <button class="btn btn-secondary" id="start-btn" type="button">开始 / 重新下载</button>
      </div>
      <div class="links">
        不想用本页拼接？备用原生直链：
        <a href="./CHU-World.zip">ZIP 压缩包直链（免脚本原生下载，约 31MB，解压即得 HTML）</a>
        <a href="${config.releaseDirectUrl}">GitHub Release 原版 .html（有梯子推荐）</a>
        <a href="https://ghproxy.net/${config.releaseDirectUrl}">第三方加速 .html 直链（备选）</a>
      </div>
      <p class="tips">下载完成后解压（若选 ZIP）并将 CHU-World.html 保存到本地，右键用 Chrome 或 Edge 浏览器打开即可离线游玩。Mac 用户不建议使用 Safari。</p>
    </main>
    <script>
      (function () {
        var CONFIG = ${safeConfig};
        var barEl = document.getElementById('bar');
        var pctEl = document.getElementById('pct');
        var metaEl = document.getElementById('meta');
        var statusEl = document.getElementById('status');
        var saveBtn = document.getElementById('save-btn');
        var startBtn = document.getElementById('start-btn');
        var currentRun = 0;

        function fmtMB(n) { return (n / 1048576).toFixed(1) + ' MB'; }
        function setStatus(text, cls) {
          statusEl.textContent = text;
          statusEl.className = cls || '';
        }

        async function fetchChunkWithFailover(chunkIndex, fileName, expectedSize, onBytes) {
          var lastErr = null;
          var maxAttempts = CONFIG.cdns.length + 2;
          for (var attempt = 0; attempt < maxAttempts; attempt++) {
            var cdnBase = CONFIG.cdns[(chunkIndex + attempt) % CONFIG.cdns.length];
            var url = cdnBase + '/' + CONFIG.repo + '@' + CONFIG.commit + '/' + fileName;
            var controller = new AbortController();
            var lastByteAt = Date.now();
            var stallTimer = setInterval(function () {
              if (Date.now() - lastByteAt > CONFIG.stallTimeoutMs) controller.abort();
            }, 500);
            try {
              var resp = await fetch(url, { signal: controller.signal, mode: 'cors' });
              if (!resp.ok) throw new Error('HTTP ' + resp.status);
              lastByteAt = Date.now();
              var reader = resp.body && resp.body.getReader ? resp.body.getReader() : null;
              var bytes;
              if (reader) {
                var chunks = [];
                var got = 0;
                while (true) {
                  var step = await reader.read();
                  if (step.done) break;
                  if (step.value && step.value.byteLength) {
                    chunks.push(step.value);
                    got += step.value.byteLength;
                    lastByteAt = Date.now();
                    onBytes(chunkIndex, got);
                  }
                }
                bytes = new Uint8Array(got);
                var pos = 0;
                for (var ci = 0; ci < chunks.length; ci++) { bytes.set(chunks[ci], pos); pos += chunks[ci].byteLength; }
              } else {
                var ab = await resp.arrayBuffer();
                bytes = new Uint8Array(ab);
                onBytes(chunkIndex, bytes.byteLength);
              }
              clearInterval(stallTimer);
              if (bytes.byteLength !== expectedSize) throw new Error('分片字节数不符（' + bytes.byteLength + ' / ' + expectedSize + '）');
              return bytes;
            } catch (err) {
              clearInterval(stallTimer);
              onBytes(chunkIndex, 0);
              lastErr = err;
            }
          }
          throw new Error('分片 ' + (chunkIndex + 1) + ' 下载失败：' + (lastErr && lastErr.message ? lastErr.message : '网络中断'));
        }

        function toHex(buf) {
          var arr = new Uint8Array(buf), s = '';
          for (var i = 0; i < arr.length; i++) s += arr[i].toString(16).padStart(2, '0');
          return s;
        }

        async function startDownload() {
          var myRun = ++currentRun;
          saveBtn.style.display = 'none';
          barEl.style.width = '0%';
          pctEl.textContent = '0%';
          setStatus('正在并行连接多个国内可直连的 jsDelivr 节点下载分片…');

          var total = CONFIG.size;
          var loadedByChunk = new Array(CONFIG.chunks.length).fill(0);
          var startAt = Date.now();
          var timer = setInterval(function () {
            if (myRun !== currentRun) return;
            var sum = 0;
            for (var i = 0; i < loadedByChunk.length; i++) sum += loadedByChunk[i];
            var ratio = total > 0 ? Math.min(1, sum / total) : 0;
            var secs = Math.max(1, (Date.now() - startAt) / 1000);
            var speed = sum / secs;
            barEl.style.width = (ratio * 100).toFixed(1) + '%';
            pctEl.textContent = Math.floor(ratio * 100) + '%';
            metaEl.textContent = fmtMB(sum) + ' / ' + fmtMB(total) + ' · ' + Math.round(speed / 1024) + ' KB/s';
          }, 250);

          try {
            var buffers = await Promise.all(CONFIG.chunks.map(function (c, idx) {
              return fetchChunkWithFailover(idx, c.file, c.size, function (i, got) {
                if (i >= 0) loadedByChunk[i] = got;
              });
            }));
            if (myRun !== currentRun) return;
            clearInterval(timer);

            setStatus('分片下载完成，正在合并并校验完整性…');
            var merged = new Uint8Array(total);
            var offset = 0;
            for (var i = 0; i < buffers.length; i++) { merged.set(buffers[i], offset); offset += buffers[i].byteLength; }
            if (offset !== total) throw new Error('合并后文件大小异常');

            if (window.crypto && crypto.subtle && CONFIG.sha256) {
              var digest = await crypto.subtle.digest('SHA-256', merged);
              var hex = toHex(digest);
              if (hex !== CONFIG.sha256) throw new Error('文件校验值不一致，请重新点击下载');
            }
            if (myRun !== currentRun) return;

            var blob = new Blob([merged], { type: 'application/octet-stream' });
            var blobUrl = URL.createObjectURL(blob);
            saveBtn.href = blobUrl;
            saveBtn.style.display = 'inline-flex';
            var pct100 = '100%';
            barEl.style.width = pct100;
            pctEl.textContent = pct100;
            metaEl.textContent = fmtMB(total) + ' / ' + fmtMB(total);
            setStatus('已下载并校验完成（SHA-256 一致）！浏览器应已开始保存；若未自动弹出下载，请点击下方蓝色按钮。', 'ok');
            var a = document.createElement('a');
            a.href = blobUrl;
            a.download = 'CHU-World.html';
            document.body.appendChild(a);
            a.click();
            a.remove();
          } catch (err) {
            clearInterval(timer);
            if (myRun !== currentRun) return;
            setStatus((err && err.message ? err.message : String(err)) + '。请点击下方「开始 / 重新下载」，或使用页面下方备用直链。', 'err');
          }
        }

        startBtn.addEventListener('click', function () { startDownload(); });
        startDownload();
      })();
    </script>
  </body>
</html>
`;
}

export async function buildOfflineArtifacts({ pushBranch = true, repoRoot = root } = {}) {
  const htmlPath = path.join(repoRoot, 'CHU-World.html');
  if (!existsSync(htmlPath)) throw new Error('缺少 CHU-World.html，请先执行 npm run build:single');
  const htmlBuf = readFileSync(htmlPath);
  const sha256 = sha256Hex(htmlBuf);
  const chunks = splitBufferIntoChunks(htmlBuf, DEFAULT_CHUNK_PARTS);
  if (chunks.some(c => c.length > 19 * 1024 * 1024)) throw new Error('分片体积超过 19MB 安全线');

  const chunkFiles = chunks.map((buf, i) => ({ file: `part${i}.bin`, size: buf.length }));
  const stagingDir = mkdtempSync(path.join(os.tmpdir(), 'chu-chunks-'));
  const tempIndex = path.join(os.tmpdir(), `chu-chunks-index-${process.pid}-${Date.now()}`);
  const gitDir = path.join(repoRoot, '.git');

  const git = (args, env = {}) =>
    execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...process.env, ...env },
    }).trim();

  try {
    chunks.forEach((buf, i) => writeFileSync(path.join(stagingDir, chunkFiles[i].file), buf));
    writeFileSync(path.join(stagingDir, 'chunks.json'), JSON.stringify({ sha256, size: htmlBuf.length, chunks: chunkFiles }, null, 2));

    const env = {
      GIT_INDEX_FILE: tempIndex,
      GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME || 'github-actions[bot]',
      GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL || 'github-actions[bot]@users.noreply.github.com',
      GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME || 'github-actions[bot]',
      GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL || 'github-actions[bot]@users.noreply.github.com',
    };
    git(['--git-dir', gitDir, '--work-tree', stagingDir, 'read-tree', '--empty'], env);
    git(['--git-dir', gitDir, '--work-tree', stagingDir, 'add', '-A'], env);
    const tree = git(['--git-dir', gitDir, 'write-tree'], env);
    const commit = git(['--git-dir', gitDir, 'commit-tree', tree, '-m', `Offline CDN chunks (sha256:${sha256.slice(0, 12)})`], env);

    if (pushBranch) {
      execFileSync('git', ['push', '--force', 'origin', `${commit}:refs/heads/${OFFLINE_CDN_BRANCH}`], {
        cwd: repoRoot,
        stdio: 'inherit',
        env,
      });
      console.log(`[offline-cdn] 已强推 orphan 分片分支 commit=${commit}`);
    } else {
      console.log(`[offline-cdn] Dry run：commit=${commit}（未推送远端）`);
    }

    const config = {
      repo: 'CodeVoyager-docx/CHU-World',
      commit,
      size: htmlBuf.length,
      sha256,
      cdns: CHUNK_CDN_HOSTS,
      stallTimeoutMs: 20000,
      releaseDirectUrl: RELEASE_DIRECT_URL,
      chunks: chunkFiles,
    };
    const distDir = path.join(repoRoot, 'dist');
    writeFileSync(path.join(distDir, 'download.html'), buildDownloadPageHtml(config), 'utf8');
    const zipBuf = createSingleFileZip('CHU-World.html', htmlBuf);
    writeFileSync(path.join(distDir, 'CHU-World.zip'), zipBuf);
    console.log(`[offline-cdn] 已生成 dist/download.html 与 dist/CHU-World.zip（zip ${(zipBuf.length / 1048576).toFixed(2)} MB）`);
    return { commit, config, zipSize: zipBuf.length };
  } finally {
    rmSync(stagingDir, { recursive: true, force: true });
    rmSync(tempIndex, { force: true });
  }
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectEntry) {
  const dryRun = process.argv.includes('--dry-run');
  buildOfflineArtifacts({ pushBranch: !dryRun }).catch(err => {
    console.error('[offline-cdn] 失败:', err?.message || err);
    process.exit(1);
  });
}
