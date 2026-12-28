import { TRACKS } from './musicCatalog.js';
import { resolveTimePresetForMinutes, SPORTS_TRACKS } from '../world/constants.js';

export function resolveScene(app) {
  const { player = {}, indoor, weather, activity, seated } = app;
  if (seated) return seated.mode === 'music' ? 'cafe' : 'study';
  if (player.flying) return 'flight';
  if (app.vehicleKind || app.drivingShuttle) return 'ride';
  if (player.swimming) return 'swim';
  if (indoor) {
    const id = indoor.site?.id ?? '';
    if (/^FOOD|CAFE|LUCKIN/.test(id)) return 'cafe';
    if (id === 'GYM') return 'sports';
    if (id === 'HS2' || /^B12020056(?:49|5[023])$/.test(id)) return 'market';
    if (/^D\d/.test(id)) return 'dorm';
    if (/^LIB|^W[MXHT]/.test(id)) return 'study';
    return 'indoor';
  }
  if (weather === 'rain' || weather === 'snow') return weather;
  if (activity && activity !== 'daily') return activity === '1951' ? 'market' : 'event';
  const { x, y } = player;
  if ((x > 370 && x < 480 && y > 260 && y < 400) || (player.z < -2 && x < -1100)) return 'market';
  if (Math.hypot(x + 130, y + 114) < 52 || Math.hypot(x + 376, y + 137) < 68) return 'lake';
  if ((x < -960 && y > -210 && y < -90) || SPORTS_TRACKS.some((t) => Math.hypot(x - t.x, y - t.y) < 95))
    return 'sports';
  return app.timeOfDay ?? resolveTimePresetForMinutes(app.minutes ?? 0);
}

export function pickTrack(scene, recent = [], rng = Math.random) {
  const available = TRACKS.filter((t) => !recent.includes(t.id));
  const tagged = available.filter((t) => t.tags.includes(scene));
  const pool = tagged.length ? tagged : available.length ? available : TRACKS;
  return pool[Math.floor(rng() * pool.length)];
}

const KEY = 'CHU-World-bgm';
const byId = (id) => TRACKS.find((t) => t.id === id);
function preferences() {
  let p;
  try {
    p = JSON.parse(localStorage.getItem(KEY));
  } catch {}
  return {
    enabled: p?.enabled !== false,
    volume: Number.isFinite(p?.volume) ? Math.min(1, Math.max(0, p.volume)) : 0.35,
    mode: p?.mode === 'manual' ? 'manual' : 'auto',
    trackId: byId(p?.trackId)?.id ?? TRACKS[0].id,
  };
}

async function loadMusic(track, signal) {
  const path = 'music/' + track.file;
  const tag = document.getElementById('embedded-' + path);
  if (tag) {
    const raw = tag.textContent.trim();
    return (
      Uint8Array.fromBase64 ? Uint8Array.fromBase64(raw) : Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))
    ).buffer;
  }
  if (location.protocol === 'file:') throw Error('单文件缺少内嵌曲目');
  const response = await fetch('./' + path, { signal });
  if (!response.ok) throw Error('曲目不可用');
  return response.arrayBuffer();
}

function ramp(param, value, time, duration) {
  param.cancelScheduledValues(time);
  param.setValueAtTime(param.value, time);
  param.linearRampToValueAtTime(value, time + duration);
}

export class AudioDirector {
  constructor(app, fallback) {
    this.app = app;
    this.fallback = fallback;
    this.prefs = preferences();
    this.recent = [];
    this.scene = resolveScene(app);
    this.stableAt = 0;
    this.failures = 0;
  }

  get active() {
    return this.ctx && this.prefs.enabled && !this.paused && this.failures < 3;
  }

