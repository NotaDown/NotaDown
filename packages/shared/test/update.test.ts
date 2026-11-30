import { describe, expect, it } from 'vitest'
import { isVersionNewer } from '../src'

describe('isVersionNewer', () => {
  it('compares release versions numerically', () => {
    expect(isVersionNewer('1.10.0', '1.9.9')).toBe(true)
    expect(isVersionNewer('1.9.9', '1.10.0')).toBe(false)
    expect(isVersionNewer('1.0.0', '1.0.0')).toBe(false)
  })

  it('ranks a release above its prereleases', () => {
    expect(isVersionNewer('1.0.0', '1.0.0-alpha.3')).toBe(true)
    expect(isVersionNewer('1.0.0-alpha.3', '1.0.0')).toBe(false)
  })

  it('compares prerelease identifiers', () => {
    expect(isVersionNewer('1.0.0-alpha.10', '1.0.0-alpha.9')).toBe(true)
    expect(isVersionNewer('1.0.0-alpha.1', '1.0.0-beta.1')).toBe(false)
    expect(isVersionNewer('1.0.0-alpha.1.1', '1.0.0-alpha.1')).toBe(true)
  })

  it('ignores a leading v prefix', () => {
    expect(isVersionNewer('v1.2.0', 'v1.1.0')).toBe(true)
  })
})
