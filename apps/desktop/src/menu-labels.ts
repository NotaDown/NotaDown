import type { LocalePreference } from '@notadown/shared'
import { localeFromLanguage } from '@notadown/shared'

export type MenuLocale = 'en-US' | 'zh-CN' | 'zh-TW'

export interface MenuLabels {
  file: string
  newFile: string
  openFile: string
  openFolder: string
  closeFolder: string
  save: string
  saveAs: string
  exportHtml: string
  exportPdf: string
  closeTab: string
  quit: string
  edit: string
  undo: string
  redo: string
  cut: string
  copy: string
  paste: string
  selectAll: string
  find: string
  view: string
  commandPalette: string
  quickOpen: string
  toggleSidebar: string
  files: string
  search: string
  outline: string
  history: string
  sourceMode: string
  focusMode: string
  typewriterMode: string
  toggleColorMode: string
  settings: string
  window: string
  help: string
  keyboardShortcuts: string
  checkForUpdates: string
  about: string
}

const EN: MenuLabels = {
  file: 'File',
  newFile: 'New',
  openFile: 'Open File…',
  openFolder: 'Open Folder…',
  closeFolder: 'Close Folder',
  save: 'Save',
  saveAs: 'Save As…',
  exportHtml: 'Export as HTML…',
  exportPdf: 'Export as PDF…',
  closeTab: 'Close Tab',
  quit: 'Quit',
  edit: 'Edit',
  undo: 'Undo',
  redo: 'Redo',
  cut: 'Cut',
  copy: 'Copy',
  paste: 'Paste',
  selectAll: 'Select All',
  find: 'Find',
  view: 'View',
  commandPalette: 'Command Palette…',
  quickOpen: 'Quick Open…',
  toggleSidebar: 'Toggle Sidebar',
  files: 'Files',
  search: 'Search',
  outline: 'Outline',
  history: 'History',
  sourceMode: 'Source Mode',
  focusMode: 'Focus Mode',
  typewriterMode: 'Typewriter Mode',
  toggleColorMode: 'Toggle Light / Dark',
  settings: 'Settings…',
  window: 'Window',
  help: 'Help',
  keyboardShortcuts: 'Keyboard Shortcuts',
  checkForUpdates: 'Check for Updates…',
  about: 'About NotaDown',
}

const ZH: MenuLabels = {
  file: '文件',
  newFile: '新建',
  openFile: '打开文件…',
  openFolder: '打开文件夹…',
  closeFolder: '关闭文件夹',
  save: '保存',
  saveAs: '另存为…',
  exportHtml: '导出为 HTML…',
  exportPdf: '导出为 PDF…',
  closeTab: '关闭标签页',
  quit: '退出',
  edit: '编辑',
  undo: '撤销',
  redo: '重做',
  cut: '剪切',
  copy: '复制',
  paste: '粘贴',
  selectAll: '全选',
  find: '查找',
  view: '视图',
  commandPalette: '命令面板…',
  quickOpen: '快速打开…',
  toggleSidebar: '切换侧边栏',
  files: '文件',
  search: '搜索',
  outline: '大纲',
  history: '历史',
  sourceMode: '源码模式',
  focusMode: '专注模式',
  typewriterMode: '打字机模式',
  toggleColorMode: '切换浅色 / 深色',
  settings: '设置…',
  window: '窗口',
  help: '帮助',
  keyboardShortcuts: '键盘快捷键',
  checkForUpdates: '检查更新…',
  about: '关于 NotaDown',
}

const TW: MenuLabels = {
  file: '檔案',
  newFile: '新增',
  openFile: '開啟檔案…',
  openFolder: '開啟資料夾…',
  closeFolder: '關閉資料夾',
  save: '儲存',
  saveAs: '另存新檔…',
  exportHtml: '匯出為 HTML…',
  exportPdf: '匯出為 PDF…',
  closeTab: '關閉分頁',
  quit: '結束',
  edit: '編輯',
  undo: '復原',
  redo: '重做',
  cut: '剪下',
  copy: '複製',
  paste: '貼上',
  selectAll: '全選',
  find: '尋找',
  view: '檢視',
  commandPalette: '命令面板…',
  quickOpen: '快速開啟…',
  toggleSidebar: '切換側邊欄',
  files: '檔案',
  search: '搜尋',
  outline: '大綱',
  history: '歷史',
  sourceMode: '原始碼模式',
  focusMode: '專注模式',
  typewriterMode: '打字機模式',
  toggleColorMode: '切換淺色 / 深色',
  settings: '設定…',
  window: '視窗',
  help: '說明',
  keyboardShortcuts: '鍵盤快速鍵',
  checkForUpdates: '檢查更新…',
  about: '關於 NotaDown',
}

export function menuLabels(locale: MenuLocale): MenuLabels {
  switch (locale) {
    case 'zh-CN':
      return ZH
    case 'zh-TW':
      return TW
    default:
      return EN
  }
}

export function resolveMenuLocale(
  preference: LocalePreference | undefined,
  systemLocale: string,
): MenuLocale {
  if (preference === 'en-US' || preference === 'zh-CN' || preference === 'zh-TW') return preference
  return localeFromLanguage(systemLocale)
}
