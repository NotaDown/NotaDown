import { readFileSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { autoUpdater, CancellationToken } from 'electron-updater'
import { UPDATE_METADATA_BASE_URL, type UpdateSnapshot } from '@notadown/shared'
import {
  createMockCancellationToken,
  createMockUpdater,
  mockReleaseChannels,
  readMockUpdateConfig,
} from './mock-updater'
import {
  createUpdateService,
  type UpdaterAdapter,
  type UpdateService,
} from './update-service'

// The desktop package omits its version in source and gets it injected at
// packaging time, so app.getVersion() reports Electron's version in dev.
function resolveCurrentVersion(): string {
  if (app.isPackaged) return app.getVersion()
  try {
    const rootPackage = JSON.parse(
      readFileSync(path.join(app.getAppPath(), '../../package.json'), 'utf8'),
    ) as { version?: string }
    return rootPackage.version ?? app.getVersion()
  } catch {
    return app.getVersion()
  }
}

export function createDesktopUpdateService(
  onChange: (snapshot: UpdateSnapshot) => void,
): UpdateService {
  // Unpackaged builds report `unsupported` before any check; the mock lets the
  // whole UI/IPC/state-machine path run without a release or network access.
  const mock = app.isPackaged ? null : readMockUpdateConfig(resolveCurrentVersion())
  if (mock) {
    console.info(`[NotaDown] update check is mocked: ${mock.scenario}`)
    const service = createUpdateService(
      createMockUpdater(mock),
      {
        currentVersion: mock.currentVersion,
        platform: process.platform,
        isPackaged: false,
        appImage: Boolean(process.env.APPIMAGE),
      },
      onChange,
      {
        forceSupported: true,
        metadataBaseUrl: null,
        fetchChannels: async () => mockReleaseChannels(mock),
        createCancellationToken: createMockCancellationToken,
      },
    )
    // 'github' skips the mirror probe, so switching the download source in
    // settings cannot send real requests while the mock is active.
    return { ...service, download: () => service.download('github') }
  }

  return createUpdateService(
    autoUpdater as unknown as UpdaterAdapter,
    {
      currentVersion: resolveCurrentVersion(),
      platform: process.platform,
      isPackaged: app.isPackaged,
      appImage: Boolean(process.env.APPIMAGE),
    },
    onChange,
    {
      metadataBaseUrl: UPDATE_METADATA_BASE_URL,
      createCancellationToken: () => new CancellationToken(),
    },
  )
}
