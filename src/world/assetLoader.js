/**
 * 静态资产加载器：manifest、gzip meta/occl、48 个几何块、贴图与 GLSL 着色器。
 * - 支持多 CDN 源站自动竞速（jsDelivr 国内可直连边缘节点 + GitHub Pages 同源兜底）
 * - 单文件失败 / 超时 / 低速滴流时立即切源重试，绕开 Chromium 同域单连接队头阻塞或假死
 * - 默认 4 路有界并发池，首个致命失败立即取消同组在途任务
 * - 响应头 12s 超时 + 流式 9s 无新字节停滞 + 10s 低速滴流熔断（<10 KB/s）+ 单次 35s 总上限
 * - 内存缓存 + in-flight Promise 去重 + Cache Storage 持久缓存（规范化键跨 CDN 复用、剥离 content-encoding、1.5s 操作超时兜底）
 * - 基于 manifest.sizes 精确按字节加权汇报进度与实时速率；离线单文件（file://）零网络请求
 */
import * as THREE from 'three';
import { alignCampusLayout } from './architecture/layout.js';

export const DEFAULT_CONCURRENCY = 4;
export const DEFAULT_TIMEOUT_MS = 12000;
export const DEFAULT_STALL_TIMEOUT_MS = 9000;
export const DEFAULT_ATTEMPT_TIMEOUT_MS = 35000;
export const DEFAULT_MIN_BYTES_PER_SEC = 10 * 1024;
export const DEFAULT_LOW_SPEED_WINDOW_MS = 10000;
export const DEFAULT_MAX_RETRIES = 3;
export const DEFAULT_BASE_DELAY_MS = 1000;
export const CACHE_STORAGE_PREFIX = 'chu-assets';
export const CACHE_OP_TIMEOUT_MS = 1500;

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

function withTimeout(promise, ms, label = 'timeout') {
  if (!Number.isFinite(ms) || ms <= 0) return promise;
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(label));
    }, ms);
    Promise.resolve(promise).then(
      val => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(val);
      },
      err => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      },
    );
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

function isLocalLocation(loc) {
  if (!loc) return false;
  if (loc.protocol === 'file:') return true;
  const host = String(loc.hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local');
}

export function formatSourceHost(url) {
  try {
    const u = new URL(String(url));
    if (u.hostname.endsWith('.github.io')) return 'GitHub Pages';
    return u.hostname;
  } catch {
    return '同源节点';
  }
}

/**
 * 解析在线资产候选源站列表：优先使用多 CDN（jsDelivr 精确 commit SHA），最后兜底同源 primaryBaseUrl。
 * 本地 dev/preview 与 file:// 离线模式默认不启用远端 CDN（除非显式传入 cdnConfig）。
 */
export function resolveAssetBases(primaryBaseUrl, cdnConfig = null, loc = null, { allowOnLocal = false } = {}) {
  const primary = String(primaryBaseUrl || './assets').replace(/\/$/, '');
  const out = [];
  const pushUnique = u => {
    const clean = String(u || '').replace(/\/$/, '');
    if (clean && !out.includes(clean)) out.push(clean);
  };

  const canUseCdn = cdnConfig
    && typeof cdnConfig === 'object'
    && cdnConfig.repo
    && cdnConfig.commit
    && Array.isArray(cdnConfig.cdns)
    && cdnConfig.cdns.length > 0
    && (allowOnLocal || !isLocalLocation(loc));

  if (canUseCdn) {
    for (const host of cdnConfig.cdns) {
      const cleanHost = String(host || '').replace(/\/$/, '');
      if (cleanHost) pushUnique(`${cleanHost}/${cdnConfig.repo}@${cdnConfig.commit}`);
    }
  }
  pushUnique(primary);
  return out;
}

/** 按字节加权的进度统计：支持已知体积表精确初始化，未知体积用已知均值估算，单任务跨重试不回退。 */
export class ByteProgressMeter {
  constructor(keys = [], defaultSize = 400 * 1024, knownSizes = null) {
    this.defaultSize = defaultSize;
    this.items = new Map();
    for (const k of keys) {
      const entry = this.ensure(k);
      const known = knownSizes instanceof Map ? knownSizes.get(k) : knownSizes?.[k];
      if (Number(known) > 0) entry.total = Number(known);
    }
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

  snapshot() {
    if (!this.items.size) return { loadedBytes: 0, totalBytes: 0, ratio: 0 };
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
    const totalBytes = Math.round(knownTotal + unknownCount * avg);
    const loadedBytes = Math.round(knownLoaded);
    const ratio = totalBytes > 0 ? Math.max(0, Math.min(1, loadedBytes / totalBytes)) : 0;
    return { loadedBytes, totalBytes, ratio };
  }

  ratio() {
    return this.snapshot().ratio;
  }
}

function mimeForFile(file) {
  const lower = String(file || '').toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.glsl')) return 'text/plain';
  return 'application/octet-stream';
}

function getEmbeddedAsset(relPath, mode = 'buffer') {
  if (typeof window === 'undefined' || typeof window.__CHU_EMBEDDED_LOADER__ !== 'function') {
    return null;
  }
  return window.__CHU_EMBEDDED_LOADER__(relPath, mode);
}

/** 读取响应体为 ArrayBuffer：流式分块回报累计字节与停滞心跳，供字节进度、低速熔断与卡死检测使用。 */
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
          callbacks.onActivity?.(received);
          callbacks.onBytes?.(received, headerTotal);
        }
      }
      callbacks.onActivity?.(received);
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
  callbacks.onActivity?.(buffer.byteLength);
  callbacks.onBytes?.(buffer.byteLength, buffer.byteLength || headerTotal);
  return buffer;
}

