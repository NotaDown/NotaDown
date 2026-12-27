# Release Process

English | [简体中文](./release-process.zh-CN.md) | [繁體中文](./release-process.zh-TW.md)

1. Update `version` in the repo root [package.json](../package.json). It is the only tracked version: the web build injects it into `__APP_VERSION__`, and [apps/desktop/scripts/builder.mjs](../apps/desktop/scripts/builder.mjs) writes it into the desktop manifest at packaging time, which is what the installer metadata, `app.getVersion()` and the artifact names use. Workspace packages carry no version of their own.
2. Run `pnpm changelog` to append the `## v1.2.3` section to [CHANGELOG.md](../CHANGELOG.md), generated from the conventional commits since the last release
3. `git add package.json CHANGELOG.md` → `git commit -m "chore: release v1.2.3"` → `git push`
4. `git tag v1.2.3` → `git push origin v1.2.3` to trigger [release.yml](../.github/workflows/release.yml): `validate` checks the tag against the root version, `web` and the three desktop jobs (`desktop-windows`, `desktop-macos`, `desktop-linux`) build in parallel, `publish` takes the matching `## v1.2.3` section from CHANGELOG.md, appends per-platform download links (each with a mirror link on the EdgeOne redirect domain), and opens the GitHub Release. On a stable tag `web` also uploads a Pages artifact, which the `pages` job deploys as soon as `web` finishes, in parallel with desktop packaging and the release.
5. Open and verify.
6. Check that the `desktop-mirror-cnb` job mirrored the installers to the first-tier CNB update source before `publish`. It blocks the release when it fails; after fixing it, re-run the failed jobs in Actions, see below.
7. Check that the `metadata` job uploaded the channel files to the self-hosted source (a stable release refreshes `latest*.yml` and repoints `alpha*.yml` at the newest prerelease; a prerelease refreshes `alpha*.yml` only). If it fails, re-run that job on its own, see below.
8. For a stable release, check that the `pages` job deployed the web edition (it runs alongside the desktop builds instead of waiting for the release; prereleases skip it). If it fails, re-run that job on its own, see below.

A tag whose version carries a hyphen suffix (`v1.2.3-beta.1`, `v1.2.3-rc.1`) publishes the GitHub Release as a **pre-release**; a plain `v1.2.3` tag publishes it as the stable release. Root `package.json` holds the same string, suffix included. Clients only see prereleases when the installed build is itself a prerelease or the user turns on **Check for alpha updates** under Settings → Updates.

| Purpose | URL |
| --- | --- |
| Repository | https://github.com/NotaDown/NotaDown |
| Releases | https://github.com/NotaDown/NotaDown/releases |
| Download redirect | https://notadown-redirect.brookzhang.com/gh |
| Web edition | https://notadown.brookzhang.com |

Release-note mirror links go through the EdgeOne redirect domain. The mirror target lives in [infra/edgeone-redirect/edgeone.json](../infra/edgeone-redirect/edgeone.json), so switching mirrors only requires updating that file and redeploying the EdgeOne Pages project; existing releases keep working.

Release assets (version shown as `1.2.3`):

- `notadown-web.zip` — the static web build, unpacked and served as-is
- `NotaDown.1.2.3-x64.exe` — Windows NSIS installer
- `NotaDown.1.2.3-x64.dmg` / `NotaDown.1.2.3-arm64.dmg` — macOS disk images
- `NotaDown.1.2.3-x86_64.AppImage` / `NotaDown.1.2.3-amd64.deb` — Linux

## Web edition on GitHub Pages

The `pages` job publishes the same `apps/web/dist` build that ships as `notadown-web.zip` to https://notadown.brookzhang.com. Stable tags only: a pre-release leaves the live site on the previous stable version.

It depends only on `web` (which uploads the Pages artifact), so it deploys in parallel with desktop packaging and the release instead of waiting for `publish`. The trade-off: if a later desktop build or the release fails, the live site has already moved to the new version.

One-time setup, in the repository's **Settings**:

- Publishing source: **GitHub Actions**. While another source is selected, `Configure Pages` fails with `Get Pages site failed`.
- Custom domain: `notadown.brookzhang.com`, with **Enforce HTTPS** on. The domain is stored only in this setting — a workflow-published site ignores a `CNAME` file in the artifact, so the build carries none.
- DNS: a `CNAME` record `notadown` → `notadown.github.io`. Where the zone runs behind a CDN (EdgeOne), keep that record DNS-only; a proxied record terminates at the CDN and never reaches Pages.
- **Settings → Environments → `github-pages` → Deployment branches**: **All workflows**, or a rule of type **Tag** with the pattern `v*`. A rule limited to branches rejects the release run with `Tag "v1.2.3" is not allowed to deploy to github-pages due to environment protection rules`. Patterns are glob, not regex, and match the bare tag name without a `refs/tags/` prefix.

