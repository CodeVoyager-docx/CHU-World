import { describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import os from 'node:os';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { isOriginalSourceHtml, resolveSourceInDir, canSkip } from '../../scripts/extract-assets.mjs';
import { safeResolve, parsePort, createStaticServer, resolveBrowserLaunch } from '../../scripts/serve-dist.mjs';
import { runWithConcurrency, fetchWithRetry } from '../../src/world/assetLoader.js';
import { APP_VERSION } from '../../src/world/constants.js';
import { CHANGELOG_ENTRIES } from '../../src/ui/changelogData.js';
import { renderChangelogInto } from '../../src/ui/settingsModal.js';
import { CampusRenderer } from '../../src/world/campusRenderer.js';
import { createStylizedCharacter, PlayerAvatar } from '../../src/entities/stylizedCharacter.js';
import { LofiMusicPlayer, DormAndClassroomManager } from '../../src/world/dormAndClassroom.js';
import { TeleportEffectManager } from '../../src/entities/teleportBeam.js';
import { SpiderWebSystem } from '../../src/entities/spiderWebSystem.js';
import { BvhWorldCollider } from '../../src/physics/bvhCollider.js';
import { CampusClock } from '../../src/entities/shuttleManager.js';
import { installFakeDocument } from './testDoubles.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const pkg = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));

describe('P0-01 & P2-11 构建与静态服务脚本加固', () => {
  it('extract-assets 严格排除 CHU-World.html 单文件产物，资产齐全时幂等跳过', () => {
    const standalone = path.join(repoRoot, 'CHU-World.html');
    expect(isOriginalSourceHtml(standalone)).toBe(false);
    const resolved = resolveSourceInDir(repoRoot);
    if (resolved) {
      expect(path.basename(resolved).toLowerCase()).not.toBe('chu-world.html');
    }
    expect(canSkip(null, { forceRun: false })).toBe(true);
  });

  it('serve-dist 拦截路径穿越（403）与非法编码（400）并校验 PORT', () => {
    expect(safeResolve('/%2e%2e/package.json', path.join(repoRoot, 'dist')).status).toBe(403);
    expect(safeResolve('/../../etc/passwd', path.join(repoRoot, 'dist')).status).toBe(403);
    expect(safeResolve('/%E0%A4%A', path.join(repoRoot, 'dist')).status).toBe(400);
    expect(safeResolve('/', path.join(repoRoot, 'dist')).status).toBe(200);

    expect(parsePort('4185', 4173)).toBe(4185);
    expect(parsePort('0', 4173)).toBe(4173);
    expect(parsePort('70000', 4173)).toBe(4173);
    expect(parsePort('invalid', 4173)).toBe(4173);
  });

  it('serve-dist 跨平台优先选择 Chrome，未安装时回退 Edge，均缺失时回退系统默认浏览器', () => {
    const url = 'http://127.0.0.1:4173';
    // macOS：同时存在 Chrome 与 Edge -> 优先 Chrome
    const macBoth = resolveBrowserLaunch(url, {
      platform: 'darwin',
      home: '/Users/tester',
      exists: p => p === '/Applications/Google Chrome.app' || p === '/Applications/Microsoft Edge.app',
    });
    expect(macBoth).toEqual({ browser: 'Google Chrome', cmd: 'open', args: ['-a', '/Applications/Google Chrome.app', url] });

    // macOS：仅安装 Edge -> 回退 Edge
    const macEdge = resolveBrowserLaunch(url, {
      platform: 'darwin',
      home: '/Users/tester',
      exists: p => p === '/Applications/Microsoft Edge.app',
    });
    expect(macEdge).toEqual({ browser: 'Microsoft Edge', cmd: 'open', args: ['-a', '/Applications/Microsoft Edge.app', url] });

    // macOS：均未安装 -> 回退系统默认
    const macNone = resolveBrowserLaunch(url, { platform: 'darwin', home: '/Users/tester', exists: () => false });
    expect(macNone).toEqual({ browser: '系统默认浏览器', cmd: 'open', args: [url] });

    // Windows：同时存在 Chrome 与 Edge -> 优先 Chrome
    const winEnv = {
      ProgramFiles: 'C:\\Program Files',
      'ProgramFiles(x86)': 'C:\\Program Files (x86)',
      LocalAppData: 'C:\\Users\\tester\\AppData\\Local',
    };
    const winBoth = resolveBrowserLaunch(url, {
      platform: 'win32',
      env: winEnv,
      exists: p => p.endsWith('chrome.exe') || p.endsWith('msedge.exe'),
    });
    expect(winBoth).toEqual({
      browser: 'Google Chrome',
      cmd: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      args: [url],
    });

    // Windows：仅安装 Edge -> 回退 Edge
    const winEdge = resolveBrowserLaunch(url, {
      platform: 'win32',
      env: winEnv,
      exists: p => p === 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    });
    expect(winEdge).toEqual({
      browser: 'Microsoft Edge',
      cmd: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      args: [url],
    });

    // Windows：均未安装 -> 回退 cmd start
    const winNone = resolveBrowserLaunch(url, { platform: 'win32', env: winEnv, exists: () => false });
    expect(winNone).toEqual({ browser: '系统默认浏览器', cmd: 'cmd', args: ['/c', 'start', '', url] });
  });

  it('serve-dist 实测路径穿越返回 403 且 .gz 返回 application/octet-stream 无 Content-Encoding', async () => {
    // 自造临时目录作为静态根，保证未构建 dist/ 的全新 checkout（如 CI 先跑 npm test）也能通过
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'chu-serve-test-'));
    mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
    writeFileSync(path.join(tmpDir, 'index.html'), '<!doctype html><html><body>ok</body></html>');
    writeFileSync(path.join(tmpDir, 'assets', 'meta.json.gz'), gzipSync(Buffer.from('{"ok":true}')));

    const server = createStaticServer(tmpDir);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
      const badStatus = await new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: '/%2e%2e/package.json', method: 'GET' }, res => {
          res.resume();
          resolve(res.statusCode);
        });
        req.on('error', reject);
        req.end();
      });
      expect(badStatus).toBe(403);
      const gz = await fetch(`http://127.0.0.1:${port}/assets/meta.json.gz`, { method: 'HEAD' });
      expect(gz.status).toBe(200);
      expect(gz.headers.get('content-type')).toBe('application/octet-stream');
      expect(gz.headers.get('content-encoding')).toBeNull();
    } finally {
      await new Promise(resolve => server.close(resolve));
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('U-01 / P2-08 / P2-10 有界并发池与超时重试加载器', () => {
  it('runWithConcurrency 严格将并发数控制在上限以内并按原序返回结果', async () => {
    let active = 0;
    let peak = 0;
    const tasks = Array.from({ length: 18 }, (_, i) => async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise(r => setTimeout(r, 4 + (i % 3) * 3));
      active--;
      return i * 2;
    });
    const out = await runWithConcurrency(tasks, 6);
    expect(peak).toBeLessThanOrEqual(6);
    expect(out).toEqual(Array.from({ length: 18 }, (_, i) => i * 2));
  });

  it('fetchWithRetry 首次与重试全程保持干净 URL（不追加 ?retry=N 击穿缓存）并成功恢复', async () => {
    const seenUrls = [];
    let attempt = 0;
    const mockFetch = async url => {
      seenUrls.push(url);
      attempt++;
      if (attempt < 3) {
        return { ok: false, status: 503, statusText: 'Unavailable', headers: new Headers() };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
      };
    };
    const res = await fetchWithRetry('https://example.test/assets/geo0.bin.gz', 'geo0.bin.gz', {
      fetchImpl: mockFetch,
      timeoutMs: 2000,
      maxRetries: 3,
      baseDelayMs: 5,
    });
    expect(new Uint8Array(res.buffer)).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(seenUrls).toEqual([
      'https://example.test/assets/geo0.bin.gz',
      'https://example.test/assets/geo0.bin.gz',
      'https://example.test/assets/geo0.bin.gz',
    ]);
  });

  it('fetchWithRetry 持续 404 重试耗尽后抛出含文件名的中文错误', async () => {
    const mockFetch = async () => ({ ok: false, status: 404, statusText: 'Not Found', headers: new Headers() });
    await expect(
      fetchWithRetry('https://example.test/assets/geo7.bin.gz', 'geo7.bin.gz', {
        fetchImpl: mockFetch,
        timeoutMs: 500,
        maxRetries: 2,
        baseDelayMs: 5,
      }),
    ).rejects.toThrow(/geo7\.bin\.gz.*HTTP 404/);
  });
});

