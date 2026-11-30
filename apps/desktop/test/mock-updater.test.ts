import { describe, expect, it } from 'vitest'
import {
  createMockCancellationToken,
  createMockUpdater,
  mockReleaseChannels,
  readMockUpdateConfig,
} from '../src/mock-updater'
import type { UpdaterAdapter } from '../src/update-service'

function collectEvents(updater: UpdaterAdapter): { event: string; payload: unknown }[] {
  const events: { event: string; payload: unknown }[] = []
  for (const event of [
    'update-available',
    'update-not-available',
    'download-progress',
    'update-downloaded',
    'error',
  ]) {
    updater.on(event, (...args: never[]) => {
      events.push({ event, payload: args[0] })
    })
  }
  return events
}

const config = (scenario: 'available' | 'none' | 'error') => ({
  scenario,
  currentVersion: '0.4.0-alpha.3',
  stableVersion: '0.4.0',
  prereleaseVersion: '0.4.0-alpha.4',
  activeVersion: null,
  delayMs: 0,
})

describe('readMockUpdateConfig', () => {
  it('stays off unless the env var names a valid scenario', () => {
    expect(readMockUpdateConfig('0.4.0-alpha.3', {})).toBeNull()
    expect(readMockUpdateConfig('0.4.0-alpha.3', { NOTADOWN_MOCK_UPDATE: 'typo' })).toBeNull()
  })

  it('derives channel versions from an alpha build', () => {
    const result = readMockUpdateConfig('0.4.0-alpha.3', {
      NOTADOWN_MOCK_UPDATE: ' AVAILABLE ',
    })
    expect(result?.scenario).toBe('available')
    expect(mockReleaseChannels(result!)).toEqual({
      stableVersion: '0.4.0',
      prereleaseVersion: '0.4.0-alpha.4',
    })
  })

  it('derives channel versions from a stable build', () => {
    const result = readMockUpdateConfig('0.4.0', { NOTADOWN_MOCK_UPDATE: 'error' })
    expect(mockReleaseChannels(result!)).toEqual({
      stableVersion: '0.4.1',
      prereleaseVersion: '0.4.1-alpha.1',
    })
  })

  it('honors explicit version overrides', () => {
    const result = readMockUpdateConfig('0.4.0', {
      NOTADOWN_MOCK_UPDATE: 'available',
      NOTADOWN_MOCK_UPDATE_VERSION: '9.9.9',
      NOTADOWN_MOCK_UPDATE_STABLE_VERSION: '9.9.9',
      NOTADOWN_MOCK_UPDATE_ALPHA_VERSION: '9.9.9-alpha.1',
    })
    expect(result?.activeVersion).toBe('9.9.9')
    expect(mockReleaseChannels(result!)).toEqual({
      stableVersion: '9.9.9',
      prereleaseVersion: '9.9.9-alpha.1',
    })
  })
})

describe('createMockUpdater', () => {
  it('returns the matching channel version and simulates a download', async () => {
    const updater = createMockUpdater(config('available'))
    const events = collectEvents(updater)
    updater.allowPrerelease = true

    const result = await updater.checkForUpdates()
    expect(result?.updateInfo.version).toBe('0.4.0-alpha.4')
    expect(events[0]).toMatchObject({ event: 'update-available' })

    await updater.downloadUpdate()
    expect(events.some((entry) => entry.event === 'download-progress')).toBe(true)
    expect(events.at(-1)).toMatchObject({ event: 'update-downloaded' })
  })

  it('reports no update and surfaces a failed check', async () => {
    const none = createMockUpdater(config('none'))
    const noneEvents = collectEvents(none)
    expect(await none.checkForUpdates()).toBeNull()
    expect(noneEvents[0]).toMatchObject({ event: 'update-not-available' })

    const failed = createMockUpdater(config('error'))
    await expect(failed.checkForUpdates()).rejects.toThrow('模拟检查更新失败')
  })

  it('stops the simulated download when the token is cancelled', async () => {
    const updater = createMockUpdater(config('available'))
    const events = collectEvents(updater)
    await updater.checkForUpdates()
    const token = createMockCancellationToken()

    const download = updater.downloadUpdate(token)
    setTimeout(() => token.cancel(), 50)
    await download

    expect(token.isCancelled).toBe(true)
    expect(events.some((entry) => entry.event === 'update-downloaded')).toBe(false)
  })
})
