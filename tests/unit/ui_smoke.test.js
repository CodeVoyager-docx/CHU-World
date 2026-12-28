import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

describe('CHU-World 1.0 极简 HCI 界面结构契约', () => {
  it('右上角精简为 4 键（大地图/拍照/反馈/设置），彻底移除航拍与旧遮挡白卡', () => {
    const navMatch = html.match(/<nav id="quick-nav"[\s\S]*?<\/nav>/);
    expect(navMatch).not.toBeNull();
    const btnMatches = navMatch[0].match(/<button\b/g) ?? [];
    expect(btnMatches).toHaveLength(4);
    expect([...navMatch[0].matchAll(/data-action="([^"]+)"/g)].map(m => m[1]))
      .toEqual(['map', 'photo', 'feedback', 'settings']);
    expect(html).not.toContain('directory-modal');
    for (const id of ['record-bar', 'feedback-preview']) {
      expect(html.indexOf('id="' + id + '"')).toBeGreaterThan(html.indexOf('id="toast-stack"'));
    }
    expect(html).not.toContain('id="aerial-hud"');
    expect(html).not.toContain('id="bike-hud"');
    expect(html).not.toContain('id="bottom-dock"');
    expect(html).not.toContain('data-action="aerial"');
  });

  it('底部仅保留一条超薄 PC 操作栏，内嵌第一人称 / 召唤 7MA / 回广场', () => {
    expect(html).toContain('id="pc-bar"');
    expect(html).toContain('data-action="firstperson"');
    expect(html).toContain('data-action="bike"');
    expect(html).toContain('data-action="home"');
  });

  it('设置面板统一收纳天气、时段、校园时钟、换装与主题', () => {
    expect(html).toContain('id="settings-time"');
    expect(html).toContain('id="settings-weather"');
    expect(html).toContain('id="settings-clock-slider"');
    expect(html).toContain('id="settings-outfit"');
    expect(html).toContain('id="settings-theme"');
  });

  it('CHU-World 2.0 设置页顺序为 新手指引（最顶部）-> Contributor -> 版本更新记录 -> 署名提示（最底部）', () => {
    expect(html).toContain('id="settings-guide-section"');
    expect(html).toContain('id="settings-version-badge"');
    expect(html).toContain('id="settings-changelog-section"');
    expect(html).toContain('id="settings-changelog-list"');
    expect(html).toContain('id="settings-contributors-section"');
    expect(html).toContain('id="settings-credits-section"');
    expect(html).toContain('长大小肥鱼');
    expect(html).toContain('1512496086');
    expect(html).toContain('Yuqi Lou');
    // 新手指引在最顶部，Contributor 在版本更新记录上方，署名与免责提示在最下面
    expect(html.indexOf('id="settings-guide-section"')).toBeLessThan(html.indexOf('id="settings-time"'));
    expect(html.indexOf('id="settings-contributors-section"')).toBeLessThan(html.indexOf('id="settings-changelog-section"'));
    expect(html.indexOf('id="settings-changelog-section"')).toBeLessThan(html.indexOf('id="settings-credits-section"'));
  });
});