describe('U-27 / U-09 / P3-08 单一版本源 2.0.0 与更新日志防 XSS', () => {
  it('APP_VERSION 与 package.json 版本一致且更新记录首项为 2.0.0', () => {
    expect(APP_VERSION).toBe('2.0.0');
    expect(pkg.version).toBe(APP_VERSION);
    expect(CHANGELOG_ENTRIES[0]).toMatchObject({ version: '2.0.0', tag: '2.0版', date: '正式版' });
    expect(CHANGELOG_ENTRIES[0].defaultOpen).toBe(true);
    expect(CHANGELOG_ENTRIES[1].version).toBe('1.0.0');
    expect(CHANGELOG_ENTRIES[1].defaultOpen).toBe(false);
  });

  it('renderChangelogInto 使用纯文本写入，严防 <script> 注入', () => {
    const nodes = [];
    const makeEl = tag => ({
      tagName: tag.toUpperCase(),
      className: '',
      open: false,
      textContent: '',
      children: [],
      appendChild(child) { this.children.push(child); return child; },
    });
    const origDoc = globalThis.document;
    globalThis.document = {
      createElement: tag => {
        const el = makeEl(tag);
        nodes.push(el);
        return el;
      },
    };
    try {
      const container = makeEl('div');
      renderChangelogInto(container, [{
        version: '2.0.0',
        date: '<img src=x onerror=alert(1)>',
        tag: '<script>evil()</script>',
        defaultOpen: true,
        summary: '<script>xss</script>',
        groups: [{ title: '<b>标题</b>', items: ['<script>alert(2)</script>'] }],
      }]);
      expect(nodes.some(n => n.tagName === 'SCRIPT')).toBe(false);
      expect(container.children).toHaveLength(1);
      expect(container.children[0].open).toBe(true);
      const li = nodes.find(n => n.tagName === 'LI');
      expect(li.textContent).toBe('<script>alert(2)</script>');
    } finally {
      globalThis.document = origDoc;
    }
  });
});

