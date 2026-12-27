# 發佈流程

[English](./release-process.md) | [简体中文](./release-process.zh-CN.md) | 繁體中文

1. 修改倉庫根目錄 [package.json](../package.json) 的 `version`。它是唯一被納入版本管理的版本號：網頁建置會將它注入 `__APP_VERSION__`，[apps/desktop/scripts/builder.mjs](../apps/desktop/scripts/builder.mjs) 在封裝時寫入桌面端資訊清單檔，安裝程式中介資料、`app.getVersion()` 與產物檔案名稱都取自這裡。各 workspace 套件不再自帶版本號。
2. 執行 `pnpm changelog`，由上一個發佈以來的 conventional commits 產生 `## v1.2.3` 小節並寫入 [CHANGELOG.md](../CHANGELOG.md)
3. `git add package.json CHANGELOG.md` → `git commit -m "chore: release v1.2.3"` → `git push`
4. `git tag v1.2.3` → `git push origin v1.2.3`，觸發 [release.yml](../.github/workflows/release.yml)：`validate` 校驗 tag 與根版本一致，`web` 與 `desktop-windows`、`desktop-macos`、`desktop-linux` 三個桌面任務平行建置，`publish` 取 CHANGELOG.md 中對應的 `## v1.2.3` 小節，附加各平台下載連結（中國國內鏡像連結經由 EdgeOne 跳轉網域），然後建立 GitHub Release。正式版下 `web` 任務還會上傳一份 Pages 產物，`pages` 任務只等 `web` 完成就立即部署，與桌面端封裝、Release 建立平行進行。
5. 開啟驗證。
6. 確認 `desktop-mirror-cnb` 任務在 `publish` 之前把安裝程式鏡像到了 CNB 第一梯隊更新來源。它失敗會攔住發佈，修好後在 Actions 裡重新執行失敗的任務即可，見下節。
7. 確認 `metadata` 任務把頻道檔案傳到了自建更新來源（正式版重新整理 `latest*.yml`，並把 `alpha*.yml` 指向最新的預發佈版；預發佈版只重新整理 `alpha*.yml`）。該任務失敗時在 Actions 裡單獨重跑它即可，見下節。
8. 正式版確認 `pages` 任務把網頁版部署上線了（它與桌面端封裝平行，不等待 Release；預發佈版跳過）。該任務失敗時同樣在 Actions 裡單獨重跑它，見下節。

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

它只依賴上傳 Pages 產物的 `web` 任務，因此 `web` 一完成就與桌面端封裝、Release 建立平行部署，不等待 `publish`。代價是：如果後續桌面建置或發佈失敗，線上網站已經切到新版本。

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
- 校驗值來自自建來源，安裝程式位元組先嘗試 GitHub 直連，失敗時依梯隊探測鏡像：第一梯隊是 CNB Release 鏡像，後面是 GitHub 代理鏡像（設定在 [project.config.json](../project.config.json) 的 `update.mirrors`）
- `latest*.yml` 只來自正式版，穩定版用戶端不會跳到預發佈版；`alpha*.yml` 只在開啟 alpha 檢查時讀取
- 預發佈版同樣由自建來源提供：`alpha*.yml` 始終指向最新的預發佈 Release
- 用戶端每次請求帶 `?noCache=<隨機值>`，CDN 保持預設的「參數參與快取」即可；若開了「過濾參數」，請給 `/updater/*` 設定很短的 TTL，否則會繼續回傳舊版本的頻道檔案

## CNB 更新鏡像（第一梯隊）

安裝程式位元組的嘗試順序固定：先 GitHub 直連，再依 [project.config.json](../project.config.json) 的 `update.mirrors` 梯隊依序探測。第一梯隊是 CNB Release 鏡像，後面的 GitHub 代理梯隊維持原本的備援路徑。頻道檔案仍只在 GitHub 與自建更新來源，用戶端校驗用的 sha512 仍來自這裡，CNB 只提供安裝程式位元組。

鏡像是一個公開的 CNB 倉庫：它的固定標籤 Release（預設 `update`，見 `update.mirrors` 裡 kind 為 `cnb` 的鏡像的 `tag`）裡，每個可更新安裝程式都按 GitHub 上的同名檔案存放（`NotaDown.1.2.3-x64.exe`、`NotaDown.1.2.3-x86_64.AppImage`）。用戶端只憑檔名組出位址；某個版本沒有鏡像時回傳 404，繼續探測下一梯隊。

