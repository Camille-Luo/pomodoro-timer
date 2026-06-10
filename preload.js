/**
 * 番茄钟 - preload 预加载脚本
 *
 * 安全桥接层：在渲染进程和主进程之间建立安全的 IPC 通信通道。
 * 使用 contextBridge 仅暴露必要的 API，不暴露完整的 Node.js 能力。
 */

const { contextBridge, ipcRenderer } = require('electron');

/**
 * 向渲染进程暴露安全的 API 接口
 * window.electron 命名空间下包含：
 * - minimize()  : 最小化窗口
 * - close()     : 关闭窗口
 * - notify()    : 发送系统通知
 */
contextBridge.exposeInMainWorld('electron', {
  // 发送"最小化窗口"消息到主进程
  minimize: () => ipcRenderer.send('window-minimize'),

  // 发送"关闭窗口"消息到主进程
  close: () => ipcRenderer.send('window-close'),

  // 发送系统通知，主进程会创建原生通知弹窗
  notify: (title, body) => ipcRenderer.send('show-notification', { title, body }),
});
