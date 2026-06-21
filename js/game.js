/**
 * 色彩征服 - Color Conquest
 * 核心玩法：Flood-It + 省份征服 + 每日挑战
 * 纯前端实现，零依赖
 */

// ==================== 配置 ====================
const CONFIG = {
  GRID_SIZE: 14,
  NUM_PROVINCES: 21,
  NUM_COLORS: 6,
  MAX_MOVES: 25,

  COLORS: [
    { name: '赤', hex: '#ff4757', rgb: '255,71,87' },
    { name: '橙', hex: '#ff7f50', rgb: '255,127,80' },
    { name: '黄', hex: '#ffd93d', rgb: '255,217,61' },
    { name: '绿', hex: '#2ed573', rgb: '46,213,115' },
    { name: '蓝', hex: '#4d96ff', rgb: '77,150,255' },
    { name: '紫', hex: '#a55eea', rgb: '165,94,234' },
  ],

  PROVINCE_NAMES: [
    '江南', '塞北', '中原', '西域', '岭南', '关东', '巴蜀',
    '齐鲁', '燕赵', '荆楚', '吴越', '闽南', '滇西', '黔中',
    '陇右', '朔方', '河西', '辽东', '淮南', '川西', '云岭',
  ],

  STAR_THRESHOLDS: {
    3: 0,
    2: 3,
    1: 6,
  },
};

// ==================== 工具函数 ====================

/** Mulberry32 伪随机数生成器 */
function createRNG(seed) {
  let s = seed | 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates 洗牌 */
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

/** 获取今日种子 */
function getDailySeed() {
  const now = new Date();
  const china = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return china.getUTCFullYear() * 10000 +
    (china.getUTCMonth() + 1) * 100 +
    china.getUTCDate();
}

/** 获取日期字符串 */
function getDateString() {
  const now = new Date();
  const china = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return `${china.getUTCFullYear()}-${String(china.getUTCMonth() + 1).padStart(2, '0')}-${String(china.getUTCDate()).padStart(2, '0')}`;
}

// ==================== 省份生成 ====================

function generateProvinces(size, numProvinces, rng) {
  const provinceGrid = Array.from({ length: size }, () => Array(size).fill(-1));
  const allCells = [];
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++)
      allCells.push([r, c]);

  shuffle(allCells, rng);

  // BFS 队列：每个省份从首都开始扩张
  const queue = [];
  for (let i = 0; i < numProvinces; i++) {
    const [r, c] = allCells[i];
    provinceGrid[r][c] = i;
    queue.push([r, c, i]);
  }

  // 多源 BFS
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  let head = 0;
  while (head < queue.length) {
    const [r, c, pid] = queue[head++];
    // 随机打乱方向，让省份形状更自然
    const shuffledDirs = [...dirs];
    shuffle(shuffledDirs, rng);
    for (const [dr, dc] of shuffledDirs) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size && provinceGrid[nr][nc] === -1) {
        provinceGrid[nr][nc] = pid;
        queue.push([nr, nc, pid]);
      }
    }
  }

  // 构建省份 → 单元格列表映射
  const provinces = Array.from({ length: numProvinces }, () => []);
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++)
      provinces[provinceGrid[r][c]].push(`${r},${c}`);

  return { provinceGrid, provinces };
}

// ==================== 游戏状态 ====================

const state = {
  grid: [],              // size × size, 值为颜色索引 0-5
  flooded: new Set(),    // 已染色单元格 "r,c"
  provinces: [],         // 省份列表，每个元素是 "r,c" 数组
  provinceGrid: [],      // size × size, 值为省份索引
  conquered: new Set(),  // 已征服省份索引集合
  moves: 0,
  maxMoves: CONFIG.MAX_MOVES,
  currentColor: 0,
  greedyMoves: 0,        // 贪心算法步数（用于星级评定）
  history: [],           // 撤销历史
  seed: 0,
  gameOver: false,
};

// ==================== 核心逻辑 ====================

