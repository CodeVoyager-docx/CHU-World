/**
 * 静态资产加载器：manifest、gzip meta/occl、48 个几何块、贴图与 GLSL 着色器。
 * - 默认 4 路有界并发池（跨洋弱网 HTTP/2 下减少多流争抢与拥塞）
 * - 响应头 25s 超时 + 流式传输 15s 无新字节停滞超时 + 最多 3 次指数退避重试（1s / 2s / 4s）
 * - 重试保持干净 URL（不拼 ?retry=N，避免击穿 CDN/浏览器缓存），支持外部 AbortSignal 立即取消
 * - 内存缓存 + in-flight Promise 去重 + Cache Storage 持久缓存（按 manifest 版本隔离，跨刷新断点复用）
 * - 按字节流式回报下载进度；兼容离线单文件 CHU-World.html 内嵌资源加载（file:// 零 CORS）
 */
import * as THREE from 'three';

export const DEFAULT_CONCURRENCY = 4;
export const DEFAULT_TIMEOUT_MS = 25000;
export const DEFAULT_STALL_TIMEOUT_MS = 15000;
export const DEFAULT_MAX_RETRIES = 3;
export const DEFAULT_BASE_DELAY_MS = 1000;
export const CACHE_STORAGE_PREFIX = 'chu-assets';

function createAbortError() {
  if (typeof DOMException === 'function') return new DOMException('资产加载已取消', 'AbortError');
  const err = new Error('资产加载已取消');
  err.name = 'AbortError';
  return err;
}

function isAbortError(err) {
  return Boolean(err && (err.name === 'AbortError' || err.aborted));
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function abortableSleep(ms, signal) {
  if (!signal || ms <= 0) return sleep(ms);
  if (signal.aborted) return Promise.reject(createAbortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function yieldToBrowser() {
  if (typeof requestAnimationFrame === 'function') {
    return new Promise(resolve => requestAnimationFrame(() => resolve()));
  }
  return sleep(0);
}

function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/** 按字节加权的进度统计：未知体积任务用已知任务均值估算，单任务跨重试保持已见最大字节不回退。 */
export class ByteProgressMeter {
  constructor(keys = [], defaultSize = 400 * 1024) {
    this.defaultSize = defaultSize;
    this.items = new Map();
    for (const k of keys) this.ensure(k);
  }

  ensure(key) {
    if (!this.items.has(key)) this.items.set(key, { loaded: 0, total: 0 });
    return this.items.get(key);
  }

  setProgress(key, loaded, total = 0) {
    const entry = this.ensure(key);
    const t = Number(total);
    if (t > 0 && t > entry.total) entry.total = t;
    const l = Number(loaded);
    if (l > 0 && l > entry.loaded) entry.loaded = l;
  }

  complete(key, sizeBytes = 0) {
    const entry = this.ensure(key);
    if (sizeBytes > entry.total) entry.total = sizeBytes;
    if (entry.total <= 0) entry.total = this.defaultSize;
    entry.loaded = entry.total;
  }

  ratio() {
    if (!this.items.size) return 0;
    let knownTotal = 0;
    let knownLoaded = 0;
    let knownCount = 0;
    let unknownCount = 0;
    for (const e of this.items.values()) {
      if (e.total > 0) {
        knownTotal += e.total;
        knownLoaded += Math.min(e.loaded, e.total);
        knownCount++;
      } else {
        unknownCount++;
      }
    }
    const avg = knownCount > 0 ? knownTotal / knownCount : this.defaultSize;
    const denom = knownTotal + unknownCount * avg;
    if (denom <= 0) return 0;
    return Math.max(0, Math.min(1, (knownLoaded + 0) / denom));
  }
}

function mimeForFile(file) {
  const lower = String(file || '').toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  return 'application/octet-stream';
}

function getEmbeddedAsset(relPath, mode = 'buffer') {
  if (typeof window === 'undefined' || typeof window.__CHU_EMBEDDED_LOADER__ !== 'function') {
    return null;
  }
  return window.__CHU_EMBEDDED_LOADER__(relPath, mode);
}

/** 读取响应体为 ArrayBuffer：流式分块回报累计字节与停滞心跳，供字节进度与卡死检测使用。 */
async function readResponseArrayBuffer(response, callbacks = {}) {
  const headerTotal = Number(response.headers?.get?.('content-length')) || 0;
  if (headerTotal > 0) callbacks.onBytes?.(0, headerTotal);
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    try {
      const chunks = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength) {
          chunks.push(value);
          received += value.byteLength;
          callbacks.onActivity?.();
          callbacks.onBytes?.(received, headerTotal);
        }
      }
      callbacks.onActivity?.();
      const out = new Uint8Array(received);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.byteLength;
      }
      return out.buffer;
    } catch (err) {
      try { await reader.cancel(); } catch { /* ignore */ }
      throw err;
    }
  }
  const buffer = await response.arrayBuffer();
  callbacks.onActivity?.();
  callbacks.onBytes?.(buffer.byteLength, buffer.byteLength || headerTotal);
  return buffer;
}

