# 发布流程

[English](./release-process.md) | 简体中文 | [繁體中文](./release-process.zh-TW.md)

1. 修改仓库根 [package.json](../package.json) 的 `version`。它是唯一被纳入版本管理的版本号：网页构建把它注入 `__APP_VERSION__`，[apps/desktop/scripts/builder.mjs](../apps/desktop/scripts/builder.mjs) 在打包时写入桌面端清单文件，安装包元数据、`app.getVersion()` 与产物文件名都取自这里。各 workspace 包不再自带版本号。
2. 执行 `pnpm changelog`，由上次发布以来的 conventional commits 生成 `## v1.2.3` 小节并写入 [CHANGELOG.md](../CHANGELOG.md)
3. `git add package.json CHANGELOG.md` → `git commit -m "chore: release v1.2.3"` → `git push`
4. `git tag v1.2.3` → `git push origin v1.2.3`，触发 [release.yml](../.github/workflows/release.yml)：`validate` 校验 tag 与根版本一致，`web` 与 `desktop-windows`、`desktop-macos`、`desktop-linux` 三个桌面任务并行构建，`publish` 取 CHANGELOG.md 中对应的 `## v1.2.3` 小节，追加各平台下载链接（国内镜像链接经由 EdgeOne 跳转域名），然后创建 GitHub Release。正式版下 `web` 任务还会上传一份 Pages 产物，`pages` 任务只等 `web` 完成就立即部署，与桌面端打包、Release 创建并行进行。
5. 打开验证。
6. 确认 `desktop-mirror-cnb` 任务在 `publish` 之前把安装包镜像到了 CNB 第一梯队更新源。它失败会拦住发布，修好后在 Actions 里重新运行失败的任务即可，见下节。
7. 确认 `metadata` 任务把频道文件传到了自建更新源（正式版刷新 `latest*.yml`，并把 `alpha*.yml` 指向最新的预发布版；预发布版只刷新 `alpha*.yml`）。该任务失败时在 Actions 里单独重跑它即可，见下节。
8. 正式版确认 `pages` 任务把网页版部署上线了（它与桌面端打包并行，不等待 Release；预发布版跳过）。该任务失败时同样在 Actions 里单独重跑它，见下节。

版本号带连字符后缀的 tag（`v1.2.3-beta.1`、`v1.2.3-rc.1`）会把 Release 发布为**预发布版（pre-release）**；不带后缀的 `v1.2.3` 发布为正式版。根 `package.json` 写同一串值，后缀一并带上。客户端只有在当前安装的是预发布版本，或用户在“设置 → 更新”中打开“检查 alpha 版本更新”时才会看到预发布版。

| 用途 | 地址 |
| --- | --- |
| 仓库 | https://github.com/NotaDown/NotaDown |
| Releases | https://github.com/NotaDown/NotaDown/releases |
| 下载跳转 | https://notadown-redirect.brookzhang.com/gh |
| 网页版 | https://notadown.brookzhang.com |

Release 里的国内镜像链接统一走 EdgeOne 跳转域名。镜像目标配置在 [infra/edgeone-redirect/edgeone.json](../infra/edgeone-redirect/edgeone.json)，换镜像只需修改该文件并重新部署 EdgeOne Pages 项目，已发布的 Release 链接不受影响。

发布产物（版本号以 `1.2.3` 为例）：

- `notadown-web.zip` — 静态网页构建，解压即可部署
- `NotaDown.1.2.3-x64.exe` — Windows NSIS 安装包
- `NotaDown.1.2.3-x64.dmg` / `NotaDown.1.2.3-arm64.dmg` — macOS 镜像
- `NotaDown.1.2.3-x86_64.AppImage` / `NotaDown.1.2.3-amd64.deb` — Linux

## 网页版与 GitHub Pages

`pages` 任务把与 `notadown-web.zip` 同源的 `apps/web/dist` 构建部署到 https://notadown.brookzhang.com，只在正式版 tag 运行：预发布版不会改动线上站点，线上始终等于最近的正式版。

它只依赖上传 Pages 产物的 `web` 任务，因此 `web` 一完成就与桌面端打包、Release 创建并行部署，不等待 `publish`。代价是：如果后续桌面构建或发布失败，线上站点已经切到新版本。

一次性配置，位置在仓库的 **Settings**：

- 发布源选 **GitHub Actions**。源不是 GitHub Actions 时，`Configure Pages` 会报 `Get Pages site failed`。
- 自定义域名填 `notadown.brookzhang.com`，并开启 **Enforce HTTPS**。域名只保存在这一处设置里：Actions 发布的站点会忽略产物中的 `CNAME` 文件，构建里无需携带。
- DNS 加一条 `CNAME` 记录 `notadown` → `notadown.github.io`。域名走 CDN（EdgeOne）时该记录必须设为仅 DNS；被代理的记录会终止在 CDN，到不了 Pages。
- **Settings → Environments → `github-pages` → Deployment branches**：选 **All workflows**，或添加一条类型为 **Tag**、模式为 `v*` 的规则。规则只覆盖分支时，tag 触发的运行会被拒：`Tag "v1.2.3" is not allowed to deploy to github-pages due to environment protection rules`。模式用 glob 而非正则，匹配不带 `refs/tags/` 前缀的 tag 名。