function cellKey(r, c) { return `${r},${c}`; }

/** BFS 泛洪填充：从 flooded 区域出发，扩展到所有相邻同色格 */
function floodFill(grid, flooded, targetColor) {
  const size = grid.length;
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const queue = [];
  const visited = new Set(flooded);

  // 初始队列：flooded 区域的边界外相邻格
  for (const key of flooded) {
    const [r, c] = key.split(',').map(Number);
    for (const [dr, dc] of dirs) {
      const nr = r + dr, nc = c + dc;
      const nk = cellKey(nr, nc);
      if (nr >= 0 && nr < size && nc >= 0 && nc < size &&
        !visited.has(nk) && grid[nr][nc] === targetColor) {
        visited.add(nk);
        queue.push([nr, nc]);
      }
    }
  }

  // BFS 扩展
  let head = 0;
  while (head < queue.length) {
    const [r, c] = queue[head++];
    for (const [dr, dc] of dirs) {
      const nr = r + dr, nc = c + dc;
      const nk = cellKey(nr, nc);
      if (nr >= 0 && nr < size && nc >= 0 && nc < size &&
        !visited.has(nk) && grid[nr][nc] === targetColor) {
        visited.add(nk);
        queue.push([nr, nc]);
      }
    }
  }

  return visited;
}

/** 初始化 flooded 区域 */
function initFlooded(grid) {
  const size = grid.length;
  const startColor = grid[0][0];
  const flooded = new Set([cellKey(0, 0)]);
  return floodFill(grid, flooded, startColor);
}

/** 执行一步 */
function makeMove(colorIdx) {
  if (state.gameOver) return null;
  if (colorIdx === state.currentColor) return null;

  // 保存状态用于撤销
  saveHistory();

  const size = state.grid.length;
  const newFlooded = floodFill(state.grid, state.flooded, colorIdx);

  // 更新 flooded 区域的颜色
  for (const key of state.flooded) {
    const [r, c] = key.split(',').map(Number);
    state.grid[r][c] = colorIdx;
  }
  // 新扩展的格也更新颜色
  for (const key of newFlooded) {
    if (!state.flooded.has(key)) {
      const [r, c] = key.split(',').map(Number);
      state.grid[r][c] = colorIdx;
    }
  }

  const oldFlooded = new Set(state.flooded);
  state.flooded = newFlooded;
  state.currentColor = colorIdx;
  state.moves++;

  // 检查新征服的省份
  const newConquests = checkConquests();

  // 检查胜负
  if (state.flooded.size === size * size) {
    state.gameOver = true;
    return { result: 'win', newConquests, newCells: [...newFlooded].filter(k => !oldFlooded.has(k)) };
  }

  if (state.moves >= state.maxMoves) {
    state.gameOver = true;
    return { result: 'lose', newConquests, newCells: [...newFlooded].filter(k => !oldFlooded.has(k)) };
  }

  return { result: 'continue', newConquests, newCells: [...newFlooded].filter(k => !oldFlooded.has(k)) };
}

/** 检查新征服的省份 */
function checkConquests() {
  const newConquests = [];
  for (let i = 0; i < state.provinces.length; i++) {
    if (state.conquered.has(i)) continue;
    if (state.provinces[i].every(key => state.flooded.has(key))) {
      state.conquered.add(i);
      newConquests.push(i);
    }
  }
  return newConquests;
}

/** 保存状态用于撤销 */
function saveHistory() {
  state.history.push({
    grid: state.grid.map(row => [...row]),
    flooded: new Set(state.flooded),
    conquered: new Set(state.conquered),
    moves: state.moves,
    currentColor: state.currentColor,
  });
}

/** 撤销 */
function undo() {
  if (state.history.length === 0) return false;
  const prev = state.history.pop();
  state.grid = prev.grid;
  state.flooded = prev.flooded;
  state.conquered = prev.conquered;
  state.moves = prev.moves;
  state.currentColor = prev.currentColor;
  state.gameOver = false;
  return true;
}

