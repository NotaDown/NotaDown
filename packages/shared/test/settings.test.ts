import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, normalizeSettings } from '../src'

describe('normalizeSettings', () => {
  it('defaults to the default page width mode', () => {
    expect(normalizeSettings({}).pageWidth).toBe('default')
  })

  it('accepts every supported page width mode', () => {
    for (const pageWidth of [
      'very-narrow',
      'narrow',
      'default',
      'wide',
      'full',
    ] as const) {
      expect(normalizeSettings({ pageWidth }).pageWidth).toBe(pageWidth)
    }
  })

  it('falls back to the default page width for unknown values', () => {
    expect(normalizeSettings({ pageWidth: 'huge' }).pageWidth).toBe(DEFAULT_SETTINGS.pageWidth)
    expect(normalizeSettings({ pageWidth: 1200 }).pageWidth).toBe(DEFAULT_SETTINGS.pageWidth)
  })

  it('accepts every density level and rejects unknown values', () => {
    for (const density of ['compact', 'default', 'comfortable'] as const) {
      const settings = normalizeSettings({ uiDensity: density, contentDensity: density })
      expect(settings.uiDensity).toBe(density)
      expect(settings.contentDensity).toBe(density)
    }
    expect(normalizeSettings({ uiDensity: 'dense' }).uiDensity).toBe(
      DEFAULT_SETTINGS.uiDensity,
    )
    expect(normalizeSettings({ contentDensity: 'dense' }).contentDensity).toBe(
      DEFAULT_SETTINGS.contentDensity,
    )
    expect(normalizeSettings({ contentDensity: 1 }).contentDensity).toBe(
      DEFAULT_SETTINGS.contentDensity,
    )
  })

  it('validates the update download source', () => {
    expect(normalizeSettings({ updateDownloadSource: 'auto' }).updateDownloadSource).toBe('auto')
    expect(normalizeSettings({ updateDownloadSource: 'github' }).updateDownloadSource).toBe(
      'github',
    )
    expect(normalizeSettings({ updateDownloadSource: 'mirror' }).updateDownloadSource).toBe(
      'mirror',
    )
    expect(normalizeSettings({ updateDownloadSource: 'cdn' }).updateDownloadSource).toBe(
      DEFAULT_SETTINGS.updateDownloadSource,
    )
  })

  it('defaults prerelease update checks off and accepts a boolean', () => {
    expect(normalizeSettings({}).checkPrereleaseUpdates).toBe(false)
    expect(normalizeSettings({ checkPrereleaseUpdates: true }).checkPrereleaseUpdates).toBe(true)
    expect(normalizeSettings({ checkPrereleaseUpdates: 'yes' }).checkPrereleaseUpdates).toBe(
      false,
    )
  })

  it('defaults developer mode off and accepts a boolean', () => {
    expect(normalizeSettings({}).developerMode).toBe(false)
    expect(normalizeSettings({ developerMode: true }).developerMode).toBe(true)
    expect(normalizeSettings({ developerMode: 'yes' }).developerMode).toBe(false)
  })
})
