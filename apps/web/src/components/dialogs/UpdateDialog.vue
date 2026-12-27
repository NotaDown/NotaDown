<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from '@lucide/vue'
import { isVersionNewer, type UpdateChannel } from '@notadown/shared'
import { platform } from '@/platform'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'
import { useUpdateStore } from '@/stores/update'

const { t } = useI18n()
const ui = useUiStore()
const settings = useSettingsStore()
const update = useUpdateStore()

const isPrereleaseBuild = platform.version.includes('-')
const checkPrerelease = ref(false)
const selectedChannel = ref<UpdateChannel>(isPrereleaseBuild ? 'alpha' : 'stable')

// The dialog's opt-in is a per-session override of the setting, and the alpha
// card only exists while it is on.
const alphaEnabled = computed(() => isPrereleaseBuild || checkPrerelease.value)

watch(
  () => ui.updateOpen,
  (open) => {
    if (open) {
      checkPrerelease.value =
        isPrereleaseBuild || settings.settings.checkPrereleaseUpdates
    }
  },
  { immediate: true },
)

// Picking a card only decides which release to download: the check runs for
// every enabled channel, so switching cards never starts a new one.
const status = computed(() => update.snapshot?.status ?? 'idle')
const channelBusy = computed(
  () =>
    status.value === 'checking' ||
    status.value === 'downloading' ||
    status.value === 'cancelling',
)
const canChoosePrerelease = computed(() =>
  ['idle', 'checking', 'not-available', 'error'].includes(status.value),
)
const canRecheck = computed(
  () => status.value === 'not-available' || status.value === 'idle',
)
const currentVersion = computed(
  () => update.snapshot?.currentVersion ?? platform.version,
)
const latestVersion = computed(() => update.snapshot?.version ?? null)
const latestStableVersion = computed(() => update.snapshot?.stableVersion ?? null)
const latestPrereleaseVersion = computed(
  () => update.snapshot?.prereleaseVersion ?? null,
)

const stableLoading = computed(
  () => status.value === 'checking' && latestStableVersion.value === null,
)
const alphaLoading = computed(
  () => status.value === 'checking' && latestPrereleaseVersion.value === null,
)

type ChannelState = 'update' | 'current' | 'newer' | null

function channelState(version: string | null): ChannelState {
  if (!version) return null
  if (isVersionNewer(version, currentVersion.value)) return 'update'
  if (isVersionNewer(currentVersion.value, version)) return 'newer'
  return 'current'
}

const stableState = computed(() => channelState(latestStableVersion.value))
const alphaState = computed(() => channelState(latestPrereleaseVersion.value))

const selectedVersion = computed(() =>
  selectedChannel.value === 'stable'
    ? latestStableVersion.value
    : latestPrereleaseVersion.value,
)
const selectedState = computed(() =>
  selectedChannel.value === 'stable' ? stableState.value : alphaState.value,
)
// Release notes belong to the release the last check resolved, which is not
// necessarily the card the user picked.
const showsSelectedNotes = computed(
  () => latestVersion.value !== null && latestVersion.value === selectedVersion.value,
)
const canStartSelected = computed(
  () => selectedState.value === 'update' && !channelBusy.value,
)
const primaryLabel = computed(() => {
  if (status.value === 'checking') {
    return t('update.checking')
  }
  if (selectedState.value === 'update' && selectedVersion.value) {
    return t('update.updateTo', { version: selectedVersion.value })
  }
  if (selectedState.value === 'newer') return t('update.channelInstalledNewer')
  if (selectedState.value === 'current') return t('update.channelUpToDate')
  return t('update.update')
})

function stateLabel(state: ChannelState): string {
  if (state === 'update') return t('update.channelUpdateAvailable')
  if (state === 'current') return t('update.channelUpToDate')
  if (state === 'newer') return t('update.channelInstalledNewer')
  return ''
}
const percent = computed(() => Math.round((update.snapshot?.progress ?? 0) * 100))
const transfer = computed(() => {
  const snapshot = update.snapshot
  if (!snapshot || snapshot.transferred == null || snapshot.total == null) return ''
  const speed =
    snapshot.bytesPerSecond == null ? '' : ` · ${formatBytes(snapshot.bytesPerSecond)}/s`
  return `${formatBytes(snapshot.transferred)} / ${formatBytes(snapshot.total)}${speed}`
})

