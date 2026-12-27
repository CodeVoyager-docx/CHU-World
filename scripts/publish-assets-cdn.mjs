#!/usr/bin/env node
/**
 * 在线版多 CDN 静态资产分发构建器：
 * 1. 将 public/assets/（manifest.json + 68 项几何/贴图/着色器，总约 31 MB，单文件最大 ~5.6 MB）
 *    以单 commit orphan 分支 assets-cdn 强推，供 jsDelivr 国内可直连边缘节点按精确 commit SHA 永久强缓存拉取。
 * 2. 将多 CDN 源站配置注入 dist/index.html（在 build-single-html 之后执行，绝不污染离线单文件 CHU-World.html）。
 *
 * 用法：
 *   node scripts/publish-assets-cdn.mjs            推送 assets-cdn 分支并注入 dist/index.html
 *   node scripts/publish-assets-cdn.mjs --dry-run  仅本地构建 commit 对象并注入 dist/index.html（不 push）
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ASSET_CDN_REPO = 'CodeVoyager-docx/CHU-World';
export const ASSET_CDN_BRANCH = 'assets-cdn';
export const ASSET_CDN_HOSTS = [
  'https://gcore.jsdelivr.net/gh',
  'https://fastly.jsdelivr.net/gh',
  'https://testingcf.jsdelivr.net/gh',
];
export const CDN_SCRIPT_ID = 'chu-asset-cdn-config';
const MAX_JSDELIVR_FILE_BYTES = 19 * 1024 * 1024;

export function injectAssetCdnConfig(html, config) {
  const safeJson = JSON.stringify(config).replace(/</g, '\\u003c');
  const tag = `<script id="${CDN_SCRIPT_ID}">window.__CHU_ASSET_CDN__=${safeJson};</script>`;
  const existingRe = new RegExp(`<script\\s+id="${CDN_SCRIPT_ID}"[^>]*>[\\s\\S]*?<\\/script>`, 'i');
  if (existingRe.test(html)) {
    return html.replace(existingRe, () => tag);
  }
  if (html.includes('</head>')) {
    return html.replace('</head>', () => `    ${tag}\n  </head>`);
  }
  return `${tag}\n${html}`;
}

export function buildAssetsCdnArtifacts({
  pushBranch = true,
  repoRoot = root,
  distDir = path.join(repoRoot, 'dist'),
  assetsDir = path.join(repoRoot, 'public', 'assets'),
  repo = ASSET_CDN_REPO,
  cdns = ASSET_CDN_HOSTS,
} = {}) {
  const manifestPath = path.join(assetsDir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error('缺少 public/assets/manifest.json，请先执行 npm run extract-assets');
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const relList = ['manifest.json', ...(manifest.assets ?? [])];
  for (const rel of relList) {
    const abs = path.join(assetsDir, rel);
    if (!existsSync(abs)) throw new Error(`缺少静态资产：${rel}`);
    const size = statSync(abs).size;
    if (size > MAX_JSDELIVR_FILE_BYTES) {
      throw new Error(`资产 ${rel} 体积 ${(size / 1048576).toFixed(2)} MB 超过 jsDelivr 单文件安全线（19 MB）`);
    }
  }

  const gitDir = path.join(repoRoot, '.git');
  const tempIndex = path.join(os.tmpdir(), `chu-assets-cdn-index-${process.pid}-${Date.now()}`);
  const git = (args, env = {}) =>
    execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...process.env, ...env },
    }).trim();

  let commit;
  try {
    const env = {
      GIT_INDEX_FILE: tempIndex,
      GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME || 'github-actions[bot]',
      GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL || 'github-actions[bot]@users.noreply.github.com',
      GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME || 'github-actions[bot]',
      GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL || 'github-actions[bot]@users.noreply.github.com',
    };
    git(['--git-dir', gitDir, '--work-tree', assetsDir, 'read-tree', '--empty'], env);
    git(['--git-dir', gitDir, '--work-tree', assetsDir, 'add', '-A'], env);
    const tree = git(['--git-dir', gitDir, 'write-tree'], env);
    const shaTag = (manifest.source?.sha256 || '').slice(0, 12) || 'assets';
    commit = git(
      ['--git-dir', gitDir, 'commit-tree', tree, '-m', `Online assets CDN (${shaTag}, ${relList.length} files)`],
      env,
    );

    if (pushBranch) {
      execFileSync('git', ['push', '--force', 'origin', `${commit}:refs/heads/${ASSET_CDN_BRANCH}`], {
        cwd: repoRoot,
        stdio: 'inherit',
        env,
      });
      console.log(`[assets-cdn] 已强推 orphan 分支 ${ASSET_CDN_BRANCH} commit=${commit}`);
    } else {
      console.log(`[assets-cdn] Dry run：commit=${commit}（未推送远端）`);
    }
  } finally {
    rmSync(tempIndex, { force: true });
  }

  const config = {
    repo,
    commit,
    cdns: [...cdns],
  };

  const distIndexPath = path.join(distDir, 'index.html');
  if (existsSync(distIndexPath)) {
    const html = readFileSync(distIndexPath, 'utf8');
    const updated = injectAssetCdnConfig(html, config);
    writeFileSync(distIndexPath, updated, 'utf8');
    console.log(`[assets-cdn] 已注入多 CDN 配置到 ${path.relative(repoRoot, distIndexPath)}`);
  } else {
    console.warn(`[assets-cdn] 未找到 ${path.relative(repoRoot, distIndexPath)}，跳过 HTML 注入`);
  }

  return { commit, config };
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectEntry) {
  const dryRun = process.argv.includes('--dry-run');
  try {
    buildAssetsCdnArtifacts({ pushBranch: !dryRun });
  } catch (err) {
    console.error('[assets-cdn] 失败:', err?.message || err);
    process.exit(1);
  }
}
