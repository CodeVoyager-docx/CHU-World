import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { getSpiderBadgeState } from '../../src/world/constants.js';
import { recordingOptions } from '../../src/ui/feedbackModal.js';

it.each([0, 3.799, 3.8, 3.801, 30, NaN, Infinity])('飞行入口 z = %s', z => {
  const player = { z, flying: true };
  const ready = [3.8, 3.801, 30].includes(z);
  expect(getSpiderBadgeState(player, false, false)).toBe(ready ? 'ready' : 'locked');
  expect(getSpiderBadgeState(player, true, false)).toBe('active');
  for (const active of [true, false]) {
    expect(getSpiderBadgeState(player, active, true)).toBe('hidden');
    expect(getSpiderBadgeState({ z, flying: false }, active, false)).toBe('hidden');
  }
});

it('录屏优先 VP9，其次 MP4 或浏览器默认编码', () => {
  const choose = types => recordingOptions({ isTypeSupported: value => types.includes(value) });
  expect(choose(['video/mp4', 'video/webm;codecs=vp9']).mimeType).toBe('video/webm;codecs=vp9');
  expect(choose(['video/mp4']).mimeType).toBe('video/mp4');
  expect(choose([])).toEqual({ videoBitsPerSecond: 1_800_000 });
});

it('已移除旧搜索弹窗调用，拍照不会被隐藏的引导拦截', () => {
  const main = readFileSync(new URL('../../src/main.js', import.meta.url), 'utf8');
  expect(main).not.toMatch(/\bdirectory\b/);
  expect(main).toContain("!app.photoHidden && !$('cursor-hint-banner').hidden");
});