const sourceLabel = computed(() => {
  const snapshot = update.snapshot
  if (!snapshot?.metadataSource) return ''
  if (snapshot.metadataSource === 'github') return 'GitHub'
  return snapshot.metadataUrl ?? 'NotaDown'
})

const downloadLabel = computed(() => update.snapshot?.downloadUrl ?? '')

interface NoteLine {
  kind: 'heading' | 'item' | 'text'
  text: string
}

const noteLines = computed<NoteLine[]>(() => {
  const raw = update.snapshot?.releaseNotes
  if (!raw) return []
  const clean = (value: string) =>
    value
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .trim()
  return raw
    .split(/\r?\n/)
    .map((line): NoteLine | null => {
      const trimmed = line.trim()
      if (!trimmed) return null
      if (trimmed.startsWith('### ')) {
        return { kind: 'heading', text: clean(trimmed.slice(4)) }
      }
      if (trimmed.startsWith('## ')) {
        return { kind: 'heading', text: clean(trimmed.slice(3)) }
      }
      if (trimmed.startsWith('- ')) {
        return { kind: 'item', text: clean(trimmed.slice(2)) }
      }
      return { kind: 'text', text: clean(trimmed) }
    })
    .filter((line): line is NoteLine => line !== null)
})

const message = computed(() => {
  switch (status.value) {
    case 'checking':
      return t('update.checking')
    case 'not-available':
    case 'available':
      if (selectedState.value === 'update') return t('update.available')
      if (selectedState.value === 'newer') return t('update.channelInstalledNewer')
      return t('update.upToDate')
    case 'downloading':
      return t('update.downloading')
    case 'cancelling':
      return t('update.cancelling')
    case 'downloaded':
      return update.installBlocked ? t('update.installBlocked') : t('update.downloaded')
    case 'error':
      return update.lastOperation === 'download'
        ? t('update.downloadFailed')
        : t('update.checkFailed')
    case 'unsupported':
      return update.snapshot?.reason === 'development'
        ? t('update.development')
        : t('update.unsupported')
    default:
      return ''
  }
})

function close(): void {
  ui.updateOpen = false
}

function recheck(): void {
  void update.check(checkPrerelease.value, selectedChannel.value)
}

function selectChannel(channel: UpdateChannel): void {
  if (channelBusy.value) return
  selectedChannel.value = channel
}

// The alpha card follows the opt-in, so turning it on has to fetch that
// channel's version right away instead of waiting for the next check.
function onPrereleaseChange(): void {
  if (!alphaEnabled.value) selectedChannel.value = 'stable'
  void update.check(checkPrerelease.value, selectedChannel.value)
}

function startSelectedUpdate(): void {
  if (!canStartSelected.value) return
  void update.download(selectedChannel.value)
}

async function copyDownloadUrl(): Promise<void> {
  if (!downloadLabel.value) return
  try {
    await navigator.clipboard.writeText(downloadLabel.value)
    ui.toast('success', t('toasts.linkCopied'))
  } catch {
    ui.toast('error', t('toasts.copyFailed'))
  }
}

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let size = value
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit += 1
  }
  return `${size >= 10 || unit === 0 ? Math.round(size) : size.toFixed(1)} ${units[unit]}`
}

</script>

