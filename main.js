/**
 * 番茄钟 - Electron 主进程
 *
 * 负责创建应用窗口、管理系统通知和窗口控制。
 * 通过 IPC (进程间通信) 与渲染进程交互。
 */

const { app, BrowserWindow, Notification, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// 主窗口引用，用于窗口控制
let mainWindow;

/**
 * 创建应用主窗口
 * - 无边框窗口 (frame: false)，由自定义标题栏控制
 * - 固定大小 420×620，不可缩放
 * - 启用上下文隔离 (contextIsolation) 提高安全性
 * - 通过 preload 脚本安全暴露 API 给渲染进程
 */
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 420,
    height: 620,
    resizable: false,         // 禁止缩放，保持布局
    frame: false,             // 无系统标题栏
    transparent: false,
    backgroundColor: '#1a1a2e',  // 深色背景，防止闪烁
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),  // 预加载脚本路径
      nodeIntegration: false,       // 禁用 Node 集成，提高安全性
      contextIsolation: true,       // 隔离上下文，防止注入攻击
    },
  });

  // 加载渲染进程的 HTML 页面
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

// 应用就绪时创建窗口
app.whenReady().then(createWindow);

// macOS: 关闭所有窗口不退出应用
// Windows/Linux: 直接退出
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// macOS: 点击 dock 图标重新创建窗口
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

/**
 * IPC 监听 - 显示系统通知
 * 由渲染进程通过 preload 桥接触发
 */
ipcMain.on('show-notification', (event, { title, body }) => {
  const notif = new Notification({
    title,
    body,
    silent: false,    // 播放系统通知声音
  });
  notif.show();
});

// IPC 监听 - 窗口最小化
ipcMain.on('window-minimize', () => mainWindow?.minimize());

// IPC 监听 - 关闭窗口
ipcMain.on('window-close', () => mainWindow?.close());
