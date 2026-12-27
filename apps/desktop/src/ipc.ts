import { app, BrowserWindow, ipcMain, shell } from 'electron'
import {
  DESKTOP_INVOKE_CHANNEL,
  type AppSettings,
  type HistoryOptions,
  type HistorySnapshotInput,
  type SearchOptions,
  type SessionState,
  type UpdateChannel,
} from '@notadown/shared'
import {
  getWindowChrome,
  TITLE_BAR_OVERLAY_HEIGHT,
  updateOverlayColors,
} from './chrome'
import { exportHtml, exportPdf } from './export'
import { normalizeError } from './errors'
import * as documentWatch from './document-watch'
import * as history from './history'
import { takeOpenFiles } from './open-files'
import * as state from './state'
import type { UpdateService } from './update-service'
import { allowAppQuit, confirmWindowClose } from './window-close'
import * as workspace from './workspace'

// Keep in sync with productName in electron-builder.yml — Settings resolves the
// RegisteredApplications value name written by the installer.
const DEFAULT_APP_SETTINGS_NAME = 'NotaDown'

export function registerIpcHandlers(
  onSettingsSaved?: (settings: AppSettings) => void,
  onRecreateWindow?: () => void,
  updateService?: UpdateService,
): void {
  ipcMain.handle(
    DESKTOP_INVOKE_CHANNEL,
    async (event, method: string, ...args: unknown[]): Promise<unknown> => {
      const window = BrowserWindow.fromWebContents(event.sender)
      try {
        return await dispatch(
          method,
          window,
          args,
          onSettingsSaved,
          onRecreateWindow,
          updateService,
        )
      } catch (error) {
        throw normalizeError(error)
      }
    },
  )
}

