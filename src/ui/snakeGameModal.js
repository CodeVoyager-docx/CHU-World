/**
 * CHU-World Round 6 (U-21)：宿舍电脑内置贪吃蛇小游戏（原生 Canvas 2D 20×20 网格）。
 * - SnakeGameEngine 纯逻辑类独立可单测：下一拍转向队列防止同拍 180° 自杀、食物必刷空白格、localStorage try/catch
 * - SnakeGameModal 居中模态：纳入 anyModalOpen() 与 handleEscape()，关窗或切标签页立即清理定时器零泄漏
 */

const HIGH_SCORE_KEY = 'chu_world_snake_high_score_v1';

const DIRS = Object.freeze({
  up:    { x: 0, y: -1 },
  down:  { x: 0, y: 1 },
  left:  { x: -1, y: 0 },
  right: { x: 1, y: 0 },
});

function isOpposite(a, b) {
  return a.x + b.x === 0 && a.y + b.y === 0;
}

function readStoredHighScore() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(HIGH_SCORE_KEY) : null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function writeStoredHighScore(score) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HIGH_SCORE_KEY, String(Math.max(0, Math.floor(score))));
    }
  } catch {
    /* 隐私模式 / SecurityError 安全降级 */
  }
}

export class SnakeGameEngine {
  constructor(gridSize = 20, rng = Math.random) {
    this.gridSize = Math.max(8, Math.floor(gridSize));
    this.rng = rng;
    this.highScore = readStoredHighScore();
    this.reset();
  }

  reset() {
    const mid = Math.floor(this.gridSize / 2);
    this.snake = [
      { x: mid, y: mid },
      { x: mid - 1, y: mid },
      { x: mid - 2, y: mid },
    ];
    this.dir = DIRS.right;
    this.turnQueue = [];
    this.score = 0;
    this.gameOver = false;
    this.paused = false;
    this.food = this._spawnFood();
  }

  queueDirection(dirName) {
    const next = DIRS[dirName];
    if (!next || this.gameOver) return false;
    const lastPlanned = this.turnQueue.length ? this.turnQueue[this.turnQueue.length - 1] : this.dir;
    if ((next.x === lastPlanned.x && next.y === lastPlanned.y) || isOpposite(next, lastPlanned)) {
      return false;
    }
    if (this.turnQueue.length < 2) {
      this.turnQueue.push(next);
      return true;
    }
    return false;
  }

  _spawnFood() {
    const occupied = new Set(this.snake.map(s => `${s.x},${s.y}`));
    const empties = [];
    for (let y = 0; y < this.gridSize; y++) {
      for (let x = 0; x < this.gridSize; x++) {
        if (!occupied.has(`${x},${y}`)) empties.push({ x, y });
      }
    }
    if (!empties.length) return null;
    return empties[Math.floor(this.rng() * empties.length)];
  }

  step() {
    if (this.gameOver || this.paused) return { moved: false, ate: false, gameOver: this.gameOver };
    if (this.turnQueue.length) {
      const next = this.turnQueue.shift();
      if (!isOpposite(next, this.dir)) this.dir = next;
    }
    const head = this.snake[0];
    const nx = head.x + this.dir.x;
    const ny = head.y + this.dir.y;

    // 撞墙判定
    if (nx < 0 || ny < 0 || nx >= this.gridSize || ny >= this.gridSize) {
      this.gameOver = true;
      return { moved: false, ate: false, gameOver: true };
    }

    const willEat = Boolean(this.food && this.food.x === nx && this.food.y === ny);
    const bodyCheckLen = willEat ? this.snake.length : this.snake.length - 1;
    for (let i = 0; i < bodyCheckLen; i++) {
      if (this.snake[i].x === nx && this.snake[i].y === ny) {
        this.gameOver = true;
        return { moved: false, ate: false, gameOver: true };
      }
    }

    this.snake.unshift({ x: nx, y: ny });
    if (willEat) {
      this.score += 10;
      if (this.score > this.highScore) {
        this.highScore = this.score;
        writeStoredHighScore(this.highScore);
      }
      this.food = this._spawnFood();
      if (!this.food) this.gameOver = true;
      return { moved: true, ate: true, gameOver: this.gameOver };
    }
    this.snake.pop();
    return { moved: true, ate: false, gameOver: false };
  }
}

export class SnakeGameModal {
  constructor(rootEl, callbacks = {}) {
    this.root = rootEl;
    this.callbacks = callbacks;
    this.canvas = rootEl?.querySelector?.('#snake-canvas') ?? null;
    this.ctx = this.canvas?.getContext?.('2d') ?? null;
    this.scoreEl = rootEl?.querySelector?.('#snake-score') ?? null;
    this.highEl = rootEl?.querySelector?.('#snake-high') ?? null;
    this.statusEl = rootEl?.querySelector?.('#snake-status') ?? null;
    this.pauseBtn = rootEl?.querySelector?.('[data-snake-action="pause"]') ?? null;

    this.engine = new SnakeGameEngine(20);
    this.isOpen = false;
    this._timer = null;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onVisibilityChange = this._onVisibilityChange.bind(this);
    this._bindEvents();
  }

