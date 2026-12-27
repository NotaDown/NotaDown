# 發佈流程

[English](./release-process.md) | [简体中文](./release-process.zh-CN.md) | 繁體中文

1. 修改倉庫根目錄 [package.json](../package.json) 的 `version`。它是唯一被納入版本管理的版本號：網頁建置會將它注入 `__APP_VERSION__`，[apps/desktop/scripts/builder.mjs](../apps/desktop/scripts/builder.mjs) 在封裝時寫入桌面端資訊清單檔，安裝程式中介資料、`app.getVersion()` 與產物檔案名稱都取自這裡。各 workspace 套件不再自帶版本號。
2. 執行 `pnpm changelog`，由上一個發佈以來的 conventional commits 產生 `## v1.2.3` 小節並寫入 [CHANGELOG.md](../CHANGELOG.md)
3. `git add package.json CHANGELOG.md` → `git commit -m "chore: release v1.2.3"` → `git push`
4. `git tag v1.2.3` → `git push origin v1.2.3`，觸發 [release.yml](../.github/workflows/release.yml)：`validate` 校驗 tag 與根版本一致，`web` 與 `desktop` 在三個平台平行建置，`publish` 取 CHANGELOG.md 中對應的 `## v1.2.3` 小節，附加各平台下載連結（中國國內鏡像連結經由 EdgeOne 跳轉網域），然後建立 GitHub Release。正式版下 `web` 任務還會上傳一份 Pages 產物，Release 建立完成後由 `pages` 任務部署。
5. 開啟驗證。
6. 確認 `metadata` 任務把頻道檔案傳到了自建更新來源（正式版重新整理 `latest*.yml`，並把 `alpha*.yml` 指向最新的預發佈版；預發佈版只重新整理 `alpha*.yml`）。該任務失敗時在 Actions 裡單獨重跑它即可，見下節。
7. 正式版發佈後確認 `pages` 任務把網頁版部署上線了（預發佈版跳過）。該任務失敗時同樣在 Actions 裡單獨重跑它，見下節。

版本號帶連字號後綴的 tag（`v1.2.3-beta.1`、`v1.2.3-rc.1`）會把 Release 發佈為**預發佈版（pre-release）**；不帶後綴的 `v1.2.3` 發佈為正式版。根 `package.json` 寫入同一串值，後綴一併帶上。用戶端只有在目前安裝的是預發佈版本，或使用者在「設定 → 更新」中開啟「檢查 alpha 版本更新」時才會看到預發佈版。

| 用途 | 位址 |
| --- | --- |
| 儲存庫 | https://github.com/NotaDown/NotaDown |
| Releases | https://github.com/NotaDown/NotaDown/releases |
| 下載跳轉 | https://notadown-redirect.brookzhang.com/gh |
| 網頁版 | https://notadown.brookzhang.com |

Release 裡的中國國內鏡像連結統一走 EdgeOne 跳轉網域。鏡像目標設定在 [infra/edgeone-redirect/edgeone.json](../infra/edgeone-redirect/edgeone.json)，更換鏡像只需修改該檔案並重新部署 EdgeOne Pages 專案，已發佈的 Release 連結不受影響。

發佈產物（版本號以 `1.2.3` 為例）：

- `notadown-web.zip` — 靜態網頁建置，解壓即可部署
- `NotaDown.1.2.3-x64.exe` — Windows NSIS 安裝程式
- `NotaDown.1.2.3-x64.dmg` / `NotaDown.1.2.3-arm64.dmg` — macOS 磁碟映像
- `NotaDown.1.2.3-x86_64.AppImage` / `NotaDown.1.2.3-amd64.deb` — Linux

## 網頁版與 GitHub Pages

`pages` 任務把與 `notadown-web.zip` 同源的 `apps/web/dist` 建置部署到 https://notadown.brookzhang.com，只在正式版 tag 執行：預發佈版不會改動線上網站，線上始終等於最近的正式版。

一次性設定，位置在倉庫的 **Settings**：

- 發佈來源選 **GitHub Actions**。來源不是 GitHub Actions 時，`Configure Pages` 會回報 `Get Pages site failed`。
- 自訂網域填 `notadown.brookzhang.com`，並開啟 **Enforce HTTPS**。網域只保存在這一處設定裡：Actions 發佈的網站會忽略產物中的 `CNAME` 檔案，建置裡無需攜帶。
- DNS 加一條 `CNAME` 記錄 `notadown` → `notadown.github.io`。網域走 CDN（EdgeOne）時該記錄必須設為僅 DNS；被代理的記錄會終止在 CDN，到不了 Pages。
- **Settings → Environments → `github-pages` → Deployment branches**：選 **All workflows**，或新增一條類型為 **Tag**、模式為 `v*` 的規則。規則只涵蓋分支時，tag 觸發的執行會被拒絕：`Tag "v1.2.3" is not allowed to deploy to github-pages due to environment protection rules`。模式使用 glob 而非正規表示式，比對不帶 `refs/tags/` 前綴的 tag 名稱。

