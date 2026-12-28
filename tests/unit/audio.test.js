import { expect, it, vi } from 'vitest';
import { playEffectTone } from '../../src/audio.js';

it('延时音效以同一基准时刻调度频率、音量和停止时间', () => {
  const param = () => ({ setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
  const osc = { frequency: param(), start: vi.fn(), stop: vi.fn(), connect: vi.fn() };
  const gain = { gain: param(), connect: vi.fn() };
  const ctx = { createOscillator: () => osc, createGain: () => gain, destination: {} };
  playEffectTone(ctx, 10, {
    type: 'sawtooth', freq: 72, sweep: [[168, 0.68]], start: 0.36, volume: 0.055, peak: 0.44, end: 0.72, stop: 0.74,
  });
  expect(osc.start).toHaveBeenCalledWith(10.36);
  expect(osc.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(168, 10.68);
  expect(gain.gain.exponentialRampToValueAtTime.mock.calls).toEqual([[0.055, 10.44], [0.001, 10.72]]);
  expect(osc.stop).toHaveBeenCalledWith(10.74);
  expect(osc.connect).toHaveBeenCalledWith(gain);
  expect(gain.connect).toHaveBeenCalledWith(ctx.destination);
});