/**
 * 有界并发执行器：同时最多运行 limit 个异步任务，按输入顺序返回结果。
 * 任一任务失败时立即通过内部 AbortController 取消其余同组在途任务（快速失败，不干等）。
 */
export async function runWithConcurrency(taskFactories, limit = DEFAULT_CONCURRENCY, signal = null) {
  const total = taskFactories.length;
  if (total === 0) return [];
  const cap = Math.max(1, Math.min(total, Number(limit) || DEFAULT_CONCURRENCY));
  const results = new Array(total);
  let nextIndex = 0;
  let firstError = null;

  const innerAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const onExternalAbort = () => innerAbort?.abort();
  if (signal?.aborted) {
    innerAbort?.abort();
    throw createAbortError();
  }
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  const worker = async () => {
    while (true) {
      if (firstError || signal?.aborted || innerAbort?.signal.aborted) return;
      const idx = nextIndex++;
      if (idx >= total) return;
      try {
        results[idx] = await taskFactories[idx](innerAbort?.signal ?? signal);
      } catch (err) {
        if (!firstError) {
          firstError = err;
          innerAbort?.abort();
        }
        return;
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: cap }, () => worker()));
  } finally {
    signal?.removeEventListener('abort', onExternalAbort);
  }
  if (signal?.aborted && isAbortError(firstError)) throw createAbortError();
  if (firstError) throw firstError;
  return results;
}

/**
 * 带首字节超时、无字节停滞超时、低速滴流熔断、单次总上限与多源自动切换重试的二进制拉取。
 * - urlOrUrls 支持单个 URL 字符串（向后兼容）或候选多源 URL 数组（失败自动轮换下一个 CDN 源站）。
 * - 始终使用干净 URL（不拼 ?retry=N），保留 CDN 边缘缓存与浏览器 HTTP 缓存命中。
 * - 外部 options.signal 触发 abort 时立即取消在途请求和退避等待，直接抛 AbortError 不再重试。
 */
