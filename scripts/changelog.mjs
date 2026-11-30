import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  generateMarkDown,
  getCurrentGitRef,
  getGitDiff,
  loadChangelogConfig,
  parseCommits,
} from 'changelogen'

const cwd = fileURLToPath(new URL('..', import.meta.url))
const changelogPath = fileURLToPath(new URL('../CHANGELOG.md', import.meta.url))
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

const git = (args) => spawnSync('git', args, { cwd, encoding: 'utf8' }).stdout.trim()
const gitRefExists = (ref) => spawnSync('git', ['rev-parse', '--verify', '--quiet', ref], { cwd }).status === 0
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const changelog = existsSync(changelogPath) ? readFileSync(changelogPath, 'utf8') : ''

if (new RegExp(`^## v${escapeRegExp(version)}\\s*$`, 'm').test(changelog)) {
  console.error(`CHANGELOG.md already contains v${version}; delete that section before regenerating`)
  process.exit(1)
}

// A prerelease version keeps the suffix (e.g. -alpha.1, -beta.2, -rc.3); anything else is stable.
const isPrerelease = (v) => v.includes('-')

// CHANGELOG section headers carry the full version (e.g. `## v0.4.0-alpha.1`),
// so we need a regex that captures prerelease suffixes too.
const changelogVersions = [...changelog.matchAll(/^##\s+(v[\d][\w.+-]*)/gm)].map((m) => m[1])

const currentTag = `v${version}`
let from
if (isPrerelease(currentTag)) {
  // Prerelease -> find the most recent CHANGELOG section that already has a
  // matching git tag, skipping the version currently being generated. This gives
  // us only the commits added since the last release (prerelease or stable).
  from = changelogVersions.find(
    (v) => v !== currentTag && gitRefExists(v),
  )
} else {
  // Stable -> find the last *stable* CHANGELOG section with a matching tag,
  // skipping prereleases so the final release describes the full range from
  // the previous stable.
  from = changelogVersions.find(
    (v) => !isPrerelease(v) && v !== currentTag && gitRefExists(v),
  )
}

// Fallback to git tags directly (CHANGELOG may be empty or newly bootstrapped).
if (!from) {
  from =
    git(['tag', '--sort=-creatordate'])
      .split(/\r?\n/)
      .find((tag) => tag !== '' && (isPrerelease(currentTag) ? true : !isPrerelease(tag))) ||
    git(['rev-list', '--max-parents=0', 'HEAD'])
}

const config = await loadChangelogConfig(cwd, {
  from,
  to: await getCurrentGitRef(cwd),
  newVersion: version,
})

// changelogen only drops chore(deps) on its own; release commits would otherwise show up under Chores.
// Revert subjects re-quote the original title (parsed under the original type), which would read as a duplicate entry.
const isReleaseCommit = (commit) =>
  commit.type === 'chore' && (commit.scope === 'release' || /^release\b/i.test(commit.description))

const commits = parseCommits(await getGitDiff(config.from, config.to, cwd), config)
  .map((commit) => ({ ...commit, type: commit.type.toLowerCase() }))
  .filter(
    (commit) =>
      config.types[commit.type] &&
      !isReleaseCommit(commit) &&
      !commit.message.startsWith('Revert "'),
  )

// changelogen pads both sides of the release heading with a blank line, which renders as two empty lines under it
const markdown = (await generateMarkDown(commits, config))
  .trim()
  .replace(/(^## .+)\n{3,}/gm, '$1\n\n')
const defaultHeader = '# Changelog\n\nEnglish is canonical; entries are generated from conventional commits by `pnpm changelog`.'
const firstEntry = changelog.match(/^#{2,3}\s+.*$/m)
const prefix = firstEntry ? changelog.slice(0, firstEntry.index) : changelog
// Earlier sections stay in the file: CHANGELOG.md is the whole release history, not just the newest entry.
const earlier = firstEntry ? `\n\n${changelog.slice(firstEntry.index).trimEnd()}\n` : ''
const updated = `${(prefix.trim() || defaultHeader)}\n\n${markdown}\n${earlier}`

writeFileSync(changelogPath, updated)
console.log(`Wrote section v${version} (${config.from}...${config.to}, ${commits.length} commits)`)
