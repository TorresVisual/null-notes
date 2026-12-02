import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, normalizePath, type Rollup } from 'vite'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'

const ROOT = normalizePath(fileURLToPath(new URL('../..', import.meta.url)))

// Written out rather than imported from the config: this is the decision
// (TorresVisual/null-ide#163) the config has to satisfy.
const REMOVED = [
  'editor/extractSelection.ts',
  'hooks/useQuickNote.ts',
  'components/BasePane.tsx',
  'editor/extensions/CodeBlockRun.ts',
  'lib/spellClient.ts',
  'hooks/useCreateNote.ts',
  'store/bookmarks.ts',
  'lib/embedded.ts',
  'editor/extensions/CrossRef.ts',
  'editor/extensions/CodeLink.ts',
]

describe('embed bundle', () => {
  // A host builds from its own folder, with this repository somewhere below or beside it.
  const hostRoot = mkdtempSync(join(tmpdir(), 'embed-host-'))
  let ids: string[] = []
  let css = ''

  beforeAll(async () => {
    const result = (await build({
      configFile: `${ROOT}vite.embed.config.ts`,
      root: hostRoot,
      logLevel: 'silent',
      plugins: [
        {
          name: 'record-graph',
          buildEnd() {
            ids = [...this.getModuleIds()].map(normalizePath)
          },
        },
      ],
      build: { write: false, minify: false },
    })) as Rollup.RollupOutput
    css = result.output.map((f) => (f.type === 'asset' && f.fileName.endsWith('.css') ? String(f.source) : '')).join('')
  }, 300_000)

  afterAll(() => rmSync(hostRoot, { recursive: true, force: true }))

  it('contains none of the removed modules and no real Tauri package', () => {
    expect(ids).toContain(`${ROOT}src/editor/NoteEditor.tsx`)
    expect(REMOVED.filter((file) => ids.includes(`${ROOT}src/${file}`))).toEqual([])
    // Every cut still applies: a renamed app module would otherwise slip back in.
    expect(ids.filter((id) => id.startsWith(`${ROOT}src/embed/stubs/`))).toHaveLength(REMOVED.length)
    expect(ids.filter((id) => id.includes('/node_modules/@tauri-apps/'))).toEqual([])
  })

  it("keeps the editor's utility styles when built from the host's folder", () => {
    expect(css).toContain('.inline-flex')
    expect(css).toContain('.w-fit')
  })
})
