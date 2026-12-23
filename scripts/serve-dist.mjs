#!/usr/bin/env node
/**
 * world-CHU 本地静态服务与一键浏览器启动器。
 * 零外部依赖；对 .gz 资产返回 application/octet-stream 且不附带 Content-Encoding，避免双重解压。
 */
import http from 'node:http';
import { existsSync, createReadStream, statSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const distDir = path.join(root, 'dist');
const manifestPath = path.join(root, 'public', 'assets', 'manifest.json');
const distIndexPath = path.join(distDir, 'index.html');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glsl': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.gz': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.woff2': 'font/woff2',
};

function ensureBuilt() {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  // 若已打包好 dist/index.html 与 dist/assets/manifest.json，直接秒开（发给同学免装 Node 依赖或无源 HTML 都能玩！）
  if (existsSync(distIndexPath) && existsSync(path.join(distDir, 'assets', 'manifest.json'))) {
    return;
  }
  if (!existsSync(path.join(root, 'node_modules'))) {
    console.log('[world-CHU] 检测到首次运行，正在安装依赖…');
    const r = spawnSync(npmCmd, ['install'], { cwd: root, stdio: 'inherit' });
    if (r.status !== 0) process.exit(r.status || 1);
  }
  if (!existsSync(manifestPath)) {
    console.log('[world-CHU] 正在检查/拆包三维校园资产…');
    const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'extract-assets.mjs')], { cwd: root, stdio: 'inherit' });
    if (r.status !== 0) process.exit(r.status || 1);
  }
  if (!existsSync(distIndexPath)) {
    console.log('[world-CHU] 未发现 dist/，正在自动构建生产包…');
    const r = spawnSync(npmCmd, ['run', 'build'], { cwd: root, stdio: 'inherit' });
    if (r.status !== 0) process.exit(r.status || 1);
  }
}

function safeResolve(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent((urlPath || '/').split('?')[0].split('#')[0]);
  } catch {
    return null;
  }
  if (decoded === '/' || decoded === '') decoded = '/index.html';
  const candidate = path.normalize(path.join(distDir, decoded));
  if (!candidate.startsWith(distDir + path.sep) && candidate !== distIndexPath) return null;
  return candidate;
}

function createStaticServer() {
  return http.createServer((req, res) => {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }
    let filePath = safeResolve(req.url);
    if (!filePath || !existsSync(filePath) || statSync(filePath).isDirectory()) {
      const clean = (req.url || '').split('?')[0];
      if (!clean.startsWith('/assets/') && !path.extname(clean)) {
        filePath = distIndexPath;
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
    }
    const ext = path.extname(filePath).toLowerCase();
    const stat = statSync(filePath);
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': mime,
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      'X-World-CHU-Server': '1',
    };
    res.writeHead(200, headers);
    if (method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(filePath).pipe(res);
  });
}

async function isWorldChuRunning(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, { method: 'HEAD' });
    return res.ok && res.headers.get('x-world-chu-server') === '1';
  } catch {
    return false;
  }
}

function openBrowser(url) {
  if (process.env.WORLD_CHU_NO_OPEN === '1' || process.env.HI_CHD_NO_OPEN === '1') return;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.unref();
  } catch {
    console.log(`[world-CHU] 请手动在浏览器打开：${url}`);
  }
}

async function tryListen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = err => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

async function main() {
  ensureBuilt();
  const basePort = Number(process.env.PORT || 4173);
  const maxPort = basePort + 17;

  if (await isWorldChuRunning(basePort)) {
    const url = `http://127.0.0.1:${basePort}`;
    console.log(`[world-CHU] 检测到本地服务已在运行，正在为你直接打开：${url}`);
    openBrowser(url);
    return;
  }

  const server = createStaticServer();
  let chosenPort = null;
  for (let p = basePort; p <= maxPort; p++) {
    try {
      chosenPort = await tryListen(server, p);
      break;
    } catch (err) {
      if (err && err.code === 'EADDRINUSE') {
        if (await isWorldChuRunning(p)) {
          const url = `http://127.0.0.1:${p}`;
          console.log(`[world-CHU] 检测到本地服务已在运行，正在为你直接打开：${url}`);
          openBrowser(url);
          return;
        }
        continue;
      }
      throw err;
    }
  }
  if (!chosenPort) {
    console.error(`[world-CHU] 端口 ${basePort}-${maxPort} 均被占用，请关闭部分程序后重试。`);
    process.exit(1);
  }

  const url = `http://127.0.0.1:${chosenPort}`;
  console.log(`\n========================================`);
  console.log(`  world-CHU 1.0 长安大学渭水校区 3D 校园漫游`);
  console.log(`  已启动：${url}`);
  console.log(`  关闭方式：在此窗口按 Ctrl + C 即可退出`);
  console.log(`========================================\n`);
  openBrowser(url);

  const shutdown = () => {
    console.log('\n[world-CHU] 正在关闭本地服务…');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(err => {
  console.error('[world-CHU] 启动失败：', err);
  process.exit(1);
});
