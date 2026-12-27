import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS,
  THEMES,
  getThemeDefinition,
  getThemeTokens,
  normalizeSettings,
  themeTokensToCss,
  type ThemeTokens,
} from '../src'

const TOKEN_KEYS: (keyof ThemeTokens)[] = [
  'bg',
  'bgElevated',
  'surface',
  'surfaceHover',
  'border',
  'borderStrong',
  'text',
  'textSecondary',
  'textMuted',
  'accent',
  'accentHover',
  'accentContrast',
  'selection',
  'codeBg',
  'codeBorder',
  'inlineCode',
  'danger',
  'warning',
  'success',
  'shadow',
  'scrollbar',
  'synKeyword',
  'synString',
  'synNumber',
  'synComment',
  'synFunction',
  'synVariable',
  'synOperator',
  'synType',
]

function luminance(hex: string): number {
  const value = hex.slice(1)
  const channels = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255)
  const linear = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  )
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrast(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

describe('themes', () => {
  it('registers each theme id once and accepts it in settings', () => {
    const ids = THEMES.map((theme) => theme.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) {
      expect(normalizeSettings({ theme: id }).theme).toBe(id)
    }
    expect(normalizeSettings({ theme: 'nonexistent' }).theme).toBe(DEFAULT_SETTINGS.theme)
  })

  it('defines every token in both color modes', () => {
    for (const theme of THEMES) {
      expect(theme.nameKey.length).toBeGreaterThan(0)
      for (const tokens of [theme.light, theme.dark]) {
        for (const key of TOKEN_KEYS) {
          expect(tokens[key], `${theme.id}.${key}`).toBeTruthy()
        }
      }
      expect(theme.light.bg).not.toBe(theme.dark.bg)
    }
  })

  it('keeps primary text readable against the page background', () => {
    for (const theme of THEMES) {
      for (const tokens of [theme.light, theme.dark]) {
        expect(
          contrast(tokens.text, tokens.bg),
          `${theme.id} text on bg`,
        ).toBeGreaterThanOrEqual(7)
        expect(
          contrast(tokens.textSecondary, tokens.bg),
          `${theme.id} secondary text on bg`,
        ).toBeGreaterThanOrEqual(4.5)
        expect(
          contrast(tokens.accentContrast, tokens.accent),
          `${theme.id} contrast text on accent`,
        ).toBeGreaterThanOrEqual(4.4)
      }
    }
  })

  it('maps every token to a CSS custom property and falls back for unknown ids', () => {
    const css = themeTokensToCss(getThemeTokens('default', 'light'))
    expect(Object.keys(css)).toHaveLength(TOKEN_KEYS.length)
    expect(css['--nd-bg']).toBe(getThemeTokens('default', 'light').bg)
    expect(getThemeDefinition('unknown' as never).id).toBe(THEMES[0].id)
  })
})