  _bindEvents() {
    if (!this.root) return;
    this.root.addEventListener('click', e => {
      if (e.target === this.root) {
        this.close();
        return;
      }
      const btn = e.target.closest?.('[data-snake-action]');
      if (!btn) return;
      const act = btn.dataset.snakeAction;
      if (act === 'close') this.close();
      else if (act === 'restart') this.restart();
      else if (act === 'pause') this.togglePause();
    });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }
  }

  _onVisibilityChange() {
    if (typeof document !== 'undefined' && document.hidden && this.isOpen) {
      this._stopLoop();
      if (!this.engine.gameOver) {
        this.engine.paused = true;
        this._syncHud();
      }
    }
  }

  _onKeyDown(e) {
    if (!this.isOpen) return;
    const map = {
      ArrowUp: 'up', KeyW: 'up',
      ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
    };
    if (map[e.code]) {
      e.preventDefault();
      e.stopPropagation();
      this.engine.queueDirection(map[e.code]);
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      if (this.engine.gameOver) this.restart();
      else this.togglePause();
      return;
    }
    if (e.code === 'KeyR') {
      e.preventDefault();
      e.stopPropagation();
      this.restart();
    }
  }

  _startLoop() {
    this._stopLoop();
    this._timer = setInterval(() => {
      if (!this.isOpen || this.engine.paused || this.engine.gameOver) return;
      this.engine.step();
      this._render();
      this._syncHud();
    }, 125);
  }

  _stopLoop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  _syncHud() {
    if (this.scoreEl) this.scoreEl.textContent = String(this.engine.score);
    if (this.highEl) this.highEl.textContent = String(this.engine.highScore);
    if (this.pauseBtn) this.pauseBtn.textContent = this.engine.paused ? '继续' : '暂停';
    if (this.statusEl) {
      if (this.engine.gameOver) {
        this.statusEl.textContent = `游戏结束！本局得分 ${this.engine.score} · 按 Space 或点「重开」再来一局`;
      } else if (this.engine.paused) {
        this.statusEl.textContent = '已暂停 · 按 Space 继续';
      } else {
        this.statusEl.textContent = 'WASD / 方向键操控 · Space 暂停 · Esc 关机回到书桌';
      }
    }
  }

  _render() {
    const ctx = this.ctx;
    const canvas = this.canvas;
    if (!ctx || !canvas) return;
    const n = this.engine.gridSize;
    const size = canvas.width;
    const cell = size / n;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    // 淡网格线
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let i = 1; i < n; i++) {
      const p = i * cell;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    }

    // 食物（亮橙苹）
    if (this.engine.food) {
      const fx = (this.engine.food.x + 0.5) * cell;
      const fy = (this.engine.food.y + 0.5) * cell;
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(fx, fy, cell * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }

    // 蛇身（头部亮青，尾渐变）
    for (let i = this.engine.snake.length - 1; i >= 0; i--) {
      const seg = this.engine.snake[i];
      ctx.fillStyle = i === 0 ? '#38bdf8' : (i % 2 === 0 ? '#22c55e' : '#16a34a');
      ctx.fillRect(seg.x * cell + 1.5, seg.y * cell + 1.5, cell - 3, cell - 3);
    }

    if (this.engine.gameOver) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 22px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GAME OVER', size / 2, size / 2 - 8);
      ctx.font = '500 13px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`得分 ${this.engine.score} · 按 Space 重来`, size / 2, size / 2 + 18);
    }
  }

  open() {
    if (!this.root) return;
    this.isOpen = true;
    this.root.hidden = false;
    this.engine.reset();
    this._render();
    this._syncHud();
    if (typeof window !== 'undefined') window.addEventListener('keydown', this._onKeyDown, true);
    this._startLoop();
    this.callbacks.onOpen?.();
  }

  restart() {
    this.engine.reset();
    this._render();
    this._syncHud();
    if (this.isOpen && !this._timer) this._startLoop();
  }

  togglePause() {
    if (this.engine.gameOver) return;
    this.engine.paused = !this.engine.paused;
    this._syncHud();
    if (!this.engine.paused && this.isOpen && !this._timer) this._startLoop();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this._stopLoop();
    if (this.root) this.root.hidden = true;
    if (typeof window !== 'undefined') window.removeEventListener('keydown', this._onKeyDown, true);
    this.callbacks.onClose?.();
  }

  dispose() {
    this.close();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
    }
  }
}
