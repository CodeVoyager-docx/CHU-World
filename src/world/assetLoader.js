/**
 * 静态资产加载器：manifest、gzip meta/occl、48 个几何块、贴图与 GLSL 着色器。
 * 所有请求均为同源静态文件，无任何外部网络依赖。
 */
import * as THREE from 'three';

async function fetchBufferWithMeta(url, label) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`读取 ${label} 失败（HTTP ${response.status}）`);
  const encoding = (response.headers.get('content-encoding') || '').toLowerCase();
  return { buffer: await response.arrayBuffer(), encoding };
}

async function fetchBuffer(url, label) {
  const { buffer } = await fetchBufferWithMeta(url, label);
  return buffer;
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

export class AssetLoader {
  constructor(baseUrl = null, onProgress = null) {
    const resolved = baseUrl ?? new URL('./assets/', document.baseURI).href;
    this.baseUrl = resolved.replace(/\/$/, '');
    this.onProgress = typeof onProgress === 'function' ? onProgress : () => {};
    this.manifest = null;
    this.core = null;
  }

  url(file) {
    return `${this.baseUrl}/${file}`;
  }

  async loadCore() {
    this.onProgress(0.025, '读取 world-CHU 资产清单');
    const manifest = JSON.parse(new TextDecoder().decode(await fetchBuffer(this.url('manifest.json'), 'manifest.json')));
    this.manifest = manifest;
    if (manifest.counts?.geoChunks !== 48) throw new Error('资产清单中的 geo 块数量不是 48');
    if (manifest.assets && !manifest.assets.every(Boolean)) throw new Error('资产清单不完整');

    this.onProgress(0.075, '并行加载校园索引、遮挡图、贴图与着色器');
    const textureLoader = new THREE.TextureLoader();
    const textureNames = Object.keys(manifest.textures ?? {});
    const skyNames = Object.keys(manifest.skies ?? {});
    const shaderNames = Object.keys(manifest.shaders ?? {});

    const [
      metaGzip,
      occlGzip,
      crownsMetaResponse,
      ...parallelResults
    ] = await Promise.all([
      fetchBufferWithMeta(this.url(manifest.binary.meta), manifest.binary.meta),
      fetchBufferWithMeta(this.url(manifest.binary.occl), manifest.binary.occl),
      fetchBuffer(this.url(manifest.crownsMeta), manifest.crownsMeta),
      ...textureNames.map(name => textureLoader.loadAsync(this.url(manifest.textures[name]))),
      ...skyNames.map(name => textureLoader.loadAsync(this.url(manifest.skies[name]))),
      textureLoader.loadAsync(this.url(manifest.crowns)),
      ...shaderNames.map(name => fetchBuffer(this.url(manifest.shaders[name]), manifest.shaders[name])),
    ]);

    const textures = {};
    const skies = {};
    const shaders = {};
    let cursor = 0;
    for (const name of textureNames) textures[name] = configureTexture(parallelResults[cursor++]);
    for (const name of skyNames) skies[name] = configureTexture(parallelResults[cursor++], { sky: true });
    const crownsTexture = configureTexture(parallelResults[cursor++], { crowns: true });
    for (const name of shaderNames) shaders[name] = new TextDecoder().decode(parallelResults[cursor++]).trim();

    this.onProgress(0.14, '解压校园元数据与烘焙遮挡图');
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
    this.onProgress(0.18, '校园数据准备完成');
    return this.core;
  }

  async loadGeoChunk(entry) {
    if (!this.manifest) throw new Error('请先调用 loadCore()');
    const payload = await fetchBufferWithMeta(this.url(entry.file), entry.file);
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
