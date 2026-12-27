import { describe, expect, it } from 'vitest';
import {
  AssetLoader,
  ByteProgressMeter,
  DEFAULT_CONCURRENCY,
  fetchWithRetry,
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
});
