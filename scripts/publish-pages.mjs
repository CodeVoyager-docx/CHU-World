#!/usr/bin/env node
/**
 * 发布 dist/ 到 gh-pages 分支（GitHub Pages），不改动当前工作区与当前分支。
 * 用法：
 *   npm run deploy                     本地手动构建并以普通链式提交发布到 gh-pages
 *   node scripts/publish-pages.mjs --ci  CI 模式：复用已构建的 dist/（--no-build），orphan 单提交强推（历史不膨胀）
 *   附加参数：--dry-run 仅构建提交对象并打印结果，不更新 ref、不 push（用于本地预演验证）
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildAssetsCdnArtifacts } from './publish-assets-cdn.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gitDir = path.join(root, '.git');
const distDir = path.join(root, 'dist');
const tempIndex = path.join(os.tmpdir(), `chu-pages-index-${process.pid}`);

const flags = new Set(process.argv.slice(2));
const ciMode = flags.has('--ci');
const noBuild = ciMode || flags.has('--no-build');
const noCdn = ciMode || flags.has('--no-cdn');
const orphan = ciMode || flags.has('--orphan');
const dryRun = flags.has('--dry-run');

const git = (args, env = {}) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, ...env },
  }).trim();

const botEnv = ciMode
  ? {
      GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME || 'github-actions[bot]',
      GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL || 'github-actions[bot]@users.noreply.github.com',
      GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME || 'github-actions[bot]',
      GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL || 'github-actions[bot]@users.noreply.github.com',
    }
  : {};

try {
  if (!noBuild) {
    console.log('[pages] Building site...');
    execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
  } else {
    console.log('[pages] Reusing existing dist/ (--no-build)');
  }

  if (!noCdn) {
    buildAssetsCdnArtifacts({ pushBranch: !dryRun, repoRoot: root, distDir });
  }

  writeFileSync(path.join(distDir, '.nojekyll'), '');
  rmSync(tempIndex, { force: true });
  const env = { GIT_INDEX_FILE: tempIndex, ...botEnv };

  git(['--git-dir', gitDir, '--work-tree', distDir, 'read-tree', '--empty'], env);
  git(['--git-dir', gitDir, '--work-tree', distDir, 'add', '-A'], env);
  const tree = git(['--git-dir', gitDir, 'write-tree'], env);

  let parent = '';
  if (!orphan) {
    try {
      parent = git(['rev-parse', '--verify', 'refs/remotes/origin/gh-pages']);
    } catch {
      // 首次发布时没有远端 gh-pages 分支
    }
  }

  const commitArgs = ['--git-dir', gitDir, 'commit-tree', tree];
  if (parent) commitArgs.push('-p', parent);
  commitArgs.push('-m', `Publish GitHub Pages${process.env.GITHUB_SHA ? ` (${process.env.GITHUB_SHA.slice(0, 7)})` : ''}`);
  const commit = git(commitArgs, botEnv);

  if (orphan) {
    if (dryRun) {
      console.log(`[pages] Dry run OK: orphan commit=${commit} (未更新本地 ref，未 push)`);
    } else {
      console.log('[pages] Pushing orphan gh-pages (--force, 单提交历史)...');
      execFileSync('git', ['push', '--force', 'origin', `${commit}:refs/heads/gh-pages`], {
        cwd: root,
        stdio: 'inherit',
        env: { ...process.env, ...botEnv },
      });
    }
  } else if (dryRun) {
    console.log(`[pages] Dry run OK: commit=${commit} (未更新本地 ref，未 push)`);
  } else {
    git(['--git-dir', gitDir, 'update-ref', 'refs/heads/gh-pages', commit], botEnv);
    console.log('[pages] Pushing gh-pages...');
    execFileSync('git', ['push', 'origin', 'gh-pages:gh-pages'], { cwd: root, stdio: 'inherit' });
  }
  console.log('[pages] Done! https://codevoyager-docx.github.io/CHU-World/');
} finally {
  rmSync(tempIndex, { force: true });
}
