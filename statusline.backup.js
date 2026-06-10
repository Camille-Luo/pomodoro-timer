#!/usr/bin/env node
/**
 * Claude Code 状态行脚本
 * 显示：当前目录 | 模型 | 上下文已用进度条
 *
 * 接收 stdin JSON，参考文档：
 * https://code.claude.com/docs/zh-CN/statusline
 */

const BAR_LENGTH = 10; // 进度条总格子数

/// 将百分比 (0-100) 渲染成可视进度条字符串
/// 例如 42% → ████░░░░░░  42%
function renderBar(usedPct) {
  const clamped = Math.max(0, Math.min(100, usedPct));
  const filled = Math.round((clamped / 100) * BAR_LENGTH);
  const empty = BAR_LENGTH - filled;
  const bar = '█'.repeat(filled) + '░'.repeat(empty);
  // 根据使用率选择颜色标记
  const marker = clamped >= 85 ? '🔴' : clamped >= 60 ? '🟡' : '🟢';
  return `${marker} ${bar}  ${clamped}%`;
}

// 读取 stdin 全部数据
let input = '';
process.stdin.on('data', (chunk) => { input += chunk; });
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input);

    // 1. 当前目录 — 只显示最后一级
    const cwd = data.cwd || data.workspace?.current_dir || '';
    const dirName = cwd.replace(/[/\\]+$/, '').split(/[/\\]+/).pop() || '~';

    // 2. 模型名称
    const model = data.model?.display_name || data.model?.id || process.env.ANTHROPIC_MODEL || 'unknown';

    // 3. 上下文已用进度条（根据 remaining_percentage 反算）
    const ctxRemaining = data.context_window?.remaining_percentage;
    let barDisplay = '🟡 ██░░░░░░░░  ?%';
    if (ctxRemaining !== null && ctxRemaining !== undefined) {
      const usedPct = 100 - Math.round(ctxRemaining);
      barDisplay = renderBar(usedPct);
    }

    // 输出状态行
    console.log(`📁 ${dirName} | 🤖 ${model} | 🧠 ${barDisplay}`);
  } catch (e) {
    // 解析失败时显示降级信息
    const dir = (process.cwd() || '').replace(/[/\\]+$/, '').split(/[/\\]+/).pop() || '~';
    const model = process.env.ANTHROPIC_MODEL || 'unknown';
    console.log(`📁 ${dir} | 🤖 ${model} | 🧠 🟡 ██░░░░░░░░  ?%`);
  }
});
