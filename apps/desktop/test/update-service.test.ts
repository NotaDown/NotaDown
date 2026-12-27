import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GITHUB_LATEST_RELEASE_URL,
  GITHUB_REPO_URL,
  UPDATE_MIRROR_TIERS,
  UPDATE_MIRRORS,
  cnbReleaseAssetUrl,
  githubReleaseDownloadUrl,
  githubReleaseTagUrl,
  type UpdateMirrorTier,
  type UpdateSnapshot,
} from '@notadown/shared'
import {
  createUpdateService,
  getUnsupportedReason,
  parseReleaseFeed,
  type UpdateCancellationToken,
  type UpdateCheckResultLike,
  type UpdateFeedOptions,
  type UpdaterAdapter,
  type UpdateRuntime,
} from '../src/update-service'

const GITHUB_HOST = new URL(GITHUB_REPO_URL).host
const MIRROR_PRIMARY = UPDATE_MIRRORS[0]
const MIRROR_SECONDARY = UPDATE_MIRRORS[1]
const MIRROR_HOSTS = UPDATE_MIRRORS.map((mirror) => new URL(mirror).host)
const CNB_MIRROR = UPDATE_MIRROR_TIERS.flat().find(
  (mirror) => mirror.kind === 'cnb',
)
if (!CNB_MIRROR || CNB_MIRROR.kind !== 'cnb') {
  throw new Error('project.config.json needs a CNB mirror')
}
const FIRST_PROXY_TIER = UPDATE_MIRROR_TIERS.find(
  (tier) =>
    tier.length > 0 && tier.every((mirror) => mirror.kind === 'github-proxy'),
)
if (!FIRST_PROXY_TIER) {
  throw new Error('project.config.json needs a GitHub proxy tier')
}
const FIRST_PROXY_HOSTS = FIRST_PROXY_TIER.flatMap((mirror) =>
  mirror.kind === 'github-proxy' ? [new URL(mirror.base).host] : [],
)
const INSTALLER_ASSET = 'NotaDown.1.3.0-x64.exe'
const GITHUB_INSTALLER_URL = githubReleaseDownloadUrl('v1.3.0', INSTALLER_ASSET)
const CNB_INSTALLER_URL = cnbReleaseAssetUrl(CNB_MIRROR, INSTALLER_ASSET)
const MIRRORED_INSTALLER_URL = `${MIRROR_PRIMARY}/${GITHUB_INSTALLER_URL}`
const METADATA_BASE = 'https://updates.example.test'

function mirrorDownloadUrl(mirror: string): string {
  return `${mirror.replace(/\/+$/, '')}/${GITHUB_INSTALLER_URL}`
}

function mirrorProbeResponse(): Response {
  return new Response(null, {
    status: 206,
    headers: {
      'content-type': 'application/octet-stream',
      'content-range': 'bytes 0-0/1000',
    },
  })
}

const selfHostedFeed = (channel: 'latest' | 'alpha') => ({
  provider: 'generic',
  url: METADATA_BASE,
  channel,
})

const missingChannelError = () =>
  Object.assign(new Error('Cannot find channel "alpha.yml" update info'), {
    code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND',
  })

class FakeCancellationToken implements UpdateCancellationToken {
  cancel = vi.fn()
  dispose = vi.fn()
}

class FakeUpdater implements UpdaterAdapter {
  autoDownload = true
  autoInstallOnAppQuit = false
  allowPrerelease = false
  updateInfoAndProvider: UpdaterAdapter['updateInfoAndProvider'] = null
  disableDifferentialDownload = false
  checkForUpdates = vi.fn<() => Promise<UpdateCheckResultLike | null>>(async () => null)
  downloadUpdate = vi.fn<(cancellationToken?: UpdateCancellationToken) => Promise<unknown>>(
    async () => undefined,
  )
  quitAndInstall = vi.fn<(isSilent?: boolean, isForceRunAfter?: boolean) => void>()
  setFeedURL = vi.fn<(options: string | UpdateFeedOptions) => void>()

  private listeners = new Map<string, ((...args: never[]) => void)[]>()

  on(event: string, listener: (...args: never[]) => void): this {
    const list = this.listeners.get(event) ?? []
    list.push(listener)
    this.listeners.set(event, list)
    return this
  }

  emit(event: string, payload: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) {
      ;(listener as (value: unknown) => void)(payload)
    }
  }
}

const runtime = (overrides: Partial<UpdateRuntime> = {}): UpdateRuntime => ({
  currentVersion: '1.2.3',
  platform: 'win32',
  isPackaged: true,
  appImage: false,
  ...overrides,
})

function setup(
  overrides: Partial<UpdateRuntime> = {},
  options: {
    metadataBaseUrl?: string
    mirrorTiers?: readonly UpdateMirrorTier[]
  } = {},
) {
  const updater = new FakeUpdater()
  const events: UpdateSnapshot[] = []
  const cancellationTokens: FakeCancellationToken[] = []
  const service = createUpdateService(
    updater,
    runtime(overrides),
    (snapshot) => {
      events.push(snapshot)
    },
    {
      ...options,
      createCancellationToken: () => {
        const token = new FakeCancellationToken()
        cancellationTokens.push(token)
        return token
      },
    },
  )
  return { updater, service, events, cancellationTokens }
}