<template>
  <Teleport to="body">
    <Transition name="nd-fade">
      <div
        v-if="ui.updateOpen"
        class="nd-overlay nd-overlay--center update-overlay"
        @click.self="close"
      >
        <div class="nd-dialog update-dialog" role="dialog" aria-modal="true">
          <header class="nd-dialog-header">
            <h2 class="nd-dialog-title">{{ t('update.title') }}</h2>
            <button
              type="button"
              class="nd-icon-btn"
              :aria-label="t('update.close')"
              @click="close"
            >
              <X :size="16" />
            </button>
          </header>

          <div class="nd-dialog-body update-dialog__body">
            <div class="update-versions">
              <div class="update-versions__card">
                <span class="update-versions__label">{{ t('update.currentVersion') }}</span>
                <strong class="update-versions__value">{{ currentVersion }}</strong>
              </div>
              <template v-if="status !== 'unsupported'">
                <button
                  type="button"
                  class="update-versions__card update-versions__card--selectable"
                  :class="{ 'update-versions__card--selected': selectedChannel === 'stable' }"
                  :aria-pressed="selectedChannel === 'stable'"
                  :disabled="channelBusy"
                  @click="selectChannel('stable')"
                >
                  <span class="update-versions__label">
                    {{ t('update.latestStableVersion') }}
                  </span>
                  <span class="update-versions__value-row">
                    <span
                      v-if="stableLoading"
                      class="nd-spinner update-versions__spinner"
                    />
                    <strong v-else class="update-versions__value">
                      {{ latestStableVersion ?? '—' }}
                    </strong>
                    <span v-if="!stableLoading && stateLabel(stableState)" class="update-versions__state">
                      ({{ stateLabel(stableState) }})
                    </span>
                  </span>
                </button>
                <button
                  v-if="alphaEnabled"
                  type="button"
                  class="update-versions__card update-versions__card--selectable"
                  :class="{ 'update-versions__card--selected': selectedChannel === 'alpha' }"
                  :aria-pressed="selectedChannel === 'alpha'"
                  :disabled="channelBusy"
                  @click="selectChannel('alpha')"
                >
                  <span class="update-versions__label">
                    {{ t('update.latestAlphaVersion') }}
                  </span>
                  <span class="update-versions__value-row">
                    <span
                      v-if="alphaLoading"
                      class="nd-spinner update-versions__spinner"
                    />
                    <strong v-else class="update-versions__value">
                      {{ latestPrereleaseVersion ?? '—' }}
                    </strong>
                    <span v-if="!alphaLoading && stateLabel(alphaState)" class="update-versions__state">
                      ({{ stateLabel(alphaState) }})
                    </span>
                  </span>
                </button>
              </template>
            </div>

            <div
              class="update-status"
              :class="{
                'update-status--error': status === 'error',
                'update-status--busy':
                  status === 'checking' ||
                  status === 'downloading' ||
                  status === 'cancelling',
              }"
              aria-live="polite"
            >
              <span
                v-if="
                  status === 'checking' ||
                  status === 'downloading' ||
                  status === 'cancelling' ||
                  update.installing
                "
                class="nd-spinner"
              />
              <p>{{ message }}</p>
            </div>

            <p v-if="status === 'error' && update.snapshot?.error" class="update-error-detail">
              {{ update.snapshot.error }}
            </p>

            <div v-if="sourceLabel" class="update-source">
              <p class="update-source__row">
                <span>{{ t('update.metadataSource', { source: sourceLabel }) }}</span>
              </p>
              <p v-if="downloadLabel" class="update-source__row update-source__download">
                <span class="update-source__label">{{ t('update.downloadAddress') }}</span>
                <button
                  type="button"
                  class="update-source__link"
                  aria-describedby="update-download-tooltip"
                  @click="copyDownloadUrl"
                >
                  {{ downloadLabel }}
                </button>
                <span
                  id="update-download-tooltip"
                  class="update-source__tooltip"
                  role="tooltip"
                >
                  {{ t('update.clickToCopy') }}
                </span>
              </p>
            </div>

            <div
              v-if="status === 'downloading' || status === 'cancelling'"
              class="update-progress"
            >
              <div class="update-progress__bar">
                <span :style="{ width: `${percent}%` }" />
              </div>
              <div class="update-progress__meta">
                <span>{{ percent }}%</span>
                <span v-if="transfer">{{ transfer }}</span>
              </div>
            </div>

            <section v-if="showsSelectedNotes && noteLines.length" class="update-notes">
              <h3>{{ t('update.releaseNotes') }}</h3>
              <div class="update-notes__body">
                <template v-for="(line, index) in noteLines" :key="index">
                  <p v-if="line.kind === 'heading'" class="update-notes__heading">
                    {{ line.text }}
                  </p>
                  <p v-else-if="line.kind === 'item'" class="update-notes__item">
                    {{ line.text }}
                  </p>
                  <p v-else class="update-notes__text">{{ line.text }}</p>
                </template>
              </div>
            </section>
            <p
              v-else-if="showsSelectedNotes && status === 'available'"
              class="update-muted"
            >
              {{ t('update.noReleaseNotes') }}
            </p>
          </div>

          <footer class="nd-dialog-footer">
            <div class="update-footer-status">
              <label v-if="canChoosePrerelease" class="update-prerelease">
                <input
                  v-model="checkPrerelease"
                  type="checkbox"
                  :disabled="isPrereleaseBuild || status === 'checking'"
                  @change="onPrereleaseChange"
                />
                <span>{{ t('update.checkPrerelease') }}</span>
                <span class="update-prerelease__once">
                  {{ t('update.checkPrereleaseOnce') }}
                </span>
              </label>
            </div>
            <template v-if="status === 'downloading' || status === 'cancelling'">
              <button type="button" class="nd-btn" @click="close">
                {{ t('update.close') }}
              </button>
              <button
                type="button"
                class="nd-btn nd-btn--primary"
                :disabled="status === 'cancelling'"
                @click="update.cancel()"
              >
                {{ status === 'cancelling' ? t('update.cancelling') : t('update.cancelDownload') }}
              </button>
            </template>
            <template v-else-if="status === 'downloaded'">
              <button
                v-if="!update.installing"
                type="button"
                class="nd-btn nd-btn--primary"
                @click="update.install()"
              >
                {{ t('update.restartInstall') }}
              </button>
            </template>
            <template v-else-if="status === 'error'">
              <button type="button" class="nd-btn" @click="close">
                {{ t('update.close') }}
              </button>
              <button
                type="button"
                class="nd-btn nd-btn--primary"
                @click="recheck"
              >
                {{ t('update.retry') }}
              </button>
            </template>
            <template v-else-if="status === 'unsupported'">
              <button type="button" class="nd-btn" @click="close">
                {{ t('update.close') }}
              </button>
              <button
                type="button"
                class="nd-btn nd-btn--primary"
                @click="update.openReleases()"
              >
                {{ t('update.openReleases') }}
              </button>
            </template>
            <template v-else>
              <button type="button" class="nd-btn" @click="close">
                {{ selectedState === null ? t('update.close') : t('update.later') }}
              </button>
              <button
                v-if="selectedState === 'update'"
                type="button"
                class="nd-btn"
                @click="update.openReleases(selectedVersion ?? undefined)"
              >
                {{ t('update.manualDownload') }}
              </button>
              <button
                v-if="selectedState !== null"
                type="button"
                class="nd-btn nd-btn--primary"
                :disabled="!canStartSelected"
                @click="startSelectedUpdate"
              >
                {{ primaryLabel }}
              </button>
              <button
                v-else-if="canRecheck"
                type="button"
                class="nd-btn nd-btn--primary"
                @click="recheck"
              >
                {{ t('update.checkAgain') }}
              </button>
            </template>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.update-overlay {
  z-index: 240;
}

