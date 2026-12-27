import { describe, expect, it } from 'vitest';
import {
  AssetLoader,
  ByteProgressMeter,
  DEFAULT_CONCURRENCY,
  fetchWithRetry,
  resolveAssetBases,
  runWithConcurrency,
} from '../../src/world/assetLoader.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function makeMemoryCaches() {
  const stores = new Map();
  return {
    stores,
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const map = stores.get(name);
      return {
        async match(url) {
          const entry = map.get(String(url));
          if (!entry) return undefined;
          return new Response(entry.body.slice(0), { status: 200, headers: entry.headers });
        },
        async put(url, response) {
          const body = await response.arrayBuffer();
          const headers = {};
          response.headers.forEach((v, k) => { headers[k] = v; });
          map.set(String(url), { body, headers });
        },
      };
    },
  };
}

describe('弱网加载器：并发、字节进度、停滞自救与持久缓存', () => {
  it('默认并发数下调为 4，ByteProgressMeter 按字节比例计算且跨重试不回退', () => {
    expect(DEFAULT_CONCURRENCY).toBe(4);
    const meter = new ByteProgressMeter(['a', 'b'], 100);
    meter.setProgress('a', 50, 100); // a 已下 50/100，b 未知体积按均值估算
    expect(meter.ratio()).toBeCloseTo(50 / 200, 5);
    meter.setProgress('a', 20, 100); // 重试重新下前 20 字节，不回退已见最大字节
    expect(meter.ratio()).toBeCloseTo(50 / 200, 5);
    meter.complete('a', 100);
    meter.complete('b', 300);
    expect(meter.ratio()).toBe(1);
  });

  it('fetchWithRetry 流式传输 15s 级无字节停滞时自动掐断当前 attempt 并换干净 URL 重试成功', async () => {
    const urls = [];
    let attempt = 0;
    const mockFetch = async (url, init = {}) => {
      urls.push(url);
      attempt++;
      const signal = init.signal;
      if (attempt === 1) {
        // 模拟返回响应头后 body 永远卡住、只在 abort 时 reject 的假死流
        const body = {
          getReader() {
            return {
              read() {
                return new Promise((resolve, reject) => {
                  const onAbort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
                  if (signal?.aborted) return onAbort();
                  signal?.addEventListener('abort', onAbort, { once: true });
                });
              },
              async cancel() {},
            };
          },
        };
        return { ok: true, status: 200, headers: new Headers({ 'content-length': '8' }), body };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-length': '8' }),
        arrayBuffer: async () => new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer,
      };
    };

    const byteEvents = [];
    const res = await fetchWithRetry('https://cdn.test/assets/occl.bin.gz', 'occl.bin.gz', {
      fetchImpl: mockFetch,
      timeoutMs: 5000,
      stallTimeoutMs: 120,
      maxRetries: 2,
      baseDelayMs: 10,
      onBytes: (loaded, total) => byteEvents.push([loaded, total]),
    });
    expect(new Uint8Array(res.buffer)).toEqual(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
    expect(attempt).toBe(2);
    expect(urls).toEqual(['https://cdn.test/assets/occl.bin.gz', 'https://cdn.test/assets/occl.bin.gz']);
    expect(byteEvents.some(([l, t]) => l === 8 && t === 8)).toBe(true);
  });

  it('fetchWithRetry 外部 AbortSignal 取消时立即抛出 AbortError 且不进入重试或退避等待', async () => {
    let calls = 0;
    const external = new AbortController();
    const mockFetch = async (_url, init = {}) => {
      calls++;
      return new Promise((_resolve, reject) => {
        const onAbort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        if (init.signal?.aborted) return onAbort();
        init.signal?.addEventListener('abort', onAbort, { once: true });
      });
    };

    const p = fetchWithRetry('https://cdn.test/a.bin', 'a.bin', {
      fetchImpl: mockFetch,
      timeoutMs: 5000,
      stallTimeoutMs: 5000,
      maxRetries: 3,
      baseDelayMs: 5000,
      signal: external.signal,
    });
    setTimeout(() => external.abort(), 30);
    const t0 = Date.now();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(calls).toBe(1);
  });

  it('AssetLoader 并发同文件请求去重为一次网络拉取，Cache Storage 命中跨实例 0 网络请求', async () => {
    const cachesImpl = makeMemoryCaches();
    let netCalls = 0;
    const fakeFetch = async () => {
      netCalls++;
      await sleep(20);
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-length': '4' }),
        arrayBuffer: async () => new Uint8Array([9, 8, 7, 6]).buffer,
      };
    };

    const loader1 = new AssetLoader('https://game.test/assets', null, {
      cachesImpl,
      fetchImpl: fakeFetch,
    });
    loader1.manifest = { version: '2.0.0', generatedAt: '2026-12-27T00:00:00Z', binary: { meta: 'meta.json.gz' } };

    const [r1, r2] = await Promise.all([
      loader1._fetchAsset('geo0.bin.gz', 'geo0.bin.gz'),
      loader1._fetchAsset('geo0.bin.gz', 'geo0.bin.gz'),
    ]);
    expect(netCalls).toBe(1);
    expect(new Uint8Array(r1.buffer)).toEqual(new Uint8Array([9, 8, 7, 6]));
    expect(new Uint8Array(r2.buffer)).toEqual(new Uint8Array([9, 8, 7, 6]));
    expect(cachesImpl.stores.size).toBe(1);

    // 模拟页面刷新后的全新 loader（空内存缓存），通过共享 Cache Storage 命中
    const loader2 = new AssetLoader('https://game.test/assets', null, {
      cachesImpl,
      fetchImpl: fakeFetch,
    });
    loader2.manifest = loader1.manifest;
    const r3 = await loader2._fetchAsset('geo0.bin.gz', 'geo0.bin.gz');
    expect(netCalls).toBe(1);
    expect(new Uint8Array(r3.buffer)).toEqual(new Uint8Array([9, 8, 7, 6]));
  });

  it('resolveAssetBases 在公网 HTTPS 启用多 CDN + 同源兜底，在 localhost 与 file:// 自动禁用远端 CDN', () => {
    const cdnCfg = {
      repo: 'CodeVoyager-docx/CHU-World',
      commit: 'deadbeef',
      cdns: ['https://gcore.jsdelivr.net/gh', 'https://fastly.jsdelivr.net/gh'],
    };
    const prodBases = resolveAssetBases('https://codevoyager-docx.github.io/CHU-World/assets', cdnCfg, {
      protocol: 'https:',
      hostname: 'codevoyager-docx.github.io',
    });
    expect(prodBases).toEqual([
      'https://gcore.jsdelivr.net/gh/CodeVoyager-docx/CHU-World@deadbeef',
      'https://fastly.jsdelivr.net/gh/CodeVoyager-docx/CHU-World@deadbeef',
      'https://codevoyager-docx.github.io/CHU-World/assets',
    ]);
    const localBases = resolveAssetBases('http://127.0.0.1:4173/assets', cdnCfg, {
      protocol: 'http:',
      hostname: '127.0.0.1',
    });
    expect(localBases).toEqual(['http://127.0.0.1:4173/assets']);
    const fileBases = resolveAssetBases('./assets', cdnCfg, { protocol: 'file:', hostname: '' });
    expect(fileBases).toEqual(['./assets']);
  });

  it('fetchWithRetry 低速滴流熔断后立刻切换下一个 CDN 源站并成功恢复', async () => {
    const seen = [];
    const mockFetch = async (url, init = {}) => {
      seen.push(url);
      if (url.includes('slow.cdn')) {
        // 模拟每 35ms 只发 4 字节（~114 B/s）的跨境龟速滴流
        const signal = init.signal;
        const body = {
          getReader() {
            return {
              read() {
                return new Promise((resolve, reject) => {
                  if (signal?.aborted) {
                    reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
                    return;
                  }
                  const timer = setTimeout(() => {
                    signal?.removeEventListener('abort', onAbort);
                    resolve({ done: false, value: new Uint8Array([1, 2, 3, 4]) });
                  }, 35);
                  const onAbort = () => {
                    clearTimeout(timer);
                    reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
                  };
                  signal?.addEventListener('abort', onAbort, { once: true });
                });
              },
              async cancel() {},
            };
          },
        };
        return { ok: true, status: 200, headers: new Headers({ 'content-length': '5000000' }), body };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-length': '4' }),
        arrayBuffer: async () => new Uint8Array([42, 43, 44, 45]).buffer,
      };
    };

    const res = await fetchWithRetry(
      ['https://slow.cdn/assets/occl.bin.gz', 'https://fast.cdn/assets/occl.bin.gz'],
      'occl.bin.gz',
      {
        fetchImpl: mockFetch,
        timeoutMs: 2000,
        stallTimeoutMs: 2000,
        lowSpeedWindowMs: 140,
        minBytesPerSec: 10 * 1024,
        maxRetries: 2,
        baseDelayMs: 5,
      },
    );
    expect(new Uint8Array(res.buffer)).toEqual(new Uint8Array([42, 43, 44, 45]));
    expect(seen).toEqual([
      'https://slow.cdn/assets/occl.bin.gz',
      'https://fast.cdn/assets/occl.bin.gz',
    ]);
  });

  it('AssetLoader 启动竞速自动选用最快 CDN，且 Cache Storage 剥离 content-encoding 并容忍缓存卡死', async () => {
    const cachesImpl = makeMemoryCaches();
    const manifestJson = JSON.stringify({ version: 1, counts: { geoChunks: 48 }, geo: [], binary: { meta: 'meta.json.gz' } });
    const racedUrls = [];
    const mockFetch = async (url, init = {}) => {
      racedUrls.push(url);
      if (url.includes('cdn1.test')) {
        await new Promise((resolve, reject) => {
          const t = setTimeout(resolve, 300);
          init.signal?.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
        });
      }
      if (url.endsWith('manifest.json')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          arrayBuffer: async () => new TextEncoder().encode(manifestJson).buffer,
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json', 'content-encoding': 'gzip' }),
        arrayBuffer: async () => new TextEncoder().encode('{"ok":1}').buffer,
      };
    };

    const loader = new AssetLoader('https://origin.test/assets', null, {
      baseUrls: ['https://cdn1.test/repo@sha', 'https://cdn2.test/repo@sha', 'https://origin.test/assets'],
      cachesImpl,
      fetchImpl: mockFetch,
    });
    const winner = await loader._raceManifest('manifest.json');
    expect(winner.base).toBe('https://cdn2.test/repo@sha');
    expect(loader.activeSourceLabel).toBe('cdn2.test');
    loader.manifest = winner.manifest;

    await loader._fetchAsset('crowns-meta.json', 'crowns-meta.json');
    const store = [...cachesImpl.stores.values()][0];
    const cachedEntry = store.get('https://origin.test/assets/crowns-meta.json');
    expect(cachedEntry).toBeDefined();
    expect(cachedEntry.headers['content-encoding']).toBeUndefined();

    // 验证 CacheStorage 永久卡死时通过超时兜底回退网络，不阻塞启动
    const hangingCaches = {
      open: () => new Promise(() => {}),
    };
    const loaderHungCache = new AssetLoader('https://origin.test/assets', null, {
      cachesImpl: hangingCaches,
      cacheOpTimeoutMs: 40,
      fetchImpl: mockFetch,
    });
    loaderHungCache.manifest = winner.manifest;
    const t0 = Date.now();
    const res = await loaderHungCache._fetchAsset('crowns-meta.json', 'crowns-meta.json');
    expect(Date.now() - t0).toBeLessThan(500);
    expect(new TextDecoder().decode(res.buffer)).toBe('{"ok":1}');
  });

  it('runWithConcurrency 单个任务致命失败时立刻取消其余同组在途任务（快速失败）', async () => {
    let siblingAborted = false;
    const tasks = [
      async () => {
        await sleep(20);
        throw new Error('boom');
      },
      async sig => new Promise((_resolve, reject) => {
        sig?.addEventListener('abort', () => {
          siblingAborted = true;
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        }, { once: true });
      }),
    ];
    const t0 = Date.now();
    await expect(runWithConcurrency(tasks, 2)).rejects.toThrow('boom');
    expect(siblingAborted).toBe(true);
    expect(Date.now() - t0).toBeLessThan(500);
  });
});
