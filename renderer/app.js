/**
 * 番茄钟 - 核心逻辑
 *
 * 功能：计时器控制、模式切换、任务管理、本地存储、设置面板。
 * 技术要点：
 * - 使用 SVG stroke-dashoffset 实现环形进度条动画
 * - 通过 Web Audio API 在计时完成时播放提示音
 * - 使用 Electron IPC 桥接原生系统通知
 * - localStorage 持久化任务列表和配置
 */

// ======================== 全局配置 ========================

/** 各模式默认时长（分钟） */
const TIMES = { pomodoro: 25, shortBreak: 5, longBreak: 15 };

/** SVG 圆环周长，用于计算进度偏移量 */
const CIRCUMFERENCE = 2 * Math.PI * 100; // 628.32

/** 应用运行状态 */
let state = {
  mode: 'pomodoro',      // 当前模式：pomodoro | shortBreak | longBreak
  timeLeft: TIMES.pomodoro * 60,  // 剩余秒数
  totalTime: TIMES.pomodoro * 60, // 总时长秒数（用于进度计算）
  isRunning: false,      // 计时器是否在运行
  timerId: null,         // setInterval 句柄
  pomodoros: 0,          // 已完成的番茄数
  tasks: [],             // 任务列表 [{ text, done }]
};

/** DOM 元素引用缓存，避免重复查询 */
const dom = {
  minutes:   document.getElementById('timer-minutes'),
  seconds:   document.getElementById('timer-seconds'),
  startBtn:  document.getElementById('btn-start'),
  resetBtn:  document.getElementById('btn-reset'),
  ring:      document.querySelector('.ring-progress'),
  modeBtns:  document.querySelectorAll('.mode-btn'),
  selector:  document.querySelector('.mode-selector'),
  taskInput: document.getElementById('task-input'),
  addBtn:    document.getElementById('btn-add-task'),
  taskList:  document.getElementById('task-list'),
  count:     document.getElementById('pomodoro-count'),
  settingsBtn: null,
  settingsPanel: document.getElementById('settings-panel'),
};

// ======================== 窗口控制 ========================

// 通过 preload 桥接调用 Electron 主进程的窗口操作方法
document.getElementById('btn-minimize').onclick = () => window.electron?.minimize();
document.getElementById('btn-close').onclick = () => window.electron?.close();

// ======================== 计时器核心 ========================

/**
 * 格式化秒数为 MM:SS 格式
 * @param {number} seconds - 总秒数
 * @returns {{ m: string, s: string }} 补零后的分和秒
 */
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return { m: String(m).padStart(2, '0'), s: String(s).padStart(2, '0') };
}

/**
 * 更新界面：数字显示 + 环形进度条
 * 进度环通过调整 stroke-dashoffset 实现：值越大环越少，归零时环满
 */
function updateDisplay() {
  const { m, s } = formatTime(state.timeLeft);
  dom.minutes.textContent = m;
  dom.seconds.textContent = s;

  const progress = 1 - state.timeLeft / state.totalTime;
  dom.ring.style.strokeDashoffset = CIRCUMFERENCE * (1 - progress);
}

/**
 * 每秒执行的计时钩子
 * 递减剩余时间、更新显示、到零时触发完成逻辑
 */
function tick() {
  if (!state.isRunning) return;
  state.timeLeft--;
  updateDisplay();

  if (state.timeLeft <= 0) {
    // 计时结束：停止计时器、触发完成回调
    clearInterval(state.timerId);
    state.isRunning = false;
    dom.startBtn.textContent = '开始';
    dom.startBtn.classList.remove('running');
    onTimerComplete();
  }
}

/**
 * 计时完成后的处理
 * - 播放提示音（Web Audio API 生成三段音阶）
 * - 发送系统通知
 * - 根据当前模式自动切换到下一模式并自动开始
 */
