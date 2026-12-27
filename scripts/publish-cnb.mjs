import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Mirrors the updater installers of a release to CNB, the first-tier download
// mirror clients try (project.config.json -> update.mirrors). The repository is
// public and only ever holds release assets under one fixed tag, named exactly
// like the GitHub asset so the client can derive the CNB URL from the GitHub
// one. Channel files (latest*.yml) stay on GitHub and COS: the client keeps
// verifying installers against the sha512 those files carry.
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

// Only the platforms electron-updater can install in place take part in the
// mirror; dmg, deb, blockmaps and the web zip stay on GitHub.
function isUpdaterInstaller(name) {
  return /^NotaDown\..+-x64\.exe$/.test(name) || /^NotaDown\..+\.AppImage$/.test(name)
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
  return text ? JSON.parse(text) : null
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

async function uploadAsset(releaseId, file) {
  // ttl 0 keeps the asset permanently; without it the upload is time-limited.
  const target = await api(`/${repoPath}/-/releases/${releaseId}/asset-upload-url`, {
    method: 'POST',
    body: { asset_name: file.name, size: file.size, overwrite: true, ttl: 0 },
  })
  if (!target?.upload_url || !target?.verify_url) {
    throw new Error(`CNB returned no upload URL for ${file.name}.`)
  }
  // The pre-signed upload URL carries temporary credentials: never log it.
  const bytes = readFileSync(file.filePath)
  const put = await fetch(target.upload_url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: bytes,
  })
  if (!put.ok) {
    throw new Error(`Uploading ${file.name} answered HTTP ${put.status}: ${(await put.text()).slice(0, 300)}`)
  }
  await put.body?.cancel().catch(() => undefined)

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

console.log('\nCNB mirror is up to date.')