.update-dialog {
  width: min(560px, 100%);
  max-height: min(660px, 86vh);
}

.update-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.update-footer-status {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-right: auto;
}

.update-prerelease {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--nd-text-secondary);
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}

.update-prerelease input {
  width: 13px;
  height: 13px;
  margin: 0;
  accent-color: var(--nd-accent);
}

.update-prerelease:has(input:disabled) {
  cursor: default;
  opacity: 0.6;
}

.update-prerelease__once {
  color: var(--nd-text-muted);
  font-size: 11px;
}

.update-versions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 10px;
}

.update-versions__card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--nd-border);
  border-radius: var(--nd-radius-md);
  background: var(--nd-surface);
}

.update-versions__card--selectable {
  width: 100%;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.update-versions__card--selectable:disabled {
  cursor: default;
  opacity: 0.65;
}

.update-versions__card--selected {
  border-color: var(--nd-accent);
}

.update-versions__label {
  color: var(--nd-text-muted);
  font-size: 11px;
}

.update-versions__value {
  font-family: var(--nd-font-mono);
  font-size: 13px;
  font-weight: 600;
}

.update-versions__value-row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-height: 18px;
}

.update-versions__state {
  color: var(--nd-text-muted);
  font-size: 11px;
  white-space: nowrap;
}

