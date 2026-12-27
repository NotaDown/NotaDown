<p align="right">
  <a href="./README.md">English</a> · <a href="./README.zh-CN.md">简体中文</a> · <strong>繁體中文</strong>
</p>

<p align="center">
  <img src="design/logo/notadown-icon.svg" width="128" height="128" alt="NotaDown logo">
</p>

<h1 align="center">NotaDown</h1>

<p align="center"><em>一款離線優先、專注於無干擾書寫的 Markdown 編輯器。</em></p>

<p align="center">
  <a href="https://notadown.brookzhang.com">線上版</a> · <a href="https://github.com/NotaDown/NotaDown/releases/latest">下載</a>
</p>

<p align="center">
  <img src="docs/image/screenshot.png" alt="NotaDown 編輯器介面：資料夾工作區、多個分頁，以及即時排版的 Markdown 文件">
</p>

NotaDown 的書寫與排版共用同一個介面。格式、公式、圖表與圖片在輸入位置即時呈現，不需要原始碼與預覽分欄。所有內容都保存在本機磁碟。

## 功能

- 基於 Milkdown 的單介面所見即所得編輯，可透過區塊選單建立副本、上下移動或刪除，需要時也可切換為整篇原始碼模式。
- 資料夾工作區、多個分頁、拖曳移動、外部變更偵測、全域搜尋與文件大綱。
- 自動儲存、手動儲存、每個分頁的儲存狀態，以及靜默的本機版本歷史。
- 程式碼醒目提示、表格、工作清單、KaTeX 數學公式、Mermaid 圖表，以及經過清理的行內與區塊層級 HTML。
- 圖片可存放在文件旁邊的資源目錄、全域附件目錄，或直接嵌入文件。
- 四套預設主題、淺色與深色模式、自訂 CSS、可精確輸入的字級/行高、很窄/較窄/預設/較寬/全寬五檔內文寬度、緊湊/預設/寬鬆三檔介面密度與內文間距等外觀設定、專注模式與打字機模式。
- 匯出為獨立 HTML 或 PDF。
- 英文、簡體中文與繁體中文介面。
- 同一套程式碼提供網頁版與桌面版。
- 桌面端可在設定中選擇系統標題列或整合式標題列。
- 桌面版支援雙擊 Markdown 檔案開啟，也可將檔案拖入視窗。Windows 安裝程式可選擇關聯 `.md`、`.markdown`、`.mdown`、`.mkd` 中的哪些副檔名；Linux `.deb` 套件會註冊全部四種，macOS 在應用程式套件中宣告相同的類型。若這些副檔名已被其他編輯器占用，需在系統設定中將 NotaDown 設為預設應用程式。
- 桌面版可在啟動時檢查更新，發現新版本後在應用程式內提示，更新記錄在更新視窗中展示，在 Windows 與 Linux AppImage 上直接下載安裝。啟動檢查可在設定中關閉，也可隨時從說明選單手動檢查。
- 網頁版可安裝為 PWA，並從快取的應用程式外殼離線啟動。

## 環境需求

- Node.js 22 或更新版本
- pnpm 12

## 開發

```bash
pnpm install

# 網頁版
pnpm dev

# 桌面版（熱更新）
pnpm dev:desktop
```

網頁版與桌面版共用開發伺服器 `http://127.0.0.1:5813`。

型別檢查與測試：

```bash
pnpm typecheck
pnpm test
```

## 建置

```bash
# 網頁版建置（apps/web/dist）
pnpm build

# 桌面轉譯程序與未封裝應用程式（apps/desktop/release）
pnpm build:desktop

# 桌面安裝程式
pnpm package:desktop
```

## 專案結構

| 套件                  | 用途                              |
| ------------------- | ------------------------------- |
| `apps/web`          | Vue 3 應用程式外殼與編輯工作區             |
| `apps/desktop`      | Electron 主程序、預載橋接與封裝           |
| `packages/shared`   | 共用型別、設定、快速鍵與工具函式              |
| `packages/editor`   | Milkdown 編輯器、命令、公式、Mermaid 與樣式 |
| `packages/platform` | 網頁與桌面平台的抽象層                    |
| `packages/exporter` | 獨立 HTML 與 PDF 文件轉譯              |
| `packages/i18n`     | 多語言定義與語言偵測                      |

## 瀏覽器支援

資料夾工作區依賴 File System Access API，需要桌面端 Chromium 核心瀏覽器。其他瀏覽器仍可開啟單一檔案、在本機儲存草稿，並透過列印對話框匯出。桌面版沒有這些限制。

## 資料與隱私

NotaDown 不需要帳號，不收集遙測，也不使用遠端儲存。文件、設定與版本歷史都留在本機：網頁版儲存在瀏覽器的 IndexedDB 中，桌面版儲存在應用程式資料目錄中。文件中參照的遠端圖片會從原始位址載入。

## 授權條款

[MIT](./LICENSE)
