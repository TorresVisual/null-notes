import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const MAX_LINES = 100
const LINK = /\[[^\]]*\]\(([^)\s]+)\)/g

function markdownFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? markdownFiles(join(dir, e.name)) : e.name.endsWith('.md') ? [join(dir, e.name)] : [],
  )
}

function wikiProblems(root: string): string[] {
  const problems: string[] = []
  for (const file of markdownFiles(root)) {
    const text = readFileSync(file, 'utf8')
    const lines = text.trimEnd().split(/\r?\n/).length
    if (lines > MAX_LINES) problems.push(`${file}: ${lines} lines, cap is ${MAX_LINES}`)
    for (const m of text.matchAll(LINK)) {
      const href = m[1] ?? ''
      if (/^[a-z][a-z0-9+.-]*:|^#/i.test(href)) continue
      const target = resolve(dirname(file), decodeURI(href.split('#')[0] ?? ''))
      try {
        readFileSync(target)
      } catch {
        problems.push(`${file}: broken link ${href}`)
      }
    }
  }
  return problems
}

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'wiki-'))
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  return root
}

describe('wikiProblems', () => {
  it('passes a wiki with good links and short pages', () => {
    const root = fixture({ 'index.md': '[a](a/index.md) [web](https://x.y) [top](#top)', 'a/index.md': '[home](../index.md#x)' })
    expect(wikiProblems(root)).toEqual([])
  })

  it('fails on a link to a missing page', () => {
    const root = fixture({ 'index.md': '[gone](gone.md)' })
    expect(wikiProblems(root)).toEqual([expect.stringContaining('broken link gone.md')])
  })

  it('fails on a page over the line cap', () => {
    const root = fixture({ 'index.md': 'x\n'.repeat(MAX_LINES + 1) })
    expect(wikiProblems(root)).toEqual([expect.stringContaining('cap is 100')])
  })
})

describe('docs/wiki', () => {
  it('has no broken links and no over-long pages', () => {
    expect(wikiProblems(join(process.cwd(), 'docs', 'wiki'))).toEqual([])
  })
})
