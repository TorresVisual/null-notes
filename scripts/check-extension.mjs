// Builds the Null IDE extension (null-ide/extensions/null-notes) against this checkout's editor
// source, so a change here cannot silently break it. Usage:
//   node scripts/check-extension.mjs [--ide <path to a null-ide checkout>]
// Without --ide (or NULL_IDE_DIR) it fetches the extension from null-ide's latest main.
// The extension is copied to a temp folder and its `app/` points at this repository; nothing is
// written to either repository.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// A function, not a constant: the test imports this file where import.meta.url is not a file URL.
const repo = () => realpathSync.native(resolve(fileURLToPath(new URL('..', import.meta.url))))
const IDE_URL = 'https://github.com/TorresVisual/null-ide.git'

/** `tauri.ts` as { 'group.method': [commands] }; the file is formatted with 2/4-space nesting. */
export function apiCommands(tauriSource) {
  const map = {}
  let group = ''
  let method = ''
  for (const line of tauriSource.split('\n')) {
    const g = /^ {2}(\w+): \{/.exec(line)
    if (g) group = g[1]
    const m = /^ {4}(\w+): /.exec(line)
    if (m) method = `${group}.${m[1]}`
    for (const c of line.matchAll(/invoke(?:<[^(]*>)?\(\s*'(\w+)'/g)) (map[method] ??= []).push(c[1])
  }
  return map
}

/** Backend commands the given module sources reach, through `api.group.method` or `invoke('x')`. */
export function calledCommands(apiMap, sources) {
  const called = new Set()
  for (const source of sources) {
    for (const m of source.matchAll(/\bapi\.(\w+)\.(\w+)/g)) for (const c of apiMap[`${m[1]}.${m[2]}`] ?? []) called.add(c)
    for (const m of source.matchAll(/\binvoke(?:<[^(]*>)?\(\s*'(\w+)'/g)) called.add(m[1])
  }
  return called
}

/** Keys of the host's `backend: { ... }` object and of the sidecar backend. */
export function handledCommands(mainSource, sidecarSource) {
  const body = /backend: \{\r?\n([\s\S]*?)\r?\n {4}\},/.exec(mainSource)?.[1] ?? ''
  const keys = (text) => [...text.matchAll(/^ {8}(\w+):/gm)].map((m) => m[1])
  return new Set([...keys(body), ...keys(sidecarSource)])
}

export function parseDisabled(text) {
  return new Set(
    text
      .split('\n')
      .map((l) => l.replace(/#.*/, '').trim())
      .filter(Boolean),
  )
}

export const unhandled = (called, handled, disabled) => [...called].filter((c) => !handled.has(c) && !disabled.has(c)).sort()

function run(cmd, args, cwd) {
  console.log(`> ${cmd} ${args.join(' ')}`)
  execFileSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' })
}

/** Source of every module the embed bundle reaches, except the files that define the commands. */
async function embedSources() {
  const { build, normalizePath } = await import(pathToFileURL(join(repo(), 'node_modules/vite/dist/node/index.js')).href)
  const host = mkdtempSync(join(tmpdir(), 'embed-host-'))
  let ids = []
  try {
    await build({
      configFile: join(repo(), 'vite.embed.config.ts'),
      root: host,
      logLevel: 'silent',
      plugins: [{ name: 'record', buildEnd() { ids = [...this.getModuleIds()] } }],
      build: { write: false, minify: false },
    })
  } finally {
    rmSync(host, { recursive: true, force: true })
  }
  const src = normalizePath(join(repo(), 'src')) + '/'
  return ids
    .map((id) => id.split('?')[0])
    .filter((id) => normalizePath(id).startsWith(src) && /\.tsx?$/.test(id) && !/\/(tauri\.ts|embed\/tauri\/[^/]+)$/.test(normalizePath(id)))
    .map((id) => readFileSync(id, 'utf8'))
}

function fetchExtension(into) {
  const ide = (process.argv.includes('--ide') ? process.argv[process.argv.indexOf('--ide') + 1] : process.env.NULL_IDE_DIR) ?? ''
  if (ide) return join(resolve(ide), 'extensions/null-notes')
  const clone = join(into, 'ide')
  run('git', ['clone', '--depth=1', '--filter=blob:none', '--sparse', '--no-recurse-submodules', IDE_URL, clone], into)
  run('git', ['sparse-checkout', 'set', 'extensions/null-notes'], clone)
  return join(clone, 'extensions/null-notes')
}

async function main() {
  const work = mkdtempSync(join(tmpdir(), 'check-extension-'))
  try {
    const source = fetchExtension(work)
    if (!existsSync(join(source, 'package.json'))) throw new Error(`No extension at ${source}`)
    const ext = join(work, 'null-notes')
    cpSync(source, ext, {
      recursive: true,
      filter: (p) => !/[\\/](node_modules|out|lib|app)$/.test(p) || p === source,
    })
    symlinkSync(repo(), join(ext, 'app'), 'junction')

    run('npm', ['ci', '--ignore-scripts'], ext)
    run('npm', ['run', 'compile'], ext)
    run('npm', ['test'], ext)

    const apiMap = apiCommands(readFileSync(join(repo(), 'src/lib/tauri.ts'), 'utf8'))
    const called = calledCommands(apiMap, await embedSources())
    const handled = handledCommands(readFileSync(join(ext, 'webview/main.ts'), 'utf8'), existsSync(join(ext, 'src/sidecarBackend.ts')) ? readFileSync(join(ext, 'src/sidecarBackend.ts'), 'utf8') : '')
    const missing = unhandled(called, handled, parseDisabled(readFileSync(join(repo(), 'scripts/extension-disabled-commands.txt'), 'utf8')))
    if (missing.length) {
      throw new Error(
        `The editor calls backend commands the extension neither handles nor disables:\n  ${missing.join('\n  ')}\n` +
          `Handle them in null-ide's extensions/null-notes/webview/main.ts, or list them in scripts/extension-disabled-commands.txt.`,
      )
    }
    console.log(`Extension check passed (${called.size} backend commands: ${handled.size} handled, rest disabled).`)
  } finally {
    // Windows junction: remove the link itself first, never the repository behind it.
    try { rmSync(join(work, 'null-notes/app'), { force: true }) } catch { /* nothing to unlink */ }
    rmSync(work, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message ?? e)
    process.exit(1)
  })
}