/** 贪心算法估算最优步数 */
function estimateGreedy(grid, flooded, currentColor) {
  const size = grid.length;
  let f = new Set(flooded);
  let color = currentColor;
  let moves = 0;
  const totalCells = size * size;

  while (f.size < totalCells) {
    // 尝试每种颜色，选扩展最多的
    let bestColor = -1;
    let bestCount = 0;
    for (let c = 0; c < CONFIG.NUM_COLORS; c++) {
      if (c === color) continue;
      const newF = floodFill(grid, f, c);
      if (newF.size - f.size > bestCount) {
        bestCount = newF.size - f.size;
        bestColor = c;
      }
    }
    if (bestColor === -1) break; // 不应该发生

    // 应用这一步
    for (const key of f) {
      const [r, c] = key.split(',').map(Number);
      grid[r][c] = bestColor;
    }
    f = floodFill(grid, f, bestColor);
    color = bestColor;
    moves++;
  }

  return moves;
}

/** 获取提示：返回最佳颜色索引 */
function getHint() {
  let bestColor = -1;
  let bestCount = 0;
  for (let c = 0; c < CONFIG.NUM_COLORS; c++) {
    if (c === state.currentColor) continue;
    const newF = floodFill(state.grid, state.flooded, c);
    if (newF.size - state.flooded.size > bestCount) {
      bestCount = newF.size - state.flooded.size;
      bestColor = c;
    }
  }
  return bestColor;
}

/** 计算星级 */
function calculateStars() {
  const diff = state.moves - state.greedyMoves;
  if (diff <= CONFIG.STAR_THRESHOLDS[3]) return 3;
  if (diff <= CONFIG.STAR_THRESHOLDS[2]) return 2;
  return 1;
}

// ==================== 游戏初始化 ====================

function generatePuzzle(seed) {
  const rng = createRNG(seed);
  const size = CONFIG.GRID_SIZE;

  // 生成省份
  const { provinceGrid, provinces } = generateProvinces(size, CONFIG.NUM_PROVINCES, rng);

  // 生成颜色网格
  let grid;
  let flooded;
  let attempts = 0;
  do {
    grid = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => Math.floor(rng() * CONFIG.NUM_COLORS))
    );
    flooded = initFlooded(grid);
    attempts++;
    // 如果初始 flooded 区域太大（>15%），重新生成
  } while (flooded.size > size * size * 0.15 && attempts < 50);

  return { grid, flooded, provinceGrid, provinces };
}

function initGame() {
  const seed = getDailySeed();
  state.seed = seed;
  state.moves = 0;
  state.conquered = new Set();
  state.history = [];
  state.gameOver = false;

  const { grid, flooded, provinceGrid, provinces } = generatePuzzle(seed);
  state.grid = grid;
  state.flooded = flooded;
  state.provinceGrid = provinceGrid;
  state.provinces = provinces;
  state.currentColor = grid[0][0];

  // 计算贪心基线
  const gridCopy = grid.map(row => [...row]);
  const floodedCopy = new Set(flooded);
  state.greedyMoves = estimateGreedy(gridCopy, floodedCopy, state.currentColor);

  // 恢复（estimateGreedy 会修改 grid）
  state.grid = grid;
  state.flooded = flooded;

  // 初始检查：是否有省份一开始就被征服
  checkConquests();
}

