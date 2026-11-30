import {
  APP_NAME,
  DESKTOP_APP_NAME_ARG,
  DESKTOP_ASSET_SCHEME,
  DESKTOP_CLOSE_REQUEST_CHANNEL,
  DESKTOP_OPEN_FILES_CHANNEL,
  DESKTOP_TITLE_BAR_ARG,
  DESKTOP_UPDATE_EVENTS_CHANNEL,
} from '@notadown/shared'
import { app, BrowserWindow, nativeTheme, net, protocol, shell } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { getWindowChrome, resolveWindowChrome, TITLE_BAR_OVERLAY_HEIGHT } from './chrome'
import { stopAllFileWatches } from './document-watch'
import { registerIpcHandlers } from './ipc'
import { installMenu } from './menu'
import { resolveMenuLocale } from './menu-labels'
import { queueOpenFiles } from './open-files'
import { loadSettings } from './state'
import { createDesktopUpdateService } from './updater'
import {
  allowAppQuit,
  allowWindowClose,
  isAppQuitAllowed,
  isWindowCloseAllowed,
} from './window-close'
import { stopWatch } from './workspace'

const APP_USER_MODEL_ID = 'com.notadown.app'

const isDev = !app.isPackaged
const DEV_APP_NAME = `${APP_NAME} Dev`
const DEV_APP_USER_MODEL_ID = `${APP_USER_MODEL_ID}.dev`

// The dev name also gives the unpackaged app its own default userData
// directory, keeping its single-instance lock and settings separate.
app.setName(isDev ? DEV_APP_NAME : APP_NAME)

protocol.registerSchemesAsPrivileged([
  {
    scheme: DESKTOP_ASSET_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      bypassCSP: true,
    },
  },
])

const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL
const RENDERER_INDEX = path.join(__dirname, '../renderer/index.html')
const RENDERER_URL = pathToFileURL(RENDERER_INDEX).toString()
const WINDOW_ICON = path.join(
  __dirname,
  `${isDev ? 'icon-dev' : 'icon'}.${process.platform === 'win32' ? 'ico' : 'png'}`,
)

async function recreateWindow(): Promise<void> {
  await resolveWindowChrome()
  const previous = BrowserWindow.getAllWindows()[0] ?? null
  createWindow()
  if (previous) {
    allowWindowClose(previous)
    previous.close()
  }
}

function createWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin'
  const chrome = getWindowChrome()
  const integrated = chrome.titleBarMode === 'integrated'
  const frameOptions = integrated
    ? isMac
      ? { titleBarStyle: 'hiddenInset' as const }
      : {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: {
            color: chrome.overlay.color,
            symbolColor: chrome.overlay.symbolColor,
            height: TITLE_BAR_OVERLAY_HEIGHT,
          },
        }
    : {}

  const window = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 720,
    minHeight: 480,
    icon: WINDOW_ICON,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1d21' : '#ffffff',
    autoHideMenuBar: integrated && !isMac,
    ...frameOptions,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: [
        `${DESKTOP_TITLE_BAR_ARG}${chrome.titleBarMode}`,
        `${DESKTOP_APP_NAME_ARG}${app.getName()}`,
      ],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  })

  window.once('ready-to-show', () => window.show())

  // The renderer decides whether unsaved changes may be discarded, so the
  // close request is forwarded instead of closing the window right away.
  window.on('close', (event) => {
    if (isWindowCloseAllowed(window)) return
    event.preventDefault()
    window.webContents.send(DESKTOP_CLOSE_REQUEST_CHANNEL, false)
  })

  // A dead renderer can no longer answer the close request.
  window.webContents.on('render-process-gone', () => {
    allowWindowClose(window)
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:)/i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    if (DEV_SERVER_URL && url.startsWith(DEV_SERVER_URL)) return
    if (!DEV_SERVER_URL && url.startsWith(RENDERER_URL)) return
    event.preventDefault()
    if (/^https?:/i.test(url)) void shell.openExternal(url)
  })

  if (DEV_SERVER_URL) {
    void window.loadURL(DEV_SERVER_URL)
  } else {
    void window.loadFile(RENDERER_INDEX)
  }

  return window
}

function assetFilePath(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl)
    if (url.host !== 'local') return null
    let filePath = decodeURIComponent(url.pathname)
    if (/^\/[A-Za-z]:[\\/]/.test(filePath)) {
      filePath = filePath.slice(1)
    } else if (filePath.startsWith('//')) {
      filePath = filePath.slice(1)
    }
    return path.isAbsolute(filePath) ? filePath : null
  } catch {
    return null
  }
}

function focusWindow(): void {
  const window = BrowserWindow.getAllWindows()[0]
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.focus()
}

function notifyOpenFiles(): void {
  const window = BrowserWindow.getAllWindows()[0]
  if (!window || window.isDestroyed()) return
  window.webContents.send(DESKTOP_OPEN_FILES_CHANNEL)
}

const hasLock = app.requestSingleInstanceLock()

if (!hasLock) {
  app.quit()
} else {
  queueOpenFiles(process.argv.slice(1))

  app.on('open-file', (event, filePath) => {
    event.preventDefault()
    queueOpenFiles([filePath])
    notifyOpenFiles()
  })

  app.on('second-instance', (_event, argv, workingDirectory) => {
    queueOpenFiles(argv.slice(1), workingDirectory)
    focusWindow()
    notifyOpenFiles()
  })

  void app.whenReady().then(async () => {
    app.setAppUserModelId(isDev ? DEV_APP_USER_MODEL_ID : APP_USER_MODEL_ID)
    if (isDev && process.platform === 'darwin') app.dock?.setIcon(WINDOW_ICON)

    protocol.handle(DESKTOP_ASSET_SCHEME, (request) => {
      const filePath = assetFilePath(request.url)
      if (!filePath) return new Response('Not found', { status: 404 })
      return net.fetch(pathToFileURL(filePath).toString())
    })

    // Single IO-bound read. resolveWindowChrome receives the cached result so
    // no duplicate settings.json read happens before the window is created.
    const settings = await loadSettings()
    await resolveWindowChrome(settings)

    // Window creation kicks off renderer load immediately; everything below
    // (menu install, IPC handlers) runs in parallel with that load.
    createWindow()

    const menuTarget = () => BrowserWindow.getAllWindows()[0] ?? null
    let menuLocale = resolveMenuLocale(settings?.locale, app.getLocale())
    installMenu(menuTarget, menuLocale)
    const updateService = createDesktopUpdateService((snapshot) => {
      for (const window of BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) {
          window.webContents.send(DESKTOP_UPDATE_EVENTS_CHANNEL, snapshot)
        }
      }
    })
    registerIpcHandlers(
      (next) => {
        const locale = resolveMenuLocale(next.locale, app.getLocale())
        if (locale === menuLocale) return
        menuLocale = locale
        installMenu(menuTarget, locale)
      },
      () => void recreateWindow(),
      updateService,
    )

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('before-quit', (event) => {
    if (!isAppQuitAllowed()) {
      const window = BrowserWindow.getAllWindows()[0]
      if (window && !window.isDestroyed() && !isWindowCloseAllowed(window)) {
        event.preventDefault()
        window.webContents.send(DESKTOP_CLOSE_REQUEST_CHANNEL, true)
        return
      }
      allowAppQuit()
    }
    stopWatch()
    stopAllFileWatches()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
