export type Backend = Record<string, (args: Record<string, unknown>) => Promise<unknown>>

/** What the page embedding the editor supplies in place of the app's backend and shell. */
export interface EditorHost {
  /** Backend commands by name. A command missing here fails visibly. */
  backend: Backend
  /** The whole file after an edit, frontmatter included. */
  onChange(content: string): void
  openNote(path: string): void
  openUrl(url: string): Promise<void>
  confirm(text: string): Promise<boolean>
  message(text: string): Promise<void>
  /** Shows the person editing that something did not work. Must not block. */
  showError(text: string): void
}

// ponytail: one editor per page, as in a webview; key this by mount if two ever share one.
let host: EditorHost | null = null

export function setHost(next: EditorHost): void {
  host = next
}

export function currentHost(): EditorHost {
  if (!host) throw new Error('No editor is mounted')
  return host
}