建置不寫死基礎路徑：[apps/web/vite.config.ts](../apps/web/vite.config.ts) 的 `base` 是相對路徑，同一份產物部署到專案頁 `notadown.github.io/NotaDown/` 也能正常存取。

部署失敗時在 Actions 裡選 "Re-run failed jobs" 只重跑 `pages` 任務，不會重新建置發行包；Pages 產物與本次執行的其他產物同生命週期，需在保留期內重跑。

## 自建更新中介資料來源

桌面端預設從 GitHub 讀取頻道檔案（`latest.yml`、`latest-linux.yml`、`alpha.yml`、`alpha-linux.yml`），檢查前先用 4 秒逾時探測 GitHub（electron-updater 自身的請求沒有短逾時）；無回應時改讀 `https://notadown-dl.brookzhang.com/updater/`（設定在 [project.config.json](../project.config.json)）。

每次發佈都會觸發 [release.yml](../.github/workflows/release.yml) 的 `metadata` 任務（`needs: publish`）：它執行 `node scripts/update-metadata.mjs --tag <tag>`，從 GitHub Release 拉取頻道檔案、校驗版本與 tag 一致、把安裝程式位址改寫成 GitHub 絕對位址，再用固定版本的 coscli 上傳到 COS 儲存桶 `notadown-1302260381` 的 `updater/` 前綴。正式版 tag 重新整理 `latest*.yml`，並把 `alpha*.yml` 指向最新的預發佈版；預發佈 tag 只重新整理 `alpha*.yml`，不改動正式版頻道。任務失敗時在 Actions 裡選 "Re-run failed jobs" 只重跑它，不會重新建置發行包；coscli 自身帶有退避重試。

需要兩個倉庫 secret：`TENCENTCLOUD_SECRET_ID`、`TENCENTCLOUD_SECRET_KEY`。子帳號附加預設策略 `QcloudCOSDataWriteOnly` 即可：任務關閉了 coscli 的儲存桶類型自動探測，不會呼叫 `HeadBucket`；要收窄資源範圍則改用自訂策略，只授予該儲存桶 `updater/*` 的 `cos:PutObject`。在本機用同一子帳號補傳時，coscli 設定需同樣設 `disableautofetchbuckettype: "true"`：

```bash
pnpm update-metadata                    # 取根 package.json 的版本，或 --tag v1.2.3
coscli cp update-metadata/latest.yml cos://notadown-1302260381/updater/latest.yml
coscli cp update-metadata/latest-linux.yml cos://notadown-1302260381/updater/latest-linux.yml
coscli cp update-metadata/alpha.yml cos://notadown-1302260381/updater/alpha.yml
coscli cp update-metadata/alpha-linux.yml cos://notadown-1302260381/updater/alpha-linux.yml
```

依指令碼實際產生的檔案上傳；沒有預發佈版時不會產生 alpha 檔案。

- 應用程式請求 `<base>/latest.yml`（Windows）與 `<base>/latest-linux.yml`（Linux AppImage）；開啟 alpha 更新檢查時改請求 `<base>/alpha.yml` 或 `<base>/alpha-linux.yml`。兩個頻道各自獨立，alpha 檔案缺失只會讓這次檢查失敗，不會用正式版的套件代替
- 校驗值來自自建來源，安裝程式位元組仍先走 GitHub，失敗時依序探測代理鏡像
- `latest*.yml` 只來自正式版，穩定版用戶端不會跳到預發佈版；`alpha*.yml` 只在開啟 alpha 檢查時讀取
- 預發佈版同樣由自建來源提供：`alpha*.yml` 始終指向最新的預發佈 Release
- 用戶端每次請求帶 `?noCache=<隨機值>`，CDN 保持預設的「參數參與快取」即可；若開了「過濾參數」，請給 `/updater/*` 設定很短的 TTL，否則會繼續回傳舊版本的頻道檔案

## 說明

- 目前版本的小節已存在時 `pnpm changelog` 會拒絕執行；需要重新產生請先刪掉該小節
- 產生起點取「最近一個既有小節又有 tag 的版本」，預發佈小節不會被當作起點，因此每個預發佈版與最終正式版都概括自上個正式版以來的全部變更
- tag 沒有對應小節時仍會發佈，正文退化為佔位說明
- 只有推送 `v*` tag 才會發佈。`workflow_dispatch` 手動執行只建置並上傳產物，既不發佈也不改動線上網站；它提供選用的 `tag` 輸入，讓手動建置同樣能執行版本校驗。
- 安裝程式未做程式碼簽章：CI 中關閉了 `CSC_IDENTITY_AUTO_DISCOVERY`，Windows 首次安裝會出現 SmartScreen 提示，macOS 建置不含公證。
- 封裝統一帶 `--publish never`，全部產物由 release 任務掛載，electron-builder 不會自行上傳到 GitHub。