describe('P1-05 画质切换无 MSAA 1×1 崩坏与自适应降档重置', () => {
  it('dpr=1 无 MSAA 下从 normal 切 high 正确扩容 sceneTarget 且不误开 alphaToCoverage', () => {
    const origWindow = globalThis.window;
    globalThis.window = { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720 };
    try {
      let targetW = 1;
      let targetH = 1;
      const fake = {
        quality: 'normal',
        supportedSamples: [],
        _adaptiveScale: 0.78,
        _adaptiveDropTrees: true,
        _slowTime: 5,
        _fastTime: 1,
        _dimX: 1280,
        _dimY: 720,
        _rtW: 1280,
        _rtH: 720,
        _samples: 0,
        _pendingSamples: 0,
        canvas: { clientWidth: 1280, clientHeight: 720 },
        gl: { SAMPLES: 1, getParameter: () => 0 },
        uniforms: { performance: { value: 1 }, nearTrees: { value: 16 }, haveSamples: { value: 1 } },
        postUniforms: { quality: { value: 0 }, edgeBoost: { value: 0 }, px: { value: new THREE.Vector2() }, sensor: { value: new THREE.Vector2() } },
        materials: { leaves: { alphaToCoverage: true } },
        treeDeck: { material: { alphaToCoverage: true } },
        sceneTarget: {
          get width() { return targetW; },
          get height() { return targetH; },
          samples: 0,
          dispose: vi.fn(),
          setSize: vi.fn((w, h) => { targetW = w; targetH = h; }),
        },
        renderer: { setPixelRatio: vi.fn(), setSize: vi.fn() },
        _applyQualityState: CampusRenderer.prototype._applyQualityState,
      };

      CampusRenderer.prototype.setQuality.call(fake, 'high');
      expect(fake._adaptiveScale).toBe(1);
      expect(fake._adaptiveDropTrees).toBe(false);
      expect(fake.uniforms.haveSamples.value).toBe(0);
      expect(fake.materials.leaves.alphaToCoverage).toBe(false);
      expect(fake.treeDeck.material.alphaToCoverage).toBe(false);

      const cam = { aspect: 1, updateProjectionMatrix: vi.fn() };
      const resized = CampusRenderer.prototype._resizeIfNeeded.call(fake, cam);
      expect(resized).toBe(true);
      expect(fake.sceneTarget.setSize).toHaveBeenCalledWith(1280, 720);
      expect(targetW).toBe(1280);
      expect(targetH).toBe(720);
    } finally {
      globalThis.window = origWindow;
    }
  });
});

