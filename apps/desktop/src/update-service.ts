import {
  GITHUB_LATEST_RELEASE_URL,
  GITHUB_RELEASES_FEED_URL,
  GITHUB_RELEASES_URL,
  PROJECT_REPOSITORY,
  UPDATE_MIRROR_TIERS,
  cnbReleaseAssetUrl,
  type UpdateChannel,
  type UpdateDownloadSource,
  type UpdateMetadataSource,
  type UpdateMirror,
  type UpdateMirrorTier,
  type UpdateSnapshot,
  type UpdateUnsupportedReason,
} from '@notadown/shared'

// A whole mirror tier is probed concurrently within this budget; candidates
// that do not answer in time are skipped for the rest of the download.
const MIRROR_TIER_PROBE_TIMEOUT_MS = 3000

// electron-updater has no short request timeout, so a blocked github.com makes
// its own check hang for a minute or more before failing. The channel is probed
// first so the first-party source takes over as soon as GitHub stops answering.
const GITHUB_PROBE_TIMEOUT_MS = 4000

// Mirrors the `publish` block in electron-builder.yml; the project-config test
// keeps that file in step with project.config.json.
const GITHUB_FEED = { provider: 'github', ...PROJECT_REPOSITORY } as const

// electron-builder names the channel files after the channel, so the stable
// channel is `latest` here while the UI and the IPC API call it `stable`.
export type MetadataChannel = 'latest' | 'alpha'

export type UpdateFeedOptions =
  | { provider: 'github'; owner: string; repo: string }
  | { provider: 'generic'; url: string; channel: MetadataChannel }

export interface UpdateInfoLike {
  version: string
  releaseNotes?: unknown
  releaseDate?: string | null
}

export interface UpdateFileLike {
  url: string
  sha512?: string
  size?: number
}

export interface UpdateInfoWithFilesLike extends UpdateInfoLike {
  files?: UpdateFileLike[]
}

export interface ResolvedUpdateFileLike {
  url: URL
  info: UpdateFileLike
  packageInfo?: { path: string; sha512?: string }
}

export interface UpdateProviderLike {
  resolveFiles(info: UpdateInfoLike): ResolvedUpdateFileLike[]
}

export interface UpdateProgressLike {
  percent: number
  transferred: number
  total: number
  bytesPerSecond: number
}

export interface UpdateCheckResultLike {
  updateInfo: UpdateInfoLike
}

export interface UpdateCancellationToken {
  cancel(): void
  dispose(): void
  readonly isCancelled?: boolean
}

export interface UpdaterAdapter {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowPrerelease: boolean
  on(event: string, listener: (...args: never[]) => void): unknown
  checkForUpdates(): Promise<UpdateCheckResultLike | null>
  downloadUpdate(cancellationToken?: UpdateCancellationToken): Promise<unknown>
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
  setFeedURL?(options: string | UpdateFeedOptions): void
  updateInfoAndProvider?: {
    info: UpdateInfoWithFilesLike
    provider: UpdateProviderLike
  } | null
  disableDifferentialDownload?: boolean
}

export interface ReleaseChannels {
  stableVersion: string | null
  prereleaseVersion: string | null
}

export interface UpdateRuntime {
  currentVersion: string
  platform: string
  isPackaged: boolean
  appImage: boolean
}

export interface UpdateService {
  getState(): UpdateSnapshot
  check(
    allowPrerelease?: boolean,
    channel?: UpdateChannel,
    force?: boolean,
  ): Promise<UpdateSnapshot>
  download(source?: UpdateDownloadSource): Promise<void>
  cancel(): void
  install(): void
}

export interface UpdateServiceOptions {
  metadataBaseUrl?: string | null
  createCancellationToken: () => UpdateCancellationToken
  mirrorTiers?: readonly UpdateMirrorTier[]
  // Dev-only seams used by the mock updater; packaged builds leave them unset.
  forceSupported?: boolean
  fetchChannels?: () => Promise<ReleaseChannels>
}

export function getUnsupportedReason(
  runtime: UpdateRuntime,
): UpdateUnsupportedReason | null {
  if (!runtime.isPackaged) return 'development'
  if (runtime.platform === 'win32') return null
  if (runtime.platform === 'linux' && runtime.appImage) return null
  return 'platform'
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

// Any HTTP answer counts as reachable: the probe only needs to tell "GitHub
// answers at all" from "the connection is black-holed".
async function githubAnswers(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      redirect: 'follow',
      signal: AbortSignal.timeout(GITHUB_PROBE_TIMEOUT_MS),
    })
    await response.body?.cancel().catch(() => undefined)
    return true
  } catch {
    return false
  }
}