构建不写死基础路径：[apps/web/vite.config.ts](../apps/web/vite.config.ts) 的 `base` 是相对路径，同一份产物部署到项目页 `notadown.github.io/NotaDown/` 也能正常访问。

部署失败时在 Actions 里选 "Re-run failed jobs" 只重跑 `pages` 任务，不会重建发行包；Pages 产物与本次运行的其他产物同生命周期，需在保留期内重跑。

## 自建更新元数据源

桌面端默认从 GitHub 读取频道文件（`latest.yml`、`latest-linux.yml`、`alpha.yml`、`alpha-linux.yml`），检查前先用 4 秒超时探测 GitHub（electron-updater 自身的请求没有短超时）；无响应时改读 `https://notadown-dl.brookzhang.com/updater/`（配置在 [project.config.json](../project.config.json)）。

每次发布都会触发 [release.yml](../.github/workflows/release.yml) 的 `metadata` 任务（`needs: publish`）：它运行 `node scripts/update-metadata.mjs --tag <tag>`，从 GitHub Release 拉取频道文件、校验版本与 tag 一致、把安装包地址改写成 GitHub 绝对地址，再用固定版本的 coscli 上传到 COS 桶 `notadown-1302260381` 的 `updater/` 前缀。正式版 tag 刷新 `latest*.yml`，并把 `alpha*.yml` 指向最新的预发布版；预发布 tag 只刷新 `alpha*.yml`，不改动正式版频道。任务失败时在 Actions 里选 "Re-run failed jobs" 只重跑它，不会重建发行包；coscli 自身带退避重试。

需要两个仓库 secret：`TENCENTCLOUD_SECRET_ID`、`TENCENTCLOUD_SECRET_KEY`。子账号附加预设策略 `QcloudCOSDataWriteOnly` 即可：任务关闭了 coscli 的桶类型自动探测，不会调用 `HeadBucket`；要收窄资源范围则改用自定义策略，只授该桶 `updater/*` 的 `cos:PutObject`。本地用同一子账号补传时，coscli 配置需同样设 `disableautofetchbuckettype: "true"`：

```bash
pnpm update-metadata                    # 取根 package.json 的版本，或 --tag v1.2.3
coscli cp update-metadata/latest.yml cos://notadown-1302260381/updater/latest.yml
coscli cp update-metadata/latest-linux.yml cos://notadown-1302260381/updater/latest-linux.yml
coscli cp update-metadata/alpha.yml cos://notadown-1302260381/updater/alpha.yml
coscli cp update-metadata/alpha-linux.yml cos://notadown-1302260381/updater/alpha-linux.yml
```

按脚本实际生成的文件上传；没有预发布版时不会生成 alpha 文件。

- 应用请求 `<base>/latest.yml`（Windows）与 `<base>/latest-linux.yml`（Linux AppImage）；开启 alpha 更新检查时改请求 `<base>/alpha.yml` 或 `<base>/alpha-linux.yml`。两个频道各自独立，alpha 文件缺失只会让这次检查失败，不会用正式版的包代替
- 校验值来自自建源，安装包字节先尝试 GitHub 直连，失败时按梯队探测镜像：第一梯队是 CNB Release 镜像，后面是 GitHub 代理镜像（配置在 [project.config.json](../project.config.json) 的 `update.mirrors`）
- `latest*.yml` 只来自正式版，稳定版客户端不会跳到预发布版；`alpha*.yml` 只在开启 alpha 检查时读取
- 预发布版同样由自建源提供：`alpha*.yml` 始终指向最新的预发布 Release
- 客户端每次请求带 `?noCache=<随机值>`，CDN 保持默认的“参数参与缓存”即可；若开了“过滤参数”，请给 `/updater/*` 配很短的 TTL，否则会继续返回旧版本的频道文件

## CNB 更新镜像（第一梯队）

安装包字节的尝试顺序固定：先 GitHub 直连，再按 [project.config.json](../project.config.json) 的 `update.mirrors` 梯队依次探测。第一梯队是 CNB Release 镜像，后面的 GitHub 代理梯队保持原来的兜底路径。频道文件仍只在 GitHub 与自建更新源，客户端校验用的 sha512 仍来自这里，CNB 只提供安装包字节。

镜像是一个公开的 CNB 仓库：它的固定标签 Release（默认 `update`，见 `update.mirrors` 里 kind 为 `cnb` 的镜像的 `tag`）里，每个可更新安装包都按 GitHub 上的同名文件存放（`NotaDown.1.2.3-x64.exe`、`NotaDown.1.2.3-x86_64.AppImage`）。客户端只凭文件名拼出地址；某个版本没有镜像时返回 404，继续探测下一梯队。