  unlock() {
    if (!this.prefs.enabled || this.paused || this.failures >= 3) return;
    try {
      if (!this.ctx) {
        const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
        this.master = ctx.createGain();
        this.duck = ctx.createGain();
        this.duck.connect(this.master);
        this.master.connect(ctx.destination);
        this.master.gain.value = this.volume();
        this.scene = resolveScene(this.app);
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      if (!this.current && !this.pending && !this.nextAt) this.play();
    } catch {
      this.failures = 3;
      this.refresh();
    }
  }

  volume() {
    const mode = this.app.seated?.mode;
    return this.prefs.volume ** 2 * (mode === 'study' ? 0.6 : mode === 'course' ? 0.25 : 1);
  }

  refresh() {
    // 只有真实曲目全部失败且正在落座听歌时才使用原有合成器。
    const fallback = this.prefs.enabled && !this.paused && this.failures >= 3 && this.app.seated?.mode === 'music';
    if (fallback && !this.fallback?.playing) this.fallback?.start();
    if (fallback && this.fallback?.masterGain) {
      ramp(this.fallback.masterGain.gain, this.volume(), this.fallback.ctx.currentTime, 0.05);
    }
    if (!fallback && this.fallback?.playing) this.fallback.stop();
    this.onChange?.();
  }

  set(patch) {
    Object.assign(this.prefs, patch);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.prefs));
    } catch {}
    if (!this.prefs.enabled) this.stop();
    else if (!this.ctx || patch.enabled) this.unlock();
    else if (patch.mode || patch.trackId) this.play();
    if (this.master && !this.paused) ramp(this.master.gain, this.volume(), this.ctx.currentTime, 0.08);
    this.refresh();
  }

  skip(direction) {
    const id = this.pending?.track.id ?? this.current?.track.id ?? this.prefs.trackId;
    const i = TRACKS.findIndex((t) => t.id === id);
    this.set({ mode: 'manual', trackId: TRACKS[(i + direction + TRACKS.length) % TRACKS.length].id });
  }

  stop() {
    this.pending?.abort();
    this.pending = null;
    this.nextAt = 0;
    for (const item of [this.current, this.outgoing])
      if (item) {
        item.source.onended = null;
        item.source.stop();
        item.source.disconnect();
        item.gain.disconnect();
      }
    this.current = this.outgoing = null;
  }

  async play(fade = false, retry = false) {
    if (!this.active) return;
    const scene = (this.scene = resolveScene(this.app));
    const manual = this.prefs.mode === 'manual';
    const track = manual && !retry ? byId(this.prefs.trackId) : pickTrack(scene, this.recent);
    this.nextAt = 0;
    // 手动切换时结束上一轮交叉淡化，避免同时保留三份音频。
    if (this.outgoing) this.stop();
    this.pending?.abort();
    const request = (this.pending = new AbortController());
    request.track = track;
    this.refresh();
    try {
      // 解码不能取消。等待上一个解码任务结束，只处理最后一次选曲。
      if (this.decoding) await this.decoding.catch(() => {});
      if (request.signal.aborted) return;
      const bytes = await loadMusic(track, request.signal);
      if (request.signal.aborted) return;
      const decoding = (this.decoding = this.ctx.decodeAudioData(bytes));
      let buffer;
      try {
        buffer = await decoding;
      } finally {
        this.decoding = null;
      }
      if (request.signal.aborted) return;
      const ctx = this.ctx,
        now = ctx.currentTime;
      const source = ctx.createBufferSource(),
        gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = manual;
      source.connect(gain);
      gain.connect(this.duck);
      const old = this.current;
      if (fade && old) {
        this.outgoing = old;
        old.source.onended = () => {
          old.source.disconnect();
          old.gain.disconnect();
          if (this.outgoing === old) this.outgoing = null;
        };
        ramp(old.gain.gain, 0, now, 3);
        old.source.stop(now + 3);
        gain.gain.value = 0;
        ramp(gain.gain, track.gain, now, 3);
      } else {
        this.pending = null;
        this.stop();
        gain.gain.value = track.gain;
      }
      source.onended = () => {
        if (this.current?.source !== source) return;
        source.disconnect();
        gain.disconnect();
        this.current = null;
        this.nextAt = ctx.currentTime + 6 + Math.random() * 6;
        this.refresh();
      };
      source.start();
      this.current = { source, gain, track, start: now, scene };
      this.pending = null;
      this.failures = 0;
      this.recent = [track.id, ...this.recent].slice(0, 3);
    } catch {
      if (request.signal.aborted) return;
      this.pending = null;
      this.recent = [track.id, ...this.recent].slice(0, 3);
      if (++this.failures < 3) return this.play(fade, true);
      this.stop();
    }
    this.refresh();
  }

  update() {
    if (this.seatMode !== this.app.seated?.mode) {
      this.seatMode = this.app.seated?.mode;
      if (this.active) ramp(this.master.gain, this.volume(), this.ctx.currentTime, 0.25);
      this.refresh();
    }
    if (!this.active || this.prefs.mode === 'manual') return;
    const now = this.ctx.currentTime,
      scene = resolveScene(this.app);
    if (scene !== this.scene) {
      this.scene = scene;
      this.stableAt = now;
    }
    if (this.pending) return;
    if (!this.current && this.nextAt && now >= this.nextAt) this.play();
    else if (
      this.current &&
      this.current.scene !== scene &&
      now - this.stableAt >= 8 &&
      now - this.current.start >= 60
    )
      this.play(true);
  }

  soften() {
    if (!this.active) return;
    const now = this.ctx.currentTime;
    ramp(this.duck.gain, 0.5, now, 0.03);
    this.duck.gain.setValueAtTime(0.5, now + 0.4);
    this.duck.gain.linearRampToValueAtTime(1, now + 1.2);
  }

  pause(value) {
    if (this.paused === value) return;
    this.paused = value;
    clearTimeout(this.suspendTimer);
    if (this.ctx) {
      ramp(this.master.gain, value ? 0 : this.volume(), this.ctx.currentTime, 0.18);
      if (value) this.suspendTimer = setTimeout(() => this.ctx.suspend().catch(() => {}), 200);
      else if (this.prefs.enabled) this.unlock();
    }
    this.refresh();
  }

  playback() {
    const clip = this.current;
    if (!clip)
      return this.fallback?.playing
        ? this.fallback.getPlaybackState()
        : {
            playing: false,
            trackTitle: this.prefs.enabled ? '等待播放' : '背景音乐已关闭',
            artist: '',
            progress: 0,
            elapsedSec: 0,
            levels: [],
          };
    const durationSec = clip.source.buffer.duration;
    const elapsedSec = (this.ctx.currentTime - clip.start) % durationSec;
    return {
      playing: !this.paused,
      trackTitle: clip.track.title,
      artist: clip.track.artist,
      durationSec,
      elapsedSec,
      progress: elapsedSec / durationSec,
      beatPhase: elapsedSec * 2.15,
      levels: Array.from({ length: 8 }, (_, i) => 0.5 + 0.38 * Math.sin(elapsedSec * 4 + i)),
    };
  }
}
