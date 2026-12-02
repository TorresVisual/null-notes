import { describe, it, expect } from 'vitest'
import { apiCommands, calledCommands, handledCommands, parseDisabled, unhandled } from './check-extension.mjs'

const TAURI = `export const api = {
  base: {
    create: (w: string) =>
      invoke<string>('create_base', { w }),
  },
  ink: {
    read: (p: string) => invoke<string>('read_ink', { p }),
  },
}`

const MAIN = `const host = {\r\n    backend: {\r\n        ...sidecarBackend(ask),\r\n        open_note: ({ path }) => ask(path),\r\n    },\r\n    onChange: () => {},\r\n}`
const SIDECAR = `    return {\n        read_ink: ({ path }) => ask(path),\n    };`

describe('extension backend-call check', () => {
  const map = apiCommands(TAURI)
  const handled = handledCommands(MAIN, SIDECAR)

  it('maps api methods to their commands, even when the call wraps a line', () => {
    expect(map).toEqual({ 'base.create': ['create_base'], 'ink.read': ['read_ink'] })
  })

  it('finds calls through api and direct invoke, ignoring unused methods', () => {
    expect([...calledCommands(map, ['api.ink.read(p); invoke<void>(\'write_diagram\', {})'])].sort()).toEqual(['read_ink', 'write_diagram'])
  })

  it('reads the handled keys from the host and the sidecar backend, CRLF or not', () => {
    expect([...handled].sort()).toEqual(['open_note', 'read_ink'])
  })

  it('fails on a call that is neither handled nor disabled', () => {
    const disabled = parseDisabled('# why\nwrite_ink   # display only\n')
    expect(unhandled(new Set(['read_ink', 'open_note', 'write_ink']), handled, disabled)).toEqual([])
    expect(unhandled(new Set(['read_ink', 'new_command']), handled, disabled)).toEqual(['new_command'])
  })
})
