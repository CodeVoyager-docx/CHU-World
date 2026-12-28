import { defineConfig } from 'vite';
import { createRequire } from 'node:module';

// Windows 上超过 1 MiB 的 transform 会通过临时文件传输，文件被占用时会导致双击启动失败。
// 复用 Vite 自带的 esbuild，用 stdin 在内存中完成同一目标版本的压缩。
const windows = process.platform === 'win32';
const requireFromVite = createRequire(createRequire(import.meta.url).resolve('vite'));


export default defineConfig({
  base: './',
  plugins: windows ? [{
    name: 'windows-inline-build',
    apply: 'build',
    async renderChunk(contents) {
      const { outputFiles } = await requireFromVite('esbuild').build({
        stdin: { contents }, write: false, format: 'esm', target: 'es2022', minify: true,
      });
      return { code: outputFiles[0].text, map: null };
    },
  }] : [],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  build: {
    target: windows ? 'esnext' : 'es2022',
    minify: windows ? false : 'esbuild',
    cssMinify: 'esbuild',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.js'],
    reporters: ['default'],
  },
});