function onTimerComplete() {
  // === 播放提示音 ===
  // 使用 Web Audio API 生成 C5-E5-G5 三音和弦
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [523, 659, 784].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      gain.gain.value = 0.3;
      osc.start(ctx.currentTime + i * 0.2);
      osc.stop(ctx.currentTime + i * 0.5);
    });
  } catch (_) {} // 静默处理不支持 AudioContext 的情况

  // === 发送系统通知 ===
  const titles = {
    pomodoro: '专注完成！ 🎉',
    shortBreak: '短休结束，继续加油！',
    longBreak: '长休结束，重新开始！',
  };
  const msgs = {
    pomodoro: '休息一下吧～',
    shortBreak: '回到工作中！',
    longBreak: '开始新的一轮！',
  };
  window.electron?.notify(titles[state.mode], msgs[state.mode]);

  // === 模式自动切换 ===
  if (state.mode === 'pomodoro') {
    // 专注完成：番茄计数 +1
    state.pomodoros++;
    dom.count.textContent = `🍅 × ${state.pomodoros}`;
    // 每完成 4 个番茄钟进入长休息，否则短休息
    if (state.pomodoros % 4 === 0) {
      switchMode('longBreak');
    } else {
      switchMode('shortBreak');
    }
    autoStart();  // 休息模式自动开始
  } else {
    // 休息完成：回到专注模式
    switchMode('pomodoro');
    autoStart();
  }
}

/**
 * 自动开始计时（用于模式切换后的无缝衔接）
 */
function autoStart() {
  state.isRunning = true;
  dom.startBtn.textContent = '暂停';
  dom.startBtn.classList.add('running');
  state.timerId = setInterval(tick, 1000);
}

/**
 * 切换开始/暂停状态
 * 运行中暂停，暂停时继续
 */
function toggleTimer() {
  if (state.isRunning) {
    // 暂停
    clearInterval(state.timerId);
    state.isRunning = false;
    dom.startBtn.textContent = '继续';
    dom.startBtn.classList.remove('running');
  } else {
    // 继续
    state.isRunning = true;
    dom.startBtn.textContent = '暂停';
    dom.startBtn.classList.add('running');
    state.timerId = setInterval(tick, 1000);
  }
}

/**
 * 重置计时器：清空状态、回到当前模式的初始时长
 */
function resetTimer() {
  clearInterval(state.timerId);
  state.isRunning = false;
  state.timeLeft = state.totalTime;
  dom.startBtn.textContent = '开始';
  dom.startBtn.classList.remove('running');
  updateDisplay();
}

// ======================== 模式切换 ========================

/**
 * 切换到指定模式
 * @param {'pomodoro'|'shortBreak'|'longBreak'} mode - 目标模式
 * 重置计时状态、更新 UI 样式和进度环颜色
 */
function switchMode(mode) {
  clearInterval(state.timerId);
  state.isRunning = false;
  state.mode = mode;
  state.totalTime = TIMES[mode] * 60;
  state.timeLeft = state.totalTime;
  dom.startBtn.textContent = '开始';
  dom.startBtn.classList.remove('running');

  // 更新模式按钮的选中样式
  dom.modeBtns.forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  dom.selector.dataset.active = mode;

  // 更新进度环颜色：红(专注) / 绿(短休) / 蓝(长休)
  const colors = { pomodoro: '#e53e3e', shortBreak: '#38a169', longBreak: '#3182ce' };
  dom.ring.style.stroke = colors[mode];

  updateDisplay();
}

// 模式按钮点击事件：运行时切换需确认
dom.modeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (state.isRunning) {
      if (!confirm('计时器正在运行，切换模式将重置。确定吗？')) return;
    }
    switchMode(btn.dataset.mode);
  });
});

// ======================== 任务管理 ========================

/**
 * 渲染任务列表
 * 遍历 state.tasks，生成包含复选框、文字、删除按钮的 DOM
 */
function renderTasks() {
  dom.taskList.innerHTML = '';
  state.tasks.forEach((task, i) => {
    const li = document.createElement('li');
    li.className = 'task-item';

    // 自定义复选框
    const cb = document.createElement('span');
    cb.className = 'checkbox' + (task.done ? ' done' : '');
    cb.textContent = task.done ? '✓' : '';
    cb.onclick = () => {
      task.done = !task.done;   // 切换完成状态
      renderTasks();
      saveTasks();
    };

    // 任务文字
    const txt = document.createElement('span');
    txt.className = 'task-text' + (task.done ? ' done' : '');
    txt.textContent = task.text;

    // 删除按钮
    const del = document.createElement('button');
    del.className = 'delete-btn';
    del.textContent = '🗑';
    del.onclick = () => {
      state.tasks.splice(i, 1);  // 从数组中移除
      renderTasks();
      saveTasks();
    };

    li.append(cb, txt, del);
    dom.taskList.appendChild(li);
  });
}

