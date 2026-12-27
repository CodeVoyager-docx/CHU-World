#!/usr/bin/env node
/**
 * 离线包国内免梯子分发构建器：
 * 1. 将根目录 CHU-World.html 切成 4 个 ~11MB 分片，作为单 commit orphan 分支 offline-cdn 强推（jsDelivr 拉取）；
 *    - 分片分支仅包含分片与 chunks.json（总树约 43MB，满足 jsDelivr 单文件 <20MB、包 <150MB 限制）
 *    - 下载页引用该 orphan commit 的精确 SHA（jsDelivr 按 commit SHA 永久缓存，绝无旧缓存串包）
 * 2. 生成纯静态 download.html（内嵌配置与多 CDN 流式拼接下载器），写入 dist/download.html。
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

export function buildDownloadPageHtml(config) {
  const safeConfig = JSON.stringify(config).replace(/</g, '\\u003c');
  const ghProxyUrl = `https://ghproxy.net/${config.releaseDirectUrl}`;
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>CHU-World 离线版下载（国内免梯子高速通道）</title>
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif; background: linear-gradient(135deg, #e8f3fb, #f4f8fc); color: #172b44; }
      .card { width: 100%; max-width: 560px; background: #fff; border-radius: 20px; padding: 28px; box-shadow: 0 14px 40px rgba(25, 65, 110, .12); text-align: left; }
      h1 { margin: 0 0 8px; font-size: 22px; }
      .sub { margin: 0 0 18px; font-size: 13px; color: #56687d; line-height: 1.6; }
      .download-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
      .download-item { display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; border-radius: 12px; background: #f6f9fd; border: 1px solid #e2ecf7; transition: border-color .15s ease, background .15s ease; }
      .download-item:hover { background: #eef5ff; border-color: #bdd6fb; }
      .download-num { flex: 0 0 auto; width: 22px; height: 22px; border-radius: 6px; background: #1677ff; color: #fff; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; margin-top: 1px; }
      .download-body { flex: 1 1 auto; min-width: 0; text-align: left; }
      .download-link { display: inline-block; color: #1259c3; font-size: 14.5px; font-weight: 600; text-decoration: none; line-height: 1.45; word-break: break-word; }
      .download-link:hover { text-decoration: underline; }
      .download-desc { display: block; margin-top: 2px; font-size: 12px; color: #64748b; line-height: 1.5; }
      .cdn-panel { margin-top: 16px; padding: 14px; border-radius: 12px; background: #f8fbff; border: 1px solid #dce9fa; }
      .cdn-panel[hidden] { display: none; }
      .bar-wrap { height: 10px; border-radius: 99px; background: #e8eef6; overflow: hidden; }
      .bar { height: 100%; width: 0%; background: linear-gradient(90deg, #17a4ff, #1677ff); transition: width .2s ease; }
      .row { display: flex; justify-content: space-between; font-size: 12.5px; color: #40556e; margin-top: 8px; font-variant-numeric: tabular-nums; }
      #status { margin: 10px 0 12px; font-size: 13px; color: #1f3b5c; line-height: 1.55; min-height: 20px; }
      #status.err { color: #b42318; font-weight: 600; }
      #status.ok { color: #157347; font-weight: 600; }
      .actions { display: flex; flex-wrap: wrap; gap: 8px; }
      .btn { display: inline-flex; justify-content: center; align-items: center; text-decoration: none; text-align: center; border: 0; border-radius: 10px; padding: 9px 14px; font-size: 13.5px; font-weight: 600; cursor: pointer; }
      .btn-primary { background: #1677ff; color: #fff; }
      .btn-primary:hover { background: #0f66e0; }
      .btn-secondary { background: #eef4fc; color: #1b4f91; }
      .btn-secondary:hover { background: #dfeaf8; }
      .tips { margin: 18px 0 0; padding-top: 14px; border-top: 1px solid #e8eef5; font-size: 12px; color: #7b8a9b; line-height: 1.6; }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>CHU-World 离线单文件下载</h1>
      <p class="sub">请选择下方任意一条通道下载完整离线版 <b>CHU-World.html</b>（下载后双击即可离线畅玩）：</p>
      <ol class="download-list">
        <li class="download-item">
          <span class="download-num">1</span>
          <div class="download-body">
            <a class="download-link" id="link-github-direct" href="${config.releaseDirectUrl}">GitHub 官方直链下载（需要梯子）</a>
            <span class="download-desc">GitHub Release 原版直链，已开启代理/梯子时最稳最快</span>
          </div>
        </li>
        <li class="download-item">
          <span class="download-num">2</span>
          <div class="download-body">
            <a class="download-link" id="link-china-cdn" href="#cdn-download">国内直连高速下载（免梯子 · jsDelivr 多节点推荐）</a>
            <span class="download-desc">点击立即通过国内可直连的 jsDelivr 多节点并行拉取并校验生成 CHU-World.html</span>
          </div>
        </li>
        <li class="download-item">
          <span class="download-num">3</span>
          <div class="download-body">
            <a class="download-link" id="link-china-mirror" href="${ghProxyUrl}">国内直连加速镜像（免梯子 · ghproxy.net 备用）</a>
            <span class="download-desc">国内第三方 GitHub Release 加速直链，适合浏览器直接下载</span>
          </div>
        </li>
      </ol>
      <div class="cdn-panel" id="cdn-panel" hidden>
        <div class="bar-wrap"><div class="bar" id="bar"></div></div>
        <div class="row"><span id="meta">准备开始下载…</span><span id="pct">0%</span></div>
        <div id="status">正在连接国内可直连的 CDN 节点…</div>
        <div class="actions">
          <a class="btn btn-primary" id="save-btn" href="#" download="CHU-World.html" style="display:none">点击保存 CHU-World.html 到本地</a>
          <button class="btn btn-secondary" id="start-btn" type="button">重新下载</button>
        </div>
      </div>
      <p class="tips">下载完成后将 <b>CHU-World.html</b> 保存到本地，右键用 Chrome 或 Edge 浏览器打开即可离线游玩。Mac 用户不建议使用 Safari。</p>
    </main>
    <script>
      (function () {
        var CONFIG = ${safeConfig};
        var panelEl = document.getElementById('cdn-panel');
        var cdnLink = document.getElementById('link-china-cdn');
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
          if (panelEl) panelEl.hidden = false;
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
            setStatus((err && err.message ? err.message : String(err)) + '。可点击「重新下载」，或改用第 1 / 3 条链接直接下载。', 'err');
          }
        }

        if (cdnLink) {
          cdnLink.addEventListener('click', function (e) {
            e.preventDefault();
            startDownload();
          });
        }
        startBtn.addEventListener('click', function () { startDownload(); });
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
    console.log('[offline-cdn] 已生成 dist/download.html');
    return { commit, config };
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
