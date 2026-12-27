import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BootWatchdog, GLOBAL_STALL_MS, TOTAL_LOAD_TIMEOUT_MS } from '../../src/world/bootWatchdog.js';
import {
  OFFLINE_DOWNLOAD_PAGE_URL,
  OFFLINE_DOWNLOAD_URL,
} from '../../src/world/constants.js';

describe('启动全局超时看门狗与离线下载链接常量', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('默认阈值为 20s 全局零字节停滞、120s 总时长', () => {
    expect(GLOBAL_STALL_MS).toBe(20000);
    expect(TOTAL_LOAD_TIMEOUT_MS).toBe(120000);
  });

  it('L2：字节活动不断重置 20s 停滞计时；一旦静默满 20s 立即触发一次 stall 回调并停止', () => {
    const reasons = [];
    const wd = new BootWatchdog({ onTimeout: r => reasons.push(r) });
    wd.start();
    vi.advanceTimersByTime(15000);
    expect(reasons).toEqual([]);
    wd.notifyActivity(); // 第 15s 有新字节，续命到第 35s
    vi.advanceTimersByTime(19000);
    expect(reasons).toEqual([]); // 第 34s 未到 20s 停滞
    vi.advanceTimersByTime(1500); // 第 35.5s，距上次活动 20.5s
    expect(reasons).toEqual(['stall']);
    vi.advanceTimersByTime(200000);
    expect(reasons).toEqual(['stall']); // 只触发一次，不重复弹窗
  });

  it('L3：即使字节一直在流动，总时长满 120s 仍未就绪也触发 total 回调', () => {
    const reasons = [];
    const wd = new BootWatchdog({ onTimeout: r => reasons.push(r) });
    wd.start();
    for (let i = 0; i < 120; i++) {
      vi.advanceTimersByTime(1000);
      wd.notifyActivity();
    }
    expect(reasons).toEqual(['total']);
  });

  it('离线单文件模式下完全不启用；stop() 后任何计时都不会触发', () => {
    const reasons = [];
    const offlineWd = new BootWatchdog({ isOffline: () => true, onTimeout: r => reasons.push(r) });
    offlineWd.start();
    vi.advanceTimersByTime(200000);
    expect(reasons).toEqual([]);

    const wd = new BootWatchdog({ onTimeout: r => reasons.push(r) });
    wd.start();
    vi.advanceTimersByTime(10000);
    wd.stop();
    vi.advanceTimersByTime(200000);
    expect(reasons).toEqual([]);
  });

  it('离线下载主入口为国内加速下载页，备用 Release 直链锁定 latest tag', () => {
    expect(OFFLINE_DOWNLOAD_PAGE_URL).toBe('https://codevoyager-docx.github.io/CHU-World/download.html');
    expect(OFFLINE_DOWNLOAD_URL).toBe('https://github.com/CodeVoyager-docx/CHU-World/releases/download/latest/CHU-World.html');
    for (const u of [OFFLINE_DOWNLOAD_PAGE_URL, OFFLINE_DOWNLOAD_URL]) {
      expect(u).not.toContain('/raw/');
      expect(u).not.toContain('yuqilou1');
      expect(u).not.toContain('ghproxy.io');
      expect(u).not.toContain('ghfast.top');
    }
  });
});

describe('index.html 内嵌 L0 首屏看门狗（不依赖打包 JS）', () => {
  const extractInlineScript = () => {
    const html = require('node:fs').readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const m = html.match(/<script>\s*(\(function \(\) \{[\s\S]*?\}\)\(\);)\s*<\/script>/);
    if (!m) throw new Error('未找到 index.html 内联看门狗脚本');
    return m[1];
  };

  function setupFakeEnv(embedded = false) {
    vi.useFakeTimers();
    const els = new Map();
    const makeEl = id => {
      const listeners = [];
      return {
        id,
        hidden: id === 'loading-error',
        textContent: '',
        attrs: {},
        listeners,
        setAttribute(k, v) { this.attrs[k] = String(v); },
        addEventListener(type, fn, capture) { listeners.push({ type, fn, capture: Boolean(capture) }); },
        removeEventListener(type, fn) {
          const idx = listeners.findIndex(l => l.type === type && l.fn === fn);
          if (idx >= 0) listeners.splice(idx, 1);
        },
        dispatchClick() {
          const e = { prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
          for (const l of [...listeners]) {
            if (l.type === 'click') l.fn(e);
            if (e.stopped) break;
          }
          return e;
        },
      };
    };
    for (const id of ['loading-error', 'loading-error-title', 'loading-error-hint', 'boot-error-text', 'loading-label', 'loading-percent', 'retry-button', 'offline-download-link']) {
      els.set(id, makeEl(id));
    }
    let reloaded = false;
    const windowObj = {
      __CHU_EMBEDDED_LOADER__: embedded ? () => null : undefined,
      location: { reload: () => { reloaded = true; } },
    };
    const documentObj = { getElementById: id => els.get(id) ?? null };
    const fn = new Function('window', 'document', extractInlineScript());
    fn(windowObj, documentObj);
    return {
      els,
      guard: windowObj.__CHU_BOOT_GUARD__,
      isReloaded: () => reloaded,
      cleanup: () => vi.useRealTimers(),
    };
  }

  afterEach(() => vi.useRealTimers());

  it('主 bundle 20s 未执行时自动弹出超时框，点击「重试」刷新页面且拦截其他监听器', () => {
    const env = setupFakeEnv(false);
    vi.advanceTimersByTime(19900);
    expect(env.els.get('loading-error').hidden).toBe(true);
    vi.advanceTimersByTime(200);
    const box = env.els.get('loading-error');
    expect(box.hidden).toBe(false);
    expect(env.els.get('loading-error-title').textContent).toContain('加载超时');
    expect(env.els.get('offline-download-link').attrs.href).toContain('codevoyager-docx.github.io/CHU-World/download.html');

    let bubbleListenerRan = false;
    env.els.get('retry-button').addEventListener('click', () => { bubbleListenerRan = true; });
    env.els.get('retry-button').dispatchClick();
    expect(env.isReloaded()).toBe(true);
    expect(bubbleListenerRan).toBe(false); // stopImmediatePropagation 生效
    env.cleanup();
  });

  it('离线单文件已注入 __CHU_EMBEDDED_LOADER__ 时 100s 也绝不弹网络超时', () => {
    const env = setupFakeEnv(true);
    vi.advanceTimersByTime(100000);
    expect(env.els.get('loading-error').hidden).toBe(true);
    env.cleanup();
  });

  it('已标记 gameReady 后即使到 120s 也不触发超时', () => {
    const env = setupFakeEnv(false);
    env.guard.gameReady = true;
    vi.advanceTimersByTime(130000);
    expect(env.els.get('loading-error').hidden).toBe(true);
    env.cleanup();
  });

  it('main.js 接管调用 disarmHardLimit 后，即使超过 120s（含重试场景）也不会被 L0 静态定时器误杀', () => {
    const env = setupFakeEnv(false);
    let externalTriggered = false;
    env.guard.bootAlive = true;
    env.guard.externalHandler = () => { externalTriggered = true; };
    env.guard.disarmHardLimit();
    vi.advanceTimersByTime(140000);
    expect(externalTriggered).toBe(false);
    expect(env.els.get('loading-error').hidden).toBe(true);
    env.cleanup();
  });
});