describe('P1-06 角色静态道具材质共享与按需 flightAura', () => {
  it('普通 NPC 不分配 flightAura，共享道具材质且单实例 dispose 不破坏共享材质', () => {
    const restore = installFakeDocument();
    try {
      const npcA = createStylizedCharacter({ hasApron: true, deskProp: 'mealTray' });
      const npcB = createStylizedCharacter({ hasApron: true, deskProp: 'mealTray' });
      expect(npcA.root.getObjectByName('飞行彩虹光环')).toBeUndefined();
      expect(npcB.root.getObjectByName('飞行彩虹光环')).toBeUndefined();

      const hpA = npcA.headphonesGroup.children[0].material;
      const hpB = npcB.headphonesGroup.children[0].material;
      expect(hpA).toBe(hpB);

      const disposeSpy = vi.spyOn(hpA, 'dispose');
      npcA.dispose();
      expect(disposeSpy).not.toHaveBeenCalled();
      npcB.dispose();
      disposeSpy.mockRestore();

      const scene = new THREE.Scene();
      const player = new PlayerAvatar(scene);
      expect(player.root.getObjectByName('飞行彩虹光环')).toBeDefined();
      player.dispose();
    } finally {
      restore();
    }
  });
});

describe('P2-12 LofiMusicPlayer 防挂起爆音与统一 AudioContext 关闭', () => {
  it('suspended 状态不堆叠振荡器节点，stop 立即断停且 dispose 关闭 AudioContext', () => {
    const createdOscs = [];
    const fakeCtx = {
      state: 'suspended',
      currentTime: 0,
      destination: {},
      resume: vi.fn(async () => {}),
      close: vi.fn(async () => { fakeCtx.state = 'closed'; }),
      createGain: vi.fn(() => ({
        gain: {
          value: 1,
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
          cancelScheduledValues: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createBiquadFilter: vi.fn(() => ({
        type: 'lowpass',
        frequency: { value: 1000 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createOscillator: vi.fn(() => {
        const osc = {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
          onended: null,
        };
        createdOscs.push(osc);
        return osc;
      }),
    };

    const origWin = globalThis.window;
    globalThis.window = { AudioContext: vi.fn(() => fakeCtx) };
    try {
      const mgr = new DormAndClassroomManager(new THREE.Scene());
      mgr.music.start();
      // suspended 态不得创建振荡器
      expect(createdOscs).toHaveLength(0);
      mgr.music.stop();

      // 切换 running 后正常播放，stop 立刻调用 osc.stop()
      fakeCtx.state = 'running';
      mgr.music.start();
      expect(createdOscs.length).toBeGreaterThan(0);
      mgr.music.stop();
      expect(createdOscs.every(o => o.stop.mock.calls.length >= 1)).toBe(true);

      mgr.playElevatorDing();
      mgr.dispose();
      expect(fakeCtx.close).toHaveBeenCalledTimes(1);
      expect(fakeCtx.state).toBe('closed');
    } finally {
      globalThis.window = origWin;
    }
  });
});

describe('P3-01 / P3-03 / P3-06 / P3-11 池化与生命周期防护', () => {
  it('TeleportEffectManager 连续 4 次光柱不增删场景 PointLight 数量', () => {
    const scene = new THREE.Scene();
    const fx = new TeleportEffectManager(scene);
    const countLights = () => {
      let c = 0;
      scene.traverse(o => { if (o.isPointLight) c++; });
      return c;
    };
    expect(countLights()).toBe(1);
    for (let i = 0; i < 4; i++) {
      fx.spawnBeam(i * 10, 0, 0, 0.2);
      expect(countLights()).toBe(1);
      fx.update(0.25);
      expect(countLights()).toBe(1);
    }
    fx.dispose();
    expect(countLights()).toBe(0);
  });

  it('BvhWorldCollider.dispose() 正确重置 webReady = false', () => {
    const bvh = new BvhWorldCollider();
    bvh.webReady = true;
    bvh.dispose();
    expect(bvh.webReady).toBe(false);
    expect(bvh.ready).toBe(false);
  });

  it('SpiderWebSystem 使用定长对象池复用粒子不持续增长场景子对象', () => {
    const scene = new THREE.Scene();
    const web = new SpiderWebSystem(scene);
    const initialChildren = web.group.children.length;
    const player = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0 };
    web.fire(player, new THREE.Vector3(40, 0, 15));
    for (let i = 0; i < 60; i++) web.update(0.03, player, 0);
    expect(web.group.children.length).toBe(initialChildren);
    web.dispose();
  });

  it('CampusClock 抵御 NaN / Infinity 不产生 NaN:NaN', () => {
    const c = new CampusClock(Number.NaN);
    expect(Number.isFinite(c.minutes)).toBe(true);
    expect(c.format()).not.toContain('NaN');
    c.setMinutes(Number.NaN);
    c.setMinutes(Number.POSITIVE_INFINITY);
    c.step(Number.NaN);
    expect(Number.isFinite(c.minutes)).toBe(true);
    expect(c.format()).toMatch(/^\d{2}:\d{2}$/);
  });
});
