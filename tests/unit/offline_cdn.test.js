import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  CHUNK_CDN_HOSTS,
  RELEASE_DIRECT_URL,
  buildDownloadPageHtml,
  splitBufferIntoChunks,
} from '../../scripts/publish-offline.mjs';
import {
  ASSET_CDN_HOSTS,
  CDN_SCRIPT_ID,
  injectAssetCdnConfig,
} from '../../scripts/publish-assets-cdn.mjs';

describe('国内加速离线分发：分片与下载页模板', () => {
  it('43MB 文件切分为 4 块且每块均低于 jsDelivr 20MB 上限，拼回后字节完全一致', () => {
    const size = 45_059_135;
    const buf = Buffer.alloc(size);
    for (let i = 0; i < 4096; i++) buf[i * 997 % size] = i % 251;
    const chunks = splitBufferIntoChunks(buf, 4);
    expect(chunks).toHaveLength(4);
    for (const c of chunks) expect(c.length).toBeLessThan(20 * 1024 * 1024);
    const merged = Buffer.concat(chunks);
    expect(merged.length).toBe(size);
    expect(merged.equals(buf)).toBe(true);
  });

  it('生成的下载页内嵌精确 commit 分片配置、多 jsDelivr 边缘域名且不含失效 ghproxy.io / ghfast.top', () => {
    const config = {
      repo: 'CodeVoyager-docx/CHU-World',
      commit: 'a'.repeat(40),
      size: 123,
      sha256: 'b'.repeat(64),
      cdns: CHUNK_CDN_HOSTS,
      stallTimeoutMs: 20000,
      releaseDirectUrl: RELEASE_DIRECT_URL,
      chunks: [{ file: 'part0.bin', size: 123 }],
    };
    const html = buildDownloadPageHtml(config);
    expect(html).toContain('CHU-World 离线版下载（国内免梯子高速通道）');
    expect(html).toContain('var CONFIG = {"repo":"CodeVoyager-docx/CHU-World","commit":"' + 'a'.repeat(40));
    expect(html).toContain('gcore.jsdelivr.net');
    expect(html).toContain('fastly.jsdelivr.net');
    expect(html).not.toContain('ghproxy.io');
    expect(html).not.toContain('ghfast.top');
    // 校验 3 条靠左编号链接顺序：1. GitHub 官方直链（需梯子）→ 2/3. 国内免梯子直连通道
    const idx1 = html.indexOf('id="link-github-direct"');
    const idx2 = html.indexOf('id="link-china-cdn"');
    const idx3 = html.indexOf('id="link-china-mirror"');
    expect(idx1).toBeGreaterThan(-1);
    expect(idx2).toBeGreaterThan(idx1);
    expect(idx3).toBeGreaterThan(idx2);
    expect(html).toContain('GitHub 官方直链下载（需要梯子）');
    expect(html).toContain('国内直连高速下载');
    expect(html).toContain('国内直连加速镜像');
    // 确认内嵌 JSON 无未转义的 </script> 提前闭合
    const scriptPart = html.slice(html.indexOf('var CONFIG ='));
    expect(scriptPart.indexOf('</script>')).toBe(scriptPart.lastIndexOf('</script>'));
  });

  it('仓库源码与入口文件中已彻底移除 ghproxy.io 和 ghfast.top 链接', () => {
    const root = new URL('../../', import.meta.url);
    for (const rel of ['index.html', 'README.md', 'src/world/constants.js', 'src/ui/hud.js', '.github/workflows/release-and-pages.yml']) {
      const text = readFileSync(new URL(rel, root), 'utf8');
      expect(text, rel).not.toContain('ghproxy.io');
      expect(text, rel).not.toContain('ghfast.top');
    }
  });

  it('在线版多 CDN 注入幂等替换且安全转义，不污染原始 index.html', () => {
    const baseHtml = '<!doctype html><html><head><title>T</title></head><body></body></html>';
    const cfg1 = { repo: 'CodeVoyager-docx/CHU-World', commit: '1'.repeat(40), cdns: ASSET_CDN_HOSTS };
    const cfg2 = { repo: 'CodeVoyager-docx/CHU-World', commit: '2'.repeat(40), cdns: ASSET_CDN_HOSTS };
    const once = injectAssetCdnConfig(baseHtml, cfg1);
    expect(once).toContain(`id="${CDN_SCRIPT_ID}"`);
    expect(once).toContain('gcore.jsdelivr.net');
    expect(once).toContain('1'.repeat(40));
    const twice = injectAssetCdnConfig(once, cfg2);
    expect(twice.match(new RegExp(CDN_SCRIPT_ID, 'g'))).toHaveLength(1);
    expect(twice).toContain('2'.repeat(40));
    expect(twice).not.toContain('1'.repeat(40));
  });
});