// ==================== UI 渲染 ====================

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function renderGrid() {
  const gridEl = $('#gameGrid');
  const size = CONFIG.GRID_SIZE;
  gridEl.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
  gridEl.innerHTML = '';

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.row = r;
      cell.dataset.col = c;
      cell.style.backgroundColor = CONFIG.COLORS[state.grid[r][c]].hex;
      if (state.flooded.has(cellKey(r, c))) {
        cell.classList.add('conquered');
      }

      // 省份边界：检查四邻是否属于不同省份
      const pid = state.provinceGrid[r][c];
      const borders = [];
      if (r === 0 || state.provinceGrid[r - 1][c] !== pid) borders.push('top');
      if (r === size - 1 || state.provinceGrid[r + 1][c] !== pid) borders.push('bottom');
      if (c === 0 || state.provinceGrid[r][c - 1] !== pid) borders.push('left');
      if (c === size - 1 || state.provinceGrid[r][c + 1] !== pid) borders.push('right');

      if (borders.length > 0) {
        const borderColor = 'rgba(255,255,255,0.12)';
        for (const dir of borders) {
          cell.style.setProperty(`border-${dir}`, `1.5px solid ${borderColor}`);
        }
      }

      gridEl.appendChild(cell);
    }
  }
}

function updateCellAnimations(newCells, newConquests) {
  const gridEl = $('#gameGrid');
  const children = gridEl.children;
  const size = CONFIG.GRID_SIZE;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const idx = r * size + c;
      const cell = children[idx];
      cell.style.backgroundColor = CONFIG.COLORS[state.grid[r][c]].hex;
      if (state.flooded.has(cellKey(r, c))) {
        cell.classList.add('conquered');
      }
    }
  }

  for (const key of newCells) {
    const [r, c] = key.split(',').map(Number);
    const idx = r * size + c;
    if (children[idx]) {
      children[idx].classList.add('flooding');
      children[idx].addEventListener('animationend', function () {
        this.classList.remove('flooding');
      }, { once: true });
    }
  }

  for (const pid of newConquests) {
    for (const key of state.provinces[pid]) {
      const [r, c] = key.split(',').map(Number);
      const idx = r * size + c;
      if (children[idx]) {
        children[idx].classList.add('province-highlight');
        children[idx].addEventListener('animationend', function () {
          this.classList.remove('province-highlight');
        }, { once: true });
      }
    }
  }
}

function renderColorPicker() {
  const picker = $('#colorPicker');
  picker.innerHTML = '';

  CONFIG.COLORS.forEach((color, idx) => {
    const btn = document.createElement('button');
    btn.className = 'color-btn';
    btn.style.backgroundColor = color.hex;
    btn.dataset.colorIdx = idx;
    if (idx === state.currentColor) {
      btn.classList.add('same-as-current');
    }
    btn.innerHTML = `<span class="color-label">${color.name}</span>`;
    btn.addEventListener('click', () => onColorPick(idx));
    picker.appendChild(btn);
  });
}

function updateStats() {
  $('#moveCount').textContent = state.moves;
  $('#maxMoves').textContent = state.maxMoves;
  $('#conqueredCount').textContent = state.conquered.size;
  $('#totalProvinces').textContent = CONFIG.NUM_PROVINCES;

  const pct = (state.conquered.size / CONFIG.NUM_PROVINCES) * 100;
  $('#provinceBar').style.width = `${pct}%`;

  if (state.gameOver && state.flooded.size === CONFIG.GRID_SIZE * CONFIG.GRID_SIZE) {
    const stars = calculateStars();
    $('#starDisplay').textContent = '⭐'.repeat(stars);
    $('#shareBtn').style.display = 'flex';
  }

  $('#undoBtn').disabled = state.history.length === 0 || state.gameOver;
}

function showConquestToast(provinceIdx) {
  const toast = $('#conquestToast');
  const name = CONFIG.PROVINCE_NAMES[provinceIdx] || `新区`;
  const comboCount = state.conquered.size;
  let comboText = '';
  if (comboCount >= 15) comboText = ' 🔥势不可挡！';
  else if (comboCount >= 10) comboText = ' ⚡势如破竹！';
  else if (comboCount >= 5) comboText = ' ✨渐入佳境！';
  toast.textContent = `🏆 征服${name}！(${comboCount}/${CONFIG.NUM_PROVINCES})${comboText}`;
  toast.classList.remove('show');
  void toast.offsetWidth;
  toast.classList.add('show');

  // 粒子庆祝效果
  spawnParticles(provinceIdx);
}

