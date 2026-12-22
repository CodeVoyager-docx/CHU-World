import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildCampusIndex } from '../../src/world/campusIndex.js';
import { createCanvasContextStub, createFakeCanvas } from './testDoubles.js';
import { Hud } from '../../src/ui/hud.js';
import { FullMapModal } from '../../src/ui/fullMapModal.js';
import { DirectoryModal } from '../../src/ui/directoryModal.js';
import { SettingsModal } from '../../src/ui/settingsModal.js';
import { Minimap } from '../../src/ui/minimap.js';

const meta = JSON.parse(gunzipSync(readFileSync(new URL('../../public/assets/meta.json.gz', import.meta.url))).toString('utf8'));
const index = buildCampusIndex(meta);

class ClassList {
  constructor() { this.set = new Set(); }
  add(...names) { for (const n of names) this.set.add(n); }
  remove(...names) { for (const n of names) this.set.delete(n); }
  toggle(name, force) {
    if (force === undefined) force = !this.set.has(name);
    if (force) this.set.add(name); else this.set.delete(name);
    return force;
  }
  contains(name) { return this.set.has(name); }
}
class FakeElement {
  constructor(tag = 'div', id = '') {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.hidden = false;
    this.open = false;
    this.disabled = false;
    this.textContent = '';
    this.value = '';
    this.dataset = {};
    this.children = [];
    this.parentElement = null;
    this.classList = new ClassList();
    this.style = { setProperty(name, value) { this[name] = value; } };
  }
  addEventListener() {}
  removeEventListener() {}
  setAttribute() {}
  getAttribute() { return null; }
  appendChild(child) { child.parentElement = this; this.children.push(child); return child; }
  contains(child) { return child === this || this.children.includes(child); }
  querySelector() { return new FakeElement(); }
  querySelectorAll() { return []; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 900, height: 620 }; }
  focus() {}
  blur() {}
  select() {}
  scrollIntoView() {}
  set innerHTML(v) { this._innerHTML = v; }
  get innerHTML() { return this._innerHTML ?? ''; }
}
class FakeCanvas extends FakeElement {
  constructor(id = '') {
    super('canvas', id);
    this.width = 900; this.height = 620;
    this._ctx = createCanvasContextStub();
  }
  getContext() { return this._ctx; }
}
class FakeDocument {
  constructor() {
    this.body = new FakeElement('body');
    this.elements = new Map();
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
      const id = m[1];
      const isCanvas = id.includes('canvas');
      this.elements.set(id, isCanvas ? new FakeCanvas(id) : new FakeElement('div', id));
    }
    const bikeHud = this.elements.get('bike-hud');
    const speedDial = new FakeElement();
    const promptMain = new FakeElement();
    bikeHud.querySelector = sel => sel === '.speed-dial' ? speedDial : promptMain;
    const indoor = this.elements.get('indoor-hud');
    indoor.querySelector = () => new FakeElement();
    this.elements.get('fullmap-canvas').parentElement = new FakeElement();
    this.elements.get('minimap-canvas').parentElement = this.elements.get('minimap-card');
  }
  getElementById(id) { return this.elements.get(id) ?? null; }
  querySelector(sel) { return sel === 'meta[name="theme-color"]' ? new FakeElement() : null; }
  querySelectorAll() { return []; }
  createElement(tag) { return tag === 'canvas' ? new FakeCanvas() : new FakeElement(tag); }
  addEventListener() {}
}

let prevDocument, prevWindow, prevResize;
beforeAll(() => {
  prevDocument = globalThis.document;
  prevWindow = globalThis.window;
  prevResize = globalThis.ResizeObserver;
  globalThis.document = new FakeDocument();
  globalThis.window = { devicePixelRatio: 1, innerWidth: 1440, innerHeight: 900, location: { reload() {} } };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
});
afterAll(() => {
  globalThis.document = prevDocument;
  globalThis.window = prevWindow;
  globalThis.ResizeObserver = prevResize;
});

describe('HUD / 弹窗 / 小地图 DOM 装配冒烟测试', () => {
  it('Hud 初始化、进度、区域、骑行仪表、室内控制与穿搭切换不抛错', () => {
    const hud = new Hud({});
    hud.setProgress(0.5, '测试');
    hud.updateZone('逸夫图书馆附近');
    hud.setBikePrompt(true);
    hud.updateBikeHUD({ speed: 8, sprintEnergy: 0.7, boosting: true, braking: false });
    hud.setRiding(true, { speed: 8, sprintEnergy: 0.7 });
    hud.setAerialMode(true);
    hud.setIndoorMode(true, {
      buildingName: '明远教学楼A栋', kind: 'rooms', label: '合班教室',
      level: 2, levels: [1, 2, 3], room: 1, roomCount: 5, stopIndex: 0, stopCount: 0,
    });
    hud.renderOutfits('graduate');
    hud.setOutfit('casual');
    hud.setPhotoMode(true);
    hud.setFirstPerson('first');
    expect(hud.getJoystick()).toEqual({ x: 0, y: 0 });
    expect(globalThis.document.body.classList.contains('photo-mode')).toBe(true);
  });

  it('设置面板渲染四组选项并保持状态', () => {
    const settings = new SettingsModal({});
    settings.open({ time: 'night', activity: 'charity', quality: 'high', sensitivity: 1.2, theme: 'dark' });
    expect(settings.isOpen).toBe(true);
    expect(settings.state.time).toBe('night');
    settings.setState({ time: 'day' });
    expect(settings.state.time).toBe('day');
    settings.close();
    expect(settings.isOpen).toBe(false);
  });

  it('全屏大地图打开、筛选数据、站点与建筑卡片可渲染', () => {
    const map = new FullMapModal({ index });
    map.open();
    expect(map.isOpen).toBe(true);
    expect(map.getState().filter).toBe('all');
    map.selectSiteById('LIB');
    expect(map.getState().selected).toBe('LIB');
    map.close();
    expect(map.isOpen).toBe(false);
  });

  it('搜索目录初始/查询状态、结果选择与详情卡片可渲染', () => {
    const dir = new DirectoryModal({ index });
    dir.open({ query: '图书馆', autoFocus: false });
    expect(dir.isOpen).toBe(true);
    expect(dir.items.length).toBeGreaterThan(0);
    dir._selectItem(0);
    expect(dir.selectedIndex).toBe(0);
    dir.close();
    expect(dir.isOpen).toBe(false);
  });

  it('小地图模型设置与实时更新可绘制', () => {
    const canvas = new FakeCanvas();
    canvas.width = 288; canvas.height = 288;
    canvas.parentElement = new FakeElement();
    const mini = new Minimap(canvas, () => {});
    mini.setModel(index.getMapModel(), index.getMapModel().stations);
    expect(() => mini.update({ x: -3, y: 28, heading: 0 }, { yaw: 0 }, true)).not.toThrow();
  });
});
