import { describe, expect, it } from 'vitest';
import zlib from 'node:zlib';
import { readFileSync } from 'node:fs';
import {
  CHUNK_CDN_HOSTS,
  OFFLINE_DOWNLOAD_PAGE_URL,
  RELEASE_DIRECT_URL,
  buildDownloadPageHtml,
  createSingleFileZip,
  crc32,
  splitBufferIntoChunks,
} from '../../scripts/publish-offline.mjs';

describe('国内免梯子离线分发：分片、ZIP 打包与下载页模板', () => {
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

  it('纯 Node 生成的 ZIP 头字段、CRC32 与 deflate 数据解压后与原文件一致', () => {
    const content = Buffer.from('<!doctype html>\n'.repeat(5000), 'utf8');
    const zip = createSingleFileZip('CHU-World.html', content);
    expect(zip.readUInt32LE(0)).toBe(0x04034b50); // local header sig
    const method = zip.readUInt16LE(8);
    expect(method).toBe(8); // deflate
    const crc = zip.readUInt32LE(14);
    const compSize = zip.readUInt32LE(18);
    const uncompSize = zip.readUInt32LE(22);
    expect(crc).toBe(crc32(content));
    expect(uncompSize).toBe(content.length);
    const nameLen = zip.readUInt16LE(26);
    const extraLen = zip.readUInt16LE(28);
    expect(zip.subarray(30, 30 + nameLen).toString('utf8')).toBe('CHU-World.html');
    const compStart = 30 + nameLen + extraLen;
    const inflated = zlib.inflateRawSync(zip.subarray(compStart, compStart + compSize));
    expect(inflated.equals(content)).toBe(true);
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
    expect(html).toContain('CHU-World.zip');
    expect(html).not.toContain('ghproxy.io');
    expect(html).not.toContain('ghfast.top');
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
});
