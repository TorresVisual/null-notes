import { fileURLToPath, URL } from 'node:url'
import { defineConfig, normalizePath, type Plugin, type PluginOption } from 'vite'
import tailwindcss from '@tailwindcss/vite'

const path = (relative: string) => normalizePath(fileURLToPath(new URL(relative, import.meta.url)))
const tauri = (file: string) => path(`./src/embed/tauri/${file}`)

// App modules the embed leaves out, each replaced by a stand-in from
// src/embed/stubs/. Decided in TorresVisual/null-ide#163.
const CUT = new Map(
  Object.entries({
    'editor/extractSelection.ts': 'extractSelection.ts',
    'hooks/useQuickNote.ts': 'useQuickNote.ts',
    'components/BasePane.tsx': 'BasePane.tsx',
    'editor/extensions/CodeBlockRun.ts': 'CodeBlockRun.ts',
    'lib/spellClient.ts': 'spellClient.ts',
    'hooks/useCreateNote.ts': 'useCreateNote.ts',
    'store/bookmarks.ts': 'bookmarks.ts',
    'lib/embedded.ts': 'embedded.ts',
    'editor/extensions/CrossRef.ts': 'CrossRef.ts',
    'editor/extensions/CodeLink.ts': 'CodeLink.ts',
  }).map(([module, standIn]) => [path(`./src/${module}`), path(`./src/embed/stubs/${standIn}`)]),
)

const swapModules: Plugin = {
  name: 'null-notes-embed',
  enforce: 'pre',
  async resolveId(source, importer, options) {
    const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
    return resolved && CUT.get(resolved.id)
  },
  config: () => ({
    resolve: {
      alias: {
        '@tauri-apps/api/core': tauri('core.ts'),
        '@tauri-apps/api/event': tauri('event.ts'),
        '@tauri-apps/plugin-dialog': tauri('dialog.ts'),
        '@tauri-apps/plugin-opener': tauri('opener.ts'),
        '@tauri-apps/plugin-os': tauri('os.ts'),
        '@': path('./src'),
      },
    },
  }),
}

// What turns the app's editor into the embeddable one (src/embed/): a page that
// hosts it adds these to its own Vite build, from whatever folder it builds in.
// No @vitejs/plugin-react: it would look for React in that folder, and Vite
// already compiles the JSX from this repository's tsconfig.
export function embedPlugins(): PluginOption[] {
  return [swapModules, tailwindcss()]
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [embedPlugins()],
  build: {
    outDir: 'dist-embed',
    rollupOptions: {
      input: path('./src/embed/index.tsx'),
      // Without it the app build drops the entry's exports.
      preserveEntrySignatures: 'strict',
      output: { entryFileNames: 'embed.js' },
    },
  },
})