async function dispatch(
  method: string,
  window: BrowserWindow | null,
  args: unknown[],
  onSettingsSaved?: (settings: AppSettings) => void,
  onRecreateWindow?: () => void,
  updateService?: UpdateService,
): Promise<unknown> {
  switch (method) {
    case 'getVersion':
      return app.getVersion()
    case 'getPlatform':
      return process.platform

    case 'openWorkspace':
      return workspace.openWorkspace(window)
    case 'restoreWorkspace':
      return workspace.restoreWorkspace(String(args[0] ?? ''))
    case 'closeWorkspace':
      workspace.closeWorkspace()
      return undefined
    case 'listWorkspaceDirectory':
      return workspace.listWorkspaceDirectory(String(args[0] ?? ''))
    case 'findWorkspaceFiles':
      return workspace.findWorkspaceFiles(
        String(args[0] ?? ''),
        typeof args[1] === 'number' ? args[1] : undefined,
      )
    case 'readWorkspaceFile':
      return workspace.readWorkspaceFile(String(args[0] ?? ''))
    case 'writeWorkspaceFile':
      return workspace.writeWorkspaceFile(String(args[0] ?? ''), String(args[1] ?? ''))
    case 'createWorkspaceFile':
      await workspace.createWorkspaceFile(String(args[0] ?? ''), String(args[1] ?? ''))
      return undefined
    case 'createWorkspaceDirectory':
      await workspace.createWorkspaceDirectory(String(args[0] ?? ''))
      return undefined
    case 'renameWorkspaceEntry':
      await workspace.renameWorkspaceEntry(
        String(args[0] ?? ''),
        String(args[1] ?? ''),
      )
      return undefined
    case 'copyWorkspaceEntry':
      await workspace.copyWorkspaceEntry(
        String(args[0] ?? ''),
        String(args[1] ?? ''),
      )
      return undefined
    case 'moveWorkspaceEntry':
      await workspace.moveWorkspaceEntry(String(args[0] ?? ''), String(args[1] ?? ''))
      return undefined
    case 'deleteWorkspaceEntry':
      await workspace.deleteWorkspaceEntry(String(args[0] ?? ''))
      return undefined
    case 'revealWorkspaceEntry':
      await workspace.revealWorkspaceEntry(String(args[0] ?? ''))
      return undefined
    case 'revealFile':
      await workspace.revealFile(String(args[0] ?? ''))
      return undefined
    case 'renameFile':
      return workspace.renameFile(String(args[0] ?? ''), String(args[1] ?? ''))
    case 'deleteFile':
      await workspace.deleteFile(String(args[0] ?? ''))
      return undefined

    case 'openFileDialog':
      return workspace.openFileDialog(window)
    case 'readFile':
      return workspace.readAbsoluteFile(String(args[0] ?? ''))
    case 'writeFile':
      return workspace.writeAbsoluteFile(String(args[0] ?? ''), String(args[1] ?? ''))
    case 'saveFileDialog':
      return workspace.saveFileDialog(
        window,
        String(args[0] ?? ''),
        String(args[1] ?? ''),
        typeof args[2] === 'string' ? args[2] : null,
      )
    case 'statFile':
      return workspace.statFile(String(args[0] ?? ''))

    case 'writeImageFile':
      return workspace.writeImageFile(
        String(args[0] ?? ''),
        args[1] as Uint8Array,
        String(args[2] ?? ''),
      )
    case 'readAsset':
      return workspace.readAsset(String(args[0] ?? ''))

    case 'searchWorkspace':
      return workspace.searchWorkspace(
        String(args[0] ?? ''),
        args[1] as SearchOptions | undefined,
      )
    case 'startWatch':
      if (!window) throw new Error('NO_WINDOW')
      workspace.startWatch(window)
      return undefined
    case 'setWatchDirectories':
      workspace.setWatchDirectories(Array.isArray(args[0]) ? (args[0] as string[]) : [])
      return undefined
    case 'startFileWatch':
      if (!window) throw new Error('NO_WINDOW')
      documentWatch.startFileWatch(String(args[0] ?? ''), window)
      return undefined
    case 'stopFileWatch':
      documentWatch.stopFileWatch(String(args[0] ?? ''))
      return undefined

    case 'historySnapshot':
      return history.saveHistory(
        args[0] as HistorySnapshotInput,
        args[1] as HistoryOptions,
      )
    case 'historyList':
      return history.listHistory(typeof args[0] === 'string' ? args[0] : undefined)
    case 'historyRead':
      return history.readHistory(String(args[0] ?? ''))
    case 'historyDelete':
      await history.deleteHistory(String(args[0] ?? ''))
      return undefined
    case 'historyClear':
      await history.clearHistory()
      return undefined
    case 'historyDir':
      return history.historyDir()
    case 'openHistoryDir':
      await history.openHistoryDir()
      return undefined

    case 'loadSettings':
      return state.loadSettings()
    case 'saveSettings': {
      const settings = args[0] as AppSettings
      await state.saveSettings(settings)
      onSettingsSaved?.(settings)
      return undefined
    }
    case 'loadSession':
      return state.loadSession()
    case 'saveSession':
      await state.saveSession(args[0] as SessionState)
      return undefined
    case 'recreateWindow':
      onRecreateWindow?.()
      return undefined

    case 'exportHtml':
      return exportHtml(window, String(args[0] ?? ''), String(args[1] ?? ''))
    case 'exportPdf':
      return exportPdf(window, String(args[0] ?? ''), String(args[1] ?? ''))

    case 'setTitleBarOverlay': {
      const color = String(args[0] ?? '')
      const symbolColor = String(args[1] ?? '')
      updateOverlayColors(color, symbolColor)
      if (
        window &&
        process.platform !== 'darwin' &&
        getWindowChrome().titleBarMode === 'integrated'
      ) {
        try {
          window.setTitleBarOverlay({
            color,
            symbolColor,
            height: TITLE_BAR_OVERLAY_HEIGHT,
          })
        } catch {
          // The window may use a native title bar on unsupported platforms.
        }
      }
      return undefined
    }

    case 'openExternal': {
      const url = String(args[0] ?? '')
      if (!/^(https?:|mailto:)/i.test(url)) throw new Error('UNSUPPORTED')
      await shell.openExternal(url)
      return undefined
    }

    case 'openDefaultAppSettings': {
      if (process.platform !== 'win32') throw new Error('UNSUPPORTED')
      await shell.openExternal(
        `ms-settings:defaultapps?registeredAppUser=${DEFAULT_APP_SETTINGS_NAME}`,
      )
      return undefined
    }

    case 'openDevTools': {
      if (!window) throw new Error('NO_WINDOW')
      window.webContents.openDevTools()
      return undefined
    }

    case 'takeOpenFiles':
      return takeOpenFiles()

    case 'closeWindow':
      if (!window) throw new Error('NO_WINDOW')
      confirmWindowClose(window, args[0] === true)
      return undefined

    case 'checkForUpdate': {
      if (!updateService) throw new Error('UNSUPPORTED')
      const channel: UpdateChannel | undefined =
        args[1] === 'stable' || args[1] === 'alpha' ? args[1] : undefined
      return updateService.check(args[0] === true, channel, args[2] === true)
    }
    case 'downloadUpdate': {
      if (!updateService) throw new Error('UNSUPPORTED')
      const source =
        args[0] === 'github' || args[0] === 'mirror' ? args[0] : 'auto'
      await updateService.download(source)
      return undefined
    }
    case 'cancelUpdate':
      if (!updateService) throw new Error('UNSUPPORTED')
      updateService.cancel()
      return undefined
    case 'installUpdate':
      if (!updateService) throw new Error('UNSUPPORTED')
      allowAppQuit()
      updateService.install()
      return undefined

    default:
      throw new Error('UNSUPPORTED')
  }
}