/**
 * 有界并发执行器：同时最多运行 limit 个异步任务，按输入顺序返回结果。
 */
export async function runWithConcurrency(taskFactories, limit = DEFAULT_CONCURRENCY, signal = null) {
  const total = taskFactories.length;
  if (total === 0) return [];
  const cap = Math.max(1, Math.min(total, Number(limit) || DEFAULT_CONCURRENCY));
  const results = new Array(total);
  let nextIndex = 0;
  let firstError = null;

  const worker = async () => {
    while (true) {
      if (firstError || signal?.aborted) return;
      const idx = nextIndex++;
      if (idx >= total) return;
      try {
        results[idx] = await taskFactories[idx]();
      } catch (err) {
        if (!firstError) firstError = err;
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: cap }, () => worker()));
  if (signal?.aborted && isAbortError(firstError)) throw createAbortError();
  if (firstError) throw firstError;
  return results;
}

/**
 * 带首字节超时、无字节停滞超时与指数退避重试的二进制拉取。
 * - 始终使用干净 URL（不拼 ?retry=N），保留 CDN 边缘缓存与浏览器 HTTP 缓存命中。
 * - 响应头 timeoutMs（默认 25s）内未到达判首字节超时；响应头到达后 stallTimeoutMs（默认 15s）无新字节判停滞。
 * - 外部 options.signal 触发 abort 时立即取消在途请求和退避等待，直接抛 AbortError 不再重试。
 */
