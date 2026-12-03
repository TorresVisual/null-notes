#!/usr/bin/env node
// Mirrors docs/wiki/ to the GitHub wiki repo. Usage: node scripts/sync-wiki.mjs [--dry-run] [--remote <url>]
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, unlinkSync } from 'node:fs'
import { dirname, join, posix, relative, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const DEFAULT_REMOTE = 'https://github.com/TorresVisual/null-notes.wiki.git'
const WIKI_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'wiki')
const EXCLUDED = new Set(['TEMPLATE.md'])
const LINK = /\[([^\]]+)\]\(([^)\s]+\.md)\)/g

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

function walk(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '.git') return []
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return walk(path, base)
    return entry.name.endsWith('.md') ? [relative(base, path).split(sep).join('/')] : []
  })
}

function links(markdown) {
  return [...markdown.matchAll(LINK)].map((m) => ({ text: m[1], target: m[2] }))
}

export function collectWiki(wikiDir) {
  const rootIndex = readFileSync(join(wikiDir, 'index.md'), 'utf8')
  const pages = new Map()
  for (const rel of walk(wikiDir).filter((p) => !EXCLUDED.has(p))) {
    pages.set(rel === 'index.md' ? 'Home.md' : rel, readFileSync(join(wikiDir, rel), 'utf8'))
  }
  const sidebar = ['# Null Notes wiki', '']
  for (const area of links(rootIndex).filter((l) => l.target.endsWith('/index.md'))) {
    sidebar.push(`**[${area.text}](${area.target})**`)
    const areaDir = posix.dirname(area.target)
    const areaIndex = readFileSync(join(wikiDir, area.target), 'utf8')
    for (const feature of links(areaIndex)) {
      sidebar.push(`- [${feature.text}](${posix.normalize(posix.join(areaDir, feature.target))})`)
    }
    sidebar.push('')
  }
  pages.set('_Sidebar.md', sidebar.join('\n'))
  return pages
}

export function syncWiki({ wikiDir, remote, dryRun = false }) {
  const pages = collectWiki(wikiDir)
  const clone = mkdtempSync(join(tmpdir(), 'wiki-sync-'))
  try {
    git(['clone', '--quiet', remote, clone], tmpdir())
    for (const [name, content] of pages) {
      mkdirSync(dirname(join(clone, name)), { recursive: true })
      writeFileSync(join(clone, name), content)
    }
    for (const existing of walk(clone)) {
      if (!pages.has(existing)) unlinkSync(join(clone, existing))
    }
    git(['add', '-A'], clone)
    const changed = git(['status', '--porcelain'], clone).split('\n').filter(Boolean)
    if (changed.length === 0 || dryRun) return { changed, pushed: false }
    git(['-c', 'user.name=sync-wiki', '-c', 'user.email=sync-wiki@users.noreply.github.com', 'commit', '-q', '-m', 'docs(wiki): sync from docs/wiki'], clone)
    git(['push', '-q', 'origin', 'HEAD'], clone)
    return { changed, pushed: true }
  } finally {
    rmSync(clone, { recursive: true, force: true, maxRetries: 3 })
  }
}

function main(argv) {
  const remoteFlag = argv.indexOf('--remote')
  const remote = remoteFlag === -1 ? DEFAULT_REMOTE : argv[remoteFlag + 1]
  const dryRun = argv.includes('--dry-run')
  const { changed } = syncWiki({ wikiDir: WIKI_DIR, remote, dryRun })
  if (changed.length === 0) console.log('Wiki already matches docs/wiki: nothing to push.')
  else if (dryRun) console.log(['Dry run, nothing pushed. Would change:', ...changed].join('\n'))
  else console.log(['Pushed to ' + remote + ':', ...changed].join('\n'))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2))