.update-versions__spinner {
  width: 12px;
  height: 12px;
  border-width: 2px;
}

.update-status {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--nd-text-secondary);
  font-size: 12.5px;
  line-height: 1.6;
}

.update-status p {
  margin: 0;
}

.update-status--busy {
  color: var(--nd-text);
}

.update-status--error {
  color: var(--nd-danger);
}

.update-error-detail {
  margin: -6px 0 0;
  color: var(--nd-text-muted);
  font-family: var(--nd-font-mono);
  font-size: 11px;
  line-height: 1.5;
  word-break: break-word;
}

.update-source {
  margin: -6px 0 0;
  color: var(--nd-text-muted);
  font-family: var(--nd-font-mono);
  font-size: 11px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.update-source__row {
  margin: 0;
}

.update-source__download {
  position: relative;
}

.update-source__label {
  margin-right: 4px;
  color: var(--nd-text-muted);
}

.update-source__link {
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  transition: color 0.12s ease;
}

.update-source__link:hover,
.update-source__link:focus-visible {
  color: var(--nd-accent);
  text-decoration: none;
}

.update-source__tooltip {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  z-index: 1;
  padding: 4px 8px;
  border-radius: var(--nd-radius-sm);
  background: var(--nd-text);
  box-shadow: var(--nd-shadow);
  color: var(--nd-bg-elevated);
  font-family: var(--nd-font-ui);
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
  visibility: hidden;
  opacity: 0;
  transform: translateY(2px);
  transition:
    opacity 0.12s ease,
    transform 0.12s ease,
    visibility 0.12s;
}

.update-source__tooltip::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 12px;
  border: 4px solid transparent;
  border-top-color: var(--nd-text);
}

.update-source__link:hover ~ .update-source__tooltip,
.update-source__link:focus-visible ~ .update-source__tooltip {
  visibility: visible;
  opacity: 1;
  transform: translateY(0);
}

.update-progress__bar {
  height: 4px;
  overflow: hidden;
  border-radius: 99px;
  background: var(--nd-surface);
}

.update-progress__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--nd-accent);
  transition: width 0.2s ease;
}

.update-progress__meta {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  color: var(--nd-text-muted);
  font-size: 11px;
}

.update-notes {
  padding-top: 12px;
  border-top: 1px solid var(--nd-border);
}

.update-notes h3 {
  margin: 0 0 8px;
  color: var(--nd-text-secondary);
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.update-notes__body {
  max-height: 240px;
  overflow: auto;
  padding-right: 4px;
}

.update-notes__heading {
  margin: 10px 0 4px;
  color: var(--nd-text);
  font-size: 12px;
  font-weight: 650;
}

.update-notes__heading:first-child {
  margin-top: 0;
}

.update-notes__item,
.update-notes__text {
  position: relative;
  margin: 0 0 4px;
  padding-left: 14px;
  color: var(--nd-text-secondary);
  font-size: 12.5px;
  line-height: 1.6;
}

.update-notes__item::before {
  content: '';
  position: absolute;
  top: 0.62em;
  left: 3px;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--nd-text-muted);
}

.update-notes__text {
  padding-left: 0;
}

.update-muted {
  margin: 0;
  color: var(--nd-text-muted);
  font-size: 12px;
}
</style>
