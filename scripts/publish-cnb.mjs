import { createReadStream, readFileSync, readdirSync, statSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Mirrors the updater installers of a release to CNB, the first-tier download
// mirror clients try (project.config.json -> update.mirrors). The repository is
// public and only ever holds release assets under one fixed tag, named exactly
// like the GitHub asset so the client can derive the CNB URL from the GitHub
// one. Channel files (latest*.yml) stay on GitHub and COS: the client keeps
// verifying installers against the sha512 those files carry. Once the current
// installers are uploaded and verified, older installers are pruned so the
// fixed-tag release keeps only the newest stable and the newest alpha build.
//
// Usage: node scripts/publish-cnb.mjs [--dir apps/desktop/release] [--branch main]
// Requires CNB_TOKEN (a CNB access token scoped to the mirror repository with
// repo-release:rw and repo-code:rw, created at https://cnb.cool/profile/token/create).

const API_ORIGIN = 'https://api.cnb.cool'
const CNB_ORIGIN = 'https://cnb.cool'
const RELEASE_NAME = 'NotaDown updater mirror'
const RELEASE_BODY =
  'Public download mirror for the NotaDown updater. Assets are the installer files of GitHub Releases, stored under one fixed tag with their GitHub file names. No source code lives here.'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const config = JSON.parse(readFileSync(path.join(rootDir, 'project.config.json'), 'utf8'))
const mirror = (config.update.mirrors ?? [])
  .flatMap((tier) => (Array.isArray(tier) ? tier : []))
  .find((entry) => entry?.kind === 'cnb')
if (!mirror?.repo || !mirror?.tag) {
  console.error('project.config.json has no CNB mirror under update.mirrors.')
  process.exit(1)
}
const repoPath = mirror.repo.split('/').map(encodeURIComponent).join('/')
const fixedTag = mirror.tag

function readArg(name, fallback) {
  const index = process.argv.indexOf(name)
  if (index === -1) return fallback
  const value = process.argv[index + 1]
  if (!value || value.startsWith('--')) {
    console.error(`${name} needs a value.`)
    process.exit(1)
  }
  return value
}

const assetDir = path.resolve(rootDir, readArg('--dir', 'apps/desktop/release'))
const branch = readArg('--branch', 'main')
const token = process.env.CNB_TOKEN?.trim()
if (!token) {
  console.error('CNB_TOKEN is not set. Create a token at https://cnb.cool/profile/token/create and export it first.')
  process.exit(1)
}

function formatError(error) {
  return (error?.message ?? String(error)).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
}

// Surface any top-level failure as an Actions annotation too, so the reason is
// visible on the run page without opening the raw step log.
process.on('unhandledRejection', (error) => {
  console.log(`::error::${formatError(error)}`)
  console.error(error)
  process.exit(1)
})

// Only the platforms electron-updater can install in place take part in the
// mirror; dmg, deb, blockmaps and the web zip stay on GitHub.
function isUpdaterInstaller(name) {
  return /^NotaDown\..+-x64\.exe$/.test(name) || /^NotaDown\..+\.AppImage$/.test(name)
}

// Installer assets carry their full version in the file name
// (`NotaDown.<version>-x64.exe`, `NotaDown.<version>-x86_64.AppImage`), so the
// mirror can tell which release, and which channel, each asset belongs to.
const INSTALLER_ASSET = /^NotaDown\.(.+)-(?:x64\.exe|x86_64\.AppImage)$/

function installerInfo(name) {
  const match = INSTALLER_ASSET.exec(name)
  if (!match) return null
  const version = match[1]
  return { version, channel: version.includes('-') ? 'alpha' : 'stable' }
}

function compareVersions(a, b) {
  const parse = (value) => {
    const withoutBuild = value.split('+')[0]
    const dash = withoutBuild.indexOf('-')
    const core = dash === -1 ? withoutBuild : withoutBuild.slice(0, dash)
    const prerelease = dash === -1 ? null : withoutBuild.slice(dash + 1)
    return {
      core: core.split('.').map((part) => Number(part) || 0),
      prerelease: prerelease ? prerelease.split('.') : null,
    }
  }
  const left = parse(a)
  const right = parse(b)
  for (let index = 0; index < Math.max(left.core.length, right.core.length); index += 1) {
    const delta = (left.core[index] ?? 0) - (right.core[index] ?? 0)
    if (delta !== 0) return Math.sign(delta)
  }
  if (!left.prerelease || !right.prerelease) {
    if (left.prerelease === right.prerelease) return 0
    return left.prerelease ? -1 : 1
  }
  for (let index = 0; index < Math.max(left.prerelease.length, right.prerelease.length); index += 1) {
    const leftId = left.prerelease[index]
    const rightId = right.prerelease[index]
    if (leftId === undefined) return -1
    if (rightId === undefined) return 1
    const leftNumeric = /^\d+$/.test(leftId)
    const rightNumeric = /^\d+$/.test(rightId)
    if (leftNumeric && rightNumeric) {
      const delta = Number(leftId) - Number(rightId)
      if (delta !== 0) return Math.sign(delta)
    } else if (leftNumeric !== rightNumeric) {
      return leftNumeric ? -1 : 1
    } else if (leftId !== rightId) {
      return leftId < rightId ? -1 : 1
    }
  }
  return 0
}

// The mirror keeps only the newest stable release and the newest alpha release
// (plus whatever this run just uploaded, so a backfill never removes its own
// files). Older installer assets are deleted after the new ones are verified.
function staleAssets(assets, releasedVersions) {
  const installers = assets
    .map((asset) => ({ asset, info: installerInfo(asset.name) }))
    .filter((entry) => entry.info)
  const latestByChannel = new Map()
  for (const { info } of installers) {
    const current = latestByChannel.get(info.channel)
    if (!current || compareVersions(info.version, current) > 0) {
      latestByChannel.set(info.channel, info.version)
    }
  }
  const keep = new Set([...latestByChannel.values(), ...releasedVersions])
  return installers.filter(({ info }) => !keep.has(info.version)).map(({ asset }) => asset)
}

function publicAssetUrl(name) {
  return `${CNB_ORIGIN}/${repoPath}/-/releases/download/${encodeURIComponent(fixedTag)}/${encodeURIComponent(name)}`
}

async function api(pathname, { method = 'GET', body, allowNotFound = false } = {}) {
  const response = await fetch(`${API_ORIGIN}${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.cnb.api+json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (allowNotFound && response.status === 404) {
    await response.body?.cancel().catch(() => undefined)
    return null
  }
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`${method} ${pathname} answered HTTP ${response.status}: ${text.slice(0, 500)}`)
  }
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

async function ensureRelease() {
  const existing = await api(`/${repoPath}/-/releases/tags/${encodeURIComponent(fixedTag)}`, {
    allowNotFound: true,
  })
  if (existing?.id) return existing
  console.log(`Creating CNB release with fixed tag "${fixedTag}"...`)
  return api(`/${repoPath}/-/releases`, {
    method: 'POST',
    body: {
      tag_name: fixedTag,
      target_commitish: branch,
      name: RELEASE_NAME,
      body: RELEASE_BODY,
      draft: false,
      prerelease: false,
    },
  })
}

// Streams the file with node:https instead of fetch: Node's built-in fetch
// (undici) aborts after 300 seconds waiting for response headers, and pushing a
// 100+ MB installer from a CI runner to CNB can take longer than that.
function putFile(uploadUrl, file, redirectsLeft = 3) {
  return new Promise((resolve, reject) => {
    const target = new URL(uploadUrl)
    const transport = target.protocol === 'http:' ? http : https
    const request = transport.request(
      target,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': file.size,
        },
      },
      (response) => {
        const status = response.statusCode ?? 0
        const location = response.headers.location
        const chunks = []
        response.on('data', (chunk) => {
          if (chunks.length < 4) chunks.push(chunk)
        })
        response.on('error', reject)
        response.on('end', () => {
          if (status >= 300 && status < 400 && location && redirectsLeft > 0) {
            resolve(putFile(new URL(location, target).toString(), file, redirectsLeft - 1))
            return
          }
          const body = Buffer.concat(chunks).toString('utf8')
          if (status >= 200 && status < 300) {
            resolve()
            return
          }
          reject(new Error(`Uploading ${file.name} answered HTTP ${status}: ${body.slice(0, 300)}`))
        })
      },
    )
    // No overall upload deadline; abort only when the socket stalls for 30 min.
    request.setTimeout(30 * 60 * 1000, () => {
      request.destroy(new Error(`Uploading ${file.name} stalled for 30 minutes.`))
    })
    request.on('error', reject)
    const stream = createReadStream(file.filePath)
    stream.on('error', (error) => {
      request.destroy(error)
    })
    stream.pipe(request)
  })
}

async function uploadAssetOnce(releaseId, file) {
  // ttl 0 keeps the asset permanently; without it the upload is time-limited.
  const target = await api(`/${repoPath}/-/releases/${releaseId}/asset-upload-url`, {
    method: 'POST',
    body: { asset_name: file.name, size: file.size, overwrite: true, ttl: 0 },
  })
  if (!target?.upload_url || !target?.verify_url) {
    throw new Error(`CNB returned no upload URL for ${file.name}.`)
  }
  // The pre-signed upload URL carries temporary credentials: never log it.
  await putFile(target.upload_url, file)

  const confirmUrl = new URL(target.verify_url, API_ORIGIN)
  confirmUrl.searchParams.set('ttl', '0')
  const confirmation = await fetch(confirmUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.cnb.api+json' },
  })
  if (!confirmation.ok) {
    throw new Error(
      `Confirming ${file.name} answered HTTP ${confirmation.status}: ${(await confirmation.text()).slice(0, 300)}`,
    )
  }
  await confirmation.body?.cancel().catch(() => undefined)
}

async function uploadAsset(releaseId, file) {
  try {
    await uploadAssetOnce(releaseId, file)
  } catch (firstError) {
    console.log(`- ${file.name}: upload failed (${formatError(firstError)}), retrying once...`)
    await uploadAssetOnce(releaseId, file)
  }
}

// Same request the desktop client probes with before downloading, so a release
// that passes here is one the updater will accept as a mirror.
async function verifyPublicDownload(file) {
  const response = await fetch(publicAssetUrl(file.name), {
    headers: { Range: 'bytes=0-0' },
    redirect: 'follow',
  })
  try {
    if (response.status === 206) {
      const total = /bytes\s+0-0\/(\d+)/i.exec(response.headers.get('content-range') ?? '')
      if (!total || Number(total[1]) !== file.size) {
        throw new Error(`Content-Range "${response.headers.get('content-range')}" does not match ${file.size} bytes`)
      }
      return
    }
    if (response.status === 200 && Number(response.headers.get('content-length')) === file.size) {
      return
    }
    throw new Error(`HTTP ${response.status}`)
  } finally {
    await response.body?.cancel().catch(() => undefined)
  }
}

// After uploading and verifying this release, drop older installers so the
// fixed-tag release keeps only the newest stable and the newest alpha build.
// Cleanup is housekeeping: a failed delete becomes an Actions warning and
// never blocks a release whose own installers are already in place.
async function pruneStaleAssets(releaseId, releasedVersions) {
  const latest = await api(`/${repoPath}/-/releases/tags/${encodeURIComponent(fixedTag)}`)
  const stale = staleAssets(latest?.assets ?? [], releasedVersions)
  if (stale.length === 0) {
    console.log('CNB mirror keeps one release per channel; nothing to prune.')
    return
  }
  for (const asset of stale) {
    try {
      await api(
        `/${repoPath}/-/releases/${encodeURIComponent(releaseId)}/assets/${encodeURIComponent(asset.id)}`,
        { method: 'DELETE' },
      )
      console.log(`- pruned ${asset.name}`)
    } catch (error) {
      const message = error.message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
      console.log(`::warning::Could not prune old CNB asset ${asset.name}: ${message}`)
    }
  }
}

const files = readdirSync(assetDir)
  .filter(isUpdaterInstaller)
  .map((name) => {
    const filePath = path.join(assetDir, name)
    const stat = statSync(filePath)
    return stat.isFile() ? { name, filePath, size: stat.size } : null
  })
  .filter(Boolean)
if (files.length === 0) {
  console.error(`No updater installers (NotaDown.*-x64.exe / NotaDown.*.AppImage) found in ${assetDir}.`)
  process.exit(1)
}

const release = await ensureRelease()
if (!release?.id) throw new Error('CNB did not return a release id.')
console.log(`CNB release "${fixedTag}" (${release.id}) in ${mirror.repo}`)

for (const file of files) {
  const existing = (release.assets ?? []).find((asset) => asset.name === file.name)
  if (existing && existing.size === file.size) {
    console.log(`- ${file.name}: already uploaded (${file.size} bytes), skipping`)
    continue
  }
  if (existing) {
    console.log(`- ${file.name}: replacing existing asset (${existing.size} -> ${file.size} bytes)`)
  }
  await uploadAsset(release.id, file)
  console.log(`- ${file.name}: uploaded (${file.size} bytes)`)
}

for (const file of files) {
  try {
    await verifyPublicDownload(file)
  } catch (error) {
    console.error(`Anonymous check failed for ${publicAssetUrl(file.name)}: ${error.message}`)
    process.exit(1)
  }
  console.log(`  verified anonymously: ${publicAssetUrl(file.name)}`)
}

const releasedVersions = new Set(
  files.map((file) => installerInfo(file.name)?.version).filter(Boolean),
)
try {
  await pruneStaleAssets(release.id, releasedVersions)
} catch (error) {
  const message = error.message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
  console.log(`::warning::Could not prune old CNB assets: ${message}`)
}

console.log('\nCNB mirror is up to date.')