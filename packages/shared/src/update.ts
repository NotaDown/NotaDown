export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'cancelling'
  | 'downloaded'
  | 'not-available'
  | 'error'
  | 'unsupported'

export type UpdateUnsupportedReason = 'development' | 'platform'

export type UpdateDownloadSource = 'auto' | 'github' | 'mirror'

export type UpdateMetadataSource = 'github' | 'self-hosted'

// The channel a user picks when both a stable and an alpha update are available.
export type UpdateChannel = 'stable' | 'alpha'

interface ParsedVersion {
  numbers: number[]
  prerelease: string[]
}

function parseVersion(value: string): ParsedVersion {
  const [core, prerelease] = value.replace(/^v/, '').split('-', 2)
  const numbers = core
    .split('.')
    .map((part) => Number.parseInt(part, 10))
    .map((part) => (Number.isFinite(part) ? part : 0))
  return {
    numbers,
    prerelease: prerelease ? prerelease.split('.') : [],
  }
}

function comparePrereleaseIdentifier(left: string, right: string): number {
  const leftNumber = /^\d+$/.test(left) ? Number(left) : null
  const rightNumber = /^\d+$/.test(right) ? Number(right) : null
  if (leftNumber !== null && rightNumber !== null) return leftNumber - rightNumber
  // Numeric identifiers rank below alphanumeric ones.
  if (leftNumber !== null) return -1
  if (rightNumber !== null) return 1
  if (left === right) return 0
  return left > right ? 1 : -1
}

// Returns true when `candidate` is a newer semver-ish version than `current`.
export function isVersionNewer(candidate: string, current: string): boolean {
  const next = parseVersion(candidate)
  const base = parseVersion(current)
  const length = Math.max(next.numbers.length, base.numbers.length)
  for (let index = 0; index < length; index += 1) {
    const left = next.numbers[index] ?? 0
    const right = base.numbers[index] ?? 0
    if (left !== right) return left > right
  }
  // A release outranks any prerelease of the same core version.
  if (next.prerelease.length === 0 || base.prerelease.length === 0) {
    return next.prerelease.length === 0 && base.prerelease.length > 0
  }
  const prereleaseLength = Math.max(next.prerelease.length, base.prerelease.length)
  for (let index = 0; index < prereleaseLength; index += 1) {
    const left = next.prerelease[index]
    const right = base.prerelease[index]
    if (left === undefined) return false
    if (right === undefined) return true
    const compared = comparePrereleaseIdentifier(left, right)
    if (compared !== 0) return compared > 0
  }
  return false
}

export interface UpdateSnapshot {
  status: UpdateStatus
  currentVersion: string
  version: string | null
  stableVersion: string | null
  prereleaseVersion: string | null
  releaseNotes: string | null
  releaseDate: string | null
  progress: number | null
  transferred: number | null
  total: number | null
  bytesPerSecond: number | null
  error: string | null
  reason: UpdateUnsupportedReason | null
  manualDownloadUrl: string
  metadataSource: UpdateMetadataSource | null
  metadataUrl: string | null
  downloadUrl: string | null
}
