import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { collectWiki, syncWiki } from './sync-wiki.mjs'

const git = (args: string[], cwd: string) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

function write(root: string, rel: string, content: string) {
  const path = join(root, rel)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content)
}

function makeWiki(root: string) {
  write(root, 'index.md', '# Null Notes wiki\n\n| Area | Read when |\n|---|---|\n| [Editor](editor/index.md) | editing |\n| [Storage](storage/index.md) | saving |\n\nNew page: copy [TEMPLATE.md](TEMPLATE.md).\n')
  write(root, 'TEMPLATE.md', '# Feature name\n')
  write(root, 'editor/index.md', '# Editor\n\n- [Nodes](nodes.md): custom nodes.\n')
  write(root, 'editor/nodes.md', '# Nodes\n')
  write(root, 'storage/index.md', '# Storage\n\n- [Save path](save-path.md): atomic writes.\n')
  write(root, 'storage/save-path.md', '# Save path\n')
}

let fixture: string
let bare: string
let seed: string

beforeEach(() => {
  fixture = mkdtempSync(join(tmpdir(), 'wiki-fixture-'))
  bare = mkdtempSync(join(tmpdir(), 'wiki-remote-'))
  seed = mkdtempSync(join(tmpdir(), 'wiki-seed-'))
  makeWiki(fixture)
  git(['init', '--bare', '-b', 'main', '--quiet'], bare)
  git(['init', '-b', 'main', '--quiet'], seed)
  write(seed, 'Home.md', 'old home\n')
  git(['add', '-A'], seed)
  git(['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'seed'], seed)
  git(['push', '-q', bare, 'main'], seed)
})

afterEach(() => {
  for (const dir of [fixture, bare, seed]) rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
})

describe('collectWiki', () => {
  it('names the root index Home and skips the template', () => {
    const pages = collectWiki(fixture)
    expect(pages.has('Home.md')).toBe(true)
    expect(pages.has('index.md')).toBe(false)
    expect(pages.has('TEMPLATE.md')).toBe(false)
    expect(pages.get('storage/save-path.md')).toBe('# Save path\n')
  })

  it('builds a sidebar listing every area and its features by full path', () => {
    const sidebar = collectWiki(fixture).get('_Sidebar.md') ?? ''
    expect(sidebar).toContain('[Editor](editor/index.md)')
    expect(sidebar).toContain('[Storage](storage/index.md)')
    expect(sidebar).toContain('[Nodes](editor/nodes.md)')
    expect(sidebar).toContain('[Save path](storage/save-path.md)')
  })
})

describe('syncWiki', () => {
  it('dry run reports the change and pushes nothing', () => {
    const result = syncWiki({ wikiDir: fixture, remote: bare, dryRun: true })
    expect(result.pushed).toBe(false)
    expect(result.changed.some((line) => line.includes('Home.md'))).toBe(true)
    expect(git(['rev-list', '--count', 'main'], bare)).toBe('1')
  })

  it('pushes the wiki, then pushes nothing on a re-run with no changes', () => {
    const first = syncWiki({ wikiDir: fixture, remote: bare })
    expect(first.pushed).toBe(true)
    expect(git(['show', 'main:Home.md'], bare)).toBe('# Null Notes wiki\n\n| Area | Read when |\n|---|---|\n| [Editor](editor/index.md) | editing |\n| [Storage](storage/index.md) | saving |\n\nNew page: copy [TEMPLATE.md](TEMPLATE.md).')
    expect(git(['show', 'main:storage/save-path.md'], bare)).toBe('# Save path')
    const commitsAfterFirst = git(['rev-list', '--count', 'main'], bare)

    const second = syncWiki({ wikiDir: fixture, remote: bare })
    expect(second.pushed).toBe(false)
    expect(second.changed).toEqual([])
    expect(git(['rev-list', '--count', 'main'], bare)).toBe(commitsAfterFirst)
  })

  it('removes pages that no longer exist in docs/wiki', () => {
    syncWiki({ wikiDir: fixture, remote: bare })
    unlinkSync(join(fixture, 'editor/nodes.md'))
    syncWiki({ wikiDir: fixture, remote: bare })
    expect(existsSync(join(fixture, 'editor/nodes.md'))).toBe(false)
    expect(() => git(['show', 'main:editor/nodes.md'], bare)).toThrow()
    expect(readFileSync(join(fixture, 'storage/save-path.md'), 'utf8')).toBe('# Save path\n')
  })
})
