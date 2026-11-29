import { currentHost } from './host'

// Once per name: some lookups repeat as the person types, and one notice says it.
const reported = new Set<string>()

/**
 * The editor asked for something the embed cannot do: a backend command the host
 * has no handler for (`name` is the command, e.g. `resolve_cross_refs`), or an
 * excluded feature (`Flashcards`). Many callers inside the editor swallow the
 * failure, so this is the one place the person editing learns of it.
 */
export function reportUnhandled(name: string): void {
  if (reported.has(name)) return
  reported.add(name)
  currentHost().showError(`Not available in this editor: ${name}`)
}