// The feed is newest-first, so the first stable and the first prerelease tag
// are the latest release on each channel.
export function parseReleaseFeed(xml: string): ReleaseChannels {
  let stableVersion: string | null = null
  let prereleaseVersion: string | null = null
  for (const match of xml.matchAll(/href="[^"]*\/releases\/tag\/([^"/]+)"/g)) {
    const version = match[1].replace(/^v/, '')
    if (!/^\d+\.\d+\.\d+/.test(version)) continue
    if (version.includes('-')) prereleaseVersion ??= version
    else stableVersion ??= version
    if (stableVersion !== null && prereleaseVersion !== null) break
  }
  return { stableVersion, prereleaseVersion }
}

async function fetchReleaseChannels(): Promise<ReleaseChannels> {
  const response = await fetch(GITHUB_RELEASES_FEED_URL, {
    headers: { Accept: 'application/atom+xml, application/xml, text/xml, */*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(GITHUB_PROBE_TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return parseReleaseFeed(await response.text())
}

async function fetchChannelVersion(url: string): Promise<string | null> {
  try {
    // The self-hosted bucket sits behind a CDN that keeps serving the previous
    // channel file until its cache expires; a per-check timestamp bypasses it.
    const target = new URL(url)
    target.searchParams.set('t', Date.now().toString())
    const response = await fetch(target, {
      signal: AbortSignal.timeout(GITHUB_PROBE_TIMEOUT_MS),
    })
    if (!response.ok) return null
    return /^version:\s*(\S+)\s*$/m.exec(await response.text())?.[1] ?? null
  } catch {
    return null
  }
}

function normalizeReleaseNotes(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null
  if (!Array.isArray(value)) return null
  const parts = value
    .map((entry) => {
      if (typeof entry === 'string') return entry.trim()
      if (entry && typeof entry === 'object' && 'note' in entry) {
        const note = (entry as { note?: unknown }).note
        return typeof note === 'string' ? note.trim() : ''
      }
      return ''
    })
    .filter(Boolean)
  return parts.length ? parts.join('\n\n') : null
}

function assetExtension(platform: string): string | null {
  if (platform === 'win32') return '.exe'
  if (platform === 'linux') return '.appimage'
  return null
}

function isAcceptableProbe(response: Response, expectedSize: number | null): boolean {
  if (response.status !== 200 && response.status !== 206) return false
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
  if (contentType.includes('text/html')) return false

  if (response.status === 200) {
    const length = Number(response.headers.get('content-length') ?? '')
    if (!Number.isFinite(length) || length <= 0) return false
    if (expectedSize !== null && length !== expectedSize) return false
  } else {
    const range = /bytes\s+0-0\/(\d+)/i.exec(
      response.headers.get('content-range') ?? '',
    )
    if (range && expectedSize !== null && Number(range[1]) !== expectedSize) return false
  }
  return true
}

// A mirror candidate turns the GitHub asset URL electron-updater resolved into
// the URL that serves the same bytes. GitHub proxies only prefix that URL; the
// CNB release mirror swaps in the fixed-tag URL of the same file name. `key`
// identifies the candidate across the download attempts of one tier.
interface MirrorCandidate {
  key: string
  urlFor(assetUrl: string): string
}

function fileNameFromUrl(assetUrl: string): string {
  const pathname = new URL(assetUrl).pathname
  return decodeURIComponent(pathname.slice(pathname.lastIndexOf('/') + 1))
}

function mirrorCandidate(mirror: UpdateMirror): MirrorCandidate {
  if (mirror.kind === 'cnb') {
    return {
      key: `cnb:${mirror.repo}#${mirror.tag}`,
      urlFor: (assetUrl) =>
        cnbReleaseAssetUrl(mirror, fileNameFromUrl(assetUrl)),
    }
  }
  const prefix = mirror.base.replace(/\/+$/, '')
  return {
    key: `github-proxy:${prefix}`,
    urlFor: (assetUrl) => `${prefix}/${assetUrl}`,
  }
}

async function probeMirror(
  mirror: MirrorCandidate,
  assetUrl: string,
  expectedSize: number | null,
  signal: AbortSignal,
): Promise<boolean> {
  const response = await fetch(mirror.urlFor(assetUrl), {
    headers: { Range: 'bytes=0-0' },
    redirect: 'follow',
    signal,
  })
  try {
    return isAcceptableProbe(response, expectedSize)
  } finally {
    await response.body?.cancel().catch(() => undefined)
  }
}

function raceMirrors(
  candidates: readonly MirrorCandidate[],
  assetUrl: string,
  expectedSize: number | null,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<MirrorCandidate | null> {
  if (candidates.length === 0 || signal.aborted) return Promise.resolve(null)

  return new Promise((resolve) => {
    let settled = false
    let remaining = candidates.length
    const controllers = candidates.map(() => new AbortController())
    const timer = setTimeout(() => finish(null), timeoutMs)

    function onAbort(): void {
      finish(null)
    }

    function finish(mirror: MirrorCandidate | null): void {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      for (const controller of controllers) controller.abort()
      resolve(mirror)
    }

    signal.addEventListener('abort', onAbort, { once: true })

    candidates.forEach((mirror, index) => {
      probeMirror(mirror, assetUrl, expectedSize, controllers[index].signal)
        .then((accepted) => {
          if (accepted) finish(mirror)
          else if (--remaining === 0) finish(null)
        })
        .catch(() => {
          if (--remaining === 0) finish(null)
        })
    })
  })
}

export function createUpdateService(
  updater: UpdaterAdapter,
  runtime: UpdateRuntime,
  onChange: (snapshot: UpdateSnapshot) => void,
  options: UpdateServiceOptions,
): UpdateService {
  const unsupportedReason = options.forceSupported ? null : getUnsupportedReason(runtime)
  const mirrorTiers = options.mirrorTiers ?? UPDATE_MIRROR_TIERS
  const metadataBaseUrl =
    options.metadataBaseUrl?.trim().replace(/\/+$/, '') || null
  const canCheckMetadata = Boolean(metadataBaseUrl && updater.setFeedURL)
  // electron-builder writes the channel file as `<channel>.yml`, plus a
  // platform suffix on Linux.
  const metadataChannelFile = (channel: MetadataChannel): string =>
    `${channel}${runtime.platform === 'linux' ? '-linux' : ''}.yml`
  const metadataChannelUrl = (channel: MetadataChannel): string | null =>
    metadataBaseUrl ? `${metadataBaseUrl}/${metadataChannelFile(channel)}` : null
  // Same request GitHubProvider starts with, so a probe failure means its check
  // would fail too.
  const githubProbeUrl = GITHUB_LATEST_RELEASE_URL

  let state: UpdateSnapshot = {
    status: unsupportedReason ? 'unsupported' : 'idle',
    currentVersion: runtime.currentVersion,
    version: null,
    stableVersion: null,
    prereleaseVersion: null,
    releaseNotes: null,
    releaseDate: null,
    progress: null,
    transferred: null,
    total: null,
    bytesPerSecond: null,
    error: null,
    reason: unsupportedReason,
    manualDownloadUrl: GITHUB_RELEASES_URL,
    metadataSource: null,
    metadataUrl: null,
    downloadUrl: null,
  }

  updater.autoDownload = false
  updater.autoInstallOnAppQuit = true
  updater.allowPrerelease = runtime.currentVersion.includes('-')

  function snapshot(): UpdateSnapshot {
    return { ...state }
  }

  function patch(next: Partial<UpdateSnapshot>): void {
    state = { ...state, ...next }
    onChange(snapshot())
  }

  // While a fallback source is being tried, the updater's own error events are
  // the attempts that failed, not the outcome. Defer them until the last one.
  let fallbackActive = false
  let deferredError: string | null = null
  let activeDownload: {
    token: UpdateCancellationToken
    mirrorAbort: AbortController
    cancelled: boolean
  } | null = null

  // The installer electron-updater would fetch from GitHub. Mirrors only prefix
  // this URL, so it is both the direct download target and the mirror target.
  function resolveInstallerTarget(): { url: string; size: number | null } | null {
    const extension = assetExtension(runtime.platform)
    const update = updater.updateInfoAndProvider
    if (!extension || !update) return null
    try {
      const files = update.provider.resolveFiles(update.info)
      const file = files.find((entry) =>
        entry.url.pathname.toLowerCase().endsWith(extension),
      )
      if (!file) return null
      return {
        url: file.url.href,
        size: typeof file.info.size === 'number' ? file.info.size : null,
      }
    } catch {
      return null
    }
  }

  function applyMirror(mirror: MirrorCandidate): (() => void) | null {
    const update = updater.updateInfoAndProvider
    if (!update) return null
    const provider = update.provider
    const original = provider.resolveFiles
    provider.resolveFiles = (info) =>
      original.call(provider, info).map((file) => {
        const resolved: ResolvedUpdateFileLike = {
          ...file,
          url: new URL(mirror.urlFor(file.url.href)),
        }
        if (file.packageInfo) {
          resolved.packageInfo = {
            ...file.packageInfo,
            path: mirror.urlFor(file.packageInfo.path),
          }
        }
        return resolved
      })
    return () => {
      provider.resolveFiles = original
    }
  }

  async function downloadFromMirror(
    mirror: MirrorCandidate,
    token: UpdateCancellationToken,
  ): Promise<void> {
    const restore = applyMirror(mirror)
    if (!restore) throw new Error('NO_UPDATE_AVAILABLE')
    const differential = updater.disableDifferentialDownload
    // Proxies are not reliable for block-map range requests; a full download
    // is re-verified against the same SHA-512 from the GitHub channel file.
    updater.disableDifferentialDownload = true
    try {
      await updater.downloadUpdate(token)
    } finally {
      updater.disableDifferentialDownload = differential
      restore()
    }
  }

  updater.on('update-available', (info: UpdateInfoLike) => {
    patch({
      status: 'available',
      version: info.version,
      releaseNotes: normalizeReleaseNotes(info.releaseNotes),
      releaseDate: info.releaseDate ?? null,
      progress: null,
      transferred: null,
      total: null,
      bytesPerSecond: null,
      error: null,
    })
  })

  updater.on('update-not-available', (info: UpdateInfoLike) => {
    patch({
      status: 'not-available',
      version: info?.version ?? null,
      releaseNotes: null,
      releaseDate: null,
      progress: null,
      transferred: null,
      total: null,
      bytesPerSecond: null,
      error: null,
    })
  })

  updater.on('download-progress', (progress: UpdateProgressLike) => {
    if (activeDownload?.cancelled) return
    patch({
      status: 'downloading',
      progress: Math.max(0, Math.min(1, progress.percent / 100)),
      transferred: progress.transferred,
      total: progress.total,
      bytesPerSecond: progress.bytesPerSecond,
    })
  })

  updater.on('update-downloaded', (info: UpdateInfoLike) => {
    if (activeDownload?.cancelled) return
    patch({
      status: 'downloaded',
      version: info.version,
      releaseNotes:
        normalizeReleaseNotes(info.releaseNotes) ?? state.releaseNotes,
      progress: 1,
      error: null,
    })
  })

  updater.on('error', (error: Error) => {
    if (activeDownload?.cancelled) return
    if (fallbackActive) {
      deferredError = errorMessage(error)
      return
    }
    patch({
      status: 'error',
      error: errorMessage(error),
      progress: null,
      transferred: null,
      total: null,
      bytesPerSecond: null,
    })
  })

  function applyCheckResult(result: UpdateCheckResultLike | null): void {
    if (state.status !== 'checking') return
    const info = result?.updateInfo
    if (info?.version && info.version !== runtime.currentVersion) {
      patch({
        status: 'available',
        version: info.version,
        releaseNotes: normalizeReleaseNotes(info.releaseNotes),
        releaseDate: info.releaseDate ?? null,
      })
      return
    }
    patch({ status: 'not-available', version: info?.version ?? null })
  }

  // Reads exactly one channel file; the caller decides which channel it wants.
  async function checkFirstPartyMetadata(
    channel: MetadataChannel,
  ): Promise<UpdateCheckResultLike | null> {
    if (!metadataBaseUrl || !updater.setFeedURL) throw new Error('NO_METADATA_SOURCE')
    updater.setFeedURL({ provider: 'generic', url: metadataBaseUrl, channel })
    try {
      return await updater.checkForUpdates()
    } finally {
      // The channel file lists absolute GitHub asset URLs, so the installer
      // still comes from GitHub or, on failure, from the mirror fallback.
      // setFeedURL has no "restore packaged config" form, hence the explicit options.
      updater.setFeedURL(GITHUB_FEED)
    }
  }

  async function check(
    allowPrerelease = false,
    channel?: UpdateChannel,
    force = false,
  ): Promise<UpdateSnapshot> {
    if (unsupportedReason) {
      patch({ status: 'unsupported', reason: unsupportedReason })
      return snapshot()
    }
    // Switching channels after a download must re-check; silent checks must
    // not discard an installer that is already on disk.
    if (
      state.status === 'checking' ||
      state.status === 'downloading' ||
      state.status === 'cancelling' ||
      (state.status === 'downloaded' && !force)
    ) {
      return snapshot()
    }

    // A prerelease build always follows its own channel; a stable build only
    // sees prereleases when the user opted in. An explicit channel choice wins
    // over both, so an alpha user can also reach a newer stable release.
    // `includePrerelease` stays independent of the chosen channel so the UI can
    // keep showing both channel versions even while checking the stable one.
    const includePrerelease =
      runtime.currentVersion.includes('-') || allowPrerelease
    let wantsPrerelease = includePrerelease
    if (channel === 'stable') {
      wantsPrerelease = false
    } else if (channel === 'alpha') {
      wantsPrerelease = true
    }
    updater.allowPrerelease = wantsPrerelease
    const releaseChannels = includePrerelease
      ? (options.fetchChannels ?? fetchReleaseChannels)().catch(() => null)
      : Promise.resolve(null)

    patch({
      status: 'checking',
      // A forced check is a channel switch: keep the previous result on screen
      // until the new one arrives. A regular check clears it instead.
      // The per-channel versions are never cleared: they belong to the release
      // feed, not to the channel being checked, so a check can only add to them.
      ...(force
        ? {}
        : {
            version: null,
            releaseNotes: null,
            releaseDate: null,
            metadataSource: null,
            metadataUrl: null,
            downloadUrl: null,
          }),
      progress: null,
      transferred: null,
      total: null,
      bytesPerSecond: null,
      error: null,
    })

    fallbackActive = canCheckMetadata
    deferredError = null
    // `latest` and `alpha` are independent channels: the check reads the one it
    // was asked for and never substitutes the other channel's release.
    const metadataChannel: MetadataChannel = wantsPrerelease ? 'alpha' : 'latest'
    let metadataSource: UpdateMetadataSource = 'github'
    try {
      let result: UpdateCheckResultLike | null
      if (canCheckMetadata && !(await githubAnswers(githubProbeUrl))) {
        metadataSource = 'self-hosted'
        try {
          result = await checkFirstPartyMetadata(metadataChannel)
        } catch (metadataError) {
          throw new Error(
            `GitHub is unreachable and the self-hosted ${metadataChannel} channel also failed: ${errorMessage(metadataError)}`,
          )
        }
      } else {
        try {
          result = await updater.checkForUpdates()
        } catch (githubError) {
          if (!canCheckMetadata) throw githubError
          patch({ status: 'checking', error: null })
          metadataSource = 'self-hosted'
          try {
            result = await checkFirstPartyMetadata(metadataChannel)
          } catch {
            // The GitHub failure is the reason the user cannot update; the
            // metadata one is only a consequence of it.
            throw githubError
          }
        }
      }
      applyCheckResult(result)
      patch({
        metadataSource,
        metadataUrl:
          metadataSource === 'self-hosted' ? metadataChannelUrl(metadataChannel) : null,
        downloadUrl: state.status === 'available' ? resolveInstallerTarget()?.url ?? null : null,
      })
    } catch (error) {
      if (state.status !== 'error') {
        patch({ status: 'error', error: errorMessage(error) })
      }
    } finally {
      fallbackActive = false
      deferredError = null
    }

    // Each channel version is filled in by whatever source can resolve it and
    // otherwise keeps its last known value: a single-channel check or an
    // unreachable feed must never blank a version the dialog already shows.
    let stableVersion = state.stableVersion
    let prereleaseVersion = state.prereleaseVersion
    if (includePrerelease) {
      const channels = await releaseChannels
      stableVersion = channels?.stableVersion ?? stableVersion
      prereleaseVersion = channels?.prereleaseVersion ?? prereleaseVersion
      // The GitHub feed is the usual source for both channels; when GitHub is
      // unreachable the self-hosted bucket still knows what it publishes, so
      // its channel files also refresh values cached from an earlier check.
      if (metadataSource === 'self-hosted' && metadataBaseUrl) {
        const base = metadataBaseUrl
        const [stable, prerelease] = await Promise.all([
          fetchChannelVersion(`${base}/${metadataChannelFile('latest')}`),
          fetchChannelVersion(`${base}/${metadataChannelFile('alpha')}`),
        ])
        stableVersion = stable ?? stableVersion
        prereleaseVersion = prerelease ?? prereleaseVersion
      }
    }
    // The channel that was just checked resolved its version from live
    // metadata, so it beats both the release feed and any earlier cached value.
    const checkedVersion = state.version
    if (checkedVersion !== null && !checkedVersion.includes('-')) {
      stableVersion = checkedVersion
    } else if (checkedVersion !== null) {
      prereleaseVersion = checkedVersion
    }
    patch({ stableVersion, prereleaseVersion })
    return snapshot()
  }

  async function download(source: UpdateDownloadSource = 'auto'): Promise<void> {
    if (
      state.status === 'downloading' ||
      state.status === 'cancelling' ||
      state.status === 'downloaded'
    ) {
      return
    }
    if (state.status !== 'available') throw new Error('NO_UPDATE_AVAILABLE')

    const operation = {
      token: options.createCancellationToken(),
      mirrorAbort: new AbortController(),
      cancelled: false,
    }
    activeDownload = operation
    const resolved = resolveInstallerTarget()
    patch({
      status: 'downloading',
      progress: 0,
      transferred: 0,
      total: null,
      bytesPerSecond: null,
      error: null,
      downloadUrl: resolved?.url ?? state.downloadUrl,
    })

    const target = source === 'github' ? null : resolved
    // A mirror-only download never touches GitHub. Auto also skips the direct
    // attempt when github.com was unreachable at check time, because it would
    // only hang until its own timeout before the mirrors get a chance.
    const skipDirect =
      source === 'mirror' || (target !== null && state.metadataSource === 'self-hosted')
    fallbackActive = target !== null
    deferredError = null

    try {
      let lastError: unknown = new Error(
        source === 'mirror'
          ? 'No update mirror answered'
          : 'GitHub is unreachable and no update mirror answered',
      )
      if (!skipDirect) {
        try {
          await updater.downloadUpdate(operation.token)
          return
        } catch (directError) {
          if (operation.cancelled || !target) throw directError
          lastError = directError
        }
      }

      if (!target) throw lastError

      for (const tier of mirrorTiers) {
        const failedInTier = new Set<string>()
        const candidates = tier.map(mirrorCandidate)

        while (true) {
          patch({
            status: 'downloading',
            progress: 0,
            transferred: 0,
            total: null,
            bytesPerSecond: null,
          })
          const mirror = await raceMirrors(
            candidates.filter((candidate) => !failedInTier.has(candidate.key)),
            target.url,
            target.size,
            operation.mirrorAbort.signal,
            MIRROR_TIER_PROBE_TIMEOUT_MS,
          )
          if (!mirror) break

          failedInTier.add(mirror.key)
          patch({ downloadUrl: mirror.urlFor(target.url) })
          try {
            await downloadFromMirror(mirror, operation.token)
            return
          } catch (error) {
            if (operation.cancelled) throw error
            lastError = error
          }
        }
      }
      throw lastError
    } catch (error) {
      if (operation.cancelled) return
      fallbackActive = false
      const message = deferredError ?? errorMessage(error)
      deferredError = null
      patch({
        status: 'error',
        error: message,
        progress: null,
        transferred: null,
        total: null,
        bytesPerSecond: null,
      })
      throw error
    } finally {
      if (activeDownload === operation) {
        activeDownload = null
        if (operation.cancelled) {
          patch({
            status: 'available',
            progress: null,
            transferred: null,
            total: null,
            bytesPerSecond: null,
            error: null,
          })
        }
      }
      operation.token.dispose()
      fallbackActive = false
      deferredError = null
    }
  }

  function cancel(): void {
    const operation = activeDownload
    if (state.status !== 'downloading' || !operation) return
    operation.cancelled = true
    patch({ status: 'cancelling', bytesPerSecond: null })
    operation.mirrorAbort.abort()
    operation.token.cancel()
  }

  function install(): void {
    if (state.status !== 'downloaded') throw new Error('NO_UPDATE_DOWNLOADED')
    updater.quitAndInstall(false, true)
  }

  return {
    getState: snapshot,
    check,
    download,
    cancel,
    install,
  }
}
