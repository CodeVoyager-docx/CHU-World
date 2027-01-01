#!/usr/bin/env node
/**
 * CHU-World 本地静态服务与一键浏览器启动器。
 * 零外部依赖；对 .gz 资产返回 application/octet-stream 且不附带 Content-Encoding，避免双重解压。
 */
import http from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, createReadStream, readFileSync, statSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const distDir = path.join(root, 'dist');
const manifestPath = path.join(root, 'public', 'assets', 'manifest.json');
const distIndexPath = path.join(distDir, 'index.html');
const distManifestPath = path.join(distDir, 'assets', 'manifest.json');

function readAppVersion() {
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
    return pkg.version || '2.0.0';
  } catch {
    return '2.0.0';
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.mp3': 'audio/mpeg',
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

function runNpm(...args) {
  const isWin = process.platform === 'win32';
  const cmd = isWin ? 'cmd.exe' : 'npm';
  const argv = isWin ? ['/d', '/c', 'npm.cmd', ...args] : args;
  const result = spawnSync(cmd, argv, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}

function ensureBuilt(rebuild) {
  if (!rebuild && existsSync(distIndexPath) && existsSync(distManifestPath)) {
    return;
  }
  // 从旧版本升级时 node_modules 已存在，但可能还没有道路裁剪库。
  if (!existsSync(path.join(root, 'node_modules', 'clipper-lib', 'clipper.js'))) {
    console.log('[CHU-World] 正在安装缺少的项目依赖…');
    runNpm('install');
  }
  if (!existsSync(manifestPath)) {
    console.log('[CHU-World] 正在检查/拆包三维校园资产…');
    const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'extract-assets.mjs')], { cwd: root, stdio: 'inherit' });
    if (r.status !== 0) process.exit(r.status || 1);
  }
  console.log('[CHU-World] 正在从当前源码构建生产包…');
  runNpm('run', 'build');
}

export function parsePort(raw, fallback = 4173) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return fallback;
  return n;
}

export function safeResolve(urlPath, baseDir = distDir) {
  let decoded;
  try {
    decoded = decodeURIComponent((urlPath || '/').split('?')[0].split('#')[0]);
  } catch {
    return { status: 400, filePath: null };
  }
  if (decoded.includes('\0')) {
    return { status: 400, filePath: null };
  }
  const normalizedBase = path.resolve(baseDir);
  const indexTarget = path.join(normalizedBase, 'index.html');
  if (decoded === '/' || decoded === '') decoded = '/index.html';
  const candidate = path.resolve(normalizedBase, `.${decoded.startsWith('/') ? decoded : `/${decoded}`}`);
  if (!candidate.startsWith(normalizedBase + path.sep) && candidate !== indexTarget) {
    return { status: 403, filePath: null };
  }
  return { status: 200, filePath: candidate };
}

// 多份校园源码可能同时启动，只复用同一目录的服务，不在响应头暴露本机路径。
function siteId(baseDir) {
  return createHash('sha256').update(path.resolve(baseDir)).digest('hex');
}

export function createStaticServer(baseDir = distDir) {
  const indexPath = path.join(path.resolve(baseDir), 'index.html');
  const id = siteId(baseDir);
  return http.createServer((req, res) => {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }
    const resolved = safeResolve(req.url, baseDir);
    if (resolved.status !== 200 || !resolved.filePath) {
      res.writeHead(resolved.status === 400 ? 400 : 403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(resolved.status === 400 ? 'Bad Request' : 'Forbidden');
      return;
    }

    let filePath = resolved.filePath;
    let stat = null;
    try {
      stat = statSync(filePath);
    } catch {
      stat = null;
    }

    if (!stat || stat.isDirectory()) {
      const clean = (req.url || '').split('?')[0];
      if (!clean.startsWith('/assets/') && !path.extname(clean)) {
        filePath = indexPath;
        try {
          stat = statSync(filePath);
        } catch {
          stat = null;
        }
      }
      if (!stat || stat.isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': mime,
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      'X-CHU-World-Server': '1',
      'X-CHU-World-Site': id,
    };
    res.writeHead(200, headers);
    if (method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
      } else {
        res.destroy();
      }
    });
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.pipe(res);
  });
}

async function isCHUWorldRunning(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, {
      method: 'HEAD',
      signal: AbortSignal.timeout(1500),
    });
    return res.ok && res.headers.get('x-chu-world-server') === '1'
      && res.headers.get('x-chu-world-site') === siteId(distDir);
  } catch {
    return false;
  }
}

/**
 * 按平台解析浏览器启动命令：优先 Google Chrome，未安装则使用 Microsoft Edge，均未检测到时回退系统默认浏览器。
 */