發佈順序是安裝程式先就位、頻道檔案最後出現：`desktop-windows` 與 `desktop-linux` 建置完成後先跑 `desktop-mirror-cnb` 上傳並匿名複驗（不等待 macOS），`publish` 依賴 `desktop-mirror-cnb` 成功才建立 GitHub Release（它附帶的 `latest*.yml` 是用戶端能直連 GitHub 時讀到的更新來源），`metadata` 再重新整理 COS 上的頻道檔案。任何用戶端能看到新版本時，CNB 上都已經有同版本的安裝程式；`desktop-mirror-cnb` 失敗會攔住發佈，修好後在 Actions 裡重新執行失敗的任務即可，不會出現「收到更新但第一梯隊下載不到」的窗口。

一次性設定（cnb.cool 微信掃碼登入）：

1. 建立組織，再建一個**公開**的、只放 Release 附件的倉庫，例如 `<組織>/notadown-releases`，提交一個 README 讓預設分支存在。把 `組織/倉庫` 填進 [project.config.json](../project.config.json) 中 kind 為 `cnb` 的鏡像的 `repo`。
2. 個人設定 → 存取權杖 → 新建（<https://cnb.cool/profile/token/create>，注意網域是 `cnb.cool`）：
   - 名稱沿用 `notadown-releases-repo-access-token`
   - 使用範圍選「指定倉庫 → `notadown-releases`」
   - 權限同時勾 **repo-release 讀寫**與 **repo-code 讀寫**（首次建立 `update` 標籤算程式碼寫入，兩個都需要）
   - 用權杖存取 Git（HTTPS）時，Git Username 填 `cnb`，密碼填權杖
   - 權杖只在建立時顯示一次；只放進 GitHub 倉庫 secret `CNB_TOKEN` 或本機環境變數，不要寫進文件、提交或聊天記錄；懷疑洩露就到同一頁面刪除並重建，再更新 secret
3. 在 GitHub 倉庫加入 secret `CNB_TOKEN`。之後每次發佈，[release.yml](../.github/workflows/release.yml) 的 `desktop-mirror-cnb` 任務會在 `desktop-windows` 與 `desktop-linux` 建置完成後、`publish` 建立 Release 之前把安裝程式傳到 CNB。

已經發佈的舊版本（其 tag 的執行裡還沒有 `desktop-mirror-cnb` 任務）可在本機補傳：

```bash
export CNB_TOKEN='<權杖>'
pnpm publish:cnb -- --dir apps/desktop/release
```

指令碼會尋找或建立固定標籤的 Release（目標分支預設 `main`，可用 `--branch` 覆寫），逐一上傳安裝程式並設為永久保留（`ttl: 0`），同名同大小略過、大小變化覆寫，再不帶權杖按用戶端同樣的 `Range: bytes=0-0` 探測每個附件；全部通過後清理舊附件，只保留最新的正式版與最新的 alpha 版（以及本次補傳的版本）。臨時上傳位址不會列印到日誌。

- 只上傳 Windows exe 與 Linux AppImage；dmg、deb、blockmap 與網頁套件仍在 GitHub
- 每次發佈都會在上傳並匿名複驗新安裝程式後自動清理舊附件：只保留最新正式版和最新 alpha 版的安裝程式，其他舊版本刪除（刪除失敗只輸出 Actions warning，不會攔住發佈；非安裝程式附件不碰）。附件永久保留，計入物件儲存 100 GiB 免費額度；需要手動清理時可在 CNB Release 頁面刪除，或呼叫 `DELETE /{repo}/-/releases/{release_id}/assets/{asset_id}`
- 早於 CNB 鏡像的版本在 CNB 上沒有附件，用戶端會直接落到後續代理梯隊，無需補傳
- 上線前自測：`curl -sS -L -r 0-0 -D - -o /dev/null "https://cnb.cool/<組織>/<倉庫>/-/releases/download/update/NotaDown.1.2.3-x64.exe" | grep -i -E '^HTTP|content-range'` 應以 `206 Partial Content` 結束，`Content-Range` 的總位元組數等於安裝程式大小

## 說明

- 目前版本的小節已存在時 `pnpm changelog` 會拒絕執行；需要重新產生請先刪掉該小節
- 產生起點取「最近一個既有小節又有 tag 的版本」，預發佈小節不會被當作起點，因此每個預發佈版與最終正式版都概括自上個正式版以來的全部變更
- tag 沒有對應小節時仍會發佈，正文退化為佔位說明
- 只有推送 `v*` tag 才會發佈。`workflow_dispatch` 手動執行只建置並上傳產物，既不發佈也不改動線上網站；它提供選用的 `tag` 輸入，讓手動建置同樣能執行版本校驗。
- 安裝程式未做程式碼簽章：CI 中關閉了 `CSC_IDENTITY_AUTO_DISCOVERY`，Windows 首次安裝會出現 SmartScreen 提示，macOS 建置不含公證。
- 封裝統一帶 `--publish never`，全部產物由 release 任務掛載，electron-builder 不會自行上傳到 GitHub。
