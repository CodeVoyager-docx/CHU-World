import { afterEach, expect, it, vi } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import { TRACKS } from '../../src/audio/musicCatalog.js';
import { AudioDirector, resolveScene, pickTrack } from '../../src/audio/audioDirector.js';

it('15 首原创曲目、文件、署名和体积一一对应', () => {
  const dir = new URL('../../public/music/', import.meta.url);
  expect(TRACKS).toHaveLength(15);
  expect(readdirSync(dir).sort()).toEqual(TRACKS.map((t) => t.file));
  let total = 0;
  for (const t of TRACKS) {
    expect([t.id, t.artist, t.title, t.license, t.credit, t.source, t.tags.length, t.gain].every(Boolean)).toBe(
      true,
    );
    total += statSync(new URL(t.file, dir)).size;
  }
  expect(total).toBeLessThanOrEqual(9_500_000);
});

it('按落座、飞行、车辆、游泳、室内、天气、活动、区域和游戏时钟排序', () => {
  const app = {
    player: { x: 425, y: 285, flying: true, swimming: true },
    seated: { mode: 'study' },
    vehicleKind: 'bike',
    indoor: { site: { id: 'D21B' } },
    weather: 'snow',
    activity: 'party',
    timeOfDay: 'dusk',
  };
  expect(resolveScene(app)).toBe('study');
  delete app.seated;
  expect(resolveScene(app)).toBe('flight');
  app.player.flying = false;
  expect(resolveScene(app)).toBe('ride');
  delete app.vehicleKind;
  expect(resolveScene(app)).toBe('swim');
  app.player.swimming = false;
  expect(resolveScene(app)).toBe('dorm');
  delete app.indoor;
  expect(resolveScene(app)).toBe('snow');
  delete app.weather;
  expect(resolveScene(app)).toBe('event');
  delete app.activity;
  expect(resolveScene(app)).toBe('market');
  for (const [x, y] of [
    [-714, -114],
    [730, 257],
  ])
    expect(resolveScene({ player: { x, y } })).toBe('sports');
  expect(resolveScene({ player: { x: -376, y: -137 } })).toBe('lake');
  expect(resolveScene({ indoor: { site: { id: 'B1202005693' } } })).toBe('indoor');
  app.player.x = 0;
  expect(resolveScene(app)).toBe('dusk');
  expect([359, 360, 1019, 1020, 1139, 1140, 1229, 1230].map((minutes) => resolveScene({ minutes }))).toEqual([
    'night',
    'day',
    'day',
    'sunset',
    'sunset',
    'dusk',
    'dusk',
    'night',
  ]);
  expect(pickTrack('ride', [], () => 0).tags).toContain('ride');
  const recent = TRACKS.filter((t) => t.tags.includes('ride')).map((t) => t.id);
  recent.push(TRACKS[0].id);
  expect(recent).not.toContain(pickTrack('ride', recent, () => 0).id);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const settle = () => new Promise((resolve) => setImmediate(resolve));
function setup() {
  const values = new Map(),
    live = new Set();
  vi.stubGlobal('document', {
    getElementById: (id) => (id.startsWith('embedded-music/') ? { textContent: 'AA==' } : null),
  });
  vi.stubGlobal('localStorage', { getItem: (k) => values.get(k), setItem: (k, v) => values.set(k, v) });
  class AudioContext {
    currentTime = 0;
    state = 'running';
    async resume() {
      this.state = 'running';
    }
    async suspend() {
      this.state = 'suspended';
    }
    decodeAudioData = vi.fn(async () => ({ duration: 100 }));
    createGain() {
      return {
        connect() {},
        disconnect() {},
        gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime: vi.fn() },
      };
    }
    createBufferSource() {
      return {
        connect() {},
        disconnect() {
          live.delete(this);
        },
        start() {
          live.add(this);
        },
        stop: vi.fn(),
      };
    }
  }
  vi.stubGlobal('window', { AudioContext });
  const app = { timeOfDay: 'day' };
  const fallback = {
    start() {
      this.playing = true;
    },
    stop() {
      this.playing = false;
    },
  };
  return { app, live, fallback, m: new AudioDirector(app, fallback) };
}
it('手势前不建音频环境，连点十次只播放最后选中的曲目并记忆', async () => {
  const { m, app, live } = setup();
  m.update();
  expect(m.ctx).toBeUndefined();
  m.unlock();
  await settle();
  m.set({ mode: 'manual', trackId: TRACKS[0].id, volume: 0.4 });
  for (let i = 0; i < 10; i++) m.skip(1);
  await settle();
  expect(live.size).toBe(1);
  expect(m.current.source.loop).toBe(true);
  expect(m.current.track).toBe(TRACKS[10]);
  app.weather = 'rain';
  m.ctx.currentTime = 90;
  m.update();
  m.ctx.currentTime = 100;
  m.update();
  expect(m.pending).toBeNull();
  m.set({ enabled: false });
  expect(live.size).toBe(0);
  const next = new AudioDirector(app);
  expect(next.prefs).toEqual({ enabled: false, mode: 'manual', trackId: TRACKS[10].id, volume: 0.4 });
  next.unlock();
  expect(next.ctx).toBeUndefined();
});

it('抖动不换曲，满 60 秒且场景稳定 8 秒后交叉淡化 3 秒，曲终留白', async () => {
  const { app, m } = setup();
  m.unlock();
  await settle();
  const original = m.current;
  function step(seconds, weather) {
    app.weather = weather;
    m.ctx.currentTime = seconds;
    m.update();
  }
  step(1, 'rain');
  step(59, 'rain');
  step(60, 'clear');
  step(61, 'snow');
  step(68, 'snow');
  expect(m.pending).toBeNull();
  step(69, 'snow');
  await settle();
  expect(m.current.track.tags).toContain('snow');
  expect(original.source.stop).toHaveBeenCalledWith(72);
  original.source.onended();
  m.current.source.onended();
  expect(m.nextAt).toBeGreaterThanOrEqual(75);
  expect(m.nextAt).toBeLessThanOrEqual(81);
  step(74, 'snow');
  expect(m.pending).toBeNull();
  step(81, 'snow');
  await settle();
  expect(m.current.track.id).not.toBe(original.track.id);
});

it('自习和网课降低音量，音效后恢复，暂停时保留播放进度', async () => {
  const { app, m } = setup();
  m.unlock();
  await settle();
  app.seated = { mode: 'study' };
  m.update();
  expect(m.volume()).toBeCloseTo(0.35 ** 2 * 0.6);
  app.seated.mode = 'course';
  m.update();
  expect(m.volume()).toBeCloseTo(0.35 ** 2 * 0.25);
  m.soften();
  expect(m.duck.gain.linearRampToValueAtTime.mock.calls).toEqual([
    [0.5, 0.03],
    [1, 1.2],
  ]);
  const source = m.current.source;
  vi.useFakeTimers();
  m.pause(true);
  vi.advanceTimersByTime(210);
  expect(m.ctx.state).toBe('suspended');
  m.pause(false);
  expect(m.ctx.state).toBe('running');
  expect(m.current.source).toBe(source);
});

it('连续失败三次停止加载，只有落座听歌才启用合成器', async () => {
  const { m, app, fallback } = setup();
  m.unlock();
  m.ctx.decodeAudioData.mockRejectedValue(new Error('decode'));
  await settle();
  expect(m.failures).toBe(3);
  expect(fallback.playing).toBeFalsy();
  app.seated = { mode: 'music' };
  m.update();
  m.unlock();
  expect(m.ctx.decodeAudioData).toHaveBeenCalledTimes(3);
  expect(fallback.playing).toBe(true);
  m.set({ enabled: false });
  expect(fallback.playing).toBe(false);
});
