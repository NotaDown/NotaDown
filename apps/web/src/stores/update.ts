import { ref } from 'vue'
import { defineStore } from 'pinia'
import {
  githubReleaseTagUrl,
  type UpdateChannel,
  type UpdateSnapshot,
} from '@notadown/shared'
import { i18n } from '@/i18n'
import { platform } from '@/platform'
import { describeError } from '@/errors'
import { flushAllEditors } from '@/editor-registry'
import { saveCurrentSession } from '@/services/session'
import { useSettingsStore } from './settings'
import { useTabsStore } from './tabs'
import { useUiStore } from './ui'

const t = i18n.global.t

export const useUpdateStore = defineStore('update', () => {
  const settings = useSettingsStore()
  const tabs = useTabsStore()
  const ui = useUiStore()

  const snapshot = ref<UpdateSnapshot | null>(null)
  const installing = ref(false)
  const installBlocked = ref(false)
  const noticeVisible = ref(false)

  let unsubscribe: (() => void) | null = null
  let autoInstall = false
  let preparingChannel = false

  function subscribe(): void {
    if (unsubscribe) return
    unsubscribe = platform.onUpdateEvent((next) => {
      snapshot.value = next
      if (
        next.status === 'error' ||
        next.status === 'cancelling' ||
        (next.status === 'available' && !preparingChannel)
      ) {
        autoInstall = false
      }
      if (next.status === 'downloaded' && autoInstall) void install()
    })
  }

  function isSkippedVersion(next: UpdateSnapshot | null): boolean {
    return (
      next?.status === 'available' &&
      next.version !== null &&
      next.version === settings.settings.skippedUpdateVersion
    )
  }

  async function check(
    allowPrerelease = settings.settings.checkPrereleaseUpdates,
    channel?: UpdateChannel,
    force = false,
  ): Promise<void> {
    subscribe()
    noticeVisible.value = false
    ui.updateOpen = true
    installBlocked.value = false
    try {
      snapshot.value = await platform.checkForUpdate(allowPrerelease, channel, force)
    } catch (error) {
      ui.toast('error', t('update.checkFailed'), describeError(error))
    }
  }

  async function checkForChannel(channel: UpdateChannel): Promise<void> {
    // Keep the alpha opt-in as-is: the channel only decides which build is
    // selected, not whether the dialog can show both channels.
    await check(settings.settings.checkPrereleaseUpdates, channel, true)
  }

  async function checkSilently(): Promise<void> {
    if (platform.kind !== 'desktop') return
    subscribe()
    try {
      const result = await platform.checkForUpdate(
        settings.settings.checkPrereleaseUpdates,
      )
      snapshot.value = result
      if (!ui.updateOpen && !isSkippedVersion(result)) {
        noticeVisible.value = result.status === 'available'
      }
    } catch {
      // Startup checks are silent; manual checks surface failures in the dialog.
    }
  }

  function dismissNotice(): void {
    noticeVisible.value = false
  }

  function skipVersion(): void {
    noticeVisible.value = false
    const version = snapshot.value?.version
    if (version) settings.update({ skippedUpdateVersion: version })
  }

  async function startUpdate(): Promise<void> {
    noticeVisible.value = false
    ui.updateOpen = true
    await download()
  }

  async function download(channel?: UpdateChannel): Promise<void> {
    if (!snapshot.value) return
    if (channel) {
      const target =
        channel === 'stable'
          ? snapshot.value.stableVersion
          : snapshot.value.prereleaseVersion
      if (!target) return
      // The updater only knows the channel of its latest check, so switch the
      // check before downloading when the user picked the other channel.
      if (snapshot.value.status !== 'available' || snapshot.value.version !== target) {
        preparingChannel = true
        try {
          snapshot.value = await platform.checkForUpdate(
            settings.settings.checkPrereleaseUpdates,
            channel,
            snapshot.value.status === 'downloaded',
          )
        } catch (error) {
          ui.toast('error', t('update.checkFailed'), describeError(error))
          return
        } finally {
          preparingChannel = false
        }
      }
      if (snapshot.value.status !== 'available' || snapshot.value.version !== target) {
        ui.toast('error', t('update.checkFailed'), t('update.targetUnavailable'))
        return
      }
    }
    autoInstall = true
    installBlocked.value = false
    try {
      await platform.downloadUpdate(settings.settings.updateDownloadSource)
    } catch {
      // The main process reports download failures through the update events.
    }
  }

  async function cancel(): Promise<void> {
    autoInstall = false
    try {
      await platform.cancelUpdate()
    } catch (error) {
      ui.toast('error', t('update.cancelFailed'), describeError(error))
    }
  }

  async function install(): Promise<boolean> {
    if (installing.value) return false
    installing.value = true
    try {
      flushAllEditors()
      if (!(await tabs.saveDirtyForUpdate())) {
        installBlocked.value = true
        autoInstall = false
        return false
      }
      await settings.flushAsync()
      await saveCurrentSession()
      installBlocked.value = false
      await platform.installUpdate()
      return true
    } catch (error) {
      autoInstall = false
      ui.toast('error', t('update.installFailed'), describeError(error))
      return false
    } finally {
      installing.value = false
    }
  }

  function openReleases(version?: string): void {
    const current = snapshot.value
    const target = version ?? current?.version
    const url = target ? githubReleaseTagUrl(`v${target}`) : current?.manualDownloadUrl
    if (!url) return
    void platform.openExternal(url).catch(() => undefined)
  }

  function dispose(): void {
    unsubscribe?.()
    unsubscribe = null
  }

  return {
    snapshot,
    installing,
    installBlocked,
    noticeVisible,
    check,
    checkForChannel,
    checkSilently,
    download,
    cancel,
    install,
    startUpdate,
    dismissNotice,
    skipVersion,
    openReleases,
    dispose,
  }
})