export function resolveBrowserLaunch(url, options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const exists = options.exists ?? existsSync;
  const home = options.home ?? os.homedir();

  if (platform === 'darwin') {
    const chromeApps = [
      '/Applications/Google Chrome.app',
      home ? `${home}/Applications/Google Chrome.app` : '',
    ].filter(Boolean);
    for (const app of chromeApps) {
      if (exists(app)) return { browser: 'Google Chrome', cmd: 'open', args: ['-a', app, url] };
    }
    const edgeApps = [
      '/Applications/Microsoft Edge.app',
      home ? `${home}/Applications/Microsoft Edge.app` : '',
    ].filter(Boolean);
    for (const app of edgeApps) {
      if (exists(app)) return { browser: 'Microsoft Edge', cmd: 'open', args: ['-a', app, url] };
    }
    return { browser: '系统默认浏览器', cmd: 'open', args: [url] };
  }

  if (platform === 'win32') {
    const pf = env.PROGRAMFILES || env.ProgramFiles || 'C:\\Program Files';
    const pf86 = env['PROGRAMFILES(X86)'] || env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const localApp = env.LOCALAPPDATA || env.LocalAppData || '';
    const chromeExes = [
      `${pf}\\Google\\Chrome\\Application\\chrome.exe`,
      `${pf86}\\Google\\Chrome\\Application\\chrome.exe`,
      localApp ? `${localApp}\\Google\\Chrome\\Application\\chrome.exe` : '',
    ].filter(Boolean);
    for (const exe of chromeExes) {
      if (exists(exe)) return { browser: 'Google Chrome', cmd: exe, args: [url] };
    }
    const edgeExes = [
      `${pf86}\\Microsoft\\Edge\\Application\\msedge.exe`,
      `${pf}\\Microsoft\\Edge\\Application\\msedge.exe`,
      localApp ? `${localApp}\\Microsoft\\Edge\\Application\\msedge.exe` : '',
    ].filter(Boolean);
    for (const exe of edgeExes) {
      if (exists(exe)) return { browser: 'Microsoft Edge', cmd: exe, args: [url] };
    }
    return { browser: '系统默认浏览器', cmd: 'cmd', args: ['/c', 'start', '', url] };
  }

  const linuxCandidates = [
    { browser: 'Google Chrome', cmd: '/usr/bin/google-chrome' },
    { browser: 'Google Chrome', cmd: '/usr/bin/google-chrome-stable' },
    { browser: 'Microsoft Edge', cmd: '/usr/bin/microsoft-edge' },
    { browser: 'Microsoft Edge', cmd: '/usr/bin/microsoft-edge-stable' },
  ];
  for (const item of linuxCandidates) {
    if (exists(item.cmd)) return { browser: item.browser, cmd: item.cmd, args: [url] };
  }
  return { browser: '系统默认浏览器', cmd: 'xdg-open', args: [url] };
}

function openBrowser(url) {
  if (process.env.CHU_WORLD_NO_OPEN === '1') return;
  const launch = resolveBrowserLaunch(url);
  console.log(`[CHU-World] 正在使用 ${launch.browser} 打开：${url}`);
  try {
    const child = spawn(launch.cmd, launch.args, { stdio: 'ignore', detached: true, windowsHide: true });
    child.on('error', () => {
      console.log(`[CHU-World] 自动打开失败，请手动在 Chrome 或 Edge 中访问：${url}`);
    });
    child.unref();
  } catch {
    console.log(`[CHU-World] 自动打开失败，请手动在 Chrome 或 Edge 中访问：${url}`);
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
  ensureBuilt(process.argv.includes('--rebuild'));
  const basePort = parsePort(process.env.PORT, 4173);
  const maxPort = Math.min(65535, basePort + 17);

  if (await isCHUWorldRunning(basePort)) {
    const url = `http://127.0.0.1:${basePort}`;
    console.log(`[CHU-World] 检测到本地服务已在运行，正在为你直接打开：${url}`);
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
        if (await isCHUWorldRunning(p)) {
          const url = `http://127.0.0.1:${p}`;
          console.log(`[CHU-World] 检测到本地服务已在运行，正在为你直接打开：${url}`);
          openBrowser(url);
          return;
        }
        continue;
      }
      throw err;
    }
  }
  if (!chosenPort) {
    console.error(`[CHU-World] 端口 ${basePort}-${maxPort} 均被占用，请关闭部分程序后重试。`);
    process.exit(1);
  }

  const url = `http://127.0.0.1:${chosenPort}`;
  const appVersion = readAppVersion();
  console.log(`\n========================================`);
  console.log(`  CHU-World ${appVersion} 长安大学渭水校区 3D 校园漫游`);
  console.log(`  已启动：${url}`);
  console.log(`  关闭方式：在此窗口按 Ctrl + C 即可退出`);
  console.log(`========================================\n`);
  openBrowser(url);

  const shutdown = () => {
    console.log('\n[CHU-World] 正在关闭本地服务…');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectEntry) {
  main().catch(err => {
    console.error('[CHU-World] 启动失败：', err);
    process.exit(1);
  });
}
