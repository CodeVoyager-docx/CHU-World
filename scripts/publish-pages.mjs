#!/usr/bin/env node
/**
 * 一键发布 dist/ 到 gh-pages 分支（GitHub Pages），不改动当前工作区与分支。
 * 用法：npm run deploy
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gitDir = path.join(root, '.git');
const distDir = path.join(root, 'dist');
const tempIndex = path.join(os.tmpdir(), `chu-pages-index-${process.pid}`);

const git = (args, env = {}) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, ...env },
  }).trim();

try {
  console.log('[pages] Building site...');
  execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });

  writeFileSync(path.join(distDir, '.nojekyll'), '');
  rmSync(tempIndex, { force: true });
  const env = { GIT_INDEX_FILE: tempIndex };

  git(['--git-dir', gitDir, '--work-tree', distDir, 'read-tree', '--empty'], env);
  git(['--git-dir', gitDir, '--work-tree', distDir, 'add', '-A'], env);
  const tree = git(['--git-dir', gitDir, 'write-tree'], env);

  let parent = '';
  try {
    parent = git(['rev-parse', '--verify', 'refs/remotes/origin/gh-pages']);
  } catch {
    // 首次发布时没有远端 gh-pages 分支
  }

  const commitArgs = ['--git-dir', gitDir, 'commit-tree', tree];
  if (parent) commitArgs.push('-p', parent);
  commitArgs.push('-m', 'Publish GitHub Pages');
  const commit = git(commitArgs);

  git(['--git-dir', gitDir, 'update-ref', 'refs/heads/gh-pages', commit]);
  console.log('[pages] Pushing gh-pages...');
  execFileSync('git', ['push', 'origin', 'gh-pages:gh-pages'], { cwd: root, stdio: 'inherit' });
  console.log('[pages] Done! https://codevoyager-docx.github.io/CHU-World/');
} finally {
  rmSync(tempIndex, { force: true });
}
