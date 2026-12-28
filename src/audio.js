// 各系统独立持有和关闭上下文，避免一个系统销毁时中断其他声音。
export function ensureAudioContext(ctx) {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  const Ctx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  if (!Ctx) return null;
  try {
    return new Ctx();
  } catch {
    return null;
  }
}

// 时间参数均为相对基准时刻的秒数。sweep 的每项为 [目标频率 Hz, 到达时间]。
export function playEffectTone(ctx, baseTime, {
  type = 'sine', freq, sweep = [], lowpass, volume, start = 0, peak, end, stop,
}) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, baseTime + start);
  for (const [hz, at] of sweep) osc.frequency.exponentialRampToValueAtTime(hz, baseTime + at);
  gain.gain.setValueAtTime(0.001, baseTime + start);
  gain.gain.exponentialRampToValueAtTime(volume, baseTime + peak);
  gain.gain.exponentialRampToValueAtTime(0.001, baseTime + end);
  if (lowpass) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }
  gain.connect(ctx.destination);
  osc.start(baseTime + start);
  osc.stop(stop === undefined ? baseTime + end + 0.02 : baseTime + stop);
}