export async function fetchWithRetry(urlOrUrls, label, options = {}) {
  const rawList = Array.isArray(urlOrUrls)
    ? urlOrUrls
    : Array.isArray(options.urls) && options.urls.length
      ? options.urls
      : [urlOrUrls];
  const urlList = [...new Set(rawList.filter(Boolean))];
  if (!urlList.length) throw new Error(`加载资产「${label}」失败：缺少有效下载地址`);

  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const stallTimeoutMs = Number.isFinite(options.stallTimeoutMs) ? options.stallTimeoutMs : DEFAULT_STALL_TIMEOUT_MS;
  const attemptTimeoutMs = Number.isFinite(options.attemptTimeoutMs) ? options.attemptTimeoutMs : DEFAULT_ATTEMPT_TIMEOUT_MS;
  const minBytesPerSec = Number.isFinite(options.minBytesPerSec) ? options.minBytesPerSec : DEFAULT_MIN_BYTES_PER_SEC;
  const lowSpeedWindowMs = Number.isFinite(options.lowSpeedWindowMs) ? options.lowSpeedWindowMs : DEFAULT_LOW_SPEED_WINDOW_MS;
  const defaultRetries = Math.max(DEFAULT_MAX_RETRIES, urlList.length - 1);
  const maxRetries = Number.isFinite(options.maxRetries) ? Math.max(0, options.maxRetries) : defaultRetries;
  const baseDelayMs = Number.isFinite(options.baseDelayMs) ? Math.max(0, options.baseDelayMs) : DEFAULT_BASE_DELAY_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const externalSignal = options.signal ?? null;

  if (externalSignal?.aborted) throw createAbortError();

  let currentController = null;
  const onExternalAbort = () => currentController?.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  let lastReason = '未知网络错误';
  const triedHosts = new Set();
  try {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (externalSignal?.aborted) throw createAbortError();
      const reqUrl = urlList[attempt % urlList.length];
      triedHosts.add(formatSourceHost(reqUrl));
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      currentController = controller;
      const attemptStart = Date.now();
      let lastByteAt = attemptStart;
      let headersReceived = false;
      let receivedInAttempt = 0;
      let speedWindowStart = attemptStart;
      let speedWindowBytes = 0;
      let abortKind = '';
      let lastRateBps = 0;
      let timer = null;

      if (controller) {
        const minWindow = Math.min(
          timeoutMs > 0 ? timeoutMs : Infinity,
          stallTimeoutMs > 0 ? stallTimeoutMs : Infinity,
          lowSpeedWindowMs > 0 ? lowSpeedWindowMs : Infinity,
          attemptTimeoutMs > 0 ? attemptTimeoutMs : Infinity,
        );
        const tickMs = Number.isFinite(minWindow) ? Math.max(40, Math.min(250, Math.floor(minWindow / 4) || 250)) : 250;
        timer = setInterval(() => {
          const now = Date.now();
          if (!headersReceived && timeoutMs > 0 && now - attemptStart > timeoutMs) {
            abortKind = 'header-timeout';
            controller.abort();
          } else if (headersReceived && stallTimeoutMs > 0 && now - lastByteAt > stallTimeoutMs) {
            abortKind = 'stall-timeout';
            controller.abort();
          } else if (attemptTimeoutMs > 0 && now - attemptStart > attemptTimeoutMs) {
            abortKind = 'attempt-timeout';
            controller.abort();
          } else if (
            headersReceived
            && minBytesPerSec > 0
            && lowSpeedWindowMs > 0
            && now - speedWindowStart >= lowSpeedWindowMs
          ) {
            const elapsedSec = (now - speedWindowStart) / 1000;
            const deltaBytes = receivedInAttempt - speedWindowBytes;
            const rate = elapsedSec > 0 ? deltaBytes / elapsedSec : 0;
            if (rate < minBytesPerSec) {
              lastRateBps = rate;
              abortKind = 'low-speed-timeout';
              controller.abort();
            } else {
              speedWindowStart = now;
              speedWindowBytes = receivedInAttempt;
            }
          }
        }, tickMs);
      }

      const notifyActivity = (bytesSoFar = receivedInAttempt) => {
        lastByteAt = Date.now();
        if (Number.isFinite(bytesSoFar) && bytesSoFar > receivedInAttempt) {
          receivedInAttempt = bytesSoFar;
        }
        options.onActivity?.();
      };

      try {
        const init = controller ? { signal: controller.signal } : {};
        if (options.cache && !reqUrl.includes('.jsdelivr.net/')) {
          init.cache = options.cache;
        }
        const response = await fetchImpl(reqUrl, Object.keys(init).length ? init : undefined);
        if (controller?.signal.aborted) throw createAbortError();
        if (!response.ok) {
          lastReason = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`;
          throw new Error(lastReason);
        }
        headersReceived = true;
        const now = Date.now();
        lastByteAt = now;
        speedWindowStart = now;
        speedWindowBytes = 0;
        const encoding = (response.headers?.get?.('content-encoding') || '').toLowerCase();
        const buffer = await readResponseArrayBuffer(response, {
          onActivity: notifyActivity,
          onBytes: (loaded, total) => options.onBytes?.(loaded, total),
        });
        if (timer) clearInterval(timer);
        if (externalSignal?.aborted) throw createAbortError();
        options.onSourceSuccess?.(reqUrl, attempt);
        return { buffer, encoding, url: reqUrl };
      } catch (err) {
        if (timer) clearInterval(timer);
        if (externalSignal?.aborted) throw createAbortError();
        if (abortKind === 'low-speed-timeout') {
          lastReason = `下载过慢（${(lastRateBps / 1024).toFixed(1)} KB/s，触发切源保护）`;
        } else if (abortKind === 'stall-timeout') {
          lastReason = `传输停滞（${Math.round(stallTimeoutMs / 1000)}秒无数据）`;
        } else if (abortKind === 'attempt-timeout') {
          lastReason = `单次下载超限（>${Math.round(attemptTimeoutMs / 1000)}秒未完成）`;
        } else if (abortKind === 'header-timeout' || isAbortError(err)) {
          lastReason = `响应超时（>${Math.round(timeoutMs / 1000)}秒无响应）`;
        } else if (err?.message && err.message.startsWith('HTTP ')) {
          lastReason = err.message;
        } else {
          lastReason = `网络连接失败（${err?.message || '网络中断'}）`;
        }
        options.onSourceFail?.(reqUrl, lastReason, attempt);
        if (attempt < maxRetries) {
          const nextUrl = urlList[(attempt + 1) % urlList.length];
          const switchingHost = urlList.length > 1 && nextUrl !== reqUrl;
          const delay = baseDelayMs <= 0
            ? 0
            : switchingHost
              ? Math.min(baseDelayMs, 250 * (attempt + 1))
              : baseDelayMs * (2 ** attempt);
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

  const hostSummary = triedHosts.size > 1 ? `，已依次尝试 ${[...triedHosts].join(' → ')}` : '';
  const finalErr = new Error(
    `加载资产「${label}」失败（${lastReason}，已重试 ${maxRetries} 次${hostSummary}）。`
    + `请点击“重试加载”（将跳过已下载部分），或下载离线单文件 CHU-World.html 本地直开。`,
  );
  finalErr.assetLabel = label;
  finalErr.reason = lastReason;
  finalErr.triedHosts = [...triedHosts];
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
    this.attemptTimeoutMs = options.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS;
    this.minBytesPerSec = options.minBytesPerSec ?? DEFAULT_MIN_BYTES_PER_SEC;
    this.lowSpeedWindowMs = options.lowSpeedWindowMs ?? DEFAULT_LOW_SPEED_WINDOW_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
    this.cacheOpTimeoutMs = options.cacheOpTimeoutMs ?? CACHE_OP_TIMEOUT_MS;
    // 绑定 this 到 globalThis，避免浏览器原生 fetch 作为实例方法调用时报 Illegal invocation
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.signal = options.signal ?? null;
    this.cacheStorageEnabled = options.cacheStorageEnabled !== false;
    this.cachesImpl = options.cachesImpl ?? (typeof globalThis !== 'undefined' ? globalThis.caches : undefined);
    this.onActivity = typeof options.onActivity === 'function' ? options.onActivity : null;

    const loc = typeof location !== 'undefined' ? location : null;
    if (Array.isArray(options.baseUrls) && options.baseUrls.length) {
      this._baseOrder = [...new Set(options.baseUrls.map(u => String(u).replace(/\/$/, '')).filter(Boolean))];
    } else {
      const explicitCdn = options.cdnConfig !== undefined;
      const cdnCfg = explicitCdn
        ? options.cdnConfig
        : (typeof globalThis !== 'undefined' ? globalThis.__CHU_ASSET_CDN__ : null);
      this._baseOrder = resolveAssetBases(this.baseUrl, cdnCfg, loc, { allowOnLocal: explicitCdn });
    }
    this.activeSourceLabel = formatSourceHost(this._baseOrder[0] || this.baseUrl);
    this._sourceFailCounts = new Map();

    this.manifest = null;
    this.core = null;
    this._bufferCache = new Map();
    this._textureCache = new Map();
    this._inflight = new Map();
    this._skyPromises = new Map();
    this._byteListeners = new Set();
    this._cacheInstance = null;
    this._cacheKey = null;

    this._globalBytesByAsset = new Map();
    this._expectedTotalBytes = 0;
    this._transferStartAt = 0;
    this._speedSamples = [];
  }

  get hasMultiSource() {
    return this._baseOrder.length > 1;
  }

  canonicalUrl(file) {
    return `${this.baseUrl}/${file}`;
  }

  url(file, base = this._baseOrder[0] || this.baseUrl) {
    return `${base}/${file}`;
  }

  candidateUrls(file) {
    return this._baseOrder.map(base => this.url(file, base));
  }

  _extractBaseFromUrl(fullUrl, relPath) {
    const suffix = `/${relPath}`;
    if (typeof fullUrl === 'string' && fullUrl.endsWith(suffix)) {
      return fullUrl.slice(0, -suffix.length);
    }
    return null;
  }

  _promoteBase(base) {
    if (!base) return;
    const idx = this._baseOrder.indexOf(base);
    if (idx > 0) {
      this._baseOrder.splice(idx, 1);
      this._baseOrder.unshift(base);
    }
    this._sourceFailCounts.set(base, 0);
    this.activeSourceLabel = formatSourceHost(this._baseOrder[0] || this.baseUrl);
  }

  _demoteBase(base) {
    if (!base || this._baseOrder.length <= 1) return;
    const fails = (this._sourceFailCounts.get(base) || 0) + 1;
    this._sourceFailCounts.set(base, fails);
    const idx = this._baseOrder.indexOf(base);
    if (idx >= 0 && idx < this._baseOrder.length - 1) {
      this._baseOrder.splice(idx, 1);
      this._baseOrder.push(base);
      this.activeSourceLabel = formatSourceHost(this._baseOrder[0] || this.baseUrl);
    }
  }

  addByteListener(fn) {
    if (typeof fn !== 'function') return () => {};
    this._byteListeners.add(fn);
    return () => this._byteListeners.delete(fn);
  }

  _recordGlobalBytes(relPath, loaded, total) {
    const prev = this._globalBytesByAsset.get(relPath) || { loaded: 0, total: 0 };
    const nextLoaded = Math.max(prev.loaded, Number(loaded) || 0);
    const nextTotal = Math.max(prev.total, Number(total) || 0, nextLoaded);
    const delta = nextLoaded - prev.loaded;
    this._globalBytesByAsset.set(relPath, { loaded: nextLoaded, total: nextTotal });

    if (delta > 0) {
      const now = Date.now();
      if (!this._transferStartAt) this._transferStartAt = now;
      this._speedSamples.push({ t: now, bytes: delta });
      const cutoff = now - 3500;
      while (this._speedSamples.length > 1 && this._speedSamples[0].t < cutoff) {
        this._speedSamples.shift();
      }
    }
  }

  getTransferInfo() {
    let loadedBytes = 0;
    let knownTotal = 0;
    for (const entry of this._globalBytesByAsset.values()) {
      loadedBytes += entry.loaded;
      knownTotal += entry.total;
    }
    const totalBytes = Math.max(this._expectedTotalBytes || 0, knownTotal, loadedBytes);
    let speedBps = 0;
    if (this._speedSamples.length > 0) {
      const now = Date.now();
      const oldest = this._speedSamples[0].t;
      let sum = 0;
      for (const s of this._speedSamples) sum += s.bytes;
      const spanSec = Math.max(0.35, (now - oldest) / 1000);
      speedBps = sum / spanSec;
    }
    return {
      loadedBytes,
      totalBytes,
      speedBps,
      sourceLabel: this.activeSourceLabel,
      multiSource: this.hasMultiSource,
    };
  }

  _emitAssetBytes(relPath, loaded, total) {
    this._recordGlobalBytes(relPath, loaded, total);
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
      this._cacheInstance = await withTimeout(
        this.cachesImpl.open(cacheName),
        this.cacheOpTimeoutMs,
        'cache-open-timeout',
      );
      this._cacheKey = cacheName;
      return this._cacheInstance;
    } catch {
      return null;
    }
  }

  async _fetchAsset(relPath, label = relPath, signalOverride = null) {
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

    const signal = signalOverride ?? this.signal;
    const promise = this._fetchAssetNetwork(relPath, label, signal);
    this._inflight.set(relPath, promise);
    try {
      return await promise;
    } finally {
      if (this._inflight.get(relPath) === promise) this._inflight.delete(relPath);
    }
  }

  async _fetchAssetNetwork(relPath, label, signal) {
    const cacheKeyUrl = this.canonicalUrl(relPath);
    const persistentCache = await this._getPersistentCache();
    if (persistentCache) {
      try {
        const hit = await withTimeout(
          persistentCache.match(cacheKeyUrl),
          this.cacheOpTimeoutMs,
          'cache-match-timeout',
        );
        if (hit && hit.ok) {
          const buffer = await withTimeout(
            hit.arrayBuffer(),
            this.cacheOpTimeoutMs,
            'cache-read-timeout',
          );
          // 缓存体已是 fetch 解码后字节，不继承 content-encoding，交由 gunzipBytes 魔数校验
          const payload = { buffer, encoding: '' };
          this._bufferCache.set(relPath, payload);
          this._emitAssetBytes(relPath, buffer.byteLength, buffer.byteLength);
          this.onActivity?.();
          return payload;
        }
      } catch {
        // 缓存读取异常或超时时回退网络拉取，不阻断游戏启动
      }
    }

    const urls = this.candidateUrls(relPath);
    const payload = await fetchWithRetry(urls, label, {
      timeoutMs: this.timeoutMs,
      stallTimeoutMs: this.stallTimeoutMs,
      attemptTimeoutMs: this.attemptTimeoutMs,
      minBytesPerSec: this.minBytesPerSec,
      lowSpeedWindowMs: this.lowSpeedWindowMs,
      maxRetries: Math.max(this.maxRetries, urls.length - 1),
      baseDelayMs: this.baseDelayMs,
      fetchImpl: this.fetchImpl,
      signal,
      onActivity: () => this.onActivity?.(),
      onBytes: (loaded, total) => this._emitAssetBytes(relPath, loaded, total),
      onSourceSuccess: okUrl => {
        const b = this._extractBaseFromUrl(okUrl, relPath);
        if (b) this._promoteBase(b);
      },
      onSourceFail: failUrl => {
        const b = this._extractBaseFromUrl(failUrl, relPath);
        if (b) this._demoteBase(b);
      },
    });

    this._bufferCache.set(relPath, payload);
    const finalSize = payload.buffer?.byteLength || 0;
    this._emitAssetBytes(relPath, finalSize, finalSize);
    this.onActivity?.();

    if (persistentCache && finalSize > 0) {
      try {
        // 严禁写入 content-encoding 头：payload.buffer 已是浏览器消费后的净字节，防止跨浏览器缓存污染
        const headers = { 'content-type': mimeForFile(relPath) };
        await withTimeout(
          persistentCache.put(cacheKeyUrl, new Response(payload.buffer, { status: 200, headers })),
          this.cacheOpTimeoutMs,
          'cache-put-timeout',
        );
      } catch {
        // 配额不足、隐私模式或磁盘缓存慢时静默忽略，绝不阻塞主流程
      }
    }
    return payload;
  }

  async _raceManifest(manifestRel) {
    const bases = [...this._baseOrder];
    const externalSignal = this.signal;
    if (externalSignal?.aborted) throw createAbortError();

    // 仅单源时直接走标准 fetchWithRetry
    if (bases.length <= 1) {
      const onlyUrl = this.url(manifestRel, bases[0]);
      const payload = await fetchWithRetry(onlyUrl, manifestRel, {
        timeoutMs: this.timeoutMs,
        stallTimeoutMs: this.stallTimeoutMs,
        attemptTimeoutMs: this.attemptTimeoutMs,
        maxRetries: this.maxRetries,
        baseDelayMs: this.baseDelayMs,
        fetchImpl: this.fetchImpl,
        cache: 'no-cache',
        signal: externalSignal,
        onActivity: () => this.onActivity?.(),
      });
      return { payload, base: bases[0] };
    }

    // 多源竞速：并发探测所有 CDN + 同源兜底，谁先返回合法 JSON manifest 立刻胜出并取消其余探测
    const controllers = bases.map(() => (typeof AbortController !== 'undefined' ? new AbortController() : null));
    const onExternalAbort = () => controllers.forEach(c => c?.abort());
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
    const raceTimeoutMs = Math.min(this.timeoutMs, 10000);

    try {
      const winner = await Promise.any(bases.map((base, idx) => (async () => {
        const ctrl = controllers[idx];
        const reqUrl = this.url(manifestRel, base);
        const timer = ctrl ? setTimeout(() => ctrl.abort(), raceTimeoutMs) : null;
        try {
          const init = ctrl ? { signal: ctrl.signal } : {};
          if (!reqUrl.includes('.jsdelivr.net/')) init.cache = 'no-cache';
          const resp = await this.fetchImpl(reqUrl, Object.keys(init).length ? init : undefined);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const buffer = await readResponseArrayBuffer(resp, {
            onActivity: () => this.onActivity?.(),
          });
          const parsed = JSON.parse(new TextDecoder().decode(buffer));
          if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.geo)) {
            throw new Error('manifest 结构无效');
          }
          return { payload: { buffer, encoding: '' }, manifest: parsed, base, idx };
        } finally {
          if (timer) clearTimeout(timer);
        }
      })()));
      controllers.forEach((c, i) => { if (i !== winner.idx) c?.abort(); });
      this._promoteBase(winner.base);
      return winner;
    } catch {
      if (externalSignal?.aborted) throw createAbortError();
      // 首次竞速全部异常时，回退带退避的顺序切源重试
      const urls = this.candidateUrls(manifestRel);
      const payload = await fetchWithRetry(urls, manifestRel, {
        timeoutMs: this.timeoutMs,
        stallTimeoutMs: this.stallTimeoutMs,
        attemptTimeoutMs: this.attemptTimeoutMs,
        maxRetries: Math.max(this.maxRetries, urls.length - 1),
        baseDelayMs: this.baseDelayMs,
        fetchImpl: this.fetchImpl,
        cache: 'no-cache',
        signal: externalSignal,
        onActivity: () => this.onActivity?.(),
        onSourceSuccess: okUrl => {
          const b = this._extractBaseFromUrl(okUrl, manifestRel);
          if (b) this._promoteBase(b);
        },
        onSourceFail: failUrl => {
          const b = this._extractBaseFromUrl(failUrl, manifestRel);
          if (b) this._demoteBase(b);
        },
      });
      return { payload, base: this._baseOrder[0] };
    } finally {
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async _loadTexture(relPath, opts = {}, signalOverride = null) {
    if (this._textureCache.has(relPath)) {
      return this._textureCache.get(relPath);
    }
    const embeddedDataUrl = getEmbeddedAsset(relPath, 'dataUrl');
    if (embeddedDataUrl) {
      const tex = configureTexture(await loadImageTextureFromSrc(embeddedDataUrl, relPath), opts);
      this._textureCache.set(relPath, tex);
      return tex;
    }
    const { buffer } = await this._fetchAsset(relPath, relPath, signalOverride);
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

  /** 按需懒加载单张天空盒贴图（供非首屏时段背景预加载或用户切时段时即时触发）。 */
  async ensureSkyTexture(name) {
    if (!this.manifest?.skies?.[name]) return null;
    if (this.core?.skies?.[name]) return this.core.skies[name];
    if (this._skyPromises.has(name)) return this._skyPromises.get(name);
    const rel = this.manifest.skies[name];
    const p = this._loadTexture(rel, { sky: true }, null)
      .then(tex => {
        if (this.core?.skies) this.core.skies[name] = tex;
        return tex;
      })
      .finally(() => {
        this._skyPromises.delete(name);
      });
    this._skyPromises.set(name, p);
    return p;
  }

  /** 进入校园后后台静默预加载其余天空盒贴图。 */
  preloadDeferredSkies() {
    if (!this.manifest?.skies) return Promise.resolve([]);
    const missing = Object.keys(this.manifest.skies).filter(name => !this.core?.skies?.[name]);
    return Promise.allSettled(missing.map(name => this.ensureSkyTexture(name)));
  }

  async loadCore(options = {}) {
    if (this.core) {
      this.onProgress(0.50, '校园基础数据准备完成', this.getTransferInfo());
      return this.core;
    }
    this.onProgress(0.02, '正在连接最快节点并读取资产清单', this.getTransferInfo());
    const manifestRel = 'manifest.json';
    let manifest;
    if (getEmbeddedAsset(manifestRel, 'buffer') || this._bufferCache.has(manifestRel)) {
      const manifestPayload = await this._fetchAsset(manifestRel, manifestRel);
      manifest = JSON.parse(new TextDecoder().decode(manifestPayload.buffer));
    } else {
      const raced = await this._raceManifest(manifestRel);
      this._bufferCache.set(manifestRel, raced.payload);
      manifest = raced.manifest ?? JSON.parse(new TextDecoder().decode(raced.payload.buffer));
    }
    if (this.signal?.aborted) throw createAbortError();
    this.manifest = manifest;
    if (manifest.counts?.geoChunks !== 48) throw new Error('资产清单中的 geo 块数量不是 48');
    if (manifest.assets && !manifest.assets.every(Boolean)) throw new Error('资产清单不完整');

    const sizeMap = manifest.sizes && typeof manifest.sizes === 'object' ? manifest.sizes : null;
    const textureNames = Object.keys(manifest.textures ?? {});
    const allSkyNames = Object.keys(manifest.skies ?? {});
    const initialSky = options.initialSky && manifest.skies?.[options.initialSky] ? options.initialSky : null;
    const skyNames = initialSky ? [initialSky] : allSkyNames;
    const shaderNames = Object.keys(manifest.shaders ?? {});

    if (sizeMap) {
      const skippedSkies = new Set(
        allSkyNames.filter(n => !skyNames.includes(n)).map(n => manifest.skies[n]),
      );
      let expected = 0;
      for (const [rel, sz] of Object.entries(sizeMap)) {
        if (!skippedSkies.has(rel) && Number(sz) > 0) expected += Number(sz);
      }
      this._expectedTotalBytes = expected;
    }

    const textures = {};
    const skies = {};
    const shaders = {};
    let metaGzip = null;
    let occlGzip = null;
    let crownsMetaResponse = null;
    let crownsTexture = null;

    // 体积最大的关键文件（occl 5.59MB、tex-crowns 2.19MB、meta 770KB）最先入队，避免长尾拖慢整体完成时间
    const taskDefs = [
      [async sig => { occlGzip = await this._fetchAsset(manifest.binary.occl, manifest.binary.occl, sig); }, manifest.binary.occl],
      [async sig => { crownsTexture = await this._loadTexture(manifest.crowns, { crowns: true }, sig); }, manifest.crowns],
      [async sig => { metaGzip = await this._fetchAsset(manifest.binary.meta, manifest.binary.meta, sig); }, manifest.binary.meta],
      ...textureNames
        .sort((a, b) => (sizeMap?.[manifest.textures[b]] || 0) - (sizeMap?.[manifest.textures[a]] || 0))
        .map(name => [async sig => {
          textures[name] = await this._loadTexture(manifest.textures[name], {}, sig);
        }, manifest.textures[name]]),
      ...skyNames.map(name => [async sig => {
        skies[name] = await this._loadTexture(manifest.skies[name], { sky: true }, sig);
      }, manifest.skies[name]]),
      [async sig => { crownsMetaResponse = (await this._fetchAsset(manifest.crownsMeta, manifest.crownsMeta, sig)).buffer; }, manifest.crownsMeta],
      ...shaderNames.map(name => [async sig => {
        const { buffer } = await this._fetchAsset(manifest.shaders[name], manifest.shaders[name], sig);
        shaders[name] = new TextDecoder().decode(buffer).trim();
      }, manifest.shaders[name]]),
    ];

    const knownSizes = new Map();
    taskDefs.forEach(([, rel], i) => {
      if (sizeMap && rel && Number(sizeMap[rel]) > 0) knownSizes.set(`core-${i}`, Number(sizeMap[rel]));
    });
    const meter = new ByteProgressMeter(taskDefs.map((_, i) => `core-${i}`), 400 * 1024, knownSizes);
    const relToIndex = new Map();
    taskDefs.forEach(([, rel], i) => { if (rel && !relToIndex.has(rel)) relToIndex.set(rel, i); });

    this.onProgress(0.04, '加载校园索引、贴图与着色器', this.getTransferInfo());

    let lastEmitAt = 0;
    const emitByteProgress = force => {
      const now = Date.now();
      if (!force && now - lastEmitAt < 60) return;
      lastEmitAt = now;
      // 核心资产占总下载体积约 52%，线性映射到 4% → 48%，彻底告别 6% 视觉卡死
      this.onProgress(0.04 + meter.ratio() * 0.44, '加载校园索引、贴图与着色器', this.getTransferInfo());
    };
    const removeByteListener = this.addByteListener((rel, loaded, total) => {
      const idx = relToIndex.get(rel);
      if (idx === undefined) return;
      meter.setProgress(`core-${idx}`, loaded, total);
      emitByteProgress(false);
    });

    const wrappedTasks = taskDefs.map(([fn], i) => async sig => {
      await fn(sig);
      const sz = sizeMap?.[taskDefs[i][1]] || 0;
      meter.complete(`core-${i}`, sz);
      emitByteProgress(true);
    });

    try {
      const poolLimit = this.hasMultiSource ? Math.max(this.concurrency, 6) : this.concurrency;
      await runWithConcurrency(wrappedTasks, poolLimit, this.signal);
    } finally {
      removeByteListener();
    }
    if (this.signal?.aborted) throw createAbortError();

    this.onProgress(0.49, '解压校园元数据与烘焙遮挡图', this.getTransferInfo());
    await yieldToBrowser();
    const [metaBytes, occlBytes] = await Promise.all([gunzipBytes(metaGzip), gunzipBytes(occlGzip)]);
    const meta = JSON.parse(new TextDecoder().decode(metaBytes));
    alignCampusLayout(meta.data);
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
    this.onProgress(0.50, '校园基础数据准备完成', this.getTransferInfo());
    return this.core;
  }

  async loadGeoChunk(entry, signalOverride = null) {
    if (!this.manifest) throw new Error('请先调用 loadCore()');
    const payload = await this._fetchAsset(entry.file, entry.file, signalOverride);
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