function provideUpdateFiles(updater: FakeUpdater, version = '1.3.0'): void {
  updater.updateInfoAndProvider = {
    info: {
      version,
      files: [
        {
          url: `NotaDown.${version}-x64.exe`,
          sha512: 'github-checksum',
          size: 1000,
        },
      ],
    },
    provider: {
      resolveFiles: (info) =>
        (info.files ?? []).map((file) => ({
          url: new URL(githubReleaseDownloadUrl(`v${version}`, file.url)),
          info: file,
        })),
    },
  }
}

function releaseFeed(tags: string[]): string {
  const entries = tags
    .map(
      (tag) =>
        `<entry><link rel="alternate" type="text/html" href="${githubReleaseTagUrl(tag)}"/></entry>`,
    )
    .join('')
  return `<feed>${entries}</feed>`
}

function stubGithubReachable(reachable = true) {
  const fetchMock = vi.fn(async () => {
    if (!reachable) {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    }
    return new Response('{}', { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('parseReleaseFeed', () => {
  it('takes the newest stable and prerelease tags in feed order', () => {
    const feed = releaseFeed([
      'v0.3.0-alpha.5',
      'v0.3.0',
      'v0.2.3',
      'v0.3.0-alpha.4',
      'v0.2.2',
    ])

    expect(parseReleaseFeed(feed)).toEqual({
      stableVersion: '0.3.0',
      prereleaseVersion: '0.3.0-alpha.5',
    })
  })

  it('leaves channels missing from the feed empty', () => {
    expect(parseReleaseFeed(releaseFeed(['v0.2.3', 'v0.2.2']))).toEqual({
      stableVersion: '0.2.3',
      prereleaseVersion: null,
    })
    expect(parseReleaseFeed('not xml')).toEqual({
      stableVersion: null,
      prereleaseVersion: null,
    })
  })
})

describe('getUnsupportedReason', () => {
  it('reports development builds', () => {
    expect(getUnsupportedReason(runtime({ isPackaged: false }))).toBe('development')
  })

  it('supports packaged Windows and Linux AppImage only', () => {
    expect(getUnsupportedReason(runtime())).toBeNull()
    expect(getUnsupportedReason(runtime({ platform: 'linux', appImage: true }))).toBeNull()
    expect(getUnsupportedReason(runtime({ platform: 'linux' }))).toBe('platform')
    expect(getUnsupportedReason(runtime({ platform: 'darwin' }))).toBe('platform')
  })
})

describe('createUpdateService', () => {
  it('configures the updater and starts unsupported in development', async () => {
    const { updater, service } = setup({ isPackaged: false })

    expect(updater.autoDownload).toBe(false)
    expect(updater.autoInstallOnAppQuit).toBe(true)
    expect(service.getState()).toMatchObject({
      status: 'unsupported',
      reason: 'development',
      currentVersion: '1.2.3',
    })

    const state = await service.check()
    expect(state.status).toBe('unsupported')
    expect(updater.checkForUpdates).not.toHaveBeenCalled()
  })

  it('rechecks a downloaded update only when forced by a channel switch', async () => {
    const { updater, service } = setup()
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-available', { version: '1.3.0' })
      return null
    })
    updater.emit('update-downloaded', { version: '1.3.0' })

    expect((await service.check()).status).toBe('downloaded')
    expect(updater.checkForUpdates).not.toHaveBeenCalled()

    expect((await service.check(false, undefined, true)).status).toBe('available')
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('follows the prerelease channel of the current version', () => {
    expect(setup({ currentVersion: '1.0.0-alpha.1' }).updater.allowPrerelease).toBe(true)
    expect(setup().updater.allowPrerelease).toBe(false)
  })

  it('lets a stable build opt into prerelease updates per check', async () => {
    const { updater, service } = setup()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })))

    await service.check()
    expect(updater.allowPrerelease).toBe(false)

    await service.check(true)
    expect(updater.allowPrerelease).toBe(true)

    await service.check()
    expect(updater.allowPrerelease).toBe(false)
  })

  it('keeps prerelease checks on for a prerelease build regardless of the flag', async () => {
    const { updater, service } = setup({ currentVersion: '1.0.0-alpha.1' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })))

    await service.check(false)

    expect(updater.allowPrerelease).toBe(true)
  })

  it('lets an explicit channel override the channel of the current build', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })))

    const stable = setup({ currentVersion: '1.0.0-alpha.1' })
    await stable.service.check(false, 'stable')
    expect(stable.updater.allowPrerelease).toBe(false)

    const alpha = setup()
    await alpha.service.check(false, 'alpha')
    expect(alpha.updater.allowPrerelease).toBe(true)
  })

  it('checks the stable channel on demand for a prerelease build', async () => {
    const { updater, service } = setup(
      { currentVersion: '1.0.0-alpha.1' },
      { metadataBaseUrl: METADATA_BASE },
    )
    stubGithubReachable(false)
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-available', { version: '1.3.0' })
      return null
    })

    const state = await service.check(false, 'stable')

    expect(updater.allowPrerelease).toBe(false)
    expect(updater.setFeedURL).toHaveBeenCalledWith(selfHostedFeed('latest'))
    expect(state).toMatchObject({
      status: 'available',
      version: '1.3.0',
      metadataUrl: `${METADATA_BASE}/latest.yml`,
      stableVersion: '1.3.0',
      prereleaseVersion: null,
    })
  })

  it('reports both channels when a prerelease check runs', async () => {
    const { updater, service } = setup()
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input).endsWith('/releases.atom')) {
        return new Response(releaseFeed(['v0.4.0-alpha.2', 'v0.3.1', 'v0.3.0']), {
          status: 200,
        })
      }
      return new Response('{}', { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-available', { version: '0.4.0-alpha.2' })
      return null
    })

    const state = await service.check(true)

    expect(state).toMatchObject({
      status: 'available',
      version: '0.4.0-alpha.2',
      stableVersion: '0.3.1',
      prereleaseVersion: '0.4.0-alpha.2',
    })
  })

  it('keeps both channel versions on a stable check when alpha is enabled', async () => {
    const { updater, service } = setup()
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input).endsWith('/releases.atom')) {
        return new Response(
          releaseFeed(['v1.3.1-alpha.1', 'v1.3.0', 'v1.2.3']),
          { status: 200 },
        )
      }
      return new Response('{}', { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    updater.checkForUpdates.mockResolvedValue({ updateInfo: { version: '1.3.0' } })

    const state = await service.check(true, 'stable')

    expect(state).toMatchObject({
      version: '1.3.0',
      stableVersion: '1.3.0',
      prereleaseVersion: '1.3.1-alpha.1',
    })
  })

  it('keeps the channel versions when a later check cannot resolve them', async () => {
    const { updater, service } = setup()
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input).endsWith('/releases.atom')) {
        return new Response(releaseFeed(['v1.3.1-alpha.1', 'v1.3.0', 'v1.2.3']), {
          status: 200,
        })
      }
      return new Response('{}', { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-available', { version: '1.3.0' })
      return null
    })
    await service.check(true, 'stable')

    // The feed is unreachable now: the versions already on screen stay there
    // instead of collapsing to an unknown channel.
    fetchMock.mockImplementation(async () => {
      throw new Error('offline')
    })
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-available', { version: '1.3.1-alpha.1' })
      return null
    })
    const state = await service.check(true, 'alpha', true)

    expect(state).toMatchObject({
      version: '1.3.1-alpha.1',
      stableVersion: '1.3.0',
      prereleaseVersion: '1.3.1-alpha.1',
    })
  })

  it('replaces a cached alpha version with the one just checked from self-hosted metadata', async () => {
    const { updater, service } = setup(
      { currentVersion: '0.4.0-alpha.7' },
      { metadataBaseUrl: METADATA_BASE },
    )
    let offline = false
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const raw = String(input)
        if (raw === GITHUB_LATEST_RELEASE_URL || raw.endsWith('/releases.atom')) {
          if (offline) {
            throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
          }
          return new Response(releaseFeed(['v0.4.0-alpha.7', 'v0.3.0']), { status: 200 })
        }
        const url = new URL(raw)
        if (url.pathname === '/latest.yml') return new Response('version: 0.3.0')
        if (url.pathname === '/alpha.yml') {
          return new Response(`version: ${offline ? '0.4.0-alpha.8' : '0.4.0-alpha.7'}`)
        }
        return new Response('{}', { status: 200 })
      }),
    )
    updater.checkForUpdates.mockImplementationOnce(async () => {
      updater.emit('update-not-available', { version: '0.4.0-alpha.7' })
      return { updateInfo: { version: '0.4.0-alpha.7' } }
    })
    await service.check(true, 'alpha', true)

    // A later check cannot reach GitHub, so the cached alpha.7 from the earlier
    // check has to give way to the self-hosted channel's alpha.8.
    offline = true
    updater.checkForUpdates.mockImplementationOnce(async () => {
      updater.emit('update-available', { version: '0.4.0-alpha.8' })
      return { updateInfo: { version: '0.4.0-alpha.8' } }
    })

    const state = await service.check(true, 'alpha', true)

    expect(state).toMatchObject({
      status: 'available',
      version: '0.4.0-alpha.8',
      metadataSource: 'self-hosted',
      stableVersion: '0.3.0',
      prereleaseVersion: '0.4.0-alpha.8',
    })
  })

  it('keeps the channel versions while a plain check runs', async () => {
    const { updater, service } = setup()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) =>
        String(input).endsWith('/releases.atom')
          ? new Response(releaseFeed(['v1.3.1-alpha.1', 'v1.3.0']), { status: 200 })
          : new Response('{}', { status: 200 }),
      ),
    )
    updater.checkForUpdates.mockResolvedValue({ updateInfo: { version: '1.3.0' } })
    await service.check(true, 'stable')

    let finish: (() => void) | null = null
    updater.checkForUpdates.mockImplementation(
      () => new Promise((resolve) => (finish = () => resolve(null))),
    )
    const pending = service.check()
    expect(service.getState()).toMatchObject({
      status: 'checking',
      stableVersion: '1.3.0',
      prereleaseVersion: '1.3.1-alpha.1',
    })
    finish!()
    await pending
  })

  it('reports the checked channel without fetching the other one', async () => {
    const { updater, service } = setup()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    updater.checkForUpdates.mockResolvedValue({ updateInfo: { version: '1.3.0' } })

    const state = await service.check()

    expect(state).toMatchObject({
      version: '1.3.0',
      stableVersion: '1.3.0',
      prereleaseVersion: null,
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('marks an available update from the event payload', async () => {
    const { updater, service, events } = setup()
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-available', {
        version: '1.3.0',
        releaseNotes: 'Fixed things',
        releaseDate: '2026-10-01T00:00:00.000Z',
      })
      return null
    })

    const state = await service.check()

    expect(state).toMatchObject({
      status: 'available',
      version: '1.3.0',
      releaseNotes: 'Fixed things',
      releaseDate: '2026-10-01T00:00:00.000Z',
      metadataSource: 'github',
      metadataUrl: null,
      downloadUrl: null,
    })
    expect(events.map((event) => event.status)).toEqual([
      'checking',
      'available',
      'available',
      'available',
    ])
    expect(events.at(-1)).toMatchObject({ metadataSource: 'github' })
  })

  it('records the planned download address from the update files', async () => {
    const { updater, service } = setup(
      {},
      { metadataBaseUrl: 'https://updates.example.test' },
    )
    stubGithubReachable()
    provideUpdateFiles(updater)
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-available', { version: '1.3.0' })
      return null
    })

    const state = await service.check()

    expect(state).toMatchObject({
      status: 'available',
      metadataSource: 'github',
      downloadUrl: GITHUB_INSTALLER_URL,
    })
  })

  it('falls back to the check result when no event fires', async () => {
    const { updater, service } = setup()
    updater.checkForUpdates.mockResolvedValue({
      updateInfo: {
        version: '1.3.0',
        releaseNotes: [{ note: 'First' }, { note: 'Second' }],
      },
    })

    const state = await service.check()

    expect(state.status).toBe('available')
    expect(state.releaseNotes).toBe('First\n\nSecond')
  })

  it('reports up-to-date versions as not available', async () => {
    const { updater, service } = setup()
    updater.checkForUpdates.mockResolvedValue({ updateInfo: { version: '1.2.3' } })

    const state = await service.check()

    expect(state.status).toBe('not-available')
    expect(state.version).toBe('1.2.3')
  })

  it('surfaces check failures and updater errors', async () => {
    const failing = setup()
    failing.updater.checkForUpdates.mockRejectedValue(new Error('offline'))
    expect((await failing.service.check()).error).toBe('offline')

    const emitted = setup()
    emitted.updater.emit('error', new Error('bad signature'))
    expect(emitted.service.getState()).toMatchObject({
      status: 'error',
      error: 'bad signature',
    })
  })

  it('goes straight to the first-party metadata when GitHub does not answer', async () => {
    const { updater, service, events } = setup(
      {},
      { metadataBaseUrl: 'https://updates.example.test/' },
    )
    stubGithubReachable(false)
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-available', { version: '1.3.0' })
      return null
    })

    const state = await service.check()

    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1)
    expect(updater.setFeedURL).toHaveBeenNthCalledWith(1, selfHostedFeed('latest'))
    expect(updater.setFeedURL).toHaveBeenNthCalledWith(2, {
      provider: 'github',
      owner: 'NotaDown',
      repo: 'NotaDown',
    })
    expect(state).toMatchObject({
      status: 'available',
      version: '1.3.0',
      error: null,
      metadataSource: 'self-hosted',
      metadataUrl: `${METADATA_BASE}/latest.yml`,
    })
    expect(events.some((event) => event.status === 'error')).toBe(false)
  })

  it('checks the alpha channel of the self-hosted source', async () => {
    const { updater, service } = setup(
      { currentVersion: '0.3.0' },
      { metadataBaseUrl: METADATA_BASE },
    )
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const raw = String(input)
        if (raw === GITHUB_LATEST_RELEASE_URL || raw.endsWith('/releases.atom')) {
          throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
        }
        const url = new URL(raw)
        if (url.pathname === '/latest.yml') return new Response('version: 0.3.0')
        if (url.pathname === '/alpha.yml') {
          return new Response('version: 0.3.0-alpha.5')
        }
        return new Response('{}', { status: 200 })
      }),
    )
    updater.checkForUpdates.mockImplementationOnce(async () => {
      updater.emit('update-not-available', { version: '0.3.0-alpha.5' })
      return { updateInfo: { version: '0.3.0-alpha.5' } }
    })

    const state = await service.check(true)

    expect(updater.setFeedURL).toHaveBeenNthCalledWith(1, selfHostedFeed('alpha'))
    expect(state).toMatchObject({
      status: 'not-available',
      version: '0.3.0-alpha.5',
      metadataSource: 'self-hosted',
      metadataUrl: `${METADATA_BASE}/alpha.yml`,
      stableVersion: '0.3.0',
      prereleaseVersion: '0.3.0-alpha.5',
    })
  })

  it('reports a failing alpha channel instead of checking the stable one', async () => {
    const { updater, service } = setup({}, { metadataBaseUrl: METADATA_BASE })
    stubGithubReachable(false)
    updater.checkForUpdates.mockRejectedValueOnce(missingChannelError())

    const state = await service.check(true)

    expect(updater.setFeedURL).toHaveBeenNthCalledWith(1, selfHostedFeed('alpha'))
    expect(updater.setFeedURL).toHaveBeenNthCalledWith(2, {
      provider: 'github',
      owner: 'NotaDown',
      repo: 'NotaDown',
    })
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1)
    expect(state.status).toBe('error')
    expect(state.error).toContain('GitHub is unreachable')
    expect(state.error).toContain('alpha.yml')
  })

  it('checks the first-party metadata when the GitHub check fails', async () => {
    const { updater, service, events } = setup(
      {},
      { metadataBaseUrl: 'https://updates.example.test/' },
    )
    stubGithubReachable()
    updater.checkForUpdates
      .mockImplementationOnce(async () => {
        updater.emit('error', new Error('getaddrinfo ENOTFOUND github.com'))
        throw new Error('getaddrinfo ENOTFOUND github.com')
      })
      .mockImplementationOnce(async () => {
        updater.emit('update-available', { version: '1.3.0' })
        return null
      })

    const state = await service.check()

    expect(updater.setFeedURL).toHaveBeenNthCalledWith(1, selfHostedFeed('latest'))
    expect(updater.setFeedURL).toHaveBeenNthCalledWith(2, {
      provider: 'github',
      owner: 'NotaDown',
      repo: 'NotaDown',
    })
    expect(state).toMatchObject({
      status: 'available',
      version: '1.3.0',
      error: null,
      metadataSource: 'self-hosted',
      metadataUrl: `${METADATA_BASE}/latest.yml`,
    })
    expect(events.some((event) => event.status === 'error')).toBe(false)
  })

  it('reports the GitHub failure when the metadata source fails too', async () => {
    const { updater, service } = setup(
      {},
      { metadataBaseUrl: 'https://updates.example.test' },
    )
    stubGithubReachable()
    updater.checkForUpdates
      .mockRejectedValueOnce(new Error('github unreachable'))
      .mockRejectedValueOnce(new Error('metadata unreachable'))

    const state = await service.check()

    expect(state).toMatchObject({ status: 'error', error: 'github unreachable' })
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2)
    expect(updater.setFeedURL).toHaveBeenLastCalledWith({
      provider: 'github',
      owner: 'NotaDown',
      repo: 'NotaDown',
    })
  })

  it('reports the unreachable GitHub and the failed fallback when both are down', async () => {
    const { updater, service } = setup(
      {},
      { metadataBaseUrl: 'https://updates.example.test' },
    )
    stubGithubReachable(false)
    updater.checkForUpdates.mockRejectedValue(new Error('metadata unreachable'))

    const state = await service.check()

    expect(state.status).toBe('error')
    expect(state.error).toContain('GitHub is unreachable')
    expect(state.error).toContain('metadata unreachable')
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('keeps GitHub as the only source when GitHub answers', async () => {
    const { updater, service } = setup(
      {},
      { metadataBaseUrl: 'https://updates.example.test' },
    )
    const fetchMock = stubGithubReachable()
    updater.checkForUpdates.mockResolvedValue({ updateInfo: { version: '1.3.0' } })

    const state = await service.check()

    expect(state).toMatchObject({
      status: 'available',
      version: '1.3.0',
      metadataSource: 'github',
      metadataUrl: null,
    })
    expect(fetchMock).toHaveBeenCalledWith(
      GITHUB_LATEST_RELEASE_URL,
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
    expect(updater.setFeedURL).not.toHaveBeenCalled()
  })

  it('does not start a second check while one is running', async () => {
    const { updater, service } = setup()
    let release = () => {}
    const pending = new Promise<null>((resolve) => {
      release = () => resolve(null)
    })
    updater.checkForUpdates.mockImplementation(() => pending)

    const first = service.check()
    const second = service.check()
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1)

    release()
    await Promise.all([first, second])
  })

  it('tracks download progress through to the downloaded state', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    updater.downloadUpdate.mockImplementation(async () => {
      updater.emit('download-progress', {
        percent: 42,
        transferred: 420,
        total: 1000,
        bytesPerSecond: 100,
      })
    })

    await service.download()
    expect(service.getState()).toMatchObject({
      status: 'downloading',
      progress: 0.42,
      transferred: 420,
      total: 1000,
      bytesPerSecond: 100,
    })

    updater.emit('update-downloaded', { version: '1.3.0' })
    expect(service.getState()).toMatchObject({ status: 'downloaded', progress: 1 })
  })

  it('cancels an active download without falling back or reporting an error', async () => {
    const { updater, service, cancellationTokens } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    let rejectDownload: (error: Error) => void = () => {}
    updater.downloadUpdate.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectDownload = reject
        }),
    )

    const pending = service.download()
    service.cancel()

    expect(service.getState()).toMatchObject({ status: 'cancelling', error: null })
    expect(cancellationTokens[0].cancel).toHaveBeenCalledOnce()
    updater.emit('download-progress', {
      percent: 75,
      transferred: 750,
      total: 1000,
      bytesPerSecond: 100,
    })
    expect(service.getState()).toMatchObject({ status: 'cancelling', progress: 0 })

    rejectDownload(new Error('cancelled'))
    await expect(pending).resolves.toBeUndefined()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(cancellationTokens[0].dispose).toHaveBeenCalledOnce()
    expect(service.getState()).toMatchObject({
      status: 'available',
      progress: null,
      transferred: null,
      total: null,
      bytesPerSecond: null,
      error: null,
    })

    updater.downloadUpdate.mockResolvedValue(undefined)
    await service.download()
    expect(cancellationTokens).toHaveLength(2)
  })

  it('aborts mirror probes when a download is cancelled', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)
    const fetchMock = vi.fn(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), {
            once: true,
          })
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const pending = service.download('mirror')
    service.cancel()
    await expect(pending).resolves.toBeUndefined()

    expect(fetchMock).toHaveBeenCalled()
    for (const call of fetchMock.mock.calls) {
      expect((call[1] as RequestInit).signal?.aborted).toBe(true)
    }
    expect(updater.downloadUpdate).not.toHaveBeenCalled()
    expect(service.getState()).toMatchObject({ status: 'available', error: null })
  })

  it('refuses to download without an available update', async () => {
    const { service } = setup()
    await expect(service.download()).rejects.toThrow('NO_UPDATE_AVAILABLE')
  })

  it('reports download failures and rethrows', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    updater.downloadUpdate.mockRejectedValue(new Error('disk full'))

    await expect(service.download()).rejects.toThrow('disk full')
    expect(service.getState()).toMatchObject({ status: 'error', error: 'disk full' })
  })

  it('uses GitHub directly when the download succeeds', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await service.download('auto')

    expect(fetchMock).not.toHaveBeenCalled()
    expect(updater.downloadUpdate).toHaveBeenCalledTimes(1)
    expect(updater.disableDifferentialDownload).toBe(false)
    expect(service.getState().downloadUrl).toBe(GITHUB_INSTALLER_URL)
  })

  it('falls back to a mirror when the GitHub download fails', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)

    let mirroredUrl = ''
    updater.downloadUpdate
      .mockRejectedValueOnce(new Error('github unreachable'))
      .mockImplementation(async () => {
        const update = updater.updateInfoAndProvider!
        mirroredUrl = update.provider.resolveFiles(update.info)[0].url.href
      })

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input).startsWith(`${MIRROR_PRIMARY}/`)) {
        return mirrorProbeResponse()
      }
      return new Response('forbidden', { status: 403 })
    })
    vi.stubGlobal('fetch', fetchMock)

    await service.download('auto')

    expect(mirroredUrl).toBe(MIRRORED_INSTALLER_URL)
    expect(updater.downloadUpdate).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenCalledTimes(1 + FIRST_PROXY_TIER.length)
    const requestedUrls = fetchMock.mock.calls.map(([input]) => String(input))
    expect(requestedUrls[0]).toBe(CNB_INSTALLER_URL)
    for (const [input] of fetchMock.mock.calls.slice(1)) {
      expect(FIRST_PROXY_HOSTS).toContain(new URL(String(input)).host)
    }
    expect(updater.disableDifferentialDownload).toBe(false)
    expect(service.getState()).toMatchObject({
      status: 'downloading',
      error: null,
      downloadUrl: MIRRORED_INSTALLER_URL,
    })
  })

  it('downloads from the CNB release mirror before any GitHub proxy', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)

    const urls: string[] = []
    updater.downloadUpdate.mockImplementation(async () => {
      const update = updater.updateInfoAndProvider!
      urls.push(update.provider.resolveFiles(update.info)[0].url.href)
    })
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input) === CNB_INSTALLER_URL) return mirrorProbeResponse()
      return new Response('forbidden', { status: 403 })
    })
    vi.stubGlobal('fetch', fetchMock)

    await service.download('mirror')

    expect(urls).toEqual([CNB_INSTALLER_URL])
    expect(updater.downloadUpdate).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(CNB_INSTALLER_URL)
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).toEqual({
      Range: 'bytes=0-0',
    })
    expect(updater.disableDifferentialDownload).toBe(false)
    expect(service.getState()).toMatchObject({
      status: 'downloading',
      error: null,
      downloadUrl: CNB_INSTALLER_URL,
    })
  })

  it('falls through to the GitHub proxies when the CNB mirror has no copy', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)

    const urls: string[] = []
    updater.downloadUpdate.mockImplementation(async () => {
      const update = updater.updateInfoAndProvider!
      urls.push(update.provider.resolveFiles(update.info)[0].url.href)
    })
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input).startsWith('https://cnb.cool/')) {
        return new Response('{"error":"not found"}', {
          status: 404,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (String(input).startsWith(`${MIRROR_PRIMARY}/`)) {
        return mirrorProbeResponse()
      }
      return new Response('forbidden', { status: 403 })
    })
    vi.stubGlobal('fetch', fetchMock)

    await service.download('mirror')

    expect(urls).toEqual([MIRRORED_INSTALLER_URL])
    expect(fetchMock.mock.calls[0][0]).toBe(CNB_INSTALLER_URL)
    expect(service.getState().downloadUrl).toBe(MIRRORED_INSTALLER_URL)
  })

  it('moves from a failing CNB tier to the next GitHub proxy tier', async () => {
    const { updater, service } = setup(
      {},
      {
        mirrorTiers: [
          [{ kind: 'cnb', repo: 'org/releases', tag: 'update' }],
          [{ kind: 'github-proxy', base: 'https://second-group.test' }],
        ],
      },
    )
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)

    const urls: string[] = []
    updater.downloadUpdate.mockImplementation(async () => {
      const update = updater.updateInfoAndProvider!
      urls.push(update.provider.resolveFiles(update.info)[0].url.href)
    })
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input).startsWith('https://cnb.cool/')) {
        return new Response('forbidden', { status: 403 })
      }
      return mirrorProbeResponse()
    })
    vi.stubGlobal('fetch', fetchMock)

    await service.download('mirror')

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://cnb.cool/org/releases/-/releases/download/update/NotaDown.1.3.0-x64.exe',
    )
    expect(urls).toEqual([mirrorDownloadUrl('https://second-group.test')])
  })

  it('races mirrors of different kinds inside one tier', async () => {
    const { updater, service } = setup(
      {},
      {
        mirrorTiers: [
          [
            { kind: 'cnb', repo: 'org/releases', tag: 'update' },
            { kind: 'github-proxy', base: 'https://proxy.test' },
          ],
        ],
      },
    )
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)

    const urls: string[] = []
    updater.downloadUpdate.mockImplementation(async () => {
      const update = updater.updateInfoAndProvider!
      urls.push(update.provider.resolveFiles(update.info)[0].url.href)
    })
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input).startsWith('https://cnb.cool/')) {
        return new Response('{"error":"not found"}', { status: 404 })
      }
      return mirrorProbeResponse()
    })
    vi.stubGlobal('fetch', fetchMock)

    await service.download('mirror')

    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      'https://cnb.cool/org/releases/-/releases/download/update/NotaDown.1.3.0-x64.exe',
      mirrorDownloadUrl('https://proxy.test'),
    ])
    expect(urls).toEqual([mirrorDownloadUrl('https://proxy.test')])
  })

  it('moves to the next proxy tier only after the whole first tier fails', async () => {
    const { updater, service } = setup(
      {},
      {
        mirrorTiers: [
          [{ kind: 'github-proxy', base: 'https://first-group.test' }],
          [{ kind: 'github-proxy', base: 'https://second-group.test' }],
        ],
      },
    )
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)

    const urls: string[] = []
    updater.downloadUpdate.mockImplementation(async () => {
      const update = updater.updateInfoAndProvider!
      urls.push(update.provider.resolveFiles(update.info)[0].url.href)
    })
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input).startsWith('https://first-group.test/')) {
        return new Response('forbidden', { status: 403 })
      }
      return mirrorProbeResponse()
    })
    vi.stubGlobal('fetch', fetchMock)

    await service.download('mirror')

    expect(urls).toEqual([mirrorDownloadUrl('https://second-group.test')])
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).startsWith('https://first-group.test/'),
      ),
    ).toBe(true)
  })

  it('does not probe later tiers when the first tier succeeds', async () => {
    const { updater, service } = setup(
      {},
      {
        mirrorTiers: [
          [{ kind: 'github-proxy', base: 'https://first-group.test' }],
          [{ kind: 'github-proxy', base: 'https://second-group.test' }],
        ],
      },
    )
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)

    const urls: string[] = []
    updater.downloadUpdate.mockImplementation(async () => {
      const update = updater.updateInfoAndProvider!
      urls.push(update.provider.resolveFiles(update.info)[0].url.href)
    })
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input).startsWith('https://first-group.test/')) {
        return mirrorProbeResponse()
      }
      return new Response('forbidden', { status: 403 })
    })
    vi.stubGlobal('fetch', fetchMock)

    await service.download('mirror')

    expect(urls).toEqual([mirrorDownloadUrl('https://first-group.test')])
    expect(
      fetchMock.mock.calls.every(([input]) =>
        String(input).startsWith('https://first-group.test/'),
      ),
    ).toBe(true)
  })

  it('retries the same mirror when it appears in a later tier', async () => {
    const { updater, service } = setup(
      {},
      {
        mirrorTiers: [
          [{ kind: 'github-proxy', base: 'https://shared-group.test' }],
          [{ kind: 'github-proxy', base: 'https://shared-group.test' }],
        ],
      },
    )
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)

    const urls: string[] = []
    updater.downloadUpdate
      .mockImplementationOnce(async () => {
        const update = updater.updateInfoAndProvider!
        urls.push(update.provider.resolveFiles(update.info)[0].url.href)
        throw new Error('first attempt failed')
      })
      .mockImplementation(async () => {
        const update = updater.updateInfoAndProvider!
        urls.push(update.provider.resolveFiles(update.info)[0].url.href)
      })
    const fetchMock = vi.fn(async () => mirrorProbeResponse())
    vi.stubGlobal('fetch', fetchMock)

    await service.download('mirror')

    expect(urls).toEqual([
      mirrorDownloadUrl('https://shared-group.test'),
      mirrorDownloadUrl('https://shared-group.test'),
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('downloads only from a mirror when the source is mirror', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)

    const urls: string[] = []
    updater.downloadUpdate.mockImplementation(async () => {
      const update = updater.updateInfoAndProvider!
      urls.push(update.provider.resolveFiles(update.info)[0].url.href)
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        if (String(input).startsWith(`${MIRROR_PRIMARY}/`)) {
          return new Response(null, {
            status: 206,
            headers: {
              'content-type': 'application/octet-stream',
              'content-range': 'bytes 0-0/1000',
            },
          })
        }
        return new Response('forbidden', { status: 403 })
      }),
    )

    await service.download('mirror')

    expect(urls).toEqual([MIRRORED_INSTALLER_URL])
    expect(updater.downloadUpdate).toHaveBeenCalledTimes(1)
  })

  it('does not fall back to GitHub when a mirror-only download has no target', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(service.download('mirror')).rejects.toThrow('No update mirror answered')

    expect(updater.downloadUpdate).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(service.getState()).toMatchObject({ status: 'error' })
  })

  it('tries another mirror when the first mirror download fails', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)

    const hosts: string[] = []
    updater.downloadUpdate.mockImplementation(async () => {
      const update = updater.updateInfoAndProvider!
      const url = update.provider.resolveFiles(update.info)[0].url
      hosts.push(url.host)
      if (hosts.length < 3) throw new Error(`attempt ${hosts.length}`)
    })

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input)
        if (
          url.startsWith(`${MIRROR_PRIMARY}/`) ||
          url.startsWith(`${MIRROR_SECONDARY}/`)
        ) {
          return new Response(null, {
            status: 206,
            headers: {
              'content-type': 'application/octet-stream',
              'content-range': 'bytes 0-0/1000',
            },
          })
        }
        return new Response('forbidden', { status: 403 })
      }),
    )

    await service.download('auto')

    expect(hosts).toEqual([GITHUB_HOST, ...MIRROR_HOSTS.slice(0, 2)])
  })

  it('skips the direct GitHub download when the update came from the self-hosted channel', async () => {
    const { updater, service } = setup(
      {},
      { metadataBaseUrl: 'https://updates.example.test' },
    )
    stubGithubReachable(false)
    provideUpdateFiles(updater)
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-available', { version: '1.3.0' })
      return null
    })

    expect((await service.check()).metadataSource).toBe('self-hosted')

    const urls: string[] = []
    updater.downloadUpdate.mockImplementation(async () => {
      const update = updater.updateInfoAndProvider!
      urls.push(update.provider.resolveFiles(update.info)[0].url.href)
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input)
        if (url.startsWith(`${MIRROR_PRIMARY}/`)) {
          return new Response(null, {
            status: 206,
            headers: {
              'content-type': 'application/octet-stream',
              'content-range': 'bytes 0-0/1000',
            },
          })
        }
        return new Response('forbidden', { status: 403 })
      }),
    )

    await service.download('auto')

    expect(urls).toEqual([MIRRORED_INSTALLER_URL])
  })

  it('still tries GitHub directly when the update came from GitHub', async () => {
    const { updater, service } = setup(
      {},
      { metadataBaseUrl: 'https://updates.example.test' },
    )
    stubGithubReachable()
    provideUpdateFiles(updater)
    updater.checkForUpdates.mockImplementation(async () => {
      updater.emit('update-available', { version: '1.3.0' })
      return null
    })

    expect((await service.check()).metadataSource).toBe('github')

    const hosts: string[] = []
    updater.downloadUpdate.mockImplementation(async () => {
      const update = updater.updateInfoAndProvider!
      hosts.push(update.provider.resolveFiles(update.info)[0].url.host)
    })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await service.download('auto')

    expect(hosts).toEqual(['github.com'])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps GitHub-only downloads away from mirrors', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)
    updater.downloadUpdate.mockRejectedValue(new Error('offline'))
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(service.download('github')).rejects.toThrow('offline')

    expect(fetchMock).not.toHaveBeenCalled()
    expect(service.getState()).toMatchObject({ status: 'error', error: 'offline' })
  })

  it('reports the GitHub failure when every mirror is unreachable', async () => {
    const { updater, service } = setup()
    updater.emit('update-available', { version: '1.3.0' })
    provideUpdateFiles(updater)
    updater.downloadUpdate.mockRejectedValue(new Error('github unreachable'))
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('blocked', { status: 403 })),
    )

    await expect(service.download('auto')).rejects.toThrow('github unreachable')

    expect(updater.downloadUpdate).toHaveBeenCalledTimes(1)
    expect(service.getState()).toMatchObject({
      status: 'error',
      error: 'github unreachable',
    })
  })

  it('only installs a downloaded update', () => {
    const { updater, service } = setup()
    expect(() => service.install()).toThrow('NO_UPDATE_DOWNLOADED')

    updater.emit('update-available', { version: '1.3.0' })
    updater.emit('update-downloaded', { version: '1.3.0' })
    service.install()

    expect(updater.quitAndInstall).toHaveBeenCalledWith(false, true)
  })
})
