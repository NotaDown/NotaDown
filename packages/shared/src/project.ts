import config from '../../../project.config.json'

export const PROJECT_REPOSITORY = config.repository

const PROJECT_REPOSITORY_SLUG = `${config.repository.owner}/${config.repository.repo}`

export const GITHUB_REPO_URL = `https://github.com/${PROJECT_REPOSITORY_SLUG}`
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`
export const GITHUB_LATEST_RELEASE_URL = `${GITHUB_RELEASES_URL}/latest`
export const GITHUB_RELEASES_FEED_URL = `${GITHUB_RELEASES_URL}.atom`

export function githubReleaseTagUrl(tag: string): string {
  return `${GITHUB_RELEASES_URL}/tag/${tag}`
}

export function githubReleaseDownloadUrl(tag: string, asset: string): string {
  return `${GITHUB_RELEASES_URL}/download/${tag}/${asset}`
}

// Where the updater looks when github.com itself is unreachable. The channel
// files (latest*.yml, alpha*.yml) are uploaded here at release time; see
// docs/release-process.md.
export const UPDATE_METADATA_BASE_URL = config.update.metadataBaseUrl

export const CNB_ORIGIN = 'https://cnb.cool'

// A CNB release mirror: a public repository whose fixed release tag holds every
// updater installer under the same file name it has on GitHub, so a client only
// needs the repository and tag to build a download URL. Uploads live in
// scripts/publish-cnb.mjs.
export interface CnbReleaseMirror {
  repo: string
  tag: string
}

// A GitHub proxy: installer bytes only, in path-prefix form
// (<base>/https://github.com/...).
export interface GithubProxyMirror {
  kind: 'github-proxy'
  base: string
}

export interface CnbMirror extends CnbReleaseMirror {
  kind: 'cnb'
}

// One mirror candidate. Tiers are tried in order; the mirrors inside a tier are
// probed concurrently whatever their kind and the first one that answers for the
// expected asset wins, so order inside a tier does not express preference.
export type UpdateMirror = CnbMirror | GithubProxyMirror

export type UpdateMirrorTier = readonly UpdateMirror[]

// The list is parsed here so a malformed project.config.json fails at build
// time instead of silently disabling a mirror at runtime.
function parseMirror(entry: unknown, tierIndex: number): UpdateMirror {
  if (entry && typeof entry === 'object') {
    const mirror = entry as Record<string, unknown>
    if (
      mirror.kind === 'cnb' &&
      typeof mirror.repo === 'string' &&
      mirror.repo.length > 0 &&
      typeof mirror.tag === 'string' &&
      mirror.tag.length > 0
    ) {
      return { kind: 'cnb', repo: mirror.repo, tag: mirror.tag }
    }
    if (
      mirror.kind === 'github-proxy' &&
      typeof mirror.base === 'string' &&
      mirror.base.length > 0
    ) {
      return { kind: 'github-proxy', base: mirror.base }
    }
  }
  throw new Error(
    `Invalid update mirror in project.config.json (tier ${tierIndex}): ${JSON.stringify(entry)}`,
  )
}

function parseMirrorTier(tier: unknown, tierIndex: number): UpdateMirrorTier {
  if (!Array.isArray(tier) || tier.length === 0) {
    throw new Error(
      `Invalid update mirror tier in project.config.json (tier ${tierIndex}): expected a non-empty array`,
    )
  }
  return tier.map((entry) => parseMirror(entry, tierIndex))
}

export const UPDATE_MIRROR_TIERS: readonly UpdateMirrorTier[] =
  (config.update.mirrors as readonly unknown[]).map(parseMirrorTier)

// Flat list of every GitHub proxy base, in tier order. CNB mirrors have no
// prefix base and are therefore not part of this list.
export const UPDATE_MIRRORS: readonly string[] = UPDATE_MIRROR_TIERS.flatMap(
  (tier) =>
    tier.flatMap((mirror) =>
      mirror.kind === 'github-proxy' ? [mirror.base] : [],
    ),
)

// The URL a CNB release mirror serves `asset` from, e.g.
// https://cnb.cool/<org>/<repo>/-/releases/download/<tag>/NotaDown.1.2.3-x64.exe
export function cnbReleaseAssetUrl(mirror: CnbReleaseMirror, asset: string): string {
  return `${CNB_ORIGIN}/${mirror.repo}/-/releases/download/${encodeURIComponent(mirror.tag)}/${encodeURIComponent(asset)}`
}