/**
 * 添加新任务
 * 从输入框获取文字，创建任务对象加入列表
 */
function addTask() {
  const text = dom.taskInput.value.trim();
  if (!text) return;
  state.tasks.push({ text, done: false });
  dom.taskInput.value = '';      // 清空输入框
  renderTasks();
  saveTasks();
}

dom.addBtn.onclick = addTask;
dom.taskInput.addEventListener('keydown', e => { if (e.key === 'Enter') addTask(); });

// ======================== 本地存储 ========================
// 使用 localStorage 持久化任务列表、时间设置和番茄计数

/** 保存任务列表到本地存储 */
function saveTasks() {
  try {
    localStorage.setItem('pomodoro-tasks', JSON.stringify(state.tasks));
  } catch (_) {}
}

/** 从本地存储加载任务列表 */
function loadTasks() {
  try {
    const data = localStorage.getItem('pomodoro-tasks');
    if (data) state.tasks = JSON.parse(data);
  } catch (_) {}
}

/** 保存时间设置和番茄计数 */
function saveSettings() {
  localStorage.setItem('pomodoro-times', JSON.stringify(TIMES));
  localStorage.setItem('pomodoro-count', String(state.pomodoros));
}

/** 加载保存的时间设置 */
function loadSettings() {
  try {
    const data = localStorage.getItem('pomodoro-times');
    if (data) Object.assign(TIMES, JSON.parse(data));
    const c = localStorage.getItem('pomodoro-count');
    if (c) state.pomodoros = parseInt(c, 10) || 0;
  } catch (_) {}
}

// ======================== 设置面板 ========================

/**
 * 切换设置面板的显示/隐藏
 * 展开时同步各模式的时间输入框为当前配置值
 */
function toggleSettings() {
  const panel = dom.settingsPanel;
  const open = panel.classList.toggle('open');
  if (open) {
    document.getElementById('set-pomodoro').value = TIMES.pomodoro;
    document.getElementById('set-short').value = TIMES.shortBreak;
    document.getElementById('set-long').value = TIMES.longBreak;
  }
}

// 保存设置按钮：校验输入值、更新配置、保存、应用
document.getElementById('btn-save-settings').onclick = () => {
  const p = parseInt(document.getElementById('set-pomodoro').value, 10);
  const s = parseInt(document.getElementById('set-short').value, 10);
  const l = parseInt(document.getElementById('set-long').value, 10);
  if (!p || !s || !l || p < 1 || s < 1 || l < 1) {
    alert('请输入有效的分钟数（≥1）');
    return;
  }
  TIMES.pomodoro = p;
  TIMES.shortBreak = s;
  TIMES.longBreak = l;
  saveSettings();
  dom.settingsPanel.classList.remove('open');
  switchMode(state.mode);  // 以新设置重新开始当前模式
};

// 动态创建右下角的齿轮设置按钮
(() => {
  const btn = document.createElement('button');
  btn.id = 'btn-settings';
  btn.textContent = '⚙';
  btn.title = '设置';
  btn.onclick = toggleSettings;
  document.body.appendChild(btn);
})();

// ======================== 键盘快捷键 ========================

// 空格键：开始/暂停计时（排除输入框焦点状态）
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;  // 输入框中不拦截空格
  if (e.code === 'Space') { e.preventDefault(); toggleTimer(); }
});

// ======================== 事件绑定 ========================

dom.startBtn.addEventListener('click', toggleTimer);
dom.resetBtn.addEventListener('click', resetTimer);

// ======================== 初始化 ========================

loadSettings();    // 加载已保存的时间配置
loadTasks();       // 加载已保存的任务列表
switchMode('pomodoro');  // 默认进入专注模式
renderTasks();     // 渲染任务列表
dom.count.textContent = `🍅 × ${state.pomodoros}`;  // 显示已完成的番茄数