/** 在征服省份的位置生成粒子 */
function spawnParticles(provinceIdx) {
  const gridEl = $('#gameGrid');
  const gridRect = gridEl.getBoundingClientRect();
  const cells = state.provinces[provinceIdx];
  if (!cells || cells.length === 0) return;

  // 取省份中心
  let sumR = 0, sumC = 0;
  for (const key of cells) {
    const [r, c] = key.split(',').map(Number);
    sumR += r; sumC += c;
  }
  const centerR = sumR / cells.length;
  const centerC = sumC / cells.length;
  const size = CONFIG.GRID_SIZE;
  const cellW = gridRect.width / size;
  const cellH = gridRect.height / size;

  const cx = gridRect.left + centerC * cellW + cellW / 2;
  const cy = gridRect.top + centerR * cellH + cellH / 2;

  const colors = ['#ffd93d', '#ff6b6b', '#4d96ff', '#2ed573', '#a55eea', '#ffffff'];
  for (let i = 0; i < 12; i++) {
    const particle = document.createElement('div');
    particle.className = 'particle';
    const angle = (Math.PI * 2 * i) / 12;
    const dist = 30 + Math.random() * 40;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    particle.style.cssText = `
      position: fixed;
      left: ${cx}px;
      top: ${cy}px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: ${colors[i % colors.length]};
      pointer-events: none;
      z-index: 200;
      --dx: ${dx}px;
      --dy: ${dy}px;
      animation: particleBurst 0.7s ease-out forwards;
    `;
    document.body.appendChild(particle);
    particle.addEventListener('animationend', () => particle.remove());
  }
}

function showWinModal() {
  const stars = calculateStars();
  $('#winStars').textContent = '⭐'.repeat(stars);
  $('#winMoves').textContent = state.moves;
  $('#winProvinces').textContent = `${state.conquered.size}/${CONFIG.NUM_PROVINCES}`;

  const hints = {
    3: '神之一手！你是今日的征服之王！👑',
    2: '非常出色！你的策略令人赞叹！🎯',
    1: '成功征服！明天继续挑战更高星级！💪',
  };
  $('#winHint').textContent = hints[stars] || '';

  $('#winModal').style.display = 'flex';
}

function showLoseModal() {
  $('#loseProvinces').textContent = `${state.conquered.size}/${CONFIG.NUM_PROVINCES}`;
  $('#loseModal').style.display = 'flex';
}

function renderHistory() {
  const list = $('#historyList');
  const history = getHistory();

  if (history.length === 0) {
    list.innerHTML = '<div class="history-item" style="justify-content:center;color:var(--text-dim)">还没有战绩，快来挑战吧！</div>';
    return;
  }

  list.innerHTML = history.slice(0, 14).map(h => `
    <div class="history-item">
      <span class="date">${h.date}</span>
      <span class="stars">${'⭐'.repeat(h.stars)}</span>
      <span class="moves">${h.moves}步 · ${h.provinces}省</span>
    </div>
  `).join('');
}

function refreshUI() {
  renderGrid();
  renderColorPicker();
  updateStats();
}

// ==================== 事件处理 ====================

let practiceMode = false;
let practiceSeed = 0;

function onColorPick(colorIdx) {
  if (state.gameOver) return;
  if (colorIdx === state.currentColor) return;

  const result = makeMove(colorIdx);
  if (!result) return;

  updateCellAnimations(result.newCells, result.newConquests);

  for (const pid of result.newConquests) {
    setTimeout(() => showConquestToast(pid), 300);
  }

  renderColorPicker();
  updateStats();

  if (result.result === 'win') {
    if (!practiceMode) {
      setTimeout(() => {
        showWinModal();
        saveResult(true);
        renderHistory();
        updateStats();
      }, 600);
    } else {
      setTimeout(() => {
        showPracticeWin();
        updateStats();
      }, 600);
    }
  } else if (result.result === 'lose') {
    if (!practiceMode) {
      setTimeout(() => {
        showLoseModal();
        saveResult(false);
        renderHistory();
        updateStats();
      }, 400);
    } else {
      setTimeout(() => {
        showPracticeLose();
        updateStats();
      }, 400);
    }
  }
}