发布顺序是安装包先就位、频道文件最后出现：`desktop-windows` 与 `desktop-linux` 构建完成后先跑 `desktop-mirror-cnb` 上传并匿名复验（不等待 macOS），`publish` 依赖 `desktop-mirror-cnb` 成功才创建 GitHub Release（它附带的 `latest*.yml` 是客户端能直连 GitHub 时读到的更新来源），`metadata` 再刷新 COS 上的频道文件。任何客户端能看到新版本时，CNB 上都已经有同版本的安装包；`desktop-mirror-cnb` 失败会拦住发布，修好后在 Actions 里重新运行失败的任务即可，不会出现“收到更新但第一梯队下载不到”的窗口。

一次性配置（cnb.cool 微信扫码登录）：

1. 创建组织，再建一个**公开**的、只放 Release 附件的仓库，例如 `<组织>/notadown-releases`，提交一个 README 让默认分支存在。把 `组织/仓库` 填进 [project.config.json](../project.config.json) 中 kind 为 `cnb` 的镜像的 `repo`。
2. 个人设置 → 访问令牌 → 新建（<https://cnb.cool/profile/token/create>，注意域名是 `cnb.cool`）：
   - 名称沿用 `notadown-releases-repo-access-token`
   - 使用范围选“指定仓库 → `notadown-releases`”
   - 权限同时勾 **repo-release 读写**与 **repo-code 读写**（首次创建 `update` 标签算代码写入，两个都需要）
   - 用令牌访问 Git（HTTPS）时，Git Username 填 `cnb`，密码填令牌
   - 令牌只在创建时显示一次；只放进 GitHub 仓库 secret `CNB_TOKEN` 或本地环境变量，不要写进文档、提交或聊天记录；怀疑泄露就到同一页面删除并重建，再更新 secret
3. 在 GitHub 仓库添加 secret `CNB_TOKEN`。之后每次发布，[release.yml](../.github/workflows/release.yml) 的 `desktop-mirror-cnb` 任务会在 `desktop-windows` 与 `desktop-linux` 构建完成后、`publish` 创建 Release 之前把安装包传到 CNB。

已经发布的旧版本（其 tag 的运行里还没有 `desktop-mirror-cnb` 任务）可本地补传：

```bash
export CNB_TOKEN='<令牌>'
pnpm publish:cnb -- --dir apps/desktop/release
```

脚本会查找或创建固定标签的 Release（目标分支默认 `main`，可用 `--branch` 覆盖），逐个上传安装包并设为永久保留（`ttl: 0`），同名同大小跳过、大小变化覆盖，再不带令牌按客户端同样的 `Range: bytes=0-0` 探测每个附件；全部通过后清理旧附件，只保留最新的正式版与最新的 alpha 版（以及本次补传的版本）。临时上传地址不会打印到日志。

- 只上传 Windows exe 与 Linux AppImage；dmg、deb、blockmap 与网页包仍在 GitHub
- 每次发布都会在上传并匿名复验新安装包后自动清理旧附件：只保留最新的正式版和最新 alpha 版的安装包，其它旧版本删除（删除失败只输出 Actions warning，不会拦住发布；非安装包附件不碰）。附件永久保留，计入对象存储 100 GiB 免费额度；需要手动清理时可在 CNB Release 页面删除，或调用 `DELETE /{repo}/-/releases/{release_id}/assets/{asset_id}`
- 早于 CNB 镜像的版本在 CNB 上没有附件，客户端会直接落到后续代理梯队，无需回填
- 上线前自测：`curl -sS -L -r 0-0 -D - -o /dev/null "https://cnb.cool/<组织>/<仓库>/-/releases/download/update/NotaDown.1.2.3-x64.exe" | grep -i -E '^HTTP|content-range'` 应以 `206 Partial Content` 结束，`Content-Range` 的总字节数等于安装包大小

## 说明

- 当前版本的小节已存在时 `pnpm changelog` 会拒绝执行；需要重新生成请先删掉该小节
- 生成起点取"最近一个既有小节又有 tag 的版本"，预发布小节不会被当作起点，因此每个预发布版与最终正式版都概括自上个正式版以来的全部改动
- tag 没有对应小节时仍会发布，正文退化为占位说明
- 只有推送 `v*` tag 才会发布。`workflow_dispatch` 手动运行只构建并上传产物，既不发布也不改动线上站点；它提供可选的 `tag` 输入，让手动构建同样能执行版本校验。
- 安装包未做代码签名：CI 中关闭了 `CSC_IDENTITY_AUTO_DISCOVERY`，Windows 首次安装会出现 SmartScreen 提示，macOS 构建不含公证。
- 打包统一带 `--publish never`，全部产物由 release 任务挂载，electron-builder 不会自行上传到 GitHub。