export async function fetchWithRetry(url, label, options = {}) {
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const stallTimeoutMs = Number.isFinite(options.stallTimeoutMs) ? options.stallTimeoutMs : DEFAULT_STALL_TIMEOUT_MS;
  const maxRetries = Number.isFinite(options.maxRetries) ? Math.max(0, options.maxRetries) : DEFAULT_MAX_RETRIES;
  const baseDelayMs = Number.isFinite(options.baseDelayMs) ? Math.max(0, options.baseDelayMs) : DEFAULT_BASE_DELAY_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const externalSignal = options.signal ?? null;

  if (externalSignal?.aborted) throw createAbortError();

  let currentController = null;
  const onExternalAbort = () => currentController?.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  let lastReason = '未知网络错误';
  try {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (externalSignal?.aborted) throw createAbortError();
      const reqUrl = url;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      currentController = controller;
      const attemptStart = Date.now();
      let lastByteAt = attemptStart;
      let headersReceived = false;
      let abortKind = '';
      let timer = null;

      if (controller) {
        const tickMs = Math.max(50, Math.min(250, Math.floor(Math.min(timeoutMs, stallTimeoutMs) / 4) || 250));
        timer = setInterval(() => {
          const now = Date.now();
          if (!headersReceived && timeoutMs > 0 && now - attemptStart > timeoutMs) {
            abortKind = 'header-timeout';
            controller.abort();
          } else if (headersReceived && stallTimeoutMs > 0 && now - lastByteAt > stallTimeoutMs) {
            abortKind = 'stall-timeout';
            controller.abort();
          }
        }, tickMs);
      }

      const notifyActivity = () => {
        lastByteAt = Date.now();
        options.onActivity?.();
      };

      try {
        const response = await fetchImpl(reqUrl, controller ? { signal: controller.signal } : undefined);
        if (controller?.signal.aborted) throw createAbortError();
        if (!response.ok) {
          lastReason = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`;
          throw new Error(lastReason);
        }
        headersReceived = true;
        lastByteAt = Date.now();
        const encoding = (response.headers?.get?.('content-encoding') || '').toLowerCase();
        const buffer = await readResponseArrayBuffer(response, {
          onActivity: notifyActivity,
          onBytes: (loaded, total) => options.onBytes?.(loaded, total),
        });
        if (timer) clearInterval(timer);
        if (externalSignal?.aborted) throw createAbortError();
        return { buffer, encoding };
      } catch (err) {
        if (timer) clearInterval(timer);
        if (externalSignal?.aborted) throw createAbortError();
        if (abortKind === 'stall-timeout') {
          lastReason = `传输停滞（${Math.round(stallTimeoutMs / 1000)}秒无数据）`;
        } else if (abortKind === 'header-timeout' || isAbortError(err)) {
          lastReason = `响应超时（>${Math.round(timeoutMs / 1000)}秒无响应）`;
        } else if (err?.message && err.message.startsWith('HTTP ')) {
          lastReason = err.message;
        } else {
          lastReason = `网络连接失败（${err?.message || '网络中断'}）`;
        }
        if (attempt < maxRetries) {
          const delay = baseDelayMs * (2 ** attempt);
          if (delay > 0) await abortableSleep(delay, externalSignal);
          continue;
        }
      } finally {
        if (timer) clearInterval(timer);
        if (currentController === controller) currentController = null;
      }
    }
  } finally {
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }

  const finalErr = new Error(
    `加载资产「${label}」失败（${lastReason}，已重试 ${maxRetries} 次）。`
    + `请点击“重试加载”（将跳过已下载部分），或下载离线单文件 CHU-World.html 本地直开。`,
  );
  finalErr.assetLabel = label;
  finalErr.reason = lastReason;
  throw finalErr;
}

export async function gunzipBytes(bytes, contentEncoding = '') {
  if (bytes && typeof bytes === 'object' && 'buffer' in bytes && 'encoding' in bytes && !(bytes instanceof Uint8Array)) {
    contentEncoding = bytes.encoding || '';
    bytes = bytes.buffer;
  }
  const arr = bytes instanceof Uint8Array
    ? bytes
    : bytes instanceof ArrayBuffer
      ? new Uint8Array(bytes)
      : bytes instanceof Blob
        ? new Uint8Array(await bytes.arrayBuffer())
        : new Uint8Array(bytes);
  // 若静态服务器（如 vite preview / nginx）对 .gz 自动附加了 Content-Encoding: gzip，
  // 浏览器 fetch 已经透明解压；再检查 gzip 魔数 0x1f 0x8b 双重兜底，避免二次解压报错。
  const alreadyDecoded = String(contentEncoding).toLowerCase().includes('gzip');
  const hasGzipMagic = arr.length >= 2 && arr[0] === 0x1f && arr[1] === 0x8b;
  if (alreadyDecoded || !hasGzipMagic) return arr;
  if (typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([arr]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  throw new Error('当前浏览器不支持 DecompressionStream，请升级 Chrome / Edge / Safari。');
}

function configureTexture(texture, { sky = false, crowns = false } = {}) {
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = sky ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (sky) {
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.anisotropy = 1;
  } else {
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = crowns ? 1 : 4;
  }
  if (crowns) {
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.premultiplyAlpha = true;
  }
  texture.needsUpdate = true;
  return texture;
}

function loadImageTextureFromSrc(src, label) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => reject(new Error(`贴图「${label}」解码失败`));
    img.src = src;
  });
}

export class AssetLoader {
  constructor(baseUrl = null, onProgress = null, options = {}) {
    const resolved = baseUrl ?? (typeof document !== 'undefined' ? new URL('./assets/', document.baseURI).href : './assets/');
    this.baseUrl = resolved.replace(/\/$/, '');
    this.onProgress = typeof onProgress === 'function' ? onProgress : () => {};
    this.concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.stallTimeoutMs = options.stallTimeoutMs ?? DEFAULT_STALL_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
    // 绑定 this 到 globalThis，避免浏览器原生 fetch 作为实例方法调用时报 Illegal invocation
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.signal = options.signal ?? null;
    this.cacheStorageEnabled = options.cacheStorageEnabled !== false;
    this.cachesImpl = options.cachesImpl ?? (typeof globalThis !== 'undefined' ? globalThis.caches : undefined);
    this.onActivity = typeof options.onActivity === 'function' ? options.onActivity : null;
    this.manifest = null;
    this.core = null;
    this._bufferCache = new Map();
    this._textureCache = new Map();
    this._inflight = new Map();
    this._byteListeners = new Set();
    this._cacheInstance = null;
    this._cacheKey = null;
  }

  url(file) {
    return `${this.baseUrl}/${file}`;
  }

  addByteListener(fn) {
    if (typeof fn !== 'function') return () => {};
    this._byteListeners.add(fn);
    return () => this._byteListeners.delete(fn);
  }

  _emitAssetBytes(relPath, loaded, total) {
    for (const fn of this._byteListeners) {
      try { fn(relPath, loaded, total); } catch { /* ignore listener errors */ }
    }
  }

  async _getPersistentCache() {
    if (!this.cacheStorageEnabled || !this.cachesImpl || typeof this.cachesImpl.open !== 'function') return null;
    if (!this.manifest || (typeof location !== 'undefined' && location.protocol === 'file:')) return null;
    const rawKey = `${this.manifest.version ?? '0'}:${this.manifest.generatedAt ?? ''}:${JSON.stringify(this.manifest.binary ?? {})}`;
    const cacheName = `${CACHE_STORAGE_PREFIX}-${hashString(rawKey)}`;
    if (this._cacheInstance && this._cacheKey === cacheName) return this._cacheInstance;
    try {
      this._cacheInstance = await this.cachesImpl.open(cacheName);
      this._cacheKey = cacheName;
      return this._cacheInstance;
    } catch {
      return null;
    }
  }

  async _fetchAsset(relPath, label = relPath) {
    if (this._bufferCache.has(relPath)) {
      const cachedPayload = this._bufferCache.get(relPath);
      const size = cachedPayload?.buffer?.byteLength || 0;
      this._emitAssetBytes(relPath, size, size);
      return cachedPayload;
    }
    const embedded = getEmbeddedAsset(relPath, 'buffer');
    if (embedded) {
      const payload = { buffer: embedded, encoding: '' };
      this._bufferCache.set(relPath, payload);
      this._emitAssetBytes(relPath, embedded.byteLength || 0, embedded.byteLength || 0);
      return payload;
    }
    if (this._inflight.has(relPath)) {
      const shared = await this._inflight.get(relPath);
      const size = shared?.buffer?.byteLength || 0;
      this._emitAssetBytes(relPath, size, size);
      return shared;
    }

    const signal = this.signal;
    const promise = this._fetchAssetNetwork(relPath, label, signal);
    this._inflight.set(relPath, promise);
    try {
      return await promise;
    } finally {
      if (this._inflight.get(relPath) === promise) this._inflight.delete(relPath);
    }
  }

  async _fetchAssetNetwork(relPath, label, signal) {
    const reqUrl = this.url(relPath);
    const persistentCache = await this._getPersistentCache();
    if (persistentCache) {
      try {
        const hit = await persistentCache.match(reqUrl);
        if (hit && hit.ok) {
          const buffer = await hit.arrayBuffer();
          const payload = { buffer, encoding: (hit.headers.get('content-encoding') || '').toLowerCase() };
          this._bufferCache.set(relPath, payload);
          this._emitAssetBytes(relPath, buffer.byteLength, buffer.byteLength);
          this.onActivity?.();
          return payload;
        }
      } catch {
        // 缓存读取异常时回退网络拉取，不阻断游戏启动
      }
    }

    const payload = await fetchWithRetry(reqUrl, label, {
      timeoutMs: this.timeoutMs,
      stallTimeoutMs: this.stallTimeoutMs,
      maxRetries: this.maxRetries,
      baseDelayMs: this.baseDelayMs,
      fetchImpl: this.fetchImpl,
      signal,
      onActivity: () => this.onActivity?.(),
      onBytes: (loaded, total) => this._emitAssetBytes(relPath, loaded, total),
    });

    this._bufferCache.set(relPath, payload);
    const finalSize = payload.buffer?.byteLength || 0;
    this._emitAssetBytes(relPath, finalSize, finalSize);
    this.onActivity?.();

    if (persistentCache && finalSize > 0) {
      try {
        const headers = { 'content-type': mimeForFile(relPath) };
        if (payload.encoding) headers['content-encoding'] = payload.encoding;
        await persistentCache.put(reqUrl, new Response(payload.buffer, { status: 200, headers }));
      } catch {
        // 配额不足或隐私模式下写入失败时静默忽略
      }
    }
    return payload;
  }

  async _loadTexture(relPath, opts = {}) {
    if (this._textureCache.has(relPath)) {
      return this._textureCache.get(relPath);
    }
    const embeddedDataUrl = getEmbeddedAsset(relPath, 'dataUrl');
    if (embeddedDataUrl) {
      const tex = configureTexture(await loadImageTextureFromSrc(embeddedDataUrl, relPath), opts);
      this._textureCache.set(relPath, tex);
      return tex;
    }
    const { buffer } = await this._fetchAsset(relPath, relPath);
    const blob = new Blob([buffer], { type: mimeForFile(relPath) });
    const objectUrl = URL.createObjectURL(blob);
    try {
      const tex = configureTexture(await loadImageTextureFromSrc(objectUrl, relPath), opts);
      this._textureCache.set(relPath, tex);
      return tex;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async loadCore() {
    if (this.core) {
      this.onProgress(0.18, '校园基础数据准备完成');
      return this.core;
    }
    this.onProgress(0.025, '读取 CHU-World 资产清单');
    // manifest 走 no-cache 条件请求（浏览器带 ETag 协商，未变则 304 极快），避免拿到旧清单配旧缓存
    const manifestRel = 'manifest.json';
    let manifestPayload;
    if (getEmbeddedAsset(manifestRel, 'buffer') || this._bufferCache.has(manifestRel)) {
      manifestPayload = await this._fetchAsset(manifestRel, manifestRel);
    } else {
      const fetchFn = this.fetchImpl;
      manifestPayload = await fetchWithRetry(this.url(manifestRel), manifestRel, {
        timeoutMs: this.timeoutMs,
        stallTimeoutMs: this.stallTimeoutMs,
        maxRetries: this.maxRetries,
        baseDelayMs: this.baseDelayMs,
        fetchImpl: (u, init = {}) => fetchFn(u, { ...init, cache: 'no-cache' }),
        signal: this.signal,
        onActivity: () => this.onActivity?.(),
      });
      this._bufferCache.set(manifestRel, manifestPayload);
    }
    if (this.signal?.aborted) throw createAbortError();
    const manifest = JSON.parse(new TextDecoder().decode(manifestPayload.buffer));
    this.manifest = manifest;
    if (manifest.counts?.geoChunks !== 48) throw new Error('资产清单中的 geo 块数量不是 48');
    if (manifest.assets && !manifest.assets.every(Boolean)) throw new Error('资产清单不完整');

    this.onProgress(0.06, '加载校园索引、贴图与着色器');
    const textureNames = Object.keys(manifest.textures ?? {});
    const skyNames = Object.keys(manifest.skies ?? {});
    const shaderNames = Object.keys(manifest.shaders ?? {});

    const textures = {};
    const skies = {};
    const shaders = {};
    let metaGzip = null;
    let occlGzip = null;
    let crownsMetaResponse = null;
    let crownsTexture = null;

    // [执行函数, 对应的主要资产 relPath（用于字节进度归属）]
    const taskDefs = [
      [async () => { metaGzip = await this._fetchAsset(manifest.binary.meta, manifest.binary.meta); }, manifest.binary.meta],
      [async () => { occlGzip = await this._fetchAsset(manifest.binary.occl, manifest.binary.occl); }, manifest.binary.occl],
      [async () => { crownsMetaResponse = (await this._fetchAsset(manifest.crownsMeta, manifest.crownsMeta)).buffer; }, manifest.crownsMeta],
      ...textureNames.map(name => [async () => {
        textures[name] = await this._loadTexture(manifest.textures[name]);
      }, manifest.textures[name]]),
      ...skyNames.map(name => [async () => {
        skies[name] = await this._loadTexture(manifest.skies[name], { sky: true });
      }, manifest.skies[name]]),
      [async () => {
        crownsTexture = await this._loadTexture(manifest.crowns, { crowns: true });
      }, manifest.crowns],
      ...shaderNames.map(name => [async () => {
        const { buffer } = await this._fetchAsset(manifest.shaders[name], manifest.shaders[name]);
        shaders[name] = new TextDecoder().decode(buffer).trim();
      }, manifest.shaders[name]]),
    ];

    const meter = new ByteProgressMeter(taskDefs.map((_, i) => `core-${i}`), 400 * 1024);
    const relToIndex = new Map();
    taskDefs.forEach(([, rel], i) => { if (rel && !relToIndex.has(rel)) relToIndex.set(rel, i); });

    let lastEmitAt = 0;
    const emitByteProgress = force => {
      const now = Date.now();
      if (!force && now - lastEmitAt < 60) return;
      lastEmitAt = now;
      this.onProgress(0.06 + meter.ratio() * 0.09, '加载校园索引、贴图与着色器');
    };
    const removeByteListener = this.addByteListener((rel, loaded, total) => {
      const idx = relToIndex.get(rel);
      if (idx === undefined) return;
      meter.setProgress(`core-${idx}`, loaded, total);
      emitByteProgress(false);
    });

    const wrappedTasks = taskDefs.map(([fn], i) => async () => {
      await fn();
      meter.complete(`core-${i}`);
      emitByteProgress(true);
    });

    try {
      await runWithConcurrency(wrappedTasks, this.concurrency, this.signal);
    } finally {
      removeByteListener();
    }
    if (this.signal?.aborted) throw createAbortError();

    this.onProgress(0.16, '解压校园元数据与烘焙遮挡图');
    await yieldToBrowser();
    const [metaBytes, occlBytes] = await Promise.all([gunzipBytes(metaGzip), gunzipBytes(occlGzip)]);
    const meta = JSON.parse(new TextDecoder().decode(metaBytes));
    const crownsMetaData = JSON.parse(new TextDecoder().decode(crownsMetaResponse));

    this.core = {
      manifest,
      meta,
      occlBytes: occlBytes instanceof Uint8Array ? occlBytes : new Uint8Array(occlBytes),
      textures,
      skies,
      crownsTexture,
      crownsMeta: crownsMetaData,
      shaders,
    };
    this.onProgress(0.18, '校园基础数据准备完成');
    return this.core;
  }

  async loadGeoChunk(entry) {
    if (!this.manifest) throw new Error('请先调用 loadCore()');
    const payload = await this._fetchAsset(entry.file, entry.file);
    return gunzipBytes(payload);
  }
}

/** 解码 zigzag 增量 + 平面颜色 + 索引，输出与原始模型完全一致的顶点流。 */
export function decodeChunk(buffer, items, first, end, add) {
  let ptr = 0;
  const readDelta = (index, stride) => {
    const t = buffer[index] | (buffer[index + stride] << 8) | (buffer[index + 2 * stride] << 16) | (buffer[index + 3 * stride] << 24);
    return (t >>> 1) ^ -(t & 1);
  };
  for (let j = first; j <= end; j++) {
    const spec = items[j];
    const n = spec.n;
    const ni = spec.cuts[spec.cuts.length - 1];
    const stride = n * 3;
    const xyz = new Float32Array(stride);
    const col = new Uint8Array(n * 4);
    const ind = n < 65535 ? new Uint16Array(ni) : new Uint32Array(ni);
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < stride; i += 3) {
      x += readDelta(ptr + i, stride);
      y += readDelta(ptr + i + 1, stride);
      z += readDelta(ptr + i + 2, stride);
      xyz[i] = x / 4096;
      xyz[i + 1] = y / 4096;
      xyz[i + 2] = z / 4096;
    }
    ptr += stride * 4;
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < n; i++) col[4 * i + k] = buffer[ptr++];
    }
    let idx = 0;
    for (let i = 0; i < ni; i++) {
      idx += readDelta(ptr + i, ni);
      ind[i] = idx;
    }
    ptr += 4 * ni;
    add(spec, xyz, col, ind);
  }
  if (ptr !== buffer.length) throw new Error('模型数据长度与索引不一致');
}