function startPractice() {
  practiceMode = true;
  practiceSeed = (Math.random() * 2147483647) | 0;
  state.seed = practiceSeed;
  state.moves = 0;
  state.conquered = new Set();
  state.history = [];
  state.gameOver = false;

  const { grid, flooded, provinceGrid, provinces } = generatePuzzle(practiceSeed);
  state.grid = grid;
  state.flooded = flooded;
  state.provinceGrid = provinceGrid;
  state.provinces = provinces;
  state.currentColor = grid[0][0];

  const gridCopy = grid.map(row => [...row]);
  const floodedCopy = new Set(flooded);
  state.greedyMoves = estimateGreedy(gridCopy, floodedCopy, state.currentColor);
  state.grid = grid;
  state.flooded = flooded;

  checkConquests();
  $('#dayBadge').textContent = '#练习模式';
  $('#shareBtn').style.display = 'none';
  refreshUI();
}

function showPracticeWin() {
  const stars = calculateStars();
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal">
      <div class="modal-icon">🎯</div>
      <h2 class="modal-title">练习通关！</h2>
      <div class="modal-stars">${'⭐'.repeat(stars)}</div>
      <div class="modal-stats">
        <div class="modal-stat"><span class="label">使用步数</span><span class="value">${state.moves}</span></div>
        <div class="modal-stat"><span class="label">征服省份</span><span class="value">${state.conquered.size}/${CONFIG.NUM_PROVINCES}</span></div>
      </div>
      <p class="modal-hint">练习模式不计入战绩，继续加油！</p>
      <div class="modal-actions">
        <button class="btn btn-primary" id="practiceRetryBtn">🔄 再来一局</button>
        <button class="btn btn-secondary" id="practiceBackBtn">📅 返回每日挑战</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.querySelector('#practiceRetryBtn').addEventListener('click', () => { modal.remove(); startPractice(); });
  modal.querySelector('#practiceBackBtn').addEventListener('click', () => { modal.remove(); backToDaily(); });
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
}

function showPracticeLose() {
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal">
      <div class="modal-icon">💪</div>
      <h2 class="modal-title">步数用完了</h2>
      <div class="modal-stats">
        <div class="modal-stat"><span class="label">征服省份</span><span class="value">${state.conquered.size}/${CONFIG.NUM_PROVINCES}</span></div>
      </div>
      <p class="modal-hint">练习模式可以无限重来！</p>
      <div class="modal-actions">
        <button class="btn btn-primary" id="practiceRetryBtn">🔄 再来一局</button>
        <button class="btn btn-secondary" id="practiceBackBtn">📅 返回每日挑战</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.querySelector('#practiceRetryBtn').addEventListener('click', () => { modal.remove(); startPractice(); });
  modal.querySelector('#practiceBackBtn').addEventListener('click', () => { modal.remove(); backToDaily(); });
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
}

function backToDaily() {
  practiceMode = false;
  $('#dayBadge').textContent = '#今日挑战';
  startGame();
}

// ==================== 历史记录 ====================

const STORAGE_KEY = 'color_conquest_history';

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch { return []; }
}

function saveResult(won) {
  const history = getHistory();
  const today = getDateString();

  // 检查今天是否已有记录
  const existing = history.findIndex(h => h.date === today);
  const entry = {
    date: today,
    moves: state.moves,
    provinces: state.conquered.size,
    stars: won ? calculateStars() : 0,
    won,
    seed: state.seed,
  };

  if (existing >= 0) {
    // 保留更好的成绩
    if (entry.stars > history[existing].stars ||
      (entry.stars === history[existing].stars && entry.moves < history[existing].moves)) {
      history[existing] = entry;
    }
  } else {
    history.unshift(entry);
  }

  // 最多保留 30 条
  const trimmed = history.slice(0, 30);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
}

