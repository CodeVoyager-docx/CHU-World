import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeChunk } from '../../src/world/assetLoader.js';

const root = new URL('../../public/assets/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8'));

describe('68 段无损资产与几何流解码', () => {
  it('manifest 记录 48 个 geo、13 张贴图（9 材质 + 3 天空 + 1 树冠）、4 段 GLSL，且文件全部存在', () => {
    expect(manifest.counts.octetScripts).toBe(68);
    expect(manifest.counts.geoChunks).toBe(48);
    expect(manifest.counts.materialTextures).toBe(9);
    expect(manifest.counts.skyTextures).toBe(3);
    expect(manifest.counts.shaders).toBe(4);
    expect(manifest.geo).toHaveLength(48);
    expect(manifest.assets).toHaveLength(68);
    for (const rel of manifest.assets) expect(existsSync(new URL(rel, root)), rel).toBe(true);
    expect(existsSync(new URL('shaders/meshShader.glsl', root))).toBe(true);
    expect(existsSync(new URL('tex-crowns.webp', root))).toBe(true);
  });

  it('48 个 gzip 块完整解码为 1244 个模型 spec，指针与索引计数严格对齐', () => {
    const meta = JSON.parse(gunzipSync(readFileSync(new URL('meta.json.gz', root))).toString('utf8'));
    const decoded = [];
    let first = 0;
    for (const entry of manifest.geo) {
      const buf = gunzipSync(readFileSync(new URL(entry.file, root)));
      decodeChunk(buf, meta.items, first, entry.last, (spec, xyz, colors, ind) => {
        decoded.push({ spec, vertices: xyz.length / 3, colors: colors.length / 4, indices: ind.length });
      });
      first = entry.last + 1;
    }
    expect(first).toBe(meta.items.length);
    expect(decoded).toHaveLength(1244);
    expect(decoded.reduce((n, x) => n + x.vertices, 0)).toBe(7_765_912);
    for (const row of decoded) {
      expect(row.colors).toBe(row.vertices);
      expect(row.indices).toBe(row.spec.cuts[5]);
    }
    expect(decoded[decoded.length - 1].spec.name.length).toBeGreaterThan(0);
  });
});
