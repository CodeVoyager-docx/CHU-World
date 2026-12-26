/**
 * 静态资产加载器：manifest、gzip meta/occl、48 个几何块、贴图与 GLSL 着色器。
 * - 默认 6 路有界并发池，防弱网/跨境环境并发打爆连接
 * - 单文件 25s 超时 + 最多 3 次指数退避重试（1s / 2s / 4s），仅重试失败文件并缓存已成功资产
 * - 兼容离线单文件 CHU-World.html 内嵌资源加载（file:// 零 CORS 报错）
 */
import * as THREE from 'three';

export const DEFAULT_CONCURRENCY = 6;
export const DEFAULT_TIMEOUT_MS = 25000;
export const DEFAULT_MAX_RETRIES = 3;
export const DEFAULT_BASE_DELAY_MS = 1000;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function appendRetryParam(url, attempt) {
  if (attempt <= 0) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}retry=${attempt}`;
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

/** 读取响应体为 ArrayBuffer：支持流式分块读取，兼容 Safari/WebKit 并回退到 response.arrayBuffer()。 */
async function readResponseArrayBuffer(response) {
  if (response.body && typeof response.body.getReader === 'function') {
    try {
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength) {
          chunks.push(value);
          total += value.byteLength;
        }
      }
      const out = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.byteLength;
      }
      return out.buffer;
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      // 回退到 arrayBuffer()（仅当 body 未锁定/未消费完时有效，否则上抛重试）
      if (!response.bodyUsed && typeof response.arrayBuffer === 'function') {
        return response.arrayBuffer();
      }
      throw err;
    }
  }
  return response.arrayBuffer();
}

/**
 * 有界并发执行器：同时最多运行 limit 个异步任务，按输入顺序返回结果。
 */
export async function runWithConcurrency(taskFactories, limit = DEFAULT_CONCURRENCY) {
  const total = taskFactories.length;
  if (total === 0) return [];
  const cap = Math.max(1, Math.min(total, Number(limit) || DEFAULT_CONCURRENCY));
  const results = new Array(total);
  let nextIndex = 0;
  let firstError = null;

  const worker = async () => {
    while (true) {
      if (firstError) return;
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
  if (firstError) throw firstError;
  return results;
}

/**
 * 带超时与指数退避重试的二进制拉取。
 * - 首次请求保留干净 URL 利用浏览器 HTTP 缓存；仅失败重试时追加 ?retry=N。
 * - 区分 HTTP 状态码、请求超时与网络异常，重试耗尽后抛出包含具体文件名的中文错误。
 */
export async function fetchWithRetry(url, label, options = {}) {
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const maxRetries = Number.isFinite(options.maxRetries) ? Math.max(0, options.maxRetries) : DEFAULT_MAX_RETRIES;
  const baseDelayMs = Number.isFinite(options.baseDelayMs) ? Math.max(0, options.baseDelayMs) : DEFAULT_BASE_DELAY_MS;
  const fetchImpl = options.fetchImpl ?? fetch;

  let lastReason = '未知网络错误';
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const reqUrl = appendRetryParam(url, attempt);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;
    let timer = null;
    if (controller && timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    }
    try {
      const response = await fetchImpl(reqUrl, controller ? { signal: controller.signal } : undefined);
      if (!response.ok) {
        lastReason = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`;
        throw new Error(lastReason);
      }
      const encoding = (response.headers?.get?.('content-encoding') || '').toLowerCase();
      const buffer = await readResponseArrayBuffer(response);
      if (timer) clearTimeout(timer);
      return { buffer, encoding };
    } catch (err) {
      if (timer) clearTimeout(timer);
      if (timedOut || err?.name === 'AbortError') {
        lastReason = `请求超时（>${Math.round(timeoutMs / 1000)}秒）`;
      } else if (err?.message && err.message.startsWith('HTTP ')) {
        lastReason = err.message;
      } else {
        lastReason = `网络连接失败（${err?.message || '网络中断'}）`;
      }
      if (attempt < maxRetries) {
        const delay = baseDelayMs * (2 ** attempt);
        if (delay > 0) await sleep(delay);
        continue;
      }
    }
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
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.manifest = null;
    this.core = null;
    this._bufferCache = new Map();
    this._textureCache = new Map();
  }

  url(file) {
    return `${this.baseUrl}/${file}`;
  }

  async _fetchAsset(relPath, label = relPath) {
    if (this._bufferCache.has(relPath)) {
      return this._bufferCache.get(relPath);
    }
    const embedded = getEmbeddedAsset(relPath, 'buffer');
    if (embedded) {
      const payload = { buffer: embedded, encoding: '' };
      this._bufferCache.set(relPath, payload);
      return payload;
    }
    const payload = await fetchWithRetry(this.url(relPath), label, {
      timeoutMs: this.timeoutMs,
      maxRetries: this.maxRetries,
      baseDelayMs: this.baseDelayMs,
      fetchImpl: this.fetchImpl,
    });
    this._bufferCache.set(relPath, payload);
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
    const manifestPayload = await this._fetchAsset('manifest.json', 'manifest.json');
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

    const tasks = [
      async () => { metaGzip = await this._fetchAsset(manifest.binary.meta, manifest.binary.meta); },
      async () => { occlGzip = await this._fetchAsset(manifest.binary.occl, manifest.binary.occl); },
      async () => { crownsMetaResponse = (await this._fetchAsset(manifest.crownsMeta, manifest.crownsMeta)).buffer; },
      ...textureNames.map(name => async () => {
        textures[name] = await this._loadTexture(manifest.textures[name]);
      }),
      ...skyNames.map(name => async () => {
        skies[name] = await this._loadTexture(manifest.skies[name], { sky: true });
      }),
      async () => {
        crownsTexture = await this._loadTexture(manifest.crowns, { crowns: true });
      },
      ...shaderNames.map(name => async () => {
        const { buffer } = await this._fetchAsset(manifest.shaders[name], manifest.shaders[name]);
        shaders[name] = new TextDecoder().decode(buffer).trim();
      }),
    ];

    let finished = 0;
    const wrappedTasks = tasks.map(fn => async () => {
      await fn();
      finished++;
      const frac = 0.06 + (finished / tasks.length) * 0.09;
      this.onProgress(frac, '加载校园索引、贴图与着色器');
    });

    await runWithConcurrency(wrappedTasks, this.concurrency);

    this.onProgress(0.16, '解压校园元数据与烘焙遮挡图');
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