/** 检查今日是否已完成 */
function isTodayCompleted() {
  const history = getHistory();
  const today = getDateString();
  return history.find(h => h.date === today && h.won);
}

// ==================== 分享 ====================

function shareResult() {
  const stars = calculateStars();
  const starStr = '⭐'.repeat(stars);
  const text = `🌏 色彩征服 · 今日挑战\n${starStr}\n用了 ${state.moves} 步征服 ${state.conquered.size} 个省！\n快来挑战我吧！`;

  if (navigator.share) {
    navigator.share({
      title: '色彩征服 - 今日挑战',
      text,
      url: window.location.href,
    }).catch(() => { });
  } else {
    // 降级：复制到剪贴板
    navigator.clipboard.writeText(text).then(() => {
      const toast = $('#conquestToast');
      toast.textContent = '📋 已复制战绩，去分享吧！';
      toast.classList.remove('show');
      void toast.offsetWidth;
      toast.classList.add('show');
    }).catch(() => { });
  }
}

// ==================== 弹窗控制 ====================

function closeModals() {
  $$('.modal-overlay').forEach(m => m.style.display = 'none');
}

// ==================== 初始化 ====================

function startGame() {
  initGame();
  refreshUI();
  renderHistory();

  // 如果今日已完成，显示提示
  if (isTodayCompleted()) {
    const history = getHistory();
    const today = history.find(h => h.date === getDateString());
    if (today) {
      $('#starDisplay').textContent = '⭐'.repeat(today.stars);
    }
  }

  // 首次游戏显示帮助
  if (!localStorage.getItem('color_conquest_played')) {
    setTimeout(() => {
      $('#helpModal').style.display = 'flex';
      localStorage.setItem('color_conquest_played', '1');
    }, 500);
  }
}

// 事件绑定
document.addEventListener('DOMContentLoaded', () => {
  startGame();

  $('#undoBtn').addEventListener('click', () => {
    if (undo()) {
      refreshUI();
    }
  });

  $('#hintBtn').addEventListener('click', () => {
    if (state.gameOver) return;
    const hint = getHint();
    if (hint >= 0) {
      // 闪烁提示按钮
      const btns = $$('.color-btn');
      const target = btns[hint];
      if (target) {
        target.style.animation = 'none';
        void target.offsetWidth;
        target.style.animation = 'provinceGlow 0.8s ease-out 3';
        target.addEventListener('animationend', function () {
          this.style.animation = '';
        }, { once: true });
      }
    }
  });

  $('#shareBtn').addEventListener('click', shareResult);
  $('#practiceBtn').addEventListener('click', () => {
    if (practiceMode) {
      backToDaily();
    } else {
      startPractice();
    }
  });
  $('#winShareBtn').addEventListener('click', () => {
    closeModals();
    shareResult();
  });
  $('#winCloseBtn').addEventListener('click', closeModals);
  $('#loseCloseBtn').addEventListener('click', closeModals);
  $('#helpCloseBtn').addEventListener('click', closeModals);

  // 历史记录折叠
  $('#historyToggle').addEventListener('click', () => {
    const list = $('#historyList');
    const arrow = document.querySelector('.toggle-arrow');
    const isOpen = list.style.display !== 'none';
    list.style.display = isOpen ? 'none' : 'flex';
    arrow.classList.toggle('open', !isOpen);
  });

  // 键盘快捷键
  document.addEventListener('keydown', (e) => {
    if (state.gameOver) return;
    // 数字键 1-6 选择颜色
    if (e.key >= '1' && e.key <= '6') {
      const idx = parseInt(e.key) - 1;
      if (idx !== state.currentColor) {
        onColorPick(idx);
      }
    }
    // Ctrl+Z 撤销
    if (e.ctrlKey && e.key === 'z') {
      e.preventDefault();
      if (undo()) refreshUI();
    }
  });

  // 窗口大小变化时重新渲染
  window.addEventListener('resize', () => {
    renderGrid();
  });
});
