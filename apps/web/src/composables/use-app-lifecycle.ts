import { onBeforeUnmount, onMounted, watch } from 'vue'
import type { SessionState } from '@notadown/shared'
import { platform } from '@/platform'
import { flushAllEditors, refreshEditors } from '@/editor-registry'
import { saveCurrentSession } from '@/services/session'
import { useSettingsStore } from '@/stores/settings'
import { useTabsStore } from '@/stores/tabs'
import { useUiStore } from '@/stores/ui'
import { useUpdateStore } from '@/stores/update'
import { useWorkspaceStore } from '@/stores/workspace'
import { usesNativeTitleBar } from '@/window-chrome'
import type { AppCommands } from './use-app-commands'
import { maybePromptDefaultApp } from './use-default-app-guide'

export function useAppLifecycle(commands: AppCommands): void {
  const settings = useSettingsStore()
  const tabs = useTabsStore()
  const ui = useUiStore()
  const workspace = useWorkspaceStore()
  const update = useUpdateStore()

  const disposers: Array<() => void> = []
  let sessionTimer: number | null = null
  let historyTimer: number | null = null
  let resizeTimer: number | null = null
  let closePending = false
  let unloadAllowed = false

  onMounted(async () => {
    await settings.init()
    if (settings.settings.autoCheckUpdates) void update.checkSilently()

    disposers.push(platform.onMenuCommand((command) => void commands.run(command)))
    disposers.push(platform.onOpenFiles(() => void openPendingFiles()))
    disposers.push(platform.onCloseRequest((quit) => void requestWindowClose(quit)))
    disposers.push(
      workspace.subscribeEvents((events) => void tabs.handleWorkspaceEvents(events)),
    )

    // takeOpenFiles is synchronous (pending paths were enqueued in the main
    // process before the renderer even started), so we fan it out with the
    // session IPC to hide that round-trip.
    const [paths, session] = await Promise.all([
      platform.takeOpenFiles(),
      settings.settings.restoreSession ? platform.loadSession() : Promise.resolve(null),
    ])

    // Restore workspace first — helps if double-clicked files live inside it.
    if (settings.settings.restoreSession && session?.workspace) {
      await workspace.restore(session.workspace)
    }

    // Open pending files from double-click before restoring old session tabs —
    // that's the user's explicit intent when launching via file association.
    if (paths.length) await tabs.openAbsolutePaths(paths)

    if (settings.settings.restoreSession && session) {
      await restoreSessionState(session, paths.length > 0)
    }

    maybePromptDefaultApp()

    historyTimer = window.setInterval(() => void tabs.tickHistory(), 20_000)

    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('pagehide', persistSession)
    window.addEventListener('resize', onResize)

    updateTitle()
  })

  watch(
    () => [tabs.sessionTabs(), tabs.activeKey, ui.sidebarOpen, ui.sidebarView, workspace.info],
    () => scheduleSessionSave(),
    { deep: true },
  )

  watch(
    () => [
      tabs.activeTab?.name,
      tabs.activeTab ? tabs.isDirty(tabs.activeTab) : false,
      usesNativeTitleBar.value ? workspace.info?.name : null,
    ],
    () => updateTitle(),
  )

  async function openPendingFiles(): Promise<void> {
    const paths = await platform.takeOpenFiles()
    if (paths.length) await tabs.openAbsolutePaths(paths)
  }

  async function restoreSessionState(
    session: SessionState,
    hasPendingFiles: boolean,
  ): Promise<void> {
    // workspace was restored above if present; only tabs + UI state remain.
    if (session.tabs?.length) {
      // Restoring session tabs activates each of them, so remember the tab
      // opened via double-click and put it back on top afterwards.
      const launchActiveKey = hasPendingFiles ? tabs.activeKey : null
      const mapping = await tabs.restoreSessionTabs(session.tabs)
      const launchTab = launchActiveKey ? tabs.findTab(launchActiveKey) : null
      if (launchTab) {
        tabs.activate(launchTab.key)
      } else if (session.activeTabKey) {
        const active = mapping.get(session.activeTabKey)
        if (active) tabs.activeKey = active
      }
    }

    ui.sidebarOpen = session.sidebarOpen
    ui.sidebarView = session.sidebarView
  }

  function scheduleSessionSave(): void {
    if (sessionTimer) window.clearTimeout(sessionTimer)
    sessionTimer = window.setTimeout(persistSession, 450)
  }

  function persistSession(): void {
    if (sessionTimer) {
      window.clearTimeout(sessionTimer)
      sessionTimer = null
    }
    settings.flush()
    void saveCurrentSession().catch(() => undefined)
  }

  async function requestWindowClose(quit: boolean): Promise<void> {
    if (closePending) return
    closePending = true
    try {
      if (!(await tabs.confirmCloseAll())) return
      flushAllEditors()
      settings.flush()
      await saveCurrentSession().catch(() => undefined)
      unloadAllowed = true
      await platform.confirmCloseWindow(quit)
    } catch {
      unloadAllowed = false
    } finally {
      closePending = false
    }
  }

  function onBeforeUnload(event: BeforeUnloadEvent): void {
    flushAllEditors()
    settings.flush()
    if (unloadAllowed || !tabs.hasDirty) return
    event.preventDefault()
    event.returnValue = ''
  }

  function onResize(): void {
    if (resizeTimer) window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(() => {
      resizeTimer = null
      refreshEditors()
    }, 150)
  }

  function updateTitle(): void {
    const workspaceName = usesNativeTitleBar.value ? workspace.info?.name : undefined
    const suffix = workspaceName ? `${workspaceName} — ${platform.appName}` : platform.appName
    const tab = tabs.activeTab
    if (!tab) {
      document.title = suffix
      return
    }
    const dirty = tabs.isDirty(tab) ? '• ' : ''
    document.title = `${dirty}${tab.name} — ${suffix}`
  }

  onBeforeUnmount(() => {
    if (sessionTimer) window.clearTimeout(sessionTimer)
    if (historyTimer) window.clearInterval(historyTimer)
    if (resizeTimer) window.clearTimeout(resizeTimer)
    for (const dispose of disposers) dispose()
    window.removeEventListener('beforeunload', onBeforeUnload)
    window.removeEventListener('pagehide', persistSession)
    window.removeEventListener('resize', onResize)
    tabs.dispose()
  })
}