No base path is baked in: [apps/web/vite.config.ts](../apps/web/vite.config.ts) uses a relative `base`, so the same artifact also serves correctly from the `notadown.github.io/NotaDown/` project page.

A failed deployment is retried with "Re-run failed jobs" on the `pages` job alone, without rebuilding the release; the Pages artifact lives as long as the run's artifacts, so retry before that retention window closes.

## Self-hosted update metadata

The desktop app reads its channel files (`latest.yml`, `latest-linux.yml`, `alpha.yml`, `alpha-linux.yml`) from GitHub by default. GitHub is probed with a 4-second timeout first (electron-updater's own requests have no short timeout), and when it does not answer the app reads the files from `https://notadown-dl.brookzhang.com/updater/` instead (configured in [project.config.json](../project.config.json)).

Every release triggers the `metadata` job in [release.yml](../.github/workflows/release.yml) (`needs: publish`). It runs `node scripts/update-metadata.mjs --tag <tag>`, which fetches the channel files from the GitHub release, checks their version against the tag, rewrites asset URLs to absolute GitHub URLs, then uploads them with a pinned coscli to the `updater/` prefix of the `notadown-1302260381` COS bucket. A stable tag refreshes `latest*.yml` and repoints `alpha*.yml` at the newest prerelease; a prerelease tag refreshes `alpha*.yml` only, leaving the stable channel untouched. If the job fails, choose "Re-run failed jobs" to retry only it without rebuilding the release; coscli retries with backoff on its own.

Two repository secrets are required: `TENCENTCLOUD_SECRET_ID` and `TENCENTCLOUD_SECRET_KEY`. The `QcloudCOSDataWriteOnly` preset is enough for the sub-account: the job disables coscli's bucket-type detection, so no `HeadBucket` call is made (use a custom policy limited to `cos:PutObject` on `updater/*` if the scope needs narrowing). When retrying locally with the same sub-account, set `disableautofetchbuckettype: "true"` in the coscli config:

```bash
pnpm update-metadata                    # uses the root package.json version, or --tag v1.2.3
coscli cp update-metadata/latest.yml cos://notadown-1302260381/updater/latest.yml
coscli cp update-metadata/latest-linux.yml cos://notadown-1302260381/updater/latest-linux.yml
coscli cp update-metadata/alpha.yml cos://notadown-1302260381/updater/alpha.yml
coscli cp update-metadata/alpha-linux.yml cos://notadown-1302260381/updater/alpha-linux.yml
```

Upload whichever files the script generated; it skips the alpha files when no prerelease exists.

- The app requests `<base>/latest.yml` (Windows) and `<base>/latest-linux.yml` (Linux AppImage); a check with alpha updates enabled requests `<base>/alpha.yml` or `<base>/alpha-linux.yml` instead. The two channels are read independently, so a missing alpha file fails that check rather than substituting the stable release
- The checksum comes from the self-hosted source; installer bytes try the direct GitHub download first and then probe the mirror tiers in order: tier 1 is the CNB release mirror, the tiers after it are GitHub proxy mirrors (configured under `update.mirrors` in [project.config.json](../project.config.json))
- `latest*.yml` only ever comes from a stable release, so stable clients never jump to a prerelease; `alpha*.yml` is read only when alpha checks are enabled
- Prerelease builds are served by the self-hosted source too: `alpha*.yml` always points at the newest prerelease release
- Clients request the channel files with `?noCache=<random>`, so keep the CDN's default query-in-cache-key behaviour; if query filtering is enabled, give `/updater/*` a very short TTL or it will keep serving the previous channel files

## CNB update mirror (first tier)

Installer bytes are tried in a fixed order: the direct GitHub download first, then the mirror tiers listed under `update.mirrors` in [project.config.json](../project.config.json). Tier 1 is a CNB release mirror; the GitHub proxy tiers after it are the previous fallback path. Channel files stay on GitHub and the self-hosted source, so the sha512 a client verifies still comes from there — CNB only serves installer bytes.

The mirror is a public CNB repository whose release under a fixed tag (default `update`, see the `tag` of the mirror whose kind is `cnb` in `update.mirrors`) holds every updater installer under the same file name it has on GitHub (`NotaDown.1.2.3-x64.exe`, `NotaDown.1.2.3-x86_64.AppImage`). A client derives the URL from that name alone; a version without a copy there answers 404 and the next tier is tried.

Release order puts bytes before metadata: once `desktop-windows` and `desktop-linux` have built, `desktop-mirror-cnb` uploads and anonymously re-verifies the installers (without waiting for macOS); `publish` needs `desktop-mirror-cnb`, so the GitHub Release (whose `latest*.yml` is what clients read when GitHub is reachable) is created only afterwards; `metadata` refreshes the COS channel files last. By the time any client can see a new version, the same version is already on CNB. A failed `desktop-mirror-cnb` job blocks the release — fix the cause and re-run the failed jobs in Actions — so there is no window where an update is announced but the first-tier mirror cannot serve it.

One-time setup on cnb.cool (sign in with WeChat):

1. Create an organisation, then a **public** repository that only holds release assets, e.g. `<org>/notadown-releases`, and add a README so the default branch exists. Put its `org/repo` into the `repo` of the mirror whose kind is `cnb` in [project.config.json](../project.config.json).
2. Personal settings → Access tokens → Create (<https://cnb.cool/profile/token/create>; the domain is `cnb.cool`):
   - Keep the name `notadown-releases-repo-access-token`
   - Scope: "specified repository → `notadown-releases`"
   - Permissions: tick both **repo-release: read & write** and **repo-code: read & write** (creating the `update` tag counts as a code write, so both are needed)
   - For Git over HTTPS with the token, Git Username is `cnb` and the password is the token
   - The token is shown only once; keep it only in the GitHub repository secret `CNB_TOKEN` or a local environment variable, never in docs, commits or chat. If it leaks, delete and recreate it on the same page, then update the secret
3. Add the token as the `CNB_TOKEN` repository secret on GitHub. From then on the `desktop-mirror-cnb` job in [release.yml](../.github/workflows/release.yml) mirrors the installers to CNB after `desktop-windows` and `desktop-linux` build and before `publish` creates the Release.

To backfill a version released before the CNB mirror existed (its tag run has no `desktop-mirror-cnb` job), run the script locally:

```bash
export CNB_TOKEN='<token>'
pnpm publish:cnb -- --dir apps/desktop/release
```

The script finds or creates the fixed-tag release (target branch `main`, override with `--branch`), uploads each installer as a permanent asset (`ttl: 0`), skips assets that already exist with the same size and replaces one whose size changed, then probes every asset anonymously with `Range: bytes=0-0`, exactly like the desktop client; once everything passes it prunes older installers, keeping only the newest stable and newest alpha builds (plus whatever this run uploaded). Temporary upload URLs are never logged.

- Only the Windows exe and the Linux AppImage are uploaded; dmg, deb, blockmaps and the web zip stay on GitHub
- Each run prunes older installer assets after the new installers are uploaded and anonymously verified: only the newest stable and newest alpha builds stay (a failed delete becomes an Actions warning and never blocks the release; non-installer assets are left alone). Assets are kept permanently and count towards the 100 GiB object-storage free tier; to clean up manually use the CNB release page or `DELETE /{repo}/-/releases/{release_id}/assets/{asset_id}`
- A version released before the CNB mirror simply has no asset there; clients fall through to the proxy tiers, so no backfill is required
- Check before relying on it: `curl -sS -L -r 0-0 -D - -o /dev/null "https://cnb.cool/<org>/<repo>/-/releases/download/update/NotaDown.1.2.3-x64.exe" | grep -i -E '^HTTP|content-range'` should end in `206 Partial Content` with a `Content-Range` total equal to the installer size

## Notes

- `pnpm changelog` refuses to run when the section for the current version already exists; delete that section before regenerating
- Sections are anchored on the last tagged version that has a section, and prerelease sections are never used as the anchor, so every prerelease and the final release describe the whole range since the previous stable release
- A tag without a matching section still publishes, with a placeholder body instead of the changelog
- Only pushing a `v*` tag publishes. A `workflow_dispatch` run builds and uploads artifacts without publishing and without touching the live site; it takes an optional `tag` input so the version check can still run on a manual build.
- The installers are unsigned: `CSC_IDENTITY_AUTO_DISCOVERY` is disabled in CI, so Windows shows a SmartScreen prompt and macOS builds are produced without notarization.
- Packaging passes `--publish never`; the release job attaches everything, so electron-builder never uploads to GitHub by itself.
