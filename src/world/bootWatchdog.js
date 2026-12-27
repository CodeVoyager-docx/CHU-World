/**
 * 启动阶段全局看门狗（仅联网模式启用）：
 * - L2 全局字节零增长停滞：所有在途请求合计连续 stallMs（默认 20s）无任何新字节/进度 → 触发超时
 * - L3 总加载时长上限：start() 后满 totalMs（默认 120s）仍未进入游戏 → 触发超时
 * 离线单文件（__CHU_EMBEDDED_LOADER__）或已就绪状态下自动停用，绝不误伤本地直开。
 */
export const GLOBAL_STALL_MS = 20000;
export const TOTAL_LOAD_TIMEOUT_MS = 120000;

export class BootWatchdog {
  constructor(options = {}) {
    this.onTimeout = typeof options.onTimeout === 'function' ? options.onTimeout : () => {};
    this.isOffline = typeof options.isOffline === 'function' ? options.isOffline : () => false;
    this.stallMs = Number.isFinite(options.stallMs) ? options.stallMs : GLOBAL_STALL_MS;
    this.totalMs = Number.isFinite(options.totalMs) ? options.totalMs : TOTAL_LOAD_TIMEOUT_MS;
    this._stallTimer = null;
    this._totalTimer = null;
    this._active = false;
  }

  start() {
    this.stop();
    if (this.isOffline()) return;
    this._active = true;
    this._armStallTimer();
    if (this.totalMs > 0) {
      this._totalTimer = setTimeout(() => {
        if (!this._active) return;
        if (this.isOffline()) { this.stop(); return; }
        this.stop();
        this.onTimeout('total');
      }, this.totalMs);
    }
  }

  _armStallTimer() {
    if (this._stallTimer) clearTimeout(this._stallTimer);
    if (this.stallMs <= 0) return;
    this._stallTimer = setTimeout(() => {
      if (!this._active) return;
      if (this.isOffline()) { this.stop(); return; }
      this.stop();
      this.onTimeout('stall');
    }, this.stallMs);
  }

  notifyActivity() {
    if (!this._active) return;
    this._armStallTimer();
  }

  stop() {
    this._active = false;
    if (this._stallTimer) { clearTimeout(this._stallTimer); this._stallTimer = null; }
    if (this._totalTimer) { clearTimeout(this._totalTimer); this._totalTimer = null; }
  }
}
